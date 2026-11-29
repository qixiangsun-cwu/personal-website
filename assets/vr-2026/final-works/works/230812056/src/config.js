/**
 * 全局配置：时段、鱼、旧物、菜谱、场景参数
 */

export const TIMES = {
  dawn: {
    key: 'dawn',
    label: '清晨',
    hour: 6,
    sky: { top: 0x8fb3c8, mid: 0xd4dee0, low: 0xf0e8d6, sun: 0xffe9c8 },
    sun: { pos: [-95, 22, -55], color: 0xffe2bc, intensity: 1.35 },
    ambient: 0xbcd2de,
    fog: { color: 0xdde8e8, density: 0.0040 },
    water: { deep: 0x23424d, shallow: 0x618f8b, sky: 0xd8e2e4 },
    exposure: 0.87,
    auto: 150
  },
  noon: {
    key: 'noon',
    label: '正午',
    hour: 13,
    sky: { top: 0x6fa3c4, mid: 0xa9c9d8, low: 0xe4ecec, sun: 0xfff6e2 },
    sun: { pos: [20, 90, -80], color: 0xfff4de, intensity: 2.1 },
    ambient: 0xbcd6e2,
    fog: { color: 0xdde8e8, density: 0.0042 },
    water: { deep: 0x1e4650, shallow: 0x69a09a, sky: 0xbcd8de },
    exposure: 0.9,
    auto: 180
  },
  dusk: {
    key: 'dusk',
    label: '黄昏',
    hour: 18,
    sky: { top: 0x6a6f96, mid: 0xd99a7c, low: 0xf4c98e, sun: 0xffb877 },
    sun: { pos: [-110, 14, -70], color: 0xffb06a, intensity: 1.85 },
    ambient: 0xd2a894,
    fog: { color: 0xe4c0a2, density: 0.006 },
    water: { deep: 0x20303e, shallow: 0x83735f, sky: 0xe8c0a0 },
    exposure: 0.98,
    auto: 150
  },
  night: {
    key: 'night',
    label: '夜',
    hour: 22,
    sky: { top: 0x0d1526, mid: 0x1d2b42, low: 0x35455c, sun: 0xdfe8ff },
    sun: { pos: [70, 40, -100], color: 0xa8c0e8, intensity: 0.55 },
    ambient: 0x39496a,
    fog: { color: 0x22324a, density: 0.0092 },
    water: { deep: 0x0a1524, shallow: 0x25384e, sky: 0x2a3c56 },
    exposure: 1.16,
    auto: 180
  }
};

export const TIME_ORDER = ['dawn', 'noon', 'dusk', 'night'];

/**
 * 鱼种
 * rarity: 1 常见 / 2 少见 / 3 稀有 / 4 传说
 * fight: 挣扎强度 0-1
 * depth: 需要的抛竿距离下限（米）——抛得够远才遇得到
 */
export const FISH = [
  {
    id: 'baitiao', name: '白条', rarity: 1, len: [0.12, 0.22], weight: [0.05, 0.18],
    fight: 0.2, speed: 0.5, times: ['dawn', 'noon', 'dusk'], depth: 3,
    body: 0xd8dde0, belly: 0xf4f6f6, fin: 0xc2ccd2,
    note: '水皮子上最不安分的一种，浮标一动它就跑了。'
  },
  {
    id: 'jiyu', name: '鲫鱼', rarity: 1, len: [0.18, 0.32], weight: [0.2, 0.7],
    fight: 0.34, speed: 0.4, times: ['dawn', 'noon', 'dusk', 'night'], depth: 3,
    body: 0x8a8474, belly: 0xd8d2c2, fin: 0x6e6858,
    note: '最容易钓到的鱼。小时候第一次钓鱼，钓上来的就是它。'
  },
  {
    id: 'liyu', name: '鲤鱼', rarity: 2, len: [0.35, 0.62], weight: [1.2, 3.6],
    fight: 0.55, speed: 0.55, times: ['dawn', 'dusk', 'night'], depth: 8,
    body: 0xa8834e, belly: 0xd9c294, fin: 0x8a6a3c,
    note: '上钩之后会往深水扎，你得顺着它，别硬拉。'
  },
  {
    id: 'guiyu', name: '鳜鱼', rarity: 3, len: [0.28, 0.45], weight: [0.6, 1.8],
    fight: 0.62, speed: 0.7, times: ['dawn', 'dusk'], depth: 12,
    body: 0x6a7050, belly: 0xc8c8a8, fin: 0x4e5438,
    note: '躲在石头缝里，只在光斜着照进水里的时候出来。'
  },
  {
    id: 'heiyu', name: '黑鱼', rarity: 3, len: [0.4, 0.7], weight: [1.5, 4.2],
    fight: 0.78, speed: 0.85, times: ['noon', 'dusk', 'night'], depth: 10,
    body: 0x3a3f3c, belly: 0x8a9284, fin: 0x2a2e2c,
    note: '力气大得不像话。上钩那一下，竿子会直接被拽弯。'
  },
  {
    id: 'jinli', name: '锦鲤', rarity: 4, len: [0.45, 0.8], weight: [2.0, 5.5],
    fight: 0.6, speed: 0.6, times: ['dusk'], depth: 14,
    body: 0xe07a4a, belly: 0xf6dcc4, fin: 0xf2b48a, glow: 0xffb070,
    note: '没人说得清它从哪来。看见它的时候，天正好在烧。'
  },
  {
    id: 'yinji', name: '银鲫', rarity: 2, len: [0.2, 0.34], weight: [0.3, 0.9],
    fight: 0.3, speed: 0.45, times: ['dawn', 'noon', 'night'], depth: 5,
    body: 0x9aa8b4, belly: 0xdde6ec, fin: 0x7a8894, glow: 0x88b8d8,
    note: '夜里水面下会有一点一点的白光，那是它的鳞。'
  },
  {
    id: 'yueying', name: '月影', rarity: 4, len: [0.6, 1.1], weight: [3.0, 8.0],
    fight: 0.72, speed: 0.55, times: ['night'], depth: 18,
    body: 0x5a7a9a, belly: 0xc8e0f0, fin: 0x8ab0d0, glow: 0x6fd0ff,
    note: '只在月亮落到湖心的时候出现。钓上来的时候，它身上还有光。'
  }
];

/** 5 件旧物，构成一条轻故事线 */
export const RELICS = [
  {
    id: 'marble', name: '玻璃弹珠', glyph: '珠',
    text: '一颗玻璃弹珠，里面卷着一缕蓝。\n你记得它。七岁那年你蹲在码头边玩，它从指缝里滚进水里，你哭了很久。\n爷爷说：水会替你收着。'
  },
  {
    id: 'key', name: '生锈的钥匙', glyph: '钥',
    text: '一把锈死的钥匙，齿已经被水磨圆了。\n是木屋后面那间储物间的。你走的那年，爷爷把门锁上，说等你回来再开。\n钥匙一直在湖里。'
  },
  {
    id: 'photo', name: '半张照片', glyph: '照',
    text: '半张被泡烂的照片。剩下的部分里，有一只手搭在你肩上。\n你想不起来那天拍了什么，只记得阳光很晃，你一直在笑。',
    cond: (s) => s.relics.length >= 2
  },
  {
    id: 'letter', name: '瓶中信', glyph: '信',
    text: '一个封着蜡的玻璃瓶。信纸上的字被水浸开了大半，只有最后一行还看得清：\n「钓不到也没关系，坐着就好。」',
    cond: (s) => s.relics.length >= 3
  },
  {
    id: 'hook', name: '旧鱼钩', glyph: '钩',
    text: '一枚老式的鱼钩，绑线的地方缠着褪色的红棉线。\n你认得这个结。爷爷绑钩的时候，总是用牙咬紧线头。\n钩尖早就钝了。它在这儿等了很久。',
    cond: (s) => s.relics.length >= 4,
    final: true
  }
];

/**
 * 菜谱：把鱼篓里的鱼放到灶上会变成什么
 * refuse: 这条鱼不下锅
 */
export const DISHES = {
  baitiao: { name: '椒盐白条', text: '炸得酥，连骨头都能嚼。', warm: 1 },
  jiyu: { name: '鲫鱼豆腐汤', text: '汤炖成乳白色，像早上湖面上的雾。', warm: 2 },
  liyu: { name: '红烧鲤鱼', text: '灶上咕嘟咕嘟地响，甜咸味能从门缝飘到码头上。', warm: 3 },
  guiyu: { name: '清蒸鳜鱼', text: '只放姜丝和一点盐。肉一挑就下来。', warm: 3 },
  heiyu: { name: '酸菜鱼', text: '辣得人额头出汗，正好配夜里的风。', warm: 3 },
  yinji: { name: '银鲫粥', text: '小火慢慢熬，米粒开了花。夜里吃最合适。', warm: 2 },
  jinli: {
    name: '——', refuse: true,
    text: '你把它按在案板上，看了很久。\n最后还是放回了水里。'
  },
  yueying: {
    name: '——', refuse: true,
    text: '刀碰到它身上那层光的瞬间，你停了手。\n它不该待在锅里。'
  }
};

/**
 * 木屋：三间房。
 *   右侧整间 —— 客厅（前门进来就是）
 *   左侧前半 —— 厨房（灶台）
 *   左侧后半 —— 卧室（床）
 * 左侧两间各有一扇门通向客厅，点门可以直接过去。
 */
export const HOUSE = {
  x: -9,
  z: 16.8,
  w: 10.6,       // 外墙宽
  d: 8.4,        // 外墙深
  wall: 0.16,    // 墙厚
  partition: 0.14,
  floor: 0.42,   // 室内地面高度
  height: 2.82,  // 室内净高
  door: { x: -7.4, width: 1.34, height: 2.05 },
  porch: { z0: 20.7, z1: 22.1, x0: -8.9, x1: -5.9, y: 0.42 },
  splitX: -9.7,        // 厨房/卧室 与 客厅 之间的隔墙
  splitZ: 17.4,        // 厨房 与 卧室 之间的隔墙
  roomDoor: {
    width: 1.15,
    height: 2.02,
    kitchenZ: 19.55,   // 客厅 ↔ 厨房
    bedroomZ: 15.35    // 客厅 ↔ 卧室
  }
};

/** 场景布局 */
export const WORLD = {
  waterSize: 420,
  dock: { x: 0, z: 3.5, width: 2.6, length: 11.4, height: 0.62 },
  shoreZ: 9,
  house: { x: HOUSE.x, z: HOUSE.z },
  path: { from: { x: -7.4, z: 22.5 }, to: { x: -1.1, z: 8.8 } },
  castMin: 3,
  castMax: 34,
  lineMax: 40
};

/** 玩家 */
export const PLAYER = {
  eye: 1.62,
  speed: 2.4,
  runSpeed: 4.8,
  radius: 0.3,
  bounds: { x: [-17, 17], z: [-1.6, 28] }
};
