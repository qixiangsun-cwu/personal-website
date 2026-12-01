/* ============================================================
   程序化音频（WebAudio 合成，无需音频文件）
   钟声 / 水声 / 环境音 / 划水 / 绞盘棘轮 —— 支持空间定位
   ============================================================ */

export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.ready = false;
    this.camera = null;
  }

  init() {
    if (this.ready) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    this.ready = true;
    this.startAmbient();
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setListener(camera) { this.camera = camera; }

  /* 简易空间化：根据相机距离计算音量与左右声道 */
  spatial(pos) {
    if (!pos || !this.camera) return { gain: 1, pan: 0 };
    const d = this.camera.position.distanceTo(pos);
    const gain = Math.max(0.05, 1 - d / 55);
    const v = pos.clone().project(this.camera);
    return { gain, pan: Math.max(-1, Math.min(1, v.x * 1.4)) };
  }

  /* 钟声：多个泛音 + 指数衰减 */
  bell(freq = 196, dur = 2.4, pos = null) {
    if (!this.ready) return;
    const t0 = this.ctx.currentTime;
    const { gain, pan } = this.spatial(pos);
    const panner = this.ctx.createStereoPanner();
    panner.pan.value = pan;
    panner.connect(this.master);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(1.15 * gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    g.connect(panner);
    const partials = [1, 2.01, 2.98, 4.07, 5.42, 6.8];
    partials.forEach((p, i) => {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq * p * (1 + (Math.random() - 0.5) * 0.004);
      const g2 = this.ctx.createGain();
      g2.gain.value = 0.4 / (i + 1.4);
      o.connect(g2); g2.connect(g);
      o.start(t0); o.stop(t0 + dur + 0.1);
    });
  }

  beep(freq = 440, dur = 0.12, pos = null) {
    if (!this.ready) return;
    const t0 = this.ctx.currentTime;
    const { gain, pan } = this.spatial(pos);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    o.type = 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.22 * gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(p); p.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  /* 法鼓：低频冲击 + 短噪声 */
  drum(pos = null) {
    if (!this.ready) return;
    const t0 = this.ctx.currentTime;
    const { gain, pan } = this.spatial(pos);
    const panner = this.ctx.createStereoPanner();
    panner.pan.value = pan; panner.connect(this.master);

    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t0);
    o.frequency.exponentialRampToValueAtTime(58, t0 + 0.42);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(1.25 * gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.75);
    o.connect(g); g.connect(panner);
    o.start(t0); o.stop(t0 + 0.8);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.16);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 900;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.42 * gain, t0);
    ng.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
    src.connect(lp); lp.connect(ng); ng.connect(panner);
    src.start(t0);
  }

  whoosh() {    if (!this.ready) return;
    const t0 = this.ctx.currentTime;
    const buf = this.noiseBuffer(0.4);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.setValueAtTime(600, t0);
    bp.frequency.exponentialRampToValueAtTime(180, t0 + 0.35);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.25, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.4);
    src.connect(bp); bp.connect(g); g.connect(this.master);
    src.start(t0);
  }

  splash() {
    if (!this.ready) return;
    const t0 = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.6);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2200, t0);
    lp.frequency.exponentialRampToValueAtTime(300, t0 + 0.5);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.35, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.55);
    src.connect(lp); lp.connect(g); g.connect(this.master);
    src.start(t0);
  }

  ratchet() {
    if (!this.ready) return;
    for (let i = 0; i < 5; i++) {
      setTimeout(() => this.beep(180 + Math.random() * 60, 0.04), i * 90);
    }
  }

  noiseBuffer(sec) {
    const len = Math.floor(this.ctx.sampleRate * sec);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  /* 环境：溪流 + 低频氛围 */
  startAmbient() {
    const t0 = this.ctx.currentTime;
    // 溪流
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer(4);
    src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1100; lp.Q.value = 0.6;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 220;
    const g = this.ctx.createGain(); g.gain.value = 0.08;
    src.connect(hp); hp.connect(lp); lp.connect(g); g.connect(this.master);
    src.start(t0);
    // 氛围垫音
    [98, 146.8, 196].forEach((f, i) => {
      const o = this.ctx.createOscillator();
      o.type = 'sine'; o.frequency.value = f;
      const og = this.ctx.createGain();
      og.gain.value = 0.018;
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.05 + i * 0.02;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 0.012;
      o.connect(og); og.connect(this.master);
      lfo.connect(lfoGain); lfoGain.connect(og.gain);
      o.start(t0); lfo.start(t0);
    });
  }
}
