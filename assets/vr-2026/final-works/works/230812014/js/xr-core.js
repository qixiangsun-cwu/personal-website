// 本地课程适配层。若页面预先载入教师 SDK，成就同时转交给该 SDK。
export const 成就表 = Object.freeze({
  entered: "进入 VocalTide",
  record_loaded: "装入黑胶唱片",
  vinyl_played: "播放一首唱片",
  tape_played: "收听磁带",
  projection_played: "开启影像放映",
  headphones: "体验耳机收听",
  seated: "坐下观看",
  guided: "向智能导览提问"
});

const 存储键 = "vocaltide.experience.v1";
const 教师SDK = globalThis.XRCore;
let 存储可用 = true;
let 记录;
try {
  const 上次 = JSON.parse(localStorage.getItem(存储键));
  if (上次?.schemaVersion === 1 && Array.isArray(上次.events) && 上次.goals && typeof 上次.goals === "object"
      && typeof 上次.sessionId === "string" && Number.isFinite(上次.activeSeconds)) {
    记录 = 上次;
  }
} catch { 存储可用 = false; }
记录 ??= {
  schemaVersion: 1, project: "VocalTide", sessionId: crypto.randomUUID(),
  startedAt: new Date().toISOString(), activeSeconds: 0, events: [], goals: {}, droppedEvents: 0
};
let 前次时间 = performance.now();
let 前次可见 = !document.hidden;

function 累计时长() {
  const 现在 = performance.now();
  if (前次可见) 记录.activeSeconds += (现在 - 前次时间) / 1000;
  前次时间 = 现在;
  前次可见 = !document.hidden;
}

function 保存() {
  累计时长();
  try { localStorage.setItem(存储键, JSON.stringify(记录)); }
  catch { 存储可用 = false; }
}

export const XRCore = {
  track(type, detail = {}) {
    const event = { type, at: new Date().toISOString(), detail };
    记录.events.push(event);
    if (记录.events.length > 3000) {
      记录.events.shift();
      记录.droppedEvents++;
    }
    保存();
    window.dispatchEvent(new CustomEvent("vocaltide-progress"));
  },
  goal(id, detail = {}) {
    if (!Object.hasOwn(成就表, id) || Object.hasOwn(记录.goals, id)) return false;
    记录.goals[id] = { title: 成就表[id], unlockedAt: new Date().toISOString() };
    this.track("goal", { id, ...detail });
    try { 教师SDK?.goal?.(id, detail); }
    catch { this.track("sdk_error", { operation: "goal", id }); }
    return true;
  },
  snapshot() {
    保存();
    const copy = JSON.parse(JSON.stringify(记录));
    copy.exportedAt = new Date().toISOString();
    copy.activeSeconds = Math.round(copy.activeSeconds);
    copy.storage = 存储可用 ? "localStorage" : "memory";
    copy.goalAdapter = 教师SDK?.goal ? "teacher-sdk-and-local" : "local-adapter";
    copy.progress = { completed: Object.keys(copy.goals).filter(id => Object.hasOwn(成就表, id)).length, total: Object.keys(成就表).length };
    return copy;
  },
  exportJSON() {
    this.track("export");
    const data = this.snapshot();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "VocalTide-experience-" + data.sessionId + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return data;
  }
};
globalThis.XRCore ??= XRCore;
document.addEventListener("visibilitychange", 保存);
window.addEventListener("pagehide", 保存);
setInterval(保存, 15000);
