import * as THREE from "three";
import type {JointFrame} from "../characters/geometry/AnatomicalFK";
import type {StudioHumanModel} from "./StudioHumanModel";
import {drawingFingerContactWorld,type BowReferenceV1,type StudioBowPreview} from "./StudioArchery";
import {StudioWeaponClearance,type ClearanceSegment} from "./StudioWeaponClearance";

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
const ON_STRING_MAX_ANGLE=THREE.MathUtils.degToRad(60);
/** At full draw the arrow tip sits at least this far in front of the grip. */
const ARROW_PAST_REST_METERS=.05;
/** Longest believable draw, in bow limb lengths (about 1.3 m on the default
 * bow): beyond it the hands are apart, not drawing. */
const MAX_DRAW_LIMB_LENGTHS=2;
/** A carried bow may touch this much before it is turned toward the travel. */
const CARRY_TOLERANCE_METERS=.01;
/** Most the forearms roll to cant the bow (pronation/supination reserve). */
const MAX_CANT_TWIST=THREE.MathUtils.degToRad(50);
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
  cant:number|null,forearm:THREE.Vector3):BowAim{
  const origin=new THREE.Vector3(),hand=new THREE.Quaternion(),scale=new THREE.Vector3();
  handFitted.decompose(origin,hand,scale);
  const along=forearm.clone().normalize();
  const handY=new THREE.Vector3(0,1,0).applyQuaternion(hand);
  const toBow=origin.clone().sub(draw);
  const distance=toBow.length();
  const restX=d.arrowRest.lateralOffsetMeters;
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
    // The arrow sits restX to the side of the grip: the nock lies on the
    // line (restX, 0, -draw) in bow coordinates. A few passes converge.
    for(let i=0;i<6;i++){
      z=toBow.clone().addScaledVector(x,restX).normalize();
      ({x,y}=basis(z));
    }
  }
  const world=new THREE.Matrix4().makeBasis(x,y,z).setPosition(origin);
  let nockLocal:THREE.Vector3|null=null,drawMeters=0;
  if(drawn){
    const pull=toBow.clone().addScaledVector(x,restX).dot(z);
    const pulled=Math.max(pull,d.stringRestMeters);
    drawMeters=pulled-d.stringRestMeters;
    nockLocal=new THREE.Vector3(restX,0,-pulled);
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
  constructor(private readonly model:StudioHumanModel,private readonly bow:StudioBowPreview,
    frames:ReadonlyMap<string,JointFrame>){
    const hand=bow.descriptor.hand;
    this.drawHand=hand==="left"?"right":"left";
    this.clearance=new StudioWeaponClearance(model,hand,frames);
  }
  get stats(){return this.clearance.stats;}
  /** Last frame, for review metrics. */
  last:{drawn:boolean;drawMeters:number;fingersMeters:number;fingersAngleDegrees:number;
    cantDegrees:number;released:boolean}|null=null;
  /** A seek or clip change: the next frame may snap instead of easing. */
  reset():void{this.warm=false;this.clearance.reset();}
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
    return aimBow(this.bow.handFittedWorld(),
      drawingFingerContactWorld(this.model,this.drawHand),this.bow.descriptor,cant,
      this.joint("wrist").sub(this.joint("elbow")));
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
    let world=this.bow.handFittedWorld();
    // Still into the floor or the body (a slide, a fall): turn the bow about
    // the grip toward lying along the body's travel, only as far as needed.
    if(this.clearance.worstPenetration(segmentsOf(world))>CARRY_TOLERANCE_METERS){
      const origin=new THREE.Vector3(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3();
      world.decompose(origin,rotation,scale);
      const limbs=new THREE.Vector3(0,1,0).applyQuaternion(rotation);
      const travel=new THREE.Vector3(0,0,limbs.z<0?-1:1);
      const full=new THREE.Quaternion().setFromUnitVectors(limbs,travel);
      // Also try the string on the other side of the limbs (a roll about
      // the limb axis), so it doesn't cut through the body.
      let best=world,bestPenetration=Infinity;
      search:for(let i=1;i<=10;i++){
        for(const flip of [0,Math.PI/2,-Math.PI/2,Math.PI]){
          const q=new THREE.Quaternion().slerp(full,i/10).multiply(rotation)
            .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),flip));
          const candidate=new THREE.Matrix4().compose(origin,q,new THREE.Vector3(1,1,1));
          const penetration=this.clearance.worstPenetration(segmentsOf(candidate));
          if(penetration<bestPenetration-1e-4){best=candidate;bestPenetration=penetration;}
          if(penetration<=CARRY_TOLERANCE_METERS)break search;
        }
      }
      world=best;
    }
    this.bow.setLive(world,null,false);
    this.last={drawn:false,drawMeters:0,fingersMeters:0,fingersAngleDegrees:0,cantDegrees:0,released:false};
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
  kevin(o:{world:()=>THREE.Matrix4;draw:()=>THREE.Vector3|null;tilt:BowTiltStyle;
    released:boolean;onBack:boolean;floorY?:number|null}):void{
    this.clearance.floorY=o.floorY??null;
    if(o.onBack){
      this.bow.setLive(o.world(),null,false);
      this.last={drawn:false,drawMeters:0,fingersMeters:0,fingersAngleDegrees:0,cantDegrees:0,released:o.released};
      return;
    }
    const d=this.bow.descriptor;
    const sign=d.hand==="left"?1:-1;
    // Tilt is a body adjustment, as an archer cants: the bow forearm rolls
    // about its long axis (the bow arm points along the arrow), so the hand
    // carries the bow and keeps its grip; the draw hand stays at the anchor
    // (rolling its forearm too moved the fingers off the arrow line); the
    // head leans a third of the way to stay over the arrow.
    let cantApplied=0;
    if(o.tilt!=="animated"&&o.draw()){
      const target=o.tilt==="traditional"?sign*TRADITIONAL_CANT_RADIANS:0;
      for(let i=0;i<3;i++){
        const delta=THREE.MathUtils.clamp(target-bowRoll(o.world()),
          -MAX_CANT_TWIST-cantApplied,MAX_CANT_TWIST-cantApplied);
        if(Math.abs(delta)<1e-3)break;
        this.twistForearm(d.hand,delta);
        cantApplied+=delta;
      }
      if(cantApplied!==0){
        const arrow=new THREE.Vector3().setFromMatrixColumn(o.world(),2).normalize();
        this.turn(this.bone("head"),arrow,cantApplied*HEAD_SHARE_OF_CANT);
      }
    }
    const tilted=():THREE.Matrix4=>o.world();
    const nockOf=(world:THREE.Matrix4):THREE.Vector3|null=>{
      const point=o.released?null:o.draw();
      if(!point)return null;
      const local=point.clone().applyMatrix4(world.clone().invert());
      const lateral=Math.hypot(local.x-d.arrowRest.lateralOffsetMeters,local.y);
      return local.z< -d.stringRestMeters*.3&&lateral<.15?local:null;
    };
    const segments=():ClearanceSegment[]=>{
      const world=tilted();
      const at=(v:THREE.Vector3)=>v.clone().applyMatrix4(world);
      const grip=at(new THREE.Vector3());
      const [upper,lower]=this.bow.stringTipsLocal.map(at);
      const nock=at(nockOf(world)??this.bow.braceNockLocal);
      const ignore=["head","neck","forearm-"+this.drawHand,"upper-arm-"+this.drawHand];
      return [{p:grip,q:upper!,radius:d.handleRadiusMeters},{p:grip,q:lower!,radius:d.handleRadiusMeters},
        {p:upper!,q:nock,radius:.002,ignore},{p:lower!,q:nock,radius:.002,ignore}];
    };
    this.clearance.apply(segments);
    const world=tilted();
    const nock=nockOf(world);
    this.bow.setLive(world,nock,nock!==null);
    const draw=o.draw();
    this.last={drawn:nock!==null,drawMeters:nock?-nock.z-d.stringRestMeters:0,
      fingersMeters:draw?draw.distanceTo(new THREE.Vector3().setFromMatrixPosition(world)):0,
      fingersAngleDegrees:0,cantDegrees:THREE.MathUtils.radToDeg(bowRoll(world)),released:o.released};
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
