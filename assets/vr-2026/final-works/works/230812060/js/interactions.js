/**
 * interactions.js — 13 类交互的统一实现
 * 远程射线抓取 / 近距抓取抛掷 / 双手协同 / 手势 / 旋钮 / 拉杆 / 虚拟键盘
 * 印章按压 / 光源操控 / 翻阅 / 空间音频寻物 / 注视停留
 */
import * as THREE from 'three';

const HIGHLIGHT = new THREE.Color(0x4fbfa6);
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _box = new THREE.Box3();

export class Interactions {
  constructor({ scene, camera, world, rig, hud, audio, physics, story }) {
    this.scene = scene;
    this.camera = camera;
    this.world = world;
    this.rig = rig;
    this.hud = hud;
    this.audio = audio;
    this.physics = physics;
    this.story = story;

    this.records = [];
    this.byMesh = new Map();
    this.targets = [];
    this.held = new Map();       // pointer -> record
    this.hovered = null;
    this.gazeTarget = null;
    this.dwellEnabled = true;    // XR 工程面板：注视停留点击总开关
    this.count = 0;              // 交互次数（选择 / 按压 / 凝视完成）

    this._raycaster = new THREE.Raycaster();
    this._raycaster.far = 6;
    this._pointerHistory = new Map();
    this._twoHand = null;
    this._twoHandRecover = null;
    this._guideItems = [];
    this._guideT = 0;

    this._buildDwellRing();
    this._bindPointers();
    this._bindDomHover();
  }

  /* ---------- 注视进度环 ---------- */

  _buildDwellRing() {
    this.dwellRing = new THREE.Mesh(
      new THREE.RingGeometry(0.052, 0.062, 40, 1, 0, Math.PI * 2),
      new THREE.MeshBasicMaterial({ color: 0x4fbfa6, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false, toneMapped: false })
    );
    this.dwellRing.visible = false;
    this.dwellRing.renderOrder = 900;
    this.scene.add(this.dwellRing);
  }

  _bindPointers() {
    for (const p of this.rig.pointers) {
      p.onSelectStart = (ptr) => this._selectStart(ptr);
      p.onSelectEnd = (ptr) => this._selectEnd(ptr);
    }
  }

  _bindDomHover() {
    // 桌面鼠标未锁定时的悬停：用屏幕坐标射线，方便调试
    this._domMouse = new THREE.Vector2(0, 0);
    window.addEventListener('mousemove', (e) => {
      if (this.rig.desktop.locked) return;
      this._domMouse.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    });
  }

  /* ---------- 首次进入场景的交互引导 ---------- */

  /**
   * 在若干可交互物件外围套一圈朝向玩家的呼吸光环，几秒后自动淡出。
   * @param {string[]} ids 注册时使用的 ID
   * @param {number} seconds 持续时间
   */
  startGuide(ids = [], seconds = 7) {
    this.stopGuide();
    if (!this._guideGroup || !this._guideGroup.parent) {
      // 注意别用 TMP_ 前缀：场景切换时 story 会清掉所有 TMP_ 节点
      this._guideGroup = new THREE.Group();
      this._guideGroup.name = 'GUIDE_RINGS';
      this.scene.add(this._guideGroup);
    }
    for (const id of ids) {
      const rec = this.get(id);
      if (!rec || rec.disabled) continue;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.88, 1, 48),
        new THREE.MeshBasicMaterial({
          color: 0x4fbfa6, transparent: true, opacity: 0.5,
          side: THREE.DoubleSide, depthWrite: false, toneMapped: false
        })
      );
      ring.frustumCulled = false;
      ring.position.copy(rec.center);
      this._guideGroup.add(ring);
      this._guideItems.push({ rec, ring });
    }
    this._guideT = this._guideItems.length ? seconds : 0;
  }

  stopGuide() {
    for (const it of this._guideItems) {
      if (it.ring.parent) it.ring.parent.remove(it.ring);
      it.ring.geometry.dispose();
      it.ring.material.dispose();
    }
    this._guideItems.length = 0;
    this._guideT = 0;
  }

  _updateGuide(dt, t) {
    if (!this._guideItems.length) return;
    this._guideT -= dt;
    if (this._guideT <= 0) { this.stopGuide(); return; }
    const fade = Math.min(1, this._guideT / 1.2);
    for (const it of this._guideItems) {
      const pulse = 0.9 + Math.sin(t * 3.2 + it.rec.center.x * 3) * 0.12;
      it.ring.quaternion.copy(this.camera.getWorldQuaternion(_q1));
      it.ring.scale.setScalar(Math.max(0.12, it.rec.radius || 0.15) * 1.55 * pulse);
      it.ring.material.opacity = 0.5 * fade;
      it.ring.position.copy(it.rec.center);
    }
  }

  /* ---------- 注册 ---------- */

  /**
   * @param {THREE.Object3D} obj 可交互根节点（通常是 PROP_ 空物体）
   * @param {object} opts
   */
  register(obj, opts = {}) {
    if (!obj) return null;
    const rec = {
      id: opts.id || obj.name || `obj_${this.records.length}`,
      obj,
      kind: opts.kind || 'click',
      label: opts.label || '',
      hint: opts.hint || '',
      enabled: opts.enabled || (() => true),
      onSelect: opts.onSelect || null,
      onGrab: opts.onGrab || null,
      onRelease: opts.onRelease || null,
      onDrag: opts.onDrag || null,
      onRotate: opts.onRotate || null,
      onTwoHand: opts.onTwoHand || null,
      // true：双手同时抓住时按双手中点/距离/夹角做缩放与旋转（把玩证物）
      twoHandScale: !!opts.twoHandScale,
      dwellSeconds: opts.dwellSeconds || 0,
      dwellAngle: opts.dwellAngle || 12.6,
      grabMode: opts.grabMode || 'snap',
      // false 表示「桌面鼠标点击不走拖拽」：用于双手类物件（如需要展开的卷轴）
      grabDesktop: opts.grabDesktop !== false,
      axis: opts.axis || null,
      travel: opts.travel || 0.4,
      spin: opts.spin || new THREE.Vector3(0, 1, 0),   // 旋钮自转轴（局部坐标）
      proximity: opts.proximity || 0,
      onProximity: opts.onProximity || null,
      puzzleId: opts.puzzleId || null,
      portalKey: opts.portalKey || null,
      fixed: opts.fixed || false,
      disabled: false,
      progress: 0,
      meshes: [],
      baseEmissive: new Map(),
      grabbedBy: null,
      grabOffset: new THREE.Vector3(),
      startPos: new THREE.Vector3(),
      startQuat: new THREE.Quaternion(),
      startRot: 0
    };

    // 新建的物件父级矩阵可能还没算过，先刷新再量包围盒
    obj.updateWorldMatrix(true, true);
    _box.setFromObject(obj);
    rec.center = _box.getCenter(new THREE.Vector3());
    rec.size = _box.getSize(new THREE.Vector3());
    rec.radius = Math.max(0.12, Math.min(0.9, rec.size.length() * 0.35));
    obj.getWorldPosition(rec.startPos);
    obj.getWorldQuaternion(rec.startQuat);
    rec.startRot = obj.rotation.y;

    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.userData.__rec = rec;
      rec.meshes.push(o);
      this.byMesh.set(o.uuid, rec);

      // GLB 里材质是共享的：这里克隆一份，避免高亮一个物件点亮全场同类木质
      const wasArray = Array.isArray(o.material);
      if (wasArray) o.material = o.material.map((m) => (m ? m.clone() : m));
      else if (o.material) o.material = o.material.clone();

      const mats = wasArray ? o.material : [o.material];
      for (const m of mats) {
        if (m && m.emissive && !rec.baseEmissive.has(m.uuid)) {
          rec.baseEmissive.set(m.uuid, {
            color: m.emissive.clone(),
            intensity: m.emissiveIntensity != null ? m.emissiveIntensity : 1
          });
        }
      }
    });

    this.records.push(rec);
    this.rebuildTargets();
    return rec;
  }

  rebuildTargets() {
    this.targets = [];
    for (const r of this.records) {
      if (r.disabled) continue;
      for (const m of r.meshes) this.targets.push(m);
    }
  }

  clear() {
    this.records.length = 0;
    this.byMesh.clear();
    this.targets.length = 0;
    this.held.clear();
    this.hovered = null;
    this.gazeTarget = null;
    this.dwellRing.visible = false;
    this._twoHand = null;
    this._twoHandRecover = null;
    this.stopGuide();
  }

  get(id) { return this.records.find((r) => r.id === id) || null; }

  setEnabled(id, on) {
    const r = this.get(id);
    if (!r) return;
    r.disabled = !on;
    this.rebuildTargets();
  }

  /* ---------- 高亮 ---------- */

  _setHighlight(rec, on) {
    if (!rec) return;
    for (const m of rec.meshes) {
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (!mat || !mat.emissive) continue;
        const base = rec.baseEmissive.get(mat.uuid);
        if (!base) continue;
        if (on) {
          mat.emissive.copy(base.color).lerp(HIGHLIGHT, 0.55);
          mat.emissiveIntensity = Math.max(0.35, base.intensity + 0.45);
        } else {
          mat.emissive.copy(base.color);
          mat.emissiveIntensity = base.intensity;
        }
      }
    }
  }

  /* ---------- 射线 ---------- */

  _rayFromPointer(pointer) {
    if (pointer.id === 'desktop' && !this.rig.desktop.locked) {
      // 相机可能刚被瞬移/转头改过，矩阵还没进这一帧：这里强制同步一次，
      // 免得按住拖动时射线还停在上一个位置。
      this.camera.updateWorldMatrix(true, false);
      this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();
      this._raycaster.setFromCamera(this._domMouse, this.camera);
      return { origin: this._raycaster.ray.origin, dir: this._raycaster.ray.direction };
    }
    return pointer.getRay();
  }

  /**
   * 准星落点：射线与 rec.dragPlane 的交点（射线擦着平面时退化为离物心最近的点）。
   * 鼠标拖拽与手柄拖拽共用同一个参照点，位移才不会为 0。
   */
  _planePoint(pointer, rec) {
    const { origin, dir } = this._rayFromPointer(pointer);
    this._raycaster.set(origin, dir);
    const p = new THREE.Vector3();
    if (!rec.dragPlane || !this._raycaster.ray.intersectPlane(rec.dragPlane, p)) {
      this._raycaster.ray.closestPointToPoint(rec.center, p);
    }
    return p;
  }

  _pick(pointer) {
    const { origin, dir } = this._rayFromPointer(pointer);
    this._raycaster.set(origin, dir);
    this._raycaster.far = pointer.rayLength;
    const hits = this._raycaster.intersectObjects(this.targets, false);
    for (const h of hits) {
      const rec = this.byMesh.get(h.object.uuid);
      if (rec && rec.enabled() && !rec.disabled) return { rec, point: h.point, distance: h.distance };
    }
    return null;
  }

  _pickNear(pointer) {
    // 近距抓取：手贴近物件即可，不依赖射线
    const handPos = pointer.object.getWorldPosition(_v1).clone();
    let best = null;
    let bestD = 0.55;
    for (const r of this.records) {
      if (r.disabled || !r.enabled()) continue;
      const d = handPos.distanceTo(r.center);
      if (d < bestD) { bestD = d; best = r; }
    }
    return best ? { rec: best, point: best.center.clone(), distance: bestD } : null;
  }

  /* ---------- 选择 ---------- */

  _selectStart(pointer) {
    if (this.held.has(pointer)) return;
    // 亮度滑块等 DOM 面板正在被拖动时，不再触发世界里的抓取
    if (this.rig.uiCapture) return;
    const hit = this._pick(pointer) || (pointer.isXR ? this._pickNear(pointer) : null);
    if (!hit) {
      this.audio.sfx('click');
      // 抓空：极短弱震，提示「这里没有东西」
      if (pointer.isXR) this.rig.haptic(pointer, 0.08, 15);
      return;
    }
    if (pointer.id === 'desktop') this.rig.desktopPick = true;
    const rec = hit.rec;
    this.count++;

    if (rec.kind === 'grab' || rec.kind === 'slider' || rec.kind === 'knob' || rec.kind === 'card') {
      // 桌面预览：双手类物件不该被鼠标拖走，改为直接触发它的点击逻辑
      if (pointer.id === 'desktop' && rec.grabDesktop === false) {
        if (rec.onSelect) rec.onSelect(pointer, rec);
        return;
      }
      this._grab(pointer, rec);
      return;
    }

    if (rec.kind === 'press') {
      this._press(rec, pointer);
      return;
    }

    if (rec.onSelect) rec.onSelect(pointer, rec);
  }

  _selectEnd(pointer) {
    const rec = this.held.get(pointer);
    if (!rec) return;
    this._release(pointer, rec);
  }

  _grab(pointer, rec) {
    this.held.set(pointer, rec);
    rec.grabbedBy = pointer;
    // 刚建出来的物件注册时世界矩阵可能还没算，这里刷新一次包围盒，
    // 否则 center 会停在原点，瞄准 / 近距抓取 / 旋钮圆心都会错。
    rec.obj.updateWorldMatrix(true, true);
    _box.setFromObject(rec.obj);
    _box.getCenter(rec.center);
    rec.startPos.copy(rec.obj.position);
    rec.startQuat.copy(rec.obj.quaternion);
    rec.dragAccum = 0;
    rec._lastV = null;
    rec._lastAngle = null;
    rec.grabOrigin = null;
    if (rec.baseY == null) rec.baseY = rec.obj.rotation.y;

    // 拖拽参照：射线与「过物件中心、正对玩家的平面」的交点。
    // 用射线起点算位移在鼠标上恒为 0（起点就是相机，鼠标只改方向），
    // 所以滑块 / 旋钮 / 卡片一律按"准星落点"算，鼠标和手柄都能用。
    const { origin, dir } = this._rayFromPointer(pointer);
    rec.dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(dir.clone().normalize(), rec.center);
    rec.dragAnchor = this._planePoint(pointer, rec);
    rec._spinWorld = rec.spin.clone().transformDirection(rec.obj.matrixWorld).normalize();
    rec._kU = null;
    rec._kV = null;

    const parent = rec.obj.parent;
    if (rec.kind === 'slider' || rec.kind === 'knob' || rec.kind === 'card') {
      const anchorLocal = parent ? parent.worldToLocal(rec.dragAnchor.clone()) : rec.dragAnchor.clone();
      rec.grabOffset.copy(rec.obj.position).sub(anchorLocal);
    } else {
      // 记录手与物件的相对偏移：射线抓取时直接吸附到手前 0.22m
      const targetWorld = origin.clone().addScaledVector(dir, Math.min(0.55, Math.max(0.22, rec.center.distanceTo(origin))));
      const local = parent ? parent.worldToLocal(targetWorld.clone()) : targetWorld;
      if (rec.grabMode === 'snap') {
        rec.grabOffset.copy(local).sub(rec.obj.position);
      } else {
        rec.grabOffset.copy(rec.obj.position).sub(local);
      }
    }

    if (rec.kind === 'grab') {
      this.physics.detach(rec.obj);
      const m = rec.obj;
      // 拿起时轻微放大提示
      rec.baseScale = m.scale.clone();
    }

    this.audio.sfx(rec.kind === 'card' ? 'paper' : 'wood');
    if (pointer.isXR) this.rig.haptic(pointer, 0.42, 40);
    if (rec.onGrab) rec.onGrab(pointer, rec);

    // 双手协同：第二只手也抓住同一物件时进入双持
    const others = [...this.held.entries()].filter(([p, r]) => r === rec && p !== pointer);
    if (others.length && (rec.onTwoHand || rec.twoHandScale)) {
      const a = others[0][0];
      this._twoHand = {
        rec,
        a,
        b: pointer,
        baseDist: this._handDistance(a, pointer),
        baseScale: rec.obj.scale.clone(),
        baseRotY: rec.obj.rotation.y,
        baseAngle: this._handAngle(a, pointer),
        rotate: rec.twoHandScale
      };
      this._twoHandRecover = null;
      if (rec.onTwoHand) rec.onTwoHand({ phase: 'start', rec });
      if (rec.twoHandScale && this.hud) this.hud.setPrompt('双手拉开 / 转动 · 缩放查看');
    }
  }

  _release(pointer, rec) {
    this.held.delete(pointer);
    rec.grabbedBy = null;

    if (this._twoHand && this._twoHand.rec === rec) {
      const t = this._twoHand;
      if (rec.onTwoHand) rec.onTwoHand({ phase: 'end', rec });
      // 松手后把缩放与倾角缓慢收回原位，避免物件「卡」在放大的状态
      if (t.rotate) this._twoHandRecover = { rec, scale: t.baseScale.clone(), rotY: t.baseRotY, t: 0.35 };
      this._twoHand = null;
    }

    if (rec.kind === 'grab') {
      const vel = this._pointerVelocity(pointer);
      // 放宽一点：慢速松手就原地放置
      if (vel.length() > 0.6) {
        this.physics.attach(rec.obj, rec.size.clone().multiplyScalar(0.5), vel);
        this.audio.sfx('wood');
      }
      if (rec.onRelease) rec.onRelease(pointer, rec, vel);
    } else if (rec.kind === 'slider' || rec.kind === 'knob') {
      if (rec.onRelease) rec.onRelease(pointer, rec);
    } else if (rec.kind === 'card') {
      if (rec.onRelease) rec.onRelease(pointer, rec);
    }
  }

  _handDistance(a, b) {
    const pa = a.object.getWorldPosition(new THREE.Vector3());
    const pb = b.object.getWorldPosition(new THREE.Vector3());
    return pa.distanceTo(pb);
  }

  /** 两手连线的水平夹角（用来把物件跟着双手一起转）。 */
  _handAngle(a, b) {
    const pa = a.object.getWorldPosition(new THREE.Vector3());
    const pb = b.object.getWorldPosition(new THREE.Vector3());
    return Math.atan2(pb.z - pa.z, pb.x - pa.x);
  }

  _handMid(a, b) {
    const pa = a.object.getWorldPosition(new THREE.Vector3());
    const pb = b.object.getWorldPosition(new THREE.Vector3());
    return pa.add(pb).multiplyScalar(0.5);
  }

  /** 双手把玩：距离决定缩放，水平夹角决定绕 Y 旋转，中点决定位置。 */
  _applyTwoHand(th, ratio, dt) {
    const rec = th.rec;
    const obj = rec.obj;
    obj.scale.copy(th.baseScale).multiplyScalar(THREE.MathUtils.clamp(ratio, 0.6, 2.2));

    let dAng = this._handAngle(th.a, th.b) - th.baseAngle;
    while (dAng > Math.PI) dAng -= Math.PI * 2;
    while (dAng < -Math.PI) dAng += Math.PI * 2;
    obj.rotation.y = th.baseRotY - dAng;

    const parent = obj.parent;
    const local = parent ? parent.worldToLocal(this._handMid(th.a, th.b)) : this._handMid(th.a, th.b);
    obj.position.lerp(local, Math.min(1, dt * 12));
  }

  _recoverTwoHand(dt) {
    const r = this._twoHandRecover;
    const obj = r.rec.obj;
    const k = Math.min(1, dt * 10);
    obj.scale.lerp(r.scale, k);
    obj.rotation.y += (r.rotY - obj.rotation.y) * k;
    r.t -= dt;
    if (r.t <= 0 && obj.scale.distanceTo(r.scale) < 0.01) this._twoHandRecover = null;
  }

  _press(rec, pointer) {
    // 按压动画 + 回调；按钮自身负责复位
    if (rec.pressed) return;
    rec.pressed = true;
    this.audio.sfx('click');
    if (pointer && pointer.isXR) this.rig.haptic(pointer, 0.55, 55);
    const p = rec.obj.position.clone();
    rec.obj.position.y -= 0.012;
    setTimeout(() => {
      rec.obj.position.copy(p);
      rec.pressed = false;
    }, 130);
    if (rec.onSelect) rec.onSelect(pointer, rec);
  }

  /* ---------- 速度 ---------- */

  _trackPointer(pointer, dt) {
    let h = this._pointerHistory.get(pointer);
    if (!h) { h = []; this._pointerHistory.set(pointer, h); }
    const p = pointer.object.getWorldPosition(new THREE.Vector3());
    h.push({ t: performance.now(), p });
    while (h.length > 12) h.shift();
  }

  _pointerVelocity(pointer) {
    const h = this._pointerHistory.get(pointer);
    if (!h || h.length < 2) return new THREE.Vector3();
    const last = h[h.length - 1];
    let first = h[0];
    for (let i = h.length - 1; i >= 0; i--) {
      if (last.t - h[i].t > 90) { first = h[i]; break; }
    }
    const dt = Math.max(0.016, (last.t - first.t) / 1000);
    const v = last.p.clone().sub(first.p).divideScalar(dt);
    if (v.length() > 7) v.setLength(7);
    return v;
  }

  /* ---------- 每帧 ---------- */

  update(dt) {
    const t = performance.now() * 0.001;

    // 指针历史 & 抓取跟随
    for (const p of this.rig.pointers) this._trackPointer(p, dt);

    for (const [pointer, rec] of this.held) {
      // 双手把玩时位置 / 缩放 / 旋转全部交给 _twoHand，单手跟随会互相拉扯
      if (this._twoHand && this._twoHand.rec === rec) continue;
      this._followHeld(pointer, rec, dt);
    }

    // 双持：拉伸（族谱）或缩放旋转（证物把玩）
    if (this._twoHand) {
      const th = this._twoHand;
      const ratio = this._handDistance(th.a, th.b) / Math.max(0.001, th.baseDist);
      if (th.rec.onTwoHand) th.rec.onTwoHand({ phase: 'move', ratio, rec: th.rec });
      if (th.rotate) this._applyTwoHand(th, ratio, dt);
    } else if (this._twoHandRecover) {
      this._recoverTwoHand(dt);
    }

    // 首次进入场景的引导光环
    this._updateGuide(dt, t);

    // 悬停判定（射线优先，其次近距）
    let best = null;
    let bestDist = Infinity;
    for (const p of this.rig.pointers) {
      if (this.held.has(p)) continue;
      if (p.id === 'desktop' && !this.rig.desktop.locked && this.rig.desktop.noHover) continue;
      const hit = this._pick(p);
      if (hit && hit.distance < bestDist) {
        best = hit.rec;
        bestDist = hit.distance;
        this._hoverPointer = p;
      }
    }
    if (!best) {
      // 近距提示：手柄贴近物件时也给提示
      for (const p of this.rig.pointers) {
        if (!p.isXR || this.held.has(p)) continue;
        const near = this._pickNear(p);
        if (near && near.distance < bestDist) { best = near.rec; bestDist = near.distance; this._hoverPointer = p; }
      }
    }

    if (best !== this.hovered) {
      this._setHighlight(this.hovered, false);
      this.hovered = best;
      if (best) this._setHighlight(best, true);
    }

    if (this.hovered) {
      const label = typeof this.hovered.hint === 'function' ? this.hovered.hint(this.hovered) : (this.hovered.hint || this.hovered.label);
      this.hud.setPrompt(label || '');
      this.hud.setCrosshair(true);
    } else {
      this.hud.setPrompt('');
      this.hud.setCrosshair(false);
    }

    // 注视停留 / 眼动
    this._updateGaze(dt);

    // 走近触发（传送点 / 门闸）
    this._updateProximity();
  }

  _followHeld(pointer, rec, dt) {
    const { origin, dir } = this._rayFromPointer(pointer);
    const reach = 0.42;

    if (rec.kind === 'grab') {
      const target = origin.clone().addScaledVector(dir, reach).add(rec.grabOffset);
      const parent = rec.obj.parent;
      const local = parent ? parent.worldToLocal(target.clone()) : target;
      rec.obj.position.lerp(local, Math.min(1, dt * 16));
    } else if (rec.kind === 'slider') {
      // 准星落点的位移投影到轴线上（鼠标 / 手柄同一套算法）
      const axis = rec.axis || new THREE.Vector3(1, 0, 0);
      const pm = rec.obj.parent ? rec.obj.parent.matrixWorld : null;
      const worldAxis = pm ? axis.clone().transformDirection(pm) : axis.clone();
      worldAxis.normalize();
      const p = this._planePoint(pointer, rec);
      const delta = p.sub(rec.dragAnchor);
      // 轴线几乎正对视线时（推暗格、拉门把手），准星落点在轴上的投影恒为 0，
      // 改用竖直位移代理：向上推远、向下拉近。
      const parallel = Math.abs(worldAxis.dot(dir));
      const amount = parallel > 0.75
        ? -delta.y * (worldAxis.dot(dir) < 0 ? 1 : -1)
        : delta.dot(worldAxis);
      const clamped = Math.max(-rec.travel, Math.min(rec.travel, amount));
      rec.obj.position.copy(rec.startPos).addScaledVector(axis, clamped);
      const v = (clamped + rec.travel) / (rec.travel * 2);
      if (rec._lastV == null) rec._lastV = v;
      if (Math.abs(v - rec._lastV) > 0.02) {
        rec._lastV = v;
        if (rec.onDrag) rec.onDrag(v, rec);
      }
    } else if (rec.kind === 'knob') {
      // 准星落点绕旋钮自转轴扫过的角度
      const p = this._planePoint(pointer, rec);
      const spin = rec._spinWorld || new THREE.Vector3(0, 1, 0);
      const rel = p.clone().sub(rec.center);
      if (!rec._kU) {
        // 首帧定一套正交基：U 取落点方向在旋转平面上的投影，V = 轴 × U
        const u = rel.clone().addScaledVector(spin, -rel.dot(spin));
        rec._kU = u.lengthSq() < 1e-6 ? new THREE.Vector3(1, 0, 0) : u.normalize();
        rec._kV = new THREE.Vector3().crossVectors(spin, rec._kU).normalize();
      }
      const a = Math.atan2(rel.dot(rec._kV), rel.dot(rec._kU));
      if (rec._lastAngle == null) rec._lastAngle = a;
      let d = a - rec._lastAngle;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      rec._lastAngle = a;
      rec.angle = (rec.angle || 0) + d;
      rec.obj.rotateOnWorldAxis(spin, d);   // 绕旋钮自己的轴转，不再写死 Y
      // 每约 15° 一次卡点震动，转保险箱时有「咔哒」手感
      rec._hapticAcc = (rec._hapticAcc || 0) + Math.abs(d);
      if (rec._hapticAcc > 0.26) {
        rec._hapticAcc = 0;
        if (pointer.isXR) this.rig.haptic(pointer, 0.2, 18);
      }
      if (rec.onRotate) rec.onRotate(d, rec);
    } else if (rec.kind === 'card') {
      // 卡片在自身平面里跟手（不再朝脸吸）
      const p = this._planePoint(pointer, rec);
      const local = rec.obj.parent ? rec.obj.parent.worldToLocal(p.clone()) : p;
      const target = local.add(rec.grabOffset);
      rec.obj.position.lerp(target, Math.min(1, dt * 14));
    }
  }

  _updateGaze(dt) {
    if (!this.dwellEnabled) {
      if (this.gazeTarget) {
        this.gazeTarget.progress = 0;
        if (this.gazeTarget !== this.hovered) this._setHighlight(this.gazeTarget, false);
        this.gazeTarget = null;
      }
      this.hud.setDwell(0);
      this.dwellRing.visible = false;
      return;
    }

    const head = this.rig.getHeadRay();
    const origin = head.origin;
    const dir = head.dir;

    let target = null;
    let bestScore = -1;
    for (const r of this.records) {
      if (!r.dwellSeconds || r.disabled || !r.enabled()) continue;
      _v1.copy(r.center).sub(origin);
      const dist = _v1.length();
      if (dist > 9) continue;
      const angle = (Math.acos(Math.max(-1, Math.min(1, _v1.normalize().dot(dir)))) * 180) / Math.PI;
      if (angle > r.dwellAngle) continue;
      const score = 1 - angle / r.dwellAngle;
      if (score > bestScore) { bestScore = score; target = r; }
    }

    if (target !== this.gazeTarget) {
      if (this.gazeTarget) {
        this.gazeTarget.progress = 0;
        if (this.gazeTarget !== this.hovered) this._setHighlight(this.gazeTarget, false);
      }
      this.gazeTarget = target;
      if (target) this._setHighlight(target, true);
    }

    if (target) {
      target.progress += dt / target.dwellSeconds;
      this.hud.setDwell(target.progress);
      this.hud.setPrompt(`${target.hint || target.label}`);

      this.dwellRing.visible = true;
      _v2.copy(target.center);
      this.dwellRing.position.copy(_v2);
      this.dwellRing.lookAt(this.camera.getWorldPosition(_v1));
      const s = Math.max(0.7, target.radius * 2.4);
      this.dwellRing.scale.setScalar(s);
      this.dwellRing.rotation.z = performance.now() * 0.001;
      this.dwellRing.material.opacity = 0.35 + target.progress * 0.6;

      if (target.progress >= 1) {
        target.progress = 0;
        this.count++;
        this.rig.hapticBoth(0.38, 50);
        this.audio.sfx('chime');
        if (target.onSelect) target.onSelect(this.rig.headPointer, target);
        if (target.dwellOnce) {
          target.dwellSeconds = 0;
          this.dwellRing.visible = false;
          this.hud.setDwell(0);
        }
      }
    } else {
      this.hud.setDwell(0);
      this.dwellRing.visible = false;
    }
  }

  _updateProximity() {
    const p = this.rig.rig.position;
    for (const r of this.records) {
      if (!r.proximity || r.disabled || !r.enabled()) continue;
      const d = Math.hypot(p.x - r.center.x, p.z - r.center.z);
      if (d < r.proximity && r.onProximity && !r._proximityLock) {
        r._proximityLock = true;
        r.onProximity(r);
      } else if (d > r.proximity + 0.5) {
        r._proximityLock = false;
      }
    }
  }

  releaseAll() {
    for (const [p, r] of [...this.held]) this._release(p, r);
    this._setHighlight(this.hovered, false);
    this.hovered = null;
    this.gazeTarget = null;
    this.dwellRing.visible = false;
  }
}
