(function(global){
  'use strict';
  function create(T,scene,world){
    const g=new T.Group();g.name='SakuraStationIsland';scene.add(g);
    world.island(g,{side:'#b89ba4',top:'#e7d5dc',rim:'#f5bfd0'});
    const rail=world.mat(T,'#53636c'),wood=world.mat(T,'#ba927f'),glass=world.mat(T,'#c9e7ed',{transparent:true,opacity:.48,roughness:.25,side:T.DoubleSide}),cream=world.mat(T,'#f7eee8'),pink=world.mat(T,'#e9a2b7'),deep=world.mat(T,'#a96782'),leaf=world.mat(T,'#816d83');
    // Raised platform and twin rails guide the eye into the miniature scene.
    world.box(g,'StationPlatform',[8.1,.18,2.25],[0,.08,-2.0],'#d8c8d0');
    world.box(g,'PlatformEdge',[8.25,.12,.16],[0,.05,-.82],'#a88c96');
    for(const x of [-.62,.62]){
      world.box(g,'RailSleeperRow',[8,.075,.13],[0,.20,-2.45+(x>0?.42:0)],'#9b847e');
      world.box(g,'RailLine',[8,.095,.075],[0,.29,-2.45+(x>0?.42:0)],'#5b6267');
    }
    for(let i=0;i<12;i++)world.box(g,'RailSleeper'+i,[.11,.06,1.3],[-3.7+i*.67,.20,-2.24],'#b7968c');
    // A pastel pink two-car streetcar built from rounded blocks and instanced wheels.
    const tram=new T.Group();tram.name='SakuraTram';g.add(tram);tram.position.set(.15,.32,-1.75);
    world.box(tram,'TramLower',[4.8,.47,1.25],[0,.38,0],'#d98da5');
    world.box(tram,'TramBody',[4.8,.95,1.25],[0,1.02,0],'#f4dce3');
    world.box(tram,'TramRoof',[4.95,.16,1.35],[0,1.57,0],'#e6a8ba');
    world.box(tram,'TramFront',[.18,.83,1.27],[2.38,1.04,0],'#d98da5');
    for(let i=0;i<5;i++){
      const x=-1.8+i*.9;
      world.box(tram,'TramWindowFrame'+i,[.73,.58,.08],[x,1.15,.65],'#82999a');
      world.box(tram,'TramWindow'+i,[.63,.48,.025],[x,1.16,.705],'#c9e7ed');
      world.box(tram,'TramWindowRear'+i,[.73,.58,.08],[x,1.15,-.65],'#82999a');
    }
    world.box(tram,'TramDoorFrame',[.62,.78,.09],[-.42,1.0,.68],'#7d9394');
    world.box(tram,'TramDoorGlass',[.49,.62,.03],[-.42,1.02,.735],'#c9e7ed');
    world.box(tram,'TramDestination',[1.05,.23,.05],[1.57,1.4,.72],'#f2c875');
    const wheelGeo=new T.CylinderGeometry(.22,.22,.16,12),wheelMat=world.mat(T,'#4e4a50');
    for(const x of [-1.62,1.62])for(const z of [-.59,.59]){const w=new T.Mesh(wheelGeo,wheelMat);w.rotation.x=Math.PI/2;w.position.set(x,.24,z);w.castShadow=true;tram.add(w);world.torus(tram,'WheelHub',.09,.025,[x,.24,z+(z>0?.09:-.09)],'#d8c18d',12);}
    world.box(g,'ShelterFloor',[2.25,.12,.98],[-2.2,.16,-1.85],'#eee3df');
    // Glass waiting pavilion with low-poly frame and bench.
    for(const x of [-3.15,-1.25])for(const z of [-2.22,-1.45])world.box(g,'ShelterPost',[.08,2.0,.08],[x,1.1,z],'#a3b6b5');
    for(const z of [-2.22,-1.45])world.box(g,'ShelterBeam',[2.0,.08,.08],[-2.2,2.05,z],'#a3b6b5');
    for(const x of [-3.15,-2.2,-1.25])world.box(g,'ShelterGlassPanel',[.86,1.72,.035],[x,1.14,-2.215],'#d3e8e9');
    world.box(g,'ShelterRoof',[2.25,.11,1.05],[-2.2,2.12,-1.83],'#e6eef0');
    world.box(g,'StationBenchSeat',[1.35,.12,.35],[-2.2,.62,-1.68],'#ad7b82');
    world.box(g,'StationBenchBack',[1.35,.55,.11],[-2.2,.94,-1.86],'#c48d98');
    for(const x of [-2.72,-1.68])world.box(g,'BenchLeg',[.08,.56,.08],[x,.34,-1.68],'#78656b');
    world.sign(g,'StationSign',['樱花町站','SAKURA STATION · 230812052 丁坤玲'],[-2.2,2.5,-2.28],[2.1,.42],{bg:'#718b8a',trim:'#ecd0c3',color:'#fff8ed'});
    // Three low-poly sakura canopies. Flower clusters are instanced for headset cost.
    const trees=[[-3.85,0.05,-.25],[-2.5,0.0,-3.35],[3.7,0.0,-3.25],[4.1,0,.15]];
    for(let i=0;i<trees.length;i++){
      const [x,_,z]=trees[i];world.cylinder(g,'SakuraTrunk',.16,.24,2.35,[x,1.18,z],'#735d5b',7);
      for(let b=0;b<4;b++){
        const a=b*Math.PI/2+.4,branch=world.cylinder(g,'SakuraBranch',.075,.11,1.0,[x+Math.cos(a)*.28,2.08,z+Math.sin(a)*.28],'#806663',6);
        branch.rotation.z=-Math.cos(a)*.64;branch.rotation.x=Math.sin(a)*.64;
      }
      for(let c=0;c<7;c++){
        const a=c*2.4+i,rx=.45+(c%3)*.12,ry=.30+(c%2)*.1,rz=.42+(c%4)*.08;
        world.sphere(g,'SakuraCrown'+i+'-'+c,.44,[x+Math.cos(a)*rx,2.55+(c%3)*.16,z+Math.sin(a)*rz],['#f1cada','#f4dce8','#e8b5ce'][c%3],7);
      }
    }
    // Ambient petals animate within the island; all instances share one draw call.
    const petals=new T.InstancedMesh(new T.IcosahedronGeometry(.035,0),world.mat(T,'#f8d8e5',{transparent:true,opacity:.88}),180);
    petals.name='FallingSakuraPetals';petals.castShadow=false;petals.receiveShadow=false;const dummy=new T.Object3D(),seed=[];
    for(let i=0;i<180;i++){const x=((i*73)%997)/997*8-4,z=((i*191)%991)/991*7-3.5,y=((i*317)%983)/983*3+.25;seed.push({x,y,z,phase:i*.31,speed:.35+(i%7)*.06});dummy.position.set(x,y,z);dummy.rotation.set(i*.2,i*.37,i*.13);dummy.scale.set(.7+(i%3)*.2,1,.35);dummy.updateMatrix();petals.setMatrixAt(i,dummy.matrix)}
    petals.userData.animate=(time)=>{for(let i=0;i<seed.length;i++){const p=seed[i];dummy.position.set(p.x+Math.sin(time*.001+p.phase)*.16,((p.y-time*.001*p.speed)%3.3+3.3)%3.3+.15,p.z+Math.cos(time*.0007+p.phase)*.13);dummy.rotation.set(p.phase+time*.0005,p.phase*.6,p.phase+time*.0008);dummy.scale.set(.7+(i%3)*.2,1,.35);dummy.updateMatrix();petals.setMatrixAt(i,dummy.matrix)}petals.instanceMatrix.needsUpdate=true};g.add(petals);
    // Lamps and flower boxes line the station platform.
    for(const x of [-3.9,3.9]){
      world.box(g,'StationLampPost',[.08,2.15,.08],[x,1.08,-.6],'#748484');
      world.mesh(g,new T.ConeGeometry(.26,.2,8),world.mat(T,'#e5c991'),'StationLampCap',[x,2.23,-.6]);
      world.mesh(g,new T.IcosahedronGeometry(.15,0),world.mat(T,'#ffe8b4'),'StationLampGlow',[x,2.04,-.6]);
    }
    const props={wardrobe:[1.55,1.15,.45],poseBook:[-3.55,1.05,.45],ticket:[3.55,1.08,-.45],camera:[-1.75,.85,.8],photoWall:[-3.75,1.15,-.15]};
    const merged=world.mergeStatic(g);return {group:g,props,animated:[petals],merged};
  }
  global.DollSceneStation={create};
})(window);
