/**
 * audio.js —— 全程序化音频（无任何音频文件，断网可用）
 *  - 环境铺底：三个正弦声部 + 低通 + 缓慢 LFO，Am9 → Fmaj7 循环
 *  - 空间感：程序生成的脉冲响应做 Convolver 混响（模拟白墙房间）
 *  - 脚步声：带通噪声 + 低频撞击，按行走距离触发
 *  - 界面音：开卡 / 关卡的柔和钟声，悬停的极轻点击
 */

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.started = false;
    this.ambientOn = true;
    this.footstepsOn = true;
    this.lastStep = 0;
  }

  async start() {
    if (this.started) { await this.ctx?.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    await this.ctx.resume();

    this.master = this.ctx.createGain();
    this.master.gain.value = 0.0;
    this.master.connect(this.ctx.destination);

    this.reverb = this.ctx.createConvolver();
    this.reverb.buffer = this._impulse(2.8, 2.2);
    this.reverbGain = this.ctx.createGain();
    this.reverbGain.gain.value = 0.55;
    this.reverb.connect(this.reverbGain).connect(this.master);

    this.dry = this.ctx.createGain();
    this.dry.gain.value = 0.7;
    this.dry.connect(this.master);

    this._buildPad();
    this._buildAir();
    this.master.gain.linearRampToValueAtTime(0.85, this.ctx.currentTime + 2.5);
    this.started = true;
  }

  _impulse(duration, decay) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * duration);
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (i < rate * 0.01 ? 0.2 : 1);
      }
    }
    return buf;
  }

  _buildPad() {
    const ctx = this.ctx;
    this.padBus = ctx.createGain();
    this.padBus.gain.value = 0.10;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 760;
    filter.Q.value = 0.4;
    this.padBus.connect(filter);
    filter.connect(this.dry);
    filter.connect(this.reverb);

    // Am9 音簇
    const freqs = [110, 164.81, 220, 261.63, 329.63, 493.88];
    this.oscillators = freqs.map((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      osc.detune.value = (Math.random() - 0.5) * 8;
      const g = ctx.createGain();
      g.gain.value = 0.14 / (1 + i * 0.55);
      osc.connect(g).connect(this.padBus);

      // 每个声部独立呼吸
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.04 + i * 0.011;
      const lg = ctx.createGain();
      lg.gain.value = 0.055 / (1 + i * 0.4);
      lfo.connect(lg).connect(g.gain);
      lfo.start();
      osc.start();
      return osc;
    });

    // 极慢的和声位移（每 14 秒换一次色彩）
    this.chordIndex = 0;
    this.chordTimer = setInterval(() => this._shiftChord(), 14000);
  }

  _shiftChord() {
    if (!this.ctx) return;
    const chords = [
      [110, 164.81, 220, 261.63, 329.63, 493.88],   // Am9
      [87.31, 130.81, 174.61, 220, 261.63, 392],    // Fmaj7
      [98, 146.83, 196, 246.94, 293.66, 440],       // G
      [130.81, 196, 261.63, 329.63, 392, 523.25],   // C
    ];
    this.chordIndex = (this.chordIndex + 1) % chords.length;
    const target = chords[this.chordIndex];
    const t = this.ctx.currentTime;
    this.oscillators.forEach((osc, i) => {
      osc.frequency.cancelScheduledValues(t);
      osc.frequency.setTargetAtTime(target[i], t, 2.2);
    });
  }

  _buildAir() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      d[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 620;
    bp.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    src.connect(bp).connect(g);
    g.connect(this.dry);
    g.connect(this.reverb);
    src.start();
    this.airGain = g;
  }

  _noiseBurst(dur, filterType, freq, q, gain, decay = 0.9) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * decay);
    src.connect(f).connect(g);
    g.connect(this.dry);
    g.connect(this.reverb);
    src.start();
    src.stop(t + dur + 0.05);
  }

  step(intensity = 1) {
    if (!this.started || !this.footstepsOn || !this.enabled) return;
    const t = this.ctx.currentTime;
    if (t - this.lastStep < 0.22) return;
    this.lastStep = t;
    const jitter = 0.9 + Math.random() * 0.25;
    this._noiseBurst(0.09 * jitter, 'bandpass', 780 + Math.random() * 320, 1.1, 0.16 * intensity, 0.7);
    // 低频撞击（木地板的"咚"）
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(96, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.07);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.09 * intensity, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    osc.connect(g);
    g.connect(this.dry);
    g.connect(this.reverb);
    osc.start();
    osc.stop(t + 0.16);
  }

  _bell(freq, when, dur = 0.9, gain = 0.09, type = 'sine') {
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.dry);
    g.connect(this.reverb);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  chime(kind = 'open') {
    if (!this.started || !this.enabled) return;
    if (kind === 'open') {
      this._bell(659.25, 0, 1.4, 0.075);
      this._bell(987.77, 0.045, 1.6, 0.05);
      this._bell(1318.5, 0.09, 1.2, 0.03);
    } else if (kind === 'close') {
      this._bell(659.25, 0, 0.7, 0.05);
      this._bell(493.88, 0.05, 0.8, 0.04);
    } else if (kind === 'hover') {
      this._bell(2093, 0, 0.10, 0.012, 'triangle');
    } else if (kind === 'click') {
      this._bell(1318.5, 0, 0.22, 0.035, 'triangle');
    } else if (kind === 'favorite') {
      this._bell(880, 0, 0.5, 0.06);
      this._bell(1174.66, 0.08, 0.7, 0.05);
    } else if (kind === 'teleport') {
      this._noiseBurst(0.5, 'lowpass', 1200, 0.7, 0.10, 1.4);
    }
  }

  setEnabled(v) {
    this.enabled = v;
    if (!this.started) return;
    this.master.gain.setTargetAtTime(v ? 0.85 : 0, this.ctx.currentTime, 0.15);
  }

  setAmbient(v) {
    this.ambientOn = v;
    if (!this.started) return;
    this.padBus.gain.setTargetAtTime(v ? 0.10 : 0.0, this.ctx.currentTime, 0.4);
    this.airGain.gain.setTargetAtTime(v ? 0.05 : 0.0, this.ctx.currentTime, 0.4);
  }

  dispose() {
    if (this.chordTimer) clearInterval(this.chordTimer);
    this.ctx?.close();
  }
}
