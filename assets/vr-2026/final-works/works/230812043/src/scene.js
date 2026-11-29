import * as THREE from 'three';
import { metal, glow } from './textures.js';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';

export const ROOM_R = 5.0;
export const ROOM_H = 4.0;
export const ENGINE_ROOM = { x: 0, z: -14.5, r: 6.5, h: 5.2 };
export const CORRIDOR = { x: 0, z: -6.5, hw: 1.15, hd: 2.1, h: 3.0 };
export const ENGINE_POS = new THREE.Vector3(0, 0, -16.3);

const COL = {
  wall: 0x27333f,
  wallDark: 0x1b242e,
  floor: 0x1d2732,
  steel: 0x516274,
  steelDark: 0x333d49,
  cyan: 0x3fb6e8,
  gold: 0xffb657,
  danger: 0xd45a3c
};

function faceCenter(x, z) {
  return Math.atan2(-x, -z);
}

/** 在指定位置放一块低多边形金属板 */
function slab(w, h, d, mat) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

function angleNear(a, center, half) {
  const d = Math.atan2(Math.sin(a - center), Math.cos(a - center));
  return Math.abs(d) < half;
}

/** 圆形舱室：地板 + 带门洞的环形墙 + 天花板 + 立柱 / 检修板 */
function buildRoomShell(scene, opt) {
  const { x, z, r, h, gapCenter, gapHalf, matWall, matFloor, matDark } = opt;
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  scene.add(group);

  const floor = new THREE.Mesh(new THREE.CircleGeometry(r, 48), matFloor);
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);

  const wallGeo = new THREE.CylinderGeometry(r, r, h, 48, 1, true, gapCenter + gapHalf, Math.PI * 2 - gapHalf * 2);
  const wall = new THREE.Mesh(wallGeo, matWall.clone());
  wall.material.side = THREE.BackSide;
  wall.position.y = h / 2;
  group.add(wall);

  const ceiling = new THREE.Mesh(new THREE.CircleGeometry(r, 40), matDark);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = h;
  group.add(ceiling);

  const ribMat = metal(0x1a232d, { roughness: 0.8, metalness: 0.5 });
  const ribCount = Math.round(r * 5.5);
  for (let i = 0; i < ribCount; i++) {
    const a = (i / ribCount) * Math.PI * 2;
    if (angleNear(a, gapCenter, gapHalf + 0.02)) continue;
    const rib = slab(0.16, h, 0.1, ribMat);
    rib.position.set(Math.sin(a) * (r - 0.06), h / 2, Math.cos(a) * (r - 0.06));
    rib.rotation.y = a;
    group.add(rib);
  }

  const panelMat = metal(0x222c37, { roughness: 0.85, metalness: 0.4 });
  const stripMat = glow(0x2b6d92, 1.05);
  const panelCount = Math.round(r * 2.4);
  for (let i = 0; i < panelCount; i++) {
    const a = ((i + 0.5) / panelCount) * Math.PI * 2;
    if (angleNear(a, gapCenter, gapHalf + 0.05)) continue;
    const panel = slab(1.2, h * 0.42, 0.05, panelMat);
    panel.position.set(Math.sin(a) * (r - 0.09), h * 0.42, Math.cos(a) * (r - 0.09));
    panel.rotation.y = a;
    group.add(panel);

    const strip = slab(1.05, 0.018, 0.012, stripMat);
    strip.position.set(Math.sin(a) * (r - 0.12), h * 0.66, Math.cos(a) * (r - 0.12));
    strip.rotation.y = a;
    group.add(strip);
  }

  // 竖向管路，贴墙布置
  const pipeMat = metal(0x3b4b58, { roughness: 0.6, metalness: 0.65 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.12;
    if (angleNear(a, gapCenter, gapHalf + 0.08)) continue;
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, h * 0.9, 6), pipeMat);
    pipe.position.set(Math.sin(a) * (r - 0.18), h * 0.45, Math.cos(a) * (r - 0.18));
    group.add(pipe);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 4, 8), metal(0x7a6a4a, { metalness: 0.7, roughness: 0.5 }));
    collar.rotation.x = Math.PI / 2;
    collar.position.set(Math.sin(a) * (r - 0.18), h * 0.24, Math.cos(a) * (r - 0.18));
    group.add(collar);
  }

  return { group, floor, wall, ceiling };
}

export function buildWorld(scene) {
  const world = {
    parts: {},
    grabbables: [],
    stations: {},
    sockets: [],
    props: []
  };

  const matWall = metal(COL.wall, { roughness: 0.92, metalness: 0.25 });
  const matFloor = metal(COL.floor, { roughness: 0.85, metalness: 0.3 });
  const matSteel = metal(COL.steel, { roughness: 0.55, metalness: 0.7 });
  const matDark = metal(COL.steelDark, { roughness: 0.7, metalness: 0.6 });
  const matCyan = glow(COL.cyan, 1.4);
  const matGold = glow(COL.gold, 1.4);

  // 可用零件与废弃件统一使用同一色系的金属材质，
  // 不能再靠“锈色”一眼分辨，必须用扫描探测仪识别。
  const matPart = metal(0x5b6a7a, { roughness: 0.45, metalness: 0.8 });
  const matPartDark = metal(0x39434f, { roughness: 0.5, metalness: 0.75 });

  const BENCH_POS = new THREE.Vector3(-3.7, 0, -1.3);
  const BIN_POS = new THREE.Vector3(3.7, 0, -1.5);
  const CRATE_POS = new THREE.Vector3(-3.7, 0, 2.3);
  const CRATE2_POS = new THREE.Vector3(3.75, 0, 2.55);

  // ————————————————— 零件舱（A 舱） —————————————————
  const room = buildRoomShell(scene, {
    x: 0, z: 0, r: ROOM_R, h: ROOM_H,
    gapCenter: Math.PI, gapHalf: 0.26,
    matWall, matFloor, matDark
  });
  world.room = room.group;

  const floorRing = new THREE.Mesh(new THREE.TorusGeometry(ROOM_R - 0.2, 0.016, 4, 48), matCyan);
  floorRing.rotation.x = Math.PI / 2;
  floorRing.position.y = 0.012;
  room.group.add(floorRing);
  world.floorRing = floorRing;

  // 地面分区块
  const zoneRingMat = new THREE.MeshBasicMaterial({ color: 0x2c6f92, transparent: true, opacity: 0.35, toneMapped: false });
  [
    [BENCH_POS.x, BENCH_POS.z, 1.15],
    [BIN_POS.x, BIN_POS.z, 0.7],
    [CRATE_POS.x, CRATE_POS.z, 0.78],
    [CRATE2_POS.x, CRATE2_POS.z, 0.62]
  ].forEach(([x, z, r]) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.01, 3, 32), zoneRingMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, 0.016, z);
    room.group.add(ring);
  });

  // 地面检修格栅，填补空旷感
  const plateMat = metal(0x24303c, { roughness: 0.9, metalness: 0.35 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    const plate = slab(0.72, 0.02, 1.1, plateMat);
    plate.position.set(Math.sin(a) * 3.4, 0.008, Math.cos(a) * 3.4);
    plate.rotation.y = a + 0.2;
    room.group.add(plate);
  }
  for (let i = 0; i < 5; i++) {
    const bar = slab(2.2, 0.015, 0.06, matDark);
    bar.position.set(0, 0.01, 1.2 + i * 0.42);
    bar.rotation.y = 0.12;
    room.group.add(bar);
  }

  // 舱门（玩家背后，已封闭的外舱门）
  const doorFrame = new THREE.Group();
  doorFrame.position.set(0, 0, ROOM_R - 0.12);
  const doorMat = metal(0x18212b, { roughness: 0.9, metalness: 0.4 });
  const dp = slab(1.5, 2.1, 0.12, doorMat);
  dp.position.y = 1.05;
  doorFrame.add(dp);
  [-0.6, 0.6].forEach(x => {
    const edge = slab(0.05, 2.1, 0.14, matCyan);
    edge.position.set(x, 1.05, 0.02);
    doorFrame.add(edge);
  });
  room.group.add(doorFrame);
  world.door = doorFrame;

  // 墙壁挂屏与吊灯
  const screenGlow = glow(0x2f86b8, 1.0);
  [[2.2, 2.1, 0.9], [-2.0, 2.5, 0.7], [1.4, 1.45, 0.55]].forEach(([a, y, s]) => {
    const panel = slab(1.1 * s, 0.62 * s, 0.04, glow(0x123246, 0.45));
    panel.position.set(Math.sin(a) * (ROOM_R - 0.12), y, Math.cos(a) * (ROOM_R - 0.12));
    panel.rotation.y = a;
    room.group.add(panel);
    const line = slab(0.9 * s, 0.02, 0.02, screenGlow);
    line.position.set(Math.sin(a) * (ROOM_R - 0.14), y - 0.2 * s, Math.cos(a) * (ROOM_R - 0.14));
    line.rotation.y = a;
    room.group.add(line);
  });

  const lampMat = glow(0x9fd8ff, 1.6);
  [[-2.6, 0, -0.3], [2.7, 0, 1.4]].forEach(([x, , z]) => {
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.7, 5), matDark);
    cable.position.set(x, ROOM_H - 0.35, z);
    room.group.add(cable);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.2, 8, 1, true), metal(0x2c3a46, { roughness: 0.7, metalness: 0.6 }));
    shade.position.set(x, ROOM_H - 0.76, z);
    shade.rotation.x = Math.PI;
    room.group.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), lampMat);
    bulb.position.set(x, ROOM_H - 0.84, z);
    room.group.add(bulb);
  });

  // ————————————————— 地面引导线（到工作台） —————————————————
  const guide = new THREE.Group();
  scene.add(guide);
  world.guide = guide;
  const guideMat = new THREE.MeshBasicMaterial({ color: 0x49d2ff, transparent: true, opacity: 0.55, toneMapped: false });
  world.guideMat = guideMat;
  const guideFrom = new THREE.Vector3(0, 0.014, 4.0);
  const guideTo = new THREE.Vector3(-3.05, 0.014, -0.55);
  const guideSteps = 40;
  for (let i = 0; i < guideSteps; i++) {
    const t = i / (guideSteps - 1);
    const p = guideFrom.clone().lerp(guideTo, t);
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.05 + 0.05 * Math.sin(t * Math.PI)), guideMat);
    dash.rotation.x = -Math.PI / 2;
    dash.rotation.z = Math.atan2(guideTo.x - guideFrom.x, guideTo.z - guideFrom.z) + Math.PI / 2;
    dash.position.copy(p);
    guide.add(dash);
  }

  // ————————————————— 工作台 / 扫描区（左前方） —————————————————
  const workbench = new THREE.Group();
  workbench.position.copy(BENCH_POS);
  workbench.rotation.y = faceCenter(BENCH_POS.x, BENCH_POS.z);
  scene.add(workbench);

  const top = slab(1.5, 0.07, 0.9, matSteel);
  top.position.y = 0.86;
  workbench.add(top);
  const rim = slab(1.54, 0.03, 0.94, matCyan);
  rim.position.y = 0.83;
  workbench.add(rim);
  for (const [dx, dz] of [[-0.66, -0.36], [0.66, -0.36], [-0.66, 0.36], [0.66, 0.36]]) {
    const leg = slab(0.07, 0.83, 0.07, matDark);
    leg.position.set(dx, 0.415, dz);
    workbench.add(leg);
  }
  const screen = slab(1.2, 0.38, 0.05, matDark);
  screen.position.set(0, 1.36, -0.42);
  screen.rotation.x = -0.22;
  workbench.add(screen);
  const screenGlow2 = slab(1.08, 0.26, 0.02, glow(0x2f86b8, 0.9));
  screenGlow2.position.set(0, 1.365, -0.39);
  screenGlow2.rotation.x = -0.22;
  workbench.add(screenGlow2);
  const drawer = slab(1.3, 0.16, 0.78, matDark);
  drawer.position.y = 0.68;
  workbench.add(drawer);
  // 台面下方的工具箱
  const toolBox = slab(0.42, 0.26, 0.3, metal(0x3d4a3a, { roughness: 0.85, metalness: 0.4 }));
  toolBox.position.set(-0.95, 0.13, 0.3);
  toolBox.rotation.y = 0.3;
  workbench.add(toolBox);

  world.stations.workbench = workbench;
  workbench.userData.selectable = { id: 'workbench', name: '扫描工作台' };
  world.selectableRoots = [workbench];

  const benchTop = 0.895;

  // ————————————————— 零件模型 —————————————————

  /** 机械臂零件（可用） */
  const armPart = new THREE.Group();
  {
    const body = slab(0.16, 0.07, 0.1, matPart);
    armPart.add(body);
    const joint = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.09, 6), matPartDark);
    joint.rotation.z = Math.PI / 2;
    joint.position.set(0.1, 0.01, 0);
    armPart.add(joint);
    const jaw = slab(0.07, 0.035, 0.035, matPart);
    jaw.position.set(0.17, 0.035, 0.03);
    armPart.add(jaw);
    const jaw2 = jaw.clone();
    jaw2.position.z = -0.03;
    armPart.add(jaw2);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.11, 6), matGold);
    pin.position.set(-0.06, 0.035, 0);
    armPart.add(pin);
  }
  armPart.position.set(-0.52, benchTop + 0.05, -0.26);
  armPart.rotation.y = 0.5;
  workbench.add(armPart);

  /** 导能线圈（可用） */
  const coilPart = new THREE.Group();
  {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 5, 14), matPart);
    ring.rotation.x = Math.PI / 2;
    coilPart.add(ring);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.055, 8), matPartDark);
    coilPart.add(hub);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.09, 6), matGold);
    post.rotation.z = Math.PI / 2;
    post.position.x = 0.075;
    coilPart.add(post);
  }
  coilPart.position.set(-0.16, benchTop + 0.035, -0.26);
  coilPart.rotation.y = 0.3;
  workbench.add(coilPart);

  /** 能源晶体（可用） */
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), glow(0x38e0ff, 2.0));
  crystal.position.set(0.24, benchTop + 0.085, -0.24);
  workbench.add(crystal);
  const crystalStand = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.03, 8), matDark);
  crystalStand.position.set(0.24, benchTop + 0.015, -0.24);
  workbench.add(crystalStand);

  /** 废弃件：外形像正经零件，只能靠扫描分辨 */
  const gearJunk = new THREE.Group();
  {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.028, 12), matPart);
    gearJunk.add(disc);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const tooth = slab(0.026, 0.026, 0.022, matPartDark);
      tooth.position.set(Math.sin(a) * 0.062, 0, Math.cos(a) * 0.062);
      tooth.rotation.y = a;
      gearJunk.add(tooth);
    }
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.032, 8), matDark);
    gearJunk.add(hole);
  }
  gearJunk.position.set(0.56, benchTop + 0.02, -0.24);
  gearJunk.rotation.y = 0.7;
  workbench.add(gearJunk);

  const bracketJunk = new THREE.Group();
  {
    const a = slab(0.14, 0.03, 0.06, matPart);
    bracketJunk.add(a);
    const b = slab(0.03, 0.1, 0.06, matPartDark);
    b.position.set(-0.055, 0.055, 0);
    bracketJunk.add(b);
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.05, 6), matGold);
    bolt.rotation.z = Math.PI / 2;
    bolt.position.set(0.05, 0, 0);
    bracketJunk.add(bolt);
  }
  bracketJunk.position.set(-0.22, benchTop + 0.035, 0.26);
  bracketJunk.rotation.y = -0.4;
  workbench.add(bracketJunk);

  const shellJunk = new THREE.Group();
  {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.016, 4, 12), matPart);
    ring.rotation.x = Math.PI / 2;
    shellJunk.add(ring);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.038, 0.055, 10, 1, true), matPartDark);
    cup.position.y = -0.02;
    shellJunk.add(cup);
  }
  shellJunk.position.set(0.14, benchTop + 0.03, 0.26);
  shellJunk.rotation.y = 0.9;
  workbench.add(shellJunk);

  /** 授权芯片盒（容器） */
  const chipBox = new THREE.Group();
  {
    const bottom = slab(0.18, 0.03, 0.13, matDark);
    chipBox.add(bottom);
    const wallA = slab(0.18, 0.06, 0.02, matSteel);
    wallA.position.set(0, 0.045, -0.055);
    chipBox.add(wallA);
    const wallB = slab(0.02, 0.06, 0.13, matSteel);
    wallB.position.set(-0.08, 0.045, 0);
    chipBox.add(wallB);
    const wallC = wallB.clone();
    wallC.position.x = 0.08;
    chipBox.add(wallC);
    const pad = slab(0.14, 0.004, 0.09, glow(0x2f86b8, 0.8));
    pad.position.y = 0.017;
    chipBox.add(pad);
  }
  chipBox.position.set(0.58, benchTop + 0.02, 0.24);
  chipBox.rotation.y = -0.35;
  workbench.add(chipBox);

  /** 授权芯片 */
  const chip = new THREE.Group();
  {
    const body = slab(0.1, 0.012, 0.065, metal(0x2c3948, { roughness: 0.4, metalness: 0.8 }));
    chip.add(body);
    const stripe = slab(0.088, 0.004, 0.014, matGold);
    stripe.position.y = 0.008;
    chip.add(stripe);
    const led = slab(0.02, 0.01, 0.01, glow(0x66ffaa, 1.6));
    led.position.set(0.036, 0.008, 0.018);
    chip.add(led);
  }
  chip.position.set(0.58, benchTop + 0.04, 0.22);
  chip.rotation.y = -0.35;
  workbench.add(chip);

  /** 扫描探测仪 */
  const scanner = new THREE.Group();
  {
    const body = slab(0.075, 0.07, 0.17, matSteel);
    scanner.add(body);
    const grip = slab(0.05, 0.1, 0.055, matDark);
    grip.position.set(0, -0.075, 0.04);
    scanner.add(grip);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.05, 8), matDark);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 0.014, -0.1);
    scanner.add(lens);
    const emitter = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 8, 1, true), glow(0x49d2ff, 1.6));
    emitter.rotation.x = -Math.PI / 2;
    emitter.position.set(0, 0.014, -0.16);
    scanner.add(emitter);
    const topStrip = slab(0.06, 0.012, 0.1, matCyan);
    topStrip.position.set(0, 0.042, 0);
    scanner.add(topStrip);
  }
  scanner.position.set(-0.6, benchTop + 0.05, 0.26);
  scanner.rotation.set(0, -0.2, Math.PI / 2);
  workbench.add(scanner);

  // ————————————————— 回收桶（右前方） —————————————————
  const bin = new THREE.Group();
  bin.position.copy(BIN_POS);
  bin.rotation.y = faceCenter(BIN_POS.x, BIN_POS.z);
  scene.add(bin);
  {
    const bodyMat = metal(0x3d5a4a, { roughness: 0.7, metalness: 0.6, side: THREE.DoubleSide });
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.27, 0.9, 12, 1, true), bodyMat);
    shell.position.y = 0.45;
    bin.add(shell);
    const bottom = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.05, 12), matDark);
    bottom.position.y = 0.025;
    bin.add(bottom);
    const rimTop = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.024, 4, 14), glow(0x6ee6b0, 1.1));
    rimTop.rotation.x = Math.PI / 2;
    rimTop.position.y = 0.9;
    bin.add(rimTop);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const v = slab(0.045, 0.12, 0.02, matCyan);
      v.position.set(Math.sin(a) * 0.35, 0.96, Math.cos(a) * 0.35);
      v.rotation.y = a;
      bin.add(v);
    }
  }
  world.stations.bin = bin;
  world.binZone = { center: BIN_POS.clone(), radius: 0.35, rimY: 0.9 };

  // ————————————————— 零件箱散落区（左后方 / 右后方） —————————————————
  const buildCrate = (pos, rot, scale) => {
    const crateMat = metal(0x384934, { roughness: 0.9, metalness: 0.3 });
    const g = new THREE.Group();
    g.position.copy(pos);
    g.rotation.y = rot;
    g.scale.setScalar(scale);
    scene.add(g);
    const c1 = slab(0.62, 0.44, 0.62, crateMat);
    c1.position.y = 0.22;
    g.add(c1);
    const lid = slab(0.66, 0.04, 0.66, matDark);
    lid.position.y = 0.455;
    g.add(lid);
    const c2 = slab(0.42, 0.3, 0.42, crateMat);
    c2.position.set(0.08, 0.625, -0.04);
    c2.rotation.y = 0.3;
    g.add(c2);
    [0.28, 0.72].forEach(t => {
      const band = slab(0.64, 0.02, 0.64, matGold);
      band.position.y = 0.44 * t;
      g.add(band);
    });
    const glowPad = slab(0.3, 0.008, 0.2, glow(0x2f86b8, 0.7));
    glowPad.position.set(-0.3, 0.008, 0.42);
    g.add(glowPad);
    return g;
  };
  const crateGroup = buildCrate(CRATE_POS, faceCenter(CRATE_POS.x, CRATE_POS.z) + 0.35, 1);
  const crateGroup2 = buildCrate(CRATE2_POS, faceCenter(CRATE2_POS.x, CRATE2_POS.z) - 0.5, 0.85);

  // 地面散落的螺栓 / 垫片（纯装饰）
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 1.8 + Math.random() * 2.4;
    const piece = Math.random() > 0.5
      ? new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.03, 5), matGold)
      : slab(0.05, 0.006, 0.04, matPartDark);
    piece.position.set(Math.sin(a) * r, 0.015, Math.cos(a) * r);
    piece.rotation.y = Math.random() * Math.PI;
    scene.add(piece);
  }

  /** 散落在地上的废弃件 */
  const moduleJunk = new THREE.Group();
  {
    const body = slab(0.12, 0.055, 0.085, matPartDark);
    moduleJunk.add(body);
    const plate = slab(0.1, 0.012, 0.06, matPart);
    plate.position.y = 0.034;
    moduleJunk.add(plate);
    for (let i = 0; i < 3; i++) {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.04, 5), matGold);
      pin.position.set(-0.03 + i * 0.03, 0.055, 0);
      moduleJunk.add(pin);
    }
  }
  moduleJunk.position.set(-3.15, 0.045, 2.95);
  moduleJunk.rotation.y = 0.8;
  scene.add(moduleJunk);

  const rodJunk = new THREE.Group();
  {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.18, 6), matPart);
    rod.rotation.z = Math.PI / 2;
    rodJunk.add(rod);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.035, 8), matPartDark);
    collar.rotation.z = Math.PI / 2;
    collar.position.x = -0.045;
    rodJunk.add(collar);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.045, 6), matGold);
    tip.rotation.z = -Math.PI / 2;
    tip.position.x = 0.1;
    rodJunk.add(tip);
  }
  rodJunk.position.set(-4.05, 0.03, 1.8);
  rodJunk.rotation.y = 1.1;
  scene.add(rodJunk);

  const valveJunk = new THREE.Group();
  {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 4, 12), matPart);
    wheel.rotation.x = Math.PI / 2;
    valveJunk.add(wheel);
    for (let i = 0; i < 3; i++) {
      const spoke = slab(0.09, 0.012, 0.018, matPartDark);
      spoke.rotation.y = (i / 3) * Math.PI;
      valveJunk.add(spoke);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.07, 6), matGold);
    stem.position.y = -0.03;
    valveJunk.add(stem);
  }
  valveJunk.position.set(2.45, 0.06, 2.85);
  valveJunk.rotation.set(0.5, 0.4, 0.2);
  scene.add(valveJunk);

  const plateJunk = new THREE.Group();
  {
    const p = slab(0.16, 0.012, 0.11, matPart);
    plateJunk.add(p);
    const rib = slab(0.14, 0.02, 0.02, matPartDark);
    rib.position.set(0, 0.015, -0.03);
    plateJunk.add(rib);
    const corner = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 6), matGold);
    corner.position.set(0.06, 0.012, 0.04);
    plateJunk.add(corner);
  }
  plateJunk.position.set(-1.5, 0.03, 3.4);
  plateJunk.rotation.y = -0.6;
  scene.add(plateJunk);

  const fuseJunk = new THREE.Group();
  {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 8), matPartDark);
    body.rotation.z = Math.PI / 2;
    fuseJunk.add(body);
    [-0.055, 0.055].forEach(x => {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.02, 8), matPart);
      cap.rotation.z = Math.PI / 2;
      cap.position.x = x;
      fuseJunk.add(cap);
    });
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.006, 4, 8), matGold);
    band.rotation.y = Math.PI / 2;
    fuseJunk.add(band);
  }
  fuseJunk.position.set(3.5, 0.04, -0.15);
  fuseJunk.rotation.y = 0.3;
  scene.add(fuseJunk);

  // ————————————————— 连接走廊 —————————————————
  const corridor = new THREE.Group();
  scene.add(corridor);
  const corFloorMat = matFloor.clone();
  const corWallMat = metal(0x202b36, { roughness: 0.9, metalness: 0.35 });
  {
    const floor = slab(CORRIDOR.hw * 2, 0.04, CORRIDOR.hd * 2, corFloorMat);
    floor.position.set(0, -0.02, CORRIDOR.z);
    corridor.add(floor);
    const ceil = slab(CORRIDOR.hw * 2, 0.06, CORRIDOR.hd * 2, matDark);
    ceil.position.set(0, CORRIDOR.h, CORRIDOR.z);
    corridor.add(ceil);
    [-1, 1].forEach(sign => {
      const wall = slab(0.08, CORRIDOR.h, CORRIDOR.hd * 2, corWallMat);
      wall.position.set(sign * CORRIDOR.hw, CORRIDOR.h / 2, CORRIDOR.z);
      corridor.add(wall);
      // 墙面线缆与灯带
      for (let i = 0; i < 3; i++) {
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, CORRIDOR.hd * 2, 5), metal(0x2f3d49, { roughness: 0.7, metalness: 0.5 }));
        cable.rotation.x = Math.PI / 2;
        cable.position.set(sign * (CORRIDOR.hw - 0.07), 1.15 + i * 0.42, CORRIDOR.z);
        corridor.add(cable);
      }
      const strip = slab(0.02, 0.03, CORRIDOR.hd * 2 - 0.2, glow(0x2f86b8, 1.0));
      strip.position.set(sign * (CORRIDOR.hw - 0.02), 0.12, CORRIDOR.z);
      corridor.add(strip);
      const topStrip = slab(0.02, 0.02, CORRIDOR.hd * 2 - 0.2, glow(0x2b6d92, 0.8));
      topStrip.position.set(sign * (CORRIDOR.hw - 0.02), CORRIDOR.h - 0.18, CORRIDOR.z);
      corridor.add(topStrip);
    });
    // 顶部横梁
    for (let i = 0; i < 5; i++) {
      const beam = slab(CORRIDOR.hw * 2, 0.1, 0.12, matDark);
      beam.position.set(0, CORRIDOR.h - 0.1, -4.9 - i * 0.8);
      corridor.add(beam);
    }
    // 走廊里的管道与检修箱
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, CORRIDOR.hd * 2, 7), metal(0x3b4b58, { roughness: 0.6, metalness: 0.65 }));
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(0.86, CORRIDOR.h - 0.3, CORRIDOR.z);
    corridor.add(pipe);
    const box = slab(0.3, 0.5, 0.18, metal(0x2b3542, { roughness: 0.8, metalness: 0.5 }));
    box.position.set(-0.98, 0.6, -5.6);
    corridor.add(box);
    const boxLight = slab(0.22, 0.02, 0.02, glow(0x49d2ff, 1.1));
    boxLight.position.set(-0.98, 0.78, -5.7);
    corridor.add(boxLight);

    // 两端门框
    [CORRIDOR.z - CORRIDOR.hd + 0.1, CORRIDOR.z + CORRIDOR.hd - 0.1].forEach(z => {
      [-1, 1].forEach(sign => {
        const post = slab(0.12, CORRIDOR.h, 0.16, matDark);
        post.position.set(sign * (CORRIDOR.hw - 0.02), CORRIDOR.h / 2, z);
        corridor.add(post);
        const glowPost = slab(0.03, CORRIDOR.h - 0.3, 0.02, matCyan);
        glowPost.position.set(sign * (CORRIDOR.hw - 0.1), CORRIDOR.h / 2, z);
        corridor.add(glowPost);
      });
      const lintel = slab(CORRIDOR.hw * 2 + 0.1, 0.16, 0.18, matDark);
      lintel.position.set(0, CORRIDOR.h - 0.2, z);
      corridor.add(lintel);
      const glowBar = slab(CORRIDOR.hw * 2 - 0.3, 0.02, 0.02, glow(0x49d2ff, 1.3));
      glowBar.position.set(0, CORRIDOR.h - 0.32, z);
      corridor.add(glowBar);
    });

    // 走廊地面引导灯
    for (let i = 0; i < 6; i++) {
      const dash = slab(0.5, 0.012, 0.05, glow(0x49d2ff, 1.0));
      dash.position.set(0, 0.01, -4.9 - i * 0.62);
      corridor.add(dash);
    }
  }

  // ————————————————— 引擎舱（B 舱） —————————————————
  const engineShell = buildRoomShell(scene, {
    x: ENGINE_ROOM.x, z: ENGINE_ROOM.z, r: ENGINE_ROOM.r, h: ENGINE_ROOM.h,
    gapCenter: 0, gapHalf: 0.2,
    matWall, matFloor, matDark
  });
  world.engineRoom = engineShell.group;

  const hallRingMat = new THREE.MeshBasicMaterial({ color: 0x2c6f92, transparent: true, opacity: 0.3, toneMapped: false });
  const hallRing = new THREE.Mesh(new THREE.TorusGeometry(ENGINE_ROOM.r - 0.3, 0.016, 4, 52), matCyan);
  hallRing.rotation.x = Math.PI / 2;
  hallRing.position.set(ENGINE_ROOM.x, 0.012, ENGINE_ROOM.z);
  scene.add(hallRing);
  world.engineRing = hallRing;

  // 引擎周围的警戒环
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const stripe = slab(0.42, 0.012, 0.14, i % 2 === 0 ? glow(0x6b5a2a, 0.5) : matDark);
    stripe.position.set(ENGINE_POS.x + Math.sin(a) * 2.35, 0.014, ENGINE_POS.z + Math.cos(a) * 2.35);
    stripe.rotation.y = a + Math.PI / 2;
    scene.add(stripe);
  }
  // 控制台定位环
  const consoleRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.012, 3, 32), hallRingMat);
  consoleRing.rotation.x = Math.PI / 2;
  consoleRing.position.set(5.05, 0.016, -10.8);
  scene.add(consoleRing);

  // 引擎舱的墙面细节：大屏、管道、吊灯
  [[0.9, 2.9, 2.2], [2.3, 2.4, 1.6], [4.4, 2.7, 1.9]].forEach(([a, y, w]) => {
    const frame = slab(w, w * 0.56, 0.06, matDark);
    frame.position.set(ENGINE_ROOM.x + Math.sin(a) * (ENGINE_ROOM.r - 0.12), y, ENGINE_ROOM.z + Math.cos(a) * (ENGINE_ROOM.r - 0.12));
    frame.rotation.y = a;
    scene.add(frame);
    const screen = slab(w - 0.16, w * 0.56 - 0.14, 0.02, glow(0x1d4b63, 0.7));
    screen.position.set(ENGINE_ROOM.x + Math.sin(a) * (ENGINE_ROOM.r - 0.16), y, ENGINE_ROOM.z + Math.cos(a) * (ENGINE_ROOM.r - 0.16));
    screen.rotation.y = a;
    scene.add(screen);
  });

  const hallPipeMat = metal(0x364653, { roughness: 0.6, metalness: 0.65 });
  for (let i = 0; i < 3; i++) {
    const a = Math.PI + (i - 1) * 0.6;
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, ENGINE_ROOM.h * 0.92, 7), hallPipeMat);
    pipe.position.set(ENGINE_ROOM.x + Math.sin(a) * (ENGINE_ROOM.r - 0.35), ENGINE_ROOM.h * 0.46, ENGINE_ROOM.z + Math.cos(a) * (ENGINE_ROOM.r - 0.35));
    scene.add(pipe);
  }
  for (let i = 0; i < 2; i++) {
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.0, 5), matDark);
    cable.position.set(ENGINE_ROOM.x + (i ? 1.6 : -1.6), 4.3, ENGINE_POS.z);
    scene.add(cable);
    const lamp = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.3, 8, 1, true), metal(0x2c3a46, { roughness: 0.7, metalness: 0.6 }));
    lamp.position.set(ENGINE_ROOM.x + (i ? 1.6 : -1.6), 3.75, ENGINE_POS.z);
    scene.add(lamp);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), glow(0x9fd8ff, 1.4));
    bulb.position.set(ENGINE_ROOM.x + (i ? 1.6 : -1.6), 3.62, ENGINE_POS.z);
    scene.add(bulb);
  }

  // 引擎舱角落的箱体与桶
  buildCrate(new THREE.Vector3(-4.8, 0, -11.6), 0.7, 1.0);
  buildCrate(new THREE.Vector3(-5.1, 0, -16.4), -0.4, 1.15);
  const barrel = new THREE.Group();
  barrel.position.set(4.7, 0, -19.2);
  {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.0, 12), metal(0x3f4a36, { roughness: 0.8, metalness: 0.4 }));
    body.position.y = 0.5;
    barrel.add(body);
    [0.2, 0.8].forEach(y => {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.022, 4, 14), matGold);
      band.rotation.x = Math.PI / 2;
      band.position.y = y;
      barrel.add(band);
    });
  }
  scene.add(barrel);

  // ————————————————— 能量平台（引擎底座） —————————————————
  const platform = new THREE.Group();
  platform.position.copy(ENGINE_POS);
  scene.add(platform);
  world.stations.platform = platform;
  {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.68, 0.1, 20), matDark);
    disc.position.y = 0.05;
    platform.add(disc);
    const pad = new THREE.Mesh(new THREE.CircleGeometry(1.3, 24), glow(0x1b3f55, 0.4));
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.103;
    platform.add(pad);
    const edge = new THREE.Mesh(new THREE.TorusGeometry(1.56, 0.028, 4, 40), glow(0x24404f, 0.25));
    edge.rotation.x = Math.PI / 2;
    edge.position.y = 0.1;
    platform.add(edge);
    const edge2 = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.014, 4, 36), glow(0x24404f, 0.2));
    edge2.rotation.x = Math.PI / 2;
    edge2.position.y = 0.107;
    platform.add(edge2);
    const lamps = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const pylon = slab(0.1, 0.2, 0.1, matSteel);
      pylon.position.set(Math.sin(a) * 1.62, 0.1, Math.cos(a) * 1.62);
      pylon.rotation.y = a;
      platform.add(pylon);
      const lamp = slab(0.04, 0.04, 0.04, glow(0x24404f, 0.3));
      lamp.position.set(Math.sin(a) * 1.62, 0.22, Math.cos(a) * 1.62);
      platform.add(lamp);
      lamps.push(lamp);
    }
    world.platform = {
      group: platform, pad, edge, edge2,
      padMat: pad.material, edgeMat: edge.material, edge2Mat: edge2.material, lamps
    };
    world.platformZone = { center: ENGINE_POS.clone(), radius: 2.35, topY: 0.105 };
  }

  // ————————————————— 引擎基座 / 按钮 / 升降环 —————————————————
  const repair = new THREE.Group();
  repair.position.copy(ENGINE_POS);
  scene.add(repair);
  world.stations.repair = repair;

  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.18, 0.56, 10), matDark);
  pedestal.position.y = 0.28;
  repair.add(pedestal);
  const pedTop = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.06, 10), matSteel);
  pedTop.position.y = 0.59;
  repair.add(pedTop);
  const pedStrip = slab(0.9, 0.02, 0.02, glow(0x6a2f1f, 0.8));
  pedStrip.position.set(0, 0.48, 1.11);
  repair.add(pedStrip);
  world.pedStrip = pedStrip;

  // 解锁后升起的锁环
  const riser = new THREE.Group();
  riser.position.y = 0.55;
  repair.add(riser);
  const riserRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 5, 20), matSteel);
  riserRing.rotation.x = Math.PI / 2;
  riserRing.position.y = 0.03;
  riser.add(riserRing);
  const riserGlow = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.014, 4, 20), glow(0xff6a3d, 1.2));
  riserGlow.rotation.x = Math.PI / 2;
  riserGlow.position.y = 0.075;
  riser.add(riserGlow);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const post = slab(0.06, 0.18, 0.06, matSteel);
    post.position.set(Math.sin(a) * 0.62, -0.07, Math.cos(a) * 0.62);
    riser.add(post);
  }
  world.riser = riser;
  world.riserRestY = 0.55;
  world.riserTopY = 0.82;

  // 对齐刻度环：固定刻度在基座上，转动指针在核心上
  const alignMat = glow(0xffb657, 1.0);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const tick = slab(0.018, 0.008, i % 6 === 0 ? 0.09 : 0.05, i % 6 === 0 ? alignMat : metal(0x4a5a68, { roughness: 0.6, metalness: 0.7 }));
    tick.position.set(Math.sin(a) * 0.83, 0.607, Math.cos(a) * 0.83);
    tick.rotation.y = a;
    repair.add(tick);
  }
  const fixedNotch = slab(0.14, 0.03, 0.2, glow(0x63e6a8, 0.8));
  fixedNotch.position.set(0, 0.63, 0.84);
  repair.add(fixedNotch);

  // 按压按钮（基座正面，抬高到方便触碰的高度）
  const button = new THREE.Group();
  button.position.set(0, 0.98, 1.08);
  repair.add(button);
  const btnStand = slab(0.12, 0.42, 0.12, matSteel);
  btnStand.position.set(0, -0.18, -0.06);
  button.add(btnStand);
  const btnRing = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.04, 12), matDark);
  btnRing.rotation.x = Math.PI / 2;
  button.add(btnRing);
  const btnCap = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 12), glow(0xff6a3d, 1.5));
  btnCap.rotation.x = Math.PI / 2;
  btnCap.position.z = 0.03;
  button.add(btnCap);
  world.button = { group: button, cap: btnCap };

  // ————————————————— 大型引擎核心 —————————————————
  const base = new THREE.Group();
  base.position.set(ENGINE_POS.x, 1.35, ENGINE_POS.z);
  scene.add(base);
  world.engineBase = base;
  {
    const cageMat = metal(0x5c6c7d, { roughness: 0.5, metalness: 0.75 });
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.08, 10), matSteel);
    plate.position.y = -1.38;
    base.add(plate);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const strut = slab(0.07, 1.9, 0.07, cageMat);
      strut.position.set(Math.sin(a) * 0.82, -0.46, Math.cos(a) * 0.82);
      strut.rotation.y = a;
      base.add(strut);
      // 内层导能管
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.25, 6), glow(0x2f86b8, 0.55));
      tube.position.set(Math.sin(a) * 0.62, -0.3, Math.cos(a) * 0.62);
      base.add(tube);
    }
    const ringTop = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.04, 5, 18), cageMat);
    ringTop.rotation.x = Math.PI / 2;
    ringTop.position.y = 0.5;
    base.add(ringTop);
    const ringBot = ringTop.clone();
    ringBot.position.y = -1.28;
    base.add(ringBot);

    // 转动指针：与基座上的绿色缺口对齐即表示核心归位
    const indexMark = slab(0.1, 0.07, 0.18, glow(0x49d2ff, 1.2));
    indexMark.position.set(0, -0.71, 0.82);
    base.add(indexMark);
    const indexTip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 4), glow(0x63e0ff, 1.4));
    indexTip.rotation.x = Math.PI / 2;
    indexTip.position.set(0, -0.71, 0.94);
    base.add(indexTip);
    // 环形散热片
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const fin = slab(0.28, 0.03, 0.12, matSteel);
      fin.position.set(Math.sin(a) * 0.55, -0.85, Math.cos(a) * 0.55);
      fin.rotation.y = a;
      base.add(fin);
    }

    // 损坏的核心
    const coreShell = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 1), metal(0x39434f, { roughness: 0.35, metalness: 0.85 }));
    coreShell.rotation.set(0.4, 0.9, 0.2);
    base.add(coreShell);
    const coreInner = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 0), glow(COL.gold, 0.06));
    base.add(coreInner);
    const crack = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.012, 3, 12, Math.PI * 1.3), glow(0xd45a3c, 0.5));
    crack.rotation.set(0.7, 0.4, 0.3);
    base.add(crack);

    // 核心光环
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.008, 4, 24), glow(0x2f86b8, 0.6));
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.02;
    base.add(halo);

    world.core = { shell: coreShell, inner: coreInner, crack, halo, base };
    world.coreMats = { inner: coreInner.material, crack: crack.material, shell: coreShell.material };

    // 三个装配插槽：左右两侧 + 前方顶部
    const makeSideSocket = (need, label, sign) => {
      const g = new THREE.Group();
      g.position.set(sign * 0.92, -0.12, 0);
      base.add(g);
      const housing = slab(0.16, 0.26, 0.28, matDark);
      g.add(housing);
      const slotMat = glow(0x1d5f80, 0.7);
      const slot = slab(0.03, 0.17, 0.22, slotMat);
      slot.position.x = sign * 0.085;
      g.add(slot);
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.018, 4, 12), matGold);
      bezel.rotation.y = Math.PI / 2;
      bezel.position.x = sign * 0.1;
      g.add(bezel);
      world.sockets.push({ need, label, group: g, slot, slotMat, filled: false, axis: sign > 0 ? '+x' : '-x' });
    };
    makeSideSocket('arm', '机械臂插槽', 1);
    makeSideSocket('coil', '线圈插槽', -1);

    // 前方晶体插槽（顶部环形座）
    const topSocket = new THREE.Group();
    topSocket.position.set(0, 0.12, 0.78);
    base.add(topSocket);
    const topRingMat = glow(0x1d5f80, 0.7);
    const topRing = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.024, 4, 16), topRingMat);
    topRing.rotation.x = Math.PI / 2;
    topSocket.add(topRing);
    const topSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.06, 10), matDark);
    topSeat.position.y = -0.04;
    topSocket.add(topSeat);
    const topBracket = slab(0.08, 0.26, 0.08, matSteel);
    topBracket.position.set(0, -0.18, -0.1);
    topSocket.add(topBracket);
    world.sockets.push({ need: 'crystal', label: '晶体插槽', group: topSocket, slot: topRing, slotMat: topRingMat, filled: false, axis: '+y' });

    // 前侧双手校准把手
    const handles = {};
    for (const side of ['left', 'right']) {
      const sign = side === 'left' ? -1 : 1;
      const h = new THREE.Group();
      h.position.set(sign * 0.46, -0.35, 1.28);
      base.add(h);
      const arm = slab(0.06, 0.06, 0.34, matSteel);
      arm.position.z = -0.14;
      h.add(arm);
      const bar = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.02, 4, 12, Math.PI), matGold);
      bar.rotation.set(0, Math.PI / 2, -Math.PI / 2);
      h.add(bar);
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.13, 7), metal(0x8a6a3a, { roughness: 0.6, metalness: 0.6 }));
      grip.rotation.z = Math.PI / 2;
      grip.position.x = sign * 0.075;
      h.add(grip);
      handles[side] = h;
      h.userData.handleSide = side;
    }
    world.handles = handles;

    // 粗电缆：从核心笼拉到基座
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.sin(a) * 0.8, -0.5, Math.cos(a) * 0.8),
        new THREE.Vector3(Math.sin(a) * 1.05, -1.0, Math.cos(a) * 1.05),
        new THREE.Vector3(Math.sin(a) * 1.15, -1.35, Math.cos(a) * 1.15)
      ]);
      const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.022, 5, false), matDark);
      base.add(cable);
    }
  }

  // ————————————————— 启动控制台（右侧，背贴舱壁） —————————————————
  const console3 = new THREE.Group();
  const CON_POS = new THREE.Vector3(5.05, 0, -10.8);
  console3.position.copy(CON_POS);
  // 背面朝向舱壁：控制台正面（局部 +Z）指向引擎舱中心
  console3.rotation.y = Math.atan2(ENGINE_ROOM.x - CON_POS.x, ENGINE_ROOM.z - CON_POS.z);
  console3.scale.setScalar(1.22);
  scene.add(console3);
  world.stations.console = console3;
  {
    const col = slab(0.55, 1.55, 0.24, matDark);
    col.position.y = 0.775;
    console3.add(col);
    const colFace = slab(0.46, 1.34, 0.03, metal(0x2b3542, { roughness: 0.7, metalness: 0.6 }));
    colFace.position.set(0, 0.83, 0.13);
    console3.add(colFace);
    // 背板：贴合舱壁，避免控制台看起来是侧面悬空安装
    const backPlate = slab(0.66, 1.8, 0.06, matDark);
    backPlate.position.set(0, 0.9, -0.18);
    console3.add(backPlate);
    [0.2, 1.6].forEach(y => {
      const bracket = slab(0.5, 0.05, 0.14, matSteel);
      bracket.position.set(0, y, -0.12);
      console3.add(bracket);
    });

    // 顶部大屏
    const screen = slab(0.5, 0.32, 0.03, glow(0x1d4b63, 0.7));
    screen.position.set(0, 1.42, 0.16);
    console3.add(screen);
    for (let i = 0; i < 3; i++) {
      const bar = slab(0.32 - i * 0.06, 0.012, 0.012, glow(0x49d2ff, 1.1));
      bar.position.set(-0.02, 1.5 - i * 0.05, 0.19);
      console3.add(bar);
    }

    // 授权读卡器
    const reader = new THREE.Group();
    reader.position.set(0, 0.98, 0.12);
    console3.add(reader);
    const rBody = slab(0.3, 0.24, 0.14, matSteel);
    reader.add(rBody);
    const rFace = slab(0.24, 0.16, 0.02, metal(0x1c2530, { roughness: 0.5, metalness: 0.6 }));
    rFace.position.z = 0.075;
    reader.add(rFace);
    const slot = slab(0.16, 0.016, 0.05, new THREE.MeshBasicMaterial({ color: 0x05080c }));
    slot.position.set(0, -0.01, 0.09);
    reader.add(slot);
    const rLed = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), glow(0xd45a3c, 1.6));
    rLed.position.set(-0.1, 0.08, 0.08);
    reader.add(rLed);
    const rLed2 = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), glow(0x2a4050, 0.4));
    rLed2.position.set(0.1, 0.08, 0.08);
    reader.add(rLed2);
    world.reader = { group: reader, led: rLed, led2: rLed2, slotLocal: new THREE.Vector3(0, -0.01, 0.1), worldPos: new THREE.Vector3() };
    reader.userData.selectable = { id: 'reader', name: '授权读卡器' };

    // 拨动开关
    const sw = new THREE.Group();
    sw.position.set(0, 1.17, 0.14);
    console3.add(sw);
    const swPlate = slab(0.18, 0.26, 0.04, matSteel);
    sw.add(swPlate);
    const swBase = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 8), matDark);
    swBase.rotation.x = Math.PI / 2;
    swBase.position.z = 0.03;
    sw.add(swBase);
    const lever = new THREE.Group();
    lever.position.set(0, 0, 0.05);
    sw.add(lever);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.13, 6), metal(0x9aa7b4, { roughness: 0.4, metalness: 0.8 }));
    stick.position.y = 0.065;
    lever.add(stick);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), glow(COL.danger, 1.0));
    knob.position.y = 0.135;
    lever.add(knob);
    lever.rotation.x = 0.6;
    world.switch = { group: sw, lever, knob, offAngle: 0.6, onAngle: -0.6, state: false };
    sw.userData.selectable = { id: 'switch', name: '能量开关' };

    const strip = slab(0.36, 0.02, 0.02, glow(0x1f4a63, 0.6));
    strip.position.set(0, 0.62, 0.14);
    console3.add(strip);
    world.consoleStrip = strip;
  }

  // ————————————————— 外部模型装饰（GLB） —————————————————
  const gltfLoader = new GLTFLoader();
  const decorUrl = name => new URL(`../assets/models/${name}`, import.meta.url).href;
  const addDecor = (name, { x, y, z, height, rotY = 0, spin = 0 }) => {
    gltfLoader.load(decorUrl(name), gltf => {
      const root = gltf.scene;
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      const k = height / Math.max(size.x, size.y, size.z, 0.001);
      root.scale.setScalar(k);
      const box2 = new THREE.Box3().setFromObject(root);
      const c = box2.getCenter(new THREE.Vector3());
      root.position.set(-c.x, -box2.min.y, -c.z);
      root.traverse(o => {
        if (!o.isMesh) return;
        o.castShadow = false;
        o.receiveShadow = false;
        o.frustumCulled = false;
        // 场景没有环境贴图，降低金属度以免外部模型整体发黑
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(m => {
          if (!m) return;
          if (typeof m.metalness === 'number') m.metalness = Math.min(m.metalness, 0.45);
          if (typeof m.roughness === 'number') m.roughness = Math.max(m.roughness, 0.45);
          m.needsUpdate = true;
        });
      });
      const holder = new THREE.Group();
      holder.position.set(x, y, z);
      holder.rotation.y = rotY;
      holder.add(root);
      scene.add(holder);
      world.props.push({ holder, spin });
    }, undefined, err => console.warn('装饰模型加载失败：' + name, err));
  };

  // 遗迹陈列：破损头盔
  const RELIC_POS = new THREE.Vector3(-4.9, 0, -12.6);
  const relicStand = new THREE.Group();
  relicStand.position.copy(RELIC_POS);
  scene.add(relicStand);
  {
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 0.95, 10), matDark);
    column.position.y = 0.475;
    relicStand.add(column);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 12), matSteel);
    cap.position.y = 0.97;
    relicStand.add(cap);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.014, 4, 20), glow(0x2f86b8, 1.0));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.0;
    relicStand.add(ring);
  }
  addDecor('DamagedHelmet.glb', {
    x: RELIC_POS.x, y: 1.0, z: RELIC_POS.z,
    height: 0.62, rotY: Math.atan2(ENGINE_ROOM.x - RELIC_POS.x, ENGINE_ROOM.z - RELIC_POS.z), spin: 0.22
  });

  // 走廊吊灯
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 5), matDark);
  chain.position.set(0, 2.82, -6.5);
  scene.add(chain);
  addDecor('Lantern.glb', { x: 0, y: 2.12, z: -6.5, height: 0.52, rotY: 0.6 });
  const lanternLight = new THREE.PointLight(0xffb657, 4, 4.5, 2);
  lanternLight.position.set(0, 2.25, -6.5);
  scene.add(lanternLight);

  // 零件舱里的旧音响（船员遗留物）
  addDecor('BoomBox.glb', { x: 0.9, y: 0.02, z: 0.2, height: 0.5, rotY: -0.5 });
  const propLight = new THREE.PointLight(0x6fb6d8, 5, 4, 2);
  propLight.position.set(0.9, 1.6, 0.5);
  scene.add(propLight);
  // 脚下的全息展示环，既是装饰也方便定位
  const propPad = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.014, 4, 24), glow(0x49d2ff, 1.1));
  propPad.rotation.x = Math.PI / 2;
  propPad.position.set(0.9, 0.018, 0.2);
  scene.add(propPad);

  // ————————————————— 引擎舱墙面指示灯 —————————————————
  const indicators = [];
  for (let i = 0; i < 15; i++) {
    const t = (i / 14) * 2 - 1;
    const a = Math.PI + t * 1.35;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 0.05), glow(0x2a3a48, 0.25));
    m.position.set(ENGINE_ROOM.x + Math.sin(a) * (ENGINE_ROOM.r - 0.12), 3.55, ENGINE_ROOM.z + Math.cos(a) * (ENGINE_ROOM.r - 0.12));
    m.rotation.y = a;
    scene.add(m);
    indicators.push(m);
  }
  world.indicators = indicators;

  // ————————————————— 灯光 —————————————————
  const lights = {
    ambient: new THREE.AmbientLight(0x6f8bb0, 0.72),
    hemi: new THREE.HemisphereLight(0x4a6d96, 0x1a2129, 0.68),
    spots: [],
    points: []
  };
  scene.add(lights.ambient);
  scene.add(lights.hemi);

  const spot = new THREE.SpotLight(0x9fd8ff, 40, 12, Math.PI / 5, 0.5, 1.6);
  spot.position.set(ENGINE_POS.x + 0.6, ENGINE_ROOM.h - 0.4, ENGINE_POS.z + 1.2);
  spot.target.position.set(ENGINE_POS.x, 1.35, ENGINE_POS.z);
  scene.add(spot.target);
  scene.add(spot);
  lights.spots.push(spot);

  const coolSpots = [
    { p: new THREE.Vector3(-3.6, 2.8, -1.5), c: 0x3f8fc4, i: 16 },
    { p: new THREE.Vector3(3.6, 2.8, -1.5), c: 0x3f8fc4, i: 16 },
    { p: new THREE.Vector3(3.0, 2.8, 2.4), c: 0x2f5f80, i: 13 },
    { p: new THREE.Vector3(-3.0, 2.8, 2.4), c: 0x2f5f80, i: 13 },
    { p: new THREE.Vector3(0, 2.4, CORRIDOR.z), c: 0x2f5f80, i: 9 },
    { p: new THREE.Vector3(ENGINE_ROOM.x - 4.4, 3.6, ENGINE_ROOM.z + 1.5), c: 0x3f8fc4, i: 18 },
    { p: new THREE.Vector3(ENGINE_ROOM.x + 4.4, 3.6, ENGINE_ROOM.z + 1.5), c: 0x3f8fc4, i: 18 },
    { p: new THREE.Vector3(ENGINE_ROOM.x, 3.9, ENGINE_ROOM.z - 4.4), c: 0x2f5f80, i: 16 },
    { p: new THREE.Vector3(-4.4, 2.0, -12.1), c: 0x4a9ec4, i: 7 }
  ];
  coolSpots.forEach(s => {
    const l = new THREE.PointLight(s.c, s.i, 10, 2);
    l.position.copy(s.p);
    scene.add(l);
    lights.points.push(l);
  });

  const platformLight = new THREE.PointLight(0x1b3f55, 2.5, 5, 2);
  platformLight.position.set(ENGINE_POS.x, 1.2, ENGINE_POS.z);
  scene.add(platformLight);
  lights.platformLight = platformLight;

  const benchLight = new THREE.PointLight(0x4a9ec4, 5, 3.2, 2);
  benchLight.position.set(BENCH_POS.x, 1.6, BENCH_POS.z + 0.4);
  scene.add(benchLight);
  lights.benchLight = benchLight;

  world.lights = lights;

  // ————————————————— 粒子与能量波（激活时启用） —————————————————
  const pCount = 420;
  const pPos = new Float32Array(pCount * 3);
  const pSeed = new Float32Array(pCount);
  for (let i = 0; i < pCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const b = Math.acos(2 * Math.random() - 1);
    const r = 0.18 + Math.random() * 0.45;
    pPos[i * 3] = Math.sin(b) * Math.cos(a) * r;
    pPos[i * 3 + 1] = Math.cos(b) * r;
    pPos[i * 3 + 2] = Math.sin(b) * Math.sin(a) * r;
    pSeed[i] = 0.4 + Math.random() * 0.9;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    color: 0xffc879, size: 0.04, transparent: true, opacity: 0,
    depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
  });
  const points = new THREE.Points(pGeo, pMat);
  points.position.copy(base.position);
  scene.add(points);
  world.particles = { points, mat: pMat, geo: pGeo, base: pPos.slice(), seed: pSeed, count: pCount, spread: 0 };

  const waves = [];
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.0, 40),
      new THREE.MeshBasicMaterial({ color: 0xffc879, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    scene.add(ring);
    waves.push({ mesh: ring, phase: i / 3 });
  }
  world.waves = waves;

  // ————————————————— 可抓取物登记 —————————————————
  const grab = (obj, meta) => {
    obj.userData.grab = Object.assign({
      grabbable: true,
      held: false,
      fixed: false
    }, meta);
    world.grabbables.push(obj);
    return obj;
  };

  grab(armPart, { kind: 'part', id: 'arm', label: '机械臂零件', status: '可用', usable: true, mass: 1.0 });
  grab(coilPart, { kind: 'part', id: 'coil', label: '导能线圈', status: '可用', usable: true, mass: 0.8 });
  grab(crystal, { kind: 'part', id: 'crystal', label: '能源晶体', status: '完整', usable: true, mass: 0.6, spin: true });
  grab(gearJunk, { kind: 'scrap', id: 'junk_gear', label: '齿轮组件', status: '齿面磨损', usable: false, mass: 1.2, throwable: true });
  grab(bracketJunk, { kind: 'scrap', id: 'junk_bracket', label: '连接支架', status: '结构断裂', usable: false, mass: 1.1, throwable: true });
  grab(shellJunk, { kind: 'scrap', id: 'junk_shell', label: '护罩外壳', status: '形变开裂', usable: false, mass: 0.9, throwable: true });
  grab(moduleJunk, { kind: 'scrap', id: 'junk_module', label: '控制模块', status: '电路烧蚀', usable: false, mass: 1.3, throwable: true });
  grab(rodJunk, { kind: 'scrap', id: 'junk_rod', label: '传动杆', status: '轴线弯曲', usable: false, mass: 1.0, throwable: true });
  grab(valveJunk, { kind: 'scrap', id: 'junk_valve', label: '泄压阀', status: '密封失效', usable: false, mass: 1.1, throwable: true });
  grab(plateJunk, { kind: 'scrap', id: 'junk_plate', label: '装甲板', status: '疲劳裂纹', usable: false, mass: 1.4, throwable: true });
  grab(fuseJunk, { kind: 'scrap', id: 'junk_fuse', label: '保险组件', status: '熔断烧毁', usable: false, mass: 0.7, throwable: true });
  grab(chip, { kind: 'chip', id: 'chip', label: '授权芯片', status: '高权限', usable: true, mass: 0.3 });
  grab(scanner, { kind: 'scanner', id: 'scanner', label: '扫描探测仪', status: '待机', usable: true, mass: 0.9 });

  // 记录初始姿态，方便复位
  world.grabbables.forEach(o => {
    o.userData.grab.rest = {
      parent: o.parent,
      position: o.position.clone(),
      quaternion: o.quaternion.clone(),
      scale: o.scale.clone()
    };
  });

  world.parts.arm = armPart;
  world.parts.coil = coilPart;
  world.parts.crystal = crystal;
  world.parts.scraps = [gearJunk, bracketJunk, shellJunk, moduleJunk, rodJunk, valveJunk, plateJunk, fuseJunk];
  world.parts.chip = chip;
  world.parts.chipBox = chipBox;
  world.parts.scanner = scanner;
  world.parts.bin = bin;

  world.materials = { matCyan, matGold, matSteel, matDark };

  // ————————————————— 碰撞体与可落表面 —————————————————
  world.colliders = [
    { x: BENCH_POS.x, z: BENCH_POS.z, r: 0.78 },
    { x: BIN_POS.x, z: BIN_POS.z, r: 0.46 },
    { x: CRATE_POS.x, z: CRATE_POS.z, r: 0.6 },
    { x: CRATE2_POS.x, z: CRATE2_POS.z, r: 0.5 },
    { x: ENGINE_POS.x, z: ENGINE_POS.z, r: 1.2 },
    { x: CON_POS.x, z: CON_POS.z, r: 0.45 },
    { x: -4.8, z: -11.6, r: 0.6 },
    { x: -5.1, z: -16.4, r: 0.66 },
    { x: 4.7, z: -19.2, r: 0.5 },
    { x: RELIC_POS.x, z: RELIC_POS.z, r: 0.42 }
  ];

  world.surfaces = [
    { type: 'box', x: BENCH_POS.x, z: BENCH_POS.z, hw: 0.78, hd: 0.48, rot: workbench.rotation.y, y: 0.9 },
    { type: 'box', x: CRATE_POS.x, z: CRATE_POS.z, hw: 0.36, hd: 0.36, rot: crateGroup.rotation.y, y: 0.48 },
    { type: 'box', x: CRATE2_POS.x, z: CRATE2_POS.z, hw: 0.3, hd: 0.3, rot: crateGroup2.rotation.y, y: 0.41 },
    { type: 'circle', x: ENGINE_POS.x, z: ENGINE_POS.z, r: 1.62, y: 0.105 },
    { type: 'circle', x: ENGINE_POS.x, z: ENGINE_POS.z, r: 1.06, y: 0.59 },
    { type: 'circle', x: RELIC_POS.x, z: RELIC_POS.z, r: 0.36, y: 0.995 }
  ];

  // 可行走区域：两个圆厅 + 连接走廊
  world.bounds = {
    rooms: [
      { x: 0, z: 0, r: ROOM_R - 0.4 },
      { x: ENGINE_ROOM.x, z: ENGINE_ROOM.z, r: ENGINE_ROOM.r - 0.38 }
    ],
    corridors: [
      { x: CORRIDOR.x, z: CORRIDOR.z, hw: CORRIDOR.hw - 0.3, hd: CORRIDOR.hd }
    ]
  };

  return world;
}
