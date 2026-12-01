/**
 * xr-rig.js — 玩家装配体 / 手柄与裸手 / 移动系统
 * 移动：摇杆滑步 + 抛物线落点传送（可选隧道遮罩）
 * 降级：手部追踪缺失→手柄；眼动缺失→头显朝向 dwell；无触觉马达→音效
 */
import * as THREE from 'three';
import { EYE_HEIGHT } from './config.js?v=20261116h';

const DEADZONE = 0.16;
const SNAP_ANGLE = Math.PI / 4;   // Snap 45°（舒适度验收项）
const SNAP_COOLDOWN = 0.35;
const RESET_HOLD = 0.8;           // 长按 B/Y 0.8s 一键重置视角

/** 统一指针：XR 手柄 / 裸手 / 桌面鼠标共用一套事件。 */
export class Pointer {
  constructor(id, object, handedness, isXR) {
    this.id = id;
    this.object = object;
    this.handedness = handedness;
    this.isXR = isXR;
    this.selecting = false;
    this.squeezing = false;
    this.trigger = 0;
    this.grip = 0;
    this.hover = null;
    this.rayLength = isXR ? 4.5 : 3.2;
    this._origin = new THREE.Vector3();
    this._dir = new THREE.Vector3(0, 0, -1);
    this._q = new THREE.Quaternion();
    this.onSelectStart = null;
    this.onSelectEnd = null;
    this.onSqueezeStart = null;
    this.onSqueezeEnd = null;
  }

  getRay() {
    this.object.updateWorldMatrix(true, false);
    this.object.getWorldPosition(this._origin);
    this.object.getWorldQuaternion(this._q);
    this._dir.set(0, 0, -1).applyQuaternion(this._q).normalize();
    return { origin: this._origin, dir: this._dir };
  }
}

export class XRRig {
  constructor(renderer, scene, camera, physics, audio) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.physics = physics;
    this.audio = audio;

    this.rig = new THREE.Group();
    this.rig.name = 'PLAYER_RIG';
    scene.add(this.rig);
    this.rig.add(camera);
    camera.position.set(0, EYE_HEIGHT, 0);

    this.pointers = [];
    this.headPointer = new Pointer('head', camera, 'none', true);
    this.headPointer.rayLength = 6.0;

    this.moving = 0;
    this.distance = 0;   // 累计移动距离（米），供 XR 工程面板统计
    // XR 工程面板可切换的舒适度设置
    this.settings = {
      locomotion: 'teleport',   // 'teleport' | 'smooth'
      turning: 'snap',          // 'snap' | 'smooth'
      vignette: 0.5,            // 隧道遮罩强度系数 0 / 0.3 / 0.5 / 0.75
      posture: 'standing',      // 'standing' | 'sitting'
      hand: 'right'             // 触发瞬移的惯用手
    };
    this.onComfort = null;      // 转向/传送时的黑屏回调（由 main.js 注入）
    this.desktop = { keys: new Set(), yaw: 0, pitch: 0, locked: false, lookSpeed: 0.0022, speed: 3.0 };
    this.desktopPick = false;   // 本次点击是否已命中物件（命中则不请求指针锁定）
    this._snapCooldown = 0;
    this._lastStick = { l: 0, r: 0 };
    this._teleport = { active: false, pointer: null, target: null };
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();

    this._buildControllers();
    this._buildHands();
    this._buildTeleportVisuals();
    this._bindDesktop();
  }

  /* ---------- 手柄 ---------- */

  _buildControllers() {
    for (let i = 0; i < 2; i++) {
      const controller = this.renderer.xr.getController(i);
      controller.name = `CONTROLLER_${i}`;
      this.rig.add(controller);

      // 手柄模型用基础几何拼，避免依赖外部模型资源（离线可用）
      const grip = this.renderer.xr.getControllerGrip(i);
      const body = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.021, 0.085, 4, 10),
        new THREE.MeshStandardMaterial({ color: 0x2a2f32, roughness: 0.55, metalness: 0.45 })
      );
      body.rotation.x = Math.PI / 2.6;
      body.position.set(0, -0.012, 0.035);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.032, 0.005, 6, 20),
        new THREE.MeshStandardMaterial({ color: 0xc9a05a, roughness: 0.4, metalness: 0.8 })
      );
      ring.rotation.x = Math.PI / 2;
      grip.add(body, ring);
      this.rig.add(grip);

      const rayGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -this.pointers.length ? -1 : -1)
      ]);
      const rayMat = new THREE.LineBasicMaterial({ color: 0xc9a05a, transparent: true, opacity: 0.32, toneMapped: false });
      const ray = new THREE.Line(rayGeo, rayMat);
      ray.scale.z = 4.5;
      ray.name = `RAY_${i}`;
      controller.add(ray);

      const tip = new THREE.Mesh(
        new THREE.SphereGeometry(0.012, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xe8e2d3, transparent: true, opacity: 0.65, toneMapped: false })
      );
      controller.add(tip);

      const p = new Pointer(i, controller, i === 0 ? 'left' : 'right', true);
      p.ray = ray;

      controller.addEventListener('selectstart', () => {
        p.selecting = true;
        if (p.onSelectStart) p.onSelectStart(p);
      });
      controller.addEventListener('selectend', () => {
        p.selecting = false;
        if (p.onSelectEnd) p.onSelectEnd(p);
      });
      controller.addEventListener('connected', (e) => {
        p.inputSource = e.data;
        p.handedness = e.data.handedness || p.handedness;
        controller.visible = true;
      });
      controller.addEventListener('disconnected', () => {
        p.inputSource = null;
        controller.visible = false;
      });

      const onSqueezeStart = () => {
        p.squeezing = true;
        // 只让惯用手起传送弧，另一只手不抢
        if (p.handedness === this.settings.hand) this._beginTeleport(p);
        if (p.onSqueezeStart) p.onSqueezeStart(p);
      };
      const onSqueezeEnd = () => {
        p.squeezing = false;
        this._endTeleport(p);
        if (p.onSqueezeEnd) p.onSqueezeEnd(p);
      };
      controller.addEventListener('squeezestart', onSqueezeStart);
      controller.addEventListener('squeezeend', onSqueezeEnd);

      this.pointers.push(p);
    }
  }

  /** 裸手：用关节小球表现手部，pinch 即 select，复用同一套回调。 */
  _buildHands() {
    this.hands = [];
    for (let i = 0; i < 2; i++) {
      const hand = this.renderer.xr.getHand(i);
      hand.name = `HAND_${i}`;
      hand.visible = false;
      this.rig.add(hand);
      this.hands.push(hand);

      const addJointDots = () => {
        if (hand.userData.dots || !hand.joints) return;
        const g = new THREE.Group();
        g.name = 'HAND_DOTS';
        const geo = new THREE.SphereGeometry(0.0085, 6, 6);
        const mat = new THREE.MeshStandardMaterial({ color: 0xd8cfbe, roughness: 0.8, emissive: 0x1a2420, emissiveIntensity: 0.6 });
        for (const key of Object.keys(hand.joints)) {
          if (key === 'wrist') continue;
          const dot = new THREE.Mesh(geo, mat);
          hand.joints[key].add(dot);
        }
        const wrist = new THREE.Mesh(
          new THREE.SphereGeometry(0.022, 10, 10),
          new THREE.MeshStandardMaterial({ color: 0xbfae92, roughness: 0.9, emissive: 0x2a3a33, emissiveIntensity: 0.8 })
        );
        if (hand.joints.wrist) hand.joints.wrist.add(wrist);
        hand.userData.dots = g;
      };

      hand.addEventListener('connected', (e) => {
        if (e.data && e.data.hand) {
          hand.visible = true;
          setTimeout(addJointDots, 200);
          // 手部追踪存在时，把该手的指针换成裸手位姿
          const p = this.pointers[i];
          if (p) {
            p.object = hand;
            p.isXR = true;
            p.usingHand = true;
          }
          hand.addEventListener('selectstart', () => {
            const p2 = this.pointers[i];
            if (p2 && p2.usingHand) {
              p2.selecting = true;
              if (p2.onSelectStart) p2.onSelectStart(p2);
            }
          });
          hand.addEventListener('selectend', () => {
            const p2 = this.pointers[i];
            if (p2 && p2.usingHand) {
              p2.selecting = false;
              if (p2.onSelectEnd) p2.onSelectEnd(p2);
            }
          });
        }
      });
      hand.addEventListener('disconnected', () => {
        hand.visible = false;
        const p = this.pointers[i];
        if (p && p.usingHand) {
          p.usingHand = false;
          p.object = this.renderer.xr.getController(i);
        }
      });
    }
  }

  /* ---------- 传送 ---------- */

  _buildTeleportVisuals() {
    this.teleportGroup = new THREE.Group();
    this.teleportGroup.visible = false;
    this.scene.add(this.teleportGroup);

    const geo = new THREE.BufferGeometry();
    const pts = new Float32Array(33 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    this.teleportLine = new THREE.Line(geo, new THREE.LineDashedMaterial({
      color: 0x4fbfa6, dashSize: 0.12, gapSize: 0.08, transparent: true, opacity: 0.85, toneMapped: false
    }));
    this.teleportLine.frustumCulled = false;
    this.teleportGroup.add(this.teleportLine);

    this.teleportMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.34, 32),
      new THREE.MeshBasicMaterial({ color: 0x4fbfa6, transparent: true, opacity: 0.75, side: THREE.DoubleSide, toneMapped: false })
    );
    this.teleportMarker.rotation.x = -Math.PI / 2;
    this.teleportGroup.add(this.teleportMarker);

    this.teleportValid = new THREE.Mesh(
      new THREE.CircleGeometry(0.26, 24),
      new THREE.MeshBasicMaterial({ color: 0x4fbfa6, transparent: true, opacity: 0.12, side: THREE.DoubleSide, toneMapped: false })
    );
    this.teleportValid.rotation.x = -Math.PI / 2;
    this.teleportGroup.add(this.teleportValid);
  }

  _beginTeleport(p) {
    this._teleport.active = true;
    this._teleport.pointer = p;
    this.teleportGroup.visible = true;
  }

  _endTeleport(p) {
    if (!this._teleport.active || (this._teleport.pointer && this._teleport.pointer !== p)) return;
    this._teleport.active = false;
    this.teleportGroup.visible = false;
    const target = this._teleport.target;
    if (target) {
      this.fadeTo(target, 0.28);
      this.hapticBoth(0.5, 60);
      if (this.onComfort) this.onComfort('teleport');
    }
    this._teleport.target = null;
  }

  _updateTeleportArc() {
    const p = this._teleport.pointer;
    if (!p) return;
    const { origin, dir } = p.getRay();
    const speed = 7.2;
    const pos = this._tmp.copy(origin);
    const vel = this._tmp2.copy(dir).multiplyScalar(speed);
    vel.y += 1.4;

    const positions = this.teleportLine.geometry.attributes.position;
    const gravity = -9.81;
    let hit = null;
    const step = 0.055;
    let x = pos.x, y = pos.y, z = pos.z;
    let vx = vel.x, vy = vel.y, vz = vel.z;

    const raycaster = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);

    for (let i = 0; i < 33; i++) {
      positions.setXYZ(i, x, y, z);
      if (i > 0 && y < 0.06) {
        hit = new THREE.Vector3(x, 0.02, z);
        for (let j = i; j < 33; j++) positions.setXYZ(j, x, 0.02, z);
        break;
      }
      // 射线检测：避免穿墙传送
      raycaster.set(new THREE.Vector3(x, y, z), new THREE.Vector3(vx, vy, vz).normalize());
      raycaster.far = step * Math.hypot(vx, vy, vz) * 1.4;
      const hits = raycaster.intersectObjects(this._collisionMeshes(), false);
      if (hits.length) {
        hit = hits[0].point.clone();
        if (hits[0].face) {
          const n = hits[0].face.normal.clone().transformDirection(hits[0].object.matrixWorld);
          if (n.y < 0.55) hit = null; // 打在墙上，不允许传送
        }
        for (let j = i; j < 33; j++) positions.setXYZ(j, hit ? hit.x : x, hit ? hit.y : y, hit ? hit.z : z);
        break;
      }
      x += vx * step;
      y += vy * step;
      z += vz * step;
      vy += gravity * step;
    }
    positions.needsUpdate = true;

    // 落地兜底：射线向下找地板
    if (!hit) {
      raycaster.set(new THREE.Vector3(x, Math.max(y, 0.6), z), down);
      raycaster.far = 4;
      const hits = raycaster.intersectObjects(this._collisionMeshes(), false);
      if (hits.length) hit = hits[0].point.clone();
    }

    this._teleport.target = hit;
    this.teleportGroup.visible = !!hit;
    if (hit) {
      this.teleportMarker.position.set(hit.x, 0.03, hit.z);
      this.teleportValid.position.set(hit.x, 0.028, hit.z);
      this.teleportLine.computeLineDistances();
    }
  }

  _collisionMeshes() {
    const list = [];
    if (this.world && this.world.current) {
      this.world.current.group.traverse((o) => {
        if (o.isMesh && o.visible) list.push(o);
      });
    }
    return list;
  }

  attachWorld(world) { this.world = world; }

  /** 进入 / 退出 VR 时切换相机高度基准（local-floor 下由头显提供真实身高）。 */
  setXRMode(on) {
    this.camera.position.y = on ? 0 : this.desktopEyeHeight();
    this.camera.rotation.set(0, 0, 0);
    this.rig.position.y = 0;
  }

  /** 桌面预览时的眼高：坐姿 1.18m，站立取 EYE_HEIGHT。 */
  desktopEyeHeight() {
    return this.settings.posture === 'sitting' ? 1.18 : EYE_HEIGHT;
  }

  setPosture(posture) {
    this.settings.posture = posture === 'sitting' ? 'sitting' : 'standing';
    if (!this.renderer.xr.isPresenting) this.camera.position.y = this.desktopEyeHeight();
  }

  /* ---------- 桌面 ---------- */

  _bindDesktop() {
    const canvas = this.renderer.domElement;

    canvas.addEventListener('mousedown', (e) => {
      if (this.renderer.xr.isPresenting) return;
      if (e.button !== 0) return;
      this.desktopPick = false;
      const p = this.desktopPointer;
      p.selecting = true;
      if (p.onSelectStart) p.onSelectStart(p);
    });
    window.addEventListener('mouseup', (e) => {
      if (this.renderer.xr.isPresenting) return;
      if (e.button !== 0) return;
      const p = this.desktopPointer;
      p.selecting = false;
      if (p.onSelectEnd) p.onSelectEnd(p);
    });

    canvas.addEventListener('click', () => {
      if (this.renderer.xr.isPresenting) return;
      // 点到物件 / 正在拖 UI 面板时不抢指针锁定：否则「想拾取」会变成「进 Esc 退出模式」
      if (this.desktopPick || this.uiCapture) { this.desktopPick = false; return; }
      if (!this.desktop.locked && !this.desktop.noLock) {
        canvas.requestPointerLock?.();
      }
    });

    document.addEventListener('pointerlockchange', () => {
      this.desktop.locked = document.pointerLockElement === canvas;
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.desktop.locked) return;
      this.desktop.yaw -= e.movementX * this.desktop.lookSpeed;
      this.desktop.pitch -= e.movementY * this.desktop.lookSpeed;
      this.desktop.pitch = Math.max(-1.35, Math.min(1.2, this.desktop.pitch));
    });

    window.addEventListener('keydown', (e) => {
      this.desktop.keys.add(e.code);
      if (e.code === 'Space') e.preventDefault();
      if (e.code === 'KeyH' || e.code === 'Escape') {
        document.dispatchEvent(new CustomEvent('toggle-help'));
      }
      if (e.code === 'KeyM') {
        document.dispatchEvent(new CustomEvent('toggle-mute'));
      }
    });
    window.addEventListener('keyup', (e) => this.desktop.keys.delete(e.code));
    window.addEventListener('blur', () => this.desktop.keys.clear());

    // 桌面指针：从相机中心发射，select 由鼠标左键驱动
    this.desktopPointer = new Pointer('desktop', this.camera, 'right', false);
    // 3 米太短：站门口够不到 5.5 米外的钥匙，桌面预览容易误判成「拾取失效」
    this.desktopPointer.rayLength = 6.0;
    this.pointers.push(this.desktopPointer);
  }

  /* ---------- 定位 ---------- */

  teleportTo(x, z, yaw) {
    this.rig.position.set(x, 0, z);
    this._spawn = { x, z, yaw: yaw || 0 };
    if (yaw != null) {
      this.rig.rotation.y = yaw;
      this.desktop.yaw = yaw;
      this.desktop.pitch = 0;
      this.camera.rotation.set(0, 0, 0);
    }
  }

  /** 一键重置：回本场景出生点、正视前方、取消未完成的传送。 */
  resetView() {
    const s = this._spawn || { x: 0, z: 0, yaw: 0 };
    this.rig.position.set(s.x, 0, s.z);
    this.rig.rotation.y = s.yaw;
    this.desktop.yaw = s.yaw;
    this.desktop.pitch = 0;
    this.camera.rotation.set(0, 0, 0);
    this._teleport.active = false;
    this._snapCooldown = 0.4;
    if (this.audio) this.audio.sfx('teleport');
    if (this.onComfort) this.onComfort('teleport');
  }

  fadeTo(pos, dur = 0.3) {
    const start = this.rig.position.clone();
    const end = new THREE.Vector3(pos.x, 0, pos.z);
    if (end.distanceTo(start) > 0.15) {
      this.distance += Math.hypot(end.x - start.x, end.z - start.z);
      this.audio && this.audio.sfx('teleport');
    }
    this.rig.position.copy(end);
  }

  /* ---------- 每帧 ---------- */

  update(dt, session) {
    this._snapCooldown = Math.max(0, this._snapCooldown - dt);

    if (this.renderer.xr.isPresenting) {
      this._updateXRInput(dt);
    } else {
      this._updateDesktop(dt);
    }

    if (this._teleport.active) this._updateTeleportArc();
  }

  _updateXRInput(dt) {
    const session = this.renderer.xr.getSession();
    if (!session) return;
    let moving = 0;
    let resetHeld = false;

    for (const src of session.inputSources) {
      const gp = src.gamepad;
      if (!gp) continue;
      const axes = gp.axes;
      const sx = axes[2] != null ? axes[2] : (axes[0] || 0);
      const sy = axes[3] != null ? axes[3] : (axes[1] || 0);
      const mag = Math.hypot(sx, sy);

      // B / Y 长按 → 一键重置（与摇杆值无关，先判）
      const by = gp.buttons[5];
      if (by && by.pressed) resetHeld = true;

      if (mag < DEADZONE) continue;

      if (src.handedness === 'left') {
        // 左摇杆：平滑范式下才滑步；瞬移范式交给握把抛物线
        if (this.settings.locomotion === 'smooth') {
          const speed = this.desktop.speed * 0.85 * Math.min(1, mag) * dt;
          const head = new THREE.Quaternion();
          this.camera.getWorldQuaternion(head);
          const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(head);
          forward.y = 0;
          forward.normalize();
          const right = new THREE.Vector3(1, 0, 0).applyQuaternion(head);
          right.y = 0;
          right.normalize();

          const delta = new THREE.Vector3()
            .addScaledVector(right, sx * speed)
            .addScaledVector(forward, -sy * speed);
          this._move(delta);
          moving = Math.max(moving, mag);
        }
      } else if (this.settings.turning === 'smooth') {
        // 右摇杆：平滑转向
        this.rig.rotation.y -= sx * 1.7 * Math.min(1, mag) * dt;
      } else {
        // 右摇杆：Snap 45° 跳转
        if (Math.abs(sx) > 0.72 && this._snapCooldown <= 0) {
          this.rig.rotation.y -= Math.sign(sx) * SNAP_ANGLE;
          this._snapCooldown = SNAP_COOLDOWN;
          this.audio && this.audio.sfx('click');
          this.hapticBoth(0.4, 45);
          if (this.onComfort) this.onComfort('turn');
        }
      }

      // 扳机 / 握把 值（部分设备用于手势）
      const trig = gp.buttons[0];
      const grip = gp.buttons[1];
      for (const p of this.pointers) {
        if (p.isXR && p.id === session.inputSources.indexOf(src)) {
          p.trigger = trig ? trig.value : 0;
          p.grip = grip ? grip.value : 0;
        }
      }
    }

    // 长按 B/Y 重置视角
    if (resetHeld) {
      this._resetHold = (this._resetHold || 0) + dt;
      if (this._resetHold > RESET_HOLD && !this._resetFired) {
        this._resetFired = true;
        this.resetView();
        if (this.onReset) this.onReset();
      }
    } else {
      this._resetHold = 0;
      this._resetFired = false;
    }

    this.moving = moving;
  }

  _updateDesktop(dt) {
    const k = this.desktop.keys;
    let f = 0, r = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) f += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) r += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) r -= 1;

    if (f || r) {
      const speed = this.desktop.speed * dt;
      const yaw = this.rig.rotation.y;
      const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const delta = new THREE.Vector3().addScaledVector(forward, f * speed).addScaledVector(right, r * speed);
      this._move(delta);
      this.moving = 1;
    } else this.moving = 0;

    // 视角
    this.rig.rotation.y = this.desktop.yaw;
    this.camera.rotation.x = this.desktop.pitch;

    // 空格：朝准星落点传送
    if (k.has('Space') && this._snapCooldown <= 0) {
      this._snapCooldown = 0.5;
      const origin = this.camera.getWorldPosition(new THREE.Vector3());
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.getWorldQuaternion(new THREE.Quaternion()));
      const rc = new THREE.Raycaster(origin, dir, 0, 8);
      const hits = rc.intersectObjects(this._collisionMeshes(), false);
      let target = null;
      if (hits.length) {
        const p = hits[0].point;
        const n = hits[0].face ? hits[0].face.normal.clone().transformDirection(hits[0].object.matrixWorld) : new THREE.Vector3(0, 1, 0);
        if (n.y > 0.5) target = p;
      } else {
        const guess = origin.clone().addScaledVector(dir.clone().setY(0).normalize(), 2.6);
        target = new THREE.Vector3(guess.x, 0, guess.z);
      }
      if (target) {
        this.fadeTo(target);
        if (this.onComfort) this.onComfort('teleport');
      }
    }
  }

  _move(delta) {
    const next = this.rig.position.clone().add(delta);
    const probe = new THREE.Vector3(next.x, EYE_HEIGHT, next.z);
    this.physics.resolvePlayer(probe, 0.32);
    const moved = Math.hypot(probe.x - this.rig.position.x, probe.z - this.rig.position.z);
    this.distance += moved;
    this.rig.position.set(probe.x, 0, probe.z);

    if (delta.lengthSq() > 1e-6) {
      const now = performance.now();
      if (now - (this._lastStep || 0) > 520) {
        this._lastStep = now;
        this.audio && this.audio.sfx('step');
      }
    }
  }

  /** 头部世界位姿（眼动缺失时的 dwell 射线）。 */
  getHeadRay() {
    return this.headPointer.getRay();
  }

  /** 手柄触觉：强度 0..1、时长 ms；裸手 / 无马达设备静默跳过。 */
  haptic(pointer, intensity = 0.4, ms = 40) {
    const src = pointer && pointer.inputSource;
    const act = src && src.gamepad && src.gamepad.hapticActuators && src.gamepad.hapticActuators[0];
    if (!act || typeof act.pulse !== 'function') return;
    try { act.pulse(intensity, ms); } catch (e) { /* 个别实现参数不支持，忽略 */ }
  }

  hapticBoth(intensity = 0.4, ms = 40) {
    for (const p of this.pointers) this.haptic(p, intensity, ms);
  }

  /** 手/柄在世界中的位置，用于抓取判定。 */
  getHandWorldPos(pointer, out = new THREE.Vector3()) {
    return pointer.object.getWorldPosition(out);
  }
}
