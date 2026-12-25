#!/usr/bin/env node
/**
 * Kevin FREE source baker (C6.4 stances; `--stage C6.5` for the action clips). Uses the SAME semantic 49-joint
 * retargeting and MakeHuman FK as C6.3; no second skeleton or animation engine.
 *
 * node scripts/bake-c64-kevin.mjs --archive-dir "/private/Kevin FREE" \
 *   --output "/private/c64-bakes" --write
 * node scripts/bake-c64-kevin.mjs --archive-dir assets --stage C6.5 \
 *   --output assets/animations/library/combat-actions --game-integrated --write
 *
 * C6.5 action clips (attacks, bow draw/release, throws, cast) play once over
 * the whole body: no pelvis translation track; the hip path is stored as the
 * reference-only rootTrajectory, like the UAL action clips, and presentation
 * timing markers are measured from the source hand speed.
 *
 * Never run this baker as part of a Vite browser build. Source archives remain
 * local developer inputs; --game-integrated writes only C1 canonical gameplay
 * motion resources, matching the approved Kevin Basic Motions release model.
 */
import {readZipEntry as readZipEntryFrom} from "./lib/zip-entry.mjs";
import * as THREE from "three";
import {FBXLoader} from "three/addons/loaders/FBXLoader.js";
import {createServer} from "vite";
import {createHash} from "node:crypto";
import {readFile,writeFile,mkdir,realpath} from "node:fs/promises";
import {resolve,dirname,isAbsolute,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {
  normalizeKevinFBXScene,originalKevinBoneName,verifyKevinCombatModelBind,
  stripKevinUnitScaleWrapperTrack,
} from "./lib/kevin-fbx-source.mjs";
import {detachUnboundKevinFbx7300LayerCurves} from "./lib/kevin-fbx7300-sanitize.mjs";
import {deriveVisualPelvisOffsets} from "./lib/kevin-visual-pelvis-offsets.mjs";
import {compareKevinPose,describeRestHands,renderKevinPoseSvg} from "./lib/kevin-pose-compare.mjs";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const sha=buffer=>createHash("sha256").update(buffer).digest("hex");
function flag(name){
  const index=process.argv.indexOf(name);
  if(index<0||!process.argv[index+1]||process.argv[index+1].startsWith("--"))
    throw Error("Expected "+name+" followed by a directory");
  return resolve(process.argv[index+1]);
}
const archiveDir=await realpath(flag("--archive-dir"));
const destination=flag("--output");
const write=process.argv.includes("--write");
const compareIndex=process.argv.indexOf("--compare-out");
const compareDir=compareIndex>=0?resolve(process.argv[compareIndex+1]):null;
const integrated=process.argv.includes("--game-integrated");
const stageIndex=process.argv.indexOf("--stage");
const stage=stageIndex>=0?process.argv[stageIndex+1]:"C6.4";
if(!["C6.4","C6.5","C6.5V"].includes(stage))throw Error("Unknown Kevin bake stage "+stage);
/** C6.5V: motion variety (idles, strafe runs, talk, fall, and the female set
 * as a second style), full-body like the C6.5 actions; looping or one-shot
 * as the variants catalog says, no markers or props. */
const variantStage=stage==="C6.5V";
/** C6.5: one-shot full-body action clips with a reference-only hip path. */
const actionStage=stage==="C6.5"||variantStage;
const gameOutput=resolve(root,variantStage?"assets/animations/library/variants":
  actionStage?"assets/animations/library/combat-actions":
  "assets/animations/library/combat");
/** Marker pattern per C6.5 clip: the fastest hand interval is the strike or
 * release. */
const ACTION_MARKERS=Object.freeze({
  "melee-attack-1h-right":["windup","strike","recover"],
  "melee-attack-polearm":["windup","strike","recover"],
  "melee-attack-shield":["windup","strike","recover"],
  "archer-bow-shot-release":["release","recover"],
  "throwing-spear-release":["windup","release","recover"],
  "throwing-weapon-release":["windup","release","recover"],
  "spellcasting-directional-right-cast":["windup","release","recover"],
});
/** Archer clips whose authored prop attachments (B-handProp.L/R) are baked
 * into a `<id>.props.json` sidecar: the bow and the draw point follow Kevin's
 * animation rather than a fitted guess. */
const PROP_CLIP=/^archer-/;
/** Bow to or from the back: one "swap" marker where the prop changes holder. */
const SWAP_CLIP=/^archer-(un)?sheathe-back-/;
const round6=v=>Math.round(v*1e6)/1e6;
/** Hand speed relative to the hips (either hand), measured over a 0.1 s
 * window at 60 Hz so uneven source keys don't spike or dip it. Wind-up: the
 * first moment over 10% of peak. Strike/release: the peak. Recover: the
 * first moment after the peak that stays under 15% of peak for 0.15 s.
 * Bow release: the string leaves when the hands separate fastest (the draw
 * hand flies back); later arm movement is larger but isn't the release. */
function actionMarkers(id,times,frames){
  if(SWAP_CLIP.test(id))return [];
  const kinds=ACTION_MARKERS[id];
  if(!kinds)throw Error("No C6.5 marker pattern for "+id);
  const duration=times[times.length-1];
  const relative=frames.map(frame=>{
    const hips=frame.get("B-hips")?.position;
    if(!hips)throw Error("Missing source hips for markers "+id);
    return ["B-hand.L","B-hand.R"].map(hand=>{
      const p=frame.get(hand)?.position;
      if(!p)throw Error("Missing source "+hand+" for markers "+id);
      return p.map((v,i)=>v-hips[i]);
    });
  });
  const handsAt=t=>{
    let i=0;
    while(i<times.length-2&&times[i+1]<=t)i++;
    const a=times[i],b=times[i+1],x=b>a?Math.min(1,Math.max(0,(t-a)/(b-a))):0;
    return relative[i].map((p,h)=>p.map((v,k)=>v+(relative[i+1][h][k]-v)*x));
  };
  const WINDOW=.1,STEP=1/60,HOLD=.15;
  const speedAt=t=>{
    const t0=Math.max(0,t-WINDOW/2),t1=Math.min(duration,t+WINDOW/2);
    const p0=handsAt(t0),p1=handsAt(t1);
    return Math.max(...p1.map((p,h)=>Math.hypot(...p.map((v,k)=>v-p0[h][k]))))/(t1-t0);
  };
  const ts=[];
  for(let t=0;t<duration;t+=STEP)ts.push(t);
  ts.push(duration);
  const speed=ts.map(speedAt);
  let peak=0;
  for(let i=1;i<speed.length;i++)if(speed[i]>speed[peak])peak=i;
  if(!(speed[peak]>0))throw Error("Source hands never move in "+id);
  // Recover: after the fastest movement has passed and the hands settle.
  const fastest=peak;
  if(id==="archer-bow-shot-release"){
    // The clip starts at full draw with the draw hand at the anchor; the
    // string leaves when that hand starts moving away from the head
    // (2.5 cm), not at the fastest separation, which a window clamped at
    // the clip start put at frame 0.
    const anchorAt=i=>{
      const hand=frames[i].get("B-hand.R")?.position,head=frames[i].get("B-head")?.position;
      if(!hand||!head)throw Error("Missing draw hand or head for release in "+id);
      return hand.map((v,k)=>v-head[k]);
    };
    const start=anchorAt(0);
    const leave=frames.findIndex((_,i)=>Math.hypot(...anchorAt(i).map((v,k)=>v-start[k]))>.025);
    if(leave<0)throw Error("Bow release draw hand never leaves the anchor in "+id);
    const t=times[leave];
    peak=ts.reduce((best,v,i)=>Math.abs(v-t)<Math.abs(ts[best]-t)?i:best,0);
  }
  const at=t=>Math.round(t/duration*1000)/1000;
  const windup=speed.findIndex(v=>v>=.1*speed[peak]);
  let recover=-1;
  for(let i=Math.max(peak,fastest)+1;i<speed.length&&recover<0;i++){
    let still=true;
    for(let j=i;j<speed.length&&ts[j]<=ts[i]+HOLD;j++)if(speed[j]>=.15*speed[fastest]){still=false;break;}
    if(still)recover=i;
  }
  const moments={windup:at(ts[windup]),strike:at(ts[peak]),release:at(ts[peak]),
    recover:recover<0?1:at(ts[recover])};
  const events=kinds.map(kind=>({kind,at:moments[kind]}));
  for(let i=1;i<events.length;i++)if(events[i].at<events[i-1].at)
    throw Error("Unordered C6.5 markers for "+id+": "+JSON.stringify(events));
  return events;
}
/** One-sided authored stances that also ship an opposite-hand copy. */
/** C6.5 throws for the other hand (Spear · throw · left hand, Axe · throw ·
 * left hand): baked mirrors like the C6.4 stances; their markers are the
 * source clip's. */
const ACTION_MIRRORED_CLIPS=Object.freeze({
  "throwing-spear-release":"throwing-spear-release-mirrored",
  "throwing-weapon-release":"throwing-weapon-release-mirrored",
});
const MIRRORED_CLIPS=Object.freeze({
  "melee-combat-idle-1h":"melee-combat-idle-1h-mirrored",
  "melee-combat-idle-2h":"melee-combat-idle-2h-mirrored",
  "melee-combat-idle-polearm":"melee-combat-idle-polearm-mirrored",
  "melee-weapon-hold-2h":"melee-weapon-hold-2h-mirrored",
  "melee-weapon-hold-polearm":"melee-weapon-hold-polearm-mirrored",
  "melee-shoulder-carry-01":"melee-shoulder-carry-01-mirrored",
  "melee-shoulder-carry-02":"melee-shoulder-carry-02-mirrored",
  "archer-bow-idle-01":"archer-bow-idle-01-mirrored",
  "archer-bow-idle-02":"archer-bow-idle-02-mirrored",
  "archer-bow-shot-hold":"archer-bow-shot-hold-mirrored",
  "throwing-spear-hold":"throwing-spear-hold-mirrored",
  "throwing-weapon-hold":"throwing-weapon-hold-mirrored",
  "throwing-boomerang-hold":"throwing-boomerang-hold-mirrored",
  "throwing-ball-hold":"throwing-ball-hold-mirrored",
});
const isWithin=(file,parent)=>file===parent||file.startsWith(parent+sep);
const protectedPaths=[
  resolve(root,"apps/web/public"),resolve(root,"apps/web/dist"),
  resolve(root,"apps/web/src"),
];
if(integrated&&destination!==gameOutput)
  throw Error("Game-integrated Kevin output must use the canonical c64 motion path");
if(!integrated&&(isWithin(destination,resolve(root,"assets"))||
    isWithin(destination,root)&&!isWithin(destination,resolve(root,".local")))||
   protectedPaths.some(p=>isWithin(destination,p)))
  throw Error("Invalid Kevin combat animation output directory");
if(isWithin(archiveDir,resolve(root,"apps/web")))
  throw Error("Private archives cannot be placed under the browser source/build tree");
const catalog=JSON.parse(await readFile(resolve(root,variantStage?
  "assets/animations/sources/kevin-free-variants-v1.json":
  "assets/animations/sources/kevin-free-combat-references-v1.json"),"utf8"));
if(catalog.schemaVersion!==1||catalog.exposedToBrowser!==false||
   catalog.kind!=="licensed-source-reference"||!Array.isArray(catalog.packs)||
   catalog.packs.length!==(variantStage?2:4))
  throw Error("Unexpected Kevin FREE catalog version or redistribution policy");
const entryHash=new Map();
const families=[];
const readZipEntry=(archive,entry)=>readZipEntryFrom(archive,entry,8388608);
const pos=bone=>bone.getWorldPosition(new THREE.Vector3()).toArray();
const quat=bone=>bone.getWorldQuaternion(new THREE.Quaternion()).normalize().toArray();
const restSnapshot=byName=>[...byName.values()].map(b=>({
  name:originalKevinBoneName(b),
  parent:b.parent?.isBone?originalKevinBoneName(b.parent):null,
  position:pos(b),rotation:quat(b),
})).sort((a,b)=>a.name.localeCompare(b.name));
for(const pack of catalog.packs)for(const sourceSex of variantStage?["male","female"]:["male"]){
  if(!/^[a-z0-9-]+$/.test(pack.id)||
     !/^[a-f0-9]{64}$/.test(pack.archiveSha256)||
     !Array.isArray(variantStage?pack.clips:pack.selectedMaleClips))
    throw Error("Invalid Kevin pack descriptor");
  const archive=resolve(archiveDir,pack.originalArchive);
  if(!isWithin(archive,archiveDir))throw Error("Archive traversal detected");
  const zip=await readFile(archive);
  if(sha(zip)!==pack.archiveSha256||zip.byteLength!==pack.archiveBytes)
    throw Error("Kevin private archive hash mismatch: "+pack.id);
  const unique=new Set();
  const candidates=variantStage?pack.clips.filter(c=>c.rig===sourceSex):
    pack.selectedMaleClips.filter(c=>c.stage===stage);
  if(variantStage&&candidates.some(c=>!["loop","transition","one_shot"].includes(c.behavior)||
    !(sourceSex==="female"?/^Animations\/Female\//:/^Animations\/Male\//).test(c.sourceFile)))
    throw Error("Invalid variant entry in "+pack.id);
  if(candidates.length===0){if(variantStage)continue;throw Error("No "+stage+" clips for "+pack.id);}
  const inputs=[];
  for(const clipInfo of candidates){
    if(!/^[a-z0-9-]+$/.test(clipInfo.id)||
       !clipInfo.sourceFile.endsWith(".fbx")||
       clipInfo.sourceFile.includes("..")||clipInfo.sourceFile.startsWith("/")||
       unique.has(clipInfo.id)||entryHash.has(clipInfo.id))
      throw Error("Invalid "+stage+" licensed clip path or identity");
    unique.add(clipInfo.id);
    const bytes=readZipEntry(archive,clipInfo.sourceFile);
    const version=bytes.readUInt32LE(23);
    if(!pack.animationFbxVersions.includes(version)||![7300,7700].includes(version))
      throw Error("Unexpected Kevin FBX version: "+clipInfo.id);
    // Source-family normalization is explicitly shared across every member
    // of a pack. Melee's external Rig parent is retained in the rest graph;
    // it is NOT an excuse to rotate bones differently per clip.
    // Three r180 FBXLoader dereferences unbound 7300 layer-only curve nodes.
    // Detach only those invalid relationships, preserving all bound motion.
    const inspected=version===7300?detachUnboundKevinFbx7300LayerCurves(bytes):
      {bytes,detachedUnboundCurveNodes:0};
    const sourceBytes=inspected.bytes;
    const scene=new FBXLoader().parse(sourceBytes.buffer.slice(
      sourceBytes.byteOffset,sourceBytes.byteOffset+sourceBytes.byteLength),"");
    const byName=normalizeKevinFBXScene(scene,{fbxVersion:version});
    const importedAnimation=scene.animations[0];
    if(scene.animations.length!==1||!importedAnimation||
       !Number.isFinite(importedAnimation.duration)||importedAnimation.duration<=0)
      throw Error("Unusable Kevin animated FBX: "+clipInfo.id);
    const scaleRepair=stripKevinUnitScaleWrapperTrack(importedAnimation,scene);
    inputs.push({info:clipInfo,byName,scene,animation:scaleRepair.animation,
      removedUnitScaleTracks:scaleRepair.removed,
      fbxVersion:version,sha256:sha(bytes),rest:restSnapshot(byName)});
  }
  const expectedRest=sha(JSON.stringify(inputs[0].rest));
  if(inputs.some(x=>sha(JSON.stringify(x.rest))!==expectedRest))
    throw Error("Per-clip rest calibration differs inside "+pack.id);
  const modelFile=sourceSex==="female"?"HumanF_Model.fbx":"HumanM_Model.fbx";
  const modelPath=pack.id==="kevin-free-spellcasting-2"?
    "Human Spellcasting Animations FREE/Models/"+modelFile:"Models/"+modelFile;
  const modelBytes=readZipEntry(archive,modelPath);
  const sourceModel=new FBXLoader().parse(modelBytes.buffer.slice(
    modelBytes.byteOffset,modelBytes.byteOffset+modelBytes.byteLength),"");
  const bindEvidence=verifyKevinCombatModelBind(sourceModel,inputs[0].byName,{
    modelBoneCount:pack.animationFbxVersions[0]===7700?55:52,
    fbxVersion:pack.animationFbxVersions[0],
  });
  // Kevin's bow prop: its rig (grip root, limbs, tips, nock point) in the
  // bow root's own frame, metres. The bow root is attached at B-handProp.L.
  let kevinBow;
  if(actionStage&&!variantStage&&pack.id==="kevin-free-archer-2"){
    const bowBytes=readZipEntry(archive,"Models/Props/HumanArcher_Bow.fbx");
    const bowVersion=bowBytes.readUInt32LE(23);
    const bowClean=bowVersion===7300?detachUnboundKevinFbx7300LayerCurves(bowBytes).bytes:bowBytes;
    const bowScene=new FBXLoader().parse(bowClean.buffer.slice(
      bowClean.byteOffset,bowClean.byteOffset+bowClean.byteLength),"");
    bowScene.updateMatrixWorld(true);
    const bowBones=new Map();
    bowScene.traverse(o=>{if(o.isBone)bowBones.set(originalKevinBoneName(o),o);});
    const bowRoot=bowBones.get("B-root");
    if(!bowRoot)throw Error("Kevin bow prop has no B-root: "+[...bowBones.keys()].join(","));
    const toRoot=bowRoot.matrixWorld.clone().invert();
    const rootScale=new THREE.Vector3().setFromMatrixScale(bowRoot.matrixWorld);
    const local=name=>{
      const bone=bowBones.get(name);
      if(!bone)throw Error("Kevin bow prop lacks "+name);
      // Bone-frame coordinates times the root's world scale: metres when
      // the file is in centimetres (scale 0.01 applied below).
      return new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld).applyMatrix4(toRoot)
        .multiply(rootScale).multiplyScalar(.01).toArray().map(round6);
    };
    kevinBow={fbxVersion:bowVersion,sha256:sha(bowBytes),
      bones:[...bowBones.keys()].sort(),
      tipsMeters:[local("B-bowTip01"),local("B-bowTip02")],
      limbsMeters:[local("B-bowLimb01"),local("B-bowLimb02")],
      nockMeters:local("B-nockPoint")};
    console.log("::notice title=Kevin bow prop::"+JSON.stringify(kevinBow));
  }
  families.push({pack,sourceSex,inputs,modelSha256:sha(modelBytes),
    restSha256:expectedRest,bindEvidence,kevinBow});
  for(const input of inputs)entryHash.set(input.info.id,input.sha256);
}
const server=await createServer({root,appType:"custom",
  server:{middlewareMode:true},configFile:false,logLevel:"error"});
try {
  const {createAnatomyPreset}=await server.ssrLoadModule(
    "/packages/character-core/src/presets.ts");
  const {canonicalRigIdentity,serializeAnimationClip,parseAnimationClip}=
    await server.ssrLoadModule("/packages/character-core/src/animation.ts");
  const {mirrorRestDeltaClip}=await server.ssrLoadModule(
    "/packages/character-core/src/animation-mirror.ts");
  const {createRetargetProfile,retargetWorldPose}=await server.ssrLoadModule(
    "/packages/character-core/src/retargeting.ts");
  const {measureKevinSourceTargetResiduals}=await server.ssrLoadModule(
    "/scripts/lib/kevin-source-target-residuals.mjs");
  const {createHumanRestDescriptor}=await server.ssrLoadModule(
    "/packages/character-core/src/retarget-human-frames.ts");
  const {mapKevinMaleHumanoidJoints,validateKevinMaleRestLaterality}=
    await server.ssrLoadModule(
      "/apps/web/src/characters/animation/KevinHumanoidSkeletonAdapter.ts");
  const {parseAnatomicalOBJ,bindTemplateToSemanticRig}=
    await server.ssrLoadModule(
      "/apps/web/src/characters/geometry/AnatomicalTemplate.ts");
  const {AnatomicalFK}=await server.ssrLoadModule(
    "/apps/web/src/characters/geometry/AnatomicalFK.ts");
  const {HumanPoseCorrectives}=await server.ssrLoadModule(
    "/apps/web/src/characters/geometry/HumanPoseCorrectives.ts");
  const graph=createAnatomyPreset({archetype:"human"});
  const rig=canonicalRigIdentity(graph);
  const [objBytes,rigBytes,weightsBytes]=await Promise.all([
    readFile(resolve(root,"apps/web/public/anatomy/makehuman-base.obj")),
    readFile(resolve(root,"apps/web/public/anatomy/makehuman-default.mhskel")),
    readFile(resolve(root,"apps/web/public/anatomy/makehuman-default_weights.mhw")),
  ]);
  const template=parseAnatomicalOBJ(objBytes.toString("utf8"),{
    includeGroups:["body"]});
  const human=bindTemplateToSemanticRig(template,{
    rig:JSON.parse(rigBytes),weights:JSON.parse(weightsBytes)});
  const spike=human.spike;
  const calibrationSha256=sha(Buffer.concat([objBytes,rigBytes,weightsBytes]));
  spike.character.root.updateMatrixWorld(true);
  const targetRig=createHumanRestDescriptor(graph,calibrationSha256,
    graph.joints.map(j=>({
      targetJointId:j.id,nodeId:j.id,
      worldPosition:pos(spike.bones.get(j.id)),
      worldRotation:quat(spike.bones.get(j.id)),
    })));
  const restTargetPositions=new Map(graph.joints.map(j=>[j.id,pos(spike.bones.get(j.id))]));
  const fk=new AnatomicalFK(graph,spike.bones,{
    jawTipWorldRest:human.jawTipWorldRest,
    forearmSkinBones:spike.forearmSkinBones,
    shoulderSkinBones:spike.shoulderSkinBones,
  });
  const correctives=new HumanPoseCorrectives(human);
  const files={};
  const manifests=[];
  const comparisons=[];
  const compareFiles={};
  // Archer, Spellcasting and Throwing can share one calibration only if
  // the imported (not merely named) 56-bone rest transforms agree exactly.
  const calibratedFamilies=new Map();
  try{
    for(const family of families){
      const {pack,sourceSex,inputs,restSha256,modelSha256,bindEvidence,kevinBow}=family;
      const mappings=mapKevinMaleHumanoidJoints(graph,[...inputs[0].byName.keys()]);
      validateKevinMaleRestLaterality(inputs[0].rest.map(x=>({
        id:x.name,worldPosition:x.position})));
      const sourceRig=createHumanRestDescriptor(graph,restSha256,
        mappings.map(m=>({
          targetJointId:m.targetId,nodeId:m.sourceId,
          worldPosition:pos(inputs[0].byName.get(m.sourceId)),
          worldRotation:quat(inputs[0].byName.get(m.sourceId)),
        })),{sourceMapping:mappings});
      const profile=createRetargetProfile(sourceRig,targetRig,mappings);
      if(profile.calibrations.length!==49)throw Error("Incomplete C1 mapping");
      const profileText=JSON.stringify(profile)+"\n";
      const cached=calibratedFamilies.get(restSha256);
      if(cached&&cached.text!==profileText)
        throw Error("Shared Kevin rest has incompatible canonical calibration");
      const profileName=cached?.filename??pack.id+(sourceSex==="female"?"-female":"")+".profile.json";
      if(!cached){
        calibratedFamilies.set(restSha256,{filename:profileName,text:profileText});
        files[profileName]=profileText;
      }
      const entries=[],mirroredEntries=[];
      for(const input of inputs){
        const times=[...new Set([0,input.animation.duration,
          ...input.animation.tracks.flatMap(t=>[...t.times]).map(t=>
            Math.round(t*1e7)/1e7).filter(t=>t>=0&&t<input.animation.duration)])]
          .sort((a,b)=>a-b);
        if(times.length<2||times.length*49>50000)
          throw Error("Invalid/oversized Kevin holding curve "+input.info.id);
        const mixer=new THREE.AnimationMixer(input.scene);
        const action=mixer.clipAction(input.animation);
        action.play();
        action.setLoop(THREE.LoopOnce,1);
        action.clampWhenFinished=true;
        const samples=new Map(mappings.map(m=>[m.targetId,[]]));
        const retargetedSamples=[];
        const sourcePelvisPositions=[];
        const sourcePelvisLocalPositions=[];
        const sourcePelvisRotations=[];
        const sourceTransformSamples=[];
        const sourceRoot=input.byName.get("B-root");
        const sourcePelvis=input.byName.get("B-hips");
        if(!sourceRoot||!sourcePelvis||
          !mappings.some(m=>m.sourceId==="B-hips"&&m.targetId===rig.rootJointId))
          throw Error("Kevin source root/pelvis mapping is incomplete: "+input.info.id);
        let firstSourceRootPosition;
        let firstSourceRootRotation;
        let firstSourceRootScale;
        // B-root is the stationary actor root. Its animated world frame may
        // differ from its bind/rest frame by a constant coordinate wrapper
        // (the FBX 7300 family's non-bone "Rig" node is keyed in a different
        // up-axis basis than its bind pose). That basis is not pose: express
        // every sampled source transform relative to the animated B-root and
        // re-anchor it on B-root's rest frame, the same frame the profile was
        // calibrated in. For a source whose animated root equals its rest
        // (FBX 7700 Melee) the correction is the identity.
        const restRoot=input.rest.find(x=>x.name==="B-root");
        if(!restRoot)throw Error("Kevin rest snapshot lacks B-root: "+input.info.id);
        const rootRestRotation=new THREE.Quaternion(...restRoot.rotation);
        const rootRestPosition=new THREE.Vector3(...restRoot.position);
        let basisCorrection;
        let basisCorrectionDegrees=0;
        const corrected=bone=>{
          const q=basisCorrection.clone().multiply(
            bone.getWorldQuaternion(new THREE.Quaternion())).normalize();
          const p=bone.getWorldPosition(new THREE.Vector3())
            .sub(new THREE.Vector3(...firstSourceRootPosition))
            .applyQuaternion(basisCorrection).add(rootRestPosition);
          return {position:p.toArray(),rotation:q.toArray()};
        };
        // C1 has two thumb segments, Kevin has three. The distal C1 thumb
        // segment carries BOTH Kevin's proximal (thumb02) and distal (thumb03)
        // phalanges, so drive it with the half-way motion between them; using
        // thumb02 alone discards the whole interphalangeal curl of a grip.
        const restRotation=name=>{
          const r=input.rest.find(x=>x.name===name);
          if(!r)throw Error("Kevin rest snapshot lacks "+name+": "+input.info.id);
          return new THREE.Quaternion(...r.rotation);
        };
        const thumbBlend=new Map(["L","R"].map(side=>["B-thumb02."+side,{
          distal:"B-thumb03."+side,
          proximalRest:restRotation("B-thumb02."+side),
          distalRest:restRotation("B-thumb03."+side),
        }]));
        const effective=(name,bone)=>{
          const sample=corrected(bone);
          const blend=thumbBlend.get(name);
          if(!blend)return sample;
          const proximalMotion=new THREE.Quaternion(...sample.rotation)
            .multiply(blend.proximalRest.clone().invert());
          const distalMotion=new THREE.Quaternion(
            ...corrected(input.byName.get(blend.distal)).rotation)
            .multiply(blend.distalRest.clone().invert());
          const motion=proximalMotion.slerp(distalMotion,.5);
          return {position:sample.position,
            rotation:motion.multiply(blend.proximalRest).normalize().toArray()};
        };
        for(let ti=0;ti<times.length;ti++){
          mixer.setTime(times[ti]);
          input.scene.updateMatrixWorld(true);
          const rootPosition=pos(sourceRoot);
          const rootRotation=quat(sourceRoot);
          if(ti===0){
            basisCorrection=rootRestRotation.clone().multiply(
              new THREE.Quaternion(...rootRotation).invert()).normalize();
            basisCorrectionDegrees=THREE.MathUtils.radToDeg(
              2*Math.acos(Math.min(1,Math.abs(basisCorrection.w))));
            firstSourceRootPosition=rootPosition;
          }
          sourceTransformSamples.push(new Map([...input.byName].map(([name,bone])=>[
            name,effective(name,bone),
          ])));
          const rootScale=sourceRoot.getWorldScale(new THREE.Vector3()).toArray();
          if(ti===0){
            firstSourceRootRotation=rootRotation;
            firstSourceRootScale=rootScale;
          }else{
            const rootPositionDelta=new THREE.Vector3(...rootPosition)
              .distanceTo(new THREE.Vector3(...firstSourceRootPosition));
            const rootRotationDelta=new THREE.Quaternion(...rootRotation)
              .angleTo(new THREE.Quaternion(...firstSourceRootRotation));
            const rootScaleDelta=Math.max(...rootScale.map((v,i)=>Math.abs(v-firstSourceRootScale[i])));
            // B-hips is a deform-root pose offset only while B-root remains
            // stationary. Never smuggle actor travel into a visual pose track.
            // C6.5 actions may step: their whole hip path, root travel
            // included, becomes the reference-only trajectory below.
            if(!actionStage&&(rootPositionDelta>1e-5||rootRotationDelta>1e-5)||rootScaleDelta>1e-5)
              throw Error("C6.4 source B-root moves; actor-root semantics need a separate bake: "+
                input.info.id+" at "+times[ti]+"s (scale delta "+rootScaleDelta+")");
          }
          const pelvisNow=corrected(sourcePelvis);
          sourcePelvisPositions.push(pelvisNow.position);
          sourcePelvisRotations.push(pelvisNow.rotation);
          sourcePelvisLocalPositions.push(sourcePelvis.position.toArray());
          // Holding/preparation poses keep the pelvis broadly upright. A
          // ~90 degree pitch here means an uncorrected source axis basis.
          const pelvisUp=new THREE.Vector3(0,1,0).applyQuaternion(
            new THREE.Quaternion(...pelvisNow.rotation).multiply(
              new THREE.Quaternion(...inputs[0].rest.find(x=>x.name==="B-hips").rotation).invert()));
          // Actions (lunges, throws) legitimately lean further.
          if(pelvisUp.y<Math.cos(THREE.MathUtils.degToRad(actionStage?80:45)))
            throw Error("Kevin pelvis is not upright after root-basis correction: "+
              input.info.id+" t="+times[ti]+"s up="+JSON.stringify(pelvisUp.toArray().map(v=>+v.toFixed(3)))+
              " correction="+basisCorrectionDegrees.toFixed(3)+"deg");
          const rotations=new Map(mappings.map(m=>
            [m.sourceId,effective(m.sourceId,input.byName.get(m.sourceId)).rotation]));
          const retargeted=retargetWorldPose(profile,targetRig,rotations,
            sourceRig.identitySha256,"source-anatomical");
          retargetedSamples.push(retargeted);
          for(const pose of retargeted)
            samples.get(pose.jointId).push([...pose.rotation]);
        }
        mixer.stopAllAction();
        // Prop attachments (archer clips): Kevin's B-handProp.L/R world
        // transforms, re-expressed relative to the TARGET hand (and chest)
        // after this rig's FK. The retarget preserves world-orientation
        // deltas, so target hand × relative rotation reproduces the source
        // prop's world rotation on any body; offsets are source metres.
        let props,propEvidence,swapEvents;
        if(actionStage&&PROP_CLIP.test(input.info.id)){
          if(!kevinBow)throw Error("Kevin bow prop geometry missing for "+input.info.id);
          const targetOf=sourceId=>mappings.find(m=>m.sourceId===sourceId)?.targetId;
          const holders={handL:targetOf("B-hand.L"),handR:targetOf("B-hand.R"),chest:targetOf("B-chest")};
          if(Object.values(holders).some(id=>!id))throw Error("Kevin prop holders unmapped: "+input.info.id);
          const relative=(bone,sourcePosition,sourceRotation,anchorSource)=>{
            const q=bone.getWorldQuaternion(new THREE.Quaternion());
            const inv=q.clone().invert();
            const rotation=inv.clone().multiply(new THREE.Quaternion(...sourceRotation)).normalize();
            const offset=new THREE.Vector3(...sourcePosition).sub(new THREE.Vector3(...anchorSource))
              .applyQuaternion(inv);
            return [...offset.toArray(),...rotation.toArray()].map(round6);
          };
          const track={handL:[],handR:[],chestL:[],chestR:[]};
          const forward=[],nockGap=[];
          const nockLocal=new THREE.Vector3(...kevinBow.nockMeters);
          const hipsRest=new THREE.Quaternion(...input.rest.find(x=>x.name==="B-hips").rotation);
          for(let ti=0;ti<times.length;ti++){
            fk.applyRestDeltas(retargetedSamples[ti]);
            spike.character.root.updateMatrixWorld(true);
            const src=sourceTransformSamples[ti];
            const get=name=>{const v=src.get(name);if(!v)throw Error("Missing source "+name);return v;};
            const [propL,propR,handL,handR,chest,hips]=
              ["B-handProp.L","B-handProp.R","B-hand.L","B-hand.R","B-chest","B-hips"].map(get);
            track.handL.push(relative(spike.bones.get(holders.handL),propL.position,propL.rotation,handL.position));
            track.handR.push(relative(spike.bones.get(holders.handR),propR.position,propR.rotation,handR.position));
            track.chestL.push(relative(spike.bones.get(holders.chest),propL.position,propL.rotation,chest.position));
            track.chestR.push(relative(spike.bones.get(holders.chest),propR.position,propR.rotation,chest.position));
            // Body forward (rest +Z turned by the hips) and how far the right
            // prop point is from Kevin's bow nock with the bow on the left prop.
            const turn=new THREE.Quaternion(...hips.rotation).multiply(hipsRest.clone().invert());
            forward.push({turn,chest:new THREE.Vector3(...chest.position),
              L:new THREE.Vector3(...propL.position),R:new THREE.Vector3(...propR.position)});
            nockGap.push(nockLocal.clone().applyQuaternion(new THREE.Quaternion(...propL.rotation))
              .add(new THREE.Vector3(...propL.position)).distanceTo(new THREE.Vector3(...propR.position)));
          }
          // Which hand moves the prop (relative to the chest), and for the
          // sheathe clips the frame where it is furthest behind the body:
          // the moment the bow changes between the hand and the back.
          const range=side=>{
            const pts=forward.map(f=>f[side].clone().sub(f.chest));
            let worst=0;for(const a of pts)for(const b of pts)worst=Math.max(worst,a.distanceTo(b));
            return worst;
          };
          const propHand=range("L")>=range("R")?"L":"R";
          if(SWAP_CLIP.test(input.info.id)){
            let back=0,best=Infinity;
            forward.forEach((f,i)=>{
              const depth=f[propHand].clone().sub(f.chest).dot(new THREE.Vector3(0,0,1).applyQuaternion(f.turn));
              if(depth<best){best=depth;back=i;}
            });
            swapEvents=[{kind:"swap",at:Math.round(times[back]/times[times.length-1]*1000)/1000}];
          }
          props={schemaVersion:1,clipId:input.info.id,timesSeconds:times.map(round6),
            holders,propHand,
            layout:"[x,y,z,qx,qy,qz,qw]: prop relative to the holder joint's world frame; position in source metres",
            tracks:track};
          // Axis evidence in the bow prop's own frame (B-handProp.L): which
          // way the arrow points (bow hand minus draw point), the forearm and
          // world up, at the first, middle and last key.
          const axes=[0,Math.floor(times.length/2),times.length-1].map(ti=>{
            const src=sourceTransformSamples[ti];
            const q=new THREE.Quaternion(...src.get("B-handProp.L").rotation).invert();
            const v=(a,b)=>new THREE.Vector3(...a).sub(new THREE.Vector3(...b)).normalize().applyQuaternion(q)
              .toArray().map(n=>Math.round(n*1000)/1000);
            return {at:Math.round(times[ti]/times[times.length-1]*1000)/1000,
              aim:v(src.get("B-handProp.L").position,src.get("B-handProp.R").position),
              forearm:v(src.get("B-hand.L").position,src.get("B-forearm.L").position),
              up:new THREE.Vector3(0,1,0).applyQuaternion(q).toArray().map(n=>Math.round(n*1000)/1000)};
          });
          propEvidence={propHand,bowPropAxes:axes,
            minDrawToNockMeters:round6(Math.min(...nockGap)),
            endDrawToNockMeters:round6(nockGap[nockGap.length-1]),
            startDrawToNockMeters:round6(nockGap[0])};
          console.log("::notice title=Kevin props::"+input.info.id+" "+JSON.stringify(propEvidence));
          console.log("::notice title=Kevin bow axes::"+input.info.id+" "+JSON.stringify(axes));
        }
        // The selected combat/hold FBXs keep B-root fixed but animate B-hips
        // by centimeters. Those are authored pelvis pose shifts, not gameplay
        // travel. Preserve their full canonical XYZ as a visual-only C1 root
        // translation; the actor/world simulation remains authoritative.
        let pelvisMotion;
        try {
          pelvisMotion=deriveVisualPelvisOffsets(sourcePelvisPositions,
            actionStage?{maxComponentMeters:5}:undefined);
        } catch(error) {
          const origin=sourcePelvisPositions[0];
          const samples=sourcePelvisPositions.map((v,i)=>({
            index:i,timeSeconds:times[i],
            offsetMeters:v.map((n,axis)=>Number((n-origin[axis]).toFixed(6))),
            distanceMeters:Number(Math.hypot(...v.map((n,axis)=>n-origin[axis])).toFixed(6)),
          }));
          const peak=samples.reduce((a,b)=>b.distanceMeters>a.distanceMeters?b:a,samples[0]);
          const peakComponent=samples.reduce((best,sample)=>{
            sample.offsetMeters.forEach((value,axis)=>{
              if(Math.abs(value)>best.abs)best={axis:"XYZ"[axis],value,abs:Math.abs(value),index:sample.index,timeSeconds:sample.timeSeconds};
            });
            return best;
          },{axis:null,value:0,abs:0,index:0,timeSeconds:0});
          const hipsTracks=input.animation.tracks.filter(t=>/B-hips/i.test(t.name)).map(t=>{
            const values=Array.from(t.values),stride=t.getValueSize(),ranges=[];
            for(let axis=0;axis<stride;axis++){
              const channel=values.filter((_,i)=>i%stride===axis);
              ranges.push({min:Math.min(...channel),max:Math.max(...channel)});
            }
            return {name:t.name,times:Array.from(t.times),ranges,valueCount:values.length};
          });
          const chain=[];
          for(let node=sourcePelvis;node;node=node.parent){
            chain.push({name:node.name,isBone:!!node.isBone,local:node.position.toArray(),
              scale:node.scale.toArray(),world:pos(node),
              worldScale:node.getWorldScale(new THREE.Vector3()).toArray()});
          }
          const sampleLocal=sourcePelvisLocalPositions[peak.index];
          const sampleWorld=sourcePelvisPositions[peak.index];
          const ancestorTracks=input.animation.tracks.filter(t=>{
            let node=sourcePelvis;while(node){if(t.name.startsWith(node.name+"."))return true;node=node.parent;}
            return false;
          }).map(t=>{
            const values=Array.from(t.values),stride=t.getValueSize(),ranges=[];
            for(let axis=0;axis<stride;axis++){
              const channel=values.filter((_,i)=>i%stride===axis);
              ranges.push({min:Math.min(...channel),max:Math.max(...channel)});
            }
            return {name:t.name,valueCount:values.length,ranges};
          });
          const rootTracks=input.animation.tracks.filter(t=>/B-root/i.test(t.name)).map(t=>{
            const values=Array.from(t.values),stride=t.getValueSize(),ranges=[];
            for(let axis=0;axis<stride;axis++){
              const channel=values.filter((_,i)=>i%stride===axis);
              ranges.push({min:Math.min(...channel),max:Math.max(...channel)});
            }
            return {name:t.name,times:Array.from(t.times),ranges};
          });
          throw new Error(`C6.4 pelvis offset rejected: clip=${input.info.id}; maxDistanceMeters=${peak.distanceMeters}; maxComponent=${JSON.stringify(peakComponent)}; sampleCount=${samples.length}; localRest=${JSON.stringify(sourcePelvis.position.toArray())}; hipsTracks=${JSON.stringify(hipsTracks)}; boneParentChain=${JSON.stringify(chain)}; peakLocal=${JSON.stringify(sampleLocal)}; peakWorld=${JSON.stringify(sampleWorld)}; ancestorTracks=${JSON.stringify(ancestorTracks)}; rootTracks=${JSON.stringify(rootTracks)}; cause=${error.message}`);
        }
        const sourceParents=new Map([...input.byName].map(([name,bone])=>[
          name,bone.parent?.isBone?originalKevinBoneName(bone.parent):null,
        ]));
        const sourceToTargetSamples=sourceTransformSamples.map((sourceJoints,ti)=>({
          timeSeconds:times[ti],
          ...measureKevinSourceTargetResiduals({sourceJoints,sourceParents,
            targetRig,mappings,calibrations:profile.calibrations,
            samples:retargetedSamples[ti],rootTranslation:pelvisMotion.offsets[ti]}),
        }));
        const residualJointRows=sourceToTargetSamples.flatMap(sample=>sample.joints);
        const maxOf=values=>values.length?Math.max(...values):null;
        const maxWorldOrientationResidualDegrees=maxOf(residualJointRows
          .map(j=>j.worldOrientationResidualDegrees).filter(Number.isFinite));
        const maxSegmentAxisResidualDegrees=maxOf(residualJointRows
          .map(j=>j.segmentAxisResidualDegrees).filter(Number.isFinite));
        const maxAbsSegmentLengthDeltaMeters=maxOf(residualJointRows
          .map(j=>j.segmentLengthDeltaMeters).filter(Number.isFinite).map(Math.abs));
        if(maxWorldOrientationResidualDegrees===null||
          maxWorldOrientationResidualDegrees>0.01)
          throw Error("Kevin source/target world-orientation residual exceeds 0.01deg: "+
            input.info.id+" ("+maxWorldOrientationResidualDegrees+")");
        const hierarchyMismatches=[...new Map(sourceToTargetSamples
          .flatMap(sample=>sample.hierarchyMismatches)
          .map(m=>[m.sourceId+"/"+m.targetId, m])).values()];
        const sourceTrackInventory=input.animation.tracks.map(track=>{
          const split=track.name.lastIndexOf(".");
          const rawNodeName=split>0?track.name.slice(0,split):track.name;
          const channel=split>0?track.name.slice(split+1):"unknown";
          const node=input.scene.getObjectByName(rawNodeName);
          const sourceNode=node?.isBone?originalKevinBoneName(node):rawNodeName;
          const mapping=mappings.find(m=>m.sourceId===sourceNode);
          const stride=track.getValueSize();
          const values=Array.from(track.values);
          const componentRanges=Array.from({length:stride},(_,axis)=>{
            const component=values.filter((_,index)=>index%stride===axis);
            const first=component[0]??0;
            return {min:Math.min(...component),max:Math.max(...component),first,
              maxAbsDeltaFromFirst:Math.max(0,...component.map(value=>Math.abs(value-first)))};
          });
          return {trackName:track.name,sourceNode,channel,keyCount:track.times.length,
            startTimeSeconds:track.times[0]??0,
            endTimeSeconds:track.times[track.times.length-1]??0,
            valueSize:stride,componentRanges,
            sourceNodeKind:node?.isBone?(mapping?"mapped-deform-bone":"unmapped-source-bone"):
              "non-bone-or-unresolved",targetJointId:mapping?.targetId??null};
        });
        const sourceChannelCounts=sourceTrackInventory.reduce((counts,track)=>{
          counts[track.channel]=(counts[track.channel]??0)+1;return counts;
        },{});
        const unmappedAnimatedNodes=[...new Set(sourceTrackInventory
          .filter(track=>track.sourceNodeKind==="unmapped-source-bone")
          .map(track=>track.sourceNode))].sort();
        const tracks=mappings.map(m=>{
          const values=samples.get(m.targetId);
          for(let i=1;i<values.length;i++)if(
            values[i-1].reduce((sum,n,j)=>sum+n*values[i][j],0)<0)
            values[i]=values[i].map(n=>-n);
          return {jointId:m.targetId,channel:"rotation",timesSeconds:times,values};
        });
        if(!actionStage&&pelvisMotion.hasMotion)tracks.push({
          jointId:rig.rootJointId,channel:"translation",
          timesSeconds:times,values:pelvisMotion.offsets,
        });
        const skinEvidence=[];
        for(const ti of [0,Math.floor(times.length/2),times.length-1]){
          const sourcePose=retargetedSamples[ti];
          const sampledPose=!actionStage&&pelvisMotion.hasMotion
            ?sourcePose.map(p=>p.jointId===rig.rootJointId
              ?{...p,translation:pelvisMotion.offsets[ti]}:p)
            :sourcePose;
          // Exactly the production C5 MakeHuman FK + C3 correction path,
          // including the same presentation pelvis offset that is serialized.
          fk.applyRestDeltas(sampledPose);
          correctives.applyAnimationSamples(sourcePose);
          spike.character.root.updateMatrixWorld(true);
          human.mesh.skeleton.update();
          if(compareDir){
            const targetPositions=new Map(graph.joints.map(j=>[j.id,pos(spike.bones.get(j.id))]));
            const sourceJoints=sourceTransformSamples[ti];
            const metrics=compareKevinPose({graph,mappings,sourceJoints,targetPositions});
            const label=ti===0?"start":ti===times.length-1?"end":"mid";
            const stem=input.info.id+"--"+label;
            comparisons.push({clip:input.info.id,frame:label,timeSeconds:times[ti],...metrics});
            compareFiles[stem+".svg"]=renderKevinPoseSvg({
              title:input.info.id+" · "+label+" (t="+times[ti].toFixed(2)+"s)",
              graph,mappings,sourceJoints,sourceParents,targetPositions,metrics});
          }
          const vertex=new THREE.Vector3(),base=new THREE.Vector3();
          const position=human.mesh.geometry.getAttribute("position");
          let invalid=0,maxOffsetMeters=0;
          for(let i=0;i<position.count;i+=Math.max(1,Math.floor(position.count/800))){
            base.fromBufferAttribute(position,i);
            human.mesh.applyBoneTransform(i,vertex.copy(base));
            if(!vertex.toArray().every(Number.isFinite)){invalid++;continue;}
            maxOffsetMeters=Math.max(maxOffsetMeters,vertex.distanceTo(base));
          }
          if(invalid||maxOffsetMeters>2.5)
            throw Error("Unacceptable skinned anatomical deformation "+input.info.id);
          skinEvidence.push({timeSeconds:times[ti],maxOffsetMeters,invalid,
            pelvisOffsetMeters:pelvisMotion.offsets[ti]});
        }
        let rootTrajectory;
        if(actionStage){
          // Reference-only hip path in canonical coordinates (the normalised
          // Kevin scene is Y-up/+Z-forward metres, as the C6.4 offsets are):
          // travel and world-rotation delta from t=0, the first frame's hips
          // relative to the standing rest hips, and the rest hip height.
          const restHips=input.rest.find(x=>x.name==="B-hips");
          const floor=Math.min(...input.rest.map(x=>x.position[1]));
          const sourceHipHeightMeters=restHips.position[1]-floor;
          if(!(sourceHipHeightMeters>.3&&sourceHipHeightMeters<3))
            throw Error("Implausible Kevin source hip height "+input.info.id);
          const first=new THREE.Quaternion(...sourcePelvisRotations[0]).invert();
          rootTrajectory={coordinates:rig.coordinates,origin:"source-hips-at-first-key",
            orientation:"reference-only",behavior:variantStage?input.info.behavior:"one_shot",timesSeconds:times,
            positionsMeters:pelvisMotion.offsets.map((p,i)=>i===0?[0,0,0]:p),
            rotations:sourcePelvisRotations.map((q,i)=>i===0?[0,0,0,1]:
              new THREE.Quaternion(...q).multiply(first).normalize().toArray()),
            restOffsetMeters:sourcePelvisPositions[0].map((v,i)=>v-restHips.position[i]),
            sourceHipHeightMeters};
          for(let i=1;i<rootTrajectory.rotations.length;i++){
            const [a,b]=[rootTrajectory.rotations[i-1],rootTrajectory.rotations[i]];
            if(a.reduce((sum,n,j)=>sum+n*b[j],0)<0)rootTrajectory.rotations[i]=b.map(n=>-n);
          }
          if(rootTrajectory.positionsMeters.some(p=>Math.hypot(...p)>5))
            throw Error("Implausible Kevin root trajectory "+input.info.id);
        }
        const clip={schemaVersion:1,id:input.info.id,rig,
          durationSeconds:input.animation.duration,
          source:{kind:"external",creator:"kevin-iglesias",
            revision:variantStage?"human-free-variants-v1":
              actionStage?"human-free-combat-actions-v1":"human-free-combat-holds-v1",
            license:"Unity Asset Store EULA",sha256:input.sha256,
            origin:pack.sourceUrl},
          rootMotion:!actionStage&&pelvisMotion.hasMotion?"visual_only":"locked",
          layer:{mode:"base",jointMask:mappings.map(m=>m.targetId)},
          retarget:{mode:"rest_delta",authoredBindPoseId:rig.bindPoseId},
          tracks,contacts:[],...(rootTrajectory?{rootTrajectory}:{})};
        const encoded=serializeAnimationClip(clip,graph)+"\n";
        parseAnimationClip(encoded,graph);
        files[input.info.id+".clip.json"]=encoded;
        const mirrorId=variantStage?undefined:actionStage?
          ACTION_MIRRORED_CLIPS[input.info.id]:MIRRORED_CLIPS[input.info.id];
        if(mirrorId){
          // Opposite-hand copy of an authored one-sided stance: model-space
          // reflection on this body's rest frames (see animation-mirror.ts).
          const rest=new Map(graph.joints.map(j=>[j.id,fk.frames.get(j.id).rest.toArray()]));
          const mirrored=mirrorRestDeltaClip(parseAnimationClip(encoded,graph),graph,rest,mirrorId);
          const mirroredEncoded=serializeAnimationClip(mirrored,graph)+"\n";
          parseAnimationClip(mirroredEncoded,graph);
          files[mirrorId+".clip.json"]=mirroredEncoded;
          mirroredEntries.push({id:mirrorId,mirrorOf:input.info.id,
            method:"model-space-sagittal-reflection",
            bytes:Buffer.byteLength(mirroredEncoded),bakeSha256:sha(mirroredEncoded),
            keyCount:times.length,rootMotion:mirrored.rootMotion});
        }
        console.log("::notice title=Kevin root basis::"+input.info.id+
          " (FBX "+input.fbxVersion+") animated-to-rest B-root correction "+
          basisCorrectionDegrees.toFixed(4)+" deg");
        if(props){
          const propsEncoded=JSON.stringify(props)+"\n";
          files[input.info.id+".props.json"]=propsEncoded;
          propEvidence.propsSha256=sha(propsEncoded);
        }
        const actionEvents=actionStage&&!variantStage?
          swapEvents??actionMarkers(input.info.id,times,sourceTransformSamples):undefined;
        // A mirrored action keeps the source clip's markers (same timing).
        if(mirrorId&&actionEvents){
          const mirrored=mirroredEntries[mirroredEntries.length-1];
          Object.assign(mirrored,{playback:"once",root:"trajectory",events:actionEvents});
        }
        entries.push({id:input.info.id,sourceSha256:input.sha256,
          ...(variantStage?{playback:input.info.behavior==="loop"?"loop":"once",root:"trajectory",
            events:[],label:input.info.label,category:input.info.category,rig:sourceSex}:
            actionStage?{playback:"once",root:"trajectory",
            events:actionEvents}:{}),
          ...(propEvidence?{props:propEvidence}:{}),
          rootBasisCorrectionDegrees:Number(basisCorrectionDegrees.toFixed(6)),
          removedUnitScaleTracks:input.removedUnitScaleTracks,
          bytes:Buffer.byteLength(encoded),bakeSha256:sha(encoded),
          keyCount:times.length,
          rootMotion:clip.rootMotion,
          preservedPelvisTranslation:pelvisMotion.hasMotion,
          pelvisTranslationMaxDisplacementMeters:pelvisMotion.maxDisplacementMeters,
          pelvisTranslationMaxAbsComponentMeters:pelvisMotion.maxAbsComponentMeters,
          // Summaries only: per-track and per-frame audit detail is
          // regenerated by the source audit workflow, not committed here.
          sourceChannelInventory:{trackCount:sourceTrackInventory.length,
            channelCounts:sourceChannelCounts,unmappedAnimatedNodes},
          sourceToTargetResiduals:{sampleCount:sourceToTargetSamples.length,
            sampling:"all-distinct-source-key-times",
            maxWorldOrientationResidualDegrees,maxSegmentAxisResidualDegrees,
            maxAbsSegmentLengthDeltaMeters,hierarchyMismatches},
          skinEvidence});
      }
      manifests.push({pack:pack.id,...(variantStage?{rig:sourceSex}:{}),archiveSha256:pack.archiveSha256,
        sourceRestSha256:restSha256,sourceModelSha256:modelSha256,
        profileSha256:sha(profileText),profile:profileName,
        bindEvidence,entries,...(kevinBow?{kevinBow}:{}),
        ...(mirroredEntries.length?{mirroredEntries}:{})});
    }
    files["manifest.json"]=JSON.stringify({
      schemaVersion:1,
      kind:variantStage?"c6.5-kevin-variants":
        actionStage?"c6.5-kevin-combat-actions":"private-c64-kevin-holding-bake",
      license:"Unity Asset Store EULA",
      distribution:integrated?"game-integrated-canonical-motion-resources":
        "private-developer-source-review",
      browserDistributionApproved:integrated,privateSourceOnly:!integrated,
      standaloneClipExportAllowed:false,sourcePackCount:families.length,
      mappedJointCount:49,calibrationSha256,
      distinctSourceRetargetProfiles:calibratedFamilies.size,
      families:manifests,
    },null,2)+"\n";
    if(compareDir){
      await mkdir(compareDir,{recursive:true});
      for(const [file,data] of Object.entries(compareFiles))
        await writeFile(resolve(compareDir,file),data);
      await writeFile(resolve(compareDir,"comparison.json"),
        JSON.stringify({schemaVersion:1,kind:"kevin-source-vs-runtime-pose",
          note:"Bone-direction and chest-to-landmark angles between normalized Kevin source joints and runtime MakeHuman bones after production FK.",
          restTargetHands:describeRestHands(graph,restTargetPositions),
          comparisons},null,2)+"\n");
    }
    if(write){
      await mkdir(destination,{recursive:true});
      for(const [file,data] of Object.entries(files))
        await writeFile(resolve(destination,file),data);
    }else{
      for(const [file,data] of Object.entries(files))
        if(await readFile(resolve(destination,file),"utf8")!==data)
          throw Error("Private "+stage+" Kevin bake drift: "+file);
    }
    console.log(JSON.stringify({
      result:write?"PRIVATE_BAKE_WRITTEN":"PRIVATE_BAKE_VERIFIED",
      packs:families.length,clips:manifests.flatMap(x=>x.entries.map(e=>e.id)),
      output:destination,gameplayRootMoved:false,browserPublished:integrated,
    }));
  }finally{
    correctives.dispose();
    human.dispose();
  }
}finally{await server.close();}
