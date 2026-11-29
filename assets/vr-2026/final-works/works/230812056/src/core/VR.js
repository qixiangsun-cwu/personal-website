import * as THREE from 'three';

/**
 * VR 支持：相机 rig + 双手柄 + 头显内 HUD
 *
 * 设计要点：
 *  - 相机挂在 rig（dolly）下。桌面模式 rig 恒为单位阵，行为与原来一致；
 *    VR 模式下 Player 把位置/朝向写到 rig，头显只管相机局部姿态。
 *  - 手柄同样挂到 rig 下，与相机处于同一参考系。
 *  - 左摇杆平移（朝头显看的方向），右摇杆 45° 快速转向（防晕）。
 *  - 扳机 = 左键（抛竿/提竿/收线/收鱼/用东西），侧握 = 「用」/ 放生，
 *    A = 收竿取竿，B = 坐下，X = 换时辰，Y = 声音开关。
 *  - DOM 界面在头显里看不见，HUD 用 CanvasTexture 画在一块面板上，
 *    内容直接从现有 UI 元素里取，桌面 / VR 永远同步。
 */
export class VR {
  constructor(app) {
    this.app = app;
    this.renderer = app.engine.renderer;
    this.active = false;
    this.supported = false;

    this.rig = new THREE.Group();
    this.rig.name = 'vr-rig';

    this.controllers = [];       // { obj, grip, hand, gamepad }
    this._prevButtons = [{}, {}];
    this._snapCooldown = 0;
    this._v = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._ray = new THREE.Raycaster();

    this._quality = null;        // XR 会话期间的画质降载快照（退出时原样恢复）
    this._exitHold = 0;          // 双柄同时按 B + Y 的长按退出计时
    this._hudP = new THREE.Vector3();
    this._hudQ = new THREE.Quaternion();
    this._hudRQ = new THREE.Quaternion();
  }

  /** 建 rig、手柄、HUD，并探测设备 */
  init() {
    const app = this.app;

    // 相机改挂到 rig 下（rig 初始为单位阵，桌面行为不变）
    this.rig.add(app.camera);
    app.scene.add(this.rig);

    this._buildControllers();
    this._buildHUD();
    this._buildReticle();

    // 会话进出
    this.renderer.xr.addEventListener('sessionstart', () => this._onStart());
    this.renderer.xr.addEventListener('sessionend', () => this._onEnd());

    // VR 入口常驻：检测到头显就进会话，没检测到也要看得见、点得开。
    // 答辩用的普通电脑通常没有头显，旧版把按钮直接隐藏，等于没有 WebXR。
    const btn = document.querySelector('#xr-btn');
    if (!btn) return;
    const markFallback = () => {
      btn.classList.add('available', 'fallback');
      btn.title = '未检测到 VR 头显 · 点击查看进入方式与手柄说明';
    };
    btn.addEventListener('click', () => {
      if (this.supported) this.toggle();
      else this.openGuide();
    });
    if (!navigator.xr || !navigator.xr.isSessionSupported) { markFallback(); return; }
    navigator.xr.isSessionSupported('immersive-vr').then((ok) => {
      if (!ok) { markFallback(); return; }
      this.supported = true;
      btn.classList.add('available');
      btn.classList.remove('fallback');
      btn.title = '进入 VR（左摇杆走 · 右摇杆转 · 扳机抛竿）';
    }).catch(markFallback);
  }

  /** 没有头显时打开的说明卡：怎么演示、手柄怎么按、做了哪些取舍 */
  openGuide() {
    // ui.open 会派发 ui-open，指针锁统一在那里释放；不暂停，读完就能接着玩
    this.app.ui.open('xr-guide');
  }

  async toggle() {
    if (this.active) {
      this.renderer.xr.getSession()?.end();
      return;
    }
    try {
      this.renderer.xr.enabled = true;
      const session = await navigator.xr.requestSession('immersive-vr', {
        optionalFeatures: ['local-floor', 'bounded-floor']
      });
      await this.renderer.xr.setSession(session);
    } catch (err) {
      this.app.ui.toast('这个设备进不了 VR', 2.4);
      void err;
    }
  }

  // ---------- 手柄 ----------
  _buildControllers() {
    for (let i = 0; i < 2; i++) {
      const obj = this.renderer.xr.getController(i);
      const grip = this.renderer.xr.getControllerGrip(i);
      const rec = { obj, grip, hand: 'unknown', gamepad: null, index: i };

      obj.addEventListener('connected', (e) => {
        rec.hand = e.data.handedness || 'unknown';
        rec.gamepad = e.data.gamepad || null;
        this._dressController(rec);
        // 右手指认后，把鱼竿挂到右手上
        if (rec.hand === 'right' && this.active) this._attachRod(rec);
      });
      obj.addEventListener('disconnected', () => {
        rec.hand = 'unknown';
        rec.gamepad = null;
        this._undressController(rec);
      });

      obj.addEventListener('selectstart', () => this._onTrigger(true));
      obj.addEventListener('selectend', () => this._onTrigger(false));
      obj.addEventListener('squeezestart', () => this._onSqueeze());

      this.rig.add(obj);
      this.rig.add(grip);
      this.controllers.push(rec);
    }
  }

  /** 手柄可视化：一小节握柄 + 一道细细的指向光 */
  _dressController(rec) {
    this._undressController(rec);
    const g = new THREE.Group();
    g.name = 'vr-hand';

    const mat = new THREE.MeshStandardMaterial({ color: 0x6b5a44, roughness: 0.7 });
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.1, 8), mat);
    handle.rotation.x = -0.5;
    g.add(handle);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.02, 0.004, 6, 16),
      new THREE.MeshStandardMaterial({ color: 0x9a8a6a, roughness: 0.5, metalness: 0.4 })
    );
    ring.position.set(0, 0.02, -0.02);
    g.add(ring);

    // 指向光：右手长一点（用来指门），左手短
    const len = rec.hand === 'right' ? 3.2 : 0.6;
    const laser = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0016, 0.0016, len, 4, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfff2d8, transparent: true, opacity: 0.28, depthWrite: false
      })
    );
    laser.rotation.x = -Math.PI / 2;
    laser.position.z = -len / 2;
    g.add(laser);

    rec.obj.add(g);
    rec.visual = g;
  }

  _undressController(rec) {
    if (rec.visual) {
      rec.obj.remove(rec.visual);
      rec.visual = null;
    }
  }

  // ---------- 头显内 HUD ----------
  _buildHUD() {
    const cvs = document.createElement('canvas');
    cvs.width = 640;
    cvs.height = 360;
    this._hudCanvas = cvs;
    this._hudCtx = cvs.getContext('2d');
    this._hudTex = new THREE.CanvasTexture(cvs);
    this._hudTex.colorSpace = THREE.SRGBColorSpace;

    const mat = new THREE.MeshBasicMaterial({
      map: this._hudTex, transparent: true, depthTest: false, depthWrite: false
    });
    this.hud = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.349), mat);
    this.hud.position.set(0, -0.34, -1.08);
    this.hud.renderOrder = 999;
    this.hud.visible = false;
    this.app.camera.add(this.hud);
  }

  _buildReticle() {
    const dot = new THREE.Mesh(
      new THREE.CircleGeometry(0.0038, 16),
      new THREE.MeshBasicMaterial({
        color: 0xfff6e0, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false
      })
    );
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.0075, 0.0095, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfff6e0, transparent: true, opacity: 0.4, depthTest: false, depthWrite: false
      })
    );
    dot.position.z = -1.1;
    ring.position.z = -1.1;
    dot.renderOrder = 998;
    ring.renderOrder = 998;
    dot.visible = ring.visible = false;
    this.app.camera.add(dot);
    this.app.camera.add(ring);
    this._reticle = [dot, ring];
  }

  // ---------- 会话进出 ----------
  _onStart() {
    const app = this.app;
    this.active = true;
    app.player.vrActive = true;
    app.player.rig = this.rig;

    // rig 落到玩家当前站位，头显从这儿开始
    app.player.apply();

    // 进 VR 直接开玩：标题界面是 DOM，头显里看不见
    this.app.audio.init();
    if (!app.started) app.start();
    app.ui.closeAll();
    app.ui.showHUD(false);           // DOM HUD 头显里没用，桌面上也先收起来
    app.ui.reticle(false);

    this.hud.visible = true;
    this._reticle.forEach((m) => { m.visible = true; });
    document.querySelector('#xr-btn')?.classList.add('on');

    // 鱼竿挂到右手柄；还没认出手柄就先挂 1 号
    const right = this.controllers.find((c) => c.hand === 'right') || this.controllers[1];
    this._attachRod(right);

    app.ui.toast('扳机抛竿 · 侧握用东西 · 左摇杆走 · 右摇杆转', 4);
  }

  _onEnd() {
    const app = this.app;
    this.active = false;
    app.player.vrActive = false;
    app.input.mouse.left = false;
    app.input.vrAxis = null;

    // 鱼竿还给相机
    this._detachRod();

    // rig 归位，相机交还给桌面控制
    this.rig.position.set(0, 0, 0);
    this.rig.rotation.set(0, 0, 0);
    app.player.apply();

    this.hud.visible = false;
    this._reticle.forEach((m) => { m.visible = false; });
    document.querySelector('#xr-btn')?.classList.remove('on');
    if (app.started) {
      app.ui.showHUD(true);
      app.ui.reticle(true);
      // 摘下头显先停在暂停页，别让摘下头盔后画面还在自己跑
      app.pauseGame('vr');
    }
  }

  _attachRod(rec) {
    const rod = this.app.rod;
    if (!rod || !rec) return;
    rod.vrMode = true;
    rec.grip.add(rod.root);
    this._rodHolder = rec;
  }

  _detachRod() {
    const rod = this.app.rod;
    if (!rod) return;
    rod.vrMode = false;
    this.app.camera.add(rod.root);
    rod.root.position.copy(rod.basePos);
    rod.root.rotation.copy(rod.baseRot);
    this._rodHolder = null;
  }

  // ---------- 手柄动作 ----------
  _onTrigger(down) {
    const app = this.app;
    if (!this.active) return;
    app.input.mouse.left = down;

    // 有整屏文字（旧物信 / 结局）时，扳机 = 点掉它
    if (down && this._dismissOverlay()) return;

    if (down) {
      if (!app.started || app.paused) return;
      // 右手柄指着门：直接过去（比视线中心更符合直觉）
      if (!app.canCast() && app.fishing.phase === 'idle' && this._aimDoor()) return;
      if (app.worldClick(null)) return;
      app.fishing.onLeftDown();
    } else {
      app.fishing.onLeftUp();
    }
  }

  _onSqueeze() {
    const app = this.app;
    if (!this.active || !app.started || app.paused) return;
    if (this._dismissOverlay()) return;

    // 鱼上岸：侧握 = 放回水里
    if (app.fishing.phase === 'landed') {
      app.fishing.onRightDown();
      return;
    }
    // 其余时候侧握 = 「用眼前的东西」：先门，再手边
    if (app.fishing.phase !== 'idle') return;
    if (app.worldClick(null)) return;
    if (!app.interact.trigger()) app.ui.toast('这里没什么可用的', 1.5);
  }

  /** 用手柄指向光选门：够近才算数 */
  _aimDoor() {
    const app = this.app;
    const rec = this.controllers.find((c) => c.hand === 'right') || this.controllers[1];
    if (!rec) return false;

    this._ray.ray.origin.setFromMatrixPosition(rec.obj.matrixWorld);
    this._ray.ray.direction.set(0, 0, -1).transformDirection(rec.obj.matrixWorld);
    const door = app.house.pickDoor(this._ray);
    if (!door) return false;
    if (app.doorDist(door) > 3.6) return false;

    app.goThroughDoor(door.id);
    return true;
  }

  /** 整屏文字层（旧物信 / 结局）在 VR 里画到 HUD，扳机/侧握关闭 */
  _dismissOverlay() {
    const app = this.app;
    const letterOpen = app.ui.el.letter.classList.contains('show');
    const endingOpen = app.ui.el.ending.classList.contains('show');
    if (letterOpen) {
      document.querySelector('#letter .btn-ghost')?.click();
      return true;
    }
    if (endingOpen) {
      document.querySelector('#btn-again')?.click();
      return true;
    }
    return false;
  }

  _pulse(hand, ms = 60, strength = 0.6) {
    const rec = this.controllers.find((c) => c.hand === hand);
    const actuator = rec?.gamepad?.hapticActuators?.[0];
    if (actuator && actuator.pulse) {
      try { actuator.pulse(strength, ms); } catch (e) { void e; }
    }
  }

  // ---------- 每帧 ----------
  update(dt) {
    if (!this.active) return;
    const app = this.app;
    const session = this.renderer.xr.getSession();

    // 摇杆与按键
    let moveX = 0, moveZ = 0, turn = 0;
    if (session) {
      for (const src of session.inputSources) {
        const gp = src.gamepad;
        if (!gp) continue;
        // xr-standard 映射：摇杆在 axes[2]/axes[3]，有的设备只有 [0]/[1]
        const ax = gp.axes.length >= 4 ? (gp.axes[2] || 0) : (gp.axes[0] || 0);
        const ay = gp.axes.length >= 4 ? (gp.axes[3] || 0) : (gp.axes[1] || 0);
        if (src.handedness === 'left') { moveX += ax; moveZ += ay; }
        else turn += ax;

        this._pollButtons(src, gp);
      }
    }

    // 死区
    const dz = (v) => (Math.abs(v) < 0.13 ? 0 : v);
    moveX = dz(moveX);
    moveZ = dz(moveZ);
    app.input.vrAxis = (moveX || moveZ) ? { x: moveX, z: moveZ } : null;

    // 快速转向：45° 一跳
    this._snapCooldown -= dt;
    if (Math.abs(turn) > 0.65 && this._snapCooldown <= 0) {
      app.player.yaw -= Math.sign(turn) * Math.PI / 4;
      this._snapCooldown = 0.28;
      this._pulse('right', 30, 0.3);
    }

    // 咬钩 / 上岸震动
    const ph = app.fishing.phase;
    if (ph !== this._lastPhase) {
      if (ph === 'bite') this._pulse('right', 220, 1.0);
      if (ph === 'landed') { this._pulse('right', 120, 0.8); this._pulse('left', 120, 0.8); }
      this._lastPhase = ph;
    }
    if (ph === 'fight' && app.fishing.struggle > 0) {
      this._fightPulse = (this._fightPulse || 0) - dt;
      if (this._fightPulse <= 0) {
        this._pulse('right', 80, 0.45);
        this._fightPulse = 0.22;
      }
    }

    // HUD 分频：进度条/警报要跟手，其余 12Hz 就够（省头显 CPU）
    const urgent = ['charge', 'bite', 'fight', 'landed'].includes(ph);
    this._hudT = (this._hudT || 0) + dt;
    if (urgent || this._hudT >= 0.08) {
      this._hudT = 0;
      this._drawHUD();
    }
  }

  _pollButtons(src, gp) {
    const app = this.app;
    const idx = src.handedness === 'left' ? 0 : 1;
    const prev = this._prevButtons[idx];
    // xr-standard: 4 = A/X, 5 = B/Y
    const now = { 4: !!gp.buttons[4]?.pressed, 5: !!gp.buttons[5]?.pressed };

    for (const code of [4, 5]) {
      if (now[code] && !prev[code]) {
        if (src.handedness === 'right' && code === 4) app.toggleRod();           // A
        if (src.handedness === 'right' && code === 5) {                          // B
          if (app.fishing.phase === 'idle') {
            const s = app.player.toggleSit();
            app.ui.toast(s ? '坐下了' : '站起来', 1.4);
          }
        }
        if (src.handedness === 'left' && code === 4) app.nextTime();             // X
        if (src.handedness === 'left' && code === 5) {                           // Y
          const m = app.audio.toggle();
          app.ui.toast(m ? '声音关了' : '声音开了', 1.4);
        }
      }
      prev[code] = now[code];
    }
  }

  // ---------- HUD 绘制 ----------
  _drawHUD() {
    const app = this.app;
    const ui = app.ui;
    const ctx = this._hudCtx;
    const W = this._hudCanvas.width;
    const H = this._hudCanvas.height;

    ctx.clearRect(0, 0, W, H);

    // 底板
    ctx.fillStyle = 'rgba(24, 30, 30, 0.62)';
    this._rr(ctx, 0, 0, W, H, 26);
    ctx.fill();

    const phase = app.fishing.phase;
    const letterOpen = ui.el.letter.classList.contains('show');
    const endingOpen = ui.el.ending.classList.contains('show');

    // 顶行：天数 / 时段 / 时钟
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(255, 244, 220, 0.65)';
    ctx.font = '22px "Microsoft YaHei", sans-serif';
    const head = `第 ${app.state.day} 天 · ${ui.el.sideLabel.textContent} ${ui.el.sideClock.textContent}`;
    ctx.fillText(head, 26, 18);

    // 整屏文字层优先
    if (letterOpen || endingOpen) {
      ctx.fillStyle = '#fff2d8';
      ctx.font = 'bold 34px "Microsoft YaHei", sans-serif';
      const title = letterOpen ? ui.el.letterTitle.textContent : ui.el.endTitle.textContent;
      ctx.fillText(title, 26, 66);
      ctx.font = '24px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = 'rgba(255, 242, 216, 0.92)';
      const body = letterOpen ? ui.el.letterText.textContent : ui.el.endText.textContent;
      this._wrap(ctx, body.split('\n').slice(0, 4).join('\n'), 26, 116, W - 52, 34);
      ctx.fillStyle = 'rgba(255, 220, 160, 0.8)';
      ctx.font = '22px "Microsoft YaHei", sans-serif';
      ctx.fillText('扣扳机继续', 26, H - 46);
      this._hudTex.needsUpdate = true;
      return;
    }

    // 中部：按钓鱼阶段给信息
    if (phase === 'charge') {
      this._label(ctx, '蓄力', 26, 66);
      this._bar(ctx, 26, 106, W - 52, 26, app.fishing.power, '#ffd9a0');
      this._label(ctx, '松开扳机抛出去', 26, 150, 'rgba(255,242,216,0.75)');
    } else if (phase === 'bite') {
      ctx.fillStyle = (Math.floor(performance.now() / 160) % 2) ? '#ffd9a0' : '#ff9a70';
      ctx.font = 'bold 52px "Microsoft YaHei", sans-serif';
      ctx.fillText('！ 提竿', 26, 78);
      this._label(ctx, '扣扳机', 26, 152, 'rgba(255,242,216,0.75)');
    } else if (phase === 'fight') {
      const f = app.fishing.current;
      this._label(ctx, `${f ? f.name : '鱼'} · 收线`, 26, 62);
      this._bar(ctx, 26, 100, W - 52, 20, app.fishing.progress, '#9fe0c8');
      const tn = Math.min(1, app.fishing.tension + app.fishing.over * 0.25);
      this._bar(ctx, 26, 132, W - 52, 14, tn, tn > 0.78 ? '#e8765c' : '#ffd9a0');
      this._label(ctx, '按住扳机收线 · 鱼挣扎时松开', 26, 162, 'rgba(255,242,216,0.75)');
    } else if (phase === 'landed') {
      const d = app.fishing.landedData;
      ctx.fillStyle = '#fff2d8';
      ctx.font = 'bold 38px "Microsoft YaHei", sans-serif';
      ctx.fillText(d ? d.type.name : '钓到了', 26, 64);
      ctx.font = '24px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = 'rgba(255,242,216,0.85)';
      if (d) ctx.fillText(`${d.len.toFixed(2)} m · ${d.weight.toFixed(2)} kg${d.isNew ? ' · 第一次见' : ''}`, 26, 116);
      this._label(ctx, '扳机收进鱼篓 · 侧握放回水里', 26, 160, 'rgba(255,220,160,0.85)');
    } else {
      // 平时：提示 + 手边 + 最近一句
      const hint = ui.el.hint.classList.contains('on') ? ui.el.hint.textContent : '';
      const near = (ui.el.sideNear.textContent || '').trim();
      const recent = ui.logs[0]?.text || '';
      ctx.fillStyle = 'rgba(255, 242, 216, 0.92)';
      ctx.font = '26px "Microsoft YaHei", sans-serif';
      if (hint) this._wrap(ctx, this._vrspeak(hint), 26, 62, W - 52, 34);
      else if (near) this._wrap(ctx, this._vrspeak(near), 26, 62, W - 52, 34);
      else if (recent) this._wrap(ctx, recent, 26, 62, W - 52, 34);
      else this._wrap(ctx, '走到水边，扣扳机抛一竿。', 26, 62, W - 52, 34);
    }

    // 底行：toast / 目标
    const toast = ui.el.toast.classList.contains('on') ? ui.el.toast.textContent : '';
    ctx.font = '23px "Microsoft YaHei", sans-serif';
    if (toast) {
      ctx.fillStyle = '#ffe9c0';
      this._wrap(ctx, this._vrspeak(toast), 26, H - 84, W - 52, 30);
    } else {
      ctx.fillStyle = 'rgba(255, 244, 220, 0.5)';
      const goal = `图鉴 ${ui.el.goalFish.textContent} · 旧物 ${ui.el.goalRelic.textContent} · 鱼篓 ${ui.el.goalCreel.textContent}`;
      ctx.fillText(goal, 26, H - 44);
    }

    this._hudTex.needsUpdate = true;
  }

  /** 桌面措辞 → 头显措辞：左键/右键/F/E 换成手柄上的键 */
  _vrspeak(text) {
    return String(text)
      .replace(/按住左键/g, '按住扳机')
      .replace(/点左键/g, '扣扳机')
      .replace(/左键/g, '扳机')
      .replace(/点右键/g, '侧握')
      .replace(/右键/g, '侧握')
      .replace(/按 F/g, '按 A 键')
      .replace(/按 F 取竿/g, '按 A 键取竿')
      .replace(/按 E/g, '按侧握键')
      .replace(/按 Tab/g, '（桌面按 Tab）');
  }

  _label(ctx, text, x, y, color = '#fff2d8') {
    ctx.fillStyle = color;
    ctx.font = '26px "Microsoft YaHei", sans-serif';
    ctx.fillText(text, x, y);
  }

  _bar(ctx, x, y, w, h, k, color) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    this._rr(ctx, x, y, w, h, h / 2);
    ctx.fill();
    if (k > 0.01) {
      ctx.fillStyle = color;
      this._rr(ctx, x, y, Math.max(h, w * Math.min(1, k)), h, h / 2);
      ctx.fill();
    }
  }

  _rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /** 简单换行（中英文混排，按字符宽度量） */
  _wrap(ctx, text, x, y, maxW, lineH) {
    let line = '';
    let yy = y;
    for (const ch of String(text)) {
      if (ch === '\n') {
        ctx.fillText(line, x, yy);
        line = '';
        yy += lineH;
        continue;
      }
      if (ctx.measureText(line + ch).width > maxW) {
        ctx.fillText(line, x, yy);
        line = ch;
        yy += lineH;
      } else {
        line += ch;
      }
    }
    if (line) ctx.fillText(line, x, yy);
    return yy;
  }
}
