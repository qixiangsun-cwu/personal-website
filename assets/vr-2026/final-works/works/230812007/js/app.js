/**
 * app.js —— 云境 · 三维资产虚拟展厅 主程序
 * 功能：场景初始化 / 模型加载与归一化 / 16 种交互方式 / 后处理 / WebXR
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { EXHIBITS, ZONES, CAM_PRESETS } from './data.js';
import { buildHall, makePedestal } from './hall.js';

const $ = (s) => document.querySelector(s);

/* 每个展台的平面坐标 */
const PEDESTAL_POS = {
  chair: [0, 0],
  dragon: [-12, -12],
  robot: [12, -12],
  horse: [-12, 12],
  tokyo: [12, 12]
};

const state = {
  mode: 'free',
  hovered: null,
  selected: null,
  teleport: false,
  gaze: false,
  voice: false,
  dragging: false,
  favorites: JSON.parse(localStorage.getItem('vr_gallery_fav') || '[]'),
  ready: false,
  anim: { autoRotate: false },
  settings: { exposure: 1.18, ambient: 0.6, spot: true, bloom: true, audio: true }
};

const items = [];       // 展品运行时数据
const pickTargets = []; // 射线拾取对象
let flight = null;      // 相机飞行插值

/* ============================================================
 * 1. 渲染器 / 场景 / 相机
 * ==========================================================*/
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = state.settings.exposure;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.xr.enabled = true;
$('#stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05070c);
scene.fog = new THREE.FogExp2(0x05070c, 0.0085);

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 400);
camera.position.set(0, 9, 30);

/* 环境贴图：用 RoomEnvironment 实时烘焙，给 PBR 材质提供反射信息 */
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

/* CSS2D 标签层 */
const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(window.innerWidth, window.innerHeight);
labelRenderer.domElement.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:10';
document.body.appendChild(labelRenderer.domElement);

/* ============================================================
 * 2. 相机控制：自由环视 / 第一人称 / 展品特写
 * ==========================================================*/
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.8, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 2.5;
controls.maxDistance = 34;
controls.maxPolarAngle = Math.PI * 0.495;
controls.update();

const plc = new PointerLockControls(camera, renderer.domElement);

/* ============================================================
 * 3. 后处理：泛光
 * ==========================================================*/
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.22, 0.85, 0.95);
composer.addPass(bloom);
composer.addPass(new OutputPass());

/* ============================================================
 * 4. 展厅建筑
 * ==========================================================*/
const hall = buildHall(scene);

/* ============================================================
 * 5. 模型加载与归一化
 * ==========================================================*/
const manager = new THREE.LoadingManager();
manager.onProgress = (url, loaded, total) => {
  const p = Math.round((loaded / total) * 100);
  $('#ld-fill').style.width = p + '%';
  $('#ld-text').textContent = `正在加载模型资产 ${loaded}/${total}…`;
};
const loader = new GLTFLoader(manager);
const draco = new DRACOLoader();
draco.setDecoderPath('libs/addons/libs/draco/gltf/');
loader.setDRACOLoader(draco);

function countGeometry(obj) {
  let tris = 0, verts = 0, mats = new Set();
  obj.traverse((o) => {
    if (o.isMesh && o.geometry) {
      const g = o.geometry;
      tris += g.index ? g.index.count / 3 : (g.attributes.position?.count || 0) / 3;
      verts += g.attributes.position?.count || 0;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m && mats.add(m.uuid));
    }
  });
  return { tris: Math.round(tris), verts, mats: mats.size };
}

function loadExhibit(ex) {
  return new Promise((resolve) => {
    loader.load(
      `assets/models/${ex.file}`,
      (gltf) => {
        const obj = gltf.scene;
        obj.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
            if (o.material) o.material.envMapIntensity = 1.15;
            /* 部分资产自带背景幕布/地面/异常尺寸网格，展示时隐藏以免干扰展台效果 */
            if (/backdrop|cloth_backdrop|ground/i.test(o.name)) o.visible = false;
            if (ex.ignore && ex.ignore.test(o.name)) o.visible = false;
          }
        });

        /* —— 按包围盒归一化，保证不同来源模型比例一致（只统计可见网格） —— */
        obj.updateMatrixWorld(true);
        /* precise=true 时按实际顶点计算包围盒，个别形变目标资产的几何包围盒会明显偏大 */
        const box = new THREE.Box3().setFromObject(obj, !!ex.precise);
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        obj.scale.setScalar(ex.size / maxDim);
        obj.updateMatrixWorld(true);
        const box2 = new THREE.Box3().setFromObject(obj, !!ex.precise);
        obj.position.y -= box2.min.y;      // 底面贴合展台顶面

        const [px, pz] = PEDESTAL_POS[ex.id];
        const ped = makePedestal(scene, px, pz, ex.radius, ex.pedestal, ZONES[ex.zone].color);

        const group = new THREE.Group();
        group.position.set(px, ped.top, pz);
        if (ex.faceCenter) group.rotation.y = Math.atan2(-px, -pz);
        group.userData.exhibitId = ex.id;
        group.add(obj);
        scene.add(group);

        /* —— 动画 —— */
        /* 个别资产的动画轨道里烘焙了大范围位移（如 Parrot 的盘旋飞行），
           直接播放会让模型飞离展台；此处剔除位移轨道，只保留原地动作。 */
        if (ex.stripPosition) {
          gltf.animations.forEach((clip) => {
            clip.tracks = clip.tracks.filter((t) => !/\.position$/.test(t.name));
          });
        }
        const mixer = new THREE.AnimationMixer(obj);
        const actions = gltf.animations.map((clip) => {
          const a = mixer.clipAction(clip);
          a.clampWhenFinished = false;
          return a;
        });
        if (actions.length && ex.animate !== false) {
          actions[0].play();
        } else if (ex.animate === false) {
          /* 定格展示：把形变目标权重清零，回到模型基础姿态，避免默认权重把模型推到远处 */
          obj.traverse((o) => {
            if (o.isMesh && o.morphTargetInfluences) o.morphTargetInfluences.fill(0);
          });
        }

        const geo = countGeometry(obj);
        const item = {
          ex, group, obj, mixer, actions,
          clips: gltf.animations.map((c) => c.name),
          ring: ped.ring,
          tris: geo.tris, verts: geo.verts, mats: geo.mats,
          baseY: ped.top,
          sound: null
        };
        items.push(item);
        pickTargets.push(group);

        /* —— 空间音频 —— */
        try {
          const sound = new THREE.PositionalAudio(listener);
          sound.setBuffer(makeChime());
          sound.setRefDistance(3.2);
          sound.setRolloffFactor(1.35);
          sound.setLoop(true);
          sound.setVolume(0.55);
          group.add(sound);
          item.sound = sound;
        } catch (e) { /* 音频不可用时静默降级 */ }

        $('#p-models').textContent = `${items.length} / ${EXHIBITS.length}`;
        resolve(item);
      },
      undefined,
      (err) => {
        console.warn('[load fail]', ex.file, err);
        resolve(null);
      }
    );
  });
}

/* ============================================================
 * 6. 空间音频：合成一段钟琴音色
 * ==========================================================*/
const listener = new THREE.AudioListener();
camera.add(listener);

function makeChime() {
  const ctx = THREE.AudioContext.getContext();
  const dur = 3.2;
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.floor(rate * dur), rate);
  const data = buffer.getChannelData(0);
  const partials = [523.25, 784.0, 1046.5];
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    let v = 0;
    partials.forEach((f, k) => {
      v += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * (1.6 + k * 0.7)) * (0.34 / (k + 1));
    });
    data[i] = v * 0.5;
  }
  return buffer;
}

/* ============================================================
 * 7. 交互：射线拾取 / 悬停 / 点击 / 拖拽 / 缩放
 * ==========================================================*/
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const centerNDC = new THREE.Vector2(0, 0);

function pick(ndc) {
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(pickTargets, true);
  if (!hits.length) return null;
  let o = hits[0].object;
  while (o && !o.userData.exhibitId) o = o.parent;
  if (!o) return null;
  const item = items.find((i) => i.ex.id === o.userData.exhibitId);
  return item ? { item, point: hits[0].point } : null;
}

function setHover(item, clientX, clientY) {
  if (state.hovered === item) {
    if (item) moveTooltip(clientX, clientY);
    return;
  }
  if (state.hovered) {
    state.hovered.ring.material.color.setHex(ZONES[state.hovered.ex.zone].color);
    state.hovered.ring.scale.setScalar(1);
  }
  state.hovered = item;
  if (item) {
    item.ring.material.color.setHex(0xffffff);
    item.ring.scale.setScalar(1.05);
    $('#tooltip').textContent = `${item.ex.name} · 单击查看 / 双击特写`;
    $('#tooltip').style.opacity = 1;
    moveTooltip(clientX, clientY);
    renderer.domElement.style.cursor = 'pointer';
  } else {
    $('#tooltip').style.opacity = 0;
    renderer.domElement.style.cursor = state.mode === 'walk' ? 'none' : 'grab';
  }
}

function moveTooltip(x, y) {
  $('#tooltip').style.left = x + 'px';
  $('#tooltip').style.top = y + 'px';
}

renderer.domElement.addEventListener('pointermove', (e) => {
  pointerNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointerNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;

  /* 行走模式未锁定鼠标时：拖动转向 */
  if (state.mode === 'walk' && !plc.isLocked && e.buttons === 1 && !state.teleport) {
    camera.rotation.order = 'YXZ';
    camera.rotation.y -= e.movementX * 0.0026;
    camera.rotation.x = Math.max(-1.2, Math.min(1.2, camera.rotation.x - e.movementY * 0.0026));
    return;
  }

  /* 拖拽旋转展品 */
  if (state.dragging && state.selected) {
    state.dragMoved += Math.abs(e.movementX) + Math.abs(e.movementY);
    state.selected.group.rotation.y += e.movementX * 0.01;
    return;
  }
  if (state.mode === 'walk' && plc.isLocked) return;

  const hit = pick(pointerNDC);
  setHover(hit ? hit.item : null, e.clientX, e.clientY);
});

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const hit = pick(pointerNDC);

  /* 传送模式：点击地面瞬移 */
  if (state.teleport) {
    if (hit) return;
    teleportTo(e);
    return;
  }

  if (hit) {
    state.selected = hit.item;
    state.dragging = true;
    state.dragMoved = 0;
    controls.enabled = false;
    renderer.domElement.style.cursor = 'grabbing';
  }
});

window.addEventListener('pointerup', () => {
  if (state.dragging) {
    state.dragging = false;
    if (state.mode !== 'walk') controls.enabled = true;
    renderer.domElement.style.cursor = 'grab';
  }
});

renderer.domElement.addEventListener('click', (e) => {
  if (state.dragging || state.dragMoved > 6) { state.dragMoved = 0; return; }
  const hit = pick(pointerNDC);
  if (hit) {
    openCard(hit.item);
  }
});

renderer.domElement.addEventListener('dblclick', () => {
  const hit = pick(pointerNDC);
  if (hit) enterInspect(hit.item);
});

/* 滚轮缩放：特写/自由模式走 OrbitControls，行走模式调整视场角 */
renderer.domElement.addEventListener('wheel', (e) => {
  if (state.mode === 'walk') {
    e.preventDefault();
    camera.fov = THREE.MathUtils.clamp(camera.fov + e.deltaY * 0.02, 28, 78);
    camera.updateProjectionMatrix();
  }
}, { passive: false });

/* ============================================================
 * 8. 模式切换与相机飞行
 * ==========================================================*/
function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

function flyTo(pos, target, dur = 1100) {
  flight = {
    from: camera.position.clone(),
    fromT: controls.target.clone(),
    to: new THREE.Vector3(...pos),
    toT: new THREE.Vector3(...target),
    t: 0, dur
  };
}

function setMode(mode, item) {
  state.mode = mode;
  $('#p-mode').textContent = { free: '自由环视', walk: '第一人称漫游', inspect: '展品特写' }[mode] || mode;

  if (mode === 'free') {
    if (plc.isLocked) plc.unlock();
    controls.enabled = true;
    controls.minDistance = 2.5;
    controls.maxDistance = 34;
    $('#crosshair').classList.remove('on');
    $('#btn-walk').classList.remove('active');
    camera.fov = 58; camera.updateProjectionMatrix();
    renderer.domElement.style.cursor = 'grab';
  }

  if (mode === 'walk') {
    controls.enabled = false;
    $('#crosshair').classList.add('on');
    $('#btn-walk').classList.add('active');
    camera.fov = 68; camera.updateProjectionMatrix();
    flyTo([0, 1.7, 15], [0, 1.7, 8], 900);
    renderer.domElement.style.cursor = 'none';
  }

  if (mode === 'inspect' && item) {
    controls.enabled = true;
    controls.minDistance = 2.2;
    controls.maxDistance = 16;
    const c = new THREE.Vector3();
    item.group.getWorldPosition(c);
    c.y += item.ex.size * 0.5;
    const ang = Math.atan2(camera.position.x - c.x, camera.position.z - c.z);
    flyTo([c.x + Math.sin(ang) * 5.4, c.y + 1.5, c.z + Math.cos(ang) * 5.4], [c.x, c.y, c.z], 900);
    $('#crosshair').classList.remove('on');
  }
}

function enterInspect(item) {
  state.selected = item;
  openCard(item);
  setMode('inspect', item);
  toast(`已进入「${item.ex.name}」特写模式，滚轮可缩放，Esc 返回`);
}

function flyToZone(zoneId) {
  const preset = CAM_PRESETS[zoneId];
  if (!preset) return;
  setMode('free');
  state.selected = null;
  closeCard();
  flyTo(preset[0], preset[1], 1300);
  $('#zone-name').textContent = ZONES[zoneId].name;
  toast(`正在前往 ${ZONES[zoneId].name}`);
}

/* ============================================================
 * 9. 传送
 * ==========================================================*/
const teleMarker = new THREE.Mesh(
  new THREE.RingGeometry(0.5, 0.68, 40),
  new THREE.MeshBasicMaterial({ color: 0x5fe3ff, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
);
teleMarker.rotation.x = -Math.PI / 2;
teleMarker.visible = false;
scene.add(teleMarker);

function setTeleport(on) {
  state.teleport = on;
  $('#tele-tip').classList.toggle('show', on);
  if (on && state.mode !== 'walk') setMode('walk');
}

function teleportTo(e) {
  pointerNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointerNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, camera);
  const hit = raycaster.intersectObject(hall.floor, false)[0];
  if (!hit) return;
  teleMarker.position.copy(hit.point).setY(0.03);
  teleMarker.visible = true;
  const to = hit.point.clone().setY(1.7);
  const dir = hit.point.clone().sub(camera.position).setY(0).normalize();
  const look = to.clone().add(dir.multiplyScalar(4));
  flyTo(to.toArray(), [look.x, 1.7, look.z], 700);
  setTeleport(false);
  toast('传送完成');
}

/* ============================================================
 * 10. 展品信息卡
 * ==========================================================*/
function openCard(item) {
  state.selected = item;
  $('#card-zone').textContent = ZONES[item.ex.zone].name;
  $('#card-title').textContent = item.ex.name;
  $('#card-desc').textContent = item.ex.desc;
  $('#card-thumb').textContent = `GLB 资产 · ${item.ex.file}`;
  $('#card-stats').innerHTML = `
    <div>三角面数<b>${item.tris.toLocaleString()}</b></div>
    <div>顶点数<b>${item.verts.toLocaleString()}</b></div>
    <div>材质数量<b>${item.mats}</b></div>
    <div>动画片段<b>${item.clips.length}</b></div>`;

  const animBox = $('#card-anim');
  animBox.innerHTML = '';
  item.clips.slice(0, 8).forEach((name, i) => {
    const b = document.createElement('button');
    b.textContent = name || `片段 ${i + 1}`;
    if (i === 0) b.classList.add('on');
    b.onclick = () => {
      item.actions.forEach((a, k) => {
        if (k === i) { a.reset().fadeIn(0.3).play(); } else { a.fadeOut(0.3); }
      });
      [...animBox.children].forEach((c) => c.classList.remove('on'));
      b.classList.add('on');
    };
    animBox.appendChild(b);
  });
  if (!item.clips.length) animBox.innerHTML = '<span style="font-size:11px;color:#6d8496">该资产不含动画片段（静态模型）</span>';

  const favBtn = $('#card-fav');
  const isFav = state.favorites.includes(item.ex.id);
  favBtn.textContent = isFav ? '★ 已收藏' : '☆ 收藏';

  $('#card').classList.add('show');
  $('#zone-name').textContent = ZONES[item.ex.zone].name;
}

function closeCard() {
  $('#card').classList.remove('show');
}

/* ============================================================
 * 11. 收藏（localStorage 持久化）
 * ==========================================================*/
function toggleFav() {
  if (!state.selected) return;
  const id = state.selected.ex.id;
  const i = state.favorites.indexOf(id);
  if (i >= 0) { state.favorites.splice(i, 1); toast('已取消收藏'); }
  else { state.favorites.push(id); toast('已加入收藏'); }
  localStorage.setItem('vr_gallery_fav', JSON.stringify(state.favorites));
  $('#card-fav').textContent = state.favorites.includes(id) ? '★ 已收藏' : '☆ 收藏';
  renderFav();
}

function renderFav() {
  const ul = $('#fav-list');
  if (!state.favorites.length) {
    ul.innerHTML = '<li class="empty">还没有收藏的展品</li>';
    return;
  }
  ul.innerHTML = '';
  state.favorites.forEach((id) => {
    const ex = EXHIBITS.find((e) => e.id === id);
    if (!ex) return;
    const li = document.createElement('li');
    li.innerHTML = `<span>${ex.name}</span><span style="color:#5fe3ff">前往 →</span>`;
    li.onclick = () => {
      const it = items.find((i) => i.ex.id === id);
      if (it) { openCard(it); enterInspect(it); }
    };
    ul.appendChild(li);
  });
}

/* ============================================================
 * 12. 凝视触发（无手柄头显 / 行走模式）
 * ==========================================================*/
let gazeItem = null, gazeTime = 0;
const GAZE_DUR = 1.5;

function updateGaze(dt) {
  if (!state.gaze || state.mode !== 'walk') { $('#gaze-arc').style.strokeDashoffset = 100.5; return; }
  const hit = pick(centerNDC);
  if (!hit) {
    gazeItem = null; gazeTime = 0;
    $('#gaze-arc').style.strokeDashoffset = 100.5;
    return;
  }
  if (hit.item !== gazeItem) { gazeItem = hit.item; gazeTime = 0; }
  gazeTime += dt;
  const p = Math.min(gazeTime / GAZE_DUR, 1);
  $('#gaze-arc').style.strokeDashoffset = 100.5 * (1 - p);
  if (p >= 1) {
    openCard(hit.item);
    toast(`凝视触发：${hit.item.ex.name}`);
    gazeItem = null; gazeTime = 0;
  }
}

/* ============================================================
 * 13. 键盘移动与快捷键
 * ==========================================================*/
const keys = {};
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  keys[k] = true;
  if (e.key === 'Escape') {
    if ($('#help').classList.contains('show')) { $('#help').classList.remove('show'); return; }
    setTeleport(false);
    setMode('free');
    closeCard();
  }
  if (k === 'h') $('#help').classList.toggle('show');
  if (k === 'f') {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  }
  if (k === 'r') { setMode('free'); flyTo([0, 3.4, 16], [0, 1.8, 0], 900); }
  if (k === 't') setTeleport(!state.teleport);
  if (k === 'g') { state.gaze = !state.gaze; toast(`凝视触发：${state.gaze ? '开' : '关'}`); }
  if (k === 'v') toggleVoice();
  if (k === 'm') $('#navmap').classList.toggle('show');
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

function updateWalk(dt) {
  if (state.mode !== 'walk') return;
  const speed = 6.2 * dt;
  const dir = new THREE.Vector3();
  if (keys['w'] || keys['arrowup']) dir.z -= 1;
  if (keys['s'] || keys['arrowdown']) dir.z += 1;
  if (keys['a'] || keys['arrowleft']) dir.x -= 1;
  if (keys['d'] || keys['arrowright']) dir.x += 1;
  if (state.joystick && (state.joystick.x || state.joystick.y)) {
    dir.x += state.joystick.x;
    dir.z += state.joystick.y;
  }
  if (dir.lengthSq() === 0) return;
  flight = null;

  const fwd = new THREE.Vector3();
  camera.getWorldDirection(fwd);
  fwd.y = 0; fwd.normalize();
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), fwd).normalize().negate();

  const move = fwd.multiplyScalar(-dir.z * speed).add(right.multiplyScalar(dir.x * speed));
  const next = camera.position.clone().add(move);
  next.y = 1.7;

  /* 边界与展台碰撞：不能走出大厅，也不能穿进展台 */
  if (next.length() > 20.5) return;
  const blocked = items.some((it) => {
    const p = it.group.position;
    return Math.hypot(next.x - p.x, next.z - p.z) < it.ex.radius + 0.55;
  });
  if (blocked) return;
  camera.position.copy(next);
}

/* ============================================================
 * 14. 语音指令（Web Speech API）
 * ==========================================================*/
let recog = null;

function toggleVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('当前浏览器不支持语音识别，建议使用 Chrome / Edge'); return; }
  if (state.voice) { recog?.stop(); state.voice = false; $('#btn-voice').classList.remove('active'); toast('语音指令已关闭'); return; }

  recog = new SR();
  recog.lang = 'zh-CN';
  recog.continuous = true;
  recog.interimResults = false;
  recog.onresult = (ev) => {
    const text = ev.results[ev.results.length - 1][0].transcript.trim();
    handleVoice(text);
  };
  recog.onerror = () => { state.voice = false; $('#btn-voice').classList.remove('active'); };
  try { recog.start(); state.voice = true; $('#btn-voice').classList.add('active'); toast('语音指令已开启，试试说“去角色区”'); }
  catch (e) { toast('语音启动失败'); }
}

function handleVoice(text) {
  toast(`听到：${text}`);
  if (/材质|A区|a区/.test(text)) return flyToZone('A');
  if (/角色|机器人|B区|b区/.test(text)) return flyToZone('B');
  if (/生物|动物|C区|c区/.test(text)) return flyToZone('C');
  if (/场景|城市|D区|d区/.test(text)) return flyToZone('D');
  if (/中央|主展台|椅子/.test(text)) return flyToZone('center');
  if (/打开|讲解|介绍/.test(text)) {
    const it = state.selected || items[0];
    return it && openCard(it);
  }
  if (/收藏/.test(text)) return toggleFav();
  if (/关闭|收起/.test(text)) return closeCard();
  if (/帮助/.test(text)) return $('#help').classList.add('show');
  if (/复位|返回|退出/.test(text)) return setMode('free');
}

/* ============================================================
 * 15. 移动端：虚拟摇杆 + 陀螺仪
 * ==========================================================*/
state.joystick = { x: 0, y: 0 };
const isTouch = 'ontouchstart' in window;

function initJoystick() {
  const joy = $('#joy'), knob = $('#joy-knob');
  let active = false, cx = 0, cy = 0;

  joy.addEventListener('touchstart', (e) => {
    const r = joy.getBoundingClientRect();
    cx = r.left + r.width / 2; cy = r.top + r.height / 2;
    active = true;
    e.preventDefault();
  }, { passive: false });

  joy.addEventListener('touchmove', (e) => {
    if (!active) return;
    const t = e.touches[0];
    let dx = t.clientX - cx, dy = t.clientY - cy;
    const max = 38, len = Math.hypot(dx, dy);
    if (len > max) { dx = dx / len * max; dy = dy / len * max; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    state.joystick.x = dx / max;
    state.joystick.y = dy / max;
    e.preventDefault();
  }, { passive: false });

  joy.addEventListener('touchend', () => {
    active = false;
    knob.style.transform = '';
    state.joystick.x = state.joystick.y = 0;
  });

  if (isTouch) {
    joy.classList.add('on');
    setMode('walk');
  }
}

/* ============================================================
 * 16. WebXR：手柄射线选择
 * ==========================================================*/
const controllerGripFactory = new XRControllerModelFactory();
const controllers = [];

for (let i = 0; i < 2; i++) {
  const c = renderer.xr.getController(i);
  c.userData.index = i;

  const lineGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)
  ]);
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x5fe3ff }));
  line.scale.z = 6;
  c.add(line);

  c.addEventListener('selectstart', () => {
    const tempMatrix = new THREE.Matrix4().identity().extractRotation(c.matrixWorld);
    raycaster.ray.origin.setFromMatrixPosition(c.matrixWorld);
    raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMatrix);
    const hits = raycaster.intersectObjects(pickTargets, true);
    if (hits.length) {
      let o = hits[0].object;
      while (o && !o.userData.exhibitId) o = o.parent;
      const item = items.find((i2) => i2.ex.id === o?.userData.exhibitId);
      if (item) openCard(item);
    }
  });

  scene.add(c);
  controllers.push(c);

  const grip = renderer.xr.getControllerGrip(i);
  grip.add(controllerGripFactory.createControllerModel(grip));
  scene.add(grip);
}

try {
  const btn = VRButton.createButton(renderer);
  $('#xr-slot').appendChild(btn);
} catch (e) { console.warn('XR 按钮创建失败', e); }

/* ============================================================
 * 17. UI 事件绑定
 * ==========================================================*/
$('#btn-walk').onclick = () => {
  if (state.mode === 'walk') { setMode('free'); }
  else { setMode('walk'); plc.lock(); toast('WASD 行走，鼠标转向，Esc 退出'); }
};
$('#btn-map').onclick = () => $('#navmap').classList.toggle('show');
$('#btn-panel').onclick = () => $('#panel').classList.toggle('show');
$('#btn-help').onclick = () => $('#help').classList.add('show');
$('#btn-voice').onclick = toggleVoice;
$('#help-close').onclick = () => $('#help').classList.remove('show');
$('#panel-close').onclick = () => $('#panel').classList.remove('show');
$('#card-close').onclick = closeCard;
$('#card-fav').onclick = toggleFav;
$('#card-inspect').onclick = () => state.selected && enterInspect(state.selected);
$('#card-audio').onclick = () => {
  if (!state.selected?.sound) return;
  const s = state.selected.sound;
  if (s.isPlaying) { s.pause(); toast('空间音频已暂停'); }
  else { s.play(); toast('空间音频播放中，走近展品音量会变大'); }
};

document.querySelectorAll('.map-dot').forEach((d) => {
  d.onclick = () => flyToZone(d.dataset.zone);
});

document.querySelectorAll('.tab').forEach((t) => {
  t.onclick = () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.remove('active'));
    t.classList.add('active');
    document.querySelectorAll('.tab-body').forEach((b) => {
      b.classList.toggle('hidden', b.dataset.body !== t.dataset.tab);
    });
  };
});

$('#s-exposure').oninput = (e) => {
  state.settings.exposure = +e.target.value;
  renderer.toneMappingExposure = state.settings.exposure;
  $('#v-exposure').textContent = (+e.target.value).toFixed(2);
};
$('#s-ambient').oninput = (e) => {
  state.settings.ambient = +e.target.value;
  hall.ambient.intensity = state.settings.ambient;
  $('#v-ambient').textContent = (+e.target.value).toFixed(2);
};
$('#c-spot').onchange = (e) => {
  state.settings.spot = e.target.checked;
  hall.spots.forEach((s) => (s.visible = e.target.checked));
};
$('#c-bloom').onchange = (e) => {
  state.settings.bloom = e.target.checked;
  bloom.enabled = e.target.checked;
};
$('#c-audio').onchange = (e) => {
  state.settings.audio = e.target.checked;
  items.forEach((it) => {
    if (!it.sound) return;
    if (e.target.checked && !it.sound.isPlaying) it.sound.play();
    if (!e.target.checked && it.sound.isPlaying) it.sound.pause();
  });
};
$('#c-auto').onchange = (e) => { state.anim.autoRotate = e.target.checked; };

/* ============================================================
 * 18. 提示条
 * ==========================================================*/
let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

/* ============================================================
 * 19. 主循环
 * ==========================================================*/
const clock = new THREE.Clock();
let fpsAcc = 0, fpsFrames = 0;

function animate() {
  const dt = Math.min(clock.getDelta(), 0.05);

  /* 相机飞行插值 */
  if (flight) {
    flight.t += dt * 1000;
    const p = Math.min(flight.t / flight.dur, 1);
    const e = easeInOut(p);
    camera.position.lerpVectors(flight.from, flight.to, e);
    controls.target.lerpVectors(flight.fromT, flight.toT, e);
    if (p >= 1) flight = null;
  }

  if (state.mode !== 'walk') controls.update();
  updateWalk(dt);
  updateGaze(dt);

  items.forEach((it) => {
    it.mixer?.update(dt);
    if (state.anim.autoRotate) it.group.rotation.y += dt * 0.35;
  });

  /* 悬停展台光圈脉冲 */
  items.forEach((it) => {
    const pulse = 1 + Math.sin(clock.elapsedTime * 2.2) * 0.015;
    it.ring.scale.setScalar(state.hovered === it ? 1.05 * pulse : pulse);
  });

  teleMarker.visible && (teleMarker.rotation.z += dt * 1.6);

  composer.render();
  labelRenderer.render(scene, camera);

  /* 性能统计 */
  fpsAcc += dt; fpsFrames++;
  if (fpsAcc >= 0.5) {
    $('#p-fps').textContent = Math.round(fpsFrames / fpsAcc);
    const totalTris = items.reduce((a, i) => a + i.tris, 0);
    $('#p-tris').textContent = totalTris.toLocaleString();
    $('#p-calls').textContent = renderer.info.render.calls;
    fpsAcc = 0; fpsFrames = 0;
  }
}

renderer.setAnimationLoop(animate);

/* ============================================================
 * 20. 窗口自适应
 * ==========================================================*/
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  labelRenderer.setSize(window.innerWidth, window.innerHeight);
});

/* ============================================================
 * 21. 启动流程
 * ==========================================================*/
(async function boot() {
  await Promise.all(EXHIBITS.map(loadExhibit));

  /* 首次交互后再启动音频（浏览器自动播放策略） */
  const startAudio = () => {
    try {
      THREE.AudioContext.getContext().resume?.();
      items.forEach((it) => { if (it.sound && !it.sound.isPlaying) it.sound.play(); });
    } catch (err) { console.warn('音频启动失败', err); }
    window.removeEventListener('pointerdown', startAudio);
  };
  window.addEventListener('pointerdown', startAudio);

  initJoystick();
  renderFav();
  $('#ld-fill').style.width = '100%';
  $('#ld-text').textContent = '展厅构建完成';
  setTimeout(() => $('#loading').classList.add('done'), 420);

  /* 开场镜头 */
  flyTo([0, 3.4, 16], [0, 1.8, 0], 2200);
  setTimeout(() => toast('单击展品查看信息 · 双击进入特写 · 右上角可进入 VR 模式'), 2600);

  state.ready = true;
})();

/* ============================================================
 * 22. 对外调试 / 自动化接口（供截图与答辩演示脚本调用）
 * ==========================================================*/
window.__demo = {
  THREE,
  get ready() { return state.ready; },
  bbox: (id) => {
    const it = items.find((i) => i.ex.id === id);
    if (!it) return null;
    const b = new THREE.Box3().setFromObject(it.obj);
    const sz = b.getSize(new THREE.Vector3());
    return { min: b.min.toArray(), max: b.max.toArray(), size: sz.toArray(), world: it.group.position.toArray() };
  },
  meshes: (id) => {
    const it = items.find((i) => i.ex.id === id);
    const out = [];
    it && it.obj.traverse((o) => { if (o.isMesh) out.push(`${o.name}|${o.material?.name || o.material?.type}|vis=${o.visible}`); });
    return out;
  },
  items,
  zone: flyToZone,
  openCard: (id) => { const it = items.find((i) => i.ex.id === id); it && openCard(it); },
  inspect: (id) => { const it = items.find((i) => i.ex.id === id); it && enterInspect(it); },
  closeCard,
  mode: setMode,
  panel: (open, tab) => {
    $('#panel').classList.toggle('show', !!open);
    if (tab) {
      document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.dataset.tab === tab));
      document.querySelectorAll('.tab-body').forEach((b) => b.classList.toggle('hidden', b.dataset.body !== tab));
    }
  },
  map: (open) => $('#navmap').classList.toggle('show', !!open),
  help: (open) => $('#help').classList.toggle('show', !!open),
  teleportTip: (on) => $('#tele-tip').classList.toggle('show', !!on),
  cam: (p, t) => { flight = null; camera.position.set(...p); controls.target.set(...t); controls.update(); },
  rotate: (id, y) => { const it = items.find((i) => i.ex.id === id); if (it) it.group.rotation.y = y; },
  camInfo: () => ({ pos: camera.position.toArray(), target: controls.target.toArray(), mode: state.mode, flight: flight ? { t: flight.t, dur: flight.dur, from: flight.from.toArray(), to: flight.to.toArray() } : null }),
  stats: () => ({
    tris: renderer.info.render.triangles,
    calls: renderer.info.render.calls,
    items: items.map((i) => ({ id: i.ex.id, tris: i.tris, verts: i.verts, clips: i.clips.length }))
  })
};
