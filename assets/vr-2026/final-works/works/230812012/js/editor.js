// ======================================================================
// 守灯人 · 场景细节编辑器（独立文件，不影响游戏本体逻辑）
// 用法：
//   游戏内按 B 键或点右上角「编辑场景」按钮进入/退出编辑模式。
//   进入后鼠标解锁，左键点选模型；拖拽移动；滚轮缩放距离。
//   快捷键：
//     左键拖拽        在水平面移动选中模型（Shift+拖拽 = 上下移动）
//     Q / E           绕 Y 轴旋转
//     [ / ]           缩小 / 放大
//     Delete          删除选中模型（Ctrl+Z 撤销）
//     Ctrl+Z          撤销上一步
//   修改会自动保存在浏览器 localStorage（键 lantern-edits），
//   刷新页面后自动应用。面板上的「导出JSON」可复制修改清单，
//   「清空修改」恢复原状。
// ======================================================================
(function () {
  'use strict';
  if (!window.LANTERN) { console.warn('[editor] window.LANTERN 不存在'); return; }
  const { THREE, scene, camera, renderer, canvas } = window.LANTERN;
  const STORE_KEY = 'lantern-edits';
  const ADDED_KEY = 'lantern-added-models';
  const LIGHT_KEY = 'lantern-light-edits';
  const BASE_LAYOUT_BACKUP_KEY = 'lantern-base-layout-backup-20261120';
  const USER_LAYOUT_RESTORE_KEY = 'lantern-user-layout-restore-20261120-v2';
  const USER_LAYOUT_PRE_RESTORE_KEY = 'lantern-user-layout-pre-restore-20261120-v2';

  // ---------- 状态 ----------
  let active = false;
  let selected = null;
  let boxHelper = null;
  let undoStack = [];      // {obj, snap}
  let dragMode = null;     // null | 'move' | 'lift'
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  // ---------- 持久化 ----------
  function objPath(obj) {   // 从 scene 到该对象的子索引路径（构建顺序确定，可稳定复现）
    const path = [];
    let o = obj;
    while (o && o !== scene) { const p = o.parent; path.unshift(p.children.indexOf(o)); o = p; }
    return path;
  }
  function pathKey(path) { return (path || []).join('/'); }
  function objByPath(path) {
    let o = scene;
    for (const i of path) { o = o.children[i]; if (!o) return null; }
    return o;
  }
  function assignEditorIds() {
    scene.traverse(o => {
      if (!o || o === scene) return;
      if (!o.userData.__editorId) o.userData.__editorId = pathKey(objPath(o));
      if (o.userData.__editorOriginalVisible === undefined) {
        o.userData.__editorOriginalVisible = o.visible;
      }
    });
  }
  function objById(id) {
    if (!id) return null;
    let found = null;
    scene.traverse(o => {
      if (!found && o !== scene && o.userData && o.userData.__editorId === id) found = o;
    });
    return found;
  }
  function resolveEditObject(ed) {
    let o = objById(ed.id);
    if (!o && ed.path) {
      o = objByPath(ed.path);
      if (o && !o.userData.__editorId) o.userData.__editorId = pathKey(ed.path);
    }
    if (o && !ed.id) ed.id = o.userData.__editorId;
    return o;
  }
  function isVisibilityLocked(obj) {
    return !!(obj && obj.userData && obj.userData.__editorLockedVisible);
  }
  function isTransformLocked(obj) {
    return !!(obj && obj.userData && obj.userData.__editorLockedTransform);
  }
  function snapshot(obj) {
    return { p: obj.position.toArray(), r: obj.rotation.toArray().slice(0, 3), s: obj.scale.toArray(), v: obj.visible };
  }
  function saveEdits() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(edits)); refreshPanel(); } catch (e) {}
  }
  function loadEdits() { try { return JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); } catch (e) { return []; } }
  function loadAdditions() {
    try { return JSON.parse(localStorage.getItem(ADDED_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveAdditions() {
    try { localStorage.setItem(ADDED_KEY, JSON.stringify(additions)); } catch (e) {}
  }
  function loadLightEdits() {
    try { return JSON.parse(localStorage.getItem(LIGHT_KEY) || '{}'); } catch (e) { return {}; }
  }
  function saveLightEdits() {
    try { localStorage.setItem(LIGHT_KEY, JSON.stringify(lightEdits)); } catch (e) {}
  }

  let additions = loadAdditions();
  let lightEdits = loadLightEdits();
  function spawnAddedModel(entry) {
    const opts = {
      x: entry.x || 0, y: entry.y || 0, z: entry.z || 0,
      yaw: entry.yaw || 0, dir: entry.dir
    };
    if (entry.height) opts.height = entry.height;
    if (entry.width) opts.width = entry.width;
    const slot = LanternModels.place(scene, entry.name, opts);
    slot.userData.__editorId = 'added/' + entry.id;
    slot.userData.__editorAdded = entry.id;
    return slot;
  }

  // 先针对完整场景建立稳定 ID，再应用修改。这样后续删除对象不会打乱
  // 其他模型保存的索引路径，也不会改动它们已有的位置和尺寸。
  for (const entry of additions) spawnAddedModel(entry);
  assignEditorIds();
  scene.traverse(o => {
    if (!o || o === scene) return;
    if (!o.visible || o.userData.__editorObsoleteDecoration) {
      o.userData.__editorProtectedHidden = true;
    }
  });
  let edits = loadEdits();

  // 上一版把基础模型的 pos/rot/scale 全部删掉，确实能避开错位，但也会
  // 一并抹掉用户已经整理好的布局。这里从那次重置前的备份恢复，只丢弃
  // 没有稳定 id 的旧路径变换；隐藏、删除和所有 added/ 模型保持不变。
  function restoreUserLayoutFromBackup() {
    if (localStorage.getItem(USER_LAYOUT_RESTORE_KEY)) return;
    try {
      const rawBackup = localStorage.getItem(BASE_LAYOUT_BACKUP_KEY);
      if (!rawBackup) {
        localStorage.setItem(BASE_LAYOUT_BACKUP_KEY, JSON.stringify({
          createdAt: new Date().toISOString(),
          edits: JSON.parse(JSON.stringify(edits)),
          additions: JSON.parse(JSON.stringify(additions)),
          lightEdits: JSON.parse(JSON.stringify(lightEdits))
        }));
        localStorage.setItem(USER_LAYOUT_RESTORE_KEY, 'no-backup');
        return;
      }

      const backup = JSON.parse(rawBackup);
      const recovered = [];
      const seen = new Set();
      for (const source of Array.isArray(backup.edits) ? backup.edits : []) {
        const ed = JSON.parse(JSON.stringify(source || {}));
        const id = typeof ed.id === 'string' ? ed.id : '';
        const hasStableId = id.length > 0;
        const added = hasStableId && id.indexOf('added/') === 0;
        const target = hasStableId ? resolveEditObject(ed) : null;

        // 旧版记录只有 path，场景增删后 path 会指向别的模型；这类变换
        // 不再应用，但保留隐藏/删除状态，避免旧模型重新冒出来。
        if (!hasStableId && !added) {
          delete ed.pos;
          delete ed.rot;
          delete ed.scale;
        }
        if (hasStableId && !added && !target &&
            !ed.hidden && !ed.removed) {
          continue;
        }
        const dedupeKey = id || ('path:' + pathKey(ed.path));
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        recovered.push(ed);
      }

      localStorage.setItem(USER_LAYOUT_PRE_RESTORE_KEY, JSON.stringify({
        createdAt: new Date().toISOString(),
        edits: JSON.parse(JSON.stringify(edits)),
        additions: JSON.parse(JSON.stringify(additions)),
        lightEdits: JSON.parse(JSON.stringify(lightEdits))
      }));
      localStorage.setItem(STORE_KEY, JSON.stringify(recovered));
      localStorage.setItem(USER_LAYOUT_RESTORE_KEY, 'done');
      setTimeout(() => location.reload(), 40);
    } catch (e) {
      try {
        localStorage.setItem(USER_LAYOUT_RESTORE_KEY, 'failed');
      } catch (ignored) {
        // localStorage 不可用时保持当前场景，不与页面加载争抢。
      }
    }
  }
  restoreUserLayoutFromBackup();

  // 恢复后会刷新一次；继续应用当前记录。
  edits = loadEdits();
  for (const ed of edits) resolveEditObject(ed);
  try { localStorage.setItem(STORE_KEY, JSON.stringify(edits)); } catch (e) {}

  function applyEdits() {
    const removals = [];
    for (const ed of edits) {
      const o = resolveEditObject(ed);
      if (!o) continue;
      const visibilityLocked = isVisibilityLocked(o);
      const protectVisibility = visibilityLocked || o.userData.__editorProtectedHidden ||
        o.userData.__editorTransient || o.userData.__editorObsoleteDecoration;
      if (ed.hidden !== undefined) {
        if (protectVisibility) delete ed.hidden;
        else o.visible = ed.hidden ? false : true;
      }
      if (visibilityLocked) o.visible = true;
      if (isTransformLocked(o)) {
        delete ed.pos;
        delete ed.rot;
        delete ed.scale;
      } else {
        if (ed.pos) o.position.fromArray(ed.pos);
        if (ed.rot) o.rotation.set(ed.rot[0], ed.rot[1], ed.rot[2]);
        if (ed.scale) o.scale.fromArray(ed.scale);
      }
      if (ed.removed) {
        if (visibilityLocked) delete ed.removed;
        else removals.push(o);
      }
    }
    scene.traverse(o => {
      if (o !== scene && isVisibilityLocked(o)) o.visible = true;
      if (o !== scene && (o.userData.__editorProtectedHidden ||
        o.userData.__editorObsoleteDecoration)) {
        o.visible = false;
      }
    });
    for (const o of removals) if (o.parent) o.parent.remove(o);
    try { localStorage.setItem(STORE_KEY, JSON.stringify(edits)); } catch (e) {}
  }
  function captureLightBase(light) {
    if (!light.userData.__lightBase) {
      light.userData.__lightBase = {
        intensity: light.intensity,
        color: light.color ? light.color.getHex() : 0xffffff,
        distance: light.distance,
        angle: light.angle,
        penumbra: light.penumbra
      };
    }
    return light.userData.__lightBase;
  }
  function applyLightRecord(light, ed) {
    if (!light || !ed) return;
    if (ed.intensity !== undefined) light.intensity = ed.intensity;
    if (ed.color !== undefined && light.color) light.color.setHex(ed.color);
    if (ed.distance !== undefined && light.distance !== undefined) light.distance = ed.distance;
    if (ed.angle !== undefined && light.angle !== undefined) light.angle = ed.angle;
    if (ed.penumbra !== undefined && light.penumbra !== undefined) light.penumbra = ed.penumbra;
    light.userData.__editorLockedLight = true;
  }
  function applySavedLightEdits() {
    scene.traverse(o => {
      if (!o.isLight) return;
      captureLightBase(o);
      const id = o.userData.__editorId;
      if (id && lightEdits[id]) applyLightRecord(o, lightEdits[id]);
    });
  }
  function recordEdit(obj) {
    const path = objPath(obj);
    const id = obj.userData.__editorId || pathKey(path);
    obj.userData.__editorId = id;
    let ed = edits.find(e => e.id === id ||
      (!e.id && JSON.stringify(e.path) === JSON.stringify(path)));
    if (!ed) { ed = { id, path }; edits.push(ed); }
    ed.id = id;
    const snap = snapshot(obj);
    if (!isTransformLocked(obj)) {
      ed.pos = snap.p; ed.rot = snap.r; ed.scale = snap.s;
    } else {
      delete ed.pos;
      delete ed.rot;
      delete ed.scale;
    }
    ed.hidden = isVisibilityLocked(obj) ? false : !snap.v;
    saveEdits();
    return ed;
  }
  function bakeHiddenObjects() {
    const hiddenEdits = edits.filter(ed => {
      if (!ed.hidden || ed.removed) return false;
      return !isVisibilityLocked(resolveEditObject(ed));
    });
    const targets = [];
    for (const ed of hiddenEdits) {
      const obj = resolveEditObject(ed);
      if (!obj) continue;
      ed.removed = true;
      if (!targets.includes(obj)) targets.push(obj);
    }
    if (!targets.length) {
      panel.querySelector('#ed-sel').textContent = '没有可固化的隐藏模型';
      return;
    }
    select(null);
    undoStack = [];
    const removedAddedIds = [];
    for (const obj of targets) {
      if (obj.userData.__editorAdded) removedAddedIds.push(obj.userData.__editorAdded);
      if (obj.parent) obj.parent.remove(obj);
    }
    if (removedAddedIds.length) {
      additions = additions.filter(a => !removedAddedIds.includes(a.id));
      saveAdditions();
    }
    saveEdits();
    panel.querySelector('#ed-sel').textContent =
      '已从场景移除 ' + targets.length + ' 个模型/组，刷新后仍保持删除';
  }
  function restoreOriginalHidden() {
    let count = 0;
    scene.traverse(o => {
      if (o === scene) return;
      if (o.userData.__editorOriginalVisible === false && o.visible) {
        o.visible = false;
        recordEdit(o);
        count++;
      }
    });
    select(null);
    saveEdits();
    panel.querySelector('#ed-sel').textContent =
      '已恢复初始隐藏状态：' + count + ' 个对象';
  }
  function deleteObsoleteDecorations() {
    const targets = [];
    scene.traverse(o => {
      if (o !== scene && o.userData.__editorObsoleteDecoration) targets.push(o);
    });
    const roots = targets.filter(o => {
      let p = o.parent;
      while (p && p !== scene) {
        if (targets.includes(p)) return false;
        p = p.parent;
      }
      return true;
    });
    if (!roots.length) {
      panel.querySelector('#ed-sel').textContent = '没有可清理的隐形装饰';
      return;
    }
    select(null);
    for (const obj of roots) {
      const path = objPath(obj);
      const id = obj.userData.__editorId || pathKey(path);
      obj.userData.__editorId = id;
      let ed = edits.find(e => e.id === id);
      if (!ed) {
        ed = { id, path, hidden: true };
        edits.push(ed);
      }
      ed.removed = true;
      if (obj.parent) obj.parent.remove(obj);
    }
    undoStack = [];
    saveEdits();
    panel.querySelector('#ed-sel').textContent =
      '已永久清理 ' + roots.length + ' 个隐形装饰，刷新后保持删除';
  }
  function addSelectedModel() {
    const selectEl = panel.querySelector('#ed-model-select');
    const model = LanternModels.ADDABLE_MODELS[Number(selectEl.value)];
    if (!model) return;
    const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const point = new THREE.Vector3();
    raycaster.setFromCamera(ndc.set(0, 0), camera);
    if (!raycaster.ray.intersectPlane(ground, point)) {
      camera.getWorldDirection(point);
      point.multiplyScalar(8).add(camera.position);
      point.y = 0;
    }
    const entry = {
      id: Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      name: model.name,
      label: model.label,
      dir: model.dir,
      height: model.height,
      width: model.width,
      x: point.x,
      y: 0,
      z: point.z,
      yaw: 0
    };
    const slot = spawnAddedModel(entry);
    additions.push(entry);
    saveAdditions();
    select(slot);
    panel.querySelector('#ed-sel').textContent =
      '已添加：' + model.label + '\n位置：(' +
      point.x.toFixed(1) + ', 0, ' + point.z.toFixed(1) + ')';
  }
  function pushUndo(obj) {
    undoStack.push({ obj, snap: snapshot(obj) });
    if (undoStack.length > 60) undoStack.shift();
  }
  function undo() {
    const u = undoStack.pop();
    if (!u) return;
    u.obj.position.fromArray(u.snap.p);
    u.obj.rotation.set(u.snap.r[0], u.snap.r[1], u.snap.r[2]);
    u.obj.scale.fromArray(u.snap.s);
    u.obj.visible = u.snap.v;
    recordEdit(u.obj);
    if (selected === u.obj && boxHelper) boxHelper.update();
    showSelInfo(selected);
    updateSliders();
    lastUndoObj.o = null;
  }

  // 应用历史修改（页面加载即生效）
  applyEdits();
  applySavedLightEdits();

  // ---------- UI ----------
  const panel = document.createElement('div');
  panel.id = 'scene-editor';
  panel.style.cssText = 'position:fixed;top:14px;right:14px;z-index:9999;display:none;' +
    'background:rgba(12,18,26,.92);color:#dfe;padding:12px 14px;border-radius:10px;' +
    'font:13px/1.6 system-ui,sans-serif;width:270px;border:1px solid #3a5;user-select:none;';
  panel.innerHTML = `
    <div style="font-weight:bold;margin-bottom:6px;">场景编辑器</div>
    <div id="ed-sel" style="color:#9ac;margin-bottom:8px;word-break:break-all;">未选中（点击场景中的模型）</div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">
      <button data-act="del" style="${btn()}">删除</button>
      <button data-act="undo" style="${btn()}">撤销</button>
      <button data-act="hide" style="${btn()}">隐藏</button>
      <button data-act="showall" style="${btn()}">全部显示</button>
      <button data-act="restorehidden" style="${btn()}">撤销全部显示</button>
      <button data-act="cleanobsolete" style="${btn()}">删除隐形装饰</button>
    </div>
    <div style="display:flex;gap:6px;margin-bottom:8px;">
      <select id="ed-model-select" style="flex:1;min-width:0;background:#0a0f14;color:#cec;border:1px solid #3a5;border-radius:6px;padding:4px;"></select>
      <button data-act="addmodel" style="${btn()}">添加模型</button>
    </div>
    <div style="border-top:1px solid #2b4735;padding-top:8px;margin-bottom:8px;">
      <div style="font-weight:bold;font-size:12px;margin-bottom:5px;">灯光编辑</div>
      <select id="ed-light-select" style="width:100%;background:#0a0f14;color:#cec;border:1px solid #3a5;border-radius:6px;padding:4px;margin-bottom:5px;"></select>
      <div style="display:flex;align-items:center;gap:5px;margin-bottom:4px;">
        <span style="width:46px;">颜色</span>
        <input type="color" id="ed-light-color" style="width:44px;height:26px;background:none;border:0;">
        <span style="width:46px;">强度</span>
        <input type="number" id="ed-light-intensity" step="0.1" min="0" style="width:64px;background:#0a0f14;color:#cec;border:1px solid #3a5;border-radius:4px;padding:2px;">
      </div>
      <div style="display:flex;align-items:center;gap:5px;margin-bottom:4px;">
        <span style="width:46px;">范围</span>
        <input type="number" id="ed-light-distance" step="1" min="0" style="width:82px;background:#0a0f14;color:#cec;border:1px solid #3a5;border-radius:4px;padding:2px;">
        <button data-act="resetlight" style="${btn()}">恢复</button>
      </div>
    </div>
    <div style="display:flex;gap:6px;margin-bottom:8px;">
      <button data-act="export" style="${btn()}">导出JSON</button>
      <button data-act="bake" style="${btn()}">固化删除</button>
      <button data-act="clear" style="${btn()}">清空修改</button>
    </div>
    <div style="display:flex;gap:6px;margin-bottom:8px;">
      <button data-act="child" style="${btn()};flex:1;">选子物体 (O)</button>
      <button data-act="parent" style="${btn()};flex:1;">选上级 (P)</button>
    </div>
    <div id="ed-ctrl" style="display:none;margin-bottom:8px;">
      <div style="font-weight:bold;font-size:12px;margin-bottom:2px;">位置（米）</div>
      <div style="display:flex;align-items:center;gap:4px;margin-bottom:2px;">
        <span style="width:16px;color:#f77;">X</span>
        <input type="range" id="ed-px" style="flex:1;" step="0.1">
        <input type="number" id="ed-pvx" step="0.1" style="width:52px;background:#0a0f14;color:#9ac;border:1px solid #3a5;border-radius:4px;text-align:right;font-size:11px;padding:1px 2px;">
      </div>
      <div style="display:flex;align-items:center;gap:4px;margin-bottom:2px;">
        <span style="width:16px;color:#6f6;">Y</span>
        <input type="range" id="ed-py" style="flex:1;" step="0.1">
        <input type="number" id="ed-pvy" step="0.1" style="width:52px;background:#0a0f14;color:#9ac;border:1px solid #3a5;border-radius:4px;text-align:right;font-size:11px;padding:1px 2px;">
      </div>
      <div style="display:flex;align-items:center;gap:4px;margin-bottom:2px;">
        <span style="width:16px;color:#79f;">Z</span>
        <input type="range" id="ed-pz" style="flex:1;" step="0.1">
        <input type="number" id="ed-pvz" step="0.1" style="width:52px;background:#0a0f14;color:#9ac;border:1px solid #3a5;border-radius:4px;text-align:right;font-size:11px;padding:1px 2px;">
      </div>
      <div style="font-weight:bold;font-size:12px;margin:6px 0 2px;">尺寸（宽 / 高 / 深，米）</div>
      <div style="display:flex;align-items:center;gap:4px;margin-bottom:2px;">
        <span style="width:26px;">宽</span>
        <input type="range" id="ed-sx" style="flex:1;">
        <input type="number" id="ed-svx" step="0.01" style="width:52px;background:#0a0f14;color:#9ac;border:1px solid #3a5;border-radius:4px;text-align:right;font-size:11px;padding:1px 2px;">
      </div>
      <div style="display:flex;align-items:center;gap:4px;margin-bottom:2px;">
        <span style="width:26px;">高</span>
        <input type="range" id="ed-sy" style="flex:1;">
        <input type="number" id="ed-svy" step="0.01" style="width:52px;background:#0a0f14;color:#9ac;border:1px solid #3a5;border-radius:4px;text-align:right;font-size:11px;padding:1px 2px;">
      </div>
      <div style="display:flex;align-items:center;gap:4px;margin-bottom:2px;">
        <span style="width:26px;">深</span>
        <input type="range" id="ed-sz" style="flex:1;">
        <input type="number" id="ed-svz" step="0.01" style="width:52px;background:#0a0f14;color:#9ac;border:1px solid #3a5;border-radius:4px;text-align:right;font-size:11px;padding:1px 2px;">
      </div>
    </div>
    <textarea id="ed-io" style="width:100%;height:90px;background:#0a0f14;color:#cec;border:1px solid #3a5;border-radius:6px;font-size:11px;"></textarea>
    <div id="ed-camhint" style="margin-top:6px;color:#8a9;font-size:11px;">点选后：拖箭头=沿轴移动 · 拖物体=自由移动 · 滑条或直接输入数值调位置/宽高深 · Shift+拖拽升降 · Q/E旋转 · Del删除</div>`;
  function btn() { return 'background:#284034;color:#cfe;border:0;border-radius:6px;padding:4px 8px;cursor:pointer;'; }
  const modelSelect = panel.querySelector('#ed-model-select');
  LanternModels.ADDABLE_MODELS.forEach((m, i) => {
    const option = document.createElement('option');
    option.value = String(i);
    option.textContent = m.label;
    modelSelect.appendChild(option);
  });
  const lightSelect = panel.querySelector('#ed-light-select');
  const lightColor = panel.querySelector('#ed-light-color');
  const lightIntensity = panel.querySelector('#ed-light-intensity');
  const lightDistance = panel.querySelector('#ed-light-distance');
  let editableLights = [];
  function refreshLightChoices() {
    editableLights = [];
    lightSelect.innerHTML = '';
    scene.traverse(o => {
      if (o.isLight && !o.userData.__editorHelper) editableLights.push(o);
    });
    editableLights.sort((a, b) =>
      (a.userData.__editorId || '').localeCompare(b.userData.__editorId || ''));
    editableLights.forEach((light, i) => {
      const option = document.createElement('option');
      option.value = String(i);
      const id = light.userData.__editorId || String(i);
      option.textContent = light.type + ' · ' + (light.name || id) + ' · ' +
        light.intensity.toFixed(1);
      lightSelect.appendChild(option);
    });
    updateLightControls();
  }
  function selectedLight() {
    return editableLights[Number(lightSelect.value)] || null;
  }
  function updateLightControls() {
    const light = selectedLight();
    if (!light) return;
    lightColor.value = '#' + light.color.getHexString();
    lightIntensity.value = Number(light.intensity).toFixed(1);
    lightDistance.value = Number.isFinite(light.distance) ? light.distance.toFixed(0) : '';
    lightDistance.disabled = light.distance === undefined;
  }
  function commitLightControls() {
    const light = selectedLight();
    if (!light) return;
    captureLightBase(light);
    const id = light.userData.__editorId;
    const ed = {
      intensity: Math.max(0, Number(lightIntensity.value) || 0),
      color: parseInt(lightColor.value.slice(1), 16),
      locked: true
    };
    if (Number.isFinite(light.distance) && lightDistance.value !== '') {
      ed.distance = Math.max(0, Number(lightDistance.value) || 0);
    }
    lightEdits[id] = ed;
    applyLightRecord(light, ed);
    saveLightEdits();
    const option = lightSelect.options[Number(lightSelect.value)];
    if (option) option.textContent = light.type + ' · ' + (light.name || id) +
      ' · ' + light.intensity.toFixed(1);
  }
  function resetSelectedLight() {
    const light = selectedLight();
    if (!light) return;
    const base = captureLightBase(light);
    light.intensity = base.intensity;
    if (light.color) light.color.setHex(base.color);
    if (base.distance !== undefined && light.distance !== undefined) light.distance = base.distance;
    light.userData.__editorLockedLight = false;
    delete lightEdits[light.userData.__editorId];
    saveLightEdits();
    updateLightControls();
    refreshLightChoices();
  }
  refreshLightChoices();
  lightSelect.addEventListener('change', updateLightControls);
  lightColor.addEventListener('input', commitLightControls);
  lightIntensity.addEventListener('input', commitLightControls);
  lightDistance.addEventListener('input', commitLightControls);

  const toggleBtn = document.createElement('button');
  toggleBtn.textContent = '编辑场景 (B)';
  toggleBtn.style.cssText = 'position:fixed;top:14px;right:14px;z-index:9998;' +
    'background:#1a2c22;color:#8fc79a;border:1px solid #3a5;border-radius:8px;' +
    'padding:6px 12px;cursor:pointer;font:13px system-ui,sans-serif;';
  document.body.appendChild(panel);
  document.body.appendChild(toggleBtn);

  function refreshPanel() {
    const io = panel.querySelector('#ed-io');
    if (io) io.value = JSON.stringify(edits, null, 1);
  }
  refreshPanel();

  panel.addEventListener('click', e => {
    const act = e.target && e.target.dataset && e.target.dataset.act;
    if (!act) return;
    if (act === 'del' && selected) {
      if (isVisibilityLocked(selected)) {
        selected.visible = true;
        panel.querySelector('#ed-sel').textContent = '这是试炼必需结构，不能隐藏或删除';
      } else {
        pushUndo(selected); selected.visible = false; recordEdit(selected);
      }
    }
    if (act === 'hide' && selected) {
      if (isVisibilityLocked(selected)) {
        selected.visible = true;
        panel.querySelector('#ed-sel').textContent = '这是试炼必需结构，不能隐藏或删除';
      } else {
        pushUndo(selected); selected.visible = false; recordEdit(selected);
      }
    }
    if (act === 'showall') {
      const hiddenEdits = edits.filter(ed => ed.hidden && !ed.removed);
      for (const ed of hiddenEdits) {
        const obj = resolveEditObject(ed);
        if (!obj || obj.userData.__editorProtectedHidden ||
          obj.userData.__editorTransient || obj.userData.__editorObsoleteDecoration) continue;
        if (!obj.visible) {
          pushUndo(obj);
          obj.visible = true;
          recordEdit(obj);
        }
      }
    }
    if (act === 'restorehidden') restoreOriginalHidden();
    if (act === 'cleanobsolete') deleteObsoleteDecorations();
    if (act === 'undo') undo();
    if (act === 'addmodel') addSelectedModel();
    if (act === 'resetlight') resetSelectedLight();
    if (act === 'bake') bakeHiddenObjects();
    if (act === 'export') {
      const io = panel.querySelector('#ed-io');
      io.select(); document.execCommand && document.execCommand('copy');
    }
    if (act === 'clear') {
      edits = []; additions = []; undoStack = [];
      lightEdits = {};
      localStorage.removeItem(STORE_KEY);
      localStorage.removeItem(ADDED_KEY);
      localStorage.removeItem(LIGHT_KEY);
      location.reload();
    }
    if (act === 'child') selectChildOf(selected);
    if (act === 'parent') selectParentOf(selected);
    refreshPanel();
    if (boxHelper && selected) boxHelper.update();
  });

  // ---------- 开关 ----------
  function setActive(on) {
    active = on;
    window.__EDIT_MODE = on;
    panel.style.display = on ? 'block' : 'none';
    toggleBtn.style.display = on ? 'none' : 'block';
    if (on) {
      document.exitPointerLock && document.exitPointerLock();
    } else {
      select(null);
      gizmo.visible = false;
    }
  }
  toggleBtn.addEventListener('click', () => setActive(true));

  // ---------- 选择 ----------
  // 超大背景（天空穹顶等）跳过，否则一点屏幕只能选中它们
  function isBackdrop(obj) {
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const s = Math.max(size.x, size.y, size.z);
    return s > 160 || /sky|dome|bg|fog/i.test(obj.name || '');
  }
  // 精确拾取：选中的就是被点到的那根 mesh（组里的小零件也能直接点中），
  // 只有整个视线全被背景挡住时才退回背景。
  function pickRoot(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(scene.children, true);
    let fallback = null;
    for (const h of hits) {
      if (h.object.userData.__editorHelper || !h.object.visible) continue;
      let cursor = h.object;
      let editorGroup = null;
      let sceneRoot = null;
      while (cursor && cursor !== scene) {
        if (cursor.userData && cursor.userData.__editorGroup) editorGroup = cursor;
        sceneRoot = cursor;
        cursor = cursor.parent;
      }
      if (!sceneRoot || sceneRoot === scene) continue;
      if (isBackdrop(sceneRoot)) { if (!fallback) fallback = h.object; continue; }
      return editorGroup || h.object;
    }
    return fallback;
  }

  // ---------- 选中变色 ----------
  // 给选中物体整体加一层自发光（emissive），取消选中时还原。
  // 材质可能是多个 mesh 共享的，所以先 clone 再改，避免把整组都染上颜色。
  let highlightList = [];   // {mesh, origMat}
  const HIGHLIGHT_COLOR = 0x3d6bff;   // 暖橙夜色下的高亮蓝
  function applyHighlight(obj) {
    removeHighlight();
    obj.traverse(o => {
      if (!o.isMesh || !o.material || !o.material.emissive) return;
      if (o.material.userData && o.material.userData.__orig) return;  // 已是高亮材质
      const orig = o.material;
      const m = orig.clone();
      m.userData.__orig = true;
      m.emissive = new THREE.Color(HIGHLIGHT_COLOR);
      m.emissiveIntensity = Math.max(0.55, orig.emissiveIntensity || 0);
      o.material = m;
      highlightList.push({ mesh: o, origMat: orig });
    });
  }
  function removeHighlight() {
    for (const h of highlightList) {
      if (h.mesh.material && h.mesh.material.dispose) h.mesh.material.dispose();
      h.mesh.material = h.origMat;
    }
    highlightList = [];
  }

  function select(obj) {
    if (selected === obj && obj) return;   // 重复点击同一物体不闪
    removeHighlight();
    selected = obj;
    selBase = null;
    lastUndoObj.o = null;
    if (boxHelper) { scene.remove(boxHelper); boxHelper.dispose && boxHelper.dispose(); boxHelper = null; }
    if (obj) {
      obj.updateWorldMatrix(true, true);
      boxHelper = new THREE.BoxHelper(obj, 0xffcc44);
      scene.add(boxHelper);
      applyHighlight(obj);
    }
    showSelInfo(obj);
    syncGizmo();
    updateSliders();
    // 测试钩子（自动化验证用）
    window.__ED_SELECTED = obj;
    window.__ED_GIZMO = gizmo;
    window.__ED_SELECT = select;
  }
  // 面板信息独立刷新（拖动结束时也调用，不重建高亮）
  function showSelInfo(obj) {
    const el = panel.querySelector('#ed-sel');
    if (!obj) {
      el.textContent = '未选中（点击场景中的模型）';
      el.style.whiteSpace = 'normal';
      return;
    }
    obj.updateWorldMatrix(true, true);
    const p = obj.getWorldPosition(new THREE.Vector3());
    // 是否属于更上层的组（方便提示可以按 P 回去）
    const inGroup = obj.parent && obj.parent !== scene;
    el.textContent =
      '已选中：' + (obj.name || obj.type || 'Object') +
      ' · pos=(' + p.x.toFixed(1) + ', ' + p.y.toFixed(1) + ', ' + p.z.toFixed(1) + ')' +
      ' · 子物体 ' + obj.children.length + ' 个' +
      (obj.children.length ? '\n（有子物体，按 O 钻进去选一个零件 / 按 P 回到上级）' : '') +
      (inGroup ? '\n（属于一个组，按 P 回到上级）' : '');
    el.style.whiteSpace = 'pre-line';
  }
  // 钻进当前选中组，选中它的第一个可见零件（再按 O 会继续往更深层钻）
  function selectChildOf(obj) {
    if (!obj || !obj.children.length) return;
    let found = null;
    obj.traverse(o => { if (!found && o !== obj && o.geometry && o.visible) found = o; });
    if (found) select(found);
    else panel.querySelector('#ed-sel').textContent = '这个组里没有可见的几何体零件';
  }
  // 回到上级（若上级就是 scene 则不动）
  function selectParentOf(obj) {
    if (!obj || !obj.parent || obj.parent === scene) return;
    select(obj.parent);
  }

  // ---------- 坐标轴手柄（Blender 风格：拖红/绿/蓝箭头沿轴移动物体） ----------
  const AXIS_DIRS = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
  const AXIS_COLORS = [0xff5555, 0x66ff66, 0x6699ff];   // X红 Y绿 Z蓝
  const gizmoPlane = new THREE.Plane();
  const gizmoStartPt = new THREE.Vector3();
  const gizmoWorldStart = new THREE.Vector3();
  const gizmoCur = new THREE.Vector3();
  const gizmoTmp = new THREE.Vector3();
  let gizmo = null, gizmoAxis = -1, gizmoDragging = false;

  function buildGizmo() {
    gizmo = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const arm = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: AXIS_COLORS[i] });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 8), mat);
      shaft.position.y = 0.5;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.26, 10), mat);
      tip.position.y = 1.13;
      // 加粗的隐形命中柱，小箭头也容易抓到
      const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.5, 6),
        new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.y = 0.75;
      arm.add(shaft); arm.add(tip); arm.add(hit);
      if (i === 0) arm.rotation.z = -Math.PI / 2;        // X 轴：Y 圆柱转向 +X
      else if (i === 2) arm.rotation.x = Math.PI / 2;    // Z 轴：转向 +Z
      arm.traverse(o => { o.userData.__axis = i; o.userData.__editorHelper = true; });
      gizmo.add(arm);
    }
    gizmo.visible = false;
    scene.add(gizmo);
  }
  buildGizmo();

  // 每帧对齐：贴住选中物体，大小随距离缩放（近大远小，永远好用）
  function syncGizmo() {
    if (!selected || !active) { gizmo.visible = false; return; }
    gizmo.visible = true;
    selected.getWorldPosition(gizmo.position);
    const d = camera.position.distanceTo(gizmo.position);
    gizmo.scale.setScalar(Math.max(0.5, Math.min(3.5, d * 0.14)));
  }
  function gizmoPick(e) {
    if (!selected || !gizmo.visible) return -1;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(gizmo.children, true);
    return hits.length ? hits[0].object.userData.__axis : -1;
  }
  function startGizmoDrag(e, axis) {
    gizmoAxis = axis;
    gizmoDragging = true;
    selected.getWorldPosition(gizmoWorldStart);
    camera.getWorldDirection(tmpV);
    gizmoPlane.setFromNormalAndCoplanarPoint(tmpV, gizmoWorldStart);
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    if (!raycaster.ray.intersectPlane(gizmoPlane, gizmoStartPt)) { gizmoDragging = false; return; }
    pushUndo(selected);
  }
  function moveGizmoDrag(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    if (!raycaster.ray.intersectPlane(gizmoPlane, gizmoCur)) return;
    // 只取鼠标位移在拖拽轴方向上的分量，其他轴不受影响
    const amount = gizmoTmp.copy(gizmoCur).sub(gizmoStartPt).dot(AXIS_DIRS[gizmoAxis]);
    const target = gizmoTmp.copy(gizmoWorldStart).addScaledVector(AXIS_DIRS[gizmoAxis], amount);
    setWorldPosition(selected, target);
    selected.updateMatrixWorld(true);
    if (boxHelper) boxHelper.update();
    updateSliders();
  }

  // ---------- 位置 / 尺寸拖拉条 ----------
  const S = id => panel.querySelector('#' + id);
  let selBase = null;   // scale=1 时的基准尺寸（宽/高/深），选中时算一次
  function computeBase(obj) {
    obj.updateWorldMatrix(true, true);
    const size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
    return {
      x: Math.max(0.01, size.x / obj.scale.x),
      y: Math.max(0.01, size.y / obj.scale.y),
      z: Math.max(0.01, size.z / obj.scale.z)
    };
  }
  function updateSliders() {
    const box = S('ed-ctrl');
    if (!selected) { box.style.display = 'none'; return; }
    box.style.display = 'block';
    if (!selBase) selBase = computeBase(selected);
    const p = selected.getWorldPosition(new THREE.Vector3());
    const px = S('ed-px'), py = S('ed-py'), pz = S('ed-pz');
    px.min = -45; px.max = 45; px.value = p.x;
    py.min = 0; py.max = 25; py.value = p.y;
    pz.min = -45; pz.max = 45; pz.value = p.z;
    S('ed-pvx').value = p.x.toFixed(1);
    S('ed-pvy').value = p.y.toFixed(1);
    S('ed-pvz').value = p.z.toFixed(1);
    // 尺寸 = 基准 × 缩放；滑条范围 0.05 ~ 基准×5
    const dims = [['x', 'ed-sx', 'ed-svx'], ['y', 'ed-sy', 'ed-svy'], ['z', 'ed-sz', 'ed-svz']];
    for (const [a, sid, vid] of dims) {
      const el = S(sid);
      const max = Math.max(3, selBase[a] * 5);
      el.min = 0.05; el.max = max; el.step = Math.max(0.01, max / 400);
      const cur = selBase[a] * selected.scale[a];
      el.value = cur;
      S(vid).value = cur.toFixed(2);
    }
  }
  // 应用位置数值（滑条与输入框共用）
  function applyPos(axis, v) {
    if (!selected) return;
    pushUndoOnce(selected);
    const wp = selected.getWorldPosition(new THREE.Vector3());
    wp[axis] = v;
    setWorldPosition(selected, wp);
    selected.updateMatrixWorld(true);
    if (boxHelper) boxHelper.update();
    syncGizmo();
    S('ed-pv' + axis).value = v.toFixed(1);
    recordEdit(selected);
  }
  // 应用尺寸数值（米 → 缩放系数；滑条与输入框共用）
  function applySize(axis, v) {
    if (!selected || !selBase) return;
    pushUndoOnce(selected);
    const s = Math.max(0.02, v / selBase[axis]);
    selected.scale[axis] = s;
    selected.updateMatrixWorld(true);
    if (boxHelper) boxHelper.update();
    syncGizmo();
    S('ed-sv' + axis).value = (selBase[axis] * s).toFixed(2);
    recordEdit(selected);
  }
  function bindPosSlider(id, axis) {
    S(id).addEventListener('input', () => {
      if (!selected) return;
      const v = parseFloat(S(id).value);
      applyPos(axis, v);
      S('ed-pv' + axis).value = v.toFixed(1);   // 拖动时实时回显
    });
    // 移除 applyPos 里的 recordEdit 重复触发：input 阶段已记录，change 无需再记
  }
  function bindSizeSlider(id, axis) {
    S(id).addEventListener('input', () => {
      if (!selected) return;
      const v = parseFloat(S(id).value);
      applySize(axis, v);
    });
  }
  // 数值输入框：回车或失焦时生效，同时同步滑条位置
  function bindNumInput(numId, sliderId, apply) {
    const num = S(numId);
    num.addEventListener('change', () => {
      if (!selected) return;
      const v = parseFloat(num.value);
      if (isNaN(v)) return;
      const sl = S(sliderId);
      sl.value = Math.max(parseFloat(sl.min) || v, Math.min(parseFloat(sl.max) || v, v));
      apply(v);
      refreshPanel();
    });
  }
  bindPosSlider('ed-px', 'x');
  bindPosSlider('ed-py', 'y');
  bindPosSlider('ed-pz', 'z');
  bindSizeSlider('ed-sx', 'x');
  bindSizeSlider('ed-sy', 'y');
  bindSizeSlider('ed-sz', 'z');
  bindNumInput('ed-pvx', 'ed-px', v => applyPos('x', v));
  bindNumInput('ed-pvy', 'ed-py', v => applyPos('y', v));
  bindNumInput('ed-pvz', 'ed-pz', v => applyPos('z', v));
  bindNumInput('ed-svx', 'ed-sx', v => applySize('x', v));
  bindNumInput('ed-svy', 'ed-sy', v => applySize('y', v));
  bindNumInput('ed-svz', 'ed-sz', v => applySize('z', v));

  // 编辑器自循环：手柄每帧贴住物体（物体被动画驱动时也跟得上）
  let lastT = performance.now();
  function editorLoop() {
    requestAnimationFrame(editorLoop);
    if (!active) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    syncGizmo();
  }
  requestAnimationFrame(editorLoop);

  // ---------- 鼠标交互 ----------
  // 模块级测试钩子（自动化验证用，select 内部的赋值会在首次选中后覆盖）
  window.__ED_SELECT = select;
  window.__ED_PICK = pickRoot;
  window.__ED_ACTIVE = () => active;
  // 拖动 = 「屏幕像素位移 -> 世界位移」按距离换算，与相机视线方向合成。
  // 不用射线投平面：相机接近水平、物体贴地时平面交点会发散（拖 60px 飞出十几米）。
  // 得到世界目标点后再经 parent.worldToLocal 反算回局部 position，
  // 子物体（父级带旋转/缩放）也能正确跟手。
  const dragPrev = new THREE.Vector2();
  const camRight = new THREE.Vector3();
  const camFwd = new THREE.Vector3();
  const tmpV = new THREE.Vector3();
  const tmpV2 = new THREE.Vector3();
  const dragWorldStart = new THREE.Vector3();
  let dragHeight = 0;
  function setWorldPosition(obj, world) {
    if (obj.parent) obj.position.copy(obj.parent.worldToLocal(tmpV.copy(world)));
    else obj.position.copy(world);
  }
  function worldPerPixel() {
    selected.getWorldPosition(tmpV2);
    const dist = Math.max(0.4, camera.position.distanceTo(tmpV2));
    const h = canvas.clientHeight || window.innerHeight;
    return (2 * dist * Math.tan((camera.fov * Math.PI / 180) / 2)) / h;
  }
  canvas.addEventListener('mousedown', e => {
    if (!active) return;
    e.preventDefault(); e.stopPropagation();
    if (e.button !== 0) return;
    // 优先：点到坐标轴手柄 → 沿轴拖动（__ED_DEBUG 供自动化测试观测）
    const ax = gizmoPick(e);
    window.__ED_DEBUG = window.__ED_DEBUG || {};
    window.__ED_DEBUG.downAx = ax;
    if (ax >= 0) { startGizmoDrag(e, ax); window.__ED_DEBUG.dragStarted = true; return; }
    const hit = pickRoot(e);
    if (hit !== selected) { select(hit); return; }
    if (!selected) return;
    // 按在已选中的物体上 → 开始拖动
    dragPrev.set(e.clientX, e.clientY);
    selected.getWorldPosition(dragWorldStart);
    dragHeight = dragWorldStart.y;
    dragMode = e.shiftKey ? 'lift' : 'move';
    window.__ED_DEBUG.dragMode = dragMode;
    pushUndo(selected);
  }, true);
  window.addEventListener('mousemove', e => {
    if (!active) return;
    // 正在拖轴 → 只沿该轴移动
    if (gizmoDragging && selected) {
      moveGizmoDrag(e);
      window.__ED_DEBUG.gizmoMoves = (window.__ED_DEBUG.gizmoMoves || 0) + 1;
      return;
    }
    if (!dragMode || !selected) return;
    const dx = e.clientX - dragPrev.x, dy = e.clientY - dragPrev.y;
    dragPrev.set(e.clientX, e.clientY);
    if (dx === 0 && dy === 0) return;

    const wpp = worldPerPixel();
    camera.matrixWorld.extractBasis(camRight, tmpV, tmpV2);
    camRight.y = 0;
    if (camRight.lengthSq() < 1e-6) camRight.set(1, 0, 0);
    camRight.normalize();

    const target = tmpV2.copy(dragWorldStart);
    if (dragMode === 'move') {
      camera.getWorldDirection(camFwd);
      camFwd.y = 0;
      if (camFwd.lengthSq() < 1e-6) camFwd.set(0, 0, -1);
      camFwd.normalize();
      target.addScaledVector(camRight, dx * wpp);
      target.addScaledVector(camFwd, -dy * wpp);
      target.y = dragHeight;
    } else {
      target.y = Math.max(0.02, dragWorldStart.y - dy * wpp);
    }
    setWorldPosition(selected, target);
    selected.updateMatrixWorld(true);
    if (boxHelper) boxHelper.update();
    updateSliders();
  });
  window.addEventListener('mouseup', e => {
    if (!active) return;
    e.stopPropagation();
    if (gizmoDragging && selected) { gizmoDragging = false; recordEdit(selected); showSelInfo(selected); updateSliders(); return; }
    if (dragMode && selected) { recordEdit(selected); dragMode = null; showSelInfo(selected); updateSliders(); }
  }, true);
  // 阻止浏览器右键菜单（编辑模式下全局生效，避免弹出菜单打断操作）
  const killCtx = e => { if (active) { e.preventDefault(); e.stopPropagation(); } };
  canvas.addEventListener('contextmenu', killCtx, true);
  window.addEventListener('contextmenu', killCtx, true);

  // ---------- 快捷键 ----------
  window.addEventListener('keydown', e => {
    if (!active) {
      if (e.code === 'KeyB') setActive(true);
      return;
    }
    if (e.ctrlKey && e.code === 'KeyZ') { e.preventDefault(); undo(); return; }
    if (e.code === 'KeyB' || e.code === 'Escape') { setActive(false); return; }
    if (!selected) return;
    if (e.code === 'Delete') {
      if (!isVisibilityLocked(selected)) {
        pushUndo(selected); selected.visible = false; recordEdit(selected);
      } else {
        selected.visible = true;
        panel.querySelector('#ed-sel').textContent = '这是试炼必需结构，不能隐藏或删除';
      }
      return;
    }
    if (e.code === 'KeyQ') { pushUndoOnce(selected); selected.rotation.y += Math.PI / 24; recordEdit(selected); }
    if (e.code === 'KeyE') { pushUndoOnce(selected); selected.rotation.y -= Math.PI / 24; recordEdit(selected); }
    if (e.code === 'BracketLeft') { pushUndoOnce(selected); const s = Math.max(0.1, selected.scale.x * 0.92); selected.scale.setScalar(s); recordEdit(selected); }
    if (e.code === 'BracketRight') { pushUndoOnce(selected); const s = Math.min(8, selected.scale.x * 1.08); selected.scale.setScalar(s); recordEdit(selected); }
    if (e.code === 'KeyO') { selectChildOf(selected); return; }
    if (e.code === 'KeyP') { selectParentOf(selected); return; }
    if (boxHelper) boxHelper.update();
  });
  const lastUndoObj = { o: null };
  function pushUndoOnce(obj) {
    if (lastUndoObj.o !== obj) { pushUndo(obj); lastUndoObj.o = obj; }
  }

  console.log('[editor] 场景编辑器（第一版）已加载：按 B 进入编辑模式');
})();
