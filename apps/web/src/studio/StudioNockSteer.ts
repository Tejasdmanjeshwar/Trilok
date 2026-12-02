import * as THREE from "three";
import type {StudioHumanModel} from "./StudioHumanModel";
import {drawingFingerContactWorld} from "./StudioArchery";
import type {StudioArcheryGear} from "./StudioArcheryGear";
import {reachTwoBone} from "./StudioReachIK";
import {NOCK_BOW_IN,nockBowInWeight,nockLeadWeight,nockSteerWeight,type NockTiming} from "./StudioNockFromQuiver";
import {nockPose,type NockScene} from "./StudioNockMotion";

/**
 * Per-frame steering for Bow · arrow from quiver and the start of Bow · draw
 * (presentation only), after the clip pose is applied and before the bow is
 * placed:
 * - the bow arm draws the bow in a little while nocking (two-bone reach on
 *   the bow hand toward its shoulder), so the draw hand can reach the
 *   braced string;
 * - the draw hand follows StudioNockMotion's path: wrist toward straight,
 *   elbow out to the draw side and a little up, fingers on the path;
 * - Bow · draw's lead-in: the hand starts on the braced string and eases
 *   into the authored draw, the point it pulls moving from the braced
 *   string to the clip's draw point in the bow's own frame (so the string
 *   is drawn, never jumps).
 */
export interface NockSteerRig {
  readonly model:StudioHumanModel;
  /** Rest (local) rotations by joint id. */
  readonly frames:ReadonlyMap<string,{readonly rest:THREE.Quaternion}>;
  readonly gear:StudioArcheryGear;
  /** Bow hand side; the draw hand is the other. */
  readonly bowHand:"left"|"right";
  /** The bow's frame from the current bones (as the clip places it). */
  readonly bowWorld:()=>THREE.Matrix4;
  /** Braced string centre and the arrow rest, in the bow frame. */
  readonly braceLocal:THREE.Vector3;
  readonly restLocal:THREE.Vector3;
  readonly arrowLength:number;
}
export type NockSteerPhase =
  | {readonly kind:"nock";readonly t:number;readonly timing:NockTiming}
  | {readonly kind:"lead";readonly t:number;
      /** The clip's own draw point (world), as Bow · draw places it. */
      readonly clipDraw:()=>THREE.Vector3};
export interface NockSteerResult {
  /** Arrow from quiver: the arrow in the draw hand (nock and tip direction). */
  readonly arrow?:{readonly nock:THREE.Vector3;readonly tip:THREE.Vector3};
  /** Bow · draw lead-in: the point the string is drawn to. */
  readonly draw?:THREE.Vector3;
}

export function nockScene(rig:NockSteerRig,bowWorld:THREE.Matrix4):NockScene{
  const {gear}=rig;
  gear.update();
  return {arrowNock:gear.arrowNockWorld(),arrowRim:gear.arrowRimWorld(),quiverUp:gear.quiverUpWorld(),
    torso:gear.torsoWorld(),...gear.torsoSize,side:rig.bowHand==="left"?-1:1,
    string:rig.braceLocal.clone().applyMatrix4(bowWorld),
    rest:rig.restLocal.clone().applyMatrix4(bowWorld),arrowLength:rig.arrowLength};
}

export function steerNock(rig:NockSteerRig,phase:NockSteerPhase):NockSteerResult{
  const {model}=rig;
  const {graph,bones}=model.human.spike;
  const drawHand=rig.bowHand==="left"?"right":"left";
  const joint=(role:string,side:"left"|"right")=>{
    const j=graph.joints.find(x=>x.role===role+"_"+side&&x.id.includes("arm["+side+",0]"));
    const b=j&&bones.get(j.id);
    if(!j||!b)throw new Error("Missing reach joint "+role);
    return {id:j.id,bone:b};
  };
  const at=(b:THREE.Object3D)=>b.getWorldPosition(new THREE.Vector3());
  const lead=phase.kind==="lead"?nockLeadWeight(phase.t):0;
  const steer=phase.kind==="nock"?nockSteerWeight(phase.t,phase.timing):lead;
  const bowIn=phase.kind==="nock"?nockBowInWeight(phase.t,phase.timing):lead;
  if(steer<=0&&bowIn<=0)return {};
  // Bow arm: draw the bow in toward its shoulder.
  if(bowIn>0){
    const shoulder=joint("shoulder",rig.bowHand),elbow=joint("elbow",rig.bowHand),wrist=joint("wrist",rig.bowHand);
    const S=at(shoulder.bone),W=at(wrist.bone);
    reachTwoBone(shoulder.bone,elbow.bone,()=>at(wrist.bone),W.clone().lerp(S,NOCK_BOW_IN),bowIn);
  }
  const bowWorld=rig.bowWorld();
  const scene=nockScene(rig,bowWorld);
  let hand:THREE.Vector3,arrow:NockSteerResult["arrow"];
  if(phase.kind==="nock"){
    const pose=nockPose(phase.t,phase.timing,scene);
    hand=pose.hand;
    if(phase.t>=phase.timing.grab)arrow={nock:hand,tip:pose.tip};
  }else{
    // From the braced string to the clip's draw point, in the bow's frame.
    const inverse=bowWorld.clone().invert();
    const clip=phase.clipDraw().applyMatrix4(inverse);
    hand=rig.braceLocal.clone().lerp(clip,1-lead).applyMatrix4(bowWorld);
  }
  if(steer>0){
    const wrist=joint("wrist",drawHand),rest=rig.frames.get(wrist.id)?.rest;
    if(rest){wrist.bone.quaternion.slerp(rest,steer);wrist.bone.updateWorldMatrix(false,true);}
    const pole=new THREE.Vector3().setFromMatrixColumn(scene.torso,0).multiplyScalar(scene.side)
      .addScaledVector(new THREE.Vector3().setFromMatrixColumn(scene.torso,1),.3);
    reachTwoBone(joint("shoulder",drawHand).bone,joint("elbow",drawHand).bone,
      ()=>drawingFingerContactWorld(model,drawHand),hand,steer,pole);
  }
  const fingers=drawingFingerContactWorld(model,drawHand);
  if(arrow)return {arrow:{nock:fingers,tip:arrow.tip}};
  if(phase.kind==="lead")return {draw:fingers.lerp(phase.clipDraw(),1-lead)};
  return {};
}
