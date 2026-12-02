#!/usr/bin/env node
/**
 * C6.5 archery source baker: the owner-supplied "Standing Draw Arrow" FBX
 * (65-bone humanoid rig, Y-up, centimetres) retargeted onto the SAME
 * semantic 49-joint rig with the SAME world-delta retarget and MakeHuman FK
 * as the Kevin bakes (scripts/bake-c64-kevin.mjs). No second skeleton or
 * animation engine, no per-clip correction.
 *
 * node scripts/bake-c65-archery-source.mjs --write   (CI: c65-archery-bake)
 * node scripts/bake-c65-archery-source.mjs           (verify committed bake)
 *
 * The clip plays once over the whole body: no pelvis translation track; the
 * hip path is the reference-only rootTrajectory, as for the Kevin actions.
 * Markers from the source draw hand: "grab" when it is furthest behind the
 * chest before it rises overhead (fingers at the quiver), "nock" when it is
 * nearest the bow hand afterwards (arrow on the string). The clip ends at
 * full draw, where Bow · release starts.
 */
import * as THREE from "three";
import {FBXLoader} from "three/addons/loaders/FBXLoader.js";
import {createServer} from "vite";
import {createHash} from "node:crypto";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {deriveVisualPelvisOffsets} from "./lib/kevin-visual-pelvis-offsets.mjs";
import {measureKevinSourceTargetResiduals} from "./lib/kevin-source-target-residuals.mjs";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const sha=buffer=>createHash("sha256").update(buffer).digest("hex");
const write=process.argv.includes("--write");
const destination=resolve(root,"assets/animations/library/archery-actions");
const REVISION="archery-source-actions-v1";
const round6=v=>Math.round(v*1e6)/1e6;
const pos=o=>o.getWorldPosition(new THREE.Vector3()).toArray();
const quat=o=>o.getWorldQuaternion(new THREE.Quaternion()).normalize().toArray();

const catalog=JSON.parse(await readFile(resolve(root,
  "assets/animations/sources/mixamo-archery-references-v1.json"),"utf8"));
if(catalog.schemaVersion!==1||catalog.exposedToBrowser!==false||
  catalog.kind!=="licensed-source-reference"||!Array.isArray(catalog.clips)||catalog.clips.length!==1)
  throw Error("Unexpected archery source catalog");

const server=await createServer({root,appType:"custom",
  server:{middlewareMode:true},configFile:false,logLevel:"error"});
try{
  const {createAnatomyPreset}=await server.ssrLoadModule("/packages/character-core/src/presets.ts");
  const {canonicalRigIdentity,serializeAnimationClip,parseAnimationClip}=
    await server.ssrLoadModule("/packages/character-core/src/animation.ts");
  const {createRetargetProfile,retargetWorldPose}=
    await server.ssrLoadModule("/packages/character-core/src/retargeting.ts");
  const {createHumanRestDescriptor}=
    await server.ssrLoadModule("/packages/character-core/src/retarget-human-frames.ts");
  const {mapMixamoHumanoidJoints,validateMixamoRestLaterality,mixamoBoneName}=
    await server.ssrLoadModule("/apps/web/src/characters/animation/MixamoHumanoidSkeletonAdapter.ts");
  const {parseAnatomicalOBJ,bindTemplateToSemanticRig}=
    await server.ssrLoadModule("/apps/web/src/characters/geometry/AnatomicalTemplate.ts");
  const {AnatomicalFK}=await server.ssrLoadModule("/apps/web/src/characters/geometry/AnatomicalFK.ts");

  const graph=createAnatomyPreset({archetype:"human"});
  const rig=canonicalRigIdentity(graph);
  const [objBytes,rigBytes,weightsBytes]=await Promise.all([
    readFile(resolve(root,"apps/web/public/anatomy/makehuman-base.obj")),
    readFile(resolve(root,"apps/web/public/anatomy/makehuman-default.mhskel")),
    readFile(resolve(root,"apps/web/public/anatomy/makehuman-default_weights.mhw")),
  ]);
  const template=parseAnatomicalOBJ(objBytes.toString("utf8"),{includeGroups:["body"]});
  const human=bindTemplateToSemanticRig(template,{rig:JSON.parse(rigBytes),weights:JSON.parse(weightsBytes)});
  const spike=human.spike;
  const calibrationSha256=sha(Buffer.concat([objBytes,rigBytes,weightsBytes]));
  spike.character.root.updateMatrixWorld(true);
  const targetRig=createHumanRestDescriptor(graph,calibrationSha256,graph.joints.map(j=>({
    targetJointId:j.id,nodeId:j.id,
    worldPosition:pos(spike.bones.get(j.id)),worldRotation:quat(spike.bones.get(j.id)),
  })));
  const fk=new AnatomicalFK(graph,spike.bones,{jawTipWorldRest:human.jawTipWorldRest,
    forearmSkinBones:spike.forearmSkinBones,shoulderSkinBones:spike.shoulderSkinBones});
  const files={},entries=[];
  try{
    for(const info of catalog.clips){
      if(!/^[a-z0-9-]+$/.test(info.id)||!info.sourceFile.startsWith("assets/animations/sources/")||
        info.sourceFile.includes(".."))throw Error("Invalid archery source entry");
      const bytes=await readFile(resolve(root,info.sourceFile));
      if(sha(bytes)!==info.sourceSha256||bytes.byteLength!==info.sourceBytes)
        throw Error("Archery source hash mismatch: "+info.id);
      const version=bytes.readUInt32LE(23);
      if(version!==7700)throw Error("Unexpected source FBX version "+version);
      const scene=new FBXLoader().parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),"");
      if(scene.scale.distanceTo(new THREE.Vector3(1,1,1))>1e-8||scene.quaternion.angleTo(new THREE.Quaternion())>1e-8)
        throw Error("Unexpected FBXLoader scene transform");
      scene.scale.setScalar(.01); // centimetres → C1 metres; already Y-up, +Z forward
      scene.updateMatrixWorld(true);
      // The loader can build the rig twice (one copy per skinned mesh). The
      // animation binds to the first node of each name in traversal order,
      // so keep that one; a later copy must sit at the same rest place.
      const byName=new Map();
      let duplicates=0;
      scene.traverse(o=>{
        if(!o.isBone)return;
        const name=mixamoBoneName(o.userData?.originalName||o.name);
        const first=byName.get(name);
        if(first){
          duplicates++;
          if(first.getWorldPosition(new THREE.Vector3()).distanceTo(o.getWorldPosition(new THREE.Vector3()))>1e-4)
            throw Error("Differing duplicate source bone "+name);
          return;
        }
        byName.set(name,o);
      });
      console.log("::notice title=Archery source rig::"+byName.size+" bones, "+duplicates+" duplicate copies ignored");
      const animation=scene.animations.find(a=>a.name===info.take)??
        (scene.animations.length===1?scene.animations[0]:undefined);
      if(!animation||!(animation.duration>0))
        throw Error("No '"+info.take+"' take in "+info.id+": "+scene.animations.map(a=>a.name).join(","));
      const rest=[...byName].map(([name,bone])=>({name,position:pos(bone),rotation:quat(bone)}))
        .sort((a,b)=>a.name.localeCompare(b.name));
      validateMixamoRestLaterality(rest.map(r=>({id:r.name,worldPosition:r.position})));
      const restOf=name=>rest.find(r=>r.name===name);
      const hipsRest=restOf("Hips");
      if(!(hipsRest.position[1]>.7&&hipsRest.position[1]<1.3))throw Error("Source rest is not in metres/Y-up");
      const restSha256=sha(JSON.stringify(rest));
      const mappings=mapMixamoHumanoidJoints(graph,[...byName.keys()]);
      const sourceRig=createHumanRestDescriptor(graph,restSha256,mappings.map(m=>({
        targetJointId:m.targetId,nodeId:m.sourceId,
        worldPosition:pos(byName.get(m.sourceId)),worldRotation:quat(byName.get(m.sourceId)),
      })),{sourceMapping:mappings});
      const profile=createRetargetProfile(sourceRig,targetRig,mappings);
      if(profile.calibrations.length!==49)throw Error("Incomplete C1 mapping");
      // C1 has two thumb segments; the distal one carries Thumb2 and Thumb3
      // halfway (as the Kevin bake does for its three thumb phalanges).
      const thumbBlend=new Map(["Left","Right"].map(side=>[side+"HandThumb2",{
        distal:side+"HandThumb3",
        proximalRest:new THREE.Quaternion(...restOf(side+"HandThumb2").rotation),
        distalRest:new THREE.Quaternion(...restOf(side+"HandThumb3").rotation)}]));
      const effective=name=>{
        const bone=byName.get(name);
        const sample={position:pos(bone),rotation:quat(bone)};
        const blend=thumbBlend.get(name);
        if(!blend)return sample;
        const proximal=new THREE.Quaternion(...sample.rotation).multiply(blend.proximalRest.clone().invert());
        const distal=new THREE.Quaternion(...quat(byName.get(blend.distal))).multiply(blend.distalRest.clone().invert());
        return {position:sample.position,rotation:proximal.slerp(distal,.5).multiply(blend.proximalRest).normalize().toArray()};
      };
      const times=[...new Set([0,animation.duration,...animation.tracks.flatMap(t=>[...t.times])
        .map(t=>Math.round(t*1e7)/1e7).filter(t=>t>=0&&t<animation.duration)])].sort((a,b)=>a-b);
      if(times.length<2||times.length>400)throw Error("Unexpected key count "+times.length);
      const mixer=new THREE.AnimationMixer(scene);
      const action=mixer.clipAction(animation);
      action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();
      const samples=new Map(mappings.map(m=>[m.targetId,[]]));
      const retargeted=[],sourceFrames=[],hipsPositions=[],hipsRotations=[];
      for(const t of times){
        mixer.setTime(t);
        scene.updateMatrixWorld(true);
        const frame=new Map([...byName.keys()].map(name=>[name,effective(name)]));
        sourceFrames.push(frame);
        hipsPositions.push(frame.get("Hips").position);
        hipsRotations.push(frame.get("Hips").rotation);
        const pelvisUp=new THREE.Vector3(0,1,0).applyQuaternion(new THREE.Quaternion(...frame.get("Hips").rotation)
          .multiply(new THREE.Quaternion(...hipsRest.rotation).invert()));
        if(pelvisUp.y<Math.cos(THREE.MathUtils.degToRad(80)))throw Error("Source pelvis not upright at "+t);
        const pose=retargetWorldPose(profile,targetRig,
          new Map(mappings.map(m=>[m.sourceId,frame.get(m.sourceId).rotation])),
          sourceRig.identitySha256,"source-anatomical");
        retargeted.push(pose);
        for(const p of pose)samples.get(p.jointId).push([...p.rotation]);
      }
      mixer.stopAllAction();
      const pelvisMotion=deriveVisualPelvisOffsets(hipsPositions,{maxComponentMeters:5});
      const sourceParents=new Map([...byName].map(([name,bone])=>[name,
        bone.parent?.isBone?mixamoBoneName(bone.parent.userData?.originalName||bone.parent.name):null]));
      const residuals=sourceFrames.map((sourceJoints,i)=>measureKevinSourceTargetResiduals({
        sourceJoints,sourceParents,targetRig,mappings,calibrations:profile.calibrations,
        samples:retargeted[i],rootTranslation:pelvisMotion.offsets[i]}));
      const worst=Math.max(...residuals.flatMap(r=>r.joints.map(j=>j.worldOrientationResidualDegrees))
        .filter(Number.isFinite));
      if(!(worst<=.01))throw Error("Source/target world-orientation residual "+worst+" deg: "+info.id);

      // Markers from the source draw (right) hand. Body forward: rest +Z
      // turned by the hips.
      const hipsRestQ=new THREE.Quaternion(...hipsRest.rotation).invert();
      const v=a=>new THREE.Vector3(...a);
      const track=sourceFrames.map(f=>{
        const forward=new THREE.Vector3(0,0,1).applyQuaternion(new THREE.Quaternion(...f.get("Hips").rotation).multiply(hipsRestQ));
        const hand=v(f.get("RightHand").position),chest=v(f.get("Spine2").position);
        return {depth:hand.clone().sub(chest).dot(forward),height:hand.y-chest.y,
          hands:hand.distanceTo(v(f.get("LeftHand").position))};
      });
      let peak=0;track.forEach((s,i)=>{if(s.height>track[peak].height)peak=i;});
      let grab=0;for(let i=0;i<=peak;i++)if(track[i].depth<track[grab].depth)grab=i;
      let nock=peak;for(let i=peak;i<track.length;i++)if(track[i].hands<track[nock].hands)nock=i;
      if(!(grab<peak&&peak<nock&&nock<times.length-1))
        throw Error("Draw-hand markers out of order: grab "+grab+" peak "+peak+" nock "+nock);
      const fraction=i=>Math.round(times[i]/animation.duration*1000)/1000;
      const events=[{kind:"grab",at:fraction(grab)},{kind:"nock",at:fraction(nock)}];

      // The arrow in the draw hand, as the clip's hand holds it at the nock:
      // from the right middle knuckle toward the left wrist, in the right
      // wrist's frame, on the target body after FK.
      fk.applyRestDeltas(retargeted[nock]);
      spike.character.root.updateMatrixWorld(true);
      const joint=(role,side)=>spike.bones.get(graph.joints.find(j=>j.role===role&&j.id.includes("arm["+side+",0]")).id);
      const wrist=joint("wrist_right","right");
      const knuckle=joint("finger_middle_0","right").getWorldPosition(new THREE.Vector3());
      const toBow=joint("wrist_left","left").getWorldPosition(new THREE.Vector3()).sub(knuckle).normalize();
      const arrowInDrawHand=toBow.applyQuaternion(wrist.getWorldQuaternion(new THREE.Quaternion()).invert())
        .toArray().map(n=>Math.round(n*1e4)/1e4);

      const tracks=mappings.map(m=>{
        const values=samples.get(m.targetId);
        for(let i=1;i<values.length;i++)
          if(values[i-1].reduce((s,n,j)=>s+n*values[i][j],0)<0)values[i]=values[i].map(n=>-n);
        return {jointId:m.targetId,channel:"rotation",timesSeconds:times,values};
      });
      const floor=Math.min(...rest.map(r=>r.position[1]));
      const first=new THREE.Quaternion(...hipsRotations[0]).invert();
      const rootTrajectory={coordinates:rig.coordinates,origin:"source-hips-at-first-key",
        orientation:"reference-only",behavior:"one_shot",timesSeconds:times,
        positionsMeters:pelvisMotion.offsets.map((p,i)=>i===0?[0,0,0]:p),
        rotations:hipsRotations.map((q,i)=>i===0?[0,0,0,1]:
          new THREE.Quaternion(...q).multiply(first).normalize().toArray()),
        restOffsetMeters:hipsPositions[0].map((n,i)=>n-hipsRest.position[i]),
        sourceHipHeightMeters:hipsRest.position[1]-floor};
      for(let i=1;i<rootTrajectory.rotations.length;i++){
        const [a,b]=[rootTrajectory.rotations[i-1],rootTrajectory.rotations[i]];
        if(a.reduce((s,n,j)=>s+n*b[j],0)<0)rootTrajectory.rotations[i]=b.map(n=>-n);
      }
      const clip={schemaVersion:1,id:info.id,rig,durationSeconds:animation.duration,
        source:{kind:"external",creator:catalog.creator,revision:REVISION,license:catalog.license,
          sha256:info.sourceSha256,origin:catalog.origin},
        rootMotion:"locked",layer:{mode:"base",jointMask:mappings.map(m=>m.targetId)},
        retarget:{mode:"rest_delta",authoredBindPoseId:rig.bindPoseId},
        tracks,contacts:[],rootTrajectory};
      const encoded=serializeAnimationClip(clip,graph)+"\n";
      parseAnimationClip(encoded,graph);
      files[info.id+".clip.json"]=encoded;
      const summary={markers:{grabSeconds:round6(times[grab]),peakSeconds:round6(times[peak]),
        nockSeconds:round6(times[nock])},arrowInDrawHand,
        maxWorldOrientationResidualDegrees:worst,
        pelvisMaxDisplacementMeters:pelvisMotion.maxDisplacementMeters};
      console.log("::notice title=Archery source bake::"+info.id+" "+JSON.stringify(summary));
      entries.push({id:info.id,sourceName:info.sourceName,sourceSha256:info.sourceSha256,
        sourceRestSha256:restSha256,profileSha256:sha(JSON.stringify(profile)),
        playback:"once",root:"trajectory",events,arrowInDrawHand,
        bytes:Buffer.byteLength(encoded),bakeSha256:sha(encoded),keyCount:times.length,
        rootMotion:clip.rootMotion,...summary});
    }
  }finally{human.dispose();}
  files["manifest.json"]=JSON.stringify({schemaVersion:1,kind:"c6.5-archery-source-actions",
    revision:REVISION,license:catalog.license,distribution:"game-integrated-canonical-motion-resources",
    browserDistributionApproved:true,standaloneClipExportAllowed:false,mappedJointCount:49,
    calibrationSha256,entries},null,2)+"\n";
  if(write){
    await mkdir(destination,{recursive:true});
    for(const [file,data] of Object.entries(files))await writeFile(resolve(destination,file),data);
  }else{
    for(const [file,data] of Object.entries(files))
      if(await readFile(resolve(destination,file),"utf8")!==data)throw Error("Archery source bake drift: "+file);
  }
  console.log(JSON.stringify({result:write?"BAKE_WRITTEN":"BAKE_VERIFIED",clips:entries.map(e=>e.id)}));
}finally{await server.close();}
