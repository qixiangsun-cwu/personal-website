/* =====================================================================
   Dream Room · VR 左右手分工（Quest 触摸控制器适配）
   ---------------------------------------------------------------------
   默认移动方式 = 传送（和桌面一致）；按右手 B 切换摇杆连续移动。

   左手（粉）                      右手（薄荷绿）
     扳机       拿 / 放               扳机       传送（对准地面）
                （空手指地面也能传送）（对准目录屏 = 选购/删除，两手都行）
     X 短按     切昼夜（对准窗户）    A          使用（开门/开抽屉/开关灯）
     X 长按 5秒 → 退出 VR              B          切换 传送/摇杆移动
     Y          使用（同 A）          摇杆左右    瞬转 45°（随时可用）
     摇杆       走路：前后 + 平移（仅切换到连续移动后）
                                      摇杆上下    持物缩放：上推放大/下推缩小（小中大三档）

   无障碍通路（任务书硬门槛 11，两条）
     · 坐姿：默认传送 + Snap 45°，全程无需站立，眼高自适应（正常情况即坐姿）
     · 注视浏览模式：长按左摇杆（按下）5 秒切换 —— 纯浏览：
       看地面点位停留 1.4 秒即移动过去；看门/灯/吉他/退出面板停留 1.4 秒
       自动触发；扳机/按键停用；再长按左摇杆 5 秒退出浏览
     正常模式下没有任何注视自动触发（防误触，进度环只出现在浏览模式）

   三条退出路（任务书硬门槛 3）
     ① 门口左侧墙面「退出 VR」3D 面板（射线点按 / 浏览模式注视）
     ② 长按左手 X 键 5 秒（带倒计时提示；X 短按仍是"切昼夜"，松开才结算互不打架）
     ③ 头显系统键返回（系统自带，代码不拦）
     退出时自动播报本次 VR 用时，并写入 S.vr.lastSeconds

   实现说明
     · 控制器由 first-person.js 在进入 VR 时创建（state.vr.controllers），
       本模块每帧轮询按钮（A/B/X/Y 不在 WebXR 标准事件里，只能轮询 gamepad）
     · 射线判定复用 interact 的统一交互层，优先级与桌面端一致
     · xr-standard 游戏手柄布局：axes[0..1]=摇杆，buttons
       [0]扳机 [1]侧握 [2]触摸板 [3]摇杆按下 [4]X/A [5]Y/B
   ===================================================================== */
import * as THREE from 'three';

const PICK_FAR = 6.0;        // 手柄射线最远判定距离
const RAY_LEN = 2.6;         // 射线长度
const RAY_R = 0.0045;        // 射线半径（4.5mm，真机可见）
const COL = {
  left:  { main: 0xff7fa8, soft: 0xffb3c8 },
  right: { main: 0x8fe0cf, soft: 0xa5e9d9 },
};

const X_EXIT_MS = 5000;      // 长按左手 X 退出所需时长
const DWELL_NEED = 1.4;      // 注视停留触发所需秒数（仅浏览模式内生效）

/* ---------------------------------------------------------------
   手柄低多边形模型：握柄 + 头部环 + 圆柱射线 + 末端光点
   挂在 targetRaySpace 上（射线即 -Z 方向），左右手靠颜色区分
   --------------------------------------------------------------- */
export function buildHandModel(handedness) {
  const c = COL[handedness === 'left' ? 'left' : 'right'];
  const g = new THREE.Group();

  const body = new THREE.MeshBasicMaterial({ color: 0xe9e3da });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.021, 0.15, 10), body);
  handle.rotation.x = Math.PI / 2;          // 圆柱轴转到 Z 方向
  handle.position.z = 0.035;
  handle.name = '__handle';
  g.add(handle);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.027, 0.0075, 8, 20),
    new THREE.MeshBasicMaterial({ color: c.main })
  );
  ring.position.z = -0.05;
  ring.name = '__ring';
  g.add(ring);

  const rayMat = new THREE.MeshBasicMaterial({
    color: c.soft, transparent: true, opacity: 0.5, depthWrite: false,
  });
  const ray = new THREE.Mesh(new THREE.CylinderGeometry(RAY_R, RAY_R, RAY_LEN, 6), rayMat);
  ray.rotation.x = -Math.PI / 2;            // +Y → -Z（指向射线方向）
  ray.position.z = -0.05 - RAY_LEN / 2;
  ray.name = '__ray';
  g.add(ray);

  const tip = new THREE.Mesh(
    new THREE.SphereGeometry(0.018, 10, 8),
    new THREE.MeshBasicMaterial({ color: c.main })
  );
  tip.position.z = -0.05 - RAY_LEN;
  tip.name = '__tip';
  g.add(tip);

  return g;
}

export function setupVRHands({ renderer, camera, fp, interact, grab, comfort, scene, S = null, door = null, toast, actions = {} }) {
  const rc = new THREE.Raycaster();
  const _origin = new THREE.Vector3();
  const _dir = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _hit = new THREE.Vector3();
  const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _fallback = new THREE.Vector3();
  const _v1 = new THREE.Vector3();
  const bound = new WeakSet();

  function handOf(ctrl) {
    const h = ctrl.userData.handedness;
    if (h === 'left' || h === 'right') return h;
    return ctrl.userData.index === 0 ? 'left' : 'right';
  }

  function rayOf(ctrl) {
    ctrl.getWorldPosition(_origin);
    /* 关键：Object3D.getWorldDirection 返回 +Z 轴，而 WebXR 手柄射线朝 -Z——
       直接用会把交互射线从手柄"背面"射出去（真机上传送/抓取/开门全失灵）。
       必须用四元数把 (0,0,-1) 变换到世界系。 */
    ctrl.getWorldQuaternion(_q);
    _dir.set(0, 0, -1).applyQuaternion(_q);
    if (_dir.lengthSq() < 1e-6) _dir.set(0, 0, -1);
    rc.ray.origin.copy(_origin);
    rc.ray.direction.copy(_dir).normalize();
    rc.near = 0;
    rc.far = PICK_FAR;
    /* Sprite 光晕的 raycast 会读 raycaster.camera 的矩阵；桌面端走 setFromCamera
       自动带上 camera，手柄射线要手动补上，否则命中灯罩光晕直接崩溃 */
    if (rc.camera !== camera) rc.camera = camera;
    return rc;
  }

  /* ---------- VR 提示牌：DOM toast 在头显里看不见，改用相机前方的 Sprite ---------- */
  let hintSprite = null, hintCanvas = null, hintTex = null, hintUntil = 0;
  function ensureHint() {
    if (hintSprite) return;
    hintCanvas = document.createElement('canvas');
    hintCanvas.width = 512;
    hintCanvas.height = 96;
    hintTex = new THREE.CanvasTexture(hintCanvas);
    hintSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: hintTex, transparent: true, depthTest: false, depthWrite: false,
    }));
    hintSprite.name = '__vrHint';
    hintSprite.scale.set(0.92, 0.17, 1);
    hintSprite.renderOrder = 999;
    hintSprite.position.set(0, -0.30, -1.05);   // 视野下方居中
    hintSprite.visible = false;
    camera.add(hintSprite);
  }
  /** 只画提示牌，不触发 DOM toast（fp.toast 的 VR 镜像走这里，避免递归） */
  function showHint(text, ms = 2200) {
    if (!camera || !camera.isObject3D) return;
    ensureHint();
    const g = hintCanvas.getContext('2d');
    g.clearRect(0, 0, 512, 96);
    g.fillStyle = 'rgba(22,26,36,0.88)';
    g.beginPath();
    if (g.roundRect) g.roundRect(6, 6, 500, 84, 18);
    else g.rect(6, 6, 500, 84);
    g.fill();
    g.fillStyle = '#ffe9c9';
    g.font = '500 38px "Noto Sans SC", "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, 50, 484);
    hintTex.needsUpdate = true;
    hintSprite.visible = true;
    hintUntil = performance.now() + ms;
  }
  function hint(text, ms) {
    showHint(text, ms);
    toast && toast(text);                     // DOM 也照常（桌面调试 / 窗口模式可见）
  }

  /** 左手：拿 / 放 */
  function onGrab(ray) {
    if (grab.isHolding()) {
      // 持物时射线仍可命中目录（白名单）→ 点到目录按钮 = 换家具/删除，不放下
      const catalogHit = interact.triggerRay(ray, ray.ray.origin);
      if (catalogHit) return;
      // 有东西在手上 → 这一次扳机是"放下"
      let target = null;
      if (ray.ray.intersectPlane(_plane, _hit)) target = _hit.clone();
      else {
        // 没指到地面（比如指天花板）：落在身前 1.2m 的地面
        target = _fallback.copy(ray.ray.origin).addScaledVector(ray.ray.direction, 1.2);
        target.y = 0;
      }
      grab.dropAtWorld(target);
      return;
    }
    const item = interact.triggerRay(ray, ray.ray.origin);
    if (item) return;
    /* 兜底传送：空手 + 没命中任何交互物 + 射线打得着地面 → 直接传送。
       有的设备/模拟器会把两只手柄的 handedness 都报成同一只手，
       严格按左右分工会让传送彻底失灵——两手都能传送最稳。 */
    if (ray.ray.intersectPlane(_plane, _hit)) {
      if (comfort.vrCanTeleport && !comfort.vrCanTeleport(_hit.x, _hit.z)) {
        hint(comfort.vrTeleportDeny ? comfort.vrTeleportDeny(_hit.x, _hit.z) : '这里不能传送');
        return;
      }
      comfort.vrTeleport(_hit.x, _hit.z);
      return;
    }
    hint('对准家具再按扳机 · 或指向地面传送');
  }

  /** 右手：传送（对准目录屏时 = 选购/删除，两手都能操作目录） */
  function onTeleport(ray) {
    /* 目录按钮（分类/删除/底板）优先：射到目录 = 用户想操作面板，不传送 */
    const best = interact.itemFromRay(ray);
    if (best && best.item.name.startsWith('catalog')) {
      const from = ray.ray.origin;
      if (from.distanceTo(best.hit.point) <= best.item.maxDist) {
        best.item.activate(best.hit);
        return;
      }
      hint(best.item.farHint || '走近目录再操作');
      return;
    }
    if (!ray.ray.intersectPlane(_plane, _hit)) {
      hint('手柄朝下 · 对着地面再按扳机');
      return;
    }
    if (comfort.vrCanTeleport && !comfort.vrCanTeleport(_hit.x, _hit.z)) {
      // 先告诉用户为什么不行（门关着 / 没地板 / 被家具挡）
      hint(comfort.vrTeleportDeny ? comfort.vrTeleportDeny(_hit.x, _hit.z) : '这里不能传送');
      return;
    }
    comfort.vrTeleport(_hit.x, _hit.z);
  }

  /* ---------- 注视浏览模式（无障碍"注视"通路的纯浏览形态） ----------
     长按左摇杆（按下）5 秒切换。开启后：
       · 扳机与 X/A/B/Y 短按停用
       · 视线看向地面点位，停留 1.4 秒即自动移动过去（走 vrCanTeleport 校验）
       · 看门/灯/吉他/退出面板停留 1.4 秒自动触发（注视只属于本模式）
       · 摇杆瞬转 45° 仍可用，退出浏览后再长按左摇杆 5 秒即可
     摇杆按下平时无任何副作用，做 5 秒长按键不会与任何功能冲突。 */
  let browseMode = false;
  let __lastSession = null;
  const BROWSE_MS = 5000;                     // 长按左摇杆切换浏览模式所需时长

  function updateStickBrowse(ctrl, now) {
    const gp = ctrl.userData.gamepad;
    if (!gp || !gp.buttons || !gp.buttons[3]) return;
    const stick = !!(gp.buttons[3].pressed);
    const ud = ctrl.userData;
    if (stick && !ud.__stkPrev) { ud.__stkAt = now; ud.__stkDone = false; }
    if (!stick) {
      if (ud.__stkAt && !ud.__stkDone && (now - ud.__stkAt) < BROWSE_MS && !browseMode) {
        // 短按摇杆（<5s）无副作用，静默
      }
      ud.__stkAt = 0; ud.__stkPrev = false;
      return;
    }
    ud.__stkPrev = true;
    if (!ud.__stkAt || ud.__stkDone) return;
    const p = (now - ud.__stkAt) / BROWSE_MS;
    if (p >= 1) {
      ud.__stkDone = true;
      ud.__stkAt = 0;
      browseMode = !browseMode;
      if (browseMode) hint('注视浏览模式：看向地面点位停留 1.4 秒即移动 · 扳机停用', 4200);
      else hint('已退出浏览 · 回到坐姿操作模式', 2600);
      browseHide();
      return;
    }
    if (now - (ud.__stkHintAt || 0) > 150) {
      ud.__stkHintAt = now;
      showHint(`松开取消 · 还剩 ${(Math.ceil((1 - p) * BROWSE_MS / 100) / 10).toFixed(1)} 秒${browseMode ? '退出浏览' : '进浏览'}`, 400);
    }
  }

  /* ===============================================================
     持物缩放：右手摇杆上下推切尺寸档（小 0.70× / 中 1.00× / 大 1.40×）
     · 只在拿着家具、且非浏览模式时生效；空手推摇杆无任何副作用
     · 右手摇杆左右仍是瞬转 45°（comfort.js 只读 axes 的 x），两者不抢轴
     · 边沿触发：推到顶切一档后必须回中，再推才切下一档（按住不连跳）
     · 上推（ay<0）= 放大，下推（ay>0）= 缩小；到顶/到底由 grab.setStep 提示
     =============================================================== */
  const SCALE_AXIS_DEAD = 0.30;      // 回中阈值：|ay| 小于它算松开摇杆，重新武装
  const SCALE_AXIS_FIRE = 0.70;      // 触发阈值：推过它才切档
  function updateStickScale(ctrl) {
    if (!ctrl) return;
    const ud = ctrl.userData;
    if (!grab || !grab.isHolding() || browseMode) { ud.__scaleArmed = true; return; }
    const gp = ud.gamepad;
    if (!gp || !gp.axes || gp.axes.length < 2) return;
    const ay = gp.axes[gp.axes.length - 1] ?? 0;   // xr-standard：最后两个轴是摇杆
    if (Math.abs(ay) < SCALE_AXIS_DEAD) { ud.__scaleArmed = true; return; }
    if (!ud.__scaleArmed || Math.abs(ay) < SCALE_AXIS_FIRE) return;
    ud.__scaleArmed = false;
    const cur = (S && S.grab) ? S.grab.scaleStep : 1;
    const next = ay < 0 ? cur + 1 : cur - 1;       // 上推放大 / 下推缩小
    grab.setStep(next);
  }

  /* 注视浏览：视线（头显朝向）与地面交点 = 目标点位 */
  const browseRC = new THREE.Raycaster();
  const BROWSE_CENTER = new THREE.Vector2(0, 0);
  const BROWSE_CYAN = 0x6cc3e8;
  const _bPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _bHit = new THREE.Vector3();
  let bTarget = null, bT = 0;

  function browseHide() {
    bTarget = null; bT = 0;
    gazeHide();
    if (comfort && comfort.vrRingHide) comfort.vrRingHide();
  }

  function updateBrowseGaze(dt) {
    browseRC.setFromCamera(BROWSE_CENTER, camera);
    const hit = browseRC.ray.intersectPlane(_bPlane, _bHit);
    if (!hit) { browseHide(); return; }
    const can = comfort.vrCanTeleport && comfort.vrCanTeleport(_bHit.x, _bHit.z);
    if (!can) {
      // 到不了的点位：黄圈提示，不计时
      bTarget = null; bT = 0;
      if (comfort.vrRingShow) comfort.vrRingShow(_bHit, YELLOW, false);
      gazeHide();
      return;
    }
    if (!bTarget || bTarget.distanceToSquared(_bHit) > 0.09) { bTarget = _bHit.clone(); bT = 0; }
    bT += dt;
    if (comfort.vrRingShow) comfort.vrRingShow(bTarget, BROWSE_CYAN, true);
    gazeShow(bT / DWELL_NEED, '移动');
    if (bT >= DWELL_NEED) {
      const x = bTarget.x, z = bTarget.z;
      browseHide();
      comfort.vrTeleport(x, z);
      hint('已移动到注视点位', 1400);
    }
  }

  function bind(ctrl) {
    if (bound.has(ctrl)) return;
    bound.add(ctrl);
    ctrl.addEventListener('selectstart', () => {
      /* 注视浏览模式：纯浏览，扳机停用（摇杆瞬转仍可用） */
      if (browseMode) { hint('注视浏览中 · 扳机已停用 · 长按左摇杆 5 秒退出浏览', 2000); return; }
      const ray = rayOf(ctrl);
      if (handOf(ctrl) === 'left') onGrab(ray);
      else onTeleport(ray);
    });
  }

  /* ---------- 按钮：xr-standard 布局，边沿触发（按下的那一帧）---------- */
  function pollButtons(ctrl) {
    const gp = ctrl.userData.gamepad;
    if (!gp || !gp.buttons) return;
    const cur = gp.buttons.map((b) => !!(b && b.pressed));
    const prev = ctrl.userData.__prevBtns;
    ctrl.userData.__prevBtns = cur;
    if (!prev) return;                        // 第一次读到按钮，只记录不触发
    if (browseMode) return;                   // 注视浏览：X/A/B/Y 短按全部停用（长按退出照常）
    const fired = (i) => cur[i] && !prev[i];
    const hand = handOf(ctrl);
    if (hand === 'left') {
      /* 左手 Y：短按 = 使用（同 A） */
      if (fired(5)) useItem(ctrl);
      /* 左手 X：短按 = 切昼夜（对准窗户）——挪到 updateXExit 的"松开"结算，
         避免长按退出前先误发一次切昼夜 */
    } else {
      if (fired(4)) useItem(ctrl);                                        // A：使用
      if (fired(5) && actions.toggleLocomotion) actions.toggleLocomotion(); // B：移动方式
    }
  }

  /** A/Y 使用键：优先走手柄射线（查 uses / 激活门），手柄射线不可用再退桌面悬停 */
  function useItem(ctrl) {
    if (grab && grab.triggerUseRay) { grab.triggerUseRay(rayOf(ctrl)); return; }
    if (actions.useItem) actions.useItem();
  }

  /** X 是否瞄准窗户：射线命中的第一个实体在窗组（玻璃/窗框/窗帘）里 → 算。
      与桌面端"点窗户玻璃切昼夜"同一套语义，也让"切昼夜"有明确的物理锚点。 */
  function aimingWindow(ctrl) {
    const ray = rayOf(ctrl);
    const far0 = rc.far;
    rc.far = 30;                              // 窗在左墙，房间内 6m 常常够，放宽到 30m 兜底
    const hits = rc.intersectObject(scene, true);
    rc.far = far0;
    if (!hits.length) return false;
    let o = hits[0].object;
    while (o) {
      if (o.name === 'windowGroup' || o.name === 'windowGlass') return true;
      o = o.parent;
    }
    return false;                             // 打在天空/墙/家具上都不算
  }

  /* ---------- 射线 / 手环颜色随左右手切换（handedness 可能晚几帧才到）---------- */
  function repaint(ctrl) {
    const c = COL[handOf(ctrl) === 'left' ? 'left' : 'right'];
    const ring = ctrl.getObjectByName('__ring');
    const ray = ctrl.getObjectByName('__ray');
    const tip = ctrl.getObjectByName('__tip');
    if (ring && ring.material.color.getHex() !== c.main) ring.material.color.setHex(c.main);
    if (ray && ray.material.color.getHex() !== c.soft) ray.material.color.setHex(c.soft);
    if (tip && tip.material.color.getHex() !== c.main) tip.material.color.setHex(c.main);
  }

  /* ---------- VR 光圈：右手绿/黄，左手粉 ----------
     右手射线与地面交点：绿圈 = 可传送；黄圈 = 有落点但到不了（没地板/被挡/门关着）
     左手射线与地面交点：粉圈 = 搬家具时的放置落点预览 */
  const _tpPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _tpHit = new THREE.Vector3();
  const _tpHitL = new THREE.Vector3();
  const YELLOW = 0xe6c34a, GREEN = 0x7cc48c, PINK = 0xff7fa8;
  function updateTpAim() {
    if (!comfort || !comfort.vrRingShow) return;
    const ctrls = fp.state.vr.controllers;
    const R = ctrls.find((c) => handOf(c) === 'right');
    const L = ctrls.find((c) => handOf(c) === 'left');

    /* 右手：传送光圈（绿/黄） */
    if (R) {
      const ray = rayOf(R);
      const p = ray.ray.intersectPlane(_tpPlane, _tpHit);
      if (p) {
        if (comfort.vrCanTeleport(p.x, p.z)) comfort.vrRingShow(p, GREEN, true);
        else comfort.vrRingShow(p, YELLOW, false);
      } else comfort.vrRingHide();
    } else comfort.vrRingHide();

    /* 左手：粉圈（拿东西时即放置预览；空手时帮助对准目录/家具） */
    if (L) {
      const ray = rayOf(L);
      const p2 = ray.ray.intersectPlane(_tpPlane, _tpHitL);
      if (p2) comfort.vrRing2Show(p2); else comfort.vrRing2Hide();
    } else comfort.vrRing2Hide();
  }

  /* ---------- VR 开局引导：第一次进入 VR 时按顺序播一遍操作提示 ---------- */
  let introDone = false;
  function runIntro() {
    const seq = [
      ['右手扳机 = 传送 · 绿圈能传 黄圈不可达', 3600],
      ['右手 A = 开门/开关灯 · B = 切换摇杆移动', 3600],
      ['左手扳机 = 搬家具 · 左摇杆推 = 走路（B 切换后）· 右摇杆左右 = 瞬转', 3600],
      ['对准窗户按 X = 切昼夜 · 点目录屏/显示器可选购玩扫雷', 4200],
      ['长按左摇杆 5 秒 = 注视浏览（看地面点位停留即移动）', 4200],
      ['退出 VR：门口粉面板点按 · 或长按左手 X 5 秒', 4200],
    ];
    let t = 300;
    for (const [text, ms] of seq) {
      setTimeout(() => { if (fp.state.vr.active) showHint(text, ms); }, t);
      t += ms + 350;
    }
  }

  /* ===============================================================
     退出路①：门口墙面「退出 VR」3D 面板
     沉浸模式下 DOM 看不见（任务书第九节），退出入口必须是场景里的
     3D 物件。位置在门洞左侧墙上（目录屏在右侧，互不遮挡）。
     =============================================================== */
  let exitPanel = null;
  function exitSession(reason) {
    if (!fp.exitVR || !fp.state.vr.session) { toast('当前不在 VR 会话中'); return; }
    showHint('正在退出 VR …', 1600);
    toast(`退出 VR（${reason}）`);
    fp.exitVR();
  }
  function buildExitPanel() {
    if (exitPanel || !scene || !interact) return;
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 128;
    const g = cv.getContext('2d');
    g.fillStyle = 'rgba(52,38,64,0.94)';
    g.beginPath();
    if (g.roundRect) g.roundRect(4, 4, 248, 120, 16); else g.rect(4, 4, 248, 120);
    g.fill();
    g.strokeStyle = '#ff8fae'; g.lineWidth = 3;
    g.beginPath();
    if (g.roundRect) g.roundRect(4, 4, 248, 120, 16); else g.rect(4, 4, 248, 120);
    g.stroke();
    // 电源图标：圆弧 + 竖线
    g.strokeStyle = '#ff8fae'; g.lineWidth = 5;
    g.beginPath(); g.arc(46, 52, 15, 0.65, Math.PI * 2 - 0.65); g.stroke();
    g.beginPath(); g.moveTo(46, 30); g.lineTo(46, 50); g.stroke();
    g.fillStyle = '#ffe9c9';
    g.font = '700 34px "Noto Sans SC", "Microsoft YaHei", sans-serif';
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText('退出 VR', 72, 52);
    g.fillStyle = '#c9b6d4';
    g.font = '400 17px "Noto Sans SC", "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.fillText('长按左手 X 键 5 秒也可退出', 128, 100);
    const tex = new THREE.CanvasTexture(cv);
    exitPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.31),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
    );
    exitPanel.name = '__vrExitPanel';
    /* 门铰链在门洞左端（z = 门墙内侧），面板贴在左侧墙面、朝房间内 */
    const hx = door && door.hinge ? door.hinge.position.x : -0.45;
    const hz = door && door.hinge ? door.hinge.position.z : 3.845;
    exitPanel.position.set(hx - 1.45, 1.42, hz - 0.04);
    exitPanel.rotation.y = Math.PI;
    scene.add(exitPanel);
    interact.register({
      name: 'exit:panel',
      objects: [exitPanel],
      label: () => '退出 VR（结束本次会话）',
      activate: () => exitSession('面板点按'),
      maxDist: 6,
      farHint: '走近一点再退出',
      enabled: () => fp.state.mode === 'vr',
    });
  }

  /* ===============================================================
     退出路②：长按左手 X 键 5 秒
     X 是复用键：短按松开 = 切昼夜（对准窗户，同桌面端点窗玻璃），
     长按 = 退出。实现上"切昼夜"挪到松开瞬间结算：松开时按住时长
     < 5 秒才触发，这样长按退出不会先误发一次切昼夜。
     =============================================================== */
  function updateXExit(ctrl, now) {
    const gp = ctrl.userData.gamepad;
    if (!gp || !gp.buttons || !gp.buttons[4]) return;
    const x = !!(gp.buttons[4].pressed);
    const ud = ctrl.userData;
    if (x && !ud.__xPrev) { ud.__xAt = now; ud.__xUsed = false; }
    if (!x) {
      // 松开：按住时长不足 5 秒且没触发过退出 → 算"短按 = 切昼夜"
      if (ud.__xAt && !ud.__xUsed && (now - ud.__xAt) < X_EXIT_MS) {
        if (aimingWindow(ctrl)) { actions.toggleDayNight && actions.toggleDayNight(); }
        else hint('对准窗户再按 X 切昼夜');
      }
      ud.__xAt = 0; ud.__xPrev = false;
      return;
    }
    ud.__xPrev = true;
    if (!ud.__xAt) return;
    const p = (now - ud.__xAt) / X_EXIT_MS;
    if (p >= 1) {
      ud.__xUsed = true;
      ud.__xAt = 0;
      exitSession('长按 X 5 秒');
      return;
    }
    if (now - (ud.__xHintAt || 0) > 150) {
      ud.__xHintAt = now;
      showHint(`松开取消 · 还剩 ${(Math.ceil((1 - p) * X_EXIT_MS / 100) / 10).toFixed(1)} 秒退出`, 400);
    }
  }

  /* ===============================================================
     注视停留（无障碍通路）：视线中心对准目标停留 1.4 秒自动触发
     ★ 只在"注视浏览模式"内生效（用户要求：正常模式无任何注视自动触发，
       进度环也只在浏览模式出现）。只放行"低风险"交互：
       门 / 灯 / 吉他 / 退出面板 / 抽屉；
       家具抓取、目录、扫雷、窗边昼夜不参与（防误触）。
     =============================================================== */
  const gazeRC = new THREE.Raycaster();
  const GAZE_CENTER = new THREE.Vector2(0, 0);
  let dwItem = null, dwT = 0, dwCoolUntil = 0;
  let gazeSprite = null, gazeCanvas = null, gazeTex = null;
  function ensureGazeSprite() {
    if (gazeSprite || !camera || !camera.isObject3D) return;
    gazeCanvas = document.createElement('canvas');
    gazeCanvas.width = 160; gazeCanvas.height = 160;
    gazeTex = new THREE.CanvasTexture(gazeCanvas);
    gazeSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: gazeTex, transparent: true, depthTest: false, depthWrite: false,
    }));
    gazeSprite.scale.set(0.05, 0.05, 1);
    gazeSprite.renderOrder = 998;
    gazeSprite.position.set(0, -0.05, -0.5);
    gazeSprite.visible = false;
    camera.add(gazeSprite);
  }
  function gazeShow(k, label) {
    ensureGazeSprite();
    if (!gazeSprite) return;
    const g = gazeCanvas.getContext('2d');
    g.clearRect(0, 0, 160, 160);
    g.lineWidth = 10;
    g.strokeStyle = 'rgba(255,255,255,0.28)';
    g.beginPath(); g.arc(80, 80, 58, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#ffd27f';
    g.lineCap = 'round';
    g.beginPath();
    g.arc(80, 80, 58, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, k));
    g.stroke();
    if (label) {
      g.fillStyle = '#fff';
      g.font = '600 22px "Noto Sans SC", "Microsoft YaHei", sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(label.slice(0, 6), 80, 80, 120);
    }
    gazeTex.needsUpdate = true;
    gazeSprite.visible = true;
  }
  function gazeHide() { if (gazeSprite) gazeSprite.visible = false; }
  function dwellAllowed(name) {
    if (!name) return false;
    if (name.startsWith('furn:')) return false;
    if (name.startsWith('catalog')) return false;
    if (name.startsWith('minigame')) return false;
    if (name === 'window') return false;    // 看窗外≠想切昼夜，防误触
    return true;
  }
  function updateGaze(dt, now) {
    /* 注视只在浏览模式生效：正常模式一律隐藏进度环、不自动触发 */
    if (!browseMode) { dwItem = null; dwT = 0; gazeHide(); return; }
    if (!grab || grab.isHolding() || now < dwCoolUntil) { dwItem = null; dwT = 0; gazeHide(); return; }
    gazeRC.setFromCamera(GAZE_CENTER, camera);
    gazeRC.far = 4.6;
    const best = interact.itemFromRay(gazeRC);
    const camPos = camera.getWorldPosition(_v1);
    const ok = best && dwellAllowed(best.item.name)
      && camPos.distanceTo(best.hit.point) <= best.item.maxDist;
    if (!ok) { dwItem = null; dwT = 0; gazeHide(); return; }
    if (dwItem !== best.item) { dwItem = best.item; dwT = 0; }
    dwT += dt;
    gazeShow(dwT / DWELL_NEED, best.item.label().split('（')[0]);
    if (dwT >= DWELL_NEED) {
      const it = best.item;
      const lbl = it.label().split('（')[0];
      dwItem = null; dwT = 0;
      dwCoolUntil = now + 1500;
      gazeHide();
      it.activate(best.hit);
      hint(`注视完成 · ${lbl}`);
    }
  }

  function update(dt) {
    if (!fp || !fp.state.vr.active) return;
    const now = performance.now();
    const dtSec = Math.min(0.1, (Number.isFinite(dt) && dt > 0 ? dt : 1 / 72));
    if (!introDone) { introDone = true; runIntro(); buildExitPanel(); }
    if (exitPanel) exitPanel.visible = (fp.state.mode === 'vr');

    /* 换了新会话：浏览模式回到默认关 */
    if (fp.state.vr.session !== __lastSession) {
      __lastSession = fp.state.vr.session;
      if (browseMode) { browseMode = false; browseHide(); }
    }

    let leftCtrl = null, rightCtrl = null;
    for (const c of fp.state.vr.controllers) {
      bind(c);
      pollButtons(c);
      repaint(c);
      const h = handOf(c);
      if (h === 'left') leftCtrl = c; else rightCtrl = c;
    }

    /* 退出路②：长按左手 X 5 秒（浏览模式下也保持可用） */
    if (leftCtrl && leftCtrl.userData.gamepad) updateXExit(leftCtrl, now);

    /* 持物缩放：右手摇杆上下推切尺寸档（空手/浏览模式下自动空闲） */
    if (rightCtrl) updateStickScale(rightCtrl);

    /* 长按左摇杆 5 秒 = 切换注视浏览模式（双向：浏览中长按切回坐姿操作） */
    if (leftCtrl && leftCtrl.userData.gamepad) updateStickBrowse(leftCtrl, now);

    /* 注视停留：只属于注视浏览模式（正常模式无注视自动触发、无进度环） */
    updateGaze(dtSec, now);
    if (browseMode) updateBrowseGaze(dtSec);

    /* 持物手柄喂给 grab：物件沿左手射线举、落点瞄准也用它的射线 */
    if (grab && grab.setVrHold) grab.setVrHold(leftCtrl);
    /* 浏览模式：手柄光圈让位给视线点位圈 */
    if (browseMode) { comfort.vrRingHide(); comfort.vrRing2Hide(); }
    else updateTpAim();
    if (hintSprite && hintSprite.visible && performance.now() > hintUntil) {
      hintSprite.visible = false;
    }
  }

  return { update, showHint };
}
