/* =====================================================
   展品铭牌 / 信息面板（Canvas 纹理，无外部字体依赖）
===================================================== */
import * as THREE from '../vendor/three.module.js';

const SERIF = '"Noto Serif SC","Source Han Serif SC","Songti SC","SimSun",serif';
const SANS = '"HarmonyOS Sans SC","Microsoft YaHei","PingFang SC",sans-serif';

function canvasTex(cv, aniso = 4) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

function wrapText(ctx, text, x, y, maxW, lineH, maxLines) {
  const chars = Array.from(text);
  let line = '', lines = 0;
  for (let i = 0; i < chars.length; i++) {
    const test = line + chars[i];
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y + lines * lineH);
      lines++;
      if (lines >= maxLines) return y + lines * lineH;
      line = chars[i];
    } else {
      line = test;
    }
  }
  if (line) { ctx.fillText(line, x, y + lines * lineH); lines++; }
  return y + lines * lineH;
}

/** 展台前的竖式铭牌：名称 + 年代器型 */
export function makePlate(exhibit, aniso) {
  const W = 512, H = 256;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = 'rgba(8,10,14,0.92)';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(39,74,155,0.85)';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f2eee4';
  ctx.font = `500 56px ${SERIF}`;
  const name = exhibit.shortName || exhibit.name;
  ctx.fillText(name.length > 12 ? name.slice(0, 12) : name, W / 2, 112);
  ctx.font = `300 34px ${SANS}`;
  ctx.fillStyle = 'rgba(150,178,232,0.95)';
  ctx.fillText(`${exhibit.era} · ${exhibit.type}`, W / 2, 176);
  ctx.strokeStyle = 'rgba(39,74,155,0.7)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(W / 2 - 90, 204); ctx.lineTo(W / 2 + 90, 204); ctx.stroke();

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.21),
    new THREE.MeshBasicMaterial({ map: canvasTex(cv, aniso), transparent: true, side: THREE.DoubleSide })
  );
  return mesh;
}

/** 大信息面板（选中展品后出现在面前） */
export function makeInfoPanel(exhibit, aniso) {
  const W = 1024, H = 640;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');

  // 背景：深色半透明 + 细密颗粒
  ctx.fillStyle = 'rgba(10,13,19,0.94)';
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 4000; i++) {
    ctx.globalAlpha = Math.random() * 0.04;
    ctx.fillStyle = Math.random() > 0.5 ? '#fff' : '#274a9b';
    ctx.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  }
  ctx.globalAlpha = 1;

  // 边框 + 顶部钴蓝条
  ctx.strokeStyle = 'rgba(39,74,155,0.9)';
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 16, W - 32, H - 32);
  ctx.fillStyle = '#274a9b';
  ctx.fillRect(16, 16, W - 32, 6);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f5f1e6';
  ctx.font = `500 62px ${SERIF}`;
  ctx.fillText(exhibit.displayName || exhibit.name, 64, 118);

  ctx.fillStyle = 'rgba(150,178,232,1)';
  ctx.font = `300 30px ${SANS}`;
  ctx.fillText(`${exhibit.era}　·　${exhibit.type}`, 64, 176);

  ctx.strokeStyle = 'rgba(39,74,155,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(64, 208); ctx.lineTo(W - 64, 208); ctx.stroke();

  // 档案字段
  ctx.font = `300 27px ${SANS}`;
  ctx.fillStyle = 'rgba(210,222,242,0.85)';
  ctx.fillText(`尺寸　${exhibit.size || '—'}`, 64, 254);
  ctx.fillText(`纹饰　${exhibit.pattern || '—'}`, 64, 296);
  ctx.fillText(`藏地　${exhibit.museum || '—'}`, 64, 338);

  // 描述
  ctx.font = `300 28px ${SANS}`;
  ctx.fillStyle = 'rgba(228,232,240,0.92)';
  wrapText(ctx, exhibit.desc || '', 64, 400, W - 128, 44, 4);

  // 交互提示
  ctx.font = `300 22px ${SANS}`;
  ctx.fillStyle = 'rgba(150,178,232,0.6)';
  ctx.fillText('按下扳机 / 点击任意处关闭', 64, H - 44);

  return new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.94),
    new THREE.MeshBasicMaterial({ map: canvasTex(cv, aniso), transparent: true, side: THREE.DoubleSide })
  );
}

/** 顶部悬空标题（VR 抬头可见） */
export function makeHint(text, aniso) {
  const W = 512, H = 128;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = `300 40px ${SANS}`;
  ctx.fillStyle = 'rgba(240,238,230,0.8)';
  ctx.fillText(text, W / 2, H / 2 + 12);
  return new THREE.Mesh(
    new THREE.PlaneGeometry(1.0, 0.25),
    new THREE.MeshBasicMaterial({ map: canvasTex(cv, aniso), transparent: true, depthWrite: false })
  );
}
