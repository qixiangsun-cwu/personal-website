/**
 * config.js —— 全局配置：空间尺寸、色彩、画作元数据、性能档位
 * 主题：SHINING NIKKI · 樱色之境
 */

export const ROOM = {
  width: 18,      // X: -9 .. 9
  depth: 12,      // Z: -6 .. 6
  height: 4.0,
  wallThickness: 0.2,
};

export const SPAWN = { x: 0, z: 4.95, yaw: 0 };

export const EYE = 1.62;

/* 樱花粉主色，取自公式服立绘：发色 #F2A2BC / 裙色 #F8D7DF / 底色 #FBEEF1 */
export const PALETTE = {
  paper: '#FFFBF9',
  paper2: '#FDEEF2',
  ink: '#3C2A31',
  inkSoft: '#6E5760',
  sakura: '#F2A2BC',
  sakuraDeep: '#D96C8C',
  sakuraLight: '#F9D2DD',
  rose: '#C9909B',        // 玫瑰金，替代黄铜
  roseLight: '#E8C3C8',
  wall: 0xfbeef1,
  wallShadow: 0xf5dde3,
  floor: 0xe4c9c7,
  ceiling: 0xfff7f8,
  glow: 0xffc4d5,
};

export const QUALITY = {
  high:   { label: '高', pixelRatio: 2.0, cove: true,  anisotropy: 8, contactShadow: true,  framebufferScale: 1.0 },
  medium: { label: '中', pixelRatio: 1.4, cove: true,  anisotropy: 4, contactShadow: true,  framebufferScale: 0.9 },
  low:    { label: '低', pixelRatio: 1.0, cove: false, anisotropy: 1, contactShadow: false, framebufferScale: 0.8 },
};

/**
 * 23 件展品。file 指向 assets/artworks/ 下的图片。
 * series / origin 是展签上的"来历"一行；desc 是描述语；note 是细读提示。
 */
export const ARTWORKS = [
  {
    id: 'A01',
    file: 'assets/artworks/A01.jpg',
    title: '樱色公式',
    en: 'Poetry Bloom',
    series: '公式服 · SIGNATURE',
    origin: '闪耀暖暖 · 官方公式服',
    desc: '粉色长发一直垂到裙摆，白衬衫配樱色背带裙，裙缘印着一行 "POETRY BLOOM"。这是她最日常、也最长久的一身——没有舞台，没有魔法，只有她站在光里，安静地看着你。',
    note: '裙摆上的英文字样，是这套公式服唯一的签名。',
  },
  {
    id: 'A02',
    file: 'assets/artworks/A02.jpg',
    title: '漂浮的午后',
    en: 'Floating Noon',
    series: '公式服 · 约稿',
    origin: '闪耀暖暖 · 公式服画师约稿',
    desc: '她跃起的时候，丝带先于身体飞起来。云被推得很远，碎裂的镜框悬在半空，像一扇刚刚被推开的窗。',
    note: '鞋带的颜色与裙摆同调，是画师藏起来的呼应。',
  },
  {
    id: 'A03',
    file: 'assets/artworks/A03.jpg',
    title: '神木之下',
    en: 'Under the Sacred Tree',
    series: '神木煌煌 · 万灵归墟',
    origin: '闪耀暖暖 · 新春版本「神木煌煌，万灵归墟」',
    desc: '满月低得像要落进花里，烟花在枝头开成第二重樱花。她披着白纱穿过花雨，一条红丝带被风拉直，像通往人间的引线。',
    note: '该版本的设计取自青铜神树的考据——花与火，本就是同一种生生不息。',
  },
  {
    id: 'A04',
    file: 'assets/artworks/A04.jpg',
    title: '睡莲池边的精灵',
    en: 'The Water Lily',
    series: '似水的追忆',
    origin: '闪耀暖暖 · 闪·涟套装「浮沉的画景」',
    desc: '苦寻灵感的画家走进一座睡莲池，水干净得像工业之城里的一个奇迹。他看见一位仿佛汇聚千年自然之美的精灵。等他回过神，池边只剩水声——和一幅后来闻名奇迹大陆的《睡莲》。',
    note: '官方设定里，这套衣裳有"入水"与"出水"两种形态。',
  },
  {
    id: 'A05',
    file: 'assets/artworks/A05.jpg',
    title: '四季的胸针',
    en: 'A Brooch of Seasons',
    series: '永恒 · ETERNITY',
    origin: '闪耀暖暖 · 官方稿件',
    desc: '玫瑰金的框里，春天把四季都别在了她胸前：风信子、郁金香、百合、鸢尾。她低头看花，像在辨认自己被分门别类的所有年份。',
    note: '外框是胸针的掐丝，画里的人才戴着它——这是画师留下的一个环。',
  },
  {
    id: 'A06',
    file: 'assets/artworks/A06.jpg',
    title: '春日的碧色',
    en: "Jade's Springdream",
    series: '春日 · 绿意',
    origin: '闪耀暖暖 · 官方稿件',
    desc: '墨绿绸缎堆在膝上，紫色小花从裙缝里长出来。宝石蝴蝶停在指尖，像一枚不肯飞走的春天。',
    note: '右下角的花体题字，就是这套衣裳的名字。',
  },
  {
    id: 'A07',
    file: 'assets/artworks/A07.jpg',
    title: '台阶上的告别',
    en: 'Golden Confetti',
    series: '舞台 · 侧影',
    origin: '闪耀暖暖 · 画师约稿',
    desc: '金箔落下来的时候，她没有回头。红裙在台阶上铺开，像一段还没说完的话。',
    note: '她攥着的手始终没有松开——那不是谢幕，是准备再上场。',
  },
  {
    id: 'A08',
    file: 'assets/artworks/A08.jpg',
    title: '荆棘与花',
    en: 'Thorns and Daisies',
    series: '心愿原野 · 精灵',
    origin: '无限暖暖 · 心愿原野（同人演绎）',
    desc: '蓝紫色的荆棘在身后张开，像一对不肯收拢的翅膀。她躺在草地上，小雏菊从发间一直开到裙摆。',
    note: '荆棘的尖端是软的——画师把所有刺都画成了花瓣的形状。',
  },
  {
    id: 'A09',
    file: 'assets/artworks/A09.jpg',
    title: '天空茶会',
    en: 'Tea Party in the Sky',
    series: '茶会 · 洛可可',
    origin: '闪耀暖暖 · 官方稿件',
    desc: '洋伞撑开的一瞬间，云被切成蕾丝的形状。粉色卷发垂到腰间，她笑着，像刚赢了一场没人记得的茶会。',
    note: '伞骨是金色的，画师只在下半截上了光。',
  },
  {
    id: 'A10',
    file: 'assets/artworks/A10.jpg',
    title: '星屑之伞',
    en: 'Umbrella of Stardust',
    series: '星空 · 夜想',
    origin: '闪耀暖暖 · 官方稿件',
    desc: '她把星星举过头顶，像举起一把会下光的伞。裙摆层层叠叠，每一层都藏着一个不同颜色的黄昏。',
    note: '脚边的亮光不是影子，是她踩碎的星。',
  },
  {
    id: 'A11',
    file: 'assets/artworks/A11.jpg',
    title: '蝶眠',
    en: 'Butterfly Requiem',
    series: '蝴蝶 · 夜蝶',
    origin: '闪耀暖暖 · 官方稿件',
    desc: '深蓝的夜里，蝴蝶停在婚纱上不肯走。她的白发浮在光里，像一段被水泡软的时间。',
    note: '最大的那只蝴蝶没有落在她身上——它在看她。',
  },
  {
    id: 'A12',
    file: 'assets/artworks/A12.jpg',
    title: '光轮之下',
    en: 'Beneath the Halo',
    series: '神殿 · 双生',
    origin: '闪耀暖暖 · 画师约稿',
    desc: '光从穹顶的圆窗落下来，把两个人的影子熔成一片。金箔、羽翼、花冠——所有盛大的东西，都在为一次相拥让路。',
    note: '光环是断开的，两半合起来才是完整的圆。',
  },
  {
    id: 'A13',
    file: 'assets/artworks/A13.jpg',
    title: '花与虹',
    en: 'Flowers and Rainbows',
    series: '双生 · 花海',
    origin: '闪耀暖暖 · 官方约稿',
    desc: '雨停之后，花田里出现两道影子。她们靠得很近，近到彩虹只够从她们之间穿过。',
    note: '原图更长，这里裁掉了最右一段空白——那是留给观众的位置。',
  },
  {
    id: 'A14',
    file: 'assets/artworks/A14.jpg',
    title: '她曾梦见自己',
    en: 'She Dreamt of Herself',
    series: '记忆 · 幻影',
    origin: '无限暖暖 · 花愿镇（同人演绎）',
    desc: '巨大的身影在花海上低下头，小小的她跪在光里。那是未来的自己，还是记忆之海里漂来的一段旧梦？',
    note: '巨像的眼睛是闭着的——她不敢惊动这个梦。',
  },
  {
    id: 'A15',
    file: 'assets/artworks/A15.jpg',
    title: '冰之回廊',
    en: 'Corridor of Ice',
    series: '冰晶 · 冬',
    origin: '闪耀暖暖 · 官方稿件',
    desc: '透明的冰蓝色漫过整幅画，像冬天把一整座宫殿冻在了水里。她的长发散开，与水草长成了同一种形状。',
    note: '画里没有一滴水，却能听见水声。',
  },
  {
    id: 'A16',
    file: 'assets/artworks/A16.jpg',
    title: '星与心的彼方',
    en: 'Beyond Stars and Hearts',
    series: '米山舞联名 · NIKKI MEETS ARTISTS',
    origin: '闪耀暖暖 × 米山舞 ·「星与心的彼方」官方联动',
    desc: '「我是被骨瓷包裹的蝴蝶，坚硬的外壳充满力量。我是满载极光与星辰的利刃，逐光而行、永不停歇。」两道光在深蓝里交错，谁也没有让开谁。',
    note: '联动的两套非凡服饰，名字都写在光里：彩泊石与虹之歌、光谱石与霓色梦。',
  },
  {
    id: 'A17',
    file: 'assets/artworks/A17.jpg',
    title: '蝶与刃',
    en: 'Butterfly and Blade',
    series: '米山舞联名 · 概念原画',
    origin: '闪耀暖暖 × 米山舞 · 概念原画',
    desc: '额抵着额，蓝得几乎透明。蝴蝶从她们的发间穿过，像一句还没说完的祝词。',
    note: '三张联动稿里最安静的一张——安静到能听见翅膀。',
  },
  {
    id: 'A18',
    file: 'assets/artworks/A18.jpg',
    title: '葬花的水面',
    en: 'Water Burial',
    series: '醉酒于青山 · 三联之一',
    origin: '闪耀暖暖 · 画师约稿',
    desc: '她躺在一片开满白花的水上，长发散成水草。青蓝色的光从水底浮上来，蝴蝶停在指尖，像来接她。',
    note: '左下的十字架不是墓碑，是画师给"安眠"下的一个注脚。',
  },
  {
    id: 'A19',
    file: 'assets/artworks/A19.jpg',
    title: '镜中的另一个她',
    en: 'The Other in the Mirror',
    series: '醉酒于青山 · 三联之二',
    origin: '闪耀暖暖 · 画师约稿',
    desc: '深蓝的墓园里立着一面圆镜，镜中是红发的她。白裙的暖暖伸出手，指尖碰到的却是自己的倒影。',
    note: '镜框的雕花是荆棘——这一次，刺朝外。',
  },
  {
    id: 'A20',
    file: 'assets/artworks/A20.jpg',
    title: '夜巡',
    en: 'Night Procession',
    series: '醉酒于青山 · 三联之三',
    origin: '闪耀暖暖 · 画师约稿',
    desc: '蓝色的夜压得很低，十字架一个接一个排进雾里。她提着灯走过，裙摆拖出一整条星河。',
    note: '三联并排看，她的方向是从左到右——从安眠，到醒来。',
  },
  {
    id: 'A21',
    file: 'assets/artworks/A21.jpg',
    title: '烬中花',
    en: 'Blossom in Embers',
    series: '国风 · 烬',
    origin: '闪耀暖暖 · 云端帝国 · 画师约稿',
    desc: '火光把宫殿烧成剪影，云纹翻涌如浪。她背对废墟坐着，红裙铺了一地，像最后一朵不肯熄的花。',
    note: '画面右侧的城楼没有被烧到——那是她记忆里的样子。',
  },
  {
    id: 'A22',
    file: 'assets/artworks/A22.jpg',
    title: '海上圆镜',
    en: 'The Mirror at Sea',
    series: '国风 · 归墟',
    origin: '闪耀暖暖 · 云端帝国 · 画师约稿',
    desc: '圆镜悬在海上，镜中是戴满金饰的女神。她吹一支长笛，浪就停在半空；镜前站着一个白衣小人，像所有传说开始前的样子。',
    note: '白衣人的影子，没有落在水面上。',
  },
  {
    id: 'A23',
    file: 'assets/artworks/A23.jpg',
    title: '深海的两封信',
    en: 'Letters from the Deep',
    series: '深海 · 双生',
    origin: '闪耀暖暖 · 官方稿件',
    desc: '蓝到发紫的海底，一个在泡泡里沉睡，一个提着灯走远。同一片水里，两种告别。',
    note: '提灯里烧的，是一只凤凰。',
  },
];

/** 墙面分组：画作按顺序居中均匀排布 */
export const WALLS = [
  { id: 'north', artworks: ['A01', 'A03', 'A04', 'A05', 'A06', 'A07'] },
  {
    id: 'west',
    artworks: ['A02', 'A08', 'A09', 'A10'],
    // 南段留给三尊角色立像，画作收到北段；slots 为世界 z 坐标
    slots: [1.75, -0.32, -2.37, -4.30],
  },
  {
    id: 'east',
    artworks: ['A11', 'A12', 'A15', 'A16'],
    // 东墙南段 z≈2.4–5.9 让给环幕影院，画作统一收进北段。
    // range 为沿墙距离 t（世界 z = -ROOM.depth/2 + t = -6 + t），
    // 上界 8.05 对应 z≈2.05，与银幕边框（z≈2.43）留出约 0.38m 间隙。
    range: [1.1, 8.05],
  },
  {
    id: 'south',
    artworks: ['A13', 'A14', 'A17', 'A23'],
    // 南墙中间是入口与标题墙，画只占左右两段；slots 为世界 x 坐标（视觉从左到右）
    slots: [6.30, 4.20, -4.20, -6.30],
  },
];

/**
 * 序厅画架（三联 + 双联），pos 为落地三脚画架的落点。
 * 画架局部 +Z 是画面正面，这里统一让正面朝向展厅中心：
 *   normal = (sin rotY, 0, cos rotY) = 单位向量(中心 - 落点)
 *   => rotY = atan2(中心x - x, 中心z - z)
 * 五个画架因此形成向心围合，站在厅心一侧看到的是画面而不是木架背面。
 */
export const GALLERY_CENTER = [0, 0];
export const EASELS = [
  { id: 'A18', pos: [-5.05, 3.15] },
  { id: 'A19', pos: [-3.75, 3.55] },
  { id: 'A20', pos: [-2.45, 3.90] },
  { id: 'A21', pos: [3.55, 3.35] },
  { id: 'A22', pos: [4.85, 3.70] },
].map(e => ({
  ...e,
  rotY: Math.atan2(GALLERY_CENTER[0] - e.pos[0], GALLERY_CENTER[1] - e.pos[1]),
}));

export const SCULPTURE = {
  id: 'S1',
  title: '心愿',
  en: 'Wish',
  author: '叠纸 · 奇迹大陆',
  year: '2026',
  medium: '粉色水晶（GLB 模型）',
  size: '40 × 40 × 100 cm',
  pos: [-6.90, 0, 0.68],   // 立在 A02 与 A08 之间的空档前方，不挡画
  desc: '一只被樱花色浸透的器皿，安静地立在动线转角。它原本盛过什么，已经没有人记得，只剩这层半透明的粉——像一句被轻轻许下、还没兑现的愿望。',
};

export const PREFACE = {
  title: '樱色之境',
  en: 'SHINING NIKKI',
  date: '2026.11.24 — 2027.03.01',
  lines: [
    '粉色是暖暖的颜色，也是樱花开在光里的颜色。',
    '二十三幅画稿，来自奇迹大陆的两端——',
    '一端是方舟上封存的记忆，一端是心愿原野上还没写完的旅程。',
    '我们把这些画挂起来，不为了让谁打分，',
    '只是想让那个总在赶路的女孩，',
    '有一间可以停下来、被好好看一看的房间。',
  ],
  footer: '策展 · 画中之境　|　主题来源：闪耀暖暖 / 无限暖暖　|　免费入场',
};

export const GALLERY = {
  title: '樱色之境',
  en: 'SHINING NIKKI',
  sub: 'A FAN ART EXHIBITION',
  date: '2026.11.24 — 2027.03.01',
};

export const BENCHES = [
  { pos: [0, 0, -0.75], len: 2.8 },
  { pos: [5.6, 0, 1.9], len: 2.0, rotY: Math.PI / 2 },
];

export const PLANTS = [
  { pos: [-8.45, 0, -5.15], scale: 1.0 },
  { pos: [8.45, 0, -5.15], scale: 0.85 },
];

/** 背景音乐（与 assets/bgm/ 对应） */
export const TRACKS = [
  { id: 'm01', title: '星之殇（钢琴版）', artist: 'Carmen卡萌酱 / 原曲 闪耀暖暖', file: 'assets/bgm/m01.mp3', lrc: 'assets/bgm/m01.lrc', album: '闪耀暖暖 · 同人钢琴' },
  { id: 'm02', title: '苍白的春天', artist: '白小晴 / 闪耀暖暖 第四章 BGM', file: 'assets/bgm/m02.mp3', lrc: 'assets/bgm/m02.lrc', album: '闪耀暖暖 · 原声' },
  { id: 'm03', title: '献予荆棘之心', artist: '闪耀暖暖', file: 'assets/bgm/m03.mp3', lrc: 'assets/bgm/m03.lrc', album: '闪耀暖暖 · 原声' },
  { id: 'm04', title: '她之舞', artist: '闪耀暖暖 / 3A / VISION SOUND', file: 'assets/bgm/m04.mp3', lrc: 'assets/bgm/m04.lrc', album: '闪耀暖暖 · 原声' },
  { id: 'm05', title: '彼方之舞', artist: '闪耀暖暖 / HLxQ.v.M / 留声音乐', file: 'assets/bgm/m05.mp3', lrc: 'assets/bgm/m05.lrc', album: '闪耀暖暖 · 原声' },
  { id: 'm06', title: '与我重逢之庭', artist: '闪耀暖暖 / 陈达飞', file: 'assets/bgm/m06.mp3', lrc: 'assets/bgm/m06.lrc', album: '闪耀暖暖 · 原声' },
];


/* ================= 樱花雪 · 墙面装饰 ================= */
/** wall: north / south / west / east；s = 直径（米），r = 旋转（弧度） */
export const SNOW = [
  // 北墙
  { wall: 'north', x: -8.30, y: 3.10, s: 0.40, r: 0.40 },
  { wall: 'north', x: -6.50, y: 3.34, s: 0.28, r: -0.30 },
  { wall: 'north', x: -4.60, y: 3.02, s: 0.50, r: 0.90 },
  { wall: 'north', x: -2.20, y: 3.30, s: 0.32, r: 0.10 },
  { wall: 'north', x: 0.60, y: 3.06, s: 0.44, r: -0.60 },
  { wall: 'north', x: 3.00, y: 3.36, s: 0.26, r: 0.70 },
  { wall: 'north', x: 5.40, y: 3.04, s: 0.48, r: 0.20 },
  { wall: 'north', x: 8.20, y: 3.28, s: 0.30, r: -0.40 },
  // 南墙
  { wall: 'south', x: -7.60, y: 3.18, s: 0.36, r: 0.50 },
  { wall: 'south', x: -5.20, y: 3.34, s: 0.26, r: -0.20 },
  { wall: 'south', x: 5.00, y: 3.22, s: 0.34, r: 0.80 },
  { wall: 'south', x: 7.40, y: 3.02, s: 0.46, r: -0.50 },
  // 西墙
  { wall: 'west', z: 3.40, y: 3.12, s: 0.42, r: 0.30 },
  { wall: 'west', z: 4.60, y: 3.36, s: 0.28, r: -0.70 },
  { wall: 'west', z: 5.50, y: 3.04, s: 0.38, r: 0.50 },
  { wall: 'west', z: -3.20, y: 3.20, s: 0.34, r: -0.30 },
  // 东墙
  { wall: 'east', z: -3.00, y: 3.14, s: 0.40, r: 0.60 },
  { wall: 'east', z: -4.30, y: 3.36, s: 0.26, r: -0.40 },
  { wall: 'east', z: -5.40, y: 3.02, s: 0.44, r: 0.20 },
  { wall: 'east', z: 2.60, y: 3.30, s: 0.30, r: -0.60 },
];

/* ================= 环幕影院 ================= */
/** 东墙南段：3.6m 空墙正好铺一块 2.39:1 的宽银幕 */
export const SCREEN = {
  width: 3.30,
  ratio: 2048 / 858,
  y: 1.86,
  z: 4.16,
  x: 8.92,
  videos: [
    { src: 'movie/073775fe577e54b6.mp4', label: 'FILM 01' },
    { src: 'movie/95e43e1fb8ade431.mp4', label: 'FILM 02' },
  ],
};

/* ================= 吊灯 ================= */
export const CHANDELIER = {
  pos: [0, 0, -1.2],
  bodyY: 3.02,      // 灯体中心高度
  radius: 0.80,
  intensity: 11,
  color: 0xffd9e4,
};

/* ================= 角色立像 ================= */
/**
 * 三尊立像 + 樱粉圆台，分散在展厅三处空位（整体缩至约 75%）。
 * 原先三尊并排挤在西墙南段 2.3 m 内，间距仅 1.15 m，近看挤成一团；
 * 现在分别放在西南角（原立像区留一尊）、东南角（银幕与南墙之间）、
 * 东北角（东/北墙前的岛位），都是不挡画、不挡主动线的空处。
 * 每尊的正面、底座铭牌与顶部射灯统一朝向展厅中心 GALLERY_CENTER。
 *
 * 三角面预算（课程硬门槛 10：移动头显 ≤ 10 万面）
 *   - 原始 character/*.glb：每尊约 150 万面，三尊合计 450 万面 → 直接压垮渲染线程
 *   - assets/characters/hd/  ：第一次顶点聚类（grid 128），每尊 22–31 万面，合计 81 万面 → 仍超 8 倍
 *   - assets/characters/low/ ：第二次聚类（grid 44 / uvGrid 12），三尊 24,822 + 17,455 + 22,518
 *                              = 64,795 面；加上展厅其余 16,840 面 = 81,635 面，留 18% 余量
 *
 * 运行时 LOD：桌面加载 hd/（视觉干净），进入 VR 自动切 low/（面数达标）。
 * 为什么不一刀切用低模：2.5 万面这个量级，顶点聚类的孔洞肉眼可见；30 万面看不出。
 * 而移动头显只允许 10 万面 —— 所以两套资源、按模式切换，才是"既好看又达标"的解。
 * HUD 的三角面读数是当前真实渲染值（桌面 ~82 万 / VR ~7 万），不写两套假数字。
 */
export const CHARACTERS = {
  pedestal: { r: 0.33, h: 0.39, color: 0xf0c3ce },
  items: [
    { file: 'assets/characters/hd/C1.glb', lowFile: 'assets/characters/low/C1.glb', pos: [-7.70, 0, 4.35], height: 1.34 },
    { file: 'assets/characters/hd/C2.glb', lowFile: 'assets/characters/low/C2.glb', pos: [7.85, 0, 5.00], height: 1.35 },
    { file: 'assets/characters/hd/C3.glb', lowFile: 'assets/characters/low/C3.glb', pos: [6.60, 0, -4.60], height: 1.32 },
  ].map(f => ({
    ...f,
    rotY: Math.atan2(GALLERY_CENTER[0] - f.pos[0], GALLERY_CENTER[1] - f.pos[2]),
  })),
};
