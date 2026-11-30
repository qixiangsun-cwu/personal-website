/* =====================================================================
   Dream Room · 灯具开关（Lamp）
   ---------------------------------------------------------------------
   项目里两种灯的数据结构不同，这里统一成一个入口：
     · makeLampGlow() 生成的 GLB 灯（落地灯 Light_05）
         holder.userData.lamp = { light, halo, glowShell, pool, on }
     · 程序化书桌台灯
         holder.userData.lamp = { light, halo, on }
   关灯时不只是关点光源，还要把灯罩自发光、光晕、地面光斑一起收掉，
   否则灯"关了还在亮"会很出戏。

   用法：
     import { setLampOn, isLampOn, hasLamp } from './lamp.js';
     setLampOn(holder, false);
   ===================================================================== */

/** 这个 holder 是不是一盏能开关的灯 */
export function hasLamp(holder) {
  return !!(holder && holder.userData && holder.userData.lamp);
}

/** 灯当前是开着的吗 */
export function isLampOn(holder) {
  const l = holder && holder.userData && holder.userData.lamp;
  return !!(l && l.on);
}

/* =====================================================================
   全屋灯具登记表
   ---------------------------------------------------------------------
   昼夜切换要能把"所有会发光的家具 + 吸顶灯"一起开/关，
   所以每盏灯在初始化时登记一次（registerLamp），这里统一遍历。
   ===================================================================== */
const REGISTRY = [];

export function registerLamp(holder, label) {
  if (!hasLamp(holder)) return false;
  if (REGISTRY.some((r) => r.holder === holder)) return false;
  REGISTRY.push({ holder, label: label || holder.name.replace(/^furn_/, '') });
  return true;
}

/** 所有登记过的灯：[{ holder, label }] */
export function allLamps() {
  return REGISTRY.slice();
}

/** 一次开/关全屋的灯，返回受影响的盏数 */
export function setAllLamps(on) {
  let n = 0;
  for (const { holder } of REGISTRY) {
    if (setLampOn(holder, on)) n++;
  }
  return n;
}

/** 当前每盏灯的开关状态（写进 S.light 给验收/面板用） */
export function lampStates() {
  return REGISTRY.map(({ holder, label }) => ({ name: label, on: isLampOn(holder) }));
}

/* 首次调用时把"原本的亮度"记下来，之后开关只是在这套基准值上来回切 */
function remember(lamp, holder) {
  if (lamp.__base) return lamp.__base;
  const base = {
    intensity: lamp.light ? lamp.light.intensity : 0,
    emissive: [],          // [{ mat, v }]
    visible: [],           // [{ obj, v }]
  };
  holder.traverse((o) => {
    if (!o.isMesh || o.userData.__isShadow) return;
    if (lamp.glowShell && o === lamp.glowShell) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m && m.emissive) base.emissive.push({ mat: m, v: m.emissiveIntensity });
    }
  });
  lamp.__base = base;
  return base;
}

/**
 * 开关灯
 * @param {THREE.Object3D} holder 家具外壳（名字以 furn_ 开头）
 * @param {boolean} on
 * @param {object} [opt] { fade: 0~1 立即强度，默认直接切 }
 * @returns {boolean} 有没有找到灯（找不到返回 false，调用方可忽略）
 */
export function setLampOn(holder, on, opt = {}) {
  const lamp = holder && holder.userData && holder.userData.lamp;
  if (!lamp) return false;

  const base = remember(lamp, holder);
  lamp.on = !!on;

  if (lamp.light) lamp.light.intensity = on ? base.intensity : 0;
  for (const e of base.emissive) e.mat.emissiveIntensity = on ? e.v : 0;

  if (lamp.halo) lamp.halo.visible = !!on;
  if (lamp.glowShell) lamp.glowShell.visible = !!on;
  if (lamp.pool) lamp.pool.visible = !!on;
  /* 吸顶灯罩内的灯泡是 MeshBasic（不参与光照），关灯时必须一起藏起来，
     否则灯罩暗了、里面还有一颗亮白球，看着像"关不掉" */
  if (lamp.bulb) lamp.bulb.visible = !!on;
  /* 天花板一圈小筒灯（纯装饰的点）跟着一起明暗 */
  if (lamp.canMat) lamp.canMat.color.setHex(on ? (lamp.canOn || 0xfff3d8) : (lamp.canOff || 0xd8cec6));

  holder.userData.lightOn = !!on;
  return true;
}

/** 切换开关，返回切换后的状态（没有灯返回 null） */
export function toggleLamp(holder) {
  if (!hasLamp(holder)) return null;
  const next = !isLampOn(holder);
  setLampOn(holder, next);
  return next;
}
