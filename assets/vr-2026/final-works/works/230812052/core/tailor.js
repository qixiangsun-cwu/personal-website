(function (global) {
  'use strict';
  const COLS=14;
  function makeBuilder(){return {p:[],i:[],bones:[]}}
  function addVertex(b,x,y,z,weights){b.p.push(x,y,z);b.bones.push(weights||[]);return b.p.length/3-1}
  function addBand(b,lower,upper,segments,pleats){
    const start=b.p.length/3;
    for(let r=0;r<2;r++)for(let s=0;s<segments;s++){
      const d=2*Math.PI*s/segments,ring=r?upper:lower;
      const fold=pleats&&s%2===0?1.08:1;
      addVertex(b,Math.cos(d)*ring.rx*fold,ring.y,Math.sin(d)*ring.rz*fold);
    }
    for(let s=0;s<segments;s++){
      const a=start+s,c=start+(s+1)%segments,d=start+segments+s,e=start+segments+(s+1)%segments;
      b.i.push(a,c,d,c,e,d);
    }
  }
  function addRingShell(b,rings,segments=COLS,pleats=false){
    const start=b.p.length/3;
    rings.forEach((ring,ri)=>{
      for(let s=0;s<segments;s++){
        const angle=2*Math.PI*s/segments,fold=pleats&&ri===rings.length-1&&s%2===0?1.07:1;
        addVertex(b,(ring.x||0)+Math.cos(angle)*ring.rx*fold,ring.y,(ring.z||0)+Math.sin(angle)*ring.rz*fold);
      }
    });
    for(let r=0;r<rings.length-1;r++)for(let s=0;s<segments;s++){
      const a=start+r*segments+s,c=start+r*segments+(s+1)%segments,d=start+(r+1)*segments+s,e=start+(r+1)*segments+(s+1)%segments;
      b.i.push(a,c,d,c,e,d);
    }
  }
  function addTubeX(b,x1,x2,y,z,r1,r2,segments=10){
    const start=b.p.length/3;
    for(let end=0;end<2;end++)for(let s=0;s<segments;s++){
      const a=2*Math.PI*s/segments,r=end?r2:r1;
      addVertex(b,end?x2:x1,y+Math.cos(a)*r,z+Math.sin(a)*r);
    }
    for(let s=0;s<segments;s++){const a=start+s,c=start+(s+1)%segments,d=start+segments+s,e=start+segments+(s+1)%segments;b.i.push(a,c,d,c,e,d)}
  }
  function addSphere(b,cx,cy,cz,rx,ry,rz,segments=12,rings=7){
    const start=b.p.length/3;
    for(let r=0;r<=rings;r++){
      const v=-Math.PI/2+Math.PI*r/rings;
      for(let s=0;s<segments;s++){
        const a=2*Math.PI*s/segments,cs=Math.cos(v);
        addVertex(b,cx+rx*cs*Math.cos(a),cy+ry*Math.sin(v),cz+rz*cs*Math.sin(a));
      }
    }
    for(let r=0;r<rings;r++)for(let s=0;s<segments;s++){
      const a=start+r*segments+s,c=start+r*segments+(s+1)%segments,d=start+(r+1)*segments+s,e=start+(r+1)*segments+(s+1)%segments;b.i.push(a,c,d,c,e,d);
    }
  }
  function addHatBrim(b,cx,cy,cz,rx,rz,thickness=.018,segments=20){
    const start=b.p.length/3;
    for(const y of [cy,cy-thickness])for(const r of [1,.74])for(let s=0;s<segments;s++){
      const a=2*Math.PI*s/segments;addVertex(b,cx+Math.cos(a)*rx*r,y,cz+Math.sin(a)*rz*r);
    }
    for(let s=0;s<segments;s++){
      const n=(s+1)%segments;b.i.push(start+s,start+n,start+segments+s,start+n,start+segments+n,start+segments+s);
      b.i.push(start+2*segments+s,start+3*segments+s,start+2*segments+n,start+2*segments+n,start+3*segments+s,start+3*segments+n);
      b.i.push(start+s,start+2*segments+s,start+n,start+n,start+2*segments+s,start+2*segments+n);
    }
  }
  function skinWeights(slot,x,y,z){
    if(['hat','hair','accessory'].includes(slot))return [['Head',1]];
    if(slot==='shoes')return [[x>=0?'Foot_L':'Foot_R',.75],[x>=0?'Toe_L':'Toe_R',.25]];
    if(slot==='socks')return [[y<.34?(x>=0?'Shin_L':'Shin_R'):(x>=0?'Thigh_L':'Thigh_R'),1]];
    if(slot==='top'){
      if(Math.abs(x)>.28)return [[x>=0?'UpperArm_L':'UpperArm_R',.72],[x>=0?'Forearm_L':'Forearm_R',.28]];
      return y>1.25?[['Chest',.82],['Spine',.18]]:[['Spine',.64],['Chest',.36]];
    }
    if(y>.79)return [['Hips',.72],[x>=0?'Thigh_L':'Thigh_R',.28]];
    if(y>.45)return [[x>=0?'Thigh_L':'Thigh_R',.72],[x>=0?'Shin_L':'Shin_R',.28]];
    return [[x>=0?'Shin_L':'Shin_R',1]];
  }
  function geometryFor(T,shape){
    const b=makeBuilder();
    if(shape==='knitTop'){
      addRingShell(b,[{y:.94,rx:.2,rz:.125},{y:1.03,rx:.205,rz:.13},{y:1.2,rx:.205,rz:.128},{y:1.34,rx:.25,rz:.15},{y:1.42,rx:.235,rz:.135}],16);
      addTubeX(b,-.66,-.2,1.35,0,.082,.102,12);addTubeX(b,.2,.66,1.35,0,.102,.082,12);
    }else if(shape==='pleatedSkirt'){
      addRingShell(b,[{y:.91,rx:.196,rz:.133},{y:.84,rx:.205,rz:.14},{y:.62,rx:.30,rz:.19},{y:.53,rx:.33,rz:.205}],16,true);
    }else if(shape==='ankleSocks'||shape==='scrunchieSocks'||shape==='kneeSocks'){
      const high=shape==='kneeSocks'?.72:(shape==='scrunchieSocks'?.40:.27);
      for(const x of [-.14,.14]){
        addRingShell(b,[{x,y:.105,rx:.056,rz:.065},{x,y:high,rx:.063,rz:.067},{x,y:high+.015,rx:.066,rz:.069}],10);
        if(shape==='scrunchieSocks')addRingShell(b,[{x,y:high-.025,rx:.066,rz:.071},{x,y:high,rx:.072,rz:.075},{x,y:high+.035,rx:.067,rz:.071}],12,true);
      }
    }else if(shape==='loafers'){
      for(const x of [-.14,.14]){addSphere(b,x,.055,.035,.084,.045,.15,12,6);addSphere(b,x,.021,.04,.087,.018,.153,12,4);}
    }else if(shape==='beret'){
      addHatBrim(b,0,1.86,0,.19,.17,.018,20);addSphere(b,0,1.91,-.01,.185,.072,.16,14,6);addSphere(b,.035,1.955,-.025,.055,.018,.05,10,4);
    }else if(shape==='strawHat'){
      addHatBrim(b,0,1.86,0,.25,.23,.02,24);addRingShell(b,[{y:1.86,rx:.13,rz:.12},{y:1.98,rx:.115,rz:.108},{y:2.00,rx:.11,rz:.105}],14);addRingShell(b,[{y:1.855,rx:.139,rz:.129},{y:1.87,rx:.137,rz:.128}],20);
    }else if(shape==='bun'){
      addSphere(b,0,1.88,-.035,.17,.16,.14,14,7);addSphere(b,0,1.98,-.16,.102,.09,.095,12,6);addSphere(b,0,1.9,-.16,.117,.022,.11,14,4);
    }else if(shape==='ponytail'){
      addSphere(b,0,1.88,-.025,.168,.15,.14,14,7);addTubeX(b,-.015,.015,1.78,-.11,.095,.06,10);addRingShell(b,[{x:0,y:1.78,z:-.11,rx:.095,rz:.09},{x:0,y:1.62,z:-.15,rx:.076,rz:.075},{x:0,y:1.43,z:-.2,rx:.045,rz:.05}],10);
    }else if(shape==='twinTails'){
      addSphere(b,0,1.88,-.025,.168,.15,.14,14,7);
      for(const x of [-.15,.15])addRingShell(b,[{x,y:1.78,z:-.025,rx:.075,rz:.075},{x:x*1.25,y:1.62,z:-.06,rx:.064,rz:.06},{x:x*1.42,y:1.39,z:-.1,rx:.035,rz:.04}],10);
    }else if(shape==='sakuraPin'){
      const cx=.115,cy=1.88,cz=.12;for(let p=0;p<5;p++){const a=p*2*Math.PI/5;addSphere(b,cx+Math.cos(a)*.035,cy+Math.sin(a)*.034,cz,.035,.027,.018,8,4)}addSphere(b,cx,cy,cz+.018,.017,.017,.015,8,4);
    }
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(b.p,3));geo.setIndex(b.i);
    return geo;
  }
  function buildMesh(T,item,skeleton,parent){
    const b=makeBuilder();
    // Geometry helper routines work in the character's bind-pose coordinate frame.
    const geo=geometryFor(T,item.shape);
    const names=skeleton.bones.map(x=>x.name),skinIndices=[],skinWeightsArray=[];
    const pos=geo.attributes.position;
    for(let i=0;i<pos.count;i++){
      const [x,y,z]=[pos.getX(i),pos.getY(i),pos.getZ(i)];
      const pairs=skinWeights(item.slot,x,y,z);let total=pairs.reduce((n,p)=>n+p[1],0);
      for(let j=0;j<4;j++){const pair=pairs[j];skinIndices.push(pair?Math.max(0,names.indexOf(pair[0])):0);skinWeightsArray.push(pair?pair[1]/total:0)}
    }
    geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(skinIndices,4));geo.setAttribute('skinWeight',new T.Float32BufferAttribute(skinWeightsArray,4));geo.computeVertexNormals();geo.computeBoundingBox();geo.computeBoundingSphere();
    const material=new T.MeshStandardMaterial({color:item.color||'#d89eb0',roughness:.85,metalness:0,flatShading:true,side:T.DoubleSide});
    const mesh=new T.SkinnedMesh(geo,material);mesh.name='Procedural_'+item.id;mesh.frustumCulled=false;mesh.bind(skeleton,new T.Matrix4());mesh.userData.catalogId=item.id;mesh.userData.catalogSlot=item.slot;parent.add(mesh);return mesh;
  }
  function create(T,catalog,skeleton,parent){
    const result={};
    for(const slot of Object.keys(catalog))for(const item of catalog[slot])if(item.kind==='procedural'&&item.shape){result[item.id]=buildMesh(T,item,skeleton,parent);result[item.id].visible=false;}
    return result;
  }
  global.DollStudioTailor={create};
})(window);
