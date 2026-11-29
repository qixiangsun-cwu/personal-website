import * as THREE from 'three';
import { setHighlight, pulseHighlight } from './textures.js';

const GRAVITY = -9.6;
const GRAB_RADIUS = 0.45;       // 掌心接近判定半径
const RAY_GRAB_RANGE = 2.4;     // 射线抓取最远距离
const SOCKET_SNAP = 0.34;       // 插槽自动吸附距离
const READER_SNAP = 0.28;       // 读卡器自动吸附距离
const BASE_MASS = 32;           // 引擎底座质量（kg，仅用于结算展示）

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _ray = new THREE.Raycaster();

export class Game {
  constructor({ scene, camera, player, world, hud, audio, renderer }) {
    this.scene = scene;
    this.camera = camera;
    this.player = player;
    this.world = world;
    this.hud = hud;
    this.audio = audio;
    this.renderer = renderer;

    this.clockStart = performance.now();
    this.elapsed = 0;

    // 共享射线器需要知道相机，Sprite.raycast 才会正常工作（虽然标签已被排除）
    _ray.camera = camera;

    this.S = {
      stage: 0,
      confirm: false,
      buttonPressed: false,
      partInstalled: false,
      basePlaced: false,
      powerOn: false,
      authorized: false,
      activated: false
    };

    this.stats = {
      scanned: new Set(),
      cleaned: 0,
      throws: 0,
      hits: 0,
      interactions: new Set()
    };

    this.held = { left: null, right: null };
    this.dynamic = [];            // 投掷后的自由物体
    this.carry = { left: null, right: null };
    this.calibrateT = 0;
    this.rotGrab = null;          // 双手旋转校准的起始角度
    this.switchHold = null;       // 正在下拉的能量开关
    this.switchStartY = 0;
    this.switchLeverTarget = this.world.switch.offAngle;
    this.anim = { riserT: 0, riserFrom: 0, riserTo: 0, riserActive: false };
    this.activation = null;

    // 扫描射线
    this.scanTargets = [
      world.parts.arm, world.parts.coil, world.parts.crystal, ...world.parts.scraps,
      world.parts.chip, world.parts.scanner
    ];
    this.installedCount = 0;
    this.scanBeam = this._buildScanBeam();
    world.parts.scanner.add(this.scanBeam);

    this._buildStationLabels();
    this._bindInputs();
    this._bindLockRemovals();

    this.hud.setStage(0);
    this.hud.refresh();
  }

  // ————————————————— 初始化辅助 —————————————————

  _buildScanBeam() {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0x63e0ff, transparent: true, opacity: 0.5, toneMapped: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.03, 3.0, 8, 1, true), mat);
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(0, 0.014, -1.62);
    g.add(beam);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 10, 1, true), mat);
    cone.rotation.x = -Math.PI / 2;
    cone.position.set(0, 0.014, -2.7);
    g.add(cone);
    g.visible = false;
    g.userData.mat = mat;
    return g;
  }

  _buildStationLabels() {
    // 记录每个物体的默认标签文案，射线选择时可以临时改写
    this.defaultLabels = new Map();

    this.lockLabel = this.hud.setLabel(this.world.stations.repair, '引擎核心 · 锁定', '#ff9a6a', 2.85);
    this.defaultLabels.set(this.world.stations.repair, { text: '引擎核心 · 锁定', accent: '#ff9a6a' });

    this.hud.setLabel(this.world.stations.workbench, '扫描工作台', '#4fd0ff', 1.72);
    this.defaultLabels.set(this.world.stations.workbench, { text: '扫描工作台', accent: '#4fd0ff' });

    this.hud.setLabel(this.world.stations.bin, '回收桶 · 投入废弃金属', '#6ee6b0', 1.15);
    this.defaultLabels.set(this.world.stations.bin, { text: '回收桶 · 投入废弃金属', accent: '#6ee6b0' });

    this.hud.setLabel(this.world.stations.platform, '引擎能量平台', '#4fd0ff', 2.3);
    this.defaultLabels.set(this.world.stations.platform, { text: '引擎能量平台', accent: '#4fd0ff' });

    this.hud.setLabel(this.world.stations.console, '启动控制台', '#ffd27f', 2.35);
    this.defaultLabels.set(this.world.stations.console, { text: '启动控制台', accent: '#ffd27f' });

    this.hud.setLabel(this.world.reader.group, '授权读卡器', '#4fd0ff', 0.34);
    this.defaultLabels.set(this.world.reader.group, { text: '授权读卡器', accent: '#4fd0ff' });

    this.hud.setLabel(this.world.switch.group, '能量开关 · OFF', '#ffd27f', 0.36);
    this.defaultLabels.set(this.world.switch.group, { text: '能量开关 · OFF', accent: '#ffd27f' });
  }

  _bindInputs() {
    this.player.controllers.forEach(c => {
      c.addEventListener('selectstart', () => {
        const hand = c.userData.handedness;
        if (!hand) return;
        this._onSelectStart(hand, c);
      });
      c.addEventListener('selectend', () => {
        const hand = c.userData.handedness;
        if (!hand) return;
        this._onSelectEnd(hand);
      });
      c.addEventListener('squeezestart', () => {
        const hand = c.userData.handedness;
        if (!hand) return;
        this._onSqueeze(hand, c);
      });
    });
  }

  /** 处理在物体被搬走后会留在原地的标签 / 高亮 */
  _bindLockRemovals() {
    this.world.handles.left.userData.locked = true;
    this.world.handles.right.userData.locked = true;
  }

  // ————————————————— 输入主流程 —————————————————

  _onSelectStart(hand, controller) {
    this.audio.resume();
    // 已在手上的物体 → 释放（投掷）
    if (this.held[hand]) {
      this._release(hand);
      return;
    }
    // 正抓着底座把手 → 松开
    if (this._releaseCarry(hand)) return;
    if (this._interact(hand)) return;
    this.audio.uiClick();
  }

  _onSelectEnd(hand) {
    // 松手还没拉到底：给出一次提示
    if (this.switchHold === hand) {
      this.switchHold = null;
      this.hud.showToast('开关要按住向下拉到底', 1.6, '#ff9a6a');
    }
  }

  _onSqueeze(hand) {
    // 挤压键：备用抓取 / 释放
    if (this.held[hand]) { this._release(hand); return; }
    if (this._releaseCarry(hand)) return;
    if (!this._interact(hand)) this.hud.showToast('挤压键：靠近物体抓取 / 再按释放', 1.6);
  }

  /** 松开引擎核心的校准把手 */
  _releaseCarry(hand) {
    let released = false;
    for (const side of ['left', 'right']) {
      const h = this.carry[side];
      if (h && h.userData.grabbedBy === hand) {
        h.userData.grabbedBy = null;
        this.carry[side] = null;
        released = true;
      }
    }
    if (!released) return false;
    this.calibrateT = 0;
    this.rotGrab = null;
    if (this.player) {
      this.player.lookLocked = false;
      this.player.rotateDelta = 0;
    }
    this.audio.drop();
    this.hud.showToast('已松开校准把手', 1.4);
    return true;
  }

  /** 一次“通用交互”尝试：把手 / 按钮 / 开关 / 射线 */
  _interact(hand) {
    const controller = this.player.getHand(hand);
    if (!controller) return false;
    const palm = this.player.palmWorld(hand, _v1);

    // 1) 双手协同：引擎核心两侧的校准把手（任意手都可以抓任意一侧）
    if (this.S.buttonPressed) {
      // 核心偏转后把手会跟着转到侧前方，桌面/VR 都给稍宽一点的抓取范围
      const handleReach = this.player.desktop ? 1.0 : 0.8;
      for (const side of ['left', 'right']) {
        const h = this.world.handles[side];
        if (h.userData.grabbedBy) continue;
        h.getWorldPosition(_v2);
        if (palm.distanceTo(_v2) < handleReach) {
          h.userData.grabbedBy = hand;
          this.carry[side] = h;
          this.audio.grab();
          this.player.haptic(hand, 0.5, 60);
          const both = this.carry.left && this.carry.right;
          this.hud.showToast(
            both ? '双手已握住把手 · 保持片刻锁定核心' : '已握住一侧把手 · 另一只手抓住另一侧',
            2.2, '#ffd27f'
          );
          return true;
        }
      }
    }

    // 2) 按压按钮
    if (!this.S.buttonPressed) {
      this.world.button.group.getWorldPosition(_v2);
      if (palm.distanceTo(_v2) < (this.player.desktop ? 0.7 : 0.42)) {
        this._pressButton();
        return true;
      }
    }

    // 3) 抓住开关：按住后向下拉动
    if (!this.switchHold) {
      this.world.switch.group.getWorldPosition(_v2);
      if (palm.distanceTo(_v2) < (this.player.desktop ? 0.5 : 0.36)) {
        this.switchHold = hand;
        this.switchStartY = palm.y;
        this.audio.grab();
        this.player.haptic(hand, 0.3, 40);
        this.hud.showToast('握住能量开关 · 按住并向下拉到底', 2.0, '#ffd27f');
        return true;
      }
    }

    // 4) 抓取物体（先近距离，再射线）
    //    必须排在射线选择之前：工作台整组都是可选目标，
    //    否则瞄准台面上的零件时会被判定成“确认工作台”，永远抓不到零件。
    const target = this._findGrabTarget(hand, controller, palm);
    if (target) {
      this._grab(hand, target);
      return true;
    }

    // 5) 射线选择：确认工作台
    const ray = this._rayFromHand(hand);
    const hit = this._raycastStations(ray);
    if (hit && hit.object.userData.selectable) {
      const info = hit.object.userData.selectable;
      if (info.id === 'workbench') {
        this._confirmWorkbench(true);
        return true;
      }
      this.hud.showToast(`${info.name}：请靠近操作`, 1.8);
      return true;
    }
    return false;
  }

  _findGrabTarget(hand, controller, palm) {
    let best = null;
    let bestD = Infinity;
    for (const obj of this.world.grabbables) {
      if (obj.userData.grab.held || obj.userData.grab.fixed) continue;
      if (obj.userData.grab.kind === 'scanner' && obj.userData.grab.scannedOnly) continue;
      obj.getWorldPosition(_v2);
      const d = palm.distanceTo(_v2);
      if (d < GRAB_RADIUS && d < bestD) { best = obj; bestD = d; }
    }
    if (best) return best;

    // 射线抓取（方便远距离拿取 / 桌面游玩）
    const ray = this._rayFromHand(hand);
    _ray.set(ray.origin, ray.dir);
    _ray.far = RAY_GRAB_RANGE;
    const hits = _ray.intersectObjects(this.world.grabbables, true);
    for (const h of hits) {
      let o = h.object;
      while (o && !this.world.grabbables.includes(o)) o = o.parent;
      if (!o) continue;
      if (o.userData.grab.held || o.userData.grab.fixed) continue;
      return o;
    }
    return null;
  }

  // ————————————————— 抓取 / 投掷 —————————————————

  _grab(hand, obj) {
    const controller = this.player.getHand(hand);
    if (!controller) return;
    const anchor = controller.userData.anchor;
    // 用“规范姿态”吸附，保证拿在手里朝向可控
    anchor.add(obj);
    obj.userData.grab.held = true;
    obj.userData.grab.heldBy = hand;
    obj.userData.grab.standard = obj.userData.grab.standard || { pos: new THREE.Vector3(0, -0.03, -0.09) };
    obj.position.copy(obj.userData.grab.standard.pos);
    obj.quaternion.identity();
    if (obj.userData.grab.spin) obj.rotation.set(0, 0, 0);

    this.held[hand] = obj;
    this.audio.grab();
    this.player.haptic(hand, 0.4, 50);

    const g = obj.userData.grab;
    if (g.kind === 'part' || g.kind === 'chip' || g.kind === 'scrap') {
      if (g.id === 'arm') this._touch('grab');
      if (g.id === 'chip') this._touch('grab');
      if (g.kind === 'scrap') this._touch('grab');
    }
  }

  _release(hand) {
    const obj = this.held[hand];
    if (!obj) return;
    const controller = this.player.getHand(hand);
    this.held[hand] = null;
    obj.userData.grab.held = false;
    obj.userData.grab.heldBy = null;

    this.scene.attach(obj);
    const vel = controller ? controller.userData.vel : null;
    const speed = vel ? vel.length() : 0;

    if (speed > 1.0) {
      this.dynamic.push({ obj, vel: vel.clone().multiplyScalar(1.05), spin: new THREE.Vector3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6) });
      this.stats.throws++;
      if (obj.userData.grab.kind === 'scrap') this.audio.burst({ dur: 0.25, freq: 700, gain: 0.1, q: 0.8 });
    } else {
      // 轻放：直接落到地面
      this.dynamic.push({ obj, vel: new THREE.Vector3(0, -0.2, 0), spin: new THREE.Vector3() });
    }
    this.audio.drop();
  }

  // ————————————————— 扫描探测 —————————————————

  _updateScanner(dt) {
    let holding = null;
    let hand = null;
    for (const h of ['left', 'right']) {
      const o = this.held[h];
      if (o && o.userData.grab.kind === 'scanner') { holding = o; hand = h; }
    }
    this.scanBeam.visible = !!holding;
    if (!holding) {
      this._clearScanTarget();
      return;
    }
    this.scanBeam.userData.mat.opacity = 0.32 + 0.18 * Math.sin(this.elapsed * 9);

    // 从扫描仪镜头位置沿 -Z 打射线
    holding.updateWorldMatrix(true, true);
    const origin = holding.localToWorld(new THREE.Vector3(0, 0.014, -0.16));
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(holding.getWorldQuaternion(_q1)).normalize();
    _ray.set(origin, dir);
    _ray.far = 3.0;

    // 机械臂零件等是 Group，必须递归检测，再回溯到登记过的扫描目标
    const hits = _ray.intersectObjects(this.scanTargets.filter(o => o !== holding), true);
    let obj = null;
    for (const h of hits) {
      let o = h.object;
      while (o && !this.scanTargets.includes(o)) o = o.parent;
      if (o && o !== holding) { obj = o; break; }
    }
    if (!obj) { this._clearScanTarget(); return; }
    const meta = obj.userData.grab;
    if (!meta) { this._clearScanTarget(); return; }

    // 瞄到新目标时，收掉上一个零件的标签
    if (this.scanTargetObj && this.scanTargetObj !== obj) this.hud.hideLabel(this.scanTargetObj);
    this.scanTargetObj = obj;

    const accent = meta.usable ? '#63e6a8' : '#ff8a6a';
    const text = `${meta.label}：${meta.status}`;
    this.hud.setLabel(obj, text, accent, 0.17);

    if (this.scannedToast !== meta.id) {
      this.scannedToast = meta.id;
      this.audio.scan();
      this.player.haptic(hand, 0.2, 40);
      this.hud.showToast(`扫描结果 · ${text}`, 2.2, accent);
    }
    if (!this.stats.scanned.has(meta.id)) {
      this.stats.scanned.add(meta.id);
      this.hud.markTask('scan');
      this._touch('scan');
    }
  }

  /** 移开扫描射线后收掉零件的状态标签 */
  _clearScanTarget() {
    if (this.scanTargetObj) {
      this.hud.hideLabel(this.scanTargetObj);
      this.scanTargetObj = null;
    }
    this.scannedToast = null;
  }

  // ————————————————— 工位操作 —————————————————

  _confirmWorkbench(force) {
    if (this.S.confirm) return;
    this.S.confirm = true;
    this.hud.markTask('confirm');
    this.stats.interactions.add('ray');
    this.audio.select();
    this.hud.showToast('目标已确认：扫描工作台', 2.4);
    this.world.guide.visible = false;
    this._refresh();
  }

  _pressButton() {
    if (this.S.buttonPressed) return;
    this.S.buttonPressed = true;
    this.stats.interactions.add('button');
    this.audio.buttonDown();
    this.hud.markTask('button');
    this.hud.showToast('锁环升起 · 引擎插槽已解锁', 2.4);

    this.world.button.cap.material.emissive.setHex(0x2e6f4a);
    this.world.button.cap.material.emissiveIntensity = 0.5;

    this.anim.riserActive = true;
    this.anim.riserT = 0;
    this.anim.riserFrom = this.world.riser.position.y;
    this.anim.riserTo = this.world.riserTopY;
    this.audio.servo();

    this.lockLabel.set('引擎核心 · 已解锁', '#63e6a8');
    this.world.handles.left.userData.locked = false;
    this.world.handles.right.userData.locked = false;
    // 插槽通电，准备接收三个核心零件
    this.world.sockets.forEach(s => { s.slotMat.emissiveIntensity = 1.2; });
    this.world.pedStrip.material.emissive.setHex(0x63e6a8);
    this.world.pedStrip.material.emissiveIntensity = 1.3;
    this.hud.setInstall(this.installedCount, this.world.sockets.length);
    this._refresh();
  }

  _toggleSwitch() {
    const sw = this.world.switch;
    sw.state = !sw.state;
    this.S.powerOn = sw.state;
    this.switchLeverTarget = sw.state ? sw.onAngle : sw.offAngle;
    this.switchHold = null;    // 开关本身的标签同步显示 ON / OFF
    const swDef = this.defaultLabels.get(sw.group);
    if (swDef) {
      swDef.text = `能量开关 · ${sw.state ? 'ON' : 'OFF'}`;
      this.hud.setLabel(sw.group, swDef.text, swDef.accent, 0.34);
    }
    if (sw.state) {
      this.stats.interactions.add('switch');
      this.hud.markTask('power');
      this.audio.switchOn();
      this.hud.showToast('能量平台已通电', 2.4, '#63e6a8');
      sw.knob.material.emissive.setHex(0x63e6a8);
      this.world.platform.edgeMat.emissive.setHex(0x3fb6e8);
      this.world.platform.edgeMat.emissiveIntensity = 1.8;
      this.world.platform.edge2Mat.emissive.setHex(0x63e0ff);
      this.world.platform.edge2Mat.emissiveIntensity = 1.4;
      this.world.platform.padMat.emissive.setHex(0x1f6f9e);
      this.world.platform.padMat.emissiveIntensity = 1.2;
      this.world.platform.lamps.forEach(l => { l.material.emissive.setHex(0x63e0ff); l.material.emissiveIntensity = 1.6; });
      this.world.lights.platformLight.color.setHex(0x3fb6e8);
      this.world.lights.platformLight.intensity = 7;
      this.world.consoleStrip.material.emissive.setHex(0x3fb6e8);
      this.world.consoleStrip.material.emissiveIntensity = 1.4;
    } else {
      this.audio.buttonDown();
      this.hud.showToast('能量平台已断电', 2.0, '#ff9a6a');
      sw.knob.material.emissive.setHex(0xd45a3c);
      this.world.platform.edgeMat.emissive.setHex(0x24404f);
      this.world.platform.edgeMat.emissiveIntensity = 0.25;
      this.world.lights.platformLight.intensity = 2.5;
    }
    this._refresh();
  }

  /** 能量开关：手抓住后必须向下方拉动，松手不会切换 */
  _updateSwitchDrag(dt) {
    const sw = this.world.switch;

    if (!this.switchHold) {
      sw.lever.rotation.x += (this.switchLeverTarget - sw.lever.rotation.x) * Math.min(1, dt * 12);
      return;
    }

    const palm = this.player.palmWorld(this.switchHold, _v1);
    sw.group.getWorldPosition(_v2);
    if (palm.distanceTo(_v2) > 0.85) {
      this.switchHold = null;
      this.hud.showToast('手离开开关 · 需要按住向下拉到底', 1.6, '#ff9a6a');
      return;
    }

    // 拨杆跟随手的下拉幅度摆动：拉到底（9cm）才真正切换
    const pull = Math.max(0, this.switchStartY - palm.y);
    const k = Math.min(1, pull / 0.09);
    const from = sw.state ? sw.onAngle : sw.offAngle;
    const to = sw.state ? sw.offAngle : sw.onAngle;
    sw.lever.rotation.x = from + (to - from) * k;

    if (k >= 1) {
      const hand = this.switchHold;
      this.switchHold = null;
      this._toggleSwitch();
      this.player.haptic(hand, 0.5, 70);
    }
  }

  /** 插槽 / 读卡器的自动吸附 */
  _checkAutoSnap() {
    // 核心零件 → 对应插槽（未解锁时不接收零件）
    if (!this.S.partInstalled && this.S.buttonPressed) {
      for (const h of ['left', 'right']) {
        const o = this.held[h];
        if (!o) continue;
        const meta = o.userData.grab;
        if (meta.kind !== 'part') continue;
        o.getWorldPosition(_v1);
        for (const sock of this.world.sockets) {
          if (sock.filled || sock.need !== meta.id) continue;
          sock.group.getWorldPosition(_v2);
          if (_v1.distanceTo(_v2) < SOCKET_SNAP) {
            this._installPart(h, sock);
            break;
          }
        }
      }
    }

    // 废弃件靠近插槽：明确告诉玩家“装不上”，避免反复试错
    if (this.S.buttonPressed && !this.S.partInstalled && this.elapsed - (this._socketWarnAt || -9) > 1.8) {
      for (const h of ['left', 'right']) {
        const o = this.held[h];
        if (!o || o.userData.grab.kind !== 'scrap') continue;
        o.getWorldPosition(_v1);
        const near = this.world.sockets.some(sock => {
          sock.group.getWorldPosition(_v2);
          return _v1.distanceTo(_v2) < 0.2;
        });
        if (near) {
          this._socketWarnAt = this.elapsed;
          this.audio.error();
          this.hud.showToast('该零件已损坏，无法装配', 1.8, '#ff9a6a');
          break;
        }
      }
    }

    // 授权芯片 → 读卡器
    if (!this.S.authorized) {
      for (const h of ['left', 'right']) {
        const o = this.held[h];
        if (o && o.userData.grab.id === 'chip') {
          o.getWorldPosition(_v1);
          const slot = this.world.reader.group.localToWorld(this.world.reader.slotLocal.clone());
          if (_v1.distanceTo(slot) < READER_SNAP) {
            this._insertChip(h);
          }
        }
      }
    }
  }

  _installPart(hand, socket) {
    const part = this.held[hand];
    const meta = part.userData.grab;
    this.held[hand] = null;
    meta.held = false;
    meta.fixed = true;

    socket.group.add(part);
    part.position.set(0, 0, 0);
    part.quaternion.identity();
    if (socket.axis === '+x') {
      part.position.x = 0.05;
      part.rotation.y = -Math.PI / 2;
    } else if (socket.axis === '-x') {
      part.position.x = -0.05;
      part.rotation.y = Math.PI / 2;
    } else {
      part.position.y = 0.07;
    }

    socket.filled = true;
    socket.slotMat.emissive.setHex(0x63e6a8);
    socket.slotMat.emissiveIntensity = 1.8;

    this.installedCount++;
    this.stats.interactions.add('insert');
    this.audio.insert();
    this.player.haptic(hand, 0.7, 90);
    this.hud.setInstall(this.installedCount, this.world.sockets.length);
    this.hud.hideLabel(part);
    this.hud.showToast(`已安装 ${meta.label} · ${this.installedCount}/${this.world.sockets.length}`, 2.2, '#63e6a8');

    if (this.installedCount >= this.world.sockets.length) {
      this.S.partInstalled = true;
      this.hud.markTask('install');
      this._misalignCore();
    }
    this._refresh();
  }

  /** 三个零件装好后，核心会被带动偏转一个角度，需要双手转回去 */
  _misalignCore() {
    this.world.engineBase.rotation.y = -0.55;
    this.rotGrab = null;
    this.calibrateT = 0;
    this._calibrateToast = false;
    this.audio.servo();
    this.hud.showToast('零件全部就位 · 核心被带动偏转，双手抓住把手旋转对齐', 3.8, '#ffd27f');
  }

  _insertChip(hand) {
    const chip = this.held[hand];
    this.held[hand] = null;
    chip.userData.grab.held = false;
    chip.userData.grab.fixed = true;
    this.world.reader.group.add(chip);
    chip.position.copy(this.world.reader.slotLocal);
    chip.quaternion.identity();
    chip.rotateX(-Math.PI / 2);

    this.S.authorized = true;
    this.stats.interactions.add('card');
    this.hud.markTask('auth');
    this.audio.beepOk();
    this.player.haptic(hand, 0.8, 120);
    this.world.reader.led.material.emissive.setHex(0x63e6a8);
    this.world.reader.led.material.emissiveIntensity = 2.0;
    this.world.reader.led2.material.emissive.setHex(0x63e6a8);
    this.world.reader.led2.material.emissiveIntensity = 1.6;
    const miss = this._hintRemaining();
    this.hud.showToast(miss ? `授权通过 · ${miss}` : '授权通过 · 修复许可已下发', 2.8, '#63e6a8');
    this._refresh();
  }

  // ————————————————— 双手校准 —————————————————

  _updateCarry(dt) {
    const L = this.carry.left;
    const R = this.carry.right;

    if (!L || !R) {
      this.calibrateT = 0;
      this.rotGrab = null;
      if (this.player) this.player.lookLocked = false;
      return;
    }
    if (this.S.basePlaced) {
      if (this.player) this.player.lookLocked = false;
      return;
    }

    if (!this.S.partInstalled) {
      if (!this._calibrateWarnAt || this.elapsed - this._calibrateWarnAt > 3) {
        this._calibrateWarnAt = this.elapsed;
        this.hud.showToast('先装好 3 个核心零件，再旋转校准', 2.0, '#ff9a6a');
      }
      return;
    }

    const base = this.world.engineBase;
    // 双手握住时锁定视角，桌面模式改由鼠标横移旋转核心
    this.player.lookLocked = true;
    if (!this.rotGrab) {
      this.rotGrab = { base: base.rotation.y, hand: this._handLineAngle() };
      this.calibrateT = 0;
      this._calibrateToast = false;
      this.player.rotateDelta = 0;
      this.hud.showToast('双手抓住核心 · 左右旋转，把蓝色指针对准绿色缺口', 3.0, '#ffd27f');
      this.audio.servo();
    }

    if (this.player.desktop) {
      const md = this.player.consumeRotateDelta();
      if (md) base.rotation.y += md * 0.0035;
      base.rotation.y = Math.max(-0.95, Math.min(0.95, base.rotation.y));
    } else {
      const delta = this._angleDelta(this._handLineAngle() - this.rotGrab.hand);
      base.rotation.y = Math.max(-0.95, Math.min(0.95, this.rotGrab.base + delta));
    }

    const err = Math.abs(this._angleDelta(base.rotation.y));
    // 接近对齐时提示一次
    if (err < 0.16 && !this._nearAlignToast) {
      this._nearAlignToast = true;
      this.hud.showToast('快对齐了 · 继续微调角度', 1.4, '#63e6a8');
      this.audio.beepOk();
    } else if (err > 0.24) {
      this._nearAlignToast = false;
    }

    if (err < 0.055) {
      this.calibrateT += dt;
      if (this.calibrateT > 0.18) this._lockCore();
    } else {
      this.calibrateT = 0;
    }
  }

  /** 左右手连线在水平面内的角度，用于 VR 双手旋转 */
  _handLineAngle() {
    const lp = this.player.palmWorld('left', new THREE.Vector3());
    const rp = this.player.palmWorld('right', new THREE.Vector3());
    return Math.atan2(lp.x - rp.x, lp.z - rp.z);
  }

  _angleDelta(a) {
    return Math.atan2(Math.sin(a), Math.cos(a));
  }

  _lockCore() {
    if (this.S.basePlaced) return;
    this.world.engineBase.rotation.y = 0;
    this.S.basePlaced = true;
    this.rotGrab = null;
    this.calibrateT = 0;
    if (this.player) {
      this.player.lookLocked = false;
      this.player.rotateDelta = 0;
    }
    this.stats.interactions.add('carry');
    this.hud.markTask('carry');
    this.audio.thud();
    this.audio.servo();
    this.hud.showToast(
      this.S.powerOn ? '咔哒 · 核心已卡入基座，平台已通电' : '咔哒 · 核心已卡入基座 · 等待通电',
      2.8, '#63e6a8'
    );
    this.world.core.halo.material.emissive.setHex(0x63e6a8);
    this.world.core.halo.material.emissiveIntensity = 1.6;
    this._refresh();
  }

  // ————————————————— 状态推进 —————————————————

  _touch(name) {
    this.stats.interactions.add(name);
    this._refresh();
  }

  _refresh() {
    // 阶段一 → 阶段二
    if (this.S.stage === 0 && this.S.confirm) {
      const d = this.player.rig.position.distanceTo(this.world.stations.workbench.position);
      if (d < 1.45) this._setStage(1);
    }
    // 阶段二 → 阶段三
    if (this.S.stage === 1) {
      const kinds = new Set([...this.stats.scanned]);
      const usableScanned = ['arm', 'coil', 'crystal'].filter(id => kinds.has(id)).length;
      // 扫描识别出至少 2 个可用零件，并清理掉 2 件废料
      if (usableScanned >= 2 && this.stats.cleaned >= 2) this._setStage(2);
    }
    // 阶段三 → 阶段四由 _checkFinal 每帧判断，避免某个阶段因为漏做支线而卡住主线
    this.hud.refresh();
  }

  /** 最终激活：只看五个操作是否全部完成，不再依赖当前阶段 */
  _checkFinal() {
    if (this.S.activated) return;
    if (this.S.buttonPressed && this.S.partInstalled && this.S.basePlaced && this.S.powerOn && this.S.authorized) {
      this._setStage(3);
      this._startActivation();
    }
  }

  _setStage(n) {
    if (n === this.S.stage) return;
    this.S.stage = n;
    this.hud.setStage(n);
    const hints = [
      '',
      '阶段二：在零件舱里用扫描探测仪识别可用零件；废弃件扔进回收桶（至少 2 件）',
      '阶段三：穿过正前方的走廊进入引擎舱 → 按按钮解锁插槽 → 装好 3 个零件 → 双手旋转核心对准缺口 → 拉下开关通电 → 刷卡授权',
      '阶段四：引擎正在充能…'
    ];
    if (hints[n]) this.hud.showToast(hints[n], 4.0, n === 3 ? '#ffc070' : '#4fd0ff');
    this.hud.refresh();
  }

  /** 授权后提示还差哪一步，避免玩家不知道最终激活条件 */
  _hintRemaining() {
    if (!this.S.partInstalled) return '还需装好 3 个核心零件';
    if (!this.S.basePlaced) return '还需双手旋转核心，把指针对准缺口';
    if (!this.S.powerOn) return '还需向下拉动开关给平台通电';
    return '';
  }

  // ————————————————— 激活演出 —————————————————

  _startActivation() {
    this.activation = { t: 0, indicator: 0 };
    this.S.activated = true;
    this.stats.interactions.add('feedback');
    this.hud.markTask('activate');
    this.audio.charge();
    this.hud.showToast('引擎核心开始充能…', 3.0, '#ffc070');

    // 预先算好灯光基准色，稍后插值到金色
    const L = this.world.lights;
    this.lightLerp = {
      ambientFrom: L.ambient.color.clone(), ambientTo: new THREE.Color(0xffd9a0),
      hemiFrom: L.hemi.color.clone(), hemiTo: new THREE.Color(0xffc070),
      pointFrom: L.points.map(p => p.color.clone()), pointTo: new THREE.Color(0xffb657)
    };
    this.world.waves.forEach(w => { w.mesh.visible = true; });
    this.hud.refresh();
  }

  _updateActivation(dt) {
    const a = this.activation;
    if (!a) return;
    a.t += dt;
    const t = a.t;
    const k = Math.min(1, t / 3.2);

    // 核心发光
    this.world.coreMats.inner.emissiveIntensity = 0.06 + 3.4 * k;
    this.world.coreMats.crack.emissive.setHex(0xd45a3c).lerp(new THREE.Color(0xffc070), k);
    this.world.coreMats.crack.emissiveIntensity = 0.5 + 2.4 * k;
    this.world.coreMats.shell.emissive.copy(new THREE.Color(0x000000)).lerp(new THREE.Color(0x6b4a1e), k * 0.8);
    this.world.engineBase.rotation.y += dt * 0.35 * k;

    // 灯光从暗蓝变金
    const L = this.world.lights;
    L.ambient.color.copy(this.lightLerp.ambientFrom).lerp(this.lightLerp.ambientTo, k);
    L.ambient.intensity = 0.72 + 0.5 * k;
    L.hemi.color.copy(this.lightLerp.hemiFrom).lerp(this.lightLerp.hemiTo, k);
    L.hemi.intensity = 0.68 + 0.5 * k;
    L.points.forEach((p, i) => {
      p.color.copy(this.lightLerp.pointFrom[i]).lerp(this.lightLerp.pointTo, k);
      p.intensity = 12 + 30 * k;
    });
    L.spots.forEach(s => { s.intensity = 22 + 30 * k; s.color.lerp(new THREE.Color(0xffd9a0), k * 0.6); });
    L.platformLight.color.setHex(0xffc070);
    L.platformLight.intensity = 7 + 16 * k;

    // 粒子扩散
    const P = this.world.particles;
    P.mat.opacity = k * 0.95;
    P.spread = 0.2 + 2.6 * k;
    const pos = P.geo.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const s = P.seed[i];
      pos.array[i * 3] = P.base[i * 3] * (1 + P.spread * s * 1.6);
      pos.array[i * 3 + 1] = P.base[i * 3 + 1] * (1 + P.spread * s * 1.6) + Math.sin(t * 2 + i) * 0.02;
      pos.array[i * 3 + 2] = P.base[i * 3 + 2] * (1 + P.spread * s * 1.6);
    }
    pos.needsUpdate = true;

    // 能量波纹
    this.world.waves.forEach(w => {
      const p = (t * 0.55 + w.phase) % 1;
      const s = 0.4 + p * 3.6;
      w.mesh.scale.set(s, s, s);
      w.mesh.position.copy(this.world.engineBase.position);
      w.mesh.position.y = this.world.engineBase.position.y;
      w.mesh.material.opacity = (1 - p) * 0.55;
      w.mesh.visible = true;
    });

    // 墙面指示灯依次亮起
    const want = Math.min(this.world.indicators.length, Math.floor(t / 0.28));
    while (a.indicator < want) {
      const m = this.world.indicators[a.indicator];
      m.material.emissive.setHex(0xffc070);
      m.material.emissiveIntensity = 1.8;
      this.audio.tone({ freq: 520 + a.indicator * 90, dur: 0.14, type: 'triangle', gain: 0.1 });
      a.indicator++;
    }

    if (!a.fanfare && t > 3.2) {
      a.fanfare = true;
      this.audio.fanfare();
      this.audio.broadcast('引擎核心已恢复，修复完成。');
      this.hud.showToast('引擎核心已恢复，修复完成', 4.5, '#ffc070');
      this.world.floorRing.material.emissive.setHex(0xffc070);
      this.world.floorRing.material.emissiveIntensity = 1.8;
      if (this.world.engineRing) {
        this.world.engineRing.material.emissive.setHex(0xffc070);
        this.world.engineRing.material.emissiveIntensity = 1.8;
      }
    }

    if (!a.done && t > 6.4) {
      a.done = true;
      this._showSummary();
    }
  }

  _showSummary() {
    const secs = Math.floor(this.elapsed);
    const mm = String(Math.floor(secs / 60)).padStart(2, '0');
    const ss = String(secs % 60).padStart(2, '0');
    const acc = this.stats.throws ? Math.round((this.stats.hits / this.stats.throws) * 100) : 100;
    const mass = (BASE_MASS + 1.2 + 0.6 * (this.stats.scanned.has('crystal') ? 1 : 0) + 1.4 * this.stats.cleaned + 0.3).toFixed(1);
    const rank = acc >= 90 ? 'S · 首席修复师' : acc >= 60 ? 'A · 资深修复师' : 'B · 实习修复师';
    this.hud.showSummary({
      time: `${mm}:${ss}`,
      scanned: this.stats.scanned.size,
      cleaned: this.stats.cleaned,
      accuracy: `${acc}%`,
      mass: `${mass} kg`,
      interactions: 10,
      integrity: '100%',
      rank
    });
  }

  // ————————————————— 物理 —————————————————

  _updatePhysics(dt) {
    const zone = this.world.binZone;
    for (let i = this.dynamic.length - 1; i >= 0; i--) {
      const d = this.dynamic[i];
      const o = d.obj;
      d.vel.y += GRAVITY * dt;
      o.position.addScaledVector(d.vel, dt);
      if (d.spin.lengthSq() > 0) {
        o.rotation.x += d.spin.x * dt;
        o.rotation.y += d.spin.y * dt;
        o.rotation.z += d.spin.z * dt;
      }

      // 回收桶
      const dx = o.position.x - zone.center.x;
      const dz = o.position.z - zone.center.z;
      const inBin = Math.hypot(dx, dz) < zone.radius && o.position.y < zone.rimY && o.position.y > 0.05;
      if (inBin) {
        this._itemIntoBin(o);
        this.dynamic.splice(i, 1);
        continue;
      }

      // 桌面 / 箱顶 / 台座等表面：接住物体，避免穿透掉到下面
      if (this._resolveSurfaces(o, d)) { this.dynamic.splice(i, 1); continue; }

      // 舱壁 / 走廊墙
      this._clampToRooms(o, d);

      // 地面
      if (o.position.y < 0.05) {
        o.position.y = 0.05;
        if (Math.abs(d.vel.y) > 1.1) {
          d.vel.y = -d.vel.y * 0.34;
          d.vel.x *= 0.7; d.vel.z *= 0.7;
          d.spin.multiplyScalar(0.6);
          this.audio.metalHit();
        } else {
          d.vel.set(0, 0, 0);
          d.spin.set(0, 0, 0);
          this.dynamic.splice(i, 1);
        }
      }
      if (d.vel.lengthSq() < 0.0004 && o.position.y <= 0.051) this.dynamic.splice(i, 1);
    }
  }

  /** 让自由物体停在家具表面上（桌面 / 箱顶 / 台座 / 平台） */
  _resolveSurfaces(o, d) {
    for (const s of this.world.surfaces) {
      const top = s.y + 0.045;
      if (o.position.y > top + 0.05 || o.position.y < s.y - 0.3) continue;

      let inside;
      if (s.type === 'circle') {
        inside = Math.hypot(o.position.x - s.x, o.position.z - s.z) < s.r;
      } else {
        const dx = o.position.x - s.x;
        const dz = o.position.z - s.z;
        const co = Math.cos(-s.rot);
        const si = Math.sin(-s.rot);
        inside = Math.abs(dx * co - dz * si) < s.hw && Math.abs(dx * si + dz * co) < s.hd;
      }
      if (!inside) continue;

      o.position.y = top;
      if (Math.abs(d.vel.y) > 1.1) {
        d.vel.y = -d.vel.y * 0.3;
        d.vel.x *= 0.72;
        d.vel.z *= 0.72;
        d.spin.multiplyScalar(0.6);
        this.audio.metalHit();
        return false;
      }
      d.vel.set(0, 0, 0);
      d.spin.set(0, 0, 0);
      this.audio.drop();
      return true;
    }
    return false;
  }

  /** 自由物体也不能穿出两个舱室 + 走廊的边界 */
  _clampToRooms(o, d) {
    const p = o.position;
    const A = { x: 0, z: 0, r: 4.85 };
    const B = { x: 0, z: -14.5, r: 6.32 };
    const C = { x: 0, z: -6.5, hw: 1.02, hd: 2.2 };

    const inA = Math.hypot(p.x - A.x, p.z - A.z) <= A.r;
    const inB = Math.hypot(p.x - B.x, p.z - B.z) <= B.r;
    const inC = Math.abs(p.x - C.x) <= C.hw && Math.abs(p.z - C.z) <= C.hd;
    if (inA || inB || inC) return;

    const reflectCircle = (room) => {
      const dx = p.x - room.x;
      const dz = p.z - room.z;
      const len = Math.hypot(dx, dz) || 1;
      const n = new THREE.Vector3(dx / len, 0, dz / len);
      p.x = room.x + n.x * room.r;
      p.z = room.z + n.z * room.r;
      d.vel.reflect(n).multiplyScalar(0.45);
      this.audio.metalHit();
    };

    if (p.z > -4.9) {
      reflectCircle(A);
    } else if (p.z < -8.15) {
      reflectCircle(B);
    } else {
      const sign = p.x < 0 ? -1 : 1;
      p.x = C.x + sign * C.hw;
      d.vel.x = -d.vel.x * 0.45;
      d.vel.z *= 0.8;
      this.audio.metalHit();
    }
  }

  _itemIntoBin(obj) {
    const meta = obj.userData.grab;
    if (meta && meta.kind === 'scrap') {
      this.stats.cleaned++;
      this.stats.hits++;
      // 任务要求清理 2 件，达成后才打勾
      if (this.stats.cleaned >= 2) this.hud.markTask('clean');
      this.audio.thud();
      this.audio.metalHit();
      this.hud.showToast(`废弃金属已回收 · 已清理 ${this.stats.cleaned} 件`, 1.8, '#6ee6b0');
      // 沉入桶底
      obj.position.set(this.world.binZone.center.x, 0.1, this.world.binZone.center.z);
      obj.scale.setScalar(0.82);
      if (this.world.parts.scraps.includes(obj)) {
        obj.visible = false;      // 收纳
        this.world.grabbables.splice(this.world.grabbables.indexOf(obj), 1);
      }
      this._touch('throw');
      this._refresh();
    } else {
      // 非废弃金属扔进桶里：弹出来
      this.audio.error();
      this.hud.showToast('这不是废弃金属，别扔掉有用的零件', 2.2, '#ff9a6a');
      obj.position.y = this.world.binZone.rimY + 0.15;
      this.dynamic.push({ obj, vel: new THREE.Vector3((Math.random() - 0.5) * 1.4, 1.2, (Math.random() - 0.5) * 1.4), spin: new THREE.Vector3(2, 2, 0) });
      this.stats.hits = Math.max(0, this.stats.hits);
    }
  }

  // ————————————————— 每帧更新 —————————————————

  update(dt) {
    this.elapsed += dt;
    this.scene.updateMatrixWorld(true);

    this._trackHandVelocity(dt);
    this._updateRiser(dt);
    this._updateScanner(dt);
    this._checkAutoSnap();
    this._updateSwitchDrag(dt);
    this._updateCarry(dt);
    this._updatePhysics(dt);
    this._checkFinal();
    this._updateRaySelect();
    this._updateActivation(dt);
    this._animateIdle(dt);
    this.hud.update(dt, this.elapsed);

    // 阶段一：靠近工作台也可以推进
    if (this.S.stage === 0 && this.S.confirm) this._refresh();
  }

  _trackHandVelocity(dt) {
    for (const c of this.player.controllers) {
      if (!c.userData.connected && !this.player.desktop) continue;
      const p = c.getWorldPosition(new THREE.Vector3());
      if (!c.userData.prevWorld) { c.userData.prevWorld = p; c.userData.vel = new THREE.Vector3(); continue; }
      const v = p.clone().sub(c.userData.prevWorld).divideScalar(Math.max(dt, 1e-4));
      c.userData.vel.lerp(v, 0.55);
      c.userData.prevWorld.copy(p);
    }
  }

  _updateRiser(dt) {
    if (!this.anim.riserActive) return;
    this.anim.riserT = Math.min(1, this.anim.riserT + dt / 1.2);
    const e = 1 - Math.pow(1 - this.anim.riserT, 3);
    const y = this.anim.riserFrom + (this.anim.riserTo - this.anim.riserFrom) * e;
    this.world.riser.position.y = y;
    if (this.anim.riserT >= 1) this.anim.riserActive = false;
  }

  _updateRaySelect() {
    for (const hand of ['left', 'right']) {
      const controller = this.player.getHand(hand);
      if (!controller || this.held[hand]) { this.player.setRayVisible(hand, false); continue; }
      const ray = this._rayFromHand(hand);
      const showRay = this.player.desktop || this.S.stage === 0;
      this.player.setRayVisible(hand, showRay);
      const hit = this._raycastStations(ray);
      if (hit && hit.object.userData.selectable) {
        this._setRayTarget(hit.object);
        this.player.setRayColor(hand, hit.object.userData.selectable.id === 'workbench' && this.S.stage === 0 ? 0xffd27f : 0x8ce8ff);
      } else {
        this._clearRayTarget();
        this.player.setRayColor(hand, 0x6fe3ff);
      }
    }
  }

  /** 射线选中的目标：高亮 + 改标签文案 */
  _setRayTarget(obj) {
    if (this.rayTarget === obj) return;
    this._clearRayTarget();
    this.rayTarget = obj;
    setHighlight(obj, true, 0x66e0ff);
    const name = obj.userData.selectable ? obj.userData.selectable.name : '';
    this.hud.setLabel(obj, `射线选择 · ${name}`, '#ffd27f', this._labelOffsetOf(obj));
  }

  _clearRayTarget() {
    if (!this.rayTarget) return;
    setHighlight(this.rayTarget, false);
    const def = this.defaultLabels.get(this.rayTarget);
    if (def) this.hud.setLabel(this.rayTarget, def.text, def.accent, this._labelOffsetOf(this.rayTarget));
    this.rayTarget = null;
  }

  _labelOffsetOf(obj) {
    if (obj === this.world.stations.workbench) return 1.72;
    if (obj === this.world.stations.console) return 2.35;
    if (obj === this.world.reader.group) return 0.34;
    if (obj === this.world.switch.group) return 0.36;
    if (obj === this.world.stations.repair) return 2.85;
    return 0.3;
  }

  _animateIdle(dt) {
    const w = this.world;
    // 射线描边呼吸
    if (this.rayTarget) pulseHighlight(this.rayTarget, this.elapsed);
    // 外部模型装饰：缓慢旋转
    if (w.props) w.props.forEach(p => { if (p.spin) p.holder.rotation.y += dt * p.spin; });
    // 晶体自转与轻微浮动（仅在它仍放回工作台时生效，被搬到别处就不再生效）
    const crystalGrab = w.parts.crystal.userData.grab;
    if (!crystalGrab.held && w.parts.crystal.parent === crystalGrab.rest.parent) {
      w.parts.crystal.rotation.y += dt * 1.1;
      w.parts.crystal.position.y = crystalGrab.rest.position.y + Math.sin(this.elapsed * 1.8) * 0.012;
    }
    // 地面引导线呼吸
    if (w.guide.visible) {
      w.guideMat.opacity = 0.34 + 0.3 * (0.5 + 0.5 * Math.sin(this.elapsed * 3));
    }
    if (this.S.powerOn && !this.activation) {
      const p = 0.7 + 0.35 * Math.sin(this.elapsed * 2.6);
      w.platform.edgeMat.emissiveIntensity = p * 1.8;
    }
    // 损坏核心的微弱闪烁
    if (!this.activation) {
      w.coreMats.crack.emissiveIntensity = 0.4 + 0.25 * (0.5 + 0.5 * Math.sin(this.elapsed * 4.5));
    }
  }

  // ————————————————— 射线工具 —————————————————

  _rayFromHand(hand) {
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const r = this.player.rayOf(hand, origin, dir);
    if (!r) return { origin: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1) };
    return r;
  }

  _raycastStations(ray) {
    _ray.set(ray.origin, ray.dir);
    _ray.far = 9;
    const roots = [this.world.stations.workbench, this.world.reader.group, this.world.switch.group];
    const hits = _ray.intersectObjects(roots, true);
    for (const h of hits) {
      let o = h.object;
      while (o && !o.userData.selectable) o = o.parent;
      if (o) return { object: o, distance: h.distance };
    }
    return null;
  }

  /** 记录引擎底座的初始高度 */
  rememberRestPose() {
    this.world.engineBase.userData.restY = this.world.engineBase.position.y;
  }
}
