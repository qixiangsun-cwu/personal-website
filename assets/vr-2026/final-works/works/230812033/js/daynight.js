/* =====================================================================
   Dream Room · 昼夜切换（Day / Night）
   ---------------------------------------------------------------------
   用户需求
     · 走到窗边出现提示，可切换外面是白天还是黑夜
     · 白天：房间所有灯自动关闭（默认状态就是灯全关）
     · 黑夜：所有灯自动打开；窗外换成星空 + 月亮
     · 每盏会发光的家具另外有独立开关（F 键，见 index.html 的绑定）

   实现原则
     不重建任何几何、不增删光源 —— 只是在两套参数之间做 0.85s 的插值：
     天空球三层颜色、云、太阳/月亮/星星、室外树木山丘草地、
     环境光四件套、窗口光斑、玻璃反光。插值完就停，不是每帧常驻开销。

   为什么不用雾/后处理
     整个项目是纯 Lambert + Basic 的低多边形风格，加后处理会破坏
     "干净通透"的观感，也吃性能（10 万三角面预算）。
     直接把颜色和光强压低，画面自然变夜色，且和现有材质完全兼容。
   ===================================================================== */
import * as THREE from 'three';
import { makeRadialTex } from './environment.js?v=1119b';
import { setAllLamps, lampStates } from './lamp.js?v=1119b';

const FADE = 0.85;              // 过渡时长（秒）
const NIGHT_TINT = new THREE.Color(0x2a3560);   // 夜色叠加色

/* 两套参数：都是"肉眼调过"的值，直接改这里就能整体变亮/变暗 */
const DAY = {
  skyTop: new THREE.Color(0x8ec5f0),
  skyMid: new THREE.Color(0xcfe7fb),
  skyBot: new THREE.Color(0xffe9d6),
  hemi: 2.00, key: 1.50, rim: 0.80, bounce: 0.40,
  cloudOp: 0.92, cloudColor: new THREE.Color(0xffffff),
  outdoor: 1.00,
  windowGlow: 1.00,
  glass: 0.14,
};

const NIGHT = {
  skyTop: new THREE.Color(0x0a1230),
  skyMid: new THREE.Color(0x1b2a4e),
  skyBot: new THREE.Color(0x3b3a5e),
  hemi: 0.62, key: 0.10, rim: 0.42, bounce: 0.08,
  cloudOp: 0.20, cloudColor: new THREE.Color(0x9fb2d6),
  outdoor: 0.30,
  windowGlow: 0.10,
  glass: 0.05,
};

export function createDayNight(ctx) {
  const {
    scene, skyCtx, outdoor, lights, windowGlow, glassMat,
    ROOM, WIN, S, toast, getPos, isActive, hintEl,
  } = ctx;

  const HW = ROOM.w / 2;
  let k = 0;                 // 0 = 白天，1 = 黑夜（当前插值值）
  let target = 0;
  let modeName = 'day';
  let near = false;

  /* ---------------------------------------------------------------
     1. 月亮 + 星星（只建一次，靠 opacity 淡入淡出）
     --------------------------------------------------------------- */
  /* 月亮放在窗的方位（和太阳同一侧，略偏），高度压到从窗内抬头就能看见 */
  const moonPos = new THREE.Vector3(-0.52, 0.26, 0.10).normalize().multiplyScalar(78);

  const moon = new THREE.Mesh(
    new THREE.CircleGeometry(4.4, 26),
    new THREE.MeshBasicMaterial({
      color: 0xe9f1ff, transparent: true, opacity: 0, fog: false, depthWrite: false,
    })
  );
  moon.position.copy(moonPos);
  moon.lookAt(0, 0, 0);
  moon.name = 'moonDisc';
  moon.renderOrder = -9;
  moon.frustumCulled = false;
  moon.raycast = () => {};
  scene.add(moon);

  const moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeRadialTex('rgba(214,230,255,0.80)', 'rgba(180,205,255,0)', 256),
    transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending, fog: false,
  }));
  moonHalo.position.copy(moonPos);
  moonHalo.scale.setScalar(30);
  moonHalo.renderOrder = -9;
  moonHalo.frustumCulled = false;
  moonHalo.raycast = () => {};
  scene.add(moonHalo);

  /* 星星：固定种子，位置每次一致（方便截图比对） */
  const starGeo = new THREE.BufferGeometry();
  {
    let seed = 20261118;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const pos = [];
    for (let i = 0; i < 420; i++) {
      const az = rnd() * Math.PI * 2;
      const el = Math.asin(0.06 + rnd() * 0.92);       // 只在地平线以上
      const R = 82 + rnd() * 6;
      pos.push(
        Math.cos(az) * Math.cos(el) * R,
        Math.sin(el) * R,
        Math.sin(az) * Math.cos(el) * R
      );
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  }
  const starMat = new THREE.PointsMaterial({
    color: 0xffffff, size: 0.62, sizeAttenuation: true,
    transparent: true, opacity: 0, depthWrite: false, fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.name = 'nightStars';
  stars.renderOrder = -9;
  stars.frustumCulled = false;
  stars.raycast = () => {};
  scene.add(stars);

  /* ---------------------------------------------------------------
     2. 需要一起压暗的室外材质（草地/山丘/树丛）
     --------------------------------------------------------------- */
  const tints = [];
  function collectTints(root) {
    if (!root) return;
    root.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m || !m.color || m.userData.__dnBase) continue;
        m.userData.__dnBase = m.color.clone();
        tints.push(m);
      }
    });
  }
  collectTints(skyCtx.ground);
  (skyCtx.hills || []).forEach(collectTints);
  collectTints(outdoor);

  /* 云的两个共享材质 */
  const cloudMats = new Set();
  if (skyCtx.clouds) {
    skyCtx.clouds.traverse((o) => {
      if (o.isMesh && o.material) cloudMats.add(o.material);
    });
  }

  if (skyCtx.sun && skyCtx.sun.material) skyCtx.sun.material.transparent = true;

  /* ---------------------------------------------------------------
     3. 把"插值值 k"应用到整个场景
     --------------------------------------------------------------- */
  const _c = new THREE.Color();
  const lerp = (a, b) => a + (b - a) * k;

  function apply() {
    const u = skyCtx.uniforms;
    if (u) {
      u.topColor.value.lerpColors(DAY.skyTop, NIGHT.skyTop, k);
      u.midColor.value.lerpColors(DAY.skyMid, NIGHT.skyMid, k);
      u.botColor.value.lerpColors(DAY.skyBot, NIGHT.skyBot, k);
    }

    /* 太阳 / 月亮 / 星星 */
    if (skyCtx.sun && skyCtx.sun.material) skyCtx.sun.material.opacity = Math.max(0, 1 - k * 1.6);
    if (skyCtx.sun) skyCtx.sun.visible = k < 0.62;
    for (const h of (skyCtx.halos || [])) {
      if (h.material) h.material.opacity = Math.max(0, 1 - k * 1.8);
      h.visible = k < 0.62;
    }
    moon.material.opacity = Math.min(1, Math.max(0, k * 1.2 - 0.1));
    moon.visible = k > 0.05;
    moonHalo.material.opacity = Math.min(1, Math.max(0, k - 0.05));
    moonHalo.visible = k > 0.05;
    starMat.opacity = k;

    /* 云：白天蓬松发白，夜里压暗成灰蓝剪影 */
    for (const m of cloudMats) {
      m.opacity = lerp(DAY.cloudOp, NIGHT.cloudOp);
      m.color.lerpColors(DAY.cloudColor, NIGHT.cloudColor, k);
    }

    /* 室外的草地 / 山丘 / 树丛 */
    for (const m of tints) {
      const base = m.userData.__dnBase;
      _c.copy(base).lerp(NIGHT_TINT, k * 0.62).multiplyScalar(lerp(1, NIGHT.outdoor, k));
      m.color.copy(_c);
    }

    /* 室内环境光四件套 */
    if (lights) {
      if (lights.hemi) lights.hemi.intensity = lerp(DAY.hemi, NIGHT.hemi);
      if (lights.key) lights.key.intensity = lerp(DAY.key, NIGHT.key);
      if (lights.rim) lights.rim.intensity = lerp(DAY.rim, NIGHT.rim);
      if (lights.bounce) lights.bounce.intensity = lerp(DAY.bounce, NIGHT.bounce);
    }

    /* 窗口光斑 / 玻璃反光 */
    if (windowGlow && windowGlow.material) {
      windowGlow.material.opacity = lerp(DAY.windowGlow, NIGHT.windowGlow);
    }
    if (glassMat) glassMat.opacity = lerp(DAY.glass, NIGHT.glass);
  }

  /* ---------------------------------------------------------------
     4. 状态切换
     --------------------------------------------------------------- */
  function syncS() {
    if (!S || !S.light) return;
    S.light.mode = modeName;
    S.light.nightK = +k.toFixed(2);
    S.light.lamps = lampStates();
  }

  function setMode(mode, opt = {}) {
    const night = mode === 'night';
    modeName = night ? 'night' : 'day';
    target = night ? 1 : 0;
    if (opt.immediate) {
      k = target;
      apply();
    }
    /* 需求：白天灯全关、黑夜灯全开（每盏灯的单独开关会让位给这个总规则） */
    if (!opt.keepLamps) setAllLamps(night);
    syncS();
    updateHint();
    return modeName;
  }

  function toggle() {
    return setMode(modeName === 'night' ? 'day' : 'night');
  }

  /* ---------------------------------------------------------------
     5. 窗边提示
     --------------------------------------------------------------- */
  function nearWindow() {
    const p = getPos && getPos();
    if (!p) return false;
    return p.x < -HW + 1.45 && Math.abs(p.z - WIN.z) <= WIN.W / 2 + 0.8;
  }

  function updateHint() {
    if (!hintEl) return;
    hintEl.textContent = modeName === 'night'
      ? '窗边 · 按 G 切换昼夜（现在：夜晚）'
      : '窗边 · 按 G 切换昼夜（现在：白天）';
  }

  /* G 键：只有站在窗边、且处于第一人称 / VR 时才响应 */
  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.key.toLowerCase() !== 'g') return;
    if (!isActive || !isActive()) return;
    if (!nearWindow()) {
      toast && toast('走到窗边（左侧大窗）就能切换昼夜');
      return;
    }
    const m = toggle();
    toast && toast(m === 'night' ? '天黑了 · 房间的灯自动亮起' : '天亮了 · 房间的灯自动关闭');
    e.preventDefault();
  });

  /* ---------------------------------------------------------------
     6. 每帧：提示条淡入淡出 + 过渡插值 + 星星轻微闪烁
     --------------------------------------------------------------- */
  let twinkle = 0;
  function update(dt) {
    /* 提示条：只在"第一人称/VR + 站在窗边"时淡入 */
    const n = !!(isActive && isActive()) && nearWindow();
    if (n !== near) {
      near = n;
      if (hintEl) hintEl.classList.toggle('on', n);
    }

    if (k !== target) {
      const step = dt / FADE;
      k += Math.sign(target - k) * Math.min(step, Math.abs(target - k));
      if (Math.abs(k - target) < 0.002) k = target;
      apply();
      syncS();
    }

    if (k > 0.02) {
      twinkle += dt;
      starMat.opacity = k * (0.78 + 0.22 * Math.sin(twinkle * 2.2));
    }
  }

  /* 初始：白天 + 灯全关 */
  apply();
  updateHint();

  return {
    setMode, toggle, update, nearWindow,
    mode: () => modeName,
    isNight: () => modeName === 'night',
    get nightK() { return k; },
    /** 调试用：直接设某个插值比例 */
    setK: (v) => { k = THREE.MathUtils.clamp(v, 0, 1); target = k; apply(); },
  };
}
