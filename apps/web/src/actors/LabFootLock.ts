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
/**
 * 6d stage C (the idle foot slide, owner: feet glide while standing). While
 * the body stands (no clip of its own on the legs), planted feet are held
 * too: turning on the spot, a guard, a breath or a blend settling no longer
 * drags them over the ground. A held foot the pose pulls more than
 * `reach` away takes a short step to where the pose has it, lifted
 * `lift` m at its middle over `seconds` (one foot at a time), instead of
 * gliding there.
 */
export const STANDING_FOOT_LOCK={enabled:true,reach:.08,seconds:.2,lift:.05};

interface Point {history:{t:number;y:number}[];last:THREE.Vector3|null}
interface Leg {
  readonly hip:THREE.Bone;readonly knee:THREE.Bone;readonly ankle:THREE.Bone;
  readonly foot:THREE.Bone;readonly toe:THREE.Bone|undefined;
  /** Which point the foot pivots on (state-machine rework, owner: feet
   * slide when walking): the heel end (the foot bone) from touchdown, then
   * the ball (the toe) as the heel rises; null: free. */
  mode:"heel"|"toe"|null;
  anchor:THREE.Vector3|null;weight:number;
  /** The horizontal correction applied last frame (carried over when the
   * pivot moves from heel to ball, so the foot does not jump). */
  error:THREE.Vector3;
  /** Released for over-reach: no new anchor until the foot lifts. */
  blocked:boolean;
  /** Standing: a corrective step under way (from where the foot was held). */
  step:{from:THREE.Vector3;t:number}|null;
  heel:Point;ball:Point;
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
        mode:null,anchor:null,weight:0,error:new THREE.Vector3(),blocked:false,step:null,
        heel:{history:[],last:null},ball:{history:[],last:null}};
    });
  }
  /** Is this point planted this frame (near its recent lowest, barely
   * moving vertically)? Updates its history. */
  private planted(p:Point,at:THREE.Vector3,dt:number):boolean{
    p.history.push({t:this.time,y:at.y});
    while(p.history.length&&p.history[0]!.t<this.time-GROUND_WINDOW_SECONDS)p.history.shift();
    const ground=Math.min(...p.history.map(h=>h.y));
    const vy=p.last?Math.abs(at.y-p.last.y)/dt:Infinity;
    p.last=at.clone();
    return at.y-ground<PLANT_HEIGHT&&vy<PLANT_VERTICAL_SPEED;
  }
  /** Corrective steps taken while standing (review). */
  standingSteps=0;
  /** After the pose is applied. `travelling`: the body is moving over the
   * ground; `standing` (6d stage C): it stands with no clip of its own on
   * the legs (STANDING_FOOT_LOCK). Otherwise clips keep their own feet. */
  apply(dt:number,travelling:boolean,standing=false):void{
    if(!(dt>0)||dt>.2){for(const l of this.legs)this.free(l);return;}
    this.time+=dt;
    const stand=standing&&!travelling&&STANDING_FOOT_LOCK.enabled;
    const active=travelling||stand;
    if(!stand)for(const l of this.legs)l.step=null;
    this.legs.forEach((leg,i)=>{
      const heelAt=leg.foot.getWorldPosition(new THREE.Vector3());
      const ballAt=leg.toe?leg.toe.getWorldPosition(new THREE.Vector3()):heelAt.clone();
      const heelDown=active&&this.planted(leg.heel,heelAt,dt);
      const ballDown=active&&this.planted(leg.ball,ballAt,dt);
      if(leg.step){
        // A standing step: from where the foot was held to where the pose
        // has it, lifted at its middle; then it plants again there.
        const c=STANDING_FOOT_LOCK;
        leg.step.t+=dt/c.seconds;
        const k=Math.min(1,leg.step.t),e=k*k*(3-2*k);
        const point=leg.mode==="toe"?ballAt:heelAt;
        const at=leg.step.from.clone().lerp(point,e);at.y=point.y+Math.sin(Math.PI*k)*c.lift;
        const error=at.sub(point);
        let moved=0;
        if(error.lengthSq()>4e-6)moved=solveLeg(leg,leg.ankle.getWorldPosition(new THREE.Vector3()).add(error));
        if(k>=1){leg.step=null;leg.mode=null;leg.anchor=null;leg.weight=0;leg.error.set(0,0,0);leg.blocked=false;}
        if(i===0)this.last.left=moved;else this.last.right=moved;
        return;
      }
      if(!heelDown&&!ballDown)leg.blocked=false;
      // Pivot: heel from touchdown; the ball once the heel lifts (the
      // anchor carries last frame's correction so nothing jumps).
      if(!leg.blocked){
        if(leg.mode===null&&(heelDown||ballDown)){
          leg.mode=heelDown?"heel":"toe";
          leg.anchor=(heelDown?heelAt:ballAt).clone();leg.error.set(0,0,0);
        }else if(leg.mode==="heel"&&!heelDown){
          if(ballDown){leg.mode="toe";leg.anchor=ballAt.clone().add(leg.error);}
          else leg.mode=null;
        }else if(leg.mode==="toe"&&!ballDown)leg.mode=null;
      }
      const point=leg.mode==="toe"?ballAt:heelAt;
      if(stand&&leg.mode&&leg.anchor&&leg.weight>=1&&leg.anchor.distanceTo(point)>STANDING_FOOT_LOCK.reach&&
        !this.legs.some(l=>l.step)){
        // Pulled too far while standing: step there (one foot at a time;
        // the other holds until this one is down).
        leg.step={from:leg.anchor.clone(),t:0};
        this.standingSteps++;
        if(i===0)this.last.left=0;else this.last.right=0;
        return;
      }
      if(leg.mode&&leg.anchor&&leg.anchor.distanceTo(point)>MAX_REACH){
        // Too far from the clip's own pose: let go (ease out), no re-anchor
        // until this foot lifts (re-anchoring mid-stance was a visible hop).
        leg.mode=null;leg.blocked=true;
      }
      const step=dt/EASE_SECONDS;
      leg.weight=Math.max(0,Math.min(1,leg.weight+(leg.mode?step:-step)));
      let moved=0;
      if(leg.anchor&&leg.weight>0){
        const error=leg.mode?leg.anchor.clone().sub(point):leg.error.clone();
        error.y=Math.min(0,error.y);   // never lift the foot to an anchor
        if(error.lengthSq()<4e-6)error.set(0,0,0);
        if(leg.mode)leg.error.copy(error).setY(0);
        const target=leg.ankle.getWorldPosition(new THREE.Vector3()).addScaledVector(error,leg.weight);
        if(error.lengthSq()>0)moved=solveLeg(leg,target);
        // A second pass: the hip swing also turns the foot, so the pivot
        // lands a little off (5-22 mm measured); correct what is left.
        if(leg.mode&&leg.weight>=1){
          const pivot=(leg.mode==="toe"?(leg.toe??leg.foot):leg.foot).getWorldPosition(new THREE.Vector3());
          const rest=leg.anchor.clone().sub(pivot);rest.y=Math.min(0,rest.y);
          if(rest.lengthSq()>1e-6&&rest.lengthSq()<MAX_REACH*MAX_REACH)
            moved+=solveLeg(leg,leg.ankle.getWorldPosition(new THREE.Vector3()).add(rest));
        }
      }
      if(leg.weight<=0){leg.anchor=null;leg.error.set(0,0,0);}
      if(i===0)this.last.left=moved;else this.last.right=moved;
    });
  }
  private free(l:Leg):void{l.mode=null;l.anchor=null;l.weight=0;l.error.set(0,0,0);l.blocked=false;l.step=null;l.heel.last=null;l.ball.last=null;}
  reset():void{for(const l of this.legs){this.free(l);l.heel.history=[];l.ball.history=[];}}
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
