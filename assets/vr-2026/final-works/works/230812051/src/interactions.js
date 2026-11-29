import * as THREE from 'three';
import { LAYOUT, terrainHeight } from './layout.js';
import { rand, rnd, pick, glowSprite, makeCanvas, canvasTexture, clamp, lerp } from './util.js';

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// 摇树阈值：手柄在 VR 里挥动的线速度比桌面虚拟手小，放宽后约 1~2 秒可摇下星叶
const SHAKE_SPEED_MIN = 0.55;
const SHAKE_AMOUNT_NEED = 1.9;

const DIVINATIONS = [
  ['星落于水，心归于静。', '今夜，森林为你留了一盏灯。'],
  ['你寻找的光，正沿着水面走向你。', '慢一点，星光不会迟到。'],
  ['夜色温柔，森林记得每一个脚步。', '包括你刚刚走过的这一条。'],
  ['别急。花开有时，星落有序。', '所有等待，都在悄悄生长。'],
  ['向湖心许愿的人，会被星光轻轻抱住。', '愿望已经交给湖水了。']
];

export class Interactions {
  constructor({ scene, assets, player, ui, audio, world, particles }) {
    this.scene = scene;
    this.assets = assets;
    this.player = player;
    this.ui = ui;
    this.audio = audio;
    this.world = world;
    this.particles = particles;

    this.targets = [];
    this.tweens = [];
    this.inventory = { mushroom: 0, flower: 0, leaf: 0, star: 0 };
    this.need = 5;

    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 8;

    this.hoverRoot = null;
    this.hoverCfg = null;
    this.hoverLabel = null;
    this.labelCache = new Map();
    this.labelSprite = this._makeLabelSprite();
    this.scene.add(this.labelSprite);

    // VR 命中点准星：桌面有 DOM 十字准星，头显里用带描边的白色十字，避免被发光物糊掉
    const { canvas: retCanvas, ctx: retCtx } = makeCanvas(128, 128);
    retCtx.strokeStyle = 'rgba(0,0,0,.85)';
    retCtx.lineWidth = 14;
    retCtx.beginPath();
    retCtx.moveTo(64, 24); retCtx.lineTo(64, 104);
    retCtx.moveTo(24, 64); retCtx.lineTo(104, 64);
    retCtx.stroke();
    retCtx.strokeStyle = '#ffffff';
    retCtx.lineWidth = 6;
    retCtx.beginPath();
    retCtx.moveTo(64, 24); retCtx.lineTo(64, 104);
    retCtx.moveTo(24, 64); retCtx.lineTo(104, 64);
    retCtx.stroke();
    this.reticle = new THREE.Sprite(new THREE.SpriteMaterial({
      map: canvasTexture(retCanvas), transparent: true, depthWrite: false, toneMapped: false
    }));
    this.reticle.scale.set(0.1, 0.1, 1);
    this.reticle.visible = false;
    this.reticle.raycast = () => {};
    this.scene.add(this.reticle);

    this.dialDrag = null;
    this.rod = null;
    this.rodHeld = false;
    this.rodHome = null;
    this.castCd = 0;
    this.shard = null;
    this.shardFly = null;
    this.fish = { state: 'idle', t: 0 };
    this.bobber = null;
    this.fishLine = null;
    this.stones = [];
    this.heldStone = null;
    this.portalTimer = -1;
    this.portalCfg = null;
    this.ended = false;
    this.zone = '';
    this.zoneCd = 0;
    this.shake = { active: false, amount: 0, cooled: 0, dropped: false, hand: null, hinted: false };
    this.fx = [];

    this._build();
  }

  /* ------------------------------------------------------------------ */
  _makeLabelSprite() {
    const mat = new THREE.SpriteMaterial({
      map: null, transparent: true, depthTest: false, depthWrite: false, toneMapped: false
    });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(0.62, 0.155, 1);
    sp.visible = false;
    sp.renderOrder = 1001;
    return sp;
  }

  _labelTexture(text) {
    if (this.labelCache.has(text)) return this.labelCache.get(text);
    const { canvas, ctx } = makeCanvas(512, 128);
    ctx.clearRect(0, 0, 512, 128);
    ctx.fillStyle = 'rgba(6,16,28,.82)';
    ctx.strokeStyle = 'rgba(140,215,255,.55)';
    ctx.lineWidth = 3;
    const r = 26;
    ctx.beginPath();
    ctx.moveTo(18 + r, 18);
    ctx.arcTo(494, 18, 494, 110, r);
    ctx.arcTo(494, 110, 18, 110, r);
    ctx.arcTo(18, 110, 18, 18, r);
    ctx.arcTo(18, 18, 494, 18, r);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '400 42px "Microsoft YaHei","PingFang SC",sans-serif';
    ctx.fillStyle = '#dcf4ff';
    ctx.fillText(text, 256, 66);
    const tex = canvasTexture(canvas);
    this.labelCache.set(text, tex);
    return tex;
  }

  register(root, cfg) {
    root.userData.interaction = cfg;
    cfg.root = root;
    this.targets.push(root);
    return root;
  }

  unregister(root) {
    this.targets = this.targets.filter((t) => t !== root);
  }

  addInventory(kind, n = 1) {
    this.inventory[kind] = Math.max(0, this.inventory[kind] + n);
    this.ui.setCounts(this.inventory);
  }

  get collected() {
    return this.inventory.mushroom + this.inventory.flower + this.inventory.leaf;
  }

  /* ------------------------------------------------------------------ */
  _build() {
    this._buildMushrooms();
    this._buildFlowers();
    this._buildWater();
    this._buildAncientTree();
    this._buildDial();
    this._buildFishing();
    this._buildAltar();
    this._buildPortal();
    this._buildThrowGame();
  }

  _glow(root, color, size = 0.9, y = 0.3) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowSprite(), color, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    s.position.y = y;
    s.scale.setScalar(size);
    // 光晕不参与射线拾取（Sprite.raycast 需要相机，且会遮挡交互）
    s.raycast = () => {};
    root.add(s);
    return s;
  }

  /* ---------------- 发光蘑菇 ---------------- */
  _buildMushrooms() {
    const spots = [
      [-9.6, 10.4, 'mushroom_red'], [-7.1, 9.2, 'mushroom_tan'], [-6.2, 12.7, 'mushroom_redTall'],
      [-10.6, 13.6, 'mushroom_redGroup'], [-8.4, 15.2, 'mushroom_tanTall'], [-5.8, 14.0, 'mushroom_red']
    ];
    spots.forEach(([x, z, name], i) => {
      const y = terrainHeight(x, z);
      const m = this.assets.instance(name, {
        scale: i % 3 === 0 ? 1.3 : 1.7,
        tint: new THREE.Color(0.85, 0.95, 1.0),
        emissive: 0x35c8c0,
        glow: 0.55
      });
      m.position.set(x, y, z);
      m.rotation.y = rnd() * 6.28;
      this.scene.add(m);
      this._glow(m, 0x66ffe6, 0.9, 0.3);
      const cfg = {
        id: 'mushroom',
        label: '扳机 · 发光 / 侧键 · 采摘',
        maxDist: 3.8,
        onPrimary: () => {
          this.particles.burst(m.position.clone().add(new THREE.Vector3(0, 0.35, 0)), 0x7ffff0, 14, 0.9);
          this.audio.tone({ freq: 640, dur: 0.2, gain: 0.03 });
        },
        onSecondary: (hand) => this._pickup(m, 'mushroom', 0x7ffff0, '发光蘑菇')
      };
      this.register(m, cfg);
    });
  }

  /* ---------------- 发光花朵 ---------------- */
  _buildFlowers() {
    const spots = [
      [4.2, 1.2, 'flower_purpleA'], [9.6, 1.6, 'flower_purpleB'], [10.2, 5.4, 'flower_redA'],
      [5.4, 7.4, 'flower_yellowA'], [3.4, 5.0, 'flower_purpleC'], [8.0, 7.8, 'flower_redB']
    ];
    spots.forEach(([x, z, name], i) => {
      const y = terrainHeight(x, z);
      const f = this.assets.instance(name, {
        scale: 1.9,
        tint: new THREE.Color(0.9, 0.85, 1.0),
        emissive: i % 2 ? 0xb06cff : 0xff77d0,
        glow: 0.7
      });
      f.position.set(x, y, z);
      f.rotation.y = rnd() * 6.28;
      this.scene.add(f);
      this._glow(f, i % 2 ? 0xc79bff : 0xff9be0, 0.8, 0.24);
      const color = i % 2 ? 0xc79bff : 0xff9be0;
      this.register(f, {
        id: 'flower',
        label: '扳机绽放 · 侧键采下',
        maxDist: 3.6,
        onPrimary: () => this._flowerEffect(f, color),
        // 采下时只做拾取，不再重复绽放，花朵很快消失
        onSecondary: () => this._pickup(f, 'flower', color, '星语花', 0.22)
      });
    });
  }

  /* ---------------- 水面互动 ---------------- */
  _buildWater() {
    this.register(this.world.lake.mesh, {
      id: 'lake',
      label: '扳机 · 触碰湖面',
      maxDist: 6.5,
      onPrimary: (hand, hit) => {
        this.world.lake.addRipple(hit.point.x, hit.point.z, 1.1);
        this.audio.splash();
        this.particles.burst(hit.point.clone().add(new THREE.Vector3(0, 0.15, 0)), 0x9fe8ff, 14, 0.9);
      }
    });

    this.register(this.world.puddle.mesh, {
      id: 'puddle',
      label: '扳机 · 点一下水面',
      maxDist: 4.5,
      onPrimary: (hand, hit) => {
        this.world.puddle.addRipple(hit.point.x, hit.point.z, 1.2);
        this.audio.splash();
      }
    });

    this._inPuddle = false;
    this._lakeRippleCd = 0;
  }

  /* ---------------- 古树 ---------------- */
  _buildAncientTree() {
    const p = this.world.ancientTree.position;
    const proxy = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.35, 4.2, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    proxy.position.set(p.x, p.y + 2.1, p.z);
    this.scene.add(proxy);

    this.register(proxy, {
      id: 'tree',
      label: '扳机按住 · 摇动古树',
      maxDist: 4.2,
      onPrimary: (hand) => {
        this.shake.active = true;
        this.shake.hand = hand;
        this.audio.creak();
      }
    });
    this.treeProxy = proxy;
    this.treeGlow = null;
  }

  _shakeTree(hand, dt) {
    if (!this.shake.active) return;
    this.shake.cooled -= dt;
    let speed;
    if (hand.isXR) {
      speed = hand.velocity.length();
    } else {
      // 桌面端没有手柄线速度：按住左键就算在摇晃，鼠标晃动会加大力度
      const motion = this.player.mouseMotion || 0;
      this.player.mouseMotion = 0;
      speed = 1.15 + Math.min(3.5, motion * 0.055);
    }
    if (speed > SHAKE_SPEED_MIN) {
      this.shake.amount += dt * clamp(speed, 0, 6) * 1.15;
      if (this.shake.cooled <= 0) {
        const p = this.world.ancientTree.position;
        this.particles.fallingLeaves(new THREE.Vector3(p.x, p.y + 2.5, p.z), 3);
        this.shake.cooled = 0.18;
        if (this.shake.amount > 1.0) this.audio.creak();
      }
    }
    if (!this.shake.hinted) {
      this.shake.hinted = true;
      this.ui.hint(this._isDesktop()
        ? '继续按住左键并晃动视角，把树上的星叶摇下来'
        : '抓住树干左右摇动，把树上的星叶摇下来', 3);
    }
    if (this.shake.amount > SHAKE_AMOUNT_NEED && !this.shake.dropped) {
      this.shake.dropped = true;
      this.shake.active = false;
      this.shake.hand = null;
      this._dropStarLeaf();
    }
  }

  _dropStarLeaf() {
    const p = this.world.ancientTree.position;
    const leaf = this.assets.instance('plant_flatShort', {
      scale: 1.5, tint: new THREE.Color(1.15, 1.0, 0.55), emissive: 0xffc94d, glow: 1.2
    });
    // 落在古树外侧的空地上，避免被树干和枯枝挡住
    leaf.position.set(p.x + 3.4, p.y + 0.7, p.z + 2.6);
    leaf.rotation.y = rnd() * Math.PI * 2;
    this.scene.add(leaf);

    // 竖直光柱，远处也能看到
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.18, 6.4, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffd870, transparent: true, opacity: 0.16,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      })
    );
    beam.position.y = 2.6;
    beam.raycast = () => {};
    leaf.add(beam);

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowSprite(), color: 0xffd870, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    halo.scale.setScalar(2.6);
    halo.raycast = () => {};
    leaf.add(halo);

    this._glow(leaf, 0xffd870, 1.6, 0.2);
    this.register(leaf, {
      id: 'leaf', label: '侧键 · 拾起星叶', maxDist: 3.8,
      onSecondary: () => {
        this._pickup(leaf, 'leaf', 0xffd870, '古树叶');
        // 拾起后可以再摇古树摘下一片
        this.shake.dropped = false;
        this.shake.amount = 0;
      }
    });
    this.audio.chime();
    this.ui.toast('一片星叶落了下来');
    this.ui.hint(this._btn('古树下落下一片发光的星叶 · 按侧键拾起'), 5);
    this.particles.burst(leaf.position, 0xffd870, 20, 1.0);
  }

  /* ---------------- 星盘 ---------------- */
  _buildDial() {
    const dial = this.world.dial;
    const ringWorld = dial.ring.getWorldPosition(new THREE.Vector3());
    const proxy = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.5, 0.55, 16),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    proxy.position.copy(ringWorld);
    this.scene.add(proxy);
    this.dialProxy = proxy;
    this.dialCenter = ringWorld.clone();

    this.register(proxy, {
      id: 'dial',
      label: '扳机按住 · 转动星盘',
      maxDist: 4.4,
      onPrimary: (hand) => this._startDialDrag(hand)
    });
  }

  _startDialDrag(hand) {
    const dial = this.world.dial;
    if (dial.solved) return;
    const center = dial.ring.getWorldPosition(new THREE.Vector3());
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -center.y);
    const p = new THREE.Vector3();
    if (!this._rayPlane(hand, plane, p)) return;
    const a = Math.atan2(p.z - center.z, p.x - center.x);
    this.dialDrag = { hand, last: a, center };
    this.audio.tone({ freq: 300, dur: 0.15, gain: 0.05 });
  }

  _rayPlane(hand, plane, out) {
    const ray = new THREE.Ray(hand.rayOrigin, hand.rayDir.clone().normalize());
    return !!ray.intersectPlane(plane, out);
  }

  _updateDial(dt) {
    const dial = this.world.dial;
    if (!this.dialDrag) {
      if (!dial.solved) dial.ring.rotation.y += (dial.angle - dial.ring.rotation.y) * Math.min(1, dt * 8);
      return;
    }
    const hand = this.dialDrag.hand;
    if (!hand.trigger || dial.solved) {
      this.dialDrag = null;
      return;
    }
    const center = this.dialDrag.center;
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -center.y);
    const p = new THREE.Vector3();
    if (!this._rayPlane(hand, plane, p)) return;
    const a = Math.atan2(p.z - center.z, p.x - center.x);
    const delta = wrapAngle(a - this.dialDrag.last);
    this.dialDrag.last = a;
    dial.angle = wrapAngle(dial.angle + delta);
    dial.ring.rotation.y = dial.angle;

    const ptrAngle = -dial.angle;
    if (Math.abs(wrapAngle(ptrAngle - dial.targetAngle)) < 0.1) {
      this._solveDial();
    }
  }

  _solveDial() {
    const dial = this.world.dial;
    if (dial.solved) return;
    dial.angle = -dial.targetAngle;
    dial.ring.rotation.y = dial.angle;
    dial.solved = true;
    this.dialDrag = null;
    dial.beam.visible = true;
    this.world.openGate();
    this.audio.unlock();
    this.audio.chime();
    this.ui.message('星盘对齐了', '石门在星光中缓缓开启', '机关', 5);
    this.ui.toast('石门已开启');
    const p = this.world.gate;
    this.particles.burst(new THREE.Vector3(0, 3, p.z), 0x9fe8ff, 40, 2);
    this.particles.burst(this.dialCenter.clone(), 0xffe08a, 20, 1.4);
  }

  /* ---------------- 垂钓 ---------------- */
  _buildFishing() {
    const shore = new THREE.Vector3(2.3, terrainHeight(2.3, -22.6), -22.6);
    const rod = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.85 });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.035, 2.1, 6), woodMat);
    shaft.position.y = 1.05;
    shaft.castShadow = true;
    rod.add(shaft);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.42, 8), new THREE.MeshStandardMaterial({ color: 0x3d2a1e, roughness: 0.9 }));
    grip.position.y = 0.21;
    rod.add(grip);
    const reel = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.03, 6, 14),
      new THREE.MeshStandardMaterial({ color: 0xb9a878, metalness: 0.6, roughness: 0.4 })
    );
    reel.position.set(0.1, 0.55, 0);
    reel.rotation.y = Math.PI / 2;
    rod.add(reel);
    const tip = new THREE.Object3D();
    tip.position.y = 2.1;
    rod.add(tip);
    this.rodTip = tip;

    // 放置架
    const holder = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.035, 6, 12, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x59606b, roughness: 0.9 })
    );
    holder.position.copy(shore).add(new THREE.Vector3(0, 0.1, 0));
    holder.rotation.x = -0.4;
    this.scene.add(holder);

    rod.position.copy(shore);
    rod.rotation.set(0.12, 0.4, 0.24);
    this.scene.add(rod);
    this.rod = rod;
    this.rodHome = { position: shore.clone(), rotation: rod.rotation.clone() };

    this.rodCfg = {
      id: 'rod',
      label: '侧键 · 拿起钓竿',
      maxDist: 3.6,
      onSecondary: (hand) => this._grabRod(hand)
    };
    this.register(rod, this.rodCfg);

    const glow = this._glow(rod, 0xffe0a0, 1.0, 1.2);
    glow.material.opacity = 0.35;

    // 湖面浮标与星光碎片
    this.bobber = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffe9a8 })
    );
    this.bobber.visible = false;
    this.scene.add(this.bobber);
    const bobGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowSprite(), color: 0xffe0a0, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    bobGlow.scale.setScalar(0.7);
    this.bobber.add(bobGlow);

    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.fishLine = new THREE.Line(geo, new THREE.LineBasicMaterial({
      color: 0xcfe8ff, transparent: true, opacity: 0.55
    }));
    this.fishLine.visible = false;
    this.scene.add(this.fishLine);
  }

  _grabRod(hand) {
    if (this.rodHeld) return;
    this.rodHeld = true;
    hand.anchor.add(this.rod);
    this.rod.position.set(0.05, 0.0, -0.12);
    this.rod.rotation.set(-0.55, 0.1, 0);
    this.rod.scale.setScalar(0.85);
    if (!hand.isXR) {
      hand._rodCastLatch = true;
      this.ui.hint('右键抛竿 · 右键空处或按 R 放下钓竿', 4);
    } else {
      this.ui.hint('扳机抛竿 · 松开侧键放下钓竿', 4);
    }
    this.audio.tone({ freq: 420, dur: 0.25, gain: 0.06 });
    this.ui.toast(hand.isXR ? '扳机向湖面抛竿' : '右键向湖面抛竿');
  }

  _returnRod() {
    if (!this.rodHeld) return;
    this.rodHeld = false;
    this.scene.add(this.rod);
    this.rod.position.copy(this.rodHome.position);
    this.rod.rotation.copy(this.rodHome.rotation);
    this.rod.scale.setScalar(1);
    // 收起钓竿时取消进行中的抛竿
    if (this.fish && this.fish.state !== 'idle') {
      this.fish = { state: 'idle', t: 0 };
      this.bobber.visible = false;
      this.fishLine.visible = false;
    }
    // 未拾取的星光碎片一并收走，避免留下一个跟着玩家的拾取物
    if (this.shard) {
      this.scene.remove(this.shard);
      this.unregister(this.shard);
      this.shard = null;
      this.shardFly = null;
    }
    this.ui.hint(this._isDesktop()
      ? '钓竿已放回岸边 · 需要时再右键拿起'
      : '钓竿已放回岸边 · 按住侧键可再拿起', 2);
  }

  _castRod(hand) {
    if (this.fish.state !== 'idle') return;
    const lake = LAYOUT.lake;
    const head = this.player.camera.getWorldPosition(new THREE.Vector3());
    const distToLake = Math.hypot(head.x - lake.x, head.z - lake.z);
    if (distToLake > lake.r + 9) {
      this.ui.toast('再靠近湖边一些');
      this.ui.hint(this._btn('走到星之湖岸边，对准湖面按侧键抛竿'), 5);
      return;
    }
    const dir = new THREE.Vector3(lake.x - head.x, 0, lake.z - head.z).normalize();
    const target = new THREE.Vector3(head.x + dir.x * 6.5, lake.waterY + 0.02, head.z + dir.z * 6.5);
    const d = Math.hypot(target.x - lake.x, target.z - lake.z);
    if (d > lake.r - 1.2) {
      const k = (lake.r - 1.5) / d;
      target.x = lake.x + (target.x - lake.x) * k;
      target.z = lake.z + (target.z - lake.z) * k;
    }

    const from = this.rodTip.getWorldPosition(new THREE.Vector3());
    this.fish = { state: 'flying', t: 0, from: from.clone(), target: target.clone(), wait: rand(2.6, 4.0) };
    this.bobber.visible = true;
    this.bobber.position.copy(from);
    this.fishLine.visible = true;
    this.audio.whoosh();
    this.castCd = 0.7;
    this.ui.hint(this._isDesktop()
      ? '已抛竿 · 等湖面下的光靠近（右键空处或按 R 放下）'
      : '已抛竿 · 等湖面下的光靠近（松开侧键放下）', 8);
  }

  _updateFishing(dt, t) {
    // VR：松开侧键放回钓竿；桌面：按 R 放下
    if (this.rodHeld) {
      const hand = this.player.activeHands[0];
      if (hand && hand.isXR && !hand.squeeze) {
        this._returnRod();
      } else if (hand && !hand.isXR) {
        const down = this.player.keys.has('KeyR');
        if (down && !this._rodDropLatch) {
          this._rodDropLatch = true;
          this._returnRod();
        }
        if (!down) this._rodDropLatch = false;
      }
    }
    if (!this.fish) return;

    if (this.fish.state === 'flying') {
      this.fish.t += dt;
      const k = clamp(this.fish.t / 0.75, 0, 1);
      const p = new THREE.Vector3().lerpVectors(this.fish.from, this.fish.target, k);
      p.y += Math.sin(k * Math.PI) * 2.2;
      this.bobber.position.copy(p);
      if (k >= 1) {
        this.fish.state = 'wait';
        this.fish.t = 0;
        this.world.lake.addRipple(this.fish.target.x, this.fish.target.z, 1.4);
        this.audio.splash();
        this.ui.toast('浮标落水了');
        this.ui.hint(this._btn('安静等一等 · 湖下有光靠近时浮标会动'), 8);
      }
    } else if (this.fish.state === 'wait') {
      this.fish.t += dt;
      this.bobber.position.y = LAYOUT.lake.waterY + Math.sin(t * 3) * 0.02;
      if (rnd() < dt * 1.6) {
        this.world.lake.addRipple(this.fish.target.x + rand(-0.2, 0.2), this.fish.target.z + rand(-0.2, 0.2), 0.5);
      }
      if (this.fish.t > this.fish.wait) {
        this.fish.state = 'ready';
        this._spawnShard(this.fish.target.clone());
        this.ui.toast('有东西咬钩了 · 星光碎片正飞过来');
        this.ui.hint(this._btn('朝飞来的星光碎片按侧键 · 拾起占卜'), 12);
        this.audio.chime();
        this.bobber.visible = false;
        this.fishLine.visible = false;
      }
    }

    if (this.fishLine.visible) {
      const a = this.rodTip.getWorldPosition(new THREE.Vector3());
      const b = this.bobber.position;
      const arr = this.fishLine.geometry.attributes.position.array;
      arr[0] = a.x; arr[1] = a.y; arr[2] = a.z;
      arr[3] = b.x; arr[4] = b.y; arr[5] = b.z;
      this.fishLine.geometry.attributes.position.needsUpdate = true;
    }
  }

  _spawnShard(pos) {
    const shard = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 0),
      new THREE.MeshStandardMaterial({ color: 0xfff0c0, emissive: 0xffcf6a, emissiveIntensity: 2.6, roughness: 0.2, metalness: 0.2 })
    );
    shard.add(core);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowSprite(), color: 0xffe4a0, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    halo.scale.setScalar(1.4);
    halo.raycast = () => {};
    shard.add(halo);
    // 不可见的拾取代理：桌面射线容易从细小的碎片旁擦过，放大命中范围
    shard.add(new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 8, 6),
      new THREE.MeshBasicMaterial({ visible: false })
    ));
    shard.position.copy(pos).add(new THREE.Vector3(0, 0.55, 0));
    this.scene.add(shard);
    this.shard = shard;
    this.shardBaseY = shard.position.y;
    // 从湖面飞向玩家面前，再悬停等待拾取
    this.shardFly = { t: 0, dur: 1.15, from: shard.position.clone() };
    this.particles.burst(shard.position.clone(), 0xffe4a0, 18, 1.4);

    this.register(shard, {
      id: 'shard',
      label: '侧键 · 拾起星光碎片',
      maxDist: 4.0,
      onSecondary: (hand) => {
        // 这一下点击已经被拾取用掉，避免同一次点击又触发抛竿
        if (hand) hand._rodCastLatch = true;
        this._collectShard();
      }
    });
  }

  _collectShard() {
    const shard = this.shard;
    if (!shard) return;
    const d = pick(DIVINATIONS);
    this.addInventory('star', 1);
    this.particles.burst(shard.position.clone(), 0xffe4a0, 40, 2.0);
    this.audio.chime();
    this.ui.message(d[0], d[1], '星语 · 占卜', 8);
    this.ui.hint(this._btn('占卜完成了 · 对准湖面按侧键可再抛一竿'), 8);
    this.scene.remove(shard);
    this.unregister(shard);
    this.shard = null;
    this.shardFly = null;
    this.fish = { state: 'idle', t: 0 };
    // 冷却一下，避免拾取后紧接着的右键又立刻抛竿
    this.castCd = 0.9;
  }

  /* ---------------- 祭坛 ---------------- */
  _buildAltar() {
    const altar = this.world.altar;
    const proxy = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 3.4, 2.6),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    proxy.position.copy(altar.position).add(new THREE.Vector3(0, 1.4, 0));
    this.scene.add(proxy);
    this.altarProxy = proxy;

    this.register(proxy, {
      id: 'altar',
      label: '侧键 · 献上森林的馈赠',
      maxDist: 4.6,
      onSecondary: () => this._tryAltar()
    });
  }

  _tryAltar() {
    const altar = this.world.altar;
    if (altar.active) {
      this.ui.toast('祭坛已经亮起来了');
      return;
    }
    const total = this.collected;
    if (total < this.need) {
      this.ui.message(`还需要 ${this.need - total} 件森林的馈赠`, '发光蘑菇、星语花、古树叶都可以', '祭坛', 4);
      this.audio.tone({ freq: 220, dur: 0.5, gain: 0.05, type: 'triangle' });
      return;
    }
    altar.active = true;
    this.world.setNight(1);
    this.audio.rumble();
    this.audio.chime();
    this.particles.startStarRain();
    altar.sockets.forEach((s, i) => {
      s.material.emissive = new THREE.Color(0xb79cff);
      s.material.emissiveIntensity = 2.2;
      this.particles.burst(s.getWorldPosition(new THREE.Vector3()), 0xc7a8ff, 18, 1.2);
    });
    this.ui.message('夜幕降临', '森林收下了你的馈赠，也把星空还给了你', '终章', 10);
    this.ui.hint(this._btn('星门开启后，对准它按下扳机，去看看湖心的光'), false);
    this.portalTimer = 4.5;
  }

  /* ---------------- 传送门 ---------------- */
  _buildPortal() {
    this.portalPos = this.world.portal.position.clone();
    // 整座石门可点击：对准门体按下扳机（桌面左键）即可传送
    this.portalCfg = {
      id: 'portal',
      label: '扳机 · 进入星门',
      maxDist: 8,
      onPrimary: () => this._usePortal()
    };
    this.register(this.world.portal.group, this.portalCfg);
  }

  _usePortal() {
    if (this.ended) return;
    if (!this.world.portal.active) {
      this.ui.message('星门沉睡中', '先去祭坛献上森林的馈赠', '星门', 4);
      return;
    }
    this._enterPortal();
  }

  /* ---------------- 投掷星石 ---------------- */
  _buildThrowGame() {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.25, 0.06, 6, 40),
      new THREE.MeshStandardMaterial({ color: 0x9fe8ff, emissive: 0x4fbfe8, emissiveIntensity: 0.9, transparent: true, opacity: 0.6 })
    );
    ring.position.set(0, LAYOUT.lake.waterY + 0.06, -32);
    ring.rotation.x = Math.PI / 2;
    this.scene.add(ring);
    this.throwRing = ring;

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowSprite(), color: 0x7fe6ff, transparent: true, opacity: 0.35,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    glow.scale.setScalar(3);
    glow.position.copy(ring.position);
    this.scene.add(glow);
    this.throwHalo = glow;

    const spots = [[-2.4, -24.2], [-0.6, -23.6], [1.2, -24.4]];
    spots.forEach(([x, z], i) => {
      const stone = this.assets.instance('rock_smallA', {
        scale: 0.8, tint: new THREE.Color(0.8, 0.95, 1.1), emissive: 0x6fd8ff, glow: 1.1
      });
      const y = terrainHeight(x, z);
      stone.position.set(x, y + 0.25, z);
      stone.userData.home = new THREE.Vector3(x, y + 0.25, z);
      stone.userData.held = false;
      stone.userData.vel = new THREE.Vector3();
      stone.userData.live = false;
      this.scene.add(stone);
      this._glow(stone, 0x8fe6ff, 0.9, 0.2);
      this.stones.push(stone);
      this.register(stone, {
        id: 'stone',
        label: '扳机 · 拿起星石，松手投出',
        maxDist: 3.2,
        onPrimary: (hand) => {
          if (stone.userData.held || this.heldStone) return;
          this._grabStone(stone, hand);
        },
        onPrimaryRelease: (hand) => {
          if (stone.userData.held) this._throwStone(stone, hand);
        }
      });
    });
  }

  _grabStone(stone, hand) {
    this.heldStone = stone;
    stone.userData.held = true;
    stone.userData.vel.set(0, 0, 0);
  }

  _throwStone(stone, hand) {
    if (!stone.userData.held) return;
    stone.userData.held = false;
    this.heldStone = null;
    stone.userData.live = true;
    const v = hand.velocity.clone();
    if (v.length() < 2) {
      v.copy(hand.rayDir).multiplyScalar(9).add(new THREE.Vector3(0, 2.2, 0));
    } else {
      v.multiplyScalar(0.85).add(new THREE.Vector3(0, 1.6, 0));
    }
    stone.userData.vel.copy(v);
    this.audio.whoosh();
  }

  _updateStones(dt) {
    const lake = LAYOUT.lake;
    for (const stone of this.stones) {
      if (stone.userData.held) {
        const hand = this.player.activeHands[0];
        if (hand) {
          const stillHolding = hand.trigger;
          if (!stillHolding) {
            // 松开左键（VR 松开扳机）就投出，视线偏开也不会卡在手里
            this._throwStone(stone, hand);
            continue;
          }
          stone.position.copy(hand.position).addScaledVector(hand.rayDir, 0.35);
        }
        continue;
      }
      if (!stone.userData.live) continue;
      const v = stone.userData.vel;
      v.y -= 9.8 * dt;
      stone.position.addScaledVector(v, dt);
      stone.rotation.x += dt * 4;
      stone.rotation.z += dt * 3;

      const dLake = Math.hypot(stone.position.x - lake.x, stone.position.z - lake.z);
      if (dLake < lake.r && stone.position.y < lake.waterY) {
        stone.userData.live = false;
        this.world.lake.addRipple(stone.position.x, stone.position.z, 1.2);
        this.audio.splash();
        const dTarget = Math.hypot(stone.position.x - 0, stone.position.z + 32);
        if (dTarget < 1.35) {
          this.particles.burst(stone.position.clone().add(new THREE.Vector3(0, 0.4, 0)), 0x8fe6ff, 34, 1.8);
          this.world.lake.addRipple(0, -32, 1.6);
          this.audio.chime();
          this.ui.toast('星石沉入湖心，湖光更亮了');
        } else {
          this.ui.toast('差一点点');
        }
        stone.visible = false;
        setTimeout(() => this._resetStone(stone), 1800);
      } else if (stone.position.y < terrainHeight(stone.position.x, stone.position.z) + 0.05) {
        stone.userData.live = false;
        this._resetStone(stone);
      }
    }
  }

  _resetStone(stone) {
    stone.visible = true;
    stone.position.copy(stone.userData.home);
    stone.rotation.set(0, 0, 0);
    stone.userData.vel.set(0, 0, 0);
    stone.userData.live = false;
  }

  /* ------------------------------------------------------------------ */
  _pickup(root, kind, color, name, dur = 0.45) {
    if (root.userData.picked) return;
    root.userData.picked = true;
    this.unregister(root);
    this.addInventory(kind, 1);
    this.particles.burst(root.position.clone().add(new THREE.Vector3(0, 0.4, 0)), color, 30, 1.6);
    this.audio.pickup();
    this.ui.toast(`+1 ${name}`);
    this.tweens.push({ obj: root, t: 0, dur, from: root.scale.clone() });
    if (this.hoverRoot === root) {
      this.hoverRoot = null;
      this.hoverCfg = null;
      this.labelSprite.visible = false;
    }
  }

  _updateTweens(dt) {
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      tw.t += dt;
      const k = clamp(tw.t / tw.dur, 0, 1);
      const s = tw.from.clone().multiplyScalar(1 - k);
      tw.obj.scale.copy(s);
      if (k >= 1) {
        this.scene.remove(tw.obj);
        this.tweens.splice(i, 1);
      }
    }
  }

  /* ---------------- 花朵触碰特效 ---------------- */
  _flowerEffect(root, color) {
    const p = root.getWorldPosition(new THREE.Vector3());
    this.particles.burst(p.clone().add(new THREE.Vector3(0, 0.28, 0)), color, 24, 1.5);

    // 一圈向外扩散的花光
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.24, 40),
      new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.9, side: THREE.DoubleSide,
        depthWrite: false, blending: THREE.AdditiveBlending
      })
    );
    ring.position.copy(p);
    ring.position.y += 0.12;
    ring.rotation.x = -Math.PI / 2;
    ring.raycast = () => {};
    this.scene.add(ring);
    this.fx.push({ mesh: ring, t: 0, dur: 0.85, from: 0.6, to: 3.4 });
  }

  _updateFx(dt) {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.t += dt;
      const k = clamp(f.t / f.dur, 0, 1);
      f.mesh.scale.setScalar(lerp(f.from, f.to, k));
      f.mesh.material.opacity = 0.9 * (1 - k);
      if (k >= 1) {
        this.scene.remove(f.mesh);
        f.mesh.geometry.dispose();
        f.mesh.material.dispose();
        this.fx.splice(i, 1);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  _pick(hand) {
    this.raycaster.set(hand.rayOrigin, hand.rayDir);
    this.raycaster.camera = this.player.camera;
    const hits = this.raycaster.intersectObjects(this.targets, true);
    for (const h of hits) {
      let o = h.object;
      let cfg = null;
      while (o) {
        if (o.userData && o.userData.interaction) { cfg = o.userData.interaction; break; }
        o = o.parent;
      }
      if (!cfg || cfg.enabled === false) continue;
      if (h.distance > (cfg.maxDist ?? 3.6)) continue;
      return { hit: h, cfg, root: o };
    }
    return null;
  }

  _updateHands(dt) {
    const hands = this.player.activeHands;
    let anyHover = null;
    let hoverHand = null;

    for (const hand of hands) {
      const res = this._pick(hand);
      // 射线长度跟命中距离一致；湖面等远距离交互不再被 3.2m 的线挡住
      if (hand.isXR && hand.ray) hand.ray.scale.z = res ? Math.max(0.4, res.hit.distance) : 3.2;
      const prim = !!hand.trigger;
      const sec = hand.isXR ? !!hand.squeeze : !!hand.alt;
      const prevPrim = hand._prevTrig || false;
      const prevSec = hand._prevSec || false;

      if (res) {
        anyHover = res;
        hoverHand = hand;
        const cfg = res.cfg;
        // 左键 / 扳机：特效类（触碰水面、花朵绽放、摇树、转星盘、进星门、拿起星石投出）
        if (cfg.onPrimary && prim && !prevPrim) cfg.onPrimary(hand, res.hit);
        if (cfg.onPrimaryRelease && !prim && prevPrim) cfg.onPrimaryRelease(hand, res.hit);
        // 右键 / 侧键：拾取与使用（采摘、钓竿、献祭）
        if (cfg.onSecondary && sec && !prevSec) cfg.onSecondary(hand, res.hit);
        if (cfg.onSecondaryRelease && !sec && prevSec) cfg.onSecondaryRelease(hand, res.hit);
      }

      hand._prevTrig = prim;
      hand._prevSec = sec;
    }

    // 古树摇动：抓住期间每帧累积，指针稍微偏开树干也不中断
    if (this.shake.active) {
      const h = this.shake.hand;
      const holding = h && h.trigger;
      if (holding) this._shakeTree(h, dt);
      else {
        this.shake.active = false;
        this.shake.hand = null;
      }
    }

    // 悬停高亮 + 标签
    if (anyHover && anyHover.root.userData.picked) anyHover = null;
    if (anyHover) {
      if (this.hoverRoot !== anyHover.root) {
        if (this.hoverRoot && this.hoverRoot.userData.baseScale) {
          this.hoverRoot.scale.copy(this.hoverRoot.userData.baseScale);
          this.hoverRoot.userData.baseScale = null;
        }
        this.hoverRoot = anyHover.root;
        if (!this.hoverRoot.userData.baseScale) {
          this.hoverRoot.userData.baseScale = this.hoverRoot.scale.clone();
        }
        this.hoverRoot.scale.copy(this.hoverRoot.userData.baseScale).multiplyScalar(1.06);
        this.hoverCfg = anyHover.cfg;
      }
      let text = this._btn(anyHover.cfg.label || '扳机 · 交互');
      const tex = this._labelTexture(text);
      if (this.labelSprite.material.map !== tex) {
        this.labelSprite.material.map = tex;
        this.labelSprite.material.needsUpdate = true;
      }
      const p = anyHover.hit.point.clone();
      p.y += 0.32;
      this.labelSprite.position.copy(p);
      this.labelSprite.visible = true;
      this.ui.setCrosshairHot(true);
    } else {
      if (this.hoverRoot && this.hoverRoot.userData.baseScale) {
        this.hoverRoot.scale.copy(this.hoverRoot.userData.baseScale);
        this.hoverRoot.userData.baseScale = null;
      }
      this.hoverRoot = null;
      this.hoverCfg = null;
      this.labelSprite.visible = false;
      this.ui.setCrosshairHot(false);
    }

    // 头显内命中点准星（保持约 3° 的视觉大小，远近都可读）
    if (anyHover && hoverHand && hoverHand.isXR) {
      const p = anyHover.hit.point.clone().addScaledVector(hoverHand.rayDir, -0.015);
      this.reticle.position.copy(p);
      const s = 0.05 * Math.max(0.6, anyHover.hit.distance);
      this.reticle.scale.set(s, s, 1);
      this.reticle.visible = true;
    } else {
      this.reticle.visible = false;
    }
  }

  /* ------------------------------------------------------------------ */
  _updateWaterSteps(dt) {
    const head = this.player.camera.getWorldPosition(new THREE.Vector3());
    const pd = LAYOUT.puddle;
    const inPuddle = Math.hypot(head.x - pd.x, head.z - pd.z) < pd.r;
    if (inPuddle && !this._inPuddle) {
      this.world.puddle.addRipple(head.x, head.z, 1.3);
      this.audio.splash();
      this.ui.toast('水洼荡开一圈涟漪');
    }
    this._inPuddle = inPuddle;

    // 湖边漫步时水面轻响
    this._lakeRippleCd -= dt;
    const dl = Math.hypot(head.x - LAYOUT.lake.x, head.z - LAYOUT.lake.z);
    if (dl < LAYOUT.lake.r + 3.5 && dl > LAYOUT.lake.r - 1 && this._lakeRippleCd <= 0) {
      const a = Math.atan2(head.z - LAYOUT.lake.z, head.x - LAYOUT.lake.x);
      const rx = LAYOUT.lake.x + Math.cos(a) * (LAYOUT.lake.r - 0.8);
      const rz = LAYOUT.lake.z + Math.sin(a) * (LAYOUT.lake.r - 0.8);
      this.world.lake.addRipple(rx, rz, 0.35);
      this._lakeRippleCd = 2.2;
    }
    this.audio.setWater(clamp(1 - (dl - LAYOUT.lake.r) / 16, 0, 1));
  }

  _isDesktop() {
    return !this.player.activeHands[0]?.isXR;
  }

  /* 桌面端把 VR 按键文案换成鼠标按键 */
  _btn(text) {
    if (!this._isDesktop()) return text;
    return text
      .replace(/扳机按住/g, '左键按住')
      .replace(/侧键按住/g, '右键按住')
      .replace(/扳机/g, '左键')
      .replace(/侧键/g, '右键');
  }

  _updateZones() {
    const head = this.player.camera.getWorldPosition(new THREE.Vector3());
    let zone = '';
    const dl = Math.hypot(head.x - LAYOUT.lake.x, head.z - LAYOUT.lake.z);
    const dg = Math.hypot(head.x - LAYOUT.ancientTree.x, head.z - LAYOUT.ancientTree.z);
    const dm = Math.hypot(head.x - LAYOUT.mushroomGrove.x, head.z - LAYOUT.mushroomGrove.z);
    const df = Math.hypot(head.x - LAYOUT.flowerField.x, head.z - LAYOUT.flowerField.z);
    const dgate = Math.hypot(head.x - 0, head.z + 16);
    const daltar = Math.hypot(head.x - LAYOUT.altar.x, head.z - LAYOUT.altar.z);
    const dport = Math.hypot(head.x - LAYOUT.portal.x, head.z - LAYOUT.portal.z);

    if (dport < 8) zone = 'portal';
    else if (dl < 17) zone = 'lake';
    else if (daltar < 7) zone = 'altar';
    else if (dgate < 6) zone = 'gate';
    else if (dg < 7) zone = 'tree';
    else if (dm < 8) zone = 'mushroom';
    else if (df < 7) zone = 'flower';
    else if (head.z > 14) zone = 'entrance';

    if (zone !== this.zone) {
      this.zone = zone;
      const hints = {
        entrance: ['循着微光小径向前走', 'WASD / 摇杆 移动，Q/E 或左摇杆 转身'],
        mushroom: ['这里长着会发光的蘑菇', '用侧键采下它们'],
        flower: ['花朵会回应靠近的人，水洼会回应脚步', '走近花朵，或伸手触碰它'],
        tree: ['这棵古树还很精神', '按住扳机抓住树干摇一摇，能摇下古树叶'],
        gate: ['星盘沉睡着', '按住扳机拖动星盘，让光点对准金色刻痕'],
        portal: ['星门', this.world.portal.active
          ? '对准门洞按下扳机，前往湖心浮岛'
          : '完成祭坛献祭后，对准星门按下扳机即可传送'],
        lake: ['星之湖到了', !this.rodHeld
          ? '在岸边拿起钓竿，抛向湖面'
          : (this._isDesktop() ? '对湖面右键抛竿，右键空处或按 R 放下' : '扳机抛竿，松开侧键放下钓竿')],
        altar: ['星语祭坛', `把采集物放上祭坛（${this.collected}/${this.need}）`]
      };
      if (hints[zone]) {
        this.ui.hint(this._btn(hints[zone][0] + ' · ' + hints[zone][1]), 9);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  update(dt, t) {
    this._updateTweens(dt);
    this._updateFx(dt);
    this._updateHands(dt);
    this._updateDial(dt);
    this._updateFishing(dt, t);
    this._updateStones(dt);
    this._updateWaterSteps(dt);
    this._updateZones();

    // 摇树时树干轻轻晃动，摇完缓慢回正
    const trunk = this.world.ancientTree.trunk;
    if (trunk) {
      const k = this.shake.active ? Math.min(1, this.shake.amount / SHAKE_AMOUNT_NEED) : 0;
      if (k > 0) {
        trunk.rotation.z = Math.sin(t * 26) * 0.02 * k;
        trunk.rotation.x = Math.cos(t * 21) * 0.012 * k;
      } else if (trunk.rotation.z || trunk.rotation.x) {
        trunk.rotation.z *= 0.88;
        trunk.rotation.x *= 0.88;
        if (Math.abs(trunk.rotation.z) < 1e-3) trunk.rotation.z = 0;
        if (Math.abs(trunk.rotation.x) < 1e-3) trunk.rotation.x = 0;
      }
    }

    // 星光碎片：先从湖面飞到玩家面前，再悬停
    if (this.shard) {
      if (this.shardFly) {
        const f = this.shardFly;
        f.t += dt;
        const k = clamp(f.t / f.dur, 0, 1);
        const ease = k * k * (3 - 2 * k);
        const head = this.player.camera.getWorldPosition(new THREE.Vector3());
        const dir = this.player.camera.getWorldDirection(new THREE.Vector3());
        dir.y = 0;
        if (dir.lengthSq() < 1e-4) dir.set(0, 0, -1);
        dir.normalize();
        const to = head.clone().addScaledVector(dir, 1.05);
        to.y = head.y - 0.12;
        const p = f.from.clone().lerp(to, ease);
        p.y += Math.sin(k * Math.PI) * 1.2;
        this.shard.position.copy(p);
        if (k >= 1) {
          this.shardFly = null;
          this.shardBaseY = this.shard.position.y;
        }
      } else {
        this.shard.position.y = this.shardBaseY + Math.sin(t * 1.6) * 0.08;
      }
      this.shard.rotation.y += dt * 1.2;
    }
    this.throwRing.rotation.z += dt * 0.4;
    this.throwHalo.material.opacity = 0.25 + Math.sin(t * 2) * 0.1;

    // 钓竿持有时，右键 / 扳机抛竿；右键空处或钓竿本身可放下
    if (this.rodHeld) {
      const hand = this.player.activeHands[0];
      const castDown = hand && (hand.isXR ? hand.trigger : hand.alt);
      this.castCd = Math.max(0, this.castCd - dt);
      if (hand && castDown && !hand._rodCastLatch) {
        hand._rodCastLatch = true;
        const hoverId = this.hoverCfg && this.hoverCfg.id;
        if (this.fish.state === 'ready' && this.shard) {
          // 咬钩后这一下就是收线：不必精确瞄准碎片，避免钓竿卡在等待状态
          this._collectShard();
        } else if (hoverId === 'rod') {
          // 瞄着钓竿再按一次＝放下
          this._returnRod();
        } else if (this.castCd <= 0) {
          if (hand.isXR) {
            // 头显：松开侧键即可放下，扳机只负责抛竿
            if (!hoverId || hoverId === 'lake') this._castRod(hand);
          } else {
            const head = this.player.camera.getWorldPosition(new THREE.Vector3());
            const camDir = this.player.camera.getWorldDirection(new THREE.Vector3());
            const lake = LAYOUT.lake;
            const toLake = new THREE.Vector3(lake.x - head.x, 0, lake.z - head.z);
            const nearLake = toLake.length() <= lake.r + 9;
            toLake.normalize();
            // 面朝湖面且没有抬头看天，才算“对湖面抛竿”
            const facingLake = camDir.x * toLake.x + camDir.z * toLake.z > 0.65 && camDir.y < 0.25;
            const aimingLake = hoverId === 'lake' || (!hoverId && nearLake && facingLake);
            if (aimingLake) {
              this._castRod(hand);
            } else if (!hoverId && this.fish.state === 'idle') {
              // 桌面：对着空处右键＝放下钓竿
              this._returnRod();
            }
          }
        }
      }
      if (hand && !castDown) hand._rodCastLatch = false;
    }

    // 手持钓竿时，钓竿本身的悬停提示改为“放下”
    if (this.rodCfg) this.rodCfg.label = this.rodHeld ? '侧键 · 放下钓竿' : '侧键 · 拿起钓竿';

    // 祭坛收尾：星门随后开启
    if (this.portalTimer > 0) {
      this.portalTimer -= dt;
      if (this.portalTimer <= 0) {
        this.world.activatePortal();
        this.audio.unlock();
        this.ui.toast('星门亮起来了');
        this.ui.hint(this._btn('对准星门按下扳机，结束这段旅程'), 12);
      }
    }

    // 传送门触发：祭坛开启后，对准门体按下扳机（点击）传送
    if (this.portalCfg) {
      this.portalCfg.label = this.world.portal.active ? '扳机 · 进入星门' : '扳机 · 星门沉睡中';
    }

    // 结局后：头显内扣扳机重新开始（DOM 按钮在 XR 里不可见）
    if (this.ended && this.ui.endShown) {
      for (const h of this.player.activeHands) {
        const pressed = !!h.trigger;
        // 首帧只记录状态，避免结局时仍按着扳机导致立即重开
        if (h._endLatch === undefined) h._endLatch = pressed;
        if (this.player.xr && pressed && !h._endLatch) location.reload();
        h._endLatch = pressed;
      }
    }
  }

  _enterPortal() {
    this.ended = true;
    this.audio.chime();
    this.particles.burst(this.portalPos.clone().add(new THREE.Vector3(0, 2.3, 0)), 0xc7d8ff, 60, 2.4);
    this.player.teleportToPoint(LAYOUT.island.x, LAYOUT.island.z, LAYOUT.island.y);
    this.player.camera.rotation.x = -0.12;
    this.ui.message('星光已落满森林', '你听见了森林的呼吸。 · 体验结束', '终章', 20);
    this.ui.hint('《森境 · 星语森境》VR 交互体验', 20);
    this.particles.startStarRain();
    this.world.brighten(1.45);
    setTimeout(() => {
      this.ui.showEnd();
    }, 6000);
  }
}
