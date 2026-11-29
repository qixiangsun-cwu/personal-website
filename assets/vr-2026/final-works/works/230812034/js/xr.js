/* =====================================================
   WebXR 交互（PICO Neo3 / Quest 等一体机通用）
   -----------------------------------------------------
   一次进入 VR 里有三件事必须成立：能看到准星、能走动、能选中展品。
   本文件按"层层兜底"的方式实现，任何一层失效都不会卡死：

   1) 手柄：程序化生成，不依赖 CDN 手柄配置包（旧版在头显里必然报错）
   2) 瞄准：以视线中心为主，手柄射线作补充（头显相机姿态一定正确，
      所以准星一定可用）
   3) 移动：左摇杆前后左右平移，右摇杆连续转身（绕头部旋转），
      另可指地面传送
   4) 选中：判定顺序为「画面里已高亮的那件 → 视线 → 手柄射线 → 地面」，
      扳机同时走 selectstart 事件与 gamepad 逐帧轮询两条通道
   5) 不额外提供退出按钮，退出用头显/浏览器的系统返回键
   ===================================================== */
import * as THREE from '../vendor/three.module.js';

const UP = new THREE.Vector3(0, 1, 0);
const CYAN = 0x8fd6ff;
const AMBER = 0xffc98a;
const RED = 0xff8f7d;

/* ---------------- 画布工具 ---------------- */
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/** 一块贴在眼前的透明画布平面 */
function canvasMesh(w, h, cw, ch) {
  const cv = document.createElement('canvas');
  cv.width = cw;
  cv.height = ch;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true,
    depthTest: false, depthWrite: false, toneMapped: false
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.renderOrder = 9000;
  mesh.userData.cv = cv;
  mesh.userData.ctx = cv.getContext('2d');
  mesh.userData.tex = tex;
  return mesh;
}

export function setupXR({
  renderer, scene, rig, camera,
  getSelectables = () => [],
  getFloorTargets = () => [],
  getWalkBox = () => null,
  getFloorY = () => 0,
  getOverlay = () => null,
  onSelect = () => {},
  onBackground = () => {},
  maxTeleport = 11,
  maxSelect = 40,
  debug = false
}) {
  renderer.xr.enabled = true;
  try { renderer.xr.setReferenceSpaceType('local-floor'); } catch (e) { /* 老设备忽略 */ }

  /* ================= 世界坐标层：落点环 ================= */
  const worldUI = new THREE.Group();
  worldUI.name = 'XRWorldUI';
  scene.add(worldUI);

  const marker = new THREE.Group();
  marker.name = 'TeleportMarker';
  marker.visible = false;
  worldUI.add(marker);

  const flatMat = (color, opacity) => new THREE.MeshBasicMaterial({
    color, transparent: true, opacity,
    side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false
  });

  const mDisc = new THREE.Mesh(new THREE.CircleGeometry(0.30, 44), flatMat(CYAN, 0.16));
  mDisc.rotation.x = -Math.PI / 2;
  mDisc.renderOrder = 996;
  marker.add(mDisc);

  const mRing = new THREE.Mesh(new THREE.RingGeometry(0.29, 0.35, 64), flatMat(CYAN, 0.95));
  mRing.rotation.x = -Math.PI / 2;
  mRing.renderOrder = 997;
  marker.add(mRing);

  const mRingIn = new THREE.Mesh(new THREE.RingGeometry(0.10, 0.13, 40), flatMat(CYAN, 0.7));
  mRingIn.rotation.x = -Math.PI / 2;
  mRingIn.position.y = 0.002;
  mRingIn.renderOrder = 997;
  marker.add(mRingIn);

  // 竖直光柱：远处也能一眼看到落点
  const beamGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.48, 10, 1, true);
  beamGeo.translate(0, 0.24, 0);
  const mBeam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({
    color: CYAN, transparent: true, opacity: 0.22,
    depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, toneMapped: false
  }));
  mBeam.renderOrder = 996;
  marker.add(mBeam);

  function paintMarker(ok) {
    const c = ok ? CYAN : RED;
    mDisc.material.color.setHex(c);
    mRing.material.color.setHex(c);
    mRingIn.material.color.setHex(c);
    mBeam.material.color.setHex(c);
  }

  /* ================= 跟随头部的层：准星 / 提示 ================= */
  const headUI = new THREE.Group();
  headUI.name = 'XRHeadUI';
  camera.add(headUI);

  // 视线准星：无论手柄是否被跟踪，它都指出"正前方是什么"
  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.006, 0.0095, 28),
    new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.5,
      depthTest: false, depthWrite: false, toneMapped: false
    })
  );
  reticle.position.set(0, 0, -1);
  reticle.renderOrder = 8000;
  headUI.add(reticle);

  /* ---- 首次进入的提示卡 ---- */
  const hint = canvasMesh(0.92, 0.28, 1024, 312);
  hint.position.set(0, 0.20, -1.5);
  hint.visible = false;
  headUI.add(hint);

  function drawHint() {
    const cv = hint.userData.cv, ctx = hint.userData.ctx, W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    roundRect(ctx, 6, 6, W - 12, H - 12, 20);
    ctx.fillStyle = 'rgba(8,11,17,0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(143,214,255,0.4)';
    ctx.lineWidth = 3;
    ctx.stroke();

    const rows = [
      ['扳机', '展品发亮时按 = 看档案'],
      ['摇杆', '左：前后左右　　右：转身']
    ];
    ctx.textBaseline = 'middle';
    let y = 96;
    for (const [k, v] of rows) {
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(143,214,255,0.95)';
      ctx.font = '300 34px "Microsoft YaHei","PingFang SC",sans-serif';
      ctx.fillText(k, 56, y);
      ctx.fillStyle = 'rgba(240,245,252,0.9)';
      ctx.font = '300 32px "Microsoft YaHei","PingFang SC",sans-serif';
      ctx.fillText(v, 196, y);
      y += 96;
    }
    hint.userData.tex.needsUpdate = true;
  }
  drawHint();
  let hintLife = 0;

  function showHint(sec = 14) {
    hintLife = sec;
    hint.visible = true;
    hint.material.opacity = 1;
  }
  function hideHint() {
    if (hintLife > 0.5) hintLife = 0.5;
  }

  /* ---- 头显内提示条 ---- */
  const tip = canvasMesh(0.78, 0.14, 1024, 184);
  tip.position.set(0, -0.14, -1.15);
  tip.visible = false;
  headUI.add(tip);
  let tipLife = 0;

  function toast(text) {
    const cv = tip.userData.cv, ctx = tip.userData.ctx, W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    roundRect(ctx, 4, 4, W - 8, H - 8, 40);
    ctx.fillStyle = 'rgba(8,11,17,0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(143,214,255,0.45)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = 'rgba(240,245,252,0.94)';
    ctx.font = '300 54px "Microsoft YaHei","PingFang SC",sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, W / 2, H / 2 + 4);
    tip.userData.tex.needsUpdate = true;
    tip.visible = true;
    tip.material.opacity = 1;
    tipLife = 2.0;
  }

  /* ---- 调试行（?xrdebug） ---- */
  const dbg = debug ? canvasMesh(0.86, 0.10, 1024, 120) : null;
  if (dbg) {
    dbg.position.set(0, 0.36, -1.2);
    headUI.add(dbg);
  }

  /* ---- 传送淡入 ---- */
  const fade = new THREE.Mesh(
    new THREE.PlaneGeometry(2.0, 1.6),
    new THREE.MeshBasicMaterial({
      color: 0x05070b, transparent: true, opacity: 0,
      depthTest: false, depthWrite: false
    })
  );
  fade.position.z = -0.5;
  fade.renderOrder = 9999;
  fade.visible = false;
  camera.add(fade);
  let fadeTarget = 0;

  /* ================= 手柄 ================= */
  const controllers = [];
  const V1 = new THREE.Vector3();
  const V2 = new THREE.Vector3();
  const V3 = new THREE.Vector3();
  const G1 = new THREE.Vector3();
  const G2 = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();

  function buildControllerModel() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.021, 0.07, 4, 10),
      new THREE.MeshStandardMaterial({ color: 0x1b2333, roughness: 0.45, metalness: 0.35 })
    );
    body.rotation.x = Math.PI / 2.4;
    body.position.set(0, -0.006, 0.028);
    g.add(body);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.018, 0.0045, 8, 18),
      new THREE.MeshBasicMaterial({ color: CYAN, toneMapped: false })
    );
    ring.position.set(0, 0.012, -0.035);
    ring.rotation.y = Math.PI / 2;
    g.add(ring);
    return g;
  }

  for (let i = 0; i < 2; i++) {
    const ctrl = renderer.xr.getController(i);
    ctrl.userData.index = i;
    ctrl.userData.lastFire = 0;
    ctrl.add(buildControllerModel());

    // 射线：从手柄前端向 -Z 的细圆柱（1px 线条在头显里几乎看不见）
    const rayGeo = new THREE.CylinderGeometry(0.0055, 0.0032, 1, 8, 1, true);
    rayGeo.translate(0, -0.5, 0);
    rayGeo.rotateX(Math.PI / 2);
    const rayMesh = new THREE.Mesh(rayGeo, new THREE.MeshBasicMaterial({
      color: CYAN, transparent: true, opacity: 0.7,
      depthWrite: false, toneMapped: false
    }));
    rayMesh.renderOrder = 500;
    ctrl.add(rayMesh);
    ctrl.userData.ray = rayMesh;

    const tipDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.011, 10, 8),
      new THREE.MeshBasicMaterial({ color: CYAN, toneMapped: false })
    );
    ctrl.add(tipDot);

    rig.add(ctrl);
    controllers.push(ctrl);

    ctrl.addEventListener('connected', (e) => {
      const src = e.data;
      ctrl.userData.handedness = src && src.handedness;
      ctrl.userData.src = src;
      ctrl.userData.trig = false;
      console.info('[XR] 手柄 %d 已连接：handedness=%s，gamepad=%s',
        i, src && src.handedness, src && src.gamepad && src.gamepad.id);
    });
    ctrl.addEventListener('disconnected', () => {
      ctrl.userData.src = null;
      console.info('[XR] 手柄 %d 断开', i);
    });

    // 扳机；侧握键不再绑定，避免握把被无意压下时吞掉一次扳机
    ctrl.addEventListener('selectstart', () => fire(ctrl));
  }

  // 全局去抖：多个事件通道（controller 事件 / session 事件 / gamepad 轮询）
  // 可能同时到达，按时间窗合并成一次动作。
  let lastFire = 0;
  function fire(ctrl) {
    const now = performance.now();
    if (now - lastFire < 160) return;
    lastFire = now;
    // 事件来自哪只手就用哪只；拿不到时退到正在被追踪的那只
    const c = (ctrl && ctrl.isObject3D && ctrl.visible)
      ? ctrl
      : (controllers.find(c2 => c2.visible) || controllers[0]);
    if (!c) return;
    onTrigger(c);
  }

  /**
   * 扳机的第二条通道：逐帧读 gamepad 的按钮 0。
   * 有的机型 selectstart 会晚一两帧甚至丢事件，只靠事件会感觉"时灵时不灵"。
   */
  function pollTrigger() {
    for (const c of controllers) {
      const src = c.userData.src;
      const gp = src && src.gamepad;
      const b = gp && gp.buttons && gp.buttons[0];
      const pressed = !!(b && (b.pressed || b.value > 0.5));
      const rising = pressed && !c.userData.trig;
      // 先记状态再触发：万一 onTrigger 里出了异常，也不会因为状态没更新
      // 而在下一帧重复触发、把每一帧都堵死
      c.userData.trig = pressed;
      if (rising) fire(c);
    }
  }

  /* ================= 射线检测 ================= */
  function ctrlRay(ctrl, origin, dir) {
    ctrl.getWorldPosition(origin);
    ctrl.getWorldDirection(dir);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
    dir.normalize();
  }

  function gazeRay(origin, dir) {
    camera.getWorldPosition(origin);
    camera.getWorldDirection(dir);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
    dir.normalize();
  }

  function insideWalk(p) {
    const wb = getWalkBox();
    if (!wb) return true;
    return p.x > wb.min.x - 1.2 && p.x < wb.max.x + 1.2 &&
      p.z > wb.min.z - 1.2 && p.z < wb.max.z + 1.2;
  }

  /** 地面落点：先打地板网格，打不到就用 y = 地面高度的水平面兜底 */
  function pickFloorRay(origin, dir) {
    raycaster.set(origin, dir);
    raycaster.far = 30;

    let point = null;
    let dist = 0;

    const floors = getFloorTargets();
    if (floors.length) {
      const hits = raycaster.intersectObjects(floors, false);
      if (hits.length) {
        point = hits[0].point.clone();
        dist = hits[0].distance;
      }
    }

    if (!point) {
      const plane = new THREE.Plane(UP, -getFloorY());
      const p = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(plane, p)) {
        const d = p.distanceTo(origin);
        if (dir.y < -0.05 && d < 30) { point = p; dist = d; }
      }
    }

    if (!point) return null;
    return { point, distance: dist, ok: dist <= maxTeleport && insideWalk(point) };
  }

  function pickFloor(ctrl) {
    ctrlRay(ctrl, V1, V2);
    return pickFloorRay(V1, V2);
  }

  function pickFloorGaze() {
    gazeRay(G1, G2);
    return pickFloorRay(G1, G2);
  }

  /** 展品：先精确求交，再用包围球做容差（不要求把准星压在器物上） */
  function pickExhibitRay(origin, dir) {
    raycaster.set(origin, dir);
    raycaster.far = maxSelect;

    const hits = raycaster.intersectObjects(getSelectables(), true);
    if (hits.length) {
      let o = hits[0].object;
      while (o && o.userData.exhibitIndex === undefined) o = o.parent;
      if (o) return { idx: o.userData.exhibitIndex, dist: hits[0].distance, direct: true };
    }

    // 容差：算射线到展品包围球的垂距，取“垂距/半径”最小的一件。
    // 比固定角度宽容，也不受远近影响——远处的大件、近处的小件都能选。
    // 这里刻意不做“必须比地面落点更近”的过滤：展厅纵深 36m，展品中心
    // 在 2m 以上，视线略微下俯时地面落点常比展品更近，那种比较会
    // 把“明明看着展品”误判成没命中（表现为射线变红、怎么按都不弹）。
    let best = null;
    let bestScore = 1.4;
    for (const o of getSelectables()) {
      const idx = o.userData.exhibitIndex;
      if (idx === undefined) continue;
      const c = o.userData.center;
      if (!c) continue;
      const toC = V3.copy(c).sub(origin);
      const t = toC.dot(dir);
      if (t <= 0 || t > maxSelect) continue;
      const perp = Math.sqrt(Math.max(0, toC.lengthSq() - t * t));
      const r = Math.max(0.3, o.userData.radius || 0.45);
      const score = perp / r;
      if (score < bestScore) { bestScore = score; best = { idx, dist: t, direct: false }; }
    }
    return best;
  }

  function pickExhibit(ctrl) {
    ctrlRay(ctrl, V1, V2);
    return pickExhibitRay(V1, V2);
  }

  function pickExhibitGaze() {
    gazeRay(G1, G2);
    return pickExhibitRay(G1, G2);
  }

  /** 是否指到了面前的档案板（指到它就关闭，不要误传送） */
  function overlayDistance(ctrl) {
    const ov = getOverlay();
    if (!ov || !ov.parent) return null;
    ctrlRay(ctrl, V1, V2);
    raycaster.set(V1, V2);
    raycaster.far = 6;
    const hit = raycaster.intersectObject(ov, true)[0];
    return hit ? hit.distance : null;
  }

  /* ================= 展品高亮 ================= */
  let hoverIdx = -1;
  const hlCache = new Map();

  function paintExhibit(idx, on) {
    const obj = getSelectables().find(o => o.userData.exhibitIndex === idx);
    if (!obj) return;
    obj.traverse(o => {
      if (!o.isMesh || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m || !m.emissive) continue;
        if (!hlCache.has(m)) {
          hlCache.set(m, { c: m.emissive.clone(), i: m.emissiveIntensity });
        }
        if (on) {
          m.emissive.setHex(0x2b53a8);
          m.emissiveIntensity = 0.6;
        } else {
          const b = hlCache.get(m);
          m.emissive.copy(b.c);
          m.emissiveIntensity = b.i;
        }
      }
    });
  }

  function setHover(idx) {
    if (idx === hoverIdx) return;
    if (hoverIdx >= 0) paintExhibit(hoverIdx, false);
    hoverIdx = idx;
    if (hoverIdx >= 0) paintExhibit(hoverIdx, true);
  }

  /* ================= 交互动作 ================= */

  /**
   * 求「这次扳机想要什么」。
   * 顺序：画面里已高亮的那件 → 视线 → 手柄射线。
   * 三个来源共用同一套命中函数，避免出现“看着亮、按下去却选不中”。
   */
  function pickTarget(ctrl) {
    const down = camera.getWorldDirection(V2).y < -0.45;

    // 低头属于“我要传送”，这时不让高亮抢走地面判定
    if (hoverIdx >= 0 && !down) return { idx: hoverIdx, floor: null, down };

    const gFloor = pickFloorGaze();
    const gEx = pickExhibitGaze();
    if (gEx) return { idx: gEx.idx, floor: gFloor, down };

    const cFloor = pickFloor(ctrl);
    const cEx = pickExhibit(ctrl);
    if (cEx) return { idx: cEx.idx, floor: cFloor, down };

    // 地面：优先取可达的那个落点
    const list = [gFloor, cFloor].filter(Boolean);
    const floor = list.find(f => f.ok) || list[0] || null;
    return { idx: -1, floor, down };
  }

  function onTrigger(ctrl) {
    if (!renderer.xr.isPresenting) return;
    try {
      handleTrigger(ctrl);
    } catch (e) {
      // 宁可弹出一条错误，也不要静默卡死——异常会连带 updateHover 一起停摆，
      // 表现就是"射线一直红、按扳机毫无反应"
      console.error('[XR] 扳机处理异常', e);
      toast('交互异常：' + (e && e.message ? e.message : e));
    }
  }

  function handleTrigger(ctrl) {
    const ov = getOverlay();
    const openIdx = ov && ov.parent && typeof ov.userData.idx === 'number'
      ? ov.userData.idx : -1;

    const tg = pickTarget(ctrl);

    // 手柄指着档案板、同时视线也没锁到展品 → 收起。
    // 反过来，只要视线锁着一件展品，就不因为手柄扫到面板而误关。
    if (overlayDistance(ctrl) !== null && tg.idx < 0) { onBackground(); return; }

    // 面板开着时，扳机的语义统一为“收起”，只有两种情况例外：
    // 看向另一件展品 = 切换；明确低头看地面 = 收起并传送。
    // 先把这条写死，就不会再出现“按了没反应 / 关不掉”。
    if (openIdx >= 0) {
      if (tg.idx >= 0 && tg.idx !== openIdx) {
        onSelect(tg.idx);
        toast('已打开展品档案');
        hideHint();
        return;
      }
      if (tg.down && tg.floor && tg.floor.ok) {
        onBackground();
        teleportTo(tg.floor.point);
        hideHint();
        return;
      }
      onBackground();
      return;
    }

    if (tg.idx >= 0) {
      onSelect(tg.idx);
      toast('已打开展品档案');
      hideHint();
      return;
    }

    if (tg.floor && tg.floor.ok) {
      teleportTo(tg.floor.point);
      hideHint();
      return;
    }

    if (tg.floor && tg.down) {
      toast('这个位置到不了，换个地方');
      return;
    }

    // 没开面板时的兜底：取正前方最近的展品
    const near = nearestExhibitInFront();
    if (near !== null) {
      onSelect(near);
      toast('已打开展品档案');
      hideHint();
      return;
    }
    onBackground();
  }

  /** 正前方 3.5m 内最近的展品（射线/视线都失效时的保险） */
  function nearestExhibitInFront() {
    const eye = camera.getWorldPosition(V1);
    const fwd = camera.getWorldDirection(V2);
    let best = null, bestD = 8.0;
    for (const o of getSelectables()) {
      const idx = o.userData.exhibitIndex;
      const c = o.userData.center;
      if (idx === undefined || !c) continue;
      const to = V3.copy(c).sub(eye);
      const d = to.length();
      if (d > bestD) continue;
      if (to.normalize().dot(fwd) < 0.25) continue;
      bestD = d;
      best = idx;
    }
    return best;
  }

  let teleTimer = 0;
  function teleportTo(p) {
    const wb = getWalkBox();
    const t = p.clone();
    if (wb) {
      t.x = THREE.MathUtils.clamp(t.x, wb.min.x + 0.2, wb.max.x - 0.2);
      t.z = THREE.MathUtils.clamp(t.z, wb.min.z + 0.2, wb.max.z - 0.2);
    }

    fadeTarget = 0.92;
    const head = camera.getWorldPosition(V1);
    const ox = head.x - rig.position.x;
    const oz = head.z - rig.position.z;

    clearTimeout(teleTimer);
    teleTimer = setTimeout(() => {
      rig.position.set(t.x - ox, rig.position.y, t.z - oz);
      clampRig();
      fadeTarget = 0;
    }, 80);
  }

  function clampRig() {
    const wb = getWalkBox();
    if (!wb) return;
    rig.position.x = THREE.MathUtils.clamp(rig.position.x, wb.min.x, wb.max.x);
    rig.position.z = THREE.MathUtils.clamp(rig.position.z, wb.min.z, wb.max.z);
  }

  /* ================= 摇杆 ================= */
  const stick = { mx: 0, my: 0, turn: 0 };

  /**
   * 取摇杆值：一体机浏览器对手柄轴的排布并不统一
   * （xr-standard 用 [2][3]，也有机型把摇杆放在 [0][1]），
   * 这里成对比较，取偏离中心更大的那一对。
   */
  function stickPair(gp) {
    const A = gp.axes;
    if (!A || !A.length) return [0, 0];
    const num = i => (typeof A[i] === 'number' && isFinite(A[i]) ? A[i] : 0);
    const a = [num(0), num(1)];
    const b = [num(2), num(3)];
    const la = Math.hypot(a[0], a[1]);
    const lb = Math.hypot(b[0], b[1]);
    return lb > la ? b : a;
  }

  function pollInput(dt) {
    const session = renderer.xr.getSession();
    if (!session || !session.inputSources) return;

    let mx = 0, my = 0, turn = 0;

    // 按左右手分配：左手移动、右手转身。handedness 拿不到时按顺序兜底。
    const srcs = [];
    for (const src of session.inputSources) if (src.gamepad) srcs.push(src);
    if (!srcs.length) return;

    const leftSrc = srcs.find(s => s.handedness === 'left') || srcs[0];
    let rightSrc = srcs.find(s => s.handedness === 'right');
    if (!rightSrc) rightSrc = srcs.length > 1 ? srcs[1] : null;
    if (rightSrc === leftSrc) rightSrc = null;

    if (leftSrc) {
      const [sx, sy] = stickPair(leftSrc.gamepad);
      mx = sx; my = sy;
    }
    if (rightSrc) {
      turn = stickPair(rightSrc.gamepad)[0];
    }

    stick.mx = mx; stick.my = my; stick.turn = turn;

    // 左摇杆：平滑移动
    const amp = Math.hypot(mx, my);
    if (amp > 0.22) {
      const fwd = camera.getWorldDirection(V1);
      fwd.y = 0;
      if (fwd.lengthSq() > 1e-6) {
        fwd.normalize();
        const right = V2.crossVectors(fwd, UP).normalize();
        const step = 2.3 * dt * Math.min(1, amp);
        rig.position.addScaledVector(fwd, -my * step);
        rig.position.addScaledVector(right, mx * step);
        clampRig();
      }
    }

    // 右摇杆：连续平滑转身。绕头部旋转，站着不动只转视角时站位不会漂。
    // 死区 0.15，推得越深转得越快（平方曲线，微推很精细，推到底约 120°/s）。
    const t = Math.abs(turn) > 0.15 ? turn : 0;
    if (t && dt > 0) {
      const k = (Math.abs(t) - 0.15) / 0.85;
      const dps = 10 + 110 * k * k;
      rotateRig(-Math.sign(t) * dps * Math.PI / 180 * dt);
    }
  }

  /** 绕头部竖轴转 rig：先记下头部相对 rig 的偏移，转完再贴回去 */
  function rotateRig(angle) {
    const head = camera.getWorldPosition(V1);
    const px = head.x, pz = head.z;
    const dx = rig.position.x - px;
    const dz = rig.position.z - pz;
    const c = Math.cos(angle), s = Math.sin(angle);
    rig.position.x = px + dx * c + dz * s;
    rig.position.z = pz - dx * s + dz * c;
    rig.rotation.y += angle;
  }

  /* ================= 每帧刷新 ================= */
  let elapsed = 0;
  let dbgTimer = 0;
  let dbgText = '';
  let trackedCount = 0;
  let ctrlWarned = false;
  let gazeEx = null;
  let gazeFloor = null;
  const dwell = { key: '', t: 0, cool: 0 };

  function updateHover() {
    // 视线是主瞄准：每帧只算一次，并且直接作为高亮的第一候选。
    // 手柄射线只用来补——否则手柄随便落在别的展品上，高亮就会从
    // 你正看着的那件跳走。
    const gFloor = pickFloorGaze();
    const gEx = pickExhibitGaze();

    let mk = gFloor || null;
    let hover = gEx ? gEx.idx : -1;
    let tracked = 0;

    for (const c of controllers) {
      const rm = c.userData.ray;
      if (!c.visible) { rm.visible = false; continue; }
      tracked++;
      rm.visible = true;

      const od = overlayDistance(c);
      if (od !== null) {
        rm.scale.z = od;
        rm.material.color.setHex(CYAN);
        continue;
      }

      const flo = pickFloor(c);
      const ex = pickExhibit(c);

      if (ex) {
        rm.scale.z = Math.max(0.5, ex.dist);
        rm.material.color.setHex(AMBER);
        if (hover === -1) hover = ex.idx;
        continue;
      }
      if (flo) {
        rm.scale.z = flo.distance;
        rm.material.color.setHex(flo.ok ? CYAN : RED);
        if (!mk) mk = flo;
        continue;
      }

      // 手柄没打中：射线收短，只作定位参考
      rm.scale.z = 4;
      rm.material.color.setHex(CYAN);
    }

    // 锁着展品、或落点不可达时不画地面环：红圈出现在展品旁边只会让人以为选不中
    if (hover >= 0 || (mk && !mk.ok)) mk = null;

    trackedCount = tracked;
    setHover(hover);

    // 准星颜色：瞄到展品 = 橙，瞄到地面 = 青，其它 = 白
    reticle.material.color.setHex(hover >= 0 ? AMBER : (mk ? CYAN : 0xffffff));
    reticle.material.opacity = hover >= 0 ? 0.95 : 0.5;

    if (mk) {
      const fy = getFloorY();
      marker.position.set(mk.point.x, Math.max(mk.point.y, fy) + 0.012, mk.point.z);
      paintMarker(mk.ok);
      marker.visible = true;
    } else {
      marker.visible = false;
    }

    gazeEx = gEx;
    gazeFloor = gFloor;

    if (dbg) {
      dbgText = `手柄 ${tracked}/2 · 摇杆 ${stick.mx.toFixed(2)},${stick.my.toFixed(2)} · ` +
        `${hover >= 0 ? '瞄中展品' : mk ? (mk.ok ? '瞄中地面 ' + mk.distance.toFixed(1) + 'm' : '落点不可达') : '没瞄到东西'}`;
    }
  }

  /**
   * 视线停留兜底：
   * 只在「一只手柄都没被追踪到」时启用（手柄坏了 / 只有头显也能用）。
   * 有手柄时完全靠扳机，避免“盯着看两秒自己弹出来、再按扳机又关掉”的混乱。
   */
  function updateDwell(dt) {
    // 档案板打开时不做停留判定，避免看档案时又跳出另一件展品
    const ov = getOverlay();
    if (ov && ov.parent) {
      dwell.key = ''; dwell.t = 0;
      reticle.scale.setScalar(1);
      return;
    }
    if (dwell.cool > 0) { dwell.cool -= dt; reticle.scale.setScalar(1); return; }

    let key = '';
    let need = 0;
    if (trackedCount === 0) {
      if (gazeEx) {
        key = 'e' + gazeEx.idx;
        need = 2.0;
      } else if (gazeFloor && gazeFloor.ok) {
        key = 'f' + Math.round(gazeFloor.point.x * 2) + '_' + Math.round(gazeFloor.point.z * 2);
        need = 2.6;
      }
    }

    if (key && key === dwell.key) dwell.t += dt;
    else { dwell.key = key; dwell.t = 0; }

    const prog = key ? Math.min(1, dwell.t / need) : 0;
    reticle.scale.setScalar(1 + prog * 1.8);

    if (key && dwell.t >= need) {
      dwell.t = 0;
      dwell.key = '';
      dwell.cool = 2.5;
      if (key.charAt(0) === 'e') {
        onSelect(gazeEx.idx);
        toast('已打开展品档案');
      } else {
        teleportTo(gazeFloor.point);
      }
      hideHint();
    }
  }

  function drawDebug() {
    if (!dbg) return;
    const cv = dbg.userData.cv, ctx = dbg.userData.ctx, W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(8,11,17,0.7)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(180,230,255,0.95)';
    ctx.font = '300 34px Consolas,"Microsoft YaHei",monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(dbgText, 16, H / 2);
    dbg.userData.tex.needsUpdate = true;
  }

  let reported = false;

  function tick(dt) {
    if (!renderer.xr.isPresenting) {
      if (marker.visible) marker.visible = false;
      fade.visible = false;
      return;
    }

    try {
      elapsed += dt;
      pollInput(dt);
      pollTrigger();
      updateHover();
      updateDwell(dt);

      fade.opacity += (fadeTarget - fade.opacity) * Math.min(1, dt * 8);
      fade.visible = fade.opacity > 0.01;

      if (marker.visible) {
        mRing.scale.setScalar(1 + Math.sin(elapsed * 3.4) * 0.06);
        mRingIn.rotation.z = -elapsed * 0.9;
        mBeam.material.opacity = 0.18 + 0.08 * Math.sin(elapsed * 3.4);
      }

      if (hintLife > 0) {
        hintLife -= dt;
        if (hintLife < 1) hint.material.opacity = Math.max(0, hintLife);
        if (hintLife <= 0) hint.visible = false;
      }
      if (tipLife > 0) {
        tipLife -= dt;
        if (tipLife < 0.6) tip.material.opacity = Math.max(0, tipLife / 0.6);
        if (tipLife <= 0) tip.visible = false;
      }
      if (dbg) {
        dbgTimer += dt;
        if (dbgTimer > 0.2) { dbgTimer = 0; drawDebug(); }
      }

      // 4 秒还没检测到手柄，直接提示怎么用（不必再查控制台）
      if (!ctrlWarned && elapsed > 4 && trackedCount === 0) {
        ctrlWarned = true;
        toast('未检测到手柄：用视线中心瞄准，扣扳机即可');
      }

      if (!reported) {
        reported = true;
        const n = controllers.filter(c => c.visible).length;
        console.info('[XR] 沉浸模式运行中：手柄 %d 个被跟踪，地板 %d 个', n, getFloorTargets().length);
        if (n === 0) {
          console.warn('[XR] 没有手柄被跟踪：请唤醒手柄（按任意键），射线由视线准星代替');
        }
      }
    } catch (err) {
      if (!tick.warned) {
        tick.warned = true;
        console.warn('[XR] 每帧更新异常（已捕获，不影响渲染）：', err);
      }
    }
  }

  /* ================= 会话生命周期 ================= */
  renderer.xr.addEventListener('sessionstart', () => {
    reported = false;
    showHint(14);

    // 第三条通道：直接在会话上监听选择事件。
    // controller 的事件分发是按 inputSource.index 索引的，手柄索引不是 0/1 时
    // 事件会落到没被监听的 controller 上，表现为“按扳机没反应”。
    const s = renderer.xr.getSession();
    if (s && !s.__qhBound) {
      s.__qhBound = true;
      const fromSession = () => fire();
      s.addEventListener('selectstart', fromSession);
      s.addEventListener('select', fromSession);
    }
  });
  renderer.xr.addEventListener('sessionend', () => {
    marker.visible = false;
    fadeTarget = 0;
    fade.opacity = 0;
    fade.visible = false;
    hint.visible = false;
    tip.visible = false;
    setHover(-1);
  });

  function moveRigTo(x, z) {
    rig.position.set(x, rig.position.y, z);
  }

  return { controllers, tick, fade, moveRigTo, teleportTo, marker, toast, hoverIndex: () => hoverIdx };
}
