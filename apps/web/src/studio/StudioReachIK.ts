import * as THREE from "three";

/**
 * Analytic two-bone reach on posed bones (presentation only): bend the elbow
 * so the shoulder-to-hand distance matches the target's, swing the shoulder
 * to point the hand at it, then roll the arm about the shoulder-to-hand line
 * so the elbow points toward `pole` (when given). The hand point (`end`)
 * rides on the elbow bone's children, so it moves rigidly with the forearm.
 * `weight` moves the hand only part of the way (0 leaves the pose as it
 * is); the elbow roll follows the same weight. Distances the arm can't span
 * are clamped just short of straight or folded.
 */
export function reachTwoBone(shoulder:THREE.Bone,elbow:THREE.Bone,end:()=>THREE.Vector3,
  target:THREE.Vector3,weight=1,pole?:THREE.Vector3):void{
  if(!(weight>0))return;
  const w=Math.min(1,weight);
  const pos=(b:THREE.Object3D)=>b.getWorldPosition(new THREE.Vector3());
  shoulder.updateWorldMatrix(true,true);
  const S=pos(shoulder),E=pos(elbow),H0=end();
  const goal=H0.clone().lerp(target,w);
  const a=S.distanceTo(E),b=E.distanceTo(H0);
  if(a<1e-6||b<1e-6)return;
  const d=THREE.MathUtils.clamp(S.distanceTo(goal),Math.abs(a-b)+1e-3,a+b-1e-3);
  // Elbow: interior angle at E from the law of cosines.
  const toS=S.clone().sub(E),toH=H0.clone().sub(E);
  let n=toS.clone().cross(toH);
  if(n.lengthSq()<1e-12)n=new THREE.Vector3(0,0,1).cross(toS);
  n.normalize();
  const now=toS.angleTo(toH);
  const want=Math.acos(THREE.MathUtils.clamp((a*a+b*b-d*d)/(2*a*b),-1,1));
  // Turning toH about n by +x makes the angle from toS grow by x.
  turn(elbow,n,want-now);
  // Shoulder: swing the hand onto the goal.
  const H1=end();
  turn(shoulder,...between(H1.sub(S),goal.clone().sub(S)));
  if(!pole)return;
  // Elbow direction: roll about the shoulder-to-hand line toward the pole.
  const line=goal.clone().sub(S).normalize();
  const flat=(v:THREE.Vector3)=>v.clone().addScaledVector(line,-v.dot(line));
  const elbowNow=flat(pos(elbow).sub(S)),wanted=flat(pole);
  if(elbowNow.lengthSq()<1e-8||wanted.lengthSq()<1e-8)return;
  const roll=Math.atan2(elbowNow.clone().cross(wanted).dot(line),elbowNow.dot(wanted));
  turn(shoulder,line,roll*w);
}

/** Axis and angle that turn direction a onto direction b. */
function between(a:THREE.Vector3,b:THREE.Vector3):[THREE.Vector3,number]{
  const q=new THREE.Quaternion().setFromUnitVectors(a.normalize(),b.normalize());
  const axis=new THREE.Vector3(q.x,q.y,q.z);
  const s=axis.length();
  return s>1e-9?[axis.divideScalar(s),2*Math.atan2(s,q.w)]:[new THREE.Vector3(1,0,0),0];
}
/** Rotate a bone in world space about `axis` (children follow). */
function turn(bone:THREE.Bone,axis:THREE.Vector3,radians:number):void{
  if(Math.abs(radians)<1e-9)return;
  const parent=bone.parent?bone.parent.getWorldQuaternion(new THREE.Quaternion()):new THREE.Quaternion();
  const r=new THREE.Quaternion().setFromAxisAngle(axis,radians);
  bone.quaternion.premultiply(parent.clone().invert().multiply(r).multiply(parent)).normalize();
  bone.updateWorldMatrix(false,true);
}
