import * as THREE from "three";
import { VRButton } from "three/addons/webxr/VRButton.js";
import { 房间配置 } from "./config.js?v=wall-records";
import { 构建场景 } from "./scene.js?v=wall-records";
import { 交互系统 } from "./interaction.js?v=wall-records";
import { 瞬移系统 } from "./teleport.js";
import { XRCore } from "./xr-core.js";
import { 绑定导览 } from "./guide.js";
import { 绑定面板拖动 } from "./draggable-panels.js";
import { NaturalXR } from "./xr-natural.js";

const 场景 = new THREE.Scene();
const 相机 = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, .05, 100);
const 渲染器 = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
渲染器.setPixelRatio(Math.min(window.devicePixelRatio, 2));
渲染器.setSize(window.innerWidth, window.innerHeight);
渲染器.shadowMap.enabled = true;
渲染器.shadowMap.type = THREE.PCFSoftShadowMap;
渲染器.outputColorSpace = THREE.SRGBColorSpace;
渲染器.toneMapping = THREE.ACESFilmicToneMapping;
渲染器.toneMappingExposure = 1.22;
渲染器.xr.enabled = true;
渲染器.xr.setReferenceSpaceType('local-floor');
document.body.prepend(渲染器.domElement);
document.body.appendChild(VRButton.createButton(渲染器));

// 玩家底盘是桌面移动与 VR 瞬移的唯一位移节点，相机和两只手柄均挂在其下。
const 玩家底盘 = new THREE.Group();
玩家底盘.name = "玩家底盘";
玩家底盘.position.set(0, 0, 3.05);
场景.add(玩家底盘);
相机.position.set(0, 1.62, 0);
相机.rotation.order = "YXZ";
玩家底盘.add(相机);

const 手柄数组 = [渲染器.xr.getController(0), 渲染器.xr.getController(1)];
手柄数组.forEach((手柄, 索引) => {
  手柄.name = `VR手柄${索引 + 1}`;
  手柄.addEventListener("connected", (事件) => {
    手柄.userData.输入源 = 事件.data;
    const 模型 = new THREE.Mesh(
      new THREE.CylinderGeometry(.018, .025, .13, 12),
      new THREE.MeshStandardMaterial({ color: 0x302622, roughness: .55, metalness: .35 })
    );
    模型.rotation.x = Math.PI / 2;
    模型.position.z = .04;
    手柄.add(模型);
  });
  手柄.addEventListener("disconnected", () => { 手柄.userData.输入源 = null; });
  玩家底盘.add(手柄);
});

// Canvas 生成招牌和浮动标签前，先等待本地字体就绪。
await document.fonts.load("48px 'VocalTide Rascal'").catch(() => []);
const 场景对象 = 构建场景(场景);
const 交互 = new 交互系统({
  场景,
  相机,
  渲染器,
  设备数组: 场景对象.设备数组,
  幕布: 场景对象.幕布,
  灯光: 场景对象.灯光,
  手柄数组
});
const 瞬移 = new 瞬移系统({ 场景, 玩家底盘, 地面: 场景对象.地面, 手柄数组, 渲染器, 相机 });
const VR交互 = new NaturalXR({scene:场景,renderer:渲染器,rig:玩家底盘,camera:相机,interaction:交互,controllers:手柄数组,teleport:瞬移});
交互.VR交互 = VR交互;
绑定导览(交互);
绑定面板拖动();
XRCore.goal("entered");
XRCore.track("session_open", { mode: "desktop" });
for (const [channel, media] of Object.entries(交互.音频.轨道)) {
  media.addEventListener("playing", () => {
    XRCore.track("media_play", { channel, seconds: Math.round(media.currentTime), ...(channel === "vinyl" ? { record: 交互.已装入唱片?.userData.标识, track: 交互.音频.当前唱片标题 } : {}) });
    const goal = { vinyl: "vinyl_played", tape: "tape_played", film: "projection_played" }[channel];
    if (goal) XRCore.goal(goal);
  });
  media.addEventListener("pause", () => XRCore.track("media_pause", { channel, seconds: Math.round(media.currentTime) }));
  media.addEventListener("ended", () => XRCore.track("media_ended", { channel }));
}

const 按键 = new Set();
let 正在拖拽 = false;
let 已拖动 = false;
let 上一指针 = { x: 0, y: 0 };
let 按下位置 = { x: 0, y: 0 };
let 偏航 = 0;
let 俯仰 = 0;
let 站立视角 = null;
let VR前视角 = null;
const 起身按钮 = document.querySelector("#stand-chair");

document.querySelector("#sit-chair").addEventListener("click", () => {
  if (站立视角 || 渲染器.xr.isPresenting) return;
  const 椅子 = 交互.找设备("复古扶手椅");
  const 眼睛 = 椅子.localToWorld(椅子.userData.坐姿视点.clone());
  const 朝向 = 场景对象.幕布.getWorldPosition(new THREE.Vector3()).sub(眼睛);
  站立视角 = { 底盘: 玩家底盘.position.clone(), 相机位置: 相机.position.clone(), 偏航, 俯仰 };
  玩家底盘.position.set(眼睛.x, 0, 眼睛.z);
  相机.position.set(0, 眼睛.y, 0);
  偏航 = Math.atan2(-朝向.x, -朝向.z);
  俯仰 = Math.atan2(朝向.y, Math.hypot(朝向.x, 朝向.z));
  相机.rotation.set(俯仰, 偏航, 0);
  交互.已坐下 = true;
  XRCore.goal("seated");
  XRCore.track("sit");
  交互.坐下按钮.hidden = true;
  交互.关闭介绍();
  起身按钮.hidden = false;
  按键.clear();
});

function 起身() {
  if (!站立视角) return;
  玩家底盘.position.copy(站立视角.底盘);
  相机.position.copy(站立视角.相机位置);
  ({ 偏航, 俯仰 } = 站立视角);
  相机.rotation.set(俯仰, 偏航, 0);
  站立视角 = null;
  交互.已坐下 = false;
  XRCore.track("stand");
  起身按钮.hidden = true;
  交互.关闭介绍();
  按键.clear();
}
起身按钮.addEventListener("click", 起身);
渲染器.xr.addEventListener("sessionstart", () => {
  起身();
  if(交互.桌面持有物) {const 物品=交互.桌面持有物;场景.attach(物品);交互.桌面持有物=null;交互.释放设备(物品);}
  VR前视角 = {位置:相机.position.clone(),旋转:相机.rotation.clone(),底盘:玩家底盘.position.clone(),底盘旋转:玩家底盘.rotation.clone()};
  相机.position.set(0,0,0); 相机.rotation.set(0,0,0);
  按键.clear(); document.body.classList.add('in-xr');
  XRCore.track("xr_enter");
});
渲染器.xr.addEventListener("sessionend", () => {
  if(VR前视角) {相机.position.copy(VR前视角.位置);相机.rotation.copy(VR前视角.旋转);玩家底盘.position.copy(VR前视角.底盘);玩家底盘.rotation.copy(VR前视角.底盘旋转);VR前视角=null;}
  document.body.classList.remove('in-xr');按键.clear();XRCore.track('xr_exit');
  相机.fov=68;相机.aspect=window.innerWidth/window.innerHeight;相机.updateProjectionMatrix();
});

window.addEventListener("keydown", (事件) => {
  if (事件.target.closest?.("input, textarea, select, button, [contenteditable]")) return;
  按键.add(事件.code);
});
window.addEventListener("keyup", (事件) => 按键.delete(事件.code));
window.addEventListener("blur", () => 按键.clear());

渲染器.domElement.addEventListener("pointerdown", (事件) => {
  if (事件.button !== 0 || 渲染器.xr.isPresenting) return;
  正在拖拽 = true;
  已拖动 = false;
  上一指针 = { x: 事件.clientX, y: 事件.clientY };
  按下位置 = { ...上一指针 };
  渲染器.domElement.setPointerCapture(事件.pointerId);
});

渲染器.domElement.addEventListener("pointermove", (事件) => {
  if (!正在拖拽 || 渲染器.xr.isPresenting) return;
  const dx = 事件.clientX - 上一指针.x;
  const dy = 事件.clientY - 上一指针.y;
  if (Math.hypot(事件.clientX - 按下位置.x, 事件.clientY - 按下位置.y) > 5) 已拖动 = true;
  偏航 -= dx * .0032;
  俯仰 = THREE.MathUtils.clamp(俯仰 - dy * .003, -1.18, 1.18);
  相机.rotation.set(俯仰, 偏航, 0);
  上一指针 = { x: 事件.clientX, y: 事件.clientY };
});

渲染器.domElement.addEventListener("pointerup", (事件) => {
  if (!正在拖拽 || 渲染器.xr.isPresenting) return;
  正在拖拽 = false;
  if (!已拖动 && !VR交互.desktopClick(事件)) 交互.处理桌面点击(事件);
});

渲染器.domElement.addEventListener("wheel", (事件) => {
  if (渲染器.xr.isPresenting) return;
  事件.preventDefault();
  if (站立视角) return;
  const 方向 = new THREE.Vector3();
  相机.getWorldDirection(方向);
  方向.y = 0;
  方向.normalize();
  玩家底盘.position.addScaledVector(方向, Math.sign(事件.deltaY) * -.28);
  限制玩家位置();
}, { passive: false });

function 限制玩家位置() {
  const 边界 = 房间配置.移动边界;
  玩家底盘.position.x = THREE.MathUtils.clamp(玩家底盘.position.x, 边界.最小X, 边界.最大X);
  玩家底盘.position.z = THREE.MathUtils.clamp(玩家底盘.position.z, 边界.最小Z, 边界.最大Z);
}

function 更新桌面移动(帧间隔) {
  if (渲染器.xr.isPresenting || 站立视角) return;
  const 前后 = (按键.has("KeyW") || 按键.has("ArrowUp") ? 1 : 0) - (按键.has("KeyS") || 按键.has("ArrowDown") ? 1 : 0);
  const 左右 = (按键.has("KeyD") || 按键.has("ArrowRight") ? 1 : 0) - (按键.has("KeyA") || 按键.has("ArrowLeft") ? 1 : 0);
  if (!前后 && !左右) return;
  const 前向 = new THREE.Vector3(-Math.sin(偏航), 0, -Math.cos(偏航));
  const 右向 = new THREE.Vector3(Math.cos(偏航), 0, -Math.sin(偏航));
  const 移动 = 前向.multiplyScalar(前后).add(右向.multiplyScalar(左右)).normalize();
  玩家底盘.position.addScaledVector(移动, 帧间隔 * 2.15);
  限制玩家位置();
}

document.querySelector("#help-button").addEventListener("click", () => 交互.显示帮助());
document.querySelector("#reset-button").addEventListener("click", () => 交互.复位物品());
document.querySelector("#left-wall-light").addEventListener("click", () => 交互.切换墙灯("左"));
document.querySelector("#right-wall-light").addEventListener("click", () => 交互.切换墙灯("右"));
window.addEventListener("resize", () => {
  相机.aspect = window.innerWidth / window.innerHeight;
  相机.updateProjectionMatrix();
  渲染器.setSize(window.innerWidth, window.innerHeight);
});

const 时钟 = new THREE.Clock();
const 相机世界位置 = new THREE.Vector3();
渲染器.setAnimationLoop((时间) => {
  const 帧间隔 = Math.min(时钟.getDelta(), .05);
  更新桌面移动(帧间隔);
  if(渲染器.xr.isPresenting) {玩家底盘.updateMatrixWorld(true);渲染器.xr.updateCamera(相机);}
  VR交互.update(时间, 帧间隔);
  瞬移.更新();
  交互.更新(时间, 帧间隔);
  相机.getWorldPosition(相机世界位置);
  场景对象.装饰更新(相机世界位置);
  渲染器.render(场景, 相机);
});

requestAnimationFrame(() => {
  document.querySelector("#loading").classList.add("hidden");
  交互.显示提示("工作室已开放 · 点击操作说明开始探索");
});
