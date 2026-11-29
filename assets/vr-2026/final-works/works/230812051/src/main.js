import * as THREE from 'three';
import { Assets } from './assets.js';
import { LAYOUT, terrainHeight } from './layout.js';
import { createWorld } from './world.js';
import { Particles } from './particles.js';
import { UI } from './ui.js';
import { Player } from './player.js';
import { Interactions } from './interactions.js';
import { Sound } from './audio.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const errBox = document.getElementById('err');
function showError(msg) {
  errBox.style.display = 'block';
  errBox.textContent = String(msg);
  console.error(msg);
}
window.addEventListener('error', (e) => {
  const msg = String(e.message || '');
  if (/pointer ?lock/i.test(msg)) return;
  showError(e.error?.stack || msg);
});
window.addEventListener('unhandledrejection', (e) => {
  const msg = String(e.reason?.message || e.reason || '');
  if (/pointer ?lock/i.test(msg)) return;
  showError(e.reason?.stack || msg);
});

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: true, powerPreference: 'high-performance', alpha: false
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.03;
renderer.xr.enabled = true;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.05, 400);
camera.rotation.order = 'YXZ';

const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);

const audio = new Sound();
const assets = new Assets();

let world, particles, ui, player, interactions;
let started = false;

const clock = new THREE.Clock();

/* ---------------- 后期：Bloom + 调色 + 暗角 ---------------- */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.34 },
    uSaturation: { value: 1.06 },
    uContrast: { value: 1.08 },
    uWarm: { value: 1.0 }
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uVignette, uSaturation, uContrast, uWarm;
    varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      // 暖高光 / 冷阴影
      c += uWarm * vec3(0.035, 0.018, -0.020) * smoothstep(0.45, 0.95, l);
      c += uWarm * vec3(-0.012, 0.0, 0.022) * (1.0 - smoothstep(0.05, 0.5, l));
      // 对比与饱和
      c = (c - 0.5) * uContrast + 0.5;
      float g = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(g), c, uSaturation);
      // 暗角
      vec2 p = vUv - 0.5;
      float v = smoothstep(0.95, 0.32, length(p) * 1.25);
      c *= mix(1.0, v, uVignette);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }
  `
};

const composerTarget = new THREE.WebGLRenderTarget(1, 1, {
  type: THREE.HalfFloatType,
  samples: 4
});
const composer = new EffectComposer(renderer, composerTarget);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight), 0.6, 0.45, 1.0
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());
const gradePass = new ShaderPass(GradeShader);
composer.addPass(gradePass);
composer.setPixelRatio(renderer.getPixelRatio());
composer.setSize(window.innerWidth, window.innerHeight);

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', onResize);

async function boot() {
  const loading = document.getElementById('loading');
  const fill = document.getElementById('loadfill');
  const pct = document.getElementById('loadpct');

  await assets.load((p) => {
    fill.style.width = `${Math.round(p * 100)}%`;
    pct.textContent = `${Math.round(p * 100)}%`;
  });

  scene.background = new THREE.Color(0x05090f);
  world = createWorld(scene, assets);
  particles = new Particles(scene);
  world.particles = particles;
  ui = new UI({ camera });
  ui.setCounts({ mushroom: 0, flower: 0, leaf: 0, star: 0 });

  player = new Player({ renderer, scene, camera, rig });
  rig.rotation.y = 0;
  rig.position.set(LAYOUT.spawn.x, terrainHeight(LAYOUT.spawn.x, LAYOUT.spawn.z), LAYOUT.spawn.z);

  interactions = new Interactions({ scene, assets, player, ui, audio, world, particles });
  ui.setCounts(interactions.inventory);

  player.onXRChange = (xr) => {
    ui.setXR(xr);
    if (xr) {
      document.getElementById('start').classList.add('hide');
      if (document.pointerLockElement) document.exitPointerLock?.();
    } else {
      document.getElementById('hud').classList.add('on');
    }
  };

  loading.classList.add('hide');
  document.getElementById('hud').classList.add('on');

  // 调试入口（浏览器控制台 / 自动化测试使用）
  window.__vr = { scene, camera, renderer, player, world, interactions, particles, ui, audio };

  // 预渲染一帧，避免进入时黑屏
  renderer.render(scene, camera);
}

function startExperience() {
  if (started) return;
  started = true;
  audio.init();
  audio.resume();
  player.enabled = true;
  ui.setXR(false);
  document.getElementById('start').classList.add('hide');
  document.getElementById('hud').classList.add('on');
  ui.setCounts(interactions.inventory);
  ui.message('循微光，入森境', '采下发光的植物，在星之湖垂钓，再把馈赠交给祭坛', '序', 8);
  setTimeout(() => {
    ui.hint('微光小径通向森林深处', 8);
  }, 1200);
  setTimeout(() => player.lock(), 400);
}

document.getElementById('btn-start').addEventListener('click', () => {
  audio.init();
  startExperience();
});

document.getElementById('btn-vr').addEventListener('click', async () => {
  audio.init();
  startExperience();
  try {
    if (!navigator.xr) {
      ui.toast('当前浏览器不支持 WebXR');
      return;
    }
    const supported = await navigator.xr.isSessionSupported('immersive-vr');
    if (!supported) {
      ui.toast('未检测到可用的 VR 头显');
      return;
    }
    let session;
    try {
      session = await navigator.xr.requestSession('immersive-vr', {
        optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking', 'layers']
      });
    } catch (e) {
      session = await navigator.xr.requestSession('immersive-vr');
    }
    renderer.xr.setReferenceSpaceType('local-floor');
    await renderer.xr.setSession(session);
    ui.setXR(true);
  } catch (err) {
    showError(`进入 VR 失败：${err.message || err}`);
  }
});

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  if (world) {
    if (started) {
      player.update(dt);
      world.update(dt, t);
      interactions.update(dt, t);
    } else {
      world.update(dt, t);
    }
    particles.update(dt, t);
    if (ui) ui.update(dt);
  }

  // VR 下直出，桌面端走后期（Bloom / 调色）
  if (renderer.xr.isPresenting) {
    renderer.render(scene, camera);
  } else {
    composer.render();
  }
});

boot().catch((e) => showError(e.stack || e.message));

