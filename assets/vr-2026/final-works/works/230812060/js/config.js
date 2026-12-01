/**
 * 全局配置：场景表 / 光照 / 传送 / 结局文本
 * 坐标全部使用 glTF 右手系（Y 上），单位米，与 8 个 GLB 场景一致。
 */

export const EYE_HEIGHT = 1.62;

/** 场景顺序即剧情顺序。spawn 为 [x, z]，yaw 为绕 Y 轴朝向（0 = 面向 -Z）。 */
export const SCENES = [
  {
    id: '01',
    file: '01_入口_Entrance.glb',
    name: '入口 · 沈宅门楼',
    act: 1,
    subtitle: '子夜。你握着黄铜钥匙，站在沈家宅门前。三十七年前的卷宗，只留下一页空白。',
    spawn: [0, 4.35],
    yaw: 0,
    size: [13.4, 5.29, 12.0],
    fog: { color: 0x0a1116, density: 0.026 },
    lights: [
      { type: 'ambient', color: 0x2b3644, intensity: 0.9 },
      { type: 'hemi', sky: 0x4a6a86, ground: 0x1a1512, intensity: 0.7 },
      { type: 'point', pos: [-2.25, 3.2, -2.4], color: 0xe8905a, intensity: 26, distance: 9 },
      { type: 'point', pos: [2.25, 3.2, -2.4], color: 0xe8905a, intensity: 26, distance: 9 },
      { type: 'point', pos: [0, 2.6, 1.2], color: 0x9fbdd6, intensity: 16, distance: 10 },
      { type: 'dir', pos: [-5, 9, 6], color: 0x7f9fbb, intensity: 0.9 }
    ]
  },
  {
    id: '02',
    file: '02_前厅_FrontHall.glb',
    name: '前厅 · 证据层',
    act: 1,
    subtitle: '前厅的陈设被人擦过一遍，只有座钟停在九点零七分。',
    spawn: [0, 3.95],
    yaw: 0,
    size: [13.22, 4.85, 11.13],
    fog: { color: 0x121619, density: 0.024 },
    lights: [
      { type: 'ambient', color: 0x33302e, intensity: 1.0 },
      { type: 'hemi', sky: 0x5c6f7a, ground: 0x201914, intensity: 0.6 },
      { type: 'point', pos: [0, 3.0, -1.0], color: 0xd89055, intensity: 42, distance: 11 },
      { type: 'point', pos: [-4.8, 2.2, -4.4], color: 0xc9a05a, intensity: 16, distance: 7 },
      { type: 'point', pos: [0.7, 1.6, -2.5], color: 0x6d4ac2, intensity: 10, distance: 5 },
      { type: 'dir', pos: [4, 8, 5], color: 0x8fa6b5, intensity: 0.8 }
    ]
  },
  {
    id: '03',
    file: '03_走廊_Corridor.glb',
    name: '走廊 · 回魂镜',
    act: 1,
    subtitle: '走廊尽头挂着一面镜子。镜面上的血书还没干透。',
    spawn: [0, 7.4],
    yaw: 0,
    size: [6.62, 4.93, 17.04],
    fog: { color: 0x0e1720, density: 0.030 },
    lights: [
      { type: 'ambient', color: 0x2a3038, intensity: 0.85 },
      { type: 'point', pos: [0, 3.0, -1.0], color: 0xc76c43, intensity: 22, distance: 8 },
      { type: 'point', pos: [0, 3.0, -5.0], color: 0xc76c43, intensity: 22, distance: 8 },
      { type: 'point', pos: [0, 2.0, -7.4], color: 0x4fbca7, intensity: 26, distance: 7 },
      { type: 'dir', pos: [3, 7, 3], color: 0x7d97ab, intensity: 0.55 }
    ]
  },
  {
    id: '04',
    file: '04_书房_Study.glb',
    name: '书房 · 子夜',
    act: 2,
    subtitle: '书房。案卷摊开在书案上，像有人刚刚离开。',
    spawn: [0, 3.55],
    yaw: 0,
    size: [13.91, 5.03, 10.13],
    fog: { color: 0x101518, density: 0.025 },
    lights: [
      { type: 'ambient', color: 0x2e2b28, intensity: 0.95 },
      { type: 'point', pos: [0.2, 2.4, -0.6], color: 0xf2a05c, intensity: 30, distance: 9 },
      { type: 'point', pos: [0, 2.0, -4.3], color: 0x4fbca7, intensity: 24, distance: 7 },
      { type: 'point', pos: [5.4, 2.0, 0.6], color: 0x8e7a55, intensity: 12, distance: 6 },
      { type: 'dir', pos: [-4, 8, 4], color: 0x8ea4b3, intensity: 0.7 }
    ]
  },
  {
    id: '05',
    file: '05_暗门_HiddenPassage.glb',
    name: '暗门 · 密道',
    act: 2,
    subtitle: '石阶向下，符咒贴了两侧。墙上的字说：真相在井下。',
    spawn: [0, 5.1],
    yaw: 0,
    size: [5.6, 4.31, 13.0],
    fog: { color: 0x0b1214, density: 0.042 },
    lights: [
      { type: 'ambient', color: 0x223034, intensity: 0.8 },
      { type: 'point', pos: [1.6, 1.4, 1.9], color: 0x55c7ae, intensity: 20, distance: 7 },
      { type: 'point', pos: [0, 2.2, -3.0], color: 0x698d84, intensity: 14, distance: 9 },
      { type: 'point', pos: [0, 1.8, -5.6], color: 0x8fb6a8, intensity: 12, distance: 7 }
    ]
  },
  {
    id: '06',
    file: '06_灵堂_MemorialHall.glb',
    name: '灵堂 · 沈府',
    act: 3,
    subtitle: '灵堂。三块灵位，两盏白灯，还有一盏熄灭的引魂灯。',
    spawn: [0, 4.15],
    yaw: 0,
    size: [13.22, 5.33, 11.13],
    fog: { color: 0x141719, density: 0.028 },
    lights: [
      { type: 'ambient', color: 0x302c28, intensity: 0.95 },
      { type: 'point', pos: [0, 2.6, -3.2], color: 0xe3a064, intensity: 34, distance: 10 },
      { type: 'point', pos: [1.7, 2.0, -3.3], color: 0x4cd9b8, intensity: 18, distance: 6 },
      { type: 'point', pos: [0, 3.4, 1.0], color: 0x9aa6ad, intensity: 14, distance: 9 },
      { type: 'dir', pos: [3, 7, 5], color: 0x8b9aa3, intensity: 0.45 }
    ]
  },
  {
    id: '07',
    file: '07_枯井_DryWell.glb',
    name: '枯井 · 后院',
    act: 3,
    egg: true,
    subtitle: '后院。井是干的，井底却映着月亮。',
    spawn: [0, 5.45],
    yaw: 0,
    size: [15.0, 5.07, 14.0],
    fog: { color: 0x0b1a20, density: 0.030 },
    lights: [
      { type: 'ambient', color: 0x1f2c33, intensity: 0.9 },
      { type: 'hemi', sky: 0x6d93ab, ground: 0x141a18, intensity: 0.65 },
      { type: 'point', pos: [0, 2.0, -1.0], color: 0x53e0c0, intensity: 40, distance: 10 },
      { type: 'dir', pos: [-4, 10, 4], color: 0x8ab5ca, intensity: 1.1 }
    ]
  },
  {
    id: '08',
    file: '08_灵界层_SpiritRealm.glb',
    name: '灵界层 · 记忆',
    act: 3,
    egg: true,
    subtitle: '脚下是浮空的记忆。巨大的回魂镜里，阿棠转过身来。',
    spawn: [0, 6.1],
    yaw: 0,
    size: [11.46, 6.26, 13.49],
    fog: { color: 0x071b20, density: 0.030 },
    lights: [
      { type: 'ambient', color: 0x24424a, intensity: 1.2 },
      { type: 'hemi', sky: 0x59e6c7, ground: 0x08171a, intensity: 0.7 },
      { type: 'point', pos: [0, 3.1, -5.8], color: 0x59e6c7, intensity: 55, distance: 14 },
      { type: 'point', pos: [0, 2.0, 2.0], color: 0x527c91, intensity: 26, distance: 12 }
    ]
  }
];

export const ACTS = {
  1: { label: '一幕 · 入宅', music: 'act1' },
  2: { label: '二幕 · 探案', music: 'act2' },
  3: { label: '三幕 · 真相', music: 'act3' }
};

/** 六件证物（画面右上角）。前四件是打开走廊的门闸条件。 */
export const EVIDENCE = [
  { id: 'clock', char: '钟', name: '座钟', gate: true },
  { id: 'scroll', char: '谱', name: '族谱', gate: true },
  { id: 'safe', char: '箱', name: '保险箱', gate: true },
  { id: 'niche', char: '格', name: '暗格', gate: true },
  { id: 'case', char: '卷', name: '沈宅案卷', gate: false },
  { id: 'lock', char: '锁', name: '阿棠银锁', gate: false }
];

/**
 * 场景传送点（写在每幕出入口）。requires 返回 true 才可用。
 * at 为 [x, z]，朝向 yaw 用于落地后转身。
 */
export const PORTALS = [
  { scene: '01', at: [0, -2.55], to: '02', label: '推门前厅', yaw: 0 },
  {
    scene: '02', at: [0, -4.85], to: '03', label: '拉开门闩 · 去走廊', yaw: 0,
    gate: 'evidence4',
    locked: '门闩纹丝不动。还差证物。'
  },
  {
    scene: '03', at: [0, -7.55], to: '04', label: '拉开书房门', yaw: 0,
    gate: 'studyDoor', locked: '门把手被铁丝缠死了。'
  },
  {
    scene: '03', at: [0, 8.30], to: 'exit', label: '就此离去', yaw: Math.PI,
    gate: 'canLeave', ending: 'passer'
  },
  {
    scene: '04', at: [5.35, 0.55], to: '05', label: '穿过暗门', yaw: -Math.PI / 2,
    gate: 'hiddenDoor', locked: '暗门还没转开。'
  },
  { scene: '05', at: [0, -5.9], to: '06', label: '走入灵堂', yaw: 0 },
  {
    scene: '06', at: [-5.6, -2.0], to: '07', label: '去后院枯井', yaw: 0,
    gate: 'lanternLit', locked: '灯还灭着，后院的门推不开。'
  },
  {
    scene: '07', at: [0, -4.4], to: '08', label: '随镜光入灵界', yaw: 0,
    gate: 'mirrorRisen', locked: '井镜还未升起。先凝视井口。'
  }
];

/** 四种结局。 */
export const ENDINGS = {
  zhaoxue: {
    title: '昭 雪',
    kicker: '结局 · 真相与安魂',
    body: '你把周伯的印章、改过的账目和一封没有寄出的信放在供桌上。天亮时，宅门自己开了。阿棠的残念在井口散成一片青光——旧案不再留白，她终于可以走了。',
    music: 'elegy'
  },
  fengyin: {
    title: '封 印',
    kicker: '结局 · 真相永埋',
    body: '你钉死了回魂镜。钉子落下的那一刻，镜中的阿棠没有回头。真相和你一起被封在旧宅里，成为下一个雨夜里，别人口中的故事。',
    music: 'elegy'
  },
  huihun: {
    title: '回 魂',
    kicker: '结局 · 留在镜中',
    body: '凝视太久，你已经分不清镜里镜外。清晨有人在书房发现一面新擦过的镜子，镜中的人正伸手，敲着这一侧。',
    music: 'elegy'
  },
  passer: {
    title: '过 客',
    kicker: '结局 · 旧案仍悬',
    body: '你推开门，走进雨里。身后的宅子安静得像从来没有人住过。档案馆的卷宗又多了一页空白。',
    music: 'elegy'
  }
};

/** 桌面端提示用的谜题清单（同时也是 HUD 左下角的进度）。 */
export const PUZZLE_ORDER = [
  { id: 'key', label: '拾起黄铜钥匙' },
  { id: 'log', label: '读烧焦的日志' },
  { id: 'bolt', label: '拉开门闩' },
  { id: 'clock', label: '座钟调到 9:07' },
  { id: 'uv', label: '紫外灯照出血字' },
  { id: 'safe', label: '保险箱拨到 9 → 7' },
  { id: 'telegraph', label: '电报机敲出密电' },
  { id: 'scroll', label: '双手展开族谱' },
  { id: 'seal', label: '印章验真' },
  { id: 'niche', label: '循声找出暗格' },
  { id: 'mirror', label: '凝视镜上血书' },
  { id: 'door', label: '拉开书房门' },
  { id: 'case', label: '翻开沈宅案卷' },
  { id: 'lock', label: '拾起阿棠银锁' },
  { id: 'hidden', label: '穿过右墙暗门' },
  { id: 'lantern', label: '点亮引魂灯' },
  { id: 'censer', label: '香炉画圈（彩蛋）' },
  { id: 'gaze', label: '凝视井镜 2.6 秒' },
  { id: 'choice', label: '做出抉择' }
];
