import * as THREE from 'three';
import * as P from './props.js';
import * as N from './nature.js';
import * as T from './temple.js';

/* ============================================================
   嗣汉天师府 · 三进院落
   山门 → 前院（钟鼓楼·放生池·古樟）→ 仪门
   → 中院（玉皇殿·廊庑·幡杆）→ 天师殿 → 万法宗坛
   ============================================================ */

const $ = (s) => document.querySelector(s);

export class World {
  constructor(scene, camera, audio) {
    this.scene = scene;
    this.camera = camera;
    this.audio = audio;
    this.current = 0;
    this.pickables = [];
    this.colliders = [];
    this.night = 0;
    this.targetNight = 0;
    this.time = 0;
    this.onToast = null;
    this.onEnter = null;
    this.ui = null;

    this.root = new THREE.Group();
    scene.add(this.root);

    this.sky = P.makeSky();
    scene.add(this.sky);
    this.lights = this.makeLights();
    scene.add(this.lights);

    scene.fog = new THREE.FogExp2(0xcfd8c8, 0.0052);

    this.zones = [
      { name: '山门', sub: '嗣汉天师府 · 道教祖庭', origin: new THREE.Vector3(), spawn: new THREE.Vector3(0, 1.72, 63), lookAt: new THREE.Vector3(0, 6.2, -16), radius: 100, group: this.root },
      { name: '前院', sub: '钟鼓楼 · 放生池 · 古樟', origin: new THREE.Vector3(), spawn: new THREE.Vector3(0, 1.72, 34), lookAt: new THREE.Vector3(0, 3.2, -16), radius: 100, group: this.root },
      { name: '玉皇殿', sub: '中院 · 廊庑 · 幡杆', origin: new THREE.Vector3(), spawn: new THREE.Vector3(0, 1.72, 11), lookAt: new THREE.Vector3(0, 5.6, -20), radius: 100, group: this.root },
      { name: '万法宗坛', sub: '天师殿 · 法坛', origin: new THREE.Vector3(), spawn: new THREE.Vector3(0, 1.72, -47), lookAt: new THREE.Vector3(0, 4.8, -62), radius: 100, group: this.root },
    ];

    this.build();
    this.setNight(0, true);
    this.enter(0, true);
  }

  /* ── 注册 ── */
  interact(obj, label, use, o = {}) {
    obj.userData.interact = { label, use, ...o };
    if (!this.pickables.includes(obj)) this.pickables.push(obj);
    return obj;
  }
  grab(obj, data) {
    obj.userData.grab = data || {};
    if (!this.pickables.includes(obj)) this.pickables.push(obj);
    return obj;
  }
  toast(m) { this.onToast && this.onToast(m); }
  addCollider(x, z, w, d) {
    this.colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
  }

  /* ═════════ 灯光 ═════════ */
  makeLights() {
    const g = new THREE.Group();
    const hemi = new THREE.HemisphereLight(0xdfe8f0, 0x5d5a44, 1.05);
    g.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff0d4, 2.6);
    sun.position.set(58, 86, 46);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const s = sun.shadow.camera;
    s.left = -80; s.right = 80; s.top = 80; s.bottom = -80; s.near = 1; s.far = 260;
    sun.shadow.bias = -0.0007;
    sun.shadow.normalBias = 0.03;
    g.add(sun);
    const fill = new THREE.DirectionalLight(0xa8c8d8, 0.42);
    fill.position.set(-50, 40, -40);
    g.add(fill);
    g.userData = { hemi, sun, fill };
    return g;
  }

  /* ═════════ 建造 ═════════ */
  build() {
    const g = this.root;

    /* 地面 */
    g.add(N.makeGround(170, 210));

    /* 远山与丹霞方山 */
    g.add(N.makeMountainRing(170, 48));
    const mesaA = N.makeMesa(54, 24, 26);
    mesaA.position.set(-104, -2, -40); mesaA.rotation.y = 0.4; g.add(mesaA);
    const mesaB = N.makeMesa(46, 20, 22);
    mesaB.position.set(110, -2, -20); mesaB.rotation.y = -0.5; g.add(mesaB);
    const mesaC = N.makeMesa(40, 22, 20);
    mesaC.position.set(86, -2, -96); mesaC.rotation.y = 0.9; g.add(mesaC);
    const mesaD = N.makeMesa(36, 18, 18);
    mesaD.position.set(-74, -2, -104); mesaD.rotation.y = -0.8; g.add(mesaD);

    /* 围墙 */
    this.buildWalls(g);

    /* 山门 */
    const gate = T.makeGate({ w: 24, h: 8.8, d: 6.2, title: '嗣汉天师府' });
    gate.position.set(0, 0, 46);
    g.add(gate);
    this.gate = gate;
    this.interact(gate.userData.plaque || gate, '山门 · 嗣汉天师府', () => {
      this.toast('嗣汉天师府——道教正一派祖庭，始建于北宋崇宁四年');
    });
    gate.traverse((o) => {
      if (o.userData) o.userData.gateTag = true;
    });
    this.addGateDoor(gate, 46);

    /* 仪门 */
    const yimen = T.makeGate({
      w: 18, h: 8.6, d: 5.6, title: '敕赐真人府',
      arches: [[0, 2.8, 4.2], [-5.6, 1.8, 3.0], [5.6, 1.8, 3.0]],
    });
    yimen.position.set(0, 0, 14);
    g.add(yimen);
    this.yimen = yimen;
    this.addGateDoor(yimen, 14);

    /* 玉皇殿 */
    const yuhuang = T.makeHall({
      w: 20, d: 13, h: 7.6, bays: 5, title: '玉皇殿',
      shrineText: '玉皇大帝',
      couplet: ['万道本无极', '一气化三清'],
    });
    yuhuang.position.set(0, 0, -12);
    g.add(yuhuang);
    this.halls = [yuhuang];
    this.addHallCollider(0, -12, 20, 13);
    this.hallDoorPivots = yuhuang.userData.doors;
    this.interact(yuhuang.userData.plaque, '匾额 · 玉皇殿', () => {
      this.toast('玉皇殿供奉昊天金阙玉皇大帝，为天师府正殿');
    });

    /* 天师殿 */
    const tianshi = T.makeHall({
      w: 17, d: 12, h: 7.0, bays: 5, title: '天师殿',
      shrineText: '嗣汉天师',
      couplet: ['龙虎山中真宰相', '麒麟阁上活神仙'],
    });
    tianshi.position.set(0, 0, -38);
    g.add(tianshi);
    this.tianshiHall = tianshi;
    this.hallDoorPivots = (this.hallDoorPivots || []).concat(tianshi.userData.doors);
    this.addHallCollider(0, -38, 17, 12);
    this.interact(tianshi.userData.plaque, '匾额 · 天师殿', () => {
      this.toast('天师殿为历代天师起居与议事之所，堂悬「龙虎山中真宰相」');
    });

    /* 廊庑 */
    for (const sx of [-1, 1]) {
      const corr = T.makeCorridor(26);
      corr.position.set(sx * 17.4, 0, -6);
      corr.rotation.y = sx > 0 ? Math.PI : 0;
      g.add(corr);
    }

    /* 钟楼 / 鼓楼 */
    const bellTower = T.makeTower('bell');
    bellTower.position.set(-13.5, 0, 26);
    g.add(bellTower);
    this.bellTower = bellTower;
    this.addCollider(-13.5, 26, 7, 7);
    const bellObj = bellTower.userData.swing;
    this.interact(bellTower, '敲响铜钟', () => {
      this.bellHit = 1;
      this.audio.bell(174, 2.6, new THREE.Vector3(-13.5, 8, 26));
      this.toast('钟声悠悠 · 上达三清');
      if (navigator.vibrate) navigator.vibrate(50);
    });

    const drumTower = T.makeTower('drum');
    drumTower.position.set(13.5, 0, 26);
    g.add(drumTower);
    this.drumTower = drumTower;
    this.addCollider(13.5, 26, 7, 7);
    this.interact(drumTower, '击响法鼓', () => {
      this.drumHit = 1;
      this.audio.drum(new THREE.Vector3(13.5, 8, 26));
      this.toast('鼓声沉沉 · 威震十方');
    });

    /* 放生池 */
    const pond = T.makeLotusPond(8.5, 5);
    pond.position.set(-11.8, 0, 33.5);
    g.add(pond);
    this.pond = pond;
    this.pondPos = new THREE.Vector3(-11.8, 0.12, 33.5);
    this.ripples = [];
    this.interact(pond.userData.water, '投石入池 · 祈福', () => {
      this.dropRipple();
      this.audio.splash();
      this.toast('一念之诚，池中莲开');
    });

    /* 大香炉 */
    const censer = T.makeBigCenser(0.95);
    censer.position.set(0, 0, 0.5);
    g.add(censer);
    this.censer = censer;
    this.censerLit = true;
    this.smoke = this.makeSmoke(70, 0.32);
    this.smoke.position.set(0, 1.95, 0.5);
    g.add(this.smoke);
    this.interact(censer, '上香 / 熄香', () => {
      this.censerLit = !this.censerLit;
      this.smoke.visible = this.censerLit;
      this.audio.beep(this.censerLit ? 520 : 280, 0.14);
      this.toast(this.censerLit ? '香烟袅袅 · 通达九天' : '香火已熄');
    });

    /* 幡杆 */
    this.flags = [];
    for (const sx of [-1, 1]) {
      const pole = T.makeBannerPole(sx < 0 ? '道法自然' : '无量度人');
      pole.position.set(sx * 8.4, 0, 6);
      g.add(pole);
      this.flags.push(pole);
      this.interact(pole, '幡旗 · 道法自然', () => this.toast('幡旗招展，为斋醮科仪中召请神仙之信物'));
    }

    /* 万法宗坛 */
    const altar = T.makeAltarPlatform();
    altar.position.set(0, 0, -62);
    g.add(altar);
    this.altar = altar;
    // 法坛中央供炉
    const altarCenser = T.makeBigCenser(0.6);
    altarCenser.position.set(0, altar.userData.topY + 1.1, -62);
    g.add(altarCenser);
    this.altarSeal = null;
    // 石灯四盏
    this.stoneLamps = [];
    for (const [dx, dz] of [[-6.4, -55], [6.4, -55], [-6.4, -69], [6.4, -69]]) {
      const lamp = T.makeStoneLantern();
      lamp.position.set(dx, 0, dz);
      g.add(lamp);
      this.stoneLamps.push(lamp);
      this.interact(lamp, '点亮石灯', () => {
        const box = lamp.children.find(c => c.userData.glow);
        if (!box) return;
        box.userData.on = !box.userData.on;
        box.material.emissiveIntensity = box.userData.on ? 1.2 : 0.05;
        this.audio.beep(box.userData.on ? 660 : 300, 0.08);
        this.toast(box.userData.on ? '石灯亮起' : '石灯熄灭');
      });
      const glowBox = lamp.children.find(c => c.userData.glow);
      if (glowBox) glowBox.userData.on = true;
    }

    /* 供桌五供（玉皇殿内） */
    const interior = yuhuang.userData.altar;
    if (interior) {
      const set = T.makeAltarSet();
      set.position.copy(interior);
      yuhuang.add(set);
    }

    /* 石碑 */
    const stele = T.makeStele('龙虎山');
    stele.position.set(9.5, 0, 40);
    stele.rotation.y = -0.35;
    g.add(stele);
    this.addCollider(9.5, 40, 1.8, 1.2);
    this.interact(stele, '读碑 · 龙虎山', () => {
      this.toast('龙虎山，道教发源地，张道陵炼丹成仙处，丹成而龙虎现');
    });

    /* 香束（可抓取） */
    const incense = this.makeIncenseBundle();
    incense.position.set(-4.2, 0.55, 39);
    g.add(incense);
    this.grab(incense, { kind: 'incense', label: '抓起香束' });

    /* 铜钱（可抓取 / 投池） */
    this.coins = [];
    for (let i = 0; i < 3; i++) {
      const coin = this.makeCoin();
      coin.position.set(2.4 + i * 0.5, 0.12, 38.6 + (i % 2) * 0.4);
      g.add(coin);
      this.coins.push(coin);
      this.grab(coin, {
        kind: 'coin', label: '拾起铜钱',
        onRelease: (dir) => this.throwCoin(coin, dir),
      });
    }

    /* 符纸（天师殿内） */
    const talisman = this.makeTalismanFrame();
    talisman.position.set(-4.8, 2.3, -36.4);
    talisman.rotation.y = 0.5;
    g.add(talisman);
    this.interact(talisman, '执笔 · 朱砂画符', () => this.ui && this.ui.openDraw());

    /* 道士 */
    const npc = this.makeTaoist();
    npc.position.set(4.2, 0, 30);
    npc.rotation.y = -2.4;
    g.add(npc);
    this.npc = npc;
    this.interact(npc, '与道士交谈', () => this.npcTalk());

    /* 古樟 / 银杏 */
    const camphor1 = N.makeCamphor(1.25);
    camphor1.position.set(-21, 0, 34); g.add(camphor1);
    this.addCollider(-21, 34, 2, 2);
    const camphor2 = N.makeCamphor(1.05, { lean: 0.2 });
    camphor2.position.set(21, 0, 18); g.add(camphor2);
    this.addCollider(21, 18, 2, 2);
    const ginkgo1 = N.makeCamphor(1.15);
    ginkgo1.position.set(-20.5, 0, -20); g.add(ginkgo1);
    this.addCollider(-20.5, -20, 2, 2);
    const ginkgo2 = N.makeCamphor(0.95);
    ginkgo2.position.set(20.5, 0, -30); g.add(ginkgo2);
    this.addCollider(20.5, -30, 2, 2);

    /* 竹丛（墙边） */
    const b1 = P.makeBambooCluster(26, 9); b1.position.set(-28, 0, 54); g.add(b1);
    const b2 = P.makeBambooCluster(22, 8); b2.position.set(28, 0, 52); g.add(b2);
    const b3 = P.makeBambooCluster(20, 8); b3.position.set(-28, 0, -50); g.add(b3);
    const b4 = P.makeBambooCluster(24, 9); b4.position.set(28, 0, -46); g.add(b4);

    /* 石桌石凳 */
    const table = N.makeStoneTable();
    table.position.set(-14, 0, 40); g.add(table);

    /* 山石点缀 */
    for (const [x, z, s] of [[-25, 46, 1.6], [26, 40, 1.2], [-24, -42, 2.0], [24, -52, 1.4]]) {
      const rock = N.makeRock(s);
      rock.position.set(x, 0.1, z);
      g.add(rock);
    }

    /* 墙外古树（丰富法坛背景） */
    for (const [x, z, s] of [[-11, -84, 1.7], [12, -80, 1.5], [0, -92, 1.9], [-26, -86, 1.4], [26, -88, 1.6]]) {
      const t = N.makeCamphor(s);
      t.position.set(x, 0, z);
      g.add(t);
    }

    /* 灯笼（带灯柱） */
    this.lanterns = [];
    const lanternPos = [
      [-11.6, 44], [11.6, 44],
      [-9.4, 16.4], [9.4, 16.4],
      [-13.8, 8], [13.8, 8],
    ];
    for (const [x, z] of lanternPos) {
      const sx = Math.sign(x);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 5.1, 8), P.mat(0x4a3320, { roughness: 0.9 }));
      post.position.set(x, 2.55, z); post.castShadow = true; g.add(post);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.34, 8), P.mat(0x9d988a, { roughness: 0.95 }));
      foot.position.set(x, 0.17, z); g.add(foot);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.09, 0.09), P.mat(0x4a3320, { roughness: 0.9 }));
      arm.position.set(x - sx * 0.45, 5.05, z); g.add(arm);

      const lan = P.makeLantern(true);
      lan.scale.setScalar(1.0);
      lan.position.set(x - sx * 0.86, 4.55, z);
      const light = new THREE.PointLight(0xffa04a, 0, 16, 2);
      lan.add(light);
      lan.userData.light = light;
      lan.userData.on = true;
      g.add(lan);
      this.lanterns.push(lan);
      this.interact(lan, '点亮 / 熄灭灯笼', () => {
        lan.userData.on = !lan.userData.on;
        lan.userData.glowBody.material.emissiveIntensity = lan.userData.on ? 1.1 : 0.06;
        this.audio.beep(lan.userData.on ? 640 : 300, 0.07);
        this.toast(lan.userData.on ? '灯笼已点亮' : '灯笼已熄灭');
      });
    }
  }

  /* ── 门扉开合 ── */
  addGateDoor(gate, z) {
    const pivots = gate.userData.doorPivots || [];
    this.doorSets = this.doorSets || [];
    this.doorSets.push({ pivots, z, open: false, angle: 0 });
    const label = z > 40 ? '推开山门' : '推开仪门';
    this.interact(gate.userData.doorPivots[0], label, () => {
      const set = this.doorSets.find(s => s.z === z);
      set.open = !set.open;
      this.audio.whoosh();
      this.toast(set.open ? '门扉开启' : '门扉合拢');
    });
  }

  addHallCollider(x, z, w, d) {
    // 只挡两侧山墙与后墙，前后门洞保持通畅（避免“卡脚”）
    const hw = w / 2 - 0.6;
    this.addCollider(x - hw, z, 1.2, d);
    this.addCollider(x + hw, z, 1.2, d);
    this.addCollider(x, z - d / 2 + 0.2, w, 1.0);
  }

  /* ── 围墙 ── */
  buildWalls(g) {
    const capMat = P.mat(0x33393a, { roughness: 0.8 });
    const H = 4.6;
    const segs = [
      { x: -33, z: -4, w: 0.9, d: 138 },
      { x: 33, z: -4, w: 0.9, d: 138 },
      { x: 0, z: -73, w: 66, d: 0.9 },
      { x: -21, z: 64, w: 24, d: 0.9 },
      { x: 21, z: 64, w: 24, d: 0.9 },
    ];
    for (const s of segs) {
      const len = Math.max(s.w, s.d);
      const wallMat = new THREE.MeshStandardMaterial({
        map: T.brickTexture(Math.max(1, len / 2.6), Math.max(1, H / 2.4)),
        color: 0xd9d1bf, roughness: 0.96,
      });
      const wall = new THREE.Mesh(new THREE.BoxGeometry(s.w, H, s.d), wallMat);
      wall.position.set(s.x, H / 2, s.z);
      wall.castShadow = true; wall.receiveShadow = true;
      g.add(wall);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.7, 0.34, s.d + 0.7), capMat);
      cap.position.set(s.x, H + 0.16, s.z);
      g.add(cap);
      this.addCollider(s.x, s.z, s.w + 0.4, s.d + 0.4);
    }
  }

  /* ── 香烟粒子 ── */
  makeSmoke(count = 60, size = 0.5) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const seeds = [];
    for (let i = 0; i < count; i++) {
      const life = Math.random();
      pos[i * 3] = (Math.random() - 0.5) * 0.32;
      pos[i * 3 + 1] = life * 4.2;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 0.32;
      seeds.push({ life, speed: 0.22 + Math.random() * 0.34, sway: Math.random() * 6.28, amp: 0.1 + Math.random() * 0.28 });
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const grd = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,.8)');
    grd.addColorStop(0.5, 'rgba(255,255,255,.28)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(c);
    const m = new THREE.PointsMaterial({
      map, size, transparent: true, depthWrite: false, opacity: 0.34,
      color: 0xe6e2d8, sizeAttenuation: true,
    });
    const pts = new THREE.Points(geo, m);
    pts.userData.seeds = seeds;
    pts.frustumCulled = false;
    return pts;
  }

  /* ── 香束 ── */
  makeIncenseBundle() {
    const g = new THREE.Group();
    const mat = P.mat(0x9a4a32, { roughness: 0.8, emissive: 0xff6a33, emissiveIntensity: 0.18 });
    for (let i = 0; i < 9; i++) {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.72, 5), mat);
      stick.position.set((Math.random() - 0.5) * 0.07, 0, (Math.random() - 0.5) * 0.07);
      stick.rotation.z = (Math.random() - 0.5) * 0.06;
      g.add(stick);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.015, 5, 4),
        new THREE.MeshBasicMaterial({ color: 0xff8a3a }));
      tip.position.set(stick.position.x, 0.37, stick.position.z);
      g.add(tip);
    }
    return g;
  }

  /* ── 铜钱 ── */
  makeCoin() {
    const g = new THREE.Group();
    const bronze = P.mat(0x9c7a3a, { metalness: 0.72, roughness: 0.4 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.022, 24), bronze);
    body.rotation.x = Math.PI / 2;
    g.add(body);
    const hole = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.03), P.mat(0x2a2620));
    hole.position.z = 0;
    g.add(hole);
    // 方孔用四个小块围出
    const blockMat = bronze;
    for (const [dx, dy, w, h] of [[0, 0.052, 0.04, 0.016], [0, -0.052, 0.04, 0.016], [0.052, 0, 0.016, 0.04], [-0.052, 0, 0.016, 0.04]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.026), blockMat);
      b.position.set(dx, dy, 0.001);
      void b;
    }
    return g;
  }
  throwCoin(coin, dir) {
    const start = coin.position.clone();
    const t0 = performance.now();
    const anim = () => {
      const t = (performance.now() - t0) / 900;
      if (t >= 1) {
        coin.position.copy(start);
        return;
      }
      coin.position.set(
        start.x + dir.x * t * 3,
        start.y + Math.sin(t * Math.PI) * 1.4 - t * start.y,
        start.z + dir.z * t * 3,
      );
      coin.rotation.z += 0.3;
      requestAnimationFrame(anim);
    };
    anim();
  }

  /* ── 符纸框 ── */
  makeTalismanFrame() {
    const g = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.94, 1.76, 0.08), P.mat(0x6b2a20, { roughness: 0.6 }));
    g.add(frame);
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 1.62),
      new THREE.MeshStandardMaterial({ map: P.makeTalismanTexture(), roughness: 0.92, side: THREE.DoubleSide }));
    paper.position.z = 0.05;
    g.add(paper);
    return g;
  }

  /* ── 道士 ── */
  makeFaceTexture() {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#e6c4a2'; ctx.fillRect(0, 0, 256, 256);
    const shade = ctx.createRadialGradient(128, 138, 44, 128, 138, 112);
    shade.addColorStop(0, 'rgba(210,160,120,0)');
    shade.addColorStop(1, 'rgba(170,112,74,.26)');
    ctx.fillStyle = shade; ctx.fillRect(0, 0, 256, 256);
    // 眉
    ctx.strokeStyle = '#3a2418'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(64, 98); ctx.bezierCurveTo(84, 88, 108, 88, 120, 96); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(136, 96); ctx.bezierCurveTo(150, 88, 176, 88, 192, 96); ctx.stroke();
    // 眼（细长）
    ctx.strokeStyle = '#221610'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(66, 120); ctx.quadraticCurveTo(94, 110, 120, 120); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(136, 120); ctx.quadraticCurveTo(162, 110, 190, 118); ctx.stroke();
    ctx.fillStyle = '#1b120c';
    ctx.beginPath(); ctx.arc(93, 120, 4.6, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(163, 118, 4.6, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(95, 118, 1.7, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(165, 116, 1.7, 0, 7); ctx.fill();
    // 鼻
    ctx.strokeStyle = '#a97552'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(128, 126); ctx.lineTo(123, 166); ctx.lineTo(129, 175); ctx.lineTo(134, 166); ctx.stroke();
    // 唇 + 髭
    ctx.strokeStyle = '#7d4034'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(116, 197); ctx.quadraticCurveTo(128, 190, 141, 197); ctx.stroke();
    ctx.fillStyle = '#3a2a1e';
    ctx.beginPath(); ctx.ellipse(128, 202, 17, 5, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(119, 208);
    ctx.bezierCurveTo(117, 228, 121, 246, 128, 251);
    ctx.bezierCurveTo(135, 246, 139, 228, 137, 208); ctx.closePath(); ctx.fill();
    // 颊红
    ctx.fillStyle = 'rgba(200,100,80,.14)';
    ctx.beginPath(); ctx.ellipse(78, 156, 17, 9, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(178, 156, 17, 9, 0, 0, 7); ctx.fill();
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  makeTaoist() {
    const g = new THREE.Group();
    const robeMat = new THREE.MeshStandardMaterial({
      color: 0x37485a, roughness: 0.92, side: THREE.DoubleSide,
    });
    // 道袍：Lathe 曲面（下摆外扩、腰身收分）
    const profile = [
      [0.74, 0.02], [0.70, 0.10], [0.58, 0.42], [0.50, 0.86],
      [0.43, 1.24], [0.34, 1.62], [0.28, 1.86], [0.26, 1.98],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const robe = new THREE.Mesh(new THREE.LatheGeometry(profile, 22), robeMat);
    robe.castShadow = true;
    g.add(robe);

    // 衣襟（交领右衽）
    const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.86, 0.05), P.mat(0x9a3a2a, { roughness: 0.7 }));
    lapel.position.set(0.02, 1.56, 0.255);
    lapel.rotation.z = 0.28;
    g.add(lapel);
    const lapel2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.62, 0.05), P.mat(0xe8dcc0, { roughness: 0.8 }));
    lapel2.position.set(-0.06, 1.74, 0.25);
    lapel2.rotation.z = 0.22;
    g.add(lapel2);

    // 腰带
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.045, 6, 22), P.mat(0xc9a227, { metalness: 0.6, roughness: 0.35 }));
    belt.rotation.x = Math.PI / 2; belt.position.y = 1.06; g.add(belt);
    const knot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.06), P.mat(0x9a3a2a));
    knot.position.set(0, 1.0, 0.32); g.add(knot);

    // 肩
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), robeMat);
    shoulder.scale.set(1.12, 0.62, 0.86);
    shoulder.position.y = 1.86; g.add(shoulder);

    // 手臂 + 宽袖
    for (const sx of [-1, 1]) {
      const a = new THREE.Group();
      a.position.set(sx * 0.27, 1.82, 0);
      a.rotation.z = sx * 0.26;
      a.rotation.x = 0.12;
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.26, 0.9, 12, 1, true), robeMat);
      sleeve.position.y = -0.45;
      a.add(sleeve);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.028, 5, 14), P.mat(0xe8dcc0, { roughness: 0.85 }));
      cuff.rotation.x = Math.PI / 2; cuff.position.y = -0.9; a.add(cuff);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), P.mat(0xe6c4a2, { roughness: 0.8 }));
      hand.position.y = -1.0; a.add(hand);
      g.add(a);
    }

    // 颈 + 头
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.12, 10), P.mat(0xe6c4a2));
    neck.position.y = 2.02; g.add(neck);
    const headMat = new THREE.MeshStandardMaterial({ map: this.makeFaceTexture(), roughness: 0.72 });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.235, 20, 16), headMat);
    head.scale.set(1, 1.14, 0.95);
    head.position.y = 2.24; head.castShadow = true; g.add(head);

    // 发
    const hairMat = P.mat(0x241a12, { roughness: 0.9 });
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.245, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), hairMat);
    hair.position.y = 2.25; g.add(hair);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), hairMat);
    bun.position.set(0, 2.5, -0.06); g.add(bun);
    const cord = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.014, 4, 12), P.mat(0xb23a2f));
    cord.rotation.x = Math.PI / 2; cord.position.set(0, 2.5, -0.06); g.add(cord);

    // 道冠
    const capBase = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.26), P.mat(0x1e1916, { roughness: 0.5 }));
    capBase.position.y = 2.43; g.add(capBase);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12, 0, Math.PI, Math.PI * 0.5, Math.PI * 0.5), P.mat(0x171310, { roughness: 0.45 }));
    cap.scale.set(1.16, 0.95, 0.72);
    cap.position.set(0, 2.5, -0.02);
    cap.rotation.z = Math.PI;
    g.add(cap);
    const orn = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), P.mat(0xc9a227, { metalness: 0.8, roughness: 0.25 }));
    orn.position.set(0, 2.66, -0.02); g.add(orn);

    // 拂尘
    const fx = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.024, 0.82, 8), P.mat(0x7a4a2a, { roughness: 0.5 }));
    handle.position.y = 0.41; fx.add(handle);
    const capGold = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.05, 10), P.mat(0xc9a227, { metalness: 0.8, roughness: 0.25 }));
    capGold.position.y = 0.03; fx.add(capGold);
    const bristleMat = P.mat(0xf2ecda, { roughness: 0.75 });
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const len = 0.34 + Math.random() * 0.2;
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.002, len, 3), bristleMat);
      b.position.set(Math.cos(ang) * 0.022, -len / 2 - 0.03, Math.sin(ang) * 0.022);
      b.rotation.set((Math.random() - 0.5) * 0.24, ang, (Math.random() - 0.5) * 0.24);
      fx.add(b);
    }
    fx.position.set(0.42, 1.36, 0.18);
    fx.rotation.z = -0.4;
    fx.rotation.x = -0.12;
    g.add(fx);

    g.userData.head = head;
    g.userData.baseY = 0;
    return g;
  }

  npcTalk() {
    const lines = [
      '福生无量天尊。道友远来，可是为访我天师府？',
      '此府始于北宋崇宁四年，为历代天师起居演法之所。前为玉皇殿，后为天师殿，再进便是万法宗坛。',
      '府中铜钟一响，可通三界；香炉一燃，青烟上达九天。道法自然，皆在这日用之间。',
      '坛上法印，乃「阳平治都功印」，凡符箓牒文皆以此为凭。道友若有兴致，可于殿中提笔，画一道符。',
      '心诚则灵。去吧，莫负这龙虎山的一川烟雨。',
    ];
    let i = 0;
    const show = () => {
      if (i >= lines.length) { this.ui && this.ui.closeDialog && this.ui.closeDialog(); return; }
      this.ui && this.ui.showDialog && this.ui.showDialog(lines[i++], show);
    };
    this.dialogNext = show;
    show();
  }

  /* ── 投石涟漪 ── */
  dropRipple() {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.2, 32),
      new THREE.MeshBasicMaterial({ color: 0xcfe8d8, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(
      this.pondPos.x + (Math.random() - 0.5) * 4,
      this.pondPos.y,
      this.pondPos.z + (Math.random() - 0.5) * 2,
    );
    this.root.add(ring);
    this.ripples.push({ mesh: ring, t: 0 });
  }

  /* ═════════ 昼夜 ═════════ */
  setNight(v, immediate = false) {
    this.targetNight = v;
    if (immediate) this.night = v;
    const n = this.night;
    const L = this.lights.userData;
    L.sun.intensity = THREE.MathUtils.lerp(2.6, 0.22, n);
    L.sun.color.setHex(THREE.MathUtils.lerp(0xfff0d4, 0x8ea6d6, n));
    L.hemi.intensity = THREE.MathUtils.lerp(1.05, 0.24, n);
    L.fill.intensity = THREE.MathUtils.lerp(0.42, 0.1, n);
    if (this.sky.userData.skyUniforms) this.sky.userData.skyUniforms.uNight.value = n;
    if (this.scene.fog) this.scene.fog.color.setHex(THREE.MathUtils.lerp(0xcfd8c8, 0x0b1418, n));
    if (this.lanterns) {
      this.lanterns.forEach((l) => {
        l.userData.light.intensity = l.userData.on ? THREE.MathUtils.lerp(0, 9, n) : 0;
        l.userData.glowBody.material.emissiveIntensity = l.userData.on ? THREE.MathUtils.lerp(0.15, 1.35, n) : 0.06;
      });
    }
    if (this.stoneLamps) {
      this.stoneLamps.forEach((lamp) => {
        const box = lamp.children.find(c => c.userData.glow);
        if (box) box.material.emissiveIntensity = box.userData.on === false ? 0.05 : THREE.MathUtils.lerp(0.25, 1.5, n);
      });
    }
  }

  toggleNight() {
    this.setNight(this.targetNight > 0.5 ? 0 : 1);
    this.toast(this.targetNight > 0.5 ? '夜幕低垂 · 宫灯次第亮起' : '天光重现 · 丹霞如染');
  }

  /* ═════════ 区域 ═════════ */
  enter(index, silent = false) {
    if (index === this.current && !silent) return;
    this.current = index;
    const z = this.zones[index];
    if (this.onEnter) this.onEnter(index, z, silent, index);
  }

  get zone() { return this.zones[this.current]; }

  /* ═════════ 每帧 ═════════ */
  update(dt, t) {
    this.time = t;
    if (Math.abs(this.night - this.targetNight) > 0.001) {
      this.night += (this.targetNight - this.night) * Math.min(1, dt * 1.5);
      this.setNight(this.night, true);
    }

    // 香烟
    if (this.smoke) {
      this.smoke.visible = this.censerLit;
      const pos = this.smoke.geometry.attributes.position;
      const seeds = this.smoke.userData.seeds;
      for (let i = 0; i < seeds.length; i++) {
        const s = seeds[i];
        s.life += dt * s.speed * 0.22;
        if (s.life > 1) s.life -= 1;
        const y = s.life * 4.4;
        pos.setXYZ(i,
          Math.sin(t * 0.5 + s.sway) * s.amp * s.life + (Math.random() - 0.5) * 0.004,
          y,
          Math.cos(t * 0.42 + s.sway) * s.amp * 0.7 * s.life,
        );
      }
      pos.needsUpdate = true;
      this.smoke.material.opacity = 0.3 * (1 - this.night * 0.35);
    }

    // 钟摆
    if (this.bellHit > 0.001) {
      const sw = this.bellTower.userData.swing;
      this.bellHit *= Math.pow(0.22, dt);
      sw.rotation.z = Math.sin(t * 5.2) * 0.12 * this.bellHit;
    }
    if (this.drumHit > 0.001) {
      this.drumHit *= Math.pow(0.1, dt);
      const d = this.drumTower.userData.drum;
      d.scale.setScalar(1 + Math.sin(t * 40) * 0.02 * this.drumHit);
    }

    // 门扉自动开合
    if (this.doorSets) {
      const cam = new THREE.Vector3();
      this.camera.getWorldPosition(cam);
      for (const set of this.doorSets) {
        const near = Math.abs(cam.z - set.z) < 7.5 && Math.abs(cam.x) < 6;
        const target = (set.open || near) ? 1 : 0;
        set.angle += (target - set.angle) * Math.min(1, dt * 2.6);
        set.pivots.forEach((p, i) => {
          const sx = i === 0 ? -1 : 1;
          p.rotation.y = -sx * set.angle * 1.15;
        });
      }
    }

    // 大殿门扉
    if (this.hallDoorPivots) {
      const cam = new THREE.Vector3();
      this.camera.getWorldPosition(cam);
      for (const p of this.hallDoorPivots) {
        const wp = new THREE.Vector3();
        p.getWorldPosition(wp);
        const d = Math.hypot(cam.x - wp.x, cam.z - wp.z);
        const target = d < 6 ? 1 : 0;
        p.userData.a = p.userData.a ?? 0;
        p.userData.a += (target - p.userData.a) * Math.min(1, dt * 2.2);
        p.rotation.y = -p.userData.a * 1.25;
      }
    }

    // 幡旗
    if (this.flags) {
      this.flags.forEach((f, i) => {
        if (f.userData.flag) f.userData.flag.rotation.y = Math.sin(t * 1.1 + i) * 0.16;
      });
    }

    // 灯笼摇曳
    if (this.lanterns) {
      this.lanterns.forEach((l, i) => {
        l.rotation.z = Math.sin(t * 0.9 + i * 1.7) * 0.035;
        if (l.userData.light.visible) {
          l.userData.light.intensity *= 0.94 + Math.sin(t * 7 + i) * 0.06;
        }
      });
    }

    // 涟漪
    if (this.ripples && this.ripples.length) {
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const r = this.ripples[i];
        r.t += dt;
        r.mesh.scale.setScalar(1 + r.t * 5.5);
        r.mesh.material.opacity = Math.max(0, 0.85 - r.t * 0.75);
        if (r.t > 1.15) {
          this.root.remove(r.mesh);
          r.mesh.geometry.dispose(); r.mesh.material.dispose();
          this.ripples.splice(i, 1);
        }
      }
    }

    // 道士呼吸 & 注视
    if (this.npc) {
      const head = this.npc.userData.head;
      if (head) {
        const cam = new THREE.Vector3();
        this.camera.getWorldPosition(cam);
        const wp = new THREE.Vector3();
        this.npc.getWorldPosition(wp);
        if (cam.distanceTo(wp) < 9) {
          const ang = Math.atan2(cam.x - wp.x, cam.z - wp.z);
          let delta = ang - this.npc.rotation.y;
          delta = Math.atan2(Math.sin(delta), Math.cos(delta));
          head.rotation.y += (THREE.MathUtils.clamp(delta, -0.7, 0.7) - head.rotation.y) * Math.min(1, dt * 2);
        } else {
          head.rotation.y += (0 - head.rotation.y) * Math.min(1, dt);
        }
      }
      this.npc.position.y = Math.sin(t * 1.1) * 0.012;
    }

    // 法印缓慢旋转
    if (this.altarSeal) this.altarSeal.rotation.y = t * 0.25;

    // 天空缓慢转动
    if (this.sky) this.sky.rotation.y += dt * 0.0015;
  }

  updateSplash() { /* 兼容接口 */ }
}
