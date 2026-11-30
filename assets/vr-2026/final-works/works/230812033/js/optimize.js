/* =========================================================
   一键性能模式 —— 静态几何合批（Static Batching）
   ---------------------------------------------------------
   目标：把场景里大量「材质相同的小网格」合并成少数大网格，
        大幅降低 DrawCall，三角面数基本不变。

   三层处理：
     1) 家具内部合批：每件家具的多个子网格按材质合并 → 1~2 个网格，
        合并结果挂在原家具外壳（furn_xxx）内部，因此布局编辑器
        仍然可以整体拖动/旋转家具，行为完全不变。
     2) 房间静态层合批：墙体、天花、踢脚线、装饰画、摆件等
        不可交互的网格合并到 room 下。
     3) 阴影/门/透明物体全部排除，保持原有渲染顺序与交互。

   安全性：
     - 不删除任何原始网格，只置 visible=false + 关掉 raycast，
       关闭开关即可 100% 还原。
     - 透明材质（窗玻璃、灯罩发光）不参与合批，避免排序错乱。
     - 门（doorHinge 子树）不参与合批，开合动画不受影响。
   ========================================================= */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const KEEP_ATTRS = ['position', 'normal', 'uv'];

/* =========================================================
   顶点色合并（Vertex-Color Batching）
   ---------------------------------------------------------
   场景里有大量「纯色无贴图」的 Lambert / Basic 材质，颜色各不相同
   但着色模型完全一样。这类材质的差别只在颜色上，因此可以把颜色
   烘进顶点色，让它们共用同一个材质 → 几十个 DrawCall 合成一个。

   注意：material.color 在 three 内部已是 linear 工作空间的值，
   顶点色属性不做 sRGB 转换，因此直接写入即是正确结果。
   ========================================================= */
const VC_LAMBERT = '__vc_lambert__';
const VC_LAMBERT_FLAT = '__vc_lambert_flat__';
const VC_BASIC = '__vc_basic__';
const VC_BASIC_FLAT = '__vc_basic_flat__';

/** 判断材质能否用顶点色归并；能则返回桶名，否则 null */
function vertexColorBucket(m) {
  const isBasic = m.type === 'MeshBasicMaterial';
  const isLambert = m.type === 'MeshLambertMaterial';
  if (!isBasic && !isLambert) return null;
  if (m.map || m.transparent || m.vertexColors) return null;
  if (m.opacity < 1) return null;
  if (isLambert && m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.001) return null;
  if (m.side !== THREE.FrontSide) return null;      // 双面材质单独成桶
  const flat = !!m.flatShading;
  if (isLambert) return flat ? VC_LAMBERT_FLAT : VC_LAMBERT;
  return flat ? VC_BASIC_FLAT : VC_BASIC;
}

/** 给几何体写入统一顶点色（= 原材质颜色） */
function paintVertexColor(geo, color) {
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = color.r;
    arr[i * 3 + 1] = color.g;
    arr[i * 3 + 2] = color.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

/* ---------- 材质去重键：参数完全相同的材质才合并到同一批 ---------- */
function materialKey(m) {
  return [
    m.type,
    m.color ? m.color.getHex() : '',
    m.map ? m.map.uuid : '',
    m.emissive ? m.emissive.getHex() : '',
    m.emissiveIntensity !== undefined ? m.emissiveIntensity : '',
    m.opacity,
    m.side,
    m.depthWrite ? 1 : 0,
    m.vertexColors ? 1 : 0,
    m.transparent ? 1 : 0,
  ].join('|');
}

/* ---------- 是否可以让这个网格参与合批 ---------- */
function isBatchable(mesh) {
  if (!mesh.isMesh || mesh.isInstancedMesh) return false;
  if (mesh.userData.__isShadow || mesh.userData.__isBatch || mesh.userData.__noBatch) return false;
  // 可交互物体（门扇 / 门框）必须保持独立：合批后原始网格会被隐藏，射线就打不到了
  if (mesh.userData.__isDoor) return false;
  if (!mesh.geometry || !mesh.geometry.attributes.position) return false;
  // 自身或祖先链上隐藏的网格不能合并——合并块是可见的，会把隐藏墙/占位板"复活"
  for (let p = mesh; p; p = p.parent) {
    if (!p.visible) return false;
    if (p.name && /^door/i.test(p.name)) return false;   // 门（要开合动画）
  }
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const m of mats) {
    if (!m) return false;
    if (m.transparent) return false;        // 透明物体保持独立，避免排序错误
    if (m.isShaderMaterial) return false;
  }
  return true;
}

/* ---------- 转成「非索引 + 只保留 position/normal/uv」的统一格式 ---------- */
function normalizeGeometry(src) {
  const flat = src.index ? src.toNonIndexed() : src.clone();
  const out = new THREE.BufferGeometry();
  const n = flat.attributes.position.count;
  for (const name of KEEP_ATTRS) {
    const a = flat.attributes[name];
    if (a) {
      out.setAttribute(name, new THREE.BufferAttribute(a.array.slice(), a.itemSize, a.normalized));
    } else if (name === 'normal') {
      out.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    } else if (name === 'uv') {
      out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
  }
  return out;
}

/* ---------- 从非索引几何体里切出一段顶点（用于多材质网格按 group 拆分）---------- */
function sliceGeometry(flat, start, count) {
  const out = new THREE.BufferGeometry();
  for (const name of KEEP_ATTRS) {
    const a = flat.attributes[name];
    if (!a) continue;
    const s = start * a.itemSize;
    const e = (start + count) * a.itemSize;
    out.setAttribute(name, new THREE.BufferAttribute(a.array.slice(s, e), a.itemSize, a.normalized));
  }
  return out;
}

/* ---------- 把一个网格炸成「几何体 + 材质」片段（多材质按 group 拆开）---------- */
function explode(mesh, toParentMatrix) {
  const src = mesh.geometry;
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const hasGroups = src.groups && src.groups.length > 0;
  const pieces = [];

  /* 片段入桶：能用顶点色的进顶点色桶，其余按材质参数分组 */
  const push = (geo, mat) => {
    const vc = vertexColorBucket(mat);
    if (vc) {
      paintVertexColor(geo, mat.color);
      pieces.push({ geo, mat, key: vc });
    } else {
      pieces.push({ geo, mat, key: materialKey(mat) });
    }
  };

  if (!hasGroups) {
    const g = normalizeGeometry(src);
    g.applyMatrix4(toParentMatrix);
    push(g, mats[0]);
    return pieces;
  }

  // 多材质：先拉平，再按 group 的顶点范围切片
  const flat = src.index ? src.toNonIndexed() : src.clone();
  for (const grp of src.groups) {
    const mat = mats[grp.materialIndex] || mats[0];
    if (!mat || mat.transparent) continue;
    const g = sliceGeometry(flat, grp.start, grp.count);
    if (!g.attributes.position || g.attributes.position.count === 0) continue;
    // 补齐缺失属性，保证可合并
    const n = g.attributes.position.count;
    if (!g.attributes.normal) g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    g.applyMatrix4(toParentMatrix);
    push(g, mat);
  }
  return pieces;
}

/**
 * @param {{ THREE?: any, room: THREE.Object3D, onProgress?: (msg: string) => void }} ctx
 */
export function createOptimizer(ctx) {
  const room = ctx.room;
  const scene = ctx.scene || (room && room.parent && room.parent.isScene ? room.parent : null);
  const extraRoots = ctx.extraRoots || ['outdoorScenery', 'outdoorGround'];
  const onProgress = ctx.onProgress || (() => {});

  let enabled = false;
  let batches = [];        // { parent, mesh, originals: [], raycasts: Map }
  let lastStats = null;

  const parentInv = new THREE.Matrix4();

  /* 顶点色桶共用的材质（每种渲染模型只建一次） */
  const sharedMats = new Map();
  function sharedMaterialFor(key) {
    if (!sharedMats.has(key)) {
      const flat = /_flat/.test(key);
      let m = null;
      if (key === VC_LAMBERT || key === VC_LAMBERT_FLAT) {
        m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: flat });
      } else if (key === VC_BASIC || key === VC_BASIC_FLAT) {
        m = new THREE.MeshBasicMaterial({ vertexColors: true, flatShading: flat });
      }
      sharedMats.set(key, m);
    }
    return sharedMats.get(key);
  }

  /* 在某个父节点的局部空间里，把一批网格按材质合并 */
  function batchUnder(parent, items, tag) {
    if (!items.length) return 0;

    parent.updateWorldMatrix(true, false);
    parentInv.copy(parent.matrixWorld).invert();

    const buckets = new Map();    // matKey -> { mat, geos: [] }
    const originals = [];

    for (const mesh of items) {
      if (!isBatchable(mesh)) continue;
      mesh.updateWorldMatrix(true, false);
      const toParent = new THREE.Matrix4().copy(parentInv).multiply(mesh.matrixWorld);

      let pieces;
      try { pieces = explode(mesh, toParent); } catch (e) { continue; }

      let used = false;
      for (const p of pieces) {
        let b = buckets.get(p.key);
        if (!b) { b = { mat: p.mat, key: p.key, geos: [] }; buckets.set(p.key, b); }
        b.geos.push(p.geo);
        used = true;
      }
      if (used) {
        originals.push({ mesh, raycast: mesh.raycast, visible: mesh.visible });
      }
    }

    let made = 0;
    for (const [k, b] of buckets) {
      if (b.geos.length === 0) continue;
      let merged = null;
      try {
        merged = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
      } catch (e) {
        continue;   // 属性不一致等异常，放弃这一批，不影响整体
      }
      if (!merged) continue;
      merged.computeBoundingSphere();
      merged.computeBoundingBox();

      const m = new THREE.Mesh(merged, sharedMaterialFor(k) || b.mat);
      m.name = `__batch_${tag}_${made}`;
      m.userData.__isBatch = true;
      m.castShadow = false;
      m.receiveShadow = false;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      parent.add(m);
      made++;
    }

    if (originals.length) {
      // 原始网格隐藏（不删除，便于一键还原）
      for (const o of originals) {
        o.mesh.visible = false;
        o.mesh.raycast = () => {};
      }
      batches.push({ parent, tag, originals, added: made });
    }
    return made;
  }

  /* ---------- 开启 ---------- */
  function enable() {
    if (enabled) return lastStats;
    onProgress('正在合并家具网格…');

    // 第 1 层：家具内部合批（合并结果挂在各家具外壳内，仍可整体拖动）
    const holders = room.children.filter((c) => /^furn_/.test(c.name));
    for (const holder of holders) {
      const items = [];
      holder.traverse((o) => {
        if (o === holder) return;
        if (o.isMesh && !o.userData.__isShadow) items.push(o);
      });
      if (items.length >= 2) batchUnder(holder, items, holder.name);
    }

    // 第 2 层：房间静态层合批（墙体 / 天花 / 装饰 / 摆件）
    onProgress('正在合并静态环境…');
    const staticItems = [];
    const walk = (obj) => {
      if (obj !== room) {
        if (/^furn_/.test(obj.name)) return;      // 家具已单独处理
        if (/^door/i.test(obj.name)) return;       // 门保留
      }
      if (obj.isMesh) {
        if (isBatchable(obj)) staticItems.push(obj);
        return;
      }
      for (const c of obj.children) walk(c);
    };
    walk(room);
    batchUnder(room, staticItems, 'room');

    // 第 3 层：室外静态景物（远山 / 地面）——完全不可交互，合并收益很大
    onProgress('正在合并室外景物…');
    if (scene) {
      for (const name of extraRoots) {
        const root = scene.getObjectByName(name);
        if (!root) continue;
        const items = [];
        root.traverse((o) => { if (o.isMesh && isBatchable(o)) items.push(o); });
        if (items.length >= 2) batchUnder(scene, items, 'scene-' + name);
      }
    }

    enabled = true;
    lastStats = {
      batches: batches.length,
      mergedMeshes: batches.reduce((s, b) => s + b.added, 0),
      hiddenMeshes: batches.reduce((s, b) => s + b.originals.length, 0),
    };
    onProgress('');
    return lastStats;
  }

  /* ---------- 关闭：完整还原 ---------- */
  function disable() {
    if (!enabled) return;
    for (const b of batches) {
      // 移除合并网格并释放显存
      b.parent.children
        .filter((c) => c.userData && c.userData.__isBatch)
        .forEach((c) => {
          b.parent.remove(c);
          if (c.geometry) c.geometry.dispose();
        });
      for (const o of b.originals) {
        o.mesh.visible = true;
        if (o.raycast) o.mesh.raycast = o.raycast;
      }
    }
    batches = [];
    enabled = false;
    lastStats = null;
  }

  function toggle() {
    if (enabled) { disable(); return false; }
    enable();
    return true;
  }

  return {
    enable,
    disable,
    toggle,
    isOn: () => enabled,
    stats: () => lastStats,
  };
}
