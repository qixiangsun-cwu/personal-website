/* 程序化环境音与音效：不依赖外部音频文件 */
export class Sound {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.master = null;
    this.waterGain = null;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);

    this._noise = this._makeNoise(4);
    this._buildWind();
    this._buildPad();
    this._buildWater();
    this.ready = true;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  _makeNoise(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      d[i] = last * 3.2;
    }
    return buf;
  }

  _loopNoise(gainVal, filterType, freq, q = 0.7) {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.value = gainVal;
    src.connect(filter).connect(g).connect(this.master);
    src.start();
    return g;
  }

  _buildWind() {
    const g = this._loopNoise(0.075, 'lowpass', 420);
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 0.035;
    lfo.connect(lfoGain).connect(g.gain);
    lfo.start();
    this.windGain = g;
  }

  _buildPad() {
    const g = this.ctx.createGain();
    g.gain.value = 0.028;
    g.connect(this.master);
    const freqs = [110, 164.81, 220, 329.63];
    freqs.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = i % 2 ? 'triangle' : 'sine';
      osc.frequency.value = f;
      osc.detune.value = (i - 1.5) * 6;
      const lg = this.ctx.createGain();
      lg.gain.value = 0.5 / (i + 1);
      osc.connect(lg).connect(g);
      const lfo = this.ctx.createOscillator();
      const lgain = this.ctx.createGain();
      lfo.frequency.value = 0.03 + i * 0.011;
      lgain.gain.value = 0.26 / (i + 1);
      lfo.connect(lgain).connect(lg.gain);
      lfo.start();
      osc.start();
    });
  }

  _buildWater() {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1100;
    filter.Q.value = 0.8;
    const g = this.ctx.createGain();
    g.gain.value = 0.0;
    src.connect(filter).connect(g).connect(this.master);
    src.start();
    this.waterGain = g;
  }

  /* 距离湖面越近，水声越明显 */
  setWater(level) {
    if (!this.waterGain) return;
    this.waterGain.gain.setTargetAtTime(level * 0.06, this.ctx.currentTime, 0.6);
  }

  tone({ freq = 660, dur = 0.5, type = 'sine', gain = 0.12, slideTo = null, delay = 0 }) {
    if (!this.ready) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  pickup() {
    [880, 1174.7, 1568].forEach((f, i) => this.tone({ freq: f, dur: 1.1, gain: 0.075, delay: i * 0.07, type: 'sine' }));
  }

  chime() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone({ freq: f, dur: 1.6, gain: 0.055, delay: i * 0.12 }));
  }

  unlock() {
    this.tone({ freq: 196, dur: 2.4, gain: 0.1, type: 'triangle', slideTo: 392 });
    [392, 587.33, 783.99].forEach((f, i) => this.tone({ freq: f, dur: 2.4, gain: 0.05, delay: 0.2 + i * 0.1 }));
  }

  splash() {
    if (!this.ready) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.6;
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + 0.75);
  }

  creak() {
    this.tone({ freq: 90, dur: 0.9, type: 'sawtooth', gain: 0.035, slideTo: 60 });
  }

  whoosh() {
    if (!this.ready) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass'; f.Q.value = 1.2;
    const t = this.ctx.currentTime;
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(2200, t + 0.6);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.1, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + 0.85);
  }

  rumble() {
    this.tone({ freq: 55, dur: 3.2, type: 'sine', gain: 0.12, slideTo: 38 });
  }
}
