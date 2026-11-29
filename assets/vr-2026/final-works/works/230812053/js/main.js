// VR 掐丝珐琅体验馆 —— 全景版主程序
// 4 个展厅各一张 360° 全景；全景球固定在展厅中心，人物在其内部真实走动（带视差）
// 热点：讲解卡片 / 场景跳转 / 亲手制作；支持 WebXR 头显

import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { SCENES } from './data.js';
import { createCraftCanvas } from './craft.js';

// ---------------- 基础渲染 ----------------
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
app.appendChild(renderer.domElement);
document.getElementById('vrBtnWrap').appendChild(VRButton.createButton(renderer));

const scene = new THREE.Scene();
const player = new THREE.Group();
scene.add(player);
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 400);
camera.position.y = 1.6;
camera.rotation.order = 'YXZ';
player.add(camera);

const RADIUS = 20;         // 全景球半径（米）
const WALK_RADIUS = 4.5;   // 展厅内可自由行走半径
const HOT_R = 13;          // 热点距球心的距离
const raycaster = new THREE.Raycaster();
const maxAniso = renderer.capabilities.getMaxAnisotropy();
const view = { yaw: 0, pitch: -0.05 };
const keys = {};

// ---------------- 移动速度（新存档键，避免历史低速值残留） ----------------
let moveSpeed = parseFloat(localStorage.getItem('vr_speed_v2')) || 3.4;
const speedRange = document.getElementById('speedRange');
const speedVal = document.getElementById('speedVal');
function setSpeed(v) {
  moveSpeed = Math.max(1, Math.min(8, v));
  localStorage.setItem('vr_speed_v2', moveSpeed);
  if (speedRange) speedRange.value = moveSpeed;
  if (speedVal) speedVal.textContent = moveSpeed.toFixed(1) + ' m/s';
}
if (speedRange) {
  speedRange.min = 1; speedRange.max = 8;
  speedRange.oninput = e => setSpeed(+e.target.value);
}
window.addEventListener('keydown', e => {
  if (e.key === '[') setSpeed(moveSpeed - 0.3);
  if (e.key === ']') setSpeed(moveSpeed + 0.3);
});

// ---------------- 纹理 ----------------
// 资源版本号：图片URL统一附加 ?v= 参数，更新素材后改这个数字即可强制浏览器取新图
const ASSET_V = 6;
const av = u => (u.startsWith('data:') || u.startsWith('blob:')) ? u : u + '?v=' + ASSET_V;
const manager = new THREE.LoadingManager();
const texLoader = new THREE.TextureLoader(manager);
const panoCache = new Map();
function tex(url) {
  const t = texLoader.load(av(url));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return t;
}
function dirFromYawPitch(yawDeg, pitchDeg, r) {
  const y = THREE.MathUtils.degToRad(yawDeg), p = THREE.MathUtils.degToRad(pitchDeg);
  return new THREE.Vector3(Math.sin(y) * Math.cos(p) * r, Math.sin(p) * r + 1.6, -Math.cos(y) * Math.cos(p) * r);
}

// ---------------- 场景构建 ----------------
const sceneRoot = new THREE.Group();
scene.add(sceneRoot);
let currentSceneKey = '';
let hotspotMeshes = [];
let sky = null;
let myWorkDataURL = null;

function disposeScene() {
  sceneRoot.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      if (o.material.map && o.material.map !== myWorkDataURL) o.material.map.dispose();
      o.material.dispose();
    }
  });
  sceneRoot.clear();
  hotspotMeshes = [];
  sky = null;
}

function buildScene(key) {
  const cfg = SCENES[key];
  disposeScene();
  currentSceneKey = key;

  let t = panoCache.get(key);
  if (!t) {
    t = tex(cfg.pano);
    panoCache.set(key, t);
  }
  // 全景球固定在展厅中心：人物走动时画面产生真实位移视差
  sky = new THREE.Mesh(
    new THREE.SphereGeometry(RADIUS, 72, 48),
    new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide })
  );
  sky.scale.x = -1;
  sky.position.set(0, 1.6, 0);
  sceneRoot.add(sky);

  for (const hs of cfg.hotspots) addHotspot(hs);

  // 纹样图片不再常驻墙面：仅在点击「纹样·祥云 / 纹样·兰花」热点后于详情面板中出现

  document.getElementById('sceneName').textContent = cfg.name;
  view.yaw = THREE.MathUtils.degToRad(cfg.startYaw || 0);
  view.pitch = -0.05;
  player.position.set(0, 0, 0);
  applyView();
}

function hotspotTexture(hs) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(128, 108, 8, 128, 108, 92);
  g.addColorStop(0, 'rgba(255,224,150,0.95)');
  g.addColorStop(0.55, 'rgba(240,196,110,0.45)');
  g.addColorStop(1, 'rgba(240,196,110,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 216);
  x.beginPath(); x.arc(128, 108, 38, 0, Math.PI * 2);
  x.fillStyle = 'rgba(20,30,42,0.82)'; x.fill();
  x.lineWidth = 5; x.strokeStyle = '#f0c46e'; x.stroke();
  x.fillStyle = '#f6d488'; x.font = 'bold 40px serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(hs.action === 'craft' ? '✎' : (hs.action === 'goto' ? '➜' : 'ⓘ'), 128, 110);
  x.font = 'bold 28px "Microsoft YaHei", sans-serif';
  x.lineWidth = 6; x.strokeStyle = 'rgba(0,0,0,0.8)';
  x.strokeText(hs.label, 128, 196); x.fillText(hs.label, 128, 196);
  const t2 = new THREE.CanvasTexture(c);
  t2.colorSpace = THREE.SRGBColorSpace;
  return t2;
}

function addHotspot(hs) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: hotspotTexture(hs), transparent: true, depthTest: false, depthWrite: false
  }));
  s.position.copy(dirFromYawPitch(hs.yaw, hs.pitch, HOT_R));
  s.scale.set(3.1, 3.1, 1);
  s.renderOrder = 10;
  s.userData.hs = hs;
  sceneRoot.add(s);
  hotspotMeshes.push(s);
  return s;
}

// ---------------- 视角与行走 ----------------
function applyView() {
  camera.rotation.set(view.pitch, view.yaw, 0);
}
window.addEventListener('keydown', e => keys[e.key.toLowerCase()] = true);
window.addEventListener('keyup', e => keys[e.key.toLowerCase()] = false);

let dragOn = false, lastX = 0, lastY = 0, downXY = null;
renderer.domElement.addEventListener('pointerdown', e => {
  dragOn = true; lastX = e.clientX; lastY = e.clientY; downXY = [e.clientX, e.clientY];
});
window.addEventListener('pointerup', e => {
  dragOn = false;
  if (!downXY) return;
  const dx = e.clientX - downXY[0], dy = e.clientY - downXY[1];
  downXY = null;
  if (dx * dx + dy * dy > 500) return;
  if (renderer.xr.isPresenting) return;
  const hs = pickAt((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  if (hs) activateHotspot(hs);
});
window.addEventListener('pointermove', e => {
  if (!dragOn) return;
  view.yaw -= (e.clientX - lastX) * 0.0032;
  view.pitch -= (e.clientY - lastY) * 0.0032;
  view.pitch = Math.max(-1.3, Math.min(1.3, view.pitch));
  lastX = e.clientX; lastY = e.clientY;
  applyView();
});

let movingNow = false;
function walk(dt) {
  movingNow = false;
  if (renderer.xr.isPresenting) { xrWalk(dt); return; }
  // W/S 前后 · A/D 左右平移 · Shift 疾走
  let mf = 0, ms = 0;
  if (keys['w'] || keys['arrowup']) mf += 1;
  if (keys['s'] || keys['arrowdown']) mf -= 1;
  if (keys['a'] || keys['arrowleft']) ms -= 1;
  if (keys['d'] || keys['arrowright']) ms += 1;
  if (!mf && !ms) return;
  movingNow = true;
  const sp = moveSpeed * (keys['shift'] ? 1.6 : 1) * dt;
  const sin = Math.sin(view.yaw), cos = Math.cos(view.yaw);
  player.position.x += (mf * sin + ms * cos) * sp;
  player.position.z += (-mf * cos + ms * sin) * sp;
  clampWalk();
}
function clampWalk() {
  const r = Math.hypot(player.position.x, player.position.z);
  if (r > WALK_RADIUS) {
    player.position.x *= WALK_RADIUS / r;
    player.position.z *= WALK_RADIUS / r;
  }
}
function getHeadYaw() {
  const d = new THREE.Vector3();
  camera.getWorldDirection(d);
  return Math.atan2(d.x, -d.z);
}
function xrWalk(dt) {
  const session = renderer.xr.getSession();
  if (!session) return;
  const hy = getHeadYaw();
  for (const src of session.inputSources) {
    if (!src.gamepad || !src.gamepad.axes || src.gamepad.axes.length < 4) continue;
    const ax = src.gamepad.axes[2], ay = src.gamepad.axes[3];
    if (Math.abs(ax) < 0.15 && Math.abs(ay) < 0.15) continue;
    if (src.handedness === 'right') {
      movingNow = true;
      const sp = moveSpeed * dt;
      const sin = Math.sin(hy), cos = Math.cos(hy);
      player.position.x += (-ay * sin + ax * cos) * sp;
      player.position.z += (ay * cos + ax * sin) * sp;
      clampWalk();
    } else {
      view.yaw -= ax * 1.8 * dt;
      applyView();
    }
  }
}

// ---------------- 讲解卡片 / 语音 ----------------
const cardModal = document.getElementById('cardModal');
let currentNarration = '';
let speechToken = 0;
let speechTimer = null;

function stopSpeech() {
  speechToken++;
  clearInterval(speechTimer);
  speechTimer = null;
  try { speechSynthesis['cancel'](); } catch (e) {}
}

// 长字幕按句切分后逐段朗读，避免浏览器一次性朗读长文本被截断/跳句
function splitForSpeech(text) {
  const sentences = text.match(/[^。！？；!?;\n]+[。！？；!?;\n]?/g) || [text];
  const chunks = [];
  let buf = '';
  for (const s of sentences) {
    if (buf && buf.length + s.length > 90) { chunks.push(buf); buf = s; }
    else buf += s;
  }
  if (buf) chunks.push(buf);
  return chunks;
}

function speak(text) {
  currentNarration = text;
  stopSpeech();
  const token = speechToken;
  const chunks = splitForSpeech(text);
  let i = 0;
  const next = () => {
    if (token !== speechToken) return;
    if (i >= chunks.length) { clearInterval(speechTimer); return; }
    const u = new SpeechSynthesisUtterance(chunks[i++]);
    u.lang = 'zh-CN'; u.rate = 0.95;
    u.onend = next;
    u.onerror = next;
    try { speechSynthesis.speak(u); } catch (e) { next(); }
  };
  next();
  // Chrome 连续朗读约 15 秒后会自动暂停，定时 pause/resume 保持连贯
  speechTimer = setInterval(() => {
    if (token !== speechToken) { clearInterval(speechTimer); return; }
    if (speechSynthesis.speaking && !speechSynthesis.paused) {
      speechSynthesis.pause(); speechSynthesis.resume();
    }
  }, 10000);
}
function showCard(card) {
  document.getElementById('cardTitle').textContent = card.title;
  const img = document.getElementById('cardImg');
  // 卡框随图片尺寸自适应：横图宽框、竖图窄框，画面完整不裁剪
  img.onload = () => {
    const ar = img.naturalWidth / img.naturalHeight;
    document.getElementById('cardBox').style.width =
      (ar < 0.85 ? '480px' : ar > 1.4 ? '720px' : '580px');
  };
  img.src = av(card.image);
  document.getElementById('cardText').textContent = card.text;
  cardModal.classList.add('show');
  speak(card.text);   // 语音与字幕保持一致，逐句读完
  updateWorldPanel(card);
}
document.getElementById('btnCloseCard').onclick = () => {
  cardModal.classList.remove('show');
  worldPanel.visible = false;
  stopSpeech();
};
document.getElementById('btnReplay').onclick = () => speak(currentNarration);

// XR 世界空间讲解面板（点击热点后才出现，含图片 + 文字）
const panelCanvas = document.createElement('canvas');
panelCanvas.width = 1024; panelCanvas.height = 960;
const panelTex = new THREE.CanvasTexture(panelCanvas);
panelTex.colorSpace = THREE.SRGBColorSpace;
const worldPanel = new THREE.Mesh(
  new THREE.PlaneGeometry(2.4, 2.25),
  new THREE.MeshBasicMaterial({ map: panelTex, transparent: true, side: THREE.DoubleSide })
);
worldPanel.visible = false;
worldPanel.position.set(0, 0, -2.6);
camera.add(worldPanel);

const panelImgLoader = new THREE.TextureLoader();
let panelImgToken = 0;

function wrapText(x, text, tx, ty, maxW, lh, maxY) {
  let line = '', y = ty;
  for (const ch of text) {
    if (x.measureText(line + ch).width > maxW) { x.fillText(line, tx, y); line = ch; y += lh; }
    else line += ch;
    if (y > maxY) break;
  }
  x.fillText(line, tx, y);
}

function drawPanelImage(card) {
  const token = ++panelImgToken;
  const x = panelCanvas.getContext('2d');
  const bx = 44, by = 112, bw = 936, bh = 420;
  x.fillStyle = 'rgba(255,255,255,0.05)';
  x.beginPath(); x.roundRect(bx, by, bw, bh, 14); x.fill();
  if (!card.image) { panelTex.needsUpdate = true; return; }
  panelImgLoader.load(av(card.image), t => {
    if (token !== panelImgToken) return;
    const img = t.image;
    const ar = img.width / img.height;
    let w = bw, h = bw / ar;
    if (h > bh) { h = bh; w = bh * ar; }
    x.drawImage(img, bx + (bw - w) / 2, by + (bh - h) / 2, w, h);
    panelTex.needsUpdate = true;
  });
}

function updateWorldPanel(card) {
  const x = panelCanvas.getContext('2d');
  x.clearRect(0, 0, 1024, 960);
  x.fillStyle = 'rgba(14,20,28,0.96)';
  x.beginPath(); x.roundRect(0, 0, 1024, 960, 26); x.fill();
  x.strokeStyle = '#d9b25f'; x.lineWidth = 4; x.stroke();
  x.fillStyle = '#d9b25f'; x.font = 'bold 40px "Microsoft YaHei"';
  x.fillText(card.title, 44, 76);
  drawPanelImage(card);
  x.fillStyle = '#d5dde5'; x.font = '26px "Microsoft YaHei"';
  wrapText(x, card.text, 44, 582, 936, 38, 920);
  panelTex.needsUpdate = true;
  worldPanel.visible = renderer.xr.isPresenting;
}

// ---------------- 热点交互 ----------------
function activateHotspot(hs) {
  if (hs.action === 'card') showCard(hs.card);
  else if (hs.action === 'craft') openCraft();
  else if (hs.action === 'goto') gotoScene(hs.target);
}

function pickAt(nx, ny) {
  raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera);
  const hits = raycaster.intersectObjects(hotspotMeshes, false);
  return hits.length ? hits[0].object.userData.hs : null;
}

// ---------------- 场景跳转（淡入淡出） ----------------
const fadeEl = document.getElementById('fade');
let jumping = false;
function gotoScene(key) {
  if (jumping || key === currentSceneKey) return;
  jumping = true;
  stopSpeech();
  cardModal.classList.remove('show');
  worldPanel.visible = false;
  fadeEl.style.opacity = 1;
  setTimeout(() => {
    buildScene(key);
    fadeEl.style.opacity = 0;
    setTimeout(() => jumping = false, 380);
  }, 340);
}

// VR 手柄激光
const controllers = [renderer.xr.getController(0), renderer.xr.getController(1)];
controllers.forEach(c => {
  player.add(c);
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -6)]),
    new THREE.LineBasicMaterial({ color: 0xf0c46e })
  );
  c.add(line);
  c.addEventListener('selectstart', () => {
    const o = new THREE.Vector3(), d = new THREE.Vector3();
    c.getWorldPosition(o); c.getWorldDirection(d);
    raycaster.set(o, d);
    const hits = raycaster.intersectObjects(hotspotMeshes, false);
    if (hits.length) activateHotspot(hits[0].object.userData.hs);
  });
});
renderer.xr.addEventListener('sessionstart', () => {
  cardModal.classList.remove('show');
  if (document.getElementById('cardTitle').textContent) worldPanel.visible = true;
});
renderer.xr.addEventListener('sessionend', () => { worldPanel.visible = false; });

// ---------------- 简易制作 ----------------
const craftPanel = document.getElementById('craftPanel');
let craft = null;
let currentColor = null;
const CRAFT_NARR = {
  step1: '第一步，选样描图。景泰蓝的第一道工序是把纹样描到铜胎上。请从祥云、兰花两款经典纹样中任选其一作为书签底稿，选好后点击下一步。',
  step2: '第二步，亲手掐丝。铜胎上已印好底稿，金线位置会显示为琥珀色的路径小点。请按住鼠标沿着这些路径点拖动，铜丝会贴合线稿弯折成形；偏离路径时铜丝不会跟随，进度也不计入，所以请贴着线慢慢走。可以随时松手分段掐制，进度保留，掐错可点击"撤销上一段"。完成度达到八成即可进入下一步。',
  step3: '第三步，点蓝。请先在右侧选择一种釉料颜色，再点击左侧纹样中的任一区域——空心圆圈提示的就是可填区域，即使点得稍偏，釉浆也会自动吸附到最近的纹样区域并整体填满，金丝轮廓保持清晰。每块区域都可以反复换色，直到满意为止。',
  step4: '第四步，成品预览。固色封层完成，按住画面拖动即可旋转欣赏您的书签。真实工艺接下来还要入窑烧蓝、磨光、镀金。点击完成后，作品将送入作品展示回廊展出。'
};
const STEP_DESC = [
  '方案步骤①：选样描图。在铜胎底板上描出纹样底稿。请选择：祥云 或 兰花。',
  '方案步骤②：规范掐丝！金线位置显示为琥珀色路径点，按住鼠标沿线拖动，铜丝贴合线稿成形；偏离路径不计进度，可松手分段、可"撤销上一段"，完成度达 80% 进入下一步。',
  '方案步骤③：点蓝。选择釉色后点击纹样区域（空心圈为提示），点偏也会自动吸附最近区域并整体填满，可反复调色。',
  '方案步骤④：成品预览。固色封层完成，按住画布拖动可旋转欣赏，作品将收入展示回廊。'
];

function openCraft() {
  if (!craft) initCraftUI();
  craft.reset();
  setStep(1);
  craftPanel.classList.add('show');
  stopSpeech();
}
document.getElementById('btnQuitCraft').onclick = () => {
  craftPanel.classList.remove('show');
  stopSpeech();
};

function initCraftUI() {
  craft = createCraftCanvas();
  document.getElementById('craftCanvasWrap').appendChild(craft.canvas);

  const pb = document.getElementById('patternBtns');
  for (const key of ['yun', 'lan']) {
    const b = document.createElement('div');
    b.className = 'optBtn' + (key === 'yun' ? ' active' : '');
    b.textContent = craft.patterns[key].name;
    b.onclick = () => {
      if (craft.state.stage > 1) return toast('仅在第1步可选择纹样');
      pb.querySelectorAll('.optBtn').forEach(o => o.classList.remove('active'));
      b.classList.add('active');
      craft.state.pattern = key;
      craft.render();
      document.getElementById('refImg').src = av('assets/pattern_' + key + '.png');   // 同步参考图
    };
    pb.appendChild(b);
  }

  const cb = document.getElementById('colorBtns');
  for (const c of craft.colors) {
    const b = document.createElement('div');
    b.className = 'optBtn';
    b.innerHTML = `<span class="dot" style="background:${c.hex}"></span>${c.name}`;
    b.onclick = () => {
      cb.querySelectorAll('.optBtn').forEach(o => o.classList.remove('active'));
      b.classList.add('active');
      currentColor = c.hex;
      toast(`已选择 ${c.name} 釉料，点击画面丝框填色`);
    };
    cb.appendChild(b);
  }

  let pinching = false;
  let lastHint = 0;
  const hint = msg => {   // 贴线提示节流，避免刷屏
    const now = Date.now();
    if (now - lastHint > 1800) { lastHint = now; toast(msg); }
  };
  const toCanvasXY = e => {
    const rect = craft.canvas.getBoundingClientRect();
    return [(e.clientX - rect.left) / rect.width * craft.canvas.width,
            (e.clientY - rect.top) / rect.height * craft.canvas.height];
  };
  craft.canvas.addEventListener('pointerdown', e => {
    const [px, py] = toCanvasXY(e);
    if (craft.state.stage === 2) {
      pinching = true;
      if (!craft.pinStart(px, py)) hint('请从琥珀色线稿路径上起丝');
    }
    else if (craft.state.stage === 4) craft.rotStart(e.clientX);
  });
  craft.canvas.addEventListener('pointermove', e => {
    if (!pinching) return;
    const [px, py] = toCanvasXY(e);
    if (craft.state.stage === 2) {
      const r = craft.pinMove(px, py);
      if (r === 'off') hint('铜丝要贴着琥珀色线稿路径走，偏离不计进度');
      document.getElementById('pinchFill').style.width = (craft.pinchProgress() * 100) + '%';
    }
  });
  window.addEventListener('pointerup', () => { pinching = false; });   // 松手只结束当前段，进度保留
  document.getElementById('btnUndoStroke').onclick = () => {
    if (craft.state.stage === 2 && craft.undoStroke()) {
      document.getElementById('pinchFill').style.width = (craft.pinchProgress() * 100) + '%';
      toast('已撤销上一段铜丝');
    } else toast('没有可撤销的铜丝段');
  };
  craft.canvas.addEventListener('click', e => {
    const [px, py] = toCanvasXY(e);
    if (craft.state.stage === 3 && currentColor) {
      const ok = craft.floodFillAt(px, py, currentColor);
      if (!ok) toast('请点击线稿内部的空白区域填釉');
    }
  });
  document.getElementById('btnNextStep').onclick = nextStep;
}

function setStep(s) {
  craft.state.stage = s;
  craft.render();
  document.querySelectorAll('.cstep').forEach(el => {
    const n = +el.dataset.s;
    el.classList.toggle('active', n === s);
    el.classList.toggle('done', n < s);
  });
  document.getElementById('narrationText').textContent = '旁白：' + CRAFT_NARR['step' + s];
  document.getElementById('craftDesc').textContent = STEP_DESC[s - 1];
  document.getElementById('sideOptTitle').textContent = s === 1 ? '选择纹样' : (s === 3 ? '选择釉色（点蓝）' : '当前进度');
  document.getElementById('colorWrap').style.display = s === 3 ? '' : 'none';
  document.getElementById('patternBtns').style.display = s === 1 ? '' : 'none';
  document.getElementById('pinchBar').style.display = s === 2 ? '' : 'none';
  document.getElementById('refImg').src = av(s >= 3 ? 'assets/step_dianlan.png' : 'assets/pattern_' + craft.state.pattern + '.png');
  document.getElementById('btnNextStep').textContent = ['下一步：掐丝', '下一步：点蓝', '下一步：成品预览', '完成体验'][s - 1];
  speak(CRAFT_NARR['step' + s]);
}

function nextStep() {
  const s = craft.state.stage;
  if (s === 2) {
    const p = craft.pinchProgress();
    if (p < 0.8 && !confirm(`当前掐丝完成度 ${Math.round(p * 100)}%（建议≥80%），确定进入下一步吗？`)) return;
  }
  if (s === 3) {
    const n = craft.fillCount();
    if (n < 3 && !confirm(`已填 ${n} 处釉色（建议至少填 3 处），确定直接进入成品预览吗？`)) return;
  }
  if (s < 4) { setStep(s + 1); return; }
  craftPanel.classList.remove('show');
  addMyWorkToGallery();
  stopSpeech();
}

// ---------------- 成品入廊 ----------------
const MY_WORK_CARD = {
  title: '我的掐丝珐琅书签',
  image: '',
  text: '这是您在操作体验台完成的书签作品：选样描图 → 亲手掐丝 → 点蓝 → 固色。真实景泰蓝还需经 800–900℃ 烧蓝、磨光、镀金，才能呈现最终的光泽。它现在与馆藏展品一同陈列于回廊。',
  narration: '恭喜您完成了掐丝珐琅书签。真实工艺还需要烧蓝、磨光和镀金。您的作品正在展示回廊展出。'
};

function addMyWorkToGallery() {
  myWorkDataURL = craft.canvas.toDataURL('image/png');
  MY_WORK_CARD.image = myWorkDataURL;
  // 回廊中新增专属热点（图片为用户作品实拍，独一无二）
  const hs = {
    id: 'my_work', label: '我的作品', yaw: 12, pitch: -8, action: 'card', card: MY_WORK_CARD
  };
  if (!(SCENES.gallery.hotspots || []).some(h => h.id === 'my_work')) {
    SCENES.gallery.hotspots.push(hs);
    if (currentSceneKey === 'gallery') addHotspot(hs);
  }
  toast('作品已陈列至展示回廊！');
}

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.style.opacity = 1;
  clearTimeout(t._h);
  t._h = setTimeout(() => t.style.opacity = 0, 2200);
}

// ---------------- 启动 ----------------
const loadTip = document.getElementById('loadTip');
const preloader = new THREE.TextureLoader();
let started = false;
let remaining = Object.keys(SCENES).length;

function startApp() {
  if (started) return;
  started = true;
  setSpeed(moveSpeed);
  buildScene('lobby');
  const L = document.getElementById('loading');
  if (L) { L.style.opacity = 0; setTimeout(() => L.remove(), 900); }
}
function tickLoad(key, t) {
  if (t) {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    panoCache.set(key, t);
  }
  remaining = Math.max(0, remaining - 1);
  if (loadTip) loadTip.textContent = `正在加载全景素材…（还剩 ${remaining} 张）`;
  // 前厅图一好就进场景，其余展厅后台继续加载，不再等全部 19MB
  if (key === 'lobby' || remaining === 0) startApp();
}
for (const [key, cfg] of Object.entries(SCENES)) {
  preloader.load(av(cfg.pano), t => tickLoad(key, t), undefined, () => tickLoad(key, null));
}
setTimeout(startApp, 15000); // 网络慢或素材失败也不卡在加载页

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let lastT = performance.now();
let bobT = 0, bobAmp = 0;
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min((now - lastT) / 1000, 0.2);   // 真实时间步长：速度与刷新率无关
  lastT = now;
  walk(dt);
  bobAmp += ((movingNow && !renderer.xr.isPresenting ? 0.03 : 0) - bobAmp) * Math.min(1, dt * 6);
  bobT += dt * 9;
  camera.position.y = 1.6 + Math.sin(bobT) * bobAmp;
  renderer.render(scene, camera);
});

// 调试钩子
window.__VR = {
  view, player, camera, applyView, gotoScene, openCraft, setSpeed, activateHotspot,
  get craftRef() { return craft; },
  get sceneKey() { return currentSceneKey; },
  get moveSpeed() { return moveSpeed; },
  hotspotCount: () => hotspotMeshes.length
};
