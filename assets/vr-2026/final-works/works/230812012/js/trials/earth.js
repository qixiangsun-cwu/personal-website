(function (global) {
  function create(ctx) {
    const {
      THREE, scene, camera, state, clickables, add, stone, stoneDark, stoneWarm,
      gold, iron, burst, toast, updateHUD
    } = ctx;

    const earthScene = {};
    const colliders = [];

    // ===== 尺度反差：巨盘 / 掌中盘 =====
    const PANEL_W = 11, PANEL_H = 7;
    const HALF_W = PANEL_W / 2, HALF_H = PANEL_H / 2;
    const BALL_R = 0.34;
    const WALL_T = 0.22;
    const WALL_H = 0.44;
    const TILT_MAX = 0.19;      // 最大倾角（弧度，约 11°），倾斜更明显
    const A_MAX = 17.0;         // 满倾斜时的平面加速度（单位/秒²），球滚得更快
    const DRAG_K = 0.5;         // 线性阻尼：越小越顺滑，球滚得越快
    const MINI_SCALE = 0.16;
    const TABLE_TOP = 1.10;     // 桌面高度
    // 石盘贴着桌面放：下方只留一个矮支点（约 0.34），
    // 看起来是"放在桌上的石盘"，而不是悬浮的大板子；
    // 0.34 保证满倾斜 + 对角倾斜时盘角不擦到桌面
    const TRAY_LIFT = TABLE_TOP + 0.34;

    const BORDER_X = HALF_W - 0.26;
    const BORDER_Y = HALF_H - 0.26;
    const START = { x: -4.55, y: 2.86 };
    const GOAL = { x: 4.20, y: -2.86 };

    // 迷宫墙体：x 向右、y 向上，与巨盘/迷你盘共用同一套数据
    const WALLS = [
      // 外框
      { x1: -BORDER_X, y1: BORDER_Y, x2: BORDER_X, y2: BORDER_Y },
      { x1: -BORDER_X, y1: -BORDER_Y, x2: BORDER_X, y2: -BORDER_Y },
      { x1: -BORDER_X, y1: -BORDER_Y, x2: -BORDER_X, y2: BORDER_Y },
      { x1: BORDER_X, y1: -BORDER_Y, x2: BORDER_X, y2: BORDER_Y },
      // 三层挡板：开口左右交替，必须来回倾斜
      { x1: -BORDER_X, y1: 1.22, x2: 1.90, y2: 1.22 },
      { x1: -1.90, y1: -0.52, x2: BORDER_X, y2: -0.52 },
      { x1: -BORDER_X, y1: -2.28, x2: 1.65, y2: -2.28 }
    ];
    const STUDS = [
      { x: 4.62, y: 0.36, r: 0.26 },
      { x: -4.40, y: -1.40, r: 0.26 }
    ];

    function boardTexture() {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 326;
      const g2 = c.getContext('2d');
      const grad = g2.createLinearGradient(0, 0, 0, 326);
      grad.addColorStop(0, '#2b2723');
      grad.addColorStop(1, '#1d1a18');
      g2.fillStyle = grad;
      g2.fillRect(0, 0, 512, 326);
      // 凿痕
      for (let i = 0; i < 220; i++) {
        g2.strokeStyle = `rgba(210,180,130,${0.02 + Math.random() * 0.05})`;
        g2.lineWidth = 1 + Math.random();
        const x = Math.random() * 512, y = Math.random() * 326;
        g2.beginPath();
        g2.moveTo(x, y);
        g2.lineTo(x + (Math.random() - 0.5) * 40, y + (Math.random() - 0.5) * 40);
        g2.stroke();
      }
      // 同心刻纹
      const cx = 256, cy = 163;
      for (let r = 40; r <= 230; r += 38) {
        g2.beginPath();
        g2.arc(cx, cy, r, 0, Math.PI * 2);
        g2.strokeStyle = 'rgba(216,178,90,0.10)';
        g2.lineWidth = 2;
        g2.stroke();
      }
      // 起点与终点刻印
      g2.fillStyle = 'rgba(216,178,90,0.22)';
      g2.beginPath();
      g2.arc(35, 40, 16, 0, Math.PI * 2);
      g2.fill();
      g2.beginPath();
      g2.arc(452, 262, 26, 0, Math.PI * 2);
      g2.fill();
      const t = new THREE.CanvasTexture(c);
      t.encoding = THREE.sRGBEncoding;
      t.anisotropy = 4;
      return t;
    }

    const tex = boardTexture();
    const boardMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0.04 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x8d7d5f, roughness: 0.88, metalness: 0.06 });
    const ballMat = new THREE.MeshStandardMaterial({ color: 0xbfae8c, roughness: 0.62, metalness: 0.12,
      emissive: 0x3a2a12, emissiveIntensity: 0.35 });

    // 把一条线段变成墙体盒子（scale 用于迷你盘）
    function wallMesh(parent, seg, scale, height, thickness) {
      const dx = seg.x2 - seg.x1, dy = seg.y2 - seg.y1;
      const len = Math.hypot(dx, dy);
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(len * scale, thickness * scale, height * scale), wallMat);
      box.position.set(((seg.x1 + seg.x2) / 2) * scale, ((seg.y1 + seg.y2) / 2) * scale,
        (height * scale) / 2);
      box.rotation.z = Math.atan2(dy, dx);
      parent.add(box);
      return box;
    }

    function buildBoardShell(parent, sx, sy, thickness, scale) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, thickness), boardMat);
      board.position.z = -thickness / 2;
      board.receiveShadow = true;
      parent.add(board);
      // 内凹边条
      const rim = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.06 * scale * 6, sy + 0.06 * scale * 6, thickness * 0.7),
        stoneDark);
      rim.position.z = -thickness * 0.55;
      parent.add(rim);
      return board;
    }

    function addWalls(parent, scale, height, thickness) {
      WALLS.forEach(seg => wallMesh(parent, seg, scale, height, thickness));
      STUDS.forEach(s => {
        const stud = new THREE.Mesh(new THREE.CylinderGeometry(s.r * scale, s.r * scale,
          height * scale, 12), wallMat);
        stud.rotation.x = Math.PI / 2;
        stud.position.set(s.x * scale, s.y * scale, (height * scale) / 2);
        parent.add(stud);
      });
    }

    function makeBall(parent, scale) {
      const r = BALL_R * scale;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 16), ballMat);
      ball.position.z = r * 0.95;
      parent.add(ball);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.02, r * 0.09, 6, 24),
        new THREE.MeshBasicMaterial({ color: 0xd8b25a, transparent: true, opacity: 0.75,
          blending: THREE.AdditiveBlending, depthWrite: false }));
      ring.position.z = 0;
      ball.add(ring);
      return ball;
    }

    function build() {
      add(scene, new THREE.BoxGeometry(13, 0.4, 6), stone, 28.5, -0.2, -8);
      add(scene, new THREE.BoxGeometry(13, 1.2, 0.45), stoneDark, 28.5, 0.6, -11);
      add(scene, new THREE.BoxGeometry(13, 1.2, 0.45), stoneDark, 28.5, 0.6, -5);

      const g = new THREE.Group();
      g.position.set(45, 0, -8);
      scene.add(g);
      add(g, new THREE.BoxGeometry(20, 0.4, 20), stone, 0, -0.2, 0);
      add(g, new THREE.BoxGeometry(20, 6, 0.6), stoneDark, 0, 3, 10);
      add(g, new THREE.BoxGeometry(20, 6, 0.6), stoneDark, 0, 3, -10);
      add(g, new THREE.BoxGeometry(0.6, 6, 20), stoneDark, 10, 3, 0);
      add(g, new THREE.BoxGeometry(20, 0.45, 20), stoneDark, 0, 6.2, 0);

      const light = new THREE.PointLight(0xd8b25a, 1.1, 34);
      light.position.set(1, 5.2, 0);
      g.add(light);
      earthScene.roomLight = light;

      // ---------- 巨盘（东墙）----------
      // 固定在墙上的石质边框（进深做厚，让巨盘倾斜时有"转动空间"）
      // 整体抬高 0.4：进门视角不再被石桌机关挡住盘面中部
      const mount = new THREE.Group();
      mount.position.set(9.05, 4.15, 0);
      mount.rotation.y = -Math.PI / 2;
      g.add(mount);

      // 固定在墙上的石质边框（进深做厚，让巨盘倾斜时有"转动空间"）
      add(mount, new THREE.BoxGeometry(PANEL_W + 1.5, 0.55, 1.7), stoneWarm, 0, HALF_H + 0.55, 0);
      add(mount, new THREE.BoxGeometry(PANEL_W + 1.5, 0.55, 1.7), stoneWarm, 0, -HALF_H - 0.55, 0);
      add(mount, new THREE.BoxGeometry(0.55, PANEL_H + 1.65, 1.7), stoneWarm, HALF_W + 0.55, 0, 0);
      add(mount, new THREE.BoxGeometry(0.55, PANEL_H + 1.65, 1.7), stoneWarm, -HALF_W - 0.55, 0, 0);
      // 四角金饰
      [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([sx, sy]) => {
        add(mount, new THREE.BoxGeometry(0.62, 0.62, 1.8), gold,
          sx * (HALF_W + 0.55), sy * (HALF_H + 0.55), 0.02);
      });

      const tiltRoot = new THREE.Group();
      mount.add(tiltRoot);
      buildBoardShell(tiltRoot, PANEL_W, PANEL_H, 0.5, 1);
      addWalls(tiltRoot, 1, WALL_H, WALL_T);

      const giantBall = makeBall(tiltRoot, 1);
      earthScene.ball = giantBall;

      // 终点机关：嵌在盘面里的金环凹槽
      const goalRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.075, 8, 32),
        new THREE.MeshBasicMaterial({ color: 0xd8b25a, transparent: true, opacity: 0.85,
          blending: THREE.AdditiveBlending, depthWrite: false }));
      goalRing.position.set(GOAL.x, GOAL.y, 0.06);
      tiltRoot.add(goalRing);
      const goalGlow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24),
        new THREE.MeshBasicMaterial({ color: 0xd8b25a, transparent: true, opacity: 0.16,
          blending: THREE.AdditiveBlending, depthWrite: false }));
      goalGlow.position.set(GOAL.x, GOAL.y, 0.05);
      tiltRoot.add(goalGlow);
      earthScene.goalRing = goalRing;
      earthScene.goalGlow = goalGlow;

      // 起点刻印
      const startMark = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.04, 6, 24),
        new THREE.MeshBasicMaterial({ color: 0x8d7d5f, transparent: true, opacity: 0.5 }));
      startMark.position.set(START.x, START.y, 0.05);
      tiltRoot.add(startMark);

      earthScene.tiltRoot = tiltRoot;

      // ---------- 石桌 + 掌中迷你石盘 ----------
      const MW = PANEL_W * MINI_SCALE;   // 小盘宽（对应巨盘的 X）
      const MH = PANEL_H * MINI_SCALE;   // 小盘高（对应巨盘的 Y）

      const stand = new THREE.Group();
      // 整体左移（玩家进门面向东墙时的左手边），让出东墙巨盘的视线
      stand.position.set(-5.6, 0, -4.4);
      g.add(stand);

      // 底座 + 立柱 + 桌面：桌子明显大于石盘，四周留出石面，
      // 一眼看出"石盘放在桌上"（桌面 X 进深 2.9，Z 宽 3.7）
      const standBase = add(stand, new THREE.BoxGeometry(3.0, 0.2, 3.6), stoneDark, 0, 0.1, 0);
      const standCol = add(stand, new THREE.CylinderGeometry(0.62, 0.95, 0.88, 14), stone, 0, 0.64, 0);
      const standTop = add(stand, new THREE.BoxGeometry(2.9, 0.18, 3.7), stoneWarm, 0, TABLE_TOP - 0.09, 0);
      // 桌面四角金饰
      const goldTrims = [[-1.28, -1.66], [-1.28, 1.66], [1.28, -1.66], [1.28, 1.66]].map(([px, pz]) =>
        add(stand, new THREE.BoxGeometry(0.16, 0.05, 0.16), gold, px, TABLE_TOP + 0.01, pz));
      [standBase, standCol, standTop, ...goldTrims].forEach(o => {
        o.userData.__editorTransient = true;
      });
      // 中世纪长桌模型（与火殿同款）：桌面顶 ≈ TABLE_TOP，稍作拉伸盖住小盘
      LanternModels.place(stand, 'table ', { height: 1.09, stretch: { x: 1.3 },
        dir: 'assets/models/fire/', onDone() {
          standBase.visible = false; standCol.visible = false; standTop.visible = false;
          goldTrims.forEach(m => { m.visible = false; });
        }});

      // 桌面中央的矮支点：托座 + 金色球关节，石盘就架在它上面
      add(stand, new THREE.CylinderGeometry(0.34, 0.46, 0.14, 18), stoneDark, 0, TABLE_TOP + 0.07, 0);
      add(stand, new THREE.SphereGeometry(0.12, 16, 12), gold, 0, TABLE_TOP + 0.17, 0);

      // 小盘：先把盘面翻成水平，并让盘面长边朝南北，和东墙巨盘同一朝向
      const trayTop = new THREE.Group();
      trayTop.position.set(0, TRAY_LIFT, 0);
      stand.add(trayTop);

      const trayYaw = new THREE.Group();
      trayYaw.rotation.y = -Math.PI / 2;
      trayTop.add(trayYaw);
      const trayFlat = new THREE.Group();
      trayFlat.rotation.x = -Math.PI / 2;
      trayYaw.add(trayFlat);

      const miniTilt = new THREE.Group();
      trayFlat.add(miniTilt);

      // 托盘底盘与盘沿（在盘面坐标系里：x 宽、y 长、z 朝上）
      add(miniTilt, new THREE.BoxGeometry(MW + 0.26, MH + 0.26, 0.08), stoneDark, 0, 0, -0.08);
      add(miniTilt, new THREE.BoxGeometry(MW + 0.32, 0.06, 0.06), stoneWarm, 0, MH / 2 + 0.15, -0.02);
      add(miniTilt, new THREE.BoxGeometry(MW + 0.32, 0.06, 0.06), stoneWarm, 0, -MH / 2 - 0.15, -0.02);
      add(miniTilt, new THREE.BoxGeometry(0.06, MH + 0.36, 0.06), stoneWarm, MW / 2 + 0.15, 0, -0.02);
      add(miniTilt, new THREE.BoxGeometry(0.06, MH + 0.36, 0.06), stoneWarm, -MW / 2 - 0.15, 0, -0.02);

      buildBoardShell(miniTilt, MW, MH, 0.06, MINI_SCALE);
      // 小盘的墙加高些（玩具迷宫手感），纹路更容易看清
      addWalls(miniTilt, MINI_SCALE, WALL_H * 2.4, WALL_T);
      const miniBall = makeBall(miniTilt, MINI_SCALE);
      const miniGoal = new THREE.Mesh(new THREE.TorusGeometry(0.62 * MINI_SCALE, 0.02, 6, 20),
        new THREE.MeshBasicMaterial({ color: 0xd8b25a, transparent: true, opacity: 0.8,
          blending: THREE.AdditiveBlending, depthWrite: false }));
      miniGoal.position.set(GOAL.x * MINI_SCALE, GOAL.y * MINI_SCALE, 0.02);
      miniTilt.add(miniGoal);
      earthScene.miniTilt = miniTilt;
      earthScene.miniBall = miniBall;

      // 命中区（不跟着倾斜，避免拖拽时准星跑掉）
      const trayHit = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.55, 2.1),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      trayHit.position.set(0, 0.12, 0);
      trayHit.userData = { kind: 'earthTray' };
      trayTop.add(trayHit);
      clickables.push(trayHit);
      earthScene.trayHit = trayHit;
      earthScene.trayTop = trayTop;
      earthScene.stand = stand;

      // 桌后立牌：提示拖拽
      if (ctx.makeTextTexture) {
        add(stand, new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6), iron, 1.06, TABLE_TOP + 0.21, 0.62);
        add(stand, new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6), iron, 1.06, TABLE_TOP + 0.21, -0.62);
        const hint = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.34),
          new THREE.MeshBasicMaterial({ map: ctx.makeTextTexture('按住拖拽 · 倾斜石盘', '#d8b25a', 512, 110, 42),
            transparent: true, depthWrite: false, side: THREE.DoubleSide }));
        hint.position.set(1.06, TABLE_TOP + 0.46, 0);
        hint.rotation.y = -Math.PI / 2;
        stand.add(hint);
        earthScene.hintSign = hint;
      }

      colliders.push({ minX: 37.9, maxX: 40.9, minZ: -9.9, maxZ: -6.1 });

      // ---------- 地元素 ----------
      const element = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0),
        new THREE.MeshStandardMaterial({ color: 0xd8b25a, emissive: 0xd8b25a,
          emissiveIntensity: 0.6, roughness: 0.4 }));
      element.position.set(8.55, 1.9, 4.2);
      element.visible = false;
      g.add(element);
      // 地元素晶体：crystal 模型染地之色（半透明二十面体作内层光核）
      LanternModels.place(element, 'crystal', { height: 1.2, y: -0.6, tint: {
        color: 0xd8b25a, emissive: 0xd8b25a, emissiveIntensity: 0.55
      }});
      const halo = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.045, 8, 36),
        new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.8,
          blending: THREE.AdditiveBlending, depthWrite: false }));
      halo.rotation.x = Math.PI / 2;
      element.add(halo);
      const eHit = new THREE.Mesh(new THREE.SphereGeometry(1.25, 12, 12),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      eHit.userData = { kind: 'earthElement' };
      element.add(eHit);
      clickables.push(eHit);
      const elementLight = new THREE.PointLight(0xd8b25a, 0, 14, 2);
      element.add(elementLight);
      earthScene.element = element;
      earthScene.elementHalo = halo;
      earthScene.elementHit = eHit;
      earthScene.elementLight = elementLight;
      earthScene.elementHover = new THREE.Vector3(5.8, 3.5, 1.2);

      // ---------- 物理与交互状态 ----------
      earthScene.group = g;
      earthScene.pos = { x: START.x, y: START.y };
      earthScene.vel = { x: 0, y: 0 };
      earthScene.ax = 0;          // 目标倾斜（-1..1，向右为正）
      earthScene.ay = 0;          // 目标倾斜（-1..1，向上为正）
      earthScene.curAx = 0;
      earthScene.curAy = 0;
      earthScene.grabbed = false;
      earthScene.idleTime = 0;
      earthScene.hintCooldown = 0;
      earthScene.solveAt = 0;
      earthScene.keys = { left: false, right: false, up: false, down: false };

      const onKey = (e, down) => {
        if (e.code === 'ArrowLeft') earthScene.keys.left = down;
        else if (e.code === 'ArrowRight') earthScene.keys.right = down;
        else if (e.code === 'ArrowUp') earthScene.keys.up = down;
        else if (e.code === 'ArrowDown') earthScene.keys.down = down;
        else return;
        if (down) e.preventDefault();
      };
      window.addEventListener('keydown', e => onKey(e, true));
      window.addEventListener('keyup', e => onKey(e, false));

      // 调试：?shot=1&tilt=1 时自动保持倾斜，用于截图验证滚球
      if (new URLSearchParams(location.search).get('tilt')) {
        earthScene.ax = 0.85;
        earthScene.ay = 0.4;
        earthScene.grabbed = true;
        setInterval(() => {
          document.title = 'ball(' + earthScene.pos.x.toFixed(2) + ',' + earthScene.pos.y.toFixed(2) +
            ') v(' + earthScene.vel.x.toFixed(2) + ',' + earthScene.vel.y.toFixed(2) +
            ') solved=' + state.earthTrial.solved;
        }, 500);
      }
    }

    // 鼠标/手柄拖拽量（像素）转成倾角：往哪边拖，石头就往哪边滚
    function addTilt(dx, dy) {
      const et = state.earthTrial;
      if (et.solved) return;
      const k = 0.0062;   // 拖拽灵敏度：轻轻一拖石盘就有明显倾斜
      earthScene.ax = THREE.MathUtils.clamp(earthScene.ax + dx * k, -1, 1);
      earthScene.ay = THREE.MathUtils.clamp(earthScene.ay - dy * k, -1, 1);
      et.ballMoved = true;
      if (!et.grabbed) {
        et.grabbed = true;
        toast('石盘开始倾斜，远处的巨盘发出轰鸣');
        updateHUD();
      }
    }

    function releaseTilt() {
      earthScene.grabbed = false;
    }

    function resetBall() {
      const et = state.earthTrial;
      if (et.solved) { toast('机关已经打开了'); return; }
      const speed = Math.hypot(earthScene.vel.x, earthScene.vel.y);
      if (speed > 0.08) { toast('石球还在滚动，等它停下来再让它归位'); return; }
      earthScene.pos.x = START.x;
      earthScene.pos.y = START.y;
      earthScene.vel.x = 0;
      earthScene.vel.y = 0;
      earthScene.ax = 0;
      earthScene.ay = 0;
      earthScene.idleTime = 0;
      burst(new THREE.Vector3(45 + 3.6, 2.6, -8 - 4.2), 0xd8b25a, 12);
      toast('石球回到起点刻印');
    }

    // 圆 vs 线段（含点）碰撞
    function collideSegment(seg) {
      const p = earthScene.pos, v = earthScene.vel;
      const dx = seg.x2 - seg.x1, dy = seg.y2 - seg.y1;
      const lenSq = dx * dx + dy * dy;
      let t = lenSq > 0 ? ((p.x - seg.x1) * dx + (p.y - seg.y1) * dy) / lenSq : 0;
      t = Math.max(0, Math.min(1, t));
      const qx = seg.x1 + dx * t, qy = seg.y1 + dy * t;
      let nx = p.x - qx, ny = p.y - qy;
      let d = Math.hypot(nx, ny);
      const minD = BALL_R + WALL_T / 2;
      if (d >= minD) return;
      if (d < 1e-5) { nx = 0; ny = 1; d = 1; }
      nx /= d; ny /= d;
      p.x = qx + nx * minD;
      p.y = qy + ny * minD;
      const vn = v.x * nx + v.y * ny;
      if (vn < 0) {
        v.x -= nx * vn * 1.25;
        v.y -= ny * vn * 1.25;
        v.x *= 0.92;
        v.y *= 0.92;
      }
    }

    function collideStud(stud) {
      const p = earthScene.pos, v = earthScene.vel;
      let nx = p.x - stud.x, ny = p.y - stud.y;
      let d = Math.hypot(nx, ny);
      const minD = BALL_R + stud.r;
      if (d >= minD) return;
      if (d < 1e-5) { nx = 1; ny = 0; d = 1; }
      nx /= d; ny /= d;
      p.x = stud.x + nx * minD;
      p.y = stud.y + ny * minD;
      const vn = v.x * nx + v.y * ny;
      if (vn < 0) { v.x -= nx * vn * 1.3; v.y -= ny * vn * 1.3; }
    }

    // 单步积分（高速时会被拆成多个子步，避免石球穿过石墙）
    function integrateBall(h) {
      const p = earthScene.pos, v = earthScene.vel;
      v.x += earthScene.curAx * A_MAX * h;
      v.y += earthScene.curAy * A_MAX * h;
      const damp = Math.exp(-DRAG_K * h);
      v.x *= damp;
      v.y *= damp;
      if (Math.abs(v.x) < 0.03) v.x = 0;
      if (Math.abs(v.y) < 0.03) v.y = 0;
      p.x += v.x * h;
      p.y += v.y * h;

      for (let i = 0; i < WALLS.length; i++) collideSegment(WALLS[i]);
      for (let i = 0; i < STUDS.length; i++) collideStud(STUDS[i]);
    }

    function stepPhysics(dt) {
      const et = state.earthTrial;

      // 目标倾斜：键盘叠加
      let ax = earthScene.ax, ay = earthScene.ay;
      if (et.solved) { ax = 0; ay = 0; }
      const kc = earthScene.keys;
      if (!earthScene.grabbed && !et.solved) {
        if (kc.left) ax -= dt * 1.6;
        if (kc.right) ax += dt * 1.6;
        if (kc.up) ay += dt * 1.6;
        if (kc.down) ay -= dt * 1.6;
        if (!kc.left && !kc.right && !kc.up && !kc.down) {
          // 松手后缓慢回正，让石头有惯性继续滚一段，也能"刹车"
          ax *= Math.max(0, 1 - dt * 1.05);
          ay *= Math.max(0, 1 - dt * 1.05);
        }
        earthScene.ax = THREE.MathUtils.clamp(ax, -1, 1);
        earthScene.ay = THREE.MathUtils.clamp(ay, -1, 1);
      }

      // 盘面倾角平滑跟随
      earthScene.curAx += (earthScene.ax - earthScene.curAx) * Math.min(1, dt * 12);
      earthScene.curAy += (earthScene.ay - earthScene.curAy) * Math.min(1, dt * 12);

      if (!et.solved) {
        const steps = Math.min(6, Math.max(1, Math.ceil(dt / (1 / 150))));
        const h = dt / steps;
        for (let s = 0; s < steps; s++) integrateBall(h);

        // 终点判定
        const p = earthScene.pos;
        if (Math.hypot(p.x - GOAL.x, p.y - GOAL.y) < 0.55) solve();
      }

      // 静置提示
      const v = earthScene.vel;
      const speed = Math.hypot(v.x, v.y);
      if (!et.solved && speed < 0.03 && Math.abs(earthScene.curAx) < 0.05 &&
        Math.abs(earthScene.curAy) < 0.05) {
        earthScene.idleTime += dt;
        if (earthScene.idleTime > 6 && earthScene.hintCooldown <= 0 &&
          camera.position.x > 22 && camera.position.z > -18 && camera.position.z < 2) {
          toast(window.__VR_ACTIVE
            ? '石球卡住了：左扳机对准石盘可以让它回到起点刻印'
            : '石球卡住了：单击石盘可以让它回到起点刻印');
          earthScene.hintCooldown = 18;
        }
      } else {
        earthScene.idleTime = 0;
      }
      earthScene.hintCooldown = Math.max(0, earthScene.hintCooldown - dt);

      // 同步表现：巨盘与掌中盘同角度倾斜
      // 绕盘面 y 轴转 => 盘面左右起落；绕盘面 x 轴转 => 前后起落
      const rx = -earthScene.curAy * TILT_MAX;
      const ry = earthScene.curAx * TILT_MAX;
      earthScene.tiltRoot.rotation.set(rx, ry, 0);
      earthScene.miniTilt.rotation.set(rx, ry, 0);

      // 石球按滚动位移自转，让"快慢"看得出来（速度高时稍微放慢转速，避免频闪）
      const roll = 0.5 / BALL_R;
      const dx = v.x * dt * roll, dy = v.y * dt * roll;
      earthScene.ball.rotation.y += dx;
      earthScene.ball.rotation.x -= dy;
      earthScene.miniBall.rotation.y += dx;
      earthScene.miniBall.rotation.x -= dy;

      earthScene.ball.position.x = earthScene.pos.x;
      earthScene.ball.position.y = earthScene.pos.y;
      earthScene.miniBall.position.x = earthScene.pos.x * MINI_SCALE;
      earthScene.miniBall.position.y = earthScene.pos.y * MINI_SCALE;
    }

    function solve() {
      const et = state.earthTrial;
      if (et.solved) return;
      et.solved = true;
      et.stage = 3;
      earthScene.ax = 0;
      earthScene.ay = 0;
      earthScene.solveAt = performance.now();
      earthScene.pos.x = GOAL.x;
      earthScene.pos.y = GOAL.y;
      earthScene.vel.x = 0;
      earthScene.vel.y = 0;
      earthScene.element.visible = true;
      earthScene.elementLight.intensity = 2.2;
      const goalWorld = new THREE.Vector3(45 + 8.55, 2.0, -8 + 4.2);
      burst(goalWorld, 0xd8b25a, 40);
      burst(new THREE.Vector3(45 - 5.6, 1.9, -8 - 4.4), 0xffe2a0, 18);
      toast('石球落入终点，封印解除，地元素显现');
      updateHUD();
    }

    function update(dt, t) {
      const et = state.earthTrial;
      if (dt > 0.06) dt = 0.06;
      stepPhysics(dt);

      // 机关金环呼吸
      const pulse = 0.75 + Math.sin(t * 2.2) * 0.18;
      earthScene.goalRing.material.opacity = et.solved ? 1 : pulse;
      earthScene.goalGlow.material.opacity = et.solved ? 0.5 : 0.12 + Math.sin(t * 2.2) * 0.05;
      if (et.solved) earthScene.goalRing.scale.setScalar(1 + Math.sin(t * 6) * 0.04);

      // 石球的自转由 stepPhysics 按滚动位移驱动

      // 元素升起与悬浮
      if (et.solved && !et.elementTaken) {
        const target = earthScene.elementHover;
        const e = earthScene.element;
        const from = new THREE.Vector3(8.55, 1.9, 4.2);
        const p = Math.min(1, (performance.now() - earthScene.solveAt) / 1500);
        const ease = p * p * (3 - 2 * p);
        e.position.lerpVectors(from, target, ease);
        e.position.y += Math.sin(t * 1.6) * 0.06;
        e.rotation.y += dt * 0.9;
        earthScene.elementHalo.rotation.z += dt * 1.2;
      }
      if (et.elementTaken) {
        earthScene.element.visible = false;
        earthScene.elementHit.visible = false;
      }
    }

    function takeElement() {
      const et = state.earthTrial;
      if (!et.solved) {
        toast('石球还没滚进终点机关');
        return;
      }
      if (et.elementTaken) return;
      if (state.carrying) { toast('请先放下手中物品'); return; }
      et.elementTaken = true;
      et.stage = 5;
      earthScene.element.visible = false;
      earthScene.elementHit.visible = false;
      earthScene.elementLight.intensity = 0;
      state.carrying = 'earth';
      ctx.heldOrb.visible = true;
      ctx.heldOrb.material.color.setHex(0xd8b25a);
      ctx.heldLight.color.setHex(0xd8b25a);
      toast('取回地元素，返回广场的地之灯');
      updateHUD();
    }

    return {
      scene: earthScene,
      colliders,
      build,
      update,
      addTilt,
      releaseTilt,
      resetBall,
      takeElement,
      setStage: () => {},
      placeStone: () => {},
      dropStone: () => resetBall(),
      pickStone: () => {}
    };
  }

  global.LanternTrials = global.LanternTrials || {};
  global.LanternTrials.earth = { create };
})(window);
