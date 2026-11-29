/**
 * interact.js —— 交互中枢：命中检测 / 悬停高亮 / 聚焦模式 / 信息卡 / 传送 / 导览
 *
 * 状态机（单房间展厅，状态简单但要"讲得清"）：
 *   EXPLORE ──点击作品──▶ FOCUS ──Esc/关闭──▶ EXPLORE
 *      │                    │
 *      └──点击地面──▶ (blink 0.12s) ──▶ EXPLORE
 *   FOCUS 期间：移动输入锁定、环境光压暗、卡片可交互、导览暂停
 */
import * as THREE from 'three';
import { SCULPTURE, PREFACE, EYE, ARTWORKS } from './config.js';
import { makeRadialTexture } from './assets.js';

const lerpAngle = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};
const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class Interaction {
  constructor(app) {
    this.app = app;
    this.world = app.world;
    this.player = app.player;
    this.camera = app.camera;
    this.card = app.card;
    this.ui = app.ui;
    this.audio = app.audio;
    this.telemetry = app.telemetry;

    this.mode = 'explore';
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 7.5;
    this.pointer = new THREE.Vector2(0, 0);
    this.pointerActive = false;
    this.dragging = false;
    this.dragMoved = 0;
    this.hoverHit = null;
    this.lastHoverKey = '';
    this.favorites = new Set();
    this.dolly = null;
    this.returnDolly = null;
    this.currentItem = null;
    this.currentIndex = 0;
    this.time = 0;
    // 卡片收起但仍在聚焦（纯净观画）：相机不动、环境回亮，只把信息卡藏起来
    this.cardHidden = false;
    this.cardArgs = null;
    // 硬门槛 11：注视停留（Shift+G）。dwellT 累计，dwellFired 防同一目标重复触发。
    this.dwellOn = false;
    this.dwellT = 0;
    this.dwellKey = '';
    this.dwellFired = '';
    this.dwellProgress = 0;
    this._gazeCenter = new THREE.Vector2(0, 0);

    this.guide = { active: false, index: 0, runs: 0 };
    this._buildGuideVisuals();

    // 雕塑适配成"展品"
    this.sculptureItem = null;
  }

  /* ================= 视觉辅助 ================= */
  _buildGuideVisuals() {
    this.beacon = new THREE.Group();
    this.beacon.visible = false;

    // 光柱用两片正交的"柔光片"代替圆柱：圆柱贴图在轮廓处会留下硬边，
    // 径向渐变贴图则天然淡出，从任何角度看都像一团光雾。
    const shaftTex = makeRadialTexture([
      [0, 'rgba(255,196,214,0.62)'],
      [0.35, 'rgba(255,176,201,0.26)'],
      [1, 'rgba(255,160,190,0)'],
    ]);
    this.beaconShafts = [];
    for (let i = 0; i < 2; i++) {
      const shaft = new THREE.Mesh(
        new THREE.PlaneGeometry(1.55, 2.55),
        new THREE.MeshBasicMaterial({
          map: shaftTex, transparent: true, opacity: 0.5, side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
        })
      );
      shaft.position.y = 1.27;
      shaft.rotation.y = i * Math.PI / 2;
      shaft.renderOrder = 2;
      this.beacon.add(shaft);
      this.beaconShafts.push(shaft);
    }

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.42, 40),
      new THREE.MeshBasicMaterial({
        color: 0xf2a2bc, transparent: true, opacity: 0.85, side: THREE.DoubleSide,
        depthWrite: false, toneMapped: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.012;
    this.beacon.add(ring);
    this.beaconRing = ring;

    // 地面光晕：加性光柱打在浅色墙面上几乎看不见，靠这层光晕把位置"钉"在地上
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.9),
      new THREE.MeshBasicMaterial({
        map: makeRadialTexture([[0, 'rgba(255,186,208,0.55)'], [0.42, 'rgba(255,172,198,0.22)'], [1, 'rgba(255,160,190,0)']]),
        transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending,
        depthWrite: false, toneMapped: false,
      })
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.006;
    glow.renderOrder = 2;
    this.beacon.add(glow);
    this.beaconGlow = glow;

    // 编号牌：光圈 + 数字，告诉观众"这是第几站"，比光柱更好读
    this.badgeCanvas = document.createElement('canvas');
    this.badgeCanvas.width = this.badgeCanvas.height = 256;
    this.badgeTex = new THREE.CanvasTexture(this.badgeCanvas);
    this.badgeTex.colorSpace = THREE.SRGBColorSpace;
    this.badgeTex.anisotropy = 4;
    const badge = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.badgeTex, transparent: true, depthWrite: false, toneMapped: false,
    }));
    badge.scale.setScalar(0.26);
    badge.position.y = 0.66;
    badge.renderOrder = 4;
    this.beacon.add(badge);
    this.beaconBadge = badge;

    this.app.scene.add(this.beacon);

    // 地面指向箭头
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.20);
    shape.lineTo(0.13, -0.06);
    shape.lineTo(0, 0.02);
    shape.lineTo(-0.13, -0.06);
    shape.closePath();
    const arrowGeo = new THREE.ShapeGeometry(shape);
    arrowGeo.rotateX(-Math.PI / 2);
    this.arrow = new THREE.Mesh(
      arrowGeo,
      new THREE.MeshBasicMaterial({ color: 0xc79a52, transparent: true, opacity: 0.62, depthWrite: false, toneMapped: false })
    );
    this.arrow.visible = false;
    this.arrow.renderOrder = 3;
    this.app.scene.add(this.arrow);
  }

  /* ================= 拾取 ================= */
  targets() {
    const list = this.world.pickables.slice();
    // 已叉掉的信息卡立刻退出拾取（淡出动画还剩几帧也不参与命中）
    if (this.card.visible && !this.cardHidden) list.push(this.card.pick);
    // VR 里的 3D 状态面板（DOM 在头显里看不见，读数和退出按钮都得在场景里）
    if (this.app.vrPanel && this.app.vrPanel.mesh.visible) list.push(this.app.vrPanel.mesh);
    return list;
  }

  /** 注视停留的目标身份：同一件作品只算一个目标，避免每帧重置计时 */
  _dwellKey(hit) {
    const p = hit.pick;
    if (p.type === 'artwork') return 'artwork:' + p.artwork.id;
    if (p.type === 'bench') return 'bench:' + (p.bench.pos || []).join(',');
    return p.type;
  }

  setDwell(on) {
    this.dwellOn = !!on;
    this.dwellT = 0;
    this.dwellKey = '';
    this.dwellFired = '';
    this.dwellProgress = 0;
  }

  pickFromRay(raycaster) {
    const hits = raycaster.intersectObjects(this.targets(), false);
    for (const h of hits) {
      if (h.object.userData.pick) {
        return {
          pick: h.object.userData.pick,
          object: h.object,
          point: h.point,
          distance: h.distance,
          uv: h.uv || null,
        };
      }
    }
    return null;
  }

  pickFloor(raycaster) {
    const hits = raycaster.intersectObject(this.world.floor, false);
    return hits.length ? hits[0] : null;
  }

  /* ================= 桌面指针 ================= */
  bindPointer(dom) {
    let downPos = null;
    let lastPos = null;
    let pointerDownTime = 0;

    dom.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      downPos = { x: e.clientX, y: e.clientY };
      lastPos = { x: e.clientX, y: e.clientY };
      this.dragMoved = 0;
      pointerDownTime = performance.now();
      this.pointerActive = true;
      this.setPointer(e);
    });

    dom.addEventListener('pointermove', e => {
      this.pointerActive = true;
      this.setPointer(e);
      if (downPos) {
        const dx = e.clientX - lastPos.x;
        const dy = e.clientY - lastPos.y;
        lastPos = { x: e.clientX, y: e.clientY };
        this.dragMoved += Math.abs(dx) + Math.abs(dy);
        if (this.dragMoved > 6) {
          if (!this.dragging) {
            this.dragging = true;
            dom.classList.add('dragging');
            this.ui.hideCrosshair(true);
          }
          if (this.mode === 'focus') this.closeFocus();
          else this.player.look(dx, dy);
        }
      }
    });

    const endDrag = () => {
      dom.classList.remove('dragging');
      this.ui.hideCrosshair(false);
    };

    window.addEventListener('pointerup', e => {
      if (e.button !== 0) return;
      if (!downPos) return;               // 不是在画布上按下的（例如点了 HUD 按钮）
      const wasDragging = this.dragging;
      const dt = performance.now() - pointerDownTime;
      this.dragging = false;
      endDrag();
      downPos = null;
      if (wasDragging) return;
      if (dt > 700) return;              // 长按不算点击
      if (!this.pointerActive) return;
      this.setPointer(e);
      this.click();
    });

    dom.addEventListener('pointerleave', () => { this.pointerActive = false; });
  }

  setPointer(e) {
    const r = this.app.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    this.pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  }

  click() {
    // 用"此刻"的指针位置重新发一条射线：避免用上一帧的旧射线（快速点击时会打偏）
    if (!this.app.xrActive) this.raycaster.setFromCamera(this.pointer, this.camera);
    if (this.mode === 'focus') {
      // 卡片优先
      const hit = this.pickFromRay(this.raycaster);
      if (hit && hit.pick.type === 'card') {
        this.cardAction(this.card.hitTest(hit.uv));
        return;
      }
      // 卡片已收起时点画作/装置/前言 → 重新展开信息卡（不退出聚焦）
      if (this.cardHidden && hit &&
          ['artwork', 'sculpture', 'preface'].includes(hit.pick.type)) {
        this.restoreCard();
        return;
      }
      // 点卡片外 → 关掉
      this.closeFocus();
      return;
    }
    const hit = this.pickFromRay(this.raycaster);
    if (hit) { this.act(hit); return; }
    const floor = this.pickFloor(this.raycaster);
    if (floor) this.tryTeleport(floor.point);
  }

  /* ================= 动作 ================= */
  act(hit) {
    if (!hit) return;
    const p = hit.pick;
    this.telemetry.interactions += 1;
    // VR 手柄：收起卡片后指向展品扣扳机 → 展开信息卡（与 PC 点画作一致）
    if (this.mode === 'focus' && this.cardHidden &&
        ['artwork', 'sculpture', 'preface'].includes(p.type)) {
      this.restoreCard();
      return;
    }
    switch (p.type) {
      case 'vrPanel': this.app.handleVRPanelHit(hit); break;
      case 'artwork': this.openFocus(p.artwork); break;
      case 'sculpture': this.openFocus(this.getSculptureItem()); break;
      case 'preface': this.openFocus(this.getPrefaceItem()); break;
      case 'bench':
        if (this.app.xrActive) { this.ui.toast('VR 中请直接走近长椅，坐下会遮挡视野'); break; }
        if (this.player.sitting) this.player.standUp();
        else {
          this.player.sitAt(p.bench);
          this.ui.toast('已坐下 · 点击长椅或按 S 起身');
          this.audio.chime('click');
        }
        break;
      case 'card': this.cardAction(this.card.hitTest(hit.uv)); break;
      case 'lamp': {
        const on = !this.world.lampOn;
        this.world.setLamp(on);
        this.audio.chime(on ? 'open' : 'click');
        this.ui.toast(on ? '吊灯已点亮 · 樱花落在光里' : '吊灯已熄灭 · 只剩射灯照着画');
        break;
      }
      default: break;
    }
  }

  cardAction(id) {
    if (!id) return;
    this.audio.chime('click');
    if (id === 'dismiss') this.dismissCard();
    else if (id === 'close') this.closeFocus();
    else if (id === 'prev') this.cycle(-1);
    else if (id === 'next') this.cycle(1);
    else if (id === 'fav') this.toggleFavorite();
  }

  /**
   * 叉掉信息卡：只把卡片收起来，聚焦机位 / 锁定 / 聚光全部保留，
   * 环境光回亮并撤掉暗角，让观众能无遮挡地看完整幅画。
   */
  dismissCard() {
    if (this.mode !== 'focus' || this.cardHidden) return;
    this.cardHidden = true;
    this.card.close();
    this.world.dimTarget = 0;
    this.app.onCardVisibility?.(false);
    this.ui.toast('信息卡已收起 · 按 I 或点右下角按钮可重新展开');
  }

  /** 重新展开当前作品的信息卡（相机停在原位，卡片按当前视角摆放） */
  restoreCard() {
    if (this.mode !== 'focus' || !this.cardHidden || !this.currentItem) return;
    this.cardHidden = false;
    const args = this.cardArgs;
    if (args) {
      this.camera.updateWorldMatrix(true, false);
      this.card.open(this.currentItem, this.camera, args.index, args.total, args.layout);
    }
    this.world.dimTarget = 1;
    this.audio.chime('open');
    this.app.onCardVisibility?.(true);
  }

  /** 供 HUD 按钮与 I 键调用：在聚焦时切换信息卡显隐 */
  toggleCard() {
    if (this.mode !== 'focus') return;
    if (this.cardHidden) this.restoreCard();
    else this.dismissCard();
  }

  /* ================= 聚焦 ================= */
  items() {
    return [...this.world.artworks, this.getSculptureItem()];
  }

  getSculptureItem() {
    if (!this.sculptureItem) {
      this.sculptureItem = {
        id: SCULPTURE.id,
        title: SCULPTURE.title,
        en: SCULPTURE.en,
        author: SCULPTURE.author,
        year: SCULPTURE.year,
        medium: SCULPTURE.medium,
        size: SCULPTURE.size,
        desc: SCULPTURE.desc,
        note: '它被放在动线的转角，是为了让你先听见脚步，再看见它。',
        isSculpture: true,
      };
    }
    const it = this.sculptureItem;
    const center = new THREE.Vector3(SCULPTURE.pos[0], 1.32, SCULPTURE.pos[2]);
    const dir = new THREE.Vector3(
      this.player.pos.x - center.x, 0, this.player.pos.z - center.z
    );
    if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
    dir.normalize();
    it.center = center;
    it.normal = dir;
    it.focusPos = center.clone().addScaledVector(dir, 1.55);
    it.focusPos.y = 0;
    it.favorite = this.favorites.has('S1');
    it.visited = this.visitedSculpture;
    return it;
  }

  getPrefaceItem() {
    if (!this.prefaceItem) {
      this.prefaceItem = {
        id: 'P',
        title: PREFACE.title,
        en: '',
        author: '策展 · 画中之境',
        year: PREFACE.date,
        medium: '',
        size: '',
        lines: PREFACE.lines,
        note: PREFACE.footer,
        isIntro: true,
        favorite: false,
      };
    }
    // 同装置条目：每次取用都按"当前站位"重算焦点，否则 focusPose 会拿到 undefined
    const it = this.prefaceItem;
    const g = this.world.preface && this.world.preface.group;
    const px = g ? g.position.x : 1.95;
    const pz = g ? g.position.z : 4.25;
    const center = new THREE.Vector3(px, 1.40, pz);
    const dir = new THREE.Vector3(
      this.player.pos.x - center.x, 0, this.player.pos.z - center.z
    );
    if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
    dir.normalize();
    it.center = center;
    it.normal = dir;
    it.focusPos = center.clone().addScaledVector(dir, 1.62);
    it.focusPos.y = 0;
    it.favorite = this.favorites.has('P');
    return this.prefaceItem;
  }

  focusPose(item) {
    const center = item.center;
    const fp = item.focusPos.clone();
    const dir = new THREE.Vector3(center.x - fp.x, 0, center.z - fp.z);
    if (dir.lengthSq() < 0.001) dir.set(0, 0, -1);
    dir.normalize();
    const yaw = Math.atan2(-dir.x, -dir.z);
    const dist = Math.hypot(center.x - fp.x, center.z - fp.z);
    const pitch = Math.atan2(center.y - EYE, Math.max(0.5, dist));
    return { pos: new THREE.Vector3(fp.x, 0, fp.z), yaw, pitch };
  }

  virtualCamera(item) {
    const pose = this.focusPose(item);
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(pose.pos.x, EYE, pose.pos.z);
    const target = item.center.clone();
    target.y = item.center.y;
    cam.lookAt(target);
    cam.updateMatrixWorld(true);
    return cam;
  }

  openFocus(item, { instant = false, silent = false } = {}) {
    this.cancelMotion();
    const items = this.items();
    let idx = items.findIndex(x => x.id === item.id);
    if (idx < 0) idx = 0;

    if (!silent) this.audio.chime('open');

    if (this.mode !== 'focus') {
      this.preFocus = {
        pos: this.player.pos.clone(),
        yaw: this.player.yaw,
        pitch: this.player.pitch,
      };
    } else if (this.dolly) {
      // 从上一件直接切过去：以当前姿态为起点
      this.preFocus = this.preFocus || { pos: this.player.pos.clone(), yaw: this.player.yaw, pitch: this.player.pitch };
    }

    this.mode = 'focus';
    this.player.locked = true;
    this.player.sitting = false;
    this.player.seatEye = EYE;
    this.currentItem = item;
    this.currentIndex = idx;

    // 序号只统计 23 幅画稿；水晶装置不计入编号
    const artTotal = this.world.artworks.length;
    const layout = item.isIntro ? 'intro' : 'item';
    this.cardArgs = { index: idx, total: item.isIntro ? items.length : artTotal, layout };
    // 若观众之前叉掉了信息卡，切换作品时继续保持"纯净观画"，不要又弹回来
    if (this.cardHidden) this.card.close();
    else this.card.open(item, this.app.xrActive ? this.camera : this.virtualCamera(item),
      this.cardArgs.index, this.cardArgs.total, layout);

    this.world.dimTarget = this.cardHidden ? 0 : 1;
    this.world.focusLight = item.isSculpture
      ? { kind: 'sculpture' }
      : item.isIntro
        ? { kind: 'preface' }
        : { kind: 'art', index: item.index };

    // 相机推移
    const pose = this.focusPose(item);
    if (instant || this.player.sitting) {
      this.player.pos.set(pose.pos.x, 0, pose.pos.z);
      if (!this.app.xrActive) {
        this.player.yaw = pose.yaw;
        this.player.pitch = pose.pitch;
      }
      this.player.syncRig();
      this.dolly = null;
    } else {
      this.dolly = {
        t: 0,
        from: {
          pos: this.player.pos.clone(),
          yaw: this.player.yaw,
          pitch: this.player.pitch,
        },
        to: pose,
      };
    }

    if (Array.isArray(this.world.artworks)) {
      this.world.artworks.forEach(a => { a.focused = a.id === item.id; });
    }
    item.visited = true;
    if (item.isSculpture) this.visitedSculpture = true;

    if (!item.isIntro) this.telemetry.openArtwork(item.id, idx);
    // 成就：第一幅 / 全部 23 幅（体验数据里的 goals，用于交叉验证完成度）
    if (!item.isIntro && this.telemetry.artworkStats.size === 1) {
      this.telemetry.goal('first_view', { id: item.id });
    }
    if (!item.isIntro && this.telemetry.artworkStats.size >= this.world.artworks.length) {
      this.telemetry.goal('all_viewed', { total: this.world.artworks.length });
    }
    this.ui.refreshList(this.world.artworks);
    this.ui.announce(
      `${item.title}，${item.author || ''} ${item.year || ''}。${item.desc || ''}`
    );
    this.advanceGuide(item);
    this.app.onEnterFocus && this.app.onEnterFocus(item);
  }

  closeFocus() {
    if (this.mode !== 'focus') return;
    this.audio.chime('close');
    this.card.close();
    this.cardHidden = false;             // 下次重新聚焦默认展开信息卡
    this.world.dimTarget = 0;
    this.world.focusLight = null;
    this.mode = 'explore';
    this.player.locked = false;
    this.telemetry.closeArtwork(this.currentItem && this.currentItem.id);
    if (this.world.artworks) this.world.artworks.forEach(a => { a.focused = false; });

    if (this.preFocus && !this.app.xrActive) {
      this.returnDolly = {
        t: 0,
        from: { pos: this.player.pos.clone(), yaw: this.player.yaw, pitch: this.player.pitch },
        to: this.preFocus,
      };
    } else if (this.preFocus && this.app.xrActive) {
      this.player.pos.set(this.preFocus.pos.x, 0, this.preFocus.pos.z);
      this.player.syncRig();
    }
    this.dolly = null;
    this.currentItem = null;
    this.ui.refreshList(this.world.artworks);
    this.app.onExitFocus && this.app.onExitFocus();
  }

  cycle(dir) {
    const items = this.items();
    const idx = (this.currentIndex + dir + items.length) % items.length;
    const next = items[idx];
    this.telemetry.closeArtwork(this.currentItem && this.currentItem.id);
    this.openFocus(next, { instant: true, silent: false });
  }

  toggleFavorite() {
    const item = this.currentItem;
    if (!item) return;
    if (this.favorites.has(item.id)) this.favorites.delete(item.id);
    else this.favorites.add(item.id);
    item.favorite = this.favorites.has(item.id);
    this.audio.chime(item.favorite ? 'favorite' : 'click');
    this.card.draw();
    this.telemetry.favorites = this.favorites;
    this.telemetry.event('favorite', { id: item.id, on: item.favorite });
    this.ui.refreshList(this.world.artworks);
    this.ui.toast(item.favorite ? `已收藏《${item.title}》` : `已取消收藏《${item.title}》`);
  }

  /* ================= 传送 / 坐下 ================= */
  tryTeleport(point) {
    const dist = Math.hypot(point.x - this.player.pos.x, point.z - this.player.pos.z);
    if (dist > 6.5) {
      this.ui.toast('超出单次传送范围（6.5 m），请分段传送');
      return;
    }
    if (dist < 0.25) return;
    this.audio.chime('teleport');
    this.telemetry.teleports += 1;
    this.telemetry.event('teleport', { x: +point.x.toFixed(2), z: +point.z.toFixed(2), dist: +dist.toFixed(2) });
    this.cancelMotion();
    this.player.teleportTo(new THREE.Vector3(point.x, 0, point.z));
  }

  /**
   * 位置有四个写入方：WASD、传送黑场、聚焦 dolly、退出 returnDolly。
   * 只要开始一次新的导航，就要把前一条缓动取消掉，否则两边同时写 player.pos，
   * 会出现"按了 1-8 却还在原地慢慢飘"的竞态。
   */
  cancelMotion() {
    this.dolly = null;
    this.returnDolly = null;
  }

  jumpToArtwork(i, { focus = true } = {}) {
    const art = this.world.artworks[i];
    if (!art) return;
    this.cancelMotion();
    const node = art.center.clone().addScaledVector(art.normal, 1.75);
    node.y = 0;
    this.audio.chime('teleport');
    this.telemetry.teleports += 1;
    this.player.teleportTo(node, {
      onArrive: () => {
        if (focus) {
          // 到位后自动转向作品
          const pose = this.focusPose(art);
          if (!this.app.xrActive) { this.player.yaw = pose.yaw; this.player.pitch = pose.pitch; }
          this.openFocus(art, { instant: true });
        }
      },
    });
    if (!focus) {
      const pose = this.focusPose(art);
      if (!this.app.xrActive) { this.player.yaw = pose.yaw; this.player.pitch = pose.pitch; }
    }
  }

  /* ================= 导览 ================= */
  toggleGuide() {
    this.guide.active = !this.guide.active;
    if (this.guide.active) {
      this.guide.runs += 1;
      this.telemetry.guideRuns = this.guide.runs;
      const idx = this.world.artworks.findIndex(a => !a.visited);
      this.guide.index = idx < 0 ? 0 : idx;
      this.ui.toast('导览已开启 · 地面光圈与编号标示下一站');
      this.telemetry.event('guide_start', { index: this.guide.index });
    } else {
      this.ui.toast('导览已结束');
      this.telemetry.event('guide_stop');
    }
    this.syncGuide();
    return this.guide.active;
  }

  advanceGuide(item) {
    if (!this.guide.active || !item || item.isIntro || item.isSculpture) return;
    const idx = this.world.artworks.findIndex(a => !a.visited);
    if (idx < 0) {
      this.ui.toast('二十三件作品都看完了 · 导览结束');
      this.guide.active = false;
      this.syncGuide();
      return;
    }
    this.guide.index = idx;
    this.syncGuide();
  }

  _drawBadge(n) {
    const c = this.badgeCanvas, ctx = c.getContext('2d');
    const S = c.width;
    ctx.clearRect(0, 0, S, S);
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, S * 0.40, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(21,20,15,0.86)';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(217,183,120,0.95)';
    ctx.stroke();
    ctx.fillStyle = '#f6f3ec';
    ctx.font = `600 ${Math.round(S * 0.44)}px "Songti SC", "SimSun", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(n), S / 2, S / 2 + S * 0.02);
    this.badgeTex.needsUpdate = true;
  }

  syncGuide() {
    this.world.artworks.forEach((a, i) => { a.guided = this.guide.active && i === this.guide.index; });
    const art = this.guide.active ? this.world.artworks[this.guide.index] : null;
    this.beacon.visible = !!art;
    this.arrow.visible = !!art && this.mode === 'explore';
    if (art) {
      const p = art.center.clone().addScaledVector(art.normal, 1.55);
      this.beacon.position.set(p.x, 0, p.z);
      this.guideTarget = art;
      this._drawBadge(this.guide.index + 1);
    } else {
      this.guideTarget = null;
    }
    this.ui.setGuideLabel(this.guide.active, this.guide.index, this.world.artworks.length);
  }

  /* ================= 每帧 ================= */
  update(dt, externalHit) {
    this.time += dt;
    const camPos = new THREE.Vector3();
    this.camera.getWorldPosition(camPos);

    // 相机推移（聚焦 / 返回）
    if (this.dolly) {
      this.dolly.t = Math.min(1, this.dolly.t + dt / 0.55);
      const e = easeInOut(this.dolly.t);
      this.player.pos.lerpVectors(this.dolly.from.pos, this.dolly.to.pos, e);
      if (!this.app.xrActive) {
        this.player.yaw = lerpAngle(this.dolly.from.yaw, this.dolly.to.yaw, e);
        this.player.pitch = this.dolly.from.pitch + (this.dolly.to.pitch - this.dolly.from.pitch) * e;
      }
      this.player.syncRig();
      if (this.dolly.t >= 1) this.dolly = null;
    }
    if (this.returnDolly) {
      this.returnDolly.t = Math.min(1, this.returnDolly.t + dt / 0.45);
      const e = easeInOut(this.returnDolly.t);
      this.player.pos.lerpVectors(this.returnDolly.from.pos, this.returnDolly.to.pos, e);
      if (!this.app.xrActive) {
        this.player.yaw = lerpAngle(this.returnDolly.from.yaw, this.returnDolly.to.yaw, e);
        this.player.pitch = this.returnDolly.from.pitch + (this.returnDolly.to.pitch - this.returnDolly.from.pitch) * e;
      }
      this.player.syncRig();
      if (this.returnDolly.t >= 1) this.returnDolly = null;
    }

    // 命中
    let hit = externalHit;
    this.hoverHit = hit === undefined ? null : hit;

    // 硬门槛 11：注视停留 —— 用相机中心射线，头和眼睛不动、手也不用动
    if (this.dwellOn) {
      this.raycaster.setFromCamera(this._gazeCenter, this.camera);
      const gaze = this.pickFromRay(this.raycaster);
      hit = gaze;
      if (gaze) {
        const key = this._dwellKey(gaze);
        if (key !== this.dwellKey) {
          this.dwellKey = key;
          this.dwellT = 0;
          this.dwellFired = '';
        } else if (key !== this.dwellFired && gaze.pick.type !== 'card') {
          this.dwellT += dt;
          if (this.dwellT >= 1.2) {
            this.dwellFired = key;
            this.dwellT = 0;
            this.act(gaze);
          }
        }
        this.dwellProgress = gaze.pick.type === 'card' ? 0 : Math.min(1, this.dwellT / 1.2);
      } else {
        this.dwellT = 0; this.dwellKey = ''; this.dwellFired = ''; this.dwellProgress = 0;
      }
    } else {
      this.dwellProgress = 0;
    }

    if (hit === undefined) {
      if (this.app.xrActive) hit = null;
      else if (this.pointerActive && !this.dragging) {
        this.raycaster.setFromCamera(this.pointer, this.camera);
        hit = this.pickFromRay(this.raycaster);
      } else hit = null;
    }

    // 悬停高亮
    const artHover = hit && hit.pick.type === 'artwork' ? hit.pick.artwork : null;
    this.world.artworks.forEach(a => {
      a.hover = a === artHover ? 1 : 0;
      if (a.label) {
        const active = a === artHover || (this.mode === 'explore' && a.proximity > 0.55);
        // 展签是单层 Mesh（material 直接挂在 mesh 上）；兼容旧的多层面板结构
        const lm = (a.label.userData && a.label.userData.face && a.label.userData.face.material)
          || a.label.material;
        if (lm) lm.opacity = active ? 1 : 0.86;
      }
    });

    // 卡片悬停
    if (this.card.visible && !this.cardHidden) {
      this.card.hoverAt(hit && hit.pick.type === 'card' ? hit.uv : null);
    }

    // 接近提示（近距高亮）
    let near = null, nearD = 99;
    for (const a of this.world.artworks) {
      const toCam = new THREE.Vector3().subVectors(camPos, a.center);
      const facing = toCam.dot(a.normal) > 0;
      const d = toCam.length();
      if (facing && d < 3.2) {
        const p = Math.max(0, Math.min(1, (3.2 - d) / 1.4));
        a.proximity = p;
        if (d < nearD) { nearD = d; near = a; }
      } else {
        a.proximity = 0;
      }
    }
    this.nearArtwork = near;

    // 准星与提示
    const hoverType = hit ? hit.pick.type : null;
    const isInteractive = hoverType === 'artwork' || hoverType === 'sculpture' ||
      hoverType === 'bench' || hoverType === 'preface' || hoverType === 'card' ||
      hoverType === 'lamp' || hoverType === 'vrPanel';
    this.ui.setCrosshair(isInteractive);
    this.ui.setDwellProgress(this.dwellProgress);

    if (this.mode === 'focus') {
      if (this.cardHidden) this.ui.setHint(['I'], '展开信息卡 · 或直接点画作 · Esc 退出');
      else this.ui.setHint(['I'], '收起信息卡看完整画作 · Esc 退出聚焦');
    } else if (hoverType === 'artwork') {
      this.ui.setHint(['E'], `查看《${hit.pick.artwork.title}》 · 聚焦模式`);
    } else if (hoverType === 'sculpture') {
      this.ui.setHint(['E'], '查看《心愿》· 粉色水晶装置');
    } else if (hoverType === 'preface') {
      this.ui.setHint(['E'], '阅读展览前言');
    } else if (hoverType === 'bench') {
      this.ui.setHint(['S'], this.player.sitting ? '起身' : '坐下休息');
    } else if (hoverType === 'lamp') {
      this.ui.setHint(['E'], this.world.lampOn ? '吊灯 · 点击关灯' : '吊灯 · 点击开灯');
    } else if (hoverType === 'card') {
      this.ui.setHint([], '点按卡片按钮');
    } else if (near && near.proximity > 0.15) {
      this.ui.setHint(['E'], `《${near.title}》· ${nearD.toFixed(1)} m · 可聚焦细看`);
    } else if (this.guide.active && this.guideTarget) {
      this.ui.setHint(['G'], `导览 ${this.guide.index + 1}/${this.world.artworks.length} · 前往《${this.guideTarget.title}》`);
    } else {
      this.ui.setHint([], '拖拽转身 · WASD 行走 · 点击地面瞬移');
    }

    // 悬停音
    const key = hit ? `${hoverType}:${hit.pick.artwork ? hit.pick.artwork.id : ''}` : '';
    if (key !== this.lastHoverKey) {
      if (isInteractive && key) this.audio.chime('hover');
      this.lastHoverKey = key;
    }

    // 导览视觉
    if (this.beacon.visible) {
      const s = 1 + Math.sin(this.time * 2.2) * 0.05;
      this.beaconRing.scale.setScalar(s);
      const sh = 0.42 + Math.sin(this.time * 1.7) * 0.1;
      this.beaconShafts.forEach(m => { m.material.opacity = sh; });
      this.beaconGlow.material.opacity = 0.78 + Math.sin(this.time * 1.7 + 0.6) * 0.18;
      if (this.arrow.visible && this.guideTarget) {
        const t = this.guideTarget.center.clone();
        const dx = t.x - this.player.pos.x;
        const dz = t.z - this.player.pos.z;
        const ang = Math.atan2(dz, dx);
        this.arrow.position.set(
          this.player.pos.x + Math.cos(ang) * 1.05,
          0.014,
          this.player.pos.z + Math.sin(ang) * 1.05
        );
        this.arrow.rotation.y = Math.atan2(-Math.cos(ang), -Math.sin(ang));
        this.arrow.material.opacity = 0.42 + Math.sin(this.time * 3) * 0.16;
      }
    }

    this.card.update(dt);
    this.telemetry.distance = this.player.distanceWalked || 0;
  }

  /* ================= 供 main 调用 ================= */
  setMode(m) { this.mode = m; }

  reset() {
    if (this.mode === 'focus') this.closeFocus();
    this.player.standUp();
    this.player.teleportTo(new THREE.Vector3(0, 0, 4.95), { instant: true });
    this.player.yaw = 0;
    this.player.pitch = 0;
    this.player.syncRig();
    this.ui.toast('已回到入口');
  }
}
