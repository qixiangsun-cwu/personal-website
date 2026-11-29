import * as THREE from 'three';
import { createWorld } from './world.js';
import { InteractionSystem, TASKS } from './interactions.js';
import { initAudio } from './audio.js';

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');

const world = createWorld(renderer);

const ui = {
  start: document.getElementById('start-screen'),
  hud: document.getElementById('hud'),
  end: document.getElementById('end-screen'),
  endStats: document.getElementById('end-stats'),
  progressNum: document.getElementById('progress-num'),
  progressBar: document.getElementById('progress-bar'),
  taskList: document.getElementById('task-list'),
  toast: document.getElementById('toast'),
  playBtn: document.getElementById('enter-museum'),
  vrBtn: document.getElementById('enter-vr'),
  restartBtn: document.getElementById('restart-btn'),
  vrNote: document.getElementById('vr-note'),
  modeTag: document.getElementById('mode-tag'),
};

/* ------------------------------- HUD 任务列表 ------------------------------ */

const taskEls = new Map();
for (const task of TASKS) {
  const li = document.createElement('li');
  li.dataset.id = task.id;
  li.innerHTML = `<i></i><span>${task.name}</span>`;
  ui.taskList.appendChild(li);
  taskEls.set(task.id, li);
}

let toastTimer = 0;
function toast(text) {
  ui.toast.textContent = text;
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 2800);
}

function updateProgress(count) {
  ui.progressNum.textContent = `${count} / ${TASKS.length}`;
  ui.progressBar.style.width = `${(count / TASKS.length) * 100}%`;
}

const interactions = new InteractionSystem({
  scene: world.scene,
  camera: world.camera,
  player: world.player,
  renderer,
  world,
  callbacks: {
    onProgress: (count, id) => {
      updateProgress(count);
      if (id) {
        const el = taskEls.get(id);
        if (el) el.classList.add('done');
      }
    },
    onToast: toast,
    onEnd: (count) => {
      if (renderer.xr.isPresenting) return;
      ui.endStats.textContent = `本次共体验 ${count} / ${TASKS.length} 项虚拟现实交互`;
      ui.end.classList.remove('hidden');
    },
    onRestart: () => {
      ui.end.classList.add('hidden');
      updateProgress(0);
      for (const el of taskEls.values()) el.classList.remove('done');
    },
  },
});

/* --------------------------------- 启动流程 -------------------------------- */

let started = false;

function startExperience() {
  if (started) return;
  started = true;
  initAudio();
  ui.start.classList.add('hidden');
  ui.hud.classList.remove('hidden');
  interactions.setEnabled(true);
  interactions.pointerMove(window.innerWidth / 2, window.innerHeight / 2);
  toast('已进入博物馆 · 自由漫游并体验 15 项 VR 交互');
  canvas.focus();
}

ui.playBtn.addEventListener('click', startExperience);

async function setupXR() {
  if (!navigator.xr) {
    ui.vrBtn.disabled = true;
    ui.vrBtn.textContent = '当前浏览器不支持 WebXR';
    ui.vrNote.textContent = '请使用 Chrome / Edge 或 Meta Quest 浏览器打开';
    return;
  }
  try {
    const supported = await navigator.xr.isSessionSupported('immersive-vr');
    if (!supported) {
      ui.vrBtn.disabled = true;
      ui.vrBtn.textContent = '未检测到 VR 设备';
      ui.vrNote.textContent = '可通过数据线连接 Quest，或使用桌面模式预览';
      return;
    }
    ui.vrBtn.disabled = false;
    ui.vrBtn.textContent = '进入 VR 模式';
    ui.vrNote.textContent = '已检测到 VR 设备 · 点击后请戴上头显';
  } catch (e) {
    ui.vrBtn.disabled = true;
    ui.vrBtn.textContent = 'WebXR 检测失败';
  }
}
setupXR();

ui.vrBtn.addEventListener('click', async () => {
  if (ui.vrBtn.disabled) return;
  try {
    startExperience();
    initAudio();
    const session = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
    });
    await renderer.xr.setSession(session);
    session.addEventListener('end', () => {
      document.body.classList.remove('xr-active');
      ui.hud.classList.remove('hidden');
      toast('已退出 VR，回到桌面模式');
    });
    document.body.classList.add('xr-active');
  } catch (e) {
    toast('VR 启动失败：' + (e && e.message ? e.message : '未知错误'));
  }
});

ui.restartBtn.addEventListener('click', () => {
  interactions.restart();
  updateProgress(0);
  for (const el of taskEls.values()) el.classList.remove('done');
});

// 结束界面的退出按钮：VR 中结束会话，桌面端返回首页
document.getElementById('quit-btn').addEventListener('click', () => {
  interactions.quitExperience();
});

/* -------------------------------- 桌面端控制 ------------------------------- */

const keys = new Set();
let yaw = 0;
let pitch = 0;
let dragging = false;
let lastX = 0;
let lastY = 0;
let downX = 0;
let downY = 0;
let downTime = 0;
let moved = 0;

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

canvas.addEventListener('pointerdown', (e) => {
  if (renderer.xr.isPresenting) return;
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
  downX = e.clientX;
  downY = e.clientY;
  downTime = performance.now();
  moved = 0;
  interactions.pointerMove(e.clientX, e.clientY);
});

window.addEventListener('pointermove', (e) => {
  interactions.pointerMove(e.clientX, e.clientY);
  if (!dragging || renderer.xr.isPresenting) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  moved += Math.abs(dx) + Math.abs(dy);
  yaw -= dx * 0.0026;
  pitch -= dy * 0.0026;
  pitch = Math.max(-1.35, Math.min(1.35, pitch));
  world.camera.rotation.set(pitch, yaw, 0, 'YXZ');
});

window.addEventListener('pointerup', (e) => {
  if (!dragging) return;
  dragging = false;
  if (renderer.xr.isPresenting) return;
  const elapsed = performance.now() - downTime;
  const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
  if (elapsed < 500 && dist < 10 && moved < 12) {
    interactions.pointerMove(e.clientX, e.clientY);
    interactions.pointerSelect();
  }
});

function updateDesktopMovement(dt) {
  if (interactions.ended) return;
  let forward = 0;
  let right = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) forward += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) forward -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) right += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) right -= 1;
  if (!forward && !right) return;

  const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 4.6 : 2.4;
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  let dx = fx * forward + rx * right;
  let dz = fz * forward + rz * right;
  const len = Math.hypot(dx, dz) || 1;
  dx = (dx / len) * speed * dt;
  dz = (dz / len) * speed * dt;

  const px = world.player.position.x;
  const pz = world.player.position.z;
  if (world.canStand(px + dx, pz)) world.player.position.x = px + dx;
  if (world.canStand(world.player.position.x, pz + dz)) world.player.position.z = pz + dz;
}

/* ---------------------------------- 主循环 --------------------------------- */

let last = performance.now();
renderer.setAnimationLoop((time) => {
  const dt = Math.min(0.05, Math.max(0.0001, (time - last) / 1000));
  last = time;

  const presenting = renderer.xr.isPresenting;
  if (presenting) {
    document.body.classList.add('xr-active');
  }
  if (ui.modeTag.dataset.mode !== (presenting ? 'xr' : 'desktop')) {
    ui.modeTag.dataset.mode = presenting ? 'xr' : 'desktop';
    ui.modeTag.textContent = presenting ? 'VR 沉浸模式 · WebXR' : '桌面漫游模式';
  }
  if (!presenting) {
    world.camera.position.y = 1.6;
    world.camera.rotation.set(pitch, yaw, 0, 'YXZ');
    if (started) updateDesktopMovement(dt);
  }

  world.update(dt);
  interactions.update(dt);
  renderer.render(world.scene, world.camera);
});

window.addEventListener('resize', () => {
  world.camera.aspect = window.innerWidth / window.innerHeight;
  world.camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});
