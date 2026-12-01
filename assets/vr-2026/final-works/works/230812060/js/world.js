/**
 * world.js — 场景装载、灯光雾态、碰撞体、传送门与标签
 * 8 个 GLB 场景均来自 Blender 工程「夜叩门 · 旧宅回魂」，1 单位 = 1 米。
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SCENES, PORTALS, EYE_HEIGHT } from './config.js?v=20261116h';

/* ---------- 通用贴图工具 ---------- */

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function makeTextTexture(text, opts = {}) {
  const {
    width = 512, height = 256, font = '600 44px "Microsoft YaHei", "PingFang SC", sans-serif',
    color = '#e8e2d3', bg = 'rgba(6,8,9,0.72)', border = 'rgba(201,160,90,0.55)',
    padding = 26, lineHeight = 1.32, align = 'center'
  } = opts;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);

  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
  }
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, width - 3, height - 3);
  }

  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';

  const sizeMatch = /(\d+(?:\.\d+)?)px/.exec(font);
  const fontSize = sizeMatch ? parseFloat(sizeMatch[1]) : 32;

  const lines = String(text).split('\n');
  const total = lines.length * fontSize * lineHeight;
  let y = height / 2 - total / 2 + fontSize * lineHeight / 2;
  for (const line of lines) {
    ctx.fillText(line, align === 'center' ? width / 2 : padding, y);
    y += fontSize * lineHeight;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** 生成一块始终朝向某方向的文字牌。 */
export function makeSign(text, { width = 1.2, height = 0.6, ...rest } = {}) {
  const tex = makeTextTexture(text, rest);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  return mesh;
}

/* ---------- 环境贴图 ---------- */

function buildEnvironment(renderer) {
  const canvas = makeCanvas(1024, 512);
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, '#0a1218');
  g.addColorStop(0.42, '#1b2a33');
  g.addColorStop(0.55, '#3a3128');
  g.addColorStop(0.75, '#171310');
  g.addColorStop(1.0, '#08090a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);

  // 一点暖色窗光，给金属一点反射层次
  const warm = ctx.createRadialGradient(700, 250, 10, 700, 250, 320);
  warm.addColorStop(0, 'rgba(220,150,90,0.55)');
  warm.addColorStop(1, 'rgba(220,150,90,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, 1024, 512);

  const cool = ctx.createRadialGradient(260, 210, 10, 260, 210, 260);
  cool.addColorStop(0, 'rgba(90,200,180,0.35)');
  cool.addColorStop(1, 'rgba(90,200,180,0)');
  ctx.fillStyle = cool;
  ctx.fillRect(0, 0, 1024, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromEquirectangular(tex);
  tex.dispose();
  pmrem.dispose();
  return rt.texture;
}

/* ---------- 场景管理器 ---------- */

export class World {
  constructor(renderer, scene, physics) {
    this.renderer = renderer;
    this.scene = scene;
    this.physics = physics;

    this.loader = new GLTFLoader();
    this.scenes = new Map();   // id -> { group, cfg, data }
    this.portals = new Map();  // id -> portal object
    this.current = null;
    this.currentId = null;
    this.root = new THREE.Group();
    this.root.name = 'WORLD_ROOT';
    scene.add(this.root);

    this.envMap = buildEnvironment(renderer);
    scene.environment = this.envMap;
    scene.environmentIntensity = 0.55;

    this._fadeCb = null;
    this.colliderDebug = new THREE.Group();
  }

  async load(onProgress = () => {}) {
    let done = 0;
    const total = SCENES.length;

    for (const cfg of SCENES) {
      const gltf = await this.loader.loadAsync(`./assets/models/${cfg.file}`);
      const group = new THREE.Group();
      group.name = `SCENE_${cfg.id}`;
      group.add(gltf.scene);

      // 落地：把场景最低点对齐 y = 0
      group.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(gltf.scene);
      const shift = -box.min.y;
      gltf.scene.position.y += shift;

      group.visible = false;
      // 注意：这里不挂到场景图，activate() 时再挂当前场景
      // （8 个场景同时挂在图里会带来无谓的遍历开销）

      gltf.scene.traverse((o) => {
        o.userData.__orig = {
          p: o.position.clone(),
          q: o.quaternion.clone(),
          s: o.scale.clone(),
          visible: o.visible
        };
        if (o.isMesh) {
          o.castShadow = false;
          o.receiveShadow = false;
          o.frustumCulled = true;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) {
            if (!m) continue;
            m.envMapIntensity = m.metalness > 0.6 ? 1.35 : 0.55;
            if (m.metalness > 0.9 && m.roughness < 0.2) {
              // 回魂镜：暗场里纯镜面会反射成死黑，给一点自发光托底
              m.emissive = new THREE.Color(0x123a36);
              m.emissiveIntensity = 0.55;
            }
          }
        }
      });

      const lights = this._addLights(cfg);
      this._tuneScene(cfg, gltf.scene);
      this.scenes.set(cfg.id, { group, cfg, lights, box, shift, gltf, index: this._buildIndex(gltf.scene) });
      done++;
      onProgress(done / total, `装载场景 ${cfg.name}`);
    }

    // 传送门
    for (const p of PORTALS) this._createPortal(p);
  }

  /** 针对个别场景做材质微调（GLB 内材质是共享的，这里克隆后单独加自发光）。 */
  _tuneScene(cfg, root) {
    if (cfg.id !== '08') return;
    root.traverse((o) => {
      if (!o.isMesh) return;
      if (/浮符_纸/.test(o.name)) {
        o.material = o.material.clone();
        o.material.emissive = new THREE.Color(0x3a2a12);
        o.material.emissiveIntensity = 0.9;
        o.material.side = THREE.DoubleSide;
      } else if (/灵界_记忆碎片/.test(o.name)) {
        o.material = o.material.clone();
        o.material.emissive = new THREE.Color(0x1f4a44);
        o.material.emissiveIntensity = 0.85;
      } else if (/阿棠_/.test(o.name)) {
        o.material = o.material.clone();
        o.material.emissive = new THREE.Color(0x63e8cc);
        o.material.emissiveIntensity = 0.45;
      }
    });
  }

  _addLights(cfg) {
    const g = new THREE.Group();
    g.name = `LIGHTS_${cfg.id}`;
    for (const l of cfg.lights) {
      let light;
      if (l.type === 'ambient') light = new THREE.AmbientLight(l.color, l.intensity);
      else if (l.type === 'hemi') light = new THREE.HemisphereLight(l.sky, l.ground, l.intensity);
      else if (l.type === 'point') {
        light = new THREE.PointLight(l.color, l.intensity, l.distance || 12, 2);
        light.position.set(l.pos[0], l.pos[1], l.pos[2]);
      } else if (l.type === 'dir') {
        light = new THREE.DirectionalLight(l.color, l.intensity);
        light.position.set(l.pos[0], l.pos[1], l.pos[2]);
        light.target.position.set(0, 1, 0);
        g.add(light.target);
      }
      if (light) g.add(light);
    }
    g.visible = false;
    return g;
  }

  _createPortal(p) {
    const cfg = SCENES.find((s) => s.id === p.scene);
    if (!cfg) return;
    const g = new THREE.Group();
    g.name = `PORTAL_${p.scene}_${p.to}`;
    g.position.set(p.at[0], 1.30, p.at[1]);
    g.rotation.y = p.yaw || 0;

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.52, 0.028, 8, 40),
      new THREE.MeshBasicMaterial({ color: 0xc9a05a, transparent: true, opacity: 0.55, toneMapped: false })
    );
    g.add(ring);

    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(0.50, 32),
      new THREE.MeshBasicMaterial({ color: 0xc9a05a, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })
    );
    g.add(disc);

    const label = makeSign(p.label, {
      width: 1.42, height: 0.40,
      font: '600 46px "Microsoft YaHei", sans-serif',
      color: '#f4ecda',
      bg: 'rgba(6,8,9,0.82)',
      border: 'rgba(201,160,90,0.7)'
    });
    label.position.set(0, 0.70, 0);
    g.add(label);

    const light = new THREE.PointLight(0xc9a05a, 1.6, 3.2, 2);
    g.add(light);

    this.root.add(g);
    g.visible = false;
    this.portals.set(g.name, { group: g, def: p, ring, disc, label, light, enabled: true });
    // 先挂上再摘掉，保证子节点材质 / 光照能正确初始化；activate() 负责管理归属
    this.root.remove(g);

    // 传送点同时注册为可交互热点，交给 interactions 处理
    g.userData.portalKey = g.name;
    return g;
  }

  /** 切换场景（不做淡入淡出，由 main 控制）。 */
  activate(id) {
    if (this.currentId === id) return this.current;
    const rec = this.scenes.get(id);
    if (!rec) return null;

    for (const [sid, s] of this.scenes) {
      const on = sid === id;
      s.group.visible = on;
      s.lights.visible = on;
      // 性能优化：非当前场景直接从场景图摘除。
      // 只置 visible=false 仍会被 updateMatrixWorld 遍历（force 会向下穿透），
      // 摘除后整棵子树（~200 个节点）不再参与遍历，也不再被 render 收集。
      if (on) {
        if (s.group.parent !== this.root) this.root.add(s.group);
        if (s.lights.parent !== this.root) this.root.add(s.lights);
        s.group.updateMatrixWorld(true);
      } else {
        if (s.group.parent) s.group.parent.remove(s.group);
        if (s.lights.parent) s.lights.parent.remove(s.lights);
      }
    }
    for (const [, p] of this.portals) {
      const on = p.def.scene === id;
      p.group.visible = on;
      if (on) {
        if (p.group.parent !== this.root) this.root.add(p.group);
        p.group.updateMatrixWorld(true);
      } else if (p.group.parent) p.group.parent.remove(p.group);
    }

    this.current = rec;
    this.currentId = id;

    const cfg = rec.cfg;
    this.scene.fog = new THREE.FogExp2(cfg.fog.color, cfg.fog.density);
    this.scene.background = new THREE.Color(cfg.fog.color).multiplyScalar(0.55);

    this._rebuildColliders(rec);
    return rec;
  }

  _rebuildColliders(rec) {
    this.physics.clearStatics();
    const box = new THREE.Box3();
    let added = 0;

    rec.group.updateWorldMatrix(true, true);
    rec.group.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      if (/PROP_|道具_|钥匙|符咒|遗像|灵位|字|text/i.test(o.name)) return;

      box.setFromObject(o);
      if (!isFinite(box.min.x)) return;
      const size = box.getSize(new THREE.Vector3());
      if (size.y < 0.9) return;                  // 只拦「高」的构件
      const thin = Math.min(size.x, size.z);
      if (thin > 1.1) return;                    // 太厚的当家具，不拦
      if (size.x * size.z > 26) return;          // 大地面/大平台不拦
      const c = box.getCenter(new THREE.Vector3());
      const half = size.clone().multiplyScalar(0.5);
      this.physics.addStaticBox(c, half);
      added++;
    });

    // 地板
    const b = rec.box;
    const floorHalf = new THREE.Vector3(
      Math.max(4, (b.max.x - b.min.x) / 2 + 1),
      0.1,
      Math.max(4, (b.max.z - b.min.z) / 2 + 1)
    );
    this.physics.addStaticBox(new THREE.Vector3((b.min.x + b.max.x) / 2, -0.1, (b.min.z + b.max.z) / 2), floorHalf);
    this.colliderCount = added;
  }

  /** 名字归一化：glTF 导出会给重名对象加 .001，three 又会在加载时去掉点号。 */
  static normName(n) {
    return String(n || '')
      .replace(/[.\s]/g, '')
      .replace(/(\d+)$/, '');
  }

  _buildIndex(root) {
    const map = new Map();
    root.traverse((o) => {
      if (!o.name || o.name === 'BEACON') return;
      const key = World.normName(o.name);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(o);
    });
    return map;
  }

  /** 在当前场景里按名字找节点（自动兼容 .001 / 001 后缀与点号被删）。 */
  find(name) {
    if (!this.current) return null;
    const direct = this.current.group.getObjectByName(name);
    if (direct) return direct;
    const idx = this.current.index;
    if (!idx) return null;
    const key = World.normName(name);
    const list = idx.get(key);
    if (!list || !list.length) return null;
    // 优先返回带子节点的（组），否则第一个
    const withChild = list.find((o) => o.children && o.children.length);
    return withChild || list[0];
  }

  findSome(names) {
    for (const n of names) {
      const o = this.find(n);
      if (o) return o;
    }
    return null;
  }

  /** 世界坐标下的物件中心与尺寸。 */
  measure(obj) {
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    return { box, size, center };
  }

  /** 复位所有场景节点的位姿（重开一局时用）。 */
  resetScenes() {
    for (const [, rec] of this.scenes) {
      rec.group.traverse((o) => {
        const o0 = o.userData.__orig;
        if (!o0) return;
        o.position.copy(o0.p);
        o.quaternion.copy(o0.q);
        o.scale.copy(o0.s);
        o.visible = o0.visible;
      });
    }
    this.physics.clearStatics();
  }

  setPortalEnabled(key, on) {
    const p = this.portals.get(key);
    if (!p) return;
    p.enabled = on;
    p.ring.material.color.set(on ? 0xc9a05a : 0x5a5a5a);
    p.ring.material.opacity = on ? 0.55 : 0.7;
    if (p.disc) p.disc.material.color.set(on ? 0xc9a05a : 0x333333);
    p.light.color.set(on ? 0xc9a05a : 0x333333);
    if (p.label) p.label.material.opacity = on ? 1 : 0.55;
  }

  portalAt(sceneId, toScene) {
    for (const [key, p] of this.portals) {
      if (p.def.scene === sceneId && (toScene == null || p.def.to === toScene)) return { key, ...p };
    }
    return null;
  }

  update(dt, t) {
    for (const [, p] of this.portals) {
      if (!p.group.visible) continue;
      const s = 1 + Math.sin(t * 1.8) * 0.035;
      p.ring.scale.setScalar(s);
      p.ring.rotation.z = t * 0.25;
      p.light.intensity = (p.enabled ? 1.6 : 0.4) + Math.sin(t * 2.2) * 0.35;
      // 标签始终朝向玩家
      if (this._cam) p.label.lookAt(this._cam.getWorldPosition(new THREE.Vector3()).setY(p.label.getWorldPosition(new THREE.Vector3()).y));
    }
  }

  setCamera(cam) { this._cam = cam; }
}
