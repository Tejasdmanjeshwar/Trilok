import * as THREE from "three";
import type {AnatomicalGraphV1} from "@trilok/character-core";
import {MAX_PRESENTATION_PELVIS_OFFSET_METERS,kneeTwistLimit,type AnatomicalFK,type AnatomicalMotion,type JointTarget} from "../characters/geometry/AnatomicalFK";
import {fitConstrainedIK,type IKFreedom} from "./ConstrainedIK";
import {ARM_CONTACT_CHANNELS,mirrorContactDifferenceSign} from "./StudioContactIK";
import {FLAT_FOOT,REVERSE_FOOT_CONFIG,movePlantedFoot,plantFoot,poseFoot,type FootControls,type PlantedFoot,type RolledFoot} from "../characters/geometry/ReverseFoot";

/**
 * C6.6 7b.0 (owner, 18 Dec): a Blender-style rig check, so every system
 * built on the rig (7b's guards steered by IK first) can be checked by hand.
 * Posing goes through the SAME anatomical FK and its calibrated limits
 * (AnatomicalFK) and the SAME bounded solver the grips use (fitConstrainedIK
 * over ARM_CONTACT_CHANNELS); nothing here is a second rig. Presentation
 * only: nothing is written to recipes, history or combat.
 */
export const RIG_CHECK_CONFIG={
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
  rotate:{iterations:20},
  /** A freedom within this of a limit (rad) counts as pinned against it. */
  pinnedRadians:.01,
  /** Deformation colours: full red at this stretch, full blue at this
   * compression (edge length against the rest pose). */
  deformScale:.25,
  /** Skin health: weights summing this far from 1 are reported. */
  weightSumTolerance:.002,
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
export interface RigFreedomView{readonly motion:AnatomicalMotion;readonly radians:number;readonly min:number;readonly max:number;readonly pinned:boolean}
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
type Channel=IKFreedom&{jointId:string;motion:AnatomicalMotion};

const key=(jointId:string,motion:AnatomicalMotion)=>jointId+"/"+motion;
const sideOf=(limb:string)=>limb.endsWith("_left")?"left":"right";
const clamp=THREE.MathUtils.clamp;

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
  private asked=new THREE.Vector3();
  /** Automatic shoulder follow (on by default). */
  autoClavicle=true;
  private readonly root:THREE.Bone;
  private readonly rootRest:THREE.Vector3;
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
  /** Per foot: the sign of toe flexion that bends the toes back (up), and
   * how far they bend back (rad): the most roll the ball can take. */
  private readonly toeBack=new Map<RigLimb,{sign:number;limit:number}>();
  /** The heel lift each planted foot took on its own (rad of roll). */
  private readonly heelLift=new Map<RigLimb,number>();
  /** Where each planted foot's roll put it on the last solve. */
  private readonly rolled=new Map<RigLimb,RolledFoot>();
  constructor(readonly graph:AnatomicalGraphV1,readonly fk:AnatomicalFK,
    readonly bones:ReadonlyMap<string,THREE.Bone>,
    /** Applies FK targets to the shown body (the Studio adds its correctives). */
    private readonly show:(targets:readonly JointTarget[])=>void=t=>fk.apply(t)){
    this.root=bones.get(graph.joints[0]!.id)!;
    fk.apply([]);
    this.rootRest=this.root.position.clone();
    // The character faces +Z in its own frame (the toes point +Z at rest).
    const forward=new THREE.Vector3(0,0,1).applyQuaternion(this.root.parent?.getWorldQuaternion(new THREE.Quaternion())??new THREE.Quaternion());
    for(const aim of RIG_AIMS){
      const bone=this.aimBone(aim);
      this.facing.set(aim,forward.clone().applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()).invert()));
    }
    for(const foot of ["foot_left","foot_right"] as const){
      const at=(role:string)=>this.bones.get(this.joint(role+"_"+sideOf(foot))!)!.getWorldPosition(new THREE.Vector3());
      const hip=at("hip"),knee=at("knee"),ankle=at("ankle");
      this.legLength.set(foot,hip.distanceTo(knee)+knee.distanceTo(ankle));
      // Which way the toes bend back: a small flexion, and does a point
      // ahead of the toe joint rise?
      const toeId=this.joint("toe_"+sideOf(foot)),f=toeId?fk.frames.get(toeId)?.freedoms.get("flexion"):undefined;
      if(toeId&&f){
        const toe=bones.get(toeId)!,ahead=at("toe").sub(ankle).projectOnPlane(new THREE.Vector3(0,1,0)).normalize().multiplyScalar(.05).add(at("toe"));
        const local=toe.worldToLocal(ahead.clone());
        fk.apply([{jointId:toeId,motion:"flexion",radians:.1}]);
        const sign=toe.localToWorld(local.clone()).y>ahead.y?1:-1;
        fk.apply([]);
        this.toeBack.set(foot,{sign,limit:sign>0?f.max:-f.min});
      }
    }
  }
  joint(role:string):string|undefined{
    const side=role.endsWith("_left")?"left":role.endsWith("_right")?"right":undefined;
    const matching=this.graph.joints.filter(j=>j.role===role);
    return (side&&matching.find(j=>j.id.includes("arm["+side+",0]"))||matching[0])?.id;
  }
  roleOf(jointId:string):string{return this.graph.joints.find(j=>j.id===jointId)?.role??jointId;}
  get rootJoint():string{return this.graph.joints[0]!.id;}
  /** A joint's freedoms with their values and limits. */
  freedoms(jointId:string):RigFreedomView[]{
    const frame=this.fk.frames.get(jointId);
    if(!frame)return [];
    return [...frame.freedoms].map(([motion,f])=>{
      const radians=this.values.get(key(jointId,motion))??0;
      return {motion,radians,min:f.min,max:f.max,
        pinned:radians<=f.min+RIG_CHECK_CONFIG.pinnedRadians||radians>=f.max-RIG_CHECK_CONFIG.pinnedRadians};
    });
  }
  /** Sets one freedom (clamped to its limit) and shows the pose. Goals whose
   * chain the joint moves are released (the slider wins; an IK goal would
   * undo it), then the held goals are re-solved. Returns what was released. */
  set(jointId:string,motion:AnatomicalMotion,radians:number):{value:number;released:string[]}{
    const f=this.fk.frames.get(jointId)?.freedoms.get(motion);
    if(!f||!Number.isFinite(radians))throw new Error("No rig freedom "+jointId+"/"+motion);
    const value=clamp(radians,f.min,f.max);
    this.values.set(key(jointId,motion),value);
    if(this.autoClavicle&&/^shoulder_/.test(this.roleOf(jointId)))this.followClavicle(sideOf(this.roleOf(jointId)));
    const released=this.releaseFor(jointId);
    // The ankle or toes turned by hand: that foot's sole is no longer held
    // flat (its position still is).
    const role=this.roleOf(jointId),foot=/^(ankle|foot|toe)_/.test(role)?("foot_"+sideOf(role)) as RigLimb:null;
    if(foot&&this.planted.delete(foot))released.push(foot+" sole");
    this.solveAll();
    return {value,released};
  }
  targets():JointTarget[]{
    return [...this.values].filter(([,v])=>v!==0).map(([k,radians])=>{
      const i=k.lastIndexOf("/");
      return {jointId:k.slice(0,i),motion:k.slice(i+1) as AnatomicalMotion,radians};
    });
  }
  /** Shows the pose: FK (with the Studio's correctives), then the hips. */
  apply():void{this.show(this.targets());this.placeBody();}
  /** Back to rest: every freedom, the hips, and every goal (none held). */
  reset(jointId?:string):void{
    if(!jointId){
      this.values.clear();this.limbGoals.clear();this.poles.clear();this.aims.clear();this.lastReached.clear();this.planted.clear();this.rolled.clear();this.heelLift.clear();
      this.offset.set(0,0,0);this.forward=0;this.side=0;this.asked.set(0,0,0);this.heldBackMeters=0;
      this.apply();return;
    }
    for(const k of [...this.values.keys()])if(k.startsWith(jointId+"/"))this.values.delete(k);
    this.lastReached.clear();
    if(jointId===this.rootJoint){this.offset.set(0,0,0);this.forward=0;this.side=0;}
    this.solveAll();
  }

  // ---- The hips (centre of gravity) ----
  get body():RigBody{return {offset:this.offset.clone(),forward:this.forward,side:this.side};}
  /** Moves or tilts the hips (bounded); held hands, feet and aims follow. */
  setBody(next:{offset?:THREE.Vector3;forward?:number;side?:number}):void{
    const b=RIG_CHECK_CONFIG.body;
    if(next.forward!==undefined)this.forward=clamp(next.forward,b.forwardTilt.min,b.forwardTilt.max);
    if(next.side!==undefined)this.side=clamp(next.side,b.sideTilt.min,b.sideTilt.max);
    const want=boxed(next.offset??(this.heldBackMeters>0?this.asked:this.offset),b.offsetMeters),got=this.withinLegs(want);
    this.asked.copy(want);
    this.heldBackMeters=got.distanceTo(want);
    this.offset.copy(got);
    this.solveAll();
  }
  /** The hips' offset nearest `want` that every held foot's straight leg
   * still reaches: each held ankle allows the hips a ball (its leg's reach
   * around it); the hips go to where those balls meet (alternating
   * projections), then back inside the offset bounds. */
  private withinLegs(want:THREE.Vector3):THREE.Vector3{
    const feet=[...this.limbGoals].filter(([l])=>this.legLength.has(l));
    if(!feet.length)return want;
    // Where the hip joints are with the current offset and the new tilt.
    this.apply();
    const parent=this.root.parent!;
    parent.updateWorldMatrix(true,false);
    const rootAt=(o:THREE.Vector3)=>parent.localToWorld(this.rootRest.clone().add(o));
    const now=rootAt(this.offset);
    // The root may be anywhere in each ball: centre = foot - hip + root.
    const balls=feet.map(([l,foot])=>{
      const hip=this.bones.get(this.joint("hip_"+sideOf(l))!)!.getWorldPosition(new THREE.Vector3());
      return {centre:foot.clone().sub(hip).add(now),radius:this.legLength.get(l)!*RIG_CHECK_CONFIG.body.legReach};
    });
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
  private pose(targets:readonly JointTarget[]):void{this.fk.apply(targets);this.placeBody();}

  // ---- Goals ----
  /** Held hands and feet, with their targets (world). */
  get held():ReadonlyMap<RigLimb,THREE.Vector3>{return this.limbGoals;}
  get heldPoles():ReadonlyMap<RigLimb,THREE.Vector3>{return this.poles;}
  get heldAims():ReadonlyMap<RigAim,THREE.Vector3>{return this.aims;}
  /** Holds a hand or foot at a target (default: where it is now). */
  hold(limb:RigLimb,target=this.effector(limb).getWorldPosition(new THREE.Vector3())):void{
    // A planted foot moved: its sole moves with it, same orientation and roll.
    const p=this.planted.get(limb);
    if(p){p.foot=movePlantedFoot(p.foot,target.clone().sub(this.footAnkle(limb)));this.limbGoals.set(limb,this.footAnkle(limb));return;}
    this.limbGoals.set(limb,target.clone());
  }
  release(goal:RigLimb|RigAim):void{
    if(RIG_AIMS.includes(goal as RigAim))this.aims.delete(goal as RigAim);
    else{const l=goal as RigLimb;this.limbGoals.delete(l);this.poles.delete(l);this.lastReached.delete(l);this.planted.delete(l);this.rolled.delete(l);this.heelLift.delete(l);}
  }

  // ---- The reverse foot ----
  /** Plants a foot where it is now: held there, the sole kept as it is,
   * roll 0. */
  plantFoot(limb:RigLimb):void{
    const side=sideOf(limb),toe=this.joint("toe_"+side);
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
    this.planted.set(limb,{foot:plantFoot(ankle,this.bones.get(toe)!,ground,axis.lengthSq()>1e-12?axis:undefined,
      this.root.getWorldPosition(new THREE.Vector3())),controls:FLAT_FOOT});
    this.limbGoals.set(limb,this.effector(limb).getWorldPosition(new THREE.Vector3()));
  }
  /** Stops holding a foot's sole (its position stays held), or plants it
   * again where it is. */
  setFootPlanted(limb:RigLimb,on:boolean):void{
    if(on)this.plantFoot(limb);else{this.planted.delete(limb);this.rolled.delete(limb);}
    this.heelLift.delete(limb);
    this.solveAll();
  }
  /** Rolls a planted foot (rad, clamped): back onto the heel, forward onto
   * the ball (the toes stay planted), then onto the toe tips. */
  setFootRoll(limb:RigLimb,roll:number):void{this.setFoot(limb,{roll});}
  /** Sets a planted foot's controls (rad, each clamped to its range): roll,
   * bank, swivel and its pivot, the toes. */
  setFoot(limb:RigLimb,next:Partial<FootControls>):void{
    const p=this.planted.get(limb);if(!p)return;
    const r=REVERSE_FOOT_CONFIG,c=p.controls;
    const num=(v:number|undefined,was:number,lim:{min:number;max:number})=>v===undefined||!Number.isFinite(v)?was:clamp(v,lim.min,lim.max);
    p.controls={roll:num(next.roll,c.roll,r.roll),bank:num(next.bank,c.bank,r.bank),swivel:num(next.swivel,c.swivel,r.swivel),
      swivelPivot:next.swivelPivot??c.swivelPivot,toes:num(next.toes,c.toes,r.toes)};
    // The rolled ankles, then the hips: up onto the toes, held hips rise
    // toward where they were asked to be (a calf raise); back down, they
    // come down with the feet.
    for(const l of this.planted.keys())this.limbGoals.set(l,this.footAnkle(l));
    const got=this.withinLegs(this.asked);
    this.heldBackMeters=got.distanceTo(this.asked);
    this.offset.copy(got);
    this.solveAll();
  }
  /** A foot's sole: planted or not, its roll, where the roll has it, and the
   * most roll the ball takes (the toes' backward bend). */
  footOf(limb:RigLimb):FootControls&{planted:boolean;pivot:RolledFoot["pivot"]|null;ballRadians:number;
    /** The roll the heel took on its own (the ankle out of bend), rad. */heelLift:number}{
    const p=this.planted.get(limb);
    return {...(p?.controls??FLAT_FOOT),planted:!!p,pivot:p?this.rolled.get(limb)?.pivot??"flat":null,ballRadians:this.ballRadians(limb),
      heelLift:p?this.heelLift.get(limb)??0:0};
  }
  private ballRadians(limb:RigLimb):number{
    return Math.min(REVERSE_FOOT_CONFIG.ballRadians,this.toeBack.get(limb)?.limit??REVERSE_FOOT_CONFIG.ballRadians);
  }
  /** Where a planted foot's ankle goes for its roll (or the held target). */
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
      if(this.effectorJoint(limb)===jointId)continue;
      if(this.limbFreedoms(limb).some(f=>f.jointId===jointId)){this.release(limb);out.push(limb);}
    }
    for(const aim of [...this.aims.keys()])
      if(this.aimFreedoms(aim).some(f=>f.jointId===jointId)){this.release(aim);out.push(aim);}
    return out;
  }

  /** The full-body pass: the hips are placed, then the chest aim, the head
   * aim, the hands and the feet, each with the earlier ones fixed (parents
   * before children). Returns every held goal's result. */
  solveAll():{limbs:Map<RigLimb,RigSolve>;aims:Map<RigAim,RigAimSolve>}{
    const aims=new Map<RigAim,RigAimSolve>(),limbs=new Map<RigLimb,RigSolve>();
    for(const aim of RIG_AIMS){const t=this.aims.get(aim);if(t)aims.set(aim,this.solveAim(aim,t));}
    for(const limb of RIG_LIMBS){
      const p=this.planted.get(limb);
      if(p){
        limbs.set(limb,this.solvePlanted(limb,p));
        continue;
      }
      const t=this.limbGoals.get(limb);if(t)limbs.set(limb,this.solveLimb(limb,t));
    }
    this.apply();
    return {limbs,aims};
  }
  /** Holds a hand (wrist) or foot (ankle) at `target` (world) and re-solves. */
  solve(limb:RigLimb,target:THREE.Vector3):RigSolve{
    this.hold(limb,target);
    return this.solveAll().limbs.get(limb)!;
  }
  aimAt(aim:RigAim,target:THREE.Vector3):RigAimSolve{
    this.setAim(aim,target);
    return this.solveAll().aims.get(aim)!;
  }

  /** The freedoms an IK drag of this limb moves (the grips' arm channels;
   * hip, knee and ankle for a leg), with their calibrated limits. */
  limbFreedoms(limb:RigLimb):Channel[]{
    const side=sideOf(limb);
    const channels=limb.startsWith("hand")?ARM_CONTACT_CHANNELS:LEG_CHANNELS;
    const out:Channel[]=[];
    for(const [part,motions] of channels){
      const jointId=this.joint(part+"_"+side);
      if(!jointId)throw new Error("Missing rig joint "+part+"_"+side);
      for(const motion of motions){
        const f=this.fk.frames.get(jointId)?.freedoms.get(motion);
        if(!f)continue;
        const differenceSign=limb.startsWith("hand")?mirrorContactDifferenceSign(this.graph,this.fk,jointId,motion,side):undefined;
        out.push({jointId,motion,min:f.min,max:f.max,...(differenceSign?{differenceSign}:{})});
      }
    }
    return out;
  }
  aimFreedoms(aim:RigAim):Channel[]{
    return AIM_CHAINS[aim].flatMap(([role,motions])=>{
      const jointId=this.joint(role)!;
      return motions.flatMap(motion=>{
        const f=this.fk.frames.get(jointId)?.freedoms.get(motion);
        return f?[{jointId,motion,min:f.min,max:f.max}]:[];
      });
    });
  }
  aimBone(aim:RigAim):THREE.Bone{return this.bones.get(this.joint(aim==="chest"?"chest":"head")!)!;}
  /** The joint the limb is placed by: the wrist or the ankle. */
  effectorJoint(limb:RigLimb):string|undefined{
    return this.joint((limb.startsWith("hand")?"wrist_":"ankle_")+sideOf(limb));
  }
  /** The middle joint a direction target steers: the elbow or the knee. */
  poleJoint(limb:RigLimb):string{return this.joint((limb.startsWith("hand")?"elbow_":"knee_")+sideOf(limb))!;}
  /** The limb a wrist or ankle (or its elbow or knee) belongs to, if any. */
  limbOf(jointId:string):RigLimb|undefined{
    return RIG_LIMBS.find(l=>this.effectorJoint(l)===jointId);
  }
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

  /** Clavicle values the arm's elevation calls for (scapulohumeral rhythm). */
  private rhythm(side:"left"|"right",shoulder:{abduction:number;flexion:number}):{abduction:number;flexion:number}{
    const c=RIG_CHECK_CONFIG.clavicle,clav=this.joint("clavicle_"+side)!,frame=this.fk.frames.get(clav)!;
    const lim=(m:AnatomicalMotion,v:number)=>{const f=frame.freedoms.get(m);return f?clamp(v,f.min,f.max):0;};
    const elevation=Math.max(shoulder.abduction,shoulder.flexion);
    return {abduction:lim("abduction",c.elevationRatio*Math.max(0,elevation-c.startRadians)),
      flexion:lim("flexion",c.protractionRatio*Math.max(0,shoulder.flexion-c.startRadians))};
  }
  private followClavicle(side:"left"|"right"):void{
    const sh=this.joint("shoulder_"+side)!,clav=this.joint("clavicle_"+side)!;
    const r=this.rhythm(side,{abduction:this.values.get(key(sh,"abduction"))??0,flexion:this.values.get(key(sh,"flexion"))??0});
    this.values.set(key(clav,"abduction"),r.abduction);this.values.set(key(clav,"flexion"),r.flexion);
  }
  private pinnedOf(free:readonly Channel[],values:readonly number[]):string[]{
    const e=RIG_CHECK_CONFIG.pinnedRadians;
    return free.flatMap((f,i)=>{
      const v=values[i]!;
      return v<=f.min+e?[this.roleOf(f.jointId)+" "+f.motion+" min"]:v>=f.max-e?[this.roleOf(f.jointId)+" "+f.motion+" max"]:[];
    });
  }
  private others(free:readonly Channel[]):JointTarget[]{
    return this.targets().filter(t=>!free.some(f=>f.jointId===t.jointId&&f.motion===t.motion));
  }
  /** A planted foot: where its controls put the ankle and the toes, the
   * leg solved to it, then the toes. If the ankle runs out of bend (the
   * sole stays tipped with the ankle at its dorsiflexion limit), the heel
   * lifts on its own: the roll grows by what the ankle lacks, on the ball,
   * so the toes stay planted; it comes back down as the ankle frees. */
  private solvePlanted(limb:RigLimb,p:{foot:PlantedFoot;controls:FootControls}):RigSolve{
    const c=RIG_CHECK_CONFIG.foot,ankleId=this.effectorJoint(limb)!;
    const dorsi=this.fk.frames.get(ankleId)!.freedoms.get("flexion")!.max;
    const q=new THREE.Quaternion(),want=new THREE.Quaternion();
    let lift=c.autoHeelLift?this.heelLift.get(limb)??0:0;
    let s:RigSolve|undefined,r:RolledFoot|undefined;
    for(let pass=0;pass<c.heelLiftPasses;pass++){
      r=poseFoot(p.foot,{...p.controls,roll:Math.max(p.controls.roll,0)+lift+Math.min(p.controls.roll,0)},this.ballRadians(limb));
      const at=new THREE.Vector3().setFromMatrixPosition(r.ankle);
      this.limbGoals.set(limb,at);
      const ahead=new THREE.Vector3().setFromMatrixPosition(r.toe).sub(at).projectOnPlane(new THREE.Vector3(0,1,0));
      s=this.solveLimb(limb,at,want.setFromRotationMatrix(r.ankle),ahead.lengthSq()>1e-8?ahead.normalize():undefined);
      if(!c.autoHeelLift)break;
      const flex=this.values.get(key(ankleId,"flexion"))??0;
      const off=this.effector(limb).getWorldQuaternion(q).angleTo(want);
      const atLimit=flex>=dorsi-RIG_CHECK_CONFIG.pinnedRadians;
      let next=lift;
      if(atLimit&&off>c.heelLiftOverRadians)next=lift+off;
      else if(lift>0&&!atLimit)next=Math.max(0,lift-(dorsi-flex));
      next=Math.min(next,REVERSE_FOOT_CONFIG.roll.max);
      if(Math.abs(next-lift)<1e-4)break;
      lift=next;
    }
    this.heelLift.set(limb,lift);
    this.rolled.set(limb,r!);
    return {...s!,pinned:[...s!.pinned,...this.fitToes(limb,new THREE.Quaternion().setFromRotationMatrix(r!.toe))]};
  }
  /** The toes turned to where the roll puts them (toe planting), within
   * their limit; returns the freedoms held at a limit. */
  private fitToes(limb:RigLimb,world:THREE.Quaternion):string[]{
    const toeId=this.joint("toe_"+sideOf(limb)),frame=toeId?this.fk.frames.get(toeId):undefined;
    if(!toeId||!frame?.freedoms.size)return [];
    const free:Channel[]=[...frame.freedoms].map(([motion,f])=>({jointId:toeId,motion,min:f.min,max:f.max}));
    const start=free.map(f=>this.values.get(key(f.jointId,f.motion))??0),others=this.others(free),bone=this.bones.get(toeId)!;
    const q=new THREE.Quaternion(),d=new THREE.Quaternion();
    const fit=fitConstrainedIK(start,free,v=>{
      this.pose([...others,...free.map((f,i)=>({jointId:f.jointId,motion:f.motion,radians:v[i]!})).filter(t=>t.radians!==0)]);
      return rotationError(world,bone.getWorldQuaternion(q),d);
    },RIG_CHECK_CONFIG.foot.toeIterations);
    free.forEach((f,i)=>this.values.set(key(f.jointId,f.motion),fit.values[i]!));
    return this.pinnedOf(free,fit.values);
  }
  private solveLimb(limb:RigLimb,target:THREE.Vector3,sole?:THREE.Quaternion,footForward?:THREE.Vector3):RigSolve{
    const c=RIG_CHECK_CONFIG,free=this.limbFreedoms(limb),arm=limb.startsWith("hand"),side=sideOf(limb);
    const start=free.map(f=>this.values.get(key(f.jointId,f.motion))??0);
    const effector=this.effector(limb),at=new THREE.Vector3();
    const others=this.others(free);
    // The knee's direction: its own target, else (a planted foot) along the
    // foot, ahead of the knee.
    const kneeAhead=sole&&footForward&&RIG_CHECK_CONFIG.foot.kneeFollowsFoot?
      this.bones.get(this.poleJoint(limb))!.getWorldPosition(new THREE.Vector3()).addScaledVector(footForward,.5):undefined;
    const pole=this.poles.get(limb)??kneeAhead;
    const mid=this.bones.get(this.poleJoint(limb))!;
    const base=this.bones.get(this.joint((arm?"shoulder_":"hip_")+side)!)!;
    const b=new THREE.Vector3(),m=new THREE.Vector3(),axis=new THREE.Vector3(),e=new THREE.Vector3(),p=new THREE.Vector3();
    const index=(role:string,motion:AnatomicalMotion)=>free.findIndex(f=>f.jointId===this.joint(role+"_"+side)&&f.motion===motion);
    const iSh={abduction:index("shoulder","abduction"),flexion:index("shoulder","flexion")};
    const iCl={abduction:index("clavicle","abduction"),flexion:index("clavicle","flexion")};
    const show=(v:readonly number[])=>{
      this.pose([...others,...free.map((f,i)=>({jointId:f.jointId,motion:f.motion,radians:v[i]!})).filter(t=>t.radians!==0)]);
      return effector.getWorldPosition(at);
    };
    // The middle joint's side of the limb (perpendicular to base -> target),
    // against the direction target's side.
    const poleScale=this.poles.has(limb)?1:c.foot.kneeFollowScale;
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
    const soleTerms=():number[]=>sole?rotationError(sole,effector.getWorldQuaternion(sq),sd).map(x=>x*c.foot.orientWeight):[];
    const clavicleTerms=(v:readonly number[],w:number):number[]=>{
      if(!arm||!this.autoClavicle||iCl.abduction<0||iSh.abduction<0)return [];
      const r=this.rhythm(side,{abduction:v[iSh.abduction]!,flexion:iSh.flexion>=0?v[iSh.flexion]!:0});
      return [(v[iCl.abduction]!-r.abduction)*w,...(iCl.flexion>=0?[(v[iCl.flexion]!-r.flexion)*w]:[])];
    };
    // Two passes: the first keeps the limb near where it was (the least
    // movement that gets there), the second places it exactly (the pull alone
    // left the hand 1.1-1.3 cm short of a reachable target).
    const nearPass=(stayTo:readonly number[])=>fitConstrainedIK(start,free,v=>{
      const q=show(v);
      return [q.x-target.x,q.y-target.y,q.z-target.z,...poleTerms(c.pole.weight),...clavicleTerms(v,c.clavicle.ikWeight),...soleTerms(),
        ...v.map((x,i)=>(x-stayTo[i]!)*c.ik.stayWeight)];
    },c.ik.iterations);
    let near=nearPass(start);
    let nearReach=show(near.values).distanceTo(target);
    // Out of reach: pull toward the shape it last reached with instead.
    const anchor=this.lastReached.get(limb);
    if(nearReach>c.ik.reachedMeters&&anchor?.length===start.length){
      near=nearPass(anchor);nearReach=show(near.values).distanceTo(target);
    }
    const exact=fitConstrainedIK(near.values,free,v=>{
      const q=show(v);
      return [q.x-target.x,q.y-target.y,q.z-target.z,...poleTerms(c.pole.holdWeight),...clavicleTerms(v,c.clavicle.ikHoldWeight),...soleTerms(),
        ...v.map((x,i)=>(x-near.values[i]!)*c.ik.exactStayWeight)];
    },c.ik.iterations);
    // Kept only if it reaches (its job is the last centimetre of a reachable
    // target), or failing that brings the hand or foot clearly closer.
    const exactReach=show(exact.values).distanceTo(target);
    const fit=exactReach<=c.ik.reachedMeters||exactReach<nearReach-c.ik.exactGainMeters?exact:{...exact,values:near.values};
    // The shin's twist is bounded by the knee's bend (the FK clamps it the
    // same way); keep the stored value inside it.
    const kneeId=this.poleJoint(limb),kneeTwist=free.findIndex(f=>f.jointId===kneeId&&f.motion==="rotation");
    const fitted=[...fit.values];
    if(kneeTwist>=0){
      const flex=free.findIndex(f=>f.jointId===kneeId&&f.motion==="flexion");
      const lim=kneeTwistLimit(flex>=0?fitted[flex]!:0);
      fitted[kneeTwist]=clamp(fitted[kneeTwist]!,lim.min,lim.max);
    }
    free.forEach((f,i)=>this.values.set(key(f.jointId,f.motion),fitted[i]!));
    show(fitted);
    const reach=effector.getWorldPosition(new THREE.Vector3()).distanceTo(target);
    if(reach<=c.ik.reachedMeters)this.lastReached.set(limb,[...fit.values]);
    return {limb,reachMeters:reach,reached:reach<=c.ik.reachedMeters,iterations:near.iterations+fit.iterations,pinned:this.pinnedOf(free,fit.values)};
  }
  private solveAim(aim:RigAim,target:THREE.Vector3):RigAimSolve{
    const c=RIG_CHECK_CONFIG,free=this.aimFreedoms(aim),bone=this.aimBone(aim),local=this.facing.get(aim)!;
    const start=free.map(f=>this.values.get(key(f.jointId,f.motion))??0);
    const others=this.others(free);
    const q=new THREE.Quaternion(),pos=new THREE.Vector3(),dir=new THREE.Vector3(),face=new THREE.Vector3();
    const half=free.length/2;
    const terms=(v:readonly number[],stay:number)=>{
      this.pose([...others,...free.map((f,i)=>({jointId:f.jointId,motion:f.motion,radians:v[i]!})).filter(t=>t.radians!==0)]);
      bone.getWorldPosition(pos);dir.subVectors(target,pos).normalize();
      face.copy(local).applyQuaternion(bone.getWorldQuaternion(q));
      const w=c.aim.weight;
      // The two joints of the chain share the turn (same motion, both halves).
      const share=Array.from({length:half},(_,i)=>(v[i]!-v[i+half]!)*c.aim.shareWeight);
      return [(face.x-dir.x)*w,(face.y-dir.y)*w,(face.z-dir.z)*w,...share,...v.map((x,i)=>(x-start[i]!)*stay)];
    };
    const near=fitConstrainedIK(start,free,v=>terms(v,c.ik.stayWeight),c.aim.iterations);
    const fit=fitConstrainedIK(near.values,free,v=>terms(v,0),c.aim.iterations);
    free.forEach((f,i)=>this.values.set(key(f.jointId,f.motion),fit.values[i]!));
    terms(fit.values,0);
    bone.getWorldPosition(pos);
    const off=face.copy(local).applyQuaternion(bone.getWorldQuaternion(q)).angleTo(dir.subVectors(target,pos).normalize());
    return {aim,offDegrees:off*180/Math.PI,iterations:near.iterations+fit.iterations,pinned:this.pinnedOf(free,fit.values)};
  }

  /** The rotate gizmo: turns a joint toward a world orientation through its
   * own freedoms, within their limits (the hips also tilt). Goals fighting
   * the joint are released; returns the angle left (degrees) and those. */
  rotateTo(jointId:string,world:THREE.Quaternion):{offDegrees:number;released:string[]}{
    const c=RIG_CHECK_CONFIG,bone=this.bones.get(jointId);
    const frame=this.fk.frames.get(jointId);
    if(!bone||!frame)return {offDegrees:0,released:[]};
    const isRoot=jointId===this.rootJoint;
    const free:Channel[]=[...frame.freedoms].map(([motion,f])=>({jointId,motion,min:f.min,max:f.max}));
    if(!free.length&&!isRoot)return {offDegrees:0,released:[]};
    const released=this.releaseFor(jointId);
    const b=c.body;
    const limits:IKFreedom[]=[...free,...(isRoot?[b.forwardTilt,b.sideTilt]:[])];
    const start=[...free.map(f=>this.values.get(key(f.jointId,f.motion))??0),...(isRoot?[this.forward,this.side]:[])];
    const others=this.others(free);
    const q=new THREE.Quaternion(),d=new THREE.Quaternion();
    const terms=(v:readonly number[])=>{
      if(isRoot){this.forward=v[free.length]!;this.side=v[free.length+1]!;}
      this.pose([...others,...free.map((f,i)=>({jointId:f.jointId,motion:f.motion,radians:v[i]!})).filter(t=>t.radians!==0)]);
      d.copy(world).multiply(bone.getWorldQuaternion(q).invert());
      if(d.w<0){d.x=-d.x;d.y=-d.y;d.z=-d.z;d.w=-d.w;}
      // Rotation-vector error (small-angle: 2 * the vector part).
      return [2*d.x,2*d.y,2*d.z,...v.map((x,i)=>(x-start[i]!)*.002)];
    };
    const fit=fitConstrainedIK(start,limits,terms,c.rotate.iterations);
    free.forEach((f,i)=>this.values.set(key(f.jointId,f.motion),fit.values[i]!));
    if(isRoot){this.forward=fit.values[free.length]!;this.side=fit.values[free.length+1]!;}
    if(this.autoClavicle&&/^shoulder_/.test(this.roleOf(jointId)))this.followClavicle(sideOf(this.roleOf(jointId)));
    this.solveAll();
    return {offDegrees:bone.getWorldQuaternion(q).angleTo(world)*180/Math.PI,released};
  }
}

type RGB=readonly [number,number,number];
/** Colour stops (sRGB 0..1) for the weight view: viridis. */
export const VIRIDIS:readonly RGB[]=[[.267,.005,.329],[.230,.322,.546],[.128,.567,.551],[.369,.789,.383],[.993,.906,.144]];
/** Colour stops for the deformation view: blue, light grey, orange. */
export const DIVERGING:readonly RGB[]=[[.13,.40,.80],[.55,.70,.90],[.86,.86,.86],[.98,.70,.40],[.90,.42,.05]];
const NONE:RGB=[.22,.23,.26];
/** A colour along stops, t in 0..1. */
export function ramp(stops:readonly RGB[],t:number):RGB{
  const x=Math.max(0,Math.min(1,t))*(stops.length-1),i=Math.min(stops.length-2,Math.floor(x)),f=x-i;
  const a=stops[i]!,b=stops[i+1]!;
  return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f];
}

/** The skeleton bone a joint drives, by index in the mesh's skeleton. */
export function skeletonIndex(mesh:THREE.SkinnedMesh,bone:THREE.Bone):number{
  return mesh.skeleton.bones.indexOf(bone);
}

/** One bone's skin weights as colours (VIRIDIS; dark slate: none), with
 * how many vertices it moves. */
export function weightColors(geometry:THREE.BufferGeometry,boneIndex:number):{colors:Float32Array;influenced:number;maxWeight:number}{
  const index=geometry.getAttribute("skinIndex"),weight=geometry.getAttribute("skinWeight");
  const n=index.count,colors=new Float32Array(n*3);
  let influenced=0,maxWeight=0;
  for(let i=0;i<n;i++){
    let w=0;
    for(let k=0;k<index.itemSize;k++)if(index.getComponent(i,k)===boneIndex)w+=weight.getComponent(i,k);
    if(w>1e-4)influenced++;
    maxWeight=Math.max(maxWeight,w);
    // Viridis-style ramp (colour-blind safe, ordered in lightness): no
    // weight is a dark slate, then purple (low) through teal to yellow (full).
    const c=w<1e-4?NONE:ramp(VIRIDIS,w);
    colors[i*3]=c[0];colors[i*3+1]=c[1];colors[i*3+2]=c[2];
  }
  return {colors,influenced,maxWeight};
}

/** Skin health: vertices no bone moves, and vertices whose weights do not
 * sum to 1 (they shrink toward or swell away from the origin when posed). */
export function skinHealth(geometry:THREE.BufferGeometry):{vertices:number;unweighted:number;badSum:number;worstSum:number}{
  const weight=geometry.getAttribute("skinWeight");
  let unweighted=0,badSum=0,worst=1;
  for(let i=0;i<weight.count;i++){
    let s=0;
    for(let k=0;k<weight.itemSize;k++)s+=weight.getComponent(i,k);
    if(s<1e-4)unweighted++;
    else if(Math.abs(s-1)>RIG_CHECK_CONFIG.weightSumTolerance){badSum++;if(Math.abs(s-1)>Math.abs(worst-1))worst=s;}
  }
  return {vertices:weight.count,unweighted,badSum,worstSum:worst};
}

/** Every vertex's posed (morphed and skinned) position, in the mesh's frame. */
export function posedPositions(mesh:THREE.SkinnedMesh):Float32Array{
  const n=mesh.geometry.getAttribute("position").count,out=new Float32Array(n*3),v=new THREE.Vector3();
  for(let i=0;i<n;i++){mesh.getVertexPosition(i,v);out[i*3]=v.x;out[i*3+1]=v.y;out[i*3+2]=v.z;}
  return out;
}

/** How much the skin stretches (orange) or compresses (blue) at each vertex
 * against the rest pose: its edges' mean length ratio. */
export function deformationColors(geometry:THREE.BufferGeometry,rest:Float32Array,posed:Float32Array):
  {colors:Float32Array;maxStretch:number;maxCompress:number;over10:number}{
  const n=rest.length/3,sum=new Float64Array(n),count=new Uint32Array(n);
  const idx=geometry.getIndex();
  const tri=idx?idx.count/3:n/3;
  const len=(p:Float32Array,a:number,b:number)=>Math.hypot(p[a*3]!-p[b*3]!,p[a*3+1]!-p[b*3+1]!,p[a*3+2]!-p[b*3+2]!);
  for(let t=0;t<tri;t++){
    const v=[0,1,2].map(k=>idx?idx.getX(t*3+k):t*3+k) as [number,number,number];
    for(const [a,b] of [[v[0],v[1]],[v[1],v[2]],[v[2],v[0]]] as const){
      const r0=len(rest,a,b);
      if(r0<1e-7)continue;
      const ratio=len(posed,a,b)/r0;
      sum[a]=sum[a]!+ratio;sum[b]=sum[b]!+ratio;count[a]=count[a]!+1;count[b]=count[b]!+1;
    }
  }
  const colors=new Float32Array(n*3),s=RIG_CHECK_CONFIG.deformScale;
  let maxStretch=1,maxCompress=1,over10=0;
  for(let i=0;i<n;i++){
    const r=count[i]?sum[i]!/count[i]!:1;
    maxStretch=Math.max(maxStretch,r);maxCompress=Math.min(maxCompress,r);
    if(Math.abs(r-1)>.1)over10++;
    const k=Math.max(-1,Math.min(1,(r-1)/s));
    // Diverging blue (compressed) - light grey (as at rest) - orange
    // (stretched): colour-blind safe, unlike red against green.
    const c=ramp(DIVERGING,(k+1)/2);
    colors[i*3]=c[0];colors[i*3+1]=c[1];colors[i*3+2]=c[2];
  }
  return {colors,maxStretch,maxCompress,over10};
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
