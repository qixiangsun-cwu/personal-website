(function (global) {
  function create(ctx) {
    const { THREE, scene, camera, state, clickables, add, stone, stoneDark, makeTextTexture,
      burst, toast, updateHUD } = ctx;
    const thunderScene = {};
    const colliders = [];
    const structuralObjects = [];

    // ===== 拉扯电网：四颗悬浮金属球 + 红色漏电区 =====
    const ROOM = new THREE.Vector3(-45, 0, 8);   // 雷殿中心（世界坐标）
    const TIP_PLANE_Y = 2.8;                      // 闪电链末端所在的水平面（与球同高）
    const REACH_LIMIT = 26;                       // 闪电链最大牵引距离
    const TOUCH_DIST = 1.2;                       // 触到下一颗球的判定距离
    const FAIL_MARGIN = 0.3;                      // 漏电区判定富余量
    const TRAIL_STEP = 0.3;                       // 轨迹采样间距
    const TRAIL_MAX = 110;                        // 轨迹点上限（超长 = 能量耗尽）

    // 节点（房间局部坐标）
    const ORBS = [
      { p: new THREE.Vector3(-6, 2.4, -3) },   // A
      { p: new THREE.Vector3(4.5, 2.6, -4.5) },// B
      { p: new THREE.Vector3(5.5, 3.0, 4.5) }, // C
      { p: new THREE.Vector3(-4.5, 2.8, 5.5) } // D
    ];
    // 漏电区：都卡在两球连线的直线路径上，必须绕行
    const ZONES = [
      { p: new THREE.Vector3(-0.5, 2.5, -4.0), r: 1.5 }, // A-B 之间
      { p: new THREE.Vector3(5.8, 2.8, 0), r: 1.5 },     // B-C 之间
      { p: new THREE.Vector3(0.5, 2.9, 5.0), r: 1.5 },   // C-D 之间
      { p: new THREE.Vector3(-0.5, 2.7, 0.5), r: 1.3 }   // 网心
    ];

    const orbMat = new THREE.MeshStandardMaterial({ color: 0x9aa2b8, roughness: 0.3,
      metalness: 0.85, emissive: 0xb08cff, emissiveIntensity: 0.15 });
    const zoneMatProto = () => new THREE.MeshBasicMaterial({ color: 0xe02020,
      transparent: true, opacity: 0.3, depthWrite: false });

    function lockVisibility(root) {
      if (!root) return root;
      root.userData.__editorLockedVisible = true;
      root.userData.__editorLockedTransform = true;
      root.traverse(o => {
        if (o !== root) {
          o.userData.__editorLockedVisible = true;
          o.userData.__editorLockedTransform = true;
        }
      });
      return root;
    }

    function protectStructure(obj, parent, name) {
      if (name) obj.name = name;
      lockVisibility(obj);
      structuralObjects.push({
        obj,
        parent,
        position: obj.position.clone(),
        rotation: obj.rotation.clone(),
        scale: obj.scale.clone()
      });
      return obj;
    }

    function makeLine(maxPts, color, opacity) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(maxPts * 3), 3));
      geo.setDrawRange(0, 0);
      const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity,
        blending: THREE.AdditiveBlending, depthWrite: false });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      scene.add(line);
      return line;
    }

    function setLinePoints(line, pts, jitter) {
      const attr = line.geometry.attributes.position;
      let n = 0;
      for (let i = 0; i < pts.length && n < attr.count; i++) {
        const p = pts[i];
        if (!p) continue;                       // 容错：tip 尚未生成本帧先画已有轨迹
        const j = jitter || 0;
        attr.setXYZ(n, p.x + (Math.random() - 0.5) * j,
          p.y + (Math.random() - 0.5) * j, p.z + (Math.random() - 0.5) * j);
        n++;
      }
      attr.needsUpdate = true;
      line.geometry.setDrawRange(0, n);
    }

    // 点到线段的最短距离
    function segDist(a, b, p) {
      const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
      const lenSq = abx * abx + aby * aby + abz * abz;
      let t = lenSq > 0 ? ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / lenSq : 0;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t), p.z - (a.z + abz * t));
    }

    function build() {
      // 通道地台与外墙（保留原有入口）
      protectStructure(
        add(scene, new THREE.BoxGeometry(13, 0.4, 6), stone, -28.5, -0.2, 8),
        scene, 'ThunderCorridorFloor');
      protectStructure(
        add(scene, new THREE.BoxGeometry(13, 1.2, 0.45), stoneDark, -28.5, 0.6, 5),
        scene, 'ThunderCorridorWallNorth');
      protectStructure(
        add(scene, new THREE.BoxGeometry(13, 1.2, 0.45), stoneDark, -28.5, 0.6, 11),
        scene, 'ThunderCorridorWallSouth');
      const g = new THREE.Group();
      g.name = 'ThunderTemple';
      g.position.copy(ROOM);
      scene.add(g);
      protectStructure(
        add(g, new THREE.BoxGeometry(20, 0.4, 20), stone, 0, -0.2, 0),
        g, 'ThunderRoomFloor');
      protectStructure(
        add(g, new THREE.BoxGeometry(20, 6, 0.6), stoneDark, 0, 3, 10),
        g, 'ThunderRoomWallSouth');
      protectStructure(
        add(g, new THREE.BoxGeometry(20, 6, 0.6), stoneDark, 0, 3, -10),
        g, 'ThunderRoomWallNorth');
      protectStructure(
        add(g, new THREE.BoxGeometry(0.6, 6, 20), stoneDark, -10, 3, 0),
        g, 'ThunderRoomWallWest');
      protectStructure(
        add(g, new THREE.BoxGeometry(20, 0.45, 20), stoneDark, 0, 6.2, 0),
        g, 'ThunderRoomCeiling');
      const light = new THREE.PointLight(0xb08cff, 1.0, 30); light.position.set(0, 5, 0); g.add(light);
      protectStructure(g, scene, 'ThunderTemple');

      // 四颗悬浮金属球（世界坐标摆放，方便闪电链直接用世界坐标计算）
      thunderScene.orbMeshes = [];
      ORBS.forEach((o, i) => {
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.45, 20, 16), orbMat.clone());
        mesh.name = 'ThunderOrb_' + String.fromCharCode(65 + i);
        mesh.position.copy(o.p).add(ROOM);
        scene.add(mesh);
        // 锚点金环 / 目标光环（之后按状态切换）
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.045, 8, 28),
          new THREE.MeshBasicMaterial({ color: 0xd8b25a, transparent: true, opacity: 0,
            blending: THREE.AdditiveBlending, depthWrite: false }));
        ring.rotation.x = Math.PI / 2;
        mesh.add(ring);
        const halo = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.05, 8, 28),
          new THREE.MeshBasicMaterial({ color: 0xb08cff, transparent: true, opacity: 0,
            blending: THREE.AdditiveBlending, depthWrite: false }));
        halo.rotation.x = Math.PI / 2;
        mesh.add(halo);
        // 命中区
        const hit = new THREE.Mesh(new THREE.SphereGeometry(1.55, 12, 10),
          new THREE.MeshBasicMaterial({ visible: false }));
        hit.userData = { kind: 'thunderOrb', index: i };
        mesh.add(hit);
        clickables.push(hit);
        protectStructure(mesh, scene, mesh.name);
        thunderScene.orbMeshes.push({ mesh, ring, halo, baseY: mesh.position.y });
      });

      // 当前可拉扯节点的醒目标识：金色光柱 + 圆环 + 按住提示
      const anchorMarker = new THREE.Group();
      anchorMarker.visible = false;
      scene.add(anchorMarker);
      const anchorRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.05, 0.075, 8, 40),
        new THREE.MeshBasicMaterial({
          color: 0xffd36a, transparent: true, opacity: 0.9,
          blending: THREE.AdditiveBlending, depthWrite: false
        })
      );
      anchorRing.rotation.x = Math.PI / 2;
      anchorMarker.add(anchorRing);
      const anchorBeam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.18, 3.2, 8, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffc95c, transparent: true, opacity: 0.24,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
        })
      );
      anchorBeam.position.y = 1.55;
      anchorMarker.add(anchorBeam);
      const anchorLabel = new THREE.Sprite(new THREE.SpriteMaterial({
        map: makeTextTexture('按住左键牵引', '#ffe1a0', 420, 90, 30),
        transparent: true,
        depthWrite: false
      }));
      anchorLabel.position.y = 3.15;
      anchorLabel.scale.set(2.8, 0.6, 1);
      anchorMarker.add(anchorLabel);
      thunderScene.anchorMarker = anchorMarker;
      thunderScene.anchorRing = anchorRing;
      thunderScene.anchorBeam = anchorBeam;

      // 红色漏电区
      thunderScene.zoneMeshes = [];
      ZONES.forEach((z, index) => {
        const grp = new THREE.Group();
        grp.name = 'ThunderDangerZone_' + String.fromCharCode(65 + index);
        grp.userData.__editorGroup = true;
        grp.position.copy(z.p).add(ROOM);
        const shell = new THREE.Mesh(new THREE.SphereGeometry(z.r, 22, 16), zoneMatProto());
        const core = new THREE.Mesh(new THREE.SphereGeometry(z.r * 0.42, 14, 10),
          new THREE.MeshBasicMaterial({ color: 0xb01010, transparent: true, opacity: 0.6,
            depthWrite: false }));
        const cage = new THREE.Mesh(new THREE.IcosahedronGeometry(z.r * 1.08, 1),
          new THREE.MeshBasicMaterial({ color: 0xff4030, transparent: true, opacity: 0.22,
            wireframe: true, depthWrite: false }));
        grp.add(shell, core, cage);
        scene.add(grp);
        protectStructure(grp, scene, grp.name);
        thunderScene.zoneMeshes.push({ grp, shell, core, cage, r: z.r, flash: 0 });
      });

      // 闪电链渲染：当前轨迹（平滑 + 抖动两根）+ 已固定的链段
      thunderScene.activeLine = makeLine(TRAIL_MAX + 2, 0xc9a8ff, 0.95);
      thunderScene.activeJitter = makeLine(TRAIL_MAX + 2, 0x8a5cff, 0.55);
      thunderScene.fixedLines = [];

      // 雷元素：电网闭合后在网中央诞生
      const element = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0),
        new THREE.MeshStandardMaterial({ color: 0xb08cff, emissive: 0xb08cff, emissiveIntensity: 0.6, roughness: 0.4 }));
      const centroid = new THREE.Vector3();
      ORBS.forEach(o => centroid.add(o.p));
      centroid.divideScalar(ORBS.length);
      element.position.copy(centroid).add(ROOM);
      element.visible = false;
      scene.add(element);
      // 雷元素晶体：crystal 模型染雷之色（半透明二十面体作内层光核）
      LanternModels.place(element, 'crystal', { height: 1.2, y: -0.6, tint: {
        color: 0xb08cff, emissive: 0xb08cff, emissiveIntensity: 0.55
      }});
      const halo = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.045, 8, 36),
        new THREE.MeshBasicMaterial({ color: 0xd0b0ff, transparent: true, opacity: 0.8,
          blending: THREE.AdditiveBlending, depthWrite: false }));
      halo.rotation.x = Math.PI / 2;
      element.add(halo);
      const eHit = new THREE.Mesh(new THREE.SphereGeometry(1.4, 10, 8),
        new THREE.MeshBasicMaterial({ visible: false }));
      eHit.userData = { kind: 'thunderElement' };
      element.add(eHit);
      clickables.push(eHit);
      const elementLight = new THREE.PointLight(0xb08cff, 0, 14, 2);
      element.add(elementLight);
      thunderScene.element = element;
      thunderScene.elementHalo = halo;
      thunderScene.elementHit = eHit;
      thunderScene.elementLight = elementLight;
      thunderScene.netCenter = centroid.clone().add(ROOM);

      // 调试：&pull=1 自动沿安全路线拉完全部链段（验证电网闭合与元素生成）
      if (new URLSearchParams(location.search).get('pull')) {
        const safePaths = [
          [[-6, -7.5], [4.5, -7.5]],   // A→B 北绕
          [[8.2, -4.5], [8.2, 4.5]],   // B→C 东绕
          [[5.5, 7.5], [-4.5, 7.5]]    // C→D 南绕
        ];
        const toWorld = (x, z) => new THREE.Vector3(ROOM.x + x, TIP_PLANE_Y, ROOM.z + z);
        const pullNext = () => {
          const tt = state.thunderTrial;
          if (tt.coverOpen || tt.chainsDone >= ORBS.length - 1) return;
          const raw = [ORBS[tt.chainsDone].p.clone(), ...safePaths[tt.chainsDone], ORBS[tt.chainsDone + 1].p.clone()];
          const pts = [];
          for (let s = 0; s < raw.length - 1; s++) {
            const a = new THREE.Vector3(raw[s][0] ?? raw[s].x, raw[s][1] ?? raw[s].y, raw[s][2] ?? raw[s].z);
            const b = new THREE.Vector3(raw[s + 1][0] ?? raw[s + 1].x, raw[s + 1][1] ?? raw[s + 1].y, raw[s + 1][2] ?? raw[s + 1].z);
            const n = Math.max(1, Math.ceil(a.distanceTo(b) / TRAIL_STEP));
            for (let k = 0; k < n; k++) pts.push(toWorld(a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n));
          }
          thunderScene.trail = pts.slice(0, TRAIL_MAX);
          chainLock();
          setTimeout(pullNext, 400);
        };
        setTimeout(pullNext, 800);
        setInterval(() => {
          document.title = 'chains=' + state.thunderTrial.chainsDone +
            ' closed=' + state.thunderTrial.coverOpen;
        }, 500);
      }
    }

    function ensureStructure() {
      for (const record of structuralObjects) {
        const obj = record.obj;
        if (!obj) continue;
        if (obj.parent !== record.parent) record.parent.add(obj);
        obj.visible = true;
        obj.position.copy(record.position);
        obj.rotation.copy(record.rotation);
        obj.scale.copy(record.scale);
      }
    }

    // ---------- 运行状态 ----------
    thunderScene.grabbing = false;
    thunderScene.trail = [];      // 世界坐标点
    thunderScene.tip = null;      // 当前链末端
    const ray = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TIP_PLANE_Y);
    const tmpTip = new THREE.Vector3();

    function startChain(index) {
      const tt = state.thunderTrial;
      if (tt.coverOpen || tt.grabbing) return false;
      if (tt.chainsDone < 0 || tt.chainsDone >= ORBS.length) return false;
      if (index !== tt.chainsDone) {
        // 按住任意球都从当前发光节点出链，避免因误点目标球而完全没有反馈。
        index = tt.chainsDone;
      toast(window.__VR_ACTIVE
        ? '从当前发光节点拉出闪电链，手柄射线就是链端'
        : '从当前发光节点拉出闪电链，准星就是链端');
      }
      tt.grabbing = true;
      thunderScene.grabbing = true;
      const start = orbWorld(index);
      thunderScene.trail = [start.clone()];
      thunderScene.chainStart = start.clone();
      thunderScene.chainStartedAt = performance.now();
      thunderScene.chainMoved = false;
      const towardCamera = camera.position.clone().sub(start);
      towardCamera.y = 0;
      if (towardCamera.lengthSq() < 0.01) towardCamera.set(0, 0, 1);
      towardCamera.normalize().multiplyScalar(1.1);
      thunderScene.tip = start.clone().add(towardCamera);
      toast('闪电链拉出来了，按住不放，避开红色漏电区');
      updateHUD();
      return true;
    }

    function releaseChain() {
      const tt = state.thunderTrial;
      if (!thunderScene.grabbing) return;
      thunderScene.grabbing = false;
      tt.grabbing = false;
      thunderScene.trail = [];
      thunderScene.tip = null;
      thunderScene.chainStart = null;
      thunderScene.chainMoved = false;
      thunderScene.vrRay = null;
      toast('松手了，闪电链断开，回到当前节点重新拉');
      updateHUD();
    }

    function setVRRay(origin, direction) {
      if (!origin || !direction) {
        thunderScene.vrRay = null;
        return;
      }
      thunderScene.vrRay = {
        origin: origin.clone(),
        direction: direction.clone().normalize()
      };
    }

    function orbWorld(i) { return thunderScene.orbMeshes[i].mesh.position.clone(); }

    function chainFail(tip) {
      const tt = state.thunderTrial;
      tt.failFlash = 1;
      tt.grabbing = false;
      thunderScene.grabbing = false;
      thunderScene.trail = [];
      thunderScene.tip = null;
      thunderScene.chainStart = null;
      thunderScene.chainMoved = false;
      burst(tip || thunderScene.netCenter, 0xff5040, 18);
      toast('闪电碰到漏电区，链条断开！回到当前节点重新拉');
      updateHUD();
    }

    function chainLock() {
      const tt = state.thunderTrial;
      const next = tt.chainsDone + 1;
      const pts = thunderScene.trail.concat([orbWorld(next)]);
      thunderScene.fixedLines.push(makeLine(pts.length, 0xd0b0ff, 0.95));
      setLinePoints(thunderScene.fixedLines[thunderScene.fixedLines.length - 1], pts, 0);
      tt.chainsDone = next;
      thunderScene.grabbing = false;
      tt.grabbing = false;
      thunderScene.trail = [];
      thunderScene.tip = null;
      thunderScene.chainStart = null;
      thunderScene.chainMoved = false;
      thunderScene.vrRay = null;
      burst(orbWorld(next), 0xb08cff, 16);
      if (tt.chainsDone >= ORBS.length - 1) {
        // 闭合：最后一段 D -> A
        const close = [orbWorld(ORBS.length - 1), orbWorld(0)];
        thunderScene.fixedLines.push(makeLine(2, 0xd0b0ff, 0.95));
        setLinePoints(thunderScene.fixedLines[thunderScene.fixedLines.length - 1], close, 0);
        tt.coverOpen = true;
        thunderScene.element.visible = true;
        if (!thunderScene.elementLight.userData.__editorLockedLight) {
          thunderScene.elementLight.intensity = 2.0;
        }
        burst(thunderScene.netCenter, 0xd0b0ff, 40);
        toast('电网闭合！雷元素在网中央诞生');
      } else {
        toast(`第 ${tt.chainsDone} 段连通！按住下一颗球继续`);
      }
      updateHUD();
    }

    function update(dt, t) {
      const tt = state.thunderTrial;
      ensureStructure();

      // 闪电链末端跟随准星（视线与球高度水平面的交点）
      if (thunderScene.grabbing) {
        if (thunderScene.vrRay) {
          ray.set(thunderScene.vrRay.origin, thunderScene.vrRay.direction);
        } else {
          ray.setFromCamera({ x: 0, y: 0 }, camera);
        }
        ray.far = 60;
        const hitOk = ray.ray.intersectPlane(plane, tmpTip);
        const dist = hitOk ? camera.position.distanceTo(tmpTip) : Infinity;
        if (hitOk && dist < REACH_LIMIT) {
          if (!thunderScene.tip) thunderScene.tip = thunderScene.trail[0].clone();
          const last = thunderScene.trail[thunderScene.trail.length - 1];          // 漏电检测：最新这一小段轨迹 + 链末端
          let failed = false;
          for (const z of ZONES) {
            const zw = z.p.clone().add(ROOM);
            if (segDist(last, tmpTip, zw) < z.r + FAIL_MARGIN) { failed = true; break; }
          }
          if (failed) {
            chainFail(tmpTip.clone());
          } else {
            thunderScene.tip.copy(tmpTip);
            if (thunderScene.tip.distanceTo(last) > TRAIL_STEP) {
              thunderScene.trail.push(thunderScene.tip.clone());
              if (thunderScene.trail.length > TRAIL_MAX) {
                toast('闪电链太长，能量耗尽');
                chainFail(thunderScene.tip.clone());
              }
            }
            if (thunderScene.chainStart && thunderScene.trail.length >= 3 &&
              thunderScene.tip.distanceTo(thunderScene.chainStart) > 1.3) {
              thunderScene.chainMoved = true;
            }
            // 必须先真正拖出链段，再允许吸附下一颗球，避免按下瞬间自动连通。
            if (thunderScene.chainMoved &&
              performance.now() - thunderScene.chainStartedAt > 220 &&
              tt.chainsDone + 1 < ORBS.length &&
              thunderScene.tip.distanceTo(orbWorld(tt.chainsDone + 1)) < TOUCH_DIST) {
              chainLock();
            }
          }
        } else {
          // 准星没落在可达平面上（抬太高/太远）：链末端缩回最后一个轨迹点，不延伸也不报错
          if (!thunderScene.tip) thunderScene.tip = thunderScene.trail[0].clone();
          else thunderScene.tip.copy(thunderScene.trail[thunderScene.trail.length - 1]);
        }
      }

      // 闪电链表现
      if (thunderScene.grabbing && thunderScene.trail.length) {
        const pts = thunderScene.trail.concat([thunderScene.tip]);
        setLinePoints(thunderScene.activeLine, pts, 0);
        setLinePoints(thunderScene.activeJitter, pts, 0.14);
        thunderScene.activeLine.material.opacity = 0.85 + Math.sin(t * 30) * 0.1;
      } else {
        thunderScene.activeLine.geometry.setDrawRange(0, 0);
        thunderScene.activeJitter.geometry.setDrawRange(0, 0);
      }
      // 已固定的链段微微呼吸
      thunderScene.fixedLines.forEach((ln, i) => {
        ln.material.opacity = 0.75 + Math.sin(t * 2.4 + i * 1.7) * 0.15;
      });

      // 金属球状态
      thunderScene.orbMeshes.forEach((o, i) => {
        o.mesh.position.y = o.baseY + Math.sin(t * 1.3 + i * 1.9) * 0.08;
        o.mesh.rotation.y += dt * 0.6;
        const isAnchor = !tt.coverOpen && i === tt.chainsDone;
        const isTarget = !tt.coverOpen && i === tt.chainsDone + 1;
        o.ring.material.opacity = isAnchor ? 0.5 + Math.sin(t * 3) * 0.2 : 0;
        o.ring.rotation.z += dt * 1.4;
        o.halo.material.opacity = isTarget ? 0.45 + Math.sin(t * 4) * 0.25 : 0;
        o.halo.rotation.z -= dt * 2;
        o.mesh.material.emissiveIntensity = (isAnchor || isTarget) ? 0.5 : 0.15;
      });

      const activeOrb = thunderScene.orbMeshes[tt.chainsDone];
      thunderScene.anchorMarker.visible = !!activeOrb && !tt.coverOpen;
      if (activeOrb && !tt.coverOpen) {
        thunderScene.anchorMarker.position.copy(activeOrb.mesh.position);
        thunderScene.anchorRing.rotation.z += dt * 1.8;
        const pulse = 1 + Math.sin(t * 4.5) * 0.09;
        thunderScene.anchorRing.scale.setScalar(pulse);
        thunderScene.anchorBeam.material.opacity =
          0.18 + Math.sin(t * 3.8) * 0.07;
      }

      // 漏电区脉动与受击闪白；电网闭合后整体渐隐消散（约 2.2 秒，不突兀）
      tt.failFlash = Math.max(0, tt.failFlash - dt * 1.8);
      const fadeRaw = tt.coverOpen
        ? Math.min(1, (thunderScene.zoneFade = (thunderScene.zoneFade || 0) + dt / 2.2)) : 0;
      const fade = fadeRaw * fadeRaw * (3 - 2 * fadeRaw);   // smoothstep 缓动
      thunderScene.zoneMeshes.forEach((z, i) => {
        const vis = 1 - fade;
        if (vis <= 0.001) { z.grp.visible = false; return; }
        z.grp.visible = true;
        const pulse = 0.22 + Math.sin(t * 3 + i * 2.1) * 0.07 + tt.failFlash * 0.5;
        z.shell.material.opacity = pulse * vis;
        z.core.material.opacity = (0.45 + Math.sin(t * 7 + i) * 0.15 + tt.failFlash * 0.5) * vis;
        z.cage.material.opacity = 0.22 * vis;
        z.cage.rotation.y += dt * 0.8;
        z.cage.rotation.x += dt * 0.3;
        z.grp.scale.setScalar(1 + Math.sin(t * 2.6 + i) * 0.03 + tt.failFlash * 0.12);
      });

      // 元素悬浮
      if (tt.coverOpen && !tt.elementTaken) {
        const e = thunderScene.element;
        e.rotation.y += dt * 0.9;
        e.position.y = thunderScene.netCenter.y + Math.sin(t * 1.6) * 0.1;
        thunderScene.elementHalo.rotation.z += dt * 1.2;
      }
      if (tt.elementTaken) {
        thunderScene.element.visible = false;
        thunderScene.elementHit.visible = false;
      }
    }

    function takeElement() {
      const tt = state.thunderTrial;
      if (!tt.coverOpen) { toast('电网尚未闭合'); return; }
      if (tt.elementTaken) return;
      if (state.carrying) { toast('请先放下手中物品'); return; }
      tt.elementTaken = true;
      thunderScene.element.visible = false;
      thunderScene.elementHit.visible = false;
      if (!thunderScene.elementLight.userData.__editorLockedLight) {
        thunderScene.elementLight.intensity = 0;
      }
      state.carrying = 'thunder';
      ctx.heldOrb.visible = true;
      ctx.heldOrb.material.color.setHex(0xb08cff);
      ctx.heldLight.color.setHex(0xb08cff);
      toast('取回雷元素，返回广场的雷之灯');
      updateHUD();
    }

    return {
      scene: thunderScene, colliders, build, update,
      startChain, releaseChain, setVRRay, takeElement,
      setStage: () => {}, placeRod: () => {}
    };
  }
  global.LanternTrials = global.LanternTrials || {};
  global.LanternTrials.thunder = { create };
})(window);
