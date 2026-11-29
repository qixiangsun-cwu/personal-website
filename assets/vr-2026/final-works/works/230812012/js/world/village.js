(function (global) {
  function create(ctx) {
    const { THREE, scene, rng, add, stoneWarm, gold, rock } = ctx;
    function build() {
  // ---------- village ----------
  const village = new THREE.Group();
  village.position.set(0, -0.5, -62);
  scene.add(village);
  add(village, new THREE.CylinderGeometry(35, 38, 5.5, 9), rock, 0, -2.6, 0);
  const underside = new THREE.Mesh(new THREE.ConeGeometry(37, 45, 9), rock);
  underside.rotation.x = Math.PI;
  underside.position.y = -27;
  village.add(underside);

  const clusterDefs = {
    fire: { center: [-17, 0, 4], color: 0xff9a4f, window: 0xffb066 },
    earth: { center: [17, 0, 4], color: 0xd8c06a, window: 0xd8e88a },
    thunder: { center: [0, 0, -14], color: 0xb08cff, window: 0xd2c0ff },
    wind: { center: [0, 0, 14], color: 0x6dffc0, window: 0x9dffd8 }
  };
  const villageClusters = {};
  Object.keys(clusterDefs).forEach(key => {
    const def = clusterDefs[key];
    const cg = new THREE.Group();
    cg.position.set(def.center[0], 0, def.center[2]);
    village.add(cg);
    const windowMat = new THREE.MeshStandardMaterial({ color: 0x2a2118, emissive: def.window,
      emissiveIntensity: 0.03, roughness: 0.8, polygonOffset: true,
      polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x4e362a, roughness: 0.95 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x6b5a48, roughness: 0.95 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + rng() * 0.4;
      const r = 4 + rng() * 6;
      const hx = Math.cos(a) * r, hz = Math.sin(a) * r;
      const hw = 3.4 + rng() * 1.1;
      const hh = 3.0 + rng() * 1.0;
      const house = new THREE.Group();
      house.name = 'VillageHouse_' + key + '_' + i;
      house.userData.__editorGroup = true;
      house.userData.__editorName = house.name;
      house.position.set(hx, 0, hz);
      house.rotation.y = (rng() - 0.5) * 0.4;
      cg.add(house);
      // 灰盒兜底（模型加载前可见）
      const fbBox = add(house, new THREE.BoxGeometry(hw, hh, hw), wallMat, 0, hh / 2, 0);
      const fbRoof = add(house, new THREE.ConeGeometry(hw * 0.82, 2.0, 4), roofMat, 0, hh + 0.95, 0);
      fbBox.userData.__editorTransient = true;
      fbRoof.userData.__editorTransient = true;
      fbRoof.rotation.y = Math.PI / 4;
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.2), windowMat);
      win.name = 'VillageWindowGlow';
      win.visible = false;
      win.userData.__editorProtectedHidden = true;
      win.userData.__editorTransient = true;
      house.add(win);
      // 半木结构房屋模型（Village_House1~4 轮换）
      LanternModels.place(house, 'Village_House' + (i + 1),
        { height: 4.8 + rng() * 1.4, onDone(slot, obj) {
          fbBox.visible = false; fbRoof.visible = false;
          fbBox.userData.__editorObsoleteDecoration = true;
          fbRoof.userData.__editorObsoleteDecoration = true;
          // 把暖光窗户贴到模型正面（保留村庄复苏时的窗光渐亮效果）
          const b = new THREE.Box3().setFromObject(obj);
          const s = b.getSize(new THREE.Vector3());
          win.scale.setScalar(s.z > 3 ? 0.75 : 0.55);
          win.position.set(0, s.y * 0.35, s.z / 2 + 0.12);
        }});
    }
    const light = new THREE.PointLight(def.color, 0, 90, 1.6);
    light.position.set(0, 12, 0);
    cg.add(light);
    villageClusters[key] = { def, group: cg, windowMat, light, wheelActive: false, bellActive: false };
  });

  // 火区复苏：村口路灯亮起（两根 LampPost 作为一个可整体编辑组）
  const villageEntranceLamps = new THREE.Group();
  villageEntranceLamps.name = 'VillageEntranceLamps';
  villageEntranceLamps.userData.__editorGroup = true;
  villageEntranceLamps.userData.__editorName = villageEntranceLamps.name;
  village.add(villageEntranceLamps);
  const entranceLampLights = [];
  const entranceLampGlows = [];
  [-4.4, 4.4].forEach(x => {
    LanternModels.place(villageEntranceLamps, 'LampPost', {
      x, z: 21.5, height: 5.8, yaw: x < 0 ? 0.18 : -0.18,
      dir: 'assets/models/'
    });
    const light = new THREE.PointLight(0xffc06a, 0, 24, 2);
    light.position.set(x, 5.35, 21.5);
    villageEntranceLamps.add(light);
    entranceLampLights.push(light);
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xffd28a, transparent: true, opacity: 0.04,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), glowMat);
    glow.position.set(x, 5.25, 21.5);
    villageEntranceLamps.add(glow);
    entranceLampGlows.push({ mesh: glow, mat: glowMat });
  });
  villageClusters.fire.entranceLamps = {
    group: villageEntranceLamps,
    lights: entranceLampLights,
    glows: entranceLampGlows,
    lit: false
  };

  // 地区复苏：红色范围参考块 + 范围内的 Windturbine 庄稼
  const earthCropArea = new THREE.Group();
  earthCropArea.name = 'EarthCropArea';
  earthCropArea.userData.__editorGroup = true;
  earthCropArea.userData.__editorName = earthCropArea.name;
  earthCropArea.position.set(-2, 0.05, -2);
  villageClusters.earth.group.add(earthCropArea);
  const cropGuideMat = new THREE.MeshBasicMaterial({
    color: 0x9f2822, transparent: true, opacity: 0.66,
    side: THREE.DoubleSide, depthWrite: false
  });
  const cropGuide = new THREE.Mesh(new THREE.PlaneGeometry(18, 12), cropGuideMat);
  cropGuide.rotation.x = -Math.PI / 2;
  // 抬高到村庄地面之上，避免被地形/平台遮挡；位置仍可由编辑器整体调整。
  cropGuide.position.y = 0.78;
  cropGuide.renderOrder = 8;
  cropGuide.name = 'EarthCropAreaGuide';
  earthCropArea.add(cropGuide);

  const crops = new THREE.Group();
  crops.name = 'EarthCrops';
  earthCropArea.add(crops);
  const cropSlots = [];
  for (let i = 0; i < 15; i++) {
    const col = i % 5;
    const row = Math.floor(i / 5);
    const x = -6.2 + col * 3.1 + (rng() - 0.5) * 1.2;
    const z = -3.7 + row * 3.7 + (rng() - 0.5) * 1.1;
    const slot = LanternModels.place(crops, 'Windturbine', {
      x, z, yaw: rng() * Math.PI * 2, height: 1.15 + rng() * 0.45,
      dir: 'assets/models/'
    });
    slot.scale.setScalar(0.02);
    cropSlots.push(slot);
  }
  villageClusters.earth.cropArea = earthCropArea;
  villageClusters.earth.cropGuide = cropGuide;
  villageClusters.earth.cropGuideMat = cropGuideMat;
  villageClusters.earth.crops = crops;
  villageClusters.earth.cropSlots = cropSlots;

  // thunder vignette
  const bellTower = new THREE.Group();
  villageClusters.thunder.group.add(bellTower);
  add(bellTower, new THREE.BoxGeometry(3.4, 9, 3.4), stoneWarm, 0, 4.5, 0);
  add(bellTower, new THREE.ConeGeometry(2.6, 2.4, 4), gold, 0, 10.2, 0);
  const bellPivot = new THREE.Group();
  bellPivot.position.set(0, 9.6, 0.2);
  bellTower.add(bellPivot);
  const bell = new THREE.Mesh(new THREE.ConeGeometry(1.2, 1.8, 12, 1, true), gold);
  bell.position.y = -0.9;
  bellPivot.add(bell);
  villageClusters.thunder.bellPivot = bellPivot;
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x2b2633, emissive: 0xb08cff,
    emissiveIntensity: 0.02, roughness: 0.5 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const px = Math.cos(a) * 8, pz = Math.sin(a) * 8;
    add(villageClusters.thunder.group, new THREE.CylinderGeometry(0.14, 0.18, 5, 6),
      stoneWarm, px, 2.5, pz);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 10), lampMat);
    bulb.position.set(px, 5.2, pz);
    villageClusters.thunder.group.add(bulb);
  }
  villageClusters.thunder.bulbMat = lampMat;

  // wind vignette：石砌风车（模型自带 Mill_Blades 节点，动画沿用）
  const windmill = new THREE.Group();
  windmill.position.set(0, 0, 0);
  villageClusters.wind.group.add(windmill);
  const millBody = add(windmill, new THREE.CylinderGeometry(1.5, 2.2, 10, 8), stoneWarm, 0, 5, 0);
  const millRoof = add(windmill, new THREE.ConeGeometry(2.0, 2.1, 8), gold, 0, 10.8, 0);
  const blades = new THREE.Group();
  blades.position.set(0, 10.3, 1.3);
  windmill.add(blades);
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.35, 6.2, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x6b5a45, roughness: 0.9 }));
    b.position.y = 3.1;
    const holder = new THREE.Group();
    holder.rotation.z = (i / 4) * Math.PI * 2;
    holder.add(b);
    blades.add(holder);
  }
  millBody.userData.__editorTransient = true;
  millRoof.userData.__editorTransient = true;
  blades.userData.__editorTransient = true;
  villageClusters.wind.blades = blades;
  blades.userData.__baseQuaternion = blades.quaternion.clone();
  blades.userData.__spinAngle = 0;
  LanternModels.place(windmill, 'Village_Mill', { height: 11, onDone(slot, obj) {
    millBody.visible = false; millRoof.visible = false; blades.visible = false;
    millBody.userData.__editorObsoleteDecoration = true;
    millRoof.userData.__editorObsoleteDecoration = true;
    blades.userData.__editorObsoleteDecoration = true;
    // 接管模型自带的叶片节点，让主循环的旋转动画继续生效
    const modelBlades = obj.getObjectByName('Mill_Blades');
    if (modelBlades) {
      modelBlades.userData.__baseQuaternion = modelBlades.quaternion.clone();
      modelBlades.userData.__spinAngle = 0;
      villageClusters.wind.blades = modelBlades;
    }
  }});

  // trees（GLB 松树/阔叶树交替）
  for (let i = 0; i < 14; i++) {
    const a = rng() * Math.PI * 2, r = 9 + rng() * 22;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    LanternModels.place(village, i % 2 ? 'TreeQuaternius' : 'PineTree',
      { x, z, height: 3.4 + rng() * 2.2, yaw: rng() * Math.PI * 2 });
  }
  // 灌木点缀
  for (let i = 0; i < 6; i++) {
    const a = rng() * Math.PI * 2, r = 7 + rng() * 14;
    LanternModels.place(village, 'BushwithBerries',
      { x: Math.cos(a) * r, z: Math.sin(a) * r, height: 0.8 + rng() * 0.4, yaw: rng() * Math.PI * 2 });
  }
  // 手推车 / 市集摊 / 拱门装饰（放在场地南侧空带，避开四个分区）
  LanternModels.place(village, 'Village_Cart', { x: 0, z: 24.5, yaw: 0.5, height: 1.5 });
  LanternModels.place(village, 'Village_Market_Stand', { x: -6.5, z: 22, yaw: -0.7, height: 2.1 });
  LanternModels.place(village, 'Village_Market_Stand', { x: 6.5, z: 22, yaw: 0.9, height: 2.1 });
  LanternModels.place(village, 'Arch', { x: 13, z: 20, yaw: 0.3, height: 2.6 });
  LanternModels.place(village, 'Arch', { x: -13, z: 20, yaw: -0.5, height: 2.6 });

  // festival lanterns
  const villageFestival = new THREE.Group();
  villageFestival.visible = false;
  villageFestival.userData.lanterns = [];
  village.add(villageFestival);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 8),
      new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffd180 : 0xffb066 }));
    lantern.position.set(Math.cos(a) * 7.5, 11 + Math.sin(i * 1.7) * 1.2,
      Math.sin(a) * 7.5);
    villageFestival.add(lantern);
    villageFestival.userData.lanterns.push(lantern);
  }
  const festivalFire = new THREE.Mesh(new THREE.ConeGeometry(1.8, 4.5, 7),
    new THREE.MeshBasicMaterial({ color: 0xff8a3d, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false }));
  festivalFire.position.set(0, 2.5, 0);
  villageFestival.add(festivalFire);
  const villageFestivalLight = new THREE.PointLight(0xffb965, 0, 110, 1.8);
  villageFestivalLight.position.set(0, 14, 0);
  village.add(villageFestivalLight);

  // stars + moon
  const starPos = [];
  for (let i = 0; i < 1500; i++) {
    const r = 240 + rng() * 220;
    const a = rng() * Math.PI * 2;
    starPos.push(Math.cos(a) * r, 20 + rng() * 240, Math.sin(a) * r);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xc4d8ff, size: 0.9,
    sizeAttenuation: true, transparent: true, opacity: 0.85, fog: false, depthWrite: false }));
  scene.add(stars);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 24),
    new THREE.MeshBasicMaterial({ color: 0xfff1d0, fog: false }));
  moon.position.set(-115, 100, -205);
  scene.add(moon);
  const moonGlow = new THREE.Mesh(new THREE.SphereGeometry(14, 24, 24),
    new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.13,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  moonGlow.position.copy(moon.position);
  scene.add(moonGlow);

  // ambient embers
  const emberCount = 110;
  const emberPos = new Float32Array(emberCount * 3);
  const emberSpeed = [];
  for (let i = 0; i < emberCount; i++) {
    emberPos[i * 3] = (rng() - 0.5) * 46;
    emberPos[i * 3 + 1] = rng() * 14;
    emberPos[i * 3 + 2] = (rng() - 0.5) * 46;
    emberSpeed.push(0.2 + rng() * 0.5);
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const embers = new THREE.Points(emberGeo, new THREE.PointsMaterial({ color: 0xffb066, size: 0.09,
    transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(embers);

      return { village, villageClusters, villageFestival,
        villageFestivalLight, stars, moonGlow, embers, emberCount, emberSpeed };
    }
    return build();
  }
  global.LanternWorld = global.LanternWorld || {};
  global.LanternWorld.village = { create };
})(window);
