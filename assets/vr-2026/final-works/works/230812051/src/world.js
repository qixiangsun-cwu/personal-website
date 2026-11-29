import * as THREE from 'three';
import { LAYOUT, pathCurve, distanceToPath, terrainHeight, addTreeCollider, addBlocker } from './layout.js';
import { rand, rnd, pick, makeCanvas, canvasTexture, glowSprite, clamp, mulberry32 } from './util.js';

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const NIGHT_TINT = new THREE.Color(1.06, 1.02, 0.94);

/* 地面细节贴图：低对比斑驳，打破纯色地面 */
function groundDetailTexture() {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = '#f0f0f0';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1100; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 1.5 + Math.random() * 12;
    const g = Math.floor(190 + Math.random() * 65);
    ctx.fillStyle = `rgba(${g},${g},${g},${0.05 + Math.random() * 0.1})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = canvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(32, 32);
  return tex;
}

/* ------------------------------------------------------------------ */
/* 水面：自定义着色器，支持扩散波纹与星光闪烁                            */
/* ------------------------------------------------------------------ */
class WaterSurface {
  constructor(scene, { center, radius, waterY, deep, shallow, glow, opacity = 0.9, drape = null }) {
    this.center = center;
    this.radius = radius;
    this.ripples = Array.from({ length: 6 }, () => ({ t: -99, x: 0, z: 0, s: 0 }));
    this.uniforms = {
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector2(center.x, center.y) },
      uRadius: { value: radius },
      uDeep: { value: new THREE.Color(deep) },
      uShallow: { value: new THREE.Color(shallow) },
      uGlow: { value: new THREE.Color(glow) },
      uRipples: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -99, 0)) },
      uOpacity: { value: opacity }
    };

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: this.uniforms,
      vertexShader: /* glsl */`
        varying vec2 vWorldXZ;
        void main(){
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldXZ = wp.xz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        uniform float uTime, uRadius, uOpacity;
        uniform vec2 uCenter;
        uniform vec3 uDeep, uShallow, uGlow;
        uniform vec4 uRipples[6];
        varying vec2 vWorldXZ;

        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

        void main(){
          vec2 p = vWorldXZ;
          float d = length(p - uCenter);
          float t = uTime;

          // 基础水色：中心深、边缘浅
          float edge = 1.0 - smoothstep(uRadius * 0.25, uRadius, d);
          vec3 col = mix(uDeep, uShallow, edge * 0.85);

          // 水面缓慢的明暗流动
          float flow = sin(p.x * 0.55 + t * 0.35) * cos(p.y * 0.42 - t * 0.28);
          col += uGlow * 0.045 * flow;

          // 碎星闪烁（按格内径向衰减，避免出现方块）
          vec2 cell = floor(p * 2.4);
          vec2 local = fract(p * 2.4) - 0.5;
          float h = hash(cell);
          float tw = pow(max(0.0, sin(t * (1.2 + h * 2.0) + h * 30.0)), 26.0);
          float mask = smoothstep(0.34, 0.02, length(local));
          col += vec3(0.75, 0.92, 1.0) * tw * mask * 0.7 * (1.0 - smoothstep(0.3, 1.0, d / uRadius));

          // 扩散波纹
          for (int i = 0; i < 6; i++) {
            vec4 r = uRipples[i];
            float age = t - r.z;
            if (r.w <= 0.0 || age < 0.0 || age > 4.5) continue;
            float dist = length(p - r.xy);
            float rad = age * 1.9;
            float band = 1.0 - smoothstep(0.0, 0.45, abs(dist - rad));
            col += uGlow * band * exp(-age * 0.9) * r.w * 0.9;
          }

          // 边缘发光
          float rim = smoothstep(uRadius * 0.9, uRadius, d) * 0.5;
          col += uGlow * rim * 0.35;

          float alpha = uOpacity * (1.0 - smoothstep(uRadius - 1.2, uRadius, d));
          gl_FragColor = vec4(col, alpha);
        }
      `
    });

    if (drape) {
      // 贴合地形的水洼：细分平面沿地形起伏铺开，避免在坡地上悬空或埋进地里
      const seg = 40;
      const geo = new THREE.PlaneGeometry(radius * 2, radius * 2, seg, seg);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i);
        const lz = pos.getZ(i);
        pos.setY(i, drape(center.x + lx, center.y + lz) + 0.035 - waterY);
      }
      pos.needsUpdate = true;
      this.mesh = new THREE.Mesh(geo, mat);
      this.mesh.position.set(center.x, waterY, center.y);
    } else {
      this.mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 96), mat);
      this.mesh.rotation.x = -Math.PI / 2;
      this.mesh.position.set(center.x, waterY, center.y);
    }
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);

    // 湖岸微光圈（贴合地形的水洼不需要）
    if (!drape) {
      const rimMat = new THREE.MeshBasicMaterial({ color: glow, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false });
      this.rim = new THREE.Mesh(new THREE.RingGeometry(radius - 0.35, radius + 0.15, 96), rimMat);
      this.rim.rotation.x = -Math.PI / 2;
      this.rim.position.set(center.x, waterY + 0.02, center.y);
      scene.add(this.rim);
    }

    this.slot = 0;
  }

  addRipple(x, z, strength = 1) {
    const r = this.ripples[this.slot];
    r.t = this.uniforms.uTime.value;
    r.x = x; r.z = z; r.s = strength;
    this.slot = (this.slot + 1) % this.ripples.length;
  }

  update(time) {
    this.uniforms.uTime.value = time;
    for (let i = 0; i < 6; i++) {
      const r = this.ripples[i];
      this.uniforms.uRipples.value[i].set(r.x, r.z, r.t, r.s);
    }
  }
}

/* ------------------------------------------------------------------ */
/* 工具                                                                */
/* ------------------------------------------------------------------ */
function addInstanced(scene, assets, name, items, tint = NIGHT_TINT) {
  if (!items.length) return [];
  const parts = assets.instancedParts(name, items.length, tint);
  const base = new THREE.Matrix4();
  const final = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  items.forEach((it, i) => {
    q.setFromAxisAngle(Y_AXIS, it.rotY || 0);
    s.setScalar(it.scale || 1);
    if (it.sy) s.y *= it.sy;
    p.set(it.x, it.y || 0, it.z);
    base.compose(p, q, s);
    for (const part of parts) {
      final.multiplyMatrices(base, part.localMatrix);
      part.mesh.setMatrixAt(i, final);
    }
  });
  parts.forEach((part) => {
    part.mesh.instanceMatrix.needsUpdate = true;
    part.mesh.frustumCulled = false;
    scene.add(part.mesh);
  });
  return parts.map((p2) => p2.mesh);
}

function textPlane(text, sub, { w = 512, h = 256, worldW = 1.8, worldH = 0.9, color = '#dff4ff', font = 600 } = {}) {
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(120,220,255,.8)';
  ctx.shadowBlur = 22;
  ctx.fillStyle = color;
  ctx.font = `${font} ${Math.floor(h * 0.3)}px "Microsoft YaHei","PingFang SC",sans-serif`;
  ctx.fillText(text, w / 2, h * (sub ? 0.4 : 0.5));
  if (sub) {
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(170,205,235,.85)';
    ctx.font = `400 ${Math.floor(h * 0.13)}px "Microsoft YaHei","PingFang SC",sans-serif`;
    ctx.fillText(sub, w / 2, h * 0.72);
  }
  const tex = canvasTexture(canvas);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(worldW, worldH), mat);
}

/* ------------------------------------------------------------------ */
/* 主构建                                                              */
/* ------------------------------------------------------------------ */
export function createWorld(scene, assets) {
  const world = {
    layout: LAYOUT,
    instanced: [],
    update: () => {},
    gate: null,
    dial: null,
    altar: null,
    portal: null,
    lake: null,
    puddle: null,
    skyBright: 1,
    // 昼夜：0 = 白日，1 = 夜晚；献祭成功后由白天渐变为夜晚
    night: 0,
    nightTarget: 0,
    boost: 1
  };

  scene.background = new THREE.Color(0xbfd8e2);
  scene.fog = new THREE.FogExp2(0xc6dcc4, 0.0088);

  /* ---------------- 灯光 ---------------- */
  const hemi = new THREE.HemisphereLight(0xfff2d6, 0x6d7c4e, 1.05);
  scene.add(hemi);

  const amb = new THREE.AmbientLight(0xffe9c6, 0.4);
  scene.add(amb);

  const moonLight = new THREE.DirectionalLight(0xffd9a6, 2.9);
  moonLight.position.set(-26, 42, 20);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  moonLight.shadow.camera.left = -38;
  moonLight.shadow.camera.right = 38;
  moonLight.shadow.camera.top = 38;
  moonLight.shadow.camera.bottom = -38;
  moonLight.shadow.camera.near = 1;
  moonLight.shadow.camera.far = 120;
  moonLight.shadow.bias = -0.0006;
  moonLight.shadow.normalBias = 0.03;
  scene.add(moonLight);
  scene.add(moonLight.target);
  moonLight.target.position.set(0, 0, -14);
  world.moonLight = moonLight;

  // 无阴影补光，避免树冠投影变成死黑一块
  const fillLight = new THREE.DirectionalLight(0xbcd8e8, 0.45);
  fillLight.position.set(34, 22, -18);
  scene.add(fillLight);

  const lakeLight = new THREE.PointLight(0x9fe8dc, 34, 40, 2);
  lakeLight.position.set(LAYOUT.lake.x, 2.2, LAYOUT.lake.z);
  scene.add(lakeLight);

  const flowerLight = new THREE.PointLight(0xffc0a8, 16, 22, 2);
  flowerLight.position.set(LAYOUT.flowerField.x, 1.4, LAYOUT.flowerField.z);
  scene.add(flowerLight);

  const gateLight = new THREE.PointLight(0xffd9a0, 6, 16, 2);
  gateLight.position.set(0, 3.2, -15.5);
  scene.add(gateLight);

  const altarLight = new THREE.PointLight(0xffc8e0, 8, 16, 2);
  altarLight.position.set(LAYOUT.altar.x, 2.6, LAYOUT.altar.z);
  scene.add(altarLight);
  world.altarLight = altarLight;

  const portalLight = new THREE.PointLight(0xbcd8ff, 6, 18, 2);
  portalLight.position.set(LAYOUT.portal.x, 2.4, LAYOUT.portal.z);
  scene.add(portalLight);
  world.portalLight = portalLight;

  /* ---------------- 天空 ---------------- */
  const skyUniforms = {
    uTop: { value: new THREE.Color(0x5f9ecf) },
    uMid: { value: new THREE.Color(0xa8cfe2) },
    uBottom: { value: new THREE.Color(0xffe2b4) },
    uSunDir: { value: new THREE.Vector3(-0.66, 0.52, 0.54).normalize() },
    uBright: { value: 1 }
  };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: /* glsl */`
      varying vec3 vPos;
      void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uTop, uMid, uBottom, uSunDir;
      uniform float uBright;
      varying vec3 vPos;
      void main(){
        float h = normalize(vPos).y;
        vec3 c = mix(uBottom, uMid, smoothstep(-0.15, 0.38, h));
        c = mix(c, uTop, smoothstep(0.25, 0.92, h));
        // 地平线附近的暖色霞光
        float band = exp(-pow((h - 0.12) * 4.2, 2.0)) * 0.5;
        c += vec3(0.09, 0.055, 0.025) * band;
        // 太阳方向的柔和辉光
        float sun = max(dot(normalize(vPos), uSunDir), 0.0);
        c += vec3(1.0, 0.72, 0.42) * pow(sun, 28.0) * 0.5;
        c += vec3(1.0, 0.84, 0.6) * pow(sun, 6.0) * 0.1;
        gl_FragColor = vec4(c * uBright, 1.0);
      }
    `
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 24), skyMat);
  sky.frustumCulled = false;
  scene.add(sky);
  world.skyMat = skyMat;
  world.skyUniforms = skyUniforms;

  // 星星
  const starGeo = new THREE.BufferGeometry();
  const starCount = 900;
  const pos = new Float32Array(starCount * 3);
  const col = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = rnd() * Math.PI * 2;
    const phi = Math.acos(rand(-0.12, 1));
    const r = 128;
    pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = r * Math.cos(phi);
    pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const c = new THREE.Color().setHSL(0.55 + rnd() * 0.12, 0.45, 0.75 + rnd() * 0.25);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const starMat = new THREE.PointsMaterial({
    size: 1.2, sizeAttenuation: false, vertexColors: true, transparent: true,
    opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  scene.add(stars);
  world.stars = stars;

  // 暖阳
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(4.6, 24, 18),
    new THREE.MeshBasicMaterial({ color: 0xfff4d6, fog: false })
  );
  moon.position.set(-72, 46, 48);
  scene.add(moon);
  const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowSprite('rgba(255,242,206,.95)', 'rgba(255,196,120,0)'),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9
  }));
  moonGlow.position.copy(moon.position);
  moonGlow.scale.setScalar(48);
  scene.add(moonGlow);

  // 日晕
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(5.6, 7.8, 48),
    new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.14, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  halo.position.copy(moon.position);
  halo.lookAt(0, 2, 0);
  scene.add(halo);

  /* ---------------- 地面 ---------------- */
  // 注意：地面细分会消耗全局随机数，改动会整体重排森林布局，保持 96 不变
  const groundGeo = new THREE.PlaneGeometry(190, 190, 96, 96);
  groundGeo.rotateX(-Math.PI / 2);
  const gp = groundGeo.attributes.position;
  const gColors = new Float32Array(gp.count * 3);
  const cBase = new THREE.Color(0x527346);
  const cHigh = new THREE.Color(0x7a9d57);
  const cBlue = new THREE.Color(0x658c68);
  const tmpC = new THREE.Color();
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i);
    const z = gp.getZ(i);
    const h = terrainHeight(x, z);
    gp.setY(i, h);
    const t = clamp((h + 0.5) / 1.6, 0, 1);
    tmpC.copy(cBase).lerp(cHigh, t);
    const blue = clamp((Math.hypot(x, z + 20) - 20) / 70, 0, 1);
    tmpC.lerp(cBlue, blue * 0.55);
    const n = 0.92 + rnd() * 0.16;
    gColors[i * 3] = tmpC.r * n;
    gColors[i * 3 + 1] = tmpC.g * n;
    gColors[i * 3 + 2] = tmpC.b * n;
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(gColors, 3));
  groundGeo.computeVertexNormals();
  const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: true });
  groundMat.map = groundDetailTexture();
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  scene.add(ground);
  world.ground = ground;

  // 采样地面实际渲染高度（与 96×96 网格三角面一致），水洼贴合时不会穿模
  const GROUND_CELLS = 96;
  const groundSurfaceHeight = (() => {
    const step = 190 / GROUND_CELLS;
    const grid = GROUND_CELLS + 1;
    const pos = groundGeo.attributes.position;
    const hs = new Float32Array(grid * grid);
    for (let i = 0; i < pos.count; i++) hs[i] = pos.getY(i);
    return (x, z) => {
      const fx = (x + 95) / step;
      const fz = (z + 95) / step;
      const ix = Math.floor(fx);
      const iz = Math.floor(fz);
      if (ix < 0 || iz < 0 || ix >= GROUND_CELLS || iz >= GROUND_CELLS) return terrainHeight(x, z);
      const tx = fx - ix;
      const tz = fz - iz;
      const h00 = hs[iz * grid + ix];
      const h10 = hs[iz * grid + ix + 1];
      const h01 = hs[(iz + 1) * grid + ix];
      const h11 = hs[(iz + 1) * grid + ix + 1];
      // 与 PlaneGeometry 的三角剖分一致（对角线 tx + tz = 1）
      if (tx + tz <= 1) return h00 + (h10 - h00) * tx + (h01 - h00) * tz;
      return h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz);
    };
  })();

  /* ---------------- 林间小径 ---------------- */
  const pathItems = [];
  const pathPts = pathCurve.getSpacedPoints(52);
  pathPts.forEach((pt, i) => {
    if (i % 2 === 0) return;
    const side = (rnd() - 0.5) * 1.6;
    const tangent = pathCurve.getTangent(i / 52);
    const nx = -tangent.z, nz = tangent.x;
    pathItems.push({
      x: pt.x + nx * side + rand(-0.25, 0.25),
      y: terrainHeight(pt.x, pt.z) + 0.02,
      z: pt.z + nz * side + rand(-0.25, 0.25),
      scale: rand(0.6, 0.95),
      rotY: rand(0, Math.PI * 2)
    });
  });
  world.instanced.push(...addInstanced(scene, assets, 'path_stone', pathItems, new THREE.Color(0.82, 0.8, 0.72)));

  // 小径两侧的引路灯
  const lanternGroup = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const t = 0.08 + i * 0.13;
    const pt = pathCurve.getPoint(t);
    const tan = pathCurve.getTangent(t);
    const side = i % 2 === 0 ? 1 : -1;
    const x = pt.x - tan.z * side * 3.4;
    const z = pt.z + tan.x * side * 3.4;
    const y = terrainHeight(x, z);
    const g = new THREE.Group();
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.05, 1.9, 5),
      new THREE.MeshStandardMaterial({ color: 0x2b3138, roughness: 0.9 })
    );
    post.position.y = 0.95;
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xffe0a8, emissive: 0xffb45a, emissiveIntensity: 1.4, roughness: 0.4 })
    );
    orb.position.y = 1.98;
    const halo2 = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowSprite(), color: 0xffc87a, transparent: true, opacity: 0.35,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    halo2.position.y = 1.98;
    halo2.scale.setScalar(0.7);
    g.add(post, orb, halo2);
    g.position.set(x, y, z);
    lanternGroup.add(g);
  }
  scene.add(lanternGroup);
  world.lanterns = lanternGroup;

  /* ---------------- 森林 ---------------- */
  const treeKinds = [
    { name: 'tree_default', weight: 3 },
    { name: 'tree_default_dark', weight: 3 },
    { name: 'tree_detailed', weight: 2 },
    { name: 'tree_detailed_dark', weight: 2 },
    { name: 'tree_pineTallA', weight: 3 },
    { name: 'tree_pineTallB', weight: 2 },
    { name: 'tree_pineRoundA', weight: 2 },
    { name: 'tree_thin', weight: 2 },
    { name: 'tree_fat', weight: 1 },
    { name: 'tree_oak', weight: 1 },
    { name: 'tree_small', weight: 2 }
  ];
  const pool = [];
  treeKinds.forEach((k) => { for (let i = 0; i < k.weight; i++) pool.push(k.name); });

  const treeItems = new Map();
  const pushTree = (name, item) => {
    if (!treeItems.has(name)) treeItems.set(name, []);
    treeItems.get(name).push(item);
    // 树干碰撞：按树体缩放给出半径，玩家不能穿过
    addTreeCollider(item.x, item.z, 0.22 + (item.scale || 1) * 0.11);
  };

  let tries = 0;
  let placed = 0;
  while (placed < 260 && tries < 5000) {
    tries++;
    const a = rnd() * Math.PI * 2;
    const r = 22 + rnd() * 52;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r - 14;
    const dl = Math.hypot(x - LAYOUT.lake.x, z - LAYOUT.lake.z);
    if (dl < 15) continue;
    if (Math.hypot(x - LAYOUT.altar.x, z - LAYOUT.altar.z) < 7) continue;
    if (Math.hypot(x - LAYOUT.portal.x, z - LAYOUT.portal.z) < 7) continue;
    if (distanceToPath(x, z) < 4.5) continue;
    if (Math.abs(x) < 5 && z < -8 && z > -24) continue;
    if (Math.hypot(x - LAYOUT.spawn.x, z - LAYOUT.spawn.z) < 5) continue;
    const name = pick(pool);
    pushTree(name, {
      x, z, y: terrainHeight(x, z) - 0.05,
      scale: rand(1.8, 3.0),
      rotY: rnd() * Math.PI * 2
    });
    placed++;
  }

  // 湖边 / 古树区的特写树
  const heroSpots = [
    [-19, -26, 'tree_oak', 3.1], [17, -44, 'tree_oak', 2.9], [14, -22, 'tree_pineTallA', 2.6],
    [-17, -44, 'tree_pineTallB', 2.7], [20, -36, 'tree_detailed', 2.5], [-4, -48, 'tree_default', 2.7],
    [-16, 2, 'tree_detailed_dark', 2.6], [15, 12, 'tree_fat', 2.5], [-20, 14, 'tree_pineTallA', 2.6]
  ];
  heroSpots.forEach(([x, z, name, scale]) => {
    pushTree(name, { x, z, y: terrainHeight(x, z) - 0.05, scale, rotY: rnd() * Math.PI * 2 });
  });

  // 星盘石门两侧的密林：把门嵌进林子里，并挡住从侧面绕过去的路线
  // 用独立随机源，避免影响后面灌木/草的既有布局
  {
    const grove = mulberry32(20261124);
    const groveNames = ['tree_pineTallA', 'tree_default', 'tree_detailed', 'tree_pineTallB', 'tree_oak', 'tree_thin', 'tree_default_dark'];
    const rows = [4.8, 6.7, 8.6, 10.5, 12.4, 14.3, 16.2, 18.1, 20.0, 21.9, 23.8];
    for (const side of [-1, 1]) {
      rows.forEach((baseX, ri) => {
        for (let z0 = -8.6, zi = 0; z0 >= -23.4; z0 -= 1.5, zi++) {
          const x = side * (baseX + (grove() - 0.5) * 0.8);
          const z = z0 + (ri % 2 ? 0.75 : 0) + (grove() - 0.5) * 0.4;
          const scale = 1.9 + grove() * 0.8;
          const rotY = grove() * Math.PI * 2;
          if (distanceToPath(x, z) < 3.4) continue;
          if (Math.hypot(x - LAYOUT.portal.x, z - LAYOUT.portal.z) < 6.5) continue;
          if (Math.hypot(x - LAYOUT.altar.x, z - LAYOUT.altar.z) < 6.0) continue;
          if (Math.hypot(x - LAYOUT.ancientTree.x, z - LAYOUT.ancientTree.z) < 4.0) continue;
          if (Math.hypot(x - LAYOUT.lake.x, z - LAYOUT.lake.z) < 14) continue;
          pushTree(groveNames[(ri * 3 + zi) % groveNames.length], {
            x, z, y: terrainHeight(x, z) - 0.05, scale, rotY
          });
          // 这排树的碰撞体加厚，保证树缝里也钻不过去
          addTreeCollider(x, z, 0.8);
        }
      });
    }
  }

  treeItems.forEach((items, name) => {
    const meshes = addInstanced(scene, assets, name, items);
    // 树木投影：让树真正“站”在地上
    meshes.forEach((m) => { m.castShadow = true; m.receiveShadow = true; });
    world.instanced.push(...meshes);
  });

  // 灌木与草（水洼范围内不种，避免植物泡在水里）
  const nearPuddle = (x, z, k = 0.95) =>
    Math.hypot(x - LAYOUT.puddle.x, z - LAYOUT.puddle.z) < LAYOUT.puddle.r * k;
  const bushItems = [];
  const grassItems = [];
  for (let i = 0; i < 190; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 11 + rnd() * 40;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r - 14;
    if (distanceToPath(x, z) < 2.0) continue;
    if (Math.hypot(x - LAYOUT.lake.x, z - LAYOUT.lake.z) < 12) continue;
    // 先消耗随机数，保证移除水洼内植物后其余布局不变
    const scale = rand(0.45, 0.85);
    const rotY = rnd() * 6.28;
    if (nearPuddle(x, z)) continue;
    bushItems.push({ x, z, y: terrainHeight(x, z), scale, rotY });
  }
  for (let i = 0; i < 1000; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 4 + rnd() * 46;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r - 14;
    if (distanceToPath(x, z) < 1.2) continue;
    if (Math.hypot(x - LAYOUT.lake.x, z - LAYOUT.lake.z) < 11.5) continue;
    const scale = rand(0.35, 0.7);
    const rotY = rnd() * 6.28;
    if (nearPuddle(x, z, 0.7)) continue;
    grassItems.push({ x, z, y: terrainHeight(x, z), scale, rotY });
  }
  world.instanced.push(...addInstanced(scene, assets, 'plant_bush', bushItems, new THREE.Color(0.62, 0.82, 0.6)));
  world.instanced.push(...addInstanced(scene, assets, 'plant_bushDetailed', bushItems.slice(0, 30), new THREE.Color(0.6, 0.78, 0.58)));
  world.instanced.push(...addInstanced(scene, assets, 'grass', grassItems, new THREE.Color(0.6, 0.84, 0.55)));
  world.instanced.push(...addInstanced(scene, assets, 'grass_large', grassItems.slice(0, 180), new THREE.Color(0.58, 0.8, 0.55)));

  // 石头
  const rockNames = ['rock_largeA', 'rock_largeB', 'rock_largeC', 'rock_smallA', 'rock_smallC', 'rock_smallE', 'rock_tallA'];
  const rockGroups = new Map();
  const pushRock = (name, item) => {
    if (!rockGroups.has(name)) rockGroups.set(name, []);
    rockGroups.get(name).push(item);
  };
  for (let i = 0; i < 55; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 9 + rnd() * 46;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r - 14;
    if (distanceToPath(x, z) < 2.5) continue;
    if (Math.hypot(x - LAYOUT.lake.x, z - LAYOUT.lake.z) < 11) continue;
    const name = pick(rockNames);
    const scale = rand(0.4, 0.85);
    const rotY = rnd() * 6.28;
    if (nearPuddle(x, z)) continue;
    pushRock(name, { x, z, y: terrainHeight(x, z) - 0.05, scale, rotY });
  }
  // 湖岸石：用包里的岩石围成一圈，留出钓点（北岸）与祭坛方向的缺口
  const bankNames = ['rock_largeA', 'rock_largeB', 'rock_largeC', 'rock_tallA'];
  const GAPS = [{ a: 1.40, w: 0.30 }, { a: 0.54, w: 0.14 }];
  const inGap = (a) => GAPS.some((g) => {
    const d = Math.atan2(Math.sin(a - g.a), Math.cos(a - g.a));
    return Math.abs(d) < g.w;
  });

  const bankCount = 44;
  for (let i = 0; i < bankCount; i++) {
    const a = (i / bankCount) * Math.PI * 2 + rand(-0.035, 0.035);
    if (inGap(a)) continue;
    const r = LAYOUT.lake.r + rand(-0.6, 1.8);
    const x = LAYOUT.lake.x + Math.cos(a) * r;
    const z = LAYOUT.lake.z + Math.sin(a) * r;
    // 靠近水面的石头下沉一些，形成半入水的岸线
    const sunk = r < LAYOUT.lake.r ? rand(0.12, 0.28) : rand(0.04, 0.12);
    pushRock(pick(bankNames), {
      x, z,
      y: terrainHeight(x, z) - sunk,
      scale: rand(0.35, 0.7),
      rotY: rnd() * 6.28
    });
  }

  // 石缝间的小卵石
  for (let i = 0; i < 42; i++) {
    const a = rnd() * Math.PI * 2;
    if (inGap(a)) continue;
    const r = LAYOUT.lake.r + rand(-1.3, 2.6);
    const x = LAYOUT.lake.x + Math.cos(a) * r;
    const z = LAYOUT.lake.z + Math.sin(a) * r;
    pushRock(pick(['rock_smallA', 'rock_smallC', 'rock_smallE']), {
      x, z, y: terrainHeight(x, z) - 0.08, scale: rand(0.3, 0.6), rotY: rnd() * 6.28
    });
  }
  rockGroups.forEach((items, name) => {
    world.instanced.push(...addInstanced(scene, assets, name, items, new THREE.Color(0.95, 0.92, 0.85)));
  });

  /* ---------------- 湖 与 水洼 ---------------- */
  const lake = new WaterSurface(scene, {
    center: new THREE.Vector2(LAYOUT.lake.x, LAYOUT.lake.z),
    radius: LAYOUT.lake.r,
    waterY: LAYOUT.lake.waterY,
    deep: 0x0a2036,
    shallow: 0x1b4d66,
    glow: 0x8fe4ff,
    opacity: 0.97
  });
  world.lake = lake;
  world.water = lake;

  // 水洼：水面直接贴合地形铺在草地上，避免固定高度被地形埋住
  const puddle = new WaterSurface(scene, {
    center: new THREE.Vector2(LAYOUT.puddle.x, LAYOUT.puddle.z),
    radius: LAYOUT.puddle.r,
    drape: groundSurfaceHeight,
    waterY: terrainHeight(LAYOUT.puddle.x, LAYOUT.puddle.z) + 0.035,
    deep: 0x123a4a,
    shallow: 0x2f7f86,
    glow: 0x9fe9ff,
    opacity: 0.88
  });
  world.puddle = puddle;

  /* ---------------- 海洋水面（作为湖水） ---------------- */
  const oceanSrc = assets.get('poly:0');
  const ocean = oceanSrc.clone(true);
  ocean.updateMatrixWorld(true);
  const ob0 = new THREE.Box3().setFromObject(ocean);
  const size0 = ob0.getSize(new THREE.Vector3());
  const center0 = ob0.getCenter(new THREE.Vector3());
  const oceanScale = (LAYOUT.lake.r * 2 + 2) / Math.max(size0.x, size0.z);
  // 世界半径换算到模型局部单位，用于裁掉方形海面的四个角
  const clipR = (LAYOUT.lake.r - 0.2) / oceanScale;

  // 风格化水面材质：近岸浅 / 湖心深 + 天空菲涅尔反射 + 太阳高光
  const oceanUniforms = {
    uTime: { value: 0 },
    uCenter: { value: new THREE.Vector2(LAYOUT.lake.x, LAYOUT.lake.z) },
    uRadius: { value: LAYOUT.lake.r },
    uDeep: { value: new THREE.Color(0x0e3246) },
    uShallow: { value: new THREE.Color(0x2e6f77) },
    uSky: { value: new THREE.Color(0xbcd9e4) },
    uSunDir: { value: new THREE.Vector3(-26, 42, 20).normalize() }
  };
  const oceanMat = new THREE.ShaderMaterial({
    uniforms: oceanUniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      varying vec3 vWorld;
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      uniform float uTime, uRadius;
      uniform vec2 uCenter;
      uniform vec3 uDeep, uShallow, uSky, uSunDir;
      varying vec3 vWorld;

      void main(){
        vec2 p = vWorld.xz;
        float d = length(p - uCenter);
        float t = uTime;

        // 慢波叠加出细碎起伏（远处衰减，避免噪点感）
        float damp = mix(1.0, 0.35, smoothstep(6.0, uRadius, d));
        float nx = (sin(p.x * 0.55 + t * 0.6) * 0.06 + sin(p.x * 1.7 - t * 0.9) * 0.025) * damp;
        float nz = (cos(p.y * 0.48 - t * 0.5) * 0.06 + cos(p.y * 1.9 + t * 0.8) * 0.025) * damp;
        vec3 n = normalize(vec3(nx, 1.0, nz));

        vec3 viewDir = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - clamp(dot(viewDir, n), 0.0, 1.0), 3.0);

        // 基础水色：近岸浅、湖心深
        float edge = 1.0 - smoothstep(uRadius * 0.35, uRadius, d);
        vec3 col = mix(uDeep, uShallow, edge * 0.9);

        // 天空反射
        col = mix(col, uSky, fres * 0.5);

        // 太阳高光与碎金
        vec3 refl = reflect(-uSunDir, n);
        float spec = pow(max(dot(refl, viewDir), 0.0), 90.0);
        col += vec3(1.0, 0.87, 0.68) * spec * 1.5;
        float broad = pow(max(dot(refl, viewDir), 0.0), 16.0);
        col += vec3(0.55, 0.72, 0.82) * broad * 0.12;

        // 临岸浅滩提亮，与岸线自然衔接
        col = mix(col, uShallow * 1.3, smoothstep(uRadius - 2.0, uRadius - 0.2, d) * 0.4);

        // 与场景雾统一
        float fogAmt = 1.0 - exp(-pow(0.0088 * length(cameraPosition - vWorld), 2.0));
        col = mix(col, vec3(0.776, 0.863, 0.769), fogAmt);

        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  ocean.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry;
    if (geo.index) {
      const pos = geo.attributes.position;
      const src = geo.index.array;
      const kept = [];
      for (let i = 0; i < src.length; i += 3) {
        const a = src[i], b = src[i + 1], c = src[i + 2];
        const mx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3 - center0.x;
        const mz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3 - center0.z;
        if (Math.hypot(mx, mz) <= clipR) kept.push(a, b, c);
      }
      geo.setIndex(kept);
      geo.computeBoundingSphere();
    }
    o.material = oceanMat;
    o.castShadow = false;
    o.receiveShadow = false;
  });

  ocean.scale.set(oceanScale, oceanScale * 0.16, oceanScale);
  ocean.position.set(LAYOUT.lake.x - center0.x * oceanScale, 0, LAYOUT.lake.z - center0.z * oceanScale);
  ocean.updateMatrixWorld(true);
  {
    const ob = new THREE.Box3().setFromObject(ocean);
    const oc = ob.getCenter(new THREE.Vector3());
    ocean.position.y = (LAYOUT.lake.waterY - 0.05) - oc.y;
  }
  ocean.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false;
    o.receiveShadow = false;
  });
  scene.add(ocean);
  world.ocean = ocean;

  // 保留水面着色器的涟漪与星光，压低透明度叠在海洋之上
  lake.uniforms.uOpacity.value = 0.3;

  // 湖里的睡莲与浮光
  const lilyItems = [];
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rand(2.4, 9.8);
    lilyItems.push({
      x: LAYOUT.lake.x + Math.cos(a) * r,
      z: LAYOUT.lake.z + Math.sin(a) * r,
      y: LAYOUT.lake.waterY + 0.03,
      scale: rand(0.4, 0.65),
      rotY: rnd() * 6.28
    });
  }
  world.instanced.push(...addInstanced(scene, assets, 'plant_flatShort', lilyItems, new THREE.Color(0.5, 0.8, 0.65)));

  // 湖畔芦苇（北岸钓点留出视野）
  const reedItems = [];
  for (let i = 0; i < 140; i++) {
    const a = rnd() * Math.PI * 2;
    const dDock = Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2));
    if (Math.abs(dDock) < 0.62) continue;
    const r = LAYOUT.lake.r + rand(0.1, 3.4);
    const x = LAYOUT.lake.x + Math.cos(a) * r;
    const z = LAYOUT.lake.z + Math.sin(a) * r;
    reedItems.push({ x, z, y: 0.0, scale: rand(0.5, 0.9), rotY: rnd() * 6.28 });
  }
  world.instanced.push(...addInstanced(scene, assets, 'grass_large', reedItems, new THREE.Color(0.6, 0.82, 0.6)));

  // 岸边发光花，沿湖沿形成引路微光
  const shoreFlowerNames = ['flower_purpleA', 'flower_purpleB', 'flower_purpleC', 'flower_yellowA'];
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2;
    const dDock = Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2));
    if (Math.abs(dDock) < 0.5) continue;
    const r = LAYOUT.lake.r + rand(0.9, 2.8);
    const x = LAYOUT.lake.x + Math.cos(a) * r;
    const z = LAYOUT.lake.z + Math.sin(a) * r;
    const f = assets.instance(pick(shoreFlowerNames), {
      scale: rand(0.8, 1.15),
      tint: new THREE.Color(1.0, 0.95, 0.82),
      emissive: 0xffcf9a,
      glow: 1.1,
      castShadow: false
    });
    f.position.set(x, terrainHeight(x, z), z);
    f.rotation.y = rnd() * 6.28;
    scene.add(f);
  }

  // 湖面星屑反光
  const glintCount = 60;
  const glintPos = new Float32Array(glintCount * 3);
  const glintData = [];
  for (let i = 0; i < glintCount; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * (LAYOUT.lake.r - 1.0);
    const x = LAYOUT.lake.x + Math.cos(a) * r;
    const z = LAYOUT.lake.z + Math.sin(a) * r;
    glintPos.set([x, LAYOUT.lake.waterY + 0.1, z], i * 3);
    glintData.push({ phase: rnd() * Math.PI * 2, speed: rand(0.5, 1.4) });
  }
  const glintGeo = new THREE.BufferGeometry();
  glintGeo.setAttribute('position', new THREE.BufferAttribute(glintPos, 3));
  const glintMat = new THREE.PointsMaterial({
    size: 0.24,
    map: glowSprite('rgba(210,245,255,1)', 'rgba(120,220,255,0)'),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    color: 0xc5ecff,
    opacity: 0.8,
    sizeAttenuation: true
  });
  const glints = new THREE.Points(glintGeo, glintMat);
  glints.frustumCulled = false;
  scene.add(glints);

  /* ---------------- 古树 ---------------- */
  const ancient = new THREE.Group();
  const ax = LAYOUT.ancientTree.x, az = LAYOUT.ancientTree.z;
  const ay = terrainHeight(ax, az);
  const bigTree = assets.instance('tree_oak', { scale: 5.2, tint: new THREE.Color(0.9, 0.95, 0.92) });
  bigTree.position.set(ax, ay - 0.1, az);
  bigTree.rotation.y = 0.6;
  bigTree.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  ancient.add(bigTree);
  addTreeCollider(ax, az, 1.25);

  // 树根与蘑菇圈
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const log = assets.instance('log', { scale: rand(1.1, 1.7), tint: new THREE.Color(0.95, 0.9, 0.85) });
    log.position.set(ax + Math.cos(a) * 2.2, ay + 0.12, az + Math.sin(a) * 2.2);
    log.rotation.set(0.15, a, Math.PI / 2 + rand(-0.15, 0.15));
    ancient.add(log);
  }
  const treeGlow = new THREE.PointLight(0x8ff0d0, 12, 12, 2);
  treeGlow.position.set(ax, 2, az);
  ancient.add(treeGlow);
  scene.add(ancient);
  world.ancientTree = { group: ancient, trunk: bigTree, position: new THREE.Vector3(ax, ay, az) };

  /* ---------------- 星盘石门 ---------------- */
  const gateGroup = new THREE.Group();
  const gz = LAYOUT.gate.z;
  const gy = terrainHeight(0, gz);
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ac, roughness: 0.85, metalness: 0.05, flatShading: true });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x77828d, roughness: 0.9, metalness: 0.05, flatShading: true });

  for (const sx of [-3.6, 3.6]) {
    const col = assets.instance('statue_column', { scale: [0.55, 2.7, 0.55], tint: new THREE.Color(1.15, 1.12, 1.04) });
    col.position.set(sx, 0, gz);
    col.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    gateGroup.add(col);
    const base = assets.instance('statue_block', { scale: 1.9, tint: new THREE.Color(1.08, 1.05, 0.98) });
    base.position.set(sx, 0.15, gz);
    gateGroup.add(base);
  }

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.62, 1.0), stoneDark);
  lintel.position.set(0, 5.36, gz);
  lintel.castShadow = true;
  gateGroup.add(lintel);

  // 门楣上的目标符号
  const targetSymbol = new THREE.Mesh(
    new THREE.TorusGeometry(0.34, 0.07, 8, 24),
    new THREE.MeshStandardMaterial({ color: 0xa8e8ff, emissive: 0x5fd6ff, emissiveIntensity: 0.9, roughness: 0.4 })
  );
  targetSymbol.position.set(0, 4.72, gz + 0.35);
  gateGroup.add(targetSymbol);
  const targetDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0x9feeff })
  );
  targetDot.position.set(0, 4.72, gz + 0.4);
  gateGroup.add(targetDot);
  const targetHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowSprite(), color: 0x7fe6ff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false
  }));
  targetHalo.position.copy(targetDot.position);
  targetHalo.scale.setScalar(0.9);
  gateGroup.add(targetHalo);

  // 两扇藤蔓石门
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x3d4c5e, roughness: 0.92, metalness: 0.04, flatShading: true });
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x2f5a44, emissive: 0x143b2c, emissiveIntensity: 0.15, roughness: 0.8, flatShading: true });
  const makeDoor = (sign) => {
    const pivot = new THREE.Group();
    pivot.position.set(sign * 2.9, 0, gz);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(3.0, 4.4, 0.3), doorMat);
    slab.position.set(-sign * 1.5, 2.2 + gy, 0);
    slab.castShadow = true;
    slab.receiveShadow = true;
    pivot.add(slab);

    const rune = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.045, 6, 20),
      new THREE.MeshStandardMaterial({ color: 0x9fe8ff, emissive: 0x54c8ff, emissiveIntensity: 0.6, roughness: 0.5 })
    );
    rune.position.set(-sign * 1.5, 3.0 + gy, 0.2);
    pivot.add(rune);

    for (let i = 0; i < 3; i++) {
      const vine = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 3.4, 4), vineMat);
      vine.position.set(-sign * (0.55 + i * 0.7), 1.9 + gy, 0.18);
      vine.rotation.z = rand(-0.08, 0.08);
      pivot.add(vine);
    }
    gateGroup.add(pivot);
    return pivot;
  };
  const doorL = makeDoor(-1);
  const doorR = makeDoor(1);

  // 星盘：水平石台 + 可旋转的环
  const dialGroup = new THREE.Group();
  const dialBase = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.3, 0.7, 12), stoneDark);
  dialBase.position.set(0, 0.35 + gy, gz + 3.4);
  dialBase.castShadow = true;
  dialBase.receiveShadow = true;
  dialGroup.add(dialBase);

  const dialRingGroup = new THREE.Group();
  dialRingGroup.position.set(0, 0.95 + gy, gz + 3.4);
  const dialRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.95, 0.08, 8, 40),
    new THREE.MeshStandardMaterial({ color: 0x6f829b, emissive: 0x1d4d6b, emissiveIntensity: 0.6, roughness: 0.6, metalness: 0.15 })
  );
  dialRing.rotation.x = Math.PI / 2;
  dialRingGroup.add(dialRing);

  const pointer = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xbff5ff, emissive: 0x6fe6ff, emissiveIntensity: 1.6, roughness: 0.3 })
  );
  pointer.position.set(0.95, 0.06, 0);
  dialRingGroup.add(pointer);

  // 环内的星图刻纹
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const mark = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.02, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x8fb2d8, emissive: 0x2f6f96, emissiveIntensity: 1.0 })
    );
    mark.position.set(Math.cos(a) * 0.68, 0.02, Math.sin(a) * 0.68);
    mark.rotation.y = -a;
    dialRingGroup.add(mark);
  }
  dialGroup.add(dialRingGroup);

  // 固定刻痕（目标方向）
  const targetAngle = Math.PI * 0.62;
  const notchGroup = new THREE.Group();
  notchGroup.position.set(0, 0.95 + gy, gz + 3.4);
  const notch = new THREE.Mesh(
    new THREE.ConeGeometry(0.1, 0.28, 4),
    new THREE.MeshStandardMaterial({ color: 0xffe6a8, emissive: 0xffc85a, emissiveIntensity: 2.0 })
  );
  notch.position.set(Math.cos(targetAngle) * 1.2, 0.02, Math.sin(targetAngle) * 1.2);
  notch.rotation.x = Math.PI;
  notchGroup.add(notch);
  const notchHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowSprite(), color: 0xffd98a, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false
  }));
  notchHalo.position.copy(notch.position);
  notchHalo.scale.setScalar(0.8);
  notchGroup.add(notchHalo);
  dialGroup.add(notchGroup);

  // 解谜成功后的光柱
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 1.4, 16, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x8fe6ff, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  );
  beam.position.set(0, 8 + gy, gz + 3.4);
  beam.visible = false;
  dialGroup.add(beam);

  gateGroup.add(dialGroup);
  scene.add(gateGroup);

  world.gate = {
    group: gateGroup,
    doorL,
    doorR,
    open: false,
    openT: 0,
    z: gz,
    x: 0,
    beacon: beam
  };
  world.dial = {
    group: dialGroup,
    ring: dialRingGroup,
    pointer,
    targetAngle,
    angle: Math.PI * 0.15,
    solved: false,
    beam
  };

  // 门柱本身不可穿过
  addTreeCollider(-3.6, gz, 0.85);
  addTreeCollider(3.6, gz, 0.85);
  // 石门关闭时整扇门挡住去路，星盘解开后自动放行
  addBlocker((x, z) => !world.gate.open && Math.abs(x) < 3.35 && Math.abs(z - gz) < 1.0);

  /* ---------------- 星语祭坛 ---------------- */
  const altarGroup = new THREE.Group();
  const alx = LAYOUT.altar.x, alz = LAYOUT.altar.z;
  const aly = terrainHeight(alx, alz);
  altarGroup.position.set(alx, aly, alz);

  const altarBase = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.0, 0.35, 10), stoneDark);
  altarBase.position.y = 0.175;
  altarBase.receiveShadow = true;
  altarBase.castShadow = true;
  altarGroup.add(altarBase);

  const altarPillar = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.2, 1.0), stoneMat);
  altarPillar.position.y = 0.95;
  altarPillar.castShadow = true;
  altarPillar.receiveShadow = true;
  altarGroup.add(altarPillar);

  const altarTop = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.18, 10), stoneMat);
  altarTop.position.y = 1.64;
  altarTop.castShadow = true;
  altarGroup.add(altarTop);

  // 三个凹槽
  const socketMat = new THREE.MeshStandardMaterial({ color: 0x8f9fc0, emissive: 0x3a2f66, emissiveIntensity: 0.8, roughness: 0.6 });
  const sockets = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
    const socket = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.05, 8, 18), socketMat.clone());
    socket.rotation.x = Math.PI / 2;
    socket.position.set(Math.cos(a) * 0.48, 1.77, Math.sin(a) * 0.48);
    altarGroup.add(socket);
    sockets.push(socket);
  }

  // 悬浮符文
  const altarRune = new THREE.Mesh(
    new THREE.TorusKnotGeometry(0.3, 0.05, 64, 8, 2, 3),
    new THREE.MeshStandardMaterial({ color: 0xd8c8ff, emissive: 0x8a6cff, emissiveIntensity: 1.3, roughness: 0.3 })
  );
  altarRune.position.y = 2.6;
  altarGroup.add(altarRune);

  const altarHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowSprite(), color: 0xb79cff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false
  }));
  altarHalo.position.y = 2.6;
  altarHalo.scale.setScalar(1.5);
  altarGroup.add(altarHalo);

  // 祭坛旁的两根立柱
  for (const sx of [-1.9, 1.9]) {
    const col = assets.instance('statue_obelisk', { scale: [0.38, 1.1, 0.38], tint: new THREE.Color(1.12, 1.09, 1.02) });
    col.position.set(sx, 0, 0.9);
    altarGroup.add(col);
  }

  scene.add(altarGroup);
  world.altar = { group: altarGroup, position: new THREE.Vector3(alx, aly, alz), sockets, rune: altarRune, active: false };
  world.altarLight.position.set(alx, aly + 2.2, alz);

  /* ---------------- 传送门 ---------------- */
  const portalGroup = new THREE.Group();
  const px = LAYOUT.portal.x, pz = LAYOUT.portal.z;
  const py = terrainHeight(px, pz);
  portalGroup.position.set(px, py, pz);
  portalGroup.rotation.y = 0.9;

  // 石门本体：Gate.glb
  const portalGate = assets.instance('portal_gate', { tint: new THREE.Color(1.7, 1.65, 1.58) });
  const portalGateBox = new THREE.Box3().setFromObject(portalGate);
  portalGate.position.y = -portalGateBox.min.y - 0.15;
  portalGroup.add(portalGate);
  const portalGateMats = [];
  portalGate.traverse((o) => {
    if (!o.isMesh) return;
    o.material.emissive = new THREE.Color(0x24445f);
    o.material.emissiveIntensity = 0.3;
    portalGateMats.push(o.material);
  });

  const portalDiscMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uActive: { value: 0 }
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime, uActive;
      varying vec2 vUv;
      void main(){
        vec2 p = vUv - 0.5;
        float r = length(p) * 2.0;
        float a = atan(p.y, p.x);
        float swirl = sin(a * 5.0 + r * 16.0 - uTime * 2.2) * 0.5 + 0.5;
        float core = 1.0 - smoothstep(0.1, 1.0, r);
        vec3 c = mix(vec3(0.25, 0.55, 1.0), vec3(0.75, 0.55, 1.0), r);
        float alpha = core * (0.18 + swirl * 0.5) * uActive;
        gl_FragColor = vec4(c * (0.5 + swirl), alpha);
      }
    `
  });
  const portalDisc = new THREE.Mesh(new THREE.CircleGeometry(1.5, 48), portalDiscMat);
  portalDisc.position.y = 1.95;
  portalGroup.add(portalDisc);
  world.portalDiscMat = portalDiscMat;

  scene.add(portalGroup);

  const portalLabel = textPlane('星门', '献祭之后，星门才会开启', { w: 512, h: 220, worldW: 1.9, worldH: 0.72 });
  portalLabel.position.set(0, 4.45, 0.55);
  portalGroup.add(portalLabel);

  world.portal = {
    group: portalGroup,
    gate: portalGate,
    gateMats: portalGateMats,
    disc: portalDisc,
    active: false,
    position: new THREE.Vector3(px, py, pz),
    label: portalLabel
  };

  /* ---------------- 终章浮岛 ---------------- */
  const island = new THREE.Group();
  const ix = LAYOUT.island.x, iy = LAYOUT.island.y, iz = LAYOUT.island.z;
  island.position.set(ix, iy, iz);
  island.scale.setScalar(0.8);
  const plat = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.2, 0.7, 14), stoneMat);
  plat.position.y = -0.35;
  plat.receiveShadow = true;
  island.add(plat);
  const isleRing = new THREE.Mesh(
    new THREE.TorusGeometry(3.6, 0.06, 6, 64),
    new THREE.MeshStandardMaterial({ color: 0xb8d8ff, emissive: 0x6fa8ff, emissiveIntensity: 2.0 })
  );
  isleRing.rotation.x = Math.PI / 2;
  isleRing.position.y = 0.02;
  island.add(isleRing);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const col = assets.instance('statue_column', { scale: [0.4, 0.45, 0.4], tint: new THREE.Color(0.9, 0.92, 0.92) });
    col.position.set(Math.cos(a) * 2.9, 0, Math.sin(a) * 2.9);
    island.add(col);
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xffe9b0 })
    );
    orb.position.set(Math.cos(a) * 2.9, 1.35, Math.sin(a) * 2.9);
    island.add(orb);
    const oh = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowSprite(), color: 0xffd98a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    oh.position.copy(orb.position);
    oh.scale.setScalar(1.3);
    island.add(oh);
  }
  const isleGlow = new THREE.PointLight(0xa8d8ff, 20, 16, 2);
  isleGlow.position.y = 2;
  island.add(isleGlow);

  // 岛底柔光：远处看是发光的浮岛，而不是一块黑色飞碟
  const underGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowSprite(), color: 0x9fd8ff, transparent: true, opacity: 0.22,
    blending: THREE.AdditiveBlending, depthWrite: false
  }));
  underGlow.position.y = -1.4;
  underGlow.scale.set(9, 9, 1);
  underGlow.raycast = () => {};
  island.add(underGlow);

  // 浮岛底部坠着的岩石，避免看起来像一块平盘
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.25;
    const rk = assets.instance(pick(['rock_largeA', 'rock_largeB', 'rock_largeC']), {
      scale: rand(0.55, 1.0),
      tint: new THREE.Color(0.95, 0.95, 0.92)
    });
    rk.position.set(Math.cos(a) * rand(2.4, 3.5), rand(-1.6, -0.5), Math.sin(a) * rand(2.4, 3.5));
    rk.rotation.set(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28);
    island.add(rk);
  }
  scene.add(island);
  island.visible = false; // 献祭前不出现，避免变成天上的一块黑色浮盘
  world.island = { group: island, position: new THREE.Vector3(ix, iy, iz) };

  /* ---------------- 入口标识与蘑菇区装饰 ---------------- */
  const sign = new THREE.Group();
  const sx = 5.0, sz = 16.6;
  const sy = terrainHeight(sx, sz);
  sign.position.set(sx, sy, sz);
  sign.scale.setScalar(0.9);
  sign.rotation.y = -0.75;

  const postMat = new THREE.MeshStandardMaterial({ color: 0x3b2f27, roughness: 0.9 });
  for (const off of [-0.9, 0.9]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.2, 6), postMat);
    post.position.set(off, 1.1, 0);
    post.castShadow = true;
    sign.add(post);
  }
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 1.1, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x4a382b, roughness: 0.9 })
  );
  board.position.y = 1.9;
  board.castShadow = true;
  sign.add(board);
  const boardText = textPlane('森 境', '循微光而行', { w: 512, h: 256, worldW: 1.9, worldH: 0.95 });
  boardText.position.set(0, 1.9, 0.06);
  sign.add(boardText);
  scene.add(sign);

  // 入口处的装饰蘑菇（避开小径与出生点）
  const decoMushroomSpots = [
    [-13, 14], [-11, 8], [12, 6], [-15, 18], [11, 14]
  ];
  decoMushroomSpots.forEach(([x, z], i) => {
    const m = assets.instance(i % 2 ? 'mushroom_tanGroup' : 'mushroom_redGroup', {
      scale: rand(1.1, 1.8),
      tint: new THREE.Color(1.0, 0.95, 0.88),
      emissive: i % 2 ? 0x5fbf8a : 0xb07f5a,
      glow: 0.9
    });
    m.position.set(x, terrainHeight(x, z), z);
    m.rotation.y = rnd() * 6.28;
    scene.add(m);
  });

  /* ---------------- 薄雾 ---------------- */
  const mistTex = glowSprite('rgba(190,225,255,.22)', 'rgba(140,190,255,0)');
  const mists = [];
  for (let i = 0; i < 14; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: mistTex, transparent: true, opacity: 0.12, depthWrite: false,
      blending: THREE.AdditiveBlending, color: 0x9fc8ff
    }));
    const a = rnd() * Math.PI * 2;
    const r = 8 + rnd() * 34;
    sp.position.set(Math.cos(a) * r, 0.5 + rnd() * 0.8, Math.sin(a) * r - 14);
    sp.scale.set(rand(10, 22), rand(3, 6), 1);
    scene.add(sp);
    mists.push({ sprite: sp, speed: rand(0.03, 0.1), phase: rnd() * 6.28 });
  }

  /* ---------------- 更新 ---------------- */
  const clockUniform = { t: 0 };

  /* ---------------- 昼夜过渡 ---------------- */
  const DAY = {
    skyTop: new THREE.Color(0x5f9ecf),
    skyMid: new THREE.Color(0xa8cfe2),
    skyBottom: new THREE.Color(0xffe2b4),
    bg: new THREE.Color(0xbfd8e2),
    fog: new THREE.Color(0xc6dcc4),
    fogDensity: 0.0088,
    hemiSky: new THREE.Color(0xfff2d6),
    hemiGround: new THREE.Color(0x6d7c4e),
    hemiInt: 1.05,
    amb: new THREE.Color(0xffe9c6),
    ambInt: 0.4,
    sun: new THREE.Color(0xffd9a6),
    sunInt: 2.9,
    fill: new THREE.Color(0xbcd8e8),
    fillInt: 0.45,
    disc: new THREE.Color(0xfff4d6),
    glow: new THREE.Color(0xfff2ce),
    halo: new THREE.Color(0xffd9a0),
    haloOpacity: 0.14,
    skyBright: 1,
    waterSky: new THREE.Color(0xbcd9e4)
  };
  const NIGHT = {
    skyTop: new THREE.Color(0x0a1030),
    skyMid: new THREE.Color(0x1a2a52),
    skyBottom: new THREE.Color(0x3b4a72),
    bg: new THREE.Color(0x080d1e),
    fog: new THREE.Color(0x131c36),
    fogDensity: 0.0105,
    hemiSky: new THREE.Color(0x7d92cc),
    hemiGround: new THREE.Color(0x2a3247),
    hemiInt: 0.72,
    amb: new THREE.Color(0x6f86c2),
    ambInt: 0.52,
    sun: new THREE.Color(0xa8bcf0),
    sunInt: 1.35,
    fill: new THREE.Color(0x5b78b0),
    fillInt: 0.34,
    disc: new THREE.Color(0xe6efff),
    glow: new THREE.Color(0xcfe2ff),
    halo: new THREE.Color(0x9fc4ff),
    haloOpacity: 0.3,
    skyBright: 0.42,
    waterSky: new THREE.Color(0x27395c)
  };
  const mix = (a, b, k) => a + (b - a) * k;

  function applyNight(k) {
    world.night = k;
    const boost = world.boost;
    skyUniforms.uTop.value.copy(DAY.skyTop).lerp(NIGHT.skyTop, k);
    skyUniforms.uMid.value.copy(DAY.skyMid).lerp(NIGHT.skyMid, k);
    skyUniforms.uBottom.value.copy(DAY.skyBottom).lerp(NIGHT.skyBottom, k);
    skyUniforms.uBright.value = mix(DAY.skyBright, NIGHT.skyBright, k) * boost;
    scene.background.copy(DAY.bg).lerp(NIGHT.bg, k);
    scene.fog.color.copy(DAY.fog).lerp(NIGHT.fog, k);
    scene.fog.density = mix(DAY.fogDensity, NIGHT.fogDensity, k);
    hemi.color.copy(DAY.hemiSky).lerp(NIGHT.hemiSky, k);
    hemi.groundColor.copy(DAY.hemiGround).lerp(NIGHT.hemiGround, k);
    hemi.intensity = mix(DAY.hemiInt, NIGHT.hemiInt, k) * boost;
    amb.color.copy(DAY.amb).lerp(NIGHT.amb, k);
    amb.intensity = mix(DAY.ambInt, NIGHT.ambInt, k) * boost;
    moonLight.color.copy(DAY.sun).lerp(NIGHT.sun, k);
    world.lightInt = mix(DAY.sunInt, NIGHT.sunInt, k) * boost;
    fillLight.color.copy(DAY.fill).lerp(NIGHT.fill, k);
    fillLight.intensity = mix(DAY.fillInt, NIGHT.fillInt, k) * boost;
    moon.material.color.copy(DAY.disc).lerp(NIGHT.disc, k);
    moonGlow.material.color.copy(DAY.glow).lerp(NIGHT.glow, k);
    moonGlow.material.opacity = mix(0.9, 0.5, k);
    halo.material.color.copy(DAY.halo).lerp(NIGHT.halo, k);
    halo.material.opacity = mix(DAY.haloOpacity, NIGHT.haloOpacity, k);
    oceanUniforms.uSky.value.copy(DAY.waterSky).lerp(NIGHT.waterSky, k);
  }

  world.setNight = (v) => {
    world.nightTarget = clamp(v, 0, 1);
  };

  world.update = (dt, t) => {
    clockUniform.t = t;
    // 昼夜渐变：献祭成功后由白日过渡到夜晚
    const nd = world.nightTarget - world.night;
    if (nd !== 0) {
      world.night += Math.sign(nd) * Math.min(dt * 0.3, Math.abs(nd));
    }
    applyNight(world.night);
    if (world.particles) world.particles.fireflyNight = world.night;

    lake.update(t);
    puddle.update(t);
    oceanUniforms.uTime.value = t;

    // 湖面星屑反光轻微起伏
    const glintArr = glintGeo.attributes.position.array;
    for (let i = 0; i < glintData.length; i++) {
      const g = glintData[i];
      glintArr[i * 3 + 1] = LAYOUT.lake.waterY + 0.1 + Math.sin(t * g.speed * 1.5 + g.phase) * 0.04;
    }
    glintGeo.attributes.position.needsUpdate = true;
    glintMat.opacity = 0.55 + Math.sin(t * 1.2) * 0.22;
    world.stars.material.opacity = world.night * (0.5 + Math.sin(t * 0.9) * 0.1);
    world.stars.rotation.y = t * 0.004;
    portalDiscMat.uniforms.uTime.value = t;
    altarRune.rotation.y = t * 0.6;
    altarRune.position.y = 3.1 + Math.sin(t * 1.1) * 0.08;
    altarHalo.material.opacity = 0.45 + Math.sin(t * 1.4) * 0.12;

    // 星盘旋转
    if (!world.dial.solved) {
      dialRingGroup.rotation.y = world.dial.angle;
      pointer.getWorldPosition(world._tmpV || (world._tmpV = new THREE.Vector3()));
    }

    // 门开启动画
    if (world.gate.open && world.gate.openT < 1) {
      world.gate.openT = Math.min(1, world.gate.openT + dt * 0.55);
      const k = 1 - Math.pow(1 - world.gate.openT, 3);
      doorL.rotation.y = -k * 1.9;
      doorR.rotation.y = k * 1.9;
    }

    // 传送门
    if (world.portal.active) {
      portalDiscMat.uniforms.uActive.value = Math.min(1, portalDiscMat.uniforms.uActive.value + dt * 0.8);
      portalGateMats.forEach((m) => { m.emissiveIntensity = 0.9 + Math.sin(t * 2) * 0.2; });
      world.portalLight.intensity = 34 + Math.sin(t * 2) * 8;
    }

    // 祭坛符文
    if (world.altar.active) {
      world.altar.sockets.forEach((s, i) => {
        s.material.emissiveIntensity = 1.6 + Math.sin(t * 2 + i) * 0.5;
      });
    }

    // 薄雾漂移
    mists.forEach((m) => {
      m.sprite.position.x += Math.cos(m.phase + t * 0.05) * m.speed * dt * 6;
      m.sprite.position.z += Math.sin(m.phase + t * 0.04) * m.speed * dt * 6;
      m.sprite.material.opacity = 0.09 + Math.sin(t * 0.3 + m.phase) * 0.035;
    });

    // 主光轻微闪烁
    world.moonLight.intensity = (world.lightInt || 2.9) + Math.sin(t * 0.6) * 0.06;
  };

  world.activatePortal = () => {
    world.portal.active = true;
    portalDiscMat.uniforms.uActive.value = 0.01;
    portalGateMats.forEach((m) => { m.emissiveIntensity = 1.8; });
    world.portal.label.visible = false;
    if (world.island) world.island.group.visible = true; // 终章浮岛在星门开启后现身
  };

  world.openGate = () => {
    world.gate.open = true;
    world.gate.beacon.visible = true;
    world.dial.solved = true;
  };

  world.brighten = (v) => {
    world.boost = v;
  };

  return world;
}
