import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as P from './props.js';

/* ============================================================
   界面层：HUD / 图鉴 / 画符 / 语音 / 拍照 / 对话
   ============================================================ */

const $ = (s) => document.querySelector(s);

const ARTIFACTS = [
  {
    name: '龙虎山铜钟',
    desc: '天师府法器，悬于前院钟楼。钟身自肩至唇渐侈，腰部铸云雷回纹，钟面列钟乳四层共四十八枚，钮作蒲牢伏龙。道教以钟声通三界，晨钟暮鼓，警醒世人。',
    build() { return P.makeArtifactBell(); },
  },
  {
    name: '朱砂符箓',
    desc: '黄纸墨书，绫绢装裱。上为云篆符头，中列「敕令」与符胆，下钤朱印，旁附北斗七星与罡线。道教谓符为「天地之真信」，画符须凝神静气，笔断意连，方能以符通神。',
    build() { return P.makeArtifactTalisman(); },
  },
  {
    name: '龙纹铜香炉',
    desc: '天师府供器，置于中院甬道。三兽足鼎立，双耳作卷云上扬，鼓腹饰云雷纹，穹盖上蟠龙为钮。炉中常燃降真香，青烟袅袅，为道教斋醮科仪中通神达意之器。',
    build() { return P.makeArtifactCenser(); },
  },
];

export class UI {
  constructor(audio) {
    this.audio = audio;
    this.world = null;
    this.modal = null;

    this.loading = $('#loading');
    this.loadBar = $('#loadBar');
    this.loadPct = $('#loadPct');
    this.prompt = $('#prompt');
    this.crosshair = $('#crosshair');
    this.toastEl = $('#toast');
    this.toastTimer = null;

    this.bindStatic();
    this.initCodex();
  }

  /* ── 基础 ── */
  bindStatic() {
    document.querySelectorAll('[data-close]').forEach((el) => {
      el.addEventListener('click', () => this.closeModal());
    });
    document.querySelectorAll('.modal').forEach((m) => {
      m.addEventListener('click', (e) => { if (e.target === m) this.closeModal(); });
    });
    $('#btnHelp').onclick = () => this.openModal('#helpModal');
    $('#btnCodex').onclick = () => this.openCodex(0);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.closeModal();
    });
  }

  setProgress(p) {
    const v = Math.round(p * 100);
    this.loadBar.style.width = v + '%';
    this.loadPct.textContent = v + '%';
  }
  hideLoading() {
    this.loading.classList.add('hide');
    setTimeout(() => { this.loading.style.display = 'none'; }, 950);
  }

  toast(msg, ms = 2000) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), ms);
  }

  setPrompt(html) {
    if (!html) { this.prompt.classList.remove('show'); return; }
    this.prompt.innerHTML = html;
    this.prompt.classList.add('show');
  }
  setHot(on) { this.crosshair.classList.toggle('hot', on); }

  /* 注视停留环 */
  dwell(v) {
    const el = $('#dwell');
    const c = el.querySelector('circle');
    if (v <= 0) { el.classList.remove('show'); c.style.strokeDashoffset = 100; return; }
    el.classList.add('show');
    c.style.strokeDashoffset = 100 - v * 100;
  }

  fade(cb) {
    const m = $('#fadeMask');
    m.classList.add('on');
    setTimeout(() => { cb && cb(); setTimeout(() => m.classList.remove('on'), 120); }, 450);
  }

  /* ── 场景导航 ── */
  buildNav(zones, onSelect) {
    const nav = $('#zoneNav');
    nav.innerHTML = '';
    zones.forEach((z, i) => {
      const b = document.createElement('button');
      b.className = 'zbtn';
      b.innerHTML = `<span class="idx">0${i + 1}</span><span>${z.name}</span>`;
      b.onclick = () => onSelect(i);
      nav.appendChild(b);
    });
  }
  setActiveZone(i) {
    document.querySelectorAll('.zbtn').forEach((b, k) => b.classList.toggle('active', k === i));
  }

  /* ── 弹窗 ── */
  openModal(sel) {
    this.closeModal();
    const m = $(sel);
    m.classList.add('show');
    this.modal = m;
    document.exitPointerLock && document.exitPointerLock();
  }
  closeModal() {
    document.querySelectorAll('.modal.show').forEach((m) => m.classList.remove('show'));
    this.modal = null;
    this.closeDialog();
    this.codexOpen = false;
  }
  get isModalOpen() { return !!document.querySelector('.modal.show'); }

  /* ── NPC 对话 ── */
  showDialog(text, onNext) {
    $('#dialogTxt').textContent = text;
    $('#dialogBox').classList.add('show');
    this.dialogNext = onNext;
    document.exitPointerLock && document.exitPointerLock();
  }
  advanceDialog() {
    if (this.dialogNext) this.dialogNext();
  }
  closeDialog() {
    $('#dialogBox').classList.remove('show');
    this.dialogNext = null;
  }

  /* ═════════ 3D 图鉴 ═════════ */
  initCodex() {
    const canvas = $('#artifactCanvas');
    this.codexRenderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.codexRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.codexScene = new THREE.Scene();
    this.codexCamera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    this.codexCamera.position.set(2.4, 2.0, 4.6);

    this.codexScene.add(new THREE.HemisphereLight(0xf2ead6, 0x2a3a30, 1.4));
    const key = new THREE.DirectionalLight(0xfff0d0, 2.6);
    key.position.set(4, 6, 5); this.codexScene.add(key);
    const rim = new THREE.DirectionalLight(0x7fd0c0, 1.6);
    rim.position.set(-5, 2, -4); this.codexScene.add(rim);

    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.9, 0.24, 40),
      P.mat(0x2f3a33, { flat: false, roughness: 0.7 }));
    pedestal.position.y = -1.2;
    this.codexScene.add(pedestal);

    this.controls = new OrbitControls(this.codexCamera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.2;
    this.controls.maxDistance = 9;
    this.controls.target.set(0, 0, 0);

    this.artifact = null;
    this.codexIndex = 0;

    const list = $('#codexList');
    ARTIFACTS.forEach((a, i) => {
      const b = document.createElement('button');
      b.className = 'cbtn';
      b.textContent = a.name;
      b.onclick = () => this.openCodex(i);
      list.appendChild(b);
    });

    $('#artifactZoom').oninput = (e) => {
      const z = parseFloat(e.target.value);
      $('#zoomVal').textContent = z.toFixed(2) + '×';
      if (this.artifact) this.artifact.scale.setScalar(z);
    };
  }

  openCodex(i = 0) {
    this.openModal('#codexModal');
    this.codexOpen = true;
    this.selectArtifact(i);
    requestAnimationFrame(() => this.resizeCodex());
    this.audio.init();
    this.audio.beep(520, 0.08);
  }

  selectArtifact(i) {
    this.codexIndex = i;
    if (this.artifact) {
      this.codexScene.remove(this.artifact);
      this.artifact.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    }
    const a = ARTIFACTS[i];
    this.artifact = a.build();
    this.artifact.rotation.set(0, 0, 0);
    this.artifact.scale.setScalar(1);
    $('#artifactZoom').value = 1;
    $('#zoomVal').textContent = '1.00×';
    // 居中
    const box = new THREE.Box3().setFromObject(this.artifact);
    const c = box.getCenter(new THREE.Vector3());
    this.artifact.position.sub(c);
    this.codexScene.add(this.artifact);
    $('#artName').textContent = a.name;
    $('#artDesc').textContent = a.desc;
    document.querySelectorAll('.cbtn').forEach((b, k) => b.classList.toggle('active', k === i));
  }

  resizeCodex() {
    const c = $('#artifactCanvas');
    const w = c.clientWidth || 600;
    const h = c.clientHeight || 340;
    this.codexRenderer.setSize(w, h, false);
    this.codexCamera.aspect = w / h;
    this.codexCamera.updateProjectionMatrix();
  }

  updateCodex(dt, t) {
    if (!this.codexOpen) return;
    if (this.artifact) this.artifact.rotation.y = Math.sin(t * 0.45) * 0.55;
    this.controls.update();
    this.codexRenderer.render(this.codexScene, this.codexCamera);
  }

  /* ═════════ 画符 ═════════ */
  openDraw() {
    this.openModal('#drawModal');
    this.initDraw();
    this.audio.init();
  }

  initDraw() {
    const cv = $('#drawCanvas');
    const wrap = $('#drawArea');
    const dpr = Math.min(window.devicePixelRatio, 2);
    cv.width = wrap.clientWidth * dpr;
    cv.height = wrap.clientHeight * dpr;
    const ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#b23a2f';
    ctx.lineWidth = 6;
    this.drawCtx = ctx;
    this.drawStrokes = 0;
    this.drawing = false;

    const pos = (e) => {
      const r = cv.getBoundingClientRect();
      return { x: (e.clientX - r.left), y: (e.clientY - r.top) };
    };
    cv.onpointerdown = (e) => {
      cv.setPointerCapture(e.pointerId);
      this.drawing = true;
      this.drawStrokes++;
      const p = pos(e);
      ctx.beginPath(); ctx.moveTo(p.x, p.y);
      this.lastPt = p;
      this.updateDrawStats();
    };
    cv.onpointermove = (e) => {
      if (!this.drawing) return;
      const p = pos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      this.lastPt = p;
    };
    cv.onpointerup = () => { this.drawing = false; this.updateDrawStats(); };
    cv.onpointerleave = () => { this.drawing = false; };

    $('#drawClear').onclick = () => this.initDraw();
    $('#drawBurn').onclick = () => this.burnTalisman();
    $('#speakBtn').onclick = () => this.listenSpell();
  }

  updateDrawStats() {
    const cv = $('#drawCanvas');
    const ctx = this.drawCtx;
    let painted = 0;
    const step = 8;
    try {
      const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
      for (let y = 0; y < cv.height; y += step * 2) {
        for (let x = 0; x < cv.width; x += step * 2) {
          const a = data[(y * cv.width + x) * 4 + 3];
          if (a > 30) painted++;
        }
      }
    } catch (err) { /* ignore */ }
    const total = Math.ceil(cv.height / (step * 2)) * Math.ceil(cv.width / (step * 2));
    const pct = Math.min(100, Math.round((painted / total) * 100));
    $('#drawScore').textContent = `笔画数：${this.drawStrokes}　·　覆盖度：${pct}%`;
    return pct;
  }

  burnTalisman() {
    const pct = this.updateDrawStats();
    if (pct < 2) { this.toast('符纸尚空，请先落笔'); return; }
    this.audio.bell(392, 2.6);
    this.toast('符成！金光护体，福泽绵长');
    if (this.world) {
      this.world.flashTalisman && this.world.flashTalisman();
    }
    setTimeout(() => this.closeModal(), 900);
  }

  listenSpell() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      this.audio.bell(523, 1.6);
      this.toast('此浏览器不支持语音识别，已改为手动念咒');
      if (this.world) this.world.flashTalisman && this.world.flashTalisman();
      return;
    }
    const rec = new SR();
    rec.lang = 'zh-CN';
    rec.interimResults = false;
    this.toast('请念出：「急急如律令」');
    rec.onresult = (e) => {
      const text = e.results[0][0].transcript;
      if (/律令|急急/.test(text)) {
        this.audio.bell(523, 2.2);
        this.toast('咒语应验：「' + text + '」');
        if (this.world) this.world.flashTalisman && this.world.flashTalisman();
      } else {
        this.toast('未听清（识别为：「' + text + '」），请再试');
      }
    };
    rec.onerror = () => this.toast('语音识别失败，请检查麦克风权限');
    try { rec.start(); } catch (e) { this.toast('语音启动失败'); }
  }

  /* ═════════ 拍照 ═════════ */
  openPhoto(url, meta) {
    $('#photoPreview').src = url;
    $('#photoMeta').textContent = meta || '';
    const a = $('#photoDownload');
    a.href = url;
    this.openModal('#photoModal');
  }
}
