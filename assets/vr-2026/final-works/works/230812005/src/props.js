import * as THREE from 'three';
import { noise2, noise3, fbm2, fbm3, ridged, ridged3 } from './noise.js';

/* ============================================================
   程序化模型资产库
   所有模型均由代码生成，无需外部资源文件；
   如需替换为 Blender 导出的 GLB，可直接替换 build 函数返回值。
   ============================================================ */

export const C = {
  ink: 0x24241f,
  paper: 0xf1e8d5,
  jade: 0x2e6b58,
  jadeDeep: 0x1d4a3c,
  cinnabar: 0xb23a2f,
  cinnabarL: 0xd0574a,
  gold: 0xc9a227,
  wood: 0x8a5a35,
  woodD: 0x5e3a22,
  tile: 0x2b2f30,
  wall: 0xe8e0cd,
  danxia: 0xb2603f,
  danxiaD: 0x8d452f,
  leaf: 0x3f6b4a,
  leafL: 0x5d8a5c,
  stone: 0x8f8a7c,
  stoneD: 0x6d685c,
  copper: 0x6f7a52,
};

const matCache = new Map();
export function mat(color, o = {}) {
  const key = (color & 0xffffff) + '|' + JSON.stringify({
    r: o.roughness ?? 0.86, m: o.metalness ?? 0.02, f: !!o.flat,
    t: !!o.transparent, op: o.opacity ?? 1, e: o.emissive ?? 0, eI: o.emissiveIntensity ?? 1,
    side: o.side ?? THREE.FrontSide, map: !!o.map, norm: !!o.normalMap, rough: !!o.roughnessMap,
    ns0: o.normalScale?.x ?? 1, ns1: o.normalScale?.y ?? 1,
  });
  if (!o.unique && matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({
    color, roughness: o.roughness ?? 0.86, metalness: o.metalness ?? 0.02,
    flatShading: o.flat ?? false, transparent: !!o.transparent, opacity: o.opacity ?? 1,
    emissive: o.emissive ?? 0x000000, emissiveIntensity: o.emissiveIntensity ?? 1,
    side: o.side ?? THREE.FrontSide,
    map: o.map ?? null, normalMap: o.normalMap ?? null,
    normalScale: o.normalScale ?? new THREE.Vector2(1, 1),
    roughnessMap: o.roughnessMap ?? null,
  });
  if (!o.unique) matCache.set(key, m);
  return m;
}

export const rand = (a, b) => a + Math.random() * (b - a);

/* ───────────── 程序化贴图 ───────────── */
function canvasTexture(w, h, draw, rx = 1, ry = 1) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function makeCobbleTexture(rx = 4, ry = 34) {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#6f6a5e'; ctx.fillRect(0, 0, w, h);
    const cols = 6, rows = 6, cw = w / cols, ch = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const off = (r % 2) * cw * 0.5;
        const x = c * cw + off + rand(-2, 2), y = r * ch + rand(-2, 2);
        const g = 120 + Math.random() * 40;
        ctx.fillStyle = `rgb(${g},${g - 4},${g - 12})`;
        ctx.beginPath();
        ctx.roundRect(x + 2, y + 2, cw - 5, ch - 5, 5);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.06)';
        ctx.fillRect(x + 4, y + 4, cw - 10, 3);
      }
    }
  }, rx, ry);
}

export function makeTileTexture(rx = 5, ry = 3) {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#242a2c'; ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      ctx.fillStyle = 'rgba(255,255,255,.07)';
      ctx.fillRect(x, 0, 3, h);
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.fillRect(x + 9, 0, 4, h);
    }
    for (let y = 0; y < h; y += 32) {
      ctx.fillStyle = 'rgba(0,0,0,.18)';
      ctx.fillRect(0, y, w, 2);
    }
  }, rx, ry);
}

export function makeWoodTexture(rx = 9, ry = 1) {
  return canvasTexture(128, 256, (ctx, w, h) => {
    ctx.fillStyle = '#5a3d26'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      ctx.strokeStyle = `rgba(${30 + Math.random() * 40},${18 + Math.random() * 30},${10 + Math.random() * 20},.35)`;
      ctx.lineWidth = rand(0.6, 2);
      ctx.beginPath();
      const y = Math.random() * h;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + rand(-6, 6), w * 0.7, y + rand(-6, 6), w, y + rand(-4, 4));
      ctx.stroke();
    }
  }, rx, ry);
}

// ── 新 Noise 驱动纹理 ──
function toTex(cv, rx = 1, ry = 1, opts = {}) {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = opts.anisotropy ?? 8;
  if (opts.clamp) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.repeat.set(1, 1); }
  return t;
}

// 纹理缓存：同一参数只生成一次（避免重复 512² 像素计算）
const _texCache = new Map();
const cachedTex = (key, build) => {
  if (!_texCache.has(key)) _texCache.set(key, build());
  return _texCache.get(key);
};

// 丹霞岩壁 Color + Normal（Noise 多尺度）
export function makeDanxiaTexture(scale = 1) {
  return cachedTex('danxia' + scale, () => {
  const W = 512, H = 512; const cv = document.createElement('canvas'); cv.width = cv.height = W;
  const ctx = cv.getContext('2d'); const img = ctx.createImageData(W, H); const d = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    const n = fbm2(u * 8 * scale, v * 14 * scale, 5, 2, 0.5);
    const r = ridged(u * 3 * scale, v * 8 * scale, 4);
    const vert = Math.abs(noise2(u * 1.2, v * 18)) * 0.7;
    const h = Math.max(0, Math.min(1, 0.5 + 0.45 * n - 0.35 * vert + 0.25 * r));
    const speckle = noise2(u * 30, v * 30) * 0.08;
    let R, G, B;
    if (h < 0.4) { R = 102 + n * 10; G = 53 + n * 8; B = 37 + n * 6; }
    else if (h < 0.75) { R = 182 + n * 16; G = 96 + n * 14; B = 63 + n * 8; }
    else { R = 211 + n * 14; G = 138 + n * 10; B = 86 + n * 8; }
    const i = (y * W + x) * 4;
    d[i] = Math.max(0, Math.min(255, R + speckle * 255));
    d[i + 1] = Math.max(0, Math.min(255, G + speckle * 255));
    d[i + 2] = Math.max(0, Math.min(255, B + speckle * 255));
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return toTex(cv, 3 * scale, 5 * scale);
  });
}
export function makeDanxiaNormal(scale = 1) {
  return cachedTex('danxiaN' + scale, () => {
  const W = 512, H = 512; const cv = document.createElement('canvas'); cv.width = cv.height = W;
  const ctx = cv.getContext('2d'); const img = ctx.createImageData(W, H); const d = img.data;
  const HM = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    HM[y * W + x] = fbm2(u * 8 * scale, v * 14 * scale, 5, 2, 0.5) * 0.6 + ridged(u * 3 * scale, v * 8 * scale, 4) * 0.4;
  }
  const s = 10 / W;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const hL = HM[y * W + ((x - 1 + W) % W)], hR = HM[y * W + ((x + 1) % W)];
    const hU = HM[((y - 1 + H) % H) * W + x], hD = HM[((y + 1) % H) * W + x];
    const nx = (hL - hR) / s * 2, nz = (hU - hD) / s * 2;
    const ny = 1;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    const i = (y * W + x) * 4;
    d[i] = (nx / len) * 0.5 + 0.5;
    d[i + 1] = (ny / len) * 0.5 + 0.5;
    d[i + 2] = (nz / len) * 0.5 + 0.5;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return toTex(cv, 3 * scale, 5 * scale);
  });
}

export function makeBarkTexture(scale = 1) {
  return cachedTex('bark' + scale, () => {
  const W = 256, H = 256; const cv = document.createElement('canvas'); cv.width = cv.height = W;
  const ctx = cv.getContext('2d'); ctx.fillStyle = '#5a3d26'; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 80; i++) {
    const x = Math.random() * W;
    ctx.strokeStyle = `rgba(${80 + Math.random() * 40},${50 + Math.random() * 30},${30 + Math.random() * 20},${0.4 + Math.random() * 0.3})`;
    ctx.lineWidth = 1 + Math.random() * 3;
    ctx.beginPath(); ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (Math.random() - 0.5) * 20, H * 0.3, x + (Math.random() - 0.5) * 20, H * 0.7, x + (Math.random() - 0.5) * 25, H);
    ctx.stroke();
  }
  for (let i = 0; i < 40; i++) {
    const y = Math.random() * H;
    ctx.strokeStyle = `rgba(${50 + Math.random() * 30},${30 + Math.random() * 20},${18 + Math.random() * 12},${0.3 + Math.random() * 0.3})`;
    ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  return toTex(cv, 1 * scale, 3 * scale);
  });
}

export function makeLeafTexture() {
  return cachedTex('leaf', () => {
  const W = 256, H = 256; const cv = document.createElement('canvas'); cv.width = cv.height = W;
  const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, W, H);
  const cx = W / 2, cy = H / 2;
  ctx.save(); ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(90,140,80,0.95)';
  ctx.beginPath();
  ctx.moveTo(98, 0);
  ctx.quadraticCurveTo(72, -36, 0, -36);
  ctx.quadraticCurveTo(-98, 0, 0, 36);
  ctx.quadraticCurveTo(72, 36, 98, 0); ctx.closePath(); ctx.fill();
  const g = ctx.createRadialGradient(0, 0, 10, 0, 0, 100);
  g.addColorStop(0, 'rgba(120,170,100,0)'); g.addColorStop(1, 'rgba(40,70,30,0.45)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, 100, 37, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(50,80,40,0.9)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-100, 0); ctx.lineTo(98, 0); ctx.stroke();
  ctx.strokeStyle = 'rgba(60,90,50,0.65)'; ctx.lineWidth = 0.8;
  for (let i = 1; i <= 6; i++) {
    const x = -85 + i * 29;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 16, -22); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 16, 22); ctx.stroke();
  }
  ctx.restore();
  return toTex(cv, 1, 1, { clamp: true });
  });
}

export function makeFoliageTexture() {
  return cachedTex('foliage', () => {
  // 一簇浓密树叶：用于树冠 cross-plane，边缘破碎不规则
  const W = 512, H = 512;
  const cv = document.createElement('canvas'); cv.width = cv.height = W;
  const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, W, H);
  const cx = W / 2, cy = H / 2;
  // 先铺一层深色团块做体积底
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.pow(Math.random(), 0.55) * 190;
    const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r * 0.92;
    const rad = 26 + Math.random() * 40;
    const shade = 0.35 + 0.3 * (1 - r / 190);      // 中心亮
    const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, `rgba(${Math.round(28 + 46 * shade)},${Math.round(62 + 66 * shade)},${Math.round(26 + 34 * shade)},0.95)`);
    g.addColorStop(1, 'rgba(24,52,22,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(px, py, rad, 0, Math.PI * 2); ctx.fill();
  }
  // 再撒叶片，明暗分层
  for (let i = 0; i < 340; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.pow(Math.random(), 0.6) * 205;
    if (r > 200) continue;
    const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r * 0.94;
    const depth = 1 - r / 205;
    const lum = 0.3 + depth * 0.75;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.random() * Math.PI * 2);
    const lw = 8 + Math.random() * 9, lh = 3.4 + Math.random() * 3.6;
    ctx.fillStyle = `rgba(${Math.round(34 + 88 * lum)},${Math.round(78 + 104 * lum)},${Math.round(30 + 58 * lum)},${0.72 + 0.26 * depth})`;
    ctx.beginPath(); ctx.ellipse(0, 0, lw, lh, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  return toTex(cv, 1, 1, { clamp: true });
  });
}

export function makeBambooLeafTexture() {
  return cachedTex('bambooLeaf', () => {
  // 一丛竹叶：自底部中心扇形散开的 7 片细长叶
  const W = 256, H = 256; const cv = document.createElement('canvas'); cv.width = cv.height = W;
  const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, W, H);
  const ox = W / 2, oy = H - 8;
  const fan = [-1.02, -0.72, -0.42, -0.13, 0.15, 0.46, 0.78];
  fan.forEach((ang, i) => {
    const len = 150 + Math.random() * 55;
    const wid = 9 + Math.random() * 3;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(-Math.PI / 2 + ang);
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, 'rgba(58,96,44,0.98)');
    g.addColorStop(0.55, 'rgba(96,148,66,0.96)');
    g.addColorStop(1, 'rgba(126,176,88,0.9)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.35, -wid, len * 0.92, -wid * 0.32);
    ctx.quadraticCurveTo(len, 0, len * 0.92, wid * 0.32);
    ctx.quadraticCurveTo(len * 0.35, wid, 0, 0);
    ctx.closePath(); ctx.fill();
    // 中脉
    ctx.strokeStyle = 'rgba(40,72,32,0.55)'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(len * 0.94, 0); ctx.stroke();
    ctx.restore();
  });
  return toTex(cv, 1, 1, { clamp: true });
  });
}

export function makeBambooTexture() {
  return cachedTex('bamboo', () => {
  const W = 128, H = 512; const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  // 竹青底色：自下而上由黄绿转青绿
  const bg = ctx => {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#8fa855'); g.addColorStop(0.5, '#8aa04e'); g.addColorStop(1, '#7d9448');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  };
  const ctx = cv.getContext('2d'); bg(ctx);
  // 竹节：每 128px 一道（512 高 → 4 节/贴图，配合 repeat 2 → 8 节）
  for (let y = 128; y < H; y += 128) {
    // 节下白粉环
    ctx.fillStyle = 'rgba(226,232,196,0.55)';
    ctx.fillRect(0, y - 7, W, 5);
    // 节环深色
    ctx.fillStyle = 'rgba(84,102,50,0.85)';
    ctx.fillRect(0, y - 2, W, 5);
    // 节上阴影
    const sh = ctx.createLinearGradient(0, y + 3, 0, y + 16);
    sh.addColorStop(0, 'rgba(60,78,36,0.35)'); sh.addColorStop(1, 'rgba(60,78,36,0)');
    ctx.fillStyle = sh; ctx.fillRect(0, y + 3, W, 13);
  }
  // 纵向纤维
  for (let i = 0; i < 40; i++) {
    ctx.strokeStyle = `rgba(${70 + Math.random() * 40},${92 + Math.random() * 30},${44 + Math.random() * 24},0.22)`;
    ctx.lineWidth = 0.7 + Math.random();
    const x = Math.random() * W;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.bezierCurveTo(x + rand(-3, 3), H * 0.4, x + rand(-3, 3), H * 0.7, x, H); ctx.stroke();
  }
  return toTex(cv, 1, 2);
  });
}

/* ───────────── 地形 ───────────── */
export function makeTerrain(size = 260, color = 0x6f8b5e, opts = {}) {
  const seg = 72;
  const g = new THREE.PlaneGeometry(size, size, seg, seg);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  const colors = [];
  const base = new THREE.Color(color);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const edge = Math.max(Math.abs(x), Math.abs(z)) / (size * 0.5);
    let h = Math.sin(x * 0.045) * Math.cos(z * 0.038) * 1.6
          + Math.sin(x * 0.11 + 1.7) * 0.55
          + Math.cos(z * 0.09 - 0.6) * 0.5;
    h += Math.pow(Math.max(0, edge - 0.55), 2) * 26;          // 四周抬升成山环
    h *= (opts.relief ?? 1);
    pos.setY(i, h - 0.2);
    const c = base.clone().offsetHSL(rand(-0.015, 0.015), rand(-0.03, 0.03), rand(-0.06, 0.05));
    colors.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  return mesh;
}

/* 丹霞山体：不规则岩柱 / 峰林 */
export function makeDanxiaPeak(h = 30, r = 7, color = C.danxia) {
  // 丹霞柱峰：Cylinder + 多尺度 Noise 顶点位移 + 程序化丹霞 Color/Normal 贴图 + 顶部 cross-plane 植被
  const geo = new THREE.CylinderGeometry(r * 0.68, r * 1.15, h, 18, 10, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n3 = noise3(x * 0.08, y * 0.09, z * 0.08) * 0.8;
    const fb = fbm3(x * 0.05, y * 0.12, z * 0.05, 3, 2, 0.5) * 1.4;
    const vertStripe = Math.sin(y * 0.55 + Math.atan2(z, x) * 2) * 0.4;
    const w = n3 + fb + vertStripe;
    pos.setX(i, x + w * 0.35);
    pos.setZ(i, z + w * 0.35);
    pos.setY(i, y + w * 0.15);
  }
  geo.computeVertexNormals();
  geo.translate(0, h / 2, 0);
  const rockMat = mat(0xffffff, {
    roughness: 1, flat: false,
    map: makeDanxiaTexture(1.3),
    normalMap: makeDanxiaNormal(1.3),
    normalScale: new THREE.Vector2(0.9, 0.9),
    unique: true,
  });
  const mesh = new THREE.Mesh(geo, rockMat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  // 顶部 cross-plane 植被帽
  const leafMat = mat(0x4f7a3b, { map: makeLeafTexture(), roughness: 1, flat: false, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, unique: true });
  const capGroup = new THREE.Group();
  for (let k = 0; k < 14; k++) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(rand(1.4, 2.6), rand(1.4, 2.6)), leafMat);
    plane.position.set(rand(-r * 0.7, r * 0.7), rand(0, 1.2), rand(-r * 0.7, r * 0.7));
    plane.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    plane.castShadow = true;
    capGroup.add(plane);
  }
  capGroup.position.y = h - 0.3;
  mesh.add(capGroup);
  return mesh;
}

/* ───────────── 水面（Shader） ───────────── */
export function makeWater(w = 400, d = 400) {
  const g = new THREE.PlaneGeometry(w, d, 90, 90);
  g.rotateX(-Math.PI / 2);
  const uniforms = {
    uTime: { value: 0 },
    uDeep: { value: new THREE.Color(0x1d4a44) },
    uShallow: { value: new THREE.Color(0x4e8f80) },
    uSky: { value: new THREE.Color(0x9fc4b6) },
    uNight: { value: 0 },
  };
  const m = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    vertexShader: /* glsl */`
      uniform float uTime;
      varying vec3 vPos;
      varying vec3 vN;
      void main(){
        vec3 p = position;
        float w = sin(p.x*0.09 + uTime*0.9)*0.28 + sin(p.z*0.13 - uTime*0.7)*0.2
                + sin((p.x+p.z)*0.05 + uTime*0.5)*0.3;
        p.y += w;
        vPos = p;
        vN = normalize(vec3(
          -cos(p.x*0.09+uTime*0.9)*0.09*0.28*2.4,
          1.0,
          -cos(p.z*0.13-uTime*0.7)*0.13*0.2*2.4));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSky; uniform float uTime; uniform float uNight;
      varying vec3 vPos; varying vec3 vN;
      void main(){
        vec3 v = normalize(cameraPosition - vPos);
        float fres = pow(1.0 - max(dot(v, normalize(vN)), 0.0), 2.2);
        float ripple = sin(vPos.x*0.7 + uTime*2.0) * 0.5 + 0.5;
        vec3 col = mix(uDeep, uShallow, 0.28 + 0.3*ripple);
        col = mix(col, uSky, fres*0.75);
        col += vec3(0.10,0.10,0.06) * pow(ripple, 6.0) * 0.7;
        col *= (1.0 - uNight*0.55);
        gl_FragColor = vec4(col, 0.93);
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = false;
  mesh.userData.waterUniforms = uniforms;
  return mesh;
}

/* ───────────── 天空穹顶 ───────────── */
export function makeSky() {
  const g = new THREE.SphereGeometry(620, 32, 18);
  const uniforms = {
    uTop: { value: new THREE.Color(0x74a8bb) },
    uMid: { value: new THREE.Color(0xd2e2d4) },
    uBot: { value: new THREE.Color(0xf2e8cf) },
    uNight: { value: 0 },
  };
  const m = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: /* glsl */`
      uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBot; uniform float uNight;
      varying vec3 vP;
      void main(){
        float h = normalize(vP).y;
        vec3 c = mix(uBot, uMid, smoothstep(-0.12, 0.32, h));
        c = mix(c, uTop, smoothstep(0.18, 0.85, h));
        vec3 night = mix(vec3(0.02,0.05,0.08), vec3(0.05,0.09,0.13), smoothstep(-0.2,0.7,h));
        c = mix(c, night, uNight);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(g, m);
  sky.userData.skyUniforms = uniforms;
  return sky;
}

/* ───────────── 徽派民居 ───────────── */
export function makeHouse(w = 8, h = 5, d = 7) {
  const g = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: 0xece3cf, roughness: 0.95 }));
  wall.position.y = h / 2; wall.castShadow = true; wall.receiveShadow = true;
  g.add(wall);

  // 一层木作门面
  const woodMat = new THREE.MeshStandardMaterial({ map: makeWoodTexture(5, 1), roughness: 0.88 });
  const band = new THREE.Mesh(new THREE.BoxGeometry(w * 0.99, 1.55, 0.12), woodMat);
  band.position.set(0, 0.78, d / 2 + 0.04); g.add(band);
  // 檐口出挑（位于屋檐下沿）
  const eave = new THREE.Mesh(new THREE.BoxGeometry(w * 1.26, 0.14, 1.0), mat(0x2a2f2f, { flat: true }));
  eave.position.set(0, h + 0.02, d / 2 + 0.28); eave.castShadow = true; g.add(eave);

  // 马头墙（阶梯式山墙）
  const gwMat = mat(0xd9d0bb, { flat: false });
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const sw = w * (0.34 - i * 0.07);
      const step = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.42, 0.5), gwMat);
      step.position.set(sx * (w / 2 - sw / 2 + 0.1), h + 0.3 + i * 0.46, d / 2 + 0.05);
      step.castShadow = true; g.add(step);
    }
  }
  // 双坡屋顶
  const roofMat = new THREE.MeshStandardMaterial({ map: makeTileTexture(6, 2), roughness: 0.88 });
  const roofH = 2.2;
  for (const s of [-1, 1]) {
    const slope = new THREE.Mesh(new THREE.BoxGeometry(w * 1.2, 0.22, Math.hypot(d / 2, roofH) * 1.06), roofMat);
    slope.position.set(0, h + roofH / 2, s * d * 0.25);
    slope.rotation.x = s * Math.atan2(roofH, d / 2);
    slope.castShadow = true; g.add(slope);
  }
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(w * 1.2, 0.26, 0.34), mat(0x1d2224));
  ridge.position.y = h + roofH + 0.02; g.add(ridge);

  // 飞檐翘角
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9, 4), roofMat);
    tip.position.set(sx * w * 0.6, h + roofH * 0.66, sz * d * 0.5);
    tip.rotation.z = -sx * 0.5; tip.rotation.x = sz * 0.4;
    g.add(tip);
  }
  // 门与匾
  const door = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, h * 0.55, 0.16), mat(C.woodD, { flat: false }));
  door.position.set(0, h * 0.28, d / 2 + 0.02); g.add(door);
  // 窗
  const winMat = mat(0x4a3a28, { flat: false, emissive: 0xffb75e, emissiveIntensity: 0.0 });
  for (const sx of [-1, 1]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.18, h * 0.28, 0.12), winMat);
    win.position.set(sx * w * 0.28, h * 0.6, d / 2 + 0.02);
    win.userData.window = true; g.add(win);
  }
  return g;
}

/* ───────────── 牌坊 ───────────── */
export function makePaifang() {
  const g = new THREE.Group();
  const pMat = mat(0x39413c, { flat: false });
  for (const sx of [-1, 1]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 7.2, 10), pMat);
    col.position.set(sx * 2.5, 3.6, 0); col.castShadow = true; g.add(col);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.4, 1.1), mat(C.stoneD));
    base.position.set(sx * 2.5, 0.2, 0); g.add(base);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.55, 0.5), pMat);
  beam.position.y = 6.2; beam.castShadow = true; g.add(beam);
  const beam2 = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.45, 0.45), pMat);
  beam2.position.y = 4.9; g.add(beam2);
  const top = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.3, 0.7), mat(0x2a302c));
  top.position.y = 6.7; g.add(top);
  for (const sx of [-1, 1]) {
    const eave = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.2, 0.7), mat(0x2a302c));
    eave.position.set(sx * 3.9, 6.55, 0); eave.rotation.z = sx * 0.25; g.add(eave);
  }
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.95, 0.14), mat(C.cinnabar, { flat: false }));
  plaque.position.set(0, 5.5, 0.28); g.add(plaque);
  const label = makeLabelTexture('上清古镇', '#f4e6c4');
  const lb = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.78),
    new THREE.MeshBasicMaterial({ map: label, transparent: true }));
  lb.position.set(0, 5.5, 0.36); g.add(lb);
  return g;
}

/* ───────────── 灯笼 ───────────── */
export function makeLantern(glow = true) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), mat(0xd6402f, {
    flat: false, emissive: 0xff5a33, emissiveIntensity: glow ? 1.1 : 0.1, roughness: 0.6,
  }));
  body.scale.y = 0.86; g.add(body);
  const capM = mat(C.gold, { flat: false, metalness: 0.5, roughness: 0.4 });
  for (const y of [0.38, -0.38]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 8), capM);
    cap.position.y = y; g.add(cap);
  }
  const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 5), mat(0xc9a227));
  tassel.position.y = -0.7; g.add(tassel);
  g.userData.glowBody = body;
  return g;
}

/* ───────────── 竹子（实例化） ───────────── */
export function makeBambooCluster(count = 40, radius = 14) {
  const group = new THREE.Group();
  const bambooMap = makeBambooTexture();
  const stemMat = mat(0x93a95c, { map: bambooMap, roughness: 0.88, flat: false, unique: true });
  const leafMap = makeBambooLeafTexture();
  const leafMat = mat(0x86c25e, { map: leafMap, roughness: 1, flat: false, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, unique: true });

  // 单根竹杆：完整的一根（不再是分节堆叠），带轻微弯曲与上细下粗
  const CULM_H = 6.4;
  const culmGeo = new THREE.CylinderGeometry(0.055, 0.10, CULM_H, 8, 10);
  {
    const p = culmGeo.attributes.position;
    const bend = (Math.random() - 0.5) * 0.5;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const t = (y + CULM_H / 2) / CULM_H;          // 0 底 → 1 顶
      const sway = bend * t * t + Math.sin(t * 3.1) * 0.045;
      p.setX(i, p.getX(i) + sway);
      p.setZ(i, p.getZ(i) + sway * 0.6);
    }
    culmGeo.computeVertexNormals();
  }
  culmGeo.translate(0, CULM_H / 2, 0);
  const culmInst = new THREE.InstancedMesh(culmGeo, stemMat, count);
  culmInst.castShadow = true;

  // 竹叶：每根竹子顶部 9 丛扇形叶，向外下垂
  const SPRAYS = 9;
  const sprayGeo = new THREE.PlaneGeometry(3.8, 2.8);
  sprayGeo.translate(0, 1.35, 0);   // 以底部为轴
  const leafInst = new THREE.InstancedMesh(sprayGeo, leafMat, count * SPRAYS);
  leafInst.castShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.pow(Math.random(), 0.62) * radius;
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r;
    const sc = rand(0.75, 1.25);
    dummy.position.set(bx, 0, bz);
    dummy.rotation.set(rand(-0.04, 0.04), Math.random() * 6.28, rand(-0.04, 0.04));
    dummy.scale.set(sc * rand(0.85, 1.1), sc, sc * rand(0.85, 1.1));
    dummy.updateMatrix();
    culmInst.setMatrixAt(i, dummy.matrix);

    // 叶丛：分布在竹梢上部，每丛朝向不同
    for (let k = 0; k < SPRAYS; k++) {
      const ang = (k / SPRAYS) * Math.PI * 2 + rand(-0.4, 0.4);
      const tier = k % 3;                                  // 上中下三层
      const yTop = (CULM_H - 0.35 - tier * 0.85) * sc;
      dummy.position.set(
        bx + Math.cos(ang) * rand(0.05, 0.45),
        yTop,
        bz + Math.sin(ang) * rand(0.05, 0.45),
      );
      // 叶丛向外倾斜下垂
      dummy.rotation.set(rand(0.7, 1.2), ang, rand(-0.25, 0.25));
      dummy.scale.setScalar(rand(0.75, 1.25) * sc);
      dummy.updateMatrix();
      leafInst.setMatrixAt(i * SPRAYS + k, dummy.matrix);
    }
  }
  culmInst.instanceMatrix.needsUpdate = true;
  leafInst.instanceMatrix.needsUpdate = true;
  group.add(culmInst, leafInst);
  return group;
}

/* ───────────── 树木（实例化） ───────────── */
export function makeTreeCluster(count = 26, radius = 40, avoid = null) {
  const group = new THREE.Group();
  const barkMap = makeBarkTexture(1);
  const trunkMat = mat(0x5a3d26, { map: barkMap, roughness: 1, flat: false, unique: true });
  const foliageMap = makeFoliageTexture();
  const leafMat = mat(0xffffff, { map: foliageMap, roughness: 1, flat: false, transparent: true, alphaTest: 0.42, side: THREE.DoubleSide, unique: true });
  const blobMat = mat(0x3d6b34, { roughness: 1, flat: false, unique: true });

  // 树干：Noise 扭曲 + 上细下粗，带两处分叉
  const TRUNK_H = 2.9;
  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.26, TRUNK_H, 8, 6);
  {
    const p = trunkGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const t = (y + TRUNK_H / 2) / TRUNK_H;
      const n = noise3(x * 0.8, y * 0.6, z * 0.8) * 0.35;
      p.setXYZ(i, x + n * 0.22 + Math.sin(t * 2.4) * 0.05, y, z + n * 0.22);
    }
    trunkGeo.computeVertexNormals();
  }
  trunkGeo.translate(0, TRUNK_H / 2, 0);
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  trunkInst.castShadow = true;

  // 树冠实心体积：噪声变形的球体，给树冠厚度（不再是单纯纸片）
  const blobGeo = new THREE.IcosahedronGeometry(1, 2);
  {
    const p = blobGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = fbm3(x * 1.6, y * 1.6, z * 1.6, 3, 2, 0.5) * 0.42;
      const k = 1 + n;
      p.setXYZ(i, x * k, y * k * 0.86, z * k);
    }
    blobGeo.computeVertexNormals();
  }
  const BLOBS = 2;
  const blobInst = new THREE.InstancedMesh(blobGeo, blobMat, count * BLOBS);
  blobInst.castShadow = true; blobInst.receiveShadow = true;

  // 树冠枝叶贴图：每棵树 8 片 cross-plane
  const PLANES = 8;
  const crownGeo = new THREE.PlaneGeometry(2.5, 2.5);
  const crownInst = new THREE.InstancedMesh(crownGeo, leafMat, count * PLANES);
  crownInst.castShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    let x, z, guard = 0;
    do {
      const a = Math.random() * Math.PI * 2, r = rand(radius * 0.45, radius);
      x = Math.cos(a) * r; z = Math.sin(a) * r;
      guard++;
    } while (avoid && Math.abs(x) < avoid.x && z > avoid.z0 && z < avoid.z1 && guard < 30);

    const s = rand(0.85, 1.45);
    const trunkSY = rand(0.9, 1.35);
    dummy.position.set(x, 0, z);
    dummy.rotation.set(rand(-0.04, 0.04), Math.random() * 6.28, rand(-0.04, 0.04));
    dummy.scale.set(s, s * trunkSY, s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    // 两团体积树冠：主团 + 侧团
    const crownY = TRUNK_H * trunkSY * s - 0.25 * s;
    const crownR = rand(0.95, 1.25) * s;
    const offs = [
      { dx: 0, dy: 0.15, dz: 0, r: crownR },
      { dx: rand(-0.6, 0.6) * s, dy: rand(0.35, 0.75) * s, dz: rand(-0.5, 0.5) * s, r: crownR * rand(0.55, 0.78) },
    ];
    for (let b = 0; b < BLOBS; b++) {
      const o = offs[b];
      dummy.position.set(x + o.dx, crownY + o.dy, z + o.dz);
      dummy.rotation.set(0, Math.random() * 6.28, 0);
      dummy.scale.set(o.r * 1.05, o.r * 0.92, o.r * 1.05);
      dummy.updateMatrix();
      blobInst.setMatrixAt(i * BLOBS + b, dummy.matrix);
    }

    // 8 片枝叶 cross-plane 包在树冠外
    for (let k = 0; k < PLANES; k++) {
      const ang = (k / PLANES) * Math.PI * 2 + rand(-0.2, 0.2);
      const rad = crownR * rand(0.35, 0.8);
      dummy.position.set(
        x + Math.cos(ang) * rad,
        crownY + rand(-0.3, 0.95) * s,
        z + Math.sin(ang) * rad,
      );
      dummy.rotation.set(rand(-0.45, 0.45), ang + Math.PI / 2, rand(-0.4, 0.4));
      dummy.scale.setScalar(crownR * rand(0.85, 1.3));
      dummy.updateMatrix();
      crownInst.setMatrixAt(i * PLANES + k, dummy.matrix);
    }
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  blobInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  group.add(trunkInst, blobInst, crownInst);
  return group;
}

/* ───────────── 悬棺 ───────────── */
export function makeCoffin(len = 2.3) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.72, len), mat(0x3a2a1d, { flat: false }));
  body.castShadow = true; g.add(body);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, len * 1.02), mat(C.cinnabar, { flat: false }));
  lid.position.y = 0.42; g.add(lid);
  for (const sz of [-1, 1]) {
    const end = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.78, 0.1), mat(0xa8302a, { flat: false }));
    end.position.z = sz * len / 2; g.add(end);
  }
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.76, 0.12), mat(0xc9a227, { flat: false, metalness: 0.3 }));
  band.position.z = 0; g.add(band);
  return g;
}

/* ───────────── 绞盘 ───────────── */
export function makeWinch() {
  const g = new THREE.Group();
  const frame = mat(C.woodD, { flat: false });
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.2, 0.24), frame);
    post.position.set(sx * 1.05, 1.1, 0); post.castShadow = true; g.add(post);
  }
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.9, 12), mat(0x7a5230, { flat: false }));
  drum.rotation.z = Math.PI / 2; drum.position.y = 2.0; g.add(drum);
  const wheel = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.09, 8, 24), mat(0x6b4a2c, { flat: false }));
  wheel.add(rim);
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.09, 0.09), mat(0x6b4a2c, { flat: false }));
    spoke.rotation.z = i * Math.PI / 4; wheel.add(spoke);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.3, 8), mat(C.gold, { flat: false, metalness: 0.4 }));
  hub.rotation.x = Math.PI / 2; wheel.add(hub);
  wheel.position.set(0, 2.0, 0.0);
  wheel.rotation.y = Math.PI / 2;
  g.add(wheel);
  g.userData.wheel = wheel;
  g.userData.drum = drum;
  return g;
}

/* ───────────── 天师府大殿 ───────────── */
export function makeTempleHall() {
  const g = new THREE.Group();
  const W = 16, H = 7.5, D = 11;
  // 台基
  const base = new THREE.Mesh(new THREE.BoxGeometry(W + 4, 1.0, D + 4), mat(0xb9b2a1, { flat: false }));
  base.position.y = 0.5; base.receiveShadow = true; g.add(base);
  const steps = new THREE.Mesh(new THREE.BoxGeometry(5, 0.5, 1.6), mat(0xc4bdab, { flat: false }));
  steps.position.set(0, 0.25, (D + 4) / 2 + 0.7); g.add(steps);
  // 主体
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), mat(0x7d2f28, { flat: false }));
  body.position.y = 1 + H / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
  // 立柱
  for (let i = 0; i < 6; i++) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, H, 10), mat(0x8c3329, { flat: false }));
    col.position.set(-W / 2 + 1.2 + i * (W - 2.4) / 5, 1 + H / 2, D / 2 + 0.4);
    col.castShadow = true; g.add(col);
  }
  // 屋顶
  const roofMat = mat(0x2b3032, { flat: true });
  const roofH = 4.2;
  for (const s of [-1, 1]) {
    const slope = new THREE.Mesh(new THREE.BoxGeometry(W + 3.4, 0.3, Math.hypot(D / 2 + 1, roofH)), roofMat);
    slope.position.set(0, 1 + H + roofH / 2, s * (D / 2 + 1) / 2);
    slope.rotation.x = s * Math.atan2(roofH, D / 2 + 1);
    slope.castShadow = true; g.add(slope);
  }
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(W + 3.8, 0.45, 0.5), mat(0x1f2426));
  ridge.position.y = 1 + H + roofH + 0.05; g.add(ridge);
  for (const sx of [-1, 0, 1]) {
    const orn = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.1, 4), mat(0x1f2426));
    orn.position.set(sx * (W / 2 - 0.6), 1 + H + roofH + 0.5, 0); g.add(orn);
  }
  // 匾额
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.35, 0.18), mat(0x1f2a24, { flat: false }));
  plaque.position.set(0, 1 + H - 1.1, D / 2 + 0.58); g.add(plaque);
  const tex = makeLabelTexture('嗣汉天师府', '#e8c46a');
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 1.15), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  pl.position.set(0, 1 + H - 1.1, D / 2 + 0.7); g.add(pl);
  // 门洞
  const opening = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.2, 0.3), mat(0x241a14, { flat: false }));
  opening.position.set(0, 1 + 1.6, D / 2 + 0.03); g.add(opening);
  return g;
}

/* ───────────── 香炉（鼎） ───────────── */
export function makeCenser() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.62, 1.0, 14), mat(C.copper, { flat: false, metalness: 0.35, roughness: 0.55 }));
  body.position.y = 0.9; body.castShadow = true; g.add(body);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.07, 7, 20), mat(0x8a9268, { flat: false, metalness: 0.4 }));
  rim.rotation.x = Math.PI / 2; rim.position.y = 1.38; g.add(rim);
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 6, 14), mat(0x8a9268, { flat: false, metalness: 0.4 }));
    ear.position.set(sx * 0.82, 1.52, 0); g.add(ear);
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.5, 7), mat(0x6f7a52, { flat: false, metalness: 0.3 }));
    leg.position.set(Math.cos(a) * 0.45, 0.25, Math.sin(a) * 0.45); g.add(leg);
  }
  return g;
}

/* ───────────── 铜钟 ───────────── */
export function makeBell() {
  const g = new THREE.Group();
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    pts.push(new THREE.Vector2(0.42 + Math.sin(t * 2.6) * 0.22 + t * 0.3, -t * 1.9));
  }
  const bell = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), mat(C.copper, { flat: false, metalness: 0.55, roughness: 0.42 }));
  bell.castShadow = true; g.add(bell);
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.04, 6, 12), mat(0x6f7a52, { flat: false, metalness: 0.5 }));
  loop.position.y = 0.16; g.add(loop);
  const beam = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 0.28), mat(C.woodD));
  beam.position.y = 2.6; g.add(beam);
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.8, 0.26), mat(C.woodD));
    post.position.set(sx * 1.25, 1.4, 0); g.add(post);
  }
  g.userData.bell = bell;
  return g;
}

/* ───────────── 符纸 ───────────── */
export function makeTalisman() {
  const tex = makeTalismanTexture();
  const m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.9, side: THREE.DoubleSide });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 1.35), m);
  p.castShadow = true;
  return p;
}

/* ───────────── 象鼻山（丹霞天然石拱 + 垂水石梁） ───────────── */
export function makeElephantRock() {
  const g = new THREE.Group();
  const danxiaMap = makeDanxiaTexture(0.55);
  const danxiaNorm = makeDanxiaNormal(0.55);
  const rockMat = mat(0xffffff, {
    roughness: 0.98, flat: false,
    map: danxiaMap, normalMap: danxiaNorm,
    normalScale: new THREE.Vector2(1.0, 1.0), unique: true,
  });
  const rockMat2 = mat(0xf2e4d8, {
    roughness: 0.98, flat: false,
    map: danxiaMap.clone(), normalMap: danxiaNorm,
    normalScale: new THREE.Vector2(1.0, 1.0), unique: true,
  });
  const foliageMap = makeFoliageTexture();
  const leafMat = mat(0xffffff, {
    map: foliageMap, roughness: 1, flat: false,
    transparent: true, alphaTest: 0.42, side: THREE.DoubleSide, unique: true,
  });

  // 通用：给几何体加丹霞纹理位移
  const roughen = (geo, amp = 1.0, freq = 0.07) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const fb = fbm3(x * freq, y * freq * 0.8, z * freq, 4, 2, 0.5);
      const rid = ridged3(x * freq * 1.5, y * freq * 1.2, z * freq * 1.5, 3);
      const w = (fb * 0.7 + rid * 0.5) * amp;
      p.setX(i, x + w * 0.7);
      p.setY(i, y + w * 0.35);
      p.setZ(i, z + w * 0.7);
    }
    geo.computeVertexNormals();
    return geo;
  };

  // ── 1. 主山体：垂直崖壁（Lathe 柱状剖面 + 噪声侵蚀，不是球体） ──
  const cliffProfile = (rBase, h, topR) => {
    const pts = [];
    const N = 16;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      // 底部略外扩，中段近垂直，顶部收圆
      let r;
      if (t < 0.12) r = rBase * (0.92 + 0.08 * (t / 0.12));
      else if (t < 0.72) r = rBase * (1.0 - 0.06 * ((t - 0.12) / 0.6));
      else {
        const k = (t - 0.72) / 0.28;
        r = rBase * 0.94 * Math.cos(k * Math.PI / 2) + topR * Math.sin(k * Math.PI / 2) * 0.2;
        r = Math.max(0.5, r);
      }
      pts.push(new THREE.Vector2(r, t * h));
    }
    return pts;
  };
  const makeCliff = (rBase, h, topR, matr, sx = 1, sz = 1) => {
    const geo = new THREE.LatheGeometry(cliffProfile(rBase, h, topR), 30);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const fb = fbm3(x * 0.05, y * 0.045, z * 0.05, 4, 2, 0.5);
      const rid = ridged3(x * 0.09, y * 0.11, z * 0.09, 3);
      // 垂直节理：沿角度方向的高频条带
      const ang = Math.atan2(z, x);
      const joint = Math.sin(ang * 9 + y * 0.05) * 0.5;
      const w = fb * 2.2 + rid * 1.2 + joint * 0.9;
      const k = (y / h);
      const shrink = 0.55 + 0.45 * k;      // 越高扰动越小（顶部收敛）
      p.setX(i, x + w * 0.55 * shrink);
      p.setZ(i, z + w * 0.55 * shrink);
      p.setY(i, y + w * 0.18);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, matr);
    m.scale.set(sx, 1, sz);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  };

  const massif = makeCliff(20, 50, 3, rockMat, 1.0, 0.78);
  massif.position.set(15, 0, -6);
  g.add(massif);

  // 后排高峰（避开正面，拉开层次）
  const back = makeCliff(14, 44, 3, rockMat2, 1.0, 0.8);
  back.position.set(35, 0, -30);
  g.add(back);
  const back2 = makeCliff(10, 34, 2, rockMat2, 1.0, 0.85);
  back2.position.set(-16, 0, -44);
  g.add(back2);

  // ── 2. 拱门顶部横梁：自山体左侧伸出，与崖体连成一体 ──
  const lintelG = roughen(new THREE.SphereGeometry(1, 30, 18), 0.13, 0.7);
  const lintel = new THREE.Mesh(lintelG, rockMat);
  lintel.scale.set(14, 7, 9);
  lintel.position.set(2, 36, 0);
  lintel.castShadow = true; lintel.receiveShadow = true;
  g.add(lintel);

  // 横梁与主山体的过渡（避免生硬接缝）
  const joint = new THREE.Mesh(roughen(new THREE.SphereGeometry(1, 22, 16), 0.12, 0.85), rockMat);
  joint.scale.set(9, 11, 9);
  joint.position.set(10, 33, -1);
  joint.castShadow = true; g.add(joint);

  // ── 3. 象鼻：自横梁左端垂下，末端外卷（拱门的左腿就是它） ──
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-9, 37, 0),
    new THREE.Vector3(-12.5, 32, 0.6),
    new THREE.Vector3(-15, 25, 1.6),
    new THREE.Vector3(-16, 17, 2.6),
    new THREE.Vector3(-15.5, 9, 3.2),
    new THREE.Vector3(-14, 2, 3.2),
    new THREE.Vector3(-12.4, -2.6, 2.8),
    new THREE.Vector3(-10.2, -3.8, 2.0),
  ]);
  const trunkGeo = new THREE.TubeGeometry(trunkCurve, 90, 3.6, 14, false);
  // 沿管轴做锥化（上粗下细）+ 噪声
  {
    const p = trunkGeo.attributes.position;
    const tmp = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const t = Math.min(1, Math.max(0, (37 - y) / 41));      // 0 顶端 → 1 底端
      const taper = 1 - 0.34 * t;                             // 底部收细
      // 以曲线中心线为基准缩放
      const c = trunkCurve.getPointAt(Math.min(0.999, t));
      tmp.set(x, y, z);
      tmp.x = c.x + (x - c.x) * taper;
      tmp.z = c.z + (z - c.z) * taper;
      const n = fbm3(x * 0.16, y * 0.22, z * 0.16, 3, 2, 0.5) * 1.1;
      tmp.x += n * 0.28; tmp.y += n * 0.2; tmp.z += n * 0.28;
      p.setXYZ(i, tmp.x, tmp.y, tmp.z);
    }
    trunkGeo.computeVertexNormals();
  }
  const trunk = new THREE.Mesh(trunkGeo, rockMat);
  trunk.castShadow = true; trunk.receiveShadow = true;
  g.add(trunk);

  // 象鼻根部与横梁的融合块
  const rootBlend = new THREE.Mesh(roughen(new THREE.SphereGeometry(1, 20, 14), 0.11, 0.85), rockMat);
  rootBlend.scale.set(5.5, 7, 5.5);
  rootBlend.position.set(-9, 36.5, 0.3);
  rootBlend.castShadow = true; g.add(rootBlend);

  // ── 5. 水边乱石 ──
  for (let i = 0; i < 7; i++) {
    const b = new THREE.Mesh(roughen(new THREE.DodecahedronGeometry(rand(1.4, 3.0), 0), 0.25, 1.1), rockMat2);
    b.position.set(rand(-20, -2), rand(-3.2, -1.4), rand(2, 12));
    b.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    b.castShadow = true; g.add(b);
  }

  // ── 6. 山顶与崖壁植被：用枝叶 cross-plane 贴图，按面片堆叠 ──
  const addFoliage = (cx, cy, cz, rx, ry, rz, n, scMin, scMax) => {
    for (let i = 0; i < n; i++) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), leafMat);
      pl.position.set(
        cx + (Math.random() - 0.5) * rx,
        cy + (Math.random() - 0.5) * ry,
        cz + (Math.random() - 0.5) * rz,
      );
      pl.rotation.set(rand(-0.5, 0.5), Math.random() * Math.PI, rand(-0.5, 0.5));
      pl.scale.setScalar(rand(scMin, scMax));
      pl.castShadow = true;
      g.add(pl);
    }
  };
  // 主山体顶部
  addFoliage(15, 49, -6, 22, 4, 16, 44, 3, 6.5);
  // 后排高峰顶部
  addFoliage(35, 43, -30, 16, 4, 12, 22, 3, 6);
  // 横梁上方（悬在拱顶的绿意）
  addFoliage(2, 43, 0, 18, 3, 9, 18, 2.4, 5);
  // 崖壁中段点缀（灌木）
  addFoliage(4, 24, 12, 12, 4, 3, 12, 1.4, 3.2);
  addFoliage(-13, 28, 4, 3, 3, 3, 6, 1.2, 2.6);

  return g;
}

/* ───────────── 望远镜 ───────────── */
export function makeTelescope() {
  const g = new THREE.Group();
  const tripod = mat(0x4a3a2a, { flat: false });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.6, 5), tripod);
    leg.position.set(Math.cos(a) * 0.42, 0.78, Math.sin(a) * 0.42);
    leg.rotation.z = -Math.cos(a) * 0.26; leg.rotation.x = Math.sin(a) * 0.26;
    g.add(leg);
  }
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.23, 1.5, 12),
    mat(0xc9a227, { flat: false, metalness: 0.55, roughness: 0.35 }));
  tube.rotation.z = Math.PI / 2.35; tube.rotation.y = 0.5;
  tube.position.y = 1.75; tube.castShadow = true; g.add(tube);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.2, 14),
    mat(0x9fd4e0, { flat: false, metalness: 0.8, roughness: 0.1, emissive: 0x2a5b68, emissiveIntensity: 0.5 }));
  lens.position.set(0.62, 1.94, 0.3); lens.rotation.y = 0.95; lens.rotation.x = -0.15; g.add(lens);
  return g;
}

/* ───────────── 石块（可投掷） ───────────── */
export function makeStone(r = 0.22) {
  const geo = new THREE.DodecahedronGeometry(r, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) * rand(0.8, 1.2), pos.getY(i) * rand(0.8, 1.2), pos.getZ(i) * rand(0.8, 1.2));
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat(C.stone, { flat: true }));
  m.castShadow = true;
  return m;
}

/* ───────────── 文字贴图 ───────────── */
export function makeLabelTexture(text, color = '#f4e6c4', bg = 'transparent', fontSize = 96) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 160;
  const ctx = cv.getContext('2d');
  if (bg !== 'transparent') { ctx.fillStyle = bg; ctx.fillRect(0, 0, cv.width, cv.height); }
  ctx.fillStyle = color;
  ctx.font = `600 ${fontSize}px "Songti SC","STSong","SimSun",serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 84);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function _legacyTalismanTexture() {
  return cachedTex('talisman', () => {
  // 天师符箓：勅头（勅+云纹） + 云篆主体（多笔弯曲符文） + 阳平治都功印 + 龙虎小印
  const W = 512, H = 1280;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');

  // ── 宣纸底 ──
  ctx.fillStyle = '#efe0bc'; ctx.fillRect(0, 0, W, H);
  // 纤维纹（Noise）
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = (noise2(x * 0.012, y * 0.012) * 0.5 + 0.5) * 20;
    const i = (y * W + x) * 4;
    img.data[i] = 239 - n * 0.7;
    img.data[i + 1] = 224 - n * 0.8;
    img.data[i + 2] = 188 - n * 1.2;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // 旧化污迹
  for (let i = 0; i < 60; i++) {
    const cx = Math.random() * W, cy = Math.random() * H;
    const r = rand(6, 40);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(120,80,40,${0.05 + Math.random() * 0.08})`);
    g.addColorStop(1, 'rgba(120,80,40,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }

  // ── 边框 ──
  ctx.strokeStyle = 'rgba(140,100,60,.25)'; ctx.lineWidth = 4;
  ctx.strokeRect(28, 28, W - 56, H - 56);
  ctx.strokeStyle = 'rgba(140,100,60,.12)'; ctx.lineWidth = 1;
  ctx.strokeRect(36, 36, W - 72, H - 72);

  // ── 朱砂色 ──
  const cinnabar = '#b23a2f';
  ctx.strokeStyle = cinnabar; ctx.fillStyle = cinnabar; ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  // ── 勅头（顶部）──
  // 勅字（变体，简化为上下结构）
  ctx.font = '700 86px "Kaiti SC","STKaiti","KaiTi",serif';
  ctx.fillStyle = cinnabar;
  ctx.textAlign = 'center';
  ctx.fillText('勅', W / 2, 140);
  // 勅两侧云纹
  ctx.lineWidth = 4;
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    const cx = W / 2 + sx * 90, cy = 110;
    for (let t = 0; t < Math.PI * 1.2; t += 0.15) {
      const r = 12 + Math.sin(t * 3) * 4;
      const x = cx + Math.cos(t) * r * sx;
      const y = cy + Math.sin(t) * r * 0.6;
      if (t === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // ── 主体云篆（3-4 笔弯曲符文，模拟正一道符） ──
  ctx.lineWidth = 14;
  ctx.strokeStyle = cinnabar;

  // 第一笔：竖向 S 曲线（天部符）
  ctx.beginPath();
  ctx.moveTo(W / 2, 200);
  ctx.bezierCurveTo(W / 2 - 30, 260, W / 2 + 30, 320, W / 2, 380);
  ctx.stroke();
  // 第二笔：横向曲折（地部）
  ctx.beginPath();
  ctx.moveTo(W / 2 - 110, 410);
  ctx.bezierCurveTo(W / 2 - 40, 390, W / 2 + 40, 430, W / 2 + 110, 410);
  ctx.stroke();
  // 第三笔：左上斜勾
  ctx.beginPath();
  ctx.moveTo(W / 2 - 80, 460);
  ctx.bezierCurveTo(W / 2 - 130, 520, W / 2 - 60, 570, W / 2 - 40, 600);
  ctx.stroke();
  // 第四笔：右下弯
  ctx.beginPath();
  ctx.moveTo(W / 2 + 60, 480);
  ctx.bezierCurveTo(W / 2 + 120, 540, W / 2 + 140, 610, W / 2 + 90, 660);
  ctx.stroke();
  // 中圈（符胆）
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.arc(W / 2, 540, 48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = cinnabar;
  ctx.font = '600 40px "Kaiti SC","STKaiti","KaiTi",serif';
  ctx.textAlign = 'center';
  ctx.fillText('令', W / 2, 554);

  // ── 两侧小字（二十八宿 / 天干地支简化） ──
  ctx.font = '500 22px "Kaiti SC","STKaiti","KaiTi",serif';
  ctx.fillStyle = 'rgba(90,60,30,0.7)';
  ctx.textAlign = 'left';
  ctx.fillText('东 角 亢 氐 房 心 尾 箕', 44, 350);
  ctx.textAlign = 'right';
  ctx.fillText('北 斗 牛 女 虚 危 室 壁', W - 44, 350);
  ctx.textAlign = 'left';
  ctx.fillText('甲 乙 丙 丁 戊 己 庚 辛', 44, 520);
  ctx.textAlign = 'right';
  ctx.fillText('壬 癸 子 丑 寅 卯 辰 巳', W - 44, 520);

  // ── 阳平治都功印（底部大朱砂方印，含印泥洇开） ──
  const sealX = W / 2 - 110, sealY = H - 280, sealS = 220;
  // 印泥外溢光晕
  for (let i = 4; i > 0; i--) {
    ctx.fillStyle = `rgba(178,58,47,${0.05 * i})`;
    ctx.fillRect(sealX - i * 3, sealY - i * 3, sealS + i * 6, sealS + i * 6);
  }
  // 印泥主体
  ctx.fillStyle = cinnabar;
  ctx.fillRect(sealX, sealY, sealS, sealS);
  // 印泥自然洇开（边缘）
  ctx.fillStyle = 'rgba(178,58,47,0.5)';
  for (let i = 0; i < 40; i++) {
    const side = Math.floor(Math.random() * 4);
    let dx, dy, w, h;
    if (side === 0) { dx = sealX - rand(1, 12); dy = sealY + rand(0, sealS); w = rand(2, 16); h = rand(2, 6); }
    else if (side === 1) { dx = sealX + sealS + rand(1, 12); dy = sealY + rand(0, sealS); w = rand(2, 16); h = rand(2, 6); }
    else if (side === 2) { dx = sealX + rand(0, sealS); dy = sealY - rand(1, 12); w = rand(2, 6); h = rand(2, 16); }
    else { dx = sealX + rand(0, sealS); dy = sealY + sealS + rand(1, 12); w = rand(2, 6); h = rand(2, 16); }
    ctx.fillRect(dx, dy, w, h);
  }
  // 印文（白字）：阳平治都功印 —— 两行 5 字
  ctx.fillStyle = '#efe0bc';
  ctx.font = '700 42px "Kaiti SC","STKaiti","KaiTi",serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const chars1 = ['阳', '平', '治', '都', '功', '印'];
  const chars2 = ['天', '师', '法', '宝', '之', '印'];
  const cy1 = sealY + sealS * 0.4;
  const cy2 = sealY + sealS * 0.72;
  for (let i = 0; i < chars1.length; i++) {
    const cx = sealX + sealS / 6 + i * (sealS / 6);
    ctx.fillText(chars1[i], cx, cy1);
  }
  for (let i = 0; i < chars2.length; i++) {
    const cx = sealX + sealS / 6 + i * (sealS / 6);
    ctx.fillText(chars2[i], cx, cy2);
  }
  ctx.textBaseline = 'alphabetic';

  // ── 龙虎小印（右上/左下 小圆印） ──
  const smallSeals = [
    { cx: 74, cy: 74, label: '龙' },
    { cx: W - 74, cy: H - 74, label: '虎' },
  ];
  for (const s of smallSeals) {
    ctx.fillStyle = cinnabar;
    ctx.beginPath(); ctx.arc(s.cx, s.cy, 30, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#efe0bc';
    ctx.font = '700 28px "Kaiti SC","STKaiti","KaiTi",serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(s.label, s.cx, s.cy);
    ctx.textBaseline = 'alphabetic';
  }

  // ── 底部符箓名 ──
  ctx.fillStyle = 'rgba(90,60,30,0.85)';
  ctx.font = '600 28px "Kaiti SC","STKaiti","KaiTi",serif';
  ctx.textAlign = 'center';
  ctx.fillText('上清北帝敕令 · 镇邪护身符', W / 2, H - 80);
  ctx.font = '500 18px "Kaiti SC","STKaiti","KaiTi",serif';
  ctx.fillStyle = 'rgba(90,60,30,0.6)';
  ctx.fillText('龙虎山嗣汉天师府 · 历代天师传箓', W / 2, H - 50);

  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
  });
}

/* ───────── 朱砂符箓（正一道镇邪护身符） ───────── */
let _talismanTex = null;
export function makeTalismanTexture() {
  if (_talismanTex) return _talismanTex;
  const loader = new THREE.TextureLoader();
  _talismanTex = loader.load('assets/talisman.jpg', (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
  });
  _talismanTex.colorSpace = THREE.SRGBColorSpace;
  _talismanTex.anisotropy = 8;
  return _talismanTex;
}

function _proceduralTalismanTexture() {
  return cachedTex('talismanV2', () => {
    const W = 560, H = 1400;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    const cx = W / 2;

    // 符纸
    ctx.fillStyle = '#f1e0b4'; ctx.fillRect(0, 0, W, H);
    const img = ctx.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const n = noise2(x * 0.02, y * 0.02) * 0.5 + 0.5;
        const fib = (noise2(x * 0.7, y * 0.06) * 0.5 + 0.5) * 9;
        const i = (y * W + x) * 4;
        img.data[i] = 242 - n * 16 - fib;
        img.data[i + 1] = 224 - n * 18 - fib;
        img.data[i + 2] = 180 - n * 22 - fib * 1.4;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    for (const x of [W * 0.33, W * 0.66]) {
      const g = ctx.createLinearGradient(x - 8, 0, x + 8, 0);
      g.addColorStop(0, 'rgba(150,118,64,0)');
      g.addColorStop(0.5, 'rgba(150,118,64,.16)');
      g.addColorStop(1, 'rgba(150,118,64,0)');
      ctx.fillStyle = g; ctx.fillRect(x - 8, 0, 16, H);
    }
    for (let i = 0; i < 90; i++) {
      const ex = Math.random() < 0.5 ? rand(0, 26) : W - rand(0, 26);
      ctx.fillStyle = `rgba(130,95,50,${Math.random() * 0.05})`;
      ctx.beginPath(); ctx.ellipse(ex, Math.random() * H, rand(4, 16), rand(10, 40), 0, 0, 7); ctx.fill();
    }

    // 朱砂笔
    const red = '#b1342a';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    function brush(build, width, alpha = 0.95) {
      ctx.save();
      ctx.strokeStyle = red;
      ctx.globalAlpha = alpha; ctx.lineWidth = width; build(); ctx.stroke();
      ctx.globalAlpha = alpha * 0.3; ctx.lineWidth = width * 1.9; build(); ctx.stroke();
      ctx.restore();
    }

    // 三清符头
    for (const dx of [-120, 0, 120]) {
      brush(() => {
        ctx.beginPath();
        ctx.moveTo(cx + dx + 24, 96);
        ctx.bezierCurveTo(cx + dx + 2, 98, cx + dx - 18, 114, cx + dx - 15, 142);
        ctx.bezierCurveTo(cx + dx - 12, 166, cx + dx + 10, 172, cx + dx + 18, 152);
      }, 13);
    }
    // 敕令横带
    brush(() => {
      ctx.beginPath();
      ctx.moveTo(cx - 205, 208);
      ctx.bezierCurveTo(cx - 90, 196, cx + 90, 220, cx + 205, 206);
    }, 17);
    ctx.fillStyle = red;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 112px "Kaiti SC","STKaiti","KaiTi",serif';
    ctx.fillText('敕', cx - 96, 320);
    ctx.fillText('令', cx + 96, 320);

    // 云篆主体
    brush(() => {
      ctx.beginPath();
      ctx.moveTo(cx, 386);
      ctx.bezierCurveTo(cx - 46, 430, cx + 46, 470, cx, 520);
      ctx.bezierCurveTo(cx - 46, 570, cx + 46, 610, cx, 660);
      ctx.bezierCurveTo(cx - 40, 700, cx + 40, 740, cx, 790);
    }, 15);
    for (const [y, dir, len] of [[440, -1, 128], [560, 1, 140], [690, -1, 120], [810, 1, 132]]) {
      brush(() => {
        ctx.beginPath();
        ctx.moveTo(cx, y);
        ctx.bezierCurveTo(cx + dir * len * 0.55, y - 34, cx + dir * len * 0.95, y + 26, cx + dir * len, y + 4);
        ctx.bezierCurveTo(cx + dir * (len + 16), y + 52, cx + dir * (len - 26), y + 66, cx + dir * (len - 30), y + 40);
      }, 12);
    }
    brush(() => { ctx.beginPath(); ctx.arc(cx, 730, 40, 0, Math.PI * 2); }, 9);
    ctx.fillStyle = red;
    ctx.font = '700 44px "Kaiti SC","KaiTi",serif';
    ctx.fillText('罡', cx, 732);

    // 北斗七星
    const stars = [[92, 470], [120, 530], [112, 596], [150, 640], [196, 646], [222, 600], [214, 548]];
    ctx.save();
    ctx.strokeStyle = 'rgba(177,52,42,.55)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(stars[0][0], stars[0][1]);
    for (let i = 1; i < stars.length; i++) ctx.lineTo(stars[i][0], stars[i][1]);
    ctx.stroke();
    for (const [sx, sy] of stars) { ctx.fillStyle = red; ctx.beginPath(); ctx.arc(sx, sy, 8, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();

    // 罡线
    for (let k = 0; k < 3; k++) {
      brush(() => {
        ctx.beginPath();
        const y = 880 + k * 46;
        ctx.moveTo(cx - 165, y);
        ctx.bezierCurveTo(cx - 60, y - 22, cx + 60, y + 22, cx + 165, y);
      }, 10, 0.9);
    }
    // 两侧竖排小字
    ctx.fillStyle = 'rgba(177,52,42,.85)';
    ctx.font = '600 26px "Kaiti SC","KaiTi",serif';
    const sideA = '天地玄宗万气本根';
    const sideB = '广修万劫证吾神通';
    for (let i = 0; i < sideA.length; i++) {
      ctx.fillText(sideA[i], 60, 1020 + i * 30);
      ctx.fillText(sideB[i], W - 60, 1020 + i * 30);
    }

    // 阳平治都功印
    const s = 300, sx0 = cx - s / 2, sy0 = 1120;
    ctx.save();
    ctx.shadowColor = 'rgba(177,52,42,.45)'; ctx.shadowBlur = 10;
    ctx.fillStyle = red; ctx.fillRect(sx0, sy0, s, s);
    ctx.restore();
    for (let i = 0; i < 140; i++) {
      ctx.fillStyle = `rgba(240,224,180,${Math.random() * 0.16})`;
      ctx.beginPath(); ctx.arc(sx0 + Math.random() * s, sy0 + Math.random() * s, rand(1, 7), 0, 7); ctx.fill();
    }
    ctx.fillStyle = '#f4e6c2';
    ctx.font = '700 62px "Songti SC","SimSun",serif';
    const cols = [['阳', '平', '治'], ['都', '功', '印']];
    for (let c = 0; c < 2; c++) {
      for (let r = 0; r < 3; r++) {
        ctx.fillText(cols[c][r], sx0 + s * (c === 0 ? 0.3 : 0.7), sy0 + s * (0.22 + r * 0.28));
      }
    }
    ctx.strokeStyle = 'rgba(244,230,194,.6)'; ctx.lineWidth = 4;
    ctx.strokeRect(sx0 + 10, sy0 + 10, s - 20, s - 20);

    ctx.fillStyle = 'rgba(96,66,34,.75)';
    ctx.font = '500 22px "Kaiti SC","KaiTi",serif';
    ctx.fillText('嗣汉天师府 · 上清北帝敕令', cx, H - 46);

    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  });
}

/* ───────────── 文物专用贴图 ───────────── */

// 九叠篆印面：青铜底 + 阴刻折叠篆字（叠篆特征＝横竖线条反复折叠堆叠）
export function makeSealFaceTexture() {
  return cachedTex('sealFace', () => {
  const S = 512;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  // 青铜底
  const bg = ctx.createLinearGradient(0, 0, S, S);
  bg.addColorStop(0, '#8d7a4a'); bg.addColorStop(0.45, '#b8a165'); bg.addColorStop(1, '#7d6c40');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, S, S);
  // 铜锈斑
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = rand(2, 22);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const t = Math.random();
    if (t < 0.55) g.addColorStop(0, `rgba(86,110,74,${0.12 + Math.random() * 0.2})`);
    else if (t < 0.8) g.addColorStop(0, `rgba(60,48,28,${0.1 + Math.random() * 0.18})`);
    else g.addColorStop(0, `rgba(196,180,132,${0.12 + Math.random() * 0.2})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  // 印边（双线回纹框）
  ctx.strokeStyle = 'rgba(58,48,28,0.85)'; ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, S - 36, S - 36);
  ctx.lineWidth = 3; ctx.strokeRect(38, 38, S - 76, S - 76);

  // 六字：两行三列，每格用折叠篆笔画
  const cols = 3, rows = 2;
  const pad = 58;
  const cw = (S - pad * 2) / cols;
  const ch = (S - pad * 2) / rows;
  ctx.strokeStyle = 'rgba(52,42,24,0.92)';
  ctx.lineCap = 'square'; ctx.lineJoin = 'miter';

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = pad + c * cw, y0 = pad + r * ch;
      const ix = x0 + cw * 0.14, iy = y0 + ch * 0.14;
      const iw = cw * 0.72, ih = ch * 0.72;
      // 叠篆：从左上起，横画 6 道，左右交替连接 + 左侧竖脊
      const bars = 6;
      ctx.lineWidth = 7;
      for (let b = 0; b < bars; b++) {
        const yy = iy + (b / (bars - 1)) * ih;
        const startLeft = b % 2 === 0;
        const x1 = startLeft ? ix : ix + iw * 0.62;
        const x2 = startLeft ? ix + iw * 0.62 : ix + iw;
        ctx.beginPath(); ctx.moveTo(x1, yy); ctx.lineTo(x2, yy); ctx.stroke();
        if (b < bars - 1) {
          const xc = startLeft ? ix + iw * 0.62 : ix + iw;
          const yy2 = iy + ((b + 1) / (bars - 1)) * ih;
          ctx.beginPath(); ctx.moveTo(xc, yy); ctx.lineTo(xc, yy2); ctx.stroke();
        }
      }
      // 竖脊
      ctx.beginPath(); ctx.moveTo(ix, iy); ctx.lineTo(ix, iy + ih); ctx.stroke();
      // 右下短折（增加字感）
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(ix + iw * 0.78, iy + ih * 0.58);
      ctx.lineTo(ix + iw, iy + ih * 0.58);
      ctx.lineTo(ix + iw, iy + ih);
      ctx.stroke();
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
  });
}

// 云雷纹（回纹）—— 用于铜钟、香炉腹部装饰
export function makeCloudThunderTexture(rx = 6, ry = 2) {
  return cachedTex('cloud' + rx + '_' + ry, () => {
  const W = 256, H = 256;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#6f7a52'; ctx.fillRect(0, 0, W, H);
  // 底纹斑驳
  for (let i = 0; i < 200; i++) {
    const g = ctx.createRadialGradient(
      Math.random() * W, Math.random() * H, 0, Math.random() * W, Math.random() * H, rand(3, 18));
    g.addColorStop(0, `rgba(${Math.random() < 0.5 ? '90,110,70' : '150,150,110'},0.25)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  // 回纹：4×2 单元
  ctx.strokeStyle = 'rgba(46,40,26,0.75)';
  ctx.lineWidth = 3.2;
  const ux = W / 4, uy = H / 2;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 2; j++) {
      const cx = i * ux + ux / 2, cy = j * uy + uy / 2;
      let s = Math.min(ux, uy) * 0.38;
      ctx.beginPath();
      // 方形螺旋
      let x = cx - s, y = cy - s;
      ctx.moveTo(x, y);
      ctx.lineTo(x + s * 2, y);
      ctx.lineTo(x + s * 2, y + s * 2);
      ctx.lineTo(x, y + s * 2);
      ctx.lineTo(x, y + s * 0.7);
      ctx.lineTo(x + s * 1.3, y + s * 0.7);
      ctx.lineTo(x + s * 1.3, y + s * 1.3);
      ctx.lineTo(x + s * 0.7, y + s * 1.3);
      ctx.stroke();
    }
  }
  return toTex(cv, rx, ry);
  });
}

// 青铜锈蚀材质色
export function makeBronzeTexture(scale = 1) {
  return cachedTex('bronze' + scale, () => {
  const S = 256;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#6d7150'; ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = rand(1, 14);
    const t = Math.random();
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    if (t < 0.4) g.addColorStop(0, `rgba(104,132,86,${rand(0.15, 0.45)})`);
    else if (t < 0.75) g.addColorStop(0, `rgba(56,60,40,${rand(0.1, 0.35)})`);
    else g.addColorStop(0, `rgba(168,150,100,${rand(0.1, 0.3)})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  return toTex(cv, 1 * scale, 1 * scale);
  });
}

/* ───────────── 图鉴文物（精细重制） ───────────── */

// 天师法印：方形印台 + 九叠篆印面 + 螭虎钮
export function makeArtifactSeal() {
  const g = new THREE.Group();
  const tilt = new THREE.Group();
  tilt.rotation.x = -0.92;   // 前倾，使九叠篆印面可见
  g.add(tilt);

  const brass = mat(0xb8a165, { flat: false, metalness: 0.62, roughness: 0.38, unique: true });
  const brassD = mat(0x8d7a4a, { flat: false, metalness: 0.65, roughness: 0.45, unique: true });

  // 印台（带斜刹的方台）
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.8, 0.5, 4, 1), brass);
  body.rotation.y = Math.PI / 4;
  body.castShadow = true;
  tilt.add(body);
  // 台座下缘
  const foot = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.08, 1.12), brassD);
  foot.position.y = -0.29; tilt.add(foot);
  // 台面上缘
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.07, 1.06), brassD);
  top.position.y = 0.25; tilt.add(top);

  // 印面（九叠篆）
  const faceTex = makeSealFaceTexture();
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(1.0, 1.0),
    new THREE.MeshStandardMaterial({
      map: faceTex, metalness: 0.55, roughness: 0.42, side: THREE.DoubleSide,
    }),
  );
  face.rotation.x = Math.PI / 2;
  face.position.y = -0.305;
  tilt.add(face);

  // 印钮：螭虎（伏卧回首）
  const knob = new THREE.Group();
  const bodyCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, 0.3, 0.1),
    new THREE.Vector3(-0.1, 0.42, 0.16),
    new THREE.Vector3(0.16, 0.46, 0.1),
    new THREE.Vector3(0.32, 0.5, -0.02),
  ]);
  const kBody = new THREE.Mesh(new THREE.TubeGeometry(bodyCurve, 24, 0.155, 10, false), brass);
  kBody.castShadow = true; knob.add(kBody);
  // 头（回望）
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), brass);
  head.scale.set(1.05, 0.95, 1.25);
  head.position.set(0.36, 0.56, -0.04);
  head.rotation.y = 0.7;
  head.castShadow = true; knob.add(head);
  // 吻部
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.2), brass);
  snout.position.set(0.46, 0.52, -0.14); snout.rotation.y = 0.7; knob.add(snout);
  // 双耳
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.13, 5), brass);
    ear.position.set(0.33 + s * 0.05, 0.71, -0.02 + s * 0.09);
    ear.rotation.z = s * 0.3; knob.add(ear);
  }
  // 四足
  for (const [lx, lz] of [[-0.26, 0.16], [-0.26, -0.16], [0.2, 0.16], [0.2, -0.16]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.17, 6), brassD);
    leg.position.set(lx, 0.26, lz); knob.add(leg);
  }
  // 尾（向上卷曲）
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.42, 0.3, 0.02),
    new THREE.Vector3(-0.58, 0.44, 0.12),
    new THREE.Vector3(-0.52, 0.6, 0.22),
    new THREE.Vector3(-0.38, 0.62, 0.18),
  ]);
  const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 16, 0.04, 6, false), brass);
  knob.add(tail);
  tilt.add(knob);

  g.position.y = 0.1;
  return g;
}

// 崖墓悬棺：整木刳成的船形棺
export function makeArtifactCoffin() {
  const g = new THREE.Group();
  const woodMap = makeWoodTexture(3, 1);
  const woodMat = mat(0x6b4a2c, { map: woodMap, flat: false, roughness: 0.92, unique: true });
  const woodDark = mat(0x4a3220, { flat: false, roughness: 0.95, unique: true });

  // 棺身：半圆形截面沿 Z 挤出（刳木为舟的形态）
  const shape = new THREE.Shape();
  shape.moveTo(-0.44, 0);
  shape.absarc(0, 0, 0.44, Math.PI, Math.PI * 2, false);
  shape.lineTo(-0.44, 0);
  const hullGeo = new THREE.ExtrudeGeometry(shape, { depth: 2.3, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2, curveSegments: 14 });
  hullGeo.translate(0, 0, -1.15);
  const hull = new THREE.Mesh(hullGeo, woodMat);
  hull.castShadow = true; g.add(hull);

  // 棺盖
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.11, 2.34), woodMat);
  lid.position.y = 0.045; lid.castShadow = true; g.add(lid);
  // 盖脊
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 2.34), woodDark);
  ridge.position.y = 0.13; g.add(ridge);

  // 两端封板（略高，向上微翘）
  for (const sz of [-1, 1]) {
    const end = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.09), woodMat);
    end.position.set(0, 0.12, sz * 1.16);
    end.rotation.x = sz * 0.06;
    end.castShadow = true; g.add(end);
    // 端头挡木
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.98, 8), woodDark);
    cap.rotation.z = Math.PI / 2;
    cap.position.set(0, 0.4, sz * 1.2); g.add(cap);
  }

  // 藤索捆扎两道
  for (const z of [-0.62, 0.62]) {
    const rope = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.032, 5, 26, Math.PI), mat(0x9a8358, { flat: false, roughness: 0.95, unique: true }));
    rope.rotation.z = Math.PI;
    rope.position.set(0, 0.02, z);
    rope.scale.set(1, 1, 1);
    g.add(rope);
    // 索结
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(0x8a744c, { flat: false, roughness: 0.95 }));
    knot.position.set(0, 0.42, z); g.add(knot);
  }
  g.rotation.y = 0.35;
  g.position.y = 0.15;
  return g;
}

// 龙虎山铜钟：蒲牢钮 + 云雷纹 + 钟乳
export function makeArtifactBell() {
  const g = new THREE.Group();
  const cloudTex = makeCloudThunderTexture(8, 1);
  const patina = makeBronzeTexture(1);
  const bronze = new THREE.MeshStandardMaterial({
    color: 0x8f9468, map: patina, roughness: 0.44, metalness: 0.62,
  });

  // 钟身（Lathe 剖面）
  const prof = [
    [0.00, 0.00], [0.24, 0.00], [0.30, -0.06], [0.335, -0.16],
    [0.35, -0.34], [0.375, -0.62], [0.415, -0.95], [0.47, -1.25],
    [0.55, -1.5], [0.66, -1.68], [0.78, -1.78], [0.80, -1.82],
    [0.76, -1.84], [0.70, -1.80],
  ];
  const pts = prof.map(([r, y]) => new THREE.Vector2(r, y));
  const bellGeo = new THREE.LatheGeometry(pts, 40);
  const bell = new THREE.Mesh(bellGeo, bronze);
  bell.castShadow = true; g.add(bell);

  // 腰部云雷纹带
  const bandGeo = new THREE.CylinderGeometry(0.40, 0.44, 0.42, 40, 1, true);
  const bandMat = new THREE.MeshStandardMaterial({
    color: 0x9aa072, map: cloudTex, roughness: 0.5, metalness: 0.55,
    side: THREE.DoubleSide, transparent: false,
  });
  const band = new THREE.Mesh(bandGeo, bandMat);
  band.position.y = -0.78; g.add(band);

  // 钟乳（四排，每排 12 枚）
  for (let row = 0; row < 4; row++) {
    const yy = -0.98 - row * 0.16;
    const rr = 0.455 + row * 0.045;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + row * 0.26;
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.028, 7, 6), bronze);
      stud.position.set(Math.cos(a) * rr, yy, Math.sin(a) * rr);
      stud.scale.set(1, 1.25, 1);
      g.add(stud);
    }
  }

  // 钟唇加厚环
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.77, 0.045, 6, 44), bronze);
  lip.rotation.x = Math.PI / 2; lip.position.y = -1.8; g.add(lip);

  // 蒲牢钮（伏龙）
  const knobG = new THREE.Group();
  const kc = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.2, 0.02, 0), new THREE.Vector3(-0.1, 0.24, 0.04),
    new THREE.Vector3(0.06, 0.3, 0), new THREE.Vector3(0.2, 0.2, -0.02),
  ]);
  const kBody = new THREE.Mesh(new THREE.TubeGeometry(kc, 18, 0.075, 8, false), bronze);
  knobG.add(kBody);
  const kHead = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), bronze);
  kHead.scale.set(1.15, 0.95, 1.2); kHead.position.set(0.235, 0.2, -0.02);
  knobG.add(kHead);
  for (const s of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.1, 5), bronze);
    horn.position.set(0.22, 0.3, -0.02 + s * 0.055);
    horn.rotation.z = -0.35; knobG.add(horn);
  }
  const kTail = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.022, 5, 12, Math.PI * 1.4), bronze);
  kTail.position.set(-0.235, 0.11, 0.02); kTail.rotation.z = 1.2;
  knobG.add(kTail);
  knobG.position.y = 0.02;
  g.add(knobG);

  // 悬挂环
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.02, 6, 16), bronze);
  ring.position.y = 0.36; ring.rotation.x = Math.PI / 2; g.add(ring);

  // 钟舌
  const tongue = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.26, 6, 10), bronze);
  tongue.position.y = -1.55; g.add(tongue);

  g.position.y = 1.0;
  return g;
}

// 朱砂符箓（装裱成挂轴）
export function makeArtifactTalisman() {
  const g = new THREE.Group();
  const tex = makeTalismanTexture();

  // 绫绢装裱（底衬）
  const silk = new THREE.Mesh(
    new THREE.PlaneGeometry(0.98, 1.98),
    mat(0x2f4a42, { flat: false, roughness: 0.95, unique: true }),
  );
  silk.position.z = -0.012;
  silk.receiveShadow = true;
  g.add(silk);

  // 符纸本体
  const paper = new THREE.Mesh(
    new THREE.PlaneGeometry(0.82, 1.62),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0.0, side: THREE.DoubleSide }),
  );
  paper.position.z = 0.002;
  paper.castShadow = true;
  g.add(paper);

  // 上下天杆地杆
  const woodMat = mat(0x4a3220, { flat: false, roughness: 0.55, unique: true });
  for (const yy of [0.965, -0.965]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.14, 12), woodMat);
    rod.rotation.z = Math.PI / 2;
    rod.position.y = yy;
    rod.castShadow = true;
    g.add(rod);
    // 轴头
    for (const sx of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.07, 12),
        mat(0xc9a227, { flat: false, metalness: 0.7, roughness: 0.3 }));
      cap.rotation.z = Math.PI / 2;
      cap.position.set(sx * 0.58, yy, 0);
      g.add(cap);
    }
  }
  // 挂绳
  const cordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.3, 0.99, 0), new THREE.Vector3(-0.12, 1.16, 0),
    new THREE.Vector3(0, 1.19, 0), new THREE.Vector3(0.12, 1.16, 0),
    new THREE.Vector3(0.3, 0.99, 0),
  ]);
  const cord = new THREE.Mesh(new THREE.TubeGeometry(cordCurve, 24, 0.008, 5, false), mat(0x8a744c, { flat: false }));
  g.add(cord);

  return g;
}

// 三足双耳龙纹铜香炉（依实物重制）
export function makeArtifactCenser() {
  const g = new THREE.Group();
  const cloudTex = makeCloudThunderTexture(6, 1);
  const patina = makeBronzeTexture(1.2);
  const bronze = new THREE.MeshStandardMaterial({ color: 0x7d7a52, map: patina, roughness: 0.46, metalness: 0.7 });
  const bronzeD = new THREE.MeshStandardMaterial({ color: 0x645f40, map: patina, roughness: 0.5, metalness: 0.7 });

  // 炉身：鼓腹收颈
  const prof = [
    [0.00, 0.00], [0.30, 0.00], [0.40, 0.06], [0.50, 0.18],
    [0.58, 0.36], [0.62, 0.56], [0.62, 0.74], [0.58, 0.90],
    [0.55, 1.00], [0.57, 1.04],
  ];
  const bodyGeo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 44);
  const body = new THREE.Mesh(bodyGeo, bronze);
  body.castShadow = true; body.receiveShadow = true; g.add(body);

  // 腹部云雷纹带
  const bandGeo = new THREE.CylinderGeometry(0.615, 0.615, 0.34, 44, 1, true);
  const band = new THREE.Mesh(bandGeo, new THREE.MeshStandardMaterial({
    color: 0x8b895e, map: cloudTex, roughness: 0.52, metalness: 0.66, side: THREE.DoubleSide,
  }));
  band.position.y = 0.55; g.add(band);

  // 口沿
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.565, 0.045, 8, 44), bronzeD);
  rim.rotation.x = Math.PI / 2; rim.position.y = 1.03; g.add(rim);

  // 三足（S 形兽足）
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    const ox = Math.cos(a) * 0.36, oz = Math.sin(a) * 0.36;
    const legCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(ox, 0.2, oz),
      new THREE.Vector3(ox * 1.35, -0.06, oz * 1.35),
      new THREE.Vector3(ox * 1.28, -0.3, oz * 1.28),
      new THREE.Vector3(ox * 1.05, -0.46, oz * 1.05),
    ]);
    const leg = new THREE.Mesh(new THREE.TubeGeometry(legCurve, 16, 0.075, 8, false), bronze);
    leg.castShadow = true; g.add(leg);
    // 兽面（足上端）
    const mask = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), bronzeD);
    mask.scale.set(1, 0.8, 1.2);
    mask.position.set(ox, 0.24, oz);
    mask.lookAt(0, 0.24, 0);
    g.add(mask);
    // 足端
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), bronzeD);
    foot.position.set(ox * 1.05, -0.48, oz * 1.05);
    foot.scale.set(1, 0.7, 1.15);
    g.add(foot);
  }

  // 双耳（S 形大耳，外侧上扬）
  for (const sx of [-1, 1]) {
    const earCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 0.55, 0.95, 0),
      new THREE.Vector3(sx * 0.88, 1.16, 0),
      new THREE.Vector3(sx * 0.94, 1.46, 0),
      new THREE.Vector3(sx * 0.78, 1.62, 0),
      new THREE.Vector3(sx * 0.62, 1.5, 0),
    ]);
    const ear = new THREE.Mesh(new THREE.TubeGeometry(earCurve, 26, 0.055, 8, false), bronze);
    ear.castShadow = true; g.add(ear);
    // 耳上卷云饰
    const curl = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.035, 6, 14, Math.PI * 1.6), bronzeD);
    curl.position.set(sx * 0.7, 1.56, 0);
    curl.rotation.y = Math.PI / 2;
    g.add(curl);
  }

  // 炉盖（穹顶）
  const lidProf = [
    [0.56, 1.04], [0.56, 1.10], [0.50, 1.20], [0.40, 1.30],
    [0.28, 1.38], [0.16, 1.44], [0.06, 1.47], [0.00, 1.48],
  ];
  const lidGeo = new THREE.LatheGeometry(lidProf.map(([r, y]) => new THREE.Vector2(r, y)), 44);
  const lid = new THREE.Mesh(lidGeo, bronze);
  lid.castShadow = true; g.add(lid);
  // 盖沿
  const lidRim = new THREE.Mesh(new THREE.TorusGeometry(0.565, 0.032, 6, 44), bronzeD);
  lidRim.rotation.x = Math.PI / 2; lidRim.position.y = 1.06; g.add(lidRim);
  // 盖面云纹
  const lidBand = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.16, 44, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x8b895e, map: cloudTex, roughness: 0.52, metalness: 0.66, side: THREE.DoubleSide }));
  lidBand.position.y = 1.22; g.add(lidBand);

  // 龙钮（蟠龙盘踞于盖顶）
  const dragon = new THREE.Group();
  const dc = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.14, 0, 0.02), new THREE.Vector3(0.02, 0.1, 0.14),
    new THREE.Vector3(-0.14, 0.18, 0.02), new THREE.Vector3(-0.04, 0.26, -0.12),
    new THREE.Vector3(0.12, 0.32, -0.02),
  ]);
  const dBody = new THREE.Mesh(new THREE.TubeGeometry(dc, 30, 0.055, 8, false), bronze);
  dragon.add(dBody);
  const dHead = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), bronze);
  dHead.scale.set(1.2, 1, 1.3); dHead.position.set(0.16, 0.34, 0);
  dragon.add(dHead);
  // 龙角
  for (const s of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.09, 5), bronzeD);
    horn.position.set(0.15, 0.43, s * 0.045);
    horn.rotation.x = s * 0.3; dragon.add(horn);
  }
  // 龙须
  for (const s of [-1, 1]) {
    const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.003, 0.14, 4), bronzeD);
    wh.position.set(0.245, 0.32, s * 0.03);
    wh.rotation.z = 1.15; wh.rotation.y = s * 0.3;
    dragon.add(wh);
  }
  // 龙爪
  for (const [dx, dz] of [[0.1, 0.08], [0.1, -0.08], [-0.02, 0.1]]) {
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.03, 7, 6), bronzeD);
    paw.position.set(dx, 0.03, dz); dragon.add(paw);
  }
  dragon.position.set(0, 1.46, 0);
  g.add(dragon);

  g.position.y = 0.5;
  return g;
}

/* ───────────── 灯光 ───────────── */
export function makeLights() {
  const g = new THREE.Group();
  const hemi = new THREE.HemisphereLight(0xe8f2ea, 0x6b5c46, 1.15);
  g.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d2, 2.7);
  sun.position.set(-60, 90, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const d = 90;
  sun.shadow.camera.left = -d; sun.shadow.camera.right = d;
  sun.shadow.camera.top = d; sun.shadow.camera.bottom = -d;
  sun.shadow.camera.far = 300;
  sun.shadow.bias = -0.0008;
  g.add(sun);
  const fill = new THREE.DirectionalLight(0x9fc4b6, 0.5);
  fill.position.set(50, 40, -60);
  g.add(fill);
  g.userData.sun = sun; g.userData.hemi = hemi; g.userData.fill = fill;
  return g;
}
