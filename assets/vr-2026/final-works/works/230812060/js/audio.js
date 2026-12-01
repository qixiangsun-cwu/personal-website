/**
 * audio.js — 纯合成空间音频（零音频文件）
 * 环境床：风声 / 木构吱呀 / 虫鸣 / 心跳
 * 音乐：同一五声音阶的三幕「天气」+ 结局挽歌
 * 音效：点击、卡点、金属、纸、铃、闷响、耳语、点燃
 * 空间定位：PannerNode + HRTF（循声找暗格、阿棠耳语）
 */

const PENTA = [220.0, 246.94, 293.66, 329.63, 392.0, 440.0]; // A 羽调五声

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.noiseBuffer = null;
    this.beds = {};
    this.music = null;
    this.panners = [];
    this._timers = [];
    this._lastFootstep = 0;
  }

  async init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC({ latencyHint: 'interactive' });

    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);

    this.comp = this.ctx.createDynamicsCompressor();
    this.comp.threshold.value = -18;
    this.comp.knee.value = 22;
    this.comp.ratio.value = 3;
    this.comp.attack.value = 0.006;
    this.comp.release.value = 0.28;
    this.comp.connect(this.master);

    this.busAmbient = this.ctx.createGain();
    this.busAmbient.gain.value = 0.5;
    this.busAmbient.connect(this.comp);

    this.busMusic = this.ctx.createGain();
    this.busMusic.gain.value = 0.26;
    this.busMusic.connect(this.comp);

    this.busSfx = this.ctx.createGain();
    this.busSfx.gain.value = 0.75;
    this.busSfx.connect(this.comp);

    this.busSpatial = this.ctx.createGain();
    this.busSpatial.gain.value = 0.85;
    this.busSpatial.connect(this.comp);

    // 混响：程序生成的衰减噪声脉冲
    this.reverb = this.ctx.createConvolver();
    this.reverb.buffer = this._impulse(2.6, 2.4);
    this.reverbGain = this.ctx.createGain();
    this.reverbGain.gain.value = 0.32;
    this.reverb.connect(this.reverbGain);
    this.reverbGain.connect(this.comp);

    this.noiseBuffer = this._noise(3.0);
    this.ready = true;

    if (this.ctx.state === 'suspended') await this.ctx.resume();
  }

  /* ---------- 基础素材 ---------- */

  _noise(seconds) {
    const rate = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, rate * seconds, rate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  _impulse(seconds, decay) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
      }
    }
    return buf;
  }

  _now() { return this.ctx.currentTime; }

  /** 一个带包络的振荡音。 */
  tone({ freq = 220, type = 'sine', dur = 0.6, gain = 0.2, attack = 0.008, decay = null, detune = 0, bus = null, pan = 0, wet = 0.2, slided = 0 }) {
    if (!this.ready) return;
    const t = this._now();
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slided) osc.frequency.exponentialRampToValueAtTime(Math.max(24, freq + slided), t + dur);
    osc.detune.value = detune;

    const g = this.ctx.createGain();
    const rel = decay == null ? dur * 0.8 : decay;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + rel);

    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (p) p.pan.value = pan;

    osc.connect(g);
    if (p) { g.connect(p); p.connect(bus || this.busSfx); } else g.connect(bus || this.busSfx);
    if (wet > 0) {
      const s = this.ctx.createGain();
      s.gain.value = wet;
      g.connect(s); s.connect(this.reverb);
    }
    osc.start(t);
    osc.stop(t + attack + rel + 0.06);
  }

  /** 噪声脉冲（纸、脚步、拍打）。 */
  burst({ dur = 0.18, gain = 0.2, freq = 1200, q = 1.2, type = 'bandpass', bus = null, pan = 0, wet = 0.1, sweep = 0 }) {
    if (!this.ready) return;
    const t = this._now();
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = type;
    bp.frequency.setValueAtTime(freq, t);
    if (sweep) bp.frequency.exponentialRampToValueAtTime(Math.max(80, freq + sweep), t + dur);
    bp.Q.value = q;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (p) p.pan.value = pan;

    src.connect(bp); bp.connect(g);
    if (p) { g.connect(p); p.connect(bus || this.busSfx); } else g.connect(bus || this.busSfx);
    if (wet > 0) {
      const s = this.ctx.createGain();
      s.gain.value = wet;
      g.connect(s); s.connect(this.reverb);
    }
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  /* ---------- 环境床 ---------- */

  startAmbience() {
    if (!this.ready || this.beds.wind) return;
    const t = this._now();

    // 风声：循环噪声 + 低通 + 缓慢 LFO
    const wind = this.ctx.createBufferSource();
    wind.buffer = this.noiseBuffer;
    wind.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    lp.Q.value = 0.6;
    const wg = this.ctx.createGain();
    wg.gain.value = 0.085;
    wind.connect(lp); lp.connect(wg); wg.connect(this.busAmbient);

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.05;
    lfo.connect(lfoGain); lfoGain.connect(wg.gain);

    wind.start(t); lfo.start(t);
    this.beds.wind = { wind, lfo, gain: wg };

    // 虫鸣：随机短音
    this._timers.push(setInterval(() => {
      if (!this.ready || this.muted) return;
      const f = 2600 + Math.random() * 1400;
      this.tone({ freq: f, type: 'triangle', dur: 0.1, gain: 0.012, attack: 0.004, pan: Math.random() * 1.6 - 0.8, wet: 0.35 });
    }, 2600));

    // 木构吱呀：低频摩擦，偶发
    this._timers.push(setInterval(() => {
      if (!this.ready || this.muted) return;
      if (Math.random() > 0.45) return;
      this.burst({ dur: 0.9, gain: 0.05, freq: 260 + Math.random() * 160, q: 3.5, sweep: -120, wet: 0.5, pan: Math.random() * 1.4 - 0.7 });
    }, 9000));

    // 心跳：低频双击，tension 越高越快
    this._heartbeat();
  }

  _heartbeat() {
    if (!this.ready) return;
    const bpm = 54 + (this.tension || 0) * 46;
    const period = 60 / bpm;
    const beat = () => {
      if (this.ready && !this.muted) {
        const g = 0.05 + (this.tension || 0) * 0.07;
        this.tone({ freq: 52, type: 'sine', dur: 0.34, gain: g, attack: 0.012, wet: 0.12 });
        setTimeout(() => {
          if (this.ready && !this.muted) this.tone({ freq: 44, type: 'sine', dur: 0.26, gain: g * 0.62, attack: 0.01, wet: 0.1 });
        }, 190);
      }
      this._timers.push(setTimeout(beat, period * 1000));
    };
    this._timers.push(setTimeout(beat, period * 1000));
  }

  setTension(v) { this.tension = Math.max(0, Math.min(1, v)); }

  /* ---------- 音乐 ---------- */

  playMusic(mood) {
    if (!this.ready) return;
    if (this._mood === mood) return;
    this._mood = mood;
    this.stopMusic(1.4);

    const t = this._now();
    const root = PENTA[0] / 2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(mood === 'act3' ? 0.2 : 0.13, t + 3.0);
    g.connect(this.busMusic);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = mood === 'act1' ? 620 : mood === 'act2' ? 900 : 1250;
    filter.Q.value = 0.8;
    filter.connect(g);

    const nodes = [];
    const voices = mood === 'act1' ? [0, 2] : mood === 'act2' ? [0, 1, 2] : [0, 1, 2, 4];
    voices.forEach((step, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.value = root * Math.pow(2, step / 5) * (i === 0 ? 1 : 2);
      osc.detune.value = (Math.random() - 0.5) * 14;
      const vg = this.ctx.createGain();
      vg.gain.value = i === 0 ? 0.5 : 0.16 / (i + 1);
      osc.connect(vg); vg.connect(filter);
      osc.start(t);
      nodes.push(osc);

      // 缓慢的音高呼吸
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.035 + Math.random() * 0.05;
      const lg = this.ctx.createGain();
      lg.gain.value = 1.6 + i;
      lfo.connect(lg); lg.connect(osc.detune);
      lfo.start(t);
      nodes.push(lfo);
    });

    // 三幕鼓点：越往后越密
    if (mood !== 'act1') {
      const beatMs = mood === 'act2' ? 2200 : 1450;
      const kick = () => {
        if (!this.ready || this._mood !== mood) return;
        this.tone({ freq: 46, type: 'sine', dur: 0.7, gain: mood === 'act3' ? 0.16 : 0.1, attack: 0.01, bus: this.busMusic, wet: 0.2 });
        if (mood === 'act3') this.burst({ dur: 0.24, gain: 0.05, freq: 2600, q: 0.8, highpass: true, bus: this.busMusic, wet: 0.3 });
        this._timers.push(setTimeout(kick, beatMs));
      };
      this._timers.push(setTimeout(kick, beatMs * 0.5));
    }

    this.music = { g, filter, nodes };
  }

  stopMusic(fade = 1.2) {
    if (!this.music || !this.ready) return;
    const t = this._now();
    const { g, nodes } = this.music;
    try {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + fade);
    } catch (e) { /* noop */ }
    nodes.forEach((n) => {
      try { n.stop(t + fade + 0.1); } catch (e) { /* noop */ }
    });
    setTimeout(() => { try { g.disconnect(); } catch (e) { /* noop */ } }, (fade + 0.5) * 1000);
    this.music = null;
  }

  /** 结局挽歌：撤掉鼓点，只留下行五声音阶与长混响。 */
  playElegy() {
    if (!this.ready) return;
    this._mood = 'elegy';
    this.stopMusic(2.0);
    const t = this._now();
    const notes = [0, 2, 1, 4, 3, 0];
    notes.forEach((n, i) => {
      const freq = PENTA[n] / 2 * 2;
      this.tone({
        freq, type: 'sine', dur: 4.2, gain: 0.16, attack: 0.6,
        bus: this.busMusic, wet: 0.75, pan: (i % 2 ? 0.35 : -0.35)
      });
      setTimeout(() => {
        if (this.ready) this.tone({ freq: freq * 1.5, type: 'sine', dur: 3.0, gain: 0.05, attack: 0.8, bus: this.busMusic, wet: 0.8 });
      }, 900 + i * 160);
    });
    // 长 drone
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = PENTA[0] / 4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.1, t + 3);
    osc.connect(g); g.connect(this.busMusic);
    osc.start(t);
    this.music = { g, filter: g, nodes: [osc] };
  }

  /* ---------- 音效 ---------- */

  sfx(kind, opts = {}) {
    if (!this.ready) return;
    switch (kind) {
      case 'click':
        this.burst({ dur: 0.05, gain: 0.16, freq: 2100, q: 2.2, wet: 0.08 });
        this.tone({ freq: 880, type: 'square', dur: 0.05, gain: 0.035, attack: 0.002 });
        break;
      case 'detent': // 旋钮卡点
        this.burst({ dur: 0.045, gain: 0.13, freq: 3200, q: 4, wet: 0.06 });
        this.tone({ freq: 1320, type: 'triangle', dur: 0.04, gain: 0.03, attack: 0.001 });
        break;
      case 'metal':
        this.tone({ freq: 1560, type: 'triangle', dur: 0.5, gain: 0.1, decay: 0.42, wet: 0.35 });
        this.tone({ freq: 2380, type: 'sine', dur: 0.34, gain: 0.05, decay: 0.28, wet: 0.3 });
        break;
      case 'iron':
        this.tone({ freq: 240, type: 'square', dur: 0.3, gain: 0.07, decay: 0.22, wet: 0.2 });
        this.burst({ dur: 0.24, gain: 0.1, freq: 900, q: 1.6, wet: 0.3 });
        break;
      case 'paper':
        this.burst({ dur: 0.36, gain: 0.11, freq: 3600, q: 0.7, wet: 0.12, sweep: -1600 });
        break;
      case 'wood':
        this.tone({ freq: 168, type: 'sine', dur: 0.32, gain: 0.13, decay: 0.2, wet: 0.25 });
        this.burst({ dur: 0.16, gain: 0.09, freq: 520, q: 1.1, wet: 0.2 });
        break;
      case 'door':
        this.burst({ dur: 1.5, gain: 0.1, freq: 320, q: 2.4, sweep: 240, wet: 0.5 });
        setTimeout(() => this.sfx('wood'), 380);
        break;
      case 'chime': // 获得证物
        [0, 2, 4].forEach((n, i) => setTimeout(() => {
          this.tone({ freq: PENTA[n] * 2, type: 'sine', dur: 1.6, gain: 0.09, decay: 1.4, wet: 0.6 });
        }, i * 110));
        break;
      case 'bell':
        this.tone({ freq: 196, type: 'sine', dur: 3.4, gain: 0.14, decay: 3.0, wet: 0.8 });
        this.tone({ freq: 392.5, type: 'sine', dur: 2.4, gain: 0.05, decay: 2.0, wet: 0.8 });
        break;
      case 'ignite':
        this.burst({ dur: 0.7, gain: 0.13, freq: 480, q: 0.8, sweep: 2400, wet: 0.3 });
        setTimeout(() => this.tone({ freq: 660, type: 'sine', dur: 1.2, gain: 0.05, wet: 0.6 }), 160);
        break;
      case 'whisper':
        this.burst({ dur: 1.1, gain: 0.06, freq: 1500, q: 1.4, sweep: -700, wet: 0.7, pan: opts.pan || 0 });
        break;
      case 'wrong':
        this.tone({ freq: 132, type: 'sawtooth', dur: 0.34, gain: 0.06, decay: 0.26, wet: 0.2 });
        this.tone({ freq: 138.5, type: 'sawtooth', dur: 0.34, gain: 0.05, decay: 0.26, wet: 0.2 });
        break;
      case 'heart':
        this.tone({ freq: 48, type: 'sine', dur: 0.4, gain: 0.14, attack: 0.01, wet: 0.15 });
        break;
      case 'step':
        this.burst({ dur: 0.13, gain: 0.06, freq: 340 + Math.random() * 120, q: 1.4, wet: 0.14 });
        break;
      case 'teleport':
        this.tone({ freq: 320, type: 'sine', dur: 0.5, gain: 0.06, slided: 480, wet: 0.4 });
        break;
      default:
        break;
    }
  }

  /* ---------- 空间音频 ---------- */

  /** 在指定世界坐标放一个持续的空间声源（循声寻物）。返回句柄。 */
  createSpatialLoop(position) {
    if (!this.ready) return null;
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 1.4;
    panner.maxDistance = 22;
    panner.rolloffFactor = 1.35;
    this.setPannerPosition(panner, position);

    const g = this.ctx.createGain();
    g.gain.value = 0.0;
    panner.connect(g);
    g.connect(this.busSpatial);
    const send = this.ctx.createGain();
    send.gain.value = 0.35;
    g.connect(send); send.connect(this.reverb);

    // 三连音脉冲，像远处有人在敲木盒
    const pulse = () => {
      if (!this.ready || !panner) return;
      const t = this._now();
      [0, 0.22, 0.44].forEach((d, i) => {
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = 720 - i * 40;
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, t + d);
        env.gain.exponentialRampToValueAtTime(0.32, t + d + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.16);
        osc.connect(env); env.connect(g);
        osc.start(t + d); osc.stop(t + d + 0.2);
      });
    };
    pulse();
    const timer = setInterval(pulse, 1500);

    const handle = {
      panner, gain: g,
      engine: this,
      setGain(v) {
        const t = this.engine.ctx ? this.engine.ctx.currentTime : 0;
        g.gain.setTargetAtTime(v, t, 0.15);
      },
      setPosition(p) { this.engine.setPannerPosition(panner, p); },
      stop() {
        clearInterval(timer);
        try { g.disconnect(); } catch (e) { /* noop */ }
        panner.disconnect();
      }
    };
    this.panners.push(handle);
    return handle;
  }

  setPannerPosition(panner, p) {
    if (!this.ctx) return;
    if (panner.positionX) {
      const t = this.ctx.currentTime;
      panner.positionX.setValueAtTime(p.x, t);
      panner.positionY.setValueAtTime(p.y, t);
      panner.positionZ.setValueAtTime(p.z, t);
    } else if (panner.setPosition) {
      panner.setPosition(p.x, p.y, p.z);
    }
  }

  /** 每帧更新听者位姿（相机）。 */
  updateListener(camera) {
    if (!this.ready) return;
    const l = this.ctx.listener;
    const p = camera.getWorldPosition(this._tmpV || (this._tmpV = camera.position.clone()));
    const q = camera.getWorldQuaternion(this._tmpQ || (this._tmpQ = camera.quaternion.clone()));
    const fwd = { x: 0, y: 0, z: -1 };
    const up = { x: 0, y: 1, z: 0 };
    const rot = (v) => {
      const x = v.x, y = v.y, z = v.z;
      const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
      const ix = qw * x + qy * z - qz * y;
      const iy = qw * y + qz * x - qx * z;
      const iz = qw * z + qx * y - qy * x;
      const iw = -qx * x - qy * y - qz * z;
      return {
        x: ix * qw + iw * -qx + iy * -qz - iz * -qy,
        y: iy * qw + iw * -qy + iz * -qx - ix * -qz,
        z: iz * qw + iw * -qz + ix * -qy - iy * -qx
      };
    };
    if (l.positionX) {
      const t = this.ctx.currentTime;
      l.positionX.setValueAtTime(p.x, t);
      l.positionY.setValueAtTime(p.y, t);
      l.positionZ.setValueAtTime(p.z, t);
      const f = rot(fwd), u = rot(up);
      l.forwardX.setValueAtTime(f.x, t);
      l.forwardY.setValueAtTime(f.y, t);
      l.forwardZ.setValueAtTime(f.z, t);
      l.upX.setValueAtTime(u.x, t);
      l.upY.setValueAtTime(u.y, t);
      l.upZ.setValueAtTime(u.z, t);
    } else {
      l.setPosition(p.x, p.y, p.z);
      const f = rot(fwd), u = rot(up);
      l.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z);
    }
  }

  setMuted(m) {
    this.muted = m;
    if (!this.ready) return;
    this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.1);
  }

  dispose() {
    this._timers.forEach((t) => { clearInterval(t); clearTimeout(t); });
    this._timers = [];
    this.panners.forEach((p) => p.stop());
    this.panners = [];
    if (this.ctx) { this.ctx.close(); this.ctx = null; this.ready = false; }
  }
}
