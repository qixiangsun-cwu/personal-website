(function (global) {
  function create(ctx) {
    const {
      THREE, scene, camera, state, clickables, add, stone, stoneDark, stoneWarm,
      iron, gold, wood, burst, toast, updateHUD, heldOrb, heldLight
    } = ctx;

    const fireScene = {};
    const colliders = [];
    const tmpDir = new THREE.Vector3();
    const tmpRight = new THREE.Vector3();
    const tmpHoldPos = new THREE.Vector3();
    const tmpHoldQuat = new THREE.Quaternion();
    const hintQuat = new THREE.Quaternion();

    function holdPose() {
      const hand = window.__XR_HAND && window.__XR_HAND.active ? window.__XR_HAND : null;
      if (hand) {
        return {
          position: hand.position,
          quaternion: hand.quaternion,
          hand: true
        };
      }
      camera.getWorldPosition(tmpHoldPos);
      camera.getWorldQuaternion(tmpHoldQuat);
      return {
        position: tmpHoldPos,
        quaternion: tmpHoldQuat,
        hand: false
      };
    }

    function canvasTexture(width, height, draw) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      draw(context, width, height);
      const texture = new THREE.CanvasTexture(canvas);
      texture.encoding = THREE.sRGBEncoding;
      texture.needsUpdate = true;
      return texture;
    }

    function drawBird(context, width, height) {
      const cx = width * 0.5;
      const cy = height * 0.54;
      context.beginPath();
      context.moveTo(cx, cy + 30);
      context.bezierCurveTo(cx - 55, cy - 15, cx - 125, cy - 90, cx - 255, cy - 118);
      context.bezierCurveTo(cx - 178, cy - 20, cx - 155, cy + 68, cx - 45, cy + 86);
      context.bezierCurveTo(cx - 130, cy + 115, cx - 178, cy + 165, cx - 220, cy + 208);
      context.bezierCurveTo(cx - 95, cy + 176, cx - 35, cy + 122, cx, cy + 116);
      context.bezierCurveTo(cx + 55, cy + 118, cx + 130, cy + 178, cx + 245, cy + 198);
      context.bezierCurveTo(cx + 188, cy + 135, cx + 133, cy + 88, cx + 45, cy + 76);
      context.bezierCurveTo(cx + 150, cy + 42, cx + 222, cy - 48, cx + 270, cy - 152);
      context.bezierCurveTo(cx + 166, cy - 80, cx + 102, cy - 32, cx + 34, cy + 2);
      context.closePath();
      context.moveTo(cx + 18, cy + 18);
      context.ellipse(cx + 18, cy + 18, 70, 44, -0.08, 0, Math.PI * 2);
      context.moveTo(cx + 92, cy - 8);
      context.arc(cx + 92, cy - 8, 32, 0, Math.PI * 2);
      context.moveTo(cx + 120, cy - 14);
      context.lineTo(cx + 168, cy - 2);
      context.lineTo(cx + 119, cy + 10);
      context.closePath();
    }

    function buildMuralTexture() {
      return canvasTexture(768, 768, (context, width, height) => {
        const center = width / 2;
        context.clearRect(0, 0, width, height);
        context.fillStyle = '#211a18';
        context.fillRect(0, 0, width, height);
        context.strokeStyle = '#8d6541';
        context.lineWidth = 18;
        context.strokeRect(26, 26, width - 52, height - 52);
        context.strokeStyle = '#b38a58';
        context.lineWidth = 5;
        context.strokeRect(62, 62, width - 124, height - 124);

        for (let i = 0; i < 16; i++) {
          const angle = (i / 16) * Math.PI * 2;
          const x = center + Math.cos(angle) * 265;
          const y = center + Math.sin(angle) * 265;
          context.beginPath();
          context.arc(x, y, 10, 0, Math.PI * 2);
          context.fillStyle = i % 2 ? '#6f4d35' : '#a97c4d';
          context.fill();
        }

        const gradient = context.createRadialGradient(center, center, 30, center, center, 250);
        gradient.addColorStop(0, '#070504');
        gradient.addColorStop(0.62, '#16100d');
        gradient.addColorStop(1, '#4c3328');
        context.beginPath();
        context.arc(center, center, 235, 0, Math.PI * 2);
        context.fillStyle = gradient;
        context.fill();
        context.strokeStyle = '#956b42';
        context.lineWidth = 12;
        context.stroke();

        context.strokeStyle = '#6f4b31';
        context.lineWidth = 7;
        for (let i = 0; i < 8; i++) {
          const angle = (i / 8) * Math.PI * 2;
          context.beginPath();
          context.moveTo(center + Math.cos(angle) * 245, center + Math.sin(angle) * 245);
          context.lineTo(center + Math.cos(angle) * 335, center + Math.sin(angle) * 335);
          context.stroke();
        }

        context.save();
        context.translate(0, 6);
        drawBird(context, width, height);
        context.fillStyle = 'rgba(4,3,2,0.72)';
        context.fill();
        context.strokeStyle = '#b17b43';
        context.lineWidth = 8;
        context.stroke();
        context.restore();

        for (let i = 0; i < 24; i++) {
          const angle = (i / 24) * Math.PI * 2;
          const inner = 292;
          const outer = i % 3 === 0 ? 356 : 330;
          context.beginPath();
          context.moveTo(center + Math.cos(angle) * inner, center + Math.sin(angle) * inner);
          context.lineTo(center + Math.cos(angle) * outer, center + Math.sin(angle) * outer);
          context.strokeStyle = i % 3 === 0 ? '#c38c4e' : '#765039';
          context.lineWidth = i % 3 === 0 ? 6 : 3;
          context.stroke();
        }
      });
    }

    function buildShadowTexture() {
      return canvasTexture(640, 480, (context, width, height) => {
        context.clearRect(0, 0, width, height);
        context.fillStyle = 'rgba(0,0,0,0.9)';
        context.shadowColor = 'rgba(0,0,0,0.65)';
        context.shadowBlur = 24;
        drawBird(context, width, height);
        context.fill();
      });
    }

    function build() {
      add(scene, new THREE.BoxGeometry(13, 0.4, 6), stone, -28.5, -0.2, -8);
      add(scene, new THREE.BoxGeometry(13, 1.2, 0.45), stoneDark, -28.5, 0.6, -11);
      add(scene, new THREE.BoxGeometry(13, 1.2, 0.45), stoneDark, -28.5, 0.6, -5);

      const room = new THREE.Group();
      room.position.set(-45, 0, -8);
      scene.add(room);
      add(room, new THREE.BoxGeometry(20, 0.4, 20), stone, 0, -0.2, 0);
      add(room, new THREE.BoxGeometry(7.8, 6, 0.6), stoneDark, -6.1, 3, -10);
      add(room, new THREE.BoxGeometry(7.8, 6, 0.6), stoneDark, 6.1, 3, -10);
      add(room, new THREE.BoxGeometry(4.4, 1.8, 0.6), stoneDark, 0, 5.1, -10);
      add(room, new THREE.BoxGeometry(0.6, 6, 20), stoneDark, -10, 3, 0);
      add(room, new THREE.BoxGeometry(20, 0.45, 20), stoneDark, 0, 6.2, 0);

      // Hidden chamber behind the south wall.
      add(room, new THREE.BoxGeometry(14, 0.4, 10), stone, 0, -0.2, -15);
      add(room, new THREE.BoxGeometry(0.6, 6, 10), stoneDark, -7, 3, -15);
      add(room, new THREE.BoxGeometry(0.6, 6, 10), stoneDark, 7, 3, -15);
      add(room, new THREE.BoxGeometry(14, 6, 0.6), stoneDark, 0, 3, -20);
      add(room, new THREE.BoxGeometry(14, 0.45, 10), stoneDark, 0, 6.2, -15);
      add(room, new THREE.SphereGeometry(0.38, 12, 10),
        new THREE.MeshBasicMaterial({ color: 0xffb066 }), 0, 4.8, -15);

      const door = new THREE.Group();
      door.position.set(0, 2.35, -10.12);
      room.add(door);
      add(door, new THREE.BoxGeometry(4.3, 4.7, 0.5), stoneWarm, 0, 0, 0);
      add(door, new THREE.BoxGeometry(2.8, 0.22, 0.55), gold, 0, 1.55, 0.04);
      add(door, new THREE.TorusGeometry(0.72, 0.075, 8, 32), gold, 0, 0.15, 0.32);
      door.children[2].rotation.z = Math.PI / 2;
      fireScene.door = door;
      fireScene.doorClosedY = 2.35;
      fireScene.doorOpenY = 7.35;

      const roomLight = new THREE.PointLight(0xff8446, 0.65, 34, 2);
      roomLight.position.set(-3, 4.5, 0);
      room.add(roomLight);
      fireScene.roomLight = roomLight;

      const muralMaterial = new THREE.MeshStandardMaterial({
        map: buildMuralTexture(),
        emissive: 0xff6a2a,
        emissiveIntensity: 0.08,
        roughness: 0.9
      });
      const mural = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 7.2), muralMaterial);
      mural.position.set(-9.68, 3.25, 0);
      mural.rotation.y = Math.PI / 2;
      room.add(mural);
      add(room, new THREE.BoxGeometry(0.28, 7.9, 0.35), gold, -9.48, 3.25, -3.85);
      add(room, new THREE.BoxGeometry(0.28, 7.9, 0.35), gold, -9.48, 3.25, 3.85);
      add(room, new THREE.BoxGeometry(0.28, 0.35, 7.9), gold, -9.48, 7.1, 0);
      add(room, new THREE.BoxGeometry(0.28, 0.35, 7.9), gold, -9.48, -0.6, 0);

      const statue = new THREE.Group();
      statue.position.set(-6.35, 0, 4.15);
      statue.rotation.y = -0.42;
      room.add(statue);
      // 灰盒神像（加载前兜底）
      add(statue, new THREE.CylinderGeometry(1.25, 1.55, 0.6, 8), stoneDark, 0, 0.3, 0);
      add(statue, new THREE.CylinderGeometry(0.48, 0.82, 0.9, 8), stoneWarm, 0, 1.05, 0);
      const birdBody = add(statue, new THREE.SphereGeometry(0.72, 14, 12), stoneWarm, 0, 2.0, 0);
      birdBody.scale.set(0.82, 1.2, 0.72);
      const birdHead = add(statue, new THREE.SphereGeometry(0.4, 14, 12), stoneWarm, 0.34, 2.92, 0);
      birdHead.scale.set(0.9, 1.05, 0.9);
      const beak = add(statue, new THREE.ConeGeometry(0.18, 0.58, 6), gold, 0.8, 2.9, 0);
      beak.rotation.z = -Math.PI / 2;
      const leftWing = add(statue, new THREE.BoxGeometry(0.18, 2.35, 1.05), stoneWarm,
        -0.55, 2.25, 0);
      leftWing.rotation.z = -0.62;
      leftWing.rotation.y = 0.18;
      const rightWing = add(statue, new THREE.BoxGeometry(0.18, 2.35, 1.05), stoneWarm,
        0.55, 2.25, 0);
      rightWing.rotation.z = 0.62;
      rightWing.rotation.y = -0.18;
      add(statue, new THREE.ConeGeometry(0.46, 1.35, 6), stoneWarm, -0.62, 1.45, 0)
        .rotation.z = 0.72;
      add(statue, new THREE.ConeGeometry(0.46, 1.35, 6), stoneWarm, 0.62, 1.45, 0)
        .rotation.z = -0.72;
      statue.children.forEach(ch => { ch.userData.__editorTransient = true; });
      // 石雕神像模型（加载后替换灰盒）
      LanternModels.place(statue, 'stone_statue', { height: 3.9,
        dir: 'assets/models/fire/', onDone(slot) {
          statue.children.forEach(ch => { if (ch !== slot) ch.visible = false; });
        }});

      const shadowMaterial = new THREE.MeshBasicMaterial({
        map: buildShadowTexture(),
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 4.05), shadowMaterial);
      shadow.position.set(-9.38, 3.25, 0);
      shadow.rotation.y = Math.PI / 2;
      room.add(shadow);
      shadow.visible = false;

      const lantern = new THREE.Group();
      lantern.position.set(1.85, 1.6, 2.8);
      room.add(lantern);
      // 灰盒灯体（模型加载后隐藏；玻璃罩/火焰/炭火保留作光效）
      const lanternBase = add(lantern, new THREE.CylinderGeometry(0.42, 0.52, 0.24, 10), iron, 0, -0.55, 0);
      const lanternBody = add(lantern, new THREE.CylinderGeometry(0.34, 0.42, 0.9, 8), iron, 0, 0, 0);
      lanternBase.userData.__editorTransient = true;
      lanternBody.userData.__editorTransient = true;
      LanternModels.place(lantern, 'lantern', { height: 1.0, y: -0.67,
        dir: 'assets/models/fire/', onDone() {
          lanternBase.visible = false;
          lanternBody.visible = false;
          handle.visible = false;
        }});
      const lanternGlass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.29, 0.34, 0.62, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xff9a45, transparent: true, opacity: 0.62,
          blending: THREE.AdditiveBlending, depthWrite: false
        })
      );
      lanternGlass.position.y = 0.03;
      lantern.add(lanternGlass);
      const lanternFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.19, 0.48, 8),
        new THREE.MeshBasicMaterial({
          color: 0xffb24f, transparent: true, opacity: 0.92,
          blending: THREE.AdditiveBlending, depthWrite: false
        })
      );
      lanternFlame.position.y = 0.06;
      lanternFlame.visible = false;
      lantern.add(lanternFlame);
      const emberMaterial = new THREE.MeshBasicMaterial({
        color: 0x4a1d0f,
        transparent: true,
        opacity: 0.35
      });
      const ember = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), emberMaterial);
      ember.position.y = -0.35;
      lantern.add(ember);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.055, 8, 24, Math.PI), iron);
      handle.position.y = 0.57;
      handle.rotation.z = Math.PI;
      handle.userData.__editorTransient = true;
      lantern.add(handle);
      const lanternLight = new THREE.PointLight(0xff7a32, 0.12, 18, 2);
      lantern.add(lanternLight);
      const lanternHit = new THREE.Mesh(
        new THREE.SphereGeometry(0.9, 12, 12),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      lanternHit.userData = { kind: 'fireLantern' };
      lantern.add(lanternHit);
      clickables.push(lanternHit);
      fireScene.lantern = lantern;
      fireScene.lanternHit = lanternHit;
      fireScene.lanternLight = lanternLight;
      fireScene.lanternGlass = lanternGlass;
      fireScene.lanternFlame = lanternFlame;
      fireScene.ember = ember;
      fireScene.emberMaterial = emberMaterial;

      // 木桌：火灯与火柴并排放在同一张桌上（灰盒兜底，模型加载后隐藏）
      const table = new THREE.Group();
      table.position.set(2.6, 0, 2.85);
      room.add(table);
      add(table, new THREE.BoxGeometry(2.8, 0.14, 1.5), wood, 0, 0.86, 0);
      add(table, new THREE.BoxGeometry(2.9, 0.05, 1.6), iron, 0, 0.78, 0);
      [[-1.24, -0.6], [1.24, -0.6], [-1.24, 0.6], [1.24, 0.6]].forEach(([lx, lz]) => {
        add(table, new THREE.BoxGeometry(0.14, 0.78, 0.14), iron, lx, 0.39, lz);
      });
      add(table, new THREE.BoxGeometry(2.6, 0.03, 1.3),
        new THREE.MeshStandardMaterial({ color: 0x6b3226, roughness: 0.92 }), 0, 0.945, 0);
      table.children.forEach(ch => { ch.userData.__editorTransient = true; });
      // 中世纪长桌模型（长轴在 Z，转 90° 对齐桌上的火灯/火柴排布）
      LanternModels.place(table, 'table ', { height: 0.88, yaw: Math.PI / 2,
        dir: 'assets/models/fire/', onDone(slot) {
          table.children.forEach(ch => { if (ch !== slot) ch.visible = false; });
        }});
      // 桌上方一盏小吊灯，暖光聚焦火灯与火柴
      const tableLight = new THREE.PointLight(0xffa050, 1.1, 11, 2);
      tableLight.position.set(2.6, 3.1, 2.85);
      room.add(tableLight);
      add(room, new THREE.CylinderGeometry(0.02, 0.02, 1.6, 6), iron, 2.6, 4.4, 2.85);
      const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.3, 8, 1, true),
        new THREE.MeshStandardMaterial({ color: 0x3a2c20, roughness: 0.8, side: THREE.DoubleSide }));
      lampShade.position.set(2.6, 3.35, 2.85);
      room.add(lampShade);

      // 火柴平放在火灯右侧
      add(room, new THREE.BoxGeometry(0.62, 0.16, 0.82),
        new THREE.MeshStandardMaterial({ color: 0x8e2c20, roughness: 0.72 }),
        3.35, 0.99, 3.12);
      const match = new THREE.Group();
      match.position.set(3.35, 1.13, 2.72);
      room.add(match);
      const matchStick = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.055, 1.3, 8),
        new THREE.MeshStandardMaterial({
          color: 0xe2c38d, emissive: 0x4a2b12,
          emissiveIntensity: 0.25, roughness: 0.8
        })
      );
      matchStick.rotation.z = Math.PI / 2;
      match.add(matchStick);
      const matchHead = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 10, 8),
        new THREE.MeshStandardMaterial({
          color: 0xb83222, emissive: 0x6d160d,
          emissiveIntensity: 0.55, roughness: 0.7
        })
      );
      matchHead.position.x = 0.68;
      match.add(matchHead);
      const matchFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.12, 0.38, 7),
        new THREE.MeshBasicMaterial({
          color: 0xffb24f, transparent: true, opacity: 0.92,
          blending: THREE.AdditiveBlending, depthWrite: false
        })
      );
      matchFlame.position.set(0.7, 0.3, 0);
      matchFlame.visible = true;
      match.add(matchFlame);
      const matchLight = new THREE.PointLight(0xffa34f, 0.35, 2.2, 2);
      matchLight.position.set(0.7, 0.35, 0);
      match.add(matchLight);
      const matchHit = new THREE.Mesh(
        new THREE.BoxGeometry(1.8, 0.8, 0.8),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      matchHit.position.set(3.35, 1.35, 2.9);
      matchHit.userData = { kind: 'fireMatch' };
      room.add(matchHit);
      clickables.push(matchHit);
      fireScene.match = match;
      fireScene.matchFlame = matchFlame;
      fireScene.matchHit = matchHit;

      // 门口地毯：暗红底 + 金色边饰
      const carpetTexture = canvasTexture(256, 512, (g, w, h) => {
        g.fillStyle = '#4a1f1a';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#a9743c';
        g.lineWidth = 10;
        g.strokeRect(14, 14, w - 28, h - 28);
        g.strokeStyle = '#7a4a28';
        g.lineWidth = 4;
        g.strokeRect(32, 32, w - 64, h - 64);
        g.fillStyle = 'rgba(190,130,70,0.28)';
        [[128, 96], [128, 256], [128, 416]].forEach(([cx, cy]) => {
          g.beginPath();
          g.moveTo(cx, cy - 34);
          g.lineTo(cx + 30, cy);
          g.lineTo(cx, cy + 34);
          g.lineTo(cx - 30, cy);
          g.closePath();
          g.fill();
        });
        for (let i = 0; i < 9; i++) {
          g.fillStyle = 'rgba(190,130,70,0.35)';
          g.fillRect(112, 150 + i * 30, 32, 5);
        }
      });
      const carpet = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 7),
        new THREE.MeshStandardMaterial({ map: carpetTexture, roughness: 0.95 }));
      carpet.rotation.x = -Math.PI / 2;
      carpet.position.set(0, 0.025, -5.6);
      carpet.receiveShadow = true;
      room.add(carpet);

      // 南墙两侧壁炬（壁架模型 + 火焰光效）
      fireScene.torchFlames = [];
      [-3.4, 3.4].forEach(x => {
        LanternModels.place(room, 'wall_torch_holder', { x, y: 0.95, z: -9.42,
          height: 1.35, dir: 'assets/models/fire/' });
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.56, 7),
          new THREE.MeshBasicMaterial({ color: 0xffa050, transparent: true, opacity: 0.85,
            blending: THREE.AdditiveBlending, depthWrite: false }));
        flame.position.set(x, 2.15, -9.35);
        room.add(flame);
        fireScene.torchFlames.push(flame);
      });


      fireScene.sweetSpot = new THREE.Vector3(-47.25, 1.45, -11.15);
      fireScene.mural = mural;
      fireScene.muralMaterial = muralMaterial;
      fireScene.shadow = shadow;
      fireScene.shadowMaterial = shadowMaterial;
      fireScene.statue = statue;

      add(room, new THREE.CylinderGeometry(1.3, 1.65, 0.55, 10), stoneDark, 0, 0.28, -15);
      const element = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.62, 1),
        new THREE.MeshBasicMaterial({ color: 0xff7a3d })
      );
      element.position.set(-45, 4.5, -23);
      scene.add(element);
      // 火元素晶体：crystal 模型染火之色
      LanternModels.place(element, 'crystal', { height: 1.25, y: -0.62, tint: {
        color: 0xff7a3d, emissive: 0xff7a3d, emissiveIntensity: 0.55
      }});
      const elementHalo = new THREE.Mesh(
        new THREE.TorusGeometry(1.05, 0.04, 8, 40),
        new THREE.MeshBasicMaterial({
          color: 0xffc06a, transparent: true, opacity: 0.82,
          blending: THREE.AdditiveBlending, depthWrite: false
        })
      );
      elementHalo.rotation.x = Math.PI / 2;
      element.add(elementHalo);
      const elementHit = new THREE.Mesh(
        new THREE.SphereGeometry(1.35, 12, 12),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      elementHit.userData = { kind: 'fireElement' };
      element.add(elementHit);
      clickables.push(elementHit);
      fireScene.element = element;
      fireScene.elementHalo = elementHalo;
      fireScene.elementHit = elementHit;
      fireScene.elementTargetY = 2.1;
      fireScene.sweetHold = 0;

      fireScene.group = room;
      fireScene.triggerTime = 0;
    }

    function pickMatch() {
      const ft = state.fireTrial;
      if (ft.matchHeld || ft.lanternLit) return;
      ft.matchHeld = true;
      scene.attach(fireScene.match);
      fireScene.matchHit.visible = false;
      fireScene.matchFlame.visible = true;
      toast('拿起了一根点燃的火柴，靠近中央火灯');
      updateHUD();
    }

    function pickupLantern() {
      const ft = state.fireTrial;
      if (ft.elementTaken || ft.hasLantern) return;
      if (!ft.lanternLit) {
        if (!ft.matchHeld) {
          toast('先拿起点燃的火柴');
          return;
        }
        ft.matchHeld = false;
        ft.lanternLit = true;
        fireScene.match.visible = false;
        fireScene.lanternFlame.visible = true;
        fireScene.lanternFlame.scale.set(1, 1.35, 1);
        if (!fireScene.lanternLight.userData.__editorLockedLight) {
          fireScene.lanternLight.intensity = 4.6;
        }
        fireScene.emberMaterial.color.setHex(0xff7a2a);
        fireScene.emberMaterial.opacity = 0.95;
        burst(new THREE.Vector3(-45, 2.0, -8), 0xff8a3d, 42);
        toast('火柴点燃了火灯');
        updateHUD();
        return;
      }
      ft.hasLantern = true;
      scene.attach(fireScene.lantern);
      fireScene.lanternHit.visible = false;
      toast(window.__VR_ACTIVE
        ? '提起了燃烧的火灯；握把放下，左扳机获取方向提示'
        : '提起了燃烧的火灯；按 Q 放下，按 H 获取方向提示');
      updateHUD();
    }

    function dropLantern() {
      const ft = state.fireTrial;
      if (!ft.hasLantern) return;
      ft.hasLantern = false;
      const pose = holdPose();
      tmpDir.set(0, 0, -1).applyQuaternion(pose.quaternion);
      fireScene.lantern.position.copy(pose.position).addScaledVector(tmpDir, pose.hand ? 0.5 : 1.1);
      fireScene.lantern.position.y = 0.62;
      fireScene.lanternHit.visible = true;
      toast(window.__VR_ACTIVE
        ? '把火灯放在了地上，用手柄射线可以重新提起'
        : '把火灯放在了地上，按左键可重新提起');
      updateHUD();
    }

    function getHint() {
      const ft = state.fireTrial;
      if (!ft.lanternLit) {
        return ft.matchHeld ? '靠近中央火灯，点击火灯将其点燃' : '先拿起火灯旁的火柴';
      }
      if (!ft.hasLantern) return '提起已经点燃的火灯';
      if (state.fireTrial.aligned) {
        return state.fireTrial.doorReady ? '机关已完成，进入内室取回火元素' : '保持位置，内室石门正在升起';
      }
      const lantern = fireScene.lantern.getWorldPosition(new THREE.Vector3());
      const delta = fireScene.sweetSpot.clone().sub(lantern);
      camera.getWorldQuaternion(hintQuat);
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(hintQuat);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(hintQuat);
      const forwardAmount = delta.dot(forward);
      const rightAmount = delta.dot(right);
      const distance = delta.length();
      if (distance < 0.45) return '已经很接近，保持不动，等待神鸟影完全锁定';

      const hints = [];
      if (forwardAmount > 0.35) hints.push('往前一点');
      else if (forwardAmount < -0.35) hints.push('往后一点');
      if (rightAmount > 0.35) hints.push('往右一点');
      else if (rightAmount < -0.35) hints.push('往左一点');
      if (!hints.length) hints.push(distance > 2.5 ? '缓慢移动，观察影子大小' : '微调左右位置');
      fireScene.hintPulse = performance.now();
      return `方向提示：${hints.join('，')}`;
    }

    function updateShadowAndMural(dt) {
      const ft = state.fireTrial;
      if (!ft.lanternLit) {
        fireScene.shadow.visible = false;
        fireScene.muralMaterial.emissiveIntensity = 0.03;
        if (!fireScene.lanternLight.userData.__editorLockedLight) {
          fireScene.lanternLight.intensity = ft.matchHeld ? 0.35 : 0.12;
        }
        fireScene.sweetHold = 0;
        return;
      }
      fireScene.shadow.visible = true;
      const lantern = fireScene.lantern;
      const statue = fireScene.statue;
      const lanternWorld = lantern.getWorldPosition(new THREE.Vector3());
      const statueWorld = statue.getWorldPosition(new THREE.Vector3());

      const dz = lanternWorld.z - statueWorld.z;
      const dy = lanternWorld.y - statueWorld.y;
      const distanceToWall = Math.max(1.2, Math.abs(lanternWorld.x + 54.5));
      const scale = THREE.MathUtils.clamp(5.8 / distanceToWall, 0.55, 2.3);

      const dynamicZ = THREE.MathUtils.clamp(dz * 0.82, -3.1, 3.1);
      const dynamicY = THREE.MathUtils.clamp(3.0 + dy * 0.48, 1.8, 4.6);
      const dynamicRotation = THREE.MathUtils.clamp(-dz * 0.055, -0.48, 0.48);
      fireScene.shadowMaterial.opacity = THREE.MathUtils.clamp(0.34 + scale * 0.12, 0.32, 0.72);

      const distance = lanternWorld.distanceTo(fireScene.sweetSpot);
      const proximity = THREE.MathUtils.clamp(1 - distance / 4.5, 0, 1);
      const lockMix = proximity * proximity;
      fireScene.shadow.position.z = THREE.MathUtils.lerp(dynamicZ, 0, lockMix);
      fireScene.shadow.position.y = THREE.MathUtils.lerp(dynamicY, 3.25, lockMix);
      fireScene.shadow.scale.set(
        THREE.MathUtils.lerp(scale * 0.82, 1, lockMix),
        THREE.MathUtils.lerp(scale, 1, lockMix),
        1
      );
      fireScene.shadow.rotation.z = THREE.MathUtils.lerp(dynamicRotation, 0, lockMix);
      fireScene.muralMaterial.emissiveIntensity =
        0.08 + proximity * proximity * 1.55 + Math.min(1, fireScene.sweetHold / 0.85) * 0.55 +
        Math.max(0, 1 - (performance.now() - (fireScene.hintPulse || 0)) / 900) * 0.75;
      if (!fireScene.lanternLight.userData.__editorLockedLight) {
        fireScene.lanternLight.intensity = 4.6 + proximity * 1.8;
      }

      if (!ft.aligned) {
        if (distance < 0.45) fireScene.sweetHold += dt;
        else fireScene.sweetHold = Math.max(0, fireScene.sweetHold - dt * 2.5);
        if (fireScene.sweetHold >= 0.85) {
          ft.aligned = true;
          ft.doorOpen = true;
          ft.elementAvailable = true;
          fireScene.triggerTime = performance.now();
          burst(fireScene.sweetSpot, 0xff8a3d, 46);
          burst(new THREE.Vector3(-45, 2.5, -18), 0xffc06a, 30);
          fireScene.muralMaterial.emissiveIntensity = 1.8;
          toast('神鸟影与壁画完全重合，内室石门正在升起');
          updateHUD();
        }
      }
    }

    function update(dt, t) {
      const ft = state.fireTrial;
      if (ft.matchHeld && !ft.lanternLit) {
        const pose = holdPose();
        tmpDir.set(0, 0, -1).applyQuaternion(pose.quaternion);
        tmpRight.set(1, 0, 0).applyQuaternion(pose.quaternion);
        fireScene.match.position.copy(pose.position)
          .addScaledVector(tmpDir, pose.hand ? 0.08 : 0.75)
          .addScaledVector(tmpRight, pose.hand ? 0.04 : 0.28);
        fireScene.match.position.y -= pose.hand ? 0.04 : 0.24;
        fireScene.match.quaternion.copy(pose.quaternion);
      }

      if (!fireScene.roomLight.userData.__editorLockedLight) {
        fireScene.roomLight.intensity +=
          ((ft.lanternLit ? 2.1 : 0.5) - fireScene.roomLight.intensity) * dt * 2.2;
      }

      if (ft.hasLantern && !ft.elementTaken) {
        const pose = holdPose();
        tmpDir.set(0, 0, -1).applyQuaternion(pose.quaternion);
        tmpRight.set(1, 0, 0).applyQuaternion(pose.quaternion);
        fireScene.lantern.position.copy(pose.position)
          .addScaledVector(tmpDir, pose.hand ? 0.12 : 0.95)
          .addScaledVector(tmpRight, pose.hand ? 0.06 : 0.3);
        fireScene.lantern.position.y -= pose.hand ? 0.04 : 0.22;
        fireScene.lantern.rotation.y += dt * 0.25;
      }

      updateShadowAndMural(dt);
      (fireScene.torchFlames || []).forEach((f, i) => {
        const s = 1 + Math.sin(t * 12 + i * 2.1) * 0.14 + Math.sin(t * 27 + i) * 0.06;
        f.scale.set(s, 1 + Math.sin(t * 15 + i * 1.3) * 0.2, s);
      });
      if (fireScene.matchFlame && fireScene.matchFlame.visible) {
        const mf = 1 + Math.sin(t * 17) * 0.12;
        fireScene.matchFlame.scale.set(mf, 1 + Math.sin(t * 21) * 0.16, mf);
      }
      if (ft.lanternLit) {
        const flameStrength = 1.0;
        fireScene.lanternFlame.scale.set(
          flameStrength * (1 + Math.sin(t * 10) * 0.1),
          flameStrength * (1 + Math.sin(t * 13) * 0.14),
          flameStrength * (1 + Math.sin(t * 9) * 0.1)
        );
      }

      if (!ft.elementTaken) {
        fireScene.element.rotation.y += dt * 1.3;
        fireScene.elementHalo.rotation.z += dt * 0.9;
        fireScene.door.position.y +=
          ((ft.doorOpen ? fireScene.doorOpenY : fireScene.doorClosedY) -
            fireScene.door.position.y) * Math.min(1, dt * 2.2);
        if (ft.doorOpen && !ft.doorReady && fireScene.door.position.y > 6.55) {
          ft.doorReady = true;
          toast('内室已经开启，进入其中取回火元素');
          updateHUD();
        }
        if (ft.elementAvailable) {
          fireScene.element.position.y +=
            (fireScene.elementTargetY - fireScene.element.position.y) * Math.min(1, dt * 2.1);
        } else {
          fireScene.element.position.y = 5.2 + Math.sin(t * 1.8) * 0.08;
        }
      }

    }

    function takeFireElement() {
      const ft = state.fireTrial;
      if (!ft.elementAvailable) {
        toast('先举起火灯，让雕像影子与壁画完全重合');
        return;
      }
      if (!ft.doorReady) {
        toast('内室石门还没有完全打开');
        return;
      }
      if (ft.elementTaken) return;
      if (state.carrying) {
        toast('请先放下手中物品');
        return;
      }
      ft.elementTaken = true;
      fireScene.element.visible = false;
      fireScene.elementHit.visible = false;
      state.carrying = 'fire';
      heldOrb.visible = true;
      heldOrb.material.color.setHex(0xff7a3d);
      heldLight.color.setHex(0xff7a3d);
      toast('取回火元素，返回广场的火之灯');
      updateHUD();
    }

    return {
      scene: fireScene,
      colliders,
      build,
      update,
      pickMatch,
      pickupLantern,
      dropLantern,
      getHint,
      takeFireElement,
      setStage: () => {}
    };
  }

  global.LanternTrials = global.LanternTrials || {};
  global.LanternTrials.fire = { create };
})(window);
