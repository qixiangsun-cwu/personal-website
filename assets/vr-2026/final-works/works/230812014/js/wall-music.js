// 每张墙面唱片使用固定种子，离线生成同一段原创音乐。
export function 生成唱片音频(唱片编号, 乐段 = 0) {
  let 种子 = (唱片编号 + 1) * 7919 + 乐段 * 104729;
  const 随机 = () => {
    种子 = (Math.imul(种子, 1664525) + 1013904223) >>> 0;
    return 种子 / 4294967296;
  };
  const 采样率 = 22050;
  const 速度 = 82 + 唱片编号 * 3;
  const 拍长 = 60 / 速度;
  const 时长 = 拍长 * 24;
  const 帧数 = Math.floor(时长 * 采样率);
  const 基音 = 48 + 唱片编号 % 7;
  const 音阶 = [0, 3, 5, 7, 10, 12, 15];
  const 旋律 = Array.from({ length: 48 }, () => 基音 + 12 + 音阶[Math.floor(随机() * 音阶.length)]);
  const 和弦 = [0, 5, 3, 7];
  const 音高 = (音符) => 440 * 2 ** ((音符 - 69) / 12);
  const 缓冲 = new ArrayBuffer(44 + 帧数 * 4);
  const 数据 = new DataView(缓冲);
  const 写字 = (位置, 文字) => [...文字].forEach((字符, i) => 数据.setUint8(位置 + i, 字符.charCodeAt(0)));
  写字(0, "RIFF");
  数据.setUint32(4, 36 + 帧数 * 4, true);
  写字(8, "WAVE");
  写字(12, "fmt ");
  数据.setUint32(16, 16, true);
  数据.setUint16(20, 1, true);
  数据.setUint16(22, 2, true);
  数据.setUint32(24, 采样率, true);
  数据.setUint32(28, 采样率 * 4, true);
  数据.setUint16(32, 4, true);
  数据.setUint16(34, 16, true);
  写字(36, "data");
  数据.setUint32(40, 帧数 * 4, true);
  for (let i = 0; i < 帧数; i++) {
    const t = i / 采样率;
    const 拍 = t / 拍长;
    const 半拍 = 拍 * 2;
    const 音符时间 = (半拍 % 1) * 拍长 / 2;
    const 音符频率 = 音高(旋律[Math.floor(半拍) % 旋律.length]);
    const 包络 = Math.min(1, 音符时间 / .015) * Math.exp(-音符时间 * 9);
    const 根音 = 基音 + 和弦[Math.floor(拍 / 6) % 和弦.length];
    const 低音 = Math.sin(2 * Math.PI * 音高(根音 - 12) * t) * .12 * Math.exp(-(拍 % 1) * 4);
    const 拍内时间 = (拍 % 1) * 拍长;
    const 底鼓 = Math.sin(2 * Math.PI * (50 * 拍内时间 + 7 * (1 - Math.exp(-30 * 拍内时间)))) * .13 * Math.exp(-拍内时间 * 21);
    const 敲击 = (随机() - .5) * .025 * Math.exp(-(半拍 % 1) * 35);
    const 淡入出 = Math.min(1, t / .06, (时长 - t) / .18);
    for (let 声道 = 0; 声道 < 2; 声道++) {
      const 相位 = 2 * Math.PI * 音符频率 * (t + 声道 * .00017);
      const 主旋律 = (Math.sin(相位) + .26 * Math.sin(2 * 相位)) * 包络 * .17;
      const 氛围 = Math.sin(2 * Math.PI * 音高(根音 + 7) * (t + 声道 * .0004)) * .035;
      const 样本 = Math.max(-.85, Math.min(.85, (主旋律 + 低音 + 底鼓 + 敲击 + 氛围) * 淡入出));
      数据.setInt16(44 + i * 4 + 声道 * 2, Math.round(样本 * 32767), true);
    }
  }
  return new Blob([缓冲], { type: "audio/wav" });
}
