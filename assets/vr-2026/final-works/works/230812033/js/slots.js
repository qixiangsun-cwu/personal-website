/* =====================================================================
   Dream Room · 桌面插槽（Slots）
   ---------------------------------------------------------------------
   要解决的问题
     家具拿下来之后只能落回地面，回不到桌面 —— 因为"桌面高度"这件事
     在旧代码里根本不存在，只有两个写死的插槽。

   做法：不手写坐标，全部从"初始摆放的真实位置"反算
     ① 找台面：标签像 桌 / 柜 / 台 / 架 / 几 的家具，向下打 5 条射线
        取命中高度中位数（避开柜面上的花瓶、电视这种凸起），
        5 个采样点高差 > 12cm 就认为"不是平面"，不算台面。
     ② 找台面上的小件：包围盒底面贴在台面（±14cm）且水平落在台面范围内
        → 为它生成一个插槽，插槽点是它的"底面中心"（世界坐标 → 宿主局部坐标）。
     ③ 空台面（没有任何小件）：中心正上方没有遮挡时，补一个"自由槽"，
        任何小件都能放。
     ④ 授权按"尺寸"不按名字：最长边 ≤0.9m 且高 ≤0.78m 才算小件，
        可以进任意空槽 —— 既能 1:1 还原原位，也允许把玩具放到书桌。
     ⑤ 占用表：谁在哪个槽里，拿起即腾空、放下即占位；
        插槽被占时不会两个人叠在一起。

   为什么用"底面中心"当锚点
     grab.js 落位公式是 position = 落点 - bottomOff，落点即"底面中心"，
     两边定义一致，放回去误差在 1cm 以内。
   ===================================================================== */
import * as THREE from 'three';

const HOST_RE = /桌|柜|台|架|几/;
/* 排除：沙发/椅子/床体/衣帽架这些"不是台面"的，以及电视柜（顶上是电视）。
   注意不能只写"床"—— 床头柜也含"床"字，它是正经台面。 */
const HOST_SKIP = /电视|沙发|椅|凳|衣帽|双人床|床架|床尾|灯|植物|盆栽|绿植|照片|挂/;
const TOP_MIN = 0.28, TOP_MAX = 1.30;      // 台面高度合理区间
const FLAT_TOL = 0.12;                     // 5 个采样点的高差上限（不是平面就放弃）
const SIT_GAP = 0.14;                      // 小件底面与台面的贴合容差
const ITEM_MAX = 0.90, ITEM_H = 0.78;      // 能上台面的最大尺寸

/* 有些小件模型的"正面"天生朝着墙（书堆的彩色封面朝东墙），
   放回原位虽然和初始一致，但怎么看都是背对房间。
   这里把它原地调过来：绕**竖直轴**（Y）转，不是 Z —— 绕 Z 转 180° 会把书上下颠倒。
   旋转后重新对齐包围盒水平中心，物件不会挪窝。 */
const YAW_FIX = { 'furn_Book_03': Math.PI };

export function createSlots({ room }) {
  const hosts = [];          // { holder, label, top, box }
  const list = [];           // 插槽
  const onHost = new Map();  // item holder -> slot

  const _ray = new THREE.Raycaster();
  const _down = new THREE.Vector3(0, -1, 0);
  const _v = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();

  /** 取节点在**世界坐标**下的偏航角（父子层级不同也能正确相减） */
  function worldYaw(o) {
    o.getWorldQuaternion(_q);
    _e.setFromQuaternion(_q, 'YXZ');
    return _e.y;
  }

  /* ---------- 朝向修正：把"背对房间"的小件原地转过来 ---------- */
  function applyYawFix() {
    let changed = false;
    for (const name of Object.keys(YAW_FIX)) {
      const o = room.getObjectByName(name);
      if (!o || (o.userData && o.userData.__yawFixed)) continue;
      room.updateMatrixWorld(true);
      const c0 = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
      o.rotation.y += YAW_FIX[name];
      room.updateMatrixWorld(true);
      const c1 = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
      // 绕自身中心转：把位移换算回父级局部坐标再补上，物件不会平移
      const dp = new THREE.Vector3(c0.x - c1.x, 0, c0.z - c1.z);
      if (o.parent) dp.applyQuaternion(o.parent.getWorldQuaternion(_q).invert());
      o.position.add(dp);
      if (o.userData) o.userData.__yawFixed = true;
      room.updateMatrixWorld(true);
      changed = true;
    }
    return changed;
  }

  /* ---------- 台面测量：矩形 + 顶面高度 ---------- */
  /**
   * @param force true = 首次建槽（无条件接受）
   *   刷新时如果尺寸没变、但量出来的高度差 > 6cm，多半是"台面上刚好摆了个
   *   大件把采样点抬高了"，这时保留旧值，否则插槽会浮到那件东西上面去。
   */
  function measure(host, force) {
    const box = new THREE.Box3().setFromObject(host.holder);
    if (box.isEmpty()) return false;
    const top = sampleTop(host.holder, box);
    if (top == null) return false;
    const scaled = Math.abs(host.holder.scale.x - host.scaleAt) > 1e-3;
    if (!force && !scaled && Math.abs(top - host.top) > 0.06) {
      host.box.copy(box);          // 尺寸变了（被搬动）就更新矩形，高度保持
      return true;
    }
    host.box.copy(box);
    host.top = top;
    host.scaleAt = host.holder.scale.x;
    return true;
  }

  /**
   * 家具被搬动 / 缩放之后，台面矩形和高度都变了 —— 重新采样。
   * 不刷新的话，"指着桌子放东西"会按旧位置判定，出现"指到了却没反应"。
   */
  function refresh() {
    room.updateMatrixWorld(true);
    for (const h of hosts) {
      if (!measure(h)) continue;
      for (const s of list) {
        if (s.host !== h.holder) continue;
        // 台面高度变了，插槽的世界高度跟着走（局部 x/z 不变）
        s.offset.y = h.holder.worldToLocal(new THREE.Vector3(0, h.top, 0)).y;
      }
    }
  }

  /** 参与射线的网格（跳过假阴影 / Sprite）。
      Sprite.raycast 需要 raycaster.camera，这里没有相机 ——
      一旦遍历到灯罩光晕那种 Sprite 就会抛错，所以只收 Mesh。 */
  function meshesOf(holder) {
    const out = [];
    holder.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      if (o.userData && o.userData.__isShadow) return;
      out.push(o);
    });
    return out;
  }

  /** 台面高度：向下打射线取中位数 */
  function sampleTop(holder, box) {
    const size = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const samples = [[0, 0], [-0.3, 0], [0.3, 0], [0, -0.3], [0, 0.3]];
    const meshes = meshesOf(holder);
    const ys = [];
    for (const [ox, oz] of samples) {
      _v.set(c.x + ox * size.x, box.max.y + 0.45, c.z + oz * size.z);
      _ray.set(_v, _down);
      _ray.far = 1.4;
      const h = _ray.intersectObjects(meshes, false)[0];
      if (h) ys.push(h.point.y);
    }
    if (ys.length < 4) return null;
    ys.sort((a, b) => a - b);
    const med = ys[Math.floor(ys.length / 2)];
    /* 最多容忍 1 个采样点落在别的层面上（柜面上的花瓶、书堆），
       剩下至少 4 个点高度一致才认作"台面" */
    const same = ys.filter((y) => Math.abs(y - med) <= FLAT_TOL);
    if (same.length < 4) return null;
    return med;
  }

  /** 台面正上方有没有东西挡着（花瓶、摆件）= 不能当自由槽 */
  function blockedAbove(holder, top, x, z) {
    _v.set(x, top + 0.75, z);
    _ray.set(_v, _down);
    _ray.far = 1.6;
    const h = _ray.intersectObjects(meshesOf(holder), false).find((k) => (k.point.y - top) > 0.06);
    return !!h;
  }

  /** 短名：优先用中文标签，去掉和宿主重复的前缀（"书桌台灯" → "台灯"） */
  function shortLabel(holder, hostLabel) {
    let s = (holder.userData && holder.userData.__leLabel) || holder.name.replace(/^furn_/, '');
    if (hostLabel && s.startsWith(hostLabel) && s.length > hostLabel.length) {
      s = s.slice(hostLabel.length).trim();
    }
    return s;
  }

  function addSlot(host, item, px, pz, box) {
    const local = host.holder.worldToLocal(new THREE.Vector3(px, host.top, pz));
    const slot = {
      hostName: host.holder.name,
      host: host.holder,
      offset: local,
      yaw: item ? (worldYaw(item.holder) - worldYaw(host.holder)) : 0,
      yawWorld: item ? worldYaw(item.holder) : worldYaw(host.holder),
      label: host.label,
      /* 位置名：台灯位 / 显示器位 / 书位 / 空位 —— 界面和提示都用它，
         占着的物件被拿走后名字不变，位置感稳定 */
      spot: item ? shortLabel(item.holder, host.label) + '位' : '空位',
      preferred: item ? item.holder.name : null,
      occupant: item ? item.holder : null,
      free: !item,
      size: {
        w: box ? box.max.x - box.min.x : 0.2,
        d: box ? box.max.z - box.min.z : 0.2,
      },
    };
    list.push(slot);
    if (item) onHost.set(item.holder, slot);
    return slot;
  }

  /**
   * @param furniture grab.furniture：[{holder,label}]
   */
  function build(furniture) {
    hosts.length = 0; list.length = 0; onHost.clear();
    applyYawFix();               // ★ 先把朝向不对的小件原地转正，再反算插槽
    room.updateMatrixWorld(true);

    /* ① 台面 */
    for (const it of furniture) {
      const label = it.label || '';
      if (!HOST_RE.test(label) || HOST_SKIP.test(label)) continue;
      const box = new THREE.Box3().setFromObject(it.holder);
      if (box.isEmpty()) continue;
      const top = sampleTop(it.holder, box);
      if (top == null || top < TOP_MIN || top > TOP_MAX) continue;
      const sx = box.max.x - box.min.x, sz = box.max.z - box.min.z;
      if (sx < 0.3 || sz < 0.3) continue;
      hosts.push({ holder: it.holder, label, top, box, scaleAt: it.holder.scale.x });
    }

    /* ② 台面上的小件 */
    for (const it of furniture) {
      const b = new THREE.Box3().setFromObject(it.holder);
      if (b.isEmpty()) continue;
      const c = b.getCenter(new THREE.Vector3());
      let best = null, bestGap = SIT_GAP;
      for (const h of hosts) {
        if (h.holder === it.holder) continue;
        const gap = Math.abs(b.min.y - h.top);
        if (gap > bestGap) continue;
        if (c.x < h.box.min.x - 0.05 || c.x > h.box.max.x + 0.05) continue;
        if (c.z < h.box.min.z - 0.05 || c.z > h.box.max.z + 0.05) continue;
        best = h; bestGap = gap;
      }
      if (best) addSlot(best, it, c.x, c.z, b);
    }

    /* ③ 空台面补一个自由槽 */
    for (const h of hosts) {
      if (list.some((s) => s.host === h.holder)) continue;
      const c = h.box.getCenter(new THREE.Vector3());
      if (blockedAbove(h.holder, h.top, c.x, c.z)) continue;
      addSlot(h, null, c.x, c.z, null);
    }

    console.log('[插槽]', hosts.length, '个台面 →', list.length, '个插槽',
      list.map((s) => `${s.label}:${s.preferred ? s.preferred.slice(5) : '空'}`).join(' | '));
    return list;
  }

  /* ---------- 小件判定 ---------- */
  function canSit(size) {
    if (!size) return false;
    return Math.max(size.x, size.y, size.z) <= ITEM_MAX && size.y <= ITEM_H;
  }

  /* ---------- 占用 ---------- */
  function release(holder) {
    const s = onHost.get(holder);
    if (s && s.occupant === holder) s.occupant = null;
    onHost.delete(holder);
  }
  function occupy(slot, holder) {
    if (slot.occupant && slot.occupant !== holder) return false;
    slot.occupant = holder;
    onHost.set(holder, slot);
    return true;
  }
  function slotOf(holder) { return onHost.get(holder) || null; }
  function isFree(slot, holder) { return !slot.occupant || slot.occupant === holder; }

  /** 某个台面上正在摆着的东西（搬桌子时一起带走） */
  function followersOf(hostHolder) {
    const out = [];
    for (const s of list) {
      if (s.host === hostHolder && s.occupant) out.push(s.occupant);
    }
    return out;
  }

  /** 某张台面上的全部插槽（初始顺序） */
  function slotsOf(hostHolder) {
    return list.filter((s) => s.host === hostHolder);
  }

  /** 某张台面上离 (x,z) 最近的空槽；全占满返回 null。
      x/z 通常是"光标与台面的交点"—— 指着哪个槽就落哪个，转视角即可切换。 */
  function nearestFree(hostHolder, x, z, holder) {
    let best = null;
    for (const s of list) {
      if (s.host !== hostHolder) continue;
      if (s.occupant && s.occupant !== holder) continue;
      const p = s.host.localToWorld(s.offset.clone());
      const dh = Math.hypot(x - p.x, z - p.z);
      if (!best || dh < best.dh) best = { socket: s, point: p, dh };
    }
    return best;
  }

  /** 给界面用的一句话：书桌 · 台灯位 */
  function describe(slot) {
    return slot ? `${slot.label} · ${slot.spot}` : '';
  }

  return {
    build, refresh, list, hosts,
    canSit, release, occupy, slotOf, isFree, followersOf,
    slotsOf, nearestFree, describe,
    get count() { return list.length; },
  };
}
