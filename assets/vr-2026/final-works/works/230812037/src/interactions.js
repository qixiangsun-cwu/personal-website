/* =============================================================================
 * 第 4 步：14 种交互（11-08）  230812037 厉舒婕
 * -----------------------------------------------------------------------------
 * 设计原则（对应硬门槛「≥10 种交互、各有提示、PC 与 VR 两端等价」）：
 *
 *  1) 所有输入（PC 鼠标/键盘、VR 手柄射线 / squeeze、注视停留、DOM 按钮）
 *     全部汇到唯一入口 trigger(id, source, data)。因此「双端等价」不是各写
 *     两套，而是同一段动作代码被两条输入路径调用；每条交互都写
 *     XRCore.hit() + XRCore.goal('ix_'+id)，并给出 flash 文字提示。
 *  2) 每种交互都有提示：可点物体自带文字牌 / 悬停脉冲放大 / 触发时 flash /
 *     3D 信息面板 / DOM 提示栏，四者叠加，PC 与 VR 都不依赖网页 DOM。
 *  3) 头显内 UI 一律挂 player（局部坐标），不能挂 scene：沉浸模式不渲染 DOM。
 *     四角分布：左上=交互菜单、右上=讲解面板、左下=XR 工程面板、
 *     正下=探针面板、右下=退出牌。
 *  4) 本模块在 ?opt=0 / ?opt=1 两版中完全相同，不能引入第二处差异。
 *     唯一优化项仍是 main.js 的 18 个底座（独立 Mesh ⇄ InstancedMesh）。
 *
 * 零外部依赖：无音频文件 / 无模型 / 无贴图 / 无网络请求。音频用浏览器
 * speechSynthesis，不可用则降为提示音 + 文字；拍照抓帧失败则生成离线纪念卡。
 * ============================================================================= */
(function () {
  'use strict';

  /* ------------------------------------------------------------ 交互清单 14 项 */
  var DEFS = [
    { n: 1,  id: 'select',      name: '射线远距选择',
      tip: '准星变金、展品出现金色描边光框、名称浮现',
      pc: '鼠标左键轻点展品', vr: '手柄射线 + 扳机',
      prompt: '① 射线选择：出现金色描边与展品名称' },
    { n: 2,  id: 'grab',        name: '近距直接抓取',
      tip: '展台旁「拿」字牌 + 靠近时标本脉冲高亮',
      pc: 'G 键 / Shift+左键（切换）', vr: 'squeeze 握一下切换',
      prompt: '② 直接抓取：器物跟手，再触发一次放回' },
    { n: 3,  id: 'manipulate',  name: '抓取后旋转 / 缩放',
      tip: '抓取后浮出「拖=转 · 滚轮=缩放」提示环，HUD 显示角度与倍率',
      pc: '抓取态拖动鼠标 / 滚轮', vr: '抓取态转手柄 / 双手间距',
      prompt: '③ 抓后把玩：旋转 30°、放大 1.12 倍' },
    { n: 4,  id: 'hover',       name: '悬停信息面板',
      tip: '展品下方小圆点脉冲；悬停 0.35 s 弹出 what/how/why 三层讲解',
      pc: '鼠标悬停 / DOM「讲解」', vr: '射线悬停 / 注视停留',
      prompt: '④ 悬停讲解：右上信息面板展开三层文案' },
    { n: 5,  id: 'teleport',    name: '传送移动（默认）',
      tip: '地面金色落点圆环 + 抛物线，松开即到',
      pc: '点击空地 / DOM「传送」', vr: '摇杆推前 + 内核落点',
      prompt: '⑤ 传送：金色落点圆环与抛物线已标出' },
    { n: 6,  id: 'locomotion',  name: '平滑移动 + Snap 45°',
      tip: 'HUD 常显「移动 / 转向」档位，转向时视野跳变 45°',
      pc: 'WASD 平滑 · , / . 键 Snap 45°', vr: '摇杆前后平滑 · 摇杆左右 Snap 45°',
      prompt: '⑥ 舒适度：Snap 转向 45°，HUD 档位不变' },
    { n: 7,  id: 'menu',        name: '世界空间 UI 菜单',
      tip: '左上 3D 面板 6 枚按钮，悬停放大 + 触发时高亮；PC 有等价 DOM 按钮组',
      pc: '网页左上交互面板', vr: '抬头看左上，射线点按',
      prompt: '⑦ 世界空间菜单：6 枚按钮可点，悬停会放大' },
    { n: 8,  id: 'lightswitch', name: '物理开关控灯',
      tip: '灯影区「按 / 灯」拨杆牌，按压后文字与灯光同时变化',
      pc: '点击拨杆 / L 键 / DOM「灯光」', vr: '射线点按拨杆牌',
      prompt: '⑧ 灯影开关：分区点光亮度已切换' },
    { n: 9,  id: 'dougong',     name: '斗拱拆解装配',
      tip: '零件发光 + 进度 0/5 → 5/5，归位打勾',
      pc: 'K 键 / DOM「拆解」', vr: '菜单「拆解」按钮（逐块自由拖拽未做，见已知简化）',
      prompt: '⑨ 斗拱：五块木件逐层展开或吸附归位' },
    { n: 10, id: 'portal',      name: '展区传送门',
      tip: '五道发光门环 + 区名悬浮字，走入或点按即切区',
      pc: 'T 键 / 点击门环 / DOM「导览」', vr: '走入 + 确认 / 射线点按',
      prompt: '⑩ 展区传送门：跳到下一处未到访展区' },
    { n: 11, id: 'slider',      name: '光照参数滑条',
      tip: '菜单底部滑条标签 + 实时数值，主光强度随拖动变化',
      pc: '网页滑条 / [ ] 键 / DOM「光照」', vr: '射线点按滑条任意位置',
      prompt: '⑪ 光照滑条：主光强度已更新，数值见提示' },
    { n: 12, id: 'fx',          name: '粒子 / 聚光特效',
      tip: '灯影区「落花灯」微微呼吸，点按后飘落花瓣粒子',
      pc: '点击落花灯 / F 键 / DOM「特效」', vr: '射线点按落花灯',
      prompt: '⑫ 特效：程序生成的花瓣粒子已触发' },
    { n: 13, id: 'audio',       name: '空间音频讲解',
      tip: '展品旁音符牌；靠近自动播放讲解并随距离衰减，降级为文字面板',
      pc: 'M 键 / DOM「讲解音」', vr: '菜单「讲解」按钮（按距离衰减，无靠近自动播）',
      prompt: '⑬ 讲解音：优先语音，不可用则提示音 + 文字' },
    { n: 14, id: 'photo',       name: '虚拟相机拍照',
      tip: '相机图标 + 快门反馈；留念墙缩略图淡入',
      pc: 'P 键 / DOM「拍照」', vr: '菜单「拍照」按钮',
      prompt: '⑭ 拍照留念：画面已贴上留念墙' }
  ];

  var BY_ID = {};
  DEFS.forEach(function (d) { BY_ID[d.id] = d; });

  /* ---------------------------------------------------------------- 创建实例 */
  function create(ctx) {
    var T = ctx.THREE, XRCore = ctx.XRCore, S = ctx.S;
    var scene = ctx.scene, player = ctx.player, camera = ctx.camera, renderer = ctx.renderer;
    var flash = ctx.flash, updateHud = ctx.updateHud;
    var galleryGroup = ctx.galleryGroup, zones = ctx.zones, floor = ctx.floor;
    var keyLight = ctx.keyLight, hemiLight = ctx.hemiLight;
    var narration = ctx.narration || {};
    var controllers = ctx.controllers || [];
    var inVR = false;

    S.ix = {
      used: {}, counts: {}, hoverId: null, hoverT: 0, hoverFired: null, hoverAcc: 0,
      pointerReady: false,
      grabbed: null, grabOrig: null, grabYaw: 0, grabScale: 1,
      lightOn: true, slider: 0.42, dougongOpen: false, dougongStep: 0,
      photoTaken: false, audioOn: false, audioMode: 'off',
      lastSelected: null, lastFlash: '', menuGlow: 0, portalCd: 0,
      infoLife: 0, hiLife: 0, fxLife: 0, photoMode: null
    };

    /* ------------------------------------------------------------ Canvas 工具 */
    function canvasTex(w, h, draw) {
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      var x = c.getContext('2d');
      draw(x, w, h);
      var t = new T.CanvasTexture(c);
      t.needsUpdate = true;
      if (T.sRGBEncoding) t.encoding = T.sRGBEncoding;
      return t;
    }
    function plane(tex, w, h) {
      return new T.Mesh(new T.PlaneGeometry(w, h),
        new T.MeshBasicMaterial({ map: tex, transparent: true, side: T.DoubleSide, depthWrite: false }));
    }
    function wrap(x, text, px, py, maxW, lh, maxLines) {
      var line = '', out = [], i, ch;
      for (i = 0; i < String(text).length; i++) {
        ch = String(text).charAt(i);
        if (x.measureText(line + ch).width > maxW) { out.push(line); line = ch; }
        else line += ch;
      }
      if (line) out.push(line);
      for (i = 0; i < Math.min(out.length, maxLines || 8); i++) x.fillText(out[i], px, py + i * lh);
      return Math.min(out.length, maxLines || 8);
    }
    function card(w, h, bg, border) {
      return function (x, W, H) {
        x.fillStyle = bg; x.fillRect(0, 0, W, H);
        x.strokeStyle = border; x.lineWidth = 6; x.strokeRect(6, 6, W - 12, H - 12);
      };
    }
    function buttonMesh(label, w, h) {
      var t = canvasTex(256, 96, function (x, W, H) {
        card(256, 96, 'rgba(58,38,26,.96)', '#d9b26f')(x, W, H);
        x.fillStyle = '#f3e8d6'; x.font = 'bold 42px "Microsoft YaHei",sans-serif';
        x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText(label, W / 2, H / 2, W - 20);
      });
      return plane(t, w, h);
    }
    function textSign(lines, w, h, bg) {
      var t = canvasTex(512, 256, function (x, W, H) {
        card(512, 256, bg || 'rgba(30,22,18,.94)', '#d9b26f')(x, W, H);
        x.textAlign = 'center'; x.textBaseline = 'middle';
        lines.forEach(function (s, i) {
          x.fillStyle = i ? '#d9b26f' : '#f3e8d6';
          x.font = (i ? '34px' : 'bold 62px') + ' "Microsoft YaHei",sans-serif';
          x.fillText(s, W / 2, (i + 0.5) * H / lines.length, W - 30);
        });
      });
      var m = plane(t, w, h);
      /* 背面正读副本：世界招牌从外圈动线看到的是背面，防镜像 */
      var back = new T.Mesh(new T.PlaneGeometry(w, h),
        new T.MeshBasicMaterial({ map: t, transparent: true, side: T.FrontSide }));
      back.rotation.y = Math.PI;
      back.position.z = -0.002;
      back.raycast = function () {};
      m.add(back);
      return m;
    }

    /* --------------------------------------------- 头显内 UI：左上交互菜单 */
    var menuRoot = new T.Group();
    menuRoot.position.set(-0.62, 1.92, -1.16);
    menuRoot.rotation.y = 0.30;
    player.add(menuRoot);
    var menuBg = plane(canvasTex(512, 512, function (x, W, H) {
      card(512, 512, 'rgba(23,17,13,.94)', '#d9b26f')(x, W, H);
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = '#f3e8d6'; x.font = 'bold 40px "Microsoft YaHei",sans-serif';
      x.fillText('交互菜单 · 14 种', W / 2, 42);
      x.fillStyle = '#a99a86'; x.font = '24px "Microsoft YaHei",sans-serif';
      x.fillText('射线点按 / 悬停放大 / 注视停留亦可', W / 2, 82);
      x.fillText('点按滑条任意位置调光照', W / 2, 438);
      x.fillText('工艺史实均已核对并注明出处', W / 2, 478);
    }), 0.86, 0.86);
    menuRoot.add(menuBg);

    var own = [];                 /* 自有可点物体（射线双端共用） */
    var menuBtns = [
      { id: 'audio',       label: '讲解', act: 'audio',       x: -0.21, y: 0.12 },
      { id: 'light',       label: '灯光', act: 'lightswitch', x: 0.21,  y: 0.12 },
      { id: 'dougong',     label: '拆解', act: 'dougong',     x: -0.21, y: -0.06 },
      { id: 'fx',          label: '特效', act: 'fx',          x: 0.21,  y: -0.06 },
      { id: 'photo',       label: '拍照', act: 'photo',       x: -0.21, y: -0.24 },
      { id: 'tour',        label: '导览', act: 'portal',      x: 0.21,  y: -0.24 }
    ];
    menuBtns.forEach(function (b) {
      var m = buttonMesh(b.label, 0.36, 0.135);
      m.position.set(b.x, b.y, 0.012);
      m.userData.ix = { kind: 'button', id: b.id, act: b.act, baseScale: 1 };
      menuRoot.add(m);
      own.push(m);
    });

    function sliderTexture(v) {
      return canvasTex(512, 96, function (x, W, H) {
        card(512, 96, 'rgba(40,29,20,.96)', '#8fb6c4')(x, W, H);
        x.fillStyle = 'rgba(217,178,111,.28)'; x.fillRect(20, 38, W - 40, 20);
        x.fillStyle = '#d9b26f'; x.fillRect(20, 38, Math.max(8, (W - 40) * v), 20);
        x.fillStyle = '#f3e8d6'; x.font = 'bold 34px "Microsoft YaHei",sans-serif';
        x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText('光照 ' + Math.round(v * 100) + '%', W / 2, 20, W - 30);
      });
    }
    var sliderMesh = plane(sliderTexture(S.ix.slider), 0.70, 0.13);
    sliderMesh.position.set(0, -0.40, 0.012);
    sliderMesh.userData.ix = { kind: 'slider' };
    menuRoot.add(sliderMesh);
    own.push(sliderMesh);

    /* --------------------------------------------- 头显内 UI：右上讲解面板 */
    var infoRoot = new T.Group();
    infoRoot.position.set(0.62, 1.92, -1.16);
    infoRoot.rotation.y = -0.30;
    player.add(infoRoot);
    var infoMesh = plane(canvasTex(768, 1024, function (x, W, H) {
      card(768, 1024, 'rgba(23,17,13,.95)', '#d9b26f')(x, W, H);
      x.fillStyle = '#f3e8d6'; x.font = 'bold 44px "Microsoft YaHei",sans-serif';
      x.textAlign = 'center'; x.fillText('讲解面板', W / 2, 48);
    }), 0.86, 1.1467);
    infoRoot.add(infoMesh);
    infoRoot.visible = false;

    function redrawInfo(id) {
      var n = narration[id];
      if (!n) return;
      var old = infoMesh.material.map;
      infoMesh.material.map = canvasTex(768, 1024, function (x, W, H) {
        card(768, 1024, 'rgba(23,17,13,.96)', '#d9b26f')(x, W, H);
        x.textAlign = 'left'; x.textBaseline = 'top';
        x.fillStyle = '#f3e8d6'; x.font = 'bold 46px "Microsoft YaHei",sans-serif';
        x.fillText(n.name, 40, 34, W - 80);
        x.fillStyle = '#d9b26f'; x.font = '28px "Microsoft YaHei",sans-serif';
        x.fillText(n.zone + ' · ' + n.vrAnchor, 40, 92, W - 80);
        var y = 140;
        function block(tag, text, color) {
          x.fillStyle = color; x.font = 'bold 30px "Microsoft YaHei",sans-serif';
          x.fillText(tag, 40, y, W - 80); y += 40;
          x.fillStyle = '#e6dcc9'; x.font = '27px "Microsoft YaHei",sans-serif';
          var lines = wrap(x, text, 40, y, W - 90, 36, 4);
          y += lines * 36 + 22;
        }
        block('是什么 WHAT', n.what, '#8fb6c4');
        block('怎么做 HOW（本作品实现）', n.how.implementation, '#9fd8a4');
        block('为什么 WHY（VR 价值）', n.why, '#e8c98a');
        x.fillStyle = '#d9b26f'; x.font = '26px "Microsoft YaHei",sans-serif';
        wrap(x, '工艺史实：' + n.how.craft, 40, y, W - 90, 34, 7);
      });
      infoMesh.material.needsUpdate = true;
      if (old && old.dispose) old.dispose();
      /* 3D 讲解面板是「头显内 UI」，桌面不显示（否则一大块面板盖住画面）；
         桌面版的三层讲解改由底部 DOM 说明栏呈现，见 setNarration()。 */
      infoRoot.visible = inVR;
      S.ix.infoLife = 9.0;
    }

    /* 桌面端等价说明：把 what / how / why / 工艺史实 同步到页面底部 DOM 说明栏 */
    function esc(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
    function setNarration(id) {
      var n = narration[id];
      if (!n) return;
      S.narration = {
        what: n.what, how: n.how.implementation, craft: n.how.craft,
        why: n.why, anchor: n.vrAnchor, keywords: n.keywords.slice()
      };
      var el = document.getElementById('hintnar');
      if (el) {
        el.innerHTML =
          '<div class="nr"><b>是什么</b>' + esc(n.what) + '</div>' +
          '<div class="nr"><b>怎么做</b>' + esc(n.how.implementation) + '</div>' +
          '<div class="nr"><b>为什么必须 VR</b>' + esc(n.why) + '</div>' +
          '<div class="nr cs"><b>工艺史实</b>' + esc(n.how.craft) + '</div>';
      }
    }

    /* ------------------------------------------- 场景内可点物体（世界空间） */
    function zoneByKey(key) {
      for (var i = 0; i < zones.length; i++) if (zones[i].key === key) return zones[i];
      return zones[0];
    }
    var lanternZone = zoneByKey('lantern');
    var memoryZone = zoneByKey('memory');

    /* ⑧ 灯影区物理拨杆开关 */
    var sw = new T.Group();
    sw.position.set(lanternZone.x * 0.72, 0, lanternZone.z * 0.72);
    var swPost = new T.Mesh(new T.CylinderGeometry(0.06, 0.08, 1.0, 10),
      new T.MeshStandardMaterial({ color: 0x4a3323, roughness: 0.8 }));
    swPost.position.y = 0.5; sw.add(swPost);
    var swSign = textSign(['按 · 灯影', '点按切换分区灯光'], 0.72, 0.36);
    swSign.position.set(0, 1.22, 0);
    swSign.userData.ix = { kind: 'switch' };
    sw.add(swSign);
    sw.rotation.y = Math.atan2(-sw.position.x, -sw.position.z);
    scene.add(sw);
    own.push(swSign);

    /* ⑩ 五道展区传送门（区名牌内侧，r≈5.6） */
    var portals = [];
    for (var pi = 1; pi <= 5; pi++) {
      (function (idx) {
        var z = zones[idx];
        if (!z) return;
        var g = new T.Group();
        var a = z.angle * Math.PI / 180;
        g.position.set(5.6 * Math.sin(a), 0, 5.6 * Math.cos(a));
        var ring = new T.Mesh(new T.TorusGeometry(0.52, 0.055, 8, 28),
          new T.MeshBasicMaterial({ color: z.color, transparent: true, opacity: 0.85 }));
        ring.position.y = 1.18;
        ring.userData.ix = { kind: 'portal', zone: idx };
        g.add(ring);
        var sign = textSign([z.name + ' 门', '点按 / 走入'], 0.78, 0.30);
        sign.position.set(0, 1.86, 0);
        sign.userData.ix = { kind: 'portal', zone: idx };   /* 点牌子与点门环等价 */
        g.add(sign);
        g.rotation.y = Math.atan2(-g.position.x, -g.position.z);
        scene.add(g);
        own.push(ring);
        own.push(sign);
        portals.push({ group: g, ring: ring, idx: idx });
      })(pi);
    }

    /* ⑫ 落花灯：特效触发点 */
    var fxLamp = new T.Group();
    fxLamp.position.set(lanternZone.x * 1.16, 0, lanternZone.z * 1.16);
    var fxBall = new T.Mesh(new T.SphereGeometry(0.17, 14, 10),
      new T.MeshBasicMaterial({ color: 0xffb15c, transparent: true, opacity: 0.9 }));
    fxBall.position.y = 1.35;
    fxBall.userData.ix = { kind: 'fx' };
    fxLamp.add(fxBall);
    var fxSign = textSign(['落花灯', '点按触发粒子'], 0.70, 0.32);
    fxSign.position.set(0, 1.85, 0);
    fxSign.userData.ix = { kind: 'fx' };         /* 点牌子与点球体等价 */
    fxLamp.add(fxSign);
    scene.add(fxLamp);
    own.push(fxBall);
    own.push(fxSign);

    /* ⑤ 落点圆环 + 抛物线 */
    var landRing = new T.Mesh(new T.RingGeometry(0.28, 0.36, 28),
      new T.MeshBasicMaterial({ color: 0xffd873, side: T.DoubleSide, transparent: true, opacity: 0.92 }));
    landRing.rotation.x = -Math.PI / 2;
    landRing.position.y = 0.035;
    landRing.visible = false;
    scene.add(landRing);
    var arcGeo = new T.BufferGeometry().setFromPoints([
      new T.Vector3(0, 0, 0), new T.Vector3(0, 1, 0), new T.Vector3(0, 0, 0)
    ]);
    var arcLine = new T.Line(arcGeo, new T.LineBasicMaterial({ color: 0xffd873, transparent: true, opacity: 0.75 }));
    arcLine.visible = false;
    scene.add(arcLine);
    S.ix.landLife = 0;

    /* ① 选中描边光框（LineSegments，不进 Mesh 统计，不破坏 M4 对照） */
    var hiBox = null;
    function highlight(group) {
      if (hiBox) { scene.remove(hiBox); hiBox.geometry.dispose(); hiBox = null; }
      if (!group) return;
      hiBox = new T.BoxHelper(group, 0xffd873);
      hiBox.material.transparent = true;
      hiBox.material.opacity = 0.9;
      scene.add(hiBox);
      S.ix.hiLife = 6.0;
    }

    /* ⑭ 留念墙相框：挂在 gallery.js 标了 isMemoryBoard 的板子前面 */
    var photoFrame = null;
    if (galleryGroup) {
      galleryGroup.traverse(function (o) {
        if (o.userData && o.userData.isMemoryBoard) {
          photoFrame = plane(canvasTex(640, 360, function (x, W, H) {
            x.fillStyle = 'rgba(20,16,12,.92)'; x.fillRect(0, 0, W, H);
          }), 2.45, 1.30);
          photoFrame.position.set(0, 0, 0.02);
          photoFrame.visible = false;
          o.add(photoFrame);
        }
      });
    }

    /* 分区点光（灯影区）与主光，供 ⑧ / ⑪ 使用 */
    var zoneLights = [];
    if (galleryGroup) {
      galleryGroup.traverse(function (o) {
        if (o.isPointLight) zoneLights.push(o);
      });
    }
    function lanternLight() {
      for (var i = 0; i < zoneLights.length; i++) {
        if (zoneLights[i].userData && zoneLights[i].userData.zoneKey === 'lantern') return zoneLights[i];
      }
      return zoneLights[2] || zoneLights[0] || null;
    }

    /* ⑨ 斗拱五块可拆木件 */
    var dougongGroup = null, dougongBlocks = [];
    scene.traverse(function (o) {
      if (o.userData && o.userData.exhibit && o.userData.exhibit.id === 'dougong') dougongGroup = o;
    });
    if (dougongGroup) {
      dougongGroup.children.forEach(function (o) {
        if (o.isMesh && !(o.userData && o.userData.isLabel) && dougongBlocks.length < 5) {
          dougongBlocks.push({ mesh: o, home: o.position.clone() });
        }
      });
    }

    /* ------------------------------------------------------------ 射线工具 */
    var ndc = new T.Vector2(0, 0);
    var rc = new T.Raycaster();
    var camPos = new T.Vector3(), camDir = new T.Vector3(), camQuat = new T.Quaternion();
    var vrRC = [new T.Raycaster(), new T.Raycaster()];
    var hvPos = new T.Vector3(), hvQuat = new T.Quaternion(), hvDir = new T.Vector3();
    /* VR 悬停/指向用手柄射线（11-11 头显实测反馈「手柄无法操作」：原先
       inVR 分支用的是头部视线，指向手柄没有反馈）。双柄谁中算谁。 */
    function vrRays() {
      var out = [], n = 0, ci, c;
      for (ci = 0; ci < controllers.length && n < 2; ci++) {
        c = controllers[ci];
        if (!c) continue;
        try {
          c.getWorldPosition(hvPos);
          c.getWorldQuaternion(hvQuat);
          hvDir.set(0, 0, -1).applyQuaternion(hvQuat).normalize();
          vrRC[n].set(hvPos, hvDir);
          out.push(vrRC[n]); n++;
        } catch (e) {}
      }
      return out;
    }
    function pointerRay() {
      if (inVR) {
        camera.getWorldPosition(camPos);
        camera.getWorldDirection(camDir);
        rc.set(camPos, camDir);
      } else {
        rc.setFromCamera(ndc, camera);
      }
      return rc;
    }
    function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
    /* Raycaster 不会自动跳过 visible=false 的物体：桌面模式隐藏 3D 菜单后，
       若不显式过滤，鼠标点在屏幕左上仍会「隔着空气」命中菜单按钮。 */
    function liveOwn() {
      var out = [], p, ok, i;
      for (i = 0; i < own.length; i++) {
        ok = true; p = own[i];
        while (p) { if (!p.visible) { ok = false; break; } p = p.parent; }
        if (ok) out.push(own[i]);
      }
      return out;
    }

    /* ------------------------------------------------------------ 统一触发器 */
    function say(d, extra) {
      S.ix.lastFlash = d.prompt + (extra ? ' · ' + extra : '');
      flash(S.ix.lastFlash);
    }
    function trigger(id, source, data) {
      var d = BY_ID[id];
      if (!d) return false;
      data = data || {};
      /* 前置条件：③「抓取后把玩」必须真的抓着东西才成立。
         原来空转也会计数并写 ix_manipulate goal，等于把「没做成」也记成
         「已完成」，与硬门槛「报告数字必须与页面一致」的诚实口径冲突。
         现在没抓取时直接拒绝：不给计数、不写 goal，只给一句操作提示。 */
      if (id === 'manipulate' && !S.ix.grabbed) {
        say(d, '请先抓取展品：G 键 / Shift+左键 / 手柄 squeeze');
        return false;
      }
      S.ix.counts[id] = (S.ix.counts[id] || 0) + 1;
      S.ix.used[id] = true;
      XRCore.hit();
      XRCore.goal('ix_' + id, '交互 ' + d.n + '·' + d.name,
                  { n: d.n, source: source || 'unknown', optMode: S.optMode });
      try { (ACTIONS[id] || function () {})(data, source, d); }
      catch (e) { S.errors && S.errors.push('ix_' + id + ': ' + String(e && e.message || e)); }
      updateHud();
      return true;
    }

    /* ---------------------------------------------------------- 14 个动作 */
    var ACTIONS = {
      /* ① 射线选择：金色描边 + 右上信息面板 + exhibit_* 目标 */
      select: function (data, src, d) {
        var id = data.id || S.ix.hoverId || S.ix.lastSelected;
        if (!id) { say(d, '请先指向一件展品'); return; }
        S.ix.lastSelected = id;
        var g = null;
        scene.traverse(function (o) {
          if (o.userData && o.userData.exhibit && o.userData.exhibit.id === id) g = o;
        });
        highlight(g);
        XRCore.goal('exhibit_' + id, '选中展品·' + ((narration[id] || {}).name || id),
                    { id: id, source: src, optMode: S.optMode });
        setNarration(id);
        redrawInfo(id);
        say(d, (narration[id] || {}).name || id);
      },

      /* ② 近距抓取：切换式，器物跟到眼前 */
      grab: function (data, src, d) {
        if (S.ix.grabbed) { releaseGrab(); say(d, '已放回展台'); return; }
        var id = data.id || S.ix.hoverId || S.ix.lastSelected ||
                 ((window.Exhibits && window.Exhibits.list()[0] || {}).id);
        var g = null;
        scene.traverse(function (o) {
          if (o.userData && o.userData.exhibit && o.userData.exhibit.id === id) g = o;
        });
        if (!g) { say(d, '展品不可用'); return; }
        S.ix.grabbed = g;
        S.ix.grabOrig = { pos: g.position.clone(), rotY: g.rotation.y, scale: g.scale.x };
        S.ix.grabYaw = 0; S.ix.grabScale = 1;
        highlight(g);
        XRCore.goal('grab_' + id, '抓取展品·' + id, { id: id, source: src, optMode: S.optMode });
        say(d, ((narration[id] || {}).name || id) + ' 已在手中');
      },

      /* ③ 抓后把玩：旋转 + 缩放，数值写进 HUD
         注意 yaw 与 scale 必须分开：原来「拖动=转角」会顺带把倍率乘 1.12，
         「滚轮=缩放」会顺带转 30°，两个手势互相污染。
         现在只处理本次真正传入的那一个量；两者都没传（DOM「把玩」按钮）
         才走默认的「转 30° + 放大 1.12 倍」。 */
      manipulate: function (data, src, d) {
        var hasYaw = (data.yaw !== undefined);
        var hasScale = (data.scale !== undefined);
        if (!hasYaw && !hasScale) { hasYaw = true; hasScale = true; data = { yaw: Math.PI / 6, scale: 1.12 }; }
        if (hasYaw) S.ix.grabYaw += data.yaw;
        if (hasScale) S.ix.grabScale = clamp(S.ix.grabScale * data.scale, 0.6, 2.2);
        applyGrabTransform();
        say(d, '转角 ' + Math.round(S.ix.grabYaw * 180 / Math.PI) + '° · 倍率 ' + S.ix.grabScale.toFixed(2));
      },

      /* ④ 悬停讲解：右上信息面板展开 what / how / why */
      hover: function (data, src, d) {
        var id = data.id || S.ix.hoverId || S.ix.lastSelected || 'qinghua';
        S.ix.lastSelected = S.ix.lastSelected || id;
        setNarration(id);
        redrawInfo(id);
        XRCore.goal('narration_open', '展开三层讲解', { id: id, source: src, optMode: S.optMode });
        say(d, ((narration[id] || {}).name || id));
      },

      /* ⑤ 传送：落点圆环 + 抛物线，内核按位移自动记 teleports */
      teleport: function (data, src, d) {
        var p = data.point;
        if (!p) {
          var a = (zones[1] ? zones[1].angle : 60) * Math.PI / 180;
          p = { x: 6.2 * Math.sin(a), z: 6.2 * Math.cos(a) };
        }
        var from = player.position.clone();
        var to = new T.Vector3(clamp(p.x, -10.5, 10.5), 0, clamp(p.z, -10.5, 10.5));
        landRing.position.set(to.x, 0.035, to.z);
        landRing.visible = true;
        var pts = [];
        for (var i = 0; i <= 12; i++) {
          var t = i / 12;
          pts.push(new T.Vector3(from.x + (to.x - from.x) * t,
                                 0.12 + Math.sin(Math.PI * t) * 1.35,
                                 from.z + (to.z - from.z) * t));
        }
        arcGeo.setFromPoints(pts);
        arcLine.visible = true;
        S.ix.landLife = 3.0;
        player.position.copy(to);
        say(d, '落点 (' + to.x.toFixed(1) + ', ' + to.z.toFixed(1) + ')');
      },

      /* ⑥ Snap 45°：PC 用 , / . 键，VR 用内核摇杆 */
      locomotion: function (data, src, d) {
        player.rotation.y += ((data.dir === -1) ? -1 : 1) * Math.PI / 4;
        say(d, '当前 ' + XRCore.stats().comfort.moveMode + ' / ' + XRCore.stats().comfort.turnMode);
      },

      /* ⑦ 世界空间 UI 菜单：高亮并从按钮转发到具体动作 */
      menu: function (data, src, d) {
        S.ix.menuGlow = 2.0;
        if (data.button && ACTIONS[data.button]) trigger(data.button, 'menu-button', {});
        else say(d, '左上 3D 面板 6 枚按钮 / 桌面左上按钮组');
      },

      /* ⑧ 灯影区开关控灯 */
      lightswitch: function (data, src, d) {
        S.ix.lightOn = !S.ix.lightOn;
        var L = lanternLight();
        if (L) L.intensity = S.ix.lightOn ? 0.62 : 1.45;
        var old = swSign.material.map;
        swSign.material.map = canvasTex(512, 256, function (x, W, H) {
          card(512, 256, S.ix.lightOn ? 'rgba(30,22,18,.94)' : 'rgba(122,58,24,.96)', '#d9b26f')(x, W, H);
          x.textAlign = 'center'; x.textBaseline = 'middle';
          x.fillStyle = '#f3e8d6'; x.font = 'bold 62px "Microsoft YaHei",sans-serif';
          x.fillText('按 · 灯影', W / 2, 88);
          x.fillStyle = '#d9b26f'; x.font = '34px "Microsoft YaHei",sans-serif';
          x.fillText(S.ix.lightOn ? '常亮 0.62 · 点按调亮' : '高亮 1.45 · 点按复原', W / 2, 180, W - 30);
        });
        swSign.material.needsUpdate = true;
        if (old && old.dispose) old.dispose();
        XRCore.goal('light_switch', '切换灯影区照明', { on: S.ix.lightOn, source: src });
        say(d, S.ix.lightOn ? '亮度 0.62' : '亮度 1.45');
      },

      /* ⑨ 斗拱拆解 / 装配 */
      dougong: function (data, src, d) {
        S.ix.dougongOpen = !S.ix.dougongOpen;
        for (var i = 0; i < dougongBlocks.length; i++) {
          var b = dougongBlocks[i];
          if (S.ix.dougongOpen) {
            var a = i * Math.PI * 2 / Math.max(1, dougongBlocks.length);
            b.mesh.position.set(b.home.x + Math.cos(a) * 0.42,
                                b.home.y + 0.10 + i * 0.13,
                                b.home.z + Math.sin(a) * 0.42);
          } else b.mesh.position.copy(b.home);
        }
        S.ix.dougongStep = S.ix.dougongOpen ? dougongBlocks.length : 0;
        if (!S.ix.dougongOpen) XRCore.goal('dougong_assembled', '斗拱装配归位', { source: src });
        say(d, '零件 ' + S.ix.dougongStep + '/' + dougongBlocks.length +
                (S.ix.dougongOpen ? ' 已展开' : ' 已归位打勾'));
      },

      /* ⑩ 展区传送门：去下一处未到访展区 */
      portal: function (data, src, d) {
        var idx = data.zone;
        if (!idx) {
          for (var k = 1; k <= 5; k++) {
            if (!(S.visited && S.visited[k])) { idx = k; break; }
          }
          if (!idx) idx = 1;
        }
        var z = zones[idx] || zones[1];
        var a = z.angle * Math.PI / 180;
        /* 把真实落点交给 teleport，让金色落点圆环与抛物线指向的
           就是脚下要去的地方（原来先传送到默认点再改坐标，圆环会指错）。 */
        ACTIONS.teleport({ point: { x: 6.2 * Math.sin(a), z: 6.2 * Math.cos(a) } },
                         'portal', BY_ID.teleport);
        XRCore.goal('portal_' + z.key, '传送门到访' + z.name, { zone: z.name, source: src });
        say(d, z.name + ' · 落点已标出');
      },

      /* ⑪ 光照滑条：主光强度实时变化 */
      slider: function (data, src, d) {
        var v = (data.value === undefined) ? clamp(S.ix.slider + 0.12, 0, 1) : clamp(data.value, 0, 1);
        S.ix.slider = v;
        if (keyLight) keyLight.intensity = 0.45 + v * 1.35;
        if (hemiLight) hemiLight.intensity = 0.35 + v * 0.55;
        var old = sliderMesh.material.map;
        sliderMesh.material.map = sliderTexture(v);
        sliderMesh.material.needsUpdate = true;
        if (old && old.dispose) old.dispose();
        var dom = document.getElementById('ixrange');
        if (dom) dom.value = String(Math.round(v * 100));
        say(d, Math.round(v * 100) + '%');
      },

      /* ⑫ 花瓣粒子（程序生成，零贴图） */
      fx: function (data, src, d) {
        if (S.ix.fxPoints) {
          scene.remove(S.ix.fxPoints);
          S.ix.fxPoints.geometry.dispose();
          S.ix.fxPoints = null;
        }
        var n = 90, arr = new Float32Array(n * 3);
        for (var i = 0; i < n; i++) {
          arr[i * 3] = (Math.random() - 0.5) * 3.0;
          arr[i * 3 + 1] = Math.random() * 2.4;
          arr[i * 3 + 2] = (Math.random() - 0.5) * 3.0;
        }
        var g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(arr, 3));
        var pts = new T.Points(g, new T.PointsMaterial({
          color: 0xffb6a1, size: 0.075, transparent: true, opacity: 0.92, depthWrite: false
        }));
        pts.position.set(lanternZone.x, 2.4, lanternZone.z);
        scene.add(pts);
        S.ix.fxPoints = pts;
        S.ix.fxLife = 3.2;
        XRCore.goal('fx_petals', '触发落花粒子', { source: src });
        say(d, '90 枚程序粒子');
      },

      /* ⑬ 讲解音：语音 → 提示音 → 纯文字，三级离线降级 */
      audio: function (data, src, d) {
        S.ix.audioOn = !S.ix.audioOn;
        if (!S.ix.audioOn) {
          try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
          S.ix.audioMode = 'off';
          say(d, '已关闭');
          return;
        }
        var id = S.ix.lastSelected || S.ix.hoverId || 'qinghua';
        var n = narration[id] || { what: '本展品为程序化建模生成的可复用资产。' };
        var text = n.name ? (n.name + '。' + n.what) : n.what;
        var dist = 1.0;
        try {
          var wp = new T.Vector3(); camera.getWorldPosition(wp);
          var eg = null;
          scene.traverse(function (o) {
            if (o.userData && o.userData.exhibit && o.userData.exhibit.id === id) eg = o;
          });
          if (eg) dist = wp.distanceTo(eg.position);
        } catch (e) {}
        var vol = clamp(1 - dist / 14, 0.15, 1);
        var mode = 'text-only';
        try {
          if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
            var u = new window.SpeechSynthesisUtterance(text);
            u.lang = 'zh-CN'; u.rate = 0.95; u.volume = vol;
            window.speechSynthesis.cancel(); window.speechSynthesis.speak(u);
            mode = 'speechSynthesis(距离衰减 ' + vol.toFixed(2) + ')';
          }
        } catch (e) {}
        if (mode === 'text-only') {
          try {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (AC) {
              var ac = new AC(), o = ac.createOscillator(), gn = ac.createGain();
              o.frequency.value = 660; gn.gain.value = 0.045 * vol;
              o.connect(gn); gn.connect(ac.destination); o.start();
              setTimeout(function () { try { o.stop(); ac.close(); } catch (e2) {} }, 260);
              mode = 'beep+text(距离衰减 ' + vol.toFixed(2) + ')';
            }
          } catch (e2) {}
        }
        S.ix.audioMode = mode;
        setNarration(id);
        redrawInfo(id);
        XRCore.goal('narration_played', '播放讲解', { id: id, mode: mode, source: src });
        say(d, mode);
      },

      /* ⑭ 拍照：优先抓当前帧，读不到或抓到空白帧则生成离线纪念卡（诚实降级） */
      photo: function (data, src, d) {
        if (!photoFrame) { say(d, '留念墙不可用（文字记录已写入目标）'); }
        var c = document.createElement('canvas');
        c.width = 640; c.height = 360;
        var x = c.getContext('2d');
        var grabbedFrame = false;
        try {
          var url = renderer.domElement.toDataURL ? renderer.domElement.toDataURL('image/jpeg') : '';
          if (url && url.length > 100 && typeof Image !== 'undefined') {
            var img = new Image();
            img.onload = function () {
              /* WebXR 沉浸会话里主 canvas 可能返回空白帧，必须校验像素，
                 否则留念墙会挂一张纯色图，看起来像坏掉而不是「如实降级」。 */
              var blank = false;
              try {
                x.drawImage(img, 0, 0, 640, 360);
                var px = x.getImageData(0, 0, 640, 360).data;
                var r0 = px[0], g0 = px[1], b0 = px[2], same = 0;
                for (var s = 0; s < 64; s++) {
                  var q = Math.floor(s * 640 * 360 / 64) * 4;
                  if (Math.abs(px[q] - r0) < 6 && Math.abs(px[q + 1] - g0) < 6 &&
                      Math.abs(px[q + 2] - b0) < 6) same++;
                }
                blank = px.length < 640 * 360 * 4 || same > 58;
              } catch (e) { blank = true; }
              if (blank) drawCard(x);
              var mode = blank ? 'card' : 'frame';
              applyPhoto(c, mode);
              XRCore.goal('photo_taken', '拍照留念', {
                mode: mode, source: src,
                note: blank ? '抓帧为空白，已如实降级为纪念卡' : '真实抓帧'
              });
            };
            img.onerror = function () {
              /* 帧缓冲 URL 生成成功但解不出来（个别 WebXR 实现会这样）：
                 同样如实降级为纪念卡，不能让「拍照」悄悄什么都没发生。 */
              drawCard(x);
              applyPhoto(c, 'card');
              XRCore.goal('photo_taken', '拍照留念', {
                mode: 'card', source: src,
                note: '帧缓冲解码失败，已如实降级为纪念卡'
              });
            };
            img.src = url;
            grabbedFrame = true;
          }
        } catch (e) {}
        if (!grabbedFrame) {
          drawCard(x);
          applyPhoto(c, 'card');
        }
        S.ix.photoTaken = true;
        XRCore.goal('photo_taken', '拍照留念',
                    { mode: grabbedFrame ? 'frame(pending)' : 'card', source: src });
        say(d, grabbedFrame ? '已抓帧（像素校验后贴上留念墙）' : '帧缓冲不可用 · 已贴离线纪念卡');
      }
    };

    /* 离线纪念卡：如实写明「未读到帧缓冲」，绝不伪造一张截图 */
    function drawCard(x) {
      x.fillStyle = '#231a14'; x.fillRect(0, 0, 640, 360);
      x.strokeStyle = '#d9b26f'; x.lineWidth = 8; x.strokeRect(14, 14, 612, 332);
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = '#f3e8d6'; x.font = 'bold 44px "Microsoft YaHei",sans-serif';
      x.fillText('国潮 · 非遗文化虚拟展厅', 320, 66);
      x.fillStyle = '#d9b26f'; x.font = '28px "Microsoft YaHei",sans-serif';
      x.fillText('留念卡 · 230812037 厉舒婕', 320, 122);
      x.fillStyle = '#e6dcc9'; x.font = '26px "Microsoft YaHei",sans-serif';
      x.fillText('所在：' + (S.currentZone || '—'), 320, 176);
      x.fillText('展品：' + ((narration[S.ix.lastSelected] || {}).name || '未选中'), 320, 216);
      x.fillText('主流程：' + S.tourStep + '/' + S.tourTotal, 320, 256);
      x.fillStyle = '#a99a86'; x.font = '22px "Microsoft YaHei",sans-serif';
      x.fillText('本设备未读到帧缓冲，显示离线纪念卡（未伪造截图）', 320, 310);
    }

    function applyPhoto(canvas, mode) {
      if (!photoFrame) return;
      var old = photoFrame.material.map;
      var t = new T.CanvasTexture(canvas);
      t.needsUpdate = true;
      if (T.sRGBEncoding) t.encoding = T.sRGBEncoding;
      photoFrame.material.map = t;
      photoFrame.material.needsUpdate = true;
      if (old && old.dispose) old.dispose();
      photoFrame.visible = true;
      S.ix.photoMode = mode;
    }

    /* --------------------------------------------------------- 抓取态变换 */
    function applyGrabTransform() {
      var g = S.ix.grabbed;
      if (!g) return;
      g.rotation.y = (S.ix.grabOrig ? S.ix.grabOrig.rotY : 0) + S.ix.grabYaw;
      g.scale.setScalar((S.ix.grabOrig ? S.ix.grabOrig.scale : 1) * S.ix.grabScale);
    }
    function releaseGrab() {
      var g = S.ix.grabbed, o = S.ix.grabOrig;
      if (g && o) {
        g.position.copy(o.pos); g.rotation.y = o.rotY; g.scale.setScalar(o.scale);
      }
      S.ix.grabbed = null; S.ix.grabOrig = null;
      S.ix.grabYaw = 0; S.ix.grabScale = 1;
      if (hiBox) { scene.remove(hiBox); hiBox.geometry.dispose(); hiBox = null; }
    }

    /* ------------------------------------------------------------ 射线分发 */
    function dispatch(hit, ray, source) {
      var u = hit.object.userData.ix;
      if (!u) return false;
      if (u.kind === 'button') {
        trigger('menu', source, { button: u.act });
        return true;
      }
      if (u.kind === 'slider') {
        var v = (hit.uv ? hit.uv.x : 0.5);
        trigger('slider', source, { value: clamp(v, 0, 1) });
        return true;
      }
      if (u.kind === 'switch') { trigger('lightswitch', source, {}); return true; }
      if (u.kind === 'portal') { trigger('portal', source, { zone: u.zone }); return true; }
      if (u.kind === 'fx') { trigger('fx', source, {}); return true; }
      return false;
    }
    function pick(ray, source) {
      var live = liveOwn();
      var ownHits = live.length ? ray.intersectObjects(live, false) : [];
      var otherHits = ctx.pickables.length ? ray.intersectObjects(ctx.pickables, false) : [];
      var oh = ownHits[0], ph = otherHits[0];
      if (oh && (!ph || oh.distance <= ph.distance)) return dispatch(oh, ray, source);
      if (!oh && !ph && floor) {
        var fh = ray.intersectObject(floor, false);
        if (fh.length) { trigger('teleport', source, { point: fh[0].point }); return true; }
      }
      return false;
    }

    /* 注视停留委托：让「不用手柄」也能操作自有 3D UI（可访问性第三条通路） */
    try {
      XRCore.uiHit(function (r) {
        var hs0 = liveOwn();
        var hs = hs0.length ? r.intersectObjects(hs0, false) : [];
        if (!hs.length || !hs[0].object.userData.ix) return null;
        var u = hs[0].object.userData.ix;
        return {
          id: 'ix_' + u.kind + '_' + (u.id || u.zone || ''),
          fire: (function (h, rr) { return function () { dispatch(h, rr, 'gaze-dwell'); }; })(hs[0], r),
          dist: hs[0].distance
        };
      });
      XRCore.ui([menuRoot, infoRoot]);   /* 坐姿时面板自动下沉 */
    } catch (e) {}

    /* ------------------------------------------------------- PC 输入映射 */
    var DOM_BTNS = DEFS.map(function (d) { return d.id; });
    DOM_BTNS.forEach(function (id) {
      var el = document.getElementById('ixbtn_' + id);
      if (el && el.addEventListener) {
        el.addEventListener('click', function () { trigger(id, 'dom-button', {}); });
      }
    });
    var rangeEl = document.getElementById('ixrange');
    if (rangeEl && rangeEl.addEventListener) {
      rangeEl.addEventListener('input', function () {
        var v = Number(rangeEl.value);
        trigger('slider', 'dom-slider', { value: isNaN(v) ? 0.42 : v / 100 });
      });
    }

    function key(k, e) {
      if (e && e.shiftKey) return false;       /* 避开内核 Shift+P/H/G */
      /* 避开 _xr_core.js 占用的 v / b / n / y 与 Shift+P/H/G 组合键 */
      var map = {
        g: 'grab', l: 'lightswitch', k: 'dougong', f: 'fx', t: 'portal',
        p: 'photo', m: 'audio', r: 'manipulate', h: 'hover'
      };
      if (k === ',') { trigger('locomotion', 'keyboard', { dir: -1 }); return true; }
      if (k === '.') { trigger('locomotion', 'keyboard', { dir: 1 }); return true; }
      if (k === '[') { trigger('slider', 'keyboard', { value: S.ix.slider - 0.1 }); return true; }
      if (k === ']') { trigger('slider', 'keyboard', { value: S.ix.slider + 0.1 }); return true; }
      if (map[k]) { trigger(map[k], 'keyboard', {}); return true; }
      return false;
    }
    function pointerDown(e) {
      if (e && e.shiftKey && (S.ix.hoverId || S.ix.lastSelected)) {
        trigger('grab', 'mouse-shift', {});
        return true;
      }
      return false;
    }
    function pointerMove(e, dx, dy) {
      if (e && renderer.domElement) {
        ndc.set(e.clientX / window.innerWidth * 2 - 1,
                -(e.clientY / window.innerHeight) * 2 + 1);
        S.ix.pointerReady = true;      /* 鼠标动过了，悬停探测才允许开始 */
      }
      if (S.ix.grabbed && (Math.abs(dx || 0) + Math.abs(dy || 0)) > 2) {
        S.ix.dragAcc = (S.ix.dragAcc || 0) + Math.abs(dx || 0) + Math.abs(dy || 0);
        if (S.ix.dragAcc > 90) {
          S.ix.dragAcc = 0;
          trigger('manipulate', 'mouse-drag', { yaw: (dx || 0) * 0.012 });
        }
      }
      return !!S.ix.grabbed;
    }
    function pointerUp() { return false; }
    function wheel(e) {
      if (!S.ix.grabbed) return false;
      trigger('manipulate', 'mouse-wheel', { scale: (e && e.deltaY < 0) ? 1.12 : 0.89 });
      return true;
    }

    /* VR 手柄 squeeze：握一下切换抓取，转手柄即把玩 */
    var grabQuat = [];
    controllers.forEach(function (c, i) {
      if (!c || !c.addEventListener) return;
      c.addEventListener('squeezestart', function () {
        trigger('grab', 'vr-squeeze', {});
        try { grabQuat[i] = this.getWorldQuaternion(new T.Quaternion()).clone(); } catch (e) {}
      });
      c.addEventListener('squeezeend', function () { grabQuat[i] = null; });
    });

    /* ③ VR 把玩：握着时转手柄 → 旋转；双手同时握 → 双手间距缩放。
       squeeze 时已把手柄世界四元数存进 grabQuat，这里逐帧比对增量。
       旋转要用「相对 player 的局部朝向」：player.rotation.y 变化（Snap 转向）
       不该被当成手柄转动，否则一按 Snap 手里的展品就会自己转。 */
    var twoHandBase = null, manAcc = 0;
    var qNow = new T.Quaternion(), qLocal = new T.Quaternion(), qPlayer = new T.Quaternion();
    var eNow = new T.Euler(), eBase = new T.Euler();
    var pA = new T.Vector3(), pB = new T.Vector3();
    function vrManipulate(dt) {
      var held = [], i;
      for (i = 0; i < controllers.length; i++) {
        if (grabQuat[i] && controllers[i]) held.push(i);
      }
      if (held.length >= 2) {
        /* 双手协同：两手间距的变化量 → 缩放倍率 */
        try {
          controllers[held[0]].getWorldPosition(pA);
          controllers[held[1]].getWorldPosition(pB);
          var dist = pA.distanceTo(pB);
          if (twoHandBase === null || twoHandBase <= 0) { twoHandBase = dist; return; }
          var ratio = dist / twoHandBase;
          if (Math.abs(ratio - 1) > 0.05) {
            twoHandBase = dist;
            trigger('manipulate', 'vr-two-hand', { scale: ratio });
          }
        } catch (e) {}
        return;
      }
      twoHandBase = null;
      if (held.length !== 1) return;
      var ci = held[0];
      try {
        controllers[ci].getWorldQuaternion(qNow);
        player.getWorldQuaternion(qPlayer);
        qLocal.copy(qPlayer.invert()).multiply(qNow);
        eBase.setFromQuaternion(grabQuat[ci], 'YXZ');
        eNow.setFromQuaternion(qLocal, 'YXZ');
        var dy = eNow.y - eBase.y;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        manAcc += dt;
        if (Math.abs(dy) > 0.02 && manAcc >= 0.08) {
          manAcc = 0;
          grabQuat[ci].copy(qLocal);   /* 以当前姿态为新基准，避免一次性跳变 */
          trigger('manipulate', 'vr-rotate', { yaw: dy });
        }
      } catch (e2) {}
    }

    /* ------------------------------------------------------------ 每帧更新 */
    function frame(dt) {
      /* 悬停探测：0.09 s 一次，0.35 s 触发讲解面板。
         VR 用手柄射线（指向即所选），没柄时才回退头部视线；PC 用鼠标射线。 */
      S.ix.hoverAcc += dt;
      /* 桌面端必须等鼠标真的动过才做悬停探测：ndc 在第一次 mousemove 之前
         一直是 (0,0)，也就是「屏幕正中」。不挡住的话，页面一加载就会自动
         「悬停」到展品上，0.35 s 后弹出右上讲解面板盖住大半个画面，
         还白写一条 ix_hover goal —— 等于把没做过的交互记成做过。 */
      if (S.ix.hoverAcc >= 0.09 && (inVR || S.ix.pointerReady)) {
        /* 停留计时必须用「这一段真实经过的时间」，不能写死 0.09：
           PC 软件渲染只有 ~13 FPS，一次探测实际隔了 0.15 s，
           写死 0.09 会让标称 0.35 s 的停留实际拖到 0.6 s 以上。 */
        var hoverStep = S.ix.hoverAcc;
        S.ix.hoverAcc = 0;
        try {
          var rayList = inVR ? vrRays() : [];
          if (!rayList.length) rayList.push(pointerRay());
          var id = null;
          for (var ri = 0; ri < rayList.length && id === null; ri++) {
            var r = rayList[ri];
            var hits = ctx.pickables.length ? r.intersectObjects(ctx.pickables, false) : [];
            for (var i = 0; i < hits.length; i++) {
              var eid = hits[i].object.userData.exhibitId;
              if (eid) { id = eid; break; }
            }
          }
          if (id !== S.ix.hoverId) {
            S.ix.hoverId = id; S.ix.hoverT = 0; S.ix.hoverFired = null;
          } else if (id) {
            S.ix.hoverT += hoverStep;
            if (S.ix.hoverT >= 0.35 && S.ix.hoverFired !== id) {
              S.ix.hoverFired = id;
              trigger('hover', 'dwell', { id: id });
            }
          }
          /* 悬停按钮放大 = 提示方式之一（只看当前可见的可点物体） */
          var live = liveOwn();
          for (var b = 0; b < live.length; b++) {
            var ud = live[b].userData.ix;
            if (ud && ud.kind === 'button') {
              var isHot = false;
              for (var rj = 0; rj < rayList.length && !isHot; rj++) {
                try { isHot = rayList[rj].intersectObject(live[b], false).length > 0; } catch (e2) {}
              }
              live[b].scale.setScalar(isHot ? 1.10 : 1);
            }
          }
        } catch (e) { /* 探测失败不影响主循环 */ }
      }

      /* 抓取态：器物跟到视线前 0.62 m */
      if (S.ix.grabbed) {
        try {
          camera.getWorldPosition(camPos);
          camera.getWorldDirection(camDir);
          camera.getWorldQuaternion(camQuat);
          S.ix.grabbed.position.copy(camPos).addScaledVector(camDir, 0.62);
          S.ix.grabbed.position.y -= 0.12;
          applyGrabTransform();
        } catch (e) {}
        if (inVR) vrManipulate(dt);   /* ③ VR 把玩：转手柄 / 双手间距 */
      }

      /* 花瓣粒子下落 */
      if (S.ix.fxPoints && S.ix.fxLife > 0) {
        S.ix.fxLife -= dt;
        var pa = S.ix.fxPoints.geometry.attributes.position;
        for (var q = 0; q < pa.count; q++) {
          var ny = pa.getY(q) - dt * 0.55;
          if (ny < -1.2) ny = 2.4;
          pa.setY(q, ny);
          pa.setX(q, pa.getX(q) + Math.sin(S.ix.fxLife * 2 + q) * dt * 0.06);
        }
        pa.needsUpdate = true;
        if (S.ix.fxLife <= 0) {
          scene.remove(S.ix.fxPoints);
          S.ix.fxPoints.geometry.dispose();
          S.ix.fxPoints = null;
        }
      }

      /* 落点环 / 抛物线 / 描边 / 信息面板的自动收起 */
      if (S.ix.landLife > 0) {
        S.ix.landLife -= dt;
        landRing.material.opacity = 0.4 + 0.5 * Math.abs(Math.sin(S.ix.landLife * 6));
        if (S.ix.landLife <= 0) { landRing.visible = false; arcLine.visible = false; }
      }
      if (S.ix.hiLife > 0) {
        S.ix.hiLife -= dt;
        if (hiBox) { try { hiBox.update(); } catch (e) {} }
        if (S.ix.hiLife <= 0 && !S.ix.grabbed && hiBox) {
          scene.remove(hiBox); hiBox.geometry.dispose(); hiBox = null;
        }
      }
      if (S.ix.infoLife > 0) {
        S.ix.infoLife -= dt;
        if (S.ix.infoLife <= 0) infoRoot.visible = false;
      }
      if (S.ix.menuGlow > 0) S.ix.menuGlow -= dt;

      /* 走入传送门（距离 < 0.55 m，带 3 s 冷却，避免来回抖动） */
      S.ix.portalCd = Math.max(0, (S.ix.portalCd || 0) - dt);
      if (!S.ix.portalCd) {
        for (var p = 0; p < portals.length; p++) {
          var g = portals[p].group;
          var dx = player.position.x - g.position.x, dz = player.position.z - g.position.z;
          if (dx * dx + dz * dz < 0.20) {
            trigger('portal', 'walk-in', { zone: portals[p].idx });
            S.ix.portalCd = 3.0;
            break;
          }
        }
      }
    }

    /* ------------------------------------------------------------ 对外 API */
    function usedList() {
      return DEFS.filter(function (d) { return S.ix.used[d.id]; }).map(function (d) { return d.id; });
    }
    return {
      defs: function () { return DEFS.slice(); },
      total: DEFS.length,
      trigger: trigger,
      pick: pick,
      key: key,
      pointerDown: pointerDown,
      pointerMove: pointerMove,
      pointerUp: pointerUp,
      wheel: wheel,
      frame: frame,
        setVR: function (v) {
        inVR = !!v;
        menuRoot.visible = inVR;
        /* 3D 讲解面板与 3D 菜单同为头显内 UI：桌面不显示，
           桌面版三层讲解走底部 DOM 说明栏。 */
        infoRoot.visible = inVR && (S.ix.infoLife > 0);
      },
      usedList: usedList,
      usedCount: function () { return usedList().length; },
      eventCounts: function () {
        var o = {}; DEFS.forEach(function (d) { o[d.id] = S.ix.counts[d.id] || 0; }); return o;
      },
      state: function () { return S.ix; },
      roots: function () { return { menu: menuRoot, info: infoRoot, own: own.length, portals: portals.length }; }
    };
  }

  window.Interactions = { DEFS: DEFS, defs: function () { return DEFS.slice(); }, create: create };
})();
