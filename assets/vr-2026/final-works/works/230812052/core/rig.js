(function(global){
  'use strict';
  function create(T,avatar,scene){
    const model=avatar.model,skeleton=avatar.skeleton,bones=Object.fromEntries(skeleton.bones.map(b=>[b.name,b]));
    const rest={};skeleton.bones.forEach(b=>{rest[b.name]={q:b.quaternion.clone(),p:b.position.clone(),mode:b.rotation.order}});
    const DEG=Math.PI/180,clock=new T.Clock();let active='idle',transition=null,elapsed=0,bakedBlend=null;
    function localPoint(xyz){return new T.Vector3(xyz[0],xyz[1],xyz[2])}
    function snapConfig(id){
      if(id==='idle')return {id:'idle',handL:[-.46,1.08,.08],handR:[.46,1.08,.08],footL:[-.14,.05,0],footR:[.14,.05,0],poleL:[-.45,1.0,0],poleR:[.45,1.0,0]};
      const pose=global.DollStudioPoses.get(id);return pose?JSON.parse(JSON.stringify(pose)):null;
    }
    function blendConfig(a,b,t){
      const out={...b};for(const key of ['handL','handR','footL','footR','poleL','poleR']){
        if(a[key]&&b[key])out[key]=a[key].map((v,i)=>v+(b[key][i]-v)*t);
      }
      for(const key of ['pelvisLean','chestYaw','chestPitch','headYaw','headTilt','rootYaw','handTiltL','handTiltR'])out[key]=(a[key]||0)+((b[key]||0)-(a[key]||0))*t;
      return out;
    }
    function currentConfig(){return snapConfig(active)||snapConfig('idle')}
    function snapshotBones(){return skeleton.bones.map(b=>({q:b.quaternion.clone(),p:b.position.clone()}))}
    function restoreBones(snapshot){
      skeleton.bones.forEach((b,i)=>{if(!snapshot[i])return;b.quaternion.copy(snapshot[i].q);b.position.copy(snapshot[i].p)});
      scene.updateMatrixWorld(true);
    }
    // P05 comes from pose-lab.html as raw local quaternions/positions, not IK targets.
    function applyBaked(baked,blend=1,from=null){
      resetBones();model.rotation.y=0;
      skeleton.bones.forEach((b,i)=>{
        const data=baked?.bones?.[b.name];if(!data)return;
        const tq=new T.Quaternion().fromArray(data.q);
        if(from&&from[i]){
          b.quaternion.copy(from[i].q).slerp(tq,blend);
          if(data.p)b.position.copy(from[i].p).lerp(new T.Vector3().fromArray(data.p),blend);
        }else{
          b.quaternion.copy(tq);
          if(data.p)b.position.fromArray(data.p);
        }
      });
      scene.updateMatrixWorld(true);
    }
    function setPose(id,{immediate=false}={}){
      if(id!=='idle'&&!global.DollStudioPoses.get(id))return false;
      const to=snapConfig(id);if(!to)return false;
      const fromSnapshot=snapshotBones();
      const currentIsBaked=!!currentConfig()?.baked;
      if(to.baked||currentIsBaked){
        let targetSnapshot,targetBaked=null;
        if(to.baked){targetBaked=to.baked;applyBaked(targetBaked,1);targetSnapshot=snapshotBones()}
        else{apply(to,0);targetSnapshot=snapshotBones()}
        active=id;transition=null;
        if(immediate){if(targetBaked)applyBaked(targetBaked,1);else apply(to,0);return true}
        restoreBones(fromSnapshot);
        bakedBlend={from:fromSnapshot,to:targetSnapshot,elapsed:0,duration:.38,targetBaked:!!targetBaked};
        return true;
      }
      const from=transition?blendConfig(transition.from,transition.to,Math.min(1,transition.elapsed/transition.duration)):currentConfig();
      active=id;transition={from,to,elapsed:0,duration:immediate?0:.4};
      if(immediate)apply(to,0);
      return true;
    }
    function toWorld(coords){return model.localToWorld(localPoint(coords))}
    function setLocalRotation(name,rot){const b=bones[name];if(!b)return;const delta=new T.Quaternion().setFromEuler(new T.Euler((rot.pitch||0)*DEG,(rot.yaw||0)*DEG,(rot.roll||0)*DEG,'XYZ'));b.quaternion.copy(rest[name].q).multiply(delta)}
    function resetBones(){
      for(const bone of skeleton.bones){const pose=rest[bone.name];bone.quaternion.copy(pose.q);bone.position.copy(pose.p);bone.rotation.order=pose.mode}
    }
    function aimBone(bone,child,desiredEnd){
      scene.updateMatrixWorld(true);const start=bone.getWorldPosition(new T.Vector3()),mid=child.getWorldPosition(new T.Vector3());
      const current=mid.sub(start);const desired=desiredEnd.clone().sub(start);if(current.lengthSq()<1e-7||desired.lengthSq()<1e-7)return;
      const delta=new T.Quaternion().setFromUnitVectors(current.normalize(),desired.normalize());
      const worldQ=bone.getWorldQuaternion(new T.Quaternion());worldQ.premultiply(delta);
      if(bone.parent){const parentQ=bone.parent.getWorldQuaternion(new T.Quaternion()).invert();bone.quaternion.copy(parentQ.multiply(worldQ))}else bone.quaternion.copy(worldQ);
      scene.updateMatrixWorld(true);
    }
    function solveTwoBone(upperName,lowerName,endName,target,pole){
      const upper=bones[upperName],lower=bones[lowerName],end=bones[endName];if(!upper||!lower||!end)return;
      scene.updateMatrixWorld(true);
      const root=upper.getWorldPosition(new T.Vector3()),mid=lower.getWorldPosition(new T.Vector3()),finish=end.getWorldPosition(new T.Vector3());
      const a=root.distanceTo(mid),b=mid.distanceTo(finish);if(a<.01||b<.01)return;
      const raw=target.clone().sub(root),distance=T.MathUtils.clamp(raw.length(),Math.abs(a-b)+.005,a+b-.005),dir=raw.normalize();
      let perp=pole.clone().sub(root);perp.addScaledVector(dir,-perp.dot(dir));
      if(perp.lengthSq()<1e-5)perp.set(dir.y,-dir.x,.18);perp.normalize();
      const cos=T.MathUtils.clamp((a*a+distance*distance-b*b)/(2*a*distance),-1,1),sin=Math.sqrt(Math.max(0,1-cos*cos));
      const midTarget=root.clone().addScaledVector(dir,a*cos).addScaledVector(perp,a*sin);
      aimBone(upper,lower,midTarget);aimBone(lower,end,target);
    }
    function solveSide(targetHand,targetFoot,poleHand,poleFoot,armSide,legSide,slot){
      // Keep each limb attached to its own chain when a hand or foot crosses the body's center.
      solveTwoBone('UpperArm_'+armSide,'Forearm_'+armSide,'Hand_'+armSide,targetHand,poleHand);
      solveTwoBone('Thigh_'+legSide,'Shin_'+legSide,'Foot_'+legSide,targetFoot,poleFoot);
      const wrist=bones['Hand_'+armSide];if(wrist&&slot){wrist.rotateZ(slot*DEG);scene.updateMatrixWorld(true)}
    }
    function apply(config,time){
      resetBones();model.rotation.y=(config.rootYaw||0)*DEG;
      if(config.pelvisLean)bones.Hips.position.x=rest.Hips.p.x+config.pelvisLean;
      setLocalRotation('Chest',{yaw:config.chestYaw||0,pitch:config.chestPitch||0});
      setLocalRotation('Head',{yaw:config.headYaw||0,roll:config.headTilt||0});
      if(config.id==='idle'){
        const breath=Math.sin(time*.0016),sway=Math.sin(time*.0009);
        bones.Hips.position.y+=.008*breath;setLocalRotation('Chest',{yaw:sway*1.5,pitch:breath*1.2});
      }
      scene.updateMatrixWorld(true);
      const leftHand=toWorld(config.handL),rightHand=toWorld(config.handR),leftFoot=toWorld(config.footL),rightFoot=toWorld(config.footR);
      const leftPole=toWorld(config.poleL),rightPole=toWorld(config.poleR);
      const leftKneePole=config.kneePoleL?toWorld(config.kneePoleL):leftFoot.clone().add(new T.Vector3(.38,.12,0));
      const rightKneePole=config.kneePoleR?toWorld(config.kneePoleR):rightFoot.clone().add(new T.Vector3(-.38,.12,0));
      // Pose data uses anatomical L on negative X and R on positive X in this avatar.
      solveSide(leftHand,leftFoot,leftPole,leftKneePole,'R','R',config.handTiltL);
      solveSide(rightHand,rightFoot,rightPole,rightKneePole,'L','L',config.handTiltR);
    }
    function update(now){
      const time=Number.isFinite(now)?now:performance.now();
      if(bakedBlend){
        bakedBlend.elapsed=Math.min(bakedBlend.duration,bakedBlend.elapsed+Math.min(clock.getDelta(),.05));
        const t=bakedBlend.duration?bakedBlend.elapsed/bakedBlend.duration:1,eased=t*t*(3-2*t);
        skeleton.bones.forEach((b,i)=>{
          const a=bakedBlend.from[i],z=bakedBlend.to[i];if(!a||!z)return;
          b.quaternion.copy(a.q).slerp(z.q,eased);
          b.position.copy(a.p).lerp(z.p,eased);
        });
        scene.updateMatrixWorld(true);
        if(t>=1){const targetBaked=bakedBlend.targetBaked;bakedBlend=null;if(targetBaked)return}
        else return;
      }
      if(currentConfig()?.baked)return;
      let config=currentConfig();
      if(transition){transition.elapsed=Math.min(transition.duration,transition.elapsed+Math.min(clock.getDelta(),.05));const t=transition.duration?transition.elapsed/transition.duration:1;const eased=t*t*(3-2*t);config=blendConfig(transition.from,transition.to,eased);if(t>=1)transition=null;}
      apply(config,time);
    }
    function getState(){return {pose:active,transitioning:!!transition}}
    update(performance.now());
    return {setPose,update,getState,poseList:global.DollStudioPoses.poses};
  }
  global.DollStudioRig={create};
})(window);
