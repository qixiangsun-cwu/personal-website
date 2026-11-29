import * as THREE from 'three';

export const FONT =
  '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Source Han Sans SC", "Segoe UI", sans-serif';
export const SERIF =
  '"Songti SC", "STSong", "SimSun", "Noto Serif SC", "Times New Roman", serif';

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function roundRect(ctx, x, y, w, h, r) {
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

export function wrapText(ctx, text, maxWidth) {
  const out = [];
  const paras = String(text == null ? '' : text).split('\n');
  for (const para of paras) {
    if (!para) {
      out.push('');
      continue;
    }
    let line = '';
    for (const ch of para) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line) {
        out.push(line);
        line = ch;
      } else {
        line = test;
      }
    }
    out.push(line);
  }
  return out;
}

function drawFrame(ctx, w, h, accent = '#c9a86a') {
  const bg = ctx.createLinearGradient(0, 0, w * 0.4, h);
  bg.addColorStop(0, 'rgba(28, 24, 19, 0.96)');
  bg.addColorStop(0.55, 'rgba(18, 15, 12, 0.95)');
  bg.addColorStop(1, 'rgba(10, 9, 7, 0.96)');
  ctx.fillStyle = bg;
  roundRect(ctx, 6, 6, w - 12, h - 12, 26);
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  roundRect(ctx, 14, 14, w - 28, h - 28, 22);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(201, 168, 106, 0.28)';
  ctx.lineWidth = 2;
  roundRect(ctx, 30, 30, w - 60, h - 60, 16);
  ctx.stroke();

  // 四角装饰
  ctx.fillStyle = accent;
  const corners = [
    [34, 34],
    [w - 34, 34],
    [34, h - 34],
    [w - 34, h - 34],
  ];
  for (const [cx, cy] of corners) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-5, -5, 10, 10);
    ctx.restore();
  }
}

export function drawPanelCanvas(canvas, { title, lines = [], footer = '', accent = '#c9a86a', closable = false }) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  drawFrame(ctx, w, h, accent);

  const padX = 64;
  // 右上角有关闭按钮时，正文与标题让出右侧空间
  const maxW = w - padX * 2 - (closable ? 96 : 0);
  let cursorY = 58;

  if (title) {
    const size = 52;
    ctx.font = `bold ${size}px ${SERIF}`;
    ctx.fillStyle = '#ecd39a';
    ctx.textBaseline = 'top';
    const titleLines = wrapText(ctx, title, maxW);
    for (const tl of titleLines) {
      ctx.fillText(tl, padX, cursorY);
      cursorY += size + 10;
    }
    cursorY += 8;
    const grad = ctx.createLinearGradient(padX, 0, w - padX, 0);
    grad.addColorStop(0, 'rgba(201,168,106,0.85)');
    grad.addColorStop(1, 'rgba(201,168,106,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(padX, cursorY, maxW, 3);
    cursorY += 22;
  } else {
    cursorY = 46;
  }

  const footerH = footer ? 54 : 22;
  const available = h - cursorY - footerH - 38;
  let size = 36;
  let lh = 54;
  ctx.font = `${size}px ${FONT}`;
  let wrapped = [];
  for (; size >= 24; size -= 2) {
    lh = Math.round(size * 1.5);
    ctx.font = `${size}px ${FONT}`;
    wrapped = [];
    for (const line of lines) {
      const seg = wrapText(ctx, line, maxW);
      wrapped.push(...seg);
    }
    if (wrapped.length * lh <= available) break;
  }

  ctx.fillStyle = 'rgba(240, 233, 220, 0.94)';
  ctx.textBaseline = 'top';
  for (const line of wrapped) {
    if (line) ctx.fillText(line, padX, cursorY);
    cursorY += lh;
  }

  if (footer) {
    ctx.font = `28px ${FONT}`;
    ctx.fillStyle = 'rgba(201, 168, 106, 0.9)';
    ctx.textBaseline = 'bottom';
    ctx.fillText(footer, padX, h - 48);
  }

  if (closable) {
    const bx = w - 66;
    const by = 66;
    ctx.beginPath();
    ctx.arc(bx, by, 31, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(22, 18, 14, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(201, 168, 106, 0.9)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = '#e8cf98';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx - 11, by - 11);
    ctx.lineTo(bx + 11, by + 11);
    ctx.moveTo(bx + 11, by - 11);
    ctx.lineTo(bx - 11, by + 11);
    ctx.stroke();
  }
}

const _v = new THREE.Vector3();
const _dir = new THREE.Vector3();

export class WorldPanel {
  constructor({ width = 1.36, height = 0.85, canvasW = 1024, canvasH = 640, closable = false } = {}) {
    this.canvas = makeCanvas(canvasW, canvasH);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.material = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), this.material);
    this.mesh.visible = false;
    this.mesh.renderOrder = 30;
    this.mesh.raycast = () => {};
    this.opacity = 0;
    this.target = 0;
    this.distance = 1.72;
    this.yOffset = -0.08;
    this.follow = true;
    this.fixedPos = new THREE.Vector3();
    this.hasFixed = false;
    this.snap = true;
    this.autoHideAt = 0;

    // 右上角关闭按钮的拾取热区（比图形略大，方便射线点中）
    this.closable = closable;
    if (closable) {
      const bx = canvasW - 66;
      const by = 66;
      this.closeHit = new THREE.Mesh(
        new THREE.PlaneGeometry(0.17, 0.17),
        new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide, depthTest: false })
      );
      this.closeHit.position.set(
        (bx / canvasW - 0.5) * width,
        (0.5 - by / canvasH) * height,
        0.012
      );
      this.closeHit.renderOrder = 31;
      this.mesh.add(this.closeHit);
    }
  }

  setContent({ title, lines, footer, accent }) {
    drawPanelCanvas(this.canvas, { title, lines, footer, accent, closable: this.closable });
    this.texture.needsUpdate = true;
  }

  show({ follow = true, position = null, autoHideAt = 0 } = {}) {
    this.follow = follow;
    this.hasFixed = !!position;
    if (position) this.fixedPos.copy(position);
    this.autoHideAt = autoHideAt;
    this.mesh.visible = true;
    // 首次出现（或长时间隐藏后）直接贴合相机，避免从旧位置飞过来
    this.snap = this.opacity < 0.05;
    this.target = 1;
  }

  hide() {
    this.target = 0;
    this.autoHideAt = 0;
  }

  update(dt, camera, now) {
    if (this.autoHideAt && now >= this.autoHideAt) this.hide();

    const k = Math.min(1, dt * 8);
    this.opacity += (this.target - this.opacity) * k;
    if (this.target === 0 && this.opacity < 0.02) {
      this.mesh.visible = false;
      this.opacity = 0;
    }
    if (!this.mesh.visible) return;

    if (this.follow) {
      camera.getWorldPosition(_v);
      camera.getWorldDirection(_dir);
      _dir.y = 0;
      if (_dir.lengthSq() < 1e-4) _dir.set(0, 0, -1);
      _dir.normalize();
      _v.addScaledVector(_dir, this.distance);
      _v.y = _v.y + this.yOffset;
      // 相机瞬移（如传送）后直接贴合，避免面板横穿画面
      if (this.snap || this.mesh.position.distanceToSquared(_v) > 6.25) {
        this.mesh.position.copy(_v);
        this.snap = false;
      } else {
        this.mesh.position.lerp(_v, Math.min(1, dt * 6));
      }
    } else if (this.hasFixed) {
      this.mesh.position.copy(this.fixedPos);
    }

    camera.getWorldPosition(_v);
    this.mesh.rotation.y = Math.atan2(
      _v.x - this.mesh.position.x,
      _v.z - this.mesh.position.z
    );
    const s = 0.94 + 0.06 * this.opacity;
    this.mesh.scale.setScalar(s);
    this.material.opacity = this.opacity;
  }
}

export function makeSignMesh(text, sub = '', { width = 3.2, height = 1.1 } = {}) {
  const cw = 1024;
  const ch = Math.round((cw * height) / width);
  const canvas = makeCanvas(cw, ch);
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, cw, ch);
  g.addColorStop(0, '#171310');
  g.addColorStop(0.5, '#241d15');
  g.addColorStop(1, '#120f0c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cw, ch);

  ctx.strokeStyle = 'rgba(201, 168, 106, 0.85)';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, cw - 36, ch - 36);
  ctx.strokeStyle = 'rgba(201, 168, 106, 0.3)';
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, cw - 72, ch - 72);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e8cf98';
  ctx.font = `bold ${Math.round(ch * 0.36)}px ${SERIF}`;
  ctx.fillText(text, cw / 2, sub ? ch * 0.42 : ch * 0.5);
  if (sub) {
    ctx.fillStyle = 'rgba(201, 168, 106, 0.75)';
    ctx.font = `${Math.round(ch * 0.12)}px ${FONT}`;
    ctx.fillText(sub, cw / 2, ch * 0.72);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
}

export function makePlaque(text, { width = 0.56, height = 0.16 } = {}) {
  const canvas = makeCanvas(512, 140);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#241d16';
  roundRect(ctx, 4, 4, 504, 132, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(201,168,106,0.7)';
  ctx.lineWidth = 3;
  roundRect(ctx, 12, 12, 488, 116, 10);
  ctx.stroke();
  ctx.fillStyle = '#e0c187';
  ctx.font = `bold 52px ${SERIF}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 74);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
}

export function makeLabelSprite(text, { color = '#8fe9ff' } = {}) {
  const canvas = makeCanvas(512, 128);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(8, 18, 24, 0.88)';
  roundRect(ctx, 6, 6, 500, 116, 20);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  roundRect(ctx, 10, 10, 492, 108, 18);
  ctx.stroke();
  ctx.fillStyle = '#eaf8ff';
  ctx.font = `bold 50px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.46, 0.115, 1);
  sprite.renderOrder = 40;
  sprite.visible = false;
  return sprite;
}

export function makeProgressRing() {
  const canvas = makeCanvas(256, 256);
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.22, 0.22, 1);
  sprite.renderOrder = 41;
  sprite.visible = false;

  function set(p) {
    ctx.clearRect(0, 0, 256, 256);
    ctx.beginPath();
    ctx.arc(128, 128, 96, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 16;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(128, 128, 96, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
    ctx.strokeStyle = '#7fe7ff';
    ctx.lineWidth = 16;
    ctx.lineCap = 'round';
    ctx.stroke();
    tex.needsUpdate = true;
  }
  set(0);
  return { sprite, set };
}

export function makeRadialShadowTexture() {
  const canvas = makeCanvas(256, 256);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 124);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeGlowTexture() {
  const canvas = makeCanvas(128, 128);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,236,200,1)');
  g.addColorStop(0.3, 'rgba(255,214,150,0.55)');
  g.addColorStop(1, 'rgba(255,196,120,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeSmokeTexture() {
  const size = 128;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(226,222,214,0.55)');
  g.addColorStop(0.45, 'rgba(210,206,198,0.26)');
  g.addColorStop(1, 'rgba(200,196,188,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeSealTexture() {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(168,42,32,0.92)';
  roundRect(ctx, 10, 10, size - 20, size - 20, 12);
  ctx.fill();
  ctx.fillStyle = 'rgba(240,224,206,0.95)';
  ctx.font = `bold 92px ${SERIF}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('博', size / 2, size * 0.33);
  ctx.fillText('古', size / 2, size * 0.7);
  // 印泥斑驳
  ctx.fillStyle = 'rgba(168,42,32,0.85)';
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
