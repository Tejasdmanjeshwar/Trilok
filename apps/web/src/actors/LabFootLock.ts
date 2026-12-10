import * as THREE from "three";

/**
 * C6.6 rework R1: planted feet stay put (foot locking, the usual last step
 * after matching the gait to the ground speed).
 *
 * While the body travels, a foot that comes down (near its recent lowest
 * height, barely moving vertically) is anchored where it landed. Until the
 * clip lifts it again, a two-bone leg solve (hip and knee) holds the ankle
 * so the foot stays on its anchor; the hold lets go when the foot lifts or
 * would have to stretch more than `MAX_REACH` from the clip's pose, and the
 * correction eases in and out so the leg never snaps.
 */
const PLANT_HEIGHT=.03,PLANT_VERTICAL_SPEED=.25,MAX_REACH=.14,EASE_SECONDS=.08;
const GROUND_WINDOW_SECONDS=1.2;

interface Leg {
  readonly hip:THREE.Bone;readonly knee:THREE.Bone;readonly ankle:THREE.Bone;
  readonly foot:THREE.Bone;readonly toe:THREE.Bone|undefined;
  anchor:THREE.Vector3|null;weight:number;lastLow:THREE.Vector3|null;
  history:{t:number;y:number}[];
}
export class LabFootLock {
  private readonly legs:Leg[];
  private time=0;
  /** Corrections applied last frame (m), for review metrics. */
  last:{left:number;right:number}={left:0,right:0};
  constructor(bones:(role:string)=>THREE.Bone|undefined){
    this.legs=(["left","right"] as const).map(side=>{
      const get=(r:string)=>{const b=bones(r+"_"+side);if(!b)throw new Error("Missing leg joint "+r+"_"+side);return b;};
      return {hip:get("hip"),knee:get("knee"),ankle:get("ankle"),foot:get("foot"),toe:bones("toe_"+side),
        anchor:null,weight:0,lastLow:null,history:[]};
    });
  }
  /** After the pose is applied. `travelling`: the body is moving over the
   * ground (locks only then; standing clips keep their own feet). */
  apply(dt:number,travelling:boolean):void{
    if(!(dt>0)||dt>.2){for(const l of this.legs){l.anchor=null;l.weight=0;l.lastLow=null;}return;}
    this.time+=dt;
    this.legs.forEach((leg,i)=>{
      const low=this.lowPoint(leg);
      leg.history.push({t:this.time,y:low.y});
      while(leg.history.length&&leg.history[0]!.t<this.time-GROUND_WINDOW_SECONDS)leg.history.shift();
      const ground=Math.min(...leg.history.map(h=>h.y));
      const vy=leg.lastLow?Math.abs(low.y-leg.lastLow.y)/dt:Infinity;
      leg.lastLow=low.clone();
      const planted=travelling&&low.y-ground<PLANT_HEIGHT&&vy<PLANT_VERTICAL_SPEED;
      if(planted&&(!leg.anchor||leg.anchor.distanceTo(low)>MAX_REACH))leg.anchor=low.clone();
      const step=dt/EASE_SECONDS;
      leg.weight=Math.max(0,Math.min(1,leg.weight+(planted?step:-step)));
      if(!planted&&leg.weight<=0)leg.anchor=null;
      let moved=0;
      if(leg.anchor&&leg.weight>0){
        const error=leg.anchor.clone().sub(low);
        error.y=Math.min(0,error.y);   // never lift the foot to an anchor
        if(error.lengthSq()<4e-6)error.set(0,0,0);
        const target=leg.ankle.getWorldPosition(new THREE.Vector3()).addScaledVector(error,leg.weight);
        if(error.lengthSq()>0)moved=solveLeg(leg,target);
      }
      if(i===0)this.last.left=moved;else this.last.right=moved;
    });
  }
  private lowPoint(leg:Leg):THREE.Vector3{
    const a=leg.foot.getWorldPosition(new THREE.Vector3());
    const b=leg.toe?.getWorldPosition(new THREE.Vector3());
    return b&&b.y<a.y?b:a;
  }
  reset():void{for(const l of this.legs){l.anchor=null;l.weight=0;l.lastLow=null;l.history=[];}}
}

/** Rotate a bone in world space by `r` (its children follow). */
function turn(bone:THREE.Bone,r:THREE.Quaternion):void{
  const parent=bone.parent?bone.parent.getWorldQuaternion(new THREE.Quaternion()):new THREE.Quaternion();
  bone.quaternion.premultiply(parent.clone().invert().multiply(r).multiply(parent)).normalize();
  bone.updateMatrixWorld(true);
}
/** Two-bone solve: bend the knee to the hip-ankle distance wanted, then
 * swing the hip so the ankle reaches `target`, keeping the knee's plane.
 * Returns how far the ankle moved (m). */
export function solveLeg(leg:{hip:THREE.Bone;knee:THREE.Bone;ankle:THREE.Bone},target:THREE.Vector3):number{
  const A=leg.hip.getWorldPosition(new THREE.Vector3());
  const B=leg.knee.getWorldPosition(new THREE.Vector3());
  const C=leg.ankle.getWorldPosition(new THREE.Vector3());
  const start=C.clone();
  const upper=A.distanceTo(B),lower=B.distanceTo(C);
  const reach=A.distanceTo(C);
  // Never straighten past the pose's own reach limit (a straight knee has
  // no stable bend to solve), and leave a reach that is already right.
  const want=THREE.MathUtils.clamp(A.distanceTo(target),Math.abs(upper-lower)+1e-3,
    Math.max(reach,upper+lower-1e-3));
  // Knee: interior angle for the wanted hip-ankle distance.
  const ba=A.clone().sub(B).normalize(),bc=C.clone().sub(B).normalize();
  const now=Math.acos(THREE.MathUtils.clamp(ba.dot(bc),-1,1));
  const wanted=Math.acos(THREE.MathUtils.clamp((upper*upper+lower*lower-want*want)/(2*upper*lower),-1,1));
  const axis=ba.clone().cross(bc);
  if(axis.lengthSq()>1e-10&&Math.abs(want-reach)>1e-4){
    axis.normalize();
    // Rotating bc about axis (ba x bc) by +d moves it away from ba (opens).
    turn(leg.knee,new THREE.Quaternion().setFromAxisAngle(axis,wanted-now));
  }
  // Hip: swing the hip-ankle line onto the target.
  const C2=leg.ankle.getWorldPosition(new THREE.Vector3());
  const from=C2.sub(A).normalize(),to=target.clone().sub(A).normalize();
  turn(leg.hip,new THREE.Quaternion().setFromUnitVectors(from,to));
  return leg.ankle.getWorldPosition(new THREE.Vector3()).distanceTo(start);
}
