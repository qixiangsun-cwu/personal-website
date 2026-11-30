import * as THREE from 'three';
import { XRCore, 成就表 } from './xr-core.js';
import { 本地回答 } from './guide.js';

// Every control belongs to its physical appliance. No global XR menu/overlay.
export class NaturalXR {
  constructor({scene,renderer,rig,camera,interaction,controllers,teleport}) {
    Object.assign(this,{scene,renderer,rig,camera,interaction,controllers,teleport});
    this.controls=[];this.turns=new Map();this.lastTurn=false;this.seat=null;this.questionIndex=0;
    this.questions=['下一步做什么','怎样播放唱片','怎样使用磁带','怎样使用投影','怎样戴耳机','怎样导出数据'];
    this.message='握把拿起物品，靠近设备松开装入。扳机按机身按键；按住音量旋钮并转动手腕。';
    this.install();
    controllers.forEach((c,n)=>{
      const grip=renderer.xr.getControllerGrip(n);rig.add(grip);c.userData.physicalGrip=grip;
      c.addEventListener('squeezestart',()=>this.grab(c));
      c.addEventListener('squeezeend',()=>interaction.处理手柄松开(c));
      c.addEventListener('disconnected',()=>interaction.处理手柄松开(c));
    });
    renderer.xr.addEventListener('sessionend',()=>{
      controllers.forEach(c=>interaction.处理手柄松开(c));this.stand();interaction.设置桌面耳机(false);
      this.recognition?.abort();this.turns.clear();
    });
    window.addEventListener('vocaltide-progress',()=>this.writeJournal());
  }
  box(parent,size,pos,color=0x684633) {
    const m=new THREE.Mesh(new THREE.BoxGeometry(...size),new THREE.MeshStandardMaterial({color,roughness:.6,metalness:.2}));
    m.position.set(...pos);parent.add(m);return m;
  }
  label(parent,text,pos,w=.16,h=.045) {
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;
    const c=canvas.getContext('2d');c.fillStyle='#e5d5b3';c.fillRect(0,0,512,128);c.fillStyle='#35291f';c.font='bold 44px sans-serif';c.textAlign='center';c.fillText(text,256,82,490);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:texture,toneMapped:false}));mesh.position.set(...pos);parent.add(mesh);return mesh;
  }
  key(parent,label,pos,action,w=.07) {
    const mesh=this.box(parent,[w,.045,.04],pos);mesh.userData.action=action;
    const face=this.label(mesh,label,[0,0,.021],w*.95,.035);face.userData.action=action;
    this.controls.push(mesh);return mesh;
  }
  knob(parent,ch,pos) {
    const knob=new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,.04,24),new THREE.MeshStandardMaterial({color:0xb59463,metalness:.65,roughness:.3}));
    knob.rotation.x=Math.PI/2;knob.position.set(...pos);parent.add(knob);
    // Rotating pointer and face remain in the device's own coordinates.
    const pointer=this.box(knob,[.004,.006,.023],[0,-.023,.007],0xeee2ba);
    knob.userData.channel=ch;knob.userData.pointer=pointer;
    this.controls.push(knob);this.label(parent,'VOL',[pos[0],pos[1]-.065,pos[2]],.095,.025);
    this.key(parent,'OFF',[pos[0]+.10,pos[1],pos[2]],()=>{document.querySelector(`[data-mute="${ch}"]`).click();this.notice('音量 '+Math.round(this.interaction.音频.音量[ch]*100)+'% / '+(this.interaction.音频.静音[ch]?'静音':'开启'));});
    this.volume(ch,this.interaction.音频.音量[ch]);
  }
  volume(ch,value) {
    const input=document.querySelector(`[data-channel="${ch}"]`);input.value=Math.round(THREE.MathUtils.clamp(value,0,1)*100);input.dispatchEvent(new Event('input'));
    for(const k of this.controls)if(k.userData.channel===ch)k.userData.pointer.rotation.y=(.5-this.interaction.音频.音量[ch])*4.7;
  }
  install() {
    const i=this.interaction,record=i.声源.vinyl,tape=i.声源.tape,film=i.声源.film;
    this.knob(record,'vinyl',[.28,.08,.395]);
    this.key(record,'PLAY',[0,.045,.4],()=>i.触发设备(record),.09);
    this.knob(tape,'tape',[.42,.515,.265]);
    this.key(tape,'◀',[-.31,.62,.02],()=>i.音频.换磁带(-1));
    this.key(tape,'PLAY',[-.19,.62,.02],()=>i.触发设备(tape),.1);
    this.key(tape,'▶',[-.07,.62,.02],()=>i.音频.换磁带(1));
    const side=new THREE.Group();side.rotation.y=Math.PI;film.add(side);
    this.knob(side,'film',[.20,.21,.34]);
    this.key(side,'PLAY',[-.14,.21,.34],()=>i.触发设备(film),.11);
    this.key(side,'MOVE',[-.14,.09,.34],()=>{i.手动移开=!i.手动移开;i.更新移开按钮();},.11);
    const speaker=i.找设备('音箱');this.knob(speaker,'ambience',[-.22,1.04,.225]);
    const chair=i.找设备('复古扶手椅');
    this.key(chair,'SIT',[.37,.83,.18],()=>this.sit(),.085);
    this.key(chair,'STAND',[-.37,.83,.18],()=>this.stand(),.085);
    // Small brass switches on the walls next to each exhibition, not a remote control board.
    for(const [side,x] of [['左',-4.86],['右',4.86]]) {
      const plate=new THREE.Group();plate.position.set(x,1.1,2.6);plate.rotation.y=x<0?Math.PI/2:-Math.PI/2;this.scene.add(plate);
      this.box(plate,[.12,.17,.018],[0,0,0],0xb39871);
      this.key(plate,side==='左'?'LAMP L':'LAMP R',[0,0,.02],()=>i.切换墙灯(side),.10);
    }
    this.makeJournal();
  }
  makeJournal() {
    const journal=new THREE.Group();journal.position.set(1.95,.9,2.35);this.scene.add(journal);
    this.box(journal,[.83,.07,.58],[0,-.035,0]);
    for(const x of [-.32,.32])for(const z of [-.2,.2])this.box(journal,[.045,.87,.045],[x,-.48,z]);
    const book=new THREE.Group();book.rotation.x=-Math.PI/2+.32;book.position.y=.04;journal.add(book);
    this.box(book,[.74,.47,.025],[0,0,0],0x603d2e);
    this.paper=document.createElement('canvas');this.paper.width=1400;this.paper.height=900;
    this.paperTexture=new THREE.CanvasTexture(this.paper);this.paperTexture.colorSpace=THREE.SRGBColorSpace;
    const pages=new THREE.Mesh(new THREE.PlaneGeometry(.70,.43),new THREE.MeshBasicMaterial({map:this.paperTexture,toneMapped:false}));pages.position.z=.014;book.add(pages);
    this.key(book,'ASK',[-.25,-.26,.025],()=>this.ask(this.questions[this.questionIndex]),.10);
    this.key(book,'NEXT',[-.12,-.26,.025],()=>{this.questionIndex=(this.questionIndex+1)%this.questions.length;this.writeJournal();},.10);
    this.key(book,'VOICE',[.01,-.26,.025],()=>this.listen(),.10);
    this.key(book,'JSON',[.14,-.26,.025],()=>{XRCore.exportJSON();this.notice('已请求保存JSON。如头显拦截下载，请退出VR后在同一浏览器导出。');},.10);
    this.key(book,'RESET',[.27,-.26,.025],()=>{this.controllers.forEach(c=>this.interaction.处理手柄松开(c));this.interaction.复位物品();},.10);
    this.writeJournal();
  }
  writeJournal() {
    if(!this.paper)return;const c=this.paper.getContext('2d');c.fillStyle='#ecdfbc';c.fillRect(0,0,1400,900);c.fillStyle='#56412e';c.fillRect(698,0,4,900);
    c.font='bold 42px serif';c.fillText('VocalTide · Studio Journal',35,60);c.font='29px sans-serif';
    const wrap=(text,x,y,w,max)=>{let line='';for(const ch of text){if(ch==='\n'||c.measureText(line+ch).width>w){c.fillText(line,x,y);y+=40;line='';if(y>max)return;if(ch==='\n')continue;}line+=ch;}c.fillText(line,x,y);};
    wrap('问题：'+this.questions[this.questionIndex]+'\n\n'+this.message,35,130,620,850);
    const data=XRCore.snapshot();c.fillText(`EXPERIENCE ${data.progress.completed} / ${data.progress.total}`,735,130);
    Object.entries(成就表).forEach(([id,title],n)=>c.fillText((data.goals[id]?'✓ ':'○ ')+title,735,205+n*55));
    wrap('ASK 询问 · NEXT 换问题\nVOICE 语音提问\nJSON 保存记录 · RESET 复位物品',735,710,620,870);
    this.paperTexture.needsUpdate=true;
  }
  notice(text) {this.message=text;this.writeJournal();}
  describe(device) {this.notice(device.userData.名称+'：'+device.userData.描述);}
  async ask(question) {
    if(this.busy)return;this.busy=true;this.notice('正在回答…');
    const i=this.interaction,state={...i.状态,已坐下:!!i.已坐下,放映中:i.放映.运行中,唱片播放中:!i.音频.唱片.paused,磁带播放中:!i.音频.磁带.paused};let mode='offline',reply;
    try {const r=await fetch('/api/guide',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question,context:state}),signal:AbortSignal.timeout(7000)});if(!r.ok)throw Error();const d=await r.json();if(typeof d.reply!=='string'||!d.reply.trim())throw Error();reply=d.reply;mode='online';}
    catch {reply=本地回答(question,state).replace(/打开右侧「音量」/g,'转动设备上的 VOL 旋钮').replace(/上方「起身」/g,'椅子左扶手的 STAND 键').replace(/介绍面板的左右键/g,'录音机上的左右切换键').replace(/点击佩戴/g,'拿到耳侧松开佩戴').replace(/点击上方「摘下耳机」/g,'将手靠近耳侧按握把摘下').replace(/上方「左墙灯」「右墙灯」/g,'左右墙边的实体开关');}
    finally {this.busy=false;}
    XRCore.track('guide',{question,mode,surface:'journal'});XRCore.goal('guided',{mode});this.notice((mode==='offline'?'离线导览：':'导览：')+reply);
    if(window.speechSynthesis){speechSynthesis.cancel();const voice=new SpeechSynthesisUtterance(reply);voice.lang='zh-CN';speechSynthesis.speak(voice);}
  }
  listen() {
    const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!Recognition){this.notice('本浏览器不支持语音输入。翻到想问的问题，按 ASK，离线也能使用。');return;}
    if(this.listening)return;
    const r=this.recognition=new Recognition();r.lang='zh-CN';r.continuous=false;r.interimResults=false;this.listening=true;
    r.onresult=e=>this.ask(e.results[0][0].transcript);
    r.onerror=()=>this.notice('语音不可用，请使用 NEXT 选择问题并按 ASK。离线导览不受影响。');
    r.onend=()=>{this.listening=false;};
    try{r.start();this.notice('正在听，请说出问题。首次使用需在浏览器允许麦克风。');}catch{this.listening=false;this.notice('未能启用麦克风，请用 NEXT 和 ASK。');}
  }
  controlHit(controller) {
    const p=this.hand(controller).getWorldPosition(new THREE.Vector3());let closest=null;
    for(const m of this.controls){const distance=p.distanceTo(m.getWorldPosition(new THREE.Vector3()));if(distance<.13&&(!closest||distance<closest.distance))closest={object:m,distance};}
    if(closest)return closest;
    this.interaction.从手柄检测(controller); // sets the interaction ray
    const hit=this.interaction.射线.intersectObjects(this.controls,true)[0];
    const obstacle=this.interaction.找命中();
    return hit&&(!obstacle||hit.distance<=obstacle.distance+.04)?hit:null;
  }
  rootControl(object) {while(object&&!this.controls.includes(object))object=object.parent;return object;}
  hand(c){return c.userData.physicalGrip||c;}
  press(controller) {
    if(this.interaction.手柄持有物.has(controller))return false;
    const hit=this.controlHit(controller);if(!hit)return false;
    const m=this.rootControl(hit.object);if(!m)return false;
    if(m.userData.channel){const ch=m.userData.channel;this.turns.set(controller,{mesh:m,value:this.interaction.音频.音量[ch],q:this.hand(controller).getWorldQuaternion(new THREE.Quaternion()),lastValue:-1});}
    else {m.userData.action?.();this.pulse(controller);}
    return true;
  }
  release(c) {return this.turns.delete(c);}
  desktopClick(e) {
    const rect=this.renderer.domElement.getBoundingClientRect();this.interaction.射线.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),this.camera);
    const hit=this.interaction.射线.intersectObjects(this.controls,true)[0],obstacle=this.interaction.找命中();
    if(!hit||(obstacle&&hit.distance>obstacle.distance+.04))return false;
    const m=this.rootControl(hit.object);if(m.userData.channel)this.volume(m.userData.channel,(this.interaction.音频.音量[m.userData.channel]+.1)%1.01);else m.userData.action?.();return true;
  }
  pulse(c){c.userData.输入源?.gamepad?.hapticActuators?.[0]?.pulse(.3,45)?.catch?.(()=>{});}
  grab(c) {
    const i=this.interaction;if(i.手柄持有物.has(c)||this.turns.has(c))return;
    const pos=this.hand(c).getWorldPosition(new THREE.Vector3()),head=this.camera.getWorldPosition(new THREE.Vector3());
    const headphones=i.找设备('耳机');
    if(i.状态.专属音频&&pos.distanceTo(head)<.35){i.设置桌面耳机(false);this.pick(c,headphones);return;}
    let pick=null,best=.18;
    for(const d of i.设备数组){if(!d.visible||!d.userData.是否可拾取||[...i.手柄持有物.values()].includes(d))continue;
      const bounds=new THREE.Box3();d.updateWorldMatrix(true,true);d.traverse(o=>{if(o.isMesh&&o.visible&&o.geometry){o.geometry.computeBoundingBox();bounds.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));}});
      const distance=bounds.distanceToPoint(pos);if(distance<best){best=distance;pick=d;}
    }
    if(pick){this.pick(c,pick);this.pulse(c);}
  }
  pick(c,d){const i=this.interaction;this.hand(c).attach(d);d.position.set(0,-.025,-.08);i.手柄持有物.set(c,d);i.开始携带(d);i.显示介绍(d);}
  drop(d,c) {
    if(d.userData.标识==='耳机'&&this.hand(c).getWorldPosition(new THREE.Vector3()).distanceTo(this.camera.getWorldPosition(new THREE.Vector3()))<.36){this.interaction.设置桌面耳机(true);this.notice('已戴上耳机。把手靠近耳侧，按握把可摘下。');return true;}
    return false;
  }
  sit(){if(this.seat||!this.renderer.xr.isPresenting)return;const chair=this.interaction.找设备('复古扶手椅');const eye=chair.localToWorld(chair.userData.坐姿视点.clone());this.seat=this.rig.position.clone();this.rig.position.add(eye.sub(this.camera.getWorldPosition(new THREE.Vector3())));this.teleport.disabled=true;this.interaction.已坐下=true;XRCore.goal('seated');XRCore.track('sit',{mode:'xr'});}
  stand(){if(!this.seat)return;this.rig.position.copy(this.seat);this.seat=null;this.teleport.disabled=false;this.interaction.已坐下=false;XRCore.track('stand',{mode:'xr'});}
  update(time,dt) {
    if(!this.renderer.xr.isPresenting)return;
    for(const [c,t] of this.turns){const delta=this.hand(c).getWorldQuaternion(new THREE.Quaternion()).multiply(t.q.clone().invert());const axis=new THREE.Vector3(0,-1,0).applyQuaternion(t.mesh.getWorldQuaternion(new THREE.Quaternion()));let angle=2*Math.atan2(new THREE.Vector3(delta.x,delta.y,delta.z).dot(axis),delta.w);angle=THREE.MathUtils.euclideanModulo(angle+Math.PI,2*Math.PI)-Math.PI;const value=THREE.MathUtils.clamp(t.value+angle/4.7,0,1);if(Math.abs(value-t.lastValue)>.01){this.volume(t.mesh.userData.channel,value);t.lastValue=value;}}
    const right=this.controllers.find(c=>c.userData.输入源?.handedness==='right'),axes=right?.userData.输入源?.gamepad?.axes,axis=axes?.[axes.length>=4?2:0]||0;
    if(Math.abs(axis)<.3)this.lastTurn=false;
    if(Math.abs(axis)>.7&&!this.lastTurn&&!this.interaction.手柄持有物.size&&!this.turns.size){const head=this.camera.getWorldPosition(new THREE.Vector3());this.rig.rotateY(-Math.sign(axis)*Math.PI/6);this.rig.updateMatrixWorld(true);this.rig.position.add(head.sub(this.camera.getWorldPosition(new THREE.Vector3())));this.lastTurn=true;}
  }
}
