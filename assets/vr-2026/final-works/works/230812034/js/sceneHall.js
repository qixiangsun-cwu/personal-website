/* =====================================================
   真实展厅：加载 hall.glb / exhibits.glb，重建灯光
   glTF 坐标：Y 向上；Blender 的 (x, y, z) → (x, z, -y)
===================================================== */
import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import { EXHIBITS } from './exhibits.js';

// 版本号用于刷新浏览器缓存，模型更新后改一下即可
const MODEL_VER = '4';
const HALL_URL = `./models/_hall/hall.glb?v=${MODEL_VER}`;
const EXH_URL = `./models/_hall/exhibits.glb?v=${MODEL_VER}`;

/** 载入两个 glb，返回展厅与展品集合 */
export async function loadScene(scene, renderer, { onProgress } = {}) {
  const loader = new GLTFLoader();
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const report = (p, label) => onProgress && onProgress(p, label);

  report(0.05, '载入展厅');
  const hallGltf = await loader.loadAsync(HALL_URL, e => {
    if (e.lengthComputable) report(0.05 + 0.55 * (e.loaded / e.total), '载入展厅');
  });
  const hallRoot = hallGltf.scene;
  hallRoot.name = 'HallRoot';

  report(0.62, '载入展品');
  const exGltf = await loader.loadAsync(EXH_URL, e => {
    if (e.lengthComputable) report(0.62 + 0.3 * (e.loaded / e.total), '载入展品');
  });
  const exRoot = exGltf.scene;
  exRoot.name = 'ExhibitRoot';

  report(0.95, '整理场景');

  /* ---- 展厅材质整理 + 收集地板 ---- */
  const floorMeshes = [];
  hallRoot.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = false;
    o.receiveShadow = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      if (m.map) m.map.anisotropy = aniso;
      if (m.normalMap) m.normalMap.anisotropy = aniso;
      m.envMapIntensity = 0.55;      // 室内反射弱一点，避免塑料感
      // 展厅有许多薄板、单层墙片，法向朝向不统一；
      // 用单面渲染时背向相机的那一半会直接消失，表现为"墙上破洞、画不见了"。
      m.side = THREE.DoubleSide;
    }
    // 地板判定：材质名含 parquet/floor，或几何是贴地的水平薄板
    const mn = ((Array.isArray(o.material) ? o.material[0] : o.material)?.name || '').toLowerCase();
    const bb = new THREE.Box3().setFromObject(o);
    const thinFlat = bb.max.y < 0.35 && (bb.max.y - bb.min.y) < 0.4 &&
      (bb.max.x - bb.min.x) * (bb.max.z - bb.min.z) > 4;
    if (mn.includes('parquet') || mn.includes('floor') || thinFlat) {
      floorMeshes.push(o);
      o.receiveShadow = true;
    }
  });

  /* ---- 消除共面地板闪烁（z-fighting） ----
     模型里地面实际由三层几何叠在 y≈0 上：
       1) 合并网格里的原木地板（Material2007，5.9 万顶点，混着家具，不能整体挪）
       2) 覆盖整个展厅的拼花地板薄板（Material3014）
       3) 中庭石材台面（Material2002）
     三者顶点高度只差 0.01mm，深度值几乎相同，相机一动就逐像素互相遮住，
     视觉上就是地板"一闪一闪"。
     合并网格动不了，于是把独立薄板按面积从大到小各抬高 3mm：
     大片拼花园在下、中庭台面在上，层次确定后不再打架。台阶只有 3mm，肉眼无感。 */
  const plates = [];
  hallRoot.traverse(o => {
    if (!o.isMesh) return;
    const bb = new THREE.Box3().setFromObject(o);
    const h = bb.max.y - bb.min.y;
    const area = (bb.max.x - bb.min.x) * (bb.max.z - bb.min.z);
    // 严格条件：真正的单片水平板，且贴在 y=0 地面高度附近
    if (h < 0.02 && Math.abs(bb.max.y) < 0.02 && area > 1.5) plates.push({ o, area });
  });
  plates.sort((a, b) => b.area - a.area);
  plates.forEach((p, i) => { p.o.position.y += 0.003 * (i + 1); });
  if (plates.length) {
    console.info('[展厅] 共面地板分层处理：%d 片，抬高 %s m',
      plates.length, plates.map((p, i) => (0.003 * (i + 1)).toFixed(3)).join(' / '));
  }

  /* ---- 展品：按节点名绑定档案 ---- */
  const exhibits = new Map();   // exhibitIndex -> Object3D
  // three.js 的 GLTFLoader 会 sanitize 节点名：直接删掉 "." 等字符
  // （Mesh_0.001 → Mesh_0001），所以只保留字母数字来比对。
  const norm = s => (s || '').replace(/[^0-9a-zA-Z\u4e00-\u9fa5]/g, '');
  const indexByNode = new Map(EXHIBITS.map((e, i) => [norm(e.node), i]));
  const unknown = [];
  const leftovers = [];

  function bindExhibit(child, idx) {
    child.userData.exhibitIndex = idx;
    child.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = false;
      o.receiveShadow = false;
      o.userData.exhibitIndex = idx;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        if (m.map) m.map.anisotropy = aniso;
        m.envMapIntensity = 1.25;   // 釉面要亮，才能反射出展厅光
        if (m.isMeshStandardMaterial) {
          // 青花是釉下彩，表面是玻璃质釉层
          m.roughness = Math.min(m.roughness ?? 0.5, 0.22);
          m.metalness = 0.0;
        }
      }
    });

    const box = new THREE.Box3().setFromObject(child);
    child.userData.worldBox = box;
    child.userData.center = box.getCenter(new THREE.Vector3());
    // 包围球半径：VR 里视线不一定正中器物，选中判定要用它做容差
    child.userData.radius = box.getSize(new THREE.Vector3()).length() * 0.5;
    exhibits.set(idx, child);
  }

  // 第一轮：按节点名
  // 顶层子节点即每件展品（Blender 每个对象导出为一个 node）
  const candidates = [];
  for (const child of [...exRoot.children]) {
    const idx = indexByNode.get(norm(child.name));
    if (idx === undefined) { candidates.push(child); continue; }
    bindExhibit(child, idx);
  }

  // 第二轮：名字对不上时，用 glb 里的世界位置兜底
  for (const child of candidates) {
    const box = new THREE.Box3().setFromObject(child);
    const c = box.getCenter(new THREE.Vector3());
    let best = -1, bestD = Infinity;
    EXHIBITS.forEach((def, i) => {
      if (exhibits.has(i)) return;
      const d = Math.hypot(c.x - def.pos[0], c.z - def.pos[1]);
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best >= 0 && bestD < 1.5) {
      bindExhibit(child, best);
      console.info('[展厅] 节点 %s 按位置兜底匹配到「%s」(距离 %.2fm)',
        child.name, EXHIBITS[best].name, bestD);
    } else {
      unknown.push(child.name);
    }
  }

  if (unknown.length) console.warn('[展厅] 未匹配档案的展品节点：', unknown);

  scene.add(hallRoot);
  scene.add(exRoot);

  return { hallRoot, exRoot, exhibits, floorMeshes };
}

/** 展厅灯光：天光 + 一盏主光 + 展品重点补光 */
export function setupLighting(scene, renderer, { shadows = true } = {}) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.72;

  scene.background = new THREE.Color(0x0a0c10);

  // 天光：白墙 + 天窗的漫射
  const hemi = new THREE.HemisphereLight(0xf2f6ff, 0xc4b298, 1.05);
  scene.add(hemi);

  // 全局补一点底光，压掉背光面的死黑
  const amb = new THREE.AmbientLight(0xdfe6f2, 0.30);
  scene.add(amb);

  // 主光：模拟顶部天窗，斜向下
  const key = new THREE.DirectionalLight(0xfff6e8, 1.35);
  key.position.set(9, 16, 7);
  key.target.position.set(-2, 0, -2);
  if (shadows) {
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.near = 1; sc.far = 46;
    sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22;
    key.shadow.bias = -0.0008;
    key.shadow.normalBias = 0.03;
  }
  scene.add(key);
  scene.add(key.target);

  // 反向补光，压掉背面的死黑
  const fill = new THREE.DirectionalLight(0xdce6f8, 0.35);
  fill.position.set(-12, 8, -10);
  scene.add(fill);

  return { env, hemi, key, fill, pmrem };
}

/** 每件展品底部加一片软阴影（比实时阴影便宜得多） */
export function addContactShadow(scene, exhibits) {
  const size = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.42)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.16)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;

  const group = new THREE.Group();
  group.name = 'ContactShadows';
  exhibits.forEach((obj) => {
    const box = obj.userData.worldBox || new THREE.Box3().setFromObject(obj);
    const w = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
    const geo = new THREE.PlaneGeometry(w * 1.7, w * 1.7);
    const mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false,
      opacity: 0.85, toneMapped: false
    });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(
      (box.min.x + box.max.x) / 2,
      box.min.y + 0.004,
      (box.min.z + box.max.z) / 2
    );
    m.renderOrder = 2;
    group.add(m);
  });
  scene.add(group);
  return group;
}
