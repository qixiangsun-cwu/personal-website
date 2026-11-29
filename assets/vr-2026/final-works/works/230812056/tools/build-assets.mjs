/**
 * 湖心 · 模型资产烘焙器
 * ---------------------------------------------------------------
 * 用项目自带的 three.js 几何体拼装模型，导出为**标准 glTF 2.0 二进制 (.glb)**。
 * 生成的 .glb 是真正的外部模型资产文件，运行时由 src/core/Assets.js 加载。
 *
 * 用法： node tools/build-assets.mjs
 * 产物： assets/models/*.glb + assets/models/manifest.json
 *
 * 每个部件写成一个 glTF node，顶点色写在 COLOR_0（线性空间），
 * 材质统一为 pbrMetallicRoughness + vertexColors + doubleSided。
 */
import * as THREE from '../vendor/three/build/three.module.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../assets/models');
fs.mkdirSync(OUT, { recursive: true });

// ---------- 小工具 ----------
const G = {
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  cyl: (rt, rb, h, s = 12, open = false) => new THREE.CylinderGeometry(rt, rb, h, s, 1, open),
  sphere: (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h),
  cone: (r, h, s = 12, open = false) => new THREE.ConeGeometry(r, h, s, 1, open),
  torus: (r, tube, seg = 8, ring = 20, arc = Math.PI * 2) => new THREE.TorusGeometry(r, tube, seg, ring, arc),
  lathe: (pts, s = 16) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), s)
};

/** 部件：几何 + 颜色 + 位姿 */
function part(geo, color, o = {}) {
  const m = new THREE.Mesh(geo, null);
  m.position.set(...(o.pos || [0, 0, 0]));
  m.rotation.set(...(o.rot || [0, 0, 0]));
  m.scale.set(...(o.scale || [1, 1, 1]));
  m.name = o.name || 'part';
  m.userData.color = color;
  return m;
}

const WOOD = 0x8a6038, WOOD_D = 0x5d4028, WOOD_L = 0xb08a5c;
const STONE = 0x8e9187, STONE_D = 0x6a6d66;
const BAMBOO = 0xc8a86a, BAMBOO_D = 0x9a7c48;
const METAL = 0xb9a06a, IRON = 0x4b5154;
const CELADON = 0x9fc3b4, PAPER = 0xf3d7a0, FLAME = 0xffcf72;
const GREEN = 0x5f8048, LEAF = 0x86a85c;

// ---------- 14 件模型 ----------
const MODELS = {
  boat: {
    name: '小木船', cat: '湖上', scale: 1,
    desc: '爷爷留下的舢板。船底被水泡得发黑，坐板磨得发亮。',
    build() {
      const p = [];
      p.push(part(G.box(2.15, 0.10, 0.92), WOOD_D, { pos: [0, 0.02, 0], name: '船底' }));
      for (const s of [-1, 1]) {
        p.push(part(G.box(2.25, 0.36, 0.075), WOOD, { pos: [0, 0.20, s * 0.46], rot: [s * 0.16, 0, 0], name: '船舷' }));
      }
      for (const s of [-1, 1]) {
        p.push(part(G.box(0.72, 0.34, 0.075), WOOD, { pos: [s * 1.13, 0.20, 0], rot: [0, s * 0.62, 0], name: '船首' }));
      }
      p.push(part(G.box(0.10, 0.055, 0.88), WOOD_L, { pos: [-0.42, 0.30, 0], name: '坐板' }));
      p.push(part(G.box(0.10, 0.055, 0.88), WOOD_L, { pos: [0.46, 0.30, 0], name: '坐板' }));
      p.push(part(G.cyl(0.024, 0.024, 1.62, 8), WOOD_L, { pos: [0.30, 0.40, -0.62], rot: [0.22, 0, 1.28], name: '桨杆' }));
      p.push(part(G.box(0.10, 0.025, 0.40), WOOD, { pos: [0.30, 0.26, -1.34], rot: [0.22, 0, 1.28], name: '桨叶' }));
      return p;
    }
  },

  lantern: {
    name: '石灯笼', cat: '岸边', scale: 1,
    desc: '码头边的老石灯。天一暗，点起来能照见半圈水。',
    build() {
      const p = [];
      p.push(part(G.cyl(0.34, 0.40, 0.16, 8), STONE_D, { pos: [0, 0.08, 0], name: '基座' }));
      p.push(part(G.cyl(0.105, 0.13, 0.72, 8), STONE, { pos: [0, 0.52, 0], name: '柱' }));
      p.push(part(G.cyl(0.30, 0.26, 0.08, 8), STONE_D, { pos: [0, 0.92, 0], name: '灯台' }));
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + Math.PI / 4;
        p.push(part(G.box(0.055, 0.34, 0.055), STONE, {
          pos: [Math.cos(a) * 0.21, 1.12, Math.sin(a) * 0.21], name: '灯柱'
        }));
      }
      p.push(part(G.sphere(0.135), FLAME, { pos: [0, 1.12, 0], name: '灯火' }));
      p.push(part(G.cyl(0.03, 0.40, 0.24, 8), STONE_D, { pos: [0, 1.40, 0], name: '顶盖' }));
      p.push(part(G.sphere(0.065, 10, 8), STONE, { pos: [0, 1.56, 0], name: '宝珠' }));
      return p;
    }
  },

  creel: {
    name: '竹鱼篓', cat: '渔具', scale: 1,
    desc: '编得很密的竹篓，口上有一道活盖。鱼放进去还能活一阵。',
    build() {
      const p = [];
      p.push(part(G.cyl(0.29, 0.23, 0.48, 14, true), BAMBOO, { pos: [0, 0.24, 0], name: '篓身' }));
      p.push(part(G.cyl(0.23, 0.23, 0.02, 14), BAMBOO_D, { pos: [0, 0.01, 0], name: '篓底' }));
      for (const y of [0.08, 0.24, 0.42]) {
        p.push(part(G.torus(0.255 - (0.42 - y) * 0.09, 0.016, 6, 16), BAMBOO_D, {
          pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], name: '竹箍'
        }));
      }
      p.push(part(G.cyl(0.30, 0.30, 0.035, 14), BAMBOO_D, { pos: [0, 0.49, 0], name: '篓盖' }));
      p.push(part(G.torus(0.20, 0.018, 6, 16, Math.PI), BAMBOO_D, {
        pos: [0, 0.50, 0], rot: [0, 0, 0], name: '提梁'
      }));
      return p;
    }
  },

  teaset: {
    name: '青瓷茶具', cat: '屋里', scale: 1,
    desc: '一把壶，两只杯。茶叶是去年晒的，用井水泡正好。',
    build() {
      const p = [];
      p.push(part(G.cyl(0.46, 0.46, 0.032, 24), WOOD_L, { pos: [0, 0.016, 0], name: '茶盘' }));
      p.push(part(G.sphere(0.20, 18, 14), CELADON, { pos: [-0.09, 0.18, 0], scale: [1, 0.78, 1], name: '壶身' }));
      p.push(part(G.cyl(0.095, 0.095, 0.028, 14), CELADON, { pos: [-0.09, 0.325, 0], name: '壶盖' }));
      p.push(part(G.sphere(0.032, 10, 8), WOOD_D, { pos: [-0.09, 0.35, 0], name: '盖钮' }));
      p.push(part(G.cyl(0.032, 0.052, 0.22, 10), CELADON, { pos: [0.12, 0.22, 0], rot: [0, 0, -1.05], name: '壶嘴' }));
      p.push(part(G.torus(0.105, 0.022, 8, 16, Math.PI * 1.5), CELADON, {
        pos: [-0.30, 0.20, 0], rot: [0, 0, -0.3], name: '壶把'
      }));
      for (const [x, z] of [[0.20, -0.18], [0.22, 0.17]]) {
        p.push(part(G.cyl(0.065, 0.05, 0.10, 14, true), CELADON, { pos: [x, 0.085, z], name: '茶杯' }));
        p.push(part(G.cyl(0.05, 0.05, 0.012, 14), 0x8ab79c, { pos: [x, 0.038, z], name: '杯底' }));
      }
      return p;
    }
  },

  gramophone: {
    name: '旧留声机', cat: '屋里', scale: 1,
    desc: '喇叭上有一道磕痕。三张唱片：风、雨、虫鸣。',
    build() {
      const p = [];
      p.push(part(G.box(0.58, 0.28, 0.50), WOOD_D, { pos: [0, 0.14, 0], name: '机箱' }));
      p.push(part(G.box(0.54, 0.035, 0.46), WOOD_L, { pos: [0, 0.298, 0], name: '箱盖' }));
      p.push(part(G.cyl(0.21, 0.21, 0.018, 24), IRON, { pos: [0, 0.325, 0], name: '唱盘' }));
      p.push(part(G.cyl(0.035, 0.035, 0.012, 12), PAPER, { pos: [0, 0.34, 0], name: '唱片心' }));
      p.push(part(G.cyl(0.012, 0.012, 0.30, 8), METAL, { pos: [-0.20, 0.42, -0.10], rot: [0, 0, -0.55], name: '唱臂' }));
      p.push(part(G.cyl(0.055, 0.035, 0.26, 12), METAL, { pos: [-0.22, 0.52, -0.16], rot: [0.6, 0, 0.5], name: '喇叭颈' }));
      p.push(part(G.cone(0.33, 0.48, 20, true), METAL, { pos: [-0.40, 0.82, -0.28], rot: [0.85, 0, 0.62], name: '喇叭' }));
      p.push(part(G.torus(0.33, 0.018, 6, 20), METAL, { pos: [-0.55, 1.00, -0.41], rot: [0.85, 0, 0.62], name: '喇叭口' }));
      p.push(part(G.cyl(0.012, 0.012, 0.16, 8), IRON, { pos: [0.30, 0.17, 0.10], rot: [0, 0, Math.PI / 2], name: '摇柄' }));
      return p;
    }
  },

  windchime: {
    name: '廊下风铃', cat: '屋里', scale: 1,
    desc: '五根铜管，长短不一。风从湖上来的时候会自己响。',
    build() {
      const p = [];
      p.push(part(G.cyl(0.17, 0.17, 0.035, 14), WOOD_D, { pos: [0, 0.72, 0], name: '顶盘' }));
      const lens = [0.44, 0.36, 0.52, 0.30, 0.40];
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const x = Math.cos(a) * 0.115, z = Math.sin(a) * 0.115;
        p.push(part(G.cyl(0.004, 0.004, 0.18, 6), IRON, { pos: [x, 0.62, z], name: '吊线' }));
        p.push(part(G.cyl(0.021, 0.021, lens[i], 8, true), METAL, {
          pos: [x, 0.53 - lens[i] / 2, z], name: '铜管'
        }));
      }
      p.push(part(G.cyl(0.004, 0.004, 0.34, 6), IRON, { pos: [0, 0.55, 0], name: '中线' }));
      p.push(part(G.box(0.14, 0.19, 0.018), WOOD_L, { pos: [0, 0.30, 0], name: '木牌' }));
      return p;
    }
  },

  telescope: {
    name: '观星镜', cat: '岸边', scale: 1,
    desc: '黄铜镜筒，架在岸上。夜里对着湖心能看见很多星。',
    build() {
      const p = [];
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        p.push(part(G.cyl(0.022, 0.030, 1.10, 8), WOOD_D, {
          pos: [Math.cos(a) * 0.30, 0.55, Math.sin(a) * 0.30],
          rot: [Math.sin(a) * 0.26, 0, -Math.cos(a) * 0.26], name: '架腿'
        }));
      }
      p.push(part(G.sphere(0.10, 12, 10), IRON, { pos: [0, 1.10, 0], name: '云台' }));
      p.push(part(G.cyl(0.085, 0.125, 0.74, 18), METAL, { pos: [0, 1.30, 0], rot: [0.52, 0, 0], name: '镜筒' }));
      p.push(part(G.cyl(0.055, 0.055, 0.12, 14), IRON, { pos: [0, 0.99, 0.18], rot: [0.52, 0, 0], name: '目镜' }));
      p.push(part(G.torus(0.128, 0.016, 6, 18), IRON, { pos: [0, 1.62, -0.18], rot: [Math.PI / 2 + 0.52, 0, 0], name: '物镜圈' }));
      return p;
    }
  },

  skylantern: {
    name: '孔明灯', cat: '湖上', scale: 1,
    desc: '薄纸糊的灯。写一句话，放到湖心上面去。',
    build() {
      const p = [];
      p.push(part(G.cyl(0.19, 0.27, 0.56, 14, true), 0xf0b878, { pos: [0, 0.30, 0], name: '纸罩' }));
      p.push(part(G.cyl(0.19, 0.19, 0.02, 14), PAPER, { pos: [0, 0.58, 0], name: '顶盖' }));
      p.push(part(G.torus(0.265, 0.012, 6, 16), BAMBOO_D, { pos: [0, 0.03, 0], rot: [Math.PI / 2, 0, 0], name: '竹圈' }));
      p.push(part(G.cyl(0.004, 0.004, 0.44, 6), IRON, { pos: [0, 0.03, 0], rot: [Math.PI / 2, 0, 0], name: '灯架' }));
      p.push(part(G.sphere(0.055, 10, 8), FLAME, { pos: [0, 0.09, 0], name: '火苗' }));
      return p;
    }
  },

  signpost: {
    name: '码头木牌', cat: '岸边', scale: 1,
    desc: '牌子上钉着今日要做的三件小事，字是爷爷的笔迹。',
    build() {
      const p = [];
      p.push(part(G.cyl(0.065, 0.08, 1.55, 8), WOOD_D, { pos: [0, 0.78, 0], name: '立柱' }));
      p.push(part(G.box(0.92, 0.34, 0.065), WOOD_L, { pos: [0, 1.28, 0], name: '牌面' }));
      p.push(part(G.box(1.00, 0.045, 0.085), WOOD_D, { pos: [0, 1.47, 0], name: '上沿' }));
      p.push(part(G.box(1.00, 0.045, 0.085), WOOD_D, { pos: [0, 1.09, 0], name: '下沿' }));
      for (const x of [-0.38, 0.38]) {
        p.push(part(G.sphere(0.022, 8, 6), IRON, { pos: [x, 1.28, 0.04], name: '铁钉' }));
      }
      p.push(part(G.cone(0.10, 0.20, 8), WOOD_L, { pos: [0.55, 1.28, 0], rot: [0, 0, -Math.PI / 2], name: '箭头' }));
      return p;
    }
  },

  duck: {
    name: '绿头鸭', cat: '湖上', scale: 1,
    desc: '每年夏天都来。不怕人，也不太理人。',
    build() {
      const p = [];
      p.push(part(G.sphere(0.24, 16, 12), 0xd9d2bf, { pos: [0, 0.20, 0], scale: [1, 0.70, 1.45], name: '身体' }));
      p.push(part(G.sphere(0.115, 14, 10), 0x3c6a4a, { pos: [0, 0.40, -0.25], name: '头' }));
      p.push(part(G.box(0.10, 0.035, 0.15), 0xe0a24c, { pos: [0, 0.38, -0.37], name: '喙' }));
      p.push(part(G.cone(0.10, 0.18, 8), 0xb9b09c, { pos: [0, 0.26, 0.33], rot: [Math.PI / 2, 0, 0], name: '尾' }));
      for (const s of [-1, 1]) {
        p.push(part(G.sphere(0.13, 12, 8), 0xbfb7a2, { pos: [s * 0.20, 0.22, 0.03], scale: [0.35, 0.55, 1.15], name: '翅' }));
        p.push(part(G.sphere(0.018, 8, 6), 0x22221e, { pos: [s * 0.075, 0.43, -0.32], name: '眼' }));
      }
      return p;
    }
  },

  koi: {
    name: '锦鲤摆件', cat: '屋里', scale: 1,
    desc: '书架上的木雕锦鲤。鳞上那点红，是漆不是火。',
    build() {
      const p = [];
      p.push(part(G.cyl(0.22, 0.25, 0.055, 16), WOOD_D, { pos: [0, 0.028, 0], name: '底座' }));
      p.push(part(G.sphere(0.26, 18, 12), 0xf3ece0, { pos: [0, 0.34, 0], scale: [0.72, 0.62, 1.75], name: '鱼身' }));
      for (const [x, y, z, r] of [[0.02, 0.47, -0.14, 0.10], [-0.06, 0.42, 0.12, 0.075], [0.07, 0.40, 0.25, 0.055]]) {
        p.push(part(G.sphere(r, 10, 8), 0xd9663c, { pos: [x, y, z], scale: [1, 0.36, 1.2], name: '红斑' }));
      }
      p.push(part(G.cone(0.16, 0.24, 8), 0xf3ece0, { pos: [0, 0.34, 0.55], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.35], name: '尾' }));
      for (const s of [-1, 1]) {
        p.push(part(G.sphere(0.10, 10, 8), 0xe8dfcf, { pos: [s * 0.17, 0.30, -0.06], scale: [1, 0.22, 0.8], rot: [0, s * 0.4, s * 0.3], name: '胸鳍' }));
      }
      p.push(part(G.cone(0.09, 0.14, 6), 0xe8dfcf, { pos: [0, 0.53, 0.02], scale: [1, 1, 0.5], name: '背鳍' }));
      return p;
    }
  },

  flower: {
    name: '岸边野花', cat: '植物', scale: 1,
    desc: '雏菊一样的小白花，风一吹就点头。摘一朵夹进手记里。',
    build() {
      const p = [];
      p.push(part(G.cyl(0.012, 0.018, 0.36, 6), GREEN, { pos: [0, 0.18, 0], name: '花茎' }));
      for (const s of [-1, 1]) {
        p.push(part(G.sphere(0.075, 10, 6), LEAF, { pos: [s * 0.075, 0.13, 0], scale: [1, 0.25, 0.55], rot: [0, 0, s * 0.5], name: '叶' }));
      }
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        p.push(part(G.sphere(0.062, 10, 6), 0xf6f1e6, {
          pos: [Math.cos(a) * 0.085, 0.37, Math.sin(a) * 0.085], scale: [0.85, 0.28, 0.65], rot: [0, -a, 0], name: '花瓣'
        }));
      }
      p.push(part(G.sphere(0.045, 10, 8), 0xe8b64c, { pos: [0, 0.385, 0], scale: [1, 0.5, 1], name: '花心' }));
      return p;
    }
  },

  cabbage: {
    name: '菜园白菜', cat: '植物', scale: 1,
    desc: '自己长起来的，没怎么管。摘一棵，晚上煮汤。',
    build() {
      const p = [];
      p.push(part(G.sphere(0.24, 14, 10), 0xc9d8a4, { pos: [0, 0.22, 0], scale: [1, 0.95, 1], name: '菜心' }));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        p.push(part(G.sphere(0.19, 12, 8), i % 2 ? 0xa8c47c : 0xbdd397, {
          pos: [Math.cos(a) * 0.13, 0.18, Math.sin(a) * 0.13], scale: [0.75, 0.95, 0.75], rot: [0, a, 0.2], name: '菜叶'
        }));
      }
      p.push(part(G.cyl(0.055, 0.075, 0.12, 8), 0xe9e7cf, { pos: [0, 0.04, 0], name: '菜帮' }));
      return p;
    }
  },

  stool: {
    name: '小木凳', cat: '岸边', scale: 1,
    desc: '三条腿，坐上去会轻轻晃。钓鱼的时候一直用它。',
    build() {
      const p = [];
      p.push(part(G.cyl(0.26, 0.26, 0.055, 14), WOOD_L, { pos: [0, 0.44, 0], name: '凳面' }));
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        p.push(part(G.cyl(0.025, 0.032, 0.44, 8), WOOD_D, {
          pos: [Math.cos(a) * 0.17, 0.22, Math.sin(a) * 0.17],
          rot: [Math.sin(a) * 0.14, 0, -Math.cos(a) * 0.14], name: '凳腿'
        }));
      }
      return p;
    }
  }
};

// ---------- glTF 2.0 / GLB 编码器 ----------
const align4 = (n) => (n + 3) & ~3;

function buildGLB(parts) {
  const chunks = [];       // Buffer 列表
  let byteLength = 0;
  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const nodes = [];

  function pushView(buf, target) {
    const pad = align4(byteLength) - byteLength;
    if (pad) { chunks.push(Buffer.alloc(pad)); byteLength += pad; }
    const view = { buffer: 0, byteOffset: byteLength, byteLength: buf.length };
    if (target) view.target = target;
    chunks.push(buf);
    byteLength += buf.length;
    bufferViews.push(view);
    return bufferViews.length - 1;
  }

  const lin = (hex) => {
    const c = new THREE.Color(hex);   // three 工作空间为线性，正好是 COLOR_0 需要的
    return [c.r, c.g, c.b];
  };

  for (let i = 0; i < parts.length; i++) {
    const m = parts[i];
    const geo = m.geometry;
    const posAttr = geo.getAttribute('position');
    const norAttr = geo.getAttribute('normal');
    const idxAttr = geo.getIndex();
    const count = posAttr.count;
    const color = lin(m.userData.color);

    const pos = new Float32Array(count * 3);
    const nor = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let v = 0; v < count; v++) {
      for (let k = 0; k < 3; k++) {
        const a = posAttr.array[v * 3 + k];
        pos[v * 3 + k] = a;
        nor[v * 3 + k] = norAttr ? norAttr.array[v * 3 + k] : 0;
        col[v * 3 + k] = color[k];
        min[k] = Math.min(min[k], a);
        max[k] = Math.max(max[k], a);
      }
    }

    const vPos = pushView(Buffer.from(pos.buffer, pos.byteOffset, pos.byteLength), 34962);
    const vNor = pushView(Buffer.from(nor.buffer, nor.byteOffset, nor.byteLength), 34962);
    const vCol = pushView(Buffer.from(col.buffer, col.byteOffset, col.byteLength), 34962);

    let idxView, idxComp, idxCount;
    if (idxAttr) {
      idxCount = idxAttr.count;
      if (count > 65535) {
        const arr = new Uint32Array(idxAttr.array);
        idxView = pushView(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), 34963);
        idxComp = 5125;
      } else {
        const arr = new Uint16Array(idxAttr.array);
        idxView = pushView(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), 34963);
        idxComp = 5123;
      }
    } else {
      idxCount = count;
      const arr = new Uint16Array(count);
      for (let v = 0; v < count; v++) arr[v] = v;
      idxView = pushView(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), 34963);
      idxComp = 5123;
    }

    const aPos = accessors.push({ bufferView: vPos, componentType: 5126, count, type: 'VEC3', min, max }) - 1;
    const aNor = accessors.push({ bufferView: vNor, componentType: 5126, count, type: 'VEC3' }) - 1;
    const aCol = accessors.push({ bufferView: vCol, componentType: 5126, count, type: 'VEC3' }) - 1;
    const aIdx = accessors.push({ bufferView: idxView, componentType: idxComp, count: idxCount, type: 'SCALAR' }) - 1;

    meshes.push({
      name: `${m.name}_${i}`,
      primitives: [{ attributes: { POSITION: aPos, NORMAL: aNor, COLOR_0: aCol }, indices: aIdx, material: 0, mode: 4 }]
    });

    const q = new THREE.Quaternion().setFromEuler(m.rotation);
    nodes.push({
      name: m.name,
      mesh: i,
      translation: m.position.toArray(),
      rotation: [q.x, q.y, q.z, q.w],
      scale: m.scale.toArray()
    });
  }

  const gltf = {
    asset: { version: '2.0', generator: 'HuXin Asset Baker / three.js r186' },
    scene: 0,
    scenes: [{ name: 'HuXinModel', nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials: [{
      name: 'vertexColor',
      pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.04, roughnessFactor: 0.82 },
      doubleSided: true
    }],
    accessors,
    bufferViews,
    buffers: [{ byteLength: align4(byteLength) }]
  };

  const bin = Buffer.concat(chunks);
  const binPadded = Buffer.alloc(align4(bin.length));
  bin.copy(binPadded);

  let json = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPadded = Buffer.alloc(align4(json.length), 0x20);
  json.copy(jsonPadded);

  const total = 12 + 8 + jsonPadded.length + 8 + binPadded.length;
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(total, 8);
  const jHead = Buffer.alloc(8); jHead.writeUInt32LE(jsonPadded.length, 0); jHead.writeUInt32LE(0x4e4f534a, 4);
  const bHead = Buffer.alloc(8); bHead.writeUInt32LE(binPadded.length, 0); bHead.writeUInt32LE(0x004e4942, 4);

  return { glb: Buffer.concat([head, jHead, jsonPadded, bHead, binPadded]), triangles: accessors.filter((a) => a.type === 'SCALAR').reduce((s, a) => s + a.count / 3, 0), parts: parts.length };
}

// ---------- 烘焙 ----------
const manifest = [];
for (const [id, def] of Object.entries(MODELS)) {
  const parts = def.build();
  const { glb, triangles, parts: n } = buildGLB(parts);
  const file = `${id}.glb`;
  fs.writeFileSync(path.join(OUT, file), glb);
  manifest.push({
    id, name: def.name, cat: def.cat, desc: def.desc, file,
    scale: def.scale, parts: n, triangles: Math.round(triangles)
  });
  console.log(`${file.padEnd(20)} ${String(n).padStart(3)} parts  ${String(Math.round(triangles)).padStart(5)} tris  ${(glb.length / 1024).toFixed(1)} KB`);
}

const manifestDoc = {
  name: '湖心 · 模型资产库',
  format: 'glTF 2.0 Binary (.glb)',
  generator: 'tools/build-assets.mjs（three.js 几何烘焙，顶点色 COLOR_0）',
  count: manifest.length,
  totalTriangles: manifest.reduce((s, m) => s + m.triangles, 0),
  models: manifest
};
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifestDoc, null, 2), 'utf8');
console.log(`\n共 ${manifest.length} 件模型，${manifestDoc.totalTriangles} 三角面 → ${OUT}`);
