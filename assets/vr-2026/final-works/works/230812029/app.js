/* =========================================================================
   山海阁 · 五兽归位   ——  单页 WebXR 风格场景（桌面浏览器可玩）
   ========================================================================= */
(function () {
  'use strict';

  if (typeof THREE === 'undefined') {
    document.body.innerHTML =
      '<div style="color:#e8dcc2;padding:60px;font-family:serif;line-height:2">' +
      'three.min.js 未能加载。<br>请确认 three.min.js 与 index.html 位于同一目录。</div>';
    return;
  }

  var $ = function (id) { return document.getElementById(id); };

  /* ---------------------------------------------------------------- 配置 */
  var CFG = {
    roomW: 24, roomD: 16, roomH: 7.2,
    eye: 1.62, speed: 3.3, runMul: 1.65, reach: 5.2,
    mouseSens: 0.0021
  };

  /* ---------------------------------------------------------------- 音效 */
  var Sfx = {
    ctx: null, _noise: null,
    init: function () {
      if (!this.ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    },
    noiseBuffer: function (dur) {
      if (this._noise) return this._noise;
      var ctx = this.ctx, len = Math.floor(ctx.sampleRate * (dur || 1));
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._noise = buf;
      return buf;
    },
    bell: function (freq, vol) {
      var ctx = this.ctx; if (!ctx) return;
      var t0 = ctx.currentTime;
      var out = ctx.createGain();
      out.gain.value = vol || 0.42;
      out.connect(ctx.destination);
      var parts = [[1, 1], [2.02, 0.52], [2.98, 0.36], [4.13, 0.22], [5.44, 0.14], [7.1, 0.08]];
      for (var i = 0; i < parts.length; i++) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = freq * parts[i][0];
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(parts[i][1], t0 + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.2 / Math.sqrt(parts[i][0] + 0.5));
        o.connect(g); g.connect(out);
        o.start(t0); o.stop(t0 + 3.4);
      }
      var ns = ctx.createBufferSource(); ns.buffer = this.noiseBuffer(0.4);
      var bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
      bp.frequency.value = freq * 3.2; bp.Q.value = 1.1;
      var ng = ctx.createGain();
      ng.gain.setValueAtTime(0.22, t0);
      ng.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
      ns.connect(bp); bp.connect(ng); ng.connect(out); ns.start(t0); ns.stop(t0 + 0.3);
    },
    blip: function (f, dur, type, vol) {
      var ctx = this.ctx; if (!ctx) return;
      var t0 = ctx.currentTime;
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol || 0.18, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + (dur || 0.22));
      o.connect(g); g.connect(ctx.destination);
      o.start(t0); o.stop(t0 + (dur || 0.22) + 0.05);
    },
    pickup: function () { this.blip(880, 0.16, 'triangle', 0.12); },
    ok: function () {
      var self = this;
      this.blip(659, 0.5, 'sine', 0.12);
      setTimeout(function () { self.blip(988, 0.8, 'sine', 0.1); }, 110);
    },
    error: function () { this.blip(150, 0.3, 'sawtooth', 0.08); },
    click: function () { this.blip(1200, 0.07, 'square', 0.05); },
    drawer: function () {
      var ctx = this.ctx; if (!ctx) return;
      var t0 = ctx.currentTime;
      var ns = ctx.createBufferSource(); ns.buffer = this.noiseBuffer(0.6);
      var f = ctx.createBiquadFilter(); f.type = 'bandpass';
      f.frequency.setValueAtTime(420, t0);
      f.frequency.exponentialRampToValueAtTime(1300, t0 + 0.35);
      f.Q.value = 2;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.14, t0 + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
      ns.connect(f); f.connect(g); g.connect(ctx.destination);
      ns.start(t0); ns.stop(t0 + 0.5);
    },
    unlock: function () {
      var self = this;
      this.blip(2400, 0.08, 'square', 0.06);
      setTimeout(function () { self.blip(1400, 0.12, 'square', 0.05); }, 90);
      setTimeout(function () { self.blip(700, 0.9, 'sine', 0.1); }, 170);
    },
    shutter: function () {
      var self = this;
      this.blip(3000, 0.03, 'square', 0.07);
      setTimeout(function () { self.blip(1600, 0.05, 'square', 0.05); }, 55);
    },
    rumble: function () {
      var ctx = this.ctx; if (!ctx) return;
      var t0 = ctx.currentTime;
      var ns = ctx.createBufferSource(); ns.buffer = this.noiseBuffer(3.6);
      ns.loop = true;
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.setValueAtTime(260, t0);
      lp.frequency.linearRampToValueAtTime(90, t0 + 3.4);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.3, t0 + 0.5);
      g.gain.linearRampToValueAtTime(0.16, t0 + 2.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.6);
      ns.connect(lp); lp.connect(g); g.connect(ctx.destination);
      ns.start(t0); ns.stop(t0 + 3.7);
    },
    teleport: function () { this.blip(520, 0.28, 'sine', 0.07); },
    lantern: function () { this.blip(320, 0.5, 'sine', 0.04); }
  };

  /* ------------------------------------------------------------ 画布贴图 */
  function cv(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  function tex(canvas, rx, ry) {
    var t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx || 1, ry || 1);
    t.anisotropy = 8;
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function woodFloorCanvas() {
    var c = cv(512, 512), g = c.getContext('2d');
    g.fillStyle = '#241a12'; g.fillRect(0, 0, 512, 512);
    for (var y = 0; y < 512; y += 64) {
      var v = 30 + Math.random() * 16;
      g.fillStyle = 'rgb(' + (v + 22) + ',' + (v + 4) + ',' + (v - 6) + ')';
      g.fillRect(0, y, 512, 62);
      for (var i = 0; i < 46; i++) {
        g.strokeStyle = 'rgba(0,0,0,' + (0.05 + Math.random() * 0.14) + ')';
        var yy = y + Math.random() * 62;
        g.beginPath(); g.moveTo(0, yy);
        g.bezierCurveTo(160, yy + Math.random() * 8 - 4, 340, yy + Math.random() * 8 - 4, 512, yy);
        g.stroke();
      }
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, y + 62, 512, 2);
      g.fillRect(Math.floor(Math.random() * 4) * 128 + 34, y, 2, 62);
    }
    return c;
  }

  function stoneCanvas() {
    var c = cv(512, 512), g = c.getContext('2d');
    g.fillStyle = '#1c1a17'; g.fillRect(0, 0, 512, 512);
    var bh = 64, bw = 128;
    for (var row = 0; row < 8; row++) {
      var off = (row % 2) * bw / 2;
      for (var col = -1; col < 5; col++) {
        var x = col * bw + off, y = row * bh, v = 34 + Math.random() * 15;
        g.fillStyle = 'rgb(' + v + ',' + (v - 1) + ',' + (v - 5) + ')';
        g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
        for (var i = 0; i < 90; i++) {
          g.fillStyle = 'rgba(255,' + Math.floor(230 + Math.random() * 25) + ',200,.045)';
          g.fillRect(x + Math.random() * bw, y + Math.random() * bh, 1.6, 1.6);
        }
      }
    }
    return c;
  }

  function bookRowCanvas() {
    var c = cv(512, 128), g = c.getContext('2d');
    g.fillStyle = '#0d0a07'; g.fillRect(0, 0, 512, 128);
    var pal = ['#5a2a1c', '#3a4a2c', '#4b3a20', '#2c3a48', '#59191a', '#6a5126', '#32413a', '#492e3e', '#3f3220'];
    var x = 0;
    while (x < 512) {
      var w = 8 + Math.random() * 15, h = 68 + Math.random() * 52, y = 128 - h;
      g.fillStyle = pal[(Math.random() * pal.length) | 0];
      g.fillRect(x, y, w - 1.5, h);
      g.fillStyle = 'rgba(214,180,110,.22)';
      g.fillRect(x, y + 9, w - 1.5, 2.4);
      g.fillRect(x, y + h - 15, w - 1.5, 2.4);
      g.fillStyle = 'rgba(255,232,190,.06)';
      g.fillRect(x, y, 1.6, h);
      x += w;
    }
    return c;
  }

  function scrollCanvas() {
    var c = cv(640, 420), g = c.getContext('2d');
    g.fillStyle = '#d9caa7'; g.fillRect(0, 0, 640, 420);
    for (var i = 0; i < 3000; i++) {
      g.fillStyle = 'rgba(120,96,64,' + (Math.random() * 0.05) + ')';
      g.fillRect(Math.random() * 640, Math.random() * 420, 2, 1);
    }
    g.strokeStyle = 'rgba(60,42,24,.5)'; g.lineWidth = 3;
    g.strokeRect(22, 22, 596, 376);
    g.fillStyle = '#2a1a10';
    g.font = '40px "KaiTi","STKaiti","SimSun",serif';
    g.textAlign = 'center';
    var title = '山海經五獸歸位';
    for (var j = 0; j < title.length; j++) g.fillText(title[j], 552, 84 + j * 46);
    g.font = '26px "KaiTi","STKaiti","SimSun",serif';
    g.fillStyle = 'rgba(60,38,20,.55)';
    for (var col = 0; col < 5; col++) {
      for (var row = 0; row < 9; row++) {
        g.fillRect(120 + col * 78, 92 + row * 26, 40 + Math.random() * 12, 3);
      }
    }
    g.fillStyle = '#8e2b22'; g.beginPath(); g.arc(96, 340, 30, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#e8dcc2'; g.font = '22px "KaiTi","SimSun",serif';
    g.fillText('歸', 96, 348);
    return c;
  }

  function textTexture(str, sub, opt) {
    opt = opt || {};
    var w = opt.w || 512, h = opt.h || 256;
    var c = cv(w, h), g = c.getContext('2d');
    g.fillStyle = opt.bg || '#2a2118'; g.fillRect(0, 0, w, h);
    if (opt.border !== false) {
      g.strokeStyle = 'rgba(198,158,96,.45)'; g.lineWidth = 6;
      g.strokeRect(9, 9, w - 18, h - 18);
    }
    for (var i = 0; i < 1400; i++) {
      g.fillStyle = 'rgba(255,238,200,' + (Math.random() * 0.035) + ')';
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = opt.color || '#e8d2a0';
    g.font = (opt.weight || '400') + ' ' + (opt.size || 96) + 'px "KaiTi","STKaiti","SimSun",serif';
    g.fillText(str, w / 2, sub ? h * 0.42 : h * 0.5);
    if (sub) {
      g.fillStyle = opt.subColor || 'rgba(200,170,120,.7)';
      g.font = (opt.subSize || 32) + 'px "KaiTi","SimSun",serif';
      g.fillText(sub, w / 2, h * 0.68);
    }
    return c;
  }

  function panelCanvas() {
    var c = cv(512, 320), g = c.getContext('2d');
    g.fillStyle = '#231a12'; g.fillRect(0, 0, 512, 320);
    for (var i = 0; i < 30; i++) {
      g.strokeStyle = 'rgba(0,0,0,' + (0.05 + Math.random() * 0.1) + ')';
      g.lineWidth = 1 + Math.random() * 2;
      g.beginPath();
      var y = Math.random() * 320;
      g.moveTo(0, y); g.bezierCurveTo(170, y + 8, 330, y - 8, 512, y);
      g.stroke();
    }
    g.strokeStyle = 'rgba(190,150,90,.4)'; g.lineWidth = 4;
    g.strokeRect(16, 16, 480, 288);
    // 铜牌按钮
    var cx = 256, cy = 190, r = 62;
    var grd = g.createRadialGradient(cx - 16, cy - 18, 8, cx, cy, r);
    grd.addColorStop(0, '#e9c483'); grd.addColorStop(1, '#8f6a35');
    g.fillStyle = grd; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(50,34,16,.7)'; g.lineWidth = 3; g.stroke();
    g.fillStyle = '#231a10'; g.font = '34px "KaiTi","SimSun",serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('拍照', cx, cy + 2);
    g.fillStyle = 'rgba(230,206,158,.75)';
    g.font = '26px "KaiTi","SimSun",serif';
    g.fillText('相 · 册', cx, 70);
    return c;
  }

  /* ------------------------------------------------------------ 材质快捷 */
  function M(color, o) {
    o = o || {};
    return new THREE.MeshStandardMaterial({
      color: color,
      roughness: o.roughness !== undefined ? o.roughness : 0.78,
      metalness: o.metalness !== undefined ? o.metalness : 0.05,
      emissive: o.emissive !== undefined ? o.emissive : color,
      emissiveIntensity: o.emissiveIntensity !== undefined ? o.emissiveIntensity : 0.05,
      flatShading: !!o.flat,
      side: o.side || THREE.FrontSide,
      transparent: !!o.transparent,
      opacity: o.opacity !== undefined ? o.opacity : 1
    });
  }

  function addMesh(parent, geo, material, pos, rot, scl) {
    var m = new THREE.Mesh(geo, material);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    if (scl) m.scale.set(scl[0], scl[1], scl[2]);
    parent.add(m);
    return m;
  }

  /* ------------------------------------------------------ 模型资产加载 */
  // 所有造型均为 assets/models 下的 GLB 资产；本文件内置一个精简 GLB 解析器，
  // 不依赖 three 的 examples 模块，可完全离线运行。
  var MODEL_FILES = {
    jiuweihu: 'assets/models/jiuweihu.glb',
    bifang: 'assets/models/bifang.glb',
    luwu: 'assets/models/luwu.glb',
    wenyao: 'assets/models/wenyao.glb',
    qiongqi: 'assets/models/qiongqi.glb',
    censer: 'assets/models/censer.glb',
    bell: 'assets/models/bell.glb'
  };
  // 归一化后的目标高度（米）
  var MODEL_H = {
    jiuweihu: 0.52, bifang: 0.66, luwu: 0.55,
    wenyao: 0.36, qiongqi: 0.54, censer: 0.42, bell: 0.33
  };

  var Models = { data: {}, loaded: 0, total: 0, ready: false };

  function base64ToBuffer(data) {
    var comma = data.indexOf(',');
    var b64 = comma >= 0 ? data.slice(comma + 1) : data;
    var raw = atob(b64);
    var bytes = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes.buffer;
  }

  function parseGLB(buffer) {
    var dv = new DataView(buffer);
    if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('不是 GLB 文件');
    var jsonLen = dv.getUint32(12, true);
    var jsonStart = 20;
    var gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, jsonStart, jsonLen)));
    var binHead = jsonStart + jsonLen;
    var binLen = dv.getUint32(binHead, true);
    var bin = buffer.slice(binHead + 8, binHead + 8 + binLen);

    function accArray(index) {
      var acc = gltf.accessors[index];
      var view = gltf.bufferViews[acc.bufferView];
      var comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
      var total = acc.count * comps;
      var off = (view.byteOffset || 0) + (acc.byteOffset || 0);
      if (acc.componentType === 5126) return new Float32Array(bin, off, total);
      if (acc.componentType === 5123) return new Uint16Array(bin, off, total);
      if (acc.componentType === 5125) return new Uint32Array(bin, off, total);
      throw new Error('不支持的组件类型 ' + acc.componentType);
    }

    var matCache = {};
    function materialOf(i) {
      if (i === undefined) return new THREE.MeshStandardMaterial({ color: 0x8a7a66 });
      if (matCache[i]) return matCache[i];
      var def = gltf.materials[i] || {};
      var p = def.pbrMetallicRoughness || {};
      var base = p.baseColorFactor || [1, 1, 1, 1];
      var em = def.emissiveFactor || [0, 0, 0];
      var intensity = (def.extras && def.extras.emissiveIntensity !== undefined)
        ? def.extras.emissiveIntensity : 1;
      var m = new THREE.MeshStandardMaterial({
        color: new THREE.Color(base[0], base[1], base[2]),
        metalness: p.metallicFactor !== undefined ? p.metallicFactor : 0.06,
        roughness: p.roughnessFactor !== undefined ? p.roughnessFactor : 0.72,
        emissive: new THREE.Color(em[0], em[1], em[2]),
        emissiveIntensity: intensity,
        side: def.doubleSided ? THREE.DoubleSide : THREE.FrontSide
      });
      matCache[i] = m;
      return m;
    }

    var root = new THREE.Group();
    root.name = 'glb';
    function buildNode(index, parent) {
      var n = gltf.nodes[index];
      var obj = new THREE.Group();
      if (n.name) obj.name = n.name;
      if (n.mesh !== undefined) {
        gltf.meshes[n.mesh].primitives.forEach(function (prim) {
          var geo = new THREE.BufferGeometry();
          geo.setAttribute('position',
            new THREE.BufferAttribute(accArray(prim.attributes.POSITION), 3));
          if (prim.attributes.NORMAL !== undefined) {
            geo.setAttribute('normal', new THREE.BufferAttribute(accArray(prim.attributes.NORMAL), 3));
          } else {
            geo.computeVertexNormals();
          }
          if (prim.indices !== undefined) {
            geo.setIndex(new THREE.BufferAttribute(accArray(prim.indices), 1));
          }
          obj.add(new THREE.Mesh(geo, materialOf(prim.material)));
        });
      }
      if (n.translation) obj.position.fromArray(n.translation);
      if (n.rotation) obj.quaternion.fromArray(n.rotation);
      if (n.scale) obj.scale.fromArray(n.scale);
      parent.add(obj);
      if (n.children) n.children.forEach(function (c) { buildNode(c, obj); });
    }
    if (gltf.scenes && gltf.scenes[gltf.scene || 0]) {
      gltf.scenes[gltf.scene || 0].nodes.forEach(function (i) { buildNode(i, root); });
    } else {
      buildNode(0, root);
    }
    return root;
  }

  var _box = new THREE.Box3(), _size = new THREE.Vector3(), _center = new THREE.Vector3();
  function fitModel(model, targetH) {
    _box.setFromObject(model);
    _box.getSize(_size);
    var s = targetH / Math.max(0.0001, _size.y);
    model.scale.multiplyScalar(s);
    _box.setFromObject(model);
    _box.getCenter(_center);
    model.position.x -= _center.x;
    model.position.z -= _center.z;
    model.position.y -= _box.min.y;
  }

  function collectMats(obj) {
    var list = [];
    obj.traverse(function (o) { if (o.isMesh) list.push(o.material); });
    return list;
  }

  function setAssetStatus(text) {
    var el = $('assetStatus');
    if (el) el.textContent = text;
  }

  function loadModels() {
    var keys = Object.keys(MODEL_FILES);
    Models.total = keys.length;
    setAssetStatus('模型资产 载入中 0 / ' + Models.total);
    keys.forEach(function (key) { loadModel(key); });
  }

  function loadModel(key) {
    var done = function (buffer) {
      if (buffer && !Models.data[key]) {
        try { Models.data[key] = parseGLB(buffer); }
        catch (err) { console.warn('[模型] 解析失败 ' + key, err); }
      }
      Models.loaded++;
      setAssetStatus('模型资产 ' + Models.loaded + ' / ' + Models.total);
      if (Models.loaded >= Models.total) {
        Models.ready = true;
        applyModels();
        setAssetStatus('模型资产 ' + Models.total + ' / ' + Models.total + ' 已就绪');
      }
    };
    var fallback = function () {
      var pack = window.SHANHAI_MODELS;
      if (pack && pack[key]) {
        try { done(base64ToBuffer(pack[key])); return; } catch (err) { /* ignore */ }
      }
      done(null);
    };
    try {
      fetch(MODEL_FILES[key]).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.arrayBuffer();
      }).then(done).catch(fallback);
    } catch (err) {
      fallback();
    }
  }

  function applyModels() {
    for (var i = 0; i < beasts.length; i++) {
      applyBeastModel(beasts[i], beasts[i].userData.key);
    }
    applyBellModels();
    applyCenserModel();
  }

  function applyBeastModel(beast, key) {
    var proto = Models.data[key];
    if (!proto) return;
    while (beast.children.length) beast.remove(beast.children[0]);
    var inst = proto.clone(true);
    inst.name = 'beast_' + key;
    fitModel(inst, MODEL_H[key] || 0.5);
    beast.add(inst);
    beast.userData.mats = collectMats(inst);

    var anim = {
      head: inst.getObjectByName('head') || null,
      tail: inst.getObjectByName('tail') || null,
      wingL: inst.getObjectByName('wingL') || null,
      wingR: inst.getObjectByName('wingR') || null,
      seed: Math.random() * 6.28,
      base: {}
    };
    ['head', 'tail', 'wingL', 'wingR'].forEach(function (n) {
      if (anim[n]) anim.base[n] = anim[n].rotation.clone();
    });
    beast.userData.anim = anim;
  }

  function applyBellModels() {
    var proto = Models.data.bell;
    if (!proto) return;
    for (var i = 0; i < bells.length; i++) {
      var b = bells[i];
      if (b.userData.glbBody) continue;
      if (b.userData.body) b.remove(b.userData.body);
      var inst = proto.clone(true);
      var r = b.userData.radius || 0.16;
      inst.scale.setScalar(r * 6.4);
      inst.position.y = -0.33 * r * 6.4 + 0.02;
      b.add(inst);
      b.userData.glbBody = inst;
      b.userData.mats = collectMats(inst);
    }
  }

  function applyCenserModel() {
    var cp = platform.censer;
    var proto = Models.data.censer;
    if (!cp || !proto || cp.userData.glb) return;
    if (cp.userData.temp) cp.remove(cp.userData.temp);
    var inst = proto.clone(true);
    fitModel(inst, MODEL_H.censer);
    cp.add(inst);
    cp.userData.glb = inst;
  }

  /* -------------------------------------------------------- 渲染器 / 场景 */
  var canvas = $('c');
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080706);
  scene.fog = new THREE.FogExp2(0x090705, 0.036);

  var camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.05, 90);
  camera.rotation.order = 'YXZ';
  camera.position.set(0, CFG.eye, 5.6);
  scene.add(camera);

  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  /* ------------------------------------------------------------- 灯光 */
  scene.add(new THREE.AmbientLight(0x3a3128, 0.62));
  var hemi = new THREE.HemisphereLight(0x2a2115, 0x0a0806, 0.45);
  scene.add(hemi);

  var centerLight = new THREE.PointLight(0xffc07a, 2.7, 20, 1.8);
  centerLight.position.set(0, 5.4, 0.6);
  scene.add(centerLight);

  var fillLight = new THREE.PointLight(0x7a6a9a, 1.1, 18, 2);
  fillLight.position.set(0, 2.2, 6.6);
  scene.add(fillLight);

  var backLight = new THREE.PointLight(0xffc98a, 2.6, 18, 1.8);
  backLight.position.set(0, 3.4, -4.4);
  scene.add(backLight);

  /* ------------------------------------------------------- 场景基础构建 */
  var world = new THREE.Group();
  scene.add(world);

  var stoneMat = new THREE.MeshStandardMaterial({
    map: tex(stoneCanvas(), 1, 1), color: 0x7d776d, roughness: 0.96, metalness: 0.03
  });
  var stoneMat2 = new THREE.MeshStandardMaterial({
    map: tex(stoneCanvas(), 1, 1), color: 0x8f887b, roughness: 0.9, metalness: 0.04
  });
  var woodMat = M(0x3a2a1d, { roughness: 0.85 });
  var darkWood = M(0x241a10, { roughness: 0.9 });
  var bronzeMat = M(0x87662f, { roughness: 0.46, metalness: 0.34, emissiveIntensity: 0.07 });
  var bronzeDark = M(0x4a3719, { roughness: 0.58, metalness: 0.24, emissiveIntensity: 0.03 });

  function buildRoom() {
    var floorTex = tex(woodFloorCanvas(), 9, 6);
    var floor = new THREE.Mesh(
      new THREE.PlaneGeometry(CFG.roomW, CFG.roomD),
      new THREE.MeshStandardMaterial({ map: floorTex, color: 0xa89a86, roughness: 0.95, metalness: 0.02 })
    );
    floor.rotation.x = -Math.PI / 2;
    world.add(floor);

    var wallTX = function () { return tex(stoneCanvas(), 4, 2); };
    var wallMat = new THREE.MeshStandardMaterial({ map: wallTX(), color: 0x8d877d, roughness: 0.96 });
    var wallMat2 = new THREE.MeshStandardMaterial({ map: wallTX(), color: 0x8d877d, roughness: 0.96 });

    var back = new THREE.Mesh(new THREE.PlaneGeometry(CFG.roomW, CFG.roomH), wallMat);
    back.position.set(0, CFG.roomH / 2, -CFG.roomD / 2);
    world.add(back);

    var left = new THREE.Mesh(new THREE.PlaneGeometry(CFG.roomD, CFG.roomH), wallMat2);
    left.position.set(-CFG.roomW / 2, CFG.roomH / 2, 0);
    left.rotation.y = Math.PI / 2;
    world.add(left);

    var right = new THREE.Mesh(new THREE.PlaneGeometry(CFG.roomD, CFG.roomH), wallMat2);
    right.position.set(CFG.roomW / 2, CFG.roomH / 2, 0);
    right.rotation.y = -Math.PI / 2;
    world.add(right);

    // 前墙：中间留门洞 x∈[-3,3] y∈[0,5.2]
    var fl = new THREE.Mesh(new THREE.PlaneGeometry(9, CFG.roomH), wallMat);
    fl.position.set(-7.5, CFG.roomH / 2, CFG.roomD / 2); fl.rotation.y = Math.PI;
    world.add(fl);

    var fr = new THREE.Mesh(new THREE.PlaneGeometry(9, CFG.roomH), wallMat);
    fr.position.set(7.5, CFG.roomH / 2, CFG.roomD / 2); fr.rotation.y = Math.PI;
    world.add(fr);

    var lintel = new THREE.Mesh(new THREE.PlaneGeometry(6, 2.0), wallMat);
    lintel.position.set(0, 6.2, CFG.roomD / 2); lintel.rotation.y = Math.PI;
    world.add(lintel);

    // 顶部
    var ceil = new THREE.Mesh(new THREE.PlaneGeometry(CFG.roomW, CFG.roomD), M(0x14100c, { roughness: 1 }));
    ceil.position.y = CFG.roomH; ceil.rotation.x = Math.PI / 2;
    world.add(ceil);

    for (var i = 0; i < 5; i++) {
      var beam = addMesh(world, new THREE.BoxGeometry(CFG.roomW, 0.3, 0.42), darkWood,
        [0, CFG.roomH - 0.22, -6 + i * 3]);
      beam.material = darkWood;
    }

    // 立柱
    var columns = [[-11.3, -6.6], [11.3, -6.6], [-11.3, 6.6], [11.3, 6.6]];
    columns.forEach(function (p) {
      var col = addMesh(world, new THREE.CylinderGeometry(0.22, 0.25, CFG.roomH, 12), M(0x2c1e14, { roughness: 0.85 }),
        [p[0], CFG.roomH / 2, p[1]]);
      var base = addMesh(world, new THREE.CylinderGeometry(0.34, 0.38, 0.24, 12), stoneMat,
        [p[0], 0.12, p[1]]);
    });

    // 匾额
    var plaqueCv = textTexture('山海閣', null, { w: 512, h: 200, size: 108, bg: '#191108', color: '#f2d49b' });
    var plaque = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.33),
      new THREE.MeshStandardMaterial({ map: tex(plaqueCv), color: 0xffffff, roughness: 0.86 }));
    plaque.position.set(0, 4.5, -CFG.roomD / 2 + 0.13);
    world.add(plaque);
    addMesh(world, new THREE.BoxGeometry(3.72, 1.6, 0.08), darkWood, [0, 4.5, -CFG.roomD / 2 + 0.06]);
  }

  /* -------------------------------------------------------------- 灯笼 */
  var lanterns = [];
  function buildLanterns() {
    var spots = [[-8.4, -3.4], [-8.4, 2.6], [8.4, -3.4], [8.4, 2.6]];
    spots.forEach(function (s) {
      var g = new THREE.Group();
      g.position.set(s[0], 0, s[1]);
      addMesh(g, new THREE.CylinderGeometry(0.014, 0.014, 2.3, 6), darkWood, [0, 5.95, 0]);
      addMesh(g, new THREE.CylinderGeometry(0.09, 0.09, 0.06, 10), darkWood, [0, 4.78, 0]);
      var paperMat = new THREE.MeshStandardMaterial({
        color: 0x2e2318, emissive: 0xff9440, emissiveIntensity: 0,
        roughness: 0.9, transparent: true, opacity: 0.94
      });
      var paper = addMesh(g, new THREE.BoxGeometry(0.48, 0.66, 0.48), paperMat, [0, 4.4, 0]);
      var rib = [];
      for (var i = 0; i < 4; i++) {
        var a = i * Math.PI / 2 + Math.PI / 4;
        rib.push(addMesh(g, new THREE.BoxGeometry(0.03, 0.68, 0.03), darkWood,
          [Math.cos(a) * 0.245, 4.4, Math.sin(a) * 0.245]));
      }
      addMesh(g, new THREE.CylinderGeometry(0.16, 0.1, 0.1, 8), darkWood, [0, 4.06, 0]);
      addMesh(g, new THREE.BoxGeometry(0.05, 0.16, 0.05), M(0xb5321f, { emissive: 0x8a1d10 }), [0, 3.93, 0]);

      var light = new THREE.PointLight(0xffab5c, 0, 8.5, 1.6);
      light.position.set(0, 4.3, 0);
      g.add(light);

      world.add(g);
      lanterns.push({ group: g, paper: paperMat, light: light, lit: false, x: s[0], z: s[1], flick: Math.random() * 6, soundCd: 0 });
    });
  }

  /* ------------------------------------------------------------ 中央石台 */
  var platform = {};
  function buildPlatform() {
    var g = new THREE.Group();
    g.position.set(0, 0, 0);
    world.add(g);

    addMesh(g, new THREE.CylinderGeometry(1.78, 1.98, 0.46, 8), stoneMat, [0, 0.23, 0]);
    addMesh(g, new THREE.CylinderGeometry(1.6, 1.72, 0.14, 8), stoneMat2, [0, 0.53, 0]);

    var ring = addMesh(g, new THREE.TorusGeometry(1.4, 0.028, 8, 48), bronzeMatOf(), [0, 0.605, 0], [-Math.PI / 2, 0, 0]);
    var ring2 = addMesh(g, new THREE.TorusGeometry(0.92, 0.02, 8, 40), bronzeMatOf(), [0, 0.605, 0], [-Math.PI / 2, 0, 0]);

    // 卷轴
    var scroll = new THREE.Group();
    scroll.position.set(0, 0.63, 0);
    g.add(scroll);

    var paperMat = new THREE.MeshStandardMaterial({
      map: tex(scrollCanvas(), 1, 1), roughness: 0.92, metalness: 0.0,
      emissive: 0xffd08a, emissiveIntensity: 0.04, side: THREE.DoubleSide
    });
    var paper = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.72), paperMat);
    paper.rotation.x = -Math.PI / 2;
    paper.position.y = 0.012;
    paper.scale.z = 0.06;
    scroll.add(paper);

    var rollMat = M(0x4a3423, { roughness: 0.8 });
    var capMat = M(0x8a6a35, { roughness: 0.62, metalness: 0.3 });
    var rollL = new THREE.Group(), rollR = new THREE.Group();
    [rollL, rollR].forEach(function (r) {
      addMesh(r, new THREE.CylinderGeometry(0.07, 0.07, 1.16, 12), rollMat, [0, 0, 0], [0, 0, Math.PI / 2]);
      addMesh(r, new THREE.CylinderGeometry(0.082, 0.082, 0.06, 12), capMat, [0.58, 0, 0], [0, 0, Math.PI / 2]);
      addMesh(r, new THREE.CylinderGeometry(0.082, 0.082, 0.06, 12), capMat, [-0.58, 0, 0], [0, 0, Math.PI / 2]);
      r.position.y = 0.07;
      scroll.add(r);
    });
    rollL.position.z = -0.04;
    rollR.position.z = 0.04;

    // 铜锁
    var lockG = new THREE.Group();
    lockG.position.set(0, 0.62, 1.62);
    g.add(lockG);
    addMesh(lockG, new THREE.BoxGeometry(0.26, 0.3, 0.13), bronzeDark, [0, 0.14, 0]);
    var shackle = addMesh(lockG, new THREE.TorusGeometry(0.1, 0.022, 8, 16, Math.PI), bronzeMatOf(),
      [0, 0.3, 0], [0, 0, 0]);
    var keyhole = addMesh(lockG, new THREE.BoxGeometry(0.028, 0.09, 0.02), M(0x150f08), [0, 0.15, 0.07]);
    var keyRing = addMesh(lockG, new THREE.TorusGeometry(0.03, 0.008, 6, 12), bronzeMatOf(), [0, 0.15, 0.072], [0, 0, 0]);
    lockG.userData.type = 'lock';

    platform.group = g;
    platform.scroll = scroll;
    platform.rollL = rollL;
    platform.rollR = rollR;
    platform.paper = paper;
    platform.paperMat = paperMat;
    platform.lock = lockG;
    platform.light = new THREE.PointLight(0xffc880, 0.9, 6, 2);
    platform.light.position.set(0, 1.4, 0);
    g.add(platform.light);

    // 香炉：模型资产加载后替换为 GLB 造型
    var censer = new THREE.Group();
    censer.position.set(1.02, 0.615, -0.62);
    g.add(censer);
    var tempCenser = addMesh(censer, new THREE.CylinderGeometry(0.1, 0.13, 0.26, 12), bronzeMatOf(), [0, 0.13, 0]);
    censer.userData.temp = tempCenser;
    censer.userData.type = 'censer';
    censer.userData.lit = false;

    var smokeN = 44, smokePos = new Float32Array(smokeN * 3), smokeSeed = [];
    for (var si = 0; si < smokeN; si++) {
      smokeSeed.push({
        a: Math.random() * Math.PI * 2,
        t: Math.random(),
        sp: 0.2 + Math.random() * 0.28
      });
    }
    var smokeGeo = new THREE.BufferGeometry();
    smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
    var smoke = new THREE.Points(smokeGeo, new THREE.PointsMaterial({
      color: 0xcbd6c6, size: 0.05, transparent: true, opacity: 0.2,
      depthWrite: false, blending: THREE.AdditiveBlending
    }));
    smoke.visible = false;
    smoke.frustumCulled = false;
    censer.add(smoke);
    censer.userData.smoke = smoke;
    censer.userData.smokePos = smokePos;
    censer.userData.smokeSeed = smokeSeed;

    var censerLight = new THREE.PointLight(0xff9a4a, 0, 3.4, 2);
    censerLight.position.set(0, 0.5, 0);
    censer.add(censerLight);
    censer.userData.light = censerLight;

    targets.push(censer);
    platform.censer = censer;

    targets.push(lockG);
  }

  function bronzeMatOf() {
    return new THREE.MeshStandardMaterial({ color: 0x9c7a3a, roughness: 0.44, metalness: 0.34, emissive: 0x3a2708, emissiveIntensity: 0.1 });
  }

  /* --------------------------------------------------------------- 展台 */
  var pedestals = [];
  var PED_ORDER = ['wenyao', 'jiuweihu', 'qiongqi', 'luwu', 'bifang'];
  var PED_X = [-8, -4, 0, 4, 8];

  function buildPedestals() {
    PED_ORDER.forEach(function (key, i) {
      var beast = BEAST_MAP[key];
      var x = PED_X[i], z = -6.45;
      var g = new THREE.Group();
      g.position.set(x, 0, z);
      world.add(g);

      addMesh(g, new THREE.BoxGeometry(1.16, 0.96, 1.16), stoneMat, [0, 0.48, 0]);
      addMesh(g, new THREE.BoxGeometry(1.34, 0.12, 1.34), stoneMat2, [0, 1.02, 0]);
      addMesh(g, new THREE.BoxGeometry(2.0, 0.06, 2.0), stoneMat, [0, 0.03, 0]);

      var rimMat = new THREE.MeshStandardMaterial({
        color: 0x3b3023, emissive: beast.color, emissiveIntensity: 0.03, roughness: 0.5, metalness: 0.35
      });
      var rim = addMesh(g, new THREE.BoxGeometry(1.3, 0.04, 1.3), rimMat, [0, 1.1, 0]);

      var light = new THREE.PointLight(beast.color, 0, 5.5, 2);
      light.position.set(0, 2.1, 0.1);
      g.add(light);

      var anchor = new THREE.Group();
      anchor.position.set(0, 1.08, 0);
      g.add(anchor);

      // 展牌
      var plateCv = textTexture(beast.name, '待 歸 位', { w: 384, h: 200, size: 84, subSize: 30 });
      var plate = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.52),
        new THREE.MeshStandardMaterial({ map: tex(plateCv), roughness: 0.85, emissive: 0x6a4a1c, emissiveIntensity: 0.18 }));
      plate.position.set(x, 1.42, z + 0.72);
      plate.rotation.x = -0.42;
      world.add(plate);
      plate.userData.type = 'placard';
      plate.userData.beast = beast;
      plate.userData.mat = plate.material;
      targets.push(plate);

      var framePlate = addMesh(world, new THREE.BoxGeometry(1.08, 0.6, 0.05), darkWood,
        [x, 1.41, z + 0.665], [-0.42, 0, 0]);

      g.userData.type = 'pedestal';
      g.userData.beastKey = key;
      g.userData.beast = beast;
      g.userData.lit = false;
      g.userData.color = beast.color;
      g.userData.light = light;
      g.userData.rim = rimMat;
      g.userData.anchor = anchor;
      g.userData.plate = plate;
      targets.push(g);
      pedestals.push(g);
      boxes.push({ x0: x - 0.72, x1: x + 0.72, z0: z - 0.72, z1: z + 0.72 });
    });
  }

  /* ---------------------------------------------------------- 书架 / 异兽 */
  function buildShelves() {
    var sides = [
      { s: -1, units: [[-6.8, -3.6], [-3.2, 0.0], [0.4, 3.6]] },
      { s: 1, units: [[-6.8, -3.6], [-3.2, 0.0]] }
    ];
    sides.forEach(function (side) {
      var s = side.s;
      var cx = s * 10.75;
      side.units.forEach(function (u) {
        var z0 = u[0], z1 = u[1], zc = (z0 + z1) / 2, w = z1 - z0;
        var g = new THREE.Group();
        world.add(g);

        // 背板 + 侧板
        var back = addMesh(g, new THREE.PlaneGeometry(w, 2.85), M(0x1c140d, { roughness: 0.95 }),
          [cx + s * 0.36, 1.44, zc], [0, -s * Math.PI / 2, 0]);
        addMesh(g, new THREE.BoxGeometry(0.72, 2.9, 0.09), darkWood, [cx, 1.45, z0]);
        addMesh(g, new THREE.BoxGeometry(0.72, 2.9, 0.09), darkWood, [cx, 1.45, z1]);
        // 隔板
        [0.45, 1.2, 1.95, 2.7].forEach(function (y) {
          addMesh(g, new THREE.BoxGeometry(0.78, 0.075, w - 0.06), woodMat, [cx, y, zc]);
        });
        // 檐
        addMesh(g, new THREE.BoxGeometry(0.95, 0.12, w + 0.12), darkWood, [cx - s * 0.06, 2.94, zc]);

        // 书脊
        var rows = [[0.79, 0.62], [1.54, 0.62], [2.29, 0.6]];
        rows.forEach(function (r) {
          var t = tex(bookRowCanvas(), 1, 1);
          var mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, color: 0xb9a894 });
          var p = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.14, r[1]), mat);
          p.position.set(cx + s * 0.2, r[0], zc);
          p.rotation.y = -s * Math.PI / 2;
          g.add(p);
        });
      });
      boxes.push({ x0: (s < 0 ? -11.5 : 10.1), x1: (s < 0 ? -10.1 : 11.5), z0: -7.0, z1: 3.75 });
    });
  }

  /* --------------------------------------------------------------- 异兽 */
  function beastMats(list) { return list; }

  function buildFox() {
    var g = new THREE.Group();
    var body = M(0xefe2d2, { roughness: 0.72, emissive: 0xc9a97e, emissiveIntensity: 0.09 });
    var dark = M(0x6d4b34, { roughness: 0.7 });
    addMesh(g, new THREE.SphereGeometry(0.135, 18, 14), body, [0, 0.23, 0], null, [1.55, 0.95, 1.0]);
    var head = addMesh(g, new THREE.SphereGeometry(0.088, 16, 12), body, [0, 0.35, 0.16], null, [1, 0.95, 1.1]);
    addMesh(g, new THREE.ConeGeometry(0.038, 0.13, 8), M(0xe6d6c2, { roughness: 0.7 }), [0, 0.335, 0.27], [Math.PI / 2, 0, 0]);
    addMesh(g, new THREE.SphereGeometry(0.012, 6, 6), M(0x2a1a10), [0, 0.37, 0.285]);
    [-1, 1].forEach(function (k) {
      addMesh(g, new THREE.ConeGeometry(0.032, 0.1, 4), body, [k * 0.048, 0.44, 0.13], [-0.2, 0, k * 0.25]);
      addMesh(g, new THREE.SphereGeometry(0.011, 6, 6), M(0x2a1a10), [k * 0.035, 0.365, 0.235]);
    });
    [[-0.075, 0.09], [0.075, 0.09], [-0.075, -0.09], [0.075, -0.09]].forEach(function (p) {
      addMesh(g, new THREE.CylinderGeometry(0.018, 0.014, 0.22, 6), body, [p[0], 0.11, p[1]]);
    });
    // 九尾
    for (var i = 0; i < 9; i++) {
      var a = (i - 4) / 4.0;
      var tailGeo = new THREE.ConeGeometry(0.042, 0.34, 7);
      tailGeo.translate(0, 0.17, 0);
      var tail = new THREE.Mesh(tailGeo, i % 2 ? body : M(0xe8d9c6, { roughness: 0.72, emissiveIntensity: 0.09 }));
      tail.position.set(a * 0.055, 0.27, -0.14);
      tail.rotation.set(-2.25 + Math.abs(a) * 0.14, a * 0.95, a * 0.18);
      g.add(tail);
      var tip = addMesh(g, new THREE.SphereGeometry(0.032, 8, 6), M(0xf6efe4, { emissive: 0xffe9c8, emissiveIntensity: 0.18 }),
        [a * 0.055 + Math.sin(a * 0.95 + Math.PI) * 0.06, 0.44 + Math.abs(a) * 0.03, -0.2 - Math.cos(a * 0.95) * 0.16]);
    }
    return g;
  }

  function buildBifang() {
    var g = new THREE.Group();
    var blue = M(0x2f6f8a, { roughness: 0.6, emissive: 0x1c4657, emissiveIntensity: 0.12 });
    var red = M(0xb5342a, { roughness: 0.6, emissive: 0x6d1a12, emissiveIntensity: 0.12 });
    var white = M(0xeae6da, { roughness: 0.6 });
    addMesh(g, new THREE.SphereGeometry(0.115, 16, 12), blue, [0, 0.33, 0], null, [1.15, 0.95, 1.5]);
    addMesh(g, new THREE.CylinderGeometry(0.028, 0.034, 0.2, 8), blue, [0, 0.46, 0.07], [0.32, 0, 0]);
    addMesh(g, new THREE.SphereGeometry(0.062, 14, 12), white, [0, 0.57, 0.12]);
    addMesh(g, new THREE.ConeGeometry(0.022, 0.1, 8), M(0xd9a441, { roughness: 0.55, metalness: 0.3 }), [0, 0.565, 0.2], [Math.PI / 2, 0, 0]);
    [-1, 1].forEach(function (k) {
      addMesh(g, new THREE.ConeGeometry(0.011, 0.03, 5), M(0x1a1410), [k * 0.032, 0.585, 0.168], [0, 0, k * 0.3]);
      addMesh(g, new THREE.ConeGeometry(0.018, 0.09, 4), red, [k * 0.035, 0.635, 0.1], [-0.4, 0, k * 0.3]);
      // 双翼
      addMesh(g, new THREE.SphereGeometry(0.1, 12, 8), red, [k * 0.115, 0.38, 0.0], [0, 0, k * -0.45], [0.35, 0.9, 1.35]);
      addMesh(g, new THREE.SphereGeometry(0.075, 10, 8), M(0xd8603a, { roughness: 0.6 }), [k * 0.16, 0.45, -0.01], [0, 0, k * -0.7], [0.3, 0.85, 1.15]);
    });
    // 独足
    addMesh(g, new THREE.CylinderGeometry(0.016, 0.013, 0.3, 6), M(0xc9a441, { roughness: 0.6 }), [0, 0.16, 0]);
    [[0, 0.1], [0.05, -0.03], [-0.05, -0.03]].forEach(function (p) {
      addMesh(g, new THREE.CylinderGeometry(0.01, 0.006, 0.1, 5), M(0xc9a441, { roughness: 0.6 }), [p[0], 0.02, p[1]], [0.5, 0, 0]);
    });
    // 尾羽
    for (var i = -1; i <= 1; i++) {
      var tg = new THREE.ConeGeometry(0.03, 0.3, 5);
      tg.translate(0, 0.15, 0);
      var t = new THREE.Mesh(tg, i === 0 ? red : M(0x3a7f96, { roughness: 0.6, emissiveIntensity: 0.1 }));
      t.position.set(i * 0.03, 0.34, -0.16);
      t.rotation.set(-1.95 + i * 0.06, i * 0.4, 0);
      g.add(t);
    }
    return g;
  }

  function buildLuwu() {
    var g = new THREE.Group();
    var gold = M(0xc79a46, { roughness: 0.62, emissive: 0x6a4c17, emissiveIntensity: 0.13 });
    var skin = M(0xe9c9a2, { roughness: 0.7, emissive: 0x5a4029, emissiveIntensity: 0.08 });
    var dark = M(0x3a2a16, { roughness: 0.7 });
    addMesh(g, new THREE.SphereGeometry(0.14, 16, 12), gold, [0, 0.25, 0], null, [1.55, 1.0, 1.05]);
    // 虎纹
    for (var i = 0; i < 4; i++) {
      addMesh(g, new THREE.TorusGeometry(0.135, 0.008, 5, 14, Math.PI), dark, [0, 0.25, -0.08 + i * 0.07], [0, 0, 0], [1.4, 1.0, 1]);
    }
    // 人面
    addMesh(g, new THREE.SphereGeometry(0.085, 16, 14), skin, [0, 0.37, 0.17], null, [1.02, 1.12, 1.0]);
    addMesh(g, new THREE.SphereGeometry(0.055, 12, 10), M(0x2a1e14, { roughness: 0.9 }), [0, 0.44, 0.13], null, [1.1, 0.75, 1.0]);
    [-1, 1].forEach(function (k) {
      addMesh(g, new THREE.SphereGeometry(0.013, 8, 8), M(0x1b120a), [k * 0.032, 0.385, 0.24]);
      addMesh(g, new THREE.BoxGeometry(0.03, 0.006, 0.006), dark, [k * 0.032, 0.405, 0.24]);
      addMesh(g, new THREE.SphereGeometry(0.02, 8, 8), gold, [k * 0.085, 0.4, 0.13]);
    });
    addMesh(g, new THREE.BoxGeometry(0.04, 0.008, 0.006), M(0x8a5a3a), [0, 0.345, 0.245]);
    // 四足
    [[-0.09, 0.1], [0.09, 0.1], [-0.09, -0.1], [0.09, -0.1]].forEach(function (p) {
      addMesh(g, new THREE.CylinderGeometry(0.026, 0.02, 0.24, 6), gold, [p[0], 0.12, p[1]]);
      addMesh(g, new THREE.SphereGeometry(0.028, 8, 6), skin, [p[0], 0.02, p[1] + 0.02], null, [1, 0.5, 1.2]);
    });
    for (var j = 0; j < 9; j++) {
      var a = (j - 4) / 4.0;
      var tg = new THREE.ConeGeometry(0.03, 0.3, 6);
      tg.translate(0, 0.15, 0);
      var t = new THREE.Mesh(tg, gold);
      t.position.set(a * 0.05, 0.3, -0.15);
      t.rotation.set(-2.15 + Math.abs(a) * 0.15, a * 1.0, a * 0.2);
      g.add(t);
    }
    return g;
  }

  function buildWenyao() {
    var g = new THREE.Group();
    var teal = M(0x3f8f88, { roughness: 0.55, emissive: 0x1b4a45, emissiveIntensity: 0.14 });
    var pale = M(0xa8d6c8, { roughness: 0.6, emissiveIntensity: 0.1 });
    addMesh(g, new THREE.SphereGeometry(0.115, 18, 14), teal, [0, 0.3, -0.02], null, [0.78, 1.0, 1.75]);
    addMesh(g, new THREE.ConeGeometry(0.085, 0.14, 12), teal, [0, 0.29, 0.19], [Math.PI / 2, 0, 0]);
    addMesh(g, new THREE.SphereGeometry(0.05, 10, 8), pale, [0, 0.3, 0.23], null, [0.9, 0.9, 0.8]);
    [-1, 1].forEach(function (k) {
      addMesh(g, new THREE.SphereGeometry(0.012, 8, 8), M(0x120e0a), [k * 0.038, 0.315, 0.255]);
      // 鸟翼
      var w = addMesh(g, new THREE.BoxGeometry(0.02, 0.16, 0.3), pale, [k * 0.11, 0.4, -0.02], [0.1, 0, k * -0.75]);
      w.geometry.translate(0, 0, 0);
      var w2 = addMesh(g, new THREE.BoxGeometry(0.015, 0.1, 0.22), M(0xd8ecdf, { roughness: 0.6 }),
        [k * 0.2, 0.47, -0.02], [0.1, 0, k * -1.05]);
    });
    // 尾鳍
    addMesh(g, new THREE.ConeGeometry(0.09, 0.22, 8), pale, [0, 0.32, -0.24], [-Math.PI / 2 - 0.2, 0, 0]);
    addMesh(g, new THREE.ConeGeometry(0.05, 0.14, 6), pale, [0, 0.44, -0.1], [-1.1, 0, 0]);
    addMesh(g, new THREE.ConeGeometry(0.05, 0.14, 6), pale, [0, 0.19, -0.1], [1.1, 0, 0]);
    return g;
  }

  function buildQiongqi() {
    var g = new THREE.Group();
    var rust = M(0x8a3a20, { roughness: 0.68, emissive: 0x3d1308, emissiveIntensity: 0.14 });
    var dark = M(0x2a1a12, { roughness: 0.75 });
    var bone = M(0xd9c9a6, { roughness: 0.6 });
    addMesh(g, new THREE.SphereGeometry(0.135, 16, 12), rust, [0, 0.26, 0], null, [1.5, 1.02, 1.05]);
    addMesh(g, new THREE.SphereGeometry(0.095, 14, 12), rust, [0, 0.37, 0.17], null, [1.05, 1.0, 1.05]);
    addMesh(g, new THREE.ConeGeometry(0.045, 0.11, 8), M(0x6d2a16, { roughness: 0.7 }), [0, 0.35, 0.255], [Math.PI / 2, 0, 0]);
    [-1, 1].forEach(function (k) {
      addMesh(g, new THREE.ConeGeometry(0.026, 0.14, 5), bone, [k * 0.055, 0.47, 0.14], [-0.25, 0, k * 0.35]);
      addMesh(g, new THREE.SphereGeometry(0.013, 8, 8), M(0xffcf6a, { emissive: 0xff8a2a, emissiveIntensity: 0.9 }), [k * 0.042, 0.39, 0.245]);
      // 双翼
      addMesh(g, new THREE.SphereGeometry(0.13, 12, 8), dark, [k * 0.17, 0.42, -0.03], [0, 0, k * -0.5], [0.28, 1.0, 1.5]);
      addMesh(g, new THREE.ConeGeometry(0.05, 0.22, 5), dark, [k * 0.26, 0.55, -0.06], [0.1, 0, k * -0.6]);
    });
    [[-0.085, 0.1], [0.085, 0.1], [-0.085, -0.1], [0.085, -0.1]].forEach(function (p) {
      addMesh(g, new THREE.CylinderGeometry(0.024, 0.019, 0.24, 6), rust, [p[0], 0.12, p[1]]);
      addMesh(g, new THREE.ConeGeometry(0.015, 0.05, 5), bone, [p[0], 0.008, p[1] + 0.05], [Math.PI / 2, 0, 0]);
    });
    var tg = new THREE.ConeGeometry(0.035, 0.26, 6);
    tg.translate(0, 0.13, 0);
    var tail = new THREE.Mesh(tg, rust);
    tail.position.set(0, 0.3, -0.16);
    tail.rotation.set(-2.0, 0, 0);
    g.add(tail);
    return g;
  }

  var BEAST_DEFS = [
    { key: 'jiuweihu', name: '九尾狐', color: 0xf0e3d2, book: '《山海经 · 南山经》', origin: '青丘之山',
      text: '青丘之山，有兽焉，其状如狐而九尾，其音如婴儿，能食人，食者不蛊。', build: buildFox },
    { key: 'bifang', name: '毕方', color: 0x4f9fc4, book: '《山海经 · 西山经》', origin: '章莪之山',
      text: '其状如鹤，一足，赤文青质而白喙，名曰毕方，其鸣自叫也，见则其邑有讹火。', build: buildBifang },
    { key: 'luwu', name: '陆吾', color: 0xe0b45c, book: '《山海经 · 西山经》', origin: '昆仑之丘',
      text: '其神状虎身而九尾，人面而虎爪，是神也，司天之九部及帝之囿时。', build: buildLuwu },
    { key: 'wenyao', name: '文鳐鱼', color: 0x6fd0c2, book: '《山海经 · 西山经》', origin: '邽山 · 濛水',
      text: '其状如鲤鱼，鱼身而鸟翼，苍文而白首赤喙，常行西海，游于东海，以夜飞。', build: buildWenyao },
    { key: 'qiongqi', name: '穷奇', color: 0xff8a52, book: '《山海经 · 海内北经》', origin: '蜪犬之北',
      text: '穷奇状如虎，有翼，食人从首始，所食被发，在蜪犬北。', build: buildQiongqi }
  ];

  var BEAST_MAP = {};
  BEAST_DEFS.forEach(function (b) { BEAST_MAP[b.key] = b; });

  var beasts = [];

  var SHELF_SPOTS = [
    { key: 'jiuweihu', x: -10.55, y: 1.28, z: -4.9 },
    { key: 'bifang', x: -10.55, y: 1.28, z: -1.2 },
    { key: 'qiongqi', x: -10.55, y: 1.28, z: 2.2 },
    { key: 'luwu', x: 10.55, y: 1.28, z: -4.9 },
    { key: 'wenyao', x: 10.55, y: 1.28, z: -1.6 }
  ];

  var BEAST_SCALE = 1.25;

  function buildBeasts() {
    SHELF_SPOTS.forEach(function (spot) {
      var def = BEAST_MAP[spot.key];
      var g = def.build();
      var side = spot.x < 0 ? -1 : 1;
      g.position.set(spot.x, spot.y, spot.z);
      g.rotation.y = -side * Math.PI / 2;
      g.scale.setScalar(BEAST_SCALE);
      world.add(g);

      var mats = [];
      g.traverse(function (o) { if (o.isMesh) mats.push(o.material); });

      g.userData.type = 'beast';
      g.userData.key = def.key;
      g.userData.name = def.name;
      g.userData.mats = mats;
      g.userData.baseEmissive = 0.1;
      g.userData.placed = false;
      g.userData.home = { x: spot.x, y: spot.y, z: spot.z, ry: -side * Math.PI / 2 };

      targets.push(g);
      beasts.push(g);
    });
  }

  /* ------------------------------------------------------------ 抽屉柜 */
  var drawers = [];
  function buildCabinet() {
    var g = new THREE.Group();
    g.position.set(-6.4, 0, 7.16);
    world.add(g);

    addMesh(g, new THREE.BoxGeometry(2.4, 1.04, 0.62), woodMat, [0, 0.52, 0]);
    addMesh(g, new THREE.BoxGeometry(2.5, 0.07, 0.7), darkWood, [0, 1.06, 0]);
    addMesh(g, new THREE.BoxGeometry(2.32, 0.02, 0.6), bronzeDark, [0, 0.36, 0]);

    function drawerSlot(y, itemName, itemType, z0) {
      var d = new THREE.Group();
      d.position.set(0, y, z0);
      g.add(d);
      addMesh(d, new THREE.BoxGeometry(2.1, 0.42, 0.05), M(0x352516, { roughness: 0.85 }), [0, 0, 0]);
      addMesh(d, new THREE.BoxGeometry(0.5, 0.035, 0.045), bronzeMatOf(), [0, 0, -0.03]);
      var tagCv = textTexture(itemName, null, { w: 256, h: 112, size: 44, border: false, bg: '#2e2013' });
      var tag = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.27),
        new THREE.MeshStandardMaterial({ map: tex(tagCv), roughness: 0.9 }));
      tag.position.set(0.62, 0.02, -0.031);
      tag.rotation.y = Math.PI;
      d.add(tag);

      d.userData.type = 'drawer';
      d.userData.item = itemType;
      d.userData.opened = false;
      d.userData.z0 = z0;
      d.userData.taken = false;
      targets.push(d);
      drawers.push(d);
      return d;
    }

    drawerSlot(0.78, '拓 片', 'rubbing', -0.33);
    drawerSlot(0.34, '铜 钥', 'key', -0.33);
    boxes.push({ x0: -7.72, x1: -5.08, z0: 6.76, z1: 7.6 });
  }

  /* -------------------------------------------------------------- 编钟 */
  var bells = [];
  function buildChime() {
    var g = new THREE.Group();
    g.position.set(9.7, 0, 5.2);
    world.add(g);

    addMesh(g, new THREE.BoxGeometry(0.18, 3.2, 0.18), darkWood, [0, 1.6, -1.35]);
    addMesh(g, new THREE.BoxGeometry(0.18, 3.2, 0.18), darkWood, [0, 1.6, 1.35]);
    addMesh(g, new THREE.BoxGeometry(0.26, 0.2, 3.1), darkWood, [0, 3.18, 0]);
    addMesh(g, new THREE.BoxGeometry(0.34, 0.08, 3.2), bronzeDark, [0, 3.06, 0]);
    addMesh(g, new THREE.BoxGeometry(0.5, 0.1, 0.5), stoneMat, [0, 0.05, -1.35]);
    addMesh(g, new THREE.BoxGeometry(0.5, 0.1, 0.5), stoneMat, [0, 0.05, 1.35]);

    var freqs = [392, 440, 494, 587, 659, 784, 880];
    var sizes = [0.19, 0.182, 0.174, 0.166, 0.158, 0.15, 0.142];
    for (var i = 0; i < 7; i++) {
      var z = -1.05 + i * 0.35;
      var bellG = new THREE.Group();
      bellG.position.set(0, 2.86, z);
      g.add(bellG);
      addMesh(bellG, new THREE.CylinderGeometry(0.008, 0.008, 0.2, 5), bronzeDark, [0, 0.02, 0]);
      var bodyG = new THREE.Group();
      bellG.add(bodyG);
      var r = sizes[i];
      var body = addMesh(bodyG, new THREE.CylinderGeometry(r * 0.82, r * 1.05, r * 2.1, 14, 1, true),
        bronzeMatOf(), [0, -0.2, 0], null, [0.72, 1, 1]);
      var cap = addMesh(bodyG, new THREE.SphereGeometry(r * 0.9, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
        bronzeMatOf(), [0, -0.2 + r * 1.05, 0], [Math.PI, 0, 0], [0.72, 0.7, 1]);
      addMesh(bodyG, new THREE.TorusGeometry(r * 0.98, 0.012, 5, 16), bronzeDark, [0, -0.2 - r * 0.72, 0], [Math.PI / 2, 0, 0], [0.72, 1, 1]);

      bellG.userData.type = 'bell';
      bellG.userData.radius = r;
      bellG.userData.body = bodyG;
      bellG.userData.freq = freqs[i];
      bellG.userData.cd = 0;
      bellG.userData.swing = 0;
      targets.push(bellG);
      bells.push(bellG);
    }
    boxes.push({ x0: 9.3, x1: 10.1, z0: 3.6, z1: 6.8 });
  }

  /* ---------------------------------------------------- 拍照面板 / 相册 */
  var photoPanel, albumFrames = [], photoCount = 0;
  function buildPhotoPanel() {
    var g = new THREE.Group();
    g.position.set(5.3, 0, 7.62);
    world.add(g);

    addMesh(g, new THREE.BoxGeometry(0.12, 1.05, 0.12), darkWood, [-0.62, 0.52, 0]);
    addMesh(g, new THREE.BoxGeometry(0.12, 1.05, 0.12), darkWood, [0.62, 0.52, 0]);
    var board = addMesh(g, new THREE.BoxGeometry(1.56, 0.98, 0.07), woodMat, [0, 1.45, 0]);
    var face = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.94),
      new THREE.MeshStandardMaterial({ map: tex(panelCanvas()), roughness: 0.82, emissive: 0x5a3c18, emissiveIntensity: 0.17 }));
    face.position.set(0, 1.45, -0.038);
    face.rotation.y = Math.PI;
    g.add(face);

    g.userData.type = 'photo';
    targets.push(g);
    photoPanel = g;
    boxes.push({ x0: 4.5, x1: 6.1, z0: 7.5, z1: 7.7 });
  }

  function buildAlbum() {
    var xs = [-10.6, -8.8, -7.0, -5.2, -3.5];
    xs.forEach(function (x, i) {
      var g = new THREE.Group();
      g.position.set(x, 3.0, 7.94);
      world.add(g);
      addMesh(g, new THREE.BoxGeometry(1.34, 1.02, 0.08), darkWood, [0, 0, 0]);
      var inner = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.84),
        new THREE.MeshStandardMaterial({ color: 0x121009, roughness: 0.95 }));
      inner.position.set(0, 0, -0.048);
      inner.rotation.y = Math.PI;
      g.add(inner);
      albumFrames.push({ group: g, mesh: inner });
    });
  }

  /* -------------------------------------------------------------- 石门 */
  var door, outsideLight;
  function buildDoor() {
    var dc = cv(256, 256), dg = dc.getContext('2d');
    dg.fillStyle = '#2b2822'; dg.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 900; i++) {
      dg.fillStyle = 'rgba(255,240,210,' + (Math.random() * 0.05) + ')';
      dg.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    dg.strokeStyle = 'rgba(20,18,14,.8)'; dg.lineWidth = 3;
    dg.strokeRect(18, 18, 220, 220);
    dg.strokeRect(34, 34, 188, 188);
    dg.beginPath(); dg.arc(128, 128, 62, 0, Math.PI * 2); dg.stroke();
    dg.beginPath(); dg.arc(128, 128, 34, 0, Math.PI * 2); dg.stroke();
    var dm = new THREE.MeshStandardMaterial({ map: tex(dc, 1, 1), color: 0xa8a294, roughness: 0.95 });

    door = new THREE.Mesh(new THREE.BoxGeometry(5.9, 5.2, 0.34), dm);
    door.position.set(0, 2.6, 7.82);
    world.add(door);

    // 门缝里透出的光
    var oc = cv(64, 64), og = oc.getContext('2d');
    var grd = og.createLinearGradient(0, 0, 0, 64);
    grd.addColorStop(0, '#ffd9a0'); grd.addColorStop(1, '#6b3b12');
    og.fillStyle = grd; og.fillRect(0, 0, 64, 64);
    var outside = new THREE.Mesh(new THREE.PlaneGeometry(6, 5.4),
      new THREE.MeshBasicMaterial({ map: tex(oc, 1, 1) }));
    outside.position.set(0, 2.7, 8.5);
    outside.rotation.y = Math.PI;
    world.add(outside);

    outsideLight = new THREE.PointLight(0xffd6a0, 0, 14, 2);
    outsideLight.position.set(0, 2.6, 9.2);
    world.add(outsideLight);
  }

  /* ------------------------------------------------------------ 浮尘 */
  var dust;
  function buildDust() {
    var n = 420;
    var pos = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 22;
      pos[i * 3 + 1] = Math.random() * 6;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 14;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var mat = new THREE.PointsMaterial({
      color: 0xe8cf9a, size: 0.022, transparent: true, opacity: 0.42,
      depthWrite: false, blending: THREE.AdditiveBlending
    });
    dust = new THREE.Points(geo, mat);
    world.add(dust);
  }

  /* ------------------------------------------------------ 交互系统状态 */
  var targets = [];
  var boxes = [];
  var circles = [{ x: 0, z: 0, r: 2.06 }];

  var state = {
    started: false, ended: false,
    holding: null, hasKey: false, hasRubbing: false,
    placed: 0, unlocked: false,
    scrollOpening: false, doorOpened: false
  };

  var handSlot = new THREE.Group();
  handSlot.position.set(0.34, -0.3, -0.72);
  handSlot.rotation.set(0.12, -0.58, 0.04);
  camera.add(handSlot);

  /* ---------------------------------------------------------- 相机控制 */
  var keys = {};
  var yaw = 0, pitch = 0, locked = false, aiming = false, aimPoint = null;

  var floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  var teleportMark = null;
  function buildTeleportMark() {
    var g = new THREE.Group();
    var ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.022, 6, 32),
      new THREE.MeshBasicMaterial({ color: 0xffcf83, transparent: true, opacity: 0.9 }));
    ring.rotation.x = -Math.PI / 2;
    g.add(ring);
    var disc = new THREE.Mesh(new THREE.CircleGeometry(0.4, 28),
      new THREE.MeshBasicMaterial({ color: 0xffb85c, transparent: true, opacity: 0.16 }));
    disc.rotation.x = -Math.PI / 2;
    g.add(disc);
    g.visible = false;
    scene.add(g);
    teleportMark = g;
  }

  function collide(x, z) {
    var r = 0.36;
    x = Math.max(-11.6, Math.min(11.6, x));
    z = Math.max(-7.35, Math.min(7.3, z));
    for (var i = 0; i < circles.length; i++) {
      var o = circles[i], dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), min = o.r + r;
      if (d < min && d > 0.0001) { x = o.x + dx / d * min; z = o.z + dz / d * min; }
    }
    for (var j = 0; j < boxes.length; j++) {
      var b = boxes[j];
      if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) {
        var p0 = x - (b.x0 - r), p1 = (b.x1 + r) - x, p2 = z - (b.z0 - r), p3 = (b.z1 + r) - z;
        var m = Math.min(p0, p1, p2, p3);
        if (m === p0) x = b.x0 - r; else if (m === p1) x = b.x1 + r;
        else if (m === p2) z = b.z0 - r; else z = b.z1 + r;
      }
    }
    return [x, z];
  }

  var velocity = new THREE.Vector3();
  function updatePlayer(dt) {
    if (!locked) return;
    var f = 0, s = 0;
    if (keys['w'] || keys['arrowup']) f += 1;
    if (keys['s'] || keys['arrowdown']) f -= 1;
    if (keys['a'] || keys['arrowleft']) s -= 1;
    if (keys['d'] || keys['arrowright']) s += 1;

    var len = Math.hypot(f, s);
    if (len > 0) {
      f /= len; s /= len;
      var sp = CFG.speed * (keys['shift'] ? CFG.runMul : 1);
      var sinY = Math.sin(yaw), cosY = Math.cos(yaw);
      var dx = (-sinY * f + cosY * s) * sp * dt;
      var dz = (-cosY * f - sinY * s) * sp * dt;
      var res = collide(camera.position.x + dx, camera.position.z + dz);
      camera.position.x = res[0];
      camera.position.z = res[1];
      // 轻微头部起伏
      bobT += dt * (keys['shift'] ? 11 : 7.2);
    } else {
      bobT += dt * 1.6;
    }
    camera.position.y = CFG.eye + Math.sin(bobT) * (len > 0 ? 0.024 : 0.008);
    camera.rotation.set(pitch, yaw, 0);
  }
  var bobT = 0;

  /* ------------------------------------------------------------ 射线取物 */
  var raycaster = new THREE.Raycaster();
  var center = new THREE.Vector2(0, 0);
  var currentRoot = null, currentDist = 0;
  var hoverRoot = null;

  function rootOf(obj) {
    var o = obj;
    while (o) {
      if (o.userData && o.userData.type) return o;
      o = o.parent;
    }
    return null;
  }

  function updateTargets(dt) {
    raycaster.setFromCamera(center, camera);
    var hits = raycaster.intersectObjects(targets, true);
    var found = null, dist = 0;
    for (var i = 0; i < hits.length; i++) {
      var r = rootOf(hits[i].object);
      if (r && !r.userData.noHit) { found = r; dist = hits[i].distance; break; }
    }
    currentRoot = found;
    currentDist = dist;

    if (hoverRoot && hoverRoot !== currentRoot) setHover(hoverRoot, false);
    if (currentRoot) setHover(currentRoot, true);
    hoverRoot = currentRoot;

    updatePrompt();

    // 凝视展牌
    if (found && found.userData.type === 'placard') {
      if (gazeRoot !== found) { gazeRoot = found; gazeT = 0; }
      gazeT += dt;
      if (gazeT >= 2) showTooltip(found.userData.beast);
    } else {
      if (gazeRoot) { gazeRoot = null; gazeT = 0; hideTooltip(); }
    }
  }

  var gazeRoot = null, gazeT = 0;

  function setHover(root, on) {
    if (!root.userData.mats) return;
    var base = root.userData.baseEmissive || 0.1;
    var mats = root.userData.mats;
    for (var i = 0; i < mats.length; i++) {
      mats[i].emissiveIntensity = on ? Math.max(base, 0.5) : base;
    }
  }

  /* ------------------------------------------------------------ UI 反馈 */
  var promptEl = $('prompt'), toastEl = $('toast'), tooltipEl = $('tooltip');
  var toastTimer = 0;

  var lastPrompt = '';
  function setPrompt(html) {
    if (!html) {
      if (lastPrompt !== '') { promptEl.classList.remove('show'); promptEl.innerHTML = ''; lastPrompt = ''; }
      return;
    }
    if (html === lastPrompt) return;
    lastPrompt = html;
    promptEl.innerHTML = html;
    promptEl.classList.add('show');
  }

  function lockPointer() {
    if (locked) return;
    try {
      var p = canvas.requestPointerLock();
      if (p && p.catch) p.catch(function () {});
    } catch (err) { /* ignore */ }
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2400);
  }

  function showTooltip(beast) {
    if (tooltipEl.classList.contains('show') && tooltipEl.dataset.key === beast.key) return;
    tooltipEl.dataset.key = beast.key;
    tooltipEl.querySelector('.tt-name').textContent = beast.name;
    tooltipEl.querySelector('.tt-book').textContent = beast.book + ' · ' + beast.origin;
    tooltipEl.querySelector('.tt-text').textContent = beast.text;
    tooltipEl.classList.add('show');
    Sfx.click();
  }

  function hideTooltip() {
    tooltipEl.classList.remove('show');
    tooltipEl.dataset.key = '';
  }

  function updatePrompt() {
    if (!currentRoot || state.ended) { setPrompt(''); return; }
    var d = currentRoot.userData;
    var far = currentDist > CFG.reach;
    var key = '<kbd>E</kbd>';

    if (far) {
      if (d.type === 'placard') setPrompt('<kbd>凝视</kbd> 查看出处');
      else setPrompt('走近一些');
      return;
    }
    switch (d.type) {
      case 'beast':
        setPrompt(state.holding ? '手中已有 ' + state.holding.userData.name : key + ' 捧起 ' + d.name);
        break;
      case 'pedestal':
        if (d.lit) setPrompt(d.beast.name + ' · 已归位');
        else if (state.holding) setPrompt(key + ' 放上 ' + d.beast.name + ' 台座');
        else setPrompt('空台座 · ' + d.beast.name);
        break;
      case 'drawer':
        setPrompt(key + (d.opened ? ' 抽屉已开' : ' 拉开抽屉'));
        break;
      case 'lock':
        setPrompt(state.unlocked ? '铜锁已开' : key + ' 插入青铜钥匙');
        break;
      case 'bell':
        setPrompt(key + ' 敲击编钟');
        break;
      case 'photo':
        setPrompt(key + ' 拍下此刻');
        break;
      case 'censer':
        setPrompt(key + (d.lit ? ' 熄灭香炉' : ' 焚起一炉香'));
        break;
      case 'placard':
        setPrompt(gazeT >= 2 ? d.beast.name + ' · 出处已现' : '<kbd>凝视</kbd> 两秒 查看出处');
        break;
      default:
        setPrompt('');
    }
  }

  function updateCounter() {
    $('cntNum').textContent = String(state.placed);
    var dots = $('dots').children;
    for (var i = 0; i < dots.length; i++) dots[i].className = i < state.placed ? 'on' : '';
  }

  function addChip(text) {
    var el = document.createElement('div');
    el.className = 'chip';
    el.innerHTML = '<i></i>' + text;
    $('inv').appendChild(el);
  }

  /* ------------------------------------------------------------ 补间动画 */
  var tweens = [];
  function tween(dur, fn, done) {
    tweens.push({ t: 0, dur: dur, fn: fn, done: done });
  }
  function smooth(k) { return k * k * (3 - 2 * k); }
  function updateTweens(dt) {
    for (var i = tweens.length - 1; i >= 0; i--) {
      var tw = tweens[i];
      tw.t += dt;
      var k = Math.min(1, tw.t / tw.dur);
      tw.fn(smooth(k), k);
      if (k >= 1) { tweens.splice(i, 1); if (tw.done) tw.done(); }
    }
  }

  /* ------------------------------------------------------------ 交互动作 */
  function interact() {
    if (!currentRoot || state.ended) return;
    if (currentDist > CFG.reach) { toast('太远了，再走近些'); return; }
    var d = currentRoot.userData;

    switch (d.type) {
      case 'beast': pickupBeast(currentRoot); break;
      case 'pedestal': placeOn(currentRoot); break;
      case 'drawer': openDrawer(currentRoot); break;
      case 'lock': tryUnlock(); break;
      case 'bell': strikeBell(currentRoot); break;
      case 'photo': takePhoto(); break;
      case 'censer': toggleCenser(); break;
      case 'placard': break;
    }
  }

  function pickupBeast(obj) {
    if (state.holding) { toast('手中已捧着 ' + state.holding.userData.name); Sfx.error(); return; }
    if (obj.userData.placed) return;

    state.holding = obj;
    obj.userData.noHit = true;
    var idx = targets.indexOf(obj);
    if (idx >= 0) targets.splice(idx, 1);

    handSlot.add(obj);
    obj.position.set(0, -0.02, 0);
    obj.rotation.set(0, Math.PI * 0.12, 0);
    obj.scale.setScalar(0.55 * BEAST_SCALE);

    Sfx.pickup();
    toast('捧起 ' + obj.userData.name + ' · 送回它的台座（按 R 可旋转）');
    updateInventory();
  }

  function placeOn(ped) {
    if (!state.holding) {
      toast(ped.userData.lit ? '此兽已归位' : '台座空着 · ' + ped.userData.beast.name);
      return;
    }
    var held = state.holding;
    if (held.userData.key !== ped.userData.beastKey) {
      toast('不对 —— 这是 ' + ped.userData.beast.name + ' 的台座');
      Sfx.error();
      ped.userData.light.intensity = 1.4;
      setTimeout(function () { if (!ped.userData.lit) ped.userData.light.intensity = 0; }, 220);
      return;
    }

    // 归位
    held.userData.placed = true;
    state.holding = null;
    ped.userData.lit = true;
    ped.userData.noHit = false;

    ped.userData.anchor.add(held);
    held.position.set(0, 0.02, 0);
    held.rotation.set(0, 0, 0);
    held.scale.setScalar(0.8 * BEAST_SCALE);

    targets.push(held);

    Sfx.ok();
    toast(held.userData.name + ' 归位');
    state.placed++;
    updateCounter();
    updateInventory();

    // 点亮台座
    ped.userData.rim.color.setHex(ped.userData.color);
    var t = 0;
    tween(1.1, function (k) {
      ped.userData.light.intensity = k * 2.2;
      ped.userData.rim.emissiveIntensity = 0.03 + k * 1.15;
    });
    ped.userData.plate.material.emissiveIntensity = 0.45;

    if (state.placed >= 5) {
      setTimeout(function () {
        if (state.unlocked) startScrollOpen();
        else toast('五兽已归 —— 可卷轴仍被铜锁锁着');
      }, 700);
    }
  }

  function updateInventory() {
    var inv = $('inv');
    inv.innerHTML = '';
    if (state.holding) addChip('手中 · ' + state.holding.userData.name);
    if (state.hasKey) addChip('青铜钥匙');
    if (state.hasRubbing) addChip('拓片 · 九尾之形');
  }

  function openDrawer(d) {
    if (d.userData.opened) {
      if (!d.userData.taken) { giveItem(d.userData.item); d.userData.taken = true; }
      else toast('抽屉空了');
      return;
    }
    d.userData.opened = true;
    var z0 = d.userData.z0;
    tween(0.65, function (k) { d.position.z = z0 - k * 0.44; });
    Sfx.drawer();

    setTimeout(function () {
      d.userData.taken = true;
      giveItem(d.userData.item);
    }, 420);
  }

  function giveItem(kind) {
    if (kind === 'key') {
      if (state.hasKey) return;
      state.hasKey = true;
      Sfx.pickup();
      toast('获得「青铜钥匙」—— 可开启石台上的铜锁');
    } else {
      if (state.hasRubbing) return;
      state.hasRubbing = true;
      Sfx.pickup();
      toast('获得「拓片」—— 墨痕里拓着九尾狐的九尾');
    }
    updateInventory();
  }

  function tryUnlock() {
    if (state.unlocked) { toast('铜锁已经开了'); return; }
    if (!state.hasKey) { toast('锁孔空着 —— 需要一把青铜钥匙'); Sfx.error(); return; }

    state.unlocked = true;
    Sfx.unlock();

    // 钥匙插入并旋转
    var key = new THREE.Group();
    var shaft = addMesh(key, new THREE.CylinderGeometry(0.012, 0.012, 0.26, 8), bronzeMatOf(), [0, 0, 0], [Math.PI / 2, 0, 0]);
    addMesh(key, new THREE.TorusGeometry(0.045, 0.011, 6, 14), bronzeMatOf(), [0, 0, 0.15]);
    addMesh(key, new THREE.BoxGeometry(0.05, 0.02, 0.03), bronzeMatOf(), [0.028, 0, -0.11]);
    key.position.set(0, 0.14, 1.62 + 0.09);
    world.add(key);

    tween(0.9, function (k) {
      key.position.z = 1.71 - k * 0.12;
      key.rotation.z = k * Math.PI / 2;
    }, function () {
      tween(0.5, function (k) {
        key.scale.setScalar(1 - k);
      }, function () {
        world.remove(key);
      });
    });

    platform.light.intensity = 1.5;
    toast('「咔」—— 铜锁应声而开');
    if (state.placed >= 5) setTimeout(startScrollOpen, 900);
  }

  function strikeBell(b) {
    if (b.userData.cd > 0) return;
    b.userData.cd = 0.4;
    b.userData.swing = 1;
    b.userData.struck = true;
    Sfx.bell(b.userData.freq, 0.32);
  }

  function rotateHeld() {
    var obj = state.holding;
    if (!obj) { toast('手中没有可旋转的异兽'); return; }
    var from = obj.rotation.y;
    var to = from + Math.PI / 2;
    tween(0.3, function (k) { obj.rotation.y = from + (to - from) * k; });
    Sfx.click();
  }

  function toggleCenser() {
    var cp = platform.censer;
    if (!cp) return;
    cp.userData.lit = !cp.userData.lit;
    if (cp.userData.lit) {
      Sfx.blip(196, 1.2, 'sine', 0.06);
      toast('香炉燃起 —— 一缕青烟升上书阁');
    } else {
      toast('炉中香尽，青烟散去');
    }
  }

  function takePhoto() {
    var url = renderer.domElement.toDataURL('image/jpeg', 0.86);
    Sfx.shutter();
    var flash = $('flash');
    flash.style.opacity = '0.85';
    setTimeout(function () { flash.style.opacity = '0'; }, 90);

    var idx = photoCount % albumFrames.length;
    var frame = albumFrames[idx];
    var img = new Image();
    img.onload = function () {
      var t = new THREE.CanvasTexture(img);
      t.encoding = THREE.sRGBEncoding;
      frame.mesh.material.map = t;
      frame.mesh.material.color.set(0xffffff);
      frame.mesh.material.needsUpdate = true;
    };
    img.src = url;
    photoCount++;
    toast('照片已存入墙上相册（第 ' + photoCount + ' 张）');
  }

  function startScrollOpen() {
    if (state.scrollOpening || state.placed < 5 || !state.unlocked) return;
    state.scrollOpening = true;

    Sfx.blip(196, 2.6, 'sine', 0.12);
    tween(2.2, function (k) {
      platform.paper.scale.z = 0.06 + k * 0.94;
      platform.rollL.position.z = -0.04 - k * 0.33;
      platform.rollR.position.z = 0.04 + k * 0.33;
      platform.paperMat.emissiveIntensity = 0.04 + k * 0.72;
      platform.light.intensity = 0.9 + k * 3.2;
    }, function () {
      setTimeout(openDoor, 900);
    });
  }

  function openDoor() {
    if (state.doorOpened) return;
    state.doorOpened = true;
    Sfx.rumble();
    centerLight.intensity = 2.7;
    tween(3.4, function (k) {
      door.position.y = 2.6 + k * 5.3;
      outsideLight.intensity = k * 3.4;
      centerLight.intensity = 2.7 + k * 1.2;
    }, function () {
      setTimeout(endExperience, 900);
    });
  }

  function endExperience() {
    if (state.ended) return;
    state.ended = true;
    document.exitPointerLock && document.exitPointerLock();
    var stat = $('endStat');
    stat.innerHTML =
      '五只异兽全部归位。<br>' +
      '卷轴展开，石门升起，晨光落进书阁。<br><br>' +
      '拓片：' + (state.hasRubbing ? '已取得' : '未取得') +
      ' · 相册：' + photoCount + ' 张 · 编钟：' +
      (bells.some(function (b) { return b.userData.struck; }) ? '已鸣响' : '未敲响');
    $('end').classList.remove('hidden');
  }

  /* ---------------------------------------------------------- 世界更新 */
  var worldTime = 0;

  function updateWorld(dt) {
    worldTime += dt;

    // 灯笼感应
    for (var i = 0; i < lanterns.length; i++) {
      var L = lanterns[i];
      var d = Math.hypot(camera.position.x - L.x, camera.position.z - L.z);
      var should = d < 4.3;
      if (should !== L.lit) {
        L.lit = should;
        if (should && L.soundCd <= 0) { Sfx.lantern(); L.soundCd = 3; }
      }
      if (L.soundCd > 0) L.soundCd -= dt;
      var flick = 0.92 + Math.sin(worldTime * (5 + L.flick) + L.flick) * 0.06 +
        Math.sin(worldTime * 17 + L.flick * 3) * 0.02;
      var target = L.lit ? 2.5 : 0.0;
      L.light.intensity += (target * flick - L.light.intensity) * Math.min(1, dt * 4);
      var em = L.lit ? 1.15 : 0.0;
      L.paper.emissiveIntensity += (em * flick - L.paper.emissiveIntensity) * Math.min(1, dt * 3.5);
      L.paper.color.setHex(L.lit ? 0x6b4a22 : 0x2e2318);
    }

    // 异兽呼吸微光
    for (var b = 0; b < beasts.length; b++) {
      var be = beasts[b];
      if (be.userData.placed) continue;
      if (be === state.holding) continue;
      var base = be.userData.baseEmissive;
      var pulse = 0.09 + Math.sin(worldTime * 2.1 + b) * 0.07;
      if (hoverRoot !== be) {
        for (var m = 0; m < be.userData.mats.length; m++) {
          be.userData.mats[m].emissiveIntensity = Math.max(0.03, pulse);
        }
      }
    }

    // 模型节点动画（GLB 节点：头、尾、双翼）
    for (var bi = 0; bi < beasts.length; bi++) {
      var bn = beasts[bi].userData.anim;
      if (!bn) continue;
      var at = worldTime + bn.seed;
      if (bn.head) {
        bn.head.rotation.y = bn.base.head.y + Math.sin(at * 0.7) * 0.1;
        bn.head.rotation.x = bn.base.head.x + Math.sin(at * 1.1 + 1.2) * 0.045;
      }
      if (bn.tail) {
        bn.tail.rotation.y = bn.base.tail.y + Math.sin(at * 1.4) * 0.12;
        bn.tail.rotation.x = bn.base.tail.x + Math.sin(at * 0.9) * 0.04;
      }
      if (bn.wingL) bn.wingL.rotation.z = bn.base.wingL.z + Math.sin(at * 1.7) * 0.16;
      if (bn.wingR) bn.wingR.rotation.z = bn.base.wingR.z - Math.sin(at * 1.7) * 0.16;
    }

    // 编钟摆动
    for (var k = 0; k < bells.length; k++) {
      var bell = bells[k];
      if (bell.userData.cd > 0) bell.userData.cd -= dt;
      if (bell.userData.swing > 0.001) {
        bell.userData.swing *= Math.pow(0.16, dt);
        bell.rotation.x = Math.sin(worldTime * 9) * 0.22 * bell.userData.swing;
      } else {
        bell.rotation.x = 0;
      }
    }

    // 尘埃
    if (dust) {
      dust.rotation.y += dt * 0.012;
      dust.position.y = Math.sin(worldTime * 0.22) * 0.16;
    }

    // 台座轻颤光
    for (var p = 0; p < pedestals.length; p++) {
      var pd = pedestals[p];
      if (pd.userData.lit) {
        pd.userData.light.intensity = 2.2 + Math.sin(worldTime * 1.7 + p) * 0.22;
      }
    }

    // 中央光呼吸
    if (!state.doorOpened) {
      centerLight.intensity = 2.7 + Math.sin(worldTime * 0.9) * 0.16;
    }

    // 香炉青烟
    var cps = platform.censer;
    if (cps) {
      var smokeObj = cps.userData.smoke;
      if (cps.userData.lit) {
        smokeObj.visible = true;
        var sPos = cps.userData.smokePos;
        var sSeed = cps.userData.smokeSeed;
        for (var q = 0; q < sSeed.length; q++) {
          var sd = sSeed[q];
          sd.t += dt * sd.sp;
          if (sd.t > 1) sd.t -= 1;
          var rise = sd.t;
          var spread = 0.02 + rise * 0.1;
          sPos[q * 3] = Math.cos(sd.a + rise * 3.4) * spread;
          sPos[q * 3 + 1] = 0.34 + rise * 0.68;
          sPos[q * 3 + 2] = Math.sin(sd.a + rise * 3.4) * spread;
        }
        smokeObj.geometry.attributes.position.needsUpdate = true;
        smokeObj.material.opacity = 0.06 + Math.abs(Math.sin(worldTime * 0.6)) * 0.15;
        cps.userData.light.intensity = 0.9 + Math.sin(worldTime * 3.1) * 0.18;
      } else {
        smokeObj.visible = false;
        cps.userData.light.intensity = 0;
      }
    }

    // 瞬移标记
    if (aiming) {
      raycaster.setFromCamera(center, camera);
      var hitP = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(floorPlane, hitP)) {
        var c = collide(hitP.x, hitP.z);
        aimPoint = new THREE.Vector3(c[0], 0.03, c[1]);
        teleportMark.position.copy(aimPoint);
        teleportMark.visible = true;
        var s = 1 + Math.sin(worldTime * 8) * 0.06;
        teleportMark.scale.set(s, s, s);
        var ok = true;
        for (var ci = 0; ci < circles.length; ci++) {
          if (Math.hypot(aimPoint.x - circles[ci].x, aimPoint.z - circles[ci].z) < circles[ci].r + 0.4) ok = false;
        }
        teleportMark.visible = aimPoint.distanceTo(camera.position) < 10 && ok;
      } else {
        teleportMark.visible = false;
        aimPoint = null;
      }
    } else if (teleportMark) {
      teleportMark.visible = false;
    }
  }

  /* -------------------------------------------------------------- 事件 */
  function onMouseMove(e) {
    if (!locked) return;
    yaw -= e.movementX * CFG.mouseSens;
    pitch -= e.movementY * CFG.mouseSens;
    pitch = Math.max(-1.4, Math.min(1.4, pitch));
  }

  function onWheel(e) {
    if (!state.started || state.ended) return;
    e.preventDefault();
    var fov = camera.fov + (e.deltaY > 0 ? 3 : -3);
    camera.fov = Math.max(42, Math.min(84, fov));
    camera.updateProjectionMatrix();
  }

  function onMouseDown(e) {
    if (!state.started || state.ended) return;
    if (e.button === 2) {
      aiming = true;
    } else if (e.button === 0) {
      if (!locked) { lockPointer(); return; }
    }
  }

  function onMouseUp(e) {
    if (e.button === 2 && aiming) {
      aiming = false;
      if (aimPoint && teleportMark.visible) doTeleport(aimPoint);
      if (teleportMark) teleportMark.visible = false;
    }
  }

  function doTeleport(p) {
    var fade = $('fade');
    fade.style.opacity = '1';
    Sfx.teleport();
    setTimeout(function () {
      camera.position.x = p.x;
      camera.position.z = p.z;
      camera.position.y = CFG.eye;
      fade.style.opacity = '0';
    }, 150);
  }

  function onClick() {
    if (!state.started || state.ended) return;
    if (!locked) { lockPointer(); return; }
    interact();
  }

  function onPointerLockChange() {
    locked = document.pointerLockElement === canvas;
    if (!locked) {
      setPrompt('');
    }
  }

  function onKeyDown(e) {
    var k = e.key.toLowerCase();
    keys[k] = true;
    if (!state.started || state.ended) return;
    if (k === 'e' || k === 'f') {
      e.preventDefault();
      interact();
    }
    if (k === 'p') takePhoto();
    if (k === 'r') rotateHeld();
    if (k === 'escape') setPrompt('');
  }

  function onKeyUp(e) {
    keys[e.key.toLowerCase()] = false;
  }

  /* ------------------------------------------------------------ 主循环 */
  var clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    var dt = Math.min(clock.getDelta(), 0.05);
    updateTweens(dt);
    if (state.started) {
      updatePlayer(dt);
      updateTargets(dt);
      updateWorld(dt);
    } else {
      // 标题界面时缓慢环视
      yaw = Math.sin(worldTime * 0.12) * 0.06;
      camera.rotation.set(-0.02, yaw, 0);
      worldTime += dt;
    }
    renderer.render(scene, camera);
  }

  /* -------------------------------------------------------------- 启动 */
  function build() {
    buildRoom();
    buildLanterns();
    buildPlatform();
    buildPedestals();
    buildShelves();
    buildBeasts();
    buildCabinet();
    buildChime();
    buildPhotoPanel();
    buildAlbum();
    buildDoor();
    buildDust();
    buildTeleportMark();
  }

  function bindEvents() {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('click', onClick);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    $('startBtn').addEventListener('click', function () {
      Sfx.init();
      Sfx.bell(523, 0.18);
      $('start').classList.add('hidden');
      state.started = true;
      camera.position.set(0, CFG.eye, 5.6);
      yaw = 0; pitch = 0;
      lockPointer();
      setTimeout(function () { toast('捧起书架上的异兽，放回写有名字的台座'); }, 700);
    });

    $('againBtn').addEventListener('click', function () { location.reload(); });
  }

  build();
  loadModels();
  bindEvents();
  updateCounter();
  animate();
})();