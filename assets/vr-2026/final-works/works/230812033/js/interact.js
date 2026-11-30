/* =====================================================================
   Dream Room · 统一交互层（Interact）
   ---------------------------------------------------------------------
   解决的问题
     「点门开门」和「点地传送」都监听同一次 pointerup，会互相抢：
     门开了，同一次点击又落到门后的地面 → 同时传送。
     这里用一个统一的射线仲裁层把优先级定死：

       可交互物品（门、以后的灯 / 窗帘 / 唱片机…）
              ↑ 命中优先
       地面（传送落点，由 comfort 模块兜底）

     点击命中物品 → 只执行该物品的动作，地面完全不知道这次点击；
     点击没命中物品 → 物品层不消费，交给地面传送。

   悬停反馈
     物体自身柔和提亮（材质 clone 后加 emissive）+ 手型光标 + 跟随鼠标的文字。
     不加任何线框/几何体，保持沉浸感。
     以后如果某些物体需要更醒目的提示，可以在 register() 的 label 上做文章，
     而不是往场景里塞浮夸的 HUD。

   用法（注册即生效，不需要改本文件）：
     interact.register({
       objects: [door.hinge, ...jambs],
       label: () => (door.state.open ? '关门' : '开门'),
       activate: () => door.toggle(),
       maxDist: 4.2,
       farHint: '走近一点再开门',
       enabled: () => fp.state.mode === 'fp' || fp.state.mode === 'vr',
     });
   ===================================================================== */
import * as THREE from 'three';

const GLOW_COLOR = 0xffdcc2;     // 暖白（比纯白柔和，贴合治愈系灯光）
const GLOW_STRENGTH = 0.26;

export function createInteraction(ctx) {
  const { camera, renderer, scene, toast } = ctx;
  const canvas = renderer.domElement;
  const BASE_CURSOR = ctx.baseCursor || 'grab';

  const items = [];
  const roots = [];               // 所有注册的可拾取根节点（一次射线全覆盖）
  const rootMap = new Map();      // root -> item
  const rc = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const _camPos = new THREE.Vector3();

  let hoverItem = null;
  let suspended = false;          // 抓取进行中时整体挂起（避免把手里物件又拾取一遍）
  let suspendAllow = null;        // 挂起期间仍放行的 item 名前缀（如 'catalog'：持物时也能点目录）

  /* ===============================================================
     悬停提亮
     做法：给每个 mesh 换一个 clone 出来的材质（加 emissive），离开时换回。
     必须 clone —— 门框材质常与其它木作共享，直接改会连带提亮整间屋子。
     =============================================================== */
  const glowMap = new Map();      // mesh -> { orig, temp }

  function setGlow(mesh, on) {
    if (!on) {
      const e = glowMap.get(mesh);
      if (e) { mesh.material = e.orig; glowMap.delete(mesh); }
      return;
    }
    if (glowMap.has(mesh)) return;
    const orig = mesh.material;
    if (!orig || Array.isArray(orig) || !('emissive' in orig)) return;
    const temp = orig.clone();
    temp.emissive = new THREE.Color(GLOW_COLOR);
    temp.emissiveIntensity = GLOW_STRENGTH;
    glowMap.set(mesh, { orig, temp });
    mesh.material = temp;
  }

  function eachMesh(item, fn) {
    for (const root of item.objects) {
      if (!root.visible) continue;
      if (root.isMesh) fn(root);
      root.traverse((o) => { if (o.isMesh) fn(o); });
    }
  }

  function clearGlow() {
    for (const [mesh] of glowMap) setGlow(mesh, false);
  }

  /* ---------- 跟随鼠标的文字提示 ---------- */
  const tip = document.createElement('div');
  tip.id = 'ihint';
  tip.style.cssText = [
    'position:fixed', 'left:0', 'top:0', 'pointer-events:none', 'z-index:45',
    'transform:translate(-50%,-165%)', 'padding:5px 13px', 'border-radius:999px',
    'background:rgba(255,251,253,.94)', 'border:1px solid #ffd3e0', 'color:#a8517c',
    'font-family:"Microsoft YaHei",sans-serif', 'font-size:11.5px', 'line-height:1.5',
    'white-space:nowrap', 'box-shadow:0 6px 18px rgba(190,120,150,.18)',
    'opacity:0', 'transition:opacity .12s',
  ].join(';');
  document.body.appendChild(tip);

  /* ---------------------------------------------------------------
     注册 / 状态查询
     --------------------------------------------------------------- */
  function register(item) {
    const it = {
      objects: item.objects.filter(Boolean),
      label: item.label || (() => '点击'),
      activate: item.activate || (() => {}),
      maxDist: item.maxDist ?? 4.2,
      farHint: item.farHint || '走近一点再互动',
      enabled: item.enabled || (() => true),
      name: item.name || 'item',
      priority: item.priority ?? 0,     // 同距离时数值大的优先（"部件"压过"整体"）
      allowInvisible: !!item.allowInvisible,  // 隐形网格也可被射线命中（扫雷屏幕热区）
    };
    items.push(it);
    for (const root of it.objects) {
      roots.push(root);
      rootMap.set(root, it);
    }
    return it;
  }

  /** 注销一个已注册条目（目录选购删除家具时用）：
      从 items / roots / rootMap 全部摘除，悬停命中它就先清掉 */
  function unregister(item) {
    const i = items.indexOf(item);
    if (i < 0) return false;
    items.splice(i, 1);
    for (const root of item.objects) {
      const ri = roots.indexOf(root);
      if (ri >= 0) roots.splice(ri, 1);
      rootMap.delete(root);
    }
    if (hoverItem === item) setHover(null);
    return true;
  }

  function isEnabled(item) {
    try { return item.enabled(); } catch (e) { return true; }
  }

  /* ---------------------------------------------------------------
     射线：一次遍历所有注册根节点，按距离排序后取最靠前的一个
       · 同一件物体的"部件"（抽屉面板）与"整体"（柜体）会同时命中，
         部件在几何上更靠前；万一距离几乎相同，靠 priority 决出胜负
       · 被 disable 的物体（比如正被抓在手上）跳过，继续看后面的命中
     --------------------------------------------------------------- */
  function itemOfObject(obj) {
    let o = obj;
    while (o) {
      const it = rootMap.get(o);
      if (it) return it;
      o = o.parent;
    }
    return null;
  }

  function pick(clientX, clientY) {
    if (suspended && !suspendAllow) return null;   // 白名单模式下仍放行（持物点目录）
    const r = canvas.getBoundingClientRect();
    ndc.x = ((clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -((clientY - r.top) / r.height) * 2 + 1;
    rc.setFromCamera(ndc, camera);
    return pickFromRay(rc);
  }

  /** 手柄射线用：直接给一条 Raycaster（VR 左右手） */
  function pickFromRay(raycaster) {
    if (suspended && !suspendAllow) return null;

    const hits = raycaster.intersectObjects(roots, true);
    if (!hits.length) return null;

    /* 挂起白名单模式（持物点目录）：忽略"手里的物件挡在镜头前"的距离窗口，
       只看白名单前缀的命中——手里的家具距相机很近，面板远得多，
       走普通 12cm 薄片窗口会永远轮不到面板。 */
    if (suspended && suspendAllow) {
      let best = null;
      for (const h of hits) {
        if (!h.object.visible) continue;
        const it = itemOfObject(h.object);
        if (!it || !isEnabled(it)) continue;
        if (!it.name.startsWith(suspendAllow)) continue;
        if (!best || it.priority > best.item.priority) best = { item: it, hit: h };
      }
      return best;
    }

    const near = hits[0].distance;
    let best = null;
    /* 12cm 的"薄片"：抽屉面板常常嵌在柜体里，比柜体表面深几厘米，
       窗口太窄会永远只命中柜体（然后变成"拿起柜子"）。 */
    for (const h of hits) {
      if (h.distance > near + 0.12) break;
      const it = itemOfObject(h.object);
      if (!it || !isEnabled(it)) continue;
      /* 隐形网格默认跳过；登记 allowInvisible 的（如扫雷屏幕热区）例外 */
      if (!h.object.visible && !it.allowInvisible) continue;
      if (!best || it.priority > best.item.priority) best = { item: it, hit: h };
    }
    return best;
  }

  /** 手柄射线：命中就直接触发（VR 左手扳机） */
  function triggerRay(raycaster, origin) {
    const best = pickFromRay(raycaster);
    if (!best) return null;
    const from = origin || raycaster.ray.origin;
    const dist = from.distanceTo(best.hit.point);
    if (dist > best.item.maxDist) { toast && toast(best.item.farHint); return null; }
    best.item.activate(best.hit);
    return best.item;
  }

  /* ---------------------------------------------------------------
     悬停表现
     --------------------------------------------------------------- */
  function setHover(item) {
    if (hoverItem === item) {
      if (item) tip.textContent = item.label();
      return;
    }
    hoverItem = item;
    if (!item) {
      clearGlow();
      tip.style.opacity = '0';
      canvas.style.cursor = BASE_CURSOR;
      return;
    }
    tip.textContent = item.label();
    tip.style.opacity = '1';
    canvas.style.cursor = 'pointer';
    eachMesh(item, (m) => setGlow(m, true));
  }

  function hoverAt(clientX, clientY) {
    tip.style.left = clientX + 'px';
    tip.style.top = clientY + 'px';
    const best = pick(clientX, clientY);
    setHover(best ? best.item : null);
  }

  /* ---------------------------------------------------------------
     事件
     --------------------------------------------------------------- */
  let downX = 0, downY = 0, downAt = 0, downOk = false;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) { downOk = false; return; }
    downX = e.clientX; downY = e.clientY; downAt = performance.now(); downOk = true;
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons !== 0) {          // 拖拽看视角时不参与悬停
      setHover(null);
      return;
    }
    hoverAt(e.clientX, e.clientY);
  });

  canvas.addEventListener('pointerleave', () => setHover(null));

  canvas.addEventListener('pointerup', (e) => {
    if (e.button !== 0 || !downOk) { downOk = false; return; }
    downOk = false;
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (moved > 6 || performance.now() - downAt > 650) return;   // 拖拽视角，不算点击

    const best = pick(e.clientX, e.clientY);
    if (!best) return;              // 没点到物品 → 这次点击留给地面（传送）

    const item = best.item;
    camera.getWorldPosition(_camPos);
    const dist = _camPos.distanceTo(best.hit.point);
    if (dist > item.maxDist) {
      toast && toast(item.farHint + '（距离 ' + dist.toFixed(1) + ' m）');
      return;
    }
    item.activate(best.hit);
    // 动作执行后状态可能变了（开门→关门），提示文字立刻跟上
    if (hoverItem === item) tip.textContent = item.label();
  });

  return {
    register,
    unregister,
    pickRay: pickFromRay,
    triggerRay,
    isHovering: () => !!hoverItem,
    hovered: () => (hoverItem ? hoverItem.name : null),
    /** 当前悬停条目的第一个根节点（家具就是 holder，供"按 F 使用"用） */
    hoveredRoot: () => (hoverItem && hoverItem.objects[0]) || null,
    /** 只用射线探测命中的 item（不激活、不弹距离提示），给 VR 使用键用 */
    itemFromRay: (raycaster) => pickFromRay(raycaster),
    label: () => (hoverItem ? hoverItem.label() : ''),
    /** 这次点击会不会被物品层消费（comfort 用它决定要不要传送）。
        可选 prefix：只认名字前缀匹配的条目（grab 放行目录点击用）；
        可选 maxDist：命中点比这个距离远就不算（不能拦住"穿过面板点地板"的放下）。 */
    wouldConsume: (e, prefix, maxDist) => {
      const b = pick(e.clientX, e.clientY);
      if (!b) return false;
      if (prefix && !b.item.name.startsWith(prefix)) return false;
      if (maxDist != null && camera.position.distanceTo(b.hit.point) > maxDist) return false;
      return true;
    },
    /** 挂起 / 恢复（抓取进行中挂起，避免射线再命中别的东西） */
    suspend: (v, allowPrefix) => {
      suspended = !!v;
      suspendAllow = suspended ? (allowPrefix || null) : null;
      if (suspended && !suspendAllow) setHover(null);
    },
    isSuspended: () => suspended,
    _suspendState: () => ({ suspended, allow: suspendAllow }),
    items,
  };
}
