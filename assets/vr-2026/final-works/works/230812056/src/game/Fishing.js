import * as THREE from 'three';
import { FISH, RELICS, WORLD } from '../config.js';
import { clamp, damp, rand, easeOutCubic } from '../core/utils.js';

const PHASE = {
  IDLE: 'idle',
  CHARGE: 'charge',
  CASTING: 'casting',
  WAITING: 'waiting',
  BITE: 'bite',
  FIGHT: 'fight',
  LANDED: 'landed'
};

/** 稀有度的基础权重 */
const RARITY_W = { 1: 1.0, 2: 0.62, 3: 0.4, 4: 0.24 };

/** 抛竿力度甜区：松手时指针落在这一段，算「完美抛竿」 */
const SWEET_LO = 0.72;
const SWEET_HI = 0.88;

/**
 * 钓鱼玩法（项目核心）：蓄力 → 抛竿 → 等浮标 → 提竿 → 收线 → 收下 / 放生
 *
 * 三条设计线：
 *   1. 抛得越远越够得到深处；湖心划船、撒饵、天气、读过爷爷的笔记都会改鱼情
 *   2. 甜区抛竿 + 挣扎时松手（顺势溜鱼）= 有手感，不是纯拼运气
 *   3. 每一步都有 HUD 步骤条与文字引导，钓完直接接鱼篓 / 图鉴 / 灶台
 */
export class Fishing {
  constructor(app) {
    this.app = app;
    this.phase = PHASE.IDLE;

    this.power = 0;
    this.timer = 0;
    this.castDist = 6;

    this.floatPos = new THREE.Vector3();
    this.landPos = new THREE.Vector3();
    this.startPos = new THREE.Vector3();
    this.castT = 0;
    this.castDur = 0.5;

    this.current = null;
    this.hookedFish = null;
    this.progress = 0;
    this.tension = 0;
    this.over = 0;
    this.struggle = 0;
    this.struggleTimer = 0;
    this.fightTime = 0;

    this.waitTime = 0;
    this._forceBite = 0;
    this._approachHinted = false;

    // 本轮钓鱼的临时状态
    this.perfectCast = false;
    this.zone = '浅滩';
    this.zoneInfo = '';
    this.goodRelease = 0;
    this._releasedInStruggle = false;
    this._lastPhase = PHASE.IDLE;

    this.landedData = null;
    this.reelTick = 0;
    this._bend = { x: 0, y: 0 };

    this.rod = app.rod;
    this.camera = app.camera;
    this.player = app.player;
  }

  // ---------- 输入 ----------
  onLeftDown() {
    if (this.phase === PHASE.LANDED) { this.resolveCatch(true); return; }
    if (this.app.locked || this.app.ui.anyOpen()) return;

    if (this.phase === PHASE.IDLE) {
      this._startCharge();
    } else if (this.phase === PHASE.BITE) {
      this._hook();
    } else if (this.phase === PHASE.WAITING || this.phase === PHASE.CASTING) {
      this._reelInEarly();
    }
  }

  onLeftUp() {
    if (this.phase === PHASE.CHARGE) this._release();
  }

  onRightDown() {
    if (this.phase === PHASE.LANDED) this.resolveCatch(false);
  }

  _startCharge() {
    if (this.rod.stowed) {
      this.app.ui.toast('竿收着呢，按 F 取出来', 1.8);
      this.app.ui.hint('F 取竿', 1.8);
      return;
    }
    if (this.player.pos.z > 12) {
      this.app.ui.toast('离水太远了，走到码头边再抛', 2.2);
      this.app.ui.log('这里离水太远，抛不出去');
      return;
    }
    this.phase = PHASE.CHARGE;
    this.power = 0;
    this.perfectCast = false;
    this._chargeStart = performance.now();
    this.app.ui.castBar(true, 0);
    this.app.ui.hint('按住蓄力，绿色那一段松手最准', 2.6);
    this.app.audio.tick();
  }

  _chargePower() {
    const el = (performance.now() - this._chargeStart) / 1000;
    const cycle = 1.15;
    const x = (el % (cycle * 2)) / cycle;
    return 0.05 + (x <= 1 ? x : 2 - x) * 0.95;
  }

  _release() {
    if (this.phase === PHASE.CHARGE) this.power = this._chargePower();
    const sweet = this.power >= SWEET_LO && this.power <= SWEET_HI;
    this.perfectCast = sweet;
    const dist = WORLD.castMin + this.power * (WORLD.castMax - WORLD.castMin) + (sweet ? 3 : 0);
    this.app.ui.castBar(false);
    this.app.ui.hint('');

    // 方向：相机实际朝向的水平投影（VR 下跟随头部；桌面等同 player.yaw）
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    dir.y = 0;
    if (dir.lengthSq() < 1e-6) {
      dir.set(0, 0, -1).applyEuler(new THREE.Euler(0, this.player.yaw, 0));
    }
    dir.normalize();
    this.landPos.set(
      this.player.pos.x + dir.x * dist,
      0,
      this.player.pos.z + dir.z * dist
    );

    // 不能落在岸上
    if (this.landPos.z > 7.6) this.landPos.z = 7.6;
    if (this.landPos.z > 0 && Math.abs(this.landPos.x) < 1.5) this.landPos.z = -0.4;

    this.castDist = Math.hypot(
      this.landPos.x - this.player.pos.x,
      this.landPos.z - this.player.pos.z
    );

    this.startPos.copy(this.rod.tipWorld);
    this.castT = 0;
    this.castDur = 0.34 + dist * 0.008;
    this.phase = PHASE.CASTING;

    this.rod.showFloat(this.startPos);
    this.app.audio.whoosh(0.6 + this.power * 0.6);
    this._bend.x = -0.25 - this.power * 0.3;
    this._approachHinted = false;
    this.goodRelease = 0;
    this.app.ui.log(sweet ? `手腕刚好 · 抛了 ${this.castDist.toFixed(0)} 米` : `抛了 ${this.castDist.toFixed(0)} 米`);
    if (sweet) this.app.ui.toast('完美抛竿 · 多送出三米', 1.8);
  }

  /** 没等到鱼就点一下左键：把线收回来，别干等 */
  _reelInEarly() {
    this.phase = PHASE.IDLE;
    this.app.school?.clearBait?.();
    this.rod.hideFloat();
    this.app.ui.hint('');
    this.app.ui.biteAlert(false);
    this.app.ui.toast('把线收回来了', 1.5);
    this.app.ui.log('没等到动静，先收了线');
  }

  // ---------- 落水 / 钓点 ----------
  /** 按有效抛竿距离给水深分区，直接告诉玩家这里够得到什么 */
  _zoneOf(effDist, inBoat) {
    if (effDist < 9) return { name: '浅滩', desc: '岸边水浅，多是小鱼' };
    if (effDist < 19) return { name: inBoat ? '湖心 · 中层' : '中层', desc: '鲤鱼、黑鱼会过来' };
    return { name: inBoat ? '湖心 · 深水' : '深水', desc: '深处的鱼也肯露面了' };
  }

  _splashDown() {
    this.floatPos.copy(this.landPos);
    this.floatPos.y = 0;
    this.rod.setFloatPos(this.floatPos);
    this.app.lake.ripple(this.landPos.x, this.landPos.z, 1.1);
    this.app.audio.splash(0.7 + this.power * 0.5);
    this.phase = PHASE.WAITING;

    const st = this.app.state;
    const mods = this.app.activities?.fishingMods?.() || { wait: 1, dist: 0 };
    const effDist = this.castDist + (mods.dist ?? 0);
    const zone = this._zoneOf(effDist, !!mods.boat);
    this.zone = zone.name;

    // 这一竿够得到的鱼：拿最稀有的三种当提示
    const reachable = FISH.filter((f) => f.times.includes(st.timeKey) && f.depth <= effDist + 3);
    const deep = reachable.filter((f) => f.rarity >= 3).map((f) => f.name);
    this.zoneInfo = `${this.castDist.toFixed(0)} m · ${zone.name}${deep.length ? ' · 可能有 ' + deep.slice(0, 3).join('、') : ''}`;

    const streak = st.catchStreak || 0;
    this.waitTime = rand(2.4, 5.8) * (mods.wait ?? 1)
      * (this.perfectCast ? 0.85 : 1)
      * (streak >= 2 ? 0.88 : 1);
    this._forceBite = 0;

    const bait = this.floatPos.clone().setY(-0.32);
    this.app.school.setBait(bait);
    // 让水里真有影子往浮标游过来，等待阶段不再是空等
    const pool = FISH.filter((f) => f.times.includes(st.timeKey) && f.depth <= effDist + 4);
    if (pool.length) {
      const near = this.app.school.fishes.filter((f) => f.state === 'approach').length;
      for (let i = 0; i < Math.max(0, 2 - near); i++) {
        this.app.school.spawnApproach(pool[Math.floor(Math.random() * pool.length)], bait, rand(4, 8));
      }
    }

    this.app.ui.hint(`${this.castDist.toFixed(0)} 米 · ${zone.name} · ${zone.desc}`, 2.8);
    this.app.ui.log(`落在${zone.name}，${this.castDist.toFixed(0)} 米`);
    if (deep.length) this.app.ui.log('这水够深：' + deep.slice(0, 3).join('、'));
  }

  // ---------- 咬钩 ----------
  _startBite() {
    this.phase = PHASE.BITE;
    this.timer = 1.45;                       // 原来 0.95s 太容易错过
    this.app.audio.bite();
    this.app.lake.ripple(this.floatPos.x, this.floatPos.z, 1.5);
    this.app.ui.biteAlert(true);
    this.app.ui.hint('浮标沉下去了！点左键提竿', 1.4);
    this.app.ui.log('浮标猛地一沉');

    const st = this.app.state;
    const pool = FISH.filter((f) => f.times.includes(st.timeKey));
    const type = this._pickType(pool, this.castDist);

    // 优先找一条同种的真鱼；没有就现生成一条
    let fish = this.app.school.fishes.find((f) => (
      f.type === type && f.state !== 'landed' && f.state !== 'hooked' &&
      f.mesh.position.distanceTo(this.floatPos) < 16
    ));
    if (!fish) {
      fish = this.app.school.spawnApproach(type, this.floatPos.clone().setY(-0.34), rand(3, 6));
    }
    this.hookedFish = fish;
    this.current = type;
  }

  /** 按 稀有度 × 抛竿距离 × 是否新鱼 × 活动/笔记/连钓 抽一条 */
  _pickType(pool, dist) {
    const st = this.app.state;
    const mods = this.app.activities?.fishingMods?.() || { rare: 1, dist: 0 };
    const effDist = dist + (mods.dist ?? 0);
    const forceNew = st.dryStreak >= 4;
    const streak = st.catchStreak || 0;
    let cand = pool;

    if (forceNew) {
      const fresh = pool.filter((f) => !st.fish[f.id]);
      if (fresh.length) {
        cand = fresh;
        this.app.ui.log('水里好像换了个东西…');
      }
    }

    const boost = st.dryStreak >= 2 ? 6.5 : 3.4;
    const ws = cand.map((f) => {
      let w = RARITY_W[f.rarity] ?? 0.2;
      if (f.rarity >= 3) {
        w *= mods.rare ?? 1;
        if (this.perfectCast) w *= 1.35;
        if (streak >= 2) w *= 1.25;
      }
      if (effDist < f.depth) {
        w *= Math.max(0.02, 1 - (f.depth - effDist) / 5);
      } else {
        w *= 1 + Math.min(0.7, (effDist - f.depth) * 0.035);
      }
      if (!st.fish[f.id]) w *= boost;
      return w;
    });

    const sum = ws.reduce((a, b) => a + b, 0);
    let r = Math.random() * sum;
    for (let i = 0; i < cand.length; i++) {
      r -= ws[i];
      if (r <= 0) return cand[i];
    }
    return cand[cand.length - 1];
  }

  _hook() {
    if (!this.hookedFish) return;
    this.phase = PHASE.FIGHT;
    this.app.ui.biteAlert(false);
    this.progress = 0.16;
    this.tension = 0.12;
    this.struggle = 0;
    this.goodRelease = 0;
    this._releasedInStruggle = false;
    this.struggleTimer = rand(1.0, 2.0);
    this.fightTime = 0;
    this.over = 0;

    this.app.school.hook(this.hookedFish, this.floatPos);
    this.app.audio.strain();
    this.app.ui.hint('按住左键收线，它一挣扎就松手', 3);
    this.app.ui.log(`上钩了：${this.current.name}`);
  }

  _lose(reason) {
    this.app.audio.lost();
    this.app.ui.biteAlert(false);
    this.app.ui.fightBar(false);
    this.app.ui.setFishingGuide('idle');
    if (this.hookedFish) {
      if (this.app.school.fishes.includes(this.hookedFish)) {
        this.app.school.release(this.hookedFish);
      } else {
        this.app.school.remove(this.hookedFish);
      }
    }
    this.app.state.catchStreak = 0;
    this.app.school.clearBait?.();
    this.hookedFish = null;
    this.phase = PHASE.IDLE;
    this.rod.hideFloat();
    this.app.ui.hint('');
    this.app.ui.toast(reason, 1.8);
    this.app.ui.log(reason);
    this.app.saveState();
  }

  _land() {
    this.phase = PHASE.LANDED;
    this.app.ui.fightBar(false);
    this.app.ui.biteAlert(false);

    const f = this.hookedFish;
    const type = this.current;
    const quality = 1 + Math.min(0.18, this.goodRelease * 0.045);
    const len = rand(type.len[0], type.len[1]) * quality;
    const weight = rand(type.weight[0], type.weight[1]) * quality;

    this.app.school.land(f);
    this.app.audio.caught(type.rarity);

    if (f) {
      f.hookPoint = this.floatPos.clone();
      f.state = 'landed';
    }

    const st = this.app.state;
    const isNew = !st.fish[type.id];
    const cur = st.fish[type.id];
    const isRecord = !isNew && len > (cur?.max || 0);

    if (!cur) st.fish[type.id] = { count: 1, max: len };
    else {
      cur.count += 1;
      cur.max = Math.max(cur.max, len);
    }
    st.totalCaught += 1;
    st.dryStreak = isNew ? 0 : st.dryStreak + 1;
    st.catchStreak = (st.catchStreak || 0) + 1;
    st.bestCatch = Math.max(st.bestCatch || 0, len);
    this.app.activities?.note('catch');

    const { rec, overflow } = this.app.store.addCatch(type.id, len, weight, st.timeKey);

    // 旧物判定：每三条鱼一次，配合故事线条件
    let relic = null;
    const nextRelic = RELICS.find((r) => !st.relics.includes(r.id));
    if (nextRelic && (!nextRelic.cond || nextRelic.cond(st)) && st.totalCaught % 3 === 0) {
      relic = nextRelic;
    }

    const badge = isNew ? '第一次见 · 收进图鉴'
      : isRecord ? '新纪录 · 比上次大'
        : type.rarity >= 4 ? '难得一见的鱼'
          : this.goodRelease >= 2 ? '溜得漂亮' : '';

    this.landedData = { type, len, weight, relic, rec, isNew, isRecord, badge, zone: this.zone };
    this.app.ui.hint('');
    this.app.saveState();
    if (overflow) this.app.ui.log('鱼篓满了，最早的一条回到了水里');
    if (st.catchStreak >= 2) this.app.ui.log(`连着上了 ${st.catchStreak} 条，手热了`);

    this._relicShown = false;
    this._pendingRelic = relic;
    clearTimeout(this._relicTimer);
    if (relic) {
      // 旧物信留半拍，先让鱼上岸的动作走完
      this._relicTimer = setTimeout(() => this._flushRelic(), 500);
    } else {
      // 渔获卡片立刻给，别用定时器：低帧率机器上定时器会被渲染卡住
      this._presentCatch();
    }
  }

  _presentCatch() {
    const d = this.landedData;
    if (!d || this.phase !== PHASE.LANDED) return;
    this.app.ui.catchCard({
      name: d.type.name,
      info: `${d.len.toFixed(2)} m · ${d.weight.toFixed(2)} kg · ${d.zone}${d.isNew ? ' · 第一次见' : ''}`,
      note: d.type.note,
      badge: d.badge
    }, true);
    // 不再 lockInput(true)：fishing.locked 已经拦住走动，避免任何路径漏解锁
    this.app.tipOnce('keep', '左键 / Enter 收下，右键 / Backspace 放生', 3.2);
  }

  _flushRelic() {
    const r = this._pendingRelic;
    this._pendingRelic = null;
    if (!r || this._relicShown) return;
    this._relicShown = true;
    this.app.showRelic(r);
  }

  /** 收下 / 放生 */
  resolveCatch(keep) {
    if (this.phase !== PHASE.LANDED) return;
    const data = this.landedData;
    const type = data?.type;

    if (keep) {
      this.app.ui.toast(`收进鱼篓：${type.name}`, 1.6);
      this.app.ui.log(`收起 ${type.name} ${data.len.toFixed(2)} m`);
    } else {
      if (data?.rec) this.app.store.removeCatch(data.rec.uid);
      this.app.activities?.note('release');
      this.app.ui.toast('放回去了', 1.5);
      this.app.ui.log(`放生 ${type.name}`);
    }

    const f = this.hookedFish;
    if (f) {
      if (keep) this.app.school.remove(f);
      else this.app.school.release(f);
    }

    this.app.ui.catchCard(null, false);
    this.app.ui.setFishingGuide('idle');
    this.app.lockInput(false);
    this.app.school.clearBait?.();
    this.app.saveState();

    // 若这一竿带着旧物，收下 / 放生之后再把信翻出来
    clearTimeout(this._relicTimer);
    this._flushRelic();

    this.hookedFish = null;
    this.landedData = null;
    this.phase = PHASE.IDLE;
    this.rod.hideFloat();
    this.app.refreshSide();
  }

  reset() {
    clearTimeout(this._relicTimer);
    this._pendingRelic = null;
    this.phase = PHASE.IDLE;
    this.hookedFish = null;
    this.current = null;
    this.progress = 0;
    this.tension = 0;
    this.app.ui.fightBar(false);
    this.app.ui.castBar(false);
    this.app.ui.biteAlert(false);
    this.app.ui.catchCard(null, false);
    this.app.ui.setFishingGuide('idle');
    this.app.school?.clearBait?.();
    this.rod.hideFloat();
    this.rod.setBend(0, 0);
  }

  // ---------- 每帧 ----------
  update(dt, time) {
    const ui = this.app.ui;
    const now = performance.now();
    const rdt = this._lastNow ? Math.min(0.5, (now - this._lastNow) / 1000) : dt;
    this._lastNow = now;

    // 蓄力（真实时间，帧率无关）
    if (this.phase === PHASE.CHARGE) {
      this.power = this._chargePower();
      ui.castBar(true, this.power);
      this._bend.x = -0.18 - this.power * 0.42;
      this._bend.y = 0.05;
      if (!this.app.input.mouse.left) this._release();
    }

    // 飞行
    if (this.phase === PHASE.CASTING) {
      this.castT += rdt;
      const t = clamp(this.castT / this.castDur, 0, 1);
      const e = easeOutCubic(t);
      const p = new THREE.Vector3().lerpVectors(this.startPos, this.landPos, e);
      const h = (1.1 + this.startPos.distanceTo(this.landPos) * 0.09) * (1 - this.power * 0.25);
      p.y = this.startPos.y * (1 - e) + Math.sin(t * Math.PI) * h;
      this.floatPos.copy(p);
      this.rod.setFloatPos(p);
      this._bend.x = -0.1 + Math.sin(t * Math.PI) * 0.12;

      if (t >= 1) this._splashDown();
    }

    // 等待
    if (this.phase === PHASE.WAITING) {
      this.timer += rdt;
      this._forceBite += rdt;

      const near = this.app.school.nearest(this.floatPos, 2.4);
      if (near && !this._approachHinted) {
        this._approachHinted = true;
        ui.hint('水底下有影子在碰饵…', 1.6);
        this.app.ui.log('有东西在浮标底下打转');
      }

      if (this.timer >= this.waitTime && near) {
        this._startBite();
      } else if (this._forceBite > this.waitTime + 4.5) {
        this._startBite();
      }
    }

    // 咬钩窗口
    if (this.phase === PHASE.BITE) {
      this.timer -= rdt;
      if (this.timer <= 0) {
        ui.biteAlert(false);
        this._lose('慢了一步，它跑了');
      }
    }

    // 收线
    if (this.phase === PHASE.FIGHT) {
      this._fight(rdt, time);
    }

    // 竿身弯曲
    const target = this._bendTarget();
    this.rod.setBend(target.x, target.y);

    // 浮标姿态
    const state = {
      sink: 0,
      dip: 0,
      tilt: 0,
      bend: this._bend,
      reel: this.phase === PHASE.FIGHT && this.app.input.mouse.left ? 1 : 0
    };

    if (this.phase === PHASE.WAITING) {
      state.dip = 0;
      state.sink = 0;
    } else if (this.phase === PHASE.BITE) {
      state.dip = 0.13;
      state.tilt = 0.5;
      state.sink = -0.03;
    } else if (this.phase === PHASE.FIGHT) {
      state.dip = 0.1 + Math.sin(time * 7) * 0.05;
      state.sink = -0.04;
      state.tilt = Math.sin(time * 5.3) * 0.4;
    } else if (this.phase === PHASE.LANDED) {
      state.dip = 0.16;
      state.sink = -0.05;
    }

    this.rod.update(dt, time, state);

    if ([PHASE.CASTING, PHASE.WAITING, PHASE.BITE, PHASE.FIGHT].includes(this.phase)) {
      const sag = this.phase === PHASE.FIGHT
        ? 0.02 + (1 - this.tension) * 0.05
        : 0.06 + (1 - this.power) * 0.03;
      this.rod.updateLine(this.floatPos, sag, this.phase === PHASE.FIGHT ? 0.006 : 0.0075);
    }

    ui.setFishingGuide(this.phase, this._guideText());
  }

  /** 步骤条下面那行随状态变化的一句话 */
  _guideText() {
    switch (this.phase) {
      case PHASE.CHARGE:
        return `力度 ${Math.round(this.power * 100)}% · 绿色区间松手，能多抛三米`;
      case PHASE.CASTING:
        return `飞向 ${this.castDist.toFixed(0)} 米处…`;
      case PHASE.WAITING:
        return `${this.zoneInfo} · 已等 ${this.timer.toFixed(1)}s（左键可提前收线）`;
      case PHASE.BITE:
        return `咬钩了！${Math.max(0, this.timer).toFixed(1)} 秒内点左键提竿`;
      case PHASE.FIGHT:
        return this.struggle > 0
          ? '它在挣扎 —— 松开左键顺着它，别把线绷断'
          : '按住左键收线 · 张力快满时松一下';
      case PHASE.LANDED:
        return '左键 / Enter 收进鱼篓 · 右键 / Backspace 放回湖里';
      default:
        return '';
    }
  }

  _bendTarget() {
    if (this.phase === PHASE.FIGHT) {
      const s = this.struggle > 0 ? 1.5 : 1;
      return {
        x: -0.32 * s + Math.sin(this.fightTime * 9) * 0.06 * this.struggle,
        y: (Math.sin(this.fightTime * 7.3) * 0.1 + 0.06) * s
      };
    }
    if (this.phase === PHASE.BITE) return { x: -0.24, y: 0.04 };
    if (this.phase === PHASE.WAITING) return { x: 0.02, y: 0.03 };
    return { x: this._bend.x, y: this._bend.y };
  }

  _fight(dt, time) {
    const ui = this.app.ui;
    const f = this.current;
    const pressing = this.app.input.mouse.left;
    this.fightTime += dt;

    // 挣扎节奏：挣扎开始时按住不放会绷线，松一下算「顺势」
    this.struggleTimer -= dt;
    if (this.struggleTimer <= 0) {
      if (this.struggle > 0) {
        if (this._releasedInStruggle) {
          this.goodRelease += 1;
          this.progress += 0.05;
          if (this.goodRelease <= 2) ui.toast('顺着它了 · 线松下来', 1.4);
        }
        this.struggle = 0;
        this._releasedInStruggle = false;
        this.struggleTimer = rand(0.9, 1.9) * (1.2 - f.fight * 0.4);
      } else {
        this.struggle = 1;
        this._releasedInStruggle = false;
        this.struggleTimer = rand(0.45, 1.15) * (0.7 + f.fight);
        this.app.audio.strain();
        this.app.lake.ripple(this.floatPos.x, this.floatPos.z, 0.9 + f.fight);
      }
    }
    if (this.struggle > 0 && !pressing) this._releasedInStruggle = true;

    const st = this.struggle;

    // 张力：向目标值趋近。收线时高、松手时低、挣扎时更高。
    const targetT = pressing
      ? 0.5 + f.fight * 0.28 + st * 0.38
      : 0.04;
    this.tension = damp(this.tension, targetT, 2.6, dt);

    if (pressing) {
      const rate = 0.30 / (1 + f.fight * 1.9);
      this.progress += rate * dt * (st > 0 ? 0.35 : 1);

      this.reelTick -= dt;
      if (this.reelTick <= 0) {
        this.app.audio.reel();
        this.reelTick = 0.075 + f.fight * 0.05;
      }
    } else if (st === 0) {
      this.progress -= 0.04 * dt;
    }

    if (st > 0) this.progress -= 0.06 * dt;

    this.progress = clamp(this.progress, 0, 1);

    // 过载累积：张力持续顶满才会断线，给足反应余地
    if (this.tension > 0.96) this.over += dt * 1.4;
    else this.over = Math.max(0, this.over - dt * 2);

    const tensionShown = clamp(this.tension + this.over * 0.25, 0, 1);
    let stateText = '按住左键收线 · 鱼挣扎时松手';
    if (tensionShown > 0.82) stateText = '线快绷断了！赶紧松手';
    else if (st > 0) stateText = pressing ? '它在挣扎，硬拉会断线' : '顺势溜鱼 · 手感 +';
    else if (pressing) stateText = '稳住，慢慢收';
    ui.fightBar(true, f.name, this.progress, tensionShown, stateText);

    if (this.over > 0.7) {
      this._lose('线断了');
      return;
    }
    if (this.progress >= 1) {
      this._land();
      return;
    }
    if (this.progress <= 0) {
      this._lose('脱钩了');
      return;
    }

    // 浮标被拖走
    const pull = 0.25 + f.fight * 0.5;
    this.floatPos.x += Math.sin(time * 3.1) * pull * dt;
    this.floatPos.z += Math.cos(time * 2.4) * pull * dt;
    this.rod.setFloatPos(this.floatPos);
  }

  get locked() {
    return this.phase === PHASE.LANDED;
  }

  get inWater() {
    return [PHASE.WAITING, PHASE.BITE, PHASE.FIGHT].includes(this.phase);
  }
}
