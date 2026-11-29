import { toNDC } from './utils.js';

/**
 * 输入：键盘 / 鼠标 / 触摸 / 手柄
 *
 * 鼠标默认接管指针（Pointer Lock）：移动即转视角，不用按住任何键。
 * 左键在水边是抛竿收鱼，离开水边是「用眼前的东西」。
 * 右键按住 = 一直往前走，松开就停；上岸卡片上右键是放生。
 * 没有 Pointer Lock 的浏览器自动退回「右键拖动环顾」。
 */
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, left: false, right: false };
    this.ndc = { x: 0, y: 0 };
    this.look = { x: 0, y: 0 };      // 本帧环视增量
    this.dragging = false;
    this._last = { x: 0, y: 0 };
    this._handlers = new Map();
    this.enabled = true;
    this.touch = { active: false, x: 0, y: 0 };
    this.vrAxis = null;              // VR 左摇杆注入的移动量

    this.lockSupported = typeof canvas.requestPointerLock === 'function';
    this.locked = false;                       // 指针是否已被接管
    this.dragLook = !this.lockSupported;       // 退回方案：按住右键拖动看

    this._bind();
  }

  on(evt, fn) {
    if (!this._handlers.has(evt)) this._handlers.set(evt, new Set());
    this._handlers.get(evt).add(fn);
    return () => this._handlers.get(evt)?.delete(fn);
  }

  emit(evt, data) {
    const set = this._handlers.get(evt);
    if (set) set.forEach((fn) => fn(data));
  }

  _isUI(target) {
    return !!(target && target.closest &&
      target.closest('.layer, button, .panel, #timebar, #actbar, #activity-note'));
  }

  /** 接管鼠标：之后移动鼠标就是转视角 */
  requestLock() {
    if (!this.lockSupported || this.locked) return;
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch (e) {
      this.dragLook = true;
      void e;
    }
  }

  /** 交还鼠标：开面板、暂停时用 */
  exitLock() {
    if (!this.lockSupported) return;
    if (document.pointerLockElement) document.exitPointerLock();
  }

  _bind() {
    const c = this.canvas;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      this.emit('keydown', e);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.emit('keyup', e);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.left = false;
      this.mouse.right = false;
    });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === c;
      this.look.x = 0;
      this.look.y = 0;
      this.emit('lockchange', this.locked);
    });
    document.addEventListener('pointerlockerror', () => {
      // 浏览器不给锁（无用户手势 / 被拒绝）：退回右键拖动看。
      // 单独发 lockerror，让上层知道这次 false 不是玩家按 Esc 造成的。
      this.locked = false;
      this.dragLook = true;
      this.emit('lockerror');
      this.emit('lockchange', false);
    });

    c.addEventListener('contextmenu', (e) => e.preventDefault());

    c.addEventListener('pointerdown', (e) => {
      if (this._isUI(e.target)) return;
      this._last.x = e.clientX;
      this._last.y = e.clientY;
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      const n = toNDC(e.clientX, e.clientY);
      this.ndc.x = n.x; this.ndc.y = n.y;

      if (e.button === 0) {
        this.mouse.left = true;
        this.emit('leftdown', { x: e.clientX, y: e.clientY, locked: this.locked });
      } else if (e.button === 2) {
        this.mouse.right = true;
        if (this.dragLook) {
          this.dragging = true;
          c.setPointerCapture?.(e.pointerId);
        }
        this.emit('rightdown', { x: e.clientX, y: e.clientY, locked: this.locked });
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (e.button === 0) {
        if (this.mouse.left) this.emit('leftup', { x: e.clientX, y: e.clientY });
        this.mouse.left = false;
      } else if (e.button === 2) {
        this.mouse.right = false;
        this.dragging = false;
      }
    });

    window.addEventListener('pointermove', (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;

      if (this.locked) {
        // 接管状态下直接用位移量，不需要按键
        this.look.x += e.movementX || 0;
        this.look.y += e.movementY || 0;
        return;
      }

      const n = toNDC(e.clientX, e.clientY);
      this.ndc.x = n.x; this.ndc.y = n.y;

      if (this.dragging) {
        const dx = e.clientX - this._last.x;
        const dy = e.clientY - this._last.y;
        this.look.x += dx;
        this.look.y += dy;
        this._last.x = e.clientX;
        this._last.y = e.clientY;
      }
    });

    // 触摸：单指环视
    c.addEventListener('touchstart', (e) => {
      if (this._isUI(e.target)) return;
      if (e.touches.length === 1) {
        this.touch.active = true;
        this.touch.x = e.touches[0].clientX;
        this.touch.y = e.touches[0].clientY;
      }
    }, { passive: true });

    c.addEventListener('touchmove', (e) => {
      if (!this.touch.active || e.touches.length !== 1) return;
      const t = e.touches[0];
      this.look.x += (t.clientX - this.touch.x) * 1.4;
      this.look.y += (t.clientY - this.touch.y) * 1.4;
      this.touch.x = t.clientX;
      this.touch.y = t.clientY;
    }, { passive: true });

    c.addEventListener('touchend', () => { this.touch.active = false; }, { passive: true });
  }

  get(code) { return this.keys.has(code); }

  /** 取出并清空本帧环视增量 */
  consumeLook() {
    const l = { x: this.look.x, y: this.look.y };
    this.look.x = 0;
    this.look.y = 0;
    return l;
  }

  /** 右键是否在当作「前进」用 */
  get walking() {
    return this.mouse.right && !this.dragLook;
  }

  axis() {
    let x = 0, z = 0;
    if (this.get('KeyW') || this.get('ArrowUp')) z -= 1;
    if (this.get('KeyS') || this.get('ArrowDown')) z += 1;
    if (this.get('KeyA') || this.get('ArrowLeft')) x -= 1;
    if (this.get('KeyD') || this.get('ArrowRight')) x += 1;

    // 按住右键：一直往前走，一只手就能逛
    if (this.walking) z -= 1;

    // VR 左摇杆
    if (this.vrAxis) {
      x += this.vrAxis.x;
      z += this.vrAxis.z;
    }

    // 手柄左摇杆
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const ax = p.axes[0] || 0;
      const ay = p.axes[1] || 0;
      if (Math.abs(ax) > 0.16) x += ax;
      if (Math.abs(ay) > 0.16) z += ay;
      break;
    }
    const len = Math.hypot(x, z);
    if (len > 1) { x /= len; z /= len; }
    return { x, z };
  }
}
