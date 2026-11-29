/**
 * music.js —— 仿网易云音乐播放器（粉色暖调）
 *  - 迷你条 + 展开播放页（黑胶唱片 / 歌词 / 歌单）
 *  - 支持标准 LRC 与网易云 JSON 逐行歌词两种格式
 *  - 与 AudioEngine 协调：音乐播放时把程序化环境音淡出，避免两层铺底打架
 */
import { TRACKS } from './config.js';

const $ = id => document.getElementById(id);

function parseLrc(text) {
  const lines = [];
  text.replace(/^\uFEFF/, '').split(/\r?\n/).forEach(raw => {
    const line = raw.trim();
    if (!line) return;

    // 网易云 JSON 逐行格式：{"t":1000,"c":[{"tx":"..."}]}
    if (line.startsWith('{')) {
      try {
        const j = JSON.parse(line);
        if (typeof j.t === 'number' && Array.isArray(j.c)) {
          const t = j.c.map(x => x.tx || '').join('').trim();
          if (t) lines.push({ time: j.t / 1000, text: t });
        }
      } catch (e) { /* 不是 JSON，忽略 */ }
      return;
    }

    // 标准 LRC：[00:12.34]歌词
    const re = /\[(\d{1,2}):(\d{1,2}(?:\.\d{1,3})?)\](.*)/g;
    let m;
    while ((m = re.exec(line))) {
      const t = parseInt(m[1], 10) * 60 + parseFloat(m[2]);
      const txt = m[3].trim();
      if (txt) lines.push({ time: t, text: txt });
    }
  });
  return lines.sort((a, b) => a.time - b.time);
}

function fmt(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export class MusicPlayer {
  constructor({ onPlayState } = {}) {
    this.tracks = TRACKS;
    this.index = 0;
    this.onPlayState = onPlayState || (() => {});
    this.mode = 'list';          // list | single | shuffle
    this.lyrics = [];
    this.lyricNodes = [];
    this.activeLyric = -1;
    this.expanded = false;
    this.ready = false;

    this.el = {
      root: $('nmPlayer'),
      cover: $('nmCover'),
      title: $('nmTitle'),
      artist: $('nmArtist'),
      play: $('nmPlay'),
      prev: $('nmPrev'),
      next: $('nmNext'),
      fill: $('nmBarFill'),
      time: $('nmTime'),
      expand: $('nmExpand'),
      panel: $('nmPanel'),
      close: $('nmClose'),
      discCover: $('nmDiscCover'),
      pTitle: $('nmPTitle'),
      pArtist: $('nmPArtist'),
      pPlay: $('nmPPlay'),
      pPrev: $('nmPPrev'),
      pNext: $('nmPNext'),
      pFill: $('nmPFill'),
      lyrics: $('nmLyrics'),
      playlist: $('nmPlaylist'),
      mode: $('nmMode'),
      vol: $('nmVol'),
      volFill: $('nmVolFill'),
      pTime: $('nmPTime'),
      pDur: $('nmPDur'),
      bar: $('nmBar'),
      disc: $('nmDisc'),
    };

    this.audio = new Audio();
    this.audio.preload = 'metadata';
    this.audio.volume = 0.55;

    this._bind();
    this._buildPlaylist();
    this._load(0, { autoplay: false });
  }

  /* ---------------- 绑定 ---------------- */
  _bind() {
    const a = this.audio;

    this.el.play.addEventListener('click', () => this.toggle());
    this.el.pPlay.addEventListener('click', () => this.toggle());
    this.el.prev.addEventListener('click', () => this.step(-1));
    this.el.pPrev.addEventListener('click', () => this.step(-1));
    this.el.next.addEventListener('click', () => this.step(1));
    this.el.pNext.addEventListener('click', () => this.step(1));

    this.el.expand.addEventListener('click', () => this.togglePanel());
    this.el.close.addEventListener('click', () => this.togglePanel(false));

    this.el.mode.addEventListener('click', () => this.cycleMode());

    a.addEventListener('timeupdate', () => this._tick());
    a.addEventListener('loadedmetadata', () => this._tick());
    a.addEventListener('ended', () => this._onEnded());
    a.addEventListener('play', () => this._reflectState(true));
    a.addEventListener('pause', () => this._reflectState(false));

    // 点击进度条 seek
    const seek = (e, bar) => {
      const r = bar.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      if (isFinite(a.duration)) a.currentTime = p * a.duration;
    };
    this.el.bar.addEventListener('click', e => seek(e, this.el.bar));
    this._panelBar = $('nmPanelBar');
    if (this._panelBar) this._panelBar.addEventListener('click', e => seek(e, this._panelBar));

    // 音量
    const volBar = this.el.vol;
    const setVol = e => {
      const r = volBar.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (e.clientY ? (r.bottom - e.clientY) : 0.55) / r.height));
      a.volume = p;
      this.el.volFill.style.height = `${p * 100}%`;
    };
    volBar.addEventListener('click', setVol);

    // 键盘：空格在播放器聚焦时也生效
    document.addEventListener('keydown', e => {
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (e.key === 'Escape' && this.expanded) { this.togglePanel(false); }
    });
  }

  _buildPlaylist() {
    this.el.playlist.innerHTML = '';
    this.tracks.forEach((t, i) => {
      const li = document.createElement('li');
      li.innerHTML = `<span class="nm-idx">${String(i + 1).padStart(2, '0')}</span>
        <span class="nm-pl-meta"><b>${t.title}</b><i>${t.artist}</i></span>
        <span class="nm-pl-album">${t.album || ''}</span>`;
      li.addEventListener('click', () => this._load(i, { autoplay: true }));
      this.el.playlist.appendChild(li);
    });
  }

  /* ---------------- 播放控制 ---------------- */
  async _load(i, { autoplay = false } = {}) {
    this.index = (i + this.tracks.length) % this.tracks.length;
    const t = this.tracks[this.index];

    this.el.title.textContent = t.title;
    this.el.artist.textContent = t.artist;
    this.el.pTitle.textContent = t.title;
    this.el.pArtist.textContent = t.artist;
    this.el.cover.src = 'assets/artworks/A01.jpg';
    this.el.discCover.src = 'assets/artworks/A01.jpg';

    [...this.el.playlist.children].forEach((li, k) => li.classList.toggle('on', k === this.index));

    this.audio.src = encodeURI(t.file);
    this.lyrics = [];
    this.lyricNodes = [];
    this.activeLyric = -1;
    this.el.lyrics.innerHTML = '<div class="nm-lrc-hint">正在载入歌词…</div>';

    if (t.lrc) {
      try {
        const res = await fetch(encodeURI(t.lrc));
        const text = await res.text();
        this.lyrics = parseLrc(text);
        this._renderLyrics();
      } catch (e) {
        this.el.lyrics.innerHTML = '<div class="nm-lrc-hint">歌词加载失败</div>';
      }
    } else {
      this.el.lyrics.innerHTML = '<div class="nm-lrc-hint">暂无歌词</div>';
    }

    this.el.fill.style.width = '0%';
    this.el.pFill.style.width = '0%';
    this.el.time.textContent = '00:00';

    if (autoplay) {
      try {
        await this.audio.play();
        this.ready = true;
      } catch (e) { /* 等待用户手势 */ }
    }
  }

  async play() {
    try {
      await this.audio.play();
      this.ready = true;
    } catch (e) {
      // 浏览器策略：需要用户手势；等下一次点击顶栏图标
    }
  }

  pause() { this.audio.pause(); }

  toggle() {
    if (this.audio.paused) this.play();
    else this.pause();
  }

  step(dir) {
    const next = this.mode === 'shuffle'
      ? Math.floor(Math.random() * this.tracks.length)
      : this.index + dir;
    this._load(next, { autoplay: true });
  }

  cycleMode() {
    const order = ['list', 'single', 'shuffle'];
    this.mode = order[(order.indexOf(this.mode) + 1) % order.length];
    const label = { list: '列表循环', single: '单曲循环', shuffle: '随机播放' }[this.mode];
    this.el.mode.textContent = { list: '⟳', single: '↻1', shuffle: '⇄' }[this.mode];
    this.el.mode.title = label;
    this.el.mode.dataset.mode = this.mode;
  }

  _onEnded() {
    if (this.mode === 'single') {
      this.audio.currentTime = 0;
      this.play();
      return;
    }
    this.step(1);
  }

  _reflectState(playing) {
    this.el.play.textContent = playing ? '❚❚' : '▶';
    this.el.pPlay.textContent = playing ? '❚❚' : '▶';
    this.el.root.classList.toggle('playing', playing);
    this.el.disc.classList.toggle('spinning', playing);
    this.onPlayState(playing && !this.audio.paused);
  }

  _tick() {
    const a = this.audio;
    const d = a.duration || 0;
    const p = d ? a.currentTime / d : 0;
    this.el.fill.style.width = `${p * 100}%`;
    this.el.pFill.style.width = `${p * 100}%`;
    this.el.time.textContent = fmt(a.currentTime);
    const pt = this.el.pTime, pd = this.el.pDur;
    if (pt) pt.textContent = fmt(a.currentTime);
    if (pd) pd.textContent = fmt(d);
    this._syncLyrics(a.currentTime);
  }

  /* ---------------- 歌词 ---------------- */
  _renderLyrics() {
    const box = this.el.lyrics;
    box.innerHTML = '';
    this.lyricNodes = [];

    if (!this.lyrics.length) {
      box.innerHTML = '<div class="nm-lrc-hint">纯音乐，请欣赏</div>';
      return;
    }
    // 只有一个时间点的"纯音乐"占位
    if (this.lyrics.length <= 1) {
      box.innerHTML = `<div class="nm-lrc-hint">${this.lyrics[0]?.text || '纯音乐，请欣赏'}</div>`;
      return;
    }

    this.lyrics.forEach((l, i) => {
      const div = document.createElement('div');
      div.className = 'nm-lrc-line';
      div.textContent = l.text;
      div.addEventListener('click', () => {
        if (isFinite(this.audio.duration)) this.audio.currentTime = l.time;
      });
      box.appendChild(div);
      this.lyricNodes.push(div);
    });
    box.classList.add('has-lrc');
  }

  _syncLyrics(t) {
    if (!this.lyricNodes.length) return;
    let idx = -1;
    for (let i = 0; i < this.lyrics.length; i++) {
      if (this.lyrics[i].time <= t + 0.25) idx = i;
      else break;
    }
    if (idx === this.activeLyric) return;
    this.activeLyric = idx;
    this.lyricNodes.forEach((n, i) => n.classList.toggle('on', i === idx));
    const node = this.lyricNodes[idx];
    if (node && this.expanded) {
      const offset = node.offsetTop - this.el.lyrics.clientHeight * 0.42;
      this.el.lyrics.scrollTo({ top: Math.max(0, offset), behavior: 'smooth' });
    }
  }

  /* ---------------- 展开页 ---------------- */
  togglePanel(force) {
    this.expanded = force === undefined ? !this.expanded : force;
    this.el.root.classList.toggle('expanded', this.expanded);
    this.el.panel.setAttribute('aria-hidden', this.expanded ? 'false' : 'true');
    document.body.classList.toggle('music-open', this.expanded);
    if (this.expanded) this._syncLyrics(this.audio.currentTime);
  }

  /** 展厅进入后自动起播（由用户点击"进入展厅"触发，满足浏览器手势要求） */
  async startAmbient() {
    await this.play();
  }
}
