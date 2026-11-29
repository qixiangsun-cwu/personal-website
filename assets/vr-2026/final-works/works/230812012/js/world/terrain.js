// 守灯人 · 外围地形：夜色草地（一个 draw call）
// 山体：等待低模 GLB 模型替换 —— 放入 assets/models/terrain/ 后在此用
// LanternModels.place(scene, '山体模型名', { height/width, x, z, yaw, dir: 'assets/models/terrain/' }) 摆放
(function (global) {
  global.LanternWorld = global.LanternWorld || {};
  function create(ctx) {
    const { THREE, scene, rng } = ctx;

    function build() {
      // ---------- 草地（纹理与广场共用：LanternWorld.makeGrassTexture） ----------
      const grassTex = global.LanternWorld.makeGrassTexture(rng, THREE);
      const grass = new THREE.Mesh(new THREE.CircleGeometry(240, 56),
        new THREE.MeshStandardMaterial({ map: grassTex, color: 0x8fa080,
          roughness: 1, metalness: 0 }));
      grass.rotation.x = -Math.PI / 2;
      grass.position.y = -0.52;
      grass.receiveShadow = true;
      scene.add(grass);

      // ---------- 环形山体：ValleyTerrain 环形山谷模型 ----------
      // 模型剖面（原始 300×300×159）：内圈丘陵从 r≈30 就起伏，山墙 r≈105 起升，
      // 而场景内容最远 r≈98 —— 深下沉方案：谷底+内圈丘陵藏到草地之下，只露外围山峰；
      // 三份模型每 120° 一份拼满整环。下沉 -20 时可见起点推到 r≈126，
      // 四座神殿（最远角 r≈93）、村庄、广场全部留出 30m 以上余量
      const M_DIR = 'assets/models/terrain/';
      const MT = { x: 0, z: -38, span: 420, yScale: 0.42, sink: -20 };
      function placeMountain(yaw, dy) {
        LanternModels.load('ValleyTerrain', obj => {
          if (!obj) return;
          const box = new THREE.Box3().setFromObject(obj);
          const size = box.getSize(new THREE.Vector3());
          const s = MT.span / Math.max(size.x, size.z);
          obj.scale.set(s, s * MT.yScale, s);
          const box2 = new THREE.Box3().setFromObject(obj);
          const c = box2.getCenter(new THREE.Vector3());
          obj.position.x -= c.x;
          obj.position.z -= c.z;
          obj.position.y -= box2.min.y;
          // 夜色染色：按实例克隆材质；轻度压暗+偏冷，保留模型原本的绿色山坡与雪顶层次
          obj.traverse(o => {
            if (!o.isMesh || !o.material) return;
            (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
              const nm = m.clone();
              nm.color.setHex(0xaab6c2);
              o.material = nm;
            });
          });
          const slot = new THREE.Group();
          slot.position.set(MT.x, MT.sink + dy, MT.z);
          slot.rotation.y = yaw;
          slot.add(obj);
          scene.add(slot);
        }, M_DIR);
      }
      placeMountain(0, 0);
      placeMountain(Math.PI * 2 / 3, -0.08);
      placeMountain(Math.PI * 4 / 3, -0.04);

      return { grass };
    }
    return build();
  }
  // 夜色草地纹理（512 Canvas：深绿底 + 色斑 + 草叶噪点），供外围大地与广场共用
  global.LanternWorld.makeGrassTexture = function (rng, THREE) {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = '#1e2a1c';
    g.fillRect(0, 0, 512, 512);
    // 深浅草色斑块
    for (let i = 0; i < 26; i++) {
      const x = rng() * 512, y = rng() * 512, r = 30 + rng() * 90;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      const tone = rng() < 0.5 ? '34,46,30' : '26,36,26';
      grad.addColorStop(0, `rgba(${tone},0.5)`);
      grad.addColorStop(1, `rgba(${tone},0)`);
      g.fillStyle = grad;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    // 草叶噪点
    for (let i = 0; i < 2600; i++) {
      const l = 55 + rng() * 45;
      g.strokeStyle = `rgba(${l + 18},${l + 34},${l * 0.62},${0.16 + rng() * 0.2})`;
      g.lineWidth = 1;
      const x = rng() * 512, y = rng() * 512;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rng() - 0.5) * 3, y - 2.5 - rng() * 3); g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(9, 9);
    tex.anisotropy = 4;
    return tex;
  };

  global.LanternWorld.terrain = { create };
})(window);
