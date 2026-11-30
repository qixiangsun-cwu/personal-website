/* =====================================================================
   舒适度模块（Comfort）—— VR 晕动症的四项标准缓解手段
   ---------------------------------------------------------------------
   ① 默认传送 + Snap 45° 转向
        · 桌面：**右键**单击地面瞬移（左键专职拿 / 放 / 开门），Tab 可切回连续移动
          —— 左右键职能分开，拿着家具时右键照样能连人带物一起传
        · VR  ：右手柄扳机点地瞬移；第二摇杆左右推 = 瞬转 45°（带冷却）
        · 桌面 Q / E 也能各转 45°，不戴头显同样可演示
   ② 隧道视野（Tunnel Vision）
        只跟着"传送"这一个动作走：点地瞬移的 90ms 里视野收窄，
        到达后 0.36 秒缓缓展开 —— 相当于给空间突变加一层视觉缓冲。
        平时走路（连续移动）不压暗，画面保持干净。
        VR 里只有摇杆连续移动这一种方式，因此真机保留行走时的隧道（防晕）。
   ③ 眼高显示（可调）
        HUD 实时显示眼高；桌面用 [ / ] 在 1.20~1.90 m 之间调；VR 中读头显实测高度
   ④ 一键重置 + 10 分钟休息提示
        R 回到起点、视角回正、门复位；沉浸满 10 分钟弹出柔和休息卡

   所有状态都写进 window.zhaoziying.S.comfort（唯一状态对象）
   ===================================================================== */
import * as THREE from 'three';

const SNAP_RAD = Math.PI / 4;         // 每次瞬转 45°
const SNAP_COOLDOWN = 0.32;           // 两次瞬转的最小间隔（秒）
const EYE_MIN = 1.20, EYE_MAX = 1.90, EYE_STEP = 0.05;
const REST_SEC = 600;                 // 10 分钟
const RING_IDLE_MS = 1600;            // 鼠标静止多久后收起落点环

function wrapYaw(y) {
  while (y > Math.PI) y -= Math.PI * 2;
  while (y < -Math.PI) y += Math.PI * 2;
  return y;
}

export function createComfort(ctx) {
  const { fp, door, camera, renderer, scene, room, ROOM, collision, S, toast } = ctx;
  /* 统一交互层：物品（门等）优先于地面，避免"点门又传送" */
  const interact = ctx.interact || null;
  /* 抓取模块：手里拎着东西时，点击是"放下"，不是"传送" */
  const grab = ctx.grab || null;

  const elTunnel = document.getElementById('tunnel');
  const elFade = document.getElementById('tp-fade');
  const elRest = document.getElementById('rest-card');
  const elEye = document.getElementById('c-eye');
  const elMove = document.getElementById('c-move');
  const elTurn = document.getElementById('c-turn');
  const elTunnelState = document.getElementById('c-tunnel');
  const elTime = document.getElementById('c-time');

  const canvas = renderer.domElement;
  const st = fp.state;

  /* ---------- 传送落点指示环 ---------- */
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.20, 0.27, 26),
    new THREE.MeshBasicMaterial({
      color: 0x7cc48c, transparent: true, opacity: 0.9,
      side: THREE.DoubleSide, depthWrite: false,
    })
  );
  ring.name = '__tpRing';
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.018;
  ring.visible = false;
  ring.userData.__noBatch = true;      // 不参与性能模式的静态合批
  room.add(ring);

  /* 左手粉圈：VR 里左手射线与地面的交点（搬家具时的放置落点预览） */
  const ringL = new THREE.Mesh(
    new THREE.RingGeometry(0.14, 0.20, 24),
    new THREE.MeshBasicMaterial({
      color: 0xff7fa8, transparent: true, opacity: 0.85,
      side: THREE.DoubleSide, depthWrite: false,
    })
  );
  ringL.name = '__holdRing';
  ringL.rotation.x = -Math.PI / 2;
  ringL.position.y = 0.016;
  ringL.visible = false;
  ringL.userData.__noBatch = true;
  room.add(ringL);

  const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _ray = new THREE.Raycaster();
  const _ndc = new THREE.Vector2();
  const _hit = new THREE.Vector3();

  /** 屏幕坐标 → 地面(y=0)落点，打不到返回 null */
  function screenToGround(cx, cy) {
    const r = canvas.getBoundingClientRect();
    _ndc.x = ((cx - r.left) / r.width) * 2 - 1;
    _ndc.y = -((cy - r.top) / r.height) * 2 + 1;
    _ray.setFromCamera(_ndc, camera);
    const ok = _ray.ray.intersectPlane(_plane, _hit);
    return ok ? _hit.clone() : null;
  }

  /** 该点是否落在可站的地板上（房间地板 / 开着门的门洞 / 门外走廊）
      窗外绿地、窗外地面、墙外统统不算 —— 落点环只在真实地板上出现 */
  function floorOk(p) {
    if (!p) return false;
    if (collision && collision.isInside) {
      return collision.isInside(p.x, p.z, door ? (door.state.open || door.state.busy) : false);
    }
    // 没有碰撞模块时的退化判断：只看主卧矩形
    return Math.abs(p.x) <= ROOM.w / 2 - 0.3 && Math.abs(p.z) <= ROOM.d / 2 - 0.3;
  }

  /** 该点能不能站人（地板 + 家具） */
  function canStand(p) {
    if (!floorOk(p)) return false;
    if (collision && collision.isBlocked(p.x, p.z)) return false;
    return true;
  }

  function updateRing(cx, cy) {
    if (!active()) { ring.visible = false; return; }
    // 拿着东西时，平时的落点环由抓取模块接管；按住右键则显示传送环
    if (grab && grab.isBusy() && !rightHeld) { ring.visible = false; return; }
    // 鼠标正悬停在可交互物品上（门等）→ 左键属于物品，不画传送环
    if (interact && interact.isHovering() && !rightHeld) { ring.visible = false; return; }
    const p = screenToGround(cx, cy);
    // 不在房间地板上（窗外绿地、墙外…）→ 干脆不画环，避免暗示"这里能去"
    if (!p || !floorOk(p)) { ring.visible = false; return; }
    const ok = !(collision && collision.isBlocked(p.x, p.z));
    ring.position.set(p.x, 0.018, p.z);
    // 拿着家具时的传送环用蓝灰，和"放下"的绿/琥珀区分开
    ring.material.color.setHex(ok ? (grab && grab.isBusy() ? 0x8fb8e8 : 0x7cc48c) : 0xe0708a);
    ring.material.opacity = ok ? 0.9 : 0.55;
    ring.visible = true;
  }

  /** 传送模式是否生效：仅桌面第一人称 */
  function active() {
    return st.mode === 'fp' && S.comfort.locomotion === 'teleport';
  }

  /* ---------- 桌面：右键单击地面传送（左键归"拿 / 放 / 开门"）---------- */
  let downX = 0, downY = 0, downT = 0, lastMoveAt = 0;

  /* 右键：职能分离 —— 左键拿取/放下，右键传送，拿着家具时也能传 */
  let rDownX = 0, rDownY = 0, rDownT = 0, rDownOk = false;
  let rightHeld = false;

  // 画布上禁用浏览器右键菜单，否则右键传送会弹菜单
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 2) {
      rDownX = e.clientX; rDownY = e.clientY; rDownT = performance.now();
      rDownOk = true; rightHeld = true;
      updateRing(e.clientX, e.clientY);
      return;
    }
    if (e.button !== 0) return;
    downX = e.clientX; downY = e.clientY; downT = performance.now();
  });

  canvas.addEventListener('pointermove', (e) => {
    lastMoveAt = performance.now();
    updateRing(e.clientX, e.clientY);
  });

  canvas.addEventListener('pointerup', (e) => {
    if (e.button === 2) {
      rightHeld = false;
      if (!rDownOk) return;
      rDownOk = false;
      if (!active() || tpBusy) return;
      const moved = Math.hypot(e.clientX - rDownX, e.clientY - rDownY);
      if (moved > 8 || performance.now() - rDownT > 900) return;   // 拖动/长按不传送
      const p = screenToGround(e.clientX, e.clientY);
      if (!p || !floorOk(p)) { toast('这里没有地板 · 往屋里点'); return; }
      if (collision && collision.isBlocked(p.x, p.z)) { toast('那里过不去'); return; }
      doTeleport(p.x, p.z);
      return;
    }
    if (e.button !== 0 || !active()) return;
    /* 左键只负责"拿 / 放 / 开门"，不再触发传送 */
  });

  /* ---------- 传送（视野收窄 + 轻微压暗，进一步降低空间突变感）---------- */
  let tpBusy = false;
  function doTeleport(x, z) {
    if (tpBusy) return;
    if (!floorOk({ x, z })) return;                        // 只能落在真实地板上
    if (collision && collision.isBlocked(x, z)) { toast('那里过不去'); return; }
    // 门关着时不能在"门内 / 门外"之间穿门传送（否则等于白送一次穿墙）
    const hd = ROOM.d / 2;
    const doorOpen = door && (door.state.open || door.state.busy);
    if (!doorOpen && (st.pos.z > hd - 0.25) !== (z > hd - 0.25)) {
      toast('门关着 · 先开门（E 或点门）');
      return;
    }
    tpBusy = true;
    tpStartAt = performance.now();                    // 开始收窄：视野像穿过一条隧道
    elFade.style.opacity = S.comfort.tunnelVision ? '0.45' : '0.92';
    setTimeout(() => {
      fp.teleport(x, z);
      if (collision) collision.resolve(st.pos, door);
      st.pos.y = st.eyeHeight;
      ring.visible = false;
      setTimeout(() => {
        elFade.style.opacity = '0';
        tpBusy = false;
      }, 70);
    }, 95);
  }

  /* ---------- VR：右手柄扳机传送（人站在 rig 里，直接挪 rig）---------- */
  /** VR 传送可行性（含"门关着不能跨门侧"），光圈预览与扳机共用同一套判定 */
  function vrCanTeleport(x, z) {
    if (!floorOk({ x, z })) return false;
    if (collision && collision.isBlocked(x, z)) return false;
    const hd = ROOM.d / 2;
    const open = door && (door.state.open || door.state.busy);
    const rig = fp.rig;
    if (!open && rig && (rig.position.z > hd - 0.25) !== (z > hd - 0.25)) return false;
    return true;
  }

  /** 传送不可行的原因（VR 里 DOM toast 看不见，提示牌要用） */
  function vrTeleportDeny(x, z) {
    if (!floorOk({ x, z })) return '这里没有地板';
    if (collision && collision.isBlocked(x, z)) return '那里过不去 · 换个位置';
    return '门关着 · 先开门';
  }

  function vrTeleport(x, z) {
    if (!vrCanTeleport(x, z)) { toast(vrTeleportDeny(x, z)); return false; }
    tpStartAt = performance.now();
    elFade.style.opacity = S.comfort.tunnelVision ? '0.45' : '0.92';
    setTimeout(() => {
      const rig = fp.rig;
      if (rig) {
        rig.position.set(x, 0, z);
        if (collision) collision.resolve(rig.position, door);
        rig.position.y = 0;
      }
      ring.visible = false;
      setTimeout(() => { elFade.style.opacity = '0'; }, 90);
    }, 95);
    return true;
  }

  /* ---------- Snap 45°：桌面 Q/E，VR 第二摇杆 ---------- */
  let lastSnapAt = 0;
  function snapBy(dir) {
    const now = performance.now();
    if (now - lastSnapAt < SNAP_COOLDOWN * 1000) return;
    lastSnapAt = now;
    if (st.mode === 'vr') {
      fp.rig.rotation.y = wrapYaw(fp.rig.rotation.y + dir * SNAP_RAD);
    } else {
      st.yaw = wrapYaw(st.yaw + dir * SNAP_RAD);
      camera.rotation.set(st.pitch, st.yaw, 0);   // 立即生效，不等下一帧
    }
    toast(`瞬转 ${dir > 0 ? '+' : '-'}45°`);
  }

  /** VR：右手摇杆左右拨做瞬转（边沿触发：推过阈值的"那一帧"转一格，按住不连转）。
      只认右手——左手摇杆留给走路（前后 + 平移），互不抢键。 */
  const snapEdge = new WeakMap();
  function updateVRSnap() {
    if (st.mode !== 'vr' || !st.vr.active) return;
    for (const c of st.vr.controllers) {
      const gp = c.userData.gamepad;
      if (!gp || !gp.axes || gp.axes.length < 2) continue;
      /* 只用右手摇杆瞬转（与 vr-hand.js 的 handOf 同一套左右判定） */
      const hand = c.userData.handedness === 'left' || c.userData.handedness === 'right'
        ? c.userData.handedness
        : (c.userData.index === 0 ? 'left' : 'right');
      if (hand !== 'right') continue;
      /* 摇杆取最后两个轴：xr-standard 4 轴时在 [2..3]，2 轴映射时在 [0..1] */
      const ax = gp.axes[gp.axes.length - 2] ?? 0;
      const h = Math.abs(ax) > 0.72 ? Math.sign(ax) : 0;
      if (h !== 0 && snapEdge.get(c) !== h) snapBy(ax > 0 ? -1 : 1);
      snapEdge.set(c, h);
    }
  }

  /* ---------- 眼高 ---------- */
  function setEye(delta) {
    const h = THREE.MathUtils.clamp(st.eyeHeight + delta, EYE_MIN, EYE_MAX);
    st.eyeHeight = Math.round(h * 100) / 100;
    st.pos.y = st.eyeHeight;
    toast(`眼高 ${st.eyeHeight.toFixed(2)} m`);
    updateHud();
  }

  /** VR 中真实眼高取头显相机世界高度；桌面取设定值 */
  function eyeNow() {
    if (st.mode === 'vr' && st.vr.active) {
      const v = new THREE.Vector3();
      camera.getWorldPosition(v);
      if (v.y > 0.4) return v.y;
    }
    return st.eyeHeight;
  }

  /* ---------- 一键重置 ---------- */
  const SPAWN = { x: 0, z: ROOM.d / 2 + 3.2 };
  function reset() {
    st.eyeHeight = 1.62;
    st.pitch = -0.03;
    st.yaw = 0;
    if (st.mode === 'vr') {
      fp.rig.position.set(SPAWN.x, 0, SPAWN.z);
      fp.rig.rotation.set(0, 0, 0);
    } else {
      fp.teleport(SPAWN.x, SPAWN.z, 0);
      camera.rotation.set(st.pitch, st.yaw, 0);
    }
    if (door && door.state.open) door.close();
    ring.visible = false;
    ringL.visible = false;
    toast('已重置：回到门口起点 · 视角回正 · 眼高 1.62 m');
  }

  /* ---------- 10 分钟休息提示 ---------- */
  let immersiveSec = 0;
  let restShown = false;

  function updateRest(dt) {
    const immersive = st.mode === 'fp' || st.mode === 'vr';
    if (immersive) immersiveSec += dt;
    S.comfort.sessionSec = Math.round(immersiveSec);

    const limit = S.comfort.restReminderMin * 60;
    if (limit > 0 && !restShown && immersiveSec >= limit) {
      restShown = true;
      elRest.classList.add('on');
    }
  }

  document.getElementById('rest-continue').addEventListener('click', () => {
    elRest.classList.remove('on');
    immersiveSec = 0;
    restShown = false;
    toast('已重新计时');
  });
  document.getElementById('rest-break').addEventListener('click', () => {
    elRest.classList.remove('on');
    immersiveSec = 0;
    restShown = false;
    if (st.mode !== 'orbit') fp.setMode('orbit');
    toast('休息一下 · 已退出沉浸模式');
  });

  /* ---------- 隧道视野：只在「传送」这一个动作里出现 ---------- */
  /* 用真实时间戳算包络，而不是逐帧累加：帧率再低，"收窄—展开"的节奏也不会变。
     0 ~ 95ms 收到最窄（与相机瞬移时刻对齐）→ 之后 420ms 缓出展开。 */
  const TP_IN_MS = 95, TP_OUT_MS = 420;
  let tpStartAt = 0;          // 本轮传送的起始时间（0 = 空闲）
  let vrWalk = 0;             // VR 摇杆连续移动强度（真机防晕，桌面不用）
  let tunnelStrength = 0;     // 对外读数

  function tunnelPulse(now) {
    if (!tpStartAt) return 0;
    const t = now - tpStartAt;
    if (t <= TP_IN_MS) return Math.min(1, t / TP_IN_MS);
    const k = (t - TP_IN_MS) / TP_OUT_MS;
    if (k >= 1) { tpStartAt = 0; return 0; }
    return 1 - k * k;                       // 缓出：先快后慢，不突兀
  }

  function updateTunnel(dt) {
    const on = !!S.comfort.tunnelVision;
    const pulse = on ? tunnelPulse(performance.now()) : 0;

    // 只有 VR 才有"边走边压暗"（VR 里没有传送，摇杆移动是唯一手段）
    let want = 0;
    if (on && st.mode === 'vr' && st.vr.active) {
      let mag = 0;
      for (const c of st.vr.controllers) {
        const gp = c.userData.gamepad;
        if (!gp || !gp.axes || gp.axes.length < 2) continue;
        /* 走路只发生在左手摇杆：压暗也只看左手（右手瞬转不该触发隧道效果） */
        const hand = c.userData.handedness === 'left' || c.userData.handedness === 'right'
          ? c.userData.handedness
          : (c.userData.index === 0 ? 'left' : 'right');
        if (hand !== 'left') continue;
        const ax = gp.axes[gp.axes.length - 2] ?? 0, ay = gp.axes[gp.axes.length - 1] ?? 0;
        mag = Math.max(mag, Math.hypot(ax, ay));
      }
      want = mag > 0.16 ? Math.min(1, mag * 1.35) : 0;
    }
    vrWalk += (want - vrWalk) * Math.min(1, dt * 5.5);
    if (vrWalk < 0.004) vrWalk = 0;

    tunnelStrength = Math.max(pulse, vrWalk);
    if (tunnelStrength < 0.004) tunnelStrength = 0;
    elTunnel.style.opacity = (tunnelStrength * 0.95).toFixed(3);
  }

  /* ---------- HUD 刷新 ---------- */
  let hudAcc = 0;
  function updateHud() {
    elEye.textContent = eyeNow().toFixed(2) + ' m';
    elMove.textContent = S.comfort.locomotion === 'teleport' ? '传送' : '连续';
    elTurn.textContent = S.comfort.snapTurn + '°';
    elTunnelState.textContent = S.comfort.tunnelVision ? '开' : '关';
    const s = Math.max(0, Math.round(immersiveSec));
    elTime.textContent =
      String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }

  /* ---------- 键位 ---------- */
  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();

    if (e.key === 'Tab') {
      e.preventDefault();
      S.comfort.locomotion = S.comfort.locomotion === 'teleport' ? 'smooth' : 'teleport';
      if (fp.stopMoving) fp.stopMoving();     // 清掉残留的 WASD，避免切过去就自己走
      ring.visible = false;
      toast(S.comfort.locomotion === 'teleport'
        ? '移动方式：传送（右键点地面瞬移，WASD 不生效）'
        : '移动方式：连续移动（WASD 走，鼠标环视）');
      if (fp.updateHud) fp.updateHud();
      updateHud();
      return;
    }
    if (k === 't') {
      S.comfort.tunnelVision = !S.comfort.tunnelVision;
      toast(S.comfort.tunnelVision ? '隧道视野：开（传送时视野收窄）' : '隧道视野：关（传送改用压暗过渡）');
      updateHud();
      return;
    }
    if (k === 'q') { snapBy(1); return; }
    // E 在门前仍是开门（由第一人称模块处理），不在门前时作为"右转 45°"
    if (k === 'e' && st.mode === 'fp' && !fp.lookAtDoor()) { snapBy(-1); return; }
    if (k === 'r') { reset(); return; }
    if (k === '[') { setEye(-EYE_STEP); return; }
    if (k === ']') { setEye(EYE_STEP); return; }
  });

  /* ---------- 每帧 ---------- */
  function update(dt) {
    updateTunnel(dt);
    updateRest(dt);
    updateVRSnap();

    /* VR 模式下光圈由 vr-hand 每帧管理（右手绿/黄 + 左手粉），这里只管桌面 */
    if (ring.visible && st.mode !== 'vr'
      && (!active() || (!rightHeld && performance.now() - lastMoveAt > RING_IDLE_MS))) {
      ring.visible = false;
    }
    if (ringL.visible && st.mode !== 'vr') ringL.visible = false;

    hudAcc += dt;
    if (hudAcc >= 0.25) { hudAcc = 0; updateHud(); }
  }

  updateHud();

  return {
    update,
    reset,
    snapBy,
    setEye,
    doTeleport,
    vrTeleport,
    floorOk,
    vrCanTeleport,
    vrTeleportDeny,
    /** VR：右手射线落点光圈（绿=可传 黄=不可达），colorHex/opacity 由 vr-hand 决定 */
    vrRingShow(p, colorHex = 0x7cc48c, solid = true) {
      ring.material.color.setHex(colorHex);
      ring.material.opacity = solid ? 0.9 : 0.62;
      ring.visible = true; ring.position.set(p.x, 0.018, p.z);
    },
    vrRingHide() { ring.visible = false; },
    /** VR：左手粉圈（放置落点预览） */
    vrRing2Show(p) { ringL.visible = true; ringL.position.set(p.x, 0.016, p.z); },
    vrRing2Hide() { ringL.visible = false; },
    /** 供外部/验收脚本调用 */
    state: () => ({
      locomotion: S.comfort.locomotion,
      snapTurn: S.comfort.snapTurn,
      tunnelVision: S.comfort.tunnelVision,
      tunnelStrength: +tunnelStrength.toFixed(3),
      eyeHeight: +eyeNow().toFixed(2),
      sessionSec: Math.round(immersiveSec),
      restVisible: elRest.classList.contains('on'),
    }),
  };
}
