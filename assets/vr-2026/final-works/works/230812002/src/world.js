/**
 * world.js —— 场景搭建：樱色展厅、灯光、23 幅画稿、序厅画架、前言、水晶装置
 * 所有交互对象统一注册到 this.pickables（带 userData.pick）
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  MAT, initMaterials, makeWoodTexture, makePlasterTexture, Assets,
  createBenchAsset, createPlantAsset, createPedestalAsset, createContactShadow,
  createTextPanel, createSpotGeometry, createSpotLensGeometry, HALO_TEX,
} from './assets.js';
import {
  createLabelCanvas, createPrefaceCanvas, createTitleWallCanvas,
  createEaselPlateCanvas, createPetalCanvas, createSnowflakeTexture, SANS,
} from './artworks.js';
import {
  ROOM, ARTWORKS, WALLS, EASELS, SCULPTURE, PREFACE, GALLERY, BENCHES, PLANTS, SPAWN,
  SNOW, SCREEN, CHANDELIER, CHARACTERS,
} from './config.js';

const EYE_LINE = 1.66;   // 画心高度
const AREA = 1.55;       // 每幅画的"视觉面积"，用来统一横竖构图的分量

/* ---------------- 图片加载 ---------------- */
function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片加载失败: ' + url));
    img.src = encodeURI(url);
  });
}

function imageToTexture(img, maxW, aniso) {
  const ratio = img.width / img.height;
  const w = Math.min(maxW, img.width);
  const h = Math.max(1, Math.round(w / ratio));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  // 极淡的暖调底，避免纯白画面在粉墙前发灰
  ctx.fillStyle = '#fffaf8';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  return tex;
}

/**
 * 两点之间的方木。画架的腿、横撑、吊杆全部由它生成，
 * 保证每一根构件都真正"接"在两个端点上，而不是各自摆角度。
 */
function beamGeo(from, to, thickness, thicknessZ) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  if (len < 1e-5) return null;
  const geo = new THREE.BoxGeometry(thickness, len, thicknessZ || thickness);
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0), dir.clone().normalize()
  );
  const m = new THREE.Matrix4().makeRotationFromQuaternion(q);
  m.setPosition(from.clone().add(to).multiplyScalar(0.5));
  geo.applyMatrix4(m);
  return geo;
}

function artSize(img) {
  const ratio = img ? img.width / img.height : 1.4;
  let w = Math.sqrt(AREA * ratio);
  let h = w / ratio;
  if (h > 1.86) { h = 1.86; w = h * ratio; }
  if (h < 0.94) { h = 0.94; w = h * ratio; }
  if (w > 2.35) { w = 2.35; h = w / ratio; }
  if (w < 0.74) { w = 0.74; h = w / ratio; }
  return { w, h };
}

export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.artworks = [];
    this.pickables = [];
    this.colliders = [];
    this.teleportNodes = [];
    this.spotLights = [];
    this.baseIntensities = [];
    this.lightCones = [];
    this.contactShadows = [];
    this.beams = [];
    this.dimmable = [];
    this.extraLights = [];
    this.focusLight = null;
    this.dimTarget = 0;
    this.dim = 0;
    this.time = 0;
    this.quality = 'high';
    this.easelItems = [];
  }

  async build(quality = 'high') {
    this.quality = quality;
    const aniso = quality === 'low' ? 1 : quality === 'medium' ? 4 : 8;
    const woodTex = makeWoodTexture(aniso);
    const plasterTex = makePlasterTexture(aniso);
    initMaterials({ woodTex, plasterTex, aniso });

    this._env();
    this._room(plasterTex);
    await this._artworks(aniso);   // 先有展品，灯才有照射目标
    this._easels(aniso);           // 画架重排画心坐标，必须在灯之前
    this._lights();
    await this._snowDecor();       // 墙面雪花
    this._chandelier();            // 吊灯
    this._dust();
    this._petals();
    this._preface();
    await this._sculpture();
    this._screen();                // 环幕影院
    this._props();
    this._teleportNodes();
    // 三尊立像体积很大，放到最后异步加载，不挡住"就绪"
    // ?lite 只搭底座不载模型，方便快速截图/低配机器
    this.charactersReady = this._characters({
      models: !new URLSearchParams(location.search).has('lite'),
    });
    return this;
  }

  /* ---------- 环境反射 ---------- */
  _env() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const env = pmrem.fromScene(new RoomEnvironment(), 0.05);
    this.scene.environment = env.texture;
    pmrem.dispose();
  }

  /* ---------- 建筑体 ---------- */
  _room(plasterTex) {
    const { width: W, depth: D, height: H } = ROOM;

    this.dimmable.push({ m: MAT.floor, base: MAT.floor.envMapIntensity });
    this.dimmable.push({ m: MAT.ceiling, base: MAT.ceiling.envMapIntensity });
    this.dimmable.push({ m: MAT.benchWood, base: MAT.benchWood.envMapIntensity });
    this.dimmable.push({ m: MAT.leaf, base: MAT.leaf.envMapIntensity });
    this.dimmable.push({ m: MAT.baseboard, base: MAT.baseboard.envMapIntensity });

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), MAT.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.name = 'floor';
    floor.userData.isFloor = true;
    this.scene.add(floor);
    this.floor = floor;

    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), MAT.ceiling);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = H;
    this.scene.add(ceil);

    // 四面墙。南墙留出 6.4m 宽的入口（x -3.2 .. 3.2），用两段墙体拼接
    const wallDefs = [
      { pos: [0, H / 2, -D / 2], rotY: 0, w: W },
      { pos: [0, H / 2, D / 2], rotY: Math.PI, w: W },
      { pos: [-W / 2, H / 2, 0], rotY: Math.PI / 2, w: D },
      { pos: [W / 2, H / 2, 0], rotY: -Math.PI / 2, w: D },
    ];
    wallDefs.forEach(def => {
      const mat = MAT.wall.clone();
      mat.map = plasterTex.clone();
      mat.map.repeat.set(def.w / 3.2, H / 2.6);
      mat.map.needsUpdate = true;
      mat.needsUpdate = true;
      this.dimmable.push({ m: mat, base: mat.envMapIntensity });
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(def.w, H), mat);
      wall.position.set(...def.pos);
      wall.rotation.y = def.rotY;
      wall.receiveShadow = true;
      this.scene.add(wall);
    });

    // 入口两侧的樱粉金立柱（不设横梁，避免切到标题墙）
    const doorParts = [];
    [[-3.35], [3.35]].forEach(([x]) => {
      const g = new THREE.BoxGeometry(0.075, 3.6, 0.14);
      g.translate(x, 1.8, D / 2 - 0.06);
      doorParts.push(g);
    });
    this.scene.add(new THREE.Mesh(mergeGeometries(doorParts), MAT.brass));

    // 踢脚线
    const bbGeos = [];
    const t = 0.018, bh = 0.12;
    const segs = [
      { s: [W, bh, t], p: [0, bh / 2, -D / 2 + t / 2] },
      { s: [W, bh, t], p: [0, bh / 2, D / 2 - t / 2] },
      { s: [t, bh, D], p: [-W / 2 + t / 2, bh / 2, 0] },
      { s: [t, bh, D], p: [W / 2 - t / 2, bh / 2, 0] },
    ];
    segs.forEach(s => {
      const g = new THREE.BoxGeometry(...s.s);
      g.translate(...s.p);
      bbGeos.push(g);
    });
    this.scene.add(new THREE.Mesh(mergeGeometries(bbGeos), MAT.baseboard));

    // 顶部灯带
    if (this.quality !== 'low') {
      const coveMat = new THREE.MeshBasicMaterial({ color: 0xffe4ea, transparent: true, opacity: 0.9, toneMapped: false });
      const coveGeos = [];
      [[0, -D / 2 + 0.11, W - 0.3], [0, D / 2 - 0.11, W - 0.3]].forEach(([x, z, len]) => {
        const g = new THREE.BoxGeometry(len, 0.035, 0.03);
        g.translate(x, H - 0.16, z);
        coveGeos.push(g);
      });
      [[-W / 2 + 0.11, 0, D - 0.3], [W / 2 - 0.11, 0, D - 0.3]].forEach(([x, z, len]) => {
        const g = new THREE.BoxGeometry(0.03, 0.035, len);
        g.translate(x, H - 0.16, z);
        coveGeos.push(g);
      });
      this.scene.add(new THREE.Mesh(mergeGeometries(coveGeos), coveMat));
    }

    // 天花光井
    const wellGeo = new THREE.PlaneGeometry(6.0, 2.8);
    const wellTex = makeGradientPanel();
    const wellMat = new THREE.MeshBasicMaterial({ map: wellTex, transparent: true, opacity: 0.66, toneMapped: false });
    const well = new THREE.Mesh(wellGeo, wellMat);
    well.rotation.x = Math.PI / 2;
    well.position.set(0, H - 0.02, -1.2);
    this.scene.add(well);

    const ringGeo = [];
    const rw = 6.12, rd = 2.92;
    const ringParts = [
      [rw, 0.045, 0.045, 0, 0, -rd / 2],
      [rw, 0.045, 0.045, 0, 0, rd / 2],
      [0.045, 0.045, rd, -rw / 2, 0, 0],
      [0.045, 0.045, rd, rw / 2, 0, 0],
    ];
    ringParts.forEach(([sx, sy, sz, x, y, z]) => {
      const g = new THREE.BoxGeometry(sx, sy, sz);
      g.translate(x, H - 0.05 + y, z - 1.2);
      ringGeo.push(g);
    });
    this.scene.add(new THREE.Mesh(mergeGeometries(ringGeo), MAT.frameEdge));
  }

  /* ---------- 画作 ---------- */
  async _artworks(aniso) {
    const byId = new Map(ARTWORKS.map(a => [a.id, a]));

    // 1) 并发加载全部画稿
    const images = new Map();
    await Promise.all(ARTWORKS.map(async cfg => {
      try {
        images.set(cfg.id, await loadImage(cfg.file));
      } catch (e) {
        console.warn('[world] 画稿加载失败，使用占位图', cfg.id, e.message);
        images.set(cfg.id, null);
      }
    }));
    this.images = images;

    // 2) 尺寸
    const records = ARTWORKS.map((cfg, index) => {
      const img = images.get(cfg.id);
      const { w, h } = artSize(img);
      return { ...cfg, index, width: w, height: h, img };
    });
    const recById = new Map(records.map(r => [r.id, r]));

    // 3) 墙面布局
    const walls = {
      north: { origin: [-ROOM.width / 2, -ROOM.depth / 2 + 0.05], dir: [1, 0], len: ROOM.width, normal: [0, 1], rotY: 0 },
      west:  { origin: [-ROOM.width / 2 + 0.05, ROOM.depth / 2], dir: [0, -1], len: ROOM.depth, normal: [1, 0], rotY: Math.PI / 2 },
      east:  { origin: [ROOM.width / 2 - 0.05, -ROOM.depth / 2], dir: [0, 1], len: ROOM.depth, normal: [-1, 0], rotY: -Math.PI / 2 },
    };
    WALLS.forEach(wallCfg => {
      const list = wallCfg.artworks.map(id => recById.get(id)).filter(Boolean);
      if (wallCfg.id === 'south') {
        // 南墙：手动给 x 槽位（视觉从左到右 = x 由大到小）
        const slots = wallCfg.slots || [];
        list.forEach((a, i) => {
          const x = slots[i];
          a.center = new THREE.Vector3(x, EYE_LINE, ROOM.depth / 2 - 0.05);
          a.rotY = Math.PI;
          a.normal = new THREE.Vector3(0, 0, -1);
          a.right = new THREE.Vector3(Math.cos(a.rotY), 0, -Math.sin(a.rotY));
        });
        return;
      }
      if (wallCfg.id === 'west' && wallCfg.slots) {
        // 西墙南段留给三尊立像，画作统一排到北段：slots 为世界 z 坐标
        list.forEach((a, i) => {
          a.center = new THREE.Vector3(-ROOM.width / 2 + 0.05, EYE_LINE, wallCfg.slots[i]);
          a.rotY = Math.PI / 2;
          a.normal = new THREE.Vector3(1, 0, 0);
          a.right = new THREE.Vector3(Math.cos(a.rotY), 0, -Math.sin(a.rotY));
        });
        return;
      }
      const def = walls[wallCfg.id];
      // 可用墙面区间：默认整面墙；带 range 的墙（如东墙给银幕留空段）按配置收敛
      const [tStart, tEnd] = wallCfg.range || [1.1, def.len - 1.1];
      this._layoutWall(def, list, tStart, tEnd);
    });

    // 3.5) 序厅画架：给这 5 幅一个"画心"坐标，尺寸按画架宽度收敛
    EASELS.forEach(cfg => {
      const a = recById.get(cfg.id);
      if (!a) return;
      const scale = Math.min(0.86 / a.width, 1.32 / a.height, 1);
      a.width *= scale;
      a.height *= scale;
      a.isEasel = true;
      a.center = new THREE.Vector3(cfg.pos[0], 1.42 - a.height / 2 - 0.02, cfg.pos[1]);
      a.rotY = cfg.rotY;
      a.normal = new THREE.Vector3(Math.sin(cfg.rotY), 0, Math.cos(cfg.rotY));
      a.right = new THREE.Vector3(Math.cos(cfg.rotY), 0, -Math.sin(cfg.rotY));
    });

    // 4) 建画
    const plateGeos = [];
    const edgeGeos = [];
    const labelTextures = [];

    records.forEach(a => {
      if (!a.center) return;
      const group = new THREE.Group();
      group.position.copy(a.center);
      group.rotation.order = 'YXZ';
      group.rotation.set(a.isEasel ? -0.12 : 0, a.rotY, 0);
      group.name = `artwork-${a.id}`;

      // 画
      const tex = a.img
        ? imageToTexture(a.img, this.quality === 'low' ? 1024 : 1440, aniso)
        : null;
      const artMat = new THREE.MeshStandardMaterial({
        map: tex, color: tex ? 0xffffff : 0xf6dfe4,
        emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.36,
        roughness: 0.86, metalness: 0, envMapIntensity: 0.14,
      });
      const artMesh = new THREE.Mesh(new THREE.PlaneGeometry(a.width, a.height), artMat);
      artMesh.position.z = 0.032;
      artMesh.name = `canvas-${a.id}`;
      group.add(artMesh);

      // 背板（收集后合批）；画架上的画由画架自己提供画板
      if (!a.isEasel) {
        const plate = new THREE.BoxGeometry(a.width + 0.075, a.height + 0.075, 0.026);
        plate.applyMatrix4(new THREE.Matrix4().makeRotationY(a.rotY).setPosition(a.center.x, a.center.y, a.center.z));
        plateGeos.push(plate);

        // 玫瑰金细边（4 条细条合批）
        const bw = a.width + 0.09, bh = a.height + 0.09, bt = 0.010;
        const bars = [
          new THREE.BoxGeometry(bw, bt, 0.012).translate(0, bh / 2, 0),
          new THREE.BoxGeometry(bw, bt, 0.012).translate(0, -bh / 2, 0),
          new THREE.BoxGeometry(bt, bh, 0.012).translate(-bw / 2, 0, 0),
          new THREE.BoxGeometry(bt, bh, 0.012).translate(bw / 2, 0, 0),
        ];
        bars.forEach(b => {
          b.translate(0, 0, 0.020);
          b.applyMatrix4(new THREE.Matrix4().makeRotationY(a.rotY).setPosition(a.center.x, a.center.y, a.center.z));
          edgeGeos.push(b);
        });
      }
      const bw = a.width + 0.09, bh = a.height + 0.09;

      // 高亮描边
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(a.width + 0.075, a.height + 0.075, 0.035)),
        new THREE.LineBasicMaterial({ color: 0xffa6c2, transparent: true, opacity: 0 })
      );
      edges.position.z = 0.006;
      edges.visible = false;
      group.add(edges);

      // 加性粉光边框
      const glowBars = [
        new THREE.BoxGeometry(bw, 0.015, 0.016).translate(0, bh / 2, 0),
        new THREE.BoxGeometry(bw, 0.015, 0.016).translate(0, -bh / 2, 0),
        new THREE.BoxGeometry(0.015, bh, 0.016).translate(-bw / 2, 0, 0),
        new THREE.BoxGeometry(0.015, bh, 0.016).translate(bw / 2, 0, 0),
      ];
      const border = new THREE.Mesh(
        mergeGeometries(glowBars),
        new THREE.MeshBasicMaterial({
          color: 0xffb0c8, transparent: true, opacity: 0, depthWrite: false,
          blending: THREE.AdditiveBlending, toneMapped: false,
        })
      );
      border.position.z = 0.026;
      border.visible = false;
      group.add(border);

      // 背后柔光
      const halo = new THREE.Mesh(
        new THREE.PlaneGeometry(a.width + 0.78, a.height + 0.78),
        new THREE.MeshBasicMaterial({
          map: HALO_TEX, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
          depthWrite: false, color: 0xffb6cd, toneMapped: false,
        })
      );
      halo.position.z = -0.02;
      halo.renderOrder = 1;
      halo.visible = false;
      group.add(halo);

      // 展签（画下方，单面片）；画架作品用脚边的小说明牌
      let label = null;
      let labelCanvas = null;
      if (!a.isEasel) {
        labelCanvas = createLabelCanvas(a);
        labelTextures.push(labelCanvas);
        const labelTex = new THREE.CanvasTexture(labelCanvas);
        labelTex.colorSpace = THREE.SRGBColorSpace;
        labelTex.anisotropy = 8;
        const lw = 0.32, lh = lw * 440 / 760;
        label = new THREE.Mesh(
          new THREE.PlaneGeometry(lw, lh),
          new THREE.MeshBasicMaterial({ map: labelTex, transparent: true, toneMapped: false })
        );
        label.position.set(0, -a.height / 2 - lh / 2 - 0.10, 0.026);
        group.add(label);
      }

      // 拾取代理
      const proxy = new THREE.Mesh(
        new THREE.PlaneGeometry(a.width + 0.36, a.height + 0.52),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      proxy.position.set(0, 0.0, 0.07);
      group.add(proxy);

      this.scene.add(group);

      const right = new THREE.Vector3(Math.cos(a.rotY), 0, -Math.sin(a.rotY));
      const record = {
        ...a,
        group, artMesh, edges, border, halo, label, labelCanvas, labelMesh: label,
        right,
        focusPos: a.center.clone().addScaledVector(a.normal, Math.max(1.35, a.width * 0.68 + 0.5)),
        visited: false,
        hover: 0,
        proximity: 0,
        favorite: false,
        dwell: 0,
        opens: 0,
        hl: 0,
      };
      artMesh.userData.pick = { type: 'artwork', artwork: record };
      proxy.userData.pick = { type: 'artwork', artwork: record };
      this.pickables.push(artMesh, proxy);
      this.artworks.push(record);
    });

    // 合批：所有背板 + 所有玫瑰金边
    if (plateGeos.length) this.scene.add(new THREE.Mesh(mergeGeometries(plateGeos), MAT.frameDark));
    if (edgeGeos.length) this.scene.add(new THREE.Mesh(mergeGeometries(edgeGeos), MAT.brass));

    this.artworks.sort((a, b) => a.index - b.index);

    // 目录缩略图
    this.thumbs = this.artworks.map(a => {
      const c = document.createElement('canvas');
      c.width = 200;
      c.height = Math.round(200 * a.height / a.width);
      const ctx = c.getContext('2d');
      if (a.img) ctx.drawImage(a.img, 0, 0, c.width, c.height);
      else { ctx.fillStyle = '#f6dfe4'; ctx.fillRect(0, 0, c.width, c.height); }
      return c.toDataURL('image/jpeg', 0.75);
    });
  }

  _layoutWall(def, list, tStart, tEnd) {
    if (!list.length) return;
    const avail = tEnd - tStart;
    const totalW = list.reduce((s, a) => s + a.width, 0);
    let gap = 1.0;
    if (totalW + gap * (list.length - 1) > avail) {
      gap = Math.max(0.22, (avail - totalW) / Math.max(1, list.length - 1));
    }
    const total = totalW + gap * (list.length - 1);
    let t = tStart + (avail - total) / 2;

    list.forEach(a => {
      const cx = def.origin[0] + def.dir[0] * (t + a.width / 2);
      const cz = def.origin[1] + def.dir[1] * (t + a.width / 2);
      a.center = new THREE.Vector3(cx, EYE_LINE, cz);
      a.rotY = def.rotY;
      a.normal = new THREE.Vector3(def.normal[0], 0, def.normal[1]);
      a.right = new THREE.Vector3(Math.cos(def.rotY), 0, -Math.sin(def.rotY));
      t += a.width + gap;
    });
  }

  /* ---------- 序厅画架：一个真正"架起来"的三脚画架 ---------- */
  _easels() {
    const byId = new Map(this.artworks.map(a => [a.id, a]));

    EASELS.forEach(cfg => {
      const a = byId.get(cfg.id);
      if (!a || !a.center) return;

      // 整个画架放在自己的局部坐标系里：+Z 朝观众，y = 0 是地面
      const root = new THREE.Group();
      root.position.set(cfg.pos[0], 0, cfg.pos[1]);
      root.rotation.y = cfg.rotY;
      root.name = `easel-${cfg.id}`;

      const w = a.width;
      const h = a.height;
      const tilt = 0.115;            // 画板后仰
      const railY = 0.55;            // 托杆高度
      const railZ = 0.14;            // 托杆前后位置
      const backZ = -0.50;           // 后腿落地点
      const spread = w / 2 + 0.06;   // 前腿落地的半间距

      // 让画板下沿正好压在托杆上表面（不再悬空）
      const yc = railY + 0.025 + (h / 2) * Math.cos(tilt);
      const zc = railZ - (h / 2) * Math.sin(tilt);
      const legH = yc + (h / 2) * Math.cos(tilt) + 0.06;

      // 1) 画心（含 artMesh / 描边 / 光晕 / 拾取代理）整体挂到画架下
      root.add(a.group);
      a.group.position.set(0, yc, zc);
      a.group.rotation.set(-tilt, 0, 0);

      // 2) 背板 + 下沿托条，随画一起倾斜
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.055, h + 0.055, 0.020), MAT.easelBoard
      );
      panel.position.z = -0.022;
      a.group.add(panel);

      const lip = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.13, 0.018, 0.05), MAT.brass
      );
      lip.position.set(0, -h / 2 - 0.030, 0.004);
      a.group.add(lip);

      // 3) 腿与撑：每条都是两点之间的一根木头，接头严丝合缝
      const parts = [];
      const push = g => { if (g) parts.push(g); };
      const V = (x, y, z) => new THREE.Vector3(x, y, z);

      push(beamGeo(V(-spread, 0, railZ + 0.07), V(-spread * 0.93, legH, railZ - 0.07), 0.036));
      push(beamGeo(V(spread, 0, railZ + 0.07), V(spread * 0.93, legH, railZ - 0.07), 0.036));
      push(beamGeo(V(0, 0, backZ), V(0, yc + h * 0.28, zc - 0.05), 0.034));

      // 托杆 / 下横撑 / 顶部压条
      push(beamGeo(V(-spread * 0.99, railY, railZ), V(spread * 0.99, railY, railZ), 0.048, 0.058));
      push(beamGeo(V(-spread * 0.96, 0.22, railZ + 0.05), V(spread * 0.96, 0.22, railZ + 0.05), 0.030));

      // 两根据斜撑：后腿中段 → 前腿下横撑
      push(beamGeo(V(0, 0.34, backZ + 0.14), V(-spread * 0.90, 0.24, railZ + 0.04), 0.024));
      push(beamGeo(V(0, 0.34, backZ + 0.14), V(spread * 0.90, 0.24, railZ + 0.04), 0.024));

      const wood = new THREE.Mesh(mergeGeometries(parts), MAT.easelWood);
      wood.castShadow = true;
      wood.receiveShadow = true;
      root.add(wood);

      // 4) 脚边的展品说明牌
      const plateTex = new THREE.CanvasTexture(createEaselPlateCanvas(a));
      plateTex.colorSpace = THREE.SRGBColorSpace;
      plateTex.anisotropy = 8;
      const plate = new THREE.Mesh(
        new THREE.PlaneGeometry(0.42, 0.125),
        new THREE.MeshBasicMaterial({ map: plateTex, toneMapped: false, transparent: true })
      );
      plate.rotation.x = -0.92;
      plate.position.set(0, 0.115, railZ + 0.40);
      root.add(plate);

      this.scene.add(root);

      // 5) 画心的世界坐标随画架重算（供聚光灯、聚焦、导览使用）
      a.center.set(
        cfg.pos[0] + Math.sin(cfg.rotY) * zc,
        yc,
        cfg.pos[1] + Math.cos(cfg.rotY) * zc
      );
      a.focusPos = a.center.clone()
        .addScaledVector(a.normal, Math.max(1.30, w * 0.72 + 0.55));
      a.focusPos.y = 0;

      this.colliders.push({
        min: [cfg.pos[0] - 0.50, cfg.pos[1] - 0.50],
        max: [cfg.pos[0] + 0.50, cfg.pos[1] + 0.50],
      });
      this.easelItems.push({ group: root, artwork: a });
    });
  }

  /* ---------- 灯光 ---------- */
  _lights() {
    const { height: H } = ROOM;

    const hemi = new THREE.HemisphereLight(0xffeef3, 0xcf9fa9, 0.78);
    this.scene.add(hemi);
    this.fillHemi = hemi;

    const dir = new THREE.DirectionalLight(0xfff2f4, 0.62);
    dir.position.set(1.2, 7, 1.5);
    dir.target.position.set(0, 0, 0);
    this.scene.add(dir);
    this.fillDir = dir;

    const railGeos = [];
    const bodyGeos = [];
    const lensGeos = [];

    // 每面墙 2–3 支宽光束射灯，覆盖整排画（画本身有自发光，灯负责氛围）
    const spots = [];
    const addSpot = (pos, target, angle = 0.62, intensity = 9, dist = 9) => {
      spots.push({ pos: new THREE.Vector3(...pos), target: new THREE.Vector3(...target), angle, intensity, dist });
    };

    addSpot([-6.2, H - 0.16, -5.05], [-6.2, 1.7, -5.96], 0.72, 10);
    addSpot([0, H - 0.16, -5.05], [0, 1.7, -5.96], 0.78, 10);
    addSpot([6.2, H - 0.16, -5.05], [6.2, 1.7, -5.96], 0.72, 10);

    addSpot([-8.05, H - 0.16, -2.6], [-8.96, 1.7, -2.6], 0.72, 9);
    addSpot([-8.05, H - 0.16, 2.6], [-8.96, 1.7, 2.6], 0.72, 9);
    addSpot([8.05, H - 0.16, -2.6], [8.96, 1.7, -2.6], 0.72, 9);
    addSpot([8.05, H - 0.16, 2.6], [8.96, 1.7, 2.6], 0.72, 9);

    addSpot([-5.2, H - 0.16, 5.05], [-5.2, 1.7, 5.96], 0.66, 8);
    addSpot([5.2, H - 0.16, 5.05], [5.2, 1.7, 5.96], 0.66, 8);

    spots.forEach(s => {
      const spot = new THREE.SpotLight(0xffe7ec, s.intensity, s.dist, s.angle, 0.78, 2);
      spot.position.copy(s.pos);
      spot.target.position.copy(s.target);
      this.scene.add(spot, spot.target);
      this.spotLights.push(spot);
      this.baseIntensities.push(spot.intensity);
      this.beams.push({ from: s.pos.clone(), to: s.target.clone() });

      const aim = s.target.clone().sub(s.pos).normalize();
      const body = createSpotGeometry(aim);
      body.translate(s.pos.x, s.pos.y, s.pos.z);
      bodyGeos.push(body);
      const lens = createSpotLensGeometry(aim);
      lens.translate(s.pos.x, s.pos.y, s.pos.z);
      lensGeos.push(lens);

      // 灯锥
      const coneH = s.pos.distanceTo(s.target);
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(coneH * Math.tan(s.angle) * 1.02, coneH, 24, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffdbe6, transparent: true, opacity: 0.016, side: THREE.DoubleSide,
          depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
        })
      );
      cone.position.lerpVectors(s.pos, s.target, 0.5);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), aim.clone().negate());
      cone.renderOrder = 2;
      this.scene.add(cone);
      this.lightCones.push(cone);
    });

    // 轨道
    [[0, -5.42, 16.4], [0, 5.42, 16.4]].forEach(([x, z, len]) => {
      const g = new THREE.BoxGeometry(len, 0.05, 0.055);
      g.translate(x, H - 0.11, z);
      railGeos.push(g);
    });
    [[-8.42, 0, 9.4], [8.42, 0, 9.4]].forEach(([x, z, len]) => {
      const g = new THREE.BoxGeometry(0.055, 0.05, len);
      g.translate(x, H - 0.11, z);
      railGeos.push(g);
    });
    this.scene.add(new THREE.Mesh(mergeGeometries(railGeos), MAT.steel));
    this.scene.add(new THREE.Mesh(mergeGeometries(bodyGeos), MAT.steel));
    this.scene.add(new THREE.Mesh(mergeGeometries(lensGeos), new THREE.MeshBasicMaterial({ color: 0xffeaf0, toneMapped: false })));

    // 序厅画架区补光
    const easelLight = new THREE.PointLight(0xffdfe8, 5.2, 8, 2);
    easelLight.position.set(-3.7, 2.9, 3.0);
    this.scene.add(easelLight);
    this.spotLights.push(easelLight);
    this.baseIntensities.push(easelLight.intensity);
    this.extraLights.push(easelLight);

    // 水晶装置补光
    const accent = new THREE.PointLight(0xffc9da, 6.2, 7, 2);
    accent.position.set(SCULPTURE.pos[0] + 0.9, 2.15, SCULPTURE.pos[2] + 0.9);
    this.scene.add(accent);
    this.spotLights.push(accent);
    this.baseIntensities.push(accent.intensity);
    this.extraLights.push(accent);
    this.accentLight = accent;

    // 入口
    const entry = new THREE.PointLight(0xfff0f4, 4.6, 9, 2);
    entry.position.set(0, 3.2, 4.6);
    this.scene.add(entry);
    this.spotLights.push(entry);
    this.baseIntensities.push(entry.intensity);
    this.extraLights.push(entry);

    // 记录每幅画最近的两支射灯：聚焦时让它们保持满亮，
    // 避免"画很多、灯很少"时聚焦打光失效
    const spotCount = spots.length;
    this.artworks.forEach(a => {
      const ranked = [];
      for (let i = 0; i < spotCount; i++) {
        ranked.push({ i, d: this.spotLights[i].position.distanceTo(a.center) });
      }
      ranked.sort((x, y) => x.d - y.d);
      a.nearestSpots = ranked.slice(0, 2).map(r => r.i);
    });

    // 南墙洗墙（照亮标题墙）
    const wash = new THREE.SpotLight(0xffeef2, 7.5, 7, 0.95, 0.9, 2);
    wash.position.set(0.4, H - 0.12, 4.5);
    wash.target.position.set(0, 2.5, 6.0);
    this.scene.add(wash, wash.target);
    this.spotLights.push(wash);
    this.baseIntensities.push(wash.intensity);
    this.extraLights.push(wash);
    this.washLight = wash;
  }

  /* ---------- 光柱浮尘 ---------- */
  _dust() {
    const pos = [];
    this.beams.forEach(b => {
      for (let i = 0; i < 18; i++) {
        const t = 0.12 + Math.random() * 0.88;
        const p = b.from.clone().lerp(b.to, t);
        const s = 0.10 + 0.62 * t;
        p.x += (Math.random() - 0.5) * s;
        p.y += (Math.random() - 0.5) * s * 0.7;
        p.z += (Math.random() - 0.5) * s;
        pos.push(p.x, p.y, p.z);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffe4ec, size: 0.009, sizeAttenuation: true, transparent: true,
      opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.dust = new THREE.Points(geo, mat);
    this.dust.renderOrder = 3;
    this.scene.add(this.dust);
  }

  /* ---------- 樱花花瓣（InstancedMesh，1 个 draw call） ---------- */
  _petals() {
    const COUNT = 150;
    const tex = new THREE.CanvasTexture(createPetalCanvas());
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, opacity: 0.9, depthWrite: false,
      side: THREE.DoubleSide, toneMapped: false,
    });
    const geo = new THREE.PlaneGeometry(0.055, 0.075);
    const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.renderOrder = 4;
    mesh.frustumCulled = false;

    this.petalData = [];
    for (let i = 0; i < COUNT; i++) {
      this.petalData.push({
        x: (Math.random() - 0.5) * 17.2,
        y: Math.random() * 4.0,
        z: (Math.random() - 0.5) * 11.2,
        vy: 0.055 + Math.random() * 0.10,
        sway: 0.10 + Math.random() * 0.22,
        phase: Math.random() * Math.PI * 2,
        spin: 0.4 + Math.random() * 1.4,
        rot: Math.random() * Math.PI * 2,
        scale: 0.6 + Math.random() * 0.7,
      });
    }
    this.petals = mesh;
    this._petalDummy = new THREE.Object3D();
    this.scene.add(mesh);
  }

  _updatePetals(dt) {
    if (!this.petals) return;
    const d = this._petalDummy;
    const t = this.time;
    this.petalData.forEach((p, i) => {
      p.y -= p.vy * dt;
      if (p.y < 0.02) {
        p.y = 3.9;
        p.x = (Math.random() - 0.5) * 17.2;
        p.z = (Math.random() - 0.5) * 11.2;
      }
      p.rot += p.spin * dt;
      d.position.set(
        p.x + Math.sin(t * 0.5 + p.phase) * p.sway,
        p.y,
        p.z + Math.cos(t * 0.42 + p.phase) * p.sway * 0.7
      );
      d.rotation.set(p.rot * 0.8, p.rot, p.rot * 0.35);
      d.scale.setScalar(p.scale);
      d.updateMatrix();
      this.petals.setMatrixAt(i, d.matrix);
    });
    this.petals.instanceMatrix.needsUpdate = true;
  }

  /* ---------- 展览前言 ---------- */
  _preface() {
    const canvas = createPrefaceCanvas(PREFACE);
    const group = new THREE.Group();
    group.position.set(1.95, 0, 4.25);
    group.rotation.y = -0.46;
    group.name = 'preface';

    const pw = 1.46, ph = 1.04;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, 0.05), MAT.mat);
    panel.position.y = 1.40;
    group.add(panel);

    const face = createTextPanel(canvas, pw - 0.02, ph - 0.02);
    face.position.set(0, 1.40, 0.026);
    group.add(face);
    const back = createTextPanel(canvas, pw - 0.02, ph - 0.02);
    back.rotation.y = Math.PI;
    back.position.set(0, 1.40, -0.026);
    group.add(back);

    const frameEdge = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.03, 0.012, 0.06), MAT.brassDim);
    frameEdge.position.y = 1.40 + ph / 2;
    group.add(frameEdge);

    const legs = [];
    for (const sx of [-1, 1]) {
      const leg = new THREE.BoxGeometry(0.04, 0.86, 0.04);
      leg.translate(sx * (pw / 2 - 0.16), 0.43, 0);
      legs.push(leg);
      const foot = new THREE.BoxGeometry(0.06, 0.02, 0.36);
      foot.translate(sx * (pw / 2 - 0.16), 0.01, 0);
      legs.push(foot);
    }
    group.add(new THREE.Mesh(mergeGeometries(legs), MAT.brass));

    const proxy = new THREE.Mesh(new THREE.PlaneGeometry(pw + 0.2, ph + 0.3), new THREE.MeshBasicMaterial({ visible: false }));
    proxy.position.set(0, 1.40, 0.05);
    group.add(proxy);
    proxy.userData.pick = { type: 'preface' };
    this.pickables.push(proxy);

    this.scene.add(group);
    this.preface = { group, canvas, proxy };
    this.colliders.push({ min: [1.95 - 0.85, 4.25 - 0.42], max: [1.95 + 0.85, 4.25 + 0.42] });

    // 墙面标题墙（带淡粉底板，位置略降至视线舒适区）
    const titleCanvas = createTitleWallCanvas(GALLERY);
    const title = createTextPanel(titleCanvas, 3.15, 3.15 * 470 / 1600);
    title.position.set(0, 2.46, 5.962);
    title.rotation.y = Math.PI;
    this.scene.add(title);

    // 门口地贴
    const entranceMat = new THREE.MeshBasicMaterial({ color: 0xf2a2bc, transparent: true, opacity: 0.55, toneMapped: false });
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.03), entranceMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(0, 0.006, 5.45);
    this.scene.add(strip);
  }

  /* ---------- 水晶装置（GLB） ---------- */
  async _sculpture() {
    const { pos } = SCULPTURE;
    const pedestal = createPedestalAsset({ w: 0.62, h: 0.86, d: 0.62 });
    pedestal.position.set(pos[0], 0, pos[2]);
    this.scene.add(pedestal);
    this._shadow(1.5, 1.5, 0.26, pos[0], pos[2]);
    this.colliders.push({ min: [pos[0] - 0.42, pos[2] - 0.42], max: [pos[0] + 0.42, pos[2] + 0.42] });

    // 基座侧面小铜牌
    const label = createTextPanel(makeSculptureLabel(), 0.26, 0.138);
    label.position.set(pos[0], 0.60, pos[2] + 0.312);
    label.rotation.y = 0;
    this.scene.add(label);

    const loader = new GLTFLoader();
    try {
      const gltf = await loader.loadAsync('assets/models/bronze_vessel.glb');
      const root = gltf.scene;
      root.traverse(o => {
        if (o.isMesh) {
          o.material = MAT.crystal;
          o.castShadow = true;
          o.receiveShadow = true;
          o.userData.pick = { type: 'sculpture' };
        }
      });
      root.position.set(pos[0], 0.87, pos[2]);
      root.scale.setScalar(0.62);
      root.rotation.y = Math.PI * 0.15;
      this.scene.add(root);
      this.sculpture = root;

      const proxy = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.26, 0.9, 10), new THREE.MeshBasicMaterial({ visible: false }));
      proxy.position.set(pos[0], 1.24, pos[2]);
      proxy.userData.pick = { type: 'sculpture' };
      this.scene.add(proxy);
      this.pickables.push(proxy);
      root.traverse(o => { if (o.isMesh) this.pickables.push(o); });
      Assets.use('BronzeVessel');
      this.sculptureLoaded = true;
    } catch (e) {
      console.warn('[world] GLB 加载失败，使用后备几何体', e);
      const fallback = new THREE.Mesh(
        new THREE.LatheGeometry(
          [new THREE.Vector2(0.16, 0), new THREE.Vector2(0.36, 0.4), new THREE.Vector2(0.2, 0.95)],
          24
        ),
        MAT.crystal
      );
      fallback.position.set(pos[0], 0.87, pos[2]);
      fallback.scale.setScalar(0.6);
      fallback.userData.pick = { type: 'sculpture' };
      this.scene.add(fallback);
      this.pickables.push(fallback);
      this.sculpture = fallback;
      this.sculptureLoaded = false;
    }
  }

  /* ---------- 长椅 / 绿植 ---------- */
  /* ---------- 墙面雪花（参考图抠出的霜花 + 落影） ---------- */
  async _snowDecor() {
    let img;
    try {
      img = await loadImage('assets/deco/snowflake_src.jpg');
    } catch (e) {
      console.warn('[world] 雪花素材加载失败', e.message);
      return;
    }

    const tex = new THREE.CanvasTexture(createSnowflakeTexture(img, 512));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;

    const walls = {
      north: { rotY: 0, at: o => [o.x, o.y, -ROOM.depth / 2 + 0.03] },
      south: { rotY: Math.PI, at: o => [o.x, o.y, ROOM.depth / 2 - 0.03] },
      west: { rotY: Math.PI / 2, at: o => [-ROOM.width / 2 + 0.03, o.y, o.z] },
      east: { rotY: -Math.PI / 2, at: o => [ROOM.width / 2 - 0.03, o.y, o.z] },
    };

    const flakeGeos = [];
    const shadowGeos = [];
    const up = new THREE.Vector3(0, 1, 0);
    const SNOW_SCALE = 1.55;   // 墙上的雪花比数据里再大一圈，远处才看得清

    SNOW.forEach(item => {
      const def = walls[item.wall];
      if (!def) return;
      const [px, py, pz] = def.at(item);

      // 雪花本体：贴在墙面里，按 item.r 自转
      const sz = item.s * SNOW_SCALE;
      const fg = new THREE.PlaneGeometry(sz, sz);
      fg.applyMatrix4(
        new THREE.Matrix4().makeTranslation(px, py, pz)
          .multiply(new THREE.Matrix4().makeRotationY(def.rotY))
          .multiply(new THREE.Matrix4().makeRotationZ(item.r))
      );
      flakeGeos.push(fg);

      // 落影：沿墙面往墙里退 2cm，并在平面内偏一点，像被顶灯照出来的影子
      const off = new THREE.Vector3(0.030, -0.034, -0.024).applyAxisAngle(up, def.rotY);
      const sg = new THREE.PlaneGeometry(sz * 1.07, sz * 1.07);
      sg.applyMatrix4(
        new THREE.Matrix4().makeTranslation(px + off.x, py + off.y, pz + off.z)
          .multiply(new THREE.Matrix4().makeRotationY(def.rotY))
          .multiply(new THREE.Matrix4().makeRotationZ(item.r))
      );
      shadowGeos.push(sg);
    });

    if (!flakeGeos.length) return;

    const shadow = new THREE.Mesh(
      mergeGeometries(shadowGeos),
      new THREE.MeshBasicMaterial({
        map: tex, color: 0xb87f92, transparent: true, opacity: 0.38,
        depthWrite: false, toneMapped: false,
      })
    );
    shadow.renderOrder = 1;
    this.scene.add(shadow);

    const flakes = new THREE.Mesh(
      mergeGeometries(flakeGeos),
      new THREE.MeshBasicMaterial({
        map: tex, transparent: true, opacity: 0.95,
        depthWrite: false, toneMapped: false,
      })
    );
    flakes.renderOrder = 2;
    this.scene.add(flakes);
    this.snowMesh = flakes;
  }

  /* ---------- 环幕影院（东墙南段） ---------- */
  _screen() {
    const { width, ratio, y, x, z, videos } = SCREEN;
    const h = width / ratio;

    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = -Math.PI / 2;     // 面向厅内（-X）
    grp.name = 'screening';

    // 深色外框
    const bezel = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.16, h + 0.16, 0.07),
      new THREE.MeshStandardMaterial({ color: 0x3a2a30, roughness: 0.44, metalness: 0.32, envMapIntensity: 0.9 })
    );
    bezel.position.z = -0.042;
    grp.add(bezel);

    // 视频画布（降采样到 1280 宽，避免 4K 每帧上传）
    const VW = 1280;
    const VH = Math.max(2, Math.round(VW / ratio));
    const vc = document.createElement('canvas');
    vc.width = VW;
    vc.height = VH;
    const vctx = vc.getContext('2d');
    vctx.fillStyle = '#140e12';
    vctx.fillRect(0, 0, VW, VH);

    const tex = new THREE.CanvasTexture(vc);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;

    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(width, h),
      new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })
    );
    panel.position.z = 0.004;
    grp.add(panel);

    // 顶部一点点樱粉灯带，把银幕"托"在墙上
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.16, 0.018, 0.018),
      new THREE.MeshBasicMaterial({ color: 0xffc6d8, toneMapped: false })
    );
    strip.position.set(0, h / 2 + 0.10, 0.008);
    grp.add(strip);

    this.scene.add(grp);

    // 银幕铭牌
    const plaque = createTextPanel(makeScreenPlaque(), 1.62, 1.62 * 150 / 900);
    plaque.position.set(x - 0.05, y - h / 2 - 0.20, z);
    plaque.rotation.y = -Math.PI / 2;
    this.scene.add(plaque);

    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.playsInline = true;
    video.muted = true;
    video.loop = false;
    video.preload = 'auto';
    video.src = videos[0].src;

    this.screen = { video, vctx, tex, cw: VW, ch: VH, index: 0, videos, started: false, panel };

    video.addEventListener('loadeddata', () => {
      vctx.drawImage(video, 0, 0, VW, VH);
      tex.needsUpdate = true;
    });
    video.addEventListener('ended', () => this._nextFilm());

    // 银幕前一层很淡的反射光，避免屏幕周围死黑
    const glow = new THREE.PointLight(0xffd7e2, 2.6, 6, 2);
    glow.position.set(x - 1.5, y + 0.5, z);
    this.scene.add(glow);
    this.screenGlow = glow;
  }

  _nextFilm() {
    const s = this.screen;
    if (!s) return;
    s.index = (s.index + 1) % s.videos.length;
    s.video.src = s.videos[s.index].src;
    s.video.load();
    if (s.started) s.video.play().catch(() => {});
    if (this.onFilmChange) this.onFilmChange(s.videos[s.index]);
  }

  startScreen() {
    const s = this.screen;
    if (!s || s.started) return;
    s.started = true;
    s.video.play().catch(() => {});
  }

  _updateScreen() {
    const s = this.screen;
    if (!s) return;
    const v = s.video;
    if (v.readyState >= 2 && !v.paused && !v.ended) {
      s.vctx.drawImage(v, 0, 0, s.cw, s.ch);
      s.tex.needsUpdate = true;
    }
  }

  /* ---------- 吊灯 ---------- */
  _chandelier() {
    const { pos, bodyY, radius, intensity, color } = CHANDELIER;

    const grp = new THREE.Group();
    grp.position.set(pos[0], 0, pos[2]);
    grp.name = 'chandelier';

    // 吊杆
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, ROOM.height - bodyY - 0.02, 8),
      MAT.lampMetal
    );
    rod.position.y = (ROOM.height + bodyY) / 2;
    grp.add(rod);

    // 三根吊索
    const cables = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      const c = beamGeo(
        new THREE.Vector3(Math.cos(a) * 0.05, ROOM.height - 0.01, Math.sin(a) * 0.05),
        new THREE.Vector3(Math.cos(a) * radius * 0.78, bodyY + 0.10, Math.sin(a) * radius * 0.78),
        0.010
      );
      if (c) cables.push(c);
    }
    grp.add(new THREE.Mesh(mergeGeometries(cables), MAT.lampMetal));

    // 三圈骨架
    [[radius, bodyY, 0.016], [radius * 0.72, bodyY - 0.13, 0.013], [radius * 0.42, bodyY - 0.24, 0.010]]
      .forEach(([r, yy, t]) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 44), MAT.lampMetal);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = yy;
        grp.add(ring);
      });

    // 垂线 + 水晶
    const wires = [];
    const crystals = [];
    const N = 14;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const outer = i % 2 === 0;
      const rr = outer ? radius : radius * 0.72;
      const topY = outer ? bodyY : bodyY - 0.13;
      const len = 0.10 + (i % 4) * 0.055;
      const cx = Math.cos(a) * rr;
      const cz = Math.sin(a) * rr;

      const w = beamGeo(new THREE.Vector3(cx, topY, cz), new THREE.Vector3(cx, topY - len, cz), 0.005);
      if (w) wires.push(w);

      const oct = new THREE.OctahedronGeometry(0.030, 0);
      oct.scale(1, 2.7, 1);
      oct.translate(cx, topY - len - 0.04, cz);
      crystals.push(oct);
    }
    grp.add(new THREE.Mesh(mergeGeometries(wires), MAT.lampMetal));

    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0xffd8e5, roughness: 0.06, metalness: 0.0,
      clearcoat: 1, clearcoatRoughness: 0.05,
      transparent: true, opacity: 0.86,
      emissive: 0xffb8cf, emissiveIntensity: 0.4,
    });
    const crystalMesh = new THREE.Mesh(mergeGeometries(crystals), crystalMat);
    grp.add(crystalMesh);
    this.lampCrystals = crystalMesh;

    // 中心灯泡
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.105, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0xffeaf2, toneMapped: false, transparent: true, opacity: 1 })
    );
    bulb.position.y = bodyY - 0.06;
    grp.add(bulb);
    this.lampBulb = bulb;

    // 柔光晕（Sprite：任何角度看都是一团光，不会变成一条线）
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: HALO_TEX, color: 0xffd3e0, transparent: true, opacity: 0.24,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    }));
    halo.scale.set(radius * 2.15, radius * 2.15, 1);
    halo.position.y = bodyY - 0.05;
    halo.renderOrder = 3;
    grp.add(halo);
    this.lampHalo = halo;

    // 点击开关的拾取体
    const proxy = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 0.92, 12, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    proxy.position.y = bodyY - 0.12;
    proxy.userData.pick = { type: 'lamp' };
    grp.add(proxy);
    this.pickables.push(proxy);

    this.scene.add(grp);
    this.lampGrp = grp;

    const light = new THREE.PointLight(color, intensity, 14, 2);
    light.position.set(pos[0], bodyY - 0.08, pos[2]);
    this.scene.add(light);
    this.lampLight = light;

    // 墙面开关：进门右侧，抬手就能按
    const sw = new THREE.Group();
    sw.position.set(3.55, 1.30, ROOM.depth / 2 - 0.04);
    sw.rotation.y = Math.PI;

    const swPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.13, 0.19, 0.012), MAT.lampMetal
    );
    swPlate.userData.pick = { type: 'lamp' };
    sw.add(swPlate);

    const swBtn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.027, 0.027, 0.016, 20),
      new THREE.MeshStandardMaterial({ color: 0xfff2f6, roughness: 0.35, metalness: 0.1 })
    );
    swBtn.rotation.x = Math.PI / 2;
    swBtn.position.z = 0.014;
    sw.add(swBtn);

    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.011, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xffd45e, toneMapped: false })
    );
    led.position.set(0, -0.058, 0.014);
    sw.add(led);
    this.lampSwitchLed = led;

    const swProxy = new THREE.Mesh(
      new THREE.PlaneGeometry(0.24, 0.30),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    swProxy.position.z = 0.022;
    swProxy.userData.pick = { type: 'lamp' };
    sw.add(swProxy);
    this.pickables.push(swProxy);

    this.scene.add(sw);

    this.lampOn = true;
  }

  setLamp(on) {
    this.lampOn = on;
    if (this.lampLight) this.lampLight.intensity = on ? CHANDELIER.intensity : 0;
    if (this.lampBulb) {
      this.lampBulb.material.color.setHex(on ? 0xffeaf2 : 0x7c626a);
      this.lampBulb.material.opacity = on ? 1 : 0.62;
    }
    if (this.lampHalo) this.lampHalo.material.opacity = on ? 0.24 : 0;
    if (this.lampCrystals) {
      this.lampCrystals.material.emissiveIntensity = on ? 0.4 : 0.05;
      this.lampCrystals.material.opacity = on ? 0.86 : 0.5;
    }
    if (this.screenGlow) this.screenGlow.intensity = on ? 2.6 : 1.4;
    if (this.lampSwitchLed) this.lampSwitchLed.material.color.setHex(on ? 0xffd45e : 0x6b5a60);
  }

  /* ---------- 角色立像（分散三处、朝厅心，樱粉圆台） ---------- */
  async _characters({ models = true } = {}) {
    const { pedestal, items } = CHARACTERS;
    const pedMat = new THREE.MeshStandardMaterial({
      color: pedestal.color, roughness: 0.30, metalness: 0.20, envMapIntensity: 1.5,
    });

    // 底座与顶光先摆好（同步），模型随后填进来
    items.forEach(item => {
      const grp = new THREE.Group();
      grp.position.set(item.pos[0], 0, item.pos[2]);
      // 展台正面朝厅心：铭牌与顶部射灯都按这个方向摆（模型 rotY 在 config 里算好）
      const nx = Math.sin(item.rotY), nz = Math.cos(item.rotY);

      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(pedestal.r, pedestal.r * 1.07, pedestal.h, 40),
        pedMat
      );
      cyl.position.y = pedestal.h / 2;
      cyl.castShadow = true;
      cyl.receiveShadow = true;
      grp.add(cyl);

      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(pedestal.r * 1.002, 0.011, 6, 40),
        MAT.brass
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = pedestal.h - 0.004;
      grp.add(rim);

      // 底座正面的小铭牌：挂在朝厅心的一侧，观众从厅里走过来就能读到
      const tag = createTextPanel(makeFigureTag(), 0.30, 0.30 * 150 / 900);
      tag.position.set(nx * (pedestal.r + 0.035), pedestal.h * 0.55, nz * (pedestal.r + 0.035));
      tag.rotation.y = item.rotY;
      grp.add(tag);

      this.scene.add(grp);

      this.colliders.push({
        min: [item.pos[0] - pedestal.r - 0.12, item.pos[2] - pedestal.r - 0.12],
        max: [item.pos[0] + pedestal.r + 0.12, item.pos[2] + pedestal.r + 0.12],
      });

      // 射灯落在立像正面一侧上方，随展台位置与朝向走，不再固定 +X 方向
      const spot = new THREE.SpotLight(0xffe6ee, 7.5, 6.5, 0.58, 0.82, 2);
      spot.position.set(item.pos[0] + nx * 1.25, 3.30, item.pos[2] + nz * 1.25);
      spot.target.position.set(item.pos[0], pedestal.h + item.height * 0.45, item.pos[2]);
      this.scene.add(spot, spot.target);
      this.spotLights.push(spot);
      this.baseIntensities.push(spot.intensity);
    });

    if (this.quality === 'low' || !models) return;

    const loader = new GLTFLoader();
    this.characterRecords = [];
    for (const item of items) {
      try {
        const gltf = await loader.loadAsync(item.file);
        const root = this._fitCharacter(gltf.scene, item);
        this.scene.add(root);
        this.characterRecords.push({ item, hd: root, low: null, lowFailed: false });
        this.charactersLoaded = (this.charactersLoaded || 0) + 1;
      } catch (e) {
        console.warn('[world] 立像加载失败', item.file, e.message);
      }
    }
    this.characterLOD = 'hd';
  }

  /** 把 GLB 摆到底座上：按 height 归一化、按包围盒居中，材质只调 envMapIntensity */
  _fitCharacter(root, item) {
    root.rotation.y = item.rotY;
    root.updateMatrixWorld(true);

    let box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    if (!isFinite(size.y) || size.y < 0.01) throw new Error('包围盒异常');

    root.scale.setScalar(item.height / size.y);
    root.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(root);

    root.position.set(
      item.pos[0] - (box.min.x + box.max.x) / 2,
      CHARACTERS.pedestal.h - box.min.y,
      item.pos[2] - (box.min.z + box.max.z) / 2
    );

    root.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = false;      // 百万面模型投影太贵
      o.receiveShadow = false;
      const m = o.material;
      if (m && m.isMeshStandardMaterial) m.envMapIntensity = 0.85;
    });
    return root;
  }

  /**
   * 立像 LOD：桌面高模（30 万面/尊，画面干净），VR 低模（2.5 万面/尊，满足 ≤10 万门槛）。
   * 低模懒加载——只有真进 VR 才付这份加载时间；退出 VR 不销毁，切回即刻。
   */
  async setCharacterLOD(mode) {
    if (!this.characterRecords || !this.characterRecords.length) return this.characterLOD;
    if (mode === 'hd') {
      this.characterRecords.forEach(r => {
        if (r.hd) r.hd.visible = true;
        if (r.low) r.low.visible = false;
      });
      this.characterLOD = 'hd';
      return this.characterLOD;
    }

    const loader = new GLTFLoader();
    await Promise.all(this.characterRecords.map(async r => {
      if (!r.low && !r.lowFailed) {
        try {
          const gltf = await loader.loadAsync(r.item.lowFile || r.item.file);
          r.low = this._fitCharacter(gltf.scene, r.item);
          r.low.visible = false;
          this.scene.add(r.low);
        } catch (e) {
          r.lowFailed = true;
          console.warn('[world] 低模加载失败', r.item.lowFile, e.message);
        }
      }
      if (r.low) r.low.visible = true;
      if (r.hd) r.hd.visible = false;
    }));
    this.characterLOD = 'low';
    return this.characterLOD;
  }

  _props() {
    this.benches = [];
    BENCHES.forEach(b => {
      const bench = createBenchAsset(b.len);
      bench.position.set(b.pos[0], 0, b.pos[2]);
      bench.rotation.y = b.rotY || 0;
      this.scene.add(bench);
      this._shadow(b.len + 0.5, 1.0, 0.24, b.pos[0], b.pos[2]);
      const halfX = b.rotY ? 0.3 : b.len / 2;
      const halfZ = b.rotY ? b.len / 2 : 0.3;
      this.colliders.push({
        min: [b.pos[0] - halfX, b.pos[2] - halfZ],
        max: [b.pos[0] + halfX, b.pos[2] + halfZ],
      });
      const proxy = new THREE.Mesh(new THREE.BoxGeometry(b.rotY ? 0.6 : b.len, 0.6, b.rotY ? b.len : 0.6), new THREE.MeshBasicMaterial({ visible: false }));
      proxy.position.set(b.pos[0], 0.45, b.pos[2]);
      proxy.userData.pick = { type: 'bench', bench: { pos: b.pos, rotY: b.rotY || 0, len: b.len } };
      this.scene.add(proxy);
      this.pickables.push(proxy);
      this.benches.push(bench);
    });

    PLANTS.forEach(p => {
      const plant = createPlantAsset(p.scale, Math.floor(Math.abs(p.pos[0]) * 10));
      plant.position.set(p.pos[0], 0, p.pos[2]);
      this.scene.add(plant);
      this._shadow(0.9 * p.scale, 0.9 * p.scale, 0.22, p.pos[0], p.pos[2]);
      this.colliders.push({
        min: [p.pos[0] - 0.28, p.pos[2] - 0.28],
        max: [p.pos[0] + 0.28, p.pos[2] + 0.28],
      });
    });
  }

  /* ---------- 传送点 ---------- */
  _teleportNodes() {
    const nodes = [];
    this.artworks.forEach(a => {
      const p = a.center.clone().addScaledVector(a.normal, 1.85);
      p.y = 0;
      nodes.push({ pos: p, label: a.title, artworkId: a.id });
    });
    nodes.push({ pos: new THREE.Vector3(SPAWN.x, 0, SPAWN.z), label: '入口', artworkId: null });
    nodes.push({ pos: new THREE.Vector3(0, 0, -2.1), label: '厅心', artworkId: null });
    nodes.push({ pos: new THREE.Vector3(SCULPTURE.pos[0] + 1.7, 0, SCULPTURE.pos[2] + 0.6), label: '水晶前', artworkId: null });
    this.teleportNodes = nodes;
  }

  _shadow(w, d, opacity, x, z) {
    const m = createContactShadow(w, d, opacity);
    m.position.x = x;
    m.position.z = z;
    this.scene.add(m);
    this.contactShadows.push(m);
    return m;
  }

  /* ---------- 每帧 ---------- */
  update(dt, camera) {
    this.time += dt;
    this.dim += (this.dimTarget - this.dim) * Math.min(1, dt * 4.5);
    const dimK = 1 - this.dim * 0.80;
    const fl = this.focusLight;

    this.spotLights.forEach((l, i) => {
      let k = dimK;
      if (fl) {
        if (fl.kind === 'art') {
          const art = this.artworks[fl.index];
          if (art && art.nearestSpots && art.nearestSpots.includes(i)) k = 1;
        } else if (fl.kind === 'sculpture' && l === this.accentLight) k = 1;
        else if (fl.kind === 'preface' && l === this.washLight) k = 1;
      }
      l.intensity = this.baseIntensities[i] * k * (1 + 0.016 * Math.sin(this.time * 0.9 + i * 1.7));
    });

    if (this.dust) {
      this.dust.position.y = Math.sin(this.time * 0.45) * 0.03;
      this.dust.material.opacity = 0.24 + 0.08 * Math.sin(this.time * 0.6 + 1.2);
    }

    this.dimmable.forEach(d => { d.m.envMapIntensity = d.base * (1 - this.dim * 0.85); });
    this.lightCones.forEach(c => { c.material.opacity = 0.016 * (1 - this.dim * 0.9); });
    const lampK = this.lampOn === false ? 0.52 : 1;
    if (this.fillHemi) this.fillHemi.intensity = 0.78 * lampK * (1 - this.dim * 0.55);
    if (this.fillDir) this.fillDir.intensity = 0.62 * lampK * (1 - this.dim * 0.7);
    this._updateScreen();

    this._updatePetals(dt);

    for (const a of this.artworks) {
      const target = Math.max(a.hover, a.proximity * 0.75, a.guided ? 0.9 : 0, a.focused ? 1 : 0);
      a.hl = (a.hl || 0) + (target - (a.hl || 0)) * Math.min(1, dt * 8);
      const pulse = 0.72 + 0.28 * Math.sin(this.time * 2.6 + a.index);
      a.edges.material.opacity = a.hl * 0.95 * pulse;
      a.border.material.opacity = a.hl * 0.8 * pulse;
      a.halo.material.opacity = a.hl * 0.14 * pulse;
      a.edges.visible = a.hl > 0.01;
      a.border.visible = a.hl > 0.01;
      a.halo.visible = a.hl > 0.01;
      if (a.labelMesh) a.labelMesh.material.color.setScalar(0.74 + 0.26 * Math.min(1, a.hl));
    }
  }
}

function makeGradientPanel() {
  const c = document.createElement('canvas');
  const S = 256;
  c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 10, S / 2, S / 2, S * 0.62);
  g.addColorStop(0, 'rgba(255,246,249,0.96)');
  g.addColorStop(0.65, 'rgba(255,232,239,0.55)');
  g.addColorStop(1, 'rgba(255,226,235,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeScreenPlaque() {
  const c = document.createElement('canvas');
  c.width = 900; c.height = 150;
  const ctx = c.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 900, 150);
  bg.addColorStop(0, '#fffbfa');
  bg.addColorStop(1, '#fdeef2');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 900, 150);
  ctx.strokeStyle = 'rgba(201,144,155,0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 898, 148);

  ctx.fillStyle = '#3c2a31';
  ctx.font = '600 44px "Source Han Serif SC", "Songti SC", "SimSun", serif';
  ctx.fillText('影像厅 · MOTION', 34, 64);
  ctx.fillStyle = 'rgba(201,106,134,0.9)';
  ctx.font = `500 23px ${SANS}`;
  ctx.fillText('LOOPED FILM　·　循环放映　·　请静立观看', 34, 110);
  return c;
}

function makeFigureTag() {
  const c = document.createElement('canvas');
  c.width = 900; c.height = 150;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fdf0f4';
  ctx.fillRect(0, 0, 900, 150);
  ctx.strokeStyle = 'rgba(201,144,155,0.4)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 898, 148);
  ctx.fillStyle = '#3c2a31';
  ctx.font = '600 40px "Source Han Serif SC", "Songti SC", "SimSun", serif';
  ctx.fillText('SHE　立像', 30, 62);
  ctx.fillStyle = 'rgba(201,106,134,0.9)';
  ctx.font = `500 22px ${SANS}`;
  ctx.fillText('闪耀暖暖 · 三维立像', 30, 106);
  return c;
}

function makeSculptureLabel() {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 340;
  const ctx = c.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 640, 340);
  bg.addColorStop(0, '#fffbfa');
  bg.addColorStop(1, '#fdeef2');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 640, 340);
  ctx.strokeStyle = 'rgba(201,144,155,0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 638, 338);

  ctx.fillStyle = '#3c2a31';
  ctx.font = '600 46px "Source Han Serif SC", "Songti SC", "SimSun", serif';
  ctx.fillText(SCULPTURE.title, 34, 78);
  ctx.fillStyle = 'rgba(201,106,134,0.9)';
  ctx.font = 'italic 24px "Source Han Serif SC", "Songti SC", serif';
  ctx.fillText(SCULPTURE.en, 34, 116);
  ctx.fillStyle = 'rgba(60,42,49,0.8)';
  ctx.font = `500 22px ${SANS}`;
  ctx.fillText(`${SCULPTURE.author}　${SCULPTURE.year}`, 34, 176);
  ctx.fillStyle = 'rgba(60,42,49,0.5)';
  ctx.font = `20px ${SANS}`;
  ctx.fillText(`${SCULPTURE.medium}　${SCULPTURE.size}`, 34, 212);
  ctx.fillStyle = 'rgba(201,106,134,0.85)';
  ctx.font = `600 20px ${SANS}`;
  ctx.fillText(SCULPTURE.id, 640 - 78, 78);
  return c;
}
