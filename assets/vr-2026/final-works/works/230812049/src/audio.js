/* 轻量级 WebAudio 音效库：无外部音频资源，所有声音实时合成 */

let ctx = null;
let master = null;
let ambientOn = false;

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.55;
  master.connect(ctx.destination);
  if (ctx.state === 'suspended') ctx.resume();
  startAmbient();
}

export function isAudioReady() {
  return !!ctx;
}

function tone(freq, dur, opts = {}) {
  if (!ctx) return;
  const {
    type = 'sine',
    gain = 0.15,
    slideTo = null,
    delay = 0,
    attack = 0.012,
    filter = null,
  } = opts;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, freq), t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);

  let node = osc;
  if (filter) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = filter;
    node.connect(f);
    node = f;
  }
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  node.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.08);
}

let noiseBuffer = null;
function getNoise() {
  if (!ctx) return null;
  if (!noiseBuffer) {
    const len = Math.floor(ctx.sampleRate * 0.6);
    noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

function noise(dur = 0.2, gain = 0.1, freq = 1800, delay = 0) {
  if (!ctx) return;
  const src = ctx.createBufferSource();
  src.buffer = getNoise();
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 0.8;
  const g = ctx.createGain();
  const t0 = ctx.currentTime + delay;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f);
  f.connect(g);
  g.connect(master);
  src.start(t0);
  src.stop(t0 + dur + 0.05);
}

function startAmbient() {
  if (!ctx || ambientOn) return;
  ambientOn = true;
  const g = ctx.createGain();
  g.gain.value = 0.032;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 620;
  const o1 = ctx.createOscillator();
  o1.type = 'sine';
  o1.frequency.value = 110;
  const o2 = ctx.createOscillator();
  o2.type = 'sine';
  o2.frequency.value = 164.81;
  const o3 = ctx.createOscillator();
  o3.type = 'triangle';
  o3.frequency.value = 220.5;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.012;
  lfo.connect(lfoGain);
  lfoGain.connect(g.gain);
  o1.connect(filter);
  o2.connect(filter);
  o3.connect(filter);
  filter.connect(g);
  g.connect(master);
  o1.start();
  o2.start();
  o3.start();
  lfo.start();
}

export const sfx = {
  grab() {
    tone(520, 0.14, { type: 'triangle', gain: 0.16, slideTo: 780 });
    tone(1040, 0.09, { type: 'sine', gain: 0.05, delay: 0.02 });
  },
  release() {
    tone(430, 0.16, { type: 'sine', gain: 0.1, slideTo: 300 });
  },
  click() {
    noise(0.05, 0.09, 3200);
    tone(880, 0.07, { type: 'square', gain: 0.035 });
  },
  flip() {
    noise(0.16, 0.14, 1200);
    tone(190, 0.12, { type: 'triangle', gain: 0.05 });
  },
  snap() {
    tone(880, 0.22, { type: 'sine', gain: 0.13 });
    tone(1320, 0.3, { type: 'sine', gain: 0.07, delay: 0.05 });
  },
  teleport() {
    tone(220, 0.55, { type: 'sine', gain: 0.11, slideTo: 1400 });
    tone(330, 0.55, { type: 'triangle', gain: 0.05, slideTo: 1900, delay: 0.06 });
    noise(0.28, 0.05, 2600);
  },
  light() {
    noise(0.1, 0.08, 900);
    tone(120, 0.1, { type: 'square', gain: 0.04 });
  },
  /* 玉磬般清亮的泛音，用于玉璧转动 */
  ping() {
    tone(1180, 0.5, { type: 'sine', gain: 0.07 });
    tone(2360, 0.3, { type: 'sine', gain: 0.025, delay: 0.03 });
  },
  /* 瓷瓶叩击：短促高频 + 轻微噪声 */
  porcelain() {
    tone(1560, 0.2, { type: 'sine', gain: 0.06, attack: 0.002 });
    noise(0.06, 0.04, 5200);
  },
  /* 钤印：低沉落印 + 纸面摩擦 */
  stamp() {
    tone(132, 0.22, { type: 'sine', gain: 0.16, attack: 0.002 });
    noise(0.12, 0.09, 1100);
  },
  /* 焚香：气声 + 空灵泛音 */
  incense() {
    noise(0.7, 0.035, 620);
    tone(392, 0.9, { type: 'sine', gain: 0.035 });
    tone(587.3, 0.9, { type: 'sine', gain: 0.02, delay: 0.15 });
  },
  /* 展卷：纸卷摩擦 */
  unroll() {
    noise(0.6, 0.05, 2600);
    tone(523.25, 0.4, { type: 'sine', gain: 0.03 });
  },
  chime() {
    tone(1046.5, 0.5, { type: 'sine', gain: 0.09 });
    tone(1568, 0.6, { type: 'sine', gain: 0.05, delay: 0.1 });
  },
  /* 编钟：基频 + 泛音列，长衰减，带击槌噪声 */
  bell(freq) {
    if (!ctx) return;
    const partials = [
      [1, 0.22, 2.6],
      [2.0, 0.1, 1.6],
      [2.74, 0.06, 1.1],
      [3.76, 0.03, 0.7],
    ];
    for (const [ratio, g, dur] of partials) {
      tone(freq * ratio, dur, { type: 'sine', gain: g, attack: 0.004 });
    }
    noise(0.05, 0.05, 4200);
  },
  tick() {
    tone(1320, 0.09, { type: 'sine', gain: 0.05 });
  },
  complete() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      tone(f, 0.55, { type: 'triangle', gain: 0.09, delay: i * 0.11 })
    );
  },
  endMusic() {
    const seq = [
      [523.25, 0], [659.25, 0.18], [783.99, 0.36], [1046.5, 0.54],
      [987.77, 0.86], [783.99, 1.04], [659.25, 1.22], [783.99, 1.4],
      [1046.5, 1.75], [1318.5, 2.1], [1046.5, 2.45],
    ];
    seq.forEach(([f, d]) => {
      tone(f, 0.9, { type: 'triangle', gain: 0.075, delay: d, filter: 2400 });
      tone(f * 2, 0.7, { type: 'sine', gain: 0.025, delay: d + 0.01 });
    });
  },
};

let voices = [];
function refreshVoices() {
  if (!('speechSynthesis' in window)) return;
  voices = window.speechSynthesis.getVoices() || [];
}
if ('speechSynthesis' in window) {
  refreshVoices();
  window.speechSynthesis.onvoiceschanged = refreshVoices;
}

export function speak(text, { rate = 0.95, pitch = 1.0 } = {}) {
  if (!('speechSynthesis' in window) || !text) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-CN';
    u.rate = rate;
    u.pitch = pitch;
    u.volume = 0.95;
    const v =
      voices.find((x) => /zh[-_]?CN/i.test(x.lang)) ||
      voices.find((x) => /Chinese|中文|普通话/i.test(x.name)) ||
      voices.find((x) => /^zh/i.test(x.lang));
    if (v) u.voice = v;
    window.speechSynthesis.speak(u);
  } catch (e) {
    /* 语音不可用时静默降级，信息面板仍然展示 */
  }
}

export function stopSpeaking() {
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch (e) {}
  }
}
