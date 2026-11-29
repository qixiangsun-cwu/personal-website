/* =============================================================================
 * 第 2 步：展厅空间与国潮视觉（11-05）
 * -----------------------------------------------------------------------------
 * 序厅 + 5 展区 + 留念墙，按 60° 分成 6 个扇区，中心为中庭、外圈为环形动线。
 * 观众从序厅 (0, +7) 出发，沿外圈顺时针：序厅 → 瓷韵 → 灯影 → 织绣 → 营造 →
 * 留念墙 → 回到序厅，环形闭合不走回头路。
 *
 * 四块「只有头显才成立」的体验锚点写进各区名牌副标题（硬门槛 6）：
 *   瓷韵：绕到瓶背后看釉面反光 / 灯影：抬头看灯影并拨转灯笼
 *   织绣：把团扇举到眼前看纹样 / 营造：1:1 仰视斗拱、双手拆装榫卯
 *
 * 注意：本模块在 opt=0 与 opt=1 两版中**完全相同**。唯一优化项仍是 main.js
 * 里 18 个展台底座（独立 Mesh ⇄ InstancedMesh），不要在这里引入第二处差异。
 * ============================================================================= */
(function () {
  'use strict';

  var ZONES = [
    { key: 'lobby',     name: '序厅',   sub: '沿外圈顺时针走完 5 区，回到此处', color: 0xa8332a, carpet: 0x5a2b22, light: 0xffd0a0, angle: 0 },
    { key: 'porcelain', name: '瓷韵区', sub: '绕到青花瓷瓶背后看釉面反光',       color: 0x7fa6b8, carpet: 0x2c4a55, light: 0xcfe6f0, angle: 60 },
    { key: 'lantern',   name: '灯影区', sub: '抬头看灯影，伸手拨转灯笼',         color: 0xd9703a, carpet: 0x5a3018, light: 0xffb15c, angle: 120 },
    { key: 'textile',   name: '织绣区', sub: '把团扇举到眼前看纹样细部',         color: 0xb96a72, carpet: 0x4d2b34, light: 0xffd0c8, angle: 180 },
    { key: 'arch',      name: '营造区', sub: '1:1 仰视斗拱，双手拆装榫卯',       color: 0x8a6a3c, carpet: 0x42331f, light: 0xe8c98a, angle: 240 },
    { key: 'memory',    name: '留念墙', sub: '拍照留念，完成主流程',             color: 0x4a6b5c, carpet: 0x243a31, light: 0xc8e0cf, angle: 300 }
  ];

  function hex(n) { return '#' + ('000000' + n.toString(16)).slice(-6); }

  /* Canvas 文字牌：MeshBasicMaterial 不吃灯光，沉浸模式下任何亮度都清楚 */
  function textPlane(THREE, lines, w, h, opt) {
    opt = opt || {};
    var c = document.createElement('canvas');
    c.width = 1024; c.height = 280;
    var x = c.getContext('2d');
    x.fillStyle = opt.bg || 'rgba(24,17,13,0.93)';
    x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = opt.border || '#d9b26f';
    x.lineWidth = 6;
    x.strokeRect(8, 8, c.width - 16, c.height - 16);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = opt.color || '#f3e8d6';
    x.font = opt.mainFont || 'bold 76px "Microsoft YaHei",sans-serif';
    x.fillText(lines[0], c.width / 2, 100, c.width - 60);
    x.font = opt.subFont || '34px "Microsoft YaHei",sans-serif';
    x.fillStyle = '#ddc9a8';
    x.fillText(lines[1] || '', c.width / 2, 205, c.width - 60);
    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    var front = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide })
    );
    /* 背面正读副本：区名牌法线朝中庭，从外圈动线看到的是背面——
       DoubleSide 背面文字会镜像（11-11 头显实测反馈）。背面加一块旋转
       180° 的 FrontSide 副本，两面都读得对；副本不参与拾取。 */
    var back = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.FrontSide })
    );
    back.rotation.y = Math.PI;
    back.position.z = -0.002;
    back.raycast = function () {};
    front.add(back);
    return front;
  }

  function build(o) {
    var THREE = o.THREE, scene = o.scene;
    if (!THREE || !scene) return null;

    var g = new THREE.Group();
    g.name = 'GallerySpace';
    scene.add(g);

    var R = 7.0;                 /* 各区中心半径 */
    var wood = new THREE.MeshStandardMaterial({ color: 0x3a231c, roughness: 0.86 });
    var gold = new THREE.MeshBasicMaterial({ color: 0xc79a52, side: THREE.DoubleSide, transparent: true, opacity: 0.78 });
    var paper = new THREE.MeshStandardMaterial({
      color: 0xd8c3a0, roughness: 1, transparent: true, opacity: 0.72,
      side: THREE.DoubleSide, depthWrite: false
    });

    /* 双环导向线：内圈标出中庭边界，外圈就是顺时针动线 */
    [3.25, 10.0].forEach(function (rr) {
      var ring = new THREE.Mesh(new THREE.RingGeometry(rr, rr + 0.07, 72), gold);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.016;
      g.add(ring);
    });

    /* 中心导览台：抬头/低头都能看到路线，避免迷路 */
    var dais = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.12, 0.4, 24), wood);
    dais.position.y = 0.2;
    dais.receiveShadow = true;
    g.add(dais);
    var daisTop = textPlane(THREE, ['顺时针导览', '序厅 → 瓷韵 → 灯影 → 织绣 → 营造 → 留念墙'], 2.1, 0.58,
                            { subFont: '26px "Microsoft YaHei",sans-serif' });
    daisTop.rotation.x = -Math.PI / 2;
    daisTop.position.y = 0.415;
    g.add(daisTop);

    var zones = [];
    var i, j, k, z, a, cx, cz, phi, sx, sz, rx, rz;

    for (i = 0; i < ZONES.length; i++) {
      z = ZONES[i];
      a = z.angle * Math.PI / 180;
      cx = R * Math.sin(a);
      cz = R * Math.cos(a);

      /* 分区地毯 + 金色描边：一眼分辨六个区 */
      var carpet = new THREE.Mesh(
        new THREE.CircleGeometry(2.5, 36),
        new THREE.MeshStandardMaterial({ color: z.carpet, roughness: 0.95 })
      );
      carpet.rotation.x = -Math.PI / 2;
      carpet.position.set(cx, 0.022, cz);
      carpet.receiveShadow = true;
      g.add(carpet);
      var edge = new THREE.Mesh(new THREE.RingGeometry(2.5, 2.58, 36), gold);
      edge.rotation.x = -Math.PI / 2;
      edge.position.set(cx, 0.028, cz);
      g.add(edge);

      /* 区名牌：放在扇区靠内侧，法线朝中心 */
      var plate = textPlane(THREE, [z.name, z.sub], 2.7, 0.76, { border: hex(z.color) });
      var pr = 4.55;
      var px = pr * Math.sin(a), pz = pr * Math.cos(a);
      plate.position.set(px, 2.0, pz);
      plate.rotation.y = Math.atan2(-px, -pz);
      g.add(plate);

      /* 扇区隔断屏风：位于两区之间 (+30°)，径向从 r≈3.5 到 r≈10.7，
         内侧与外侧都留通道，所以既能从中心进任意区，也能沿外圈顺时针走通 */
      phi = (z.angle + 30) * Math.PI / 180;
      sx = 7.1 * Math.sin(phi); sz = 7.1 * Math.cos(phi);
      var screen = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.5, 7.1), paper);
      screen.position.set(sx, 1.25, sz);
      screen.rotation.y = phi;
      g.add(screen);
      var beam = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 7.1), wood);
      beam.position.set(sx, 2.53, sz);
      beam.rotation.y = phi;
      g.add(beam);

      /* 每区一盏暖聚光 + 一盏自发光灯笼（灯笼不吃光源预算） */
      var pl = new THREE.PointLight(z.light, 0.62, 12);
      pl.position.set(cx, 3.0, cz);
      pl.userData.zoneKey = z.key;      /* 第 4 步「物理开关控灯」按区索引取灯 */
      g.add(pl);
      var lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.2, 12, 10),
        new THREE.MeshBasicMaterial({ color: z.light })
      );
      lamp.position.set(cx, 2.85, cz);
      g.add(lamp);

      /* 器物类三区加博古架，作为第 3 步展品的陈列背景 */
      if (z.key === 'porcelain' || z.key === 'textile' || z.key === 'arch') {
        rx = 9.15 * Math.sin(a); rz = 9.15 * Math.cos(a);
        var shelf = new THREE.Group();
        var back = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.2, 0.14), wood);
        back.position.y = 1.1;
        shelf.add(back);
        for (k = 0; k < 3; k++) {
          var sh = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.09, 0.5), wood);
          sh.position.set(0, 0.5 + k * 0.72, 0.24);
          shelf.add(sh);
        }
        shelf.position.set(rx, 0, rz);
        shelf.rotation.y = Math.atan2(-rx, -rz);
        g.add(shelf);
      }

      /* 留念墙：第 4 步拍照交互生成的照片会贴到这里 */
      if (z.key === 'memory') {
        var bx = 10.35 * Math.sin(a), bz = 10.35 * Math.cos(a);
        var board = textPlane(THREE, ['留念墙', '（拍照后照片显示在此）'], 2.8, 1.55,
                              { bg: 'rgba(30,26,22,0.96)' });
        board.position.set(bx, 2.0, bz);
        board.rotation.y = Math.atan2(-bx, -bz);
        board.userData.isMemoryBoard = true;   /* 第 4 步照片贴成它的子物体 */
        g.add(board);
      }

      zones.push({ key: z.key, name: z.name, sub: z.sub, angle: z.angle, x: cx, z: cz, color: z.color });
    }

    return { group: g, zones: zones };
  }

  window.Gallery = { ZONES: ZONES, build: build };
})();
