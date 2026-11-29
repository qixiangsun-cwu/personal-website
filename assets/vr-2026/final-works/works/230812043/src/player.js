import * as THREE from 'three';
import { metal, glow } from './textures.js';

const DEADZONE = 0.16;
const MOVE_SPEED = 1.5;         // m/s，大空间下略提速，仍低于常规 VR 移动
const FAST_MULT = 1.8;
const SNAP_ANGLE = Math.PI / 6; // 每次 30°
const ROOM_LIMIT = 4.6;         // 圆舱半径 5.0 - 安全边距
const PLAYER_R = 0.3;           // 玩家碰撞半径

/**
 * 玩家：XR rig（相机 + 双手手柄） / 桌面回退（WASD + 鼠标）。
 * rig 同时承载相机与手柄，因此摇杆位移会带着双手一起走，
 * 这与 three r160 的 updateUserCamera 行为一致。
 */
export class Player {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    this.rig = new THREE.Group();
    this.rig.position.set(0, 0, 4.1);   // 出生点：仓库门口
    scene.add(this.rig);
    this.rig.add(camera);

    this.colliders = [];   // 家具碰撞体（圆形，由场景注入）
    this.bounds = null;    // 可行走区域（多个圆形房间 + 矩形走廊）

    this.camera.position.set(0, 1.62, 0);
    camera.rotation.order = 'YXZ';

    this.presenting = false;
    this.desktop = true;
    this.yaw = 0;          // 桌面模式下的朝向（面向 -Z，即舱内）
    this.pitch = 0;
    this.activeHand = 'right';
    this.keys = new Set();
    this.snapCooldown = 0;
    this.moveVec = new THREE.Vector3();
    this.lookLocked = false;   // 双手校准核心时锁定视角，鼠标改为旋转核心
    this.rotateDelta = 0;
    this.lastGrabSide = null;

    this.controllers = [];
    this._buildControllers();

    this._initDesktopInput();
  }

  // ————————————————— 手柄 —————————————————

  _buildControllers() {
    for (let i = 0; i < 4; i++) {
      const c = this.renderer.xr.getController(i);
      // three 默认把 XR 手柄空间设为 matrixAutoUpdate=false，
      // 这里打开，桌面模式下才能手动摆位（XR 模式下重算结果等价）。
      c.matrixAutoUpdate = true;
      // 未连接的手柄先隐藏，避免桌面模式下多余的“手套”堆在玩家脚下
      c.visible = false;
      c.userData = {
        index: i,
        handedness: null,
        connected: false,
        selectDown: false,
        squeezeDown: false,
        rayActive: false,
        prevPositions: []
      };
      this.rig.add(c);

      // 手柄外观（低多边形手套）
      const glove = this._buildGlove(i % 2 === 0 ? 'right' : 'left');
      c.add(glove);
      c.userData.glove = glove;

      // 抓取锚点：被抓住的物体挂在这里
      const anchor = new THREE.Group();
      anchor.position.set(0, 0, 0);
      c.add(anchor);
      c.userData.anchor = anchor;

      // 掌心位置标记（接近判定用）
      const palm = new THREE.Object3D();
      palm.position.set(0, -0.04, -0.05);
      c.add(palm);
      c.userData.palm = palm;

      // 射线
      const rayLine = this._buildRayLine();
      c.add(rayLine);
      c.userData.rayLine = rayLine;

      c.addEventListener('connected', e => {
        const src = e.data;
        c.userData.connected = true;
        if (src && src.handedness && src.handedness !== 'none') c.userData.handedness = src.handedness;
        if (c.userData.handedness === 'left') c.userData.glove.visible = true;
        c.visible = true;
      });
      c.addEventListener('disconnected', () => {
        c.userData.connected = false;
        c.userData.handedness = null;
        c.userData.selectDown = false;
        c.userData.squeezeDown = false;
      });
      c.addEventListener('selectstart', () => { c.userData.selectDown = true; });
      c.addEventListener('selectend', () => { c.userData.selectDown = false; });
      c.addEventListener('squeezestart', () => { c.userData.squeezeDown = true; });
      c.addEventListener('squeezeend', () => { c.userData.squeezeDown = false; });

      this.controllers.push(c);
    }
  }

  _buildGlove(handed) {
    const g = new THREE.Group();
    const base = metal(0x36485c, { metalness: 0.7, roughness: 0.4 });
    const accentMat = glow(handed === 'left' ? 0x46c8ff : 0xffb347, 0.9);

    const wrist = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.10), base);
    wrist.position.set(0, 0, 0.01);
    g.add(wrist);

    const fist = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.07, 0.09), base);
    fist.position.set(0, -0.005, -0.075);
    g.add(fist);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.012, 0.092), accentMat);
    stripe.position.set(0, 0.028, -0.075);
    g.add(stripe);

    for (let i = 0; i < 3; i++) {
      const finger = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.02, 0.045), base);
      finger.position.set(-0.024 + i * 0.024, 0.012, -0.128);
      g.add(finger);
    }
    return g;
  }

  _buildRayLine() {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0x6fe3ff, transparent: true, opacity: 0.85, toneMapped: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0015, 3.2, 6, 1, true), mat);
    beam.rotation.x = -Math.PI / 2;
    beam.position.z = -1.6;
    g.add(beam);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), mat);
    dot.position.z = 0;
    g.add(dot);
    g.visible = false;
    g.userData.material = mat;
    return g;
  }

  getHand(which) {
    const found = this.controllers.find(c => c.userData.handedness === which && c.userData.connected);
    if (found) return found;
    if (this.desktop) {
      // 桌面模式下手柄是手动定位的，用固定的两个槽位
      return which === 'left' ? this.controllers[1] : this.controllers[0];
    }
    return null;
  }

  getHands() {
    if (this.desktop) return [this.controllers[1], this.controllers[0]];
    return this.controllers.filter(c => c.userData.connected && c.userData.handedness);
  }

  setRayVisible(hand, visible) {
    const c = this.getHand(hand);
    if (c) c.userData.rayLine.visible = visible;
  }

  setRayColor(hand, hex) {
    const c = this.getHand(hand);
    if (c) c.userData.rayLine.userData.material.color.setHex(hex);
  }

  /** 世界坐标下的掌心位置 */
  palmWorld(hand, out = new THREE.Vector3()) {
    const c = this.getHand(hand);
    if (!c) return out.copy(this.camera.getWorldPosition(new THREE.Vector3()));
    return c.userData.palm.getWorldPosition(out);
  }

  /** 世界坐标下的射线（起点 + 方向） */
  rayOf(hand, originOut, dirOut) {
    const c = this.getHand(hand);
    if (!c) return null;
    c.updateWorldMatrix(true, false);
    originOut.setFromMatrixPosition(c.matrixWorld);
    const m = new THREE.Matrix4().identity().extractRotation(c.matrixWorld);
    dirOut.set(0, 0, -1).applyMatrix4(m).normalize();
    return { origin: originOut, dir: dirOut };
  }

  haptic(hand, intensity = 0.6, ms = 60) {
    const c = this.getHand(hand);
    if (!c || !c.userData.connected) return;
    const src = c.userData.inputSource || (c.userData.connected && this._inputSourceOf(c));
    try {
      const gp = src && src.gamepad;
      if (gp && gp.hapticActuators && gp.hapticActuators.length) {
        gp.hapticActuators[0].pulse(intensity, ms);
      } else if (gp && typeof gp.vibrationActuator?.playEffect === 'function') {
        gp.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: intensity, weakMagnitude: intensity });
      }
    } catch { /* 头显不支持就忽略 */ }
  }

  _inputSourceOf(controller) {
    const session = this.renderer.xr.getSession();
    if (!session) return null;
    for (const src of session.inputSources) {
      if (src.handedness === controller.userData.handedness) return src;
    }
    return null;
  }

  // ————————————————— 桌面输入 —————————————————

  _initDesktopInput() {
    const onKey = (e, down) => {
      const k = e.key.toLowerCase();
      if (down) this.keys.add(k); else this.keys.delete(k);
      if (down && (k === 'q' || k === 'r')) this.activeHand = k === 'q' ? 'left' : 'right';
      if (down && k === ' ') this._dispatch('selectstart', this.activeHand);
      if (!down && k === ' ') this._dispatch('selectend', this.activeHand);
    };
    window.addEventListener('keydown', e => onKey(e, true));
    window.addEventListener('keyup', e => onKey(e, false));

    const dom = this.renderer.domElement;
    dom.addEventListener('click', () => {
      if (this.desktop && !this.presenting && document.pointerLockElement !== dom) dom.requestPointerLock();
    });
    document.addEventListener('mousemove', e => {
      if (this.presenting || document.pointerLockElement !== dom) return;
      // 指针锁定刚生效时浏览器可能给出一大跳 movement，钳制一下避免视角瞬间乱飞
      const mx = Math.max(-120, Math.min(120, e.movementX || 0));
      const my = Math.max(-120, Math.min(120, e.movementY || 0));
      if (this.lookLocked) {
        // 双手抓住核心把手时，鼠标横移用于旋转核心而不是转视角
        this.rotateDelta += mx;
        return;
      }
      this.yaw -= mx * 0.0019;
      this.pitch -= my * 0.0019;
      this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch));
    });
    dom.addEventListener('mousedown', e => {
      if (this.presenting) return;
      if (e.button === 0) this._dispatch('selectstart', this.activeHand);
      if (e.button === 2) this._dispatch('selectstart', getOther(this.activeHand));
    });
    dom.addEventListener('mouseup', e => {
      if (this.presenting) return;
      if (e.button === 0) this._dispatch('selectend', this.activeHand);
      if (e.button === 2) this._dispatch('selectend', getOther(this.activeHand));
    });
    dom.addEventListener('contextmenu', e => e.preventDefault());
  }

  _dispatch(type, hand) {
    const c = this.getHand(hand);
    if (c) c.dispatchEvent({ type, target: c, data: { desktopSynthetic: true } });
  }

  /** 取走双手校准期间累计的鼠标横移量 */
  consumeRotateDelta() {
    const d = this.rotateDelta;
    this.rotateDelta = 0;
    return d;
  }

  // ————————————————— 每帧更新 —————————————————

  update(dt) {
    this.presenting = this.renderer.xr.isPresenting;
    this.desktop = !this.presenting;

    if (this.presenting) {
      this._updateXRLocomotion(dt);
    } else {
      this._updateDesktopPose(dt);
      this._updateDesktopLocomotion(dt);
    }
  }

  _updateXRLocomotion(dt) {
    const session = this.renderer.xr.getSession();
    if (!session) return;

    // 用左摇杆移动
    let moveX = 0, moveY = 0, turn = 0;
    let found = false;
    for (const src of session.inputSources) {
      const gp = src.gamepad;
      if (!gp || !gp.axes) continue;
      // Quest / 常见手柄：axes[2],[3] 是摇杆；部分设备用 [0],[1]
      let ax = gp.axes[2] ?? 0;
      let ay = gp.axes[3] ?? 0;
      if (Math.abs(ax) < DEADZONE && Math.abs(ay) < DEADZONE) {
        ax = gp.axes[0] ?? 0;
        ay = gp.axes[1] ?? 0;
      }
      if (Math.abs(ax) < DEADZONE) ax = 0;
      if (Math.abs(ay) < DEADZONE) ay = 0;
      if (ax === 0 && ay === 0) continue;
      found = true;
      if (src.handedness === 'left') { moveX = ax; moveY = ay; }
      else if (src.handedness === 'right') { turn = ax; }
    }
    if (!found) this._zeroMove();

    if (moveX !== 0 || moveY !== 0) {
      const head = this.camera.getWorldQuaternion(new THREE.Quaternion());
      const e = new THREE.Euler(0, 0, 0, 'YXZ').setFromQuaternion(head);
      const yaw = e.y;
      const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      this.moveVec.set(0, 0, 0)
        .addScaledVector(forward, -moveY)
        .addScaledVector(right, moveX)
        .multiplyScalar(MOVE_SPEED * dt);
      this._translate(this.moveVec);
    } else {
      this._zeroMove();
    }

    // 右摇杆 30° 侧转
    this.snapCooldown = Math.max(0, this.snapCooldown - dt);
    if (Math.abs(turn) > 0.75 && this.snapCooldown === 0) {
      this._snapTurn(turn > 0 ? -SNAP_ANGLE : SNAP_ANGLE);
      this.snapCooldown = 0.32;
    }
  }

  _zeroMove() {
    this.moveVec.set(0, 0, 0);
  }

  _updateDesktopLocomotion(dt) {
    const f = (this.keys.has('w') ? 1 : 0) - (this.keys.has('s') ? 1 : 0);
    const s = (this.keys.has('d') ? 1 : 0) - (this.keys.has('a') ? 1 : 0);
    if (f === 0 && s === 0) { this._zeroMove(); return; }

    const speed = MOVE_SPEED * (this.keys.has('shift') ? FAST_MULT : 1) * dt;
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.moveVec.set(0, 0, 0).addScaledVector(forward, f).addScaledVector(right, s).normalize().multiplyScalar(speed);
    this._translate(this.moveVec);
  }

  _updateDesktopPose() {
    this.rig.rotation.y = this.yaw;
    this.camera.rotation.set(this.pitch, 0, 0);
    this.camera.position.set(0, 1.62, 0);

    // 手柄挂在 rig 下面，位置与朝向都必须用 rig 的局部坐标。
    // yaw 已经由 rig 统一旋转，这里只叠加 pitch，否则会转两次：
    // 表现就是“转视角时手跟不上、视角像在乱跳”。
    const forward = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, 0, 0));
    const side = new THREE.Vector3(1, 0, 0);
    const handQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, 0, 0));

    const place = (hand, sign) => {
      const c = this.getHand(hand);
      if (!c) return;
      c.position.set(0, 1.62, 0).addScaledVector(forward, 0.52).addScaledVector(side, sign * 0.3);
      c.position.y -= 0.24;
      c.quaternion.copy(handQuat);
      c.visible = true;
      c.userData.connected = true;
      c.userData.handedness = hand;
      c.userData.glove.visible = true;
      const g = c.userData.glove;
      g.traverse(m => { if (m.isMesh && m.material.emissive) m.material.emissiveIntensity = hand === this.activeHand ? 1.0 : 0.35; });
      g.scale.setScalar(hand === this.activeHand ? 1 : 0.9);
    };
    place('right', 1);
    place('left', -1);
  }

  /** 注入家具碰撞体：{ x, z, r } */
  setColliders(list) {
    this.colliders = Array.isArray(list) ? list : [];
  }

  /** 注入可行走区域：{ rooms:[{x,z,r}], corridors:[{x,z,hw,hd}] } */
  setBounds(bounds) {
    this.bounds = bounds || null;
  }

  _insideBounds(x, z) {
    const b = this.bounds;
    if (!b) return Math.hypot(x, z) <= ROOM_LIMIT;
    for (const r of b.rooms) if (Math.hypot(x - r.x, z - r.z) <= r.r) return true;
    for (const c of b.corridors) {
      if (Math.abs(x - c.x) <= c.hw && Math.abs(z - c.z) <= c.hd) return true;
    }
    return false;
  }

  _translate(vec) {
    this.rig.position.add(vec);
    const p = this.rig.position;

    // 家具碰撞：把玩家从圆形碰撞体里推出去，避免穿过桌子/台座
    for (const c of this.colliders) {
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      const d = Math.hypot(dx, dz);
      const minD = c.r + PLAYER_R;
      if (d < minD && d > 1e-4) {
        p.x = c.x + (dx / d) * minD;
        p.z = c.z + (dz / d) * minD;
      }
    }

    if (this._insideBounds(p.x, p.z)) return;

    // 走出可行走区域时，吸附到最近的区域边缘（圆厅 / 走廊并集）
    const b = this.bounds;
    if (!b) {
      const len = Math.hypot(p.x, p.z) || 1;
      p.x = (p.x / len) * ROOM_LIMIT;
      p.z = (p.z / len) * ROOM_LIMIT;
      return;
    }
    let bestX = p.x, bestZ = p.z, bestD = Infinity;
    for (const r of b.rooms) {
      const dx = p.x - r.x, dz = p.z - r.z;
      const d = Math.hypot(dx, dz) || 1;
      const cx = r.x + dx / d * r.r;
      const cz = r.z + dz / d * r.r;
      const dd = (cx - p.x) ** 2 + (cz - p.z) ** 2;
      if (dd < bestD) { bestD = dd; bestX = cx; bestZ = cz; }
    }
    for (const c of b.corridors) {
      const cx = Math.min(c.x + c.hw, Math.max(c.x - c.hw, p.x));
      const cz = Math.min(c.z + c.hd, Math.max(c.z - c.hd, p.z));
      const dd = (cx - p.x) ** 2 + (cz - p.z) ** 2;
      if (dd < bestD) { bestD = dd; bestX = cx; bestZ = cz; }
    }
    p.x = bestX;
    p.z = bestZ;
  }

  _snapTurn(angle) {
    // 绕头部位置旋转，避免视角平移
    const head = this.camera.getWorldPosition(new THREE.Vector3());
    const off = head.clone().sub(this.rig.position);
    const c = Math.cos(angle), s = Math.sin(angle);
    const nx = off.x * c + off.z * s;
    const nz = -off.x * s + off.z * c;
    this.rig.position.x += off.x - nx;
    this.rig.position.z += off.z - nz;
    this.rig.rotation.y += angle;
  }

  /** 头部世界位置 */
  headWorld(out = new THREE.Vector3()) {
    return this.camera.getWorldPosition(out);
  }
}

function getOther(h) { return h === 'left' ? 'right' : 'left'; }
