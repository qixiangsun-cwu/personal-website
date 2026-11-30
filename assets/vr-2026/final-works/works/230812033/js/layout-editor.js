/* =====================================================================
   Dream Room · 布局编辑器（Layout Editor）
   独立模块：给场景加一层"可视化拖拽 + 数值微调"能力
   用法：在 index.html 里 import 后调用 initLayoutEditor(ctx)
   ===================================================================== */
import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';

export function initLayoutEditor(ctx) {
  const { scene, camera, renderer, controls, room, registry, THREE: T } = ctx;
  const canvas = renderer.domElement;

  /* ---------------- 状态 ---------------- */
  const state = {
    enabled: false,
    selected: null,        // { holder, meta }
    mode: 'translate',     // translate | rotate | scale
    snap: 0.05,            // 移动步长 5cm
    rotSnap: Math.PI / 12, // 旋转步长 15°
    history: [],           // 撤销栈
  };

  /* ---------------- 选中框 ---------------- */
  const selBox = new THREE.BoxHelper(new THREE.Object3D(), 0xff3d7a);
  selBox.material.depthTest = false;
  selBox.material.transparent = true;
  selBox.material.opacity = 0.95;
  selBox.visible = false;
  selBox.renderOrder = 999;
  scene.add(selBox);

  // 地面网格（仅编辑模式显示，帮助判断位置）
  const grid = new THREE.GridHelper(14, 56, 0xff8fb0, 0xffd0dd);
  grid.material.transparent = true;
  grid.material.opacity = 0.5;
  grid.position.y = 0.005;
  grid.visible = false;
  scene.add(grid);

  /* ---------------- 变换控制器 ---------------- */
  const tc = new TransformControls(camera, canvas);
  tc.setSize(0.85);
  tc.addEventListener('dragging-changed', (e) => {
    controls.enabled = !e.value;
    if (!e.value) afterTransformCommit();
  });
  tc.addEventListener('objectChange', () => {
    if (state.selected?.holder) {
      selBox.setFromObject(state.selected.holder);
      refreshPanelValues();
    }
  });
  scene.add(tc);

  /* ---------------- UI 面板 ---------------- */
  // 注意：样式必须挂到 <head>。若把 <style> 写进 #le-panel（display:none）内部，
  // 其规则会失效，导致按钮渲染成 0×0 不可点击。
  const styleEl = document.createElement('style');
  styleEl.textContent = `
      #le-toggle{
        position:fixed;right:16px;bottom:56px;z-index:60;
        display:flex;align-items:center;gap:7px;
        font-family:"Microsoft YaHei",system-ui,sans-serif;font-size:12px;
        padding:9px 15px;border-radius:999px;cursor:pointer;border:none;
        background:linear-gradient(135deg,#ff7fa8,#ff9d6e);color:#fff;
        box-shadow:0 5px 18px rgba(255,110,150,.45);font-weight:600;
        transition:transform .18s,box-shadow .18s;
      }
      #le-toggle:hover{transform:translateY(-2px);box-shadow:0 8px 22px rgba(255,110,150,.55);}
      #le-toggle.on{background:linear-gradient(135deg,#7c5cff,#5aa9ff);box-shadow:0 5px 18px rgba(110,120,255,.45);}

      #le-panel{
        position:fixed;right:16px;bottom:110px;width:272px;z-index:61;
        font-family:"Microsoft YaHei","PingFang SC",system-ui,sans-serif;
        background:rgba(255,255,255,.96);backdrop-filter:blur(14px);
        border-radius:16px;box-shadow:0 10px 34px rgba(120,90,150,.24);
        border:1px solid rgba(255,255,255,.9);color:#5a4a68;
        display:none;overflow:hidden;
      }
      #le-panel.show{display:block;}
      .le-head{padding:11px 14px;font-size:12.5px;font-weight:700;color:#7a5aa0;
        background:linear-gradient(135deg,#f3ecff,#ffeef4);display:flex;
        justify-content:space-between;align-items:center;}
      .le-head .tag{font-size:9.5px;font-weight:600;padding:2px 7px;border-radius:999px;
        background:#fff;color:#e8506a;letter-spacing:.3px;}
      .le-body{padding:11px 14px 14px;}
      .le-empty{font-size:11.5px;color:#a99bb8;text-align:center;padding:16px 6px;line-height:1.7;}
      .le-row{display:flex;align-items:center;gap:7px;margin-bottom:8px;}
      .le-row label{width:52px;font-size:11px;color:#9a8cac;flex:0 0 52px;}
      .le-axis{width:18px;text-align:center;font-weight:700;font-size:11px;border-radius:5px;
        padding:2px 0;flex:0 0 18px;}
      .ax-x{background:#ffe3e8;color:#e8406a;}
      .ax-y{background:#e2f6e4;color:#3f9c52;}
      .ax-z{background:#e3eeff;color:#3f74c8;}
      .le-num{flex:1;min-width:0;font-family:ui-monospace,Consolas,monospace;font-size:11.5px;
        padding:4px 7px;border:1px solid #eee2f4;border-radius:7px;background:#fdfbff;color:#5a4a68;
        text-align:right;-moz-appearance:textfield;}
      .le-num::-webkit-outer-spin-button,.le-num::-webkit-inner-spin-button{-webkit-appearance:none;margin:0;}
      .le-num:focus{outline:none;border-color:#c9a8f0;background:#fff;}
      .le-spin{display:flex;flex-direction:column;gap:1px;}
      .le-spin button{width:20px;height:14px;border:none;background:#f0e7fa;color:#7a5aa0;
        border-radius:4px;font-size:9px;cursor:pointer;line-height:1;padding:0;}
      .le-spin button:hover{background:#e2d2f5;}
      .le-btns{display:flex;gap:6px;margin:9px 0 4px;}
      .le-btn{flex:1;padding:6px 0;font-size:11px;border-radius:8px;border:1px solid #eee2f4;
        background:#fff;color:#7a5aa0;cursor:pointer;font-family:inherit;transition:.15s;}
      .le-btn:hover{background:#faf4ff;border-color:#dcc7f5;}
      .le-btn.active{background:linear-gradient(135deg,#a98bff,#7fa8ff);color:#fff;border-color:transparent;}
      .le-slider{width:100%;margin:4px 0 2px;accent-color:#a98bff;}
      .le-hint{font-size:10px;color:#b0a2bd;line-height:1.65;margin-top:9px;
        padding-top:9px;border-top:1px dashed #efe4f7;}
      .le-hint b{color:#8a76a8;font-weight:600;}
      .le-id{font-size:10px;color:#b4a6c2;margin-bottom:9px;word-break:break-all;}
      .le-sec{font-size:10px;color:#b4a6c2;margin:10px 0 5px;letter-spacing:.4px;}
      .le-big{width:100%;padding:8px;font-size:11.5px;border-radius:9px;cursor:pointer;
        border:none;font-family:inherit;font-weight:600;margin-top:6px;
        background:linear-gradient(135deg,#7fd1c1,#5ab8a8);color:#fff;}
      .le-big:hover{filter:brightness(1.06);}
      .le-out{width:100%;height:64px;margin-top:6px;font-family:ui-monospace,monospace;
        font-size:9.5px;border:1px solid #eee2f4;border-radius:8px;padding:6px;
        background:#fdfbff;color:#6a5a78;resize:none;}
    `;
  document.head.appendChild(styleEl);

  const ui = document.createElement('div');
  ui.innerHTML = `
    <button id="le-toggle" title="打开布局编辑器（E 键）">🎯 调整布局</button>
    <div id="le-panel">
      <div class="le-head"><span>布局编辑器</span><span class="tag">LIVE</span></div>
      <div class="le-body" id="le-body">
        <div class="le-empty">点击场景中任意家具即可选中<br>然后拖箭头或输入数值微调</div>
      </div>
    </div>
  `;
  document.body.appendChild(ui);

  const panel = ui.querySelector('#le-panel');
  const body = ui.querySelector('#le-body');
  const toggleBtn = ui.querySelector('#le-toggle');

  /* ---------------- 选中逻辑 ---------------- */
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function pickAt(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    pointer.x = ((clientX - r.left) / r.width) * 2 - 1;
    pointer.y = -((clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(room.children, true);
    for (const h of hits) {
      let o = h.object;
      while (o && o !== room) {
        if (o.userData && o.userData.__isFurnitureHolder) return o;
        o = o.parent;
      }
    }
    return null;
  }

  // 给所有 furniture holder 打标记
  function markHolders() {
    for (const meta of registry.values()) {
      if (meta.holder) meta.holder.userData.__isFurnitureHolder = true;
    }
    room.traverse((o) => {
      if (o.name && o.name.startsWith('furn_')) o.userData.__isFurnitureHolder = true;
    });
    // 记录所有可拖动对象的初始状态，用于"全部还原"
  }

  function select(holder) {
    if (!holder) {
      state.selected = null;
      selBox.visible = false;
      tc.detach();
      renderEmpty();
      return;
    }
    const meta = findMeta(holder);
    state.selected = { holder, meta };
    selBox.setFromObject(holder);
    selBox.visible = true;
    tc.attach(holder);
    renderPanel();
  }

  function findMeta(holder) {
    for (const m of registry.values()) if (m.holder === holder) return m;
    // 程序化生成的家具没有 registry 记录，构造一个轻量 meta
    return {
      name: holder.name || 'custom',
      label: holder.userData.__leLabel || holder.name || '自定义物件',
      home: { x: holder.position.x, y: holder.position.y, z: holder.position.z, ry: holder.rotation.y, scale: holder.scale.x },
    };
  }

  /* ---------------- 面板渲染 ---------------- */
  function renderEmpty() {
    if (!state.enabled) return;
    body.innerHTML = `<div class="le-empty">点击场景中任意家具即可选中<br>然后拖箭头或输入数值微调</div>`;
  }

  function renderPanel() {
    if (!state.selected) return renderEmpty();
    const h = state.selected.holder;
    const m = state.selected.meta;
    body.innerHTML = `
      <div class="le-id">${m.label} · <span style="font-family:monospace">${m.name}</span></div>

      <div class="le-sec">位置 POSITION</div>
      <div class="le-row">
        <span class="le-axis ax-x">X</span>
        <input class="le-num" type="number" step="0.05" data-k="px">
        <div class="le-spin"><button data-spin="px:1">▲</button><button data-spin="px:-1">▼</button></div>
      </div>
      <div class="le-row">
        <span class="le-axis ax-y">Y</span>
        <input class="le-num" type="number" step="0.05" data-k="py">
        <div class="le-spin"><button data-spin="py:1">▲</button><button data-spin="py:-1">▼</button></div>
      </div>
      <div class="le-row">
        <span class="le-axis ax-z">Z</span>
        <input class="le-num" type="number" step="0.05" data-k="pz">
        <div class="le-spin"><button data-spin="pz:1">▲</button><button data-spin="pz:-1">▼</button></div>
      </div>

      <div class="le-sec">旋转 ROTATION.Y</div>
      <div class="le-row">
        <span class="le-axis ax-y">R</span>
        <input class="le-num" type="number" step="15" data-k="deg">
        <div class="le-spin"><button data-spin="deg:1">▲</button><button data-spin="deg:-1">▼</button></div>
      </div>

      <div class="le-sec">缩放 SCALE</div>
      <div class="le-row">
        <span class="le-axis ax-z">S</span>
        <input class="le-num" type="number" step="0.05" min="0.2" max="3" data-k="scale">
        <div class="le-spin"><button data-spin="scale:1">▲</button><button data-spin="scale:-1">▼</button></div>
      </div>

      <div class="le-sec">拖动步长 SNAP <span id="le-snapv" style="color:#a98bff;font-weight:700">5cm</span></div>
      <input class="le-slider" type="range" id="le-snaprange" min="0" max="5" step="1" value="1">

      <div class="le-btns">
        <button class="le-btn active" data-mode="translate">移动</button>
        <button class="le-btn" data-mode="rotate">旋转</button>
        <button class="le-btn" data-mode="scale">缩放</button>
      </div>

      <div class="le-btns">
        <button class="le-btn" id="le-reset">↺ 还原此项</button>
        <button class="le-btn" id="le-clear">取消选择</button>
      </div>

      <button class="le-big" id="le-export">📋 导出全部布局 → 控制台</button>
      <textarea class="le-out" id="le-out" readonly placeholder="点上面按钮后，这里会显示可直接发我的 JSON"></textarea>

      <div class="le-hint">
        <b>拖彩色箭头</b>直接移动 / 旋转 / 缩放。<br>
        <b>↑↓←→</b> 平移 · <b>Q / R</b> 转向 · <b>+ / -</b> 升降<br>
        <b>Del</b> 隐藏 · <b>Ctrl+Z</b> 撤销 · <b>E</b> 退出
      </div>
    `;
    // 初始值
    h.position.x !== undefined && setVal('px', h.position.x.toFixed(2));
    setVal('py', h.position.y.toFixed(2));
    setVal('pz', h.position.z.toFixed(2));
    setVal('deg', (THREE.MathUtils.radToDeg(h.rotation.y)).toFixed(1));
    setVal('scale', h.scale.x.toFixed(2));

    body.querySelectorAll('[data-mode]').forEach((b) => {
      b.onclick = () => {
        state.mode = b.dataset.mode;
        tc.setMode(state.mode);
        body.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('active', x === b));
      };
    });
    body.querySelectorAll('[data-k]').forEach((inp) => {
      inp.oninput = () => applyField(inp.dataset.k, parseFloat(inp.value));
      inp.onchange = () => applyField(inp.dataset.k, parseFloat(inp.value));
    });
    body.querySelectorAll('[data-spin]').forEach((b) => {
      b.onclick = (e) => {
        e.preventDefault();
        const [k, dir] = b.dataset.spin.split(':');
        nudge(k, parseInt(dir, 10));
      };
    });
    body.querySelector('#le-reset').onclick = () => resetSelected();
    body.querySelector('#le-clear').onclick = () => select(null);
    body.querySelector('#le-export').onclick = () => exportAll();
    const sr = body.querySelector('#le-snaprange');
    sr.oninput = () => {
      const opts = [0.01, 0.05, 0.1, 0.25, 0.5, 1.0];
      state.snap = opts[parseInt(sr.value, 10)];
      body.querySelector('#le-snapv').textContent =
        state.snap < 0.1 ? Math.round(state.snap * 100) + 'cm' : state.snap + 'm';
    };
  }

  function setVal(k, v) {
    const el = body.querySelector(`[data-k="${k}"]`);
    if (el && document.activeElement !== el) el.value = v;
  }
  function refreshPanelValues() {
    if (!state.selected) return;
    const h = state.selected.holder;
    setVal('px', h.position.x.toFixed(2));
    setVal('py', h.position.y.toFixed(2));
    setVal('pz', h.position.z.toFixed(2));
    setVal('deg', THREE.MathUtils.radToDeg(h.rotation.y).toFixed(1));
    setVal('scale', h.scale.x.toFixed(2));
  }

  /* ---------------- 应用修改 ---------------- */
  function pushHistory() {
    if (!state.selected) return;
    const h = state.selected.holder;
    state.history.push({
      holder: h,
      pos: h.position.clone(),
      rotY: h.rotation.y,
      scale: h.scale.x,
    });
    if (state.history.length > 80) state.history.shift();
  }

  function afterTransformCommit() {
    // 拖拽结束后把位置吸附到网格（可选）
    snapHolder();
    selBox.setFromObject(state.selected.holder);
    refreshPanelValues();
  }

  function snapHolder() {
    if (!state.selected || state.snap <= 0.001) return;
    const h = state.selected.holder;
    h.position.x = Math.round(h.position.x / state.snap) * state.snap;
    h.position.z = Math.round(h.position.z / state.snap) * state.snap;
  }

  function applyField(k, v) {
    if (!state.selected || Number.isNaN(v)) return;
    const h = state.selected.holder;
    if (k === 'px') h.position.x = v;
    if (k === 'py') h.position.y = v;
    if (k === 'pz') h.position.z = v;
    if (k === 'deg') h.rotation.y = THREE.MathUtils.degToRad(v);
    if (k === 'scale') h.scale.setScalar(Math.max(0.2, Math.min(3, v)));
    selBox.setFromObject(h);
  }

  function nudge(k, dir) {
    if (!state.selected) return;
    pushHistory();
    const h = state.selected.holder;
    const s = state.snap;
    if (k === 'px') h.position.x += dir * s;
    if (k === 'py') h.position.y += dir * s;
    if (k === 'pz') h.position.z += dir * s;
    if (k === 'deg') h.rotation.y += dir * THREE.MathUtils.degToRad(15);
    if (k === 'scale') h.scale.setScalar(Math.max(0.2, h.scale.x + dir * 0.05));
    selBox.setFromObject(h);
    refreshPanelValues();
  }

  function resetSelected() {
    if (!state.selected) return;
    const h = state.selected.holder;
    const home = state.selected.meta.home;
    if (!home) return;
    h.position.set(home.x, home.y, home.z);
    h.rotation.y = home.ry;
    h.scale.setScalar(home.scale ?? 1);
    selBox.setFromObject(h);
    refreshPanelValues();
  }

  /* ---------------- 导出布局 ---------------- */
  function collectLayout() {
    const out = [];
    room.traverse((o) => {
      if (o.userData && o.userData.__isFurnitureHolder) {
        out.push({
          name: (o.name || '').replace('furn_', ''),
          x: +o.position.x.toFixed(2),
          y: +o.position.y.toFixed(2),
          z: +o.position.z.toFixed(2),
          ry: +(THREE.MathUtils.radToDeg(o.rotation.y)).toFixed(1),
          s: +o.scale.x.toFixed(2),
        });
      }
    });
    return out;
  }

  function exportAll() {
    const data = collectLayout();
    const json = JSON.stringify(data, null, 0);
    const ta = body.querySelector('#le-out');
    if (ta) ta.value = json;
    // 同时打印到控制台，方便复制
    console.log('%c[DreamRoom 布局]', 'color:#e8506a;font-weight:700', data);
    console.log(json);
    return json;
  }

  /* ---------------- 键盘 ---------------- */
  addEventListener('keydown', (e) => {
    // E 开关
    if (e.key === 'e' || e.key === 'E') {
      if (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
      toggle(!state.enabled);
      return;
    }
    if (!state.enabled || !state.selected) return;
    // 只在输入框里打字时放行（方向键/退格留给输入框）
    const ae = document.activeElement;
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) return;

    let handled = true;
    switch (e.key) {
      case 'ArrowLeft':  nudge('px', -1); break;
      case 'ArrowRight': nudge('px',  1); break;
      case 'ArrowUp':    nudge('pz', -1); break;
      case 'ArrowDown':  nudge('pz',  1); break;
      case 'q': case 'Q': nudge('deg',  1); break;
      case 'r': case 'R': nudge('deg', -1); break;
      // 上下抬降（备用键，避免与页面滚动冲突）
      case '+': case '=': nudge('py',  1); break;
      case '-': case '_': nudge('py', -1); break;
      case '[': case '{': nudge('scale', -1); break;
      case ']': case '}': nudge('scale',  1); break;
      case 'Delete': case 'Backspace': {
        state.selected.holder.visible = !state.selected.holder.visible;
        toast(state.selected.holder.visible ? '已显示' : '已隐藏（再按一次恢复）');
        break;
      }
      case 'z': case 'Z':
        if (e.ctrlKey || e.metaKey) {
          const prev = state.history.pop();
          if (prev) {
            prev.holder.position.copy(prev.pos);
            prev.holder.rotation.y = prev.rotY;
            prev.holder.scale.setScalar(prev.scale);
            if (state.selected.holder === prev.holder) {
              selBox.setFromObject(prev.holder); refreshPanelValues();
            }
          }
        } else handled = false;
        break;
      default: handled = false;
    }
    if (handled) e.preventDefault();
  });

  /* ---------------- 点击拾取 ---------------- */
  let downPos = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (!state.enabled || e.button !== 0) return;
    downPos = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!state.enabled || e.button !== 0) return;
    if (!downPos) return;
    const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    downPos = null;
    if (moved > 5) return;           // 拖拽视角，不算点选
    if (tc.dragging) return;
    const hit = pickAt(e.clientX, e.clientY);
    // 点到空白处 → 取消选择（避免"点一下画布就把选中换掉"的困惑）
    select(hit);
    if (!hit) toast('已取消选择');
  });

  /* ---------------- 开关 ---------------- */
  function toggle(on) {
    state.enabled = on ?? !state.enabled;
    toggleBtn.classList.toggle('on', state.enabled);
    toggleBtn.textContent = state.enabled ? '✕ 退出调整' : '🎯 调整布局';
    panel.classList.toggle('show', state.enabled);
    grid.visible = state.enabled;
    if (!state.enabled) {
      select(null);
    } else {
      markHolders();
      renderEmpty();
      toast('调整模式：点击家具即可选中');
    }
    return state.enabled;
  }
  toggleBtn.onclick = () => toggle();

  // 在编辑模式下，点击空白取消选择
  canvas.addEventListener('dblclick', () => { if (state.enabled) select(null); });

  /* ---------------- 轻提示 ---------------- */
  let toastEl = null;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.style.cssText = `position:fixed;left:50%;bottom:96px;transform:translateX(-50%);
        background:rgba(60,45,75,.92);color:#fff;font-size:11.5px;padding:7px 15px;
        border-radius:999px;font-family:"Microsoft YaHei",sans-serif;z-index:99;
        pointer-events:none;transition:opacity .3s;`;
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.style.opacity = '1';
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { toastEl.style.opacity = '0'; }, 1600);
  }

  /* ---------------- 对外 API ---------------- */
  const api = {
    enable: () => toggle(true),
    disable: () => toggle(false),
    selectByName: (n) => {
      let target = null;
      room.traverse((o) => { if (!target && o.name === 'furn_' + n) target = o; });
      if (target) select(target);
      return !!target;
    },
    collect: collectLayout,
    exportJSON: exportAll,
    state,
  };
  window.__LAYOUT_EDITOR__ = api;
  return api;
}
