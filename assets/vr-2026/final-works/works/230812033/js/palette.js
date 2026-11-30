/* =====================================================================
   Dream Room · 墙面调色盘（Palette）
   ---------------------------------------------------------------------
   交互（对应设计文档第 4 条「颜色/材质切换」，按用户要求改为逐墙调色）：
     · 准星对准任意一面墙 → 悬停提示「换这面墙的颜色」，左键点击
     · 点击处在墙面附近弹出一个世界空间调色盘（3×3 色卡，
       8 个治愈色 + 1 个「还原默认」），始终面向玩家
     · 点色卡 → 只把这面墙平滑过渡到该颜色（实时改材质 color），
       其他墙保持不变 → 可以拼出个性化撞色墙面
     · 点「还原」→ 只把当前这面墙还原到它自己原来的颜色
     · 点空白处 / 再点一次墙 → 收起调色盘
   逻辑墙分组（用户要求：一共按四面墙算）：
     · 一面墙可能由多个 mesh 拼成（左墙 4 块留窗洞、前墙 3 块留门洞），
       点击任何一块 → 整面墙一起换色
     · 分组依据 mesh 位置：z≈-HD 后墙 / z≈+HD 前墙（门墙） /
       x≈-HW 左墙 / x≈+HW 右墙
   门框跟随（用户要求）：刷前墙时门框一圈随之变色（材质独立 clone，
     不影响同色的踢脚线/窗框/栏杆）
   实现要点：
     · 墙体材质是 flatMat 缓存共享的，初始化时给每面墙 clone 出
       专属材质（__paintMat），改色只影响墙面，不污染同色家具
     · interact 悬停提亮会临时替换材质（clone+emissive），所以改色
       始终写 __paintMat，当前显示材质与 __paintMat 同一个时才直接写
     · VR 里手柄射线走 interact.triggerRay，同一套注册自动生效
   ===================================================================== */
import * as THREE from 'three';

/* 治愈系色卡（低饱和、与家具的绿/蓝/粉/橙呼应） */
const COLORS = [
  { name: '奶油白', hex: 0xf6efe0 },
  { name: '暖杏色', hex: 0xf2d4b0 },
  { name: '藕荷粉', hex: 0xf0cfd4 },
  { name: '雾霾蓝', hex: 0xbdd3e6 },
  { name: '薄荷绿', hex: 0xc2e6d8 },
  { name: '抹茶绿', hex: 0xcbdca6 },
  { name: '香芋紫', hex: 0xd8cdea },
  { name: '燕麦灰', hex: 0xe3dccc },
];

const PANEL_W = 0.36, PANEL_H = 0.40;   // 调色盘尺寸（米）
const CELL = 0.105;                      // 色卡间距
const SWATCH_R = 0.033;                  // 色卡半径

export function createPalette(ctx) {
  const { room, camera, renderer, interact, S, toast, ROOM } = ctx;
  const canvas = renderer.domElement;

  /* ---------------- 收集可刷漆的墙 + 专属材质 ---------------- */
  const walls = [];
  room.traverse((o) => {
    if (o.isMesh && o.userData.__isWallPaint) walls.push(o);
  });
  for (const w of walls) {
    w.material = w.material.clone();              // 脱离 flatMat 缓存
    w.userData.__paintMat = w.material;
    w.userData.__wallOrigHex = w.material.color.getHex();
    w.userData.__wallTarget = new THREE.Color(w.material.color);
  }

  /* ---------------- 逻辑四面墙分组 ----------------
     一面墙 = 若干 mesh（开洞拼接），点任何一块整面一起刷。
     用 mesh 位置判断属于哪面墙（墙体都贴在房间边界上）。 */
  const HD = (ROOM ? ROOM.d : 7.8) / 2;
  function wallKey(m) {
    if (Math.abs(m.position.z + HD) < 0.15) return 'back';    // z ≈ -HD
    if (Math.abs(m.position.z - HD) < 0.15) return 'front';   // z ≈ +HD（门墙）
    return m.position.x < 0 ? 'left' : 'right';
  }
  const groups = {};                            // key -> [mesh...]
  for (const w of walls) {
    const k = wallKey(w);
    (groups[k] = groups[k] || []).push(w);
  }

  /* ---------------- 门框跟随前墙变色 ----------------
     门框圈 = 门框条 3 块（左右门樘 + 上槛，PAL.trim 缓存材质）+
     门洞内衬 3 块（墙厚截面，hallMatEnd 独立材质）。两类来源材质
     各自 clone 出专属材质、各自记录原色：刷前墙时整圈一起跟随，
     还原时各自回原色；同色的踢脚线/窗框/栏杆用原缓存材质，不受影响。 */
  const frameMeshes = [];
  room.traverse((o) => {
    if (o.isMesh && o.userData.__isDoorFramePiece) frameMeshes.push(o);
  });
  const frameMats = [];                          // [{mat, origHex, target}]
  if (frameMeshes.length) {
    const seen = new Map();                      // 源材质 -> 记录项
    for (const m of frameMeshes) {
      let rec = seen.get(m.material);
      if (!rec) {
        rec = { mat: m.material.clone(), origHex: m.material.color.getHex(), target: new THREE.Color(m.material.color) };
        seen.set(m.material, rec);
        frameMats.push(rec);
      }
      m.material = rec.mat;
    }
  }

  /* ---------------- 调色盘面板 ---------------- */
  const panel = new THREE.Group();
  panel.visible = false;
  room.add(panel);

  function makePanelTexture() {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 284;
    const g = cv.getContext('2d');
    const rr = (x, y, w, h, r) => {
      g.beginPath();
      g.moveTo(x + r, y);
      g.arcTo(x + w, y, x + w, y + h, r);
      g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r);
      g.arcTo(x, y, x + w, y, r);
      g.closePath();
    };
    g.fillStyle = 'rgba(255,250,243,.96)';
    rr(2, 2, 252, 280, 22); g.fill();
    g.lineWidth = 5; g.strokeStyle = '#f3c9d8';
    rr(6, 6, 244, 272, 20); g.stroke();
    g.fillStyle = '#a86f86';
    g.font = 'bold 30px "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.fillText('墙 面 调 色', 128, 46);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const backing = new THREE.Mesh(
    new THREE.PlaneGeometry(PANEL_W, PANEL_H),
    new THREE.MeshBasicMaterial({ map: makePanelTexture(), transparent: true, side: THREE.DoubleSide })
  );
  backing.name = 'paletteBacking';
  panel.add(backing);

  /* 色卡：8 色 + 还原（第 9 格） */
  function makeRestoreTexture() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const g = cv.getContext('2d');
    g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2);
    g.fillStyle = '#fffaf3'; g.fill();
    g.lineWidth = 9; g.strokeStyle = '#c9b8a4'; g.stroke();
    g.fillStyle = '#8a7663';
    g.font = 'bold 40px "Microsoft YaHei", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('还原', 64, 66);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const swatches = [];
  const RESTORE = 8;
  for (let i = 0; i <= RESTORE; i++) {
    const row = Math.floor(i / 3), col = i % 3;
    const x = (col - 1) * CELL;
    const y = 0.105 - row * CELL;          // 标题下方开始排
    const isRestore = i === RESTORE;
    const mat = isRestore
      ? new THREE.MeshBasicMaterial({ map: makeRestoreTexture(), transparent: true })
      : new THREE.MeshBasicMaterial({ color: COLORS[i].hex });
    const m = new THREE.Mesh(new THREE.CircleGeometry(SWATCH_R, 24), mat);
    m.position.set(x, y, 0.004);
    m.userData.swatchIndex = i;
    panel.add(m);
    swatches.push(m);

    /* 描边：浅色卡在米色面板上也能看清边界 */
    const edge = new THREE.Mesh(
      new THREE.RingGeometry(SWATCH_R - 0.004, SWATCH_R, 24),
      new THREE.MeshBasicMaterial({ color: isRestore ? 0xc9b8a4 : 0x9c8a7a, side: THREE.DoubleSide })
    );
    edge.position.set(x, y, 0.0035);
    panel.add(edge);
  }

  /* 当前色指示环 */
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.038, 0.048, 28),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
  );
  ring.position.z = 0.006;
  ring.visible = false;
  panel.add(ring);

  /* ---------------- 状态 ---------------- */
  let open = false;
  let openT = 0;                 // 0 收起 ~ 1 展开
  let activeIndex = -1;          // 当前选中的色卡（-1 无）
  let activeGroup = null;        // 本次调色作用的逻辑墙（mesh 数组）
  let activeGroupKey = '';       // 'back' / 'front' / 'left' / 'right'
  let pendingClose = false;      // 点到面板之外 → 本帧收起
  const _camPos = new THREE.Vector3();
  const _n = new THREE.Vector3();

  function syncState() {
    if (S && S.palette) {
      S.palette.open = open;
      S.palette.colorName = activeIndex < 0 || activeIndex === RESTORE
        ? '默认配色'
        : COLORS[activeIndex].name;
    }
  }

  function openAt(hit) {
    /* 记住点的是哪面逻辑墙 → 换色整面一起刷 */
    activeGroupKey = wallKey(hit.object);
    activeGroup = groups[activeGroupKey] || [hit.object];
    /* 沿墙面法线往房间里偏移一点，别让面板嵌进墙里 */
    _n.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
    const p = hit.point.clone().addScaledVector(_n, 0.26);
    const HW = (ROOM ? ROOM.w : 9.6) / 2, HD = (ROOM ? ROOM.d : 7.8) / 2;
    p.x = THREE.MathUtils.clamp(p.x, -HW + 0.55, HW - 0.55);
    p.z = THREE.MathUtils.clamp(p.z, -HD + 0.55, HD - 0.75);
    p.y = THREE.MathUtils.clamp(hit.point.y, 1.15, 1.9);
    panel.position.copy(p);
    open = true;
    pendingClose = false;
    syncState();
  }

  function close() {
    open = false;
    pendingClose = false;
    syncState();
  }

  /* ---------------- 换色（整面逻辑墙一起刷，门墙联动门框）---------------- */
  function apply(i) {
    if (!activeGroup || !activeGroup.length) { close(); return; }
    if (i === RESTORE) {
      for (const w of activeGroup) w.userData.__wallTarget.setHex(w.userData.__wallOrigHex);
      if (activeGroupKey === 'front') for (const f of frameMats) f.target.setHex(f.origHex);
      activeIndex = -1;
      toast && toast('这面墙已还原');
    } else {
      const c = COLORS[i];
      for (const w of activeGroup) w.userData.__wallTarget.setHex(c.hex);
      if (activeGroupKey === 'front') for (const f of frameMats) f.target.setHex(c.hex);   // 门框整圈跟随
      activeIndex = i;
      toast && toast(`这面墙已刷成「${c.name}」`);
    }
    ring.visible = activeIndex >= 0;
    if (activeIndex >= 0) ring.position.copy(swatches[activeIndex].position).setZ(0.006);
    syncState();
  }

  /* ---------------- 注册交互 ---------------- */
  function init() {
    /* 点墙：弹出 / 收起调色盘 */
    interact.register({
      name: 'paintWalls',
      objects: walls,
      label: () => (open ? '收起调色盘' : '换这面墙的颜色'),
      activate: (hit) => {
        if (open) { close(); return; }
        openAt(hit);
      },
      maxDist: 6.0,
      farHint: '走近一点再刷墙',
      priority: 0,
    });

    /* 面板底板：吃掉点击，避免点到面板空隙变成传送 */
    interact.register({
      name: 'paletteBacking',
      objects: [backing],
      label: () => '选个颜色',
      activate: () => { pendingClose = false; },
      maxDist: 4.5,
      priority: 5,
    });

    /* 每个色卡单独注册 → 悬停能显示颜色名 */
    for (let i = 0; i <= RESTORE; i++) {
      const idx = i;
      interact.register({
        name: 'swatch' + i,
        objects: [swatches[i]],
        label: () => (idx === RESTORE ? '还原这面墙' : `这面墙刷成「${COLORS[idx].name}」`),
        activate: () => { pendingClose = false; apply(idx); },
        maxDist: 4.5,
        priority: 6,
      });
    }

    /* 点面板外任意地方（含地面传送）→ 收起 */
    canvas.addEventListener('pointerdown', () => {
      if (open) pendingClose = true;
    });
  }

  /* ---------------- 每帧 ---------------- */
  function update(dt) {
    /* 展开收起动画 */
    openT += ((open ? 1 : 0) - openT) * Math.min(1, dt * 9);
    if (openT < 0.02) { panel.visible = false; }
    else {
      panel.visible = true;
      const e = 1 - Math.pow(1 - openT, 3);        // easeOutCubic
      panel.scale.setScalar(0.25 + 0.75 * e);
    }

    /* 面板始终面向玩家（保持与屏幕平行，观感最稳） */
    if (panel.visible) {
      camera.getWorldPosition(_camPos);
      panel.lookAt(_camPos);
    }

    /* 墙色平滑过渡：始终写专属材质 __paintMat（interact 悬停时会把
       mesh.material 暂时换成发光 clone，同步写一份让悬停中也看得到过渡） */
    for (const w of walls) {
      const pm = w.userData.__paintMat;
      const t = w.userData.__wallTarget;
      const c = pm.color;
      if (Math.abs(c.r - t.r) + Math.abs(c.g - t.g) + Math.abs(c.b - t.b) < 0.002) continue;
      c.lerp(t, Math.min(1, dt * 6));
      if (w.material !== pm) w.material.color.copy(c);
    }

    /* 门框颜色跟随前墙平滑过渡（门框条 + 门洞内衬各自一份材质） */
    for (const f of frameMats) {
      const c = f.mat.color;
      if (Math.abs(c.r - f.target.r) + Math.abs(c.g - f.target.g) + Math.abs(c.b - f.target.b) >= 0.002) {
        c.lerp(f.target, Math.min(1, dt * 6));
      }
    }

    if (pendingClose) close();
  }

  return { init, update, apply, close, get isOpen() { return open; }, get wallCount() { return walls.length; } };
}
