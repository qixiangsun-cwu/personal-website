import * as THREE from 'three';
import { LAYOUT, terrainHeight, collidesWithTree, blockedBy } from './layout.js';
import { clamp } from './util.js';

const Y_AXIS = new THREE.Vector3(0, 1, 0);

export class Player {
  constructor({ renderer, scene, camera, rig }) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.rig = rig;
    this.xr = false;
    this.enabled = false;
    this.clock = new THREE.Clock();

    this.camera.position.set(0, 1.62, 0);
    rig.position.set(LAYOUT.spawn.x, 0, LAYOUT.spawn.z);
    rig.rotation.y = Math.PI;

    /* ---- VR 手柄 ---- */
    this.controllers = [];
    this.hands = [];
    for (let i = 0; i < 2; i++) {
      const ctrl = renderer.xr.getController(i);
      ctrl.userData.index = i;
      ctrl.userData.gamepad = null;
      ctrl.userData.handedness = i === 0 ? 'left' : 'right';
      ctrl.addEventListener('connected', (e) => {
        ctrl.userData.gamepad = e.data.gamepad;
        ctrl.userData.handedness = e.data.handedness || ctrl.userData.handedness;
      });
      ctrl.addEventListener('disconnected', () => { ctrl.userData.gamepad = null; });
      rig.add(ctrl);
      this.controllers.push(ctrl);

      const rayGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)
      ]);
      const rayMat = new THREE.LineBasicMaterial({ color: 0x8fe6ff, transparent: true, opacity: 0.65 });
      const ray = new THREE.Line(rayGeo, rayMat);
      ray.scale.z = 3.2;
      ctrl.add(ray);

      const hand = {
        index: i, isXR: true, group: ctrl, anchor: ctrl,
        ray, trigger: false, prevTrigger: false, squeeze: false, prevSqueeze: false,
        position: new THREE.Vector3(), previous: new THREE.Vector3(), velocity: new THREE.Vector3(),
        rayOrigin: new THREE.Vector3(), rayDir: new THREE.Vector3(0, 0, -1)
      };
      this.hands.push(hand);
    }

    /* ---- 桌面端虚拟手 ---- */
    this.desktopHand = new THREE.Group();
    this.desktopHand.position.set(0.22, -0.18, -0.4);
    camera.add(this.desktopHand);
    this.desktopHandObj = {
      index: 99, isXR: false, group: this.desktopHand, anchor: this.desktopHand,
      ray: null, trigger: false, alt: false, prevTrigger: false, squeeze: false, prevSqueeze: false,
      position: new THREE.Vector3(), previous: new THREE.Vector3(), velocity: new THREE.Vector3(),
      rayOrigin: new THREE.Vector3(), rayDir: new THREE.Vector3(0, 0, -1)
    };

    /* ---- 瞬移指示 ---- */
    this.teleport = {
      active: false, valid: false, point: new THREE.Vector3(),
      marker: null, line: null
    };
    const marker = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.42, 32),
      new THREE.MeshBasicMaterial({ color: 0x8fe6ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    );
    marker.rotation.x = -Math.PI / 2;
    marker.visible = false;
    this.scene.add(marker);
    this.teleport.marker = marker;

    const pts = new Float32Array(24 * 3);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({
      color: 0x8fe6ff, transparent: true, opacity: 0.7, depthWrite: false
    }));
    line.visible = false;
    this.scene.add(line);
    this.teleport.line = line;

    this.stickCooldown = 0;
    this.teleportArming = false;
    // 桌面鼠标移动量（供摇树等交互当“手部速度”用）
    this.mouseMotion = 0;

    this._setupDesktop();
    this._setupXRSession();
  }

  /* ------------------------------------------------------------------ */
  _setupDesktop() {
    const dom = this.renderer.domElement;
    this.mouseDown = false;
    this.keys = new Set();
    this.lookEnabled = false;

    document.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'KeyQ') this.snapTurn(Math.PI / 6);
      if (e.code === 'KeyE') this.snapTurn(-Math.PI / 6);
      if (e.code === 'KeyF') this.toggleFullscreen();
    });
    document.addEventListener('keyup', (e) => this.keys.delete(e.code));

    dom.addEventListener('mousedown', (e) => {
      if (this.xr) return;
      if (e.button === 0) {
        // 左键：特效类交互（水面、花朵、摇树、星盘、投石）
        if (!this.lookEnabled) this.lock();
        this.desktopHandObj.trigger = true;
      }
      if (e.button === 2) {
        // 右键：拾取 / 垂钓 / 献祭
        this.desktopHandObj.alt = true;
      }
      if (e.button === 1) {
        // 中键：瞄准瞬移
        e.preventDefault();
        this.teleportArming = true;
        this._desktopAimTeleport();
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (this.xr) return;
      if (e.button === 0) this.desktopHandObj.trigger = false;
      if (e.button === 2) this.desktopHandObj.alt = false;
      if (e.button === 1 && this.teleportArming) {
        this.teleportArming = false;
        if (this.teleport.valid) this.teleportTo(this.teleport.point.x, this.teleport.point.z);
        this._hideTeleport();
      }
    });
    window.addEventListener('blur', () => {
      this.desktopHandObj.trigger = false;
      this.desktopHandObj.alt = false;
    });
    dom.addEventListener('contextmenu', (e) => e.preventDefault());

    dom.addEventListener('mousemove', (e) => {
      this.mouseMotion += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
      if (this.xr || !this.lookEnabled) return;
      const mx = e.movementX || 0;
      const my = e.movementY || 0;
      this.rig.rotation.y -= mx * 0.0022;
      this.camera.rotation.x = clamp(this.camera.rotation.x - my * 0.0020, -1.15, 1.05);
      if (this.teleportArming) this._desktopAimTeleport();
    });

    document.addEventListener('pointerlockchange', () => {
      this.lookEnabled = document.pointerLockElement === dom;
    });
    document.addEventListener('pointerlockerror', (e) => {
      e.preventDefault?.();
      this.lookEnabled = false;
    });

    dom.addEventListener('click', () => {
      if (!this.xr && !this.lookEnabled && this.enabled) this.lock();
    });
  }

  lock() {
    if (this.xr) return;
    try {
      const p = this.renderer.domElement.requestPointerLock?.();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (e) {
      /* 浏览器可能因为 iframe / 用户手势限制拒绝指针锁定，忽略即可 */
    }
  }

  toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  }

  _setupXRSession() {
    this.renderer.xr.addEventListener('sessionstart', () => {
      this.xr = true;
      this.lookEnabled = false;
      this.camera.rotation.x = 0;
      this.teleportTo(LAYOUT.spawn.x, LAYOUT.spawn.z);
      this.onXRChange?.(true);
    });
    this.renderer.xr.addEventListener('sessionend', () => {
      this.xr = false;
      this.onXRChange?.(false);
    });
  }

  get activeHands() {
    return this.xr ? this.hands : [this.desktopHandObj];
  }

  /* ------------------------------------------------------------------ */
  snapTurn(angle) {
    const head = this.camera.getWorldPosition(new THREE.Vector3());
    const off = new THREE.Vector3(head.x - this.rig.position.x, 0, head.z - this.rig.position.z);
    off.applyAxisAngle(Y_AXIS, angle);
    this.rig.rotation.y += angle;
    this.rig.position.x = head.x - off.x;
    this.rig.position.z = head.z - off.z;
  }

  teleportTo(x, z) {
    const y = terrainHeight(x, z);
    if (this.xr) {
      const off = this.camera.position.clone().applyQuaternion(this.rig.quaternion);
      this.rig.position.set(x - off.x, y, z - off.z);
      const headOffset = this.camera.position.y;
      this.rig.position.y = y - (headOffset - 1.62);
    } else {
      this.rig.position.set(x, y, z);
      this.camera.position.set(0, 1.62, 0);
    }
    this.teleport.point.set(x, y, z);
  }

  teleportToPoint(x, z, y) {
    if (y !== undefined) {
      this.rig.position.set(x, y, z);
      if (!this.xr) this.camera.position.set(0, 1.62, 0);
      return;
    }
    this.teleportTo(x, z);
  }

  canStandAt(x, z) {
    if (Math.hypot(x - LAYOUT.lake.x, z - LAYOUT.lake.z) < LAYOUT.lake.r + 0.6) return false;
    if (Math.hypot(x, z) > 88) return false;
    // 树干阻挡：走路与瞬移落点都不能落进树里
    if (collidesWithTree(x, z, 0.32)) return false;
    // 关闭的石门等动态阻挡
    if (blockedBy(x, z)) return false;
    return true;
  }

  _hideTeleport() {
    this.teleport.marker.visible = false;
    this.teleport.line.visible = false;
    this.teleport.active = false;
  }

  _desktopAimTeleport() {
    const origin = this.camera.getWorldPosition(new THREE.Vector3());
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.getWorldQuaternion(new THREE.Quaternion()));
    const ray = new THREE.Raycaster(origin, dir);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hit = new THREE.Vector3();
    if (ray.ray.intersectPlane(plane, hit)) {
      const d = hit.distanceTo(origin);
      const valid = d < 26 && this.canStandAt(hit.x, hit.z);
      this.teleport.point.set(hit.x, terrainHeight(hit.x, hit.z), hit.z);
      this.teleport.valid = valid;
      this.teleport.marker.position.copy(this.teleport.point).add(new THREE.Vector3(0, 0.03, 0));
      this.teleport.marker.visible = true;
      this.teleport.marker.material.color.setHex(valid ? 0x8fe6ff : 0xff7f7f);
    } else {
      this.teleport.valid = false;
      this.teleport.marker.visible = false;
    }
  }

  /* ------------------------------------------------------------------ */
  _readXRInput() {
    const [l, r] = this.controllers;
    const left = this.hands.find((h) => h.group.userData.handedness === 'left') || this.hands[0];
    const right = this.hands.find((h) => h.group.userData.handedness === 'right') || this.hands[1];

    for (const hand of this.hands) {
      const gp = hand.group.userData.gamepad;
      hand.prevTrigger = hand.trigger;
      hand.prevSqueeze = hand.squeeze;
      if (gp) {
        hand.trigger = !!(gp.buttons[0] && gp.buttons[0].pressed);
        hand.squeeze = !!(gp.buttons[1] && gp.buttons[1].pressed);
      }
      hand.group.getWorldPosition(hand.position);
      hand.velocity.copy(hand.position).sub(hand.previous).divideScalar(Math.max(1e-3, this._dt || 0.016));
      hand.previous.copy(hand.position);
      hand.rayOrigin.copy(hand.position);
      hand.rayDir.set(0, 0, -1).applyQuaternion(hand.group.getWorldQuaternion(new THREE.Quaternion()));
    }

    // 摇杆：左摇杆转向，右摇杆瞬移
    const leftStick = left.group.userData.gamepad;
    const rightStick = right.group.userData.gamepad;
    this.stickCooldown = Math.max(0, this.stickCooldown - (this._dt || 0.016));
    if (leftStick && this.stickCooldown <= 0) {
      const x = leftStick.axes[2] || 0;
      if (Math.abs(x) > 0.72) {
        this.snapTurn(x > 0 ? -Math.PI / 6 : Math.PI / 6);
        this.stickCooldown = 0.38;
      }
    }

    if (rightStick) {
      // xr-standard 里摇杆 Y 轴向上是 -1，但不同浏览器/模拟器符号不一致，
      // 这里接受正负两个方向，避免出现「往前推反而往后传」
      const y = rightStick.axes[3] || 0;
      if (Math.abs(y) > 0.65) {
        this.teleportArming = true;
        this._aimTeleport(right);
      } else if (this.teleportArming) {
        this.teleportArming = false;
        if (this.teleport.valid) this.teleportTo(this.teleport.point.x, this.teleport.point.z);
        this._hideTeleport();
      }
    }
    return { left, right };
  }

  _aimTeleport(hand) {
    const origin = hand.rayOrigin.clone();
    const dir = hand.rayDir.clone();
    dir.y += 0.35;
    dir.normalize();

    const pts = [];
    const vel = dir.multiplyScalar(11);
    const pos = origin.clone();
    let landed = null;
    const step = 0.055;
    for (let i = 0; i < 26; i++) {
      vel.y -= 9.8 * step;
      pos.addScaledVector(vel, step);
      pts.push(pos.clone());
      const ground = terrainHeight(pos.x, pos.z);
      if (pos.y <= ground + 0.05) {
        landed = new THREE.Vector3(pos.x, ground, pos.z);
        break;
      }
    }
    const arr = this.teleport.line.geometry.attributes.position.array;
    for (let i = 0; i < 24; i++) {
      const p = pts[Math.min(i, pts.length - 1)] || origin;
      arr[i * 3] = p.x; arr[i * 3 + 1] = p.y; arr[i * 3 + 2] = p.z;
    }
    this.teleport.line.geometry.attributes.position.needsUpdate = true;
    this.teleport.line.visible = true;

    if (landed && origin.distanceTo(landed) < 13 && this.canStandAt(landed.x, landed.z)) {
      this.teleport.valid = true;
      this.teleport.point.copy(landed);
      this.teleport.marker.material.color.setHex(0x8fe6ff);
    } else {
      this.teleport.valid = false;
      this.teleport.marker.material.color.setHex(0xff7f7f);
      if (landed) this.teleport.point.copy(landed);
    }
    this.teleport.marker.position.set(this.teleport.point.x, this.teleport.point.y + 0.05, this.teleport.point.z);
    this.teleport.marker.visible = true;
  }

  _updateDesktop(dt) {
    if (!this.enabled) return;
    const speed = 2.4;
    let x = 0, z = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (x || z) {
      const len = Math.hypot(x, z);
      x /= len; z /= len;
      const dir = new THREE.Vector3(x, 0, z).applyAxisAngle(Y_AXIS, this.rig.rotation.y);
      const nx = this.rig.position.x + dir.x * speed * dt;
      const nz = this.rig.position.z + dir.z * speed * dt;
      if (this.canStandAt(nx, nz)) {
        this.rig.position.x = nx;
        this.rig.position.z = nz;
        this.rig.position.y = terrainHeight(nx, nz);
      }
    }

    // 桌面虚拟手 + 射线
    const hand = this.desktopHandObj;
    hand.prevTrigger = hand.trigger;
    hand.prevSqueeze = hand.squeeze;
    const camPos = this.camera.getWorldPosition(new THREE.Vector3());
    if (hand._init) {
      hand.velocity.copy(camPos).sub(hand.previous).divideScalar(Math.max(dt, 1e-3));
    } else {
      hand.velocity.set(0, 0, 0);
      hand._init = true;
    }
    hand.previous.copy(camPos);
    this.camera.getWorldDirection(hand.rayDir);
    hand.rayOrigin.copy(camPos);
    hand.position.copy(camPos).addScaledVector(hand.rayDir, 0.35);
    hand.group.position.set(0.2, -0.16, -0.4);

    // 按住右键时持续更新落点
    if (this.teleportArming) this._desktopAimTeleport();
  }

  update(dt) {
    this._dt = dt;
    if (this.xr) this._readXRInput();
    else this._updateDesktop(dt);
  }
}
