(function(global){
  'use strict';
  function mat(T,color,opts={}){return new T.MeshStandardMaterial(Object.assign({color,roughness:.85,flatShading:true},opts))}
  function mesh(parent,geo,material,name,pos,rot,scale){const o=new global.THREE.Mesh(geo,material);if(name)o.name=name;if(pos)o.position.set(pos[0],pos[1],pos[2]);if(rot)o.rotation.set(rot[0],rot[1],rot[2]);if(scale)o.scale.set(scale[0],scale[1],scale[2]);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o}
  function box(parent,name,size,pos,color,rot=[0,0,0],opts={}){return mesh(parent,new global.THREE.BoxGeometry(size[0],size[1],size[2]),mat(global.THREE,color,opts),name,pos,rot)}
  function cylinder(parent,name,rt,rb,height,pos,color,segments=12,opts={}){return mesh(parent,new global.THREE.CylinderGeometry(rt,rb,height,segments),mat(global.THREE,color,opts),name,pos)}
  function sphere(parent,name,r,pos,color,segments=12,opts={}){return mesh(parent,new global.THREE.IcosahedronGeometry(r,1),mat(global.THREE,color,opts),name,pos,null,[1,1,1])}
  function torus(parent,name,r,tube,pos,color,segments=32,arc=Math.PI*2){return mesh(parent,new global.THREE.TorusGeometry(r,tube,8,segments,arc),mat(global.THREE,color,{side:global.THREE.DoubleSide}),name,pos)}
  function textTexture(T,lines,opts={}){
    const c=document.createElement('canvas');c.width=1024;c.height=384;const x=c.getContext('2d');x.fillStyle=opts.bg||'#6b5147';x.fillRect(0,0,c.width,c.height);x.fillStyle=opts.trim||'#d8bb7b';x.fillRect(15,15,c.width-30,c.height-30);x.fillStyle=opts.bg||'#6b5147';x.fillRect(26,26,c.width-52,c.height-52);x.textAlign='center';x.textBaseline='middle';x.fillStyle=opts.color||'#fff4df';x.font='bold 88px Georgia, "Microsoft YaHei", serif';x.fillText(lines[0]||'',512,144);x.font='34px Georgia, "Microsoft YaHei", serif';x.fillText(lines[1]||'',512,245);const tex=new T.CanvasTexture(c);tex.encoding=T.sRGBEncoding;return tex;
  }
  function sign(parent,name,lines,pos,size,opts={}){const T=global.THREE;const tex=textTexture(T,lines,opts);const material=new T.MeshBasicMaterial({map:tex,side:T.DoubleSide,toneMapped:false});return mesh(parent,new T.PlaneGeometry(size[0],size[1]),material,name,pos,opts.rot||[0,0,0])}
  function island(parent,colors){const T=global.THREE;const base=mesh(parent,new T.CylinderGeometry(5.1,4.65,.58,12,1),mat(T,colors.side), 'FloatingIslandBase',[0,-.30,0],null,[1,1,.79]);base.receiveShadow=true;const top=mesh(parent,new T.CylinderGeometry(4.95,4.95,.12,12),mat(T,colors.top), 'IslandTop',[0,-.06,0],null,[1,1,.79]);top.receiveShadow=true;const rim=torus(parent,'IslandRim',4.86,.06,[0,.005,0],colors.rim,32);rim.rotation.x=Math.PI/2;rim.scale.z=.79;return {base,top,rim}}
  function mergeStatic(root){
    const T=global.THREE,groups=new Map(),keep=[];root.updateMatrixWorld(true);const rootInv=root.matrixWorld.clone().invert();
    function materialKey(m,g){const c=m.color?m.color.getHexString():'ffffff',e=m.emissive?m.emissive.getHexString():'000000',attrs=Object.keys(g.attributes).sort().map(k=>k+':'+g.attributes[k].itemSize).join(',');return [m.type,c,e,m.roughness,m.metalness,m.opacity,m.transparent,m.side,m.flatShading,m.map&&m.map.uuid,attrs].join('|')}
    root.traverse(o=>{if(o===root||!o.isMesh||o.isSkinnedMesh||o.isInstancedMesh||o.userData.keepSeparate)return;const mats=Array.isArray(o.material)?o.material:[o.material];if(mats.length!==1||!mats[0]){keep.push(o);return}const m=mats[0];if(m.map&&o.geometry.attributes.uv===undefined){keep.push(o);return}const key=materialKey(m,o.geometry);if(!groups.has(key))groups.set(key,{material:m,geometries:[],objects:[]});const g=o.geometry.clone();g.applyMatrix4(rootInv.clone().multiply(o.matrixWorld));if(!g.attributes.normal)g.computeVertexNormals();groups.get(key).geometries.push(g);groups.get(key).objects.push(o)});
    let meshes=0;
    for(const pack of groups.values()){
      const attrs=Object.keys(pack.geometries[0].attributes),merged=new T.BufferGeometry(),arrays={};for(const name of attrs){const attr=pack.geometries[0].attributes[name];arrays[name]={itemSize:attr.itemSize,normalized:attr.normalized,values:[]}}
      const indices=[];let offset=0;
      for(const g of pack.geometries){for(const name of attrs){const a=g.attributes[name],dst=arrays[name];if(a&&a.itemSize===dst.itemSize){for(let i=0;i<a.array.length;i++)dst.values.push(a.array[i])}}if(g.index){for(const ix of g.index.array)indices.push(ix+offset)}else for(let i=0;i<g.attributes.position.count;i++)indices.push(i+offset);offset+=g.attributes.position.count}
      for(const [name,a] of Object.entries(arrays)){const exemplar=pack.geometries[0].attributes[name],ArrayType=exemplar.array.constructor;merged.setAttribute(name,new T.BufferAttribute(new ArrayType(a.values),a.itemSize,a.normalized))}merged.setIndex(indices);merged.computeBoundingBox();merged.computeBoundingSphere();const out=new T.Mesh(merged,pack.material);out.name='StaticMerged_'+meshes++;out.castShadow=true;out.receiveShadow=true;root.add(out);pack.objects.forEach(o=>{if(o.parent)o.parent.remove(o)});pack.geometries.forEach(g=>g.dispose());
    }
    return {mergedGroups:meshes,separate:keep.length};
  }
  global.DollWorld={mat,mesh,box,cylinder,sphere,torus,sign,island,mergeStatic};
})(window);
