/**
 * puzzles.js — 每个场景的机关实现
 * 对应方案文档「三、交互系统」13 类交互与「二、三幕结构与关卡」的门闸设计。
 */
import * as THREE from 'three';
import { makeSign, makeTextTexture, makeCanvas } from './world.js?v=20261116h';

/* ---------- 小工具 ---------- */

function prop(world, name) {
  const o = world.find(name);
  if (!o) console.warn('[puzzle] 未找到节点', name);
  return o;
}

/** 绕世界轴旋转某节点（不受 glTF 局部坐标系朝向影响）。 */
function axisFromMesh(mesh) {
  mesh.updateWorldMatrix(true, false);
  return new THREE.Vector3(0, 1, 0).transformDirection(mesh.matrixWorld).normalize();
}

function spinAround(obj, axisWorld, angle) {
  if (!obj.parent) return;
  const inv = new THREE.Matrix4().copy(obj.parent.matrixWorld).invert();
  const axisLocal = axisWorld.clone().transformDirection(inv).normalize();
  if (!obj.userData.__baseQ) obj.userData.__baseQ = obj.quaternion.clone();
  const q = new THREE.Quaternion().setFromAxisAngle(axisLocal, angle);
  obj.quaternion.copy(q).multiply(obj.userData.__baseQ);
}

/** 在物件上方挂一个呼吸光点，帮助玩家找到小道具。 */
function beacon(obj, color = 0x4fbfa6, size = 0.055) {
  if (!obj) return null;
  const g = new THREE.Group();
  g.name = 'BEACON';
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(size, 10, 10),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, toneMapped: false })
  );
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(size * 2.4, 12, 12),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, toneMapped: false, depthWrite: false })
  );
  g.add(core, halo);
  const box = new THREE.Box3().setFromObject(obj);
  g.position.copy(box.getCenter(new THREE.Vector3()));
  g.position.y = box.max.y + 0.16;
  obj.parent.add(g);
  g.userData.t0 = Math.random() * 6;
  beacon.list = beacon.list || [];
  beacon.list.push(g);
  return g;
}

/** 引魂灯：点光源与纸罩一起在「未点亮的青」和「点亮后的朱红」之间切换。 */
const SOUL_FLAME = 0xff4d3d;
const SOUL_UNLIT = 0x55e0c4;

/** 复用同一个点光源，避免每次进出场景都往上叠一盏灯。 */
function soulGlow(lantern, intensity, distance) {
  let g = lantern.getObjectByName('SOUL_GLOW');
  if (!g) {
    g = new THREE.PointLight(SOUL_UNLIT, intensity, distance, 2);
    g.name = 'SOUL_GLOW';
    lantern.add(g);
  }
  g.distance = distance;
  g.intensity = intensity;
  return g;
}

function setSoulShade(lantern, lit) {
  if (!lantern) return;
  lantern.traverse((o) => {
    if (!o.isMesh || !/灯_纸罩/.test(o.name)) return;
    if (lit && !o.userData.soulOrig) {
      // 材质可能被同场其他青色道具共用：记下原色并克隆，之后只改这一盏灯
      o.userData.soulOrig = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => ({
        color: m.color.getHex(),
        emissive: m.emissive ? m.emissive.getHex() : 0,
        ei: m.emissiveIntensity
      }));
      o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
    }
    if (!o.userData.soulOrig) return;   // 从未点亮过，本来就是青的
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m, i) => {
      const o0 = o.userData.soulOrig[i];
      if (!m || !o0) return;
      m.color.setHex(lit ? 0xe2432f : o0.color);
      if (m.emissive) m.emissive.setHex(lit ? SOUL_FLAME : o0.emissive);
      if ('emissiveIntensity' in m) m.emissiveIntensity = lit ? 1.15 : o0.ei;
      m.needsUpdate = true;
    });
  });
}

function lightSoulLantern(lantern, glow) {
  if (glow) glow.color.setHex(SOUL_FLAME);
  setSoulShade(lantern, true);
}

function dimSoulLantern(lantern, glow) {
  if (glow) glow.color.setHex(SOUL_UNLIT);
  setSoulShade(lantern, false);
}

/**
 * 双开门扇绕门轴转开。门轴位置由每片门扇的包围盒自动推出（外侧边缘），
 * 只改 position/quaternion，不动场景图结构，重开时能随 __orig 复位。
 */
export function makeDoor(ctx, leafRe, maxAngle = 1.32) {
  const { world } = ctx;
  const leaves = [];
  world.current.group.traverse((o) => {
    if (o.isMesh && leafRe.test(o.name)) leaves.push(o);
  });
  for (const m of leaves) {
    m.updateMatrix();
    m.userData.__doorBase = m.matrix.clone();
    const gb = new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position);
    const halfW = ((gb.max.x - gb.min.x) / 2) * Math.abs(m.scale.x || 1);
    m.userData.__hinge = new THREE.Vector3(
      m.position.x < 0 ? m.position.x - halfW : m.position.x + halfW,
      m.position.y,
      m.position.z
    );
    m.userData.__swing = m.position.x < 0 ? 1 : -1;   // 向内开：左扇正转、右扇反转
  }
  const door = { open: 0, target: 0, from: 0, t0: 0, dur: 900, ready: leaves.length > 0 };
  const apply = () => {
    for (const m of leaves) {
      const base = m.userData.__doorBase;
      const h = m.userData.__hinge;
      const a = door.open * m.userData.__swing;
      const t1 = new THREE.Matrix4().makeTranslation(h.x, h.y, h.z);
      const rot = new THREE.Matrix4().makeRotationY(a);
      const t2 = new THREE.Matrix4().makeTranslation(-h.x, -h.y, -h.z);
      m.matrix.copy(t1).multiply(rot).multiply(t2).multiply(base);
      m.matrix.decompose(m.position, m.quaternion, m.scale);
      m.matrixWorldNeedsUpdate = true;
    }
  };
  // 用墙钟时间推进：帧率再低也不会卡成慢动作
  door.set = (v) => {
    const next = Math.max(0, Math.min(1, v)) * maxAngle;
    if (Math.abs(next - door.target) < 1e-3) return;
    door.from = door.open;
    door.target = next;
    door.t0 = performance.now();
    door.dur = 260 + Math.abs(next - door.from) / maxAngle * 640;
  };
  door.guarantee = () => { door.open = door.target; apply(); };
  ctx.onUpdate.push(() => {
    if (door.open === door.target) return;
    const k = Math.min(1, (performance.now() - door.t0) / door.dur);
    const e = k * k * (3 - 2 * k);
    door.open = door.from + (door.target - door.from) * e;
    if (k >= 1) door.open = door.target;
    apply();
  });
  return door;
}

export function clearBeacons() {
  if (!beacon.list) return;
  for (const b of beacon.list) b.parent && b.parent.remove(b);
  beacon.list.length = 0;
}

export function updateBeacons(t) {
  if (!beacon.list) return;
  for (const b of beacon.list) {
    const k = Math.sin(t * 2.2 + b.userData.t0) * 0.5 + 0.5;
    b.children[0].material.opacity = 0.35 + k * 0.55;
    b.children[1].scale.setScalar(0.85 + k * 0.5);
    b.position.y += Math.sin(t * 1.4 + b.userData.t0) * 0.0006;
  }
}

/** 生成带文字的 3D 按键。 */
function makeButton(text, w, h, onClick, opts = {}) {
  const canvas = makeCanvas(256, 256);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = opts.bg || '#161a1c';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = opts.border || 'rgba(201,160,90,0.55)';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 248);
  ctx.fillStyle = opts.color || '#e8e2d3';
  ctx.font = opts.font || '600 120px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 136);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, w, 0.03),
    [
      new THREE.MeshStandardMaterial({ color: 0x1a1e20, roughness: 0.7, metalness: 0.2 }),
      new THREE.MeshStandardMaterial({ color: 0x1a1e20, roughness: 0.7, metalness: 0.2 }),
      new THREE.MeshStandardMaterial({ color: 0x1a1e20, roughness: 0.7, metalness: 0.2 }),
      new THREE.MeshStandardMaterial({ color: 0x1a1e20, roughness: 0.7, metalness: 0.2 }),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.15, emissive: 0x2a2418, emissiveIntensity: 0.5 }),
      new THREE.MeshStandardMaterial({ color: 0x121516, roughness: 0.8 })
    ]
  );
  mesh.userData.onClick = onClick;
  return mesh;
}

function signPlate(text, w = 0.5, h = 0.16, opts = {}) {
  const sign = makeSign(text, {
    width: w, height: h,
    font: opts.font || '500 42px "Microsoft YaHei", sans-serif',
    color: opts.color || '#c9a05a',
    bg: opts.bg || 'rgba(8,10,11,0.72)',
    border: opts.border || 'rgba(201,160,90,0.4)'
  });
  return sign;
}

/* ==================================================================== */
/*  01 入口                                                             */
/* ==================================================================== */

export function buildEntrance(ctx) {
  const { world, ix, hud, audio, story } = ctx;

  const key = prop(world, 'PROP_黄铜钥匙');
  if (key) {
    const rec = ix.register(key, {
      id: 'key', kind: 'grab', label: '黄铜钥匙',
      hint: '抓起黄铜钥匙 · 双手可缩放查看',
      twoHandScale: true,
      onGrab: () => {
        if (story.has('key')) return;
        story.solve('key');
        story.say('黄铜钥匙到手。齿口还沾着新蜡——有人最近配过这把钥匙。', 6);
        audio.sfx('metal');
        if (rec.beacon) { rec.beacon.parent && rec.beacon.parent.remove(rec.beacon); }
      }
    });
    rec.beacon = beacon(key, 0xc9a05a, 0.05);
  }

  const log = prop(world, 'PROP_烧焦日志');
  if (log) {
    ix.register(log, {
      id: 'log', kind: 'grab', label: '烧焦的日志',
      hint: '翻看烧焦的日志 · 双手可缩放查看',
      twoHandScale: true,
      onGrab: () => {
        if (story.has('log')) return;
        story.solve('log');
        story.say('日志只剩半页：「中秋夜，书房有客，周伯添炭。」落款被烧掉了。', 7);
        audio.sfx('paper');
      }
    });
  }

  const bolt = prop(world, 'PROP_大门门闩');
  if (bolt) {
    const rec = ix.register(bolt, {
      id: 'bolt', kind: 'slider', axis: new THREE.Vector3(1, 0, 0), travel: 0.55,
      label: '大门门闩', hint: '按住准星向右拖 · 拉开木闩',
      onDrag: (v) => {
        if (!story.has('key')) {
          hud.toast('门闩锈死了——先找到钥匙');
          audio.sfx('wrong');
          rec.obj.position.copy(rec.startPos);
          rec._lastV = 0;
          return;
        }
        audio.sfx('iron');
        if (v > 0.82 && !story.has('bolt')) openDoor();
      },
      // 松手时超过一半就到底：不用把鼠标一路拖出屏幕
      onRelease: () => {
        if (!story.has('key') || story.has('bolt')) return;
        if ((rec._lastV || 0) >= 0.62) openDoor();
        else if ((rec._lastV || 0) > 0.5) {
          rec.obj.position.copy(rec.startPos);
          rec._lastV = 0.5;
          audio.sfx('metal');
        }
      }
    });
    world.setPortalEnabled(ix.world.portalAt('01', '02')?.key, false);

    /* 门扇：门闩退开后两片门向内让开，否则玩家会以为"拉了没反应" */
    const door = makeDoor(ctx, /^门_门扇/);
    const openDoor = () => {
      door.set(1);
      if (story.has('bolt')) return;
      story.solve('bolt');
      story.say('门闩「咔」地退开。两扇门向内让开半尺，前厅的黑涌了出来。', 6);
      audio.sfx('door');
      const portal = world.portalAt('01', '02');
      if (portal) world.setPortalEnabled(portal.key, true);
    };
  }

  const portal = world.portalAt('01', '02');
  if (portal) {
    ix.register(portal.group, {
      id: 'portal_01', kind: 'click', label: portal.def.label,
      hint: story.has('bolt') ? '推门前厅' : '门闩还没拉开',
      proximity: 0.95,
      enabled: () => story.has('bolt'),
      onSelect: () => story.travel('02'),
      onProximity: () => story.travel('02')
    });
  }
}

/* ==================================================================== */
/*  02 前厅                                                             */
/* ==================================================================== */

export function buildFrontHall(ctx) {
  const { world, ix, hud, audio, story, scene } = ctx;

  /* ---- 座钟：时针 / 分针 两个旋钮 ---- */
  const clock = prop(world, 'PROP_座钟');
  const dial = world.find('座钟_表盘');
  if (clock && dial) {
    const axis = axisFromMesh(dial).normalize();
    dial.updateWorldMatrix(true, true);
    const dialBox = new THREE.Box3().setFromObject(dial);
    const dialCenter = dialBox.getCenter(new THREE.Vector3());     // 世界坐标
    const dialSize = dialBox.getSize(new THREE.Vector3());
    const hourHand = world.find('座钟_时针');
    const minHand = world.find('座钟_分针');
    story.flag('clockHour', 12);
    story.flag('clockMin', 0);

    // GLB 里指针的枢轴离表盘中心两米多，绕自身原点转必然甩出钟面；
    // 而且建模摆的是 10:10，跟读数牌的 12:00 对不上。
    // 干脆隐藏原指针，在表盘中心挂一对「内端为枢轴」的指针，初始正好 12:00。
    if (hourHand) hourHand.visible = false;
    if (minHand) minHand.visible = false;

    const parent = dial.parent || world.current.group;
    parent.updateWorldMatrix(true, false);
    // 场景对象是复用的：重进本场时复用已有的指针组，避免层层叠加
    let handsRoot = parent.getObjectByName('CLOCK_HANDS');
    const fresh = !handsRoot;
    if (!handsRoot) {
      handsRoot = new THREE.Group();
      handsRoot.name = 'CLOCK_HANDS';
      parent.add(handsRoot);
    }
    // 表盘有 6 cm 厚，指针必须放到表盘正面之外，否则会被盘面挡住
    const faceGap = Math.abs(axis.dot(dialSize)) / 2 + 0.012;
    handsRoot.position.copy(
      dialCenter.clone().addScaledVector(axis, faceGap)
        .applyMatrix4(new THREE.Matrix4().copy(parent.matrixWorld).invert())
    );
    // 用世界坐标的「右/上/表盘法线」做基，抵消 props 自身朝向
    const clockRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), axis).normalize();
    const basis = new THREE.Matrix4().makeBasis(clockRight, new THREE.Vector3(0, 1, 0), axis.clone());
    handsRoot.quaternion.copy(
      parent.getWorldQuaternion(new THREE.Quaternion()).invert()
        .multiply(new THREE.Quaternion().setFromRotationMatrix(basis))
    );

    const handMat = new THREE.MeshStandardMaterial({ color: 0x15120f, roughness: 0.55, metalness: 0.25 });
    const makeHand = (len, w, z) => {
      const geo = new THREE.BoxGeometry(w, len, 0.006);
      geo.translate(0, len / 2, 0);      // 把枢轴挪到指针内端
      const mesh = new THREE.Mesh(geo, handMat);
      mesh.position.z = z;
      handsRoot.add(mesh);
      return mesh;
    };
    const hourHandG = fresh ? makeHand(0.19, 0.018, 0.004) : handsRoot.children[0];
    const minHandG = fresh ? makeHand(0.27, 0.012, 0.012) : handsRoot.children[1];

    const setHands = () => {
      const h = story.getFlag('clockHour');
      const m = story.getFlag('clockMin');
      const r = Math.PI / 180;
      const aHour = (h % 12) * 30 * r + m * 0.5 * r;
      const aMin = m * 6 * r;
      hourHandG.rotation.z = -aHour;
      minHandG.rotation.z = -aMin;
      if (clock.__readout) {
        clock.__readout.material.map.dispose();
        clock.__readout.material.map = makeTextTexture(
          `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
          { width: 256, height: 128, font: '600 64px "Microsoft YaHei", sans-serif', color: '#c9a05a' }
        );
        clock.__readout.material.needsUpdate = true;
      }
    };

    // 读数牌
    const readout = signPlate('12:00', 0.46, 0.20);
    const box = new THREE.Box3().setFromObject(clock);
    readout.name = 'TMP_clockReadout';
    readout.position.set(box.getCenter(new THREE.Vector3()).x, box.max.y + 0.18, box.max.z + 0.02);
    scene.add(readout);
    clock.__readout = readout;
    setHands();   // 场景对象复用：重进本场时把指针摆回读数牌的 12:00

    const mkKnob = (mesh, step, which, hintLabel) => {
      if (!mesh) return;
      const get = () => story.getFlag(which);
      const set = (v) => story.flag(which, v);
      const rec = ix.register(mesh, {
        id: `clock_${which}`, kind: 'knob', label: hintLabel, hint: hintLabel,
        spin: new THREE.Vector3(0, 0, 1),   // 钟面朝 +Z，绕 Z 轴转才是"拧表盘"

        onRotate: (d) => {
          if (story.has('clock')) return;
          rec.__acc = (rec.__acc || 0) + d;
          if (Math.abs(rec.__acc) > 0.24) {
            const dir = Math.sign(rec.__acc);
            rec.__acc = 0;
            let v = get() + dir * step;
            const mod = which === 'clockHour' ? 12 : 60;
            v = ((v % mod) + mod) % mod;
            set(v);
            audio.sfx('detent');
            setHands();
            checkClock();
          }
        }
      });
      return rec;
    };

    const checkClock = () => {
      if (story.has('clock')) return;
      if (story.getFlag('clockHour') === 9 && story.getFlag('clockMin') === 7) {
        story.solve('clock');
        story.evidence('clock');
        audio.sfx('chime');
        story.say('钟摆忽然自己摆了一下。九点零七分——案卷上记的死亡时刻。', 7);
        hud.toast('证物：座钟');
        readout.material.color.set(0x4fbfa6);
      }
    };

    // 两个实体旋钮：贴在钟面两侧，便于射线抓取与近距抓取
    const faceBox = new THREE.Box3().setFromObject(dial);
    const fc = faceBox.getCenter(new THREE.Vector3());
    const mkDial = (dx, color, label) => {
      const g = new THREE.Group();
      g.name = 'TMP_clockKnob';
      g.position.set(fc.x + dx, fc.y, fc.z + 0.10);
      const knob = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.04, 16),
        new THREE.MeshStandardMaterial({ color, metalness: 0.85, roughness: 0.34 })
      );
      knob.rotation.x = Math.PI / 2;
      g.add(knob);
      const tick = new THREE.Mesh(
        new THREE.BoxGeometry(0.008, 0.008, 0.045),
        new THREE.MeshStandardMaterial({ color: 0x14171a })
      );
      tick.position.set(0, 0.028, 0);
      g.add(tick);
      const tag = signPlate(label, 0.11, 0.10, {
        font: '600 66px "Microsoft YaHei", sans-serif', color: '#c9a05a',
        bg: 'rgba(6,8,9,0.55)', border: 'rgba(201,160,90,0.35)'
      });
      tag.position.set(0, -0.14, 0);
      g.add(tag);
      scene.add(g);
      return g;   // 返回整组：刻度与标签跟着盘面一起转
    };
    mkKnob(mkDial(-0.34, 0xc9a05a, '时'), 1, 'clockHour', '转「时」旋钮（目标 9 时）');
    mkKnob(mkDial(0.34, 0xcfd6d4, '分'), 1, 'clockMin', '转「分」旋钮（目标 07 分）');
    setHands();
  }

  /* ---- 紫外灯：光照显影 ---- */
  const uv = prop(world, 'PROP_紫外灯');
  const bloodText = world.find('血字_墙');
  if (bloodText) bloodText.visible = false;

  // 一块只有紫外灯能照出的贴花
  const decal = signPlate('九 七', 0.9, 0.4, { color: '#8f6fe0', bg: 'rgba(10,6,18,0.0)', border: 'rgba(143,111,224,0.0)', font: '600 88px serif' });
  decal.name = 'TMP_uvDecal';
  decal.position.set(2.6, 1.72, -5.10);
  decal.material.opacity = 0;
  scene.add(decal);

  if (uv) {
    const spot = new THREE.SpotLight(0x8f6fe0, 0, 6, Math.PI / 5.5, 0.55, 1.6);
    spot.position.set(0, 0.1, 0);
    spot.target.position.set(0, -0.4, -1);
    uv.add(spot);
    uv.add(spot.target);

    // 桌面：把灯头原地转向血字墙（局部 -Z 对准目标），不搬动灯
    const WALL = new THREE.Vector3(2.6, 1.66, -5.12);
    const aimAtWall = () => {
      uv.updateWorldMatrix(true, false);
      const eye = uv.getWorldPosition(new THREE.Vector3());
      const q = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().lookAt(eye, WALL, new THREE.Vector3(0, 1, 0))
      );
      const pq = uv.parent ? uv.parent.getWorldQuaternion(new THREE.Quaternion()).invert() : new THREE.Quaternion();
      uv.quaternion.copy(pq.multiply(q));
    };

    ix.register(uv, {
      id: 'uv', kind: 'grab', label: '紫外灯',
      hint: '拿起紫外灯，照向墙面血字（桌面点击自动照射）',
      grabDesktop: false,
      onGrab: () => {
        spot.intensity = 26;
        audio.sfx('click');
      },
      onRelease: () => { spot.intensity = 0; },
      onSelect: () => {
        // 再点一次关灯；点亮时原地照向墙面
        if (spot.intensity > 1) { spot.intensity = 0; audio.sfx('click'); return; }
        aimAtWall();
        spot.intensity = 26;
        audio.sfx('click');
      }
    });

    // 每帧检测照射：把灯头方向与血字位置对齐
    ctx.onUpdate.push((dt) => {
      if (!uv.parent) return;
      const lit = spot.intensity > 1;
      if (!lit) return;
      const lampPos = uv.getWorldPosition(new THREE.Vector3());
      const lampDir = new THREE.Vector3(0, 0, -1).applyQuaternion(uv.getWorldQuaternion(new THREE.Quaternion())).normalize();
      const target = new THREE.Vector3(2.6, 1.66, -5.12);
      const toTarget = target.clone().sub(lampPos);
      const dist = toTarget.length();
      const aligned = toTarget.normalize().dot(lampDir) > 0.55;
      if (dist < 4.2 && aligned) {
        decal.material.opacity = Math.min(1, decal.material.opacity + dt * 2.2);
        if (bloodText) bloodText.visible = true;
        if (decal.material.opacity > 0.85 && !story.has('uv')) {
          story.solve('uv');
          story.say('墙上浮出两个字：「九七」。像是用指甲抠出来的。', 7);
          audio.sfx('whisper');
          hud.toast('血字：九七');
        }
      } else {
        decal.material.opacity = Math.max(0, decal.material.opacity - dt * 1.4);
      }
    });
  }

  /* ---- 印章验真 ---- */
  const seal = prop(world, 'PROP_印章验真');
  if (seal) {
    ix.register(seal, {
      id: 'seal', kind: 'press', label: '印章', hint: '按下印章，比对印文',
      onSelect: () => {
        if (story.has('seal')) return;
        story.solve('seal');
        story.say('印文是「周」——族谱上，周伯只是管家，不该有印。', 7);
        audio.sfx('wood');
        hud.toast('印文与族谱不符');
      }
    });
  }

  /* ---- 族谱：双手拉伸展开 ---- */
  const scroll = prop(world, 'PROP_族谱卷轴');
  if (scroll) {
    const rods = [];
    scroll.traverse((o) => { if (/卷轴_轴/.test(o.name)) rods.push(o); });
    const paper = (() => { let p = null; scroll.traverse((o) => { if (!p && /卷轴_宣纸/.test(o.name)) p = o; }); return p; })();
    const base = rods.map((r) => r.position.x);
    const basePaper = paper ? paper.position.clone() : null;

    const applySpread = (k) => {
      rods.forEach((r, i) => {
        const s = Math.sign(base[i] || (i === 0 ? -1 : 1));
        r.position.x = base[i] * k;
      });
      if (paper) {
        paper.scale.x = k;
        paper.position.x = 0;
      }
    };

    // 展开一次就够：双手拉伸与桌面点击共用同一段收尾
    const unfold = () => {
      if (story.has('scroll')) return;
      applySpread(1.55);
      story.solve('scroll');
      story.evidence('scroll');
      audio.sfx('chime');
      story.say('族谱展开了：沈慕堂、义女阿棠、管家周伯。阿棠那一行被人用指甲划掉了。', 8);
      hud.toast('证物：族谱');
    };

    const rec = ix.register(scroll, {
      id: 'scroll', kind: 'grab', label: '沈氏族谱', hint: '双手抓住两端向外拉开（桌面点击可直接展开）',
      grabDesktop: false,   // 桌面鼠标点击不拖拽，直接展开
      onTwoHand: ({ phase, ratio }) => {
        if (story.has('scroll')) return;
        if (phase === 'start') {
          audio.sfx('paper');
          return;
        }
        const k = Math.min(2.1, Math.max(0.75, ratio));
        applySpread(k);
        if (k > 1.45) unfold();
      },
      onSelect: () => {
        if (story.has('scroll')) return;
        if (ix.rig.renderer.xr.isPresenting) {
          hud.toast('用两只手抓住卷轴两端向外拉');
          return;
        }
        audio.sfx('paper');
        unfold();
      }
    });
  }

  /* ---- 保险箱：9 → 7 ---- */
  const safe = prop(world, 'PROP_保险箱');
  if (safe) {
    const dialMesh = world.find('保险箱_转盘');
    const doorMesh = world.find('保险箱_门');
    let clicks = 0;
    let stage = 0;
    const doorBase = doorMesh ? doorMesh.quaternion.clone() : null;

    const openDoor = () => {
      if (doorMesh) spinAround(doorMesh, new THREE.Vector3(0, 1, 0), -1.05);
      audio.sfx('metal');
    };

    ix.register(dialMesh || safe, {
      id: 'safe', kind: 'knob', label: '保险箱转盘', hint: '密码 9 → 7（先顺拨九格，再七格）',
      onRotate: (d) => {
        if (story.has('safe')) return;
        const rec = ix.records.find((r) => r.id === 'safe');
        rec.__acc = (rec.__acc || 0) + d;
        if (Math.abs(rec.__acc) < 0.28) return;
        const dir = Math.sign(rec.__acc);
        rec.__acc = 0;
        if (dir < 0) { clicks = Math.max(0, clicks - 1); return; }
        clicks++;
        if (dialMesh) spinAround(dialMesh, axisFromMesh(dialMesh), -(clicks * Math.PI) / 20);
        audio.sfx('detent');
        if (stage === 0 && clicks === 9) {
          stage = 1;
          audio.sfx('metal');
          hud.toast('咔——第一档');
        } else if (stage === 1 && clicks === 16) {
          story.solve('safe');
          story.evidence('safe');
          openDoor();
          story.say('箱门弹开。里面是一本账册，还有一张写着「中秋后分账」的字条。', 8);
          hud.toast('证物：保险箱');
        } else if ((stage === 0 && clicks > 9) || (stage === 1 && clicks > 16)) {
          clicks = 0; stage = 0;
          audio.sfx('wrong');
          hud.toast('拨过头了，重新开始');
        }
      }
    });
  }

  /* ---- 电报机：3D 键盘 ---- */
  const telegraph = prop(world, 'PROP_电报机');
  if (telegraph) {
    const box = new THREE.Box3().setFromObject(telegraph);
    const center = box.getCenter(new THREE.Vector3());
    const panel = new THREE.Group();
    panel.name = 'TMP_telegraph';
    panel.position.set(center.x, center.y + 0.52, center.z + 0.62);
    scene.add(panel);

    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(0.66, 0.60, 0.02),
      new THREE.MeshStandardMaterial({ color: 0x14181a, roughness: 0.8, metalness: 0.25 })
    );
    backing.position.set(0, 0.02, -0.012);
    panel.add(backing);

    const plate = signPlate('密电：四位数', 0.62, 0.16, { color: '#c9a05a' });
    plate.position.set(0, 0.30, 0);
    panel.add(plate);

    const display = signPlate('____', 0.5, 0.14, { color: '#4fbfa6', font: '600 46px "Microsoft YaHei", sans-serif' });
    display.position.set(0, 0.15, 0);
    panel.add(display);

    let buffer = '';
    const CODE = '9707';
    const updateDisplay = () => {
      display.material.map.dispose();
      display.material.map = makeTextTexture(buffer.padEnd(4, '_').split('').join(' '), {
        width: 256, height: 96, font: '600 48px "Microsoft YaHei", sans-serif', color: '#4fbfa6'
      });
      display.material.needsUpdate = true;
    };

    const press = (ch) => {
      if (story.has('telegraph')) return;
      if (ch === 'del') buffer = buffer.slice(0, -1);
      else buffer = (buffer + ch).slice(-4);
      audio.sfx('click');
      updateDisplay();
      if (buffer.length === 4 && buffer === CODE) {
        story.solve('telegraph');
        audio.sfx('chime');
        story.say('电报机吐出一段纸带：「族谱已改，暗格靠东墙。」', 8);
        hud.toast('暗格在动');
        story.flag('telegraphSolved', true);
      } else if (buffer.length === 4) {
        audio.sfx('wrong');
        buffer = '';
        updateDisplay();
        hud.toast('电码不对');
      }
    };

    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
    keys.forEach((k, i) => {
      const col = i % 5;
      const row = Math.floor(i / 5);
      const btn = makeButton(k, 0.085, 0.03);
      btn.position.set((col - 2) * 0.11, -0.02 - row * 0.11, 0.01);
      btn.userData.onClick = () => press(k);
      panel.add(btn);
      ix.register(btn, {
        id: `tg_${k}`, kind: 'press', label: k, hint: `按下 ${k}`,
        onSelect: () => press(k)
      });
    });

    const send = makeButton('发', 0.085, 0.03, null, { font: '600 96px "Microsoft YaHei", sans-serif', color: '#4fbfa6' });
    send.position.set(0.24, -0.24, 0.01);
    panel.add(send);
    ix.register(send, {
      id: 'tg_send', kind: 'press', label: '发报', hint: '发送密电',
      onSelect: () => {
        if (buffer === CODE) press('');
        else { audio.sfx('wrong'); hud.toast('先敲满四位数'); }
      }
    });

    const del = makeButton('删', 0.085, 0.03, null, { font: '600 96px "Microsoft YaHei", sans-serif' });
    del.position.set(-0.24, -0.24, 0.01);
    panel.add(del);
    ix.register(del, {
      id: 'tg_del', kind: 'press', label: '退格', hint: '删一位',
      onSelect: () => press('del')
    });

    updateDisplay();
  }

  /* ---- 循声暗格：空间音频寻物 ---- */
  const niche = prop(world, 'PROP_循声暗格');
  if (niche) {
    const box = new THREE.Box3().setFromObject(niche);
    const center = box.getCenter(new THREE.Vector3());
    const cue = audio.createSpatialLoop(center);
    if (cue) cue.setGain(0.0);

    const drawer = (() => { let d = null; niche.traverse((o) => { if (!d && /暗格_抽板/.test(o.name)) d = o; }); return d; })();
    const drawerBase = drawer ? drawer.position.clone() : null;

    const rec = ix.register(niche, {
      id: 'niche', kind: 'slider', axis: new THREE.Vector3(0, 0, 1), travel: 0.3,
      label: '墙上暗格', hint: '循声推开暗格',
      enabled: () => story.getFlag('telegraphSolved') || story.has('niche'),
      onGrab: () => {
        if (!story.getFlag('telegraphSolved')) {
          hud.toast('墙里有声音，但找不到机关');
          audio.sfx('wrong');
        }
      },
      onDrag: (v) => {
        if (!story.getFlag('telegraphSolved')) return;
        if (drawer) drawer.position.z = drawerBase.z + v * 0.26;
        if (v > 0.7 && !story.has('niche')) {
          story.solve('niche');
          story.evidence('niche');
          audio.sfx('chime');
          story.say('暗格开了。里面是一张当票和半截蜡烛——有人在这里藏过东西。', 7);
          hud.toast('证物：暗格');
          if (cue) cue.setGain(0);
        }
      }
    });

    ctx.onUpdate.push((dt) => {
      if (!cue || story.has('niche')) return;
      const solver = ctx.scene.getObjectByName('PLAYER_RIG');
      if (!solver) return;
      const p = solver.position;
      const d = Math.hypot(p.x - center.x, p.z - center.z);
      cue.setGain(Math.min(0.9, 3.2 / Math.max(1.4, d)));
    });
  }

  /* ---- 走廊门闸 ---- */
  const portal = world.portalAt('02', '03');
  if (portal) {
    ix.register(portal.group, {
      id: 'portal_02', kind: 'click', label: portal.def.label,
      hint: '集齐四件证物后拉开门闩',
      proximity: 1.0,
      enabled: () => story.gate('evidence4'),
      onSelect: () => {
        if (!story.gate('evidence4')) {
          hud.toast(`门闩纹丝不动。证物 ${story.gateCount()}/4`);
          audio.sfx('wrong');
          return;
        }
        story.travel('03');
      },
      onProximity: () => { if (story.gate('evidence4')) story.travel('03'); }
    });
    world.setPortalEnabled(portal.key, false);
  }
}

/* ==================================================================== */
/*  03 走廊                                                             */
/* ==================================================================== */

export function buildCorridor(ctx) {
  const { world, ix, hud, audio, story } = ctx;

  const mirror = prop(world, 'PROP_回魂镜');
  if (mirror) {
    // 这面镜子原本立在书房门口正中，把门扇和门环整个挡住了（既看不见也点不到）。
    // 挪到尽头墙左侧，略朝走廊中央，顺带给个呼吸光点免得玩家漏掉。
    mirror.position.x = -2.15;
    mirror.position.z = -7.45;
    mirror.rotation.y = 0.16;
    mirror.updateWorldMatrix(true, true);
    world._rebuildColliders(world.current);   // 重新生成碰撞，避免原地留下隐形墙
    const rec = ix.register(mirror, {
      id: 'mirror', kind: 'dwell', label: '回魂镜', hint: '凝视镜面 2.6 秒',
      dwellSeconds: 2.6, dwellAngle: 12.6,
      onSelect: () => {
        if (story.has('mirror')) return;
        story.solve('mirror');
        audio.sfx('whisper');
        story.say('镜面上的血字慢慢渗出来：「周伯害我」。', 7);
        hud.toast('镜上血书');
      }
    });
  }

  const scroll2 = prop(world, 'PROP_族谱卷轴');
  if (scroll2) {
    ix.register(scroll2, {
      id: 'scroll_2', kind: 'press', label: '另一份族谱', hint: '翻看另一份族谱',
      onSelect: () => {
        audio.sfx('paper');
        story.say('条案上还有一份族谱抄本，阿棠的名字被墨涂掉了。', 6);
      }
    });
  }

  // 书房门把手
  const door = world.find('建筑_双开木门');
  // 门环是个细圆环，准星从圆心穿过去会直接打空；改用整片门扇当把手
  const handle = world.find('门_门扇') || world.find('门_铜门环');
  const doorTarget = handle || door;
  if (doorTarget) {
    const leaves = makeDoor(ctx, /^门_门扇/);
    const rec = ix.register(doorTarget, {
      id: 'door', kind: 'slider', axis: new THREE.Vector3(0, 0, 1), travel: 0.35,
      label: '书房门把手', hint: '按住准星向下拉 · 开门',
      onDrag: (v) => {
        // 门扇本身不跟着平移，只随拉动角度转开
        rec.obj.position.copy(rec.startPos);
        leaves.set(Math.max(0, Math.min(1, (v - 0.5) * 2.2)));
        if (v > 0.7 && !story.has('door')) {
          story.solve('door');
          story.flag('studyDoor', true);
          audio.sfx('door');
          leaves.set(1);
          story.say('门轴响了一声，书房的两扇门向内让开。', 6);
          const portal = world.portalAt('03', '04');
          if (portal) world.setPortalEnabled(portal.key, true);
        }
      },
      onSelect: () => hud.toast('按住准星向下拖，把门拉开')
    });
  }

  const portal = world.portalAt('03', '04');
  if (portal) {
    world.setPortalEnabled(portal.key, false);
    ix.register(portal.group, {
      id: 'portal_03', kind: 'click', label: portal.def.label,
      hint: '拉开书房门', proximity: 1.0,
      enabled: () => story.getFlag('studyDoor'),
      onSelect: () => story.travel('04'),
      onProximity: () => { if (story.getFlag('studyDoor')) story.travel('04'); }
    });
  }

  // 「过客」出口：不查真相直接走
  const exit = world.portalAt('03', 'exit');
  if (exit) {
    ix.register(exit.group, {
      id: 'exit', kind: 'click', label: '就此离去',
      hint: '推门离开旧宅（直接进入「过客」结局）', proximity: 0,
      enabled: () => !story.has('case'),
      onSelect: () => story.ending('passer')
    });
  }
}

/* ==================================================================== */
/*  04 书房                                                             */
/* ==================================================================== */

export function buildStudy(ctx) {
  const { world, ix, hud, audio, story, scene } = ctx;

  const safeFile = prop(world, 'PROP_沈宅案卷');
  if (safeFile) {
    const texts = [
      '案卷第一页：「沈慕堂，中秋夜暴毙于书房，仵作验为暴病。」',
      '第二页：「死者指甲发青，仵作改口为心悸。」字迹被水浸过。',
      '末页空白处有一行小字：「周伯掌钥，账目自中秋后改。」'
    ];
    const reader = signPlate('案卷', 0.66, 0.26, { font: '500 34px "Microsoft YaHei", sans-serif', color: '#e8e2d3' });
    const box = new THREE.Box3().setFromObject(safeFile);
    reader.name = 'TMP_caseReader';
    reader.position.set(box.max.x + 0.5, box.max.y + 0.18, box.getCenter(new THREE.Vector3()).z);
    scene.add(reader);
    reader.visible = false;

    /* 封面和每一页各挂一个绕书脊的转轴，按页数真翻开；转轴留在案卷内部，射线才照得到 */
    const group = safeFile;
    let book = group.getObjectByName('CASE_BOOK');
    let coverPivot;
    let pagePivots;
    if (book) {
      coverPivot = book.userData.cover;
      pagePivots = book.userData.pages;
    } else {
      const coverMeshes = [];
      const pageMeshes = [];
      safeFile.updateWorldMatrix(true, true);
      safeFile.traverse((o) => {
        if (!o.isMesh) return;
        if (/案卷_封面|案卷_题签|案卷_系绳/.test(o.name)) coverMeshes.push(o);
        else if (/案卷_纸页/.test(o.name)) pageMeshes.push(o);
      });
      // 换了父节点后要重记复位基准，否则重开一局会被还原到错误位置
      const keepOrig = (o) => {
        o.userData.__orig = {
          p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), v: o.visible
        };
      };
      const cb = new THREE.Box3().setFromObject(coverMeshes[0]);
      const hinge = cb.getCenter(new THREE.Vector3());
      hinge.z = cb.min.z;
      book = new THREE.Group();
      book.name = 'CASE_BOOK';
      book.position.copy(group.worldToLocal(hinge.clone()));
      group.add(book);
      book.updateWorldMatrix(true, true);

      coverPivot = new THREE.Group();
      coverPivot.name = 'CASE_COVER';
      book.add(coverPivot);
      coverPivot.updateWorldMatrix(true, true);
      coverMeshes.forEach((m) => { coverPivot.attach(m); keepOrig(m); });

      pagePivots = pageMeshes
        .sort((a, b) => a.getWorldPosition(new THREE.Vector3()).y - b.getWorldPosition(new THREE.Vector3()).y)
        .map((m, i) => {
          const pb = new THREE.Box3().setFromObject(m);
          const pc = pb.getCenter(new THREE.Vector3());
          const pv = new THREE.Group();
          pv.name = `CASE_PAGE_${i}`;
          pv.position.copy(group.worldToLocal(new THREE.Vector3(pc.x, pc.y, pb.min.z)));
          group.add(pv);
          pv.updateWorldMatrix(true, true);
          pv.attach(m);
          keepOrig(m);
          return pv;
        });
      book.userData.cover = coverPivot;
      book.userData.pages = pagePivots;
    }

    // 翻开进度由 casePage 驱动：封面先掀，再逐页翻过
    ctx.onUpdate.push((dt) => {
      const n = story.flag('casePage') || 0;
      const k = 1 - Math.pow(0.0015, dt);
      coverPivot.rotation.x += ((n >= 1 ? -2.85 : 0) - coverPivot.rotation.x) * k;
      pagePivots.forEach((p, i) => {
        p.rotation.x += ((n >= i + 2 ? -3.0 : 0) - p.rotation.x) * k;
      });
    });

    ix.register(safeFile, {
      id: 'case', kind: 'press', label: '沈宅案卷', hint: '翻开案卷（共三页）',
      onSelect: () => {
        const n = story.flag('casePage') || 0;
        if (n >= 3) {
          story.say('案卷已经翻到最后一页了。', 4);
          return;
        }
        audio.sfx('paper');
        story.flag('casePage', n + 1);
        story.say(texts[n], 7);
        reader.visible = true;
        reader.material.map.dispose();
        reader.material.map = makeTextTexture(`第 ${n + 1} / 3 页`, {
          width: 300, height: 120, font: '500 40px "Microsoft YaHei", sans-serif', color: '#c9a05a'
        });
        reader.material.needsUpdate = true;
        if (n + 1 >= 3 && !story.has('case')) {
          story.solve('case');
          story.evidence('case');
          audio.sfx('chime');
          hud.toast('证物：沈宅案卷');
        }
      }
    });
  }

  const lock = prop(world, 'PROP_阿棠银锁');
  if (lock) {
    ix.register(lock, {
      id: 'lock', kind: 'grab', label: '阿棠银锁', hint: '抓起银锁 · 双手可缩放查看',
      twoHandScale: true,
      onGrab: () => {
        if (story.has('lock')) return;
        story.solve('lock');
        story.evidence('lock');
        audio.sfx('metal');
        story.say('银锁背面刻着一个「棠」字。锁扣是被人硬掰开的。', 7);
        hud.toast('证物：阿棠银锁');
      }
    });
    beacon(lock, 0x9fd8c6, 0.04);
  }

  // 回魂镜（书房）可作为氛围交互
  const mirror = prop(world, 'PROP_回魂镜');
  if (mirror) {
    ix.register(mirror, {
      id: 'mirror_study', kind: 'press', label: '回魂镜', hint: '看镜中的自己',
      onSelect: () => {
        audio.sfx('whisper');
        story.say('镜中的你慢了半拍才抬手。镜面深处，有一双更小的手。', 7);
      }
    });
  }

  /* 右墙暗门：两件证物齐备后自动转开 */
  const pivot = prop(world, 'PROP_右墙暗门_转轴');
  if (pivot) {
    const baseY = pivot.rotation.y;
    let opening = false;
    let t = 0;
    ctx.onUpdate.push((dt) => {
      const ready = story.gate('bothEvidence');
      if (!ready && !opening) return;
      if (ready && !opening && !story.getFlag('hiddenDoor')) {
        opening = true;
        audio.sfx('door');
        story.say('右墙的书架无声地转开了，露出向下的石阶。', 7);
        hud.toast('暗门已开');
        story.flag('hiddenDoor', true);
        story.solve('hidden');
        const portal = world.portalAt('04', '05');
        if (portal) world.setPortalEnabled(portal.key, true);
      }
      if (opening && t < 1) {
        t = Math.min(1, t + dt * 0.45);
        pivot.rotation.y = baseY - t * 1.15;
      }
    });
  }

  const portal = world.portalAt('04', '05');
  if (portal) {
    world.setPortalEnabled(portal.key, false);
    ix.register(portal.group, {
      id: 'portal_04', kind: 'click', label: portal.def.label,
      hint: '穿过暗门（两件证物齐备后）', proximity: 1.0,
      enabled: () => story.getFlag('hiddenDoor'),
      onSelect: () => story.travel('05'),
      onProximity: () => { if (story.getFlag('hiddenDoor')) story.travel('05'); }
    });
  }
}

/* ==================================================================== */
/*  05 暗门密道                                                         */
/* ==================================================================== */

export function buildPassage(ctx) {
  const { world, ix, hud, audio, story } = ctx;

  const lantern = prop(world, 'PROP_引魂灯');
  if (lantern) {
    const glow = soulGlow(lantern, 0, 5);
    if (story.flag('lanternLit')) lightSoulLantern(lantern, glow);
    else dimSoulLantern(lantern, glow);
    ix.register(lantern, {
      id: 'lantern_5', kind: 'press', label: '引魂灯', hint: '点亮引魂灯',
      onSelect: () => {
        if (!story.has('lantern')) {
          story.solve('lantern');
          story.flag('lanternLit', true);
          audio.sfx('ignite');
          story.say('灯自己燃了。没有火，只有一团朱红的光。', 7);
          hud.toast('引魂灯已点');
        }
        lightSoulLantern(lantern, glow);
        glow.intensity = 8;
      }
    });
    beacon(lantern, 0x55e0c4, 0.05);
  }

  const portal = world.portalAt('05', '06');
  if (portal) {
    ix.register(portal.group, {
      id: 'portal_05', kind: 'click', label: portal.def.label,
      hint: '走入灵堂', proximity: 1.0,
      onSelect: () => story.travel('06'),
      onProximity: () => story.travel('06')
    });
  }
}

/* ==================================================================== */
/*  06 灵堂                                                             */
/* ==================================================================== */

export function buildMemorial(ctx) {
  const { world, ix, hud, audio, story, scene, rig } = ctx;

  const lantern = prop(world, 'PROP_引魂灯');
  if (lantern) {
    const glow = soulGlow(lantern, 2.5, 5.5);
    if (story.flag('lanternLit')) lightSoulLantern(lantern, glow);
    else dimSoulLantern(lantern, glow);
    ix.register(lantern, {
      id: 'lantern', kind: 'press', label: '引魂灯', hint: '点亮引魂灯',
      onSelect: () => {
        if (!story.has('lantern')) {
          story.solve('lantern');
          story.flag('lanternLit', true);
          audio.sfx('ignite');
          story.say('灯在你面前自己亮了。红光透过纸罩，照见供桌下不属于你的影子。', 8);
          hud.toast('引魂灯已点');
        }
        lightSoulLantern(lantern, glow);
        glow.intensity = 9;
      }
    });
    beacon(lantern, 0x55e0c4, 0.05);
  }

  /* 香炉：手势画圈彩蛋，回落为悬停长按 */
  const censer = prop(world, 'PROP_香炉祈福');
  if (censer) {
    const box = new THREE.Box3().setFromObject(censer);
    const c = box.getCenter(new THREE.Vector3());
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.34, 0.006, 6, 48),
      new THREE.MeshBasicMaterial({ color: 0xc9a05a, transparent: true, opacity: 0, toneMapped: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.name = 'TMP_censerRing';
    ring.position.set(c.x, box.max.y + 0.35, c.z);
    scene.add(ring);

    let drawing = false;
    let acc = 0;
    let lastAngle = null;
    let gestureOk = false;

    const rec = ix.register(censer, {
      id: 'censer', kind: 'dwell', label: '香炉', hint: '悬停 1.2 秒，或用手在空中画一圈',
      dwellSeconds: 1.2, dwellAngle: 14, dwellOnce: true,
      onSelect: () => {
        if (story.has('censer')) return;
        story.solve('censer');
        audio.sfx('bell');
        story.say('香烟散开，供桌上的供果多了一枚——是给阿棠的。', 8);
        hud.toast('彩蛋：祈福');
      }
    });

    // 手势：活跃手指尖在香炉上方画圈
    ctx.onUpdate.push(() => {
      const hand = rig.hands && rig.hands[0] && rig.hands[0].visible ? rig.hands[0] : (rig.hands && rig.hands[1]);
      if (!hand || !hand.joints) return;
      const tip = hand.joints['index-finger-tip'];
      if (!tip) return;
      const p = tip.getWorldPosition(new THREE.Vector3());
      const r = Math.hypot(p.x - c.x, p.z - c.z);
      if (r > 0.16 && r < 0.55 && Math.abs(p.y - (c.y + 0.3)) < 0.35) {
        const a = Math.atan2(p.z - c.z, p.x - c.x);
        if (lastAngle != null) {
          let d = a - lastAngle;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          acc += d;
        }
        lastAngle = a;
        drawing = true;
        ring.material.opacity = Math.min(0.85, ring.material.opacity + 0.05);
        if (Math.abs(acc) > Math.PI * 1.7 && !gestureOk) {
          gestureOk = true;
          if (!story.has('censer')) {
            story.solve('censer');
            audio.sfx('bell');
            story.say('你绕着香炉画了一圈。香烟忽然直上，像是有人应了你。', 8);
            hud.toast('彩蛋：画圈祈福');
          }
        }
      } else if (drawing) {
        drawing = false;
        lastAngle = null;
        acc *= 0.9;
      }
      if (!story.has('censer')) ring.material.opacity *= 0.985;
    });
    ctx.onUpdate.push((dt) => {
      ring.rotation.z += dt * 0.3;
    });
  }

  /* 供桌信物：拿起放到香炉前，决定结局（与 08 灵界层抓卡并存） */
  {
    const relics = [
      { key: 'zhaoxue', label: '昭雪', hint: '拿起「昭雪」放到香炉前（需集齐六件证物）', gate: () => story.gate('allEvidence') },
      { key: 'fengyin', label: '封印', hint: '拿起「封印」放到香炉前', gate: () => true },
      { key: 'huihun', label: '回魂', hint: '拿起「回魂」放到香炉前', gate: () => true }
    ];
    const group = world.current && world.current.group ? world.current.group : scene;
    const top = 1.83;
    relics.forEach((d, i) => {
      const home = new THREE.Vector3((i - 1) * 1.3, top + (i === 1 ? 0.05 : 0.025), -3.9);
      const g = new THREE.Group();
      g.name = `CARD_RELIC_${d.key}`;
      g.position.copy(home);

      const color = [0xd8c9a3, 0x8e2a22, 0xb03a2e][i];
      const body = new THREE.Mesh(
        i === 1 ? new THREE.BoxGeometry(0.11, 0.1, 0.11) : new THREE.BoxGeometry(0.2, 0.045, 0.27),
        new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: i === 1 ? 0.4 : 0.1 })
      );
      body.castShadow = true;
      g.add(body);

      // 平放在信物前的名称牌
      const tag = makeSign(d.label, {
        width: 0.26, height: 0.1,
        font: '500 100px "Source Han Serif SC", "Songti SC", serif',
        color: '#e8dfc8', bg: 'rgba(0,0,0,0)'
      });
      tag.rotation.z = Math.PI;
      const tagWrap = new THREE.Group();
      tagWrap.rotation.x = -Math.PI / 2;
      tagWrap.position.set(0, 0.03, 0.18);
      tagWrap.add(tag);
      g.add(tagWrap);

      group.add(g);

      ix.register(g, {
        id: `relic_${d.key}`, kind: 'grab', label: d.label, hint: d.hint,
        twoHandScale: true,
        onGrab: () => {
          if (!story.has('lantern')) { hud.toast('先点亮引魂灯，供桌才有灵'); audio.sfx('wrong'); return; }
          audio.sfx('paper');
        },
        onRelease: () => {
          const p = g.getWorldPosition(new THREE.Vector3());
          if (!story.has('lantern') || !d.gate()) {
            g.position.copy(home);
            hud.toast(d.gate() ? '先点亮引魂灯' : `证据不足，拿不动「${d.label}」`);
            audio.sfx('wrong');
            return;
          }
          if (Math.hypot(p.x, p.z + 3.0) < 0.55 && p.y < 2.5) {
            audio.sfx('chime');
            story.ending(d.key);
          } else {
            g.position.copy(home);
            hud.toast('要放到香炉前才算数');
          }
        }
      });
      beacon(g, 0xc9a05a, 0.03);
    });
  }

  /* 抉择卡：抓一张即定结局 */
  const cards = setupDecisionCards(ctx, 'PROP_三张抉择卡');

  /* 返回字牌：结局后重开 */
  const back = prop(world, 'PROP_结局返回字牌');
  if (back) {
    back.visible = false;
    ix.register(back, {
      id: 'back', kind: 'press', label: '返回', hint: '点击返回字牌，机关复位重开',
      enabled: () => story.finished,
      onSelect: () => story.restart()
    });
  }

  const portal = world.portalAt('06', '07');
  if (portal) {
    ix.register(portal.group, {
      id: 'portal_06', kind: 'click', label: portal.def.label,
      hint: '后院的门关着（结局后才开）', proximity: 1.0,
      enabled: () => story.getFlag('eggOpen'),
      onSelect: () => {
        if (!story.getFlag('eggOpen')) { hud.toast('后院的门关着，等你做完这一夜的选择'); audio.sfx('wrong'); return; }
        story.travel('07');
      },
      onProximity: () => { if (story.getFlag('eggOpen')) story.travel('07'); }
    });
    world.setPortalEnabled(portal.key, false);
  }
}

/** 三张抉择卡：在 GLB 的「三张抉择卡」位置生成三张可抓取的牌。 */
function setupDecisionCards(ctx, propName) {
  const { world, ix, story, audio, scene, hud } = ctx;
  const base = prop(world, propName);
  if (!base) return null;

  const defs = [
    { key: 'zhaoxue', label: '昭雪', enabled: () => story.gate('allEvidence') },
    { key: 'fengyin', label: '封印', enabled: () => true },
    { key: 'huihun', label: '回魂', enabled: () => true }
  ];

  // 优先直接用 GLB 里已有的三块抉择卡牌
  const plaques = [];
  base.traverse((o) => {
    if (o.isMesh && /抉择卡_牌/.test(o.name)) plaques.push(o);
  });
  plaques.sort((a, b) => {
    const pa = a.getWorldPosition(new THREE.Vector3());
    const pb = b.getWorldPosition(new THREE.Vector3());
    return pa.x - pb.x;
  });

  const made = [];
  const bind = (obj, d, homePos) => {
    const rec = ix.register(obj, {
      id: `card_${d.key}`, kind: 'card', label: d.label, hint: `拿起「${d.label}」抉择`,
      enabled: d.enabled,
      onGrab: () => {
        audio.sfx('paper');
        if (!d.enabled()) hud.toast('证据不足，这张牌拿不起来');
      },
      onRelease: () => {
        if (!d.enabled()) {
          if (homePos) obj.position.copy(homePos);
          return;
        }
        story.ending(d.key);
      },
      onSelect: () => {
        if (!d.enabled()) { hud.toast('证据不足，这张牌你拿不起来'); audio.sfx('wrong'); return; }
        story.ending(d.key);
      }
    });
    return rec;
  };

  if (plaques.length >= 3) {
    defs.forEach((d, i) => {
      const plaque = plaques[i];
      const home = plaque.position.clone();
      made.push(bind(plaque, d, home));
    });
    return made;
  }

  // 兜底：模型缺卡时自行生成
  const box = new THREE.Box3().setFromObject(base);
  const center = box.getCenter(new THREE.Vector3());
  defs.forEach((d, i) => {
    const g = new THREE.Group();
    g.name = `CARD_${d.key}`;
    g.position.set(center.x + (i - 1) * 0.42, center.y + 0.2, center.z + 0.1);
    const face = makeSign(d.label, {
      width: 0.26, height: 0.34,
      font: '600 96px "Source Han Serif SC", "Songti SC", serif',
      color: '#f0e9d8', bg: '#10161a', border: '#c9a05a'
    });
    g.add(face);
    scene.add(g);
    made.push(bind(g, d, g.position.clone()));
  });
  return made;
}

/* ==================================================================== */
/*  07 枯井                                                             */
/* ==================================================================== */

export function buildWell(ctx) {
  const { world, ix, hud, audio, story } = ctx;

  const mirror = prop(world, 'PROP_回魂镜');
  if (mirror) {
    const baseY = mirror.position.y;
    mirror.position.y = baseY - 1.5;
    let rising = false;
    let k = 0;

    ix.register(mirror, {
      id: 'gaze', kind: 'dwell', label: '井底回魂镜', hint: '凝视井口 2.6 秒（需已点亮引魂灯）',
      dwellSeconds: 2.6, dwellAngle: 12.6,
      enabled: () => story.has('lantern'),
      onSelect: () => {
        if (story.has('gaze')) return;
        story.solve('gaze');
        rising = true;
        audio.sfx('bell');
        story.say('井水倒着流。镜从井底升起来，镜面里是三十七年前的中秋。', 8);
        hud.toast('井镜升起');
        // 门闸与动画解耦：仪式完成的瞬间即放行，避免帧率低时误判未升起
        story.flag('mirrorRisen', true);
        const portal = world.portalAt('07', '08');
        if (portal) world.setPortalEnabled(portal.key, true);
      }
    });

    ctx.onUpdate.push((dt) => {
      if (!rising) return;
      k = Math.min(1, k + dt * 0.32);
      mirror.position.y = baseY - 1.5 + k * 1.9;
      if (k >= 1 && mirror.position.y > baseY + 0.2) {
        mirror.position.y = baseY + 0.4;
      }
    });
  }

  const lantern = prop(world, 'PROP_引魂灯');
  if (lantern) {
    const glow = soulGlow(lantern, 3, 5);
    // 只有真的在密道/灵堂点过灯，提在手里的灯才是朱红；没点过保持原本的青
    if (story.flag('lanternLit')) lightSoulLantern(lantern, glow);
    else dimSoulLantern(lantern, glow);
    ix.register(lantern, {
      id: 'lantern_7', kind: 'press', label: '引魂灯', hint: '点亮引魂灯',
      onSelect: () => { if (story.flag('lanternLit')) { lightSoulLantern(lantern, glow); glow.intensity = 8; } }
    });
  }

  const portal = world.portalAt('07', '08');
  if (portal) {
    world.setPortalEnabled(portal.key, false);
    ix.register(portal.group, {
      id: 'portal_07', kind: 'click', label: portal.def.label,
      hint: '随镜光入灵界', proximity: 1.1,
      enabled: () => story.getFlag('mirrorRisen'),
      onSelect: () => story.travel('08'),
      onProximity: () => { if (story.getFlag('mirrorRisen')) story.travel('08'); }
    });
  }
}

/* ==================================================================== */
/*  08 灵界层                                                           */
/* ==================================================================== */

export function buildSpirit(ctx) {
  const { world, ix, hud, audio, story, scene } = ctx;

  const giant = prop(world, 'PROP_回魂镜');
  if (giant) {
    ix.register(giant, {
      id: 'giant_mirror', kind: 'dwell', label: '巨大的回魂镜', hint: '与镜中的阿棠对视',
      dwellSeconds: 2.6, dwellAngle: 16,
      onSelect: () => {
        audio.sfx('whisper');
        story.say('阿棠转过身来。她的嘴在动，声音却直接从你耳后传来：「你要替我说话吗？」', 9);
      }
    });
  }

  setupDecisionCards(ctx, 'PROP_三张抉择卡');

  const lantern = prop(world, 'PROP_引魂灯');
  if (lantern) {
    const glow = soulGlow(lantern, 5, 7);
    if (story.flag('lanternLit')) lightSoulLantern(lantern, glow);
    else dimSoulLantern(lantern, glow);
    ix.register(lantern, {
      id: 'lantern_8', kind: 'press', label: '引魂灯', hint: '点亮引魂灯',
      onSelect: () => { if (story.flag('lanternLit')) { lightSoulLantern(lantern, glow); glow.intensity = 10; } }
    });
  }

  // 浮空步石：走上去轻微起伏，增强灵界感
  const steps = [];
  scene.traverse((o) => { if (/灵界_浮空步石/.test(o.name)) steps.push({ o, y: o.position.y, p: Math.random() * 6 }); });
  ctx.onUpdate.push((dt, t) => {
    for (const s of steps) s.o.position.y = s.y + Math.sin(t * 0.7 + s.p) * 0.02;
  });

  // 空间型体验：线索悬在你背后，必须真的转身 180° 才看得见
  const back = new THREE.Group();
  back.name = 'TMP_回望';
  back.position.set(0, 1.50, 7.62);
  back.rotation.y = Math.PI;
  const plaque = signPlate('回头看 · 她一直站在你身后', 1.56, 0.30, {
    font: '500 38px "Source Han Serif SC", "Songti SC", serif'
  });
  back.add(plaque);
  scene.add(back);
  const halo = beacon(back, 0x59e6c7, 0.05);
  if (halo) halo.position.set(0, 0.34, 0);
  ix.register(back, {
    id: 'look_back', kind: 'dwell', label: '身后的字', hint: '转身 · 看清身后的字',
    dwellSeconds: 1.6, dwellAngle: 26,
    onSelect: () => {
      if (story.flag('lookedBack')) return;
      story.flag('lookedBack', true);
      audio.sfx('whisper');
      story.say('你转过身。字是阿棠的笔迹：「我一直在你身后，等你肯回头。」', 9);
      hud.toast('发现 · 身后的字');
    }
  });
}

/* ---------- 总装配 ---------- */

export const BUILDERS = {
  '01': buildEntrance,
  '02': buildFrontHall,
  '03': buildCorridor,
  '04': buildStudy,
  '05': buildPassage,
  '06': buildMemorial,
  '07': buildWell,
  '08': buildSpirit
};
