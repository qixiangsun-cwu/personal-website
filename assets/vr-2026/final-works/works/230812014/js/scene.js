import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { 房间配置, 资产配置, 色彩 } from "./config.js?v=wall-records";
import {
  创建木纹纹理,
  创建金属纹理,
  创建黑胶纹理,
  创建彩色唱片纹理,
  创建唱片封套纹理,
  创建网孔纹理,
  创建收音机刻度纹理,
  创建磁带标签纹理,
  创建唱片机内衬纹理,
  创建文字精灵,
  创建霓虹纹理,
  创建窗光纹理
} from "./textures.js?v=vocaltide";

const 标准材质 = (颜色, 粗糙度 = .65, 金属度 = .05, 贴图 = null) => new THREE.MeshStandardMaterial({
  color: 颜色,
  roughness: 粗糙度,
  metalness: 金属度,
  map: 贴图
});

const 展陈纹理加载器 = new THREE.TextureLoader();
const 载入展陈纹理 = (文件名) => {
  const 纹理 = 展陈纹理加载器.load(new URL(`../assets/wall-art/${文件名}`, import.meta.url).href);
  纹理.colorSpace = THREE.SRGBColorSpace;
  纹理.anisotropy = 4;
  return 纹理;
};

function 载入房间纹理(文件名, 横向 = 1, 纵向 = 1) {
  const 纹理 = 展陈纹理加载器.load(new URL(`../assets/room/${文件名}`, import.meta.url).href);
  纹理.colorSpace = THREE.SRGBColorSpace;
  纹理.anisotropy = 8;
  纹理.wrapS = THREE.MirroredRepeatWrapping;
  纹理.wrapT = THREE.MirroredRepeatWrapping;
  纹理.repeat.set(横向, 纵向);
  return 纹理;
}

const 加网格 = (父级, 几何, 材质, 位置 = [0, 0, 0], 旋转 = [0, 0, 0]) => {
  const 网格 = new THREE.Mesh(几何, 材质);
  网格.position.set(...位置);
  网格.rotation.set(...旋转);
  网格.castShadow = true;
  网格.receiveShadow = true;
  父级.add(网格);
  return 网格;
};

const 圆柱 = (父级, 半径, 高, 材质, 位置, 旋转 = [0, 0, 0], 分段 = 32) => 加网格(
  父级,
  new THREE.CylinderGeometry(半径, 半径, 高, 分段),
  材质,
  位置,
  旋转
);

const 盒子 = (父级, 尺寸, 材质, 位置, 旋转 = [0, 0, 0]) => 加网格(
  父级,
  new THREE.BoxGeometry(...尺寸),
  材质,
  位置,
  旋转
);

const 圆角盒 = (父级, 尺寸, 材质, 位置, 半径 = .04, 旋转 = [0, 0, 0]) => 加网格(
  父级,
  new RoundedBoxGeometry(尺寸[0], 尺寸[1], 尺寸[2], 4, 半径),
  材质,
  位置,
  旋转
);

function 创建媒体按键(组, 材料, x, y, z, 方向, 旋转 = 0) {
  const 底座 = new THREE.Group();
  底座.position.set(x, y, z);
  底座.rotation.y = 旋转;
  组.add(底座);
  const 键帽 = 圆角盒(底座, [.126, .076, .028], 材料.炭黑, [0, 0, 0], .012);
  const 图形 = new THREE.Shape();
  图形.moveTo(-方向 * .015, -.019);
  图形.lineTo(方向 * .020, 0);
  图形.lineTo(-方向 * .015, .019);
  图形.closePath();
  const 图标 = 加网格(底座, new THREE.ShapeGeometry(图形), new THREE.MeshBasicMaterial({ color: 0xf8c984, side: THREE.DoubleSide }), [0, 0, .015]);
  图标.castShadow = false;
  图标.receiveShadow = false;
  for (const 对象 of [键帽, 图标]) 对象.userData.媒体动作 = 方向;
}

const 创建基础组 = (配置, 标签高度 = .7) => {
  const 组 = new THREE.Group();
  组.name = 配置.标识;
  组.position.set(...配置.位置);
  组.userData.是否设备标记 = 配置.可交互 || 配置.可拾取;
  组.userData.是否可拾取 = 配置.可拾取;
  组.userData.标识 = 配置.标识;
  组.userData.名称 = 配置.名称;
  组.userData.描述 = 配置.描述;
  组.userData.配置引用 = 配置;
  组.userData.初始位置 = 组.position.clone();
  组.userData.已放置 = false;
  const 标签 = 创建文字精灵(配置.名称);
  标签.position.set(0, 标签高度, 0);
  标签.material.opacity = 0;
  标签.visible = false;
  组.userData.标签精灵 = 标签;
  组.add(标签);
  return 组;
};

function 创建工作台(配置, 材料) {
  const 组 = 创建基础组(配置, .38);
  盒子(组, [3.15, .18, 1.02], 材料.木, [0, 0, 0]);
  盒子(组, [3.0, .12, .88], 材料.木深, [0, -.15, 0]);
  [-1.35, 1.35].forEach((x) => [-.36, .36].forEach((z) => 盒子(组, [.14, 1.72, .14], 材料.木深, [x, -.93, z])));
  盒子(组, [2.8, .08, .15], 材料.黄铜, [0, -.68, -.39]);
  return 组;
}

function 创建唱片机(配置, 材料) {
  const 组 = 创建基础组(配置, .86);

  // 参考手提箱式唱片机：彩色皮革箱体、打开的箱盖、金属包角与内置扬声器。
  圆角盒(组, [.98, .2, .68], 材料.湖蓝皮革, [0, .07, 0], .055);
  圆角盒(组, [.92, .58, .075], 材料.湖蓝皮革, [0, .49, -.31], .045, [-.07, 0, 0]);
  圆角盒(组, [.82, .47, .022], 材料.奶油内衬, [0, .49, -.264], .025, [-.07, 0, 0]);
  加网格(
    组,
    new THREE.PlaneGeometry(.76, .4),
    new THREE.MeshStandardMaterial({ map: 创建唱片机内衬纹理(), roughness: .78 }),
    [0, .49, -.248],
    [-.07, 0, 0]
  );
  盒子(组, [.88, .035, .52], 材料.炭黑, [0, .185, -.015]);

  // 前置双扬声器、搭扣、提手和金属包角。
  [-.31, .31].forEach((x) => 圆角盒(组, [.24, .09, .025], 材料.网孔, [x, .075, .351], .015));
  [-.42, .42].forEach((x) => {
    盒子(组, [.095, .055, .035], 材料.银, [x, .145, .34]);
    盒子(组, [.08, .08, .05], 材料.银, [x, .02, .31]);
  });
  盒子(组, [.1, .1, .04], 材料.银, [0, .08, .355]);
  创建媒体按键(组, 材料, -.116, .137, .369, -1);
  创建媒体按键(组, 材料, .116, .137, .369, 1);
  圆柱(组, .012, .24, 材料.银, [-.13, -.035, .39], [0, 0, -Math.PI / 2], 12);
  圆柱(组, .012, .24, 材料.银, [.13, -.035, .39], [0, 0, -Math.PI / 2], 12);
  圆柱(组, .025, .27, 材料.奶油内衬, [0, -.08, .39], [0, 0, Math.PI / 2], 16);

  const 转盘 = 圆柱(组, .29, .045, 材料.黑胶, [-.13, .225, -.015]);
  转盘.name = "唱片机转盘";
  圆柱(组, .305, .016, 材料.银, [-.13, .198, -.015]);
  const 中轴 = 圆柱(组, .016, .095, 材料.银, [-.13, .255, -.015]);
  中轴.castShadow = false;
  圆柱(组, .045, .07, 材料.银, [.31, .235, -.18]);
  const 唱臂曲线 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(.31, .27, -.18),
    new THREE.Vector3(.29, .31, -.02),
    new THREE.Vector3(.18, .3, .11),
    new THREE.Vector3(.1, .27, .13)
  ]);
  const 唱臂 = 加网格(组, new THREE.TubeGeometry(唱臂曲线, 18, .012, 8, false), 材料.银);
  圆角盒(组, [.09, .055, .045], 材料.酒红, [.075, .25, .14], .012, [0, .35, 0]);
  唱臂.name = "唱臂";
  [.29, .37].forEach((x, i) => 圆柱(组, .035 - i * .006, .035, i ? 材料.酒红 : 材料.炭黑, [x, .225, .17]));
  组.userData.转盘网格 = 转盘;
  组.userData.介质停靠点 = new THREE.Vector3(-.13, .242, -.015);
  return 组;
}

function 创建黑胶(配置, 材料) {
  const 组 = 创建基础组(配置, .38);
  const 彩胶材质 = new THREE.MeshPhysicalMaterial({
    map: 载入展陈纹理("vinyl-04.jpg"),
    roughness: .24,
    metalness: .28,
    clearcoat: .7,
    clearcoatRoughness: .16,
    transparent: true,
    opacity: .96
  });
  const 盘 = 圆柱(组, .27, .025, 彩胶材质, [0, .02, 0], [0, 0, 0], 64);
  盘.name = "黑胶盘面";
  圆柱(组, .01, .031, 材料.炭黑, [0, .035, 0], [0, 0, 0], 18);
  return 组;
}

function 创建录音机(配置, 材料) {
  const 组 = 创建基础组(配置, .93);
  // 参考银灰便携收录机：调频刻度、磁带窗、扬声器、机械按键和提手。
  圆角盒(组, [.96, .6, .38], 材料.暖银, [0, .3, 0], .045);
  圆角盒(组, [.91, .14, .035], 材料.炭黑, [0, .515, .205], .018);
  圆角盒(组, [.7, .085, .016], 材料.收音机刻度, [-.07, .52, .225], .008);

  // 提手由三段金属杆组成。
  圆柱(组, .014, .46, 材料.银, [-.39, .77, -.03], [0, 0, 0], 12);
  圆柱(组, .014, .46, 材料.银, [.39, .77, -.03], [0, 0, 0], 12);
  圆柱(组, .025, .78, 材料.炭黑, [0, .98, -.03], [0, 0, Math.PI / 2], 14);

  // 磁带仓带有半透明观察窗与双卷轴。
  圆角盒(组, [.47, .29, .035], 材料.炭黑, [-.19, .27, .205], .018);
  圆角盒(组, [.4, .21, .018], 材料.烟灰玻璃, [-.19, .28, .23], .012);
  const 卷轴 = [-.3, -.08].map((x) => {
    const 轴 = 圆柱(组, .055, .025, 材料.米白, [x, .3, .248], [Math.PI / 2, 0, 0], 24);
    for (let i = 0; i < 6; i += 1) 盒子(轴, [.01, .075, .012], 材料.炭黑, [0, 0, 0], [0, 0, i * Math.PI / 3]);
    return 轴;
  });
  圆角盒(组, [.12, .07, .018], 材料.橙色指示, [-.19, .23, .249], .01);

  // 大尺寸扬声器与音量旋钮。
  圆柱(组, .18, .038, 材料.银, [.26, .285, .215], [Math.PI / 2, 0, 0], 48);
  圆柱(组, .155, .045, 材料.网孔, [.26, .285, .238], [Math.PI / 2, 0, 0], 48);
  圆柱(组, .045, .05, 材料.炭黑, [.42, .515, .22], [Math.PI / 2, 0, 0], 28);
  for (let i = 0; i < 6; i += 1) 圆角盒(组, [.09, .04, .07], i === 0 ? 材料.酒红 : 材料.炭黑, [-.31 + i * .12, .62, -.05], .01);
  圆角盒(组, [.1, .06, .02], 材料.橙色指示, [-.42, .44, .225], .008);
  组.userData.卷轴网格数组 = 卷轴;
  return 组;
}

function 创建磁带(配置, 材料) {
  const 组 = 创建基础组(配置, .42);
  const 外壳材质 = new THREE.MeshPhysicalMaterial({
    color: 0x43b9d0,
    transparent: true,
    opacity: .48,
    transmission: .18,
    roughness: .18,
    metalness: .03,
    clearcoat: .75,
    clearcoatRoughness: .12,
    side: THREE.DoubleSide
  });
  圆角盒(组, [.39, .245, .062], 外壳材质, [0, .14, 0], .018);
  盒子(组, [.34, .19, .008], 材料.磁带标签, [0, .145, .037]);
  盒子(组, [.25, .065, .018], 材料.炭黑, [0, .13, .043]);
  [-.085, .085].forEach((x) => {
    圆柱(组, .057, .072, 材料.炭黑, [x, .155, .005], [Math.PI / 2, 0, 0], 32);
    const 齿轮 = 圆柱(组, .027, .078, 材料.米白, [x, .155, .014], [Math.PI / 2, 0, 0], 12);
    for (let i = 0; i < 6; i += 1) 盒子(齿轮, [.008, .048, .008], 材料.炭黑, [0, 0, 0], [0, 0, i * Math.PI / 3]);
  });
  [[-.16, .225], [.16, .225], [-.16, .055], [.16, .055]].forEach(([x, y]) => 圆柱(组, .009, .07, 材料.银, [x, y, .01], [Math.PI / 2, 0, 0], 12));
  // 底部压带区与导带轮，增强透明磁带的机械结构。
  圆角盒(组, [.21, .045, .018], 材料.暖银, [0, .045, .038], .008);
  [-.12, .12].forEach((x) => 圆柱(组, .012, .076, 材料.炭黑, [x, .05, .016], [Math.PI / 2, 0, 0], 12));
  return 组;
}

function 创建台灯(配置, 材料) {
  const 组 = 创建基础组(配置, .92);
  圆柱(组, .2, .055, 材料.黄铜, [0, .03, 0]);
  圆柱(组, .035, .48, 材料.黄铜, [0, .29, 0]);
  const 灯罩材质 = new THREE.MeshStandardMaterial({ color: 色彩.米白, roughness: .72, emissive: 0x3d1709, emissiveIntensity: .82, side: THREE.DoubleSide });
  const 灯罩 = 加网格(组, new THREE.ConeGeometry(.25, .3, 32, 1, true), 灯罩材质, [0, .62, 0]);
  组.userData.灯罩网格 = 灯罩;
  return 组;
}

function 创建投影仪(配置, 材料) {
  const 组 = 创建基础组(配置, 1.03);
  // 镜头原本沿局部 +X 方向，整体旋转后准确朝向左墙幕布。
  组.rotation.y = Math.PI;
  const 备用机身 = new THREE.Group();
  组.add(备用机身);
  圆角盒(备用机身, [.72, .46, .62], 材料.暖银, [0, .18, 0], .045);
  const 镜头组 = new THREE.Group();
  镜头组.position.set(.43, .26, 0);
  镜头组.rotation.z = Math.PI / 2;
  备用机身.add(镜头组);
  圆柱(镜头组, .13, .36, 材料.炭黑, [0, 0, 0]);
  圆柱(镜头组, .085, .37, new THREE.MeshStandardMaterial({ color: 0xffc878, emissive: 0xff7c32, emissiveIntensity: .4 }), [0, 0, 0]);
  [-.22, .22].forEach((x) => {
    const 盘 = 圆柱(备用机身, .24, .04, 材料.银, [x, .68, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 3; i += 1) 盒子(盘, [.018, .34, .024], 材料.炭黑, [0, 0, 0], [0, 0, i * Math.PI / 3]);
  });
  圆角盒(组, [.75, .075, .68], 材料.木深, [0, -.069, 0], .022);
  创建媒体按键(组, 材料, .12, -.069, -.35, -1, Math.PI);
  创建媒体按键(组, 材料, -.12, -.069, -.35, 1, Math.PI);
  圆角盒(组, [.48, .05, .59], 材料.木深, [-.5, -.10, 0], .025);
  组.userData.介质停靠点 = new THREE.Vector3(-.51, -.11, 0);
  盒子(组, [.08, 1.25, .08], 材料.炭黑, [0, -.58, 0]);
  圆柱(组, .42, .07, 材料.炭黑, [0, -1.2, 0]);
  组.userData.镜头位置 = new THREE.Vector3(.617, .26, 0);
  if (配置.模型文件) {
    import("three/addons/loaders/GLTFLoader.js").then(({ GLTFLoader }) => {
      return new GLTFLoader().loadAsync(new URL(配置.模型文件, import.meta.url).href);
    }).then(({ scene: 模型 }) => {
      模型.rotation.y = 配置.模型朝向 ?? Math.PI / 2;
      const 边界 = new THREE.Box3().setFromObject(模型);
      const 尺寸 = 边界.getSize(new THREE.Vector3());
      const 比例 = Math.min(.78 / 尺寸.x, .9 / 尺寸.y, .66 / 尺寸.z);
      if (!Number.isFinite(比例) || 比例 <= 0) return;
      const 中心 = 边界.getCenter(new THREE.Vector3());
      模型.scale.multiplyScalar(比例);
      模型.position.add(new THREE.Vector3(-中心.x * 比例, -.032 - 边界.min.y * 比例, -中心.z * 比例));
      模型.traverse((物件) => {
        if (物件.isMesh) { 物件.castShadow = true; 物件.receiveShadow = true; }
      });
      组.add(模型);
      备用机身.visible = false;
      组.userData.镜头位置.set(...(配置.模型镜头 ?? [.37, .26, 0]));
      组.userData.对准光束?.();
    }).catch((错误) => console.warn("投影仪模型未能载入，保留当前机身", 错误));
  }
  return 组;
}

function 创建音箱(配置, 材料) {
  const 组 = 创建基础组(配置, 1.12);
  盒子(组, [.74, 1.35, .58], 材料.木, [0, .58, 0]);
  盒子(组, [.63, 1.2, .025], 材料.织物, [0, .58, .304]);
  [0.28, .82].forEach((y, i) => {
    圆柱(组, i ? .2 : .145, .04, 材料.炭黑, [0, y, .33], [Math.PI / 2, 0, 0]);
    圆柱(组, i ? .07 : .05, .045, 材料.黄铜, [0, y, .355], [Math.PI / 2, 0, 0]);
  });
  return 组;
}

function 创建角落音箱(配置, 材料) {
  const 组 = 创建音箱(配置, 材料);
  组.scale.setScalar(.58);
  组.rotation.y = .48;
  return 组;
}

function 创建复古扶手椅(配置, 材料) {
  const 组 = 创建基础组(配置, 1.42);
  组.rotation.y = -.55;
  组.userData.坐姿视点 = new THREE.Vector3(0, 1.13, .09);
  const 木框 = new THREE.MeshStandardMaterial({ color: 0x714832, roughness: .38, metalness: .03 });
  const 布纹 = 载入房间纹理("chair-reference.jpg", .20, .25);
  布纹.offset.set(.24, .62);
  const 软包 = 标准材质(0xffffff, .92, 0, 布纹);
  const 曲木 = (坐标, 半径) => 加网格(组, new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(坐标.map((点) => new THREE.Vector3(...点))), 20, 半径, 9, false
  ), 木框);

  圆角盒(组, [.78, .13, .69], 木框, [0, .42, .035], .055);
  圆角盒(组, [.715, .105, .63], 软包, [0, .505, .052], .048);
  [-1, 1].forEach((侧) => {
    const x = 侧 * .31;
    曲木([[x, .44, .29], [侧 * .36, .28, .33], [侧 * .32, .13, .315], [侧 * .36, .035, .39]], .033);
    曲木([[x, .51, -.26], [侧 * .32, .34, -.29], [侧 * .35, .035, -.37]], .029);
    曲木([[x, .45, .26], [侧 * .345, .60, .28], [侧 * .355, .75, .225]], .032);
    曲木([[侧 * .34, .76, .25], [侧 * .39, .785, .11], [侧 * .355, .795, -.1], [x, .84, -.285]], .031);
    圆角盒(组, [.095, .047, .19], 软包, [侧 * .372, .81, .055], .02, [0, 侧 * .1, 0]);
  });

  const 轮廓 = new THREE.Shape();
  轮廓.moveTo(-.25, -.34);
  轮廓.bezierCurveTo(-.34, -.34, -.335, -.23, -.337, -.13);
  轮廓.bezierCurveTo(-.34, -.015, -.39, .15, -.34, .245);
  轮廓.bezierCurveTo(-.31, .30, -.19, .28, -.095, .345);
  轮廓.bezierCurveTo(-.04, .39, .04, .39, .095, .345);
  轮廓.bezierCurveTo(.19, .28, .31, .30, .34, .245);
  轮廓.bezierCurveTo(.39, .15, .34, -.015, .337, -.13);
  轮廓.bezierCurveTo(.335, -.23, .34, -.34, .25, -.34);
  轮廓.quadraticCurveTo(0, -.38, -.25, -.34);

  const 靠背 = new THREE.Group();
  靠背.position.set(0, .855, -.28);
  靠背.rotation.x = -.13;
  组.add(靠背);
  const 木框几何 = new THREE.ExtrudeGeometry(轮廓, { depth: .056, bevelEnabled: true, bevelSegments: 3, bevelThickness: .017, bevelSize: .016, curveSegments: 12 });
  加网格(靠背, 木框几何, 木框);
  const 靠垫几何 = new THREE.ShapeGeometry(轮廓, 16);
  靠垫几何.computeBoundingBox();
  const { min, max } = 靠垫几何.boundingBox;
  const 顶点 = 靠垫几何.attributes.position;
  const 贴图坐标 = 靠垫几何.attributes.uv;
  for (let i = 0; i < 顶点.count; i++) {
    贴图坐标.setXY(i, (顶点.getX(i) - min.x) / (max.x - min.x), (顶点.getY(i) - min.y) / (max.y - min.y));
  }
  加网格(靠背, 靠垫几何, 软包, [0, 0, .075]).scale.set(.86, .88, 1);
  const 钉位 = 轮廓.getSpacedPoints(40).slice(0, -1);
  const 钉头 = new THREE.InstancedMesh(new THREE.SphereGeometry(.009, 8, 6), 材料.黄铜, 钉位.length);
  const 矩阵 = new THREE.Matrix4();
  钉位.forEach((点, i) => 钉头.setMatrixAt(i, 矩阵.makeTranslation(点.x * .855, 点.y * .875, .077)));
  靠背.add(钉头);
  return 组;
}

function 创建耳机(配置, 材料) {
  const 组 = 创建基础组(配置, .58);
  const 头梁 = 加网格(组, new THREE.TorusGeometry(.21, .025, 12, 32, Math.PI), 材料.炭黑, [0, .25, 0], [0, 0, 0]);
  头梁.name = "耳机头梁";
  [-.2, .2].forEach((x) => {
    盒子(组, [.08, .22, .14], 材料.黄铜, [x, .16, 0]);
    圆柱(组, .1, .075, 材料.炭黑, [x, .08, 0], [0, 0, Math.PI / 2]);
  });
  return 组;
}

function 创建胶片盒(配置, 材料) {
  const 组 = 创建基础组(配置, .48);
  圆柱(组, .28, .09, 材料.银, [0, .08, 0]);
  圆柱(组, .2, .095, 材料.炭黑, [0, .09, 0]);
  圆柱(组, .045, .105, 材料.米白, [0, .1, 0]);
  return 组;
}

function 创建陈列架(配置, 材料) {
  const 组 = 创建基础组(配置, .98);
  // 陈列架移到右墙后翻转 180°，让九幅磁带原图朝向房间而不是贴向墙面。
  组.rotation.y = Math.PI;
  盒子(组, [.14, 1.85, 1.85], 材料.木深, [0, 0, 0]);
  [-.58, 0, .58].forEach((y) => 盒子(组, [.23, .05, 1.72], 材料.黄铜, [.09, y, 0]));
  const 图片文件 = [
    "cassette-wall-01.jpg", "cassette-wall-02.jpg", "cassette-wall-03.jpg",
    "cassette-wall-04.jpg", "cassette-wall-05.jpg", "cassette-wall-06.jpg",
    "cassette-wall-07.jpg", "cassette-wall-08.jpg", "cassette-wall-09.jpg"
  ];
  let index = 0;
  [-.58, 0, .58].forEach((y) => [-.55, 0, .55].forEach((z) => {
    const 照片材质 = new THREE.MeshStandardMaterial({ map: 载入展陈纹理(图片文件[index]), roughness: .62, metalness: .02 });
    const 封套 = 盒子(组, [.035, .43, .43], 照片材质, [.15, y + .23, z]);
    index += 1;
    封套.rotation.z = (index % 2 ? 1 : -1) * .035;
  }));
  return 组;
}

function 创建设备(配置, 材料) {
  const 工厂 = {
    工作台: 创建工作台,
    黑胶唱片机: 创建唱片机,
    黑胶唱片: 创建黑胶,
    磁带录音机: 创建录音机,
    磁带: 创建磁带,
    老式台灯: 创建台灯,
    胶片投影仪: 创建投影仪,
    音箱: 创建音箱,
    角落音箱: 创建角落音箱,
    复古扶手椅: 创建复古扶手椅,
    耳机: 创建耳机,
    胶片盒: 创建胶片盒,
    唱片陈列架: 创建陈列架
  };
  return 工厂[配置.标识](配置, 材料);
}

function 创建房间(场景, 材料) {
  const { 宽, 深, 高 } = 房间配置;
  const 地面 = 加网格(场景, new THREE.PlaneGeometry(宽, 深), 材料.地板, [0, 0, 0], [-Math.PI / 2, 0, 0]);
  地面.name = "瞬移地面";
  地面.receiveShadow = true;

  const 墙面 = [
    盒子(场景, [宽, 高, .12], 材料.墙纸, [0, 高 / 2, -深 / 2]),
    盒子(场景, [宽, 高, .12], 材料.墙纸, [0, 高 / 2, 深 / 2]),
    盒子(场景, [.12, 高, 深], 材料.墙纸, [-宽 / 2, 高 / 2, 0]),
    盒子(场景, [.12, 高, 深], 材料.墙纸, [宽 / 2, 高 / 2, 0]),
    加网格(场景, new THREE.PlaneGeometry(宽, 深), 材料.天花, [0, 高, 0], [Math.PI / 2, 0, 0])
  ];
  墙面.forEach((墙) => { 墙.castShadow = false; });

  // 墙裙、踢脚线与腰线。
  [
    [宽, .72, .1, 0, .37, -深 / 2 + .07],
    [宽, .72, .1, 0, .37, 深 / 2 - .07],
    [.1, .72, 深, -宽 / 2 + .07, .37, 0],
    [.1, .72, 深, 宽 / 2 - .07, .37, 0]
  ].forEach(([x, y, z, px, py, pz]) => 盒子(场景, [x, y, z], 材料.木深, [px, py, pz]));
  [
    [宽, .08, .16, 0, .06, -深 / 2 + .12],
    [宽, .08, .16, 0, .06, 深 / 2 - .12],
    [.16, .08, 深, -宽 / 2 + .12, .06, 0],
    [.16, .08, 深, 宽 / 2 - .12, .06, 0],
    [宽, .06, .15, 0, .76, -深 / 2 + .1],
    [宽, .06, .15, 0, .76, 深 / 2 - .1],
    [.15, .06, 深, -宽 / 2 + .1, .76, 0],
    [.15, .06, 深, 宽 / 2 - .1, .76, 0]
  ].forEach(([x, y, z, px, py, pz]) => 盒子(场景, [x, y, z], 材料.黄铜, [px, py, pz]));

  const 地毯 = 加网格(场景, new THREE.PlaneGeometry(4.1, 2.35), 材料.地毯, [0, .012, 1.25], [-Math.PI / 2, 0, 0]);
  地毯.receiveShadow = true;
  return 地面;
}

function 创建墙面装饰(场景, 材料, 墙面唱片) {
  const 后墙Z = -3.91;
  const 海报数据 = [
    [-3.3, "picture-dancers.jpg", 1],
    [3.3, "picture-tower.jpg", 455 / 470]
  ];
  海报数据.forEach(([x, 文件名, 比例]) => {
    const 画框 = new THREE.Group();
    画框.position.set(x, 2.12, 后墙Z);
    场景.add(画框);
    圆角盒(画框, [1.2, 1.5, .075], 材料.木深, [0, 0, 0], .023);
    盒子(画框, [1.075, 1.375, .02], 材料.奶油内衬, [0, 0, .041]);
    const 印刷纸 = 标准材质(0xffffff, .88, 0, 载入房间纹理(文件名));
    const 原图 = 加网格(画框, new THREE.PlaneGeometry(.98 * 比例, .98), 印刷纸, [0, 0, .052]);
    原图.castShadow = false;
    [-.564, .564].forEach((边) => 盒子(画框, [.07, 1.48, .035], 材料.木, [边, 0, .052]));
    [-.714, .714].forEach((边) => 盒子(画框, [1.13, .06, .035], 材料.木, [0, 边, .052]));
  });

  const 霓虹材质 = new THREE.MeshBasicMaterial({ map: 创建霓虹纹理(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .92 });
  const 霓虹 = 加网格(场景, new THREE.PlaneGeometry(2.72, .78), 霓虹材质, [-.12, 2.32, 后墙Z + .07]);
  霓虹.castShadow = false;
  霓虹.name = "霓虹招牌";
  const 标语 = 创建文字精灵("Music  with  me", "#f4dfb8", "600 49px Georgia, serif");
  const 标语材质 = new THREE.MeshBasicMaterial({ map: 标语.material.map, transparent: true, depthWrite: false });
  标语.material.dispose();
  const 标语牌 = 加网格(场景, new THREE.PlaneGeometry(1.48, .37), 标语材质, [0, 1.85, 后墙Z + .07]);
  标语牌.castShadow = false;

  // 保留入口背后的暖光窗和实体窗框。
  const 窗材质 = new THREE.MeshStandardMaterial({ map: 创建窗光纹理(), emissiveMap: 创建窗光纹理(), emissive: 0xff9a4f, emissiveIntensity: .45, roughness: .4 });
  盒子(场景, [2.0, 1.65, .06], 窗材质, [2.15, 1.65, 3.84]);
  [-1.03, 1.03].forEach((x) => 盒子(场景, [.11, 1.9, .11], 材料.木深, [2.15 + x, 1.65, 3.79]));
  [-.86, .86].forEach((y) => 盒子(场景, [2.17, .11, .11], 材料.木深, [2.15, 1.65 + y, 3.79]));

  // 右墙改为彩色唱片与封套展墙；磁带交互仍保留在工作台上。
  圆角盒(场景, [.07, 1.88, 3.45], 材料.木深, [4.88, 1.66, -.08], .025);
  const 唱片图片 = Array.from({ length: 9 }, (_, i) => `vinyl-${String(i + 1).padStart(2, "0")}.jpg`);
  const 唱片位置 = [];
  [1.08, 1.67, 2.26].forEach((y) => [-1.12, 0, 1.12].forEach((z) => 唱片位置.push([y, z])));
  唱片位置.forEach(([y, z], i) => {
    const 配置 = {
      标识: `墙面唱片-${i + 1}`, 名称: `Wall Record ${i + 1}`,
      可交互: true, 可拾取: true, 位置: [4.81, y, z], 归属目标: "黑胶唱片机",
      描述: "取下近看，携带到唱片机旁即可装入试听。看完可用归位按钮或点击原来的空位放回。"
    };
    const 唱片 = 创建基础组(配置, .36);
    const 照片材质 = new THREE.MeshPhysicalMaterial({ map: 载入展陈纹理(唱片图片[i]), roughness: .26, metalness: .2, clearcoat: .72, clearcoatRoughness: .16 });
    照片材质.emissive.set(0xffffff);
    照片材质.emissiveMap = 照片材质.map;
    照片材质.emissiveIntensity = 0;
    唱片.userData.盘面材质 = 照片材质;
    圆柱(唱片, .235, .025, [材料.炭黑, 照片材质, 照片材质], [0, .02, 0], [0, 0, 0], 64);
    唱片.rotation.z = Math.PI / 2;
    唱片.userData.墙面编号 = i;
    唱片.userData.初始旋转 = 唱片.rotation.clone();
    const 空位 = new THREE.Mesh(new THREE.TorusGeometry(.235, .005, 6, 64), 材料.黄铜);
    空位.position.set(4.80, y, z);
    空位.rotation.y = -Math.PI / 2;
    空位.userData = { 是否设备标记: true, 是否可拾取: false, 槽位唱片: 唱片 };
    const 归位触面 = new THREE.Mesh(new THREE.CircleGeometry(.23, 48), new THREE.MeshBasicMaterial({ color: 0x17100d, transparent: true, opacity: .18, depthWrite: false }));
    空位.add(归位触面);
    空位.visible = false;
    唱片.userData.墙面空位 = 空位;
    场景.add(唱片, 空位);
    墙面唱片.push(唱片, 空位);
  });
  [-1.12, 0, 1.12].forEach((z) => 盒子(场景, [.12, .045, .62], 材料.黄铜, [4.78, .8, z]));
  return 霓虹;
}

function 创建灯光(场景) {
  const 环境光 = new THREE.HemisphereLight(0xf3d2aa, 0x665149, 1.14);
  场景.add(环境光);
  const 主光 = new THREE.DirectionalLight(0xffd8ab, 1.08);
  主光.position.set(1.8, 2.8, 2.4);
  主光.castShadow = true;
  主光.shadow.mapSize.set(1024, 1024);
  主光.shadow.camera.left = -6;
  主光.shadow.camera.right = 6;
  主光.shadow.camera.top = 5;
  主光.shadow.camera.bottom = -5;
  场景.add(主光);
  const 窗光 = new THREE.PointLight(0xffc987, 1.3, 6, 2);
  窗光.position.set(2.2, 2.1, 3.2);
  场景.add(窗光);
  const [灯X, 灯Y, 灯Z] = 资产配置.find(({ 标识 }) => 标识 === "老式台灯").位置;
  const 台灯光源 = new THREE.PointLight(0xffb26e, .8, 2.2, 2);
  台灯光源.position.set(灯X, 灯Y + .45, 灯Z);
  台灯光源.userData.开启亮度 = 台灯光源.intensity;
  场景.add(台灯光源);

  const 创建侧墙展灯 = (方向) => {
    const 左侧 = 方向 === "左";
    const 符号 = 左侧 ? -1 : 1;
    const 灯 = new THREE.SpotLight(0xffd0a0, 左侧 ? .85 : 2.2, 4.5, 左侧 ? .57 : .84, .88, 1.45);
    灯.name = `${方向}墙展灯`;
    灯.userData.开启亮度 = 灯.intensity;
    const 目标Z = 左侧 ? .85 : 1.15;
    灯.position.set(符号 * 4.52, 2.50, 目标Z);
    灯.target.position.set(符号 * 4.86, 1.55, 左侧 ? 目标Z : .32);
    场景.add(灯, 灯.target);

    // 可见灯体让控制按钮与场景内光源建立对应关系。
    圆柱(场景, .045, .42, 标准材质(0x5f5146, .35, .72), [符号 * 4.72, 2.62, 目标Z], [0, 0, Math.PI / 2], 18);
    const 灯体 = 加网格(
      场景,
      new THREE.CylinderGeometry(.055, .14, .25, 24, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xb28a63, roughness: .42, metalness: .58, side: THREE.DoubleSide }),
      [符号 * 4.52, 2.61, 目标Z]
    );
    const 照射方向 = 灯.target.position.clone().sub(灯.position).normalize();
    灯体.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), 照射方向);
    return 灯;
  };
  const 左墙展灯 = 创建侧墙展灯("左");
  const 右墙展灯 = 创建侧墙展灯("右");

  return { 台灯光源, 左墙展灯, 右墙展灯 };
}

function 创建灰尘(场景) {
  const 数量 = 230;
  const 坐标 = new Float32Array(数量 * 3);
  for (let i = 0; i < 数量; i += 1) {
    坐标[i * 3] = (Math.random() - .5) * 9.6;
    坐标[i * 3 + 1] = .12 + Math.random() * 2.72;
    坐标[i * 3 + 2] = (Math.random() - .5) * 7.4;
  }
  const 几何 = new THREE.BufferGeometry();
  几何.setAttribute("position", new THREE.BufferAttribute(坐标, 3));
  const 材质 = new THREE.PointsMaterial({ color: 0xffddad, size: .011, transparent: true, opacity: .2, depthWrite: false, blending: THREE.AdditiveBlending });
  const 灰尘 = new THREE.Points(几何, 材质);
  场景.add(灰尘);
  return 灰尘;
}

export function 构建场景(场景) {
  场景.background = new THREE.Color(0x241915);
  场景.fog = new THREE.FogExp2(0x302019, .026);

  const 木纹 = 创建木纹纹理(5, 4);
  const 天花纹理 = 载入房间纹理("ceiling.jpg");
  const 金属 = 创建金属纹理();
  const 网孔 = 创建网孔纹理();
  const 材料 = {
    木: 标准材质(0xffffff, .64, .02, 创建木纹纹理(2, 2)),
    木深: 标准材质(0x553326, .72, .02),
    黄铜: 标准材质(色彩.黄铜, .33, .74),
    银: 标准材质(0xa69c8b, .28, .82, 金属),
    炭黑: 标准材质(0x292524, .48, .18),
    米白: 标准材质(色彩.米白, .72, .05),
    酒红: 标准材质(色彩.酒红, .66, .08),
    织物: 标准材质(0x34302d, .92, 0),
    湖蓝皮革: new THREE.MeshPhysicalMaterial({ color: 0x55b8c2, roughness: .54, metalness: .03, clearcoat: .28, clearcoatRoughness: .45 }),
    奶油内衬: 标准材质(0xe7dec7, .82, .02),
    暖银: new THREE.MeshStandardMaterial({ color: 0xc8c0b3, roughness: .34, metalness: .58 }),
    网孔: new THREE.MeshStandardMaterial({ color: 0x8a8479, map: 网孔, roughness: .52, metalness: .52 }),
    收音机刻度: new THREE.MeshStandardMaterial({ map: 创建收音机刻度纹理(), roughness: .48, emissive: 0x49391f, emissiveIntensity: .1 }),
    磁带标签: new THREE.MeshStandardMaterial({ map: 创建磁带标签纹理("蓝"), transparent: true, roughness: .42 }),
    烟灰玻璃: new THREE.MeshPhysicalMaterial({ color: 0x493e38, transparent: true, opacity: .6, transmission: .12, roughness: .2, clearcoat: .55 }),
    橙色指示: new THREE.MeshStandardMaterial({ color: 0xe77b39, emissive: 0xb33d10, emissiveIntensity: .28, roughness: .45 }),
    黑胶: 标准材质(0xffffff, .28, .48, 创建黑胶纹理()),
    地板: 标准材质(0xffffff, .71, .02, 载入房间纹理("floor.jpg")),
    墙纸: 标准材质(0xffffff, .87, 0, 载入房间纹理("wall-front-back.png", 2)),
    天花: new THREE.MeshStandardMaterial({ map: 天花纹理, roughness: .92, emissiveMap: 天花纹理, emissive: 0xffe4bb, emissiveIntensity: .15 }),
    地毯: 标准材质(0xffffff, .98, 0, 载入房间纹理("rug.jpg"))
  };

  const 地面 = 创建房间(场景, 材料);
  const 墙面唱片 = [];
  const 霓虹 = 创建墙面装饰(场景, 材料, 墙面唱片);
  const 灯光 = 创建灯光(场景);
  const 灰尘 = 创建灰尘(场景);

  const 全部资产 = 资产配置.map((配置) => {
    const 对象 = 创建设备(配置, 材料);
    场景.add(对象);
    return 对象;
  });
  全部资产.push(...墙面唱片);
  const 设备数组 = 全部资产.filter((对象) => 对象.userData.是否设备标记);

  // 幕布由固定白色背板与独立影像层组成，原图保持比例后置于背板中央。
  const 幕布背板材质 = new THREE.MeshStandardMaterial({ color: 0xe7ddc9, roughness: .94, side: THREE.DoubleSide });
  const 幕布背板 = 加网格(场景, new THREE.PlaneGeometry(2.5, 1.48), 幕布背板材质, [-4.84, 1.72, .85], [0, Math.PI / 2, 0]);
  幕布背板.name = "投影幕布背板";
  const 幕布材质 = new THREE.MeshBasicMaterial({ color: 0xffeedc, side: THREE.DoubleSide, transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
  const 幕布 = 加网格(场景, new THREE.PlaneGeometry(2.5, 1.48), 幕布材质, [-4.81, 1.72, .85], [0, Math.PI / 2, 0]);
  幕布.castShadow = false;
  幕布.name = "投影幕布";
  盒子(场景, [.08, .09, 2.72], 材料.黄铜, [-4.75, 2.48, .85]);

  // 投影仪镜头到幕布的半透明光锥与投影聚光，默认关闭。
  const 投影设备 = 设备数组.find((设备) => 设备.userData.标识 === "胶片投影仪");
  const 光束起点 = new THREE.Vector3();
  const 光束终点 = new THREE.Vector3(-4.78, 1.72, .85);
  const 光束材质 = new THREE.MeshBasicMaterial({ color: 0xffe5b4, transparent: true, opacity: .085, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  光束材质.onBeforeCompile = (着色器) => {
    // 在镜头处保留可见光束，接近幕布时渐隐，避免在画面上留下亮斑。
    着色器.vertexShader = "varying float beamDistance;\n" + 着色器.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nbeamDistance = position.y + 0.5;"
    );
    着色器.fragmentShader = "varying float beamDistance;\n" + 着色器.fragmentShader.replace(
      "#include <alphatest_fragment>", "diffuseColor.a *= smoothstep(0.07, 0.72, beamDistance);\n#include <alphatest_fragment>"
    );
  };
  const 投影光束 = new THREE.Mesh(new THREE.ConeGeometry(.72, 1, 40, 1, true), 光束材质);
  投影光束.visible = false;
  投影光束.renderOrder = 2;
  场景.add(投影光束);
  const 投影光源 = new THREE.SpotLight(0xffe6b2, 0, 3.2, .48, .85, 1.4);
  投影光源.target.position.copy(光束终点);
  场景.add(投影光源, 投影光源.target);
  投影设备.userData.对准光束 = () => {
    光束起点.copy(投影设备.userData.镜头位置);
    投影设备.localToWorld(光束起点);
    投影光束.position.copy(光束起点).lerp(光束终点, .5);
    投影光束.scale.y = 光束起点.distanceTo(光束终点);
    const 光束方向 = 光束起点.clone().sub(光束终点).normalize();
    投影光束.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), 光束方向);
    投影光源.position.copy(光束起点);
  };
  投影设备.userData.对准光束();
  灯光.投影光束 = 投影光束;
  灯光.投影光源 = 投影光源;

  const 时钟 = new THREE.Clock();
  const 临时位置 = new THREE.Vector3();
  const 装饰更新 = (观察点) => {
    const 时间 = 时钟.getElapsedTime();
    灰尘.rotation.y = 时间 * .018;
    灰尘.position.y = Math.sin(时间 * .25) * .04;
    霓虹.material.opacity = .84 + Math.sin(时间 * 2.2) * .08 + (Math.sin(时间 * 11.7) > .97 ? -.28 : 0);
    if (观察点) {
      全部资产.forEach((对象) => {
        const 标签 = 对象.userData.标签精灵;
        if (!标签) return;
        对象.getWorldPosition(临时位置);
        const 目标透明度 = !对象.userData.查看中 && 临时位置.distanceTo(观察点) < 2.15 ? .92 : 0;
        标签.material.opacity = THREE.MathUtils.lerp(标签.material.opacity, 目标透明度, .12);
        标签.visible = 标签.material.opacity > .025;
      });
    }
  };

  return { 地面, 幕布, 灯光, 设备数组, 装饰更新, 全部资产 };
}
