import * as THREE from 'three';
import { WorldPanel, makeLabelSprite, makeProgressRing, makeSignMesh } from './ui.js';
import { sfx, speak, stopSpeaking } from './audio.js';
import { BOOK_PAGES } from './models.js';

export const TASKS = [
  { id: 'inspect', name: '手持观察罗盘' },
  { id: 'ding', name: '点击播放青铜礼器动画' },
  { id: 'book', name: '触碰翻阅古籍' },
  { id: 'mirror', name: '握住旋转古镜' },
  { id: 'light', name: '切换展厅灯光' },
  { id: 'guide', name: '走入区域聆听讲解' },
  { id: 'case', name: '凝视展柜查询信息' },
  { id: 'bells', name: '敲击编钟聆听古乐' },
  { id: 'jade', name: '转动鉴赏玉璧' },
  { id: 'vase', name: '叩击龙形彩釉壶' },
  { id: 'scroll', name: '展开画轴观画' },
  { id: 'seal', name: '钤印留念' },
  { id: 'censer', name: '焚香静气' },
  { id: 'teleport', name: '传送至另一展区' },
  { id: 'exit', name: '结束参观退出' },
];

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e1 = new THREE.Euler();

export class InteractionSystem {
  constructor({ scene, camera, player, renderer, world, callbacks = {} }) {
    this.scene = scene;
    this.camera = camera;
    this.player = player;
    this.renderer = renderer;
    this.world = world;
    this.props = world.props;
    this.callbacks = callbacks;

    this.enabled = false;
    this.xr = false;
    this.time = 0;
    this.progress = new Set();
    this.items = [];
    this.rayRoots = [];
    this.controllers = [];
    this.held = null;
    this.tweens = [];
    this.ended = false;
    this.restartArmed = false;
    this.pageAnims = [];
    this.bellAnims = [];
    this.struckBells = new Set();
    this.melody = null;
    this.jadeSpin = null;
    this.vaseWobble = null;
    this.scrollAnim = null;
    this.smokeOn = false;
    this.bookIndex = 0;
    this.contactCooldown = 0;
    this.dingAnim = null;
    this.guideTalking = 0;
    this.guideCool = 0;
    this.caseGaze = 0;
    this.caseLocked = false;
    this.caseShownAt = -99;
    this.turnCooldown = 0;
    this.lastSelectAt = 0;

    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 6;

    this.infoPanel = new WorldPanel({ width: 1.3, height: 0.8125, closable: true });
    this.subPanel = new WorldPanel({ width: 1.18, height: 0.354, canvasW: 1024, canvasH: 307, closable: true });
    this.endPanel = new WorldPanel({ width: 1.62, height: 1.0125, canvasW: 1024, canvasH: 640 });
    // 结束面板下方：退出 VR / 返回首页 按钮
    this.quitButton = makeSignMesh('退出 VR · 返回首页', '', { width: 0.92, height: 0.26 });
    this.quitButton.position.set(0, -0.71, 0.02);
    this.quitButton.renderOrder = 32;
    this.quitButton.material.depthTest = false;
    this.endPanel.mesh.add(this.quitButton);
    scene.add(this.infoPanel.mesh, this.subPanel.mesh, this.endPanel.mesh);

    this.label = makeLabelSprite('交互');
    scene.add(this.label);
    const ring = makeProgressRing();
    this.gazeRing = ring.sprite;
    this.setGaze = ring.set;
    scene.add(this.gazeRing);

    const fadeMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.fadeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 12), fadeMat);
    this.fadeMesh.renderOrder = 999;
    this.fadeMesh.frustumCulled = false;
    this.fadeMesh.visible = false;
    scene.add(this.fadeMesh);
    this.fade = { value: 0, phase: 'idle', onMid: null };

    this.compassHome = this.props.compass.position.clone();
    this.compassHomeQ = this.props.compass.quaternion.clone();
    this.mirrorHome = this.props.mirror.position.clone();
    this.mirrorHomeQ = this.props.mirror.quaternion.clone();
    this.sealHome = this.props.seal.position.clone();
    this.sealHomeQ = this.props.seal.quaternion.clone();
    this.bookPoint = this.props.book.position.clone().add(new THREE.Vector3(0, 0.1, 0));
    this.casePoint = new THREE.Vector3(5.5, 2.72, -3.5);
    this.hoverItem = null;

    this.setupControllers();
    this.setupInteractables();
  }

  /* ------------------------------- 交互物品注册 ------------------------------ */

  addItem(cfg) {
    const item = {
      id: cfg.id,
      type: cfg.type || 'click',
      label: cfg.label || '',
      root: cfg.root,
      dwell: cfg.dwell || 2,
      onSelect: cfg.onSelect,
      onGrab: cfg.onGrab,
      onRelease: cfg.onRelease,
      onHover: cfg.onHover,
      onHoverEnd: cfg.onHoverEnd,
      grabScale: cfg.grabScale ?? 1,
      home: {
        position: cfg.root.position.clone(),
        quaternion: cfg.root.quaternion.clone(),
        scale: cfg.root.scale.clone(),
      },
    };
    cfg.root.userData.__it = item;
    this.items.push(item);
    this.rayRoots.push(cfg.root);
    return item;
  }

  setupInteractables() {
    const P = this.props;

    // 1 罗盘抓取
    this.addItem({
      id: 'inspect',
      type: 'grab',
      label: '扳机抓取 · 手持观察罗盘',
      grabScale: 0.5,
      root: P.compass,
      onGrab: () => {
        sfx.grab();
        this.mark('inspect');
        this.toast('已拿起仿古罗盘，可翻转观察细节');
      },
    });

    // 2 青铜礼器
    this.addItem({
      id: 'ding',
      type: 'click',
      label: '扣动扳机 · 播放文物动画',
      root: P.ding,
      onSelect: () => {
        sfx.chime();
        this.dingAnim = { t: 0, dur: 5.2 };
        this.showInfo(
          '青铜礼器 · 兽钮方鼎',
          [
            '年代：商周时期，青铜文明的代表器物。',
            '器形：方腹四足，口沿立双耳，盖顶设兽钮。',
            '纹饰：通体饰兽面纹与云雷纹，铸工厚重。',
            '此刻器物缓缓升起并旋转，便于多角度观察。',
          ],
          '点击展品 · 已播放展示动画'
        );
        speak('青铜礼器，商周时期的重要礼器。方腹四足，口沿立双耳，盖顶设兽钮。通体装饰兽面纹与云雷纹，铸工厚重，是身份与礼制的象征。');
        this.mark('ding');
        this.toast('青铜礼器展示动画播放中');
      },
    });

    // 3 古籍翻阅（射线点击 / 手柄触碰）
    this.addItem({
      id: 'book',
      type: 'click',
      label: '触碰书页 · 自动翻页',
      root: P.book,
      onSelect: () => this.flipBook(),
    });

    // 4 古镜旋转
    this.addItem({
      id: 'mirror',
      type: 'grab',
      label: '握住古镜 · 自由旋转观察',
      grabScale: 0.55,
      root: P.mirror,
      onGrab: () => {
        sfx.grab();
        this.mark('mirror');
        this.toast('握住古镜，转动手腕或推动摇杆观察纹饰');
      },
    });

    // 5 灯光控制面板
    for (const btn of P.panelButtons) {
      this.addItem({
        id: 'light',
        type: 'click',
        label: `按下按钮 · ${btn.label}模式`,
        root: btn.mesh,
        onSelect: () => {
          this.world.lights.setMode(btn.mode);
          P.panel.userData.setModeLabel(btn.mode);
          sfx.light();
          this.mark('light');
          this.showInfo(
            '展厅灯光控制',
            [
              btn.mode === 'normal'
                ? '已切换为「常规参观模式」：整体照明柔和，适合自由漫步观展。'
                : '已切换为「重点展品打光模式」：环境光降低，展品射灯增强，文物细节更突出。',
              '再次按下另一枚按钮，可随时切换两种氛围。',
            ],
            '实体按钮交互 · 灯光模式切换'
          );
          this.toast(btn.mode === 'normal' ? '灯光：常规参观模式' : '灯光：重点展品打光');
        },
      });
    }

    // 6 讲解员区域（zone 由 update 检测，无需射线）
    // 7 展柜凝视
    this.addItem({
      id: 'case',
      type: 'gaze',
      label: '凝视展柜 2 秒 · 查询展品信息',
      dwell: 2,
      root: P.displayCase,
      onSelect: () => this.showCaseInfo(),
    });

    // 8 编钟敲击（五口钟，音高各不相同）
    const bellNames = ['大钟 · 黄钟', '大钟 · 太簇', '中钟 · 姑洗', '小钟 · 蕤宾', '小钟 · 夷则'];
    P.bells.forEach((bell, i) => {
      this.addItem({
        id: 'bells',
        type: 'click',
        label: `敲击编钟 · ${bellNames[i]}`,
        root: bell,
        onSelect: () => this.strikeBell(i),
      });
    });

    // 9 玉璧 · 旋转鉴赏
    this.addItem({
      id: 'jade',
      type: 'click',
      label: '点击玉璧 · 旋转鉴赏',
      root: P.jade,
      onSelect: () => this.spinJade(),
    });

    // 10 龙形彩釉壶 · 叩击听音
    this.addItem({
      id: 'vase',
      type: 'click',
      label: '轻叩彩釉壶 · 倾听清音',
      root: P.vase,
      onSelect: () => this.ringVase(),
    });

    // 11 画轴 · 展开观画
    this.addItem({
      id: 'scroll',
      type: 'click',
      label: '点击画轴 · 展卷观画',
      root: P.scroll,
      onSelect: () => this.toggleScroll(),
    });

    // 12 玉印 · 抓取后落印
    this.addItem({
      id: 'seal',
      type: 'grab',
      label: '抓取玉印 · 移到宣纸上方松手',
      grabScale: 0.9,
      root: P.seal,
      onGrab: () => {
        sfx.grab();
        this.toast('已拿起玉印，移到宣纸上方松手即可钤印');
      },
    });

    // 13 香炉 · 焚香静气
    this.addItem({
      id: 'censer',
      type: 'click',
      label: '点击香炉 · 焚香静气',
      root: P.censer,
      onSelect: () => this.lightIncense(),
    });

    // 14 传送点
    this.addItem({
      id: 'teleport',
      type: 'click',
      label: '点击传送 · 前往玉器书画馆',
      root: P.padA,
      onSelect: () => this.teleport(new THREE.Vector3(30.5, 0, 4.4), '玉器 · 书画馆'),
    });
    this.addItem({
      id: 'teleport',
      type: 'click',
      label: '点击传送 · 返回青铜器馆',
      root: P.padB,
      onSelect: () => this.teleport(new THREE.Vector3(9.6, 0, 6.4), '青铜器主展厅'),
    });

    // 15 出口控制台
    this.addItem({
      id: 'exit',
      type: 'click',
      label: '点击控制台 · 结束参观',
      root: P.exitConsole,
      onSelect: () => this.finishTour(),
    });
  }

  /* --------------------------------- 控制器 -------------------------------- */

  setupControllers() {
    for (let i = 0; i < 2; i++) {
      const c = this.renderer.xr.getController(i);
      c.userData.index = i;

      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, -1),
      ]);
      const line = new THREE.Line(
        lineGeo,
        new THREE.LineBasicMaterial({
          color: 0x7fe7ff,
          transparent: true,
          opacity: 0.75,
          toneMapped: false,
        })
      );
      line.scale.z = 4;
      line.name = 'rayLine';
      c.add(line);

      const tip = new THREE.Mesh(
        new THREE.SphereGeometry(0.014, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0x9ef2ff, toneMapped: false })
      );
      tip.position.z = -4;
      tip.name = 'rayTip';
      c.add(tip);

      c.addEventListener('selectstart', () => this.onSelectStart(c));
      c.addEventListener('selectend', () => this.onSelectEnd(c));
      c.addEventListener('connected', (e) => {
        c.userData.gamepad = e.data.gamepad || null;
        c.userData.handedness = e.data.handedness;
      });
      c.addEventListener('disconnected', () => {
        c.userData.gamepad = null;
      });

      this.player.add(c);
      this.controllers.push(c);

      const grip = this.renderer.xr.getControllerGrip(i);
      grip.add(this.createGripModel(i));
      this.player.add(grip);
    }
  }

  createGripModel(index) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.032, 0.085, 4, 10),
      new THREE.MeshStandardMaterial({ color: 0x232a30, roughness: 0.5, metalness: 0.5 })
    );
    body.rotation.x = Math.PI / 2;
    body.position.z = -0.02;
    g.add(body);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.028, 0.006, 6, 20),
      new THREE.MeshStandardMaterial({
        color: 0x0c2b33,
        emissive: index === 0 ? 0x53d3e8 : 0x8fe9ff,
        emissiveIntensity: 1.6,
        toneMapped: false,
      })
    );
    ring.position.z = -0.075;
    g.add(ring);
    return g;
  }

  /* --------------------------------- 选择逻辑 ------------------------------- */

  getControllerRay(c, origin, direction) {
    c.getWorldPosition(origin);
    c.getWorldQuaternion(_q1);
    direction.set(0, 0, -1).applyQuaternion(_q1).normalize();
  }

  raycastItem(origin, direction, far = 6) {
    this.raycaster.set(origin, direction);
    this.raycaster.far = far;
    const hits = this.raycaster.intersectObjects(this.rayRoots, true);
    for (const hit of hits) {
      let o = hit.object;
      while (o) {
        if (o.userData && o.userData.__it) {
          return { item: o.userData.__it, hit };
        }
        o = o.parent;
      }
    }
    return null;
  }

  onSelectStart(controller) {
    if (!this.enabled) return;
    if (this.ended) {
      this.getControllerRay(controller, _v1, _v2);
      this.raycaster.set(_v1, _v2);
      this.raycaster.far = 6;
      if (this.hitQuitButton()) {
        this.quitExperience();
        return;
      }
      if (this.restartArmed) this.restart();
      return;
    }
    if (this.held) {
      this.releaseHeld();
      return;
    }
    this.getControllerRay(controller, _v1, _v2);
    // 面板右上角 × ：优先于文物拾取
    if (this.hitPanelCloseAt(_v1, _v2)) {
      this.dismissPanel();
      return;
    }
    const found = this.raycastItem(_v1, _v2, 6);
    if (!found) return;
    this.activate(found.item, controller, found.hit.point);
  }

  onSelectEnd(controller) {
    if (!this.enabled) return;
    if (this.held && this.held.controller === controller) {
      this.releaseHeld();
    }
  }

  activate(item, controller, point) {
    if (!item) return;
    if (item.type === 'grab') {
      if (this.held) this.releaseHeld();
      this.startGrab(item, controller);
      return;
    }
    if (item.onSelect) item.onSelect();
    sfx.click();
    if (point) {
      this.label.position.copy(point).add(new THREE.Vector3(0, 0.12, 0));
    }
  }

  /* --------------------------------- 抓取逻辑 ------------------------------- */

  startGrab(item, controller) {
    const obj = item.root;
    obj.updateMatrixWorld(true);
    const q = _q1.identity();
    if (controller) controller.getWorldQuaternion(q);
    else this.camera.getWorldQuaternion(q);

    const objQ = obj.quaternion.clone();
    const offsetQ = q.clone().invert().multiply(objQ);

    this.held = {
      item,
      obj,
      controller: controller || null,
      desktop: !controller,
      offsetQ,
      localRot: new THREE.Quaternion(),
      baseScale: obj.scale.x,
      scaleTarget: item.grabScale,
      home: {
        position: obj.position.clone(),
        quaternion: objQ.clone(),
        scale: obj.scale.clone(),
      },
    };
    item.home.position.copy(obj.position);
    item.home.quaternion.copy(objQ);
    item.home.scale.copy(obj.scale);

    if (item.onGrab) item.onGrab();
  }

  updateHeld(dt) {
    const h = this.held;
    if (!h) return;

    if (h.controller) {
      this.getControllerRay(h.controller, _v1, _v2);
      _v1.addScaledVector(_v2, 0.2);
      _q2.copy(_q1);
      const gp = h.controller.userData.gamepad;
      if (gp && gp.axes && gp.axes.length >= 2) {
        const ax = Math.abs(gp.axes[2] || 0) > 0.12 ? gp.axes[2] : gp.axes[0] || 0;
        const ay = Math.abs(gp.axes[3] || 0) > 0.12 ? gp.axes[3] : gp.axes[1] || 0;
        if (Math.abs(ax) > 0.12 || Math.abs(ay) > 0.12) {
          _e1.set(ay * dt * 1.8, ax * dt * 1.8, 0, 'XYZ');
          h.localRot.multiply(_q1.setFromEuler(_e1));
        }
      }
    } else {
      this.camera.getWorldPosition(_v1);
      this.camera.getWorldQuaternion(_q2);
      _v1.addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(_q2), 0.52);
      _v1.y -= 0.1;
    }

    h.obj.position.lerp(_v1, Math.min(1, dt * 16));
    const targetQ = _q2.clone().multiply(h.offsetQ).multiply(h.localRot);
    h.obj.quaternion.slerp(targetQ, Math.min(1, dt * 12));

    const s = h.obj.scale.x + (h.scaleTarget - h.obj.scale.x) * Math.min(1, dt * 10);
    h.obj.scale.setScalar(s);
  }

  releaseHeld() {
    const h = this.held;
    if (!h) return;
    this.held = null;

    if (h.item.id === 'seal') this.tryStamp(h.obj);

    // 松手后回到展台
    this.startTween(h.obj, h.home.position, h.home.quaternion, 0.55, h.baseScale);
    sfx.release();
    if (h.item.onRelease) h.item.onRelease();
  }

  startTween(obj, toPos, toQuat, dur, toScale = obj.scale.x) {
    this.tweens = this.tweens.filter((t) => t.obj !== obj);
    this.tweens.push({
      obj,
      fromPos: obj.position.clone(),
      toPos: toPos.clone(),
      fromQuat: obj.quaternion.clone(),
      toQuat: toQuat.clone(),
      fromScale: obj.scale.x,
      toScale,
      t: 0,
      dur,
    });
  }

  updateTweens(dt) {
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      tw.t += dt;
      const p = Math.min(1, tw.t / tw.dur);
      const e = 1 - Math.pow(1 - p, 3);
      tw.obj.position.lerpVectors(tw.fromPos, tw.toPos, e);
      tw.obj.quaternion.slerpQuaternions(tw.fromQuat, tw.toQuat, e);
      tw.obj.scale.setScalar(tw.fromScale + (tw.toScale - tw.fromScale) * e);
      if (p >= 1) this.tweens.splice(i, 1);
    }
  }

  /* --------------------------------- 面板逻辑 ------------------------------- */

  /* ------------------------------ 面板关闭按钮 ------------------------------ */

  panelCloseTargets() {
    const targets = [];
    if (this.infoPanel.closable && this.infoPanel.opacity > 0.2) targets.push(this.infoPanel.closeHit);
    if (this.subPanel.closable && this.subPanel.opacity > 0.2) targets.push(this.subPanel.closeHit);
    return targets;
  }

  hitPanelClose() {
    const targets = this.panelCloseTargets();
    if (!targets.length) return false;
    const prevFar = this.raycaster.far;
    this.raycaster.far = Math.max(prevFar, 4);
    const hit = this.raycaster.intersectObjects(targets, false).length > 0;
    this.raycaster.far = prevFar;
    return hit;
  }

  hitPanelCloseAt(origin, dir) {
    const targets = this.panelCloseTargets();
    if (!targets.length) return false;
    this.raycaster.set(origin, dir);
    this.raycaster.far = 5;
    return this.raycaster.intersectObjects(targets, false).length > 0;
  }

  // 结束面板上的「退出 VR · 返回首页」按钮命中检测（调用前需已设置 raycaster）
  hitQuitButton() {
    if (!this.ended || this.endPanel.opacity < 0.2) return false;
    return this.raycaster.intersectObject(this.quitButton, false).length > 0;
  }

  quitExperience() {
    stopSpeaking();
    sfx.click();
    const session = this.renderer.xr.getSession();
    if (session) session.end();
    else window.location.reload();
  }

  dismissPanel() {
    this.infoPanel.hide();
    this.subPanel.hide();
    stopSpeaking();
    sfx.click();
  }

  showInfo(title, lines, footer = '', duration = 11) {
    this.infoPanel.setContent({ title, lines, footer });
    this.infoPanel.show({ follow: true, autoHideAt: this.time + duration });
  }

  showCaseInfo() {
    if (this.time - this.caseShownAt < 1.2) return;
    this.caseShownAt = this.time;
    this.mark('case');
    sfx.chime();
    this.infoPanel.setContent({
      title: '展柜文物 · 青花缠枝莲纹盘',
      lines: [
        '年代：明代景德镇窑，青花瓷的代表器类。',
        '纹样：盘心绘缠枝莲纹，口沿内外饰莲瓣与弦纹。',
        '工艺：以钴料在素胎上绘纹，罩透明釉后高温一次烧成。',
        '釉色莹润，青花发色沉稳，为外销与御用兼备的名品。',
      ],
      footer: '凝视展柜 2 秒 · 自动弹出信息',
    });
    this.infoPanel.show({ follow: true, autoHideAt: this.time + 12 });
    speak('展柜中的青花盘为明代景德镇窑烧制。盘心绘缠枝莲纹，口沿内外装饰莲瓣与弦纹。工匠以钴料在素胎上绘纹，罩透明釉后高温一次烧成，釉色莹润，青花发色沉稳。');
    this.toast('凝视查询：展柜文物信息已弹出');
  }

  /* --------------------------------- 古籍交互 ------------------------------- */

  flipBook() {
    if (this.contactCooldown > 0) return;
    this.contactCooldown = 0.55;

    const pages = this.props.bookPages;
    if (this.bookIndex >= pages.length) {
      pages.forEach((p) => (p.rotation.z = 0));
      this.bookIndex = 0;
    }
    const pivot = pages[this.bookIndex];
    if (pivot) {
      this.pageAnims.push({ pivot, t: 0 });
      this.bookIndex++;
    }
    sfx.flip();
    this.mark('book');

    const page = BOOK_PAGES[Math.min(this.bookIndex, BOOK_PAGES.length - 1)] || BOOK_PAGES[0];
    this.showInfo(
      `古籍 · ${page.title}`,
      [...page.lines, '', `第 ${Math.min(this.bookIndex + 1, BOOK_PAGES.length)} 页 / 共 ${BOOK_PAGES.length} 页`],
      '手柄触碰书页 · 自动翻页',
      9
    );
    this.toast('古籍翻页，同步更新图文资料');
  }

  updateBook(dt) {
    for (let i = this.pageAnims.length - 1; i >= 0; i--) {
      const a = this.pageAnims[i];
      a.t += dt;
      const p = Math.min(1, a.t / 0.6);
      a.pivot.rotation.z = p * Math.PI;
      if (p >= 1) this.pageAnims.splice(i, 1);
    }
    if (this.contactCooldown > 0) this.contactCooldown -= dt;

    // 手柄触碰书页
    for (const c of this.controllers) {
      if (!c.userData.gamepad) continue;
      c.getWorldPosition(_v1);
      if (_v1.distanceTo(this.bookPoint) < 0.3) {
        this.flipBook();
        break;
      }
    }
  }

  /* --------------------------------- 讲解员 --------------------------------- */

  startGuide() {
    this.guideTalking = 12;
    this.guideCool = 20;
    this.mark('guide');
    sfx.chime();
    this.subPanel.setContent({
      title: '',
      lines: ['讲解员：欢迎来到中华历史虚拟博物馆，这里陈列着青铜、玉器与古籍书画，愿您在此感受中华文明的厚重与温度。'],
      footer: '区域触发 · 讲解员已激活',
    });
    this.subPanel.show({ follow: true, autoHideAt: this.time + 12 });
    speak('欢迎来到中华历史虚拟博物馆。这里陈列着青铜、玉器与古籍书画，愿您在此感受中华文明的悠久与温度。');
    this.toast('讲解员已激活，正在为您讲解');
  }

  updateGuide(dt) {
    const g = this.props.guide;
    if (!g) return;
    if (this.guideCool > 0) this.guideCool -= dt;

    if (this.guideTalking > 0) {
      this.guideTalking -= dt;
      const t = this.time;
      g.leftArm.rotation.z = -0.34 - Math.sin(t * 2.2) * 0.24;
      g.leftArm.rotation.x = -0.35 + Math.sin(t * 1.7) * 0.22;
      g.rightArm.rotation.z = 0.34 + Math.sin(t * 2.0 + 1) * 0.26;
      g.rightArm.rotation.x = -0.2 + Math.sin(t * 1.9 + 0.6) * 0.18;
      g.head.rotation.y = Math.sin(t * 1.4) * 0.28;
      g.head.rotation.x = Math.sin(t * 1.1) * 0.06;
      if (this.guideTalking <= 0) {
        this.subPanel.hide();
        stopSpeaking();
      }
    } else {
      g.leftArm.rotation.z += (-0.34 - g.leftArm.rotation.z) * Math.min(1, dt * 3);
      g.leftArm.rotation.x += (0 - g.leftArm.rotation.x) * Math.min(1, dt * 3);
      g.rightArm.rotation.z += (0.34 - g.rightArm.rotation.z) * Math.min(1, dt * 3);
      g.rightArm.rotation.x += (0 - g.rightArm.rotation.x) * Math.min(1, dt * 3);
      g.head.rotation.y += (Math.sin(this.time * 0.7) * 0.22 - g.head.rotation.y) * Math.min(1, dt * 2);
      g.head.rotation.x += (0 - g.head.rotation.x) * Math.min(1, dt * 2);
    }
  }

  checkGuideZone() {
    if (this.guideCool > 0 || this.guideTalking > 0) return;
    this.camera.getWorldPosition(_v1);
    const dx = _v1.x - 0;
    const dz = _v1.z + 7;
    if (dx * dx + dz * dz < 3.1 * 3.1) this.startGuide();
  }

  /* --------------------------------- 传送 / 结束 ---------------------------- */

  teleport(target, placeName) {
    if (this.fade.phase !== 'idle') return;
    this.mark('teleport');
    this.fade.phase = 'out';
    this.fade.onMid = () => {
      this.player.position.copy(target);
      this.infoPanel.setContent({
        title: `已抵达 · ${placeName}`,
        lines: ['传送完成。可继续自由漫游观展，或点击地面传送标识返回另一展区。'],
        footer: '地面传送标识 · 快速跳转',
      });
      this.infoPanel.show({ follow: true, autoHideAt: this.time + 7 });
    };
    sfx.teleport();
    this.toast(`正在传送至${placeName}`);
  }

  finishTour() {
    this.mark('exit');
    this.ended = true;
    this.restartArmed = false;
    sfx.complete();
    setTimeout(() => sfx.endMusic(), 350);
    speak('感谢您参观中华历史虚拟博物馆，本次体验到此结束，期待与您再次相遇。');

    this.fade.phase = 'out';
    this.fade.onMid = () => {
      this.player.position.set(0, 0, 8);
      this.player.rotation.y = 0;
      this.endPanel.setContent({
        title: '参观结束',
        lines: [
          `本次共体验 ${this.progress.size} / ${TASKS.length} 项虚拟现实交互。`,
          '',
          '青铜礼器、古镜古籍、玉璧彩釉，',
          '还有编钟的清音与印泥的朱红，',
          '都在虚拟展厅中与您完成了一次跨越千年的相遇。',
          '',
          '感谢您的参观。',
        ],
        footer: '扣扳机 / 点击空白处再次参观 · 点击下方按钮退出 VR',
      });
      this.endPanel.show({ follow: true });
      this.callbacks.onEnd?.(this.progress.size);
    };

    setTimeout(() => {
      this.restartArmed = true;
    }, 2200);
  }

  restart() {
    this.ended = false;
    this.restartArmed = false;
    this.endPanel.hide();
    this.infoPanel.hide();
    this.subPanel.hide();
    this.progress.clear();
    this.callbacks.onProgress?.(0);
    this.callbacks.onRestart?.();

    this.player.position.set(0, 0, 8);
    this.player.rotation.y = 0;

    this.props.ding.position.set(-5.5, 1.0, -4.5);
    this.props.ding.rotation.set(0, 0, 0);
    this.dingAnim = null;

    this.props.bells.forEach((b) => {
      const f = b.userData.flash;
      if (f) {
        f.material.opacity = 0;
        f.position.y = 0;
        f.scale.setScalar(0.4);
      }
    });
    this.bellAnims = [];
    this.struckBells.clear();
    this.melody = null;

    this.props.jade.rotation.set(0, 0, 0);
    this.props.jade.position.y = 1.0;
    this.jadeSpin = null;
    this.props.vase.rotation.x = 0;
    this.props.vase.rotation.z = 0;
    this.vaseWobble = null;
    this.props.scrollPainting.scale.y = 0.02;
    this.props.scrollPainting.position.y = 0.81 - 0.26 * 0.02;
    this.props.scrollRod.position.y = 0.795;
    const scrollMap = this.props.scrollPainting.material.map;
    if (scrollMap) {
      scrollMap.repeat.y = 0.02;
      scrollMap.offset.y = 0.98;
    }
    this.scrollAnim = null;
    this.props.censerSmoke.visible = false;
    this.smokeOn = false;
    this.props.sealStamp.visible = false;
    this.props.seal.position.copy(this.sealHome);
    this.props.seal.quaternion.copy(this.sealHomeQ);
    this.props.seal.scale.setScalar(1);

    this.props.bookPages.forEach((p) => (p.rotation.z = 0));
    this.bookIndex = 0;
    this.pageAnims = [];

    this.props.compass.position.copy(this.compassHome);
    this.props.compass.quaternion.copy(this.compassHomeQ);
    this.props.compass.scale.setScalar(1);
    this.props.mirror.position.copy(this.mirrorHome);
    this.props.mirror.quaternion.copy(this.mirrorHomeQ);
    this.props.mirror.scale.setScalar(1);
    this.held = null;
    this.tweens = [];

    this.world.lights.setMode('normal');
    this.props.panel.userData.setModeLabel('normal');
    this.guideTalking = 0;
    this.guideCool = 0;
    stopSpeaking();
    sfx.chime();
  }

  /* --------------------------------- 主循环 --------------------------------- */

  setEnabled(v) {
    this.enabled = v;
  }

  mark(id) {
    if (!TASKS.some((t) => t.id === id)) return;
    if (this.progress.has(id)) return;
    this.progress.add(id);
    sfx.tick();
    const task = TASKS.find((t) => t.id === id);
    this.toast(`已完成 · ${task.name}`);
    this.callbacks.onProgress?.(this.progress.size, id);
  }

  toast(text) {
    this.callbacks.onToast?.(text);
  }

  update(dt) {
    this.time += dt;
    const xr = this.renderer.xr.isPresenting;
    this.xr = xr;

    this.updateTweens(dt);
    this.updateFade(dt);
    this.updateBook(dt);
    this.updateGuide(dt);
    this.updateDing(dt);
    this.updateBells(dt);
    this.updateExtras(dt);

    if (!this.enabled) {
      this.infoPanel.update(dt, this.camera, this.time);
      this.subPanel.update(dt, this.camera, this.time);
      this.endPanel.update(dt, this.camera, this.time);
      return;
    }

    if (this.ended) {
      this.infoPanel.update(dt, this.camera, this.time);
      this.subPanel.update(dt, this.camera, this.time);
      this.endPanel.update(dt, this.camera, this.time);
      return;
    }

    this.checkGuideZone();
    this.updateHeld(dt);

    if (xr) {
      this.updateLocomotion(dt);
      this.updateControllerHover(dt);
    } else {
      this.updateDesktopHover();
    }

    this.infoPanel.update(dt, this.camera, this.time);
    this.subPanel.update(dt, this.camera, this.time);
    this.endPanel.update(dt, this.camera, this.time);
  }

  /* --------------------------------- 编钟 ---------------------------------- */

  strikeBell(i) {
    // 五声音阶：宫 商 角 徵 羽（由大到小，音高递增）
    const freqs = [196.0, 220.0, 261.63, 293.66, 349.23];
    const bell = this.props.bells[i];
    if (!bell) return;
    sfx.bell(freqs[i] ?? 261.63);
    // 已有摆动则重置，形成连续敲击手感
    this.bellAnims = this.bellAnims.filter((a) => a.bell !== bell);
    this.bellAnims.push({ bell, t: 0 });
    if (!this.progress.has('bells')) {
      this.mark('bells');
      this.showInfo(
        '编钟 · 战国礼乐重器',
        [
          '编钟兴起于周代，盛于战国，是宫廷宴飨与祭祀中的礼乐重器。',
          '全套编钟按大小次序悬挂，每口钟可发出固定音高，合奏成曲。',
          '曾侯乙编钟一钟双音，音域跨五个八度，被誉为「国之重器」。',
          '试着敲击不同位置的钟，聆听由低到高的五声音阶。',
        ],
        '射线点击 · 钟声反馈',
        10
      );
      speak('编钟，战国礼乐重器。五口钟依次排列，音高各不相同，试着敲击聆听五声音阶。');
      this.toast('编钟已敲响，可继续敲击其余各钟');
    }

    // 彩蛋：五口钟全部敲响后，自动合奏一小段五声音阶
    this.struckBells.add(i);
    if (this.struckBells.size >= 5 && !this.melody) {
      this.melody = { t: -0.7, i: 0, seq: [0, 2, 4, 3, 2, 1, 0, 2, 4] };
      this.toast('五音齐鸣 · 编钟小合奏');
    }
  }

  updateBells(dt) {
    for (let i = this.bellAnims.length - 1; i >= 0; i--) {
      const a = this.bellAnims[i];
      a.t += dt;
      // 整组模型无法单独摆动钟体，改为在敲击位置泛起金色光晕
      const flash = a.bell.userData.flash;
      if (flash) {
        const p = Math.min(1, a.t / 1.1);
        flash.material.opacity = (1 - p) * (1 - p);
        flash.scale.setScalar(0.4 + p * 1.3);
        flash.position.y = p * 0.22;
      }
      if (a.t > 1.2) {
        if (flash) {
          flash.material.opacity = 0;
          flash.position.y = 0;
          flash.scale.setScalar(0.25);
        }
        this.bellAnims.splice(i, 1);
      }
    }
    this.updateMelody(dt);
  }

  updateMelody(dt) {
    const m = this.melody;
    if (!m) return;
    m.t += dt;
    const step = 0.34;
    while (m.i < m.seq.length && m.t >= m.i * step) {
      this.strikeBell(m.seq[m.i]);
      m.i++;
    }
    if (m.i >= m.seq.length && m.t > m.seq.length * step + 0.6) this.melody = null;
  }

  /* ------------------------------ 玉璧 / 瓷瓶 ------------------------------ */

  spinJade() {
    const jade = this.props.jade;
    if (!jade) return;
    sfx.ping();
    this.jadeSpin = {
      t: 0,
      dur: 2.6,
      from: jade.rotation.y,
      to: jade.rotation.y + Math.PI * 4,
    };
    if (!this.progress.has('jade')) {
      this.mark('jade');
      this.showInfo(
        '玉璧 · 以玉事神',
        [
          '玉璧是中国古代最重要的礼器之一，圆形中孔，象征「天圆」。',
          '《周礼》载「以苍璧礼天」，璧常用于祭祀、朝聘与佩饰。',
          '此璧为青玉质，器表光素，边缘打磨圆润，体现良渚至汉代的制玉传统。',
          '点亮玉璧可使其缓缓旋转，多角度观察玉质与光泽。',
        ],
        '射线点击 · 玉璧旋转',
        10
      );
      speak('玉璧，中国古代重要的礼器，圆形中孔，象征天圆。以苍璧礼天，常用于祭祀与朝聘。');
      this.toast('玉璧缓缓旋转，可细看玉质纹理');
    }
  }

  updateJade(dt) {
    const a = this.jadeSpin;
    if (!a) return;
    a.t += dt;
    const p = Math.min(1, a.t / a.dur);
    const e = 1 - Math.pow(1 - p, 3);
    const jade = this.props.jade;
    jade.rotation.y = a.from + (a.to - a.from) * e;
    jade.position.y = 1.0 + Math.sin(p * Math.PI) * 0.04;
    if (p >= 1) {
      jade.rotation.y = a.to % (Math.PI * 2);
      jade.position.y = 1.0;
      this.jadeSpin = null;
    }
  }

  ringVase() {
    const vase = this.props.vase;
    if (!vase) return;
    sfx.porcelain();
    this.vaseWobble = { t: 0 };
    if (!this.progress.has('vase')) {
      this.mark('vase');
      this.showInfo(
        '龙形彩釉壶 · 瑞兽呈祥',
        [
          '彩釉以低温铅釉施加于陶胎，一次烧成，色如宝石，莹润欲滴。',
          '此壶壶身作瑞兽之形，龙首为流、兽尾为柄，通体施孔雀蓝釉，鳞甲层叠。',
          '龙纹自新石器时代起便是礼器与陈设器上的祥瑞主题，寓意风调雨顺。',
          '轻轻叩击壶身，可听到清脆的瓷音。',
        ],
        '射线点击 · 瓷音反馈',
        10
      );
      speak('龙形彩釉壶，壶身作瑞兽之形，龙首为流，兽尾为柄，通体孔雀蓝釉，鳞甲层叠。彩釉低温烧成，色如宝石。');
      this.toast('叩击彩釉壶，清音悦耳');
    }
  }

  updateVase(dt) {
    const w = this.vaseWobble;
    if (!w) return;
    w.t += dt;
    const vase = this.props.vase;
    const k = 0.085 * Math.exp(-2.6 * w.t);
    vase.rotation.z = k * Math.sin(17 * w.t);
    vase.rotation.x = k * 0.6 * Math.sin(13 * w.t + 0.7);
    if (w.t > 2.2) {
      vase.rotation.x = 0;
      vase.rotation.z = 0;
      this.vaseWobble = null;
    }
  }

  /* -------------------------------- 画轴 / 香炉 ------------------------------- */

  toggleScroll() {
    const painting = this.props.scrollPainting;
    const rod = this.props.scrollRod;
    if (!painting || !rod) return;
    const cur = painting.scale.y;
    const open = cur > 0.5;
    const to = open ? 0.02 : 1;
    this.scrollAnim = {
      t: 0,
      dur: open ? 1.0 : 1.6,
      fromS: cur,
      toS: to,
      fromRodY: rod.position.y,
      toRodY: 0.81 - 0.52 * to,
    };
    if (open) {
      sfx.flip();
      this.toast('画卷已卷起');
      return;
    }
    sfx.unroll();
    if (!this.progress.has('scroll')) {
      this.mark('scroll');
      this.showInfo(
        '画轴 · 江山胜览图',
        [
          '中国书画多以卷轴装裱，展卷观画讲究「移步换景」。',
          '画卷以绢本设色，远山层叠、江天辽阔，左上题款，右下钤印。',
          '展卷与收卷之间，观者与画中山水完成一次呼吸般的往返。',
          '再次点击画轴，可将画卷收起。',
        ],
        '射线点击 · 展卷动画',
        10
      );
      speak('中国书画多以卷轴装裱，展卷观画，讲究移步换景。此卷绘远山层叠，江天辽阔。');
      this.toast('画卷徐徐展开');
    }
  }

  updateScroll(dt) {
    const a = this.scrollAnim;
    if (!a) return;
    a.t += dt;
    const p = Math.min(1, a.t / a.dur);
    const e = 1 - Math.pow(1 - p, 3);
    const s = a.fromS + (a.toS - a.fromS) * e;
    const painting = this.props.scrollPainting;
    const rod = this.props.scrollRod;
    painting.scale.y = s;
    painting.position.y = 0.81 - 0.26 * s;
    // 同步裁剪贴图，画卷是逐段放出而不是整幅压扁
    const map = painting.material.map;
    if (map) {
      map.repeat.y = s;
      map.offset.y = 1 - s;
    }
    rod.position.y = a.fromRodY + (a.toRodY - a.fromRodY) * e;
    if (p >= 1) {
      painting.scale.y = a.toS;
      painting.position.y = 0.81 - 0.26 * a.toS;
      if (map) {
        map.repeat.y = a.toS;
        map.offset.y = 1 - a.toS;
      }
      rod.position.y = a.toRodY;
      this.scrollAnim = null;
    }
  }

  lightIncense() {
    if (this.smokeOn) {
      sfx.incense();
      this.toast('青烟袅袅，香炉中余香未尽');
      return;
    }
    this.smokeOn = true;
    if (this.props.censerSmoke) this.props.censerSmoke.visible = true;
    sfx.incense();
    this.mark('censer');
    this.showInfo(
      '博山炉 · 焚香静气',
      [
        '香炉初为焚香之器，汉代博山炉以炉盖作仙山重叠之状，烟气自孔窍而出。',
        '唐宋以后，香事融入文人生活，品香与点茶、插花、挂画并称「四般闲事」。',
        '炉中青烟轻盈上升，随风婉转，正合「一炷清香尽日留」的意境。',
      ],
      '射线点击 · 青烟升起',
      10
    );
    speak('香炉，汉代博山炉以炉盖作仙山重叠之状，烟气自孔窍而出。焚香静气，一炷清香尽日留。');
    this.toast('青烟袅袅升起，静心观展');
  }

  updateSmoke(dt) {
    const smoke = this.props.censerSmoke;
    if (!smoke || !smoke.visible) return;
    const u = smoke.userData;
    u.t += dt;
    const sprites = u.sprites || [];
    const period = 3.4;
    const n = sprites.length || 1;
    for (let i = 0; i < sprites.length; i++) {
      const s = sprites[i];
      const phase = ((u.t + (i * period) / n) % period) / period;
      s.position.set(
        Math.sin(phase * 5.2 + i * 0.7) * 0.1 * phase,
        phase * 1.15,
        Math.cos(phase * 4.4 + i * 1.1) * 0.07 * phase
      );
      const sc = 0.1 + phase * 0.34;
      s.scale.setScalar(sc);
      s.material.opacity = Math.sin(Math.PI * Math.min(1, phase * 0.92 + 0.08)) * 0.4;
    }
  }

  /* --------------------------------- 钤印 ---------------------------------- */

  tryStamp(obj) {
    const spot = this.props.sealSpot;
    const dx = obj.position.x - spot.x;
    const dz = obj.position.z - spot.z;
    if (Math.hypot(dx, dz) > 0.55) {
      this.toast('把玉印移到宣纸上方再松手，即可钤印');
      return;
    }
    if (this.props.sealStamp) this.props.sealStamp.visible = true;
    sfx.stamp();
    if (this.progress.has('seal')) {
      this.toast('印文已再次钤于宣纸之上');
      return;
    }
    this.mark('seal');
    this.showInfo(
      '钤印 · 博古印存',
      [
        '印章是中国书画的「信物」，一方印既记名号，也定真伪。',
        '钤印时先蘸印泥，再稳稳按下、轻提，印文方显朱红清晰。',
        '您已将「博古」玉印钤于宣纸之上，作为此次参观的留念。',
        '结束参观后，这枚印文会随展厅一并留在记忆里。',
      ],
      '抓取玉印 · 在宣纸上松手',
      10
    );
    speak('印章是中国书画的信物，一方印既记名号也定真伪。您已将博古玉印钤于宣纸之上，作为此次参观的留念。');
    this.toast('钤印完成，印文已留在宣纸上');
  }

  updateExtras(dt) {
    this.updateJade(dt);
    this.updateVase(dt);
    this.updateScroll(dt);
    this.updateSmoke(dt);
  }

  updateDing(dt) {
    if (!this.dingAnim) return;
    const a = this.dingAnim;
    a.t += dt;
    const ding = this.props.ding;
    const env = Math.sin(Math.min(1, a.t / a.dur) * Math.PI);
    ding.rotation.y = a.t * 1.1;
    ding.position.y = 1.0 + env * 0.09;
    if (a.t >= a.dur) {
      ding.rotation.set(0, 0, 0);
      ding.position.set(-5.5, 1.0, -4.5);
      this.dingAnim = null;
    }
  }

  updateLocomotion(dt) {
    const sticks = [];
    for (const c of this.controllers) {
      const gp = c.userData.gamepad;
      let ax = 0;
      let ay = 0;
      if (gp && gp.axes && gp.axes.length >= 2) {
        ax = Math.abs(gp.axes[2] || 0) > 0.12 ? gp.axes[2] : gp.axes[0] || 0;
        ay = Math.abs(gp.axes[3] || 0) > 0.12 ? gp.axes[3] : gp.axes[1] || 0;
      }
      sticks.push({ c, ax, ay });
    }

    const moveStick = sticks[0];
    if (moveStick && (Math.abs(moveStick.ax) > 0.16 || Math.abs(moveStick.ay) > 0.16)) {
      this.camera.getWorldQuaternion(_q1);
      _v1.set(0, 0, -1).applyQuaternion(_q1);
      _v1.y = 0;
      _v1.normalize();
      _v2.set(1, 0, 0).applyQuaternion(_q1);
      _v2.y = 0;
      _v2.normalize();

      const speed = 2.4;
      const dx = (-_v1.x * moveStick.ay + _v2.x * moveStick.ax) * speed * dt;
      const dz = (-_v1.z * moveStick.ay + _v2.z * moveStick.ax) * speed * dt;

      const px = this.player.position.x;
      const pz = this.player.position.z;
      if (this.world.canStand(px + dx, pz)) this.player.position.x = px + dx;
      if (this.world.canStand(this.player.position.x, pz + dz)) this.player.position.z = pz + dz;
    }

    // 右摇杆瞬转
    if (this.turnCooldown > 0) this.turnCooldown -= dt;
    const turnStick = sticks[1];
    if (turnStick && this.turnCooldown <= 0 && Math.abs(turnStick.ax) > 0.75) {
      this.player.rotation.y -= Math.sign(turnStick.ax) * (Math.PI / 6);
      this.turnCooldown = 0.4;
    }
  }

  updateControllerHover(dt) {
    let best = null;
    for (const c of this.controllers) {
      if (!c.userData.gamepad) continue;
      this.getControllerRay(c, _v1, _v2);
      const found = this.raycastItem(_v1, _v2, 6);
      const line = c.getObjectByName('rayLine');
      const tip = c.getObjectByName('rayTip');
      const dist = found ? found.hit.distance : 4;
      if (line) line.scale.z = dist;
      if (tip) tip.position.z = -dist;

      if (found && (!best || found.hit.distance < best.hit.distance)) {
        best = { ...found, controller: c };
      }
    }

    if (best && !this.held) {
      const it = best.item;
      this.label.visible = true;
      this.label.position.copy(best.hit.point).add(new THREE.Vector3(0, 0.13, 0));
      this.updateLabelText(it.label);
    } else if (!this.held) {
      this.label.visible = false;
    }

    this.hoverItem = best ? best.item : null;
    this.hoverPoint = best ? best.hit.point : null;

    if (this.hoverItem && this.hoverItem.type === 'gaze' && !this.caseLocked) {
      this.caseGaze += dt;
      this.gazeRing.visible = true;
      this.gazeRing.position.copy(this.hoverPoint).add(new THREE.Vector3(0, 0.1, 0));
      this.setGaze(Math.min(1, this.caseGaze / this.hoverItem.dwell));
      if (this.caseGaze >= this.hoverItem.dwell) {
        this.hoverItem.onSelect?.();
        this.caseLocked = true;
        this.gazeRing.visible = false;
      }
    } else {
      this.caseGaze = 0;
      if (!this.hoverItem || this.hoverItem.type !== 'gaze') this.caseLocked = false;
      this.gazeRing.visible = false;
    }
  }

  updateDesktopHover() {
    if (!this.pointerNdc) return;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    this.raycaster.far = 7;
    // 指向面板右上角 × 时，仅显示可点击光标
    if (this.hitPanelClose()) {
      this.label.visible = false;
      document.body.style.cursor = 'pointer';
      this.hoverItem = null;
      return;
    }
    const hits = this.raycaster.intersectObjects(this.rayRoots, true);
    let found = null;
    for (const hit of hits) {
      let o = hit.object;
      while (o) {
        if (o.userData && o.userData.__it) {
          found = { item: o.userData.__it, hit };
          break;
        }
        o = o.parent;
      }
      if (found) break;
    }
    // 信息面板显示时不叠加悬停标签，避免文字重叠
    const panelBusy = this.infoPanel.opacity > 0.25 || this.subPanel.opacity > 0.25;
    if (found && !this.held && !panelBusy) {
      this.label.visible = true;
      this.label.position.copy(found.hit.point).add(new THREE.Vector3(0, 0.13, 0));
      this.updateLabelText(found.item.label);
      document.body.style.cursor = found.item.type === 'gaze' ? 'help' : 'pointer';
    } else {
      this.label.visible = false;
      document.body.style.cursor = 'default';
    }
    this.hoverItem = found ? found.item : null;
  }

  updateFade(dt) {
    const f = this.fade;
    if (f.phase === 'out') {
      f.value = Math.min(1, f.value + dt / 0.28);
      if (f.value >= 1) {
        f.phase = 'in';
        const action = f.onMid;
        f.onMid = null;
        if (action) action();
      }
    } else if (f.phase === 'in') {
      f.value = Math.max(0, f.value - dt / 0.5);
      if (f.value <= 0) f.phase = 'idle';
    }
    this.fadeMesh.visible = f.value > 0.002;
    this.fadeMesh.material.opacity = f.value;
    if (this.fadeMesh.visible) {
      this.camera.getWorldPosition(_v1);
      this.fadeMesh.position.copy(_v1);
    }
  }

  updateLabelText(text) {
    if (this._labelText === text) return;
    this._labelText = text;
    const sprite = makeLabelSprite(text);
    this.label.material.map.dispose();
    this.label.material.map = sprite.material.map;
    this.label.material.needsUpdate = true;
  }

  /* ------------------------------- 桌面鼠标交互 ------------------------------ */

  pointerMove(x, y) {
    this.pointerNdc = new THREE.Vector2(
      (x / window.innerWidth) * 2 - 1,
      -(y / window.innerHeight) * 2 + 1
    );
  }

  pointerSelect() {
    if (!this.enabled || this.xr) return;
    if (this.ended) {
      if (this.pointerNdc) {
        this.raycaster.setFromCamera(this.pointerNdc, this.camera);
        this.raycaster.far = 7;
        if (this.hitQuitButton()) {
          this.quitExperience();
          return;
        }
      }
      if (this.restartArmed) this.restart();
      return;
    }
    if (this.held && this.held.desktop) {
      this.releaseHeld();
      return;
    }
    if (!this.pointerNdc) return;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    this.raycaster.far = 7;
    // 面板右上角 × ：优先于文物拾取
    if (this.hitPanelClose()) {
      this.dismissPanel();
      return;
    }
    const hits = this.raycaster.intersectObjects(this.rayRoots, true);
    let found = null;
    for (const hit of hits) {
      let o = hit.object;
      while (o) {
        if (o.userData && o.userData.__it) {
          found = { item: o.userData.__it, hit };
          break;
        }
        o = o.parent;
      }
      if (found) break;
    }
    if (found) this.activate(found.item, null, found.hit.point);
    else sfx.click();
  }
}
