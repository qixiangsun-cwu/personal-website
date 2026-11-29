// VR 掐丝珐琅体验馆 —— 制作：以纹样线稿为底稿（描图→掐丝→点蓝→成品）
// 掐丝规范：铜丝必须沿线稿路径行进（线稿呈琥珀色路径点引导），偏离路径不计进度
// 点蓝智能：预计算封闭区域组件，点击自动吸附最近纹样区域并整体填满，附提示光点
// 底稿为竖幅（640×1024），与铜胎书签同比例、无变形铺满整个操作面
import { ENAMEL_COLORS } from './data.js';

const W = 760, H = 1000;
const DRAFT = { x: 130, y: 98, w: 500, h: 800 };     // 线稿摆放区域（铺满铜胎操作面）
const CELL = 8;                                      // 路径覆盖网格：8px 一格
const PINCH_GOAL = 0.4;                              // 掐丝目标：覆盖 40% 线路即满进度（铺满版线路更长）

const PATTERNS = {
  yun: { name: '祥云' },
  lan: { name: '兰花' }
};

// ---------- 简化底稿（粗金线、大分区、竖幅铺满书签） ----------
function newDraft() {
  const c = document.createElement('canvas'); c.width = 640; c.height = 1024;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fdfcf8';
  x.fillRect(0, 0, c.width, c.height);
  x.strokeStyle = '#b98a2e';
  x.lineJoin = 'round'; x.lineCap = 'round';
  return { c, x };
}
// 如意云头/花瓣剪影轮廓：沿环布置圆心，外凸圆弧相连成闭合花形
function cloudPath(cx, cy, R, lobes) {
  const p = new Path2D();
  const centers = [];
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2;
    centers.push({ x: cx + Math.cos(a) * R * 0.7, y: cy + Math.sin(a) * R * 0.62 });
  }
  const anchor = i => {
    const am = ((i + 0.5) / lobes) * Math.PI * 2;
    return { x: cx + Math.cos(am) * R * 0.98, y: cy + Math.sin(am) * R * 0.82 };
  };
  let prev = anchor(lobes - 1);
  p.moveTo(prev.x, prev.y);
  for (let i = 0; i < lobes; i++) {
    const c = centers[i], an = anchor(i);
    const r = Math.hypot(an.x - c.x, an.y - c.y);
    p.arc(c.x, c.y, r, Math.atan2(prev.y - c.y, prev.x - c.x), Math.atan2(an.y - c.y, an.x - c.x), false);
    prev = an;
  }
  p.closePath();
  return p;
}
// 兰叶：细长剑形闭合轮廓
function bladePath(bx, by, tx, ty, bow, width) {
  const p = new Path2D();
  const dx = tx - bx, dy = ty - by, L = Math.hypot(dx, dy);
  const nx = -dy / L, ny = dx / L;
  const mx = (bx + tx) / 2 + nx * bow, my = (by + ty) / 2 + ny * bow;
  p.moveTo(bx + nx * width, by + ny * width);
  p.quadraticCurveTo(mx + nx * width * 0.6, my + ny * width * 0.6, tx, ty);
  p.quadraticCurveTo(mx - nx * width * 0.6, my - ny * width * 0.6, bx - nx * width, by - ny * width);
  p.closePath();
  return p;
}
// 卷曲螺旋（掐丝云头经典卷）：由外向内渐收的开曲线
function curlPath(cx, cy, r, a0, turns, drift) {
  const p = new Path2D();
  const steps = Math.round(turns * 26);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = a0 + t * turns * Math.PI * 2;
    const rr = r * (1 - 0.72 * t);
    const px = cx + Math.cos(a) * rr + Math.sin(a * 0.9) * (drift || 0);
    const py = cy + Math.sin(a) * rr;
    if (i === 0) p.moveTo(px, py); else p.lineTo(px, py);
  }
  return p;
}
PATTERNS.yun.make = function () {
  const { c, x } = newDraft();
  x.lineWidth = 20;
  x.stroke(cloudPath(320, 150, 112, 6));                    // 顶云
  x.lineWidth = 13;
  x.stroke(curlPath(320, 150, 60, 2.4, 1.7));               // 顶云卷
  x.lineWidth = 22;
  x.stroke(cloudPath(320, 470, 205, 7));                    // 主云
  x.lineWidth = 15;
  x.stroke(curlPath(320, 470, 108, -0.6, 1.9, 6));          // 主云螺旋大卷
  x.beginPath(); x.arc(320, 470, 40, 0, Math.PI * 2); x.stroke();   // 云心圆珠
  x.lineWidth = 20;
  x.stroke(cloudPath(118, 762, 95, 6));                     // 左云
  x.stroke(cloudPath(522, 762, 95, 6));                     // 右云
  x.lineWidth = 13;
  x.stroke(curlPath(118, 762, 50, 2.2, 1.7));               // 左云卷
  x.stroke(curlPath(522, 762, 50, 4.1, 1.7));               // 右云卷
  x.lineWidth = 17;
  x.beginPath(); x.moveTo(225, 930);                        // 云尾飘带一（S 形大曲线）
  x.bezierCurveTo(340, 1000, 460, 900, 560, 955);
  x.stroke();
  x.beginPath(); x.moveTo(300, 975);                        // 云尾飘带二
  x.bezierCurveTo(400, 1010, 500, 965, 545, 935);
  x.stroke();
  x.lineWidth = 12;
  x.stroke(curlPath(560, 955, 38, 1.2, 1.5));               // 飘带收尾小卷
  return c;
};
PATTERNS.lan.make = function () {
  const { c, x } = newDraft();
  x.lineWidth = 20;
  x.stroke(bladePath(320, 990, 70, 620, -100, 36));         // 五片兰叶（铺满下部，叶身弯曲）
  x.stroke(bladePath(322, 990, 200, 470, -70, 32));
  x.stroke(bladePath(325, 990, 320, 425, -8, 32));
  x.stroke(bladePath(328, 990, 440, 470, 62, 32));
  x.stroke(bladePath(330, 990, 570, 620, 96, 36));
  x.lineWidth = 9;
  x.beginPath(); x.moveTo(316, 980);                        // 叶脉（随叶身弯曲的开线）
  x.quadraticCurveTo(240, 830, 105, 660);
  x.stroke();
  x.beginPath(); x.moveTo(321, 980);
  x.quadraticCurveTo(323, 800, 322, 500);
  x.stroke();
  x.beginPath(); x.moveTo(327, 980);
  x.quadraticCurveTo(410, 820, 545, 655);
  x.stroke();
  for (const [fx, fy, fr] of [[320, 235, 118], [132, 425, 85], [508, 430, 85]]) {
    x.lineWidth = 16;
    x.stroke(cloudPath(fx, fy, fr, 5));                     // 五瓣花剪影
    x.beginPath(); x.arc(fx, fy, fr * 0.24, 0, Math.PI * 2); x.stroke();   // 花心
  }
  x.lineWidth = 11;
  x.stroke(curlPath(320, 235, 76, 0.8, 1.6, 4));            // 主花花心外卷（花瓣卷曲感）
  x.lineWidth = 12;
  x.beginPath(); x.moveTo(320, 120);                        // 花茎曲线（连接主花与叶丛）
  x.bezierCurveTo(338, 190, 300, 270, 322, 370);
  x.stroke();
  x.beginPath(); x.moveTo(160, 560);                        // 侧花花茎
  x.bezierCurveTo(190, 610, 240, 650, 300, 700);
  x.stroke();
  x.beginPath(); x.moveTo(480, 565);
  x.bezierCurveTo(450, 615, 400, 655, 345, 700);
  x.stroke();
  return c;
};

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function createCraftCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const state = {
    stage: 1,            // 1描图 2掐丝 3点蓝 4成品
    pattern: 'yun',      // 纹样
    tasselColor: '#b03a2e',
    rot: 0,              // 成品旋转角（第4步拖动查看）
    strokes: []          // 铜丝分段笔划（视觉层）
  };
  let lastRotX = 0;

  // ---- 纹样底稿：同步生成，预计算 ①外部背景 ②金线网格（掐丝路径）③封闭区域组件（点蓝目标）----
  const assets = {};
  function ensurePattern(key) {
    if (assets[key]) return;
    assets[key] = { img: null, data: null, outside: null, W: 0, H: 0, CX: 0, CY: 0,
      cellDark: null, covered: null, coveredCount: 0, totalDark: 0,
      labels: null, regions: null, filled: new Set() };
    const a = assets[key];
    const img = a.img = PATTERNS[key].make();
    a.W = img.width; a.H = img.height;
    a.CX = Math.ceil(a.W / CELL); a.CY = Math.ceil(a.H / CELL);
    const d = a.data = img.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, a.W, a.H).data;
    const N = a.W * a.H;
    const bright = i => d[i * 4] > 215 && d[i * 4 + 1] > 210 && d[i * 4 + 2] > 200;
    // 外部背景（点蓝禁填区）
    const outside = new Uint8Array(N);
    const st = [];
    for (let i = 0; i < a.W; i++) st.push(i, N - a.W + i, i * a.W, i * a.W + a.W - 1);
    while (st.length) {
      const i = st.pop();
      if (outside[i] || !bright(i)) continue;
      outside[i] = 1;
      const x = i % a.W, y = (i / a.W) | 0;
      if (x > 0) st.push(i - 1);
      if (x < a.W - 1) st.push(i + 1);
      if (y > 0) st.push(i - a.W);
      if (y < a.H - 1) st.push(i + a.W);
    }
    a.outside = outside;
    // 金线网格：8px 格内有深色（金线）像素即为路径格
    const lum = i => d[i * 4] * 0.4 + d[i * 4 + 1] * 0.45 + d[i * 4 + 2] * 0.15;
    const cellDark = new Uint8Array(a.CX * a.CY);
    let total = 0;
    for (let cy = 0; cy < a.CY; cy++) for (let cx = 0; cx < a.CX; cx++) {
      let dark = 0;
      for (let yy = cy * CELL; yy < Math.min(cy * CELL + CELL, a.H); yy += 2) {
        for (let xx = cx * CELL; xx < Math.min(cx * CELL + CELL, a.W); xx += 2) {
          if (lum(yy * a.W + xx) < 195) { dark = 1; break; }
        }
        if (dark) break;
      }
      if (dark) { cellDark[cy * a.CX + cx] = 1; total++; }
    }
    a.cellDark = cellDark; a.covered = new Uint8Array(a.CX * a.CY);
    a.totalDark = total; a.coveredCount = 0;
    // 封闭区域组件：非金线、非背景的连通亮色区域（点蓝目标）
    const labels = new Int32Array(N);
    const regions = [];
    let nextLbl = 0;
    for (let s = 0; s < N; s++) {
      if (labels[s] || outside[s] || !bright(s)) continue;
      const id = ++nextLbl;
      const pix = [];
      const stk = [s];
      labels[s] = id;
      let sx = 0, sy = 0;
      while (stk.length) {
        const i = stk.pop();
        pix.push(i);
        sx += i % a.W; sy += (i / a.W) | 0;
        const x = i % a.W, y = (i / a.W) | 0;
        for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
          if (nx < 0 || ny < 0 || nx >= a.W || ny >= a.H) continue;
          const j = ny * a.W + nx;
          if (labels[j] || outside[j] || !bright(j)) continue;
          labels[j] = id;
          stk.push(j);
        }
      }
      if (pix.length >= 120)   // 过滤碎片噪点
        regions.push({ id, pix, area: pix.length, cx: sx / pix.length, cy: sy / pix.length });
      else for (const i of pix) labels[i] = -1;   // 小碎片不可填
    }
    a.labels = labels; a.regions = regions;
    render();
  }
  ensurePattern('yun'); ensurePattern('lan');

  function fillsFor(key) {
    const a = assets[key];
    if (!a.fills) {
      const c = document.createElement('canvas'); c.width = a.W; c.height = a.H;
      a.fills = { canvas: c, ctx: c.getContext('2d') };
    }
    return a.fills;
  }

  // ---------- 绘制 ----------
  function drawPlate() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#22201d';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    if (state.stage >= 4) {
      ctx.translate(380, 500);
      ctx.rotate(state.rot);
      ctx.translate(-380, -500);
    }
    // 铜胎书签
    const x = 130, y = 36, w = 500, h = 864, r = 60;
    const plate = new Path2D();
    plate.moveTo(x + r, y);
    plate.arcTo(x + w, y, x + w, y + h, r);
    plate.arcTo(x + w, y + h, x, y + h, r);
    plate.arcTo(x, y + h, x, y, r);
    plate.arcTo(x, y, x + w, y, r);
    plate.closePath();
    state.plate = plate;
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#c9a35f');
    g.addColorStop(0.5, '#b28a4a');
    g.addColorStop(1, '#9a7538');
    ctx.fillStyle = g;
    ctx.fill(plate);
    ctx.strokeStyle = '#e8cf96';
    ctx.lineWidth = 6;
    ctx.stroke(plate);
    // 穿绳孔
    ctx.beginPath();
    ctx.arc(380, 66, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#3a2f1d';
    ctx.fill();
    ctx.strokeStyle = '#6b5230';
    ctx.stroke();
    ctx.restore();
  }

  function drawTassel() {
    ctx.strokeStyle = state.tasselColor;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(380, 900);
    ctx.lineTo(380, 933);
    ctx.stroke();
    ctx.fillStyle = state.tasselColor;
    ctx.beginPath();
    ctx.ellipse(380, 963, 24, 30, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e6b422';
    ctx.fillRect(361, 925, 38, 10);
  }

  function drawDraft() {
    const a = assets[state.pattern];
    if (!a || !a.img) return;
    ctx.save();
    ctx.clip(state.plate);
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(a.img, DRAFT.x, DRAFT.y, DRAFT.w, DRAFT.h);
    ctx.restore();
  }

  function drawFills() {
    const a = assets[state.pattern];
    if (!a || !a.img) return;
    const f = fillsFor(state.pattern);
    ctx.save();
    ctx.clip(state.plate);
    ctx.drawImage(f.canvas, DRAFT.x, DRAFT.y, DRAFT.w, DRAFT.h);
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(a.img, DRAFT.x, DRAFT.y, DRAFT.w, DRAFT.h);
    ctx.restore();
  }

  // 掐丝引导：线稿路径点（未掐到的金线呈琥珀色小点，掐过的被铜丝盖住）
  function drawGuide() {
    const a = assets[state.pattern];
    if (!a || !a.cellDark) return;
    ctx.save();
    ctx.clip(state.plate);
    const sx = DRAFT.w / a.W, sy = DRAFT.h / a.H;
    ctx.fillStyle = 'rgba(255,190,90,0.55)';
    for (let cy = 0; cy < a.CY; cy++) for (let cx = 0; cx < a.CX; cx++) {
      const j = cy * a.CX + cx;
      if (a.cellDark[j] && !a.covered[j]) {
        ctx.beginPath();
        ctx.arc(DRAFT.x + (cx * CELL + CELL / 2) * sx, DRAFT.y + (cy * CELL + CELL / 2) * sy, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawTrail() {
    const strokes = state.strokes;
    if (!strokes.length) return;
    ctx.save();
    ctx.clip(state.plate);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#d89a45';
    ctx.shadowColor = 'rgba(255,215,140,0.85)';
    ctx.shadowBlur = 8;
    ctx.lineWidth = 10;
    for (const st of strokes) {
      const pts = st.pts;
      if (pts.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 指尖镊子高亮
  function drawTip() {
    const cur = state.strokes[state.strokes.length - 1];
    if (!cur) return;
    const tip = cur.pts[cur.pts.length - 1];
    ctx.save();
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 14, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,236,180,0.95)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  // 点蓝提示：未填区域质心处的提示光点（大区域优先）
  function drawFillHints() {
    const a = assets[state.pattern];
    if (!a || !a.regions) return;
    const sx = DRAFT.w / a.W, sy = DRAFT.h / a.H;
    const top = [...a.regions].sort((p, q) => q.area - p.area).slice(0, 12);
    ctx.save();
    ctx.clip(state.plate);
    for (const r of top) {
      if (a.filled.has(r.id)) continue;
      const px = DRAFT.x + r.cx * sx, py = DRAFT.y + r.cy * sy;
      const rad = Math.max(6, Math.min(16, Math.sqrt(r.area) * sx * 0.4));
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fill();
    }
    ctx.restore();
  }

  function render() {
    drawPlate();
    ctx.save();
    if (state.stage >= 4) {
      ctx.translate(380, 500);
      ctx.rotate(state.rot);
      ctx.translate(-380, -500);
    }
    if (state.stage >= 3) {
      drawFills();
    } else {
      drawDraft();
      if (state.stage === 2) { drawGuide(); drawTrail(); drawTip(); }
    }
    if (state.stage === 3) drawFillHints();
    if (state.stage >= 4) drawTassel();
    if (state.stage >= 4) {
      ctx.fillStyle = 'rgba(176,58,46,0.9)';
      ctx.beginPath();
      ctx.arc(555, 175, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 20px serif';
      ctx.fillText('完工', 533, 183);
    }
    ctx.restore();
  }

  // ---------- 坐标换算 ----------
  const toImg = (px, py) => {
    const a = assets[state.pattern];
    return [
      Math.floor((px - DRAFT.x) / DRAFT.w * a.W),
      Math.floor((py - DRAFT.y) / DRAFT.h * a.H)
    ];
  };
  const toCell = (px, py) => {
    const a = assets[state.pattern];
    const [ix, iy] = toImg(px, py);
    const cx = Math.max(0, Math.min(a.CX - 1, ix >> 3));
    const cy = Math.max(0, Math.min(a.CY - 1, iy >> 3));
    return cy * a.CX + cx;
  };
  // 指针是否贴着线稿路径（所在格 3x3 邻域内有金线）
  function nearLine(px, py) {
    const a = assets[state.pattern];
    if (!a || !a.cellDark) return false;
    if (px < DRAFT.x || py < DRAFT.y || px >= DRAFT.x + DRAFT.w || py >= DRAFT.y + DRAFT.h) return false;
    const c = toCell(px, py);
    const cx = c % a.CX, cy = (c / a.CX) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= a.CX || ny >= a.CY) continue;
      if (a.cellDark[ny * a.CX + nx]) return true;
    }
    return false;
  }

  // ---------- 掐丝（第2步）：必须沿线稿路径 ----------
  function pinStart(px, py) {
    if (state.stage !== 2) return false;
    if (!nearLine(px, py)) return false;      // 必须从线稿路径上起丝
    state.strokes.push({ pts: [{ x: px, y: py }] });
    render();
    return true;
  }

  function pinMove(px, py) {
    if (state.stage !== 2 || !state.strokes.length) return 'idle';
    if (!nearLine(px, py)) return 'off';      // 偏离路径：铜丝不跟随、进度不计
    const a = assets[state.pattern];
    const st = state.strokes[state.strokes.length - 1];
    const last = st.pts[st.pts.length - 1];
    const d = Math.hypot(px - last.x, py - last.y);
    if (d < 5) return 'ok';
    st.pts.push({ x: px, y: py });
    // 沿段逐格标记覆盖（Bresenham + 笔刷半径：路径附近的金线格均计入贴合）
    if (a && a.cellDark) {
      const c0 = toCell(last.x, last.y), c1 = toCell(px, py);
      const x0 = c0 % a.CX, y0 = (c0 / a.CX) | 0, x1 = c1 % a.CX, y1 = (c1 / a.CX) | 0;
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let k = 0; k <= n; k++) {
        const xx = Math.round(x0 + (x1 - x0) * k / n), yy = Math.round(y0 + (y1 - y0) * k / n);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = xx + dx, ny = yy + dy;
          if (nx < 0 || ny < 0 || nx >= a.CX || ny >= a.CY) continue;
          const j = ny * a.CX + nx;
          if (a.cellDark[j] && !a.covered[j]) { a.covered[j] = 1; a.coveredCount++; }
        }
      }
    }
    render();
    return 'ok';
  }

  function pinchProgress() {
    const a = assets[state.pattern];
    if (!a || !a.totalDark) return 0;
    return Math.min(1, a.coveredCount / (a.totalDark * PINCH_GOAL));
  }

  // 撤销最近一段铜丝
  function undoStroke() {
    if (state.stage !== 2 || !state.strokes.length) return false;
    state.strokes.pop();
    render();
    return true;
  }

  // ---------- 点蓝（第3步）：吸附最近封闭区域，一键填满 ----------
  function fillRegion(a, hex, lbl) {
    const reg = a.regions.find(r => r.id === lbl);
    if (!reg) return false;
    const rgb = hexToRgb(hex);
    const f = fillsFor(state.pattern);
    const fid = f.ctx.getImageData(0, 0, a.W, a.H);
    for (const i of reg.pix) {
      fid.data[i * 4] = rgb.r;
      fid.data[i * 4 + 1] = rgb.g;
      fid.data[i * 4 + 2] = rgb.b;
      fid.data[i * 4 + 3] = 215;
    }
    f.ctx.putImageData(fid, 0, 0);
    a.filled.add(lbl);
    render();
    return true;
  }

  function floodFillAt(mx, my, hex) {
    const a = assets[state.pattern];
    if (!a || !a.labels || !a.regions) return false;
    if (mx < DRAFT.x - 24 || my < DRAFT.y - 24 || mx >= DRAFT.x + DRAFT.w + 24 || my >= DRAFT.y + DRAFT.h + 24) return false;
    const [ix, iy] = toImg(mx, my);
    const cx = Math.max(0, Math.min(a.W - 1, ix)), cy = Math.max(0, Math.min(a.H - 1, iy));
    const lbl = a.labels[cy * a.W + cx];
    if (lbl > 0) return fillRegion(a, hex, lbl);
    // 大容差吸附：在点击点附近 60px 方格内找最近的可用区域
    let best = 0, bestDist = 1e9;
    for (let dy = -30; dy <= 30; dy += 2) for (let dx = -30; dx <= 30; dx += 2) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= a.W || ny >= a.H) continue;
      const l = a.labels[ny * a.W + nx];
      if (l <= 0) continue;
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) { bestDist = dist; best = l; }
    }
    if (best) return fillRegion(a, hex, best);
    return false;
  }

  function fillCount() {
    const a = assets[state.pattern];
    return a ? a.filled.size : 0;
  }

  // 成品旋转（第4步）
  function rotStart(clientX) { lastRotX = clientX; }
  function rotMove(clientX) { state.rot += (clientX - lastRotX) * 0.01; lastRotX = clientX; }

  function reset() {
    state.stage = 1;
    state.strokes = [];
    state.rot = 0;
    for (const k of Object.keys(assets)) {
      const a = assets[k];
      a.fills = null;
      a.filled = new Set();
      if (a.covered) { a.covered.fill(0); a.coveredCount = 0; }
    }
    render();
  }

  render();
  return {
    canvas, state, render, reset,
    patterns: PATTERNS, colors: ENAMEL_COLORS,
    pinStart, pinMove, pinchProgress, undoStroke,
    floodFillAt, fillCount, rotStart, rotMove,
    ready: () => !!(assets[state.pattern] && assets[state.pattern].cellDark)
  };
}
