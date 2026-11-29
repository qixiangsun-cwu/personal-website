/* =============================================================================
 * 《国潮·非遗文化虚拟展厅》 — 取证就绪骨架 v0.2   230812037 厉舒婕
 * -----------------------------------------------------------------------------
 * 依赖：three.min.js (r128 UMD，全局 THREE) / _xr_core.js / vr-probe.js /
 *       src/gallery.js，全部本地同目录，零 CDN，断网可跑。
 *
 * ?opt=0  = 改前：18 个独立 Mesh 展台底座
 * ?opt=1  = 改后（默认）：1 个 InstancedMesh 承载同样 18 个底座
 * 两版**只差这一处优化**（合批），其余代码完全一致 —— 用于 11-11 一次性取得
 * M4 性能报告的「改前 / 改后」三对读数，且满足「只改一处、写清依据」。
 * gallery.js 在两版中完全相同，不要在那里引入第二处差异。
 *
 * 每次退出 VR 自动把 XRCore.stats() 存成一轮记录，可导出：
 *   opt=0 → xr-data-before.json   opt=1 → xr-data.json（进提交包）
 * 导出的 goals 由 XRCore.goal() 写入，非空。
 *
 * 状态集中在 window.LiShuJie.S（硬门槛 8）。
 * -----------------------------------------------------------------------------
 * 进度：第 1 步骨架 + 第 2 步展厅空间 + 第 3 步 10 件展品与讲解文案
 * + 第 4 步 14 种交互（src/interactions.js，PC / VR / 注视停留三端同源）
 * 已完成。画面打磨与 Word 文档按排期在 11-09 — 11-14 补齐。
 * 工艺史实已逐条核对权威资料并注明出处（2026-11-22 回填），真机读数一律不预置，均未编造。
 * ============================================================================= */
(function () {
  'use strict';

  var THREE = window.THREE;
  var XRCore = window.XRCore;
  var boot = document.getElementById('boot');
  if (!THREE || !XRCore) {
    boot.textContent = '依赖未加载：请确认 three.min.js / _xr_core.js 与 index.html 同目录';
    return;
  }

  /* ---------------------------------------------------------------- 状态对象 */
  var OPT = location.search.indexOf('opt=0') >= 0 ? 0 : 1;
  var S = {
    app: '国潮·非遗文化虚拟展厅',
    student: '230812037 厉舒婕',
    version: '0.4-interactions',
    optMode: OPT,
    optName: OPT ? '改后 · 底座合批 InstancedMesh' : '改前 · 底座独立 Mesh',
    zone: '序厅', currentZone: '序厅', selected: null,
    tourStep: 0, tourTotal: 5,
    inVR: false, sessionCount: 0, sessionStartAt: 0, sessionMs: 0,
    exitRoute: null, exitActionStart: 0, exitActionMs: 0,
    runs: [], jsErrors: 0, errors: [], customInteractions: 0
  };
  window.LiShuJie = {
    S: S,
    XRCore: XRCore,
    stats: function () { return XRCore.stats(); },
    runs: function () { return S.runs.slice(); },
    interactions: function () { return IX; }
  };
  var IX = null;                     /* 第 4 步交互模块实例，初始化后赋值 */
  window.addEventListener('error', function (e) {
    S.jsErrors++;
    S.errors.push(String(e && e.message || e));
  });
  window.addEventListener('unhandledrejection', function (e) {
    S.jsErrors++;
    S.errors.push('Promise: ' + String(e && e.reason));
  });

  /* ---------------------------------------------------------------- 渲染器 */
  /* preserveDrawingBuffer 供第 4 步「虚拟相机拍照」抓当前帧；
     读不到帧缓冲时自动降级为离线纪念卡，不伪造画面。 */
  var renderer = new THREE.WebGLRenderer({
    antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.xr.enabled = true;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);
  boot.style.display = 'none';

  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x171310);
  scene.fog = new THREE.Fog(0x171310, 20, 48);

  var camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 200);
  var player = new THREE.Group();
  player.position.set(0, 0, 7);
  player.add(camera);
  camera.position.set(0, 1.6, 0);
  scene.add(player);

  /* vr-probe.js 靠这两个全局挂场景内读数面板 */
  window.scene = scene; window.camera = camera;
  window.__scene = scene; window.__camera = camera;
  window.renderer = renderer;

  /* ---------------------------------------------------------------- 灯光基调
     暖主光 + 半球环境光；六个展区各自的暖聚光由 gallery.js 提供。
     实时光源共 8 个（1 平行 + 1 半球 + 6 点光），第 6 步若掉帧改为自发光。 */
  var hemi = new THREE.HemisphereLight(0xffe2bb, 0x2b1b14, 0.58);
  scene.add(hemi);
  var key = new THREE.DirectionalLight(0xffd9a6, 1.10);
  key.position.set(6, 10, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -14; key.shadow.camera.right = 14;
  key.shadow.camera.top = 14; key.shadow.camera.bottom = -14;
  key.shadow.camera.near = 0.5; key.shadow.camera.far = 36;
  scene.add(key);

  /* ---------------------------------------------------------------- 展厅外壳 */
  var floorMat = new THREE.MeshStandardMaterial({ color: 0x2d221c, roughness: 0.88, metalness: 0.04 });
  var floor = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  var wallMat = new THREE.MeshStandardMaterial({ color: 0x3a231c, roughness: 0.92 });
  function addWall(w, h, d, x, y, z) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    scene.add(m);
    return m;
  }
  addWall(26, 4.2, 0.3, 0, 2.1, -13);
  addWall(26, 4.2, 0.3, 0, 2.1, 13);
  addWall(0.3, 4.2, 26, -13, 2.1, 0);
  addWall(0.3, 4.2, 26, 13, 2.1, 0);
  var ceil = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 26),
    new THREE.MeshStandardMaterial({ color: 0x241812, roughness: 1, side: THREE.DoubleSide })
  );
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = 4.2;
  scene.add(ceil);

  /* 地面金色回纹边（纯几何，不引入外部贴图） */
  var lineMat = new THREE.MeshBasicMaterial({ color: 0x8a6a3c });
  function goldLine(w, d, x, z) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, d), lineMat);
    m.position.set(x, 0.008, z);
    scene.add(m);
  }
  goldLine(22, 0.035, 0, -11); goldLine(22, 0.035, 0, 11);
  goldLine(0.035, 22, -11, 0); goldLine(0.035, 22, 11, 0);

  /* ------------------------------------------------- Canvas 文字牌（VR 内可见） */
  function makeTextPlane(lines, w, h, opt) {
    opt = opt || {};
    var c = document.createElement('canvas');
    c.width = 1024; c.height = 256;
    var x = c.getContext('2d');
    x.fillStyle = opt.bg || 'rgba(24,17,13,0.92)';
    x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = opt.border || '#d9b26f';
    x.lineWidth = 6;
    x.strokeRect(8, 8, c.width - 16, c.height - 16);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = opt.color || '#f3e8d6';
    var n = lines.length;
    for (var i = 0; i < n; i++) {
      x.font = (i === 0 ? (opt.mainFont || 'bold 76px "Microsoft YaHei",sans-serif')
                        : (opt.subFont || '40px "Microsoft YaHei",sans-serif'));
      x.fillText(lines[i], c.width / 2, (i + 0.5) * c.height / n);
    }
    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    var mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide })
    );
    /* 背面正读副本：标题墙 / 姓名牌 / 退出牌从背面看会镜像，补一块
       旋转 180° 的 FrontSide 副本（姓名牌两面都可入镜），不参与拾取。 */
    var back = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.FrontSide })
    );
    back.rotation.y = Math.PI;
    back.position.z = -0.002;
    back.raycast = function () {};
    mesh.add(back);
    return mesh;
  }

  var titleWall = makeTextPlane(['国潮 · 非遗文化虚拟展厅', 'VR 数字展厅 / 传统文化空间叙事'], 7.2, 1.8,
                                { mainFont: 'bold 66px "Microsoft YaHei",sans-serif' });
  titleWall.position.set(0, 2.65, -12.78);
  scene.add(titleWall);

  /* 3D 姓名牌：沉浸模式下 DOM 不渲染，名字必须是场景里的物体（第 5 次课取证用） */
  var namePlate = makeTextPlane(['230812037  厉舒婕'], 1.8, 0.45,
                                { mainFont: 'bold 62px "Microsoft YaHei",sans-serif' });
  namePlate.position.set(0, 1.62, -3.0);
  scene.add(namePlate);

  /* 头显内「退出 VR」牌（第三条退出路）
     必须挂在 player 上：DOM 按钮在沉浸模式下不渲染，世界坐标固定牌又离玩家
     8 米以上，射线根本点不到。局部坐标放在视线右下方，平视点展台不会误触。 */
  var exitSign = makeTextPlane(['退出 VR'], 0.62, 0.20,
                               { mainFont: 'bold 88px "Microsoft YaHei",sans-serif',
                                 bg: 'rgba(120,36,28,0.95)', color: '#f3e8d6' });
  exitSign.position.set(0.72, 0.78, -1.15);
  exitSign.rotation.set(-0.25, -0.28, 0);
  exitSign.userData.isExit = true;
  exitSign.visible = false;          /* 只在 VR 会话中出现，桌面不挡视线 */
  player.add(exitSign);

  /* ------------------------------------------------------- 展台底座（唯一优化项）
     18 个底座沿环形动线分布：6 区 × 3 个（区中心角 ±16°、0°），半径 7.6。
     与扇区隔断（区中心 +30°）至少差 14°，不会穿模；都落在各自地毯范围内。 */
  var PED_COUNT = 18;
  var PED_R = 7.6;
  var pedGeo = new THREE.BoxGeometry(1.05, 0.85, 1.05);
  var pedMat = new THREE.MeshStandardMaterial({ color: 0x6b3b2a, roughness: 0.72, metalness: 0.08 });
  var pedGroup = new THREE.Group();
  var pickables = [];
  var pedPos = [];
  var i, j;
  var zoneAngles = [0, 60, 120, 180, 240, 300];
  var pedOffsets = [-16, 0, 16];
  for (i = 0; i < 6; i++) {
    for (j = 0; j < 3; j++) {
      var pa = (zoneAngles[i] + pedOffsets[j]) * Math.PI / 180;
      pedPos.push({ x: PED_R * Math.sin(pa), z: PED_R * Math.cos(pa) });
    }
  }
  if (OPT === 1) {
    /* 改后：一次 DrawCall 提交 18 个实例；视锥剔除粒度变粗，三角面可能反升 */
    var inst = new THREE.InstancedMesh(pedGeo, pedMat, PED_COUNT);
    inst.castShadow = true; inst.receiveShadow = true;
    var mtx = new THREE.Matrix4();
    for (i = 0; i < PED_COUNT; i++) {
      mtx.makeTranslation(pedPos[i].x, 0.425, pedPos[i].z);
      inst.setMatrixAt(i, mtx);
    }
    inst.instanceMatrix.needsUpdate = true;
    pedGroup.add(inst);
    pickables.push(inst);
  } else {
    /* 改前：18 个独立 Mesh，各自一次 DrawCall */
    for (i = 0; i < PED_COUNT; i++) {
      var pm = new THREE.Mesh(pedGeo, pedMat);
      pm.position.set(pedPos[i].x, 0.425, pedPos[i].z);
      pm.castShadow = true; pm.receiveShadow = true;
      pm.userData.pedestalIndex = i;
      pedGroup.add(pm);
      pickables.push(pm);
    }
  }
  scene.add(pedGroup);

  /* --------------------------------------- 第 3 步：10 件程序化展品资产
     assets/exhibits.js 是「程序化建模形成的可复用资产」（任务书认可的模型资产）：
     每件由 build(THREE, id) 工厂生成，几何体 + Canvas 纹样，零外部资源。
     摆放高度 = 底座顶面 y=0.85；朝向中庭，观众从环形动线走来正好看到正面。
     注意：本段在 ?opt=0 / ?opt=1 两版完全相同，不能引入第二处差异。 */
  var EXHIBITS = (window.Exhibits && window.Exhibits.build) ? window.Exhibits : null;
  var NARRATION = window.Narration || {};
  var exhibitGroups = [];
  if (EXHIBITS) {
    EXHIBITS.list().forEach(function (item) {
      var g = EXHIBITS.build(THREE, item.id);
      var p = pedPos[item.ped];
      if (!g || !p) return;
      g.position.set(p.x, 0.85, p.z);
      g.rotation.y = Math.atan2(-p.x, -p.z);   /* 局部 +Z 指向中庭 */
      scene.add(g);
      exhibitGroups.push(g);
      g.traverse(function (o) {
        if (o.isMesh && !o.userData.isLabel) {
          o.userData.exhibitId = item.id;
          pickables.push(o);                   /* 射线可选中展品（双端等价） */
        }
      });
    });
  }
  function zoneExhibitNames() {
    if (!EXHIBITS) return '—';
    var names = EXHIBITS.list().filter(function (e) { return e.zone === S.currentZone; })
                          .map(function (e) { return e.name; });
    return names.length ? names.join(' / ') : '—';
  }
  function selectExhibit(id, source) {
    var n = NARRATION[id];
    S.selectedExhibit = id;
    if (n) {
      S.narration = {
        what: n.what, how: n.how.implementation, craft: n.how.craft,
        why: n.why, anchor: n.vrAnchor, keywords: n.keywords.slice()
      };
    }
    /* 选中 = 交互①，交给统一触发器：描边、信息面板、goal、提示一次完成 */
    if (IX) IX.trigger('select', source || 'ray', { id: id });
    else {
      S.customInteractions++; XRCore.hit();
      XRCore.goal('exhibit_' + id, '选中展品·' + (n ? n.name : id), { id: id });
      if (n) flash(n.name + ' · ' + n.vrAnchor);
    }
    updateHud();
  }

  /* ------------------------------------------- 第 2 步：展厅空间与国潮视觉 */
  var gallery = (window.Gallery && window.Gallery.build)
    ? window.Gallery.build({ THREE: THREE, scene: scene }) : null;
  var GZ = gallery ? gallery.zones : [];

  /* ---------------------------------------------------------------- XR 内核 */
  XRCore.init({
    THREE: THREE, renderer: renderer, scene: scene, camera: camera, player: player,
    name: '国潮非遗展厅_' + (OPT ? 'after' : 'before'),
    targetFps: 72,
    /* 内核默认把面板 scene.add() 到世界坐标固定点。这里传的是「相对玩家」的
       局部坐标，init 后立刻改挂到 player：VR 里低头即可看到并用手柄点 8 个按钮，
       实现 PC / VR 两端等价（坐姿、单手、注视停留、导出等）。 */
    panelPos: [-0.72, 1.05, -1.15], panelRotY: 0.28,
    home: { x: 0, z: 7, rotY: 0 },
    bounds: { x: [-11, 11], z: [-11, 11] },
    tips: [
      '沿外圈走满 5 个展区，进度自动推进（方向不限）',
      '低头：正下方是探针面板（FPS / DrawCall / 三角面）',
      '低头：左下是 XR 工程面板（可点坐姿 / 单手 / 注视停留）',
      '低头：右下「退出 VR」牌，射线点按即可退出'
    ]
  });

  var xrPanel = XRCore.panel();
  /* 桌面模式下这块 3D 面板是「隐形」的，但 Three.js 的 Raycaster **不检查
     visible=false**——_xr_core.js 在 canvas 上挂的 click → hitTest(panel) → fire()
     照样能命中它。实测（自检/audit-a1.js）：屏幕左下 (184,656)—(436,716) 一片区域里
     8 个按钮全部可点，点下去会静默「重置视角 / 导出体验数据 / 改隧道视野 / 切坐姿」。
     桌面端已有等价的 DOM 面板 #xrcfg，所以非 VR 时把面板的 raycast 关掉；
     进 VR 再打开（那时它本来就该被手柄点）。 */
  var xrPanelRaycast = null;
  function setPanelPickable(on) {
    if (!xrPanel) return;
    if (on) {
      if (xrPanelRaycast && xrPanel.raycast !== xrPanelRaycast) xrPanel.raycast = xrPanelRaycast;
    } else {
      if (!xrPanelRaycast) xrPanelRaycast = xrPanel.raycast;
      xrPanel.raycast = function () {};
    }
  }
  if (xrPanel) {
    player.add(xrPanel);       /* 从 scene 改挂到 player，局部坐标不变 */
    xrPanel.visible = false;   /* 桌面有 DOM 面板，不必再显一块 3D 的 */
    setPanelPickable(false);   /* 桌面：隐形面板不参与射线命中 */
  }

  /* ---------------------------------------------------------- 主流程与进度 */
  var ZONES = ['瓷韵区', '灯影区', '织绣区', '营造区', '留念墙'];
  var flashEl = document.getElementById('flash');
  var flashTimer = 0;
  function flash(msg) {
    flashEl.textContent = msg;
    flashEl.style.display = 'block';
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { flashEl.style.display = 'none'; }, 1600);
  }
  function advanceTour(src, actualZone) {
    if (S.tourStep >= S.tourTotal) {
      flash('主流程已完成 · 5/5，可退出并记录用时');
      return;
    }
    S.tourStep++;
    S.customInteractions++;
    XRCore.hit();
    S.zone = actualZone || ZONES[S.tourStep - 1];
    S.selected = '展台 ' + S.tourStep;
    XRCore.goal('zone_' + S.tourStep, '到访' + S.zone, {
      step: S.tourStep, source: src, optMode: S.optMode
    });
    if (S.tourStep >= S.tourTotal) {
      XRCore.goal('tour_complete', '完成主流程', { optMode: S.optMode, source: src });
    }
    flash('主流程 ' + S.tourStep + '/5 · ' + S.zone);
    updateHud();
  }

  /* 按极角判断所在扇区：半径 < 3 视为中庭，不计入进度。
     位置触发在 PC 与 VR 两端等价；走满 5 个不同的展区即完成 5/5。 */
  function zoneIndexAt(x, z) {
    if (Math.sqrt(x * x + z * z) < 3.0) return -1;
    var deg = Math.atan2(x, z) * 180 / Math.PI;
    if (deg < 0) deg += 360;
    return Math.floor((deg + 30) / 60) % 6;
  }
  function updateZoneByPosition() {
    if (!S.visited) S.visited = {};
    var idx = zoneIndexAt(player.position.x, player.position.z);
    S.currentZone = idx < 0 ? '中心导览台' : (GZ[idx] ? GZ[idx].name : '—');
    /* 走进任意「未到访」的展区即推进，方向不限：
       11-11 只有一次真机机会，不能因为走了反方向就把进度卡死。
       goal 记实际区名，反方向走也不会出现「人在留念墙、进度写瓷韵」。 */
    if (idx >= 1 && idx <= 5 && !S.visited[idx]) {
      S.visited[idx] = true;
      advanceTour('zone-walk', GZ[idx] ? GZ[idx].name : null);
    }
  }

  /* ------------------------------------------------------------ 射线拾取 */
  function handlePick(ray, source) {
    /* 退出牌只在 VR 会话中可命中：桌面点击不会误触发 requestExit */
    var ex = (S.inVR && exitSign.visible) ? ray.intersectObject(exitSign, false) : [];
    var hits = ray.intersectObjects(pickables, false);
    if (ex.length && (!hits.length || ex[0].distance < hits[0].distance)) {
      requestExit('world-space-button');
      return;
    }
    /* 交互模块优先消费：3D 菜单 / 物理开关 / 展区传送门 / 落花灯 / 滑条 / 空地传送 */
    if (IX && IX.pick(ray, source || 'ray')) return;
    if (hits.length) {
      /* 点展品 = 选中并记讲解 goal；点底座 = 推进主流程。两者职责分开 */
      var eid = hits[0].object.userData.exhibitId;
      if (eid) { selectExhibit(eid, source); return; }
      advanceTour(source || 'ray');
    }
  }
  var rcTmp = new THREE.Raycaster();
  var vTmp = new THREE.Vector3();
  var dTmp = new THREE.Vector3();
  var qTmp = new THREE.Quaternion();
  var controllers = [];
  var ctrlHands = [];              /* 手柄可视化（射线/准点/示意块），仅 VR 会话可见 */
  for (i = 0; i < 2; i++) {
    (function () {
      var ctrl = renderer.xr.getController(i);
      player.add(ctrl);
      controllers.push(ctrl);
      /* 手柄可视化（11-11 头显实测反馈「根本没有显示手柄」）：r128 UMD
         没有 XRControllerModelFactory，用射线 + 端点准星 + 手柄示意块。
         只在 VR 会话显示（PC 上藏起，免得飘在出生点）；全部关掉 raycast。 */
      var hand = new THREE.Group();
      hand.visible = false;
      var rayGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -3)
      ]);
      var rayLine = new THREE.Line(rayGeo,
        new THREE.LineBasicMaterial({ color: 0xffd873, transparent: true, opacity: 0.85 }));
      rayLine.raycast = function () {};
      hand.add(rayLine);
      var tipDot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xffd873 }));
      tipDot.position.set(0, 0, -3);
      tipDot.raycast = function () {};
      hand.add(tipDot);
      var grip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, 0.16),
        new THREE.MeshBasicMaterial({ color: 0x2c2c34 }));
      grip.position.set(0, -0.02, -0.06);
      grip.rotation.x = -0.42;
      grip.raycast = function () {};
      hand.add(grip);
      ctrl.add(hand);
      ctrlHands.push(hand);
      ctrl.addEventListener('selectstart', function () {
        this.getWorldPosition(vTmp);
        dTmp.set(0, 0, -1).applyQuaternion(this.getWorldQuaternion(qTmp)).normalize();
        rcTmp.set(vTmp, dTmp);
        handlePick(rcTmp, 'vr-ray');
      });
    })();
  }

  /* ------------------------------------------------ 第 4 步：14 种交互实例
     在 XRCore.init 之后、controllers 建立之后创建：uiHit / ui 需要内核已就绪，
     squeeze 需要两支手柄对象。PC 与 VR 的所有输入都转发到这个实例的
     trigger()，因此两端执行的是同一段动作代码。 */
  if (window.Interactions && window.Interactions.create) {
    IX = window.Interactions.create({
      THREE: THREE, XRCore: XRCore, S: S,
      scene: scene, player: player, camera: camera, renderer: renderer,
      flash: flash, updateHud: updateHud,
      galleryGroup: gallery ? gallery.group : null, zones: GZ,
      floor: floor, keyLight: key, hemiLight: hemi,
      controllers: controllers, pickables: pickables, narration: NARRATION
    });
    /* 11-11 修复：头显内 3D 菜单 / 讲解面板原本初始 visible=true，
       PC 桌面模式也会飘在画面上挡住展厅。页面一启动就按「不在 VR」初始化，
       进入 VR 时由 onSessionStart 调 setVR(true) 打开，退出时再关掉。 */
    if (IX && IX.setVR) IX.setVR(false);
  }

  /* 桌面鼠标：拖动用于转头，轻点用于选中（避免拖动误触发） */
  var keys = {};
  var dragging = false, moved = 0, lastX = 0, lastY = 0, yaw = 0, pitch = 0;
  window.addEventListener('keydown', function (e) {
    var k = (e.key || '').toLowerCase();
    keys[k] = true;
    if (IX && IX.key(k, e)) return;          /* 14 种交互的 PC 键盘通路 */
    /* 内核的 Y = 一键重置（XRCore.recenter）：它复位了位置与 player.rotation.y，
       但复位不了本模块私有的 yaw / pitch，PC 端「重置」后视角仍是歪的。
       这里补上，让硬门槛 9 的「一键重置」在桌面端也真正复位视线。 */
    if (k === 'y') { yaw = 0; pitch = 0; }
    if (k >= '1' && k <= '5' && k.length === 1) advanceTour('keyboard');
  });
  window.addEventListener('keyup', function (e) { keys[(e.key || '').toLowerCase()] = false; });
  renderer.domElement.addEventListener('mousedown', function (e) {
    if (IX && IX.pointerDown(e)) return;      /* Shift+左键 = 抓取，不进转头 */
    dragging = true; moved = 0; lastX = e.clientX; lastY = e.clientY;
  });
  window.addEventListener('mousemove', function (e) {
    var dx = e.clientX - lastX, dy = e.clientY - lastY;
    var consumed = IX ? IX.pointerMove(e, dragging ? dx : 0, dragging ? dy : 0) : false;
    lastX = e.clientX; lastY = e.clientY;
    if (consumed || !dragging || renderer.xr.isPresenting) return;
    moved += Math.abs(dx) + Math.abs(dy);
    yaw -= dx * 0.0032;
    pitch = Math.max(-1.1, Math.min(1.1, pitch - dy * 0.0028));
  });
  window.addEventListener('mouseup', function (e) {
    if (IX) IX.pointerUp(e);
    /* 抓取态下拖动是「把玩」不是「点击」：松手不能再误触发一次选中 / 推进 */
    if (IX && IX.state() && IX.state().grabbed) {
      dragging = false; moved = 0; return;
    }
    if (!dragging) return;
    dragging = false;
    if (moved < 6 && !renderer.xr.isPresenting && e.target === renderer.domElement) {
      rcTmp.setFromCamera(
        new THREE.Vector2(e.clientX / window.innerWidth * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1),
        camera
      );
      handlePick(rcTmp, 'mouse');
    }
  });
  window.addEventListener('wheel', function (e) {
    if (IX && IX.wheel(e)) { try { e.preventDefault(); } catch (err) {} }
  }, { passive: false });

  function desktopMove(dt) {
    var f = (keys['w'] ? 1 : 0) - (keys['s'] ? 1 : 0);
    var s = (keys['d'] ? 1 : 0) - (keys['a'] ? 1 : 0);
    var sp = 2.4 * dt;
    /* 相机是 player 的子节点，视线世界偏航 = player.rotation.y + yaw。
       Snap 45°（交互⑥）改的是 player.rotation.y，所以移动基准必须把它算进去，
       否则按完 Snap 之后 WASD 会朝 45° 外的方向走（实测偏差 45°）。 */
    var totalYaw = yaw + player.rotation.y;
    var fwd = new THREE.Vector3(-Math.sin(totalYaw), 0, -Math.cos(totalYaw));
    var right = new THREE.Vector3(Math.cos(totalYaw), 0, -Math.sin(totalYaw));
    player.position.addScaledVector(fwd, f * sp);
    player.position.addScaledVector(right, s * sp);
    player.position.x = Math.max(-11, Math.min(11, player.position.x));
    player.position.z = Math.max(-11, Math.min(11, player.position.z));
    if (keys['q']) yaw += dt * 1.2;
    if (keys['e']) yaw -= dt * 1.2;
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
  }

  /* --------------------------------------------------------- 进入 / 退出 VR */
  var xrSession = null;
  var btnEnter = document.getElementById('enter');
  var btnExit = document.getElementById('exit');

  function enterVR() {
    if (!window.isSecureContext) {
      alert('当前不是安全上下文：请用 localhost 或 HTTPS 打开，file:// 看不到 WebXR。');
      return;
    }
    if (!navigator.xr || !navigator.xr.isSessionSupported) {
      alert('当前浏览器不支持 WebXR（navigator.xr 不存在）。请换头显浏览器。');
      return;
    }
    navigator.xr.isSessionSupported('immersive-vr').then(function (ok) {
      if (!ok) { alert('设备不支持 immersive-vr 会话。'); return null; }
      return navigator.xr.requestSession('immersive-vr', {
        optionalFeatures: ['local-floor', 'bounded-floor']
      });
    }).then(function (session) {
      if (!session) return;
      xrSession = session;
      return renderer.xr.setSession(session).then(function () {
        S.inVR = true;
        S.sessionCount++;
        S.sessionStartAt = performance.now();
        S.exitActionStart = 0;
        S.exitRoute = null;
        btnEnter.style.display = 'none';
        btnExit.style.display = 'block';
        /* 沉浸模式下 DOM 不渲染，三块头显内 UI 现在才显示 */
        if (xrPanel) xrPanel.visible = true;
        setPanelPickable(true);       /* VR 里这块面板是可见的，手柄要能点 */
        exitSign.visible = true;
        ctrlHands.forEach(function (h) { h.visible = true; });
        if (IX) IX.setVR(true);          /* 头显内左上菜单 / 右上讲解面板才出现 */
        XRCore.goal('enter', '进入 VR 主流程', { optMode: S.optMode, session: S.sessionCount });
        session.addEventListener('end', onSessionEnd);
        updateHud();
      });
    })['catch'](function (err) {
      flash('进入 VR 失败：' + (err && err.message || err));
      S.errors.push('enterVR: ' + String(err && err.message || err));
    });
  }

  function requestExit(route) {
    if (!xrSession) return;
    S.exitRoute = route;
    S.exitActionStart = performance.now();
    try { xrSession.end(); } catch (e) { /* sessionend 仍会触发 */ }
  }

  function onSessionEnd() {
    S.inVR = false;
    xrSession = null;
    var now = performance.now();
    S.sessionMs = Math.round(now - S.sessionStartAt);
    S.exitActionMs = S.exitActionStart ? Math.round(now - S.exitActionStart) : 0;
    if (!S.exitRoute) S.exitRoute = 'system-menu';   /* 头显系统菜单退出也算一条路 */
    XRCore.goal('exit', '完成主流程并退出', {
      route: S.exitRoute, sessionMs: S.sessionMs, exitActionMs: S.exitActionMs
    });

    var st = XRCore.stats();
    var evMap = {}, evCount = 0;
    if (IX) {
      evMap = IX.eventCounts();
      Object.keys(evMap).forEach(function (k) { evCount += evMap[k]; });
    }
    var run = {
      schema: 'xr-data/v1',
      app: S.app, student: S.student, version: S.version,
      optMode: S.optMode, optName: S.optName,
      capturedAt: new Date().toISOString(),
      /* 真机取证字段 */
      sessionMs: S.sessionMs, sessionCount: S.sessionCount,
      exitRoute: S.exitRoute, exitActionMs: S.exitActionMs,
      jsErrors: S.jsErrors, errorMessages: S.errors.slice(),
      tourStep: S.tourStep, tourTotal: S.tourTotal,
      customInteractions: evCount || S.customInteractions,
      /* 第 4 步：14 种交互的逐条证据，HUD 与报告按同一份数读 */
      interactionCatalog: IX ? IX.total : 0,
      interactionKinds: IX ? IX.usedCount() : 0,
      interactionUsed: IX ? IX.usedList() : [],
      interactionEvents: evMap,
      interactionAudioMode: S.ix ? S.ix.audioMode : 'off',
      interactionPhotoMode: S.ix ? (S.ix.photoMode || null) : null,
      selectedExhibit: S.selectedExhibit || null,
      exhibits: EXHIBITS ? EXHIBITS.list().map(function (e) {
        return { id: e.id, name: e.name, zone: e.zone, pedestal: e.ped };
      }) : [],
      narrationPendingCount: (window.Narration && window.Narration.pendingCount) || 0,
      /* 内核原始字段，逐项与 HUD 对齐 */
      targetFps: st.targetFps, budgetMs: st.budgetMs,
      fps: st.fps, frameMsAvg: st.frameMsAvg, frameMsP99: st.frameMsP99,
      drawCalls: st.drawCalls, triangles: st.triangles, textures: st.textures,
      degradeLevel: st.degradeLevel,
      comfort: st.comfort, accessibility: st.accessibility,
      cybersicknessExposureMs: st.cybersicknessExposureMs,
      teleports: st.teleports, interactions: st.interactions,
      eyeHeight: st.eyeHeight, rested: st.rested,
      goals: st.goals
    };
    S.runs.push(run);
    window.__lastRun = run;
    try { localStorage.setItem('xr_last_run', JSON.stringify(run)); } catch (e) {}
    btnExit.style.display = 'none';
    btnEnter.style.display = 'block';
    if (xrPanel) xrPanel.visible = false;
    setPanelPickable(false);     /* 回到桌面：隐形面板不能继续吃鼠标点击 */
    exitSign.visible = false;
    ctrlHands.forEach(function (h) { h.visible = false; });
    if (IX) IX.setVR(false);
    flash('本轮已记录 · 退出后点右下「导出本轮 JSON」（DOM 已恢复可见）');
    updateHud();
  }

  btnEnter.addEventListener('click', enterVR);
  btnExit.addEventListener('click', function () { requestExit('dom-button'); });

  /* ------------------------------------------------------------ 导出与 HUD */
  function download(name, text) {
    var blob = new Blob([text], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }
  function exportRun() {
    if (!S.runs.length) { alert('还没有本轮记录：请先进入 VR 并退出一次。'); return; }
    var d = S.runs[S.runs.length - 1];
    download(d.optMode === 0 ? 'xr-data-before.json' : 'xr-data.json', JSON.stringify(d, null, 2));
  }
  document.getElementById('dump').addEventListener('click', exportRun);

  function switchOpt() { location.href = OPT === 1 ? '?opt=0' : '?opt=1'; }
  document.getElementById('switchOpt').addEventListener('click', switchOpt);
  document.getElementById('optlink').addEventListener('click', switchOpt);
  document.getElementById('optname').textContent = S.optName;

  function updateHud() {
    var st = XRCore.stats();
    var last = S.runs.length ? S.runs[S.runs.length - 1] : null;
    function row(k, v, cls) {
      return '<div><span class="k">' + k + '</span><span class="' + (cls || 'v') + '">' + v + '</span></div>';
    }
    var h = '';
    h += row('优化模式', S.optMode ? '改后 / 合批' : '改前 / 独立 Mesh');
    h += row('设备状态', S.inVR ? 'VR 会话中' : '桌面模式');
    h += row('FPS / 帧预算', st.fps + ' / ' + st.budgetMs + ' ms');
    h += row('帧时间 avg/p99', st.frameMsAvg + ' / ' + st.frameMsP99 + ' ms');
    h += row('DrawCall', st.drawCalls);
    h += row('三角面', st.triangles, st.triangles > 100000 ? 'warn' : 'ok');
    h += row('降级等级', 'L' + st.degradeLevel);
    h += row('眼高', st.eyeHeight + ' m');
    h += row('移动 / 转向', st.comfort.moveMode + ' / ' + st.comfort.turnMode);
    h += row('可访问性', st.accessibility.pose + ' · ' +
             (st.accessibility.oneHand ? '单手' : '双手') + ' · ' +
             (st.accessibility.gazeDwell ? '注视开' : '注视关'));
    h += row('当前所在', S.currentZone);
    h += row('本区展品', zoneExhibitNames());
    if (S.selectedExhibit) {
      h += row('选中展品', (NARRATION[S.selectedExhibit] || {}).name || S.selectedExhibit, 'ok');
      if (S.narration) h += row('工艺史实',
        S.narration.craft.indexOf('出处') >= 0 ? '已注明出处' :
        (S.narration.craft.indexOf('【待核实') === 0 ? '待核实' : '—'));
    }
    h += row('主流程进度', S.tourStep + ' / ' + S.tourTotal + ' · ' + S.zone);
    h += row('交互种数', (IX ? IX.usedCount() : 0) + ' / ' + (IX ? IX.total : 0),
             (IX && IX.usedCount() >= 10) ? 'ok' : 'warn');
    if (S.ix) {
      h += row('抓取 / 把玩', (S.ix.grabbed ? '已抓取' : '—') + ' · ' + S.ix.grabScale.toFixed(2) + '×');
      h += row('斗拱进度', S.ix.dougongStep + ' / 5');
      h += row('光照滑条', Math.round(S.ix.slider * 100) + '%');
      h += row('讲解音', S.ix.audioMode);
      h += row('拍照', S.ix.photoMode ? ('已贴 · ' + S.ix.photoMode) : '未拍');
    }
    h += row('目标 goals', st.goals.length, st.goals.length ? 'ok' : 'warn');
    h += row('交互 / 传送', st.interactions + ' / ' + st.teleports);
    h += row('JS 报错', S.jsErrors, S.jsErrors ? 'warn' : 'ok');
    h += row('VR 会话次数', S.sessionCount);
    if (last) {
      h += '<div style="border-top:1px solid rgba(217,178,111,.3);margin-top:6px;padding-top:6px;color:#d9b26f">上一轮（已可导出）</div>';
      h += row('轮次 / 模式', last.optMode ? '改后' : '改前');
      h += row('会话时长', last.sessionMs + ' ms');
      h += row('退出路', last.exitRoute);
      h += row('退出用时', last.exitActionMs + ' ms');
      h += row('该轮 DrawCall', last.drawCalls);
      h += row('该轮三角面', last.triangles);
      h += row('该轮帧时间', last.frameMsAvg + ' ms');
    }
    document.getElementById('hud-body').innerHTML = h;
  }
  setInterval(updateHud, 500);

  /* ---------------------------------------------------------------- 主循环 */
  var clock = new THREE.Clock();
  renderer.setAnimationLoop(function () {
    var dt = Math.min(clock.getDelta(), 0.1);
    XRCore.frame(dt);
    if (renderer.xr.isPresenting) XRCore.vrMove(dt);
    else desktopMove(dt);
    updateZoneByPosition();
    if (IX) IX.frame(dt);          /* 悬停讲解 / 抓取跟随 / 粒子 / 门环走入 */
    renderer.render(scene, camera);
  });

  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  updateHud();
})();
