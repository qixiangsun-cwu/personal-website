(function(global){
  'use strict';
  function createStudio(canvas){
    const T=global.THREE;if(!T)throw new Error('缺少本地 Three.js');
    const scene=new T.Scene();scene.background=new T.Color('#f5e8e7');scene.fog=new T.Fog('#f5e8e7',10,23);
    const camera=new T.PerspectiveCamera(43,1,.05,80);camera.position.set(3.05,2.48,4.8);camera.lookAt(0,1.0,-.55);scene.add(camera);
    const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(global.devicePixelRatio||1,1.35));renderer.outputEncoding=T.sRGBEncoding;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.84;renderer.xr.enabled=true;renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.xr.setReferenceSpaceType?.('local-floor');
    const hemi=new T.HemisphereLight(0xfff6ed,0x77717b,.78);scene.add(hemi);
    const key=new T.DirectionalLight(0xffe6d1,1.45);key.position.set(-3.5,6,4.5);key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.camera.left=-5.5;key.shadow.camera.right=5.5;key.shadow.camera.top=5;key.shadow.camera.bottom=-3;key.shadow.camera.near=.1;key.shadow.camera.far=18;key.shadow.bias=-.00045;key.shadow.normalBias=.022;key.shadow.radius=3;scene.add(key);
    const fill=new T.DirectionalLight(0xdce8ff,.46);fill.position.set(4,3,3);scene.add(fill);
    const world=global.DollWorld,cafe=global.DollSceneCafe.create(T,scene,world),station=global.DollSceneStation.create(T,scene,world);
    station.group.visible=false;
    const transitionMaterial=new T.MeshBasicMaterial({color:'#fffaf7',transparent:true,opacity:0,depthTest:false,toneMapped:false});
    const transition=new T.Mesh(new T.PlaneGeometry(2,2),transitionMaterial);transition.position.set(0,0,-.5);transition.renderOrder=10000;camera.add(transition);
    let catalogData=null,stateApi=null,avatar=null,rig=null,worldUI=null,poseBubble=null,animationTime=0,transitionStart=0,transitionSwap=null,activeScene='cafe',mood=0;
    let sourceMotionMixer=null,sourceGreetingAction=null,sourceMotionActive=false;
    const clock=new T.Clock(),desktopKeys=new Set(),desktopRay=new T.Raycaster();
    let desktopMode=false,desktopYaw=0,desktopPitch=0,desktopDragLook=false,desktopReturnPosition=null,desktopReturnRotation=null;
    function updateDesktopAim(){camera.rotation.order='YXZ';camera.rotation.set(desktopPitch,desktopYaw,0);}
    function lookDesktop(e){if(!desktopMode)return;if(document.pointerLockElement!==canvas&&!desktopDragLook)return;desktopYaw-=((e.movementX||0)*.0021);desktopPitch=T.MathUtils.clamp(desktopPitch-((e.movementY||0)*.0017),-.62,.62);updateDesktopAim();}
    function updateDesktopWalk(dt){if(!desktopMode)return;const forward=(desktopKeys.has('w')||desktopKeys.has('arrowup')?1:0)-(desktopKeys.has('s')||desktopKeys.has('arrowdown')?1:0),side=(desktopKeys.has('d')||desktopKeys.has('arrowright')?1:0)-(desktopKeys.has('a')||desktopKeys.has('arrowleft')?1:0);if(!forward&&!side)return;const direction=new T.Vector3();direction.addScaledVector(new T.Vector3(0,0,-1).applyAxisAngle(new T.Vector3(0,1,0),desktopYaw),forward);direction.addScaledVector(new T.Vector3(1,0,0).applyAxisAngle(new T.Vector3(0,1,0),desktopYaw),side);direction.normalize();const speed=desktopKeys.has('shift')?3.8:2.1;camera.position.addScaledVector(direction,speed*dt);camera.position.x=T.MathUtils.clamp(camera.position.x,-4.35,4.35);camera.position.z=T.MathUtils.clamp(camera.position.z,-3.55,3.55);camera.position.y=1.62;}
    window.addEventListener('keydown',e=>{if(!desktopMode)return;const key=e.key.toLowerCase();if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','shift'].includes(key)){desktopKeys.add(key);e.preventDefault()}else if(key==='e'||key==='enter'){api.interactCenter();e.preventDefault()}else if(key==='p'){document.exitPointerLock?.()}});
    window.addEventListener('keyup',e=>desktopKeys.delete(e.key.toLowerCase()));
    window.addEventListener('blur',()=>{desktopKeys.clear();desktopDragLook=false});
    window.addEventListener('mousemove',lookDesktop);
    canvas.addEventListener('pointerdown',()=>{if(desktopMode&&document.pointerLockElement!==canvas)desktopDragLook=true});
    canvas.addEventListener('pointerup',()=>{desktopDragLook=false});
    canvas.addEventListener('pointercancel',()=>{desktopDragLook=false});
    function resize(){const w=canvas.clientWidth||canvas.width||innerWidth,h=canvas.clientHeight||canvas.height||innerHeight;if(w<1||h<1)return;const s=renderer.getSize(new T.Vector2());if(s.x!==w||s.y!==h){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}}
    const ready=(async()=>{
      catalogData=await global.DollStudioCatalog.load();stateApi=global.DollStudioState.makeState(catalogData.catalog);
      const factory=global.DollStudioAvatarFactory.create(T,scene,catalogData.catalog),loader=new T.GLTFLoader();
      const packReady=new Promise((resolve,reject)=>loader.load('assets/scene/low-poly-cafe-assets.glb',resolve,undefined,reject));
      const loaded=await Promise.all([factory.ready,packReady]);avatar=loaded[0];cafe.addPackProps(loaded[1].scene);
      rig=global.DollStudioRig.create(T,avatar,scene);
      try{
        const motionGltf=await new Promise((resolve,reject)=>new T.GLTFLoader().load('assets/animation/suriyun-eri-bye.glb',resolve,undefined,reject));
        const greeting=motionGltf.animations.find(clip=>clip.name==='Suriyun_Anim_Bake')||motionGltf.animations[0];
        if(greeting){sourceMotionMixer=new T.AnimationMixer(avatar.model);sourceGreetingAction=sourceMotionMixer.clipAction(greeting);sourceMotionMixer.addEventListener('finished',event=>{if(event.action!==sourceGreetingAction)return;sourceGreetingAction.stop();sourceMotionActive=false;rig?.setPose(stateApi?.state.pose||'idle',{immediate:true})});}
      }catch(error){console.warn('素材动作未加载，继续使用内置姿势',error)}
      const bubbleCanvas=document.createElement('canvas');bubbleCanvas.width=512;bubbleCanvas.height=192;const bx=bubbleCanvas.getContext('2d');bx.fillStyle='#fffaf4';bx.beginPath();bx.roundRect(8,8,496,156,42);bx.fill();bx.strokeStyle='#c78d9e';bx.lineWidth=8;bx.stroke();bx.beginPath();bx.moveTo(110,155);bx.lineTo(145,187);bx.lineTo(175,155);bx.fill();bx.fillStyle='#58414c';bx.textAlign='center';bx.textBaseline='middle';bx.font='bold 68px "Microsoft YaHei",sans-serif';bx.fillText('就是你！',256,86);const bubbleTex=new T.CanvasTexture(bubbleCanvas);bubbleTex.encoding=T.sRGBEncoding;poseBubble=new T.Mesh(new T.PlaneGeometry(.74,.28),new T.MeshBasicMaterial({map:bubbleTex,transparent:true,side:T.DoubleSide,toneMapped:false,depthWrite:false}));poseBubble.name='GestureHintBubble';poseBubble.position.set(.55,2.12,.1);poseBubble.visible=false;scene.add(poseBubble);
      const app=global.DollApp;
      worldUI=global.DollStudioWorldUI.create(T,scene,world,catalogData.catalog,{
        onItem:(slot,id)=>app?.setSlot(slot,id),onCategory:slot=>app?.selectCategory(slot),onPose:id=>app?.setPose(id),
        onScene:id=>app?.setScene(id),onPhoto:()=>app?.takePhoto(),onRandom:()=>app?.randomLook(),onClear:()=>app?.clearLook(),
        onSaveLook:()=>app?.saveLook(0),onLoadLook:()=>app?.loadLook(0),onFilter:i=>app?.selectFilter(i),onSticker:i=>app?.selectSticker(i),
        onSavePhoto:()=>app?.saveWall(),onDownloadPhoto:()=>app?.downloadPhoto(),onInteraction:()=>app?.recordInteraction?.()
      });
      stateApi.setScene(stateApi.state.scene);activeScene=stateApi.state.scene;
      avatar.applyLook(stateApi.state.look);rig.setPose(stateApi.state.pose,{immediate:true});syncPoseBubble(stateApi.state.pose);setActiveScene(activeScene,false);worldUI.setState(stateApi.state);
      if(new URLSearchParams(location.search).has('shot'))worldUI.group.visible=false;
      resize();return {catalog:catalogData.catalog,map:catalogData.map,counts:catalogData.counts,total:catalogData.total,avatar,rig,worldUI};
    })();
    function setActiveScene(id,animate=true){
      if(!['cafe','station'].includes(id))return false;activeScene=id;stateApi?.setScene(id);const target=id==='cafe'?cafe:station;
      if(!animate){cafe.group.visible=id==='cafe';station.group.visible=id==='station';scene.background.set(id==='cafe'?'#f5e8e7':'#f5edf3');scene.fog.color.copy(scene.background);return true}
      transitionStart=performance.now();transitionSwap=()=>{cafe.group.visible=id==='cafe';station.group.visible=id==='station';scene.background.set(id==='cafe'?'#f5e8e7':'#f5edf3');scene.fog.color.copy(scene.background)};return true;
    }
    function syncPoseBubble(id){if(!poseBubble)return;poseBubble.visible=id==='P02';if(poseBubble.visible){const c=poseBubble.material.map.image.getContext('2d');c.clearRect(0,0,512,192);c.fillStyle='#fffaf4';c.beginPath();c.roundRect(8,8,496,156,42);c.fill();c.strokeStyle='#c78d9e';c.lineWidth=8;c.stroke();c.fillStyle='#58414c';c.textAlign='center';c.textBaseline='middle';c.font='bold 68px "Microsoft YaHei",sans-serif';c.fillText('就是你！',256,86);poseBubble.material.map.needsUpdate=true}}
    const api={
      scene,camera,renderer,ready,
      isDesktopSim(){return desktopMode;},
      sourceMotionReady(){return !!sourceGreetingAction;},
      playSourceGreeting(){if(!sourceGreetingAction||!sourceMotionMixer)return false;rig.setPose('idle',{immediate:true});sourceGreetingAction.reset();sourceGreetingAction.setLoop(T.LoopOnce,1);sourceGreetingAction.clampWhenFinished=true;sourceMotionActive=true;sourceGreetingAction.play();return true;},
      enterDesktopSim(){if(desktopMode)return true;desktopReturnPosition=camera.position.clone();desktopReturnRotation=camera.rotation.clone();desktopMode=true;desktopKeys.clear();desktopPitch=0;desktopYaw=0;camera.position.set(0,1.62,3.35);updateDesktopAim();api.playSourceGreeting();return true;},
      lockDesktopPointer(){if(!desktopMode)return false;try{const result=canvas.requestPointerLock?.();if(result&&typeof result.catch==='function')result.catch(()=>{});return true}catch(e){return false}},
      exitDesktopSim(){if(!desktopMode)return false;desktopMode=false;desktopKeys.clear();desktopDragLook=false;if(document.pointerLockElement===canvas)document.exitPointerLock?.();if(desktopReturnPosition)camera.position.copy(desktopReturnPosition);if(desktopReturnRotation){camera.rotation.order=desktopReturnRotation.order;camera.rotation.copy(desktopReturnRotation)}desktopReturnPosition=null;desktopReturnRotation=null;return true;},
      interactCenter(){if(!desktopMode||!worldUI)return false;camera.updateMatrixWorld(true);desktopRay.setFromCamera(new T.Vector2(0,0),camera);return worldUI.interactRay(desktopRay);},
      get avatar(){return avatar?.model||null},get decor(){return activeScene==='cafe'?cafe.group:station.group},get catalog(){return catalogData?.catalog||null},get counts(){return catalogData?.counts||null},get worldUI(){return worldUI},get state(){return stateApi?.state||null},
      setSlot(slot,id){if(!stateApi||!avatar)return false;const result=stateApi.setItem(slot,id);if(!result.ok)return false;avatar.applyLook(stateApi.state.look);worldUI.setState(stateApi.state);global.DollApp?.syncFromStudio?.(stateApi.state);return true},
      setLook(look){if(!stateApi||!avatar)return false;for(const slot of stateApi.slots)stateApi.setItem(slot,look[slot]??null);avatar.applyLook(stateApi.state.look);worldUI.setState(stateApi.state);return true},
      setScene(id){if(!stateApi||!['cafe','station'].includes(id))return false;setActiveScene(id);worldUI?.setState(stateApi.state);global.DollApp?.syncFromStudio?.(stateApi.state);return true},
      setPose(id){if(!stateApi||!stateApi.setPose(id)||!rig.setPose(id))return false;syncPoseBubble(id);worldUI.setState(stateApi.state);global.DollApp?.syncFromStudio?.(stateApi.state);return true},
      setOutfit(i){if(!catalogData||!Number.isInteger(i)||!catalogData.catalog.dress[i])return false;return api.setSlot('dress',catalogData.catalog.dress[i].id)},
      setHair(i){if(!catalogData||!Number.isInteger(i)||!catalogData.catalog.hair[i])return false;return api.setSlot('hair',catalogData.catalog.hair[i].id)},
      setAccessory(i,on){if(!catalogData||!Number.isInteger(i))return false;const item=catalogData.catalog.accessory[i];return api.setSlot('accessory',on&&item?item.id:null)},
      setMotion(i){return api.setPose(i===1?'P03':'idle')},setBackdrop(i){mood=i|0;key.color.set(i===2?'#d8d8ff':'#ffe6d1');return true},
      rotate(angle){if(!avatar||!Number.isFinite(angle))return false;avatar.model.rotation.y+=angle;return true},
      applyItem(slot,id){return api.setSlot(slot,id)},
      randomLook(){if(!stateApi||!avatar)return false;stateApi.randomLook();avatar.applyLook(stateApi.state.look);worldUI.setState(stateApi.state);global.DollApp?.syncFromStudio?.(stateApi.state);return true},
      clearLook(){if(!stateApi||!avatar)return false;stateApi.clearLook();avatar.applyLook(stateApi.state.look);worldUI.setState(stateApi.state);global.DollApp?.syncFromStudio?.(stateApi.state);return true},
      saveLook(index=0){return stateApi?.saveLook(index)||false},loadLook(index=0){if(!stateApi?.loadLook(index))return false;avatar.applyLook(stateApi.state.look);rig.setPose(stateApi.state.pose);syncPoseBubble(stateApi.state.pose);setActiveScene(stateApi.state.scene,false);worldUI.setState(stateApi.state);global.DollApp?.syncFromStudio?.(stateApi.state);return true},
      handleWorldPointer(x,y,rect){return !!worldUI?.handlePointer(camera,x,y,rect)},
      capture(){
        api.render();const w=1024,h=1024,target=new T.WebGLRenderTarget(w,h),photo=new T.PerspectiveCamera(43,1,.05,80);target.texture.encoding=T.sRGBEncoding;photo.position.set(0,1.45,4.5);photo.lookAt(0,1.0,-1.45);
        const previous=renderer.getRenderTarget(),xr=renderer.xr.enabled,ui=worldUI?.group.visible;const bytes=new Uint8Array(w*h*4);
        try{if(worldUI)worldUI.group.visible=false;transition.visible=false;renderer.xr.enabled=false;renderer.setRenderTarget(target);renderer.render(scene,photo);renderer.readRenderTargetPixels(target,0,0,w,h,bytes)}finally{renderer.setRenderTarget(previous);renderer.xr.enabled=xr;if(worldUI)worldUI.group.visible=ui;transition.visible=true;target.dispose()}
        const output=document.createElement('canvas');output.width=w;output.height=h;const c=output.getContext('2d'),pixels=c.createImageData(w,h);for(let y=0;y<h;y++)pixels.data.set(bytes.subarray((h-y-1)*w*4,(h-y)*w*4),y*w*4);c.putImageData(pixels,0,0);return output;
      },
      stats(){renderer.render(scene,camera);return {triangles:renderer.info.render.triangles,drawCalls:renderer.info.render.calls,scene:activeScene,totalCatalog:catalogData?.total||0}},
      render(){resize();const dt=Math.min(clock.getDelta(),.05);animationTime+=dt;updateDesktopWalk(dt);if(sourceMotionActive)sourceMotionMixer?.update(dt);else rig?.update(performance.now());for(const obj of (activeScene==='cafe'?cafe:station).animated||[])obj.userData.animate?.(performance.now());if(transitionStart){const t=Math.min(1,(performance.now()-transitionStart)/460);if(t<.55)transition.material.opacity=t/.55;else{if(transitionSwap){transitionSwap();transitionSwap=null}transition.material.opacity=1-(t-.55)/.45}if(t>=1){transitionStart=0;transition.material.opacity=0}}renderer.render(scene,camera)}
    };
    return api;
  }
  global.createStudio=createStudio;
})(window);
