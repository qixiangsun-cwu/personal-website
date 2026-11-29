/**
 * 全部音效由 WebAudio 实时合成，不依赖任何外部音频文件，
 * 保证离线可跑、头显里也不会因为加载失败而静音。
 */
export class AudioKit {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.humGain = null;
    this.enabled = false;
  }

  /** 必须在用户手势里调用一次 */
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    this.enabled = true;
    this._startAmbient();
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  get t() { return this.ctx.currentTime; }

  /** 仓库底噪：低频嗡鸣 + 轻微风噪 */
  _startAmbient() {
    const ctx = this.ctx;
    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0.05;
    this.humGain.connect(this.master);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 52;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 180;
    osc.connect(lp).connect(this.humGain);
    osc.start();

    // 白噪声 → 带通，做出通风口的效果
    const noise = this._noiseSource(6);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 520;
    bp.Q.value = 0.6;
    const ng = ctx.createGain();
    ng.gain.value = 0.018;
    noise.connect(bp).connect(ng).connect(this.master);
    noise.start();
  }

  _noiseSource(seconds = 1) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    return src;
  }

  /** 通用音调 */
  tone({ freq = 440, to = null, dur = 0.16, type = 'sine', gain = 0.22, delay = 0, attack = 0.008 }) {
    if (!this.enabled) return;
    const ctx = this.ctx;
    const t0 = this.t + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  /** 噪声型音效 */
  burst({ dur = 0.2, freq = 900, q = 1.2, gain = 0.25, type = 'bandpass', delay = 0, decay = 0.02 }) {
    if (!this.enabled) return;
    const ctx = this.ctx;
    const t0 = this.t + delay;
    const src = this._noiseSource(Math.max(0.2, dur + 0.1));
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + decay);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  // —— 具体音效 ——
  uiClick() { this.tone({ freq: 880, to: 620, dur: 0.07, type: 'square', gain: 0.1 }); }
  select() { this.tone({ freq: 1180, to: 1560, dur: 0.1, type: 'triangle', gain: 0.12 }); }
  grab() { this.tone({ freq: 300, to: 420, dur: 0.09, type: 'triangle', gain: 0.12 }); this.burst({ dur: 0.09, freq: 2200, gain: 0.06, q: 3 }); }
  drop() { this.tone({ freq: 240, to: 150, dur: 0.1, type: 'triangle', gain: 0.1 }); }
  scan() {
    this.tone({ freq: 720, to: 1480, dur: 0.22, type: 'sine', gain: 0.13 });
    this.tone({ freq: 1080, to: 1980, dur: 0.3, type: 'sine', gain: 0.06, delay: 0.05 });
  }
  thud() { this.burst({ dur: 0.3, freq: 180, q: 0.8, gain: 0.4, type: 'lowpass', decay: 0.006 }); this.tone({ freq: 90, to: 55, dur: 0.24, type: 'sine', gain: 0.22 }); }
  metalHit() { this.tone({ freq: 1650, to: 1200, dur: 0.16, type: 'triangle', gain: 0.1 }); this.burst({ dur: 0.16, freq: 2600, q: 2.4, gain: 0.12 }); }
  buttonDown() { this.tone({ freq: 210, to: 150, dur: 0.08, type: 'square', gain: 0.14 }); }
  servo() { this.burst({ dur: 0.7, freq: 320, q: 6, gain: 0.09, type: 'bandpass' }); }
  insert() { this.tone({ freq: 520, to: 900, dur: 0.14, type: 'triangle', gain: 0.14 }); this.burst({ dur: 0.18, freq: 1600, q: 2, gain: 0.1 }); }
  switchOn() { this.tone({ freq: 160, to: 700, dur: 0.12, type: 'square', gain: 0.13 }); this.burst({ dur: 0.5, freq: 1400, q: 1.4, gain: 0.08, delay: 0.06 }); }
  beepOk() { this.tone({ freq: 1320, dur: 0.1, type: 'sine', gain: 0.16 }); this.tone({ freq: 1980, dur: 0.14, type: 'sine', gain: 0.14, delay: 0.11 }); }
  error() { this.tone({ freq: 240, dur: 0.18, type: 'square', gain: 0.12 }); this.tone({ freq: 180, dur: 0.24, type: 'square', gain: 0.12, delay: 0.14 }); }

  /** 引擎充能：低频上扫 + 静电 */
  charge() {
    this.tone({ freq: 60, to: 420, dur: 3.2, type: 'sawtooth', gain: 0.16 });
    this.burst({ dur: 3.0, freq: 800, q: 0.7, gain: 0.09, type: 'bandpass', decay: 0.6 });
  }

  /** 激活完成：大三和弦 + 上扬 */
  fanfare() {
    [0, 0.12, 0.24].forEach((d, i) => this.tone({ freq: [523.25, 659.25, 783.99][i], dur: 0.5, type: 'triangle', gain: 0.16, delay: d }));
    this.tone({ freq: 1046.5, dur: 1.4, type: 'sine', gain: 0.15, delay: 0.36 });
    this.tone({ freq: 130.8, dur: 2.0, type: 'sine', gain: 0.14, delay: 0.36 });
  }

  /** 播放系统广播语音（若浏览器支持），失败则用音效代替 */
  broadcast(text) {
    try {
      if (!('speechSynthesis' in window)) return false;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN';
      u.rate = 0.95;
      u.pitch = 0.85;
      u.volume = 1;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
      return true;
    } catch {
      return false;
    }
  }
}
