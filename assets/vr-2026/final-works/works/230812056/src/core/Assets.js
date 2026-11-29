import * as THREE from 'three';

/**
 * 模型资产加载与陈列
 * ---------------------------------------------------------------
 * assets/models/*.glb 是标准 glTF 2.0 二进制模型（由 tools/build-assets.mjs 烘焙）。
 * 这里实现一个零依赖的 GLB 解析器，把它转成 three.js 的 Group；
 * AssetViewer 则在「资产」面板里用独立的小渲染器把模型转着给人看。
 */
export const ASSET_BASE = './assets/models/';

// ---------- GLB 解析 ----------
const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NUM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function readAccessor(gltf, bin, index) {
  const acc = gltf.accessors[index];
  const view = gltf.bufferViews[acc.bufferView];
  const Arr = COMP[acc.componentType];
  const n = NUM[acc.type];
  const byteOffset = (view.byteOffset || 0) + (acc.byteOffset || 0);
  const arr = new Arr(bin.buffer, bin.byteOffset + byteOffset, acc.count * n);
  return { array: arr, count: acc.count, n, normalized: !!acc.normalized, componentType: acc.componentType };
}

/** ArrayBuffer(.glb) → THREE.Group */
export function parseGLB(buffer) {
  const dv = new DataView(buffer);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('不是 glb 文件');
  const version = dv.getUint32(4, true);
  if (version !== 2) throw new Error('glTF 版本不支持: ' + version);

  let json = null, bin = null, off = 12;
  while (off + 8 <= buffer.byteLength) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    const start = off + 8;
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, start, len)));
    else if (type === 0x004e4942) bin = new Uint8Array(buffer, start, len);
    off = start + len;
  }
  if (!json || !bin) throw new Error('glb 缺少 JSON / BIN 块');

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.82, metalness: 0.04,
    side: THREE.DoubleSide, flatShading: false
  });

  const geometries = (json.meshes || []).map((meshDef) => {
    const prim = meshDef.primitives[0];
    const pos = readAccessor(json, bin, prim.attributes.POSITION);
    const nor = prim.attributes.NORMAL !== undefined ? readAccessor(json, bin, prim.attributes.NORMAL) : null;
    const col = prim.attributes.COLOR_0 !== undefined ? readAccessor(json, bin, prim.attributes.COLOR_0) : null;
    const idx = prim.indices !== undefined ? readAccessor(json, bin, prim.indices) : null;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos.array), 3));
    if (nor) geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor.array), 3));
    if (col) geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col.array), 3));
    if (idx) geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx.array), 1));
    if (!nor) geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  });

  const group = new THREE.Group();
  group.name = json.scenes?.[json.scene || 0]?.name || 'glb';
  const made = new Array((json.nodes || []).length).fill(null);

  function makeNode(i) {
    if (made[i]) return made[i];
    const def = json.nodes[i];
    const node = new THREE.Group();
    node.name = def.name || `node${i}`;
    made[i] = node;

    if (def.translation) node.position.fromArray(def.translation);
    if (def.rotation) node.quaternion.fromArray(def.rotation);
    if (def.scale) node.scale.fromArray(def.scale);
    if (def.matrix) {
      const m = new THREE.Matrix4().fromArray(def.matrix);
      m.decompose(node.position, node.quaternion, node.scale);
    }
    if (def.mesh !== undefined && geometries[def.mesh]) {
      const m = new THREE.Mesh(geometries[def.mesh], mat);
      m.name = def.name || `mesh${i}`;
      m.castShadow = true;
      m.receiveShadow = true;
      node.add(m);
    }
    for (const c of def.children || []) node.add(makeNode(c));
    return node;
  }

  for (const root of json.scenes?.[json.scene || 0]?.nodes || []) group.add(makeNode(root));
  return group;
}

// ---------- 资产库 ----------
export class AssetLibrary {
  constructor(base = ASSET_BASE) {
    this.base = base;
    this.prototypes = new Map();
    this.models = [];
    this.errors = [];
    this.ready = false;
  }

  async init() {
    let manifest;
    try {
      const r = await fetch(`${this.base}manifest.json`, { cache: 'no-cache' });
      if (!r.ok) throw new Error(`manifest ${r.status}`);
      manifest = await r.json();
    } catch (e) {
      this.errors.push('清单读取失败：' + e.message);
      return this;
    }
    this.models = manifest.models || [];

    await Promise.all(this.models.map(async (m) => {
      try {
        const r = await fetch(`${this.base}${m.file}`, { cache: 'no-cache' });
        if (!r.ok) throw new Error(`${m.file} ${r.status}`);
        const g = parseGLB(await r.arrayBuffer());
        g.userData.info = m;
        this.prototypes.set(m.id, g);
      } catch (e) {
        this.errors.push(`${m.file}: ${e.message}`);
      }
    }));

    this.ready = true;
    return this;
  }

  get(id) { return this.prototypes.get(id) || null; }

  /** 克隆一个实例（共享几何/材质，安全） */
  spawn(id, opts = {}) {
    const proto = this.get(id);
    if (!proto) return new THREE.Group();
    const g = proto.clone(true);
    g.name = `asset:${id}`;
    if (opts.scale !== undefined) g.scale.setScalar(opts.scale);
    else g.scale.setScalar(this.models.find((m) => m.id === id)?.scale ?? 1);
    if (opts.position) g.position.set(...opts.position);
    if (opts.rotation) g.rotation.set(...opts.rotation);
    g.userData.assetId = id;
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }

  findChild(group, name) {
    let hit = null;
    // glTF 的 node 与它内部的 mesh 同名，这里只要 Mesh
    group.traverse((o) => { if (!hit && o.isMesh && o.name === name) hit = o; });
    return hit;
  }

  /** 统计 */
  get stats() {
    return {
      loaded: this.prototypes.size,
      total: this.models.length,
      triangles: this.models.reduce((s, m) => s + m.triangles, 0),
      errors: this.errors.slice()
    };
  }
}

// ---------- 面板里的 3D 模型预览 ----------
export class AssetViewer {
  constructor(canvas, library) {
    this.canvas = canvas;
    this.lib = library;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    this.camera.position.set(0, 1.0, 3.4);
    this.camera.lookAt(0, 0.45, 0);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x9a8a70, 2.0));
    const key = new THREE.DirectionalLight(0xfff0d8, 2.4);
    key.position.set(2, 4, 3);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x9fc0d8, 0.9);
    fill.position.set(-3, 1, -2);
    this.scene.add(fill);

    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);
    this.current = null;
    this.id = null;
    this.spin = true;
    this.angle = 0;
    this.dist = 3.4;
    this.running = false;
    this._raf = 0;

    this._bindDrag();
  }

  _bindDrag() {
    let dragging = false, lx = 0;
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      dragging = true; lx = e.clientX; this.spin = false;
      c.setPointerCapture?.(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      this.angle += (e.clientX - lx) * 0.012;
      lx = e.clientX;
    });
    c.addEventListener('pointerup', () => { dragging = false; });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.dist = THREE.MathUtils.clamp(this.dist + Math.sign(e.deltaY) * 0.28, 1.6, 6.5);
    }, { passive: false });
  }

  show(id) {
    if (this.current) this.pivot.remove(this.current);
    const info = this.lib.models.find((m) => m.id === id) || this.lib.models[0];
    if (!info) return;
    this.id = id;
    const g = this.lib.spawn(id);
    const box = new THREE.Box3().setFromObject(g);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const k = 1.5 / Math.max(size.x, size.y, size.z, 0.001);
    g.scale.multiplyScalar(k);
    g.position.set(-center.x * k, -box.min.y * k, -center.z * k);
    this.pivot.add(g);
    this.current = g;
    this.angle = 0.4;
    this.dist = 3.4;
  }

  start() {
    if (this.running) return;
    this.running = true;
    const tick = () => {
      if (!this.running) return;
      this._raf = requestAnimationFrame(tick);
      const r = this.canvas.getBoundingClientRect();
      if (r.width && r.height) {
        const w = Math.round(r.width), h = Math.round(r.height);
        if (this.canvas.width !== w || this.canvas.height !== h) {
          this.renderer.setSize(w, h, false);
          this.camera.aspect = w / h;
          this.camera.updateProjectionMatrix();
        }
      }
      if (this.spin) this.angle += 0.006;
      this.pivot.rotation.y = this.angle;
      this.camera.position.set(0, 1.0, this.dist);
      this.camera.lookAt(0, 0.62, 0);
      this.renderer.render(this.scene, this.camera);
    };
    this._raf = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this._raf);
  }
}
