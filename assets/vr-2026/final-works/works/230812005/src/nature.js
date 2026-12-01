import * as THREE from 'three';
import { noise2, noise3, fbm2, fbm3, ridged } from './noise.js';
import {
  mat, rand, makeDanxiaTexture, makeDanxiaNormal,
  makeBarkTexture, makeFoliageTexture, makeCobbleTexture,
} from './props.js';

/* ============================================================
   天师府外景：地面铺装 / 丹霞远山 / 方山崖壁 / 古樟 / 银杏
   ============================================================ */

/* ───────── 庭院铺地 ───────── */
export function makeGround(w = 170, d = 210) {
  const g = new THREE.Group();

  // 泥土底（庭院外）
  const soil = new THREE.Mesh(new THREE.PlaneGeometry(w, d, 40, 40),
    new THREE.MeshStandardMaterial({ color: 0x6d6a52, roughness: 1 }));
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = -0.06;
  soil.receiveShadow = true;
  g.add(soil);

  // 青石板面
  const paveMat = new THREE.MeshStandardMaterial({
    map: makeCobbleTexture(10, 16), color: 0xcfcab8, roughness: 0.96,
  });
  const pave = new THREE.Mesh(new THREE.PlaneGeometry(76, 150), paveMat);
  pave.rotation.x = -Math.PI / 2;
  pave.position.y = 0;
  pave.receiveShadow = true;
  g.add(pave);

  // 中轴御道（略高，条石）
  const pathMat = new THREE.MeshStandardMaterial({
    map: makeCobbleTexture(2, 60), color: 0xdcd6c2, roughness: 0.93,
  });
  const path = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.1, 150), pathMat);
  path.position.y = 0.04;
  path.receiveShadow = true;
  g.add(path);

  // 御道两侧石牙子
  for (const sx of [-1, 1]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 150), mat(0xa9a493, { roughness: 0.95 }));
    edge.position.set(sx * 3.4, 0.07, 0);
    edge.receiveShadow = true;
    g.add(edge);
  }

  // 庭院外草地边缘
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x5d7048, roughness: 1 });
  for (const sx of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(18, 150, 8, 40), grassMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(sx * 47, -0.02, 0);
    const p = strip.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 0.6) * 0.06);
    strip.geometry.computeVertexNormals();
    strip.receiveShadow = true;
    g.add(strip);
  }
  return g;
}

/* ───────── 丹霞远山环 ───────── */
export function makeMountainRing(radius = 130, height = 34) {
  const size = radius * 2.6;
  const seg = 150;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = [];
  const cLow = new THREE.Color(0xb9c6a0);
  const cMid = new THREE.Color(0xd8a58a);
  const cHi = new THREE.Color(0xeccaa8);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const dist = Math.hypot(x, z);
    const mask = THREE.MathUtils.smoothstep(dist, radius * 0.5, radius * 0.8);
    const rr = ridged(x * 0.011 + 3.1, z * 0.011 - 1.7, 4);
    const fb = fbm2(x * 0.026, z * 0.026, 4);
    const h = (Math.pow(rr, 1.7) * height + fb * 5) * mask;
    pos.setY(i, h - 0.5 + fbm2(x * 0.3, z * 0.3, 2) * 0.2);
    const t = THREE.MathUtils.clamp(h / height, 0, 1);
    const c = cLow.clone().lerp(cMid, THREE.MathUtils.smoothstep(t, 0.06, 0.42));
    c.lerp(cHi, THREE.MathUtils.smoothstep(t, 0.45, 0.95) * 0.8);
    c.offsetHSL(rand(-0.012, 0.012), rand(-0.04, 0.04), rand(-0.03, 0.03));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const m = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, metalness: 0,
    map: makeDanxiaTexture(1.6), normalMap: makeDanxiaNormal(1.6),
    normalScale: new THREE.Vector2(0.55, 0.55),
  });
  const mesh = new THREE.Mesh(geo, m);
  mesh.receiveShadow = true;
  return mesh;
}

/* ───────── 丹霞方山（噪声柱状山体，避免方块感） ───────── */
export function makeMesa(w = 46, h = 30, d = 26, opt = {}) {
  const R = w * 0.5;
  const geo = new THREE.CylinderGeometry(R * 0.74, R, h, 44, 26, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-4) continue;
    const a = Math.atan2(z, x);
    const t = (y + h / 2) / h;
    // 垂直冲沟 + 大尺度鼓胀
    const flute = 1 + 0.13 * noise2(a * 3.2, y * 0.05) + 0.07 * noise2(a * 8.5, y * 0.14);
    const bulge = 1 + 0.10 * fbm2(a * 2.0, y * 0.04, 3);
    // 顶部收分、底部裙坡（圆角，不出现硬边）
    const taper = 1 - 0.20 * Math.pow(t, 2.2);
    const skirt = 1 + 0.17 * Math.pow(1 - t, 3);
    const nj = noise2(a * 1.4 + 3.7, y * 0.03) * 1.2;
    const nr = r * flute * bulge * taper * skirt + nj;
    pos.setX(i, Math.cos(a) * nr);
    pos.setZ(i, Math.sin(a) * nr * (d / w));
    pos.setY(i, y + fbm2(a * 2.2, t * 3, 2) * 1.1 * t);
  }
  geo.computeVertexNormals();
  geo.translate(0, h / 2 - 1.5, 0);

  const rockMat = new THREE.MeshStandardMaterial({
    map: makeDanxiaTexture(0.9), normalMap: makeDanxiaNormal(0.9),
    normalScale: new THREE.Vector2(1.1, 1.1), roughness: 1, metalness: 0,
  });
  const mesh = new THREE.Mesh(geo, rockMat);
  mesh.castShadow = true; mesh.receiveShadow = true;

  // 顶部植被（群状，不是单片纸）
  const foliage = makeFoliageTexture();
  const leafMat = new THREE.MeshStandardMaterial({
    map: foliage, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1,
  });
  const capCount = opt.capCount ?? 16;
  for (let i = 0; i < capCount; i++) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(rand(3, 6), rand(3, 6)), leafMat);
    plane.position.set(rand(-w * 0.36, w * 0.36), h - 1.6 + rand(-0.4, 0.6), rand(-d * 0.32, d * 0.32));
    plane.rotation.set(rand(-0.2, 0.2), Math.random() * Math.PI, rand(-0.15, 0.15));
    plane.castShadow = true;
    mesh.add(plane);
  }
  return mesh;
}

/* ───────── 古樟（树干 + 连生分枝 + 树冠） ───────── */
export function makeCamphor(scale = 1, opt = {}) {
  const g = new THREE.Group();
  const barkMap = makeBarkTexture(1.6);
  const barkMat = new THREE.MeshStandardMaterial({ map: barkMap, color: 0xb6a189, roughness: 1 });
  const foliageMap = makeFoliageTexture();
  const leafMat = new THREE.MeshStandardMaterial({
    map: foliageMap, color: opt.leafTint ?? 0xffffff,
    transparent: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1,
  });
  const blobMat = new THREE.MeshStandardMaterial({
    color: opt.blobTint ?? 0x3d5b35, roughness: 1, flatShading: false,
  });

  const H = 3.2;
  // 主干（自下而上微微收分、带扭曲）
  const trunkPts = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    trunkPts.push(new THREE.Vector3(
      Math.sin(t * 2.2) * 0.16 + (opt.lean ?? 0) * t,
      t * H,
      Math.cos(t * 1.7) * 0.1,
    ));
  }
  const trunkCurve = new THREE.CatmullRomCurve3(trunkPts);
  const trunkGeo = new THREE.TubeGeometry(trunkCurve, 18, 0.36, 10, false);
  // 上细下粗
  {
    const p = trunkGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const t = THREE.MathUtils.clamp(y / H, 0, 1);
      const k = 1 - t * 0.55;
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    trunkGeo.computeVertexNormals();
  }
  const trunk = new THREE.Mesh(trunkGeo, barkMat);
  trunk.castShadow = true; trunk.receiveShadow = true;
  g.add(trunk);

  // 根盘（隆起的板根）
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    const rootCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 0.5, 0),
      new THREE.Vector3(Math.cos(a) * 0.6, 0.12, Math.sin(a) * 0.6),
      new THREE.Vector3(Math.cos(a) * 1.15, -0.02, Math.sin(a) * 1.15),
    );
    const root = new THREE.Mesh(new THREE.TubeGeometry(rootCurve, 8, 0.16, 6, false), barkMat);
    root.castShadow = true; g.add(root);
  }

  // 分枝：起点落在主干表面，保证连接
  const branchCount = opt.branches ?? 5;
  const tips = [];
  for (let i = 0; i < branchCount; i++) {
    const baseT = 0.58 + (i / branchCount) * 0.36;
    const baseY = baseT * H;
    const a = (i / branchCount) * Math.PI * 2 + rand(-0.3, 0.3);
    const reach = rand(2.0, 3.4);
    const up = rand(1.2, 2.4);
    const start = new THREE.Vector3(Math.cos(a) * 0.16, baseY, Math.sin(a) * 0.14);
    const mid = new THREE.Vector3(Math.cos(a) * reach * 0.55, baseY + up * 0.55, Math.sin(a) * reach * 0.55);
    const end = new THREE.Vector3(Math.cos(a) * reach, baseY + up, Math.sin(a) * reach);
    const curve = new THREE.CatmullRomCurve3([start, mid, end]);
    const thick = 0.19 - i * 0.012;
    const geo = new THREE.TubeGeometry(curve, 12, thick, 7, false);
    const br = new THREE.Mesh(geo, barkMat);
    br.castShadow = true;
    g.add(br);
    tips.push({ pos: end, r: rand(0.9, 1.35) });
    // 次级枝
    for (let k = 0; k < 2; k++) {
      const a2 = a + rand(-0.7, 0.7);
      const s2 = new THREE.Vector3().lerpVectors(mid, end, rand(0.4, 0.85));
      const e2 = s2.clone().add(new THREE.Vector3(Math.cos(a2) * rand(0.8, 1.5), rand(0.5, 1.2), Math.sin(a2) * rand(0.8, 1.5)));
      const c2 = new THREE.QuadraticBezierCurve3(s2, s2.clone().lerp(e2, 0.5).add(new THREE.Vector3(0, 0.25, 0)), e2);
      const b2 = new THREE.Mesh(new THREE.TubeGeometry(c2, 8, 0.09, 6, false), barkMat);
      b2.castShadow = true;
      g.add(b2);
      tips.push({ pos: e2, r: rand(0.65, 1.0) });
    }
  }

  // 树冠：多个小叶团 + 交叉贴图，避免整块“金色石头”
  for (const tip of tips) {
    const r = tip.r;
    for (let b = 0; b < 3; b++) {
      const br = r * 0.5;
      const blobGeo = new THREE.IcosahedronGeometry(br, 2);
      const bp = blobGeo.attributes.position;
      for (let i = 0; i < bp.count; i++) {
        const vx = bp.getX(i), vy = bp.getY(i), vz = bp.getZ(i);
        const n = fbm3(vx * 3.2, vy * 3.2, vz * 3.2, 3, 2, 0.5) * 0.3;
        bp.setXYZ(i, vx * (1 + n), vy * (1 + n) * 0.85, vz * (1 + n));
      }
      blobGeo.computeVertexNormals();
      const blob = new THREE.Mesh(blobGeo, blobMat);
      const a = (b / 3) * Math.PI * 2;
      blob.position.copy(tip.pos).add(new THREE.Vector3(
        Math.cos(a) * br * 0.55, br * 0.5 + rand(-0.1, 0.2), Math.sin(a) * br * 0.55));
      blob.castShadow = true;
      g.add(blob);
    }
    for (let k = 0; k < 7; k++) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(r * 2.3, r * 2.3), leafMat);
      const ang = (k / 7) * Math.PI * 2;
      plane.position.copy(tip.pos).add(new THREE.Vector3(
        Math.cos(ang) * r * 0.42, r * 0.42 + rand(-0.15, 0.45), Math.sin(ang) * r * 0.42));
      plane.rotation.set(rand(-0.3, 0.3), ang + Math.PI / 2, rand(-0.25, 0.25));
      plane.castShadow = true;
      g.add(plane);
    }
  }

  g.scale.setScalar(scale);
  g.userData.height = (H + 3) * scale;
  return g;
}

/* ───────── 银杏 ───────── */
export function makeGinkgo(scale = 1) {
  return makeCamphor(scale, {
    branches: 6, leafTint: 0xe0b64e, blobTint: 0xc9a24a,
  });
}

/* ───────── 石桌石凳 ───────── */
export function makeStoneTable() {
  const g = new THREE.Group();
  const m = mat(0xa8a395, { roughness: 0.95 });
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.16, 16), m);
  top.position.y = 0.72; top.castShadow = true; g.add(top);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.72, 10), m);
  leg.position.y = 0.36; g.add(leg);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.42, 10), m);
    stool.position.set(Math.cos(a) * 1.5, 0.21, Math.sin(a) * 1.5);
    stool.castShadow = true; g.add(stool);
  }
  return g;
}

/* ───────── 山石点缀 ───────── */
export function makeRock(size = 1) {
  const geo = new THREE.IcosahedronGeometry(size, 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = fbm3(x * 1.4, y * 1.4, z * 1.4, 3, 2, 0.5) * 0.5;
    p.setXYZ(i, x * (1 + n), y * (1 + n) * 0.7, z * (1 + n));
  }
  geo.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({
    map: makeDanxiaTexture(0.5), normalMap: makeDanxiaNormal(0.5),
    roughness: 1, color: 0xb8ab9a,
  });
  const mesh = new THREE.Mesh(geo, m);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

void noise3;
