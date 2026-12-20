#!/usr/bin/env node
/**
 * C6.6 Mixamo pack baker: owner-supplied Mixamo animation packs (65-bone
 * humanoid rig, Y-up, centimetres) retargeted onto the SAME semantic
 * 49-joint rig with the SAME world-delta retarget and MakeHuman FK as the
 * Kevin and archery bakes (no second skeleton, no per-clip correction).
 *
 * node scripts/bake-c66-mixamo-packs.mjs --sources <folder> --write [--pack <id>]
 *   (CI: c66-mixamo-bake; <folder> holds the pack zips, never committed)
 * node scripts/bake-c66-mixamo-packs.mjs --sources <folder>   (verify the committed bake)
 *
 * Every clip plays over the whole body with the pelvis locked; the hip path
 * is the reference-only rootTrajectory ("loop" or "one_shot" from the source
 * catalog). One-shot attacks and spells get wind-up, strike (or release) and
 * recover markers from source hand speed relative to the hips, as for the
 * Kevin actions. Source catalog: assets/animations/sources/mixamo-packs-v1.json
 * (built by scripts/catalog-c66-mixamo-packs.py).
 */
import * as THREE from "three";
import {FBXLoader} from "three/addons/loaders/FBXLoader.js";
import {createServer} from "vite";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {existsSync} from "node:fs";
import {resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {readFbxBindPose} from "./lib/fbx-bind-pose.mjs";
import {deriveVisualPelvisOffsets} from "./lib/kevin-visual-pelvis-offsets.mjs";
import {measureKevinSourceTargetResiduals} from "./lib/kevin-source-target-residuals.mjs";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const sha=buffer=>createHash("sha256").update(buffer).digest("hex");
const arg=name=>{const i=process.argv.indexOf(name);return i>0?process.argv[i+1]:undefined;};
const write=process.argv.includes("--write");
const sources=arg("--sources");
const only=arg("--pack");
if(!sources)throw Error("--sources <folder with the pack zips> is required");
const REVISION="mixamo-packs-v1";
const pos=o=>o.getWorldPosition(new THREE.Vector3()).toArray();
const quat=o=>o.getWorldQuaternion(new THREE.Quaternion()).normalize().toArray();

/** Wind-up, strike/release and recover from source hand speed relative to
 * the hips (the Kevin action rule): wind-up when either hand first reaches
 * 10% of its peak speed, the peak, and recover once both hands stay under
 * 15% of the peak for 0.15 s. */
function handMarkers(id,kinds,times,frames){
  const duration=times[times.length-1];
  const relative=frames.map(frame=>{
    const hips=frame.get("Hips").position;
    return ["LeftHand","RightHand"].map(hand=>frame.get(hand).position.map((v,i)=>v-hips[i]));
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
  const at=t=>Math.round(t/duration*1000)/1000;
  const windup=speed.findIndex(v=>v>=.1*speed[peak]);
  let recover=-1;
  for(let i=peak+1;i<speed.length&&recover<0;i++){
    let still=true;
    for(let j=i;j<speed.length&&ts[j]<=ts[i]+HOLD;j++)if(speed[j]>=.15*speed[peak]){still=false;break;}
    if(still)recover=i;
  }
  const moments={windup:at(ts[windup]),strike:at(ts[peak]),release:at(ts[peak]),
    recover:recover<0?1:at(ts[recover])};
  return kinds.map(kind=>({kind,at:moments[kind]}));
}
/** The Mixamo pack FBX files carry a footer a byte longer than three's
 * FBXLoader expects: it decides where the node list ends by distance to the
 * end of the file, so it read the footer as a node ("Unknown property type").
 * Cut the bytes 160 after the top-level null record, where the loader stops;
 * nothing after that record is read. */
/** The FBX GlobalSettings UpAxis (0 x, 1 y, 2 z); 1 when not found. */
function fbxUpAxis(bytes){
  const at=bytes.indexOf(Buffer.from("UpAxis\x53"));
  if(at<0)return 1;
  // P: "UpAxis" "int" "Integer" "" value: skip the three strings after the name.
  let k=at+6;
  for(let i=0;i<3;i++){if(bytes[k]!==0x53)return 1;k+=5+bytes.readUInt32LE(k+1);}
  return bytes[k]===0x49?bytes.readInt32LE(k+1):1;
}
function trimFbxFooter(bytes){
  const big=bytes.readUInt32LE(23)>=7500;
  let o=27;
  for(;;){
    if(o+8>bytes.byteLength)throw Error("FBX node list runs past the file");
    const end=big?Number(bytes.readBigUInt64LE(o)):bytes.readUInt32LE(o);
    if(end===0)break;
    if(end<=o)throw Error("FBX node list goes backwards");
    o=end;
  }
  return bytes.subarray(0,Math.min(bytes.byteLength,o+(big?25:13)+160));
}
/**
 * Source grip calibration (C6.6 batch 3). In two-handed clips both source
 * fists hold one handle, so the line between them is the handle Mixamo's
 * weapon had. Under the world-delta retarget a direction fixed to a source
 * hand is fixed to the target wrist too, so that line, written in each
 * target wrist's local frame, is how a weapon sat in that hand for the whole
 * pack (and for the other Mixamo packs, made on the same rig). Frames count
 * when the fists are 5-30 cm apart; outliers more than 25 deg from the mean
 * are dropped once. The handle points from the left fist toward the right.
 */
function fistCentre(frame,side){
  const hand=frame.get(side+"Hand").position,middle=frame.get(side+"HandMiddle1").position;
  return new THREE.Vector3(...hand).add(new THREE.Vector3(...middle)).multiplyScalar(.5);
}
function gripSamples(frames,profile,mappings){
  const wrist={};
  for(const side of ["Right","Left"]){
    const mapping=mappings.find(m=>m.sourceId===side+"Hand");
    const calibration=profile.calibrations.find(c=>c.targetId===mapping.targetId);
    const q=v=>new THREE.Quaternion(...v);
    // retargetWorldPose (source-anatomical): target = now * srcRest^-1 *
    // sourceAnatomicalFrame * targetAnatomicalFrame^-1 * targetRest.
    wrist[side]={after:q(calibration.sourceRestWorldRotation).invert()
      .multiply(q(calibration.sourceAnatomicalFrameWorld))
      .multiply(q(calibration.targetAnatomicalFrameWorld).invert())
      .multiply(q(calibration.targetRestWorldRotation))};
  }
  const out=[];
  for(const frame of frames){
    const line=fistCentre(frame,"Right").sub(fistCentre(frame,"Left"));
    const gap=line.length();
    if(!(gap>.05&&gap<.3))continue;
    line.normalize();
    const local={};
    for(const side of ["Right","Left"]){
      const now=new THREE.Quaternion(...frame.get(side+"Hand").rotation);
      const targetWorld=now.multiply(wrist[side].after);
      local[side]=line.clone().applyQuaternion(targetWorld.invert());
    }
    out.push({right:local.Right,left:local.Left,gap,up:line.y});
  }
  return out;
}
function summariseGrip(samples){
  const mean=list=>list.reduce((a,v)=>a.add(v),new THREE.Vector3()).normalize();
  let kept=samples;
  for(let pass=0;pass<2;pass++){
    const r=mean(kept.map(s=>s.right)),l=mean(kept.map(s=>s.left));
    const next=samples.filter(s=>s.right.angleTo(r)<THREE.MathUtils.degToRad(25)&&
      s.left.angleTo(l)<THREE.MathUtils.degToRad(25));
    if(next.length<20)break;
    kept=next;
  }
  const right=mean(kept.map(s=>s.right)),left=mean(kept.map(s=>s.left));
  const spread=v=>THREE.MathUtils.radToDeg(Math.sqrt(kept.reduce((a,s)=>a+s[v].angleTo(v==="right"?right:left)**2,0)/kept.length));
  const r6=v=>v.toArray().map(x=>Math.round(x*1e6)/1e6);
  return {method:"source two-hand handle line in target wrist frames",framesUsed:kept.length,
    framesConsidered:samples.length,
    handleLeftToRightInWrist:{right:r6(right),left:r6(left)},
    spreadDegrees:{right:Math.round(spread("right")*100)/100,left:Math.round(spread("left")*100)/100},
    handGapMeters:Math.round(kept.reduce((a,s)=>a+s.gap,0)/kept.length*1000)/1000,
    rightHandUpperShare:Math.round(kept.filter(s=>s.up>0).length/kept.length*1000)/1000};
}
const MARKERS={attack:["windup","strike","recover"],spell:["windup","release","recover"]};
/**
 * Owner (20 Dec): axial twist spread for a source whose stance turns the
 * head far from the chest. The RPG Character's two-handed guard holds the
 * chest side-on and the head to the front: 95 deg between them in its idle,
 * 91 in attack8, all of it carried by the neck and head, which folds the
 * neck's skin. The chest-to-head turn (about the rest up axis) is shared out
 * instead: cumulative shares of it at the lower spine, chest and neck; the
 * head keeps its own world orientation (the gaze), the pelvis is untouched
 * and the arms keep their world rotations. Shares per source rig.
 */
const TWIST_SPREAD={explosive:{Spine:.12,Spine2:.3,Neck:.65}};
function spreadAxialTwist(frame,restOf,shares){
  const Q=v=>new THREE.Quaternion(...v);
  const delta=name=>Q(frame.get(name).rotation).multiply(Q(restOf(name).rotation).invert());
  const chest=delta("Spine2"),head=delta("Head");
  const relative=chest.clone().invert().multiply(head);
  // Twist of the head relative to the chest about the rest up axis (+Y).
  const twist=new THREE.Quaternion(0,relative.y,0,relative.w).normalize();
  const angle=2*Math.atan2(twist.y,twist.w);
  const about=share=>new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),angle*share);
  const set=(name,d)=>frame.set(name,{...frame.get(name),
    rotation:d.multiply(Q(restOf(name).rotation)).normalize().toArray()});
  // The neck keeps its swing relative to the chest; its twist becomes its share.
  const neckRelative=chest.clone().invert().multiply(delta("Neck"));
  const neckTwist=new THREE.Quaternion(0,neckRelative.y,0,neckRelative.w).normalize();
  const neckSwing=neckRelative.multiply(neckTwist.invert());
  set("Spine",delta("Spine").multiply(about(shares.Spine)));
  set("Neck",chest.clone().multiply(neckSwing).multiply(about(shares.Neck)));
  set("Spine2",chest.clone().multiply(about(shares.Spine2)));
  return angle;
}

const catalog=JSON.parse(await readFile(resolve(root,
  "assets/animations/sources/mixamo-packs-v1.json"),"utf8"));
if(catalog.schemaVersion!==1||catalog.exposedToBrowser!==false||
  catalog.kind!=="licensed-source-reference"||!Array.isArray(catalog.packs)||catalog.packs.length===0)
  throw Error("Unexpected Mixamo pack catalog");
const packs=catalog.packs.filter(p=>!only||p.id===only);
if(packs.length===0)throw Error("No pack "+only);

const server=await createServer({root,appType:"custom",
  server:{middlewareMode:true},configFile:false,logLevel:"error"});
try{
  const {createAnatomyPreset}=await server.ssrLoadModule("/packages/character-core/src/presets.ts");
  const {canonicalRigIdentity,serializeAnimationClip,parseAnimationClip,MAX_ANIMATION_KEYS}=
    await server.ssrLoadModule("/packages/character-core/src/animation.ts");
  const {createRetargetProfile,retargetWorldPose}=
    await server.ssrLoadModule("/packages/character-core/src/retargeting.ts");
  const {createHumanRestDescriptor}=
    await server.ssrLoadModule("/packages/character-core/src/retarget-human-frames.ts");
  const {mapMixamoHumanoidJoints,validateMixamoRestLaterality,mixamoBoneName,explosiveBoneName,EXPLOSIVE_NON_BONES}=
    await server.ssrLoadModule("/apps/web/src/characters/animation/MixamoHumanoidSkeletonAdapter.ts");
  const {parseAnatomicalOBJ,bindTemplateToSemanticRig}=
    await server.ssrLoadModule("/apps/web/src/characters/geometry/AnatomicalTemplate.ts");
  const {AnatomicalFK}=await server.ssrLoadModule("/apps/web/src/characters/geometry/AnatomicalFK.ts");
  const bowLimits=await server.ssrLoadModule("/apps/web/src/studio/BowDrawLimits.ts");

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
  const fk=new AnatomicalFK(graph,spike.bones,{jawTipWorldRest:human.jawTipWorldRest,
    forearmSkinBones:spike.forearmSkinBones,shoulderSkinBones:spike.shoulderSkinBones});
  /**
   * A bow clip drawn from its first frame (catalog archery "drawn"), through
   * the bow's pipeline as the archery source clip is: markers from the
   * source hands, limits checked on the target body.
   * - "nock" at 0 (the arrow is on the string from the start); "release"
   *   where the source draw (right) hand first leaves faster than
   *   RELEASE_MIN_SPEED_MPS relative to the hips over two 1/30 s spans
   *   running (sampled at 60 Hz), as the string leaves. A loop must not
   *   release.
   * - Every frame before the release, after this rig's FK: the draw
   *   knuckles behind the bow grip within ON_STRING_MAX_DEGREES of the bow
   *   forearm, the draw shorter than MAX_DRAW_LIMB_LENGTHS default limbs,
   *   and the knuckles at the face (ANCHOR_MAX_METERS). Fails the bake
   *   otherwise: such a clip cannot show a drawn bow without breaking it.
   */
  const archeryMarkers=(info,times,frames,retargeted)=>{
    const duration=times[times.length-1];
    const rel=frames.map(f=>{const h=f.get("Hips").position,r=f.get("RightHand").position;return r.map((v,k)=>v-h[k]);});
    // Sampled at 60 Hz between keys (keys can be uneven, as in handMarkers):
    // the release is the first step the hand leaves faster than the release
    // speed over two 1/30 s spans running (one fast span is not a release).
    const handAt=t=>{
      let i=0;while(i<times.length-2&&times[i+1]<=t)i++;
      const a=times[i],b=times[i+1],x=b>a?Math.min(1,Math.max(0,(t-a)/(b-a))):0;
      return rel[i].map((v,k)=>v+(rel[i+1][k]-v)*x);
    };
    const SPAN=1/30,STEP=1/60;
    const speedAt=t=>Math.hypot(...handAt(t+SPAN).map((v,k)=>v-handAt(t)[k]))/SPAN;
    let releaseSeconds=null;
    for(let t=0;t+2*SPAN<=duration&&releaseSeconds===null;t+=STEP)
      if(speedAt(t)>bowLimits.RELEASE_MIN_SPEED_MPS&&speedAt(t+SPAN)>bowLimits.RELEASE_MIN_SPEED_MPS)releaseSeconds=t;
    const release=releaseSeconds===null?-1:times.findIndex(t=>t>=releaseSeconds);
    if(releaseSeconds!==null&&info.behavior==="loop")throw Error("Drawn bow loop releases: "+info.id);
    const joint=(role,side)=>{const j=graph.joints.find(x=>x.role===role&&(!side||x.id.includes("arm["+side+",0]")));
      if(!j)throw Error("No joint "+role);return spike.bones.get(j.id);};
    const at=b=>b.getWorldPosition(new THREE.Vector3());
    const until=release<0?times.length:release;
    let maxDeg=0,maxDraw=0,minDraw=Infinity,maxAnchor=0;
    for(let i=0;i<until;i++){
      fk.applyRestDeltas(retargeted[i]);
      spike.character.root.updateMatrixWorld(true);
      const knuckle=at(joint("finger_middle_0","right")),grip=at(joint("palm_left","left"));
      const forearm=grip.clone().sub(at(joint("elbow_left","left"))).normalize();
      const line=grip.clone().sub(knuckle);
      const deg=THREE.MathUtils.radToDeg(line.clone().normalize().angleTo(forearm));
      const draw=line.length(),anchor=knuckle.distanceTo(at(joint("head")));
      maxDeg=Math.max(maxDeg,deg);maxDraw=Math.max(maxDraw,draw);minDraw=Math.min(minDraw,draw);maxAnchor=Math.max(maxAnchor,anchor);
      const limit=bowLimits.MAX_DRAW_LIMB_LENGTHS*bowLimits.DEFAULT_LIMB_LENGTH_METERS;
      if(deg>bowLimits.ON_STRING_MAX_DEGREES||draw>limit||anchor>bowLimits.ANCHOR_MAX_METERS)
        throw Error(info.id+" breaks the bow's draw limits at "+times[i].toFixed(3)+" s: draw hand "+deg.toFixed(1)+
          " deg off the bow forearm (max "+bowLimits.ON_STRING_MAX_DEGREES+"), draw "+draw.toFixed(3)+" m (max "+limit.toFixed(2)+
          "), knuckles "+anchor.toFixed(3)+" m from the head (max "+bowLimits.ANCHOR_MAX_METERS+")");
    }
    const r6=v=>Math.round(v*1e6)/1e6;
    const events=[{kind:"nock",at:0},...(releaseSeconds===null?[]:[{kind:"release",at:Math.round(releaseSeconds/duration*1000)/1000}])];
    return {events,summary:{kind:"drawn",drawnFrames:until,
      releaseSeconds:releaseSeconds===null?null:r6(releaseSeconds),
      maxDrawHandOffForearmDegrees:r6(maxDeg),drawMeters:[r6(minDraw),r6(maxDraw)],maxAnchorMeters:r6(maxAnchor)}};
  };
  const targetRig=createHumanRestDescriptor(graph,calibrationSha256,graph.joints.map(j=>({
    targetJointId:j.id,nodeId:j.id,
    worldPosition:pos(spike.bones.get(j.id)),worldRotation:quat(spike.bones.get(j.id)),
  })));
  try{
   for(const pack of packs){
    if(!/^[a-z0-9-]+$/.test(pack.id))throw Error("Invalid pack id");
    const archive=resolve(sources,pack.archive);
    // The sources branch holds only the zips a bake was run for: a pack whose
    // zip is not there keeps its committed clips (asked for by --pack, it fails).
    if(!only&&!existsSync(archive)){
      console.log("::notice title=Mixamo pack bake::"+pack.archive+" not in the sources; "+pack.id+" kept as committed");
      continue;
    }
    const archiveBytes=await readFile(archive);
    if(sha(archiveBytes)!==pack.archiveSha256)throw Error("Pack archive hash mismatch: "+pack.id);
    const destination=resolve(root,"assets/animations/library/mixamo-packs",pack.id);
    const files={},entries=[],grip=[];
    // Owner (20 Dec): the RPG Character pack (Explosive) is the same
    // humanoid under other names, its clips without a bind pose: the rest
    // comes from its model's bind pose (MixamoHumanoidSkeletonAdapter).
    const explosive=pack.rig==="explosive";
    if(pack.rig!==undefined&&!explosive)throw Error("Unknown source rig "+pack.rig);
    let bindPose=null;
    if(explosive){
      const model=execFileSync("unzip",["-p",archive,pack.bindPose.sourceFile],{maxBuffer:64<<20});
      if(sha(model)!==pack.bindPose.sourceSha256)throw Error("Bind pose model hash mismatch: "+pack.id);
      bindPose=readFbxBindPose(model).pose;
    }
    const creator=pack.creator??catalog.creator,license=pack.license??catalog.license,origin=pack.origin??catalog.origin;
    const isSourceBone=o=>explosive?/^B_/.test(o.name):o.isBone;
    const sourceName=o=>explosive?explosiveBoneName(o.name):mixamoBoneName(o.userData?.originalName||o.name);
    for(const info of pack.clips){
      if(!/^[a-z0-9-]+$/.test(info.id)||!["loop","one_shot"].includes(info.behavior))
        throw Error("Invalid Mixamo pack entry "+info.id);
      const bytes=execFileSync("unzip",["-p",archive,info.sourceFile],{maxBuffer:64<<20});
      if(sha(bytes)!==info.sourceSha256||bytes.byteLength!==info.sourceBytes)
        throw Error("Mixamo source hash mismatch: "+info.id);
      const version=bytes.readUInt32LE(23);
      if(![7400,7500,7700,...(explosive?[7300]:[])].includes(version))throw Error("Unexpected source FBX version "+version);
      const loadable=trimFbxFooter(bytes);
      const scene=new FBXLoader().parse(loadable.buffer.slice(loadable.byteOffset,loadable.byteOffset+loadable.byteLength),"");
      if(scene.scale.distanceTo(new THREE.Vector3(1,1,1))>1e-8||scene.quaternion.angleTo(new THREE.Quaternion())>1e-8)
        throw Error("Unexpected FBXLoader scene transform");
      scene.scale.setScalar(.01); // centimetres → C1 metres; already Y-up, +Z forward
      // One RPG two-hand file (Sheath-Back-Unarmed) was exported Z-up: its
      // keys lay the figure on its back. Turn the scene upright (-90 deg
      // about X); the bind-pose rest below is Y-up and cancels the turn.
      const upAxis=fbxUpAxis(bytes);
      if(upAxis!==1&&!(explosive&&upAxis===2))throw Error("Unexpected source up axis "+upAxis+" in "+info.id);
      if(upAxis===2)scene.quaternion.setFromAxisAngle(new THREE.Vector3(1,0,0),-Math.PI/2);
      const upright=new THREE.Matrix4().makeRotationFromQuaternion(scene.quaternion);
      if(explosive){
        // Each node's rest from the model's bind pose (global, centimetres),
        // parents first; every node of the rig must have one.
        const globalOf=new Map();
        scene.traverse(o=>{
          if(o===scene)return;
          const m=bindPose.get(o.name);
          if(!m){
            if(isSourceBone(o)||o.name==="Motion")throw Error("No bind pose for "+o.name+" in "+info.id);
            return;
          }
          const global=new THREE.Matrix4().fromArray(m);
          const parent=globalOf.get(o.parent)??upright;
          const local=parent.clone().invert().multiply(global);
          local.decompose(o.position,o.quaternion,o.scale);
          globalOf.set(o,global);
        });
      }
      scene.updateMatrixWorld(true);
      // The loader can build the rig twice (one copy per skinned mesh). The
      // animation binds to the first node of each name in traversal order,
      // so keep that one; a later copy must sit at the same rest place.
      const byName=new Map();
      let duplicates=0;
      scene.traverse(o=>{
        if(!isSourceBone(o))return;
        const name=sourceName(o);
        const first=byName.get(name);
        if(first){
          duplicates++;
          if(first.getWorldPosition(new THREE.Vector3()).distanceTo(o.getWorldPosition(new THREE.Vector3()))>1e-4)
            throw Error("Differing duplicate source bone "+name);
          return;
        }
        byName.set(name,o);
      });
      if(duplicates)console.log(info.id+": "+duplicates+" duplicate rig copies ignored");
      const animation=scene.animations.find(a=>a.name===catalog.take)??
        (scene.animations.length===1?scene.animations[0]:undefined);
      if(!animation||!(animation.duration>0))
        throw Error("No '"+catalog.take+"' take in "+info.id+": "+scene.animations.map(a=>a.name).join(","));
      const rest=[...byName].map(([name,bone])=>({name,position:pos(bone),rotation:quat(bone)}))
        .sort((a,b)=>a.name.localeCompare(b.name));
      validateMixamoRestLaterality(rest.map(r=>({id:r.name,worldPosition:r.position})));
      const restOf=name=>rest.find(r=>r.name===name);
      const hipsRest=restOf("Hips");
      // (The RPG Character is a tall figure: hips at 1.33 m.)
      if(!(hipsRest.position[1]>.7&&hipsRest.position[1]<(explosive?1.5:1.3)))throw Error("Source rest is not in metres/Y-up");
      const restSha256=sha(JSON.stringify(rest));
      const mappings=mapMixamoHumanoidJoints(graph,[...byName.keys()],!explosive);
      const sourceRig=createHumanRestDescriptor(graph,restSha256,mappings.map(m=>({
        targetJointId:m.targetId,nodeId:m.sourceId,
        worldPosition:pos(byName.get(m.sourceId)),worldRotation:quat(byName.get(m.sourceId)),
      })),{sourceMapping:mappings,
        // Biped's first spine bone sits ahead of the pelvis: aim at the chest.
        ...(explosive?{pelvisAim:"chest"}:{})});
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
      const sourceTimes=[...new Set([0,animation.duration,...animation.tracks.flatMap(t=>[...t.times])
        .map(t=>Math.round(t*1e7)/1e7).filter(t=>t>=0&&t<animation.duration)])].sort((a,b)=>a-b);
      if(sourceTimes.length<2||sourceTimes.length>2000)
        throw Error("Unexpected key count "+sourceTimes.length+" in "+info.id);
      // The clip contract allows MAX_ANIMATION_KEYS over all 49 tracks
      // (167 keys a track). Longer clips (the 7-11 s idles) are sampled
      // evenly at that many keys, about 15 fps for the longest.
      const budget=Math.floor(MAX_ANIMATION_KEYS/49);
      const times=sourceTimes.length<=budget?sourceTimes:
        Array.from({length:budget},(_,i)=>i===budget-1?animation.duration:
          Math.min(animation.duration,Math.round(animation.duration*i/(budget-1)*1e7)/1e7));
      const mixer=new THREE.AnimationMixer(scene);
      const action=mixer.clipAction(animation);
      action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();
      const samples=new Map(mappings.map(m=>[m.targetId,[]]));
      const retargeted=[],sourceFrames=[],hipsPositions=[],hipsRotations=[];
      for(const t of times){
        mixer.setTime(t);
        scene.updateMatrixWorld(true);
        const frame=new Map([...byName.keys()].map(name=>[name,effective(name)]));
        if(TWIST_SPREAD[pack.rig])spreadAxialTwist(frame,restOf,TWIST_SPREAD[pack.rig]);
        sourceFrames.push(frame);
        hipsPositions.push(frame.get("Hips").position);
        hipsRotations.push(frame.get("Hips").rotation);
        const pose=retargetWorldPose(profile,targetRig,
          new Map(mappings.map(m=>[m.sourceId,frame.get(m.sourceId).rotation])),
          sourceRig.identitySha256,"source-anatomical");
        retargeted.push(pose);
        for(const p of pose)samples.get(p.jointId).push([...p.rotation]);
      }
      mixer.stopAllAction();
      const pelvisMotion=deriveVisualPelvisOffsets(hipsPositions,{maxComponentMeters:30});
      const sourceParents=new Map([...byName].map(([name,bone])=>[name,
        bone.parent&&isSourceBone(bone.parent)?sourceName(bone.parent):null]));
      const residuals=sourceFrames.map((sourceJoints,i)=>measureKevinSourceTargetResiduals({
        sourceJoints,sourceParents,targetRig,mappings,calibrations:profile.calibrations,
        samples:retargeted[i],rootTranslation:pelvisMotion.offsets[i]}));
      const worst=Math.max(...residuals.flatMap(r=>r.joints.map(j=>j.worldOrientationResidualDegrees))
        .filter(Number.isFinite));
      if(!(worst<=.01))throw Error("Source/target world-orientation residual "+worst+" deg: "+info.id);

      if(pack.twoHandedGrip)grip.push(...gripSamples(sourceFrames,profile,mappings));
      const kinds=info.behavior==="one_shot"?MARKERS[info.category]:undefined;
      const events=kinds?handMarkers(info.id,kinds,times,sourceFrames):[];
      // Drawn bow clips: the bow's own pipeline (archeryMarkers).
      let archery;
      if(info.archery){
        if(info.archery!=="drawn")throw Error("Unknown archery kind for "+info.id);
        archery=archeryMarkers(info,times,sourceFrames,retargeted);
        events.push(...archery.events);
      }
      // Draw and sheathe: the catalog's measured holder change (batch 4).
      if(info.holder){
        if(!["chest","pelvis"].includes(info.holder.bone)||!["take","put"].includes(info.holder.direction)||
          !(info.holder.swapAt>=0&&info.holder.swapAt<=1))throw Error("Bad holder for "+info.id);
        events.push({kind:"swap",at:info.holder.swapAt});
      }

      const tracks=mappings.map(m=>{
        const values=samples.get(m.targetId);
        for(let i=1;i<values.length;i++)
          if(values[i-1].reduce((s,n,j)=>s+n*values[i][j],0)<0)values[i]=values[i].map(n=>-n);
        return {jointId:m.targetId,channel:"rotation",timesSeconds:times,values};
      });
      const floor=Math.min(...rest.map(r=>r.position[1]));
      const first=new THREE.Quaternion(...hipsRotations[0]).invert();
      const rootTrajectory={coordinates:rig.coordinates,origin:"source-hips-at-first-key",
        orientation:"reference-only",behavior:info.behavior,timesSeconds:times,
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
        source:{kind:"external",creator,revision:REVISION,license,
          sha256:info.sourceSha256,origin},
        rootMotion:"locked",layer:{mode:"base",jointMask:mappings.map(m=>m.targetId)},
        retarget:{mode:"rest_delta",authoredBindPoseId:rig.bindPoseId},
        tracks,contacts:[],rootTrajectory};
      const encoded=serializeAnimationClip(clip,graph)+"\n";
      parseAnimationClip(encoded,graph);
      files[info.id+".clip.json"]=encoded;
      const summary={maxWorldOrientationResidualDegrees:worst,
        pelvisMaxDisplacementMeters:pelvisMotion.maxDisplacementMeters};
      console.log(info.id+" "+times.length+" keys"+(times===sourceTimes?"":" (resampled from "+
        sourceTimes.length+")")+" "+JSON.stringify(summary));
      entries.push({id:info.id,productId:info.productId,label:info.label,category:info.category,
        sourceFile:info.sourceFile,sourceSha256:info.sourceSha256,
        sourceRestSha256:restSha256,profileSha256:sha(JSON.stringify(profile)),
        playback:info.behavior==="loop"?"loop":"once",root:"trajectory",events,
        bytes:Buffer.byteLength(encoded),bakeSha256:sha(encoded),keyCount:times.length,
        sourceKeyCount:sourceTimes.length,
        rootMotion:clip.rootMotion,...summary,
        ...(info.holder?{holder:{bone:info.holder.bone,direction:info.holder.direction}}:{}),
        ...(archery?{archery:archery.summary}:{})});
    }
    files["manifest.json"]=JSON.stringify({schemaVersion:1,kind:"c6.6-mixamo-pack",
      pack:pack.id,label:pack.label,revision:REVISION,license,
      archiveSha256:pack.archiveSha256,
      distribution:"game-integrated-canonical-motion-resources",
      browserDistributionApproved:true,standaloneClipExportAllowed:false,mappedJointCount:49,
      calibrationSha256,
      // The source rig, when it is not Mixamo's (its grip is its own).
      ...(pack.rig?{rig:pack.rig}:{}),
      ...(pack.twoHandedGrip&&grip.length>=50?{grip:summariseGrip(grip)}:{}),entries},null,2)+"\n";
    if(write){
      await mkdir(destination,{recursive:true});
      for(const [file,data] of Object.entries(files))await writeFile(resolve(destination,file),data);
    }else{
      for(const [file,data] of Object.entries(files))
        if(await readFile(resolve(destination,file),"utf8")!==data)throw Error("Mixamo pack bake drift: "+pack.id+"/"+file);
    }
    console.log(JSON.stringify({result:write?"BAKE_WRITTEN":"BAKE_VERIFIED",pack:pack.id,clips:entries.length}));
   }
  }finally{human.dispose();}
}finally{await server.close();}
