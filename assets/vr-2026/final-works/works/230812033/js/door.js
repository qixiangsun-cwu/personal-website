/* =====================================================================
   Dream Room · 门交互模块
   ---------------------------------------------------------------------
   · 门绕铰链旋转开门（0° → -100°），带 easing 缓动 + 轻微过冲，像真的推门
   · 点击 / 注视 + 按键 / VR 手柄扳机 都能触发
   · 门外状态：门关着时，玩家无法穿过门洞
   · 距离门槛：站在门外点时提示"走近一点"
   ===================================================================== */
import * as THREE from 'three';

/* 缓动：先快后慢 + 末端轻微回弹（模拟门被推开后被门吸/合页拉住） */
function easeDoor(t) {
  if (t < 0.78) {
    const k = t / 0.78;
    return (1 - Math.pow(1 - k, 3)) * 1.055;
  }
  const k = (t - 0.78) / 0.22;
  return 1.055 - 0.055 * k;
}

export function createDoorSystem(ctx) {
  const {
    scene, camera, renderer, room, ROOM,
    hinge,                  // buildDoorArea 里的 hinge Group
    leafW,                  // 门扇宽度（用于算碰撞盒）
    doorH,                  // 门高
    openAngle = -Math.PI * 0.455,  // 开门角度 -82°（负值 = 往房间内开）
  } = ctx;

  const state = {
    open: false,
    angle: 0,           // 当前角度（弧度）
    target: 0,          // 目标角度
    from: 0,
    t: 1,               // 动画进度 0..1
    dur: 0.85,          // 开门时长（秒）
    busy: false,
  };

  hinge.rotation.y = 0;

  /* ---------------- 射线目标（供统一交互层 interact.js 注册） ----------------
     点击仲裁已经上移到 interact.js：物品优先、地面兜底。
     本模块不再自己监听 pointerup —— 否则一次点击会被 door 和 comfort 各处理一遍。 */
  function getTargets() {
    const out = [];
    room.updateMatrixWorld(true);
    room.traverse((o) => {
      if (o.isMesh && o.userData && o.userData.__isDoor) out.push(o);
    });
    return out;
  }

  /* ---------------- 开关门 ---------------- */
  function setOpen(open, opt = {}) {
    if (state.busy && !opt.force) return false;
    state.open = open;
    state.from = state.angle;
    state.target = open ? openAngle : 0;
    state.t = 0;
    state.busy = true;
    onState && onState(state.open);
    return true;
  }
  const toggle = () => setOpen(!state.open);

  let onState = null;

  /* ---------------- 每帧更新 ---------------- */
  function update(dt) {
    if (!state.busy) return;
    state.t = Math.min(state.t + dt / state.dur, 1);
    const e = easeDoor(state.t);
    state.angle = state.from + (state.target - state.from) * e;
    hinge.rotation.y = state.angle;
    if (state.t >= 1) {
      state.angle = state.target;
      hinge.rotation.y = state.angle;
      state.busy = false;
      // 关到位后把角度归零，避免浮点残留
      if (!state.open) { state.angle = 0; hinge.rotation.y = 0; }
    }
  }

  /* ---------------- 门扇碰撞（供 collision 模块用） ----------------
     门扇是绕铰链旋转的一块矩形板（宽 leafW、厚 LEAF_THICK）。
     这里不再用"一条线段"近似（线段在门板中段外侧会漏判），
     而是给出门板真实的四条边，让 collision 做「圆 vs 有厚度的板」检测：

        · 门板中心线：铰链 → 门扇末端（长 leafW）
        · 门板厚度：LEAF_THICK，向两侧各摊一半
        · 玩家被挡在「门板外扩 PLAYER_R」的胶囊体之外

     关门时也返回（以前返回空数组，全靠 sweepDoor 的一维判断，
     导致人贴着门斜着走会漏过去）。现在门板本身是实体，
     sweepDoor 仍保留作为"高速穿门"的兜底。
  */
  const LEAF_THICK = 0.075;

  /* 取门扇两端的真实世界坐标。
     ⚠️ 不要用 sin/cos(state.angle) 手算 —— Three.js 绕 Y 轴旋转的矩阵是
        [cos, 0, sin; 0,1,0; -sin, 0, cos]，局部 +X 转过去是 (cos, 0, -sin)，
        符号很容易写反（写反了碰撞线段就会指向门的另一侧，
        表现就是"门开着却没有碰撞"）。这里直接拿矩阵算，永久同步。 */
  const _v0 = new THREE.Vector3();
  const _v1 = new THREE.Vector3();
  function leafEnds() {
    hinge.updateMatrixWorld(true);
    // 铰链局部原点 = 门轴位置；局部 (leafW,0,0) = 门扇外沿
    _v0.set(0, 0, 0).applyMatrix4(hinge.matrixWorld);
    _v1.set(leafW, 0, 0).applyMatrix4(hinge.matrixWorld);
    return { ax: _v0.x, az: _v0.z, bx: _v1.x, bz: _v1.z };
  }

  function getBarriers() {
    const e = leafEnds();
    return [
      /* 门板中心线：半径 = 半厚 + 一点余量（太薄会导致沿门板蹭过去） */
      {
        type: 'seg',
        ax: e.ax, az: e.az, bx: e.bx, bz: e.bz,
        r: LEAF_THICK * 0.5 + 0.02,
        tag: 'door-leaf',
      },
      /* 铰链处的小圆柱（门轴），防止人从铰链缝里挤过去 */
      {
        type: 'circle',
        cx: e.ax, cz: e.az,
        r: 0.055,
        tag: 'door-hinge',
      },
    ];
  }

  /* ---------------- 对外 API ----------------
     鼠标 / VR 的点击交互统一交给 interact.js，
     这里只负责"门的状态 + 射线目标 + 碰撞"三件事。 */
  return {
    state,
    hinge,
    setOpen,
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle,
    update,
    getBarriers,
    getTargets,
    isOpen: () => state.open && !state.busy,
    isClosed: () => !state.open && !state.busy,
    onStateChange: (fn) => { onState = fn; },
  };
}
