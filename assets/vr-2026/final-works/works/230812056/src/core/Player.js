import * as THREE from 'three';
import { clamp, damp, shoreHeight } from './utils.js';
import { PLAYER, WORLD, HOUSE } from '../config.js';

/**
 * 第一人称行走：码头 → 岸上草地 → 木屋里
 * 地面高度统一由 groundAt 给出，墙体与家具有 AABB 碰撞。
 */
export class Player {
  constructor(camera) {
    this.camera = camera;
    this.pos = new THREE.Vector3(0, 0, 4.4);
    this.yaw = 0;          // 朝向 -Z
    this.pitch = -0.06;
    this.sensitivity = 0.0022;

    this.sitting = false;
    this.eyeHeight = PLAYER.eye;
    this._bob = 0;
    this._bobAmp = 0;
    this._speed = 0;
    this.running = false;
    this._vel = new THREE.Vector3();
    this.solids = [];

    // VR：头显接管相机局部姿态，玩家位置/朝向写到 rig 上
    this.vrActive = false;
    this.rig = null;
    this._camDir = new THREE.Vector3();

    this.camera.rotation.order = 'YXZ';
    this.apply();
  }

  /** 登记一块不能走进去的矩形（墙、家具） */
  addSolid(x0, x1, z0, z1) {
    this.solids.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) });
  }

  /** 是否在屋里（含门廊） */
  insideHouse(x = this.pos.x, z = this.pos.z) {
    const h = HOUSE;
    const inner = {
      x0: h.x - h.w / 2 + h.wall,
      x1: h.x + h.w / 2 - h.wall,
      z0: h.z - h.d / 2 + h.wall,
      z1: h.z + h.d / 2 - h.wall
    };
    return x > inner.x0 - 0.1 && x < inner.x1 + 0.1 && z > inner.z0 - 0.1 && z < inner.z1 + 0.1;
  }

  /** 玩家脚下地面高度；返回 null 表示不可站立（水） */
  groundAt(x, z) {
    const d = WORLD.dock;
    const h = HOUSE;

    // 门廊
    if (x >= h.porch.x0 && x <= h.porch.x1 && z >= h.porch.z0 && z <= h.porch.z1) {
      return h.porch.y;
    }
    // 屋内
    const inner = {
      x0: h.x - h.w / 2 + h.wall,
      x1: h.x + h.w / 2 - h.wall,
      z0: h.z - h.d / 2 + h.wall,
      z1: h.z + h.d / 2 - h.wall
    };
    if (x > inner.x0 - 0.12 && x < inner.x1 + 0.12 && z > inner.z0 - 0.12 && z < inner.z1 + 0.12) {
      return h.floor;
    }
    // 码头面
    if (Math.abs(x - d.x) <= d.width / 2 && z >= d.z - d.length / 2 && z <= d.z + d.length / 2) {
      return d.height;
    }
    // 岸上草地
    if (z >= 8.6) return shoreHeight(x, z);
    return null;
  }

  /** 这个位置是否被墙/家具挡住 */
  blocked(x, z) {
    const r = PLAYER.radius;
    for (const s of this.solids) {
      if (x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r) return true;
    }
    return false;
  }

  look(dx, dy) {
    if (this.sitting) { dx *= 0.6; dy *= 0.6; }
    this.yaw -= dx * this.sensitivity;
    this.pitch -= dy * this.sensitivity;
    this.pitch = clamp(this.pitch, -1.15, 1.05);
  }

  toggleSit() {
    this.sitting = !this.sitting;
    return this.sitting;
  }

  update(dt, input, locked) {
    // 视角
    const l = input.consumeLook();
    if (l.x || l.y) this.look(l.x, l.y);

    // 移动：按住 Shift 跑
    let moving = 0;
    const a = (!locked && !this.sitting) ? input.axis() : { x: 0, z: 0 };
    const hasInput = !!(a.x || a.z);

    this.running = hasInput && (input.get('ShiftLeft') || input.get('ShiftRight'));
    const targetSpeed = hasInput ? (this.running ? PLAYER.runSpeed : PLAYER.speed) : 0;
    this._speed = damp(this._speed, targetSpeed, hasInput ? 7 : 12, dt);

    if (hasInput) {
      const speed = this._speed;
      // VR 下朝头显实际看的方向走，桌面跟随 yaw
      let moveYaw = this.yaw;
      if (this.vrActive) {
        this.camera.getWorldDirection(this._camDir);
        if (this._camDir.lengthSq() > 1e-6) {
          moveYaw = Math.atan2(-this._camDir.x, -this._camDir.z);
        }
      }
      const sin = Math.sin(moveYaw);
      const cos = Math.cos(moveYaw);
      // 前方向量 (-sin, -cos)
      const dx = (-sin * -a.z + cos * a.x) * speed * dt;
      const dz = (-cos * -a.z - sin * a.x) * speed * dt;

      const nx = clamp(this.pos.x + dx, PLAYER.bounds.x[0], PLAYER.bounds.x[1]);
      const nz = clamp(this.pos.z + dz, PLAYER.bounds.z[0], PLAYER.bounds.z[1]);

      // 走之前先看落脚点是否站得住，且没被挡住
      if (this.groundAt(nx, this.pos.z) !== null && !this.blocked(nx, this.pos.z)) this.pos.x = nx;
      if (this.groundAt(this.pos.x, nz) !== null && !this.blocked(this.pos.x, nz)) this.pos.z = nz;

      moving = Math.min(1, speed / PLAYER.speed);
    }

    // 落回地面
    const g = this.groundAt(this.pos.x, this.pos.z);
    if (g !== null) this.pos.y = damp(this.pos.y, g, 14, dt);

    // 呼吸与脚步（跑起来颠得更快更明显）
    this._bobAmp = damp(this._bobAmp, moving, 6, dt);
    this._bob += dt * (6.2 + this._bobAmp * (this.running ? 4.4 : 1.4));
    const bob = Math.sin(this._bob) * (this.running ? 0.05 : 0.026) * this._bobAmp;
    const sway = Math.cos(this._bob * 0.5) * (this.running ? 0.022 : 0.012) * this._bobAmp;

    const targetEye = this.sitting ? 0.98 : PLAYER.eye;
    this.eyeHeight = damp(this.eyeHeight, targetEye, 6, dt);

    const baseY = this.groundAt(this.pos.x, this.pos.z) ?? 0;

    // VR：头显负责相机局部姿态，只把站位与快速转向写到 rig；不做镜头摇摆（防晕）
    if (this.vrActive && this.rig) {
      this.rig.position.set(this.pos.x, baseY, this.pos.z);
      this.rig.rotation.set(0, this.yaw, 0);
      void this._vel;
      return;
    }

    this.camera.position.set(
      this.pos.x + sway,
      baseY + this.eyeHeight + bob,
      this.pos.z
    );
    this.camera.rotation.set(this.pitch + (this.sitting ? 0.02 : 0), this.yaw, 0);

    void this._vel;
  }

  apply() {
    const g = this.groundAt(this.pos.x, this.pos.z) ?? 0;
    if (this.vrActive && this.rig) {
      this.rig.position.set(this.pos.x, g, this.pos.z);
      this.rig.rotation.set(0, this.yaw, 0);
      return;
    }
    this.camera.position.set(this.pos.x, g + this.eyeHeight, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }

  /** 瞬移（穿门用）：落点直接吸附到地面，避免掉进墙里 */
  teleport(x, z, yaw = this.yaw) {
    this.pos.x = x;
    this.pos.z = z;
    this.pos.y = this.groundAt(x, z) ?? this.pos.y;
    this.yaw = yaw;
    this.pitch = -0.03;
    this._bob = 0;
    this._bobAmp = 0;
    this._speed = 0;
    this.apply();
  }

  /** 让镜头平滑转向某个世界坐标 */
  lookAtPoint(p, dt, speed = 4) {
    const dir = p.clone().sub(this.camera.position);
    const targetYaw = Math.atan2(-dir.x, -dir.z);
    const targetPitch = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
    let dy = targetYaw - this.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    this.yaw = damp(this.yaw, this.yaw + dy, speed, dt);
    this.pitch = damp(this.pitch, targetPitch, speed, dt);
  }
}
