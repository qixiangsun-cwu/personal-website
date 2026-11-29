export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** 帧率无关的指数趋近 */
export const damp = (cur, target, lambda, dt) => lerp(cur, target, 1 - Math.exp(-lambda * dt));

export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutBack = (t) => {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/** 确定性伪随机（种子） */
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/** 平滑的类噪声，用于水面与风 */
export function noise1(x) {
  const i = Math.floor(x);
  const f = x - i;
  const h = (n) => {
    const s = Math.sin(n * 127.1) * 43758.5453;
    return s - Math.floor(s);
  };
  const u = f * f * (3 - 2 * f);
  return lerp(h(i), h(i + 1), u) * 2 - 1;
}

/**
 * 岸边草地高度。地面网格与玩家脚下高度共用这一个公式，
 * 保证人在草上走时不会悬空或陷进土里。
 */
export function shoreHeight(x, z) {
  const t = clamp((z - 9) / 55, 0, 1);
  let h = t * t * 2.6;
  h += noise1(x * 0.09 + 3.1) * 0.35 * t;
  h += noise1(x * 0.31 - 7.4) * 0.09 * t;
  h += noise1(z * 0.2) * 0.12;
  h *= smoothstep(8.4, 11.5, z);
  return h + 0.06;
}

export function formatClock(hour) {
  const h = Math.floor(hour) % 24;
  const m = Math.floor((hour % 1) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** 屏幕坐标 → NDC */
export function toNDC(x, y) {
  return {
    x: (x / window.innerWidth) * 2 - 1,
    y: -(y / window.innerHeight) * 2 + 1
  };
}

/** 数字转中文 */
export const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
export const cn = (n) => (n <= 10 ? CN[n] : String(n));
