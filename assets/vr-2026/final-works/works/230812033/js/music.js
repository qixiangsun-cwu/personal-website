/* =====================================================================
   Dream Room · 吉他音乐切换（Music）
   ---------------------------------------------------------------------
   交互（对应设计文档第 10 条「音乐切换」，按用户要求改为真实音乐）：
     · 点击吉他（或 VR 射线扳机）→ 切换背景音乐
     · 循环：关 → 轻快午后 → 俏皮墙纸 → 小鸭圆舞曲 → 关 …
     · 播放本地 mp3 文件（assets/music/），运行时零 CDN、拔网线可跑
       （硬门槛 4：文件已随项目本地化）
   曲目来源（Kevin MacLeod · incompetech.com，CC BY 3.0 授权，
   可免费商用，课程作业使用合规；论文参考文献里建议注明作者）：
     · carefree.mp3        "Carefree"        —— 轻快午后
     · wallpaper.mp3       "Wallpaper"       —— 俏皮墙纸
     · fluffing-a-duck.mp3 "Fluffing a Duck" —— 小鸭圆舞曲
   实现要点：
     · 单个 <audio> 元素复用，切歌 = 换 src + play（一次手势内合法）
     · loop = true 循环播放；volume 恒定 0.55（背景乐不抢环境音）
     · play() 的 Promise 被 Autoplay 策略拒绝时 toast 提示再点一次
     · visibilitychange 暂停/恢复，切走标签页不出声
   ===================================================================== */

const TRACKS = [
  { name: '轻快午后', src: 'assets/music/carefree.mp3' },
  { name: '俏皮墙纸', src: 'assets/music/wallpaper.mp3' },
  { name: '小鸭圆舞曲', src: 'assets/music/fluffing-a-duck.mp3' },
];

const OFF = -1;                    // 关闭状态
const VOLUME = 0.55;

export function createMusic({ S, toast } = {}) {
  const audio = new Audio();
  audio.loop = true;
  audio.volume = VOLUME;
  audio.preload = 'none';

  let current = OFF;               // 当前曲目索引
  let retried = false;             // 当前这首歌是否已重试过一次

  function stop() {
    audio.pause();
    current = OFF;
    syncState();
  }

  function start(i) {
    current = i;
    const t = TRACKS[i];
    const wasSrc = audio.src;
    const abs = new URL(t.src, location.href).href;
    if (wasSrc !== abs) {
      audio.src = abs;
      audio.load();
    }
    audio.currentTime = 0;
    retried = false;               // 每首歌给一次重试机会
    const p = audio.play();
    if (p && p.catch) {
      p.catch(() => {
        /* Autoplay 策略拒绝：这次点击不是"合法手势"（极少见，
           桌面点击 / VR 扳机一般都算），提示用户再点一次 */
        current = OFF;
        syncState();
        toast && toast('浏览器拦了下音乐，再点一次吉他试试');
      });
    }
    syncState();
  }

  /* ---------- 对外：切下一首 ---------- */
  function next() {
    const n = current + 1;
    if (n >= TRACKS.length) stop();
    else start(n);
    toast && toast(label());
    return current;
  }

  function label() {
    return current === OFF ? '弹一首曲子吧' : `切歌 · 正在放「${TRACKS[current].name}」`;
  }

  function syncState() {
    if (S && S.music) {
      S.music.playing = current !== OFF;
      S.music.track = current === OFF ? '无' : TRACKS[current].name;
    }
  }

  /* 加载/播放错误：只处理"当前这首歌"的错误（换 src 时旧源的报错
     是陈旧事件，忽略）；真失败先静默重试一次，再不行才回关闭态 */
  audio.addEventListener('error', () => {
    if (current === OFF) return;
    const t = TRACKS[current];
    const cur = audio.currentSrc || '';
    if (!cur.endsWith(t.src.split('/').pop())) return;   // 陈旧事件
    if (!retried) {
      retried = true;
      audio.load();
      const p = audio.play();
      if (p && p.catch) p.catch(() => {});
      return;
    }
    current = OFF;
    syncState();
    toast && toast('音乐文件加载失败');
  });

  /* 休眠/切走时暂停，回来接着放 */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (current !== OFF && !audio.paused) audio.pause();
    } else if (current !== OFF && audio.paused) {
      const p = audio.play();
      if (p && p.catch) p.catch(() => {});
    }
  });

  return {
    next, stop, label,
    get trackName() { return current === OFF ? null : TRACKS[current].name; },
    get isPlaying() { return current !== OFF; },
  };
}
