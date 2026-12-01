/**
 * physics.js — Rapier 物理封装（带纯 JS 降级）
 * 用途：抓取后抛掷、证物落地、机关零件的重力与碰撞。
 * 若 Rapier WASM 初始化失败，自动切换为内置轻量积分器，体验降级但不中断。
 */
import * as THREE from 'three';

const GRAVITY = { x: 0, y: -9.81, z: 0 };

export class Physics {
  constructor() {
    this.mode = 'none';
    this.bodies = new Map(); // mesh.uuid -> body record
    this.statics = [];
    this._tmpV = new THREE.Vector3();
    this._tmpQ = new THREE.Quaternion();
  }

  async init() {
    try {
      const mod = await import('../assets/vendor/rapier/rapier.es.js');
      const RAPIER = mod.default || mod;
      await RAPIER.init();
      this.R = RAPIER;
      this.world = new RAPIER.World(GRAVITY);
      this.world.timestep = 1 / 60;
      this.mode = 'rapier';
      console.info('[physics] Rapier 就绪', RAPIER.version ? RAPIER.version() : '');
    } catch (err) {
      console.warn('[physics] Rapier 不可用，使用内置积分器', err);
      this.mode = 'fallback';
    }
    return this.mode;
  }

  /** 静态盒体（墙、地面）。center/half 均为世界坐标。 */
  addStaticBox(center, half) {
    this.statics.push({ center: center.clone ? center.clone() : new THREE.Vector3(center.x, center.y, center.z), half: half.clone ? half.clone() : new THREE.Vector3(half.x, half.y, half.z) });
    if (this.mode === 'rapier') {
      const rb = this.world.createRigidBody(this.R.RigidBodyDesc.fixed().setTranslation(center.x, center.y, center.z));
      this.world.createCollider(this.R.ColliderDesc.cuboid(Math.max(0.02, half.x), Math.max(0.02, half.y), Math.max(0.02, half.z)), rb);
    }
  }

  clearStatics() {
    this.statics.length = 0;
    if (this.mode === 'rapier') {
      // 直接重建世界最省事，也避免句柄泄漏
      this.world.free();
      this.world = new this.R.World(GRAVITY);
      this.world.timestep = 1 / 60;
      this.bodies.clear();
    }
  }

  /** 为一个网格创建动态刚体（抓取释放时调用）。 */
  attach(mesh, halfExtents, velocity) {
    const world = new THREE.Vector3();
    const worldQ = new THREE.Quaternion();
    mesh.getWorldPosition(world);
    mesh.getWorldQuaternion(worldQ);
    const rec = {
      mesh,
      body: null,
      vel: new THREE.Vector3(velocity ? velocity.x : 0, velocity ? velocity.y : 0, velocity ? velocity.z : 0),
      angVel: new THREE.Vector3(0, 0, 0),
      half: halfExtents.clone(),
      rest: false
    };

    if (this.mode === 'rapier') {
      const rb = this.world.createRigidBody(
        this.R.RigidBodyDesc.dynamic()
          .setTranslation(world.x, world.y, world.z)
          .setRotation({ x: worldQ.x, y: worldQ.y, z: worldQ.z, w: worldQ.w })
          .setLinearDamping(0.35)
          .setAngularDamping(0.8)
          .setCcdEnabled(true)
      );
      this.world.createCollider(
        this.R.ColliderDesc.cuboid(Math.max(0.02, halfExtents.x), Math.max(0.02, halfExtents.y), Math.max(0.02, halfExtents.z))
          .setRestitution(0.18)
          .setFriction(0.85),
        rb
      );
      rb.setLinvel({ x: rec.vel.x, y: rec.vel.y, z: rec.vel.z }, true);
      rec.body = rb;
    }
    this.bodies.set(mesh.uuid, rec);
    return rec;
  }

  detach(mesh) {
    const rec = this.bodies.get(mesh.uuid);
    if (!rec) return;
    if (rec.body && this.mode === 'rapier') this.world.removeRigidBody(rec.body);
    this.bodies.delete(mesh.uuid);
  }

  step(dt) {
    if (this.mode === 'rapier') {
      this.world.timestep = Math.min(1 / 30, Math.max(1 / 120, dt));
      this.world.step();
      for (const rec of this.bodies.values()) {
        const b = rec.body;
        if (!b) continue;
        const t = b.translation();
        const r = b.rotation();
        this._apply(rec, t.x, t.y, t.z, r.x, r.y, r.z, r.w);
      }
      return;
    }

    // 降级：简易重力 + 地面/墙体反弹
    for (const rec of this.bodies.values()) {
      if (rec.rest) continue;
      rec.vel.y -= 9.81 * dt;
      const p = rec.mesh.getWorldPosition(this._tmpV).clone();
      p.addScaledVector(rec.vel, dt);
      const floor = rec.half.y;
      if (p.y < floor) {
        p.y = floor;
        rec.vel.y *= -0.28;
        rec.vel.x *= 0.72;
        rec.vel.z *= 0.72;
        if (Math.abs(rec.vel.y) < 0.25) { rec.vel.set(0, 0, 0); rec.rest = true; }
      }
      const parent = rec.mesh.parent;
      const local = parent ? parent.worldToLocal(p.clone()) : p;
      rec.mesh.position.copy(local);
    }
  }

  _apply(rec, x, y, z, qx, qy, qz, qw) {
    const world = this._tmpV.set(x, y, z);
    const quat = this._tmpQ.set(qx, qy, qz, qw);
    const parent = rec.mesh.parent;
    if (parent) {
      parent.updateWorldMatrix(true, false);
      const local = parent.worldToLocal(world.clone());
      rec.mesh.position.copy(local);
      const pq = new THREE.Quaternion();
      parent.getWorldQuaternion(pq);
      rec.mesh.quaternion.copy(pq.invert().multiply(quat));
    } else {
      rec.mesh.position.copy(world);
      rec.mesh.quaternion.copy(quat);
    }
    if (rec.vel && rec.body) {
      const lv = rec.body.linvel();
      rec.vel.set(lv.x, lv.y, lv.z);
    }
  }

  /** 把快速运动物体瞬时放到某点（抓取吸附用）。 */
  teleport(mesh, worldPos) {
    const rec = this.bodies.get(mesh.uuid);
    if (!rec) return;
    if (rec.body && this.mode === 'rapier') {
      rec.body.setTranslation({ x: worldPos.x, y: worldPos.y, z: worldPos.z }, true);
      rec.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }
    rec.rest = false;
  }

  /** 防止玩家穿墙：球体 vs 静态盒的推出。 */
  resolvePlayer(pos, radius = 0.34) {
    for (const s of this.statics) {
      if (s.half.y < 0.12) continue; // 地板不推
      const dx = pos.x - s.center.x;
      const dz = pos.z - s.center.z;
      const px = s.half.x + radius - Math.abs(dx);
      const pz = s.half.z + radius - Math.abs(dz);
      if (px <= 0 || pz <= 0) continue;
      if (pos.y - 1.0 > s.center.y + s.half.y) continue; // 头顶之上
      if (pos.y + 0.1 < s.center.y - s.half.y) continue;
      if (px < pz) pos.x += Math.sign(dx || 1) * px;
      else pos.z += Math.sign(dz || 1) * pz;
    }
    return pos;
  }
}
