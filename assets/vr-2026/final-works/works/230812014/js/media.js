import * as THREE from "three";
import { 生成唱片音频 } from "./wall-music.js";

export const 唱片曲目 = Object.freeze([
  "ADÉLA · Ain’t In LA",
  "Bad Bunny · DtMF",
  "Overdose（将太郎 cover）",
  "Text me (shotaro ver.)"
]);

export const 磁带曲目 = Object.freeze([
  { 文件名: "tape-japanese.mp3", 标题: "SHOTARO · 日语教室" },
  { 文件名: "tape.mp3", 标题: "SHOTARO · Overdose" }
]);

const 文件 = (路径) => new URL("../assets/" + 路径, import.meta.url).href;
const 创建音频 = (路径, 循环 = false) => {
  const 音频 = new Audio();
  音频.preload = "none";
  音频.loop = 循环;
  音频.src = 文件("audio/" + 路径);
  return 音频;
};

export class 工作室音频 {
  constructor(视频, 更新界面, 提示) {
    this.背景 = 创建音频("ambience.mp3", true);
    this.唱片 = 创建音频("vinyl-01.mp3");
    this.磁带 = 创建音频(磁带曲目[0].文件名);
    this.轨道 = { ambience: this.背景, vinyl: this.唱片, tape: this.磁带, film: 视频 };
    this.音量 = { ambience: .24, vinyl: .75, tape: .72, film: .65 };
    this.距离增益 = { vinyl: 1, tape: 1, film: 1 };
    this.静音 = { ambience: false, vinyl: false, tape: false, film: false };
    this.当前曲目 = 0;
    this.墙面唱片编号 = null;
    this.生成音频缓存 = new Map();
    this.当前磁带 = 0;
    this.耳机 = false;
    this.更新界面 = 更新界面;
    this.提示 = 提示;
    this.通道 = {};
    this.房间声源 = {};
    for (const 音频 of Object.values(this.轨道)) {
      for (const 事件 of ["play", "pause", "ended"]) 音频.addEventListener(事件, () => {
        this.刷新音量();
        this.更新界面();
      });
    }
    this.唱片.addEventListener("ended", () => this.换曲(1, true));
    this.磁带.addEventListener("ended", () => this.换磁带(1, true));
    this.刷新音量();
  }

  准备背景() {
    this.背景按钮 = document.querySelector("#enable-ambience");
    this.背景解锁 = () => {
      this.启用音效();
      this.同步背景(true);
    };
    document.addEventListener("pointerdown", this.背景解锁, true);
    document.addEventListener("keydown", this.背景解锁, true);
    this.背景按钮.addEventListener("click", this.背景解锁);
    this.同步背景(true);
  }

  同步背景(主动启动 = false) {
    if (!this.背景按钮) return;
    const 有设备播放 = ["vinyl", "tape", "film"].some((标识) => {
      const 设备 = this.轨道[标识];
      return !设备.paused && !设备.ended && !this.静音[标识] && this.音量[标识] > 0;
    });
    if (有设备播放 || this.静音.ambience || this.音量.ambience === 0) {
      if (!this.背景.paused) this.背景.pause();
      this.背景按钮.hidden = true;
      return;
    }
    if (!this.背景.paused || (!主动启动 && !this.背景可播)) return;
    this.背景.play().then(() => {
      this.背景可播 = true;
      this.背景按钮.hidden = true;
      document.removeEventListener("pointerdown", this.背景解锁, true);
      document.removeEventListener("keydown", this.背景解锁, true);
    }).catch((错误) => {
      if (错误.name !== "AbortError") {
        this.背景可播 = false;
        this.背景按钮.hidden = false;
      }
    });
  }

  切换静音(标识) {
    this.静音[标识] = !this.静音[标识];
    this.刷新音量();
    if (标识 === "ambience" && !this.静音.ambience) this.同步背景(true);
    return this.静音[标识];
  }

  启用音效() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    if (!this.上下文) {
      const 上下文 = this.上下文 = new AudioContext();
      this.建立收听线路();
      for (const [标识, 元素] of Object.entries(this.轨道)) {
        const 源 = 上下文.createMediaElementSource(元素);
        const 音量 = 上下文.createGain();
        this.通道[标识] = 音量;
        元素.volume = 1;
        if (标识 === "tape") this.建立磁带音效(源, 音量);
        else 源.connect(音量);
        if (标识 === "ambience") {
          音量.connect(上下文.destination);
        } else {
          const 远近 = 上下文.createGain();
          const 高频 = 上下文.createBiquadFilter();
          高频.type = "lowpass";
          高频.frequency.value = 6200;
          const 方位 = 上下文.createStereoPanner();
          音量.connect(远近).connect(高频).connect(方位).connect(this.房间总线);
          音量.connect(this.耳机总线);
          this.房间声源[标识] = { 远近, 高频, 方位 };
        }
      }
    }
    this.刷新音量();
    if (this.上下文.state !== "running") this.上下文.resume().catch(() => {});
  }

  建立收听线路() {
    const 上下文 = this.上下文;
    this.房间总线 = 上下文.createGain();
    this.房间总线.gain.value = this.耳机 ? 0 : 1;
    this.房间总线.connect(上下文.destination);
    this.耳机总线 = 上下文.createGain();
    this.耳机总线.gain.value = this.耳机 ? .88 : 0;
    const 耳机低频 = 上下文.createBiquadFilter();
    耳机低频.type = "lowshelf";
    耳机低频.frequency.value = 180;
    耳机低频.gain.value = 1.5;
    this.耳机总线.connect(耳机低频).connect(上下文.destination);

    const 反射 = 上下文.createConvolver();
    const 采样率 = 上下文.sampleRate;
    const 响应 = 上下文.createBuffer(2, Math.floor(采样率 * .24), 采样率);
    for (let 声道 = 0; 声道 < 2; 声道++) {
      const 样本 = 响应.getChannelData(声道);
      const 早期反射 = 声道 === 0 ? [.017, .033, .053] : [.023, .038, .063];
      for (let i = Math.floor(.027 * 采样率); i < 样本.length; i++) {
        样本[i] = (Math.random() * 2 - 1) * .037 * Math.exp(-22 * i / 采样率);
      }
      早期反射.forEach((延迟, i) => { 样本[Math.floor(延迟 * 采样率)] += .35 / (i + 1); });
    }
    反射.buffer = 响应;
    const 混响音量 = 上下文.createGain();
    混响音量.gain.value = .22;
    this.房间总线.connect(反射).connect(混响音量).connect(上下文.destination);
  }

  设置房间声源(标识, 距离, 方位值) {
    const 距离增益 = 1 / (1 + .19 * Math.max(0, 距离 - 1) ** 2);
    this.距离增益[标识] = 距离增益;
    const 声源 = this.房间声源[标识];
    if (!声源) return;
    const 时间 = this.上下文.currentTime;
    声源.远近.gain.setTargetAtTime(距离增益, 时间, .09);
    声源.高频.frequency.setTargetAtTime(8200 / (1 + .31 * Math.max(0, 距离 - .7)), 时间, .09);
    声源.方位.pan.setTargetAtTime(方位值, 时间, .09);
  }

  建立磁带音效(源, 输出) {
    const ctx = this.上下文;
    const 高通 = ctx.createBiquadFilter();
    高通.type = "highpass";
    高通.frequency.value = 95;
    const 低通 = ctx.createBiquadFilter();
    低通.type = "lowpass";
    低通.frequency.value = 4850;
    const 压缩 = ctx.createDynamicsCompressor();
    压缩.threshold.value = -19;
    压缩.ratio.value = 2.2;
    const 延迟 = ctx.createDelay(.04);
    延迟.delayTime.value = .009;
    源.connect(高通).connect(低通).connect(压缩).connect(延迟).connect(输出);
    const 晃动 = ctx.createOscillator();
    晃动.frequency.value = .72;
    const 深度 = ctx.createGain();
    深度.gain.value = .0015;
    晃动.connect(深度).connect(延迟.delayTime);
    晃动.start();
    const 缓冲 = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const 样本 = 缓冲.getChannelData(0);
    for (let i = 0; i < 样本.length; i++) 样本[i] = Math.random() * 2 - 1;
    const 底噪 = ctx.createBufferSource();
    底噪.buffer = 缓冲;
    底噪.loop = true;
    const 噪声滤波 = ctx.createBiquadFilter();
    噪声滤波.type = "bandpass";
    噪声滤波.frequency.value = 3500;
    this.底噪增益 = ctx.createGain();
    this.底噪增益.gain.value = 0;
    底噪.connect(噪声滤波).connect(this.底噪增益).connect(输出);
    底噪.start();
  }

  刷新音量() {
    for (const [标识, 元素] of Object.entries(this.轨道)) {
      const 音量 = this.静音[标识] ? 0 : this.音量[标识];
      const 通道 = this.通道[标识];
      if (通道) 通道.gain.setTargetAtTime(音量, this.上下文.currentTime, .08);
      else 元素.volume = 音量 * (this.耳机 ? 1 : (this.距离增益[标识] ?? 1));
    }
    if (this.底噪增益) {
      this.底噪增益.gain.setTargetAtTime(this.磁带.paused || this.磁带.ended ? 0 : .015, this.上下文.currentTime, .04);
    }
    this.同步背景();
  }

  设置专属模式(开启) {
    this.耳机 = 开启;
    if (开启) this.启用音效();
    if (this.上下文) {
      const 时间 = this.上下文.currentTime;
      this.房间总线.gain.setTargetAtTime(开启 ? 0 : 1, 时间, .055);
      this.耳机总线.gain.setTargetAtTime(开启 ? .88 : 0, 时间, .055);
    }
    this.刷新音量();
  }

  async 播放(元素) {
    this.启用音效();
    try {
      const 播放请求 = 元素.play();
      this.同步背景();
      await 播放请求;
      return true;
    } catch (错误) {
      if (错误.name !== "AbortError") this.提示("无法播放，请再点一次，或检查媒体文件");
      return false;
    }
  }

  切换(元素) {
    if (元素.paused) {
      if (元素.ended) 元素.currentTime = 0;
      this.播放(元素);
    } else 元素.pause();
  }

  换曲(方向, 继续播放 = !this.唱片.paused) {
    const 数量 = this.墙面唱片编号 === null ? 唱片曲目.length : 3;
    this.当前曲目 = (this.当前曲目 + 方向 + 数量) % 数量;
    this.加载唱片音源();
    this.更新界面();
    if (继续播放) this.播放(this.唱片);
  }

  get 当前唱片标题() {
    return this.墙面唱片编号 === null
      ? `${this.当前曲目 + 1} / 4 · ${唱片曲目[this.当前曲目]}`
      : `Wall Record ${this.墙面唱片编号 + 1} · 乐段 ${this.当前曲目 + 1} / 3`;
  }

  设置唱片来源(编号 = null) {
    this.唱片.pause();
    this.墙面唱片编号 = 编号;
    this.当前曲目 = 0;
    this.加载唱片音源();
  }

  加载唱片音源() {
    if (this.墙面唱片编号 === null) {
      this.唱片.src = 文件("audio/vinyl-0" + (this.当前曲目 + 1) + ".mp3");
      return;
    }
    const 键 = `${this.墙面唱片编号}-${this.当前曲目}`;
    if (!this.生成音频缓存.has(键)) {
      const 音频 = 生成唱片音频(this.墙面唱片编号, this.当前曲目);
      this.生成音频缓存.set(键, URL.createObjectURL(音频));
    }
    this.唱片.src = this.生成音频缓存.get(键);
  }

  换磁带(方向, 继续播放 = !this.磁带.paused) {
    this.当前磁带 = (this.当前磁带 + 方向 + 磁带曲目.length) % 磁带曲目.length;
    this.磁带.src = 文件("audio/" + 磁带曲目[this.当前磁带].文件名);
    this.更新界面();
    if (继续播放) this.播放(this.磁带);
  }
}

const 放映视频 = Object.freeze([
  { 文件名: "aiscream.mp4", 标题: "Aiscream" },
  { 文件名: "film-01.mp4", 标题: "Bo Peep Bo Peep" },
  { 文件名: "nonono.mp4", 标题: "NONONO" }
]);

export class 放映节目 {
  constructor(切换通知) {
    this.切换通知 = 切换通知;
    this.视频 = document.createElement("video");
    this.视频.playsInline = true;
    this.视频.preload = "none";
    this.视频.addEventListener("ended", () => {
      if (this.运行中 && this.当前是视频 && this.视频.ended) this.切换(1);
    });
    const 加载器 = new THREE.TextureLoader();
    this.图片 = Array.from({ length: 6 }, (_, i) => {
      const 纹理 = 加载器.load(文件(`projection/slide-0${i + 1}.jpg`));
      纹理.colorSpace = THREE.SRGBColorSpace;
      纹理.anisotropy = 4;
      return 纹理;
    });
    this.索引 = 0;
    this.运行中 = false;
  }

  get 当前是视频() { return this.索引 < 放映视频.length; }
  get 总数() { return this.图片.length + 放映视频.length; }

  get 当前纹理() {
    if (!this.运行中) return null;
    if (this.当前是视频) return this.视频.readyState >= 2 ? this.视频纹理 : null;
    return this.图片[this.索引 - 放映视频.length];
  }

  get 当前标题() {
    const 标题 = 放映视频[this.索引]?.标题 ?? `幻灯片 ${this.索引 - 放映视频.length + 1}`;
    return `0${this.索引 + 1} / 0${this.总数} · ${标题}`;
  }

  开始() { this.运行中 = true; this.选择(0); }
  停止() { this.运行中 = false; this.视频.pause(); }

  选择(索引) {
    this.视频.pause();
    this.索引 = 索引;
    this.切换时间 = performance.now();
    if (this.当前是视频) {
      const 来源 = 文件("projection/" + 放映视频[索引].文件名);
      if (this.视频.src !== 来源) {
        this.视频.src = 来源;
        this.视频.load();
        this.视频纹理?.dispose();
        this.视频纹理 = new THREE.VideoTexture(this.视频);
        this.视频纹理.colorSpace = THREE.SRGBColorSpace;
      } else this.视频.currentTime = 0;
    }
    this.切换通知(this.当前是视频);
  }

  切换(步长) {
    if (!this.运行中) return;
    this.选择((this.索引 + 步长 + this.总数) % this.总数);
  }

  更新(时间) {
    if (this.运行中 && !this.当前是视频 && 时间 - this.切换时间 >= 5000) this.切换(1);
  }
}
