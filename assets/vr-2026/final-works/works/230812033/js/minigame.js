/* ==============================================================
   minigame.js —— 电脑扫雷小游戏（第 12 种交互）
   点显示器屏幕 → 桌面弹小浮窗 / VR 里画面直接投在显示器上
   --------------------------------------------------------------
   · 9×9 · 10 雷 · 首次点击必安全 · 计时 + 最佳纪录（存 S）
   · 旗模式按钮（VR 没有右键）+ 桌面右键插旗
   · 一块画布两处显示：CanvasTexture 贴显示器屏幕（VR 可见），
     桌面端浮窗里放同一个 <canvas>，画一次两边同步
   · VR 点击：手柄射线命中屏幕平面 → 交点的 uv → 画布坐标
     → 走和桌面完全相同的 clickAt()，零双端逻辑分叉
   ============================================================== */
import * as THREE from 'three';

export function createMinigame({ room, camera, renderer, interact, S, toast, vrMode }) {
  const W = 480, H = 480;
  const COLS = 9, ROWS = 9, MINES = 10, CELL = 40;
  const GRID_X = (W - COLS * CELL) / 2;      // 60
  const GRID_Y = 102;
  const C = {
    bg: '#f3e2cb', panel: '#fff8ec', line: '#d9c2a0',
    cream: '#fffdf7', creamEdge: '#d9c2a0', open: '#efe3cd',
    num: ['#7a92c4', '#e0768a', '#d9a441', '#7a92c4', '#c9764f',
          '#6aaq88'.replace('q', 'a'), '#b06fb0', '#8a7a68', '#9a9a9a'],
    pink: '#e8708f', green: '#7cc48c', navy: '#3b4553', red: '#e8506a',
    text: '#7a5aa0',
  };

  /* ---------------- 画布 ---------------- */
  const canvas = document.createElement('canvas');
  canvas.id = 'minigameCanvas';
  canvas.width = W; canvas.height = H;
  canvas.style.cssText = 'display:block;width:min(90vmin,880px);height:min(90vmin,880px);cursor:pointer;';
  const g = canvas.getContext('2d');

  /* ---------------- 游戏状态 ---------------- */
  let grid = [];          // [{mine,open,flag,num,boom}]
  let phase = 'ready';    // ready | play | win | lose
  let flags = 0, opened = 0, startAt = 0, elapsed = 0, lastSec = -1;
  let flagMode = false;

  function newGame() {
    grid = Array.from({ length: ROWS }, () =>
      Array.from({ length: COLS }, () => ({ mine: false, open: false, flag: false, num: 0, boom: false })));
    phase = 'ready'; flags = 0; opened = 0; elapsed = 0; lastSec = -1;
    flagMode = false;
    draw();
  }

  function neighbors(r, c) {
    const out = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const nr = r + dr, nc = c + dc;
      if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) out.push([nr, nc]);
    }
    return out;
  }

  function plantMines(sr, sc) {
    let n = 0;
    while (n < MINES) {
      const r = (Math.random() * ROWS) | 0, c = (Math.random() * COLS) | 0;
      if (grid[r][c].mine || (r === sr && c === sc)) continue;   // 首点必安全
      grid[r][c].mine = true; n++;
    }
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++)
      grid[r][c].num = neighbors(r, c).filter(([a, b]) => grid[a][b].mine).length;
  }

  function dig(r, c) {
    const cell = grid[r][c];
    if (cell.open || cell.flag) return;
    if (phase === 'ready') { plantMines(r, c); phase = 'play'; startAt = performance.now(); }
    if (phase !== 'play') return;
    if (cell.mine) { lose(r, c); return; }
    const stack = [[r, c]];
    while (stack.length) {
      const [a, b] = stack.pop();
      const it = grid[a][b];
      if (it.open || it.flag || it.mine) continue;
      it.open = true; opened++;
      if (it.num === 0) for (const [x, y] of neighbors(a, b)) if (!grid[x][y].open) stack.push([x, y]);
    }
    sfx('dig');
    if (opened >= ROWS * COLS - MINES) win();
    draw();
  }

  function toggleFlag(r, c) {
    if (phase !== 'play' && phase !== 'ready') return;
    const cell = grid[r][c];
    if (cell.open) return;
    cell.flag = !cell.flag;
    flags += cell.flag ? 1 : -1;
    sfx('flag');
    draw();
  }

  function lose(br, bc) {
    phase = 'lose';
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++)
      if (grid[r][c].mine) { grid[r][c].open = true; grid[r][c].boom = (r === br && c === bc); }
    sfx('boom');
    draw();
  }

  function win() {
    phase = 'win';
    elapsed = (performance.now() - startAt) / 1000;
    if (S) {
      if (!S.minigame) S.minigame = { best: null, wins: 0 };
      S.minigame.wins = (S.minigame.wins || 0) + 1;
      if (S.minigame.best == null || elapsed < S.minigame.best) S.minigame.best = +elapsed.toFixed(1);
    }
    sfx('win');
    toast && toast(`🎮 扫雷通关！用时 ${elapsed.toFixed(1)}s`);
    draw();
  }

  /* ---------------- 绘制 ---------------- */
  function rr(x, y, w, h, r, fill, stroke) {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.stroke(); }
  }

  function drawCover() {
    g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = C.text;
    g.font = '600 54px "Microsoft YaHei", sans-serif';
    g.fillText('💣 扫雷', W / 2, 150);
    g.font = '400 22px "Microsoft YaHei", sans-serif';
    g.fillStyle = '#a294ae';
    g.fillText('点击屏幕开始游戏', W / 2, 220);
    g.font = '400 17px "Microsoft YaHei", sans-serif';
    g.fillText('9×9 · 10 雷 · 首次点击必安全', W / 2, 262);
    const best = S && S.minigame && S.minigame.best;
    if (best != null) g.fillText(`最佳纪录 ${best}s`, W / 2, 300);
    if (tex) tex.needsUpdate = true;
  }

  function draw() {
    if (!open_) { drawCover(); return; }
    g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
    g.textBaseline = 'middle';

    /* 计数框 */
    const box = (x, label, val) => {
      rr(x, 14, 116, 30, 10, C.panel, C.line);
      g.textAlign = 'left';
      g.font = '500 17px "Microsoft YaHei", sans-serif';
      g.fillStyle = C.text;
      g.fillText(`${label} ${val}`, x + 12, 30);
    };
    box(14, '💣', Math.max(0, MINES - flags));
    box(W - 170, '⏱', `${Math.floor(elapsed)}s`);

    /* 重开 / 旗模式 */
    const btn = (x, y, w, h, label, active) => {
      rr(x, y, w, h, 10, active ? C.pink : C.panel, active ? C.pink : C.line);
      g.textAlign = 'center';
      g.font = '500 16px "Microsoft YaHei", sans-serif';
      g.fillStyle = active ? '#fff' : C.text;
      g.fillText(label, x + w / 2, y + h / 2 + 1);
    };
    btn(120, 52, 110, 32, '↻ 重开', false);
    btn(250, 52, 110, 32, '🚩 旗模式', flagMode);

    /* 网格 */
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const it = grid[r][c];
      const x = GRID_X + c * CELL, y = GRID_Y + r * CELL;
      const px = x + 2, py = y + 2, ps = CELL - 4;
      if (!it.open) {
        rr(px, py, ps, ps, 7, it.flag ? '#ffe3ec' : C.cream, C.creamEdge);
        if (it.flag) {   // 小旗
          g.fillStyle = C.pink;
          g.beginPath();
          g.moveTo(px + 13, py + 10); g.lineTo(px + 27, py + 16); g.lineTo(px + 13, py + 22);
          g.closePath(); g.fill();
          g.strokeStyle = '#8a6a52'; g.lineWidth = 2;
          g.beginPath(); g.moveTo(px + 13, py + 10); g.lineTo(px + 13, py + 29); g.stroke();
        }
      } else {
        rr(px, py, ps, ps, 7, it.boom ? '#ffd2da' : C.open, C.line);
        if (it.mine) {
          g.fillStyle = C.navy;
          g.beginPath(); g.arc(px + ps / 2, py + ps / 2, 9, 0, Math.PI * 2); g.fill();
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            g.beginPath();
            g.moveTo(px + ps / 2 + Math.cos(a) * 9, py + ps / 2 + Math.sin(a) * 9);
            g.lineTo(px + ps / 2 + Math.cos(a) * 13, py + ps / 2 + Math.sin(a) * 13);
            g.strokeStyle = C.navy; g.lineWidth = 2; g.stroke();
          }
        } else if (it.num) {
          g.textAlign = 'center';
          g.font = '600 20px "Microsoft YaHei", sans-serif';
          g.fillStyle = C.num[it.num];
          g.fillText(String(it.num), px + ps / 2, py + ps / 2 + 1);
        }
      }
    }

    /* 底部提示 / 结算 */
    g.textAlign = 'center';
    if (phase === 'win' || phase === 'lose') {
      rr(GRID_X + 30, GRID_Y + 110, 300, 140, 14, 'rgba(255,252,248,.96)', C.line);
      g.font = '600 26px "Microsoft YaHei", sans-serif';
      g.fillStyle = phase === 'win' ? C.green : C.red;
      g.fillText(phase === 'win' ? '🎉 全部排除！' : '💥 踩雷了…', W / 2, GRID_Y + 150);
      g.font = '400 17px "Microsoft YaHei", sans-serif';
      g.fillStyle = C.text;
      if (phase === 'win') {
        const best = S && S.minigame && S.minigame.best;
        g.fillText(`用时 ${elapsed.toFixed(1)}s${best != null && elapsed <= best + 0.05 ? ' · 新纪录！' : ''}`, W / 2, GRID_Y + 185);
      } else {
        g.fillText('点「↻ 重开」再来一局', W / 2, GRID_Y + 185);
      }
      g.fillText('↻ 重开', W / 2, GRID_Y + 220);
    } else {
      g.font = '400 15px "Microsoft YaHei", sans-serif';
      g.fillStyle = '#b7a9c3';
      g.fillText('左键挖开 · 右键 / 旗模式插旗 · 首次点击必安全', W / 2, H - 12);
    }
    if (tex) tex.needsUpdate = true;
  }

  /* ---------------- 音效（Web Audio 轻合成，与整体音色一致）---------------- */
  let ac = null;
  function sfx(kind) {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const t = ac.currentTime;
      const tone = (f, t0, dur, type = 'sine', vol = 0.16) => {
        const o = ac.createOscillator(), gn = ac.createGain();
        o.type = type; o.frequency.value = f;
        gn.gain.setValueAtTime(vol, t + t0);
        gn.gain.exponentialRampToValueAtTime(0.001, t + t0 + dur);
        o.connect(gn).connect(ac.destination);
        o.start(t + t0); o.stop(t + t0 + dur);
      };
      if (kind === 'dig') tone(660, 0, 0.07, 'triangle');
      else if (kind === 'flag') tone(440, 0, 0.09, 'sine');
      else if (kind === 'boom') { tone(140, 0, 0.35, 'sawtooth', 0.22); tone(90, 0.05, 0.4, 'sine', 0.2); }
      else if (kind === 'win') { [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.09, 0.22, 'triangle', 0.14)); }
    } catch (e) { /* 音频不可用就静默 */ }
  }

  /* ---------------- 显示器屏幕平面（画布贴图，VR 可见）---------------- */
  let tex = null, screenMesh = null;

  function buildScreen() {
    const holder = room.getObjectByName('furn_Computer_01');
    if (!holder) { console.warn('[小游戏] 找不到显示器 furn_Computer_01'); return; }
    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;

    // 世界包围盒 → 屏幕面（显示器朝 -x，ry=-π/2，正面是世界 min.x）
    holder.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(holder);
    const size = bb.getSize(new THREE.Vector3());
    const cy = bb.min.y + size.y * 0.63;                 // 偏上（显示器屏幕区域）
    const front = new THREE.Vector3(bb.min.x - 0.008, cy, (bb.min.z + bb.max.z) / 2);
    const local = holder.worldToLocal(front.clone());

    const PH = 0.46, PW = PH * (W / H);                  // 房内屏幕加大（0.31→0.46，用户要求看得清）
    screenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(PW, PH),
      new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })
    );
    screenMesh.name = 'minigameScreen';
    screenMesh.position.copy(local);
    screenMesh.renderOrder = 2;                          // 盖在模型表面之上
    screenMesh.visible = false;                          // ★ 平时隐藏：点击显示器才出现
    holder.add(screenMesh);                              // 随 holder 旋转/搬动
    // holder 已旋转 -π/2：局部 +z 即世界 -x（朝屋内），平面默认法线 +z，无需再转
  }

  /* ---------------- 桌面浮窗 ---------------- */
  let win_ = null, open_ = false;

  function buildWindow() {
    win_ = document.createElement('div');
    win_.id = 'minigameWin';
    win_.style.cssText = [
      'position:fixed', 'left:50%', 'top:50%', 'transform:translate(-50%,-55%)',
      'z-index:60', 'display:none', 'flex-direction:column',
      'background:rgba(255,251,246,.97)', 'border:1px solid #f0dfc8',
      'border-radius:16px', 'box-shadow:0 14px 44px rgba(120,90,140,.25)',
      'overflow:hidden', 'font-family:"Microsoft YaHei",sans-serif',
    ].join(';');
    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;' +
      'padding:10px 16px;background:#fff3ea;border-bottom:1px solid #f0dfc8;user-select:none;';
    bar.innerHTML = '<b style="font-size:16px;color:#7a5aa0;">🎮 扫雷 · Minesweeper</b>';
    const closeBtn = document.createElement('button');
    closeBtn.textContent = '✕ 关闭';
    closeBtn.style.cssText = 'border:none;background:#ffe3ec;color:#c25a78;font-size:14px;' +
      'padding:6px 14px;border-radius:10px;cursor:pointer;font-family:inherit;';
    closeBtn.addEventListener('click', () => close());
    bar.appendChild(closeBtn);
    win_.appendChild(bar);
    win_.appendChild(canvas);
    document.body.appendChild(win_);

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) * (W / r.width);
      const y = (e.clientY - r.top) * (H / r.height);
      clickAt(x, y, e.button === 2);
    });
  }

  /* ---------------- 输入统一入口 ---------------- */
  /** 画布坐标点击（桌面事件与 VR uv 桥共用） */
  function clickAt(x, y, rightClick = false) {
    // 按钮
    if (y >= 52 && y <= 84) {
      if (x >= 120 && x <= 230) { newGame(); sfx('flag'); return; }              // 重开
      if (x >= 250 && x <= 360) { flagMode = !flagMode; draw(); return; }        // 旗模式
    }
    const c = Math.floor((x - GRID_X) / CELL), r = Math.floor((y - GRID_Y) / CELL);
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return;
    if (phase === 'win' || phase === 'lose') return;     // 结算后必须点重开
    if (rightClick || flagMode) toggleFlag(r, c);
    else dig(r, c);
  }

  function open() {
    if (open_) return;
    open_ = true;
    if (win_) win_.style.display = 'flex';
    draw();
    toast && toast('🎮 扫雷 · 左键挖开 · 右键/旗模式插旗 · 首次点击必安全');
  }

  function close() {
    if (!open_) return;
    open_ = false;
    if (screenMesh) screenMesh.visible = false;          // 关掉后显示器恢复原样
    if (win_) win_.style.display = 'none';
    drawCover();
  }

  /* ---------------- 右键显示器 = 弹出扫雷（桌面模式）----------------
     左键点击走 interact 注册；这里补右键：瞄准显示器右击直接弹窗。 */
  function bindContextMenu() {
    const el = (renderer && renderer.domElement) || document.getElementById('app');
    if (!el || !screenMesh) return;
    el.addEventListener('contextmenu', (e) => {
      if (open_) return;
      if (e.target !== el) return;
      const r = el.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        -((e.clientY - r.top) / r.height) * 2 + 1
      );
      const rc = new THREE.Raycaster();
      rc.setFromCamera(ndc, camera);
      const hit = rc.intersectObject(screenMesh, false)[0];
      if (hit && hit.distance <= 4.2) {
        e.preventDefault();
        open();
      }
    });
  }

  /* ---------------- Esc 关闭（先于主脚本的模式切换生效）---------------- */
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !open_) return;
    close();
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);   // 捕获阶段，确保最先收到

  /* ---------------- 对外交互注册 ---------------- */
  function init() {
    buildScreen();
    buildWindow();
    bindContextMenu();
    newGame();           // 画封面
    if (interact && screenMesh) {
      interact.register({
        name: 'minigameScreen',
        objects: [screenMesh],
        /** 屏幕平时 invisible：允许射线命中隐藏网格，作为"点击显示器打开"的热区 */
        allowInvisible: true,
        label: () => open_ ? '玩扫雷 · 点屏幕上的格子' : '玩个小游戏 💣 · 左键/右键都行',
        farHint: '走近显示器再玩',
        maxDist: 4.2,
        priority: 6,
        /** VR/桌面共用：命中即开或转发点击。hit.uv 由 PlaneGeometry 自动给出 */
        activate: (hit) => {
          if (!open_) { open(); return; }
          if (hit && hit.uv) clickAt(hit.uv.x * W, (1 - hit.uv.y) * H, false);
          else open();
        },
      });
      console.log('[小游戏] 显示器扫雷已注册（9×9 · 10 雷 · 右键/左键弹窗 + VR 屏幕直玩）');
    }
  }

  function update(dt) {
    /* 3D 屏幕只在 VR 模式亮起——桌面端只弹浮窗，避免"两个面板" */
    if (screenMesh) screenMesh.visible = open_ && !!(vrMode && vrMode());
    if (!open_ || phase !== 'play') return;
    elapsed = (performance.now() - startAt) / 1000;
    const sec = Math.floor(elapsed);
    if (sec !== lastSec) { lastSec = sec; draw(); }
    void dt;
  }

  return {
    init, update, open, close,
    toggle: () => (open_ ? close() : open()),
    isOpen: () => open_,
    clickAt, canvas,
    get screenMesh() { return screenMesh; },
    get state() { return { phase, flags, opened, elapsed }; },
    /** 测试辅助：棋盘快照（open/mine/flag），用于挑确定性的点击点 */
    get board() { return grid.map((row) => row.map((c) => ({ open: c.open, mine: c.mine, flag: c.flag }))); },
  };
}
