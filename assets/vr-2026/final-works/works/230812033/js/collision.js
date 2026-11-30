/* =====================================================================
   Dream Room · 碰撞系统
   ---------------------------------------------------------------------
   目标：让玩家（第一人称 / VR）无法穿过任何实体家具与墙。
   做法：
     1. 场景搭完后扫描 room 下所有 furn_* holder 与程序化家具，
        用 Box3 世界包围盒生成 AABB 障碍（OBB 简化为旋转后的 AABB，
        对家具这种方形物体足够，且比 OBB 快得多）
     2. 玩家是半径 r 的圆（俯视 2D），与 AABB 做圆-矩形最近点检测，
        有穿透就沿法线推出（推出而非阻挡 = 贴着走很顺滑，不会卡住）
     3. 支持两类动态障碍：门（关门时封住门洞 / 开门时变成斜墙）
     4. 靠墙检测：房间四壁 + 门洞（门关着时不能穿）
   ===================================================================== */
import * as THREE from 'three';

export function createCollisionSystem(ctx) {
  const { room, ROOM } = ctx;
  /* 门外走廊：半宽与深度必须和 index.html 的 HALL_HW / HALL_D 保持一致 */
  const HALL_HW = ctx.hallHW ?? 1.95;
  const HALL_D = ctx.hallD ?? 3.6;

  /* 玩家碰撞半径：0.24 → 0.16（肩宽收窄到 0.32m）。
     第一人称里玩家看不到自己的身体，半径小一点走路更顺畅，
     窄缝（沙发与茶几之间、床与衣柜之间）也能挤过去。 */
  const PLAYER_R = 0.16;
  /* 家具碰撞盒的"收缩量"：把每件家具的 AABB 向内缩 6cm。
     Low-Poly 家具的包围盒通常比实际形体大一圈（沙发扶手外飘、
     椅子腿外撇、植物叶子张开），缩一点视觉上完全看不出，
     但走路的顺畅度差别很大。 */
  const BOX_SHRINK = 0.06;
  /* 低于这个高度的家具不阻挡（地毯、地面阴影等） */
  const MIN_BLOCK_HEIGHT = 0.10;
  /* 悬浮高于这个底部的物体不阻挡走路（挂画、吊灯、壁挂件） */
  const MIN_BLOCK_BOTTOM = -0.02;

  const boxes = [];       // { minX, maxX, minZ, maxZ, tag, height }
  const dyn = [];         // 动态障碍提供者
  let built = false;

  /* ---------------------------------------------------------------
     1. 扫描场景，生成静态障碍
     --------------------------------------------------------------- */
  function build() {
    boxes.length = 0;
    const box = new THREE.Box3();
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();

    room.updateMatrixWorld(true);

    const candidates = [];
    room.traverse((o) => {
      if (!o.userData) return;
      // 家具统一外壳
      if (o.name && o.name.startsWith('furn_')) candidates.push(o);
    });

    // 地毯/墙面装饰不是 furn_ 前缀，单独跳过（地毯可走，挂画高位不挡）

    for (const holder of candidates) {
      /* 被玩家抓在手上 / 正被桌子带着走的小件不参与碰撞：
         拿起时盒子整体摘掉（可以走过它原来的位置），放下后再重建。 */
      if (holder.userData && (holder.userData.__held || holder.userData.__carried)) continue;
      box.setFromObject(holder);
      if (box.isEmpty()) continue;
      box.getSize(size);
      box.getCenter(center);

      // 太矮（地毯/桌面小物/书/玩具）→ 不挡
      if (size.y < MIN_BLOCK_HEIGHT) continue;
      // 底面高于地面一定高度（挂画、壁挂搁板、吊灯）→ 不挡
      if (box.min.y > 0.45) continue;

      // 细长挂件（照片墙）在墙上，不挡
      // ── 向内收缩 BOX_SHRINK，让碰撞盒贴合家具"实心部分" ──
      const sx = Math.min(BOX_SHRINK, (box.max.x - box.min.x) * 0.25);
      const sz = Math.min(BOX_SHRINK, (box.max.z - box.min.z) * 0.25);
      const minX = box.min.x + sx, maxX = box.max.x - sx;
      const minZ = box.min.z + sz, maxZ = box.max.z - sz;
      if (maxX - minX <= 0.02 || maxZ - minZ <= 0.02) continue;   // 缩没了就忽略

      boxes.push({
        minX, maxX, minZ, maxZ,
        minY: box.min.y, maxY: box.max.y,
        tag: holder.name.slice(5),
        holder,
      });
    }

    built = true;
    return boxes.length;
  }

  /* ---------------------------------------------------------------
     2. 圆 vs AABB：返回把圆推出的最小位移向量
     --------------------------------------------------------------- */
  function resolveCircleAABB(px, pz, r, b) {
    // 最近点
    const cx = Math.max(b.minX, Math.min(px, b.maxX));
    const cz = Math.max(b.minZ, Math.min(pz, b.maxZ));
    let dx = px - cx;
    let dz = pz - cz;
    let d2 = dx * dx + dz * dz;

    if (d2 > r * r) return null;         // 没碰撞

    if (d2 > 1e-9) {
      // 圆心在盒外：沿最近点连线推出
      const d = Math.sqrt(d2);
      const push = r - d;
      return { x: (dx / d) * push, z: (dz / d) * push };
    }

    // 圆心在盒内：找最近的一条边推出去
    const dl = px - b.minX;   // 到左边距离
    const dr = b.maxX - px;
    const dn = pz - b.minZ;
    const df = b.maxZ - pz;
    const m = Math.min(dl, dr, dn, df);
    if (m === dl) return { x: -(dl + r), z: 0 };
    if (m === dr) return { x: (dr + r), z: 0 };
    if (m === dn) return { x: 0, z: -(dn + r) };
    return { x: 0, z: (df + r) };
  }

  /* 点 vs 线段（用于门扇）：返回推出向量 */
  /* 圆 vs 线段：返回推出向量
     —— 注意：对"门板"这种长条障碍，不能用"最近点连线方向"推出。
        因为人沿着门板切线方向走时，最近点也跟着滑动，
        每帧只用很小的法向分量推一下，几帧下来就"蹭"穿过去了。
        正确做法：沿线段法线推出，且推出距离取圆周到线段的实际间隙，
        保证一次就把人顶出门板厚度范围。
     s.twoSided = true（门板默认）时，法线方向按人当前所在侧决定。 */
  function resolveCircleSegment(px, pz, r, s) {
    const abx = s.bx - s.ax, abz = s.bz - s.az;
    const apx = px - s.ax, apz = pz - s.az;
    const len2 = abx * abx + abz * abz;
    if (len2 < 1e-9) return null;
    let t = (apx * abx + apz * abz) / len2;
    const rr = r + (s.r || 0.08);

    /* 端点外侧：用圆形端帽处理（离开线段范围时不能再用法线） */
    if (t < 0 || t > 1) {
      const tc = Math.max(0, Math.min(1, t));
      const cx = s.ax + abx * tc, cz = s.az + abz * tc;
      const dx = px - cx, dz = pz - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 > rr * rr) return null;
      const d = Math.sqrt(Math.max(d2, 1e-9));
      const push = rr - d;
      return { x: (dx / d) * push, z: (dz / d) * push };
    }

    /* 线段中段：只看垂直距离 */
    const len = Math.sqrt(len2);
    // 单位法线（垂直方向）
    const nx = -abz / len, nz = abx / len;
    // 点到直线的有符号距离（正 = 法线正侧）
    const signed = (px - s.ax) * nx + (pz - s.az) * nz;
    const dist = Math.abs(signed);
    if (dist > rr) return null;

    // 沿人所在的那一侧推出，推到刚好离开 rr
    const dir = signed >= 0 ? 1 : -1;
    const push = rr - dist;
    return { x: nx * dir * push, z: nz * dir * push };
  }

  /* 圆 vs 圆（门轴这种圆柱体）：返回推出向量 */
  function resolveCircleCircle(px, pz, r, c) {
    const dx = px - c.cx, dz = pz - c.cz;
    const rr = r + (c.r || 0.05);
    const d2 = dx * dx + dz * dz;
    if (d2 > rr * rr) return null;
    const d = Math.sqrt(Math.max(d2, 1e-9));
    const push = rr - d;
    return { x: (dx / d) * push, z: (dz / d) * push };
  }

  /* ---------------------------------------------------------------
     3. 房间边界 + 门外阳台
        核心思路：玩家在任何时候都只属于「房间」或「阳台」两个凸区域之一。
          · 房间：x ∈ [-hw+r, hw-r]，z ∈ [-hd+r, hd-r]（前墙当作实墙，
            门洞的穿越完全交给 sweepDoor 判断"能不能过"，这里不开口）
          · 走廊：x ∈ [-HALL_HW+r, HALL_HW-r]，z ∈ [hd+r, hd+HALL_D-r]
        区域由 z 坐标决定（pos.z > hd → 走廊），而不是由"门开没开"决定，
        这样门关着的时候站在走廊里也不会被错误地压回前墙内侧。
        唯一例外：门开着时，允许站在门洞厚度内（hd-r < z < hd+r）过渡，
        此时 x 被夹到门洞宽度内，避免卡在墙里。
     --------------------------------------------------------------- */
  function resolveRoomBounds(pos, r, doorOpen) {
    const hw = ROOM.w / 2, hd = ROOM.d / 2;
    const doorHW = (ctx.doorWidth || 1.7) / 2;
    const inGap = Math.abs(pos.x) <= doorHW - r * 0.5;

    /* 在门洞厚度这段"过渡带"里：只有开门时才允许停留 */
    const inSill = pos.z > hd - r && pos.z < hd + r;

    if (inSill) {
      if (!doorOpen || !inGap) {
        // 门关着（或人不在门洞宽度内）→ 从哪边来的推回哪边
        pos.z = pos.z >= hd ? hd + r : hd - r;
      } else {
        pos.x = Math.max(-doorHW + r * 0.5, Math.min(pos.x, doorHW - r * 0.5));
      }
      return;
    }

    if (pos.z > hd) {
      /* ---- 阳台区域（栏杆位置，不算衣服穿模）---- */
      pos.z = Math.min(pos.z, hd + HALL_D - r);
      pos.x = Math.max(-HALL_HW + r + 0.05, Math.min(pos.x, HALL_HW - r - 0.05));
      return;
    }

    /* ---- 加建翼：主卧右墙 → 门洞 → 咖啡厅 / 卫生间 ----
       与阳台同样的"两个凸区域 + 过渡带"思路：
         · x <= hw - r        → 主卧
         · hw - r < x < x0 + r → 墙厚过渡带：只允许在两个门洞的 z 范围内
         · x >= x0 + r        → 翼内（夹到翼的矩形） */
    /* ---- 房间区域：四面墙，前墙永远是实墙 ---- */
    pos.x = Math.max(-hw + r, Math.min(pos.x, hw - r));
    pos.z = Math.max(-hd + r, Math.min(pos.z, hd - r));
  }

  /* ---------------------------------------------------------------
     4. 主入口：把玩家位置修正到合法位置
        · 静态家具：圆 vs AABB 推出（可以贴着走）
        · 门：用"上一步位置 → 目标位置"做扫掠检测，
          只有整段都合法才允许通过，避免速度大时穿透
     --------------------------------------------------------------- */

  function resolve(pos, doorApi) {
    if (!built) build();

    const doorOpen = doorApi ? (doorApi.state.open || doorApi.state.busy) : true;

    // 迭代 3 次：多件家具贴着时，一次推出可能又撞到别的
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;

      for (const b of boxes) {
        if (b.holder && !b.holder.visible) continue;
        const p = resolveCircleAABB(pos.x, pos.z, PLAYER_R, b);
        if (p) {
          pos.x += p.x; pos.z += p.z;
          moved = true;
        }
      }

      // 动态障碍（门扇 / 门轴）
      if (doorApi) {
        const barriers = doorApi.getBarriers();
        for (const bar of barriers) {
          if (bar.type === 'aabb') {
            const p = resolveCircleAABB(pos.x, pos.z, PLAYER_R, bar);
            if (p) { pos.x += p.x; pos.z += p.z; moved = true; }
          } else if (bar.type === 'seg') {
            const p = resolveCircleSegment(pos.x, pos.z, PLAYER_R, bar);
            if (p) { pos.x += p.x; pos.z += p.z; moved = true; }
          } else if (bar.type === 'circle') {
            const p = resolveCircleCircle(pos.x, pos.z, PLAYER_R, bar);
            if (p) { pos.x += p.x; pos.z += p.z; moved = true; }
          }
        }
      }

      resolveRoomBounds(pos, PLAYER_R, doorOpen);

      if (!moved) break;
    }

    return pos;
  }

  /* ---------------------------------------------------------------
     4b. 带扫掠的移动：fp 用这个才能真正挡住"穿过门洞"
         prev 是走动前的位置，target 是走动后的位置。
         如果 prev 和 target 分处前墙两侧，且门没开（或不在门洞宽度内），
         就把目标点压回到前墙内侧；门开着但人不在门洞宽度内也一样。
     --------------------------------------------------------------- */
  function sweepDoor(prev, target, doorApi) {
    const hd = ROOM.d / 2;
    const doorHW = (ctx.doorWidth || 1.7) / 2;
    const doorOpen = doorApi ? doorApi.state.open : false;
    const passable = doorOpen && Math.abs(prev.x) < doorHW - PLAYER_R * 0.5;

    // 从房间侧往门外走（含"直接一步跳到阳台"的大步长情况）
    if (prev.z < hd && target.z >= hd) {
      if (!passable) target.z = hd - PLAYER_R;
    }
    // 从阳台侧往房间走
    else if (prev.z >= hd && target.z < hd) {
      if (!passable) target.z = hd + PLAYER_R;
    }
  }

  /* ---------------------------------------------------------------
     5. 检测某点是否被家具占用（用于出生点校验）
        ignore: 可选，跳过某个 holder（放下家具时别被自己挡住）
     --------------------------------------------------------------- */
  function isBlocked(x, z, r = PLAYER_R, ignore = null) {
    if (!built) build();
    for (const b of boxes) {
      if (ignore && b.holder === ignore) continue;
      const p = resolveCircleAABB(x, z, r, b);
      if (p) return b.tag;
    }
    return null;
  }

  /** 重建全部碰撞盒（家具被搬动/缩放/拿在手上后调用） */
  function refresh() { return build(); }

  /* ---------------------------------------------------------------
     5b. 某点是否落在「可站的地板」上（不含家具判断）
         和 resolveRoomBounds 用的是同一套区域定义：
           · 主卧地板：x ∈ [-hw+r, hw-r]，z ∈ [-hd, hd-r]
           · 门洞过渡带：z ∈ (hd-r, hd+r)，只有门开着才允许
           · 门外走廊：x ∈ [-HALL_HW+r, HALL_HW-r]，z ∈ [hd, hd+HALL_D-r]
         窗外绿地、窗外地面、墙外一律 false —— 传送落点环据此判断是否显示。
     --------------------------------------------------------------- */
  function isInside(x, z, doorOpen) {
    const hw = ROOM.w / 2, hd = ROOM.d / 2, r = PLAYER_R;
    const doorHW = (ctx.doorWidth || 1.7) / 2;

    if (z > hd - r) {
      if (z < hd + r) {                                   // 门洞厚度
        return !!doorOpen && Math.abs(x) <= doorHW - r * 0.5;
      }
      return Math.abs(x) <= HALL_HW - r && z <= hd + HALL_D - r;   // 走廊
    }
    return Math.abs(x) <= hw - r && z >= -hd + r;          // 主卧地板
  }

  /* 调试：可视化所有碰撞盒 */
  function debugMeshes() {
    const g = new THREE.Group();
    g.name = '__collisionDebug';
    for (const b of boxes) {
      const w = b.maxX - b.minX, d = b.maxZ - b.minZ;
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.02, d),
        new THREE.MeshBasicMaterial({ color: 0xff3d7a, transparent: true, opacity: 0.35 })
      );
      m.position.set((b.minX + b.maxX) / 2, b.maxY + 0.01, (b.minZ + b.maxZ) / 2);
      g.add(m);
    }
    return g;
  }

  return {
    build,
    refresh,
    resolve,
    sweepDoor,
    isBlocked,
    isInside,
    debugMeshes,
    get boxes() { return boxes; },
    PLAYER_R,
    get count() { return boxes.length; },
  };
}
