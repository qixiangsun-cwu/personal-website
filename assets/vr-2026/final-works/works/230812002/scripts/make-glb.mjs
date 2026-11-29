/**
 * make-glb.mjs —— 生成 gallery 用的 GLB 资产：青铜器《回响》
 * 纯 Node 手写 glTF 2.0 二进制容器（无需任何外部依赖），
 * 输出 assets/models/bronze_vessel.glb
 *
 * 运行： node scripts/make-glb.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(__dirname, '../assets/models/bronze_vessel.glb');

// ---------- 1. 旋成体轮廓（r, y），自下而上 ----------
const PROFILE = [
  [0.160, 0.000], [0.205, 0.012], [0.262, 0.052], [0.312, 0.124],
  [0.352, 0.232], [0.382, 0.360], [0.396, 0.500], [0.386, 0.630],
  [0.348, 0.742], [0.286, 0.828], [0.216, 0.888], [0.175, 0.936],
  [0.181, 0.972], [0.212, 0.998],
];
const SEG = 72;

const positions = [];
const indices = [];

const ringStart = [];
for (const [r, y] of PROFILE) {
  ringStart.push(positions.length / 3);
  for (let j = 0; j < SEG; j++) {
    const a = (j / SEG) * Math.PI * 2;
    positions.push(r * Math.cos(a), y, r * Math.sin(a));
  }
}
// 底盖
const bottomCenter = positions.length / 3;
positions.push(0, PROFILE[0][1], 0);
// 顶盖（微微隆起）
const topCenter = positions.length / 3;
positions.push(0, PROFILE[PROFILE.length - 1][1] + 0.012, 0);

// 侧面四边形
for (let i = 0; i < PROFILE.length - 1; i++) {
  const a0 = ringStart[i], b0 = ringStart[i + 1];
  for (let j = 0; j < SEG; j++) {
    const j2 = (j + 1) % SEG;
    const a = a0 + j, b = a0 + j2, c = b0 + j2, d = b0 + j;
    indices.push(a, d, b, b, d, c);
  }
}
// 底盖（法线朝下 -> 反向绕序）
const firstRing = ringStart[0];
for (let j = 0; j < SEG; j++) {
  const j2 = (j + 1) % SEG;
  indices.push(bottomCenter, firstRing + j, firstRing + j2);
}
// 顶盖
const lastRing = ringStart[PROFILE.length - 1];
for (let j = 0; j < SEG; j++) {
  const j2 = (j + 1) % SEG;
  indices.push(topCenter, lastRing + j2, lastRing + j);
}

// ---------- 1.5 修正绕序：保证面朝外 ----------
{
  const faceNormal = (i) => {
    const ia = indices[i] * 3, ib = indices[i + 1] * 3, ic = indices[i + 2] * 3;
    const ax = positions[ib] - positions[ia], ay = positions[ib + 1] - positions[ia + 1], az = positions[ib + 2] - positions[ia + 2];
    const bx = positions[ic] - positions[ia], by = positions[ic + 1] - positions[ia + 1], bz = positions[ic + 2] - positions[ia + 2];
    return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
  };
  // 取第一段侧面四边形的一个三角形做参考
  const n = faceNormal(0);
  const c = [
    (positions[indices[0] * 3] + positions[indices[1] * 3] + positions[indices[2] * 3]) / 3,
    0,
    (positions[indices[0] * 3 + 2] + positions[indices[1] * 3 + 2] + positions[indices[2] * 3 + 2]) / 3,
  ];
  const outward = n[0] * c[0] + n[2] * c[2];
  if (outward < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const t = indices[i + 1]; indices[i + 1] = indices[i + 2]; indices[i + 2] = t;
    }
  }
}

// ---------- 2. 平滑法线 ----------
const normals = new Float32Array(positions.length);
for (let i = 0; i < indices.length; i += 3) {
  const ia = indices[i] * 3, ib = indices[i + 1] * 3, ic = indices[i + 2] * 3;
  const ax = positions[ib] - positions[ia], ay = positions[ib + 1] - positions[ia + 1], az = positions[ib + 2] - positions[ia + 2];
  const bx = positions[ic] - positions[ia], by = positions[ic + 1] - positions[ia + 1], bz = positions[ic + 2] - positions[ia + 2];
  const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
  normals[ia] += nx; normals[ia + 1] += ny; normals[ia + 2] += nz;
  normals[ib] += nx; normals[ib + 1] += ny; normals[ib + 2] += nz;
  normals[ic] += nx; normals[ic + 1] += ny; normals[ic + 2] += nz;
}
for (let i = 0; i < normals.length; i += 3) {
  const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
  normals[i] /= l; normals[i + 1] /= l; normals[i + 2] /= l;
}
// 顶/底盖法线硬修正
{
  const bi = bottomCenter * 3;
  normals[bi] = 0; normals[bi + 1] = -1; normals[bi + 2] = 0;
  const ti = topCenter * 3;
  normals[ti] = 0; normals[ti + 1] = 1; normals[ti + 2] = 0;
}

// ---------- 3. 二进制缓冲 ----------
const posArr = new Float32Array(positions);
const nrmArr = normals;
const idxArr = new Uint16Array(indices);

const pad4 = (n) => (n + 3) & ~3;
const posBytes = posArr.byteLength;
const nrmBytes = nrmArr.byteLength;
const idxBytes = idxArr.byteLength;
const posOffset = 0;
const nrmOffset = pad4(posOffset + posBytes);
const idxOffset = pad4(nrmOffset + nrmBytes);
const binLength = pad4(idxOffset + idxBytes);

const bin = Buffer.alloc(binLength);
Buffer.from(posArr.buffer, posArr.byteOffset, posBytes).copy(bin, posOffset);
Buffer.from(nrmArr.buffer, nrmArr.byteOffset, nrmBytes).copy(bin, nrmOffset);
Buffer.from(idxArr.buffer, idxArr.byteOffset, idxBytes).copy(bin, idxOffset);

// 包围盒
let minX = Infinity, minY = Infinity, minZ = Infinity;
let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
for (let i = 0; i < posArr.length; i += 3) {
  minX = Math.min(minX, posArr[i]); maxX = Math.max(maxX, posArr[i]);
  minY = Math.min(minY, posArr[i + 1]); maxY = Math.max(maxY, posArr[i + 1]);
  minZ = Math.min(minZ, posArr[i + 2]); maxZ = Math.max(maxZ, posArr[i + 2]);
}

const json = {
  asset: { version: '2.0', generator: 'GalleryForge/make-glb.mjs (hand-written glTF 2.0)' },
  scene: 0,
  scenes: [{ name: 'BronzeVessel', nodes: [0] }],
  nodes: [{ name: 'BronzeVessel_Echo', mesh: 0, translation: [0, 0, 0] }],
  meshes: [{
    name: 'VesselMesh',
    primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0, mode: 4 }],
  }],
  materials: [{
    name: 'AgedBronze',
    pbrMetallicRoughness: {
      baseColorFactor: [0.52, 0.373, 0.216, 1.0],
      metallicFactor: 1.0,
      roughnessFactor: 0.34,
    },
    doubleSided: false,
  }],
  accessors: [
    { bufferView: 0, componentType: 5126, count: posArr.length / 3, type: 'VEC3', min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
    { bufferView: 1, componentType: 5126, count: nrmArr.length / 3, type: 'VEC3' },
    { bufferView: 2, componentType: 5123, count: idxArr.length, type: 'SCALAR' },
  ],
  bufferViews: [
    { buffer: 0, byteOffset: posOffset, byteLength: posBytes, target: 34962 },
    { buffer: 0, byteOffset: nrmOffset, byteLength: nrmBytes, target: 34962 },
    { buffer: 0, byteOffset: idxOffset, byteLength: idxBytes, target: 34963 },
  ],
  buffers: [{ byteLength: binLength }],
};

let jsonStr = JSON.stringify(json);
while (jsonStr.length % 4 !== 0) jsonStr += ' ';
const jsonBuf = Buffer.from(jsonStr, 'utf8');

const header = Buffer.alloc(12);
header.write('glTF', 0, 'ascii');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + bin.length, 8);

const jsonHeader = Buffer.alloc(8);
jsonHeader.writeUInt32LE(jsonBuf.length, 0);
jsonHeader.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(bin.length, 0);
binHeader.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, Buffer.concat([header, jsonHeader, jsonBuf, binHeader, bin]));

console.log(`✔ ${OUT}`);
console.log(`  vertices=${posArr.length / 3}  triangles=${idxArr.length / 3}  bytes=${(12 + 8 + jsonBuf.length + 8 + bin.length)}`);
