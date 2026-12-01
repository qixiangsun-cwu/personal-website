import * as THREE from 'three';
import { World } from './world.js';
import { UI } from './ui.js';
import { Audio } from './audio.js';

/* ============================================================
   问道龙虎山 · VR 沉浸式文旅体验
   主程序：渲染循环 / 双模式输入 / 交互调度 / 拍照合成
   ============================================================ */

const HINTS = [
  '青石长街，灯笼初上。与道士交谈，可问山中之秘。',
  '临水栈台，碧水丹山。拾石投水，可见水花。',
  '转动绞盘，看古越人如何「升棺」于千仞绝壁。',
  '天师府内，可敲钟、燃香、画符、念咒。',
  '登临观景台，一览丹霞全貌。可观昼夜，可留影。',
];

class App {
  constructor() {
    this.clock = new THREE.Clock();
    this.yaw = 0;
    this.pitch = 0;
    this.keys = {};
    this.velocity = new THREE.Vector3();
    this.held = null;
    this.hovered = null;
    this.bowT = -1;
    this.gazeMode = false;
    this.gazeTime = 0;
    this.pointerLocked = false;
    this.zonePickables = [];
    this.flash = null;

    this.initRenderer();
    this.initScene();
    this.initWorld();
    this.initControllers();
    this.bindInputs();
    this.animate();
  }

  /* ───────── 渲染器 ───────── */
  initRenderer() {
    const canvas = document.createElement('canvas');
    canvas.className = 'webgl';
    document.body.appendChild(canvas);
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.xr.enabled = true;
    this.canvas = canvas;

    window.addEventListener('resize', () => {
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      if (this.ui) this.ui.resizeCodex();
    });
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xd6e0d2, 0.0024);
    this.player = new THREE.Group();
    this.scene.add(this.player);
    this.camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.08, 1400);
    this.camera.position.set(0, 1.7, 0);
    this.camera.rotation.order = 'YXZ';
    this.player.add(this.camera);
  }

  initWorld() {
    this.audio = new Audio();
    this.audio.setListener(this.camera);
    this.world = new World(this.scene, this.camera, this.audio);
    this.ui = new UI(this.audio);
    this.world.ui = this.ui;
    this.ui.world = this.world;
    this.audio.camera = this.camera;

    // 法阵特效（画符 / 念咒）
    this.flash = new THREE.PointLight(0xffb44a, 0, 22, 2);
    this.flash.position.set(0, 1.5, -1);
    this.camera.add(this.flash);
    this.world.flashTalisman = () => this.playFlash();

    this.world.onToast = (m) => this.ui.toast(m);
    this.world.onEnter = (i, z, silent, prev) => this.onZoneEnter(i, z, silent, prev);
    this.world.onZoom = (on) => this.setTelescope(on);

    this.ui.buildNav(this.world.zones, (i) => this.jumpZone(i));
    this.world.current = -1;
    this.world.enter(0, true);
    this.ui.setProgress(1);
    setTimeout(() => this.ui.hideLoading(), 420);
  }

  /* ───────── XR 控制器 ───────── */
  initControllers() {
    this.controllers = [];
    for (let i = 0; i < 2; i++) {
      const c = this.renderer.xr.getController(i);
      c.userData.index = i;
      c.addEventListener('connected', (e) => {
        c.userData.gamepad = e.data.gamepad;
        c.add(this.makeRayLine());
        c.visible = true;
      });
      c.addEventListener('disconnected', () => { c.visible = false; });
      c.addEventListener('selectstart', () => this.onXRSelect(c));
      c.addEventListener('squeezestart', () => this.onXRGrab(c));
      this.player.add(c);
      this.controllers.push(c);
    }

    if (navigator.xr) {
      navigator.xr.isSessionSupported('immersive-vr').then((ok) => {
        const btn = document.querySelector('#btnVR');
        if (!ok) {
          btn.textContent = '进入 VR';
          btn.title = '当前设备不支持 WebXR，可用桌面模式完整体验';
        }
        btn.onclick = () => this.toggleVR(ok);
      }).catch(() => {});
    }
  }

  makeRayLine() {
    const g = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1),
    ]);
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xe8c46a, transparent: true, opacity: 0.75 }));
    line.scale.z = 6;
    return line;
  }

  /* ───────── 输入 ───────── */
  bindInputs() {
    const unlockAudio = () => this.audio.init();
    window.addEventListener('pointerdown', unlockAudio, { once: true });

    this.canvas.addEventListener('click', () => {
      if (this.ui.isModalOpen || this.renderer.xr.isPresenting) return;
      if (!this.pointerLocked) {
        this.canvas.requestPointerLock();
      }
    });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      document.body.style.cursor = this.pointerLocked ? 'none' : 'default';
    });

    document.addEventListener('mousemove', (e) => {
      if (this.pointerLocked && !this.ui.isModalOpen) {
        this.yaw -= e.movementX * 0.0022;
        this.pitch -= e.movementY * 0.0022;
        this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch));
        // 抓取物跟随
        this.updateHeldTransform();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (this.ui.isModalOpen) return;
      this.keys[e.code] = true;
      if (e.code === 'KeyE') this.handleUseKey();
      if (e.code === 'KeyF') this.toggleGrab();
      if (e.code === 'KeyQ') this.startBow();
      if (e.code === 'KeyG') this.toggleGaze();
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].includes(e.code)) e.preventDefault();
    });
    document.addEventListener('keyup', (e) => { this.keys[e.code] = false; });

    document.querySelector('#btnDay').onclick = () => {
      this.world.toggleNight();
      document.querySelector('#btnDay').classList.toggle('on', this.world.targetNight > 0.5);
    };
    document.querySelector('#btnPhoto').onclick = () => this.takePhoto();
    document.querySelector('#btnFull').onclick = () => this.toggleFullscreen();

    // 对话推进
    document.addEventListener('keydown', (e) => {
      if (e.code === 'KeyE' && this.ui.dialogNext) this.ui.advanceDialog();
    });
  }

  toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen();
    else document.exitFullscreen();
  }

  /* ───────── 场景进入 ───────── */
  onZoneEnter(i, z, silent, prev) {
    this.player.position.copy(z.origin);
    this.camera.position.copy(z.spawn);
    if (this.renderer.xr.isPresenting) this.camera.position.y = 0;
    const d = (z.lookAt ? z.lookAt.clone() : new THREE.Vector3(0, 1.7, -10)).sub(new THREE.Vector3(0, z.spawn.y, 0)).normalize();
    this.pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
    this.yaw = Math.atan2(-d.x, -d.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
    this.velocity.set(0, 0, 0);
    this.held = null;
    this.gazeTime = 0;

    this.zonePickables = [];
    z.group.traverse((o) => { if (o.userData.interact || o.userData.grab) this.zonePickables.push(o); });

    this.ui.setActiveZone(i);
    if (!silent) {
      this.ui.toast(`${z.name} · ${z.sub}`, 2600);
    }
    this.ui.setPrompt('');
  }

  jumpZone(i) {
    if (i === this.world.current) return;
    this.audio.init();
    this.ui.fade(() => this.world.enter(i));
  }

  /* ───────── 射线拾取 ───────── */
  getRay() {
    if (this.renderer.xr.isPresenting) {
      const c = this.controllers.find((x) => x.visible);
      if (c) {
        this.tmpMatrix = this.tmpMatrix || new THREE.Matrix4();
        c.updateMatrixWorld();
        const origin = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld);
        const dir = new THREE.Vector3(0, 0, -1).transformDirection(c.matrixWorld);
        return { origin, dir };
      }
    }
    const origin = this.camera.getWorldPosition(new THREE.Vector3());
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    return { origin, dir };
  }

  pick() {
    const { origin, dir } = this.getRay();
    this.raycaster = this.raycaster || new THREE.Raycaster();
    this.raycaster.set(origin, dir);
    this.raycaster.far = 9;
    const hits = this.raycaster.intersectObjects(this.zonePickables, true);
    for (const h of hits) {
      let o = h.object;
      while (o) {
        if (o.userData && (o.userData.interact || o.userData.grab)) return { obj: o, point: h.point, distance: h.distance };
        o = o.parent;
      }
    }
    return null;
  }

  updateHover() {
    const hit = this.pick();
    if (hit && hit.obj !== this.held) {
      this.hovered = hit.obj;
      this.ui.setHot(true);
      const it = hit.obj.userData.interact;
      const gr = hit.obj.userData.grab;
      if (it) this.ui.setPrompt(`${it.label} · <b>E</b>`);
      else if (gr) this.ui.setPrompt(`${gr.label || '抓取'} · <b>F</b>`);
    } else {
      this.hovered = null;
      this.ui.setHot(false);
      this.ui.setPrompt('');
    }
  }

  /* ───────── 交互 ───────── */
  handleUseKey() {
    this.audio.init();
    if (this.ui.dialogNext) { this.ui.advanceDialog(); return; }
    if (this.hovered && this.hovered.userData.interact) {
      this.hovered.userData.interact.use();
      this.audio.init();
    }
  }

  toggleGrab() {
    if (this.held) { this.releaseHeld(true); return; }
    if (this.hovered && this.hovered.userData.grab) {
      this.grabObject(this.hovered);
    }
  }

  grabObject(obj) {
    const g = obj.userData.grab;
    const wp = new THREE.Vector3();
    obj.getWorldPosition(wp);
    obj.parent.remove(obj);
    this.scene.add(obj);
    obj.position.copy(wp);
    obj.userData.held = true;
    this.held = obj;
    this.grabStart = wp.clone();
    g.onGrab && g.onGrab();
    this.audio.beep(380, 0.08);
    this.updateHeldTransform();
  }

  updateHeldTransform() {
    if (!this.held) return;
    const camPos = this.camera.getWorldPosition(new THREE.Vector3());
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    const target = camPos.clone().addScaledVector(dir, 1.7).add(new THREE.Vector3(0, -0.35, 0));
    this.held.position.lerp(target, 0.35);
    const kind = this.held.userData.grab.kind;
    if (kind === 'stone') {
      this.held.rotation.x += 0.02;
    } else {
      this.held.rotation.y += 0.02;
    }
  }

  releaseHeld(doThrow) {
    const obj = this.held;
    if (!obj) return;
    const g = obj.userData.grab;
    obj.userData.held = false;
    this.held = null;
    // 归位到当前场景
    const zone = this.world.zone;
    this.scene.remove(obj);
    zone.group.add(obj);
    obj.position.sub(zone.origin);

    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    if (g.onRelease) g.onRelease(dir, 10);
    else this.audio.beep(300, 0.06);

    if (g.kind === 'stone') {
      obj.visible = false;
      // 投掷后由世界物理接管，重新从场景中生成一个可拾取石块
      setTimeout(() => this.respawnStone(obj), 1600);
    }
  }

  respawnStone(obj) {
    obj.visible = true;
    obj.position.set((Math.random() - 0.5) * 3, 0.45, -1.5 + Math.random() * 2);
    obj.userData.held = false;
  }

  /* 三拜祈福（Q） */
  startBow() {
    if (this.bowT >= 0 || this.held) return;
    this.audio.init();
    this.bowT = 0;
    this.audio.beep(520, 0.14);
    this.ui.toast('三拜祈福 · 心诚则灵', 2200);
    if (navigator.vibrate) navigator.vibrate([20, 60, 20]);
  }

  toggleGaze() {
    this.gazeMode = !this.gazeMode;
    this.ui.toast(this.gazeMode ? '注视交互已开启：注视目标 1.6 秒即可触发' : '注视交互已关闭');
    this.ui.dwell(0);
  }

  /* ───────── VR ───────── */
  async toggleVR(supported) {
    if (!supported) { this.ui.toast('未检测到 WebXR 设备，已使用桌面模式'); return; }
    if (this.renderer.xr.isPresenting) { this.renderer.xr.getSession().end(); return; }
    try {
      const session = await navigator.xr.requestSession('immersive-vr', {
        optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking', 'layers'],
      });
      this.renderer.xr.setSession(session);
      this.camera.position.y = 0;
      document.querySelector('#btnVR').textContent = '退出 VR';
      session.addEventListener('end', () => {
        document.querySelector('#btnVR').textContent = '进入 VR';
        this.camera.position.y = 1.7;
        this.player.position.copy(this.world.zone.origin);
      });
      this.ui.toast('已进入 VR 模式 · 扳机交互 · 侧键抓取');
    } catch (e) {
      this.ui.toast('进入 VR 失败：' + e.message);
    }
  }

  onXRSelect(c) {
    const hit = this.pick();
    if (hit && hit.obj.userData.interact) {
      hit.obj.userData.interact.use();
      if (navigator.vibrate) navigator.vibrate(20);
    }
  }

  onXRGrab(c) {
    if (this.held) this.releaseHeld(true);
    else {
      const hit = this.pick();
      if (hit && hit.obj.userData.grab) this.grabObject(hit.obj);
    }
  }

  /* ───────── 法阵特效 ───────── */
  playFlash() {
    this.flash.intensity = 14;
    if (!this.flashRing) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.6, 2.1, 48),
        new THREE.MeshBasicMaterial({ color: 0xffc85a, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(0, -1.3, -2.2);
      this.camera.add(ring);
      this.flashRing = ring;
    }
    this.flashRing.material.opacity = 0.95;
    this.flashRing.scale.setScalar(0.4);
    this.flashRing.userData.on = 1;
    this.audio.bell(523, 2.0);
  }

  setTelescope(on) {
    this.telescopeTarget = on ? 24 : 66;
    document.querySelector('#vmask') || this.createVmask();
    document.querySelector('#vmask').style.opacity = on ? 0.9 : 0;
  }

  createVmask() {
    const d = document.createElement('div');
    d.id = 'vmask';
    Object.assign(d.style, {
      position: 'fixed', inset: '0', zIndex: '14', pointerEvents: 'none', opacity: '0',
      transition: 'opacity .5s', background: 'radial-gradient(circle at 50% 50%, transparent 22%, rgba(4,10,8,.96) 44%)',
    });
    document.body.appendChild(d);
  }

  /* ───────── 拍照 ───────── */
  takePhoto() {
    this.audio.init();
    this.renderer.render(this.scene, this.camera);
    const src = this.renderer.domElement;
    const cv = document.createElement('canvas');
    const W = 1080, H = 1350;
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    // 等比裁剪铺满
    const sw = src.width, sh = src.height;
    const scale = Math.max(W / sw, H / sh);
    const dw = sw * scale, dh = sh * scale;
    ctx.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
    // 上下暗角
    const grd = ctx.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, 'rgba(8,16,12,.55)');
    grd.addColorStop(0.3, 'rgba(8,16,12,0)');
    grd.addColorStop(0.72, 'rgba(8,16,12,0)');
    grd.addColorStop(1, 'rgba(8,16,12,.82)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);
    // 细边框
    ctx.strokeStyle = 'rgba(232,196,106,.7)'; ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, W - 72, H - 72);
    // 标题
    ctx.fillStyle = '#f3e7c9';
    ctx.font = '600 62px "Songti SC","STSong","SimSun",serif';
    ctx.textAlign = 'left';
    ctx.fillText('嗣汉天师府', 74, 122);
    ctx.font = '28px "Songti SC","STSong","SimSun",serif';
    ctx.fillStyle = 'rgba(240,230,205,.75)';
    ctx.fillText('TIANSHI MANSION · 道教祖庭', 76, 172);
    // 场景名
    const z = this.world.zone;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f3e7c9';
    ctx.font = '600 40px "Songti SC","STSong","SimSun",serif';
    ctx.fillText(z.name, 76, H - 190);
    ctx.font = '26px "Songti SC","STSong","SimSun",serif';
    ctx.fillStyle = 'rgba(232,220,192,.7)';
    ctx.fillText(z.sub, 76, H - 148);
    const d = new Date();
    ctx.fillText(`${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`, 76, H - 100);
    // 朱砂印章
    const sx = W - 176, sy = H - 210;
    ctx.strokeStyle = '#c8503f'; ctx.lineWidth = 6;
    ctx.strokeRect(sx, sy, 120, 120);
    ctx.fillStyle = '#c8503f';
    ctx.font = '600 44px "Songti SC","STSong","SimSun",serif';
    ctx.textAlign = 'center';
    ctx.fillText('天', sx + 60, sy + 52);
    ctx.fillText('师', sx + 60, sy + 104);
    const url = cv.toDataURL('image/png');
    this.ui.openPhoto(url, `拍摄于 ${z.name} · ${d.toLocaleString('zh-CN')}`);
  }

  /* ───────── 主循环 ───────── */
  movePlayer(dt) {
    if (this.ui.isModalOpen) return;
    const speed = (this.keys.ShiftLeft || this.keys.ShiftRight) ? 9 : 4.4;
    const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const r = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = new THREE.Vector3();
    if (this.keys.KeyW) wish.add(f);
    if (this.keys.KeyS) wish.sub(f);
    if (this.keys.KeyD) wish.add(r);
    if (this.keys.KeyA) wish.sub(r);
    if (wish.lengthSq() > 0) wish.normalize();
    this.velocity.lerp(wish.multiplyScalar(speed), Math.min(1, dt * 9));
    this.player.position.addScaledVector(this.velocity, dt);
    // 院墙边界
    const px = this.player.position;
    px.x = THREE.MathUtils.clamp(px.x, -30.5, 30.5);
    px.z = THREE.MathUtils.clamp(px.z, -70, 64.5);
    // 碰撞体：圆 vs AABB
    const R = 0.42;
    for (const c of this.world.colliders) {
      const nx = THREE.MathUtils.clamp(px.x, c.x0, c.x1);
      const nz = THREE.MathUtils.clamp(px.z, c.z0, c.z1);
      const dx = px.x - nx, dz = px.z - nz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= R * R) continue;
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2);
        px.x += (dx / d) * (R - d);
        px.z += (dz / d) * (R - d);
      } else {
        const dl = px.x - c.x0, dr = c.x1 - px.x;
        const db = px.z - c.z0, dt2 = c.z1 - px.z;
        const m = Math.min(dl, dr, db, dt2);
        if (m === dl) px.x -= dl + R;
        else if (m === dr) px.x += dr + R;
        else if (m === db) px.z -= db + R;
        else px.z += dt2 + R;
      }
    }
  }

  xrMove(dt) {
    if (!this.renderer.xr.isPresenting) return;
    const c = this.controllers[0];
    const gp = c && c.userData.gamepad;
    if (!gp) return;
    const ax = gp.axes.length > 3 ? gp.axes[2] : gp.axes[0];
    const ay = gp.axes.length > 3 ? gp.axes[3] : gp.axes[1];
    if (Math.abs(ax) < 0.12 && Math.abs(ay) < 0.12) return;
    const speed = 3.2;
    const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const r = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.player.position.addScaledVector(f, -ay * speed * dt);
    this.player.position.addScaledVector(r, ax * speed * dt);
  }

  animate() {
    this.renderer.setAnimationLoop(() => {
      const dt = Math.min(this.clock.getDelta(), 0.05);
      const t = this.clock.elapsedTime;

      this.xrMove(dt);
      this.movePlayer(dt);
      if (this.bowT >= 0) {
        this.bowT += dt;
        const p = this.bowT / 2.2;
        if (p >= 1) {
          this.bowT = -1;
          this.camera.position.y = 1.72;
          if (!this.renderer.xr.isPresenting) this.camera.rotation.set(this.pitch, this.yaw, 0);
        } else {
          const dip = Math.abs(Math.sin(p * Math.PI * 3)) * 0.34;
          this.camera.position.y = 1.72 - dip * 0.55;
          if (!this.renderer.xr.isPresenting) this.camera.rotation.set(this.pitch - dip, this.yaw, 0);
        }
      } else if (!this.renderer.xr.isPresenting) {
        this.camera.rotation.set(this.pitch, this.yaw, 0);
      }

      this.world.update(dt, t);
      this.world.updateSplash(dt);
      this.audio.setListener(this.camera);

      // 抓取物跟随
      this.updateHeldTransform();

      // 目标高亮
      this.updateHover();

      // 注视停留交互
      if (this.gazeMode && this.hovered) {
        this.gazeTime += dt;
        this.ui.dwell(Math.min(1, this.gazeTime / 1.6));
        if (this.gazeTime >= 1.6) {
          this.gazeTime = 0;
          const o = this.hovered;
          if (o.userData.interact) o.userData.interact.use();
          else if (o.userData.grab) this.toggleGrab();
          this.ui.dwell(0);
          this.audio.beep(880, 0.1);
        }
      } else {
        this.gazeTime = 0;
        this.ui.dwell(0);
      }

      // 法阵光衰减
      if (this.flash) this.flash.intensity *= Math.pow(0.08, dt);
      if (this.flashRing && this.flashRing.material.opacity > 0) {
        const m = this.flashRing.material;
        m.opacity -= dt * 0.9;
        this.flashRing.scale.multiplyScalar(1 + dt * 1.2);
        if (m.opacity <= 0) { m.opacity = 0; }
      }

      // 望远镜 FOV 过渡
      if (this.telescopeTarget !== undefined) {
        const cur = this.camera.fov;
        if (Math.abs(cur - this.telescopeTarget) > 0.1) {
          this.camera.fov += (this.telescopeTarget - cur) * Math.min(1, dt * 5);
          this.camera.updateProjectionMatrix();
        }
      }

      this.ui.updateCodex(dt, t);
      this.renderer.render(this.scene, this.camera);
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__app = new App();
});
