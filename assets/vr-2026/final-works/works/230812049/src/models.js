import * as THREE from 'three';
import { makeCanvas, makePlaque, makeRadialShadowTexture, makeGlowTexture, makeSmokeTexture, makeSealTexture, roundRect, FONT, SERIF } from './ui.js';

export const MAT = {
  stone: new THREE.MeshStandardMaterial({ color: 0x9f9482, roughness: 0.9, metalness: 0.03 }),
  stoneLight: new THREE.MeshStandardMaterial({ color: 0xb0a48d, roughness: 0.88, metalness: 0.02 }),
  stoneDark: new THREE.MeshStandardMaterial({ color: 0x554c40, roughness: 0.92 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x3d2b1d, roughness: 0.72, metalness: 0.04 }),
  woodDark: new THREE.MeshStandardMaterial({ color: 0x221811, roughness: 0.8 }),
  bronze: new THREE.MeshStandardMaterial({
    color: 0x8f6a3d,
    roughness: 0.34,
    metalness: 0.96,
    envMapIntensity: 1.6,
  }),
  bronzeDark: new THREE.MeshStandardMaterial({
    color: 0x4f5c45,
    roughness: 0.52,
    metalness: 0.8,
    envMapIntensity: 1.2,
  }),
  gold: new THREE.MeshStandardMaterial({
    color: 0xc9a24a,
    roughness: 0.24,
    metalness: 1,
    envMapIntensity: 1.9,
  }),
  jade: new THREE.MeshStandardMaterial({
    color: 0x7cb695,
    roughness: 0.28,
    metalness: 0.18,
    envMapIntensity: 1.3,
  }),
  terra: new THREE.MeshStandardMaterial({ color: 0xb3775a, roughness: 0.88 }),
  ink: new THREE.MeshStandardMaterial({ color: 0x202b3c, roughness: 0.6 }),
  paper: new THREE.MeshStandardMaterial({ color: 0xe9dfc6, roughness: 0.95, side: THREE.DoubleSide }),
  porcelain: new THREE.MeshStandardMaterial({ color: 0xe8e6df, roughness: 0.22, metalness: 0.05 }),
  porcelainBlue: new THREE.MeshStandardMaterial({ color: 0x3f6fa8, roughness: 0.3, metalness: 0.1 }),
  glass: new THREE.MeshPhysicalMaterial({
    color: 0x9dc4cc,
    roughness: 0.12,
    metalness: 0,
    envMapIntensity: 0.15,
    transparent: true,
    opacity: 0.07,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
  redSilk: new THREE.MeshStandardMaterial({ color: 0x7c2f28, roughness: 0.85, side: THREE.DoubleSide }),
  emissiveWarm: new THREE.MeshStandardMaterial({
    color: 0x2a2016,
    emissive: 0xffc98a,
    emissiveIntensity: 1.8,
  }),
};

const shadowTex = makeRadialShadowTexture();

export function createContactShadow(radius = 1.3, opacity = 0.55) {
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.012;
  mesh.renderOrder = 2;
  return mesh;
}

function box(w, h, d, mat) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

export function createPedestal({ size = 1.15, height = 1.0, title = '', subtitle = '' } = {}) {
  const g = new THREE.Group();
  const base = box(size, 0.14, size, MAT.stoneDark);
  base.position.y = 0.07;
  g.add(base);

  const shaft = box(size * 0.82, height - 0.26, size * 0.82, MAT.stone);
  shaft.position.y = 0.14 + (height - 0.26) / 2;
  g.add(shaft);

  const top = box(size, 0.12, size, MAT.stoneLight);
  top.position.y = height - 0.06;
  g.add(top);

  const trim = box(size * 0.84, 0.025, size * 0.84, MAT.gold);
  trim.position.y = 0.15;
  g.add(trim);

  if (title) {
    const plaque = makePlaque(title, { width: 0.6, height: 0.17 });
    plaque.position.set(0, height * 0.56, size * 0.412);
    g.add(plaque);
    if (subtitle) {
      // 副标题写在牌下方的石面上
    }
  }

  g.add(createContactShadow(size * 1.25, 0.5));
  g.userData.topY = height;
  return g;
}

export function createBronzeDing() {
  const g = new THREE.Group();

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.27, 0.42, 32, 1), MAT.bronze);
  body.position.y = 0.56;
  g.add(body);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.036, 10, 36), MAT.bronze);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.77;
  g.add(rim);

  const bellyRing = new THREE.Mesh(new THREE.TorusGeometry(0.355, 0.018, 8, 36), MAT.gold);
  bellyRing.rotation.x = Math.PI / 2;
  bellyRing.position.y = 0.6;
  g.add(bellyRing);

  const band = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.014, 8, 32), MAT.gold);
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.45;
  g.add(band);

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.34, 10), MAT.bronzeDark);
    leg.position.set(Math.cos(a) * 0.2, 0.17, Math.sin(a) * 0.2);
    leg.rotation.z = Math.cos(a) * 0.12;
    leg.rotation.x = -Math.sin(a) * 0.12;
    g.add(leg);
  }

  for (const sx of [-1, 1]) {
    const handle = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.026, 8, 18, Math.PI * 1.1),
      MAT.bronze
    );
    handle.position.set(sx * 0.36, 0.86, 0);
    handle.rotation.z = sx > 0 ? -Math.PI * 0.35 : Math.PI * 1.35;
    g.add(handle);
  }

  // 兽面纹装饰
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const stud = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), MAT.gold);
    stud.position.set(Math.cos(a) * 0.39, 0.68, Math.sin(a) * 0.39);
    g.add(stud);
  }

  g.userData.baseY = 0;
  return g;
}

export function createCompass() {
  const g = new THREE.Group();

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 40), MAT.woodDark);
  g.add(base);

  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.022, 40), MAT.gold);
  plate.position.y = 0.036;
  g.add(plate);

  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.026, 40), MAT.bronzeDark);
  inner.position.y = 0.046;
  g.add(inner);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.018, 8, 40), MAT.gold);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.05;
  g.add(ring);

  // 刻度
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, i % 6 === 0 ? 0.07 : 0.04), MAT.gold);
    tick.position.set(Math.cos(a) * 0.245, 0.062, Math.sin(a) * 0.245);
    tick.rotation.y = -a;
    g.add(tick);
  }

  // 指针
  const needleN = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.2, 4), MAT.gold);
  needleN.rotation.x = Math.PI / 2;
  needleN.position.set(0, 0.075, -0.09);
  g.add(needleN);
  const needleS = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.2, 4), MAT.terra);
  needleS.rotation.x = -Math.PI / 2;
  needleS.position.set(0, 0.075, 0.09);
  g.add(needleS);

  const pivot = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 12), MAT.gold);
  pivot.position.y = 0.08;
  g.add(pivot);

  // 玻璃罩
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.32, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), MAT.glass);
  dome.position.y = 0.05;
  g.add(dome);

  g.userData.baseY = 0;
  return g;
}

export function createMirrorDisc() {
  const g = new THREE.Group();

  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.045, 48), MAT.bronze);
  disc.rotation.x = Math.PI / 2;
  g.add(disc);

  const back = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.02, 48), MAT.bronzeDark);
  back.rotation.x = Math.PI / 2;
  back.position.z = -0.018;
  g.add(back);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.022, 10, 48), MAT.gold);
  g.add(rim);

  for (const r of [0.29, 0.21, 0.13]) {
    const deco = new THREE.Mesh(new THREE.TorusGeometry(r, 0.008, 6, 48), MAT.gold);
    deco.position.z = 0.026;
    g.add(deco);
  }

  const boss = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), MAT.gold);
  boss.position.z = 0.03;
  boss.scale.z = 0.7;
  g.add(boss);

  // 镜面
  const face = new THREE.Mesh(
    new THREE.CircleGeometry(0.335, 48),
    new THREE.MeshStandardMaterial({
      color: 0xcfd6cf,
      roughness: 0.12,
      metalness: 0.95,
      envMapIntensity: 2,
    })
  );
  face.position.z = 0.024;
  face.rotation.y = Math.PI;
  g.add(face);

  return g;
}

export function createMirrorStand() {
  const g = new THREE.Group();
  const base = box(0.5, 0.06, 0.3, MAT.woodDark);
  base.position.y = 0.03;
  g.add(base);
  const post = box(0.05, 0.5, 0.05, MAT.gold);
  post.position.set(0, 0.28, -0.03);
  post.rotation.x = -0.2;
  g.add(post);
  const arm = box(0.3, 0.03, 0.03, MAT.gold);
  arm.position.set(0, 0.52, -0.09);
  g.add(arm);
  return g;
}

function drawPageTexture(title, lines) {
  const canvas = makeCanvas(1024, 712);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#e7dcc0';
  ctx.fillRect(0, 0, 1024, 712);
  // 纸张纹理
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(120,100,70,${Math.random() * 0.05})`;
    ctx.fillRect(Math.random() * 1024, Math.random() * 712, 2, 2);
  }
  ctx.strokeStyle = 'rgba(120,90,50,0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(46, 46, 932, 620);
  ctx.fillStyle = '#3b2c1c';
  ctx.textBaseline = 'top';
  ctx.font = `bold 64px ${SERIF}`;
  ctx.fillText(title, 78, 82);
  ctx.font = `38px ${FONT}`;
  let y = 190;
  for (const line of lines) {
    ctx.fillText(line, 78, y);
    y += 62;
  }
  // 印章
  ctx.fillStyle = 'rgba(150, 40, 30, 0.82)';
  ctx.fillRect(840, 560, 100, 100);
  ctx.strokeStyle = 'rgba(230, 200, 170, 0.9)';
  ctx.lineWidth = 4;
  ctx.strokeRect(852, 572, 76, 76);
  ctx.fillStyle = 'rgba(235, 220, 200, 0.95)';
  ctx.font = `bold 44px ${SERIF}`;
  ctx.fillText('藏', 866, 588);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export const BOOK_PAGES = [
  { title: '农书 · 序', lines: ['神农氏兴，教民稼穑；', '三代以下，皆以农为本。', '', '此卷记耕作之法，', '并录岁时节令。'] },
  { title: '农书 · 耕作', lines: ['春耕宜浅，秋耕宜深；', '土宜疏松，水宜匀润。', '', '凡种五谷，先择良种，', '再按时令播之。'] },
  { title: '农书 · 岁时', lines: ['二月惊蛰，宜播种；', '五月芒种，宜插秧；', '八月白露，宜收黍。', '', '顺天时，量地利。'] },
];

export function createBook() {
  const g = new THREE.Group();

  const bottom = box(0.56, 0.035, 0.42, MAT.ink);
  bottom.position.y = 0.018;
  g.add(bottom);

  const spine = box(0.045, 0.05, 0.42, MAT.woodDark);
  spine.position.set(-0.27, 0.035, 0);
  g.add(spine);

  const pages = [];
  const pageMat = new THREE.MeshStandardMaterial({ color: 0xe7dcc0, roughness: 0.95 });
  for (let i = 0; i < BOOK_PAGES.length; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(-0.26, 0.045 + i * 0.008, 0);

    const tex = drawPageTexture(BOOK_PAGES[i].title, BOOK_PAGES[i].lines);
    const topMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.95,
      side: THREE.DoubleSide,
    });
    const page = new THREE.Mesh(new THREE.BoxGeometry(0.51, 0.006, 0.38), [
      pageMat, pageMat, topMat, pageMat, pageMat, pageMat,
    ]);
    page.position.x = 0.255;
    pivot.add(page);
    pages.push(pivot);
    g.add(pivot);
  }

  const topCover = box(0.56, 0.03, 0.42, MAT.ink);
  topCover.position.set(0, 0.09, 0);
  topCover.visible = false;
  g.add(topCover);

  g.userData.pages = pages;
  return g;
}

export function createReadingStand() {
  const g = new THREE.Group();
  const desk = box(1.35, 0.9, 0.9, MAT.wood);
  desk.position.y = 0.45;
  g.add(desk);
  const top = box(1.45, 0.08, 1.0, MAT.woodDark);
  top.position.y = 0.94;
  g.add(top);
  const slope = box(0.72, 0.06, 0.56, MAT.stoneDark);
  slope.position.set(0, 1.02, 0);
  slope.rotation.x = -0.16;
  g.add(slope);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 8), MAT.gold);
  lamp.position.set(-0.52, 1.22, -0.3);
  g.add(lamp);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.16, 16, 1, true), MAT.gold);
  shade.position.set(-0.52, 1.45, -0.24);
  shade.rotation.x = 0.5;
  g.add(shade);
  g.add(createContactShadow(1.2, 0.5));
  return g;
}

export function createFigurine() {
  const g = new THREE.Group();

  const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.19, 0.36, 16), MAT.terra);
  robe.position.y = 0.18;
  g.add(robe);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.08, 0.2, 16), MAT.terra);
  torso.position.y = 0.45;
  g.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 18, 14), MAT.terra);
  head.position.y = 0.63;
  g.add(head);

  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.1, 14), MAT.woodDark);
  hat.position.y = 0.74;
  g.add(hat);

  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.022, 0.22, 8), MAT.terra);
    arm.position.set(sx * 0.1, 0.46, 0.01);
    arm.rotation.z = sx * 0.35;
    g.add(arm);
  }

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.014, 8, 18), MAT.gold);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.37;
  g.add(belt);

  return g;
}

export function createGuide() {
  const root = new THREE.Group();

  // 长袍：使用车削轮廓，下摆自然收束，避免呈“圆锥”形
  const robeProfile = [
    [0.0, 0.0],
    [0.26, 0.0],
    [0.28, 0.06],
    [0.265, 0.32],
    [0.232, 0.66],
    [0.216, 0.96],
    [0.216, 1.08],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const robe = new THREE.Mesh(new THREE.LatheGeometry(robeProfile, 28), MAT.redSilk);
  root.add(robe);

  // 深色下摆
  const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.272, 0.29, 0.16, 28), MAT.ink);
  hem.position.y = 0.09;
  root.add(hem);

  // 上身
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.205, 0.5, 24), MAT.ink);
  torso.position.y = 1.34;
  root.add(torso);

  // 肩部
  for (const sx of [-1, 1]) {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), MAT.ink);
    shoulder.position.set(sx * 0.18, 1.53, 0);
    shoulder.scale.set(1, 0.85, 1);
    root.add(shoulder);
  }

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.032, 8, 24), MAT.gold);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.56;
  root.add(collar);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.028, 8, 24), MAT.gold);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 1.12;
  root.add(belt);

  const head = new THREE.Group();
  head.position.y = 1.72;
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.165, 24, 18), MAT.terra);
  skull.scale.set(1, 1.08, 0.95);
  head.add(skull);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.55), MAT.woodDark);
  hair.position.y = 0.045;
  head.add(hair);
  const bun = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), MAT.woodDark);
  bun.position.set(0, 0.18, -0.02);
  head.add(bun);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 8), MAT.woodDark);
    eye.position.set(sx * 0.058, 0.012, 0.148);
    eye.scale.set(1, 0.75, 0.5);
    head.add(eye);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.008, 0.01), MAT.woodDark);
    brow.position.set(sx * 0.058, 0.062, 0.152);
    brow.rotation.z = sx * 0.12;
    head.add(brow);
  }
  root.add(head);

  const arms = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.24, 1.5, 0);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.52, 10), MAT.ink);
    arm.position.y = -0.26;
    pivot.add(arm);
    // 袖口
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.1, 12), MAT.redSilk);
    cuff.position.y = -0.46;
    pivot.add(cuff);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), MAT.terra);
    hand.position.y = -0.55;
    pivot.add(hand);
    pivot.rotation.z = sx * 0.34;
    root.add(pivot);
    arms.push(pivot);
  }

  // 手持折扇
  const fan = new THREE.Mesh(new THREE.CircleGeometry(0.14, 12, 0, Math.PI), MAT.paper);
  fan.position.set(0.32, 0.82, 0.12);
  fan.rotation.set(0, 0.3, 0.2);
  root.add(fan);

  root.add(createContactShadow(0.7, 0.45));

  return {
    root,
    head,
    leftArm: arms[0],
    rightArm: arms[1],
    baseY: 0,
  };
}

export function createDisplayCase() {
  const g = new THREE.Group();

  const base = box(1.5, 0.42, 1.5, MAT.stoneDark);
  base.position.y = 0.21;
  g.add(base);

  const baseTrim = box(1.56, 0.04, 1.56, MAT.gold);
  baseTrim.position.y = 0.43;
  g.add(baseTrim);

  const glass = box(1.32, 1.62, 1.32, MAT.glass);
  glass.position.y = 0.45 + 0.81;
  g.add(glass);

  const frameMat = MAT.gold;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = box(0.05, 1.62, 0.05, frameMat);
      post.position.set(sx * 0.66, 1.26, sz * 0.66);
      g.add(post);
    }
  }
  for (const y of [0.46, 2.06]) {
    for (const sz of [-1, 1]) {
      const bar = box(1.36, 0.035, 0.035, frameMat);
      bar.position.set(0, y, sz * 0.66);
      g.add(bar);
    }
    for (const sx of [-1, 1]) {
      const bar = box(0.035, 0.035, 1.36, frameMat);
      bar.position.set(sx * 0.66, y, 0);
      g.add(bar);
    }
  }

  const innerPlate = box(0.9, 0.04, 0.9, MAT.woodDark);
  innerPlate.position.y = 0.45;
  g.add(innerPlate);

  const plaque = makePlaque('青花缠枝莲纹盘', { width: 0.66, height: 0.18 });
  plaque.position.set(0, 0.26, 0.757);
  g.add(plaque);

  g.add(createContactShadow(1.5, 0.5));
  return g;
}

function drawScreenTexture(lines) {
  const canvas = makeCanvas(1024, 512);
  const ctx = canvas.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, '#0b1a22');
  bg.addColorStop(1, '#04090d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 512);
  ctx.strokeStyle = 'rgba(120,220,235,0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, 996, 484);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((item, i) => {
    ctx.fillStyle = item.color || '#a7e9f5';
    ctx.font = `${item.weight || 'bold'} ${item.size || 72}px ${item.font || SERIF}`;
    ctx.fillText(item.text, 512, item.y);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createControlPanel() {
  const g = new THREE.Group();

  const frame = box(1.5, 1.0, 0.14, MAT.woodDark);
  frame.position.y = 0;
  g.add(frame);

  const face = box(1.36, 0.86, 0.04, new THREE.MeshStandardMaterial({ color: 0x16242c, roughness: 0.5, metalness: 0.4 }));
  face.position.set(0, 0, 0.08);
  g.add(face);

  const screenTex = drawScreenTexture([
    { text: '展厅灯光控制', y: 96, size: 64, color: '#bfeffa' },
    { text: 'LIGHTING CONTROL', y: 160, size: 26, color: 'rgba(140,210,225,0.7)', font: FONT },
    { text: '常规参观模式', y: 300, size: 52, color: '#ffd899' },
    { text: '请按下方按钮切换', y: 380, size: 30, color: 'rgba(200,230,240,0.7)', font: FONT },
  ]);
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6), screenMat);
  screen.position.set(0, 0.2, 0.105);
  g.add(screen);

  const buttons = [];
  const labels = [
    { text: '常规', mode: 'normal', x: -0.34 },
    { text: '重点打光', mode: 'focus', x: 0.34 },
  ];
  for (const item of labels) {
    const btn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.11, 0.06, 24),
      new THREE.MeshStandardMaterial({
        color: 0x2b3942,
        emissive: 0x1d6f7a,
        emissiveIntensity: 0.9,
        roughness: 0.35,
        metalness: 0.6,
      })
    );
    btn.rotation.x = Math.PI / 2;
    btn.position.set(item.x, -0.22, 0.14);
    g.add(btn);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.115, 0.012, 8, 28),
      new THREE.MeshStandardMaterial({
        color: 0x8fe9ff,
        emissive: 0x53d3e8,
        emissiveIntensity: 1.4,
        roughness: 0.3,
        metalness: 0.5,
      })
    );
    ring.position.set(item.x, -0.22, 0.12);
    g.add(ring);

    const canvas = makeCanvas(256, 64);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#cfe9f0';
    ctx.font = `bold 34px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.text, 128, 34);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(0.52, 0.13),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })
    );
    label.position.set(item.x, -0.38, 0.105);
    g.add(label);

    buttons.push({ mesh: btn, ring, mode: item.mode, label: item.text });
  }

  g.userData.buttons = buttons;
  g.userData.setModeLabel = (mode) => {
    const tex = drawScreenTexture([
      { text: '展厅灯光控制', y: 96, size: 64, color: '#bfeffa' },
      { text: 'LIGHTING CONTROL', y: 160, size: 26, color: 'rgba(140,210,225,0.7)', font: FONT },
      {
        text: mode === 'normal' ? '常规参观模式' : '重点展品打光',
        y: 300,
        size: 52,
        color: mode === 'normal' ? '#ffd899' : '#8fe9ff',
      },
      { text: '已切换展厅氛围', y: 380, size: 30, color: 'rgba(200,230,240,0.7)', font: FONT },
    ]);
    screenMat.map.dispose();
    screenMat.map = tex;
    screenMat.needsUpdate = true;
    for (const b of buttons) {
      b.mesh.material.emissiveIntensity = b.mode === mode ? 2.2 : 0.5;
      b.ring.material.emissiveIntensity = b.mode === mode ? 2.4 : 0.8;
    }
  };

  return g;
}

function drawPadGlyph(label) {
  const canvas = makeCanvas(512, 512);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);
  ctx.beginPath();
  ctx.arc(256, 256, 220, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(18, 60, 70, 0.55)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(140, 240, 255, 0.9)';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(256, 256, 160, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(140, 240, 255, 0.4)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // 双向箭头
  ctx.strokeStyle = 'rgba(170, 245, 255, 0.95)';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(256, 150);
  ctx.lineTo(256, 362);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(256, 120);
  ctx.lineTo(216, 172);
  ctx.lineTo(296, 172);
  ctx.closePath();
  ctx.fillStyle = 'rgba(170, 245, 255, 0.95)';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(256, 392);
  ctx.lineTo(216, 340);
  ctx.lineTo(296, 340);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#d8fbff';
  ctx.font = `bold 46px ${SERIF}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 250);
  ctx.font = `24px ${FONT}`;
  ctx.fillStyle = 'rgba(190, 240, 250, 0.8)';
  ctx.fillText('TELEPORT', 256, 300);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createTeleportPad(label = '传送') {
  const g = new THREE.Group();

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.86, 0.06, 40), MAT.stoneDark);
  base.position.y = 0.03;
  g.add(base);

  const glowMat = new THREE.MeshStandardMaterial({
    color: 0x1b4c55,
    emissive: 0x49d6ea,
    emissiveIntensity: 2.2,
    roughness: 0.4,
    metalness: 0.4,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.026, 10, 48), glowMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.075;
  g.add(ring);

  const glyph = new THREE.Mesh(
    new THREE.CircleGeometry(0.6, 48),
    new THREE.MeshBasicMaterial({
      map: drawPadGlyph(label),
      transparent: true,
      toneMapped: false,
      depthWrite: false,
    })
  );
  glyph.rotation.x = -Math.PI / 2;
  glyph.position.y = 0.066;
  glyph.renderOrder = 3;
  g.add(glyph);

  const floatRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.014, 8, 48),
    new THREE.MeshBasicMaterial({
      color: 0x8fe9ff,
      transparent: true,
      opacity: 0.65,
      toneMapped: false,
    })
  );
  floatRing.rotation.x = Math.PI / 2;
  floatRing.position.y = 1.35;
  g.add(floatRing);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.66, 2.4, 32, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x67e0f5,
      transparent: true,
      opacity: 0.09,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })
  );
  beam.position.y = 1.2;
  g.add(beam);

  g.userData.ring = ring;
  g.userData.floatRing = floatRing;
  g.userData.beam = beam;
  return g;
}

export function createExitConsole() {
  const g = new THREE.Group();

  const desk = box(2.1, 0.85, 0.8, MAT.wood);
  desk.position.y = 0.425;
  g.add(desk);

  const top = box(2.2, 0.08, 0.9, MAT.woodDark);
  top.position.y = 0.89;
  g.add(top);

  const stand = box(0.12, 0.5, 0.12, MAT.gold);
  stand.position.set(0, 1.13, -0.2);
  g.add(stand);

  const screenTex = drawScreenTexture([
    { text: '参观结束', y: 150, size: 92, color: '#f0d29a' },
    { text: 'THE TOUR IS COMPLETE', y: 230, size: 24, color: 'rgba(180,220,230,0.65)', font: FONT },
    { text: '感谢您参观中华历史虚拟博物馆', y: 340, size: 36, color: '#dff6ff', font: FONT },
    { text: '点击控制台 · 完成体验', y: 410, size: 28, color: 'rgba(150,230,245,0.85)', font: FONT },
  ]);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 0.85),
    new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false })
  );
  screen.position.set(0, 1.45, -0.1);
  screen.rotation.x = -0.12;
  g.add(screen);

  const btn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.12, 0.07, 24),
    new THREE.MeshStandardMaterial({
      color: 0x7c2f28,
      emissive: 0xb04a3a,
      emissiveIntensity: 1.4,
      roughness: 0.4,
      metalness: 0.3,
    })
  );
  btn.position.set(0.7, 0.96, 0.18);
  g.add(btn);

  const btnRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.13, 0.012, 8, 28),
    new THREE.MeshStandardMaterial({
      color: 0xe8b46a,
      emissive: 0xe8b46a,
      emissiveIntensity: 1.6,
      roughness: 0.3,
      metalness: 0.6,
    })
  );
  btnRing.rotation.x = Math.PI / 2;
  btnRing.position.set(0.7, 0.995, 0.18);
  g.add(btnRing);

  g.add(createContactShadow(1.5, 0.5));
  g.userData.button = btn;
  return g;
}

export function createJadeBi() {
  const g = new THREE.Group();

  // 扁平环形玉璧：车削出带厚度的环体，正面朝外立起
  const profile = [
    [0.115, 0.0],
    [0.33, 0.0],
    [0.34, 0.012],
    [0.34, 0.042],
    [0.33, 0.054],
    [0.115, 0.054],
    [0.105, 0.042],
    [0.105, 0.012],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const disc = new THREE.Mesh(new THREE.LatheGeometry(profile, 56), MAT.jade);
  disc.rotation.x = Math.PI / 2;
  disc.position.set(0, 0.4, 0);
  g.add(disc);

  // 玉璧边缘的一圈细金线，增强质感
  const edge = new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.008, 8, 56), MAT.gold);
  edge.position.set(0, 0.4, 0.027);
  g.add(edge);

  const stand = box(0.5, 0.05, 0.26, MAT.woodDark);
  stand.position.y = 0.025;
  g.add(stand);
  const post = box(0.04, 0.3, 0.04, MAT.gold);
  post.position.set(0, 0.17, 0.06);
  g.add(post);
  return g;
}

export function createVase() {
  const g = new THREE.Group();
  const points = [];
  const profile = [
    [0.0, 0.0], [0.13, 0.0], [0.15, 0.04], [0.24, 0.2], [0.27, 0.34],
    [0.21, 0.5], [0.1, 0.6], [0.11, 0.68], [0.14, 0.72], [0.13, 0.75],
  ];
  for (const [r, y] of profile) points.push(new THREE.Vector2(r, y));
  const lathe = new THREE.Mesh(new THREE.LatheGeometry(points, 32), MAT.porcelain);
  g.add(lathe);
  const band1 = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.012, 8, 32), MAT.porcelainBlue);
  band1.rotation.x = Math.PI / 2;
  band1.position.y = 0.34;
  g.add(band1);
  const band2 = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.01, 8, 32), MAT.porcelainBlue);
  band2.rotation.x = Math.PI / 2;
  band2.position.y = 0.51;
  g.add(band2);
  return g;
}

export function createScrollStand() {
  const g = new THREE.Group();
  const left = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.95, 8), MAT.woodDark);
  left.position.set(-0.42, 0.475, 0);
  g.add(left);
  const right = left.clone();
  right.position.x = 0.42;
  g.add(right);

  const canvas = makeCanvas(1024, 640);
  const ctx = canvas.getContext('2d');

  // 装裱绫边
  ctx.fillStyle = '#d5d8c4';
  ctx.fillRect(0, 0, 1024, 640);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(0, 0, 1024, 3);

  const MX = 82;
  const MY = 54;
  const W = 1024 - MX * 2;
  const H = 640 - MY * 2;

  ctx.save();
  ctx.beginPath();
  ctx.rect(MX, MY, W, H);
  ctx.clip();

  // 绢本底色
  const base = ctx.createLinearGradient(0, MY, 0, MY + H);
  base.addColorStop(0, '#f2e8ce');
  base.addColorStop(0.55, '#eae0c4');
  base.addColorStop(1, '#e1d5b6');
  ctx.fillStyle = base;
  ctx.fillRect(MX, MY, W, H);

  // 绢丝纹理
  for (let i = 0; i < 4200; i++) {
    ctx.fillStyle = `rgba(120, 104, 76, ${0.02 + Math.random() * 0.04})`;
    ctx.fillRect(MX + Math.random() * W, MY + Math.random() * H, 1.4, 3 + Math.random() * 5);
  }

  // 天空淡晕
  const sky = ctx.createLinearGradient(0, MY, 0, MY + H * 0.6);
  sky.addColorStop(0, 'rgba(198, 204, 188, 0.3)');
  sky.addColorStop(1, 'rgba(198, 204, 188, 0)');
  ctx.fillStyle = sky;
  ctx.fillRect(MX, MY, W, H * 0.6);

  // 三层远山
  const ridge = (baseY, amp, color, seed) => {
    ctx.beginPath();
    ctx.moveTo(MX, MY + H);
    ctx.lineTo(MX, baseY);
    for (let x = MX; x <= MX + W + 24; x += 24) {
      const y =
        baseY -
        Math.sin(x * 0.0042 + seed) * amp -
        Math.sin(x * 0.0113 + seed * 2.1) * amp * 0.42 -
        Math.sin(x * 0.024 + seed * 3.7) * amp * 0.14;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(MX + W, MY + H);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  ridge(MY + H * 0.58, 86, 'rgba(122, 138, 132, 0.32)', 1.2);
  ridge(MY + H * 0.72, 66, 'rgba(88, 106, 102, 0.42)', 3.4);
  ridge(MY + H * 0.86, 44, 'rgba(56, 72, 70, 0.56)', 5.1);

  // 水面波纹
  ctx.strokeStyle = 'rgba(96, 112, 108, 0.32)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 9; i++) {
    const y = MY + H * 0.9 + i * 7;
    for (let x = MX + 28 + (i % 3) * 22; x < MX + W - 28; x += 34) {
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 9, y - 2.5, x + 18, y);
    }
  }
  ctx.stroke();

  // 近岸坡石
  ctx.fillStyle = 'rgba(48, 58, 54, 0.66)';
  ctx.beginPath();
  ctx.moveTo(MX, MY + H);
  ctx.lineTo(MX, MY + H * 0.84);
  ctx.quadraticCurveTo(MX + 110, MY + H * 0.79, MX + 210, MY + H);
  ctx.closePath();
  ctx.fill();

  // 松树
  const pine = (px, py, s) => {
    ctx.strokeStyle = 'rgba(38, 46, 42, 0.85)';
    ctx.lineWidth = 2.4 * s;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px, py - 44 * s);
    ctx.stroke();
    ctx.fillStyle = 'rgba(36, 48, 44, 0.8)';
    for (let i = 0; i < 3; i++) {
      const yy = py - 18 * s - i * 12 * s;
      const hw = (20 - i * 4) * s;
      ctx.beginPath();
      ctx.moveTo(px - hw, yy);
      ctx.lineTo(px, yy - 16 * s);
      ctx.lineTo(px + hw, yy);
      ctx.closePath();
      ctx.fill();
    }
  };
  pine(MX + 128, MY + H * 0.9, 1.2);
  pine(MX + 186, MY + H * 0.94, 0.9);
  pine(MX + W - 150, MY + H * 0.88, 1);

  // 飞鸟
  ctx.strokeStyle = 'rgba(52, 62, 58, 0.5)';
  ctx.lineWidth = 2;
  for (const [bx, by] of [
    [MX + W * 0.58, MY + H * 0.24],
    [MX + W * 0.64, MY + H * 0.19],
    [MX + W * 0.7, MY + H * 0.26],
  ]) {
    ctx.beginPath();
    ctx.moveTo(bx - 9, by);
    ctx.quadraticCurveTo(bx - 4, by - 6, bx, by);
    ctx.quadraticCurveTo(bx + 4, by - 6, bx + 9, by);
    ctx.stroke();
  }

  // 竖排题跋与落款
  const column = (text, x, y, size, color) => {
    ctx.fillStyle = color;
    ctx.font = `${size}px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    let yy = y;
    for (const ch of text) {
      ctx.fillText(ch, x, yy);
      yy += size * 1.18;
    }
  };
  column('江山勝覽', MX + W - 76, MY + 34, 40, 'rgba(48, 44, 36, 0.84)');
  column('乙巳秋日寫', MX + W - 132, MY + 62, 20, 'rgba(60, 54, 44, 0.7)');
  column('博古齋藏', MX + W - 168, MY + 62, 20, 'rgba(60, 54, 44, 0.7)');

  // 朱文印
  ctx.fillStyle = 'rgba(150, 44, 34, 0.82)';
  ctx.fillRect(MX + W - 108, MY + 238, 44, 44);
  ctx.fillStyle = 'rgba(240, 232, 214, 0.92)';
  ctx.font = `19px ${SERIF}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('博', MX + W - 86, MY + 252);
  ctx.fillText('古', MX + W - 86, MY + 270);

  // 画心四周旧色
  const vign = ctx.createRadialGradient(MX + W / 2, MY + H / 2, H * 0.18, MX + W / 2, MY + H / 2, H * 0.86);
  vign.addColorStop(0, 'rgba(120, 96, 60, 0)');
  vign.addColorStop(1, 'rgba(120, 96, 60, 0.18)');
  ctx.fillStyle = vign;
  ctx.fillRect(MX, MY, W, H);
  ctx.restore();

  // 画心与绫边分界
  ctx.strokeStyle = 'rgba(122, 118, 96, 0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(MX - 10, MY - 10, W + 20, H + 20);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  // 初始卷起：仅露出画卷最顶部一条；展开时按 UV 逐段放出，避免整幅贴图被压扁
  tex.repeat.set(1, 0.02);
  tex.offset.set(0, 0.98);

  const painting = new THREE.Mesh(
    new THREE.PlaneGeometry(0.84, 0.52),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, side: THREE.DoubleSide })
  );
  // 初始为卷起状态：以顶边为轴，向下展开
  painting.position.y = 0.81 - 0.26 * 0.02;
  painting.scale.y = 0.02;
  g.add(painting);

  // 下轴：木杆 + 两端鎏金轴头（整体随画卷展开下移）
  const bottomRod = new THREE.Group();
  const rodBar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.88, 14), MAT.woodDark);
  rodBar.rotation.z = Math.PI / 2;
  bottomRod.add(rodBar);
  for (const sx of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.05, 14), MAT.gold);
    cap.rotation.z = Math.PI / 2;
    cap.position.x = sx * 0.465;
    bottomRod.add(cap);
  }
  bottomRod.position.set(0, 0.795, 0.012);
  g.add(bottomRod);

  const rail = box(0.94, 0.03, 0.06, MAT.gold);
  rail.position.y = 0.9;
  g.add(rail);

  // 透明拾取面：卷起时只剩细杆，保证射线仍可稳定点中画轴
  const hitbox = new THREE.Mesh(
    new THREE.PlaneGeometry(0.92, 0.9),
    new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
  );
  hitbox.position.y = 0.46;
  g.add(hitbox);

  g.userData.painting = painting;
  g.userData.bottomRod = bottomRod;

  return g;
}

export function createBench() {
  const g = new THREE.Group();
  const seat = box(2.2, 0.14, 0.6, MAT.wood);
  seat.position.y = 0.48;
  g.add(seat);
  for (const sx of [-1, 1]) {
    const leg = box(0.12, 0.42, 0.5, MAT.woodDark);
    leg.position.set(sx * 0.9, 0.21, 0);
    g.add(leg);
  }
  g.add(createContactShadow(1.2, 0.4));
  return g;
}

export function createBanner(text) {
  const canvas = makeCanvas(512, 1536);
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 1536);
  g.addColorStop(0, '#7e2f28');
  g.addColorStop(0.5, '#5e211c');
  g.addColorStop(1, '#3d1410');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 1536);
  ctx.strokeStyle = 'rgba(206,168,100,0.75)';
  ctx.lineWidth = 8;
  ctx.strokeRect(26, 26, 460, 1484);
  ctx.fillStyle = '#e8cf9a';
  ctx.font = `bold 150px ${SERIF}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const chars = text.split('');
  const startY = 768 - (chars.length - 1) * 95;
  chars.forEach((ch, i) => ctx.fillText(ch, 256, startY + i * 190));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(1.2, 3.6),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide })
  );
}

export { drawScreenTexture };

/* ------------------------------------------------------------------ */
/* 编钟架：横梁立柱 + 五口大小不一的青铜钟，每口钟可独立点击发声摆动    */
/* ------------------------------------------------------------------ */
export function createBellRack() {
  const g = new THREE.Group();

  // 底座与立柱
  for (const sx of [-1, 1]) {
    const foot = box(0.5, 0.12, 0.44, MAT.woodDark);
    foot.position.set(sx * 1.15, 0.06, 0);
    g.add(foot);
    const post = box(0.13, 2.12, 0.13, MAT.wood);
    post.position.set(sx * 1.15, 1.12, 0);
    g.add(post);
    const cap = box(0.18, 0.1, 0.18, MAT.gold);
    cap.position.set(sx * 1.15, 2.24, 0);
    g.add(cap);
    // 柱头兽首
    const beast = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), MAT.bronze);
    beast.position.set(sx * 1.38, 2.16, 0);
    beast.scale.set(1.2, 0.9, 0.9);
    g.add(beast);
  }

  // 横梁与金色饰条
  const beam = box(2.62, 0.15, 0.13, MAT.wood);
  beam.position.y = 2.16;
  g.add(beam);
  const trim = box(2.5, 0.035, 0.14, MAT.gold);
  trim.position.y = 2.06;
  g.add(trim);

  // 五口编钟：从大到小，音高从低到高
  const specs = [
    [0.66, 0.24],
    [0.58, 0.215],
    [0.51, 0.19],
    [0.45, 0.168],
    [0.4, 0.148],
  ];
  const bells = [];
  specs.forEach(([h, r], i) => {
    const pivot = new THREE.Group();
    pivot.position.set(-0.84 + i * 0.42, 2.04, 0);

    // 悬挂纽
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.014, 8, 16), MAT.gold);
    loop.position.y = -0.045;
    pivot.add(loop);

    // 钟体（车削：底部钟口外撇，顶部收拢封闭）
    const profile = [
      [0.0, 0.0],
      [0.6, 0.0],
      [0.72, 0.045],
      [0.7, 0.14],
      [0.63, 0.34],
      [0.54, 0.54],
      [0.42, 0.72],
      [0.28, 0.85],
      [0.15, 0.94],
      [0.11, 1.0],
      [0.0, 1.0],
    ].map(([pr, py]) => new THREE.Vector2(pr * r * 1.35, py * h));
    const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 26), MAT.bronze);
    body.position.y = -0.1 - h;
    pivot.add(body);

    // 钟体金色箍带
    for (const by of [0.2, 0.62]) {
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(r * 1.35 * (0.7 - by * 0.18), 0.008, 6, 26),
        MAT.gold
      );
      band.rotation.x = Math.PI / 2;
      band.position.y = -0.1 - h + h * by;
      pivot.add(band);
    }

    g.add(pivot);
    bells.push(pivot);
  });

  g.add(createContactShadow(2.9, 0.4));
  return { root: g, bells };
}

/* ------------------------------------------------------------------ */
/* 钤印案：书案 + 宣纸 + 印章痕迹 + 可抓取的玉印                        */
/* ------------------------------------------------------------------ */
export function createSealDesk() {
  const g = new THREE.Group();

  const top = box(1.35, 0.1, 0.64, MAT.wood);
  top.position.y = 0.86;
  g.add(top);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = box(0.09, 0.82, 0.09, MAT.woodDark);
      leg.position.set(sx * 0.58, 0.41, sz * 0.24);
      g.add(leg);
    }
    const apron = box(0.07, 0.1, 0.56, MAT.woodDark);
    apron.position.set(sx * 0.58, 0.79, 0);
    g.add(apron);
  }

  // 宣纸
  const paper = new THREE.Mesh(
    new THREE.PlaneGeometry(0.64, 0.44),
    new THREE.MeshStandardMaterial({ color: 0xe9e0c8, roughness: 0.96 })
  );
  paper.rotation.x = -Math.PI / 2;
  paper.position.set(-0.12, 0.912, -0.02);
  g.add(paper);

  // 淡淡的墨痕，提示这里可以落印
  const inkTex = makeCanvas(256, 176);
  const ictx = inkTex.getContext('2d');
  ictx.clearRect(0, 0, 256, 176);
  ictx.strokeStyle = 'rgba(60,54,44,0.34)';
  ictx.lineWidth = 3;
  ictx.strokeRect(22, 22, 212, 132);
  ictx.fillStyle = 'rgba(60,54,44,0.28)';
  ictx.font = `26px ${SERIF}`;
  ictx.textAlign = 'center';
  ictx.fillText('博 古 印 存', 128, 96);
  const ink = new THREE.Mesh(
    new THREE.PlaneGeometry(0.52, 0.35),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(inkTex), transparent: true, depthWrite: false, toneMapped: false })
  );
  ink.rotation.x = -Math.PI / 2;
  ink.rotation.z = Math.PI;
  ink.position.set(-0.12, 0.9135, -0.02);
  g.add(ink);

  // 落印后的红色印文
  const stamp = new THREE.Mesh(
    new THREE.PlaneGeometry(0.19, 0.19),
    new THREE.MeshBasicMaterial({ map: makeSealTexture(), transparent: true, depthWrite: false, toneMapped: false })
  );
  stamp.rotation.x = -Math.PI / 2;
  stamp.rotation.z = Math.PI + 0.08;
  stamp.position.set(0.02, 0.915, -0.06);
  stamp.visible = false;
  g.add(stamp);

  // 印泥盒
  const boxBody = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 18), MAT.redSilk);
  boxBody.position.set(-0.4, 0.94, 0.16);
  g.add(boxBody);
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.03, 18), MAT.gold);
  lid.position.set(-0.4, 0.98, 0.16);
  lid.rotation.z = 0.22;
  g.add(lid);

  const seal = createSeal();
  return { root: g, stamp, seal, seat: new THREE.Vector3(0.4, 0.91, 0.04) };
}

export function createSeal() {
  const seal = new THREE.Group();
  const body = box(0.13, 0.15, 0.13, MAT.jade);
  body.position.y = 0.075;
  seal.add(body);
  const face = box(0.145, 0.02, 0.145, MAT.redSilk);
  face.position.y = 0.01;
  seal.add(face);
  const knob = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.016, 8, 18), MAT.jade);
  knob.rotation.x = Math.PI / 2;
  knob.position.y = 0.175;
  seal.add(knob);
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), MAT.gold);
  bead.position.y = 0.215;
  seal.add(bead);
  return seal;
}

/* ------------------------------------------------------------------ */
/* 香炉：三足鼎式炉 + 可循环上升的青烟                                  */
/* ------------------------------------------------------------------ */
export function createCenser() {
  const g = new THREE.Group();

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.18, 10), MAT.bronze);
    leg.position.set(Math.cos(a) * 0.15, 0.09, Math.sin(a) * 0.15);
    g.add(leg);
  }

  const profile = [
    [0.0, 0.0],
    [0.12, 0.0],
    [0.24, 0.06],
    [0.3, 0.16],
    [0.31, 0.26],
    [0.27, 0.34],
    [0.22, 0.38],
    [0.24, 0.42],
    [0.22, 0.44],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 26), MAT.bronze);
  body.position.y = 0.14;
  g.add(body);

  // 双耳
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 8, 16), MAT.bronze);
    ear.position.set(sx * 0.28, 0.6, 0);
    ear.rotation.y = Math.PI / 2;
    g.add(ear);
  }

  // 炉盖
  const lid = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.14, 24, 1, true), MAT.bronze);
  lid.position.y = 0.62;
  g.add(lid);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), MAT.gold);
  knob.position.y = 0.7;
  g.add(knob);

  // 青烟粒子
  const smoke = new THREE.Group();
  const tex = makeSmokeTexture();
  const sprites = [];
  for (let i = 0; i < 14; i++) {
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false });
    const s = new THREE.Sprite(mat);
    s.scale.setScalar(0.12);
    smoke.add(s);
    sprites.push(s);
  }
  smoke.position.y = 0.72;
  smoke.visible = false;
  smoke.userData.sprites = sprites;
  smoke.userData.t = 0;
  g.add(smoke);

  return { root: g, smoke };
}

/* ------------------------------------------------------------------ */
/* 环境装饰件：灯具、挂画、藻井、地面纹样、陶罐                        */
/* ------------------------------------------------------------------ */

const glowTex = makeGlowTexture();

export function createGlowSprite(scale = 1, opacity = 0.55) {
  const mat = new THREE.SpriteMaterial({
    map: glowTex,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.setScalar(scale);
  return sprite;
}

export function createSconce() {
  const g = new THREE.Group();
  const back = box(0.12, 0.46, 0.08, MAT.gold);
  back.position.z = 0.04;
  g.add(back);
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.065, 0.2, 16, 1, true), MAT.gold);
  cup.position.set(0, 0.24, 0.24);
  g.add(cup);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), MAT.emissiveWarm);
  flame.position.set(0, 0.32, 0.24);
  g.add(flame);
  const glow = createGlowSprite(0.9, 0.5);
  glow.position.set(0, 0.33, 0.24);
  g.add(glow);
  return g;
}

function drawMeander(ctx, x0, y0, w, h, count, color, lw) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  const step = w / count;
  for (let i = 0; i < count; i++) {
    const x = x0 + i * step;
    ctx.beginPath();
    ctx.moveTo(x + step * 0.16, y0 + h);
    ctx.lineTo(x + step * 0.16, y0 + h * 0.18);
    ctx.lineTo(x + step * 0.78, y0 + h * 0.18);
    ctx.lineTo(x + step * 0.78, y0 + h * 0.66);
    ctx.lineTo(x + step * 0.42, y0 + h * 0.66);
    ctx.stroke();
  }
}

function drawPainting(kind, cw, ch) {
  const canvas = makeCanvas(cw, ch);
  const ctx = canvas.getContext('2d');
  const fw = Math.round(cw * 0.05);
  ctx.fillStyle = '#170f09';
  ctx.fillRect(0, 0, cw, ch);
  ctx.strokeStyle = '#8a6b38';
  ctx.lineWidth = Math.max(2, fw * 0.16);
  ctx.strokeRect(fw * 0.55, fw * 0.55, cw - fw * 1.1, ch - fw * 1.1);

  const ix = fw;
  const iy = fw;
  const iw = cw - fw * 2;
  const ih = ch - fw * 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(ix, iy, iw, ih);
  ctx.clip();

  if (kind === 'landscape') {
    const bg = ctx.createLinearGradient(0, iy, 0, iy + ih);
    bg.addColorStop(0, '#ece3c9');
    bg.addColorStop(1, '#cfc2a0');
    ctx.fillStyle = bg;
    ctx.fillRect(ix, iy, iw, ih);
    // 远山
    const layers = [
      { y: 0.6, c: 'rgba(92,100,102,0.45)', a: 0.16 },
      { y: 0.72, c: 'rgba(62,70,72,0.65)', a: 0.22 },
      { y: 0.86, c: 'rgba(36,42,44,0.85)', a: 0.3 },
    ];
    for (const L of layers) {
      ctx.beginPath();
      ctx.moveTo(ix, iy + ih);
      ctx.lineTo(ix, iy + ih * L.y);
      for (let i = 0; i <= 6; i++) {
        const px = ix + (iw / 6) * i;
        const py = iy + ih * (L.y - Math.sin(i * 1.7 + L.a * 10) * 0.11 - L.a * 0.05);
        ctx.lineTo(px, py);
      }
      ctx.lineTo(ix + iw, iy + ih);
      ctx.closePath();
      ctx.fillStyle = L.c;
      ctx.fill();
    }
    // 落日
    ctx.beginPath();
    ctx.arc(ix + iw * 0.76, iy + ih * 0.26, ih * 0.075, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(176,86,58,0.55)';
    ctx.fill();
    // 题字 + 印章
    ctx.fillStyle = '#33291d';
    ctx.font = `${Math.round(ih * 0.085)}px ${SERIF}`;
    ctx.textAlign = 'center';
    ['山', '高', '水', '长'].forEach((ch2, i) => ctx.fillText(ch2, ix + iw * 0.11, iy + ih * (0.2 + i * 0.12)));
    ctx.fillStyle = 'rgba(168,52,40,0.85)';
    ctx.fillRect(ix + iw * 0.06, iy + ih * 0.76, ih * 0.07, ih * 0.07);
  } else if (kind === 'calligraphy') {
    ctx.fillStyle = '#e9e0c4';
    ctx.fillRect(ix, iy, iw, ih);
    ctx.fillStyle = '#2b241a';
    ctx.font = `${Math.round(iw * 0.33)}px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ['礼', '乐'].forEach((ch2, i) => ctx.fillText(ch2, ix + iw / 2, iy + ih * (0.32 + i * 0.36)));
    ctx.fillStyle = 'rgba(168,52,40,0.9)';
    ctx.fillRect(ix + iw * 0.7, iy + ih * 0.8, iw * 0.13, iw * 0.13);
  } else {
    ctx.fillStyle = '#221a12';
    ctx.fillRect(ix, iy, iw, ih);
    drawMeander(ctx, ix + iw * 0.06, iy + ih * 0.08, iw * 0.88, ih * 0.14, 7, 'rgba(201,168,106,0.8)', ih * 0.014);
    drawMeander(ctx, ix + iw * 0.06, iy + ih * 0.78, iw * 0.88, ih * 0.14, 7, 'rgba(201,168,106,0.8)', ih * 0.014);
    // 饕餮双目
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(ix + iw * 0.5 + sx * iw * 0.16, iy + ih * 0.46, iw * 0.08, ih * 0.11, 0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(214,180,116,0.9)';
      ctx.lineWidth = ih * 0.012;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ix + iw * 0.5 + sx * iw * 0.16, iy + ih * 0.46, iw * 0.025, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(214,180,116,0.95)';
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(214,180,116,0.5)';
    ctx.lineWidth = ih * 0.01;
    ctx.beginPath();
    ctx.moveTo(ix + iw * 0.5, iy + ih * 0.56);
    ctx.lineTo(ix + iw * 0.5, iy + ih * 0.7);
    ctx.stroke();
  }

  ctx.restore();
  return canvas;
}

export function createPainting(kind = 'landscape', { width = 1.6, height = 1.1 } = {}) {
  const cw = 768;
  const ch = Math.round((cw * height) / width);
  const tex = new THREE.CanvasTexture(drawPainting(kind, cw, ch));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 })
  );
}

export function createCaisson({ radius = 1.9 } = {}) {
  const g = new THREE.Group();

  const frame = box(radius * 2.12, 0.14, radius * 2.12, MAT.woodDark);
  frame.position.y = 0.2;
  g.add(frame);

  // 井口金色边线
  for (const sx of [-1, 1]) {
    const lip = box(radius * 2.12, 0.05, 0.07, MAT.gold);
    lip.position.set(0, 0.12, sx * radius * 1.03);
    g.add(lip);
    const lip2 = box(0.07, 0.05, radius * 2.12, MAT.gold);
    lip2.position.set(sx * radius * 1.03, 0.12, 0);
    g.add(lip2);
  }

  const ringOuter = new THREE.Mesh(new THREE.RingGeometry(radius * 0.84, radius, 8), MAT.gold);
  ringOuter.rotation.x = Math.PI / 2;
  g.add(ringOuter);

  const ringInner = new THREE.Mesh(new THREE.RingGeometry(radius * 0.5, radius * 0.6, 8), MAT.wood);
  ringInner.rotation.x = Math.PI / 2;
  ringInner.position.y = -0.012;
  g.add(ringInner);

  const panel = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.48, 8), MAT.woodDark);
  panel.rotation.x = Math.PI / 2;
  panel.position.y = -0.022;
  g.add(panel);

  const core = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.32, 8), MAT.emissiveWarm);
  core.rotation.x = Math.PI / 2;
  core.position.y = -0.034;
  g.add(core);

  const glow = createGlowSprite(1.1, 0.45);
  glow.position.y = -0.12;
  g.add(glow);

  return g;
}

export function createFloorMedallion({ radius = 2.6 } = {}) {
  const size = 1024;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.translate(size / 2, size / 2);

  const gold = 'rgba(201,168,106,0.8)';
  ctx.strokeStyle = gold;

  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(0, 0, 486, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 462, 0, Math.PI * 2);
  ctx.stroke();

  // 外圈放射短线
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    const r1 = 448;
    const r2 = i % 4 === 0 ? 424 : 438;
    ctx.lineWidth = i % 4 === 0 ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
    ctx.stroke();
  }

  // 回纹环
  ctx.lineWidth = 5;
  for (let i = 0; i < 32; i++) {
    ctx.save();
    ctx.rotate((i / 32) * Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(-16, -392);
    ctx.lineTo(-16, -352);
    ctx.lineTo(16, -352);
    ctx.lineTo(16, -376);
    ctx.lineTo(0, -376);
    ctx.stroke();
    ctx.restore();
  }

  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 330, 0, Math.PI * 2);
  ctx.stroke();

  // 内圈云纹
  ctx.lineWidth = 4;
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate((i / 8) * Math.PI * 2);
    ctx.beginPath();
    ctx.arc(0, -210, 46, 0.1, Math.PI * 1.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -158, 26, Math.PI * 0.2, Math.PI * 1.4);
    ctx.stroke();
    ctx.restore();
  }

  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 96, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 72),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      toneMapped: false,
    })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  return mesh;
}

/* ------------------------------------------------------------------ */
/* 青花瓷盘：浅口盘 + 青花缠枝莲纹 + 木质盘架                            */
/* ------------------------------------------------------------------ */
function makePorcelainPlateTexture() {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  const C = 256;
  const blue = (a) => `rgba(26, 62, 108, ${a})`;

  const bg = ctx.createRadialGradient(C, C, 18, C, C, 256);
  bg.addColorStop(0, '#f7f9f4');
  bg.addColorStop(0.72, '#eaf0e9');
  bg.addColorStop(1, '#d8e1d8');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  // 釉面冰裂开片
  ctx.strokeStyle = 'rgba(120, 142, 150, 0.18)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 34; i++) {
    let x = (i * 97) % 512;
    let y = (i * 173) % 512;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 3; k++) {
      x += ((i * 37 + k * 53) % 60) - 30;
      y += ((i * 61 + k * 29) % 60) - 30;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // 口沿双蓝线
  ctx.strokeStyle = blue(0.95);
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(C, C, 246, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(C, C, 232, 0, Math.PI * 2);
  ctx.stroke();

  // 外圈莲瓣纹
  for (let i = 0; i < 12; i++) {
    ctx.save();
    ctx.translate(C, C);
    ctx.rotate((i * Math.PI) / 6);
    ctx.beginPath();
    ctx.ellipse(0, -198, 23, 33, 0, 0, Math.PI * 2);
    ctx.fillStyle = blue(0.3);
    ctx.fill();
    ctx.strokeStyle = blue(0.9);
    ctx.lineWidth = 4;
    ctx.stroke();
    // 瓣心
    ctx.beginPath();
    ctx.ellipse(0, -198, 9, 15, 0, 0, Math.PI * 2);
    ctx.strokeStyle = blue(0.75);
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }

  // 内圈
  ctx.strokeStyle = blue(0.75);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(C, C, 156, 0, Math.PI * 2);
  ctx.stroke();

  // 缠枝卷草
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.translate(C, C);
    ctx.rotate((i * Math.PI) / 3 + 0.3);
    ctx.strokeStyle = blue(0.8);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, -128);
    ctx.quadraticCurveTo(34, -100, 8, -74);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(32, -104, 11, 18, 0.55, 0, Math.PI * 2);
    ctx.fillStyle = blue(0.3);
    ctx.fill();
    ctx.strokeStyle = blue(0.8);
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  // 中心莲纹
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.translate(C, C);
    ctx.rotate((i * Math.PI) / 4);
    ctx.beginPath();
    ctx.ellipse(0, -56, 16, 28, 0, 0, Math.PI * 2);
    ctx.fillStyle = blue(0.28);
    ctx.fill();
    ctx.strokeStyle = blue(0.85);
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(C, C, 25, 0, Math.PI * 2);
  ctx.fillStyle = blue(0.8);
  ctx.fill();
  ctx.strokeStyle = blue(0.95);
  ctx.lineWidth = 3;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createPorcelainPlate({ radius = 0.36 } = {}) {
  const g = new THREE.Group();
  const R = radius;

  const dish = new THREE.Group();

  const profile = [
    [0.0, 0.012],
    [R * 0.5, 0.004],
    [R * 0.8, 0.02],
    [R * 0.94, 0.055],
    [R, 0.082],
    [R, 0.068],
    [R * 0.93, 0.038],
    [R * 0.78, 0.0],
    [R * 0.4, -0.03],
    [0.0, -0.04],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  dish.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 64), MAT.porcelain));

  const face = new THREE.Mesh(
    new THREE.CircleGeometry(R * 0.9, 64),
    new THREE.MeshStandardMaterial({ map: makePorcelainPlateTexture(), roughness: 0.15, metalness: 0.02 })
  );
  face.rotation.x = -Math.PI / 2;
  face.position.y = 0.026;
  dish.add(face);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.006, 8, 64), MAT.porcelainBlue);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.082;
  dish.add(rim);

  // 立起来，略微后仰
  dish.rotation.x = Math.PI / 2 - 0.1;
  dish.position.y = R * 0.97 + 0.02;
  g.add(dish);

  // 木质盘架
  const stand = box(0.46, 0.026, 0.22, MAT.woodDark);
  stand.position.y = 0.013;
  g.add(stand);
  for (const sx of [-1, 1]) {
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.16, 10), MAT.gold);
    peg.position.set(sx * 0.155, 0.09, -0.05);
    g.add(peg);
  }

  return g;
}

export function createJar({ scale = 1, color = 0xb08a63 } = {}) {
  const profile = [
    [0.0, 0.0],
    [0.16, 0.0],
    [0.24, 0.06],
    [0.3, 0.18],
    [0.32, 0.34],
    [0.28, 0.5],
    [0.2, 0.6],
    [0.18, 0.68],
    [0.2, 0.72],
    [0.19, 0.75],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const mesh = new THREE.Mesh(
    new THREE.LatheGeometry(profile, 28),
    new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05 })
  );
  mesh.scale.setScalar(scale);
  return mesh;
}

/* ------------------------------------------------------------------ */
/* 先贤文化展板：木质宣传栏 + 三幅人物展板                              */
/* ------------------------------------------------------------------ */
export function createPosterBoard({ posters = [], title = '先贤遗风', width = 3.4, height = 1.86 } = {}) {
  const g = new THREE.Group();

  const back = box(width, height, 0.07, MAT.woodDark);
  g.add(back);

  const trim = 0.038;
  const barH = box(width + 0.06, trim, 0.09, MAT.gold);
  barH.position.y = height / 2;
  g.add(barH);
  const barH2 = barH.clone();
  barH2.position.y = -height / 2;
  g.add(barH2);
  const barV = box(trim, height + 0.06, 0.09, MAT.gold);
  barV.position.x = -width / 2;
  g.add(barV);
  const barV2 = barV.clone();
  barV2.position.x = width / 2;
  g.add(barV2);

  const plaque = makePlaque(title, { width: 1.2, height: 0.33 });
  plaque.position.set(0, height / 2 - 0.28, 0.045);
  g.add(plaque);

  // 人物展板：保持原始 187×233 的比例
  const pw = 0.96;
  const ph = (pw * 233) / 187;
  const loader = new THREE.TextureLoader();
  posters.forEach((url, i) => {
    const x = (i - (posters.length - 1) / 2) * (pw + 0.09);

    const border = new THREE.Mesh(
      new THREE.PlaneGeometry(pw + 0.06, ph + 0.06),
      new THREE.MeshStandardMaterial({ color: 0x4a3a28, roughness: 0.85 })
    );
    border.position.set(x, -0.26, 0.036);
    g.add(border);

    const tex = loader.load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const poster = new THREE.Mesh(
      new THREE.PlaneGeometry(pw, ph),
      new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })
    );
    poster.position.set(x, -0.26, 0.04);
    g.add(poster);
  });

  return g;
}
