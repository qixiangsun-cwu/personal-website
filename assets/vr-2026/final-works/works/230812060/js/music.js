// music.js — 程序化背景音乐（民国中式恐怖 · 三幕逐级升压）
// 复用 AudioEngine 的 AudioContext 与 master，全部用 WebAudio 节点现场合成，零外部音频文件。
// 不做风噪（氛围床已由 audio.js 负责），只负责「有旋律/节奏结构」的中式恐怖音乐层。
//
// 三幕性格刻意做成「同一个民间音阶上的三种天气」，且恐怖感逐级递增：
//   act1 入宅：清冷留白——洞箫长音、零星铜铃/木鱼，无低频压迫、无鼓声；
//   act2 探案：逼近不安——二胡式低音 drone、加密木鱼、远处心鼓、偶发小二度刺音；
//   act3 灵堂：极度惊怖——失谐弦乐战栗层、磬钟不协和簇、低吟、密集心鼓与高频刮刺。
// 结局后 setSad(true) 覆盖为「悲伤变奏」：下行挽歌、去全部鼓点与持续层、加长混响。

// ---------- 五声音阶（宫商角徵羽）----------
// 以 D 为根（D 小调式感）：D F G A C；半音偏移 D=0, F=3, G=5, A=7, C=10。
const ROOT = 146.83;              // D3 基音
const _SEMI = [0, 3, 5, 7, 10];   // 相对根音的半音偏移
const SCALE = [];
for (let oct = 0; oct < 3; oct++) {
  for (const st of _SEMI) SCALE.push(ROOT * Math.pow(2, (st + 12 * oct) / 12));
}
const SCALE_TOP = SCALE.length - 1; // 高音区索引
const MINOR2 = Math.pow(2, 1 / 12);  // 小二度（不协和刺音）
const TRITONE = Math.pow(2, 6 / 12); // 三全音（钟磬簇的恶魔音程）

/**
 * 背景音乐引擎：三幕性格逐级升压 + 悲伤变奏。
 * 所有 public 方法在 audio 未就绪时安全空返回，不抛错。
 */
export class MusicEngine {
  constructor(audio) {
    this.audio = audio;     // 复用 AudioEngine 实例，不在此创建 AudioContext
    this._built = false;    // 内部节点是否已建好
    this._act = 0;          // 目标幕：1|2|3，0=静音
    this._sad = false;      // 悲伤变奏（结局后）

    this._acc = 0;          // 旋律音序计时累加（秒）
    this._interval = 8;     // 当前等待间隔（到点触发下一个音）
    this._idx = 4;          // 旋律在 SCALE 中的当前位置
    this._rhythmAcc = 0;    // 木鱼计时累加
    this._rhythmInterval = 2.5;
    this._kickAcc = 0;      // 心鼓计时累加
    this._kickInterval = 1.9;

    this._drone = null;     // act2 持续低音层（二胡式）
    this._dread = null;     // act3 失谐弦乐战栗层
    this._pad = [];         // 悲伤变奏的持续和声层
  }

  /** audio 就绪且内部节点已建好 */
  get ready() { return !!(this.audio && this.audio.ready && this._built); }

  /** 切换幕的音乐性格：1|2|3，0=静音。可重复调用、可跨幕切回。 */
  setAct(n) {
    this._act = n || 0;
    if (!this._built) return;   // 未就绪：仅记录目标幕，待 update() 音频就绪后补建
    this._applyAct();
    this._applySad();           // 保持 sad 修饰
  }

  /** 切到「悲伤变奏」（结局后）：下行旋律、放慢、去节奏与持续层、加长混响尾巴。 */
  setSad(on = true) {
    this._sad = !!on;
    if (!this._built) return;
    this._applySad();
    this._applyActLayers();
  }

  /** 每帧调用（dt 秒）：lazy 建好一次，然后推进生成式音序调度。 */
  update(dt = 0) {
    if (!this._built) {
      if (this.audio && this.audio.ready) this._build();
      return;                    // 建好后下一帧才调度
    }
    if (!this.ready) return;
    if (this._act === 0 && !this._sad) return; // 静音：不触发任何旋律

    const step = Math.min(dt, 0.25); // 节流：长时间卡顿后不连发

    // ---- 旋律调度：累加时间到点触发（悲伤时间隔由 _applySad 放大）----
    this._acc += step;
    if (this._acc >= this._interval) {
      this._acc = 0;
      this._interval = this._intervalFor(this._act, this._sad);
      this._playMelody();
    }

    // ---- 打击层（木鱼 / 心鼓）：仅 act2、act3 有；悲伤变奏全部停掉 ----
    if (this._sad || this._act === 0) {
      this._rhythmAcc = 0;
      this._kickAcc = 0;
      return;
    }
    if (this._act === 2) {
      // act2 木鱼：1.6~2.4s 一下（比一幕密，像在替谁数更）
      this._rhythmAcc += step;
      if (this._rhythmAcc >= this._rhythmInterval) {
        this._rhythmAcc = 0;
        this._rhythmInterval = 1.6 + Math.random() * 0.8;
        this._woodblock(560, 0.15, 0.18);
        if (Math.random() < 0.25) this._woodblock(440, 0.12, 0.16);
      }
    } else {
      this._rhythmAcc = 0;
    }
    // 心鼓：act2 远而缓（1.9s），act3 近而急（~1.0s），偶尔双跳
    const kickEvery = this._act === 2 ? 1.9 : this._act === 3 ? 1.02 : 0;
    if (kickEvery > 0) {
      this._kickAcc += step;
      if (this._kickAcc >= this._kickInterval) {
        this._kickAcc = 0;
        this._kickInterval = kickEvery * (0.82 + Math.random() * 0.32);
        this._kick(this._act === 3 ? 0.42 : 0.24);
        if (this._act === 3 && Math.random() < 0.35) this._kick(0.28, 0.19); // 心悸双跳
      }
    } else {
      this._kickAcc = 0;
    }
  }

  /** 停止所有节点 */
  dispose() {
    if (!this._built) return;
    const ctx = this.audio.ctx, t = ctx.currentTime;
    this._setDrone(false);
    this._setDread(false);
    this._setPad(false);
    if (this.bus) this.bus.gain.setTargetAtTime(0.0001, t, 0.4);
    if (this.out) this.out.gain.setTargetAtTime(0.0001, t, 0.4);
    this._built = false;
    this._act = 0;
    this._sad = false;
    this.audio = null;
  }

  // ==================== 内部：建链 ====================
  _build() {
    if (this._built || !(this.audio && this.audio.ready)) return;
    const ctx = this.audio.ctx;

    // 总音量（比音效低，不抢戏、不盖过旁白），从 0 起淡入
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    // 并入底座 AudioEngine 的音乐总线（无则退回总输出）
    this.out.connect(this.audio.busMusic || this.audio.master);

    // 整个音乐层的低通：截止频率随幕放开（一幕最闷，三幕最亮也最刺耳）
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 1200;
    this.tone.Q.value = 0.5;
    this.tone.connect(this.out);

    // 声部总线：各音先汇入 bus，再分干/湿
    this.bus = ctx.createGain();
    this.bus.gain.value = 1;
    this.bus.connect(this.tone);
    this.bus.connect(this._buildReverb(ctx));

    this._built = true;
    this._applyAct();
    this._applySad();
  }

  /** 反馈延迟近似混响：send -> delay -> 阻尼低通 -> 反馈 -> delay；delay -> 湿声 -> tone */
  _buildReverb(ctx) {
    const send = ctx.createGain();
    send.gain.value = 0.3;

    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.28;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass'; damp.frequency.value = 2500; damp.Q.value = 0.5;
    const fb = ctx.createGain();
    fb.gain.value = 0.4;
    const wet = ctx.createGain();
    wet.gain.value = 0.45;

    send.connect(delay);
    delay.connect(damp);
    damp.connect(fb);
    fb.connect(delay);       // 反馈环
    delay.connect(wet);
    wet.connect(this.tone);  // 湿声回到整体低通

    this._delay = delay; this._fb = fb; this._send = send; this._wet = wet;
    return send;
  }

  // ==================== 内部：应用幕性格 ====================
  _applyAct() {
    if (!this._built) return;
    const ctx = this.audio.ctx, t = ctx.currentTime;

    // 音量与亮度逐级抬升：越往后越响、越亮、越无处可躲
    const vol = this._act === 1 ? 0.1 : this._act === 2 ? 0.15 : this._act === 3 ? 0.19 : 0;
    const cutoff = this._act === 1 ? 1200 : this._act === 2 ? 2200 : 3600;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(vol, t, 0.8);        // 平滑淡入/淡出，避免爆音
    this.tone.frequency.setTargetAtTime(cutoff, t, 1.2);

    // 重置音序状态
    this._acc = 0;
    this._rhythmAcc = 0;
    this._rhythmInterval = 1.8;
    this._kickAcc = 0;
    this._kickInterval = this._act === 3 ? 1.02 : 1.9;
    this._interval = this._intervalFor(this._act, this._sad);
    this._idx = this._sad ? 9 : this._act === 3 ? 1 : this._act === 2 ? 2 : 4;

    this._applyActLayers();
  }

  /** 按当前幕 + sad 状态开关持续层（drone / dread / pad） */
  _applyActLayers() {
    if (!this._built) return;
    this._setDrone(!this._sad && this._act === 2);  // 二胡低音：仅二幕
    this._setDread(!this._sad && this._act === 3);  // 失谐弦乐：仅三幕
  }

  _applySad() {
    if (!this._built) return;
    const ctx = this.audio.ctx, t = ctx.currentTime;

    // 混响尾巴加长：反馈调大、延迟略长
    this._fb.gain.setTargetAtTime(this._sad ? 0.62 : 0.4, t, 0.5);
    this._delay.delayTime.setTargetAtTime(this._sad ? 0.42 : 0.28, t, 0.5);

    // 持续和声层（根音 + 上方小三度，极低音量）
    this._setPad(this._sad);

    if (this._sad) {
      this._interval = this._intervalFor(this._act, true); // 12~18 秒一个音
      this._idx = 9;                                       // 从高音区起，向下行
      this._acc = 0;
      this._rhythmAcc = 0;
      this._kickAcc = 0;
    }
  }

  /** 各幕 / 悲伤变奏的音符间隔（秒）：三幕越来越密，悲伤时骤然拉慢 */
  _intervalFor(act, sad) {
    if (sad) return 12 + Math.random() * 6;         // 悲伤：12~18s
    if (act === 1) return 7 + Math.random() * 4;    // 一幕：7~11s（留白）
    if (act === 2) return 4 + Math.random() * 2.5;  // 二幕：4~6.5s
    if (act === 3) return 2.4 + Math.random() * 2.1;// 三幕：2.4~4.5s（密不透风）
    return 8;
  }

  // ==================== 内部：持续层 ====================
  /** act2 持续低音：二胡式 sawtooth 经带通 + 缓慢滤波扫描，音量极低 */
  _setDrone(on) {
    const ctx = this.audio.ctx, t = ctx.currentTime;
    if (on && !this._drone) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 73.42; // D2
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 320; bp.Q.value = 1.6;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.05;   // 滤波缓慢扫描
      const lg = ctx.createGain();
      lg.gain.value = 180;
      lfo.connect(lg).connect(bp.frequency);
      lfo.start(t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.32, t + 3);
      osc.connect(bp).connect(g).connect(this.bus);
      osc.start(t);
      this._drone = { osc, lfo, g };
    } else if (!on && this._drone) {
      const d = this._drone;
      this._drone = null;
      d.g.gain.cancelScheduledValues(t);
      d.g.gain.setTargetAtTime(0.0001, t, 0.6);
      try { d.osc.stop(t + 2.5); d.lfo.stop(t + 2.5); } catch (e) {}
    }
  }

  /** act3 失谐弦乐战栗层：两把微失谐的锯条琴经高 Q 带通，音量做缓慢呼吸，像贴在耳后的嗡鸣 */
  _setDread(on) {
    const ctx = this.audio.ctx, t = ctx.currentTime;
    if (on && !this._dread) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 7;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05, t + 4);
      // 呼吸式起伏：0.07Hz 的 LFO 在增益上 ±0.03
      const lfo = ctx.createOscillator();
      lfo.type = 'sine'; lfo.frequency.value = 0.07;
      const lg = ctx.createGain();
      lg.gain.value = 0.03;
      lfo.connect(lg).connect(g.gain);
      lfo.start(t);
      const oscs = [];
      for (const cents of [-9, 9]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = ROOT * 2;       // D4 附近
        osc.detune.value = cents;            // 两把琴故意差几个音分 → 拍频战栗
        osc.connect(bp);
        osc.start(t);
        oscs.push(osc);
      }
      bp.connect(g).connect(this.bus);
      this._dread = { oscs, lfo, g };
    } else if (!on && this._dread) {
      const d = this._dread;
      this._dread = null;
      d.g.gain.cancelScheduledValues(t);
      d.g.gain.setTargetAtTime(0.0001, t, 0.6);
      try {
        d.lfo.stop(t + 2.5);
        d.oscs.forEach((o) => o.stop(t + 2.5));
      } catch (e) {}
    }
  }

  /** 悲伤变奏：由长音组成的持续和声（根音 + 上方小三度），极低音量 */
  _setPad(on) {
    const ctx = this.audio.ctx, t = ctx.currentTime;
    if (on && this._pad.length === 0) {
      const freqs = [ROOT / 2, (ROOT / 2) * Math.pow(2, 3 / 12)]; // D2 + F2（小三度）
      for (const f of freqs) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = f;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.12, t + 5);
        osc.connect(g).connect(this.bus);
        osc.start(t);
        this._pad.push({ osc, g });
      }
    } else if (!on && this._pad.length) {
      for (const p of this._pad) {
        p.g.gain.cancelScheduledValues(t);
        p.g.gain.setTargetAtTime(0.0001, t, 0.8);
        try { p.osc.stop(t + 3); } catch (e) {}
      }
      this._pad = [];
    }
  }

  // ==================== 内部：旋律 ====================
  _playMelody() {
    if (this._sad) this._voiceSad();
    else if (this._act === 1) this._voiceAct1();
    else if (this._act === 2) this._voiceAct2();
    else if (this._act === 3) this._voiceAct3();
  }

  /** 普通巡游：在中心附近小幅游走，避免音区漂移 */
  _walk(center) {
    const step = Math.round((Math.random() * 2 - 1) * 2); // -2..2
    let i = this._idx + step;
    if (i > center + 2) i -= 1;
    if (i < center - 2) i += 1;
    i = Math.min(SCALE_TOP, Math.max(0, i));
    this._idx = i;
    return SCALE[i];
  }

  /** 悲伤下行：每次选比上次低或相近的音，允许八度下移 */
  _descend() {
    let i = this._idx - (1 + Math.floor(Math.random() * 2)); // 降 1~2 个音阶位
    if (Math.random() < 0.3 && i - 5 >= 0) i -= 5;           // 偶尔整八度下移
    if (i < 0) i = 7 + Math.floor(Math.random() * 3);        // 折回高音区（挽歌循环）
    i = Math.min(SCALE_TOP, Math.max(0, i));
    this._idx = i;
    return SCALE[i];
  }

  /** 通用单音声部：振荡器 + 低通 + 起音/衰减包络（可选颤音 LFO） */
  _voice({ type, freq, attack, dur, peak, vibrato, cutoff, delay = 0 }) {
    const ctx = this.audio.ctx, t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = cutoff;
    lp.Q.value = 0.4;

    const g = ctx.createGain();
    // 包络：起音线性上升（≥0.05，杜绝爆音），衰减指数到 0.001
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    let lfo = null;
    if (vibrato > 0) {
      lfo = ctx.createOscillator();
      lfo.frequency.value = vibrato;
      const lg = ctx.createGain();
      lg.gain.value = freq * 0.008; // 轻微颤音（音分级）
      lfo.connect(lg).connect(osc.frequency);
      lfo.start(t);
    }

    osc.connect(lp).connect(g).connect(this.bus);
    osc.start(t);
    const end = t + dur + 0.05;
    osc.stop(end);
    if (lfo) lfo.stop(end);
    // 节点回收：结束即断开，避免长期堆积
    osc.onended = () => { try { lp.disconnect(); g.disconnect(); } catch (e) {} };
  }

  /** act1（大厅/入宅）：洞箫/埙式柔和长音，留白；偶有遥远铜铃，听感「静」 */
  _voiceAct1() {
    const freq = this._walk(4);
    this._voice({
      type: Math.random() < 0.5 ? 'sine' : 'triangle',
      freq, attack: 0.9, dur: 3.4, peak: 0.42,
      vibrato: 4 + Math.random() * 1.5, cutoff: 1300,
    });
    if (Math.random() < 0.12) this._bell(SCALE[7], 0.08, 1.8);  // 很远的一声铜铃
    else if (Math.random() < 0.12) this._woodblock(700, 0.1, 0.16);
  }

  /** act2（走廊/书房/探案）：压抑逼近，低区揉弦 + 小二度刺音；底色由 drone 与心鼓给出 */
  _voiceAct2() {
    const freq = this._walk(2);
    this._voice({
      type: Math.random() < 0.5 ? 'triangle' : 'sawtooth',
      freq, attack: 0.4, dur: 1.8, peak: 0.38, vibrato: 5.5, cutoff: 850,
    });
    // 18% 概率在高音区补一个小二度刺音（五声音阶里没有的半音，专门用来「硌耳朵」）
    if (Math.random() < 0.18) {
      this._voice({
        type: 'sine', freq: SCALE[7 + (Math.random() < 0.5 ? 0 : 2)] * MINOR2,
        attack: 0.06, dur: 1.1, peak: 0.085, vibrato: 0, cutoff: 2800,
      });
    }
  }

  /** act3（灵堂）：不协和磬钟簇 / 低吟 / 高频弦刮，三者随机，惊怖感最强 */
  _voiceAct3() {
    const r = Math.random();
    const freq = this._walk(1);
    if (r < 0.5) {
      // 钟磬不协和簇：根音 + 三全音同时敲
      this._bell(freq, 0.26, 3.6);
      this._bell(freq * TRITONE, 0.11, 2.8, 0.02);
    } else if (r < 0.82) {
      this._chant(freq);
    } else {
      this._screech();
    }
  }

  /** 悲伤变奏旋律：更慢、下行、更闷 */
  _voiceSad() {
    const freq = this._descend();
    this._voice({
      type: 'triangle', freq, attack: 1.2, dur: 4.5, peak: 0.5, vibrato: 3, cutoff: 1000,
    });
  }

  /** 心鼓：正弦快速下滑（60→34Hz），迟滞的闷响；delay 用于三幕的心悸双跳 */
  _kick(peak = 0.3, delay = 0) {
    const ctx = this.audio.ctx, t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(60, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(g).connect(this.bus);
    osc.start(t);
    osc.stop(t + 0.28);
    osc.onended = () => { try { g.disconnect(); } catch (e) {} };
  }

  /** 高频弦刮：两把失谐锯条在高区缓慢下滑，经高 Q 带通，极轻——像指甲刮过棺材板 */
  _screech() {
    const ctx = this.audio.ctx, t = ctx.currentTime;
    const dur = 1.4 + Math.random() * 0.8;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.5);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    const oscs = [];
    for (const cents of [-12, 12]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.detune.value = cents;
      osc.frequency.setValueAtTime(1750, t);
      osc.frequency.linearRampToValueAtTime(1080, t + dur);
      osc.connect(bp);
      osc.start(t);
      osc.stop(t + dur + 0.05);
      oscs.push(osc);
    }
    bp.connect(g).connect(this.bus);
    oscs[oscs.length - 1].onended = () => { try { bp.disconnect(); g.disconnect(); } catch (e) {} };
  }

  /** 磬/钟：正弦 + 泛音，长衰减（3~4 秒）。attack>0.05 时用于错拍叠音 */
  _bell(freq, peak = 0.3, dur = 3.5, attack = 0.05) {
    const ctx = this.audio.ctx, t = ctx.currentTime;
    const partials = [[1, 1], [2.76, 0.4], [5.4, 0.18]]; // 钟的非谐泛音比
    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * p[0];
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak * p[1], t + attack);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g).connect(this.bus);
      osc.start(t);
      osc.stop(t + dur + 0.05);
      osc.onended = () => { try { g.disconnect(); } catch (e) {} };
    }
  }

  /** 低吟人声模拟：三角波 + 两个共振峰带通（500/1200Hz）+ 缓慢音高下滑 */
  _chant(freq) {
    const ctx = this.audio.ctx, t = ctx.currentTime;
    const dur = 3.2;
    const base = Math.max(90, freq / 2); // 更低沉
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.linearRampToValueAtTime(base * 0.94, t + dur); // 缓慢音高滑移

    const mix = ctx.createGain();
    mix.gain.value = 1;
    for (const f of [500, 1200]) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 6;
      osc.connect(bp).connect(mix);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.42, t + 0.8);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.2);
    mix.connect(g).connect(this.bus);

    osc.start(t);
    const end = t + dur + 0.3;
    osc.stop(end);
    osc.onended = () => { try { mix.disconnect(); g.disconnect(); } catch (e) {} };
  }

  /** 木鱼：短促三角波，快速衰减（起音仍保持 ≥0.05 防爆音） */
  _woodblock(freq, peak = 0.16, dur = 0.18) {
    const ctx = this.audio.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.7, t + dur); // 木头闷响下滑
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(this.bus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
    osc.onended = () => { try { g.disconnect(); } catch (e) {} };
  }
}
