import {SelfCollision,CLEARANCE} from "./SelfCollision";
import {stageReadyPose} from "./StudioTwoHandGrip";
import type {RigWeapon} from "./RigWeapon";
import * as THREE from "three";
import type {AnatomicalGraphV1} from "@trilok/character-core";
import {MAX_PRESENTATION_PELVIS_OFFSET_METERS,kneeTwistLimit,type AnatomicalFK,type AnatomicalMotion,type JointTarget} from "../characters/geometry/AnatomicalFK";
import {fitConstrainedIK,type IKFreedom} from "./ConstrainedIK";
import {ARM_CONTACT_CHANNELS,mirrorContactDifferenceSign} from "./StudioContactIK";
import {FLAT_FOOT,REVERSE_FOOT_CONFIG,movePlantedFoot,plantFoot,poseFoot,type FootControls,type PlantedFoot,type RollPivot,type RolledFoot} from "../characters/geometry/ReverseFoot";

/**
 * C6.6 7b.0 (owner, 18 Dec): a Blender-style rig check, so every system
 * built on the rig (7b's guards steered by IK first) can be checked by hand.
 * Posing goes through the SAME anatomical FK and its calibrated limits
 * (AnatomicalFK) and the SAME bounded solver the grips use (fitConstrainedIK
 * over ARM_CONTACT_CHANNELS); nothing here is a second rig. Presentation
 * only: nothing is written to recipes, history or combat.
 */
export const RIG_CHECK_CONFIG={
  twoHand:{readySeed:0,forward:.27,down:.12},
  ik:{
    /** Solver iterations per drag step (warm-started from the last pose). */
    iterations:28,
    /** A pull back toward the pose before the drag (per radian): the limb
     * moves the least it must, as a hand placed by hand would. */
    stayWeight:.02,
    /** Reached within this (m). */
    reachedMeters:.005,
    /** The exact pass's own, much lighter pull back toward the pose it
     * starts from (per radian). Without it, a limb that cannot reach its
     * target (a straight leg under hips raised too high) has freedoms that
     * barely move the hand or foot, such as the leg's twist about its own
     * axis; the exact pass let them wander a little on every drag step
     * (owner's log, 18 Dec: hip rotation -37 and +35 degrees after one
     * 237-step drag, the feet turned in). */
    exactStayWeight:.002,
    /** The exact pass is kept if it reaches, or else brings the hand or foot
     * at least this much closer (m); otherwise the near pass stands (an
     * unreachable target gains nothing from the exact pass's last
     * millimetres but a twist). */
    exactGainMeters:.005,
    /** Each fit stops once a step lowers its cost by less than this
     * (squared metres, or the terms' own units; about 30 micrometres of
     * reach). The "stay near" pull keeps the cost from reaching zero, so
     * without it every fit ran all its iterations for micrometre gains
     * (measured: a hips step's FK evaluations 566 -> 202, reach still 0.0
     * mm). */
    minGain:1e-9,
  },
  /** Elbow and knee direction targets ("pole" or "hint" targets): a soft
   * pull of the middle joint toward the target's side of the limb, per unit
   * of direction error. Soft, so the joint limits always win. The second,
   * exact pass keeps a lighter pull so the direction holds. */
  pole:{weight:.08,holdWeight:.03},
  /** Head look-at and chest aim: the facing error (unit vector) weight, and
   * a pull that shares the turn between the two joints of each chain
   * (neck and head; lower spine and chest) instead of one joint taking it. */
  aim:{weight:1,shareWeight:.35,iterations:24},
  /** The hips (centre of gravity) and pelvis tilt. The offset per axis is
   * the Studio's presentation bound for the pelvis (0.35 m); tilts are
   * within a standing person's pelvic range (about 15-20 degrees forward or
   * back, about 10-12 degrees to the side; Levine and Whittle 1996). */
  body:{
    offsetMeters:MAX_PRESENTATION_PELVIS_OFFSET_METERS,
    /** Planted feet hold the hips: the hips stop where a held foot's leg is
     * straight (this share of hip-to-knee plus knee-to-ankle), as a standing
     * body and HumanIK's or Rigify's hips do, instead of lifting off and
     * leaving the feet behind (owner's log, 18 Dec: hips up 35 cm, both feet
     * 346 mm short of the floor). */
    legReach:.998,
    forwardTilt:{min:-.3,max:.3},
    sideTilt:{min:-.2,max:.2},
  },
  /** Automatic shoulder follow (scapulohumeral rhythm): past about 30
   * degrees of arm elevation the shoulder girdle adds about one degree for
   * every two of the arm (Inman 1944; McClure 2001). Our clavicle carries
   * the girdle: elevation from the arm's elevation, protraction from its
   * forward raise. In IK it is a soft pull, so reach is not lost. */
  clavicle:{startRadians:Math.PI/6,elevationRatio:.5,protractionRatio:.25,ikWeight:.05,ikHoldWeight:.02},
  /** Planted feet (the reverse foot, ReverseFoot.ts): the sole's
   * orientation is a goal of the leg solve (per radian of error, against
   * metres of reach): the hip's rotation keeps the foot's heading and the
   * ankle keeps the sole's pitch. Then the toes are fitted to where the
   * roll puts them (toe planting). */
  foot:{orientWeight:.05,toeIterations:12,
    /** A planted foot with no knee direction of its own: the knee points
     * along the foot (HumanIK's and Rigify's knee follows the foot), a soft
     * pull at the direction target's weights. It needs the shin's twist:
     * without it the planted leg had no freedom left and the pull only
     * cost the sole (measured: knee unmoved, ball 10 mm off). */
    kneeFollowsFoot:true,
    /** That pull's share of a direction target's weight: light, so it
     * gives way to the sole and the ankle's goal. */
    kneeFollowScale:.25,
    /** Automatic heel lift: when the ankle runs out of bend (a deep
     * squat), the foot rolls onto its ball by what the ankle lacks, so the
     * toes stay on the ground, as a body's heels rise (owner's log, 18 Dec:
     * hips 35 cm down, ankles at their 30-degree limit, the forefoot and
     * toes went through the floor). Passes per solve, and the sole error
     * (rad) that counts as the ankle running out. */
    autoHeelLift:true,heelLiftPasses:5,heelLiftOverRadians:.005},
  /** The rotate gizmo: orientation error weight and iterations. */
  rotate:{iterations:20,stayWeight:.002},
  /** A freedom within this of a limit (rad) counts as pinned against it. */
  pinnedRadians:.01,
};

export type RigLimb="hand_left"|"hand_right"|"foot_left"|"foot_right";
export const RIG_LIMBS:readonly RigLimb[]=["hand_left","hand_right","foot_left","foot_right"];
export type RigAim="chest"|"head";
export const RIG_AIMS:readonly RigAim[]=["chest","head"];
/** The joints each aim turns, outer last. */
const AIM_CHAINS:Record<RigAim,readonly (readonly [string,readonly AnatomicalMotion[]])[]>={
  chest:[["spine_lower",["rotation","flexion","abduction"]],["chest",["rotation","flexion","abduction"]]],
  head:[["neck",["rotation","flexion"]],["head",["rotation","flexion"]]],
};
const LEG_CHANNELS:readonly (readonly [string,readonly AnatomicalMotion[]])[]=[
  ["hip",["flexion","abduction","rotation"]],
  // The shin's twist too (it opens as the knee bends): the thigh can turn
  // out while the planted foot stays, so the knee tracks over the toes.
  ["knee",["flexion","rotation"]],
  // Subtalar inversion and eversion too: a planted sole stays level on
  // the ground when the knee travels out or in.
  ["ankle",["flexion","abduction"]],
];
export const RIG_FEET:readonly RigLimb[]=["foot_left","foot_right"];
const isAim=(goal:RigLimb|RigAim):goal is RigAim=>RIG_AIMS.includes(goal as RigAim);
export interface RigFreedomView{
  readonly motion:AnatomicalMotion;readonly radians:number;
  /** The range now (the knee's twist opens with its bend). */
  readonly min:number;readonly max:number;
  readonly pinned:boolean;
  /** Which limit it is held at, if any. */
  readonly limit:"min"|"max"|null;
}
export interface RigSolve{
  readonly limb:RigLimb;
  /** Distance left between the hand or ankle and its target (m). */
  readonly reachMeters:number;
  readonly reached:boolean;
  readonly iterations:number;
  /** Freedoms held at a limit ("elbow_left flexion max"). */
  readonly pinned:readonly string[];
}
export interface RigAimSolve{
  readonly aim:RigAim;
  /** Angle left between the facing and the target (degrees). */
  readonly offDegrees:number;
  readonly iterations:number;
  readonly pinned:readonly string[];
}
/** The hips: offset in the character's frame (m) and pelvis tilts (rad;
 * forward tips the pelvis forward, side leans to the character's right). */
export interface RigBody{readonly offset:THREE.Vector3;readonly forward:number;readonly side:number}
/** The result of one action by hand, for the panel's sentence and the log. */
export type RigResult=
  |{readonly kind:"limb";readonly solve:RigSolve}
  |{readonly kind:"pole";readonly solve:RigSolve}
  |{readonly kind:"aim";readonly solve:RigAimSolve}
  |{readonly kind:"body";readonly feet:readonly RigSolve[];
    /** How far the planted legs held the hips short of the move (m). */
    readonly heldBackMeters:number;
    /** Feet whose heels lifted on their own, the ankle out of bend (rad). */
    readonly heelLifts?:readonly {readonly limb:RigLimb;readonly radians:number}[]}
  |{readonly kind:"rotate";readonly label:string;readonly offDegrees:number};
/** Every held goal's result from one full-body pass. */
export interface RigSolveAll{readonly limbs:ReadonlyMap<RigLimb,RigSolve>;readonly aims:ReadonlyMap<RigAim,RigAimSolve>}
/** A foot's sole, as the panel and the log read it. */
export type RigFoot=FootControls&{
  readonly planted:boolean;readonly pivot:RollPivot|null;
  /** Roll taken on the ball before the foot goes up onto its tips (rad). */
  readonly ballRadians:number;
  /** Roll the heel took on its own: the ankle out of bend (rad). */
  readonly heelLift:number;
};
type Channel=IKFreedom&{jointId:string;motion:AnatomicalMotion};

const key=(jointId:string,motion:AnatomicalMotion)=>jointId+"/"+motion;
const sideOf=(limb:string)=>limb.endsWith("_left")?"left":"right";
const clamp=THREE.MathUtils.clamp;
const UP=new THREE.Vector3(0,1,0);
/** Which limit a value is held at (within pinnedRadians), if any. */
export const limitSide=(v:number,r:{readonly min:number;readonly max:number}):"min"|"max"|null=>
  v<=r.min+RIG_CHECK_CONFIG.pinnedRadians?"min":v>=r.max-RIG_CHECK_CONFIG.pinnedRadians?"max":null;

/** The rig check's pose: one value per anatomical freedom, applied through
 * the shared FK (which clamps to the calibrated limits), plus the hips and
 * the held goals (hands, feet, their bend directions, head and chest aims)
 * that a full-body pass re-solves whenever anything moves. */
export class RigCheckPose{
  private readonly values=new Map<string,number>();
  private readonly limbGoals=new Map<RigLimb,THREE.Vector3>();
  private readonly poles=new Map<RigLimb,THREE.Vector3>();
  private readonly aims=new Map<RigAim,THREE.Vector3>();
  private readonly offset=new THREE.Vector3();
  private forward=0;
  private side=0;
  /** How far the held legs stopped the last hips move short of where it was
   * asked to go (m); 0 when they did not. */
  heldBackMeters=0;
  /** The hips' offset last asked for (the held legs may keep them short of
   * it; rolling up onto the toes lets them rise toward it). */
  private readonly asked=new THREE.Vector3();
  /** Automatic shoulder follow (on by default). */
  autoClavicle=true;
  private readonly root:THREE.Bone;
  private readonly rootRest:THREE.Vector3;
  /** Rig lookups that never change: role to joint, joint to role, and each
   * limb's solver channels. */
  private readonly jointOfRole=new Map<string,string|undefined>();
  private readonly roles:ReadonlyMap<string,string>;
  private readonly limbChannels=new Map<RigLimb,readonly Channel[]>();
  /** Each aim bone's facing, in its own frame, from the rest pose. */
  private readonly facing=new Map<RigAim,THREE.Vector3>();
  /** Hip to knee plus knee to ankle, per leg (m): a straight leg's reach. */
  private readonly legLength=new Map<RigLimb,number>();
  /** Each held limb's freedoms the last time it reached its target. A limb
   * that cannot reach is pulled toward this shape, not toward the last
   * step's: a pull toward the last step lets a freedom that gains the
   * unreachable target a few millimetres (a straight leg's twist) creep
   * further on every step until it hits its limit. */
  private readonly lastReached=new Map<RigLimb,number[]>();
  /** Planted feet: the sole on the ground and its controls (rad). */
  private readonly planted=new Map<RigLimb,{foot:PlantedFoot;controls:FootControls}>();
  /** Per foot: how far the toes bend back (rad): the most roll the ball takes. */
  private readonly toeBack=new Map<RigLimb,number>();
  /** The heel lift each planted foot took on its own (rad of roll). */
  private readonly heelLift=new Map<RigLimb,number>();
  /** Where each planted foot's roll put it on the last solve. */
  private readonly rolled=new Map<RigLimb,RolledFoot>();
  /** Each solve's inputs and output when it last ran (limbs, toes, aims):
   * a solve whose inputs have not changed since keeps its result. */
  private readonly settled=new Map<string,{key:string;values:readonly number[];result:unknown}>();
  /** Each joint's ancestors (cached). */
  private readonly ancestors=new Map<string,ReadonlySet<string>>();
  /** The last full-body pass's results (callers read them, not re-solve). */
  private solved:RigSolveAll={limbs:new Map(),aims:new Map()};
  constructor(readonly graph:AnatomicalGraphV1,readonly fk:AnatomicalFK,
    readonly bones:ReadonlyMap<string,THREE.Bone>,
    /** Applies FK targets to the shown body (the Studio adds its correctives). */
    private readonly show:(targets:readonly JointTarget[])=>void=t=>fk.apply(t)){
    this.roles=new Map(graph.joints.map(j=>[j.id,j.role]));
    this.root=bones.get(graph.joints[0]!.id)!;
    fk.apply([]);
    this.rootRest=this.root.position.clone();
    // The character faces +Z in its own frame (the toes point +Z at rest).
    const forward=new THREE.Vector3(0,0,1).applyQuaternion(this.root.parent?.getWorldQuaternion(new THREE.Quaternion())??new THREE.Quaternion());
    for(const aim of RIG_AIMS)
      this.facing.set(aim,forward.clone().applyQuaternion(this.aimBone(aim).getWorldQuaternion(new THREE.Quaternion()).invert()));
    for(const foot of RIG_FEET){
      const at=(role:string)=>this.boneOf(role+"_"+sideOf(foot)).getWorldPosition(new THREE.Vector3());
      const hip=at("hip"),knee=at("knee"),ankle=at("ankle");
      this.legLength.set(foot,hip.distanceTo(knee)+knee.distanceTo(ankle));
      // How far the toes bend back: a small flexion, and does a point ahead
      // of the toe joint rise? That says which limit is "back".
      const toeId=this.joint("toe_"+sideOf(foot)),f=toeId?fk.frames.get(toeId)?.freedoms.get("flexion"):undefined;
      if(toeId&&f){
        const toe=bones.get(toeId)!,ahead=at("toe").sub(ankle).projectOnPlane(UP).normalize().multiplyScalar(.05).add(at("toe"));
        const local=toe.worldToLocal(ahead.clone());
        fk.apply([{jointId:toeId,motion:"flexion",radians:.1}]);
        const back=toe.localToWorld(local.clone()).y>ahead.y;
        fk.apply([]);
        this.toeBack.set(foot,back?f.max:-f.min);
      }
    }
  }
  joint(role:string):string|undefined{
    if(!this.jointOfRole.has(role)){
      const side=role.endsWith("_left")?"left":role.endsWith("_right")?"right":undefined;
      const matching=this.graph.joints.filter(j=>j.role===role);
      this.jointOfRole.set(role,(side&&matching.find(j=>j.id.includes("arm["+side+",0]"))||matching[0])?.id);
    }
    return this.jointOfRole.get(role);
  }
  roleOf(jointId:string):string{return this.roles.get(jointId)??jointId;}
  get rootJoint():string{return this.graph.joints[0]!.id;}
  /** A joint's freedoms with their values and their limits now. */
  freedoms(jointId:string):RigFreedomView[]{
    return this.channels(jointId).map(({motion})=>{
      const radians=this.values.get(key(jointId,motion))??0,r=this.rangeOf(jointId,motion)!,limit=limitSide(radians,r);
      return {motion,radians,min:r.min,max:r.max,pinned:limit!==null,limit};
    });
  }
  /** Sets one freedom (clamped to its limit) and shows the pose. Goals whose
   * chain the joint moves are released (the slider wins; an IK goal would
   * undo it), then the held goals are re-solved. Returns what was released. */
  set(jointId:string,motion:AnatomicalMotion,radians:number):{value:number;released:string[]}{
    const r=this.rangeOf(jointId,motion);
    if(!r||!Number.isFinite(radians))throw new Error("No rig freedom "+jointId+"/"+motion);
    const value=clamp(radians,r.min,r.max);
    this.values.set(key(jointId,motion),value);
    this.followClavicle(jointId);
    const released=this.releaseFor(jointId);
    // The ankle or toes turned by hand: that foot's sole is no longer held
    // flat (its position still is).
    const role=this.roleOf(jointId);
    if(/^(ankle|foot|toe)_/.test(role)){
      const foot=("foot_"+sideOf(role)) as RigLimb;
      if(this.planted.has(foot)){this.unplant(foot);released.push(foot+" sole");}
    }
    this.solveAll();
    return {value:this.values.get(key(jointId,motion))??0,released};
  }
  targets():JointTarget[]{
    return [...this.values].filter(([,v])=>v!==0).map(([k,radians])=>{
      const i=k.lastIndexOf("/");
      return {jointId:k.slice(0,i),motion:k.slice(i+1) as AnatomicalMotion,radians};
    });
  }
  collision?:SelfCollision;
  private safe?:{values:Map<string,number>;body:RigBody};
  /** Only an unpinned upper body may help a blocked weapon target.
   * Keep the feet and pelvis fixed, rotating above the belt. */
  private followTarget(target:THREE.Vector3,w:RigWeapon,c:SelfCollision){
    if(this.aims.size||this.limbGoals.has(w.support))return;
    const free=this.aimFreedoms("chest"),start=this.valuesOf(free);
    const trial=this.fk.armTrial(free,["palm_left","palm_right","head"].map(r=>this.boneOf(r)));
    const original=w.world().distanceToSquared(target);
    const point=new THREE.Vector3();
    const fit=this.fit(start,free,v=>{
      trial(v);w.world(point).sub(target);
      return [point.x,point.y,point.z,...c.penalties(),...v.map((x,i)=>(x-start[i]!)*.3)];
    },4);
    const next=fit.values.map((v,i)=>start[i]!+clamp(v-start[i]!,-.08,.08));
    trial(next);
    if(w.world().distanceToSquared(target)<original&&c.sample(true)<=CLEARANCE.epsilon){
      this.store(free,next);
    }else trial(start);
  }
  private restoreClearPose(){
    if(!this.safe)return;
    const {body,values}=this.safe;
    this.values.clear();
    for(const [k,v] of values)this.values.set(k,v);
    this.offset.copy(body.offset);this.forward=body.forward;this.side=body.side;
    this.settled.clear();this.lastReached.clear();
    this.apply();
  }
  preventClipping(enabled:boolean){
    if(!this.collision||this.collision.enabled===enabled)return;
    this.collision.enabled=enabled;
    if(enabled&&this.collision.depth>CLEARANCE.epsilon)this.restoreClearPose();
    this.collision.forget();
    if(enabled){this.collision.sample();this.collision.remember();}
    this.settled.clear();
    this.solveAll();
  }
  private preparing=false;
  weapon:RigWeapon|undefined;
  setWeapon(next?:RigWeapon):void{
    this.release("hand_left");this.release("hand_right");
    const changed=this.weapon?.prop!==next?.prop;
    this.settled.clear();this.weapon=next;
    this.collision?.bind(next?.prop);
    if(changed){this.safe=undefined;this.readyWeapon();}
    this.solveAll();
  }
  private readyWeapon(){
    const next=this.weapon;
    if(next?.prop.otherSocket){
      const ready=new Map<string,JointTarget>();
      stageReadyPose(this.graph,this.fk,ready,"longsword",next.prop.hand,RIG_CHECK_CONFIG.twoHand.readySeed);
      for(const t of ready.values())this.values.set(key(t.jointId,t.motion),t.radians);
      this.pose(this.targets());
      // Establish the two fists together before asking for a blade position.
      const cfg=RIG_CHECK_CONFIG.twoHand;
      const goal=this.boneOf("chest").getWorldPosition(new THREE.Vector3())
        .add(new THREE.Vector3(0,-cfg.down,cfg.forward).applyQuaternion(this.root.parent!.getWorldQuaternion(new THREE.Quaternion())));
      const free=[...this.limbFreedoms(next.lead),...this.limbFreedoms(next.support)];
      const others=this.others(free),start=this.valuesOf(free);
      const axis=new THREE.Vector3(0,.96,.28).normalize().applyQuaternion(this.root.parent!.getWorldQuaternion(new THREE.Quaternion()));
      const sockets=[next.prop.mainSocket,next.prop.otherSocket];
      const fit=this.fit(start,free,v=>{
        this.poseWith(others,free,v);
        return [...sockets.flatMap((socket,i)=>{
          const m=new THREE.Matrix4().multiplyMatrices(socket.palm.matrixWorld,socket.local);
          const d=new THREE.Vector3().setFromMatrixPosition(m).sub(goal).addScaledVector(axis,i*next.prop.fistSpacing());
          const a=new THREE.Vector3(0,1,0).transformDirection(m).sub(axis);
          return [...d.toArray(),...a.multiplyScalar(.25).toArray()];
        }),...v.map((x,i)=>(x-start[i]!)*.015)];
      },RIG_CHECK_CONFIG.ik.iterations);
      this.store(free,fit.values);
      this.pose(this.targets());
      const point=next.point.clone();
      next.point.setScalar(0);
      this.preparing=true;
      this.solveLimb(next.lead,next.world());
      this.solveLimb(next.lead,goal);
      this.preparing=false;
      next.point.copy(point);
      this.settled.clear();
    }
  }
  controlPoint(limb:RigLimb,out=new THREE.Vector3()){
    return this.weapon?.lead===limb?this.weapon.world(out):this.effector(limb).getWorldPosition(out);
  }
  /** Shows the pose: FK (with the Studio's correctives), then the hips. */
  apply():void{
    this.show(this.targets());this.placeBody();
    const prop=this.weapon?.prop;
    if(prop){
      for(const socket of [prop.mainSocket,prop.otherSocket]){
        if(!socket)continue;
        for(const f of socket.fingers){
          const bone=this.bones.get(f.jointId),frame=this.fk.frames.get(f.jointId);
          if(bone&&frame&&f.rotation)bone.quaternion.copy(frame.rest).multiply(new THREE.Quaternion(...f.rotation));
        }
      }
      prop.update();
    }
  }
  /** Back to rest: every freedom, the hips, and every goal (none held). */
  reset(jointId?:string):void{
    if(!jointId){
      this.values.clear();this.poles.clear();this.aims.clear();
      for(const l of RIG_LIMBS)this.release(l);
      this.offset.set(0,0,0);this.forward=0;this.side=0;this.asked.set(0,0,0);this.heldBackMeters=0;
      this.solved={limbs:new Map(),aims:new Map()};this.settled.clear();
      this.safe=undefined;this.collision?.forget();this.readyWeapon();this.apply();return;
    }
    for(const k of [...this.values.keys()])if(k.startsWith(jointId+"/"))this.values.delete(k);
    this.lastReached.clear();
    if(jointId===this.rootJoint){this.offset.set(0,0,0);this.forward=0;this.side=0;}
    this.solveAll();
  }

  // ---- The hips (centre of gravity) ----
  get body():RigBody{return {offset:this.offset.clone(),forward:this.forward,side:this.side};}
  /** Moves or tilts the hips (bounded); held hands, feet and aims follow. */
  setBody(next:{offset?:THREE.Vector3;forward?:number;side?:number}):RigSolveAll{
    const b=RIG_CHECK_CONFIG.body;
    if(next.forward!==undefined)this.forward=clamp(next.forward,b.forwardTilt.min,b.forwardTilt.max);
    if(next.side!==undefined)this.side=clamp(next.side,b.sideTilt.min,b.sideTilt.max);
    this.placeHips(boxed(next.offset??(this.heldBackMeters>0?this.asked:this.offset),b.offsetMeters));
    return this.solveAll();
  }
  /** The hips as near `want` as the held legs let them be. */
  private placeHips(want:THREE.Vector3):void{
    const got=this.withinLegs(want);
    this.asked.copy(want);
    this.heldBackMeters=got.distanceTo(want);
    this.offset.copy(got);
  }
  /** The hips' offset nearest `want` that every held foot's straight leg
   * still reaches: each held ankle allows the hips a ball (its leg's reach
   * around it); the hips go to where those balls meet (alternating
   * projections), then back inside the offset bounds. */
  private withinLegs(want:THREE.Vector3):THREE.Vector3{
    const feet=[...this.limbGoals].filter(([l])=>this.legLength.has(l));
    if(!feet.length)return want.clone();
    // Where the hip joints are with the current offset and the new tilt.
    this.apply();
    const parent=this.root.parent!;
    parent.updateWorldMatrix(true,false);
    const rootAt=(o:THREE.Vector3)=>parent.localToWorld(this.rootRest.clone().add(o));
    const now=rootAt(this.offset);
    // The root may be anywhere in each ball: centre = foot - hip + root.
    const balls=feet.map(([l,foot])=>({
      centre:foot.clone().sub(this.boneOf("hip_"+sideOf(l)).getWorldPosition(new THREE.Vector3())).add(now),
      radius:this.legLength.get(l)!*RIG_CHECK_CONFIG.body.legReach}));
    const p=rootAt(want),d=new THREE.Vector3();
    for(let i=0;i<32;i++){
      let moved=0;
      for(const ball of balls){
        d.subVectors(p,ball.centre);
        const over=d.length()-ball.radius;
        if(over>0){p.addScaledVector(d,-over/d.length());moved=Math.max(moved,over);}
      }
      if(moved<1e-6)break;
    }
    return boxed(parent.worldToLocal(p).sub(this.rootRest),RIG_CHECK_CONFIG.body.offsetMeters);
  }
  /** World point to the hips' offset in the character's frame. */
  bodyOffsetFor(worldPelvis:THREE.Vector3):THREE.Vector3{
    const parent=this.root.parent!;
    parent.updateWorldMatrix(true,false);
    return parent.worldToLocal(worldPelvis.clone()).sub(this.rootRest);
  }
  private placeBody():void{
    this.root.position.copy(this.rootRest).add(this.offset);
    const tilt=new THREE.Quaternion().setFromEuler(new THREE.Euler(this.forward,0,this.side,"XZY"));
    this.root.quaternion.premultiply(tilt);
    this.root.updateWorldMatrix(true,true);
  }
  /** FK only (no correctives) with the hips: the solvers' trial poses. */
  private pose(targets:readonly JointTarget[]):void{this.fk.apply(targets);this.placeBody();}

  // ---- Goals ----
  /** Held hands and feet, with their targets (world). */
  get held():ReadonlyMap<RigLimb,THREE.Vector3>{return this.limbGoals;}
  get heldPoles():ReadonlyMap<RigLimb,THREE.Vector3>{return this.poles;}
  get heldAims():ReadonlyMap<RigAim,THREE.Vector3>{return this.aims;}
  /** The last full-body pass's results. */
  get lastSolve():RigSolveAll{return this.solved;}
  /** Holds a hand or foot at a target (default: where it is now). */
  hold(limb:RigLimb,target=this.controlPoint(limb)):void{
    // A planted foot moved: its sole moves with it, same orientation and roll.
    const p=this.planted.get(limb);
    if(p){p.foot=movePlantedFoot(p.foot,target.clone().sub(this.footAnkle(limb)));this.limbGoals.set(limb,this.footAnkle(limb));return;}
    this.limbGoals.set(limb,target.clone());
  }
  release(goal:RigLimb|RigAim):void{
    if(isAim(goal)){this.aims.delete(goal);return;}
    this.limbGoals.delete(goal);this.poles.delete(goal);this.lastReached.delete(goal);this.unplant(goal);
  }

  // ---- The reverse foot ----
  /** Plants a foot where it is now: held there, the sole kept as it is,
   * roll 0. */
  plantFoot(limb:RigLimb):void{
    const toe=this.joint("toe_"+sideOf(limb));
    if(!limb.startsWith("foot")||!toe)return;
    // The ankle's flexion axis (world): a small flexion, and the turn it makes.
    const ankleId=this.effectorJoint(limb)!,ankle=this.effector(limb),k=key(ankleId,"flexion");
    const was=this.values.get(k)??0,q0=new THREE.Quaternion(),q1=new THREE.Quaternion();
    this.apply();ankle.getWorldQuaternion(q0);
    this.values.set(k,was+.05);this.apply();ankle.getWorldQuaternion(q1);
    this.values.set(k,was);this.apply();
    const turn=q1.multiply(q0.invert());
    const axis=new THREE.Vector3(turn.x,turn.y,turn.z);
    const ground=this.root.parent?.getWorldPosition(new THREE.Vector3()).y??0;
    this.unplant(limb);
    this.planted.set(limb,{foot:plantFoot(ankle,this.bones.get(toe)!,ground,axis.lengthSq()>1e-12?axis:undefined,
      this.root.getWorldPosition(new THREE.Vector3())),controls:FLAT_FOOT});
    this.limbGoals.set(limb,ankle.getWorldPosition(new THREE.Vector3()));
  }
  /** Forgets a foot's sole (its position, if held, stays held). */
  private unplant(limb:RigLimb):void{this.planted.delete(limb);this.rolled.delete(limb);this.heelLift.delete(limb);}
  /** Stops holding a foot's sole (its position stays held), or plants it
   * again where it is. */
  setFootPlanted(limb:RigLimb,on:boolean):RigSolveAll{
    if(on)this.plantFoot(limb);else this.unplant(limb);
    return this.solveAll();
  }
  /** Rolls a planted foot (rad, clamped): back onto the heel, forward onto
   * the ball (the toes stay planted), then onto the toe tips. */
  setFootRoll(limb:RigLimb,roll:number):RigSolveAll{return this.setFoot(limb,{roll});}
  /** Sets a planted foot's controls (rad, each clamped to its range): roll,
   * bank, swivel and its pivot, the toes. */
  setFoot(limb:RigLimb,next:Partial<FootControls>):RigSolveAll{
    const p=this.planted.get(limb);if(!p)return this.solved;
    const r=REVERSE_FOOT_CONFIG,c=p.controls;
    const num=(v:number|undefined,was:number,lim:{min:number;max:number})=>v===undefined||!Number.isFinite(v)?was:clamp(v,lim.min,lim.max);
    p.controls={roll:num(next.roll,c.roll,r.roll),bank:num(next.bank,c.bank,r.bank),swivel:num(next.swivel,c.swivel,r.swivel),
      swivelPivot:next.swivelPivot??c.swivelPivot,toes:num(next.toes,c.toes,r.toes)};
    // The rolled ankles, then the hips: up onto the toes, held hips rise
    // toward where they were asked to be (a calf raise); back down, they
    // come down with the feet.
    for(const l of this.planted.keys())this.limbGoals.set(l,this.footAnkle(l));
    this.placeHips(this.asked.clone());
    return this.solveAll();
  }
  /** A foot's sole: planted or not, its controls, where the roll has it,
   * the most roll the ball takes, and the heel's own lift. */
  footOf(limb:RigLimb):RigFoot{
    const p=this.planted.get(limb);
    return {...(p?.controls??FLAT_FOOT),planted:!!p,pivot:p?this.rolled.get(limb)?.pivot??"flat":null,ballRadians:this.ballRadians(limb),
      heelLift:p?this.heelLift.get(limb)??0:0};
  }
  private ballRadians(limb:RigLimb):number{
    return Math.min(REVERSE_FOOT_CONFIG.ballRadians,this.toeBack.get(limb)??REVERSE_FOOT_CONFIG.ballRadians);
  }
  /** Where a planted foot's ankle goes for its controls (or the held target). */
  private footAnkle(limb:RigLimb):THREE.Vector3{
    const p=this.planted.get(limb);
    if(!p)return this.limbGoals.get(limb)?.clone()??this.effector(limb).getWorldPosition(new THREE.Vector3());
    return new THREE.Vector3().setFromMatrixPosition(poseFoot(p.foot,p.controls,this.ballRadians(limb)).ankle);
  }
  /** Sets (or clears) the elbow or knee direction target of a limb. */
  setPole(limb:RigLimb,point:THREE.Vector3|null):void{
    if(point){this.poles.set(limb,point.clone());if(!this.limbGoals.has(limb))this.hold(limb);}
    else this.poles.delete(limb);
  }
  setAim(aim:RigAim,point:THREE.Vector3|null):void{if(point)this.aims.set(aim,point.clone());else this.aims.delete(aim);}
  /** Goals that a change to this joint would fight, released. */
  private releaseFor(jointId:string):string[]{
    const out:string[]=[];
    for(const limb of [...this.limbGoals.keys()]){
      if(this.effectorJoint(limb)===jointId&&this.weapon?.lead!==limb)continue;
      if(this.limbFreedoms(limb).some(f=>f.jointId===jointId)){this.release(limb);out.push(limb);}
    }
    for(const aim of [...this.aims.keys()])
      if(this.aimFreedoms(aim).some(f=>f.jointId===jointId)){this.release(aim);out.push(aim);}
    return out;
  }

  /** The full-body pass: the hips are placed, then the chest aim, the head
   * aim, the hands and the feet, each with the earlier ones fixed (parents
   * before children). Returns every held goal's result. */
  solveAll():RigSolveAll{
    if(this.collision)this.collision.blocked=false;
    const aims=new Map<RigAim,RigAimSolve>(),limbs=new Map<RigLimb,RigSolve>();
    for(const aim of RIG_AIMS){const t=this.aims.get(aim);if(t)aims.set(aim,this.solveAim(aim,t));}
    const pair=this.weapon?.prop.otherSocket?this.weapon:undefined;
    if(pair){
      this.pose(this.targets());
      const target=this.limbGoals.get(pair.lead)??pair.world();
      limbs.set(pair.lead,this.solveLimb(pair.lead,target));
    }
    for(const limb of RIG_LIMBS){
      if(pair&&limb.startsWith("hand"))continue;
      const p=this.planted.get(limb);
      if(p)limbs.set(limb,this.solvePlanted(limb,p));
      else{const t=this.limbGoals.get(limb);if(t)limbs.set(limb,this.solveLimb(limb,t));}
    }
    const guard=this.collision;
    if(guard?.blocked&&this.weapon){
      const target=this.limbGoals.get(this.weapon.lead);
      if(target){
        this.pose(this.targets());
        this.followTarget(target,this.weapon,guard);
      }
    }
    this.apply();
    if(guard){
      // The last check includes the legs, direct joint edits and body
      // controls. Never accept a jump to the far side of a barrier.
      if(guard.enabled&&(guard.sample(true)>CLEARANCE.epsilon||pair&&!pair.closed())){
        guard.block();
        this.restoreClearPose();
      }
      guard.sample();
      if(guard.depth<=CLEARANCE.epsilon&&(!pair||pair.closed())){
        this.safe={body:this.body,values:new Map(this.values)};
      }
      guard.remember();
      if(guard.blocked){
        for(const [id,s] of limbs){
          const goal=this.limbGoals.get(id);
          if(!goal)continue;
          const reachMeters=this.controlPoint(id).distanceTo(goal);
          limbs.set(id,{...s,reachMeters,reached:reachMeters<=RIG_CHECK_CONFIG.ik.reachedMeters});
        }
      }
      const lead=this.weapon?.lead;
      const target=lead&&this.limbGoals.get(lead);
      guard.hasTarget=!!target;
      if(target&&lead){guard.requested.copy(target);this.controlPoint(lead,guard.achieved);}
    }
    return this.solved={limbs,aims};
  }
  /** Holds a hand (wrist) or foot (ankle) at `target` (world) and re-solves. */
  solve(limb:RigLimb,target:THREE.Vector3):RigSolve{
    if(this.weapon?.prop.otherSocket&&limb===this.weapon.support)limb=this.weapon.lead;
    this.hold(limb,target);
    return this.solveAll().limbs.get(limb)!;
  }
  aimAt(aim:RigAim,target:THREE.Vector3):RigAimSolve{
    this.setAim(aim,target);
    return this.solveAll().aims.get(aim)!;
  }

  /** The freedoms an IK drag of this limb moves (the grips' arm channels;
   * hip, knee and ankle for a leg), with their calibrated limits. */
  limbFreedoms(limb:RigLimb):readonly Channel[]{
    let out=this.limbChannels.get(limb);
    if(!out){
      const side=sideOf(limb),arm=limb.startsWith("hand");
      out=(arm?ARM_CONTACT_CHANNELS:LEG_CHANNELS).flatMap(([part,motions])=>{
        const jointId=this.joint(part+"_"+side);
        if(!jointId)throw new Error("Missing rig joint "+part+"_"+side);
        return this.channels(jointId,motions).map(c=>{
          const differenceSign=arm?mirrorContactDifferenceSign(this.graph,this.fk,jointId,c.motion,side):undefined;
          return differenceSign?{...c,differenceSign}:c;
        });
      });
      this.limbChannels.set(limb,out);
    }
    return out;
  }
  aimFreedoms(aim:RigAim):Channel[]{
    return AIM_CHAINS[aim].flatMap(([role,motions])=>this.channels(this.joint(role)!,motions));
  }
  aimBone(aim:RigAim):THREE.Bone{return this.boneOf(aim);}
  /** The joint the limb is placed by: the wrist or the ankle. */
  effectorJoint(limb:RigLimb):string|undefined{
    return this.joint((limb.startsWith("hand")?"wrist_":"ankle_")+sideOf(limb));
  }
  /** The middle joint a direction target steers: the elbow or the knee. */
  poleJoint(limb:RigLimb):string{return this.joint((limb.startsWith("hand")?"elbow_":"knee_")+sideOf(limb))!;}
  /** The limb a wrist or ankle belongs to, if any. */
  limbOf(jointId:string):RigLimb|undefined{return RIG_LIMBS.find(l=>this.effectorJoint(l)===jointId);}
  /** The limb an elbow or knee belongs to, if any. */
  poleLimbOf(jointId:string):RigLimb|undefined{return RIG_LIMBS.find(l=>this.poleJoint(l)===jointId);}
  /** The point the limb is placed by: the wrist or the ankle bone. */
  effector(limb:RigLimb):THREE.Bone{
    const id=this.effectorJoint(limb);
    const bone=id?this.bones.get(id):undefined;
    if(!bone)throw new Error("Missing rig effector "+limb);
    return bone;
  }
  /** Where the aim bone faces now (world unit vector). */
  facingOf(aim:RigAim):THREE.Vector3{
    return this.facing.get(aim)!.clone().applyQuaternion(this.aimBone(aim).getWorldQuaternion(new THREE.Quaternion()));
  }

  // ---- Solver plumbing (one copy, used by every solve) ----
  private boneOf(role:string):THREE.Bone{return this.bones.get(this.joint(role)!)!;}
  /** A joint's freedoms as solver channels: all of them, or the named ones. */
  private channels(jointId:string,motions?:readonly AnatomicalMotion[]):Channel[]{
    const frame=this.fk.frames.get(jointId);
    if(!frame)return [];
    return (motions??[...frame.freedoms.keys()]).flatMap(motion=>{
      const f=frame.freedoms.get(motion);
      return f?[{jointId,motion,min:f.min,max:f.max}]:[];
    });
  }
  /** A freedom's range now: the calibrated limits, and for the knee's twist
   * also its bend's (the FK clamps it the same way). `flexion` is the
   * knee's bend to use (default: its value now). */
  private rangeOf(jointId:string,motion:AnatomicalMotion,flexion?:number):{min:number;max:number}|undefined{
    const f=this.fk.frames.get(jointId)?.freedoms.get(motion);
    if(!f||motion!=="rotation"||!this.roleOf(jointId).startsWith("knee_"))return f;
    const t=kneeTwistLimit(flexion??this.values.get(key(jointId,"flexion"))??0);
    return {min:Math.max(f.min,t.min),max:Math.min(f.max,t.max)};
  }
  private valuesOf(free:readonly Channel[]):number[]{return free.map(f=>this.values.get(key(f.jointId,f.motion))??0);}
  /** Stores a fit, each value inside its range now (coupled limits use the
   * fit's own values). */
  private store(free:readonly Channel[],v:readonly number[]):number[]{
    const flexion=(jointId:string)=>{const i=free.findIndex(f=>f.jointId===jointId&&f.motion==="flexion");return i<0?undefined:v[i];};
    const out=free.map((f,i)=>{const r=this.rangeOf(f.jointId,f.motion,flexion(f.jointId))!;return clamp(v[i]!,r.min,r.max);});
    free.forEach((f,i)=>this.values.set(key(f.jointId,f.motion),out[i]!));
    return out;
  }
  /** Poses the body with `free` at `v` and every other freedom as it is. */
  private poseWith(others:readonly JointTarget[],free:readonly Channel[],v:readonly number[]):void{
    this.pose([...others,...free.flatMap((f,i)=>v[i]?[{jointId:f.jointId,motion:f.motion,radians:v[i]!}]:[])]);
  }
  private others(free:readonly Channel[]):JointTarget[]{
    return this.targets().filter(t=>!free.some(f=>f.jointId===t.jointId&&f.motion===t.motion));
  }
  /** The bounded solver with the rig check's early stop. */
  private fit(start:readonly number[],limits:readonly IKFreedom[],terms:(v:readonly number[])=>readonly number[],iterations:number){
    return fitConstrainedIK(start,limits,terms,iterations,undefined,RIG_CHECK_CONFIG.ik.minGain,!!this.weapon?.prop.otherSocket);
  }
  /** The joints above `jointId` (cached). */
  private ancestorsOf(jointId:string):ReadonlySet<string>{
    let out=this.ancestors.get(jointId);
    if(!out){
      const parent=new Map(this.graph.joints.map(j=>[j.id,j.parentId]));
      const set=new Set<string>();
      for(let p=parent.get(jointId);p;p=parent.get(p))set.add(p);
      this.ancestors.set(jointId,out=set);
    }
    return out;
  }
  /** Runs a solve unless nothing it depends on changed since it last ran:
   * the values of the joints above it and of its own chain, the hips, its
   * goal (`goal`), and its own values as it left them. Then its result
   * stands, and the body is posed with its values (callers read bones).
   * Exact: an unchanged solve was only drifting by micrometres. */
  private unlessSettled<T>(id:string,free:readonly Channel[],others:readonly JointTarget[],goal:readonly number[],
    solve:()=>T):T{
    const chain=new Set(free.map(f=>f.jointId)),above=this.ancestorsOf(free[0]!.jointId);
    const inputs=[...others.filter(t=>above.has(t.jointId)||chain.has(t.jointId)).map(t=>`${t.jointId}/${t.motion}=${t.radians}`),
      this.offset.x,this.offset.y,this.offset.z,this.forward,this.side,...goal].join(",");
    const own=this.valuesOf(free),last=this.settled.get(id);
    if(last&&last.key===inputs&&last.values.every((v,i)=>v===own[i])){this.poseWith(others,free,own);return last.result as T;}
    const result=solve();
    this.settled.set(id,{key:inputs,values:this.valuesOf(free),result});
    return result;
  }
  /** Freedoms held at a limit, after `store` ("elbow_left flexion max"). */
  private pinnedOf(free:readonly Channel[]):string[]{
    return free.flatMap(f=>{
      const side=limitSide(this.values.get(key(f.jointId,f.motion))??0,this.rangeOf(f.jointId,f.motion)!);
      return side?[`${this.roleOf(f.jointId)} ${f.motion} ${side}`]:[];
    });
  }

  /** Clavicle values the arm's elevation calls for (scapulohumeral rhythm). */
  private rhythm(side:"left"|"right",shoulder:{abduction:number;flexion:number}):{abduction:number;flexion:number}{
    const c=RIG_CHECK_CONFIG.clavicle,frame=this.fk.frames.get(this.joint("clavicle_"+side)!)!;
    const lim=(m:AnatomicalMotion,v:number)=>{const f=frame.freedoms.get(m);return f?clamp(v,f.min,f.max):0;};
    const elevation=Math.max(shoulder.abduction,shoulder.flexion);
    return {abduction:lim("abduction",c.elevationRatio*Math.max(0,elevation-c.startRadians)),
      flexion:lim("flexion",c.protractionRatio*Math.max(0,shoulder.flexion-c.startRadians))};
  }
  /** A shoulder turned by hand: its clavicle follows (when on). */
  private followClavicle(jointId:string):void{
    const role=this.roleOf(jointId);
    if(!this.autoClavicle||!role.startsWith("shoulder_"))return;
    const side=sideOf(role),sh=this.joint("shoulder_"+side)!,clav=this.joint("clavicle_"+side)!;
    const r=this.rhythm(side,{abduction:this.values.get(key(sh,"abduction"))??0,flexion:this.values.get(key(sh,"flexion"))??0});
    this.values.set(key(clav,"abduction"),r.abduction);this.values.set(key(clav,"flexion"),r.flexion);
  }

  // ---- The solves ----
  /** A planted foot: where its controls put the ankle and the toes, the
   * leg solved to it, then the toes. If the ankle runs out of bend (the
   * sole stays tipped with the ankle at its dorsiflexion limit), the heel
   * lifts on its own: the roll grows by what the ankle lacks, on the ball,
   * so the toes stay planted; it comes back down as the ankle frees. */
  private solvePlanted(limb:RigLimb,p:{foot:PlantedFoot;controls:FootControls}):RigSolve{
    const c=RIG_CHECK_CONFIG.foot,ankleId=this.effectorJoint(limb)!,effector=this.effector(limb);
    const dorsi=this.rangeOf(ankleId,"flexion")!.max;
    const q=new THREE.Quaternion(),want=new THREE.Quaternion();
    let lift=c.autoHeelLift?this.heelLift.get(limb)??0:0;
    let s!:RigSolve,r!:RolledFoot;
    for(let pass=0;pass<c.heelLiftPasses;pass++){
      r=poseFoot(p.foot,{...p.controls,roll:p.controls.roll+lift},this.ballRadians(limb));
      const at=new THREE.Vector3().setFromMatrixPosition(r.ankle);
      this.limbGoals.set(limb,at);
      const ahead=new THREE.Vector3().setFromMatrixPosition(r.toe).sub(at).projectOnPlane(UP);
      s=this.solveLimb(limb,at,{sole:want.setFromRotationMatrix(r.ankle),...(ahead.lengthSq()>1e-8?{forward:ahead.normalize()}:{})});
      if(!c.autoHeelLift)break;
      const flex=this.values.get(key(ankleId,"flexion"))??0,atLimit=flex>=dorsi-RIG_CHECK_CONFIG.pinnedRadians;
      const off=effector.getWorldQuaternion(q).angleTo(want);
      const next=Math.min(REVERSE_FOOT_CONFIG.roll.max,
        atLimit&&off>c.heelLiftOverRadians?lift+off:!atLimit&&lift>0?Math.max(0,lift-(dorsi-flex)):lift);
      if(Math.abs(next-lift)<1e-4)break;
      lift=next;
    }
    this.heelLift.set(limb,lift);
    this.rolled.set(limb,r);
    return {...s,pinned:[...s.pinned,...this.fitToes(limb,new THREE.Quaternion().setFromRotationMatrix(r.toe))]};
  }
  /** The toes turned to where the roll puts them (toe planting), within
   * their limit; returns the freedoms held at a limit. */
  private fitToes(limb:RigLimb,world:THREE.Quaternion):string[]{
    const toeId=this.joint("toe_"+sideOf(limb)),free=toeId?this.channels(toeId):[];
    if(!free.length)return [];
    const others=this.others(free),bone=this.bones.get(toeId!)!,q=new THREE.Quaternion(),d=new THREE.Quaternion();
    return this.unlessSettled("toes "+limb,free,others,[world.x,world.y,world.z,world.w],()=>{
      const fit=this.fit(this.valuesOf(free),free,v=>{this.poseWith(others,free,v);return rotationError(world,bone.getWorldQuaternion(q),d);},
        RIG_CHECK_CONFIG.foot.toeIterations);
      this.store(free,fit.values);
      return this.pinnedOf(free);
    });
  }
  /** A hand or foot to `target` (world). A planted foot adds its sole's
   * orientation as a goal, and the foot's forward for the knee to follow. */
  private solveLimb(limb:RigLimb,target:THREE.Vector3,foot?:{sole:THREE.Quaternion;forward?:THREE.Vector3}):RigSolve{
    const w=this.weapon;
    const free=w?.lead===limb&&w.prop.otherSocket?[...this.limbFreedoms(limb),...this.limbFreedoms(w.support)]:this.limbFreedoms(limb),others=this.others(free),own=this.poles.get(limb);
    const goal=[...target.toArray(),...(own?.toArray()??[]),...(foot?[foot.sole.x,foot.sole.y,foot.sole.z,foot.sole.w,...(foot.forward?.toArray()??[])]:[]),
      +this.autoClavicle];
    return this.unlessSettled("limb "+limb,free,others,goal,()=>this.fitLimb(limb,target,free,others,foot));
  }
  private fitLimb(limb:RigLimb,target:THREE.Vector3,free:readonly Channel[],others:readonly JointTarget[],
    foot?:{sole:THREE.Quaternion;forward?:THREE.Vector3}):RigSolve{
    const c=RIG_CHECK_CONFIG,arm=limb.startsWith("hand"),side=sideOf(limb);
    const start=this.valuesOf(free);
    const effector=this.effector(limb),at=new THREE.Vector3();
    const mid=this.bones.get(this.poleJoint(limb))!,base=this.boneOf((arm?"shoulder_":"hip_")+side);
    // The knee's direction: its own target, else (a planted foot) along the
    // foot, ahead of the knee, at a light weight.
    const own=this.poles.get(limb);
    const pole=own??(foot?.forward&&c.foot.kneeFollowsFoot?mid.getWorldPosition(new THREE.Vector3()).addScaledVector(foot.forward,.5):undefined);
    const poleScale=own?1:c.foot.kneeFollowScale;
    const index=(role:string,motion:AnatomicalMotion)=>free.findIndex(f=>f.jointId===this.joint(role+"_"+side)&&f.motion===motion);
    const iSh={abduction:index("shoulder","abduction"),flexion:index("shoulder","flexion")};
    const iCl={abduction:index("clavicle","abduction"),flexion:index("clavicle","flexion")};
    const trial=arm&&this.collision?this.fk.armTrial(free,
      ["left","right"].map(s=>this.boneOf("palm_"+s))):undefined;
    if(trial)this.poseWith(others,free,start);
    const show=(v:readonly number[])=>{
      if(trial)trial(v);else this.poseWith(others,free,v);
      return this.controlPoint(limb,at);
    };
    // The middle joint's side of the limb (perpendicular to base -> target),
    // against the direction target's side.
    const b=new THREE.Vector3(),m=new THREE.Vector3(),axis=new THREE.Vector3(),e=new THREE.Vector3(),p=new THREE.Vector3();
    const poleTerms=(weight:number):number[]=>{
      if(!pole)return [];
      const w=weight*poleScale;
      base.getWorldPosition(b);mid.getWorldPosition(m);
      axis.subVectors(target,b).normalize();
      e.subVectors(m,b);e.addScaledVector(axis,-e.dot(axis));
      p.subVectors(pole,b);p.addScaledVector(axis,-p.dot(axis));
      if(e.lengthSq()<1e-10||p.lengthSq()<1e-10)return [0,0,0];
      e.normalize();p.normalize();
      return [(e.x-p.x)*w,(e.y-p.y)*w,(e.z-p.z)*w];
    };
    // A planted foot's sole: the ankle bone's orientation, as a goal.
    const sq=new THREE.Quaternion(),sd=new THREE.Quaternion();
    const soleTerms=():number[]=>foot?rotationError(foot.sole,effector.getWorldQuaternion(sq),sd).map(x=>x*c.foot.orientWeight):[];
    const clavicleTerms=(v:readonly number[],w:number):number[]=>{
      if(!arm||!this.autoClavicle||iCl.abduction<0||iSh.abduction<0)return [];
      const r=this.rhythm(side,{abduction:v[iSh.abduction]!,flexion:iSh.flexion>=0?v[iSh.flexion]!:0});
      return [(v[iCl.abduction]!-r.abduction)*w,...(iCl.flexion>=0?[(v[iCl.flexion]!-r.flexion)*w]:[])];
    };
    const terms=(v:readonly number[],stayTo:readonly number[],stay:number,poleW:number,clavW:number)=>{
      const q=show(v);
      return [q.x-target.x,q.y-target.y,q.z-target.z,...poleTerms(poleW),...clavicleTerms(v,clavW),...soleTerms(),
        ...(this.weapon?.lead===limb?this.weapon.constraint():[]),
        ...v.map((x,i)=>(x-stayTo[i]!)*stay)];
    };
    // Two passes: the first keeps the limb near where it was (the least
    // movement that gets there), the second places it exactly (the pull alone
    // left the hand 1.1-1.3 cm short of a reachable target).
    const iterations=trial&&!this.preparing?12:c.ik.iterations;
    const nearPass=(stayTo:readonly number[])=>this.fit(start,free,v=>terms(v,stayTo,c.ik.stayWeight,c.pole.weight,c.clavicle.ikWeight),iterations);
    let near=nearPass(start);
    let nearReach=show(near.values).distanceTo(target);
    // Out of reach: pull toward the shape it last reached with instead.
    const anchor=this.lastReached.get(limb);
    if(nearReach>c.ik.reachedMeters&&anchor?.length===start.length&&anchor.some((x,i)=>x!==start[i])){
      near=nearPass(anchor);nearReach=show(near.values).distanceTo(target);
    }
    const exact=this.fit(near.values,free,v=>terms(v,near.values,c.ik.exactStayWeight,c.pole.holdWeight,c.clavicle.ikHoldWeight),iterations);
    // Kept only if it reaches (its job is the last centimetre of a reachable
    // target), or failing that brings the hand or foot clearly closer.
    const exactReach=show(exact.values).distanceTo(target);
    const kept=exactReach<=c.ik.reachedMeters||exactReach<nearReach-c.ik.exactGainMeters?exact.values:near.values;
    // On an impossible target close the grip first, even at the cost of reach.
    const weapon=this.weapon;
    let accepted=kept;
    if(weapon?.lead===limb&&weapon.prop.otherSocket){
      show(kept);
      if(!weapon.closed()){
        const close=this.fit(kept,free,v=>{
          show(v);return [...weapon.constraint(),...v.map((x,i)=>(x-kept[i]!)*c.ik.exactStayWeight)];
        },c.ik.iterations);
        accepted=close.values;
        if(!weapon.closed()){
          show(start);
          if(weapon.closed())accepted=start;
        }
      }
    }
    const guard=arm&&this.collision?.enabled?this.collision:undefined;
    if(guard){
      show(accepted);
      const sweep=!this.preparing;
      if(guard.sample(sweep)>CLEARANCE.epsilon){
        guard.block();
        // Refine in place for small overlaps. For large discontinuities
        // advance from the safe side, capped so dragging cannot tunnel.
        const from=show(start).clone();
        const large=!this.preparing&&from.distanceToSquared(target)>.01;
        const goal=large?target.clone().sub(from).setLength(.08).add(from):target;
        const initial=large?start:accepted;
        const fit=this.fit(initial,free,v=>{
          const q=show(v);
          const closure=weapon?.lead===limb?weapon.constraint().map(x=>x*2):[];
          return [...guard.penalties(),...closure,...q.clone().sub(goal).multiplyScalar(.55).toArray(),
            ...v.map((x,i)=>(x-initial[i]!)*.006)];
        },this.preparing?c.ik.iterations:CLEARANCE.fitIterations);
        accepted=fit.values;
        show(accepted);
        if(!this.preparing&&(guard.sample(true)>CLEARANCE.epsilon||weapon?.lead===limb&&!weapon.closed())){
          show(start);
          if(guard.sample(true)<=CLEARANCE.epsilon&&(!weapon||weapon.closed())){
            // Find the furthest safe prefix. A two-fist candidate also has
            // to retain the handle at the accepted intermediate pose.
            let lo=0,hi=1;
            accepted=start;
            for(let i=0;i<7;i++){
              const u=(lo+hi)/2,step=start.map((x,j)=>x+u*(fit.values[j]!-x));
              show(step);
              if(guard.sample(true)<=CLEARANCE.epsilon&&(!weapon||weapon.closed())){lo=u;accepted=step;}
              else hi=u;
            }
          }
        }
      }
    }
    const stored=this.store(free,accepted);
    const reach=show(stored).distanceTo(target);
    const reached=reach<=c.ik.reachedMeters&&(weapon?.lead!==limb||weapon.closed());
    if(reached)this.lastReached.set(limb,stored);
    return {limb,reachMeters:reach,reached,iterations:near.iterations+exact.iterations,pinned:this.pinnedOf(free)};
  }
  private solveAim(aim:RigAim,target:THREE.Vector3):RigAimSolve{
    const free=this.aimFreedoms(aim),others=this.others(free);
    return this.unlessSettled("aim "+aim,free,others,target.toArray(),()=>this.fitAim(aim,target,free,others));
  }
  private fitAim(aim:RigAim,target:THREE.Vector3,free:readonly Channel[],others:readonly JointTarget[]):RigAimSolve{
    const c=RIG_CHECK_CONFIG,bone=this.aimBone(aim),local=this.facing.get(aim)!;
    const start=this.valuesOf(free);
    const q=new THREE.Quaternion(),pos=new THREE.Vector3(),dir=new THREE.Vector3(),face=new THREE.Vector3();
    const half=free.length/2;
    const terms=(v:readonly number[],stay:number)=>{
      this.poseWith(others,free,v);
      bone.getWorldPosition(pos);dir.subVectors(target,pos).normalize();
      face.copy(local).applyQuaternion(bone.getWorldQuaternion(q));
      const w=c.aim.weight;
      // The two joints of the chain share the turn (same motion, both halves).
      const share=Array.from({length:half},(_,i)=>(v[i]!-v[i+half]!)*c.aim.shareWeight);
      return [(face.x-dir.x)*w,(face.y-dir.y)*w,(face.z-dir.z)*w,...share,...v.map((x,i)=>(x-start[i]!)*stay)];
    };
    const near=this.fit(start,free,v=>terms(v,c.ik.stayWeight),c.aim.iterations);
    const fit=this.fit(near.values,free,v=>terms(v,0),c.aim.iterations);
    terms(this.store(free,fit.values),0);
    return {aim,offDegrees:face.angleTo(dir)*180/Math.PI,iterations:near.iterations+fit.iterations,pinned:this.pinnedOf(free)};
  }

  /** The rotate gizmo: turns a joint toward a world orientation through its
   * own freedoms, within their limits (the hips also tilt). Goals fighting
   * the joint are released; returns the angle left (degrees) and those. */
  rotateTo(jointId:string,world:THREE.Quaternion):{offDegrees:number;released:string[]}{
    const c=RIG_CHECK_CONFIG,bone=this.bones.get(jointId),free=this.channels(jointId);
    const isRoot=jointId===this.rootJoint;
    if(!bone||!free.length&&!isRoot)return {offDegrees:0,released:[]};
    const released=this.releaseFor(jointId);
    const limits:IKFreedom[]=[...free,...(isRoot?[c.body.forwardTilt,c.body.sideTilt]:[])];
    const start=[...this.valuesOf(free),...(isRoot?[this.forward,this.side]:[])];
    const others=this.others(free),q=new THREE.Quaternion(),d=new THREE.Quaternion();
    const tilt=(v:readonly number[])=>{if(isRoot){this.forward=v[free.length]!;this.side=v[free.length+1]!;}};
    const fit=this.fit(start,limits,v=>{
      tilt(v);this.poseWith(others,free,v);
      return [...rotationError(world,bone.getWorldQuaternion(q),d),...v.map((x,i)=>(x-start[i]!)*c.rotate.stayWeight)];
    },c.rotate.iterations);
    this.store(free,fit.values);tilt(fit.values);
    this.followClavicle(jointId);
    this.solveAll();
    return {offDegrees:bone.getWorldQuaternion(q).angleTo(world)*180/Math.PI,released};
  }
}

/** An offset inside the box of `bound` on every axis. */
function boxed(o:THREE.Vector3,bound:number):THREE.Vector3{
  return new THREE.Vector3(clamp(o.x,-bound,bound),clamp(o.y,-bound,bound),clamp(o.z,-bound,bound));
}
/** The rotation from `have` to `want` as a small-angle rotation vector
 * (2 x the vector part of want * have^-1, on the short way round). */
function rotationError(want:THREE.Quaternion,have:THREE.Quaternion,d=new THREE.Quaternion()):number[]{
  d.copy(want).multiply(have.clone().invert());
  if(d.w<0){d.x=-d.x;d.y=-d.y;d.z=-d.z;d.w=-d.w;}
  return [2*d.x,2*d.y,2*d.z];
}
