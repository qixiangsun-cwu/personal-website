/**
 * story.js — 三幕状态机 / 门闸 / 字幕 / 多结局 / 复位
 */
import * as THREE from 'three';
import { SCENES, ACTS, ENDINGS, EVIDENCE, PUZZLE_ORDER } from './config.js?v=20261116h';
import { BUILDERS, updateBeacons, clearBeacons } from './puzzles.js?v=20261116h';
import { makeTextTexture } from './world.js?v=20261116h';
import { S } from './state.js?v=20261116h';
import { saveGame, clearSave, applySnapshot } from './save.js?v=20261116h';

const GATE_EVIDENCE = ['clock', 'scroll', 'safe', 'niche'];

/** 首次进入某场景时，用呼吸光环指出该先动哪几件东西（ID 与 ix.register 一致）。 */
const SCENE_GUIDE = {
  '01': ['key', 'bolt'],
  '02': ['clock_clockHour', 'clock_clockMin', 'uv', 'safe'],
  '03': ['mirror', 'door'],
  '04': ['case', 'lock'],
  '05': ['lantern_5'],
  '06': ['lantern', 'censer'],
  '07': ['gaze'],
  '08': ['look_back']
};

export class Story {
  constructor({ scene, world, hud, audio, rig, interactions, physics, camera, music }) {
    this.scene = scene;
    this.world = world;
    this.hud = hud;
    this.audio = audio;
    this.rig = rig;
    this.ix = interactions;
    this.physics = physics;
    this.camera = camera;
    this.music = music || null;      // 生成式配乐引擎（MusicEngine）

    // 全部状态都挂到唯一对象 S 上（window.MN.S 可直接查）
    this.S = S;
    this.solved = S.puzzles;
    this.evidenceSet = S.evidence;
    this.flags = S.flags;
    this.finished = false;
    this.act = 1;
    this.updaters = [];
    this.time = 0;
    this._traveling = false;
    this._endingT = 0;

    this.endingPanel = null;
    this.endingBtn = null;
  }

  /* ---------- 状态 ---------- */

  has(id) { return this.solved.has(id); }

  solve(id) {
    if (this.solved.has(id)) return;
    this.solved.add(id);
    this.hud.markPuzzle(id, (PUZZLE_ORDER.find((p) => p.id === id) || {}).label, true);
    saveGame(S);
  }

  evidence(id) {
    if (this.evidenceSet.has(id)) return;
    this.evidenceSet.add(id);
    this.hud.addEvidence(id);
    this.hud.setPuzzles(PUZZLE_ORDER, this.solved);
    const ev = EVIDENCE.find((e) => e.id === id);
    if (ev) this.hud.toast(`证物 ${this.gateCount()}/4 · ${ev.name}`);
    this.refreshPortals();
    saveGame(S);
  }

  gateCount() { return GATE_EVIDENCE.filter((e) => this.evidenceSet.has(e)).length; }

  flag(k, v) { if (v === undefined) return this.flags.get(k); this.flags.set(k, v); }
  getFlag(k) { return this.flags.get(k); }

  gate(name) {
    switch (name) {
      case 'evidence4': return this.gateCount() >= 4;
      case 'bothEvidence': return this.evidenceSet.has('case') && this.evidenceSet.has('lock');
      case 'allEvidence': return this.evidenceSet.size >= 6;
      case 'canLeave': return !this.evidenceSet.has('case');
      default: return !!this.flags.get(name);
    }
  }

  /** 证物变化后刷新传送门可用性与文字。 */
  refreshPortals() {
    const p2 = this.world.portalAt('02', '03');
    if (p2) this.world.setPortalEnabled(p2.key, this.gate('evidence4'));
  }

  say(text, seconds = 6, speaker = '') { this.hud.say(text, speaker, seconds); }
  toast(t) { this.hud.toast(t); }

  /** 手腕菜单「提示」：按当前场景与进度给一句能马上照做的指引。 */
  hintText() {
    const id = this.currentScene;
    if (!id) return '先进入旧宅';
    if (this.finished) return '这一夜已经落幕 · 可重开本幕再看一遍';
    switch (id) {
      case '01':
        if (this.has('bolt')) return '门已开 · 走到门前进入前厅';
        if (this.has('key')) return '按住准星向右拖，拉开木门闩';
        return '拾起脚边的黄铜钥匙（双手可缩放查看）';
      case '02':
        if (!this.has('clock')) return '把座钟拧到 9:07（时 / 分两个旋钮）';
        if (!this.has('uv')) return '拿起紫外灯，照向右手边的墙';
        if (!this.has('safe')) return '保险箱转盘：顺拨 9 格，再 7 格';
        if (!this.has('niche')) return '循着声音推开墙上的暗格';
        if (!this.gate('evidence4')) return '四件证物未齐 · 先把前厅找完';
        return '证物齐了 · 去门口拉开门闩';
      case '03':
        if (!this.has('mirror')) return '凝视镜面上的血书 2.6 秒';
        if (!this.getFlag('studyDoor')) return '抓住门把手向下拖，拉开书房门';
        return '书房门已开 · 走进去';
      case '04':
        if (!this.has('case')) return '翻开案卷，读满三页';
        if (!this.has('lock')) return '拾起案卷旁的阿棠银锁';
        return '两件证物齐备 · 右墙暗门会自己转开';
      case '05':
        return '按下引魂灯，然后走下石阶';
      case '06':
        if (!this.has('lantern')) return '按下引魂灯';
        return '把信物放到香炉前（昭雪需集齐六件证物）';
      case '07':
        return '凝视井口 2.6 秒，等镜升起';
      case '08':
        return '与镜中的阿棠对视，或转身看看身后';
      default:
        return '';
    }
  }

  /* ---------- 场景 ---------- */

  async travel(id) {
    if (this._traveling) return;
    this._traveling = true;
    this.hud.fade(true);
    this.ix.releaseAll();
    await wait(520);

    const cfg = SCENES.find((s) => s.id === id);
    if (!cfg) { this._traveling = false; return; }

    this.world.activate(id);
    this.act = cfg.act;
    this.hud.setAct(cfg.act);
    // 配乐：优先用生成式 MusicEngine（三幕逐级升压），否则退回底座单层垫乐
    if (this.music) {
      this.music.setSad(false);
      this.music.setAct(cfg.act);
    } else {
      this.audio.playMusic(ACTS[cfg.act].music);
    }
    this.audio.setTension(cfg.act === 1 ? 0.16 : cfg.act === 2 ? 0.42 : 0.78);

    // 重置该场景的机关
    this.ix.clear();
    this.clearUpdaters();
    this.build(id);
    this._addExitPlaque(cfg);
    this._addNextScenePlaque(cfg);

    // 首次进入本场：给关键可交互物件套呼吸光环，降低「不知道点哪」的挫败感
    const firstVisit = !S.visits.includes(id);
    if (firstVisit && SCENE_GUIDE[id]) {
      this.ix.startGuide(SCENE_GUIDE[id], 7);
      setTimeout(() => this.hud.toast('青圈是可交互物件 · 射线指向后扣扳机', 3200), 1400);
    }

    this.rig.teleportTo(cfg.spawn[0], cfg.spawn[1], cfg.yaw);
    this.world.setCamera(this.camera);

    this.refreshPortals();
    this.say(cfg.subtitle, 9);
    this.hud.fade(false);
    this.currentScene = id;
    this.enterTime = this.time;

    // 集中状态同步
    S.scene = id;
    S.sceneName = cfg.name;
    S.act = cfg.act;
    S.actLabel = ACTS[cfg.act].label;
    S.sceneSubtitle = cfg.subtitle;
    if (S.visits[S.visits.length - 1] !== id) S.visits.push(id);

    // 二幕/三幕的额外提示
    if (id === '04') setTimeout(() => this.hud.toast('右墙的暗门需要两件证物'), 4200);
    if (id === '08') this._endingT = 0;

    saveGame(S);
    await wait(180);
    this._traveling = false;
  }

  /* ---------- 退出 VR 挂牌 ---------- */

  /** 每个场景入口右前方挂一块「退出 VR」金框红底牌，一键结束会话。 */
  _addExitPlaque(cfg) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 192;
    const c = canvas.getContext('2d');
    c.clearRect(0, 0, 512, 192);
    c.fillStyle = 'rgba(58,14,14,0.92)';
    c.fillRect(0, 0, 512, 192);
    c.strokeStyle = '#c9a05a';
    c.lineWidth = 8;
    c.strokeRect(10, 10, 492, 172);
    c.strokeStyle = 'rgba(201,160,90,0.45)';
    c.lineWidth = 2;
    c.strokeRect(26, 26, 460, 140);

    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#f4ecda';
    c.font = '600 62px "Microsoft YaHei","PingFang SC",sans-serif';
    c.fillText('退出 VR', 256, 78);
    c.fillStyle = 'rgba(232,226,211,0.72)';
    c.font = '400 26px "Microsoft YaHei","PingFang SC",sans-serif';
    c.fillText('结束会话 · 返回设备主界面', 256, 136);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;

    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(0.36, 0.135),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })
    );
    plaque.name = 'TMP_EXIT_PLAQUE';
    plaque.position.set(cfg.spawn[0] + 0.80, 1.44, cfg.spawn[1] - 1.0);
    plaque.rotation.y = cfg.yaw || 0;
    this.scene.add(plaque);

    // 取消挂牌背面的射线遮挡：牌面本身已注册为可交互
    this.ix.register(plaque, {
      id: 'exit-vr',
      kind: 'press',
      label: '退出 VR',
      hint: '结束会话 · 返回设备主界面',
      onSelect: () => this.exitXR()
    });
    this._plaque = plaque;
  }

  /** 结束 XR 会话（由 main.js 注入真实实现）。 */
  exitXR() {
    if (typeof this.onExitXR === 'function') this.onExitXR();
    else this.hud.toast('请在头显内按 Home 键结束会话');
  }

  /* ---------- 下一场景热点 ---------- */

  /** HUD 右侧、性能面板上方的「下一场景」按钮：直接前往下一场，不受解谜进度限制。
   *  主线 01–06 循环；07/08 为彩蛋支线，只在自己的小环里前后走。 */
  _addNextScenePlaque(cfg) {
    const line = SCENES.filter((s) => !!s.egg === !!cfg.egg);
    const i = line.findIndex((s) => s.id === cfg.id);
    const wrap = i === line.length - 1;
    // 彩蛋走到最后一个就回主线序厅，不在彩蛋里打转
    const next = wrap && cfg.egg ? SCENES.find((s) => !s.egg) : line[(i + 1) % line.length];

    const btn = document.getElementById('nextScene');
    const name = document.getElementById('nextSceneName');
    if (!btn || !name) return;
    btn.querySelector('b').textContent = wrap ? '回到序厅' : (cfg.egg ? '下一个彩蛋 →' : '下一场景 →');
    name.textContent = `前往 ${next.id} ${next.name}`;
    btn.onclick = () => this.travel(next.id);
  }

  /* ---------- 读档 ---------- */

  async restore(data) {
    if (!applySnapshot(S, data)) return false;
    this.finished = !!data.ending;
    S.startedAt = performance.now() - (data.elapsed || 0) * 1000;

    this.hud.resetEvidence();
    for (const id of this.evidenceSet) this.hud.addEvidence(id);
    this.hud.setPuzzles(PUZZLE_ORDER, this.solved);

    this.currentScene = null;
    await this.travel(data.scene || '01');
    this.hud.setPuzzles(PUZZLE_ORDER, this.solved);
    this.hud.toast(`已读取存档 · 证物 ${this.evidenceSet.size}/6 · 机关 ${this.solved.size}`);
    return true;
  }

  build(id) {
    const builder = BUILDERS[id];
    if (!builder) return;
    const ctx = {
      scene: this.scene,
      world: this.world,
      ix: this.ix,
      hud: this.hud,
      audio: this.audio,
      story: this,
      rig: this.rig,
      physics: this.physics,
      camera: this.camera,
      onUpdate: this.updaters
    };
    try {
      builder(ctx);
    } catch (err) {
      console.error(`[story] 构建 ${id} 机关失败`, err);
    }
  }

  clearUpdaters() {
    this.updaters.length = 0;
    clearBeacons();
    // 清掉上一场景留下的临时牌与抉择卡
    const trash = [];
    this.scene.traverse((o) => {
      if (o.name === 'BEACON' || o.name.startsWith('CARD_') || o.name.startsWith('TMP_')) trash.push(o);
    });
    for (const o of trash) o.parent && o.parent.remove(o);
  }

  /* ---------- 结局 ---------- */

  ending(key) {
    if (this.finished) return;
    this.finished = true;
    this.solve('choice');
    const data = ENDINGS[key] || ENDINGS.fengyin;

    // 集中状态：结局 + 用时 + 路线
    S.ending = key;
    S.finished = true;
    S.endingTitle = data.title;
    S.elapsed = (performance.now() - (S.startedAt || performance.now())) / 1000;
    S.flags.set('ending', key);
    S.flags.set('用时秒', Math.round(S.elapsed));
    saveGame(S);

    if (this.music) this.music.setSad(true);
    else this.audio.playElegy();
    this.hud.setDwell(0);
    this.hud.fade(true);

    setTimeout(() => {
      this.hud.fade(false);
      document.getElementById('ending').classList.remove('hidden');
      document.getElementById('endingTitle').textContent = data.title;
      document.getElementById('endingKicker').textContent = data.kicker;
      document.getElementById('endingBody').textContent = data.body;
      document.getElementById('endingStat').textContent =
        `证物 ${this.evidenceSet.size} / 6 · 机关 ${this.solved.size} / ${PUZZLE_ORDER.length} · 用时 ${S.timeText} · ${key === 'zhaoxue' ? '真结局' : '常规结局'}`;
      document.getElementById('endingStat').dataset.key = key;
      // 主线在 06 灵堂结算：额外放出「去后院看看」彩蛋入口
      const by = document.getElementById('btnBackyard');
      if (by) by.classList.toggle('hidden', this.currentScene !== '06');
      console.info('[ending]', key, S.dump());
      this.hud.show(false);
      if (document.pointerLockElement) document.exitPointerLock();
      this._buildVRPanel(data);
    }, 620);
  }

  _dropEndingPanel() {
    if (this.endingPanel) { this.camera.remove(this.endingPanel); this.endingPanel = null; }
    if (this.endingBtn) { this.camera.remove(this.endingBtn); this.endingBtn = null; }
  }

  _buildVRPanel(data) {
    if (this.endingPanel) {
      this.camera.remove(this.endingPanel);
      this.endingPanel = null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 768;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(6,8,9,0.94)';
    ctx.fillRect(0, 0, 1024, 768);
    ctx.strokeStyle = 'rgba(201,160,90,0.5)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, 1004, 748);

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(201,160,90,0.85)';
    ctx.font = '400 26px "Microsoft YaHei", sans-serif';
    ctx.fillText(data.kicker, 512, 110);

    ctx.fillStyle = '#efe6d2';
    ctx.font = '500 92px "Source Han Serif SC", "Songti SC", serif';
    ctx.fillText(data.title, 512, 232);

    ctx.fillStyle = '#cfc7b6';
    ctx.font = '400 30px "Source Han Serif SC", "Songti SC", serif';
    const chars = data.body.split('');
    let line = '';
    let y = 330;
    for (const ch of chars) {
      if (ctx.measureText(line + ch).width > 820) {
        ctx.fillText(line, 512, y);
        y += 52;
        line = ch;
      } else line += ch;
    }
    if (line) ctx.fillText(line, 512, y);

    ctx.fillStyle = 'rgba(201,160,90,0.9)';
    ctx.fillRect(332, 640, 360, 74);
    ctx.fillStyle = '#0b0d0e';
    ctx.font = '500 30px "Microsoft YaHei", sans-serif';
    ctx.fillText('返回灵堂 · 重新开始', 512, 688);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.125),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false })
    );
    panel.position.set(0, 0, -1.8);
    panel.renderOrder = 1000;
    this.camera.add(panel);
    this.endingPanel = panel;

    const btn = new THREE.Mesh(
      new THREE.PlaneGeometry(0.52, 0.11),
      new THREE.MeshBasicMaterial({ color: 0xc9a05a, transparent: true, opacity: 0.001, toneMapped: false })
    );
    btn.position.set(0, -0.16, -1.78);
    this.camera.add(btn);
    this.endingBtn = btn;

    this.ix.register(btn, {
      id: 'ending_restart', kind: 'press', label: '返回灵堂', hint: '返回灵堂 · 重新开始',
      onSelect: () => this.restart()
    });
    this.ix.register(panel, {
      id: 'ending_panel', kind: 'click', label: '', hint: '',
      onSelect: () => {}
    });

    this.hud.setVRVisible(true);
  }

  /* ---------- 复归 ---------- */

  async restart() {
    this._dropEndingPanel();
    document.getElementById('ending').classList.add('hidden');

    // 一键重置：清空唯一状态对象（Set/Map 是同一引用，直接清即可）
    S.reset();
    this.finished = false;   // Story 自己的标记也要复位，否则第二遍不会再触发结局
    this.time = 0;
    this.hud.resetEvidence();
    this.hud.setPuzzles(PUZZLE_ORDER, this.solved);
    this.hud.show(true);
    this.hud.setDwell(0);

    // 复位所有机关的世界变换：重新加载一遍最省事（GLB 已在内存，直接重建场景更稳）
    this.world.resetScenes();
    this.currentScene = null;
    await this.travel('01');
    if (this.music) {
      this.music.setSad(false);
      this.music.setAct(1);
    } else {
      this.audio.playMusic('act1');
    }
    clearSave();
  }

  /* ---------- 每帧 ---------- */

  update(dt, t) {
    this.time += dt;
    // 用时按真实墙钟算（不受掉帧影响），验收要报的「用时」就是它
    if (!this.finished) S.elapsed = (performance.now() - (S.startedAt || performance.now())) / 1000;
    for (const fn of this.updaters) {
      try { fn(dt, t); } catch (e) { /* 单个机关出错不影响整局 */ }
    }
    updateBeacons(t);

    // 灵界层：久不抉择 → 回魂结局
    if (this.currentScene === '08' && !this.finished) {
      this._endingT += dt;
      if (this._endingT > 75) this.ending('huihun');
    }
  }
}

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
