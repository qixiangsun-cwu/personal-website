import * as THREE from 'three';
import { FISH } from '../config.js';
import { rand, rng, clamp } from '../core/utils.js';

/** 用基础几何拼一条鱼 */
function makeFishMesh(type) {
  const g = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: type.body,
    roughness: 0.42,
    metalness: 0.18,
    flatShading: false
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: type.belly,
    roughness: 0.5,
    metalness: 0.1
  });
  const finMat = new THREE.MeshStandardMaterial({
    color: type.fin,
    roughness: 0.6,
    metalness: 0.05,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92
  });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), bodyMat);
  body.scale.set(0.36, 0.52, 1.0);
  g.add(body);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), bellyMat);
  belly.scale.set(0.32, 0.38, 0.96);
  belly.position.y = -0.07;
  g.add(belly);

  // 尾
  const tailGeo = new THREE.BufferGeometry();
  tailGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, -0.42,
    0, 0.42, -0.95,
    0, 0, -0.72,
    0, 0, -0.42,
    0, 0, -0.72,
    0, -0.42, -0.95
  ], 3));
  tailGeo.computeVertexNormals();
  const tail = new THREE.Mesh(tailGeo, finMat);
  g.add(tail);

  // 背鳍
  const dorsalGeo = new THREE.BufferGeometry();
  dorsalGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0.26, 0.24,
    0, 0.52, -0.06,
    0, 0.24, -0.22
  ], 3));
  dorsalGeo.computeVertexNormals();
  const dorsal = new THREE.Mesh(dorsalGeo, finMat);
  g.add(dorsal);

  // 胸鳍
  for (const s of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.CircleGeometry(0.16, 6, 0, Math.PI), finMat);
    fin.position.set(s * 0.15, -0.02, 0.12);
    fin.rotation.set(0.4, s * 0.9, s * 0.5);
    g.add(fin);
  }

  // 眼睛
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.2 });
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), eyeMat);
    eye.position.set(s * 0.14, 0.08, 0.36);
    g.add(eye);
  }

  // 稀有鱼微光
  if (type.glow) {
    const glowMat = new THREE.MeshBasicMaterial({
      color: type.glow, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8), glowMat);
    halo.scale.set(0.8, 0.7, 1.6);
    g.add(halo);
  }

  g.userData.isFish = true;
  return g;
}

class FishAgent {
  constructor(type, pos, seed) {
    this.type = type;
    this.mesh = makeFishMesh(type);
    const len = rand(type.len[0], type.len[1]);
    this.size = len;
    this.mesh.scale.setScalar(len * 1.55);
    this.mesh.position.copy(pos);

    this.angle = rand(0, Math.PI * 2);
    this.speed = rand(0.28, 0.6) * (0.7 + type.fight * 0.7);
    this.baseY = pos.y;
    this.phase = rand(0, 10);
    this.wander = rng(seed);
    this.state = 'wander';
    this.target = null;
    this.caught = false;
    this.home = pos.clone();
    this.radius = rand(4, 16);
  }

  seek(p, dt, strength = 1) {
    const dir = p.clone().sub(this.mesh.position);
    const want = Math.atan2(dir.x, dir.z);
    let d = want - this.angle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.angle += d * clamp(2.6 * strength * dt, 0, 1);
  }

  update(dt, time, bait) {
    const p = this.mesh.position;

    if (this.state === 'wander') {
      // 缓慢游荡，偶尔换向
      this.angle += (this.wander() - 0.5) * 0.9 * dt;
      // 离家太远就回头
      if (p.distanceTo(this.home) > this.radius) {
        this.seek(this.home, dt, 0.8);
      }
      p.x += Math.sin(this.angle) * this.speed * dt;
      p.z += Math.cos(this.angle) * this.speed * dt;
      p.y += Math.sin(time * 0.7 + this.phase) * 0.12 * dt;
      p.y = clamp(p.y, -3.4, -0.32);

      if (bait) {
        const d = p.distanceTo(bait);
        if (d < 9) {
          this.state = 'approach';
          this.target = bait;
        }
      }
    } else if (this.state === 'approach') {
      this.seek(this.target, dt, 1.15);
      p.x += Math.sin(this.angle) * this.speed * 1.5 * dt;
      p.z += Math.cos(this.angle) * this.speed * 1.5 * dt;
      const wantY = this.target.y + 0.16;
      p.y += (wantY - p.y) * clamp(2.4 * dt, 0, 1);

      if (p.distanceTo(this.target) > 11) {
        this.state = 'wander';
        this.home.copy(p);
      }
    } else if (this.state === 'hooked') {
      // 被钩住：在浮标附近横向挣扎
      const t = Math.sin(time * 5.2 + this.phase) * 0.5 + Math.sin(time * 2.7) * 0.5;
      const base = this.hookPoint;
      p.x = base.x + t * (0.35 + this.type.fight * 0.8);
      p.z = base.z + Math.cos(time * 4.1 + this.phase) * (0.2 + this.type.fight * 0.5);
      p.y = -0.18 + Math.sin(time * 6.4) * 0.1;
      this.angle = Math.atan2(
        Math.cos(time * 5.2 + this.phase),
        -Math.sin(time * 4.1 + this.phase)
      );
    } else if (this.state === 'landed') {
      p.y += (1.15 - p.y) * clamp(3.2 * dt, 0, 1);
    }

    // 朝向
    this.mesh.rotation.y = this.angle;
    // 起伏与摆尾
    const bob = Math.sin(time * 2.1 + this.phase) * 0.04;
    this.mesh.rotation.z = Math.sin(time * 3.4 + this.phase) * 0.06 + bob * 0.4;
    this.mesh.rotation.x = Math.sin(time * 1.7 + this.phase) * 0.04;
  }
}

/**
 * 鱼群：负责生成、游动、被吸引
 */
export class FishSchool {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.fishes = [];
    this.baitFish = null;
    this.timeKey = 'dawn';
    this._seed = 100;
  }

  reset(timeKey) {
    this.timeKey = timeKey;
    this.clear();
    const pool = FISH.filter((f) => f.times.includes(timeKey));

    const spawn = (type) => {
      const pos = new THREE.Vector3(rand(-22, 22), rand(-2.2, -0.6), rand(-14, 8));
      if (Math.abs(pos.x) < 2 && pos.z > -3) pos.x += 4;
      const agent = new FishAgent(type, pos, this._seed++);
      this.group.add(agent.mesh);
      this.fishes.push(agent);
    };

    // 每个时段的水里都保证有各类鱼各一条，剩下的按稀有度补齐
    pool.forEach(spawn);
    const weighted = [];
    for (const f of pool) {
      const w = f.rarity === 1 ? 6 : f.rarity === 2 ? 4 : f.rarity === 3 ? 2 : 1;
      for (let k = 0; k < w; k++) weighted.push(f);
    }
    for (let i = 0; i < 11; i++) {
      spawn(weighted[Math.floor(Math.random() * weighted.length)] || pool[0]);
    }
  }

  clear() {
    for (const f of this.fishes) {
      this.group.remove(f.mesh);
      f.mesh.traverse((o) => {
        if (o.isMesh) {
          o.geometry?.dispose();
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material?.dispose();
        }
      });
    }
    this.fishes = [];
    this.baitFish = null;
  }

  /** 临时生成一条鱼（鱼群不在附近时兜底） */
  spawnVirtual(type, pos) {
    const agent = new FishAgent(type, pos, this._seed++);
    agent.state = 'approach';
    agent.target = pos.clone();
    this.group.add(agent.mesh);
    this.fishes.push(agent);
    return agent;
  }

  /** 在目标点附近生成一条鱼，并向鱼饵游过去 */
  spawnApproach(type, target, fromDist = 4) {
    const ang = rand(0, Math.PI * 2);
    const pos = new THREE.Vector3(
      target.x + Math.sin(ang) * fromDist,
      -0.9,
      target.z + Math.cos(ang) * fromDist
    );
    const agent = new FishAgent(type, pos, this._seed++);
    agent.state = 'approach';
    agent.target = target.clone();
    this.group.add(agent.mesh);
    this.fishes.push(agent);
    return agent;
  }

  /** 当前最靠近鱼饵的鱼 */
  nearest(point, maxD = 3) {
    let best = null;
    let bd = maxD;
    for (const f of this.fishes) {
      if (f.state === 'landed') continue;
      const d = f.mesh.position.distanceTo(point);
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }

  /** 让鱼群注意到鱼饵 */
  setBait(point) {
    this.bait = point;
  }

  /** 收线：把还在往浮标游的鱼放回游荡状态 */
  clearBait() {
    this.bait = null;
    for (const f of this.fishes) {
      if (f.state === 'approach') {
        f.state = 'wander';
        f.target = null;
        f.home.copy(f.mesh.position);
      }
    }
  }

  hook(fish, point) {
    if (!fish) return;
    fish.state = 'hooked';
    fish.hookPoint = point.clone();
    this.baitFish = fish;
  }

  land(fish) {
    if (!fish) return;
    fish.state = 'landed';
  }

  release(fish) {
    if (!fish) return;
    fish.state = 'wander';
    fish.home.copy(fish.mesh.position);
    this.baitFish = null;
  }

  /** 让一条鱼消失（收回） */
  remove(fish) {
    if (!fish) return;
    const i = this.fishes.indexOf(fish);
    if (i >= 0) this.fishes.splice(i, 1);
    this.group.remove(fish.mesh);
    this.baitFish = null;
  }

  update(dt, time) {
    for (const f of this.fishes) {
      f.update(dt, time, f.state === 'wander' ? this.bait : null);
    }
  }
}
