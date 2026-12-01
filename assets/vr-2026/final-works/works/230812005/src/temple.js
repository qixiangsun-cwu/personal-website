import * as THREE from 'three';
import { mat, rand, makeTileTexture } from './props.js';
import { noise2 } from './noise.js';

/* ============================================================
   天师府建筑构件库
   台基 / 柱网 / 斗拱 / 曲面屋顶 / 槅扇 / 山门 / 廊庑 / 钟鼓楼 / 法坛
   ============================================================ */

const CACHE = new Map();
const cached = (k, build) => { if (!CACHE.has(k)) CACHE.set(k, build()); return CACHE.get(k); };

export function tex(w, h, draw, opt = {}) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = opt.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.repeat.set(opt.rx ?? 1, opt.ry ?? 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/* ───────── 青砖墙 ───────── */
export function brickTexture(rx = 4, ry = 2) {
  return cached('brick' + rx + ry, () => tex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#6f6c62'; ctx.fillRect(0, 0, w, h);
    const rows = 16, cols = 8, bh = h / rows, bw = w / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * bw * 0.5;
      for (let c = -1; c < cols; c++) {
        const x = c * bw + off + 2, y = r * bh + 2;
        const g = 138 + Math.random() * 34;
        ctx.fillStyle = `rgb(${g},${g - 2},${g - 12})`;
        ctx.fillRect(x, y, bw - 4, bh - 4);
        ctx.fillStyle = 'rgba(255,255,255,.05)'; ctx.fillRect(x, y, bw - 4, 2);
        ctx.fillStyle = 'rgba(0,0,0,.06)'; ctx.fillRect(x, y + bh - 5, bw - 4, 2);
      }
    }
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = `rgba(70,72,62,${Math.random() * 0.07})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, rand(2, 16), rand(1, 3));
    }
  }, { rx, ry }));
}

/* ───────── 红漆柱 ───────── */
export function lacquerTexture(rx = 1, ry = 3) {
  return cached('lacquer' + rx + ry, () => tex(128, 256, (ctx, w, h) => {
    ctx.fillStyle = '#7b2b24'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 120; i++) {
      ctx.strokeStyle = `rgba(${60 + Math.random() * 60},${20 + Math.random() * 16},${16 + Math.random() * 12},.2)`;
      ctx.lineWidth = rand(0.5, 2.2);
      const x = Math.random() * w;
      ctx.beginPath(); ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + rand(-4, 4), h * 0.35, x + rand(-4, 4), h * 0.7, x + rand(-6, 6), h);
      ctx.stroke();
    }
    // 漆面高光
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255,180,150,.10)');
    g.addColorStop(0.28, 'rgba(255,200,170,.22)');
    g.addColorStop(0.55, 'rgba(60,10,8,.12)');
    g.addColorStop(1, 'rgba(255,170,140,.08)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, { rx, ry }));
}

/* ───────── 槅扇（透空棂格 + alpha） ───────── */
export function latticeTexture() {
  return cached('lattice', () => tex(256, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const wood = '#5b2a20', woodL = '#8a4132';
    // 外框
    ctx.fillStyle = wood;
    ctx.fillRect(0, 0, w, h);
    const m = 10;
    // 上段棂格（透空，规整方格 + 中心菱花）
    const topH = h * 0.60;
    ctx.clearRect(m, m, w - m * 2, topH - m);
    ctx.strokeStyle = wood; ctx.lineWidth = 10;
    ctx.strokeRect(m, m, w - m * 2, topH - m);
    ctx.lineWidth = 5;
    const gx = 4, gy = 6;
    for (let i = 1; i < gx; i++) {
      const x = m + (w - 2 * m) * i / gx;
      ctx.beginPath(); ctx.moveTo(x, m); ctx.lineTo(x, topH - m); ctx.stroke();
    }
    for (let j = 1; j < gy; j++) {
      const y = m + (topH - 2 * m) * j / gy;
      ctx.beginPath(); ctx.moveTo(m, y); ctx.lineTo(w - m, y); ctx.stroke();
    }
    // 中心菱花
    ctx.lineWidth = 4;
    const mcx = w / 2, mcy = topH / 2, rw = (w - 2 * m) * 0.13, rh = (topH - 2 * m) * 0.11;
    ctx.beginPath();
    ctx.moveTo(mcx, mcy - rh); ctx.lineTo(mcx + rw, mcy);
    ctx.lineTo(mcx, mcy + rh); ctx.lineTo(mcx - rw, mcy);
    ctx.closePath(); ctx.stroke();
    // 中绦环板
    ctx.fillStyle = '#4c2019';
    ctx.fillRect(m, topH, w - m * 2, h * 0.06);
    ctx.fillStyle = '#a9762f';
    ctx.fillRect(m + 6, topH + 8, w - m * 2 - 12, h * 0.06 - 16);
    // 下段裙板（实心，浅浮雕边线 + 小菱形）
    const skY = topH + h * 0.06 + 4, skH = h - skY - m;
    ctx.fillStyle = '#54241b'; ctx.fillRect(m, skY, w - m * 2, skH);
    ctx.strokeStyle = 'rgba(128,84,52,.95)'; ctx.lineWidth = 3;
    ctx.strokeRect(m + 14, skY + 14, w - m * 2 - 28, skH - 28);
    ctx.strokeStyle = 'rgba(186,146,80,.42)'; ctx.lineWidth = 2;
    ctx.strokeRect(m + 24, skY + 24, w - m * 2 - 48, skH - 48);
    const scx = w / 2, scy = skY + skH / 2;
    ctx.strokeStyle = 'rgba(186,146,80,.55)';
    ctx.beginPath();
    ctx.moveTo(scx, scy - 15); ctx.lineTo(scx + 15, scy);
    ctx.lineTo(scx, scy + 15); ctx.lineTo(scx - 15, scy);
    ctx.closePath(); ctx.stroke();
  }, { clamp: true }));
}

/* ───────── 匾额 ───────── */
export function plaqueTexture(text, opt = {}) {
  const bg = opt.bg || '#1d3a30', fg = opt.fg || '#e8c46a';
  return tex(1024, 320, (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,.10)');
    g.addColorStop(0.5, 'rgba(0,0,0,.05)');
    g.addColorStop(1, 'rgba(0,0,0,.25)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg; ctx.lineWidth = 8;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.strokeStyle = 'rgba(232,196,106,.45)'; ctx.lineWidth = 3;
    ctx.strokeRect(34, 34, w - 68, h - 68);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const size = Math.min(h * 0.56, (w * 0.78) / Math.max(1, text.length));
    ctx.font = `600 ${size}px "Songti SC","STSong","SimSun",serif`;
    ctx.fillText(text, w / 2, h * 0.54);
    // 落款小印
    ctx.fillStyle = '#b23a2f';
    ctx.fillRect(w - 92, h - 92, 46, 46);
    ctx.fillStyle = '#f3e7c9';
    ctx.font = '600 24px "Songti SC","SimSun",serif';
    ctx.fillText('道', w - 69, h - 70);
  }, { clamp: true });
}

/* ───────── 楹联 ───────── */
export function coupletTexture(text) {
  return tex(192, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#8d2f26'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(240,210,140,.55)'; ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#f2dca8';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const chars = text.split('');
    const step = (h - 90) / chars.length;
    const size = Math.min(step * 0.82, w * 0.62);
    ctx.font = `600 ${size}px "Songti SC","STSong","SimSun",serif`;
    chars.forEach((c, i) => ctx.fillText(c, w / 2, 60 + step * (i + 0.5)));
  }, { clamp: true });
}

/* ───────── 八卦石台面 ───────── */
export function baguaTexture() {
  return cached('bagua', () => tex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#8d8a7c'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(${90 + Math.random() * 70},${88 + Math.random() * 66},${78 + Math.random() * 60},.18)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, rand(1, 5), rand(1, 5));
    }
    const cx = w / 2, cy = h / 2, R = w * 0.4;
    // 外圈
    ctx.strokeStyle = '#4a463c'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.72, 0, Math.PI * 2); ctx.stroke();
    // 先天八卦：八组三爻
    const trigrams = [
      [1, 1, 1], [1, 1, 0], [1, 0, 1], [0, 1, 1],
      [0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0],
    ];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 - Math.PI / 2;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * R * 0.86, cy + Math.sin(a) * R * 0.86);
      ctx.rotate(a + Math.PI / 2);
      const bars = trigrams[k];
      for (let b = 0; b < 3; b++) {
        const y = (b - 1) * 26;
        ctx.fillStyle = '#3c382f';
        if (bars[b]) ctx.fillRect(-46, y - 6, 92, 13);
        else { ctx.fillRect(-46, y - 6, 38, 13); ctx.fillRect(8, y - 6, 38, 13); }
      }
      ctx.restore();
    }
    // 太极
    ctx.save(); ctx.translate(cx, cy);
    const r = R * 0.34;
    ctx.beginPath(); ctx.arc(0, 0, r, Math.PI / 2, Math.PI * 1.5);
    ctx.fillStyle = '#3a362e'; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, r, Math.PI * 1.5, Math.PI / 2);
    ctx.fillStyle = '#d8d2be'; ctx.fill();
    ctx.beginPath(); ctx.arc(0, -r / 2, r / 2, 0, Math.PI * 2); ctx.fillStyle = '#d8d2be'; ctx.fill();
    ctx.beginPath(); ctx.arc(0, r / 2, r / 2, 0, Math.PI * 2); ctx.fillStyle = '#3a362e'; ctx.fill();
    ctx.beginPath(); ctx.arc(0, -r / 2, r / 8, 0, Math.PI * 2); ctx.fillStyle = '#3a362e'; ctx.fill();
    ctx.beginPath(); ctx.arc(0, r / 2, r / 8, 0, Math.PI * 2); ctx.fillStyle = '#d8d2be'; ctx.fill();
    ctx.restore();
  }, { clamp: true }));
}

/* ───────── 石阶 / 台基 ───────── */
export function stoneTexture() {
  return cached('stone', () => tex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#9a968a'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const g = 120 + Math.random() * 70;
      ctx.fillStyle = `rgba(${g},${g - 3},${g - 12},.14)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, rand(1, 6), rand(1, 6));
    }
    // 板缝
    ctx.strokeStyle = 'rgba(60,58,52,.35)'; ctx.lineWidth = 2;
    for (let y = 0; y < h; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    for (let x = 0; x < w; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  }, { rx: 3, ry: 3 }));
}

/* ============================================================
   屋顶：双坡曲面（举折）+ 正脊 + 垂脊 + 翘角
   ============================================================ */
export function makeRoof(w, d, h, opt = {}) {
  const g = new THREE.Group();
  const ov = opt.ov ?? 1.5;
  const lift = opt.lift ?? 0.85;
  const halfW = w / 2 + ov;
  const halfD = d / 2 + ov;
  const NX = 26, NZ = 9;
  const pos = [], uv = [], idx = [];

  for (const sz of [1, -1]) {
    const start = pos.length / 3;
    for (let iz = 0; iz <= NZ; iz++) {
      const t = iz / NZ;
      for (let ix = 0; ix <= NX; ix++) {
        const u = ix / NX;
        const x = (u - 0.5) * 2 * halfW;
        const curve = 1 - Math.pow(1 - t, 1.55);
        const corner = Math.pow(Math.abs(x) / halfW, 5) * Math.pow(t, 2.4) * lift;
        const y = -h * curve + corner;
        pos.push(x, y, sz * t * halfD);
        uv.push(x / 0.62, (t * halfD) / 2.4);
      }
    }
    for (let iz = 0; iz < NZ; iz++) {
      for (let ix = 0; ix < NX; ix++) {
        const a = start + iz * (NX + 1) + ix;
        const b = a + 1, c = a + NX + 1, dd = c + 1;
        if (sz > 0) idx.push(a, c, b, b, c, dd);
        else idx.push(a, b, c, b, dd, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const tile = makeTileTexture(1, 1);
  const roofMat = new THREE.MeshStandardMaterial({
    map: tile, color: 0xbcc3c4, roughness: 0.7, metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const shell = new THREE.Mesh(geo, roofMat);
  shell.castShadow = true; shell.receiveShadow = true;
  g.add(shell);

  // 檐下天花（挡住屋顶背面的黑色）
  const soffitMat = new THREE.MeshStandardMaterial({
    color: 0x6b4a30, emissive: 0x3a2416, emissiveIntensity: 1.15,
    roughness: 0.95, side: THREE.DoubleSide,
  });
  const soffit = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.98, d * 0.98), soffitMat);
  soffit.rotation.x = Math.PI / 2;
  soffit.position.y = -h + 0.18;
  g.add(soffit);

  // 椽子（檐下）
  if (opt.rafters !== false) {
    const rafterMat = mat(0x6a4a2e, { roughness: 0.9 });
    const rCount = Math.round(w / 0.62);
    for (let i = 0; i <= rCount; i++) {
      const x = -w / 2 + (i / rCount) * w;
      for (const sz of [1, -1]) {
        const r = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.7), rafterMat);
        r.position.set(x, -h * 0.92, sz * (halfD - 0.36));
        r.rotation.x = sz * -0.2;
        g.add(r);
      }
    }
  }

  // 正脊
  const ridgeMat = mat(0x353b3c, { roughness: 0.75, metalness: 0.1 });
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.5, 0.46), ridgeMat);
  ridge.position.y = 0.2; ridge.castShadow = true; g.add(ridge);
  const ridge2 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.2, 0.6), ridgeMat);
  ridge2.position.y = 0.46; g.add(ridge2);

  // 鸱吻（两端）
  for (const sx of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.26, 1.15, 4), ridgeMat);
    fin.position.set(sx * (w / 2 + 0.3), 0.92, 0);
    fin.rotation.z = sx * -0.42; fin.rotation.y = Math.PI / 4;
    fin.castShadow = true; g.add(fin);
    const fin2 = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.6, 4), ridgeMat);
    fin2.position.set(sx * (w / 2 + 0.12), 0.62, 0);
    fin2.rotation.z = sx * -0.9; fin2.rotation.y = Math.PI / 4;
    g.add(fin2);
  }

  // 垂脊 + 翘角
  for (const sx of [-1, 1]) {
    for (const sz of [1, -1]) {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(sx * (halfW - 0.05), 0.1, 0),
        new THREE.Vector3(sx * (halfW - 0.02), -h * 0.55, sz * halfD * 0.5),
        new THREE.Vector3(sx * halfW, -h + lift * 0.55, sz * halfD),
      );
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.13, 5, false), ridgeMat);
      tube.castShadow = true; g.add(tube);
      // 翘角上挑
      const tip = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(sx * halfW, -h + lift * 0.5, sz * halfD),
        new THREE.Vector3(sx * (halfW + 0.32), -h + lift * 0.62, sz * (halfD + 0.32)),
        new THREE.Vector3(sx * (halfW + 0.5), -h + lift * 1.25, sz * (halfD + 0.55)),
      );
      const horn = new THREE.Mesh(new THREE.TubeGeometry(tip, 10, 0.11, 5, false), ridgeMat);
      horn.castShadow = true; g.add(horn);
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), ridgeMat);
      bead.position.copy(tip.v2); g.add(bead);
    }
  }
  return g;
}

/* ───────── 斗拱 ───────── */
export function makeDougong() {
  const g = new THREE.Group();
  const m = mat(0x3f6a58, { roughness: 0.7 });
  const gold = mat(0xb9922f, { roughness: 0.45, metalness: 0.35 });
  const dou = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.26, 0.44), m);
  dou.position.y = 0.13; g.add(dou);
  const gong = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.17, 0.2), m);
  gong.position.y = 0.34; g.add(gong);
  const ang = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 1.05), m);
  ang.position.set(0, 0.34, 0.36); ang.rotation.x = -0.3; g.add(ang);
  const up = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.15, 0.19), m);
  up.position.set(0, 0.52, 0.28); up.rotation.x = -0.22; g.add(up);
  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 0.2), gold);
  tip.position.set(0, 0.61, 0.32); tip.rotation.x = -0.22; g.add(tip);
  return g;
}

/* ============================================================
   殿堂 / 大门
   hall: 台基 + 柱网 + 墙 + 槅扇 + 斗拱 + 屋顶 + 匾额 + 楹联
   ============================================================ */
export function makeHall(o = {}) {
  const W = o.w ?? 18, D = o.d ?? 12, H = o.h ?? 7, TH = o.baseH ?? 0.9;
  const g = new THREE.Group();

  const stoneMap = stoneTexture();
  const baseMat = new THREE.MeshStandardMaterial({ map: stoneMap, roughness: 0.95, color: 0xcfcabb });
  const base = new THREE.Mesh(new THREE.BoxGeometry(W + 4.2, TH, D + 4.2), baseMat);
  base.position.y = TH / 2; base.castShadow = true; base.receiveShadow = true; g.add(base);
  // 台基石缝压边
  const edge = new THREE.Mesh(new THREE.BoxGeometry(W + 4.5, 0.14, D + 4.5), mat(0xb7b2a2, { roughness: 0.95 }));
  edge.position.y = TH - 0.02; g.add(edge);

  // 踏跺（自台基向外逐级降低）
  const steps = o.steps ?? 4;
  const stepW = o.stepW ?? 5.6;
  const run = 0.42;
  const baseFront = (D + 4.2) / 2;
  for (let i = 0; i < steps; i++) {
    const h = ((i + 1) / steps) * TH;
    const z = baseFront + (steps - 1 - i) * run + run / 2;
    const step = new THREE.Mesh(new THREE.BoxGeometry(stepW, h, run), baseMat);
    step.position.set(0, h / 2, z);
    step.castShadow = true; step.receiveShadow = true; g.add(step);
  }
  // 垂带（两侧斜栏板）
  const totalRun = steps * run;
  const slope = Math.atan2(TH, totalRun);
  for (const sx of [-1, 1]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.16, Math.hypot(totalRun, TH)),
      mat(0xb0aa99, { roughness: 0.95 }));
    band.position.set(sx * (stepW / 2 + 0.3), TH / 2, baseFront + totalRun / 2);
    band.rotation.x = slope;
    band.castShadow = true; band.receiveShadow = true; g.add(band);
  }

  // 柱网
  const bays = o.bays ?? 5;
  const colR = o.colR ?? 0.32;
  const colMat = new THREE.MeshStandardMaterial({ map: lacquerTexture(), color: 0xffffff, roughness: 0.52, metalness: 0.04 });
  const colXs = [];
  for (let i = 0; i <= bays; i++) colXs.push(-W / 2 + (i / bays) * W);
  const colZ = [D / 2 - 0.9, -D / 2 + 0.9];
  const colH = H;
  for (const cz of colZ) {
    for (const cx of colXs) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(colR * 0.92, colR, colH, 14), colMat);
      col.position.set(cx, TH + colH / 2, cz);
      col.castShadow = true; g.add(col);
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(colR * 1.42, colR * 1.5, 0.26, 12),
        mat(0xa7a396, { roughness: 0.92 }));
      plinth.position.set(cx, TH + 0.13, cz); plinth.receiveShadow = true; g.add(plinth);
    }
  }
  // 侧柱
  for (const sx of [-1, 1]) {
    for (let i = 1; i < 3; i++) {
      const cz = -D / 2 + (i / 3) * D;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(colR * 0.92, colR, colH, 12), colMat);
      col.position.set(sx * (W / 2 - 0.55), TH + colH / 2, cz);
      col.castShadow = true; g.add(col);
    }
  }

  // 墙：两侧 + 后墙
  const brick = new THREE.MeshStandardMaterial({ map: brickTexture(4, 2), color: 0xd8d3c4, roughness: 0.96 });
  const wallH = H - 0.55;
  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.55, wallH, D - 1.6), brick);
    side.position.set(sx * (W / 2 - 0.2), TH + wallH / 2, 0);
    side.castShadow = true; side.receiveShadow = true; g.add(side);
  }
  const back = new THREE.Mesh(new THREE.BoxGeometry(W - 0.8, wallH, 0.55), brick);
  back.position.set(0, TH + wallH / 2, -D / 2 + 0.2);
  back.castShadow = true; back.receiveShadow = true; g.add(back);

  // 室内暗腔（让槅扇后是深色室内，而不是穿帮的天空）
  const innerBox = new THREE.Mesh(new THREE.BoxGeometry(W - 1.5, wallH, D - 1.6),
    new THREE.MeshStandardMaterial({ color: 0x2a201a, roughness: 1, side: THREE.BackSide }));
  innerBox.position.set(0, TH + wallH / 2, 0);
  g.add(innerBox);

  // 殿内暖光（避免室内全黑）
  const interiorLamp = new THREE.PointLight(0xffb86a, 7, 18, 2);
  interiorLamp.position.set(0, TH + 4.4, -1);
  g.add(interiorLamp);

  // 前檐：槅扇（中间三间可开合）
  const latMap = latticeTexture();
  const doorMat = new THREE.MeshStandardMaterial({
    map: latMap, roughness: 0.8, transparent: true, alphaTest: 0.34, side: THREE.DoubleSide, depthWrite: true,
  });
  const doorW = (W - 1.2) / bays;
  const doorH = H - 1.05;
  const doors = [];
  for (let i = 0; i < bays; i++) {
    const cx = -W / 2 + doorW * (i + 0.5) + 0.15;
    const pivot = new THREE.Group();
    pivot.position.set(cx - doorW / 2 + 0.06, TH, D / 2 - 0.9);
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(doorW - 0.16, doorH), doorMat);
    leaf.position.set(doorW / 2 - 0.02, doorH / 2 + 0.1, 0);
    leaf.castShadow = true;
    pivot.add(leaf);
    g.add(pivot);
    doors.push(pivot);
  }

  // 额枋 / 平板枋
  const beamMat = mat(0x2f4a40, { roughness: 0.62 });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, 0.55, 0.42), beamMat);
  beam.position.set(0, TH + colH - 0.3, D / 2 - 0.9); g.add(beam);
  const beamB = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, 0.55, 0.42), beamMat);
  beamB.position.set(0, TH + colH - 0.3, -D / 2 + 0.9); g.add(beamB);
  for (const sx of [-1, 1]) {
    const sb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.55, D), beamMat);
    sb.position.set(sx * (W / 2 - 0.55), TH + colH - 0.3, 0); g.add(sb);
  }
  // 彩画金线
  const goldLine = mat(0xc9a227, { roughness: 0.4, metalness: 0.5 });
  for (const sx of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, 0.07, 0.46), goldLine);
    l.position.set(0, TH + colH - 0.52, sx > 0 ? D / 2 - 0.9 : -D / 2 + 0.9);
    g.add(l);
  }

  // 斗拱
  for (const cz of [D / 2 - 0.75, -D / 2 + 0.75]) {
    for (let i = 0; i <= bays * 2; i++) {
      const dg = makeDougong();
      dg.position.set(-W / 2 + (i / (bays * 2)) * W, TH + colH + 0.02, cz);
      dg.scale.setScalar(0.9);
      g.add(dg);
    }
  }

  // 屋顶
  const roofH = o.roofH ?? H * 0.42;
  const roof = makeRoof(W + 1.6, D + 1.6, roofH, { ov: o.ov ?? 1.25, lift: o.lift ?? 0.8 });
  roof.position.y = TH + colH + 0.95 + roofH;
  g.add(roof);

  // 匾额
  if (o.title) {
    const pw = Math.min(W * 0.34, 5.6), ph = pw * 0.31;
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.36, ph + 0.24, 0.16), mat(0x2a1d14, { roughness: 0.6 }));
    plaque.position.set(0, TH + colH + 0.18, D / 2 - 0.62);
    g.add(plaque);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph),
      new THREE.MeshStandardMaterial({ map: plaqueTexture(o.title), roughness: 0.55 }));
    face.position.set(0, TH + colH + 0.18, D / 2 - 0.53);
    face.userData.interact = o.plaqueUse || null;
    g.add(face);
    g.userData.plaque = face;
  }

  // 楹联
  if (o.couplet) {
    for (const sx of [-1, 1]) {
      const txt = sx < 0 ? o.couplet[0] : o.couplet[1];
      const cw = 0.62;
      const board = new THREE.Mesh(new THREE.BoxGeometry(cw, 4.0, 0.09), mat(0x6a231c, { roughness: 0.7 }));
      board.position.set(sx * 2.05, TH + 3.9, D / 2 - 0.72);
      g.add(board);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(cw - 0.06, 3.9),
        new THREE.MeshStandardMaterial({ map: coupletTexture(txt), roughness: 0.72 }));
      face.position.set(sx * 2.05, TH + 3.9, D / 2 - 0.67);
      g.add(face);
    }
  }

  // 室内：神龛 / 供桌
  if (o.shrine !== false) {
    const floor = new THREE.Mesh(new THREE.BoxGeometry(W - 1.4, 0.1, D - 1.8), mat(0x7a6a55, { roughness: 0.9 }));
    floor.position.set(0, TH + 0.05, 0); floor.receiveShadow = true; g.add(floor);

    const shrineMat = mat(0x53251c, { roughness: 0.65 });
    const shrine = new THREE.Mesh(new THREE.BoxGeometry(W * 0.5, 3.4, 1.0), shrineMat);
    shrine.position.set(0, TH + 1.7, -D / 2 + 1.9); shrine.castShadow = true; g.add(shrine);
    // 帷幔
    const curtainMat = new THREE.MeshStandardMaterial({ color: 0x8d2f26, roughness: 0.85, side: THREE.DoubleSide });
    for (const sx of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.9), curtainMat);
      c.position.set(sx * (W * 0.25 - 0.6), TH + 1.65, -D / 2 + 2.45); g.add(c);
    }
    // 牌位（抬高至神龛上部）
    const goldFrame = new THREE.Mesh(new THREE.BoxGeometry(1.66, 2.36, 0.1), mat(0xc9a227, { metalness: 0.55, roughness: 0.35 }));
    goldFrame.position.set(0, TH + 2.3, -D / 2 + 2.5); g.add(goldFrame);
    const tablet = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.2, 0.12), mat(0x2b1a12, { roughness: 0.6 }));
    tablet.position.set(0, TH + 2.3, -D / 2 + 2.56); g.add(tablet);
    const tFace = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 2.04),
      new THREE.MeshStandardMaterial({ map: plaqueTexture(o.shrineText || '玉皇大帝', { bg: '#241812' }), roughness: 0.6 }));
    tFace.position.set(0, TH + 2.3, -D / 2 + 2.63); g.add(tFace);

    // 供桌
    const tableMat = new THREE.MeshStandardMaterial({ map: lacquerTexture(1, 1), roughness: 0.55 });
    const table = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.9, 1.1), tableMat);
    table.position.set(0, TH + 0.55, -D / 2 + 4.3); table.castShadow = true; g.add(table);
    const apron = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.18, 1.2), mat(0xa97f2c, { roughness: 0.5, metalness: 0.35 }));
    apron.position.set(0, TH + 0.14, -D / 2 + 4.3); g.add(apron);
    g.userData.altar = new THREE.Vector3(0, TH + 1.0, -D / 2 + 4.3);
  }

  g.userData.doors = doors;
  g.userData.bounds = { w: W + 4.2, d: D + 4.2 };
  return g;
}

/* ============================================================
   山门 / 仪门：带券洞的墙体
   ============================================================ */
export function makeGate(o = {}) {
  const W = o.w ?? 22, H = o.h ?? 9, D = o.d ?? 6;
  const g = new THREE.Group();

  const baseMat = new THREE.MeshStandardMaterial({ map: stoneTexture(), color: 0xd0cbbc, roughness: 0.95 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(W + 2.4, 0.85, D + 1.6), baseMat);
  base.position.y = 0.425; base.receiveShadow = true; base.castShadow = true; g.add(base);

  // 墙体（挖三个券洞）
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, 0);
  shape.lineTo(W / 2, 0);
  shape.lineTo(W / 2, H);
  shape.lineTo(-W / 2, H);
  shape.lineTo(-W / 2, 0);
  const arches = o.arches ?? [[0, 3.4, 4.6], [-7.2, 2.2, 3.4], [7.2, 2.2, 3.4]];
  for (const [cx, hw, hh] of arches) {
    const p = new THREE.Path();
    p.moveTo(cx - hw, 0);
    p.lineTo(cx - hw, hh - hw);
    p.absarc(cx, hh - hw, hw, Math.PI, 0, true);
    p.lineTo(cx + hw, 0);
    p.lineTo(cx - hw, 0);
    shape.holes.push(p);
  }
  const wallGeo = new THREE.ExtrudeGeometry(shape, { depth: D, bevelEnabled: false, curveSegments: 18 });
  wallGeo.translate(0, 0, -D / 2);
  const wallMat = new THREE.MeshStandardMaterial({ map: brickTexture(0.26, 0.26), color: 0xdcd6c6, roughness: 0.97 });
  const wall = new THREE.Mesh(wallGeo, wallMat);
  wall.position.y = 0.85;
  wall.castShadow = true; wall.receiveShadow = true; g.add(wall);

  // 券洞石套
  for (const [cx, hw, hh] of arches) {
    const ringPts = [];
    const N = 16;
    for (let i = 0; i <= N; i++) {
      const a = Math.PI - (i / N) * Math.PI;
      ringPts.push(new THREE.Vector3(cx + Math.cos(a) * (hw + 0.16), 0.85 + hh - hw + Math.sin(a) * (hw + 0.16), 0));
    }
    for (const sz of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3(ringPts.map(p => new THREE.Vector3(p.x, p.y, sz * (D / 2 + 0.03))));
      const ring = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.085, 5, false), mat(0x9d9789, { roughness: 1 }));
      g.add(ring);
    }
    // 门槛
    const sill = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 0.4, 0.2, D + 0.5), mat(0x9d998c, { roughness: 0.95 }));
    sill.position.set(cx, 0.95, 0); g.add(sill);
  }

  // 门扇（仅中门，可开合）
  const doorMat = new THREE.MeshStandardMaterial({ map: lacquerTexture(1, 1), roughness: 0.6 });
  const pivots = [];
  for (const sx of [-1, 1]) {
    const p = new THREE.Group();
    p.position.set(sx * 3.4, 0.9, D / 2 - 0.2);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(3.3, 6.4, 0.16), doorMat);
    leaf.position.set(-sx * 1.65, 3.2, 0);
    p.add(leaf);
    // 门钉
    for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 5), mat(0xc9a227, { metalness: 0.6, roughness: 0.35 }));
      stud.position.set(-sx * (0.6 + c * 0.9), 1.2 + r * 1.05, 0.1);
      p.add(stud);
    }
    g.add(p);
    pivots.push(p);
  }

  // 额枋 + 斗拱 + 屋顶
  const beamMat = mat(0x8e3b30, { roughness: 0.6 });
  for (const sz of [-1, 1]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 0.6, 0.4), beamMat);
    beam.position.set(0, 0.85 + H - 0.2, sz * (D / 2 + 0.05)); g.add(beam);
  }
  for (let i = 0; i <= 12; i++) {
    const dg = makeDougong();
    dg.position.set(-W / 2 + (i / 12) * W, 0.85 + H + 0.1, D / 2 + 0.1);
    dg.scale.setScalar(0.95);
    g.add(dg);
  }
  const roof = makeRoof(W + 2.2, D + 1.4, 3.4, { ov: 1.5, lift: 0.85, rafters: false });
  roof.position.y = 0.85 + H + 0.95 + 3.4;
  g.add(roof);

  // 匾额
  const pw = 5.2, ph = 1.7;
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.4, ph + 0.28, 0.18), mat(0x2a1d14));
  plaque.position.set(0, 0.85 + H - 2.3, D / 2 + 0.35); g.add(plaque);
  const pface = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph),
    new THREE.MeshStandardMaterial({ map: plaqueTexture(o.title || '嗣汉天师府'), roughness: 0.55 }));
  pface.position.set(0, 0.85 + H - 2.3, D / 2 + 0.45); g.add(pface);

  g.userData.doorPivots = pivots;
  g.userData.bounds = { w: W + 2.4, d: D + 1.6 };
  return g;
}

/* ───────── 廊庑（沿 z 向） ───────── */
export function makeCorridor(len = 26, o = {}) {
  const g = new THREE.Group();
  const colMat = new THREE.MeshStandardMaterial({ map: lacquerTexture(1, 2), roughness: 0.55 });
  const n = Math.round(len / 3);
  for (let i = 0; i <= n; i++) {
    const z = -len / 2 + (i / n) * len;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 3.9, 10), colMat);
    col.position.set(0, 1.95, z); col.castShadow = true; g.add(col);
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 0.2, 10), mat(0xa7a396, { roughness: 0.9 }));
    plinth.position.set(0, 0.1, z); g.add(plinth);
    if (i < n) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.32, len / n), mat(0x8e3b30, { roughness: 0.62 }));
      beam.position.set(0, 3.78, z + len / n / 2); g.add(beam);
    }
    const dg = makeDougong();
    dg.position.set(0, 3.92, z); dg.scale.setScalar(0.6); g.add(dg);
  }
  // 单坡屋顶（朝院内一侧高）
  const roof = makeRoof(len + 1.2, 4.2, 1.5, { ov: 1.0, lift: 0.4 });
  roof.rotation.y = Math.PI / 2;
  roof.position.set(0, 5.65, 0);
  g.add(roof);
  // 挂落
  const lat = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.7),
    new THREE.MeshStandardMaterial({ map: latticeTexture(), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.8 }));
  lat.rotation.y = Math.PI / 2;
  lat.position.set(0, 3.35, 0);
  lat.scale.x = 1;
  g.add(lat);
  // 台基
  const floor = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.32, len), new THREE.MeshStandardMaterial({ map: stoneTexture(), color: 0xcac4b4, roughness: 0.95 }));
  floor.position.y = 0.16; floor.receiveShadow = true; g.add(floor);
  g.userData.len = len;
  return g;
}

/* ───────── 钟楼 / 鼓楼 ───────── */
export function makeTower(kind = 'bell') {
  const g = new THREE.Group();
  const W = 5.4, H1 = 3.6, H2 = 3.0;
  const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTexture(), color: 0xcdc7b7, roughness: 0.95 });
  const brickMat = new THREE.MeshStandardMaterial({ map: brickTexture(3, 2), color: 0xd6cfbd, roughness: 0.96 });
  // 台基
  const base = new THREE.Mesh(new THREE.BoxGeometry(W + 1.4, 0.7, W + 1.4), stoneMat);
  base.position.y = 0.35; base.receiveShadow = true; g.add(base);
  // 一层墙体
  const lo = new THREE.Mesh(new THREE.BoxGeometry(W, H1, W), brickMat);
  lo.position.y = 0.7 + H1 / 2; lo.castShadow = true; lo.receiveShadow = true; g.add(lo);
  // 券门
  for (const sz of [-1, 1]) {
    const hole = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.2, 0.4), mat(0x1a1410, { roughness: 1 }));
    hole.position.set(0, 0.7 + 1.2, sz * (W / 2)); g.add(hole);
  }
  // 平座
  const deck = new THREE.Mesh(new THREE.BoxGeometry(W + 1.2, 0.32, W + 1.2), mat(0x7a5a38, { roughness: 0.85 }));
  deck.position.y = 0.7 + H1 + 0.16; g.add(deck);
  // 栏杆
  const railMat = mat(0x8e3b30, { roughness: 0.6 });
  for (const sz of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(W + 1.2, 0.12, 0.12), railMat);
    rail.position.set(0, 0.7 + H1 + 0.9, sz * (W / 2 + 0.5)); g.add(rail);
    for (let i = 0; i <= 10; i++) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.65, 0.1), railMat);
      post.position.set(-(W + 1) / 2 + (i / 10) * (W + 1), 0.7 + H1 + 0.55, sz * (W / 2 + 0.5));
      g.add(post);
    }
  }
  // 二层（开敞）
  const colMat = new THREE.MeshStandardMaterial({ map: lacquerTexture(1, 1), roughness: 0.55 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, H2, 10), colMat);
    c.position.set(sx * (W / 2 - 0.5), 0.7 + H1 + 0.32 + H2 / 2, sz * (W / 2 - 0.5));
    c.castShadow = true; g.add(c);
  }
  const roof = makeRoof(W + 1.8, W + 1.8, 2.5, { ov: 1.3, lift: 0.8 });
  roof.position.y = 0.7 + H1 + 0.32 + H2 + 0.35 + 2.5;
  g.add(roof);

  if (kind === 'bell') {
    // 铜钟：悬于横梁
    const beam = new THREE.Mesh(new THREE.BoxGeometry(W - 0.6, 0.22, 0.22), mat(0x5e3a22));
    beam.position.y = 0.7 + H1 + 0.32 + H2 - 0.3; g.add(beam);
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.7 + H1 + 0.32 + H2 - 0.3, 0);
    const bell = makeSwingBell(1.9);
    bell.position.y = -0.25;
    pivot.add(bell);
    g.add(pivot);
    g.userData.swing = pivot;
  } else {
    // 大鼓
    const drum = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.3, 20), mat(0x8e3b30, { roughness: 0.7 }));
    body.rotation.z = Math.PI / 2; drum.add(body);
    for (const sx of [-1, 1]) {
      const skin = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, 0.08, 20), mat(0xe0d2ae, { roughness: 0.9 }));
      skin.rotation.z = Math.PI / 2; skin.position.x = sx * 0.66; drum.add(skin);
    }
    drum.position.set(0, 0.7 + H1 + 0.32 + 0.95, 0); g.add(drum);
    const stand = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.6, 0.7), mat(0x6b4a2c));
    stand.position.y = 0.7 + H1 + 0.32 + 0.3; g.add(stand);
    g.userData.drum = drum;
  }
  g.userData.bounds = { w: W + 1.4, d: W + 1.4 };
  return g;
}

export function makeSwingBell(h = 2.0) {
  const g = new THREE.Group();
  const bronze = new THREE.MeshStandardMaterial({ color: 0x6f7a52, metalness: 0.62, roughness: 0.4, map: null });
  const pts = [];
  const N = 14;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const r = 0.30 + Math.pow(t, 1.5) * 0.30 + Math.sin(t * 3.0) * 0.05;
    pts.push(new THREE.Vector2(r, -t * h));
  }
  const bell = new THREE.Mesh(new THREE.LatheGeometry(pts, 26), bronze);
  bell.castShadow = true; g.add(bell);
  // 钟口加厚
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.06, 6, 26), bronze);
  lip.rotation.x = Math.PI / 2; lip.position.y = -h; g.add(lip);
  // 钟钮
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.045, 6, 12), bronze);
  loop.position.y = 0.12; g.add(loop);
  // 钟乳（四层）
  for (let ring = 0; ring < 4; ring++) {
    const y = -0.5 - ring * (h * 0.19);
    const r = 0.44 + Math.pow((y + h) / h, 1.5) * 0.16;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), bronze);
      stud.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      g.add(stud);
    }
  }
  g.userData.bellBody = bell;
  return g;
}

/* ───────── 石碑 ───────── */
export function makeStele(text = '嗣汉天师府') {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.32, 0.9), mat(0xa9a496, { roughness: 0.95 }));
  base.position.y = 0.16; base.receiveShadow = true; g.add(base);
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.2, 0.24), mat(0xb5b0a1, { roughness: 0.92 }));
  body.position.y = 1.4; body.castShadow = true; g.add(body);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.34, 0.38), mat(0x9d988a, { roughness: 0.9 }));
  cap.position.y = 2.55; g.add(cap);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 1.7),
    new THREE.MeshStandardMaterial({ map: plaqueTexture(text, { bg: '#b9b4a5', fg: '#3b352c' }), roughness: 0.9 }));
  face.position.set(0, 1.45, 0.13); g.add(face);
  return g;
}

/* ───────── 幡杆 + 幡 ───────── */
export function makeBannerPole(text = '道法自然') {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 11, 10), mat(0x4a3320, { roughness: 0.9 }));
  pole.position.y = 5.5; pole.castShadow = true; g.add(pole);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.5, 8), mat(0xa7a294, { roughness: 0.95 }));
  base.position.y = 0.25; g.add(base);
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), mat(0xc9a227, { metalness: 0.6, roughness: 0.35 }));
  top.position.y = 11.05; g.add(top);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 5.2),
    new THREE.MeshStandardMaterial({ map: coupletTexture(text), side: THREE.DoubleSide, roughness: 0.9 }));
  flag.position.set(0.68, 7.6, 0);
  flag.castShadow = true;
  g.add(flag);
  g.userData.flag = flag;
  return g;
}

/* ───────── 大香炉（三足双耳鼎，带烟口） ───────── */
export function makeBigCenser(scale = 1) {
  const g = new THREE.Group();
  const bronze = new THREE.MeshStandardMaterial({ color: 0x6b7350, metalness: 0.6, roughness: 0.42 });
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const r = 0.52 + Math.sin(t * Math.PI * 0.9) * 0.30 + t * 0.05;
    pts.push(new THREE.Vector2(r, t * 0.92));
  }
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 26), bronze);
  body.position.y = 0.38; body.castShadow = true; g.add(body);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.055, 6, 28), bronze);
  rim.rotation.x = Math.PI / 2; rim.position.y = 1.3; g.add(rim);
  // 双耳
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.05, 6, 16, Math.PI), bronze);
    ear.position.set(sx * 0.8, 1.46, 0); ear.rotation.z = sx * -0.3; g.add(ear);
  }
  // 三足
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.55, 8), bronze);
    leg.position.set(Math.cos(a) * 0.5, 0.27, Math.sin(a) * 0.5);
    leg.rotation.z = Math.cos(a) * 0.18; leg.rotation.x = -Math.sin(a) * 0.18;
    g.add(leg);
  }
  // 炉盖（穹顶 + 蟠龙钮）
  const lidPts = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    lidPts.push(new THREE.Vector2(0.86 * Math.cos(t * Math.PI / 2), 1.3 + Math.sin(t * Math.PI / 2) * 0.46));
  }
  const lid = new THREE.Mesh(new THREE.LatheGeometry(lidPts, 24), bronze);
  lid.position.y = 0; g.add(lid);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), bronze);
  knob.position.y = 1.85; g.add(knob);
  g.scale.setScalar(scale);
  g.userData.smokeY = 2.0 * scale;
  return g;
}

/* ───────── 供桌五供（烛台 + 香插 + 供果） ───────── */
export function makeAltarSet() {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xb9922f, metalness: 0.62, roughness: 0.38 });
  for (const sx of [-1, 1]) {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 0.5, 8), gold);
    stick.position.set(sx * 0.9, 0.25, 0.1); g.add(stick);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.09, 0.1, 10), gold);
    cup.position.set(sx * 0.9, 0.55, 0.1); g.add(cup);
    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 8),
      new THREE.MeshStandardMaterial({ color: 0xe8dcc0, emissive: 0xffb45a, emissiveIntensity: 0.25, roughness: 0.7 }));
    candle.position.set(sx * 0.9, 0.75, 0.1); candle.userData.flame = true; g.add(candle);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.13, 6),
      new THREE.MeshBasicMaterial({ color: 0xffcf7a, transparent: true, opacity: 0.9 }));
    flame.position.set(sx * 0.9, 0.98, 0.1); flame.userData.flameTip = true; g.add(flame);
  }
  // 小香炉
  const small = makeBigCenser(0.34);
  small.position.set(0, 0, -0.1);
  g.add(small);
  // 供果
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8),
        new THREE.MeshStandardMaterial({ color: sx > 0 ? 0xc9622f : 0xb8a13c, roughness: 0.65 }));
      fruit.position.set(sx * 0.5 + (i - 1) * 0.16, 0.11 + (i === 1 ? 0.1 : 0), 0.22);
      g.add(fruit);
    }
  }
  return g;
}

/* ───────── 石灯 ───────── */
export function makeStoneLantern() {
  const g = new THREE.Group();
  const m = mat(0xa5a093, { roughness: 0.95 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.24, 8), m);
  base.position.y = 0.12; g.add(base);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 1.0, 8), m);
  shaft.position.y = 0.74; g.add(shaft);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.3, 0.18, 8), m);
  cap.position.y = 1.33; g.add(cap);
  const lightBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.5, 0.46),
    new THREE.MeshStandardMaterial({ color: 0xe8dcc0, emissive: 0xffc070, emissiveIntensity: 0.55, roughness: 0.8 }));
  lightBox.position.y = 1.66; lightBox.userData.glow = true; g.add(lightBox);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.36, 4), m);
  roof.position.y = 2.05; roof.rotation.y = Math.PI / 4; g.add(roof);
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), m);
  bead.position.y = 2.28; g.add(bead);
  return g;
}

/* ───────── 放生池（石栏 + 莲） ───────── */
export function makeLotusPond(w = 11, d = 6) {
  const g = new THREE.Group();
  // 池底（暗色，衬托水面）
  const basin = new THREE.Mesh(new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({ color: 0x2a3a30, roughness: 1 }));
  basin.rotation.x = -Math.PI / 2; basin.position.y = 0.01; g.add(basin);

  const water = new THREE.Mesh(new THREE.PlaneGeometry(w, d, 24, 16),
    new THREE.MeshStandardMaterial({ color: 0x3f6f60, roughness: 0.16, metalness: 0.12, transparent: true, opacity: 0.9 }));
  water.rotation.x = -Math.PI / 2; water.position.y = 0.09; g.add(water);
  const waterG = water.geometry;
  const pos = waterG.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    pos.setZ(i, Math.sin(x * 0.9) * 0.02 + Math.cos(y * 1.1) * 0.02);
  }
  waterG.computeVertexNormals();
  g.userData.water = water;

  // 池壁
  const rimMat = new THREE.MeshStandardMaterial({ map: stoneTexture(), color: 0xbfb9a8, roughness: 0.95 });
  for (const sz of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 0.55, 0.55), rimMat);
    wall.position.set(0, 0.1, sz * (d / 2 + 0.3)); wall.castShadow = true; g.add(wall);
  }
  for (const sx of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, d), rimMat);
    wall.position.set(sx * (w / 2 + 0.3), 0.1, 0); wall.castShadow = true; g.add(wall);
  }
  // 望柱
  for (let i = 0; i <= 6; i++) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.72, 0.26), rimMat);
      post.position.set(-w / 2 + (i / 6) * w, 0.36, sz * (d / 2 + 0.3)); g.add(post);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), rimMat);
      ball.position.set(-w / 2 + (i / 6) * w, 0.78, sz * (d / 2 + 0.3)); g.add(ball);
    }
  }
  // 荷叶
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f6b4a, roughness: 0.85, side: THREE.DoubleSide });
  for (let i = 0; i < 18; i++) {
    const l = new THREE.Mesh(new THREE.CircleGeometry(rand(0.24, 0.5), 12), leafMat);
    l.rotation.x = -Math.PI / 2 + rand(-0.08, 0.08);
    l.position.set(rand(-w / 2 + 0.6, w / 2 - 0.6), 0.12, rand(-d / 2 + 0.6, d / 2 - 0.6));
    g.add(l);
  }
  // 莲花
  const petalMat = new THREE.MeshStandardMaterial({ color: 0xe4a3a8, roughness: 0.7 });
  for (let i = 0; i < 6; i++) {
    const flower = new THREE.Group();
    const cx = rand(-w / 2 + 1, w / 2 - 1), cz = rand(-d / 2 + 1, d / 2 - 1);
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), petalMat);
      petal.scale.set(0.6, 1.4, 0.5);
      petal.position.set(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12);
      petal.rotation.z = Math.cos(a) * 0.5; petal.rotation.x = -Math.sin(a) * 0.5;
      flower.add(petal);
    }
    flower.position.set(cx, 0.18, cz);
    g.add(flower);
  }
  return g;
}

/* ───────── 万法宗坛（三层圆台 + 八卦台面） ───────── */
export function makeAltarPlatform() {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTexture(), color: 0xc4bead, roughness: 0.95 });
  const radii = [7.2, 5.4, 3.8];
  const heights = [0.42, 0.42, 0.42];
  let y = 0;
  radii.forEach((r, i) => {
    const tier = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.16, heights[i], 40), stoneMat);
    tier.position.y = y + heights[i] / 2;
    tier.castShadow = true; tier.receiveShadow = true;
    g.add(tier);
    y += heights[i];
  });
  const top = new THREE.Mesh(new THREE.CircleGeometry(3.7, 40),
    new THREE.MeshStandardMaterial({ map: baguaTexture(), roughness: 0.9 }));
  top.rotation.x = -Math.PI / 2;
  top.position.y = y + 0.01;
  g.add(top);
  // 围栏（底层）
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.85, 0.24), mat(0xb2ac9b, { roughness: 0.95 }));
    post.position.set(Math.cos(a) * 7.5, 0.9, Math.sin(a) * 7.5);
    g.add(post);
  }
  // 中央法印座
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.05, 1.1, 16), stoneMat);
  pedestal.position.y = y + 0.55; pedestal.castShadow = true; g.add(pedestal);
  const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.78, 0.16, 16),
    new THREE.MeshStandardMaterial({ color: 0x8d2f26, roughness: 0.85 }));
  cushion.position.y = y + 1.16; g.add(cushion);
  g.userData.topY = y;
  g.userData.seat = new THREE.Vector3(0, y + 1.3, 0);
  return g;
}
