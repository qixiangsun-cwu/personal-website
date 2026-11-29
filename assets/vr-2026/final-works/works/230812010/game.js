import * as THREE from 'three';

/* =========================================================
   青禾镇 · VR 版（Farm Ville）
   桌面：第三人称农场经营
   头显：WebXR 第一人称，手柄射线交互 + 瞬移
   ========================================================= */

/* ---------------- 渲染基础 ---------------- */
const container = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.xr.enabled = true;
// 头显里按 0.9 倍帧缓冲渲染，再由 compositor 放大，帧率更稳
if (renderer.xr.setFramebufferScaleFactor) renderer.xr.setFramebufferScaleFactor(0.9);
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xF6E9D2);
scene.fog = new THREE.Fog(0xF6E9D2, 48, 100);

const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 300);

// XR 相机架：VR 中位移/转向作用在 xrRig 上，桌面模式下保持单位矩阵
const xrRig = new THREE.Group();
xrRig.add(camera);
scene.add(xrRig);

/* ---------------- 灯光 ---------------- */
const hemi = new THREE.HemisphereLight(0xFFF6E2, 0xB4D49C, 0.95);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xFFF2D4, 1.15);
sun.position.set(18, 30, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -34;
sun.shadow.camera.right = 34;
sun.shadow.camera.top = 34;
sun.shadow.camera.bottom = -34;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 90;
sun.shadow.bias = -0.0008;
scene.add(sun);

/* ---------------- 材质工具 ---------------- */
const matCache = new Map();
function mat(color) {
  if (!matCache.has(color)) {
    matCache.set(color, new THREE.MeshLambertMaterial({ color }));
  }
  return matCache.get(color);
}

function box(w, h, d, color, x, y, z, opts = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  m.castShadow = opts.cast !== false;
  m.receiveShadow = opts.receive !== false;
  if (opts.rotY) m.rotation.y = opts.rotY;
  (opts.parent || scene).add(m);
  return m;
}

function cyl(rt, rb, h, seg, color, x, y, z, opts = {}) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color));
  m.position.set(x, y, z);
  m.castShadow = opts.cast !== false;
  m.receiveShadow = true;
  (opts.parent || scene).add(m);
  return m;
}

function sphere(r, color, x, y, z, opts = {}) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, opts.seg || 12, opts.seg2 || 10), mat(color));
  m.position.set(x, y, z);
  m.castShadow = opts.cast !== false;
  m.receiveShadow = true;
  (opts.parent || scene).add(m);
  return m;
}

/* =========================================================
   场景搭建
   ========================================================= */
const C = {
  grass: 0xC3DE96,
  grassLight: 0xCFE6A6,
  grassDark: 0xB4D488,
  soil: 0xBB8F62,
  soilWet: 0x8E6B49,
  sand: 0xEBD9B2,
  water: 0x8FD8DE,
  roofRed: 0xDE8A7C,
  roofBlue: 0x86A8CE,
  roofTeal: 0x7FB7AE,
  wallCream: 0xF7EBD3,
  wallPeach: 0xF5DCC4,
  wood: 0xB98557,
  darkWood: 0x8A5E3B,
  trunk: 0x9C7048,
  leaf: 0x8FBF6A,
  leafDeep: 0x76A857,
  pink: 0xF3B8CE,
  pinkLight: 0xF8D3E1,
  stone: 0xD8CBB4,
  white: 0xFFFDF6
};

/* --- 草地 --- */
const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), mat(C.grass));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// 草地色块，增加层次
const patchGeo = new THREE.CircleGeometry(1, 10);
for (let i = 0; i < 40; i++) {
  const a = Math.random() * Math.PI * 2;
  const r = 4 + Math.random() * 30;
  const p = new THREE.Mesh(patchGeo, mat(Math.random() > 0.5 ? C.grassLight : C.grassDark));
  p.rotation.x = -Math.PI / 2;
  p.position.set(Math.cos(a) * r, 0.012, Math.sin(a) * r);
  p.scale.setScalar(1.6 + Math.random() * 3.2);
  p.receiveShadow = true;
  scene.add(p);
}

/* --- 河流 --- */
const river = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 62, 6, 40), mat(C.water));
river.rotation.x = -Math.PI / 2;
river.position.set(18.6, 0.03, 0);
river.receiveShadow = true;
scene.add(river);

// 河岸
box(0.5, 0.35, 62, 0xD9CBAE, 15.9, 0.17, 0);
box(0.5, 0.35, 62, 0xD9CBAE, 21.3, 0.17, 0);

/* --- 道路 --- */
const roads = [
  { w: 36, d: 4, x: 0, z: -4 },     // 主街
  { w: 4, d: 16, x: 0, z: 2 },      // 通往农田
  { w: 26, d: 3.4, x: 9, z: 8 },    // 通往木桥
  { w: 2.2, d: 4, x: -8, z: -1.4 }  // 农田入口
];
roads.forEach(r => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), mat(C.sand));
  m.rotation.x = -Math.PI / 2;
  m.position.set(r.x, 0.024, r.z);
  m.receiveShadow = true;
  scene.add(m);
});

// 广场铺地
const plaza = new THREE.Mesh(new THREE.CircleGeometry(7, 36), mat(0xF0E4CB));
plaza.rotation.x = -Math.PI / 2;
plaza.position.set(0, 0.022, -8);
plaza.receiveShadow = true;
scene.add(plaza);

/* --- 木桥 --- */
(function bridge() {
  const g = new THREE.Group();
  for (let i = 0; i < 10; i++) {
    box(1.5, 0.16, 3.4, 0xC9A177, 15.2 + i * 0.72, 0.22, 8, { parent: g });
  }
  box(7.2, 0.16, 0.16, 0xA87B4F, 18.4, 1.0, 6.4, { parent: g });
  box(7.2, 0.16, 0.16, 0xA87B4F, 18.4, 1.0, 9.6, { parent: g });
  for (let i = 0; i < 6; i++) {
    box(0.14, 0.9, 0.14, 0xA87B4F, 15.4 + i * 1.2, 0.6, 6.4, { parent: g });
    box(0.14, 0.9, 0.14, 0xA87B4F, 15.4 + i * 1.2, 0.6, 9.6, { parent: g });
  }
  scene.add(g);
})();

/* --- 喷泉 --- */
const fountainWater = (function fountain() {
  const x = 0, z = -8;
  cyl(3.1, 3.3, 0.55, 24, C.stone, x, 0.27, z);
  cyl(2.75, 2.75, 0.2, 24, 0xE6DAC4, x, 0.58, z);
  const water = cyl(2.6, 2.6, 0.1, 24, C.water, x, 0.66, z, { cast: false });
  cyl(0.45, 0.6, 1.5, 12, C.stone, x, 1.2, z);
  cyl(1.0, 1.0, 0.18, 16, C.stone, x, 1.95, z);
  cyl(0.28, 0.34, 0.9, 10, C.stone, x, 2.3, z);
  sphere(0.36, 0xF7E0B0, x, 2.95, z);
  return water;
})();

/* --- 建筑 --- */
function makeBuilding(x, z, w, d, wallColor, roofColor, rotY, signColor) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY || 0;
  scene.add(g);

  // 墙体
  box(w, 3.4, d, wallColor, 0, 1.7, 0, { parent: g });
  // 地基
  box(w + 0.3, 0.35, d + 0.3, 0xE4D6BE, 0, 0.17, 0, { parent: g });
  // 屋顶（四棱锥）
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(Math.max(w, d) * 0.76, 2.9, 4),
    mat(roofColor)
  );
  roof.position.set(0, 4.85, 0);
  roof.rotation.y = Math.PI / 4;
  roof.scale.z = d / w;
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  // 门
  box(1.35, 2.0, 0.18, C.darkWood, 0, 1.0, d / 2 + 0.04, { parent: g });
  sphere(0.08, 0xE8C46A, 0.45, 1.0, d / 2 + 0.15, { parent: g, seg: 8 });
  // 门檐
  box(1.9, 0.16, 0.7, 0xC9A177, 0, 2.15, d / 2 + 0.3, { parent: g });

  // 窗
  box(1.15, 1.0, 0.14, 0xA8CFE0, -w / 3.1, 2.25, d / 2 + 0.03, { parent: g });
  box(1.15, 1.0, 0.14, 0xA8CFE0, w / 3.1, 2.25, d / 2 + 0.03, { parent: g });
  box(1.3, 1.15, 0.1, C.white, -w / 3.1, 2.25, d / 2 + 0.06, { parent: g, cast: false });
  box(1.1, 0.95, 0.12, 0xA8CFE0, -w / 3.1, 2.25, d / 2 + 0.1, { parent: g });

  // 招牌
  if (signColor) {
    box(2.6, 0.75, 0.16, signColor, 0, 3.0, d / 2 + 0.12, { parent: g });
  }

  // 烟囱
  box(0.6, 1.5, 0.6, 0xE0CDB4, w * 0.28, 5.5, -d * 0.2, { parent: g });

  return g;
}

// 玩家小屋
const housePos = { x: -13, z: -10 };
makeBuilding(housePos.x, housePos.z, 8, 6.2, C.wallCream, C.roofRed, 0, 0);
// 门口台阶
box(2.2, 0.16, 1.2, 0xE7D9C0, housePos.x, 0.08, housePos.z + 3.9);

// 商店
const shopPos = { x: 11.5, z: -10 };
makeBuilding(shopPos.x, shopPos.z, 7.5, 6.2, C.wallPeach, C.roofBlue, 0, 0xF2C083);
// 店前摊位
box(4.6, 0.9, 1.1, C.wood, shopPos.x, 0.45, shopPos.z + 4.1);
// 条纹遮阳棚
for (let i = 0; i < 7; i++) {
  box(0.66, 0.12, 1.7, i % 2 ? 0xFBEFE0 : 0xE88F7E, shopPos.x - 2.0 + i * 0.66, 2.7, shopPos.z + 4.1);
}
box(0.15, 1.8, 0.15, C.darkWood, shopPos.x - 2.4, 1.7, shopPos.z + 4.6);
box(0.15, 1.8, 0.15, C.darkWood, shopPos.x + 2.4, 1.7, shopPos.z + 4.6);
box(5.0, 0.14, 0.14, C.darkWood, shopPos.x, 2.62, shopPos.z + 4.6);
// 货箱
box(0.8, 0.8, 0.8, 0xD8B07C, shopPos.x + 3.1, 0.4, shopPos.z + 4.2);
box(0.6, 0.6, 0.6, 0xC99A64, shopPos.x + 3.2, 1.1, shopPos.z + 4.3);

/* --- 农田 --- */
const FARM = {
  cols: 4,
  rows: 3,
  startX: -11.6,
  startZ: 0.4,
  gap: 2.25,
  tile: 1.9
};
const plots = [];

function buildPlot(col, row) {
  const x = FARM.startX + col * FARM.gap;
  const z = FARM.startZ + row * FARM.gap;

  const soilMat = new THREE.MeshLambertMaterial({ color: C.soil });
  const soil = new THREE.Mesh(new THREE.BoxGeometry(FARM.tile, 0.18, FARM.tile), soilMat);
  soil.position.set(x, 0.09, z);
  soil.receiveShadow = true;
  soil.castShadow = true;
  scene.add(soil);

  // 田垄纹
  for (let i = -1; i <= 1; i++) {
    const ridge = box(FARM.tile * 0.82, 0.05, 0.1, 0xA97C52, x, 0.19, z + i * 0.52, { cast: false });
    ridge.receiveShadow = true;
  }

  const plot = {
    col, row, x, z,
    soilMat, soil,
    crop: null,        // { type, stage, watered }
    cropGroup: null,
    ridges: []
  };
  plots.push(plot);
  soil.userData.plot = plot;
  return plot;
}

for (let r = 0; r < FARM.rows; r++) {
  for (let c = 0; c < FARM.cols; c++) buildPlot(c, r);
}

/* --- 农田围栏 --- */
(function fence() {
  const x0 = -13.0, x1 = -3.4, z0 = -0.9, z1 = 6.3;
  const g = new THREE.Group();
  for (let x = x0; x <= x1 + 0.01; x += 1.6) {
    box(0.14, 0.95, 0.14, 0xF2E6CE, x, 0.48, z0, { parent: g });
    box(0.14, 0.95, 0.14, 0xF2E6CE, x, 0.48, z1, { parent: g });
  }
  for (let z = z0; z <= z1 + 0.01; z += 1.6) {
    box(0.14, 0.95, 0.14, 0xF2E6CE, x0, 0.48, z, { parent: g });
  }
  box(x1 - x0, 0.13, 0.1, 0xF7EDDA, (x0 + x1) / 2, 0.72, z0, { parent: g });
  box(x1 - x0, 0.13, 0.1, 0xF7EDDA, (x0 + x1) / 2, 0.35, z0, { parent: g });
  box(x1 - x0, 0.13, 0.1, 0xF7EDDA, (x0 + x1) / 2, 0.72, z1, { parent: g });
  box(x1 - x0, 0.13, 0.1, 0xF7EDDA, (x0 + x1) / 2, 0.35, z1, { parent: g });
  box(0.1, 0.13, z1 - z0, 0xF7EDDA, x0, 0.72, (z0 + z1) / 2, { parent: g });
  box(0.1, 0.13, z1 - z0, 0xF7EDDA, x0, 0.35, (z0 + z1) / 2, { parent: g });
  scene.add(g);
})();

/* --- 树 --- */
const swayTargets = [];

function cherryTree(x, z, s = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(s);
  scene.add(g);

  cyl(0.22, 0.34, 2.2, 7, C.trunk, 0, 1.1, 0, { parent: g });
  const crown = new THREE.Group();
  crown.position.y = 2.6;
  sphere(1.15, C.pink, 0, 0, 0, { parent: crown });
  sphere(0.85, C.pinkLight, 0.9, -0.25, 0.35, { parent: crown });
  sphere(0.8, C.pinkLight, -0.85, -0.1, -0.3, { parent: crown });
  sphere(0.72, C.pink, 0.15, 0.75, -0.5, { parent: crown });
  sphere(0.6, C.pink, -0.3, 0.6, 0.7, { parent: crown });
  g.add(crown);
  swayTargets.push({ obj: crown, phase: Math.random() * 6.28 });

  // 树影
  const sh = new THREE.Mesh(new THREE.CircleGeometry(1.5, 14), new THREE.MeshBasicMaterial({
    color: 0x8BA86E, transparent: true, opacity: 0.18
  }));
  sh.rotation.x = -Math.PI / 2;
  sh.position.set(0, 0.02, 0);
  g.add(sh);
}

function pineTree(x, z, s = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(s);
  scene.add(g);
  cyl(0.18, 0.28, 1.4, 6, C.trunk, 0, 0.7, 0, { parent: g });
  const crown = new THREE.Group();
  crown.position.y = 1.4;
  for (let i = 0; i < 3; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.25 - i * 0.3, 1.5, 8), mat(i % 2 ? C.leafDeep : C.leaf));
    cone.position.y = i * 0.95;
    cone.castShadow = true;
    cone.receiveShadow = true;
    crown.add(cone);
  }
  g.add(crown);
  swayTargets.push({ obj: crown, phase: Math.random() * 6.28 });
}

function bush(x, z, s = 1, color = C.leaf) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  scene.add(g);
  sphere(0.62 * s, color, 0, 0.45 * s, 0, { parent: g });
  sphere(0.46 * s, C.leafDeep, 0.45 * s, 0.36 * s, 0.15 * s, { parent: g });
  sphere(0.4 * s, color, -0.4 * s, 0.33 * s, -0.2 * s, { parent: g });
}

// 广场边的樱花树
cherryTree(-6.5, -13.5, 1.05);
cherryTree(6.5, -14, 1.0);
cherryTree(-9.5, -2.5, 0.9);

// 外围树
pineTree(-19, -2, 1.05);
pineTree(-18.5, 7, 0.95);
pineTree(-17, 15, 1.1);
pineTree(5, -18, 1.0);
pineTree(-5, -18, 0.9);
pineTree(23, -12, 1.0);
pineTree(23.5, -1, 0.95);
pineTree(9, 16, 1.05);
pineTree(-4, 15, 0.95);
cherryTree(14, 15, 1.0);
cherryTree(-21, 12, 0.95);
cherryTree(2, -17, 0.9);

// 灌木
bush(3.5, -13, 1.0);
bush(-4.2, -2.2, 0.85);
bush(-14, 2.5, 0.9);
bush(7.8, 11.5, 1.0);
bush(-15.5, -15, 0.8);
bush(2.5, 12.5, 0.9);
bush(12, 2.5, 0.8);

/* --- 小花与石头 --- */
const flowerColors = [0xF4B8D0, 0xFFF0A0, 0xC8B8F0, 0xFFFFFF, 0xF79C9C];
for (let i = 0; i < 90; i++) {
  const a = Math.random() * Math.PI * 2;
  const r = 5 + Math.random() * 24;
  const x = Math.cos(a) * r;
  const z = Math.sin(a) * r;

  if (x > 14.5) continue;
  if (x > FARM.startX - 2.5 && x < -3 && z > -1.5 && z < 7) continue;
  if (Math.abs(z + 4) < 3 && Math.abs(x) < 19) continue;
  if (z > 6 && z < 10 && x > -3) continue;

  const g = new THREE.Group();
  g.position.set(x, 0, z);
  scene.add(g);
  cyl(0.015, 0.015, 0.26, 4, 0x8FBF7A, 0, 0.13, 0, { parent: g, cast: false });
  const c = flowerColors[Math.floor(Math.random() * flowerColors.length)];
  sphere(0.08, c, 0, 0.29, 0, { parent: g, seg: 7, seg2: 6 });
  sphere(0.032, 0xF5D76E, 0, 0.32, 0, { parent: g, seg: 6, seg2: 5 });
  g.scale.setScalar(0.8 + Math.random() * 0.6);
}

for (let i = 0; i < 14; i++) {
  const a = Math.random() * Math.PI * 2;
  const r = 8 + Math.random() * 16;
  const x = Math.cos(a) * r;
  const z = Math.sin(a) * r;
  if (x > 14.5) continue;
  const rock = sphere(0.3 + Math.random() * 0.3, 0xCFC4B0, x, 0.16, z, { seg: 7, seg2: 6 });
  rock.scale.y = 0.65;
}

/* --- 路灯 --- */
function lamp(x, z) {
  cyl(0.1, 0.13, 2.6, 8, 0x7C6851, x, 1.3, z);
  sphere(0.22, 0xFFF0BE, x, 2.75, z, { seg: 10 });
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xFFF2C0, transparent: true, opacity: 0.25 }));
  glow.position.set(x, 2.75, z);
  scene.add(glow);
}
lamp(-4.5, -3);
lamp(4.5, -3);
lamp(-2.6, 5.5);
lamp(5.5, 3);
lamp(11, -3);
lamp(-11, -3);

/* --- 稻草人 --- */
(function scarecrow() {
  const x = -3.0, z = -0.5;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  scene.add(g);
  cyl(0.09, 0.09, 1.8, 6, C.wood, 0, 0.9, 0, { parent: g });
  box(1.5, 0.12, 0.12, C.wood, 0, 1.35, 0, { parent: g });
  sphere(0.28, 0xF3D9A8, 0, 1.75, 0, { parent: g });
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.35, 8), mat(0xE5C07B));
  hat.position.set(0, 2.0, 0);
  hat.castShadow = true;
  g.add(hat);
  box(0.55, 0.7, 0.3, 0xB58A6A, 0, 1.05, 0, { parent: g });
})();

/* =========================================================
   农作物
   ========================================================= */
const CROPS = {
  turnip: { key: 'turnip', name: '芜菁', icon: '🥬', seedName: '芜菁种子', days: 2, buy: 10, sell: 35, fruit: 0xF3EEDC },
  potato: { key: 'potato', name: '土豆', icon: '🥔', seedName: '土豆种子', days: 3, buy: 20, sell: 60, fruit: 0xD9B183 },
  strawberry: { key: 'strawberry', name: '草莓', icon: '🍓', seedName: '草莓种子', days: 4, buy: 35, sell: 110, fruit: 0xE05C4B }
};

/* 所有可出售物资：作物 + 渔获 + 鸡蛋 + 工坊加工品 */
const GOODS = {
  turnip: { name: '芜菁', icon: '🥬', sell: 35 },
  potato: { name: '土豆', icon: '🥔', sell: 60 },
  strawberry: { name: '草莓', icon: '🍓', sell: 110 },
  crucian: { name: '鲫鱼', icon: '🐟', sell: 45 },
  koi: { name: '锦鲤', icon: '🎏', sell: 140 },
  egg: { name: '鸡蛋', icon: '🥚', sell: 28 },
  turnipChip: { name: '芜菁脆片', icon: '🍟', sell: 85 },
  potatoCake: { name: '土豆薯饼', icon: '🥞', sell: 145 },
  jam: { name: '草莓果酱', icon: '🍯', sell: 260 }
};

function buildCropMesh(type, stage) {
  const cfg = CROPS[type];
  const g = new THREE.Group();
  const mature = stage >= cfg.days;
  const scale = 0.55 + (stage / cfg.days) * 0.55;
  g.scale.setScalar(scale);

  // 叶子丛
  const leafCount = 4;
  for (let i = 0; i < leafCount; i++) {
    const a = (i / leafCount) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), mat(C.leaf));
    leaf.position.set(Math.cos(a) * 0.24, 0.26, Math.sin(a) * 0.24);
    leaf.scale.set(1, 1.25, 0.85);
    leaf.castShadow = true;
    g.add(leaf);
  }
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), mat(C.leafDeep));
  top.position.y = 0.42;
  top.castShadow = true;
  g.add(top);

  // 果实
  if (mature) {
    if (type === 'turnip') {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), mat(cfg.fruit));
      bulb.position.y = 0.2;
      bulb.scale.set(1, 0.85, 1);
      bulb.castShadow = true;
      g.add(bulb);
    } else if (type === 'potato') {
      for (let i = 0; i < 3; i++) {
        const p = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), mat(cfg.fruit));
        p.position.set(Math.cos(i * 2.1) * 0.26, 0.16, Math.sin(i * 2.1) * 0.26);
        p.castShadow = true;
        g.add(p);
      }
    } else {
      for (let i = 0; i < 4; i++) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), mat(cfg.fruit));
        s.position.set(Math.cos(i * 1.6) * 0.3, 0.3 + (i % 2) * 0.12, Math.sin(i * 1.6) * 0.3);
        s.castShadow = true;
        g.add(s);
      }
    }
  }

  g.position.y = 0.16;
  return g;
}

function refreshCrop(plot) {
  if (plot.cropGroup) {
    scene.remove(plot.cropGroup);
    plot.cropGroup.traverse(o => {
      if (o.geometry) o.geometry.dispose();
    });
    plot.cropGroup = null;
  }
  if (plot.crop) {
    plot.cropGroup = buildCropMesh(plot.crop.type, plot.crop.stage);
    plot.cropGroup.position.set(plot.x, 0.18, plot.z);
    scene.add(plot.cropGroup);
  }
  plot.soilMat.color.setHex(plot.crop && plot.crop.watered ? C.soilWet : C.soil);
}

/* =========================================================
   玩家
   ========================================================= */
const player = new THREE.Group();
player.position.set(-2.6, 0, 2.6);
scene.add(player);

const playerParts = {};

(function buildPlayer() {
  const skin = 0xF6D3B0;
  const shirt = 0xF6E7C8;
  const pants = 0x8FA9C4;
  const hatColor = 0xF0D48A;

  // 腿
  playerParts.legL = box(0.17, 0.48, 0.18, pants, -0.13, 0.42, 0, { parent: player });
  playerParts.legR = box(0.17, 0.48, 0.18, pants, 0.13, 0.42, 0, { parent: player });
  // 鞋
  box(0.2, 0.14, 0.28, 0x7A5A3E, -0.13, 0.1, 0.03, { parent: player });
  box(0.2, 0.14, 0.28, 0x7A5A3E, 0.13, 0.1, 0.03, { parent: player });

  // 身体
  box(0.52, 0.62, 0.36, shirt, 0, 0.98, 0, { parent: player });
  // 背带裤
  box(0.5, 0.3, 0.38, pants, 0, 0.72, 0, { parent: player });

  // 手臂
  playerParts.armL = box(0.14, 0.5, 0.16, shirt, -0.33, 1.02, 0, { parent: player });
  playerParts.armR = box(0.14, 0.5, 0.16, shirt, 0.33, 1.02, 0, { parent: player });

  // 头
  sphere(0.3, skin, 0, 1.62, 0, { parent: player, seg: 14 });
  // 头发
  const hair = sphere(0.31, 0x6B4A33, 0, 1.68, 0, { parent: player, seg: 14 });
  hair.scale.set(1, 0.9, 1);
  // 眼睛
  sphere(0.045, 0x3B2A1C, -0.11, 1.62, 0.27, { parent: player, seg: 8 });
  sphere(0.045, 0x3B2A1C, 0.11, 1.62, 0.27, { parent: player, seg: 8 });
  // 腮红
  sphere(0.05, 0xF3B0A4, -0.19, 1.52, 0.23, { parent: player, seg: 7 });
  sphere(0.05, 0xF3B0A4, 0.19, 1.52, 0.23, { parent: player, seg: 7 });

  // 草帽
  const brim = cyl(0.46, 0.46, 0.05, 16, hatColor, 0, 1.87, 0, { parent: player });
  brim.castShadow = true;
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.29, 0.26, 14), mat(hatColor));
  crown.position.set(0, 2.0, 0);
  crown.castShadow = true;
  player.add(crown);

  player.traverse(o => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
  });
})();

// 玩家脚下阴影圈
const playerShadow = new THREE.Mesh(
  new THREE.CircleGeometry(0.5, 18),
  new THREE.MeshBasicMaterial({ color: 0x6C8A52, transparent: true, opacity: 0.22 })
);
playerShadow.rotation.x = -Math.PI / 2;
playerShadow.position.y = 0.02;
scene.add(playerShadow);

/* =========================================================
   相机控制（围绕玩家）
   ========================================================= */
const cam = {
  yaw: 0,
  pitch: 0.72,
  dist: 22,
  minDist: 12,
  maxDist: 32
};

const canvasEl = renderer.domElement;
let dragging = false;
let lastX = 0, lastY = 0;

canvasEl.addEventListener('pointerdown', e => {
  if (simVR.active) return;
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
  canvasEl.setPointerCapture(e.pointerId);
});
canvasEl.addEventListener('pointermove', e => {
  if (simVR.active || !dragging) return;
  cam.yaw -= (e.clientX - lastX) * 0.006;
  cam.pitch = Math.min(1.08, Math.max(0.38, cam.pitch - (e.clientY - lastY) * 0.004));
  lastX = e.clientX;
  lastY = e.clientY;
});
canvasEl.addEventListener('pointerup', e => {
  dragging = false;
  try { canvasEl.releasePointerCapture(e.pointerId); } catch (_) {}
});
canvasEl.addEventListener('wheel', e => {
  e.preventDefault();
  if (simVR.active) return;
  cam.dist = Math.min(cam.maxDist, Math.max(cam.minDist, cam.dist + e.deltaY * 0.02));
}, { passive: false });

/* =========================================================
   游戏状态
   ========================================================= */
const state = {
  running: false,
  paused: false,
  fading: false,
  gold: 120,
  energy: 100,
  maxEnergy: 100,
  day: 1,
  minutes: 6 * 60,
  seeds: { turnip: 5, potato: 0, strawberry: 0 },
  bag: {
    turnip: 0, potato: 0, strawberry: 0,
    crucian: 0, koi: 0, egg: 0,
    turnipChip: 0, potatoCake: 0, jam: 0
  },
  selectedSeed: 'turnip',
  tool: 'hand',
  quests: { plant: 0, harvest: 0, sell: 0 },
  questTargets: { plant: 3, harvest: 3, sell: 30 }
};

const keys = { w: false, a: false, s: false, d: false };
const KEYMAP = {
  KeyW: 'w', KeyS: 's', KeyA: 'a', KeyD: 'd',
  ArrowUp: 'w', ArrowDown: 's', ArrowLeft: 'a', ArrowRight: 'd'
};

/* =========================================================
   UI 引用
   ========================================================= */
const $ = id => document.getElementById(id);
const ui = {
  seasonDay: $('seasonDay'),
  clock: $('clock'),
  gold: $('gold'),
  energyFill: $('energyFill'),
  seedName: $('seedName'),
  seedCount: $('seedCount'),
  prompt: $('prompt'),
  promptText: $('promptText'),
  toast: $('toast'),
  fade: $('fade'),
  start: $('start'),
  shop: $('shop'),
  shopGold: $('shopGold'),
  buyList: $('buyList'),
  sellList: $('sellList'),
  bag: $('bag'),
  bagList: $('bagList'),
  qPlant: $('qPlant'),
  qHarvest: $('qHarvest'),
  qSell: $('qSell'),
  questDone: $('questDone'),
  npcQuests: $('npcQuests'),
  npcQuestDone: $('npcQuestDone'),
  sunIcon: document.querySelector('.date-line .sun'),
  dlg: $('dialogue'),
  dlgName: $('dlgName'),
  dlgRole: $('dlgRole'),
  dlgAvatar: $('dlgAvatar'),
  dlgText: $('dlgText'),
  dlgOptions: $('dlgOptions'),
  dlgTip: $('dlgTip'),
  fishing: $('fishing'),
  fishStatus: $('fishStatus'),
  fishZone: $('fishZone'),
  fishMarker: $('fishMarker'),
  fishCatch: $('fishCatch'),
  craft: $('craft'),
  craftList: $('craftList'),
  craftGold: $('craftGold')
};

let toastTimer = null;
function toast(text) {
  ui.toast.textContent = text;
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 1800);
}

function fmtTime() {
  const h = Math.floor(state.minutes / 60) % 24;
  const m = Math.floor(state.minutes % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function periodKey() {
  const h = state.minutes / 60;
  if (h < 6.4) return 'dawn';
  if (h < 18) return 'day';
  if (h < 20.2) return 'dusk';
  return 'night';
}

function periodLabel() {
  return { dawn: '黎明', day: '晴朗', dusk: '黄昏', night: '夜晚' }[periodKey()];
}

function updateHUD() {
  ui.seasonDay.textContent = `春 · 第 ${state.day} 天`;
  ui.clock.textContent = `${fmtTime()} · ${periodLabel()}`;
  if (ui.sunIcon) ui.sunIcon.textContent = periodKey() === 'night' ? '🌙' : periodKey() === 'dusk' ? '🌇' : '☀';
  ui.gold.textContent = state.gold;
  ui.shopGold.textContent = state.gold;
  ui.craftGold.textContent = state.gold;
  ui.energyFill.style.width = `${(state.energy / state.maxEnergy) * 100}%`;
  ui.seedName.textContent = CROPS[state.selectedSeed].seedName;
  ui.seedCount.textContent = state.seeds[state.selectedSeed];

  const q = state.quests, t = state.questTargets;
  ui.qPlant.textContent = `${Math.min(q.plant, t.plant)}/${t.plant}`;
  ui.qHarvest.textContent = `${Math.min(q.harvest, t.harvest)}/${t.harvest}`;
  ui.qSell.textContent = `${Math.min(q.sell, t.sell)}/${t.sell}`;

  const done = [
    q.plant >= t.plant,
    q.harvest >= t.harvest,
    q.sell >= t.sell
  ].filter(Boolean).length;
  ui.questDone.textContent = `${done}/3`;

  document.querySelectorAll('.quest li[data-quest]').forEach(li => {
    const k = li.dataset.quest;
    const map = { plant: [q.plant, t.plant], harvest: [q.harvest, t.harvest], sell: [q.sell, t.sell] };
    li.classList.toggle('done', map[k][0] >= map[k][1]);
  });

  document.querySelectorAll('.tool').forEach(b => {
    b.classList.toggle('active', b.dataset.tool === state.tool);
  });

  renderNpcQuests();
}

/* =========================================================
   交互
   ========================================================= */
const highlight = new THREE.Mesh(
  new THREE.TorusGeometry(1.15, 0.07, 8, 32),
  new THREE.MeshBasicMaterial({ color: 0xFFF6D8, transparent: true, opacity: 0.9 })
);
highlight.rotation.x = -Math.PI / 2;
highlight.position.y = 0.24;
highlight.visible = false;
scene.add(highlight);

const targets = [];

// 农田目标
plots.forEach(p => targets.push({ type: 'plot', plot: p, x: p.x, z: p.z, radius: 1.5 }));
// 商店
targets.push({ type: 'shop', x: shopPos.x, z: shopPos.z + 4.3, radius: 3.0 });
// 小屋
targets.push({ type: 'house', x: housePos.x, z: housePos.z + 3.9, radius: 2.6 });

let currentTarget = null;

function findTarget() {
  let best = null;
  let bestDist = Infinity;
  for (const t of targets) {
    const dx = player.position.x - t.x;
    const dz = player.position.z - t.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < t.radius + 0.9 && d < bestDist) {
      bestDist = d;
      best = t;
    }
  }
  return best;
}

function promptFor(t) {
  if (!t) return null;
  if (t.type === 'npc') return `${t.npc.name} · 交谈`;
  if (t.type === 'workshop') return '使用工坊加工作物';
  if (t.type === 'fish') return state.energy < 2 ? '体力不足，钓不动了' : '在桥边抛竿钓鱼';
  if (t.type === 'chicken') {
    const c = t.chicken;
    if (c.egg) return `从 ${c.name} 那里捡鸡蛋`;
    if (!c.fed) return `喂食 ${c.name}`;
    if (!c.pet) return `摸摸 ${c.name}`;
    return `${c.name} 今天很满足`;
  }
  if (t.type === 'shop') return '打开商店';
  if (t.type === 'house') return '回家睡觉';
  const p = t.plot;
  if (!p.crop) {
    const cfg = CROPS[state.selectedSeed];
    return state.seeds[state.selectedSeed] > 0
      ? `播种 ${cfg.name}（剩 ${state.seeds[state.selectedSeed]}）`
      : `${cfg.seedName}不足`;
  }
  if (p.crop.stage >= CROPS[p.crop.type].days) return `收获 ${CROPS[p.crop.type].name}`;
  if (!p.crop.watered) return `浇水 ${CROPS[p.crop.type].name}（${p.crop.stage}/${CROPS[p.crop.type].days}天）`;
  return `${CROPS[p.crop.type].name} 今天已浇水`;
}

function useEnergy(n) {
  if (state.energy < n) {
    toast('体力不够了，回家睡一觉吧 🌙');
    return false;
  }
  state.energy -= n;
  updateHUD();
  return true;
}

/* ---------------- 音频：程序化音效 + 背景音乐 ---------------- */
let audioCtx = null;
let audioMaster = null;
let audioMuted = false;

function getAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (_) {}
  return audioCtx;
}

function getMaster() {
  const ctx = getAudio();
  if (!ctx) return null;
  if (!audioMaster) {
    audioMaster = ctx.createGain();
    audioMaster.gain.value = audioMuted ? 0 : 1;
    audioMaster.connect(ctx.destination);
  }
  return audioMaster;
}

function sfx(freq = 440, dur = 0.09, type = 'sine', vol = 0.05) {
  try {
    const ctx = getAudio();
    const master = getMaster();
    if (!ctx || !master) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    o.connect(g);
    g.connect(master);
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.start();
    o.stop(ctx.currentTime + dur);
  } catch (_) {}
}

/* 背景音乐：优先循环播放 assets/bgm.mp3，缺失时退回程序化五声音阶 */
const bgm = { timer: null, step: 0, started: false, file: null };
const BGM_MELODY = [523.25, 587.33, 659.25, 783.99, 880, 783.99, 659.25, 587.33, 523.25, 440, 523.25, 659.25];
const BGM_BASS = [130.81, 174.61, 196.0, 146.83];

function playPad(freq, t0, dur, vol) {
  const ctx = getAudio(), master = getMaster();
  if (!ctx || !master) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  g.connect(master);
  o.start(t0);
  o.stop(t0 + dur);
}

function startBGM() {
  if (bgm.started) return;
  bgm.started = true;
  startProceduralBGM();
  loadBGMFile();
}

/* 背景音乐文件路径：把乐曲放到 assets/bgm.mp3 后填 'assets/bgm.mp3' 即可启用；留空则用程序化 BGM */
const BGM_SRC = 'assets/bgm.mp3';

/* 若 BGM_SRC 有效，则循环播放并停用程序化 BGM */
async function loadBGMFile() {
  if (!BGM_SRC) return;
  try {
    const r = await fetch(BGM_SRC, { method: 'HEAD' });
    if (!r.ok) return;
    const a = new Audio(BGM_SRC);
    a.loop = true;
    a.volume = 0.55;
    a.muted = audioMuted;
    a.addEventListener('canplay', () => {
      if (bgm.timer) { clearInterval(bgm.timer); bgm.timer = null; }
      a.play().catch(() => {});
    });
    a.load();
    bgm.file = a;
  } catch (_) {}
}

function startProceduralBGM() {
  const ctx = getAudio();
  if (!ctx || bgm.timer) return;
  bgm.timer = setInterval(() => {
    if (document.hidden) return;
    const t0 = ctx.currentTime + 0.05;
    const note = BGM_MELODY[bgm.step % BGM_MELODY.length];
    playPad(note, t0, 1.6, 0.022);
    playPad(note * 2, t0 + 0.18, 1.2, 0.008);
    if (bgm.step % 3 === 0) {
      const bass = BGM_BASS[(bgm.step / 3) % BGM_BASS.length];
      playPad(bass, t0, 2.4, 0.02);
    }
    bgm.step++;
  }, 900);
}

function toggleMute() {
  audioMuted = !audioMuted;
  if (audioMaster) audioMaster.gain.value = audioMuted ? 0 : 1;
  if (bgm.file) bgm.file.muted = audioMuted;
  const btn = document.getElementById('audioBtn');
  if (btn) {
    btn.textContent = audioMuted ? '🔇 已静音' : '🔊 音乐';
    btn.classList.toggle('muted', audioMuted);
  }
  toast(audioMuted ? '声音已关闭' : '声音已开启');
}

function interact() {
  if (!state.running || state.paused || state.fading) return;
  interactWith(currentTarget);
}

function interactWith(t) {
  if (!t) return;

  if (t.type === 'npc') { startDialogue(t.npc); return; }
  if (t.type === 'workshop') { openCraft(); return; }
  if (t.type === 'fish') { startFishing(); return; }
  if (t.type === 'chicken') { interactChicken(t.chicken); return; }

  if (t.type === 'shop') {
    if (vr.active || simVR.active) openVRShop();
    else openShop();
    return;
  }
  if (t.type === 'house') {
    sleep();
    return;
  }

  const p = t.plot;

  // 已成熟 → 收获
  if (p.crop && p.crop.stage >= CROPS[p.crop.type].days) {
    if (state.tool === 'seed' || state.tool === 'water') {
      toast('这是成熟的作物，换成收获工具或空手吧');
      return;
    }
    if (!useEnergy(2)) return;
    const cfg = CROPS[p.crop.type];
    state.bag[p.crop.type]++;
    state.quests.harvest++;
    p.crop = null;
    p.cropGroup && scene.remove(p.cropGroup);
    p.cropGroup = null;
    p.soilMat.color.setHex(C.soil);
    sfx(660, 0.1, 'triangle');
    setTimeout(() => sfx(880, 0.1, 'triangle'), 90);
    toast(`收获 ${cfg.name} ×1 ${cfg.icon}`);
    updateHUD();
    return;
  }

  // 有作物未成熟 → 浇水
  if (p.crop) {
    if (state.tool === 'seed') { toast('这里已经种下作物了'); return; }
    if (p.crop.watered) { toast('今天已经浇过水了 💧'); return; }
    if (!useEnergy(1)) return;
    p.crop.watered = true;
    p.soilMat.color.setHex(C.soilWet);
    sfx(520, 0.12, 'sine');
    toast(`浇水完成，${CROPS[p.crop.type].name} 明天会长大`);
    return;
  }

  // 空地 → 播种
  if (state.tool === 'water') { toast('这里还没有作物'); return; }
  if (state.tool === 'harvest') { toast('这里还没有成熟的作物'); return; }

  const seedKey = state.selectedSeed;
  const cfg = CROPS[seedKey];
  if (state.seeds[seedKey] <= 0) {
    toast(`${cfg.seedName}用完了，去集市买一些吧`);
    return;
  }
  if (!useEnergy(3)) return;

  state.seeds[seedKey]--;
  p.crop = { type: seedKey, stage: 1, watered: false };
  refreshCrop(p);
  state.quests.plant++;
  sfx(440, 0.09, 'triangle');
  toast(`播下 ${cfg.name} 种子 🌱`);
  updateHUD();
}

/* ---------- 商店 ---------- */
function openShop() {
  state.paused = true;
  renderShop();
  ui.shop.classList.remove('hidden');
}

function closeShop() {
  state.paused = false;
  ui.shop.classList.add('hidden');
}

function renderShop() {
  ui.buyList.innerHTML = '';
  Object.values(CROPS).forEach(cfg => {
    const el = document.createElement('div');
    el.className = 'shop-item';
    el.innerHTML = `
      <div class="sname"><i>${cfg.icon}</i>
        <div><b>${cfg.seedName}</b><small>${cfg.buy} 金币 · ${cfg.days} 天成熟</small></div>
      </div>
      <button data-buy="${cfg.key}">购买</button>`;
    ui.buyList.appendChild(el);
  });

  ui.sellList.innerHTML = '';
  let total = 0;
  Object.keys(GOODS).forEach(key => {
    const cfg = GOODS[key];
    const n = state.bag[key] || 0;
    total += n * cfg.sell;
    const el = document.createElement('div');
    el.className = 'shop-item';
    el.innerHTML = `
      <div class="sname"><i>${cfg.icon}</i>
        <div><b>${cfg.name} ×${n}</b><small>单价 ${cfg.sell} 金币</small></div>
      </div>
      <button class="sell" data-sell="${key}" ${n ? '' : 'disabled'}>卖出</button>`;
    ui.sellList.appendChild(el);
  });
  if (total === 0) {
    const el = document.createElement('div');
    el.className = 'empty';
    el.textContent = '还没有可出售的东西，先去农田或河边看看';
    ui.sellList.appendChild(el);
  }
  ui.shopGold.textContent = state.gold;
}

ui.buyList.addEventListener('click', e => {
  const btn = e.target.closest('[data-buy]');
  if (!btn) return;
  const key = btn.dataset.buy;
  const cfg = CROPS[key];
  if (state.gold < cfg.buy) { toast('金币不够啦'); return; }
  state.gold -= cfg.buy;
  state.seeds[key]++;
  sfx(700, 0.08, 'sine');
  updateHUD();
  renderShop();
});

ui.sellList.addEventListener('click', e => {
  const btn = e.target.closest('[data-sell]');
  if (!btn) return;
  sellCrop(btn.dataset.sell);
});

$('sellAll').addEventListener('click', () => {
  let any = false;
  Object.keys(CROPS).forEach(k => {
    if (state.bag[k] > 0) { sellCrop(k, true); any = true; }
  });
  if (!any) toast('背包里没有作物');
  renderShop();
});

function sellCrop(key, silent) {
  const n = state.bag[key];
  if (!n) return;
  const cfg = GOODS[key];
  const income = n * cfg.sell;
  state.gold += income;
  state.quests.sell += income;
  state.bag[key] = 0;
  sfx(880, 0.08, 'sine');
  setTimeout(() => sfx(1100, 0.09, 'sine'), 70);
  if (!silent) toast(`卖出 ${cfg.name} ×${n}，+${income} 金币`);
  updateHUD();
  renderShop();
}

$('shopClose').addEventListener('click', closeShop);
ui.shop.addEventListener('click', e => {
  if (e.target === ui.shop) closeShop();
});

/* ---------- 背包 ---------- */
function openBag() {
  state.paused = true;
  const rows = [];
  Object.keys(GOODS).forEach(key => {
    const cfg = GOODS[key];
    const n = state.bag[key] || 0;
    rows.push(`<div class="shop-item">
      <div class="sname"><i>${cfg.icon}</i><div><b>${cfg.name}</b><small>售价 ${cfg.sell} 金币</small></div></div>
      <b>×${n}</b></div>`);
  });
  Object.values(CROPS).forEach(cfg => {
    rows.push(`<div class="shop-item">
      <div class="sname"><i>🌱</i><div><b>${cfg.seedName}</b><small>可播种</small></div></div>
      <b>×${state.seeds[cfg.key]}</b></div>`);
  });
  ui.bagList.innerHTML = rows.join('');
  ui.bag.classList.remove('hidden');
}
function closeBag() {
  state.paused = false;
  ui.bag.classList.add('hidden');
}
$('bagClose').addEventListener('click', closeBag);
ui.bag.addEventListener('click', e => { if (e.target === ui.bag) closeBag(); });

/* ---------- 睡觉 ---------- */
function sleep() {
  if (state.fading) return;
  state.fading = true;
  ui.fade.classList.add('on');
  sfx(320, 0.3, 'sine', 0.04);

  setTimeout(() => {
    plots.forEach(p => {
      if (p.crop && p.crop.watered) {
        p.crop.stage = Math.min(p.crop.stage + 1, CROPS[p.crop.type].days);
      }
      if (p.crop) p.crop.watered = false;
      refreshCrop(p);
    });
    state.day++;
    state.minutes = 6 * 60;
    state.energy = state.maxEnergy;
    chickens.forEach(c => {
      if (c.fed) c.egg = true;
      c.fed = false;
      c.pet = false;
    });
    updateHUD();

    setTimeout(() => {
      ui.fade.classList.remove('on');
      toast(`第 ${state.day} 天 · 早安 ☀`);
      setTimeout(() => { state.fading = false; }, 650);
    }, 420);
  }, 780);
}

/* =========================================================
   输入
   ========================================================= */
window.addEventListener('keydown', e => {
  if (!state.running) return;

  // 对话中：E/空格 继续，数字键选项，Esc 关闭
  if (dlg.open) {
    if (e.code === 'Escape') { e.preventDefault(); closeDialogue(); }
    else if (e.code === 'KeyE' || e.code === 'Space') { e.preventDefault(); advanceDialogue(); }
    else if (/^Digit[1-3]$/.test(e.code)) { e.preventDefault(); pickDialogueOption(Number(e.code.slice(5)) - 1); }
    return;
  }

  // 钓鱼中：E/空格 提竿，Esc 收竿
  if (fishing.active) {
    if (e.code === 'Escape') { e.preventDefault(); endFishing(); }
    else if (e.code === 'KeyE' || e.code === 'Space') { e.preventDefault(); strikeFishing(); }
    return;
  }

  // 工坊中：数字键加工，Esc 关闭
  if (craft.open) {
    if (e.code === 'Escape') { e.preventDefault(); closeCraft(); }
    else if (/^Digit[1-3]$/.test(e.code)) { e.preventDefault(); craftRecipe(Number(e.code.slice(5)) - 1); }
    return;
  }

  if (KEYMAP[e.code]) {
    keys[KEYMAP[e.code]] = true;
    e.preventDefault();
  }

  if (e.code === 'KeyE') {
    e.preventDefault();
    interact();
  }

  if (e.code === 'KeyN') {
    const order = Object.keys(CROPS);
    const i = order.indexOf(state.selectedSeed);
    state.selectedSeed = order[(i + 1) % order.length];
    updateHUD();
    toast(`切换到 ${CROPS[state.selectedSeed].seedName}`);
  }

  if (e.code === 'KeyV') {
    e.preventDefault();
    toggleSimVR();
    return;
  }

  if (e.code === 'KeyM') {
    e.preventDefault();
    toggleMute();
    return;
  }

  if (e.code === 'Escape') {
    if (simVR.active) exitSimVR();
    else if (!ui.shop.classList.contains('hidden')) closeShop();
    else if (!ui.bag.classList.contains('hidden')) closeBag();
    else if (!helpEl.classList.contains('hidden')) closeHelp();
    else if (!comfortEl.classList.contains('hidden')) closeComfort();
  }

  if (e.code === 'F1') {
    e.preventDefault();
    togglePerf();
  }

  const toolMap = { Digit1: 'hand', Digit2: 'seed', Digit3: 'water', Digit4: 'harvest', Digit5: 'bag' };
  if (toolMap[e.code]) {
    const t = toolMap[e.code];
    if (t === 'bag') { openBag(); return; }
    state.tool = t;
    updateHUD();
  }
});

window.addEventListener('keyup', e => {
  if (KEYMAP[e.code]) keys[KEYMAP[e.code]] = false;
});

window.addEventListener('blur', () => {
  keys.w = keys.a = keys.s = keys.d = false;
  dragging = false;
});

document.querySelectorAll('.tool').forEach(btn => {
  btn.addEventListener('click', () => {
    const t = btn.dataset.tool;
    if (t === 'bag') { openBag(); return; }
    state.tool = t;
    updateHUD();
  });
});

/* =========================================================
   移动与碰撞
   ========================================================= */
const WALK_SPEED = 7.0;
const BOUNDS = { x: 21.5, z: 19.5 };
const colliders = [
  { x: housePos.x, z: housePos.z, w: 8.4, d: 6.6 },
  { x: shopPos.x, z: shopPos.z, w: 7.9, d: 6.6 },
  { x: 0, z: -8, w: 6.8, d: 6.8, round: 3.4 }
];

let walkPhase = 0;
let moving = false;

function updatePlayer(dt) {
  const fx = -Math.sin(cam.yaw);
  const fz = -Math.cos(cam.yaw);
  const rx = Math.cos(cam.yaw);
  const rz = -Math.sin(cam.yaw);

  let vx = 0, vz = 0;
  if (keys.w) { vx += fx; vz += fz; }
  if (keys.s) { vx -= fx; vz -= fz; }
  if (keys.d) { vx += rx; vz += rz; }
  if (keys.a) { vx -= rx; vz -= rz; }

  const len = Math.hypot(vx, vz);
  moving = len > 0.001;

  if (moving) {
    vx /= len;
    vz /= len;
    let nx = player.position.x + vx * WALK_SPEED * dt;
    let nz = player.position.z + vz * WALK_SPEED * dt;

    // 河流阻挡（木桥可通过）
    if (nx > 15.6 && nx < 21.4) {
      const onBridge = nz > 6.2 && nz < 9.8;
      if (!onBridge) {
        nx = player.position.x;
      }
    }

    // 建筑碰撞
    for (const c of colliders) {
      if (c.round) {
        const dx = nx - c.x, dz = nz - c.z;
        const d = Math.hypot(dx, dz);
        if (d < c.round) {
          nx = c.x + (dx / d) * c.round;
          nz = c.z + (dz / d) * c.round;
        }
      } else {
        const hw = c.w / 2, hd = c.d / 2;
        if (nx > c.x - hw && nx < c.x + hw && nz > c.z - hd && nz < c.z + hd) {
          // 从最近的一条边推出
          const left = Math.abs(nx - (c.x - hw));
          const right = Math.abs((c.x + hw) - nx);
          const top = Math.abs(nz - (c.z - hd));
          const bottom = Math.abs((c.z + hd) - nz);
          const m = Math.min(left, right, top, bottom);
          if (m === left) nx = c.x - hw;
          else if (m === right) nx = c.x + hw;
          else if (m === top) nz = c.z - hd;
          else nz = c.z + hd;
        }
      }
    }

    // 边界
    nx = Math.max(-BOUNDS.x, Math.min(BOUNDS.x, nx));
    nz = Math.max(-BOUNDS.z, Math.min(BOUNDS.z, nz));

    player.position.x = nx;
    player.position.z = nz;

    // 朝向
    const targetAngle = Math.atan2(vx, vz);
    let diff = targetAngle - player.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    player.rotation.y += diff * Math.min(1, dt * 12);

    // 走路摆动
    walkPhase += dt * 11;
    const swing = Math.sin(walkPhase) * 0.55;
    playerParts.legL.rotation.x = swing;
    playerParts.legR.rotation.x = -swing;
    playerParts.armL.rotation.x = -swing * 0.8;
    playerParts.armR.rotation.x = swing * 0.8;
    player.position.y = Math.abs(Math.sin(walkPhase)) * 0.04;
  } else {
    playerParts.legL.rotation.x *= 0.8;
    playerParts.legR.rotation.x *= 0.8;
    playerParts.armL.rotation.x *= 0.8;
    playerParts.armR.rotation.x *= 0.8;
    player.position.y *= 0.8;
  }

  playerShadow.position.set(player.position.x, 0.02, player.position.z);
}

function updateCamera(dt) {
  const cp = Math.cos(cam.pitch);
  const dx = Math.sin(cam.yaw) * cp * cam.dist;
  const dz = Math.cos(cam.yaw) * cp * cam.dist;
  const dy = Math.sin(cam.pitch) * cam.dist;

  const target = new THREE.Vector3(player.position.x, player.position.y + 1.1, player.position.z);
  const desired = new THREE.Vector3(player.position.x + dx, dy, player.position.z + dz);

  camera.position.lerp(desired, Math.min(1, dt * 8));
  camera.lookAt(target);
  sun.position.set(player.position.x + 18, 30, player.position.z + 14);
  sun.target.position.copy(player.position);
  sun.target.updateMatrixWorld();
}
scene.add(sun.target);

/* =========================================================
   WebXR：手柄射线 / 扳机交互 / 瞬移 / 摇杆移动 / 瞬转 / 触觉反馈
   ========================================================= */
const vr = {
  active: false,
  controllers: [],
  raycaster: new THREE.Raycaster(),
  targets: [],
  snapLocked: false,
  latchA: false,
  latchB: false,
  latchGrip: false,
  panel: null,
  panelCtx: null,
  panelTex: null,
  panelTick: 0
};

/* --- 远程交互代理（商店柜台 / 家门） --- */
function makeProxy(x, y, z, w, h, d, target) {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  m.position.set(x, y, z);
  m.userData.target = target;
  scene.add(m);
  return m;
}

const shopProxy = makeProxy(
  shopPos.x, 1.4, shopPos.z + 4.6, 6, 2.8, 2.4,
  { type: 'shop', x: shopPos.x, z: shopPos.z + 4.3, radius: 3 }
);
const houseProxy = makeProxy(
  housePos.x, 1.3, housePos.z + 4.0, 3.4, 2.6, 1.8,
  { type: 'house', x: housePos.x, z: housePos.z + 3.9, radius: 2.6 }
);

vr.targets = plots.map(p => p.soil).concat([shopProxy, houseProxy]);

/* --- VR 舒适设置（本地保存，立即生效） --- */
const VR_DEFAULTS = {
  locomotion: 'smooth', // smooth = 摇杆行走 + 瞬移；teleport = 仅瞬移
  turn: 30,             // 分段转向角度
  speed: 3.6,           // 米 / 秒
  vignette: true,       // 移动时边缘遮罩，缓解眩晕
  ray: 9,               // 手柄射线长度
  shadow: 1024          // VR 内阴影贴图分辨率
};

let vrSettings = { ...VR_DEFAULTS };
try {
  const saved = JSON.parse(localStorage.getItem('qh_vr_settings') || 'null');
  if (saved && typeof saved === 'object') vrSettings = { ...VR_DEFAULTS, ...saved };
} catch (_) {}

function saveVRSettings() {
  try { localStorage.setItem('qh_vr_settings', JSON.stringify(vrSettings)); } catch (_) {}
}

function applyVRSettings() {
  for (const c of vr.controllers) {
    const line = c.getObjectByName('ray');
    if (line) line.scale.z = vrSettings.ray;
  }
}

/* --- 瞬移落点指示环 --- */
const teleportMarker = new THREE.Mesh(
  new THREE.RingGeometry(0.3, 0.42, 32),
  new THREE.MeshBasicMaterial({
    color: 0xA8E88C, transparent: true, opacity: 0.9,
    depthTest: false, depthWrite: false, side: THREE.DoubleSide
  })
);
teleportMarker.rotation.x = -Math.PI / 2;
teleportMarker.position.y = 0.04;
teleportMarker.renderOrder = 15;
teleportMarker.visible = false;
scene.add(teleportMarker);

/* --- 移动遮罩（固定在相机前的渐晕层） --- */
const vignette = (() => {
  const size = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(size / 2, size / 2, size * 0.22, size / 2, size / 2, size * 0.5);
  g.addColorStop(0, 'rgba(40,30,20,0)');
  g.addColorStop(0.7, 'rgba(40,30,20,0.18)');
  g.addColorStop(1, 'rgba(40,30,20,0.92)');
  c.fillStyle = g;
  c.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(cv);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(1.0, 0.78),
    new THREE.MeshBasicMaterial({
      map: tex, transparent: true, opacity: 0,
      depthTest: false, depthWrite: false
    })
  );
  m.position.set(0, 0, -0.45);
  m.renderOrder = 30;
  m.visible = false;
  camera.add(m);
  return m;
})();

let vignetteAlpha = 0;
function updateVignette(dt, target) {
  vignetteAlpha += (target - vignetteAlpha) * Math.min(1, dt * 7);
  if (!vrSettings.vignette) vignetteAlpha = 0;
  vignette.material.opacity = vignetteAlpha;
  vignette.visible = vignetteAlpha > 0.01;
}

/* --- 阴影质量（VR 内降低一档，退出恢复） --- */
function setShadowQuality(size) {
  if (sun.shadow.mapSize.x === size) return;
  sun.shadow.mapSize.set(size, size);
  if (sun.shadow.map) {
    sun.shadow.map.dispose();
    sun.shadow.map = null;
  }
}

/* --- 手柄 + 射线可视化 --- */
function setupControllers() {
  for (let i = 0; i < 2; i++) {
    const controller = renderer.xr.getController(i);
    controller.userData.index = i;

    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -1)
    ]);
    const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({
      color: 0xFFF3C4, transparent: true, opacity: 0.9
    }));
    line.name = 'ray';
    line.scale.z = vrSettings.ray;
    controller.add(line);

    controller.addEventListener('selectstart', () => onVRSelect(controller));
    scene.add(controller);
    vr.controllers.push(controller);
  }
  applyVRSettings();
}
setupControllers();

/* 手柄模型（加载失败不影响运行） */
(async () => {
  try {
    const { XRControllerModelFactory } = await import('three/addons/webxr/XRControllerModelFactory.js');
    const factory = new XRControllerModelFactory();
    for (let i = 0; i < 2; i++) {
      const grip = renderer.xr.getControllerGrip(i);
      grip.add(factory.createControllerModel(grip));
      scene.add(grip);
    }
  } catch (e) {
    console.warn('手柄模型加载失败，使用射线代替', e);
  }
})();

/* --- 进入 / 退出 VR --- */
renderer.xr.addEventListener('sessionstart', () => {
  vr.active = true;
  player.visible = false;
  playerShadow.visible = false;
  xrRig.position.set(player.position.x, 0, player.position.z);
  xrRig.rotation.y = 0;
  camera.position.set(0, 0, 0);
  if (vr.panel) vr.panel.visible = true;

  // 头显性能档位
  setShadowQuality(vrSettings.shadow);
  applyVRSettings();

  // 关掉桌面端弹窗，避免状态互相干扰
  if (!ui.shop.classList.contains('hidden')) closeShop();
  if (!ui.bag.classList.contains('hidden')) closeBag();
  ui.start.classList.add('hidden');
  state.running = true;
  state.paused = false;

  drawVRPanel();
  toast('VR 模式：手柄射线对准农田按扳机交互；指向地面按扳机瞬移');
});

renderer.xr.addEventListener('sessionend', () => {
  vr.active = false;
  player.visible = true;
  playerShadow.visible = true;
  xrRig.position.set(0, 0, 0);
  xrRig.rotation.y = 0;
  if (vrShop.open) closeVRShop();
  if (vr.panel) vr.panel.visible = false;
  teleportMarker.visible = false;
  vignette.visible = false;
  vignetteAlpha = 0;
  setShadowQuality(2048);
  const cp = Math.cos(cam.pitch);
  camera.position.set(
    player.position.x + Math.sin(cam.yaw) * cp * cam.dist,
    Math.sin(cam.pitch) * cam.dist,
    player.position.z + Math.cos(cam.yaw) * cp * cam.dist
  );
  camera.lookAt(player.position.x, 1.1, player.position.z);
});

/* --- 手柄射线 --- */
const _rayMatrix = new THREE.Matrix4();

function getControllerRay(controller) {
  _rayMatrix.identity().extractRotation(controller.matrixWorld);
  const ray = new THREE.Raycaster();
  ray.ray.origin.setFromMatrixPosition(controller.matrixWorld);
  ray.ray.direction.set(0, 0, -1).applyMatrix4(_rayMatrix);
  ray.far = vrSettings.ray;
  return ray;
}

function pulse(controllerIndex, intensity = 0.7, ms = 60) {
  try {
    const session = renderer.xr.getSession();
    if (!session) return;
    const src = session.inputSources[controllerIndex];
    const act = src && src.gamepad && src.gamepad.hapticActuators && src.gamepad.hapticActuators[0];
    if (act && act.pulse) act.pulse(intensity, ms);
  } catch (_) {}
}

function onVRSelect(controller) {
  if (!state.running || state.fading) return;

  const ray = getControllerRay(controller);

  // 对话 / 钓鱼 / 工坊优先
  if (dlg.open) {
    const hits = ray.intersectObjects(dlgPanel.hits, false);
    if (hits.length && hits[0].object.userData.pick) handleDialoguePick(hits[0].object.userData.pick);
    else advanceDialogue();
    pulse(controller.userData.index);
    return;
  }
  if (fishing.active) {
    strikeFishing();
    pulse(controller.userData.index);
    return;
  }
  if (craft.open) {
    const hits = ray.intersectObjects(craftPanel.hits, false);
    if (hits.length && hits[0].object.userData.pick) handleCraftPick(hits[0].object.userData.pick);
    pulse(controller.userData.index);
    return;
  }

  // 优先命中世界空间商店面板
  if (vrShop.open) {
    const shopHits = ray.intersectObjects(vrShop.hits, false);
    if (shopHits.length > 0) {
      vrShopAction(shopHits[0].object.userData.vrShop);
      pulse(controller.userData.index);
      return;
    }
  }

  const hits = ray.intersectObjects(vr.targets, false);

  if (hits.length > 0) {
    const obj = hits[0].object;
    let target = obj.userData.target;
    if (obj.userData.plot) {
      const p = obj.userData.plot;
      target = { type: 'plot', plot: p, x: p.x, z: p.z, radius: 1.5 };
    }
    if (target) {
      interactWith(target);
      pulse(controller.userData.index);
      return;
    }
  }

  // 未命中交互物 → 指向地面则瞬移
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const point = new THREE.Vector3();
  if (ray.ray.intersectPlane(groundPlane, point)) {
    if (canStandAt(point.x, point.z)) {
      xrRig.position.set(point.x, 0, point.z);
      player.position.set(point.x, 0, point.z);
      playerShadow.position.set(point.x, 0.02, point.z);
      pulse(controller.userData.index, 0.35, 40);
    } else {
      toast('那边过不去，换一个落点吧');
    }
  }
}

/* --- 摇杆移动 / 瞬转 / 按键 --- */
const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function updateXR(dt) {
  const session = renderer.xr.getSession();
  if (!session) return;

  let movingAmount = 0;

  // 射线悬停高亮 + 瞬移落点环
  for (const ctrl of vr.controllers) {
    const rayLine = ctrl.getObjectByName('ray');
    if (!rayLine) continue;
    const ray = getControllerRay(ctrl);
    const onShop = vrShop.open && ray.intersectObjects(vrShop.hits, false).length > 0;
    const onWorld = ray.intersectObjects(vr.targets, false).length > 0;
    const hover = onShop || onWorld;
    rayLine.material.color.setHex(hover ? 0xA8E88C : 0xFFF3C4);

    if (ctrl.userData.index === 1) {
      if (hover) {
        teleportMarker.visible = false;
      } else {
        const pt = new THREE.Vector3();
        if (ray.ray.intersectPlane(GROUND_PLANE, pt)) {
          const ok = canStandAt(pt.x, pt.z);
          teleportMarker.position.set(pt.x, 0.04, pt.z);
          teleportMarker.material.color.setHex(ok ? 0xA8E88C : 0xF3A6A0);
          teleportMarker.visible = true;
        } else {
          teleportMarker.visible = false;
        }
      }
    }
  }

  for (const src of session.inputSources) {
    const gp = src.gamepad;
    if (!gp || !gp.axes) continue;

    // 按键：A/X 切工具，B/Y 换种子，握把 开关集市
    const bA = !!(gp.buttons[4] && gp.buttons[4].pressed);
    const bB = !!(gp.buttons[5] && gp.buttons[5].pressed);
    const bGrip = !!(gp.buttons[1] && gp.buttons[1].pressed);

    if (bA && !vr.latchA) cycleVRTool();
    if (bB && !vr.latchB) cycleVRSeed();
    if (bGrip && !vr.latchGrip) {
      if (vrShop.open) closeVRShop();
      else if (Math.hypot(player.position.x - shopPos.x, player.position.z - (shopPos.z + 4.3)) < 9) openVRShop();
    }
    vr.latchA = bA;
    vr.latchB = bB;
    vr.latchGrip = bGrip;

    const ax = gp.axes[0] || 0;
    const ay = gp.axes[1] || 0;

    if (src.handedness === 'left') {
      // 仅瞬移模式：忽略摇杆行走
      if (vrSettings.locomotion === 'teleport') continue;
      if (Math.abs(ax) < 0.15 && Math.abs(ay) < 0.15) continue;
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      dir.y = 0;
      if (dir.lengthSq() < 1e-5) dir.set(0, 0, -1);
      dir.normalize();
      const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
      const move = new THREE.Vector3()
        .addScaledVector(dir, -ay)
        .addScaledVector(right, ax);
      if (move.lengthSq() < 1e-5) continue;
      move.normalize().multiplyScalar(vrSettings.speed * dt);

      const nx = xrRig.position.x + move.x;
      const nz = xrRig.position.z + move.z;
      if (canStandAt(nx, nz)) {
        xrRig.position.x = nx;
        xrRig.position.z = nz;
        player.position.set(nx, 0, nz);
        playerShadow.position.set(nx, 0.02, nz);
        movingAmount = 1;
      }
    } else {
      const turn = gp.axes.length > 3 ? gp.axes[2] : 0;
      if (Math.abs(turn) > 0.7) {
        if (!vr.snapLocked) {
          xrRig.rotation.y -= Math.sign(turn) * vrSettings.turn * Math.PI / 180;
          vr.snapLocked = true;
          pulse(1, 0.3, 30);
        }
      } else if (Math.abs(turn) < 0.25) {
        vr.snapLocked = false;
      }
    }
  }

  updateVignette(dt, movingAmount * 0.55);
}

/* --- VR 内切换工具 / 种子 --- */
const TOOL_ORDER = ['hand', 'seed', 'water', 'harvest'];
const TOOL_LABEL = { hand: '互动', seed: '播种', water: '浇水', harvest: '收获' };

function cycleVRTool() {
  const i = TOOL_ORDER.indexOf(state.tool);
  state.tool = TOOL_ORDER[(i + 1) % TOOL_ORDER.length];
  sfx(600, 0.07, 'sine');
  updateHUD();
  drawVRPanel();
  toast(`切换到 ${TOOL_LABEL[state.tool]}`);
}

function cycleVRSeed() {
  const order = Object.keys(CROPS);
  const i = order.indexOf(state.selectedSeed);
  state.selectedSeed = order[(i + 1) % order.length];
  sfx(720, 0.06, 'sine');
  updateHUD();
  drawVRPanel();
  toast(`种子：${CROPS[state.selectedSeed].seedName}`);
}

function canStandAt(x, z) {
  if (x < -BOUNDS.x || x > BOUNDS.x || z < -BOUNDS.z || z > BOUNDS.z) return false;
  if (x > 15.6 && x < 21.4 && !(z > 6.2 && z < 9.8)) return false;
  for (const c of colliders) {
    if (c.round) {
      if (Math.hypot(x - c.x, z - c.z) < c.round) return false;
    } else {
      const hw = c.w / 2, hd = c.d / 2;
      if (x > c.x - hw && x < c.x + hw && z > c.z - hd && z < c.z + hd) return false;
    }
  }
  return true;
}

/* --- 头戴 HUD 面板（世界空间 Canvas 纹理） --- */
function createVRPanel() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.44, 0.22),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false })
  );
  mesh.position.set(-0.26, -0.17, -0.62);
  mesh.rotation.z = 0.02;
  mesh.renderOrder = 20;
  mesh.visible = false;
  camera.add(mesh);

  vr.panel = mesh;
  vr.panelCtx = ctx;
  vr.panelTex = tex;
}
createVRPanel();

function drawVRPanel() {
  const c = vr.panelCtx;
  if (!c) return;
  const W = 512, H = 256;

  c.clearRect(0, 0, W, H);
  c.fillStyle = 'rgba(255,253,247,0.94)';
  c.beginPath();
  c.roundRect(4, 4, W - 8, H - 8, 26);
  c.fill();
  c.strokeStyle = 'rgba(150,125,95,0.25)';
  c.lineWidth = 3;
  c.stroke();

  c.fillStyle = '#6B8E4E';
  c.font = 'bold 34px "Microsoft YaHei", sans-serif';
  c.fillText('Farm Ville', 30, 56);

  c.fillStyle = '#5A4633';
  c.font = '24px "Microsoft YaHei", sans-serif';
  c.fillText(`春 · 第 ${state.day} 天    ${fmtTime()}`, 30, 100);

  c.fillStyle = '#B9862B';
  c.font = 'bold 26px "Microsoft YaHei", sans-serif';
  c.fillText(`金币 ${state.gold}`, 30, 146);

  c.fillStyle = '#7A9B57';
  c.font = '22px "Microsoft YaHei", sans-serif';
  c.fillText(`体力 ${state.energy}/${state.maxEnergy}`, 200, 146);

  const toolName = { hand: '互动', seed: '播种', water: '浇水', harvest: '收获' }[state.tool] || '互动';
  c.fillStyle = '#8A7358';
  c.font = '21px "Microsoft YaHei", sans-serif';
  c.fillText(`当前工具：${toolName}  ·  ${CROPS[state.selectedSeed].seedName} ×${state.seeds[state.selectedSeed]}`, 30, 188);

  c.fillStyle = '#A08A6C';
  c.font = '19px "Microsoft YaHei", sans-serif';
  c.fillText('扳机：对准农田交互 / 指向地面瞬移', 30, 224);

  vr.panelTex.needsUpdate = true;
}

/* =========================================================
   桌面 VR 模拟模式（无需头显，用键鼠体验 VR 第一人称交互）
   ========================================================= */
const simVR = {
  active: false,
  yaw: 0,
  pitch: -0.03,
  eye: 1.62,
  savedFov: 44,
  panelTick: 0,
  hands: null,
  raycaster: new THREE.Raycaster(),
  hintEl: document.getElementById('simhint'),
  crossEl: document.getElementById('crosshair')
};

function buildSimHands() {
  const g = new THREE.Group();
  const handMat = new THREE.MeshLambertMaterial({ color: 0xF3D9B6 });
  const cuffMat = new THREE.MeshLambertMaterial({ color: 0x8FBF6A });

  [-0.27, 0.27].forEach((x, i) => {
    const hand = new THREE.Group();

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.05, 10), cuffMat);
    cuff.rotation.z = Math.PI / 2.6;
    hand.add(cuff);

    const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.05, 4, 8), handMat);
    palm.rotation.z = Math.PI / 2.6;
    palm.position.set(0, -0.008, -0.02);
    hand.add(palm);

    const unit = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)
    ]);
    const rayLine = new THREE.Line(unit, new THREE.LineBasicMaterial({
      color: 0xFFF3C4, transparent: true, opacity: 0.55
    }));
    rayLine.scale.z = 2.6;
    hand.add(rayLine);
    hand.userData.ray = rayLine;

    hand.position.set(x, -0.3, -0.44);
    hand.rotation.set(-0.16, i === 0 ? 0.16 : -0.16, 0);
    g.add(hand);
  });

  g.visible = false;
  camera.add(g);
  return g;
}

function syncSimHud() {
  drawVRPanel();
  simVR.panelTick = 0;
}

function enterSimVR() {
  if (renderer.xr.isPresenting) { toast('已在头显中，无需模拟'); return; }
  if (state.fading) return;

  if (!ui.shop.classList.contains('hidden')) closeShop();
  if (!ui.bag.classList.contains('hidden')) closeBag();
  if (!helpEl.classList.contains('hidden')) closeHelp();
  if (!comfortEl.classList.contains('hidden')) closeComfort();
  ui.start.classList.add('hidden');

  simVR.active = true;
  simVR.yaw = cam.yaw;
  simVR.pitch = -0.03;
  simVR.savedFov = camera.fov;
  camera.fov = 76;
  camera.updateProjectionMatrix();
  camera.rotation.order = 'YXZ';

  player.visible = false;
  state.running = true;
  state.paused = false;

  if (!simVR.hands) simVR.hands = buildSimHands();
  simVR.hands.visible = true;

  // 模拟模式已有 DOM HUD，不再显示世界空间面板，避免遮挡视野
  vr.panel.visible = false;
  syncSimHud();

  simVR.hintEl.classList.remove('hidden');
  simVR.crossEl.classList.remove('hidden');
  document.getElementById('simvrBtn').classList.add('active');

  if (canvasEl.requestPointerLock) requestSimPointerLock();
  toast('已进入 VR 模拟：鼠标看、WASD 走、左键交互');
}

function requestSimPointerLock() {
  try {
    const p = canvasEl.requestPointerLock();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (_) {}
}

function exitSimVR() {
  if (!simVR.active) return;
  simVR.active = false;

  camera.fov = simVR.savedFov || 44;
  camera.updateProjectionMatrix();
  camera.rotation.set(0, 0, 0);

  player.visible = true;
  if (simVR.hands) simVR.hands.visible = false;
  vr.panel.visible = false;
  teleportMarker.visible = false;
  vignette.visible = false;
  vignetteAlpha = 0;

  simVR.hintEl.classList.add('hidden');
  simVR.crossEl.classList.add('hidden');
  simVR.crossEl.classList.remove('hit');
  document.getElementById('simvrBtn').classList.remove('active');

  if (document.pointerLockElement === canvasEl) document.exitPointerLock();

  cam.yaw = simVR.yaw;
  cam.pitch = 0.72;
  cam.dist = Math.max(cam.dist, 20);
  state.paused = false;
}

function toggleSimVR() {
  if (simVR.active) exitSimVR();
  else enterSimVR();
}

/* 准星指向的交互逻辑：与手柄扳机一致 */
function simVRSelect() {
  if (!simVR.active || !state.running || state.fading) return;

  if (dlg.open) { advanceDialogue(); return; }
  if (fishing.active) { strikeFishing(); return; }
  if (craft.open) { return; }

  const ray = simVR.raycaster;
  ray.setFromCamera({ x: 0, y: 0 }, camera);
  ray.far = vrSettings.ray;

  if (vrShop.open) {
    const shopHits = ray.intersectObjects(vrShop.hits, false);
    if (shopHits.length > 0) {
      vrShopAction(shopHits[0].object.userData.vrShop);
      return;
    }
  }

  const hits = ray.intersectObjects(vr.targets, false);
  if (hits.length > 0) {
    const obj = hits[0].object;
    let target = obj.userData.target;
    if (obj.userData.plot) {
      const p = obj.userData.plot;
      target = { type: 'plot', plot: p, x: p.x, z: p.z, radius: 1.5 };
    }
    if (target) {
      interactWith(target);
      return;
    }
  }

  const point = new THREE.Vector3();
  if (ray.ray.intersectPlane(GROUND_PLANE, point)) {
    if (canStandAt(point.x, point.z)) {
      player.position.set(point.x, 0, point.z);
      playerShadow.position.set(point.x, 0.02, point.z);
      sfx(520, 0.08, 'sine');
    } else {
      toast('那边过不去，换一个落点吧');
    }
  }
}

function updateSimVR(dt) {
  // 用现有移动逻辑（WASD + 碰撞），但相机改为第一人称
  cam.yaw = simVR.yaw;
  updatePlayer(dt);

  camera.position.set(player.position.x, simVR.eye, player.position.z);
  camera.rotation.set(simVR.pitch, simVR.yaw, 0, 'YXZ');

  sun.position.set(player.position.x + 18, 30, player.position.z + 14);
  sun.target.position.copy(player.position);
  sun.target.updateMatrixWorld();

  // 准星命中判定 + 落点环
  const ray = simVR.raycaster;
  ray.setFromCamera({ x: 0, y: 0 }, camera);
  ray.far = vrSettings.ray;

  const onShop = vrShop.open && ray.intersectObjects(vrShop.hits, false).length > 0;
  const onWorld = !onShop && ray.intersectObjects(vr.targets, false).length > 0;
  simVR.crossEl.classList.toggle('hit', onShop || onWorld);

  if (onShop || onWorld) {
    teleportMarker.visible = false;
  } else {
    const pt = new THREE.Vector3();
    if (ray.ray.intersectPlane(GROUND_PLANE, pt)) {
      const ok = canStandAt(pt.x, pt.z);
      teleportMarker.position.set(pt.x, 0.04, pt.z);
      teleportMarker.material.color.setHex(ok ? 0xA8E88C : 0xF3A6A0);
      teleportMarker.visible = true;
    } else {
      teleportMarker.visible = false;
    }
  }

  simVR.panelTick += dt;
  if (simVR.panelTick > 0.25) syncSimHud();

  const movingNow = keys.w || keys.a || keys.s || keys.d;
  updateVignette(dt, movingNow ? 0.32 : 0);
}

/* --- 桌面 VR 模拟输入 --- */
let simLookDrag = false;
let simLookX = 0, simLookY = 0;

document.addEventListener('mousemove', e => {
  if (!simVR.active) return;
  if (document.pointerLockElement === canvasEl) {
    simVR.yaw -= e.movementX * 0.0021;
    simVR.pitch = Math.max(-0.85, Math.min(0.85, simVR.pitch - e.movementY * 0.0021));
  } else if (simLookDrag) {
    // 指针锁不可用时的拖拽视角兜底
    simVR.yaw -= (e.clientX - simLookX) * 0.0042;
    simVR.pitch = Math.max(-0.85, Math.min(0.85, simVR.pitch - (e.clientY - simLookY) * 0.0042));
    simLookX = e.clientX;
    simLookY = e.clientY;
  }
});

canvasEl.addEventListener('mousedown', e => {
  if (!simVR.active) return;
  if (document.pointerLockElement !== canvasEl) {
    requestSimPointerLock();
    simLookDrag = true;
    simLookX = e.clientX;
    simLookY = e.clientY;
    return;
  }
  if (e.button === 0) simVRSelect();
});

window.addEventListener('mouseup', () => { simLookDrag = false; });

document.addEventListener('pointerlockchange', () => {
  // 用户在模拟模式下按 ESC 会丢失指针锁，视为退出
  if (simVR.active && document.pointerLockElement !== canvasEl) exitSimVR();
});

document.getElementById('simvrBtn').addEventListener('click', toggleSimVR);

const VSB_W = 560, VSB_H = 400;
const VSB_PLANE_W = 2.4;
const VSB_PLANE_H = VSB_PLANE_W * VSB_H / VSB_W;

const vrShop = {
  group: new THREE.Group(),
  canvas: document.createElement('canvas'),
  ctx: null,
  tex: null,
  hits: [],
  open: false
};
vrShop.canvas.width = VSB_W;
vrShop.canvas.height = VSB_H;
vrShop.ctx = vrShop.canvas.getContext('2d');

// 画布矩形 → 面板局部坐标
function vsbLocal(cx, cy, cw, ch) {
  return {
    x: (cx + cw / 2) / VSB_W * VSB_PLANE_W - VSB_PLANE_W / 2,
    y: VSB_PLANE_H / 2 - (cy + ch / 2) / VSB_H * VSB_PLANE_H,
    w: cw / VSB_W * VSB_PLANE_W,
    h: ch / VSB_H * VSB_PLANE_H
  };
}

const VSB_LAYOUT = { buy: [], sell: [], close: { cx: 494, cy: 14, cw: 46, ch: 42 } };

Object.keys(CROPS).forEach((key, i) => {
  VSB_LAYOUT.buy.push({ key, cx: 24, cy: 112 + i * 86, cw: 244, ch: 74 });
  VSB_LAYOUT.sell.push({ key, cx: 292, cy: 112 + i * 86, cw: 244, ch: 74 });
});

(function buildVRShopBoard() {
  vrShop.tex = new THREE.CanvasTexture(vrShop.canvas);
  vrShop.tex.colorSpace = THREE.SRGBColorSpace;

  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(VSB_PLANE_W, VSB_PLANE_H),
    new THREE.MeshBasicMaterial({ map: vrShop.tex, transparent: true, side: THREE.DoubleSide })
  );
  vrShop.group.add(board);

  const addHit = (rect, action) => {
    const l = vsbLocal(rect.cx, rect.cy, rect.cw, rect.ch);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(l.w, l.h),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    m.position.set(l.x, l.y, 0.014);
    m.userData.vrShop = action;
    vrShop.group.add(m);
    vrShop.hits.push(m);
  };

  VSB_LAYOUT.buy.forEach(r => addHit(r, { kind: 'buy', key: r.key, rect: r }));
  VSB_LAYOUT.sell.forEach(r => addHit(r, { kind: 'sell', key: r.key, rect: r }));
  addHit(VSB_LAYOUT.close, { kind: 'close', rect: VSB_LAYOUT.close });

  vrShop.group.position.set(shopPos.x, 2.1, shopPos.z + 4.85);
  vrShop.group.visible = false;
  scene.add(vrShop.group);
})();

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawVRShop() {
  const c = vrShop.ctx;
  if (!c) return;

  c.clearRect(0, 0, VSB_W, VSB_H);
  c.fillStyle = 'rgba(255,251,242,0.97)';
  roundRectPath(c, 4, 4, VSB_W - 8, VSB_H - 8, 28);
  c.fill();
  c.strokeStyle = 'rgba(150,125,95,0.3)';
  c.lineWidth = 3;
  c.stroke();

  c.fillStyle = '#6B8E4E';
  c.font = 'bold 34px "Microsoft YaHei", sans-serif';
  c.fillText('集市', 28, 56);

  c.fillStyle = '#B9862B';
  c.font = 'bold 24px "Microsoft YaHei", sans-serif';
  c.fillText(`🪙 ${state.gold}`, 200, 54);

  // 关闭按钮
  c.fillStyle = 'rgba(214,182,148,0.28)';
  roundRectPath(c, 494, 14, 46, 42, 14);
  c.fill();
  c.fillStyle = '#8A7358';
  c.font = 'bold 26px "Microsoft YaHei", sans-serif';
  c.textAlign = 'center';
  c.fillText('✕', 517, 45);
  c.textAlign = 'left';

  c.fillStyle = '#8A6B47';
  c.font = 'bold 22px "Microsoft YaHei", sans-serif';
  c.fillText('买种子', 26, 94);
  c.fillText('卖作物', 294, 94);

  const drawRow = (r, action) => {
    const cfg = CROPS[r.key];
    const isBuy = action.kind === 'buy';
    const count = isBuy ? state.seeds[r.key] : state.bag[r.key];
    c.fillStyle = isBuy ? 'rgba(143,191,106,0.16)' : 'rgba(243,166,160,0.18)';
    roundRectPath(c, r.cx, r.cy, r.cw, r.ch, 16);
    c.fill();

    c.font = '30px "Microsoft YaHei", sans-serif';
    c.fillText(cfg.icon, r.cx + 12, r.cy + 48);

    c.fillStyle = '#5A4633';
    c.font = 'bold 22px "Microsoft YaHei", sans-serif';
    c.fillText(isBuy ? cfg.seedName : cfg.name, r.cx + 56, r.cy + 32);

    c.fillStyle = isBuy ? '#7E9E5E' : '#C07C74';
    c.font = '19px "Microsoft YaHei", sans-serif';
    c.fillText(
      isBuy ? `${cfg.buy} 金币 · 已有 ${count}` : `单价 ${cfg.sell} · 库存 ${count}`,
      r.cx + 56, r.cy + 60
    );

    c.fillStyle = isBuy ? '#8FBF6A' : '#E89B93';
    roundRectPath(c, r.cx + r.cw - 58, r.cy + 22, 44, 32, 10);
    c.fill();
    c.fillStyle = '#FFFFFF';
    c.font = 'bold 18px "Microsoft YaHei", sans-serif';
    c.textAlign = 'center';
    c.fillText(isBuy ? '买' : '卖', r.cx + r.cw - 36, r.cy + 45);
    c.textAlign = 'left';
  };

  VSB_LAYOUT.buy.forEach((r, i) => drawRow(r, { kind: 'buy', key: Object.keys(CROPS)[i] }));
  VSB_LAYOUT.sell.forEach((r, i) => drawRow(r, { kind: 'sell', key: Object.keys(CROPS)[i] }));

  c.fillStyle = '#A08A6C';
  c.font = '18px "Microsoft YaHei", sans-serif';
  c.fillText('手柄射线指向条目，按扳机购买/出售', 26, 380);

  vrShop.tex.needsUpdate = true;
}

function openVRShop() {
  vrShop.open = true;
  vrShop.group.visible = true;
  drawVRShop();
  sfx(560, 0.1, 'sine');
}

function closeVRShop() {
  vrShop.open = false;
  vrShop.group.visible = false;
  sfx(400, 0.08, 'sine');
}

function vrShopAction(action) {
  if (!action) return;
  if (action.kind === 'close') { closeVRShop(); return; }

  if (action.kind === 'buy') {
    const cfg = CROPS[action.key];
    if (state.gold < cfg.buy) {
      toast('金币不够啦');
      sfx(200, 0.12, 'square');
      return;
    }
    state.gold -= cfg.buy;
    state.seeds[action.key]++;
    sfx(720, 0.08, 'sine');
    updateHUD();
    drawVRShop();
    drawVRPanel();
    return;
  }

  if (action.kind === 'sell') {
    if (!state.bag[action.key]) {
      toast('背包里没有这种作物');
      sfx(200, 0.1, 'square');
      return;
    }
    sellCrop(action.key);
    drawVRShop();
    drawVRPanel();
  }
}


/* =========================================================
   村民 · 委托
   ========================================================= */
const markerTexCache = new Map();
function markerTexture(glyph, color) {
  const k = glyph + color;
  if (markerTexCache.has(k)) return markerTexCache.get(k);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  c.beginPath();
  c.arc(64, 64, 50, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,.95)';
  c.lineWidth = 9;
  c.stroke();
  c.fillStyle = '#fff';
  c.font = 'bold 70px "Microsoft YaHei", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(glyph, 64, 70);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  markerTexCache.set(k, tex);
  return tex;
}

const nameTagList = [];
const _tagCamPos = new THREE.Vector3();
const _tagPos = new THREE.Vector3();

function makeNameTag(text) {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 64;
  const c = cv.getContext('2d');
  c.fillStyle = 'rgba(255,253,247,.9)';
  c.beginPath();
  c.roundRect(28, 6, 200, 52, 26);
  c.fill();
  c.strokeStyle = 'rgba(150,125,95,.25)';
  c.lineWidth = 3;
  c.stroke();
  c.fillStyle = '#5A4633';
  c.font = 'bold 32px "Microsoft YaHei", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 128, 33);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(1.15, 0.29, 1);
  sp.position.y = 2.28;
  sp.renderOrder = 12;
  nameTagList.push(sp);
  return sp;
}

/* 名牌按距离等比缩放：远景可读、近景不挡视线 */
function updateNameTags() {
  camera.getWorldPosition(_tagCamPos);
  for (const sp of nameTagList) {
    sp.getWorldPosition(_tagPos);
    const d = _tagPos.distanceTo(_tagCamPos);
    const s = Math.min(1.15, Math.max(0.38, d * 0.058));
    sp.scale.set(s, s * 0.252, 1);
    sp.material.opacity = Math.min(1, Math.max(0, (d - 0.8) / 1.4));
  }
}

const NPC_QUESTS = [
  {
    id: 'seed', title: '开业大吉', needKey: 'turnip', needN: 3, status: 'available',
    reward: { gold: 80, seeds: { turnip: 3 } },
    intro: ['你是新来的吧？我是阿禾，这间种子店是我开的。', '春天最要紧的是先把地种起来，芜菁长得最快。', '帮我把 3 个芜菁摆上摊，我给你点见面礼。'],
    activeLines: ['芜菁两天就熟，记得每天浇水。', '摊子上还空着一块，就等你的芜菁了。'],
    readyLines: ['哇，这些芜菁看着真精神！'],
    doneLines: ['摊子一下就满了，谢谢你。', '对了，木屋旁的老周在找人搭把手，去看看吧。']
  },
  {
    id: 'carpenter', title: '搭把手', needKey: 'potato', needN: 2, status: 'available',
    reward: { gold: 150, seeds: { potato: 2 } },
    intro: ['我是老周，镇上的木匠，这间工坊是我搭的。', '把作物放上工坊，能做出更值钱的东西。', '先帮我弄 2 个土豆来，我教你怎么用。'],
    activeLines: ['土豆得三天才熟，浇水别偷懒。', '工坊的炉子已经热好了。'],
    readyLines: ['土豆个头不错，够结实！'],
    doneLines: ['工坊随时能用，两份作物就能加工一份。', '拿去集市卖，价钱能翻一番。']
  },
  {
    id: 'fisher', title: '河鲜之约', needKey: 'fish', needN: 2, status: 'available',
    reward: { gold: 200, seeds: { strawberry: 2 } },
    intro: ['我叫阿浪，守着这条河过日子。', '想学钓鱼吗？站到木桥中间就能下竿。', '先帮我钓 2 条鱼来，我看看你的手法。'],
    activeLines: ['浮标进绿区再提竿，别太急。', '河里的鱼认人，多钓几次就熟了。'],
    readyLines: ['嚯，这两条够肥的！'],
    doneLines: ['好手法！以后钓到的鱼都能卖给我。', '草莓种子给你，种出来肯定甜。']
  }
];

const npcList = [];
const NPC_DEFS = [
  {
    id: 'seed', name: '阿禾', role: '种子店老板', avatar: '🧑‍🌾', x: 9.7, z: -4.5, rotY: 0.35,
    palette: { shirt: 0xF3E3C4, pants: 0x9DB07C, hair: 0x6B4A33, apron: 0xCBE3A5, hat: null, beard: 0 }
  },
  {
    id: 'carpenter', name: '老周', role: '木匠', avatar: '🧔', x: -14.3, z: -0.3, rotY: Math.PI / 2,
    palette: { shirt: 0xD9B08A, pants: 0x8C7A63, hair: 0x8A6A4A, apron: 0xB98F63, hat: 'cap', beard: 1 }
  },
  {
    id: 'fisher', name: '阿浪', role: '渔夫', avatar: '🎣', x: 14.2, z: 10.6, rotY: -Math.PI / 2,
    palette: { shirt: 0x9CC3D8, pants: 0x5E7E9C, hair: 0x4A3A2A, apron: null, hat: 'straw', beard: 0 }
  }
];

function buildVillager(def, quest) {
  const g = new THREE.Group();
  g.position.set(def.x, 0, def.z);
  g.rotation.y = def.rotY;
  scene.add(g);

  const p = def.palette;
  const skin = 0xF6D3B0;

  box(0.16, 0.5, 0.18, p.pants, -0.12, 0.4, 0, { parent: g });
  box(0.16, 0.5, 0.18, p.pants, 0.12, 0.4, 0, { parent: g });
  box(0.2, 0.13, 0.28, 0x6B4A33, -0.12, 0.08, 0.04, { parent: g });
  box(0.2, 0.13, 0.28, 0x6B4A33, 0.12, 0.08, 0.04, { parent: g });

  const body = box(0.5, 0.62, 0.34, p.shirt, 0, 0.95, 0, { parent: g });
  if (p.apron) box(0.42, 0.4, 0.03, p.apron, 0, 0.86, 0.18, { parent: g, cast: false });

  const armL = box(0.13, 0.48, 0.15, p.shirt, -0.32, 0.98, 0, { parent: g });
  const armR = box(0.13, 0.48, 0.15, p.shirt, 0.32, 0.98, 0, { parent: g });
  const handL = sphere(0.07, skin, -0.32, 0.72, 0, { parent: g, seg: 8 });
  const handR = sphere(0.07, skin, 0.32, 0.72, 0, { parent: g, seg: 8 });

  const head = new THREE.Group();
  head.position.set(0, 1.55, 0);
  g.add(head);
  sphere(0.28, skin, 0, 0, 0, { parent: head, seg: 14 });
  sphere(0.045, 0x3B2A1C, -0.1, 0.02, 0.25, { parent: head, seg: 8 });
  sphere(0.045, 0x3B2A1C, 0.1, 0.02, 0.25, { parent: head, seg: 8 });
  sphere(0.05, 0xF3B0A4, -0.18, -0.08, 0.21, { parent: head, seg: 7 });
  sphere(0.05, 0xF3B0A4, 0.18, -0.08, 0.21, { parent: head, seg: 7 });

  if (p.hat === 'straw') {
    const brim = cyl(0.46, 0.46, 0.05, 16, 0xE8CE8E, 0, 0.2, 0, { parent: head });
    brim.castShadow = true;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.24, 14), mat(0xE8CE8E));
    crown.position.set(0, 0.33, 0);
    crown.castShadow = true;
    head.add(crown);
  } else if (p.hat === 'cap') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.29, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x8A6A4A));
    cap.position.set(0, 0.14, 0);
    head.add(cap);
    box(0.32, 0.04, 0.2, 0x7A5C3E, 0, 0.14, 0.24, { parent: head, cast: false });
  } else {
    const hair = sphere(0.3, p.hair, 0, 0.05, -0.02, { parent: head, seg: 14 });
    hair.scale.set(1, 0.92, 1);
    sphere(0.1, p.hair, 0, 0.16, -0.26, { parent: head, seg: 8 });
  }

  if (p.beard) {
    const beard = sphere(0.16, 0xEFE6D4, 0, -0.17, 0.16, { parent: head, seg: 9 });
    beard.scale.set(1.1, 0.9, 0.6);
  }

  // 阿浪的鱼竿
  if (def.id === 'fisher') {
    const rod = cyl(0.025, 0.025, 2.2, 5, 0xC9A177, 0.34, 1.35, 0.25, { parent: g });
    rod.rotation.x = -0.55;
    rod.rotation.z = 0.18;
  }

  const nameTag = makeNameTag(def.name);
  g.add(nameTag);

  const marker = new THREE.Sprite(new THREE.SpriteMaterial({
    map: markerTexture('!', '#E8B44A'), transparent: true, depthTest: false
  }));
  marker.scale.set(0.4, 0.4, 1);
  marker.position.y = 2.82;
  marker.renderOrder = 13;
  g.add(marker);

  const npc = {
    id: def.id, name: def.name, role: def.role, avatar: def.avatar,
    x: def.x, z: def.z, group: g, head, armL, armR, handR,
    marker, quest,
    phase: Math.random() * 6.28
  };
  npcList.push(npc);

  targets.push({ type: 'npc', npc, x: def.x, z: def.z, radius: 2.3 });

  const proxy = makeProxy(def.x, 1.3, def.z, 1.1, 2.5, 1.1,
    { type: 'npc', npc, x: def.x, z: def.z, radius: 2.3 });
  vr.targets.push(proxy);

  return npc;
}

NPC_DEFS.forEach(def => {
  const quest = NPC_QUESTS.find(q => q.id === def.id);
  buildVillager(def, quest);
});

function questProgress(q) {
  if (q.needKey === 'fish') return state.bag.crucian + state.bag.koi;
  return state.bag[q.needKey] || 0;
}
function needLabel(q) {
  return q.needKey === 'fish' ? '鱼' : GOODS[q.needKey].name;
}

function updateNpcMarkers() {
  for (const n of npcList) {
    const q = n.quest;
    let tex = null;
    if (q.status === 'available') tex = markerTexture('!', '#E8B44A');
    else if (q.status === 'active' && questProgress(q) >= q.needN) tex = markerTexture('?', '#F3A6A0');
    if (tex) {
      n.marker.material.map = tex;
      n.marker.material.needsUpdate = true;
      n.marker.visible = true;
    } else {
      n.marker.visible = false;
    }
  }
}

function renderNpcQuests() {
  if (!ui.npcQuests) return;
  const rows = [];
  let doneCount = 0;
  for (const n of npcList) {
    const q = n.quest;
    const have = questProgress(q);
    let cls = '', text = '';
    if (q.status === 'available') text = `${q.title} · 找 ${n.name} 接取`;
    else if (q.status === 'active') {
      text = `交付 ${q.needN} 个${needLabel(q)} · ${Math.min(have, q.needN)}/${q.needN}`;
      if (have >= q.needN) { cls = 'ready'; text = `交付 ${q.needN} 个${needLabel(q)} · 可交付`; }
    } else { cls = 'done'; text = `${q.title} · 已完成`; doneCount++; }
    rows.push(`<li class="${cls}"><i></i><div><b>${n.name} · ${q.title}</b><em>${text}</em></div></li>`);
  }
  ui.npcQuests.innerHTML = rows.join('');
  ui.npcQuestDone.textContent = `${doneCount}/${npcList.length}`;
}

function acceptQuest(npc) {
  const q = npc.quest;
  if (q.status !== 'available') return;
  q.status = 'active';
  sfx(660, 0.1, 'triangle');
  toast(`接受委托「${q.title}」`);
  updateNpcMarkers();
  updateHUD();
}

function deliverQuest(npc) {
  const q = npc.quest;
  if (q.status !== 'active' || questProgress(q) < q.needN) return;
  if (q.needKey === 'fish') {
    let left = q.needN;
    for (const k of ['crucian', 'koi']) {
      const take = Math.min(left, state.bag[k]);
      state.bag[k] -= take;
      left -= take;
    }
  } else {
    state.bag[q.needKey] -= q.needN;
  }
  state.gold += q.reward.gold;
  if (q.reward.seeds) {
    for (const k in q.reward.seeds) state.seeds[k] += q.reward.seeds[k];
  }
  q.status = 'done';
  sfx(784, 0.1, 'triangle');
  setTimeout(() => sfx(988, 0.12, 'triangle'), 100);
  setTimeout(() => sfx(1175, 0.16, 'triangle'), 200);
  toast(`完成委托「${q.title}」 +${q.reward.gold} 金币`);
  updateNpcMarkers();
  updateHUD();
  closeDialogue();
}

/* =========================================================
   对话系统（桌面 DOM + 头显相机面板）
   ========================================================= */
function createCamPanel(cw, ch, pw, y, z) {
  const ph = pw * ch / cw;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(pw, ph),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false })
  );
  mesh.position.set(0, y, z);
  mesh.renderOrder = 26;
  mesh.visible = false;
  camera.add(mesh);
  return { canvas, ctx, tex, mesh, cw, ch, pw, ph, hits: [] };
}

const panelInvisibleMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });

function addPanelHit(panel, rect, pick) {
  const w = rect.w / panel.cw * panel.pw;
  const h = rect.h / panel.ch * panel.ph;
  const x = (rect.x + rect.w / 2) / panel.cw * panel.pw - panel.pw / 2;
  const y = panel.ph / 2 - (rect.y + rect.h / 2) / panel.ch * panel.ph;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), panelInvisibleMat);
  m.position.set(x, y, 0.004);
  m.userData.pick = pick;
  panel.mesh.add(m);
  panel.hits.push(m);
  return m;
}

function wrapCanvasText(ctx, text, maxW) {
  const out = [];
  let cur = '';
  for (const ch of text) {
    if (ch === '\n') { out.push(cur); cur = ''; continue; }
    if (cur && ctx.measureText(cur + ch).width > maxW) { out.push(cur); cur = ch; }
    else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

const dlg = {
  open: false, npc: null, lines: [], lineIdx: 0, options: [],
  typing: false, charIdx: 0, timer: null, showOptions: false, full: ''
};

const dlgPanel = createCamPanel(1024, 620, 1.32, -0.03, -1.12);
const DLG_ROW_Y = [416, 484, 552];
DLG_ROW_Y.forEach((y, i) => addPanelHit(dlgPanel, { x: 44, y, w: 936, h: 56 }, { kind: 'opt', i }));
addPanelHit(dlgPanel, { x: 24, y: 56, w: 976, h: 340 }, { kind: 'adv' });

function drawDialoguePanel() {
  const c = dlgPanel.ctx, W = dlgPanel.cw, H = dlgPanel.ch;
  c.clearRect(0, 0, W, H);
  c.fillStyle = 'rgba(255,252,246,0.97)';
  c.beginPath();
  c.roundRect(6, 6, W - 12, H - 12, 30);
  c.fill();
  c.strokeStyle = 'rgba(150,125,95,.28)';
  c.lineWidth = 4;
  c.stroke();

  c.fillStyle = '#7A9B57';
  c.font = 'bold 40px "Microsoft YaHei", sans-serif';
  c.fillText(dlg.npc ? dlg.npc.name : '', 46, 82);
  c.fillStyle = '#A08A6C';
  c.font = '22px "Microsoft YaHei", sans-serif';
  c.fillText(dlg.npc ? dlg.npc.role : '', 46, 118);

  c.fillStyle = '#4E3D2C';
  c.font = '29px "Microsoft YaHei", sans-serif';
  const text = dlg.full.slice(0, dlg.charIdx);
  wrapCanvasText(c, text, 900).slice(0, 7).forEach((ln, i) => {
    c.fillText(ln, 46, 182 + i * 42);
  });

  if (dlg.showOptions) {
    dlg.options.forEach((opt, i) => {
      const y = DLG_ROW_Y[i];
      if (y === undefined) return;
      c.fillStyle = 'rgba(143,191,106,.18)';
      c.beginPath();
      c.roundRect(44, y, 936, 56, 16);
      c.fill();
      c.fillStyle = '#5A4633';
      c.font = 'bold 27px "Microsoft YaHei", sans-serif';
      c.fillText(`${i + 1}.  ${opt.label}`, 70, y + 38);
    });
  } else {
    c.fillStyle = '#BCAB92';
    c.font = '22px "Microsoft YaHei", sans-serif';
    c.fillText('扳机 / 点击 继续', 770, 590);
  }
  dlgPanel.tex.needsUpdate = true;
}

function npcTalk(npc) {
  const q = npc.quest;
  if (q.status === 'available') {
    return {
      lines: q.intro,
      options: [
        { label: `接受委托：${q.title}`, action: () => acceptQuest(npc) },
        { label: '我再想想', action: () => closeDialogue() }
      ]
    };
  }
  if (q.status === 'active') {
    if (questProgress(q) >= q.needN) {
      return {
        lines: q.readyLines,
        options: [
          { label: `交付 ${q.needN} 个${needLabel(q)}`, action: () => deliverQuest(npc) },
          { label: '稍后再来', action: () => closeDialogue() }
        ]
      };
    }
    return {
      lines: [...q.activeLines, `还差 ${q.needN - questProgress(q)} 个${needLabel(q)}。`],
      options: [{ label: '我会尽快', action: () => closeDialogue() }]
    };
  }
  const options = [];
  if (npc.id === 'fisher' && (state.bag.crucian + state.bag.koi) > 0) {
    options.push({ label: `卖出全部渔获（+${fishIncome()} 金币）`, action: sellAllFish });
  }
  options.push({ label: '再见', action: () => closeDialogue() });
  return { lines: q.doneLines, options };
}

function fishIncome() {
  return state.bag.crucian * GOODS.crucian.sell + state.bag.koi * GOODS.koi.sell;
}

function sellAllFish() {
  const income = fishIncome();
  if (!income) return;
  state.gold += income;
  state.quests.sell += income;
  state.bag.crucian = 0;
  state.bag.koi = 0;
  sfx(880, 0.08, 'sine');
  setTimeout(() => sfx(1100, 0.1, 'sine'), 80);
  toast(`卖出全部渔获 +${income} 金币`);
  updateHUD();
  closeDialogue();
}

function startLine() {
  clearInterval(dlg.timer);
  dlg.full = dlg.lines[dlg.lineIdx] || '';
  dlg.charIdx = 0;
  dlg.typing = true;
  dlg.showOptions = false;
  ui.dlgText.textContent = '';
  ui.dlgOptions.innerHTML = '';
  ui.dlgTip.textContent = 'E / 空格 继续';
  dlg.timer = setInterval(() => {
    dlg.charIdx++;
    ui.dlgText.textContent = dlg.full.slice(0, dlg.charIdx);
    if (vr.active && dlg.charIdx % 2 === 0) drawDialoguePanel();
    if (dlg.charIdx >= dlg.full.length) finishLine();
  }, 22);
}

function finishLine() {
  clearInterval(dlg.timer);
  dlg.timer = null;
  dlg.typing = false;
  dlg.charIdx = dlg.full.length;
  ui.dlgText.textContent = dlg.full;
  if (vr.active) drawDialoguePanel();
}

function startDialogue(npc) {
  if (dlg.open || !state.running || state.fading) return;
  const talk = npcTalk(npc);
  dlg.open = true;
  dlg.npc = npc;
  dlg.lines = talk.lines || [];
  dlg.options = talk.options || [];
  dlg.lineIdx = 0;
  state.paused = true;
  ui.dlgName.textContent = npc.name;
  ui.dlgRole.textContent = npc.role;
  ui.dlgAvatar.textContent = npc.avatar;
  ui.dlg.classList.remove('hidden');
  ui.prompt.classList.add('hidden');
  highlight.visible = false;
  if (vr.active) { dlgPanel.mesh.visible = true; drawDialoguePanel(); }
  startLine();
  sfx(520, 0.06, 'sine', 0.03);

  npc.group.rotation.y = Math.atan2(player.position.x - npc.x, player.position.z - npc.z);
}

function advanceDialogue() {
  if (!dlg.open) return;
  if (dlg.typing) { finishLine(); return; }
  if (dlg.lineIdx < dlg.lines.length - 1) {
    dlg.lineIdx++;
    startLine();
    return;
  }
  if (dlg.options.length) {
    if (!dlg.showOptions) {
      dlg.showOptions = true;
      renderDialogueOptions();
    } else {
      toast('用数字键或点击选择');
    }
    return;
  }
  closeDialogue();
}

function renderDialogueOptions() {
  ui.dlgOptions.innerHTML = '';
  dlg.options.forEach((opt, i) => {
    const b = document.createElement('button');
    b.innerHTML = `<b>${i + 1}</b>${opt.label}`;
    b.addEventListener('click', () => pickDialogueOption(i));
    ui.dlgOptions.appendChild(b);
  });
  ui.dlgTip.textContent = `数字键 1-${dlg.options.length} 选择`;
  if (vr.active) drawDialoguePanel();
}

function pickDialogueOption(i) {
  if (!dlg.open || !dlg.showOptions) return;
  const opt = dlg.options[i];
  if (!opt) return;
  sfx(700, 0.06, 'sine', 0.03);
  const action = opt.action;
  closeDialogue();
  if (action) action();
}

function handleDialoguePick(pick) {
  if (!pick) { advanceDialogue(); return; }
  if (pick.kind === 'opt') pickDialogueOption(pick.i);
  else advanceDialogue();
}

function closeDialogue() {
  if (!dlg.open) return;
  dlg.open = false;
  clearInterval(dlg.timer);
  dlg.timer = null;
  ui.dlg.classList.add('hidden');
  ui.dlgOptions.innerHTML = '';
  dlgPanel.mesh.visible = false;
  state.paused = false;
}

/* =========================================================
   鸡舍 · 三只小鸡
   ========================================================= */
const COOP = { x: -19.4, z: -4.2, r: 1.7 };
const chickens = [];

(function buildCoop() {
  const { x, z } = COOP;

  const floor = new THREE.Mesh(new THREE.CircleGeometry(2.35, 22), mat(0xE7D9B2));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(x, 0.021, z);
  floor.receiveShadow = true;
  scene.add(floor);

  // 鸡舍主体
  const hen = new THREE.Group();
  hen.position.set(x - 0.9, 0, z - 1.5);
  scene.add(hen);
  box(2.0, 1.35, 1.5, 0xE3C9A2, 0, 0.68, 0, { parent: hen });
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.6, 0.95, 4), mat(0xC98E6E));
  roof.position.set(0, 1.8, 0);
  roof.rotation.y = Math.PI / 4;
  roof.scale.z = 0.8;
  roof.castShadow = true;
  hen.add(roof);
  box(0.52, 0.72, 0.08, 0x8A5E3B, 0, 0.36, 0.78, { parent: hen });
  box(0.72, 0.1, 0.5, 0xD8B07C, 0.9, 0.05, 0.4, { parent: hen });

  // 围栏
  const postColor = 0xF2E6CE;
  const angles = [];
  for (let i = 0; i < 10; i++) angles.push((i / 10) * Math.PI * 2);
  angles.forEach(a => {
    const px = x + Math.cos(a) * 2.3;
    const pz = z + Math.sin(a) * 2.3;
    box(0.12, 0.72, 0.12, postColor, px, 0.36, pz);
  });
  for (let i = 0; i < angles.length; i++) {
    const a = angles[i];
    // 东侧留出入口
    if (Math.cos(a) > 0.75) continue;
    const b = angles[(i + 1) % angles.length];
    const x1 = x + Math.cos(a) * 2.3, z1 = z + Math.sin(a) * 2.3;
    const x2 = x + Math.cos(b) * 2.3, z2 = z + Math.sin(b) * 2.3;
    const len = Math.hypot(x2 - x1, z2 - z1);
    const rail = box(len, 0.09, 0.09, postColor, (x1 + x2) / 2, 0.55, (z1 + z2) / 2, { cast: false });
    rail.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
  }

  const tag = makeNameTag('鸡舍');
  tag.position.set(x, 1.9, z + 2.0);
  scene.add(tag);

  // 三只小鸡
  const defs = [
    { name: '小白', color: 0xF8F3E7, x: x + 0.6, z: z + 0.6 },
    { name: '小黄', color: 0xF0DCA8, x: x - 0.6, z: z + 0.3 },
    { name: '花卷', color: 0xC89A6A, x: x + 0.1, z: z - 0.5 }
  ];
  defs.forEach(d => buildChicken(d));
})();

function buildChicken(def) {
  const g = new THREE.Group();
  g.position.set(def.x, 0, def.z);
  g.scale.setScalar(0.72);
  scene.add(g);

  const body = sphere(0.26, def.color, 0, 0.3, 0, { parent: g, seg: 10 });
  body.scale.set(1, 0.92, 1.18);

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.3, 6), mat(0xEFE6D4));
  tail.position.set(0, 0.4, -0.28);
  tail.rotation.x = 1.15;
  tail.castShadow = true;
  g.add(tail);

  const head = new THREE.Group();
  head.position.set(0, 0.52, 0.2);
  g.add(head);
  sphere(0.15, def.color, 0, 0, 0, { parent: head, seg: 10 });
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 6), mat(0xF2A93B));
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, -0.01, 0.17);
  head.add(beak);
  sphere(0.028, 0x2E2018, -0.06, 0.04, 0.11, { parent: head, seg: 6 });
  sphere(0.028, 0x2E2018, 0.06, 0.04, 0.11, { parent: head, seg: 6 });
  sphere(0.042, 0xE05C4B, 0, 0.15, 0.02, { parent: head, seg: 6 });
  sphere(0.036, 0xE05C4B, 0.055, 0.13, 0.02, { parent: head, seg: 6 });

  cyl(0.013, 0.013, 0.16, 4, 0xF2A93B, -0.08, 0.08, 0.02, { parent: g });
  cyl(0.013, 0.013, 0.16, 4, 0xF2A93B, 0.08, 0.08, 0.02, { parent: g });

  const chicken = {
    name: def.name,
    group: g, head,
    tx: def.x, tz: def.z,
    t: Math.random() * 4, next: 0,
    walk: Math.random() * 6, phase: Math.random() * 6.28,
    fed: false, pet: false, egg: false
  };
  chickens.push(chicken);

  const target = { type: 'chicken', chicken, x: def.x, z: def.z, radius: 1.45 };
  chicken.target = target;
  targets.push(target);

  const proxy = makeProxy(def.x, 0.55, def.z, 0.8, 1.1, 0.8, target);
  chicken.proxy = proxy;
  vr.targets.push(proxy);

  return chicken;
}

function updateChickens(dt, t) {
  for (const c of chickens) {
    c.t += dt;
    if (c.t > c.next) {
      c.next = c.t + 1.6 + Math.random() * 2.4;
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * COOP.r;
      c.tx = COOP.x + Math.cos(a) * r;
      c.tz = COOP.z + Math.sin(a) * r;
    }
    const dx = c.tx - c.group.position.x;
    const dz = c.tz - c.group.position.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.06) {
      const step = Math.min(d, 0.55 * dt);
      c.group.position.x += (dx / d) * step;
      c.group.position.z += (dz / d) * step;
      const ang = Math.atan2(dx, dz);
      let diff = ang - c.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      c.group.rotation.y += diff * Math.min(1, dt * 6);
      c.walk += dt * 12;
    } else {
      c.walk *= 0.9;
    }
    c.group.position.y = Math.abs(Math.sin(c.walk)) * 0.03;
    c.head.rotation.x = Math.sin(t * 1.6 + c.phase) > 0.72 ? 0.55 : 0;

    c.target.x = c.group.position.x;
    c.target.z = c.group.position.z;
    c.proxy.position.set(c.group.position.x, 0.55, c.group.position.z);
  }
}

function interactChicken(c) {
  if (!c) return;
  if (c.egg) {
    c.egg = false;
    state.bag.egg++;
    sfx(760, 0.08, 'triangle');
    toast(`捡到一枚鸡蛋 🥚（${c.name} 下的）`);
    updateHUD();
    return;
  }
  if (!c.fed) {
    if (!useEnergy(1)) return;
    c.fed = true;
    sfx(480, 0.1, 'sine');
    toast(`喂饱了 ${c.name}，明天会下蛋 🐤`);
    return;
  }
  if (!c.pet) {
    c.pet = true;
    sfx(640, 0.09, 'sine');
    toast(`${c.name} 蹭了蹭你的手 🐥`);
    return;
  }
  toast(`${c.name} 今天已经很满足了`);
}

/* =========================================================
   钓鱼 · 抛竿 / 等待 / 提竿 QTE
   ========================================================= */
const FISH_SPOT = { x: 18.4, z: 8.2 };

(function buildFishingSpot() {
  // 桥上的木桶与鱼竿
  const bucket = cyl(0.24, 0.2, 0.42, 12, 0xC9A177, 17.1, 0.43, 8.9);
  bucket.castShadow = true;
  cyl(0.26, 0.26, 0.04, 12, 0xE3C9A2, 17.1, 0.65, 8.9, { cast: false });
  const rod = cyl(0.025, 0.035, 2.6, 5, 0xC9A177, 20.9, 1.3, 9.4);
  rod.rotation.z = -0.34;
  rod.rotation.x = 0.18;

  const tag = makeNameTag('钓鱼点');
  tag.position.set(FISH_SPOT.x, 1.95, FISH_SPOT.z);
  scene.add(tag);

  const t = { type: 'fish', x: FISH_SPOT.x, z: FISH_SPOT.z, radius: 2.1 };
  targets.push(t);
  const proxy = makeProxy(FISH_SPOT.x, 1.3, FISH_SPOT.z, 4.2, 2.6, 4.6, t);
  vr.targets.push(proxy);
})();

const bobber = new THREE.Mesh(
  new THREE.SphereGeometry(0.09, 8, 6),
  new THREE.MeshLambertMaterial({ color: 0xE05C4B })
);
bobber.position.set(18.4, 0.1, 11.4);
bobber.visible = false;
scene.add(bobber);

const fishing = {
  active: false, phase: 'idle', t: 0, wait: 0,
  marker: 0, dir: 1, zoneStart: 0.45, zoneW: 0.18, result: ''
};

const fishPanel = createCamPanel(768, 440, 1.12, -0.02, -1.05);
addPanelHit(fishPanel, { x: 20, y: 60, w: 728, h: 330 }, { kind: 'fish' });

function drawFishPanel() {
  const c = fishPanel.ctx, W = fishPanel.cw, H = fishPanel.ch;
  c.clearRect(0, 0, W, H);
  c.fillStyle = 'rgba(255,252,246,0.97)';
  c.beginPath();
  c.roundRect(6, 6, W - 12, H - 12, 26);
  c.fill();
  c.strokeStyle = 'rgba(150,125,95,.28)';
  c.lineWidth = 4;
  c.stroke();

  c.fillStyle = '#7A9B57';
  c.font = 'bold 34px "Microsoft YaHei", sans-serif';
  c.fillText('溪边垂钓', 34, 58);

  c.fillStyle = '#5A4633';
  c.font = '24px "Microsoft YaHei", sans-serif';
  const status = fishing.phase === 'wait' ? '浮标落水，等待鱼儿上钩…'
    : fishing.phase === 'bite' ? '有鱼咬钩！绿色区域提竿！'
    : fishing.result || '';
  c.fillText(status, 34, 112);

  // 进度条
  c.fillStyle = 'rgba(239,230,212,.95)';
  c.beginPath();
  c.roundRect(34, 170, W - 68, 46, 23);
  c.fill();
  if (fishing.phase === 'bite') {
    const bx = 34 + fishing.zoneStart * (W - 68);
    const bw = fishing.zoneW * (W - 68);
    c.fillStyle = '#8FBF6A';
    c.beginPath();
    c.roundRect(bx, 170, bw, 46, 12);
    c.fill();
    const mx = 34 + fishing.marker * (W - 68);
    c.fillStyle = '#E8B44A';
    c.beginPath();
    c.roundRect(mx - 4, 162, 8, 62, 4);
    c.fill();
  }

  c.fillStyle = '#A08A6C';
  c.font = '21px "Microsoft YaHei", sans-serif';
  c.fillText('扳机 / E 提竿 · 再次按下结束', 34, 268);
  if (fishing.result) {
    c.fillStyle = '#B9862B';
    c.font = 'bold 26px "Microsoft YaHei", sans-serif';
    c.fillText(fishing.result, 34, 330);
  }
  fishPanel.tex.needsUpdate = true;
}

function startFishing() {
  if (fishing.active) return;
  if (state.energy < 2) { toast('体力不够，先去睡一觉吧 🌙'); return; }
  if (!useEnergy(2)) return;
  fishing.active = true;
  fishing.phase = 'wait';
  fishing.t = 0;
  fishing.wait = 1.3 + Math.random() * 2.4;
  fishing.result = '';
  state.paused = true;

  ui.fishCatch.textContent = '';
  ui.fishZone.style.display = 'none';
  ui.fishMarker.style.display = 'none';
  ui.fishStatus.textContent = '浮标落水，等待鱼儿上钩…';
  ui.fishing.classList.remove('hidden');
  bobber.visible = true;
  highlight.visible = false;
  ui.prompt.classList.add('hidden');

  if (vr.active) { fishPanel.mesh.visible = true; drawFishPanel(); }
  sfx(420, 0.12, 'sine', 0.04);
}

function strikeFishing() {
  if (!fishing.active) return;
  if (fishing.phase === 'wait') { toast('还没有鱼咬钩，再等等'); return; }
  if (fishing.phase === 'result') { endFishing(); return; }
  if (fishing.phase !== 'bite') return;

  const inZone = fishing.marker >= fishing.zoneStart && fishing.marker <= fishing.zoneStart + fishing.zoneW;
  fishing.phase = 'result';
  fishing.t = 0;

  if (inZone) {
    const koi = Math.random() < 0.22;
    const key = koi ? 'koi' : 'crucian';
    state.bag[key]++;
    fishing.result = `钓到了 ${GOODS[key].name} ${GOODS[key].icon}`;
    ui.fishCatch.textContent = fishing.result;
    ui.fishStatus.textContent = '提竿成功！';
    sfx(660, 0.1, 'triangle');
    setTimeout(() => sfx(990, 0.16, 'triangle'), 100);
    toast(`收获 ${GOODS[key].name} ×1`);
    updateHUD();
  } else {
    fishing.result = '鱼跑掉了…下次看准绿区';
    ui.fishCatch.textContent = fishing.result;
    ui.fishStatus.textContent = '提竿早了 / 晚了';
    sfx(220, 0.16, 'square', 0.035);
  }

  ui.fishMarker.style.display = 'none';
  ui.fishZone.style.display = 'none';
  if (vr.active) drawFishPanel();
}

function updateFishing(dt) {
  if (!fishing.active) return;
  fishing.t += dt;

  if (fishing.phase === 'wait') {
    bobber.position.y = 0.06 + Math.sin(fishing.t * 3) * 0.03;
    if (fishing.t >= fishing.wait) {
      fishing.phase = 'bite';
      fishing.t = 0;
      fishing.marker = 0;
      fishing.dir = 1;
      fishing.zoneStart = 0.3 + Math.random() * 0.42;
      fishing.zoneW = 0.16 + Math.random() * 0.06;

      ui.fishZone.style.display = 'block';
      ui.fishMarker.style.display = 'block';
      ui.fishZone.style.left = `${fishing.zoneStart * 100}%`;
      ui.fishZone.style.width = `${fishing.zoneW * 100}%`;
      ui.fishStatus.textContent = '有鱼咬钩！浮标进绿区时提竿！';
      sfx(880, 0.08, 'triangle');
      setTimeout(() => sfx(1040, 0.08, 'triangle'), 90);
    }
  } else if (fishing.phase === 'bite') {
    fishing.marker += fishing.dir * 0.9 * dt;
    if (fishing.marker >= 1) { fishing.marker = 1; fishing.dir = -1; }
    if (fishing.marker <= 0) { fishing.marker = 0; fishing.dir = 1; }
    ui.fishMarker.style.left = `calc(${fishing.marker * 100}% - 2px)`;
    bobber.position.y = 0.03 + Math.sin(fishing.t * 22) * 0.035;
  } else if (fishing.phase === 'result') {
    if (fishing.t > 1.7) endFishing();
  }

  if (vr.active) drawFishPanel();
}

function endFishing() {
  if (!fishing.active) return;
  fishing.active = false;
  fishing.phase = 'idle';
  state.paused = false;
  ui.fishing.classList.add('hidden');
  fishPanel.mesh.visible = false;
  bobber.visible = false;
}

document.getElementById('fishClose').addEventListener('click', endFishing);
ui.fishing.addEventListener('click', e => {
  if (e.target === ui.fishing) endFishing();
});

/* =========================================================
   工坊 · 作物加工
   ========================================================= */
const WORKSHOP = { x: -16.9, z: 1.6 };

(function buildWorkshop() {
  const { x, z } = WORKSHOP;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  scene.add(g);

  // 工作台
  box(2.8, 0.14, 1.4, 0xC9A177, 0, 1.0, 0, { parent: g });
  box(0.16, 1.0, 0.16, 0xA87B4F, -1.2, 0.5, -0.5, { parent: g });
  box(0.16, 1.0, 0.16, 0xA87B4F, 1.2, 0.5, -0.5, { parent: g });
  box(0.16, 1.0, 0.16, 0xA87B4F, -1.2, 0.5, 0.5, { parent: g });
  box(0.16, 1.0, 0.16, 0xA87B4F, 1.2, 0.5, 0.5, { parent: g });

  // 棚顶
  box(3.2, 0.12, 1.8, 0xD9B07C, 0, 2.35, 0, { parent: g });
  box(0.14, 1.4, 0.14, 0xA87B4F, -1.4, 1.7, -0.7, { parent: g });
  box(0.14, 1.4, 0.14, 0xA87B4F, 1.4, 1.7, -0.7, { parent: g });
  box(0.14, 1.4, 0.14, 0xA87B4F, -1.4, 1.7, 0.7, { parent: g });
  box(0.14, 1.4, 0.14, 0xA87B4F, 1.4, 1.7, 0.7, { parent: g });

  // 加工锅
  cyl(0.42, 0.34, 0.5, 14, 0x7E8C86, -0.6, 1.32, 0.1, { parent: g });
  cyl(0.44, 0.44, 0.08, 14, 0x9AA8A1, -0.6, 1.6, 0.1, { parent: g, cast: false });
  cyl(0.3, 0.3, 0.06, 12, 0xE8B44A, 0.55, 1.1, 0.2, { parent: g, cast: false });

  // 木箱与南瓜
  box(0.7, 0.55, 0.55, 0xD8B07C, 1.0, 0.28, 1.05, { parent: g });
  box(0.5, 0.4, 0.4, 0xC99A64, -0.9, 0.2, 1.0, { parent: g });
  sphere(0.22, 0xE8A34F, -0.9, 0.5, 1.0, { parent: g, seg: 10 });

  const tag = makeNameTag('老周工坊');
  tag.position.set(x, 2.75, z + 0.9);
  scene.add(tag);

  const t = { type: 'workshop', x, z, radius: 2.4 };
  targets.push(t);
  const proxy = makeProxy(x, 1.25, z, 3.2, 2.6, 2.2, t);
  vr.targets.push(proxy);
})();

const craft = { open: false };
const RECIPES = [
  { key: 'turnipChip', inKey: 'turnip', need: 2, energy: 2 },
  { key: 'potatoCake', inKey: 'potato', need: 2, energy: 2 },
  { key: 'jam', inKey: 'strawberry', need: 2, energy: 2 }
];

const craftPanel = createCamPanel(1024, 620, 1.3, -0.03, -1.12);
const CRAFT_ROW_Y = [214, 302, 390];
CRAFT_ROW_Y.forEach((y, i) => addPanelHit(craftPanel, { x: 44, y, w: 936, h: 74 }, { kind: 'craft', i }));
addPanelHit(craftPanel, { x: 900, y: 26, w: 90, h: 62 }, { kind: 'close' });

function openCraft() {
  if (craft.open || !state.running || state.fading) return;
  craft.open = true;
  state.paused = true;
  ui.craft.classList.remove('hidden');
  renderCraftList();
  highlight.visible = false;
  ui.prompt.classList.add('hidden');
  if (vr.active) { craftPanel.mesh.visible = true; drawCraftPanel(); }
  sfx(480, 0.06, 'sine', 0.03);
}

function closeCraft() {
  if (!craft.open) return;
  craft.open = false;
  state.paused = false;
  ui.craft.classList.add('hidden');
  craftPanel.mesh.visible = false;
}

function renderCraftList() {
  ui.craftList.innerHTML = '';
  RECIPES.forEach((r, i) => {
    const out = GOODS[r.key], inp = GOODS[r.inKey];
    const have = state.bag[r.inKey] || 0;
    const can = have >= r.need && state.energy >= r.energy;
    const el = document.createElement('div');
    el.className = 'shop-item';
    el.innerHTML = `
      <div class="sname">
        <span class="recipe-key">${i + 1}</span>
        <i>${inp.icon}→${out.icon}</i>
        <div><b>${out.name}</b><small>${inp.name} ×${r.need} <span class="rneed">(${have})</span> · 体力 ${r.energy} · 售价 ${out.sell}</small></div>
      </div>
      <button class="buy" data-craft="${i}" ${can ? '' : 'disabled'}>加工</button>`;
    ui.craftList.appendChild(el);
  });
  ui.craftList.querySelectorAll('[data-craft]').forEach(btn => {
    btn.addEventListener('click', () => craftRecipe(Number(btn.dataset.craft)));
  });
  ui.craftGold.textContent = state.gold;
}

function craftRecipe(i) {
  if (!craft.open) return;
  const r = RECIPES[i];
  if (!r) return;
  if ((state.bag[r.inKey] || 0) < r.need) {
    toast(`需要 ${r.need} 个${GOODS[r.inKey].name}`);
    return;
  }
  if (state.energy < r.energy) {
    toast('体力不足，先去睡一觉吧 🌙');
    return;
  }
  state.bag[r.inKey] -= r.need;
  state.energy -= r.energy;
  state.bag[r.key]++;
  sfx(520, 0.08, 'triangle');
  setTimeout(() => sfx(780, 0.1, 'triangle'), 90);
  toast(`加工完成：${GOODS[r.key].name} ×1`);
  updateHUD();
  renderCraftList();
  if (vr.active) drawCraftPanel();
}

function handleCraftPick(pick) {
  if (!pick) return;
  if (pick.kind === 'close') closeCraft();
  else if (pick.kind === 'craft') craftRecipe(pick.i);
}

function drawCraftPanel() {
  const c = craftPanel.ctx, W = craftPanel.cw, H = craftPanel.ch;
  c.clearRect(0, 0, W, H);
  c.fillStyle = 'rgba(255,252,246,0.97)';
  c.beginPath();
  c.roundRect(6, 6, W - 12, H - 12, 30);
  c.fill();
  c.strokeStyle = 'rgba(150,125,95,.28)';
  c.lineWidth = 4;
  c.stroke();

  c.fillStyle = '#7A9B57';
  c.font = 'bold 40px "Microsoft YaHei", sans-serif';
  c.fillText('老周工坊', 44, 82);
  c.fillStyle = '#A08A6C';
  c.font = '22px "Microsoft YaHei", sans-serif';
  c.fillText('消耗 2 份作物 + 2 体力 · 加工品售价更高', 44, 120);

  RECIPES.forEach((r, i) => {
    const out = GOODS[r.key], inp = GOODS[r.inKey];
    const y = CRAFT_ROW_Y[i];
    const have = state.bag[r.inKey] || 0;
    const can = have >= r.need && state.energy >= r.energy;
    c.fillStyle = can ? 'rgba(143,191,106,.2)' : 'rgba(190,170,140,.14)';
    c.beginPath();
    c.roundRect(44, y, 936, 74, 16);
    c.fill();
    c.fillStyle = '#5A4633';
    c.font = 'bold 27px "Microsoft YaHei", sans-serif';
    c.fillText(`${i + 1}.  ${inp.name} ×${r.need}  →  ${out.name}`, 68, y + 30);
    c.fillStyle = can ? '#6E9E4E' : '#A08A6C';
    c.font = '22px "Microsoft YaHei", sans-serif';
    c.fillText(`持有 ${have} · 售价 ${out.sell} · 体力 ${r.energy}`, 68, y + 60);
  });

  c.fillStyle = '#A08A6C';
  c.font = '22px "Microsoft YaHei", sans-serif';
  c.fillText(`体力 ${Math.round(state.energy)} / ${state.maxEnergy} · 金币 ${state.gold}`, 44, 552);
  c.font = '22px "Microsoft YaHei", sans-serif';
  c.fillText('✕', 934, 68);
  craftPanel.tex.needsUpdate = true;
}

document.getElementById('craftClose').addEventListener('click', closeCraft);
ui.craft.addEventListener('click', e => {
  if (e.target === ui.craft) closeCraft();
});

/* =========================================================
   小地图
   ========================================================= */
const mm = document.getElementById('minimap');
const mctx = mm.getContext('2d');
const MM = { size: 336, range: 26 };

const mmX = x => ((x + MM.range) / (MM.range * 2)) * MM.size;
const mmZ = z => ((z + MM.range) / (MM.range * 2)) * MM.size;
const mmS = v => (v / (MM.range * 2)) * MM.size;

function drawMinimap() {
  const S = MM.size;
  mctx.clearRect(0, 0, S, S);

  // 草地
  mctx.fillStyle = '#CFE5A8';
  mctx.fillRect(0, 0, S, S);

  // 农田底色
  mctx.fillStyle = '#BFD98F';
  mctx.fillRect(mmX(-13.6), mmZ(-1.4), mmS(10.6), mmS(8.2));

  // 河流
  mctx.fillStyle = '#8FD8DE';
  mctx.fillRect(mmX(15.9), 0, mmS(5.4), S);

  // 道路
  mctx.fillStyle = '#EBD9B2';
  // 主街
  mctx.fillRect(mmX(-18), mmZ(-6), mmS(36), mmS(4));
  // 竖向
  mctx.fillRect(mmX(-2), mmZ(-6), mmS(4), mmS(16));
  // 通往桥
  mctx.fillRect(mmX(-4), mmZ(6.3), mmS(26), mmS(3.4));
  // 农田入口
  mctx.fillRect(mmX(-9.1), mmZ(-3.4), mmS(2.2), mmS(4));
  // 广场
  mctx.beginPath();
  mctx.arc(mmX(0), mmZ(-8), mmS(7), 0, Math.PI * 2);
  mctx.fillStyle = '#F0E4CB';
  mctx.fill();

  // 喷泉
  mctx.beginPath();
  mctx.arc(mmX(0), mmZ(-8), mmS(2.6), 0, Math.PI * 2);
  mctx.fillStyle = '#A8DFE4';
  mctx.fill();

  // 木桥
  mctx.fillStyle = '#C9A177';
  mctx.fillRect(mmX(15.2), mmZ(6.3), mmS(6.6), mmS(3.4));

  // 农田
  plots.forEach(p => {
    mctx.fillStyle = p.crop
      ? (p.crop.stage >= CROPS[p.crop.type].days ? '#8CC152' : '#9C7B52')
      : '#B98B5E';
    mctx.fillRect(mmX(p.x - 0.95), mmZ(p.z - 0.95), mmS(1.9), mmS(1.9));
  });

  // 建筑
  mctx.fillStyle = '#E0A08E';
  mctx.fillRect(mmX(housePos.x - 4), mmZ(housePos.z - 3.1), mmS(8), mmS(6.2));
  mctx.fillStyle = '#8FADD1';
  mctx.fillRect(mmX(shopPos.x - 3.75), mmZ(shopPos.z - 3.1), mmS(7.5), mmS(6.2));

  // 树
  trees.forEach(t => {
    mctx.beginPath();
    mctx.arc(mmX(t.x), mmZ(t.z), mmS(t.r), 0, Math.PI * 2);
    mctx.fillStyle = t.pink ? '#F0A9C4' : '#7FB35C';
    mctx.fill();
  });

  // 鸡舍 / 工坊
  mctx.fillStyle = '#D8B07C';
  mctx.fillRect(mmX(COOP.x - 2), mmZ(COOP.z - 2), mmS(4), mmS(4));
  mctx.fillStyle = '#C98E6E';
  mctx.fillRect(mmX(WORKSHOP.x - 1.7), mmZ(WORKSHOP.z - 1.1), mmS(3.4), mmS(2.2));

  // 钓鱼点
  mctx.beginPath();
  mctx.arc(mmX(FISH_SPOT.x), mmZ(FISH_SPOT.z), 3.8, 0, Math.PI * 2);
  mctx.fillStyle = '#5FA8D8';
  mctx.fill();

  // 村民
  npcList.forEach(n => {
    mctx.beginPath();
    mctx.arc(mmX(n.x), mmZ(n.z), 4.4, 0, Math.PI * 2);
    mctx.fillStyle = n.quest.status === 'done' ? '#C3B49A' : '#E8B44A';
    mctx.fill();
    mctx.strokeStyle = '#fff';
    mctx.lineWidth = 1.5;
    mctx.stroke();
  });

  // 玩家
  const px = mmX(player.position.x);
  const pz = mmZ(player.position.z);
  const dirX = Math.sin(player.rotation.y);
  const dirY = Math.cos(player.rotation.y);
  const angle = Math.atan2(dirX, -dirY);

  mctx.save();
  mctx.translate(px, pz);
  mctx.rotate(angle);
  mctx.beginPath();
  mctx.moveTo(0, -9);
  mctx.lineTo(6.5, 7);
  mctx.lineTo(0, 3.5);
  mctx.lineTo(-6.5, 7);
  mctx.closePath();
  mctx.fillStyle = '#FFFFFF';
  mctx.strokeStyle = '#8A7358';
  mctx.lineWidth = 2;
  mctx.fill();
  mctx.stroke();
  mctx.restore();
}

// 给地图用的树坐标
const trees = [
  { x: -6.5, z: -13.5, r: 1.5, pink: true },
  { x: 6.5, z: -14, r: 1.5, pink: true },
  { x: -9.5, z: -2.5, r: 1.3, pink: true },
  { x: 14, z: 15, r: 1.4, pink: true },
  { x: -21, z: 12, r: 1.3, pink: true },
  { x: 2, z: -17, r: 1.3, pink: true },
  { x: -19, z: -2, r: 1.2, pink: false },
  { x: -18.5, z: 7, r: 1.1, pink: false },
  { x: -17, z: 15, r: 1.3, pink: false },
  { x: 5, z: -18, r: 1.2, pink: false },
  { x: -5, z: -18, r: 1.1, pink: false },
  { x: 23, z: -12, r: 1.2, pink: false },
  { x: 23.5, z: -1, r: 1.1, pink: false },
  { x: 9, z: 16, r: 1.2, pink: false },
  { x: -4, z: 15, r: 1.1, pink: false }
];

/* =========================================================
   昼夜循环 · 花瓣 · 萤火虫 · 星空 · 水面
   ========================================================= */
const SKY_KEYS = [
  { h: 5.5, sky: 0x2E3552, fog: 0x2E3552, sun: 0x94A9D8, sunI: 0.08, hemi: 0.26 },
  { h: 7, sky: 0xF6D5B4, fog: 0xF6D5B4, sun: 0xFFD3A0, sunI: 0.55, hemi: 0.7 },
  { h: 10, sky: 0xF6E9D2, fog: 0xF6E9D2, sun: 0xFFF2D4, sunI: 1.15, hemi: 0.95 },
  { h: 16.5, sky: 0xF6E9D2, fog: 0xF6E9D2, sun: 0xFFF2D4, sunI: 1.15, hemi: 0.95 },
  { h: 19, sky: 0xF3B893, fog: 0xF3B893, sun: 0xFFAE72, sunI: 0.6, hemi: 0.62 },
  { h: 21, sky: 0x333C60, fog: 0x333C60, sun: 0x9FB2E0, sunI: 0.10, hemi: 0.24 },
  { h: 26, sky: 0x272F4C, fog: 0x272F4C, sun: 0x9FB2E0, sunI: 0.06, hemi: 0.18 }
];
const _cA = new THREE.Color();
const _cB = new THREE.Color();
let nightFactor = 0;

function mixNum(a, b, f) { return a + (b - a) * f; }

function updateDayNight() {
  const h = state.minutes / 60;
  let i = 0;
  while (i < SKY_KEYS.length - 1 && h > SKY_KEYS[i + 1].h) i++;
  const a = SKY_KEYS[i];
  const b = SKY_KEYS[Math.min(i + 1, SKY_KEYS.length - 1)];
  const f = Math.min(1, Math.max(0, (h - a.h) / Math.max(0.001, b.h - a.h)));

  _cA.setHex(a.sky);
  _cB.setHex(b.sky);
  scene.background.copy(_cA).lerp(_cB, f);
  _cA.setHex(a.fog);
  _cB.setHex(b.fog);
  scene.fog.color.copy(_cA).lerp(_cB, f);
  _cA.setHex(a.sun);
  _cB.setHex(b.sun);
  sun.color.copy(_cA).lerp(_cB, f);
  sun.intensity = mixNum(a.sunI, b.sunI, f);
  hemi.intensity = mixNum(a.hemi, b.hemi, f);
  nightFactor = Math.min(1, Math.max(0, (0.55 - sun.intensity) / 0.5));
}

/* 柔和圆点贴图，粒子共用 */
const softDot = (() => {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 32;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(cv);
})();

/* 花瓣贴图：椭圆软边，比纯圆点更像花瓣 */
const petalTex = (() => {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 32;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(16, 16, 1, 16, 16, 15);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,236,243,.95)');
  g.addColorStop(1, 'rgba(255,214,228,0)');
  c.save();
  c.translate(16, 16);
  c.scale(1, 0.6);
  c.translate(-16, -16);
  c.fillStyle = g;
  c.beginPath();
  c.arc(16, 16, 15, 0, Math.PI * 2);
  c.fill();
  c.restore();
  return new THREE.CanvasTexture(cv);
})();

/* 花瓣 */
const PETAL_N = 130;
const petalSeeds = [];
const petalGeo = new THREE.BufferGeometry();
const petalArr = new Float32Array(PETAL_N * 3);
for (let i = 0; i < PETAL_N; i++) {
  petalArr[i * 3] = -22 + Math.random() * 44;
  petalArr[i * 3 + 1] = 0.6 + Math.random() * 8;
  petalArr[i * 3 + 2] = -22 + Math.random() * 44;
  petalSeeds.push({
    phase: Math.random() * 6.28,
    speed: 0.25 + Math.random() * 0.45,
    sway: 0.4 + Math.random() * 0.9
  });
}
petalGeo.setAttribute('position', new THREE.BufferAttribute(petalArr, 3));
const petals = new THREE.Points(petalGeo, new THREE.PointsMaterial({
  map: petalTex, color: 0xFFD3E1, size: 0.34, transparent: true,
  opacity: 0.92, depthWrite: false
}));
scene.add(petals);

/* 萤火虫 */
const FIRE_N = 68;
const fireSeeds = [];
const fireBase = [];
const fireGeo = new THREE.BufferGeometry();
const fireArr = new Float32Array(FIRE_N * 3);
for (let i = 0; i < FIRE_N; i++) {
  const a = Math.random() * Math.PI * 2;
  const r = 4 + Math.random() * 18;
  const x = Math.cos(a) * r;
  const z = Math.sin(a) * r;
  const y = 0.5 + Math.random() * 1.6;
  fireBase.push({ x, y, z });
  fireArr[i * 3] = x;
  fireArr[i * 3 + 1] = y;
  fireArr[i * 3 + 2] = z;
  fireSeeds.push({ phase: Math.random() * 6.28, speed: 0.7 + Math.random() * 1.2 });
}
fireGeo.setAttribute('position', new THREE.BufferAttribute(fireArr, 3));
const fireflies = new THREE.Points(fireGeo, new THREE.PointsMaterial({
  map: softDot, color: 0xFFE58A, size: 0.34, transparent: true,
  opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending
}));
scene.add(fireflies);

/* 星空 */
const STAR_N = 220;
const starGeo = new THREE.BufferGeometry();
const starArr = new Float32Array(STAR_N * 3);
for (let i = 0; i < STAR_N; i++) {
  const a = Math.random() * Math.PI * 2;
  const y = 12 + Math.random() * 70;
  const r = 60 + Math.random() * 70;
  starArr[i * 3] = Math.cos(a) * r;
  starArr[i * 3 + 1] = y;
  starArr[i * 3 + 2] = Math.sin(a) * r;
}
starGeo.setAttribute('position', new THREE.BufferAttribute(starArr, 3));
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
  map: softDot, color: 0xFFF6D0, size: 2.2, transparent: true,
  opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending
}));
stars.frustumCulled = false;
scene.add(stars);

function updateAmbient(dt, t) {
  // 花瓣飘落
  const pp = petalGeo.attributes.position;
  for (let i = 0; i < PETAL_N; i++) {
    const s = petalSeeds[i];
    let y = pp.getY(i) - s.speed * dt;
    let x = pp.getX(i) + Math.sin(t * 0.8 + s.phase) * s.sway * dt;
    let z = pp.getZ(i) + Math.cos(t * 0.6 + s.phase) * s.sway * 0.6 * dt;
    if (y < 0.15) {
      y = 7 + Math.random() * 3;
      x = -22 + Math.random() * 44;
      z = -22 + Math.random() * 44;
    }
    pp.setX(i, x);
    pp.setY(i, y);
    pp.setZ(i, z);
  }
  pp.needsUpdate = true;

  // 萤火虫
  const fp = fireGeo.attributes.position;
  for (let i = 0; i < FIRE_N; i++) {
    const b = fireBase[i], s = fireSeeds[i];
    fp.setX(i, b.x + Math.sin(t * 0.6 + s.phase) * 0.7);
    fp.setY(i, b.y + Math.sin(t * s.speed + s.phase) * 0.4);
    fp.setZ(i, b.z + Math.cos(t * 0.5 + s.phase) * 0.7);
  }
  fp.needsUpdate = true;
  fireflies.material.opacity = nightFactor * (0.55 + Math.sin(t * 2.2) * 0.15);
  stars.material.opacity = nightFactor * 0.85;
}

function updateWater(t) {
  const pos = river.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, Math.sin(x * 3.1 + t * 1.7) * 0.03 + Math.cos(y * 0.55 + t * 1.2) * 0.025);
  }
  pos.needsUpdate = true;
}

function updateNpcIdle(dt, t) {
  for (const n of npcList) {
    n.group.position.y = Math.sin(t * 1.4 + n.phase) * 0.014;
    n.head.rotation.y = Math.sin(t * 0.7 + n.phase) * 0.16;
    if (n.marker.visible) n.marker.position.y = 2.82 + Math.sin(t * 2 + n.phase) * 0.08;

    const dx = player.position.x - n.x;
    const dz = player.position.z - n.z;
    if (!dlg.open && dx * dx + dz * dz < 30) {
      const want = Math.atan2(dx, dz);
      let diff = want - n.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      n.group.rotation.y += diff * Math.min(1, dt * 2.2);
    }
  }
}

/* =========================================================
   主循环
   ========================================================= */
const clock = new THREE.Clock();
let frameCount = 0;
let lastPeriod = '';
const TIME_SPEED = 7; // 每现实秒 = 7 游戏分钟

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  // 树木轻摆
  const t = clock.elapsedTime;
  swayTargets.forEach(s => {
    s.obj.rotation.z = Math.sin(t * 0.8 + s.phase) * 0.022;
  });

  // 水波
  fountainWater.position.y = 0.66 + Math.sin(t * 1.6) * 0.012;

  // 环境：昼夜、粒子、水面、村民待机
  updateDayNight();
  updateAmbient(dt, t);
  updateWater(t);
  updateNpcIdle(dt, t);
  updateNameTags();

  if (state.running && !state.paused && !state.fading) {
    if (renderer.xr.isPresenting) {
      updateXR(dt);
      vr.panelTick += dt;
      if (vr.panelTick > 0.25) {
        vr.panelTick = 0;
        drawVRPanel();
      }
    } else if (simVR.active) {
      updateSimVR(dt);
    } else {
      updatePlayer(dt);
      updateCamera(dt);
    }

    updateChickens(dt, t);

    // 时间推进
    state.minutes += dt * TIME_SPEED;
    if (state.minutes >= 26 * 60) {
      state.minutes = 26 * 60;
      sleep();
    }

    // 交互目标
    currentTarget = findTarget();
    if (currentTarget) {
      highlight.visible = true;
      highlight.position.x = currentTarget.x;
      highlight.position.z = currentTarget.z;
      const pulse = 1 + Math.sin(t * 4) * 0.04;
      highlight.scale.setScalar(pulse);

      const p = promptFor(currentTarget);
      if (p) {
        ui.promptText.textContent = p;
        ui.prompt.classList.remove('hidden');
      } else {
        ui.prompt.classList.add('hidden');
      }
    } else {
      highlight.visible = false;
      ui.prompt.classList.add('hidden');
    }

    // 时间显示（每 6 帧刷新一次，减少 DOM 开销）
    frameCount++;
    if (frameCount % 6 === 0) {
      const pk = periodKey();
      ui.clock.textContent = `${fmtTime()} · ${periodLabel()}`;
      if (pk !== lastPeriod) {
        lastPeriod = pk;
        if (ui.sunIcon) ui.sunIcon.textContent = pk === 'night' ? '🌙' : pk === 'dusk' ? '🌇' : '☀';
      }
    }
  } else if (state.running && state.paused) {
    if (!simVR.active && !renderer.xr.isPresenting) updateCamera(dt);
  }

  // 钓鱼 QTE 在暂停状态下仍需推进
  if (fishing.active) updateFishing(dt);

  // 小地图
  if (frameCount % 4 === 0) drawMinimap();

  renderer.render(scene, camera);

  // 性能面板（F1 开关）
  if (perfVisible) {
    perfAcc += dt;
    perfFrames++;
    if (perfAcc >= 0.5) {
      const fps = perfFrames / perfAcc;
      const info = renderer.info.render;
      perfEl.textContent =
        `FPS ${fps.toFixed(0)} · Draw ${info.calls} · Tri ${(info.triangles / 1000).toFixed(1)}k · ` +
        `${renderer.xr.isPresenting ? 'VR 模式' : '桌面模式'}`;
      perfAcc = 0;
      perfFrames = 0;
    }
  }
}

/* =========================================================
   启动
   ========================================================= */
function startGame() {
  ui.start.classList.add('hidden');
  state.running = true;
  updateHUD();
  updateNpcMarkers();
  startBGM();
  // 相机立即就位
  const cp = Math.cos(cam.pitch);
  camera.position.set(
    player.position.x + Math.sin(cam.yaw) * cp * cam.dist,
    Math.sin(cam.pitch) * cam.dist,
    player.position.z + Math.cos(cam.yaw) * cp * cam.dist
  );
  camera.lookAt(player.position.x, 1.1, player.position.z);
  drawMinimap();
  toast('欢迎来到 Farm Ville，先去看看那块田吧 🌱');
}

document.getElementById('startBtn').addEventListener('click', startGame);
document.getElementById('audioBtn').addEventListener('click', e => {
  e.stopPropagation();
  toggleMute();
});

/* ---------- 操作说明面板 ---------- */
const helpEl = document.getElementById('help');
function openHelp() {
  state.paused = true;
  helpEl.classList.remove('hidden');
}
function closeHelp() {
  helpEl.classList.add('hidden');
  state.paused = false;
}
document.getElementById('helpBtn').addEventListener('click', openHelp);
document.getElementById('helpClose').addEventListener('click', closeHelp);
helpEl.addEventListener('click', e => {
  if (e.target === helpEl) closeHelp();
});

/* ---------- VR 舒适设置 ---------- */
const comfortEl = document.getElementById('comfort');

function renderComfort() {
  comfortEl.querySelectorAll('.comfort-row').forEach(row => {
    const key = row.dataset.key;
    const cur = vrSettings[key];
    row.querySelectorAll('button[data-val]').forEach(btn => {
      const v = btn.dataset.val;
      const on = typeof cur === 'boolean' ? v === String(cur) : String(cur) === v;
      btn.classList.toggle('active', on);
    });
  });
}

function openComfort() {
  state.paused = true;
  renderComfort();
  comfortEl.classList.remove('hidden');
}
function closeComfort() {
  comfortEl.classList.add('hidden');
  state.paused = false;
}
document.getElementById('comfortBtn').addEventListener('click', openComfort);
document.getElementById('comfortClose').addEventListener('click', closeComfort);
comfortEl.addEventListener('click', e => {
  if (e.target === comfortEl) { closeComfort(); return; }
  const btn = e.target.closest('button[data-val]');
  if (!btn) return;
  const key = btn.closest('.comfort-row').dataset.key;
  const raw = btn.dataset.val;
  if (!key) return;
  if (raw === 'true' || raw === 'false') vrSettings[key] = raw === 'true';
  else if (!isNaN(parseFloat(raw))) vrSettings[key] = parseFloat(raw);
  else vrSettings[key] = raw;

  if (key === 'shadow') setShadowQuality(renderer.xr.isPresenting ? vrSettings.shadow : 2048);
  if (key === 'vignette' && !vrSettings.vignette) {
    vignetteAlpha = 0;
    vignette.visible = false;
  }
  saveVRSettings();
  applyVRSettings();
  renderComfort();
});
renderComfort();

/* ---------- 性能面板 ---------- */
const perfEl = document.getElementById('perf');
let perfVisible = false;
let perfAcc = 0;
let perfFrames = 0;
function togglePerf() {
  perfVisible = !perfVisible;
  perfEl.classList.toggle('hidden', !perfVisible);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

updateHUD();
drawMinimap();
animate();

// 便于调试与试玩排查
window.QH = {
  state, player, camera, plots, CROPS, GOODS, cam, simVR, enterSimVR, exitSimVR,
  npcList, NPC_QUESTS, chickens, fishing, craft, RECIPES, dlg,
  petals, stars, fireflies, nightFactor: () => nightFactor,
  startDialogue, closeDialogue, advanceDialogue, pickDialogueOption,
  startFishing, strikeFishing, endFishing, interactChicken, updateFishing,
  sleep,
  openCraft, closeCraft, craftRecipe,
  updateHUD, updateDayNight,
  bgm,
  setTime(h) { state.minutes = h * 60; updateDayNight(); }
};
