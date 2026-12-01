(function (global) {
  'use strict';
  const labels={hat:'帽子',hair:'发型',eyes:'瞳色',top:'上衣',bottom:'下装',dress:'连衣裙',shoes:'鞋子',socks:'袜子',accessory:'饰品'};
  const generated = [
    {id:'hat_beret',slot:'hat',name:'樱桃贝雷帽',kind:'procedural',shape:'beret',color:'#b65f70',icon:'◒'},
    {id:'hat_straw',slot:'hat',name:'奶油草帽',kind:'procedural',shape:'strawHat',color:'#d8b76f',icon:'◉'},
    {id:'hair_twintails',slot:'hair',name:'双马尾',kind:'procedural',shape:'twinTails',color:'#49312f',icon:'⌁'},
    {id:'hair_bun',slot:'hair',name:'丸子头',kind:'procedural',shape:'bun',color:'#573b35',icon:'◉'},
    {id:'hair_ponytail',slot:'hair',name:'高马尾',kind:'procedural',shape:'ponytail',color:'#67473c',icon:'⌁'},
    {id:'eye_amber',slot:'eyes',name:'琥珀棕',kind:'eyes',texture:'eye_amber.png',color:'#c88b3f',icon:'●'},
    {id:'eye_sakura',slot:'eyes',name:'樱花粉',kind:'eyes',texture:'eye_sakura.png',color:'#db86a6',icon:'●'},
    {id:'eye_ice',slot:'eyes',name:'冰晶蓝',kind:'eyes',texture:'eye_ice.png',color:'#4a9bd2',icon:'●'},
    {id:'eye_moss',slot:'eyes',name:'苔藓绿',kind:'eyes',texture:'eye_moss.png',color:'#5e9b6f',icon:'●'},
    {id:'eye_violet',slot:'eyes',name:'紫晶色',kind:'eyes',texture:'eye_violet.png',color:'#9b72be',icon:'●'},
    {id:'eye_ink',slot:'eyes',name:'墨黑色',kind:'eyes',texture:'eye_ink.png',color:'#41394d',icon:'●'},
    {id:'top_knit_cream',slot:'top',name:'奶油针织衫',kind:'procedural',shape:'knitTop',color:'#f0d8ca',icon:'♧'},
    {id:'bottom_pleated_pink',slot:'bottom',name:'樱花百褶裙',kind:'procedural',shape:'pleatedSkirt',color:'#df9db7',icon:'✿'},
    {id:'shoes_loafers_black',slot:'shoes',name:'黑色乐福鞋',kind:'procedural',shape:'loafers',color:'#453844',icon:'◡'},
    {id:'socks_ankle_white',slot:'socks',name:'白色短袜',kind:'procedural',shape:'ankleSocks',color:'#fff7ee',icon:'▤'},
    {id:'socks_knee_black',slot:'socks',name:'黑色过膝袜',kind:'procedural',shape:'kneeSocks',color:'#494052',icon:'▤'},
    {id:'socks_scrunchie',slot:'socks',name:'奶油堆堆袜',kind:'procedural',shape:'scrunchieSocks',color:'#e4c8b4',icon:'▤'},
    {id:'sakura_hairpin',slot:'accessory',name:'樱花发夹',kind:'procedural',shape:'sakuraPin',color:'#ed9db5',icon:'✿',conflictsWith:['hat']}
  ];
  function sourceMeshItem(item) { return {...item,kind:'mesh',meshName:item.mesh,source:'mother-female-outfit-pack'}; }
  async function load() {
    const map=await fetch('assets/character/wardrobe-map.json').then(r=>{if(!r.ok)throw new Error('衣柜目录加载失败');return r.json()});
    const catalog={hat:[],hair:[],eyes:[],top:[],bottom:[],dress:[],shoes:[],socks:[],accessory:[]};
    map.items.forEach(item=>catalog[item.slot].push(sourceMeshItem({...item,mesh:item.mesh,color:item.color||sourceColor(item.id),icon:sourceIcon(item.slot)})));
    map.hair.forEach((item,index)=>catalog.hair.push({...item,id:item.id,slot:'hair',name:item.name,kind:'mesh',meshName:item.mesh,color:['#563d36','#6a483c','#59423d'][index],icon:'⌁'}));
    map.accessories.forEach(item=>catalog.accessory.push({...item,kind:'mesh',meshPrefix:item.meshPrefix,color:sourceColor(item.id),icon:sourceIcon('accessory')}));
    generated.forEach(item=>catalog[item.slot].push({...item}));
    catalog.hat.find(x=>x.id==='hat_witch').hairMode='replace';
    catalog.hat.find(x=>x.id==='hat_santa').hairMode='over';
    const longPants=new Set(['bottom_tracksuit_blue','bottom_santa_skirt']);
    catalog.bottom.forEach(item=>{item.coversSocks=longPants.has(item.id)});
    const ids=new Set();
    for(const slot of Object.keys(catalog))for(const item of catalog[slot]){
      if(ids.has(item.id))throw new Error('重复衣物编号：'+item.id);
      ids.add(item.id);item.slot=slot;item.label=labels[slot];item.color=item.color||sourceColor(item.id);
    }
    const counts=Object.fromEntries(Object.entries(catalog).map(([k,v])=>[k,v.length]));
    return {catalog,map,counts,total:Object.values(counts).reduce((a,b)=>a+b,0)};
  }
  function sourceColor(id){
    if(/santa|noel/.test(id))return '#cf6f78';if(/witch/.test(id))return '#675178';if(/floral|sun|rose|peach|apron|casual/.test(id))return '#d99aab';if(/blue|soccer|tracksuit/.test(id))return '#799abd';if(/shoes|boots|sneaker/.test(id))return '#8b726d';if(/socks/.test(id))return '#e8d8cb';if(/glasses|watch/.test(id))return '#b78b78';return '#a88a99';
  }
  function sourceIcon(slot){return {hat:'◒',hair:'⌁',top:'♧',bottom:'✿',dress:'♢',shoes:'◡',socks:'▤',accessory:'✧'}[slot]||'✳'}
  global.DollStudioCatalog={load,generated,labels};
})(window);
