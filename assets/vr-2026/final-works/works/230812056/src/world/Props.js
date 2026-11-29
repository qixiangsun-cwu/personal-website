import * as THREE from 'three';
import { shoreHeight, clamp, damp, easeInOutCubic } from '../core/utils.js';
import { HOUSE, WORLD } from '../config.js';

/**
 * 模型资产在场景里的落位、交互与 3D 反馈。
 *
 * 设计原则：模型不是摆成一排展示，而是「该在哪就在哪」——
 * 船在水上、鱼篓和凳子在码头、白菜在菜园、茶具和留声机在屋里、
 * 石灯沿岸线一盏一盏排开。每件都能走近用（E / 对应快捷键）。
 */
export class Props {
  constructor(app, library) {
    this.app = app;
    this.lib = library;
    this.group = new THREE.Group();
    this.group.name = '模型资产';
    app.scene.add(this.group);

    this.items = [];        // { id, obj, base, phase, scale }
    this.anims = [];        // 一次性动画
    this.points = [];       // 交给 Interact 的交互点
    this.lanterns = [];     // 岸边一排电石灯
    this.galleryAnchors = []; // 每种资产第一次落位（资产清单用）

    this.inBoat = false;
    this.lanternOn = false;
    this.weather = 'clear';
    this._night = 0;
    this._t = 0;
    this._rain = null;
    this._boatHudOn = false;

    this._boatPos = new THREE.Vector3(3.4, 0.02, -3.2);
    this._boat = {
      mode: 'dock',                 // dock | launch | free | return
      pos: new THREE.Vector3(1.4, 0.02, -3.4),
      from: new THREE.Vector3(),
      to: new THREE.Vector3(),
      vel: new THREE.Vector2(),
      heading: 0,
      lastHeading: 0,
      t: 0,
      wakeT: 0
    };
  }

  /** 等模型加载完再摆（main 里 await） */
  build() {
    if (!this.lib.ready || this.items.length) return;
    const H = HOUSE;
    const Y = (x, z) => shoreHeight(x, z);

    const put = (id, x, y, z, scale = 1, opts = {}) => {
      const g = this.lib.spawn(id, { position: [x, y, z], scale });
      if (opts.rot) g.rotation.set(...opts.rot);
      g.visible = opts.visible !== false;
      g.userData.float = !!opts.float;
      g.userData.phase = Math.random() * 6.28;
      this.group.add(g);
      const item = { id, obj: g, base: g.position.clone(), phase: g.userData.phase, scale };
      this.items.push(item);
      if (!this.galleryAnchors.some((a) => a.id === id)) {
        this.galleryAnchors.push({ id, obj: g, baseY: y, phase: item.phase, spin: !!opts.spin });
      }
      return item;
    };

    // ---------- 湖上：船与鸭子 ----------
    this.dockBoat = put('boat', this._boatPos.x, this._boatPos.y, this._boatPos.z, 0.92,
      { float: true, rot: [0, 0.24, 0] });
    this.playerBoat = put('boat', 1.4, 0.05, -3.4, 0.86, { visible: false, float: true });
    this.koinb = put('duck', -5.4, 0.02, -7.2, 0.85, { float: true, rot: [0, 0.8, 0] });
    put('duck', 7.1, 0.02, -10.4, 0.7, { float: true, rot: [0, -1.9, 0] });
    put('duck', -10.2, 0.02, -3.8, 0.62, { float: true, rot: [0, 2.4, 0] });

    // ---------- 码头：渔具与凳子 ----------
    this.creel = put('creel', 1.42, WORLD.dock.height + 0.01, 4.25, 0.85);
    this.stool = put('stool', -1.02, WORLD.dock.height + 0.01, 3.55, 0.9);
    put('stool', 4.3, Y(4.3, 12.4) + 0.01, 12.4, 0.82, { rot: [0, -0.5, 0] });

    // ---------- 岸边：木牌、观星镜、孔明灯架 ----------
    this.signpost = put('signpost', 2.85, Y(2.85, 8.9), 8.9, 1.0, { rot: [0, -0.22, 0] });
    this.telescope = put('telescope', 5.7, Y(5.7, 10.8), 10.8, 1.05, { rot: [0, -0.4, 0] });
    this.chime = put('windchime', H.door.x, 2.28, H.z + H.d / 2 + 1.2, 0.8);
    this.wishStand = put('skylantern', -4.6, Y(-4.6, 9.6), 9.6, 0.75);

    // ---------- 岸边一排电石灯（沿岸线，避开码头通道） ----------
    const LANTERN_X = [-12.6, -9.4, -6.2, -3.4, 3.4, 6.2, 9.4, 12.6];
    LANTERN_X.forEach((x, i) => {
      const z = 9.45 + Math.sin(i * 1.7) * 0.16;
      const y = Y(x, z) + 0.02;
      const it = put('lantern', x, y, z, 0.94 + (i % 3) * 0.045,
        { rot: [0, (i - 3.5) * 0.1, 0] });
      const flame = this.lib.findChild(it.obj, '灯火');
      let mat = null;
      if (flame?.isMesh) {
        mat = flame.material.clone();
        flame.material = mat;
        mat.emissive = new THREE.Color(0xffb050);
        mat.emissiveIntensity = 0;
      }
      const light = new THREE.PointLight(0xffb86a, 0, 7.5, 2);
      light.position.set(x, y + 1.15, z);
      this.group.add(light);
      this.lanterns.push({ item: it, mat, light, x, y, z, phase: i * 0.9 });
    });
    this.lantern = this.lanterns[0]?.item || null;     // 兼容旧引用
    this.flameMat = this.lanterns[0]?.mat || null;
    this.lanternLight = this.lanterns[0]?.light || null;
    this._applyLanterns();

    // ---------- 岸上的野花 / 菜园白菜 ----------
    const flowerSpots = [
      [2.1, 10.1, 1], [-3.7, 11.3, 1.05], [8.6, 13.0, 0.9],
      [-6.4, 12.4, 0.95], [10.8, 10.6, 1], [0.9, 14.2, 0.85]
    ];
    this.flowers = flowerSpots.map(([x, z, s]) => put('flower', x, Y(x, z), z, s));

    const garden = this.app.scenery?.gardenBox || { x0: -13.8, x1: -10.6, z0: 22.6, z1: 25.4 };
    const gx = (garden.x0 + garden.x1) / 2, gz = (garden.z0 + garden.z1) / 2;
    const cabbageSpots = [
      [gx - 0.9, gz - 0.6, 0.9], [gx + 0.7, gz + 0.4, 0.8],
      [gx - 0.2, gz + 1.0, 0.85], [gx + 1.2, gz - 0.9, 0.78],
      [gx - 1.3, gz + 0.35, 0.82]
    ];
    this.cabbages = cabbageSpots.map(([x, z, s]) => put('cabbage', x, Y(x, z) + 0.02, z, s));

    // ---------- 屋里各归其位 ----------
    // 茶具放在厨房案板台上，不和客厅的「桌边吃点东西」交互点抢位置
    this.teaset = put('teaset', H.splitX - 1.9, H.floor + 0.95, H.splitZ + 0.34, 0.8);
    this.gramophone = put('gramophone', H.x - 0.15, H.floor + 0.48, H.z + 1.4, 0.8); // 旧木箱上
    this.koi = put('koi', H.x + 3.3, H.floor + 1.9, H.z - H.d / 2 + H.wall + 0.2, 0.55); // 书柜顶

    // ---------- 资产目录牌（只放一件示意模型，不再把 14 件全堆一起） ----------
    this._buildAssetSign(Y, put);

    // ---------- 雨 ----------
    this._buildRain();

    // ---------- 交互点 ----------
    const P = (id, x, z, radius, label, hint) => ({ id: `act:${id}`, pos: { x, z }, radius, label, hint });
    this.points = [
      P('skip', -1.02, 3.55, 2.3, '小木凳', '打水漂 · G'),
      P('chum', 1.42, 4.25, 2.3, '竹鱼篓', '撒一把饵 · R'),
      P('boat', 1.4, -1.4, 3.6, '小木船', '上船去湖心 · B'),
      P('lantern', -3.4, 9.45, 2.8, '岸边电石灯', '点亮一整排 · L'),
      P('lantern', 3.4, 9.45, 2.8, '岸边电石灯', '点亮一整排 · L'),
      P('photo', 2.85, 8.9, 2.6, '码头木牌', '拍张明信片 · P'),
      P('stargaze', 5.7, 10.8, 2.6, '观星镜', '认星座 · O（夜里）'),
      P('gather', 2.1, 10.1, 2.5, '岸边野花', '摘一朵 · Q'),
      P('gather', gx, gz, 3.1, '菜园白菜', '摘一棵 · Q'),
      P('wish', -4.6, 9.6, 2.6, '孔明灯', '写一愿望 · K（夜里）'),
      P('asset', 7.6, 19.8, 3.4, '模型目录牌', '看看资产 · J'),
      P('tea', H.splitX - 1.9, H.splitZ + 1.15, 1.8, '青瓷茶具', '泡茶 · Y'),
      P('radio', H.x - 0.15, H.z + 1.4, 1.9, '旧留声机', '换唱片 · U'),
      P('chime', H.door.x, H.z + H.d / 2 + 1.2, 2.4, '廊下风铃', '敲一下 · I')
    ];
  }

  /** 一块小木台 + 一件会慢慢转的示意模型，作为「模型资产」入口 */
  _buildAssetSign(Y, put) {
    const x = 7.6, z = 19.8, y = Y(x, z);
    const stand = put('signpost', x, y, z, 0.92, { rot: [0, -0.5, 0] });
    void stand;

    const baseMat = new THREE.MeshStandardMaterial({ color: 0x8a6b48, roughness: 0.9 });
    const topMat = new THREE.MeshStandardMaterial({ color: 0xd8c4a0, roughness: 0.85 });
    const bx = x + 1.15, bz = z + 0.35, by = Y(bx, bz);
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.62, 10), baseMat);
    pedestal.position.set(bx, by + 0.31, bz);
    pedestal.castShadow = true;
    this.group.add(pedestal);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.05, 10), topMat);
    top.position.set(bx, by + 0.645, bz);
    this.group.add(top);
    const sample = put('koi', bx, by + 0.68, bz, 0.36, { rot: [0, 0.4, 0] });
    sample.obj.userData.float = false;
    // 清单里 koi 这条指向会转的展示件，书柜上那只摆件保持静止
    const koiAnchor = this.galleryAnchors.find((a) => a.id === 'koi');
    if (koiAnchor) { koiAnchor.obj = sample.obj; koiAnchor.spin = true; }

    const c = document.createElement('canvas');
    c.width = 384; c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = '#f2e6ca'; g.fillRect(0, 0, 384, 96);
    g.strokeStyle = '#8a6b45'; g.lineWidth = 5; g.strokeRect(4, 4, 376, 88);
    g.fillStyle = '#4a3a28'; g.font = '600 42px "Microsoft YaHei", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('模型资产 · 按 J 查看', 192, 52);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.375),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
    label.position.set(x - 0.1, y + 1.9, z + 0.06);
    label.rotation.y = -0.5;
    this.group.add(label);
  }

  _buildRain() {
    const n = 620;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 40;
      pos[i * 3 + 1] = Math.random() * 18;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 40;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xd6e6ee, size: 0.055, transparent: true, opacity: 0.62,
      depthWrite: false, sizeAttenuation: true
    });
    this._rain = new THREE.Points(geo, mat);
    this._rain.visible = false;
    this._rain.frustumCulled = false;
    this.group.add(this._rain);
  }

  // ---------- 岸边一排电石灯 ----------
  setTimeOfDay(cfg) {
    this._night = clamp(cfg?.night ?? 0, 0, 1);
    this._applyLanterns();
  }

  _applyLanterns() {
    for (const l of this.lanterns) {
      if (l.mat) l.mat.emissiveIntensity = (this.lanternOn ? 2.3 : 0) + this._night * 0.6;
      l.light.intensity = (this.lanternOn ? 7.5 : 0) + this._night * 1.3;
    }
  }

  toggleLantern() {
    this.lanternOn = !this.lanternOn;
    this._applyLanterns();
    this.app.audio.tick();
    return this.lanternOn;
  }

  // ---------- 划船 ----------
  /** 0 = 贴着岸，1 = 湖心；钓鱼加成随它连续变化 */
  boatDepth() {
    if (!this.inBoat) return 0;
    return clamp((6 - this._boat.pos.z) / 18, 0, 1);
  }

  boardBoat() {
    const app = this.app;
    if (this.inBoat) return;
    this.inBoat = true;
    this.playerBoat.obj.visible = true;
    this.dockBoat.obj.visible = false;
    app.fishing.reset();
    app.ui.hideActivityNote();

    const b = this._boat;
    b.mode = 'launch';
    b.t = 0;
    b.from.set(1.4, 0.02, -3.4);
    b.to.set(0.6, 0.02, -14);
    b.pos.copy(b.from);
    b.heading = 0;
    b.lastHeading = 0;
    b.vel.set(0, 0);
    b.wakeT = 0;

    app.player.teleport(b.pos.x, b.pos.z, 0);
    app.player.sitting = true;
    app.player.yaw = 0;
    app.rod.setStowed(false);
    app.ui.setBoatHUD(true, '正在离岸 · 马上就能自己划了');
    this._boatHudOn = true;
    app.ui.toast('坐稳了，往湖心去', 1.8);
    app.ui.log('解开缆绳，船往湖心飘');
  }

  /** 返回 true = 正在往回划（还没靠岸），false = 已经到码头 */
  leaveBoat() {
    if (!this.inBoat) return false;
    const b = this._boat;
    if (b.mode === 'return') return true;
    b.mode = 'return';
    b.t = 0;
    b.from.copy(b.pos);
    b.to.set(1.4, 0.02, -3.4);
    b.vel.set(0, 0);
    this.app.fishing.reset();
    this.app.ui.setBoatHUD(true, '掉头往码头划…');
    this.app.ui.log('掉头往岸边划');
    return true;
  }

  /** 重置存档时用：立刻回到码头，不留动画 */
  resetBoat() {
    if (!this.inBoat) return;
    this._dockBoat(false);
  }

  _dockBoat(announce = true) {
    const app = this.app;
    const b = this._boat;
    this.inBoat = false;
    b.mode = 'dock';
    b.vel.set(0, 0);
    this.playerBoat.obj.visible = false;
    this.dockBoat.obj.visible = true;
    app.fishing.reset();
    app.player.sitting = false;
    app.player.teleport(0, 4.4, 0);
    app.ui.setBoatHUD(false);
    this._boatHudOn = false;
    app.ui.setRoom(null);
    if (announce) {
      app.ui.toast('回到码头了', 1.8);
      app.ui.log('踩上木板，脚底下总算不晃了');
    }
  }

  _updateBoat(dt, time) {
    const app = this.app;
    const b = this._boat;
    if (!this.inBoat) {
      if (this._boatHudOn) { app.ui.setBoatHUD(false); this._boatHudOn = false; }
      return;
    }

    const p = app.player;
    const blocked = app.ui.anyOpen() || app.paused || app.sleeping || app.moving;
    let gliding = false;

    if (b.mode === 'launch' || b.mode === 'return') {
      b.t += dt;
      const dur = b.mode === 'launch' ? 4.2 : 3.6;
      const k = clamp(b.t / dur, 0, 1);
      b.pos.lerpVectors(b.from, b.to, easeInOutCubic(k));
      const dx = b.to.x - b.from.x, dz = b.to.z - b.from.z;
      b.heading = Math.atan2(-dx, -dz);
      gliding = k < 1;
      if (k >= 1) {
        if (b.mode === 'launch') {
          b.mode = 'free';
          b.lastHeading = b.heading;
          app.ui.toast('到湖心了 · W/S 划桨 · A/D 转舵', 2.2);
          app.ui.log('到了湖心，四下里全是水');
        } else {
          this._dockBoat(true);
          return;
        }
      }
    } else if (b.mode === 'free' && !blocked) {
      const a = app.input.axis();
      const fast = app.input.get('ShiftLeft') || app.input.get('ShiftRight');
      const speed = fast ? 3.7 : 2.4;
      const turn = a.x;
      const thrust = -a.z;

      // A/D 转舵，W/S 划桨；同时给一点横向漂移，船是「滑」出去的
      b.heading -= turn * 0.95 * dt;
      const fx = -Math.sin(b.heading), fz = -Math.cos(b.heading);
      const rx = Math.cos(b.heading), rz = -Math.sin(b.heading);
      const tx = (fx * thrust + rx * turn * 0.35) * speed;
      const tz = (fz * thrust + rz * turn * 0.35) * speed;
      b.vel.x = damp(b.vel.x, tx, 2.2, dt);
      b.vel.y = damp(b.vel.y, tz, 2.2, dt);
      b.pos.x = clamp(b.pos.x + b.vel.x * dt, -17, 17);
      b.pos.z = clamp(b.pos.z + b.vel.y * dt, -34, 6.2);
      gliding = b.vel.lengthSq() > 0.2;
    }

    // 视角跟着船头一起转，但玩家仍然可以自由环顾
    const dh = b.heading - b.lastHeading;
    p.yaw += dh;
    b.lastHeading = b.heading;

    // 人坐在船里：位置由船决定，groundAt 在水上返回 null，相机高度由坐姿给出
    p.pos.x = b.pos.x;
    p.pos.z = b.pos.z;
    p.sitting = true;
    p.apply();

    // 船体：模型长轴是 X，转 90° 让船头对着行进方向
    const it = this.playerBoat;
    it.obj.position.set(b.pos.x, 0.05, b.pos.z);
    it.base.set(b.pos.x, 0.05, b.pos.z);
    it.obj.rotation.y = b.heading + Math.PI / 2;

    // 尾迹与桨声
    if (gliding) {
      b.wakeT -= dt;
      if (b.wakeT <= 0) {
        b.wakeT = 0.3;
        app.lake.ripple(
          b.pos.x + Math.sin(b.heading) * 1.1 + (Math.random() - 0.5) * 0.5,
          b.pos.z + Math.cos(b.heading) * 1.1 + (Math.random() - 0.5) * 0.5,
          0.5
        );
        if (Math.random() < 0.45) app.audio.splash(0.16);
      }
    }

    const dep = this.boatDepth();
    const text = b.mode === 'launch' ? '正在离岸 · 稍等一下就能自己划了'
      : b.mode === 'return' ? '掉头往码头划…'
        : `W/S 划桨 · A/D 转舵 · Shift 快划 · B 回岸　｜　水深 ${Math.round(dep * 100)}% · 抛竿 +${(8 + 12 * dep).toFixed(0)} m`;
    app.ui.setBoatHUD(true, text);
    this._boatHudOn = true;
    void time;
  }

  // ---------- 交互反馈 ----------
  /** 打水漂：石子在水面跳 n 下 */
  skipStone(n) {
    const stone = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0x8b8a80, roughness: 1 })
    );
    const p = this.app.player.pos;
    const dir = new THREE.Vector3(0, 0, -1);
    stone.position.set(p.x + 0.3, 0.72, p.z - 0.5);
    this.group.add(stone);
    const hops = Math.min(8, n);
    this.anims.push({
      t: 0, dur: hops * 0.34 + 0.4, obj: stone, kind: 'skip', hops, hop: -1,
      from: stone.position.clone(), dir
    });
  }

  /** 撒饵：颗粒落水 + 鱼群聚过来 */
  chumEffect() {
    const p = this.app.player.pos;
    const center = new THREE.Vector3(p.x + 1.5, 0, Math.min(-2.5, p.z - 8));
    const bits = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xe0bb7a });
    for (let i = 0; i < 22; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.025, 5, 4), mat);
      b.position.set(center.x + (Math.random() - 0.5) * 2.4, 0.9 + Math.random() * 0.8, center.z + (Math.random() - 0.5) * 2.4);
      b.userData.v = 0.6 + Math.random();
      bits.add(b);
    }
    this.group.add(bits);
    this.anims.push({ t: 0, dur: 1.5, obj: bits, kind: 'chum', center });
    this.app.school?.setBait?.(new THREE.Vector3(center.x, -0.32, center.z));
    for (let i = 0; i < 5; i++) {
      setTimeout(() => this.app.lake.ripple(center.x + (Math.random() - 0.5) * 2, center.z + (Math.random() - 0.5) * 2, 0.7), 180 + i * 160);
    }
  }

  ringChime() {
    const c = this.chime?.obj;
    if (!c) return;
    this.anims.push({ t: 0, dur: 2.4, obj: c, kind: 'chime', base: c.rotation.z });
  }

  launchLantern() {
    const g = this.lib.spawn('skylantern', { position: [-3.6, 0.5, 6.2], scale: 0.9 });
    this.group.add(g);
    const light = new THREE.PointLight(0xffb060, 3.2, 5, 2);
    g.add(light);
    this.anims.push({ t: 0, dur: 34, obj: g, kind: 'lantern', base: g.position.clone() });
  }

  gatherAt(kind) {
    const arr = kind === 'cabbage' ? this.cabbages : this.flowers;
    if (!arr?.length) return;
    const it = arr[Math.floor(Math.random() * arr.length)];
    this.anims.push({ t: 0, dur: 0.55, obj: it.obj, kind: 'gather', baseScale: it.scale });
  }

  setWeather(id) {
    this.weather = id;
    if (this._rain) this._rain.visible = id === 'rain';
  }

  /** 准星打到资产模型时给个名字（只提示，不抢左键） */
  pickLabel(ray) {
    const hits = ray.intersectObjects(this.group.children, true);
    for (const h of hits) {
      if (h.distance > 5) break;
      let o = h.object;
      while (o && !o.userData?.assetId) o = o.parent;
      if (o?.userData?.assetId) {
        return this.lib.models.find((m) => m.id === o.userData.assetId)?.name || null;
      }
    }
    return null;
  }

  // ---------- 每帧 ----------
  update(dt, t) {
    this._t += dt;
    const time = this._t;

    // 划船：先算船，再让浮动循环给船加上下起伏
    this._updateBoat(dt, time);

    // 浮在水上的东西轻轻晃
    for (const it of this.items) {
      if (!it.obj.visible || !it.obj.userData.float) continue;
      it.obj.position.y = it.base.y + Math.sin(time * 0.85 + it.phase) * 0.035;
      it.obj.rotation.z = Math.sin(time * 0.62 + it.phase) * 0.022;
    }
    if (this.chime?.obj && !this.anims.some((a) => a.kind === 'chime')) {
      this.chime.obj.rotation.z = Math.sin(time * 1.1) * 0.025;
    }
    // 展示台上那件示意模型慢慢转；其余资产都固定在该在的位置
    for (const a of this.galleryAnchors) {
      if (a.spin) a.obj.rotation.y += dt * 0.28;
    }
    // 一排灯的火苗
    for (const l of this.lanterns) {
      const flick = 1 + Math.sin(time * 9 + l.phase) * 0.09 + Math.sin(time * 17.3 + l.phase) * 0.05;
      l.light.intensity = (this.lanternOn ? 7.5 * flick : 0) + this._night * 1.3;
      if (l.mat) l.mat.emissiveIntensity = (this.lanternOn ? 2.2 * flick : 0) + this._night * 0.6;
    }

    // 雨跟着相机走
    if (this._rain?.visible) {
      const arr = this._rain.geometry.attributes.position.array;
      const cam = this.app.camera.getWorldPosition(new THREE.Vector3());
      for (let i = 0; i < arr.length / 3; i++) {
        arr[i * 3 + 1] -= dt * (9 + (i % 7));
        if (arr[i * 3 + 1] < -1) {
          arr[i * 3 + 1] = 17;
          arr[i * 3] = (Math.random() - 0.5) * 40;
          arr[i * 3 + 2] = (Math.random() - 0.5) * 40;
        }
      }
      this._rain.geometry.attributes.position.needsUpdate = true;
      this._rain.position.set(cam.x, 0, cam.z);
    }

    // 一次性动画
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      a.t += dt;
      const k = a.t / a.dur;

      if (a.kind === 'skip') {
        const hopT = a.t / 0.34;
        const idx = Math.floor(hopT);
        if (idx !== a.hop && idx < a.hops) {
          a.hop = idx;
          const x = a.from.x + a.dir.x * (1.6 + idx * 1.75) + (idx % 2 ? 0.35 : -0.2);
          const z = a.from.z + a.dir.z * (1.6 + idx * 1.75);
          this.app.lake.ripple(x, z, 0.9 - idx * 0.06);
          this.app.audio.splash(0.22);
        }
        const f = hopT - Math.floor(hopT);
        a.obj.position.set(
          a.from.x + a.dir.x * (1.6 + hopT * 1.75),
          0.06 + Math.sin(f * Math.PI) * 0.32,
          a.from.z + a.dir.z * (1.6 + hopT * 1.75)
        );
        a.obj.rotation.x += dt * 9;
      } else if (a.kind === 'chum') {
        for (const b of a.obj.children) b.position.y -= dt * b.userData.v;
      } else if (a.kind === 'chime') {
        a.obj.rotation.z = a.base + Math.sin(a.t * 17) * 0.14 * (1 - k);
      } else if (a.kind === 'lantern') {
        a.obj.position.y = a.base.y + k * 15;
        a.obj.position.x = a.base.x + Math.sin(a.t * 0.42) * 1.7 + k * 3.2;
        a.obj.position.z = a.base.z - k * 9;
        a.obj.rotation.z = Math.sin(a.t * 0.8) * 0.06;
        a.obj.scale.setScalar(0.9 * (1 - k * 0.55));
      } else if (a.kind === 'gather') {
        const s = a.baseScale * (1 + Math.sin(k * Math.PI) * 0.16);
        a.obj.scale.setScalar(s);
      }

      if (a.t >= a.dur) {
        if (a.kind === 'gather') a.obj.scale.setScalar(a.baseScale);
        if (a.kind === 'chime') a.obj.rotation.z = a.base;
        if (a.kind === 'lantern' || a.kind === 'skip' || a.kind === 'chum') this.group.remove(a.obj);
        this.anims.splice(i, 1);
      }
    }
  }
}
