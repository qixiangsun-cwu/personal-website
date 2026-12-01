(function(global){
  'use strict';
  const slots=['hat','hair','eyes','top','bottom','dress','shoes','socks','accessory'];
  const slotNames={hat:'帽子',hair:'发型',eyes:'瞳色',top:'上衣',bottom:'下装',dress:'连衣裙',shoes:'鞋子',socks:'袜子',accessory:'饰品'};
  function create(T,scene,world,catalog,actions){
    const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=1536;
    const ctx=canvas.getContext('2d');const texture=new T.CanvasTexture(canvas);texture.encoding=T.sRGBEncoding;texture.anisotropy=4;
    const interactionRoot=new T.Group();interactionRoot.name='WorldInteractionObjects';scene.add(interactionRoot);
    const panelGroup=new T.Group();panelGroup.name='InWorldWardrobeMirror';panelGroup.position.set(1.58,1.22,.38);panelGroup.rotation.x=-.12;interactionRoot.add(panelGroup);
    const panel=new T.Mesh(new T.PlaneGeometry(1.78,1.34),new T.MeshBasicMaterial({map:texture,side:T.DoubleSide,toneMapped:false}));panel.name='WardrobeMirrorPanel';panelGroup.add(panel);
    // Soft bevel frame and a small decorative header crest.
    const frame=new T.Mesh(new T.BoxGeometry(1.85,1.41,.055),world.mat(T,'#8d6c76',{roughness:.65}));frame.position.z=-.045;panelGroup.add(frame);frame.renderOrder=-1;
    const crest=new T.Mesh(new T.IcosahedronGeometry(.055,1),world.mat(T,'#d6b275'));crest.position.set(0,.745,.005);panelGroup.add(crest);
    const state={look:{},pose:'idle',scene:'cafe'};let category='hair',page=0,view='wardrobe',hover=null,dwellKey=null,dwellStart=0,dwellProgress=0,previewSource=null;
    function roundRect(x,y,w,h,r,fill,stroke){ctx.beginPath();ctx.roundRect(x,y,w,h,r);if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=4;ctx.stroke()}}
    function button(x,y,w,h,title,sub,color='#fff8f4',key=''){
      const focused=hover===key||dwellKey===key;roundRect(x,y,w,h,20,focused?'#f8e6ed':color,focused?'#bb758d':'#dbc9c6');
      if(key===dwellKey&&dwellProgress>0){ctx.save();ctx.globalAlpha=.26;ctx.fillStyle='#c46f8e';ctx.fillRect(x,y,w*dwellProgress,h);ctx.restore()}
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#493943';ctx.font='bold 38px "Microsoft YaHei",sans-serif';ctx.fillText(title,x+w/2,y+h*.43,w-24);
      if(sub){ctx.fillStyle='#8c7480';ctx.font='23px "Microsoft YaHei",sans-serif';ctx.fillText(sub,x+w/2,y+h*.75,w-24)}
    }
    function draw(){
      ctx.clearRect(0,0,canvas.width,canvas.height);const bg=ctx.createLinearGradient(0,0,0,1536);bg.addColorStop(0,'#fffaf4');bg.addColorStop(1,'#f2e2e5');ctx.fillStyle=bg;ctx.fillRect(0,0,2048,1536);
      ctx.fillStyle='#553f49';ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.font='bold 48px "Microsoft YaHei",sans-serif';ctx.fillText(view==='wardrobe'?'衣柜镜 · DOLL STUDIO':view==='poses'?'姿势册 · 5 个动作':'拍照冲印台 · PHOTO LAB',70,82);
      ctx.fillStyle='#9a7d87';ctx.font='24px Georgia,serif';ctx.fillText('230812052 丁坤玲 · MIX & MATCH YOUR MOMENT',72,119);
      if(view==='wardrobe')drawWardrobe();else if(view==='poses')drawPoses();else drawPhotoTools();
      texture.needsUpdate=true;
    }
    function drawWardrobe(){
      const tabW=210,tabH=102,start=50,gap=11;
      slots.forEach((s,i)=>{const x=start+i*(tabW+gap);button(x,145,tabW,tabH,slotNames[s],s===category?'已选分类':'',s===category?'#edced8':'#fffaf4','slot:'+s)});
      const items=catalog[category]||[],visible=items.slice(page*8,page*8+8);
      visible.forEach((item,n)=>{
        const col=n%4,row=Math.floor(n/4),x=60+col*490,y=292+row*310,w=462,h=270,key='item:'+item.id;
        const chosen=state.look[category]===item.id;
        button(x,y,w,h,item.name,(item.sourceOutfit?'原素材 · '+item.sourceOutfit:'造型单品')+(chosen?' · 当前穿着':''),chosen?'#f7e6ec':'#fffaf5',key);
        const cx=x+72,cy=y+132;
        ctx.beginPath();ctx.arc(cx,cy,39,0,Math.PI*2);ctx.fillStyle=item.color||'#d8a1b1';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=7;ctx.stroke();
        ctx.fillStyle='#fff';ctx.font='bold 34px "Microsoft YaHei",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(item.icon||'✧',cx,cy+1);
        if(chosen){ctx.strokeStyle='#ab6c80';ctx.lineWidth=6;ctx.beginPath();ctx.arc(cx,cy,49,0,Math.PI*2);ctx.stroke()}
        if(key===dwellKey&&dwellProgress>0){ctx.fillStyle='rgba(196,111,142,.32)';ctx.beginPath();ctx.arc(cx,cy,58,-Math.PI/2,-Math.PI/2+Math.PI*2*dwellProgress);ctx.lineTo(cx,cy);ctx.fill()}
      });
      const pages=Math.max(1,Math.ceil(items.length/8));
      button(60,974,245,112,'随机搭配','全身灵感','#fff7ec','random');button(325,974,245,112,'恢复默认','清空选择','#fff7ec','clear');
      button(590,974,245,112,'保存造型','记住这套搭配','#fff7ec','save-look');button(855,974,245,112,'读取造型','最近保存','#fff7ec','load-look');
      button(1120,974,245,112,'去拍照','照片 / 滤镜 / 贴纸','#f4e0e8','photo');
      button(1400,974,245,112,'‹ 上一页',`${page+1} / ${pages}`,'#fffaf4','prev');button(1665,974,245,112,'下一页 ›',`${page+1} / ${pages}`,'#fffaf4','next');
      const current=state.look[category];const name=items.find(x=>x.id===current)?.name||'未选择';ctx.fillStyle='#785e68';ctx.textAlign='left';ctx.font='25px "Microsoft YaHei",sans-serif';ctx.fillText('当前：'+name+'　·　帽子和发型可搭配；裙装会暂时收起上衣与下装。',65,1196);
    }
    const poseNames=[['P01','欢迎光临'],['P02','就是你'],['P03','高举挥手'],['P04','俏皮抬腿'],['P05','招手（自定义）']];
    function drawPoses(){
      poseNames.forEach(([id,name],i)=>{const col=i%3,row=Math.floor(i/3),x=120+col*620,y=190+row*390,w=580,h=340,key='pose:'+id;button(x,y,w,h,id,name+(state.pose===id?' · 正在展示':''),state.pose===id?'#f4d8e2':'#fffaf5',key);
        // A small pose glyph makes the cards readable even without Chinese fonts.
        ctx.strokeStyle='#a8798c';ctx.lineWidth=16;ctx.lineCap='round';const cx=x+90,cy=y+175;ctx.beginPath();ctx.arc(cx,cy-52,24,0,Math.PI*2);ctx.moveTo(cx,cy-24);ctx.lineTo(cx,cy+50);ctx.moveTo(cx,cy+4);ctx.lineTo(cx-38,cy-24);ctx.moveTo(cx,cy+5);ctx.lineTo(cx+40,cy-27);ctx.moveTo(cx,cy+50);ctx.lineTo(cx-28,cy+110);ctx.moveTo(cx,cy+50);ctx.lineTo(cx+30,cy+110);ctx.stroke();
      });
      button(120,1030,350,120,'返回衣柜','换装','#fff7f0','back-wardrobe');button(500,1030,350,120,'自然待机','轻柔呼吸','#fff7f0','pose:idle');button(880,1030,350,120,'去拍照','相机与作品墙','#f4e0e8','photo');
      ctx.fillStyle='#816b74';ctx.font='25px "Microsoft YaHei",sans-serif';ctx.textAlign='left';ctx.fillText('P02 用手腕朝向与气泡表现“指向”；P05 是用户自己摆、2026-11-21 导出的招手姿势。',90,1215);
    }
    const filters=[['原片','none'],['柔光','contrast(0.95) brightness(1.08) saturate(0.86)'],['暖调','sepia(0.23) saturate(1.15)'],['复古','grayscale(0.75) sepia(0.18) contrast(1.02)'],['黑白','grayscale(1) contrast(1.08)']];
    const stickerLabels=['♥','✿','☁','★','🎀','☾','♛','✧'];let filterIndex=0,stickerIndex=-1;
    function drawPhotoTools(){
      ctx.fillStyle='#5d4652';ctx.font='bold 34px "Microsoft YaHei",sans-serif';ctx.textAlign='left';ctx.fillText('拍好的照片会留在这里，滤镜和贴纸直接叠在照片上。',75,190);
      // Large live print: the composed photo-preview canvas, so filter/sticker changes are visible immediately.
      const px=70,py=255,pw=560,ph=560;
      roundRect(px-7,py-7,pw+14,ph+14,24,'#fffdf9','#d8bfc6');
      if(previewSource){
        ctx.save();ctx.beginPath();ctx.roundRect(px,py,pw,ph,16);ctx.clip();ctx.drawImage(previewSource,px,py,pw,ph);ctx.restore();
        ctx.strokeStyle='#c79aaa';ctx.lineWidth=3;ctx.beginPath();ctx.roundRect(px,py,pw,ph,16);ctx.stroke();
      }else{
        ctx.fillStyle='#f7ecef';ctx.beginPath();ctx.roundRect(px,py,pw,ph,16);ctx.fill();
        ctx.strokeStyle='#c9a7b2';ctx.lineWidth=4;ctx.setLineDash([14,12]);ctx.beginPath();ctx.roundRect(px+18,py+18,pw-36,ph-36,12);ctx.stroke();ctx.setLineDash([]);
        ctx.fillStyle='#9b7d88';ctx.textAlign='center';ctx.font='bold 32px "Microsoft YaHei",sans-serif';ctx.fillText('还没有照片',px+pw/2,py+230);
        ctx.font='25px "Microsoft YaHei",sans-serif';ctx.fillText('点「再拍一张」或场景里的相机',px+pw/2,py+285);
        ctx.fillText('拍完后会在这里实时预览',px+pw/2,py+325);
      }
      ctx.fillStyle='#7a5e69';ctx.textAlign='left';ctx.font='bold 27px "Microsoft YaHei",sans-serif';ctx.fillText(previewSource?'当前照片 · 实时预览':'当前照片',px,py-18);
      if(previewSource){ctx.fillStyle='#a0828b';ctx.font='23px "Microsoft YaHei",sans-serif';ctx.fillText('换滤镜或贴纸后，这张照片会立即更新。',px,py+ph+38)}
      ctx.fillStyle='#6d5260';ctx.font='bold 27px "Microsoft YaHei",sans-serif';ctx.textAlign='left';ctx.fillText('滤镜',680,225);ctx.fillText('贴纸',680,540);
      filters.forEach((f,i)=>{const col=i%3,row=Math.floor(i/3),x=680+col*440,y=255+row*135;button(x,y,400,120,f[0],i===filterIndex?'当前滤镜':'照片色调',i===filterIndex?'#f4d8e2':'#fffaf5','filter:'+i)});
      stickerLabels.forEach((s,i)=>{const col=i%4,row=Math.floor(i/4),x=680+col*320,y=570+row*120;button(x,y,300,100,s,'贴纸 '+(i+1),i===stickerIndex?'#f4d8e2':'#fffaf5','sticker:'+i)});
      button(160,1030,390,145,'保存到作品墙','本机浏览器','#fff7f0','save-photo');button(630,1030,390,145,'下载照片','PNG 1024×1024','#fff7f0','download-photo');button(1100,1030,390,145,'再拍一张','手持相机或快门','#f4e0e8','photo');button(1570,1030,340,145,'返回衣柜','继续搭配','#fff7f0','back-wardrobe');
      ctx.fillStyle='#7b6670';ctx.font='23px "Microsoft YaHei",sans-serif';ctx.textAlign='left';ctx.fillText('当前照片标题和日期可在桌面照片编辑器继续调整；VR 中可切换滤镜、贴纸并保存。',75,1260);
    }
    function setPhotoPreview(source){previewSource=source||null;draw();return true}

    function drawPhysicalLabel(text){const c=document.createElement('canvas');c.width=512;c.height=128;const x=c.getContext('2d');x.fillStyle='#fff8f2';x.fillRect(0,0,512,128);x.strokeStyle='#a97b85';x.lineWidth=8;x.strokeRect(5,5,502,118);x.fillStyle='#58434c';x.font='bold 40px "Microsoft YaHei",sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText(text,256,64,470);const t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;return new T.Mesh(new T.PlaneGeometry(.72,.18),new T.MeshBasicMaterial({map:t,side:T.DoubleSide,toneMapped:false}))}
    const hotspots=[];
    function hotspot(key,label,pos,color,shape='sphere'){
      const root=new T.Group();root.name='Interactable_'+key;root.position.set(...pos);root.userData.actionKey=key;interactionRoot.add(root);
      const material=world.mat(T,color,{roughness:.54});let object;
      if(shape==='box')object=new T.Mesh(new T.BoxGeometry(.33,.26,.24),material);else if(shape==='torus')object=new T.Mesh(new T.TorusGeometry(.17,.045,8,18),material);else object=new T.Mesh(new T.IcosahedronGeometry(.18,1),material);
      object.userData.actionKey=key;object.castShadow=true;root.add(object);const sign=drawPhysicalLabel(label);sign.position.set(0,-.26,.08);root.add(sign);hotspots.push(object);
      const halo=new T.Mesh(new T.TorusGeometry(.23,.018,6,24),world.mat(T,'#fff1d1',{emissive:'#6d4d55',emissiveIntensity:.25}));halo.position.y=-.13;root.add(halo);return root;
    }
    // Physical stations mirror the mirror-panel categories and provide obvious VR targets.
    hotspot('slot:hat','帽架 · HATS',[-2.65,.9,.62],'#d7b270','torus');
    hotspot('slot:hair','假发柜 · HAIR',[-2.95,1.55,.62],'#c9a6b9','box');
    hotspot('slot:dress','礼服人台 · DRESS',[-2.25,1.55,.62],'#d8a9bb','torus');
    hotspot('slot:top','衣架 · TOPS',[-1.85,1.2,.62],'#d89da9','box');
    hotspot('slot:bottom','下装柜 · BOTTOMS',[-1.45,.9,.62],'#c8a58f','box');
    hotspot('slot:shoes','鞋架 · SHOES',[-1.05,.55,.62],'#806d67','box');
    hotspot('slot:socks','袜柜 · SOCKS',[-.25,.55,.62],'#e7ddd1','box');
    hotspot('slot:eyes','瞳色转盘',[.55,1.05,.62],'#96b4c5','torus');
    hotspot('poses','姿势册',[2.65,1.02,.62],'#bd8c9b','box');
    hotspot('scene','场景车票',[3.35,.72,.62],'#97a99b','box');
    hotspot('photo','相机与冲印',[ -3.35,.82,.62],'#d2aa71','box');
    hotspot('slot:accessory','饰品匣',[1.82,.55,.62],'#c19cb7','box');
    function setState(next){if(next){state.look={...(next.look||{})};state.pose=next.pose||'idle';state.scene=next.scene||'cafe'}draw()}
    function activate(key,index){
      if(key.startsWith('slot:')){category=key.slice(5);page=0;view='wardrobe';actions.onCategory?.(category);}
      else if(key.startsWith('item:')){const item=catalog[category].find(x=>x.id===key.slice(5));if(item)actions.onItem?.(category,item.id)}
      else if(key.startsWith('pose:')){const id=key.slice(5);actions.onPose?.(id);state.pose=id}
      else if(key==='poses'){view='poses'}else if(key==='scene')actions.onScene?.(state.scene==='cafe'?'station':'cafe');else if(key==='photo'){actions.onPhoto?.();view='photo'}
      else if(key==='random')actions.onRandom?.();else if(key==='clear')actions.onClear?.();else if(key==='save-look')actions.onSaveLook?.();else if(key==='load-look')actions.onLoadLook?.();
      else if(key==='prev'){page=Math.max(0,page-1)}else if(key==='next'){page=Math.min(Math.max(0,Math.ceil((catalog[category]||[]).length/8)-1),page+1)}
      else if(key==='back-wardrobe'){view='wardrobe'}else if(key==='filter:'+index||key.startsWith('filter:')){filterIndex=Number(key.slice(7));actions.onFilter?.(filterIndex)}
      else if(key.startsWith('sticker:')){stickerIndex=Number(key.slice(8));actions.onSticker?.(stickerIndex)}else if(key==='save-photo')actions.onSavePhoto?.();else if(key==='download-photo')actions.onDownloadPhoto?.();
      draw();return true;
    }
    function panelKey(uv){const x=uv.x*2048,y=(1-uv.y)*1536;if(view==='wardrobe'){
      if(y>=145&&y<247){const i=Math.floor((x-50)/221);if(i>=0&&i<9)return 'slot:'+slots[i]}
      if(y>=292&&y<912){const col=Math.floor((x-60)/490),row=Math.floor((y-292)/310),i=page*8+row*4+col;const item=catalog[category]?.[i];if(item&&col>=0&&col<4&&row>=0&&row<2)return 'item:'+item.id}
      if(y>=974&&y<1086){if(x<305)return'random';if(x<570)return'clear';if(x<835)return'save-look';if(x<1100)return'load-look';if(x<1370)return'photo';if(x<1650)return'prev';return'next'}
    }else if(view==='poses'){
      if(y>=190&&y<920){const col=Math.floor((x-120)/620),row=Math.floor((y-190)/390),i=row*3+col;if(col>=0&&col<3&&row>=0&&row<2&&i<poseNames.length)return'pose:'+poseNames[i][0]}
      if(y>=1030&&y<1150){if(x<470)return'back-wardrobe';if(x<850)return'pose:idle';return'photo'}
    }else{
      if(y>=255&&y<510&&x>=680&&x<1960){const col=Math.floor((x-680)/440),row=Math.floor((y-255)/135),i=row*3+col;if(col>=0&&col<3&&row>=0&&row<2&&i<filters.length)return'filter:'+i}
      if(y>=570&&y<790&&x>=680&&x<1940){const col=Math.floor((x-680)/320),row=Math.floor((y-570)/120),i=row*4+col;if(col>=0&&col<4&&row>=0&&row<2&&i<stickerLabels.length)return'sticker:'+i}
      if(y>=1030&&y<1175){if(x<570)return'save-photo';if(x<1080)return'download-photo';if(x<1550)return'photo';return'back-wardrobe'}
    }return null}
    function rayHit(ray){const hits=ray.intersectObject(panel,false);if(hits.length){const key=panelKey(hits[0].uv);return key?{key,uv:hits[0].uv}:null}const prop=ray.intersectObjects(hotspots,true)[0];return prop?{key:prop.object.userData.actionKey||prop.object.parent?.userData.actionKey}:null}
    function interactRay(ray){const hit=rayHit(ray);if(!hit)return false;activate(hit.key);actions.onInteraction?.(hit.key);return true}
    function dwellRay(ray,now){const hit=rayHit(ray),key=hit?.key||null;if(key!==dwellKey){dwellKey=key;dwellStart=now;dwellProgress=0;hover=key;draw();return false}if(!key)return false;dwellProgress=Math.min(1,(now-dwellStart)/1200);hover=key;if(dwellProgress>=1){dwellKey=null;dwellProgress=0;activate(key);actions.onInteraction?.(key);return true}if(Math.floor(dwellProgress*10)!==Math.floor((dwellProgress-.01)*10))draw();return false}
    function hoverRay(ray){const hit=rayHit(ray),key=hit?.key||null;if(key!==hover){hover=key;draw()}return key}
    function handlePointer(camera,x,y,rect){const mouse=new T.Vector2((x/rect.width)*2-1,-(y/rect.height)*2+1),ray=new T.Raycaster();ray.setFromCamera(mouse,camera);return interactRay(ray)}
    function switchView(next){view=next;draw()}
    function update(now){if(now&&Number.isFinite(now))state.time=now;}
    setState({look:{},pose:'idle',scene:'cafe'});return {group:interactionRoot,panel,panelGroup,texture,hotspots,state,setState,draw,interactRay,dwellRay,hoverRay,handlePointer,switchView,activate,setPhotoPreview,get category(){return category},get view(){return view},get page(){return page},keyAtUV:panelKey,activateKey:activate};
  }
  global.DollStudioWorldUI={create,slots,slotNames};
})(window);
