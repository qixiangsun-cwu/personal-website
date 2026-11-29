const KEY = 'huxin.save.v2';
const OLD_KEY = 'huxin.save.v1';

const DEFAULT = () => ({
  fish: {},          // id -> { count, max }
  creel: [],         // 鱼篓：逐条渔获 { uid, id, len, weight, timeKey, ts }
  relics: [],        // 已钓到的旧物 id
  dishes: {},        // id -> 做过的份数
  eaten: 0,          // 吃过几顿
  sleeps: 0,         // 睡过几觉
  day: 1,            // 第几天
  totalCaught: 0,
  released: 0,       // 放生条数
  dryStreak: 0,      // 连续没钓到新鱼的次数（保底用）
  catchStreak: 0,    // 连着上鱼的次数（手感加成）
  bestCatch: 0,      // 最大的一条（米）
  readNotes: false,  // 读过爷爷的钓鱼笔记
  openedStorage: false, // 用钥匙开过储物箱
  lightsOn: true,    // 屋里的灯
  windowOpen: true,  // 窗帘
  timeKey: 'dawn',
  ending: false,
  tutorial: {},      // 新手提示已看过
  seenHelp: false,

  // ---- 湖畔活动（新增）----
  acts: {},          // 活动 id -> 累计次数
  today: {},         // 当日活动计数（委托用）
  gather: { flower: 0, cabbage: 0 },
  albums: { photos: [], stars: [], wishes: [] },
  badges: [],        // 已获得的印记 id
  assetsSeen: [],    // 看过的模型 id
  hoursSeen: [],     // 手动调过的时辰段
  quest: null,       // { day, list:[{id,done}], rewarded }
  skipBest: 0,
  boatRides: 0,
  perfectDays: 0,
  chumUntil: 0,
  weather: 'clear',
  track: 'lake',
  timeHour: 6
});

function normalize(raw) {
  const base = DEFAULT();
  if (!raw || typeof raw !== 'object') return base;
  const d = Object.assign(base, raw);
  d.fish = raw.fish && typeof raw.fish === 'object' ? raw.fish : {};
  d.creel = Array.isArray(raw.creel) ? raw.creel : [];
  d.relics = Array.isArray(raw.relics) ? raw.relics : [];
  d.dishes = raw.dishes && typeof raw.dishes === 'object' ? raw.dishes : {};
  d.tutorial = raw.tutorial && typeof raw.tutorial === 'object' ? raw.tutorial : {};
  d.acts = raw.acts && typeof raw.acts === 'object' ? raw.acts : {};
  d.today = raw.today && typeof raw.today === 'object' ? raw.today : {};
  d.gather = raw.gather && typeof raw.gather === 'object' ? raw.gather : { flower: 0, cabbage: 0 };
  d.badges = Array.isArray(raw.badges) ? raw.badges : [];
  d.assetsSeen = Array.isArray(raw.assetsSeen) ? raw.assetsSeen : [];
  d.hoursSeen = Array.isArray(raw.hoursSeen) ? raw.hoursSeen : [];
  const al = raw.albums && typeof raw.albums === 'object' ? raw.albums : {};
  d.albums = {
    photos: Array.isArray(al.photos) ? al.photos : [],
    stars: Array.isArray(al.stars) ? al.stars : [],
    wishes: Array.isArray(al.wishes) ? al.wishes : []
  };
  return d;
}

export class Store {
  constructor() {
    this.data = this.load();
    this._uid = Date.now() % 100000;
  }

  load() {
    try {
      let raw = localStorage.getItem(KEY);
      if (!raw) {
        // 旧存档迁移：至少把图鉴与旧物带过来
        const old = localStorage.getItem(OLD_KEY);
        if (old) {
          const o = JSON.parse(old);
          return normalize({ fish: o.fish, relics: o.relics, totalCaught: o.totalCaught, timeKey: o.timeKey, ending: o.ending });
        }
        return DEFAULT();
      }
      return normalize(JSON.parse(raw));
    } catch (e) {
      void e;
      return DEFAULT();
    }
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch (e) { void e; }
  }

  reset() {
    this.data = DEFAULT();
    this.save();
  }

  get fishCount() {
    return Object.keys(this.data.fish).length;
  }

  /** 记一条进鱼篓 */
  addCatch(id, len, weight, timeKey) {
    const st = this.data;
    this._uid += 1;
    const rec = { uid: this._uid, id, len, weight, timeKey, ts: Date.now() };
    st.creel.unshift(rec);
    // 鱼篓最多 24 条，超出的最旧的自动放回
    let overflow = 0;
    while (st.creel.length > 24) {
      st.creel.pop();
      overflow += 1;
    }
    return { rec, overflow };
  }

  removeCatch(uid) {
    const st = this.data;
    const i = st.creel.findIndex((c) => c.uid === uid);
    if (i < 0) return null;
    const [rec] = st.creel.splice(i, 1);
    st.released += 1;
    return rec;
  }

  /** 下锅：从鱼篓里拿走一条（不计入放生） */
  consumeCatch(uid) {
    const st = this.data;
    const i = st.creel.findIndex((c) => c.uid === uid);
    if (i < 0) return null;
    return st.creel.splice(i, 1)[0];
  }

  /** 鱼篓总重 */
  get creelWeight() {
    return this.data.creel.reduce((a, c) => a + (c.weight || 0), 0);
  }
}
