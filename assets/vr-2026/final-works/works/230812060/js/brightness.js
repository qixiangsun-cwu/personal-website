/**
 * brightness.js — 手腕菜单（亮度滑块 + 提示 / 重开本幕 / 退出 VR）
 * VR：左手 X 键（gamepad buttons[4]）开合面板，右手射线按住扳机/握把点击按钮或拖动滑轨；
 * 2D：L 键开合，鼠标点击 / 拖动；[ / ] 微调亮度。
 * 已按 webxr 的 XRRig / Pointer 结构改写（不再依赖 rig.hands[i].object / _btnB）。
 */
import * as THREE from 'three';

const MIN = 0.8;
const MAX = 1.6;

const PANEL_W = 0.26;   // 米
const PANEL_H = 0.195;

// 画布与命中区保持一致：512×384，按钮排在滑块下方
const CW = 512;
const CH = 384;
const BTN_Y = 226;
const BTN_H = 66;
const BTN_W = 136;
const BTN_X = [40, 188, 336];
const BTNS = [
  { action: 'hint', label: '提示' },
  { action: 'restart', label: '重开本幕' },
  { action: 'exit', label: '退出 VR' }
];

export class BrightnessMenu {
  constructor({ renderer, rig, camera, onHint, onRestart, onExit }) {
    this.renderer = renderer;
    this.rig = rig;
    this.camera = camera;
    this.onHint = onHint || null;
    this.onRestart = onRestart || null;
    this.onExit = onExit || null;

    this.exposure = renderer.toneMappingExposure;
    this.visible = false;
    this._hover = -1;        // -1 无 / 0..2 按钮 / 3 滑轨
    this._btnPrev = false;
    this._dragging = false;
    this._selectPrev = false;
    this._flash = null;      // { i, t }

    this._ray = new THREE.Raycaster();
    this._ray.far = 3.0;
    this._ndc = new THREE.Vector2();
    this._p = new THREE.Vector3();

    this._build();
    this._draw();
    this._bind2D();
  }

  /* ---------------- 构建面板 ---------------- */

  _build() {
    this.root = new THREE.Group();
    this.root.name = 'BRIGHTNESS_MENU';
    this.root.visible = false;

    this.canvas = document.createElement('canvas');
    this.canvas.width = CW;
    this.canvas.height = CH;
    this.ctx = this.canvas.getContext('2d');

    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;

    this.face = new THREE.Mesh(
      new THREE.PlaneGeometry(PANEL_W, PANEL_H),
      new THREE.MeshBasicMaterial({
        map: this.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false
      })
    );
    this.face.renderOrder = 20;
    this.root.add(this.face);

    // 不可见命中面（略大于可见面板，方便射线瞄准）
    this.hitPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(PANEL_W * 1.3, PANEL_H * 1.2),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.root.add(this.hitPlane);
  }

  /* ---------------- 绘制 ---------------- */

  _draw() {
    const c = this.ctx;
    const w = CW;
    const h = CH;

    c.clearRect(0, 0, w, h);

    c.beginPath();
    c.roundRect(6, 6, w - 12, h - 12, 28);
    c.fillStyle = 'rgba(9,8,13,0.94)';
    c.fill();
    c.lineWidth = this._hover >= 0 ? 5 : 3;
    c.strokeStyle = this._hover >= 0 ? '#f0d79a' : 'rgba(201,166,89,0.72)';
    c.stroke();

    /* 标题行 */
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    c.fillStyle = '#e8dfc8';
    c.font = 'bold 42px "Songti SC","STSong",serif';
    c.fillText('亮度', 44, 66);

    c.textAlign = 'right';
    c.fillStyle = '#c9a659';
    c.font = 'bold 40px ui-monospace,Consolas,monospace';
    c.fillText(this.exposure.toFixed(2), w - 44, 66);

    /* 滑轨 */
    const x0 = 52;
    const x1 = w - 52;
    const y = 146;
    const th = 16;
    const t = (this.exposure - MIN) / (MAX - MIN);

    c.beginPath();
    c.roundRect(x0, y - th / 2, x1 - x0, th, th / 2);
    c.fillStyle = 'rgba(255,255,255,0.16)';
    c.fill();

    c.beginPath();
    c.roundRect(x0, y - th / 2, (x1 - x0) * t, th, th / 2);
    c.fillStyle = '#c9a659';
    c.fill();

    const kx = x0 + (x1 - x0) * t;
    c.beginPath();
    c.arc(kx, y, 22, 0, Math.PI * 2);
    c.fillStyle = '#f5e7c2';
    c.fill();
    c.lineWidth = 4;
    c.strokeStyle = '#8a6a34';
    c.stroke();

    c.fillStyle = 'rgba(232,223,200,0.55)';
    c.font = '22px ui-monospace,Consolas,monospace';
    c.textAlign = 'left';
    c.fillText('0.8', x0 - 4, 190);
    c.textAlign = 'right';
    c.fillText('1.6', x1 + 4, 190);
    c.textAlign = 'left';

    /* 三个按钮 */
    BTNS.forEach((b, i) => {
      const bx = BTN_X[i];
      const hot = this._hover === i || (this._flash && this._flash.i === i);
      c.beginPath();
      c.roundRect(bx, BTN_Y, BTN_W, BTN_H, 14);
      c.fillStyle = hot ? 'rgba(201,166,89,0.92)' : 'rgba(255,255,255,0.07)';
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = hot ? '#f0d79a' : 'rgba(201,166,89,0.55)';
      c.stroke();

      c.textAlign = 'center';
      c.fillStyle = hot ? '#0b0d0e' : '#e8dfc8';
      c.font = `500 ${b.label.length > 2 ? 30 : 34}px "Microsoft YaHei",sans-serif`;
      c.fillText(b.label, bx + BTN_W / 2, BTN_Y + BTN_H / 2);
    });

    c.textAlign = 'center';
    c.fillStyle = 'rgba(201,166,89,0.8)';
    c.font = '21px "Songti SC","STSong",serif';
    c.fillText(this.renderer.xr.isPresenting
      ? '右手射线点击 · 按住扳机拖亮度 · X 键收起'
      : '鼠标点击 · L 键收起 · [ ] 微调', w / 2, 344);
    c.textAlign = 'left';

    this.tex.needsUpdate = true;
  }

  /* ---------------- 对外 ---------------- */

  setExposure(v) {
    const next = THREE.MathUtils.clamp(v, MIN, MAX);
    if (Math.abs(next - this.exposure) < 0.001) return;
    this.exposure = next;
    this.renderer.toneMappingExposure = next;
    this._draw();
  }

  toggle(force) {
    this.visible = force === undefined ? !this.visible : !!force;
    this.root.visible = this.visible && !!this.root.parent;
    // 2D 时面板可见就暂时禁用指针锁定，鼠标才能点按钮 / 拖滑轨
    if (!this.renderer.xr.isPresenting) this.rig.desktop.noLock = this.visible;
    if (!this.visible) {
      this._hover = -1;
      this._selectPrev = false;
      this._dragging = false;
    }
    if (this.visible) this._draw();
  }

  _mount(parent, pos, rotX) {
    if (!parent) return;
    if (this.root.parent === parent) return;
    if (this.root.parent) this.root.parent.remove(this.root);
    parent.add(this.root);
    this.root.position.copy(pos);
    this.root.rotation.set(rotX, 0, 0);
    this.root.visible = this.visible;
  }

  _bind2D() {
    const el = this.renderer.domElement;
    const is2D = () => !this.renderer.xr.isPresenting;

    const setNdc = (e) => {
      const r = el.getBoundingClientRect();
      this._ndc.set(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        -((e.clientY - r.top) / r.height) * 2 + 1
      );
    };

    el.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !is2D() || !this.visible) return;
      setNdc(e);
      const hit = this._pick2D();
      if (!hit) return;
      const reg = this._regionOf(hit);
      if (!reg) return;
      if (reg.type === 'btn') { this._fire(reg.index); return; }
      this._dragging = true;
      this._apply(hit.point);
    });

    window.addEventListener('mousemove', (e) => {
      if (!is2D() || !this.visible) return;
      setNdc(e);
      const hit = this._pick2D();
      const reg = hit ? this._regionOf(hit) : null;
      this.rig.uiCapture = !!reg;
      const hover = !reg ? -1 : (reg.type === 'btn' ? reg.index : 3);
      if (hover !== this._hover) { this._hover = hover; this._draw(); }
      if (this._dragging && reg && reg.type === 'slider') this._apply(hit.point);
    });

    window.addEventListener('mouseup', () => {
      this._dragging = false;
      if (is2D()) this.rig.uiCapture = false;
    });

    window.addEventListener('keydown', (e) => {
      if (e.repeat || !is2D()) return;
      if (e.code === 'KeyL') this.toggle();
      if (e.code === 'BracketLeft') this.setExposure(this.exposure - 0.05);
      if (e.code === 'BracketRight') this.setExposure(this.exposure + 0.05);
    });
  }

  _pick2D() {
    this._ray.setFromCamera(this._ndc, this.camera);
    return this._ray.intersectObject(this.hitPlane, false)[0] || null;
  }

  /** 把命中点换算成画布像素，再判定落在滑轨还是某个按钮。 */
  _regionOf(hit) {
    this.hitPlane.worldToLocal(this._p.copy(hit.point));
    const px = (this._p.x / PANEL_W + 0.5) * CW;
    const py = (0.5 - this._p.y / PANEL_H) * CH;
    if (px < 0 || px > CW || py < 0 || py > CH) return null;
    if (py >= BTN_Y && py <= BTN_Y + BTN_H) {
      for (let i = 0; i < BTNS.length; i++) {
        if (px >= BTN_X[i] && px <= BTN_X[i] + BTN_W) return { type: 'btn', index: i };
      }
      return null;
    }
    if (py > 110 && py < 205) return { type: 'slider' };
    return null;
  }

  /** 把射线落点换算成滑轨比例。 */
  _apply(worldPoint) {
    this.hitPlane.worldToLocal(this._p.copy(worldPoint));
    const t = THREE.MathUtils.clamp(this._p.x / PANEL_W + 0.5, 0, 1);
    this.setExposure(MIN + t * (MAX - MIN));
  }

  _fire(i) {
    const b = BTNS[i];
    if (!b) return;
    this._flash = { i, t: 0.22 };
    this._draw();
    if (b.action === 'hint') { if (this.onHint) this.onHint(); return; }
    if (b.action === 'restart') { if (this.onRestart) this.onRestart(); return; }
    if (b.action === 'exit') { if (this.onExit) this.onExit(); }
  }

  /** 左手 X / A 键（部分设备映射为 buttons[4]）。 */
  _leftToggleDown() {
    const s = this.renderer.xr.getSession && this.renderer.xr.getSession();
    if (!s) return false;
    for (const src of s.inputSources) {
      if (src.handedness !== 'left' || !src.gamepad) continue;
      const b = src.gamepad.buttons[4];
      if (b && b.pressed) return true;
    }
    return false;
  }

  /* ---------------- 每帧 ---------------- */

  update(dt = 0.016) {
    if (this._flash) {
      this._flash.t -= dt;
      if (this._flash.t <= 0) { this._flash = null; this._draw(); }
    }

    if (!this.renderer.xr.isPresenting) {
      this._mount(this.camera, _p2dPos, 0);
      this.rig.uiCapture = this.visible && this.rig.uiCapture;
      return;
    }

    const left = this.rig.pointers[0];
    const right = this.rig.pointers[1];
    if (left && left.object) this._mount(left.object, _pvrPos, -1.15);

    const btn = this._leftToggleDown();
    if (btn && !this._btnPrev) this.toggle();
    this._btnPrev = btn;

    if (!this.root.parent || !this.visible || !right) {
      this._hover = -1;
      this._selectPrev = false;
      return;
    }

    const { origin, dir } = right.getRay();
    this._ray.set(origin, dir);
    const hit = this._ray.intersectObject(this.hitPlane, false)[0];
    const reg = hit ? this._regionOf(hit) : null;

    this.rig.uiCapture = !!reg;
    const hover = !reg ? -1 : (reg.type === 'btn' ? reg.index : 3);
    if (hover !== this._hover) { this._hover = hover; this._draw(); }

    const pressed = right.selecting || right.squeezing;
    if (pressed && !this._selectPrev && reg && reg.type === 'btn') this._fire(reg.index);
    if (pressed && reg && reg.type === 'slider') this._apply(hit.point);
    this._selectPrev = pressed;
  }
}

// 两种挂载姿态（模块级常量，避免每帧分配）
const _pvrPos = new THREE.Vector3(0.0, 0.075, -0.055);
const _p2dPos = new THREE.Vector3(-0.20, -0.15, -0.5);
