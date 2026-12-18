import * as THREE from "three";

/**
 * C6.6 7b.0: the reverse foot (owner, 18 Dec: "build the reverse foot with
 * roll and toe planting"). The industry's foot rig (Maya's and Rigify's
 * reverse foot; the roll of Unity's and Unreal's foot IK): a planted foot
 * is a rigid sole on the ground, turned by one Roll about three nested
 * pivots on its lateral axis:
 *  - roll < 0: on the heel; the toes lift (the foot pivots on the heel);
 *  - 0 < roll <= ball: onto the ball; the heel lifts and the toes stay
 *    planted (the toe joint bends back by as much: toe planting);
 *  - roll > ball: up onto the toe tips; the toes, now bent as far as the
 *    ball roll took them, lift with the foot about their tips.
 * Pure geometry: it says where the ankle and the toes must be (world
 * transforms); the caller's leg IK and joint fits put them there. Shared by
 * the Studio's posing and, next, the Lab's foot lock (same rules for every
 * fighter).
 */
export const REVERSE_FOOT_CONFIG={
  /** The heel's contact point: this far behind the ankle, on the ground (m). */
  heelBackMeters:.05,
  /** The toe tips: this far ahead of the toe joint (m). */
  toeTipMeters:.05,
  /** Roll range (rad): back onto the heel; forward onto the toe tips. */
  roll:{min:-.5,max:1.2},
  /** Roll taken on the ball before the foot goes up onto the tips (rad),
   * at most the toes' own backward bend (the caller clamps it to the toe
   * joint's limit). About 35 degrees: a heel rise on planted toes. */
  ballRadians:.6,
};

/** A foot planted on the ground: its bones' world transforms at roll 0
 * and the pivots it rolls about (world). */
export interface PlantedFoot{
  readonly ankle:THREE.Matrix4;
  readonly toe:THREE.Matrix4;
  readonly heel:THREE.Vector3;
  readonly ball:THREE.Vector3;
  readonly tip:THREE.Vector3;
  /** The roll axis (unit): positive roll about it lifts the heel. */
  readonly axis:THREE.Vector3;
}
export interface RolledFoot{readonly ankle:THREE.Matrix4;readonly toe:THREE.Matrix4;
  /** Which pivot carries the foot now. */readonly pivot:"heel"|"flat"|"ball"|"tip"}

/** Plants a foot where its bones are now, on a ground of height `groundY`
 * (world, up +Y). `ankleAxis` (world), when given, is the ankle's own
 * flexion axis: the foot rolls about it laid level, so the roll is one the
 * ankle can make (a foot that toes out has an oblique ankle axis; a roll
 * across the foot would ask the ankle for an inversion it does not have).
 * Without it the foot rolls across its length. */
export function plantFoot(ankle:THREE.Object3D,toe:THREE.Object3D,groundY:number,ankleAxis?:THREE.Vector3,cfg=REVERSE_FOOT_CONFIG):PlantedFoot{
  ankle.updateWorldMatrix(true,false);toe.updateWorldMatrix(true,false);
  const a=new THREE.Vector3().setFromMatrixPosition(ankle.matrixWorld);
  const ball=new THREE.Vector3().setFromMatrixPosition(toe.matrixWorld);
  const up=new THREE.Vector3(0,1,0);
  const forward=ball.clone().sub(a).projectOnPlane(up);
  if(forward.lengthSq()<1e-10)throw new Error("A foot with no length along the ground");
  forward.normalize();
  const heel=a.clone().setY(groundY).addScaledVector(forward,-cfg.heelBackMeters);
  const tip=ball.clone().setY(groundY).addScaledVector(forward,cfg.toeTipMeters);
  // Positive roll lifts the heel: a turn about up x forward tips the heel's
  // side (behind the ball) upward.
  const across=new THREE.Vector3().crossVectors(up,forward).normalize();
  const level=ankleAxis?.clone().projectOnPlane(up);
  const axis=level&&level.lengthSq()>1e-6?level.normalize().multiplyScalar(Math.sign(level.dot(across))||1):across;
  return {ankle:ankle.matrixWorld.clone(),toe:toe.matrixWorld.clone(),heel,ball,tip,axis};
}
/** The planted foot moved by `delta` (world): a foot placed elsewhere keeps
 * its orientation and pivots. */
export function movePlantedFoot(f:PlantedFoot,delta:THREE.Vector3):PlantedFoot{
  const t=new THREE.Matrix4().makeTranslation(delta.x,delta.y,delta.z);
  return {ankle:t.clone().multiply(f.ankle),toe:t.clone().multiply(f.toe),heel:f.heel.clone().add(delta),
    ball:f.ball.clone().add(delta),tip:f.tip.clone().add(delta),axis:f.axis.clone()};
}
/** A turn of `radians` about `axis` through `pivot` (world). */
function turnAbout(pivot:THREE.Vector3,axis:THREE.Vector3,radians:number):THREE.Matrix4{
  return new THREE.Matrix4().makeTranslation(pivot.x,pivot.y,pivot.z)
    .multiply(new THREE.Matrix4().makeRotationAxis(axis,radians))
    .multiply(new THREE.Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z));
}
/** Where the ankle and the toes go for a roll. `ballRadians` is the roll
 * taken on the ball (the toes' backward bend). */
export function rollFoot(f:PlantedFoot,roll:number,ballRadians:number):RolledFoot{
  if(roll<0){
    const m=turnAbout(f.heel,f.axis,roll);
    return {ankle:m.clone().multiply(f.ankle),toe:m.clone().multiply(f.toe),pivot:"heel"};
  }
  if(roll===0)return {ankle:f.ankle.clone(),toe:f.toe.clone(),pivot:"flat"};
  const onBall=Math.min(roll,ballRadians),onTip=roll-onBall;
  const ball=turnAbout(f.ball,f.axis,onBall);
  if(onTip<=0)return {ankle:ball.clone().multiply(f.ankle),toe:f.toe.clone(),pivot:"ball"};
  const tip=turnAbout(f.tip,f.axis,onTip);
  return {ankle:tip.clone().multiply(ball).multiply(f.ankle),toe:tip.clone().multiply(f.toe),pivot:"tip"};
}
