/* =====================================================================
   Dream Room · 电视频道切换（Channels）
   ---------------------------------------------------------------------
   交互（对应设计文档第 12 条「电视频道切换」，按用户确认的口径）：
     · 点击电视屏幕 → 切换到下一个频道（循环），共 4 个：
       ① 晴日草原  ② 今晚星空  ③ 喵喵频道  ④ 彩条测试卡
     · 频道画面用 Canvas 实时绘制（CanvasTexture），零外部图片、零 CDN
     · 电视柜整体仍可拿起/搬动（屏幕网格单独注册，priority 更高，
       只有正对屏幕点击才切台，与抽屉面板优先于柜体的仲裁同一套路）
   ===================================================================== */
import * as THREE from 'three';

/* ---------- 4 个频道的画面绘制（512×320 canvas）---------- */
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/* 右上角频道角标：每张画面都带，切台一目了然 */
function badge(g, name) {
  g.fillStyle = 'rgba(20,26,34,.72)';
  rr(g, 400, 12, 98, 34, 10); g.fill();
  g.fillStyle = '#ffe9c4';
  g.font = 'bold 19px "Microsoft YaHei", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(name, 449, 30);
}

function drawMeadow(g) {
  const sky = g.createLinearGradient(0, 0, 0, 210);
  sky.addColorStop(0, '#aee0f7'); sky.addColorStop(1, '#e8f6fd');
  g.fillStyle = sky; g.fillRect(0, 0, 512, 220);
  /* 太阳 + 云 */
  g.fillStyle = '#ffe29a';
  g.beginPath(); g.arc(88, 78, 34, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,.9)';
  for (const [x, y, s] of [[300, 66, 1], [392, 96, 0.72], [180, 120, 0.6]]) {
    g.beginPath();
    g.arc(x, y, 20 * s, 0, Math.PI * 2);
    g.arc(x + 24 * s, y - 8 * s, 16 * s, 0, Math.PI * 2);
    g.arc(x + 46 * s, y, 18 * s, 0, Math.PI * 2);
    g.fill();
  }
  /* 草地两层 */
  g.fillStyle = '#b5db8f';
  g.beginPath(); g.moveTo(0, 220);
  g.quadraticCurveTo(150, 168, 300, 214);
  g.quadraticCurveTo(430, 250, 512, 198);
  g.lineTo(512, 320); g.lineTo(0, 320); g.fill();
  g.fillStyle = '#98c96f';
  g.fillRect(0, 268, 512, 52);
  /* 两棵小树 */
  for (const [x, y, s] of [[420, 232, 1], [120, 262, 0.7]]) {
    g.fillStyle = '#8a6a4c';
    g.fillRect(x - 5 * s, y, 10 * s, 34 * s);
    g.fillStyle = '#7fba6a';
    g.beginPath(); g.arc(x, y - 6 * s, 26 * s, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#93cf7c';
    g.beginPath(); g.arc(x - 10 * s, y + 2 * s, 16 * s, 0, Math.PI * 2); g.fill();
  }
  badge(g, '晴日草原');
}

function drawStars(g) {
  g.fillStyle = '#101728'; g.fillRect(0, 0, 512, 320);
  /* 星星（固定伪随机种子，画面稳定不闪） */
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 90; i++) {
    const x = rnd() * 512, y = rnd() * 300, r = rnd() * 1.7 + 0.4;
    g.fillStyle = `rgba(255,244,214,${0.35 + rnd() * 0.6})`;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  /* 月亮 + 月晕 */
  g.fillStyle = 'rgba(255,236,190,.14)';
  g.beginPath(); g.arc(398, 84, 58, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffedbe';
  g.beginPath(); g.arc(398, 84, 34, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#101728';
  g.beginPath(); g.arc(384, 76, 30, 0, Math.PI * 2); g.fill();
  /* 远山剪影 */
  g.fillStyle = '#1a2338';
  g.beginPath(); g.moveTo(0, 320);
  g.quadraticCurveTo(120, 226, 260, 292);
  g.quadraticCurveTo(400, 348, 512, 268);
  g.lineTo(512, 320); g.fill();
  badge(g, '今晚星空');
}

function drawCat(g) {
  g.fillStyle = '#fdeedd'; g.fillRect(0, 0, 512, 320);
  /* 墙纸斜纹 */
  g.strokeStyle = 'rgba(240,205,210,.5)'; g.lineWidth = 10;
  for (let x = -64; x < 512; x += 64) {
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 64, 320); g.stroke();
  }
  /* 脸 */
  g.fillStyle = '#f2b9c4';
  g.beginPath(); g.arc(256, 176, 92, 0, Math.PI * 2); g.fill();
  /* 耳朵 */
  g.beginPath(); g.moveTo(178, 110); g.lineTo(204, 52); g.lineTo(238, 96); g.fill();
  g.beginPath(); g.moveTo(334, 110); g.lineTo(308, 52); g.lineTo(274, 96); g.fill();
  g.fillStyle = '#f7d3da';
  g.beginPath(); g.moveTo(190, 102); g.lineTo(206, 68); g.lineTo(228, 98); g.fill();
  g.beginPath(); g.moveTo(322, 102); g.lineTo(306, 68); g.lineTo(284, 98); g.fill();
  /* 眼睛（眯眯眼治愈系） */
  g.strokeStyle = '#5a4148'; g.lineWidth = 8; g.lineCap = 'round';
  for (const dx of [-42, 42]) {
    g.beginPath(); g.arc(256 + dx, 168, 16, Math.PI * 0.15, Math.PI * 0.85); g.stroke();
  }
  /* 鼻子 + 嘴 + 胡须 */
  g.fillStyle = '#d97f90';
  g.beginPath(); g.moveTo(246, 200); g.lineTo(266, 200); g.lineTo(256, 212); g.fill();
  g.beginPath(); g.moveTo(256, 212); g.quadraticCurveTo(244, 224, 232, 216); g.stroke();
  g.beginPath(); g.moveTo(256, 212); g.quadraticCurveTo(268, 224, 280, 216); g.stroke();
  g.lineWidth = 4;
  for (const dy of [-4, 6]) {
    g.beginPath(); g.moveTo(150, 196 + dy); g.lineTo(206, 200 + dy); g.stroke();
    g.beginPath(); g.moveTo(362, 196 + dy); g.lineTo(306, 200 + dy); g.stroke();
  }
  badge(g, '喵喵频道');
}

function drawBars(g) {
  const cols = ['#c8c8c8', '#f0d040', '#4cd0e0', '#4cc84c', '#d040c8', '#c84040', '#4040c8'];
  const w = 512 / 7;
  for (let i = 0; i < 7; i++) { g.fillStyle = cols[i]; g.fillRect(i * w, 0, w + 1, 216); }
  g.fillStyle = '#141414'; g.fillRect(0, 216, 512, 104);
  g.fillStyle = '#f4f4f4';
  g.font = 'bold 34px "Microsoft YaHei", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('Dream TV · 检修中', 256, 250);
  g.font = '20px "Microsoft YaHei", sans-serif';
  g.fillStyle = '#b8b8b8';
  g.fillText('请稍候 · 节目马上回来', 256, 288);
  badge(g, '测试卡');
}

const CHANNELS = [
  { name: '晴日草原', draw: drawMeadow },
  { name: '今晚星空', draw: drawStars },
  { name: '喵喵频道', draw: drawCat },
  { name: '测试卡', draw: drawBars },
];

export function createChannels({ room, interact, S, toast } = {}) {
  const holder = room.getObjectByName('furn_TV柜电视');
  if (!holder) return null;
  /* 电视是程序化建的（buildTV），屏幕网格现成：holder.userData.screen
     （PlaneGeometry 1.2×0.66，朝 holder 局部 +Z）。频道画面直接换它
     的材质 map，不用再加 plane。 */
  const screen = holder.userData.screen;
  if (!screen) return null;

  /* ---------- 频道画面材质（画布比例对齐屏幕 1.2:0.66）---------- */
  const textures = CHANNELS.map((c) => {
    const cv = document.createElement('canvas');
    cv.width = 640; cv.height = 352;             // 640/352 ≈ 1.818 ≈ 1.2/0.66
    const g = cv.getContext('2d');
    g.scale(640 / 512, 352 / 320);               // 画面按 512×320 设计，等比放大
    c.draw(g);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  });

  let idx = 0;
  screen.material.map = textures[0];
  screen.material.color.setHex(0xffffff);        // 让贴图原色显示（原为浅蓝染色）
  screen.material.needsUpdate = true;            // 材质编译过"无贴图"版本，换 map 必须重编译
  screen.userData.__channelIdx = 0;

  function syncState() {
    if (S && S.screen) S.screen.channel = CHANNELS[idx].name;
  }

  function setChannel(i) {
    idx = ((i % CHANNELS.length) + CHANNELS.length) % CHANNELS.length;
    screen.material.map = textures[idx];
    screen.userData.__channelIdx = idx;
    syncState();
  }

  function next() {
    setChannel(idx + 1);
    toast && toast(`电视 · 切到「${CHANNELS[idx].name}」`);
    return CHANNELS[idx].name;
  }

  function init() {
    /* 电视屏幕注册交互：priority 高于"拿起电视柜"（默认 0）→ 点屏幕
       切台，点柜体/机身仍是拿起。VR 射线同套逻辑自动生效。 */
    interact.register({
      name: 'tvScreen',
      objects: [screen],
      label: () => `切换频道（当前「${CHANNELS[idx].name}」）`,
      activate: () => next(),
      maxDist: 5.0,
      farHint: '走近一点再换台',
      priority: 4,
    });
  }

  return { init, next, screen, get channelName() { return CHANNELS[idx].name; } };
}
