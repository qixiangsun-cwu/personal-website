/**
 * artworks.js —— 文字类纹理：展签 / 前言板 / 标题墙
 * 画作本身改为加载 pic 里的真实画稿（见 world.js），这里只负责"展览文字"。
 */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SERIF = `"Source Han Serif SC", "Songti SC", "STSong", "SimSun", serif`;
export const SANS = `"Microsoft YaHei", "PingFang SC", system-ui, sans-serif`;

const SAKURA = '#E8A9BC';
const SAKURA_DEEP = '#C96A86';
const INK = '#3C2A31';
const INK_SOFT = 'rgba(60,42,49,0.58)';
const CREAM = '#FFFBF9';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 樱花小标记：五瓣 */
function sakuraMark(ctx, cx, cy, r, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = SAKURA;
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + i * Math.PI * 2 / 5;
    ctx.beginPath();
    ctx.ellipse(cx + Math.cos(a) * r * 0.52, cy + Math.sin(a) * r * 0.52, r * 0.44, r * 0.30, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = SAKURA_DEEP;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.19, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 展签：奶油底 + 樱粉描边 + 标题 / 系列 / 来历 */
export function createLabelCanvas(art) {
  const w = 760, h = 440;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#FFFCFA');
  bg.addColorStop(1, '#FDEEF2');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(201,144,155,0.42)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);

  // 顶部樱粉细条
  ctx.fillStyle = SAKURA;
  ctx.globalAlpha = 0.85;
  ctx.fillRect(0, 0, w, 5);
  ctx.globalAlpha = 1;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK;
  ctx.font = `600 44px ${SERIF}`;
  ctx.fillText(art.title, 34, 84);

  ctx.fillStyle = 'rgba(201,106,134,0.9)';
  ctx.font = `italic 24px ${SERIF}`;
  ctx.fillText(art.en || '', 36, 120);

  ctx.strokeStyle = 'rgba(232,169,188,0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(34, 146); ctx.lineTo(w - 34, 146); ctx.stroke();

  ctx.fillStyle = INK_SOFT;
  ctx.font = `500 22px ${SANS}`;
  ctx.fillText(art.series || '', 34, 186);

  ctx.fillStyle = 'rgba(60,42,49,0.42)';
  ctx.font = `20px ${SANS}`;
  const origin = art.origin || '';
  ctx.fillText(origin.length > 30 ? origin.slice(0, 30) + '…' : origin, 34, 220);

  ctx.fillStyle = 'rgba(201,106,134,0.7)';
  ctx.font = `18px ${SANS}`;
  ctx.fillText('靠近查看细节 · 按 E 或扳机键打开作品信息', 34, 268);

  ctx.fillStyle = 'rgba(60,42,49,0.30)';
  ctx.font = `16px ${SANS}`;
  ctx.fillText('SHINING NIKKI · 樱色之境', 34, 320);

  // 编号 + 樱花
  sakuraMark(ctx, w - 62, 62, 22, 0.85);
  ctx.fillStyle = 'rgba(60,42,49,0.35)';
  ctx.font = `600 20px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText(art.id, w - 34, 120);
  ctx.textAlign = 'left';

  return c;
}

/** 展览前言展板 */
export function createPrefaceCanvas(preface) {
  const w = 1400, h = 1000;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#FFFBFA');
  bg.addColorStop(0.55, '#FDF1F4');
  bg.addColorStop(1, '#F9E2E8');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // 角落樱花，极淡
  sakuraMark(ctx, w - 120, 118, 92, 0.10);
  sakuraMark(ctx, 96, h - 108, 58, 0.08);

  ctx.strokeStyle = 'rgba(232,169,188,0.5)';
  ctx.lineWidth = 3;
  ctx.strokeRect(48, 48, w - 96, h - 96);
  ctx.strokeStyle = 'rgba(201,144,155,0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(62, 62, w - 124, h - 124);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = 'rgba(201,106,134,0.85)';
  ctx.font = `500 26px ${SANS}`;
  ctx.letterSpacing = '8px';
  ctx.fillText('CURATORIAL NOTE', 150, 168);
  ctx.letterSpacing = '0px';

  ctx.fillStyle = INK;
  ctx.font = `700 92px ${SERIF}`;
  ctx.fillText(preface.title, 148, 268);

  ctx.fillStyle = 'rgba(201,106,134,0.9)';
  ctx.font = `500 32px ${SANS}`;
  ctx.letterSpacing = '12px';
  ctx.fillText(preface.en, 150, 322);
  ctx.letterSpacing = '0px';

  ctx.strokeStyle = 'rgba(232,169,188,0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(150, 364); ctx.lineTo(640, 364); ctx.stroke();

  ctx.fillStyle = 'rgba(60,42,49,0.86)';
  ctx.font = `34px ${SERIF}`;
  preface.lines.forEach((line, i) => ctx.fillText(line, 150, 442 + i * 62));

  ctx.fillStyle = 'rgba(60,42,49,0.45)';
  ctx.font = `24px ${SANS}`;
  ctx.fillText(preface.date, 150, 862);
  ctx.fillText(preface.footer, 150, 902);

  // 右下角印章：樱
  ctx.strokeStyle = 'rgba(201,106,134,0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(w - 288, h - 250, 148, 148);
  ctx.fillStyle = 'rgba(201,106,134,0.9)';
  ctx.font = `600 62px ${SERIF}`;
  ctx.textAlign = 'center';
  ctx.fillText('樱', w - 214, h - 152);

  return c;
}

/** 墙上大字（入口标题墙） */
export function createTitleWallCanvas(gallery) {
  const w = 1600, h = 470;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // 极淡樱粉底板：让标题墙从墙面里"浮"出来，而不是文字直接飘在墙上
  const bg = ctx.createLinearGradient(0, 0, w * 0.35, h);
  bg.addColorStop(0, 'rgba(253, 240, 244, 0.90)');
  bg.addColorStop(0.55, 'rgba(252, 233, 239, 0.90)');
  bg.addColorStop(1, 'rgba(249, 224, 232, 0.90)');
  roundRect(ctx, 3, 3, w - 6, h - 6, 6);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(217, 108, 140, 0.30)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // 内细线（双线裱边）
  ctx.strokeStyle = 'rgba(217, 108, 140, 0.16)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, 22, 22, w - 44, h - 44, 3);
  ctx.stroke();

  ctx.fillStyle = 'rgba(60,42,49,0.90)';
  ctx.font = `700 148px ${SERIF}`;
  ctx.fillText(gallery.title, w / 2, 192);
  const tw = ctx.measureText(gallery.title).width;

  ctx.strokeStyle = 'rgba(232,169,188,0.75)';
  ctx.lineWidth = 2;
  [1, -1].forEach(s => {
    const x0 = w / 2 + s * (tw / 2 + 44);
    ctx.beginPath();
    ctx.moveTo(x0, 142); ctx.lineTo(x0 + s * 104, 142);
    ctx.stroke();
    sakuraMark(ctx, x0 + s * 118, 142, 13, 0.75);
  });

  ctx.fillStyle = 'rgba(201,106,134,0.95)';
  ctx.font = `500 34px ${SANS}`;
  ctx.letterSpacing = '16px';
  ctx.fillText('SHINING NIKKI · A FAN ART EXHIBITION', w / 2 + 8, 270);
  ctx.letterSpacing = '0px';

  ctx.fillStyle = 'rgba(201,144,155,0.45)';
  ctx.fillRect(w / 2 - 250, 306, 500, 2);

  ctx.fillStyle = 'rgba(60,42,49,0.66)';
  ctx.font = `300 28px ${SANS}`;
  ctx.letterSpacing = '5px';
  ctx.fillText(gallery.date, w / 2, 362);
  ctx.font = `400 25px ${SANS}`;
  ctx.letterSpacing = '7px';
  ctx.fillText('闪耀暖暖　·　无限暖暖　·　二十三件展品　·　请勿触碰', w / 2, 408);
  ctx.letterSpacing = '0px';

  return c;
}

/** 画架上的小说明牌 */
export function createEaselPlateCanvas(art) {
  const w = 560, h = 168;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(255,251,249,0.96)';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = SAKURA;
  ctx.fillRect(0, h - 5, w, 5);

  ctx.fillStyle = INK;
  ctx.font = `600 30px ${SERIF}`;
  ctx.fillText(art.title, 24, 52);
  ctx.fillStyle = 'rgba(201,106,134,0.85)';
  ctx.font = `19px ${SANS}`;
  ctx.fillText(art.series, 24, 88);
  ctx.fillStyle = 'rgba(60,42,49,0.40)';
  ctx.font = `17px ${SANS}`;
  const o = art.origin || '';
  ctx.fillText(o.length > 26 ? o.slice(0, 26) + '…' : o, 24, 120);
  ctx.fillStyle = 'rgba(60,42,49,0.28)';
  ctx.font = `15px ${SANS}`;
  ctx.fillText(art.id, 24, 148);
  return c;
}

/** 樱花贴图（漂浮花瓣用） */
export function createPetalCanvas() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s * 0.42, s * 0.38, 1, s / 2, s / 2, s * 0.48);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.45, 'rgba(250,201,215,0.92)');
  g.addColorStop(1, 'rgba(238,160,183,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(s / 2, s / 2, s * 0.26, s * 0.44, 0.5, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

export { roundRect, sakuraMark };

/**
 * 雪花贴图：把参考图的白底抠成 alpha，并压成"珍珠白偏粉"。
 * 参考图是立体剪纸雪花，亮部接近纯白、暗部是灰蓝阴影——
 * 用亮度做 alpha，纯白消失、有厚度的枝晶留下来，正好得到一片片"霜花"。
 */
export function createSnowflakeTexture(img, size = 512) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');

  const side = Math.min(img.width, img.height);
  ctx.drawImage(
    img,
    (img.width - side) / 2, (img.height - side) / 2, side, side,
    0, 0, size, size
  );

  const frame = ctx.getImageData(0, 0, size, size);
  const d = frame.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    // 背景（≈255）全透明，枝晶的灰蓝阴影最实，中间的白色半透
    let a = (253.5 - lum) * 32;
    a = a < 0 ? 0 : a > 255 ? 255 : a;
    d[i + 3] = a;
    // 略微偏暖，避免纯白在樱白墙上"发青"
    d[i] = Math.min(255, d[i] + 3);
    d[i + 1] = Math.min(255, d[i + 1] - 1);
  }
  ctx.putImageData(frame, 0, 0);
  return c;
}
