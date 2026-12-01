/**
 * xr-panel.js — XR 工程面板（PC）
 * 统计：FPS / 帧时间 / DrawCall / 三角面 / 移动范式 / 隧道 / 眼高 / 姿态 / 时长 / 移动距离 / 交互次数
 * 设置：移动范式、转向范式、隧道视野强度、坐姿站立、惯用手、注视停留点击、重置视角、导出 JSON
 * 只读写现有系统（perf / rig / interactions / S），不改动既有 HUD 布局。
 */

const STORE_KEY = 'mn.xr.settings';
const FRAME_BUDGET = 13.9;   // 72Hz 单帧预算（ms）
const SAMPLE = 0.25;

const LOCOMOTIONS = ['teleport', 'smooth'];
const TURNINGS = ['snap', 'smooth'];
const VIGNETTES = [0, 0.3, 0.5, 0.75];
const POSTURES = ['standing', 'sitting'];
const HANDS = ['right', 'left'];

function mmss(s) {
  const v = Math.max(0, Math.floor(s || 0));
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
}

function trisText(n) {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

export class XrPanel {
  constructor({ rig, ix, perf, hud, S }) {
    this.rig = rig;
    this.ix = ix;
    this.perf = perf;
    this.hud = hud;
    this.S = S;

    this.open = false;
    this.locomotion = 'teleport';
    this.turning = 'snap';
    this.vignette = 0.5;
    this.posture = 'standing';
    this.hand = 'right';
    this.dwell = true;

    this.el = {
      trigger: document.getElementById('btnXrPanel'),
      panel: document.getElementById('xrPanel'),
      close: document.getElementById('xrPanelClose'),
      s1: document.getElementById('xrStat1'),
      s2: document.getElementById('xrStat2'),
      s3: document.getElementById('xrStat3'),
      s4: document.getElementById('xrStat4'),
      s5: document.getElementById('xrStat5'),
      s6: document.getElementById('xrStat6'),
      loc: document.getElementById('xrLocomotion'),
      turn: document.getElementById('xrTurning'),
      vig: document.getElementById('xrVignette'),
      posture: document.getElementById('xrPosture'),
      hand: document.getElementById('xrHand'),
      dwell: document.getElementById('xrDwell'),
      reset: document.getElementById('xrReset'),
      exp: document.getElementById('xrExport')
    };

    this._acc = SAMPLE;
    this._restore();
    this._apply();
    this._labels();
    this._bind();
    this.refresh();
  }

  /* ---------- 设置持久化 ---------- */

  _restore() {
    let data = null;
    try { data = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { data = null; }
    if (!data) return;
    if (LOCOMOTIONS.includes(data.locomotion)) this.locomotion = data.locomotion;
    if (TURNINGS.includes(data.turning)) this.turning = data.turning;
    if (VIGNETTES.includes(data.vignette)) this.vignette = data.vignette;
    if (POSTURES.includes(data.posture)) this.posture = data.posture;
    if (HANDS.includes(data.hand)) this.hand = data.hand;
    if (typeof data.dwell === 'boolean') this.dwell = data.dwell;
  }

  _save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        locomotion: this.locomotion,
        turning: this.turning,
        vignette: this.vignette,
        posture: this.posture,
        hand: this.hand,
        dwell: this.dwell
      }));
    } catch (e) { /* 隐私模式 / 存储已满：忽略即可 */ }
  }

  /** 把面板设置写进移动系统与交互系统。 */
  _apply() {
    if (this.rig.settings) {
      this.rig.settings.locomotion = this.locomotion;
      this.rig.settings.turning = this.turning;
      this.rig.settings.vignette = this.vignette;
      this.rig.settings.hand = this.hand;
    }
    this.rig.setPosture(this.posture);
    this.ix.dwellEnabled = this.dwell;
    this._labels();
  }

  /* ---------- 交互 ---------- */

  _bind() {
    this.el.trigger.addEventListener('click', () => this.toggle());
    this.el.close.addEventListener('click', () => this.toggle(false));

    this.el.loc.addEventListener('click', () => {
      this.locomotion = LOCOMOTIONS[(LOCOMOTIONS.indexOf(this.locomotion) + 1) % LOCOMOTIONS.length];
      this._apply(); this._save(); this.refresh();
    });
    this.el.turn.addEventListener('click', () => {
      this.turning = TURNINGS[(TURNINGS.indexOf(this.turning) + 1) % TURNINGS.length];
      this._apply(); this._save(); this.refresh();
    });
    this.el.vig.addEventListener('click', () => {
      this.vignette = VIGNETTES[(VIGNETTES.indexOf(this.vignette) + 1) % VIGNETTES.length];
      this._apply(); this._save(); this.refresh();
    });
    this.el.posture.addEventListener('click', () => {
      this.posture = POSTURES[(POSTURES.indexOf(this.posture) + 1) % POSTURES.length];
      this._apply(); this._save(); this.refresh();
    });
    this.el.hand.addEventListener('click', () => {
      this.hand = HANDS[(HANDS.indexOf(this.hand) + 1) % HANDS.length];
      this._apply(); this._save(); this.refresh();
    });
    this.el.dwell.addEventListener('click', () => {
      this.dwell = !this.dwell;
      this._apply(); this._save(); this.refresh();
    });
    this.el.reset.addEventListener('click', () => {
      this.rig.resetView();
      this.hud.toast('视角已重置 · 回到本场景入口');
    });
    this.el.exp.addEventListener('click', () => this.exportJson());
  }

  toggle(force) {
    this.open = typeof force === 'boolean' ? force : !this.open;
    this.el.panel.classList.toggle('hidden', !this.open);
    this.el.trigger.classList.toggle('on', this.open);
    this.el.trigger.textContent = this.open ? '收起工程面板' : '工程面板';
    if (this.open) this.refresh();
  }

  /* ---------- 文案 ---------- */

  _labels() {
    this.el.loc.textContent = `移动范式：${this.locomotion === 'smooth' ? '平滑' : '瞬移'}`;
    this.el.turn.textContent = `转向范式：${this.turning === 'smooth' ? '平滑' : 'Snap 45°'}`;
    this.el.vig.textContent = `隧道视野强度：${this.vignette ? `${Math.round(this.vignette * 100)}%` : '关'}`;
    this.el.posture.textContent = `姿态：${this.posture === 'sitting' ? '坐姿' : '站立'}`;
    this.el.hand.textContent = `惯用手：${this.hand === 'left' ? '左手' : '右手'}`;
    this.el.dwell.textContent = `注视停留点击：${this.dwell ? '开' : '关'}`;
  }

  refresh() {
    const p = this.perf || {};
    const rig = this.rig;
    const scene = this.S && this.S.scene ? this.S.scene : '--';
    const eye = Number.isFinite(p.eye) ? p.eye : 1.62;
    const frameMs = Number.isFinite(p.frameMs) ? p.frameMs.toFixed(1) : '--';

    this.el.s1.textContent = `FPS ${p.fps || 0} · 帧 ${frameMs}ms（预算 ${FRAME_BUDGET}）`;
    this.el.s2.textContent = `DrawCalls ${p.calls || 0} · 三角 ${trisText(p.tris || 0)} · 场景 ${scene}`;
    this.el.s3.textContent = `移动/转向：${this.locomotion === 'smooth' ? '平滑' : '瞬移（闪）'} / ${this.turning === 'smooth' ? '平滑' : 'Snap 45°'}`;
    this.el.s4.textContent = `隧道 ${this.vignette ? `${Math.round(this.vignette * 100)}%` : '0%'} · 眼高 ${eye.toFixed(2)}m`;
    this.el.s5.textContent = `姿态：${this.posture === 'sitting' ? '坐姿' : '站立'} · 惯用手：${this.hand === 'left' ? '左' : '右'} · 注视点击：${this.dwell ? '开' : '关'}`;
    this.el.s6.textContent = `时长 ${mmss(p.elapsed)} · 移动 ${(rig.distance || 0).toFixed(1)}m · 交互 ${this.ix.count || 0}`;
  }

  update(dt) {
    if (!this.open) return;
    this._acc += dt;
    if (this._acc < SAMPLE) return;
    this._acc = 0;
    this.refresh();
  }

  /* ---------- 导出 ---------- */

  exportJson() {
    const p = this.perf || {};
    const S = this.S || {};
    const data = {
      导出时间: new Date().toLocaleString('zh-CN'),
      模式: S.mode || 'pc',
      场景: S.scene || null,
      场景名: S.sceneName || '',
      幕: S.actLabel || '',
      时长秒: Math.round((p.elapsed || 0) * 10) / 10,
      性能: {
        fps: p.fps || 0,
        帧时间毫秒: Number.isFinite(p.frameMs) ? p.frameMs : 0,
        帧预算毫秒: FRAME_BUDGET,
        drawCalls: p.calls || 0,
        三角面: p.tris || 0,
        眼高米: Number.isFinite(p.eye) ? Math.round(p.eye * 100) / 100 : null
      },
      移动距离米: Math.round((this.rig.distance || 0) * 10) / 10,
      交互次数: this.ix.count || 0,
      设置: {
        移动范式: this.locomotion,
        转向范式: this.turning,
        隧道视野强度: this.vignette,
        姿态: this.posture,
        惯用手: this.hand,
        注视停留点击: this.dwell
      },
      进度: typeof S.dump === 'function' ? S.dump() : null
    };

    const name = `xr-session-${data.场景 || 'na'}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '')}.json`;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    this.hud.toast('已导出体验数据 JSON');
  }
}
