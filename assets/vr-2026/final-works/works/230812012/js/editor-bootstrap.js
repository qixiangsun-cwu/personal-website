// 在载入编辑器前准备一份可部署的最终场景布局。
// 远程网站使用 scene-layout.json；本地开发地址继续优先保留浏览器编辑记录。
(function () {
  'use strict';

  const STATIC_LAYOUT_URL = './scene-layout.json';
  const EDITOR_URL = './js/editor.js?v=20261130a';
  const KEYS = {
    edits: 'lantern-edits',
    additions: 'lantern-added-models',
    lightEdits: 'lantern-light-edits',
    staticVersion: 'lantern-static-layout-version'
  };

  function parseStored(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || 'null');
      return value === null ? fallback : value;
    } catch (error) {
      return fallback;
    }
  }

  function hasLocalLayout() {
    const edits = parseStored(KEYS.edits, []);
    const additions = parseStored(KEYS.additions, []);
    const lightEdits = parseStored(KEYS.lightEdits, {});
    return (Array.isArray(edits) && edits.length > 0) ||
      (Array.isArray(additions) && additions.length > 0) ||
      (lightEdits && typeof lightEdits === 'object' &&
        Object.keys(lightEdits).length > 0);
  }

  function isLocalDevelopment() {
    const host = location.hostname;
    return host === 'localhost' || host === '::1' ||
      /^127\.(?:\d{1,3}\.){2}\d{1,3}$/.test(host);
  }

  function seedLayout(layout) {
    if (!layout || layout.format !== 'lantern-scene-layout') {
      throw new Error('scene-layout.json 格式不正确');
    }
    if (!Array.isArray(layout.edits) || !Array.isArray(layout.additions) ||
      !layout.lightEdits || typeof layout.lightEdits !== 'object') {
      throw new Error('scene-layout.json 缺少 edits、additions 或 lightEdits');
    }
    localStorage.setItem(KEYS.edits, JSON.stringify(layout.edits));
    localStorage.setItem(KEYS.additions, JSON.stringify(layout.additions));
    localStorage.setItem(KEYS.lightEdits, JSON.stringify(layout.lightEdits));
    localStorage.setItem(KEYS.staticVersion, layout.exportedAt || 'unknown');
    return {
      edits: layout.edits.length,
      additions: layout.additions.length,
      lightEdits: Object.keys(layout.lightEdits).length
    };
  }

  function loadEditor() {
    const script = document.createElement('script');
    script.src = EDITOR_URL;
    script.async = false;
    script.onload = function () {
      window.__EDITOR_READY = true;
    };
    script.onerror = function () {
      window.__EDITOR_READY = false;
      console.error('[scene-layout] 编辑器脚本加载失败');
    };
    document.body.appendChild(script);
  }

  async function bootstrap() {
    const local = isLocalDevelopment();
    if (local && hasLocalLayout()) {
      window.__SCENE_LAYOUT_STATUS = 'local-storage-preserved';
      loadEditor();
      return;
    }

    try {
      const response = await fetch(STATIC_LAYOUT_URL, { cache: 'no-store' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const layout = await response.json();
      const counts = seedLayout(layout);
      window.__SCENE_LAYOUT_STATUS = 'static-layout-loaded';
      window.__SCENE_LAYOUT_COUNTS = counts;
      console.info('[scene-layout] 已加载部署布局', counts);
    } catch (error) {
      window.__SCENE_LAYOUT_STATUS = 'static-layout-unavailable';
      console.warn('[scene-layout] 无法读取 scene-layout.json，将继续使用本地记录', error);
    }
    loadEditor();
  }

  bootstrap();
})();
