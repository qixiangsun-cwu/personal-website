import * as THREE from 'three';

/* 确定性随机，保证每次生成的森林一致 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const rnd = mulberry32(20261111);

export function rand(min, max) { return min + rnd() * (max - min); }
export function randInt(min, max) { return Math.floor(rand(min, max + 1)); }
export function pick(arr) { return arr[Math.floor(rnd() * arr.length)]; }

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/* 生成带文字的画布纹理（中文靠系统字体） */
export function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  return { canvas, ctx };
}

export function canvasTexture(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/* 柔和圆形光点贴图，用于萤火虫 / 星屑 */
export function glowSprite(inner = 'rgba(255,255,255,1)', outer = 'rgba(140,220,255,0)') {
  const { canvas, ctx } = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner);
  g.addColorStop(0.25, 'rgba(190,240,255,.85)');
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = canvasTexture(canvas);
  return tex;
}

/* 在两点之间放一条细光线 */
export function beamBetween(a, b, color, opacity = 0.35) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(0.012, 0.012, len, 4, 1, true);
  geo.translate(0, len / 2, 0);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(a);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

/* 程序化低多边形环（星盘、传送门） */
export function glowRing(radius, tube, color, segments = 48) {
  return new THREE.Mesh(
    new THREE.TorusGeometry(radius, tube, 8, segments),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.4, roughness: 0.4, metalness: 0.1 })
  );
}

export function fitHeight(obj) {
  const box = new THREE.Box3().setFromObject(obj);
  return box.getSize(new THREE.Vector3()).y;
}

export function disposeObject(obj) {
  obj.parent && obj.parent.remove(obj);
  obj.traverse?.((o) => {
    if (o.isMesh) {
      o.geometry?.dispose?.();
      if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose?.());
      else o.material?.dispose?.();
    }
  });
}
