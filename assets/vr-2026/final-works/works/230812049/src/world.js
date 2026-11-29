import * as THREE from 'three';
import * as M from './models.js';
import { makeCanvas, makeSignMesh, makeLabelSprite, makeGlowTexture } from './ui.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';

/* ---------------------------------- 贴图 ---------------------------------- */

function makeFloorTexture() {
  const canvas = makeCanvas(1024, 1024);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#3b342c';
  ctx.fillRect(0, 0, 1024, 1024);

  const tile = 256;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const v = 8 + Math.random() * 10;
      ctx.fillStyle = `rgb(${66 + v}, ${58 + v}, ${48 + v})`;
      ctx.fillRect(x * tile + 5, y * tile + 5, tile - 10, tile - 10);
      ctx.strokeStyle = 'rgba(140,120,90,0.13)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x * tile + 14, y * tile + 14, tile - 28, tile - 28);
    }
  }
  ctx.strokeStyle = 'rgba(190,160,110,0.22)';
  ctx.lineWidth = 5;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * tile, 0);
    ctx.lineTo(i * tile, 1024);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * tile);
    ctx.lineTo(1024, i * tile);
    ctx.stroke();0
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 7);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createEnvironment(renderer) {
  const canvas = makeCanvas(128, 64);
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, '#1c2028');
  g.addColorStop(0.42, '#4a4136');
  g.addColorStop(0.58, '#6d5a41');
  g.addColorStop(1, '#12100e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 64);
  for (const x of [22, 64, 106]) {
    const rg = ctx.createRadialGradient(x, 18, 0, x, 18, 16);
    rg.addColorStop(0, 'rgba(255,232,196,1)');
    rg.addColorStop(1, 'rgba(255,232,196,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(x - 16, 2, 32, 32);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const env = pmrem.fromEquirectangular(tex).texture;
  pmrem.dispose();
  tex.dispose();
  return env;
}

/* --------------------------------- 建筑构件 -------------------------------- */

const WALL_MAT = new THREE.MeshStandardMaterial({ color: 0x857a69, roughness: 0.94, metalness: 0.02 });
const CEIL_MAT = new THREE.MeshStandardMaterial({
  color: 0x453d33,
  roughness: 0.95,
  emissive: 0x2a241d,
  emissiveIntensity: 0.65,
});
const FLOOR_MAT = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.04 });

function addWall(scene, x1, z1, x2, z2, { h = 7.5, t = 0.4, y0 = 0, trim = true } = {}) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const g = new THREE.Group();
  g.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
  g.rotation.y = -Math.atan2(dz, dx);

  const wall = new THREE.Mesh(new THREE.BoxGeometry(len, h, t), WALL_MAT);
  wall.position.y = y0 + h / 2;
  g.add(wall);

  if (trim && y0 === 0) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(len, 0.5, t + 0.07), M.MAT.woodDark);
    base.position.y = 0.25;
    g.add(base);
    const trimLine = new THREE.Mesh(new THREE.BoxGeometry(len, 0.045, t + 0.11), M.MAT.gold);
    trimLine.position.y = 0.52;
    g.add(trimLine);
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(len, 0.26, t + 0.16), M.MAT.woodDark);
    cornice.position.y = h - 0.13;
    g.add(cornice);
  }

  scene.add(g);
  return g;
}

function addCeiling(scene, cx, cz, w, d, y) {
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, d), CEIL_MAT);
  ceil.position.set(cx, y, cz);
  scene.add(ceil);
}

function addLightStrip(scene, cx, cz, w, d, y) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x2a2118,
    emissive: 0xffc078,
    emissiveIntensity: 0.85,
    roughness: 0.6,
  });
  const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), mat);
  strip.position.set(cx, y, cz);
  scene.add(strip);
}

function addColumn(scene, x, z, h = 7.5) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.3, 24), M.MAT.stoneDark);
  base.position.y = 0.15;
  g.add(base);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, h - 0.7, 24), M.MAT.stoneLight);
  shaft.position.y = h / 2;
  g.add(shaft);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.44, 0.3, 24), M.MAT.stone);
  cap.position.y = h - 0.35;
  g.add(cap);
  const goldRing = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.03, 8, 28), M.MAT.gold);
  goldRing.rotation.x = Math.PI / 2;
  goldRing.position.y = 1.4;
  g.add(goldRing);
  g.position.set(x, 0, z);
  scene.add(g);
  return g;
}

/* ---------------------------------- 灯光 ---------------------------------- */

function createLights(scene) {
  const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x2a2117, 0.78);
  scene.add(hemi);

  const dir = new THREE.DirectionalLight(0xfff2dc, 1.15);
  dir.position.set(10, 16, 8);
  scene.add(dir);

  const ambient = new THREE.AmbientLight(0xffe6c4, 0.3);
  scene.add(ambient);

  const spots = [];
  function addSpot(target, pos, { base = 70, focus = 260, angle = 0.5, color = 0xffd7a3 } = {}) {
    const s = new THREE.SpotLight(color, base, 11, angle, 0.55, 1.4);
    s.position.set(pos.x, pos.y, pos.z);
    s.target.position.set(target.x, target.y, target.z);
    scene.add(s);
    scene.add(s.target);
    spots.push({ light: s, base, focus });
    return s;
  }

  const points = [];
  function addPoint(pos, intensity = 14, color = 0xffd6a0) {
    const p = new THREE.PointLight(color, intensity, 17, 1.6);
    p.position.set(pos.x, pos.y, pos.z);
    scene.add(p);
    points.push({ light: p, base: intensity });
    return p;
  }

  const state = {
    mode: 'normal',
    hemi,
    dir,
    ambient,
    spots,
    points,
    setMode(mode) {
      this.mode = mode;
    },
    update(dt) {
      const k = Math.min(1, dt * 3.2);
      const focus = this.mode === 'focus';
      hemi.intensity += ((focus ? 0.22 : 0.78) - hemi.intensity) * k;
      dir.intensity += ((focus ? 0.2 : 1.15) - dir.intensity) * k;
      ambient.intensity += ((focus ? 0.14 : 0.3) - ambient.intensity) * k;
      for (const s of spots) {
        const target = focus ? s.focus : s.base;
        s.light.intensity += (target - s.light.intensity) * k;
      }
      for (const p of points) {
        const target = focus ? p.base * 0.3 : p.base;
        p.light.intensity += (target - p.light.intensity) * k;
      }
      M.MAT.emissiveWarm.emissiveIntensity +=
        ((focus ? 2.6 : 1.6) - M.MAT.emissiveWarm.emissiveIntensity) * k;
    },
  };
  return { state, addSpot, addPoint };
}

/* ---------------------------------- 世界 ---------------------------------- */

export function createWorld(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x08090b);
  scene.fog = new THREE.Fog(0x08090b, 34, 78);
  scene.environment = createEnvironment(renderer);

  const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 120);
  camera.position.set(0, 1.6, 0);

  const player = new THREE.Group();
  player.add(camera);
  player.position.set(0, 0, 8);
  scene.add(player);

  FLOOR_MAT.map = makeFloorTexture();

  // 大厅 A 地面
  const floorA = new THREE.Mesh(new THREE.BoxGeometry(25.4, 0.2, 25.4), FLOOR_MAT);
  floorA.position.set(0, -0.1, 0);
  scene.add(floorA);

  // 走廊地面
  const floorC = new THREE.Mesh(new THREE.BoxGeometry(13, 0.2, 6), FLOOR_MAT);
  floorC.position.set(19, -0.1, 0);
  scene.add(floorC);

  // 大厅 B 地面
  const floorB = new THREE.Mesh(new THREE.BoxGeometry(24, 0.2, 22), FLOOR_MAT);
  floorB.position.set(37.5, -0.1, 0);
  scene.add(floorB);

  // 大厅 A 墙体
  addWall(scene, -12.7, -12.7, 12.7, -12.7);
  addWall(scene, -12.7, 12.7, 12.7, 12.7);
  addWall(scene, -12.7, -12.7, -12.7, 12.7);
  addWall(scene, 12.7, -12.7, 12.7, -3);
  addWall(scene, 12.7, 3, 12.7, 12.7);
  addWall(scene, 12.7, -3, 12.7, 3, { h: 3, y0: 4.5, trim: false });

  // 走廊
  addWall(scene, 12.7, -3.1, 25.5, -3.1, { h: 4.5, trim: false });
  addWall(scene, 12.7, 3.1, 25.5, 3.1, { h: 4.5, trim: false });
  addWall(scene, 25.5, -3, 25.5, 3, { h: 3, y0: 4.5, trim: false });

  // 大厅 B 墙体
  addWall(scene, 25.5, -11, 25.5, -3);
  addWall(scene, 25.5, 3, 25.5, 11);
  addWall(scene, 25.5, -11, 49.5, -11);
  addWall(scene, 25.5, 11, 49.5, 11);
  addWall(scene, 49.5, -11, 49.5, 11);

  // 顶棚
  addCeiling(scene, 0, 0, 25.4, 25.4, 7.62);
  addCeiling(scene, 19, 0, 13, 6, 4.56);
  addCeiling(scene, 37.5, 0, 24, 22, 7.62);

  // 顶灯
  addLightStrip(scene, 0, -7, 14, 0.5, 7.44);
  addLightStrip(scene, 0, 0, 14, 0.5, 7.44);
  addLightStrip(scene, 0, 7, 14, 0.5, 7.44);
  addLightStrip(scene, 19, 0, 3, 0.4, 4.4);
  addLightStrip(scene, 37.5, -5, 12, 0.5, 7.44);
  addLightStrip(scene, 37.5, 5, 12, 0.5, 7.44);

  // 柱子
  for (const x of [-7.5, 7.5]) {
    for (const z of [-7.5, 7.5]) addColumn(scene, x, z);
  }
  for (const x of [31, 45]) {
    for (const z of [-7, 7]) addColumn(scene, x, z, 7.5);
  }

  // 中央参观区域圆环
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(3.0, 3.18, 64),
    new THREE.MeshBasicMaterial({ color: 0x8d7648, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.012, -7);
  scene.add(ring);

  const ringInner = new THREE.Mesh(
    new THREE.RingGeometry(2.82, 2.9, 64),
    new THREE.MeshBasicMaterial({ color: 0x5f5133, transparent: true, opacity: 0.6, side: THREE.DoubleSide })
  );
  ringInner.rotation.x = -Math.PI / 2;
  ringInner.position.set(0, 0.012, -7);
  scene.add(ringInner);

  // 走廊地毯
  const carpet = new THREE.Mesh(
    new THREE.PlaneGeometry(12.4, 2.2),
    new THREE.MeshStandardMaterial({ color: 0x612622, roughness: 0.95 })
  );
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(19, 0.013, 0);
  scene.add(carpet);

  /* ------------------------------- 灯光实例化 ------------------------------ */
  const L = createLights(scene);

  // 大厅主照明
  L.addPoint({ x: -4.5, y: 6.2, z: 0 }, 16);
  L.addPoint({ x: 4.5, y: 6.2, z: 0 }, 16);
  L.addPoint({ x: 0, y: 6.2, z: -7 }, 10);
  L.addPoint({ x: 19, y: 3.6, z: 0 }, 8, 0xbfd8ff);
  L.addPoint({ x: 32, y: 6.2, z: 0 }, 14);
  L.addPoint({ x: 43, y: 6.2, z: 0 }, 14);

  const spotlightTargets = [];
  function spotAt(x, y, z) {
    const s = L.addSpot({ x, y, z: z + 0.4 }, { x, y: 7.0, z }, {
      base: 55,
      focus: 240,
      angle: 0.48,
    });
    spotlightTargets.push(s);
    return s;
  }

  /* --------------------------------- 展品 --------------------------------- */
  const props = {};

  const gltfLoader = new GLTFLoader();
  // 按包围盒把外部模型缩放到指定高度，并居中贴地挂到 parent 上
  const fitModel = (gltf, targetHeight, parent) => {
    const obj = gltf.scene;
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const s = targetHeight / size.y;
    obj.scale.setScalar(s);
    obj.position.set(
      -(box.min.x + size.x / 2) * s,
      -box.min.y * s,
      -(box.min.z + size.z / 2) * s
    );
    parent.add(obj);
  };

  // 1. 讲解员
  const guide = M.createGuide();
  guide.root.position.set(0, 0, -7);
  scene.add(guide.root);
  props.guide = guide;
  const guideSpot = L.addSpot({ x: 0, y: 1.4, z: -7 }, { x: 0, y: 6.6, z: -6.4 }, {
    base: 45,
    focus: 200,
    angle: 0.42,
  });

  // 2. 青铜礼器（外部 glTF 模型：兽钮青铜方鼎）
  const dingPed = M.createPedestal({ size: 1.2, height: 1.0, title: '青铜礼器' });
  dingPed.position.set(-5.5, 0, -4.5);
  scene.add(dingPed);
  const ding = new THREE.Group();
  ding.position.set(-5.5, 1.0, -4.5);
  scene.add(ding);
  props.ding = ding;

  gltfLoader.load(
    './assets/models/ding/a7f910554b4b466fa582c09c2ce46870.gltf',
    (gltf) => fitModel(gltf, 0.86, ding),
    undefined,
    (e) => console.warn('青铜方鼎模型加载失败', e)
  );
  spotAt(-5.5, 1.4, -4.5);

  // 3. 防护展柜（凝视查询）
  const displayCase = M.createDisplayCase();
  displayCase.position.set(5.5, 0, -5);
  scene.add(displayCase);
  props.displayCase = displayCase;

  // 展柜内的青花缠枝莲纹盘（程序化生成）
  const plate = M.createPorcelainPlate({ radius: 0.36 });
  plate.position.set(0, 0.47, 0);
  displayCase.add(plate);
  props.plate = plate;
  spotAt(5.5, 1.4, -5);

  // 4. 古镜
  const mirrorPed = M.createPedestal({ size: 1.0, height: 1.0, title: '青铜古镜' });
  mirrorPed.position.set(-6, 0, 3);
  scene.add(mirrorPed);
  const mirrorStand = M.createMirrorStand();
  mirrorStand.position.set(-6, 1.0, 3);
  scene.add(mirrorStand);
  const mirror = M.createMirrorDisc();
  mirror.position.set(-6, 1.56, 3.02);
  mirror.rotation.set(-0.32, 0.35, 0);
  scene.add(mirror);
  props.mirror = mirror;

  // 5. 罗盘
  const compassPed = M.createPedestal({ size: 1.0, height: 1.0, title: '仿古罗盘' });
  compassPed.position.set(6, 0, 3);
  scene.add(compassPed);
  const compass = M.createCompass();
  compass.position.set(6, 1.01, 3);
  compass.rotation.set(-0.14, 0.5, 0);
  scene.add(compass);
  props.compass = compass;

  // 6. 古籍
  const bookStand = M.createReadingStand();
  bookStand.position.set(-9.4, 0, -9.2);
  bookStand.rotation.y = 0.6;
  scene.add(bookStand);
  const book = M.createBook();
  book.position.set(-9.4, 1.07, -9.2);
  book.rotation.set(-0.16, 0.6, 0);
  scene.add(book);
  props.book = book;
  props.bookPages = book.userData.pages;

  // 7. 青铜人像（外部 glTF 模型：三星堆青铜持环人像，静态展品）
  const figurinePed = M.createPedestal({ size: 0.9, height: 0.95, title: '青铜人像' });
  figurinePed.position.set(9.2, 0, -8.6);
  scene.add(figurinePed);
  const figurine = new THREE.Group();
  figurine.position.set(9.2, 0.96, -8.6);
  figurine.rotation.y = -0.78;
  scene.add(figurine);
  props.figurine = figurine;

  gltfLoader.load(
    './assets/models/sanxingdui/4830e62499134e0ab62d49ffc9c96cf7.gltf',
    (gltf) => fitModel(gltf, 0.92, figurine),
    undefined,
    (e) => console.warn('青铜人像模型加载失败', e)
  );

  // 7b. 编钟架（外部 glTF 模型：双层木架编钟）
  const bellRack = new THREE.Group();
  bellRack.position.set(10.1, 0, -5.9);
  bellRack.rotation.y = Math.PI / 2;
  scene.add(bellRack);
  props.bellRack = bellRack;
  props.bells = [];

  // 由于编钟为整体模型，用五段不可见拾取区对应五个音位，敲击时给出对应音高与金光
  for (let i = 0; i < 5; i++) {
    const slot = new THREE.Group();
    slot.position.set(-1.1 + i * 0.55, 1.3, 0.52);
    const hit = new THREE.Mesh(
      new THREE.PlaneGeometry(0.54, 2.0),
      new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
    );
    slot.add(hit);
    const flash = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeGlowTexture(),
        color: 0xffcc86,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
    );
    flash.scale.setScalar(0.4);
    slot.add(flash);
    slot.userData.flash = flash;
    bellRack.add(slot);
    props.bells.push(slot);
  }

  const bellSign = makeSignMesh('编钟', '敲击聆听 · 五音齐备', { width: 1.5, height: 0.5 });
  bellSign.position.set(12.42, 2.85, -5.9);
  bellSign.rotation.y = -Math.PI / 2;
  scene.add(bellSign);

  gltfLoader.load(
    './assets/models/bianzhong/1769177ae3ab472891724dbd6ed85687.gltf',
    (gltf) => fitModel(gltf, 2.24, bellRack),
    undefined,
    (e) => console.warn('编钟模型加载失败', e)
  );

  // 8. 灯光控制面板
  const panel = M.createControlPanel();
  panel.position.set(-12.42, 1.55, 0);
  panel.rotation.y = Math.PI / 2;
  scene.add(panel);
  props.panel = panel;
  props.panelButtons = panel.userData.buttons;

  // 9. 传送点 A
  const padA = M.createTeleportPad('一号厅');
  padA.position.set(9.6, 0, 9.2);
  scene.add(padA);
  props.padA = padA;

  // 10. 大厅 B：出口控制台、传送点 B、装饰
  const exitConsole = M.createExitConsole();
  exitConsole.position.set(38, 0, -8.8);
  scene.add(exitConsole);
  props.exitConsole = exitConsole;

  const padB = M.createTeleportPad('二号厅');
  padB.position.set(30.5, 0, 8.4);
  scene.add(padB);
  props.padB = padB;

  const jadePed = M.createPedestal({ size: 0.95, height: 1.0, title: '玉璧' });
  jadePed.position.set(33.5, 0, -4.5);
  scene.add(jadePed);
  const jade = M.createJadeBi();
  jade.position.set(33.5, 1.0, -4.5);
  scene.add(jade);
  props.jade = jade;

  const vasePed = M.createPedestal({ size: 0.95, height: 1.0, title: '龙形彩釉壶' });
  vasePed.position.set(42.5, 0, -4.5);
  scene.add(vasePed);
  const vase = new THREE.Group();
  vase.position.set(42.5, 1.0, -4.5);
  vase.rotation.y = Math.PI;
  scene.add(vase);
  props.vase = vase;

  gltfLoader.load(
    './assets/models/longhu/237fce5dc3594375a8c6b20bb70cc4a4.gltf',
    (gltf) => fitModel(gltf, 0.62, vase),
    undefined,
    (e) => console.warn('彩釉壶模型加载失败', e)
  );

  const scroll = M.createScrollStand();
  scroll.position.set(42.5, 0, 4.5);
  scroll.rotation.y = Math.PI;
  scene.add(scroll);
  props.scroll = scroll;
  props.scrollPainting = scroll.userData.painting;
  props.scrollRod = scroll.userData.bottomRod;

  // 香炉与供桌
  const censorTable = M.createPedestal({ size: 0.9, height: 0.86, title: '香炉' });
  censorTable.position.set(28.6, 0, 3.4);
  scene.add(censorTable);
  const censer = M.createCenser();
  censer.root.position.set(28.6, 0.86, 3.4);
  scene.add(censer.root);
  props.censer = censer.root;
  props.censerSmoke = censer.smoke;

  // 钤印案
  const sealDesk = M.createSealDesk();
  sealDesk.root.position.set(46.2, 0, 2.6);
  scene.add(sealDesk.root);
  sealDesk.seal.position.set(46.2 + sealDesk.seat.x, sealDesk.seat.y, 2.6 + sealDesk.seat.z);
  scene.add(sealDesk.seal);
  props.seal = sealDesk.seal;
  props.sealStamp = sealDesk.stamp;
  props.sealSpot = new THREE.Vector3(46.2 + 0.02, 0.915, 2.6 - 0.06);

  const bench = M.createBench();
  bench.position.set(38, 0, 5.6);
  scene.add(bench);

  // 画轴 / 钤印案的落地说明小牌
  for (const [text, sub, x, z, ry] of [
    ['画轴', '点击展卷 · 移步换景', 43.85, 4.5, Math.PI],
    ['钤印', '抓取玉印 · 落于纸上', 45.15, 3.5, Math.PI * 0.72],
  ]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, 0.86, 10), M.MAT.woodDark);
    post.position.set(x, 0.43, z);
    scene.add(post);
    const plate = makeSignMesh(text, sub, { width: 1.0, height: 0.34 });
    plate.position.set(x, 0.95, z);
    plate.rotation.y = ry;
    scene.add(plate);
  }

  // 出口指示牌
  const exitSign = makeSignMesh('出口', 'EXIT', { width: 1.8, height: 0.62 });
  exitSign.position.set(38, 3.1, -10.72);
  scene.add(exitSign);

  /* --------------------------------- 标牌 --------------------------------- */
  const titleSign = makeSignMesh('中华历史虚拟博物馆', 'CHINESE HISTORY VIRTUAL MUSEUM', {
    width: 7.6,
    height: 1.9,
  });
  titleSign.position.set(0, 5.1, -12.42);
  scene.add(titleSign);

  const hintSign = makeSignMesh('操作提示', '扳机抓取 · 射线点击 · 走入圆环聆听讲解', {
    width: 4.2,
    height: 0.85,
  });
  hintSign.position.set(7.4, 2.5, 12.42);
  hintSign.rotation.y = Math.PI;
  scene.add(hintSign);

  const hallBSign = makeSignMesh('玉器 · 书画馆', 'JADE & PAINTING', { width: 5.4, height: 1.35 });
  hallBSign.position.set(37.5, 5.0, -10.74);
  scene.add(hallBSign);

  const corridorSign = makeSignMesh('通往 玉器书画馆', 'TO GALLERY II', { width: 3.4, height: 0.75 });
  corridorSign.position.set(12.9, 3.4, 2.6);
  corridorSign.rotation.y = -Math.PI / 2;
  scene.add(corridorSign);

  // 走廊两侧的先贤文化展板（图源：先贤人物展板）
  const posterGroups = [
    ['./assets/posters/poster-1.jpg', './assets/posters/poster-2.jpg', './assets/posters/poster-3.jpg'],
    ['./assets/posters/poster-4.jpg', './assets/posters/poster-5.jpg', './assets/posters/poster-6.jpg'],
  ];
  posterGroups.forEach((posters, i) => {
    const board = M.createPosterBoard({ posters, title: '先贤遗风' });
    board.position.set(19, 1.95, i === 0 ? -2.85 : 2.85);
    board.rotation.y = i === 0 ? 0 : Math.PI;
    scene.add(board);
  });

  // 红绸幡
  const banner1 = M.createBanner('礼乐');
  banner1.position.set(-9.4, 4.3, -12.38);
  scene.add(banner1);
  const banner2 = M.createBanner('青铜');
  banner2.position.set(9.4, 4.3, -12.38);
  scene.add(banner2);

  // 三扇屏风（主厅尽头）
  const screen = new THREE.Group();
  const screenKinds = ['bronze', 'landscape', 'bronze'];
  for (let i = 0; i < 3; i++) {
    const panel = M.createPainting(screenKinds[i], { width: 1.55, height: 2.15 });
    panel.position.set((i - 1) * 1.56, 1.1, Math.abs(i - 1) * 0.12);
    panel.rotation.y = (i - 1) * -0.2;
    screen.add(panel);
  }
  const screenBase = new THREE.Mesh(new THREE.BoxGeometry(4.95, 0.18, 0.42), M.MAT.woodDark);
  screenBase.position.y = 0.09;
  screen.add(screenBase);
  screen.position.set(0, 0, -11.68);
  scene.add(screen);

  // 展厅 B 展柜说明
  const bHint = makeSignMesh('玉器书画', '漫步观展 · 点击传送点往返两馆', {
    width: 4.0,
    height: 0.8,
  });
  bHint.position.set(30.2, 2.6, 10.74);
  bHint.rotation.y = Math.PI;
  scene.add(bHint);

  /* -------------------------------- 环境细节 ------------------------------- */
  const decor = new THREE.Group();
  scene.add(decor);

  // 顶棚木梁
  for (const z of [-10.5, -4.5, 4.5, 10.5]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(25.4, 0.22, 0.28), M.MAT.woodDark);
    beam.position.set(0, 7.34, z);
    decor.add(beam);
  }
  for (const z of [-8, -2, 2, 8]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(24, 0.22, 0.28), M.MAT.woodDark);
    beam.position.set(37.5, 7.34, z);
    decor.add(beam);
  }
  for (const x of [15.5, 19, 22.5]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 6), M.MAT.woodDark);
    beam.position.set(x, 4.44, 0);
    decor.add(beam);
  }

  // 藻井
  const caissonA = M.createCaisson({ radius: 1.9 });
  caissonA.position.set(0, 7.16, 0);
  decor.add(caissonA);
  const caissonB = M.createCaisson({ radius: 2.1 });
  caissonB.position.set(37.5, 7.16, 0);
  decor.add(caissonB);

  // 地面纹样
  const medallionA = M.createFloorMedallion({ radius: 2.5 });
  medallionA.position.set(0, 0.017, 0);
  decor.add(medallionA);
  const medallionB = M.createFloorMedallion({ radius: 2.8 });
  medallionB.position.set(37.5, 0.017, 0);
  decor.add(medallionB);

  // 墙面挂画
  const paintings = [
    [-12.44, 2.95, -6.4, Math.PI / 2, 'landscape', 1.7, 1.15],
    [-12.44, 2.95, 5.6, Math.PI / 2, 'calligraphy', 1.05, 1.55],
    [12.44, 2.95, -8.4, -Math.PI / 2, 'bronze', 1.5, 1.0],
    [12.44, 2.95, 7.2, -Math.PI / 2, 'landscape', 1.7, 1.15],
    [-5.6, 2.95, -12.44, 0, 'calligraphy', 1.05, 1.55],
    [25.72, 2.95, -6.4, Math.PI / 2, 'bronze', 1.5, 1.0],
    [25.72, 2.95, 6.4, Math.PI / 2, 'landscape', 1.7, 1.15],
    [49.28, 2.95, -6.4, -Math.PI / 2, 'calligraphy', 1.05, 1.55],
    [49.28, 2.95, 6.4, -Math.PI / 2, 'bronze', 1.5, 1.0],
  ];
  for (const [x, y, z, ry, kind, w, h] of paintings) {
    const painting = M.createPainting(kind, { width: w, height: h });
    painting.position.set(x, y, z);
    painting.rotation.y = ry;
    decor.add(painting);
  }

  // 壁灯
  const sconceSpots = [
    [-12.44, 2.35, -2.2, Math.PI / 2],
    [-12.44, 2.35, 1.9, Math.PI / 2],
    [12.44, 2.35, -5.6, -Math.PI / 2],
    [12.44, 2.35, 5.4, -Math.PI / 2],
    [25.72, 2.35, -8.8, Math.PI / 2],
    [25.72, 2.35, 8.8, Math.PI / 2],
    [49.28, 2.35, -2.2, -Math.PI / 2],
    [49.28, 2.35, 2.2, -Math.PI / 2],
  ];
  for (const [x, y, z, ry] of sconceSpots) {
    const sconce = M.createSconce();
    sconce.position.set(x, y, z);
    sconce.rotation.y = ry;
    decor.add(sconce);
  }

  // 角落陶罐
  const jarSpots = [
    [26.6, -9.7, 1.7],
    [48.2, -9.7, 1.5],
    [48.2, 9.7, 1.7],
    [-11.6, 11.4, 1.3],
    [11.6, 11.5, 1.55],
    [-11.5, -11.3, 1.4],
  ];
  for (const [x, z, s] of jarSpots) {
    const jar = M.createJar({ scale: s });
    jar.position.set(x, 0, z);
    decor.add(jar);
  }

  /* -------------------------------- 可通行性 ------------------------------- */
  const areas = [
    { x1: -11.9, x2: 11.9, z1: -11.9, z2: 11.9 },
    { x1: 11.9, x2: 26.0, z1: -2.55, z2: 2.55 },
    { x1: 26.0, x2: 48.6, z1: -10.4, z2: 10.4 },
  ];

  const obstacles = [
    { x: -5.5, z: -4.5, r: 0.95 },
    { x: 5.5, z: -5, r: 1.35 },
    { x: -6, z: 3, r: 0.95 },
    { x: 6, z: 3, r: 0.95 },
    { x: -9.4, z: -9.2, r: 1.05 },
    { x: 9.2, z: -8.6, r: 0.85 },
    { x: 10.1, z: -5.9, r: 1.35 },
    { x: 0, z: -7, r: 0.6 },
    { x: 38, z: -8.8, r: 1.45 },
    { x: 33.5, z: -4.5, r: 0.85 },
    { x: 42.5, z: -4.5, r: 0.85 },
    { x: 42.5, z: 4.5, r: 0.7 },
    { x: 28.6, z: 3.4, r: 0.85 },
    { x: 46.2, z: 2.6, r: 1.05 },
    { x: 38, z: 5.6, r: 1.2 },
    { x: 9.6, z: 9.2, r: 0.75 },
    { x: 30.5, z: 8.4, r: 0.75 },
    { x: 26.6, z: -9.7, r: 0.5 },
    { x: 48.2, z: -9.7, r: 0.5 },
    { x: 48.2, z: 9.7, r: 0.5 },
    { x: -11.6, z: 11.4, r: 0.45 },
    { x: 11.6, z: 11.5, r: 0.45 },
    { x: -11.5, z: -11.3, r: 0.45 },
    { x: 0, z: -11.9, r: 2.3 },
  ];
  for (const x of [-7.5, 7.5]) for (const z of [-7.5, 7.5]) obstacles.push({ x, z, r: 0.75 });
  for (const x of [31, 45]) for (const z of [-7, 7]) obstacles.push({ x, z, r: 0.75 });

  function canStand(x, z) {
    let inside = false;
    for (const a of areas) {
      if (x > a.x1 && x < a.x2 && z > a.z1 && z < a.z2) {
        inside = true;
        break;
      }
    }
    if (!inside) return false;
    for (const o of obstacles) {
      const dx = x - o.x;
      const dz = z - o.z;
      if (dx * dx + dz * dz < o.r * o.r) return false;
    }
    return true;
  }

  const time = { t: 0 };
  function update(dt) {
    time.t += dt;
    L.state.update(dt);

    // 传送点动效
    for (const pad of [padA, padB]) {
      pad.userData.ring.material.emissiveIntensity = 1.6 + Math.sin(time.t * 2.2) * 0.7;
      pad.userData.floatRing.rotation.z += dt * 0.7;
      pad.userData.floatRing.position.y = 1.35 + Math.sin(time.t * 1.6) * 0.08;
      pad.userData.beam.material.opacity = 0.07 + Math.sin(time.t * 1.8) * 0.03;
    }
  }

  return {
    scene,
    camera,
    player,
    lights: L.state,
    spotlightTargets,
    props,
    guideSpot,
    canStand,
    update,
    time,
  };
}
