import * as THREE from "three";
import type {AnatomicalGraphV1,SampledJointV1} from "@trilok/character-core";
import type {AnatomicalMotion,JointFrame} from "../characters/geometry/AnatomicalFK";
import type {StudioHumanModel} from "./StudioHumanModel";
import {HAND_CONTACT_PROFILES,fitHandleCenter} from "./StudioWeaponGrip";

/**
 * Melee props that any melee clip can hold (C6.6 batch 2). Each prop says
 * where it is held; one grip rule places it in whatever clip plays:
 *
 * - Every prop is built in its HANDLE frame: origin at the main grip (the
 *   centre of the main fist), +Y along the handle toward the head or blade,
 *   -X toward the leading edge (blade edge, axe bit, hammer face), +Z the
 *   flat of the blade. That is the hand frame of the C5 sword grip: the
 *   handle crosses the closed fingers from little finger to index (+Y), and
 *   the knuckles lead (-X), so a fist holds every prop the same way.
 * - Held by the grip solver (StudioMeleePropPreview): the handle follows the
 *   main fist at the angle the clip's source held its weapon, the other fist
 *   is solved onto a two-handed handle, and the fingers close to its size.
 */
export type MeleePropId="sword"|"greatsword"|"hand-axe"|"battle-axe"|"mace"|"war-hammer";
export const MELEE_PROP_IDS:readonly MeleePropId[]=
  ["sword","greatsword","hand-axe","battle-axe","mace","war-hammer"];
export const MELEE_PROP_LABELS:Readonly<Record<MeleePropId,string>>={
  sword:"Sword",greatsword:"Greatsword","hand-axe":"Hand axe","battle-axe":"Battle axe",
  mace:"Mace","war-hammer":"War hammer"};

export interface MeleePropSpec {
  readonly id:MeleePropId;
  readonly twoHanded:boolean;
  /** Handle (grip) span along +Y, metres: the main fist sits at 0, the
   * other fist anywhere in [lowest, 0] on a two-handed prop. */
  readonly handle:readonly [number,number];
  readonly handleRadius:number;
}
export const MELEE_PROPS:Readonly<Record<MeleePropId,MeleePropSpec>>=Object.freeze({
  sword:{id:"sword",twoHanded:false,handle:[-.05,.05],handleRadius:.016},
  greatsword:{id:"greatsword",twoHanded:true,handle:[-.24,.05],handleRadius:.017},
  "hand-axe":{id:"hand-axe",twoHanded:false,handle:[-.10,.06],handleRadius:.017},
  "battle-axe":{id:"battle-axe",twoHanded:true,handle:[-.62,.06],handleRadius:.02},
  mace:{id:"mace",twoHanded:false,handle:[-.10,.06],handleRadius:.017},
  "war-hammer":{id:"war-hammer",twoHanded:true,handle:[-.62,.06],handleRadius:.02},
});

const steel=()=>new THREE.MeshStandardMaterial({color:0xaab2bb,metalness:.85,roughness:.32});
const dark=()=>new THREE.MeshStandardMaterial({color:0x2b2d31,metalness:.6,roughness:.5});
const brass=()=>new THREE.MeshStandardMaterial({color:0xb8913a,metalness:.8,roughness:.35});
const wood=()=>new THREE.MeshStandardMaterial({color:0x6b4a2f,metalness:0,roughness:.8});
const leather=()=>new THREE.MeshStandardMaterial({color:0x3a2518,metalness:0,roughness:.9});

function part(geometry:THREE.BufferGeometry,material:THREE.Material,
  y:number,options:{x?:number;z?:number;rotZ?:number;rotX?:number}={}):THREE.Mesh{
  const mesh=new THREE.Mesh(geometry,material);
  mesh.position.set(options.x??0,y,options.z??0);
  if(options.rotZ)mesh.rotation.z=options.rotZ;
  if(options.rotX)mesh.rotation.x=options.rotX;
  mesh.castShadow=true;
  return mesh;
}
/** A handle (cylinder) from y0 to y1. */
const shaft=(y0:number,y1:number,r:number,m:THREE.Material)=>
  part(new THREE.CylinderGeometry(r,r,y1-y0,14),m,(y0+y1)/2);
/** A double-edged blade from y0 (guard) to y1 (tip): width along X. */
function blade(y0:number,y1:number,width:number,thickness:number):THREE.Group{
  const g=new THREE.Group();
  const tip=Math.min(.12,(y1-y0)*.14);
  g.add(part(new THREE.BoxGeometry(width,y1-y0-tip,thickness),steel(),(y0+y1-tip)/2));
  const point=new THREE.ConeGeometry(width/Math.SQRT2,tip,4);
  point.rotateY(Math.PI/4);point.scale(1,1,thickness/width);
  g.add(part(point,steel(),y1-tip/2));
  // Fuller: a darker groove down the middle of the flat.
  g.add(part(new THREE.BoxGeometry(width*.18,(y1-y0)*.62,thickness*1.05),dark(),y0+(y1-y0)*.35));
  return g;
}
/** An axe bit on the leading (-X) side of a haft at height y. */
function axeBit(y:number,reach:number,height:number,thickness:number,beard:number):THREE.Group{
  const g=new THREE.Group();
  const shape=new THREE.Shape();
  // Profile in the X-Y plane (X negative = forward edge).
  shape.moveTo(.01,height*.28);
  shape.lineTo(-reach*.55,height*.32);
  shape.quadraticCurveTo(-reach*1.05,height*.62,-reach,height*.5);
  shape.lineTo(-reach,-height*.5-beard);
  shape.quadraticCurveTo(-reach*.7,-height*.52-beard,-reach*.5,-height*.22);
  shape.lineTo(.01,-height*.22);
  shape.closePath();
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:true,
    bevelThickness:thickness*.35,bevelSize:thickness*.35,bevelSegments:1,steps:1});
  geometry.translate(0,0,-thickness/2);
  g.add(part(geometry,steel(),y));
  // Socket around the haft.
  g.add(part(new THREE.BoxGeometry(.05,height*.55,thickness*2.4),dark(),y));
  return g;
}

/** The prop's mesh in its handle frame (see the module comment). */
export function createMeleePropMesh(id:MeleePropId):THREE.Group{
  const g=new THREE.Group();
  g.name="melee-prop-"+id;
  const spec=MELEE_PROPS[id];
  const [lo,hi]=spec.handle;
  switch(id){
    case "sword":
      g.add(shaft(lo,hi,spec.handleRadius,leather()));
      g.add(part(new THREE.SphereGeometry(.024,14,10),brass(),lo-.016));
      g.add(part(new THREE.BoxGeometry(.18,.022,.03),brass(),hi+.011));
      g.add(blade(hi+.022,hi+.80,.048,.008));
      break;
    case "greatsword":
      g.add(shaft(lo,hi,spec.handleRadius,leather()));
      g.add(part(new THREE.SphereGeometry(.03,14,10),brass(),lo-.02));
      g.add(part(new THREE.BoxGeometry(.28,.026,.036),brass(),hi+.013));
      g.add(blade(hi+.026,hi+1.12,.058,.01));
      break;
    case "hand-axe":
      g.add(shaft(lo,.30,spec.handleRadius,wood()));
      g.add(axeBit(.25,.11,.10,.012,.03));
      break;
    case "battle-axe":
      g.add(shaft(lo,.46,spec.handleRadius,wood()));
      g.add(part(new THREE.CylinderGeometry(.024,.024,.12,14),leather(),-.03));
      g.add(axeBit(.37,.17,.18,.014,.06));
      // A smaller back bit.
      {const back=axeBit(.37,.07,.09,.012,0);back.rotation.y=Math.PI;g.add(back);}
      g.add(part(new THREE.ConeGeometry(.018,.07,10),steel(),.49));
      break;
    case "mace":
      g.add(shaft(lo,.30,spec.handleRadius,wood()));
      g.add(part(new THREE.SphereGeometry(.05,16,12),dark(),.33));
      for(let i=0;i<6;i++){
        const a=i/6*Math.PI*2;
        g.add(part(new THREE.BoxGeometry(.012,.11,.05),steel(),.33,
          {x:Math.cos(a)*.045,z:Math.sin(a)*.045,rotX:0,rotZ:0}));
        g.children[g.children.length-1]!.rotation.y=-a;
      }
      g.add(part(new THREE.ConeGeometry(.016,.05,8),steel(),.405));
      break;
    case "war-hammer":
      g.add(shaft(lo,.40,spec.handleRadius,wood()));
      g.add(part(new THREE.CylinderGeometry(.024,.024,.12,14),leather(),-.03));
      // Hammer face forward (-X), spike behind (+X).
      g.add(part(new THREE.BoxGeometry(.13,.08,.08),dark(),.40,{x:-.045}));
      g.add(part(new THREE.BoxGeometry(.03,.09,.09),steel(),.40,{x:-.13}));
      {const spike=new THREE.ConeGeometry(.028,.13,8);spike.rotateZ(-Math.PI/2);
        g.add(part(spike,steel(),.40,{x:.065}));}
      g.add(part(new THREE.ConeGeometry(.02,.08,10),steel(),.48));
      break;
  }
  return g;
}

type Hand="right"|"left";
function joint(model:StudioHumanModel,role:string,hand:Hand):THREE.Bone{
  const j=model.human.spike.graph.joints.find(x=>x.role===role&&
    (role.startsWith("finger_")?x.id.includes("arm["+hand+",0]"):true));
  const bone=j&&model.human.spike.bones.get(j.id);
  if(!bone)throw new Error("Missing "+role+" ("+hand+") for the melee grip");
  return bone;
}
const at=(bone:THREE.Bone)=>bone.getWorldPosition(new THREE.Vector3());

/** A hand's grip frame (the C5 sword handle frame) in its palm bone's local
 * space, measured once: knuckles are rigid on the palm, so the frame holds
 * in any clip whatever the fingers do. */
function handGripFrame(model:StudioHumanModel,hand:Hand,radius:number):
  {palm:THREE.Bone;local:THREE.Matrix4}{
  model.human.spike.character.root.updateWorldMatrix(true,true);
  const wrist=at(joint(model,"wrist_"+hand,hand));
  const palmBone=joint(model,"palm_"+hand,hand);
  const palm=at(palmBone);
  const middle=at(joint(model,"finger_middle_0",hand));
  const index=at(joint(model,"finger_index_0",hand));
  const little=at(joint(model,"finger_little_0",hand));
  const forward=middle.clone().sub(wrist).normalize();
  const across=index.clone().sub(little);
  across.addScaledVector(forward,-across.dot(forward)).normalize();
  const x=forward.clone().negate(),y=across,z=x.clone().cross(y).normalize();
  const width=index.distanceTo(little);
  if(!(width>.012&&width<.2))throw new Error("Unsupported hand for the melee grip");
  const initial=palm.clone().addScaledVector(forward,.012).addScaledVector(z,.006);
  const center=fitHandleCenter(model,hand,initial,x,y,z,radius,THREE.MathUtils.clamp(width*1.45,.06,.14));
  const world=new THREE.Matrix4().makeBasis(x,y,z).setPosition(center);
  return {palm:palmBone,local:palmBone.matrixWorld.clone().invert().multiply(world)};
}

/**
 * How the clip's source held its weapon, measured by the baker from its
 * two-handed clips (Mixamo packs): the handle direction from the left fist
 * toward the right, in each wrist's local frame, and how often the right
 * fist was the upper one (toward the blade).
 */
export interface MeleeSourceGrip {
  readonly handleLeftToRightInWrist:{readonly right:readonly [number,number,number];
    readonly left:readonly [number,number,number]};
  readonly rightHandUpperShare:number;
}

/** Off-hand reach: full at or under NEAR from its handle slot, none from FAR. */
const OFF_HAND_NEAR_METERS=.22,OFF_HAND_FAR_METERS=.40;
/** Room for one fist on the handle (two fists never overlap). */
const FIST_WIDTH_METERS=.09;
/** A handle this far below the main fist still counts as a slot. */
const SLOT_END_MARGIN_METERS=.03;
/** Off-hand wrist turn to wrap the handle (beyond this it lets go). */
const MAX_OFF_WRIST_TURN=THREE.MathUtils.degToRad(70);

interface HandBones {
  readonly shoulder:THREE.Bone;readonly elbow:THREE.Bone;readonly wrist:THREE.Bone;
  readonly grip:{palm:THREE.Bone;local:THREE.Matrix4};
}
const worldQ=(o:THREE.Object3D)=>o.getWorldQuaternion(new THREE.Quaternion());
const worldP=(o:THREE.Object3D)=>o.getWorldPosition(new THREE.Vector3());

/**
 * Grip solver: one melee prop held by a fist (or two), solved every frame
 * after the clip pose (C6.6 batch 3):
 * 1. The handle follows the main fist at the angle the clip's source held
 *    its weapon (measured by the baker; the anatomical fist line for clips
 *    without a measurement), with the knuckles leading the edge.
 * 2. A two-handed prop: when the other fist is within reach of a free slot
 *    on the handle (below the main fist, or above it with the main fist
 *    moved down), a two-bone arm solve puts that fist on the handle and its
 *    wrist turns to wrap it; it fades in and out with distance.
 * 3. The fingers close to the handle's thickness (meleeFingerPose).
 * Closed-form: no iteration, a few dozen vector operations a frame.
 */
export class StudioMeleePropPreview {
  readonly object:THREE.Group;
  readonly spec:MeleePropSpec;
  private readonly main:HandBones;
  private readonly other:HandBones;
  /** Set per clip: how the clip's source held its weapon. */
  sourceGrip:MeleeSourceGrip|undefined;
  /** Last solve: 0 = main hand alone, 1 = both fists on the handle. */
  twoHandShare=0;
  /** Last solve: off fist distance from its slot before the arm solve (m). */
  offHandGapMeters=0;
  constructor(private readonly model:StudioHumanModel,id:MeleePropId,readonly hand:Hand){
    this.spec=MELEE_PROPS[id];
    const bones=(side:Hand):HandBones=>({
      shoulder:joint(model,"shoulder_"+side,side),elbow:joint(model,"elbow_"+side,side),
      wrist:joint(model,"wrist_"+side,side),grip:handGripFrame(model,side,this.spec.handleRadius)});
    this.main=bones(hand);
    this.other=bones(hand==="right"?"left":"right");
    this.object=createMeleePropMesh(id);
    this.object.matrixAutoUpdate=false;
    this.update();
  }
  private fist(h:HandBones):{centre:THREE.Vector3;frame:THREE.Quaternion}{
    const m=h.grip.palm.matrixWorld.clone().multiply(h.grip.local);
    const centre=new THREE.Vector3(),frame=new THREE.Quaternion(),scale=new THREE.Vector3();
    m.decompose(centre,frame,scale);
    return {centre,frame};
  }
  /** Handle direction toward the head for a fist, world. */
  private handleAxis(h:HandBones,side:Hand,fistFrame:THREE.Quaternion):THREE.Vector3{
    const grip=this.sourceGrip;
    if(!grip)return new THREE.Vector3(0,1,0).applyQuaternion(fistFrame);
    const local=grip.handleLeftToRightInWrist[side];
    const towardHead=grip.rightHandUpperShare>=.5?1:-1;
    return new THREE.Vector3(...local).multiplyScalar(towardHead).normalize()
      .applyQuaternion(worldQ(h.wrist));
  }
  /** The prop's world frame from the current pose: main fist at the grip,
   * moved down the handle when the other fist holds the top slot. */
  private placement():{origin:THREE.Vector3;rotation:THREE.Quaternion;axis:THREE.Vector3;
    slot?:THREE.Vector3}{
    this.model.human.spike.character.root.updateWorldMatrix(true,true);
    const main=this.fist(this.main);
    const axis=this.handleAxis(this.main,this.hand,main.frame);
    // Knuckles lead: the edge (-X) is the fist's forward, square to the handle.
    const lead=new THREE.Vector3(-1,0,0).applyQuaternion(main.frame);
    lead.addScaledVector(axis,-lead.dot(axis));
    if(lead.lengthSq()<1e-8)lead.set(1,0,0).addScaledVector(axis,-axis.x);
    const x=lead.normalize().negate(),z=x.clone().cross(axis).normalize();
    const rotation=new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(x,axis,z));
    if(!this.spec.twoHanded)return {origin:main.centre,rotation,axis};
    const other=this.fist(this.other).centre;
    const lo=this.spec.handle[0]+SLOT_END_MARGIN_METERS;
    const t=other.clone().sub(main.centre).dot(axis);
    if(t<=0){
      // Other fist below: its slot is between the main fist and the end.
      const along=THREE.MathUtils.clamp(t,lo,-FIST_WIDTH_METERS);
      return {origin:main.centre,rotation,axis,slot:main.centre.clone().addScaledVector(axis,along)};
    }
    // Other fist above: it takes the top slot and the main fist slides down.
    const mainAt=THREE.MathUtils.clamp(-t,lo,-FIST_WIDTH_METERS);
    const origin=main.centre.clone().addScaledVector(axis,-mainAt);
    return {origin,rotation,axis,slot:origin.clone()};
  }
  /**
   * Off-hand arm solve for a two-handed prop. Takes the samples just applied
   * (FK posed), returns them with the off shoulder, elbow and wrist changed
   * so its fist sits on the handle, or undefined when there is nothing to do.
   */
  solve(samples:readonly SampledJointV1[],frames:ReadonlyMap<string,JointFrame>):
    readonly SampledJointV1[]|undefined{
    this.twoHandShare=0;this.offHandGapMeters=0;
    if(!this.spec.twoHanded)return undefined;
    const place=this.placement();
    if(!place.slot)return undefined;
    const off=this.other,offSide:Hand=this.hand==="right"?"left":"right";
    const fist=this.fist(off);
    const gap=fist.centre.distanceTo(place.slot);
    this.offHandGapMeters=gap;
    const w=THREE.MathUtils.smoothstep(OFF_HAND_FAR_METERS-gap,0,OFF_HAND_FAR_METERS-OFF_HAND_NEAR_METERS);
    if(w<=0)return undefined;
    // Wrist: turn the off fist's handle line onto the prop's (either way
    // round: a fist holds a handle both ways).
    let u=this.handleAxis(off,offSide,fist.frame);
    if(u.dot(place.axis)<0)u=u.negate();
    if(u.angleTo(place.axis)>MAX_OFF_WRIST_TURN)return undefined;
    const align=new THREE.Quaternion().setFromUnitVectors(u,place.axis);
    const S=worldP(off.shoulder),E=worldP(off.elbow),W=worldP(off.wrist);
    const offset=fist.centre.clone().sub(W).applyQuaternion(align);
    const target=place.slot.clone().sub(offset);
    // Two-bone arm: keep the elbow's bend plane, solve its angle.
    const l1=E.distanceTo(S),l2=W.distanceTo(E);
    const toTarget=target.clone().sub(S);
    const reach=THREE.MathUtils.clamp(toTarget.length(),Math.abs(l1-l2)+1e-3,l1+l2-1e-3);
    const dir=toTarget.normalize();
    const pole=E.clone().sub(S);pole.addScaledVector(dir,-pole.dot(dir));
    if(pole.lengthSq()<1e-8)return undefined;
    pole.normalize();
    const cosA=THREE.MathUtils.clamp((l1*l1+reach*reach-l2*l2)/(2*l1*reach),-1,1);
    const elbowAt=S.clone().addScaledVector(dir,l1*cosA).addScaledVector(pole,l1*Math.sqrt(1-cosA*cosA));
    const wristAt=S.clone().addScaledVector(dir,reach);
    const Qs=worldQ(off.shoulder),Qe=worldQ(off.elbow),Qw=worldQ(off.wrist);
    const r1=new THREE.Quaternion().setFromUnitVectors(E.clone().sub(S).normalize(),
      elbowAt.clone().sub(S).normalize());
    const forearm=W.clone().sub(E).applyQuaternion(r1).normalize();
    const r2=new THREE.Quaternion().setFromUnitVectors(forearm,wristAt.clone().sub(elbowAt).normalize());
    const Qs2=Qs.clone().slerp(r1.clone().multiply(Qs),w);
    const Qe2=Qe.clone().slerp(r2.clone().multiply(r1).multiply(Qe),w);
    const Qw2=Qw.clone().slerp(align.clone().multiply(Qw),w);
    if(off.elbow.parent!==off.shoulder||off.wrist.parent!==off.elbow||!off.shoulder.parent)
      return undefined;
    const local=(parent:THREE.Quaternion,world:THREE.Quaternion)=>parent.clone().invert().multiply(world);
    const updates=new Map<string,THREE.Quaternion>([
      [this.jointId(off.shoulder),local(worldQ(off.shoulder.parent),Qs2)],
      [this.jointId(off.elbow),local(Qs2,Qe2)],
      [this.jointId(off.wrist),local(Qe2,Qw2)]]);
    const out=samples.map(sample=>{
      const next=updates.get(sample.jointId);
      if(!next)return sample;
      const frame=frames.get(sample.jointId);
      if(!frame)return sample;
      const delta=frame.rest.clone().invert().multiply(next).normalize();
      updates.delete(sample.jointId);
      return {...sample,rotation:[delta.x,delta.y,delta.z,delta.w] as const};
    });
    for(const [jointId,next] of updates){
      const frame=frames.get(jointId);
      if(!frame)continue;
      const delta=frame.rest.clone().invert().multiply(next).normalize();
      out.push({jointId,rotation:[delta.x,delta.y,delta.z,delta.w]});
    }
    this.twoHandShare=w;
    return out;
  }
  private jointId(bone:THREE.Bone):string{
    for(const [id,b] of this.model.human.spike.bones)if(b===bone)return id;
    throw new Error("Unmapped melee grip bone");
  }
  /** After the solve: off fist distance from its slot (m), when it holds. */
  offHandResidualMeters=0;
  update():void{
    const place=this.placement();
    this.offHandResidualMeters=place.slot&&this.twoHandShare>.99?
      this.fist(this.other).centre.distanceTo(place.slot):0;
    this.object.matrix.compose(place.origin,place.rotation,new THREE.Vector3(1,1,1));
    this.object.matrixWorldNeedsUpdate=true;
  }
  dispose():void{
    this.object.removeFromParent();
    this.object.traverse(o=>{
      if(o instanceof THREE.Mesh){
        o.geometry.dispose();
        for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose();
      }
    });
  }
}

/** The C5 sword-handle fist is tuned for a hilt of this radius. */
const PROFILE_HANDLE_RADIUS=.014;
/** Half a finger's thickness: the wrap circle's radius is handle + this. */
const FINGER_HALF_THICKNESS=.008;
/**
 * Fingers closed around a handle of `radius`: the C5 sword-handle fist,
 * each bend scaled by how much tighter or looser the circle is (a thick
 * haft opens the fist, a thin grip closes it), within each joint's limits.
 * Rest-delta samples, as clips carry them.
 */
export function meleeFingerPose(graph:AnatomicalGraphV1,frames:ReadonlyMap<string,JointFrame>,
  hand:Hand,radius:number):SampledJointV1[]{
  const profile=HAND_CONTACT_PROFILES["sword-handle"];
  const k=THREE.MathUtils.clamp((PROFILE_HANDLE_RADIUS+FINGER_HALF_THICKNESS)/
    (radius+FINGER_HALF_THICKNESS),.7,1.15);
  const motions=new Map<string,[AnatomicalMotion,number][]>();
  const add=(digit:string,index:number,motion:AnatomicalMotion,radians:number)=>{
    const j=graph.joints.find(x=>x.role==="finger_"+digit+"_"+index&&x.id.includes("arm["+hand+",0]"));
    if(!j)return;
    const list=motions.get(j.id)??[];
    list.push([motion,radians]);
    motions.set(j.id,list);
  };
  for(const digit of ["index","middle","ring","little"] as const)
    profile.digits[digit].forEach((angle,i)=>add(digit,i,"flexion",angle*k));
  add("thumb",0,"opposition",profile.thumb[0]);
  add("thumb",0,"flexion",profile.thumb[1]*k);
  add("thumb",1,"flexion",profile.thumb[2]*k);
  const out:SampledJointV1[]=[];
  for(const [jointId,list] of motions){
    const frame=frames.get(jointId);
    if(!frame)continue;
    const q=new THREE.Quaternion();
    for(const motion of ["flexion","abduction","opposition","rotation"] as const){
      const found=list.find(([m])=>m===motion);
      const freedom=frame.freedoms.get(motion);
      if(!found||!freedom)continue;
      q.multiply(new THREE.Quaternion().setFromAxisAngle(freedom.axis,
        THREE.MathUtils.clamp(found[1],freedom.min,freedom.max)));
    }
    out.push({jointId,rotation:[q.x,q.y,q.z,q.w]});
  }
  return out;
}
