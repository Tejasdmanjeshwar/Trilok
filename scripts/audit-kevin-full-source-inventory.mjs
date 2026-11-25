#!/usr/bin/env node
/**
 * Complete Kevin FREE source inventory across the five committed archives.
 * Animation-only sources are parsed, normalized and sampled without publishing
 * source bytes or assuming a female-to-male retarget profile.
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
  normalizeKevinFBXScene,originalKevinBoneName,stripKevinUnitScaleWrapperTrack,
} from "./lib/kevin-fbx-source.mjs";
import {detachUnboundKevinFbx7300LayerCurves} from "./lib/kevin-fbx7300-sanitize.mjs";
import {deriveVisualPelvisOffsets} from "./lib/kevin-visual-pelvis-offsets.mjs";
import {measureKevinSourceTargetResiduals} from "./lib/kevin-source-target-residuals.mjs";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const args=process.argv.slice(2);
const arg=name=>{const i=args.indexOf(name);return i>=0?args[i+1]:undefined;};
const archiveDir=resolve(arg("--archive-dir")??"");
const output=resolve(arg("--output")??"");
if(!arg("--archive-dir")||!arg("--output"))
  throw new Error("Usage: audit-kevin-full-source-inventory.mjs --archive-dir DIR --output FILE");
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const readZipEntry=(archive,entry)=>execFileSync("python3",["-c",
  "import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);n=sys.argv[2];i=z.getinfo(n);"
  +"assert not n.startswith('/') and '..' not in n.split('/') and i.file_size<33554432;"
  +"sys.stdout.buffer.write(z.read(i))",archive,entry],{maxBuffer:34*1024*1024});
const listZipEntries=archive=>execFileSync("python3",["-c",
  "import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);"
  +"sys.stdout.write('\\n'.join(i.filename for i in z.infolist() if not i.is_dir()))",
  archive],{maxBuffer:16*1024*1024}).toString("utf8").split("\n").filter(Boolean);
const pos=node=>node.getWorldPosition(new THREE.Vector3()).toArray();
const rot=node=>node.getWorldQuaternion(new THREE.Quaternion()).normalize().toArray();
const scale=node=>node.getWorldScale(new THREE.Vector3()).toArray();
const vector=value=>new THREE.Vector3(...value);
const quaternion=value=>new THREE.Quaternion(...value).normalize();
const angle=(a,b)=>THREE.MathUtils.radToDeg(a.angleTo(b));
const restSnapshot=byName=>[...byName.values()].map(node=>({
  name:originalKevinBoneName(node),
  parent:node.parent?.isBone?originalKevinBoneName(node.parent):null,
  position:pos(node),rotation:rot(node),scale:scale(node),
})).sort((a,b)=>a.name.localeCompare(b.name));
const inventoryTrack=(track,scene,mappedNames,sex)=>{
  const split=track.name.lastIndexOf(".");
  const rawNodeName=split>0?track.name.slice(0,split):track.name;
  const channel=split>0?track.name.slice(split+1):"unknown";
  const node=scene.getObjectByName(rawNodeName);
  const sourceNode=node?.isBone?originalKevinBoneName(node):rawNodeName;
  const stride=track.getValueSize(),values=Array.from(track.values);
  const componentRanges=Array.from({length:stride},(_,axis)=>{
    const component=values.filter((_,index)=>index%stride===axis);
    const first=component[0]??0;
    return {min:Math.min(...component),max:Math.max(...component),first,
      maxAbsDeltaFromFirst:Math.max(0,...component.map(value=>Math.abs(value-first)))};
  });
  const animated=componentRanges.some(range=>range.maxAbsDeltaFromFirst>1e-6);
  return {
    trackName:track.name,sourceNode,channel,keyCount:track.times.length,
    startTimeSeconds:track.times[0]??0,
    endTimeSeconds:track.times[track.times.length-1]??0,
    valueSize:stride,componentRanges,animated,
    interpolation:track.getInterpolation?.()??null,
    sourceNodeKind:node?.isBone?
      (mappedNames.has(sourceNode)?
        (sex==="male"?"mapped-C1-anatomical-name":"female-same-name-anatomical-candidate"):
        "unmapped-source-control-bone"):"non-bone-or-unresolved",
  };
};
const server=await createServer({root,appType:"custom",
  server:{middlewareMode:true},configFile:false,logLevel:"error"});
try{
  const {createAnatomyPreset}=await server.ssrLoadModule(
    "/packages/character-core/src/presets.ts");
  const {mapKevinMaleHumanoidJoints,validateKevinMaleRestLaterality}=
    await server.ssrLoadModule(
      "/apps/web/src/characters/animation/KevinHumanoidSkeletonAdapter.ts");
  const {createHumanRestDescriptor}=await server.ssrLoadModule(
    "/packages/character-core/src/retarget-human-frames.ts");
  const {createRetargetProfile,retargetWorldPose}=await server.ssrLoadModule(
    "/packages/character-core/src/retargeting.ts");
  const {parseAnatomicalOBJ,bindTemplateToSemanticRig}=
    await server.ssrLoadModule(
      "/apps/web/src/characters/geometry/AnatomicalTemplate.ts");
  const graph=createAnatomyPreset({archetype:"human"});
  const [objBytes,rigBytes,weightsBytes]=await Promise.all([
    readFile(resolve(root,"apps/web/public/anatomy/makehuman-base.obj")),
    readFile(resolve(root,"apps/web/public/anatomy/makehuman-default.mhskel")),
    readFile(resolve(root,"apps/web/public/anatomy/makehuman-default_weights.mhw")),
  ]);
  const template=parseAnatomicalOBJ(objBytes.toString("utf8"),{includeGroups:["body"]});
  const human=bindTemplateToSemanticRig(template,{
    rig:JSON.parse(rigBytes),weights:JSON.parse(weightsBytes)});
  const spike=human.spike;spike.character.root.updateMatrixWorld(true);
  const targetCalibrationSha256=hash(Buffer.concat([objBytes,rigBytes,weightsBytes]));
  const targetRig=createHumanRestDescriptor(graph,targetCalibrationSha256,
    graph.joints.map(j=>({targetJointId:j.id,nodeId:j.id,
      worldPosition:pos(spike.bones.get(j.id)),
      worldRotation:rot(spike.bones.get(j.id))})));
  const maleProfilesByRest=new Map();
  const combat=JSON.parse(await readFile(resolve(root,
    "assets/animations/sources/kevin-free-combat-references-v1.json"),"utf8"));
  const basic=JSON.parse(await readFile(resolve(root,
    "assets/animations/sources/kevin-basic-motions-v1.json"),"utf8"));
  if(combat.schemaVersion!==1||combat.packs?.length!==4||
    basic.schemaVersion!==1||basic.expectedMaleClipCount!==58)
    throw new Error("Unexpected Kevin source inventory catalog schema");
  const packs=[{id:"kevin-basic-motions",originalArchive:"Human Basic Motions FREE.zip",
    archiveSha256:basic.archiveSha256,archiveBytes:null,fbxVersions:[basic.fbxVersion]},
    ...combat.packs.map(p=>({id:p.id,originalArchive:p.originalArchive,
      archiveSha256:p.archiveSha256,archiveBytes:p.archiveBytes,
      fbxVersions:p.animationFbxVersions}))];
  const archives=[],uniqueBySex=new Map([["male",new Map()],["female",new Map()]]);
  const pathCounts={male:0,female:0};
  for(const pack of packs){
    const archive=resolve(archiveDir,pack.originalArchive);
    const bytes=await readFile(archive);
    const archiveSha256=hash(bytes);
    if(archiveSha256!==pack.archiveSha256||
      (pack.archiveBytes!==null&&bytes.byteLength!==pack.archiveBytes))
      throw new Error("Kevin source archive integrity mismatch: "+pack.originalArchive);
    const names=listZipEntries(archive);
    const matching=names.map(name=>{
      const match=name.match(/(?:^|\/)Animations\/(Male|Female)\/(.+\.fbx)$/i);
      return match?{name,sex:match[1].toLowerCase()}:null;
    }).filter(Boolean);
    const stats={id:pack.id,archive:pack.originalArchive,archiveSha256,
      animationFbxPaths:{male:0,female:0},uniqueHashes:{male:0,female:0}};
    for(const item of matching){
      pathCounts[item.sex]++;
      stats.animationFbxPaths[item.sex]++;
      const fbxBytes=readZipEntry(archive,item.name);
      const sourceSha256=hash(fbxBytes);
      const version=fbxBytes.readUInt32LE(23);
      if(!pack.fbxVersions.includes(version)||![7300,7700].includes(version))
        throw new Error("Unexpected FBX version in "+pack.originalArchive+":"+item.name);
      const key=item.sex+"/"+sourceSha256;
      const prior=uniqueBySex.get(item.sex).get(sourceSha256);
      if(prior){
        prior.paths.push({archive:pack.originalArchive,pack:pack.id,file:item.name});
      }else{
        uniqueBySex.get(item.sex).set(sourceSha256,{
          sex:item.sex,sourceSha256,fbxVersion:version,bytes:fbxBytes,
          paths:[{archive:pack.originalArchive,pack:pack.id,file:item.name}],
        });
        stats.uniqueHashes[item.sex]++;
      }
    }
    archives.push(stats);
  }

  const maleFiles=[...uniqueBySex.get("male").values()];
  const femaleFiles=[...uniqueBySex.get("female").values()];
  const expected={malePaths:257,maleUnique:200,femalePaths:257,femaleUnique:199};
  if(pathCounts.male!==expected.malePaths||maleFiles.length!==expected.maleUnique||
    pathCounts.female!==expected.femalePaths||femaleFiles.length!==expected.femaleUnique)
    throw new Error("Kevin source inventory count mismatch: "+
      JSON.stringify({pathCounts,maleUnique:maleFiles.length,femaleUnique:femaleFiles.length,expected}));

  const records=[];
  const restRepresentatives={male:new Map(),female:new Map()};
  const mappedNamesBySex={male:new Set(),female:new Set()};
  const files=[...maleFiles,...femaleFiles];
  for(let index=0;index<files.length;index++){
    const file=files[index],version=file.fbxVersion;
    const inspected=version===7300?detachUnboundKevinFbx7300LayerCurves(file.bytes):
      {bytes:file.bytes,detachedUnboundCurveNodes:0};
    const sourceBytes=inspected.bytes;
    const scene=new FBXLoader().parse(sourceBytes.buffer.slice(
      sourceBytes.byteOffset,sourceBytes.byteOffset+sourceBytes.byteLength),"");
    const byName=normalizeKevinFBXScene(scene,{
      fbxVersion:version,validateMaleRest:file.sex==="male"});
    if(scene.animations.length!==1||!scene.animations[0]||
      !Number.isFinite(scene.animations[0].duration)||scene.animations[0].duration<=0)
      throw new Error("Expected one usable animation in "+file.paths[0].file);
    const repair=stripKevinUnitScaleWrapperTrack(scene.animations[0],scene);
    const animation=repair.animation;
    const names=[...byName.keys()];
    if(names.length!==56)throw new Error("Kevin source skeleton is not 56 bones");
    const mappings=mapKevinMaleHumanoidJoints(graph,names);
    if(mappings.length!==49)throw new Error("Kevin source anatomical name mapping is incomplete");
    for(const mapping of mappings)mappedNamesBySex[file.sex].add(mapping.sourceId);
    const rest=restSnapshot(byName);
    const restSha256=hash(Buffer.from(JSON.stringify(rest)));
    const firstPack=file.paths[0].pack;
    if(!restRepresentatives[file.sex].has(firstPack))
      restRepresentatives[file.sex].set(firstPack,{rest,restSha256});
    const sourceParents=new Map([...byName].map(([name,bone])=>[
      name,bone.parent?.isBone?originalKevinBoneName(bone.parent):null,
    ]));
    const sourceTransformSamples=[];
    const sourceRootPositions=[],sourcePelvisPositions=[];
    const trackInventory=animation.tracks.map(track=>
      inventoryTrack(track,scene,new Set(mappings.map(m=>m.sourceId)),file.sex));
    const channelCounts=trackInventory.reduce((counts,track)=>{
      counts[track.channel]=(counts[track.channel]??0)+1;return counts;
    },{});
    const unmappedAnimatedNodes=[...new Set(trackInventory
      .filter(track=>track.animated&&track.sourceNodeKind==="unmapped-source-control-bone")
      .map(track=>track.sourceNode))].sort();
    const times=[...new Set([0,animation.duration,
      ...animation.tracks.flatMap(track=>Array.from(track.times))
        .map(time=>Math.round(time*1e7)/1e7)
        .filter(time=>time>=0&&time<animation.duration)])].sort((a,b)=>a-b);
    if(times.length<2||times.length*56>150000)
      throw new Error("Kevin source sample set is invalid/oversized: "+file.paths[0].file);
    const restByName=new Map(rest.map(j=>[j.name,j]));
    const boneStats=new Map([...byName.keys()].map(name=>[name,{
      sourceNode:name,maxWorldPositionDisplacementMeters:0,
      maxWorldAngularDisplacementDegrees:0,maxWorldScaleDelta:0,
    }]));
    const mixer=new THREE.AnimationMixer(scene);
    const action=mixer.clipAction(animation);action.play();
    action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;
    for(const time of times){
      mixer.setTime(time);scene.updateMatrixWorld(true);
      if(file.sex==="male"){
        sourceTransformSamples.push(new Map(mappings.map(mapping=>{
          const bone=byName.get(mapping.sourceId);
          return [mapping.sourceId,{position:pos(bone),rotation:rot(bone)}];
        })));
        sourceRootPositions.push(pos(byName.get("B-root")));
        sourcePelvisPositions.push(pos(byName.get("B-hips")));
      }
      for(const [name,bone] of byName){
        const restPose=restByName.get(name);
        const stats=boneStats.get(name);
        const position=pos(bone),rotation=rot(bone),worldScale=scale(bone);
        stats.maxWorldPositionDisplacementMeters=Math.max(
          stats.maxWorldPositionDisplacementMeters,
          vector(position).distanceTo(vector(restPose.position)));
        stats.maxWorldAngularDisplacementDegrees=Math.max(
          stats.maxWorldAngularDisplacementDegrees,
          angle(quaternion(rotation),quaternion(restPose.rotation)));
        stats.maxWorldScaleDelta=Math.max(stats.maxWorldScaleDelta,
          ...worldScale.map((value,axis)=>Math.abs(value-restPose.scale[axis])));
      }
    }
    mixer.stopAllAction();mixer.uncacheRoot(scene);
    const stats=[...boneStats.values()];
    const byRole=name=>boneStats.get(name)??null;
    const root=byRole("B-root"),pelvis=byRole("B-hips");
    const rootMoves=!!root&&(root.maxWorldPositionDisplacementMeters>1e-5||
      root.maxWorldAngularDisplacementDegrees>1e-4||root.maxWorldScaleDelta>1e-5);
    const rootMotionPolicy=rootMoves?"actor-root-motion":
      pelvis&&pelvis.maxWorldPositionDisplacementMeters>.0001?
        "visual-pelvis-motion":"locked";
    let sourceToTargetResiduals=null;
    if(file.sex==="male"){
      validateKevinMaleRestLaterality(rest.map(j=>({id:j.name,worldPosition:j.position})));
      let profileRecord=maleProfilesByRest.get(restSha256);
      if(!profileRecord){
        const sourceRestByName=new Map(rest.map(j=>[j.name,j]));
        const sourceRig=createHumanRestDescriptor(graph,restSha256,
          mappings.map(mapping=>({targetJointId:mapping.targetId,nodeId:mapping.sourceId,
            worldPosition:sourceRestByName.get(mapping.sourceId).position,
            worldRotation:sourceRestByName.get(mapping.sourceId).rotation})),
          {sourceMapping:mappings});
        const profile=createRetargetProfile(sourceRig,targetRig,mappings);
        if(profile.calibrations.length!==49)
          throw new Error("Incomplete full-source Kevin C1 retarget profile");
        profileRecord={profile,sourceRigSha256:sourceRig.identitySha256};
        maleProfilesByRest.set(restSha256,profileRecord);
      }
      const {profile,sourceRigSha256}=profileRecord;
      let rootTranslations=times.map(()=>[0,0,0]);
      let rootTranslationPolicy="actor-root-motion-not-folded-into-visual-pelvis";
      let pelvisOffsetError=null;
      if(!rootMoves){
        try{
          const derived=deriveVisualPelvisOffsets(sourcePelvisPositions);
          rootTranslations=derived.offsets;
          rootTranslationPolicy=derived.hasMotion?"visual-pelvis-offset-derived":"locked";
        }catch(error){
          pelvisOffsetError=String(error?.message??error);
          rootTranslationPolicy="not-applied-over-canonical-0.25m-bound";
        }
      }
      const residualRows=sourceTransformSamples.map((sourceJoints,ti)=>{
        const rotations=new Map(mappings.map(mapping=>[
          mapping.targetId,sourceJoints.get(mapping.sourceId).rotation,
        ]));
        const targetSamples=retargetWorldPose(profile,targetRig,rotations,
          sourceRigSha256,"source-anatomical");
        const residual=measureKevinSourceTargetResiduals({sourceJoints,sourceParents,
          targetRig,mappings,calibrations:profile.calibrations,
          samples:targetSamples,rootTranslation:rootTranslations[ti]});
        return {timeSeconds:times[ti],...residual};
      });
      const allJoints=residualRows.flatMap(row=>row.joints);
      const maxOf=values=>values.length?Math.max(...values):null;
      const maxWorldOrientationResidualDegrees=maxOf(allJoints
        .map(j=>j.worldOrientationResidualDegrees).filter(Number.isFinite));
      const maxSegmentAxisResidualDegrees=maxOf(allJoints
        .map(j=>j.segmentAxisResidualDegrees).filter(Number.isFinite));
      const maxAbsSegmentLengthDeltaMeters=maxOf(allJoints
        .map(j=>j.segmentLengthDeltaMeters).filter(Number.isFinite).map(Math.abs));
      if(maxWorldOrientationResidualDegrees===null||
        maxWorldOrientationResidualDegrees>0.01)
        throw new Error("Full male source-to-target orientation residual exceeds 0.01deg: "+
          file.paths[0].file+" ("+maxWorldOrientationResidualDegrees+")");
      const hierarchyMismatches=[...new Map(residualRows
        .flatMap(row=>row.hierarchyMismatches)
        .map(m=>[m.sourceId+"/"+m.targetId,m])).values()];
      const jointAggregates=new Map();
      for(const row of residualRows)for(const joint of row.joints){
        let aggregate=jointAggregates.get(joint.targetId);
        if(!aggregate){aggregate={sourceId:joint.sourceId,targetId:joint.targetId,
          sourceParentId:joint.sourceParentId,targetParentId:joint.targetParentId,
          parentMappingConsistent:joint.parentMappingConsistent,sampleCount:0,
          maxWorldOrientationResidualDegrees:0,maxSegmentAxisResidualDegrees:null,
          maxAbsSegmentLengthDeltaMeters:null,meanSegmentLengthDeltaMeters:null,
          segmentLengthDeltaSumMeters:0};jointAggregates.set(joint.targetId,aggregate);}
        aggregate.sampleCount++;
        aggregate.maxWorldOrientationResidualDegrees=Math.max(
          aggregate.maxWorldOrientationResidualDegrees,joint.worldOrientationResidualDegrees);
        if(Number.isFinite(joint.segmentAxisResidualDegrees))
          aggregate.maxSegmentAxisResidualDegrees=Math.max(
            aggregate.maxSegmentAxisResidualDegrees??0,joint.segmentAxisResidualDegrees);
        if(Number.isFinite(joint.segmentLengthDeltaMeters)){
          aggregate.maxAbsSegmentLengthDeltaMeters=Math.max(
            aggregate.maxAbsSegmentLengthDeltaMeters??0,Math.abs(joint.segmentLengthDeltaMeters));
          aggregate.segmentLengthDeltaSumMeters+=joint.segmentLengthDeltaMeters;
        }
      }
      for(const aggregate of jointAggregates.values()){
        const segmentSamples=allJoints.filter(j=>j.targetId===aggregate.targetId&&
          Number.isFinite(j.segmentLengthDeltaMeters)).length;
        aggregate.meanSegmentLengthDeltaMeters=segmentSamples?
          aggregate.segmentLengthDeltaSumMeters/segmentSamples:null;
        delete aggregate.segmentLengthDeltaSumMeters;
      }
      sourceToTargetResiduals={sampleCount:residualRows.length,
        sampling:"all-distinct-source-key-times",rootTranslationPolicy,pelvisOffsetError,
        maxWorldOrientationResidualDegrees,maxSegmentAxisResidualDegrees,
        maxAbsSegmentLengthDeltaMeters,hierarchyMismatches,
        joints:[...jointAggregates.values()],
        sampleMaxima:residualRows.map(row=>({timeSeconds:row.timeSeconds,
          maxWorldOrientationResidualDegrees:row.maxWorldOrientationResidualDegrees,
          maxSegmentAxisResidualDegrees:row.maxSegmentAxisResidualDegrees,
          maxAbsSegmentLengthDeltaMeters:row.maxAbsSegmentLengthDeltaMeters,
          hierarchyMismatchCount:row.hierarchyMismatches.length}))};
    }
    records.push({
      sex:file.sex,sourceSha256:file.sourceSha256,fbxVersion:version,
      sourcePaths:file.paths,restSha256,sourceBoneCount:byName.size,
      mappedAnatomicalNameCount:mappings.length,
      mappingPolicy:file.sex==="male"?"male C1 name mapping; rest-profile checked separately":
        "name-only anatomical correspondence; no male target rest profile or retarget applied",
      durationSeconds:animation.duration,sampleCount:times.length,
      sourceTrackCount:trackInventory.length,channelCounts,
      nonRotationTrackCount:trackInventory.filter(t=>!["quaternion","rotation"].includes(t.channel)).length,
      unmappedAnimatedNodes,removedUnitScaleTracks:repair.removed,
      detachedUnbound7300CurveNodes:inspected.detachedUnboundCurveNodes,
      rootMotionPolicy,sourceToTargetResiduals,
      controlNodeMotion:{
        root,pelvis,spineProxy:byRole("B-spineProxy"),
        handPropLeft:byRole("B-handProp.L"),handPropRight:byRole("B-handProp.R"),
        jaw:byRole("B-jaw"),thumb03Left:byRole("B-thumb03.L"),
        thumb03Right:byRole("B-thumb03.R"),
      },
      boneMotion:stats,
      tracks:trackInventory,
    });
    scene.traverse(object=>{
      if(object.geometry)object.geometry.dispose();
      if(object.material){
        const materials=Array.isArray(object.material)?object.material:[object.material];
        for(const material of materials)material.dispose();
      }
    });
    if((index+1)%25===0)
      process.stdout.write("Audited "+(index+1)+"/"+files.length+" unique Kevin FBXs\n");
  }

  const restComparisons=[];
  for(const pack of packs){
    const male=restRepresentatives.male.get(pack.id);
    const female=restRepresentatives.female.get(pack.id);
    if(!male||!female)continue;
    const maleByName=new Map(male.rest.map(j=>[j.name,j]));
    const femaleByName=new Map(female.rest.map(j=>[j.name,j]));
    const joints=[...mappedNamesBySex.male].filter(name=>
      maleByName.has(name)&&femaleByName.has(name)).map(name=>{
        const a=maleByName.get(name),b=femaleByName.get(name);
        return {sourceJoint:name,
          restPositionDifferenceMeters:vector(a.position).distanceTo(vector(b.position)),
          restWorldAngularDifferenceDegrees:angle(quaternion(a.rotation),quaternion(b.rotation))};
      });
    restComparisons.push({
      pack:pack.id,comparison:"male-vs-female source rest only; no cross-sex retarget",
      mappedJointCount:joints.length,
      maxRestPositionDifferenceMeters:Math.max(...joints.map(j=>j.restPositionDifferenceMeters)),
      maxRestWorldAngularDifferenceDegrees:Math.max(...joints.map(j=>j.restWorldAngularDifferenceDegrees)),
      joints,
    });
  }
  const uniqueRestProfiles={male:{},female:{}};
  for(const sex of ["male","female"]){
    for(const record of records.filter(r=>r.sex===sex)){
      uniqueRestProfiles[sex][record.restSha256]=
        (uniqueRestProfiles[sex][record.restSha256]??0)+1;
    }
  }
  const report={
    schemaVersion:1,kind:"kevin-full-source-inventory-and-channel-audit",
    license:"Unity Asset Store EULA",
    archiveIntegrity:"all five committed main-branch archives SHA-256 verified",
    totals:{maleAnimationPaths:pathCounts.male,maleUniqueSourceHashes:maleFiles.length,
      femaleAnimationPaths:pathCounts.female,femaleUniqueSourceHashes:femaleFiles.length,
      uniqueFBXFilesParsed:records.length},
    archives,uniqueRestProfiles,restComparisons,
    maleRetargetProfileCount:maleProfilesByRest.size,
    maleSourceToTargetResiduals:{sampledUniqueClips:records.filter(r=>r.sex==="male"&&r.sourceToTargetResiduals).length,
      maxWorldOrientationResidualDegrees:Math.max(...records.filter(r=>r.sourceToTargetResiduals)
        .map(r=>r.sourceToTargetResiduals.maxWorldOrientationResidualDegrees)),
      maxSegmentAxisResidualDegrees:Math.max(...records.filter(r=>r.sourceToTargetResiduals)
        .map(r=>r.sourceToTargetResiduals.maxSegmentAxisResidualDegrees??0)),
      maxAbsSegmentLengthDeltaMeters:Math.max(...records.filter(r=>r.sourceToTargetResiduals)
        .map(r=>r.sourceToTargetResiduals.maxAbsSegmentLengthDeltaMeters??0))},
    sourceNodeSemantics:{
      mappedAnatomicalNameCount:49,
      unmappedSourceNodes:["B-root","B-spineProxy","B-handProp.L","B-handProp.R",
        "B-jaw","B-thumb03.L","B-thumb03.R"],
      note:"Female records use name correspondence for inventory only; no male rest profile or retarget result is applied.",
    },
    files:records,
    limitations:[
      "Animation-only FBXs do not establish source skinned-body surface equivalence.",
      "Female source transforms are inventoried and compared to female source rest only; no female C1 target rest profile is claimed.",
      "Weapon helper trajectories are recorded as source transforms; rendered hand/prop contact remains a separate runtime acceptance test.",
    ],
  };
  const outputDir=dirname(output);await mkdir(outputDir,{recursive:true});
  await writeFile(output,JSON.stringify(report,null,2)+"\n");
  const summary=[
    "# Kevin full source inventory and channel audit",
    "",
    "- Male animation FBX paths: "+pathCounts.male+" (unique hashes: "+maleFiles.length+")",
    "- Female animation FBX paths: "+pathCounts.female+" (unique hashes: "+femaleFiles.length+")",
    "- Unique FBX files parsed: "+records.length,
    "- Male/female source rest comparisons: "+restComparisons.length+" pack representatives",
    "- Female retargeting: not claimed; female source rest profile remains separate.",
    "",
    "| Pack | Male paths | Female paths | Male unique | Female unique |",
    "|---|---:|---:|---:|---:|",
    ...archives.map(a=>"| "+a.id+" | "+a.animationFbxPaths.male+" | "+
      a.animationFbxPaths.female+" | "+a.uniqueHashes.male+" | "+a.uniqueHashes.female+" |"),
    "",
    "The JSON ledger contains per-file SHA-256, rest signatures, all animation track/channel ranges, mapped/unmapped animated nodes, and sampled world-transform motion for B-root, B-hips, B-spineProxy, B-handProp.L/R, B-jaw and distal thumbs.",
    "",
    "This is source inventory and transform-channel evidence, not skinned-surface or weapon-contact acceptance.",
  ];
  const summaryText=summary.join("\n")+"\n";
  await writeFile(output.replace(/\.json$/,".md"),summaryText);
  if(process.env.GITHUB_STEP_SUMMARY)
    await writeFile(process.env.GITHUB_STEP_SUMMARY,summaryText,{flag:"a"});
  console.log(JSON.stringify({result:"KEVIN_FULL_SOURCE_INVENTORY_WRITTEN",
    output,totals:report.totals,restComparisons:restComparisons.length}));
}finally{
  await server.close();
}
