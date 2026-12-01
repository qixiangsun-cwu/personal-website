(function(global){
  'use strict';
  function create(T,scene,world){
    const g=new T.Group();g.name='CafeFloatingIsland';scene.add(g);
    const pal={side:'#b99d99',top:'#e8d8ca',rim:'#f1c9c8'};world.island(g,pal);
    const wood=world.mat(T,'#9a6c54'),cream=world.mat(T,'#f4e6d6'),stone=world.mat(T,'#d5c0a8'),blue=world.mat(T,'#719498'),glass=world.mat(T,'#c8e6e5',{transparent:true,opacity:.72,roughness:.25}),pink=world.mat(T,'#d8909b'),green=world.mat(T,'#72866e'),dark=world.mat(T,'#534c48');
    // French bakery facade, with a blue-green door and broad arched display window.
    world.box(g,'CafeFacade',[6.6,3.35,.28],[0,1.7,-3.25],'#d5c0a8');
    world.box(g,'CafeHeader',[6.8,.22,.42],[0,3.42,-3.20],'#c2a78f');
    world.box(g,'CafeDoorFrame',[1.28,2.55,.2],[1.92,1.32,-3.02],'#536d70');
    world.box(g,'CafeDoor',[1.06,2.32,.09],[1.92,1.32,-2.88],'#7d9a98');
    world.box(g,'DoorGlass',[.72,1.18,.035],[1.92,1.72,-2.82],'#bbd8d2');
    world.box(g,'DoorPanel',[.78,.43,.05],[1.92,.67,-2.82],'#8ca9a4');
    world.sphere(g,'DoorKnob',.045,[2.31,1.04,-2.76],'#d5b981',10);
    // Arch built from a half torus and two pale jambs.
    world.box(g,'WindowBase',[2.30,.12,.22],[-1.85,.52,-3.0],'#f3e3d2');
    world.box(g,'WindowLeft',[.16,1.18,.22],[-2.93,1.1,-3.0],'#536d70');
    world.box(g,'WindowRight',[.16,1.18,.22],[-.77,1.1,-3.0],'#536d70');
    world.box(g,'WindowTop',[2.16,.16,.22],[-1.85,1.62,-3.0],'#536d70');
    world.mesh(g,new T.TorusGeometry(.98,.08,6,20,Math.PI),blue,'WindowArch',[-1.85,1.55,-3.0]);
    world.box(g,'WindowPane',[1.92,.96,.035],[-1.85,1.06,-2.85],'#f6d9b5');
    world.box(g,'WindowSill',[2.46,.14,.3],[-1.85,.48,-2.87],'#f3e3d2');
    world.box(g,'WindowMullionV',[.06,1,.06],[-1.85,1.0,-2.81],'#667a78');
    world.box(g,'WindowMullionH',[1.9,.06,.06],[-1.85,1.03,-2.81],'#667a78');
    world.sign(g,'CafeWoodSign',['小巷面包房','BAKERY · 230812052 丁坤玲'],[0,2.76,-2.99],[2.35,.54],{bg:'#765447',trim:'#d8bb7b',color:'#fff1de'});
    // Striped awning above the service window, with scalloped lower edge.
    world.box(g,'AwningTop',[2.8,.11,.88],[-1.83,2.09,-2.67],'#fff2df');
    for(let i=0;i<8;i++){
      const x=-3.05+i*.35,c=i%2?'#f1e7d8':'#d98e98';
      world.box(g,'AwningStripe'+i,[.35,.07,.78],[x,2.0,-2.63],c,[.08,0,0]);
      world.mesh(g,new T.SphereGeometry(.17,8,5),world.mat(T,c), 'AwningScallop'+i,[x,1.94,-2.28],[0,0,0],[1,.38,.72]);
    }
    // Bread shelves and low-poly pastries at the front window.
    for(let row=0;row<3;row++){
      const y=.72+row*.34;
      world.box(g,'BreadShelf'+row,[2.22,.09,.55],[-1.85,y,-2.48],'#946746');
      for(let j=0;j<6;j++){
        const x=-2.72+j*.35,z=-2.42-(j%2)*.19;
        const loaf=world.mesh(g,new T.IcosahedronGeometry(.12,1),world.mat(T,['#d5a36a','#c88b58','#e3bd82'][j%3]),'Bread'+row+'-'+j,[x,y+.12,z]);loaf.scale.set(1.3,.52,.7);
        if(j%2===0)world.box(g,'PastryCut'+row+'-'+j,[.14,.015,.035],[x,y+.18,z],'#f1d9a8');
      }
    }
    world.box(g,'LowerBreadBench',[2.42,.12,.78],[-1.85,.17,-2.45],'#8e684f');
    // Outdoor terrace, table, chairs and lanterns.
    for(let i=0;i<2;i++){
      const x=.15+i*1.55,z=-.95;
      world.cylinder(g,'TerraceTableTop',.48,.48,.09,[x,.78,z],'#e9d5c0',12);
      world.cylinder(g,'TerraceTableLeg',.08,.12,.72,[x,.4,z],'#846c5c',8);
      for(const side of [-1,1]){
        world.box(g,'TerraceChairSeat',[.46,.08,.43],[x+side*.66,.48,z],'#d59ca2');
        world.box(g,'TerraceChairBack',[.45,.62,.08],[x+side*.66,.79,z-.18],'#d59ca2');
        for(const dx of [-.17,.17])world.box(g,'TerraceChairLeg',[.055,.43,.055],[x+side*.66+dx,.23,z+dx*.4],'#805d50');
      }
      world.cylinder(g,'TeaCup',.08,.07,.12,[x,.89,z],'#fff2df',10);world.torus(g,'CupHandle',.065,.018,[x+.11,.9,z],'#fff2df',12,Math.PI*1.5);
    }
    for(let i=0;i<7;i++){
      const x=-3.75+i*1.25;
      world.box(g,'FlowerBox'+i,[.9,.32,.38],[x,.2,-1.95],'#946e57');
      for(let j=0;j<5;j++){
        const fx=x-.32+j*.16,fy=.52+(j%2)*.09;
        world.cylinder(g,'FlowerStem',.018,.018,fy-.25,[fx,(fy+.25)/2,-1.95],'#72856d',5);
        world.sphere(g,'CafeFlower',.12,[fx,fy,-1.95],['#e79aa9','#f1cf86','#f5eee1'][j%3],8);
      }
    }
    for(const x of [-3.7,3.72]){
      world.box(g,'LanternArm',[.08,.08,.34],[x,2.05,-3.0],'#635a51');
      world.box(g,'LanternBody',[.26,.38,.25],[x,1.78,-2.86],'#d7ad75');
      world.mesh(g,new T.ConeGeometry(.2,.13,6),dark,'LanternCap',[x,2.03,-2.86]);
      world.mesh(g,new T.ConeGeometry(.2,.13,6),dark,'LanternFoot',[x,1.53,-2.86],[Math.PI,0,0]);
      const glow=new T.PointLight(0xffc982,.38,3);glow.name='CafeLanternLight';glow.position.set(x,1.78,-2.62);g.add(glow);
    }
    // Low planters and pathway detailing.
    for(const x of [-4.25,4.25]){
      world.cylinder(g,'PlanterPot',.26,.34,.46,[x,.25,.1],'#a56e61',9);
      world.sphere(g,'PlanterLeaves',.42,[x,.67,.1],'#739074',9);
      for(let k=0;k<5;k++)world.sphere(g,'LeafBloom',.11,[x+Math.cos(k*1.25)*.3,.86+(k%2)*.08,.1+Math.sin(k*1.25)*.24],k%2?'#df99a5':'#f1d188',7);
    }
    const props={wardrobe:[1.5,1.15,.45],poseBook:[-3.55,1.05,.45],ticket:[3.55,1.08,-.45],camera:[-1.75,.85,.8],photoWall:[-3.75,1.15,-.15]};
    const merged=world.mergeStatic(g);return {group:g,props,merged,addPackProps(source){
      const get=name=>{let found=null;source.traverse(o=>{if(!found&&o.name===name)found=o});return found};
      function prop(name,x,z,height,rot=0,lift=0){const original=get(name);if(!original)return null;const item=original.clone(true);item.rotation.y+=rot;g.add(item);g.updateMatrixWorld(true);let bounds=new T.Box3().setFromObject(item),size=bounds.getSize(new T.Vector3());if(size.y>0)item.scale.multiplyScalar(height/size.y);g.updateMatrixWorld(true);bounds=new T.Box3().setFromObject(item);item.position.x=x;item.position.z=z;item.position.y+=lift-bounds.min.y;return item}
      prop('Cafe_Counter',3.35,-2.05,1.05,Math.PI);
      prop('Cafe_BarStool',2.75,-1.05,.72,Math.PI*.2);
      prop('Cafe_CoffeeCup',1.15,-.90,.12,0,.86);
      prop('Cafe_Cup',1.55,-.90,.12,0,.86);
      prop('Cafe_PottedPlant',4.1,-1.35,.5,Math.PI*.2);
      const packMerged=world.mergeStatic(g);return packMerged;
    }};
  }
  global.DollSceneCafe={create};
})(window);
