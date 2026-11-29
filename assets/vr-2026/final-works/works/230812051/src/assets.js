import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/*
 * 新资源：Stylized Nature MegaKit（PBR + 内嵌贴图）
 * 每个逻辑名映射到 megakit 目录里的文件，并归一化尺寸：
 *   h → 统一到指定高度；w → 统一到指定水平宽度
 * 这样场景代码里原有的 scale 数值仍然成立。
 */
const MEGAKIT = {
  tree_default: { file: 'Tree.glb', h: 3 },
  tree_default_dark: { file: 'Tree-t9KbsfYdXz.glb', h: 3 },
  tree_detailed: { file: 'Twisted Tree.glb', h: 3 },
  tree_detailed_dark: { file: 'Twisted Tree-7PDBpElkQr.glb', h: 3 },
  tree_oak: { file: 'Tree-QVOop92WmG.glb', h: 3 },
  tree_pineTallA: { file: 'Pine.glb', h: 3 },
  tree_pineTallB: { file: 'Pine-79gmlLnweB.glb', h: 3 },
  tree_pineRoundA: { file: 'Pine-rfnxJv0Rqa.glb', h: 3 },
  tree_thin: { file: 'Tree-qZtx0AHhcy.glb', h: 3 },
  tree_fat: { file: 'Pine-Zt62gceKXZ.glb', h: 3 },
  tree_small: { file: 'Tree-aVOxaHRPWe.glb', h: 3 },

  plant_bush: { file: 'Bush.glb', h: 1 },
  plant_bushDetailed: { file: 'Bush with Flowers.glb', h: 1 },
  plant_flatShort: { file: 'Plant-xH5gNlQxAZ.glb', w: 0.8 },

  grass: { file: 'Grass.glb', h: 0.6 },
  grass_large: { file: 'Tall Grass.glb', h: 1 },

  mushroom_red: { file: 'Mushroom.glb', h: 0.3 },
  mushroom_redGroup: { file: 'Mushroom Laetiporus.glb', h: 0.3 },
  mushroom_redTall: { file: 'Mushroom.glb', h: 0.3 },
  mushroom_tan: { file: 'Mushroom.glb', h: 0.3 },
  mushroom_tanGroup: { file: 'Mushroom Laetiporus.glb', h: 0.3 },
  mushroom_tanTall: { file: 'Mushroom.glb', h: 0.3 },

  flower_purpleA: { file: 'Flower Single.glb', h: 0.3 },
  flower_purpleB: { file: 'Flower Single-GvfHo0roi3.glb', h: 0.3 },
  flower_purpleC: { file: 'Flower Group.glb', h: 0.3 },
  flower_redA: { file: 'Flower Petal.glb', h: 0.3 },
  flower_redB: { file: 'Flower Group-LqTljN6Wg2.glb', h: 0.3 },
  flower_yellowA: { file: 'Clover.glb', h: 0.3 },

  rock_largeA: { file: 'Rock Medium.glb', h: 1.2 },
  rock_largeB: { file: 'Rock Medium-JQxF95498B.glb', h: 1.2 },
  rock_largeC: { file: 'Rock Medium-s1OJ3bBzqc.glb', h: 1.2 },
  rock_smallA: { file: 'Pebble Square.glb', w: 0.5 },
  rock_smallC: { file: 'Pebble Round.glb', w: 0.5 },
  rock_smallE: { file: 'Pebble Square-2YtLzwgsWp.glb', w: 0.5 },
  rock_tallA: { file: 'Rock Medium-s1OJ3bBzqc.glb', h: 1.2 },

  log: { file: 'Dead Tree-MlmK5488ou.glb', h: 0.8 },
  path_stone: { file: 'Rock Path Round Small.glb', w: 0.9 },

  statue_column: { file: 'Rock Medium.glb', h: 2 },
  statue_columnDamaged: { file: 'Rock Medium-JQxF95498B.glb', h: 2 },
  statue_obelisk: { file: 'Rock Medium-s1OJ3bBzqc.glb', h: 2 },
  statue_block: { file: 'Rock Medium.glb', h: 0.9 },

  // 传送门石门（用户提供的外置模型）
  portal_gate: { file: 'Gate.glb', h: 5.2, dir: 'props' }
};

export const MODEL_NAMES = Object.keys(MEGAKIT);

const PACKS = [
  { key: 'poly', file: 'ocean_poly.glb' }
];

const loader = new GLTFLoader();

export class Assets {
  constructor() {
    this.models = new Map();
    this.packs = new Map();
    this.loaded = 0;
  }

  /* 转成标准材质并保留贴图，再按类别归一化尺寸 */
  _prepare(root, entry) {
    root.traverse((o) => {
      if (!o.isMesh) return;
      const src = o.material;
      const mat = new THREE.MeshStandardMaterial({
        map: src?.map || null,
        normalMap: src?.normalMap || null,
        roughnessMap: src?.roughnessMap || null,
        metalnessMap: src?.metalnessMap || null,
        aoMap: src?.aoMap || null,
        alphaMap: src?.alphaMap || null,
        color: src?.color ? src.color.clone() : new THREE.Color(0xffffff),
        roughness: 0.9,
        metalness: 0.0,
        side: src?.side ?? THREE.FrontSide,
        transparent: !!src?.transparent,
        alphaTest: src?.alphaTest || 0
      });
      if (src?.normalScale) mat.normalScale.copy(src.normalScale);
      mat.userData.baseColor = mat.color.clone();
      o.material = mat;
      o.castShadow = true;
      o.receiveShadow = true;
    });

    if (!entry) return;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const k = entry.h
      ? entry.h / Math.max(size.y, 1e-4)
      : entry.w / Math.max(size.x, size.z, 1e-4);
    root.scale.multiplyScalar(k);
    root.updateMatrixWorld(true);
  }

  async load(onProgress) {
    const names = Object.keys(MEGAKIT);
    const total = names.length + PACKS.length;
    let done = 0;
    const tick = () => { done++; onProgress?.(done / total); };

    await Promise.all(names.map((name) => new Promise((resolve, reject) => {
      const entry = MEGAKIT[name];
      const dir = entry.dir || 'megakit';
      loader.load(
        `./assets/models/${dir}/${encodeURIComponent(entry.file)}`,
        (gltf) => {
          this._prepare(gltf.scene, entry);
          this.models.set(name, gltf.scene);
          this.loaded++;
          tick();
          resolve();
        },
        undefined,
        (err) => reject(new Error(`模型加载失败：${name} (${entry.file}) — ${err?.message || err}`))
      );
    })));

    // 多模型素材包：一个 glb 内含若干独立节点，用 packKey:index 访问
    for (const pack of PACKS) {
      const gltf = await loader.loadAsync(`./assets/models/${pack.file}`);
      gltf.scene.updateMatrixWorld(true);
      const nodes = gltf.scene.children.slice();
      nodes.forEach((n) => this._prepare(n));
      this.packs.set(pack.key, nodes);
      tick();
    }
  }

  get(name) {
    const pack = /^([a-z]+):(\d+)$/.exec(name);
    if (pack) {
      const nodes = this.packs.get(pack[1]);
      const node = nodes?.[Number(pack[2])];
      if (!node) throw new Error(`缺少模型 ${name}`);
      return node;
    }
    const m = this.models.get(name);
    if (!m) throw new Error(`缺少模型 ${name}`);
    return m;
  }

  /**
   * 克隆一个模型实例。
   * tint: 颜色倍乘（做夜晚色调）；emissive: 自发光颜色；glow: 自发光强度
   */
  instance(name, { scale = 1, tint = null, emissive = null, glow = 1.2, castShadow = true, receiveShadow = true } = {}) {
    const src = this.get(name);
    const obj = src.clone(true);
    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      if (tint) o.material.color.multiply(tint);
      if (emissive) {
        o.material.emissive = new THREE.Color(emissive);
        o.material.emissiveIntensity = glow;
      }
      o.castShadow = castShadow;
      o.receiveShadow = receiveShadow;
    });
    // 与模型自带的归一化缩放相乘，不能覆盖
    if (Array.isArray(scale)) obj.scale.multiply(new THREE.Vector3(scale[0], scale[1], scale[2]));
    else if (scale !== 1) obj.scale.multiplyScalar(scale);
    return obj;
  }

  /* 返回模型原始包围盒尺寸 */
  size(name) {
    const box = new THREE.Box3().setFromObject(this.get(name));
    return box.getSize(new THREE.Vector3());
  }

  /* 把模型拆成 InstancedMesh 部件，便于大面积森林渲染 */
  instancedParts(name, count, tint) {
    const root = this.get(name);
    root.updateMatrixWorld(true);
    const parts = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      const mat = new THREE.MeshStandardMaterial({
        map: o.material.map || null,
        normalMap: o.material.normalMap || null,
        roughnessMap: o.material.roughnessMap || null,
        color: o.material.color.clone().multiply(tint || new THREE.Color(1, 1, 1)),
        roughness: 0.9,
        metalness: 0,
        side: o.material.side,
        transparent: !!o.material.transparent,
        alphaTest: o.material.alphaTest || 0
      });
      const im = new THREE.InstancedMesh(o.geometry, mat, count);
      im.castShadow = false;
      im.receiveShadow = true;
      parts.push({ mesh: im, localMatrix: o.matrixWorld.clone() });
    });
    return parts;
  }
}
