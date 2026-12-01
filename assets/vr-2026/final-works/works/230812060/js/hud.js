/**
 * hud.js — 双层 HUD
 * DOM 层：桌面 2D 预览用
 * 纹理层：贴一块画布在相机前，头显里也能看到字幕 / 证物 / 提示
 */
import * as THREE from 'three';
import { makeCanvas } from './world.js?v=20261116h';
import { EVIDENCE, ACTS } from './config.js?v=20261116h';

export class Hud {
  constructor(camera) {
    this.camera = camera;
    this.el = {
      hud: document.getElementById('hud'),
      prompt: document.getElementById('prompt'),
      speaker: document.getElementById('speaker'),
      subtitle: document.getElementById('subtitle'),
      subWrap: document.getElementById('subtitleWrap'),
      actLabel: document.getElementById('actLabel'),
      evidence: document.getElementById('evidence'),
      puzzleList: document.getElementById('puzzleList'),
      toast: document.getElementById('toast'),
      vignette: document.getElementById('vignette'),
      fade: document.getElementById('fade'),
      crosshair: document.getElementById('crosshair'),
      dwell: document.getElementById('dwellRing'),
      dwellCircle: document.querySelector('#dwellRing circle')
    };
    this._subTimer = 0;
    this._toastTimer = 0;
    this._promptText = '';
    this._subtitleText = '';
    this._speakerText = '';
    this._actText = ACTS[1].label;
    this._evidence = new Set();
    this._perfText = '';
    this._vrDirty = true;
    this.onToast = null;      // 失败提示回调用（由 main.js 注入）
    this._blinkT = 0;
    this._blinkDur = 0;

    this._buildVRPanel();
  }

  _buildVRPanel() {
    this.canvas = makeCanvas(1024, 512);
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.MeshBasicMaterial({
      map: this.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false
    });
    this.panel = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.49), mat);
    this.panel.position.set(0, -0.30, -1.25);
    this.panel.renderOrder = 999;
    this.panel.visible = false;
    this.panel.frustumCulled = false;
    this.camera.add(this.panel);
    this._drawVR();

    // 瞬时遮罩：Snap 转向 / 传送落地时黑一下，桌面与头显都可见
    this.blinkMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.8, 1.8),
      new THREE.MeshBasicMaterial({
        color: 0x000000, transparent: true, opacity: 0,
        depthTest: false, depthWrite: false, toneMapped: false
      })
    );
    this.blinkMesh.position.set(0, 0, -0.2);
    this.blinkMesh.renderOrder = 1000;
    this.blinkMesh.frustumCulled = false;
    this.blinkMesh.visible = false;
    this.camera.add(this.blinkMesh);
  }

  /* ---------- 字幕 ---------- */

  say(text, speaker = '', seconds = 6) {
    this._subtitleText = text;
    this._speakerText = speaker;
    this._subTimer = seconds;
    this.el.subtitle.textContent = text;
    this.el.speaker.textContent = speaker;
    this.el.subWrap.classList.add('on');
    this._vrDirty = true;
  }

  clearSubtitle() {
    this.el.subWrap.classList.remove('on');
    this._subtitleText = '';
    this._speakerText = '';
    this._vrDirty = true;
  }

  /* ---------- 提示 ---------- */

  setPrompt(text) {
    if (this._promptText === text) return;
    this._promptText = text;
    if (text) {
      this.el.prompt.textContent = text;
      this.el.prompt.classList.add('on');
    } else {
      this.el.prompt.classList.remove('on');
    }
    this._vrDirty = true;
  }

  setCrosshair(on) {
    this.el.crosshair.classList.toggle('active', !!on);
  }

  /* ---------- 状态 ---------- */

  setAct(act) {
    this._actText = ACTS[act] ? ACTS[act].label : '';
    this.el.actLabel.textContent = this._actText;
    this._vrDirty = true;
  }

  addEvidence(id) {
    if (this._evidence.has(id)) return;
    this._evidence.add(id);
    const node = this.el.evidence.querySelector(`[data-ev="${id}"]`);
    if (node) node.classList.add('got');
    this._vrDirty = true;
  }

  resetEvidence() {
    this._evidence.clear();
    this.el.evidence.querySelectorAll('i').forEach((n) => n.classList.remove('got'));
    this._vrDirty = true;
  }

  setPuzzles(list, solved) {
    this.el.puzzleList.innerHTML = '';
    for (const p of list) {
      const s = document.createElement('span');
      s.textContent = p.label;
      if (solved.has(p.id)) s.classList.add('done');
      this.el.puzzleList.appendChild(s);
    }
  }

  markPuzzle(id, label, done) {
    const nodes = this.el.puzzleList.querySelectorAll('span');
    for (const n of nodes) if (n.textContent === label) n.classList.toggle('done', done);
  }

  toast(text, ms = 2600, silent = false) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('on');
    this._toastTimer = ms / 1000;
    this._vrToast = text;
    this._vrToastTimer = ms / 1000;
    this._vrDirty = true;
    // silent：提示 / 引导类文案不该触发「失败反馈」的音效与震动
    if (this.onToast && !silent) this.onToast(text, ms);
  }

  /** 瞬时黑屏（秒）：Snap 转向 / 传送落地时降低跳变感。 */
  blink(dur = 0.2) {
    this._blinkDur = Math.max(0.06, dur);
    this._blinkT = this._blinkDur;
    this.blinkMesh.material.opacity = 1;
    this.blinkMesh.visible = true;
  }

  /** 无效操作时准星抖一下（桌面 2D 预览可见）。 */
  shakeCrosshair() {
    const n = this.el.crosshair;
    if (!n) return;
    n.classList.remove('shake');
    void n.offsetWidth;
    n.classList.add('shake');
  }

  setDwell(progress) {
    const on = progress > 0.02;
    this.el.dwell.classList.toggle('on', on);
    if (on) this.el.dwellCircle.style.strokeDashoffset = String(170 * (1 - Math.min(1, progress)));
  }

  vignette(v) { this.el.vignette.style.opacity = String(v); }

  /** 性能面板文本（头显内一行显示）。 */
  setPerf(text) {
    if (this._perfText === text) return;
    this._perfText = text;
    this._vrDirty = true;
  }

  fade(on) { this.el.fade.classList.toggle('on', on); }

  show(on) { this.el.hud.classList.toggle('hidden', !on); }

  setVRVisible(on) { this.panel.visible = on; }

  /* ---------- 纹理层绘制 ---------- */

  _wrap(ctx, text, maxWidth) {
    const lines = [];
    let line = '';
    for (const ch of text) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = ch;
      } else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }

  _drawVR() {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);

    // 顶部：幕 + 证物
    ctx.font = '500 26px "Microsoft YaHei", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(201,160,90,0.92)';
    ctx.fillText(this._actText, 20, 34);

    // 性能行（头显内可见）
    if (this._perfText) {
      ctx.font = '400 19px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = 'rgba(180,196,190,0.72)';
      ctx.fillText(this._perfText, 20, 64);
    }

    const ev = EVIDENCE;
    const startX = W - 24 - ev.length * 44;
    ev.forEach((e, i) => {
      const x = startX + i * 44;
      const got = this._evidence.has(e.id);
      ctx.beginPath();
      ctx.rect(x, 14, 38, 38);
      ctx.fillStyle = got ? 'rgba(201,160,90,0.92)' : 'rgba(255,255,255,0.04)';
      ctx.fill();
      ctx.strokeStyle = got ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = got ? '#0b0d0e' : 'rgba(232,226,211,0.30)';
      ctx.font = '500 22px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(e.char, x + 19, 34);
      ctx.textAlign = 'left';
    });

    // 字幕
    if (this._subtitleText) {
      ctx.font = '400 30px "Source Han Serif SC", "Songti SC", serif';
      const lines = this._wrap(ctx, this._subtitleText, W - 120);
      let y = H - 70 - (lines.length - 1) * 40;
      ctx.textAlign = 'center';
      if (this._speakerText) {
        ctx.font = '500 20px "Microsoft YaHei", sans-serif';
        ctx.fillStyle = 'rgba(201,160,90,0.85)';
        ctx.fillText(this._speakerText, W / 2, y - 42);
      }
      ctx.font = '400 30px "Source Han Serif SC", "Songti SC", serif';
      for (const line of lines) {
        ctx.fillStyle = 'rgba(240,233,216,0.96)';
        ctx.fillText(line, W / 2, y);
        y += 40;
      }
      ctx.textAlign = 'left';
    }

    // 提示
    if (this._promptText) {
      ctx.font = '500 24px "Microsoft YaHei", sans-serif';
      const w = ctx.measureText(this._promptText).width + 40;
      const x = (W - w) / 2;
      ctx.fillStyle = 'rgba(8,10,11,0.78)';
      ctx.fillRect(x, H - 170, w, 44);
      ctx.strokeStyle = 'rgba(201,160,90,0.45)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, H - 170, w, 44);
      ctx.fillStyle = 'rgba(232,226,211,0.95)';
      ctx.textAlign = 'center';
      ctx.fillText(this._promptText, W / 2, H - 148);
      ctx.textAlign = 'left';
    }

    // toast
    if (this._vrToastTimer > 0) {
      ctx.font = '500 26px "Microsoft YaHei", sans-serif';
      const w = ctx.measureText(this._vrToast).width + 48;
      ctx.fillStyle = 'rgba(8,10,11,0.86)';
      ctx.fillRect((W - w) / 2, 78, w, 50);
      ctx.strokeStyle = 'rgba(201,160,90,0.5)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect((W - w) / 2, 78, w, 50);
      ctx.fillStyle = '#c9a05a';
      ctx.textAlign = 'center';
      ctx.fillText(this._vrToast, W / 2, 103);
      ctx.textAlign = 'left';
    }

    this.tex.needsUpdate = true;
    this._vrDirty = false;
  }

  update(dt) {
    if (this._subTimer > 0) {
      this._subTimer -= dt;
      if (this._subTimer <= 0) this.clearSubtitle();
    }
    if (this._toastTimer > 0) {
      this._toastTimer -= dt;
      if (this._toastTimer <= 0) this.el.toast.classList.remove('on');
    }
    if (this._vrToastTimer > 0) {
      this._vrToastTimer -= dt;
      this._vrDirty = true;
      if (this._vrToastTimer <= 0) this._vrToast = null;
    }
    if (this._blinkT > 0) {
      this._blinkT -= dt;
      const t = 1 - Math.max(0, this._blinkT) / this._blinkDur;  // 0 → 1
      const op = t < 0.45 ? 1 : 1 - (t - 0.45) / 0.55;
      this.blinkMesh.material.opacity = Math.max(0, op);
      if (this.blinkMesh.material.opacity <= 0.01) {
        this.blinkMesh.visible = false;
        this._blinkT = 0;
      }
    }
    if (this._vrDirty) this._drawVR();
  }
}
