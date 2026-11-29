import * as THREE from 'three';

export const LAYOUT = {
  spawn: { x: 0, y: 1.62, z: 22 },
  lake: { x: 0, z: -36, r: 11, waterY: 0.36 },
  puddle: { x: 7, z: 4, r: 3.4 },
  ancientTree: { x: -10, z: -6 },
  gate: { x: 0, z: -16 },
  altar: { x: 10, z: -30 },
  portal: { x: -14.5, z: -32 },
  island: { x: 9, y: 15, z: -62 },
  shore: { x: 0, z: -23.5 },
  mushroomGrove: { x: -8, z: 12 },
  flowerField: { x: 7, z: 4 }
};

export const PATH_POINTS = [
  [0, 24], [0, 18], [-1.6, 12], [-4, 5], [-2.5, -3],
  [-0.6, -10], [0, -16], [0, -21], [0, -24.5]
];

export const pathCurve = new THREE.CatmullRomCurve3(
  PATH_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
  false, 'catmullrom', 0.35
);

const pathSamples = pathCurve.getSpacedPoints(160);

export function distanceToPath(x, z) {
  let min = Infinity;
  for (let i = 0; i < pathSamples.length; i++) {
    const p = pathSamples[i];
    const dx = p.x - x, dz = p.z - z;
    const d = dx * dx + dz * dz;
    if (d < min) min = d;
  }
  return Math.sqrt(min);
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* 树干碰撞体（水平圆近似）：移动和瞬移时阻挡玩家，避免穿过树木 */
const TREE_COLLIDERS = [];

export function addTreeCollider(x, z, r) {
  TREE_COLLIDERS.push({ x, z, r });
}

export function collidesWithTree(x, z, pad = 0.3) {
  for (let i = 0; i < TREE_COLLIDERS.length; i++) {
    const c = TREE_COLLIDERS[i];
    const dx = x - c.x;
    const dz = z - c.z;
    const rr = c.r + pad;
    if (dx * dx + dz * dz < rr * rr) return true;
  }
  return false;
}

/* 动态阻挡体：由场景注册判定函数（如关闭的石门），可随机关状态变化 */
const BLOCKERS = [];

export function addBlocker(fn) {
  BLOCKERS.push(fn);
}

export function blockedBy(x, z) {
  for (let i = 0; i < BLOCKERS.length; i++) {
    if (BLOCKERS[i](x, z)) return true;
  }
  return false;
}

/* 地形高度：中部行走区域较平缓，远处起伏 */
export function terrainHeight(x, z) {
  const base = Math.sin(x * 0.075) * Math.cos(z * 0.058) * 0.9
    + Math.sin(x * 0.16 + z * 0.11) * 0.32;
  let k = 1;
  const dl = Math.hypot(x - LAYOUT.lake.x, z - LAYOUT.lake.z);
  k *= smooth(13, 32, dl);
  const pd = distanceToPath(x, z);
  k *= 0.18 + 0.82 * smooth(2.5, 8, pd);
  return base * k * 1.15;
}
