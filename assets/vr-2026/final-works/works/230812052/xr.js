/* Headset interaction: spatial panel, grab-to-place tokens, and handheld camera.
 * The DOM application remains in charge of state and photo editing. */
(() => {
  'use strict';
  const button = document.getElementById('enter-xr');
  function setup() {
    const app = window.DollApp;
    if (!app || !app.studio || !button) return;
    const T = window.THREE, {scene, camera, renderer} = app.studio;
    const rig = new T.Group(); scene.add(rig);
    const controllers = [], grips = [], ray = new T.Raycaster(), gazeRay = new T.Raycaster(), m = new T.Matrix4();
    const tmp = new T.Vector3(), plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
    const desktopPos = camera.position.clone(), desktopRot = camera.rotation.clone();
    let running = false, turnReady = true, accessoryIndex = 0, filterIndex = 0, stickerIndex = -1, galleryIndex = -1, hasPhoto = false, seated = false, eyeHeight=0, floorY=0, referenceType='local-floor', photoStatus='还未拍照';
    let sessionStarted=0, lastTick=null, lastQualityReview=0, badWindows=0, goodWindows=0, dwellRow=-1, dwellStart=0, dwellLocked=false, dwellProgress=0, vignetteUntil=0, lastPanelRefresh=0;
    const xrPerf={active:false,sessionMs:0,fps:null,frameMs:null,frameTimes:[],degradeLevel:null,degradeTransitions:[],teleports:0,recenterings:0,snapTurns:0,eyeHeightAdjustments:0,gazeActivations:0,referenceSpace:null};
    const originalGeometry=new Map(),originalInstanceCount=new Map(),geometryVariants=new Map();
    function variantFor(geometry,level){if(level===0||!geometry.parameters)return geometry;const key=geometry.uuid+':'+level;if(geometryVariants.has(key))return geometryVariants.get(key);const p=geometry.parameters,factor=level===1?0.75:0.5;let result=geometry;if(geometry.type==='SphereGeometry')result=new T.SphereGeometry(p.radius,Math.max(8,Math.floor(p.widthSegments*factor)),Math.max(6,Math.floor(p.heightSegments*factor)),p.phiStart,p.phiLength,p.thetaStart,p.thetaLength);else if(geometry.type==='CylinderGeometry')result=new T.CylinderGeometry(p.radiusTop,p.radiusBottom,p.height,Math.max(8,Math.floor(p.radialSegments*factor)),p.heightSegments,p.openEnded,p.thetaStart,p.thetaLength);else if(geometry.type==='TorusGeometry')result=new T.TorusGeometry(p.radius,p.tube,Math.max(4,Math.floor(p.radialSegments*factor)),Math.max(16,Math.floor(p.tubularSegments*factor)),p.arc);geometryVariants.set(key,result);return result}
    function applyGeometryQuality(level){scene.traverse(o=>{if(!o.isMesh||!o.geometry)return;if(!originalGeometry.has(o))originalGeometry.set(o,o.geometry);o.geometry=variantFor(originalGeometry.get(o),level);if(o.isInstancedMesh&&o.name==='FallingSakuraPetals'){if(!originalInstanceCount.has(o))originalInstanceCount.set(o,o.count);o.count=level>=2?80:originalInstanceCount.get(o)}})}
    function restoreGeometryQuality(){scene.traverse(o=>{if(o.isMesh&&originalGeometry.has(o))o.geometry=originalGeometry.get(o);if(o.isInstancedMesh&&originalInstanceCount.has(o))o.count=originalInstanceCount.get(o)});geometryVariants.forEach(g=>g.dispose());geometryVariants.clear();originalGeometry.clear();originalInstanceCount.clear()}
    const ROW_START=158, ROW_STEP=52, ROW_HEIGHT=44;
    const panelCanvas = document.createElement('canvas'); panelCanvas.width=1024; panelCanvas.height=1024;
    const ctx=panelCanvas.getContext('2d'), texture=new T.CanvasTexture(panelCanvas); texture.encoding=T.sRGBEncoding;
    const panel=new T.Mesh(new T.PlaneGeometry(1.32,1.32),new T.MeshBasicMaterial({map:texture,side:T.DoubleSide}));
    panel.position.set(1.25,1.46,1.25); panel.rotation.y=-.35; panel.visible=false; scene.add(panel);
    const photoTexture=new T.CanvasTexture(document.getElementById('photo-preview'));photoTexture.encoding=T.sRGBEncoding;
    const photoBoard=new T.Mesh(new T.PlaneGeometry(.9,.9),new T.MeshBasicMaterial({map:photoTexture,side:T.DoubleSide}));
    photoBoard.position.set(-1.15,1.48,1.25);photoBoard.rotation.y=.3;photoBoard.visible=false;scene.add(photoBoard);
    const comfortCanvas=document.createElement('canvas');comfortCanvas.width=comfortCanvas.height=256;const comfortCtx=comfortCanvas.getContext('2d'),comfortGradient=comfortCtx.createRadialGradient(128,128,46,128,128,180);comfortGradient.addColorStop(0,'rgba(0,0,0,0)');comfortGradient.addColorStop(.54,'rgba(0,0,0,0)');comfortGradient.addColorStop(.75,'rgba(0,0,0,.24)');comfortGradient.addColorStop(.92,'rgba(0,0,0,.68)');comfortGradient.addColorStop(1,'rgba(0,0,0,.9)');comfortCtx.fillStyle=comfortGradient;comfortCtx.fillRect(0,0,256,256);const comfortTexture=new T.CanvasTexture(comfortCanvas);const comfortOverlay=new T.Mesh(new T.PlaneGeometry(.72,.72),new T.MeshBasicMaterial({map:comfortTexture,transparent:true,depthTest:false,depthWrite:false}));comfortOverlay.position.set(0,0,-.3);comfortOverlay.renderOrder=9999;comfortOverlay.visible=false;camera.add(comfortOverlay);
    const galleryCanvas=document.createElement('canvas');galleryCanvas.width=1024;galleryCanvas.height=1024;const galleryTexture=new T.CanvasTexture(galleryCanvas);galleryTexture.encoding=T.sRGBEncoding;
    const labels=['切换穿搭','更换发型','试戴饰品','展示角度','咖啡馆氛围','旋转人偶','拍照','切换滤镜','切换贴纸','贴纸大小','保存到作品墙','查看作品墙','坐姿模式','退出 VR','微调眼高','重置位置'];
    function draw(){
      ctx.fillStyle='#282033';ctx.fillRect(0,0,1024,1024);ctx.fillStyle='#fff4f7';ctx.font='bold 36px Microsoft YaHei, sans-serif';ctx.fillText('造型馆 · '+(app.S.progress?.label||'搭配造型')+' '+(app.S.progress?.step||1)+' / 4',44,54);
      ctx.fillStyle=restDue()?'#ffd3a8':'#d8c0ce';ctx.font='22px Microsoft YaHei, sans-serif';ctx.fillText(restDue()?'已体验 10 分钟，建议摘下头显休息一下。握住任一握柄 2 秒退出。':'目标：完成造型并保存照片 · 单手可完成；看住按钮约 1 秒也可选择。',44,91);
      ctx.fillStyle='#e8d6e2';ctx.font='20px Microsoft YaHei, sans-serif';const live=xrPerf.active&&xrPerf.fps!==null?'VR '+xrPerf.fps+' FPS · '+(renderer.info.render?.calls??'—')+' Draw · '+(renderer.info.render?.triangles??'—')+' 面':'射线指向地面并按扳机瞬移 · 右摇杆轻推转 45°';ctx.fillText(live,44,124);
      let s=app.S, o=app.options;
      const values=[o.outfit.items[s.outfit]?.[0]||'连衣裙',o.hair.items[s.hair]?.[0]||'发型',o.accessory.items[accessoryIndex]?.[0]||'饰品',o.pose.items[app.poseIndex?.()||0]?.[0]||'自然待机',o.backdrop.items[s.backdrop]?.[0]||'场景','转动 45°',photoStatus,document.querySelectorAll('#filters button')[filterIndex]?.textContent||'先拍照再选择',stickerIndex<0?'先拍照再选择':(document.querySelectorAll('#stickers button')[stickerIndex]?.getAttribute('aria-label')||'未选'),document.querySelector('#sticker-size-label')?.textContent||'未选中','保存当前照片',galleryIndex<0?'查看已保存照片':'第 '+(galleryIndex+1)+' 张',seated?'已开启 · 再按恢复':'已关闭 · 按下开启','结束沉浸体验',eyeHeight===0?'默认':(eyeHeight>0?'+':'')+eyeHeight.toFixed(2)+' m','回到初始位置'];
      labels.forEach((label,i)=>{const y=ROW_START+i*ROW_STEP;ctx.fillStyle=i===13?'#754858':'#504052';ctx.fillRect(35,y,954,ROW_HEIGHT);if(i===dwellRow&&dwellProgress>0){ctx.fillStyle='rgba(232,178,202,.42)';ctx.fillRect(35,y,954*Math.min(1,dwellProgress),ROW_HEIGHT)}ctx.fillStyle='#fff';ctx.font='bold 26px Microsoft YaHei, sans-serif';ctx.fillText(label,60,y+31);ctx.textAlign='right';ctx.fillStyle='#f2d7cf';ctx.font='22px Microsoft YaHei, sans-serif';ctx.fillText(values[i],960,y+31);ctx.textAlign='left'});texture.needsUpdate=true;
    }
    function restDue(){return running&&sessionStarted>0&&performance.now()-sessionStarted>=600000}
    function publishXRState(){Object.assign(app.S,{xr:{active:xrPerf.active,sessionMs:xrPerf.active?Math.round(performance.now()-sessionStarted):xrPerf.sessionMs,fps:xrPerf.fps,frameMs:xrPerf.frameMs,degradeLevel:xrPerf.degradeLevel,teleports:xrPerf.teleports,eyeHeightOffset:eyeHeight,seatedMode:seated,referenceSpace:xrPerf.referenceSpace}})}
    window.DollXRStats=()=>({active:xrPerf.active,sessionMs:xrPerf.active?Math.round(performance.now()-sessionStarted):xrPerf.sessionMs,fps:xrPerf.fps,frameMs:xrPerf.frameMs,degradeLevel:xrPerf.degradeLevel,degradeTransitions:xrPerf.degradeTransitions.slice(),teleports:xrPerf.teleports,recenterings:xrPerf.recenterings,snapTurns:xrPerf.snapTurns,eyeHeightAdjustments:xrPerf.eyeHeightAdjustments,eyeHeightOffset:eyeHeight,gazeActivations:xrPerf.gazeActivations,referenceSpace:xrPerf.referenceSpace,comfortTunnel:'brief-vignette-during-teleport-and-snap-turn',accessibility:{seatedMode:seated,singleHand:true,headGazeDwell:true}});
    function action(i){
      const s=app.state;
      if(i===0)app.select('outfit',(s.outfit+1)%app.options.outfit.items.length);
      if(i===1)app.select('hair',(s.hair+1)%app.options.hair.items.length);
      if(i===2){app.toggleAccessory(accessoryIndex);accessoryIndex=(accessoryIndex+1)%app.options.accessory.items.length;}
      if(i===3)app.select('pose',((app.poseIndex?.()||0)+1)%app.options.pose.items.length);
      if(i===4)app.select('backdrop',(s.backdrop+1)%3);
      if(i===5)app.studio.rotate(Math.PI/4);
      if(i===6){if(app.takePhoto()){hasPhoto=true;filterIndex=0;stickerIndex=-1;photoStatus='已拍照';photoBoard.material.map=photoTexture;photoBoard.material.needsUpdate=true;photoBoard.visible=true;photoTexture.needsUpdate=true;}}
      if(i===7){const choices=document.querySelectorAll('#filters button');if(photoBoard.visible&&choices.length){filterIndex=(filterIndex+1)%choices.length;choices[filterIndex].click();photoBoard.material.map=photoTexture;photoBoard.material.needsUpdate=true;photoTexture.needsUpdate=true;}}
      if(i===8){const choices=document.querySelectorAll('#stickers button');if(choices.length&&hasPhoto){stickerIndex=(stickerIndex+1)%choices.length;choices[stickerIndex].click();photoBoard.material.map=photoTexture;photoBoard.material.needsUpdate=true;photoTexture.needsUpdate=true;}}
      if(i===9){const size=document.getElementById('sticker-size');if(size&&!size.disabled){size.value=String(Number(size.value)>=170?50:Number(size.value)+20);size.dispatchEvent(new Event('input',{bubbles:true}));photoBoard.material.map=photoTexture;photoBoard.material.needsUpdate=true;photoTexture.needsUpdate=true;}}
      if(i===10){const save=document.getElementById('save-wall');if(hasPhoto&&save){save.click();photoStatus='保存请求已执行';}}
      if(i===11){const pictures=document.querySelectorAll('#gallery-list .gallery-item img');if(pictures.length){galleryIndex=(galleryIndex+1)%pictures.length;const img=pictures[galleryIndex],g=galleryCanvas.getContext('2d');const show=()=>{g.clearRect(0,0,1024,1024);g.drawImage(img,0,0,1024,1024);galleryTexture.needsUpdate=true;photoBoard.material.map=galleryTexture;photoBoard.material.needsUpdate=true;photoBoard.visible=true};if(img.complete&&img.naturalWidth)show();else img.addEventListener('load',show,{once:true});}else photoStatus='作品墙暂无照片';}
      if(i===12){seated=!seated;panel.position.y=1.46-(seated?.4:0);photoBoard.position.y=1.48-(seated?.4:0);tray.position.y=seated?-.4:0;if(app.studio.worldUI)app.studio.worldUI.group.position.y=seated?-.4:0;}
      if(i===13){const session=renderer.xr.getSession();if(session)session.end();return;}
      if(i===14){eyeHeight=eyeHeight>=.3?-.3:Number((eyeHeight+.05).toFixed(2));camera.position.y=eyeHeight;xrPerf.eyeHeightAdjustments++;}
      if(i===15){rig.position.set(0,referenceType==='local-floor'?0:1.5,3.2);rig.rotation.set(0,0,0);eyeHeight=0;camera.position.set(0,0,0);seated=false;panel.position.y=1.46;photoBoard.position.y=1.48;tray.position.set(0,0,0);if(app.studio.worldUI)app.studio.worldUI.group.position.y=0;resetProps();xrPerf.recenterings++;}
      publishXRState();draw();
    }
    function aim(controller){controller.updateMatrixWorld(true);m.identity().extractRotation(controller.matrixWorld);ray.ray.origin.setFromMatrixPosition(controller.matrixWorld);ray.ray.direction.set(0,0,-1).applyMatrix4(m);}
    function rowAt(hit){if(!hit||!hit.uv)return -1;let py=(1-hit.uv.y)*1024,row=Math.floor((py-ROW_START)/ROW_STEP);return row>=0&&row<labels.length&&(py-ROW_START)%ROW_STEP<ROW_HEIGHT?row:-1}
    function pulseComfort(ms=240){vignetteUntil=Math.max(vignetteUntil,performance.now()+ms)}
    function canvasLabel(text, width=512, height=128){let c=document.createElement('canvas');c.width=width;c.height=height;let x=c.getContext('2d');x.fillStyle='#302438';x.fillRect(0,0,width,height);x.strokeStyle='#f2cfbc';x.lineWidth=5;x.strokeRect(4,4,width-8,height-8);x.fillStyle='#fff';x.textAlign='center';x.textBaseline='middle';x.font='bold 35px Microsoft YaHei,sans-serif';x.fillText(text,width/2,height/2);let t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;return new T.Sprite(new T.SpriteMaterial({map:t,transparent:true,depthTest:false}));}
    const tray=new T.Group();scene.add(tray);tray.visible=false;
    function material(color){return new T.MeshStandardMaterial({color,roughness:.65})}
    const grabList=[];
    function token(kind,index,color,x,y,z,label){
      let g=new T.Group();g.position.set(x,y,z);g.userData.kind=kind;g.userData.index=index;g.userData.home=g.position.clone();g.userData.heldBy=null;
      let tile=new T.Mesh(new T.BoxGeometry(.16,.16,.08),material(color));g.add(tile);
      let name=canvasLabel(label,512,128);name.scale.set(.22,.055,1);name.position.set(0,-.135,.01);g.add(name);tray.add(g);grabList.push(g);return g;
    }
    const swatchColor=hex=>parseInt(String(hex||'#e5dce9').replace('#',''),16);
    app.options.outfit.items.forEach((item,i)=>token('outfit',i,swatchColor(item[3]),-.47+(i%5)*.23,1.31-Math.floor(i/5)*.26,2.72,item[0]));
    app.options.accessory.items.forEach((item,i)=>token('accessory',i,swatchColor(item[3]),-.47+i*.19,.72,2.72,item[0]));
    function target(x,y,text,color){let g=new T.Group();g.position.set(x,y,2.72);let ring=new T.Mesh(new T.TorusGeometry(.14,.014,10,32),material(color));g.add(ring);let label=canvasLabel(text);label.scale.set(.30,.075,1);label.position.set(0,-.22,0);g.add(label);tray.add(g);return g;}
    const outfitTarget=target(.74,1.13,'切换穿搭',0xffb7c5),accessoryTarget=target(.74,.72,'试戴饰品',0xffd685);
    // Handheld prop: controller grip pose determines lens pose; local camera forward is -Z.
    const cameraProp=new T.Group();cameraProp.position.set(-.92,1.12,2.72);cameraProp.userData.kind='camera';cameraProp.userData.home=cameraProp.position.clone();cameraProp.userData.heldBy=null;
    let body=new T.Mesh(new T.BoxGeometry(.24,.16,.10),material(0x67526f));cameraProp.add(body);
    let lens=new T.Mesh(new T.CylinderGeometry(.055,.055,.045,24),material(0xd5ad67));lens.rotation.x=Math.PI/2;lens.position.z=-.07;cameraProp.add(lens);
    const lensOrigin=new T.Object3D();lensOrigin.position.set(0,0,-.10);cameraProp.add(lensOrigin);
    // 取景器显示独立相机低频渲染结果，不记录或伪装实时帧率。
    const finderTarget=new T.WebGLRenderTarget(256,256);finderTarget.texture.encoding=T.sRGBEncoding;
    const finderScreen=new T.Mesh(new T.PlaneGeometry(.17,.11),new T.MeshBasicMaterial({map:finderTarget.texture,side:T.DoubleSide}));finderScreen.position.z=.052;cameraProp.add(finderScreen);
    let cameraLabel=canvasLabel('握住相机·扳机拍照');cameraLabel.scale.set(.35,.087,1);cameraLabel.position.set(0,-.16,0);cameraProp.add(cameraLabel);tray.add(cameraProp);grabList.push(cameraProp);
    function feedback(controller,intensity,duration){let src=controller.userData.source;let a=src&&src.gamepad&&src.gamepad.hapticActuators&&src.gamepad.hapticActuators[0];if(a&&a.pulse)try{a.pulse(intensity,duration)}catch(e){}}
    function anchorFor(c){let src=c.userData.source;return src&&src.gripSpace?grips[c.userData.index]:c;}
    function findNear(c){const anchor=anchorFor(c),p=anchor.getWorldPosition(new T.Vector3());let best=null,dist=.25;grabList.forEach(o=>{if(o.userData.heldBy)return;let d=o.getWorldPosition(new T.Vector3()).distanceTo(p);if(d<dist){best=o;dist=d}});return best}
    function beginGrab(c){let o=findNear(c);if(!o)return false;let anchor=anchorFor(c);anchor.attach(o);o.userData.heldBy=c;c.userData.held=o;c.userData.gripAt=0;feedback(c,.2,30);return true}
    function drop(c){let o=c.userData.held;if(!o)return false;let kind=o.userData.kind;
      if(kind==='camera'){tray.attach(o)}else{
        let destination=kind==='outfit'?outfitTarget:accessoryTarget;
        let d=o.getWorldPosition(new T.Vector3()).distanceTo(destination.getWorldPosition(new T.Vector3()));
        if(d<.24){if(kind==='outfit')app.select('outfit',o.userData.index);else app.toggleAccessory(o.userData.index);feedback(c,.5,60);draw()}
        tray.attach(o);o.position.copy(o.userData.home);o.rotation.set(0,0,0);
      }
      o.userData.heldBy=null;c.userData.held=null;return true;
    }
    function resetProps(){controllers.forEach(c=>{if(c.userData.held){let o=c.userData.held;tray.attach(o);o.userData.heldBy=null;c.userData.held=null}c.userData.gripAt=0});grabList.forEach(o=>{o.position.copy(o.userData.home);o.rotation.set(0,0,0);o.userData.heldBy=null})}
    let lastFinder=0;
    function refreshFinder(){
      if(!cameraProp.userData.heldBy||performance.now()-lastFinder<250)return;lastFinder=performance.now();
      let view=new T.PerspectiveCamera(52,1,.05,100);lensOrigin.updateWorldMatrix(true,false);lensOrigin.getWorldPosition(view.position);lensOrigin.getWorldQuaternion(view.quaternion);view.updateMatrixWorld(true);
      let prev=renderer.getRenderTarget(),xr=renderer.xr.enabled,vis=[cameraProp.visible,panel.visible,photoBoard.visible,tray.visible,app.studio.worldUI?.group.visible],cv=controllers.map(c=>c.visible);
      try{cameraProp.visible=false;panel.visible=false;photoBoard.visible=false;tray.visible=false;if(app.studio.worldUI)app.studio.worldUI.group.visible=false;controllers.forEach(c=>c.visible=false);renderer.xr.enabled=false;renderer.setRenderTarget(finderTarget);renderer.render(scene,view)}finally{renderer.setRenderTarget(prev);renderer.xr.enabled=xr;[cameraProp.visible,panel.visible,photoBoard.visible,tray.visible]=vis; if(app.studio.worldUI)app.studio.worldUI.group.visible=vis[4];controllers.forEach((c,i)=>c.visible=cv[i])}
    }
    function cameraCapture(){
      const w=1024,h=1024,target=new T.WebGLRenderTarget(w,h);target.texture.encoding=T.sRGBEncoding;
      const photoCamera=new T.PerspectiveCamera(52,1,.05,100),pos=new T.Vector3(),q=new T.Quaternion();
      lensOrigin.updateWorldMatrix(true,false);lensOrigin.getWorldPosition(pos);lensOrigin.getWorldQuaternion(q);photoCamera.position.copy(pos);photoCamera.quaternion.copy(q);photoCamera.updateMatrixWorld(true);
      const previous=renderer.getRenderTarget(),xrEnabled=renderer.xr.enabled,visible=cameraProp.visible,uiVisible=[panel.visible,photoBoard.visible,tray.visible,app.studio.worldUI?.group.visible],controllerVisibility=controllers.map(c=>c.visible),bytes=new Uint8Array(w*h*4);
      try{cameraProp.visible=false;panel.visible=false;photoBoard.visible=false;tray.visible=false;if(app.studio.worldUI)app.studio.worldUI.group.visible=false;controllers.forEach(c=>c.visible=false);renderer.xr.enabled=false;renderer.setRenderTarget(target);renderer.render(scene,photoCamera);renderer.readRenderTargetPixels(target,0,0,w,h,bytes)}finally{renderer.setRenderTarget(previous);renderer.xr.enabled=xrEnabled;cameraProp.visible=visible;[panel.visible,photoBoard.visible,tray.visible]=uiVisible;if(app.studio.worldUI)app.studio.worldUI.group.visible=uiVisible[3];controllers.forEach((c,i)=>c.visible=controllerVisibility[i]);target.dispose()}
      let out=document.createElement('canvas');out.width=w;out.height=h;let c=out.getContext('2d'),pixels=c.createImageData(w,h);for(let y=0;y<h;y++)pixels.data.set(bytes.subarray((h-y-1)*w*4,(h-y)*w*4),y*w*4);c.putImageData(pixels,0,0);return out;
    }
    function takeHandheld(c){let original=app.studio.capture;try{app.studio.capture=cameraCapture;let ok=app.takePhoto();if(ok){hasPhoto=true;window.dispatchEvent(new Event('doll:handheld-photo-success'));filterIndex=0;photoStatus='手持相机已拍照';stickerIndex=-1;photoBoard.material.map=photoTexture;photoBoard.material.needsUpdate=true;photoBoard.visible=true;photoTexture.needsUpdate=true;feedback(c,.5,60);draw()}return ok}finally{app.studio.capture=original}}
    for(let i=0;i<2;i++){
      const c=renderer.xr.getController(i),grip=renderer.xr.getControllerGrip(i);rig.add(c);rig.add(grip);grips.push(grip);c.userData.gripAt=0;c.userData.index=i;c.userData.held=null;
      c.addEventListener('connected',e=>{c.userData.source=e.data});
      c.addEventListener('disconnected',()=>{drop(c);c.userData.source=null;c.userData.gripAt=0});
      const line=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(),new T.Vector3(0,0,-4)]),new T.LineBasicMaterial({color:0xffd4e4}));c.add(line);c.userData.rayLine=line;
      const ring=new T.Mesh(new T.TorusGeometry(.16,.012,8,32),new T.MeshBasicMaterial({color:0xffd4e4,depthTest:false}));ring.rotation.x=Math.PI/2;ring.visible=false;scene.add(ring);c.userData.teleportRing=ring;
      c.addEventListener('select',()=>{if(!running)return;if(c.userData.held){if(c.userData.held.userData.kind==='camera')takeHandheld(c);return}aim(c);if(app.studio.worldUI?.interactRay(ray)){xrPerf.gazeActivations++;feedback(c,.36,35);publishXRState();draw();return}if(ray.ray.intersectPlane(plane,tmp)){let x=T.MathUtils.clamp(tmp.x,-4,4),z=T.MathUtils.clamp(tmp.z,-3,3);rig.position.x=x;rig.position.z=z;xrPerf.teleports++;pulseComfort();feedback(c,.16,35);publishXRState();draw()}});
      c.addEventListener('squeezestart',()=>{if(!running)return;if(!beginGrab(c))c.userData.gripAt=performance.now()});c.addEventListener('squeezeend',()=>{if(c.userData.held)drop(c);c.userData.gripAt=0});controllers.push(c);
    }
    function updateDwell(now){const origin=new T.Vector3(),direction=new T.Vector3(),view=renderer.xr.isPresenting?renderer.xr.getCamera(camera):camera,eyes=renderer.xr.isPresenting&&view.cameras&&view.cameras.length?view.cameras:[view];for(const eye of eyes){origin.add(eye.getWorldPosition(new T.Vector3()));direction.add(eye.getWorldDirection(new T.Vector3()))}origin.multiplyScalar(1/eyes.length);direction.normalize();gazeRay.ray.set(origin,direction);if(app.studio.worldUI?.dwellRay(gazeRay,now)){xrPerf.gazeActivations++;publishXRState();draw()}}
    function setDegradeLevel(level,now,mean){if(level===xrPerf.degradeLevel)return;applyGeometryQuality(level);xrPerf.degradeLevel=level;xrPerf.degradeTransitions.push({level,elapsedMs:Math.round(now-sessionStarted),frameMsAvg:Number(mean.toFixed(2))});publishXRState()}
    function updateQuality(now){if(!renderer.xr.isPresenting)return;if(lastTick!==null){let dt=now-lastTick;if(dt>0&&dt<250){xrPerf.frameTimes.push(dt);if(xrPerf.frameTimes.length>120)xrPerf.frameTimes.shift()}}lastTick=now;if(now-lastQualityReview<1000)return;lastQualityReview=now;if(xrPerf.frameTimes.length){let v=xrPerf.frameTimes.slice(),mean=v.reduce((a,b)=>a+b,0)/v.length;xrPerf.frameMs=Number(mean.toFixed(2));xrPerf.fps=Number((1000/mean).toFixed(1));if(mean>=24){badWindows++;goodWindows=0}else if(mean>=18){badWindows++;goodWindows=0}else if(mean<15){goodWindows++;badWindows=0}else{goodWindows=0;badWindows=0}if(badWindows>=2){setDegradeLevel(mean>=24?2:1,now,mean);badWindows=0}else if(goodWindows>=5&&xrPerf.degradeLevel>0){setDegradeLevel(xrPerf.degradeLevel-1,now,mean);goodWindows=0}}if(restDue()&&!restReminderShown){restReminderShown=true;draw()}publishXRState();draw()}
    let restReminderShown=false;
    app.subscribe(draw);draw();
    window.dollXRTick=()=>{if(!running)return;const now=performance.now();updateQuality(now);refreshFinder();for(const c of controllers){if(c.userData.gripAt&&!c.userData.held&&now-c.userData.gripAt>2000){c.userData.gripAt=0;let s=renderer.xr.getSession();if(s)s.end()}let src=c.userData.source,gp=src&&src.gamepad;if(src&&src.handedness==='right'&&gp){let x=gp.axes[2]||0;if(Math.abs(x)>.75&&turnReady){rig.rotation.y-=Math.sign(x)*Math.PI/4;turnReady=false;xrPerf.snapTurns++;pulseComfort(220);publishXRState()}else if(Math.abs(x)<.25)turnReady=true}aim(c);app.studio.worldUI?.hoverRay(ray);let canTeleport=!!src&&!c.userData.held&&ray.ray.intersectPlane(plane,tmp)&&tmp.x>=-4&&tmp.x<=4&&tmp.z>=-3&&tmp.z<=3;c.userData.teleportRing.visible=running&&canTeleport;c.userData.rayLine.visible=running&&!!src;if(canTeleport)c.userData.teleportRing.position.set(tmp.x,floorY+.012,tmp.z)}comfortOverlay.visible=now<vignetteUntil;updateDwell(now)};
    function restore(){if(running&&sessionStarted)xrPerf.sessionMs=Math.round(performance.now()-sessionStarted);running=false;xrPerf.active=false;lastTick=null;restReminderShown=false;resetProps();restoreGeometryQuality();seated=false;eyeHeight=0;panel.position.y=1.46;photoBoard.position.y=1.48;tray.position.set(0,0,0);tray.visible=false;panel.visible=false;photoBoard.visible=false;if(app.studio.worldUI){app.studio.worldUI.group.position.y=0;app.studio.worldUI.group.visible=true}comfortOverlay.visible=false;controllers.forEach(c=>{c.userData.rayLine.visible=false;c.userData.teleportRing.visible=false});scene.add(camera);camera.position.copy(desktopPos);camera.rotation.copy(desktopRot);publishXRState();draw();button.textContent='进入 VR';button.disabled=false;}
    // Explicit opt-in hooks permit interaction simulation without claiming real-device evidence.
    if(new URLSearchParams(location.search).has('xrtest'))window.DollXRTest={controllers,grips,grabList,outfitTarget,accessoryTarget,cameraProp,lensOrigin,finderTarget,photoBoard,galleryTexture,panel,tray,rig,comfortOverlay,worldUI:app.studio.worldUI,action,quality(level){applyGeometryQuality(T.MathUtils.clamp(level|0,0,2));app.studio.render();return renderer.info.render.triangles},restoreQuality(){restoreGeometryQuality();app.studio.render();return renderer.info.render.triangles},probeGaze(){updateDwell(performance.now());return{row:dwellRow,progress:app.studio.worldUI?.dwellProgress||0,locked:false,category:app.studio.worldUI?.category}},begin(){running=true;sessionStarted=performance.now();xrPerf.active=true;xrPerf.degradeLevel=0;xrPerf.referenceSpace='simulated';restReminderShown=false;tray.visible=true;panel.visible=false;if(app.studio.worldUI)app.studio.worldUI.group.visible=true;rig.position.set(0,0,3.2);scene.updateMatrixWorld(true);publishXRState()},end:restore};
    if(!navigator.xr){button.textContent='此环境不支持 VR';button.disabled=true;return}
    navigator.xr.isSessionSupported('immersive-vr').then(ok=>{if(!ok){button.textContent='设备不支持 VR';button.disabled=true;return}button.disabled=false;button.onclick=async()=>{let session=null;try{session=await navigator.xr.requestSession('immersive-vr',{optionalFeatures:['local-floor']});referenceType='local-floor';try{await session.requestReferenceSpace('local-floor')}catch(e){referenceType='local';await session.requestReferenceSpace('local')}floorY=referenceType==='local-floor'?0:1.5;plane.constant=-floorY;renderer.xr.setReferenceSpaceType(referenceType);rig.position.set(0,referenceType==='local'?1.5:0,3.2);rig.rotation.set(0,0,0);eyeHeight=0;rig.add(camera);camera.position.set(0,0,0);camera.rotation.set(0,0,0);xrPerf.active=true;xrPerf.sessionMs=0;xrPerf.fps=null;xrPerf.frameMs=null;xrPerf.frameTimes=[];xrPerf.degradeLevel=0;xrPerf.degradeTransitions=[];xrPerf.teleports=0;xrPerf.recenterings=0;xrPerf.snapTurns=0;xrPerf.eyeHeightAdjustments=0;xrPerf.gazeActivations=0;xrPerf.referenceSpace=referenceType;sessionStarted=performance.now();lastTick=null;lastQualityReview=sessionStarted;badWindows=0;goodWindows=0;restReminderShown=false;session.addEventListener('end',restore,{once:true});await renderer.xr.setSession(session);running=true;tray.visible=true;panel.visible=false;if(app.studio.worldUI)app.studio.worldUI.group.visible=true;publishXRState();draw();button.textContent='VR 已开启'}catch(e){if(session)try{await session.end()}catch(endError){}restore();button.textContent='进入失败，请重试';console.error(e)}}}).catch(()=>{button.disabled=true;button.textContent='VR 检测失败'});
  }
  if(window.DollApp && window.DollApp.studio)setup();else window.addEventListener('doll:ready',setup,{once:true});
})();
