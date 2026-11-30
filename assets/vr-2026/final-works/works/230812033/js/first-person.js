/* =====================================================================
   Dream Room · VR / 第一人称漫游（基础版）
   · 桌面：鼠标（按住左键 / 指针锁定）看 / WASD 走 / Shift 跑 / 滚轮前后
   · VR  ：WebXR immersive-vr，头显转头观察 + 手柄摇杆平滑移动
   · 不含复杂交互（抓取/吸附等），只做"能看能走"
   ===================================================================== */
import * as THREE from 'three';
import { buildHandModel } from './vr-hand.js?v=1119b';

export function initFirstPerson(ctx) {
  const { scene, camera, renderer, room, ROOM, controls } = ctx;
  /* 碰撞系统与门（可选，没传就退化为原来的边界墙） */
  const collision = ctx.collision || null;
  let doorApi = ctx.door || null;
  /* 全局状态（用于读取 S.comfort.locomotion：传送模式禁止 WASD） */
  const S = ctx.S || null;

  /** 当前是否允许「连续移动」：传送模式下只允许点地瞬移，WASD / 滚轮一律不生效 */
  function canWalk() {
    if (!S || !S.comfort) return true;
    return S.comfort.locomotion !== 'teleport';
  }

  const state = {
    enabled: false,
    mode: 'orbit',        // 'orbit' | 'fp' | 'vr'
    yaw: 0, pitch: 0,
    eyeHeight: 1.62,
    speed: 2.6,           // m/s
    runMul: 1.9,
    pos: new THREE.Vector3(0, 1.62, ROOM.d / 2 + 3.2),   // 出生在门外走廊尽头
    keys: new Set(),
    vr: { active: false, session: null, controllers: [], dolly: null, rig: null },
    bound: 0.42,          // 距墙最小间距
    lookSensitivity: 1.0,
  };

  /* 玩家根节点：桌面端承载相机位置；VR 中作为"安全区"偏移用。
     相机 add 进去，这样 renderer.xr 能正确接管相机姿态。 */
  const rig = new THREE.Group();
  rig.name = '__playerRig';
  scene.add(rig);
  if (camera.parent !== rig) rig.add(camera);
  rig.position.set(0, 0, 0);

  /* ---------- 桌面端视角控制 ---------- */
  const canvas = renderer.domElement;
  let dragging = false, lastX = 0, lastY = 0;

  canvas.addEventListener('mousedown', (e) => {
    if (state.mode !== 'fp') return;
    if (e.button !== 0) return;
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    canvas.style.cursor = 'grabbing';
  });
  addEventListener('mouseup', () => {
    dragging = false;
    if (state.mode === 'fp') canvas.style.cursor = 'grab';
  });
  addEventListener('mousemove', (e) => {
    if (!dragging || state.mode !== 'fp') return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    state.yaw -= dx * 0.0032 * state.lookSensitivity;
    state.yaw = normalizeYaw(state.yaw);
    state.pitch = THREE.MathUtils.clamp(
      state.pitch - dy * 0.0028 * state.lookSensitivity,
      -Math.PI / 2.3, Math.PI / 2.3
    );
  });

  /* yaw 归一到 [-π, π)，避免转很多圈后数值漂移 */
  function normalizeYaw(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  // 滚轮 = 前后走（传送模式下不响应，避免"还能偷偷挪动"）
  canvas.addEventListener('wheel', (e) => {
    if (state.mode !== 'fp') return;
    // 手里拎着东西时，滚轮归"缩放物件"（见 grab.js），这里不接管
    if (ctx.canUseWheel && !ctx.canUseWheel()) return;
    e.preventDefault();
    if (!canWalk()) { hintNoWalk(); return; }
    const dir = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
    applyMove(dir.multiplyScalar(-Math.sign(e.deltaY) * 0.30));
  }, { passive: false });

  /* ---------- 键盘 ---------- */
  const MOVE_KEYS = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift']);

  /* 传送模式下按移动键 → 温柔提示一次（带冷却，避免刷屏） */
  let lastWalkHintAt = 0;
  function hintNoWalk() {
    const now = performance.now();
    if (now - lastWalkHintAt < 2600) return;
    lastWalkHintAt = now;
    toast('传送模式：右键点地面瞬移 · 按 Tab 切到连续移动');
  }

  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (MOVE_KEYS.has(k) && state.mode === 'fp') {
      if (canWalk()) state.keys.add(k);
      else hintNoWalk();
    }
    // E = 与门交互（看着门时按 E）
    if ((k === 'e') && state.mode === 'fp' && doorApi && lookAtDoor()) {
      doorApi.toggle();
      if (doorApi.state.open) toast('门已打开 · 可以进去了');
      else toast('门已关上');
    }
  });
  addEventListener('keyup', (e) => state.keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => state.keys.clear());

  /* ---------- 位移 + 碰撞 ----------
     把"想走的位置"交给碰撞系统修正后落地。
     没有 collision 模块时退回简单的墙面夹取。 */
  const _next = new THREE.Vector3();
  const _prev = new THREE.Vector3();
  function applyMove(delta) {
    _prev.copy(state.pos);
    _next.copy(state.pos).add(delta);

    if (collision) {
      // 门洞扫掠：分 3 步走，避免一帧步长太大跳过"门洞"这条薄墙
      const steps = Math.max(1, Math.ceil(delta.length() / 0.06));
      const sx = delta.x / steps, sz = delta.z / steps;
      for (let i = 0; i < steps; i++) {
        _prev.copy(state.pos);
        _next.copy(state.pos);
        _next.x += sx; _next.z += sz;
        collision.sweepDoor(_prev, _next, doorApi);
        collision.resolve(_next, doorApi);
        state.pos.x = _next.x; state.pos.z = _next.z;
      }
    } else {
      const hw = ROOM.w / 2 - state.bound;
      const hd = ROOM.d / 2 - state.bound;
      _next.x = THREE.MathUtils.clamp(_next.x, -hw, hw);
      _next.z = THREE.MathUtils.clamp(_next.z, -hd, hd);
      state.pos.x = _next.x; state.pos.z = _next.z;
    }

    state.pos.y = state.eyeHeight;
  }

  function clampInside() {
    applyMove(new THREE.Vector3(0, 0, 0));
  }

  /* ---------- 是否正看着门（E 键交互用） ---------- */
  const _rc = new THREE.Raycaster();
  const _center = new THREE.Vector2(0, 0);
  function lookAtDoor() {
    if (!doorApi) return false;
    _rc.setFromCamera(_center, camera);
    _rc.far = 4.5;
    const hits = _rc.intersectObject(doorApi.hinge, true);
    return hits.length > 0;
  }

  /* ---------- 每帧更新（桌面第一人称） ---------- */
  const tmpDir = new THREE.Vector3();
  const fwdV = new THREE.Vector3();
  const rightV = new THREE.Vector3();

  function update(dt) {
    if (state.mode !== 'fp') return;

    // 传送模式：即便 keys 里有残留按键，也不产生位移（只保留鼠标环视 + Q/E 瞬转）
    const walk = canWalk();
    const fwd = !walk ? 0 : (state.keys.has('w') || state.keys.has('arrowup') ? 1 : 0)
              - (state.keys.has('s') || state.keys.has('arrowdown') ? 1 : 0);
    const str = !walk ? 0 : (state.keys.has('d') || state.keys.has('arrowright') ? 1 : 0)
              - (state.keys.has('a') || state.keys.has('arrowleft') ? 1 : 0);

    if (fwd || str) {
      const sp = state.speed * (state.keys.has('shift') ? state.runMul : 1) * dt;
      fwdV.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
      rightV.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
      tmpDir.set(0, 0, 0).addScaledVector(fwdV, fwd).addScaledVector(rightV, str).normalize();
      applyMove(tmpDir.multiplyScalar(sp));
    }

    // 轻微"走路呼吸"晃动，增加沉浸感（幅度很小，不晕）
    const moving = (fwd || str) ? 1 : 0;
    bobPhase += dt * (state.keys.has('shift') ? 9.0 : 6.0) * moving;
    const bobY = Math.sin(bobPhase) * 0.018 * moving;

    camera.position.set(state.pos.x, state.pos.y + bobY, state.pos.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(state.pitch, state.yaw, 0);
  }
  let bobPhase = 0;

  /* ---------- VR ---------- */
  async function enterVR() {
    if (!navigator.xr) {
      toast('此浏览器不支持 WebXR，已切换到桌面第一人称模式');
      setMode('fp');
      return false;
    }
    let supported = false;
    try {
      supported = await navigator.xr.isSessionSupported('immersive-vr');
    } catch (e) { supported = false; }
    if (!supported) {
      toast('未检测到 VR 设备 → 已用桌面第一人称模式（鼠标 + WASD）');
      setMode('fp');
      return false;
    }

    try {
      const session = await navigator.xr.requestSession('immersive-vr', {
        optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
      });
      renderer.xr.enabled = true;
      renderer.xr.setReferenceSpaceType('local-floor');
      await renderer.xr.setSession(session);
      state.vr.session = session;
      state.vr.active = true;
      state.mode = 'vr';

      // 玩家起点：门外走廊，面向门（-z）
      rig.position.set(0, 0, ROOM.d / 2 + 3.2);
      rig.rotation.set(0, 0, 0);
      camera.position.set(0, 0, 0);
      camera.rotation.set(0, 0, 0);

      // 手柄：低多边形模型 + 圆柱射线（左右手靠颜色区分，handedness 晚到也能重刷色）
      for (let i = 0; i < 2; i++) {
        const ctrl = renderer.xr.getController(i);
        ctrl.userData.index = i;
        ctrl.addEventListener('connected', (e) => {
          ctrl.userData.gamepad = e.data.gamepad;
          ctrl.userData.handedness = e.data.handedness;
        });
        ctrl.addEventListener('disconnected', () => { ctrl.userData.gamepad = null; });
        ctrl.add(buildHandModel('right'));      // 默认右手配色，vr-hand 每帧按实际手别重刷
        rig.add(ctrl);
        state.vr.controllers.push(ctrl);
      }

      session.addEventListener('end', () => {
        state.vr.active = false;
        state.vr.session = null;
        renderer.xr.enabled = false;
        for (const c of state.vr.controllers) c.parent && c.parent.remove(c);
        state.vr.controllers.length = 0;
        rig.position.set(0, 0, 0);
        rig.rotation.set(0, 0, 0);
        setMode('orbit');
        /* ---- 退出用时统计（任务书硬门槛 3：报出用时）----
           从进入 VR 到会话结束的秒数，toast 播报 + 写进 S.vr（window.zhaoziying.S 可查） */
        const secs = state.vr.t0 ? (performance.now() - state.vr.t0) / 1000 : 0;
        state.vr.lastSeconds = secs;
        if (S) {
          if (!S.vr) S.vr = { lastSeconds: 0, exits: 0 };
          S.vr.lastSeconds = Math.round(secs * 10) / 10;
          S.vr.exits++;
        }
        toast(`已退出 VR · 本次用时 ${Math.floor(secs / 60)} 分 ${Math.round(secs % 60)} 秒`);
      });
      state.vr.t0 = performance.now();   // 进入时刻（退出时算用时）
      /* 会话真正开始：说明卡片立刻收起（头显里 DOM 本就看不见，
         留着的话退出 VR 后会盖住整个页面，挡住「进入 VR」按钮） */
      const hc = document.getElementById('helpCard');
      if (hc) hc.classList.remove('show');
      toast('已进入 VR · 左摇杆移动，转头观察');
      updateHud();
      return true;
    } catch (e) {
      console.warn('[VR] 进入失败', e);
      toast('进入 VR 失败：' + (e && e.message ? e.message : '请检查设备连接'));
      return false;
    }
  }

  /* VR 中：摇杆移动 rig（按头部朝向） */
  const vrFwd = new THREE.Vector3();
  const vrRight = new THREE.Vector3();
  const vrMove = new THREE.Vector3();
  const _prevRig = new THREE.Vector3();
  const _nextRig = new THREE.Vector3();
  const WORLD_UP = new THREE.Vector3(0, 1, 0);
  /* 瞬转由 comfort.js 的 updateVRSnap 统一处理（边沿触发），这里不重复做 */

  function updateVR(dt) {
    if (!state.vr.active) return;
    /* 需求：VR 默认 = 传送；只有切换到连续移动后摇杆走路才生效。
       分工：左手摇杆 = 走路（前后 + 平移），右手摇杆 = 瞬转 45°（comfort.js 处理）。
       右手摇杆推动时不走路，避免"想转身却往前挪"的错乱感。 */
    const walk = canWalk();
    let moveDone = false;              // 移动只取左手柄，避免双手同推双倍速度
    for (const c of state.vr.controllers) {
      const gp = c.userData.gamepad;
      if (!gp || !gp.axes || gp.axes.length < 2) continue;
      /* 只用左手摇杆移动（与 vr-hand.js 的 handOf 同一套左右判定） */
      const hand = c.userData.handedness === 'left' || c.userData.handedness === 'right'
        ? c.userData.handedness
        : (c.userData.index === 0 ? 'left' : 'right');
      if (hand !== 'left') continue;
      /* xr-standard 映射有 4 轴：axes[0..1]=头显视线（恒 0），axes[2..3]=摇杆；
         某些实现只给 2 轴（摇杆在 [0..1]）。取"最后两个轴"两种都兼容。 */
      const ax = gp.axes[gp.axes.length - 2] ?? 0;
      const ay = gp.axes[gp.axes.length - 1] ?? 0;

      const dead = 0.16;
      if (Math.abs(ax) < dead && Math.abs(ay) < dead) {
        if (collision) { collision.resolve(rig.position, doorApi); rig.position.y = 0; }
        continue;
      }

      /* 传送模式下摇杆无效（温柔提示一次），只有切换到连续移动才走 */
      if (moveDone || !walk) { if (!walk) hintNoWalk(); continue; }
      moveDone = true;

      // 头部（XR 相机）水平朝向
      const xrCam = renderer.xr.getCamera(camera);
      xrCam.getWorldDirection(vrFwd);
      vrFwd.y = 0;
      if (vrFwd.lengthSq() < 1e-6) vrFwd.set(0, 0, -1);
      vrFwd.normalize();
      vrRight.crossVectors(vrFwd, WORLD_UP).normalize();

      vrMove.set(0, 0, 0)
        .addScaledVector(vrFwd, -ay * state.speed * dt)
        .addScaledVector(vrRight, ax * state.speed * dt);

      if (collision) {
        // 分步推进，避免摇杆速度大时穿过门洞或薄家具
        const steps = Math.max(1, Math.ceil(vrMove.length() / 0.06));
        for (let i = 0; i < steps; i++) {
          _prevRig.copy(rig.position);
          _nextRig.copy(rig.position).addScaledVector(vrMove, 1 / steps);
          collision.sweepDoor(_prevRig, _nextRig, doorApi);
          collision.resolve(_nextRig, doorApi);
          rig.position.x = _nextRig.x;
          rig.position.z = _nextRig.z;
        }
        rig.position.y = 0;
      } else {
        rig.position.add(vrMove);
        const hw = ROOM.w / 2 - 0.5, hd = ROOM.d / 2 - 0.5;
        rig.position.x = THREE.MathUtils.clamp(rig.position.x, -hw, hw);
        rig.position.z = THREE.MathUtils.clamp(rig.position.z, -hd, hd);
      }
    }
  }

  /* ---------- 模式切换 ---------- */
  function setMode(m) {
    // 切到第一人称前，先把相机从 rig 里接管出来后的姿态对齐
    if (m === 'fp') {
      state.mode = 'fp';
      state.enabled = true;
      if (controls) controls.enabled = false;
      /* 每次进入第一人称都从「门外走廊」开始：站在走廊靠尽头处，面朝房间（-z 方向） */
      state.pos.set(0, state.eyeHeight, ROOM.d / 2 + 3.2);
      state.yaw = 0;      // yaw=0 时相机看向 -z（正对门）
      state.pitch = -0.03;
      if (collision) collision.resolve(state.pos, doorApi);
      state.pos.y = state.eyeHeight;
      canvas.style.cursor = 'grab';
      rig.position.set(0, 0, 0);
      rig.rotation.set(0, 0, 0);
    } else if (m === 'orbit') {
      state.mode = 'orbit';
      state.enabled = false;
      if (controls) controls.enabled = true;
      canvas.style.cursor = '';
      // 回到轨道视角：把相机拉回到房间外一点，看向房间中心
      rig.position.set(0, 0, 0);
      rig.rotation.set(0, 0, 0);
    } else if (m === 'vr') {
      state.mode = 'vr';
      state.enabled = false;
      if (controls) controls.enabled = false;
    }
    updateHud();
    syncModeButtons();
    return state.mode;
  }

  function setEnabled(on) { return setMode(on ? 'fp' : 'orbit'); }

  /* ---------- HUD ---------- */
  let hudEl = null;
  function updateHud() {
    if (state.mode === 'orbit') { if (hudEl) hudEl.style.display = 'none'; return; }
    if (!hudEl) {
      hudEl = document.createElement('div');
      hudEl.id = 'fp-hud';
      hudEl.style.cssText = `position:fixed;left:50%;bottom:52px;transform:translateX(-50%);
        font-family:"Microsoft YaHei",sans-serif;font-size:11.5px;color:#7a5aa0;
        background:rgba(255,255,255,.92);padding:7px 16px;border-radius:999px;
        box-shadow:0 4px 16px rgba(140,110,160,.22);z-index:40;pointer-events:none;
        display:flex;gap:16px;align-items:center;white-space:nowrap;`;
      document.body.appendChild(hudEl);
    }
    hudEl.style.display = 'flex';
    hudEl.innerHTML = state.mode === 'vr'
      ? `<span>🎮 <b>VR 模式</b></span><span>左手扳机 拿/放 · 右手扳机 传送</span><span>左摇杆 移动 · 右摇杆 转身</span><span>长按左手 X 5s 退出</span>`
      : (canWalk()
        ? `<span>🖱️ <b>按住左键</b> 环视</span><span><b>左键</b> 拿/放 · <b>右键</b> 传送</span><span><b>W A S D</b> 走</span><span><b>Q</b>/<b>E</b> 瞬转</span>`
        : `<span>🖱️ <b>按住左键</b> 环视</span><span><b>左键</b> 拿/放 · <b>右键</b> 传送</span><span><b>Q</b>/<b>E</b> 瞬转 45°</span><span><b>Tab</b> 切连续移动</span>`);
  }

  /* ---------- 模式按钮状态同步 ---------- */
  function syncModeButtons() {
    document.querySelectorAll('[data-mode-btn]').forEach((b) => {
      b.classList.toggle('active', b.dataset.modeBtn === state.mode);
    });
  }

  /* ---------- toast ---------- */
  function toast(msg) {
    const el = document.createElement('div');
    el.textContent = msg;
    el.style.cssText = `position:fixed;left:50%;top:78px;transform:translateX(-50%);
      background:rgba(60,45,75,.93);color:#fff;font-size:12px;padding:9px 18px;
      border-radius:999px;font-family:"Microsoft YaHei",sans-serif;z-index:200;
      zoom:var(--hud-zoom,1);
      box-shadow:0 6px 20px rgba(0,0,0,.2);transition:opacity .4s;`;
    document.body.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 400); }, 2400);
  }

  /* ---------- 对外 API ---------- */
  const api = {
    state, rig,
    setMode, setEnabled,
    enable: () => setMode('fp'),
    disable: () => setMode('orbit'),
    enterVR,
    /** 主动结束 VR 会话（退出路① 场景内按钮 / ② 长按左手 X 都走这里）。
        任务书"三条退出路"：①3D退出按钮 ②长按Y键5s ③系统键返回 */
    exitVR: () => {
      const s = state.vr.session;
      if (!s) { toast('当前不在 VR 会话中'); return false; }
      try { s.end(); } catch (e) { /* 会话可能已结束 */ }
      return true;
    },
    update,
    updateVR,
    toast,
    updateHud,
    canWalk,
    stopMoving: () => state.keys.clear(),   // 切换移动方式时清掉残留按键
    syncModeButtons,
    lookAtDoor,          // 供舒适度模块复用：E 键在门前开门、在别处瞬转
    teleport: (x, z, yaw) => {
      state.pos.set(x, state.eyeHeight, z);
      if (yaw !== undefined) state.yaw = yaw;
    },
  };
  window.__FP__ = api;   // 兼容别名（同一对象引用，状态统一由 window.zhaoziying.S 对外提供）
  return api;
}
