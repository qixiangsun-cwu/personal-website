/* ============================================================================
   藏宝图VR · 课程硬门槛合规层  xr-compliance.js  (本地依赖，零外部网络请求)
   ----------------------------------------------------------------------------
   对应《期末大作业任务书》十一条硬门槛：
     #3  能进能退：3D 退出按钮 / 长按左手 Y 2 秒 / 系统键，记录会话用时
     #8  状态集中：window.<姓名拼音>.S 一个对象查到全部目标与进度
     #9  舒适度：默认传送 + Snap 45° / 隧道视野 / 眼高 / 一键重置 / 10 分钟休息
     #10 性能：FPS / DrawCall / 三角面 实时面板 + 粒子合批优化前后对照
     #11 可访问性：坐姿 / 单手 / 注视停留三条通路 + 事实占位不编造
   依赖主脚本的全局：GAME / EX / GLB / ASSET_ZH / INTERACTIONS / toast /
                     playerPos / buildShowcase / fillHelp / sfx / coins 等
   ============================================================================ */
(function () {
  'use strict';

  var scene = document.querySelector('a-scene');
  var rig = document.querySelector('#rig');
  var cam = document.querySelector('#camRoot');
  var rightHand = document.querySelector('#rightHand');
  var leftHand = document.querySelector('a-entity[laser-controls="hand: left"]');
  var cursor = document.querySelector('#camRoot a-cursor');
  if (!scene || !rig || !cam) return;

  /* 姓名拼音可用 ?owner=zhangsan 指定；未填写时保留通用别名，真实姓名标【待补充】 */
  var ownerName = 'PirateVR';
  try {
    var q = new URLSearchParams(location.search).get('owner');
    if (q) { var clean = q.replace(/[^A-Za-z0-9_$]/g, ''); if (clean) ownerName = clean; }
  } catch (e) {}

  /* 网络下载的真实 GLB 模型：放在 assets/downloaded/，运行时本地 fetch 引用 */
  var LOCAL_MODELS = [
    { key: 'lantern',  file: 'lantern.glb',  zh: '旧提灯 · CC0' },
    { key: 'duck',    file: 'duck.glb',     zh: '橡皮鸭 · SCEA' },
    { key: 'avocado', file: 'avocado.glb',  zh: '牛油果 · CC0' },
    { key: 'boombox',  file: 'boombox.glb',  zh: '收音机 · CC0' }
  ];

  /* ---------------------------------------------------------------- 1. 集中状态 */
  var S = {
    title: '藏宝图VR · 无人岛寻宝',
    owner: '【待补充】',                 /* 真实姓名/学号不编造，交作业前由本人填写 */
    goal: '集齐 5 枚金币并开启宝箱',
    started: false, finished: false, paused: false,
    coins: 0, total: 5, hp: 100, letters: 0,
    digs: 0, sitesOpened: 0, hitsTaken: 0,
    score: 0, grade: '-', elapsedMs: 0, tideLeftMs: 0,
    interactions: 0, modelsEmbedded: 0, modelsLocal: 0,
    comfort: {
      locomotion: '光门传送 + Snap 45°（默认；WASD 平滑行走已移除，仅 VR 摇杆 2.6 m/s 备用微调）',
      teleport: true, snap: true, snapDegrees: 45,
      vignette: true, eyeHeight: 1.60, seated: false,
      oneHand: false, dwell: false, resetCount: 0,
      restPromptMin: 10, restPromptAtMs: null, teleports: 0, snaps: 0
    },
    performance: {
      fps: 0, drawCalls: 0, triangles: 0, frameBudgetMs: 13.9,
      optimized: true,
      optimization: '开箱彩带：22 个独立 a-sphere（22 DrawCall）→ 1 个 THREE.Points（1 DrawCall）',
      beforeDrawCalls: null, afterDrawCalls: null
    },
    session: {
      inVR: false, enteredAt: 0, exitedAt: 0, lastDurationMs: 0,
      exitRoute: '', routesTried: []
    },
    accessibility: { seated: false, oneHand: false, dwell: false },
    assets: { embedded: [], local: LOCAL_MODELS.map(function (m) { return m.key; }) },
    completedAt: null, errors: 0, notes: []
  };

  /* 粒子优化开关：主脚本 burst() 读取，B 键切换前后对照 */
  window.XR_PERF = { optimized: true, beforeDrawCalls: null, afterDrawCalls: null };
  GLB.localLoaded = 0;
  GLB.localFailed = [];

  function syncS() {
    try {
      S.started = !!GAME.started; S.finished = !!GAME.over; S.paused = !!GAME.paused;
      S.coins = coins; S.total = TOTAL; S.hp = hp; S.letters = lettersFound;
      S.digs = digs; S.sitesOpened = sitesOpened; S.hitsTaken = hitsTaken;
      S.tideLeftMs = tideLeft;
      S.elapsedMs = startedAt ? Date.now() - startedAt : 0;
      S.interactions = INTERACTIONS.length;
      S.modelsEmbedded = GLB.total - GLB.localLoaded;
      S.modelsUser = GLB.userLoaded || 0;
      S.modelsLocal = GLB.localLoaded;
      S.assets.user = Object.keys((typeof REAL !== 'undefined' && REAL.scenes) || {});
      S.assets.embedded = Object.keys(GLB.scenes).filter(function (k) {
        return LOCAL_MODELS.every(function (m) { return m.key !== k; });
      });
      S.comfort.eyeHeight = +(cam.getAttribute('position').y || 1.6);
      S.performance.optimized = window.XR_PERF.optimized;
      if (GAME.over && !S.completedAt) {
        S.completedAt = new Date().toISOString();
        var sc = document.getElementById('wScore'), gr = document.getElementById('wGrade');
        S.score = sc ? parseInt(sc.textContent, 10) || 0 : 0;
        S.grade = gr ? gr.textContent.trim() : '-';
      }
    } catch (e) { S.errors++; }
  }

  function goal() {
    syncS();
    return {
      goal: S.goal, completed: !!S.completedAt,
      coins: S.coins, total: S.total, letters: S.letters,
      accuracy: S.sitesOpened ? Math.round(S.total / S.sitesOpened * 100) : 0,
      score: S.score, grade: S.grade, elapsedMs: S.elapsedMs
    };
  }

  /* ------------------------------------------------------- 2. 体验数据导出 */
  function exportData(download) {
    syncS();
    var data = {
      schema: 'vr-2026-final-work/v1',
      exportedAt: new Date().toISOString(),
      title: S.title,
      owner: S.owner,
      goal: goal(),
      state: JSON.parse(JSON.stringify(S)),
      interactions: INTERACTIONS.map(function (x) { return { key: x.k, name: x.n, desc: x.d }; }),
      assets: {
        embedded: S.assets.embedded,
        local: S.assets.local,
        localPath: 'assets/downloaded/',
        licenses: 'assets/downloaded/LICENSE-*.md'
      },
      performance: {
        fps: S.performance.fps, drawCalls: S.performance.drawCalls,
        triangles: S.performance.triangles, frameBudgetMs: 13.9,
        optimization: S.performance.optimization,
        beforeDrawCalls: S.performance.beforeDrawCalls,
        afterDrawCalls: S.performance.afterDrawCalls
      },
      session: JSON.parse(JSON.stringify(S.session)),
      honestNotes: [
        '真机头显会话时长需在 12-02 现场补测【待补充】',
        '学号、姓名、二级学院为本人信息，模板占位【待补充】',
        '课程共享内核 _xr_core.js 未引入：其基于 three r128 UMD，与 A-Frame 内置 three 混用会冲突，故等价能力在本文件自行实现'
      ]
    };
    if (download !== false) {
      try {
        var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'xr-data.json';
        document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
        toast('📊 体验数据已导出 xr-data.json', 'good');
      } catch (e) { /* file:// 下 Blob 下载不可用时仍能通过 API 取到对象 */ }
    }
    return data;
  }

  /* ---------------------------------------------- 3. 3D 面板（沉浸模式可见） */
  var panelTex = null, panelCtx = null, exitTex = null;
  function makeTex(w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c); t.needsUpdate = true;
    return { canvas: c, ctx: c.getContext('2d'), tex: t };
  }
  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }
  function drawPanel() {
    if (!panelCtx || !panelTex) return;
    var g = panelCtx, W = 640, H = 256;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(9,24,38,0.88)'; roundRect(g, 4, 4, W - 8, H - 8, 18); g.fill();
    g.strokeStyle = 'rgba(255,213,79,0.75)'; g.lineWidth = 3; g.stroke();
    g.textBaseline = 'top';
    g.font = 'bold 27px "Microsoft YaHei",sans-serif'; g.fillStyle = '#ffd54f';
    g.fillText('藏宝图VR · 状态与性能', 22, 16);
    g.font = '23px "Microsoft YaHei",sans-serif'; g.fillStyle = '#eaf6ff';
    g.fillText('目标 ' + S.coins + '/' + S.total + ' 金币 · 体力 ' + S.hp + ' · 信件 ' + S.letters + '/3', 22, 60);
    g.fillText('FPS ' + S.performance.fps + ' · DrawCall ' + S.performance.drawCalls +
               ' · 三角面 ' + (S.performance.triangles / 1000).toFixed(1) + 'k', 22, 96);
    g.fillStyle = '#a9d8ff';
    g.fillText('眼高 ' + S.comfort.eyeHeight.toFixed(2) + 'm · ' +
               (S.session.inVR ? 'VR 会话 ' + fmtSec(Date.now() - S.session.enteredAt) : '桌面模式') +
               ' · 传送/Snap 开', 22, 132);
    var line = S.comfort.restPromptAtMs
      ? '⚠ 已体验 10 分钟，请摘下头显休息' : '优化：彩带 22 → 1 DrawCall · 按 B 对照';
    g.fillStyle = S.comfort.restPromptAtMs ? '#ffab91' : '#8fe3b0';
    g.font = '21px "Microsoft YaHei",sans-serif';
    g.fillText(line, 22, 174);
    g.fillStyle = '#7fa8c4'; g.font = '19px "Microsoft YaHei",sans-serif';
    g.fillText('X 导出数据 · U 退出VR · Backspace 重置 · H 全部交互', 22, 208);
    panelTex.needsUpdate = true;
  }
  function fmtSec(ms) {
    var t = Math.max(0, Math.floor(ms / 1000));
    return ('0' + Math.floor(t / 60)).slice(-2) + ':' + ('0' + (t % 60)).slice(-2);
  }

  var panelEl = null, exitBtn = null, vignetteMesh = null, vignetteUntil = 0;
  function buildUI() {
    var p = makeTex(640, 256, function () {});
    panelTex = p.tex; panelCtx = p.ctx;
    panelEl = document.createElement('a-plane');
    panelEl.id = 'xrStatusPanel';
    panelEl.setAttribute('position', '0 0.30 -0.72');
    panelEl.setAttribute('rotation', '-8 0 0');
    panelEl.setAttribute('width', '0.58'); panelEl.setAttribute('height', '0.232');
    panelEl.setAttribute('material', { src: panelTex, shader: 'flat', transparent: true, depthTest: false });
    panelEl.object3D.renderOrder = 900;
    /* 桌面模式不挂这块板：它正好挡住天空与太阳；VR 里 DOM 不渲染，届时再显示 */
    panelEl.setAttribute('visible', 'false');
    cam.appendChild(panelEl);

    var e = makeTex(320, 88, function (g, w, h) {
      g.fillStyle = 'rgba(150,28,28,0.94)'; roundRect(g, 3, 3, w - 6, h - 6, 16); g.fill();
      g.strokeStyle = '#ffd54f'; g.lineWidth = 4; g.stroke();
      g.font = 'bold 40px "Microsoft YaHei",sans-serif'; g.fillStyle = '#fff3e0';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('退出 VR', w / 2, h / 2 + 2);
    });
    exitTex = e.tex;
    exitBtn = document.createElement('a-plane');
    exitBtn.id = 'xrExitBtn'; exitBtn.classList.add('clickable');
    exitBtn.setAttribute('position', '0 -0.31 -0.62');
    exitBtn.setAttribute('width', '0.30'); exitBtn.setAttribute('height', '0.0825');
    exitBtn.setAttribute('material', { src: exitTex, shader: 'flat', transparent: true, depthTest: false });
    exitBtn.setAttribute('visible', 'false');
    exitBtn.object3D.renderOrder = 950;
    cam.appendChild(exitBtn);

    /* 隧道视野：中心透明、边缘黑色的 3D 面片，跟随相机；沉浸模式同样可见 */
    var v = makeTex(512, 512, function (g, w, h) {
      var grd = g.createRadialGradient(w / 2, h / 2, w * 0.18, w / 2, h / 2, w * 0.52);
      grd.addColorStop(0, 'rgba(0,0,0,0)');
      grd.addColorStop(0.62, 'rgba(0,0,0,0.12)');
      grd.addColorStop(1, 'rgba(0,0,0,0.96)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    });
    var mat = new THREE.MeshBasicMaterial({
      map: v.tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide
    });
    vignetteMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), mat);
    vignetteMesh.position.set(0, 0, -0.16);
    vignetteMesh.renderOrder = 999;
    cam.object3D.add(vignetteMesh);

    /* 捕获阶段拦截 3D 退出按钮，避免冒泡到主脚本的 activate() */
    scene.addEventListener('click', function (ev) {
      var t = ev.target;
      if (t && (t.id === 'xrExitBtn' || (t.closest && t.closest('#xrExitBtn')))) {
        ev.stopPropagation(); ev.preventDefault(); exitVR('3D 退出按钮');
      }
    }, true);
    refreshRays();
    drawPanel();
  }
  function refreshRays() {
    document.querySelectorAll('[raycaster]').forEach(function (el) {
      var rc = el.components && el.components.raycaster;
      if (rc && rc.refreshObjects) { try { rc.refreshObjects(); } catch (e) {} }
    });
  }
  function vignette(ms) {
    if (!S.comfort.vignette || !vignetteMesh) return;
    vignetteUntil = performance.now() + (ms || 380);
  }

  /* ------------------------------------------------------------ 4. 三条退出路 */
  function exitVR(route) {
    var now = Date.now();
    S.session.exitedAt = now;
    S.session.exitRoute = route;
    if (S.session.enteredAt) S.session.lastDurationMs = now - S.session.enteredAt;
    else if (typeof startedAt !== 'undefined' && startedAt) S.session.lastDurationMs = now - startedAt;
    else S.session.lastDurationMs = 0;
    if (S.session.routesTried.indexOf(route) < 0) S.session.routesTried.push(route);
    if (scene.is && scene.is('vr-mode')) {
      scene.exitVR();                              /* ① 3D 按钮 / ② 长按左手 Y 2 秒 */
    } else {
      /* 桌面无头显：模拟一次退出，用时取真实桌面体验时长；真机 VR 时长 12-02 现场补测【待补充】 */
      toast('🚪 桌面模拟退出 · 会话用时 ' + fmtSec(S.session.lastDurationMs) + '（真机 VR 时长【待补充】）', 'good');
    }
    if (exitBtn) exitBtn.setAttribute('visible', 'false');
    return S.session.lastDurationMs;
  }
  scene.addEventListener('enter-vr', function () {
    S.session.inVR = true; S.session.enteredAt = Date.now();
    if (exitBtn) exitBtn.setAttribute('visible', 'true');
    if (panelEl) panelEl.setAttribute('visible', 'true');
    refreshRays();
    toast('🥽 已进入 immersive-vr · 退出：下方 3D 按钮 / 长按左手 Y 2 秒 / 系统键', 'good');
  });
  scene.addEventListener('exit-vr', function () {
    S.session.inVR = false;
    var now = Date.now();
    S.session.exitedAt = now;
    S.session.lastDurationMs = S.session.enteredAt ? now - S.session.enteredAt : 0;
    if (!S.session.exitRoute) S.session.exitRoute = '头显系统键';
    if (S.session.routesTried.indexOf(S.session.exitRoute) < 0) S.session.routesTried.push(S.session.exitRoute);
    if (exitBtn) exitBtn.setAttribute('visible', 'false');
    if (panelEl) panelEl.setAttribute('visible', 'false');
    toast('🚪 已退出 VR · 用时 ' + fmtSec(S.session.lastDurationMs), 'good');
    S.session.exitRoute = '';
  });

  /* ② 长按左手 Y 键 2 秒退出 ===================================================
     【握把误触守卫】PICO 等设备的 A-Frame profile 不在内建映射表里，原生语义事件
     可能把 squeeze(握把) 错发成 ybutton；旧版作品又是「握把长按退出」，头显缓存
     更容易残留旧逻辑。两情况下按握把都会退出。
     守卫用 WebXR 原始 gamepad 的 buttons[1]（xr-standard squeeze）作事实来源：
     只要左手握把处于按下状态，无论上层事件叫 ybutton 还是 grip，一律不退出。 */
  var gripTimer = null, gripGuardCancels = 0, lastGuardAt = 0;
  function leftGripHeld() {
    try {
      var r = scene.renderer;
      var s = r && r.xr && r.xr.getSession && r.xr.getSession();
      if (!s || !s.inputSources) return false;
      for (var i = 0; i < s.inputSources.length; i++) {
        var src = s.inputSources[i];
        if (src.handedness !== 'left' || !src.gamepad || !src.gamepad.buttons) continue;
        var b = src.gamepad.buttons[1];
        if (b && (b.pressed || (typeof b.value === 'number' && b.value > 0.5))) return true;
      }
    } catch (e) {}
    return false;
  }
  function guardGrip() {
    gripGuardCancels++; lastGuardAt = Date.now();
    if (lastGuardAt - (guardGrip._toastAt || 0) > 3000) {
      guardGrip._toastAt = lastGuardAt;
      toast('🛡 已拦截：握把不会退出 VR，请按住左手 Y 2 秒', 'warn');
    }
  }
  window.XR_GRIP_GUARD = function () {
    return { cancels: gripGuardCancels, lastAt: lastGuardAt, gripHeld: leftGripHeld() };
  };
  if (leftHand) {
    leftHand.addEventListener('ybuttondown', function () {
      if (leftGripHeld()) { guardGrip(); return; }   /* 握把被错报成 Y —— 直接拦掉 */
      clearTimeout(gripTimer);
      gripTimer = setTimeout(function () {
        gripTimer = null;
        if (leftGripHeld()) { guardGrip(); return; } /* 倒计时结束时再核一次 */
        exitVR('长按左手 Y 2 秒');
      }, 2000);
      toast('⏳ 继续按住左手 Y 2 秒可退出 VR', 'warn');
    });
    leftHand.addEventListener('ybuttonup', function () { clearTimeout(gripTimer); gripTimer = null; });
  }

  /* --------------------------------------------- 5. 传送 / Snap 45° / 舒适度 */
  function teleport(fromHand) {
    if (!GAME.started || GAME.over || GAME.paused) return false;
    var origin = new THREE.Vector3(), dir = new THREE.Vector3(0, 0, -1), q = new THREE.Quaternion();
    var src = (fromHand && fromHand.object3D) ? fromHand.object3D : cam.object3D;
    src.getWorldPosition(origin);
    src.getWorldQuaternion(q);
    dir.applyQuaternion(q);
    /* 只看水平朝向走 3.2 m：不再把「视线与地面的交点」当落点，
       目视点永远在眼前，不需要低头看地。主移动方式是光门（见 index.html 的 buildPads） */
    dir.y = 0;
    if (dir.lengthSq() < 1e-4) return false;
    dir.normalize();
    var t = 3.2;
    var x = origin.x + dir.x * t, z = origin.z + dir.z * t;
    var d = Math.hypot(x, z);
    if (d > 122.48) { x *= 122.48 / d; z *= 122.48 / d; }
    rig.object3D.position.set(x, 0, z);
    S.comfort.teleports++;
    vignette(420);
    if (typeof sfx !== 'undefined' && sfx.thud) sfx.thud();
    toast('🌀 向前 3.2 m（备用位移）· 主要移动方式是光门传送', 'good');
    return true;
  }
  function snap(sign) {
    var lc = cam.components && cam.components['look-controls'];
    var step = Math.PI / 4;                     /* Snap 45° */
    /* 头显里朝向由硬件姿态决定，写 yaw 没有效果 —— 改转 rig 才是真正的 Snap 转身
       （落地后光门就在身后，45° 一档正好用来回头找门） */
    if (scene.is('vr-mode')) rig.object3D.rotation.y += sign * step;
    else if (lc && lc.yawObject) lc.yawObject.rotation.y += sign * step;
    else cam.object3D.rotation.y += sign * step;
    S.comfort.snaps++;
    vignette(260);
    toast('↻ Snap 转向 ' + (sign > 0 ? '+' : '-') + '45°', 'good');
  }
  function resetView() {
    rig.object3D.position.set(0, 0, 70.42);      // 复位到登陆光门 S 的落点（门在人身后约 3 m）
    rig.object3D.rotation.set(0, 0, 0);          // 头显里传送会转 rig，复位时一并归零
    var lc = cam.components && cam.components['look-controls'];
    if (lc && lc.yawObject) lc.yawObject.rotation.y = 0;
    cam.object3D.rotation.set(0, 0, 0);
    cam.setAttribute('position', '0 1.60 0');
    EX.crouch = false; EX.paused = false; GAME.paused = false;
    S.comfort.seated = false; S.comfort.eyeHeight = 1.60;
    S.accessibility.seated = false;
    var ps = document.getElementById('pauseScreen'); if (ps) ps.classList.remove('show');
    S.comfort.resetCount++;
    vignette(220);
    toast('↺ 视角 / 眼高 / 位置已重置，游戏进度保留', 'good');
  }
  function toggleVignette() {
    S.comfort.vignette = !S.comfort.vignette;
    if (!S.comfort.vignette && vignetteMesh) vignetteMesh.material.opacity = 0;
    toast('◉ 隧道视野' + (S.comfort.vignette ? '已开启（移动时收窄视野，减轻晕动）' : '已关闭'));
  }

  /* ------------------------------------------------------- 6. 可访问性三通路 */
  function toggleSeated() {
    var on = !S.accessibility.seated;
    S.accessibility.seated = on; S.comfort.seated = on;
    cam.setAttribute('position', on ? '0 1.15 0' : '0 1.60 0');
    EX.crouch = false;
    toast(on ? '🪑 坐姿模式：眼高 1.15m，所有交互仍可完成' : '🧍 站姿模式：眼高 1.60m');
  }
  function toggleOneHand() {
    var on = !S.accessibility.oneHand;
    S.accessibility.oneHand = on; S.comfort.oneHand = on;
    var leftMap = leftHand && leftHand.querySelector('a-entity');
    if (leftMap) leftMap.setAttribute('visible', on ? 'false' : 'true');
    toast(on ? '✋ 单手模式：左手地图收起，全部操作可用右手柄 / 键盘完成'
             : '🙌 双手模式：左手藏宝图已恢复');
  }
  function toggleDwell() {
    var on = !S.accessibility.dwell;
    S.accessibility.dwell = on; S.comfort.dwell = on;
    if (cursor) {
      cursor.setAttribute('cursor', { fuse: on, fuseTimeout: 1200, rayOrigin: 'entity' });
      refreshRays();
    }
    toast(on ? '👁 注视停留：准星对准物体 1.2 秒自动触发（无手柄通路）'
             : '👁 注视停留已关闭');
  }

  /* ----------------------------------------- 7. 本地下载模型（含许可说明） */
  function updateAssetChip() {
    var chip = document.getElementById('assetChip');
    if (chip) chip.textContent = (GLB.total - GLB.localLoaded) + ' 基础 + ' +
      (GLB.userLoaded || 0) + ' 写实 + ' + GLB.localLoaded + ' 本地';
  }
  function rebuildShowcase() {
    var root = document.querySelector('#showcase');
    if (!root) return;
    while (root.firstChild) root.removeChild(root.firstChild);
    root.setAttribute('data-built', '0');
    try { buildShowcase(); fillHelp(); } catch (e) {}
    try { if (typeof buildRelics === 'function') buildRelics(); } catch (e) {}
  }
  function loadLocalAssets(quiet) {
    if (GLB._localStarted || !window.THREE || !THREE.GLTFLoader) return;
    GLB._localQuiet = !!quiet;
    /* file:// 不是安全上下文，fetch 本地文件会被 CORS 拒绝并在控制台报错。
       此时只用 16 个内嵌资产（含 5 种树）；用 localhost / https 打开时才会引用 assets/downloaded/。
       这一分支保证「双击可玩 + 断网可跑 + 控制台零报错」三者同时成立。 */
    if (!/^https?:$/.test(location.protocol)) {
      GLB._localStarted = true;
      S.notes.push('file:// 协议下跳过本地 GLB fetch，仅用内嵌资产；局域网/站点打开会加载 4 个本地引用模型');
      return;
    }
    GLB._localStarted = true;
    var loader = new THREE.GLTFLoader(), pending = LOCAL_MODELS.length;
    LOCAL_MODELS.forEach(function (m) {
      fetch('assets/downloaded/' + m.file)
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
        .then(function (buf) { return new Promise(function (res, rej) { loader.parse(buf, '', res, rej); }); })
        .then(function (g) {
          GLB.scenes[m.key] = g.scene;
          GLB.localLoaded++; GLB.loaded++; GLB.total++;
          if (typeof ASSET_ZH !== 'undefined') ASSET_ZH[m.key] = m.zh;
        })
        .catch(function (err) {
          GLB.localFailed.push(m.file);
          S.notes.push('本地模型 ' + m.file + ' 未能加载：' + (err && err.message));
        })
        .finally(function () {
          if (--pending > 0) return;
          updateAssetChip(); rebuildShowcase(); refreshRays();
          if (GLB.localLoaded || !GLB._localQuiet) {
            toast(GLB.localLoaded
              ? '📦 已从 assets/downloaded/ 本地引用 ' + GLB.localLoaded + ' 个网络下载 GLB 模型'
              : '📦 本地模型需通过 localhost / https 打开；当前已回退内嵌资产',
              GLB.localLoaded ? 'good' : 'warn');
          }
        });
    });
  }

  /* ------------------------------------------------------------- 8. 性能采样 */
  var frames = 0, fpsFrom = performance.now(), lastPanel = 0, startedWall = 0;
  function sample(now) {
    frames++;
    if (now - fpsFrom >= 500) {
      S.performance.fps = Math.round(frames * 1000 / (now - fpsFrom));
      frames = 0; fpsFrom = now;
    }
    try {
      var info = scene.renderer && scene.renderer.info;
      if (info) {
        S.performance.drawCalls = info.render.calls || 0;
        S.performance.triangles = info.render.triangles || 0;
      }
    } catch (e) {}
    if (vignetteMesh) {
      var target = (S.comfort.vignette && now < vignetteUntil) ? 0.82 : 0;
      vignetteMesh.material.opacity += (target - vignetteMesh.material.opacity) * 0.18;
    }
    if (GAME.started && !startedWall) startedWall = Date.now();
    if (startedWall && !S.comfort.restPromptAtMs && Date.now() - startedWall >= 600000) {
      S.comfort.restPromptAtMs = Date.now();
      toast('⚠ 已连续体验 10 分钟，请摘下头显休息后再继续', 'warn');
    }
    syncS();
    if (now - lastPanel > 250) { lastPanel = now; drawPanel(); drawDomPanel(); }
    requestAnimationFrame(sample);
  }

  /* --------------------------------------------- 8b. 桌面端性能 / 状态面板 */
  var domPanel = null;
  function buildDomPanel() {
    domPanel = document.createElement('div');
    domPanel.id = 'xrDomPanel';
    domPanel.setAttribute('style', [
      'position:fixed','right:10px','bottom:10px','z-index:40',
      'min-width:246px','font:12px/1.7 Consolas,Menlo,"Microsoft YaHei",monospace',
      'color:#eaf6ff','background:rgba(8,20,32,.84)',
      'border:1px solid rgba(255,213,79,.42)','border-radius:10px',
      'padding:8px 11px','letter-spacing:.2px','cursor:pointer','pointer-events:auto'
    ].join(';'));
    domPanel.title = '点击或按 I 展开 / 收起性能面板';
    domPanel.onclick = function () { panelExpanded = !panelExpanded; drawDomPanel(); };
    document.body.appendChild(domPanel);
    drawDomPanel();
  }
  var panelExpanded = false;
  function drawDomPanel() {
    if (!domPanel) return;
    if (!panelExpanded) {
      domPanel.innerHTML = '<b style="color:#ffd54f">⚡ ' + S.performance.fps + ' FPS · ' +
        S.performance.drawCalls + ' DC · ' + (S.performance.triangles / 1000).toFixed(1) + 'k △</b>' +
        '<span style="color:#8fe3b0"> · 点击 / I 展开</span>';
      return;
    }
    domPanel.innerHTML =
      '<b style="color:#ffd54f">目标 ' + S.coins + '/' + S.total + ' 金币 · ' +
      (S.finished ? '已达成' : '进行中') + '</b><br>' +
      'FPS ' + S.performance.fps + ' / 72 &nbsp;·&nbsp; 帧预算 13.9ms<br>' +
      'DrawCall ' + S.performance.drawCalls + ' &nbsp;·&nbsp; 三角面 ' + S.performance.triangles +
      ' (' + (S.performance.triangles / 1000).toFixed(1) + 'k / 100k)<br>' +
      '优化 ' + (S.performance.optimized ? '后 1 Points' : '前 22 球体') +
      ' &nbsp;·&nbsp; 对照 ' + (S.performance.beforeDrawCalls === null ? '未测' :
        S.performance.beforeDrawCalls + '→' + S.performance.afterDrawCalls) + '<br>' +
      '眼高 ' + S.comfort.eyeHeight.toFixed(2) + 'm &nbsp;·&nbsp; ' +
      (S.session.inVR ? 'VR ' + fmtSec(Date.now() - S.session.enteredAt) : '桌面模式') +
      ' &nbsp;·&nbsp; 传送 ' + S.comfort.teleports + ' / Snap ' + S.comfort.snaps + '<br>' +
      '<span style="color:#8fe3b0">window.' + ownerName + '.S 可查状态 · X 导出数据</span>';
  }

  /* A/B 实测：同一处彩带分别用「22 个 a-sphere」与「1 个 Points」各放一次，
     采样峰值 DrawCall；数字只写实测值，不编造（任务书第九节） */
  function measureOptimization() {
    return new Promise(function (resolve) {
      if (typeof burst !== 'function' || !scene.renderer) { resolve(null); return; }
      var peak = { before: 0, after: 0 };
      function run(mode, done) {
        window.XR_PERF.optimized = (mode === 'after');
        S.performance.optimized = window.XR_PERF.optimized;
        burst(0, 1.3, -3, { count: 22, life: 850 });
        var n = 0;
        (function step() {
          var info = scene.renderer && scene.renderer.info;
          var c = info ? (info.render.calls || 0) : 0;
          if (c > peak[mode]) peak[mode] = c;
          if (++n < 24) requestAnimationFrame(step); else done();
        })();
      }
      run('before', function () {
        /* 等优化前的 22 个球体实体全部销毁再测优化后，避免串扰导致读数失真 */
        setTimeout(function () { run('after', function () {
          S.performance.beforeDrawCalls = peak.before;
          S.performance.afterDrawCalls = peak.after;
          window.XR_PERF.beforeDrawCalls = peak.before;
          window.XR_PERF.afterDrawCalls = peak.after;
          window.XR_PERF.optimized = true; S.performance.optimized = true;
          drawDomPanel();
          resolve(peak);
        }); }, 1750);
      });
    });
  }

  /* --------------------------------------------------------------- 9. 输入 */
  document.addEventListener('keydown', function (e) {
    if (e.repeat) return;
    var c = e.code;
    if (c === 'Backspace' || c === 'Home') { e.preventDefault(); resetView(); return; }
    if (c === 'KeyT') { teleport(null); return; }
    if (c === 'Comma') { snap(-1); return; }
    if (c === 'Period') { snap(1); return; }
    if (c === 'KeyN') { toggleVignette(); return; }
    if (c === 'KeyU') { exitVR('键盘 U / 3D 按钮等效'); return; }
    if (c === 'KeyX') { exportData(true); return; }
    if (c === 'KeyB') {
      window.XR_PERF.optimized = !window.XR_PERF.optimized;
      S.performance.optimized = window.XR_PERF.optimized;
      if (!window.XR_PERF.optimized) window.XR_PERF.beforeDrawCalls = null;
      toast(window.XR_PERF.optimized
        ? '⚡ 已切到优化后：彩带合批为 1 个 THREE.Points（1 DrawCall）'
        : '🐢 已切到优化前：彩带为 22 个独立 a-sphere（22 DrawCall）', 'good');
      return;
    }
    if (e.shiftKey && c === 'KeyP') { toggleSeated(); return; }
    if (e.shiftKey && c === 'KeyH') { toggleOneHand(); return; }
    if (e.shiftKey && c === 'KeyG') { toggleDwell(); return; }
    if (c === 'KeyI') { panelExpanded = !panelExpanded; drawDomPanel(); return; }
    if (c === 'KeyV') { loadLocalAssets(false); return; }
  });

  /* VR 扳机：未命中可交互物时传送（主脚本已把原本的「空扳机挥铲」改为调用本函数） */
  window.XR_TELEPORT = teleport;

  /* 右摇杆左右 = Snap 45°（带节流），上下仍交给主脚本的平滑移动备用通路 */
  var lastSnapAt = 0;
  if (rightHand) {
    rightHand.addEventListener('thumbstickmoved', function (e) {
      var d = e.detail || {};
      if (Math.abs(d.x || 0) < 0.75 || Date.now() - lastSnapAt < 420) return;
      lastSnapAt = Date.now();
      snap(d.x > 0 ? 1 : -1);
    });
  }

  /* ------------------------------------------- 10. 对外 API 与初始化顺序 */
  var API = {
    S: S, goal: goal, exportData: exportData,
    teleport: teleport, snap: snap, exitVR: exitVR, reset: resetView,
    loadLocalAssets: loadLocalAssets, measureOptimization: measureOptimization, version: '1.2',
    vignette: vignette,
    /* 舒适度开关暴露给主脚本的手柄映射（左手柄按键用） */
    toggleVignette: toggleVignette, toggleSeated: toggleSeated,
    toggleOneHand: toggleOneHand, toggleDwell: toggleDwell,
    teleportTo: function (x, z, label, count) {
      if (typeof GAME === 'undefined' || !GAME.started || GAME.over || GAME.paused) return false;
      var d = Math.hypot(x, z), lim = 122.47;
      if (d > lim) { x *= lim / d; z *= lim / d; }
      rig.object3D.position.set(x, 0, z);
      if (count !== false) S.comfort.teleports++;
      vignette(520);
      if (typeof sfx !== 'undefined' && sfx.thud) sfx.thud();
      return true;
    },
    help: 'window.' + ownerName + '.S 查看状态 · .goal() 成绩 · .exportData() 导出'
  };
  window[ownerName] = API;
  window.PirateVR = API;
  window.XRCore = { goal: goal, exportData: exportData, S: S };  /* 与课程内核同名的等价接口 */

  function init() {
    buildUI(); buildDomPanel(); syncS();
    try { window.renderer = scene.renderer; } catch (e) {}   /* 供课程 vr-probe.js 读 DrawCall */
    requestAnimationFrame(sample);
    try { loadLocalAssets(true); } catch (e) {}
    setTimeout(function () {
      try { if (window.VRProbe && window.VRProbe.toggle) VRProbe.toggle(); } catch (e) {}
    }, 900);
  }
  if (scene.hasLoaded) init();
  else scene.addEventListener('loaded', init, { once: true });
})();
