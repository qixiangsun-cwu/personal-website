/**
 * perf.js — 实时性能面板 + 佩戴时长提醒 + 眼高显示
 * 面板内容：FPS / DrawCall / 三角面 / 眼高 / 已用时长
 * 同一行数据同时写进头显内的 HUD 画布（头显里看不到 DOM）。
 */
import * as THREE from 'three';
import { EYE_HEIGHT } from './config.js?v=20261116h';

const SAMPLE = 0.25;            // 每 0.25s 刷新一次面板
const REST_SECONDS = 10 * 60;   // 10 分钟休息提醒

function mmss(s) {
  const v = Math.max(0, Math.floor(s));
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
}

export class Perf {
  constructor({ renderer, camera, hud, audio }) {
    this.renderer = renderer;
    this.camera = camera;
    this.hud = hud;
    this.audio = audio;

    this.el = {
      panel: document.getElementById('perf'),
      fps: document.getElementById('pfFps'),
      calls: document.getElementById('pfCalls'),
      tris: document.getElementById('pfTris'),
      eye: document.getElementById('pfEye'),
      time: document.getElementById('pfTime')
    };

    this.visible = true;
    this.fps = 0;
    this.calls = 0;
    this.tris = 0;
    this.frameMs = 0;
    this.eye = EYE_HEIGHT;
    this.elapsed = 0;

    this._acc = 0;
    this._frames = 0;
    this._last = performance.now();
    this._restShown = 0;
    this._eyeV = new THREE.Vector3();

    this.setVisible(true);
    this._paint();
  }

  toggle() { this.setVisible(!this.visible); }

  setVisible(on) {
    this.visible = on;
    if (this.el.panel) this.el.panel.classList.toggle('hidden', !on);
  }

  /** 每帧在 render() 之后调用，保证 renderer.info 是本帧数据。 */
  tick(dt, elapsed) {
    const now = performance.now();
    this.elapsed = elapsed || 0;
    if (this.elapsed < 1) this._restShown = 0;  // 重开后重新计时
    this._acc += dt;
    this._frames++;
    this.calls = this.renderer.info.render.calls;
    this.tris = this.renderer.info.render.triangles;

    if (this._acc >= SAMPLE) {
      this.fps = Math.round(this._frames / this._acc);
      this.frameMs = Math.round((this._acc * 1000) / this._frames * 10) / 10;
      this._acc = 0;
      this._frames = 0;
      this._paint();
    }

    this._trackRest(now);
  }

  /** 眼高：XR 下取相机世界高度（local-floor 即真实身高）；桌面按 1.62 m。 */
  _updateEye() {
    if (!this.renderer.xr.isPresenting) {
      this.eye = this.camera.position.y || EYE_HEIGHT;
      return this.eye;
    }
    this.camera.getWorldPosition(this._eyeV);
    const h = this._eyeV.y;
    if (Number.isFinite(h) && h > 0.4 && h < 2.6) this.eye = h;
    return this.eye;
  }

  _paint() {
    const eye = this._updateEye();
    const tris = this.tris >= 1000 ? `${(this.tris / 1000).toFixed(1)}k` : String(this.tris);
    if (this.el.fps) this.el.fps.textContent = String(this.fps);
    if (this.el.calls) this.el.calls.textContent = String(this.calls);
    if (this.el.tris) this.el.tris.textContent = tris;
    if (this.el.eye) this.el.eye.textContent = `${eye.toFixed(2)} m`;
    if (this.el.time) this.el.time.textContent = mmss(this.elapsed);

    // 头显内也能看到的一行
    this.hud.setPerf(`FPS ${this.fps} · Call ${this.calls} · Tri ${tris} · 眼高 ${eye.toFixed(2)}m`);

    // 同步到全局状态：window.MN.S.perf
    if (typeof window !== 'undefined' && window.MN && window.MN.S) {
      Object.assign(window.MN.S.perf, {
        fps: this.fps,
        calls: this.calls,
        tris: this.tris,
        eye: Math.round(eye * 100) / 100,
        frameMs: this.frameMs
      });
    }
  }

  /** 每满 10 分钟提醒一次。 */
  _trackRest() {
    const due = Math.floor(this.elapsed / REST_SECONDS);
    if (due > this._restShown) {
      this._restShown = due;
      this.hud.toast(`已连续体验 ${due * 10} 分钟，建议摘下头显休息`, 5200);
      this.hud.say('摘下头显，看看窗外，休息一分钟再回来。', '提示', 6);
      if (this.audio) this.audio.sfx('chime');
    }
  }
}
