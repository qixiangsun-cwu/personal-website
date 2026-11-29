import * as THREE from 'three';

export const FONT_STACK = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Heiti SC", sans-serif';

/** 创建一个离屏画布 */
export function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * 可动态重绘的贴图面板。
 * 用 canvas 画内容，再贴到 plane / sprite 上，因此在 VR 头显里完全可见。
 */
export class CanvasPanel {
  /**
   * @param {number} pxW 画布像素宽
   * @param {number} pxH 画布像素高
   * @param {number} worldW 世界单位宽（米）
   * @param {number} worldH 世界单位高（米）
   */
  constructor(pxW, pxH, worldW, worldH, opts = {}) {
    this.pxW = pxW;
    this.pxH = pxH;
    this.canvas = makeCanvas(pxW, pxH);
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;

    const geo = new THREE.PlaneGeometry(worldW, worldH);
    const mat = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.renderOrder = opts.renderOrder ?? 10;
    this.worldW = worldW;
    this.worldH = worldH;
    this.lastState = null;
  }

  /** 用绘制函数重绘（只有内容变化时才真正重建贴图） */
  paint(fn) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.pxW, this.pxH);
    fn(ctx, this.pxW, this.pxH, this);
    this.texture.needsUpdate = true;
  }

  /** 状态没变就跳过重绘，避免每帧上传贴图 */
  paintIfChanged(stateKey, fn) {
    if (stateKey === this.lastState) return;
    this.lastState = stateKey;
    this.paint(fn);
  }

  dispose() {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** 画一个带边框的科技风底板 */
export function paintBackdrop(ctx, w, h, opts = {}) {
  const accent = opts.accent || '#3fb6e8';
  ctx.save();
  ctx.fillStyle = opts.fill || 'rgba(6, 18, 30, 0.86)';
  roundRect(ctx, 2, 2, w - 4, h - 4, opts.radius ?? 18);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = opts.lineWidth ?? 3;
  roundRect(ctx, 2, 2, w - 4, h - 4, opts.radius ?? 18);
  ctx.stroke();

  // 左侧高亮条
  ctx.fillStyle = accent;
  ctx.fillRect(10, 16, 8, h - 32);

  // 四角装饰
  ctx.strokeStyle = 'rgba(120, 210, 255, 0.5)';
  ctx.lineWidth = 3;
  const c = 26;
  const p = 14;
  ctx.beginPath();
  ctx.moveTo(p, p + c); ctx.lineTo(p, p); ctx.lineTo(p + c, p);
  ctx.moveTo(w - p - c, p); ctx.lineTo(w - p, p); ctx.lineTo(w - p, p + c);
  ctx.moveTo(p, h - p - c); ctx.lineTo(p, h - p); ctx.lineTo(p + c, h - p);
  ctx.moveTo(w - p - c, h - p); ctx.lineTo(w - p, h - p); ctx.lineTo(w - p, h - p - c);
  ctx.stroke();
  ctx.restore();
}

/**
 * 生成可以贴在物体旁边的文字精灵标签。
 * 文字高度固定为世界单位，保证远距离也能看清。
 */
export class TextLabel {
  constructor(height = 0.055) {
    this.pxPerUnit = 420;              // 每个世界单位对应多少像素
    this.height = height;
    this.canvas = makeCanvas(64, 64);
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;

    const mat = new THREE.SpriteMaterial({
      map: this.texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false
    });
    this.sprite = new THREE.Sprite(mat);
    this.sprite.renderOrder = 30;
    this.sprite.visible = false;
    // 标签只是显示层，不参与射线拾取：
    // 否则射线打到 Sprite 会因为缺少 raycaster.camera 直接抛错。
    this.sprite.raycast = () => {};
    this._text = '';
    this._accent = '#6fe3ff';
  }

  /** 更新文字内容（内容相同则跳过） */
  set(text, accent = '#6fe3ff') {
    if (text === this._text && accent === this._accent) return;
    this._text = text;
    this._accent = accent;

    const fontSize = 46;
    const padX = 26;
    const padY = 16;
    const cx = this.ctx;
    cx.font = `600 ${fontSize}px ${FONT_STACK}`;
    const lines = String(text).split('\n');
    const textW = Math.max(...lines.map(l => cx.measureText(l).width));
    const lineH = fontSize * 1.32;

    const w = Math.ceil(textW + padX * 2);
    const h = Math.ceil(lineH * lines.length + padY * 2);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    cx.clearRect(0, 0, w, h);

    // 底板
    cx.fillStyle = 'rgba(5, 16, 27, 0.82)';
    roundRect(cx, 1, 1, w - 2, h - 2, 10);
    cx.fill();
    cx.strokeStyle = accent;
    cx.lineWidth = 3;
    roundRect(cx, 1, 1, w - 2, h - 2, 10);
    cx.stroke();

    // 左侧色条
    cx.fillStyle = accent;
    cx.fillRect(6, 8, 5, h - 16);

    // 文字
    cx.font = `600 ${fontSize}px ${FONT_STACK}`;
    cx.fillStyle = '#eaf7ff';
    cx.textBaseline = 'middle';
    cx.textAlign = 'left';
    lines.forEach((line, i) => {
      cx.fillText(line, padX, padY + lineH * (i + 0.5));
    });

    this.texture.needsUpdate = true;
    const scale = this.height / h;
    this.sprite.scale.set(w * scale, h * scale, 1);
  }

  /** 文字相对精灵中心的偏移（用于把标签放到物体上方） */
  get halfHeight() { return this.sprite.scale.y * 0.5; }

  show() { this.sprite.visible = true; }
  hide() { this.sprite.visible = false; }
}

// 同一个几何体只计算一次边缘线，避免每次瞄准都重建
const EDGE_GEO = new WeakMap();

function edgeGeometryOf(geo) {
  let e = EDGE_GEO.get(geo);
  if (!e) {
    e = new THREE.EdgesGeometry(geo, 32);
    EDGE_GEO.set(geo, e);
  }
  return e;
}

/**
 * 射线选中反馈：只给物体轮廓描一圈会呼吸的细光，
 * 不改变物体本身的颜色。描边挂在每个 mesh 下，随物体一起移动。
 */
export function setHighlight(root, on, color = 0x66e0ff) {
  if (on) {
    if (root.userData.highlighted) return;
    const lines = [];
    root.traverse(obj => {
      if (!obj.isMesh || !obj.geometry) return;
      const mat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false
      });
      const line = new THREE.LineSegments(edgeGeometryOf(obj.geometry), mat);
      line.raycast = () => {};          // 描边不参与拾取
      line.renderOrder = 6;
      obj.add(line);
      lines.push(line);
    });
    root.userData._outline = lines;
    root.userData.highlighted = true;
  } else {
    if (!root.userData.highlighted) return;
    (root.userData._outline || []).forEach(line => {
      if (line.parent) line.parent.remove(line);
      line.material.dispose();
    });
    root.userData._outline = [];
    root.userData.highlighted = false;
  }
}

/** 描边的呼吸效果（每帧调用，未选中时无开销） */
export function pulseHighlight(root, t) {
  const lines = root && root.userData._outline;
  if (!lines || !lines.length) return;
  const o = 0.34 + 0.26 * (0.5 + 0.5 * Math.sin(t * 5.0));
  for (const l of lines) l.material.opacity = o;
}

/** 低多边形通用材质 */
export function metal(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.62,
    metalness: opts.metalness ?? 0.55,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    flatShading: opts.flatShading ?? true,
    side: opts.side ?? THREE.FrontSide
  });
}

export function glow(color, intensity = 1) {
  return new THREE.MeshStandardMaterial({
    color: 0x0a0f14,
    emissive: color,
    emissiveIntensity: intensity,
    roughness: 0.4,
    metalness: 0.1,
    toneMapped: false
  });
}
