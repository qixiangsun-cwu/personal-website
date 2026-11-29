/**
 * xr.js —— WebXR 输入：手柄可视化、射线拾取、抛物线传送、摇杆行走、快速转向
 *
 * 设计取舍（VR 舒适度）：
 *  - 触发键"上下文敏感"：指向作品 → 打开信息卡；指向地面 → 出现抛物线并确认传送。
 *    一个键两种语义，靠射线高亮与弧线预览给出可预期性。
 *  - 转向用 45° 快照式（snap turn），不做连续旋转，减少前庭冲突。
 *  - 传送落点限制在展厅内且离墙 0.5 m，避免穿模。
 */
import * as THREE from 'three';
import { createXRControllerVisual } from './assets.js';
import { ROOM } from './config.js';

export class XRInput {
  constructor(app) {
    this.app = app;
    this.renderer = app.renderer;
    this.scene = app.scene;
    this.player = app.player;
    this.camera = app.camera;
    this.interaction = app.interaction;

    this.controllers = [];
    this.active = false;
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 7.5;
    this.turnLatch = 0;
    this.snapCooldown = 0;
    this.teleportState = null;

    this._marker = this._buildMarker();
    this._arc = this._buildArc();
  }

  _buildMarker() {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.20, 0.26, 36),
      new THREE.MeshBasicMaterial({ color: 0xf2a2bc, transparent: true, opacity: 0.95, side: THREE.DoubleSide, toneMapped: false, depthTest: false })
    );
    ring.rotation.x = -Math.PI / 2;
    const dot = new THREE.Mesh(
      new THREE.CircleGeometry(0.05, 20),
      new THREE.MeshBasicMaterial({ color: 0xfff3dc, transparent: true, opacity: 0.9, toneMapped: false, depthTest: false })
    );
    dot.rotation.x = -Math.PI / 2;
    g.add(ring, dot);
    g.visible = false;
    g.renderOrder = 30;
    this.scene.add(g);
    this.markerRing = ring;
    return g;
  }

  _buildArc() {
    const geo = new THREE.BufferGeometry();
    const pts = new Float32Array(64 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    geo.setDrawRange(0, 0);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xf2a2bc, transparent: true, opacity: 0.9, toneMapped: false }));
    line.visible = false;
    line.renderOrder = 29;
    this.scene.add(line);
    return line;
  }

  attach() {
    for (let i = 0; i < 2; i++) {
      const controller = this.renderer.xr.getController(i);
      const visual = createXRControllerVisual();
      visual.scale.setScalar(0.9);
      controller.add(visual);

      const ray = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]),
        new THREE.LineBasicMaterial({ color: 0xf2a2bc, transparent: true, opacity: 0.55, toneMapped: false })
      );
      ray.scale.z = 2.4;
      controller.add(ray);

      const rec = { index: i, controller, ray, source: null, handedness: i === 0 ? 'left' : 'right', hit: null, squeezeAt: 0 };

      controller.addEventListener('connected', e => {
        rec.source = e.data;
        rec.handedness = e.data.handedness || rec.handedness;
        rec.controller.visible = true;
      });
      controller.addEventListener('disconnected', () => {
        rec.source = null;
        rec.controller.visible = false;
      });
      controller.addEventListener('selectstart', () => this._onSelectStart(rec));
      controller.addEventListener('selectend', () => this._onSelectEnd(rec));
      controller.addEventListener('squeezestart', () => {
        rec.squeezeAt = performance.now();
      });
      controller.addEventListener('squeezeend', () => {
        const held = performance.now() - (rec.squeezeAt || 0);
        rec.squeezeAt = 0;
        // 硬门槛 3 的退出路 ②：长按握把 2 秒直接结束沉浸会话（不必去找浏览器按钮）
        if (held >= 2000) { this._exitSession('grip-hold'); return; }
        // 短按保持原语义：左手切导览 / 右手退出聚焦
        if (rec.handedness === 'left') this.app.toggleGuide();
        else this.interaction.closeFocus();
      });

      this.scene.add(controller);
      this.controllers.push(rec);
    }
  }

  /* ---------- 拾取射线 ---------- */
  _rayFor(rec) {
    const origin = new THREE.Vector3().setFromMatrixPosition(rec.controller.matrixWorld);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(
      new THREE.Quaternion().setFromRotationMatrix(rec.controller.matrixWorld)
    ).normalize();
    return { origin, dir };
  }

  _pickFor(rec) {
    const { origin, dir } = this._rayFor(rec);
    this.raycaster.set(origin, dir);
    const hit = this.interaction.pickFromRay(this.raycaster);
    return hit;
  }

  /* ---------- 传送弧线 ---------- */
  _computeArc(origin, dir) {
    const pts = [];
    const p = origin.clone();
    const v = dir.clone().multiplyScalar(3.9);
    const dt = 0.016;
    const hw = ROOM.width / 2 - 0.5;
    const hd = ROOM.depth / 2 - 0.5;
    for (let i = 0; i < 90; i++) {
      pts.push(p.clone());
      v.y -= 9.8 * dt;
      p.addScaledVector(v, dt);
      if (p.y <= 0.03) {
        pts.push(new THREE.Vector3(p.x, 0, p.z));
        const inside = Math.abs(p.x) < hw && Math.abs(p.z) < hd;
        return { pts, target: inside ? new THREE.Vector3(p.x, 0, p.z) : null };
      }
      if (Math.abs(p.x) > ROOM.width / 2 || Math.abs(p.z) > ROOM.depth / 2 || p.y > ROOM.height) {
        return { pts, target: null };
      }
    }
    return { pts, target: null };
  }

  _showArc(result) {
    const geo = this._arc.geometry;
    const arr = geo.attributes.position.array;
    const n = Math.min(result.pts.length, 64);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = result.pts[i].x;
      arr[i * 3 + 1] = result.pts[i].y;
      arr[i * 3 + 2] = result.pts[i].z;
    }
    geo.setDrawRange(0, n);
    geo.attributes.position.needsUpdate = true;
    this._arc.visible = true;
    this.markerRing.visible = !!result.target;
    if (result.target) this._marker.position.copy(result.target);
    this._marker.visible = !!result.target;
  }

  _hideArc() {
    this._arc.visible = false;
    this._marker.visible = false;
  }

  /* ---------- 事件 ---------- */
  _onSelectStart(rec) {
    const hit = this._pickFor(rec);
    if (hit) {
      this.interaction.act(hit);
      this.teleportState = null;
      return;
    }
    // 指向地面 → 传送
    const { origin, dir } = this._rayFor(rec);
    const arc = this._computeArc(origin, dir);
    if (arc.target) {
      this.teleportState = { rec, target: arc.target };
      this._showArc(arc);
      this.app.audio.chime('click');
    }
  }

  _onSelectEnd(rec) {
    if (this.teleportState && this.teleportState.rec === rec) {
      const t = this.teleportState.target;
      this.teleportState = null;
      this._hideArc();
      this.app.audio.chime('teleport');
      this.app.telemetry.teleports += 1;
      this.app.telemetry.event('teleport_vr', { x: +t.x.toFixed(2), z: +t.z.toFixed(2) });
      this.player.teleportTo(t);
    }
  }

  /* ---------- 每帧 ---------- */
  update(dt) {
    if (!this.renderer.xr.isPresenting) return;
    this.snapCooldown = Math.max(0, this.snapCooldown - dt);

    // 摇杆
    let mx = 0, my = 0, turn = 0;
    let hitForInteraction = null;
    let bestDist = Infinity;

    for (const rec of this.controllers) {
      // 单手模式（Shift+H）：左手手柄整体停用，只留右手射线
      if (this.oneHand && rec.handedness === 'left') continue;
      const src = rec.source;
      if (!src || !src.gamepad) continue;
      const gp = src.gamepad;
      const axes = gp.axes;
      let ax = 0, ay = 0;
      if (axes.length >= 4) { ax = axes[2]; ay = axes[3]; }
      else if (axes.length >= 2) { ax = axes[0]; ay = axes[1]; }
      if (Math.abs(ax) < 0.16) ax = 0;
      if (Math.abs(ay) < 0.16) ay = 0;

      if (rec.handedness === 'left') {
        mx = ax; my = -ay;
      } else {
        turn = ax;
      }

      // 射线命中（只在非传送预览时用于悬停）
      if (!this.teleportState) {
        const hit = this._pickFor(rec);
        rec.hit = hit;
        if (hit && hit.distance < bestDist) { bestDist = hit.distance; hitForInteraction = hit; }
        if (!hit) {
          // 指向空处 → 显示可传送弧线提示
          const { origin, dir } = this._rayFor(rec);
          const arc = this._computeArc(origin, dir);
          if (arc.target) this._showArc(arc);
          else this._hideArc();
        } else {
          this._hideArc();
        }
      }
    }

    if (this.interaction.mode === 'focus') {
      mx = 0; my = 0;
    }
    // 硬门槛 9：默认传送。左摇杆平滑移动默认关闭，VR 里靠扳机指地 + 落点确认移动。
    if (this.app.comfort && this.app.comfort.teleport) { mx = 0; my = 0; }

    this.player.setMoveInput(mx, my);
    // 晕动暴露时长 = VR 平滑移动累计（默认传送模式下应接近 0，这是可复核的证据）
    if ((mx || my) && this.app.telemetry) this.app.telemetry.smoothMoveSec += dt;

    // 快照转向：45°（课程口径），不是连续平滑旋转
    if (Math.abs(turn) > 0.62 && this.snapCooldown <= 0) {
      this._snapTurn(turn > 0 ? -Math.PI / 4 : Math.PI / 4);
      this.snapCooldown = 0.28;
    }

    // 射线长度跟随命中
    for (const rec of this.controllers) {
      const d = rec.hit ? Math.min(rec.hit.distance, 7.5) : 2.4;
      rec.ray.scale.z = d;
      rec.ray.material.opacity = rec.hit ? 0.85 : 0.32;
      rec.ray.material.color.setHex(rec.hit ? 0xffc9d8 : 0xf2a2bc);
    }

    // 悬停提示交给 interaction
    if (hitForInteraction || this.interaction.mode === 'explore') {
      this.app.setXRHit(hitForInteraction);
    }
  }

  _snapTurn(angle) {
    const head = new THREE.Vector3();
    this.scene.updateMatrixWorld(true);
    this.camera.getWorldPosition(head);
    this.player.yaw += angle;
    this.player.rig.rotation.y = this.player.yaw;
    this.player.rig.updateMatrixWorld(true);
    const newHead = new THREE.Vector3();
    this.camera.getWorldPosition(newHead);
    this.player.pos.x += head.x - newHead.x;
    this.player.pos.z += head.z - newHead.z;
    this.player.rig.position.copy(this.player.pos);
    this.player.rig.updateMatrixWorld(true);
    this.app.telemetry.event('snap_turn', { angle: +(angle * 180 / Math.PI).toFixed(0) });
  }

  /** 单手模式（Shift+H）：左手手柄的可见性与拾取一起停掉，不是只藏模型 */
  setOneHand(on) {
    this.oneHand = !!on;
    for (const rec of this.controllers) {
      if (rec.handedness !== 'left') continue;
      rec.controller.visible = !on;
      rec.ray.visible = !on;
    }
  }

  /** 结束沉浸会话（退出路 ②：长按握把 2 秒；退出路 ① 的 3D 面板按钮也调它） */
  _exitSession(reason = 'unknown') {
    const session = this.renderer.xr.getSession();
    if (!session) return false;
    this.app._exitAt = performance.now();
    this.app.telemetry.event('xr_exit_request', { via: reason });
    session.end();
    return true;
  }

  reset() {
    this.teleportState = null;
    this._hideArc();
  }
}
