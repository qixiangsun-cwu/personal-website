import * as THREE from 'three';
import { HOUSE } from '../config.js';
import { rand, rng, damp } from '../core/utils.js';

const PI2 = Math.PI / 2;

/**
 * 木屋：三间房。
 *   客厅（右半间，前门进来就是）
 *   厨房（左前半，灶台 / 案板 / 水缸）
 *   卧室（左后半，床 / 衣柜 / 床头灯）
 *
 * 房间之间是带门框的门洞，点门（或按 E）可以直接过去，
 * 也可以自己走过去——两条路都通。
 */
export class House {
  constructor(scene, player, app = null) {
    this.player = player;
    this.app = app;
    this.group = new THREE.Group();
    scene.add(this.group);

    this.h = HOUSE;
    this.lights = [];
    this._t = 0;
    this.doors = [];
    this.hitMeshes = [];

    this.mat = {
      wall: new THREE.MeshStandardMaterial({ color: 0xd9cdb5, roughness: 0.94 }),
      wallIn: new THREE.MeshStandardMaterial({ color: 0xe4d8bf, roughness: 0.95 }),
      beam: new THREE.MeshStandardMaterial({ color: 0x6d5a46, roughness: 0.9 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x8e7a60, roughness: 0.86 }),
      woodDark: new THREE.MeshStandardMaterial({ color: 0x5c4c3c, roughness: 0.9 }),
      woodWarm: new THREE.MeshStandardMaterial({ color: 0x9b7b55, roughness: 0.88 }),
      roof: new THREE.MeshStandardMaterial({ color: 0x6b5c4a, roughness: 0.9 }),
      iron: new THREE.MeshStandardMaterial({ color: 0x2c2c2e, roughness: 0.55, metalness: 0.5 }),
      stone: new THREE.MeshStandardMaterial({ color: 0x8b8478, roughness: 0.96 }),
      cloth: new THREE.MeshStandardMaterial({ color: 0xb8a58c, roughness: 0.95 }),
      cloth2: new THREE.MeshStandardMaterial({ color: 0x8fa0a4, roughness: 0.95 }),
      cloth3: new THREE.MeshStandardMaterial({ color: 0xc9a88c, roughness: 0.96 }),
      paper: new THREE.MeshStandardMaterial({ color: 0xefe6d2, roughness: 0.92 })
    };

    this._shell();
    this._floors();
    this._innerWalls();
    this._roof();
    this._openDoor();
    this._porch();
    this._kitchen();
    this._bedroom();
    this._living();
    this._decor();
    this._interiorExtras();
    this._lights();
    this._buildDoors();

    this._registerSolids();
    this._applyLightState();
  }

  // ---------- 基础几何 ----------
  _add(mesh, cast = true) {
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  _box(w, h, d, mat, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    return this._add(m);
  }

  /** 沿 X 方向的一面墙（法线朝 ±Z），可留门窗洞 */
  _wallZ(zc, x0, x1, holes = [], mat = this.mat.wallIn) {
    const H = this.h;
    const bottom = H.floor;
    const top = H.floor + H.height;
    const t = H.wall;

    const seg = (a, b, y0, y1) => {
      if (b - a < 0.005 || y1 - y0 < 0.005) return;
      const m = new THREE.Mesh(new THREE.BoxGeometry(b - a, y1 - y0, t), mat);
      m.position.set((a + b) / 2, (y0 + y1) / 2, zc);
      this._add(m);
    };

    const hs = [...holes].sort((a, b) => a.x0 - b.x0);
    let cursor = x0;
    for (const h of hs) {
      seg(cursor, h.x0, bottom, top);
      seg(h.x0, h.x1, bottom, h.y0);
      seg(h.x0, h.x1, h.y1, top);
      cursor = h.x1;
    }
    seg(cursor, x1, bottom, top);

    for (const h of hs) if (h.win) this._frameZ(zc, h.x0, h.x1, h.y0, h.y1);
  }

  /** 沿 Z 方向的一面墙（法线朝 ±X），可留门窗洞 */
  _wallX(xc, z0, z1, holes = [], mat = this.mat.wallIn, t = this.h.wall) {
    const H = this.h;
    const bottom = H.floor;
    const top = H.floor + H.height;

    const seg = (a, b, y0, y1) => {
      if (b - a < 0.005 || y1 - y0 < 0.005) return;
      const m = new THREE.Mesh(new THREE.BoxGeometry(t, y1 - y0, b - a), mat);
      m.position.set(xc, (y0 + y1) / 2, (a + b) / 2);
      this._add(m);
    };

    const hs = [...holes].sort((a, b) => a.z0 - b.z0);
    let cursor = z0;
    for (const h of hs) {
      seg(cursor, h.z0, bottom, top);
      seg(h.z0, h.z1, bottom, h.y0);
      seg(h.z0, h.z1, h.y1, top);
      cursor = h.z1;
    }
    seg(cursor, z1, bottom, top);

    for (const h of hs) if (h.win) this._frameX(xc, h.z0, h.z1, h.y0, h.y1, t);
  }

  _frameZ(zc, x0, x1, y0, y1) {
    const fw = 0.055;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const w = x1 - x0;
    const h = y1 - y0;
    const zf = zc + this.h.wall / 2 + 0.01;

    for (const y of [y0, y1]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, fw * 2, 0.1), this.mat.beam);
      bar.position.set(cx, y, zf);
      this.group.add(bar);
    }
    for (const x of [x0, x1, cx]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(fw, h + 0.02, 0.1), this.mat.beam);
      bar.position.set(x, cy, zf);
      this.group.add(bar);
    }
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.glassMat);
    glass.position.set(cx, cy, zc);
    this.group.add(glass);

    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.06, 0.2), this.mat.wood);
    sill.position.set(cx, y0 - 0.04, zf + 0.02);
    this.group.add(sill);
  }

  _frameX(xc, z0, z1, y0, y1, t) {
    const fw = 0.055;
    const cz = (z0 + z1) / 2;
    const cy = (y0 + y1) / 2;
    const w = z1 - z0;
    const h = y1 - y0;
    const xf = xc + t / 2 + 0.01;

    for (const y of [y0, y1]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, fw * 2, w + 0.14), this.mat.beam);
      bar.position.set(xf, y, cz);
      this.group.add(bar);
    }
    for (const z of [z0, z1, cz]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, h + 0.02, fw), this.mat.beam);
      bar.position.set(xf, cy, z);
      this.group.add(bar);
    }
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.glassMat);
    glass.rotation.y = PI2;
    glass.position.set(xc, cy, cz);
    this.group.add(glass);

    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, w + 0.24), this.mat.wood);
    sill.position.set(xf + 0.02, y0 - 0.04, cz);
    this.group.add(sill);
  }

  // ---------- 外壳 ----------
  _shell() {
    const H = this.h;
    const { x, z, w, d, wall, floor, height } = H;
    const innerX0 = x - w / 2 + wall;
    const innerX1 = x + w / 2 - wall;
    const innerZ0 = z - d / 2 + wall;
    const innerZ1 = z + d / 2 - wall;

    // 玻璃材质（外墙窗共用）
    this.glassMat = new THREE.MeshStandardMaterial({
      color: 0xcfe2e6, transparent: true, opacity: 0.22,
      roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide
    });

    // 地基
    this._box(w + 0.32, 0.66, d + 0.32, this.mat.stone, x, floor - 0.38, z);

    // 后墙 / 左右墙
    this._wallZ(z - d / 2 + wall / 2, x - w / 2, x + w / 2, [
      { x0: x - 4.3, x1: x - 2.9, y0: floor + 1.15, y1: floor + 2.0, win: true }
    ], this.mat.wall);

    this._wallX(x - w / 2 + wall / 2, z - d / 2, z + d / 2, [
      // 卧室窗
      { z0: z - 3.5, z1: z - 2.2, y0: floor + 1.05, y1: floor + 1.95, win: true },
      // 厨房窗
      { z0: z + 1.5, z1: z + 2.8, y0: floor + 1.05, y1: floor + 1.95, win: true }
    ], this.mat.wall);

    this._wallX(x + w / 2 - wall / 2, z - d / 2, z + d / 2, [
      { z0: z - 2.6, z1: z - 1.2, y0: floor + 1.05, y1: floor + 2.0, win: true }
    ], this.mat.wall);

    // 前墙：门洞 + 客厅窗
    const zf = z + d / 2 - wall / 2;
    const dx = H.door.x;
    const dw = H.door.width;
    this._wallZ(zf, x - w / 2, x + w / 2, [
      { x0: dx - dw / 2, x1: dx + dw / 2, y0: floor, y1: floor + H.door.height },
      { x0: x + 3.0, x1: x + 4.6, y0: floor + 1.05, y1: floor + 2.0, win: true }
    ], this.mat.wall);

    // 天花板
    this._box(w, 0.08, d, this.mat.woodDark, x, floor + height + 0.04, z);
    for (let i = -3; i <= 3; i++) {
      this._box(w - 0.1, 0.1, 0.12, this.mat.beam, x, floor + height - 0.02, z + i * 1.05);
    }

    // 墙角护板
    for (const [px, pz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      this._box(0.13, height, 0.13, this.mat.beam,
        x + px * (w / 2 - 0.07), floor + height / 2, z + pz * (d / 2 - 0.07));
    }

    // 门口脚垫
    const mat = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.66),
      new THREE.MeshStandardMaterial({ color: 0x8a7358, roughness: 1 })
    );
    mat.rotation.x = -PI2;
    mat.position.set(dx, floor + 0.012, innerZ1 - 0.55);
    this.group.add(mat);

    void innerX0; void innerX1; void innerZ0;
  }

  /** 三间房的地板各铺一层薄板，木色略不同，进门就能分出来 */
  _floors() {
    const H = this.h;
    const { x, z, w, d, wall, floor } = H;
    const sx = H.splitX;
    const sz = H.splitZ;
    const ix0 = x - w / 2 + wall;
    const ix1 = x + w / 2 - wall;
    const iz0 = z - d / 2 + wall;
    const iz1 = z + d / 2 - wall;

    const tile = (x0, x1, z0, z1, color) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(x1 - x0, z1 - z0),
        new THREE.MeshStandardMaterial({ color, roughness: 0.92 })
      );
      m.rotation.x = -PI2;
      m.position.set((x0 + x1) / 2, floor + 0.008, (z0 + z1) / 2);
      m.receiveShadow = true;
      this.group.add(m);
    };

    tile(ix0, sx - H.partition / 2, iz0, sz - H.partition / 2, 0x9a8768);  // 卧室
    tile(ix0, sx - H.partition / 2, sz + H.partition / 2, iz1, 0x8b7a5f);  // 厨房
    tile(sx + H.partition / 2, ix1, iz0, iz1, 0x93805f);                    // 客厅

    // 地板缝（细木条）
    for (let i = 0; i < 9; i++) {
      const zz = iz0 + 0.5 + i * 0.82;
      const line = new THREE.Mesh(
        new THREE.PlaneGeometry(ix1 - ix0, 0.014),
        new THREE.MeshBasicMaterial({ color: 0x5c4a35, transparent: true, opacity: 0.22 })
      );
      line.rotation.x = -PI2;
      line.position.set((ix0 + ix1) / 2, floor + 0.012, zz);
      this.group.add(line);
    }
  }

  _innerWalls() {
    const H = this.h;
    const { x, z, w, d, wall, floor } = H;
    const ix0 = x - w / 2 + wall;
    const ix1 = x + w / 2 - wall;
    const iz0 = z - d / 2 + wall;
    const iz1 = z + d / 2 - wall;
    const sx = H.splitX;
    const sz = H.splitZ;
    const p = H.partition;
    const rd = H.roomDoor;
    const dh = rd.height;

    // 客厅 ↔ 厨房 / 卧室 的隔墙
    this._wallX(sx, iz0, iz1, [
      { z0: rd.bedroomZ - rd.width / 2, z1: rd.bedroomZ + rd.width / 2, y0: floor, y1: floor + dh },
      { z0: rd.kitchenZ - rd.width / 2, z1: rd.kitchenZ + rd.width / 2, y0: floor, y1: floor + dh }
    ], this.mat.wallIn, p);

    // 厨房 ↔ 卧室 的隔墙（整面，无门）
    this._wallZ(sz, ix0, sx - p / 2, [], this.mat.wallIn);

    // 两个门洞的框 + 门槛
    for (const dz of [rd.bedroomZ, rd.kitchenZ]) {
      this._doorTrim(sx, dz, p, rd.width, dh, 'x');
    }

    void ix1;
  }

  /** 门洞木框（内墙两侧各一条） */
  _doorTrim(at, center, thickness, width, height, axis) {
    const floor = this.h.floor;
    const top = floor + height;
    const w = 0.09;

    if (axis === 'x') {
      for (const s of [-1, 1]) {
        const x = at + s * (thickness / 2 + 0.018);
        const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, height + 0.04, w), this.mat.beam);
        l.position.set(x, floor + height / 2, center - width / 2 - w / 2);
        this.group.add(l);
        const r = l.clone();
        r.position.z = center + width / 2 + w / 2;
        this.group.add(r);
        const t = new THREE.Mesh(new THREE.BoxGeometry(0.05, w, width + w * 2), this.mat.beam);
        t.position.set(x, top + 0.02, center);
        this.group.add(t);
      }
      const sill = new THREE.Mesh(new THREE.BoxGeometry(thickness + 0.16, 0.05, width + 0.1), this.mat.woodDark);
      sill.position.set(at, floor + 0.015, center);
      this.group.add(sill);
    } else {
      for (const s of [-1, 1]) {
        const zz = at + s * (thickness / 2 + 0.018);
        const l = new THREE.Mesh(new THREE.BoxGeometry(w, height + 0.04, 0.05), this.mat.beam);
        l.position.set(center - width / 2 - w / 2, floor + height / 2, zz);
        this.group.add(l);
        const r = l.clone();
        r.position.x = center + width / 2 + w / 2;
        this.group.add(r);
        const t = new THREE.Mesh(new THREE.BoxGeometry(width + w * 2, w, 0.05), this.mat.beam);
        t.position.set(center, top + 0.02, zz);
        this.group.add(t);
      }
      const sill = new THREE.Mesh(new THREE.BoxGeometry(width + 0.1, 0.05, thickness + 0.16), this.mat.woodDark);
      sill.position.set(center, floor + 0.015, at);
      this.group.add(sill);
    }
  }

  _roof() {
    const { x, z, w, d, floor, height } = this.h;
    const top = floor + height;
    const slope = 0.384;
    const half = w / 2 + 0.32;
    const len = half / Math.cos(slope);

    for (const s of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, d + 0.78), this.mat.roof);
      panel.position.set(x + s * half / 2, top + 0.12 + Math.tan(slope) * half / 2, z);
      panel.rotation.z = -s * slope;
      panel.castShadow = true;
      panel.receiveShadow = true;
      this.group.add(panel);
    }
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, d + 0.84), this.mat.beam);
    ridge.position.set(x, top + 0.1 + Math.tan(slope) * half, z);
    this.group.add(ridge);

    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, 0);
    shape.lineTo(w / 2, 0);
    shape.lineTo(0, Math.tan(slope) * half);
    shape.closePath();
    const gableGeo = new THREE.ShapeGeometry(shape);
    for (const s of [-1, 1]) {
      const g = new THREE.Mesh(gableGeo, this.mat.wall);
      g.position.set(x, top, z + s * (d / 2 - 0.01));
      if (s < 0) g.rotation.y = Math.PI;
      g.castShadow = true;
      this.group.add(g);
    }

    // 烟囱
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.4, 0.42), this.mat.stone);
    chim.position.set(x - 3.4, top + 1.9, z + 1.1);
    chim.castShadow = true;
    this.group.add(chim);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.1, 0.56), this.mat.stone);
    cap.position.set(x - 3.4, top + 3.12, z + 1.1);
    this.group.add(cap);
  }

  _openDoor() {
    const { x, z, d, floor, door } = this.h;
    const hinge = new THREE.Group();
    hinge.position.set(door.x - door.width / 2, floor, z + d / 2 - 0.12);
    hinge.rotation.y = 1.78;

    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(door.width - 0.04, door.height - 0.03, 0.05),
      this.mat.woodDark
    );
    panel.position.set((door.width - 0.04) / 2, (door.height - 0.03) / 2, 0);
    panel.castShadow = true;
    hinge.add(panel);

    for (const yy of [0.5, 1.1, 1.7]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(door.width - 0.1, 0.1, 0.02), this.mat.wood);
      b.position.set((door.width - 0.04) / 2, yy, 0.04);
      hinge.add(b);
    }
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), this.mat.iron);
    knob.position.set(door.width - 0.15, 1.0, 0.06);
    hinge.add(knob);

    // 门牌（屋内一侧）
    this.group.add(hinge);
    void x;
  }

  _porch() {
    const p = this.h.porch;
    const w = p.x1 - p.x0;
    const d = p.z1 - p.z0;

    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), this.mat.wood);
    deck.position.set((p.x0 + p.x1) / 2, p.y - 0.07, (p.z0 + p.z1) / 2);
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.group.add(deck);

    for (const px of [p.x0 + 0.12, p.x1 - 0.12]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.3, 0.12), this.mat.beam);
      post.position.set(px, p.y + 1.15, p.z1 - 0.12);
      post.castShadow = true;
      this.group.add(post);
    }
    const awning = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.1, d + 0.16), this.mat.roof);
    awning.position.set((p.x0 + p.x1) / 2, p.y + 2.34, (p.z0 + p.z1) / 2);
    awning.rotation.x = 0.1;
    awning.castShadow = true;
    this.group.add(awning);

    const step = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 0.5), this.mat.stone);
    step.position.set(this.h.door.x, p.y - 0.24, p.z1 + 0.2);
    this.group.add(step);
    const step2 = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.14, 0.5), this.mat.stone);
    step2.position.set(this.h.door.x, p.y - 0.4, p.z1 + 0.62);
    this.group.add(step2);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffe2b0, emissive: 0xffb45e, emissiveIntensity: 1.2, roughness: 0.4
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), bulbMat);
    bulb.position.set(p.x1 - 0.12, p.y + 1.95, p.z1 - 0.12);
    this.group.add(bulb);
    this.porchBulb = bulbMat;

    const light = new THREE.PointLight(0xffbb77, 3, 9, 2);
    light.position.set(p.x1 - 0.3, p.y + 1.9, p.z1);
    this.group.add(light);
    this.porchLight = light;

    // 门边的鞋与伞
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.13), this.mat.woodDark);
    shoe.position.set(p.x0 + 0.6, p.y + 0.05, p.z1 - 0.45);
    this.group.add(shoe);
    const shoe2 = shoe.clone();
    shoe2.position.x += 0.3;
    shoe2.rotation.y = 0.2;
    this.group.add(shoe2);

    const umbrella = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.9, 8), this.mat.woodDark);
    umbrella.position.set(p.x1 - 0.45, p.y + 0.45, p.z1 - 0.2);
    umbrella.rotation.z = 0.16;
    this.group.add(umbrella);
  }

  // ---------- 厨房 ----------
  _kitchen() {
    const H = this.h;
    const f = H.floor;
    const ix0 = H.x - H.w / 2;
    const sx = H.splitX;

    // 灶台：贴着左墙，灶口朝屋里
    const g = new THREE.Group();
    g.position.set(ix0 + 0.72, f, 19.55);
    g.rotation.y = PI2;

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.94, 0.9), this.mat.stone);
    body.position.y = 0.47;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x241c16, roughness: 1 }));
    mouth.position.set(-0.18, 0.31, 0.47);
    g.add(mouth);

    this.fireMat = new THREE.MeshBasicMaterial({
      color: 0xff8a3c, transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    const fire = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.3), this.fireMat);
    fire.position.set(-0.18, 0.28, 0.485);
    g.add(fire);
    this.fireMesh = fire;

    const wok = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 16, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
      this.mat.iron
    );
    wok.position.set(0.06, 0.95, 0.03);
    wok.rotation.x = Math.PI;
    g.add(wok);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.028, 6, 20), this.mat.iron);
    rim.position.set(0.06, 0.95, 0.03);
    rim.rotation.x = PI2;
    g.add(rim);

    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.0, 8), this.mat.iron);
    pipe.position.set(0.44, 1.92, -0.26);
    g.add(pipe);

    for (let i = 0; i < 4; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.5, 7), this.mat.woodDark);
      log.rotation.z = PI2;
      log.rotation.y = rand(-0.3, 0.3);
      log.position.set(-0.58 - (i % 2) * 0.1, 0.09 + Math.floor(i / 2) * 0.11, 0.78);
      g.add(log);
    }

    const light = new THREE.PointLight(0xff7a33, 1.1, 5.5, 2);
    light.position.set(-0.18, 0.55, 0.8);
    g.add(light);
    this.fireLight = light;
    this.group.add(g);
    this.stovePos = new THREE.Vector3(ix0 + 1.75, 0, 19.55);

    // 案板台 + 水缸
    const counter = new THREE.Group();
    counter.position.set(sx - 1.85, f, H.splitZ + H.partition / 2 + 0.34);

    const top = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.08, 0.64), this.mat.woodWarm);
    top.position.y = 0.9;
    top.castShadow = true;
    top.receiveShadow = true;
    counter.add(top);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.84, 0.58), this.mat.wood);
    cab.position.y = 0.45;
    counter.add(cab);

    // 水槽
    const sink = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.4), this.mat.iron);
    sink.position.set(-0.62, 0.94, 0);
    counter.add(sink);
    const tap = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.24, 8), this.mat.iron);
    tap.position.set(-0.62, 1.06, -0.2);
    counter.add(tap);
    const tap2 = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 8), this.mat.iron);
    tap2.rotation.x = PI2;
    tap2.position.set(-0.62, 1.18, -0.13);
    counter.add(tap2);

    // 案板 + 刀 + 罐子
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.03, 0.3), this.mat.wood);
    board.position.set(0.28, 0.955, 0.04);
    counter.add(board);
    const knife = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.22), this.mat.iron);
    knife.position.set(0.42, 0.975, 0.03);
    counter.add(knife);

    const jarMat = new THREE.MeshStandardMaterial({ color: 0xa8896a, roughness: 0.72 });
    for (let i = 0; i < 4; i++) {
      const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.2 + (i % 2) * 0.07, 12), jarMat);
      jar.position.set(0.95 - i * 0.2, 1.04, -0.16);
      counter.add(jar);
    }
    this.group.add(counter);

    // 挂着的干草与勺子
    for (let i = 0; i < 4; i++) {
      const bunch = new THREE.Mesh(
        new THREE.ConeGeometry(0.05, 0.3, 6),
        new THREE.MeshStandardMaterial({ color: 0x7d7a4e, roughness: 1 })
      );
      bunch.position.set(sx - 0.75 - i * 0.22, f + 2.25, H.splitZ + 0.28);
      bunch.rotation.x = Math.PI;
      this.group.add(bunch);
    }

    // 水缸
    const vat = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.72, 14), this.mat.woodDark);
    vat.position.set(sx - 0.55, f + 0.36, H.z + 3.2);
    vat.castShadow = true;
    this.group.add(vat);
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(0.26, 16),
      new THREE.MeshStandardMaterial({ color: 0x2e4a4e, roughness: 0.15, metalness: 0.2 })
    );
    water.rotation.x = -PI2;
    water.position.set(sx - 0.55, f + 0.7, H.z + 3.2);
    this.group.add(water);
  }

  // ---------- 卧室 ----------
  _bedroom() {
    const H = this.h;
    const f = H.floor;
    const ix0 = H.x - H.w / 2;

    const g = new THREE.Group();
    g.position.set(ix0 + 1.45, f, H.splitZ - 2.05);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.34, 2.18), this.mat.woodDark);
    frame.position.y = 0.2;
    frame.castShadow = true;
    g.add(frame);

    const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.16, 2.04), this.mat.cloth);
    mattress.position.y = 0.45;
    g.add(mattress);

    const quilt = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.13, 1.34), this.mat.cloth2);
    quilt.position.set(0, 0.55, 0.32);
    quilt.castShadow = true;
    g.add(quilt);

    const pillow = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.14, 0.38),
      new THREE.MeshStandardMaterial({ color: 0xece5d6, roughness: 1 })
    );
    pillow.position.set(0, 0.58, -0.78);
    pillow.rotation.x = -0.06;
    g.add(pillow);

    const head = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.68, 0.08), this.mat.wood);
    head.position.set(0, 0.58, -1.12);
    g.add(head);

    // 床尾的旧木箱
    const chest = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.4, 0.5), this.mat.woodDark);
    chest.position.set(0, 0.2, 1.32);
    chest.castShadow = true;
    g.add(chest);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.05, 0.06), this.mat.iron);
    strap.position.set(0, 0.4, 1.32);
    g.add(strap);

    // 可以掀开的箱盖（拿到钥匙后由 setChestOpen 打开）
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.42, 1.07);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.5), this.mat.woodDark);
    lid.position.set(0, 0, 0.25);
    lid.castShadow = true;
    lidPivot.add(lid);
    g.add(lidPivot);
    this.chestLid = lidPivot;
    this._chestOpen = false;

    this.group.add(g);
    this.bedPos = new THREE.Vector3(ix0 + 2.35, 0, H.splitZ - 2.05);

    // 床头柜 + 灯 + 书
    const ns = new THREE.Group();
    ns.position.set(ix0 + 2.5, f, H.splitZ - 3.5);
    const nsTop = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.44), this.mat.wood);
    nsTop.position.y = 0.52;
    ns.add(nsTop);
    for (const [dx, dz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.52, 0.05), this.mat.woodDark);
      leg.position.set(dx * 0.2, 0.26, dz * 0.17);
      ns.add(leg);
    }
    this.bedLampMat = new THREE.MeshStandardMaterial({
      color: 0xffe2b0, emissive: 0xffb45e, emissiveIntensity: 1.4, roughness: 0.4
    });
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.18, 12, 1, true), this.mat.paper);
    shade.position.y = 0.72;
    ns.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), this.bedLampMat);
    bulb.position.y = 0.66;
    ns.add(bulb);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.06, 10), this.mat.iron);
    base.position.y = 0.56;
    ns.add(base);

    const book = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x7d5b48, roughness: 0.9 }));
    book.position.set(0.12, 0.575, 0.12);
    book.rotation.y = 0.3;
    ns.add(book);

    const lamp = new THREE.PointLight(0xffbb77, 3, 6, 2);
    lamp.position.set(0, 0.8, 0);
    ns.add(lamp);
    this.bedLight = lamp;
    this.group.add(ns);

    // 衣柜
    const wd = new THREE.Group();
    wd.position.set(H.splitX - 1.1, f, H.z - H.d / 2 + H.wall + 0.34);
    const wdBody = new THREE.Mesh(new THREE.BoxGeometry(1.55, 2.1, 0.6), this.mat.wood);
    wdBody.position.y = 1.05;
    wdBody.castShadow = true;
    wd.add(wdBody);
    for (const s of [-1, 1]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.92, 0.04), this.mat.woodWarm);
      door.position.set(s * 0.38, 1.05, 0.32);
      wd.add(door);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), this.mat.iron);
      knob.position.set(s * 0.06, 1.05, 0.35);
      wd.add(knob);
    }
    this.group.add(wd);

    // 地毯
    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 1.9),
      new THREE.MeshStandardMaterial({ color: 0xa08d76, roughness: 1 })
    );
    rug.rotation.x = -PI2;
    rug.position.set(H.x - 2.55, f + 0.014, H.splitZ - 1.45);
    rug.receiveShadow = true;
    this.group.add(rug);

    // 墙上的小相框
    const frameM = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.03), this.mat.woodDark);
    frameM.position.set(H.x - 4.9, f + 1.75, H.z - H.d / 2 + H.wall + 0.02);
    this.group.add(frameM);
  }

  // ---------- 客厅 ----------
  _living() {
    const H = this.h;
    const f = H.floor;
    const ix1 = H.x + H.w / 2;
    const cx = H.x + 2.0;

    // 地毯
    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(4.0, 2.9),
      new THREE.MeshStandardMaterial({ color: 0x9a8a74, roughness: 1 })
    );
    rug.rotation.x = -PI2;
    rug.position.set(cx, f + 0.014, H.z + 0.9);
    rug.receiveShadow = true;
    this.group.add(rug);

    // 沙发（靠右墙，面朝屋里）
    const sofa = new THREE.Group();
    sofa.position.set(ix1 - 0.62, f, H.z + 0.9);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.32, 2.1), this.mat.cloth);
    seat.position.y = 0.36;
    seat.castShadow = true;
    sofa.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.78, 2.1), this.mat.cloth3);
    back.position.set(0.34, 0.62, 0);
    back.castShadow = true;
    sofa.add(back);
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.2, 0.2), this.mat.cloth3);
      arm.position.set(-0.02, 0.58, s * 1.05);
      sofa.add(arm);
    }
    for (let i = -1; i <= 1; i++) {
      const cu = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.62), this.mat.cloth2);
      cu.position.set(-0.06, 0.57, i * 0.68);
      sofa.add(cu);
    }
    // 靠垫
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.34), this.mat.cloth2);
    pil.position.set(0.2, 0.72, -0.72);
    pil.rotation.z = 0.2;
    sofa.add(pil);
    this.group.add(sofa);

    // 茶几
    const t = new THREE.Group();
    t.position.set(H.x + 2.7, f, H.z + 0.95);
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.07, 0.72), this.mat.wood);
    top.position.y = 0.44;
    top.castShadow = true;
    top.receiveShadow = true;
    t.add(top);
    for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.06), this.mat.woodDark);
      leg.position.set(sx * 0.52, 0.22, sz * 0.28);
      t.add(leg);
    }
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.07, 0.06, 14),
      new THREE.MeshStandardMaterial({ color: 0xdfd6c4, roughness: 0.6 }));
    bowl.position.set(-0.3, 0.5, 0.06);
    t.add(bowl);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.09, 12),
      new THREE.MeshStandardMaterial({ color: 0xc9d3d4, roughness: 0.5 }));
    cup.position.set(0.18, 0.51, -0.12);
    t.add(cup);
    const book2 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 0.19),
      new THREE.MeshStandardMaterial({ color: 0x6f7a72, roughness: 0.9 }));
    book2.position.set(0.32, 0.49, 0.16);
    book2.rotation.y = -0.25;
    t.add(book2);
    this.group.add(t);
    this.tablePos = new THREE.Vector3(H.x + 2.7, 0, H.z + 0.95);

    // 书柜（后墙）
    const sh = new THREE.Group();
    sh.position.set(cx + 1.3, f, H.z - H.d / 2 + H.wall + 0.2);
    const shBody = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.85, 0.3), this.mat.woodDark);
    shBody.position.y = 0.92;
    sh.add(shBody);
    const rr = rng(7);
    for (let i = 0; i < 3; i++) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.04, 0.28), this.mat.wood);
      shelf.position.set(0, 0.5 + i * 0.58, 0.02);
      sh.add(shelf);
      for (let b = 0; b < 9; b++) {
        const bh = 0.22 + rr() * 0.1;
        const bookM = new THREE.Mesh(
          new THREE.BoxGeometry(0.05 + rr() * 0.03, bh, 0.19),
          new THREE.MeshStandardMaterial({
            color: [0x7b5a48, 0x5b6b62, 0x8a6b4a, 0x6a6a7a, 0x9a7c58][Math.floor(rr() * 5)],
            roughness: 0.95
          })
        );
        bookM.position.set(-0.72 + b * 0.17, 0.52 + i * 0.58 + bh / 2, 0.02);
        sh.add(bookM);
      }
    }
    this.group.add(sh);

    // 窗边的椅子
    const chair = new THREE.Group();
    chair.position.set(H.x + 2.9, f, H.z + 3.15);
    chair.rotation.y = -0.5;
    const cseat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.06, 0.44), this.mat.wood);
    cseat.position.y = 0.45;
    chair.add(cseat);
    const cback = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.5, 0.05), this.mat.wood);
    cback.position.set(0, 0.7, -0.2);
    chair.add(cback);
    for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.45, 0.045), this.mat.woodDark);
      leg.position.set(sx * 0.17, 0.22, sz * 0.17);
      chair.add(leg);
    }
    this.group.add(chair);

    // 门边的柴筐
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.32, 12), this.mat.woodWarm);
    basket.position.set(H.door.x - 1.0, f + 0.16, H.z + H.d / 2 - 0.72);
    this.group.add(basket);
  }

  _decor() {
    const H = this.h;
    const f = H.floor;
    const backZ = H.z - H.d / 2 + H.wall + 0.03;

    // 墙上的老照片（客厅后墙）
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.38, 0.03), this.mat.woodDark);
    frame.position.set(H.x + 0.9, f + 1.75, backZ);
    this.group.add(frame);
    const photo = new THREE.Mesh(
      new THREE.PlaneGeometry(0.4, 0.28),
      new THREE.MeshStandardMaterial({ color: 0xd8cdb4, roughness: 0.9 })
    );
    photo.position.set(H.x + 0.9, f + 1.75, backZ + 0.02);
    this.group.add(photo);

    // 挂着的渔网
    const net = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 0.74, 6, 5),
      new THREE.MeshBasicMaterial({ color: 0xcdbfa4, wireframe: true, transparent: true, opacity: 0.33 })
    );
    net.position.set(H.x + H.w / 2 - H.wall - 0.02, f + 1.95, H.z + 2.6);
    net.rotation.y = -PI2;
    this.group.add(net);

    // 客厅的一个旧木箱（靠在隔墙边）
    const trunk = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.46, 0.42), this.mat.woodDark);
    trunk.position.set(H.x - 0.15, f + 0.23, H.z + 1.4);
    trunk.rotation.y = 0.12;
    trunk.castShadow = true;
    this.group.add(trunk);

    // 厨房门边挂的布帘（轻轻飘）
    this.curtain = new THREE.Mesh(
      new THREE.PlaneGeometry(0.55, 1.1, 4, 6),
      new THREE.MeshStandardMaterial({ color: 0xc7b094, roughness: 0.98, side: THREE.DoubleSide })
    );
    this.curtain.position.set(H.splitX + 0.12, f + 1.95, H.roomDoor.kitchenZ + 0.5);
    this.curtain.rotation.y = PI2;
    this.group.add(this.curtain);

    // 每间房一盏小挂饰
    for (const [px, pz] of [[H.x - 2.2, H.z + 2.4], [H.x + 1.5, H.z - 1.6]]) {
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 4, 10), this.mat.iron);
      hook.position.set(px, f + 2.45, pz);
      hook.rotation.x = PI2;
      this.group.add(hook);
    }
  }

  /**
   * 屋里的「能用的东西」：挂钟跟着游戏时间走、木牌写着今日三件委托、
   * 窗帘能拉开、书柜里那本笔记读完会改善鱼情。
   */
  _interiorExtras() {
    const H = this.h;
    const f = H.floor;
    const backZ = H.z - H.d / 2 + H.wall + 0.03;
    const zf = H.z + H.d / 2 - H.wall / 2;

    // ---------- 挂钟（指针由 setClock 驱动） ----------
    const clock = new THREE.Group();
    clock.position.set(H.x - 0.15, f + 2.02, backZ + 0.05);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.022, 8, 24), this.mat.woodDark);
    clock.add(rim);
    const face = new THREE.Mesh(
      new THREE.CircleGeometry(0.22, 24),
      new THREE.MeshStandardMaterial({ color: 0xf2e8d2, roughness: 0.9 })
    );
    face.position.z = 0.005;
    clock.add(face);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.035, 0.008), this.mat.woodDark);
      tick.position.set(Math.sin(a) * 0.185, Math.cos(a) * 0.185, 0.012);
      tick.rotation.z = -a;
      clock.add(tick);
    }
    const handMat = new THREE.MeshStandardMaterial({ color: 0x3a332c, roughness: 0.8 });
    const mkHand = (len, w) => {
      const pivot = new THREE.Group();
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.008), handMat);
      m.position.y = len / 2;
      pivot.add(m);
      pivot.position.z = 0.018;
      clock.add(pivot);
      return pivot;
    };
    this.clockHour = mkHand(0.11, 0.016);
    this.clockMinute = mkHand(0.165, 0.011);
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), this.mat.iron);
    pin.position.z = 0.024;
    clock.add(pin);
    this.group.add(clock);
    this.setClock(6);

    // ---------- 今日木牌（CanvasTexture，refreshSide 时更新） ----------
    const c = document.createElement('canvas');
    c.width = 512; c.height = 320;
    this.boardCanvas = c;
    this.boardCtx = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.boardTex = tex;
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(1.28, 0.8),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, side: THREE.DoubleSide })
    );
    board.position.set(H.x + H.w / 2 - H.wall - 0.06, f + 1.8, H.z - 0.8);
    board.rotation.y = -PI2;
    this.group.add(board);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.88, 1.36), this.mat.woodDark);
    frame.position.copy(board.position);
    frame.position.x += 0.02;
    this.group.add(frame);
    this.setQuestBoard([], 1);

    // ---------- 客厅窗的布帘（两片，可拉开） ----------
    const cloth = new THREE.MeshStandardMaterial({
      color: 0xcbbda2, roughness: 0.98, side: THREE.DoubleSide
    });
    this.windowPanels = [];
    for (const s of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 1.0, 4, 1), cloth);
      panel.position.set(H.x + 3.8 + s * 0.42, f + 1.55, zf - 0.13);
      panel.rotation.y = Math.PI;
      this.group.add(panel);
      this.windowPanels.push({ mesh: panel, s, cx: H.x + 3.8 });
    }
    this.windowOpen = true;
    this._windowK = 1;

    // ---------- 书柜里那本旧笔记 ----------
    this.noteBookMat = new THREE.MeshStandardMaterial({
      color: 0x7b5b48, emissive: 0xffc070, emissiveIntensity: 0, roughness: 0.92
    });
    const note = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.22), this.noteBookMat);
    note.position.set(H.x + 3.3, f + 1.15, backZ + 0.2);
    note.rotation.y = 0.18;
    this.group.add(note);

    // 状态
    this.lightsOn = true;
    this.readNotes = false;
  }

  /** 挂钟跟着连续时间走 */
  setClock(hour) {
    const h = ((hour % 24) + 24) % 24;
    if (this.clockHour) this.clockHour.rotation.z = -(h % 12) / 12 * Math.PI * 2;
    if (this.clockMinute) this.clockMinute.rotation.z = -(h % 1) * Math.PI * 2;
  }

  /** 把今日委托写进屋里的木牌 */
  setQuestBoard(quests = [], day = 1) {
    const g = this.boardCtx;
    if (!g) return;
    g.fillStyle = '#efe3c8'; g.fillRect(0, 0, 512, 320);
    g.strokeStyle = '#8a6b45'; g.lineWidth = 10; g.strokeRect(10, 10, 492, 300);
    g.fillStyle = '#4a3a28';
    g.font = '600 44px "Microsoft YaHei", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(`第 ${day} 天 · 三件小事`, 256, 56);
    g.strokeStyle = 'rgba(138,107,69,0.4)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(60, 96); g.lineTo(452, 96); g.stroke();
    g.font = '36px "Microsoft YaHei", sans-serif';
    g.textAlign = 'left';
    const lines = quests.slice(0, 3);
    for (let i = 0; i < 3; i++) {
      const q = lines[i];
      const y = 142 + i * 62;
      g.fillStyle = q?.done ? '#7a6a4a' : '#3f3426';
      g.fillText(q ? `${q.done ? '✓' : '○'}  ${q.text}` : '○  ——', 52, y);
    }
    this.boardTex.needsUpdate = true;
  }

  toggleLights() {
    this.lightsOn = !this.lightsOn;
    this._applyLightState();
    this.app?.audio?.tick?.();
    return this.lightsOn;
  }

  toggleWindow() {
    this.windowOpen = !this.windowOpen;
    this._applyLightState();
    return this.windowOpen;
  }

  setChestOpen(v) { this._chestOpen = !!v; }
  setBookGlow(v) {
    this.readNotes = !!v;
    if (this.noteBookMat) this.noteBookMat.emissiveIntensity = v ? 0.8 : 0;
  }

  /** 把「时辰」和「灯 / 窗」两个开关合起来算强度，避免互相覆盖 */
  _applyLightState() {
    const lp = this._lp || ((_d, _w, n) => n);
    const on = this.lightsOn ? 1 : 0.05;
    this._roomBase = lp(3.2, 5.5, 9) * on;
    this._kitchenBase = lp(2.2, 4, 6) * on;
    this._bedBase = lp(1.2, 3, 5) * on;
    if (this.roomLight) this.roomLight.intensity = this._roomBase;
    if (this.kitchenLight) this.kitchenLight.intensity = this._kitchenBase;
    if (this.bedLight) this.bedLight.intensity = this._bedBase;
    if (this.roomFill) this.roomFill.intensity = lp(3.4, 1.6, 0.7) * (this.windowOpen ? 1 : 0.32);
    if (this.bulbMat) this.bulbMat.emissiveIntensity = lp(1.0, 2.0, 2.6) * on;
    if (this.kitchenBulbMat) this.kitchenBulbMat.emissiveIntensity = lp(0.8, 1.7, 2.2) * on;
    if (this.bedLampMat) this.bedLampMat.emissiveIntensity = lp(0.6, 1.6, 2.2) * on;
    if (this.porchLight) this.porchLight.intensity = lp(1.4, 5, 8) * on;
    if (this.porchBulb) this.porchBulb.emissiveIntensity = lp(0.5, 1.4, 2.0) * on;
    if (this.glassMat) this.glassMat.opacity = lp(0.22, 0.16, 0.1);
  }

  _lights() {
    const H = this.h;
    const f = H.floor;

    // 客厅吊灯
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.45, 4), this.mat.iron);
    cord.position.set(H.x + 1.9, f + 2.6, H.z + 0.6);
    this.group.add(cord);

    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.2, 12, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x2c2a26, roughness: 0.85, side: THREE.DoubleSide })
    );
    shade.position.set(H.x + 1.9, f + 2.26, H.z + 0.6);
    this.group.add(shade);

    this.bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffe6bc, emissive: 0xffbd73, emissiveIntensity: 1.35, roughness: 0.4
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), this.bulbMat);
    bulb.position.set(H.x + 1.9, f + 2.12, H.z + 0.6);
    this.group.add(bulb);

    const light = new THREE.PointLight(0xffc48a, 7, 10, 2);
    light.position.set(H.x + 1.9, f + 2.08, H.z + 0.6);
    this.group.add(light);
    this.roomLight = light;

    // 厨房灯
    this.kitchenBulbMat = new THREE.MeshStandardMaterial({
      color: 0xffe6bc, emissive: 0xffbd73, emissiveIntensity: 1.2, roughness: 0.4
    });
    const kb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), this.kitchenBulbMat);
    kb.position.set(H.splitX - 2.1, f + 2.2, H.z + 2.4);
    this.group.add(kb);
    const kl = new THREE.PointLight(0xffc48a, 4.5, 7.5, 2);
    kl.position.set(H.splitX - 2.1, f + 2.12, H.z + 2.4);
    this.group.add(kl);
    this.kitchenLight = kl;

    // 白天从窗子进来的天光，别让屋里发闷
    const fill = new THREE.PointLight(0xbcd4e2, 2.4, 11, 2);
    fill.position.set(H.x + 0.2, f + 2.0, H.z + 2.2);
    this.group.add(fill);
    this.roomFill = fill;
  }

  // ---------- 门 ----------
  _buildDoors() {
    const H = this.h;
    const f = H.floor;
    const rd = H.roomDoor;
    const sx = H.splitX;
    const zf = H.z + H.d / 2 - H.wall / 2;

    const defs = [
      {
        id: 'front', name: '屋门', wall: 'z', at: zf,
        center: new THREE.Vector3(H.door.x, f + 1.0, zf),
        hit: [H.door.width + 0.6, H.door.height],
        low: { x: H.door.x, z: zf - 1.25, yaw: 0, room: '客厅' },
        high: { x: H.door.x, z: H.porch.z1 - 0.55, yaw: 0, room: '门外' }
      },
      {
        id: 'kitchen', name: '厨房门', wall: 'x', at: sx,
        center: new THREE.Vector3(sx, f + 1.0, rd.kitchenZ),
        hit: [rd.width + 0.6, rd.height],
        low: { x: sx - 1.15, z: rd.kitchenZ, yaw: PI2, room: '厨房' },
        high: { x: sx + 1.15, z: rd.kitchenZ, yaw: -PI2, room: '客厅' }
      },
      {
        id: 'bedroom', name: '卧室门', wall: 'x', at: sx,
        center: new THREE.Vector3(sx, f + 1.0, rd.bedroomZ),
        hit: [rd.width + 0.6, rd.height],
        low: { x: sx - 1.15, z: rd.bedroomZ, yaw: PI2, room: '卧室' },
        high: { x: sx + 1.15, z: rd.bedroomZ, yaw: -PI2, room: '客厅' }
      }
    ];

    for (const d of defs) {
      // 点击用的隐形面片：比门洞大一圈、两侧各一片，斜着看也能点到
      const hw = d.hit[0] + 0.7;
      const hh = d.hit[1] + 0.5;
      const norm = d.wall === 'x' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
      const panels = [];
      for (const off of [-0.09, 0.09]) {
        const hit = new THREE.Mesh(
          new THREE.PlaneGeometry(hw, hh),
          new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
        );
        hit.position.copy(d.center).addScaledVector(norm, off);
        hit.position.y = d.center.y + 0.2;
        if (d.wall === 'x') hit.rotation.y = PI2;
        hit.userData.doorId = d.id;
        this.group.add(hit);
        this.hitMeshes.push(hit);
        panels.push(hit);
      }

      d.mesh = panels[0];
      d.targetFor = (pos) => {
        const lowSide = d.wall === 'x' ? pos.x < d.at : pos.z < d.at;
        return lowSide ? d.high : d.low;
      };
      d.sideOf = (pos) => (d.wall === 'x' ? (pos.x < d.at ? 'low' : 'high') : (pos.z < d.at ? 'low' : 'high'));
      this.doors.push(d);

      // 门牌：客厅一侧
      if (d.id === 'kitchen' || d.id === 'bedroom') {
        const sign = this._sign(d.id === 'kitchen' ? '厨' : '卧', 0.32, 0.24);
        sign.position.set(sx + H.partition / 2 + 0.04, f + 2.24, d.center.z);
        sign.rotation.y = PI2;
        this.group.add(sign);

        const sign2 = this._sign(d.id === 'kitchen' ? '厨' : '卧', 0.32, 0.24);
        sign2.position.set(sx - H.partition / 2 - 0.04, f + 2.24, d.center.z);
        sign2.rotation.y = -PI2;
        this.group.add(sign2);
      }
    }
  }

  _sign(text, w, h) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = '#f0e5cd';
    g.fillRect(0, 0, 128, 96);
    g.strokeStyle = '#8a6b45';
    g.lineWidth = 5;
    g.strokeRect(5, 5, 118, 86);
    g.fillStyle = '#4a3a28';
    g.font = '600 58px "Songti SC","SimSun",serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 64, 52);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 })
    );
    return mesh;
  }

  /** 射线选中哪扇门（只认近处的，远了不抢左键） */
  pickDoor(raycaster) {
    const hits = raycaster.intersectObjects(this.hitMeshes, false);
    if (!hits.length || hits[0].distance > 7.5) return null;
    const id = hits[0].object.userData.doorId;
    return this.doors.find((d) => d.id === id) || null;
  }

  /** 当前站着的房间 */
  roomAt(pos) {
    const H = this.h;
    const inside = pos.x > H.x - H.w / 2 && pos.x < H.x + H.w / 2 &&
                   pos.z > H.z - H.d / 2 && pos.z < H.z + H.d / 2;
    if (!inside) return null;
    if (pos.x < H.splitX) return pos.z < H.splitZ ? '卧室' : '厨房';
    return '客厅';
  }

  // ---------- 碰撞 ----------
  _registerSolids() {
    const H = this.h;
    const { x, z, w, d, wall, floor } = H;
    const p = this.player;
    if (!p) return;
    const ix0 = x - w / 2 + wall;
    const ix1 = x + w / 2 - wall;
    const iz0 = z - d / 2 + wall;
    const iz1 = z + d / 2 - wall;
    const sx = H.splitX;
    const sz = H.splitZ;
    const pth = H.partition;
    const rd = H.roomDoor;

    // 外墙
    p.addSolid(x - w / 2, x + w / 2, z - d / 2, z - d / 2 + wall);
    p.addSolid(x - w / 2, x - w / 2 + wall, z - d / 2, z + d / 2);
    p.addSolid(x + w / 2 - wall, x + w / 2, z - d / 2, z + d / 2);
    const dx = H.door.x;
    const dw = H.door.width;
    p.addSolid(x - w / 2, dx - dw / 2, z + d / 2 - wall, z + d / 2);
    p.addSolid(dx + dw / 2, x + w / 2, z + d / 2 - wall, z + d / 2);

    // 客厅与左侧两间的隔墙（留两个门洞）
    const xw0 = sx - pth / 2;
    const xw1 = sx + pth / 2;
    p.addSolid(xw0, xw1, iz0, rd.bedroomZ - rd.width / 2);
    p.addSolid(xw0, xw1, rd.bedroomZ + rd.width / 2, rd.kitchenZ - rd.width / 2);
    p.addSolid(xw0, xw1, rd.kitchenZ + rd.width / 2, iz1);

    // 厨房 / 卧室之间的整墙
    p.addSolid(ix0, sx - pth / 2, sz - pth / 2, sz + pth / 2);

    // 家具
    p.addSolid(ix0 + 0.28, ix0 + 1.15, H.z + 1.55, H.z + 3.55);      // 灶台
    p.addSolid(sx - 3.15, sx - 0.55, sz + pth / 2, sz + pth / 2 + 0.7); // 案板台
    p.addSolid(ix0 + 0.7, ix0 + 2.25, sz - 3.25, sz - 0.85);           // 床
    p.addSolid(ix0 + 2.25, ix0 + 2.78, sz - 3.75, sz - 3.25);          // 床头柜
    p.addSolid(sx - 1.9, sx - 0.3, iz0, iz0 + 0.68);                   // 衣柜
    p.addSolid(ix1 - 1.12, ix1, H.z - 0.25, H.z + 2.05);               // 沙发
    p.addSolid(H.x + 2.05, H.x + 3.35, H.z + 0.55, H.z + 1.35);        // 茶几
    p.addSolid(H.x + 2.5, H.x + 3.9, iz0, iz0 + 0.45);                 // 书柜
    p.addSolid(H.x + 2.6, H.x + 3.2, H.z + 2.85, H.z + 3.45);          // 椅子
    p.addSolid(H.x - 0.52, H.x + 0.22, H.z + 1.15, H.z + 1.65);        // 旧木箱

    void floor;
  }

  // ---------- 交互点 ----------
  get points() {
    const H = this.h;
    const ix0 = H.x - H.w / 2;
    const pts = [
      { id: 'stove', pos: this.stovePos, radius: 1.7, label: '灶台', hint: '按 E 生火做饭' },
      { id: 'bed', pos: this.bedPos, radius: 1.8, label: '床', hint: '按 E 睡一会儿' },
      { id: 'table', pos: this.tablePos, radius: 1.5, label: '桌边', hint: '按 E 吃点东西' },
      // 第三轮新增的屋内互动
      { id: 'house:books', pos: { x: H.x + 3.3, z: H.z - H.d / 2 + H.wall + 0.9 }, radius: 1.9,
        label: '书柜 · 爷爷的笔记', hint: '按 E 翻一翻（读过会改善鱼情）' },
      { id: 'house:frame', pos: { x: H.x + 0.9, z: H.z - H.d / 2 + H.wall + 0.9 }, radius: 1.6,
        label: '墙上的旧照片', hint: '按 E 看看' },
      { id: 'house:board', pos: { x: H.x + H.w / 2 - 1.4, z: H.z - 0.8 }, radius: 1.8,
        label: '今日木牌', hint: '按 E / J 看今天的三件事' },
      { id: 'house:lamp', pos: { x: H.door.x + 0.9, z: H.z + H.d / 2 - H.wall - 0.6 }, radius: 1.5,
        label: '灯绳', hint: '按 E 开关屋里的灯' },
      { id: 'house:window', pos: { x: H.x + 3.8, z: H.z + H.d / 2 - 1.0 }, radius: 1.6,
        label: '窗户 · 布帘', hint: '按 E 拉开 / 放下' },
      { id: 'house:chair', pos: { x: H.x + 2.9, z: H.z + 3.15 }, radius: 1.3,
        label: '窗边的椅子', hint: '按 E 坐下' },
      { id: 'house:chest', pos: { x: ix0 + 1.45, z: H.splitZ - 2.05 + 1.32 }, radius: 1.6,
        label: '床尾的旧木箱', hint: '按 E 打开（钥匙还在湖里）' }
    ];

    for (const d of this.doors) {
      const to = d.targetFor(this.player.pos);
      if (d.id === 'front') {
        pts.push({
          id: `door:${d.id}`, pos: d.center, radius: 1.6, label: d.name,
          hint: to.room === '客厅' ? '点左键进屋' : '点左键出门'
        });
      } else {
        pts.push({
          id: `door:${d.id}`, pos: d.center, radius: 2.4, label: d.name,
          hint: `点左键去${to.room}`
        });
      }
    }
    return pts;
  }

  // ---------- 每帧 ----------
  setTimeOfDay(cfg) {
    // 连续时间：night / dusk 为 0-1 权重，四档老配置也能用
    const night = cfg.night ?? (cfg.key === 'night' ? 1 : 0);
    const dusk = cfg.dusk ?? (cfg.key === 'dusk' ? 1 : 0);
    this._lp = (day, warm, dark) => {
      const base = day + (warm - day) * dusk * 0.7;
      return base + (dark - base) * night;
    };
    this._applyLightState();
  }

  flare(strength = 1) {
    this._flare = strength;
  }

  update(dt, time) {
    this._t += dt;
    const flick = 0.75 + Math.sin(time * 9.3) * 0.12 + Math.sin(time * 21.7) * 0.07;

    if (this.fireLight) {
      const boost = 1 + (this._flare || 0) * 2.4;
      this.fireLight.intensity = (0.9 + flick * 0.5) * boost;
      if (this._flare) this._flare = Math.max(0, this._flare - dt * 0.7);
    }
    if (this.fireMesh) {
      this.fireMesh.scale.y = 0.85 + flick * 0.35;
      this.fireMat.opacity = 0.5 + flick * 0.35;
    }
    if (this.roomLight) {
      // 用基准值算闪烁，别在上一帧结果上再乘一次（原来会慢慢漂移）
      this.roomLight.intensity = (this._roomBase || 0) * (1 + Math.sin(time * 13.1) * 0.012);
    }
    if (this.curtain) {
      this.curtain.rotation.z = Math.sin(time * 0.7) * 0.02;
      this.curtain.rotation.x = Math.sin(time * 0.9 + 1.2) * 0.015;
    }
    // 窗帘两片慢慢滑开 / 合上
    this._windowK = damp(this._windowK ?? 1, this.windowOpen ? 1 : 0, 4, dt);
    const k = this._windowK;
    for (const w of this.windowPanels || []) {
      w.mesh.scale.x = 1 - 0.78 * k;
      w.mesh.position.x = w.cx + w.s * (0.42 + 0.36 * k);
    }
    // 储物箱盖
    if (this.chestLid) {
      this.chestLid.rotation.x = damp(this.chestLid.rotation.x, this._chestOpen ? -1.05 : 0, 4, dt);
    }
  }
}
