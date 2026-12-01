/**
 * state.js — 全局唯一状态对象
 * 验收要求：状态集中在一个对象里，能在控制台用 window.MN.S 查到。
 *
 * 用法（浏览器控制台）：
 *   MN.S                 // 实时对象（Set/Map 活引用）
 *   MN.S.dump()          // 可读快照，可直接 JSON.stringify
 *   MN.S.progress        // { evidence: 4/6, puzzle: 12/19, act: 1 }
 */
import { EVIDENCE, PUZZLE_ORDER, ACTS } from './config.js?v=20261116h';

export const S = {
  version: '1.0.0',
  title: '夜叩门 · 旧宅回魂',

  /* ---- 进度 ---- */
  startedAt: 0,          // performance.now() 毫秒
  elapsed: 0,            // 秒
  scene: null,           // '01'..'08'
  sceneName: '',
  act: 1,
  actLabel: ACTS[1].label,
  visits: [],            // 到访顺序

  /* ---- 收集 ---- */
  evidence: new Set(),   // 证物 id
  puzzles: new Set(),    // 机关 id
  flags: new Map(),      // 任意剧情标记
  ending: null,          // 'zhaoxue' | 'fengyin' | 'huihun' | 'passer'
  finished: false,

  /* ---- 运行信息 ---- */
  mode: 'pc',            // 'pc' | 'vr'
  perf: { fps: 0, calls: 0, tris: 0, eye: 1.62, frameMs: 0 },

  get progress() {
    return {
      evidence: `${[...EVIDENCE].filter((e) => this.evidence.has(e.id)).length}/${EVIDENCE.length}`,
      puzzle: `${this.puzzles.size}/${PUZZLE_ORDER.length}`,
      act: this.act,
      actLabel: this.actLabel,
      scene: this.scene,
      ending: this.ending
    };
  },

  get timeText() {
    const s = Math.floor(this.elapsed);
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  },

  dump() {
    return {
      版本: this.version,
      用时: this.timeText,
      用时秒: Math.round(this.elapsed * 10) / 10,
      当前场景: this.scene,
      场景名: this.sceneName,
      幕: this.actLabel,
      模式: this.mode,
      证物: [...this.evidence],
      机关已完成: [...this.puzzles],
      机关进度: this.progress.puzzle,
      标记: Object.fromEntries(this.flags),
      结局: this.ending,
      已通关: this.finished,
      到访: [...this.visits],
      性能: { ...this.perf }
    };
  },

  toJSON() { return this.dump(); },

  reset() {
    this.startedAt = performance.now();
    this.elapsed = 0;
    this.scene = null;
    this.sceneName = '';
    this.act = 1;
    this.actLabel = ACTS[1].label;
    this.visits.length = 0;
    this.evidence.clear();
    this.puzzles.clear();
    this.flags.clear();
    this.ending = null;
    this.endingTitle = null;
    this.finished = false;
  }
};

/* 验收要求的那一行：window.MN.S */
if (typeof window !== 'undefined') {
  window.MN = window.MN || {};
  window.MN.S = S;
  window.MN.进度 = () => S.dump();
  // 兼容 vr-mansion 旧调试入口：window.__mansion.s
  window.__mansion = Object.assign(window.__mansion || {}, {
    s: S,
    dump: () => S.dump()
  });
}
