import * as THREE from "three";
import type {FloorAt} from "./LabPropPhysics";

/**
 * C6.6 6d stage D (owner: the body goes from its death clip to a ragdoll at
 * ground contact). A particle ragdoll (Verlet, position-based constraints):
 * a particle at each major joint, the bones as distance constraints, the
 * pelvis and the chest braced as rigid blocks, limits on how far the spine,
 * neck, elbows and knees may fold, and the floor. It starts from the death
 * clip's last two frames (so it carries the fall's own momentum) and drives
 * the skeleton: each limb bone turns, by the least rotation, from where it
 * pointed at the start to where its child particle is now; the pelvis and
 * chest turn with their blocks. Bones it does not drive (hands, feet, head,
 * fingers) keep their pose relative to their parent.
 */
export const RAGDOLL_CONFIG={
  gravity:9.81,
  /** Velocity kept per second in the air and on the floor (Verlet damping). */
  airDamping:.6,floorFriction:.12,
  /** Constraint passes per step, and the fixed step (s). */
  iterations:12,step:1/120,
  /** Never faster than this at the start (m/s): a clip's hitch is not a throw. */
  maxStartSpeed:6,
  /** At rest below this speed (m/s) for `sleepSeconds`, then frozen. */
  sleepSpeed:.02,sleepSeconds:.3,
  /** The last of the motion dies away: damping on what touches the ground
   * comes on from `from` over `over` (s), up to `perSecond`, so the body
   * comes to rest instead of being stopped. */
  calm:{from:.8,over:1.6,perSecond:10},
  /** How close a folded joint's ends may come, as a share of the bones' sum. */
  foldShare:{elbow:.25,knee:.3,spine:.75,neck:.7},
  /** Guards (deg): how far the chest may twist against the pelvis from the
   * body's rest pose (neutral), and how far a knee may straighten past its
   * rest pose. (Bending is the pose match's.) */
  limits:{spineTwist:30,kneePast:8,
    /** A knee further past than this in one step is a misread, not held. */
    misreadDeg:60},
  /** The pose match: the share of the way each bone turns back toward the
   * death clip's last frame per constraint pass, and how long it takes to
   * come on. Strong: the ragdoll only settles the clip's own pose. */
  pose:{pull:.2,rampSeconds:.05},
  /** Settling only: if the pelvis ever moves further than this (m) from
   * where the clip left it, that is a fault, and the body goes back to the
   * clip's last frame and stays there (never a deformity). */
  maxSettleMeters:.35,returnSeconds:.5,
  /** What the clip left under uneven ground comes up out of it over this (s). */
  riseSeconds:.35,
  /** No joint thinner than this against the floor (m); a joint the clip's
   * last frame has within `contactHeight` of the floor rests at that height. */
  minRadius:.02,contactHeight:.35,
};

/** Particle roles, their collision radius (m). */
const PARTICLES:Readonly<Record<string,number>>={
  pelvis:.12,spine_lower:.12,chest:.13,neck:.07,head:.1,
  shoulder_left:.07,shoulder_right:.07,elbow_left:.05,elbow_right:.05,wrist_left:.04,wrist_right:.04,
  palm_left:.04,palm_right:.04,hip_left:.09,hip_right:.09,knee_left:.06,knee_right:.06,
  ankle_left:.05,ankle_right:.05,toe_left:.03,toe_right:.03,
};
/** Bones (distance constraints) between particles. */
const LINKS:readonly (readonly [string,string])[]=[
  ["pelvis","spine_lower"],["spine_lower","chest"],["chest","neck"],["neck","head"],
  ...(["left","right"] as const).flatMap(s=>[
    ["chest","shoulder_"+s],["shoulder_"+s,"elbow_"+s],["elbow_"+s,"wrist_"+s],["wrist_"+s,"palm_"+s],
    ["pelvis","hip_"+s],["hip_"+s,"knee_"+s],["knee_"+s,"ankle_"+s],["ankle_"+s,"toe_"+s]] as [string,string][]),
];
/** Rigid blocks: every pair inside is held at its start distance. */
const BLOCKS:readonly (readonly string[])[]=[
  ["pelvis","hip_left","hip_right","spine_lower"],
  ["chest","neck","shoulder_left","shoulder_right"],
];
/** The bones the pose match turns: [from, to, the block whose frame holds
 * its direction]. The chest block's own turn rides the spine and the
 * shoulders' directions in the pelvis's frame. */
const SHAPE:readonly (readonly [string,string,"pelvis"|"chest"])[]=[
  ["spine_lower","chest","pelvis"],["chest","neck","pelvis"],["neck","head","chest"],
  ...(["left","right"] as const).flatMap(s=>[
    ["chest","shoulder_"+s,"pelvis"],["shoulder_"+s,"elbow_"+s,"chest"],["elbow_"+s,"wrist_"+s,"chest"],["wrist_"+s,"palm_"+s,"chest"],
    ["hip_"+s,"knee_"+s,"pelvis"],["knee_"+s,"ankle_"+s,"pelvis"],["ankle_"+s,"toe_"+s,"pelvis"]] as [string,string,"pelvis"|"chest"][]),
];
/** Fold limits: [a, joint, b, kind]: a and b may not come closer than a
 * share of |a-joint| + |joint-b|. */
const FOLDS:readonly (readonly [string,string,string,keyof typeof RAGDOLL_CONFIG.foldShare])[]=[
  ["pelvis","spine_lower","chest","spine"],["chest","neck","head","neck"],
  ...(["left","right"] as const).flatMap(s=>[
    ["shoulder_"+s,"elbow_"+s,"wrist_"+s,"elbow"],["hip_"+s,"knee_"+s,"ankle_"+s,"knee"]] as [string,string,string,"elbow"|"knee"][]),
];
/** Driven bones: the bone at a role turns toward the particle at `to`. */
const AIMS:readonly (readonly [string,string])[]=[
  ["spine_lower","chest"],["neck","head"],
  ...(["left","right"] as const).flatMap(s=>[
    ["shoulder_"+s,"elbow_"+s],["elbow_"+s,"wrist_"+s],["wrist_"+s,"palm_"+s],
    ["hip_"+s,"knee_"+s],["knee_"+s,"ankle_"+s],["ankle_"+s,"toe_"+s]] as [string,string][]),
];
/** Bones turned with a block: [role, up from, up to, side from, side to]. */
/** The chest's block (turned as one by the spine's limits). */
const CHEST_BLOCK=["chest","neck","shoulder_left","shoulder_right"] as const;
const PELVIS_BLOCK=["pelvis","hip_left","hip_right","spine_lower"] as const;
const DEG=Math.PI/180;
const FRAMES:readonly (readonly [string,string,string,string,string])[]=[
  ["pelvis","pelvis","spine_lower","hip_right","hip_left"],
  ["chest","chest","neck","shoulder_right","shoulder_left"],
];

interface Particle{at:THREE.Vector3;prev:THREE.Vector3;radius:number;
  /** How far under its place on the ground it started (m). */
  sunk:number}
interface Distance{a:string;b:string;length:number;min?:boolean;max?:boolean}

/** An orthonormal frame from an up and a side direction. */
function basis(up:THREE.Vector3,side:THREE.Vector3):THREE.Quaternion{
  const y=up.clone().normalize();
  const x=side.clone().addScaledVector(y,-side.dot(y));
  if(x.lengthSq()<1e-10)x.set(1,0,0).addScaledVector(y,-y.x);
  x.normalize();
  const z=x.clone().cross(y).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z));
}

/** A block's frame: the pelvis's from between its hips up to the spine, the
 * chest's from its own up to the neck; across, right to left. */
function blockFrame(which:"pelvis"|"chest",P:(r:string)=>THREE.Vector3):THREE.Quaternion{
  return which==="pelvis"
    ?basis(P("spine_lower").clone().sub(P("hip_left").clone().add(P("hip_right")).multiplyScalar(.5)),P("hip_left").clone().sub(P("hip_right")))
    :basis(P("neck").clone().sub(P("chest")),P("shoulder_left").clone().sub(P("shoulder_right")));
}
/** A hinge's angle (rad): the lower bone (j → c) off the upper's line
 * (a → j), toward `bend`; null where the bend side is unknown (the upper
 * bone along it). */
function hingeAngle(a:THREE.Vector3,j:THREE.Vector3,c:THREE.Vector3,bend:THREE.Vector3):number|null{
  const t=j.clone().sub(a);
  if(t.lengthSq()<1e-10)return null;
  t.normalize();
  const n=bend.clone().addScaledVector(t,-bend.dot(t));
  if(n.lengthSq()<.25)return null;
  n.normalize();
  const k=c.clone().sub(j);
  if(k.lengthSq()<1e-18)return null;
  return Math.atan2(k.dot(n),k.dot(t));
}

export class LabRagdoll{
  private readonly particles=new Map<string,Particle>();
  private readonly distances:Distance[]=[];
  /** Per driven bone: its world rotation and aim (or frame) at the start. */
  private readonly aims:{bone:THREE.Object3D;to:string;from:string;q0:THREE.Quaternion;d0:THREE.Vector3}[]=[];
  private readonly frames:{bone:THREE.Object3D;q0:THREE.Quaternion;b0:THREE.Quaternion;spec:readonly string[]}[]=[];
  /** Every skeleton bone under the pelvis, parents first, with its local
   * rotation at the start (the undriven keep it). */
  private readonly order:{bone:THREE.Object3D;local:THREE.Quaternion}[]=[];
  private readonly pelvisBone:THREE.Object3D;
  /** The knees' limits' reference, from the rest pose: forward (where the
   * feet point) in the pelvis block's frame, and each knee's angle. */
  private readonly limitRef:{forwardInPelvis:THREE.Vector3;knees:Record<string,number>;chestInPelvis:THREE.Quaternion}|null=null;
  /** Review: the largest correction the limits made in the last step (deg). */
  limitFix=0;
  /** The pose it relaxes into (see the constructor). */
  private readonly shape:{a:string;b:string;block:"pelvis"|"chest";dir:THREE.Vector3}[]=[];
  /** Where each particle started (the fault fallback) and whether the
   * settling faulted (review). */
  private readonly start=new Map<string,THREE.Vector3>();
  faulted=false;
  /** Review: the same, by joint (twist, knee). */
  limitBy:Record<string,number>={};
  private carry=0;
  private quiet=0;
  asleep=false;
  /** Seconds simulated (review). */
  seconds=0;
  /**
   * `bones`: the skeleton's bone for a role. `previous`: each particle
   * role's world position one frame (`dt` s) before now (the clip's own
   * motion), or null to start at rest.
   */
  constructor(bones:(role:string)=>THREE.Object3D|undefined,previous:ReadonlyMap<string,THREE.Vector3>|null,dt:number,
    rest?:(role:string)=>THREE.Vector3|undefined,target?:(role:string)=>THREE.Vector3|undefined){
    const pelvis=bones("pelvis");
    if(!pelvis)throw new Error("Ragdoll needs a pelvis");
    this.pelvisBone=pelvis;
    pelvis.updateWorldMatrix(true,true);
    const c=RAGDOLL_CONFIG;
    for(const [role,radius] of Object.entries(PARTICLES)){
      const b=bones(role);
      if(!b)continue;
      const at=b.getWorldPosition(new THREE.Vector3());
      const before=previous?.get(role);
      const v=before&&dt>0?at.clone().sub(before).divideScalar(dt).clampLength(0,c.maxStartSpeed):new THREE.Vector3();
      // Verlet: the previous position one step back along the velocity.
      this.particles.set(role,{at,prev:at.clone().addScaledVector(v,-c.step),radius,sunk:0});
    }
    const has=(r:string)=>this.particles.has(r);
    const dist=(a:string,b:string)=>this.particles.get(a)!.at.distanceTo(this.particles.get(b)!.at);
    // The guards' reference: the body's own rest pose (neutral) where
    // known, else its pose now: forward (where the feet point) in the pelvis
    // block's frame, the chest block's turn in it, each knee's angle.
    const restAt=new Map<string,THREE.Vector3>();
    for(const r of Object.keys(PARTICLES)){const v=rest?.(r);if(v)restAt.set(r,v);}
    const ref:(r:string)=>THREE.Vector3|undefined=[...PELVIS_BLOCK,...CHEST_BLOCK,"knee_left","knee_right","ankle_left","ankle_right"].every(r=>restAt.has(r))
      ?r=>restAt.get(r):r=>this.particles.get(r)?.at;
    if([...PELVIS_BLOCK,...CHEST_BLOCK].every(r=>ref(r)&&has(r))){
      const R=(r:string)=>ref(r)!;
      const qpRest=blockFrame("pelvis",R),qcRest=blockFrame("chest",R);
      const toes=new THREE.Vector3();
      for(const s of ["left","right"])if(ref("ankle_"+s)&&ref("toe_"+s))toes.add(R("toe_"+s).clone().sub(R("ankle_"+s)));
      const f=toes.applyQuaternion(qpRest.clone().invert()).setY(0);
      const forwardInPelvis=f.lengthSq()>1e-8?f.normalize():new THREE.Vector3(0,0,1);
      const back=forwardInPelvis.clone().applyQuaternion(qpRest).negate();
      const knees:Record<string,number>={};
      for(const s of ["left","right"]){
        const k=ref("hip_"+s)&&ref("knee_"+s)&&ref("ankle_"+s)?hingeAngle(R("hip_"+s),R("knee_"+s),R("ankle_"+s),back):null;
        if(k!==null)knees[s]=k;
      }
      this.limitRef={forwardInPelvis,knees,chestInPelvis:qpRest.clone().invert().multiply(qcRest)};
    }
    // The pose it relaxes into: the death clip's own last frame (a natural
    // way to lie, made for this fall): each bone's direction in the frame of
    // the block it hangs from.
    if(target&&[...PELVIS_BLOCK,...CHEST_BLOCK].every(r=>target(r)&&has(r))){
      const T=(r:string)=>target(r)!;
      const frames={pelvis:blockFrame("pelvis",T),chest:blockFrame("chest",T)};
      for(const [a,b,block] of SHAPE){
        if(!has(a)||!has(b)||!target(a)||!target(b))continue;
        const d=T(b).clone().sub(T(a));
        if(d.lengthSq()<1e-10)continue;
        this.shape.push({a,b,block,dir:d.normalize().applyQuaternion(frames[block].clone().invert())});
      }
    }
    for(const [a,b] of LINKS)if(has(a)&&has(b))this.distances.push({a,b,length:dist(a,b)});
    for(const block of BLOCKS){
      const inside=block.filter(has);
      for(let i=0;i<inside.length;i++)for(let j=i+1;j<inside.length;j++)
        if(!LINKS.some(([x,y])=>x===inside[i]&&y===inside[j]||x===inside[j]&&y===inside[i]))
          this.distances.push({a:inside[i]!,b:inside[j]!,length:dist(inside[i]!,inside[j]!)});
    }
    for(const [a,j,b,kind] of FOLDS)if(has(a)&&has(j)&&has(b))
      this.distances.push({a,b,length:(dist(a,j)+dist(j,b))*c.foldShare[kind],min:true});
    for(const [role,to] of AIMS){
      const bone=bones(role);
      if(!bone||!has(role)||!has(to))continue;
      this.aims.push({bone,from:role,to,q0:bone.getWorldQuaternion(new THREE.Quaternion()),
        d0:this.particles.get(to)!.at.clone().sub(this.particles.get(role)!.at).normalize()});
    }
    for(const spec of FRAMES){
      const bone=bones(spec[0]);
      if(!bone||!spec.slice(1).every(has))continue;
      this.frames.push({bone,spec,q0:bone.getWorldQuaternion(new THREE.Quaternion()),b0:this.frameOf(spec)});
    }
    for(const [r,p] of this.particles)this.start.set(r,p.at.clone());
    pelvis.traverse(o=>{if((o as THREE.Bone).isBone)this.order.push({bone:o,local:o.quaternion.clone()});});
  }
  private frameOf(spec:readonly string[]):THREE.Quaternion{
    const p=(r:string)=>this.particles.get(r)!.at;
    return basis(p(spec[2]!).clone().sub(p(spec[1]!)),p(spec[4]!).clone().sub(p(spec[3]!)));
  }
  private blockFrame(which:"pelvis"|"chest"):THREE.Quaternion{return blockFrame(which,r=>this.particles.get(r)!.at);}
  /** Moves a particle by `d` as a limit's stop: what carried it into the
   * limit is taken out of its speed, and nothing is added. */
  private shift(p:Particle,d:THREE.Vector3):void{
    const len=d.length();
    if(len<1e-12)return;
    const dir=d.clone().divideScalar(len);
    const into=Math.max(0,-p.at.clone().sub(p.prev).dot(dir));
    p.at.add(d);
    p.prev.add(d).addScaledVector(dir,-Math.min(into,len));
  }
  /** The guards: the chest's twist against the pelvis, and the knees,
   * which bend backward only (the shin behind the thigh's line), never much
   * straighter than at rest. (Bending is the pose match's; which way an
   * elbow bends turns with the whole arm, so only its fold limit holds it.) */
  private limit():void{
    const ref=this.limitRef;
    if(!ref)return;
    // Twist: the chest block's turn
    // about the spine against the pelvis's, from rest; only the chest turns
    // back (the pelvis lies on the floor).
    const qp=this.blockFrame("pelvis"),qc=this.blockFrame("chest");
    const d=qp.clone().invert().multiply(qc).multiply(ref.chestInPelvis.clone().invert());
    const up=new THREE.Vector3(0,1,0).applyQuaternion(ref.chestInPelvis);
    let twist=2*Math.atan2(new THREE.Vector3(d.x,d.y,d.z).dot(up),d.w);
    if(twist>Math.PI)twist-=2*Math.PI;else if(twist<-Math.PI)twist+=2*Math.PI;
    const max=RAGDOLL_CONFIG.limits.spineTwist*DEG,over=twist-Math.min(max,Math.max(-max,twist));
    if(Math.abs(over)>.5*DEG){
      const pivot=this.particles.get("spine_lower")!.at.clone();
      const axis=this.particles.get("chest")!.at.clone().sub(pivot);
      if(axis.lengthSq()>1e-10){
        const q=new THREE.Quaternion().setFromAxisAngle(axis.normalize(),-over);
        for(const r of CHEST_BLOCK){
          const p=this.particles.get(r);
          if(p)this.shift(p,p.at.clone().sub(pivot).applyQuaternion(q).add(pivot).sub(p.at));
        }
        this.limitFix=Math.max(this.limitFix,Math.abs(over)/DEG);
        this.limitBy.twist=Math.max(this.limitBy.twist??0,Math.abs(over)/DEG);
      }
    }
    const back=this.kneeBack();
    for(const s of ["left","right"])
      this.hinge("hip_"+s,"knee_"+s,"ankle_"+s,back,Math.max(RAGDOLL_CONFIG.limits.kneePast,-(ref.knees[s]??0)/DEG+RAGDOLL_CONFIG.limits.kneePast));
  }
  /** Turns each bone a share `k` of the way toward the pose it relaxes
   * into (both its ends move, half each; the floor and the bones' lengths
   * follow). */
  private match(k:number):void{
    if(!(k>0)||!this.shape.length)return;
    const frames={pelvis:this.blockFrame("pelvis"),chest:this.blockFrame("chest")};
    for(const {a,b,block,dir} of this.shape){
      const pa=this.particles.get(a)!.at,pb=this.particles.get(b)!.at;
      const len=pb.distanceTo(pa);
      const want=dir.clone().applyQuaternion(frames[block]).multiplyScalar(len).add(pa);
      // Shared by both ends (no push on the body as a whole: no creep).
      const fix=want.sub(pb).multiplyScalar(k*.5);
      pb.add(fix);pa.sub(fix);
    }
  }
  /** Backward, in the pelvis block's frame now (a knee's bend side). */
  private kneeBack():THREE.Vector3{
    return this.limitRef!.forwardInPelvis.clone().applyQuaternion(this.blockFrame("pelvis")).negate();
  }
  /** A hinge never straightens past `pastDeg` beyond straight: the end
   * (`c`) must lie on the `bend` side of the first bone's line. */
  private hinge(a:string,j:string,c:string,bend:THREE.Vector3,pastDeg:number):void{
    const pa=this.particles.get(a)?.at,pj=this.particles.get(j)?.at,end=this.particles.get(c);
    if(!pa||!pj||!end)return;
    const pc=end.at;
    const angle=hingeAngle(pa,pj,pc,bend);
    const min=-pastDeg*DEG;
    // (A real one comes on a little at a time, each step held: one far past
    // is the bend side misread, a thigh drawn up past the body's front.)
    if(angle===null||angle>=min-.5*DEG||min-angle>RAGDOLL_CONFIG.limits.misreadDeg*DEG)return;
    const t=pj.clone().sub(pa).normalize();
    const n=bend.clone().addScaledVector(t,-bend.dot(t)).normalize();
    const k=pc.clone().sub(pj),len=k.length();
    const along=k.dot(t),acrossN=k.dot(n);
    const sideways=k.clone().addScaledVector(t,-along).addScaledVector(n,-acrossN);
    const inPlane=Math.sqrt(Math.max(0,len*len-sideways.lengthSq()));
    const want=t.clone().multiplyScalar(inPlane*Math.cos(min)).addScaledVector(n,inPlane*Math.sin(min)).add(sideways);
    this.limitFix=Math.max(this.limitFix,(min-angle)/DEG);
    const kind=j.split("_")[0]!;
    this.limitBy[kind]=Math.max(this.limitBy[kind]??0,(min-angle)/DEG);
    // The end (shin, forearm) turns back about the joint: moving the joint
    // too would tip the pelvis and so the spine's own limits.
    this.shift(end,want.sub(k));
  }
  /** A particle's world position (review and tests). */
  at(role:string):THREE.Vector3|undefined{return this.particles.get(role)?.at.clone();}
  /** Going back to the clip's last frame (a fault): from where, how far. */
  private back:{from:Map<string,THREE.Vector3>;seconds:number}|null=null;
  /** `floor`: the ground's height under a point (world). `laidOn`: the plane
   * the clip was laid on, when the ground is not one. */
  step(dt:number,floor:number|FloorAt,laidOn?:FloorAt):void{
    if(this.asleep||!(dt>0))return;
    const c=RAGDOLL_CONFIG,floorAt=typeof floor==="number"?()=>floor:floor;
    // First: each joint the clip rests near the floor rests at the height
    // the clip shows it (on its skin, a quiver, a shield: the clip lies on
    // the floor as authored, so the body neither sinks nor fights the pose
    // held); and a body that starts partly in the floor comes
    // out of it whole (joint by joint it would bend).
    if(this.seconds===0){
      if(this.shape.length)for(const p of this.particles.values()){
        const h=p.at.y-(laidOn??floorAt)(p.at.x,p.at.z);
        if(h<c.contactHeight)p.radius=Math.max(c.minRadius,h);
        if(laidOn)p.sunk=Math.max(0,floorAt(p.at.x,p.at.z)+p.radius-p.at.y);
      }
      let deepest=0;
      for(const p of this.particles.values())deepest=Math.max(deepest,floorAt(p.at.x,p.at.z)+p.radius-p.sunk-p.at.y);
      if(deepest>0)for(const p of this.particles.values()){p.at.y+=deepest;p.prev.y+=deepest;}
    }
    if(this.back){
      this.back.seconds+=dt;
      const t=Math.min(1,this.back.seconds/c.returnSeconds),k=t*t*(3-2*t);
      for(const [r,p] of this.particles){p.at.lerpVectors(this.back.from.get(r)!,this.start.get(r)!,k);p.prev.copy(p.at);}
      if(t>=1){for(const [r,p] of this.particles)p.at.copy(this.start.get(r)!);this.asleep=true;}
      return;
    }
    this.carry=Math.min(this.carry+dt,.1);
    while(this.carry>=c.step){this.carry-=c.step;this.sub(c.step,floorAt);this.seconds+=c.step;}
    // A fault: back to where the clip left it, and still.
    if(this.shape.length&&this.particles.get("pelvis")!.at.distanceTo(this.start.get("pelvis")!)>c.maxSettleMeters){
      this.back={from:new Map([...this.particles].map(([r,p])=>[r,p.at.clone()])),seconds:0};
      this.faulted=true;
    }
  }
  private sub(h:number,floorAt:FloorAt):void{
    const c=RAGDOLL_CONFIG;
    let fastest=0;
    const s01=(x:number)=>{const t=Math.min(1,Math.max(0,x));return t*t*(3-2*t);};
    const calm=Math.exp(-c.calm.perSecond*h*s01((this.seconds-c.calm.from)/c.calm.over)),risen=1-s01(this.seconds/c.riseSeconds);
    const lowOf=(p:Particle)=>floorAt(p.at.x,p.at.z)+p.radius-p.sunk*risen;
    this.limitFix=0;this.limitBy={};
    for(const p of this.particles.values()){
      const grounded=p.at.y<=lowOf(p)+.005;
      const keep=Math.pow(grounded?c.floorFriction:c.airDamping,h);
      const v=p.at.clone().sub(p.prev);
      // On the floor, sliding is damped harder than falling.
      if(grounded){v.x*=keep;v.z*=keep;v.y*=Math.pow(c.airDamping,h);}else v.multiplyScalar(keep);
      v.multiplyScalar(calm);
      p.prev.copy(p.at);
      p.at.add(v);p.at.y-=c.gravity*h*h;
      fastest=Math.max(fastest,v.length()/h);
    }
    const pull=c.pose.pull*Math.min(1,this.seconds/c.pose.rampSeconds);
    for(let k=0;k<c.iterations;k++){
      // Solved with the bones' lengths, each pass: held, not sagging.
      this.match(pull);
      for(const d of this.distances){
        const a=this.particles.get(d.a)!,b=this.particles.get(d.b)!;
        const delta=b.at.clone().sub(a.at),len=delta.length();
        if(len<1e-9)continue;
        if(d.min&&len>=d.length||d.max&&len<=d.length)continue;
        const fix=delta.multiplyScalar((len-d.length)/len*.5);
        a.at.add(fix);b.at.sub(fix);
      }
      // (With the clip's last frame to hold, that pose is the reference:
      // guards from the rest pose would fight it.)
      if(!this.shape.length)this.limit();
      for(const p of this.particles.values()){
        const low=lowOf(p);
        if(p.at.y<low){
          p.at.y=low;
          // Out of the floor without a bounce: no speed upward from the push.
          if(p.prev.y<low)p.prev.y=low;
          // The contact holds the particle where it touched (friction).
          p.prev.x=p.at.x-(p.at.x-p.prev.x)*c.floorFriction;
          p.prev.z=p.at.z-(p.at.z-p.prev.z)*c.floorFriction;
        }
      }
    }
    if(fastest<c.sleepSpeed){this.quiet+=h;if(this.quiet>=c.sleepSeconds)this.asleep=true;}
    else this.quiet=0;
  }
  /** Poses the skeleton from the particles. */
  apply():void{
    const world=new Map<THREE.Object3D,THREE.Quaternion>();
    for(const a of this.aims){
      const d=this.particles.get(a.to)!.at.clone().sub(this.particles.get(a.from)!.at);
      if(d.lengthSq()<1e-10)continue;
      world.set(a.bone,new THREE.Quaternion().setFromUnitVectors(a.d0,d.normalize()).multiply(a.q0));
    }
    for(const f of this.frames){
      const now=this.frameOf(f.spec);
      world.set(f.bone,now.multiply(f.b0.clone().invert()).multiply(f.q0));
    }
    // The pelvis where its particle is.
    const parent=this.pelvisBone.parent;
    parent?.updateWorldMatrix(true,false);
    const pelvisAt=this.particles.get("pelvis")!.at.clone();
    if(parent)this.pelvisBone.position.copy(parent.worldToLocal(pelvisAt));
    // Parents first: a driven bone takes its world rotation; the others
    // keep their local rotation from the start.
    const parentQ=new THREE.Quaternion();
    for(const {bone,local} of this.order){
      const want=world.get(bone);
      if(want){
        bone.parent?.getWorldQuaternion(parentQ);
        bone.quaternion.copy(parentQ.invert().multiply(want)).normalize();
      }else bone.quaternion.copy(local);
      bone.updateMatrixWorld(false);
    }
  }
}
