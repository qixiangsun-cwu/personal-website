(() => {
  'use strict';
  const results={pass:false,checks:[]},out=document.getElementById('results'),frame=document.getElementById('app');
  const check=(name,ok,detail='')=>{results.checks.push({name,pass:!!ok,detail});if(!ok)results.pass=false};
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function run(){
    results.pass=true;
    try{
      const w=frame.contentWindow,start=Date.now();while(!w.DollApp?.modelReady&&Date.now()-start<30000)await wait(100);
      const app=w.DollApp,studio=app?.studio,catalog=studio?.catalog,avatar=w.DollStudioAvatar,ui=studio?.worldUI;
      check('角色与目录加载',!!app?.modelReady&&!!catalog&&!!avatar,'doll-v2.glb、衣柜目录和 Three 场景已就绪');if(!app?.modelReady)throw new Error('角色加载超时');
      app.clearLook();app.setScene('cafe');app.setPose('idle');await wait(520);studio.render();
      let motionStarted=false,motionDelta=0;
      for(let attempt=0;attempt<3;attempt++){
        const beforeMotion=avatar.skeleton.bones.map(b=>b.quaternion.clone());
        motionStarted=studio.playSourceGreeting();studio.render();await wait(260);studio.render();
        const deltas=avatar.skeleton.bones.map((b,i)=>1-Math.abs(beforeMotion[i].dot(b.quaternion))).filter(Number.isFinite);
        motionDelta=deltas.length?Math.max(...deltas):0;
        if(motionStarted&&motionDelta>.0001)break;
        await wait(220);
      }
      await wait(1100);studio.render();
      check('用户素材招呼动画已接入角色',studio.sourceMotionReady()&&motionStarted&&Number.isFinite(motionDelta)&&motionDelta>.0001&&avatar.skeleton.bones.every(b=>[b.quaternion.x,b.quaternion.y,b.quaternion.z,b.quaternion.w].every(Number.isFinite)),`clip=${studio.sourceMotionReady()}; changed=${motionDelta.toFixed(4)}`);
      app.setPose('idle');await wait(700);studio.render();
      const counts=Object.fromEntries(Object.entries(catalog).map(([slot,items])=>[slot,items.length])),total=Object.values(counts).reduce((a,b)=>a+b,0);
      check('9 个槽位均至少 4 件',Object.keys(counts).length===9&&Object.values(counts).every(n=>n>=4),JSON.stringify(counts));check('单品总数不少于 45',total>=45,String(total));
      const boneNames=avatar.skeleton.bones.map(x=>x.name),required=['Root','Hips','Spine','Chest','Neck','Head','UpperArm_L','Forearm_L','Hand_L','Thigh_L','Shin_L','Foot_L','Toe_L','UpperArm_R','Forearm_R','Hand_R','Thigh_R','Shin_R','Foot_R','Toe_R'];
      check('22 骨骼与关键节点',boneNames.length>=22&&required.every(x=>boneNames.includes(x)),`${boneNames.length} bones`);
      let missing=[];
      for(const [slot,items] of Object.entries(catalog))for(const item of items){
        try{const ok=app.applyItem(slot,item.id);const mesh=avatar.findItemMesh(item);if(!ok||(!mesh&&!item.texture))missing.push(`${slot}:${item.id}`)}catch(e){missing.push(`${slot}:${item.id} ${e.message}`)}
      }
      check('逐件换装无异常',missing.length===0,missing.length?missing.join(', '):`${total} 件均可应用`);
      app.applyItem('top',catalog.top[0].id);app.applyItem('bottom',catalog.bottom[0].id);app.applyItem('dress',catalog.dress[0].id);
      check('连衣裙收起上下衣',!studio.state.look.top&&!studio.state.look.bottom&&studio.state.look.dress===catalog.dress[0].id,JSON.stringify({top:studio.state.look.top,bottom:studio.state.look.bottom,dress:studio.state.look.dress}));
      app.applyItem('accessory','sakura_hairpin');app.applyItem('hat','hat_beret');check('帽子与冲突发饰互斥',studio.state.look.hat==='hat_beret'&&!studio.state.look.accessory,JSON.stringify({hat:studio.state.look.hat,accessory:studio.state.look.accessory}));
      app.applyItem('hat',null);app.applyItem('hair',catalog.hair[0].id);app.applyItem('hat','hat_witch');const hairMesh=avatar.findItemMesh(catalog.hair[0]);const hiddenUnderWitch=!!hairMesh&&!hairMesh.visible&&studio.state.look.hair===catalog.hair[0].id;app.applyItem('hat',null);check('魔女帽遮住发型但保留所选项',hiddenUnderWitch&&hairMesh.visible,`hidden=${hiddenUnderWitch}; hair restored=${hairMesh.visible}`);
      app.applyItem('shoes',catalog.shoes[0].id);app.applyItem('socks',catalog.socks[0].id);check('鞋袜可以叠穿',!!studio.state.look.shoes&&!!studio.state.look.socks,`${studio.state.look.shoes} + ${studio.state.look.socks}`);
      app.clearLook();
      const poseResults=[];
      for(const p of w.DollStudioPoses.poses){let invalid=true;for(let attempt=0;attempt<2&&invalid;attempt++){app.setPose(p.id);studio.render();await wait(430);studio.render();invalid=avatar.skeleton.bones.some(b=>![b.quaternion.x,b.quaternion.y,b.quaternion.z,b.quaternion.w].every(Number.isFinite))}const bounds=new w.THREE.Box3().setFromObject(avatar.model),size=bounds.getSize(new w.THREE.Vector3()),result={id:p.id,finite:!invalid,height:Number(size.y.toFixed(3)),foot:Number(bounds.min.y.toFixed(3))};poseResults.push(result)}
      const posePass=w.DollStudioPoses.poses.length===5&&poseResults.length===5&&poseResults.every(p=>p.finite&&p.height>=1.8&&p.height<=2.2&&p.foot>=-.02);
      check('5 姿势（含自定义招手）与角色边界',posePass,JSON.stringify(poseResults));app.setPose('idle');
      const categoryKeys=['hat','hair','eyes','top','bottom','dress','shoes','socks','accessory'];let panelOK=true;for(const slot of categoryKeys){try{ui.activateKey('slot:'+slot);ui.activateKey('item:'+catalog[slot][0].id);if(studio.state.look[slot]!==catalog[slot][0].id)panelOK=false}catch(e){panelOK=false}}
      check('场景内衣柜九分类可选',panelOK&&ui.group.visible,`当前分类 ${ui.category}`);
      const hotspotKeys=ui.hotspots.map(o=>o.userData.actionKey||o.parent?.userData.actionKey);check('9 个服饰槽位均有实体入口',categoryKeys.every(slot=>hotspotKeys.includes('slot:'+slot)),JSON.stringify(hotspotKeys.filter(Boolean)));
      const pageKey=ui.keyAtUV({x:.88,y:.33});check('衣柜面板 UV 命中',typeof pageKey==='string',String(pageKey));
      ui.switchView('poses');const poseIds=['P01','P02','P03','P04','P05'],poseCardKeys=poseIds.map((id,i)=>{const col=i%3,row=Math.floor(i/3);return ui.keyAtUV({x:(120+col*620+290)/2048,y:1-(190+row*390+170)/1536})});check('场景内姿势册五张卡命中',poseCardKeys.every((key,i)=>key==='pose:'+poseIds[i]),JSON.stringify(poseCardKeys));ui.switchView('wardrobe');
      const savedSource={...studio.state.look};app.setScene('cafe');await wait(520);studio.render();app.saveLook(1);app.applyItem('hair',catalog.hair[1].id);app.setScene('station');app.setPose('P03');
      const loaded=app.loadLook(1),saveLoadPass=loaded&&JSON.stringify(studio.state.look)===JSON.stringify(savedSource)&&studio.state.scene==='cafe'&&studio.state.pose==='idle';
      check('随机、清空、造型保存与读取',(()=>{app.randomLook();const randomized=Object.values(studio.state.look).some(Boolean);app.clearLook();return randomized&&JSON.stringify(studio.state.look)===JSON.stringify(w.DollStudioState.DEFAULT_LOOK)&&saveLoadPass})(),`saved=${saveLoadPass}; random and clear applied`);
      ui.activateKey('random');const panelRandom=Object.values(studio.state.look).some(Boolean);ui.activateKey('clear');ui.activateKey('save-look');app.applyItem('hair',catalog.hair[1].id);ui.activateKey('load-look');
      check('场景面板随机、清空、保存、读取入口',panelRandom&&JSON.stringify(studio.state.look)===JSON.stringify(w.DollStudioState.DEFAULT_LOOK),'四个入口均触发共享状态');
      app.setScene('cafe');await wait(520);studio.render();const cafe=studio.stats();const cafeVisible=studio.decor.visible;
      app.setScene('station');await wait(520);studio.render();const station=studio.stats();const stationVisible=studio.decor.visible;
      check('咖啡馆与樱花车站切换',cafeVisible&&stationVisible&&cafe.scene==='cafe'&&station.scene==='station',JSON.stringify({cafe,station}));
      let photoPass=true,wallStart=Number(w.document.getElementById('wall-count').textContent);for(let i=0;i<2;i++){if(!app.takePhoto())photoPass=false;if(!app.selectFilter((i+1)%5))photoPass=false;if(!app.selectSticker(i))photoPass=false;if(!app.saveWall())photoPass=false}
      const wallAfter=Number(w.document.getElementById('wall-count').textContent);check('两轮拍照、滤镜、贴纸、作品墙',photoPass&&wallAfter===wallStart+2&&w.document.getElementById('photo-preview').width===1024,`${wallStart} → ${wallAfter}`);
      const xr=w.DollXRTest;let xrPass=!!xr,seatedPass=false;if(xr){xr.begin();ui.activateKey('scene');xr.action(12);seatedPass=!!w.DollXRStats?.().accessibility?.seatedMode;xr.end()}check('模拟 VR 场景面板与坐姿入口',xrPass&&seatedPass,'仅桌面事件模拟；未连接真实头显');
      const cameraStart=studio.camera.position.clone();const simStarted=app.enterDesktopSim(),simView=studio.isDesktopSim()&&w.document.body.classList.contains('desktop-sim')&&w.document.getElementById('sim-overlay').hidden===false;app.exitDesktopSim();const simReturned=!studio.isDesktopSim()&&!w.document.body.classList.contains('desktop-sim')&&studio.camera.position.distanceTo(cameraStart)<.001;
      check('网页漫游全屏与返回工作台',simStarted&&simView&&simReturned,`entered=${simView}; returned=${simReturned}`);
      const external=w.performance.getEntriesByType('resource').map(x=>x.name).filter(x=>/^https?:/.test(x)&&!x.startsWith(w.location.origin));check('无在线脚本、模型或贴图请求',external.length===0,external.join(', ')||'仅本地加载');
      app.clearLook();app.setScene('cafe');app.setPose('idle');
      const pc=studio.stats();check('场景性能预算',pc.triangles<=65000&&pc.drawCalls<=100,`${pc.triangles} triangles, ${pc.drawCalls} draw calls`);
    }catch(e){results.pass=false;results.error=String(e?.stack||e);}
    results.pass=results.pass&&results.checks.every(x=>x.pass);window.__TEST_RESULTS__=results;document.body.dataset.test=results.pass?'pass':'fail';out.className=results.pass?'pass':'fail';out.textContent=JSON.stringify(results,null,2);document.title=(results.pass?'PASS':'FAIL')+' · 人偶造型馆 v2 自动验收';
  }
  if(frame.contentWindow.document.readyState==='complete')run();else frame.addEventListener('load',run,{once:true});
})();
