(function () {
  const params = new URLSearchParams(location.search);
  const SHOT = params.has('shot');
  const SHOT_VIEW = params.get('view');
  const SHOT_STATE = params.get('state');

  const canvas = document.getElementById('scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x11152a);
  scene.fog = new THREE.FogExp2(0x141830, 0.0068);

  // 温暖灯火夜：渐变天空穹顶（天顶深蓝 -> 地平线暖紫暮色）
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 16;
  skyCanvas.height = 512;
  const skyCtx = skyCanvas.getContext('2d');
  const skyGrad = skyCtx.createLinearGradient(0, 0, 0, 512);
  skyGrad.addColorStop(0, '#05070f');
  skyGrad.addColorStop(0.32, '#0c1428');
  skyGrad.addColorStop(0.47, '#1e2a4e');
  skyGrad.addColorStop(0.52, '#54405c');
  skyGrad.addColorStop(0.56, '#3a2e46');
  skyGrad.addColorStop(0.68, '#181524');
  skyGrad.addColorStop(1, '#0d0a14');
  skyCtx.fillStyle = skyGrad;
  skyCtx.fillRect(0, 0, 16, 512);
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.encoding = THREE.sRGBEncoding;
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(640, 24, 18),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }));
  scene.add(skyDome);

  const camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.05, 900);
  camera.rotation.order = 'YXZ';
  camera.position.set(0, 1.7, 18);
  const playerRig = new THREE.Group();
  playerRig.name = 'PlayerRig';
  let yaw = 0, pitch = -0.02;

  const clock = new THREE.Clock();
  const windSpinAxis = new THREE.Vector3(0, 0, 1);
  const windSpinQuat = new THREE.Quaternion();
  const rng = mulberry32(20261021);
  const clickables = [];
  const bursts = [];
  const state = { started: false, locked: false, dragMode: false, dragging: false, frozen: false,
    carrying: null, placed: { fire: false, earth: false, thunder: false, wind: false },
    revealed: { fire: false, earth: false, thunder: false, wind: false },
    coreAvailable: false, corePlaced: false, restoring: false, ending: false,
    endingSeen: false, cinematic: null, cinematicQueue: [], cinematicSaved: null,
    villageOverview: null,
    earthUnlocked: false,
    fireTrial: { stage: 0, matchHeld: false, lanternLit: false,
      hasLantern: false, aligned: false, doorOpen: false, doorReady: false,
      elementAvailable: false, elementTaken: false, inTrial: false },
    thunderUnlocked: false, windUnlocked: false,
    earthTrial: { stage: 0, solved: false, grabbed: false, ballMoved: false,
      elementTaken: false, inTrial: false },
    thunderTrial: { stage: 0, grabbing: false, chainsDone: 0,
      coverOpen: false, elementTaken: false, inTrial: false, failFlash: 0 },
    windTrial: { stage: 0, carrying: -1, placed: 0,
      cageOpen: false, elementTaken: false, inTrial: false } };

  // 1. 布局改为正交 H 型，解决所有对不齐和空气墙问题
  const ELEMENTS = [
    { key: 'fire', name: '火', color: 0xff7a3d, entrance: new THREE.Vector3(-22, 0, -8), source: new THREE.Vector3(-18, 2.2, -8), lamp: new THREE.Vector3(-12, 0, -8) },
    { key: 'earth', name: '地', color: 0xd8b25a, entrance: new THREE.Vector3(22, 0, -8), source: new THREE.Vector3(18, 2.2, -8), lamp: new THREE.Vector3(12, 0, -8) },
    { key: 'thunder', name: '雷', color: 0xb08cff, entrance: new THREE.Vector3(-22, 0, 8), source: new THREE.Vector3(-18, 2.2, 8), lamp: new THREE.Vector3(-12, 0, 8) },
    { key: 'wind', name: '风', color: 0x6dffc0, entrance: new THREE.Vector3(22, 0, 8), source: new THREE.Vector3(18, 2.2, 8), lamp: new THREE.Vector3(12, 0, 8) }
  ];
  const E = {};
  ELEMENTS.forEach(e => { E[e.key] = e; });

  const VILLAGE_VIEWS = {
    fire: { pos: new THREE.Vector3(7.5, 5.6, -34), look: new THREE.Vector3(0, 4.4, -41.5) },
    earth: { pos: new THREE.Vector3(4, 8.8, -44), look: new THREE.Vector3(17, 2.2, -58) },
    thunder: { pos: new THREE.Vector3(0, 9.5, -57), look: new THREE.Vector3(0, 4.5, -76) },
    wind: { pos: new THREE.Vector3(0, 9.5, -29), look: new THREE.Vector3(0, 4.5, -48) }
  };
  const districtBounds = new THREE.Box3();
  const districtCenter = new THREE.Vector3();
  const districtSize = new THREE.Vector3();

  function objectVisibleInScene(obj) {
    let cursor = obj;
    while (cursor) {
      if (!cursor.visible) return false;
      if (cursor === scene) break;
      cursor = cursor.parent;
    }
    return true;
  }

  function getDistrictView(key) {
    const base = VILLAGE_VIEWS[key];
    const fallback = {
      pos: base.pos.clone(),
      look: base.look.clone()
    };
    if (key !== 'earth') return fallback;

    // 地之试炼演出不写死麦田坐标：运行时寻找场景中实际可见的 Wheat
    // 模型并围绕其包围盒取景，只改变镜头，不改变任何模型位置。
    scene.updateMatrixWorld(true);
    districtBounds.makeEmpty();
    let wheatCount = 0;
    scene.traverse(obj => {
      if (obj.name !== 'Wheat' || !objectVisibleInScene(obj)) return;
      const box = new THREE.Box3().setFromObject(obj);
      if (box.isEmpty()) return;
      districtBounds.union(box);
      wheatCount++;
    });
    if (!wheatCount || districtBounds.isEmpty()) return fallback;

    districtBounds.getCenter(districtCenter);
    districtBounds.getSize(districtSize);
    const spread = Math.max(districtSize.x, districtSize.z, 8);
    const distance = Math.max(12, Math.min(26, spread * 1.35));
    const look = districtCenter.clone();
    look.y += Math.max(0.45, Math.min(2.0, districtSize.y * 0.4));
    return {
      pos: new THREE.Vector3(
        districtCenter.x - distance * 0.45,
        districtCenter.y + Math.max(7.5, districtSize.y + 5.5),
        districtCenter.z + distance
      ),
      look
    };
  }

  const CINEMATIC_TEXT = {
    fire: '村口路灯重新亮起，暖光再次照向归路',
    earth: '沉寂的田地重新泛起麦浪',
    thunder: '钟声响起，街灯一盏盏亮起',
    wind: '风车转动，帆布展开'
  };

  // ---------- materials（整体暖化的石材与木色） ----------
  const stone = new THREE.MeshStandardMaterial({ color: 0x454049, roughness: 0.94, metalness: 0.04 });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x2c2933, roughness: 0.96, metalness: 0.03 });
  const stoneWarm = new THREE.MeshStandardMaterial({ color: 0x5a534e, roughness: 0.9, metalness: 0.05 });
  const gold = new THREE.MeshStandardMaterial({ color: 0x9d7d4e, roughness: 0.42, metalness: 0.72 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x2b2e34, roughness: 0.5, metalness: 0.72 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x55402c, roughness: 0.9, metalness: 0.02 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x5a3a28, roughness: 0.85, metalness: 0.02 });
  const rock = new THREE.MeshStandardMaterial({ color: 0x333039, roughness: 1, metalness: 0 });

  function add(parent, geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function box(parent, w, h, d, mat, x, y, z) {
    return add(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z);
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function nearAngle(a, b, tol) {
    const d = Math.atan2(Math.sin(a - b), Math.cos(a - b));
    return Math.abs(d) < tol;
  }
  function makeTextTexture(text, color, w, h, font) {
    const c = document.createElement('canvas');
    c.width = w || 512; c.height = h || 128;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(8,12,20,.82)';
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = 'rgba(255,255,255,.16)';
    g.lineWidth = 3;
    g.strokeRect(4, 4, c.width - 8, c.height - 8);
    g.font = `bold ${font || 58}px "Microsoft YaHei", "Noto Sans SC", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = color;
    g.shadowBlur = 16;
    g.fillStyle = color;
    g.fillText(text, c.width / 2, c.height / 2 + 2);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }
  function makeFlowTexture() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 32;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 32);
    for (let i = 0; i < 2; i++) {
      const x = i * 128;
      const grad = g.createLinearGradient(x, 0, x + 96, 0);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.5, 'rgba(255,255,255,.55)');
      grad.addColorStop(0.78, 'rgba(255,255,255,1)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(x, 8, 96, 16);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(4, 1);
    return t;
  }
  function makeGridTexture() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#04131c'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#5fd8ff';
    g.lineWidth = 1.5;
    for (let i = 0; i <= 8; i++) {
      const p = i * 32;
      g.globalAlpha = i % 2 === 0 ? 0.7 : 0.25;
      g.beginPath(); g.moveTo(0, p); g.lineTo(256, p); g.stroke();
      g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 256); g.stroke();
    }
    g.globalAlpha = 0.9;
    g.strokeStyle = '#b8f3ff';
    g.lineWidth = 2;
    g.strokeRect(1, 1, 254, 254);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(4, 5);
    return t;
  }

  // ---------- lights（月光偏冷、环境偏暖，广场中心一点余温） ----------
  scene.add(new THREE.HemisphereLight(0x39496e, 0x1a120c, 0.48));
  const moonLight = new THREE.DirectionalLight(0xa3b4e6, 0.36);
  moonLight.position.set(38, 62, 30);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  moonLight.shadow.camera.left = -75;
  moonLight.shadow.camera.right = 75;
  moonLight.shadow.camera.top = 75;
  moonLight.shadow.camera.bottom = -75;
  moonLight.shadow.camera.far = 220;
  scene.add(moonLight);
  const fill = new THREE.PointLight(0x8d78a0, 0.42, 100, 2);
  fill.position.set(0, 24, 26);
  scene.add(fill);
  const hearthGlow = new THREE.PointLight(0xffb070, 0.36, 55, 2);
  hearthGlow.position.set(0, 8, -4);
  scene.add(hearthGlow);

  // ---------- world modules ----------
  const worldContext = {
    THREE, scene, ELEMENTS, clickables, rng, add, nearAngle, makeTextTexture,
    makeFlowTexture, makeGridTexture, stone, stoneDark, stoneWarm, gold, iron, wood, leather, rock
  };
  const plazaWorld = window.LanternWorld.plaza.create(worldContext);
  const {
    trialDoors, lamps, sources, conduits, heldOrb, heldLight,
    heartGroup, heartCore, coreOrb, coreHalo, heartLight, heartBeamMat,
    heartPulse, gridTex, barrierMat, northBarrier, bridgeMat,
    pathLanternMats, pathLight, flickerFlames
  } = plazaWorld;
  const villageWorld = window.LanternWorld.village.create(worldContext);
  const {
    village, villageClusters, villageFestival,
    villageFestivalLight, stars, moonGlow, embers, emberCount, emberSpeed
  } = villageWorld;
  // 外围地形：草地 + 环形山体
  window.LanternWorld.terrain.create(worldContext);
  // 手上元素球的晶体模型缓存标记（key -> 已挂载）
  const heldCrystals = {};
  // ---------- trial colliders ----------
  const trialColliders = [];

  // Trial modules receive only the shared scene/UI API they need.
  const trialContext = {
    THREE, scene, camera, state, E, clickables, rng, add, makeTextTexture,
    stone, stoneDark, stoneWarm, gold, iron, wood, heldOrb, heldLight,
    toast, updateHUD, updateTrialUI, burst, puff
  };

  // ---------- fire trial v2: passing the flame ----------
  const fireTrial = window.LanternTrials.fire.create(trialContext);
  fireTrial.build();
  const fireScene = fireTrial.scene;
  fireTrial.colliders.forEach(c => trialColliders.push(c));
  const setFireStage = fireTrial.setStage;
  const pickFireMatch = fireTrial.pickMatch;
  const pickupLantern = fireTrial.pickupLantern;
  const dropFireLantern = fireTrial.dropLantern;
  const getFireHint = fireTrial.getHint;
  const pickupWoodTorch = pickupLantern;
  const lightWoodTorch = () => {};
  const lightTorchStand = () => {};
  const burnFireVines = () => {};
  const takeFireElement = fireTrial.takeFireElement;
  const updateFireTrialV2 = fireTrial.update;

  // ---------- earth trial: the weighing slab ----------
  const earthTrial = window.LanternTrials.earth.create(trialContext);
  earthTrial.build();
  const earthScene = earthTrial.scene;
  const earthColliders = earthTrial.colliders;
  const setEarthStage = earthTrial.setStage;
  const pickEarthStone = earthTrial.pickStone;
  const placeEarthStone = earthTrial.placeStone;
  const dropEarthStone = earthTrial.dropStone;
  const takeEarthElement = earthTrial.takeElement;
  const updateEarthTrial = earthTrial.update;

  // ---------- thunder trial: the conductive circuit ----------
  const thunderTrial = window.LanternTrials.thunder.create(trialContext);
  thunderTrial.build();
  const thunderScene = thunderTrial.scene;
  const thunderColliders = thunderTrial.colliders;
  const setThunderStage = thunderTrial.setStage;
  const pickThunderRod = thunderTrial.pickRod;
  const placeThunderRod = thunderTrial.placeRod;
  const takeThunderElement = thunderTrial.takeElement;
  const updateThunderTrial = thunderTrial.update;

  // ---------- wind trial: the relayed gust ----------
  const windTrial = window.LanternTrials.wind.create(trialContext);
  windTrial.build();
  const windScene = windTrial.scene;
  const windColliders = windTrial.colliders;
  const setWindStage = windTrial.setStage;
  const takeWindElement = windTrial.takeElement;
  const updateWindTrial = windTrial.update;

  // ---------- HUD ----------
  const objectiveText = document.getElementById('objective-text');
  const hud = document.getElementById('hud');
  const crosshair = document.getElementById('crosshair');
  const hitLabel = document.getElementById('hitlabel');

  // ---------- 火殿对影：方向提示按钮 ----------
  // 对影阶段（提灯已点燃且未对齐）时显示；点击弹出方向提示（同 H 键）。
  // 指针锁定时浏览器不派发按钮点击，按钮点击前会先退出锁定。
  const fireHintBtn = document.createElement('button');
  fireHintBtn.textContent = '方向提示 (H)';
  fireHintBtn.id = 'fire-hint-btn';
  fireHintBtn.className = 'hint-action';
  fireHintBtn.style.display = 'none';
  document.body.appendChild(fireHintBtn);
  fireHintBtn.addEventListener('click', () => {
    if (document.pointerLockElement) document.exitPointerLock();
    toast(getFireHint());
  });
  let fireHintShown = null;
  function updateFireHintBtn() {
    const ft = state.fireTrial || {};
    const show = !!state.started && !SHOT && !window.__EDIT_MODE &&
      !!ft.lanternLit && !!ft.hasLantern && !ft.aligned;
    if (show !== fireHintShown) {
      fireHintShown = show;
      fireHintBtn.style.display = show ? 'block' : 'none';
    }
  }
  const toastEl = document.getElementById('toast');
  const startVeil = document.getElementById('start');
  const endingVeil = document.getElementById('ending');
  const controlsPanel = document.getElementById('controls');
  const helpBtn = document.getElementById('help-btn');
  const endingText = document.getElementById('ending-text');
  const chargeEl = document.getElementById('charge');
  const chargeLabel = document.getElementById('charge-label');
  const chargeFill = document.getElementById('charge-fill');
  const fadeEl = document.getElementById('fade');
  const cinematicCaption = document.getElementById('cinematic-caption');
  const cinematicKicker = document.getElementById('cinematic-kicker');
  const cinematicText = document.getElementById('cinematic-text');
  const trialTitle = document.getElementById('trial-title');
  const trialSteps = document.getElementById('trial-steps');
  const trialStatus = document.getElementById('trial-status');
  const trialStepEls = Array.from(document.querySelectorAll('.step'));
  const trialTitleH2 = trialTitle.querySelector('h2');
  const trialTitleP = trialTitle.querySelector('p');
  const trialStepSpans = trialStepEls.map(el => el.querySelector('span'));
  const FIRE_STEPS = ['拿起点燃的火柴', '用火柴点燃火灯', '提起火灯完成光影迷阵',
    '进入内室取回火元素', '把火元素带回火之灯'];
  const EARTH_STEPS = ['握住面前的迷你石盘', '倾斜石盘，让巨盘同步倾斜',
    '把石球滚进终点机关', '取走地元素', '把地元素带回地之灯'];
  const THUNDER_STEPS = ['按住第一颗金属球', '牵引闪电链避开漏电区', '依次连通四球形成电网',
    '取走雷元素', '把雷元素带回雷之灯'];
  const WIND_STEPS = ['拿起散落的挡风板', '把挡风板插进风带路径', '调整方向折射风带',
    '取走风元素', '把风元素带回风之灯'];
  let toastTimer = 0;

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  function placedCount() {
    return Object.keys(state.placed).filter(k => state.placed[k]).length;
  }

  // shot 模式下按视角只显示对应试炼的目标文案
  const SHOT_TRIAL = { fire: 'fire', hearth: 'fire', earth: 'earth',
    earthTray: 'earth', thunder: 'thunder', wind: 'wind' };

  function fireText() {
    const ft = state.fireTrial;
    if (!ft.lanternLit) return ft.matchHeld ? '靠近中央火灯，用火柴将它点燃' : '拿起点燃的火柴';
    if (!ft.hasLantern) return '提起已经点燃的火灯';
    if (!ft.aligned) return window.__VR_ACTIVE
      ? '举起提灯，移动手柄让雕像影子与壁画重合'
      : '举起提灯，让雕像影子与壁画重合（按 H 或点下方「方向提示」按钮）';
    if (!ft.doorReady) return '神鸟影已重合，等待内室石门升起';
    if (!ft.elementTaken) return '进入内室，取回火元素';
    return '把火元素带回火之灯';
  }
  function earthText() {
    const et = state.earthTrial;
    if (!et.solved) return et.ballMoved ? '倾斜掌中石盘，让巨型石球滚进终点机关' : '握住面前的迷你石盘，倾斜它';
    if (!et.elementTaken) return '终点机关已开，取走地元素';
    return '把地元素带回地之灯';
  }
  function thunderText() {
    const tt = state.thunderTrial;
    if (!tt.coverOpen) return tt.grabbing
      ? '按住不放，牵引闪电链避开红色漏电区'
      : `按住金属球拉出闪电链　已连通 ${tt.chainsDone} / 3 段`;
    if (!tt.elementTaken) return '电网已闭合，取走网中央的雷元素';
    return '把雷元素带回雷之灯';
  }
  function windText() {
    const wt = state.windTrial;
    if (!wt.cageOpen) return wt.carrying >= 0
      ? (window.__VR_ACTIVE
        ? '按扳机把挡风板插进地面，板面会朝向你站立的方向'
        : '单击把挡风板插进地面，板面会朝向你站立的方向')
      : `拾起挡风板折射风带　已插好 ${wt.placed} / 3`;
    if (!wt.elementTaken) return '风车转起来了，取走风元素';
    return '把风元素带回风之灯';
  }

  function updateHUD() {
    const n = placedCount();
    const ft = state.fireTrial;
    const et = state.earthTrial;
    const tt = state.thunderTrial;
    const wt = state.windTrial;
    const shotKey = (SHOT && SHOT_TRIAL[SHOT_VIEW]) || '';
    let text;
    if (shotKey === 'fire') text = fireText();
    else if (shotKey === 'earth') text = earthText();
    else if (shotKey === 'thunder') text = thunderText();
    else if (shotKey === 'wind') text = windText();
    else {
      text = '进入西侧火之试炼，取回火元素';
      const panelsPlaced = wt.placed;
      if (!ft.lanternLit) text = ft.matchHeld
        ? '靠近中央火灯，用火柴将它点燃'
        : '拿起火灯旁已经点燃的火柴';
      else if (!ft.hasLantern) text = '提起已经点燃的火灯';
      else if (!ft.aligned) text = '举起提灯，让雕像影子与壁画重合';
      else if (!ft.doorReady) text = '神鸟影已重合，等待内室石门升起';
      else if (!ft.elementTaken) text = '进入内室，取回火元素';
      else if (!state.placed.fire) text = '把火元素带回火之灯';
      else if (!et.solved) {
        text = et.ballMoved
          ? '倾斜掌中石盘，让巨型石球滚进终点机关'
          : '握住面前的迷你石盘，倾斜它';
      } else if (!et.elementTaken) text = '终点机关已开，取走地元素';
      else if (!state.placed.earth) text = '把地元素带回地之灯';
      else if (!tt.coverOpen) {
        text = tt.grabbing
          ? '按住不放，牵引闪电链避开红色漏电区'
          : `按住金属球拉出闪电链　已连通 ${tt.chainsDone} / 3 段`;
      } else if (!tt.elementTaken) text = '电网已闭合，取走网中央的雷元素';
      else if (!state.placed.thunder) text = '把雷元素带回雷之灯';
      else if (!wt.cageOpen) {
        text = wt.carrying >= 0
          ? '单击把挡风板插进地面，板面会朝向你站立的方向'
          : `拾起挡风板折射风带　已插好 ${panelsPlaced} / 3`;
      } else if (!wt.elementTaken) text = '风车转起来了，取走风元素';
      else if (!state.placed.wind) text = '把风元素带回风之灯';
      else text = '四灯俱明';
    }
    if (n >= 4 && !state.corePlaced) text = '取回灯芯，放入中央灯心';
    if (state.corePlaced) text = '村庄复苏';
    objectiveText.textContent = text;
    document.documentElement.style.setProperty('--light-progress', String(n));
    document.body.dataset.lights = String(n);
    document.body.classList.toggle('core-placed', state.corePlaced);
    ELEMENTS.forEach(e => {
      const el = document.getElementById('el-' + e.key);
      if (el) el.classList.toggle('on', state.placed[e.key]);
    });
    updateTrialUI();
  }

  function updateChargeHUD() {
    let key = null;
    if (state.lastCharging && lamps[state.lastCharging].charging) {
      key = state.lastCharging;
    } else {
      key = ELEMENTS.map(e => e.key).find(k => lamps[k].charging) || null;
    }
    if (!key) {
      chargeEl.classList.remove('show');
      return;
    }
    const l = lamps[key];
    const pct = Math.round(l.charge * 100);
    chargeEl.classList.add('show');
    chargeLabel.textContent = `${l.e.name}之灯充能 ${pct}%`;
    chargeFill.style.width = pct + '%';
    chargeFill.style.background = `#${l.e.color.toString(16).padStart(6, '0')}`;
  }

  function updateTrialUI() {
    const ft = state.fireTrial;
    const et = state.earthTrial;
    const tt = state.thunderTrial;
    const wt = state.windTrial;
    const playerWorld = camera.getWorldPosition(new THREE.Vector3());
    const fireIn = playerWorld.x < -22 && playerWorld.z >= -18 && playerWorld.z <= 2;
    const earthIn = state.earthUnlocked && playerWorld.x > 22 &&
      playerWorld.z >= -18 && playerWorld.z <= 2;
    const thunderIn = state.thunderUnlocked && playerWorld.x < -22 &&
      playerWorld.z >= -2 && playerWorld.z <= 18;
    const windIn = state.windUnlocked && playerWorld.x > 22 &&
      playerWorld.z >= -2 && playerWorld.z <= 18;
    let kind = null;
    let active = -1;
    if (fireIn) {
      kind = 'fire';
      active = !ft.lanternLit ? (ft.matchHeld ? 1 : 0) :
        (!ft.hasLantern || !ft.aligned) ? 2 :
        (!ft.doorReady || !ft.elementTaken) ? 3 : 4;
    } else if (earthIn) {
      kind = 'earth';
      active = !et.solved ? (et.ballMoved ? 2 : (et.grabbed ? 1 : 0)) :
        (!et.elementTaken ? 3 : 4);
    } else if (thunderIn) {
      kind = 'thunder';
      active = !tt.coverOpen ? (tt.chainsDone >= 2 ? 2 :
        (tt.grabbing || tt.chainsDone > 0 ? 1 : 0)) :
        !tt.elementTaken ? 3 : 4;
    } else if (windIn) {
      kind = 'wind';
      active = !wt.cageOpen ? (wt.carrying >= 0 ? 1 : (wt.placed > 0 ? 1 : 0)) :
        !wt.elementTaken ? 3 : 4;
    }
    const show = kind !== null && active >= 0;
    trialTitle.classList.toggle('show', show);
    trialSteps.classList.toggle('show', show);
    if (!show) {
      trialStatus.textContent = '';
      return;
    }
    const steps = kind === 'fire' ? FIRE_STEPS
      : kind === 'earth' ? EARTH_STEPS
      : kind === 'thunder' ? THUNDER_STEPS : WIND_STEPS;
    trialTitleH2.textContent = kind === 'fire' ? '火之试炼 · 薪火相传'
      : kind === 'earth' ? '地之试炼 · 掌中石盘'
      : kind === 'thunder' ? '雷之试炼 · 拉扯电网' : '风之试炼 · 气流折射';
    trialTitleP.textContent = kind === 'fire'
      ? '拿起火柴点燃火灯，再完成神鸟光影并进入内室'
      : kind === 'earth' ? '倾斜掌中的迷你石盘，两块石盘会同步倾斜'
      : kind === 'thunder' ? '按住金属球拖出闪电链，绕过红色漏电区连通全部节点'
      : '用挡风板折射风扇的风带，把它引到对角的风车';
    trialStepSpans.forEach((span, i) => { span.textContent = steps[i] || ''; });
    trialStepEls.forEach((el, i) => {
      el.classList.toggle('done', i < active);
      el.classList.toggle('active', i === active);
    });

    if (kind === 'fire') {
      trialStatus.textContent = !ft.lanternLit
        ? (ft.matchHeld ? '火柴已点燃，靠近并点击火灯' : '火柴静放在火灯旁，等待被拿起')
        : !ft.hasLantern ? '火灯已点燃，可以提起来'
        : !ft.aligned ? '观察影子大小与角度，靠近正确位置时壁画会变亮'
        : !ft.doorReady ? '神鸟影已重合，内室石门正在升起'
        : !ft.elementTaken ? '内室已开启，进入房间取回火元素'
        : '火元素已取得，回广场火之灯';
    } else if (kind === 'earth') {
      trialStatus.textContent = !et.solved
        ? (et.grabbed ? '按住左键拖拽（或用方向键）倾斜石盘，松手会缓慢回正'
          : '石球停在起点刻印，握住迷你石盘开始倾斜')
        : !et.elementTaken ? '巨盘机关已开，地元素浮在东墙前'
        : '地元素已取得，回广场地之灯';
    } else if (kind === 'thunder') {
      trialStatus.textContent = !tt.coverOpen
        ? (tt.grabbing ? '按住左键，沿线牵引闪电链；避开发红的漏电区，触碰到下一颗金属球'
          : `已连通 ${tt.chainsDone} / 3 段，按住当前发金光的节点拉链`)
        : !tt.elementTaken ? '电网已闭合，雷元素浮在网中央'
        : '雷元素已取得，回广场雷之灯';
    } else if (kind === 'wind') {
      trialStatus.textContent = !wt.cageOpen
        ? (wt.carrying >= 0 ? '拿着挡风板：单击插进地面，站的角度决定折射方向'
          : `风带从角落吹向东墙。已插好 ${wt.placed} / 3 块挡风板，把它们插进风带让它拐弯`)
        : !wt.elementTaken ? '风车转起来了，风元素已显现'
        : '风元素已取得，回广场风之灯';
    }
  }

  // ---------- interaction ----------
  const raycaster = new THREE.Raycaster();
  const CENTER = new THREE.Vector2(0, 0);
  const tmpDir = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const pickOrigin = new THREE.Vector3();
  const pickDirection = new THREE.Vector3();

  function validInteractionHit(h) {
    const d = h.object.userData;
    if (d.kind === 'source' && sources[d.element].taken) return false;
    if (d.kind === 'lamp' && lamps[d.element].lit) return false;
    if (d.kind === 'core' && (!state.coreAvailable || state.corePlaced)) return false;
    if (d.kind === 'earthElement' && state.earthTrial.elementTaken) return false;
    if (d.kind === 'thunderElement' &&
      (!state.thunderTrial.coverOpen || state.thunderTrial.elementTaken)) return false;
    if (d.kind === 'windElement' &&
      (!state.windTrial.cageOpen || state.windTrial.elementTaken)) return false;
    if (d.kind === 'fireMatch' &&
      (state.fireTrial.matchHeld || state.fireTrial.lanternLit)) return false;
    if (d.kind === 'fireLantern' && state.fireTrial.hasLantern) return false;
    if (d.kind === 'fireElement' && !state.fireTrial.doorReady) return false;
    return true;
  }

  function pickFromRay(origin, direction, far) {
    raycaster.set(origin, direction.clone().normalize());
    raycaster.far = far || 45;
    const hits = raycaster.intersectObjects(clickables, false);
    for (const h of hits) {
      if (validInteractionHit(h)) return h;
    }
    return null;
  }

  function pick() {
    camera.getWorldPosition(pickOrigin);
    camera.getWorldDirection(pickDirection);
    return pickFromRay(pickOrigin, pickDirection, 45);
  }

  function labelFor(d) {
    if (!d) return '';
    const ft2 = state.fireTrial;
    if (d.kind === 'fireMatch') return ft2.matchHeld ? '火柴已在手中' : '拿起点燃的火柴';
    if (d.kind === 'fireLantern') {
      if (ft2.hasLantern) return '火灯已在手中';
      if (!ft2.lanternLit) return ft2.matchHeld ? '用火柴点燃火灯' : '需要一根点燃的火柴';
      return '提起燃烧的火灯';
    }
    if (d.kind === 'fireElement') {
      if (ft2.elementTaken) return '火元素已取得';
      if (!ft2.elementAvailable) return '先让雕像影与壁画完全重合';
      if (!ft2.doorReady) return '内室石门正在升起';
      return '取回火元素';
    }
    const et = state.earthTrial;
    if (d.kind === 'earthTray') {
      if (et.solved) return '石盘机关已开';
      if (window.__VR_ACTIVE) {
        return et.ballMoved
          ? '按住扳机，用右摇杆倾斜石盘　左扳机让石球归位'
          : '按住扳机，用右摇杆倾斜掌中石盘';
      }
      return et.ballMoved ? '按住拖拽倾斜石盘　单击让石球归位' : '按住拖拽，倾斜掌中石盘';
    }
    if (d.kind === 'earthElement') {
      if (et.elementTaken) return '地元素已取得';
      if (!et.solved) return '石球还没滚进终点机关';
      return '取走地元素';
    }
    const tt = state.thunderTrial;
    if (d.kind === 'thunderOrb') {
      if (tt.coverOpen) return '电网已闭合';
      if (tt.grabbing) return '正在牵引闪电链…';
      if (d.index === tt.chainsDone) return '按住不放，拉出闪电链';
      if (d.index === tt.chainsDone + 1) return '目标节点 · 把闪电链牵到这里';
      return '尚未连通的节点';
    }
    if (d.kind === 'thunderElement') {
      if (tt.elementTaken) return '雷元素已取得';
      if (!tt.coverOpen) return '雷元素被封在电网里，先连通四颗金属球';
      return '取走雷元素';
    }
    const wtt = state.windTrial;
    if (d.kind === 'windPanel') {
      if (wtt.cageOpen) return '风带已经吹到风车了';
      if (wtt.carrying === d.index) return '挡风板在你手里';
      if (wtt.carrying >= 0) return '先把手里的挡风板插进地面';
      return wtt.placed > 0 && windScene.panels[d.index].placed
        ? '拾起挡风板（重新插可以调方向）' : '拾起挡风板';
    }
    if (d.kind === 'windElement') {
      if (wtt.elementTaken) return '风元素已取得';
      if (!wtt.cageOpen) return '风元素还没显现，先把风带引到风车';
      return '取走风元素';
    }
    if (d.kind === 'source') return `取回 ${E[d.element].name}元素`;
    if (d.kind === 'lamp') {
      if (lamps[d.element].lit) return `${E[d.element].name}之灯 · 已点亮`;
      if (lamps[d.element].charging) {
        return `${E[d.element].name}之灯 · 元素归入 ${Math.round(lamps[d.element].charge * 100)}%`;
      }
      if (state.carrying === d.element) return `把 ${E[d.element].name}元素放进灯座`;
      return `${E[d.element].name}之灯 · 需要对应元素`;
    }
    if (d.kind === 'core') return '取回灯芯';
    if (d.kind === 'heart') {
      if (state.carrying === 'core') return '把灯芯放进灯心';
      if (state.coreAvailable && !state.corePlaced) {
        return state.carrying ? '请先放下手中物品，再取灯芯' : '拿起灯芯';
      }
      if (state.corePlaced) return '灯心 · 村庄已复苏';
      if (placedCount() < 4) return '灯心 · 四盏灯还没点亮';
      return '灯心 · 先拿起灯芯';
    }
    return '';
  }

  function updateHover() {
    if (window.__VR_ACTIVE) {
      crosshair.classList.remove('active');
      hitLabel.classList.remove('show');
      return;
    }
    const h = pick();
    if (h) {
      crosshair.classList.add('active');
      hitLabel.textContent = labelFor(h.object.userData);
      hitLabel.classList.add('show');
    } else {
      crosshair.classList.remove('active');
      hitLabel.classList.remove('show');
    }
  }

  function interact(hitOverride) {
    if (!state.started || state.ending || state.restoring || state.cinematic) return;
    // 手里有挡风板时，任何单击都是"插进地面"
    if (state.windTrial.carrying >= 0) { windTrial.placeCarried(); return; }
    const h = hitOverride === undefined ? pick() : hitOverride;
    if (!h) return;
    const d = h.object.userData;
    if (d.kind === 'fireMatch') pickFireMatch();
    else if (d.kind === 'fireLantern') pickupLantern();
    else if (d.kind === 'fireElement') takeFireElement();
    else if (d.kind === 'earthTray') earthTrial.resetBall();
    else if (d.kind === 'earthElement') takeEarthElement();
    else if (d.kind === 'thunderElement') takeThunderElement();
    else if (d.kind === 'windPanel') windTrial.clickPanel(d.index);
    else if (d.kind === 'windElement') takeWindElement();
    else if (d.kind === 'source') pickup(d.element);
    else if (d.kind === 'lamp') place(d.element);
    else if (d.kind === 'core') pickupCore();
    else if (d.kind === 'heart') {
      if (state.carrying === 'core') placeCore();
      else if (state.coreAvailable && !state.corePlaced) {
        if (state.carrying) toast('请先放下手中物品');
        else pickupCore();
      }
      else if (state.corePlaced) toast('村庄已经复苏');
      else if (placedCount() < 4) toast('四盏灯还没全部点亮');
      else toast('先拿起中央的灯芯');
    }
  }

  function dropHeldObjects() {
    if (state.fireTrial.hasLantern) dropFireLantern();
    else if (state.earthTrial.ballMoved && !state.earthTrial.solved) earthTrial.resetBall();
    else if (state.windTrial.carrying >= 0) windTrial.dropCarried();
    else if (state.thunderTrial.grabbing) thunderTrial.releaseChain();
    else toast('没有可放下的物品');
  }

  function continueVillageTour() {
    endingVeil.classList.add('hidden');
    state.ending = false;
    state.endingSeen = true;
    if (!window.__VR_ACTIVE) {
      requestPointerLockSafe();
    }
    toast('继续游览村庄');
  }























  function unlockEarthDoor() {
    if (state.earthUnlocked) return;
    state.earthUnlocked = true;
    trialDoors.earth.barrier.material.opacity = 0.03;
    if (!trialDoors.earth.light.userData.__editorLockedLight) {
      trialDoors.earth.light.intensity = 1.2;
    }
    toast('地之试炼已开启');
  }










  function unlockWindDoor() {
    if (state.windUnlocked) return;
    state.windUnlocked = true;
    trialDoors.wind.barrier.material.opacity = 0.03;
    if (!trialDoors.wind.light.userData.__editorLockedLight) {
      trialDoors.wind.light.intensity = 1.2;
    }
    toast('风之试炼已开启');
  }











  function unlockThunderDoor() {
    if (state.thunderUnlocked) return;
    state.thunderUnlocked = true;
    trialDoors.thunder.barrier.material.opacity = 0.03;
    if (!trialDoors.thunder.light.userData.__editorLockedLight) {
      trialDoors.thunder.light.intensity = 1.2;
    }
    toast('雷之试炼已开启');
  }

  function pickup(key) {
    if (sources[key].taken) return;
    if (state.carrying) { toast('请先放下手中物品'); return; }
    state.carrying = key;
    sources[key].taken = true;
    sources[key].group.visible = false;
    heldOrb.visible = true;
    heldOrb.material.color.setHex(E[key].color);
    heldLight.color.setHex(E[key].color);
    toast(`取回了 ${E[key].name}元素`);
    updateHUD();
  }

  function place(key) {
    const l = lamps[key];
    if (l.lit) { toast('这盏灯已经亮了'); return; }
    if (l.charging) { toast('这盏灯正在充能'); return; }
    if (!state.carrying) { toast(`这盏灯需要 ${E[key].name}元素`); return; }
    if (state.carrying !== key) { toast(`元素不符：这里需要 ${E[key].name}元素`); return; }
    state.carrying = null;
    heldOrb.visible = false;
    l.charging = true;
    l.charge = 0;
    l.chargeStart = performance.now();
    state.lastCharging = key;
    conduits[key].charging = true;
    toast(`${E[key].name}元素正在归入灯座`);
    updateHUD();
    updateChargeHUD();
  }

  function finishLampCharge(key) {
    const l = lamps[key];
    const c = conduits[key];
    l.charging = false;
    l.charge = 1;
    l.lit = true;
    state.placed[key] = true;
    l.orb.visible = true;
    l.orb.scale.setScalar(1.4);   // 点亮后元素球放大悬浮，更显眼
    l.orbMat.color.setHex(E[key].color);
    l.bowlGlowMat.opacity = 0.9;
    if (!l.light.userData.__editorLockedLight) l.light.intensity = 2.4;
    l.socket.material.opacity = 0.85;
    l.chargeRing.geometry.setDrawRange(0, l.chargeRingCount);
    l.chargeRing.material.opacity = 0.75;
    c.charging = false;
    c.active = true;
    startDistrictCinematic(key);
    if (key === 'fire') {
      state.fireTrial.stage = 7;
      if (fireScene.returnMarker) fireScene.returnMarker.visible = false;
      unlockEarthDoor();
      updateHUD();
      updateTrialUI();
    } else if (key === 'earth') {
      state.earthTrial.stage = 6;
      if (earthScene.returnMarker) earthScene.returnMarker.visible = false;
      unlockThunderDoor();
      updateHUD();
      updateTrialUI();
    } else if (key === 'thunder') {
      state.thunderTrial.stage = 6;
      if (thunderScene.returnMarker) thunderScene.returnMarker.visible = false;
      unlockWindDoor();
      updateHUD();
      updateTrialUI();
    } else if (key === 'wind') {
      state.windTrial.stage = 6;
      if (windScene.returnMarker) windScene.returnMarker.visible = false;
      updateHUD();
      updateTrialUI();
    }
    updateHUD();
    updateChargeHUD();
    if (placedCount() >= 4 && !state.coreAvailable) {
      state.coreAvailable = true;
      heartCore.visible = true;
      toast('四灯俱明，灯芯现于广场中央');
    } else {
      toast(`${E[key].name}之灯点亮了`);
    }
  }

  function pickupCore() {
    if (!state.coreAvailable || state.corePlaced) return;
    if (state.carrying) { toast('请先放下手中物品'); return; }
    state.carrying = 'core';
    heartCore.visible = false;
    heldOrb.visible = true;
    heldOrb.material.color.setHex(0xffe2b0);
    heldLight.color.setHex(0xffe2b0);
    toast('取回了灯芯');
    updateHUD();
  }

  function placeCore() {
    if (state.carrying !== 'core') return;
    state.carrying = null;
    heldOrb.visible = false;
    state.corePlaced = true;
    state.restoring = true;
    heartCore.visible = true;
    heartCore.position.set(0, 4.0, 0);
    heartCore.scale.setScalar(1.25);
    if (!heartLight.userData.__editorLockedLight) heartLight.intensity = 3.2;
    heartBeamMat.opacity = 0.22;
    bridgeMat.opacity = 0.6;
    pathLanternMats.forEach(m => { m.emissiveIntensity = 1.2; });
    if (pathLight && !pathLight.userData.__editorLockedLight) pathLight.intensity = 1.8;
    villageFestival.visible = true;
    if (!villageFestivalLight.userData.__editorLockedLight) villageFestivalLight.intensity = 3.4;
    updateHUD();
    const colors = [0xff9a4f, 0xd8b25a, 0xb08cff, 0x6dffc0];
    colors.forEach((color, i) => {
      setTimeout(() => {
        burst(new THREE.Vector3((i - 1.5) * 10, 15, -62), color, 44);
      }, 300 + i * 380);
    });
    toast('通往村庄的道路已经开启，沿石板小路前行');
    setTimeout(startVillageOverviewCinematic, 260);
  }

  function showVillageEnding() {
    if (state.ending || state.endingSeen) return;
    state.ending = true;
    state.endingSeen = true;
    if (state.endingTimer) {
      clearTimeout(state.endingTimer);
      state.endingTimer = null;
    }
    if (document.pointerLockElement) document.exitPointerLock();
    endingText.textContent = '你沿着亮起的小路走到村口。火区的窗火、地区的麦田、雷区的钟声、风区的风车一起醒了过来。村庄恢复了往日的生机。';
    endingVeil.classList.remove('hidden');
  }

  function startVillageOverviewCinematic() {
    if (state.cinematic || state.ending) return;
    state.cinematic = 'village-overview';
    state.cinematicSaved = { pos: camera.position.clone(), yaw, pitch };
    hud.classList.add('cinematic');
    cinematicKicker.textContent = '四区复苏';
    cinematicText.textContent = '灯火、麦田、钟声与风车重新填满整座村庄';
    cinematicCaption.classList.remove('show');
    fadeEl.classList.add('show');
    setTimeout(() => {
      state.villageOverview = {
        start: performance.now(),
        duration: 5200,
        center: new THREE.Vector3(0, 4.5, -62)
      };
      camera.position.set(7, 18, -29);
      camera.lookAt(state.villageOverview.center);
      fadeEl.classList.remove('show');
      cinematicCaption.classList.add('show');
      setTimeout(() => {
        cinematicCaption.classList.remove('show');
        fadeEl.classList.add('show');
        setTimeout(() => {
          const saved = state.cinematicSaved;
          if (saved) {
            camera.position.copy(saved.pos);
            yaw = saved.yaw;
            pitch = saved.pitch;
            camera.rotation.y = yaw;
            camera.rotation.x = pitch;
          }
          state.villageOverview = null;
          state.cinematic = null;
          hud.classList.remove('cinematic');
          fadeEl.classList.remove('show');
          toast('沿亮起的小路走进村庄，继续游览');
        }, 360);
      }, 5200);
    }, 320);
  }

  function startDistrictCinematic(key) {
    if (state.cinematic) {
      state.cinematicQueue.push(key);
      return;
    }
    state.cinematic = key;
    state.cinematicSaved = { pos: camera.position.clone(), yaw, pitch };
    hud.classList.add('cinematic');
    cinematicKicker.textContent = `${E[key].name}之灯 · 复苏`;
    cinematicText.textContent = CINEMATIC_TEXT[key];
    cinematicCaption.classList.remove('show');
    fadeEl.classList.add('show');
    setTimeout(() => {
      const v = getDistrictView(key);
      camera.position.copy(v.pos);
      camera.lookAt(v.look);
      fadeEl.classList.remove('show');
      setTimeout(() => {
        lightDistrict(key);
        cinematicCaption.classList.add('show');
        setTimeout(() => {
          cinematicCaption.classList.remove('show');
          fadeEl.classList.add('show');
          setTimeout(() => {
            const saved = state.cinematicSaved;
            if (saved) {
              camera.position.copy(saved.pos);
              yaw = saved.yaw;
              pitch = saved.pitch;
              camera.rotation.y = yaw;
              camera.rotation.x = pitch;
            }
            state.cinematic = null;
            if (state.cinematicQueue.length) {
              const next = state.cinematicQueue.shift();
              startDistrictCinematic(next);
            } else {
              hud.classList.remove('cinematic');
              fadeEl.classList.remove('show');
            }
          }, 320);
        }, 2800);
      }, 1000);
    }, 320);
  }

  function lightDistrict(key) {
    const c = villageClusters[key];
    if (!c) return;
    state.revealed[key] = true;
    c.windowMat.emissiveIntensity = 1.0;
    if (!c.light.userData.__editorLockedLight) c.light.intensity = 3.2;
    if (key === 'fire' && c.entranceLamps) {
      c.entranceLamps.lit = true;
    }
    if (key === 'earth') {
      c.revealStart = performance.now();
      if (c.cropGuideMat) c.cropGuideMat.opacity = 0.72;
    }
    if (key === 'thunder') {
      c.bellActive = true;
      if (c.bulbMat) c.bulbMat.emissiveIntensity = 1.8;
    }
    if (key === 'wind') c.bladesActive = true;
  }

  function burst(pos, color, count) {
    const p = new Float32Array(count * 3);
    const vel = [];
    for (let i = 0; i < count; i++) {
      p[i * 3] = pos.x; p[i * 3 + 1] = pos.y; p[i * 3 + 2] = pos.z;
      vel.push(new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 5 + 1,
        (Math.random() - 0.5) * 6));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const mat = new THREE.PointsMaterial({ color, size: 0.3, transparent: true, opacity: 1,
      blending: THREE.AdditiveBlending, depthWrite: false });
    const pts = new THREE.Points(geo, mat);
    scene.add(pts);
    bursts.push({ pts, vel, life: 0, max: 2.0, gravity: 3.0 });
  }

  function puff(pos, color, count) {
    const p = new Float32Array(count * 3);
    const vel = [];
    for (let i = 0; i < count; i++) {
      p[i * 3] = pos.x + (Math.random() - 0.5) * 0.5;
      p[i * 3 + 1] = pos.y + (Math.random() - 0.5) * 0.4;
      p[i * 3 + 2] = pos.z + (Math.random() - 0.5) * 0.5;
      vel.push(new THREE.Vector3((Math.random() - 0.5) * 1.6, Math.random() * 1.2 + 0.2,
        (Math.random() - 0.5) * 1.6));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const mat = new THREE.PointsMaterial({ color, size: 0.16, transparent: true, opacity: 0.75,
      blending: THREE.AdditiveBlending, depthWrite: false });
    const pts = new THREE.Points(geo, mat);
    scene.add(pts);
    bursts.push({ pts, vel, life: 0, max: 0.8, gravity: 0.2 });
  }

  // ---------- movement ----------
  const keys = {};
  window.addEventListener('keydown', e => {
    if (window.__EDIT_MODE) return;   // 编辑器接管键盘
    if (e.code === 'F1') {
      e.preventDefault();
      controlsPanel.classList.toggle('show');
      return;
    }
    keys[e.code] = true;
    if (e.code === 'KeyR') location.reload();
    if (e.code === 'Digit1') setView(-18, -8, Math.PI / 2, 0.08);
    if (e.code === 'Digit2') {
      if (state.earthUnlocked) setView(18, -8, -Math.PI / 2, 0.08);
      else toast('先点亮火之灯，开启地之试炼');
    }
    if (e.code === 'Digit3') {
      if (state.thunderUnlocked) setView(-18, 8, Math.PI / 2, 0.08);
      else toast('先点亮地之灯，开启雷之试炼');
    }
    if (e.code === 'Digit4') {
      if (state.windUnlocked) setView(18, 8, -Math.PI / 2, 0.08);
      else toast('先点亮雷之灯，开启风之试炼');
    }
    if (e.code === 'Digit5') setView(0, 6, 0, 0.2);
    if (e.code === 'KeyQ') dropHeldObjects();
    if (e.code === 'KeyH' && !state.placed.fire) {
      toast(getFireHint());
    }
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; });

  function setView(px, pz, y, p) {
    const gh = getGroundHeight(px, pz);
    camera.position.set(px, 1.7 + gh, pz);
    yaw = y; pitch = p;
    camera.rotation.y = y;
    camera.rotation.x = p;
  }

  function distanceToSegment(x, z, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1,
      ((x - ax) * dx + (z - az) * dz) / lenSq));
    const px = ax + dx * t, pz = az + dz * t;
    return Math.hypot(x - px, z - pz);
  }

  function isWalkable(x, z) {
    const plaza = x * x + z * z <= 24 * 24;
    const path = state.corePlaced && Math.abs(x) <= 4.0 && z <= -20.8 && z >= -40.5;
    const villageArea = state.corePlaced && x >= -40 && x <= 40 && z < -40 && z >= -90; // 允许进入村庄深处

    // 正交走廊判定 (不再有空气墙)
    const fireCorridor = x >= -55 && x <= -22 && z >= -11 && z <= -5;
    const earthCorridor = state.earthUnlocked && x >= 22 && x <= 55 && z >= -11 && z <= -5;
    const thunderCorridor = state.thunderUnlocked && x >= -55 && x <= -22 && z >= 5 && z <= 11;
    const windCorridor = state.windUnlocked && x >= 22 && x <= 55 && z >= 5 && z <= 11;
    const fireChamber = x >= -55 && x <= -35 && z >= -18 && z <= 2;
    const fireAnnex = state.fireTrial.doorReady &&
      x >= -52 && x <= -38 && z >= -28.5 && z <= -18 &&
      (z <= -18.6 || (x >= -47.2 && x <= -42.8));
    const earthChamber = state.earthUnlocked && x >= 35 && x <= 55 && z >= -18 && z <= 2;
    const thunderChamber = state.thunderUnlocked && x >= -55 && x <= -35 && z >= -2 && z <= 18;
    const windChamber = state.windUnlocked && x >= 35 && x <= 55 && z >= -2 && z <= 18;

    return plaza || path || villageArea ||
      fireCorridor || earthCorridor || thunderCorridor || windCorridor ||
      fireChamber || fireAnnex || earthChamber || thunderChamber || windChamber;
  }

  function getGroundHeight(x, z) {
    return 0;
  }

  const colliders = [];
  trialColliders.forEach(c => colliders.push(c));
  earthColliders.forEach(c => colliders.push(c));
  thunderColliders.forEach(c => colliders.push(c));
  windColliders.forEach(c => colliders.push(c));
  function addCollider(x, z, w, d) {
    colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  }
  ELEMENTS.forEach(e => addCollider(e.lamp.x, e.lamp.z, 5.2, 5.2));
  addCollider(0, 0, 9.0, 9.0);

  function resolveCollisions() {
    const r = 0.55;
    for (const c of colliders) {
      if (c.when && !c.when()) continue;
      const x = camera.position.x, z = camera.position.z;
      if (x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r) {
        const dl = x - (c.minX - r), dr = (c.maxX + r) - x;
        const db = z - (c.minZ - r), dtp = (c.maxZ + r) - z;
        const m = Math.min(dl, dr, db, dtp);
        if (m === dl) camera.position.x = c.minX - r;
        else if (m === dr) camera.position.x = c.maxX + r;
        else if (m === db) camera.position.z = c.minZ - r;
        else camera.position.z = c.maxZ + r;
      }
    }
  }

  function moveCamera(dt) {
    if (state.frozen) return;
    if (state.cinematic) return;
    if (!state.started || state.ending) return;
    const speed = keys['ShiftLeft'] || keys['ShiftRight'] ? 8.2 : 4.4;
    const f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const r = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const move = new THREE.Vector3();
    if (keys['KeyW']) move.add(f);
    if (keys['KeyS']) move.sub(f);
    if (keys['KeyD']) move.add(r);
    if (keys['KeyA']) move.sub(r);
    if ((!state.restoring || state.corePlaced) && move.lengthSq() > 0) {
      move.normalize().multiplyScalar(speed * dt);
      const ox = camera.position.x, oz = camera.position.z;
      camera.position.x += move.x;
      camera.position.z += move.z;
      resolveCollisions();
      if (!isWalkable(camera.position.x, camera.position.z)) {
        const nx = camera.position.x, nz = camera.position.z;
        camera.position.z = oz;
        if (!isWalkable(nx, oz)) {
          camera.position.x = ox;
          camera.position.z = nz;
          if (!isWalkable(ox, nz)) {
            camera.position.x = ox;
            camera.position.z = oz;
          }
        }
      }
    }
    camera.position.y = 1.7 + getGroundHeight(camera.position.x, camera.position.z);
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;
  }

  // 掌中石盘抓取：按住拖拽时鼠标只倾斜石盘，不转视角
  let trayGrab = false;
  // 闪电链抓取：按住节点拖拽时保持正常环视，准星即链端
  let chainGrab = false;
  state.trayDragDist = 0;
  state.suppressClick = false;

  function onMouseMove(e) {
    if (window.__VR_ACTIVE) return;
    if (window.__EDIT_MODE) return;   // 编辑器接管鼠标
    if (state.frozen || state.cinematic) return;
    if (trayGrab) {
      const mx = e.movementX || 0, my = e.movementY || 0;
      state.trayDragDist += Math.abs(mx) + Math.abs(my);
      earthTrial.addTilt(mx, my);
      return;
    }
    // chainGrab 不拦截：牵引闪电链时准星继续转动，链端跟着准星走
    if (state.locked || (state.dragMode && state.dragging)) {
      yaw -= (e.movementX || 0) * 0.0021;
      pitch -= (e.movementY || 0) * 0.0021;
      pitch = Math.max(-1.2, Math.min(1.2, pitch));
    }
  }
  document.addEventListener('mousemove', onMouseMove);

  function beginDrag(e) {
    if (window.__VR_ACTIVE) return;
    if (window.__EDIT_MODE) return;   // 编辑器接管鼠标
    if (e.button !== undefined && e.button !== 0) return;
    if (!state.started || state.frozen || state.cinematic) return;
    const h = pick();
    if (h && h.object.userData.kind === 'earthTray' && !state.earthTrial.solved) {
      trayGrab = true;
      state.trayDragDist = 0;
      state.dragging = false;
      return;
    }
    if (h && h.object.userData.kind === 'thunderOrb' && !state.thunderTrial.coverOpen) {
      if (thunderTrial.startChain(h.object.userData.index)) {
        chainGrab = true;
        state.dragging = false;
      }
      return;
    }
    if (state.locked) return;
    if (state.dragMode) {
      state.dragging = true;
      state.dragStartX = e.clientX;
      state.dragStartY = e.clientY;
    }
  }
  function endDrag(e) {
    if (window.__VR_ACTIVE) return;
    if (window.__EDIT_MODE) return;   // 编辑器接管鼠标
    if (trayGrab) {
      trayGrab = false;
      earthTrial.releaseTilt();
      state.suppressClick = state.trayDragDist > 8;
      state.trayDragDist = 0;
      return;
    }
    if (chainGrab) {
      chainGrab = false;
      thunderTrial.releaseChain();
      state.suppressClick = true;
      return;
    }
    if (state.dragMode && state.dragging) {
      state.dragging = false;
      if (Math.abs(e.clientX - state.dragStartX) < 5 && Math.abs(e.clientY - state.dragStartY) < 5) interact();
    }
  }
  canvas.addEventListener('pointerdown', beginDrag);
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('blur', () => {
    if (chainGrab) {
      chainGrab = false;
      thunderTrial.releaseChain();
    }
  });
  canvas.addEventListener('click', () => {
    if (window.__VR_ACTIVE) return;
    if (window.__EDIT_MODE) return;   // 编辑器接管点击
    if (state.suppressClick) { state.suppressClick = false; return; }
    if (!state.started || state.frozen || state.cinematic || state.dragMode) return;
    if (!document.pointerLockElement && !state.ending) requestPointerLockSafe();
    else interact();
  });
  document.addEventListener('pointerlockchange', () => {
    state.locked = document.pointerLockElement === canvas;
  });
  function requestPointerLockSafe() {
    try {
      const request = canvas.requestPointerLock();
      if (request && request.catch) request.catch(() => {});
    } catch (ignored) {}
  }

  document.getElementById('start-btn').addEventListener('click', () => {
    startVeil.classList.add('hidden');
    document.body.classList.add('game-started');
    state.started = true;
    controlsPanel.classList.add('show');
    setTimeout(() => controlsPanel.classList.remove('show'), 5200);
    requestPointerLockSafe();
    setTimeout(() => {
      if (!state.locked) {
        state.dragMode = true;
        toast('按住鼠标拖拽环视，单击与场景交互');
      }
    }, 450);
  });
  document.getElementById('restart-btn').addEventListener('click', () => location.reload());
  document.getElementById('continue-btn').addEventListener('click', continueVillageTour);
  helpBtn.addEventListener('click', () => controlsPanel.classList.toggle('show'));







  // ---------- animate ----------
  // 编辑器挂载点：场景/相机/渲染器交给 js/editor.js
  // 玩家站位最后加入场景，避免改变已有模型的场景路径索引。
  scene.add(playerRig);
  playerRig.add(camera);
  window.LANTERN = { THREE, scene, camera, renderer, canvas, state, playerRig };
  let elapsed = 0;
  function animate() {
    const dt = Math.min(clock.getDelta(), 0.05);
    elapsed += dt;
    if (window.__VR_FRAME_HOOK) window.__VR_FRAME_HOOK(dt, performance.now());
    if (!window.__VR_ACTIVE && !window.__EDIT_MODE) moveCamera(dt);
    if (state.cinematic === 'village-overview' && state.villageOverview) {
      const overview = state.villageOverview;
      const progress = Math.min(1, (performance.now() - overview.start) / overview.duration);
      const eased = progress * progress * (3 - 2 * progress);
      const angle = 1.35 - eased * 0.7;
      const radius = 34 + Math.sin(eased * Math.PI) * 6;
      camera.position.set(
        overview.center.x + Math.cos(angle) * radius,
        18 + Math.sin(eased * Math.PI) * 7,
        overview.center.z + Math.sin(angle) * radius
      );
      camera.lookAt(overview.center);
    }
    updateHover();
    updateFireHintBtn();
    updateFireTrialV2(dt, elapsed);
    updateEarthTrial(dt, elapsed);
    updateThunderTrial(dt, elapsed);
    updateWindTrial(dt, elapsed);

    // 手上携带的元素球：挂 crystal 模型并按元素色染色（神殿里获得的晶球同款）
    if (state.carrying && E[state.carrying] && !heldCrystals[state.carrying]) {
      heldCrystals[state.carrying] = true;
      LanternModels.place(heldOrb, 'crystal', { height: 0.85, y: -0.42, tint: {
        color: E[state.carrying].color, emissive: E[state.carrying].color,
        emissiveIntensity: 0.55
      }});
    }

    ELEMENTS.forEach(e => {
      const s = sources[e.key];
      if (!s.taken) {
        s.orbGroup.position.y = 2.2 + Math.sin(elapsed * 1.8 + e.lamp.x) * 0.14;
        s.orb.rotation.y += dt * 0.8;
        s.halo.rotation.z += dt * 0.5;
      }
      const l = lamps[e.key];
      if (l.charging) {
        l.charge = Math.min(1, (performance.now() - l.chargeStart) / 2000);
        l.chargeRing.geometry.setDrawRange(0, Math.floor(l.chargeRingCount * l.charge));
        l.chargeRing.material.opacity = 0.9;
        if (l.charge >= 1) finishLampCharge(e.key);
      } else if (l.lit) {
        l.chargeRing.geometry.setDrawRange(0, l.chargeRingCount);
        l.chargeRing.material.opacity = 0.72;
      } else {
        l.chargeRing.geometry.setDrawRange(0, 0);
        l.chargeRing.material.opacity = 0.18;
      }
      if (!l.lit && !l.charging) {
        l.socket.material.opacity = state.carrying === e.key ? 0.75 + Math.sin(elapsed * 5) * 0.2 : 0.3;
      }
      if (l.lit) {
        // 元素点亮后漂浮在灯座上方（碗口之上缓慢起伏 + 自转），不再直接坐进碗底
        l.orb.position.y = 3.7 + Math.sin(elapsed * 1.7 + e.lamp.x * 0.7) * 0.15;
        l.orb.rotation.y += dt * 0.6;
      }
      const c = conduits[e.key];
      const target = c.active ? (state.corePlaced ? 1.0 : 0.9) : (c.charging ? 0.65 : 0.18);
      c.mat.opacity += (target - c.mat.opacity) * dt * 2;
      const baseTarget = c.active ? (state.corePlaced ? 0.72 : 0.42) : (c.charging ? 0.34 : 0.16);
      c.baseMat.opacity += (baseTarget - c.baseMat.opacity) * dt * 2;
      c.tex.offset.x -= dt * (c.active ? 1.1 : (c.charging ? 0.7 : 0.18));
      if (l.charging || l.lit) {
        c.points.visible = true;
        const pTarget = l.charging ? 0.95 : 0.45;
        c.points.material.opacity += (pTarget - c.points.material.opacity) * dt * 3;
        const arr = c.points.geometry.attributes.position.array;
        const speed = l.charging ? 0.7 : 0.22;
        for (let i = 0; i < c.pTs.length; i++) {
          c.pTs[i] += dt * speed;
          if (c.pTs[i] > 1) c.pTs[i] -= 1;
          const p = c.curve.getPoint(c.pTs[i]);
          arr[i * 3] = p.x;
          arr[i * 3 + 1] = p.y + 0.16 + Math.sin(elapsed * 4 + i) * 0.04;
          arr[i * 3 + 2] = p.z;
        }
        c.points.geometry.attributes.position.needsUpdate = true;
      } else {
        c.points.visible = false;
        c.points.material.opacity += (0 - c.points.material.opacity) * dt * 3;
      }
    });
    if (performance.now() - (state.chargeHudAt || 0) > 100) {
      state.chargeHudAt = performance.now();
      updateChargeHUD();
    }
    const playerWorld = camera.getWorldPosition(new THREE.Vector3());
    if (state.corePlaced && !state.ending && !state.endingSeen &&
      !state.cinematic && playerWorld.z < -31.8) {
      showVillageEnding();
    }

    if (heldOrb.visible) {
      const hand = window.__XR_HAND && window.__XR_HAND.active ? window.__XR_HAND : null;
      const holdQuat = hand ? hand.quaternion : camera.getWorldQuaternion(new THREE.Quaternion());
      const holdPos = hand ? hand.position : camera.getWorldPosition(new THREE.Vector3());
      tmpDir.set(0, 0, -1).applyQuaternion(holdQuat);
      tmpRight.set(1, 0, 0).applyQuaternion(holdQuat);
      heldOrb.position.copy(holdPos).addScaledVector(tmpDir, hand ? 0.12 : 1.15)
        .addScaledVector(tmpRight, hand ? 0.06 : 0.42);
      heldOrb.position.y -= hand ? 0.04 : 0.22;
      heldOrb.rotation.y += dt * 2;
    }

    // village life
    Object.keys(villageClusters).forEach(key => {
      const c = villageClusters[key];
      const target = state.revealed[key] ? 1.0 : 0.03;
      c.windowMat.emissiveIntensity += (target - c.windowMat.emissiveIntensity) * dt * 2.2;
      if (!c.light.userData.__editorLockedLight) {
        c.light.intensity += ((state.revealed[key] ? 3.6 : 0) - c.light.intensity) * dt * 1.8;
      }
    });
    const entranceLamps = villageClusters.fire.entranceLamps;
    if (entranceLamps) {
      const target = entranceLamps.lit ? 3.6 : 0;
      entranceLamps.lights.forEach((light, i) => {
        if (light.userData.__editorLockedLight) return;
        const desired = target + (entranceLamps.lit ? Math.sin(elapsed * 7 + i) * 0.16 : 0);
        light.intensity += (desired - light.intensity) * dt * 2.2;
      });
      entranceLamps.glows.forEach((g, i) => {
        g.mat.opacity += ((entranceLamps.lit ? 0.38 : 0.04) - g.mat.opacity) * dt * 2.5;
        const s = entranceLamps.lit ? 1 + Math.sin(elapsed * 8 + i) * 0.08 : 0.7;
        g.mesh.scale.setScalar(s);
      });
    }
    if (state.revealed.earth) {
      const c = villageClusters.earth;
      const grow = Math.min(1, Math.max(0,
        (performance.now() - (c.revealStart || performance.now())) / 2400));
      c.cropSlots.forEach((slot, i) => {
        const local = Math.max(0.02, Math.min(1, grow * 1.35 - (i % 5) * 0.025));
        slot.scale.setScalar(local);
        slot.rotation.y += dt * 0.06 * local;
      });
    }
    if (villageClusters.thunder.bellActive) {
      villageClusters.thunder.bellPivot.rotation.x = Math.sin(elapsed * 3.0) * 0.22;
      villageClusters.thunder.bulbMat.emissiveIntensity = 1.6 + Math.sin(elapsed * 5) * 0.3;
    }
    if (villageClusters.wind.bladesActive) {
      const blades = villageClusters.wind.blades;
      if (!blades.userData.__baseQuaternion) {
        blades.userData.__baseQuaternion = blades.quaternion.clone();
        blades.userData.__spinAngle = 0;
      }
      blades.userData.__spinAngle = (blades.userData.__spinAngle || 0) + dt * 1.7;
      windSpinQuat.setFromAxisAngle(windSpinAxis, blades.userData.__spinAngle);
      // 左乘父空间 Z 轴旋转，避免模型自带 X 旋转导致看起来绕 Y 轴转。
      blades.quaternion.copy(windSpinQuat).multiply(blades.userData.__baseQuaternion);
    }
    if (villageFestival.visible) {
      villageFestival.rotation.y += dt * 0.1;
      villageFestival.userData.lanterns.forEach((l, i) => {
        l.position.y = 11 + Math.sin(elapsed * 1.6 + i) * 0.45;
      });
      if (!villageFestivalLight.userData.__editorLockedLight) {
        villageFestivalLight.intensity += (4.5 - villageFestivalLight.intensity) * dt * 1.2;
      }
    }
    // heart
    if (state.coreAvailable && !state.corePlaced) {
      heartCore.position.y = 4.0 + Math.sin(elapsed * 1.8) * 0.12;
      coreOrb.rotation.y += dt * 0.8;
      coreHalo.rotation.z += dt * 0.6;
      // 引导提示：脉动光柱直指中央灯座——拿起灯芯前强脉动，拿在手里时保持微亮给玩家指路
      if (state.carrying === 'core') {
        heartBeamMat.opacity += (0.10 - heartBeamMat.opacity) * dt * 3;
      } else {
        heartBeamMat.opacity = 0.13 + Math.max(0, Math.sin(elapsed * 2.4)) * 0.17;
      }
      if (!heartLight.userData.__editorLockedLight) {
        heartLight.intensity += ((state.carrying === 'core' ? 1.2
          : 1.8 + Math.sin(elapsed * 2.4) * 0.55) - heartLight.intensity) * dt * 3;
      }
    }
    if (state.corePlaced) {
      heartCore.position.y = 4.0 + Math.sin(elapsed * 2.0) * 0.08;
      heartCore.rotation.y += dt * 0.4;
      if (!heartLight.userData.__editorLockedLight) {
        heartLight.intensity += (3.8 - heartLight.intensity) * dt * 1.6;
      }
      heartBeamMat.opacity += (0.22 - heartBeamMat.opacity) * dt * 1.2;
      heartPulse.material.opacity = Math.max(0, heartPulse.material.opacity - dt * 0.35);
      heartPulse.scale.setScalar(1 + Math.min(5, (1 - heartPulse.material.opacity) * 3));
      bridgeMat.opacity += (0.6 - bridgeMat.opacity) * dt * 1.2;
      barrierMat.opacity = Math.max(0, barrierMat.opacity - dt * 0.12);
      northBarrier.visible = barrierMat.opacity > 0.01;
    }
    if (state.placed.fire && state.placed.earth && state.placed.thunder && state.placed.wind) {
      gridTex.offset.y -= dt * 0.035;
    }
    stars.rotation.y += dt * 0.002;
    moonGlow.scale.setScalar(1 + Math.sin(elapsed * 0.6) * 0.02);

    // 火盆火焰轻晃（复用共享数组，开销可忽略）
    if (flickerFlames) {
      for (let i = 0; i < flickerFlames.length; i++) {
        const f = flickerFlames[i];
        const s = 1 + Math.sin(elapsed * 11 + i * 2.3) * 0.12 +
          Math.sin(elapsed * 23 + i * 1.1) * 0.06;
        f.scale.set(s, 1 + Math.sin(elapsed * 13 + i * 1.7) * 0.18, s);
      }
    }

    const ep = embers.geometry.attributes.position.array;
    for (let i = 0; i < emberCount; i++) {
      ep[i * 3 + 1] += emberSpeed[i] * dt;
      if (ep[i * 3 + 1] > 15) ep[i * 3 + 1] = 0;
    }
    embers.geometry.attributes.position.needsUpdate = true;

    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      b.life += dt;
      const arr = b.pts.geometry.attributes.position.array;
      for (let j = 0; j < b.vel.length; j++) {
        b.vel[j].y -= (b.gravity !== undefined ? b.gravity : 3.0) * dt;
        arr[j * 3] += b.vel[j].x * dt;
        arr[j * 3 + 1] += b.vel[j].y * dt;
        arr[j * 3 + 2] += b.vel[j].z * dt;
      }
      b.pts.geometry.attributes.position.needsUpdate = true;
      b.pts.material.opacity = Math.max(0, 1 - b.life / b.max);
      if (b.life >= b.max) {
        scene.remove(b.pts);
        b.pts.geometry.dispose();
        b.pts.material.dispose();
        bursts.splice(i, 1);
      }
    }

    renderer.render(scene, camera);
  }

  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', onResize);

  // ---------- shot / preview ----------
  if (SHOT) {
    startVeil.classList.add('hidden');
    state.started = true;
    state.dragMode = true;
    state.frozen = true;
    if (SHOT_VIEW === 'top') {
      camera.position.set(0, 40, 28);
      camera.lookAt(0, 0, -3);
    } else if (SHOT_VIEW === 'aerial') {
      camera.position.set(0, 28, 34);
      camera.lookAt(0, 0, -8);
    } else if (SHOT_VIEW === 'path') {
      camera.position.set(0, 1.7, -18);
      camera.rotation.y = 0;
      camera.rotation.x = -0.02;
    } else if (SHOT_VIEW === 'fire') {
      camera.position.set(-35.8, 1.7, -7.2);
      yaw = Math.PI / 2; pitch = -0.04;
      camera.rotation.y = yaw;
      camera.rotation.x = pitch;
    } else if (SHOT_VIEW === 'earth') {
      camera.position.set(34.6, 1.7, -8);
      yaw = -Math.PI / 2; pitch = 0.02;
      camera.rotation.y = yaw;
      camera.rotation.x = pitch;
    } else if (SHOT_VIEW === 'earthTray') {
      camera.position.set(37.5, 1.92, -12.4);   // 石桌机关已左移到 z=-12.4
      yaw = -Math.PI / 2; pitch = -0.22;
      camera.rotation.y = yaw;
      camera.rotation.x = pitch;
    } else if (SHOT_VIEW === 'hearth') {
      camera.position.set(-40.5, 1.7, -12.5);
      yaw = -0.5; pitch = 0.05;
      camera.rotation.y = yaw;
      camera.rotation.x = pitch;
    } else if (SHOT_VIEW === 'thunder') {
      camera.position.set(-36.5, 2.3, 16.5);
      yaw = Math.PI / 4; pitch = 0.02;
      camera.rotation.y = yaw;
      camera.rotation.x = pitch;
    } else if (SHOT_VIEW === 'wind') {
      camera.position.set(44.5, 2.2, 8.0);
      yaw = Math.PI / 2; pitch = -0.02;
      camera.rotation.y = yaw;
      camera.rotation.x = pitch;
    } else {
      camera.position.set(0, 1.7, 18);
      yaw = 0; pitch = -0.03;
      camera.rotation.y = yaw;
      camera.rotation.x = pitch;
    }
  }
  if (SHOT_STATE === 'all' || SHOT_STATE === 'restore') {
    ELEMENTS.forEach(e => {
      state.placed[e.key] = true;
      lamps[e.key].lit = true;
      lamps[e.key].charging = false;
      lamps[e.key].charge = 1;
      lamps[e.key].orb.visible = true;
      lamps[e.key].orb.scale.setScalar(1.4);
      lamps[e.key].bowlGlowMat.opacity = 0.9;
      lamps[e.key].light.intensity = 2.4;
      lamps[e.key].socket.material.opacity = 0.85;
      lamps[e.key].chargeRing.geometry.setDrawRange(0, lamps[e.key].chargeRingCount);
      lamps[e.key].chargeRing.material.opacity = 0.72;
      conduits[e.key].active = true;
      conduits[e.key].points.visible = true;
      conduits[e.key].points.material.opacity = 0.45;
      lightDistrict(e.key);
    });
    state.coreAvailable = true;
    heartCore.visible = true;
    updateHUD();
    if (SHOT_STATE === 'restore') {
      state.carrying = 'core';
      placeCore();
    }
  }

  window.__demo = {
    scene, camera, renderer, state, playerRig, elements: E, lamps, sources, conduits,
    villageClusters, villageFestival, villageFestivalLight, heartCore, heartGroup,
    trialDoors, colliders,
    worldModules: { plaza: plazaWorld, village: villageWorld },
    trialModules: { fire: fireTrial, earth: earthTrial, thunder: thunderTrial, wind: windTrial },
    pickup, place, pickupCore, placeCore, showVillageEnding, isWalkable, setView,
    pick, pickFromRay, interact, labelFor, getDistrictView,
    dropHeldObjects, continueVillageTour,
    dropFireLantern, getFireHint,
    unlockEarthDoor, unlockThunderDoor,
    fireScene, pickupWoodTorch, lightWoodTorch, lightTorchStand,
    burnFireVines, takeFireElement,
    earthScene, setEarthStage, pickEarthStone, placeEarthStone, takeEarthElement,
    dropEarthStone, tiltEarth: (dx, dy) => earthTrial.addTilt(dx, dy),
    resetEarthBall: () => earthTrial.resetBall(),
    thunderScene, setThunderStage, pickThunderRod, placeThunderRod, takeThunderElement,
    thunderChain: {
      start: thunderTrial.startChain,
      release: thunderTrial.releaseChain,
      setRay: thunderTrial.setVRRay
    },
    unlockWindDoor, windScene, setWindStage,
    windPanel: (i) => windTrial.clickPanel(i),
    project(p) {
      const v = p.clone().project(camera);
      return { x: (v.x * 0.5 + 0.5) * window.innerWidth,
        y: (-v.y * 0.5 + 0.5) * window.innerHeight, z: v.z };
    }
  };

  updateHUD();
  renderer.setAnimationLoop(animate);
})();
