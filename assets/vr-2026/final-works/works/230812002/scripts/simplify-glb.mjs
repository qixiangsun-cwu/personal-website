/**
 * simplify-glb.mjs —— 零依赖 GLB 减面（顶点聚类 / vertex clustering）
 *
 * 针对 character/ 下三尊 150 万面的静态角色立像：
 *   - 把 POSITION 量化到空间网格，同格顶点合并（位置 / 法线 / UV 取平均）
 *   - key 里带上粗粒度 UV 分区，避免 UV 接缝两侧被错误合并导致贴图撕裂
 *   - 剔除退化三角形与重复三角形，重建索引
 *   - 贴图 bufferView 原样保留，只重排 BIN 偏移
 *
 * 用法：node scripts/simplify-glb.mjs <in.glb> <out.glb> [grid=128] [uvGrid=16]
 */
import fs from 'node:fs';

const [, , inPath, outPath, gridArg, uvArg] = process.argv;
if (!inPath || !outPath) {
  console.error('用法: node scripts/simplify-glb.mjs <in.glb> <out.glb> [grid] [uvGrid]');
  process.exit(1);
}
const GRID = Number(gridArg || 128);
const UVGRID = Number(uvArg || 16);

const buf = fs.readFileSync(inPath);
if (buf.toString('ascii', 0, 4) !== 'glTF') throw new Error('不是 GLB 文件');
if (buf.readUInt32LE(4) !== 2) throw new Error('仅支持 glTF 2.0');

/* ---------- 1. 拆 chunk ---------- */
const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
let p = 20 + jsonLen;
let bin = null;
while (p + 8 <= buf.length) {
  const len = buf.readUInt32LE(p);
  const type = buf.toString('ascii', p + 4, p + 8);
  if (type === 'BIN\0') bin = buf.subarray(p + 8, p + 8 + len);
  p += 8 + len;
}
if (!bin) throw new Error('缺少 BIN chunk');

/* ---------- 2. accessor 读取（兼容 byteStride 交错） ---------- */
const NUM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const ESZ = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const READ = {
  5120: o => bin.readInt8(o),
  5121: o => bin.readUInt8(o),
  5122: o => bin.readInt16LE(o),
  5123: o => bin.readUInt16LE(o),
  5125: o => bin.readUInt32LE(o),
  5126: o => bin.readFloatLE(o),
};

function readAccessor(idx) {
  const a = json.accessors[idx];
  const bv = json.bufferViews[a.bufferView];
  const n = NUM[a.type];
  const esz = ESZ[a.componentType];
  const stride = bv.byteStride || esz * n;
  const base = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const read = READ[a.componentType];
  if (!read) throw new Error('未知 componentType ' + a.componentType);
  const out = new Float64Array(a.count * n);
  for (let i = 0; i < a.count; i++) {
    for (let k = 0; k < n; k++) out[i * n + k] = read(base + i * stride + k * esz);
  }
  return out;
}

const mesh = json.meshes[0];
const prim = mesh.primitives[0];
const posAcc = prim.attributes.POSITION;
const nrmAcc = prim.attributes.NORMAL;
const uvAcc = prim.attributes.TEXCOORD_0;
const idxAcc = prim.indices;
if (posAcc == null || idxAcc == null) throw new Error('缺少 POSITION / indices');

const pos = readAccessor(posAcc);
const nrm = nrmAcc != null ? readAccessor(nrmAcc) : null;
const uv = uvAcc != null ? readAccessor(uvAcc) : null;
const idx = readAccessor(idxAcc);
const vCount = json.accessors[posAcc].count;
console.log(`读入 ${inPath}: ${vCount} 顶点 / ${idx.length / 3} 三角形`);

/* ---------- 3. 顶点聚类 ---------- */
const mn = json.accessors[posAcc].min || [0, 0, 0];
const mx = json.accessors[posAcc].max || [1, 1, 1];
const span = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
const scale = GRID / span;

const map = new Map();
const nPos = [], nNrm = [], nUv = [], cnt = [];
const remap = new Uint32Array(vCount);

for (let i = 0; i < vCount; i++) {
  const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
  const qx = Math.floor((x - mn[0]) * scale);
  const qy = Math.floor((y - mn[1]) * scale);
  const qz = Math.floor((z - mn[2]) * scale);
  let qu = 0, qv = 0, u = 0, v = 0;
  if (uv) {
    u = uv[i * 2]; v = uv[i * 2 + 1];
    qu = Math.floor(u * UVGRID); qv = Math.floor(v * UVGRID);
  }
  const key = `${qx},${qy},${qz},${qu},${qv}`;
  let ni = map.get(key);
  if (ni === undefined) {
    ni = cnt.length;
    map.set(key, ni);
    nPos.push(0, 0, 0);
    nNrm.push(0, 0, 0);
    nUv.push(0, 0);
    cnt.push(0);
  }
  nPos[ni * 3] += x; nPos[ni * 3 + 1] += y; nPos[ni * 3 + 2] += z;
  if (nrm) { nNrm[ni * 3] += nrm[i * 3]; nNrm[ni * 3 + 1] += nrm[i * 3 + 1]; nNrm[ni * 3 + 2] += nrm[i * 3 + 2]; }
  if (uv) { nUv[ni * 2] += u; nUv[ni * 2 + 1] += v; }
  cnt[ni]++;
  remap[i] = ni;
}

const NV = cnt.length;
const newPos = new Float32Array(NV * 3);
const newNrm = new Float32Array(NV * 3);
const newUv = uv ? new Float32Array(NV * 2) : null;
const minMax = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];

for (let i = 0; i < NV; i++) {
  const c = cnt[i];
  for (let k = 0; k < 3; k++) {
    newPos[i * 3 + k] = nPos[i * 3 + k] / c;
    minMax[0][k] = Math.min(minMax[0][k], newPos[i * 3 + k]);
    minMax[1][k] = Math.max(minMax[1][k], newPos[i * 3 + k]);
  }
  let nx = 0, ny = 0, nz = 1;
  if (nrm) {
    nx = nNrm[i * 3] / c; ny = nNrm[i * 3 + 1] / c; nz = nNrm[i * 3 + 2] / c;
  }
  const l = Math.hypot(nx, ny, nz) || 1;
  newNrm[i * 3] = nx / l; newNrm[i * 3 + 1] = ny / l; newNrm[i * 3 + 2] = nz / l;
  if (newUv) { newUv[i * 2] = nUv[i * 2] / c; newUv[i * 2 + 1] = nUv[i * 2 + 1] / c; }
}

/* ---------- 4. 重建三角形（去退化 + 去重） ---------- */
const seen = new Set();
const outIdx = [];
for (let t = 0; t < idx.length; t += 3) {
  const a = remap[idx[t]], b = remap[idx[t + 1]], c = remap[idx[t + 2]];
  if (a === b || b === c || a === c) continue;
  const lo = Math.min(a, b, c), hi = Math.max(a, b, c);
  const mid = a + b + c - lo - hi;
  const key = (lo * NV + mid) * NV + hi;   // NV < ~2e5 → < 8e15，仍在安全整数内
  if (seen.has(key)) continue;
  seen.add(key);
  outIdx.push(a, b, c);
}
const newIndex = new Uint32Array(outIdx);
console.log(`  → ${NV} 顶点 / ${newIndex.length / 3} 三角形  (压缩 ${(idx.length / newIndex.length).toFixed(1)}×)`);

/* ---------- 5. 重排 BIN，重写 JSON ---------- */
const outJson = JSON.parse(JSON.stringify(json));
const pieces = [];
let off = 0;
function align() {
  const pad = (4 - (off % 4)) % 4;
  if (pad) { pieces.push(Buffer.alloc(pad)); off += pad; }
}
function place(arr, bvIdx) {
  align();
  const b = Buffer.isBuffer(arr)
    ? arr
    : Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
  pieces.push(b);
  outJson.bufferViews[bvIdx].byteOffset = off;
  outJson.bufferViews[bvIdx].byteLength = b.length;
  delete outJson.bufferViews[bvIdx].byteStride;
  off += b.length;
}

place(newPos, json.accessors[posAcc].bufferView);
if (nrm) place(newNrm, json.accessors[nrmAcc].bufferView);
if (uv) place(newUv, json.accessors[uvAcc].bufferView);
place(newIndex, json.accessors[idxAcc].bufferView);

// 贴图及其余 bufferView：原样搬过去
const geoBV = new Set(
  [posAcc, nrmAcc, uvAcc, idxAcc]
    .filter(a => a != null)
    .map(a => json.accessors[a].bufferView)
);
for (let i = 0; i < json.bufferViews.length; i++) {
  if (geoBV.has(i)) continue;
  const bv0 = json.bufferViews[i];
  const old = bin.subarray(bv0.byteOffset || 0, (bv0.byteOffset || 0) + bv0.byteLength);
  place(Buffer.from(old), i);
}

outJson.accessors[posAcc].count = NV;
outJson.accessors[posAcc].min = minMax[0];
outJson.accessors[posAcc].max = minMax[1];
if (nrmAcc != null) outJson.accessors[nrmAcc].count = NV;
if (uvAcc != null) outJson.accessors[uvAcc].count = NV;
outJson.accessors[idxAcc].count = newIndex.length;
outJson.buffers[0].byteLength = off;

/*
 * 顶点聚类会合并切线空间，normalTexture 的采样随之错位（表现为满身白色裂纹）。
 * 原始材质是卡通塑料质感，去掉法线贴图几乎无损，比"面数达标但表面碎了"更可取。
 * 需要保留时去掉 --no-normal 即可。
 */
if (process.argv.includes('--no-normal')) {
  let removed = 0;
  for (const m of outJson.materials || []) {
    if (m.normalTexture) { delete m.normalTexture; removed++; }
  }
  console.log(`  → 已移除 ${removed} 个材质的 normalTexture（避免聚类后切线错位）`);
}

/* ---------- 6. 打包 GLB ---------- */
const jsonBuf = Buffer.from(JSON.stringify(outJson), 'utf8');
const jpad = (4 - (jsonBuf.length % 4)) % 4;
const jsonChunk = Buffer.concat([jsonBuf, Buffer.alloc(jpad, 0x20)]);
align();
const binBuf = Buffer.concat(pieces);
const total = 12 + 8 + jsonChunk.length + 8 + binBuf.length;
const out = Buffer.alloc(total);
out.write('glTF', 0, 'ascii');
out.writeUInt32LE(2, 4);
out.writeUInt32LE(total, 8);
out.writeUInt32LE(jsonChunk.length, 12);
out.write('JSON', 16, 'ascii');
jsonChunk.copy(out, 20);
const bo = 20 + jsonChunk.length;
out.writeUInt32LE(binBuf.length, bo);
out.write('BIN\0', bo + 4, 'ascii');
binBuf.copy(out, bo + 8);

fs.writeFileSync(outPath, out);
console.log(`  → ${outPath}  ${(buf.length / 1048576).toFixed(1)}MB → ${(out.length / 1048576).toFixed(1)}MB`);
