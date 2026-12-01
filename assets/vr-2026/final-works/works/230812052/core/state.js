(function (global) {
  'use strict';
  const SLOT_KEYS = ['hat','hair','eyes','top','bottom','dress','shoes','socks','accessory'];
  const DEFAULT_LOOK = Object.freeze({
    hat: null, hair: 'hair_bob', eyes: 'eye_amber', top: null,
    bottom: null, dress: 'dress_peach', shoes: 'shoes_peach_flat',
    socks: 'socks_ankle_white', accessory: null
  });
  function makeState(catalog) {
    const defaults = {
      look: {...DEFAULT_LOOK}, pose: 'idle', scene: 'cafe', mood: 'soft',
      savedLooks: [], selectedPose: 0, outfit: 0, hair: 2, backdrop: 0,
      motion: 0, accessory: Array(catalog.accessory.length).fill(false),
      progress: {step:1,total:4,label:'搭配造型'}, photoTaken:false,
      photoEdited:false, photoSaved:false, xr:null
    };
    try { const savedLooks=JSON.parse(localStorage.getItem('doll-studio-saved-v2')||'[]');defaults.savedLooks=Array.isArray(savedLooks)?savedLooks:[]; } catch (_) {}
    let saved;
    try { saved = JSON.parse(localStorage.getItem('doll-studio-look-v2') || 'null'); } catch (_) {}
    if (saved && saved.look) {
      for (const slot of SLOT_KEYS) {
        const id = saved.look[slot];
        if (id === null || catalog[slot].some(item => item.id === id)) defaults.look[slot] = id;
      }
      if (['cafe','station'].includes(saved.scene)) defaults.scene = saved.scene;
      if (saved.pose && saved.pose !== 'idle') defaults.pose = saved.pose;
    }
    function persist() {
      try { localStorage.setItem('doll-studio-look-v2', JSON.stringify({look:defaults.look,scene:defaults.scene,pose:defaults.pose})); } catch (_) {}
    }
    function setItem(slot, id) {
      if (!SLOT_KEYS.includes(slot)) return {ok:false,reason:'unknown-slot'};
      if (id !== null && !catalog[slot].some(item => item.id === id)) return {ok:false,reason:'unknown-item'};
      const item = id && catalog[slot].find(x => x.id === id);
      if ((slot === 'top' || slot === 'bottom') && id) defaults.look.dress = null;
      if (slot === 'dress' && id) { defaults.look.top = null; defaults.look.bottom = null; }
      if (slot === 'hat' && id && defaults.look.accessory) {
        const accessory=catalog.accessory.find(x=>x.id===defaults.look.accessory);
        if(accessory?.conflictsWith?.includes('hat'))defaults.look.accessory=null;
      }
      if (slot === 'accessory' && item && item.conflictsWith?.includes('hat') && defaults.look.hat) {
        defaults.look.accessory = null;
        syncCompatibility(); persist();
        return {ok:true,message:'帽子与樱花发夹无法同时佩戴，已为你取下发夹。'};
      }
      defaults.look[slot] = id;
      syncCompatibility(); persist();
      return {ok:true,message:item?.coversSocks && defaults.look.socks ? '这条长裤会遮住当前袜子。' : ''};
    }
    function syncCompatibility() {
      defaults.outfit = Math.max(0,catalog.dress.findIndex(x => x.id === defaults.look.dress));
      defaults.hair = Math.max(0,catalog.hair.findIndex(x => x.id === defaults.look.hair));
      defaults.accessory = catalog.accessory.map(x => x.id === defaults.look.accessory);
    }
    function setScene(id) { if (!['cafe','station'].includes(id)) return false; defaults.scene=id;persist();return true; }
    function setPose(id) { if (id !== 'idle' && !/^P0[1-5]$/.test(id)) return false; defaults.pose=id;persist();return true; }
    function saveLook(index) {
      const row = {name:'造型 '+(index+1), look:{...defaults.look}, scene:defaults.scene, pose:defaults.pose};
      defaults.savedLooks[index] = row;
      try { localStorage.setItem('doll-studio-saved-v2',JSON.stringify(defaults.savedLooks)); } catch (_) {}
      return row;
    }
    function loadLook(index) {
      try { defaults.savedLooks=JSON.parse(localStorage.getItem('doll-studio-saved-v2')||'[]'); } catch (_) { defaults.savedLooks=[]; }
      const row=defaults.savedLooks[index]; if(!row)return false;
      for(const slot of SLOT_KEYS) if(row.look?.[slot]===null || catalog[slot].some(x=>x.id===row.look?.[slot])) defaults.look[slot]=row.look[slot];
      if(['cafe','station'].includes(row.scene))defaults.scene=row.scene;
      if(row.pose)defaults.pose=row.pose;
      syncCompatibility();persist();return true;
    }
    function randomLook() {
      for (const slot of SLOT_KEYS.filter(x=>!['top','bottom','dress'].includes(x))) {
        const items=catalog[slot];
        defaults.look[slot]=Math.random()<.18?null:items[Math.floor(Math.random()*items.length)].id;
      }
      if(Math.random()<.36){defaults.look.dress=catalog.dress[Math.floor(Math.random()*catalog.dress.length)].id;defaults.look.top=null;defaults.look.bottom=null;}
      else{defaults.look.dress=null;defaults.look.top=catalog.top[Math.floor(Math.random()*catalog.top.length)].id;defaults.look.bottom=catalog.bottom[Math.floor(Math.random()*catalog.bottom.length)].id;}
      syncCompatibility();persist();return defaults.look;
    }
    function clearLook() { defaults.look={...DEFAULT_LOOK};syncCompatibility();persist();return defaults.look; }
    syncCompatibility();
    return {state:defaults,setItem,setScene,setPose,saveLook,loadLook,randomLook,clearLook,persist,slots:SLOT_KEYS};
  }
  global.DollStudioState={makeState,DEFAULT_LOOK,SLOT_KEYS};
})(window);
