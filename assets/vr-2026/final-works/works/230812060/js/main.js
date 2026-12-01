/**
 * main.js — 会话 / 渲染循环 / 引导
 */
import * as THREE from 'three';
import { World } from './world.js?v=20261116h';
import { Physics } from './physics.js?v=20261116h';
import { XRRig } from './xr-rig.js?v=20261116h';
import { Hud } from './hud.js?v=20261116h';
import { AudioEngine } from './audio.js?v=20261116h';
import { Interactions } from './interactions.js?v=20261116h';
import { Story } from './story.js?v=20261116h';
import { Perf } from './perf.js?v=20261116h';
import { XrPanel } from './xr-panel.js?v=20261116h';
import { S } from './state.js?v=20261116h';
import { SCENES, PUZZLE_ORDER } from './config.js?v=20261116h';
import { MusicEngine } from './music.js?v=20261116h';
import { BrightnessMenu } from './brightness.js?v=20261116h';
import { readSave, hasSave, saveGame } from './save.js?v=20261116h';

const app = document.getElementById('app');

const boot = {
  screen: document.getElementById('boot'),
  fill: document.getElementById('bootFill'),
  text: document.getElementById('bootText'),
  enter: document.getElementById('btnEnter'),
  vr: document.getElementById('btnVR'),
  ar: document.getElementById('btnAR'),
  load: document.getElementById('btnLoad'),
  hint: document.getElementById('bootHint')
};

/* ---------- 渲染器 ---------- */

// alpha: true 仅为「彩透开场」（immersive-ar）服务；普通模式仍是不透明清屏
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: true });
renderer.setClearAlpha(1);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.05, 120);
scene.add(camera);

/* ---------- 系统 ---------- */

const physics = new Physics();
const audio = new AudioEngine();
const music = new MusicEngine(audio);
const hud = new Hud(camera);
let world;
let rig;
let ix;
let story;
let perf;
let bright;
let xrPanel;
let started = false;
let arIntro = false;

const clock = new THREE.Clock();

async function boot0() {
  setProgress(0.04, '初始化物理引擎…');
  const mode = await physics.init();
  console.info('[boot] physics mode =', mode);

  world = new World(renderer, scene, physics);
  setProgress(0.10, '装载 8 个场景…');
  await world.load((p, label) => setProgress(0.10 + p * 0.72, label));

  setProgress(0.86, '装配玩家与交互…');
  rig = new XRRig(renderer, scene, camera, physics, audio);
  rig.attachWorld(world);
  world.setCamera(camera);

  ix = new Interactions({ scene, camera, world, rig, hud, audio, physics, story: null });
  story = new Story({ scene, world, hud, audio, rig, interactions: ix, physics, camera, music });
  ix.story = story;
  story.onExitXR = exitXR;
  perf = new Perf({ renderer, camera, hud, audio });
  // 手腕菜单：亮度 + 提示 / 重开本幕 / 退出 VR
  bright = new BrightnessMenu({
    renderer, rig, camera,
    onHint: () => {
      const text = story ? story.hintText() : '';
      if (text) hud.toast(text, 4200, true);
    },
    onRestart: () => {
      if (!story) return;
      // 结局界面上「重开本幕」按整局复位处理，否则会留下结算面板
      if (story.finished) { story.restart(); return; }
      if (story.currentScene) story.travel(story.currentScene);
    },
    onExit: () => exitXR()
  });
  xrPanel = new XrPanel({ rig, ix, perf, hud, S });
  rig.onReset = () => hud.toast('视角已重置');

  // 舒适度：Snap 转向 / 传送落地时快速黑屏（桌面与头显通用）
  rig.onComfort = (kind) => hud.blink(kind === 'turn' ? 0.16 : 0.26);

  // 失败 / 无效操作：低音 + 双手短震 + 准星抖动
  const FAIL_RE = /未解锁|还没|还差|不足|无法|不能|打不开|锁着|没有反应|需要先|缺少|尚未/;
  hud.onToast = (text) => {
    if (!FAIL_RE.test(text)) return;
    audio.sfx('wrong');
    rig.hapticBoth(0.4, 70);
    hud.shakeCrosshair();
  };

  setProgress(0.96, '准备就绪');
  boot.enter.disabled = false;

  // 存档
  const saved = readSave();
  boot.load.disabled = !saved;
  if (saved) boot.load.textContent = `读取存档 · ${saved.scene} 场景`;
  else boot.load.title = '暂无存档';

  const supported = await checkVR();
  boot.vr.disabled = !supported;
  if (!supported) boot.vr.title = '当前浏览器不支持 immersive-vr';
  boot.vr.textContent = supported ? '进入 VR' : 'VR 不可用';

  const arSupported = await checkAR();
  boot.ar.disabled = !arSupported;
  boot.ar.title = arSupported ? '彩透开场：先看见真实房间' : '当前设备不支持 immersive-ar';

  setProgress(1, '点击「进入旧宅」开始');
  boot.hint.textContent = supported
    ? '检测到 WebXR。PICO 头显内点击「进入 VR」；桌面可用键鼠预览。'
    : '桌面浏览器可用键鼠预览：WASD 移动 · 鼠标转向 · 按住左键拖拽物件 · E 交互 · 空格 传送';
}

function setProgress(p, label) {
  boot.fill.style.width = `${Math.round(p * 100)}%`;
  if (label) boot.text.textContent = label;
}

async function checkVR() {
  if (!navigator.xr) return false;
  try {
    // 某些浏览器（无设备 / 无头模式）里 isSessionSupported 会一直不 resolve，加超时兜底
    return await Promise.race([
      navigator.xr.isSessionSupported('immersive-vr'),
      new Promise((r) => setTimeout(() => r(false), 1800))
    ]);
  } catch (e) {
    return false;
  }
}

async function checkAR() {
  if (!navigator.xr) return false;
  try {
    return await Promise.race([
      navigator.xr.isSessionSupported('immersive-ar'),
      new Promise((r) => setTimeout(() => r(false), 1800))
    ]);
  } catch (e) {
    return false;
  }
}

/* ---------- 启动 ---------- */

async function start(opts = {}) {
  if (started) return;
  started = true;

  S.startedAt = performance.now();
  S.mode = effectiveMode();
  await audio.init();
  audio.startAmbience();

  boot.screen.classList.add('hidden');
  hud.show(true);
  hud.setPuzzles(PUZZLE_ORDER, new Set());

  if (!opts.fromSave) await story.travel('01');
  renderer.setAnimationLoop(loop);
}

function effectiveMode() {
  if (!renderer.xr.isPresenting) return 'pc';
  return renderer.xr.getSession() && renderer.xr.getSession().mode === 'immersive-ar' ? 'ar' : 'vr';
}

boot.enter.addEventListener('click', () => start());

boot.load.addEventListener('click', async () => {
  const data = readSave();
  if (!data) return;
  await start({ fromSave: true });
  await story.restore(data);
});

boot.vr.addEventListener('click', async () => {
  const session = await requestVRSession();
  if (session) {
    if (!started) {
      await audio.init();
      audio.startAmbience();
      boot.screen.classList.add('hidden');
      hud.show(true);
      await story.travel('01');
      renderer.setAnimationLoop(loop);
      started = true;
    }
    renderer.xr.setSession(session);
  }
});

async function requestVRSession() {
  if (!navigator.xr) return null;
  const opts = {
    requiredFeatures: ['local-floor'],
    optionalFeatures: ['bounded-floor', 'hand-tracking', 'layers', 'eye-tracking']
  };
  try {
    return await navigator.xr.requestSession('immersive-vr', opts);
  } catch (err) {
    console.warn('[xr] 首次请求失败，回退 local 参考空间', err);
    try {
      return await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local', 'hand-tracking'] });
    } catch (e2) {
      console.error('[xr] 无法进入 VR', e2);
      hud.toast('无法进入 VR：' + (e2.message || e2.name));
      return null;
    }
  }
}

/* ---------- 彩透开场（immersive-ar，可选） ---------- */

let arPanel = null;
let arTimer = null;

boot.ar.addEventListener('click', async () => {
  const session = await requestARSession();
  if (!session) return;
  arIntro = true;
  await audio.init();
  audio.startAmbience();
  boot.screen.classList.add('hidden');
  renderer.xr.setReferenceSpaceType('local');
  renderer.xr.setSession(session);
  enterARIntro(session);
  renderer.setAnimationLoop(loop);
});

async function requestARSession() {
  if (!navigator.xr) return null;
  try {
    return await navigator.xr.requestSession('immersive-ar', {
      optionalFeatures: ['local-floor', 'hit-test', 'dom-overlay']
    });
  } catch (err) {
    console.error('[xr] 无法进入 AR', err);
    hud.toast('彩透不可用：' + (err.message || err.name));
    return null;
  }
}

function enterARIntro(session) {
  scene.background = null;
  scene.fog = null;
  renderer.setClearAlpha(0);
  if (world) world.root.visible = false;

  if (!arPanel) {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const c = canvas.getContext('2d');
    c.fillStyle = 'rgba(6,8,9,0.62)';
    c.fillRect(0, 0, 1024, 512);
    c.strokeStyle = 'rgba(201,160,90,0.75)';
    c.lineWidth = 4;
    c.strokeRect(16, 16, 992, 480);
    c.textAlign = 'center';
    c.fillStyle = '#c9a05a';
    c.font = '400 30px "Microsoft YaHei", sans-serif';
    c.fillText('1937 · 江南古镇 · 沈家宅', 512, 132);
    c.fillStyle = '#efe6d2';
    c.font = '500 116px "Source Han Serif SC","Songti SC",serif';
    c.fillText('夜 叩 门', 512, 262);
    c.fillStyle = 'rgba(232,226,211,0.72)';
    c.font = '400 30px "Microsoft YaHei", sans-serif';
    c.fillText('旧宅回魂 · 彩透开场', 512, 336);
    c.fillStyle = 'rgba(201,160,90,0.85)';
    c.font = '400 24px "Microsoft YaHei", sans-serif';
    c.fillText('看清你所在的房间 · 抬手即可进入旧宅', 512, 412);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    arPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.46),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })
    );
    arPanel.position.set(0, -0.02, -1.05);
    camera.add(arPanel);
  }
  arPanel.visible = true;

  const leave = () => {
    try { session.removeEventListener('select', leave); } catch (e) { /* noop */ }
    if (arTimer) { clearTimeout(arTimer); arTimer = null; }
    try { session.end(); } catch (e) { /* noop */ }
  };
  session.addEventListener('select', leave);
  arTimer = setTimeout(leave, 6500);
}

function leaveARIntro() {
  arIntro = false;
  if (arTimer) { clearTimeout(arTimer); arTimer = null; }
  if (arPanel) arPanel.visible = false;
  if (world) world.root.visible = true;
  renderer.setClearAlpha(1);
}

/** 结束 XR 会话；桌面预览下提示即可。 */
async function exitXR() {
  const session = renderer.xr.getSession ? renderer.xr.getSession() : null;
  if (session) {
    try {
      await session.end();
      hud.toast('已结束 VR 会话');
    } catch (err) {
      console.warn('[xr] 结束会话失败', err);
    }
    return;
  }
  hud.toast('当前为桌面预览 · 按 Esc 释放鼠标');
}

/* ---------- 会话事件 ---------- */

renderer.xr.addEventListener('sessionstart', () => {
  rig.setXRMode(true);
  hud.setVRVisible(!arIntro);
  document.body.classList.add('in-xr');
  S.mode = effectiveMode();
  audio.init();
});

renderer.xr.addEventListener('sessionend', () => {
  rig.setXRMode(false);
  hud.setVRVisible(false);
  document.body.classList.remove('in-xr');
  S.mode = 'pc';

  if (arIntro) {
    // 彩透开场结束：回到不透明清屏，接着正常开局
    leaveARIntro();
    renderer.xr.setReferenceSpaceType('local-floor');
    if (!started) start();
    return;
  }
  if (started) saveGame(S);
});

/* ---------- 循环 ---------- */

const _forward = new THREE.Vector3();

function loop() {
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;

  if (rig) rig.update(dt);
  if (ix) ix.update(dt);
  if (story) story.update(dt, t);
  if (world) world.update(dt, t);
  if (physics) physics.step(dt);
  if (hud) hud.update(dt);
  if (audio) audio.updateListener(camera);
  if (music) music.update(dt);
  if (bright) bright.update(dt);
  if (xrPanel) xrPanel.update(dt);

  // 走动时的隧道遮罩防晕（强度由工程面板控制）
  if (hud && rig) {
    const active = rig.moving > 0.35 && rig.renderer.xr.isPresenting;
    const strength = rig.settings ? rig.settings.vignette : 0.5;
    hud.vignette(active ? Math.min(0.75, rig.moving * strength) : 0);
  }

  renderer.render(scene, camera);
  if (perf) perf.tick(dt, S.elapsed);
}

/* ---------- 窗口 ---------- */

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (!renderer.xr.isPresenting) renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

/* ---------- 帮助 / 静音 ---------- */

const help = document.getElementById('help');
document.addEventListener('toggle-help', () => {
  help.classList.toggle('hidden');
});
document.getElementById('btnHelpClose').addEventListener('click', () => {
  help.classList.add('hidden');
  if (!renderer.xr.isPresenting) renderer.domElement.requestPointerLock?.();
});
document.addEventListener('toggle-mute', () => {
  audio.setMuted(!audio.muted);
  hud.toast(audio.muted ? '已静音' : '声音开启');
});

/* ---------- 性能面板 / 一键重置 ---------- */

document.addEventListener('keydown', (e) => {
  if (e.repeat || !started) return;
  if (e.code === 'KeyP') {
    if (!perf) return;
    perf.toggle();
    hud.toast(perf.visible ? '性能面板：开' : '性能面板：关');
  }
  if (e.code === 'KeyR') {
    if (!rig) return;
    rig.resetView();
    hud.toast('视角已重置 · 回到本场景入口');
  }
  if (e.code === 'KeyN') toggleDemo();
});

document.getElementById('btnRestart').addEventListener('click', () => story.restart());
/* 彩蛋：结局后去后院枯井，看完灵界再回来重开 */
document.getElementById('btnBackyard').addEventListener('click', async () => {
  document.getElementById('ending').classList.add('hidden');
  story._dropEndingPanel();
  story.finished = false;      // 彩蛋里仍可与抉择卡交互
  story.flag('eggOpen', true);
  hud.show(true);
  await story.travel('07');
});
document.getElementById('btnFree').addEventListener('click', async () => {
  document.getElementById('ending').classList.add('hidden');
  story._dropEndingPanel();
  hud.show(true);
  await story.travel('06');
  const back = world.find('PROP_结局返回字牌');
  if (back) back.visible = true;
});

/* ---------- 演示菜单 ---------- */

const demoPanel = document.getElementById('demo');
const demoBtn = document.getElementById('btnDemo');

function buildDemoMenu() {
  if (demoPanel.dataset.built) return;
  demoPanel.dataset.built = '1';
  for (const s of SCENES) {
    if (s.egg) continue;   // 07 枯井 / 08 灵界层为结局后的彩蛋，不在演示菜单里列出
    const b = document.createElement('button');
    b.className = 'demo-item';
    b.innerHTML = `<b>${s.id}</b><span>${s.name}</span>`;
    b.addEventListener('click', async () => {
      demoPanel.classList.add('hidden');
      if (!story) return;
      await story.travel(s.id);
    });
    demoPanel.appendChild(b);
  }
  const tip = document.createElement('p');
  tip.className = 'demo-tip';
  tip.textContent = '一键跳场景 · N 键开合';
  demoPanel.appendChild(tip);
}

function toggleDemo() {
  if (!started || !story) return;
  buildDemoMenu();
  demoPanel.classList.toggle('hidden');
}

demoBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleDemo();
});

/* ---------- 启动 ---------- */

boot0().catch((err) => {
  console.error(err);
  boot.text.textContent = `装载失败：${err.message}`;
});

// 便于调试 / 验收：window.MN.S 为唯一状态对象
// 注意：必须用 getter 定义，Object.assign 会把此刻还是 undefined 的 world/rig 固化成值
window.MN = window.MN || {};
Object.defineProperties(window.MN, {
  THREE: { value: THREE, configurable: true },
  S: { get: () => S, configurable: true },
  world: { get: () => world, configurable: true },
  story: { get: () => story, configurable: true },
  ix: { get: () => ix, configurable: true },
  rig: { get: () => rig, configurable: true },
  hud: { get: () => hud, configurable: true },
  perf: { get: () => perf, configurable: true },
  xrPanel: { get: () => xrPanel, configurable: true },
  renderer: { value: renderer, configurable: true },
  scene: { value: scene, configurable: true },
  camera: { value: camera, configurable: true },
  physics: { value: physics, configurable: true },
  audio: { value: audio, configurable: true },
  music: { get: () => music, configurable: true },
  bright: { get: () => bright, configurable: true },
  exitXR: { value: exitXR, configurable: true },
  save: { value: () => saveGame(S), configurable: true },
  dump: { value: () => S.dump(), configurable: true }
});
window.__game = window.MN;

window.addEventListener('beforeunload', () => {
  if (started && !S.finished) saveGame(S);
});
