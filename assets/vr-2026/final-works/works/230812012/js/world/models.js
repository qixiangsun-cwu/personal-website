// 守灯人 · GLB 模型资源加载与摆放
// 用法：LanternModels.place(parent, 'PineTree', { x, z, yaw, height|width, dir, tint, onDone(slot, obj) })
//  - 统一把模型缩放到目标高度（或宽度）、底部落地、水平居中后挂到 slot 组里
//  - dir：模型所在目录（默认 plaza&village），如 'assets/models/fire/'
//  - tint：{ color, emissive, emissiveIntensity } 加载后按实例克隆材质并染色
//    （原型是共享的，直接改 onDone 里的 material 会污染所有同名模型实例）
//  - stretch：{ x, y, z } 在等比缩放基础上的附加拉伸倍率（拱门/长桌等需要非等比时用）
//  - 加载是异步的：slot 立即返回，模型就绪后才挂入（可先用灰盒兜底，onDone 里隐藏）
(function (global) {
  const DEFAULT_DIR = 'assets/models/plaza&village/';
  const ROOT_DIR = 'assets/models/';
  const FIRE_DIR = 'assets/models/fire/';
  const ADDABLE_MODELS = [
    { label: '村庄路灯 LampPost', name: 'LampPost', dir: ROOT_DIR, height: 5.8 },
    { label: '石子路 StoneWalkway', name: 'StoneWalkway', dir: ROOT_DIR, width: 5 },
    { label: '松树林 PineTrees', name: 'PineTrees', dir: ROOT_DIR, height: 5.0 },
    { label: '石墙 StoneWall', name: 'StoneWall', dir: ROOT_DIR, height: 2.6 },
    { label: '石墙塔 StoneWallTowers', name: 'StoneWallTowers', dir: ROOT_DIR, height: 6.0 },
    { label: '塔门 WallTowersDoor', name: 'WallTowersDoor', dir: ROOT_DIR, height: 6.2 },
    { label: '风力机 Windturbine', name: 'Windturbine', dir: ROOT_DIR, height: 3.2 },
    { label: '麦穗 Wheat', name: 'Wheat', dir: ROOT_DIR, height: 1.15 },
    { label: '拱门 Arch', name: 'Arch', dir: DEFAULT_DIR, height: 3.0 },
    { label: '村屋 1', name: 'Village_House1', dir: DEFAULT_DIR, height: 5.2 },
    { label: '村屋 2', name: 'Village_House2', dir: DEFAULT_DIR, height: 5.2 },
    { label: '村屋 3', name: 'Village_House3', dir: DEFAULT_DIR, height: 5.2 },
    { label: '村屋 4', name: 'Village_House4', dir: DEFAULT_DIR, height: 5.2 },
    { label: '村中风车', name: 'Village_Mill', dir: DEFAULT_DIR, height: 11 },
    { label: '松树', name: 'PineTree', dir: DEFAULT_DIR, height: 4.2 },
    { label: '阔叶树', name: 'TreeQuaternius', dir: DEFAULT_DIR, height: 4.2 },
    { label: '浆果灌木', name: 'BushwithBerries', dir: DEFAULT_DIR, height: 0.9 },
    { label: '手推车', name: 'Village_Cart', dir: DEFAULT_DIR, height: 1.5 },
    { label: '市集摊位', name: 'Village_Market_Stand', dir: DEFAULT_DIR, height: 2.1 },
    { label: '元素晶体', name: 'crystal', dir: DEFAULT_DIR, height: 1.2 },
    { label: '火灯', name: 'lantern', dir: FIRE_DIR, height: 1.2 },
    { label: '石像', name: 'stone_statue', dir: FIRE_DIR, height: 2.5 },
    { label: '火把架', name: 'wall_torch_holder', dir: FIRE_DIR, height: 1.4 }
  ];
  const loader = new THREE.GLTFLoader();
  const protos = {};      // 已加载原型
  const pending = {};     // 加载中的回调队列

  function load(name, cb, dir) {
    dir = dir || DEFAULT_DIR;
    const key = dir + '|' + name;
    if (protos[key]) { cb(protos[key].clone(true)); return; }
    (pending[key] = pending[key] || []).push(cb);
    if (pending[key].length > 1) return;           // 已有请求在跑
    loader.load(dir + encodeURIComponent(name) + '.glb', gltf => {
      protos[key] = gltf.scene;
      const q = pending[key]; delete pending[key];
      q.forEach(fn => fn(gltf.scene.clone(true)));
    }, undefined, err => {
      console.warn('[models] 加载失败:', key, err && (err.message || err));
      const q = pending[key]; delete pending[key];
      q.forEach(fn => fn(null));
    });
  }

  function applyTint(root, tint) {
    root.traverse(o => {
      if (!o.isMesh || !o.material) return;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
        const c = m.clone();
        if (tint.color !== undefined && c.color) c.color.setHex(tint.color);
        if (tint.emissive !== undefined && c.emissive) {
          c.emissive.setHex(tint.emissive);
          c.emissiveIntensity = tint.emissiveIntensity !== undefined ?
            tint.emissiveIntensity : 0.45;
        }
        o.material = Array.isArray(o.material) ?
          o.material.map(old => old === m ? c : old) : c;
      });
    });
  }

  function place(parent, name, opts) {
    opts = opts || {};
    const slot = new THREE.Group();
    slot.name = name || 'ModelGroup';
    slot.userData.__editorGroup = true;
    slot.userData.__editorName = name || 'ModelGroup';
    slot.position.set(opts.x || 0, opts.y || 0, opts.z || 0);
    slot.rotation.y = opts.yaw || 0;
    parent.add(slot);
    load(name, obj => {
      if (!obj) { if (opts.onFail) opts.onFail(); return; }
      const box = new THREE.Box3().setFromObject(obj);
      const size = box.getSize(new THREE.Vector3());
      let s = 1;
      if (opts.height) s = opts.height / Math.max(1e-4, size.y);
      else if (opts.width) s = opts.width / Math.max(1e-4, size.x);
      obj.scale.setScalar(s);
      if (opts.stretch) {
        obj.scale.x *= opts.stretch.x !== undefined ? opts.stretch.x : 1;
        obj.scale.y *= opts.stretch.y !== undefined ? opts.stretch.y : 1;
        obj.scale.z *= opts.stretch.z !== undefined ? opts.stretch.z : 1;
      }
      const box2 = new THREE.Box3().setFromObject(obj);
      const c = box2.getCenter(new THREE.Vector3());
      obj.position.x -= c.x;
      obj.position.z -= c.z;
      obj.position.y -= box2.min.y;                 // 底部落地
      if (opts.tint) applyTint(obj, opts.tint);
      slot.add(obj);
      if (opts.onDone) opts.onDone(slot, obj);
    }, opts.dir);
    return slot;
  }

  global.LanternModels = { load, place, ADDABLE_MODELS };
})(window);
