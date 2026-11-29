import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/utils.js';

/**
 * 鱼竿 / 鱼线 / 浮标
 * 竿子挂在相机上，弯曲用顶点着色器实现，开销极低。
 */
export class Rod {
  constructor(camera, scene) {
    this.camera = camera;
    this.scene = scene;

    this.uniforms = {
      uBend: { value: new THREE.Vector2(0, 0) }
    };

    this.root = new THREE.Group();
    this.basePos = new THREE.Vector3(0.40, -0.46, -0.15);
    this.baseRot = new THREE.Euler(-0.97, 0.26, 0.36);
    this.stowPos = new THREE.Vector3(0.26, -0.98, 0.06);
    this.stowRot = new THREE.Euler(-2.42, 0.62, 1.02);
    this.root.position.copy(this.basePos);
    this.root.rotation.copy(this.baseRot);
    camera.add(this.root);

    // VR：竿挂在右手柄上，竿梢朝前上方；收起时直接沉下去藏掉
    this.vrMode = false;
    this.vrBasePos = new THREE.Vector3(0.005, 0.035, 0.02);
    this.vrBaseRot = new THREE.Euler(-1.32, 0, 0);
    this.vrStowPos = new THREE.Vector3(0, -0.7, 0);
    this.vrStowRot = new THREE.Euler(-1.32, 0, 0);

    this.stowed = false;      // 是否收起来了
    this._stow = 0;           // 0 = 拿在手上，1 = 收起来

    this._buildRod();
    this._buildLine();
    this._buildFloat();
  }

  /** 收竿 / 取竿 */
  setStowed(v) {
    if (this.stowed === v) return false;
    this.stowed = v;
    return true;
  }

  _buildRod() {
    const L = 1.34;

    const geo = new THREE.CylinderGeometry(0.0028, 0.010, L, 7, 20);
    geo.translate(0, L / 2, 0);

    const mat = new THREE.MeshStandardMaterial({
      color: 0x63686e, roughness: 0.55, metalness: 0.28
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uBend = this.uniforms.uBend;
      shader.vertexShader = 'uniform vec2 uBend;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float k = clamp(position.y / 1.34, 0.0, 1.0);
          float kk = k * k;
          transformed.x += uBend.x * kk * 0.62;
          transformed.z += uBend.y * kk * 0.62;
        }`
      );
    };

    const rod = new THREE.Mesh(geo, mat);
    rod.frustumCulled = false;
    this.root.add(rod);

    // 握把
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x5c4530, roughness: 0.85 });
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.24, 10), gripMat);
    grip.position.y = 0.15;
    this.root.add(grip);

    // 卷线器
    const reelMat = new THREE.MeshStandardMaterial({ color: 0x8d8f92, roughness: 0.35, metalness: 0.7 });
    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.04, 14), reelMat);
    reel.rotation.z = Math.PI / 2;
    reel.position.set(0, 0.21, -0.05);
    this.root.add(reel);

    const knob = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.05, 0.012), reelMat);
    knob.position.set(0.025, 0.21, -0.05);
    this.root.add(knob);
    this.knob = knob;

    // 导环（几个小圆环）
    const ringMat = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.3, metalness: 0.8 });
    for (let i = 1; i <= 3; i++) {
      const t = i / 4;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0028, 4, 10), ringMat);
      ring.position.set(0, L * t, 0);
      ring.rotation.x = Math.PI / 2;
      this.root.add(ring);
    }

    this.rodLength = L;
  }

  _buildLine() {
    this.lineSegs = 26;
    const n = (this.lineSegs + 1) * 2;
    const pos = new Float32Array(n * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setDrawRange(0, this.lineSegs * 6);

    const idx = [];
    for (let i = 0; i < this.lineSegs; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(idx);

    const mat = new THREE.MeshBasicMaterial({
      color: 0xe8e8e8,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    this.line = new THREE.Mesh(geo, mat);
    this.line.frustumCulled = false;
    this.line.renderOrder = 4;
    this.line.visible = false;
    this.scene.add(this.line);
  }

  _buildFloat() {
    const g = new THREE.Group();

    const white = new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.55 });
    const red = new THREE.MeshStandardMaterial({
      color: 0xd6422e, roughness: 0.5, emissive: 0x8a1a10, emissiveIntensity: 0.35
    });

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.085, 10), white);
    body.position.y = 0.042;
    g.add(body);

    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.008, 0.075, 8), red);
    tip.position.y = 0.12;
    g.add(tip);

    const bottom = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.05, 8), white);
    bottom.position.y = -0.024;
    bottom.rotation.x = Math.PI;
    g.add(bottom);

    g.visible = false;
    this.scene.add(g);
    this.float = g;

    this.floatState = {
      pos: new THREE.Vector3(),
      dip: 0,
      phase: 0
    };
  }

  get tipWorld() {
    const p = new THREE.Vector3(0, this.rodLength, 0);
    this.root.updateWorldMatrix(true, false);
    return this.root.localToWorld(p);
  }

  getTipBend() {
    return this.uniforms.uBend.value;
  }

  setBend(x, y) {
    this.uniforms.uBend.value.set(x, y);
  }

  showFloat(pos) {
    this.float.visible = true;
    this.floatState.pos.copy(pos);
    this.line.visible = true;
  }

  hideFloat() {
    this.float.visible = false;
    this.line.visible = false;
  }

  /** 更新鱼线（悬链线） */
  updateLine(target, sag = 0.14, width = 0.0075) {
    if (!this.line.visible) return;
    const a = this.tipWorld;
    const b = target;
    const n = this.lineSegs;
    const arr = this.line.geometry.attributes.position.array;
    const camPos = this.camera.getWorldPosition(new THREE.Vector3());

    const tmp = new THREE.Vector3();
    const tan = new THREE.Vector3();

    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      tmp.lerpVectors(a, b, t);
      // 抛物线垂度
      tmp.y -= Math.sin(t * Math.PI) * sag * (1 - t * 0.15);
      pts.push(tmp.clone());
    }

    for (let i = 0; i <= n; i++) {
      const p = pts[i];
      const pPrev = pts[Math.max(0, i - 1)];
      const pNext = pts[Math.min(n, i + 1)];
      tan.subVectors(pNext, pPrev).normalize();
      const view = camPos.clone().sub(p).normalize();
      const side = new THREE.Vector3().crossVectors(tan, view).normalize();
      if (side.lengthSq() < 0.001) side.set(0, 1, 0);
      side.multiplyScalar(width * 0.5);

      const o = i * 6;
      arr[o] = p.x + side.x;
      arr[o + 1] = p.y + side.y;
      arr[o + 2] = p.z + side.z;
      arr[o + 3] = p.x - side.x;
      arr[o + 4] = p.y - side.y;
      arr[o + 5] = p.z - side.z;
    }

    this.line.geometry.attributes.position.needsUpdate = true;
    this.line.geometry.computeBoundingSphere();
  }

  setFloatPos(pos) {
    this.floatState.pos.copy(pos);
  }

  update(dt, time, state) {
    // 收竿 / 取竿：从手里翻下去，收到位就藏起来，免得竿梢扫到镜头
    this._stow = damp(this._stow, this.stowed ? 1 : 0, 10, dt);
    const k = this._stow;
    const bp = this.vrMode ? this.vrBasePos : this.basePos;
    const br = this.vrMode ? this.vrBaseRot : this.baseRot;
    const sp = this.vrMode ? this.vrStowPos : this.stowPos;
    const sr = this.vrMode ? this.vrStowRot : this.stowRot;
    this.root.position.lerpVectors(bp, sp, k);
    this.root.rotation.set(
      lerp(br.x, sr.x, k),
      lerp(br.y, sr.y, k),
      lerp(br.z, sr.z, k)
    );
    this.root.visible = k < 0.9;

    // state: { bend, bob, dip, sink }
    const bs = state?.bend || { x: 0, y: 0 };
    const cur = this.uniforms.uBend.value;
    cur.x = damp(cur.x, bs.x, 8, dt);
    cur.y = damp(cur.y, bs.y, 8, dt);

    if (this.knob) this.knob.rotation.x += dt * (state?.reel || 0) * 14;

    if (this.float.visible) {
      const f = this.floatState;
      const bob = Math.sin(time * 1.9 + f.phase) * 0.008;
      const baseY = state?.sink ?? 0;
      this.float.position.copy(f.pos);
      this.float.position.y = baseY + bob - (state?.dip || 0);
      // 浮标在水中略倾斜
      this.float.rotation.z = Math.sin(time * 1.3 + f.phase) * 0.05 + (state?.tilt || 0);
      this.float.rotation.x = Math.sin(time * 1.1) * 0.04;
    }
    void clamp;
  }
}
