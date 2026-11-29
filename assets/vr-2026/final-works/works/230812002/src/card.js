/**
 * card.js —— 世界内作品信息卡（PC 与 VR 完全一致的那块面板）
 *
 * 为什么不用 HTML 卡片：
 *  - VR 头显里看不到 DOM 覆盖层，若只用 HTML，VR 端就缺失核心信息
 *  - 烘焙成 CanvasTexture 的面板在 PC / VR / 投屏三种通路下表现一致
 * 取舍：文字锐度受面板分辨率限制（已用 1200×800 + anisotropy 缓解），
 *      换来的是"两端等价"，这是本项目明确的设计取舍。
 */
import * as THREE from 'three';
import { SERIF } from './artworks.js';

const W = 1200;
const H = 800;
const BTN_Y = 668;
const BTN_H = 56;

/* 右上角"叉掉"按钮：只收起卡片，聚焦机位保持不变（纯净观画） */
const DISMISS = { id: 'dismiss', x: W - 120, y: 46, w: 60, h: 60, cx: W - 90, cy: 76, r: 24 };

let _isVR = false;
export function setCardVRMode(v) { _isVR = v; }
function isVR() { return _isVR; }

/* 底部按钮：close = 退出聚焦（相机退回），dismiss = 只收卡片留在画前 */
const BTN_DEFS = [
  { id: 'prev', label: '‹ 上一幅', w: 184 },
  { id: 'next', label: '下一幅 ›', w: 184 },
  { id: 'fav', label: '♡ 收藏', w: 158 },
  { id: 'close', label: '↩ 退出聚焦', w: 168 },
];

function buttonsFor(layout) {
  const defs = layout === 'intro' ? [{ id: 'close', label: '↩ 退出聚焦', w: 230 }] : BTN_DEFS;
  const total = defs.reduce((s, b) => s + b.w, 0) + 14 * (defs.length - 1);
  let x = (W - total) / 2;
  return defs.map(b => {
    const item = { ...b, x, y: BTN_Y, h: BTN_H };
    x += b.w + 14;
    return item;
  });
}

function wrap(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const ch of text) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export class InfoCard {
  constructor(scene) {
    this.scene = scene;
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;

    this.group = new THREE.Group();
    this.group.visible = false;
    this.group.renderOrder = 10;

    this.width = 0.94;
    this.height = this.width * H / W;

    const back = new THREE.Mesh(
      new THREE.BoxGeometry(this.width + 0.032, this.height + 0.032, 0.012),
      new THREE.MeshStandardMaterial({ color: 0x1b1a16, roughness: 0.5, metalness: 0.45 })
    );
    back.position.z = -0.009;
    this.group.add(back);

    this.material = new THREE.MeshBasicMaterial({
      map: this.texture, transparent: true, toneMapped: false, opacity: 0,
    });
    this.face = new THREE.Mesh(new THREE.PlaneGeometry(this.width, this.height), this.material);
    this.group.add(this.face);

    this.pick = new THREE.Mesh(
      new THREE.PlaneGeometry(this.width, this.height),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.pick.position.z = 0.003;
    this.pick.userData.pick = { type: 'card', card: this };
    this.group.add(this.pick);

    scene.add(this.group);

    this.state = 'closed';   // closed | opening | open | closing
    this.t = 0;
    this.artwork = null;
    this.btnRects = buttonsFor('item');
    this.hover = null;
    this.visible = false;
  }

  open(artwork, camera, index, total, layout = 'item') {
    this.artwork = artwork;
    this.index = index;
    this.total = total;
    this.isSculpture = !!artwork.isSculpture;
    this.layout = layout;
    this.btnRects = buttonsFor(layout);
    this.hover = null;
    this.draw();

    const camPos = new THREE.Vector3();
    camera.getWorldPosition(camPos);
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    fwd.y *= 0.3;
    fwd.normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();

    const toPos = camPos.clone()
      .addScaledVector(fwd, 1.14)
      .addScaledVector(right, 0.46)
      .add(new THREE.Vector3(0, -0.10, 0));

    this.fromPos = camPos.clone().addScaledVector(fwd, 0.92);
    this.toPos = toPos;
    this.toQuat = camera.quaternion.clone();
    this.group.position.copy(this.fromPos);
    this.group.quaternion.copy(this.toQuat);
    this.group.scale.setScalar(0.94);

    this.group.visible = true;
    this.visible = true;
    this.state = 'opening';
    this.t = 0;
  }

  close() {
    if (!this.visible) return;
    this.state = 'closing';
    this.t = 0;
    this.hover = null;
  }

  hitTest(uv) {
    const px = uv.x * W;
    const py = (1 - uv.y) * H;
    if (px >= DISMISS.x && px <= DISMISS.x + DISMISS.w &&
        py >= DISMISS.y && py <= DISMISS.y + DISMISS.h) return 'dismiss';
    for (const b of this.btnRects) {
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return b.id;
    }
    return null;
  }

  hoverAt(uv) {
    if (!this.visible || !uv) {
      if (this.hover !== null) { this.hover = null; this.draw(); }
      return null;
    }
    const hit = this.hitTest(uv);
    if (hit !== this.hover) {
      this.hover = hit;
      this.draw();
    }
    return hit;
  }

  update(dt) {
    if (this.state === 'opening') {
      this.t = Math.min(1, this.t + dt / 0.26);
      const e = easeOutCubic(this.t);
      this.group.position.lerpVectors(this.fromPos, this.toPos, e);
      this.group.scale.setScalar(0.94 + 0.06 * e);
      this.material.opacity = e;
      if (this.t >= 1) this.state = 'open';
    } else if (this.state === 'closing') {
      this.t = Math.min(1, this.t + dt / 0.2);
      const e = easeOutCubic(this.t);
      this.group.position.lerpVectors(this.fromPos, this.toPos, 1 - e);
      this.material.opacity = 1 - e;
      this.group.scale.setScalar(1 - 0.05 * e);
      if (this.t >= 1) {
        this.group.visible = false;
        this.visible = false;
        this.state = 'closed';
        this.artwork = null;
      }
    }
  }

  draw() {
    const ctx = this.ctx;
    const a = this.artwork;
    if (!a) return;
    ctx.clearRect(0, 0, W, H);

    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#fffcfb');
    g.addColorStop(0.55, '#fdf1f4');
    g.addColorStop(1, '#fbe4ea');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(60,42,49,0.14)';
    ctx.lineWidth = 2;
    ctx.strokeRect(22, 22, W - 44, H - 44);

    ctx.strokeStyle = 'rgba(201,144,155,0.85)';
    ctx.lineWidth = 3;
    const m = 40, L = 22;
    [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]].forEach(([x, y, sx, sy]) => {
      ctx.beginPath();
      ctx.moveTo(x + sx * L, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + sy * L);
      ctx.stroke();
    });

    // 顶部元信息
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(60,42,49,0.40)';
    ctx.font = '400 21px "Microsoft YaHei", system-ui, sans-serif';
    const head = this.layout === 'intro'
      ? '展览前言　CURATORIAL NOTE'
      : this.isSculpture
        ? '展厅装置　INSTALLATION'
        : `作品　${String(this.index + 1).padStart(2, '0')} / ${String(this.total).padStart(2, '0')}`;
    ctx.fillText(head, 74, 88);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(201,106,134,0.95)';
    ctx.font = '600 21px "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(a.id || '', W - 170, 88);   // 让出右上角给"叉掉"按钮

    // 右上角 ✕：叉掉信息卡 → 留在聚焦机位看完整画作
    {
      const d = DISMISS;
      const active = this.hover === 'dismiss';
      ctx.beginPath();
      ctx.arc(d.cx, d.cy, d.r, 0, Math.PI * 2);
      ctx.fillStyle = active ? 'rgba(217,108,140,0.95)' : 'rgba(217,108,140,0.13)';
      ctx.fill();
      ctx.strokeStyle = active ? 'rgba(217,108,140,1)' : 'rgba(217,108,140,0.62)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.strokeStyle = active ? '#fffafc' : 'rgba(176,62,95,0.92)';
      ctx.lineWidth = 2.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(d.cx - 8, d.cy - 8); ctx.lineTo(d.cx + 8, d.cy + 8);
      ctx.moveTo(d.cx + 8, d.cy - 8); ctx.lineTo(d.cx - 8, d.cy + 8);
      ctx.stroke();
      ctx.lineCap = 'butt';
    }

    // 标题
    ctx.textAlign = 'left';
    ctx.fillStyle = '#3c2a31';
    ctx.font = `700 62px ${SERIF}`;
    ctx.fillText(a.title, 72, 166);
    if (a.en) {
      ctx.fillStyle = 'rgba(201,106,134,0.75)';
      ctx.font = `italic 25px ${SERIF}`;
      ctx.fillText(a.en, 74, 204);
    }

    ctx.strokeStyle = 'rgba(201,144,155,0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(74, 236); ctx.lineTo(W - 74, 236); ctx.stroke();

    // 系列 / 来历
    ctx.fillStyle = '#3c2a31';
    ctx.font = '600 26px "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(a.series || a.author || '', 74, 286);
    ctx.fillStyle = 'rgba(60,42,49,0.50)';
    ctx.font = '400 21px "Microsoft YaHei", system-ui, sans-serif';
    const meta = [a.origin, a.year, a.medium].filter(Boolean).join('　·　');
    const metaLines = wrap(ctx, meta, W - 150);
    ctx.fillText(metaLines[0] || '', 74, 322);
    if (metaLines[1]) ctx.fillText(metaLines[1], 74, 352);

    // 简介
    ctx.fillStyle = 'rgba(60,42,49,0.84)';
    ctx.font = `29px ${SERIF}`;
    const descLines = a.lines || wrap(ctx, a.desc || '', W - 150);
    const descTop = metaLines[1] ? 404 : 386;
    descLines.slice(0, 4).forEach((ln, i) => ctx.fillText(ln, 74, descTop + i * 44));

    // 细读提示
    if (a.note) {
      const ny = descTop + Math.min(4, descLines.length) * 44 + 18;
      ctx.fillStyle = 'rgba(201,106,134,0.9)';
      ctx.fillRect(74, ny - 18, 3, 48);
      ctx.fillStyle = 'rgba(60,42,49,0.58)';
      ctx.font = `italic 23px ${SERIF}`;
      wrap(ctx, a.note, W - 190).slice(0, 2).forEach((ln, i) => ctx.fillText(ln, 92, ny + i * 32));
    }

    // 按钮
    for (const b of this.btnRects) {
      const active = this.hover === b.id;
      ctx.fillStyle = active ? 'rgba(217,108,140,0.95)' : 'rgba(60,42,49,0.06)';
      roundRect(ctx, b.x, b.y, b.w, b.h, 6);
      ctx.fill();
      ctx.strokeStyle = active ? 'rgba(217,108,140,1)' : 'rgba(60,42,49,0.26)';
      ctx.lineWidth = 1.5;
      roundRect(ctx, b.x, b.y, b.w, b.h, 6);
      ctx.stroke();

      let label = b.label;
      if (b.id === 'fav') label = a.favorite ? '♥ 已收藏' : '♡ 收藏';
      ctx.fillStyle = active ? '#fffafc' : 'rgba(60,42,49,0.84)';
      ctx.font = '500 23px "Microsoft YaHei", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2 + 1);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }

    // 底部提示
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(60,42,49,0.30)';
    ctx.font = '400 19px "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(
      isVR()
        ? '扳机键点按按钮　·　点画作重新展开信息卡　·　B / Y 退出聚焦'
        : '← / → 切换作品　·　F 收藏　·　I 收起 / 展开信息卡　·　Esc 退出聚焦',
      W / 2, 762
    );
    ctx.textAlign = 'left';

    this.texture.needsUpdate = true;
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
