/** C6.6 batch 4c test harness: the Studio's full-body melee frame (clip pose,
 * grip fingers, shield hand guard, shield shoulder turn, main-arm follow,
 * other-hand solve) replayed outside the browser. Not a test file itself. */
import {readFileSync,readdirSync} from "node:fs";
import * as THREE from "three";
import {bindTemplateToSemanticRig,parseAnatomicalOBJ} from
  "../apps/web/src/characters/geometry/AnatomicalTemplate";
import type {SourceRig,SourceWeights} from "../apps/web/src/characters/geometry/OfficialHumanRig";
import {sampleAnimationTrack,type AnimationClipV1,type SampledJointV1} from "../packages/character-core/src/index";
import {StudioPosePreview} from "../apps/web/src/studio/StudioPosePreview";
import type {StudioHumanModel} from "../apps/web/src/studio/StudioHumanModel";
import {StudioMeleePropPreview,type MeleePropId} from "../apps/web/src/studio/StudioMeleeProps";
import {StudioShieldPreview,StudioRoundShieldPreview} from "../apps/web/src/studio/StudioShieldGrip";
import {canonicalBodyMask} from "../packages/character-core/src/index";
import {bodySkin,clearanceKeyTimes,correctionShift,correctionTurn,createMeleeHolderMesh,fitClearanceTrack,
  fitMeleeHolder,holderFitTimes,holderGrab,holderIsSheath,holderPhase,holderSamplePoints,objectSamplePoints,
  sampleClearance,signedDistance,SKIN_MARGIN,type ClearanceKey,type HolderFrame,type MeleeHolderInfo}
  from "../apps/web/src/studio/StudioMeleeHolder";

const source=(name:string)=>readFileSync("apps/web/public/anatomy/"+name,"utf8");
export const human=bindTemplateToSemanticRig(parseAnatomicalOBJ(source("makehuman-base.obj"),{includeGroups:["body"]}),{
  rig:JSON.parse(source("makehuman-default.mhskel")) as SourceRig,
  weights:JSON.parse(source("makehuman-default_weights.mhw")) as SourceWeights});
export const model={human,sourceJawOpeningRadians:0} as StudioHumanModel;
export const pose=new StudioPosePreview(model);
export const spike=human.spike;
export const bone=(role:string)=>spike.bones.get(spike.graph.joints.find(j=>j.role===role)!.id)!;
export const wrist=(side:string)=>bone("wrist_"+side).getWorldPosition(new THREE.Vector3());
type Hand="right"|"left";

/** Every full-body clip the Studio plays: baked actions, Kevin and variant
 * clips, archery, and the Mixamo packs. */
export function fullBodyClipFiles():{id:string;file:string}[]{
  const lib="assets/animations/library/";
  const out:{id:string;file:string}[]=[];
  for(const dir of ["actions","combat-actions","variants","archery-actions","locomotion/traversal"]){
    let names:string[]=[];
    try{names=readdirSync(lib+dir);}catch{continue;}
    for(const n of names)if(n.endsWith(".clip.json"))out.push({id:n.replace(/\.clip\.json$/,""),file:lib+dir+"/"+n});
  }
  for(const pack of readdirSync(lib+"mixamo-packs"))
    for(const n of readdirSync(lib+"mixamo-packs/"+pack))
      if(n.endsWith(".clip.json"))out.push({id:n.replace(/\.clip\.json$/,""),file:lib+"mixamo-packs/"+pack+"/"+n});
  return out;
}
export const loadClip=(file:string)=>JSON.parse(readFileSync(file,"utf8")) as AnimationClipV1;

/** A melee loadout set up as the Studio builds it. */
export interface Loadout {
  readonly weapon:StudioMeleePropPreview|undefined;
  readonly shield:StudioShieldPreview|StudioRoundShieldPreview|undefined;
  readonly shieldSide:Hand|undefined;
  readonly shieldHand:readonly SampledJointV1[];
  shieldTrack:readonly ClearanceKey[];
  weaponTrack:readonly ClearanceKey[];
  holderTrack:readonly ClearanceKey[];
}
export function buildLoadout(weapon:MeleePropId|"none",hand:Hand,shield:"none"|"heater"|"round"):Loadout{
  pose.applyAnimationSamples([]);
  const prop=weapon==="none"?undefined:new StudioMeleePropPreview(model,weapon,hand,pose.animationFrames,
    {twoHands:shield==="none"});
  const off:Hand=hand==="right"?"left":"right";
  let board:StudioShieldPreview|StudioRoundShieldPreview|undefined,guard:SampledJointV1[]=[];
  if(shield!=="none"){
    pose.setGrip(off==="left"?"sword-shield-right":"sword-shield-left");
    pose.setPose("neutral");
    const kept=new Set(spike.graph.joints.filter(j=>j.id.includes("arm["+off+",0]")&&
      (j.role.startsWith("finger_")||j.role==="wrist_"+off||j.role==="palm_"+off)).map(j=>j.id));
    guard=pose.captureUpperBodyPose().filter(s=>kept.has(s.jointId));
    board=shield==="round"?new StudioRoundShieldPreview(model,off):new StudioShieldPreview(model,off);
    pose.setGrip("none");pose.setPose("neutral");
    pose.applyAnimationSamples([]);
  }
  return {weapon:prop,shield:board,shieldSide:shield==="none"?undefined:off,shieldHand:guard,shieldTrack:[],weaponTrack:[],holderTrack:[]};
}
export function disposeLoadout(l:Loadout):void{l.weapon?.dispose();l.shield?.dispose();}

/** The clip's own pose at t (rotation tracks). */
export function clipSamples(clip:AnimationClipV1,t:number):SampledJointV1[]{
  return clip.tracks.filter(tr=>tr.channel==="rotation").map(tr=>({jointId:tr.jointId,
    rotation:sampleAnimationTrack(tr,t) as [number,number,number,number]}));
}
function override(samples:readonly SampledJointV1[],pose:readonly SampledJointV1[]):readonly SampledJointV1[]{
  const by=new Map(pose.map(p=>[p.jointId,p]));
  const out=samples.map(s=>by.get(s.jointId)??s);
  const have=new Set(samples.map(s=>s.jointId));
  for(const p of pose)if(!have.has(p.jointId))out.push(p);
  return out;
}
/** A bone turned by q in its own frame, after the pose is applied. */
export function turnBone(b:THREE.Bone,q:THREE.Quaternion):void{
  if(Math.abs(q.w)>.99999)return;
  b.quaternion.multiply(q);
  b.updateWorldMatrix(false,true);
}
export function withShoulderTurn(samples:readonly SampledJointV1[],side:Hand,q:THREE.Quaternion):readonly SampledJointV1[]{
  return withJointTurn(samples,"shoulder_"+side,q);
}
export function withJointTurn(samples:readonly SampledJointV1[],role:string,q:THREE.Quaternion):readonly SampledJointV1[]{
  const id=spike.graph.joints.find(j=>j.role===role)!.id;
  let found=false;
  const out=samples.map(s=>{
    if(s.jointId!==id)return s;
    found=true;
    const d=new THREE.Quaternion(...(s.rotation??[0,0,0,1])).multiply(q).normalize();
    return {...s,rotation:[d.x,d.y,d.z,d.w] as [number,number,number,number]};
  });
  if(!found)out.push({jointId:id,rotation:[q.x,q.y,q.z,q.w]});
  return out;
}
/** One frame as the Studio poses it (StudioViewport applyFrame, full-body). */
export function poseFrame(clip:AnimationClipV1,l:Loadout,t:number,
  opts:{follow?:boolean;shieldTurn?:boolean;wristTurn?:boolean;shieldQ?:THREE.Quaternion}={}):void{
  const p=l.weapon;
  let samples:readonly SampledJointV1[]=clipSamples(clip,t);
  if(p&&!p.phase.body)samples=override(samples,p.mainFingers);
  if(l.shieldHand.length)samples=override(samples,l.shieldHand);
  if(p&&opts.wristTurn!==false&&l.weaponTrack.length)
    samples=withJointTurn(samples,"wrist_"+p.hand,sampleClearance(l.weaponTrack,t));
  pose.applyAnimationSamples(samples);
  if(p){
    if(opts.follow!==false){
      const f=p.follow(samples);
      if(f){pose.applyAnimationSamples(f);samples=f;}
    }else p.unfollow();
    const solved=p.solve(samples);
    if(solved)pose.applyAnimationSamples(solved);
    p.update();
  }
  // The shield arm turned at the shoulder after the pose (and its
  // correctives) is set, as the Studio does (StudioViewport turnShieldArm).
  if(l.shieldSide&&opts.shieldTurn!==false&&l.shieldTrack.length)
    turnBone(bone("shoulder_"+l.shieldSide),sampleClearance(l.shieldTrack,t));
  l.shield?.update();
  l.shield?.object.updateMatrixWorld(true);
}
/** Fit keys (StudioViewport WEAPON_KEY_SECONDS). */
const KEY=1/30;
/** Weapon clearance turn limit outside draw and sheathe (StudioViewport). */
const WEAPON_MAX_TURN=THREE.MathUtils.degToRad(90);
/** Weapon kept this far off the skin at the keys (the motion between keys
 * is fast in attacks). */
const WEAPON_MARGIN=.015;
/** Shield arm turn limit at the shoulder (StudioViewport). */
const SHIELD_MAX_TURN=THREE.MathUtils.degToRad(70);
/** The Studio's shield fit (StudioViewport fitShieldClearance). */
export function fitShield(clip:AnimationClipV1,l:Loadout):{before:number;after:number}{
  if(!l.shield||!l.shieldSide)return {before:0,after:0};
  const side=l.shieldSide,board=l.shield,shoulder=bone("shoulder_"+side);
  const local=objectSamplePoints(board.object,96);
  const D=clip.durationSeconds,n=Math.max(1,Math.ceil(D/KEY));
  const report={before:0,after:0};
  l.shieldTrack=[];
  const track=fitClearanceTrack(local,Array.from({length:n+1},(_,i)=>D*i/n),t=>{
    // The weapon arm as it plays (follow and wrist turn on).
    if(l.weapon&&!l.weapon.rest)l.weapon.phase={body:false,correction:0};
    poseFrame(clip,l,t,{shieldTurn:false});
    shoulder.updateWorldMatrix(true,false);
    const m=shoulder.matrixWorld.clone();
    const to=m.clone().invert().multiply(board.object.matrixWorld);
    const inv=m.clone().invert();
    return {t,pose:m,skin:bodySkin(model,{excludeArm:side}),margin:WEAPON_MARGIN,hands:[],turningHands:[wrist(side).applyMatrix4(inv)],
      points:local.map(q=>q.clone().applyMatrix4(to))};
  },undefined,{fitFirst:true,checks:1,contactChecks:3,levels:5,maxTurn:SHIELD_MAX_TURN,report});
  l.shieldTrack=track.some(k=>Math.abs(k.turn.w)<.99999)?track:[];
  return report;
}
/** Deepest shield point inside the body (m) at the current frame. */
export function shieldDepth(l:Loadout,points:readonly THREE.Vector3[]):number{
  if(!l.shield||!l.shieldSide)return 0;
  const skin=bodySkin(model,{excludeArm:l.shieldSide});
  const h=wrist(l.shieldSide);
  let worst=0;
  for(const q of points){
    const w=q.clone().applyMatrix4(l.shield.object.matrixWorld);
    if(h.distanceTo(w)<.12)continue;
    const s=signedDistance(skin,w);
    if(s<0)worst=Math.max(worst,-s);
  }
  return worst;
}
export {SKIN_MARGIN,objectSamplePoints,canonicalBodyMask};

/** The Studio's weapon clearance fit outside draw and sheathe clips
 * (StudioViewport fitWeaponClearance): poses without the follow solve. */
export function fitWeapon(clip:AnimationClipV1,l:Loadout):{before:number;after:number}{
  const p=l.weapon;
  if(!p)return {before:0,after:0};
  p.phase={body:false,correction:0};
  l.weaponTrack=[];
  const copy=p.object.clone();copy.matrix.identity();copy.matrixAutoUpdate=false;
  const local=objectSamplePoints(copy,72);
  const w=bone("wrist_"+p.hand),other=p.hand==="right"?"left":"right";
  const D=clip.durationSeconds,n=Math.max(1,Math.ceil(D/KEY));
  const report={before:0,after:0};
  const track=fitClearanceTrack(local,Array.from({length:n+1},(_,i)=>D*i/n),t=>{
    poseFrame(clip,l,t,{follow:false,wristTurn:false});
    w.updateWorldMatrix(true,false);
    const m=w.matrixWorld.clone();
    const to=m.clone().invert().multiply(p.object.matrix);
    return {t,pose:m,skin:bodySkin(model),margin:WEAPON_MARGIN,hands:[wrist(other),wrist(p.hand)],points:local.map(q=>q.clone().applyMatrix4(to))};
  },undefined,{fitFirst:true,checks:1,contactChecks:3,levels:5,maxTurn:WEAPON_MAX_TURN,report});
  l.weaponTrack=track.some(k=>Math.abs(k.turn.w)<.99999)?track:[];
  return report;
}
/** Weapon points (prop frame) for depth checks. */
export function weaponPoints(l:Loadout):THREE.Vector3[]{
  const copy=l.weapon!.object.clone();copy.matrix.identity();copy.matrixAutoUpdate=false;
  return objectSamplePoints(copy,72);
}
/** Deepest weapon point inside the body (m), hands' grip left out. */
export function weaponDepth(l:Loadout,points:readonly THREE.Vector3[]):number{
  const skin=bodySkin(model);
  const hands=[wrist("right"),wrist("left")];
  let worst=0;
  for(const q of points){
    const w=q.clone().applyMatrix4(l.weapon!.object.matrix);
    if(hands.some(h=>h.distanceTo(w)<.12))continue;
    const s=signedDistance(skin,w);
    if(s<0)worst=Math.max(worst,-s);
  }
  return worst;
}
/** Play a frame with the weapon track's turn, as the Studio does. */
export function playFrame(clip:AnimationClipV1,l:Loadout,t:number):void{
  if(l.weapon)l.weapon.phase={body:false,correction:0};
  poseFrame(clip,l,t);
}

/** Draw and sheathe: the Studio's holder fit (StudioViewport fitHolder),
 * posed without the follow solve, then set on the prop. */
export function fitHolderFor(clip:AnimationClipV1,l:Loadout,info:MeleeHolderInfo):{depthAfter:number}{
  const p=l.weapon!;
  p.rest=undefined;p.phase={body:false,correction:0};
  const D=clip.durationSeconds,b=bone(info.bone);
  const at=(t:number)=>{p.phase={body:false,correction:0};poseFrame(clip,l,t,{follow:false});};
  at(info.swapAt*D);
  const start=b.matrixWorld.clone().invert().multiply(p.object.matrix);
  const frames:HolderFrame[]=holderFitTimes(info,D).map(({t,phase})=>{
    at(t);
    return {bone:b.matrixWorld.clone(),skin:bodySkin(model),hands:[wrist("right"),wrist("left")],
      hand:phase.body?undefined:{pose:p.object.matrix.clone(),correction:phase.correction},
      back:new THREE.Vector3(0,0,-1).applyQuaternion(spike.character.root.getWorldQuaternion(new THREE.Quaternion()))};
  });
  const mesh=createMeleeHolderMesh(p.spec.id);
  const copy=p.object.clone();copy.matrix.identity();
  const points=holderSamplePoints(copy,mesh);
  const fit=fitMeleeHolder(start,points,frames,{mode:info.bone==="chest"?"back":"hip",sheath:holderIsSheath(p.spec.id)});
  mesh.matrixAutoUpdate=false;
  const correction=start.clone().invert().multiply(fit.local);
  const track=fitClearanceTrack(points.weapon,clearanceKeyTimes(info,D),t=>{
    at(t);
    return {t,pose:p.object.matrix.clone().multiply(correctionShift(correction,holderPhase(info,t,D).correction)),
      skin:bodySkin(model),hands:[wrist("right"),wrist("left")]};
  },correctionTurn(correction));
  p.rest={bone:b,local:fit.local,mesh,correction};
  l.holderTrack=track;
  return {depthAfter:fit.depthAfter};
}
/** A holder clip frame as the Studio plays it (phase, grab, turn, follow). */
export function playHolderFrame(clip:AnimationClipV1,l:Loadout,info:MeleeHolderInfo,t:number):void{
  const D=clip.durationSeconds;
  l.weapon!.phase={...holderPhase(info,t,D),grab:holderGrab(info,t,D),turn:sampleClearance(l.holderTrack,t)};
  poseFrame(clip,l,t);
}
