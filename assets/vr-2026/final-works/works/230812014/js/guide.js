import { XRCore, 成就表 } from "./xr-core.js";

export function 绑定导览(交互) {
  const 面板 = document.querySelector("#guide-panel");
  const 回答 = document.querySelector("#guide-answer");
  const 模式 = document.querySelector("#guide-mode");
  const 状态 = document.querySelector("#guide-status");
  const 提交 = document.querySelector("#guide-submit");
  const 输入 = document.querySelector("#guide-question");
  const 列表 = document.querySelector("#goal-list");
  document.querySelector("#guide-open").addEventListener("click", () => {
    面板.hidden = !面板.hidden;
    if (!面板.hidden) 输入.focus();
  });
  document.querySelector("#guide-close").addEventListener("click", () => { 面板.hidden = true; });
  document.querySelector("#export-experience").addEventListener("click", () => {
    XRCore.exportJSON();
    交互.显示提示("体验数据 JSON 已生成");
  });

  const 刷新成就 = () => {
    const 数据 = XRCore.snapshot();
    document.querySelector("#goal-count").textContent = 数据.progress.completed + " / " + 数据.progress.total;
    列表.replaceChildren(...Object.entries(成就表).map(([id, title]) => {
      const 项目 = document.createElement("li");
      项目.textContent = (数据.goals[id] ? "✓ " : "○ ") + title;
      return 项目;
    }));
  };
  window.addEventListener("vocaltide-progress", 刷新成就);
  刷新成就();

  document.querySelector("#guide-form").addEventListener("submit", async (事件) => {
    事件.preventDefault();
    const 问题 = 输入.value.trim();
    if (!问题 || 提交.disabled) return;
    const 上下文 = {
      ...交互.状态, 已坐下: Boolean(交互.已坐下),
      放映中: 交互.放映.运行中,
      唱片播放中: !交互.音频.唱片.paused,
      磁带播放中: !交互.音频.磁带.paused
    };
    提交.disabled = true;
    回答.textContent = "正在整理你的体验建议…";
    let 来源 = "offline";
    try {
      if (模式.value === "offline") throw new Error("offline-demo");
      const response = await fetch("/api/guide", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: 问题, context: 上下文 }),
        signal: AbortSignal.timeout(7000)
      });
      if (!response.ok) throw new Error("unavailable");
      const data = await response.json();
      if (typeof data.reply !== "string" || !data.reply.trim()) throw new Error("empty-answer");
      回答.textContent = data.reply;
      来源 = "online";
      状态.textContent = "在线导览";
    } catch {
      回答.textContent = 本地回答(问题, 上下文);
      状态.textContent = 模式.value === "offline" ? "离线导览演示" : "在线不可用，已切换本地导览";
    } finally {
      提交.disabled = false;
    }
    XRCore.track("guide", { question: 问题, mode: 来源 });
    XRCore.goal("guided", { mode: 来源 });
  });
}

export function 本地回答(问题, 状态) {
  const 文本 = 问题.toLowerCase();
  if (/耳机|headphone/.test(文本)) {
    return 状态.专属音频
      ? "你已经戴上耳机。唱片、磁带和投影声音正在走近耳立体声线路。点击上方「摘下耳机」可恢复房间外放。"
      : "耳机在磁带机右前方。点击佩戴后，正在播放的设备会切换成近耳立体声，你仍可继续切歌和控制放映。";
  }
  if (/声音|音量|静音|背景|听不见|sound|volume/.test(文本)) {
    const 发声 = 状态.唱片播放中 || 状态.磁带播放中 || 状态.放映中;
    return (发声 ? "现在有设备开启。其他设备发声时背景音乐会暂停。" : "目前没有播放设备。首次点击页面可允许背景音乐启动。")
      + "打开右侧「音量」分别调节四路声音，并检查静音按钮。投影切到静态图片时没有视频声音。";
  }
  if (/投影|视频|电影|project|video/.test(文本)) {
    if (!状态.胶片已放置) return "投影仪还没装入胶片盒。先拿起左侧圆形胶片盒，再点击投影仪放入，之后点击机身开启。";
    return (状态.放映中 ? "投影已经开启。" : "胶片盒已装好，点击投影仪机身即可开启。")
      + "左右键切换三段视频和六张图片。走到幕布正面时机器会侧移，离开后归位。";
  }
  if (/磁带|录音机|cassette|tape/.test(文本)) {
    return 状态.磁带已放置
      ? "磁带已经装好。点击录音机播放或暂停，用介绍面板的左右键切换日语教室和 Overdose。两段都经过磁带音效处理。"
      : "磁带在桌面前部。点击拿起，再点击录音机装入。装好以后，点击录音机机身开始播放。";
  }
  if (/唱片|切歌|record|vinyl/.test(文本)) {
    return 状态.唱片已放置
      ? "唱片已装好。点击唱片机机身播放或暂停，正面左右键可切换四首曲目。"
      : "先点击桌面的黑胶唱片拿起，再点击左侧唱片机装入。装好后点击机身播放，用正面左右键切歌。";
  }
  if (/椅子|坐|起身|chair|sit/.test(文本)) {
    return 状态.已坐下
      ? "你现在处于坐姿，可拖动鼠标看向四周。点击上方「起身」恢复坐下前的位置和朝向。"
      : "扶手椅在投影仪右侧。走近点击椅子，再点「坐下」，视角会降低并看向幕布。";
  }
  if (/灯|暗|light/.test(文本)) {
    return "台灯位于两台播放设备之间，点击台灯切换。上方「左墙灯」「右墙灯」分别控制展陈照明。";
  }
  if (/成就|导出|数据|goal|json/.test(文本)) {
    return "展开本面板的「体验成就」可查看进度。实际装入介质、播放、戴耳机和坐下都会记录。点击「导出体验 JSON」下载本次记录，刷新后也可继续已有进度。";
  }
  const 下一步 = !状态.唱片已放置 ? "先把黑胶唱片放到唱片机上"
    : !状态.磁带已放置 ? "试着把磁带装进录音机" : !状态.胶片已放置 ? "去给投影仪装入胶片盒"
    : !状态.专属音频 ? "点击磁带机右前方的耳机，体验近耳收听" : "去扶手椅上坐下观看投影";
  return "根据当前进度，建议你" + 下一步 + "。你可以问我怎样播放唱片、使用投影、调音量或坐下。";
}
