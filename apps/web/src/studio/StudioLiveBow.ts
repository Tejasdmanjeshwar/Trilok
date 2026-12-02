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
  private joint(role:string):THREE.Vector3{
    const {graph,bones}=this.model.human.spike;
    const side=this.bow.descriptor.hand;
    const id=graph.joints.find(j=>j.role===role+"_"+side&&j.id.includes("arm["+side+",0]"))?.id;
    const bone=id?bones.get(id):undefined;
    if(!bone)throw new Error("Missing bow arm joint "+role);
    return bone.getWorldPosition(new THREE.Vector3());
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
  carry():void{
    const d=this.bow.descriptor;
    const segments=():ClearanceSegment[]=>{
      const world=this.bow.handFittedWorld();
      const at=(v:THREE.Vector3)=>v.clone().applyMatrix4(world);
      const grip=at(new THREE.Vector3());
      const [upper,lower]=this.bow.stringTipsLocal.map(at);
      return [{p:grip,q:upper!,radius:d.handleRadiusMeters},{p:grip,q:lower!,radius:d.handleRadiusMeters},
        {p:upper!,q:lower!,radius:.002,ignore:["forearm-"+this.drawHand]}];
    };
    this.clearance.apply(segments);
    this.bow.setLive(this.bow.handFittedWorld(),null,false);
    this.last={drawn:false,drawMeters:0,fingersMeters:0,fingersAngleDegrees:0,cantDegrees:0,released:false};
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
