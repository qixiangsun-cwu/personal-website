/* Shared reading controls: three display modes + two font families.
   Include with <link rel="stylesheet" href="assets/python-bigdata-2026/reader/reader.css">
   and <script src="assets/python-bigdata-2026/reader/reader.js" defer></script>. */
(function () {
  if (document.getElementById('rdRoot')) return;

  var body = document.body;
  var KEY_MODE = 'pybigdata-reader-mode';
  var KEY_FONT = 'pybigdata-reader-font';
  var MODES = [
    { v: 'full', label: '讲义', desc: '完整讲解' },
    { v: 'outline', label: '提纲', desc: '只看骨架' },
    { v: 'project', label: '投影', desc: '大字高对比' }
  ];

  function read(key, fallback) {
    try { return localStorage.getItem(key) || fallback; } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, value); } catch (e) {}
  }
  function validMode(v) {
    return MODES.some(function (m) { return m.v === v; }) ? v : 'full';
  }

  var root = document.createElement('div');
  root.className = 'rd';
  root.id = 'rdRoot';
  root.innerHTML =
    '<div class="rd-panel" id="rdPanel" role="dialog" aria-label="阅读设置" hidden>' +
      '<div class="rd-head"><span class="rd-title">阅读设置</span>' +
        '<button class="rd-close" id="rdClose" type="button" aria-label="关闭阅读设置">×</button></div>' +
      '<div class="rd-cap">显示模式</div>' +
      '<div class="rd-modes" id="rdModes" role="group" aria-label="显示模式">' +
        MODES.map(function (m) {
          return '<button type="button" data-mode="' + m.v + '"><b>' + m.label + '</b><small>' + m.desc + '</small></button>';
        }).join('') +
      '</div>' +
      '<div class="rd-hr"></div>' +
      '<div class="rd-row"><span>字体</span>' +
        '<div class="rd-fonts" id="rdFonts" role="group" aria-label="字体">' +
          '<button type="button" data-font="sans">非衬线</button>' +
          '<button type="button" data-font="serif">衬线</button>' +
        '</div></div>' +
      '<p class="rd-note">设置保存在本机浏览器，只影响阅读显示。</p>' +
    '</div>' +
    '<button class="rd-btn" id="rdBtn" type="button" aria-expanded="false" aria-controls="rdPanel">' +
      '<span class="rd-aa">Aa</span><em>阅读设置</em></button>';
  document.body.appendChild(root);

  var btn = document.getElementById('rdBtn');
  var panel = document.getElementById('rdPanel');
  var close = document.getElementById('rdClose');
  var modes = document.getElementById('rdModes');
  var fonts = document.getElementById('rdFonts');
  var mode = validMode(read(KEY_MODE, 'full'));
  var defaultFont = body.getAttribute('data-reader-font') === 'serif' ? 'serif' : 'sans';
  var font = read(KEY_FONT, defaultFont) === 'serif' ? 'serif' : 'sans';

  function paint() {
    Array.prototype.forEach.call(modes.querySelectorAll('button'), function (b) {
      var on = b.getAttribute('data-mode') === mode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    Array.prototype.forEach.call(fonts.querySelectorAll('button'), function (b) {
      var on = b.getAttribute('data-font') === font;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    body.classList.toggle('mode-outline', mode === 'outline');
    body.classList.toggle('mode-project', mode === 'project');
    body.classList.toggle('font-serif', font === 'serif');
    body.classList.toggle('font-sans', font === 'sans');
  }
  function closePanel() {
    panel.setAttribute('hidden', '');
    btn.setAttribute('aria-expanded', 'false');
  }
  function openPanel() {
    panel.removeAttribute('hidden');
    btn.setAttribute('aria-expanded', 'true');
  }

  paint();

  modes.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    mode = validMode(b.getAttribute('data-mode'));
    write(KEY_MODE, mode);
    paint();
    closePanel();
  });
  fonts.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    font = b.getAttribute('data-font') === 'serif' ? 'serif' : 'sans';
    write(KEY_FONT, font);
    paint();
  });
  btn.addEventListener('click', function () {
    if (panel.hasAttribute('hidden')) openPanel(); else closePanel();
  });
  close.addEventListener('click', closePanel);
  document.addEventListener('click', function (e) {
    if (!panel.hasAttribute('hidden') && !e.target.closest('#rdRoot')) closePanel();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closePanel();
  });
})();
