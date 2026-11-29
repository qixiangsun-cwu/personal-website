import * as THREE from 'three';
import { makeCanvas, canvasTexture, clamp } from './util.js';

const FONT = '"Microsoft YaHei","PingFang SC","Hiragino Sans GB",sans-serif';

class TextPanel {
  constructor({ w = 1024, h = 256, worldW = 1, worldH = 0.25, position = [0, 0, -1.5], opacity = 0 }) {
    const { canvas, ctx } = makeCanvas(w, h);
    this.canvas = canvas;
    this.ctx = ctx;
    this.texture = canvasTexture(canvas);
    this.material = new THREE.MeshBasicMaterial({
      map: this.texture, transparent: true, opacity, depthTest: false, depthWrite: false, toneMapped: false
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(worldW, worldH), this.material);
    this.mesh.position.set(...position);
    this.mesh.renderOrder = 1000;
    this.mesh.frustumCulled = false;
    this.targetOpacity = opacity;
    this.worldW = worldW;
  }

  clear() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  roundRect(x, y, w, h, r, fill, stroke) {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 2; c.stroke(); }
  }

  flush() {
    this.texture.needsUpdate = true;
  }

  setOpacity(v) {
    this.targetOpacity = v;
  }

  update(dt) {
    const m = this.material;
    m.opacity += (this.targetOpacity - m.opacity) * Math.min(1, dt * 6);
    this.mesh.visible = m.opacity > 0.005;
  }
}

export class UI {
  constructor({ camera }) {
    this.camera = camera;
    this.xr = false;
    this.counts = { mushroom: 0, flower: 0, leaf: 0, star: 0 };
    this.collectNeed = 5;

    this.dom = {
      hud: document.getElementById('hud'),
      crosshair: document.getElementById('crosshair'),
      hintbar: document.getElementById('hintbar'),
      toast: document.getElementById('toast'),
      message: document.getElementById('message'),
      msgTag: document.querySelector('#message .tag'),
      msgTxt: document.querySelector('#message .txt'),
      msgSub: document.querySelector('#message .sub'),
      pCollect: document.getElementById('p-collect'),
      pStar: document.getElementById('p-star'),
      endcard: document.getElementById('endcard'),
      cMushroom: document.getElementById('c-mushroom'),
      cFlower: document.getElementById('c-flower'),
      cLeaf: document.getElementById('c-leaf'),
      cStar: document.getElementById('c-star')
    };

    this.group = new THREE.Group();
    this.group.visible = false;
    camera.add(this.group);

    this.hudPanel = new TextPanel({ w: 768, h: 220, worldW: 0.46, worldH: 0.132, position: [-0.42, -0.26, -1.15] });
    this.toastPanel = new TextPanel({ w: 900, h: 140, worldW: 0.86, worldH: 0.134, position: [0, -0.2, -1.15] });
    this.hintPanel = new TextPanel({ w: 1024, h: 120, worldW: 0.92, worldH: 0.108, position: [0, -0.42, -1.25] });
    this.msgPanel = new TextPanel({ w: 1024, h: 512, worldW: 1.16, worldH: 0.58, position: [0, 0.02, -1.65] });
    // VR 内的结局卡：DOM 在 XR 会话里不渲染，必须用 3D 面板
    this.endPanel = new TextPanel({ w: 1024, h: 512, worldW: 1.2, worldH: 0.6, position: [0, 0.02, -1.55] });

    [this.hudPanel, this.toastPanel, this.hintPanel, this.msgPanel, this.endPanel].forEach((p) => {
      this.group.add(p.mesh);
    });

    this.toastTimer = 0;
    this.msgTimer = 0;
    this.hintTimer = 0;
    this.endShown = false;

    this.drawHud();
    this.drawHint('');
    this.drawToast('');
    this.drawMessage('', '', '');
  }

  setXR(xr) {
    this.xr = xr;
    this.group.visible = xr;
    this.dom.hud.classList.toggle('on', !xr && !this.endShown);
    this.dom.crosshair.classList.toggle('on', !xr && !this.endShown);
    if (xr) {
      this.dom.message.classList.remove('on');
      this.dom.endcard.classList.remove('on');
    } else if (this.endShown) {
      // 结束后退出 VR：把结局卡交回 DOM
      this.dom.endcard.classList.add('on');
    }
  }

  setCounts(counts) {
    this.counts = counts;
    const total = counts.mushroom + counts.flower + counts.leaf;
    this.dom.cMushroom.textContent = counts.mushroom;
    this.dom.cFlower.textContent = counts.flower;
    this.dom.cLeaf.textContent = counts.leaf;
    this.dom.cStar.textContent = counts.star;
    this.dom.pCollect.textContent = total;
    this.dom.pStar.textContent = counts.star;
    this.drawHud();
  }

  drawHud() {
    const c = this.hudPanel.ctx;
    const W = this.hudPanel.canvas.width;
    const H = this.hudPanel.canvas.height;
    c.clearRect(0, 0, W, H);
    this.hudPanel.roundRect(8, 8, W - 16, H - 16, 18, 'rgba(8,18,32,.62)', 'rgba(140,205,255,.28)');
    c.textBaseline = 'middle';
    c.font = `500 30px ${FONT}`;
    c.fillStyle = '#d9efff';
    const items = [
      ['发光蘑菇', this.counts.mushroom, '#8ffff0'],
      ['星语花', this.counts.flower, '#ffb7f0'],
      ['古树叶', this.counts.leaf, '#d8ff9e'],
      ['星屑', this.counts.star, '#ffe9a8']
    ];
    items.forEach(([label, n, color], i) => {
      const x = 46 + i * 178;
      c.fillStyle = color;
      c.beginPath();
      c.arc(x, 62, 8, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(175,205,232,.9)';
      c.font = `400 24px ${FONT}`;
      c.fillText(label, x + 20, 63);
      c.fillStyle = '#ffffff';
      c.font = `600 40px ${FONT}`;
      c.fillText(String(n), x + 8, 130);
    });
    const total = this.counts.mushroom + this.counts.flower + this.counts.leaf;
    c.fillStyle = 'rgba(150,185,215,.85)';
    c.font = `400 26px ${FONT}`;
    c.fillText(`祭坛所需 ${total} / ${this.collectNeed}`, 44, 188);
    c.strokeStyle = 'rgba(140,205,255,.2)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(400, 168);
    c.lineTo(720, 168);
    c.stroke();
    c.strokeStyle = total >= this.collectNeed ? '#9ff3ff' : 'rgba(160,210,240,.7)';
    c.beginPath();
    c.moveTo(400, 168);
    c.lineTo(400 + 320 * clamp(total / this.collectNeed, 0, 1), 168);
    c.stroke();
    this.hudPanel.flush();
  }

  drawToast(text) {
    const c = this.toastPanel.ctx;
    const W = this.toastPanel.canvas.width;
    const H = this.toastPanel.canvas.height;
    c.clearRect(0, 0, W, H);
    if (!text) { this.toastPanel.flush(); return; }
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `500 46px ${FONT}`;
    c.fillStyle = '#e6f8ff';
    c.shadowColor = 'rgba(110,220,255,.85)';
    c.shadowBlur = 26;
    c.fillText(text, W / 2, H / 2);
    c.shadowBlur = 0;
    this.toastPanel.flush();
  }

  drawHint(text) {
    const c = this.hintPanel.ctx;
    const W = this.hintPanel.canvas.width;
    const H = this.hintPanel.canvas.height;
    c.clearRect(0, 0, W, H);
    if (!text) { this.hintPanel.flush(); return; }
    this.hintPanel.roundRect(20, 16, W - 40, H - 32, 34, 'rgba(8,18,32,.5)', 'rgba(140,205,255,.18)');
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `400 34px ${FONT}`;
    c.fillStyle = 'rgba(200,228,250,.95)';
    c.fillText(text, W / 2, H / 2 + 2);
    this.hintPanel.flush();
  }

  drawMessage(text, sub, tag) {
    const c = this.msgPanel.ctx;
    const W = this.msgPanel.canvas.width;
    const H = this.msgPanel.canvas.height;
    c.clearRect(0, 0, W, H);
    if (!text) { this.msgPanel.flush(); return; }
    const grad = c.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, 'rgba(9,20,36,0)');
    grad.addColorStop(0.18, 'rgba(9,20,36,.82)');
    grad.addColorStop(0.82, 'rgba(9,20,36,.82)');
    grad.addColorStop(1, 'rgba(9,20,36,0)');
    c.fillStyle = grad;
    c.fillRect(0, 60, W, H - 120);
    c.strokeStyle = 'rgba(160,220,255,.28)';
    c.lineWidth = 2;
    c.beginPath(); c.moveTo(80, 62); c.lineTo(W - 80, 62); c.stroke();
    c.beginPath(); c.moveTo(80, H - 62); c.lineTo(W - 80, H - 62); c.stroke();
    c.textAlign = 'center';
    if (tag) {
      c.fillStyle = 'rgba(130,195,235,.9)';
      c.font = `400 24px ${FONT}`;
      c.fillText(tag, W / 2, 130);
    }
    c.fillStyle = '#eefaff';
    c.font = `400 46px ${FONT}`;
    c.fillText(text, W / 2, H / 2 - 10);
    if (sub) {
      c.fillStyle = 'rgba(150,180,210,.9)';
      c.font = `400 26px ${FONT}`;
      c.fillText(sub, W / 2, H / 2 + 62);
    }
    this.msgPanel.flush();
  }

  drawEnd() {
    const c = this.endPanel.ctx;
    const W = this.endPanel.canvas.width;
    const H = this.endPanel.canvas.height;
    c.clearRect(0, 0, W, H);
    this.endPanel.roundRect(24, 24, W - 48, H - 48, 30, 'rgba(6,14,26,.94)', 'rgba(170,225,255,.35)');
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = 'rgba(130,195,235,.9)';
    c.font = `400 24px ${FONT}`;
    c.fillText('终章', W / 2, 118);
    c.shadowColor = 'rgba(140,220,255,.7)';
    c.shadowBlur = 28;
    c.fillStyle = '#eefaff';
    c.font = `400 62px ${FONT}`;
    c.fillText('星光已落满森林', W / 2, 214);
    c.shadowBlur = 0;
    c.fillStyle = 'rgba(165,200,230,.95)';
    c.font = `400 30px ${FONT}`;
    c.fillText('你听见了森林的呼吸。', W / 2, 300);
    c.fillStyle = 'rgba(140,175,210,.85)';
    c.font = `400 22px ${FONT}`;
    c.fillText('《森境 · 星语森境》VR 交互体验 · 完', W / 2, 344);
    this.endPanel.roundRect(332, 388, 360, 64, 32, 'rgba(90,170,220,.16)', 'rgba(160,225,255,.45)');
    c.fillStyle = '#cfefff';
    c.font = `400 28px ${FONT}`;
    c.fillText('扣动扳机 · 再走一次', W / 2, 422);
    this.endPanel.flush();
  }

  toast(text, dur = 2) {
    this.dom.toast.textContent = text;
    this.dom.toast.classList.add('on');
    this.toastTimer = dur;
    this.drawToast(text);
    this.toastPanel.setOpacity(this.xr ? 1 : 0);
    if (this.xr) this.toastPanel.targetOpacity = 1;
  }

  hint(text, stickyOrDur = false) {
    this.dom.hintbar.textContent = text;
    this.dom.hintbar.classList.toggle('on', !!text);
    this.drawHint(text);
    this.hintPanel.setOpacity(text ? 1 : 0);
    // 第二参数既支持布尔（true = 常驻），也支持数字（停留秒数）
    if (typeof stickyOrDur === 'number') this.hintTimer = stickyOrDur;
    else this.hintTimer = stickyOrDur ? 9999 : 5;
  }

  message(text, sub = '', tag = '星语', dur = 6) {
    const d = this.dom;
    d.msgTxt.textContent = text;
    d.msgSub.textContent = sub;
    d.msgTag.textContent = tag;
    d.message.classList.add('on');
    this.msgTimer = dur;
    this.drawMessage(text, sub, tag);
    this.msgPanel.setOpacity(1);
  }

  hideMessage() {
    this.dom.message.classList.remove('on');
    this.msgPanel.setOpacity(0);
  }

  setCrosshairHot(hot) {
    this.dom.crosshair.classList.toggle('hot', !!hot);
  }

  showEnd() {
    this.endShown = true;
    this.dom.crosshair.classList.remove('on');
    this.dom.hud.classList.remove('on');
    this.dom.message.classList.remove('on');
    this.dom.hintbar.classList.remove('on');

    // XR 与桌面共用同一套内容：3D 面板给头显，DOM 给桌面
    this.drawEnd();
    this.endPanel.setOpacity(1);
    this.hudPanel.setOpacity(0);
    this.toastPanel.setOpacity(0);
    this.hintPanel.setOpacity(0);
    this.msgPanel.setOpacity(0);

    if (!this.xr) {
      this.dom.endcard.classList.add('on');
      const btn = document.getElementById('btn-restart');
      if (btn) btn.onclick = () => {
        this.dom.endcard.classList.remove('on');
        this.endShown = false;
        this.dom.crosshair.classList.add('on');
        location.reload();
      };
    } else {
      // VR 里扣扳机重开（由 interactions 监听）
      this.dom.endcard.classList.remove('on');
    }
  }

  update(dt) {
    this.hudPanel.update(dt);
    this.toastPanel.update(dt);
    this.hintPanel.update(dt);
    this.msgPanel.update(dt);
    this.endPanel.update(dt);

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.dom.toast.classList.remove('on');
        this.toastPanel.setOpacity(0);
      }
    }
    if (this.msgTimer > 0) {
      this.msgTimer -= dt;
      if (this.msgTimer <= 0) this.hideMessage();
    }
    if (this.hintTimer > 0) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) {
        this.dom.hintbar.classList.remove('on');
        this.hintPanel.setOpacity(0);
      }
    }
  }
}
