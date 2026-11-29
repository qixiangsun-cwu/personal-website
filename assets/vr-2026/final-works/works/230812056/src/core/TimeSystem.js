import * as THREE from 'three';
import { TIMES, TIME_ORDER } from '../config.js';

/**
 * 连续时间系统
 * ---------------------------------------------------------------
 * 原来只有「清晨 / 正午 / 黄昏 / 夜」四个离散档，T 键一按就跳。
 * 这里把 24 小时变成一条连续曲线：在四档配置之间做线性插值，
 * 天空、水色、雾、曝光、太阳方向、室内灯光都随分钟连续变化。
 * 时间滑动条、自动流动、睡觉推进、T 键换时辰，全部走这一套。
 */

/** 时辰锚点（首尾同为夜，保证 24 点闭环） */
const ANCHORS = [
  { h: 0, key: 'night' },
  { h: 6, key: 'dawn' },
  { h: 13, key: 'noon' },
  { h: 18, key: 'dusk' },
  { h: 22, key: 'night' },
  { h: 24, key: 'night' }
];

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

/** sRGB hex 之间按线性空间插值，结果仍是 hex —— 老代码可直接吃 */
function lerpHex(a, b, t) {
  const ca = new THREE.Color(a), cb = new THREE.Color(b);
  return ca.lerp(cb, t).getHex();
}
const lerpObj = (a, b, t, keys) => {
  const o = {};
  for (const k of keys) o[k] = lerpHex(a[k], b[k], t);
  return o;
};

function dirLerp(a, b, t) {
  const va = new THREE.Vector3(...a).normalize();
  const vb = new THREE.Vector3(...b).normalize();
  return va.lerp(vb, t).normalize();
}

/** 夜色权重：0 = 白天，1 = 全黑 */
function nightFactor(h) {
  if (h < 4.2) return 1;
  if (h < 6.8) return 1 - smooth((h - 4.2) / 2.6);
  if (h < 17.2) return 0;
  if (h < 20.4) return smooth((h - 17.2) / 3.2);
  return 1;
}
/** 暮色权重：黄昏那一段的暖光 */
function duskFactor(h) {
  if (h < 15.6 || h > 20.2) return 0;
  const rise = smooth((h - 15.6) / 2.4);
  const fall = 1 - smooth((h - 18.6) / 1.6);
  return Math.min(rise, fall);
}

export function hourLabel(h) {
  if (h < 4.2) return '深夜';
  if (h < 6) return '将明';
  if (h < 9.5) return '清晨';
  if (h < 11.5) return '上午';
  if (h < 14.5) return '正午';
  if (h < 16.8) return '午后';
  if (h < 19.2) return '黄昏';
  if (h < 21.5) return '入夜';
  return '夜里';
}

export function hourKey(h) {
  if (h < 4.5) return 'night';
  if (h < 9.8) return 'dawn';
  if (h < 15.6) return 'noon';
  if (h < 20.2) return 'dusk';
  return 'night';
}

export function formatHour(h) {
  const hh = Math.floor(h) % 24;
  const mm = Math.floor((h - Math.floor(h)) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** 1 秒 = 多少小时（1x 时约 22 分钟过完一天） */
export const HOURS_PER_SECOND = 3 / 165;
export const SPEEDS = [0, 1, 2, 4, 8];

export class TimeSystem {
  constructor(hour = 6) {
    this.hour = ((hour % 24) + 24) % 24;
    this.speedIndex = 1;      // 0=暂停 1=1x 2=2x 3=4x 4=8x
    this.dragging = false;
  }

  get speed() { return SPEEDS[this.speedIndex]; }
  get auto() { return this.speed > 0 && !this.dragging; }
  get key() { return hourKey(this.hour); }
  get label() { return hourLabel(this.hour); }
  get clock() { return formatHour(this.hour); }

  setHour(h) {
    this.hour = ((h % 24) + 24) % 24;
    return this.sample();
  }

  cycleSpeed() {
    this.speedIndex = (this.speedIndex + 1) % SPEEDS.length;
    return this.speed;
  }

  advance(dt) {
    if (!this.auto) return false;
    this.hour = (this.hour + dt * HOURS_PER_SECOND * this.speed) % 24;
    return true;
  }

  /** 生成一份与 TIMES[key] 同结构的连续配置 */
  sample() {
    const h = this.hour;
    let i = 0;
    for (let k = 0; k < ANCHORS.length - 1; k++) {
      if (h >= ANCHORS[k].h && h <= ANCHORS[k + 1].h) { i = k; break; }
    }
    const a = ANCHORS[i], b = ANCHORS[i + 1];
    const raw = (h - a.h) / Math.max(0.0001, b.h - a.h);
    const t = smooth(raw);
    const A = TIMES[a.key], B = TIMES[b.key];
    const night = nightFactor(h);
    const dusk = duskFactor(h);

    const sunDir = dirLerp(A.sun.pos, B.sun.pos, t);
    // 白天天顶略抬一点，让影子随时刻真的在动
    const lift = 1 + 0.16 * Math.sin(Math.PI * Math.min(1, Math.max(0, (h - 5) / 13))) * (1 - night);
    const sunPos = [sunDir.x * 90, Math.max(6, sunDir.y * 90 * lift), sunDir.z * 90];

    return {
      key: hourKey(h),
      label: hourLabel(h),
      hour: h,
      night, dusk,
      sunDir: sunDir.toArray(),
      sky: lerpObj(A.sky, B.sky, t, ['top', 'mid', 'low', 'sun']),
      sun: {
        pos: sunPos,
        color: lerpHex(A.sun.color, B.sun.color, t),
        intensity: lerp(A.sun.intensity, B.sun.intensity, t)
      },
      ambient: lerpHex(A.ambient, B.ambient, t),
      fog: {
        color: lerpHex(A.fog.color, B.fog.color, t),
        density: lerp(A.fog.density, B.fog.density, t)
      },
      water: lerpObj(A.water, B.water, t, ['deep', 'shallow', 'sky']),
      exposure: lerp(A.exposure, B.exposure, t),
      bloom: lerp(0.2, 0.42, night),
      bloomThreshold: lerp(0.96, 0.84, night),
      wind: lerp(0.52, 0.34, night),
      auto: lerp(A.auto, B.auto, t)
    };
  }

  /** 下一档时辰的小时（睡觉 / T 键用） */
  nextHour() {
    const idx = TIME_ORDER.indexOf(this.key);
    return TIMES[TIME_ORDER[(idx + 1) % TIME_ORDER.length]].hour;
  }
}
