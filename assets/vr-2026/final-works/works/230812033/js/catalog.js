/* =====================================================================
   Dream Room · 家具目录选购 2.0（Catalog）
   ---------------------------------------------------------------------
   交互设计（用户指定）：
     · 门墙旁悬浮「家具目录」屏幕：8 个分类按钮（3×3）+ 删除按钮
     · 点分类 → 手里获得该分类的第一件家具；再点同一分类 →
       手里的目录家具切换成该分类的下一件（循环轮换）
     · 手里是场景原装家具时点目录 → 拒绝（提示先放下），绝不吞原装
     · 删除按钮：删掉手里的目录家具（仅限目录选购的复制品；
       原装家具用 Esc 放回原位，防误删布置）
   商品来源（覆盖全屋家具）：
     · clone：场景里已有的程序化家具（鞋柜/玄关边柜/床尾凳/衣帽架）
       → 深克隆，零加载，立即到手
     · glb：assets/models 里的模型（未摆进房间的款式也能买）
       → 首次点击本地加载 GLB 并缓存模板，之后克隆秒出
     · 灯具 / 电视类带灯光、屏幕特效逻辑，克隆会丢引用 → 按用户要求不进目录
   持有语义：
     · 目录家具标记 userData.__fromCatalog，切换/删除只认这个标记
     · 切换 = 旧目录家具直接"回炉消失"（grab.discardHeld）+ 新件到手
     · VR：左手扳机点屏幕、物件沿左手射线举着；桌面：左键点选、视线左前
   ===================================================================== */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/* ================================================================
   目录：8 大类。source: { clone: 'furn_名' } 或 { glb: '模型名' }
   顺序即点击轮换顺序。
   ================================================================ */
const CATEGORIES = [
  { key: 'sofa',   label: '沙发', glyph: 'sofa', items: [
    { label: '蓝沙发',     clone: 'furn_Couch_08' },
    { label: '灰沙发',     glb: 'Couch_11' },
    { label: '红单人沙发', clone: 'furn_Armchair_02' },
    { label: '单人沙发B',  clone: 'furn_Armchair_18' },
  ]},
  { key: 'bed',    label: '床', glyph: 'bed', items: [
    { label: '绿床',  clone: 'furn_Bed_02' },
    { label: '床B',   glb: 'Bed_07' },
  ]},
  { key: 'table',  label: '桌几', glyph: 'table', items: [
    { label: '圆茶几', clone: 'furn_Coffee_Table_03' },
    { label: '书桌',   clone: 'furn_Work_Table_06' },
    { label: '餐桌',   glb: 'Kitchen_Table_09' },
    { label: '床头柜', clone: 'furn_Nightstand_02' },
  ]},
  { key: 'chair',  label: '椅子', glyph: 'chair', items: [
    { label: '电脑椅', clone: 'furn_Chair_PC_04' },
    { label: '木椅',   glb: 'Chair_17' },
  ]},
  { key: 'cabinet', label: '柜子', glyph: 'cabinet', items: [
    { label: '衣柜',     clone: 'furn_Closet_02' },
    { label: '立柜',     glb: 'Closet_01' },
    { label: '冰箱',     glb: 'Fridge_01' },
    { label: '鞋柜',     clone: 'furn_鞋柜' },
    { label: '玄关边柜', clone: 'furn_玄关边柜' },
    { label: '床尾凳',   clone: 'furn_床尾凳' },
    { label: '衣帽架',   clone: 'furn_衣帽架' },
  ]},
  { key: 'plant',  label: '绿植', glyph: 'plant', items: [
    { label: '小盆栽', clone: 'furn_Plants_05' },
    { label: '绿植',   clone: 'furn_Plants_15' },
    { label: '大绿植', clone: 'furn_Plants_19' },
  ]},
  { key: 'small',  label: '小件', glyph: 'toy', items: [
    { label: '玩具',   clone: 'furn_Toy_03' },
    { label: '玩具B',  glb: 'Toy_02' },
    { label: '一本书', clone: 'furn_Book_08' },
    { label: '书堆',   clone: 'furn_Book_03' },
    { label: '显示器', clone: 'furn_Computer_01' },
    { label: '微波炉', glb: 'Microwave_01' },
  ]},
  { key: 'fun',    label: '娱乐', glyph: 'guitar', items: [
    { label: '吉他',   clone: 'furn_Guitar_01' },
    { label: '游戏机', glb: 'GameConsole_01' },
    { label: '健身车', clone: 'furn_ExerciseBike_01' },
  ]},
];

/* 场景中同时存在的目录家具上限（只约束"新摆出来的件数"，手里切换不受限）。
   ?spawnmax=2 之类可临时调小，方便回归测试边界。 */
const SPAWN_MAX = (() => {
  const v = parseInt(new URLSearchParams(location.search).get('spawnmax'), 10);
  return Number.isFinite(v) && v > 0 ? v : 20;
})();

/* 屏幕尺寸：宽 1.9m；Canvas 512×400 逐像素对应（PX = 米/像素） */
const PANEL_W = 1.9;
const PX = PANEL_W / 512;
const PANEL_H = 400 * PX;    // ≈1.484m

export function createCatalog(ctx) {
  const { room, camera, renderer, interact, grab, collision, S, ROOM, toast, makeShadow } = ctx;
  const HD = (ROOM ? ROOM.d : 7.8) / 2;
  const gltfLoader = new GLTFLoader();
  const ANISO = renderer.capabilities.getMaxAnisotropy();

  /* ---------------- 屏幕本体 ---------------- */
  const panel = new THREE.Group();
  /* 门墙右侧、门洞旁边：x=2.35（门占 x∈[-0.85,0.85]），离墙 0.5m 悬浮 */
  panel.position.set(2.35, 1.62, HD - 0.5);
  panel.rotation.y = Math.PI;          // 平面默认朝 +Z，转半圈朝屋内（-Z）
  room.add(panel);

  function makeBackingTexture() {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 400;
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
    g.fillStyle = 'rgba(255,250,243,.97)';
    rr(2, 2, 508, 396, 26); g.fill();
    g.lineWidth = 6; g.strokeStyle = '#9fd4c4';
    rr(7, 7, 498, 386, 23); g.stroke();
    g.fillStyle = '#4f9e8a';
    g.font = 'bold 40px "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.fillText('家 具 目 录', 256, 44);
    g.fillStyle = '#a8b8ae';
    g.font = '22px "Microsoft YaHei", sans-serif';
    g.fillText('点分类取家具 · 再点同分类换一件', 256, 78);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const backing = new THREE.Mesh(
    new THREE.PlaneGeometry(PANEL_W, PANEL_H),
    new THREE.MeshBasicMaterial({ map: makeBackingTexture(), transparent: true, side: THREE.DoubleSide })
  );
  backing.name = 'catalogBacking';
  panel.add(backing);

  /* ---------------- 按钮：3 列 × 3 行（8 分类 + 删除）---------------- */
  const COL_CX = [106, 256, 406];      // 列中心（像素）
  const ROW_CY = [142, 242, 342];      // 行中心（像素）
  const BW = 150, BH = 84;             // 按钮尺寸（像素）

  function drawGlyph(g, key, cx, cy) {
    g.save();
    g.translate(cx, cy);
    switch (key) {
      case 'sofa':                     // 靠背 + 座 + 两扶手
        g.fillStyle = '#f08fa8';
        g.fillRect(-20, -16, 40, 14);
        g.fillRect(-20, -2, 40, 16);
        g.fillStyle = '#f7b7c8';
        g.fillRect(-26, -8, 8, 22);
        g.fillRect(18, -8, 8, 22);
        break;
      case 'bed':                      // 床头 + 床身 + 枕头
        g.fillStyle = '#5aa374';
        g.fillRect(-26, -14, 52, 22);
        g.fillStyle = '#8fd4a8';
        g.fillRect(-26, -6, 52, 16);
        g.fillStyle = '#fffaf3';
        g.fillRect(-22, -12, 12, 6);
        break;
      case 'table':                    // 桌面 + 四腿
        g.fillStyle = '#d9a06a';
        g.fillRect(-24, -12, 48, 8);
        g.fillRect(-20, -4, 6, 18);
        g.fillRect(14, -4, 6, 18);
        break;
      case 'chair':                    // 椅背 + 座面 + 腿
        g.fillStyle = '#74a5e6';
        g.fillRect(-4, -24, 8, 26);
        g.fillRect(-14, 0, 28, 9);
        g.fillRect(-14, 9, 5, 14);
        g.fillRect(9, 9, 5, 14);
        break;
      case 'cabinet':                  // 柜体 + 双门
        g.fillStyle = '#ecc39b';
        g.fillRect(-20, -20, 40, 36);
        g.fillStyle = '#fcecd8';
        g.fillRect(-16, -16, 14, 28);
        g.fillRect(2, -16, 14, 28);
        g.fillStyle = '#ffc857';
        g.fillRect(-5, -4, 3, 3);
        g.fillRect(3, -4, 3, 3);
        break;
      case 'plant':                    // 花盆 + 三片叶
        g.fillStyle = '#e0a06a';
        g.beginPath(); g.moveTo(-13, 4); g.lineTo(13, 4); g.lineTo(9, 22); g.lineTo(-9, 22); g.closePath(); g.fill();
        g.fillStyle = '#6fbe6a';
        for (const [dx, dy, r] of [[-8, -6, 9], [8, -6, 9], [0, -16, 10]]) {
          g.beginPath(); g.arc(dx, dy, r, 0, Math.PI * 2); g.fill();
        }
        break;
      case 'toy':                      // 小熊头
        g.fillStyle = '#c9a06a';
        for (const dx of [-12, 12]) { g.beginPath(); g.arc(dx, -13, 6.5, 0, Math.PI * 2); g.fill(); }
        g.beginPath(); g.arc(0, 0, 16, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#8a6a48';
        g.beginPath(); g.arc(-6, -3, 2.8, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(6, -3, 2.8, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(0, 6, 4, 0, Math.PI * 2); g.fill();
        break;
      case 'guitar':                   // 8 字琴身 + 琴颈
        g.strokeStyle = '#bb8153'; g.lineWidth = 5;
        g.beginPath(); g.moveTo(5, -20); g.lineTo(5, -2); g.stroke();
        g.fillStyle = '#e8a55c';
        g.beginPath(); g.arc(2, 0, 8, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(2, 11, 11, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#8a6a48';
        g.beginPath(); g.arc(2, 11, 3.2, 0, Math.PI * 2); g.fill();
        break;
      case 'trash':                    // 垃圾桶
        g.fillStyle = '#e0708a';
        g.fillRect(-11, -10, 22, 26);
        g.fillRect(-14, -14, 28, 5);
        g.fillRect(-5, -18, 10, 4);
        g.fillStyle = '#fffaf3';
        g.fillRect(-6, -5, 3, 15);
        g.fillRect(3, -5, 3, 15);
        break;
    }
    g.restore();
  }

  function makeButtonTexture(cat) {
    const isDel = cat.key === 'delete';
    const cv = document.createElement('canvas');
    cv.width = 300; cv.height = 168;      // 2× 超采样，缩小后更清晰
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
    g.fillStyle = isDel ? '#fff1f2' : '#fffdf8';
    rr(4, 4, 292, 160, 20); g.fill();
    g.lineWidth = 5;
    g.strokeStyle = isDel ? '#e0708a' : '#bfd8ce';
    rr(7, 7, 286, 154, 17); g.stroke();
    drawGlyph(g, cat.glyph, 150, 58);
    g.fillStyle = isDel ? '#c2506a' : '#5a6a62';
    g.font = 'bold 38px "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.fillText(isDel ? '删 除' : cat.label, 150, 138);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* ---------------- 选购 ---------------- */
  let spawnSeq = 0;                    // 自增序号（唯一命名）
  let spawnCount = 0;                  // 场景中现存目录家具数
  for (const cat of CATEGORIES) cat.cursor = 0;
  const glbCache = new Map();          // 模型名 -> 模板 Group

  function heldIsCatalog() {
    const h = grab && grab.heldHolder ? grab.heldHolder() : null;
    return h && h.userData && h.userData.__fromCatalog;
  }

  /** GLB 模板：加载 + 材质修正 + 居中贴地（与 index.html placeFurniture 同款处理） */
  async function glbTemplate(name) {
    if (glbCache.has(name)) return glbCache.get(name);
    const gltf = await gltfLoader.loadAsync(`assets/models/${name}.glb`);
    const obj = gltf.scene;
    obj.traverse((c) => {
      if (!c.isMesh) return;
      c.castShadow = false; c.receiveShadow = false;
      const mats = Array.isArray(c.material) ? c.material : [c.material];
      for (const m of mats) {
        if (!m) continue;
        if (m.map) { m.map.colorSpace = THREE.SRGBColorSpace; m.map.anisotropy = ANISO; }
        m.metalness = 0; m.roughness = 1; m.side = THREE.FrontSide; m.needsUpdate = true;
      }
    });
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    obj.position.x -= center.x;
    obj.position.z -= center.z;
    obj.position.y -= box.min.y;
    const holder = new THREE.Group();
    holder.add(obj);
    holder.userData.__tplSize = { w: size.x, d: size.z };
    glbCache.set(name, holder);
    return holder;
  }

  /** 取一件商品：clone 来源秒出；glb 来源首次本地加载后缓存 */
  async function obtain(item, label) {
    if (item.clone) {
      const src = room.getObjectByName(item.clone);
      if (!src || !src.visible) return null;
      const c = src.clone(true);
      c.userData = { __leLabel: label };
      return c;
    }
    const tpl = await glbTemplate(item.glb);
    if (!tpl) return null;
    const c = tpl.clone(true);
    c.userData = { __leLabel: label };
    c.userData.__tplSize = tpl.userData.__tplSize;
    return c;
  }

  /** 点分类：切换/新取 → 手里拿到该分类的下一件 */
  async function pick(catIdx) {
    if (!grab) return;
    if (grab.isBusy() && !grab.heldHolder()) return;    // 落下动画中，忽略
    const cat = CATEGORIES[catIdx];
    if (grab.heldHolder() && !heldIsCatalog()) {
      toast && toast('手里是原装家具 · 先放下（左键/扳机）再选购');
      return;
    }
    /* 手里已有目录家具 = 切换：旧件回炉、新件到手，场景里总数不变，
       所以永远不受上限限制（上限只约束"新摆出来的件数"）。 */
    const swapping = !!grab.heldHolder();
    if (!swapping && spawnCount >= SPAWN_MAX) {
      toast && toast(`目录家具已摆出 ${SPAWN_MAX} 件 · 先用「删除」清几件（手里的切换不受影响）`);
      return;
    }

    const item = cat.items[cat.cursor % cat.items.length];
    const label = item.label;
    let holder = null;
    try {
      holder = await obtain(item, label);
    } catch (e) {
      console.warn('[目录] 商品加载失败', label, e);
    }
    if (!holder) { toast && toast(`「${label}」暂时缺货 · 手里这件先留着`); return; }
    cat.cursor++;                                       // 成功才推进轮换指针

    holder.name = `furn_目录${label}${++spawnSeq}`;
    holder.userData.__fromCatalog = true;
    /* 取货点：目录屏幕正前方的地面，Esc 取消时会回到这里 */
    holder.position.set(2.35, 0, HD - 1.25);
    holder.rotation.y = Math.PI;
    room.add(holder);
    if (holder.userData.__tplSize && makeShadow) {
      makeShadow(holder, holder.userData.__tplSize.w, holder.userData.__tplSize.d, 0.9);
    }
    grab.registerHolder(holder);

    // 切换：新件备好后再回炉旧件（缺货时不丢手里的），总数净零
    if (swapping && grab.heldHolder()) {
      grab.discardHeld();
      spawnCount = Math.max(0, spawnCount - 1);
    }

    if (collision) collision.refresh();
    spawnCount++;
    if (S) S.catalog = { count: spawnCount };

    const ok = grab.grabByName(holder.name);            // 立即送到手上
    toast && toast(ok
      ? `「${label}」已到手 · 再点同分类换一件 · 点地放下`
      : `「${label}」在取货点，走近拿起来吧`);
  }

  /** 删除按钮：删掉手里的目录家具；空手 / 原装家具都明确提示 */
  function deleteHeld() {
    if (!grab) return;
    if (!grab.heldHolder()) { toast && toast('手里没有家具 · 先在目录里取一件'); return; }
    if (!heldIsCatalog()) {
      toast && toast('原装家具不能删除 · 按 Esc 放回原位');
      return;
    }
    if (grab.discardHeld()) {
      spawnCount = Math.max(0, spawnCount - 1);
      if (S) S.catalog = { count: spawnCount };
    }
  }

  /* ---------------- 注册交互 ---------------- */
  function init() {
    /* 底板吃掉点击，防止点到按钮间隙误触发别的交互 */
    interact.register({
      name: 'catalogBacking',
      objects: [backing],
      label: () => '家具目录 · 挑一件吧',
      activate: () => {},
      maxDist: 5.0,
      priority: 5,
    });

    /* 8 个分类按钮（第 9 格留给删除） */
    CATEGORIES.forEach((cat, i) => {
      const col = i % 3, row = Math.floor(i / 3);
      const btn = new THREE.Mesh(
        new THREE.PlaneGeometry(BW * PX, BH * PX),
        new THREE.MeshBasicMaterial({ map: makeButtonTexture(cat), transparent: true })
      );
      btn.name = 'catalogBtn_' + cat.key;
      btn.position.set((COL_CX[col] - 256) * PX, (200 - ROW_CY[row]) * PX, 0.006);
      panel.add(btn);

      interact.register({
        name: 'catalogCat' + i,
        objects: [btn],
        label: () => {
          const next = cat.items[cat.cursor % cat.items.length];
          const total = cat.items.length;
          return `取「${next.label}」（${cat.label} ${total} 件可轮换）`;
        },
        activate: () => pick(i),
        maxDist: 5.0,
        farHint: '走近目录再选购',
        priority: 6,
      });
    });

    /* 删除按钮：第 3 行第 3 格 */
    const delBtn = new THREE.Mesh(
      new THREE.PlaneGeometry(BW * PX, BH * PX),
      new THREE.MeshBasicMaterial({
        map: makeButtonTexture({ key: 'delete', label: '删除', glyph: 'trash' }),
        transparent: true,
      })
    );
    delBtn.name = 'catalogBtn_delete';
    delBtn.position.set((COL_CX[2] - 256) * PX, (200 - ROW_CY[2]) * PX, 0.006);
    panel.add(delBtn);
    interact.register({
      name: 'catalogDelete',
      objects: [delBtn],
      label: () => '删除手里的目录家具',
      activate: () => deleteHeld(),
      maxDist: 5.0,
      farHint: '走近目录再操作',
      priority: 6,
    });

    console.log('[目录] 分类注册完成：',
      CATEGORIES.map((c) => `${c.label}×${c.items.length}`).join(' '), '+ 删除');
  }

  /* ---------------- 每帧：轻微悬浮 ---------------- */
  const _baseY = panel.position.y;
  let t = 0;
  function update(dt) {
    t += dt;
    panel.position.y = _baseY + Math.sin(t * 1.3) * 0.022;
    void camera;
  }

  return {
    init, update,
    get spawnCount() { return spawnCount; },
    get glbCacheSize() { return glbCache.size; },
  };
}
