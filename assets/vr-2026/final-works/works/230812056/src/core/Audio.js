/**
 * 全部用 Web Audio 实时合成，不依赖任何音频文件。
 */
export class Audio {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.timeKey = 'dawn';
    this._birdTimer = 0;
    this._cricket = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.ready = true;

    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);

    this.ambient = this.ctx.createGain();
    this.ambient.gain.value = 0.5;
    this.ambient.connect(this.master);

    this.sfx = this.ctx.createGain();
    this.sfx.gain.value = 0.8;
    this.sfx.connect(this.master);

    this.noise = this._noiseBuffer(3);
    this._wind();
    this._water();
  }

  _noiseBuffer(sec) {
    const len = Math.floor(this.ctx.sampleRate * sec);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = last * 0.92 + w * 0.08;
      d[i] = last * 3.2;
    }
    return buf;
  }

  _loopNoise() {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    return s;
  }

  _wind() {
    const src = this._loopNoise();
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 360;
    lp.Q.value = 0.6;
    const g = this.ctx.createGain();
    g.gain.value = 0.10;

    // 缓慢起伏
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.06;
    const lfoG = this.ctx.createGain();
    lfoG.gain.value = 0.055;
    lfo.connect(lfoG).connect(g.gain);

    src.connect(lp).connect(g).connect(this.ambient);
    src.start();
    lfo.start();
    this._windGain = g;
    this._windLP = lp;
  }

  _water() {
    const src = this._loopNoise();
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 980;
    bp.Q.value = 0.7;
    const g = this.ctx.createGain();
    g.gain.value = 0.035;

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.18;
    const lfoG = this.ctx.createGain();
    lfoG.gain.value = 0.022;
    lfo.connect(lfoG).connect(g.gain);

    src.connect(bp).connect(g).connect(this.ambient);
    src.start();
    lfo.start();
    this._waterGain = g;
  }

  setTimeOfDay(key) {
    this.timeKey = key;
    if (!this.ready) return;
    const night = key === 'night';
    const dusk = key === 'dusk';

    this._windGain.gain.setTargetAtTime(night ? 0.055 : dusk ? 0.085 : 0.10, this.ctx.currentTime, 1.5);
    this._windLP.frequency.setTargetAtTime(night ? 260 : 380, this.ctx.currentTime, 1.5);
    this._waterGain.gain.setTargetAtTime(night ? 0.05 : 0.035, this.ctx.currentTime, 1.5);

    if (night) this._startCrickets();
    else this._stopCrickets();
    this._applyScape();
  }

  /** 留声机的三张唱片：湖风 / 细雨 / 虫鸣 */
  setSoundscape(id) {
    this.soundscape = id;
    this.setTimeOfDay(this.timeKey || 'dawn');
    if (id === 'rain') this.splash(0.35);
    if (id === 'bugs') this.bird();
  }

  _applyScape() {
    if (!this.ready) return;
    const s = this.soundscape || 'lake';
    if (s === 'lake') return;              // 默认值已由 setTimeOfDay 设好
    const t = this.ctx.currentTime;
    if (s === 'rain') {
      this._windGain.gain.setTargetAtTime(0.20, t, 1.2);
      this._windLP.frequency.setTargetAtTime(1500, t, 1.2);
      this._waterGain.gain.setTargetAtTime(0.075, t, 1.2);
      this._stopCrickets();
    } else if (s === 'bugs') {
      this._windGain.gain.setTargetAtTime(0.035, t, 1.2);
      this._windLP.frequency.setTargetAtTime(220, t, 1.2);
      this._waterGain.gain.setTargetAtTime(0.045, t, 1.2);
      this._startCrickets();
    }
  }

  /** 风铃：几声清脆的泛音 */
  chime() {
    if (!this.ready || this.muted) return;
    const t = this.ctx.currentTime;
    [0, 0.13, 0.27].forEach((d, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.value = [1568, 2093, 2637][i];
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.10, t + d + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.9);
      o.connect(g).connect(this.sfx);
      o.start(t + d);
      o.stop(t + d + 0.95);
    });
  }

  /** 快门 */
  shutter() {
    if (!this.ready || this.muted) return;
    this.tick();
    setTimeout(() => this.tick(), 90);
  }

  _startCrickets() {
    if (this._cricket || !this.ready) return;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = 4200;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    const lfo = this.ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 11;
    const lfoG = this.ctx.createGain();
    lfoG.gain.value = 0.008;
    lfo.connect(lfoG).connect(g.gain);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 4200;
    bp.Q.value = 14;

    o.connect(bp).connect(g).connect(this.ambient);
    o.start();
    lfo.start();
    this._cricket = { o, g, lfo };
  }

  _stopCrickets() {
    if (!this._cricket) return;
    try {
      this._cricket.o.stop();
      this._cricket.lfo.stop();
    } catch (e) { void e; }
    this._cricket = null;
  }

  // ---------- 音效 ----------
  _env(node, peak, attack, decay) {
    const t = this.ctx.currentTime;
    node.gain.cancelScheduledValues(t);
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  /** 抛竿挥动 */
  whoosh(strength = 1) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 1.4;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(500, t);
    bp.frequency.exponentialRampToValueAtTime(2200, t + 0.22);
    bp.Q.value = 1.6;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16 * strength, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);

    src.connect(bp).connect(g).connect(this.sfx);
    src.start(t);
    src.stop(t + 0.34);
  }

  /** 落水 */
  splash(size = 1) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.9;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2400, t);
    lp.frequency.exponentialRampToValueAtTime(420, t + 0.22);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.14 * size, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    src.connect(lp).connect(g).connect(this.sfx);
    src.start(t);
    src.stop(t + 0.38);

    // 低频"咚"
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(340, t);
    o.frequency.exponentialRampToValueAtTime(90, t + 0.18);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.09 * size, t + 0.008);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    o.connect(og).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.3);
  }

  /** 咬钩的"咕" */
  bite() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(620, t + 0.1);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.13, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.22);

    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1600;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.0001, t);
    sg.gain.exponentialRampToValueAtTime(0.07, t + 0.01);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    s.connect(hp).connect(sg).connect(this.sfx);
    s.start(t);
    s.stop(t + 0.2);
  }

  /** 收线棘轮 */
  reel() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = 1400 + Math.random() * 260;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.022, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1600;
    bp.Q.value = 6;
    o.connect(bp).connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.05);
  }

  /** 线绷紧的吱声 */
  strain() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(820, t);
    o.frequency.linearRampToValueAtTime(1240, t + 0.12);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.03, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100;
    bp.Q.value = 9;
    o.connect(bp).connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.18);
  }

  /** 上鱼 */
  caught(rarity = 1) {
    if (!this.ready) return;
    const base = rarity >= 3 ? 523.25 : 392;
    const notes = rarity >= 3 ? [1, 1.25, 1.5, 2] : [1, 1.25, 1.5];
    notes.forEach((n, i) => {
      const t = this.ctx.currentTime + i * 0.11;
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = base * n;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g).connect(this.sfx);
      o.start(t);
      o.stop(t + 0.55);
    });
  }

  /** 失败（脱钩） */
  lost() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(420, t);
    o.frequency.exponentialRampToValueAtTime(180, t + 0.3);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.4);
  }

  /** 界面轻点 */
  tick() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = 1320;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.035, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.12);
  }

  /** 鸟叫（随机触发） */
  bird() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const n = 2 + Math.floor(Math.random() * 3);
    const base = 1600 + Math.random() * 900;
    for (let i = 0; i < n; i++) {
      const st = t + i * (0.085 + Math.random() * 0.05);
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      const f0 = base * (0.9 + Math.random() * 0.25);
      o.frequency.setValueAtTime(f0, st);
      o.frequency.exponentialRampToValueAtTime(f0 * 1.35, st + 0.045);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.92, st + 0.085);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, st);
      g.gain.exponentialRampToValueAtTime(0.028, st + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.09);
      const pan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
      if (pan) {
        pan.pan.value = Math.random() * 1.6 - 0.8;
        o.connect(g).connect(pan).connect(this.ambient);
      } else {
        o.connect(g).connect(this.ambient);
      }
      o.start(st);
      o.stop(st + 0.11);
    }
  }

  update(dt) {
    if (!this.ready) return;
    this._birdTimer -= dt;
    if (this._birdTimer <= 0) {
      this._birdTimer = (this.timeKey === 'night' ? 14 : 5) + Math.random() * 9;
      if (this.timeKey !== 'night') this.bird();
    }
  }

  toggle() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.1);
    return this.muted;
  }
}
