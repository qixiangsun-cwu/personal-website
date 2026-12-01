/* Local, opt-in experience export. This measures observed events, not headset certification. */
(() => {
  'use strict';
  const startedAt = performance.now();
  const samples = { pc: [], vr: [] };
  const MAX_SAMPLES = 12000;
  const goals = [];
  let app, studio, lastTime = null, lastMode = null;
  const draws = {pc:null, vr:null};
  const hidden = {pc:{since:null,ms:0,transitions:0}, vr:{since:null,ms:0,transitions:0}};
  let boundSession = null;
  function visible(current) {
    if (current === 'vr') {
      const session = studio && studio.renderer.xr.getSession();
      return !session || session.visibilityState !== 'hidden';
    }
    return document.visibilityState !== 'hidden';
  }
  function updateVisibility(current, now) {
    const record = hidden[current];
    if (visible(current)) {
      if (record.since !== null) { record.ms += Math.max(0, now - record.since); record.since = null; lastTime = null; }
      return true;
    }
    if (record.since === null) { record.since = now; record.transitions++; }
    lastTime = null;
    return false;
  }
  function onVisibility() { if (studio) updateVisibility(mode(), performance.now()); }
  function bindXRVisibility() {
    const session = studio.renderer.xr.getSession();
    if (!session || session === boundSession) return;
    boundSession = session;
    session.addEventListener('visibilitychange', onVisibility);
    session.addEventListener('end', () => {
      const r=hidden.vr, now=performance.now();
      if(r.since!==null){r.ms+=Math.max(0,now-r.since);r.since=null;}
      session.removeEventListener('visibilitychange', onVisibility);
      if(boundSession===session)boundSession=null;
      lastTime=null;
    }, {once:true});
  }
  let interactionEvents = 0, changes = 0, photoCaptures = 0, wallSaves = 0;
  const mode = () => studio && studio.renderer.xr.isPresenting ? 'vr' : 'pc';
  function install() {
    app = window.DollApp;
    if (!app || !app.studio || typeof app.studio.render !== 'function') return false;
    studio = app.studio;
    const render = studio.render;
    studio.render = function(...args) {
      const now = performance.now(), current = mode();
      if (current === 'vr') bindXRVisibility();
      const active = updateVisibility(current, now);
      if (active && lastTime !== null && lastMode === current) {
        const elapsed = now - lastTime;
        if (elapsed >= 0) {
          const bucket = samples[current]; bucket.push(elapsed);
          if (bucket.length > MAX_SAMPLES) bucket.shift();
        }
      }
      lastTime = active ? now : null; lastMode = current;
      const result = render.apply(this, args);
      const info = studio.renderer.info && studio.renderer.info.render;
      if (info) draws[current] = { calls: info.calls, triangles: info.triangles };
      return result;
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('doll:handheld-photo-success', () => { photoCaptures++; });
    if (typeof app.subscribe === 'function') app.subscribe(() => { changes++; });
    const capture = studio.capture;
    if (typeof capture === 'function') {
      studio.capture = function(...args) {
        const result = capture.apply(this, args);
        if (result instanceof HTMLCanvasElement) photoCaptures++;
        return result;
      };
    }
    const saveButton = document.getElementById('save-wall');
    if (saveButton) saveButton.addEventListener('click', () => {
      const el = document.getElementById('wall-count'), before = el ? Number(el.textContent) : NaN, at = mode();
      setTimeout(() => {
        const after = el ? Number(el.textContent) : NaN;
        if (Number.isFinite(before) && after > before) {
          wallSaves++;
          goals.push({ id:'save-photo', name:'完成造型并加入作品墙', detail:{mode:at, elapsedMs:Math.round(performance.now()-startedAt)} });
        }
      }, 0);
    }, true);
    document.addEventListener('click', e => {
      if (e.target.closest('button') && !e.target.closest('#export-xr-data')) interactionEvents++;
    }, true);
    addExportButton();
    return true;
  }
  function summarize(m) {
    const values = samples[m].slice(), sorted = values.slice().sort((a,b)=>a-b);
    const avg = values.length ? values.reduce((a,b)=>a+b,0)/values.length : null;
    const p99 = sorted.length ? sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*.99)-1)] : null;
    return {sampleCount:values.length, hiddenMs:Math.round(hidden[m].ms+(hidden[m].since===null?0:Math.max(0,performance.now()-hidden[m].since))), hiddenTransitions:hidden[m].transitions, fps:avg === null || avg === 0 ? null : Number((1000/avg).toFixed(1)), frameMsAvg:avg === null ? null : Number(avg.toFixed(2)), frameMsP99:p99 === null ? null : Number(p99.toFixed(2)), drawCalls:draws[m] ? draws[m].calls : null, triangles:draws[m] ? draws[m].triangles : null};
  }
  function stats() {
    const current=mode(), currentData=summarize(current), xr=typeof window.DollXRStats==='function'?window.DollXRStats():null, hasXR=xr&&xr.referenceSpace!=='simulated'&&(xr.active||xr.sessionMs>0);
    return {
      schema:'doll-studio-experience-v1', recordedAt:new Date().toISOString(), mode:current,
      measurementNote:'渲染调用时间间隔按 PC/VR 分开，前台长间隔保留；拍照等主动渲染亦可能产生额外样本。文档或XR会话隐藏期间不采样并单记hiddenMs与hiddenTransitions。每模式仅保留最近12000个间隔；受刷新率与调度影响，不是GPU耗时或严格显示帧时间。事件数可能重叠且未覆盖所有VR动作。',
      sessionMs:Math.round(performance.now()-startedAt), ...currentData, measurementsByMode:{pc:summarize('pc'), vr:summarize('vr')},
      xrSession:xr,
      degradeLevel:hasXR?xr.degradeLevel:null,
      qualityTransitions:hasXR?xr.degradeTransitions:null,
      comfort:hasXR?{vignetteEnabled:true,note:'转向与瞬移时显示短暂边缘遮罩；舒适度仍需本人反馈'}:null,
      cybersicknessExposureMs:null,
      accessibility:hasXR?xr.accessibility:null,
      teleports:hasXR?xr.teleports:null,
      eyeHeight:hasXR?xr.eyeHeightOffset:null,
      interactions:interactionEvents + changes,
      eventCounts:{buttonClicks:interactionEvents, selectionChanges:changes, photoCaptures, wallSaves},
      goals:goals.slice()
    };
  }
  function addExportButton() {
    if (document.getElementById('export-xr-data')) return;
    const b=document.createElement('button'); b.id='export-xr-data'; b.type='button'; b.textContent='导出体验数据'; b.className='secondary';
    b.title='导出本次会话的实际运行数据，不含照片';
    b.addEventListener('click', () => {
      const blob=new Blob([JSON.stringify(stats(),null,2)],{type:'application/json'}), url=URL.createObjectURL(blob), a=document.createElement('a');
      a.href=url; a.download='xr-data.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
    });
    const target=document.querySelector('.gallery-section .section-heading') || document.querySelector('footer') || document.body;
    target.appendChild(b);
  }
  window.DollMetrics={stats};
  if (!install()) window.addEventListener('doll:ready',install,{once:true});
})();
