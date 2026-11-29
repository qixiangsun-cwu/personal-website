import { FISH, RELICS, DISHES } from '../config.js';
import { ACTS, BADGES, WEATHERS, TRACKS } from '../game/Activities.js';
import { formatClock } from './utils.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

const $ = (s) => document.querySelector(s);

const TIME_SHORT = { dawn: '清晨', noon: '正午', dusk: '黄昏', night: '夜里' };
const TIME_CHAR = { dawn: '晨', noon: '午', dusk: '昏', night: '夜' };

/**
 * 所有 DOM 界面。
 * 左侧手记栏自带纸色底，白天夜里都能看清。
 */
export class UI {
  constructor() {
    this.el = {
      loader: $('#loader'),
      title: $('#title'),
      help: $('#help'),
      'xr-guide': $('#xr-guide'),
      catalog: $('#catalog'),
      cook: $('#cook'),
      letter: $('#letter'),
      ending: $('#ending'),
      pause: $('#pause'),
      hud: $('#hud'),
      side: $('#side'),
      sideLabel: $('#side-label'),
      sideClock: $('#side-clock'),
      sideDay: $('#side .st-day b'),
      sideNear: $('#side-near'),
      sideLog: $('#side-log'),
      sideRoom: $('#side-room'),
      keys: $('#keys'),
      goalFish: $('#goal-fish'),
      goalRelic: $('#goal-relic'),
      goalCreel: $('#goal-creel'),
      goalTip: $('#goal-tip'),
      hint: $('#hint'),
      toast: $('#toast'),
      fishGuide: $('#fish-guide'),
      boatHud: $('#boat-hud'),
      boatHudInfo: $('#boat-hud-info'),
      sideFish: $('#side-fish'),
      reticle: $('#reticle'),
      castBar: $('#cast-bar'),
      castFill: $('#cast-bar .track i'),
      fight: $('#fight'),
      fightName: $('#fight .fname'),
      fightFill: $('#fight .line i'),
      fightTension: $('#fight .ftension i'),
      bite: $('#bite-alert'),
      card: $('#catch-card'),
      cardName: $('#catch-card .cname'),
      cardInfo: $('#catch-card .cinfo'),
      cardNote: $('#catch-card .cnote'),
      catGrid: $('#cat-grid'),
      catSub: $('#cat-sub'),
      cookList: $('#cook-list'),
      cookTip: $('#cook-tip'),
      letterGlyph: $('#letter .glyph'),
      letterTitle: $('#letter h3'),
      letterText: $('#letter p'),
      endGlyph: $('#ending .glyph-big'),
      endTitle: $('#end-title'),
      endText: $('#end-text'),
      fade: $('#fade'),
      warm: $('#warm'),
      shutter: $('#shutter'),
      timebar: $('#timebar'),
      timeSlider: $('#time-slider'),
      tbClock: $('#tb-clock'),
      tbLabel: $('#tb-label'),
      tbAuto: $('#tb-auto'),
      tbWeather: $('#tb-weather-label'),
      actbar: $('#actbar'),
      activityNote: $('#activity-note'),
      noteTitle: $('#activity-note h3'),
      noteText: $('#activity-note p'),
      sideQuests: $('#side-quests'),
      goalProgress: $('#goal-progress'),
      goalBar: $('#goal-bar'),
      journal: $('#journal'),
      jBody: $('#j-body'),
      jAssets: $('#j-assets'),
      assetCanvas: $('#asset-canvas'),
      assetCaption: $('#asset-caption'),
      assetList: $('#asset-list'),
      endSummary: $('#end-summary'),
      titleSave: $('#title-save'),
      titleNote: $('#title-note'),
      btnStart: $('#btn-start'),
      btnNew: $('#btn-new'),
      pauseTip: $('#pause-tip'),
      bye: $('#bye'),
      byeSummary: $('#bye-summary')
    };

    this.layers = ['title', 'help', 'xr-guide', 'catalog', 'cook', 'letter', 'ending', 'pause', 'bye', 'loader', 'journal'];
    this._toastTimer = 0;
    this._hintTimer = 0;
    this.logs = [];
    this.tab = 'creel';
    this.jtab = 'today';
    this._warmTimer = 0;
    this.app = null;
    this.build = document.querySelector('meta[name="huxin-build"]')?.content || 'dev';
  }

  open(name) {
    const el = this.el[name];
    if (!el) return;
    el.classList.add('show');
    // 标题 / 结局 / 结束页是整屏纸色，其余是半透明暗底
    const full = ['title', 'ending', 'bye'].includes(name);
    el.classList.toggle('dim', !full && name !== 'loader');
    if (full) el.classList.add('solid');
    // 面板要用鼠标点，先把指针交还给系统（标题页本来就没有锁）
    if (name !== 'loader' && name !== 'title') {
      document.dispatchEvent(new CustomEvent('ui-open', { detail: name }));
    }
  }

  close(name) {
    this.el[name]?.classList.remove('show');
    if (!this.anyOpen()) document.dispatchEvent(new CustomEvent('ui-close', { detail: name }));
  }

  closeAll() {
    this.layers.forEach((n) => this.el[n]?.classList.remove('show'));
    document.dispatchEvent(new CustomEvent('ui-close', { detail: 'all' }));
  }

  anyOpen() {
    return this.layers.some((n) => n !== 'loader' && this.el[n]?.classList.contains('show'));
  }

  showHUD(on) {
    this.el.hud.classList.toggle('show', on);
    this.el.side.classList.toggle('show', on);
  }

  // ---------- 进入 / 退出 ----------
  /** 标题页：把本机存档与构建版本摆出来，两个浏览器为什么不一样一眼可见 */
  setTitle(app) {
    const st = app.state;
    const pr = app.activities?.progress?.() || { percent: 0 };
    const played = st.day > 1 || Object.keys(st.fish).length > 0 ||
      st.totalCaught > 0 || st.relics.length > 0 || Object.keys(st.acts || {}).length > 0;
    if (this.el.titleSave) {
      this.el.titleSave.innerHTML = played
        ? `本机存档 · 第 <b>${st.day}</b> 天　图鉴 <b>${Object.keys(st.fish).length}/8</b>　旧物 <b>${st.relics.length}/5</b>　旅程 <b>${pr.percent}%</b>`
        : '本机还没有留下记录。';
    }
    if (this.el.btnStart) this.el.btnStart.textContent = played ? '继 续 这 个 夏 天' : '坐 下 来';
    if (this.el.btnNew) this.el.btnNew.hidden = !played;
    if (this.el.titleNote) {
      // 构建版本用独立标签，让「两个浏览器是不是同一份代码」一眼可查；
      // 文本走 textContent，避免把 meta 内容拼进 innerHTML。
      const note = this.el.titleNote;
      note.textContent = '存档只存在当前浏览器里，换浏览器请用「导出存档 / 导入存档」';
      const tag = document.createElement('span');
      tag.className = 'build-tag';
      tag.textContent = `构建 ${this.build}`;
      note.appendChild(tag);
    }
  }

  setPauseTip(text) {
    if (this.el.pauseTip) this.el.pauseTip.textContent = text || '水面还在动。';
  }

  /** 结束页：一句话交代这一程留下了什么 */
  setByeSummary(app) {
    if (!this.el.byeSummary) return;
    const st = app.state;
    const pr = app.activities?.progress?.() || { percent: 0 };
    this.el.byeSummary.innerHTML = `第 <b>${st.day}</b> 天 · 图鉴 <b>${Object.keys(st.fish).length}/8</b> ·
      旧物 <b>${st.relics.length}/5</b> · 鱼篓 <b>${st.creel.length}</b> 条 · 旅程 <b>${pr.percent}%</b>`;
  }

  // ---------- 手记 ----------
  setClock(timeCfg, hour) {
    this.el.sideLabel.textContent = TIME_SHORT[timeCfg.key] || timeCfg.label;
    this.el.sideClock.textContent = formatClock(hour);
    this.el.side.dataset.time = timeCfg.key;
  }

  setDay(n) {
    this.el.sideDay.textContent = String(n);
  }

  /** 当前在哪个房间 */
  setRoom(name) {
    if (!this.el.sideRoom) return;
    this.el.sideRoom.textContent = name || '屋外';
    this.el.sideRoom.classList.toggle('indoors', !!name);
  }

  /** 底部快捷键条 */
  toggleKeysBar() {
    const el = this.el.keys;
    if (!el) return false;
    el.classList.toggle('off');
    return !el.classList.contains('off');
  }

  /** 刷新目标区 */
  setSide(state) {
    const got = Object.keys(state.fish).length;
    const relics = state.relics.length;
    this.el.goalFish.textContent = `${got} / ${FISH.length}`;
    this.el.goalRelic.textContent = `${relics} / ${RELICS.length}`;
    this.el.goalCreel.textContent = `${state.creel.length} 条`;

    let tip = '';
    const missing = FISH.filter((f) => !state.fish[f.id]);
    if (missing.length) {
      tip = `还有 ${missing.length} 种没见过`;
      const deep = missing.filter((f) => f.depth >= 12);
      if (deep.length && got >= 2) tip += ` · 深处有 ${deep.map((f) => f.name).join('、')}`;
    } else if (relics < RELICS.length) {
      tip = `湖里还有 ${RELICS.length - relics} 件东西`;
    } else {
      tip = '都见过了。可以只是坐着';
    }
    this.el.goalTip.textContent = tip;

    // 今日委托与旅程进度
    const a = this.app?.activities;
    if (a) {
      const qs = a.quests();
      this.el.sideQuests.innerHTML = qs.map((q) => `
        <div class="quest-line${q.done ? ' done' : ''}">
          <span class="qbox">${q.done ? '✓' : ''}</span>
          <span>${q.text}</span>
          <span class="qnum">${q.cur}/${q.target}</span>
        </div>`).join('');
      const pr = a.progress();
      this.el.goalProgress.textContent = `${pr.percent}%`;
      this.el.goalBar.style.width = `${pr.percent}%`;
      this.setSideFish(this.app);
    }
  }

  /** 手边能做什么 */
  setNear(info) {
    const el = this.el.sideNear;
    if (!info) {
      el.className = 'near-none';
      el.innerHTML = '往西走，木屋在岸上';
      return;
    }
    if (info.plain) {
      el.className = 'near-none';
      el.innerHTML = info.plain;
      return;
    }
    el.className = 'near-on';
    const key = info.key || 'E';
    const wide = key.length > 1 ? ' wide' : '';
    el.innerHTML = `<span class="nkey${wide}">${key}</span><span class="nlabel">${info.label}</span><span class="nhint">${info.hint}</span>`;
  }

  log(text) {
    if (!text) return;
    const d = new Date();
    const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    this.logs.unshift({ t, text });
    if (this.logs.length > 7) this.logs.pop();
    this.el.sideLog.innerHTML = this.logs
      .map((l, i) => `<li class="${i === 0 ? 'fresh' : ''}"><span>${l.t}</span>${l.text}</li>`)
      .join('');
  }

  toggleSide() {
    this.el.side.classList.toggle('collapsed');
    return !this.el.side.classList.contains('collapsed');
  }

  // ---------- 提示 ----------
  hint(text, dur = 0) {
    const h = this.el.hint;
    if (!text) { h.classList.remove('on'); return; }
    h.textContent = text;
    h.classList.add('on');
    this._hintTimer = dur;
  }

  toast(text, dur = 2.0) {
    const t = this.el.toast;
    t.textContent = text;
    t.classList.add('on');
    this._toastTimer = dur;
  }

  reticle(on) {
    this.el.reticle.classList.toggle('on', on);
  }

  castBar(on, power = 0) {
    this.el.castBar.classList.toggle('on', on);
    if (on) this.el.castFill.style.width = `${Math.round(power * 100)}%`;
    if (on) this.el.castBar.classList.toggle('sweet-now', power >= 0.72 && power <= 0.88);
  }

  fightBar(on, name = '', progress = 0, tension = 0, stateText = '') {
    this.el.fight.classList.toggle('on', on);
    if (!on) return;
    this.el.fightName.textContent = name;
    this.el.fightFill.style.width = `${Math.round(progress * 100)}%`;
    this.el.fightTension.style.width = `${Math.round(tension * 100)}%`;
    this.el.fightTension.style.background =
      tension > 0.78 ? '#e8765c' : tension > 0.5 ? '#ffd9a0' : '#9fe0c8';
    const line = this.el.fight.querySelector('.hintline');
    if (line) line.textContent = stateText || '按住左键收线 · 鱼挣扎时松手';
  }

  /** 钓鱼流程步骤条：把七个状态压成五步，玩家随时知道下一步做什么 */
  setFishingGuide(phase, info = '') {
    const el = this.el.fishGuide;
    if (!el) return;
    const on = !!phase && phase !== 'idle';
    el.classList.toggle('on', on);
    if (!on) return;
    const idx = { charge: 0, casting: 0, waiting: 1, bite: 2, fight: 3, landed: 4 }[phase] ?? 0;
    el.querySelectorAll('[data-step]').forEach((n, i) => {
      n.classList.toggle('cur', i === idx);
      n.classList.toggle('done', i < idx);
    });
    const infoEl = el.querySelector('.fg-info');
    if (infoEl) infoEl.textContent = info;
  }

  /** 划船中的操作条 */
  setBoatHUD(on, text = '') {
    if (!this.el.boatHud) return;
    this.el.boatHud.classList.toggle('on', !!on);
    if (text && this.el.boatHudInfo) this.el.boatHudInfo.textContent = text;
  }

  /** 左侧「此刻鱼情」：把时段 / 鱼种 / 加成直接摆在当前目标下面 */
  setSideFish(app) {
    const el = this.el.sideFish;
    if (!el || !app) return;
    const st = app.state;
    const pool = FISH.filter((f) => f.times.includes(st.timeKey));
    const mods = app.activities?.fishingMods?.() || {};
    const bits = [];
    if (mods.chum) bits.push('撒饵 · 咬钩更快');
    if (mods.boat) bits.push('湖心 · 深水');
    if (st.weather && st.weather !== 'clear') bits.push(WEATHERS[st.weather]?.name || '');
    if (st.readNotes) bits.push('读过笔记');
    const names = pool.length ? pool.map((f) => f.name).join('、') : '暂无';
    el.innerHTML = `<div class="sf-line"><b>${TIME_SHORT[st.timeKey] || ''}</b>　${esc(names)}</div>
      <div class="sf-line sf-dim">${bits.length ? esc(bits.join(' · ')) : '鱼情如常'}　·　抛得越远越够得到深处</div>`;
  }

  biteAlert(on) {
    this.el.bite.classList.toggle('on', on);
  }

  catchCard(data, on) {
    this.el.card.classList.toggle('on', on);
    if (!on || !data) return;
    this.el.cardName.textContent = data.name;
    this.el.cardInfo.textContent = data.info;
    this.el.cardNote.textContent = data.note || '';
    const badge = this.el.card.querySelector('.cbadge');
    if (badge) {
      badge.textContent = data.badge || '';
      badge.classList.toggle('on', !!data.badge);
    }
  }

  letter(relic, on) {
    this.el.letter.classList.toggle('show', on);
    this.el.letter.classList.toggle('dim', on);
    if (!on || !relic) return;
    this.el.letterGlyph.textContent = relic.glyph;
    this.el.letterTitle.textContent = relic.name;
    this.el.letterText.textContent = relic.text;
  }

  ending(title, text, glyph = '终') {
    this.el.endGlyph.textContent = glyph;
    this.el.endTitle.textContent = title;
    this.el.endText.textContent = text;
    this.open('ending');
  }

  /** 睡觉/过场：整屏淡出 */
  fade(on) {
    this.el.fade.classList.remove('quick');
    this.el.fade.classList.toggle('on', on);
  }

  /** 穿门：快一点的黑场 */
  blink(on) {
    const f = this.el.fade;
    f.classList.add('quick');
    f.classList.toggle('on', on);
    if (!on) setTimeout(() => f.classList.remove('quick'), 260);
  }

  /** 吃饭/做饭：暖一下 */
  flashWarm(strength = 1) {
    this.el.warm.style.opacity = String(0.55 * strength);
    this._warmTimer = 1.6;
  }

  // ---------- 渔获 / 图鉴 ----------
  renderCatalog(state, tab = 'creel') {
    this.tab = tab;
    const grid = this.el.catGrid;
    document.querySelectorAll('.cat-tabs button[data-tab]').forEach((b) => {
      b.classList.toggle('on', b.dataset.tab === tab);
    });
    grid.className = tab === 'creel' ? 'creel' : '';

    if (tab === 'creel') {
      const items = state.creel || [];
      const totalW = items.reduce((a, c) => a + (c.weight || 0), 0);
      this.el.catSub.innerHTML = items.length
        ? `鱼篓里 ${items.length} 条，共 ${totalW.toFixed(2)} kg。点「放生」把它还回湖里。`
        : '鱼篓是空的。钓上来的鱼会放在这里。';
      grid.innerHTML = items.map((c) => {
        const t = FISH.find((f) => f.id === c.id);
        if (!t) return '';
        const stars = '●'.repeat(t.rarity) + '○'.repeat(4 - t.rarity);
        return `<div class="creel-item">
          <div class="ci-l">
            <div class="ci-name">${t.name}<span class="ci-rarity">${stars}</span></div>
            <div class="ci-meta">${c.len.toFixed(2)} m · ${c.weight.toFixed(2)} kg · ${TIME_SHORT[c.timeKey] || ''}</div>
          </div>
          <button class="mini" data-release="${c.uid}">放生</button>
        </div>`;
      }).join('');
      if (!items.length) {
        grid.innerHTML = '<div class="creel-empty">空的。出去钓两条。</div>';
      }
      return;
    }

    if (tab === 'fish') {
      const got = Object.keys(state.fish).length;
      this.el.catSub.textContent = `已见 ${got} / ${FISH.length} 种。抛得越远，越够得到深处的鱼。`;
      grid.innerHTML = FISH.map((f) => {
        const g = state.fish[f.id];
        const stars = '●'.repeat(f.rarity) + '○'.repeat(4 - f.rarity);
        if (!g) {
          return `<div class="cat-item locked">
            <div class="ci-name">？？<span class="ci-rarity">${stars}</span></div>
            <div class="ci-meta">${f.times.map((t) => TIME_CHAR[t]).join(' · ')} · 至少 ${f.depth} 米</div>
          </div>`;
        }
        return `<div class="cat-item">
          <div class="ci-name">${f.name}<span class="ci-rarity">${stars}</span></div>
          <div class="ci-meta">最大 ${g.max.toFixed(2)} m · 共 ${g.count} 条</div>
          <div class="ci-note">${f.note}</div>
        </div>`;
      }).join('');
      return;
    }

    const got = state.relics.length;
    this.el.catSub.textContent = `已捞到 ${got} / ${RELICS.length} 件。它们都在这片湖里。`;
    grid.innerHTML = RELICS.map((r) => {
      const has = state.relics.includes(r.id);
      if (!has) {
        return `<div class="cat-item locked relic">
          <div class="ci-name">？？</div>
          <div class="ci-meta">还在水里</div>
        </div>`;
      }
      return `<div class="cat-item relic">
        <div class="ci-name">${r.name}</div>
        <div class="ci-meta">${r.glyph}</div>
        <div class="ci-note">${r.text.split('\n')[0]}</div>
      </div>`;
    }).join('');
  }

  setCatalogTab(tab) {
    this.tab = tab;
    document.querySelectorAll('.cat-tabs button[data-tab]').forEach((b) => {
      b.classList.toggle('on', b.dataset.tab === tab);
    });
  }

  // ---------- 灶台 ----------
  renderCook(state) {
    const items = state.creel || [];
    if (!items.length) {
      this.el.cookTip.textContent = '鱼篓是空的。先去钓一条，再来生火。';
      this.el.cookList.innerHTML = '<div class="creel-empty">空锅。</div>';
      return;
    }
    this.el.cookTip.textContent = '火已经生起来了。挑一条鱼下锅。';
    this.el.cookList.innerHTML = items.map((c) => {
      const t = FISH.find((f) => f.id === c.id);
      if (!t) return '';
      const dish = DISHES[c.id];
      const refuse = dish?.refuse;
      return `<button class="cook-item${refuse ? ' refuse' : ''}" data-cook="${c.uid}">
        <span class="ci-name">${t.name}</span>
        <span class="ci-meta">${c.len.toFixed(2)} m</span>
        <span class="ci-dish">${refuse ? '不下锅' : dish ? dish.name : '清炖'}</span>
      </button>`;
    }).join('');
  }

  // ---------- 时间与天气 ----------
  setTimeUI(time, dragging = false) {
    if (!dragging && this.el.timeSlider) this.el.timeSlider.value = String(time.hour);
    if (this.el.tbClock) this.el.tbClock.textContent = time.clock;
    if (this.el.tbLabel) this.el.tbLabel.textContent = time.label;
    if (this.el.tbAuto) {
      this.el.tbAuto.textContent = time.speed > 0 ? `自动 · ${time.speed}×` : '已暂停 · 手动';
      this.el.tbAuto.classList.toggle('on', time.speed > 0);
    }
  }

  setSideClock(clock, label) {
    if (this.el.sideClock) this.el.sideClock.textContent = clock;
    if (this.el.sideLabel) this.el.sideLabel.textContent = label;
  }

  setWeatherUI(name) {
    if (this.el.tbWeather) this.el.tbWeather.textContent = name || '晴';
  }

  setActBar(on) {
    this.el.actbar?.classList.toggle('off', !on);
    const b = document.querySelector('#ab-toggle');
    if (b) b.textContent = on ? '−' : '+';
    return on;
  }

  // ---------- 活动结果卡 ----------
  /** 按键后的说明卡：短停留，不挡鼠标；点任意处 / 任意键也能立刻收起 */
  showActivityNote(data) {
    if (!data?.ok || !data.title) return;
    this.el.noteTitle.textContent = data.title;
    this.el.noteText.textContent = data.text || '';
    this.el.activityNote.classList.add('on');
    this._noteTimer = Math.max(0.8, Math.min(4, data.dur ?? 2.2));
  }

  hideActivityNote() {
    this.el.activityNote?.classList.remove('on');
    this._noteTimer = 0;
  }

  flashPhoto() {
    const s = this.el.shutter;
    if (!s) return;
    s.classList.add('on');
    setTimeout(() => s.classList.remove('on'), 90);
  }

  // ---------- 湖畔手记 ----------
  renderJournal(app, tab = 'today') {
    this.jtab = tab;
    document.querySelectorAll('#j-tabs button').forEach((b) => {
      b.classList.toggle('on', b.dataset.jtab === tab);
    });
    const isAssets = tab === 'assets';
    this.el.jBody.hidden = isAssets;
    this.el.jAssets.hidden = !isAssets;
    if (isAssets) { this.renderAssetList(app, this._assetSel); return; }

    const st = app.state, a = app.activities;
    const pr = a.progress();
    let html = '';

    if (tab === 'today') {
      html += `<div class="j-progress"><b>${pr.percent}%</b><span>旅程完成度 · 已收集 ${pr.cur} / ${pr.total}</span></div>`;
      html += `<div class="j-sec"><h3>第 ${st.day} 天 · 木牌上的三件事</h3>`;
      html += a.quests().map((q) => `
        <div class="j-line"><b>${q.done ? '✓' : '○'}</b> &nbsp;${esc(q.text)}
          <span style="float:right;color:var(--ink-3)">${q.cur} / ${q.target}</span></div>`).join('');
      html += '</div>';
      const track = TRACKS.find((t) => t.id === st.track) || TRACKS[0];
      html += `<div class="j-sec"><h3>此刻</h3>
        <div class="j-line">时辰 <b>${esc(app.time.clock)} · ${esc(app.time.label)}</b>　天气 <b>${esc(WEATHERS[st.weather]?.name || '晴')}</b>　唱片 <b>${esc(track.name)}</b></div>
        <div class="j-line">地方 <b>${esc(app.props?.inBoat ? '湖心 · 船上' : app.house.roomAt(app.player.pos) || (app.player.pos.z <= 9 ? '码头' : '岸上'))}</b>　鱼篓 <b>${st.creel.length} 条</b>　印记 <b>${st.badges.length} 枚</b></div>
        <div class="j-line">${esc(WEATHERS[st.weather]?.desc || '')}</div></div>`;
      const done = Object.entries(st.today || {}).filter(([, n]) => n > 0);
      html += `<div class="j-sec"><h3>今天做过</h3>`;
      html += done.length
        ? done.map(([id, n]) => {
          const def = ACTS.find((x) => x.id === id);
          return `<div class="j-line">${esc(def?.name || id)} · <b>${n}</b> 次</div>`;
        }).join('')
        : '<div class="j-line">还没做什么。出去走走吧。</div>';
      html += '</div>';
    }

    if (tab === 'acts') {
      html += `<div class="j-sec"><h3>${ACTS.length} 种可做的小事 · 已体验 ${Object.keys(st.acts || {}).length} 种</h3><div class="j-grid">`;
      html += ACTS.map((x) => {
        const n = st.acts[x.id] || 0;
        return `<div class="j-card${n ? '' : ' locked'}"><b>${esc(x.name)}<span class="jc-tag">${n ? n + ' 次' : '没试过'}</span></b>
          <div class="jc-meta">按键 ${esc(x.key)}</div><p>${esc(x.desc)}</p></div>`;
      }).join('');
      html += '</div></div>';
    }

    if (tab === 'album') {
      const al = st.albums;
      html += `<div class="j-sec"><h3>明信片 · ${al.photos.length} 张</h3><div class="j-grid">`;
      html += al.photos.length ? al.photos.slice(0, 12).map((p) => `
        <div class="j-card"><b>${esc(p.place)}</b><div class="jc-meta">第 ${p.day} 天 · ${esc(p.label)} ${esc(p.hour)} · ${esc(p.weather)}</div>
        <p>${esc(p.line)}</p></div>`).join('') : '<div class="j-line">相册还是空的。按 P 拍一张。</div>';
      html += '</div></div>';
      html += `<div class="j-sec"><h3>认得的星座 · ${al.stars.length}</h3><div class="j-line">${al.stars.length ? al.stars.map(esc).join(' · ') : '夜里按 O，去观星镜那儿看看'}</div></div>`;
      html += `<div class="j-sec"><h3>放走的愿望 · ${al.wishes.length}</h3>`;
      html += al.wishes.length ? al.wishes.map((w) => `<div class="j-line">第 ${w.day} 天 ${esc(w.hour)}　${esc(w.text)}</div>`).join('') : '<div class="j-line">还没有。夜里按 K。</div>';
      html += '</div>';
      html += `<div class="j-sec"><h3>采集簿</h3><div class="j-line">野花 <b>${st.gather.flower || 0}</b> 朵　白菜 <b>${st.gather.cabbage || 0}</b> 棵　打水漂最好 <b>${st.skipBest || 0}</b> 下　划船 <b>${st.boatRides || 0}</b> 次</div></div>`;
    }

    if (tab === 'badges') {
      html += `<div class="j-sec"><h3>湖心印记 · ${st.badges.length} / ${BADGES.length}</h3><div class="j-grid">`;
      html += BADGES.map((b) => {
        const got = st.badges.includes(b.id);
        return `<div class="j-card${got ? '' : ' locked'}"><b>${got ? '◆' : '◇'} ${esc(b.name)}</b><p>${esc(b.desc)}</p></div>`;
      }).join('');
      html += '</div></div>';
      html += `<div class="j-sec"><h3>旅程</h3>`;
      html += pr.parts.map((p) => `<div class="j-line">${esc(p.name)}　<b>${Math.min(p.cur, p.total)} / ${p.total}</b></div>`).join('');
      html += '</div>';
    }

    this.el.jBody.innerHTML = html;
  }

  renderAssetList(app, selectedId) {
    const lib = app.library;
    if (!lib) return;
    const s = lib.stats;
    const st = app.state;
    const head = `<div class="asset-stats">标准 glTF 2.0 二进制模型 · 已载入 <b>${s.loaded}/${s.total}</b> 件 · 共 <b>${s.triangles}</b> 三角面<br>
      模型按各自该在的地方摆在湖面、码头、菜园与屋里，也可以在面板里转着看。已看过 ${st.assetsSeen.length} 件。${s.errors.length ? '<br>载入提示：' + esc(s.errors.join('；')) : ''}</div>`;
    this.el.assetList.innerHTML = head + lib.models.map((m) => `
      <button class="asset-row${m.id === selectedId ? ' on' : ''}" data-asset="${esc(m.id)}">
        <span><b>${esc(m.name)}</b> <span class="ar-cat">${esc(m.cat)}</span><span class="ar-tri">${m.triangles} 面</span>
        <small>${esc(m.desc)}</small></span>
      </button>`).join('');
  }

  setAssetCaption(info) {
    if (!this.el.assetCaption) return;
    this.el.assetCaption.textContent = info
      ? `${info.name} · ${info.cat} · ${info.parts} 个部件 · ${info.triangles} 三角面　｜　拖动旋转 · 滚轮缩放`
      : '拖动旋转 · 滚轮缩放';
  }

  setEndingSummary(app) {
    const pr = app.activities.progress();
    const st = app.state;
    this.el.endSummary.innerHTML = `这个夏天：图鉴 <b>${Object.keys(st.fish).length}/8</b> · 旧物 <b>${st.relics.length}/5</b> ·
      明信片 <b>${st.albums.photos.length}</b> 张 · 体验 <b>${Object.keys(st.acts).length}</b> 种活动 ·
      印记 <b>${st.badges.length}/10</b> 枚 · 旅程完成度 <b>${pr.percent}%</b> · 一共 <b>${st.day}</b> 天。`;
  }

  update(dt) {
    if (this._noteTimer > 0) {
      this._noteTimer -= dt;
      if (this._noteTimer <= 0) this.hideActivityNote();
    }
    if (this._toastTimer > 0) {
      this._toastTimer -= dt;
      if (this._toastTimer <= 0) this.el.toast.classList.remove('on');
    }
    if (this._hintTimer > 0) {
      this._hintTimer -= dt;
      if (this._hintTimer <= 0) this.el.hint.classList.remove('on');
    }
    if (this._warmTimer > 0) {
      this._warmTimer -= dt;
      const k = Math.max(0, this._warmTimer / 1.6);
      this.el.warm.style.opacity = String(0.55 * k * k);
      if (this._warmTimer <= 0) this.el.warm.style.opacity = '0';
    }
  }
}
