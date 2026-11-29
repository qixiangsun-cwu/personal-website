/**
 * data.js —— 展区与展品元数据
 * 所有展品均来自开源 GLTF/GLB 模型资产（three.js 官方示例模型库），
 * 运行时按包围盒自动归一化尺寸，保证不同来源的模型在展厅中比例协调。
 */

export const ZONES = {
  center: { id: 'center', name: '中央主展台', sub: 'PBR 材质 · 织物', color: 0xffc46b, pos: [0, 0, 0] },
  A: { id: 'A', name: 'A 区 · 材质与光照', sub: 'PBR / 体积透射', color: 0xffb066, pos: [-12, 0, -12] },
  B: { id: 'B', name: 'B 区 · 角色动画', sub: '骨骼蒙皮 · 动画混合', color: 0x8affc1, pos: [12, 0, -12] },
  C: { id: 'C', name: 'C 区 · 形变动画', sub: '形变目标 · 顶点插值', color: 0xff8fd6, pos: [-12, 0, 12] },
  D: { id: 'D', name: 'D 区 · 场景动画', sub: '整体场景 · 时间轴', color: 0x9aa8ff, pos: [12, 0, 12] }
};

export const EXHIBITS = [
  {
    id: 'chair',
    zone: 'center',
    name: 'SheenChair 织物座椅',
    file: 'SheenChair.glb',
    size: 2.4,          // 归一化后的最大边长（米）
    pedestal: 1.0,      // 展台高度
    radius: 1.9,        // 展台半径
    faceCenter: true,
    desc: '采用 glTF 扩展 KHR_materials_sheen 制作的织物材质模型，模拟绒布在掠射角下出现的柔和光泽。' +
          '在展厅中用于观察 PBR 材质随环境光、聚光灯角度变化产生的反射与高光，是材质部分的核心展品。',
    tags: ['PBR', 'Sheen 织物', '单网格', '可 360° 旋转']
  },
  {
    id: 'dragon',
    zone: 'A',
    name: 'Dragon 透射材质龙',
    file: 'DragonAttenuation.glb',
    size: 4.2,
    pedestal: 1.1,
    radius: 2.4,
    faceCenter: true,
    desc: '带有体积透射（transmission）与衰减效果的龙形雕塑，光线穿过模型内部时按距离衰减，' +
          '呈现出类似玉石、琥珀的通透质感。用来演示透射材质对渲染管线（透射渲染通道）的要求。',
    tags: ['透射 transmission', '体积衰减', '高面数', '需要环境贴图']
  },
  {
    id: 'robot',
    zone: 'B',
    name: 'RobotExpressive 表情机器人',
    file: 'RobotExpressive.glb',
    size: 3.0,
    ignore: /^Hand/,   // 该资产内含用于手部追踪演示的独立手掌网格，尺寸异常，展示时隐藏
    pedestal: 1.0,
    radius: 1.8,
    faceCenter: true,
    desc: '带骨骼蒙皮与多段动画片段的角色模型，内置待机、行走、奔跑、跳跃、舞蹈、挥手、生气、感谢等 14 段动作。' +
          '展厅中可通过信息卡按钮实时切换动画片段，并演示 AnimationMixer 的交叉淡入淡出过渡。',
    tags: ['骨骼蒙皮', '14 段动画', '动画混合', '可切换动作']
  },
  {
    id: 'horse',
    zone: 'C',
    name: 'Horse 形变动画马',
    file: 'Horse.glb',
    size: 3.0,
    pedestal: 0.95,
    radius: 1.45,
    precise: true,     // 该资产的几何包围盒远大于实际形体，按顶点精确计算
    faceCenter: true,
    desc: '使用形变目标（morph target）逐帧烘焙顶点位移的马匹奔跑动画，没有骨骼，' +
          '靠顶点插值完成动作，是早期实时动画的经典做法，可与骨骼动画形成对比。',
    tags: ['Morph 形变', '顶点动画', '循环播放']
  },
  {
    id: 'tokyo',
    zone: 'D',
    name: 'LittlestTokyo 微缩城市',
    file: 'LittlestTokyo.glb',
    size: 6.2,
    pedestal: 0.9,
    radius: 3.6,
    faceCenter: true,
    desc: '包含建筑、车辆、人物与整体时间轴动画的微缩城市场景，模型内部自带多组动画轨道，' +
          '一次加载即可播放完整场景动画，是展厅中体量最大的展品，用于演示大资产加载与 LOD 取舍。',
    tags: ['场景资产', '多轨道动画', '大文件 4MB', '整体播放']
  }
];

export const ZONE_EXHIBITS = {
  center: ['chair'],
  A: ['dragon'],
  B: ['robot'],
  C: ['horse'],
  D: ['tokyo']
};

/** 六个展区的相机预设机位 [位置, 观察点] */
export const CAM_PRESETS = {
  center: [[0, 3.4, 11], [0, 1.8, 0]],
  A: [[-4.2, 3.6, -4.2], [-12, 2.0, -12]],
  B: [[4.2, 3.6, -4.2], [12, 2.0, -12]],
  C: [[-5.6, 3.2, 5.2], [-12, 1.7, 12]],
  D: [[4.2, 3.6, 4.2], [12, 2.2, 12]]
};
