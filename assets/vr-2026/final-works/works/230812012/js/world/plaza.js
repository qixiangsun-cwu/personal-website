(function (global) {
  function create(ctx) {
    const { THREE, scene, ELEMENTS, clickables, rng, add, nearAngle,
      makeFlowTexture, makeGridTexture, stone, stoneDark, stoneWarm, gold, iron,
      wood, leather } = ctx;
    // 广场地面纹样：同心石环 + 放射线 + 暖色磨圆颗粒
    function makePlazaFloorTexture() {
      const c = document.createElement('canvas');
      c.width = c.height = 512;
      const g = c.getContext('2d');
      g.fillStyle = '#332f31';
      g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 1100; i++) {
        g.fillStyle = `rgba(${200 + Math.floor(Math.random() * 55)},${150 +
          Math.floor(Math.random() * 50)},${100 + Math.floor(Math.random() * 40)},${0.03 +
          Math.random() * 0.05})`;
        g.beginPath();
        g.arc(Math.random() * 512, Math.random() * 512, 0.8 + Math.random() * 2.2,
          0, Math.PI * 2);
        g.fill();
      }
      for (let r = 34; r <= 250; r += 43) {
        g.beginPath();
        g.arc(256, 256, r, 0, Math.PI * 2);
        g.strokeStyle = 'rgba(216,168,96,0.20)';
        g.lineWidth = r % 86 === 34 ? 5 : 3;
        g.stroke();
      }
      g.strokeStyle = 'rgba(216,168,96,0.12)';
      g.lineWidth = 2;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        g.beginPath();
        g.moveTo(256 + Math.cos(a) * 34, 256 + Math.sin(a) * 34);
        g.lineTo(256 + Math.cos(a) * 251, 256 + Math.sin(a) * 251);
        g.stroke();
      }
      const t = new THREE.CanvasTexture(c);
      t.encoding = THREE.sRGBEncoding;
      t.anisotropy = 4;
      return t;
    }
    const flameMaterial = new THREE.MeshBasicMaterial({ color: 0xffa050, transparent: true,
      opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    const flameGlowMaterial = new THREE.MeshBasicMaterial({ color: 0xffb066, transparent: true,
      opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false });
    const flickerFlames = [];
    function buildFlame(parent, x, y, z, scale) {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22 * scale, 0.72 * scale, 7),
        flameMaterial);
      flame.position.set(x, y, z);
      parent.add(flame);
      flickerFlames.push(flame);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.34 * scale, 8, 8), flameGlowMaterial);
      glow.position.set(x, y - 0.08 * scale, z);
      parent.add(glow);
      return flame;
    }
    function build() {
  // ---------- plaza floor（草地广场：草皮顶面 + 石质台沿） ----------
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(24, 25.2, 1.2, 64), stone);
  platform.position.y = -0.6;
  platform.receiveShadow = true;
  scene.add(platform);
  const step = new THREE.Mesh(new THREE.CylinderGeometry(25.6, 27, 0.7, 64), stoneDark);
  step.position.y = -1.25;
  step.receiveShadow = true;
  scene.add(step);
  // 草皮顶面：与外围大地共用同一套草地纹理，广场像从草甸上修整出来的一块
  if (window.LanternWorld && window.LanternWorld.makeGrassTexture) {
    const plazaGrass = new THREE.Mesh(new THREE.CircleGeometry(23.9, 64),
      new THREE.MeshStandardMaterial({ map: window.LanternWorld.makeGrassTexture(rng, THREE),
        color: 0x8fa080, roughness: 1, metalness: 0 }));
    plazaGrass.rotation.x = -Math.PI / 2;
    plazaGrass.position.y = 0.02;
    plazaGrass.receiveShadow = true;
    scene.add(plazaGrass);
  }

  const inlay = new THREE.Mesh(new THREE.CircleGeometry(11.5, 64),
    new THREE.MeshStandardMaterial({ map: makePlazaFloorTexture(), color: 0xcfc4bb,
      roughness: 0.88, metalness: 0.08 }));
  inlay.rotation.x = -Math.PI / 2;
  inlay.position.y = 0.03;
  inlay.receiveShadow = true;
  scene.add(inlay);
  const runeRing = new THREE.Mesh(new THREE.TorusGeometry(9.6, 0.07, 6, 96),
    new THREE.MeshBasicMaterial({ color: 0xd8a860, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false }));
  runeRing.rotation.x = Math.PI / 2;
  runeRing.position.y = 0.08;
  scene.add(runeRing);

  // 内圈八盏暖光灯柱（无实体碰撞，装饰用）
  const postBulbMat = new THREE.MeshStandardMaterial({ color: 0x2a2118, emissive: 0xffc98a,
    emissiveIntensity: 1.5, roughness: 0.6 });
  const postGlowMat = new THREE.MeshBasicMaterial({ color: 0xffb066, transparent: true,
    opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const px = Math.cos(a) * 16, pz = Math.sin(a) * 16;
    add(scene, new THREE.CylinderGeometry(0.16, 0.24, 1.75, 7), stoneDark, px, 0.87, pz);
    add(scene, new THREE.BoxGeometry(0.46, 0.46, 0.46), iron, px, 1.92, pz);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 8), postBulbMat);
    bulb.position.set(px, 1.92, pz);
    scene.add(bulb);
    const bulbGlow = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 8), postGlowMat);
    bulbGlow.position.set(px, 1.92, pz);
    scene.add(bulbGlow);
  }

  // balustrade with four trial gaps and the north village view
  const gaps = [0, Math.PI, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.5];
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    if (gaps.some(g => nearAngle(a, g, 0.2))) continue;
    const p = add(scene, new THREE.BoxGeometry(0.72, 1.5, 0.72), stoneWarm,
      Math.cos(a) * 23.2, 0.75, Math.sin(a) * 23.2);
    p.rotation.y = -a;
  }
  const columnAngles = [0.3, 0.75, 2.25, 3.4, 5.7, 6.0];
  for (const a of columnAngles) {
    const h = 3.5 + rng() * 4.5;
    add(scene, new THREE.CylinderGeometry(0.85, 1.0, h, 9), stone,
      Math.cos(a) * 20.5, h / 2, Math.sin(a) * 20.5);
  }

  // ---------- trial entrances ----------
  const trialDoors = {};
  // 石牌提示牌：暗底圆角石牌 + 元素色描边（替换原来的大字横幅）
  function makePlaqueTexture(text, colorHex, ordinal) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 160;
    const g = c.getContext('2d');
    const col = `#${colorHex.toString(16).padStart(6, '0')}`;
    function plaquePath(x, y, w, h, cut) {
      g.beginPath();
      g.moveTo(x + cut, y);
      g.lineTo(x + w - cut, y);
      g.lineTo(x + w, y + cut);
      g.lineTo(x + w, y + h - cut);
      g.lineTo(x + w - cut, y + h);
      g.lineTo(x + cut, y + h);
      g.lineTo(x, y + h - cut);
      g.lineTo(x, y + cut);
      g.closePath();
    }
    const bg = g.createLinearGradient(0, 0, 0, 160);
    bg.addColorStop(0, '#1a2029');
    bg.addColorStop(0.48, '#0b1017');
    bg.addColorStop(1, '#161b22');
    plaquePath(7, 7, 498, 146, 13);
    g.fillStyle = bg;
    g.fill();
    g.strokeStyle = 'rgba(200,164,106,0.5)';
    g.lineWidth = 2;
    g.stroke();
    plaquePath(15, 15, 482, 130, 9);
    g.strokeStyle = 'rgba(152,164,180,0.24)';
    g.lineWidth = 1;
    g.stroke();

    // 极细刻度与上方的元素色光线，让名牌接近小型仪盘。
    g.strokeStyle = 'rgba(152,164,180,0.1)';
    for (let x = 28; x <= 484; x += 24) {
      g.beginPath(); g.moveTo(x, 22); g.lineTo(x, 28); g.stroke();
      g.beginPath(); g.moveTo(x, 132); g.lineTo(x, 138); g.stroke();
    }
    const edge = g.createLinearGradient(65, 0, 447, 0);
    edge.addColorStop(0, 'rgba(200,164,106,0)');
    edge.addColorStop(0.2, col);
    edge.addColorStop(0.8, col);
    edge.addColorStop(1, 'rgba(200,164,106,0)');
    g.fillStyle = edge;
    g.globalAlpha = 0.72;
    g.fillRect(65, 16, 382, 2);
    g.globalAlpha = 1;

    // 左侧序号印记
    g.save();
    g.translate(58, 80);
    g.rotate(Math.PI / 4);
    g.fillStyle = 'rgba(7,11,17,0.9)';
    g.strokeStyle = col;
    g.lineWidth = 2;
    g.fillRect(-19, -19, 38, 38);
    g.strokeRect(-19, -19, 38, 38);
    g.restore();
    g.fillStyle = '#e3c28a';
    g.font = '500 18px "Noto Serif SC", "Songti SC", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ordinal || '', 58, 80);
    g.strokeStyle = 'rgba(200,164,106,0.32)';
    g.beginPath(); g.moveTo(94, 39); g.lineTo(94, 121); g.stroke();

    // 主标题
    g.fillStyle = '#f0e6d2';
    g.font = '600 54px "Noto Serif SC", "Songti SC", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 294, 80);

    // 四角刻线
    g.strokeStyle = col;
    g.globalAlpha = 0.72;
    [[28, 28, 1, 1], [484, 28, -1, 1], [28, 132, 1, -1], [484, 132, -1, -1]]
      .forEach(([x, y, sx, sy]) => {
        g.beginPath(); g.moveTo(x, y + sy * 10); g.lineTo(x, y); g.lineTo(x + sx * 10, y); g.stroke();
      });
    g.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 4;
    return t;
  }
  function buildTrialArch(e, index) {
    const g = new THREE.Group();
    g.position.copy(e.entrance);
    // 强制朝向中心，不再使用 atan2 倾斜
    g.rotation.y = e.entrance.x < 0 ? Math.PI / 2 : -Math.PI / 2;
    scene.add(g);
    // 灰盒门框（模型加载前兜底）
    const postA = add(g, new THREE.BoxGeometry(1.3, 6.2, 1.3), stoneWarm, -3.2, 3.1, 0);
    const postB = add(g, new THREE.BoxGeometry(1.3, 6.2, 1.3), stoneWarm, 3.2, 3.1, 0);
    const lintel = add(g, new THREE.BoxGeometry(7.8, 1.3, 1.4), stoneWarm, 0, 6.75, 0);
    [postA, postB, lintel].forEach(o => { o.userData.__editorTransient = true; });
    // 石拱门模型：开口朝行走方向（yaw 90°），门洞宽 5.6、高 6.2、进深 1.4
    LanternModels.place(g, 'Arch', { yaw: Math.PI / 2, height: 6.2,
      stretch: { x: 1.174, z: 1.304 }, onDone() {
        postA.visible = false; postB.visible = false; lintel.visible = false;
        postA.userData.__editorObsoleteDecoration = true;
        postB.userData.__editorObsoleteDecoration = true;
        lintel.userData.__editorObsoleteDecoration = true;
      }});
    // 石牌：挂在拱门内侧上方
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.85),
      new THREE.MeshBasicMaterial({ map: makePlaqueTexture(
        `${e.name}之试炼`, e.color, ['壹', '贰', '叁', '肆'][index]),
        transparent: true, side: THREE.DoubleSide }));
    sign.name = 'TrialPlaque_' + e.key;
    sign.position.set(0, 5.0, 0.7);
    g.add(sign);
    const barrier = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 5.4),
      new THREE.MeshBasicMaterial({ color: e.color, transparent: true,
        opacity: e.key === 'fire' ? 0.02 : 0.24,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
    barrier.position.set(0, 3.0, 0.25);
    g.add(barrier);
    const light = new THREE.PointLight(e.color, 0.7, 14, 2);
    light.position.set(0, 3.4, 1.8);
    g.add(light);
    // 门侧火盆：铁钵 + 暖橙火焰
    [-2.1, 2.1].forEach(x => {
      add(g, new THREE.CylinderGeometry(0.3, 0.4, 0.9, 8), iron, x, 0.45, 1.3);
      add(g, new THREE.CylinderGeometry(0.44, 0.3, 0.24, 8), iron, x, 0.98, 1.3);
      buildFlame(g, x, 1.4, 1.3, 0.9);
    });
    trialDoors[e.key] = { group: g, barrier, light };
    return g;
  }
  ELEMENTS.forEach(buildTrialArch);

  // north final gate and village view
  const northGate = new THREE.Group();
  northGate.position.set(0, 0, -23);
  scene.add(northGate);
  add(northGate, new THREE.BoxGeometry(1.8, 11, 1.8), stoneDark, -6.8, 5.5, 0);
  add(northGate, new THREE.BoxGeometry(1.8, 11, 1.8), stoneDark, 6.8, 5.5, 0);
  add(northGate, new THREE.BoxGeometry(15.2, 1.7, 2.0), stoneDark, 0, 11.6, 0);
  add(northGate, new THREE.BoxGeometry(15.2, 0.18, 0.18), gold, 0, 12.6, 0.8);
  // 保留不可见占位，避免删除子节点后改变编辑器的场景路径。
  const gateSign = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 1.2),
    new THREE.MeshBasicMaterial({ visible: false }));
  gateSign.name = 'LegacyGateSign';
  gateSign.visible = false;
  gateSign.position.set(0, 13.2, 0.9);
  northGate.add(gateSign);
  const gridTex = makeGridTexture();
  const barrierMat = new THREE.MeshBasicMaterial({ map: gridTex, color: 0x66ddff, transparent: true,
    opacity: 0.22, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false });
  const northBarrier = new THREE.Mesh(new THREE.PlaneGeometry(11, 10), barrierMat);
  northBarrier.position.set(0, 5.2, 0.6);
  northGate.add(northBarrier);
  const bridgeMat = new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  add(scene, new THREE.BoxGeometry(5.0, 0.35, 20.5), stoneWarm, 0, -0.05, -30.5);
  const pathGlow = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 20.0), bridgeMat);
  pathGlow.position.set(0, 0.22, -30.5);
  scene.add(pathGlow);
  const pathLanternMats = [];
  for (let i = 0; i < 5; i++) {
    const z = -22.5 - i * 4;
    for (const x of [-2.9, 2.9]) {
      add(scene, new THREE.CylinderGeometry(0.08, 0.1, 1.4, 6), wood, x, 0.7, z);
      const m = new THREE.MeshStandardMaterial({ color: 0x2a2118, emissive: 0xffd180,
        emissiveIntensity: 0.02, roughness: 0.7 });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), m);
      bulb.position.set(x, 1.5, z);
      scene.add(bulb);
      pathLanternMats.push(m);
    }
  }
  const pathLight = new THREE.PointLight(0xffd180, 0, 22, 2);
  pathLight.position.set(0, 3, -30);
  scene.add(pathLight);

  const villageGate = new THREE.Group();
  villageGate.position.set(0, -0.5, -31.5);
  scene.add(villageGate);
  add(villageGate, new THREE.BoxGeometry(0.6, 5.2, 0.6), stoneWarm, -3.1, 2.6, 0);
  add(villageGate, new THREE.BoxGeometry(0.6, 5.2, 0.6), stoneWarm, 3.1, 2.6, 0);
  add(villageGate, new THREE.BoxGeometry(6.8, 0.7, 0.7), stoneWarm, 0, 5.35, 0);
  const villageSign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9),
    new THREE.MeshBasicMaterial({ visible: false }));
  villageSign.name = 'LegacyVillageSign';
  villageSign.visible = false;
  villageSign.position.set(0, 6.1, 0.45);
  villageGate.add(villageSign);

  // 村口大门两侧松树 + 广场边缘树木/灌木（GLB 模型装饰）
  LanternModels.place(scene, 'PineTree', { x: -5.6, y: -0.5, z: -31.5, height: 5.2, yaw: 0.4 });
  LanternModels.place(scene, 'PineTree', { x: 5.6, y: -0.5, z: -31.5, height: 5.6, yaw: -0.6 });
  [[15, 15], [-15, 15], [15, -15], [-15, -15]].forEach((p, i) => {
    LanternModels.place(scene, i % 2 ? 'TreeQuaternius' : 'PineTree',
      { x: p[0], z: p[1], height: 4.6 + (i % 3) * 0.6, yaw: i * 1.3 });
  });
  [[20, 3], [-20, 3], [3, 20], [-3, -20], [8, -20], [-8, 20]].forEach((p, i) => {
    LanternModels.place(scene, 'BushwithBerries',
      { x: p[0], z: p[1], height: 0.85 + (i % 2) * 0.25, yaw: i * 0.9 });
  });

  // ---------- lamps ----------
  const lamps = {};
  function buildLamp(e) {
    const g = new THREE.Group();
    g.position.copy(e.lamp);
    scene.add(g);
    const pedBase = add(g, new THREE.CylinderGeometry(1.6, 1.9, 0.4, 10), stoneDark, 0, 0.2, 0);
    const pedCol = add(g, new THREE.CylinderGeometry(0.55, 0.7, 2.0, 8), stone, 0, 1.4, 0);
    const pedBowl = add(g, new THREE.CylinderGeometry(0.85, 0.45, 0.55, 8), gold, 0, 2.6, 0);
    [pedBase, pedCol, pedBowl].forEach(o => { o.userData.__editorTransient = true; });
    // 石质灯座模型（加载后替换灰盒圆柱）
    LanternModels.place(g, 'around_base', { height: 2.8, onDone() {
      pedBase.visible = false; pedCol.visible = false; pedBowl.visible = false;
      pedBase.userData.__editorObsoleteDecoration = true;
      pedCol.userData.__editorObsoleteDecoration = true;
      pedBowl.userData.__editorObsoleteDecoration = true;
    }});
    const bowlGlowMat = new THREE.MeshBasicMaterial({ color: e.color, transparent: true,
      opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false });
    const bowlGlow = add(g, new THREE.CylinderGeometry(0.68, 0.35, 0.42, 8), bowlGlowMat, 0, 2.62, 0);
    const socket = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.045, 8, 40),
      new THREE.MeshBasicMaterial({ color: e.color, transparent: true, opacity: 0.35,
        blending: THREE.AdditiveBlending, depthWrite: false }));
    socket.rotation.x = Math.PI / 2;
    socket.position.y = 3.05;
    g.add(socket);
    const chargeRing = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.07, 8, 64),
      new THREE.MeshBasicMaterial({ color: e.color, transparent: true, opacity: 0.18,
        blending: THREE.AdditiveBlending, depthWrite: false }));
    chargeRing.rotation.x = Math.PI / 2;
    chargeRing.position.y = 3.5;
    chargeRing.geometry.setDrawRange(0, 0);
    g.add(chargeRing);
    const orbMat = new THREE.MeshBasicMaterial({ color: e.color, transparent: true,
      opacity: 0.35, depthWrite: false });
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), orbMat);
    orb.position.y = 2.8;
    orb.visible = false;
    g.add(orb);
    // 元素晶体：crystal 模型按元素色染色（叠在半透明光核外层）
    LanternModels.place(orb, 'crystal', { height: 1.0, tint: {
      color: e.color, emissive: e.color, emissiveIntensity: 0.55
    }});
    const light = new THREE.PointLight(e.color, 0, 26, 2);
    light.position.set(0, 3.2, 0);
    g.add(light);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.6, 2.6),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hit.position.y = 1.8;
    hit.userData = { kind: 'lamp', element: e.key };
    g.add(hit);
    clickables.push(hit);
    lamps[e.key] = { e, group: g, orb, orbMat, bowlGlowMat, socket, chargeRing,
      chargeRingCount: chargeRing.geometry.index ? chargeRing.geometry.index.count : 0,
      light, lit: false, charging: false, charge: 0, hit };
  }
  ELEMENTS.forEach(buildLamp);

  // ---------- element sources ----------
  const sources = {};
  function buildSource(e) {
    const g = new THREE.Group();
    g.position.copy(e.source);
    g.position.y = 0;
    scene.add(g);
    add(g, new THREE.CylinderGeometry(1.25, 1.5, 0.5, 10), stoneDark, 0, 0.25, 0);
    add(g, new THREE.CylinderGeometry(0.18, 0.24, 1.2, 8), stone, 0, 0.9, 0);
    const orbGroup = new THREE.Group();
    orbGroup.position.set(0, 2.2, 0);
    g.add(orbGroup);
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1),
      new THREE.MeshBasicMaterial({ color: e.color }));
    orbGroup.add(orb);
    const glow = new THREE.Mesh(new THREE.IcosahedronGeometry(0.85, 1),
      new THREE.MeshBasicMaterial({ color: e.color, transparent: true, opacity: 0.18, depthWrite: false }));
    orbGroup.add(glow);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.035, 8, 40),
      new THREE.MeshBasicMaterial({ color: e.color, transparent: true, opacity: 0.8,
        blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.rotation.x = Math.PI / 2;
    orbGroup.add(halo);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 7, 6, 1, true),
      new THREE.MeshBasicMaterial({ color: e.color, transparent: true, opacity: 0.1,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = 3.5;
    orbGroup.add(beam);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ visible: false }));
    label.name = 'LegacyElementSourceLabel';
    label.visible = false;
    label.scale.set(3.6, 0.8, 1);
    label.position.set(0, 3.6, 0);
    g.add(label);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(1.2, 12, 12),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hit.userData = { kind: 'source', element: e.key };
    orbGroup.add(hit);
    clickables.push(hit);
    sources[e.key] = { e, group: g, orbGroup, orb, halo, hit, taken: false };
  }
  ELEMENTS.forEach(buildSource);
  ELEMENTS.forEach(e => {
    sources[e.key].group.userData.__editorObsoleteDecoration = true;
  });
  sources.fire.taken = true;
  sources.fire.group.visible = false;
  sources.earth.taken = true;
  sources.earth.group.visible = false;
  sources.thunder.taken = true;
  sources.thunder.group.visible = false;
  sources.wind.taken = true;
  sources.wind.group.visible = false;

  // ---------- heart ----------
  const heartGroup = new THREE.Group();
  scene.add(heartGroup);
  add(heartGroup, new THREE.CylinderGeometry(4.4, 4.9, 0.5, 32), stoneDark, 0, 0.25, 0);
  const heartInlay = new THREE.Mesh(new THREE.CircleGeometry(4.0, 48),
    new THREE.MeshStandardMaterial({ color: 0x202632, roughness: 0.8, metalness: 0.12 }));
  heartInlay.rotation.x = -Math.PI / 2;
  heartInlay.position.y = 0.52;
  heartGroup.add(heartInlay);
  const heartRing = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.07, 6, 64),
    new THREE.MeshBasicMaterial({ color: 0xb08d57, transparent: true, opacity: 0.45,
      blending: THREE.AdditiveBlending, depthWrite: false }));
  heartRing.rotation.x = Math.PI / 2;
  heartRing.position.y = 0.56;
  heartGroup.add(heartRing);
  const heartCol = add(heartGroup, new THREE.CylinderGeometry(1.1, 1.4, 2.0, 10), stone, 0, 1.5, 0);
  const heartGold = add(heartGroup, new THREE.CylinderGeometry(1.6, 1.1, 0.5, 10), gold, 0, 2.7, 0);
  [heartCol, heartGold].forEach(o => { o.userData.__editorTransient = true; });
  // 中央灯座模型（加载后替换灰盒圆柱）
  LanternModels.place(heartGroup, 'central_base_', { height: 3.0, onDone() {
    heartCol.visible = false; heartGold.visible = false;
    heartCol.userData.__editorObsoleteDecoration = true;
    heartGold.userData.__editorObsoleteDecoration = true;
  }});
  const heartSocket = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.055, 8, 40),
    new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false }));
  heartSocket.rotation.x = Math.PI / 2;
  heartSocket.position.y = 3.1;
  heartGroup.add(heartSocket);

  const heartCore = new THREE.Group();
  heartCore.position.set(0, 4.0, 0);
  heartCore.visible = false;
  heartGroup.add(heartCore);
  const coreOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 2),
    new THREE.MeshBasicMaterial({ color: 0xffe2b0 }));
  heartCore.add(coreOrb);
  // 灯芯：晶体模型（加载后替换灰盒二十面体，染成暖金色并加自发光）
  // 用 tint 让 models.js 按实例克隆材质染色，避免污染四个元素晶体共用同一原型的材质
  LanternModels.place(heartCore, 'crystal', { height: 1.3, tint: {
    color: 0xffc27a, emissive: 0xff9a4f, emissiveIntensity: 0.45
  }, onDone() {
    coreOrb.visible = false;
    coreOrb.userData.__editorObsoleteDecoration = true;
  }});
  const coreGlow = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 2),
    new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0.2, depthWrite: false }));
  heartCore.add(coreGlow);
  const coreHalo = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.04, 8, 40),
    new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false }));
  coreHalo.rotation.x = Math.PI / 2;
  heartCore.add(coreHalo);
  const coreHit = new THREE.Mesh(new THREE.SphereGeometry(1.35, 12, 12),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  coreHit.userData = { kind: 'core' };
  heartCore.add(coreHit);
  clickables.push(coreHit);
  const heartHit = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 2.8, 16),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  heartHit.position.y = 2.6;
  heartHit.userData = { kind: 'heart' };
  heartGroup.add(heartHit);
  clickables.push(heartHit);
  const heartLight = new THREE.PointLight(0xffc98a, 0, 42, 2);
  heartLight.position.set(0, 4, 0);
  heartGroup.add(heartLight);
  const heartBeamMat = new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const heartBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 60, 12, 1, true), heartBeamMat);
  heartBeam.position.set(0, 30, 0);
  heartGroup.add(heartBeam);
  const heartPulse = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.09, 8, 64),
    new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false }));
  heartPulse.rotation.x = Math.PI / 2;
  heartPulse.position.y = 0.8;
  heartGroup.add(heartPulse);

  // held orb
  const heldOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 1),
    new THREE.MeshBasicMaterial({ color: 0xffffff }));
  heldOrb.visible = false;
  scene.add(heldOrb);
  const heldLight = new THREE.PointLight(0xffffff, 0.9, 5, 2);
  heldOrb.add(heldLight);

  // ---------- conduits ----------
  const conduits = {};
  const flowTex = makeFlowTexture();
  function buildConduit(e) {
    const from = new THREE.Vector3(e.lamp.x, 0.1, e.lamp.z);
    const to = new THREE.Vector3(0, 0.1, 0);
    const mid = from.clone().lerp(to, 0.5);
    const dir = to.clone().sub(from).normalize();
    mid.x += -dir.z * 1.8;
    mid.z += dir.x * 1.8;
    const curve = new THREE.CatmullRomCurve3([from, mid, to]);
    // 半透明管身：像玻璃导管，内层流动光效透出来
    const groove = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.24, 8, false),
      new THREE.MeshStandardMaterial({ color: 0x9fb4c8, roughness: 0.18, metalness: 0.15,
        transparent: true, opacity: 0.32, depthWrite: false }));
    groove.renderOrder = 1;
    groove.position.y = 0.0;
    scene.add(groove);
    const tex = flowTex.clone();
    tex.needsUpdate = true;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 1);
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: e.color, transparent: true,
      opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false });
    const glow = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.12, 8, false), mat);
    glow.position.y = 0.12;
    scene.add(glow);
    const baseMat = new THREE.MeshBasicMaterial({ color: e.color, transparent: true,
      opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false });
    const baseTube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.055, 6, false), baseMat);
    baseTube.position.y = 0.11;
    scene.add(baseTube);
    const pCount = 34;
    const pPos = new Float32Array(pCount * 3);
    const pTs = [];
    for (let i = 0; i < pCount; i++) {
      const t = rng();
      pTs.push(t);
      const p = curve.getPoint(t);
      pPos[i * 3] = p.x;
      pPos[i * 3 + 1] = p.y + 0.16;
      pPos[i * 3 + 2] = p.z;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({ color: e.color, size: 0.16, transparent: true,
      opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const points = new THREE.Points(pGeo, pMat);
    points.visible = false;
    scene.add(points);
    conduits[e.key] = { tex, mat, baseMat, active: false, charging: false,
      curve, points, pTs };
  }
  ELEMENTS.forEach(buildConduit);

      return { trialDoors, lamps, sources, conduits, heldOrb, heldLight,
        heartGroup, heartCore, coreOrb, coreHalo, heartLight, heartBeamMat,
        heartPulse, gridTex, barrierMat, northBarrier, bridgeMat,
        pathLanternMats, pathLight, flickerFlames };
    }
    return build();
  }
  global.LanternWorld = global.LanternWorld || {};
  global.LanternWorld.plaza = { create };
})(window);
