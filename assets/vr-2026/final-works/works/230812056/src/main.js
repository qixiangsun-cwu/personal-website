import * as THREE from 'three';
import { Engine } from './core/Engine.js';
import { Input } from './core/Input.js';
import { Player } from './core/Player.js';
import { UI } from './core/UI.js';
import { Audio } from './core/Audio.js';
import { Store } from './core/Store.js';
import { VR } from './core/VR.js';
import { noise1, toNDC } from './core/utils.js';
import { TIMES, TIME_ORDER, WORLD, FISH, RELICS, DISHES, HOUSE } from './config.js';
import { Lake } from './world/Lake.js';
import { Sky } from './world/Sky.js';
import { Scenery } from './world/Scenery.js';
import { House } from './world/House.js';
import { FishSchool } from './world/Fish.js';
import { Rod } from './world/Rod.js';
import { Fishing } from './game/Fishing.js';
import { Interact } from './game/Interact.js';
import { TimeSystem, SPEEDS } from './core/TimeSystem.js';
import { AssetLibrary, AssetViewer } from './core/Assets.js';
import { Props } from './world/Props.js';
import { Activities, WEATHERS } from './game/Activities.js';

// 资源版本标记：与 index.html 的内联自检配合，识别「旧版脚本被缓存」的情形
window.__huxinJs = '4.2';

const DREAMS = [
  '梦里有一条看不见的船从湖心划过去。',
  '你听见雨落在瓦上，醒了还是晴天。',
  '有人在水边叫你的名字，回头没有人。',
  '你梦见自己很小，坐在码头边，脚够不到水面。',
  '梦里那间储物间的门开着。'
];

class App {
  constructor() {
    this.canvas = document.querySelector('#stage');
    this.engine = new Engine(this.canvas);
    this.scene = this.engine.scene;
    this.camera = this.engine.camera;

    this.scene.add(this.camera);
    this.camera.position.set(0, 2.2, WORLD.dock.z);

    this.input = new Input(this.canvas);
    this.ui = new UI();
    this.ui.app = this;
    this.audio = new Audio();
    this.store = new Store();
    this.state = this.store.data;

    this.locked = false;
    this.paused = false;
    this.mouseFree = false;      // 光标已交还系统：此时 HUD 可以直接点
    this.started = false;
    this.sleeping = false;
    this.moving = false;
    // 进入 / 退出流程：boot → title → playing ⇄ paused → ending / bye
    this.screen = 'boot';
    this._intentionalUnlock = false;
    this._wasLocked = false;     // 区分「Esc 解除锁定」与「浏览器压根没给锁」
    this._lockErrorAt = -1e9;    // 最近一次「浏览器拒绝锁」的时间
    this.timeElapsed = 0;
    this._visualT = 0;
    this._saveT = 0;
    this._hoverDoor = null;
    this.ray = new THREE.Raycaster();

    // 连续时间（0–24 小时），替代原来的四档跳变
    this.time = new TimeSystem(
      Number.isFinite(this.state.timeHour) ? this.state.timeHour : TIMES[this.state.timeKey].hour
    );
    this._timeIndex = TIME_ORDER.indexOf(this.time.key);

    this._lights();
    this._world();

    this.player = new Player(this.camera);
    this.player.pos.set(0, WORLD.dock.height, 4.4);
    this.player.yaw = 0;
    this.player.apply();

    this.house = new House(this.scene, this.player, this);
    // 把存档里屋子的状态接回来
    this.house.lightsOn = this.state.lightsOn !== false;
    this.house.windowOpen = this.state.windowOpen !== false;
    this.house.setBookGlow(!!this.state.readNotes);
    this.house.setChestOpen(!!this.state.openedStorage);
    this.scenery.registerSolids(this.player);

    this.rod = new Rod(this.camera, this.scene);
    this.fishing = new Fishing(this);

    // 活动系统 / 模型资产库 / 场景物件
    this.activities = new Activities(this);
    this.library = new AssetLibrary();
    this.props = new Props(this, this.library);
    this.assetViewer = null;
    this._assetSel = null;
    this.interact = new Interact(this, () => [
      ...this.house.points,
      ...(this.props?.points || [])
    ]);

    this._events();

    this.vr = new VR(this);
    this.vr.init();

    this.clock = new THREE.Clock();
    this.syncTime(true);
    this.refreshSide();
    this.ui.setDay(this.state.day);
    this.ui.setActBar(true);

    this.engine.renderer.setAnimationLoop(() => this._loop());

    window.__app = this;
    window.__THREE = THREE;
    window.__CFG = { FISH, RELICS, DISHES, TIMES, WEATHERS, SPEEDS };

    // 外部 glTF 模型资产：异步载入，失败也不影响主场景
    this.library.init().then(() => {
      try {
        this.props.build();
        this.applyWeather();
        this.refreshSide();
        this.ui.toast(`模型资产已载入 ${this.library.stats.loaded} 件`, 2.6);
      } catch (e) {
        console.warn('模型布置失败', e);
      }
    }).catch((e) => console.warn('模型资产载入失败', e));

    // 标题页是整屏不透明的纸色遮罩，本来就盖住画布，不需要等 3D 首帧。
    // 软件渲染 / 集成显卡首次编译着色器可能要 5~8 秒，这段时间 rAF 和
    // setTimeout 都会被饿死；原来的 700ms 定时器实测要 7.5 秒才执行，
    // 页面就一直停在「正在等风停…」，看着像点了启动没反应。
    // 构造完成就直接放行：按钮立刻可点，3D 在遮罩后面慢慢准备。
    this._bootRevealed = false;
    const reveal = () => {
      if (this._bootRevealed) return;
      this._bootRevealed = true;
      this.ui.close('loader');
      // VR 可能在标题出现前就自动开局，这时只收加载层，别把状态抢回标题页
      if (this.screen === 'boot') {
        this.screen = 'title';
        this.ui.setTitle(this);
        this.ui.open('title');
        this.ui.showHUD(false);
      }
    };
    this._revealTitle = reveal;
    reveal();
  }

  // ---------- 光照 ----------
  _lights() {
    this.hemi = new THREE.HemisphereLight(0xbcd6e2, 0x5a5a44, 1.0);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffe6c4, 1.8);
    this.sun.position.set(-40, 34, -70);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const c = this.sun.shadow.camera;
    c.left = -30; c.right = 30; c.top = 30; c.bottom = -30;
    c.near = 1; c.far = 190;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.03;
    this.sun.target.position.set(-3, 1, 10);
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.fill = new THREE.DirectionalLight(0xbfd4e0, 0.25);
    this.fill.position.set(30, 18, 40);
    this.scene.add(this.fill);
  }

  // ---------- 世界 ----------
  _world() {
    this.sky = new Sky();
    this.scene.add(this.sky.mesh);

    this.lake = new Lake();
    this.scene.add(this.lake.mesh);

    this.scenery = new Scenery(this.scene);

    this.school = new FishSchool(this.scene);
    this.school.reset(this.state.timeKey);
  }

  // ---------- 连续时间 ----------
  /** 把当前时间的一份插值配置应用到所有视觉模块（纯视觉，不写存档） */
  applyVisuals(cfg, instant = false) {
    this.sky.setTimeOfDay(cfg);
    this.lake.setTimeOfDay(cfg);
    this.scenery.setTimeOfDay(cfg);
    if (this.house) this.house.setTimeOfDay(cfg);
    if (this.props) this.props.setTimeOfDay?.(cfg);

    this.hemi.color.set(cfg.ambient);
    this.hemi.groundColor.set(
      new THREE.Color(0x5a5a44).lerp(new THREE.Color(0x1c2230), cfg.night).getHex()
    );
    this.hemi.intensity = 1.0 + 0.25 * (1 - cfg.night) - 0.75 * cfg.night;

    this.sun.color.set(cfg.sun.color);
    this.sun.intensity = cfg.sun.intensity;
    const p = cfg.sun.pos;
    this.sun.position.set(p[0], Math.max(8, p[1]), p[2]);
    this.fill.intensity = 0.25 - 0.13 * cfg.night;

    this.engine.setBloom(cfg.bloom, cfg.bloomThreshold);
    this._applyWeatherOverlay(cfg, instant);
    this._timeIndex = TIME_ORDER.indexOf(cfg.key);
  }

  /** 天气叠加：雾、曝光、云量 */
  _applyWeatherOverlay(cfg, instant = false) {
    const w = WEATHERS[this.state.weather] || WEATHERS.clear;
    this.engine.setFog(cfg.fog.color, cfg.fog.density * w.fog);
    this.engine.setExposure(cfg.exposure * w.exposure, instant);
    if (this.sky?.uniforms?.uCloud) {
      this.sky.uniforms.uCloud.value = Math.min(1, (0.44 - 0.14 * cfg.night) * w.cloud);
    }
  }

  /** 时间同步：视觉 + 时段相关的状态（鱼群、音景、存档） */
  syncTime(visuals = true) {
    const cfg = this.time.sample();
    this._cfg = cfg;
    if (cfg.key !== this.state.timeKey) {
      this.state.timeKey = cfg.key;
      this._timeIndex = TIME_ORDER.indexOf(cfg.key);
      this.school?.reset(cfg.key);
      this.audio.setTimeOfDay(cfg.key);
      this.ui.setSideFish(this);
    }
    if (visuals) this.applyVisuals(cfg, false);
    this.state.timeHour = this.time.hour;
    this.ui.setTimeUI(this.time, this.time.dragging);
    this.ui.setSideClock(this.time.clock, this.time.label);
    this.house?.setClock?.(this.time.hour);
  }

  /** 四档跳转 / 睡觉 / T 键 / VR X 键都走这里 */
  applyTime(key, instant = false) {
    if (!TIMES[key]) return;
    this.time.setHour(TIMES[key].hour);
    this.state.timeKey = this.time.key;
    this.school?.reset(this.time.key);
    this.audio.setTimeOfDay(this.time.key);
    this.syncTime(true);
    if (instant) this.engine.setExposure(this.time.sample().exposure, true);
    this.timeElapsed = 0;
    this.refreshSide();
    this.store.save();
  }

  nextTime() {
    this.time.setHour(this.time.nextHour());
    this.audio.setTimeOfDay(this.time.key);
    this.syncTime(true);
    this.ui.toast(`${this.time.label}了 · ${this.time.clock}`, 2);
    this.audio.tick();
    this.refreshSide();
    this.store.save();
  }

  /** 滑动条拖动 */
  setHourBySlider(h, dragging = true) {
    this.time.dragging = dragging;
    this.time.setHour(h);
    this.activities.noteHour(h);
    this.syncTime(true);
    this.ui.setWeatherUI(WEATHERS[this.state.weather]?.name || '晴');
  }

  applyWeather() {
    const cfg = this.time.sample();
    this._applyWeatherOverlay(cfg, false);
    this.props?.setWeather(this.state.weather);
    this.ui.setWeatherUI(WEATHERS[this.state.weather]?.name || '晴');
    this.refreshSide();
    this.store.save();
  }

  // ---------- 事件 ----------
  _events() {
    // 左键分两种用法：
    //   在水边、竿在手 → 抛竿 / 提竿 / 收线
    //   离开水边（屋里、路上）→ 用眼前的东西：点门就过去，点灶台就做饭
    this.input.on('leftdown', (e) => {
      if (!this.started || this.paused) return;
      // 说明卡还开着：这一下只负责把它收起来，不顺手抛竿
      if (this._noteSwallow) { this._noteSwallow = false; return; }

      // 自由模式下点一下画面 = 收回鼠标，这一下不抛竿、不交互
      if (this.mouseFree) { this.setMouseFree(false); return; }

      // 鼠标还没被接管时，第一下点击只负责把指针收进来
      if (!this.input.locked && this.input.lockSupported && !this.ui.anyOpen() &&
          !this.sleeping && !this.moving) {
        this.input.requestLock();
        return;
      }

      if (this.worldClick(e)) return;
      this.fishing.onLeftDown();
    });
    this.input.on('leftup', () => this.fishing.onLeftUp());
    this.input.on('rightdown', () => this.fishing.onRightDown());

    // 点任意处（含面板空白处）收起活动说明卡；点在画面上时只收卡、不抛竿
    document.addEventListener('pointerdown', (e) => {
      if (!this.ui.el.activityNote.classList.contains('on')) return;
      this.ui.hideActivityNote();
      if (e.target === this.canvas) this._noteSwallow = true;
    }, true);

    // 开面板就把鼠标交还给系统，关掉再收回来
    document.addEventListener('ui-open', () => this.releasePointer());
    document.addEventListener('ui-close', () => {
      if (this.mouseFree || this.vr?.active) return;   // 自由模式 / 头显里都不收回鼠标
      if (this.started && !this.paused && !this.sleeping && !this.moving &&
          !this.ui.anyOpen()) this.input.requestLock();
    });
    this.input.on('lockerror', () => { this._lockErrorAt = performance.now(); });
    this.input.on('lockchange', (on) => {
      const wasLocked = this._wasLocked;
      this._wasLocked = on;
      if (on) {
        // 重新接管鼠标：上一次「主动解锁 → 重锁」流程结束，标记归零
        clearTimeout(this._autoPauseTimer);
        this._intentionalUnlock = false;
        return;
      }
      this.ui.hint('', 0);
      // 浏览器把 Esc 留给「解除指针锁定」，通常不派发 keydown。
      // 排除三类假信号：主动 exitLock、pointerlockerror、本来就没锁过。
      const byUser = !this._intentionalUnlock && wasLocked &&
        performance.now() - this._lockErrorAt > 500;
      this._intentionalUnlock = false;
      clearTimeout(this._autoPauseTimer);
      if (!byUser) return;
      // 延迟确认：主动解锁往往很快又会重新锁上（关面板 / 拖完时间条）。
      // 300ms 后仍没锁、也没有面板，才认定是玩家真的按了 Esc。
      this._autoPauseTimer = setTimeout(() => {
        if (this.started && !this.paused && !this.sleeping && !this.moving &&
            !this.ui.anyOpen() && !this.vr?.active && !this.input.locked) {
          this.pauseGame('pointerlock');
        }
      }, 300);
    });

    this.input.on('keydown', (e) => {
      if (!this.started || this.sleeping) return;

      // 旧物信 / 屋里的文字：任意键收起，且必定恢复输入（见 closeLetter）
      if (this.ui.el.letter.classList.contains('show')) {
        this.closeLetter();
        return;
      }
      // 活动说明卡：按任意键立刻收起，不挡操作
      if (this.ui.el.activityNote.classList.contains('on')) this.ui.hideActivityNote();

      // 鱼上岸：键盘也能收下 / 放生，不用非得点鼠标
      if (this.fishing.phase === 'landed') {
        if (e.code === 'Enter' || e.code === 'NumpadEnter') {
          e.preventDefault(); this.fishing.resolveCatch(true); return;
        }
        if (e.code === 'Backspace') {
          e.preventDefault(); this.fishing.resolveCatch(false); return;
        }
      }

      // 放出 / 收回鼠标。指针锁定时浏览器把所有鼠标事件派给 canvas，
      // 时辰条、活动栏、左侧手记在 DOM 上再正常也收不到点击。
      if (e.code === 'KeyX') {
        if (this.paused) return;
        e.preventDefault();
        this.toggleMouseFree();
        return;
      }

      if (e.code === 'Escape') {
        // 指针锁被 Esc 解除时 lockchange 已经暂停过了，别让随后的 keydown 又把它恢复
        if (performance.now() < (this._escIgnoreUntil || 0)) return;
        this.togglePause();
        return;
      }
      if (this.ui.anyOpen() && !['Tab', 'KeyJ', 'Escape'].includes(e.code)) return;

      switch (e.code) {
        case 'Tab':
          e.preventDefault();
          this.toggleCatalog();
          break;
        case 'KeyE': {
          if (this.fishing.phase !== 'idle') break;
          if (!this.interact.trigger()) this.ui.toast('这里没什么可用的', 1.5);
          break;
        }
        case 'KeyV': {
          const on = this.ui.toggleSide();
          this.ui.toast(on ? '手记打开' : '手记收起', 1.2);
          break;
        }
        case 'KeyT':
          this.nextTime();
          break;
        case 'KeyC':
          if (this.fishing.phase === 'idle') {
            const s = this.player.toggleSit();
            this.ui.toast(s ? '坐下了' : '站起来', 1.4);
          }
          break;
        case 'KeyF':
          this.toggleRod();
          break;
        case 'KeyH': {
          const on = this.ui.toggleKeysBar();
          this.ui.toast(on ? '快捷键条打开' : '快捷键条收起', 1.2);
          break;
        }
        case 'KeyM': {
          const m = this.audio.toggle();
          this.ui.toast(m ? '声音关了' : '声音开了', 1.4);
          break;
        }
        case 'KeyJ':
          if (this.ui.el.journal.classList.contains('show')) this.ui.close('journal');
          else this.openJournal(this.ui.jtab || 'today');
          break;
        case 'BracketLeft':
          this.setHourBySlider(this.time.hour - 0.5, false);
          this.ui.toast(`时间 ${this.time.clock}`, 1.2);
          break;
        case 'BracketRight':
          this.setHourBySlider(this.time.hour + 0.5, false);
          this.ui.toast(`时间 ${this.time.clock}`, 1.2);
          break;
        default: {
          const ACT_KEYS = {
            KeyG: 'skip', KeyR: 'chum', KeyB: 'boat', KeyQ: 'gather',
            KeyY: 'tea', KeyU: 'radio', KeyI: 'chime', KeyL: 'lantern',
            KeyO: 'stargaze', KeyK: 'wish', KeyP: 'photo', KeyN: 'weather'
          };
          const act = ACT_KEYS[e.code];
          if (act) this.runActivity(act);
          break;
        }
      }
    });

    document.querySelector('#btn-start').addEventListener('click', () => this.enterGame());
    document.querySelector('#btn-new')?.addEventListener('click', () => this.newGame({ enter: true }));
    document.querySelector('#btn-title-export')?.addEventListener('click', () => this.exportSave());

    // ---------- 退出 / 结束 ----------
    document.querySelector('#btn-quit')?.addEventListener('click', () => this.quitToTitle());
    document.querySelector('#btn-exit')?.addEventListener('click', () => this.showBye());
    document.querySelector('#btn-bye-title')?.addEventListener('click', () => this.quitToTitle());
    document.querySelector('#btn-bye-close')?.addEventListener('click', () => this.closeWindow());
    document.querySelector('#btn-ending-title')?.addEventListener('click', () => this.quitToTitle());

    document.querySelector('#btn-help').addEventListener('click', () => {
      this.audio.init();
      this.audio.tick();
      this.state.seenHelp = true;
      this.store.save();
      this.ui.open('help');
    });

    document.querySelectorAll('[data-close]').forEach((b) => {
      b.addEventListener('click', () => {
        this.audio.tick();
        const name = b.dataset.close;
        if (name === 'letter') {
          this.closeLetter();           // 统一出口：关信 + 解锁 + 结局判定
          return;
        }
        if (name === 'pause') {
          this.resumeGame();            // 先解除暂停，ui-close 才会重新接管鼠标
          return;
        }
        this.ui.close(name);
        if (name === 'cook') this.refreshSide();
        if (name === 'journal') {
          this.assetViewer?.stop();
          this.refreshSide();
        }
      });
    });

    // 点信纸外的暗底也能收起（避免任何一条关闭路径漏掉解锁）
    document.querySelector('#letter')?.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.paper')) this.closeLetter();
    });

    // 渔获卡片上的两个按钮：没有指针锁也能收下 / 放生
    document.querySelector('#catch-card .cbtns')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-catch]');
      if (!b || this.fishing.phase !== 'landed') return;
      this.fishing.resolveCatch(b.dataset.catch === 'keep');
    });

    document.querySelectorAll('.cat-tabs button[data-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        this.ui.renderCatalog(this.state, b.dataset.tab);
        this.audio.tick();
      });
    });

    // 帮助面板四分类切换
    document.querySelectorAll('.help-tabs.cat-tabs button').forEach((b) => {
      b.addEventListener('click', () => {
        const hl = b.dataset.hl;
        document.querySelectorAll('.help-tabs.cat-tabs button').forEach((x) => x.classList.toggle('on', x === b));
        document.querySelectorAll('.help-section').forEach((s) => s.classList.toggle('on', s.dataset.hl === hl));
        this.audio.tick();
      });
    });

    // 鱼篓里的放生
    document.querySelector('#cat-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-release]');
      if (!btn) return;
      const uid = Number(btn.dataset.release);
      const rec = this.state.creel.find((c) => c.uid === uid);
      const rec2 = this.store.removeCatch(uid);
      if (rec2) {
        const t = FISH.find((f) => f.id === rec2.id);
        this.ui.toast(`放回去了：${t ? t.name : '鱼'}`, 1.8);
        this.ui.log(`放生 ${t ? t.name : '一条鱼'}`);
        this.audio.splash(0.5);
      }
      void rec;
      this.ui.renderCatalog(this.state, 'creel');
      this.refreshSide();
      this.store.save();
    });

    // 灶台：选一条下锅
    document.querySelector('#cook-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cook]');
      if (!btn) return;
      this.cook(Number(btn.dataset.cook));
    });

    document.querySelector('#btn-again').addEventListener('click', () => {
      this.ui.close('ending');
      this.audio.tick();
      this.enterGame();
    });

    document.querySelector('#btn-reset')?.addEventListener('click', () => this.newGame({ stay: true }));

    document.querySelector('#btn-restart2')?.addEventListener('click', () => {
      this.fishing.reset();
      this.resumeGame();
    });

    window.addEventListener('pointerdown', () => {
      if (this.started) this.audio.init();
    }, { once: true });

    // ---------- 时间滑动条 ----------
    const slider = document.querySelector('#time-slider');
    const restoreLock = () => {
      if (this.mouseFree || this.vr?.active || this.ui.anyOpen() || !this.started || this.paused) return;
      setTimeout(() => { if (!this.mouseFree) this.input.requestLock(); }, 90);
    };
    document.querySelector('#timebar')?.addEventListener('pointerdown', () => {
      if (this.started) this.releasePointer();
    });
    slider?.addEventListener('input', () => {
      this.setHourBySlider(Number(slider.value), true);
    });
    slider?.addEventListener('change', () => {
      this.time.dragging = false;
      this.syncTime(true);
      this.store.save();
      restoreLock();
    });
    slider?.addEventListener('pointerup', () => {
      this.time.dragging = false;
      restoreLock();
    });
    document.querySelector('#tb-auto')?.addEventListener('click', () => {
      const s = this.time.cycleSpeed();
      this.ui.toast(s ? `时间开始流动 · ${s}×` : '时间停住了，拖动滑块自己调', 2);
      this.ui.setTimeUI(this.time);
      this.audio.tick();
    });
    document.querySelector('#tb-weather')?.addEventListener('click', () => {
      this.runActivity('weather');
    });
    document.querySelector('#tb-journal')?.addEventListener('click', () => {
      this.openJournal('today');
    });

    // ---------- 活动快捷区 ----------
    document.querySelector('#actbar')?.addEventListener('pointerdown', () => {
      if (this.started) this.releasePointer();
    });
    document.querySelector('#ab-grid')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.dataset.act === 'cast') this.toggleCatalog();
      else this.runActivity(b.dataset.act);
      restoreLock();
    });
    document.querySelector('#ab-toggle')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const on = this.ui.setActBar(this.ui.el.actbar.classList.contains('off'));
      this.ui.toast(on ? '活动条展开' : '活动条收起', 1.2);
    });
    document.querySelector('#activity-note')?.addEventListener('click', () => this.ui.hideActivityNote());

    // ---------- 湖畔手记 / 模型资产 ----------
    document.querySelectorAll('#j-tabs button').forEach((b) => {
      b.addEventListener('click', () => {
        this.openJournal(b.dataset.jtab);
        this.audio.tick();
      });
    });
    document.querySelector('#asset-list')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-asset]');
      if (b) this.selectAsset(b.dataset.asset);
    });
    document.querySelector('#asset-canvas')?.addEventListener('pointerdown', (e) => e.stopPropagation());

    // ---------- 存档备份 ----------
    document.querySelector('#btn-export')?.addEventListener('click', () => this.exportSave());
    document.querySelector('#btn-import')?.addEventListener('click', () => {
      document.querySelector('#import-file')?.click();
    });
    document.querySelector('#import-file')?.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (f) this.importSave(f);
      e.target.value = '';
    });

    // ---------- 生命周期：切走 / 关页前都把进度存下来 ----------
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      this.store.save();
      if (this.started && !this.paused) this.pauseGame('hidden');
    });
    window.addEventListener('beforeunload', () => this.store.save());
    window.addEventListener('pagehide', () => this.store.save());
  }

  /** VR._onStart 仍调用 start()：保留入口名，实际走统一的 enterGame() */
  start() { this.enterGame(); }

  enterGame() {
    this.audio.init();
    this.audio.setTimeOfDay(this.state.timeKey);
    this.screen = 'playing';
    this.ui.closeAll();          // 标题 / 帮助 / 结局 / 结束页一并收起
    this.started = true;
    this.paused = false;
    this.sleeping = false;
    this.moving = false;
    this.ui.showHUD(true);
    this.ui.reticle(true);
    this.player.sitting = false;
    this.refreshSide();

    // 每次进游戏都回到「接管鼠标」状态，避免上一局的自由模式残留
    this.mouseFree = false;
    document.body.classList.remove('mouse-free');
    document.querySelector('#mouse-tip')?.classList.remove('show');

    // 接管鼠标：之后移动鼠标就是转视角，不用按住右键（VR 里不需要）
    if (!this.vr?.active) this.input.requestLock();

    if (!this.state.tutorial.intro) {
      this.state.tutorial.intro = true;
      this.ui.log('回来了。屋里还是老样子。');
      this.ui.log('水声比记忆里小一点。');
      this.store.save();
      setTimeout(() => this.ui.toast('夏天，你回到了湖边', 3), 500);
      setTimeout(() => this.ui.toast('木牌上有三件小事，按 J 看手记', 3.4), 3600);
    }
    this.ui.hint('按 X 放出鼠标就能点界面 · 按 J 看今天做什么 · 拖上方滑块调时间 · 按住左键抛竿', 9);
  }

  toggleCatalog() {
    if (this.ui.el.catalog.classList.contains('show')) {
      this.ui.close('catalog');
      return;
    }
    this.ui.renderCatalog(this.state, 'creel');
    this.ui.open('catalog');
    this.audio.tick();
  }

  /**
   * 鼠标自由模式：把光标交还给系统，让 HUD 能被点到。
   *
   * 指针锁定时浏览器把所有鼠标事件派发给锁定的 canvas，DOM 上按钮的
   * pointer-events 再正常也收不到点击 —— 这就是「时辰条 / 活动栏点不动」
   * 的原因。这个模式开启后不会被 ui-close、拖完时间条、关信等路径自动
   * 取消，只有玩家再按 X 或点一下画面才收回，避免刚点完一个按钮
   * 鼠标立刻又被抢走。
   */
  setMouseFree(on) {
    if (!this.started || this.paused) on = false;
    this.mouseFree = !!on;
    document.body.classList.toggle('mouse-free', this.mouseFree);
    document.querySelector('#mouse-tip')?.classList.toggle('show', this.mouseFree);
    if (this.mouseFree) {
      this.releasePointer();
      this.ui.reticle(false);
      return;
    }
    this.ui.reticle(this.started && !this.paused);
    if (this.started && !this.paused && !this.ui.anyOpen() &&
        !this.vr?.active && !this.sleeping && !this.moving) {
      this.input.requestLock();
    }
  }

  toggleMouseFree() {
    this.setMouseFree(!this.mouseFree);
    this.ui.toast(this.mouseFree ? '鼠标放出来了 · 现在可以点界面' : '鼠标收回 · 移动鼠标环顾', 2);
  }

  /** 主动释放指针（开面板、暂停、拖时间条时），带标记避免被当成玩家按 Esc */
  releasePointer() {
    clearTimeout(this._autoPauseTimer);          // 任何主动解锁都取消待执行的自动暂停
    if (!document.pointerLockElement) return;   // 没锁可解：不要动标记，避免误伤之后的真 Esc
    this._intentionalUnlock = true;
    this.input.exitLock();
    clearTimeout(this._unlockTimer);
    this._unlockTimer = setTimeout(() => { this._intentionalUnlock = false; }, 1200);
  }

  /** 唯一的暂停入口：Esc / 指针锁被系统解除 / 切走标签页 / 退出 VR 都汇到这里 */
  pauseGame(reason = '') {
    if (!this.started || this.paused) return;
    if (this.ui.el.letter.classList.contains('show')) this.closeLetter();
    this.paused = true;
    this.screen = 'paused';
    if (reason === 'pointerlock') this._escIgnoreUntil = performance.now() + 350;
    this.ui.hideActivityNote();
    this.ui.hint('', 0);
    this.ui.catchCard(null, false);
    this.ui.setFishingGuide('idle');
    this.ui.setPauseTip(
      reason === 'pointerlock' ? '鼠标放出来了。可以继续，也可以保存后回到标题页。'
        : reason === 'vr' ? '从头显里出来了。歇一下再继续。'
          : reason === 'hidden' ? '你刚才离开了这一页，时间先替你停住了。'
            : '水面还在动。'
    );
    this.ui.closeAll();          // 图鉴 / 手记 / 灶台都收起来，避免面板叠层
    this.ui.open('pause');
    this.releasePointer();
    this.store.save();
  }

  /** 继续：先解除暂停再关面板，ui-close 才会把指针收回来 */
  resumeGame() {
    if (!this.started) return;
    clearTimeout(this._autoPauseTimer);
    this.paused = false;
    this.screen = 'playing';
    this.ui.close('pause');
    this.ui.setPauseTip('');
    if (!this.mouseFree && !this.ui.anyOpen() && !this.vr?.active && !this.input.locked) {
      setTimeout(() => { if (!this.mouseFree && !this.input.locked) this.input.requestLock(); }, 60);
    }
  }

  togglePause() {
    if (this.paused) this.resumeGame();
    else this.pauseGame('key');
  }

  /** 保存并回到标题页：把进行中的一切收干净，下次进来能接着玩 */
  quitToTitle() {
    this.saveState();
    this.paused = false;
    this.started = false;
    this.sleeping = false;
    this.moving = false;
    this.locked = false;
    this.screen = 'title';
    this._letterAfter = null;
    this._endingChecked = null;
    this._noteSwallow = false;

    this.fishing.reset();
    this.ui.catchCard(null, false);
    this.ui.setFishingGuide('idle');
    this.ui.setBoatHUD(false);
    this.ui.hideActivityNote();
    this.ui.hint('', 0);
    this.ui.biteAlert(false);
    this.ui.castBar(false);
    this.ui.fightBar(false);
    this.ui.fade(false);
    this.ui.blink(false);
    this.assetViewer?.stop();

    this.props?.resetBoat?.();
    if (this.vr?.active) {
      try { this.vr.renderer.xr.getSession()?.end(); } catch (e) { void e; }
    }

    this.ui.closeAll();
    this.ui.showHUD(false);
    this.ui.reticle(false);
    this.mouseFree = false;
    document.body.classList.remove('mouse-free');
    document.querySelector('#mouse-tip')?.classList.remove('show');
    this.releasePointer();

    this.time.dragging = false;
    this.player.sitting = false;
    this.player.teleport(0, 4.4, 0);
    this.ui.setTitle(this);
    this.ui.open('title');
  }

  /** 结束并退出：给一个明确的收尾页，浏览器不允许关窗时也不会卡回游戏里 */
  showBye() {
    this.saveState();
    this.paused = false;
    this.started = false;
    this.screen = 'bye';
    this.fishing.reset();
    this.ui.hideActivityNote();
    this.ui.hint('', 0);
    this.ui.setByeSummary(this);
    this.ui.closeAll();
    this.ui.showHUD(false);
    this.ui.reticle(false);
    this.mouseFree = false;
    document.body.classList.remove('mouse-free');
    document.querySelector('#mouse-tip')?.classList.remove('show');
    this.releasePointer();
    this.ui.open('bye');
    if (this.vr?.active) {
      try { this.vr.renderer.xr.getSession()?.end(); } catch (e) { void e; }
    }
    // 不自动 window.close()：浏览器一般不允许网页关掉非脚本打开的标签页，
    // 硬关反而会把刚写好的存档页弄没。收尾页 + 「关闭页面」按钮由玩家自己决定。
  }

  closeWindow() {
    this.store.save();
    const note = document.querySelector('.bye-note');
    try { window.close(); } catch (e) { void e; }
    if (note) note.textContent = '浏览器不允许自动关闭的话，直接关掉这个标签页就好；存档已经保存。';
  }

  /** 清空存档重来：标题页与暂停面板共用 */
  newGame(opts = {}) {
    if (!opts.skipConfirm &&
        !window.confirm('要把这个夏天从头开始吗？当前存档会被清空（建议先导出一份）。')) return;
    this.store.reset();
    this.state = this.store.data;
    this.activities = new Activities(this);
    this.time.setHour(6);
    this.time.speedIndex = 1;
    this.props?.resetBoat?.();
    if (this.props?.lanternOn) this.props.toggleLantern();
    this.props?.setWeather('clear');
    this.house.lightsOn = true;
    this.house.windowOpen = true;
    this.house.setBookGlow(false);
    this.house.setChestOpen(false);
    this.house._applyLightState?.();
    this.audio.setSoundscape('lake');
    this.ui.logs = [];
    this.ui.el.sideLog.innerHTML = '';
    this.ui.hideActivityNote();
    this.fishing.reset();
    this._endingChecked = null;
    this.applyTime('dawn', true);
    this.ui.setDay(1);
    this.refreshSide();
    this.ui.setTitle(this);
    this.ui.toast('都清空了，从头开始', 2);
    if (opts.enter) this.enterGame();
    else if (opts.stay) this.resumeGame();
  }

  lockInput(v) {
    this.locked = v;
  }

  // ---------- 提示 ----------
  tipOnce(key, text, dur = 4) {
    if (this.state.tutorial[key]) return false;
    this.state.tutorial[key] = true;
    this.ui.hint(text, dur);
    this.store.save();
    return true;
  }

  refreshSide() {
    this.ui.setSide(this.state);
    this.ui.setDay(this.state.day);
    this.ui.setSideClock(this.time.clock, this.time.label);
    this.ui.setTimeUI(this.time, this.time.dragging);
    this.ui.setWeatherUI(WEATHERS[this.state.weather]?.name || '晴');
    this.ui.setCatalogTab(this.ui.tab);
    if (this.house && this.player) {
      this.ui.setRoom(this.house.roomAt(this.player.pos));
      this.house.setQuestBoard?.(this.activities?.quests?.() || [], this.state.day);
    }
  }

  // ---------- 小屋 ----------
  usePoint(id) {
    if (this.sleeping) return;
    if (id.startsWith('act:')) {
      const a = id.slice(4);
      const opt = a === 'gather'
        ? { kind: this.player.pos.z > 17 ? 'cabbage' : 'flower' }
        : {};
      this.runActivity(a, opt);
      return;
    }
    if (id.startsWith('door:')) {
      this.goThroughDoor(id.slice(5));
      return;
    }
    if (id.startsWith('house:')) {
      const key = id.slice(6);
      if (key === 'chair') {
        if (this.fishing.phase !== 'idle') { this.ui.toast('先把线收回来', 1.6); return; }
        const s = this.player.toggleSit();
        this.ui.toast(s ? '在窗边坐下了' : '站起来', 1.5);
      } else if (key === 'frame') {
        this.openLetter({
          glyph: '照', name: '墙上的旧照片',
          text: '照片上是一大一小两个人，蹲在码头第三块木板上。\n小的那个举着竿，脸被太阳晒得皱成一团；大的那个只露出半边肩膀。\n背面用铅笔写着：第一年夏天，一条也没钓到。'
        });
      } else if (key === 'board') {
        this.openJournal('today');
      } else {
        this.runActivity({ books: 'read', lamp: 'light', window: 'window', chest: 'storage' }[key]);
      }
      return;
    }
    if (id === 'stove') this.openCook();
    else if (id === 'bed') this.sleep();
    else if (id === 'table') this.eat();
  }

  // ---------- 收竿 / 取竿 ----------
  toggleRod() {
    if (this.fishing.phase !== 'idle') {
      this.ui.toast('先把线收回来', 1.8);
      return;
    }
    if (this.interact.inside && this.rod.stowed) {
      this.ui.toast('屋里就不拿了，出门再说', 1.8);
      return;
    }
    this.rod.setStowed(!this.rod.stowed);
    this.ui.toast(this.rod.stowed ? '竿收起来了' : '竿拿出来了', 1.4);
    this.ui.log(this.rod.stowed ? '把竿收起来，靠着门框' : '把竿拿在手里');
    this.audio.tick();
  }

  // ---------- 左键：水边钓鱼，其余地方用东西 ----------
  /** 现在这一下左键该不该当抛竿用 */
  canCast() {
    return !this.rod.stowed && !this.interact.inside && this.player.pos.z <= 12;
  }

  /**
   * 离开水边时左键做的事：先看门，再看手边的东西。
   * 返回 true 表示这一下已经用掉了，不再传给钓鱼。
   */
  worldClick(ev) {
    if (this.locked || this.sleeping || this.moving) return false;
    if (this.ui.anyOpen()) return false;
    if (this.fishing.phase !== 'idle') return false;

    // 在水边、竿在手：左键只用来钓鱼
    if (this.canCast()) return false;

    // 1. 门：射线打到就穿过去
    if (this.tryDoorClick(ev)) return true;

    // 2. 手边的东西：灶台 / 床 / 桌，还有站在门边时的门
    const pt = this.interact.current;
    if (pt) {
      this.usePoint(pt.id);
      return true;
    }
    return false;
  }

  /** 点门：射线打到门就过去 */
  tryDoorClick(ev) {
    if (!this.started || this.paused || this.locked || this.sleeping || this.moving) return false;
    if (this.fishing.phase !== 'idle') return false;
    if (this.ui.anyOpen()) return false;

    // 接管鼠标后没有光标，点哪都是准星那一点
    const ndc = (this.input.locked || !ev) ? { x: 0, y: 0 } : toNDC(ev.x, ev.y);
    this.ray.setFromCamera(ndc, this.camera);
    const door = this.house.pickDoor(this.ray);
    if (!door) return false;

    const d = this.doorDist(door);
    if (d > 2.9) {
      this.ui.toast('走近一点再开门', 1.6);
      return true;
    }
    this.goThroughDoor(door.id);
    return true;
  }

  doorDist(door) {
    return Math.hypot(door.center.x - this.player.pos.x, door.center.z - this.player.pos.z);
  }

  /** 看着哪扇门（准星） */
  lookDoor() {
    this.ray.setFromCamera({ x: 0, y: 0 }, this.camera);
    const door = this.house.pickDoor(this.ray);
    if (!door) return null;
    return this.doorDist(door) < 4.6 ? door : null;
  }

  /** 穿门：黑场一下，落到门的另一边 */
  goThroughDoor(id) {
    if (this.moving || this.sleeping) return;
    const door = this.house.doors.find((d) => d.id === id);
    if (!door) return;

    const to = door.targetFor(this.player.pos);
    this.moving = true;
    this.fishing.reset();
    this.player.sitting = false;
    this.lockInput(true);
    this.audio.tick();
    this.ui.blink(true);

    setTimeout(() => {
      this.player.teleport(to.x, to.z, to.yaw);
      this.ui.setRoom(this.house.roomAt(this.player.pos));
      this.ui.toast(to.room === '门外' ? '出来了' : `到了${to.room}`, 1.6);
      if (to.room !== '门外') this.ui.log(`进了${to.room}`);
    }, 190);

    setTimeout(() => {
      this.ui.blink(false);
      this.lockInput(false);
      this.moving = false;
    }, 470);
  }

  openCook() {
    // VR 里 DOM 面板看不见：直接下第一条能下锅的鱼
    if (this.vr?.active) {
      const first = this.state.creel.find((c) => !DISHES[c.id]?.refuse);
      if (!first) {
        this.ui.toast(this.state.creel.length ? '篓里的都不舍得下锅' : '鱼篓是空的，先去钓一条', 2.4);
        return;
      }
      this.cook(first.uid);
      return;
    }
    this.ui.renderCook(this.state);
    this.ui.open('cook');
    this.audio.tick();
  }

  cook(uid) {
    const rec = this.state.creel.find((c) => c.uid === uid);
    if (!rec) return;
    const type = FISH.find((f) => f.id === rec.id);
    const dish = DISHES[rec.id];

    if (dish?.refuse) {
      this.ui.close('cook');
      this.openLetter({ glyph: type ? type.name[0] : '鱼', name: '不下锅', text: dish.text });
      this.ui.log(`看了看那条${type ? type.name : '鱼'}，没舍得`);
      return;
    }

    this.store.consumeCatch(uid);
    this.state.dishes[rec.id] = (this.state.dishes[rec.id] || 0) + 1;
    this.activities.note('cook');
    this.house.flare(1);
    this.audio.tick();
    this.ui.toast(`做好了：${dish?.name || '清炖'}`, 2.6);
    this.ui.log(`做了一份${dish?.name || '清炖'}`);
    this.ui.flashWarm(0.5);
    this.store.save();
    this.refreshSide();

    if (this.state.creel.length) this.ui.renderCook(this.state);
    else {
      this.ui.close('cook');
      this.ui.toast('鱼篓空了，锅里有了', 2.4);
    }
  }

  eat() {
    const st = this.state;
    const id = Object.keys(st.dishes).find((k) => st.dishes[k] > 0);
    if (!id) {
      this.ui.toast('还没有做好的菜，先去灶台', 2.6);
      this.ui.log('肚子有点空。灶台在屋子里面。');
      return;
    }
    const dish = DISHES[id];
    st.dishes[id] -= 1;
    if (st.dishes[id] <= 0) delete st.dishes[id];
    st.eaten += 1;
    this.activities.note('eat');

    this.ui.flashWarm(Math.min(1, (dish?.warm || 1) / 3 + 0.4));
    this.ui.toast(`吃了${dish?.name || '一口热的'}`, 2.8);
    this.ui.log(dish?.text || '吃了一口热的。');
    this.audio.tick();
    this.store.save();
    this.refreshSide();
  }

  sleep() {
    if (this.sleeping) return;
    this.sleeping = true;
    this.lockInput(true);
    this.ui.fade(true);
    this.audio.tick();

    const i = (this._timeIndex + 1) % TIME_ORDER.length;
    const next = TIME_ORDER[i];

    setTimeout(() => {
      if (next === 'dawn') {
        this.state.day += 1;
        this.activities.newDay();          // 抽三件新的今日委托
        this.ui.setDay(this.state.day);
      }
      this.state.sleeps += 1;
      this.applyTime(next, true);
      this.activities.note('sleep');
      this.ui.log(`睡了一觉，醒来是${TIMES[next].label}`);
      if (next === 'dawn') this.ui.log(`第 ${this.state.day} 天。木牌上换了三件事。`);
      this.refreshSide();
      this.store.save();
    }, 900);

    setTimeout(() => {
      this.ui.fade(false);
      const dream = DREAMS[Math.floor(Math.random() * DREAMS.length)];
      this.ui.toast(dream, 3.4);
      this.lockInput(false);
      this.sleeping = false;
      this.fishing.reset();
    }, 2350);
  }

  // ---------- 旧物 / 信件 / 结局 ----------
  /**
   * 所有「整屏文字」都从这里打开：
   * 必须走 ui.open() 才会派发 ui-open → 释放指针锁，否则头显/桌面都点不到关闭按钮。
   */
  openLetter(data, afterClose = null) {
    this._letterAfter = afterClose;
    this.ui.letter(data, true);
    this.ui.open('letter');
    this.releasePointer();          // 主动解锁，别被 lockchange 当成玩家按 Esc
    this.lockInput(false);          // 不再用锁输入挡操作，面板本身已经挡住世界输入
    this.ui.hideActivityNote();
  }

  /** 唯一的关闭出口：按钮 / 暗底 / 任意键 / VR 扳机都汇到这里，保证不会卡死 */
  closeLetter() {
    const el = this.ui.el.letter;
    if (!el?.classList.contains('show')) return;
    this.ui.close('letter');        // 会派发 ui-close → 重新接管鼠标
    this.lockInput(false);
    this.fishing.reset();
    const cb = this._letterAfter;
    this._letterAfter = null;
    // 兜底：某些路径下 ui-close 事件可能没派发（例如别的面板还开着），手动把鼠标收回来
    if (!this.mouseFree && !this.ui.anyOpen() && this.started && !this.paused && !this.vr?.active) {
      setTimeout(() => { if (!this.mouseFree) this.input.requestLock(); }, 80);
    }
    if (cb) cb();
  }

  showRelic(relic) {
    this.fishing.reset();
    this.ui.catchCard(null, false);
    this.audio.caught(4);

    if (!this.state.relics.includes(relic.id)) this.state.relics.push(relic.id);
    this.store.save();
    this.refreshSide();
    this.ui.log(`从水里捞起了${relic.name}`);

    this.openLetter(relic, () => this.checkEnding(relic));
  }

  checkEnding(relic) {
    if (this._endingChecked === relic.id) return;
    this._endingChecked = relic.id;
    const total = RELICS.length;
    this.refreshSide();

    if (this.state.relics.length >= total && relic.final) {
      this.state.ending = true;
      this.store.save();
      setTimeout(() => {
        this.ui.showHUD(false);
        this.ui.reticle(false);
        this.ui.setEndingSummary(this);
        this.ui.ending(
          '坐着就好',
          `你把那枚鱼钩收进口袋。\n钩尖钝了，红棉线也褪成了浅褐。\n\n天完全黑下来的时候，湖面开始起雾。\n远处有人在收网，桨声一下一下，很慢。\n\n你忽然想起来，小时候他从不催你。\n钓不到也行，坐不住也行。\n他只是把外套披在你肩上，说：\n\n「水会替你收着。」\n\n—— 完 ——`,
          '钩'
        );
        this.started = false;
      }, 900);
    } else {
      const left = total - this.state.relics.length;
      this.ui.toast(`湖里还有 ${left} 件东西`, 2.6);
    }
  }

  saveState() {
    this.store.save();
    this.refreshSide();
  }

  // ---------- 活动 / 手记 / 资产 ----------
  runActivity(id, opt = {}) {
    if (!this.started || this.paused) { this.ui.toast('先坐下来', 1.5); return; }
    if (this.ui.anyOpen() || this.sleeping || this.moving) return;
    const r = this.activities.do(id, opt);
    if (!r?.ok) return;
    if (r.panel === 'assets') {
      this.openJournal('assets', r.assetId);
      return;
    }
    this.ui.showActivityNote(r);
    this.refreshSide();
    this.store.save();
  }

  openJournal(tab = 'today', assetId = null) {
    this.ui.renderJournal(this, tab);
    this.ui.open('journal');
    if (tab === 'assets') {
      if (!this.assetViewer && this.library.ready) {
        try {
          this.assetViewer = new AssetViewer(this.ui.el.assetCanvas, this.library);
        } catch (e) {
          console.warn('模型预览不可用', e);
        }
      }
      const id = assetId || this._assetSel || this.library.models[0]?.id;
      this.selectAsset(id);
      this.assetViewer?.start();
    } else {
      this.assetViewer?.stop();
    }
    this.audio.tick();
  }

  selectAsset(id) {
    if (!id || !this.library.ready) return;
    const info = this.library.models.find((m) => m.id === id);
    if (!info) return;
    this._assetSel = id;
    if (!this.state.assetsSeen.includes(id)) {
      this.state.assetsSeen.push(id);
      this.store.save();
    }
    this.assetViewer?.show(id);
    this.ui.setAssetCaption(info);
    this.ui.renderAssetList(this, id);
  }

  exportSave() {
    try {
      const blob = new Blob([JSON.stringify(this.state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `湖心-存档-第${this.state.day}天.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.ui.toast('存档已导出到下载目录', 2.4);
    } catch (e) {
      this.ui.toast('导出失败：' + e.message, 2.4);
    }
  }

  importSave(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const o = JSON.parse(String(r.result));
        if (!o || typeof o !== 'object' || !('fish' in o)) throw new Error('不是湖心的存档');
        localStorage.setItem('huxin.save.v2', JSON.stringify(o));
        this.ui.toast('存档读进来了，正在重新铺开…', 2.2);
        setTimeout(() => location.reload(), 800);
      } catch (e) {
        this.ui.toast('这个文件读不了：' + e.message, 3);
      }
    };
    r.readAsText(file);
  }

  // ---------- XR ----------
  // VR 相关都收在 core/VR.js：相机 rig、手柄、摇杆移动/快速转向、头显内 HUD

  // ---------- 主循环 ----------
  _loop() {
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    // 提示 / 说明卡 / 暖光统一在这里走时间，暂停时也照样会淡出
    this.ui.update(dt);

    if (!this.paused && this.started) {
      // 连续时间：自动流动按帧推进，视觉按 11Hz 分频刷新（省 CPU）
      if (this.time.auto) {
        this.time.advance(dt);
        this._visualT += dt;
        this._saveT += dt;
        if (this._visualT >= 0.09) {
          this._visualT = 0;
          this.syncTime(true);
        }
        if (this._saveT >= 5) { this._saveT = 0; this.store.save(); }
      }
      const clk = this.time.clock;
      if (clk !== this._lastClock) {
        this._lastClock = clk;
        this.ui.setTimeUI(this.time, this.time.dragging);
        this.ui.setSideClock(clk, this.time.label);
      }

      this.player.update(dt, this.input, this.locked || this.fishing.locked);
      this.fishing.update(dt, t);
      this.vr.update(dt);
      this.school.update(dt, t);
      this.scenery.update(dt, t);
      this.house.update(dt, t);
      this.props?.update(dt, t);
      this.lake.update(dt, t, this.camera);
      this.sky.update(dt, t);
      this.audio.update(dt);

      // 水面随风起伏（连续时间下风也随昼夜渐变）
      this.lake.uniforms.uWind.value =
        (this._cfg?.wind ?? 0.5) + noise1(t * 0.12) * 0.16;

      // 进屋自动收竿（别穿墙）；出门按 F 再拿出来
      const inside = this.interact.inside;
      if (inside && !this.rod.stowed && this.fishing.phase === 'idle') {
        this.rod.setStowed(true);
        this.tipOnce('stow', '进屋了，竿先收起来。出门按 F 再拿', 4);
      }
      if (!inside && this.rod.stowed && this.player.pos.z < 23) {
        this.tipOnce('rodGet', '按 F 把竿拿出来', 3.2);
      }
      if (this.player.running) this.tipOnce('run', '按住 Shift 可以一直跑', 2.4);

      this.ui.setRoom(this.house.roomAt(this.player.pos));

      // 手边提示
      const pt = this.interact.update();
      this._hoverDoor = null;
      if (!this.ui.anyOpen() && !this.sleeping) {
        if (!this.input.locked && this.input.lockSupported && !this.vr.active) {
          this.ui.setNear({ plain: '点一下画面，鼠标继续控制视线' });
        } else if (pt) {
          const isDoor = pt.id.startsWith('door:');
          this.ui.setNear({ key: '左键', label: pt.label, hint: `${pt.hint}（也可以按 E）` });
          if (isDoor) this._hoverDoor = pt;
        } else {
          const hd = this.lookDoor();
          if (hd) {
            const to = hd.targetFor(this.player.pos);
            this.ui.setNear({ key: '左键', label: hd.name, hint: `点一下去${to.room}` });
            this._hoverDoor = hd;
          } else if (inside) {
            this.ui.setNear({ plain: `${this.house.roomAt(this.player.pos) || '屋里'}。点门就过去，也可以自己走` });
          } else if (this.player.pos.z <= 12 && !this.rod.stowed) {
            this.ui.setNear({ plain: '按住左键蓄力，松手抛出去' });
          } else if (this.player.pos.z <= 12 && this.rod.stowed) {
            this.ui.setNear({ plain: '竿收着呢，按 F 取出来' });
          } else {
            const dd = Math.hypot(
              this.player.pos.x - HOUSE.door.x,
              this.player.pos.z - (HOUSE.z + HOUSE.d / 2 + 1.4)
            );
            if (dd < 3.4) this.ui.setNear({ plain: '门开着，走过去，或者点门' });
            else this.ui.setNear(null);
          }
        }
      }

      // 上钩 / 上岸时补一句提示
      const ph = this.fishing.phase;
      if (ph !== this._lastPhase) {
        if (ph === 'waiting') this.tipOnce('wait', '浮标立起来了。等它沉下去。');
        if (ph === 'landed') this.tipOnce('land', '按 Tab 看鱼篓与图鉴');
        this._lastPhase = ph;
      }

      // 第一次进屋
      if (this.interact.inside) this.tipOnce('house', '客厅。厨房在左边，卧室在后头，点门就过去', 6);

      this.engine.update(dt);
    }

    // 天空跟随眼睛：VR 下相机是 rig 的子节点，要取世界坐标
    this.camera.getWorldPosition(this._camWorld ??= new THREE.Vector3());
    this.sky.mesh.position.copy(this._camWorld);
    this.engine.render();

    if (!this.paused) {
      this.ui.reticle(this.started && !this.ui.anyOpen());
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  try {
    new App();
  } catch (e) {
    console.error(e);
    const l = document.querySelector('#loader p');
    if (l) l.textContent = '画卷没铺开：' + e.message;
  }
});
