/**
 * hall.js —— 程序化生成虚拟展厅建筑体（地面、穹顶、环形墙体、灯带、展台、展区标牌）
 * 全部由 three.js 几何体实时生成，不依赖外部场景资产，便于控制面数与风格统一。
 */
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { ZONES } from './data.js';

const R = 23;        // 大厅半径
const H = 13;        // 墙体高度

export function buildHall(scene) {
  const group = new THREE.Group();
  scene.add(group);

  /* ---------- 地面：金属抛光 + 同心光带 ---------- */
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(R, 128),
    new THREE.MeshStandardMaterial({ color: 0x2b3444, metalness: 0.62, roughness: 0.34 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  [6, 10, 14, 18, 22].forEach((r) => {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r, r + 0.05, 160),
      new THREE.MeshBasicMaterial({ color: 0x2f8fa8, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.012;
    group.add(ring);
  });

  /* ---------- 环形墙体与穹顶 ---------- */
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(R, R, H, 128, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x1d2534, roughness: 0.9, metalness: 0.2, emissive: 0x0e1524, emissiveIntensity: 1.0, side: THREE.BackSide })
  );
  wall.position.y = H / 2;
  group.add(wall);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(R, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x121a2a, roughness: 1, metalness: 0.1, emissive: 0x0a1220, emissiveIntensity: 1.0, side: THREE.BackSide })
  );
  group.add(dome);

  /* ---------- 墙面竖向灯带（营造空间纵深） ---------- */
  const stripMat = new THREE.MeshBasicMaterial({ color: 0x1d5f74 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 9, 0.1), stripMat);
    strip.position.set(Math.cos(a) * (R - 0.35), 5.2, Math.sin(a) * (R - 0.35));
    strip.rotation.y = -a;
    group.add(strip);
  }

  /* ---------- 墙面横向灯环（加强空间层次） ---------- */
  [4.2, 7.6].forEach((y, i) => {
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(R - 0.25, R - 0.25, 0.05, 160, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x2b7f96, transparent: true, opacity: i ? 0.35 : 0.22, side: THREE.DoubleSide })
    );
    band.position.y = y;
    group.add(band);
  });

  /* ---------- 顶部光环 ---------- */
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(19.5, 0.07, 8, 180),
    new THREE.MeshBasicMaterial({ color: 0x3ba7c4 })
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 10.6;
  group.add(halo);

  /* ---------- 光照：环境 + 半球 + 主平行光 + 分区聚光 ---------- */
  const ambient = new THREE.AmbientLight(0xa8c6e0, 1.05);
  scene.add(ambient);

  const hemi = new THREE.HemisphereLight(0xa9caff, 0x0a0c12, 1.15);
  scene.add(hemi);

  const dir = new THREE.DirectionalLight(0xffffff, 2.4);
  dir.position.set(14, 22, 12);
  dir.castShadow = true;
  dir.shadow.mapSize.set(2048, 2048);
  dir.shadow.camera.left = -26;
  dir.shadow.camera.right = 26;
  dir.shadow.camera.top = 26;
  dir.shadow.camera.bottom = -26;
  dir.shadow.camera.far = 70;
  dir.shadow.bias = -0.0008;
  scene.add(dir);

  const spots = [];
  Object.values(ZONES).forEach((z) => {
    const spot = new THREE.SpotLight(z.color, 42, 44, 0.54, 0.85, 1.4);
    spot.position.set(z.pos[0] * 0.72, 9.4, z.pos[2] * 0.72);
    spot.target.position.set(z.pos[0], 1.0, z.pos[2]);
    spot.castShadow = false;
    scene.add(spot, spot.target);
    spots.push(spot);

    // 展区地面光晕
    const haloDisc = new THREE.Mesh(
      new THREE.CircleGeometry(4.6, 64),
      new THREE.MeshBasicMaterial({ color: z.color, transparent: true, opacity: 0.055 })
    );
    haloDisc.rotation.x = -Math.PI / 2;
    haloDisc.position.set(z.pos[0], 0.02, z.pos[2]);
    group.add(haloDisc);
  });

  /* ---------- 展区标牌（CSS2D，始终朝向相机） ---------- */
  const labels = {};
  Object.values(ZONES).forEach((z) => {
    const el = document.createElement('div');
    el.className = 'zone-label';
    el.innerHTML = `${z.name}<small>${z.sub}</small>`;
    const obj = new CSS2DObject(el);
    obj.position.set(z.pos[0], z.id === 'center' ? 4.4 : 5.0, z.pos[2]);
    group.add(obj);
    labels[z.id] = obj;
  });

  return { group, floor, ambient, hemi, dir, spots, labels };
}

/** 生成一个展台，返回展台顶部高度 */
export function makePedestal(scene, x, z, radius, height, color) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 1.06, height, 48),
    new THREE.MeshStandardMaterial({ color: 0x232c3a, metalness: 0.7, roughness: 0.34 })
  );
  body.position.y = height / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const top = new THREE.Mesh(
    new THREE.CircleGeometry(radius * 0.98, 48),
    new THREE.MeshStandardMaterial({ color: 0x2d3746, metalness: 0.85, roughness: 0.16 })
  );
  top.rotation.x = -Math.PI / 2;
  top.position.y = height + 0.002;
  g.add(top);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.99, 0.022, 8, 96),
    new THREE.MeshBasicMaterial({ color })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = height + 0.01;
  g.add(ring);

  const glow = new THREE.Mesh(
    new THREE.RingGeometry(radius, radius + 0.45, 64),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, side: THREE.DoubleSide })
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.015;
  g.add(glow);

  scene.add(g);
  return { group: g, top: height, ring };
}
