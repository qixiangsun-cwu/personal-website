(function (global) {
  function create(ctx) {
    const { THREE, scene, camera, state, clickables, add, stone, stoneDark, stoneWarm,
      iron, gold, burst, toast, updateHUD } = ctx;
    const windScene = { panelMarkers: [] };
    const colliders = [];

    // ===== 气流折射：风扇 + 挡风板反射 + 对角风车 =====
    // 看似流体，实则是"激光反射"：风带 = 沿反射射线画的 Tube + 流动贴图 + 粒子
    const ROOM = new THREE.Vector3(45, 0, 8);   // 风殿中心（世界坐标）
    const WIND_Y = 1.4;                          // 风带高度
    const BOUNDS = 9.6;                          // 墙内侧（局部坐标）
    const FAN_LOCAL = new THREE.Vector3(-8.2, 0, -6);
    const FAN_DIR = new THREE.Vector3(1, 0, 0);  // 初始风向往东墙
    const MILL_LOCAL = new THREE.Vector3(8, 0, 6);
    const MILL_R = 1.05;
    const PANEL_W = 2.6, PANEL_H = 1.7;
    const PLACE_DIST = 2.6;                      // 插板距离玩家的距离
    const MAX_BOUNCE = 8;
    const holdPosition = new THREE.Vector3();
    const holdQuaternion = new THREE.Quaternion();
    const holdDirection = new THREE.Vector3();

    function currentHoldPose() {
      const hand = window.__XR_HAND && window.__XR_HAND.active ? window.__XR_HAND : null;
      if (hand) {
        return {
          position: hand.position,
          quaternion: hand.quaternion,
          hand: true
        };
      }
      camera.getWorldPosition(holdPosition);
      camera.getWorldQuaternion(holdQuaternion);
      return {
        position: holdPosition,
        quaternion: holdQuaternion,
        hand: false
      };
    }

    function flowTexture() {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 32;
      const g2 = c.getContext('2d');
      const grad = g2.createLinearGradient(0, 0, 128, 0);
      grad.addColorStop(0, 'rgba(255,255,255,0.0)');
      grad.addColorStop(0.45, 'rgba(255,255,255,0.75)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.55, 'rgba(255,255,255,0.75)');
      grad.addColorStop(1, 'rgba(255,255,255,0.0)');
      g2.fillStyle = grad;
      g2.fillRect(0, 0, 128, 32);
      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      return t;
    }

    // ---------- 2D 射线物理（局部 xz 平面） ----------
    function raySegment(p, d, a, b) {
      const ex = b.x - a.x, ez = b.z - a.z;
      const denom = d.x * ez - d.z * ex;
      if (Math.abs(denom) < 1e-6) return null;
      const t = ((a.x - p.x) * ez - (a.z - p.z) * ex) / denom;
      const u = ((a.x - p.x) * d.z - (a.z - p.z) * d.x) / denom;
      if (t > 0.05 && u >= 0 && u <= 1) return t;
      return null;
    }
    function rayCircle(p, d, c, r) {
      const ox = p.x - c.x, oz = p.z - c.z;
      const bq = ox * d.x + oz * d.z;
      const cq = ox * ox + oz * oz - r * r;
      const disc = bq * bq - cq;
      if (disc < 0) return null;
      const t = -bq - Math.sqrt(disc);
      return t > 0.05 ? t : null;
    }
    function rayBounds(p, d) {
      let best = 40;
      if (d.x > 1e-6) best = Math.min(best, (BOUNDS - p.x) / d.x);
      if (d.x < -1e-6) best = Math.min(best, (-BOUNDS - p.x) / d.x);
      if (d.z > 1e-6) best = Math.min(best, (BOUNDS - p.z) / d.z);
      if (d.z < -1e-6) best = Math.min(best, (-BOUNDS - p.z) / d.z);
      return best;
    }

    // ---------- 场景 ----------
    function build() {
      // 通道地台与外墙
      add(scene, new THREE.BoxGeometry(13, 0.4, 6), stone, 28.5, -0.2, 8);
      add(scene, new THREE.BoxGeometry(13, 1.2, 0.45), stoneDark, 28.5, 0.6, 5);
      add(scene, new THREE.BoxGeometry(13, 1.2, 0.45), stoneDark, 28.5, 0.6, 11);
      const g = new THREE.Group(); g.position.copy(ROOM); scene.add(g);
      add(g, new THREE.BoxGeometry(20, 0.4, 20), stone, 0, -0.2, 0);
      add(g, new THREE.BoxGeometry(20, 6, 0.6), stoneDark, 0, 3, 10);
      add(g, new THREE.BoxGeometry(20, 6, 0.6), stoneDark, 0, 3, -10);
      add(g, new THREE.BoxGeometry(0.6, 6, 20), stoneDark, 10, 3, 0);
      add(g, new THREE.BoxGeometry(20, 0.45, 20), stoneDark, 0, 6.2, 0);
      const light = new THREE.PointLight(0x6dffc0, 1.0, 30); light.position.set(0, 5, 0); g.add(light);

      // ---------- 大风扇（西北角，往东吹） ----------
      // Windturbine 模型（农用风车，叶轮整体不可分离）+ 程序叶片叠在轮毂前保持旋转感
      const fan = new THREE.Group();
      fan.position.set(FAN_LOCAL.x, 0, FAN_LOCAL.z);
      fan.rotation.y = 0; // 朝 +x
      g.add(fan);
      // 灰盒兜底
      const fanHub = add(fan, new THREE.CylinderGeometry(0.95, 1.1, 0.5, 18), iron, 0, 1.35, 0);
      fanHub.rotation.z = Math.PI / 2;
      const blades = new THREE.Group();
      blades.position.set(0.32, 2.3, 0);            // 模型叶轮轮毂位置（模型高 2.7 顶前侧）
      fan.add(blades);
      for (let i = 0; i < 3; i++) {
        const b = add(blades, new THREE.BoxGeometry(0.12, 1.5, 0.3), stoneWarm, 0, 0, 0);
        b.rotation.x = i * Math.PI * 2 / 3;
        b.position.set(0.12, Math.cos(i * Math.PI * 2 / 3) * 0.45, Math.sin(i * Math.PI * 2 / 3) * 0.45);
      }
      fanHub.userData.__editorTransient = true;
      blades.children.forEach(ch => { ch.userData.__editorTransient = true; });
      // 风车模型：叶轮朝 +x（yaw 90°），高 2.7
      LanternModels.place(fan, 'Windturbine', { dir: 'assets/models/',
        height: 2.7, yaw: Math.PI / 2, onDone() { fanHub.visible = false; }});
      windScene.fanBlades = blades;

      // ---------- 对角风车（东南角） ----------
      const mill = new THREE.Group();
      mill.position.set(MILL_LOCAL.x, 0, MILL_LOCAL.z);
      g.add(mill);
      add(mill, new THREE.CylinderGeometry(0.22, 0.34, 2.6, 10), stoneWarm, 0, 1.3, 0);
      const millRotor = new THREE.Group();
      millRotor.position.set(0, 2.7, 0.18);
      mill.add(millRotor);
      for (let i = 0; i < 4; i++) {
        const blade = add(millRotor, new THREE.BoxGeometry(0.5, 1.5, 0.08),
          new THREE.MeshStandardMaterial({ color: 0x9db8a8, roughness: 0.85 }), 0, 0, 0);
        blade.rotation.z = i * Math.PI / 2;
        blade.position.set(Math.sin(i * Math.PI / 2) * 0.7, Math.cos(i * Math.PI / 2) * 0.7, 0);
      }
      add(millRotor, new THREE.SphereGeometry(0.16, 10, 8), gold, 0, 0, 0.05);
      windScene.millRotor = millRotor;
      // 风车靶环：风带吹进来时会亮
      const target = new THREE.Mesh(new THREE.TorusGeometry(MILL_R, 0.05, 8, 32),
        new THREE.MeshBasicMaterial({ color: 0x6dffc0, transparent: true, opacity: 0.25,
          blending: THREE.AdditiveBlending, depthWrite: false }));
      target.rotation.x = Math.PI / 2;
      target.position.set(MILL_LOCAL.x, WIND_Y, MILL_LOCAL.z);
      g.add(target);
      windScene.millTarget = target;

      // ---------- 三块挡风板 ----------
      windScene.panels = [];
      const laySpots = [[-6, PANEL_H / 2 + 0.02, -3], [-6, PANEL_H / 2 + 0.02, 0], [-6, PANEL_H / 2 + 0.02, 3]];
      const panelMat = new THREE.MeshStandardMaterial({ color: 0x8fae9e, roughness: 0.8,
        metalness: 0.08 });
      const trimMat = new THREE.MeshStandardMaterial({ color: 0x4f8a72, roughness: 0.6,
        emissive: 0x1a4030, emissiveIntensity: 0.4 });
      for (let i = 0; i < 3; i++) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(PANEL_W, PANEL_H, 0.12), panelMat);
        mesh.position.set(ROOM.x + laySpots[i][0], laySpots[i][1], ROOM.z + laySpots[i][2]);
        mesh.rotation.y = 0.5;           // 竖立微侧，面向入口方向
        scene.add(mesh);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(PANEL_W, 0.14, 0.16), trimMat);
        trim.position.y = PANEL_H / 2 - 0.07;
        mesh.add(trim);
        const hit = new THREE.Mesh(new THREE.BoxGeometry(PANEL_W + 0.4, PANEL_H + 0.4, 0.7),
          new THREE.MeshBasicMaterial({ visible: false }));
        hit.userData = { kind: 'windPanel', index: i };
        mesh.add(hit);
        clickables.push(hit);
        // 底部插销装饰（立起时可见）
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.3, 8), iron);
        pin.position.y = -PANEL_H / 2 - 0.14;
        mesh.add(pin);
        windScene.panels.push({ mesh, hit, pin,
          home: new THREE.Vector3(ROOM.x + laySpots[i][0], laySpots[i][1], ROOM.z + laySpots[i][2]),
          homeYaw: 0.5,
          placed: false });
        // 地面发光标记环：让玩家一眼看到可拾取的挡风板
        const marker = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 28),
          new THREE.MeshBasicMaterial({ color: 0x6dffc0, transparent: true,
            opacity: 0.45, blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide, depthWrite: false }));
        marker.rotation.x = -Math.PI / 2;
        marker.position.set(ROOM.x + laySpots[i][0], 0.04, ROOM.z + laySpots[i][2]);
        scene.add(marker);
        windScene.panelMarkers.push(marker);
      }
      state.windTrial.placed = 0;

      // ---------- 风带渲染：一根 Tube + 流动贴图 + 粒子 ----------
      const tex = flowTexture();
      tex.repeat.set(12, 1);
      windScene.bandMat = new THREE.MeshBasicMaterial({ map: tex, color: 0xbfefe0,
        transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending });
      windScene.band = new THREE.Mesh(new THREE.BufferGeometry(), windScene.bandMat);
      windScene.band.frustumCulled = false;
      scene.add(windScene.band);
      windScene.bandCurve = null;
      windScene.bandSig = '';
      // 粒子
      const PN = 60;
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PN * 3), 3));
      windScene.particles = new THREE.Points(pGeo, new THREE.PointsMaterial({ color: 0xeaf6ff,
        size: 0.16, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending,
        depthWrite: false }));
      windScene.particles.frustumCulled = false;
      scene.add(windScene.particles);
      windScene.flowOffset = 0;

      // ---------- 风元素 ----------
      const element = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0),
        new THREE.MeshStandardMaterial({ color: 0x6dffc0, emissive: 0x6dffc0,
          emissiveIntensity: 0.6, roughness: 0.4 }));
      element.position.set(ROOM.x + MILL_LOCAL.x - 1.6, 2.9, ROOM.z + MILL_LOCAL.z - 1.6);  // 悬在风车朝房间中心一侧、抬高到显眼高度，避免被角落墙体挡住
      element.visible = false;
      scene.add(element);
      // 风元素晶体：crystal 模型染风之色（半透明二十面体作内层光核）
      LanternModels.place(element, 'crystal', { height: 1.2, y: -0.6, tint: {
        color: 0x6dffc0, emissive: 0x6dffc0, emissiveIntensity: 0.55
      }});
      const halo = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.045, 8, 36),
        new THREE.MeshBasicMaterial({ color: 0xa8ffe0, transparent: true, opacity: 0.8,
          blending: THREE.AdditiveBlending, depthWrite: false }));
      halo.rotation.x = Math.PI / 2;
      element.add(halo);
      const eHit = new THREE.Mesh(new THREE.SphereGeometry(1.4, 10, 8),
        new THREE.MeshBasicMaterial({ visible: false }));
      eHit.userData = { kind: 'windElement' };
      element.add(eHit);
      clickables.push(eHit);
      const elementLight = new THREE.PointLight(0x6dffc0, 0, 14, 2);
      element.add(elementLight);
      windScene.element = element;
      windScene.elementHalo = halo;
      windScene.elementHit = eHit;
      windScene.elementLight = elementLight;

      // 调试：&wind=1 自动插好两块板把风折射到风车（验证反射与通关判定）
      if (new URLSearchParams(location.search).get('wind')) {
        setTimeout(() => {
          const setup = (idx, x, z, yaw) => {
            const pn = windScene.panels[idx];
            pn.mesh.position.set(ROOM.x + x, 1.0, ROOM.z + z);
            pn.mesh.rotation.set(0, yaw, 0);
            pn.placed = true;
            pn.segA = { x: x + Math.cos(yaw) * PANEL_W / 2, z: z - Math.sin(yaw) * PANEL_W / 2 };
            pn.segB = { x: x - Math.cos(yaw) * PANEL_W / 2, z: z + Math.sin(yaw) * PANEL_W / 2 };
          };
          setup(0, 0, -6, -0.7854);   // 把 +x 风折射成 +z
          // wind2=1：只放一块板；wind3=1：第二块板不命中风车；默认：完整通关路线
          const mode = new URLSearchParams(location.search).get('wind2') ? 1
            : new URLSearchParams(location.search).get('wind3') ? 2 : 0;
          if (mode === 1) return;
          if (mode === 2) setup(1, 0, 2, -1.35);
          else setup(1, 0, 2, -1.017);
          state.windTrial.carrying = -1;
          state.windTrial.placed = windScene.panels.filter(p => p.placed).length;
        }, 800);
        if (new URLSearchParams(location.search).get('windt')) setInterval(() => {
          document.title = 'placed=' + state.windTrial.placed +
            ' hit=' + state.windTrial.cageOpen;
        }, 500);
      }
    }

    // ---------- 挡风板交互 ----------
    function clickPanel(index) {
      const wt = state.windTrial;
      if (wt.cageOpen) { toast('风已抵达风车'); return; }
      if (wt.carrying >= 0) return;
      const pn = windScene.panels[index];
      // 拿起（无论平放还是已插好）
      wt.carrying = index;
      pn.placed = false;
      pn.mesh.rotation.set(0, 0, 0);
      wt.placed = windScene.panels.filter(p => p.placed).length;
      toast(window.__VR_ACTIVE
        ? '拿起了挡风板，按扳机把它插进地面（板面朝向你）'
        : '拿起了挡风板，单击把它插进地面（板面朝向你）');
      updateHUD();
    }

    function placeCarried() {
      const wt = state.windTrial;
      if (wt.carrying < 0) return;
      const pn = windScene.panels[wt.carrying];
      const pose = currentHoldPose();
      const dir = holdDirection.set(0, 0, -1).applyQuaternion(pose.quaternion);
      dir.y = 0;
      if (dir.lengthSq() < 1e-4) dir.set(1, 0, 0);
      dir.normalize();
      // 局部坐标落点
      let lx = pose.position.x + dir.x * PLACE_DIST - ROOM.x;
      let lz = pose.position.z + dir.z * PLACE_DIST - ROOM.z;
      lx = THREE.MathUtils.clamp(lx, -BOUNDS + 1.4, BOUNDS - 1.4);
      lz = THREE.MathUtils.clamp(lz, -BOUNDS + 1.4, BOUNDS - 1.4);
      // 不许贴着风扇 / 风车
      const dFan = Math.hypot(lx - FAN_LOCAL.x, lz - FAN_LOCAL.z);
      const dMill = Math.hypot(lx - MILL_LOCAL.x, lz - MILL_LOCAL.z);
      if (dMill < MILL_R + 1.0) { toast('离风车太近了，往前一点再插'); return; }
      if (dFan < 2.2) { toast('离风扇太近了'); return; }
      const yaw = Math.atan2(dir.x, dir.z);  // 板面法线朝向玩家
      pn.mesh.position.set(ROOM.x + lx, 1.0, ROOM.z + lz);
      pn.mesh.rotation.set(0, yaw, 0);
      pn.placed = true;
      pn.segA = { x: lx + Math.cos(yaw) * PANEL_W / 2, z: lz - Math.sin(yaw) * PANEL_W / 2 };
      pn.segB = { x: lx - Math.cos(yaw) * PANEL_W / 2, z: lz + Math.sin(yaw) * PANEL_W / 2 };
      wt.carrying = -1;
      wt.placed = windScene.panels.filter(p => p.placed).length;
      burst(new THREE.Vector3(ROOM.x + lx, 0.6, ROOM.z + lz), 0x6dffc0, 10);
      toast('挡风板插好了，看看风带怎么拐弯');
      updateHUD();
    }

    function dropCarried() {
      const wt = state.windTrial;
      if (wt.carrying < 0) return;
      const pn = windScene.panels[wt.carrying];
      pn.mesh.position.copy(pn.home);
      pn.mesh.rotation.set(0, pn.homeYaw, 0);
      pn.placed = false;
      wt.carrying = -1;
      wt.placed = windScene.panels.filter(p => p.placed).length;
      toast('挡风板放回了原处');
      updateHUD();
    }

    // ---------- 风带路径（每帧计算，Tube 只在路径变化时重建） ----------
    function computePath() {
      const wt = state.windTrial;
      let p = { x: FAN_LOCAL.x + 0.9, z: FAN_LOCAL.z };
      let d = { x: FAN_DIR.x, z: FAN_DIR.z };
      const pts = [new THREE.Vector3(p.x, 0, p.z)];
      let hitMill = false;
      for (let i = 0; i < MAX_BOUNCE; i++) {
        let bestT = Infinity, bestPanel = -1;
        const millT = rayCircle(p, d, MILL_LOCAL, MILL_R);
        const wallT = rayBounds(p, d);
        windScene.panels.forEach((pn, idx) => {
          if (!pn.placed) return;
          const t = raySegment(p, d, pn.segA, pn.segB);
          if (t !== null && t < bestT) { bestT = t; bestPanel = idx; }
        });
        if (millT !== null && millT < bestT && millT < wallT) {
          pts.push(new THREE.Vector3(p.x + d.x * millT, 0, p.z + d.z * millT));
          hitMill = true;
          break;
        }
        if (bestPanel >= 0 && bestT < wallT) {
          const hp = new THREE.Vector3(p.x + d.x * bestT, 0, p.z + d.z * bestT);
          pts.push(hp);
          const pn = windScene.panels[bestPanel];
          // 板面法线（局部 xz）：垂直于板段
          let nx = pn.segB.z - pn.segA.z, nz = -(pn.segB.x - pn.segA.x);
          const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
          const dn = d.x * nx + d.z * nz;
          d = { x: d.x - 2 * dn * nx, z: d.z - 2 * dn * nz };
          p = { x: hp.x + d.x * 0.02, z: hp.z + d.z * 0.02 };
        } else {
          pts.push(new THREE.Vector3(p.x + d.x * wallT, 0, p.z + d.z * wallT));
          break;
        }
      }
      return { pts, hitMill };
    }

    function rebuildBand(pts) {
      const wpts = pts.map((p, i) => new THREE.Vector3(
        ROOM.x + p.x, WIND_Y + Math.sin(i * 1.7) * 0.06, ROOM.z + p.z));
      const curve = new THREE.CatmullRomCurve3(wpts);
      if (windScene.band.geometry) windScene.band.geometry.dispose();
      windScene.band.geometry = new THREE.TubeGeometry(curve, 40, 0.22, 8, false);
      windScene.band.geometry.computeBoundingSphere();
      windScene.bandCurve = curve;
    }

    function solve() {
      const wt = state.windTrial;
      if (wt.cageOpen) return;
      const skip = new URLSearchParams(location.search); // 调试隔离开关
      if (skip.get('windb')) return;                     // 只验证路径计算本身
      wt.cageOpen = true;
      if (!skip.get('winde')) {
        windScene.element.visible = true;
        windScene.elementLight.intensity = 2.0;
      }
      if (!skip.get('windp')) {
        const wp = new THREE.Vector3(MILL_LOCAL.x, WIND_Y, MILL_LOCAL.z).add(ROOM);
        burst(wp, 0x6dffc0, 30);
      }
      if (!skip.get('windh')) {
        toast('风车转起来了！风元素显现');
        updateHUD();
      }
    }

    function update(dt, t) {
      const wt = state.windTrial;
      windScene.fanBlades.rotation.x += dt * 7;
      windScene.millTarget.material.opacity = wt.cageOpen ? 0.8 :
        0.18 + Math.sin(t * 2.2) * 0.08;

      // 拿在手里的挡风板悬浮在准星前方
      windScene.panels.forEach((pn, i) => {
        const mk = windScene.panelMarkers[i];
        if (mk) {
          mk.visible = !pn.placed && wt.carrying !== i;
          mk.material.opacity = 0.3 + Math.sin(t * 2.4 + i * 1.1) * 0.15;
        }
      });
      if (wt.carrying >= 0) {
        const pn = windScene.panels[wt.carrying];
        const pose = currentHoldPose();
        const dir = holdDirection.set(0, 0, -1).applyQuaternion(pose.quaternion);
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(pose.quaternion);
        pn.mesh.position.copy(pose.position)
          .addScaledVector(dir, pose.hand ? 0.18 : 2.0)
          .addScaledVector(right, pose.hand ? 0.08 : 0.5);
        pn.mesh.position.y = Math.max(0.9, pose.position.y - (pose.hand ? 0.05 : 0.35));
        const yaw = Math.atan2(dir.x, dir.z);
        pn.mesh.rotation.set(0, yaw, 0);
      }

      // 风带路径 + 表现
      const { pts, hitMill } = computePath();
      if (hitMill) solve();
      const sig = pts.map(p => p.x.toFixed(2) + ',' + p.z.toFixed(2)).join('|');
      if (sig !== windScene.bandSig) {
        windScene.bandSig = sig;
        rebuildBand(pts);
      }
      windScene.bandMat.map.offset.x -= dt * 1.4;   // 流动感
      windScene.bandMat.opacity = 0.34 + Math.sin(t * 5) * 0.06;
      // 粒子沿曲线飘
      if (windScene.bandCurve) {
        const attr = windScene.particles.geometry.attributes.position;
        windScene.flowOffset = (windScene.flowOffset + dt * 0.12) % 1;
        const n = attr.count;
        for (let i = 0; i < n; i++) {
          const u = (i / n + windScene.flowOffset) % 1;
          const v = windScene.bandCurve.getPointAt(u);
          attr.setXYZ(i, v.x, v.y + Math.sin(t * 3 + i) * 0.05, v.z);
        }
        attr.needsUpdate = true;
      }

      // 风车与元素
      windScene.millRotor.rotation.z += dt * (wt.cageOpen ? 6 : 0.4);
      if (wt.cageOpen && !wt.elementTaken) {
        windScene.element.rotation.y += dt * 0.9;
        windScene.element.position.y = 2.9 + Math.sin(t * 1.6) * 0.08;
        windScene.elementHalo.rotation.z += dt * 1.2;
      }
      if (wt.elementTaken) {
        windScene.element.visible = false;
        windScene.elementHit.visible = false;
      }
    }

    function takeElement() {
      const wt = state.windTrial;
      if (!wt.cageOpen) { toast('风还没吹到风车！'); return; }
      if (wt.elementTaken) return;
      if (state.carrying) { toast('请先放下手中物品'); return; }
      wt.elementTaken = true;
      windScene.element.visible = false;
      windScene.elementHit.visible = false;
      windScene.elementLight.intensity = 0;
      state.carrying = 'wind';
      ctx.heldOrb.visible = true;
      ctx.heldOrb.material.color.setHex(0x6dffc0);
      ctx.heldLight.color.setHex(0x6dffc0);
      toast('取回风元素，返回广场的风之灯');
      updateHUD();
    }

    return {
      scene: windScene, colliders, build, update,
      clickPanel, placeCarried, dropCarried, takeElement, setStage: () => {}
    };
  }
  global.LanternTrials = global.LanternTrials || {};
  global.LanternTrials.wind = { create };
})(window);
