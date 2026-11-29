/**
 * ui.js —— HTML 覆盖层：目录、平面导览、准星、情境提示、帮助、HUD
 * 注意：这些 DOM 在 VR 头显里看不到，所以关键信息全部另有一份"世界内"呈现
 *      （信息卡 / 展签 / 导览光柱），这是本项目"两端等价"策略的一半。
 */
import { ROOM } from './config.js';

const $ = id => document.getElementById(id);

export class UI {
  constructor() {
    this.el = {
      modeChip: $('modeChip'),
      perfChip: $('perfChip'),
      eyeChip: $('eyeChip'),
      btnQuality: $('btnQuality'),
      btnAudio: $('btnAudio'),
      btnGuide: $('btnGuide'),
      btnHelp: $('btnHelp'),
      btnVR: $('btnVR'),
      artList: $('artList'),
      listCount: $('listCount'),
      favCount: $('favCount'),
      btnTelemetry: $('btnTelemetry'),
      minimap: $('minimap'),
      miniCoord: $('miniCoord'),
      crosshair: $('crosshair'),
      hint: $('hint'),
      hintKeys: $('hintKeys'),
      hintText: $('hintText'),
      toast: $('toast'),
      live: $('live'),
      helpModal: $('helpModal'),
      btnCloseHelp: $('btnCloseHelp'),
      boot: $('boot'),
      btnEnter: $('btnEnter'),
      btnEnterVR: $('btnEnterVR'),
      bootBar: $('bootBar'),
      bootStatusText: $('bootStatusText'),
      bootStatus: $('bootStatus'),
      hudTop: $('hudTop'),
      btnCard: $('btnCard'),
      btnCardText: $('btnCardText'),
    };
    this.mm = this.el.minimap.getContext('2d');
    this.mmStatic = null;
    this.hintTimer = 0;
    this.toastTimer = 0;
    this.lastMinimap = 0;
    this.currentHint = '';
    this.listKey = '';
  }

  bind(handlers) {
    this.el.btnQuality.addEventListener('click', handlers.quality);
    this.el.btnAudio.addEventListener('click', handlers.audio);
    this.el.btnGuide.addEventListener('click', handlers.guide);
    this.el.btnHelp.addEventListener('click', handlers.help);
    this.el.btnCloseHelp.addEventListener('click', handlers.help);
    this.el.btnTelemetry.addEventListener('click', handlers.telemetry);
    this.el.btnEnter.addEventListener('click', handlers.enter);
    this.el.btnEnterVR.addEventListener('click', () => handlers.enter(true));
    this.el.btnVR.addEventListener('click', handlers.vr);
    if (this.el.btnCard) this.el.btnCard.addEventListener('click', handlers.card);
    this.el.helpModal.addEventListener('click', e => {
      if (e.target === this.el.helpModal) handlers.help();
    });
  }

  /* ---------- 目录 ---------- */
  buildList(artworks, thumbs, onSelect) {
    this.el.artList.innerHTML = '';
    artworks.forEach((a, i) => {
      const li = document.createElement('li');
      li.tabIndex = 0;
      li.dataset.id = a.id;
      li.setAttribute('role', 'button');
      li.setAttribute('aria-label', `第 ${i + 1} 幅：${a.title}，${a.series || ''}。回车前往。`);
      li.innerHTML = `
        <span class="thumb"><img src="${thumbs[i]}" alt="" /><span class="fav" hidden>♥</span></span>
        <span>
          <span class="list-title">${a.title}</span>
          <span class="list-meta">${a.series || ''}</span>
        </span>`;
      const go = () => onSelect(a, i);
      li.addEventListener('click', go);
      li.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); }
      });
      this.el.artList.appendChild(li);
    });
    this.refreshList(artworks);
  }

  refreshList(artworks) {
    const key = artworks.map(a => `${a.id}:${a.visited ? 1 : 0}:${a.favorite ? 1 : 0}`).join('|');
    if (key === this.listKey) return;
    this.listKey = key;
    [...this.el.artList.children].forEach((li, i) => {
      const a = artworks[i];
      li.classList.toggle('visited', !!a.visited);
      li.classList.toggle('active', !!a.focused);
      li.querySelector('.fav').hidden = !a.favorite;
    });
    const visited = artworks.filter(a => a.visited).length;
    this.el.listCount.textContent = `${visited} / ${artworks.length}`;
    const favs = artworks.filter(a => a.favorite).length;
    this.el.favCount.textContent = `收藏 ${favs}`;
  }

  /* ---------- 提示 ---------- */
  setHint(keys, text) {
    const key = `${keys.join(',')}|${text}`;
    if (key === this.currentHint) return;
    this.currentHint = key;
    this.el.hintKeys.innerHTML = keys.map(k => `<kbd>${k}</kbd>`).join('');
    this.el.hintText.textContent = text;
    this.el.hint.classList.toggle('show', !!text);
  }

  setCrosshair(active) {
    this.el.crosshair.classList.toggle('active', active);
  }

  /** 注视停留的可见反馈：准星外圈按 1.2 秒填满（硬门槛 11 要"看得到"） */
  setDwellProgress(p) {
    const el = this.el.crosshair;
    if (!el) return;
    if (p > 0.001) {
      el.style.setProperty('--dwell', p.toFixed(3));
      el.classList.add('dwell');
    } else if (el.classList.contains('dwell')) {
      el.classList.remove('dwell');
      el.style.setProperty('--dwell', '0');
    }
  }

  /** 聚焦时的"收起 / 展开信息卡"按钮：hidden=true 表示卡片已叉掉 */
  setCardButton(focus, hidden) {
    const btn = this.el.btnCard;
    if (!btn) return;
    btn.classList.toggle('is-hidden', !!hidden);
    btn.setAttribute('aria-pressed', String(!!hidden));
    btn.setAttribute('aria-label', hidden ? '展开信息卡' : '收起信息卡');
    if (this.el.btnCardText) {
      this.el.btnCardText.textContent = hidden ? '展开信息卡（I）' : '收起信息卡（I）';
    }
    btn.title = focus
      ? (hidden ? '重新展开信息卡（快捷键 I）' : '叉掉信息卡，留在画前观看完整画作（快捷键 I）')
      : '聚焦作品后可用';
  }

  hideCrosshair(v) {
    this.el.crosshair.classList.toggle('hidden', v);
  }

  toast(msg, ms = 1900) {
    this.el.toast.textContent = msg;
    this.el.toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('show'), ms);
  }

  announce(text) {
    this.el.live.textContent = text;
  }

  /* ---------- HUD ---------- */
  setPerf(fps, calls, tris) {
    this.el.perfChip.textContent = `${fps.toFixed(0)} fps · ${calls} dc · ${(tris / 1000).toFixed(0)}k`;
  }

  /** 眼高读数（硬门槛 9）：坐姿时标注"· 坐"，避免 1.17 m 被误读成不合理 */
  setEyeHeight(v, sitting = false) {
    if (!this.el.eyeChip) return;
    this.el.eyeChip.textContent = `眼高 ${v.toFixed(2)} m${sitting ? ' · 坐' : ''}`;
  }

  setMode(mode) {
    this.el.modeChip.textContent = mode === 'vr' ? 'VR 沉浸' : '桌面漫游';
    this.el.btnVR.textContent = mode === 'vr' ? '退出 VR' : '进入 VR';
    this.el.btnVR.classList.toggle('on', mode === 'vr');
  }

  setQualityLabel(label) { this.el.btnQuality.textContent = `画质 ${label}`; }

  setAudioLabel(on) {
    this.el.btnAudio.textContent = `声音 ${on ? '开' : '关'}`;
    this.el.btnAudio.classList.toggle('on', on);
  }

  setGuideLabel(on, idx, total) {
    this.el.btnGuide.textContent = on ? `导览 ${idx + 1}/${total}` : '导览';
    this.el.btnGuide.classList.toggle('on', on);
  }

  setVRSupported(ok) {
    this.el.btnVR.disabled = !ok;
    this.el.btnVR.title = ok ? '进入沉浸式 VR' : '此浏览器/设备不支持 WebXR，可使用键盘鼠标漫游';
    this.el.btnEnterVR.disabled = !ok;
    this.el.btnEnterVR.title = this.el.btnVR.title;
    if (!ok) this.el.btnEnterVR.textContent = 'VR 不可用';
  }

  toggleHelp(force) {
    const open = force === undefined ? !this.el.helpModal.classList.contains('open') : force;
    this.el.helpModal.classList.toggle('open', open);
    if (open) $('btnCloseHelp').focus();
    return open;
  }

  /* ---------- 开场 ---------- */
  setBootProgress(p, text) {
    this.el.bootBar.style.width = `${Math.round(p * 100)}%`;
    if (text) this.el.bootStatusText.textContent = text;
  }

  bootReady() {
    this.el.btnEnter.disabled = false;
    this.el.bootStatus.classList.add('ready');
  }

  hideBoot() {
    this.el.boot.classList.add('gone');
    setTimeout(() => { this.el.boot.style.display = 'none'; }, 1000);
  }

  /* ---------- 平面导览 ---------- */
  drawMinimap(player, world, guideTarget, t) {
    const now = performance.now();
    if (now - this.lastMinimap < 90) return;
    this.lastMinimap = now;

    const c = this.el.minimap;
    const W = c.width, H = c.height;
    const pad = 22;
    const sx = (W - pad * 2) / ROOM.width;
    const sz = (H - pad * 2) / ROOM.depth;
    const s = Math.min(sx, sz);
    const ox = W / 2, oz = H / 2;
    const mx = x => ox + x * s;
    const mz = z => oz + z * s;

    const ctx = this.mm;
    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = 'rgba(253,238,242,0.92)';
    ctx.fillRect(mx(-ROOM.width / 2), mz(-ROOM.depth / 2), ROOM.width * s, ROOM.depth * s);

    ctx.strokeStyle = 'rgba(60,42,49,0.42)';
    ctx.lineWidth = 2;
    ctx.strokeRect(mx(-ROOM.width / 2), mz(-ROOM.depth / 2), ROOM.width * s, ROOM.depth * s);

    // 展品
    world.artworks.forEach(a => {
      const x = mx(a.center.x), z = mz(a.center.z);
      const nx = a.normal.x, nz = a.normal.z;
      const len = 13;
      ctx.strokeStyle = a.favorite ? '#d96c8c' : a.visited ? '#c9909b' : 'rgba(60,42,49,0.38)';
      ctx.lineWidth = a.hl > 0.3 ? 4 : 3;
      ctx.beginPath();
      ctx.moveTo(x - nz * len / 2, z + nx * len / 2);
      ctx.lineTo(x + nz * len / 2, z - nx * len / 2);
      if (a.hl > 0.25) {
        ctx.shadowColor = 'rgba(242,162,188,0.95)';
        ctx.shadowBlur = 10;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    });

    // 长椅 / 水晶装置
    ctx.fillStyle = 'rgba(60,42,49,0.18)';
    ctx.fillRect(mx(-1.4), mz(-0.75) - 2, 2.8 * s, 4);
    ctx.fillRect(mx(5.6) - 2, mz(0.9), 4, 2.0 * s);
    ctx.beginPath();
    ctx.arc(mx(-7.0), mz(1.9), 4, 0, 6.3);
    ctx.fill();

    // 导览目标
    if (guideTarget) {
      const x = mx(guideTarget.center.x + guideTarget.normal.x * 1.7);
      const z = mz(guideTarget.center.z + guideTarget.normal.z * 1.7);
      const pulse = 8 + Math.sin(t * 4) * 3;
      ctx.strokeStyle = 'rgba(217,108,140,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, z, pulse, 0, 6.3); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, z, 2.5, 0, 6.3); ctx.fillStyle = '#d96c8c'; ctx.fill();
    }

    // 玩家
    const px = mx(player.pos.x), pz = mz(player.pos.z);
    const dir = player.yaw;
    ctx.save();
    ctx.translate(px, pz);
    ctx.rotate(-dir);
    ctx.fillStyle = '#3c2a31';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 视野扇形
    ctx.beginPath();
    ctx.moveTo(px, pz);
    ctx.arc(px, pz, 40, -dir - Math.PI / 2 - 0.55, -dir - Math.PI / 2 + 0.55);
    ctx.closePath();
    ctx.fillStyle = 'rgba(242,162,188,0.18)';
    ctx.fill();

    this.el.miniCoord.textContent = `${player.pos.x.toFixed(1)}, ${player.pos.z.toFixed(1)}`;
  }
}
