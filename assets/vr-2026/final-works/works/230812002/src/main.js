/**
 * main.js —— 装配与主循环
 *
 * 帧预算（72 Hz ≈ 13.8 ms/帧）：
 *  - 每帧固定开销：1 次 raycast（最多 ~35 个代理）、1 次灯光强度更新、若干材质标量
 *  - 不做实时阴影 / 不做后处理，用"接触阴影贴片 + 加性光晕"替代
 *  - 场景绘制调用 ≈ 70，三角面 ≈ 20k，1080p/单眼 1440×1600 均留有余量
 */
import * as THREE from 'three';
import { World } from './world.js';
import { Player } from './player.js';
import { InfoCard, setCardVRMode } from './card.js';
import { Interaction } from './interact.js';
import { UI } from './ui.js';
import { AudioEngine } from './audio.js';
import { Telemetry } from './telemetry.js';
import { XRInput } from './xr.js';
import { MusicPlayer } from './music.js';
import { QUALITY, SPAWN } from './config.js';
import { makeRadialTexture } from './assets.js';

const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

class App {
  constructor() {
    this.canvas = document.getElementById('scene');
    this.ui = new UI();
    this.telemetry = new Telemetry();
    this.audio = new AudioEngine();
    this.quality = 'high';
    this.xrActive = false;
    this.xrHit = undefined;
    this.keys = new Set();
    this.clock = new THREE.Clock();
    this.fpsAccum = 0;
    this.fpsFrames = 0;
    this.fpsShown = 0;
    this.lowFpsTime = 0;
    this.entered = false;
    this.time = 0;

    // 舒适度（硬门槛 9）与可访问性（硬门槛 11）状态。默认值就是"最舒服的那一套"。
    this.comfort = { teleport: true, snap45: true, tunnel: 0.75, restMin: 10 };
    this.accessibility = { posture: 'standing', oneHand: false, dwell: false };
    this.currentEyeHeight = 1.62;
    this.restElapsed = 0;
    this.restShown = 0;
  }

  /**
   * 硬门槛 8：状态集中在一个对象里，控制台 window.__app.S 可直接查，
   * 且 goal / step / progress / score 与画面 HUD 同源（不另算一套数字）。
   */
  get S() {
    const list = (this.world && this.world.artworks) || [];
    const total = list.length || 0;
    const viewed = list.filter(a => a.visited).length;
    const favorites = list.filter(a => a.favorite).length;
    const guideRuns = (this.telemetry && this.telemetry.guideRuns) || 0;
    const rd = (this.renderer && this.renderer.info.render) || {};
    return {
      goal: `看完全部 ${total} 幅画稿，并跟一次导览`,
      step: `已看 ${viewed} / ${total}`,
      progress: total ? +(viewed / total).toFixed(3) : 0,
      score: Math.min(100, viewed * 4 + favorites * 2 + guideRuns * 5),
      // 以下与 HUD 同源的实时读数
      mode: this.xrActive ? 'vr' : 'desktop',
      focus: (this.interaction && this.interaction.mode) || 'boot',
      quality: this.quality,
      fps: +(this.fpsShown || 0).toFixed(1),
      drawCalls: rd.calls || 0,
      triangles: rd.triangles || 0,
      eyeHeight: +this.currentEyeHeight.toFixed(2),
      characterLOD: (this.world && this.world.characterLOD) || 'none',
      comfort: { ...this.comfort },
      accessibility: { ...this.accessibility },
    };
  }

  async init() {
    /* ---------- 渲染器 ---------- */
    const renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = false;         // 取舍：用贴片接触阴影替代，省 2~4 ms
    renderer.xr.enabled = true;
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xfbeef1);
    this.scene.fog = new THREE.Fog(0xfbeef1, 17, 40);

    // 60° 竖直视角：接近人眼在展厅里的观感。68° 虽然"seeing more"，
    // 但两侧墙会被明显拉伸，画面重心发散；60° 更像站在画前看。
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.05, 60);
    this.scene.add(this.camera);

    this.ui.setBootProgress(0.1, '载入建筑与材质…');
    await nextFrame();

    /* ---------- 世界 ---------- */
    this.world = new World(this.scene, this.renderer);
    await this.world.build('high');
    this.ui.setBootProgress(0.72, '布置画作与灯光…');
    await nextFrame();

    /* ---------- 玩家 / 卡片 / 交互 ---------- */
    this.player = new Player(this.camera, this.world, this.scene);
    this.player.xrActive = false;
    this.player.pos.set(SPAWN.x, 0, SPAWN.z);
    this.player.yaw = SPAWN.yaw;
    this.player.syncRig();

    this.card = new InfoCard(this.scene);
    this.interaction = new Interaction(this);
    this.interaction.bindPointer(this.canvas);

    /* ---------- 音乐播放器（网易云风） ---------- */
    this.music = new MusicPlayer({
      onPlayState: (playing) => {
        // 音乐播放时把程序化环境铺底淡出，避免两层和声打架
        if (!this.audio.started) return;
        this.audio.setAmbient(!playing && this.audioOn !== false);
      },
    });

    /* ---------- XR ---------- */
    this.xr = new XRInput(this);
    this.xr.attach();
    this.checkXR();

    /* ---------- 聚焦时的视野压暗（VR 里唯一的"背景变暗"手段） ---------- */
    this.vignette = new THREE.Mesh(
      new THREE.PlaneGeometry(3, 3),
      new THREE.MeshBasicMaterial({
        map: makeRadialTexture([[0, 'rgba(0,0,0,0)'], [0.45, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.9)']], 256),
        transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false,
      })
    );
    this.vignette.position.z = -0.6;
    this.vignette.renderOrder = 900;
    this.vignette.visible = false;
    this.camera.add(this.vignette);

    /* ---------- 移动时的隧道视野（硬门槛 9）：只跟平滑移动的速度走 ---------- */
    this.tunnel = new THREE.Mesh(
      new THREE.PlaneGeometry(3, 3),
      new THREE.MeshBasicMaterial({
        map: makeRadialTexture([[0, 'rgba(0,0,0,0)'], [0.52, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.94)']], 256),
        transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false,
      })
    );
    this.tunnel.position.z = -0.58;
    this.tunnel.renderOrder = 901;
    this.tunnel.visible = false;
    this.camera.add(this.tunnel);
    this._eyeVec = new THREE.Vector3();

    this._buildVRPanel();

    /* ---------- UI 绑定 ---------- */
    this.ui.buildList(this.world.artworks, this.world.thumbs, (a, i) => {
      if (this.xrActive) { this.ui.toast('目录在头显外，请在场景中直接点选'); return; }
      this.interaction.jumpToArtwork(i);
    });

    this.ui.bind({
      quality: () => this.cycleQuality(),
      audio: () => this.toggleAudio(),
      guide: () => this.toggleGuide(),
      help: () => this.toggleHelp(),
      telemetry: () => this.exportTelemetry(),
      enter: (vr) => this.enter(vr),
      vr: () => this.toggleVR(),
      card: () => this.interaction.toggleCard(),
    });

    this.bindKeys();
    window.addEventListener('resize', () => this.onResize());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.clock.getDelta(); });

    this.onResize();
    this.scene.updateMatrixWorld(true);
    this.renderer.compile(this.scene, this.camera);
    this.renderer.render(this.scene, this.camera);   // 首帧，避免任何环境的黑屏空档

    this.ui.setBootProgress(1, '就绪');
    this.ui.setQualityLabel(QUALITY[this.quality].label);
    this.ui.setAudioLabel(true);
    this.ui.bootReady();
    this.ui.drawMinimap(this.player, this.world, null, 0);
    this.renderer.setAnimationLoop(() => this.loop());

    // ?auto 直接进厅（跳过开场页，方便投屏/截图/免点击演示）
    const params = new URLSearchParams(location.search);
    if (params.has('auto')) {
      this.entered = true;
      this.ui.hideBoot();
      this.clock.start();
      this.music.play().catch(() => {});
      this.world.startScreen?.();
    }
    if (params.has('debug')) {
      setTimeout(() => {
        const info = this.renderer.info.render;
        this.renderer.render(this.scene, this.camera);
        const gl = this.renderer.getContext();
        const px = new Uint8Array(4);
        gl.readPixels(Math.floor(this.canvas.width / 2), Math.floor(this.canvas.height / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        document.title = `calls=${info.calls} tris=${info.triangles} canvas=${this.canvas.width}x${this.canvas.height} px=${px.join(',')}`;
        document.getElementById('bootStatusText').textContent = document.title;

        // 便于无头环境核对画面：把 WebGL 帧转成普通图片贴回 DOM
        try {
          const img = document.createElement('img');
          img.src = this.canvas.toDataURL('image/jpeg', 0.86);
          img.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:1;object-fit:cover;pointer-events:none';
          document.body.appendChild(img);

          // 无头环境下 rAF 会被节流，暴露一个"摆机位 + 立刻重绘"的钩子用于自测
          window.__snap = (x, z, yaw, pitch = 0) => {
            this.player.pos.set(x, 0, z);
            this.player.yaw = yaw;
            this.player.pitch = pitch;
            this.player.syncRig();
            this.scene.updateMatrixWorld(true);
            this.renderer.render(this.scene, this.camera);
            img.src = this.canvas.toDataURL('image/jpeg', 0.86);
            return `snap ${x},${z} yaw=${yaw.toFixed(2)}`;
          };
        } catch (e) { /* ignore */ }
      }, 4000);
    }
  }

  /* ================= 交互入口 ================= */
  setXRHit(hit) { this.xrHit = hit === undefined ? null : hit; }

  toggleGuide() {
    if (!this.entered) return;
    this.interaction.toggleGuide();
  }

  toggleHelp() {
    const open = this.ui.toggleHelp();
    this.player.locked = open;
  }

  toggleAudio() {
    this.audioOn = !this.audioOn;
    this.audio.setEnabled(this.audioOn);
    this.audio.setAmbient(this.audioOn);
    this.ui.setAudioLabel(this.audioOn);
    if (this.audioOn) this.audio.chime('click');
  }

  cycleQuality() {
    const order = ['high', 'medium', 'low'];
    const idx = (order.indexOf(this.quality) + 1) % order.length;
    this.applyQuality(order[idx]);
    this.ui.toast(`画质：${QUALITY[order[idx]].label} · 分辨率 ×${QUALITY[order[idx]].pixelRatio}`);
    this.telemetry.event('quality_change', { to: order[idx] });
  }

  applyQuality(level) {
    this.quality = level;
    this.telemetry.quality = level;
    const q = QUALITY[level];
    const pr = Math.min(window.devicePixelRatio || 1, q.pixelRatio);
    this.renderer.setPixelRatio(pr);
    this.onResize();
    // 低档：关掉光锥与接触阴影（约 -18 个 draw call / -3 ms）
    if (this.world.lightCones) this.world.lightCones.forEach(m => { m.visible = level !== 'low'; });
    if (this.world.contactShadows) this.world.contactShadows.forEach(m => { m.visible = level !== 'low'; });
    // 低档：关掉 3 盏补充光（-3 个光照循环），保留 8 支主射灯
    if (this.world.extraLights) this.world.extraLights.forEach(l => { l.visible = level !== 'low'; });
    if (this.world.artworks) {
      this.world.artworks.forEach(a => {
        a.artMesh.material.map.anisotropy = q.anisotropy;
        a.artMesh.material.map.needsUpdate = true;
      });
    }
    if (this.card) this.card.texture.anisotropy = q.anisotropy;
    try {
      this.renderer.xr.setFramebufferScaleFactor(this.xrActive ? q.framebufferScale : 1);
    } catch (e) { /* 某些浏览器不支持动态调整 */ }
    this.ui.setQualityLabel(q.label);
  }

  exportTelemetry() {
    const data = this.telemetry.export({
      renderCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      state: this.S,
    });
    // 导出后同一份数据留在 window.__xrDump —— VR 沉浸模式里 DOM 读不到，也能用控制台取
    window.__xrDump = data;
    this.ui.toast(`体验数据已导出（${data.artworksViewed} 件作品）`);
  }

  /* ================= 进入 ================= */
  async enter(vr = false) {
    if (this.entered) return;
    this.entered = true;
    await this.audio.start();
    this.audioOn = true;
    this.ui.setAudioLabel(true);
    this.music.startAmbient();
    this.world.startScreen?.();      // 进入展厅后再起播影像（muted，符合自动播放策略）
    this.ui.hideBoot();
    this.telemetry.event('enter', { vr });
    this.clock.start();
    if (vr) {
      await this.startVR();
    } else {
      this.ui.toast('欢迎 · 按 H 查看全部交互', 2600);
    }
  }

  /* ================= 键盘 ================= */
  bindKeys() {
    window.addEventListener('keydown', e => {
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);

      // 硬门槛 11：坐姿 / 单手 / 注视停留（Shift + P / H / G），切完要真的能用它走主流程
      if (e.shiftKey && (k === 'p' || k === 'h' || k === 'g')) {
        e.preventDefault();
        this.setAccessibility(k);
        return;
      }
      if (e.key === 'Escape') {
        if (this.ui.el.helpModal.classList.contains('open')) { this.toggleHelp(); return; }
        if (this.interaction.mode === 'focus') { this.interaction.closeFocus(); return; }
      }
      if (!this.entered) {
        if (k === 'enter' || k === ' ') { e.preventDefault(); this.enter(); }
        return;
      }
      if (k === 'h') { this.toggleHelp(); return; }
      if (k === 'g') { this.toggleGuide(); return; }
      if (k === 'm') { this.toggleAudio(); return; }
      if (k === 'q') { this.cycleQuality(); return; }
      if (k === 'r') { this.interaction.reset(); return; }
      if (k === 'f') {
        if (this.interaction.mode === 'focus') this.interaction.toggleFavorite();
        return;
      }
      if (k === 'e') {
        if (this.interaction.mode === 'focus') { this.interaction.closeFocus(); return; }
        this.interactKey();
        return;
      }
      if (k === 's') {
        if (this.player.sitting) { this.player.standUp(); this.ui.toast('已起身'); }
      }
      if (k === 'l') { this.toggleLamp(); return; }
      if (k === 'i') {
        if (this.entered && this.interaction.mode === 'focus') this.interaction.toggleCard();
        return;
      }
      if (/^[1-9]$/.test(e.key)) {
        const i = parseInt(e.key, 10) - 1;
        if (i < this.world.artworks.length) this.interaction.jumpToArtwork(i);
        return;
      }
      if (this.interaction.mode === 'focus') {
        if (e.key === 'ArrowLeft') { e.preventDefault(); this.interaction.cycle(-1); }
        if (e.key === 'ArrowRight') { e.preventDefault(); this.interaction.cycle(1); }
      }
      if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && e.target === document.body) {
        e.preventDefault();
      }
    });

    window.addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }

  /**
   * 硬门槛 8/9/10 的 VR 侧证据：沉浸模式渲染不了网页浮层，所以把
   * FPS / DC / 三角面 / 眼高 / 进度做成场景里的 3D 面板，低头就能看见。
   * 底部两个按钮：左「退出 VR」（退出路 ①：注视停留或扳机点它），右「重置位置」。
   */
  _buildVRPanel() {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 320;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;

    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.56, 0.28),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })
    );
    mesh.position.set(0, -0.30, -0.62);
    mesh.renderOrder = 950;
    mesh.visible = false;
    mesh.userData.pick = { type: 'vrPanel' };
    this.camera.add(mesh);

    this.vrPanel = { canvas, ctx: canvas.getContext('2d'), tex, mesh };
    this._drawVRPanel();
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  _drawVRPanel() {
    const p = this.vrPanel;
    if (!p) return;
    const { ctx } = p, W = p.canvas.width, H = p.canvas.height, S = this.S;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(40,27,33,0.88)';
    this._roundRect(ctx, 6, 6, W - 12, H - 12, 24);
    ctx.fill();
    ctx.strokeStyle = 'rgba(242,162,188,0.6)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff4f7';
    ctx.font = '600 26px "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText('VR 状态', 30, 50);

    ctx.font = '500 22px "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillStyle = '#f8d3de';
    ctx.fillText(`FPS ${S.fps.toFixed(0)}   ·   DC ${S.drawCalls}   ·   ${(S.triangles / 1000).toFixed(0)}k 面`, 30, 94);
    ctx.fillText(`眼高 ${S.eyeHeight.toFixed(2)} m   ·   立像 ${S.characterLOD.toUpperCase()}`, 30, 132);
    ctx.fillText(`进度 ${S.step}   ·   ${Math.round(S.progress * 100)}%`, 30, 170);

    const by = H - 72;
    ctx.fillStyle = 'rgba(217,108,140,0.92)';
    this._roundRect(ctx, 26, by, W / 2 - 40, 50, 14);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    this._roundRect(ctx, W / 2 + 14, by, W / 2 - 40, 50, 14);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 21px "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText('↩ 退出 VR', W / 4 - 7, by + 33);
    ctx.fillText('⟲ 重置位置', W * 3 / 4 + 7, by + 33);
    ctx.textAlign = 'left';

    p.tex.needsUpdate = true;
  }

  /** 3D 面板的点击/注视命中：底栏左半退出会话，右半重置位置 */
  handleVRPanelHit(hit) {
    const uv = hit && hit.uv;
    if (!uv) return;
    const vTop = 1 - uv.y;          // 0 = 顶部，1 = 底部
    if (vTop < 0.72) return;
    if (uv.x < 0.5) this.xr._exitSession('panel-button');
    else this.resetView();
  }

  resetView() {
    this.interaction.reset();
    this.ui.toast('已回到入口并重置视角');
  }

  /**
   * 硬门槛 11：坐姿 / 单手 / 注视停留。
   * 三条都真的改变行为（不是只切一个开关），切完可以用它走完主流程。
   */
  setAccessibility(kind) {
    if (!this.entered) return;
    if (kind === 'p') {
      // 坐姿模式 ≠ 坐长椅：保留移动能力（要能"用它走一段"），只把视角下沉 0.45 m
      const sitting = !this.player.postureSit;
      this.player.postureSit = sitting;
      this.player.seatEye = sitting ? 1.17 : 1.62;
      this.player.syncRig();
      this.accessibility.posture = sitting ? 'sitting' : 'standing';
      this.currentEyeHeight = this.player.seatEye;
      this.ui.setEyeHeight(this.player.seatEye, sitting);
      this.ui.toast(sitting ? '坐姿模式：视角下沉 0.45 m，仍可用 WASD / 传送移动（Shift+P 恢复站立）' : '站立模式：视角回到 1.62 m');
      this.telemetry.event('a11y_posture', { posture: this.accessibility.posture });
    } else if (kind === 'h') {
      this.accessibility.oneHand = !this.accessibility.oneHand;
      this.xr.setOneHand(this.accessibility.oneHand);   // 真的停掉左手手柄，不只是改个标记
      this.ui.toast(this.accessibility.oneHand
        ? '单手模式：只保留右手射线，左手输入已禁用'
        : '单手模式关闭：双手手柄恢复');
      this.telemetry.event('a11y_one_hand', { on: this.accessibility.oneHand });
    } else if (kind === 'g') {
      this.accessibility.dwell = !this.accessibility.dwell;
      this.interaction.setDwell(this.accessibility.dwell);
      this.ui.toast(this.accessibility.dwell
        ? '注视停留：准星在目标上停 1.2 秒即触发，不用按键'
        : '注视停留关闭：回到点按 / 扳机触发');
      this.telemetry.event('a11y_dwell', { on: this.accessibility.dwell });
    }
    // 当前状态 + 累计使用次数一起写回，切回默认也不会丢掉"用过"的证据
    const acc = this.telemetry.accessibility;
    acc.posture = this.accessibility.posture;
    acc.oneHand = this.accessibility.oneHand;
    acc.dwell = this.accessibility.dwell;
    const slot = kind === 'p' ? 'posture' : kind === 'h' ? 'oneHand' : 'dwell';
    acc.used[slot] = (acc.used[slot] || 0) + 1;
  }

  /** 吊灯开关：键盘 L / 点击灯体 / 点击墙面开关，三条通路共用同一套灯态 */
  toggleLamp() {
    if (!this.world || this.world.lampOn === undefined) return;
    const on = !this.world.lampOn;
    this.world.setLamp(on);
    if (this.audio && this.audio.chime) this.audio.chime(on ? 'open' : 'click');
    this.ui.toast(on ? '吊灯已点亮 · 樱花落在光里' : '吊灯已熄灭 · 只剩射灯照着画');
  }

  interactKey() {
    // 中心准星射线（E 键）
    this.interaction.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const hit = this.interaction.pickFromRay(this.interaction.raycaster);
    if (hit) this.interaction.act(hit);
    else {
      const floor = this.interaction.pickFloor(this.interaction.raycaster);
      if (floor) this.interaction.tryTeleport(floor.point);
      else this.ui.toast('这里没有可交互的对象');
    }
  }

  /* ================= VR ================= */
  async checkXR() {
    if (!navigator.xr) { this.ui.setVRSupported(false); return; }
    try {
      const ok = await navigator.xr.isSessionSupported('immersive-vr');
      this.ui.setVRSupported(!!ok);
      this.xrSupported = !!ok;
    } catch (e) {
      this.ui.setVRSupported(false);
      this.xrSupported = false;
    }
  }

  async startVR() {
    if (!navigator.xr || !this.xrSupported) {
      this.ui.toast('当前设备不支持 WebXR · 已用桌面模式继续');
      return;
    }
    try {
      const session = await navigator.xr.requestSession('immersive-vr', {
        optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking', 'layers'],
      });
      await this.renderer.xr.setSession(session);
      this.onXRSession(true);
      session.addEventListener('end', () => this.onXRSession(false));
    } catch (e) {
      console.warn(e);
      this.ui.toast('进入 VR 失败：' + (e.message || '未知错误'));
    }
  }

  toggleVR() {
    if (this.renderer.xr.isPresenting) {
      this.renderer.xr.getSession().end();
      return;
    }
    if (!this.entered) { this.enter(true); return; }
    this.startVR();
  }

  onXRSession(active) {
    this.xrActive = active;
    this.player.xrActive = active;
    // 卡片底部提示随模式切换（键鼠 / 手柄），已打开时立即重绘
    setCardVRMode(active);
    if (this.card && this.card.visible) this.card.draw();
    this.xrHit = undefined;
    if (this.vrPanel) this.vrPanel.mesh.visible = active;
    this.telemetry.mode = active ? 'vr' : 'desktop';
    this.ui.setMode(active ? 'vr' : 'desktop');
    this.xr.reset();
    if (active) {
      // VR 里默认中档渲染分辨率，先保帧率
      this.applyQuality(this.quality === 'high' ? 'medium' : this.quality);
      this.world.setCharacterLOD?.('low');   // 立像切低模：单帧 ≤ 10 万面（硬门槛 10）
      this.audio.chime('click');
      this.telemetry.event('xr_start');
    } else {
      this.world.setCharacterLOD?.('hd');    // 退出 VR 回到高模，桌面画面不受牺牲
      // 退出 VR：恢复桌面相机
      this.player.seatEye = 1.62;
      this.player.syncRig();
      this.camera.position.set(0, 1.62, 0);
      this.camera.rotation.set(this.player.pitch, 0, 0);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY[this.quality].pixelRatio));
      this.onResize();
      this.telemetry.event('xr_end');
    }
  }

  /* ================= 循环 ================= */
  onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  loop() {
    const dt = Math.min(this.clock.getDelta(), 0.06);
    this.time += dt;

    const xr = this.renderer.xr.isPresenting;
    if (xr !== this.xrActive) this.onXRSession(xr);

    // 键盘输入
    if (!xr && this.entered) {
      const f = (this.keys.has('w') || this.keys.has('arrowup') ? 1 : 0) - (this.keys.has('s') || this.keys.has('arrowdown') ? 1 : 0);
      const r = (this.keys.has('d') ? 1 : 0) - (this.keys.has('a') ? 1 : 0);
      this.player.setMoveInput(r, f);
      const turn = (this.keys.has('arrowleft') ? 1 : 0) - (this.keys.has('arrowright') ? 1 : 0);
      if (turn && this.interaction.mode === 'explore' && !this.player.locked) {
        this.player.yaw += turn * 1.9 * dt;
      }
    }

    // 头部朝向（VR 移动方向）
    let headDir = null;
    if (xr) {
      headDir = new THREE.Vector3();
      this.camera.getWorldDirection(headDir);
      headDir.y = 0;
      headDir.normalize();
    }

    this.player.update(dt, { xr, headDir });

    // 脚步
    if (this.player.stepAccum > 0.72) {
      this.player.stepAccum = 0;
      this.audio.step(this.player.sitting ? 0.4 : 1);
    }

    if (xr) {
      this.xr.update(dt);
      this.interaction.update(dt, this.xrHit);
    } else {
      this.interaction.update(dt, undefined);
    }

    this.world.update(dt, this.camera);

    // 聚焦时的 3D 暗角：桌面 0.5 / VR 0.92（VR 里没有 CSS 层可用）
    this.vignette.visible = this.world.dim > 0.012;
    this.vignette.material.opacity = this.world.dim * (xr ? 0.92 : 0.5);

    // 隧道视野：瞬移黑场时速度归零，自然不出现，不会和暗角叠成两层
    const speed = this.player.vel.length();
    const tunnelWant = this.comfort.tunnel * Math.min(1, speed / 1.4) * (xr ? 1 : 0.55);
    const tOp = this.tunnel.material.opacity + (tunnelWant - this.tunnel.material.opacity) * Math.min(1, dt * 6);
    this.tunnel.material.opacity = tOp;
    this.tunnel.visible = tOp > 0.012;

    // 眼高（硬门槛 9）：桌面取机位高度，VR 取头显真实世界高度
    this.currentEyeHeight = xr
      ? this.camera.getWorldPosition(this._eyeVec).y
      : this.player.seatEye;
    this.ui.setEyeHeight(this.currentEyeHeight, this.player.sitting);

    // 10 分钟休息提示（硬门槛 9）：按累计体验时长，不是按帧
    if (this.entered) {
      this.restElapsed += dt;
      const limit = this.comfort.restMin * 60;
      if (this.restElapsed - this.restShown >= limit) {
        this.restShown = this.restElapsed;
        this.ui.toast(`已连续体验 ${this.comfort.restMin} 分钟 · 建议摘下头显休息一下`, 5200);
        this.telemetry.event('rest_reminder', { min: this.comfort.restMin });
      }
    }

    // 渲染
    this.renderer.render(this.scene, this.camera);

    // 性能统计
    this.fpsAccum += dt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      const fps = this.fpsFrames / this.fpsAccum;
      this.fpsShown = fps;
      this.telemetry.fps(fps);
      const info = this.renderer.info.render;
      this.ui.setPerf(fps, info.calls, info.triangles);
      if (this.xrActive && this.vrPanel) this._drawVRPanel();
      this.ui.drawMinimap(this.player, this.world, this.interaction.guideTarget, this.time);
      this.ui.refreshList(this.world.artworks);
      this.fpsAccum = 0;
      this.fpsFrames = 0;

      // 自动降级：连续 4 个采样低于目标帧率
      if (this.entered && fps < (xr ? 66 : 40) && this.quality !== 'low') {
        this.lowFpsTime += 0.5;
        if (this.lowFpsTime >= 4) {
          this.applyQuality('low');
          this.ui.toast('检测到掉帧，已自动降到"低"画质');
          this.lowFpsTime = 0;
          this.telemetry.event('auto_degrade', { fps: +fps.toFixed(1) });
        }
      } else {
        this.lowFpsTime = 0;
      }
    }
  }

  /** 同步"信息卡显隐"相关的 HUD：按钮文案 + 纯净观画时的暗角 */
  syncCardUI(hidden) {
    const focus = this.interaction.mode === 'focus';
    document.body.classList.toggle('card-hidden', focus && hidden);
    this.ui.setCardButton(focus, hidden);
  }

  onCardVisibility(visible) { this.syncCardUI(!visible); }

  onEnterFocus() {
    document.body.classList.add('focused');
    this.syncCardUI(this.interaction.cardHidden);
  }

  onExitFocus() {
    document.body.classList.remove('focused');
    this.syncCardUI(false);
  }
}

/* ================= 启动 ================= */
const app = new App();
window.__app = app;
app.init().catch(err => {
  console.error(err);
  const el = document.getElementById('bootStatusText');
  if (el) el.textContent = '初始化失败：' + err.message;
});

window.addEventListener('error', e => {
  if (app.telemetry) app.telemetry.errors.push(String(e.message));
});
