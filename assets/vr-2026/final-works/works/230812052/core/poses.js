(function(global){
  'use strict';
  // 图1前四个姿势：欢迎光临、就是你、高举挥手、俏皮抬腿。
  // 目标点为角色局部坐标（+Y 向上，+Z 向前，+X 向右，单位米）；
  // 后五个姿势不进入本版目录，但 rig.js 的 IK 求解仍可扩展。
  const poses=[
    {id:'P01',name:'欢迎光临',scene:'咖啡馆',handL:[-.55,1.20,.30],handR:[.55,1.20,.30],footL:[-.11,.06,.02],footR:[.11,.06,.02],poleL:[-.55,1.16,0],poleR:[.55,1.16,0]},
    {id:'P02',name:'就是你',scene:'咖啡馆',chestYaw:-10,headYaw:-8,handL:[-.28,1.02,.06],handR:[.15,1.38,.52],footL:[-.16,.06,.02],footR:[.16,.06,.02],poleL:[-.42,.98,0],poleR:[.30,1.15,.12],handTiltR:.25},
    {id:'P03',name:'高举挥手',scene:'咖啡馆',headTilt:8,handL:[-.34,1.98,.12],handR:[.42,1.12,.08],footL:[-.10,.06,.02],footR:[.10,.06,.02],poleL:[-.48,1.8,0],poleR:[.45,1.05,0]},
    {id:'P04',name:'俏皮抬腿',scene:'车站',pelvisLean:.04,chestYaw:12,headTilt:-6,handL:[-.26,1.64,.20],handR:[.34,1.12,.10],footL:[-.10,.06,.02],footR:[.16,.26,-.28],poleL:[-.42,1.50,.1],poleR:[.48,1.02,0],handTiltL:.5}
  ];
  // P05 是用户在 pose-lab.html 里自己摆、2026-11-21 导出的招手姿势。
  // 它不是 IK 目标点，而是 22 根骨骼的局部四元数/位置；由 rig.js 直接套用。
  if(global.DollStudioCustomPose?.bones){
    poses.push({id:'P05',name:'招手（自定义）',scene:'咖啡馆',source:'pose-lab',baked:global.DollStudioCustomPose});
  }
  global.DollStudioPoses={poses,get(id){return poses.find(p=>p.id===id)||null}};
})(window);
