/* =====================================================================
   Dream Room · 抓取与放置（Grab）
   ---------------------------------------------------------------------
   交互约定（桌面鼠标 / VR 扳机共用同一套状态机）

     · 左键单击可抓物体 → 拎到面前，物体离地；**碰撞盒同时被摘掉**
     · 左键单击地面   → 在鼠标指向的位置放下，落地后碰撞盒重新生成
     · 左键单击桌面   → 小件吸附到桌面插槽（slots.js 从初始摆放反算）
     · 右键单击地面   → 传送（由 comfort 处理）；拿着家具时也能连人带物一起走
     · 持握中 Z / X   → 逆 / 顺时针旋转 45°
     · 持握中滚轮     → 小 / 中 / 大三档（0.70× / 1.00× / 1.40×，档位会被记住）
     · 持握中 Esc     → 取消，物归原位（位置、朝向、尺寸回到拿起那一刻）

   为什么要"拿起即摘碰撞盒"
     玩家手里拎着的东西不应该再把人推开，也不该挡住自己的落点判定。
     collision.build() 会跳过 userData.__held / __carried 的家具，
     所以拿起/放下各刷一次即可。

   落点判定
     只在"真实地板"上放（复用 collision.isInside，与传送环同一套定义），
     并与其他家具做 AABB 重叠检测：容差按物件短边给 14 ~ 26cm，
     完全放不下时还会在 38cm 内"轻推贴边"找最近的合法点。
   ===================================================================== */
import * as THREE from 'three';
import { setLampOn, hasLamp } from './lamp.js?v=1119b';

const REACH = 6.0;            // 最远可抓距离
const HOLD_MIN = 1.15;        // 持握最近距离
const HOLD_MAX = 4.20;        // 持握最远距离（大件自动退远，别糊一脸）
const HOLD_SMOOTH = 14;       // 跟随镜头的平滑系数

/* ---------- 持握位姿：别让物件堵在画面正中 ----------
   原来物件被拎在"视线正前方、包围盒居中"，小件正好糊住准星位置。
   改成相机视图空间里的"左侧、略低"：横向走相机右向量的反方向，
   大件按尺寸再多让开一点（最多 0.58m），纵向在原来的高度上再压低 0.10m。
   注意：这只影响"看得见的位置/大小"，落点判定仍用真实尺寸。 */
const HOLD_SIDE = 0.36;       // 基础左移（米）
const HOLD_SIDE_MAX = 0.58;   // 大件最多左移到这里
const HOLD_SIDE_K = 0.26;     // 左移量 = 物件最大边 × 该系数，再夹到上面区间
const HOLD_DOWN = 0.10;       // 在原有高度基础上额外下压
const HOLD_VIS = 0.80;        // 持握时的显示比例（仅视觉，放下会平滑长回 100%）

const STEP = Math.PI / 4;     // 旋转步长 45°
/* 尺寸三档：小 / 中 / 大。不做无级缩放 —— 档位少、手感确定、界面也能说清楚。 */
const SCALE_STEPS = [0.70, 1.00, 1.40];
const SCALE_NAMES = ['小', '中', '大'];
const SCALE_DEFAULT = 1;      // 拿起时固定回"中"档
const SCALE_MIN = SCALE_STEPS[0];
const SCALE_MAX = SCALE_STEPS[SCALE_STEPS.length - 1];
const DROP_DUR = 0.24;        // 落下动画时长
/* 放置容差：按物件短边放宽（14cm ~ 26cm）。
   8cm 的旧值太苛刻 —— 家具之间差一个拳头就判红；但也不能无限放大，
   超过 26cm 两组 AABB 会明显互相插进去（沙发陷进床里）。 */
const TOL_MIN = 0.14;
const TOL_MAX = 0.26;
const NUDGE_RINGS = [0.10, 0.18, 0.28, 0.38];   // 轻推贴边：最近空位的搜索半径
const NUDGE_DIRS = 12;
const SNAP_R = 0.72;          // 插槽吸附半径（水平距离）
const SNAP_HOME_R = 1.00;     // 原位槽的吸附半径（比普通槽宽一点，保证"放回原位"更容易）

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3(), _box = new THREE.Box3();
const _tmpBox = new THREE.Box3();
const _q = new THREE.Quaternion(), _e = new THREE.Euler();
/* 未左移的"视线锚点"：落点/吸附的距离判定仍按它算，
   这样把物件挪到左边不会影响已经调好的 0.72m / 1.0m 吸附半径。 */
const _anchor = new THREE.Vector3();
let hasAnchor = false;
/* VR：左手柄（持物手）。设置后持握位置/落点瞄准全部改走它的 -Z 射线，
   桌面端的鼠标射线逻辑保持不变。由 vr-hand 每帧喂入。 */
let vrHoldCtrl = null;

export function createGrab(ctx) {
  const {
    camera, renderer, scene, room, collision, interact,
    optimizerRef, door, toast, canInteract, S, slots,
  } = ctx;
  const canvas = renderer.domElement;

  const furniture = [];      // 已注册的可抓家具
  const uses = new Map();    // 家具名 -> { label, run }（按 F 触发的专属动作）

  let held = null;           // 手上的物件
  let anim = null;           // 落下 / 归位动画
  let grabSeq = 0;           // 每拿起一次 +1
  let downSeq = 0;           // 按下鼠标那一刻的 grabSeq（用来吞掉同一次点击）
  const mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2 };

  function isBusy() { return !!held || !!anim; }

  /* ===============================================================
     落点预览：绿环 + 足迹方框（旋转时方框跟着转，能看清占地）
     =============================================================== */
  const preview = new THREE.Group();
  preview.name = '__grabPreview';
  preview.visible = false;
  scene.add(preview);

  const ringMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.22, 0.29, 32),
    new THREE.MeshBasicMaterial({
      color: 0x7cc48c, transparent: true, opacity: 0.9,
      side: THREE.DoubleSide, depthWrite: false,
    })
  );
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.021;
  ringMesh.raycast = () => {};
  preview.add(ringMesh);

  const foot = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 0, -0.5),
      new THREE.Vector3(0.5, 0, 0.5), new THREE.Vector3(-0.5, 0, 0.5),
    ]),
    new THREE.LineBasicMaterial({ color: 0x7cc48c, transparent: true, opacity: 0.95 })
  );
  foot.position.y = 0.023;
  preview.add(foot);

  /* ===============================================================
     工具
     =============================================================== */
  /** 这个点是不是在可站地板上（门关着时门洞不算） */
  function doorOpen() {
    return door ? (door.state.open || door.state.busy) : true;
  }

  /** 只统计"看得见的实体网格"的世界包围盒（排除假阴影 / 隐藏物体）
      性能模式合批后原始网格是隐藏的，这时退化为"含隐藏网格"再算一次 */
  function holderBoxWorld(holder) {
    holder.updateWorldMatrix(true, true);
    const box = new THREE.Box3();
    const collect = (skipHidden) => {
      box.makeEmpty();
      holder.traverse((o) => {
        if (!o.isMesh || !o.visible) return;
        if (o.userData && o.userData.__isShadow) return;
        if (skipHidden) {
          let p = o.parent, vis = true;
          while (p) { if (!p.visible) { vis = false; break; } p = p.parent; }
          if (!vis) return;
        }
        if (!o.geometry) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        _tmpBox.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
        box.union(_tmpBox);
      });
    };
    collect(true);
    if (box.isEmpty()) collect(false);
    _box.copy(box);
    return _box;
  }

  /** 屏幕坐标 → 地面交点 */
  const _ray = new THREE.Raycaster();
  const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _ndc = new THREE.Vector2();
  function groundPoint(cx, cy) {
    const r = canvas.getBoundingClientRect();
    _ndc.x = ((cx - r.left) / r.width) * 2 - 1;
    _ndc.y = -((cy - r.top) / r.height) * 2 + 1;
    _ray.setFromCamera(_ndc, camera);
    const p = new THREE.Vector3();
    return _ray.ray.intersectPlane(_plane, p) ? p : null;
  }

  /* ===============================================================
     插槽吸附（桌面）
       · 插槽由 slots.js 从"初始摆放的位置"反算出来：台灯/显示器/书/玩具/
         盆栽各自都有原位，放回去误差 1cm 以内
       · 判定用"物件中心"到插槽点的水平距离，而不是地面落点 ——
         插槽在桌面上，pointer 指向桌面时射线与 y=0 的交点在桌子另一侧，
         用地面点判断永远吸不上
       · 命中插槽时跳过地板/重叠校验（插槽本来就是"放在别的家具上"）
       · 选槽顺序：光标指着哪张桌面的哪个位置 → 就落那个槽（同一张桌子
         三个槽靠转动视角/移动光标切换）；没指着台面时才退回原位槽 →
         最近的空槽。指着满桌直接拒绝，绝不"穿过桌子掉到后面地上"
     =============================================================== */
  function heldCenter() {
    if (!held) return null;
    if (!hasAnchor) {
      return held.holder.position.clone().add(
        held.centerOff.clone().multiplyScalar(held.unit)
      );
    }
    /* 用"视线锚点"而不是物件真实位置：物件被挪到了画面左侧，
       真实位置会整体偏左 0.36m，拿它算吸附距离等于给所有槽位凭空加了个偏移。 */
    return _anchor.clone().add(held.centerOff.clone().multiplyScalar(held.unit));
  }

  /** 鼠标指向的台面 + 指在台面上的那个点（世界坐标）。
      用"射线与台面平面的交点"而不是打台面网格：
        · 打网格时最先命中的往往是桌腿/桌沿，指到桌面反而没结果
        · 有了交点就能知道"指着桌面的哪个位置"，据此在多个槽之间切换
      交点必须落在这张台面的矩形范围内，否则视为没指着它。 */
  const _aimRay = new THREE.Raycaster();
  const _aimNdc = new THREE.Vector2();
  const _aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _aimP = new THREE.Vector3();
  function aimSurface() {
    if (!slots || !slots.hosts.length) return null;
    if (vrHoldCtrl && vrHoldCtrl.userData.gamepad) {
      /* VR：用左手柄射线（-Z），复用桌面同一条台面判定逻辑 */
      vrHoldCtrl.getWorldQuaternion(_q);
      _v2.set(0, 0, -1).applyQuaternion(_q).normalize();
      _aimRay.ray.origin.copy(vrHoldCtrl.getWorldPosition(_v1));
      _aimRay.ray.direction.copy(_v2);
      _aimRay.camera = camera;               // 命中灯罩光晕 Sprite 时不崩
    } else {
      const r = canvas.getBoundingClientRect();
      _aimNdc.x = ((mouse.x - r.left) / r.width) * 2 - 1;
      _aimNdc.y = -((mouse.y - r.top) / r.height) * 2 + 1;
      _aimRay.setFromCamera(_aimNdc, camera);
    }
    let best = null;
    for (const h of slots.hosts) {
      _aimPlane.constant = -h.top;
      const p = _aimRay.ray.intersectPlane(_aimPlane, _aimP);
      if (!p) continue;
      if (p.x < h.box.min.x - 0.04 || p.x > h.box.max.x + 0.04) continue;
      if (p.z < h.box.min.z - 0.04 || p.z > h.box.max.z + 0.04) continue;
      if (_aimRay.ray.origin.distanceTo(p) > REACH + 2) continue;
      if (!best || p.distanceTo(_aimRay.ray.origin) < best.dist) {
        best = { host: h, point: p.clone(), dist: p.distanceTo(_aimRay.ray.origin) };
      }
    }
    return best;
  }

  /** 小件才有资格上桌（沙发 / 椅子只能落地） */
  function heldCanSit() {
    if (!held || !slots) return false;
    return slots.canSit(held.size.clone().multiplyScalar(held.unit));
  }

  function socketNear() {
    if (!held || !slots) return null;
    if (!heldCanSit()) return null;               // 沙发 / 椅子不上桌
    const c = heldCenter();

    /* ① 光标落在某张台面上 → 就在这张台面的空槽里选离光标最近的。
       这是"同一张桌子、换角度就能选另一个槽"的关键：
       明确指向优先于原位槽，三个槽会随光标位置切换，不再被原位槽锁死。 */
    const aim = aimSurface();
    if (aim) {
      const s = slots.nearestFree(aim.host.holder, aim.point.x, aim.point.z, held.holder);
      if (s) return { socket: s.socket, point: s.point, score: s.dh, aim: true, home: false };
      return null;                                // 指着这张桌但槽满了
    }

    /* ② 没指台面：原位槽兜底。书桌上有台灯/显示器/书三个槽，
       按距离竞争时站在桌角放书容易被台灯槽抢走，朝向差 90°~180°。 */
    for (const s of slots.list) {
      if (!s.host || s.preferred !== held.holder.name) continue;
      if (s.occupant && s.occupant !== held.holder) continue;
      const p = s.host.localToWorld(s.offset.clone());
      const dh = Math.hypot(c.x - p.x, c.z - p.z);
      if (dh > SNAP_HOME_R) continue;
      if (Math.abs(c.y - p.y) > 1.7) continue;
      return { socket: s, point: p, score: dh, home: true };
    }

    /* ③ 其余槽位按距离竞争（离得近的优先） */
    let best = null;
    for (const s of slots.list) {
      if (!s.host) continue;
      if (s.occupant && s.occupant !== held.holder) continue;   // 被别的东西占着
      const p = s.host.localToWorld(s.offset.clone());
      // 只看水平距离：物件被举在胸前，插槽在桌面上，垂直差本来就有将近 1m
      const dh = Math.hypot(c.x - p.x, c.z - p.z);
      if (dh > SNAP_R) continue;
      if (Math.abs(c.y - p.y) > 1.7) continue;
      if (!best || dh < best.score) best = { socket: s, point: p, score: dh, home: false };
    }
    return best;
  }

  /** 光标指着某张桌、但这张桌的空槽一个都没有 → 返回该台面，用于提示"桌面放满了" */
  function aimFullHost() {
    if (!heldCanSit()) return null;
    const aim = aimSurface();
    if (!aim) return null;
    const s = slots.nearestFree(aim.host.holder, aim.point.x, aim.point.z, held.holder);
    return s ? null : aim.host;
  }

  /** 落到插槽时的最终朝向（世界偏航角）。
      · 原位槽：1:1 还原初始朝向
      · 别人的空槽：尊重玩家自己转过的角度，只对齐到 45° */
  function snapYawFor(cur, s) {
    if (s.preferred === cur.holder.name) {
      return s.yawWorld != null ? s.yawWorld : (s.host.rotation.y + (s.yaw || 0));
    }
    return Math.round(cur.yaw / STEP) * STEP;
  }

  /** 把世界偏航角写进物件（父级有旋转时也能对） */
  function setYawWorld(h, worldYawTarget) {
    let parentYaw = 0;
    if (h.parent) {
      h.parent.getWorldQuaternion(_q);
      _e.setFromQuaternion(_q, 'YXZ');
      parentYaw = _e.y;
    }
    h.rotation.y = worldYawTarget - parentYaw;
  }

  /** 落位点：让道具的**包围盒中心**正好压在插槽点上（按最终朝向算偏移） */
  function snapPointFor(cur, p, worldYaw) {
    const c = Math.cos(worldYaw), s = Math.sin(worldYaw);
    const ox = cur.centerOff.x * c + cur.centerOff.z * s;
    const oz = -cur.centerOff.x * s + cur.centerOff.z * c;
    return new THREE.Vector3(
      p.x - ox * cur.unit,
      p.y - cur.bottomOff * cur.unit,
      p.z - oz * cur.unit
    );
  }

  function snapTo(cur, s, p) {
    const h = cur.holder;
    const yaw = snapYawFor(cur, s);
    h.position.copy(snapPointFor(cur, p, yaw));
    setYawWorld(h, yaw);
    cur.yaw = yaw;
    /* 夜里把灯放回台面就顺势点亮；白天则保持灯自己的状态（默认关），
       否则"白天灯全关"会被搬一次台灯就破功 */
    if (hasLamp(h) && S && S.light && S.light.mode === 'night') setLampOn(h, true);
  }

  /** 容差按短边放宽 */
  function tolFor(w, d) {
    return THREE.MathUtils.clamp(Math.min(w, d) * 0.12, TOL_MIN, TOL_MAX);
  }

  /** 以 (x,z) 为中心、按 yaw 旋转后的足迹能否放下。
      reason：'floor' = 越出地板；否则是冲突家具的标签 */
  function checkPlace(x, z, yaw, w, d, ignoreHolder, tol) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const hw = w / 2, hd = d / 2;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [lx, lz] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) {
      const wx = x + lx * c + lz * s;
      const wz = z - lx * s + lz * c;
      if (!collision.isInside(wx, wz, doorOpen())) return { ok: false, reason: 'floor' };
      minX = Math.min(minX, wx); maxX = Math.max(maxX, wx);
      minZ = Math.min(minZ, wz); maxZ = Math.max(maxZ, wz);
    }
    for (const b of collision.boxes) {
      if (ignoreHolder && b.holder === ignoreHolder) continue;
      if (maxX < b.minX + tol) continue;
      if (minX > b.maxX - tol) continue;
      if (maxZ < b.minZ + tol) continue;
      if (minZ > b.maxZ - tol) continue;
      return { ok: false, reason: b.tag || '家具' };
    }
    return { ok: true };
  }

  /** 轻推贴边：原地放不下时，在 38cm 内找最近的合法点（不改变朝向） */
  function nudgePlace(x, z, yaw, w, d, ignoreHolder, tol) {
    for (const r of NUDGE_RINGS) {
      for (let i = 0; i < NUDGE_DIRS; i++) {
        const a = (i / NUDGE_DIRS) * Math.PI * 2;
        const nx = x + Math.cos(a) * r;
        const nz = z + Math.sin(a) * r;
        if (checkPlace(nx, nz, yaw, w, d, ignoreHolder, tol).ok) return { x: nx, z: nz };
      }
    }
    return null;
  }

  /* ===============================================================
     抓取
     =============================================================== */
  function grabObject(holder) {
    if (held || anim) return false;
    if (!holder || !holder.visible) return false;
    if (canInteract && !canInteract()) return false;

    // 性能模式会把家具合并成大块，原始网格被隐藏 → 射线和拖动都会失效
    const opt = optimizerRef ? optimizerRef() : null;
    if (opt && opt.isOn()) {
      opt.disable();
      toast('布置时已自动暂停性能模式');
    }

    room.updateMatrixWorld(true);
    const box = holderBoxWorld(holder);
    if (box.isEmpty()) return false;

    const size = box.getSize(new THREE.Vector3());
    const centerWorld = box.getCenter(new THREE.Vector3());
    const centerOff = holder.parent.worldToLocal(centerWorld.clone()).sub(holder.position);

    /* ---------- 尺寸记忆 ----------
       基准只认 userData.__baseScale（attach 时写入的"原始尺寸"，之后永不改写），
       当前档位从 userData.__scaleStep 读回。
       旧写法每拿起一次就把"当前 scale"当成新基准，于是 1.4 → 1.96 → 2.74
       一路叠乘、物件能无限变大。 */
    const scaleNow = holder.scale.x || 1;
    const baseScale = (holder.userData && holder.userData.__baseScale) || scaleNow;
    const savedStep = holder.userData && holder.userData.__scaleStep;
    const step = THREE.MathUtils.clamp(
      Number.isInteger(savedStep) ? savedStep : SCALE_DEFAULT, 0, SCALE_STEPS.length - 1
    );
    const mul = SCALE_STEPS[step];
    /* 包围盒 / 中心偏移是按"拿起那一刻的尺寸"量的（= 基准 × scaleNow/baseScale），
       换算到目标档位要乘 unit；直接用 mul 会把已经放大过的物件再放大一遍。 */
    const unit = mul / (scaleNow / baseScale);

    hasAnchor = false;         // 新物件：锚点等这一帧 update 重新算
    held = {
      holder, size, centerOff,
      bottomOff: box.min.y - holder.position.y,     // 包围盒底相对原点的偏移
      baseScale, step, mul, unit,
      grabbedScale: scaleNow, grabbedStep: step,      yaw: holder.rotation.y,
      label: (holder.userData && holder.userData.__leLabel) || holder.name.replace(/^furn_/, ''),
      orig: {
        pos: holder.position.clone(),
        yaw: holder.rotation.y,
        scale: holder.scale.clone(),
      },
      shadows: [],
      followers: [],
      slotBefore: null,
    };

    /* 搬桌子时桌上的小件跟着一起走（否则桌子搬走了，东西悬在半空）。
       用"宿主矩阵 × 相对矩阵"每帧同步，不做重新挂父节点，避免坐标换算坑。 */
    if (slots) {
      held.slotBefore = slots.slotOf(holder);
      for (const item of slots.followersOf(holder)) {
        if (item === holder) continue;
        item.updateWorldMatrix(true, false);
        held.followers.push({
          holder: item,
          rel: holder.matrixWorld.clone().invert().multiply(item.matrixWorld),
        });
        item.userData.__carried = true;
      }
      slots.release(holder);        // 从台面上拿起来 → 槽位立刻腾空
    }

    // 拿起时收起自己的假阴影（悬空还拖着影子很出戏）
    holder.traverse((o) => {
      if (o.userData && o.userData.__isShadow) {
        held.shadows.push([o, o.visible]);
        o.visible = false;
      }
    });

    holder.userData.__held = true;
    collision.refresh();                 // ★ 拿起来了 → 碰撞盒摘掉
    // 挂起其余交互，但放行目录（'catalog' 前缀）：持物时也能点目录换家具/删除
    if (interact) interact.suspend(true, 'catalog');
    grabSeq++;

    toast(`拿起「${held.label}」· 尺寸${SCALE_NAMES[held.step]} · 左键放下 · 右键传送 · Z/X 旋转`);
    return true;
  }

  /* ===============================================================
     落下
     =============================================================== */
  function reasonText(r) {
    return r === 'floor' ? '这里没有地板（墙外 / 窗外）' : `和「${r}」重叠`;
  }

  /** 给定地面点，算出"能不能放 / 要不要轻推" */
  function infoAt(x, z) {
    if (!held) return null;
    const w = held.size.x * held.unit, d = held.size.z * held.unit;
    const tol = tolFor(w, d);
    const r = checkPlace(x, z, held.yaw, w, d, held.holder, tol);
    if (r.ok) return { x, z, ok: true, nudged: false, w, d };
    const n = nudgePlace(x, z, held.yaw, w, d, held.holder, tol);
    if (n) return { x: n.x, z: n.z, ok: true, nudged: true, w, d };
    return { x, z, ok: false, nudged: false, reason: r.reason, w, d };
  }

  function placeInfo(cx, cy) {
    if (!held) return null;
    const p = groundPoint(cx, cy);
    if (!p) return null;
    return infoAt(p.x, p.z);
  }

  function dropAt(cx, cy) {
    const p = groundPoint(cx, cy);
    if (!p) { if (held) toast('把鼠标指向地面或桌面再放下'); return false; }
    return doDrop(p.x, p.z);
  }

  /** VR 手柄用：直接给世界坐标 */
  function dropAtWorld(v) {
    if (!v) return false;
    return doDrop(v.x, v.z);
  }

  function doDrop(x, z) {
    if (!held || anim) return false;
    const snap = socketNear();
    /* 指着某张桌子、但桌面槽位全占着 → 直接拒绝。
       不能让它"穿过桌子掉到后面的地上"，那和"指着桌面放下"的意图完全相反。 */
    if (!snap) {
      const full = aimFullHost();
      if (full) {
        toast(`「${full.label}」桌面放满了 · 先把上面的东西挪开`);
        return false;
      }
    }
    const info = infoAt(x, z);
    if (!snap && !info.ok) {
      toast(`这里放不下 · ${reasonText(info.reason)}`);
      return false;
    }
    if (!snap && info.nudged) toast('轻推一下 · 贴到最近的空位');

    const cur = held;
    held = null;

    // 朝向先定，落点再按这个朝向算中心偏移（否则转 180° 的大件会偏出半米）
    const yaw1 = snap ? snapYawFor(cur, snap.socket) : cur.yaw;
    const p1 = snap
      ? snapPointFor(cur, snap.point, yaw1)
      : snapPointFor(cur, new THREE.Vector3(info.x, 0, info.z), yaw1);
    anim = {
      t: 0, dur: DROP_DUR, holder: cur.holder,
      p0: cur.holder.position.clone(), p1,
      y0: cur.holder.rotation.y,
      y1: yaw1,
      s0: cur.holder.scale.x, s1: cur.baseScale * cur.mul,
      followers: cur.followers,
      done: () => finalizeDrop(cur, snap),
    };
    return true;
  }

  function finalizeDrop(cur, snap) {
    const h = cur.holder;
    h.userData.__held = false;
    // 尺寸收尾对齐：动画只到"接近"，这里写成精确值，避免反复拿放累积误差
    h.scale.setScalar(cur.baseScale * cur.mul);
    h.userData.__scaleStep = cur.step;
    for (const [o, v] of cur.shadows) o.visible = v;
    for (const f of cur.followers) f.holder.userData.__carried = false;

    if (snap) snapTo(cur, snap.socket, snap.point);
    if (slots) {
      if (snap) slots.occupy(snap.socket, h);
      else if (cur.slotBefore) slots.release(h);   // 挪到别处了，旧槽腾空
    }
    collision.refresh();                 // ★ 落地了 → 碰撞盒按新位置重建
    if (slots) slots.refresh();          // 桌子可能被挪动/缩放过 → 台面矩形重新采样
    if (interact) interact.suspend(false);

    if (snap) toast(`「${cur.label}」放回${snap.socket.label} · ${snap.socket.spot}`);
    else toast(`放好了 ·「${cur.label}」`);
    if (S) S.grab.moved++;
  }

  /* ---------- 取消：物归原位 ---------- */
  function cancel() {
    if (!held || anim) return false;
    const cur = held;
    held = null;
    anim = {
      t: 0, dur: DROP_DUR, holder: cur.holder,
      p0: cur.holder.position.clone(), p1: cur.orig.pos.clone(),
      y0: cur.holder.rotation.y, y1: cur.orig.yaw,
      s0: cur.holder.scale.x, s1: cur.orig.scale.x,
      followers: cur.followers,
      done: () => {
        cur.holder.userData.__held = false;
        // 撤销本次拿取：尺寸/档位回到"拿起那一刻"，不是强制回中
        cur.holder.userData.__scaleStep = cur.grabbedStep;
        for (const [o, v] of cur.shadows) o.visible = v;
        for (const f of cur.followers) f.holder.userData.__carried = false;
        if (slots && cur.slotBefore) slots.occupy(cur.slotBefore, cur.holder);
        collision.refresh();
        if (slots) slots.refresh();
        if (interact) interact.suspend(false);
        toast('已放回原位');
      },
    };
    return true;
  }

  /* ===============================================================
     物随桌走：按"宿主矩阵 × 相对矩阵"同步台面上的小件
     =============================================================== */
  const _fm = new THREE.Matrix4(), _fp = new THREE.Vector3();
  const _fq = new THREE.Quaternion(), _fs = new THREE.Vector3();
  function applyFollowers(host, list) {
    if (!list || !list.length) return;
    host.updateMatrixWorld(true);
    for (const f of list) {
      _fm.copy(host.matrixWorld).multiply(f.rel);
      _fm.decompose(_fp, _fq, _fs);
      f.holder.position.copy(_fp);
      f.holder.quaternion.copy(_fq);
      f.holder.scale.copy(_fs);
      f.holder.updateMatrixWorld(true);
    }
  }

  /* ===============================================================
     每帧：物件跟随镜头 + 落点预览
     =============================================================== */
  function update(dt) {
    // 状态对象同步（交互清单 / 调试面板用）
    if (S) {
      S.grab.holding = held ? held.label : null;
      S.grab.yawDeg = held ? Math.round(THREE.MathUtils.radToDeg(held.yaw)) : 0;
      S.grab.scale = held ? held.mul : 1;
      S.grab.scaleStep = held ? held.step : SCALE_DEFAULT;
      S.grab.scaleName = held ? SCALE_NAMES[held.step] : '';
      S.grab.spot = '';               // 落点（书桌 · 台灯位），由下面的预览逻辑填
    }

    // 落下 / 归位动画
    if (anim) {
      anim.t += dt;
      const k = Math.min(1, anim.t / anim.dur);
      const e = 1 - Math.pow(1 - k, 3);        // easeOutCubic
      anim.holder.position.lerpVectors(anim.p0, anim.p1, e);
      anim.holder.rotation.y = anim.y0 + (anim.y1 - anim.y0) * e;
      anim.holder.scale.setScalar(anim.s0 + (anim.s1 - anim.s0) * e);
      applyFollowers(anim.holder, anim.followers);      // 桌上的小件跟着落
      if (k >= 1) {
        const done = anim.done;
        anim = null;
        done && done();
      }
    }

    if (!held) { preview.visible = false; return; }

    /* VR：物件沿左手柄射线举着（射线 -Z 朝前，锚点/落点判定沿用桌面公式）；
       桌面：视线正前方。 */
    const vrHold = !!(vrHoldCtrl && vrHoldCtrl.userData.gamepad);
    const camPos = vrHold ? vrHoldCtrl.getWorldPosition(_v1) : camera.getWorldPosition(_v1);
    if (vrHold) {
      vrHoldCtrl.getWorldQuaternion(_q);
      _v2.set(0, 0, -1).applyQuaternion(_q).normalize();
    } else {
      camera.getWorldDirection(_v2);
    }
    const fwd = _v2;
    const maxDim = Math.max(held.size.x, held.size.y, held.size.z) * held.unit;
    // 大件举远一点、放低一点：小物件凑近看，沙发抱在腰间
    const dist = THREE.MathUtils.clamp(maxDim * 1.15, vrHold ? 0.8 : HOLD_MIN, HOLD_MAX);

    _v3.copy(camPos).addScaledVector(fwd, dist);
    _v3.y = camPos.y - Math.max(0.15, held.size.y * held.unit * 0.45) - (vrHold ? 0.02 : HOLD_DOWN);
    _anchor.copy(_v3);
    hasAnchor = true;

    if (!vrHold) {
      /* 显示位置：沿相机右向量反方向挪到左边（大件多让开一点）；
         VR 里物件本来就在手前方，不需要再让画面中心 */
      const side = THREE.MathUtils.clamp(maxDim * HOLD_SIDE_K, HOLD_SIDE, HOLD_SIDE_MAX);
      _v6.setFromMatrixColumn(camera.matrixWorld, 0).normalize();   // 相机右向量
      _v3.addScaledVector(_v6, -side);
    }

    _v4.copy(held.centerOff).multiplyScalar(held.unit);
    _v5.copy(_v3).sub(_v4);

    const k = 1 - Math.exp(-HOLD_SMOOTH * dt);
    held.holder.position.lerp(_v5, k);

    // 朝向平滑转到目标角度
    let dy = held.yaw - held.holder.rotation.y;
    dy = ((dy + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    held.holder.rotation.y += dy * Math.min(1, dt * 16);

    /* 缩放平滑：持握时乘一个视觉系数 HOLD_VIS，看起来小一圈不挡视野。
       落点判定 / 预览环仍按 held.unit 的真实尺寸，二者互不影响。 */
    const goalScale = held.baseScale * held.mul * HOLD_VIS;
    held.holder.scale.setScalar(
      held.holder.scale.x + (goalScale - held.holder.scale.x) * Math.min(1, dt * 12)
    );

    applyFollowers(held.holder, held.followers);

    /* VR：不画桌面落点预览（方框+圆圈跟着头晃容易被当成 bug）。
       VR 的落点提示由左手粉圈（comfort.vrRing2Show）承担。 */
    if (vrHold || (renderer.xr && renderer.xr.isPresenting)) {
      preview.visible = false;
      return;
    }

    // 落点预览：指到某个插槽就画琥珀环（松手会吸附），否则绿/红
    const w = held.size.x * held.unit, d = held.size.z * held.unit;
    const sn = socketNear();
    if (sn) {
      preview.visible = true;
      preview.position.set(sn.point.x, sn.point.y, sn.point.z);   // 环画在台面上，不贴地
      /* 原位槽按它自己的朝向画；别的空槽按玩家当前朝向画 —— 和真正落位的朝向一致 */
      const isHome = sn.socket.preferred === held.holder.name;
      preview.rotation.y = isHome
        ? (sn.socket.yawWorld != null
            ? sn.socket.yawWorld
            : sn.socket.host.rotation.y + (sn.socket.yaw || 0))
        : held.yaw;
      foot.scale.set(w, 1, d);
      ringMesh.material.color.setHex(0xf0b45c);
      foot.material.color.setHex(0xf0b45c);
      if (S) S.grab.spot = slots.describe(sn.socket);
      return;
    }

    /* 指着满桌：环画在桌面上但变红 —— 明确表示"这张桌子没位置了"，
       而不是让环跑到桌子后面的地上，看着像"能放" */
    const fullHost = aimFullHost();
    if (fullHost) {
      const a = aimSurface();
      if (a) {
        preview.visible = true;
        preview.position.set(a.point.x, a.point.y, a.point.z);
        preview.rotation.y = held.yaw;
        foot.scale.set(w, 1, d);
        ringMesh.material.color.setHex(0xe0708a);
        foot.material.color.setHex(0xe0708a);
        return;
      }
    }

    const info = placeInfo(mouse.x, mouse.y);
    if (!info) { preview.visible = false; return; }
    preview.visible = true;
    preview.position.set(info.x, 0, info.z);
    preview.rotation.y = held.yaw;
    foot.scale.set(info.w, 1, info.d);
    // 绿=可放；琥珀=会轻推贴边；红=放不下
    const col = !info.ok ? 0xe0708a : (info.nudged ? 0xf0b45c : 0x7cc48c);
    ringMesh.material.color.setHex(col);
    foot.material.color.setHex(col);
  }

  /* ===============================================================
     输入
     =============================================================== */
  let downX = 0, downY = 0, downOk = false;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    downX = e.clientX; downY = e.clientY; downOk = true;
    downSeq = grabSeq;
  });

  canvas.addEventListener('pointermove', (e) => {
    mouse.x = e.clientX; mouse.y = e.clientY;
  });

  canvas.addEventListener('pointerup', (e) => {
    if (e.button !== 0 || !downOk) return;
    downOk = false;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;   // 拖拽看视角
    if (!held || anim) return;
    // 这次按下之后才拿起的物件：同一个 pointerup 不能既"拿起"又"放下"
    if (grabSeq !== downSeq) return;
    // 点在目录屏幕上（且面板比地板落点近）→ 交给目录处理（换家具/删除），不当作"放下"
    if (interact && interact.wouldConsume) {
      const gp = groundPoint(e.clientX, e.clientY);
      const floorDist = gp ? camera.position.distanceTo(
        new THREE.Vector3(gp.x, 0, gp.z)
      ) : Infinity;
      if (interact.wouldConsume(e, 'catalog', floorDist)) return;
    }
    dropAt(e.clientX, e.clientY);
  });

  canvas.addEventListener('wheel', (e) => {
    if (!held) return;
    e.preventDefault();
    setStep(held.step + (Math.sign(e.deltaY) > 0 ? -1 : 1));
  }, { passive: false });

  /** 切尺寸档：0 小 / 1 中 / 2 大。到顶到底给一句提示，不做无级缩放。 */
  function setStep(i, quiet) {
    if (!held) return false;
    const n = THREE.MathUtils.clamp(Math.round(i), 0, SCALE_STEPS.length - 1);
    if (n === held.step) {
      if (!quiet) toast(n === 0 ? '已经是最小尺寸了' : '已经是最大尺寸了');
      return false;
    }
    held.step = n;
    held.mul = SCALE_STEPS[n];
    // 几何量按"拿起那一刻的尺寸"量的，换档要同步换算系数
    const ratio = held.grabbedScale / held.baseScale || 1;
    held.unit = held.mul / ratio;
    // ★ 档位写进物件本身：放下再拿起还是这一档，不会回"中"
    if (held.holder.userData) held.holder.userData.__scaleStep = n;
    if (!quiet) toast(`尺寸：${SCALE_NAMES[n]} · ${SCALE_STEPS[n].toFixed(2)}×`);
    return true;
  }

  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    // F：使用手里 / 正看着的那个物件（开抽屉、开灯、弹吉他…），没拿东西也能用
    if (k === 'f' && !e.repeat) {
      if (triggerUse()) { e.preventDefault(); return; }
    }
    if (!held || anim) return;
    if (k === 'z') { held.yaw += STEP; e.preventDefault(); }
    else if (k === 'x') { held.yaw -= STEP; e.preventDefault(); }
    else if (k === 'escape') { cancel(); e.preventDefault(); }
  });

  /* ---------- F：使用 ---------- */
  function addUse(holderName, def) {
    uses.set(holderName, { label: def.label || (() => '使用'), run: def.run || (() => {}) });
  }

  function useTarget() {
    if (held) return held.holder;
    const root = interact && interact.hoveredRoot ? interact.hoveredRoot() : null;
    return root || null;
  }

  function triggerUse() {
    const holder = useTarget();
    if (!holder) return false;
    const def = uses.get(holder.name);
    if (!def) {
      // 手里拿着的物件没有专属用法时，别弹提示打断（避免误按键刷屏）
      if (held) toast('这件东西没有别的用法 · 左键放下');
      return false;
    }
    def.run();
    return true;
  }

  /** 按 F 会不会被"使用"吃掉（供页面的 F=切换第一人称 做仲裁） */
  function wouldUse() {
    const holder = useTarget();
    return !!(holder && uses.get(holder.name));
  }

  /** VR 的 A/Y"使用"键：桌面 useTarget 依赖鼠标悬停（VR 里恒空），
      改走手柄射线——命中家具查 uses（抽屉/灯），命中"点击即用"的
      物件（门）走 interact 激活，与桌面点击同语义。 */
  function triggerUseRay(raycaster) {
    if (held) return triggerUse();          // 手上有东西：优先用手上物（开关灯）
    const best = interact && interact.itemFromRay ? interact.itemFromRay(raycaster) : null;
    if (best) {
      const root = best.item.objects[0];
      const def = uses.get(root && root.name);
      if (def) { def.run(); return true; }
      const from = raycaster.ray.origin;
      if (from.distanceTo(best.hit.point) <= best.item.maxDist) {
        best.item.activate(best.hit);
        return true;
      }
    }
    return triggerUse();                    // 兜底：桌面悬停路径
  }

  /* ===============================================================
     对外：注册家具 / 插槽
     =============================================================== */
  /** 单件家具注册（attach 的循环体）：记基准尺寸 + 注册"可拿起"交互。
      目录选购（catalog.js）每次克隆出新家具时调用一次，即可拿起/放下。 */
  function registerHolder(holder) {
    room.updateMatrixWorld(true);
    const label = (holder.userData && holder.userData.__leLabel) || holder.name.replace(/^furn_/, '');
    if (holder.userData) {
      if (holder.userData.__baseScale == null) holder.userData.__baseScale = holder.scale.x || 1;
      if (!Number.isInteger(holder.userData.__scaleStep)) holder.userData.__scaleStep = SCALE_DEFAULT;
    }
    const it = interact.register({
      name: 'furn:' + holder.name,
      objects: [holder],
      label: () => {
        const u = uses.get(holder.name);
        return u ? `拿起「${label}」· F ${typeof u.label === 'function' ? u.label() : u.label}`
                 : `拿起「${label}」`;
      },
      activate: () => grabObject(holder),
      maxDist: REACH,
      farHint: '走近一点再拿起',
      enabled: () => !holder.userData.__held && !isBusy() && (!canInteract || canInteract()),
    });
    furniture.push({ holder, label, item: it });
    return it;
  }

  /** 反注册一件家具（目录选购删除时用）：摘掉"可拿起"交互 + 移出清单 */
  function removeHolder(holder) {
    const i = furniture.findIndex((f) => f.holder === holder);
    if (i < 0) return false;
    const entry = furniture[i];
    furniture.splice(i, 1);
    if (interact && entry.item) interact.unregister(entry.item);
    return true;
  }

  /** 删除手里的家具（仅限目录选购的复制品，由 catalog 调用）：
      直接从场景移除 + 反注册 + 刷碰撞，不做落地动画 */
  function discardHeld() {
    if (!held || anim) return false;
    const h = held.holder;
    held = null;
    if (slots) slots.release(h);
    removeHolder(h);
    room.remove(h);
    collision.refresh();
    if (interact) interact.suspend(false);
    if (S) { S.grab.holding = null; }
    toast(`已删除「${h.userData.__leLabel || h.name}」`);
    return true;
  }

  function attach() {
    room.updateMatrixWorld(true);
    const list = room.children.filter(
      (o) => o.isObject3D && typeof o.name === 'string' && o.name.startsWith('furn_')
    );
    let skipped = 0;
    for (const holder of list) {
      const label = (holder.userData && holder.userData.__leLabel) || holder.name.replace(/^furn_/, '');
      /* 不是所有 furn_ 都适合"拿起来"：
         · 地毯铺满地板，会被抓走之后点地传送就全被它挡住了
         · 挂在墙上 / 吊在天花板上的东西（挂画、壁钟、搁板、吊植）
           拿下来再"放到地上"很怪，排除掉
         注意不能用"离地高"判断——书桌上的台灯离地 0.78m，是正当地面物件 */
      if (/地毯|壁|挂|照片|吊|搁板/.test(label)) { skipped++; continue; }

      registerHolder(holder);
    }
    if (skipped) console.log('[抓取] 排除不可拿起的物件', skipped, '件（地毯 / 挂墙类）');
    return furniture.length;
  }

  /** 登记一个吸附点：旧接口，现已由 slots.js 从初始布局自动生成，保留空实现 */
  function addSocket() { return null; }

  return {
    attach,
    registerHolder,
    removeHolder,
    discardHeld,
    addSocket,
    dropAtWorld,
    addUse,
    triggerUse,
    triggerUseRay,
    /** VR：每帧由 vr-hand 喂入持物手柄（左手），null=回桌面逻辑 */
    setVrHold(c) { vrHoldCtrl = c; },
    wouldUse,
    update,
    cancel,
    dropAt,
    isHolding: () => !!held,
    isBusy: () => !!held || !!anim,
    /** 当前持物 holder 引用（null = 空手），供目录判断"是不是目录家具" */
    heldHolder: () => (held ? held.holder : null),
    heldInfo: () => (held ? {
      name: held.label, yaw: held.yaw, mul: held.mul,
      x: +held.holder.position.x.toFixed(3),
      y: +held.holder.position.y.toFixed(3),
      z: +held.holder.position.z.toFixed(3),
    } : null),
    /** 自动化测试用：直接按名字抓取 */
    grabByName: (name) => {
      const h = room.getObjectByName(name.startsWith('furn_') ? name : 'furn_' + name);
      return h ? grabObject(h) : false;
    },
    rotate: (dir = 1) => { if (held) held.yaw += STEP * dir; },
    setStep: (i) => setStep(i),
    /** 兼容旧接口：给一个倍数，落到最近的档位 */
    setScale: (m) => {
      if (!held) return;
      let best = 0;
      SCALE_STEPS.forEach((v, i) => {
        if (Math.abs(v - m) < Math.abs(SCALE_STEPS[best] - m)) best = i;
      });
      setStep(best, true);
    },
    get preview() { return preview; },
    furniture,
  };
}
