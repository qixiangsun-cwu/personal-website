/**
 * player.js —— 第一人称玩家：桌面行走 / VR 摇杆移动 / 传送 / 碰撞 / 坐下 / 眨眼过渡
 *
 * 关于"晕动"：
 *  - 默认提供「瞬移」作为主移动方式（VR 舒适度最高的方案）
 *  - 平滑摇杆移动为可选，且速率受限（1.5 m/s），不做加速度突变
 *  - VR 侧转向由 xr.js 用 45° 快照转向实现（桌面端为连续转身）
 *  - 传送时用 0.12s 黑场过渡切断视觉流，避免"空间跳跃"带来的失定向
 */
import * as THREE from 'three';
import { ROOM, EYE, SPAWN } from './config.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Player {
  constructor(camera, world, scene) {
    this.camera = camera;
    this.world = world;
    this.rig = new THREE.Group();
    this.rig.add(camera);
    scene.add(this.rig);

    this.pos = new THREE.Vector3(SPAWN.x, 0, SPAWN.z);
    this.yaw = SPAWN.yaw;
    this.pitch = 0;
    this.vel = new THREE.Vector3();
    this.radius = 0.34;
    this.walkSpeed = 2.1;
    this.vrSpeed = 1.5;
    this.sitting = false;
    this.seatEye = EYE;

    this.stepAccum = 0;
    this.moveInput = new THREE.Vector2(); // x: strafe, y: forward
    this.locked = false;

    // 眨眼（黑场）过度
    this.blinkPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 6),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false })
    );
    this.blinkPlane.position.z = -0.5;
    this.blinkPlane.renderOrder = 999;
    this.blinkPlane.visible = false;
    this.camera.add(this.blinkPlane);
    this.blink = { t0: 0, phase: 'idle', target: null };

    this.syncRig();
  }

  syncRig() {
    this.rig.position.copy(this.pos);
    this.rig.rotation.y = this.yaw;
    if (!this.xrActive) {
      this.camera.rotation.set(this.pitch, 0, 0);
      this.camera.position.set(0, this.seatEye, 0);
    }
  }

  /* ---------- 桌面输入 ---------- */
  look(dx, dy, sensitivity = 0.0024) {
    this.yaw -= dx * sensitivity;
    this.pitch = clamp(this.pitch - dy * sensitivity, -1.2, 1.2);
  }

  setMoveInput(x, y) {
    this.moveInput.set(x, y);
  }

  /* ---------- 碰撞 ---------- */
  resolve(p) {
    const r = this.radius;
    const hw = ROOM.width / 2 - r - 0.05;
    const hd = ROOM.depth / 2 - r - 0.05;
    p.x = clamp(p.x, -hw, hw);
    p.z = clamp(p.z, -hd, hd);
    for (const c of this.world.colliders) {
      if (p.x > c.min[0] - r && p.x < c.max[0] + r && p.z > c.min[1] - r && p.z < c.max[1] + r) {
        const dl = p.x - (c.min[0] - r);
        const dr = (c.max[0] + r) - p.x;
        const du = p.z - (c.min[1] - r);
        const dd = (c.max[1] + r) - p.z;
        const m = Math.min(dl, dr, du, dd);
        if (m === dl) p.x = c.min[0] - r;
        else if (m === dr) p.x = c.max[0] + r;
        else if (m === du) p.z = c.min[1] - r;
        else p.z = c.max[1] + r;
      }
    }
    return p;
  }

  /* ---------- 传送 ---------- */
  teleportTo(target, { instant = false, onArrive = null } = {}) {
    if (instant) {
      this.pos.set(target.x, 0, target.z);
      this.resolve(this.pos);
      this.syncRig();
      if (onArrive) onArrive();
      return;
    }
    // 用真实时钟而不是累计 dt：dt 被主循环钳制在 50ms，
    // 掉帧时黑场会被拖成"慢放"，传送的手感就没了。
    this.blink = { t0: performance.now(), phase: 'out', target: target.clone(), onArrive };
    this.blinkPlane.visible = true;
  }

  updateBlink() {
    const b = this.blink;
    if (b.phase === 'idle') return;
    const now = performance.now();
    if (b.phase === 'out') {
      const k = Math.min(1, (now - b.t0) / 130);
      this.blinkPlane.material.opacity = k;
      if (k >= 1) {
        this.pos.set(b.target.x, 0, b.target.z);
        this.resolve(this.pos);
        this.syncRig();
        if (b.onArrive) b.onArrive();
        b.phase = 'in';
        b.t0 = now;
      }
    } else {
      const k = 1 - Math.min(1, (now - b.t0) / 220);
      this.blinkPlane.material.opacity = k;
      if (k <= 0) {
        b.phase = 'idle';
        this.blinkPlane.visible = false;
        this.blinkPlane.material.opacity = 0;
      }
    }
  }

  /* ---------- 坐下 ---------- */
  sitAt(bench) {
    const p = new THREE.Vector3(bench.pos[0], 0, bench.pos[2]);
    this.teleportTo(p, { instant: false });
    this.sitting = true;
    this.seatEye = 0.78;
    this.sitAngle = bench.rotY || 0;
    // 面朝场心
    this.yaw = Math.atan2(p.x, p.z);
  }

  standUp() {
    this.sitting = false;
    this.seatEye = EYE;
  }

  /* ---------- 每帧 ---------- */
  update(dt, { xr = false, headDir = null, speedMul = 1 } = {}) {
    this.updateBlink();

    // VR 下头显姿态由 WebXR 接管，不要去改 camera 的本地高度
    if (!xr) {
      if (this.sitting) {
        this.camera.position.y += (this.seatEye - this.camera.position.y) * Math.min(1, dt * 6);
        return;
      }
      this.camera.position.y += (this.seatEye - this.camera.position.y) * Math.min(1, dt * 6);
    } else if (this.sitting) {
      return;
    }

    if (this.locked) { this.vel.multiplyScalar(0.8); return; }

    let mx = this.moveInput.x;
    let my = this.moveInput.y;
    if (Math.abs(mx) < 0.02) mx = 0;
    if (Math.abs(my) < 0.02) my = 0;

    if (mx === 0 && my === 0) {
      this.vel.multiplyScalar(Math.max(0, 1 - dt * 9));
    } else {
      let fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      let rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      if (xr && headDir) {
        const len = Math.hypot(headDir.x, headDir.z) || 1;
        fx = headDir.x / len; fz = headDir.z / len;
        rx = -fz; rz = fx;
      }
      const speed = (xr ? this.vrSpeed : this.walkSpeed) * speedMul;
      const dirX = fx * my + rx * mx;
      const dirZ = fz * my + rz * mx;
      const len = Math.hypot(dirX, dirZ) || 1;
      const tvx = (dirX / len) * speed * Math.min(1, Math.hypot(mx, my));
      const tvz = (dirZ / len) * speed * Math.min(1, Math.hypot(mx, my));
      const k = 1 - Math.exp(-dt * 11);
      this.vel.x += (tvx - this.vel.x) * k;
      this.vel.z += (tvz - this.vel.z) * k;
    }

    if (this.vel.lengthSq() > 1e-5) {
      const next = this.pos.clone().addScaledVector(this.vel, dt);
      this.resolve(next);
      const moved = next.distanceTo(this.pos);
      this.pos.copy(next);
      this.stepAccum += moved;
      this.distanceWalked = (this.distanceWalked || 0) + moved;
    }
    this.syncRig();
  }
}
