import * as THREE from 'three';
import { rng, noise1, rand, shoreHeight } from '../core/utils.js';
import { WORLD } from '../config.js';

/**
 * 岸边景物：草地 / 码头 / 门前小径 / 远山 / 树 / 芦苇 / 小船 / 睡莲
 * 木屋单独由 House 构建（可走进去）。
 */
export class Scenery {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.animated = [];
    this.mountainMats = [];
    this.windowMats = [];
    this.windU = { uTime: { value: 0 } };
    this.reedUniforms = this.windU;

    this.ducks = [];
    this.dragonflies = [];
    this.wash = [];

    this._shore();
    this._dock();
    this._path();
    this._mountains();
    this._trees();
    this._grass();
    this._flowers();
    this._stones();
    this._reeds();
    this._boat();
    this._lilies();
    this._lamp();
    this._garden();
    this._woodpile();
    this._laundry();
    this._ducks();
    this._dragonflies();
    this._fireflies();
  }

  // ---------- 草地 ----------
  _shore() {
    const w = 260, d = 90;
    const geo = new THREE.PlaneGeometry(w, d, 90, 38);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      // 局部坐标 z: -45..45 → 世界 z: 9..99
      const wz = pos.getZ(i) + 54;
      pos.setY(i, shoreHeight(x, wz));
      pos.setZ(i, wz);
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: 0x6f7f52,
      roughness: 0.96,
      metalness: 0,
      flatShading: false
    });
    this.groundMat = mat;
    const ground = new THREE.Mesh(geo, mat);
    ground.receiveShadow = true;
    this.group.add(ground);

    // 岸边沙土带
    const sandGeo = new THREE.PlaneGeometry(60, 3.2, 40, 4);
    sandGeo.rotateX(-Math.PI / 2);
    const sp = sandGeo.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      sp.setZ(i, sp.getZ(i) + 9.4);
      sp.setY(i, 0.05 + noise1(sp.getX(i) * 0.4) * 0.04);
    }
    sandGeo.computeVertexNormals();
    const sand = new THREE.Mesh(sandGeo, new THREE.MeshStandardMaterial({
      color: 0xb0a184, roughness: 1, metalness: 0
    }));
    sand.receiveShadow = true;
    this.group.add(sand);
  }

  // ---------- 码头 ----------
  _dock() {
    const d = WORLD.dock;
    const g = new THREE.Group();

    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x8e7a60, roughness: 0.88, metalness: 0
    });
    const woodDark = new THREE.MeshStandardMaterial({
      color: 0x6d5a46, roughness: 0.9, metalness: 0
    });

    const plankW = d.width;
    const n = 13;
    const gap = 0.055;
    const pl = (d.length - gap * (n - 1)) / n;

    for (let i = 0; i < n; i++) {
      const z = d.z - d.length / 2 + pl / 2 + i * (pl + gap);
      const p = new THREE.Mesh(new THREE.BoxGeometry(plankW, 0.11, pl), woodMat);
      p.position.set(d.x, d.height - 0.055, z);
      p.rotation.y = (i % 3 === 0 ? 0.004 : i % 3 === 1 ? -0.003 : 0);
      p.castShadow = true;
      p.receiveShadow = true;
      g.add(p);
    }

    // 横梁
    for (const zz of [d.z - d.length / 2 + 0.6, d.z, d.z + d.length / 2 - 0.6]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(d.width + 0.1, 0.12, 0.16), woodDark);
      beam.position.set(d.x, d.height - 0.16, zz);
      g.add(beam);
    }

    // 木桩
    const pileGeo = new THREE.CylinderGeometry(0.11, 0.13, 2.4, 8);
    const pilePos = [
      [-d.width / 2 + 0.12, d.z - d.length / 2 + 0.1],
      [d.width / 2 - 0.12, d.z - d.length / 2 + 0.1],
      [-d.width / 2 + 0.12, d.z + 0.2],
      [d.width / 2 - 0.12, d.z + 0.2],
      [-d.width / 2 + 0.12, d.z + d.length / 2 - 0.1],
      [d.width / 2 - 0.12, d.z + d.length / 2 - 0.1]
    ];
    for (const [x, z] of pilePos) {
      const pile = new THREE.Mesh(pileGeo, woodDark);
      pile.position.set(x, d.height - 1.15, z);
      pile.castShadow = true;
      g.add(pile);
    }

    // 最前端的小平台边缘栏杆（两根柱子）
    const railMat = woodDark;
    for (const x of [-d.width / 2 + 0.1, d.width / 2 - 0.1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.85, 0.09), railMat);
      post.position.set(x, d.height + 0.42, d.z - d.length / 2 + 0.12);
      post.castShadow = true;
      g.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(d.width - 0.1, 0.06, 0.06), railMat);
    rail.position.set(d.x, d.height + 0.84, d.z - d.length / 2 + 0.12);
    rail.castShadow = true;
    g.add(rail);

    this.group.add(g);
  }

  // ---------- 门前小径 ----------
  _path() {
    const a = WORLD.path.from;
    const b = WORLD.path.to;
    const cx = -4.6, cz = 14.8;   // 控制点，让路稍微往右弯

    const mat = new THREE.MeshStandardMaterial({
      color: 0x8d7f68, roughness: 1, transparent: true, opacity: 0.82, depthWrite: false
    });
    const geo = new THREE.CircleGeometry(1, 14);
    geo.rotateX(-Math.PI / 2);

    const n = 30;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const x = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * cx + t * t * b.x;
      const z = (1 - t) * (1 - t) * a.z + 2 * (1 - t) * t * cz + t * t * b.z;
      const m = new THREE.Mesh(geo, mat);
      const s = 0.6 + Math.sin(t * 11.3) * 0.07;
      m.scale.set(s * (0.92 + noise1(t * 20) * 0.12), 1, s * 0.8);
      m.position.set(x + noise1(t * 31) * 0.12, shoreHeight(x, z) + 0.014, z);
      m.renderOrder = 1;
      this.group.add(m);
    }

  }

  // ---------- 远山 ----------
  _mountains() {
    const layers = [
      { z: -78, w: 620, h: 26, base: 0, color: 0x5d6d63, seed: 3, y: -2 },
      { z: -128, w: 760, h: 40, base: 0, color: 0x76867c, seed: 11, y: -3 },
      { z: -196, w: 900, h: 58, base: 0, color: 0x92a09a, seed: 23, y: -5 },
      { z: -280, w: 1100, h: 76, base: 0, color: 0xacb6b0, seed: 41, y: -8 }
    ];

    for (const L of layers) {
      const N = 160;
      const positions = [];
      const indices = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const x = (t - 0.5) * L.w;
        const ridge =
          Math.sin(t * 11.3 + L.seed) * 0.34 +
          Math.sin(t * 27.7 + L.seed * 2.1) * 0.17 +
          Math.sin(t * 4.1 + L.seed * 0.7) * 0.42 +
          noise1(t * 9 + L.seed) * 0.22;
        const y = L.h * (0.52 + ridge * 0.48);
        positions.push(x, -6, 0, x, y, 0);
        if (i < N) {
          const a = i * 2;
          indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();

      const mat = new THREE.MeshBasicMaterial({
        color: L.color, transparent: true, opacity: 0.85, fog: true, depthWrite: false
      });
      this.mountainMats.push({ mat, base: new THREE.Color(L.color) });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(0, L.y, L.z);
      m.renderOrder = -5;
      this.group.add(m);
    }

    // 岸线东西两侧自然收尾
    for (const s of [-1, 1]) {
      const hill = new THREE.Mesh(
        new THREE.SphereGeometry(60, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
        new THREE.MeshStandardMaterial({ color: 0x5f6d55, roughness: 1 })
      );
      hill.scale.set(1.7, 0.2, 1.2);
      hill.position.set(s * 150, -4, -70);
      this.group.add(hill);
    }
  }

  // ---------- 树 ----------
  _trees() {
    const r = rng(19);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b5844, roughness: 0.95 });
    const leafMats = [
      new THREE.MeshStandardMaterial({ color: 0x4d6141, roughness: 0.95, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x5b7048, roughness: 0.95, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x445a3c, roughness: 0.95, flatShading: true })
    ];

    const makeTree = (x, z, s, seed) => {
      const rr = rng(seed);
      const g = new THREE.Group();
      const h = (5 + rr() * 4) * s;

      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16 * s, 0.34 * s, h, 7),
        trunkMat
      );
      trunk.position.y = h / 2;
      trunk.castShadow = true;
      g.add(trunk);

      const crownN = 3 + Math.floor(rr() * 2);
      for (let i = 0; i < crownN; i++) {
        const cr = (1.5 + rr() * 1.2) * s;
        const crown = new THREE.Mesh(
          new THREE.IcosahedronGeometry(cr, 1),
          leafMats[Math.floor(rr() * leafMats.length)]
        );
        crown.position.set(
          (rr() - 0.5) * 2.0 * s,
          h * 0.78 + (rr() - 0.4) * 1.5 * s,
          (rr() - 0.5) * 1.8 * s
        );
        crown.scale.set(1, 0.82 + rr() * 0.3, 1);
        crown.castShadow = true;
        g.add(crown);
      }

      g.position.set(x, 0.5, z);
      g.rotation.y = rr() * Math.PI * 2;
      this.group.add(g);
      return g;
    };

    // 近处取景的两棵大树（避开门前小径与屋顶）
    makeTree(-18.2, 10.8, 1.35, 5);
    makeTree(11.5, 12.0, 1.35, 9);

    // 远处树群
    for (let i = 0; i < 26; i++) {
      const x = (r() - 0.5) * 150;
      const z = 15 + r() * 55;
      if (Math.abs(x) < 6 && z < 24) continue;
      // 木屋与院子
      if (x > -15.6 && x < -2.4 && z > 11.4 && z < 26) continue;
      // 门前到码头这条视线走廊不长树
      if (x > -9 && x < 1 && z < 23) continue;
      makeTree(x, z, 0.75 + r() * 0.7, 100 + i);
    }
  }

  // ---------- 草叶 ----------
  _grass() {
    const count = 900;
    const geo = new THREE.PlaneGeometry(0.06, 1.0, 1, 3);
    geo.translate(0, 0.5, 0);

    const mat = new THREE.MeshStandardMaterial({
      color: 0x6c7c4c, roughness: 1, side: THREE.DoubleSide
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.windU.uTime;
      shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.5;
          float k = pow(max(position.y, 0.0), 1.4);
          transformed.x += sin(uTime * 1.7 + ph) * k * 0.13;
          transformed.z += cos(uTime * 1.3 + ph) * k * 0.07;
        }`
      );
    };

    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const r = rng(53);
    let i = 0;
    let guard = 0;
    const H = WORLD.house;
    while (i < count && guard < count * 10) {
      guard++;
      const x = (r() - 0.5) * 54;
      const z = 8.8 + Math.pow(r(), 0.75) * 19;
      if (Math.abs(x) < 1.9 && z < 10.4) continue;                       // 码头
      if (x > H.x - 6.3 && x < H.x + 6.3 && z > H.z - 5.3 && z < H.z + 5.3) continue; // 屋子
      if (x > -14 && x < -10 && z > 22 && z < 26) continue;              // 菜地
      const s = 0.22 + r() * 0.34;
      dummy.position.set(x, shoreHeight(x, z) - 0.02, z);
      dummy.rotation.set(0, r() * Math.PI, (r() - 0.5) * 0.18);
      dummy.scale.set(0.8 + r() * 0.6, s, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      i++;
    }
    mesh.count = i;
    mesh.instanceMatrix.needsUpdate = true;
    this.group.add(mesh);
  }

  // ---------- 野花 ----------
  _flowers() {
    const count = 260;
    const geo = new THREE.SphereGeometry(0.045, 6, 5);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    const mesh = new THREE.InstancedMesh(geo, mat, count);

    const colors = [0xf6efe0, 0xf2d68a, 0xe9c9d4, 0xf7f2c8, 0xd8c8e8];
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const r = rng(83);
    const H = WORLD.house;
    let i = 0;
    let guard = 0;
    while (i < count && guard < count * 12) {
      guard++;
      const x = (r() - 0.5) * 48;
      const z = 9.4 + Math.pow(r(), 0.8) * 17;
      if (x > H.x - 6.5 && x < H.x + 6.5 && z > H.z - 5.5 && z < H.z + 5.5) continue;
      if (x > -14 && x < -10 && z > 22 && z < 26) continue;
      const s = 0.7 + r() * 0.9;
      dummy.position.set(x, shoreHeight(x, z) + 0.16, z);
      dummy.rotation.set(r() * 3, r() * 3, r() * 3);
      dummy.scale.set(s, s * 0.8, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      col.setHex(colors[Math.floor(r() * colors.length)]);
      mesh.setColorAt(i, col);
      i++;
    }
    mesh.count = i;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
  }

  // ---------- 岸边石头 ----------
  _stones() {
    const count = 90;
    const geo = new THREE.IcosahedronGeometry(0.18, 0);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true });
    const mesh = new THREE.InstancedMesh(geo, mat, count);

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const r = rng(97);
    let i = 0;
    let guard = 0;
    while (i < count && guard < count * 10) {
      guard++;
      const x = (r() - 0.5) * 40;
      const z = 8.2 + r() * 2.6;
      if (Math.abs(x) < 1.8) continue;
      const s = 0.5 + r() * 1.5;
      dummy.position.set(x, 0.03 + r() * 0.05, z);
      dummy.rotation.set(r() * 3, r() * 3, r() * 3);
      dummy.scale.set(s, s * 0.55, s * 0.85);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.1, 0.05, 0.42 + r() * 0.2);
      mesh.setColorAt(i, col);
      i++;
    }
    mesh.count = i;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
  }

  // ---------- 芦苇 ----------
  _reeds() {
    const count = 720;
    const geo = new THREE.PlaneGeometry(0.045, 1.0, 1, 4);
    geo.translate(0, 0.5, 0);

    const mat = new THREE.MeshStandardMaterial({
      color: 0x8a9464,
      roughness: 0.95,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.96
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.windU.uTime;
      shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float ph = instanceMatrix[3].x * 0.55 + instanceMatrix[3].z * 0.42;
          float s = sin(uTime * 1.35 + ph) * 0.6 + sin(uTime * 2.3 + ph * 1.7) * 0.25;
          float k = pow(max(position.y, 0.0), 1.7);
          transformed.x += s * k * 0.30;
          transformed.z += cos(uTime * 1.1 + ph) * k * 0.16;
        }`
      );
    };

    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.castShadow = false;
    const dummy = new THREE.Object3D();
    const r = rng(31);

    let i = 0;
    let guard = 0;
    while (i < count && guard < count * 12) {
      guard++;
      const x = (r() - 0.5) * 90;
      // 沿水岸线成簇
      const z = 8.0 + Math.pow(r(), 1.6) * 5.0;
      // 不挡住码头
      if (Math.abs(x) < 1.8 && z < 11) { continue; }
      const h = 0.7 + r() * 1.15;
      dummy.position.set(x, 0.02, z);
      dummy.rotation.set((r() - 0.5) * 0.16, r() * Math.PI, (r() - 0.5) * 0.2);
      dummy.scale.set(0.8 + r() * 0.7, h, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      i++;
    }
    mesh.count = i;
    mesh.instanceMatrix.needsUpdate = true;
    this.group.add(mesh);
  }

  // ---------- 小船 ----------
  _boat() {
    const shape = new THREE.Shape();
    shape.moveTo(0, -1.9);
    shape.bezierCurveTo(0.42, -1.5, 0.52, -0.3, 0.46, 0.9);
    shape.bezierCurveTo(0.42, 1.5, 0.26, 1.75, 0, 1.8);
    shape.bezierCurveTo(-0.26, 1.75, -0.42, 1.5, -0.46, 0.9);
    shape.bezierCurveTo(-0.52, -0.3, -0.42, -1.5, 0, -1.9);

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.62, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, steps: 1
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, -0.3, 0);

    const mat = new THREE.MeshStandardMaterial({
      color: 0x9c7d56, roughness: 0.8, metalness: 0.05, side: THREE.DoubleSide
    });
    const boat = new THREE.Mesh(geo, mat);
    boat.castShadow = true;

    // 船内横板
    const boardMat = new THREE.MeshStandardMaterial({ color: 0x8a6c48, roughness: 0.9 });
    for (const zz of [-0.4, 0.5]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.05, 0.16), boardMat);
      b.position.set(0, 0.2, zz);
      boat.add(b);
    }

    boat.position.set(3.15, 0.11, 1.6);
    boat.rotation.y = -0.14;
    this.group.add(boat);
    this.boat = boat;
    this._boatBase = { y: 0.11, rz: 0 };
  }

  // ---------- 睡莲 ----------
  _lilies() {
    const r = rng(47);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x4f6b4a, roughness: 0.85, side: THREE.DoubleSide
    });
    const flowerMat = new THREE.MeshStandardMaterial({
      color: 0xf2e4e8, roughness: 0.7, emissive: 0xffd8e2, emissiveIntensity: 0.12
    });

    const leafGeo = new THREE.CircleGeometry(0.34, 12, 0.34, Math.PI * 1.82);
    leafGeo.rotateX(-Math.PI / 2);

    const group = new THREE.Group();
    let n = 0;
    let guard = 0;
    while (n < 46 && guard < 600) {
      guard++;
      const cx = (r() - 0.5) * 26;
      const cz = 2 + r() * 11;
      if (Math.abs(cx) < 2.2 && cz < 10) continue;
      const cluster = 1 + Math.floor(r() * 3);
      for (let k = 0; k < cluster; k++) {
        const leaf = new THREE.Mesh(leafGeo, mat);
        leaf.position.set(cx + (r() - 0.5) * 0.9, 0.028 + r() * 0.006, cz + (r() - 0.5) * 0.9);
        leaf.rotation.y = r() * Math.PI * 2;
        const s = 0.7 + r() * 0.7;
        leaf.scale.set(s, 1, s);
        leaf.userData.phase = r() * 10;
        leaf.userData.baseY = leaf.position.y;
        group.add(leaf);
        n++;
        if (r() > 0.86) {
          const fl = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.12, 7), flowerMat);
          fl.position.copy(leaf.position).setY(0.09);
          group.add(fl);
        }
      }
    }
    this.lilyGroup = group;
    this.group.add(group);
  }

  // ---------- 岸边的灯 ----------
  _lamp() {
    const g = new THREE.Group();
    const postMat = new THREE.MeshStandardMaterial({ color: 0x4a4038, roughness: 0.7 });

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 2.1, 8), postMat);
    post.position.y = 1.05;
    post.castShadow = true;
    g.add(post);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.05), postMat);
    arm.position.set(0.22, 2.05, 0);
    g.add(arm);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffe2b0, emissive: 0xffb45e, emissiveIntensity: 1.6, roughness: 0.4
    });
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.16), bulbMat);
    bulb.position.set(0.44, 1.92, 0);
    g.add(bulb);
    this.lampMat = bulbMat;

    const light = new THREE.PointLight(0xffbb77, 8, 9, 2);
    light.position.set(0.44, 1.9, 0);
    g.add(light);
    this.lampLight = light;

    g.position.set(-1.9, 0.55, 9.6);
    this.group.add(g);
  }

  // ---------- 菜园 ----------
  _garden() {
    const x0 = -13.8, x1 = -10.6, z0 = 22.6, z1 = 25.4;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const gy = shoreHeight(cx, cz);

    const soil = new THREE.Mesh(
      new THREE.PlaneGeometry(x1 - x0 - 0.3, z1 - z0 - 0.3),
      new THREE.MeshStandardMaterial({ color: 0x5a4836, roughness: 1 })
    );
    soil.rotation.x = -Math.PI / 2;
    soil.position.set(cx, gy + 0.035, cz);
    soil.receiveShadow = true;
    this.group.add(soil);

    // 垄
    for (let i = 0; i < 4; i++) {
      const row = new THREE.Mesh(
        new THREE.BoxGeometry(x1 - x0 - 0.5, 0.09, 0.4),
        new THREE.MeshStandardMaterial({ color: 0x4d3d2d, roughness: 1 })
      );
      row.position.set(cx, gy + 0.075, z0 + 0.55 + i * 0.6);
      this.group.add(row);
    }

    // 篱笆
    const postMat = new THREE.MeshStandardMaterial({ color: 0x7a6448, roughness: 0.95 });
    const mkPost = (px, pz) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.62, 0.07), postMat);
      p.position.set(px, shoreHeight(px, pz) + 0.31, pz);
      p.castShadow = true;
      this.group.add(p);
    };
    for (let x = x0; x <= x1 + 0.01; x += 0.8) { mkPost(x, z0); mkPost(x, z1); }
    for (let z = z0; z <= z1 + 0.01; z += 0.8) { mkPost(x0, z); mkPost(x1, z); }
    for (const z of [z0, z1]) {
      for (const y of [0.24, 0.46]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.045, 0.03), postMat);
        rail.position.set(cx, gy + y, z);
        this.group.add(rail);
      }
    }
    for (const x of [x0, x1]) {
      for (const y of [0.24, 0.46]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.045, z1 - z0), postMat);
        rail.position.set(x, gy + y, cz);
        this.group.add(rail);
      }
    }

    // 白菜
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x5f7c46, roughness: 0.92 });
    const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x71905a, roughness: 0.92 });
    const r = rng(113);
    for (let i = 0; i < 4; i++) {
      for (let k = 0; k < 6; k++) {
        const px = x0 + 0.5 + k * 0.48;
        const pz = z0 + 0.55 + i * 0.6;
        const cab = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 6), k % 2 ? leafMat : leafMat2);
        cab.position.set(px + (r() - 0.5) * 0.06, gy + 0.2, pz);
        cab.scale.set(1, 0.7, 1);
        cab.rotation.y = r() * 3;
        this.group.add(cab);
      }
    }

    // 靠墙的锄头
    const hoe = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.15, 6), this.matWood());
    hoe.position.set(x1 - 0.15, gy + 0.6, z0 + 0.2);
    hoe.rotation.z = 0.32;
    this.group.add(hoe);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.03), this.matIron());
    blade.position.set(x1 + 0.04, gy + 0.16, z0 + 0.2);
    blade.rotation.z = 0.32;
    this.group.add(blade);

    this.gardenBox = { x0: x0 - 0.1, x1: x1 + 0.1, z0: z0 - 0.1, z1: z1 + 0.1 };
  }

  matWood() {
    this._wood = this._wood || new THREE.MeshStandardMaterial({ color: 0x7c6549, roughness: 0.95 });
    return this._wood;
  }

  matIron() {
    this._iron = this._iron || new THREE.MeshStandardMaterial({ color: 0x53565a, roughness: 0.6, metalness: 0.5 });
    return this._iron;
  }

  // ---------- 柴堆 ----------
  _woodpile() {
    const baseX = WORLD.house.x + 6.0;
    const baseZ = WORLD.house.z + 2.2;
    const r = rng(127);
    const logMat = new THREE.MeshStandardMaterial({ color: 0x7b6344, roughness: 0.98 });
    const endMat = new THREE.MeshStandardMaterial({ color: 0xa89170, roughness: 0.95 });

    for (let row = 0; row < 4; row++) {
      const n = 4 - Math.floor(row / 2);
      for (let i = 0; i < n; i++) {
        const log = new THREE.Group();
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.86, 7), logMat);
        body.rotation.x = Math.PI / 2;
        body.castShadow = true;
        log.add(body);
        const cap = new THREE.Mesh(new THREE.CircleGeometry(0.086, 7), endMat);
        cap.position.z = 0.44;
        log.add(cap);
        log.position.set(
          baseX + (r() - 0.5) * 0.05,
          0.14 + row * 0.16,
          baseZ + (i - n / 2) * 0.2
        );
        log.rotation.y = (r() - 0.5) * 0.12;
        this.group.add(log);
      }
    }
    // 一点碎木屑
    const chips = new THREE.Mesh(
      new THREE.CircleGeometry(0.5, 12),
      new THREE.MeshStandardMaterial({ color: 0x6a5638, roughness: 1, transparent: true, opacity: 0.55 })
    );
    chips.rotation.x = -Math.PI / 2;
    chips.position.set(baseX, shoreHeight(baseX, baseZ) + 0.02, baseZ);
    this.group.add(chips);

    this.woodBox = { x0: baseX - 0.55, x1: baseX + 0.55, z0: baseZ - 0.75, z1: baseZ + 0.75 };
  }

  // ---------- 晾衣绳 ----------
  _laundry() {
    const z = 19.4;
    const x0 = 0.4, x1 = 3.6;
    const mat = new THREE.MeshStandardMaterial({ color: 0x6f5c46, roughness: 0.95 });

    for (const x of [x0, x1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.0, 8), mat);
      post.position.set(x, shoreHeight(x, z) + 1.0, z);
      post.castShadow = true;
      this.group.add(post);
    }
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, x1 - x0, 5), mat);
    line.rotation.z = Math.PI / 2;
    line.position.set((x0 + x1) / 2, shoreHeight((x0 + x1) / 2, z) + 1.92, z);
    this.group.add(line);

    const cloths = [
      { x: 1.1, w: 0.56, h: 0.72, c: 0xd8d2c2 },
      { x: 1.9, w: 0.44, h: 0.56, c: 0xa9bcc2 },
      { x: 2.7, w: 0.62, h: 0.64, c: 0xd8bfa0 }
    ];
    for (const cl of cloths) {
      const geo = new THREE.PlaneGeometry(cl.w, cl.h, 3, 4);
      geo.translate(0, -cl.h / 2, 0);
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        color: cl.c, roughness: 0.98, side: THREE.DoubleSide
      }));
      m.position.set(cl.x, shoreHeight(cl.x, z) + 1.9, z);
      m.castShadow = true;
      m.userData.phase = Math.random() * 6.28;
      this.group.add(m);
      this.wash.push(m);
    }
  }

  // ---------- 水面的鸭子 ----------
  _ducks() {
    const spots = [
      { x: 4.6, z: 2.2, s: 1.0 },
      { x: -6.8, z: 0.4, s: 0.86 },
      { x: 10.4, z: -3.4, s: 0.92 }
    ];

    for (let i = 0; i < spots.length; i++) {
      const sp = spots[i];
      const g = new THREE.Group();

      const bodyMat = new THREE.MeshStandardMaterial({ color: i === 1 ? 0xe8e2d4 : 0x8a7455, roughness: 0.85 });
      const headMat = new THREE.MeshStandardMaterial({ color: i === 1 ? 0xf2ecdc : 0x4f5a46, roughness: 0.8 });

      const body = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), bodyMat);
      body.scale.set(1, 0.6, 1.4);
      body.castShadow = true;
      g.add(body);

      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.18, 8), bodyMat);
      tail.rotation.x = -1.1;
      tail.position.set(0, 0.06, -0.28);
      g.add(tail);

      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.2, 8), headMat);
      neck.position.set(0, 0.17, 0.18);
      g.add(neck);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), headMat);
      head.position.set(0, 0.28, 0.2);
      g.add(head);

      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.1, 6),
        new THREE.MeshStandardMaterial({ color: 0xd9a24a, roughness: 0.6 }));
      beak.rotation.x = Math.PI / 2;
      beak.position.set(0, 0.27, 0.31);
      g.add(beak);

      g.scale.setScalar(sp.s);
      g.position.set(sp.x, 0.04, sp.z);
      this.group.add(g);
      this.ducks.push({
        g, base: { x: sp.x, z: sp.z }, phase: i * 2.1, t: i * 0.7,
        speed: 0.16 + i * 0.03
      });
    }
  }

  // ---------- 蜻蜓 ----------
  _dragonflies() {
    const spots = [
      { x: -4.0, z: 9.4 }, { x: 3.5, z: 8.9 },
      { x: -9.5, z: 10.2 }, { x: 7.0, z: 9.8 }
    ];
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3f6a6a, roughness: 0.5, metalness: 0.2 });
    const wingMat = new THREE.MeshBasicMaterial({
      color: 0xdfeef0, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false
    });

    for (let i = 0; i < spots.length; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.16, 5), bodyMat);
      body.rotation.x = Math.PI / 2;
      g.add(body);
      const wings = [];
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const w = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.045), wingMat);
        w.position.set(sx * 0.075, 0.02, sz * 0.04);
        w.rotation.z = sx * 0.2;
        g.add(w);
        wings.push(w);
      }
      const sp = spots[i];
      g.position.set(sp.x, 1.15 + i * 0.1, sp.z);
      this.group.add(g);
      this.dragonflies.push({ g, wings, base: sp, phase: i * 1.7 });
    }
  }

  // ---------- 萤火虫 ----------
  _fireflies() {
    const n = 110;
    const pos = new Float32Array(n * 3);
    const base = new Float32Array(n * 3);
    const r = rng(149);

    for (let i = 0; i < n; i++) {
      const x = (r() - 0.5) * 34;
      const z = 9.2 + Math.pow(r(), 0.8) * 15;
      const y = shoreHeight(x, z) + 0.4 + r() * 1.6;
      base[i * 3] = x;
      base[i * 3 + 1] = y;
      base[i * 3 + 2] = z;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffd88a, size: 0.11, sizeAttenuation: true,
      transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.group.add(pts);

    this.fireflies = pts;
    this.ffBase = base;
    this.ffPhase = new Float32Array(n).map(() => Math.random() * 6.28);
  }

  // ---------- 碰撞（菜园、柴堆） ----------
  registerSolids(player) {
    if (!player) return;
    if (this.gardenBox) {
      player.addSolid(this.gardenBox.x0, this.gardenBox.x1, this.gardenBox.z0, this.gardenBox.z1);
    }
    if (this.woodBox) {
      player.addSolid(this.woodBox.x0, this.woodBox.x1, this.woodBox.z0, this.woodBox.z1);
    }
  }

  // ---------- 时段 ----------
  setTimeOfDay(cfg) {
    // 连续时间：night / dusk 是 0-1 的权重；老的四档配置会自动兜底
    const night = cfg.night ?? (cfg.key === 'night' ? 1 : 0);
    const dusk = cfg.dusk ?? (cfg.key === 'dusk' ? 1 : 0);
    const lp = (day, warm, dark) => {
      const base = day + (warm - day) * dusk * 0.7;
      return base + (dark - base) * night;
    };

    this.windowMats.forEach((m) => { m.emissiveIntensity = lp(0.35, 1.3, 1.8); });
    if (this.lampMat) this.lampMat.emissiveIntensity = lp(0.2, 1.6, 2.4);
    if (this.lampLight) this.lampLight.intensity = lp(1.5, 7, 14);
    if (this.houseLight) this.houseLight.intensity = lp(2, 6, 10);

    if (this.fireflies) {
      this.fireflies.material.opacity = Math.min(1, night * 0.95 + dusk * 0.3);
      this.fireflies.visible = night > 0.04 || dusk > 0.12;
    }
    for (const d of this.dragonflies) d.g.visible = night < 0.62;

    if (this.groundMat) {
      const day = new THREE.Color(0x6f7f52);
      const warm = new THREE.Color(0x6b7350);
      const dark = new THREE.Color(0x39422f);
      this.groundMat.color.copy(day).lerp(warm, dusk * 0.7).lerp(dark, night);
    }
    if (this.mountainMats) {
      const k = lp(1.0, 0.55, 0.22);
      for (const m of this.mountainMats) {
        m.mat.color.copy(m.base).multiplyScalar(k);
      }
    }
  }

  update(dt, time) {
    if (this.windU) this.windU.uTime.value = time;
    if (this.reedUniforms) this.reedUniforms.uTime.value = time;

    if (this.boat) {
      const b = this.boat;
      b.position.y = this._boatBase.y + Math.sin(time * 0.85) * 0.035;
      b.rotation.z = Math.sin(time * 0.62) * 0.022;
      b.rotation.x = Math.sin(time * 0.48 + 1.2) * 0.014;
    }

    if (this.lilyGroup) {
      for (const leaf of this.lilyGroup.children) {
        if (leaf.userData.baseY === undefined) continue;
        leaf.position.y = leaf.userData.baseY + Math.sin(time * 0.9 + leaf.userData.phase) * 0.006;
      }
    }

    // 晾着的布
    for (const w of this.wash) {
      w.rotation.x = Math.sin(time * 1.4 + w.userData.phase) * 0.07;
      w.rotation.y = Math.sin(time * 0.9 + w.userData.phase) * 0.12;
    }

    // 鸭子慢慢地划
    for (const d of this.ducks) {
      d.t += dt * d.speed;
      const nx = d.base.x + Math.sin(d.t + d.phase) * 2.4;
      const nz = d.base.z + Math.cos(d.t * 0.7 + d.phase) * 1.2;
      const dx = nx - d.g.position.x;
      const dz = nz - d.g.position.z;
      d.g.position.set(nx, 0.035 + Math.sin(time * 1.2 + d.phase) * 0.018, nz);
      if (dx * dx + dz * dz > 0.00002) {
        d.g.rotation.y = Math.atan2(dx, dz);
      }
    }

    // 蜻蜓：绕着小圈飞
    for (const df of this.dragonflies) {
      const t = time * 0.55 + df.phase;
      df.g.position.set(
        df.base.x + Math.sin(t) * 1.1,
        1.12 + Math.sin(t * 2.1) * 0.16 + df.phase * 0.02,
        df.base.z + Math.cos(t * 0.8) * 0.8
      );
      df.g.rotation.y = Math.atan2(Math.cos(t), -Math.sin(t * 0.8));
      const flap = Math.sin(time * 34 + df.phase) * 0.5;
      df.wings[0].rotation.z = 0.2 + flap;
      df.wings[1].rotation.z = -0.2 - flap;
      df.wings[2].rotation.z = 0.2 - flap;
      df.wings[3].rotation.z = -0.2 + flap;
    }

    // 萤火虫：轻轻飘，亮灭由材质整体控制
    if (this.fireflies && this.fireflies.visible) {
      const arr = this.fireflies.geometry.attributes.position.array;
      for (let i = 0; i < arr.length / 3; i++) {
        const ph = this.ffPhase[i];
        arr[i * 3] = this.ffBase[i * 3] + Math.sin(time * 0.42 + ph) * 0.55;
        arr[i * 3 + 1] = this.ffBase[i * 3 + 1] + Math.sin(time * 0.75 + ph * 1.7) * 0.3;
        arr[i * 3 + 2] = this.ffBase[i * 3 + 2] + Math.cos(time * 0.36 + ph) * 0.55;
      }
      this.fireflies.geometry.attributes.position.needsUpdate = true;
    }

    void dt;
  }
}
