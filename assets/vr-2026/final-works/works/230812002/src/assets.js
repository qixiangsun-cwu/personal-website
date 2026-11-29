/**
 * assets.js —— 可复用模型资产工厂（程序化建模）+ 贴图 / 材质库
 *
 * 设计意图：
 *  - 所有资产以"工厂函数 + 参数"的方式生成，可被任意实例化（bench 长度、盆栽尺寸、画框尺寸）
 *  - 静态重复件（轨道灯、踢脚线、画框背板）在 world.js 里合批成单一 geometry，压 draw call
 *  - 统计信息通过 AssetRegistry 暴露给 HUD，用于证明"资产被复用"
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ================= 资产登记表 ================= */
class AssetRegistry {
  constructor() { this.assets = new Map(); }
  define(name, meta) {
    const rec = { name, ...meta, instances: 0 };
    this.assets.set(name, rec);
    return rec;
  }
  use(name, n = 1) {
    const rec = this.assets.get(name);
    if (rec) rec.instances += n;
  }
  summary() {
    const list = [...this.assets.values()];
    return {
      kinds: list.length,
      instances: list.reduce((s, a) => s + a.instances, 0),
      list: list.map(a => ({ name: a.name, kind: a.kind, instances: a.instances })),
    };
  }
}
export const Assets = new AssetRegistry();

/* ================= 程序化贴图 ================= */

function canvasTex(canvas, { srgb = true, repeat = null, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

/** 浅樱木地板：1 tile = 4m × 4m */
export function makeWoodTexture(aniso = 8) {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#dcc0be';
  ctx.fillRect(0, 0, S, S);

  const rows = 14;
  const rowH = S / rows;
  for (let r = 0; r < rows; r++) {
    const shade = 0.90 + ((r * 37) % 13) / 13 * 0.20;
    const base = [228 * shade, 197 * shade, 193 * shade];
    ctx.fillStyle = `rgb(${base.map(v => Math.min(255, v | 0)).join(',')})`;
    ctx.fillRect(0, r * rowH, S, rowH - 1);

    // 木纹
    for (let i = 0; i < 60; i++) {
      const y = r * rowH + Math.random() * rowH;
      const dark = Math.random() > 0.45;
      ctx.strokeStyle = dark
        ? `rgba(150,106,112,${0.04 + Math.random() * 0.12})`
        : `rgba(252,232,232,${0.05 + Math.random() * 0.14})`;
      ctx.lineWidth = 0.6 + Math.random() * 2.2;
      ctx.beginPath();
      ctx.moveTo(-10, y);
      let yy = y;
      for (let x = 0; x < S + 20; x += 40) {
        yy += (Math.random() - 0.5) * 3.2;
        ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    // 板缝
    ctx.fillStyle = 'rgba(126,92,98,0.34)';
    ctx.fillRect(0, r * rowH + rowH - 2, S, 2);
    // 错缝
    const joint = ((r * 431) % S);
    ctx.fillRect(joint, r * rowH, 2, rowH);
    // 节疤
    if (r % 4 === 1) {
      const kx = ((r * 197) % S), ky = r * rowH + rowH * 0.5;
      const g = ctx.createRadialGradient(kx, ky, 1, kx, ky, 12);
      g.addColorStop(0, 'rgba(150,108,112,0.45)');
      g.addColorStop(1, 'rgba(150,108,112,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(kx, ky, 14, 7, 0, 0, 6.3); ctx.fill();
    }
  }
  return canvasTex(c, { repeat: [2.2, 1.6], aniso });
}

/** 墙面：极淡的抹灰颗粒（樱白） */
export function makePlasterTexture(aniso = 8) {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fdf3f4';
  ctx.fillRect(0, 0, S, S);
  const img = ctx.getImageData(0, 0, S, S);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 9;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  for (let i = 0; i < 220; i++) {
    ctx.strokeStyle = `rgba(238,206,214,${0.06 + Math.random() * 0.10})`;
    ctx.lineWidth = 0.7 + Math.random() * 1.6;
    const x = Math.random() * S, y = Math.random() * S;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (Math.random() - 0.5) * 90, y + (Math.random() - 0.5) * 18); ctx.stroke();
  }
  return canvasTex(c, { repeat: [3, 2], aniso });
}

/** 径向渐变（光晕 / 接触阴影） */
export function makeRadialTexture(stops = [[0, 'rgba(0,0,0,0.55)'], [1, 'rgba(0,0,0,0)']], size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvasTex(c, { srgb: false });
}

/** 光锥渐变（上亮下透） */
export function makeConeTexture() {
  const w = 64, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,226,234,0.5)');
  g.addColorStop(0.45, 'rgba(255,214,226,0.16)');
  g.addColorStop(1, 'rgba(255,214,226,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // 横向柔和
  const gx = ctx.createLinearGradient(0, 0, w, 0);
  gx.addColorStop(0, 'rgba(0,0,0,1)');
  gx.addColorStop(0.5, 'rgba(0,0,0,0)');
  gx.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = gx;
  ctx.fillRect(0, 0, w, h);
  return canvasTex(c);
}

export const RADIAL_SOFT = makeRadialTexture([[0, 'rgba(0,0,0,0.5)'], [0.55, 'rgba(0,0,0,0.24)'], [1, 'rgba(0,0,0,0)']]);
export const HALO_TEX = makeRadialTexture([[0, 'rgba(255,214,228,0.0)'], [0.62, 'rgba(255,176,201,0.55)'], [1, 'rgba(255,150,185,0)']]);

/* ================= 材质库 ================= */
export const MAT = {};

export function initMaterials({ woodTex, plasterTex, aniso = 8 } = {}) {
  const wood = woodTex || makeWoodTexture(aniso);
  const plaster = plasterTex || makePlasterTexture(aniso);

  MAT.floor = new THREE.MeshStandardMaterial({
    map: wood, color: 0xffffff, roughness: 0.55, metalness: 0.02, envMapIntensity: 0.45,
  });
  MAT.wall = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.97, metalness: 0, envMapIntensity: 0.22,
    map: plaster,
  });
  MAT.ceiling = new THREE.MeshStandardMaterial({
    color: 0xfff6f7, roughness: 1, metalness: 0, envMapIntensity: 0.12,
    emissive: 0xd9b8c0, emissiveIntensity: 0.55,
  });
  MAT.baseboard = new THREE.MeshStandardMaterial({ color: 0xdcb7bc, roughness: 0.5, metalness: 0.2, envMapIntensity: 0.4 });
  MAT.frameDark = new THREE.MeshStandardMaterial({ color: 0xfdf3f2, roughness: 0.34, metalness: 0.12, envMapIntensity: 0.9 });
  MAT.frameEdge = new THREE.MeshStandardMaterial({ color: 0xf3dbe0, roughness: 0.4, metalness: 0.15, envMapIntensity: 0.9 });
  MAT.brass = new THREE.MeshStandardMaterial({ color: 0xe2a6b3, roughness: 0.28, metalness: 0.72, envMapIntensity: 1.6 });
  MAT.brassDim = new THREE.MeshStandardMaterial({ color: 0xd39aa6, roughness: 0.4, metalness: 0.7, envMapIntensity: 1.2 });
  MAT.steel = new THREE.MeshStandardMaterial({ color: 0xd8b9be, roughness: 0.32, metalness: 0.8, envMapIntensity: 1.0 });
  MAT.benchWood = new THREE.MeshStandardMaterial({ color: 0xd2a7a4, roughness: 0.48, metalness: 0.04, envMapIntensity: 0.55 });
  // 画架：浅樱木 + 板背硬卡纸色
  MAT.easelWood = new THREE.MeshStandardMaterial({ color: 0xd9b6b0, roughness: 0.72, metalness: 0.03, envMapIntensity: 0.42 });
  MAT.easelBoard = new THREE.MeshStandardMaterial({ color: 0xf6e7e4, roughness: 0.88, metalness: 0.02, envMapIntensity: 0.3 });
  // 吊灯：樱粉金属骨架
  MAT.lampMetal = new THREE.MeshStandardMaterial({
    color: 0xf3bccb, roughness: 0.30, metalness: 0.50, envMapIntensity: 1.6,
    emissive: 0xd98fa4, emissiveIntensity: 0.22,
  });
  MAT.mat = new THREE.MeshStandardMaterial({ color: 0xfff8f7, roughness: 0.92, metalness: 0 });
  MAT.leaf = new THREE.MeshStandardMaterial({ color: 0x4f6b4a, roughness: 0.72, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.5 });
  MAT.pot = new THREE.MeshStandardMaterial({ color: 0xe8d2d0, roughness: 0.82, metalness: 0.05 });
  MAT.stone = new THREE.MeshStandardMaterial({ color: 0xf6e4e6, roughness: 0.6, metalness: 0.08, envMapIntensity: 0.5 });
  MAT.emissiveWarm = new THREE.MeshBasicMaterial({ color: 0xffe8ee });
  MAT.black = new THREE.MeshStandardMaterial({ color: 0x8d6a72, roughness: 0.55, metalness: 0.45 });
  MAT.crystal = new THREE.MeshPhysicalMaterial({
    color: 0xf7b9cb, roughness: 0.06, metalness: 0.10, envMapIntensity: 3.2,
    emissive: 0xff9dbc, emissiveIntensity: 0.42,
    clearcoat: 1.0, clearcoatRoughness: 0.05,
    transparent: true, opacity: 0.88, side: THREE.DoubleSide,
  });
  return MAT;
}

/* ================= 资产工厂 ================= */

Assets.define('PictureFrame', { kind: 'procedural', desc: '画框（背板 + 亚麻内衬 + 铜边条），按尺寸参数化' });
Assets.define('MuseumBench', { kind: 'procedural', desc: '长椅（木条 + 钢腿），按长度参数化' });
Assets.define('TrackSpot', { kind: 'procedural', desc: '轨道射灯（灯体 + 透镜 + 灯锥）' });
Assets.define('FiddleFigPlant', { kind: 'procedural', desc: '盆栽绿植（车削花盆 + 程序化叶片）' });
Assets.define('WallLabel', { kind: 'procedural', desc: '展签（黄铜压条 + 亚克力面）' });
Assets.define('Pedestal', { kind: 'procedural', desc: '雕塑基座（石材 + 铜嵌条）' });
Assets.define('XRController', { kind: 'procedural', desc: 'VR 手柄可视化 + 射线' });
Assets.define('PrefaceBoard', { kind: 'procedural', desc: '展览前言展板（落地式）' });
Assets.define('BronzeVessel', { kind: 'glb', desc: 'assets/models/bronze_vessel.glb（手写 glTF 2.0 二进制，旋成体）' });

/**
 * 画框资产：背板 + 内衬 + 顶部铜条
 * @returns {THREE.Group} group.userData.canvasSlot 为画布平面挂点
 */
export function createFrameAsset({ width, height, mat = MAT.frameDark, accent = MAT.brassDim }) {
  const g = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.BoxGeometry(width + 0.05, height + 0.05, 0.035), mat);
  plate.position.z = 0;
  plate.castShadow = false;
  plate.receiveShadow = true;
  g.add(plate);

  // 内侧亚麻衬边
  const inner = new THREE.Mesh(new THREE.BoxGeometry(width + 0.012, height + 0.012, 0.02), MAT.mat);
  inner.position.z = 0.022;
  g.add(inner);

  // 顶部细铜线（视觉焦点，用于识别"这是一件作品"）
  const edge = new THREE.Mesh(new THREE.BoxGeometry(width + 0.05, 0.008, 0.006), accent);
  edge.position.set(0, (height + 0.05) / 2, 0.02);
  g.add(edge);

  Assets.use('PictureFrame');
  g.userData.kind = 'PictureFrame';
  return g;
}

/** 长椅 */
export function createBenchAsset(len = 2.4) {
  const g = new THREE.Group();
  const seatY = 0.44;
  const slatH = 0.036;
  const slats = 4;
  const d = 0.42;

  const woodGeos = [];
  for (let i = 0; i < slats; i++) {
    const geo = new THREE.BoxGeometry(len, slatH, d / slats - 0.012);
    geo.translate(0, seatY, (i - (slats - 1) / 2) * (d / slats));
    woodGeos.push(geo);
  }
  // 扶手横档
  const railGeo = new THREE.BoxGeometry(len, 0.05, 0.04);
  railGeo.translate(0, seatY - 0.06, -d / 2 + 0.02);
  woodGeos.push(railGeo);
  const wood = new THREE.Mesh(mergeGeometries(woodGeos), MAT.benchWood);
  wood.castShadow = true;
  wood.receiveShadow = true;
  g.add(wood);

  // 钢腿
  const legGeos = [];
  const legInset = 0.28;
  for (const sx of [-1, 1]) {
    const x = sx * (len / 2 - legInset);
    const leg = new THREE.BoxGeometry(0.035, seatY - 0.02, d * 0.86);
    leg.translate(x, (seatY - 0.02) / 2, 0);
    legGeos.push(leg);
    const foot = new THREE.BoxGeometry(0.05, 0.02, 0.5);
    foot.translate(x, 0.01, 0);
    legGeos.push(foot);
  }
  const steel = new THREE.Mesh(mergeGeometries(legGeos), MAT.steel);
  steel.castShadow = true;
  g.add(steel);

  g.userData.kind = 'MuseumBench';
  Assets.use('MuseumBench');
  return g;
}

/** 轨道射灯（灯体，可合批） */
export function createSpotGeometry(aimDir = new THREE.Vector3(0, -1, 0)) {
  const parts = [];
  // 轨道卡扣
  const clamp = new THREE.CylinderGeometry(0.028, 0.034, 0.06, 12);
  clamp.translate(0, 0.03, 0);
  parts.push(clamp);
  // 支臂
  const arm = new THREE.CylinderGeometry(0.011, 0.011, 0.10, 8);
  arm.translate(0, -0.05, 0);
  parts.push(arm);
  // 灯头（沿 aim 方向）
  const head = new THREE.CylinderGeometry(0.052, 0.042, 0.14, 16, 1, true);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), aimDir.clone().normalize());
  head.applyQuaternion(q);
  head.translate(aimDir.x * 0.06, -0.10 + aimDir.y * 0.06, aimDir.z * 0.06);
  parts.push(head);
  return mergeGeometries(parts);
}

export function createSpotLensGeometry(aimDir = new THREE.Vector3(0, -1, 0)) {
  const disc = new THREE.CircleGeometry(0.044, 16);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), aimDir.clone().normalize());
  disc.applyQuaternion(q);
  disc.translate(aimDir.x * 0.132, -0.10 + aimDir.y * 0.132, aimDir.z * 0.132);
  return disc;
}

/** 盆栽 */
export function createPlantAsset(scale = 1, seed = 1) {
  const g = new THREE.Group();
  const potProfile = [];
  const H = 0.42;
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const r = 0.20 - 0.035 * t * t + (t > 0.92 ? 0.018 : 0);
    potProfile.push(new THREE.Vector2(r, t * H));
  }
  potProfile.push(new THREE.Vector2(0.17, H));
  const pot = new THREE.Mesh(new THREE.LatheGeometry(potProfile, 24), MAT.pot);
  pot.castShadow = true;
  g.add(pot);

  const soil = new THREE.Mesh(new THREE.CircleGeometry(0.175, 20), new THREE.MeshStandardMaterial({ color: 0x2c2419, roughness: 1 }));
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = H - 0.01;
  g.add(soil);

  // 叶片：椭圆 + 轻微弯曲
  let rnd = seed * 9301 + 49297;
  const rand = () => { rnd = (rnd * 9301 + 49297) % 233280; return rnd / 233280; };

  const leafGeos = [];
  const n = 17;
  for (let i = 0; i < n; i++) {
    const shape = new THREE.Shape();
    const L = 0.30 + rand() * 0.20;
    const W = 0.115 + rand() * 0.06;
    shape.moveTo(0, 0);
    shape.bezierCurveTo(W, L * 0.35, W * 0.75, L * 0.85, 0, L);
    shape.bezierCurveTo(-W * 0.75, L * 0.85, -W, L * 0.35, 0, 0);
    const geo = new THREE.ShapeGeometry(shape, 8);
    // 弯曲
    const pos = geo.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v);
      pos.setZ(v, -Math.pow(y / L, 2) * 0.16 * L);
    }
    geo.computeVertexNormals();
    const a = (i / n) * Math.PI * 2 + rand() * 0.9;
    const tilt = 0.42 + rand() * 0.55;
    const m = new THREE.Matrix4()
      .makeRotationY(a)
      .multiply(new THREE.Matrix4().makeRotationX(tilt))
      .multiply(new THREE.Matrix4().makeTranslation(0, H + 0.05 + rand() * 0.55, 0.02));
    geo.applyMatrix4(m);
    leafGeos.push(geo);
  }
  const leaves = new THREE.Mesh(mergeGeometries(leafGeos), MAT.leaf);
  leaves.castShadow = true;
  g.add(leaves);

  // 枝干
  const stems = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const st = new THREE.CylinderGeometry(0.006, 0.009, 0.55, 5);
    st.translate(0, 0.27, 0);
    st.applyMatrix4(new THREE.Matrix4().makeRotationZ((rand() - 0.5) * 0.3));
    st.applyMatrix4(new THREE.Matrix4().makeRotationY(a));
    st.applyMatrix4(new THREE.Matrix4().makeTranslation(0, H, 0));
    stems.push(st);
  }
  const stemMesh = new THREE.Mesh(mergeGeometries(stems), new THREE.MeshStandardMaterial({ color: 0x4a3d28, roughness: 0.9 }));
  stemMesh.scale.setScalar(0.92);
  g.add(stemMesh);

  g.scale.setScalar(scale);
  g.userData.kind = 'FiddleFigPlant';
  Assets.use('FiddleFigPlant');
  return g;
}

/** 展签：黄铜压条 + 文字面板 */
export function createLabelAsset(canvas, { w = 0.3, h = 0.16 } = {}) {
  const g = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.BoxGeometry(w + 0.012, h + 0.012, 0.008), MAT.brassDim);
  g.add(plate);
  const tex = canvasTex(canvas);
  tex.anisotropy = 8;
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })
  );
  face.position.z = 0.006;
  g.add(face);
  g.userData.kind = 'WallLabel';
  g.userData.face = face;
  Assets.use('WallLabel');
  return g;
}

/** 基座 + 铜嵌条 */
export function createPedestalAsset({ w = 0.62, h = 0.86, d = 0.62 } = {}) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), MAT.stone);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.006, 0.012, d + 0.006), MAT.brassDim);
  trim.position.y = h - 0.008;
  g.add(trim);
  const foot = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.02, d + 0.04), MAT.baseboard);
  foot.position.y = 0.01;
  g.add(foot);
  g.userData.kind = 'Pedestal';
  Assets.use('Pedestal');
  return g;
}

/** 接触阴影（低成本伪 AO，替代实时阴影） */
export function createContactShadow(w, d, opacity = 0.34) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({ map: RADIAL_SOFT, transparent: true, opacity, depthWrite: false, color: 0x000000 })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.004;
  m.renderOrder = 1;
  return m;
}

/** 文字面板通用 */
export function createTextPanel(canvas, width, height, { transparent = true, basic = true, opacity = 1 } = {}) {
  const tex = canvasTex(canvas);
  tex.anisotropy = 8;
  const mat = basic
    ? new THREE.MeshBasicMaterial({ map: tex, transparent, toneMapped: false, opacity })
    : new THREE.MeshStandardMaterial({ map: tex, transparent, roughness: 0.9, opacity });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  mesh.userData.tex = tex;
  return mesh;
}

/** VR 手柄可视化 */
export function createXRControllerVisual() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.075, 4, 12), MAT.black);
  body.rotation.x = Math.PI / 2.4;
  body.position.set(0, 0, -0.03);
  g.add(body);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.005, 8, 20), MAT.steel);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0, 0.012, -0.06);
  g.add(ring);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 8), MAT.brass);
  tip.position.set(0, 0.005, -0.105);
  g.add(tip);
  g.userData.kind = 'XRController';
  Assets.use('XRController');
  return g;
}

/** 射线可视化（带渐隐） */
export function createRayLine(color = 0xd9b778) {
  const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.75 });
  const line = new THREE.Line(geo, mat);
  line.scale.z = 3;
  return line;
}
