/**
 * C6.3 developer-time canonical asset bake and read-only Kevin retarget audit.
 * Same C6.2 source-anatomical rig retargeter, no per-animation correction.
 * Bake canonical game-integrated resources for normal runtime loading.
 *
 * node scripts/bake-c63-kevin-audit.mjs --archive "/path/Human Basic Motions FREE.zip" --all --audit-report /private/path/report.json
 * The command is audit-only and never writes canonical animation assets.
 */
import * as THREE from "three";
import {FBXLoader} from "three/addons/loaders/FBXLoader.js";
import {createServer} from "vite";
import {createHash} from "node:crypto";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {
  normalizeKevinFBXScene,indexKevinBones,
  originalKevinBoneName,verifyKevinModelBind,
} from "./lib/kevin-fbx-source.mjs";
import {
  buildKevinJointCorrespondenceReport,
  inspectKevinAnimationTracks,
  measureKevinRetargetSample,
  measureKevinRestMotionDecomposition,
  measureKevinHandPropSample,
  summarizeKevinHandPropSamples,
  measureKevinGripFrameCorrespondence,
  summarizeKevinGripFrameCorrespondence,
  summarizeKevinRestMotionDecomposition,
  summarizeKevinRetargetSamples,
} from "./lib/kevin-retarget-audit.mjs";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
function flag(name, fallback) {
  const n=process.argv.indexOf(name);
  if(n<0)return fallback;
  if(!process.argv[n+1]||process.argv[n+1].startsWith("--"))
    throw Error("Missing "+name);
  return process.argv[n+1];
}
const archive=flag("--archive",null);
if(!archive)throw Error("Requires --archive (private licensed owner ZIP)");
const write=process.argv.includes("--write");
const all=process.argv.includes("--all");
const c63=process.argv.includes("--c63");
const auditReportPath=flag("--audit-report",null);
if(all&&c63)throw Error("Choose --all or --c63, not both");
if(!auditReportPath||!all||write||c63)
  throw Error("Audit-only command requires --all --audit-report and forbids --write/--c63");
const destination=resolve(root,flag("--output",c63?
  "assets/animations/studio-v1/kevin/c63":"assets/animations/studio-v1/kevin"));
const referenceOnly=all||c63;
const catalog=JSON.parse(await readFile(resolve(root,
  "assets/animations/sources/kevin-basic-motions-v1.json"),"utf8"));
if(catalog.schemaVersion!==1||catalog.fbxVersion!==7700||
   catalog.expectedMaleClipCount!==58||!Array.isArray(catalog.clips)||
   catalog.clips.length<3||new Set(catalog.clips.map(c=>c.id)).size!==catalog.clips.length)
  throw Error("Invalid Kevin source catalog");
const initial=catalog.clips.map(c=>{
  if(!/^[a-z0-9-]+$/.test(c.id)||
     !/^Animations\/Male\/[^.]+\.fbx$/.test(c.sourceFile)||
     !["locked","visual_only"].includes(c.rootMotion))
    throw Error("Invalid Kevin catalog entry "+JSON.stringify(c));
  return c;
});
if(!Array.isArray(catalog.c63ReviewClips)||catalog.c63ReviewClips.length!==24)
  throw Error("Expected exactly 24 new Kevin C6.3 review animations");
const c63Candidates=catalog.c63ReviewClips.map(c=>{
  if(!/^[a-z0-9-]+$/.test(c.id)||!c.id.startsWith("human-kevin-")||
     !/^Animations\/Male\/[^.]+\.fbx$/.test(c.sourceFile)||
     !["idle","walk","run","sprint","turn"].includes(c.family)||
     !["loop","transition","one_shot"].includes(c.behavior)||
     !["locked","visual_only"].includes(c.rootMotion)||
     typeof c.label!=="string"||c.label.length>80)
    throw Error("Invalid Kevin C6.3 catalog entry "+JSON.stringify(c));
  return c;
});
const malePaths=execFileSync("unzip",["-Z1",resolve(archive)],
  {encoding:"utf8",maxBuffer:1024*1024}).split("\n")
  .filter(p=>p.startsWith("Animations/Male/")&&p.endsWith(".fbx")).sort();
if(malePaths.length!==catalog.expectedMaleClipCount||
   new Set(malePaths).size!==malePaths.length)
  throw Error("Kevin source inventory changed: "+malePaths.length);
const sourcePaths=c63?[...initial,...c63Candidates]:all?[...initial,...malePaths
  .filter(path=>!initial.some(c=>c.sourceFile===path))
  .map(path=>{
    const review=c63Candidates.find(candidate=>candidate.sourceFile===path);
    if(review)return review;
    return {id:"human-kevin-"+path.slice("Animations/Male/".length)
      .replace(/\.fbx$/,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/-$/,""),
      sourceFile:path,rootMotion:(path.includes("/Idles/")||path.includes("/Social/"))?
        "locked":"visual_only"};
  })]:initial;
if(new Set(sourcePaths.map(c=>c.id)).size!==sourcePaths.length||
   new Set(sourcePaths.map(c=>c.sourceFile)).size!==sourcePaths.length ||
   c63&&c63Candidates.some(c=>!malePaths.includes(c.sourceFile)||
     c.sourceFile.includes("RootMotion/")||c.sourceFile.includes("[RM]")))
  throw Error("Duplicate/missing Kevin source or invalid non-RM C6.3 selection");
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const archiveHash=hash(await readFile(resolve(archive)));
// Accept either the verified full owner ZIP or the identical-byte male
// development subset (58 male animation FBXs + their source skinned model).
// The original 118-animation archive is never loaded by the game runtime.
const fullArchive=archiveHash===catalog.archiveSha256;
const maleSubset=archiveHash===catalog.sourceSubsetSha256;
if(!fullArchive&&!maleSubset)
  throw Error("Unexpected Kevin source archive identity: "+archiveHash);
if(maleSubset){
  const entries=execFileSync("unzip",["-Z1",resolve(archive)],
    {encoding:"utf8",maxBuffer:1024*1024}).split("\n").filter(Boolean);
  if(entries.length!==59||!entries.includes("Models/HumanM_Model.fbx")||
     entries.some(path=>!path.startsWith("Animations/Male/")&&
       path!=="Models/HumanM_Model.fbx"))
    throw Error("Unexpected male subset layout");
}
// ZIP entry names are NOT wildcard expressions: Kevin [RM] uses literal
// brackets, which unzip -p interprets as a glob character class.
const readZipEntry=(name)=>execFileSync("python3",["-c",
  "import sys,zipfile;sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]))",
  resolve(archive),name],{maxBuffer:8*1024*1024});
const getWorldPos=obj=>{const p=obj.getWorldPosition(new THREE.Vector3());return [p.x,p.y,p.z];};
// FBXLoader world-matrix decomposition under nonuniform inherited scale can
// produce quaternions a few e-5 off unit length. Normalize rotation samples
// before deterministic world-space retargeting, without changing joint motion.
const getWorldQuat=obj=>{const q=obj.getWorldQuaternion(new THREE.Quaternion()).normalize();return [q.x,q.y,q.z,q.w];};
const inputs=[];
const sourceTrackAudit=[];
for(const {id,sourceFile:path,rootMotion,behavior} of sourcePaths){
  const fbx=readZipEntry(path);
  if(fbx.readUInt32LE(23)!==7700)throw Error("FBX version mismatch "+path);
  const parsed=new FBXLoader().parse(
    fbx.buffer.slice(fbx.byteOffset,fbx.byteOffset+fbx.byteLength),"");
  const byName=normalizeKevinFBXScene(parsed);
  const bones=[...byName.values()];
  const clip=parsed.animations[0];
  if(bones.length!==56||parsed.animations.length!==1||!clip||
      clip.duration<=0||!Number.isFinite(clip.duration))
    throw Error("Unusable FBX source "+path);
  // Capture bind/rest before the AnimationMixer changes source nodes.
  const rest=bones.map(b=>({name:originalKevinBoneName(b),
    parent:b.parent?.isBone?originalKevinBoneName(b.parent):null,
    position:getWorldPos(b),rotation:getWorldQuat(b)}))
    .sort((a,b)=>a.name.localeCompare(b.name));
  inputs.push({id,path,rootMotion,behavior,scene:parsed,bones,byName,clip,rest,
    trackAudit:inspectKevinAnimationTracks(clip),
    restSha256:hash(JSON.stringify(rest)),fbxSha256:hash(fbx)});
  sourceTrackAudit.push({
    id,sourceFile:path,sourceSha256:hash(fbx),rootMotion,
    behavior:behavior ?? "unclassified",
    ...inspectKevinAnimationTracks(clip),
  });
}
if(new Set(inputs.map(s=>s.restSha256)).size!==1)
  throw Error("Kevin rig rest transform differs between clips; refuse per-clip calibration");
// Validate EVERY male clip against the one reusable rest calibration.
const audited=new Set(inputs.map(c=>c.path));
for(const path of malePaths){
  if(audited.has(path))continue;
  const fbx=readZipEntry(path);
  if(fbx.readUInt32LE(23)!==catalog.fbxVersion)
    throw Error("Incompatible Kevin FBX version "+path);
  const scene=new FBXLoader().parse(fbx.buffer.slice(
    fbx.byteOffset,fbx.byteOffset+fbx.byteLength),"");
  const bones=normalizeKevinFBXScene(scene);
  const clip=scene.animations[0];
  if(scene.animations.length!==1||!clip||!Number.isFinite(clip.duration)||
     clip.duration<=0)throw Error("Incompatible Kevin source animation "+path);
  const rest=[...bones.values()].map(b=>({
    name:originalKevinBoneName(b),
    parent:b.parent?.isBone?originalKevinBoneName(b.parent):null,
    position:getWorldPos(b),rotation:getWorldQuat(b),
  })).sort((a,b)=>a.name.localeCompare(b.name));
  if(hash(JSON.stringify(rest))!==inputs[0].restSha256)
    throw Error("Kevin source-family rest mismatch "+path);
  const catalogEntry=sourcePaths.find(entry=>entry.sourceFile===path);
  sourceTrackAudit.push({
    id:catalogEntry?.id ?? path,
    sourceFile:path,
    sourceSha256:hash(fbx),
    rootMotion:catalogEntry?.rootMotion ?? "unclassified",
    behavior:catalogEntry?.behavior ?? "unclassified",
    ...inspectKevinAnimationTracks(clip),
  });
}
// Compare genuine mesh-backed source bind to the *same* male profile.
const maleFBX=readZipEntry("Models/HumanM_Model.fbx");
const modelScene=new FBXLoader().parse(maleFBX.buffer.slice(
  maleFBX.byteOffset,maleFBX.byteOffset+maleFBX.byteLength),"");
const modelBones=normalizeKevinFBXScene(modelScene,{expectedBoneCount:55});
const sourceBindEvidence=verifyKevinModelBind(modelScene,modelBones,inputs[0].byName);
const server=await createServer({root,server:{middlewareMode:true},
  appType:"custom",logLevel:"error",configFile:false});
try {
  const {createAnatomyPreset}=await server.ssrLoadModule("/packages/character-core/src/presets.ts");
  const {canonicalRigIdentity,serializeAnimationClip,parseAnimationClip}=await server.ssrLoadModule("/packages/character-core/src/animation.ts");
  const {createRetargetProfile,retargetWorldPose}=await server.ssrLoadModule("/packages/character-core/src/retargeting.ts");
  const {createHumanRestDescriptor}=await server.ssrLoadModule("/packages/character-core/src/retarget-human-frames.ts");
  const {mapKevinMaleHumanoidJoints,validateKevinMaleRestLaterality}=await server.ssrLoadModule("/apps/web/src/characters/animation/KevinHumanoidSkeletonAdapter.ts");
  const {parseAnatomicalOBJ,bindTemplateToSemanticRig}=
    await server.ssrLoadModule("/apps/web/src/characters/geometry/AnatomicalTemplate.ts");
  const graph=createAnatomyPreset({archetype:"human"});
  const rig=canonicalRigIdentity(graph);
  const source=inputs[0];
  const mappings=mapKevinMaleHumanoidJoints(graph,[...source.byName.keys()]);
  validateKevinMaleRestLaterality(source.bones.map(b=>({
    id:originalKevinBoneName(b),worldPosition:getWorldPos(b),
  })));
  const sourceRig=createHumanRestDescriptor(graph,source.restSha256,
    mappings.map(m=>({targetJointId:m.targetId,nodeId:m.sourceId,
      worldPosition:getWorldPos(source.byName.get(m.sourceId)),
      worldRotation:getWorldQuat(source.byName.get(m.sourceId))})),
    {sourceMapping:mappings});
  const [objBytes,rigBytes,weightsBytes]=await Promise.all([
    readFile(resolve(root,"apps/web/public/anatomy/makehuman-base.obj")),
    readFile(resolve(root,"apps/web/public/anatomy/makehuman-default.mhskel")),
    readFile(resolve(root,"apps/web/public/anatomy/makehuman-default_weights.mhw")),
  ]);
  const template=parseAnatomicalOBJ(objBytes.toString("utf8"),
    {includeGroups:["body"]});
  // Same production MakeHuman skin/weights/forearm & shoulder helper setup
  // used by Studio, not the standalone C2 diagnostic rig mesh.
  const human=bindTemplateToSemanticRig(template,{
    rig:JSON.parse(rigBytes.toString("utf8")),
    weights:JSON.parse(weightsBytes.toString("utf8")),
  });
  const spike=human.spike;
  let targetRig;
  const calibrationSha256=hash(Buffer.concat([objBytes,rigBytes,weightsBytes]));
  spike.character.root.updateMatrixWorld(true);
  targetRig=createHumanRestDescriptor(graph,calibrationSha256,
    graph.joints.map(j=>({targetJointId:j.id,nodeId:j.id,
      worldPosition:getWorldPos(spike.bones.get(j.id)),
      worldRotation:getWorldQuat(spike.bones.get(j.id))})));
  const {AnatomicalFK}=await server.ssrLoadModule(
    "/apps/web/src/characters/geometry/AnatomicalFK.ts");
  const {HumanPoseCorrectives}=await server.ssrLoadModule(
    "/apps/web/src/characters/geometry/HumanPoseCorrectives.ts");
  // Use the exact production Studio FK/helper-correction path: direct bone
  // quaternion assignment misses proximal-forearm twist and shoulder skinning.
  const fk=new AnatomicalFK(graph,spike.bones,{
    jawTipWorldRest:human.jawTipWorldRest,
    forearmSkinBones:spike.forearmSkinBones,
    shoulderSkinBones:spike.shoulderSkinBones,
  });
  const correctives=new HumanPoseCorrectives(human);
  const sampleMesh=()=>{
    // Numerical CHECK only: actual skinned MakeHuman body vertices.
    // Deformation quality still requires owner-reviewed Chromium rendering.
    spike.character.root.updateMatrixWorld(true);
    human.mesh.updateMatrixWorld(true);
    human.mesh.skeleton.update();
    const positions=human.mesh.geometry.getAttribute("position");
    let nonfinite=0,maxDeformedDistanceMeters=0,lowestVertexMeters=Infinity;
    const vertex=new THREE.Vector3(),base=new THREE.Vector3();
    const stride=Math.max(1,Math.floor(positions.count/800));
    for(let i=0;i<positions.count;i+=stride){
      base.fromBufferAttribute(positions,i);
      human.mesh.applyBoneTransform(i,vertex.copy(base));
      if(![vertex.x,vertex.y,vertex.z].every(Number.isFinite)){nonfinite++;continue;}
      maxDeformedDistanceMeters=Math.max(maxDeformedDistanceMeters,vertex.distanceTo(base));
      lowestVertexMeters=Math.min(lowestVertexMeters,vertex.y);
    }
    if(nonfinite||maxDeformedDistanceMeters>2.5)
      throw Error("Invalid MakeHuman skinned deformation "+JSON.stringify({
        nonfinite,maxDeformedDistanceMeters,
      }));
    return {nonfinite,maxDeformedDistanceMeters,lowestVertexMeters};
  };
  const applySkinnedPose=pose=>{
    fk.applyRestDeltas(pose);
    correctives.applyAnimationSamples(pose);
  };
  // Source mesh is used for numerical validation; canonical baked clips ship.
  // Freeze all nested quaternions/frames once. All three animation stacks
  // share this identical, immutable calibration; no per-clip knobs exist.
  const deepFreeze=o=>{
    if(o&&typeof o==="object"&&!Object.isFrozen(o)){
      Object.values(o).forEach(v=>deepFreeze(v));
      Object.freeze(o);
    }
    return o;
  };
  const profile=deepFreeze(createRetargetProfile(sourceRig,targetRig,mappings));
  if(profile.calibrations.length!==49)throw Error("Incomplete Kevin profile");
  const jointCorrespondenceReport=buildKevinJointCorrespondenceReport({
    sourceBones:source.rest,sourceFrameJoints:sourceRig.joints,
    targetJoints:targetRig.joints,mappings,profile,
  });
  const clipAuditEntries=[];
  const immutableProfile=JSON.stringify(profile)+"\n";
  const profileSha256=hash(immutableProfile);
  if(c63){
    // All movements share exactly the original three-clip rig profile.
    // Reject silent recalibration rather than baking incompatible directions.
    const reference=await readFile(resolve(root,
      "assets/animations/studio-v1/kevin/profile.json"),"utf8");
    if(reference!==immutableProfile)
      throw Error("Kevin C6.3 source retarget profile differs from accepted 3-clip profile");
  }
  const generated={ "profile.json":immutableProfile };
  const entries=[];
  for(const input of inputs){
    // FBXLoader owns pre/post rotations, Euler order and axis/unit conversion.
    // Sample every distinct authored key time rather than inventing sinusoids.
    const nativeTimes=input.clip.tracks.flatMap(track=>[...track.times])
      .map(t=>Math.round(t*1e7)/1e7)
      .filter(t=>t>=0&&t<input.clip.duration);
    const distinctNativeTimes=[...new Set(nativeTimes)].sort((a,b)=>a-b);
    const auditSampleTimes=auditReportPath
      ?[0,0.25,0.5,0.75,1].map(fraction=>input.clip.duration*fraction):[];
    // Independent acceptance samples every authored key boundary and every
    // adjacent-key midpoint, plus normalized timeline landmarks. The five
    // skinned-mesh samples remain a separate, bounded deformation check.
    const auditMidpointTimes=auditReportPath
      ?distinctNativeTimes.slice(1).map((time,index)=>
        (distinctNativeTimes[index]+time)/2):[];
    const times=[...new Set([0,input.clip.duration,...distinctNativeTimes,
      ...auditMidpointTimes,...auditSampleTimes])]
      .sort((a,b)=>a-b);
    if(times[0]!==0||times.at(-1)!==input.clip.duration ||
      (auditReportPath?times.length>4096:times.length*49>8192))
      throw Error("Source exceeds safe "+(auditReportPath?"audit sample":"canonical key")+
        " budget for "+input.id+": "+times.length+" synchronized samples");
    const mixer=new THREE.AnimationMixer(input.scene);
    const offsets=[],fullWorldOffsets=[],trajectoryRotations=[];let firstPelvis,firstSourceRoot,firstHipRotation;
    const sourceRootBone=input.byName.get("B-root");
    if(!sourceRootBone)throw Error("Missing source B-root for "+input.path);
    const action=mixer.clipAction(input.clip);
    action.play();action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;
    const values=new Map(mappings.map(m=>[m.targetId,[]]));
    const skinnedSourceSamples=[];
    const residualSamples=[];
    const restMotionDecompositionSamples=[];
    const handPropSamples=[];
    const gripFrameSamples=[];
    for(const t of times){
      mixer.setTime(t);
      input.scene.updateMatrixWorld(true);
      const sourceRotations=new Map(mappings.map(m=>
        [m.sourceId,getWorldQuat(input.byName.get(m.sourceId))]));
      for(const m of mappings){
        const q=sourceRotations.get(m.sourceId);
        if(!q||q.length!==4||!q.every(Number.isFinite)||
          Math.abs(Math.hypot(...q)-1)>1e-5){
          const bone=input.byName.get(m.sourceId);
          throw Error("Invalid world-space source rotation "+JSON.stringify({
            clip:input.id,time:t,source:m.sourceId,target:m.targetId,
            quaternion:q,boneName:bone?.name,localQuaternion:bone?.quaternion.toArray(),
            worldScale:bone?.getWorldScale(new THREE.Vector3()).toArray(),
          }));
        }
      }
      const pose=retargetWorldPose(profile,targetRig,sourceRotations,
        sourceRig.identitySha256,"source-anatomical");
      for(const p of pose)values.get(p.jointId).push([...p.rotation]);
      const pelvis=getWorldPos(input.byName.get("B-hips"));
      if(!firstPelvis)firstPelvis=pelvis;
      if(!firstSourceRoot)firstSourceRoot=getWorldPos(sourceRootBone);
      const sourceHipWorldRotation=new THREE.Quaternion(...getWorldQuat(input.byName.get("B-hips")));
      if(!firstHipRotation)firstHipRotation=sourceHipWorldRotation.clone();
      const motionRotation=sourceHipWorldRotation.clone().multiply(
        firstHipRotation.clone().invert()).normalize();
      trajectoryRotations.push(motionRotation.toArray());
      const delta=new THREE.Vector3(...pelvis).sub(new THREE.Vector3(...firstPelvis));
      const offset=[delta.x,delta.y,0]; // Z travel remains gameplay-authoritative.
      offsets.push(offset);
      fullWorldOffsets.push(delta.toArray());
      const shouldSampleForSkin=auditReportPath
        ?auditSampleTimes.some(sampleTime=>Math.abs(sampleTime-t)<1e-7)
        :[0,Math.floor(times.length/4),Math.floor(times.length/2),
          Math.floor(3*times.length/4),times.length-1].includes(times.indexOf(t));
      // Residuals are evaluated at every authored key and every adjacent-key
      // midpoint, not only at five normalized samples. This keeps the
      // independent motion report sensitive to short wrist/finger/contact
      // events while bounding expensive skinned-surface sampling separately.
      if(auditReportPath||shouldSampleForSkin){
        const sampledPose=pose.map(p=>p.jointId===rig.rootJointId &&
          !referenceOnly && input.rootMotion!=="locked"?{...p,translation:offset}:p);
        try {
          applySkinnedPose(sampledPose);
          if(shouldSampleForSkin){
            const actual=sampleMesh();
            skinnedSourceSamples.push({timeSeconds:t,...actual});
          }
          if(auditReportPath){
            const sourceCurrent=mappings.map(mapping=>{
              const bone=input.byName.get(mapping.sourceId);
              return {id:mapping.sourceId,position:getWorldPos(bone),
                rotation:getWorldQuat(bone)};
            });
            const targetCurrent=mappings.map(mapping=>{
              const bone=spike.bones.get(mapping.targetId);
              return {id:mapping.targetId,position:getWorldPos(bone),
                rotation:getWorldQuat(bone)};
            });
            residualSamples.push(measureKevinRetargetSample({
              timeSeconds:t,sourceCurrent,targetCurrent,
              sourceRest:input.rest,targetRest:targetRig.joints,
              mappings,profile,
            }));
            restMotionDecompositionSamples.push(measureKevinRestMotionDecomposition({
              timeSeconds:t,sourceCurrent,targetCurrent,
              sourceRest:input.rest,targetRest:targetRig.joints,
              sourceFrameJoints:sourceRig.joints,mappings,profile,
            }));
            const sourcePropBones = ["B-hand.L", "B-hand.R", "B-handProp.L", "B-handProp.R"]
              .map(id => {
                const bone = input.byName.get(id);
                return bone ? {
                  id,
                  parentId: bone.parent?.isBone ? originalKevinBoneName(bone.parent) : null,
                  position: getWorldPos(bone),
                  rotation: getWorldQuat(bone),
                } : null;
              }).filter(Boolean);
            const handPropSample=measureKevinHandPropSample({
              timeSeconds:t,sourceBones:sourcePropBones,
            });
            handPropSamples.push(handPropSample);
            const targetGripFrames=["left","right"].map(targetSide=>{
              const wristJoint=graph.joints.find(j=>j.role==="wrist_"+targetSide);
              const palmJoint=graph.joints.find(j=>j.role==="palm_"+targetSide);
              const socket=graph.sockets.find(s=>s.purpose==="primary_grip"&&
                s.parentJointId===palmJoint?.id);
              const wrist=wristJoint&&spike.bones.get(wristJoint.id);
              const palm=palmJoint&&spike.bones.get(palmJoint.id);
              return wrist&&palm&&socket?{
                targetSide,wristId:wristJoint.id,palmId:palmJoint.id,
                socketId:socket.id,
                wristWorldPosition:getWorldPos(wrist),
                wristWorldRotation:getWorldQuat(wrist),
                palmWorldPosition:getWorldPos(palm),
                palmWorldRotation:getWorldQuat(palm),
                socketLocalPosition:socket.localTranslation,
                socketLocalRotation:socket.localQuaternion,
              }:null;
            }).filter(Boolean);
            gripFrameSamples.push(measureKevinGripFrameCorrespondence({
              sourceSample:handPropSample,targetFrames:targetGripFrames,
            }));
          }
        } catch(cause) {
          const rootNow=getWorldPos(sourceRootBone);
          const hipBone=input.byName.get("B-hips");
          throw new Error("Kevin skinned pose rejected "+JSON.stringify({
            clip:input.id,sourceFile:input.path,timeSeconds:t,
            hipParentName:hipBone.parent?.name,
            rootInitialMeters:firstSourceRoot,rootNowMeters:rootNow,
            rootDeltaMeters:rootNow.map((v,i)=>v-firstSourceRoot[i]),
            hipInitialMeters:firstPelvis,hipNowMeters:pelvis,
            hipDeltaMeters:delta.toArray(),hipLocalMeters:hipBone.position.toArray(),
            hipWorldQuaternion:getWorldQuat(hipBone),
            presentationOffsetMeters:offset,
          })+" cause="+String(cause));
        }
      }

    }
    mixer.stopAllAction();
    const tracks=[];
    const seams=[];
    for(const m of mappings){
      const keys=values.get(m.targetId);
      for(let i=1;i<keys.length;i++)
        if(keys[i-1].reduce((a,v,j)=>a+v*keys[i][j],0)<0)
          keys[i]=keys[i].map(v=>-v);
      const first=keys[0],last=keys.at(-1);
      const dot=Math.min(1,Math.abs(first.reduce((a,v,j)=>a+v*last[j],0)));
      const degrees=2*Math.acos(dot)*180/Math.PI;
      seams.push({jointId:m.targetId,seamDegrees:degrees});
      // No replacement of source endpoints, and no per-clip bone fix.
      if(!auditReportPath)tracks.push({jointId:m.targetId,channel:"rotation",
        timesSeconds:times,values:keys});
    }
    const locked=input.rootMotion==="locked";
    if(auditReportPath){
      clipAuditEntries.push({
        id:input.id,sourceFile:input.path,sourceSha256:input.fbxSha256,
        durationSeconds:input.clip.duration,rootMotion:input.rootMotion,
        behavior:input.behavior ?? "unclassified",
        sampledKeyCount:times.length,
        residualSampling:{
          strategy:"all distinct FBX key times plus adjacent-key midpoints and normalized 0/25/50/75/100 percent landmarks",
          residualSampleCount:residualSamples.length,
          skinnedSurfaceSampleCount:skinnedSourceSamples.length,
        },
        // Keep only distributions and worst-joint evidence in the report.
        // Raw samples remain transient and are not redundantly serialized.
        residualSummary:summarizeKevinRetargetSamples(residualSamples),
        restMotionDecomposition:summarizeKevinRestMotionDecomposition(restMotionDecompositionSamples),
        sourceHandPropTrajectory:summarizeKevinHandPropSamples(handPropSamples),
        targetPrimaryGripFrameCorrespondence:summarizeKevinGripFrameCorrespondence(gripFrameSamples),
        sourceTrackAudit:input.trackAudit,
        sampledRealMakeHumanSkin:skinnedSourceSamples,
        firstToLastPoseAngularDisplacementDegrees:Math.max(...seams.map(s=>s.seamDegrees)),
      });
    }
    if(!auditReportPath){
    if(!locked&&!referenceOnly)tracks.push({jointId:rig.rootJointId,channel:"translation",
      timesSeconds:times,values:offsets});
    const clip={schemaVersion:1,id:input.id,rig,
      durationSeconds:input.clip.duration,
      source:{kind:"external",creator:"kevin-iglesias",
        revision:"human-basic-motions-free-fbx7700",
        license:"Unity Asset Store EULA",sha256:input.fbxSha256,
        origin:"https://assetstore.unity.com/packages/3d/animations/human-basic-motions-free-154271"},
      rootMotion:locked?"locked":"visual_only",
      layer:{mode:"base",jointMask:mappings.map(m=>m.targetId)},
      retarget:{mode:"rest_delta",authoredBindPoseId:rig.bindPoseId},
      tracks,contacts:[],
      // The 3 already accepted-for-review committed clips remain byte-for-byte
      // stable in normal mode. Full inventory mode stores full XYZ + heading
      // separately, including jumps. The Studio FK never consumes the travel.
      ...(referenceOnly?{rootTrajectory:{
        coordinates:rig.coordinates,
        origin:"source-hips-at-first-key",
        orientation:"reference-only",
        // Conservative until semantic review: do not invent a cyclic seam
        // for jumps, transitions or travelling RM recordings.
        behavior:c63?(input.behavior??"loop"):"one_shot",
        timesSeconds:times,
        positionsMeters:fullWorldOffsets,
        rotations:trajectoryRotations,
      }}:{})};
    const encoded=serializeAnimationClip(clip,graph)+"\n";
    parseAnimationClip(encoded,graph);
    const filename=input.id+".clip.json";
    if(c63&&initial.some(entry=>entry.id===input.id))continue;
    generated[filename]=encoded;
    entries.push({id:input.id,sourceFile:input.path,sourceSha256:input.fbxSha256,
      outputSha256:hash(encoded),keyCount:times.length,
      maxSeamDegrees:Math.max(...seams.map(s=>s.seamDegrees)),
      sampledRealMakeHumanSkin:skinnedSourceSamples,
      worstSeams:seams.sort((a,b)=>b.seamDegrees-a.seamDegrees).slice(0,6)});
    }
  }
  if(!auditReportPath)  generated["manifest.json"]=JSON.stringify({schemaVersion:1,
    sourceArchiveSha256:catalog.archiveSha256,developerInputSha256:archiveHash,sourceFamilyMaleClipCount:malePaths.length,
    immutableSourceRestSha256:source.restSha256,
    sourceModelSha256:hash(maleFBX),sourceBindEvidence,
    targetCalibrationSha256:calibrationSha256,profileSha256,
    entries,...(c63?{selection:"c63-directional-review"}:{}),
    distribution:"game-integrated-canonical-motion-resources"},null,2)+"\n";
  // Audit mode is read-only with respect to canonical animation assets.
  // It writes only the explicitly requested private JSON report.
  if(auditReportPath){
    const reportPath=resolve(auditReportPath);
    const auditReport={
      schemaVersion:1,
      kind:"kevin-basic-motions-full-retarget-audit",
      sourceArchiveSha256:archiveHash,
      sourceFamily:"Kevin male FBX 7700",
      sourceFamilyClipCount:malePaths.length,
      sourceBoneCount:source.bones.length,
      canonicalMappedJointCount:mappings.length,
      sourceRestSha256:source.restSha256,
      sourceBindEvidence,
      targetCalibrationSha256:calibrationSha256,
      profileSha256,
      coordinateConvention:{
        source:"Z-up, centimeters",
        target:"right-handed Y-up, +Z forward, meters",
        normalization:"one scene-level -90 degree X rotation and 0.01 scale before source pose evaluation",
      },
      sourceSkeleton:source.rest,
      targetSkeleton:targetRig.joints,
      jointCorrespondence:jointCorrespondenceReport,
      sourceClipTrackInventory:sourceTrackAudit,
      clips:clipAuditEntries,
      metricDefinitions:{
        angularResidualDegrees:"source-anatomical expected target world orientation versus actual target FK world orientation",
        endpointResidualMeters:"source and target joint positions relative to their respective pelvis positions",
        boneDirectionResidualDegrees:"source and target equivalent mapped-ancestor-to-joint world segment direction; target-only palm/foot helper joints are traversed before comparison",
        firstToLastPoseAngularDisplacementDegrees:"endpoint pose displacement only; not a loop seam unless behavior is explicitly loop",
        restMotionDecomposition:"independently compares source and target motion deltas relative to the retargeted source-rest baseline, pelvis-relative world-space translation deltas, rest-position and world-rotation residuals, and segment-length-normalized translation; does not call production retargetWorldPose",
        sourceHandPropTrajectory:"source B-handProp.L/R world transforms expressed relative to the corresponding deforming hand; records local position ranges and local orientation drift",
        targetPrimaryGripFrameCorrespondence:"source hand-prop local frames compared with target primary_grip semantic sockets expressed in the mapped wrist-local frame; Kevin .R maps to Trilok left and .L maps to right; numerical frame correspondence only, not skinned finger contact or rendered acceptance",
      },
      limitations:[
        "Source/target mesh silhouette correspondence is not measured by this report.",
        "Target morphology matrix beyond the default calibrated MakeHuman body is not evaluated.",
        "Source and target skinned surface contact/penetration is not measured here.",
        "FBXLoader evaluated track metadata does not independently validate every raw FBX pivot/pre-rotation semantic.",
        "Private source curve values and original FBX bytes are not included in the report.",
      ],
    };
    await mkdir(dirname(reportPath),{recursive:true});
    await writeFile(reportPath,JSON.stringify(auditReport,null,2)+"\n");
    console.log(JSON.stringify({
      auditReport:reportPath,sourceClipCount:sourceTrackAudit.length,
      retargetedClipCount:clipAuditEntries.length,
      mappedJointCount:mappings.length,profileSha256,
    }));
  }else if(write) {
    await mkdir(destination,{recursive:true});
    for(const [filename,data] of Object.entries(generated))
      await writeFile(resolve(destination,filename),data);
  }else{
    for(const [filename,data] of Object.entries(generated)){
      const committed=await readFile(resolve(destination,filename),"utf8");
      if(committed!==data)throw Error("Kevin bake drift: "+filename);
    }
  }
  correctives.dispose();
  human.dispose();
  if(!auditReportPath)console.log(JSON.stringify({profileSha256,mappedJointCount:49,
    clips:entries.map(({id,keyCount,maxSeamDegrees})=>({id,keyCount,maxSeamDegrees})),
    output:destination,verified:!write,gameIntegrated:true}));
}finally{await server.close();}
