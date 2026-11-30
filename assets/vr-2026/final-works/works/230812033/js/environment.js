/* =====================================================================
   Dream Room · 环境模块（基础 VR 场景用）
   · buildSky        —— 天空材质球（房间外 / 门外 / 窗外都能看到）
   · buildCeiling    —— 封顶（天花板 + 收边线 + 一圈小筒灯）
   · buildCeilingLamp—— 屋顶主灯（吸顶灯，真正发光）
   · makeLampGlow    —— 让"既有模型灯"发光（灯光 + 自发光灯罩 + 光晕）
   · buildWindowView —— 窗外景深（远景山丘/树，让窗不是一块假贴图）
   ===================================================================== */
import * as THREE from 'three';

/* ---------------------------------------------------------------
   工具：Canvas 径向渐变贴图（光晕 / 云 / 雾都用它）
   --------------------------------------------------------------- */
export function makeRadialTex(inner, outer, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  rg.addColorStop(0, inner);
  rg.addColorStop(0.55, inner.replace(/[\d.]+\)$/, '0.35)'));
  rg.addColorStop(1, outer);
  g.fillStyle = rg;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* =====================================================================
   1. 天空材质球
   ---------------------------------------------------------------------
   球体内表面（BackSide），三段竖向渐变 + 几朵卡通云 + 一个太阳光晕。
   半径 90，远大于房间（9.6×7.8）与阳台，所以从窗外、门缝都能看到天。
   ===================================================================== */
export function buildSky(scene, ROOM) {
  const uniforms = {
    topColor: { value: new THREE.Color(0x8ec5f0) },   // 天顶蓝
    midColor: { value: new THREE.Color(0xcfe7fb) },   // 中段浅蓝
    botColor: { value: new THREE.Color(0xffe9d6) },   // 地平线暖白
    offset: { value: 12.0 },
    exponent: { value: 0.75 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor, midColor, botColor;
      uniform float offset, exponent;
      varying vec3 vWorld;
      void main() {
        float h = normalize(vWorld + vec3(0.0, offset, 0.0)).y;   // -1..1
        float t = clamp(h, 0.0, 1.0);
        vec3 col = mix(midColor, topColor, pow(t, exponent));
        // 地平线以下过渡到暖色（阳台往下看也不会是纯蓝）
        float below = clamp(-h * 3.2, 0.0, 1.0);
        col = mix(col, botColor, below);
        // 靠近地平线的一圈柔光
        float haze = smoothstep(0.22, 0.0, abs(h));
        col = mix(col, vec3(1.0, 0.97, 0.92), haze * 0.45);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 40, 28), mat);
  sky.name = 'skyDome';
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  /* ---- 云团：低多边形椭球拼成的卡通云，分布在天空球内壁 ---- */
  const cloudMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.92, fog: false, depthWrite: false,
  });
  const cloudMatSoft = new THREE.MeshBasicMaterial({
    color: 0xfdfbff, transparent: true, opacity: 0.75, fog: false, depthWrite: false,
  });
  const clouds = new THREE.Group();
  clouds.name = 'skyClouds';
  scene.add(clouds);

  const rnd = mulberry32(20261114);
  for (let i = 0; i < 26; i++) {
    const az = (i / 26) * Math.PI * 2 + rnd() * 0.5;
    const el = 0.06 + rnd() * 0.75;               // 仰角
    const R = 62 + rnd() * 18;
    const cy = Math.sin(el) * R;
    const cr = Math.cos(el) * R;
    const cx = Math.cos(az) * cr;
    const cz = Math.sin(az) * cr;

    const puff = new THREE.Group();
    puff.position.set(cx, cy, cz);
    puff.lookAt(0, cy * 0.6, 0);
    const s = 1.6 + rnd() * 2.4;
    for (let p = 0; p < 4; p++) {
      const r = s * (0.55 + rnd() * 0.5);
      const b = new THREE.Mesh(
        new THREE.SphereGeometry(r, 8, 6),
        p % 2 ? cloudMat : cloudMatSoft
      );
      b.position.set((p - 1.5) * s * 0.75, rnd() * s * 0.28, (rnd() - 0.5) * s * 0.5);
      b.scale.set(1.25, 0.62, 0.85);
      puff.add(b);
    }
    clouds.add(puff);
  }

  /* ---- 太阳：一个亮盘 + 两层光晕 Sprite ---- */
  const sunDir = new THREE.Vector3(-0.62, 0.52, 0.48).normalize();
  const sunPos = sunDir.clone().multiplyScalar(78);
  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(5.2, 24),
    new THREE.MeshBasicMaterial({ color: 0xfff8dc, fog: false, depthWrite: false })
  );
  sun.position.copy(sunPos);
  sun.lookAt(0, 0, 0);
  sun.name = 'sunDisc';
  scene.add(sun);

  const halo1 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeRadialTex('rgba(255,244,205,0.85)', 'rgba(255,236,180,0)', 256),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  halo1.position.copy(sunPos);
  halo1.scale.setScalar(34);
  scene.add(halo1);

  const halo2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeRadialTex('rgba(255,255,240,0.95)', 'rgba(255,250,220,0)', 256),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  halo2.position.copy(sunPos);
  halo2.scale.setScalar(14);
  scene.add(halo2);

  /* ---- 室外"户外地面"：一圈浅绿草地，避免房间下面悬空发黑 ---- */
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(88, 48),
    new THREE.MeshBasicMaterial({ color: 0xbfe3c0, fog: false })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.62;
  ground.name = 'outdoorGround';
  scene.add(ground);

  /* ---- 远处山丘剪影（低多边形，矮矮一排）---- */
  const hillMat = new THREE.MeshBasicMaterial({ color: 0xa9d9b4, fog: false });
  const hillMat2 = new THREE.MeshBasicMaterial({ color: 0x8fc9a6, fog: false });
  const hills = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.2;
    const d = 46 + (i % 3) * 7;
    const h = 6 + ((i * 7) % 5) * 2.2;
    const hill = new THREE.Mesh(new THREE.ConeGeometry(h * 1.9, h, 6), i % 2 ? hillMat : hillMat2);
    hill.position.set(Math.cos(a) * d, -0.62 + h / 2 - 1.2, Math.sin(a) * d);
    hill.rotation.y = a;
    scene.add(hill);
    hills.push(hill);
  }

  /* halos / hills 交给昼夜模块调节明暗，这里不额外加逻辑 */
  return { sky, clouds, sun, halos: [halo1, halo2], ground, hills, uniforms };
}

/* 固定种子的伪随机，保证每次刷新云的位置一致（便于截图比对） */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* =====================================================================
   2. 封顶 —— 天花板
   ---------------------------------------------------------------------
   顶板朝下（rotation.x = +π/2，法线 -y），奶白色；四边收边线条；
   y = ROOM.h - 0.02 与顶角线衔接，不留缝。
   ===================================================================== */
export function buildCeiling(room, ROOM) {
  const g = new THREE.Group();
  g.name = 'ceilingGroup';
  room.add(g);

  const { w, d, h } = ROOM;

  const baseMat = new THREE.MeshLambertMaterial({ color: 0xfdf6f0 });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, d), baseMat);
  panel.rotation.x = Math.PI / 2;          // 法线朝下（房间内侧）
  panel.position.y = h - 0.004;
  panel.name = 'ceilingPanel';
  g.add(panel);

  // 细格纹（弱对比，避免大面积纯色显得像"糊住了"）
  const lineMat = new THREE.MeshLambertMaterial({ color: 0xf2e8e2 });
  for (let i = 1; i < 4; i++) {
    const lz = -d / 2 + (d / 4) * i;
    const s = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.1, 0.016), lineMat);
    s.rotation.x = Math.PI / 2;
    s.position.set(0, h - 0.006, lz);
    g.add(s);
  }
  for (let i = 1; i < 5; i++) {
    const lx = -w / 2 + (w / 5) * i;
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.016, d - 0.1), lineMat);
    s.rotation.x = Math.PI / 2;
    s.position.set(lx, h - 0.006, 0);
    g.add(s);
  }

  // 四边收边线（立体的一点厚度，和顶角线咬合）
  const edgeMat = new THREE.MeshLambertMaterial({ color: 0xfffaf6 });
  const mkEdge = (bw, bd, x, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.06, bd), edgeMat);
    m.position.set(x, h - 0.03, z);
    g.add(m);
  };
  mkEdge(w, 0.09, 0, -d / 2 + 0.045);
  mkEdge(w, 0.09, 0, d / 2 - 0.045);
  mkEdge(0.09, d, -w / 2 + 0.045, 0);
  mkEdge(0.09, d, w / 2 - 0.045, 0);

  // 一圈小筒灯（只做视觉点缀，不额外加光源，控制性能）
  const canMat  = new THREE.MeshLambertMaterial({ color: 0xf6e7dd });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff3d8 });
  const canPts = [
    [-w / 2 + 1.1, -d / 2 + 1.1], [w / 2 - 1.1, -d / 2 + 1.1],
    [-w / 2 + 1.1,  d / 2 - 1.1], [w / 2 - 1.1,  d / 2 - 1.1],
  ];
  for (const [cx, cz] of canPts) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.035, 16, 1, true), canMat);
    ring.position.set(cx, h - 0.035, cz);
    g.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.075, 16), bulbMat);
    disc.rotation.x = Math.PI / 2;
    disc.position.set(cx, h - 0.052, cz);
    g.add(disc);
  }
  g.userData.canBulbMat = bulbMat;      // 4 个小筒灯的发光材质（昼夜/关灯时一起压暗）

  return g;
}

/* =====================================================================
   3. 屋顶主灯（吸顶灯）
   ---------------------------------------------------------------------
   极简：一块薄底座 + 一个半球灯罩（开口朝下）+ 罩内光源。
   不放任何花瓣 / 铆钉 / 小圆点装饰。
   ===================================================================== */
export function buildCeilingLamp(room, ROOM, opt = {}) {
  const { x = 0, z = 0.2, intensity = 17, distance = 13, color = 0xfff3dd } = opt;
  const g = new THREE.Group();
  g.name = 'ceilingLamp';
  g.position.set(x, ROOM.h, z);
  room.add(g);

  /* 半球灯罩参数：R=半径；罩顶贴着天花板 */
  const R = 0.52;

  // 吸顶底盘（很薄的一片，被灯罩盖住，只留一点边）
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(R * 1.06, R * 1.06, 0.04, 32),
    new THREE.MeshLambertMaterial({ color: 0xfff6ec })
  );
  base.position.y = -0.02;
  g.add(base);

  // 半球灯罩：上半球切掉，留一个朝下的半球（phiStart/phiLength 控制）
  const shadeMat = new THREE.MeshLambertMaterial({
    color: 0xfffaf0,
    emissive: new THREE.Color(0xffe8b8),
    emissiveIntensity: 0.85,
    side: THREE.DoubleSide,     // 双面，从下往上看内壁也亮
  });
  const shade = new THREE.Mesh(
    new THREE.SphereGeometry(R, 40, 24, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    shadeMat
  );
  shade.position.y = -0.03;
  shade.name = 'ceilingLampShade';
  g.add(shade);

  // 罩口收边（一条细线，工艺感，不是装饰点）
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(R * 0.998, 0.014, 8, 48),
    new THREE.MeshLambertMaterial({ color: 0xfff0dc })
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.03;
  g.add(rim);

  // 罩内灯泡（一个温暖的亮点，位置在半球中心略下）
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.10, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xfffdf2 })
  );
  bulb.position.y = -0.10;
  bulb.raycast = () => {};
  g.add(bulb);

  // 点光源
  const light = new THREE.PointLight(color, intensity, distance, 1.7);
  light.position.y = -0.12;
  light.name = 'ceilingLampLight';
  g.add(light);

  // 罩口的一层柔光（单片，尺寸 = 罩口，不向外扩成一团雾）
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeRadialTex('rgba(255,244,215,0.55)', 'rgba(255,240,205,0)', 256),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  halo.position.y = -0.16;
  halo.scale.setScalar(R * 2.5);
  halo.raycast = () => {};
  g.add(halo);

  g.userData.light = light;
  g.userData.shade = shade;
  g.userData.shadeMat = shadeMat;
  /* 灯泡和光晕交给 lamp.js 的开关逻辑（关灯时灯泡不能还亮着一颗白点） */
  g.userData.bulb = bulb;
  g.userData.halo = halo;
  return g;
}

/* =====================================================================
   4. 让"既有模型里的灯"真正发光
   ---------------------------------------------------------------------
   适用：Light_05（床头落地灯，橙色圆筒网格灯罩 + 木腿）、书桌台灯。
   做法：找模型里最大的一块"灯罩"网格 → 设 emissive 暖黄；
        在灯罩中心放 PointLight；再加一片光晕 Sprite。
   注意：不改模型几何、不改层级，只是让既有材质自发光 + 加光。
   ===================================================================== */
export function makeLampGlow(holder, opt = {}) {
  const {
    intensity = 7,
    distance = 5.0,
    color = 0xffcf8a,
    shadeColor = 0xffdfae,
    glowScale = 1.0,
    // 灯罩定位：shadeTopRatio = 灯罩顶在模型总高上的比例
    //            shadeHeightRatio = 灯罩自身高度占比
    // 这两种方式都失败时，回退到 "最高层 18%" 的经验值。
    shadePick = 'height',      // 'height' | 'largest' | 'name'
    shadeName = '',
  } = opt;

  holder.updateMatrixWorld(true);

  /* ============================================================
     关键：这套 GLB 的灯是【单个合并网格】，灯罩和灯杆焊在一体，
     用"体积最大的网格"永远选中整只灯 → 光会落在灯杆中段（错误）。
     所以改为：按世界 Y 高度对顶点分桶，找出"顶部收紧、半径较大"的
     那一小段 = 灯罩，取其包围盒中心作为发光点。
     ============================================================ */
  const origin = new THREE.Vector3();
  holder.getWorldPosition(origin);

  /* ---- 1. 收集顶点，按 1cm 高度分桶，统计每桶最大水平半径 ---- */
  const buckets = new Map();      // key = 厘米整数
  const vTmp = new THREE.Vector3();
  let yMin = Infinity, yMax = -Infinity;
  const meshList = [];

  holder.traverse((o) => {
    if (!o.isMesh || o.userData.__isShadow) return;
    if (o.userData.__lampShade) return;
    meshList.push(o);
    const geo = o.geometry;
    if (!geo || !geo.attributes || !geo.attributes.position) return;
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      vTmp.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      const y = vTmp.y;
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
      const key = Math.round(y * 100);
      const r = Math.hypot(vTmp.x - origin.x, vTmp.z - origin.z);
      const b = buckets.get(key);
      if (!b) buckets.set(key, { y, cnt: 1, rmax: r });
      else { b.cnt++; if (r > b.rmax) b.rmax = r; }
    }
  });
  if (!meshList.length) return null;

  const totalH = Math.max(yMax - yMin, 0.001);

  /* ---- 2. 从顶往下找灯罩：半径 > 总宽 25% 且持续的一段 ---- */
  const rows = [...buckets.values()].sort((a, b) => b.y - a.y);   // 从高到低
  const maxR = rows.reduce((m, b) => Math.max(m, b.rmax), 0.001);
  const rGate = maxR * 0.55;

  let shadeTop = null, shadeBot = null;
  if (shadePick === 'height') {
    /* 低模顶点很稀疏（整只灯只有 242 个点），中间可能完全没有顶点，
       所以不能要求"连续"——改成：在顶部窗口内，找出所有"宽度达到阈值"
       的桶，取最高与最低分别作为灯罩顶/底。 */
    const topWindow = totalH * 0.25;                 // 只看顶部 25%
    const wide = rows.filter((b) =>
      (yMax - b.y) <= topWindow && b.rmax >= rGate
    );
    if (wide.length) {
      shadeTop = wide[0].y;                          // rows 已从高到低排序
      shadeBot = wide[wide.length - 1].y;
    }
  }
  if (shadeTop === null) {
    // 兜底：顶部 18% 当作灯罩
    shadeTop = yMax;
    shadeBot = yMax - totalH * 0.18;
  }
  if (shadeBot === null || shadeTop - shadeBot < totalH * 0.02) {
    shadeBot = shadeTop - totalH * 0.18;
  }

  const shadeH = Math.max(shadeTop - shadeBot, 0.04);
  // 发光点：灯罩内部偏下（灯泡在罩内靠下的位置，光从罩口出来）
  const glowY = shadeBot + shadeH * 0.38;

  /* ---- 3. 灯罩自发光：把那一段高度的顶点所在的网格整体设 emissive ---- */
  // 由于是合并网格，只能整只模型统一处理；这里用"灯罩色"轻微提亮，
  // 真正的发光靠 PointLight + 光晕 + 灯泡球来表现。
  const shadeMatsApplied = [];
  for (const o of meshList) {
    const isArr = Array.isArray(o.material);
    const src = isArr ? o.material : [o.material];
    const out = src.map((m) => {
      if (!m) return m;
      const c = m.clone();
      if (c.emissive) {
        c.emissive = new THREE.Color(shadeColor);
        c.emissiveIntensity = 0.22;     // 整体微亮，避免整只灯变白
      }
      c.needsUpdate = true;
      return c;
    });
    o.material = isArr ? out : out[0];
    shadeMatsApplied.push(o);
  }

  /* ---- 4. 局部坐标：把世界点转到 holder 局部 ---- */
  const worldGlow = new THREE.Vector3(origin.x, glowY, origin.z);
  const glowLocal = worldGlow.clone();
  holder.worldToLocal(glowLocal);

  const s0 = holder.scale.x || 1;
  const shadeR = Math.max(maxR * 0.9, 0.06);
  const shadeRadLocal = shadeR / s0;

  /* ---- 5. 灯罩内壁：一个贴着模型顶部的柔光椭球（填满发光感） ---- */
  const glowShell = new THREE.Mesh(
    new THREE.SphereGeometry(shadeRadLocal, 20, 14),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffe9c0),
      transparent: true, opacity: 0.30, depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  glowShell.scale.set(1, (shadeH / s0) / (2 * shadeRadLocal) * 1.05, 1);
  glowShell.position.copy(glowLocal);
  glowShell.raycast = () => {};
  glowShell.renderOrder = 3;
  holder.add(glowShell);

  /* ---- 6. 点光源：位置 = 灯罩中心（不是灯杆中段） ---- */
  const light = new THREE.PointLight(color, intensity, distance, 1.8);
  light.position.copy(glowLocal);
  light.name = holder.name + '_light';
  holder.add(light);

  /* ---- 7. 光晕：贴在灯罩上，不往下飘 ---- */
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeRadialTex('rgba(255,226,180,0.5)', 'rgba(255,214,150,0)', 256),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  halo.position.copy(glowLocal);
  halo.scale.setScalar(Math.max(shadeRadLocal * 3.4, 0.55) * glowScale);
  halo.raycast = () => {};
  holder.add(halo);

  /* ---- 8. 地面暖光斑（落在灯正下方，不影响"光从灯罩出来"的观感） ---- */
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(Math.max(shadeRadLocal * 4.0, 0.5), 32),
    new THREE.MeshBasicMaterial({
      map: makeRadialTex('rgba(255,214,150,0.30)', 'rgba(255,200,130,0)', 256),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(glowLocal.x, 0.02 / s0, glowLocal.z);
  pool.scale.setScalar(1 / s0);
  pool.renderOrder = 2;
  pool.raycast = () => {};
  holder.add(pool);

  holder.userData.lamp = {
    light, halo, glowShell, pool, on: true,
    debug: { yMin: +yMin.toFixed(3), yMax: +yMax.toFixed(3), shadeTop: +shadeTop.toFixed(3), shadeBot: +shadeBot.toFixed(3), glowY: +glowY.toFixed(3) },
  };
  holder.userData.lightOn = true;
  return holder.userData.lamp;
}

/* =====================================================================
   5. 窗外景深 —— 窗外不再是"一块蓝贴图"
   ---------------------------------------------------------------------
   在窗外放几层很淡的东西（树丛 + 远处屋脊 + 雾片），
   主要靠真实天空球透出来，这几层只是增加"有纵深"的感觉。
   ===================================================================== */
export function buildOutdoorScenery(scene, ROOM, opt = {}) {
  const { side = -1, winZ = 0.95 } = opt;   // side=-1 表示左墙
  const g = new THREE.Group();
  g.name = 'outdoorScenery';
  scene.add(g);

  const baseX = side * (ROOM.w / 2 + 4.2);
  const rnd = mulberry32(77123);

  // 远树丛（两层，浅色在前深色在后，制造空气透视）
  const layers = [
    { dist: 11, color: 0xa8d6b0, h: 2.6 },
    { dist: 18, color: 0x93c8a4, h: 3.6 },
  ];
  for (const L of layers) {
    for (let i = 0; i < 9; i++) {
      const tz = winZ + (i - 4) * 2.6 + (rnd() - 0.5) * 1.2;
      const hh = L.h * (0.6 + rnd() * 0.7);
      const tree = new THREE.Group();
      tree.position.set(baseX + side * L.dist, -0.62, tz);
      // 树干
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(hh * 0.055, hh * 0.07, hh * 0.5, 6),
        new THREE.MeshBasicMaterial({ color: 0xb08d6a })
      );
      trunk.position.y = hh * 0.25;
      tree.add(trunk);
      // 树冠（两三层锥/球）
      const cols = [0x8fd19a, 0x7cc48c, 0x9ddba8];
      for (let k = 0; k < 3; k++) {
        const cr = hh * (0.42 - k * 0.09);
        const crown = new THREE.Mesh(
          new THREE.SphereGeometry(cr, 7, 5),
          new THREE.MeshBasicMaterial({ color: k === 2 ? 0xffffff : L.color })
        );
        crown.position.set(
          (rnd() - 0.5) * cr * 0.5,
          hh * (0.55 + k * 0.2),
          (rnd() - 0.5) * cr * 0.5
        );
        crown.scale.set(1, 0.85, 1);
        if (k === 2) crown.material.color.setHex(cols[i % 3]);
        tree.add(crown);
      }
      g.add(tree);
    }
  }

  return g;
}
