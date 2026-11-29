import * as THREE from 'three';
import { CanvasPanel, TextLabel, FONT_STACK, paintBackdrop } from './textures.js';

const ACCENT = '#4fd0ff';
const GOLD = '#ffc070';
const DONE = '#63e6a8';

const STAGE_NAMES = [
  '阶段一 · 进入仓库',
  '阶段二 · 收集与识别',
  '阶段三 · 修复核心',
  '阶段四 · 激活引擎'
];

const TASK_DEFS = [
  { key: 'confirm', text: '射线选择：确认扫描工作台' },
  { key: 'scan', text: '单手抓取 + 扫描探测：识别零件' },
  { key: 'clean', text: '投掷：把废弃件扔进回收桶（≥2）' },
  { key: 'button', text: '按压按钮：解锁引擎插槽' },
  { key: 'install', text: '插入插槽：安装 3 个核心零件' },
  { key: 'carry', text: '双手旋转：把核心指针对准基座缺口' },
  { key: 'power', text: '拉动开关：向下拉到底接通电源' },
  { key: 'auth', text: '刷卡插入：完成启动授权' },
  { key: 'activate', text: '触发环境反馈：见证引擎激活' }
];

function checkbox(ctx, x, y, size, done, active) {
  ctx.save();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = done ? DONE : active ? GOLD : '#43627c';
  ctx.strokeRect(x, y, size, size);
  if (done) {
    ctx.strokeStyle = DONE;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x + size * 0.22, y + size * 0.54);
    ctx.lineTo(x + size * 0.44, y + size * 0.76);
    ctx.lineTo(x + size * 0.8, y + size * 0.26);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * 全部 UI 都用 canvas 贴图做成 3D 面板 / 精灵，挂在相机上，
 * 因此进入沉浸式 VR 后依然完整可见（不是 DOM 覆盖层）。
 */
export class Hud {
  constructor(camera) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.root.position.set(0, 0, 0);
    camera.add(this.root);

    // 常驻任务面板：挂在视野左下方
    this.panel = new CanvasPanel(1120, 800, 0.56, 0.4);
    this.panel.mesh.position.set(-0.3, -0.1, -0.92);
    this.panel.mesh.rotation.set(0.1, 0.24, 0);
    this.root.add(this.panel.mesh);

    // 提示条（临时消息）
    this.toast = new CanvasPanel(1024, 150, 0.62, 0.091);
    this.toast.mesh.position.set(0, 0.21, -0.95);
    this.toast.mesh.visible = false;
    this.root.add(this.toast.mesh);
    this.toastTimer = 0;

    // 结算面板
    this.summary = new CanvasPanel(1200, 880, 1.16, 0.85);
    this.summary.mesh.position.set(0, -0.05, -1.35);
    this.summary.mesh.visible = false;
    this.root.add(this.summary.mesh);

    // 世界空间中的物体标签
    this.labels = new Map();
    this.pulse = 0;

    this.state = { stage: 0, tasks: {}, install: { done: 0, total: 3 } };

    // Tab 隐藏 / 显示常驻任务面板
    this.panelVisible = true;
    window.addEventListener('keydown', e => {
      if (e.key !== 'Tab' || e.repeat) return;
      e.preventDefault();
      this.panelVisible = !this.panelVisible;
      this.panel.mesh.visible = this.panelVisible;
      this.showToast(this.panelVisible ? '任务面板已显示' : '任务面板已隐藏 · 再按 Tab 恢复', 1.6);
    });
  }

  /** 某个交互完成时打勾 */
  markTask(key) {
    this.state.tasks[key] = true;
  }

  /** 装配进度（安装 3 个核心零件） */
  setInstall(done, total) {
    this.state.install.done = done;
    this.state.install.total = total;
    this.refresh();
  }

  isDone(key) { return !!this.state.tasks[key]; }

  setStage(stage) {
    this.state.stage = stage;
  }

  /** 每帧刷新常驻面板（内容变化才真的重绘贴图） */
  refresh() {
    const stage = this.state.stage;
    const tasks = this.state.tasks;
    const key = stage + '|' + TASK_DEFS.map(t => (tasks[t.key] ? 1 : 0)).join('') +
      '|' + this.state.install.done + '/' + this.state.install.total;
    this.panel.paintIfChanged(key, (ctx, w, h) => {
      paintBackdrop(ctx, w, h, { accent: ACCENT });

      ctx.font = `700 52px ${FONT_STACK}`;
      ctx.fillStyle = GOLD;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(STAGE_NAMES[Math.min(stage, 3)], 40, 68);

      ctx.font = `400 30px ${FONT_STACK}`;
      ctx.fillStyle = '#7ba7c9';
      ctx.fillText('修复流程清单', w - 250, 70);

      let y = 130;
      const rowH = 69;
      TASK_DEFS.forEach(t => {
        const done = !!tasks[t.key];
        const active = !done && this._isCurrent(t.key);
        checkbox(ctx, 42, y + 6, 38, done, active);
        const label = t.key === 'install'
          ? `${t.text}（${this.state.install.done}/${this.state.install.total}）`
          : t.text;
        ctx.font = `${done ? 400 : 600} 40px ${FONT_STACK}`;
        ctx.fillStyle = done ? '#6d90ab' : active ? '#ffe0b0' : '#d6ecff';
        ctx.textAlign = 'left';
        ctx.fillText(label, 100, y + 26);
        if (active) {
          ctx.fillStyle = GOLD;
          ctx.beginPath();
          ctx.moveTo(w - 46, y + 4);
          ctx.lineTo(w - 24, y + 26);
          ctx.lineTo(w - 46, y + 48);
          ctx.closePath();
          ctx.fill();
        }
        y += rowH;
      });
    });
  }

  /** 当前正在进行的任务（第一条未完成） */
  _isCurrent(key) {
    for (const t of TASK_DEFS) {
      if (!this.state.tasks[t.key]) return t.key === key;
    }
    return false;
  }

  showToast(text, seconds = 2.8, accent = ACCENT) {
    this.toast.paint((ctx, w, h) => {
      ctx.fillStyle = 'rgba(6, 18, 30, 0.88)';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, 10, h);
      ctx.font = `600 58px ${FONT_STACK}`;
      ctx.fillStyle = '#eaf7ff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2 + 8, h / 2 + 2, w - 60);
    });
    this.toast.mesh.visible = true;
    this.toastTimer = seconds;
  }

  /** 在物体上方显示标签（标签挂到物体自身，跟着物体走） */
  setLabel(obj, text, accent = ACCENT, offsetY = 0.16) {
    let label = this.labels.get(obj);
    if (!label) {
      label = new TextLabel(0.05);
      this.labels.set(obj, label);
      obj.add(label.sprite);
    }
    label.set(text, accent);
    label.sprite.position.set(0, offsetY, 0);
    label.show();
    return label;
  }

  hideLabel(obj) {
    const l = this.labels.get(obj);
    if (l) l.hide();
  }

  /** 结算面板：丰富的数据反馈 */
  showSummary(stats) {
    this.summary.paint((ctx, w, h) => {
      paintBackdrop(ctx, w, h, { accent: GOLD, lineWidth: 5, radius: 24 });

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 76px ${FONT_STACK}`;
      ctx.fillStyle = GOLD;
      ctx.fillText('引 擎 核 心 已 恢 复', w / 2, 92);

      ctx.font = `400 36px ${FONT_STACK}`;
      ctx.fillStyle = '#9dc0dc';
      ctx.fillText('INTERSTELLAR ENGINE CORE · RESTORATION COMPLETE', w / 2, 156);

      ctx.strokeStyle = 'rgba(255, 192, 112, 0.4)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(60, 196);
      ctx.lineTo(w - 60, 196);
      ctx.stroke();

      // 左侧：十种交互
      ctx.textAlign = 'left';
      ctx.font = `600 40px ${FONT_STACK}`;
      ctx.fillStyle = ACCENT;
      ctx.fillText('十种交互完成情况', 70, 246);

      const rows = [
        '射线选择 · 确认工作台目标',
        '单手抓取 · 拿起零件与芯片',
        '投掷 · 清理废弃金属',
        '扫描探测 · 识别零件状态',
        '按压按钮 · 解锁引擎插槽',
        '插入插槽 · 安装 3 个核心零件',
        '双手旋转 · 对准基座缺口',
        '拉动开关 · 接通能量平台电源',
        '刷卡插入 · 完成启动授权',
        '触发环境反馈 · 引擎激活'
      ];
      let y = 312;
      rows.forEach(r => {
        ctx.fillStyle = DONE;
        ctx.font = `700 34px ${FONT_STACK}`;
        ctx.fillText('✓', 74, y);
        ctx.fillStyle = '#dceeff';
        ctx.font = `400 34px ${FONT_STACK}`;
        ctx.fillText(r, 122, y);
        y += 47;
      });

      // 右侧：数据统计
      const rx = w * 0.62;
      ctx.font = `600 40px ${FONT_STACK}`;
      ctx.fillStyle = GOLD;
      ctx.fillText('修复数据', rx, 246);

      const stats2 = [
        ['任务用时', stats.time],
        ['扫描识别零件', stats.scanned + ' 件'],
        ['清理废弃金属', stats.cleaned + ' 件'],
        ['投掷命中率', stats.accuracy],
        ['搬运总质量', stats.mass],
        ['完成交互', stats.interactions + ' / 10'],
        ['结构完整度', stats.integrity],
        ['评价', stats.rank]
      ];
      let sy = 316;
      stats2.forEach(([k, v]) => {
        ctx.font = `400 34px ${FONT_STACK}`;
        ctx.fillStyle = '#84a9c6';
        ctx.fillText(k, rx, sy);
        ctx.font = `700 38px ${FONT_STACK}`;
        ctx.fillStyle = '#eaf7ff';
        ctx.textAlign = 'right';
        ctx.fillText(String(v), w - 70, sy);
        ctx.textAlign = 'left';
        sy += 58;
      });
    });
    this.summary.mesh.visible = true;
  }

  update(dt, elapsed) {
    this.pulse = elapsed;
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toast.mesh.visible = false;
    }
  }

  get visible() { return true; }
}
