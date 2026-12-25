import * as THREE from "three";
import type {FloorAt} from "./LabPropPhysics";
import {segmentDistance} from "../studio/StudioWeaponClearance";

/**
 * C6.6 6d stage D (owner: the body goes from its death clip to a ragdoll at
 * ground contact). A particle ragdoll (Verlet, position-based constraints):
 * a particle at each major joint, the bones as distance constraints, the
 * pelvis and the chest braced as rigid blocks, every joint held inside the
 * body's own calibrated range (AnatomicalFK's freedoms: knees and elbows are
 * hinges, the thigh and upper arm roll to put them in line), the limbs as
 * thick as their skin so none passes through another, and the floor. It
 * starts from the death clip's last two frames (so it carries the fall's own
 * momentum) with what is left of the muscles' hold, which goes; where it
 * comes to lie is the fall's speed, the ground's and gravity's doing (owner,
 * 24 Dec: no two bodies alike, and never put back into a clip's pose). It
 * drives the skeleton from its rest pose, so no bone twists about itself;
 * bones it does not drive (head, toes, fingers) keep their pose relative to
 * their parent, and the caller's FK carries the skin helpers.
 */
export const RAGDOLL_CONFIG={
  gravity:9.81,
  /** On its limbs alone, falling slower than this (m/s) for so long: down. */
  propped:{mps:.2,seconds:.7},
  /** Velocity kept per second falling free, in the air once it has met the
   * ground, and on the floor (Verlet damping). */
  fallDamping:.97,airDamping:.6,floorDamping:.12,
  /** Skin on earth: what a touch takes off a slide, of what it stops of the
   * fall (Coulomb). Stopped dead instead, a body thrown on its chest went
   * heels over head on it. */
  friction:.55,
  /** Flesh and joints: the limbs' motion against the body's own as a whole
   * dies away this fast (per second): no leg whips over. */
  fleshPerSecond:7,
  /** Constraint passes per step, and the fixed step (s). */
  iterations:12,step:1/120,
  /** Never faster than this at the start (m/s): a clip's hitch is not a throw. */
  maxStartSpeed:6,
  /** Still below this speed (m/s) for `sleepSeconds`: no more to simulate. */
  sleepSpeed:.015,sleepSeconds:.6,
  /** The last of the motion dies away: damping on every joint comes on from
   * `from` over `over` (s), up to `perSecond`. */
  calm:{from:.7,over:2.6,perSecond:9},
  /** Lying, what its joints and the ground still work out between them (a
   * creep of 2-3 cm/s) is slowed to this share, from `from` over `over`
   * (s): it comes to rest, while a limb still held up goes on sinking. */
  settle:{from:4,over:3,keep:.25},
  /** Joint ranges the calibrated FK has no single number for (deg): how far
   * the chest may twist and bend against the pelvis, the neck against the
   * chest, the hand and foot off their own line; how far a hinge gives
   * sideways. A joint the fall has beyond its range is brought back into it
   * over `ease` (s), not in one frame. */
  limits:{spineTwist:30,spineBend:36,chestBend:24,neckBend:38,wrist:45,ankle:32,hinge:5,ease:.7},
  /** Every one of those stops turns its joint back no faster than this
   * (rad/s): a joint is eased back, never thrown back. */
  stopPerSecond:7,
  /** The upper arm's reach behind the shoulder line and across the chest
   * (its direction's share that way). */
  shoulder:{back:.6,across:.55},
  /** A thigh or upper arm rolls to its hinge at most this fast (rad/s). */
  rollPerSecond:9,
  /** The muscles' hold: the share of the way each bone turns back toward the
   * pose it fell in per constraint pass, from `from` down to `rest` (a limp
   * joint's own stiffness; `trunk`: the spine's and neck's) over `seconds`,
   * each limb by its own time (`vary`: that share more or less). */
  tone:{from:.03,rest:.00012,trunk:.002,seconds:.9,vary:.5},
  /** What the clip left under uneven ground comes up out of it over this (s). */
  riseSeconds:.35,
  /** A joint rests as deep as the skin at it is (m, within these), and takes
   * up a change of it (the limb turns over) this fast (share per second),
   * no more once it lies (measured again as it moved, it rocked for good). */
  minRadius:.015,maxRadius:.25,radiusPerSecond:8,radiusCalm:{from:2,over:2},
  /** Ground this far over a joint is a wall beside it, not a floor (m). */
  wall:.3,
  /** Hips this far under an edge, with nothing under them: what still lies on
   * it slips off (m), at least this fast (m/s). A limp body has no grip, and
   * a leg does not bend round a corner to stand on it. */
  hang:{below:.12,mps:1.2},
  /** What is seen follows the joints with this lag (s): a body part has
   * weight, it is never turned from one frame to the next. A hand or foot,
   * short and thrown about by all before it, takes twice that. */
  weightSeconds:.05,
  /** Limbs press this share of their thickness into each other (flesh). */
  press:.12,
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
/** The body as capsules, as thick as its skin: [name, from, to, the share
 * of that line it covers, the roles whose skin it stands for]. The trunk is
 * three side by side; a forearm reaches on through the hand. */
type Capsule=readonly [string,string,string,readonly [number,number],readonly string[]];
const TRUNK=["pelvis","spine_lower","chest"];
const CAPSULES:readonly Capsule[]=[
  ["trunk","pelvis","neck",[0,.9],TRUNK],["head","neck","head",[1,1.5],["head"]],
  ...(["left","right"] as const).flatMap((s):Capsule[]=>[
    ["trunk","hip_"+s,"shoulder_"+s,[0,.95],TRUNK],
    ["thigh_"+s,"hip_"+s,"knee_"+s,[.35,1],["hip_"+s]],["shin_"+s,"knee_"+s,"ankle_"+s,[0,1],["knee_"+s]],
    ["foot_"+s,"ankle_"+s,"toe_"+s,[0,1],["ankle_"+s]],
    ["arm_"+s,"shoulder_"+s,"elbow_"+s,[.4,1],["shoulder_"+s]],["forearm_"+s,"elbow_"+s,"wrist_"+s,[0,1.4],["elbow_"+s]]]),
];
/** Whether two capsules can meet: parts of one limb are kept off each other
 * by its hinge's range, the trunk is one piece. */
const canMeet=(a:string,b:string)=>{
  const part=(n:string)=>n.split("_")[0]!,side=(n:string)=>n.split("_")[1],leg=(n:string)=>/thigh|shin|foot/.test(n);
  if([a,b].every(n=>/trunk|head/.test(n)))return false;
  if(side(a)&&side(a)===side(b)&&leg(a)===leg(b))return false;
  // An arm meets the thighs and shins; feet, the other leg and the trunk.
  return !(leg(a)!==leg(b)&&side(a)&&side(b)&&(part(a)==="foot"||part(b)==="foot"));
};
/** What meets the ground first counts as the landing. */
const CORE:ReadonlySet<string>=new Set(["pelvis","spine_lower","chest","neck","head"]);
/** The chest's block (turned as one by the spine's limits). */
const CHEST_BLOCK=["chest","neck","shoulder_left","shoulder_right"] as const;
const PELVIS_BLOCK=["pelvis","hip_left","hip_right","spine_lower"] as const;
const PELVIS=["pelvis","hip_left","hip_right"] as const;
const DEG=Math.PI/180;
const FRAMES:readonly (readonly [string,string,string,string,string])[]=[
  ["pelvis","pelvis","spine_lower","hip_right","hip_left"],
  ["chest","chest","neck","shoulder_right","shoulder_left"],
];

interface Particle{at:THREE.Vector3;prev:THREE.Vector3;radius:number;
  /** Where it was before this step. */
  from:THREE.Vector3;
  /** How far under its place on the ground it started (m). */
  sunk:number}
interface Distance{a:string;b:string;length:number}

/** An orthonormal frame from an up and a side direction. */
function basis(up:THREE.Vector3,side:THREE.Vector3):THREE.Quaternion{
  const y=up.clone().normalize();
  const x=side.clone().addScaledVector(y,-side.dot(y));
  if(x.lengthSq()<1e-10)x.set(1,0,0).addScaledVector(y,-y.x);
  x.normalize();
  const z=x.clone().cross(y).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z));
}

const ONE=new THREE.Quaternion();
const inverse=(q:THREE.Quaternion)=>q.clone().invert();
const least=(a:THREE.Vector3,b:THREE.Vector3)=>new THREE.Quaternion().setFromUnitVectors(a,b);
const about=(axis:THREE.Vector3,angle:number)=>new THREE.Quaternion().setFromAxisAngle(axis,angle);
const clamp=THREE.MathUtils.clamp;
const wrap=(x:number)=>x-2*Math.PI*Math.round(x/(2*Math.PI));
const ease01=(x:number)=>THREE.MathUtils.smoothstep(x,0,1);
/** A turn's angle about an axis (its twist; rad). */
const twistOf=(q:THREE.Quaternion,axis:THREE.Vector3)=>wrap(2*Math.atan2(q.x*axis.x+q.y*axis.y+q.z*axis.z,q.w));
/** The signed angle from a to b about an axis (rad). */
const angleAbout=(axis:THREE.Vector3,a:THREE.Vector3,b:THREE.Vector3)=>{
  const p=a.clone().addScaledVector(axis,-a.dot(axis)),q=b.clone().addScaledVector(axis,-b.dot(axis));
  return Math.atan2(p.clone().cross(q).dot(axis),p.dot(q));
};

/** The shortest way over the edge a point lies by (unit, level): where the
 * ground is gone nearest to it, else toward the hips hanging there. */
function overEdge(at:THREE.Vector3,hips:THREE.Vector3,floorAt:FloorAt):{x:number;z:number}{
  const y=floorAt(at.x,at.z)-RAGDOLL_CONFIG.wall;
  for(const r of [.04,.1,.2,.35,.55]){
    let x=0,z=0;
    for(let i=0;i<16;i++){
      const dx=Math.cos(i*Math.PI/8),dz=Math.sin(i*Math.PI/8);
      if(floorAt(at.x+dx*r,at.z+dz*r)<y){x+=dx;z+=dz;}
    }
    const d=Math.hypot(x,z);
    if(d>.1)return {x:x/d,z:z/d};
  }
  const x=hips.x-at.x,z=hips.z-at.z,d=Math.hypot(x,z)||1;
  return {x:x/d,z:z/d};
}

type Range=Readonly<{axis:THREE.Vector3;min:number;max:number}>;
/** A joint in the body's rest (bind) pose: where it is and how its bone is
 * turned (world, facing +Z), and its calibrated range (AnatomicalFK). */
export interface RagdollRest{at:THREE.Vector3;turn:THREE.Quaternion;range?(motion:"flexion"|"abduction"|"rotation"):Range|undefined}
/** An arm or a leg: its two bones and what they carry. Directions are the
 * rest pose's; a bone's turn is from its rest one (world). */
interface Limb{side:string;leg:boolean;block:"pelvis"|"chest";roles:readonly [string,string,string,string];
  /** Upper bone, lower bone, hand or foot: rest direction, roll (rad). */
  dir:readonly [THREE.Vector3,THREE.Vector3,THREE.Vector3];roll:[number,number,number];
  hinge:THREE.Vector3;flex:Range;roller:Range;swing?:readonly [Range,Range];
  turns:[THREE.Quaternion,THREE.Quaternion,THREE.Quaternion]}

export class LabRagdoll{
  private readonly particles=new Map<string,Particle>();
  private readonly distances:Distance[]=[];
  /** The blocks' turns from rest: their frame now times `k`. */
  private readonly blocks=new Map<string,{spec:readonly string[];k:THREE.Quaternion}>();
  private readonly limbs:Limb[]=[];
  /** The spine's, chest's and neck's rest directions and rolls. */
  private trunk?:{spine:THREE.Vector3;chest:THREE.Vector3;neck:THREE.Vector3;spineRoll:number;neckRoll:number};
  /** What the ragdoll drives: each bone and its rest turn. */
  private readonly driven=new Map<string,{bone:THREE.Object3D;rest:THREE.Quaternion;start:THREE.Quaternion}>();
  /** Pairs of capsules kept apart, and how far (m). */
  private readonly pairs:{a:Capsule;b:Capsule;need:number;start:number}[]=[];
  /** Every skeleton bone under the pelvis, parents first, with its local
   * rotation at the start (the undriven keep it). */
  private readonly order:{bone:THREE.Object3D;local:THREE.Quaternion}[]=[];
  private readonly pelvisBone:THREE.Object3D;
  /** How far past its range the fall had a joint already (rad). */
  private readonly slack:Record<string,number>={};
  /** Rolls, and a limit's stop, may turn this far in this pass (rad). */
  private rollBy=0;private stopBy=0;
  /** Review: the largest correction the limits made in the last step (deg). */
  limitFix=0;
  /** The pose the muscles hold, each bone's hold lasting its own time (s). */
  private readonly shape:{a:string;b:string;block:"pelvis"|"chest";dir:THREE.Vector3;seconds:number;rest:number}[]=[];
  /** Review: the same, by joint. */
  limitBy:Record<string,number>={};
  private carry=0;
  private quiet=0;
  asleep=false;
  /** How fast the body was coming down as its trunk or head met the ground
   * (m/s), and when it did (s simulated; null: still falling). */
  landedMps=0;landedAt:number|null=null;
  private landedY=0;
  /** How fast the whole body was coming down, a moment ago at most (m/s):
   * its legs may have met the ground first. */
  private falling=0;private propped=0;
  private land():void{
    if(this.landedAt!==null)return;
    this.landedAt=this.seconds;this.landedMps=this.falling;this.landedY=this.particles.get("pelvis")!.at.y;
  }
  /** The body's own travel this sub-step: a joint's correction stops a part
   * against the rest of the body, not the body's fall. */
  private readonly drift=new THREE.Vector3();
  /** Since it met the ground (s). */
  get lain():number{return this.landedAt===null?0:this.seconds-this.landedAt;}
  /** The fastest joint now (m/s). */
  speed=0;
  /** Seconds simulated (review). */
  seconds=0;
  /**
   * `bones`: the skeleton's bone for a role. `previous`: each particle
   * role's world position one frame (`dt` s) before now (the clip's own
   * motion), or null to start at rest. `rest`: the body's rest pose.
   * `roll`: random numbers in [0, 1). `girth`: how far the skin the `roles`
   * carry lies from the nearest of these lines between joints (m).
   */
  constructor(bones:(role:string)=>THREE.Object3D|undefined,previous:ReadonlyMap<string,THREE.Vector3>|null,dt:number,
    rest:(role:string)=>RagdollRest|undefined,roll:()=>number=()=>.5,
    girth?:(roles:readonly string[],lines:readonly (readonly [string,string])[])=>number|undefined){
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
      this.particles.set(role,{at,from:at.clone(),prev:at.clone().addScaledVector(v,-c.step),radius,sunk:0});
    }
    const has=(r:string)=>this.particles.has(r);
    const dist=(a:string,b:string)=>this.particles.get(a)!.at.distanceTo(this.particles.get(b)!.at);
    const at0=(r:string)=>rest(r)!.at,dir0=(a:string,b:string)=>at0(b).clone().sub(at0(a)).normalize();
    const turn0=(r:string)=>bones(r)!.getWorldQuaternion(new THREE.Quaternion()).multiply(inverse(rest(r)!.turn));
    const drive=(...roles:string[])=>{for(const r of roles)this.driven.set(r,{bone:bones(r)!,rest:rest(r)!.turn,start:bones(r)!.getWorldQuaternion(new THREE.Quaternion())});};
    for(const spec of FRAMES)if(spec.slice(1).every(has)){
      drive(spec[0]);
      this.blocks.set(spec[0],{spec,k:inverse(this.frameOf(spec)).multiply(turn0(spec[0]))});
    }
    const whole=[...PELVIS_BLOCK,...CHEST_BLOCK,"head"].every(has);
    if(whole){
      const spine=dir0("spine_lower","chest"),neck=dir0("neck","head");
      const rollOf=(role:string,to:string,by:string,d:THREE.Vector3)=>{
        const own=inverse(this.turn(by)).multiply(turn0(role));
        return twistOf(least(d,this.dir(role,to).applyQuaternion(inverse(this.turn(by)))).invert().multiply(own),d);
      };
      this.trunk={spine,neck,chest:dir0("chest","neck"),
        spineRoll:rollOf("spine_lower","chest","pelvis",spine),neckRoll:rollOf("neck","head","chest",neck)};
      drive("spine_lower","neck");
      for(const s of ["left","right"])for(const leg of [true,false]){
        const roles=(leg?["hip","knee","ankle","toe"]:["shoulder","elbow","wrist","palm"]).map(r=>r+"_"+s) as unknown as Limb["roles"];
        if(!roles.every(r=>has(r)&&rest(r)))continue;
        const range=(r:string,m:"flexion"|"abduction"|"rotation"):Range=>{
          const x=rest(r)!.range?.(m);
          return x?{...x,axis:x.axis.clone().applyQuaternion(rest(r)!.turn)}:{axis:new THREE.Vector3(leg?1:-1,0,0),min:-Math.PI,max:Math.PI};
        };
        const flex=range(roles[1],"flexion"),block=leg?"pelvis":"chest";
        const l:Limb={side:s,leg,block,roles,dir:[dir0(roles[0],roles[1]),dir0(roles[1],roles[2]),dir0(roles[2],roles[3])],roll:[0,0,0],
          hinge:flex.axis,flex,roller:range(roles[0],"rotation"),...leg?{swing:[range(roles[0],"flexion"),range(roles[0],"abduction")] as const}:{},
          turns:[turn0(roles[0]),turn0(roles[1]),turn0(roles[2])]};
        // Each bone's roll about itself as the clip left it.
        let by=this.turn(block);
        for(let i=0;i<3;i++){
          const own=inverse(by).multiply(l.turns[i]!);
          const d=this.dir(roles[i]!,roles[i+1]!).applyQuaternion(inverse(by));
          l.roll[i]=twistOf((i===1?this.onHinge(l,d):least(l.dir[i]!,d)).invert().multiply(own),l.dir[i]!);
          by=l.turns[i]!;
        }
        this.limbs.push(l);drive(roles[0],roles[1],roles[2]);
      }
      // The pose the muscles hold: each bone's direction in its block.
      const holds:Record<string,number>={};
      for(const [a,b,block] of SHAPE){
        if(!has(a)||!has(b))continue;
        const limb=/(hip|knee|ankle)_/.test(a)?"leg"+a.slice(a.indexOf("_")):/_/.test(a)&&a!=="spine_lower"?"arm"+a.slice(a.indexOf("_")):"trunk";
        const seconds=holds[limb]??=c.tone.seconds*(1+c.tone.vary*(2*roll()-1));
        this.shape.push({a,b,block,seconds,rest:limb==="trunk"?c.tone.trunk:c.tone.rest,dir:this.dir(a,b).applyQuaternion(inverse(this.turn(block)))});
      }
      // The limbs' thickness: no nearer than their skins, nor than at rest.
      const lines=(x:Capsule)=>CAPSULES.filter(y=>y[0]===x[0]).map(y=>[y[1],y[2]] as const);
      const thick=new Map(CAPSULES.map(x=>[x[0],girth?.(x[4],lines(x))??PARTICLES[x[2]]!] as const));
      const end=(x:Capsule,k:0|1,P:(r:string)=>THREE.Vector3)=>P(x[1]).clone().lerp(P(x[2]),x[3][k]);
      for(let i=0;i<CAPSULES.length;i++)for(let j=i+1;j<CAPSULES.length;j++){
        const a=CAPSULES[i]!,b=CAPSULES[j]!;
        if(!canMeet(a[0],b[0]))continue;
        const gap=(P:(r:string)=>THREE.Vector3)=>segmentDistance(end(a,0,P),end(a,1,P),end(b,0,P),end(b,1,P));
        const need=Math.min((thick.get(a[0])!+thick.get(b[0])!)*(1-c.press),gap(at0));
        if(need>.02)this.pairs.push({a,b,need,start:Math.min(need,gap(r=>this.particles.get(r)!.at))});
      }
    }
    for(const [a,b] of LINKS)if(has(a)&&has(b))this.distances.push({a,b,length:dist(a,b)});
    for(const block of BLOCKS){
      const inside=block.filter(has);
      for(let i=0;i<inside.length;i++)for(let j=i+1;j<inside.length;j++)
        if(!LINKS.some(([x,y])=>x===inside[i]&&y===inside[j]||x===inside[j]&&y===inside[i]))
          this.distances.push({a:inside[i]!,b:inside[j]!,length:dist(inside[i]!,inside[j]!)});
    }
    pelvis.traverse(o=>{if((o as THREE.Bone).isBone)this.order.push({bone:o,local:o.quaternion.clone()});});
  }
  private frameOf(spec:readonly string[]):THREE.Quaternion{
    const p=(r:string)=>this.particles.get(r)!.at;
    return basis(p(spec[2]!).clone().sub(p(spec[1]!)),p(spec[4]!).clone().sub(p(spec[3]!)));
  }
  /** How a block has turned from its rest pose (world). */
  private turn(block:string):THREE.Quaternion{
    const b=this.blocks.get(block);
    return b?this.frameOf(b.spec).multiply(b.k):ONE.clone();
  }
  private dir(a:string,b:string):THREE.Vector3{
    const d=this.particles.get(b)!.at.clone().sub(this.particles.get(a)!.at);
    return d.lengthSq()>1e-12?d.normalize():new THREE.Vector3(0,-1,0);
  }
  /** Moves a particle by `d` as a limit's stop: what carried it into the
   * limit is taken out of its speed, and nothing is added. */
  private shift(p:Particle,d:THREE.Vector3):void{
    const len=d.length();
    if(len<1e-12)return;
    const dir=d.clone().divideScalar(len);
    const into=Math.max(0,-p.at.clone().sub(p.prev).sub(this.drift).dot(dir));
    p.at.add(d);
    p.prev.add(d).addScaledVector(dir,-Math.min(into,len));
  }
  /** What is over a joint's range (rad), what the fall had it over by
   * already coming off little by little. */
  private over(name:string,by:number,first:boolean):number{
    if(first){this.slack[name]=Math.max(0,by);return 0;}
    const left=by-(this.slack[name]??0)*(1-ease01(this.seconds/RAGDOLL_CONFIG.limits.ease));
    if(left<1e-4)return 0;
    const kind=name.split("_")[0]!;
    this.limitFix=Math.max(this.limitFix,left/DEG);this.limitBy[kind]=Math.max(this.limitBy[kind]??0,left/DEG);
    return Math.min(left,this.stopBy);
  }
  /** A limit's stop: turns what hangs from a joint about it by `q`, against
   * what holds it (nearest first), each by its leverage: a body's own
   * joints give it no push nor turn as a whole. */
  private swing(pivot:string,q:THREE.Quaternion,holds:readonly string[],hung:readonly string[]):void{
    const w=clamp(q.w,-1,1),angle=wrap(2*Math.acos(w)),sine=Math.sqrt(1-w*w);
    if(sine<1e-7)return;
    const axis=new THREE.Vector3(q.x,q.y,q.z).divideScalar(sine),o=this.particles.get(pivot)!;
    const group=(roles:readonly string[])=>roles.flatMap(r=>{const p=this.particles.get(r);return p?[{p,across:axis.clone().cross(p.at.clone().sub(o.at))}]:[];});
    const up=group(holds),down=group(hung),weight=(g:typeof up)=>g.reduce((x,{across})=>x+across.lengthSq(),0);
    const iu=weight(up),id=weight(down);
    if(!(iu>1e-8&&id>1e-8))return;
    const back=new THREE.Vector3();
    for(const {across} of down)back.addScaledVector(across,-iu/(iu+id));
    for(const {across} of up)back.addScaledVector(across,id/(iu+id));
    // (The joint's own step back turns both sides as well.)
    const by=(g:typeof up)=>g[0]!.across.lengthSq()>1e-8?back.dot(g[0]!.across)/g[0]!.across.lengthSq():0;
    const k=angle/Math.max(1,1-by(down)+by(up));
    for(const {p,across} of down)this.shift(p,across.multiplyScalar(k*iu/(iu+id)));
    for(const {p,across} of up)this.shift(p,across.multiplyScalar(-k*id/(iu+id)));
    this.shift(o,back.multiplyScalar(k));
  }
  /** Keeps a bone's direction within `max` deg of its rest one in `by`. */
  private cone(name:string,from:string,to:string,by:THREE.Quaternion,rest:THREE.Vector3,max:number,first:boolean,holds:readonly string[],hung:readonly string[]):void{
    const home=rest.clone().applyQuaternion(by),d=this.dir(from,to),angle=d.angleTo(home);
    const over=this.over(name,angle-max*DEG,first);
    if(over)this.swing(from,ONE.clone().slerp(least(d,home),over/angle),holds,hung);
  }
  /** Every joint inside its range (`first`: only what the fall has over). */
  private limit(first=false):void{
    const t=this.trunk,L=RAGDOLL_CONFIG.limits;
    if(!t)return;
    // The trunk: only what is above turns back (the pelvis lies on the floor).
    const pelvis=this.turn("pelvis");
    this.cone("spine","spine_lower","chest",pelvis,t.spine,L.spineBend,first,PELVIS,[...CHEST_BLOCK,"head"]);
    const twist=twistOf(inverse(pelvis).multiply(this.turn("chest")),t.spine);
    const over=this.over("twist",Math.abs(twist)-L.spineTwist*DEG,first);
    if(over)this.swing("spine_lower",about(this.dir("spine_lower","chest"),-Math.sign(twist)*over),["hip_left","hip_right"],["shoulder_left","shoulder_right"]);
    this.cone("chest","chest","neck",this.spineTurn(pelvis),t.chest,L.chestBend,first,PELVIS_BLOCK,["neck","shoulder_left","shoulder_right","head"]);
    this.cone("neck","neck","head",this.turn("chest"),t.neck,L.neckBend,first,["chest","shoulder_left","shoulder_right"],["head"]);
    for(const l of this.limbs)this.limb(l,first);
  }
  private spineTurn(pelvis:THREE.Quaternion):THREE.Quaternion{
    const t=this.trunk!,d=this.dir("spine_lower","chest").applyQuaternion(inverse(pelvis));
    return pelvis.clone().multiply(least(t.spine,d)).multiply(about(t.spine,t.spineRoll));
  }
  /** How the lower bone turns to point along `v` (the upper one's frame). */
  private onHinge(l:Limb,v:THREE.Vector3):THREE.Quaternion{
    const turn=about(l.hinge,angleAbout(l.hinge,l.dir[1],v));
    return least(l.dir[1].clone().applyQuaternion(turn),v).multiply(turn);
  }
  /** An arm or a leg, joint by joint: the thigh or upper arm in its socket's
   * range, rolled so that its hinge lies across the way the lower bone goes;
   * that bone on the hinge, in its range; the hand or foot near its line. */
  private limb(l:Limb,first:boolean):void{
    const c=RAGDOLL_CONFIG,[u,j,w,e]=l.roles,[u0,j0,e0]=l.dir,block=this.turn(l.block),back=inverse(block);
    const trunk=l.leg?PELVIS_BLOCK:CHEST_BLOCK;
    const name=(k:string)=>k+"_"+l.side;
    let d=this.dir(u,j).applyQuaternion(back);
    const out=l.side==="left"?1:-1;
    let want=d.clone();
    if(l.swing){
      // Flexed about the hips' line, then spread: the FK's own order.
      const angles=(v:THREE.Vector3)=>[Math.atan2(v.z,-v.y),Math.asin(clamp(v.x*out,-1,1))] as const;
      const [f,a]=angles(d),[f0,a0]=angles(u0),[F,A]=l.swing;
      const inside=(x:number,r:Range,key:string)=>{const to=clamp(x,r.min,r.max);return to+Math.sign(x-to)*(Math.abs(x-to)-this.over(name(key),Math.abs(x-to),first));};
      const nf=f0+inside(wrap(f-f0),F,"hip"),na=a0+inside(a-a0,A,"spread");
      want.set(out*Math.sin(na),-Math.cos(na)*Math.cos(nf),Math.cos(na)*Math.sin(nf));
    }else for(const [axis,least_,key] of [[new THREE.Vector3(0,0,1),-c.shoulder.back,"back"],[new THREE.Vector3(out,0,0),-c.shoulder.across,"across"]] as const){
      const at=Math.asin(clamp(want.dot(axis),-1,1)),by=this.over(name(key),Math.asin(least_)-at,first);
      if(by)want=axis.clone().multiplyScalar(Math.sin(at+by)).addScaledVector(want.clone().addScaledVector(axis,-want.dot(axis)).normalize(),Math.cos(at+by));
    }
    if(!first&&want.angleTo(d)>1e-4){this.swing(u,least(d,want).premultiply(block).multiply(back),trunk.filter(r=>r!==u),[j,w,e]);d=want;}
    const socket=block.clone().multiply(least(u0,d));
    // The roll: where the lower bone, on the hinge's cone, points as it does.
    const k=this.dir(j,w).applyQuaternion(inverse(socket));
    const along=k.dot(u0),off=k.clone().addScaledVector(u0,-along),ha=l.hinge.dot(u0),hp=l.hinge.clone().addScaledVector(u0,-ha);
    const bent=THREE.MathUtils.smoothstep(off.length(),.12,.35);
    // (Raised over the head, an arm's roll from rest has no one measure.)
    const free=l.leg?0:THREE.MathUtils.smoothstep(d.angleTo(u0)/DEG,100,135)*Math.PI;
    const R=l.roller,rmin=R.min-free,rmax=R.max+free;
    const held=(x:number)=>clamp(x,rmin,rmax);
    const pose=(roll:number)=>{
      const v=k.clone().applyQuaternion(about(u0,-roll));
      const a=angleAbout(l.hinge,j0,v),F=l.flex;
      const flex=a>=F.min&&a<=F.max?a:Math.abs(wrap(a-F.min))<Math.abs(wrap(a-F.max))?F.min:F.max;
      const on=j0.clone().applyQuaternion(about(l.hinge,flex));
      return {v,on,flex,off:v.angleTo(on)};
    };
    if(bent>0&&!first){
      const side=Math.acos(clamp((l.hinge.dot(j0)-along*ha)/(off.length()*hp.length()),-1,1)),at=angleAbout(u0,hp,off);
      const best=[at-side,at+side].map(x=>held(l.roll[0]+wrap(x-l.roll[0]))).map(x=>({x,cost:pose(x).off+.1*Math.abs(x-l.roll[0])})).sort((a,b)=>a.cost-b.cost)[0]!.x;
      l.roll[0]+=clamp((best-l.roll[0])*bent,-this.rollBy,this.rollBy);
    }else if(!first)l.roll[0]+=clamp(held(l.roll[0])-l.roll[0],-this.rollBy,this.rollBy);
    const upper=socket.multiply(about(u0,l.roll[0])),p=pose(l.roll[0]);
    const over=this.over(name(l.leg?"knee":"elbow"),p.off-c.limits.hinge*DEG,first);
    let v=p.v;
    if(over){
      const q=ONE.clone().slerp(least(p.v,p.on),over/p.off);
      v=v.clone().applyQuaternion(q);
      // (Against the thigh and the hips as one: held by the thigh alone, one
      // hip was pushed aside, the hips spun, the knee was further out for it,
      // and a lying body was thrown up: owner, 25 Dec, "ragdoll shakes".)
      this.swing(j,q.premultiply(upper).multiply(inverse(upper)),[u,...trunk.filter(r=>r!==u)],[w,e]);
    }
    // (Turned on its hinge, then the little left: bent right up, the short
    // way there from straight has no one direction, and the forearm span.)
    const lower=upper.clone().multiply(this.onHinge(l,v)).multiply(about(j0,l.roll[1]));
    this.cone(name(l.leg?"ankle":"wrist"),w,e,lower,e0,l.leg?c.limits.ankle:c.limits.wrist,first,[j],[e]);
    if(first)return;
    const tip=this.dir(w,e).applyQuaternion(inverse(lower));
    l.turns=[upper,lower,lower.clone().multiply(least(e0,tip)).multiply(about(e0,l.roll[2]))];
  }
  /** Keeps the limbs, as thick as their skin, out of each other. */
  private apart():void{
    const grown=ease01(this.seconds/RAGDOLL_CONFIG.riseSeconds),P=(r:string)=>this.particles.get(r)!;
    const [a0,a1,b0,b1,d1,d2,r,near]=this.scratch;
    for(const {a,b,need,start} of this.pairs){
      const pa=P(a[1]),qa=P(a[2]),pb=P(b[1]),qb=P(b[2]),want=start+(need-start)*grown;
      a0.lerpVectors(pa.at,qa.at,a[3][0]);a1.lerpVectors(pa.at,qa.at,a[3][1]);
      b0.lerpVectors(pb.at,qb.at,b[3][0]);b1.lerpVectors(pb.at,qb.at,b[3][1]);
      const gap=segmentDistance(a0,a1,b0,b1,d1,d2,r,near);
      if(gap>=want||gap<1e-6)continue;
      // (r: from b's nearest point to a's.) Shared by the ends, by leverage.
      const push=r.clone().divideScalar(gap);
      const share=(from:THREE.Vector3,to:THREE.Vector3,at:THREE.Vector3)=>{d1.subVectors(to,from);const n=d1.lengthSq();return n>1e-12?d2.subVectors(at,from).dot(d1)/n:0;};
      const s=share(pa.at,qa.at,near),t=share(pb.at,qb.at,near.addScaledVector(push,-gap));
      const k=(want-gap)/((1-s)**2+s*s+(1-t)**2+t*t);
      this.shift(pa,push.clone().multiplyScalar(k*(1-s)));this.shift(qa,push.clone().multiplyScalar(k*s));
      this.shift(pb,push.clone().multiplyScalar(-k*(1-t)));this.shift(qb,push.clone().multiplyScalar(-k*t));
    }
  }
  private readonly scratch=Array.from({length:8},()=>new THREE.Vector3()) as unknown as Readonly<Record<0|1|2|3|4|5|6|7,THREE.Vector3>>&Iterable<THREE.Vector3>;
  /** Turns each bone toward the pose the muscles hold, by what is left of
   * their hold (both its ends move, half each; the floor and the bones'
   * lengths follow). */
  private match():void{
    if(!this.shape.length)return;
    const t=RAGDOLL_CONFIG.tone;
    const frames={pelvis:this.turn("pelvis"),chest:this.turn("chest")};
    for(const {a,b,block,dir,seconds,rest} of this.shape){
      const k=t.from*Math.pow(rest/t.from,Math.min(1,this.seconds/seconds));
      const pa=this.particles.get(a)!.at,pb=this.particles.get(b)!.at;
      const len=pb.distanceTo(pa);
      const want=dir.clone().applyQuaternion(frames[block]).multiplyScalar(len).add(pa);
      // Shared by both ends (no push on the body as a whole: no creep).
      const fix=want.sub(pb).multiplyScalar(k*.5);
      pb.add(fix);pa.sub(fix);
    }
  }
  /** How it lies: from its hips to its neck, and which way its chest faces (unit, world). */
  lying():{along:THREE.Vector3;face:THREE.Vector3}{
    return {along:this.dir("pelvis","neck"),face:new THREE.Vector3(0,0,1).applyQuaternion(this.turn("chest"))};
  }
  /** A particle's world position (review and tests). */
  at(role:string):THREE.Vector3|undefined{return this.particles.get(role)?.at.clone();}
  /** `floor`: the ground's height under a point (world). `skin`: how deep
   * the body's skin is under a joint as it lies now (m), when known. */
  step(dt:number,floor:number|FloorAt,skin?:(role:string)=>number|undefined):void{
    if(this.asleep||!(dt>0))return;
    const c=RAGDOLL_CONFIG,floorAt=typeof floor==="number"?()=>floor:floor,first=this.seconds===0;
    for(const [role,p] of this.particles){
      const deep=skin?.(role);
      if(deep!==undefined){
        const to=Math.min(c.maxRadius,Math.max(c.minRadius,deep));
        p.radius=first?to:p.radius+(to-p.radius)*Math.min(1,dt*c.radiusPerSecond*(1-ease01((this.lain-c.radiusCalm.from)/c.radiusCalm.over)));
      }
      // What starts in the ground comes up out of it, not in one frame.
      if(first)p.sunk=Math.max(0,floorAt(p.at.x,p.at.z)+p.radius-p.at.y);
    }
    if(first)this.limit(true);
    this.carry=Math.min(this.carry+dt,.25);
    while(this.carry>=c.step){this.carry-=c.step;this.sub(c.step,floorAt);this.seconds+=c.step;}
  }
  private sub(h:number,floorAt:FloorAt):void{
    const c=RAGDOLL_CONFIG;
    let fastest=0;
    // Off a ledge it only brushed: falling again.
    if(this.landedAt!==null&&this.particles.get("pelvis")!.at.y<this.landedY-.9){this.landedAt=null;this.landedMps=this.falling=0;}
    const air=this.landedAt===null?c.fallDamping:c.airDamping;
    this.drift.set(0,0,0);
    const s01=(x:number)=>{const t=Math.min(1,Math.max(0,x));return t*t*(3-2*t);};
    const calm=Math.exp(-c.calm.perSecond*h*s01((this.lain-c.calm.from)/c.calm.over)),risen=1-s01(this.seconds/c.riseSeconds);
    const lowOf=(p:Particle)=>floorAt(p.at.x,p.at.z)+p.radius-p.sunk*risen;
    this.limitFix=0;this.limitBy={};this.rollBy=c.rollPerSecond*h/c.iterations;this.stopBy=c.stopPerSecond*h/c.iterations;
    this.slacken(Math.exp(-c.fleshPerSecond*h));
    for(const p of this.particles.values()){
      const grounded=p.at.y<=lowOf(p)+.005;
      const keep=Math.pow(grounded?c.floorDamping:air,h);
      const v=p.at.clone().sub(p.prev);
      // On the floor, sliding is damped harder than falling.
      if(grounded){v.x*=keep;v.z*=keep;v.y*=Math.pow(air,h);}else v.multiplyScalar(keep);
      v.multiplyScalar(calm);
      p.prev.copy(p.at);p.from.copy(p.at);
      p.at.add(v);p.at.y-=c.gravity*h*h;
      this.drift.add(p.at).sub(p.prev);
    }
    // (On the ground it goes nowhere: each part stops on its own.)
    this.drift.multiplyScalar(this.landedAt===null?1/this.particles.size:0);
    if(this.landedAt===null)this.falling=Math.max(this.falling*Math.exp(-h/.6),-this.drift.y/h);
    // Hanging: the hips over the drop, lower than what it is caught on.
    const hips=this.particles.get("pelvis")!,free=hips.at.y-hips.radius-floorAt(hips.at.x,hips.at.z)>c.hang.below;
    let touches=false;
    for(let k=0;k<c.iterations;k++){
      this.match();
      for(const d of this.distances){
        const a=this.particles.get(d.a)!,b=this.particles.get(d.b)!;
        const delta=b.at.clone().sub(a.at),len=delta.length();
        if(len<1e-9)continue;
        const fix=delta.multiplyScalar((len-d.length)/len*.5);
        a.at.add(fix);b.at.sub(fix);
      }
      this.limit();
      if(k%2)this.apart();
      for(const [role,p] of this.particles){
        let low=lowOf(p);
        if(low-p.at.y>c.wall&&p.from.y<low-c.wall/2){
          // Beside a wall: stopped at it, falling on down.
          p.at.x=p.prev.x=p.from.x;p.at.z=p.prev.z=p.from.z;low=lowOf(p);
        }
        if(p.at.y<low&&free&&low-hips.at.y>c.hang.below){
          // Over the edge it goes, by as much as the body pulls it down.
          const out=overEdge(p.at,hips.at,floorAt),by=Math.max(low-p.at.y,c.hang.mps*h/c.iterations);
          p.at.x+=out.x*by;p.at.z+=out.z*by;p.prev.x+=out.x*by;p.prev.z+=out.z*by;
          p.at.y=low;
          if(p.prev.y<low)p.prev.y=low;
        }else if(p.at.y<low){
          if(k===0){touches=true;if(CORE.has(role))this.land();}
          const sx=p.at.x-p.prev.x,sz=p.at.z-p.prev.z,slide=Math.hypot(sx,sz),off=slide>1e-9?Math.min(1,c.friction*(low-p.at.y)/slide):0;
          p.at.x-=sx*off;p.at.z-=sz*off;
          p.at.y=low;
          // Out of the floor without a bounce: no speed upward from the push.
          if(p.prev.y<low)p.prev.y=low;
        }
      }
    }
    // Propped on its limbs, its trunk off the ground: down all the same once
    // it falls no further.
    this.propped=this.landedAt===null&&touches&&-this.drift.y/h<c.propped.mps?this.propped+h:0;
    if(this.propped>=c.propped.seconds)this.land();
    const still=1-(1-c.settle.keep)*ease01((this.lain-c.settle.from)/c.settle.over);
    if(still<1)for(const p of this.particles.values())p.at.lerpVectors(p.from,p.at,still);
    for(const p of this.particles.values())fastest=Math.max(fastest,p.at.distanceTo(p.from)/h);
    this.speed=fastest;
    if(fastest<c.sleepSpeed){this.quiet+=h;if(this.quiet>=c.sleepSeconds)this.asleep=true;}
    else this.quiet=0;
  }
  /** Keeps `keep` of each joint's motion apart from the whole body's own
   * (its centre's and its turning, all joints alike). */
  private slacken(keep:number):void{
    const all=[...this.particles.values()],n=all.length,centre=new THREE.Vector3(),v=new THREE.Vector3(),spin=new THREE.Vector3(),r=new THREE.Vector3(),u=new THREE.Vector3();
    for(const p of all){centre.add(p.at);v.add(p.at).sub(p.prev);}
    centre.divideScalar(n);v.divideScalar(n);
    let xx=0,yy=0,zz=0,xy=0,xz=0,yz=0;
    for(const p of all){
      r.subVectors(p.at,centre);u.subVectors(p.at,p.prev);
      spin.add(u.cross(r).negate());
      xx+=r.y*r.y+r.z*r.z;yy+=r.x*r.x+r.z*r.z;zz+=r.x*r.x+r.y*r.y;xy-=r.x*r.y;xz-=r.x*r.z;yz-=r.y*r.z;
    }
    const inertia=new THREE.Matrix3().set(xx,xy,xz,xy,yy,yz,xz,yz,zz);
    if(Math.abs(inertia.determinant())<1e-9)return;
    spin.applyMatrix3(inertia.invert());
    for(const p of all){
      const whole=r.subVectors(p.at,centre).cross(spin).negate().add(v);
      u.subVectors(p.at,p.prev).sub(whole).multiplyScalar(keep).add(whole);
      p.prev.subVectors(p.at,u);
    }
  }
  /** The bones as seen, following the joints (`weightSeconds`). */
  private readonly seen=new Map<THREE.Object3D,THREE.Quaternion>();
  private seenAt=0;
  /** Poses the skeleton from the particles. */
  apply():void{
    // Between two steps, as far as the frame's time is.
    const now=this.seconds+this.carry,since=Math.max(0,now-this.seenAt)/RAGDOLL_CONFIG.weightSeconds,follow=1-Math.exp(-since),slow=1-Math.exp(-since/2);
    this.seenAt=now;
    const world=new Map<THREE.Object3D,THREE.Quaternion>();
    const set=(role:string,turn:THREE.Quaternion)=>{
      const d=this.driven.get(role);
      if(!d)return;
      const was=this.seen.get(d.bone)??d.start;
      this.seen.set(d.bone,was.slerp(turn.multiply(d.rest),/^(wrist|ankle)/.test(role)?slow:follow));world.set(d.bone,was);
    };
    for(const block of this.blocks.keys())set(block,this.turn(block));
    if(this.trunk){
      const {neck,neckRoll}=this.trunk,chest=this.turn("chest");
      set("spine_lower",this.spineTurn(this.turn("pelvis")));
      set("neck",chest.clone().multiply(least(neck,this.dir("neck","head").applyQuaternion(inverse(chest)))).multiply(about(neck,neckRoll)));
    }
    for(const l of this.limbs)for(let i=0;i<3;i++)set(l.roles[i]!,l.turns[i]!.clone());
    // The pelvis where its particle is.
    const parent=this.pelvisBone.parent;
    parent?.updateWorldMatrix(true,false);
    const hips=this.particles.get("pelvis")!,pelvisAt=hips.from.clone().lerp(hips.at,Math.min(1,this.carry/RAGDOLL_CONFIG.step));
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
