/* ----------------------------------------------------------------
   Value Noise + Perlin Noise + FBM
   纯 JS 实现，供程序化贴图和几何位移使用
   ---------------------------------------------------------------- */

// 基于 permutation 表的经典 Perlin 2D/3D
const P = new Uint8Array(512);
const base = new Uint8Array(256);
for (let i = 0; i < 256; i++) base[i] = i;
// seed
let seed = 1337;
function reseed(s) {
  seed = s >>> 0;
  let a = 1;
  for (let i = 0; i < 256; i++) {
    a = (a * 1664525 + 1013904223) >>> 0;
    base[i] = (a + i) & 255;
  }
  for (let i = 0; i < 512; i++) P[i] = base[i & 255];
}
reseed(seed);

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + t * (b - a);
const grad2 = (h, x, y) => {
  const u = h & 1 ? x : y;
  const v = h & 1 ? y : x;
  return ((h & 2) ? -u : u) + ((h & 4) ? -2 * v : 2 * v);
};
const grad3 = (h, x, y, z) => {
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return ((h & 1) ? -u : u) + ((h & 2) ? -v : v);
};

export function noise2(x, y) {
  const X = Math.floor(x) & 255;
  const Y = Math.floor(y) & 255;
  x -= Math.floor(x); y -= Math.floor(y);
  const u = fade(x), v = fade(y);
  const A = P[X] + Y, B = P[X + 1] + Y;
  return lerp(
    lerp(grad2(P[A], x, y), grad2(P[B], x - 1, y), u),
    lerp(grad2(P[A + 1], x, y - 1), grad2(P[B + 1], x - 1, y - 1), u),
    v
  );
}
export function noise3(x, y, z) {
  const X = Math.floor(x) & 255;
  const Y = Math.floor(y) & 255;
  const Z = Math.floor(z) & 255;
  x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
  const u = fade(x), v = fade(y), w = fade(z);
  const A = P[X] + Y, AA = P[A] + Z, AB = P[A + 1] + Z;
  const B = P[X + 1] + Y, BA = P[B] + Z, BB = P[B + 1] + Z;
  return lerp(
    lerp(
      lerp(grad3(P[AA], x, y, z), grad3(P[BA], x - 1, y, z), u),
      lerp(grad3(P[AB], x, y - 1, z), grad3(P[BB], x - 1, y - 1, z), u),
      v),
    lerp(
      lerp(grad3(P[AA + 1], x, y, z - 1), grad3(P[BA + 1], x - 1, y, z - 1), u),
      lerp(grad3(P[AB + 1], x, y - 1, z - 1), grad3(P[BB + 1], x - 1, y - 1, z - 1), u),
      v),
    w
  );
}

// Fractional Brownian Motion（多尺度叠加，输出通常在 [-1, 1]）
export function fbm2(x, y, oct = 5, lac = 2, gain = 0.5) {
  let amp = 1, freq = 1, sum = 0, norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * noise2(x * freq, y * freq);
    norm += amp;
    amp *= gain; freq *= lac;
  }
  return sum / norm;
}
export function fbm3(x, y, z, oct = 5, lac = 2, gain = 0.5) {
  let amp = 1, freq = 1, sum = 0, norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * noise3(x * freq, y * freq, z * freq);
    norm += amp;
    amp *= gain; freq *= lac;
  }
  return sum / norm;
}
// ridged multifractal（山脊感，输出在 [0, 1]）
export function ridged(x, y, oct = 5) {
  let sum = 0, amp = 1, freq = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    const n = 1 - Math.abs(noise2(x * freq, y * freq));
    sum += amp * n * n;
    norm += amp;
    amp *= 0.5; freq *= 2.1;
  }
  return sum / norm;
}
export function ridged3(x, y, z, oct = 5) {
  let sum = 0, amp = 1, freq = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    const n = 1 - Math.abs(noise3(x * freq, y * freq, z * freq));
    sum += amp * n * n;
    norm += amp;
    amp *= 0.5; freq *= 2.1;
  }
  return sum / norm;
}
