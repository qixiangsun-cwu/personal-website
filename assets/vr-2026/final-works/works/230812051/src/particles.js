import * as THREE from 'three';
import { glowSprite, makeCanvas, canvasTexture, rand, rnd } from './util.js';

function makeLeafTexture() {
  const { canvas, ctx } = makeCanvas(64, 64);
  ctx.translate(32, 32);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(0, 0, 10, 26, Math.PI / 5, 0, Math.PI * 2);
  ctx.fill();
  const tex = canvasTexture(canvas);
  return tex;
}

export class Particles {
  constructor(scene) {
    this.scene = scene;

    /* ---------- 火花 / 星屑爆发 ---------- */
    this.sparkCount = 420;
    this.sparkState = [];
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.sparkCount * 3).fill(0), 3));
    sGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.sparkCount * 3), 3));
    for (let i = 0; i < this.sparkCount; i++) {
      this.sparkState.push({ life: 0, max: 1, vel: new THREE.Vector3(), pos: new THREE.Vector3(0, -999, 0), color: new THREE.Color() });
    }
    this.sparkGeo = sGeo;
    this.sparkMat = new THREE.PointsMaterial({
      size: 0.14, map: glowSprite(), transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true
    });
    this.sparks = new THREE.Points(sGeo, this.sparkMat);
    this.sparks.frustumCulled = false;
    scene.add(this.sparks);

    /* ---------- 落叶 ---------- */
    this.leafCount = 260;
    this.leafState = [];
    const lGeo = new THREE.BufferGeometry();
    lGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.leafCount * 3).fill(-999), 3));
    lGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.leafCount * 3), 3));
    for (let i = 0; i < this.leafCount; i++) {
      this.leafState.push({ active: false, life: 0, spin: 0, sway: 0, vel: new THREE.Vector3(), pos: new THREE.Vector3(0, -999, 0) });
    }
    this.leafGeo = lGeo;
    this.leafMat = new THREE.PointsMaterial({
      size: 0.22, map: makeLeafTexture(), transparent: true, depthWrite: false,
      color: 0x9fd98a, opacity: 0.9, sizeAttenuation: true
    });
    this.leaves = new THREE.Points(lGeo, this.leafMat);
    this.leaves.frustumCulled = false;
    scene.add(this.leaves);

    /* ---------- 萤火虫 ---------- */
    this.fireflyCount = 180;
    this.fireflyData = [];
    const fGeo = new THREE.BufferGeometry();
    const fPos = new Float32Array(this.fireflyCount * 3);
    const fCol = new Float32Array(this.fireflyCount * 3);
    const palette = [new THREE.Color(0x8ff5ff), new THREE.Color(0xb9a5ff), new THREE.Color(0xffe6a8), new THREE.Color(0x9dffc8)];
    for (let i = 0; i < this.fireflyCount; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 4 + rnd() * 34;
      const x = Math.cos(a) * r;
      const z = 18 - rnd() * 62;
      const y = 0.4 + rnd() * 3.2;
      fPos.set([x, y, z], i * 3);
      const color = palette[Math.floor(rnd() * palette.length)];
      fCol.set([color.r, color.g, color.b], i * 3);
      this.fireflyData.push({
        base: new THREE.Vector3(x, y, z),
        phase: rnd() * Math.PI * 2,
        speed: 0.3 + rnd() * 0.9,
        amp: 0.3 + rnd() * 0.9
      });
    }
    fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
    fGeo.setAttribute('color', new THREE.BufferAttribute(fCol, 3));
    this.fireflyMat = new THREE.PointsMaterial({
      size: 0.1, map: glowSprite(), transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, vertexColors: true, opacity: 0.95
    });
    this.fireflies = new THREE.Points(fGeo, this.fireflyMat);
    this.fireflies.frustumCulled = false;
    scene.add(this.fireflies);
    // 白天萤火虫几乎不可见，入夜后由 world 逐步调到 1
    this.fireflyNight = 1;

    /* ---------- 收尾星光雨 ---------- */
    this.rainCount = 700;
    const rGeo = new THREE.BufferGeometry();
    const rPos = new Float32Array(this.rainCount * 3);
    this.rainSpeed = new Float32Array(this.rainCount);
    for (let i = 0; i < this.rainCount; i++) {
      rPos.set([rand(-55, 55), rand(2, 42), rand(-62, 20)], i * 3);
      this.rainSpeed[i] = rand(0.6, 2.4);
    }
    rGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
    this.rainMat = new THREE.PointsMaterial({
      size: 0.2, map: glowSprite('rgba(255,255,255,1)', 'rgba(160,210,255,0)'), transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, color: 0xbfe6ff, opacity: 0
    });
    this.rain = new THREE.Points(rGeo, this.rainMat);
    this.rain.frustumCulled = false;
    scene.add(this.rain);
    this.rainOn = false;
  }

  burst(position, color = 0x8ff5ff, count = 26, power = 1.4) {
    const col = new THREE.Color(color);
    let spawned = 0;
    for (let i = 0; i < this.sparkCount && spawned < count; i++) {
      const s = this.sparkState[i];
      if (s.life > 0) continue;
      s.life = s.max = rand(0.6, 1.5);
      s.pos.copy(position);
      s.vel.set(rand(-1, 1), rand(0.2, 1.4), rand(-1, 1)).normalize().multiplyScalar(power * rand(0.5, 1.7));
      s.color.copy(col).offsetHSL(rand(-0.05, 0.05), 0, rand(-0.1, 0.25));
      spawned++;
    }
  }

  fallingLeaves(position, count = 5, gold = false) {
    let spawned = 0;
    for (let i = 0; i < this.leafCount && spawned < count; i++) {
      const l = this.leafState[i];
      if (l.active) continue;
      l.active = true;
      l.life = rand(4.5, 7);
      l.pos.set(position.x + rand(-1.4, 1.4), position.y + rand(2.5, 5.5), position.z + rand(-1.4, 1.4));
      l.vel.set(rand(-0.3, 0.3), rand(-0.7, -0.35), rand(-0.3, 0.3));
      l.sway = rnd() * Math.PI * 2;
      l.spin = rand(0.6, 1.6);
      spawned++;
    }
    if (gold) this.leafMat.color.setHex(0xffe08a);
  }

  startStarRain() {
    this.rainOn = true;
  }

  update(dt, time) {
    /* sparks */
    const sp = this.sparkGeo.attributes.position.array;
    const sc = this.sparkGeo.attributes.color.array;
    let any = false;
    for (let i = 0; i < this.sparkCount; i++) {
      const s = this.sparkState[i];
      if (s.life <= 0) { sp[i * 3 + 1] = -999; continue; }
      any = true;
      s.life -= dt;
      s.vel.y -= dt * 0.9;
      s.vel.multiplyScalar(1 - dt * 0.9);
      s.pos.addScaledVector(s.vel, dt);
      const k = Math.max(0, s.life / s.max);
      sp[i * 3] = s.pos.x; sp[i * 3 + 1] = s.pos.y; sp[i * 3 + 2] = s.pos.z;
      sc[i * 3] = s.color.r * k; sc[i * 3 + 1] = s.color.g * k; sc[i * 3 + 2] = s.color.b * k;
    }
    if (any) {
      this.sparkGeo.attributes.position.needsUpdate = true;
      this.sparkGeo.attributes.color.needsUpdate = true;
    }

    /* leaves */
    const lp = this.leafGeo.attributes.position.array;
    let leafDirty = false;
    for (let i = 0; i < this.leafCount; i++) {
      const l = this.leafState[i];
      if (!l.active) continue;
      leafDirty = true;
      l.life -= dt;
      l.sway += dt * l.spin;
      l.pos.x += (l.vel.x + Math.sin(l.sway) * 0.5) * dt;
      l.pos.y += l.vel.y * dt;
      l.pos.z += (l.vel.z + Math.cos(l.sway * 0.7) * 0.4) * dt;
      if (l.life <= 0 || l.pos.y < 0.05) {
        l.active = false;
        lp[i * 3 + 1] = -999;
        continue;
      }
      lp[i * 3] = l.pos.x; lp[i * 3 + 1] = l.pos.y; lp[i * 3 + 2] = l.pos.z;
    }
    if (leafDirty) this.leafGeo.attributes.position.needsUpdate = true;

    /* fireflies */
    const fp = this.fireflies.geometry.attributes.position.array;
    for (let i = 0; i < this.fireflyCount; i++) {
      const f = this.fireflyData[i];
      fp[i * 3] = f.base.x + Math.sin(time * f.speed + f.phase) * f.amp;
      fp[i * 3 + 1] = f.base.y + Math.sin(time * f.speed * 1.7 + f.phase * 1.3) * f.amp * 0.6;
      fp[i * 3 + 2] = f.base.z + Math.cos(time * f.speed * 0.8 + f.phase) * f.amp;
    }
    this.fireflies.geometry.attributes.position.needsUpdate = true;
    this.fireflyMat.opacity = (0.7 + Math.sin(time * 1.4) * 0.18) * (0.12 + 0.88 * this.fireflyNight);

    /* star rain */
    if (this.rainOn) {
      this.rainMat.opacity = Math.min(0.95, this.rainMat.opacity + dt * 0.4);
      const rp = this.rain.geometry.attributes.position.array;
      for (let i = 0; i < this.rainCount; i++) {
        rp[i * 3 + 1] -= this.rainSpeed[i] * dt;
        if (rp[i * 3 + 1] < 0.2) rp[i * 3 + 1] = rand(24, 44);
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
  }
}
