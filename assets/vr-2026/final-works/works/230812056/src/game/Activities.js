import { FISH, RELICS } from '../config.js';

/**
 * 湖畔活动系统
 * ---------------------------------------------------------------
 * 原来「钓鱼」几乎是唯一能做的事。这里把夏天拆成 22 种小活动，
 * 用「今日委托 → 收集 → 成就 → 旅程完成度」把它们串成一条完整流程。
 * 钓鱼是核心：撒饵、划船水深、天气、读爷爷的笔记都会经由
 * fishingMods() 折算成稀有度 / 有效抛竿距离 / 等待时间三项参数，
 * 再回喂给 Fishing.js，形成「逛一圈回来钓鱼更顺」的闭环。
 * 本文件只管状态、判定与文案；3D 效果交给 world/Props.js 与 world/House.js。
 */

/** 活动清单（手记「玩法」页、成就判定都读它） */
export const ACTS = [
  { id: 'cast', name: '钓鱼', key: '左键', desc: '蓄力要落在甜区，落水会报出钓点与可能的鱼；等浮标沉、提竿、收线时鱼挣扎要顺势松手，一共七个阶段。' },
  { id: 'skip', name: '打水漂', key: 'G', desc: '在码头边捡一块扁石头，看它能在水面上跳几下。' },
  { id: 'chum', name: '撒饵喂鱼', key: 'R', desc: '一把碎饵下去，鱼群会聚过来，一阵子里更容易遇到少见的鱼。' },
  { id: 'boat', name: '划船滑向湖心', key: 'B / W S A D', desc: '坐上小木船，W/S 划桨、A/D 转舵、Shift 快划；划得越深抛得越远、稀有鱼越多，B 掉头回码头。' },
  { id: 'gather', name: '采摘', key: 'Q', desc: '菜园的白菜、岸边的野花，摘回来夹进手记。' },
  { id: 'tea', name: '泡茶', key: 'Y', desc: '青瓷壶，两只杯。喝一口，天就慢下来一点。' },
  { id: 'radio', name: '留声机', key: 'U', desc: '三张唱片换着放：湖风、细雨、虫鸣。' },
  { id: 'chime', name: '敲风铃', key: 'I', desc: '廊下那串铜管，碰一下就响很久。' },
  { id: 'lantern', name: '点亮岸边电石灯', key: 'L', desc: '一次点亮岸线上一整排八盏电石灯；天黑之后，它们自己也会微微亮起来。' },
  { id: 'stargaze', name: '观星', key: 'O', desc: '夜里用观星镜认星座，一个一个记进本子。' },
  { id: 'wish', name: '放孔明灯', key: 'K', desc: '写一句话，看它慢慢升到湖心上面去。' },
  { id: 'photo', name: '拍明信片', key: 'P', desc: '把此刻的时辰、天气和地方留在一张纸上。' },
  { id: 'weather', name: '换天气', key: 'N', desc: '晴、薄雾、细雨。水色和鱼情都会跟着变。' },
  { id: 'asset', name: '看模型资产', key: 'J → 资产', desc: '十四件 glTF 模型各在各该在的地方：船在湖上、鱼篓在码头、白菜在菜园、茶具在屋里。资产页里可以转着看。' },
  { id: 'cook', name: '灶台做饭', key: 'E', desc: '把鱼篓里的鱼做成一道菜。' },
  { id: 'sleep', name: '睡一觉', key: 'E', desc: '推进一个时辰，睡到清晨就是新的一天。' },
  { id: 'eat', name: '吃点热的', key: 'E', desc: '坐到桌边，把做好的菜吃掉。' },
  { id: 'release', name: '放生', key: '右键 / 图鉴', desc: '把鱼还回湖里。' },
  { id: 'read', name: '读爷爷的笔记', key: 'E · 书柜', desc: '客厅书柜里那本旧笔记，写着什么时候该松线。读过之后，稀有的鱼更愿意咬钩。' },
  { id: 'light', name: '开关屋里的灯', key: 'E · 门边', desc: '门口的拉绳开关。天黑了才点得亮。' },
  { id: 'window', name: '开合窗帘', key: 'E · 窗边', desc: '把窗帘拉开，白天的光就进来了。' },
  { id: 'storage', name: '打开储物箱', key: 'E · 卧室', desc: '床尾那只旧木箱，锁了很久。钥匙沉在湖里。' }
];

/** 今日委托池 */
export const QUEST_POOL = [
  { id: 'catch', text: '钓一条鱼', target: 1 },
  { id: 'skip', text: '打三次水漂', target: 3 },
  { id: 'chum', text: '撒一次饵', target: 1 },
  { id: 'boat', text: '划一趟船到深水', target: 1 },
  { id: 'gather', text: '摘点东西回来', target: 1 },
  { id: 'tea', text: '泡一壶茶', target: 1 },
  { id: 'radio', text: '换一张唱片', target: 1 },
  { id: 'chime', text: '敲一次风铃', target: 1 },
  { id: 'lantern', text: '点亮岸边一排灯', target: 1 },
  { id: 'photo', text: '拍一张明信片', target: 1 },
  { id: 'asset', text: '在湖边找找模型摆在哪', target: 1 },
  { id: 'weather', text: '换一种天气', target: 1 },
  { id: 'stargaze', text: '认出一个星座', target: 1 },
  { id: 'wish', text: '放一盏孔明灯', target: 1 },
  { id: 'cook', text: '做一道菜', target: 1 },
  { id: 'sleep', text: '睡一觉', target: 1 },
  { id: 'release', text: '放生一条鱼', target: 1 },
  { id: 'eat', text: '吃点热的', target: 1 },
  { id: 'read', text: '翻一翻爷爷的笔记', target: 1 }
];

/** 成就 */
export const BADGES = [
  { id: 'first', name: '开张', desc: '钓到第一条鱼', check: (s) => (s.totalCaught || 0) >= 1 },
  { id: 'half', name: '认得一半', desc: '图鉴见过 4 种鱼', check: (s) => Object.keys(s.fish || {}).length >= 4 },
  { id: 'allfish', name: '都见过了', desc: '集齐 8 种鱼', check: (s) => Object.keys(s.fish || {}).length >= FISH.length },
  { id: 'stones', name: '水皮上的功夫', desc: '打水漂一次跳 5 下以上', check: (s) => (s.skipBest || 0) >= 5 },
  { id: 'sailor', name: '湖心夜航', desc: '划过一次船', check: (s) => (s.boatRides || 0) >= 1 },
  { id: 'stars', name: '认得星星', desc: '记下 3 个星座', check: (s) => (s.albums?.stars || []).length >= 3 },
  { id: 'album', name: '一叠明信片', desc: '拍下 6 张照片', check: (s) => (s.albums?.photos || []).length >= 6 },
  { id: 'allacts', name: '十项全能', desc: '体验过 10 种以上活动', check: (s) => Object.keys(s.acts || {}).length >= 10 },
  { id: 'relics', name: '水替你收着', desc: '捞齐 5 件旧物', check: (s) => (s.relics || []).length >= RELICS.length },
  { id: 'day', name: '一日圆满', desc: '完成一整天三件委托', check: (s) => (s.perfectDays || 0) >= 1 }
];

export const WEATHERS = {
  clear: { id: 'clear', name: '晴', desc: '水面亮，影子清楚。', fog: 1, exposure: 1, cloud: 1 },
  fog: { id: 'fog', name: '薄雾', desc: '远山不见了，湖和天连在一起。', fog: 2.1, exposure: 0.93, cloud: 1.35 },
  rain: { id: 'rain', name: '细雨', desc: '一圈一圈的雨点，鱼会往浅处来。', fog: 1.45, exposure: 0.86, cloud: 1.6 }
};

export const TRACKS = [
  { id: 'lake', name: '湖风', desc: '只有风和水。' },
  { id: 'rain', name: '细雨', desc: '像有人轻轻敲瓦。' },
  { id: 'bugs', name: '虫鸣', desc: '草底下的一整片夏天。' }
];

export const STARS = [
  { name: '织女', text: '天琴座最亮的那颗，隔着湖看，像浮标上一点白。' },
  { name: '牛郎', text: '和织女隔着一条看不见的水。爷爷指过很多次。' },
  { name: '北斗', text: '七颗，勺口朝着木屋的屋檐。' },
  { name: '天蝎', text: '尾巴弯着，伏在南边的山脊上。' },
  { name: '仙后', text: '一个歪歪的 W，夜里最好认。' },
  { name: '夏季大三角', text: '三颗星连起来，正好罩住整个湖心。' }
];

export const WISHES = [
  '愿明年夏天还来。',
  '愿水里那些东西，一直有人替我收着。',
  '愿钓不到也没关系。',
  '愿屋子别塌，芦花别谢。',
  '愿时间走得慢一点。'
];

const PHOTO_LINES = {
  dawn: ['雾还没散，水面像没铺平的纸。', '第一缕光落在码头第三块木板上。'],
  noon: ['太阳把湖照得发白，什么都藏不住。', '蝉开始叫了，风反倒停了。'],
  dusk: ['天烧起来那一会儿，整片湖都是红的。', '影子被拉得很长，一直拖到水里。'],
  night: ['月亮落到湖心，边上有一圈很淡的光。', '星星多得不像话，水面也不肯全黑。']
};

const skipLines = [
  '石子贴着水面走了很远，最后一下没跳起来，安静地沉了。',
  '一下、两下……数到后来自己也乱了。',
  '水一圈一圈地把痕迹抹平，像什么都没发生过。'
];

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

export class Activities {
  constructor(app) {
    this.app = app;
    this.st = app.state;
    this._ensure();
  }

  /** 兼容旧存档：补齐新增字段 */
  _ensure() {
    const s = this.st;
    s.acts = s.acts && typeof s.acts === 'object' ? s.acts : {};
    s.today = s.today && typeof s.today === 'object' ? s.today : {};
    s.gather = s.gather && typeof s.gather === 'object' ? s.gather : { flower: 0, cabbage: 0 };
    s.albums = s.albums && typeof s.albums === 'object' ? s.albums : {};
    s.albums.photos = Array.isArray(s.albums.photos) ? s.albums.photos : [];
    s.albums.stars = Array.isArray(s.albums.stars) ? s.albums.stars : [];
    s.albums.wishes = Array.isArray(s.albums.wishes) ? s.albums.wishes : [];
    s.badges = Array.isArray(s.badges) ? s.badges : [];
    s.assetsSeen = Array.isArray(s.assetsSeen) ? s.assetsSeen : [];
    s.skipBest = s.skipBest || 0;
    s.boatRides = s.boatRides || 0;
    s.perfectDays = s.perfectDays || 0;
    s.chumUntil = s.chumUntil || 0;
    s.weather = WEATHERS[s.weather] ? s.weather : 'clear';
    s.track = TRACKS.find((t) => t.id === s.track) ? s.track : 'lake';
    s.hoursSeen = Array.isArray(s.hoursSeen) ? s.hoursSeen : [];
    if (!s.quest || s.quest.day !== s.day) this.newDay();
  }

  /** 新的一天：重置当日计数、抽三件委托 */
  newDay() {
    const s = this.st;
    s.today = {};
    let seed = (s.day || 1) * 7919 + 13;
    const ids = [];
    while (ids.length < 3) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const id = QUEST_POOL[seed % QUEST_POOL.length].id;
      if (!ids.includes(id)) ids.push(id);
    }
    s.quest = { day: s.day, list: ids.map((id) => ({ id, done: false })), rewarded: false };
    this.app.store.save();
  }

  quests() {
    const q = this.st.quest;
    if (!q) return [];
    return q.list.map((item) => {
      const def = QUEST_POOL.find((d) => d.id === item.id) || { text: item.id, target: 1 };
      return {
        id: item.id, text: def.text, target: def.target,
        cur: Math.min(def.target, this.st.today[item.id] || 0),
        done: item.done
      };
    });
  }

  questProgress() {
    const list = this.quests();
    return { done: list.filter((q) => q.done).length, total: list.length, all: list.every((q) => q.done) };
  }

  /** 记一次活动：累计 + 今日 + 委托 + 成就 */
  note(id, n = 1) {
    if (!id) return;
    const s = this.st;
    s.acts[id] = (s.acts[id] || 0) + n;
    s.today[id] = (s.today[id] || 0) + n;
    this._checkQuests();
    this._checkBadges();
    this.app.store.save();
  }

  _checkQuests() {
    const s = this.st;
    const q = s.quest;
    if (!q || q.rewarded) return;
    let changed = false;
    for (const item of q.list) {
      if (item.done) continue;
      const def = QUEST_POOL.find((d) => d.id === item.id);
      if (def && (s.today[item.id] || 0) >= def.target) {
        item.done = true;
        changed = true;
        this.app.ui.toast(`做完一件：${def.text}`, 2.2);
        this.app.ui.log(`✓ ${def.text}`);
      }
    }
    if (changed && q.list.every((i) => i.done)) {
      q.rewarded = true;
      s.perfectDays = (s.perfectDays || 0) + 1;
      this.app.ui.toast('今天的三件事都做完了。湖心印记 +1', 3.4);
      this.app.ui.log('第 ' + s.day + ' 天，圆满');
      this.app.ui.flashWarm(0.7);
      this.app.audio?.caught(2);
      this._checkBadges();
    }
  }

  _checkBadges() {
    const s = this.st;
    for (const b of BADGES) {
      if (s.badges.includes(b.id)) continue;
      let ok = false;
      try { ok = !!b.check(s); } catch (e) { void e; }
      if (ok) {
        s.badges.push(b.id);
        this.app.ui.toast(`得到一枚印记 · ${b.name}`, 3);
        this.app.ui.log(`成就：${b.name}`);
      }
    }
  }

  /** 旅程完成度：图鉴 + 旧物 + 活动 + 相册 + 成就 */
  progress() {
    const s = this.st;
    const parts = [
      { name: '图鉴', cur: Object.keys(s.fish || {}).length, total: FISH.length },
      { name: '旧物', cur: (s.relics || []).length, total: RELICS.length },
      { name: '活动', cur: Object.keys(s.acts || {}).length, total: ACTS.length },
      { name: '明信片', cur: s.albums.photos.length, total: 6 },
      { name: '印记', cur: s.badges.length, total: BADGES.length }
    ];
    const cur = parts.reduce((a, p) => a + Math.min(p.cur, p.total), 0);
    const total = parts.reduce((a, p) => a + p.total, 0);
    return { parts, cur, total, percent: Math.round(cur / total * 100) };
  }

  /** 钓鱼加成：撒饵、划船（越往湖心越深）、天气、笔记都会改这里 */
  fishingMods() {
    const s = this.st;
    const chum = Date.now() < (s.chumUntil || 0);
    const p = this.app.props;
    const boat = !!p?.inBoat;
    const depth = p?.boatDepth?.() ?? (boat ? 1 : 0);   // 0 岸边 → 1 湖心
    const w = s.weather;
    return {
      chum, boat, weather: w, depth,
      rare: (chum ? 1.55 : 1) * (boat ? 1.15 + 0.55 * depth : 1)
        * (w === 'rain' ? 1.3 : 1) * (s.readNotes ? 1.2 : 1),
      dist: (boat ? 8 + 12 * depth : 0) + (chum ? 2 : 0),
      wait: (chum ? 0.55 : 1) * (w === 'rain' ? 0.82 : 1) * (s.readNotes ? 0.92 : 1)
    };
  }

  /** 统一入口：做一件活动。返回给 UI 的结果 */
  do(id, opt = {}) {
    const app = this.app, s = this.st, ui = app.ui;
    const night = app.time.sample().night;
    const ok = (title, text, toast) => {
      if (toast) ui.toast(toast, 2.6);
      ui.log(title);
      return { ok: true, title, text, toast: toast || title };
    };
    const no = (text) => { ui.toast(text, 2.2); return { ok: false, title: '', text, toast: text }; };

    switch (id) {
      case 'skip': {
        if (app.player.pos.z > 14) return no('走到码头边再捡石头');
        const n = Math.max(1, 2 + Math.floor(Math.random() * 6) - (s.weather === 'rain' ? 1 : 0));
        const wasBest = n > s.skipBest;
        s.skipBest = Math.max(s.skipBest, n);
        app.props?.skipStone(n);
        app.audio.splash(0.45);
        this.note('skip');
        const best = wasBest ? '，是这些天最好的一次' : '';
        return ok('打水漂', `石子在水面上跳了 ${n} 下${best}。\n${pick(skipLines)}`, `跳了 ${n} 下`);
      }

      case 'chum': {
        s.chumUntil = Date.now() + 90_000;
        app.props?.chumEffect();
        app.audio.splash(0.6);
        this.note('chum');
        return ok('撒饵', '碎饵落下去，水面先是静了一瞬，然后一圈一圈地皱起来。\n接下来一会儿，鱼来得更快，深处的鱼也愿意靠岸。', '撒了一把饵 · 90 秒内鱼情变好');
      }

      case 'boat': {
        const p = app.props;
        if (!p) return no('船还没备好');
        if (p.inBoat) {
          const sailingBack = p.leaveBoat();
          return ok('往回划', sailingBack
            ? '调转船头，桨一下一下地往码头去。\n靠近岸的时候，水色又浅了。'
            : '码头到了。踩上木板，脚底下总算不晃了。',
          sailingBack ? '掉头往岸边划 · B 可随时靠岸' : '回到码头了');
        }
        p.boardBoat();
        s.boatRides = (s.boatRides || 0) + 1;
        this.note('boat');
        return ok('划船滑向湖心', '解开缆绳，船自己往外飘了一点。\nW / S 划桨，A / D 转舵；越往湖心，水越深，竿下越可能碰到大鱼。\n按 B 可以掉头回码头。', '上船了 · W/S 划桨 · A/D 转舵 · B 回岸');
      }

      case 'gather': {
        const kind = opt.kind || (app.player.pos.z > 17 ? 'cabbage' : 'flower');
        s.gather[kind] = (s.gather[kind] || 0) + 1;
        app.props?.gatherAt(kind);
        app.audio.tick();
        this.note('gather');
        const what = kind === 'cabbage' ? '一棵白菜' : '一朵小野花';
        return ok('采摘', `摘了${what}。\n${kind === 'cabbage' ? '晚上可以煮汤。' : '夹进手记里，纸会留一点很淡的绿。'}`, `摘了${what}`);
      }

      case 'tea': {
        app.audio.tick();
        ui.flashWarm(0.35);
        this.note('tea');
        return ok('泡茶', '水刚滚，茶叶在杯里慢慢舒开。\n什么都不做，坐一会儿，壶就凉了。', '喝了一杯茶');
      }

      case 'radio': {
        const i = TRACKS.findIndex((t) => t.id === s.track);
        const next = TRACKS[(i + 1) % TRACKS.length];
        s.track = next.id;
        app.audio.setSoundscape(next.id);
        this.note('radio');
        return ok('留声机', `换上《${next.name}》那张。\n${next.desc}`, `唱片：${next.name}`);
      }

      case 'chime': {
        app.audio.chime();
        app.props?.ringChime();
        this.note('chime');
        return ok('敲风铃', '铜管互相碰了几下，声音一直飘到水面上。\n风接着响，不用再碰它。', '风铃响了');
      }

      case 'lantern': {
        const on = app.props?.toggleLantern();
        this.note('lantern');
        return ok('岸边的电石灯', on
          ? '沿着水边，一盏接一盏亮了起来。\n火苗在石室里稳住，把整条岸线照出一圈暖边。\n夜里看得见浮标了。'
          : '把一排灯都吹熄。天快亮了，也用不着了。', on ? '岸边一排灯亮了' : '一排灯熄了');
      }

      case 'stargaze': {
        if (night < 0.5) return no('要等天黑了才看得见星');
        const left = STARS.filter((x) => !s.albums.stars.includes(x.name));
        if (!left.length) { this.note('stargaze'); return ok('观星', '这些星星都认得了。还是忍不住又看了一遍。', '都认得了'); }
        const star = pick(left);
        s.albums.stars.push(star.name);
        this.note('stargaze');
        return ok('观星', `认出了${star.name}。\n${star.text}`, `记下星座：${star.name}`);
      }

      case 'wish': {
        if (night < 0.5) return no('孔明灯要夜里放才看得见');
        const w = pick(WISHES);
        s.albums.wishes.push({ day: s.day, text: w, hour: app.time.clock });
        app.props?.launchLantern();
        app.audio.whoosh(0.4);
        this.note('wish');
        return ok('放孔明灯', `在纸上写：${w}\n灯慢慢升起来，越过芦苇，往湖心去了。\n看了很久，直到分不清它是灯还是星。`, '放了一盏孔明灯');
      }

      case 'read': {
        const first = !s.readNotes;
        s.readNotes = true;
        this.note('read');
        app.house?.setBookGlow?.(true);
        return ok('爷爷的钓鱼笔记', first
          ? '纸边卷了，字迹被手汗磨淡。\n「浮标先点两下，别急。第三下才是真咬。」\n「鱼往深里扎的时候就松线，跟它走一段，它自己会回来。」\n\n往后抛竿，稀有的鱼会更容易咬钩，等待也短一点。'
          : '又翻到那一页。「钓不到也没关系，坐着就好。」', first ? '读过笔记 · 鱼情变好了' : '又读了一遍');
      }

      case 'light': {
        const on = app.house?.toggleLights?.() ?? false;
        s.lightsOn = on;
        this.note('light');
        return ok('屋里的灯', on
          ? '拉了一下绳，屋里暖起来。窗上的影子也软了。'
          : '灯灭了。剩下的光从窗子进来，刚好够看清桌角。', on ? '灯亮了' : '灯关了');
      }

      case 'window': {
        const on = app.house?.toggleWindow?.() ?? false;
        s.windowOpen = on;
        this.note('window');
        return ok('窗帘', on
          ? '把布帘拨到一边，湖风一下子灌进来。'
          : '放下帘子，屋里安静了一点点。', on ? '窗帘拉开了' : '窗帘放下了');
      }

      case 'storage': {
        if (!s.relics.includes('key')) return no('箱子上挂着锁，钥匙还在湖里');
        const first = !s.openedStorage;
        s.openedStorage = true;
        app.house?.setChestOpen?.(true);
        this.note('storage');
        return ok('床尾的旧木箱', first
          ? '锁很涩，转了两下才开。\n里面是一小卷渔线、两只备用浮标，还有一件叠得整整齐齐的旧外套。\n袖口磨白了，是爷爷的尺寸。'
          : '又打开看了一眼。东西都还在原位。', first ? '打开了储物箱' : '看了看箱子');
      }

      case 'photo': {
        const key = app.time.key;
        const line = pick(PHOTO_LINES[key] || PHOTO_LINES.dawn);
        const place = app.props?.inBoat ? '湖心' :
          app.house.roomAt(app.player.pos) ||
          (app.player.pos.z <= 8 ? '码头' : app.player.pos.z > 20 ? '木屋前' : '岸上');
        const rec = {
          id: Date.now(), day: s.day, hour: app.time.clock, label: app.time.label,
          weather: WEATHERS[s.weather].name, place, line
        };
        s.albums.photos.unshift(rec);
        if (s.albums.photos.length > 24) s.albums.photos.pop();
        app.audio.shutter();
        ui.flashPhoto?.();
        this.note('photo');
        return ok('拍明信片', `${app.time.label} ${app.time.clock} · ${place} · ${WEATHERS[s.weather].name}\n${line}`, '收进相册了');
      }

      case 'weather': {
        const order = ['clear', 'fog', 'rain'];
        const next = order[(order.indexOf(s.weather) + 1) % order.length];
        s.weather = next;
        app.props?.setWeather(next);
        app.applyWeather();
        this.note('weather');
        return ok('换天气', `${WEATHERS[next].name}。${WEATHERS[next].desc}`, `天气：${WEATHERS[next].name}`);
      }

      case 'asset': {
        const list = app.library?.models || [];
        if (!list.length) return no('模型资产正在载入');
        const info = opt.id ? list.find((m) => m.id === opt.id) : pick(list);
        if (info && !s.assetsSeen.includes(info.id)) s.assetsSeen.push(info.id);
        this.note('asset');
        return { ok: true, title: '模型资产', text: info ? `${info.name} · ${info.cat} · ${info.triangles} 三角面` : '', panel: 'assets', assetId: info?.id, toast: '打开模型陈列' };
      }

      default:
        return no('这里没什么可做的');
    }
  }

  /** 手工调过几个不同时辰（成就 / 手记用） */
  noteHour(h) {
    const bucket = Math.floor(h / 4);
    if (!this.st.hoursSeen.includes(bucket)) {
      this.st.hoursSeen.push(bucket);
      this.app.store.save();
    }
  }
}
