/* =====================================================
   青花 · 瓷光 —— WebXR 3D 展厅（虚拟现实技术 结课大作业）
   展厅与展品来自 hall_qinghua.blend 导出的 glb
   桌面：鼠标环视 / WASD 漫游　头显：手柄射线选中 + 扳机传送
===================================================== */
import * as THREE from '../vendor/three.module.js';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { makeInfoPanel } from './labels.js';
import { setupXR } from './xr.js?v=7';
import { EXHIBITS } from './exhibits.js';
import { loadScene, setupLighting, addContactShadow } from './sceneHall.js?v=8';

/* ---------------- 基础 ---------------- */
console.info('[展厅] 构建 2026-11-25 · WebXR v8（地板分层）');

const QS = new URLSearchParams(location.search);
const LOW = QS.has('low');

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: !LOW, powerPreference: 'high-performance'
});
renderer.setPixelRatio(LOW ? 1 : Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = !LOW;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0c10);

const rig = new THREE.Group();
scene.add(rig);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.05, 120);
camera.position.set(0, 1.62, 5);
rig.add(camera);

const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

/* ---------------- 运行状态 ---------------- */
let hallRoot = null;
let exhibits = new Map();       // index -> Object3D
let floorMeshes = [];
let selectables = [];
let xr = null;
let controls = null;
let lightRig = null;
let contactShadow = null;

/* ---------------- 加载遮罩 ---------------- */
const loaderEl = document.getElementById('loader');
const barEl = document.getElementById('bar');
const loadTxt = document.getElementById('loadTxt');
function setProgress(p, label) {
  if (barEl) barEl.style.width = Math.round(p * 100) + '%';
  if (loadTxt && label) loadTxt.textContent = label + ' ' + Math.round(p * 100) + '%';
}

/* ---------------- 信息面板 ---------------- */
const panelCache = {};
let panel = null;

/**
 * 档案面板：钉在「展品侧边」而不是挡在展品前面。
 * 用展品自身的位置/尺寸算锚点，沿屏幕左方向让开「展品半宽 + 间隙」，
 * 尺寸随距离自适应，近看小、远看大，观感一致又不遮展品。
 */
function showPanel(i) {
  hidePanel();
  const def = EXHIBITS[i];
  if (!def) return;
  if (!panelCache[i]) panelCache[i] = makeInfoPanel(def, aniso);
  panel = panelCache[i];
  // 记下当前面板属于哪件展品，VR 里再按一次扳机可据此开关
  panel.userData.idx = i;

  // 头显里：档案直接浮在视线右前方，任何站位都看得清（不受展台遮挡）
  if (renderer.xr.isPresenting) {
    placePanelVR();
    scene.add(panel);
    panel.userData.open = true;
    return;
  }

  const camPos = new THREE.Vector3();
  camera.getWorldPosition(camPos);

  // 锚点 = 展品中心（没有展品对象时退化为视线正前方）
  const anchor = new THREE.Vector3();
  let halfW = 0.45, anchorY = null;
  const obj = exhibits.get(i);
  if (obj) {
    const box = obj.userData.worldBox || new THREE.Box3().setFromObject(obj);
    box.getCenter(anchor);
    halfW = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 0.5;
    anchorY = box.min.y + (box.max.y - box.min.y) * 0.46;
  } else {
    camera.getWorldDirection(anchor);
    anchor.multiplyScalar(2.2).add(camPos);
  }

  const dir = new THREE.Vector3().subVectors(anchor, camPos);
  const dist = Math.max(0.9, dir.length());
  dir.y = 0;
  if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
  dir.normalize();
  const left = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();

  // 尺寸自适应（1.5m 宽的画布，0.30·距离 时观感约 26°）
  const s = THREE.MathUtils.clamp(dist * 0.30, 0.44, 1.02);
  const panelHalf = 1.5 * s * 0.5;
  const gap = halfW + 0.26 + panelHalf;

  // 左右两侧挑一边：避开旁边的展品（墙边几件挨得近，硬放左边会被挡住）
  const side = pickPanelSide(i, anchor, left, gap);

  panel.position.copy(anchor).addScaledVector(left, gap * side).addScaledVector(dir, -0.18);

  // 高度：对齐观众视线稍上一点。矮器皿（碗、杯）如果按自身高度居中，
  // 面板下缘会落到展台家具（围椅靠背、沙发）后面被挡住，所以只抬不降。
  const eyeLevel = camPos.y + 0.28;
  panel.position.y = anchorY !== null
    ? Math.max(anchorY, eyeLevel)
    : Math.max(1.25, camPos.y - 0.06);
  panel.scale.setScalar(s);

  scene.add(panel);
  panel.lookAt(camPos.x, panel.position.y, camPos.z);
  panel.userData.open = true;
  // 桌面端按正常深度绘制，避免面板"穿"到墙外
  panel.traverse(o => {
    if (o.isMesh && o.material && o.material.map) {
      o.material.depthTest = true;
      o.renderOrder = 0;
    }
  });
  document.getElementById('detail')?.classList.add('show');
}

/** 头显里：档案板浮在视线右前方约 1.3 m，正视读者，不被场景遮挡 */
function placePanelVR() {
  const head = camera.getWorldPosition(new THREE.Vector3());
  const dir = camera.getWorldDirection(new THREE.Vector3());
  dir.y = 0;
  if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
  dir.normalize();
  const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();

  // 放在视线右下方：面板左边缘离视线中心留出约 5°，避免读档案时
  // 视线中心刚好擦到面板、把背后的展品挡住（那会让高亮忽有忽无）。
  panel.position.copy(head)
    .addScaledVector(dir, 1.25)
    .addScaledVector(right, 0.47);
  panel.position.y = head.y - 0.11;
  panel.scale.setScalar(0.58);
  panel.lookAt(head);

  panel.traverse(o => {
    if (o.isMesh && o.material && o.material.map) {
      o.material.depthTest = false;
      o.renderOrder = 1200;
    }
  });
}

/**
 * 面板该放左边还是右边：+1 = 屏幕左、-1 = 屏幕右。
 * 用「别的展品离面板落点有多近」打分，近的算遮挡；屏幕右侧有目录浮层，稍作惩罚。
 */
function pickPanelSide(selfIdx, anchor, left, gap) {
  let best = 1, bestPen = Infinity;
  for (const sgn of [1, -1]) {
    const p = anchor.clone().addScaledVector(left, gap * sgn);
    let pen = sgn < 0 ? 0.40 : 0;
    for (const [j, o] of exhibits) {
      if (j === selfIdx) continue;
      const b = o.userData.worldBox;
      if (!b) continue;
      const c2 = b.getCenter(new THREE.Vector3());
      const r = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * 0.5;
      const d = Math.hypot(c2.x - p.x, c2.z - p.z);
      const need = r + 0.55;
      if (d < need) pen += (need - d) * 2.5;
    }
    if (pen < bestPen) { bestPen = pen; best = sgn; }
  }
  return best;
}

function hidePanel() {
  if (panel && panel.parent) panel.parent.remove(panel);
  panel = null;
  document.getElementById('detail')?.classList.remove('show');
}

/* ---------------- 启动 ---------------- */

/**
 * 初始机位（按验收调好的）：
 * 站在西端红墙前、长轴中线上，向东看——
 * 中央展岛正对镜头，天球瓶立在沙发靠背之上，两侧画廊对称收进。
 * 视线抬高到 2.0m，既能让瓶身完整露出，也能带出一层环廊的纵深。
 * 站位 14.4→16.2→17.4 连续后退，方向不变，把大厅纵深拉得更开。
 */
function startPose() {
  const c = scene.userData.hallCenter || new THREE.Vector3(0, 0, 0);
  const bb = scene.userData.hallBox;
  // 退到西墙前，但留 1.1m 余量，别把相机塞进墙里
  let px = c.x - 17.4;
  if (bb) px = Math.max(px, bb.min.x + 1.1);
  return {
    pos: new THREE.Vector3(px, 2.00, c.z),
    target: new THREE.Vector3(c.x - 4.4, 1.78, c.z)
  };
}

async function boot() {
  setProgress(0.02, '准备中');

  const res = await loadScene(scene, renderer, { onProgress: setProgress });
  hallRoot = res.hallRoot;
  exhibits = res.exhibits;
  floorMeshes = res.floorMeshes;
  selectables = [...exhibits.values()];

  setProgress(0.96, '布置灯光');
  lightRig = setupLighting(scene, renderer, { shadows: !LOW });
  contactShadow = addContactShadow(scene, exhibits);

  // 展厅中心与初始站位
  const bb = new THREE.Box3().setFromObject(hallRoot);
  const c = bb.getCenter(new THREE.Vector3());
  const size = bb.getSize(new THREE.Vector3());
  scene.userData.hallBox = bb;
  scene.userData.hallCenter = c;

  // 可行走范围：以地板实际范围为准，向内收 0.6m。
  // 建筑包围盒包含墙体厚度、门廊、外部装饰，用它当限位会让人走出厅外。
  const walk = new THREE.Box3();
  if (floorMeshes.length) {
    floorMeshes.forEach(f => walk.expandByObject(f));
    const inner = 0.6;
    walk.min.x += inner; walk.max.x -= inner;
    walk.min.z += inner; walk.max.z -= inner;
  } else {
    walk.copy(bb);
  }
  scene.userData.walkBox = walk;

  // 地面高度：VR 里传送落点、落点环都以它为基准。
  // 取"最低的那层地面"，避免二层环廊的地板把基准抬高。
  scene.userData.floorY = floorMeshes.length
    ? Math.min(...floorMeshes.map(f => new THREE.Box3().setFromObject(f).max.y))
    : 0;

  // 初始机位：站在展厅长轴中线上、东端深红墙面身后的开阔处，沿长轴往里看
  const st = startPose();
  camera.position.copy(st.pos);
  rig.position.set(0, 0, 0);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(st.target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 0.8;
  // 初始机位距离注视点约 13m，上限必须大于它，否则一进页面就被拉近；
  // 真正的“不许走出展厅”由每帧 clampToWalk 兜底。
  controls.maxDistance = 14;
  controls.minPolarAngle = 0.28;
  controls.maxPolarAngle = Math.PI * 0.54;
  controls.enablePan = false;
  controls.update();

  // 调试/展示用：?cam=x,z,tx,ty,tz 指定相机与注视点
  if (QS.has('cam')) {
    const v = QS.get('cam').split(',').map(Number);
    if (v.length >= 5 && v.every(n => !isNaN(n))) {
      camera.position.set(v[0], 1.62, v[1]);
      controls.target.set(v[2], v[3], v[4]);
      controls.update();
    }
  }

  xr = setupXR({
    renderer, scene, rig, camera,
    getSelectables: () => selectables,
    getFloorTargets: () => floorMeshes,
    getWalkBox: () => scene.userData.walkBox,
    getFloorY: () => scene.userData.floorY || 0,
    getOverlay: () => panel,
    onSelect: (i) => showPanel(i),
    onBackground: () => hidePanel(),
    debug: QS.has('xrdebug')
  });

  buildExhibitList();
  initVRButton();
  showIdleHint();

  setProgress(1, '完成');
  setTimeout(() => {
    if (loaderEl) {
      loaderEl.style.opacity = '0';
      setTimeout(() => loaderEl.remove(), 900);
    }
  }, 260);

  console.info(
    '[展厅] 已加载：展品 %d 件，地板网格 %d 个，展厅尺寸 %.1f×%.1f m',
    exhibits.size, floorMeshes.length, size.x, size.z
  );

  // 地板包围盒（决定 VR 传送范围）
  if (floorMeshes.length) {
    const fb = new THREE.Box3();
    for (const f of floorMeshes) fb.expandByObject(f);
    console.info('[展厅] 地板范围 x[%.2f, %.2f] z[%.2f, %.2f]',
      fb.min.x, fb.max.x, fb.min.z, fb.max.z);
    scene.userData.floorBox = fb;
  }

  window.__qh = {
    renderer, scene, camera, rig, controls, xr, hallRoot, exhibits, floorMeshes,
    showPanel, hidePanel, lightRig, contactShadow, focusExhibit,
    /** 调试用：从任意点沿方向投射，返回前 3 个命中 */
    cast(o, d, far = 40, ignore = null) {
      const org = new THREE.Vector3(...o);
      const dir = new THREE.Vector3(...d).normalize();
      _ray.set(org, dir);
      _ray.far = far;
      const hits = _ray.intersectObject(hallRoot, true);
      const out = [];
      for (const h of hits) {
        if (ignore && (h.object === ignore || h.object.parent === ignore)) continue;
        out.push({
          obj: h.object.name,
          mat: h.object.material?.name,
          d: +h.distance.toFixed(2),
          p: [+h.point.x.toFixed(2), +h.point.y.toFixed(2), +h.point.z.toFixed(2)]
        });
        if (out.length >= 3) break;
      }
      return out;
    },
    /** 调试用：从屏幕像素反投射，返回命中的对象/材质/世界坐标 */
    pick(px, py) {
      _m.set((px / window.innerWidth) * 2 - 1, -(py / window.innerHeight) * 2 + 1);
      _ray.setFromCamera(_m, camera);
      const hits = _ray.intersectObject(hallRoot, true);
      return hits.slice(0, 4).map(h => ({
        obj: h.object.name,
        mat: h.object.material?.name,
        p: [+h.point.x.toFixed(2), +h.point.y.toFixed(2), +h.point.z.toFixed(2)],
        d: +h.distance.toFixed(2)
      }));
    }
  };

  startLoop();
}

/* ---------------- 展品列表 ---------------- */
function buildExhibitList() {
  const listEl = document.getElementById('list');
  if (!listEl) return;
  listEl.innerHTML = '';
  EXHIBITS.forEach((def, i) => {
    const b = document.createElement('button');
    b.className = 'item';
    b.innerHTML = `<span class="idx">${String(i + 1).padStart(2, '0')}</span>
      <span class="nm">${def.shortName || def.name}</span>
      <span class="era">${def.era}</span>`;
    b.onclick = () => focusExhibit(i);
    listEl.appendChild(b);
  });
}

/** 桌面端"看展"：站到展品正面，正对着看 */
function focusExhibit(i) {
  const def = EXHIBITS[i];
  const obj = exhibits.get(i);
  if (!def || !obj) return;

  const box = obj.userData.worldBox || new THREE.Box3().setFromObject(obj);
  const c = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());

  // 正面方向：用档案里写死的 face，保证是"正对"而不是从厅心方向的斜看
  let face = def.face
    ? new THREE.Vector3(def.face[0], def.face[1], def.face[2])
    : null;
  if (!face) {
    const hallC = scene.userData.hallCenter;
    face = new THREE.Vector3(hallC.x - c.x, 0, hallC.z - c.z);
  }
  face.y = 0;
  if (face.lengthSq() < 1e-6) face.set(0, 0, 1);
  face.normalize();

  // 距离按展品尺寸走：小杯近看、大瓶退远，画面里占的比例一致；
  // 起点 +0.9m 给展台留出一点呼吸位，低矮器皿才不会被围椅/背板顶住
  const wide = Math.max(size.x, size.z);
  const dist = THREE.MathUtils.clamp(wide * 1.8 + 0.9, 1.5, 5.5);

  // 站高：略高于展品中心，视线近乎水平又刚好能越过展台家具
  const eyeY = Math.max(1.62, c.y + 0.10);

  const np = new THREE.Vector3(c.x + face.x * dist, eyeY, c.z + face.z * dist);
  // 别穿墙：夹在地板范围内
  clampToWalk(np);

  scene.userData.tourOn = false;
  document.getElementById('btnTour')?.classList.remove('on');
  camera.position.copy(np);
  controls.target.set(c.x, c.y, c.z);
  controls.update();
  showPanel(i);
}

/* ---------------- VR 按钮 ---------------- */
const btnVR = document.getElementById('btnVR');
async function initVRButton() {
  if (!btnVR) return;
  if (!navigator.xr) {
    btnVR.textContent = '当前浏览器不支持 WebXR';
    btnVR.classList.add('disabled');
    return;
  }
  let ok = false;
  try { ok = await navigator.xr.isSessionSupported('immersive-vr'); } catch (e) { ok = false; }
  if (!ok) {
    btnVR.textContent = '未检测到 VR 设备';
    btnVR.classList.add('disabled');
    btnVR.title = '需要在头显浏览器中通过 http(s) 打开，且设备支持沉浸式 VR';
    return;
  }
  btnVR.textContent = '进入 VR';
  btnVR.classList.add('ready');
  btnVR.onclick = enterVR;
}

async function enterVR() {
  if (!navigator.xr) return;
  try {
    const session = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking']
    });
    await renderer.xr.setSession(session);

    if (controls) controls.enabled = false;
    hidePanel();
    scene.userData.tourOn = false;
    document.getElementById('btnTour')?.classList.remove('on');

    // 把角色放到桌面相机所在的水平位置，头显接管视线
    const camPos = new THREE.Vector3();
    camera.getWorldPosition(camPos);
    rig.position.set(camPos.x, 0, camPos.z);
    rig.rotation.set(0, 0, 0);
    const wb = scene.userData.walkBox;
    if (wb) {
      rig.position.x = THREE.MathUtils.clamp(rig.position.x, wb.min.x, wb.max.x);
      rig.position.z = THREE.MathUtils.clamp(rig.position.z, wb.min.z, wb.max.z);
    }

    // 头显的朝向由人站的方向决定，和桌面视角无关；
    // 把角色整体转一下，让用户一进来就面朝展厅中心，不会对着一堵墙。
    const hc = scene.userData.hallCenter;
    if (hc) {
      const dx = hc.x - rig.position.x;
      const dz = hc.z - rig.position.z;
      if (dx * dx + dz * dz > 0.01) rig.rotation.y = Math.atan2(-dx, -dz);
    }
    camera.position.set(0, 1.62, 0);
    camera.rotation.set(0, 0, 0);

    session.addEventListener('end', () => {
      if (controls) controls.enabled = true;
      hidePanel();

      // 退出后把"人"留在原地，朝向沿用头显最后看的方向
      const fwd = new THREE.Vector3(0, 0, -1)
        .applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
      fwd.y = 0;
      if (fwd.lengthSq() < 1e-6) fwd.set(-1, 0, 0);
      fwd.normalize();

      const p = new THREE.Vector3();
      rig.getWorldPosition(p);
      rig.position.set(0, 0, 0);
      rig.rotation.set(0, 0, 0);

      camera.position.set(p.x, 1.62, p.z);
      controls.target.copy(camera.position).addScaledVector(fwd, 4).setY(1.6);
      controls.update();
    });
  } catch (err) {
    console.error(err);
    toast('进入 VR 失败：' + (err.message || err) +
      '（需通过 http(s) 打开，且头显支持 WebXR）');
  }
}

renderer.xr.addEventListener('sessionstart', () => {
  document.body.classList.add('in-xr');
  // 头显里阴影开销翻倍，直接关掉，靠地面接触阴影撑住体积感
  renderer.shadowMap.enabled = false;
  scene.traverse(o => {
    if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; }
  });
  if (lightRig?.key) lightRig.key.castShadow = false;
  // 注视点渲染：视野边缘降分辨率，一体机提帧最有效的一招
  try { renderer.xr.setFoveation(0.55); } catch (e) { /* 部分设备不支持 */ }
  hidePanel();
});
renderer.xr.addEventListener('sessionend', () => {
  document.body.classList.remove('in-xr');
  renderer.shadowMap.enabled = !LOW;
  if (lightRig?.key) lightRig.key.castShadow = !LOW;
  if (floorMeshes.length) floorMeshes.forEach(f => { f.receiveShadow = true; });
});

/* ---------------- 桌面端漫游 ---------------- */
const keys = {};
window.addEventListener('keydown', e => { keys[e.code] = true; });
window.addEventListener('keyup', e => { keys[e.code] = false; });

/* ---------------- 行走范围限制 ---------------- */
/** 把点夹在展厅地板范围内；返回是否发生了修正 */
function clampToWalk(v) {
  const wb = scene.userData.walkBox;
  if (!wb) return false;
  const nx = THREE.MathUtils.clamp(v.x, wb.min.x, wb.max.x);
  const nz = THREE.MathUtils.clamp(v.z, wb.min.z, wb.max.z);
  if (nx === v.x && nz === v.z) return false;
  v.x = nx; v.z = nz;
  return true;
}

function updateDesktop(dt) {
  if (renderer.xr.isPresenting || !controls) return;

  // 自动导览：绕展厅中心缓行
  if (scene.userData.tourOn) {
    const c = scene.userData.hallCenter;
    scene.userData.tourAngle = (scene.userData.tourAngle || 0) + dt * 0.13;
    const a = scene.userData.tourAngle;
    const wb = scene.userData.walkBox;
    const rad = Math.min(5.0, (wb.max.z - wb.min.z) * 0.3, (wb.max.x - wb.min.x) * 0.3);
    camera.position.set(
      c.x + Math.sin(a) * rad,
      1.7,
      c.z + Math.cos(a) * rad
    );
    clampToWalk(camera.position);
    controls.target.copy(c).setY(1.45);
    controls.update();
    return;
  }

  if (!(keys['KeyW'] || keys['KeyS'] || keys['KeyA'] || keys['KeyD'])) return;

  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  dir.y = 0;
  if (dir.lengthSq() < 1e-6) return;
  dir.normalize();
  const right = new THREE.Vector3().crossVectors(camera.up, dir).normalize();

  const move = new THREE.Vector3();
  if (keys['KeyW']) move.add(dir);
  if (keys['KeyS']) move.sub(dir);
  if (keys['KeyA']) move.add(right);
  if (keys['KeyD']) move.sub(right);
  if (move.lengthSq() === 0) return;

  const speed = (keys['ShiftLeft'] ? 6.0 : 3.4) * dt;
  move.normalize().multiplyScalar(speed);

  // 限制在地板范围内（不会走出展厅）
  const np = camera.position.clone().add(move);
  clampToWalk(np);
  np.y = camera.position.y;

  const delta = np.clone().sub(camera.position);
  camera.position.copy(np);
  controls.target.add(delta);
}

/* ---------------- 点击选中 ---------------- */
const _ray = new THREE.Raycaster();
const _m = new THREE.Vector2();
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (renderer.xr.isPresenting || !selectables.length) return;
  _m.set(
    (e.clientX / window.innerWidth) * 2 - 1,
    -(e.clientY / window.innerHeight) * 2 + 1
  );
  _ray.setFromCamera(_m, camera);
  const hits = _ray.intersectObjects(selectables, true);
  if (hits.length) {
    let o = hits[0].object;
    while (o && o.userData.exhibitIndex === undefined) o = o.parent;
    if (o) { showPanel(o.userData.exhibitIndex); return; }
  }
  hidePanel();
});

/* ---------------- 循环 ---------------- */
const clock = new THREE.Clock();
const _camPos = new THREE.Vector3();
let fpsAcc = 0, fpsCount = 0;

function startLoop() {
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);

    updateDesktop(dt);
    // 头显里不要动 OrbitControls：它会覆盖头显姿态，表现为画面被拽、眩晕
    if (controls && !renderer.xr.isPresenting) {
      controls.update();
      // 兜底：环绕/缩放也可能把相机推出墙外，每帧夹回地板范围。
      // 只收相机不动 target——OrbitControls 每帧按"相机-target"重算半径，
      // 相机被夹回后半径自然缩小，视线方向保持不变。
      clampToWalk(camera.position);
    }
    if (xr) xr.tick(dt);

    // 面板朝向：桌面端保持竖直，头显里整块转向头部
    if (panel && panel.parent) {
      camera.getWorldPosition(_camPos);
      if (renderer.xr.isPresenting) panel.lookAt(_camPos);
      else panel.lookAt(_camPos.x, panel.position.y, _camPos.z);
    }

    renderer.render(scene, camera);

    fpsAcc += dt; fpsCount++;
    if (fpsAcc > 0.5) {
      const el = document.getElementById('fps');
      if (el) el.textContent = Math.round(fpsCount / fpsAcc) + ' FPS';
      fpsAcc = 0; fpsCount = 0;
    }
  });
}

/* ---------------- 尺寸 ---------------- */
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ---------------- 小工具 ---------------- */
let toastTimer = 0;
function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

function showIdleHint() {
  const tip = document.getElementById('hint');
  if (tip) tip.classList.add('show');
}

document.getElementById('btnReset')?.addEventListener('click', () => {
  if (!scene.userData.hallCenter) return;
  scene.userData.tourOn = false;
  document.getElementById('btnTour')?.classList.remove('on');
  const st = startPose();
  camera.position.copy(st.pos);
  controls.target.copy(st.target);
  controls.update();
  hidePanel();
});

document.getElementById('btnHelp')?.addEventListener('click', () => {
  document.getElementById('help')?.classList.toggle('open');
});

document.getElementById('btnTour')?.addEventListener('click', () => {
  scene.userData.tourOn = !scene.userData.tourOn;
  if (scene.userData.tourOn) {
    // 以当前相机方位角作为起点，避免跳变
    const c = scene.userData.hallCenter;
    const dx = camera.position.x - c.x;
    const dz = camera.position.z - c.z;
    scene.userData.tourAngle = Math.atan2(dx, dz);
    hidePanel();
  }
  document.getElementById('btnTour')?.classList.toggle('on', !!scene.userData.tourOn);
});

/* 地址栏：?low 低性能 / ?e=2 直接看第 2 件 */
if (QS.has('e')) {
  const n = parseInt(QS.get('e'), 10);
  if (!isNaN(n) && n >= 1 && n <= EXHIBITS.length) {
    setTimeout(() => focusExhibit(n - 1), 1200);
  }
}

boot().catch(err => {
  console.error(err);
  if (loadTxt) loadTxt.textContent = '加载失败：' + (err.message || err);
  if (loaderEl) loaderEl.style.color = '#ffb4a8';
});
