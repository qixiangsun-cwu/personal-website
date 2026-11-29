/* =============================================================================
 * assets/exhibits.js —— 10 件程序化展品「可复用模型资产」
 * -----------------------------------------------------------------------------
 * 官方口径：模型资产 = 导入的 GLB/GLTF，**或程序化建模形成的可复用资产**。
 * 本文件即后者：每件展品是一个 build(THREE, id) 工厂，可反复实例化、可换
 * 贴图、可单独摆到任意位置；不依赖任何外部模型、贴图或网络请求。
 *
 * 技术：three.min.js r128 UMD（全局 THREE）+ Canvas 2D 程序纹样贴图。
 * 零 CDN、零 fetch、零 ESM，断网可跑。
 *
 * 面数：单件约 100—600 三角面，10 件合计约 4 千，全场仍远低于 10 万硬门槛。
 *
 * 四块「只有头显才成立」的锚点由展品本体支撑：
 *   青花瓶绕到背后看釉面 / 抬头拨转灯笼 / 团扇举到眼前看纹样 / 1:1 仰视斗拱
 * ============================================================================= */
(function () {
  'use strict';

  /* ped = 展台索引（0—17，见 src/main.js 的 pedPos）；scale 用于统一视觉尺度 */
  var CATALOG = [
    { id: 'knot',      name: '中国结',     zone: '序厅',   ped: 1,  pattern: 'knot',       scale: 1.00 },
    { id: 'qinghua',   name: '青花缠枝瓶', zone: '瓷韵区', ped: 3,  pattern: 'qinghua',    scale: 1.00 },
    { id: 'jade',      name: '云纹玉璧',   zone: '瓷韵区', ped: 4,  pattern: 'jade',       scale: 1.00 },
    { id: 'cloisonne', name: '景泰蓝瓶',   zone: '瓷韵区', ped: 5,  pattern: 'cloisonne',  scale: 1.00 },
    { id: 'lantern',   name: '宫灯',       zone: '灯影区', ped: 6,  pattern: 'lantern',    scale: 1.00 },
    { id: 'puppet',    name: '皮影人',     zone: '灯影区', ped: 7,  pattern: 'puppet',     scale: 1.00 },
    { id: 'fansilk',   name: '绢面团扇',   zone: '织绣区', ped: 9,  pattern: 'silk',       scale: 1.00 },
    { id: 'umbrella',  name: '油纸伞',     zone: '织绣区', ped: 10, pattern: 'oilpaper',   scale: 1.00 },
    { id: 'papercut',  name: '窗花剪纸',   zone: '织绣区', ped: 11, pattern: 'papercut',   scale: 1.00 },
    { id: 'dougong',   name: '斗拱构件',   zone: '营造区', ped: 13, pattern: 'wood',       scale: 0.92 }
  ];

  /* ------------------------------------------------------------ Canvas 纹样 */
  function canvas(size) {
    var c = document.createElement('canvas');
    c.width = c.height = size || 512;
    return c;
  }
  function grad(x, x0, y0, r0, x1, y1, r1, stops) {
    var g = x.createRadialGradient(x0, y0, r0, x1, y1, r1);
    for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
    return g;
  }
  /* 卷草 / 缠枝：沿圆周重复画一段贝塞尔叶片，用于青花、掐丝、绢面 */
  function scrollWork(x, W, color, count, radius, width) {
    x.save();
    x.strokeStyle = color; x.lineWidth = width || 5; x.lineCap = 'round';
    for (var i = 0; i < count; i++) {
      x.save();
      x.translate(W / 2, W / 2);
      x.rotate(i * Math.PI * 2 / count);
      x.beginPath();
      x.moveTo(radius * 0.42, 0);
      x.bezierCurveTo(radius * 0.60, -radius * 0.30, radius * 0.88, -radius * 0.20, radius * 0.94, 0);
      x.bezierCurveTo(radius * 0.82, radius * 0.26, radius * 0.56, radius * 0.24, radius * 0.42, 0);
      x.stroke();
      x.beginPath(); x.arc(radius * 0.72, -radius * 0.10, radius * 0.055, 0, Math.PI * 2); x.fillStyle = color; x.fill();
      x.restore();
    }
    x.restore();
  }
  function border(x, W, color, inset) {
    x.strokeStyle = color; x.lineWidth = 6;
    x.strokeRect(inset, inset, W - inset * 2, W - inset * 2);
    x.lineWidth = 2;
    x.strokeRect(inset + 12, inset + 12, W - (inset + 12) * 2, W - (inset + 12) * 2);
  }

  var PATTERNS = {
    /* 青花：白釉底 + 钴蓝缠枝，瓶身环绕一周 */
    qinghua: function (x, W) {
      x.fillStyle = '#f2f0e6'; x.fillRect(0, 0, W, W);
      x.fillStyle = grad(x, W * 0.35, W * 0.30, 10, W / 2, W / 2, W * 0.75,
        [[0, 'rgba(255,255,255,.85)'], [1, 'rgba(190,205,210,.35)']]);
      x.fillRect(0, 0, W, W);
      x.fillStyle = '#2b5580';
      x.fillRect(0, 0, W, 34); x.fillRect(0, W - 34, W, 34);
      x.fillRect(0, 92, W, 8); x.fillRect(0, W - 112, W, 8);
      scrollWork(x, W, '#2f5d8d', 8, W * 0.36, 7);
      x.strokeStyle = '#2f5d8d'; x.lineWidth = 4;
      for (var i = 0; i < 8; i++) {
        x.beginPath();
        x.arc(W / 2, W / 2, W * 0.19, i * Math.PI / 4, i * Math.PI / 4 + 0.38);
        x.stroke();
      }
    },
    /* 玉璧：青玉渐变 + 云雷纹 */
    jade: function (x, W) {
      x.fillStyle = grad(x, W * 0.38, W * 0.32, 8, W / 2, W / 2, W * 0.72,
        [[0, '#cfe6d3'], [0.55, '#8fb9a2'], [1, '#5f8c7c']]);
      x.fillRect(0, 0, W, W);
      x.strokeStyle = 'rgba(255,255,255,.42)'; x.lineWidth = 3;
      for (var r = 40; r < W / 2; r += 26) {
        x.beginPath(); x.arc(W / 2, W / 2, r, 0, Math.PI * 2); x.stroke();
      }
      scrollWork(x, W, 'rgba(47,92,73,.55)', 6, W * 0.34, 6);
      x.fillStyle = 'rgba(255,255,255,.16)';
      x.beginPath(); x.ellipse(W * 0.34, W * 0.30, W * 0.16, W * 0.07, -0.6, 0, Math.PI * 2); x.fill();
    },
    /* 景泰蓝：蓝釉 + 金色掐丝格 */
    cloisonne: function (x, W) {
      x.fillStyle = '#173f6b'; x.fillRect(0, 0, W, W);
      x.fillStyle = grad(x, W / 2, W / 2, 10, W / 2, W / 2, W * 0.7,
        [[0, 'rgba(74,142,190,.75)'], [1, 'rgba(10,32,64,.20)']]);
      x.fillRect(0, 0, W, W);
      x.strokeStyle = '#d9b26f'; x.lineWidth = 4;
      for (var i = 0; i <= 8; i++) {
        var p = i * W / 8;
        x.beginPath(); x.moveTo(p, 0); x.lineTo(p, W); x.stroke();
        x.beginPath(); x.moveTo(0, p); x.lineTo(W, p); x.stroke();
      }
      scrollWork(x, W, '#e8c98a', 8, W * 0.33, 4);
      x.fillStyle = '#c0392b';
      for (var k = 0; k < 8; k++) {
        x.save(); x.translate(W / 2, W / 2); x.rotate(k * Math.PI / 4);
        x.beginPath(); x.arc(W * 0.30, 0, 13, 0, Math.PI * 2); x.fill(); x.restore();
      }
    },
    /* 宫灯纸：朱红橘渐变 + 竖向纸筋 + 团福字 */
    lantern: function (x, W) {
      x.fillStyle = grad(x, W / 2, W / 2, 10, W / 2, W / 2, W * 0.72,
        [[0, '#ffcf7a'], [0.5, '#e0632f'], [1, '#a8281f']]);
      x.fillRect(0, 0, W, W);
      x.strokeStyle = 'rgba(120,30,20,.28)'; x.lineWidth = 2;
      for (var i = 0; i < W; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, W); x.stroke(); }
      x.strokeStyle = '#f6d99a'; x.lineWidth = 8;
      x.strokeRect(18, 18, W - 36, W - 36);
      x.fillStyle = '#f6d99a'; x.font = 'bold 190px "Microsoft YaHei",sans-serif';
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('福', W / 2, W / 2);
    },
    /* 皮影：暖黄透光底 + 镂空人物剪影 */
    puppet: function (x, W) {
      x.fillStyle = '#f0c987'; x.fillRect(0, 0, W, W);
      x.fillStyle = grad(x, W / 2, W / 2, 10, W / 2, W / 2, W * 0.7,
        [[0, 'rgba(255,236,186,.95)'], [1, 'rgba(190,120,50,.55)']]);
      x.fillRect(0, 0, W, W);
      x.fillStyle = '#7b2b1c'; x.strokeStyle = '#7b2b1c'; x.lineWidth = 5;
      x.beginPath(); x.arc(W / 2, W * 0.24, W * 0.085, 0, Math.PI * 2); x.fill();
      x.beginPath(); x.moveTo(W * 0.44, W * 0.32); x.lineTo(W * 0.56, W * 0.32);
      x.lineTo(W * 0.68, W * 0.72); x.lineTo(W * 0.32, W * 0.72); x.closePath(); x.fill();
      x.lineWidth = 9;
      x.beginPath(); x.moveTo(W * 0.42, W * 0.40); x.lineTo(W * 0.20, W * 0.58); x.stroke();
      x.beginPath(); x.moveTo(W * 0.58, W * 0.40); x.lineTo(W * 0.84, W * 0.52); x.stroke();
      x.beginPath(); x.moveTo(W * 0.44, W * 0.72); x.lineTo(W * 0.38, W * 0.90); x.stroke();
      x.beginPath(); x.moveTo(W * 0.56, W * 0.72); x.lineTo(W * 0.64, W * 0.90); x.stroke();
      x.strokeStyle = 'rgba(123,43,28,.55)'; x.lineWidth = 3;
      for (var i = 0; i < 7; i++) {
        x.beginPath(); x.arc(W / 2, W * 0.53, W * (0.10 + i * 0.035), 0.2, Math.PI - 0.2); x.stroke();
      }
      border(x, W, 'rgba(123,43,28,.75)', 14);
    },
    /* 绢面团扇：米绢 + 折枝花 */
    silk: function (x, W) {
      x.fillStyle = '#f2e4ca'; x.fillRect(0, 0, W, W);
      x.fillStyle = grad(x, W / 2, W / 2, 10, W / 2, W / 2, W * 0.72,
        [[0, 'rgba(255,250,236,.9)'], [1, 'rgba(206,180,140,.45)']]);
      x.fillRect(0, 0, W, W);
      x.strokeStyle = 'rgba(150,120,80,.22)'; x.lineWidth = 1;
      for (var i = 0; i < W; i += 7) {
        x.beginPath(); x.moveTo(i, 0); x.lineTo(i, W); x.stroke();
        x.beginPath(); x.moveTo(0, i); x.lineTo(W, i); x.stroke();
      }
      x.strokeStyle = '#6d5236'; x.lineWidth = 7;
      x.beginPath(); x.moveTo(W * 0.18, W * 0.82);
      x.bezierCurveTo(W * 0.34, W * 0.60, W * 0.46, W * 0.52, W * 0.70, W * 0.30); x.stroke();
      x.fillStyle = '#b3565f';
      for (var k = 0; k < 5; k++) {
        var px = W * (0.30 + k * 0.10), py = W * (0.70 - k * 0.10);
        x.save(); x.translate(px, py);
        for (var q = 0; q < 6; q++) {
          x.rotate(Math.PI / 3);
          x.beginPath(); x.ellipse(0, -22, 11, 26, 0, 0, Math.PI * 2); x.fill();
        }
        x.fillStyle = '#e8c98a'; x.beginPath(); x.arc(0, 0, 10, 0, Math.PI * 2); x.fill();
        x.fillStyle = '#b3565f'; x.restore();
      }
      border(x, W, 'rgba(109,82,54,.6)', 12);
    },
    /* 油纸伞：放射伞骨 + 墨梅 */
    oilpaper: function (x, W) {
      x.fillStyle = '#e7c98d'; x.fillRect(0, 0, W, W);
      x.fillStyle = grad(x, W / 2, W / 2, 10, W / 2, W / 2, W * 0.72,
        [[0, '#f7e3b6'], [1, '#c39758']]);
      x.fillRect(0, 0, W, W);
      x.strokeStyle = 'rgba(110,72,36,.65)'; x.lineWidth = 4;
      for (var i = 0; i < 16; i++) {
        x.beginPath(); x.moveTo(W / 2, W / 2);
        x.lineTo(W / 2 + Math.cos(i * Math.PI / 8) * W, W / 2 + Math.sin(i * Math.PI / 8) * W);
        x.stroke();
      }
      x.strokeStyle = 'rgba(60,44,30,.75)'; x.lineWidth = 6;
      x.beginPath(); x.moveTo(W * 0.10, W * 0.72);
      x.bezierCurveTo(W * 0.35, W * 0.55, W * 0.55, W * 0.48, W * 0.90, W * 0.24); x.stroke();
      x.fillStyle = '#8a3b36';
      for (var k = 0; k < 9; k++) {
        var t = k / 8;
        var px = W * (0.14 + t * 0.74), py = W * (0.71 - t * 0.46);
        x.beginPath(); x.arc(px, py, 7 + (k % 3) * 2, 0, Math.PI * 2); x.fill();
      }
      x.strokeStyle = '#d9b26f'; x.lineWidth = 8;
      x.beginPath(); x.arc(W / 2, W / 2, W * 0.47, 0, Math.PI * 2); x.stroke();
    },
    /* 剪纸：红纸 + 对称窗花（用底色挖空模拟镂空） */
    papercut: function (x, W) {
      x.fillStyle = '#b62f26'; x.fillRect(0, 0, W, W);
      x.fillStyle = grad(x, W / 2, W / 2, 10, W / 2, W / 2, W * 0.72,
        [[0, '#d94b34'], [1, '#8e201b']]);
      x.fillRect(0, 0, W, W);
      x.globalCompositeOperation = 'destination-out';
      for (var k = 0; k < 12; k++) {
        x.save(); x.translate(W / 2, W / 2); x.rotate(k * Math.PI / 6);
        x.beginPath(); x.ellipse(0, -W * 0.28, W * 0.045, W * 0.13, 0, 0, Math.PI * 2); x.fill();
        x.beginPath(); x.arc(0, -W * 0.40, W * 0.028, 0, Math.PI * 2); x.fill();
        x.restore();
      }
      x.beginPath(); x.arc(W / 2, W / 2, W * 0.10, 0, Math.PI * 2); x.fill();
      x.globalCompositeOperation = 'source-over';
      x.strokeStyle = '#f0c98a'; x.lineWidth = 8;
      x.strokeRect(16, 16, W - 32, W - 32);
      x.beginPath(); x.arc(W / 2, W / 2, W * 0.155, 0, Math.PI * 2); x.stroke();
    },
    /* 中国结：红绳编织 */
    knot: function (x, W) {
      x.fillStyle = '#8f1f1a'; x.fillRect(0, 0, W, W);
      x.strokeStyle = '#d8483a'; x.lineWidth = 16; x.lineCap = 'round';
      for (var i = -3; i <= 3; i++) {
        x.beginPath();
        x.moveTo(0, W / 2 + i * 58); x.bezierCurveTo(W * 0.35, W * 0.2 + i * 58, W * 0.65, W * 0.8 + i * 58, W, W / 2 + i * 58);
        x.stroke();
      }
      x.strokeStyle = 'rgba(255,205,160,.5)'; x.lineWidth = 3;
      for (var j = -3; j <= 3; j++) {
        x.beginPath();
        x.moveTo(0, W / 2 + j * 58 - 4); x.bezierCurveTo(W * 0.35, W * 0.2 + j * 58 - 4, W * 0.65, W * 0.8 + j * 58 - 4, W, W / 2 + j * 58 - 4);
        x.stroke();
      }
    },
    /* 木作：木纹年轮 */
    wood: function (x, W) {
      x.fillStyle = '#7a5533'; x.fillRect(0, 0, W, W);
      x.fillStyle = grad(x, W * 0.3, W * 0.4, 10, W / 2, W / 2, W * 0.8,
        [[0, 'rgba(186,140,86,.85)'], [1, 'rgba(74,44,24,.55)']]);
      x.fillRect(0, 0, W, W);
      x.strokeStyle = 'rgba(58,34,18,.35)'; x.lineWidth = 3;
      for (var i = 0; i < 26; i++) {
        var y = i * W / 26;
        x.beginPath(); x.moveTo(0, y);
        for (var px = 0; px <= W; px += 16) {
          x.lineTo(px, y + Math.sin(px * 0.035 + i * 1.7) * 7 + Math.sin(px * 0.011) * 5);
        }
        x.stroke();
      }
      x.fillStyle = 'rgba(45,26,14,.22)';
      for (var k = 0; k < 5; k++) {
        x.beginPath(); x.ellipse(W * (0.2 + k * 0.15), W * (0.3 + (k % 3) * 0.2), 16, 9, 0.4, 0, Math.PI * 2); x.fill();
      }
    }
  };

  function texture(THREE, kind, repeatX, repeatY) {
    var W = 512;
    var c = canvas(W);
    var x = c.getContext('2d');
    (PATTERNS[kind] || PATTERNS.wood)(x, W);
    var t = new THREE.CanvasTexture(c);
    t.needsUpdate = true;
    if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    if (THREE.RepeatWrapping) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeatX || 1, repeatY || 1);
    }
    return t;
  }

  /* ------------------------------------------------------------ 小工具 */
  function mat(THREE, kind, opts) {
    opts = opts || {};
    return new THREE.MeshStandardMaterial({
      map: texture(THREE, kind, opts.rx, opts.ry),
      color: opts.color === undefined ? 0xffffff : opts.color,
      roughness: opts.roughness === undefined ? 0.7 : opts.roughness,
      metalness: opts.metalness === undefined ? 0.05 : opts.metalness,
      transparent: !!opts.transparent,
      opacity: opts.opacity === undefined ? 1 : opts.opacity,
      side: opts.side || THREE.FrontSide,
      emissive: opts.emissive === undefined ? 0x000000 : opts.emissive,
      emissiveIntensity: opts.emissiveIntensity === undefined ? 1 : opts.emissiveIntensity
    });
  }
  function solid(THREE, color, rough, metal) {
    return new THREE.MeshStandardMaterial({
      color: color, roughness: rough === undefined ? 0.6 : rough,
      metalness: metal === undefined ? 0.1 : metal
    });
  }
  function mesh(THREE, geo, material, x, y, z) {
    var m = new THREE.Mesh(geo, material);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  /* 展品说明牌：世界空间，VR 内可读；MeshBasicMaterial 不吃灯光 */
  function label(THREE, title, sub) {
    var c = canvas(512);
    c.width = 512; c.height = 160;
    var x = c.getContext('2d');
    x.fillStyle = 'rgba(22,16,12,.92)'; x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = '#d9b26f'; x.lineWidth = 5; x.strokeRect(6, 6, c.width - 12, c.height - 12);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#f3e8d6'; x.font = 'bold 58px "Microsoft YaHei",sans-serif';
    x.fillText(title, c.width / 2, 58, c.width - 40);
    x.fillStyle = '#d9b26f'; x.font = '30px "Microsoft YaHei",sans-serif';
    x.fillText(sub || '', c.width / 2, 118, c.width - 40);
    var t = new THREE.CanvasTexture(c);
    t.needsUpdate = true;
    if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    var p = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.29),
      new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide }));
    p.position.set(0, 1.06, 0.42);      /* 展品上方偏前，从中心方向可读 */
    p.userData.isLabel = true;
    return p;
  }

  /* ------------------------------------------------------------ 10 件构建器 */
  var BUILD = {
    /* 青花瓶：旋成轮廓 + 环绕纹样；粗糙度低，绕到背后能看到釉面高光 */
    qinghua: function (THREE, info) {
      var g = new THREE.Group();
      var pts = [];
      [[0.10, 0], [0.16, 0.05], [0.22, 0.14], [0.30, 0.28], [0.34, 0.44],
       [0.32, 0.62], [0.24, 0.78], [0.14, 0.88], [0.13, 0.96], [0.17, 1.00]].forEach(function (p) {
        pts.push(new THREE.Vector2(p[0], p[1]));
      });
      var body = mesh(THREE, new THREE.LatheGeometry(pts, 28),
        mat(THREE, 'qinghua', { roughness: 0.22, metalness: 0.12 }), 0, 0, 0);
      g.add(body);
      g.add(mesh(THREE, new THREE.TorusGeometry(0.165, 0.018, 8, 28),
        solid(THREE, 0x2f5d8d, 0.3, 0.2), 0, 1.0, 0));
      g.userData.spin = body;              /* 第 4 步交互可旋转 */
      return g;
    },
    /* 玉璧：环形 + 半透玉质；举到光下能看通透感 */
    jade: function (THREE) {
      var g = new THREE.Group();
      var disc = mesh(THREE, new THREE.TorusGeometry(0.34, 0.075, 12, 40),
        mat(THREE, 'jade', { roughness: 0.3, metalness: 0.05, transparent: true, opacity: 0.94 }), 0, 0.62, 0);
      disc.rotation.x = Math.PI / 2;
      g.add(disc);
      var stand = mesh(THREE, new THREE.CylinderGeometry(0.04, 0.06, 0.62, 10),
        solid(THREE, 0x4a3323, 0.7, 0.1), 0, 0.31, 0);
      g.add(stand);
      g.add(mesh(THREE, new THREE.CylinderGeometry(0.22, 0.24, 0.05, 16),
        solid(THREE, 0x4a3323, 0.7, 0.1), 0, 0.025, 0));
      return g;
    },
    /* 景泰蓝：铜胎 + 掐丝格 + 金口金足 */
    cloisonne: function (THREE) {
      var g = new THREE.Group();
      var pts = [];
      [[0.12, 0], [0.19, 0.06], [0.28, 0.20], [0.31, 0.40], [0.28, 0.62],
       [0.18, 0.80], [0.13, 0.90], [0.16, 0.96]].forEach(function (p) {
        pts.push(new THREE.Vector2(p[0], p[1]));
      });
      g.add(mesh(THREE, new THREE.LatheGeometry(pts, 26),
        mat(THREE, 'cloisonne', { roughness: 0.32, metalness: 0.42 }), 0, 0, 0));
      var gold = solid(THREE, 0xd9b26f, 0.3, 0.75);
      g.add(mesh(THREE, new THREE.TorusGeometry(0.16, 0.022, 8, 26), gold, 0, 0.96, 0));
      g.add(mesh(THREE, new THREE.CylinderGeometry(0.20, 0.22, 0.06, 20), gold, 0, 0.03, 0));
      return g;
    },
    /* 宫灯：压扁球体 + 上下箍 + 竖向骨架 + 流苏；挂在 1.5 m 处需抬头看 */
    lantern: function (THREE) {
      var g = new THREE.Group();
      var paper = mat(THREE, 'lantern', {
        roughness: 0.85, metalness: 0,
        emissive: 0x7a2a12, emissiveIntensity: 0.35, side: THREE.DoubleSide
      });
      var ball = mesh(THREE, new THREE.SphereGeometry(0.38, 20, 14), paper, 0, 1.30, 0);
      ball.scale.set(1, 0.78, 1);
      g.add(ball);
      var gold = solid(THREE, 0xc9a15c, 0.4, 0.6);
      g.add(mesh(THREE, new THREE.CylinderGeometry(0.16, 0.16, 0.06, 16), gold, 0, 1.62, 0));
      g.add(mesh(THREE, new THREE.CylinderGeometry(0.16, 0.16, 0.06, 16), gold, 0, 0.98, 0));
      for (var i = 0; i < 8; i++) {
        var a = i * Math.PI / 4;
        var rib = mesh(THREE, new THREE.CylinderGeometry(0.008, 0.008, 0.60, 5), gold,
          Math.cos(a) * 0.36, 1.30, Math.sin(a) * 0.36);
        g.add(rib);
      }
      var red = solid(THREE, 0xa8281f, 0.9, 0);
      for (var k = 0; k < 10; k++) {
        var t = k * Math.PI * 2 / 10;
        g.add(mesh(THREE, new THREE.CylinderGeometry(0.008, 0.004, 0.32, 5), red,
          Math.cos(t) * 0.11, 0.80, Math.sin(t) * 0.11));
      }
      g.add(mesh(THREE, new THREE.SphereGeometry(0.055, 10, 8), gold, 0, 0.62, 0));
      g.userData.spin = true;             /* 抬头拨转：整灯可绕 Y 轴旋转 */
      return g;
    },
    /* 皮影：透光平面 + 关节杆，双面可见 */
    puppet: function (THREE) {
      var g = new THREE.Group();
      g.add(mesh(THREE, new THREE.CylinderGeometry(0.025, 0.03, 1.15, 8),
        solid(THREE, 0x4a3323, 0.8, 0), 0, 0.58, 0));
      var p = mesh(THREE, new THREE.PlaneGeometry(0.68, 0.86),
        mat(THREE, 'puppet', { roughness: 0.9, transparent: true, opacity: 0.95, side: THREE.DoubleSide }),
        0, 0.95, 0.01);
      g.add(p);
      var stick = solid(THREE, 0x6b4a2c, 0.8, 0);
      var s1 = mesh(THREE, new THREE.CylinderGeometry(0.008, 0.008, 0.42, 6), stick, -0.30, 0.88, 0.02);
      s1.rotation.z = 0.75; g.add(s1);
      var s2 = mesh(THREE, new THREE.CylinderGeometry(0.008, 0.008, 0.42, 6), stick, 0.30, 0.88, 0.02);
      s2.rotation.z = -0.75; g.add(s2);
      return g;
    },
    /* 团扇：圆绢面 + 边框 + 柄；举到眼前能看绢纹与折枝花 */
    fansilk: function (THREE) {
      var g = new THREE.Group();
      var f = mesh(THREE, new THREE.CircleGeometry(0.36, 32),
        mat(THREE, 'silk', { roughness: 0.9, side: THREE.DoubleSide }), 0, 1.08, 0);
      g.add(f);
      g.add(mesh(THREE, new THREE.TorusGeometry(0.36, 0.018, 8, 32),
        solid(THREE, 0x6d5236, 0.55, 0.15), 0, 1.08, 0));
      g.add(mesh(THREE, new THREE.CylinderGeometry(0.018, 0.022, 0.72, 8),
        solid(THREE, 0x4a3323, 0.6, 0.1), 0, 0.40, 0));
      g.add(mesh(THREE, new THREE.SphereGeometry(0.032, 8, 6),
        solid(THREE, 0xc9a15c, 0.4, 0.6), 0, 0.05, 0));
      return g;
    },
    /* 油纸伞：半开伞面 + 伞骨 + 伞柄 */
    umbrella: function (THREE) {
      var g = new THREE.Group();
      g.add(mesh(THREE, new THREE.CylinderGeometry(0.018, 0.022, 1.15, 8),
        solid(THREE, 0x5a3c22, 0.7, 0.05), 0, 0.58, 0));
      var cover = mesh(THREE, new THREE.ConeGeometry(0.52, 0.34, 20, 1, true),
        mat(THREE, 'oilpaper', { roughness: 0.9, side: THREE.DoubleSide }), 0, 1.10, 0);
      g.add(cover);
      var rib = solid(THREE, 0x6b4a2c, 0.8, 0);
      for (var i = 0; i < 10; i++) {
        var a = i * Math.PI * 2 / 10;
        var r = mesh(THREE, new THREE.CylinderGeometry(0.007, 0.007, 0.53, 5), rib,
          Math.cos(a) * 0.26, 1.01, Math.sin(a) * 0.26);
        r.rotation.z = Math.cos(a) * 1.05;
        r.rotation.x = -Math.sin(a) * 1.05;
        g.add(r);
      }
      g.add(mesh(THREE, new THREE.SphereGeometry(0.035, 8, 6),
        solid(THREE, 0xc9a15c, 0.4, 0.6), 0, 1.30, 0));
      return g;
    },
    /* 剪纸：镂空平面 + 背板，转动时能看到透光 */
    papercut: function (THREE) {
      var g = new THREE.Group();
      g.add(mesh(THREE, new THREE.CylinderGeometry(0.025, 0.03, 0.95, 8),
        solid(THREE, 0x4a3323, 0.8, 0), 0, 0.48, 0));
      var frame = mesh(THREE, new THREE.PlaneGeometry(0.72, 0.72),
        mat(THREE, 'papercut', { roughness: 0.95, transparent: true, side: THREE.DoubleSide }),
        0, 1.10, 0);
      g.add(frame);
      g.add(mesh(THREE, new THREE.PlaneGeometry(0.78, 0.78),
        solid(THREE, 0x2a1a12, 0.95, 0), 0, 1.10, -0.02));
      return g;
    },
    /* 中国结：交叠环 + 上下流苏 */
    knot: function (THREE) {
      var g = new THREE.Group();
      var rope = mat(THREE, 'knot', { roughness: 0.85, metalness: 0.02 });
      for (var i = 0; i < 4; i++) {
        var t = mesh(THREE, new THREE.TorusGeometry(0.24, 0.045, 8, 24), rope, 0, 0.90, 0);
        t.rotation.set(i % 2 ? Math.PI / 2 : 0, i * Math.PI / 4, 0);
        g.add(t);
      }
      g.add(mesh(THREE, new THREE.SphereGeometry(0.10, 12, 10), rope, 0, 0.90, 0));
      var red = solid(THREE, 0xa8281f, 0.9, 0);
      for (var k = 0; k < 8; k++) {
        var a = k * Math.PI * 2 / 8;
        g.add(mesh(THREE, new THREE.CylinderGeometry(0.009, 0.005, 0.38, 5), red,
          Math.cos(a) * 0.07, 0.48, Math.sin(a) * 0.07));
      }
      g.add(mesh(THREE, new THREE.TorusGeometry(0.07, 0.018, 8, 16),
        solid(THREE, 0xd9b26f, 0.4, 0.5), 0, 1.20, 0));
      return g;
    },
    /* 斗拱：层层出挑的方木 + 榫卯凸块，1:1 仰视最有体量感 */
    dougong: function (THREE) {
      var g = new THREE.Group();
      var w = mat(THREE, 'wood', { roughness: 0.78, metalness: 0.02 });
      function block(bw, bh, bd, x, y, z) {
        var m = mesh(THREE, new THREE.BoxGeometry(bw, bh, bd), w, x, y, z);
        g.add(m); return m;
      }
      block(0.30, 0.16, 0.30, 0, 0.08, 0);                  /* 柱头 */
      block(0.62, 0.10, 0.30, 0, 0.21, 0);                  /* 第一跳 */
      block(0.86, 0.10, 0.26, 0, 0.34, 0);
      block(0.30, 0.10, 0.72, 0, 0.34, 0);                  /* 十字交叉 */
      block(1.04, 0.09, 0.24, 0, 0.47, 0);                  /* 第二跳 */
      block(0.24, 0.09, 0.90, 0, 0.47, 0);
      for (var i = -1; i <= 1; i += 2) {
        block(0.20, 0.16, 0.20, i * 0.40, 0.60, 0);          /* 榫头 */
        block(0.20, 0.16, 0.20, 0, 0.60, i * 0.34);
      }
      block(1.16, 0.08, 1.00, 0, 0.71, 0);                  /* 顶板 */
      g.userData.spin = true;
      return g;
    }
  };

  /* ------------------------------------------------------------ 对外 API */
  function build(THREE, id, opts) {
    var info = null;
    for (var i = 0; i < CATALOG.length; i++) if (CATALOG[i].id === id) info = CATALOG[i];
    if (!info || !BUILD[id] || !THREE) return null;
    var g = BUILD[id](THREE, info);
    if (!g) return null;
    g.name = 'Exhibit_' + id;
    g.scale.setScalar((opts && opts.scale) || info.scale || 1);
    g.userData.exhibit = { id: id, name: info.name, zone: info.zone, ped: info.ped, pattern: info.pattern };
    /* 说明牌不随 spin 旋转，单独挂到外层 */
    if (!opts || opts.label !== false) {
      var lp = label(THREE, info.name, info.zone + ' · 程序化资产');
      g.add(lp);
    }
    return g;
  }

  function countTriangles(group) {
    var n = 0;
    group.traverse(function (o) {
      if (!o.isMesh || !o.geometry) return;
      var g = o.geometry;
      var c = g.index ? g.index.count : (g.attributes && g.attributes.position ? g.attributes.position.count : 0);
      n += Math.round(c / 3) * (o.isInstancedMesh ? o.count : 1);
    });
    return n;
  }

  window.Exhibits = {
    CATALOG: CATALOG,
    list: function () { return CATALOG.slice(); },
    build: build,
    texture: texture,
    patterns: Object.keys(PATTERNS),
    countTriangles: countTriangles
  };
})();
