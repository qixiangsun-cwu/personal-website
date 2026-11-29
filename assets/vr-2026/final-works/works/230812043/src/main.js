import * as THREE from 'three';
import { Player } from './player.js';
import { buildWorld } from './scene.js';
import { Hud } from './hud.js';
import { Game } from './game.js';
import { AudioKit } from './audio.js';

const bootEl = document.getElementById('boot');
const deskhelpEl = document.getElementById('deskhelp');
const xrbtnEl = document.getElementById('xrbtn');
const xrwarnEl = document.getElementById('xrwarn');
const startVREl = document.getElementById('startVR');
const startDeskEl = document.getElementById('startDesk');

/* ————————————————— 渲染器 ————————————————— */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');   // 地面即为 y = 0
document.getElementById('app').appendChild(renderer.domElement);

/* ————————————————— 场景 / 相机 ————————————————— */
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05080d);
scene.fog = new THREE.FogExp2(0x08131f, 0.035);

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.02, 70);

/* ————————————————— 玩家 / 世界 / UI / 音频 ————————————————— */
const player = new Player(renderer, scene, camera);
const world = buildWorld(scene);
player.setColliders(world.colliders);
player.setBounds(world.bounds);
const hud = new Hud(camera);
const audio = new AudioKit();
const game = new Game({ scene, camera, player, world, hud, audio, renderer });

// 记录引擎底座初始高度（解锁升架时按相对位移跟随）
game.rememberRestPose();

let started = false;
let xrSupported = false;

/* ————————————————— 窗口尺寸 ————————————————— */
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ————————————————— 启动页控制 ————————————————— */

function enterDesktop() {
  audio.init();
  started = true;
  bootEl.classList.add('hidden');
  deskhelpEl.classList.remove('hidden');
  if (xrSupported) xrbtnEl.classList.add('show');
  hud.showToast('射线瞄准左侧工作台，按鼠标左键确认目标', 3.4);
}

async function enterVR() {
  audio.init();
  if (!navigator.xr) {
    xrwarnEl.textContent = '此浏览器不支持 WebXR，请用电脑模式游玩。';
    return;
  }
  try {
    const session = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking']
    });
    await renderer.xr.setSession(session);
  } catch (err) {
    xrwarnEl.textContent = '进入 VR 失败：' + (err && err.message ? err.message : String(err));
  }
}

function disableVRButton(text) {
  xrwarnEl.textContent = text;
  startVREl.disabled = true;
  startVREl.style.opacity = 0.45;
  startVREl.style.cursor = 'not-allowed';
}

function detectXR() {
  if (!navigator.xr) {
    disableVRButton('此浏览器不支持 WebXR；可用电脑模式游玩。');
    return;
  }
  navigator.xr.isSessionSupported('immersive-vr')
    .then(ok => {
      xrSupported = !!ok;
      if (ok) {
        xrwarnEl.textContent = '已检测到头显支持 · 点击「进入 VR 头显」';
      } else {
        disableVRButton('未检测到可用的 VR 头显；可先用电脑模式游玩。');
      }
    })
    .catch(() => disableVRButton('头显检测失败；可先用电脑模式游玩。'));
}

detectXR();

startDeskEl.addEventListener('click', enterDesktop);
startVREl.addEventListener('click', enterVR);
xrbtnEl.addEventListener('click', enterVR);

/* ————————————————— XR 会话切换 ————————————————— */

renderer.xr.addEventListener('sessionstart', () => {
  started = true;
  // 清空桌面阶段残留在手柄上的状态，交由 XR 重新握手
  player.controllers.forEach(c => {
    c.userData.connected = false;
    c.userData.handedness = null;
    c.userData.selectDown = false;
    c.userData.squeezeDown = false;
  });
  if (document.pointerLockElement) document.exitPointerLock();
  audio.resume();

  bootEl.classList.add('hidden');
  deskhelpEl.classList.add('hidden');
  xrbtnEl.classList.remove('show');
  hud.showToast('欢迎来到废弃飞船修复舱 · 先确认远处的工作台', 3.4);
});

renderer.xr.addEventListener('sessionend', () => {
  // 把 XR 里的转向衔接回桌面视角
  player.yaw = player.rig.rotation.y;
  player.pitch = 0;
  deskhelpEl.classList.remove('hidden');
  if (xrSupported) xrbtnEl.classList.add('show');
});

/* ————————————————— 主循环 ————————————————— */
const clock = new THREE.Clock();

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  player.update(dt);
  if (started) game.update(dt);
  renderer.render(scene, camera);
});
