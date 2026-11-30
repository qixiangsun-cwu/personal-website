/* =====================================================================
   Dream Room · 抽屉开合（Drawer）
   ---------------------------------------------------------------------
   床头柜的抽屉面在 GLB 里是一个独立节点（Nightstand_02_Door），
   这里把它沿"朝向房间的方向"滑出 0.26m，并补一个浅托盘 + 发光的许愿石，
   让"拉开抽屉发现彩蛋"这件事真的能看见。

   交互：
     · 点抽屉面板 → 拉开 / 推回
     · 拉开后点许愿石 → 许个愿（光晕脉冲 + 提示）
   ===================================================================== */
import * as THREE from 'three';

const OPEN_T = 0.26;        // 抽出距离
const EASE = 9;             // 平滑系数

export function setupDrawers(ctx) {
  const { room, interact, scene, toast } = ctx;

  const drawers = [];
  const stones = [];

  /** 找一个家具外壳里的"门/抽屉面"节点 */
  function findPanel(holder, re = /Door|Drawer/i) {
    let found = null;
    holder.traverse((o) => {
      if (found) return;
      if (o.name && re.test(o.name) && o !== holder) found = o;
    });
    return found;
  }

  /** 给抽屉补一个浅托盘（没有托盘的抽屉，东西会像浮在空中） */
  function addTray(panel, w, h, d, color) {
    const mat = new THREE.MeshLambertMaterial({ color });
    const box = (bw, bh, bd, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
      m.position.set(x, y, z);
      m.raycast = () => {};
      panel.add(m);
      return m;
    };
    const back = -d / 2;                    // 托盘向柜内延伸的方向
    box(w, 0.012, d, 0, -h / 2, back);      // 底
    box(w, h, 0.012, 0, 0, back - d / 2);   // 后
    box(0.012, h, d, -w / 2, 0, back);      // 左
    box(0.012, h, d, w / 2, 0, back);       // 右
  }

  /** 许愿石：低面数宝石 + 光晕 + 点光 */
  function buildWishStone(panel, localPos) {
    const g = new THREE.Group();
    g.name = '__wishStone';
    g.position.copy(localPos);
    panel.add(g);

    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.042, 0),
      new THREE.MeshBasicMaterial({ color: 0xffe9a8 })
    );
    core.raycast = () => {};
    g.add(core);
    g.userData.core = core;

    // 光晕（径向渐变贴图由外面传进来，没有就退化成一个半透明球）
    const haloMap = ctx.makeRadialTex
      ? ctx.makeRadialTex('rgba(255,236,170,0.85)', 'rgba(255,214,120,0)', 128)
      : null;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: haloMap, color: 0xffffff, transparent: true, opacity: 0.9,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    halo.scale.setScalar(0.30);
    g.add(halo);
    g.userData.halo = halo;

    const light = new THREE.PointLight(0xffd98a, 1.1, 1.1, 2);
    g.add(light);
    g.userData.light = light;

    g.visible = false;
    return g;
  }

  /* ---------------- 注册一个抽屉 ---------------- */
  function addDrawer({ holderName, axis = 'z', dir = 1, travel = OPEN_T, trayColor = 0xecc39b, withStone = false }) {
    const holder = room.getObjectByName(holderName);
    if (!holder) { console.warn('[drawer] 找不到家具', holderName); return null; }
    const panel = findPanel(holder);
    if (!panel) { console.warn('[drawer] 家具里没有抽屉面', holderName); return null; }

    holder.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(panel);
    const size = bb.getSize(new THREE.Vector3());
    const centerWorld = bb.getCenter(new THREE.Vector3());
    const centerLocal = panel.worldToLocal(centerWorld.clone());

    const d = {
      holder, panel,
      base: panel.position.clone(),
      axis, dir, travel,
      t: 0, target: 0,
      open: false,
      stone: null,
      label: holderName,
    };

    if (withStone) {
      addTray(panel, size.x * 0.86, 0.075, 0.2, trayColor);
      const pos = centerLocal.clone().add(new THREE.Vector3(0, 0.012, -0.085));
      d.stone = buildWishStone(panel, pos);
      stones.push(d);
    }

    // 抽屉面板嵌在柜体内部，射线打不到 → 不做"点面板"，改为挂到 F 键上
    if (ctx.grab) {
      ctx.grab.addUse(holderName, {
        label: () => (d.open ? '推回抽屉' : '拉开抽屉'),
        run: () => toggle(),
      });
    }

    function toggle() {
      d.open = !d.open;
      d.target = d.open ? 1 : 0;
      if (d.stone) d.stone.visible = d.open;
      if (d.open && d.stone) toast('抽屉里有一颗会发光的许愿石');
      else toast(d.open ? '抽屉拉开了' : '抽屉推回去了');
    }

    // 点许愿石 → 许愿
    if (d.stone) {
      const stone = d.stone;
      interact.register({
        name: 'wish:' + holderName,
        objects: [stone],
        label: () => '许个愿',
        activate: () => {
          stone.userData.pulse = 1;
          toast('愿望会在梦里成真 ✨');
        },
        maxDist: 4.0,
        farHint: '走近一点',
        priority: 40,
        enabled: () => d.open && (!ctx.canInteract || ctx.canInteract()),
      });
    }

    drawers.push(d);
    return d;
  }

  /* ---------------- 每帧 ---------------- */
  let clock = 0;
  function update(dt) {
    clock += dt;
    for (const d of drawers) {
      const goal = d.target;
      d.t += (goal - d.t) * Math.min(1, dt * EASE);
      if (Math.abs(goal - d.t) < 0.002) d.t = goal;
      d.panel.position.copy(d.base);
      d.panel.position[d.axis] += d.travel * d.dir * d.t;

      if (d.stone && d.stone.visible) {
        const s = d.stone;
        s.userData.core.rotation.y += dt * 0.9;
        s.userData.core.rotation.x += dt * 0.35;
        const bob = Math.sin(clock * 1.6) * 0.012;
        s.position.y = s.userData.baseY !== undefined
          ? s.userData.baseY + bob
          : (s.userData.baseY = s.position.y) + bob;
        if (s.userData.pulse > 0) {
          s.userData.pulse = Math.max(0, s.userData.pulse - dt * 1.6);
          const k = s.userData.pulse;
          s.userData.halo.scale.setScalar(0.30 + k * 0.45);
          s.userData.light.intensity = 1.1 + k * 2.2;
        }
      }
    }
  }

  return {
    addDrawer,
    update,
    drawers,
    /** 自动化测试用 */
    open: (i = 0) => { const d = drawers[i]; if (!d) return false; d.open = true; d.target = 1; if (d.stone) d.stone.visible = true; return true; },
    close: (i = 0) => { const d = drawers[i]; if (!d) return false; d.open = false; d.target = 0; return true; },
    state: () => drawers.map((d) => ({ label: d.label, open: d.open, t: +d.t.toFixed(3) })),
  };
}
