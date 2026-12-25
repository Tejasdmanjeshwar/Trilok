import * as THREE from "three";
import {MAX_DRAW_LIMB_LENGTHS,ON_STRING_MAX_DEGREES} from "./BowDrawLimits";
import type {JointFrame} from "../characters/geometry/AnatomicalFK";
import type {StudioHumanModel} from "./StudioHumanModel";
import {drawingFingerContactWorld,type BowReferenceV1,type StudioBowPreview} from "./StudioArchery";
import {StudioWeaponClearance,type ClearanceSegment} from "./StudioWeaponClearance";
import {sourceIndexRestLandmark} from "./StudioArrowRest";
import {sourceHandSamples} from "./StudioSourceContact";

/**
 * Bow during full-body clips (presentation only). The clip owns both arms;
 * the bow is fitted to them each frame, following archery form:
 * - The arrow line runs from the draw fingers (the nock) to the arrow rest
 *   beside the bow-hand pivot; the bow's forward axis lies on that line.
 * - The handle stays in the bow hand. The only free rotation is cant: a roll
 *   about the arrow line, which keeps the aim. No torque (twist about the
 *   limbs) and no fore-aft tilt. Cant follows the wrist's roll, limited by the
 *   chosen style, and is changed first to keep the limbs and string off the
 *   body; a small bow-wrist correction follows only if cant isn't enough.
 * - The string bends to the draw fingers wherever the clip draws them (an
 *   archer's arrows match their draw length, so the arrow is lengthened to
 *   stay just past the rest); it is
 *   braced when the fingers aren't on it, and after the release marker.
 * Before the string is drawn, the bow follows the hand's own forward axis.
 */
export type BowCantStyle="traditional"|"target";
export const BOW_CANT_LIMIT_RADIANS:Readonly<Record<BowCantStyle,number>>=Object.freeze({
  traditional:THREE.MathUtils.degToRad(35),
  target:THREE.MathUtils.degToRad(10),
});
/** `?bow-cant=target` starts the Studio in target style (A/B review). */
export function studioBowCantStyle(search=typeof location==="undefined"?"":location.search):BowCantStyle {
  return new URLSearchParams(search).get("bow-cant")==="target"?"target":"traditional";
}
/** Draw hand counts as "on the string" within this angle of the bow forearm. */
const ON_STRING_MAX_ANGLE=THREE.MathUtils.degToRad(ON_STRING_MAX_DEGREES);
/** At full draw the arrow tip sits at least this far in front of the grip. */
const ARROW_PAST_REST_METERS=.05;
/** A carried bow may touch this much before it is turned toward the travel. */
const CARRY_TOLERANCE_METERS=.01;
/** Most the forearms roll to cant the bow (pronation/supination reserve). */
const MAX_CANT_TWIST=THREE.MathUtils.degToRad(50);
/** Most the bow wrist adds to the forearm roll to finish the cant. */
const MAX_WRIST_CANT=THREE.MathUtils.degToRad(35);
/** Share of the full turn-toward-travel the bow may move per frame. */
/** How fast the carried bow turns clear (share of the full turn per
 * second): 0.15 a frame at 60 fps, now the same at any frame rate. */
const TURN_RATE_PER_SECOND=5;
/** The string side changes by rolling the bow about its limbs at this
 * rate (rad/s; a quarter turn in 0.25 s), never in one frame. */
const ROLL_RATE_PER_SECOND=2*Math.PI;
/** However the clearing turn changes, the bow never turns in the hand faster
 * than this (rad/s): what clears it best can change from one frame to the
 * next, the hand cannot. */
const HAND_TURN_PER_SECOND=5;
/** Another string side must clear this much more before the bow rolls to
 * it; without this the best side could change between frames and the bow
 * flipped a quarter or half turn in one frame. */
const FLIP_SWITCH_METERS=.02;
/** The head leans this share of the cant to stay over the arrow. */
const HEAD_SHARE_OF_CANT=1/3;
/** Largest cant change per frame (radians); a seek may snap. */
const CANT_RATE=.12;
const UP=new THREE.Vector3(0,1,0);

export interface BowAim {
  /** Bow world frame: origin at the grip, +Y upper limb, +Z arrow travel. */
  readonly world:THREE.Matrix4;
  /** Nock in bow-local coordinates when drawn; null when braced. */
  readonly nockLocal:THREE.Vector3|null;
  readonly drawMeters:number;
  /** Cant the wrist's roll asks for (unclamped), radians. */
  readonly handCant:number;
  /** Arrow length shown: the bow's, or longer to match a long draw. */
  readonly arrowLengthMeters:number;
  /** Diagnostics: grip-to-fingers distance and its angle to the forearm. */
  readonly fingersMeters:number;
  readonly fingersAngleRadians:number;
}

const project=(v:THREE.Vector3,axis:THREE.Vector3)=>v.clone().addScaledVector(axis,-v.dot(axis));
/** Upright reference around the arrow line: world up, or the hand's limb
 * axis when the arrow points nearly straight up or down. */
function uprightAround(z:THREE.Vector3,handY:THREE.Vector3):THREE.Vector3{
  const up=project(UP,z);
  return (up.lengthSq()>.01?up:project(handY,z)).normalize();
}
function signedAngle(from:THREE.Vector3,to:THREE.Vector3,axis:THREE.Vector3):number{
  return Math.atan2(from.clone().cross(to).dot(axis),from.dot(to));
}

/**
 * Pure aim: `handFitted` is the bow frame carried by the bow hand (its grip
 * fit), `draw` the draw-finger contact, `forearm` the bow forearm's direction
 * (elbow → wrist; the bow arm points the way the arrow goes). `cant` null
 * takes the wrist's roll.
 */
export function aimBow(handFitted:THREE.Matrix4,draw:THREE.Vector3,d:BowReferenceV1,
  cant:number|null,forearm:THREE.Vector3,
  rest:THREE.Vector3=new THREE.Vector3(d.arrowRest.lateralOffsetMeters,0,0)):BowAim{
  const origin=new THREE.Vector3(),hand=new THREE.Quaternion(),scale=new THREE.Vector3();
  handFitted.decompose(origin,hand,scale);
  const along=forearm.clone().normalize();
  const handY=new THREE.Vector3(0,1,0).applyQuaternion(hand);
  const toBow=origin.clone().sub(draw);
  const distance=toBow.length();
  const restX=rest.x,restY=rest.y;
  // The static archery poses use a short reference draw; the clip draws to
  // the face, so the live string follows the fingers all the way.
  const fingersAngle=toBow.clone().normalize().angleTo(along);
  const drawn=distance>d.stringRestMeters*.5&&
    distance<MAX_DRAW_LIMB_LENGTHS*d.limbLengthMeters&&
    fingersAngle<ON_STRING_MAX_ANGLE;
  let z=drawn?toBow.clone().normalize():along.clone();
  const handCant=signedAngle(uprightAround(z,handY),project(handY,z).normalize(),z);
  const roll=cant??handCant;
  const basis=(zAxis:THREE.Vector3)=>{
    const y=uprightAround(zAxis,handY).applyAxisAngle(zAxis,roll);
    const x=y.clone().cross(zAxis).normalize();
    return {x,y:zAxis.clone().cross(x).normalize()};
  };
  let {x,y}=basis(z);
  if(drawn){
    // The arrow crosses the bow at the rest (restX beside the handle, restY
    // up on the bow hand): the nock lies on the line (restX, restY, -draw)
    // in bow coordinates. A few passes converge.
    for(let i=0;i<6;i++){
      z=toBow.clone().addScaledVector(x,restX).addScaledVector(y,restY).normalize();
      ({x,y}=basis(z));
    }
  }
  const world=new THREE.Matrix4().makeBasis(x,y,z).setPosition(origin);
  let nockLocal:THREE.Vector3|null=null,drawMeters=0;
  if(drawn){
    const pull=toBow.clone().addScaledVector(x,restX).addScaledVector(y,restY).dot(z);
    const pulled=Math.max(pull,d.stringRestMeters);
    drawMeters=pulled-d.stringRestMeters;
    nockLocal=new THREE.Vector3(restX,restY,-pulled);
  }
  const arrowLengthMeters=Math.max(d.arrowLengthMeters,
    nockLocal?-nockLocal.z+ARROW_PAST_REST_METERS:0);
  return {world,nockLocal,drawMeters,handCant,arrowLengthMeters,
    fingersMeters:distance,fingersAngleRadians:fingersAngle};
}

export class StudioLiveBow {
  private readonly clearance:StudioWeaponClearance;
  private readonly drawHand:"left"|"right";
  private cant=0;
  private warm=false;
  /** How far the bow is turned toward the travel (0..1), eased per frame. */
  private turnShare=0;
  private flip=0;
  private roll=0;
  private lastTurnMs:number|undefined;
  /** This frame's length (s), from a caller with its own clock. */
  frameSeconds:number|null=null;
  /** The bow's turn in the hand, as shown; `aimed`: caught up with a draw,
   * which it then follows exactly (the arrow is on the string). */
  private readonly inHand=new THREE.Quaternion();
  private aimed=false;
  /** The carried bow's turn-clear state, for diagnostics. */
  turnState={share:0,flipDegrees:0,penetrationMeters:0};
  /** Top of the bow hand (the index knuckle the arrow rests on), in the
   * hand-fitted bow frame. The fingers keep their grip in full-body clips,
   * so it moves with the hand. */
  private readonly knuckleFitted:THREE.Vector3;
  constructor(private readonly model:StudioHumanModel,private readonly bow:StudioBowPreview,
    frames:ReadonlyMap<string,JointFrame>){
    const hand=bow.descriptor.hand;
    this.drawHand=hand==="left"?"right":"left";
    this.clearance=new StudioWeaponClearance(model,hand,frames);
    this.knuckleFitted=sourceIndexRestLandmark(model,hand,sourceHandSamples(model,hand),
      bow.handFittedWorld());
  }
  /**
   * Arrow rest in the bow frame `world`: the arrow lies on top of the bow
   * hand (the index knuckle) beside the handle, on the side away from the
   * thumb, as the hand-fitted grip measured it. `world` may be rotated about
   * the handle from the fitted frame (Kevin aims with his own wrist), so the
   * knuckle and the arrow side are carried through the hand into it.
   */
  restIn(world:THREE.Matrix4):THREE.Vector3{
    const d=this.bow.descriptor;
    const fitted=this.bow.handFittedWorld();
    const toLocal=world.clone().invert();
    const knuckle=this.knuckleFitted.clone().applyMatrix4(fitted).applyMatrix4(toLocal);
    const sideFitted=new THREE.Vector3(d.arrowRest.lateralOffsetMeters,0,0);
    const side=sideFitted.applyMatrix4(fitted).applyMatrix4(toLocal)
      .sub(new THREE.Vector3().setFromMatrixPosition(fitted).applyMatrix4(toLocal));
    const sign=Math.abs(side.x)>1e-3?Math.sign(side.x):Math.sign(d.arrowRest.lateralOffsetMeters)||1;
    const lift=d.arrowRest.shaftRadiusMeters+d.arrowRest.supportGapMeters;
    const y=THREE.MathUtils.clamp(knuckle.y+lift,0,d.handleLengthMeters/2+.03);
    return new THREE.Vector3(sign*Math.abs(d.arrowRest.lateralOffsetMeters),y,0);
  }
  get stats(){return this.clearance.stats;}
  /** Last frame, for review metrics. */
  last:{drawn:boolean;drawMeters:number;fingersMeters:number;fingersAngleDegrees:number;
    cantDegrees:number;released:boolean}|null=null;
  /** A seek or clip change: the next frame may snap instead of easing. */
  reset():void{this.warm=false;this.turnShare=0;this.flip=0;this.roll=0;this.lastTurnMs=undefined;
    this.clearance.reset();}
  private segments(aim:BowAim):ClearanceSegment[]{
    const d=this.bow.descriptor;
    const at=(v:THREE.Vector3)=>v.clone().applyMatrix4(aim.world);
    const grip=at(new THREE.Vector3());
    const [upper,lower]=this.bow.stringTipsLocal.map(at);
    const nock=at(aim.nockLocal??this.bow.braceNockLocal);
    // The string may touch the face at the anchor and the draw arm holding it.
    const ignore=["head","neck","forearm-"+this.drawHand,"upper-arm-"+this.drawHand];
    return [
      {p:grip,q:upper!,radius:d.handleRadiusMeters},
      {p:grip,q:lower!,radius:d.handleRadiusMeters},
      {p:upper!,q:nock,radius:.002,ignore},
      {p:lower!,q:nock,radius:.002,ignore},
    ];
  }
  private bone(role:string,side:"left"|"right"=this.bow.descriptor.hand):THREE.Bone{
    const {graph,bones}=this.model.human.spike;
    const id=graph.joints.find(j=>role==="head"?j.role==="head":
      j.role===role+"_"+side&&j.id.includes("arm["+side+",0]"))?.id;
    const bone=id?bones.get(id):undefined;
    if(!bone)throw new Error("Missing bow joint "+role);
    return bone;
  }
  private joint(role:string,side:"left"|"right"=this.bow.descriptor.hand):THREE.Vector3{
    return this.bone(role,side).getWorldPosition(new THREE.Vector3());
  }
  /** Rotate a bone in world space about `axis` (its children follow). */
  private turn(bone:THREE.Bone,axis:THREE.Vector3,radians:number):void{
    const parent=bone.parent?bone.parent.getWorldQuaternion(new THREE.Quaternion()):new THREE.Quaternion();
    const r=new THREE.Quaternion().setFromAxisAngle(axis,radians);
    bone.quaternion.premultiply(parent.clone().invert().multiply(r).multiply(parent)).normalize();
    bone.updateMatrixWorld(true);
  }
  /** Roll a forearm about its own long axis (pronation/supination). */
  private twistForearm(side:"left"|"right",radians:number):void{
    const axis=this.joint("wrist",side).sub(this.joint("elbow",side)).normalize();
    this.turn(this.bone("elbow",side),axis,radians);
  }
  private aim(cant:number|null):BowAim{
    const fitted=this.bow.handFittedWorld();
    return aimBow(fitted,
      drawingFingerContactWorld(this.model,this.drawHand),this.bow.descriptor,cant,
      this.joint("wrist").sub(this.joint("elbow")),this.restIn(fitted));
  }
  /** Any other full-body clip with a bow in hand (jumps, rolls, runs): the
   * bow stays as fitted to the hand, string braced, no arrow; only a small
   * wrist correction keeps the limbs off the body. Hands passing close to
   * the string never pull it. */
  carry(floorY:number|null=null):void{
    const d=this.bow.descriptor;
    const segmentsOf=(world:THREE.Matrix4):ClearanceSegment[]=>{
      const at=(v:THREE.Vector3)=>v.clone().applyMatrix4(world);
      const grip=at(new THREE.Vector3());
      const [upper,lower]=this.bow.stringTipsLocal.map(at);
      return [{p:grip,q:upper!,radius:d.handleRadiusMeters},{p:grip,q:lower!,radius:d.handleRadiusMeters},
        {p:upper!,q:lower!,radius:.002,ignore:["forearm-"+this.drawHand]}];
    };
    this.clearance.floorY=floorY;
    this.clearance.apply(()=>segmentsOf(this.bow.handFittedWorld()));
    const world=this.turnInHand(this.turnClear(this.bow.handFittedWorld(),segmentsOf),false);
    this.warm=true;
    this.bow.setLive(world,null,false);
    this.last={drawn:false,drawMeters:0,fingersMeters:0,fingersAngleDegrees:0,cantDegrees:0,released:false};
  }
  /**
   * Still into the floor or the body (a slide, a fall, the bow lowered after
   * a shot): turn the bow about the grip toward lying along the body's
   * travel, only as far as needed, easing in and out over a few frames. Also
   * tries the string on the other side of the limbs (a roll about the limb
   * axis), so it doesn't cut through the body.
   */
  private turnClear(world:THREE.Matrix4,segmentsOf:(world:THREE.Matrix4)=>ClearanceSegment[]):THREE.Matrix4{
    const origin=new THREE.Vector3(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3();
    world.decompose(origin,rotation,scale);
    const limbs=new THREE.Vector3(0,1,0).applyQuaternion(rotation);
    const travel=new THREE.Vector3(0,0,1).transformDirection(this.model.human.spike.character.root.matrixWorld);
    if(limbs.dot(travel)<0)travel.negate();
    const full=new THREE.Quaternion().setFromUnitVectors(limbs,travel);
    const candidate=(share:number,flip:number)=>new THREE.Matrix4().compose(origin,
      new THREE.Quaternion().slerp(full,share).multiply(rotation)
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),flip)),
      new THREE.Vector3(1,1,1));
    const flips=[0,Math.PI/2,-Math.PI/2,Math.PI];
    const bestAt=(share:number,keep?:number)=>{
      let best=world,penetration=this.clearance.worstPenetration(segmentsOf(world)),chosen=0;
      if(share===0)return {world:best,penetration,flip:chosen};
      penetration=Infinity;
      for(const flip of flips){
        const c=candidate(share,flip),p=this.clearance.worstPenetration(segmentsOf(c));
        if(p<penetration-1e-4){best=c;penetration=p;chosen=flip;}
      }
      if(keep!==undefined&&keep!==chosen){
        const c=candidate(share,keep),p=this.clearance.worstPenetration(segmentsOf(c));
        if(p<=penetration+FLIP_SWITCH_METERS)return {world:c,penetration:p,flip:keep};
      }
      return {world:best,penetration,flip:chosen};
    };
    let needed=0;
    if(bestAt(0).penetration>CARRY_TOLERANCE_METERS){
      let least=Infinity;
      for(let i=1;i<=10;i++){
        const p=bestAt(i/10).penetration;
        if(p<least-1e-4){least=p;needed=i/10;}
        if(p<=CARRY_TOLERANCE_METERS){needed=i/10;break;}
      }
    }
    const dt=this.warm?this.stepSeconds():0;
    const step=TURN_RATE_PER_SECOND*dt;
    this.turnShare=this.warm?this.turnShare+THREE.MathUtils.clamp(needed-this.turnShare,-step,step):needed;
    const target=bestAt(this.turnShare,this.warm&&this.turnShare>0?this.flip:undefined);
    this.flip=target.flip;
    // Roll toward the chosen string side the short way round.
    const gap=Math.atan2(Math.sin(target.flip-this.roll),Math.cos(target.flip-this.roll));
    const rollStep=ROLL_RATE_PER_SECOND*dt;
    this.roll=this.warm?this.roll+THREE.MathUtils.clamp(gap,-rollStep,rollStep):target.flip;
    // A small turn takes only part of the roll, so the string side doesn't
    // appear all at once as the turn starts or ends.
    const shown=this.turnShare===0?target:(()=>{
      const c=candidate(this.turnShare,this.roll*Math.min(1,this.turnShare/.2));
      return {world:c,penetration:this.clearance.worstPenetration(segmentsOf(c))};
    })();
    this.turnState={share:this.turnShare,flipDegrees:Math.round(THREE.MathUtils.radToDeg(this.roll)),
      penetrationMeters:shown.penetration};
    return shown.world;
  }
  private stepSeconds():number{
    if(this.frameSeconds!==null)return this.frameSeconds;
    const now=performance.now(),dt=this.lastTurnMs===undefined?0:Math.min(.1,Math.max(0,(now-this.lastTurnMs)/1000));
    this.lastTurnMs=now;
    return dt;
  }
  /** The bow towards `goal`, as far as the hand turns it there this frame. */
  private turnInHand(goal:THREE.Matrix4,aiming:boolean):THREE.Matrix4{
    const q=quaternionOf(this.bow.handFittedWorld()),want=q.clone().invert().multiply(quaternionOf(goal));
    if(!this.warm||aiming&&this.aimed)this.inHand.copy(want);
    else this.inHand.rotateTowards(want,HAND_TURN_PER_SECOND*(this.frameSeconds??1/60));
    this.aimed=aiming&&this.inHand.angleTo(want)<1e-3;
    return new THREE.Matrix4().compose(new THREE.Vector3().setFromMatrixPosition(goal),q.multiply(this.inHand),new THREE.Vector3(1,1,1));
  }
  /**
   * Kevin's archer clips: the bow where Kevin's animation puts it. `world`
   * recomputes the bow frame from the current bones (the wrist correction
   * re-poses them); `draw` the draw point, null when the clip doesn't draw.
   * Tilt: as animated, or rolled about the arrow line to Traditional
   * (35° toward the draw side) or Upright. The string follows the draw
   * point once it is behind the grip and close to the arrow line; the arrow
   * runs from the nock through the arrow rest, so bow, arrow and hand agree.
   */
  /** The arms are clear of the body already this frame (a second look at a
   * pose turned whole): the clearance eases, and would answer itself. */
  cleared=false;
  kevin(o:{world:()=>THREE.Matrix4;draw:()=>THREE.Vector3|null;tilt:BowTiltStyle;
    released:boolean;onBack:boolean;floorY?:number|null}):void{
    this.clearance.floorY=o.floorY??null;
    if(o.onBack){
      this.warm=false;
      this.bow.setLive(o.world(),null,false);
      this.last={drawn:false,drawMeters:0,fingersMeters:0,fingersAngleDegrees:0,cantDegrees:0,released:o.released};
      return;
    }
    const d=this.bow.descriptor;
    const sign=d.hand==="left"?1:-1;
    // Tilt is a body adjustment, as an archer cants: the bow rolls about the
    // arrow line (grip to draw fingers), so the arrow stays on the fingers.
    // The hand carries it: the forearm rolls (pronation/supination) by the
    // part of that roll about its own axis, and the wrist adds the rest
    // (the forearm isn't always parallel to the arrow early in the draw).
    // The draw hand stays at the anchor; the head leans a third of the way.
    const point=o.draw();
    if(o.tilt!=="animated"&&point){
      const start=o.world();
      const target=o.tilt==="traditional"?sign*TRADITIONAL_CANT_RADIANS:0;
      const delta=THREE.MathUtils.clamp(target-bowRoll(start),-MAX_CANT_TWIST,MAX_CANT_TWIST);
      if(Math.abs(delta)>1e-3){
        const axis=cantAxis(start,o.released?null:point,d.stringRestMeters,this.restIn(start));
        const goal=new THREE.Quaternion().setFromAxisAngle(axis,delta);
        const forearm=this.joint("wrist").sub(this.joint("elbow")).normalize();
        this.twistForearm(d.hand,THREE.MathUtils.clamp(twistAngle(goal,forearm),
          -MAX_CANT_TWIST,MAX_CANT_TWIST));
        const want=goal.clone().multiply(quaternionOf(start));
        const residual=want.multiply(quaternionOf(o.world()).invert());
        if(residual.w<0)residual.set(-residual.x,-residual.y,-residual.z,-residual.w);
        const angle=2*Math.acos(THREE.MathUtils.clamp(residual.w,-1,1));
        if(angle>1e-4){
          const s=Math.sqrt(1-residual.w*residual.w)||1;
          this.turn(this.bone("wrist"),new THREE.Vector3(residual.x/s,residual.y/s,residual.z/s),
            Math.min(angle,MAX_WRIST_CANT));
        }
        this.turn(this.bone("head"),axis,delta*HEAD_SHARE_OF_CANT);
      }
    }
    const segmentsOf=(world:THREE.Matrix4):ClearanceSegment[]=>{
      const at=(v:THREE.Vector3)=>v.clone().applyMatrix4(world);
      const grip=at(new THREE.Vector3());
      const [upper,lower]=this.bow.stringTipsLocal.map(at);
      const nock=at(this.nockOf(world,o.released?null:o.draw())??this.bow.braceNockLocal);
      const ignore=["head","neck","forearm-"+this.drawHand,"upper-arm-"+this.drawHand];
      return [{p:grip,q:upper!,radius:d.handleRadiusMeters},{p:grip,q:lower!,radius:d.handleRadiusMeters},
        {p:upper!,q:nock,radius:.002,ignore},{p:lower!,q:nock,radius:.002,ignore}];
    };
    if(!this.cleared)this.clearance.apply(()=>segmentsOf(o.world()));
    // After the shot the clip lowers the arm with the bow still at its shot
    // angle; on our body that can lie across the thigh. Turn it clear.
    const world=this.turnInHand(o.released?this.turnClear(o.world(),segmentsOf):o.world(),!o.released);
    this.warm=true;
    const nock=this.nockOf(world,o.released?null:o.draw());
    this.bow.arrowRestLocal.copy(this.restIn(world));
    this.bow.setLive(world,nock,nock!==null);
    const draw=o.draw();
    this.last={drawn:nock!==null,drawMeters:nock?-nock.z-d.stringRestMeters:0,
      fingersMeters:draw?draw.distanceTo(new THREE.Vector3().setFromMatrixPosition(world)):0,
      fingersAngleDegrees:0,cantDegrees:THREE.MathUtils.radToDeg(bowRoll(world)),released:o.released};
  }
  /** The draw point in bow coordinates when it is on the string, else null. */
  private nockOf(world:THREE.Matrix4,point:THREE.Vector3|null):THREE.Vector3|null{
    return point?nockOnString(world,point,this.bow.descriptor,this.restIn(world)):null;
  }
  /** Call after the clip pose is applied. `released` braces the string and
   * hides the arrow (from the clip's release marker on). */
  apply(style:BowCantStyle,released:boolean):void{
    const limit=BOW_CANT_LIMIT_RADIANS[style];
    const wanted=THREE.MathUtils.clamp(this.aim(null).handCant,-limit,limit);
    // Cant keeps the aim: search it first to keep limbs and string clear.
    let best=wanted,bestCost=Infinity;
    for(let i=0;i<=24;i++){
      const cant=-limit+2*limit*i/24;
      const cost=this.clearance.worstPenetration(this.segments(this.aim(cant)))*100+
        Math.abs(cant-wanted);
      if(cost<bestCost){bestCost=cost;best=cant;}
    }
    const rate=this.warm?CANT_RATE:Infinity;
    this.warm=true;
    this.cant+=THREE.MathUtils.clamp(best-this.cant,-rate,rate);
    this.cant=THREE.MathUtils.clamp(this.cant,-limit,limit);
    // Still touching: a small bow-wrist correction (same solve as the sword).
    this.clearance.apply(()=>this.segments(this.aim(this.cant)));
    const final=this.aim(this.cant);
    this.bow.arrowRestLocal.copy(this.restIn(this.bow.handFittedWorld()));
    this.bow.setLive(final.world,released?null:final.nockLocal,
      !released&&final.nockLocal!==null,final.arrowLengthMeters);
    this.last={drawn:final.nockLocal!==null,drawMeters:final.drawMeters,
      fingersMeters:final.fingersMeters,
      fingersAngleDegrees:THREE.MathUtils.radToDeg(final.fingersAngleRadians),
      cantDegrees:THREE.MathUtils.radToDeg(this.cant),released};
  }
  dispose():void{this.bow.clearLive();}
}

/**
 * Kevin's own bow placement. The archer clips animate a prop bone on each
 * hand: `B-handProp.L` carries the bow grip, `B-handProp.R` the draw point.
 * Bake evidence at full draw (Bow · draw, last key), in the bow prop's frame:
 * the arrow direction (bow hand minus draw point) is +X (1, 0.014, 0.016) and
 * world up is +Y (−0.012, 1, 0). So in our bow frame (+Y upper limb, +Z arrow
 * travel): Y = prop +Y, Z = prop +X, X = Y × Z = prop −Z.
 */
export const KEVIN_BOW_TO_STUDIO_BOW=new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(new THREE.Vector3(0,0,-1),new THREE.Vector3(0,1,0),
    new THREE.Vector3(1,0,0)));
export type BowTiltStyle="animated"|"traditional"|"upright";
/** `?bow-tilt=traditional|upright` overrides the default (as animated) for A/B. */
export function studioBowTiltStyle(search=typeof location==="undefined"?"":location.search):BowTiltStyle {
  const v=new URLSearchParams(search).get("bow-tilt");
  return v==="traditional"||v==="upright"?v:"animated";
}
/** Traditional cant (like an instinctive longbow shot): top limb rolled
 * toward the draw side about the arrow line. */
export const TRADITIONAL_CANT_RADIANS=THREE.MathUtils.degToRad(35);

/** One prop row, interpolated: position lerp, rotation slerp. */
export function samplePropRow(times:readonly number[],rows:readonly (readonly number[])[],
  seconds:number):{position:THREE.Vector3;rotation:THREE.Quaternion}{
  const last=times.length-1;
  let i=0;
  while(i<last-1&&times[i+1]!<=seconds)i++;
  const a=rows[i]!,b=rows[Math.min(i+1,last)]!;
  const span=(times[Math.min(i+1,last)]!-times[i]!)||1;
  const x=THREE.MathUtils.clamp((seconds-times[i]!)/span,0,1);
  const position=new THREE.Vector3(a[0]!,a[1]!,a[2]!).lerp(new THREE.Vector3(b[0]!,b[1]!,b[2]!),x);
  const rotation=new THREE.Quaternion(a[3]!,a[4]!,a[5]!,a[6]!)
    .slerp(new THREE.Quaternion(b[3]!,b[4]!,b[5]!,b[6]!),x);
  return {position,rotation};
}
/** A prop's world frame from its holder joint's world frame. */
export function propWorld(holder:THREE.Matrix4,row:{position:THREE.Vector3;rotation:THREE.Quaternion}):THREE.Matrix4{
  const p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
  holder.decompose(p,q,s);
  return new THREE.Matrix4().compose(p.clone().add(row.position.clone().applyQuaternion(q)),
    q.clone().multiply(row.rotation),new THREE.Vector3(1,1,1));
}
/** Roll a bow frame about its own arrow axis (+Z) through the grip. */
export function rollBow(world:THREE.Matrix4,radians:number):THREE.Matrix4{
  return world.clone().multiply(new THREE.Matrix4().makeRotationZ(radians));
}
/** Current roll of a bow frame from upright (world up projected about +Z). */
export function bowRoll(world:THREE.Matrix4):number{
  const z=new THREE.Vector3().setFromMatrixColumn(world,2).normalize();
  const y=new THREE.Vector3().setFromMatrixColumn(world,1).normalize();
  const up=project(UP,z);
  if(up.lengthSq()<1e-6)return 0;
  return signedAngle(up.normalize(),project(y,z).normalize(),z);
}
function quaternionOf(world:THREE.Matrix4):THREE.Quaternion{
  const p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
  world.decompose(p,q,s);
  return q;
}
/** The draw point in bow coordinates when it is behind the bow and near the
 * arrow line (the fingers are on the string), else null. */
export function nockOnString(world:THREE.Matrix4,point:THREE.Vector3,
  d:Pick<BowReferenceV1,"stringRestMeters"|"arrowRest">,
  rest:THREE.Vector3=new THREE.Vector3(d.arrowRest.lateralOffsetMeters,0,0)):THREE.Vector3|null{
  const local=point.clone().applyMatrix4(world.clone().invert());
  const lateral=Math.hypot(local.x-rest.x,local.y-rest.y);
  return local.z< -d.stringRestMeters*.3&&lateral<.15?local:null;
}
/** The line a cant rolls about: arrow rest toward the draw fingers when they are
 * behind the bow (the arrow line, so they stay on it), else the bow's +Z. */
export function cantAxis(world:THREE.Matrix4,point:THREE.Vector3|null,stringRestMeters:number,
  rest:THREE.Vector3=new THREE.Vector3()):THREE.Vector3{
  const z=new THREE.Vector3().setFromMatrixColumn(world,2).normalize();
  if(!point)return z;
  const grip=rest.clone().applyMatrix4(world);
  const back=grip.clone().sub(point);
  return back.dot(z)>stringRestMeters*.3?back.normalize():z;
}
/** Angle of the twist part of `q` about `axis` (swing-twist split). */
export function twistAngle(q:THREE.Quaternion,axis:THREE.Vector3):number{
  const a=axis.clone().normalize();
  const along=q.x*a.x+q.y*a.y+q.z*a.z;
  return 2*Math.atan2(along,q.w);
}
