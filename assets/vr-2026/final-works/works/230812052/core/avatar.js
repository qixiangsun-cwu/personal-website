(function (global) {
  'use strict';
  function create(T,scene,catalog,onReady,onError){
    const loader=new T.GLTFLoader(),textureLoader=new T.TextureLoader(),nodes=[],sourceMeshes=[];
    let model=null,body=null,skeleton=null,generated={},eyeTexture=null,requestedEyePath='';const eyeTextures=new Map();
    const ready=new Promise((resolve,reject)=>{
      loader.load('assets/character/doll-v2.glb',gltf=>{
        try{
          model=gltf.scene;model.name='DollV2';scene.add(model);
          model.traverse(o=>{if(o.isMesh){nodes.push(o);sourceMeshes.push(o);o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;o.visible=false;if(o.name.startsWith('Mother_body'))body=o;if(o.isSkinnedMesh&&!skeleton)skeleton=o.skeleton;}});
          if(!body||!skeleton)throw new Error('角色主体或 22 骨骼没有加载');
          body.visible=true;
          generated=global.DollStudioTailor.create(T,catalog,skeleton,model);
          const defaultMap=body.material?.map||null;
          if(defaultMap)defaultMap.encoding=T.sRGBEncoding;
          applyLook({hat:null,hair:'hair_bob',eyes:'eye_amber',top:'top_knit_cream',bottom:'bottom_pleated_pink',dress:null,shoes:'shoes_loafers_black',socks:'socks_ankle_white',accessory:null});
          global.DollStudioAvatar={model,body,skeleton,nodes,generated,applyLook,findItemMesh,setEyes};
          resolve(global.DollStudioAvatar);if(onReady)onReady(global.DollStudioAvatar);
        }catch(e){reject(e);if(onError)onError(e)}
      },undefined,e=>{reject(e);if(onError)onError(e)});
    });
    function findItemMesh(item){
      if(!item)return null;
      if(item.kind==='procedural')return generated[item.id]||null;
      if(item.meshName)return nodes.find(o=>o.name===item.meshName)||nodes.find(o=>o.name.startsWith(item.meshName))||null;
      if(item.meshPrefix)return nodes.filter(o=>o.name.startsWith(item.meshPrefix));
      return null;
    }
    function hideSlot(slot){
      for(const item of catalog[slot]){
        const target=findItemMesh(item);
        if(Array.isArray(target))target.forEach(o=>o.visible=false);else if(target)target.visible=false;
      }
    }
    function show(slot,id){
      if(!id)return;
      const item=catalog[slot].find(x=>x.id===id);if(!item)return;
      const target=findItemMesh(item);
      if(Array.isArray(target))target.forEach(o=>o.visible=true);else if(target)target.visible=true;
    }
    function setEyes(id){
      const item=catalog.eyes.find(x=>x.id===id);if(!item||!body)return false;
      const path='assets/character/eyes/'+item.texture;
      requestedEyePath=path;if(eyeTextures.has(path)){eyeTexture=eyeTextures.get(path);applyTexture(eyeTexture);return true}
      textureLoader.load(path,texture=>{texture.flipY=false;texture.encoding=T.sRGBEncoding;texture.userDataPath=path;texture.anisotropy=4;eyeTextures.set(path,texture);if(requestedEyePath===path){eyeTexture=texture;applyTexture(texture)}},undefined,err=>console.error('瞳色纹理加载失败',path,err));
      return true;
    }
    function applyTexture(texture){
      const materials=Array.isArray(body.material)?body.material:[body.material];
      const target=materials.find(m=>m&&(m.name==='Mother_Mat'||m.name.includes('Mother_Mat')))||materials[0];
      if(target){target.map=texture;target.needsUpdate=true;}
    }
    function applyLook(look){
      if(!model)return false;
      for(const slot of ['hat','hair','top','bottom','dress','shoes','socks','accessory'])hideSlot(slot);
      nodes.forEach(o=>{if(o.name.startsWith('A_')||o.name.startsWith('Mother_Hair_'))o.visible=false;});
      body.visible=true;
      if(look.dress){show('dress',look.dress)}else{show('top',look.top);show('bottom',look.bottom)}
      show('shoes',look.shoes);
      const bottom=catalog.bottom.find(x=>x.id===look.bottom);
      if(!(bottom&&bottom.coversSocks))show('socks',look.socks);
      const hat=catalog.hat.find(x=>x.id===look.hat);
      if(!hat||hat.hairMode!=='replace')show('hair',look.hair);
      show('hat',look.hat);show('accessory',look.accessory);
      setEyes(look.eyes);
      model.userData.currentLook={...look};
      return true;
    }
    return {ready,applyLook,findItemMesh,setEyes,get model(){return model},get body(){return body},get skeleton(){return skeleton},get generated(){return generated}};
  }
  global.DollStudioAvatarFactory={create};
})(window);
