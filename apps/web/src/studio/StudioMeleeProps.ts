import {registerProp,bladeChain,capsule,type Capsule} from "./PropCollisionShapes";
import * as THREE from "three";
import type {SampledJointV1} from "@trilok/character-core";
import type {JointFrame} from "../characters/geometry/AnatomicalFK";
import type {StudioHumanModel} from "./StudioHumanModel";
import {fitMeleeHandSocket,type MeleeHandSocket} from "./StudioMeleeGrip";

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
 * - Held by the grip solver (StudioMeleePropPreview, C6.6 batch 3b): each
 *   hand has a socket fitted to the handle's thickness (StudioMeleeGrip);
 *   the prop rides the main hand's socket, and on a two-handed prop the
 *   other arm is solved every frame so its socket sits on the handle.
 */
export type MeleePropId="sword"|"greatsword"|"hand-axe"|"battle-axe"|"mace"|"war-hammer"|"gada";
export const MELEE_PROP_IDS:readonly MeleePropId[]=
  ["sword","greatsword","hand-axe","battle-axe","mace","war-hammer","gada"];
export const MELEE_PROP_LABELS:Readonly<Record<MeleePropId,string>>={
  sword:"Sword",greatsword:"Greatsword","hand-axe":"Hand axe","battle-axe":"Battle axe",
  mace:"Mace","war-hammer":"War hammer",gada:"Gada"};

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
  // Indian gada: a heavy two-handed mace, about 1.2 m overall.
  gada:{id:"gada",twoHanded:true,handle:[-.40,.06],handleRadius:.019},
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
function blade(parts:Capsule[],y0:number,y1:number,width:number,thickness:number):THREE.Group{
  const g=new THREE.Group();
  const bladeSteel=steel();
  const tip=Math.min(.12,(y1-y0)*.14);
  parts.push(...bladeChain(y0,y1,width,tip));
  g.add(part(new THREE.BoxGeometry(width,y1-y0-tip,thickness),bladeSteel,(y0+y1-tip)/2));
  const point=new THREE.ConeGeometry(width/Math.SQRT2,tip,4);
  point.rotateY(Math.PI/4);point.scale(1,1,thickness/width);
  g.add(part(point,bladeSteel,y1-tip/2));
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

/** A fluted (ribbed) sphere: the gada's head. */
function flutedHead(radius:number,ribs:number,depth:number):THREE.BufferGeometry{
  const g=new THREE.SphereGeometry(radius,ribs*6,24);
  const p=g.getAttribute("position") as THREE.BufferAttribute;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const around=Math.hypot(x,z)/radius;
    const k=1+depth*Math.cos(ribs*Math.atan2(z,x))*around;
    p.setXYZ(i,x*k,y,z*k);
  }
  g.computeVertexNormals();
  return g;
}

/** The prop's mesh in its handle frame (see the module comment). */
export function createMeleePropMesh(id:MeleePropId):THREE.Group{
  const g=new THREE.Group();
  // Share finishes within one rigid prop only, so the Lab can batch them.
  let trimMaterial:THREE.MeshStandardMaterial|undefined,steelMaterial:THREE.MeshStandardMaterial|undefined;
  const trim=()=>trimMaterial??=brass();
  const metal=()=>steelMaterial??=steel();
  g.name="melee-prop-"+id;
  const spec=MELEE_PROPS[id];
  const [lo,hi]=spec.handle;
  const parts:Capsule[]=[];
  const haft=(end:number)=>{
    g.add(shaft(lo,end,spec.handleRadius,wood()));
    parts.push(capsule("haft",spec.handleRadius,0,lo,0,end));
  };
  const bit=(y:number,reach:number,height:number,thickness:number,beard:number,back=false)=>{
    const mesh=axeBit(y,reach,height,thickness,beard),x=back?reach:-reach;
    if(back)mesh.rotation.y=Math.PI;
    g.add(mesh);
    parts.push(capsule("head",thickness*.85,x,y-height*.5-beard,x,y+height*.5),
      capsule("head",height*.25,0,y,x*.8,y));
  };
  switch(id){
    case "sword":
      g.add(shaft(lo,hi,spec.handleRadius,leather()));
      g.add(part(new THREE.SphereGeometry(.024,14,10),trim(),lo-.016));
      g.add(part(new THREE.BoxGeometry(.18,.022,.03),trim(),hi+.011));
      g.add(blade(parts,hi+.022,hi+.80,.048,.008));
      break;
    case "greatsword":
      g.add(shaft(lo,hi,spec.handleRadius,leather()));
      g.add(part(new THREE.SphereGeometry(.03,14,10),trim(),lo-.02));
      g.add(part(new THREE.BoxGeometry(.28,.026,.036),trim(),hi+.013));
      g.add(blade(parts,hi+.026,hi+1.12,.058,.01));
      break;
    case "hand-axe":
      haft(.30);
      bit(.25,.11,.10,.012,.03);
      break;
    case "battle-axe":
      haft(.46);
      g.add(part(new THREE.CylinderGeometry(.024,.024,.12,14),leather(),-.03));
      bit(.37,.17,.18,.014,.06);
      // A smaller back bit.
      bit(.37,.07,.09,.012,0,true);
      g.add(part(new THREE.ConeGeometry(.018,.07,10),metal(),.49));
      parts.push(capsule("head",.012,0,.46,0,.513));
      break;
    case "mace":
      haft(.30);
      {const radius=.05,y=.33;
        g.add(part(new THREE.SphereGeometry(radius,16,12),dark(),y));
        parts.push(capsule("head",radius,0,y,0,y),capsule("head",.012,0,y+radius,0,.418));}
      for(let i=0;i<6;i++){
        const a=i/6*Math.PI*2;
        g.add(part(new THREE.BoxGeometry(.012,.11,.05),metal(),.33,
          {x:Math.cos(a)*.045,z:Math.sin(a)*.045,rotX:0,rotZ:0}));
        g.children[g.children.length-1]!.rotation.y=-a;
      }
      g.add(part(new THREE.ConeGeometry(.016,.05,8),metal(),.405));
      break;
    case "gada":{
      // Shaft, wrapped grip and a round knob at the foot.
      haft(.44);
      g.add(shaft(lo,hi,spec.handleRadius,leather()));
      g.add(part(new THREE.SphereGeometry(.032,16,12),trim(),lo-.024));
      g.add(part(new THREE.TorusGeometry(.021,.005,8,20),trim(),hi+.004,{rotX:Math.PI/2}));
      // Collar rings and a flared neck under the head.
      for(const y of [.36,.40,.44])
        g.add(part(new THREE.TorusGeometry(.022,.006,8,20),trim(),y,{rotX:Math.PI/2}));
      g.add(part(new THREE.CylinderGeometry(.05,.022,.06,20),trim(),.48));
      // Fluted head with a band around its middle and a crown finial.
      const r=.11,c=.51+r*.95;
      parts.push(capsule("head",r,0,c,0,c),capsule("head",.02,0,c+r,0,c+r+.105));
      g.add(part(flutedHead(r,8,.06),trim(),c));
      g.add(part(new THREE.TorusGeometry(r*1.02,.007,8,40),dark(),c,{rotX:Math.PI/2}));
      g.add(part(new THREE.CylinderGeometry(.022,.04,.04,16),trim(),c+r*.97));
      g.add(part(new THREE.SphereGeometry(.022,12,10),trim(),c+r+.04));
      g.add(part(new THREE.ConeGeometry(.014,.07,10),trim(),c+r+.09));
      break;
    }
    case "war-hammer":{
      const y=.40,face=-.13;
      haft(y);
      parts.push(capsule("head",.045,face+.03,y,0,y),capsule("head",.02,0,y,.11,y),
        capsule("head",.015,0,y,0,.505));
      g.add(part(new THREE.CylinderGeometry(.024,.024,.12,14),leather(),-.03));
      // Hammer face forward (-X), spike behind (+X).
      g.add(part(new THREE.BoxGeometry(.13,.08,.08),dark(),.40,{x:-.045}));
      g.add(part(new THREE.BoxGeometry(.03,.09,.09),metal(),y,{x:face}));
      {const spike=new THREE.ConeGeometry(.028,.13,8);spike.rotateZ(-Math.PI/2);
        g.add(part(spike,metal(),.40,{x:.065}));}
      g.add(part(new THREE.ConeGeometry(.02,.08,10),metal(),.48));
      break;
    }
  }
  registerProp(g,id,parts);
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

/** Off-hand hold: full at or under NEAR from its slot, none from FAR (m). */
const OFF_HAND_NEAR_METERS=.20,OFF_HAND_FAR_METERS=.36;
/** Gap between two fists on one handle (m). */
const FIST_GAP_METERS=.004;
/** A wrist turn beyond this to reach the handle means the hand lets go. */
const MAX_OFF_HAND_TURN=THREE.MathUtils.degToRad(110);
/** Keep a wrist target this far inside the arm's reach (m). */
const REACH_MARGIN_METERS=.002;
/** Pronation moved from the wrist into the forearm, at most (rad). */
const MAX_FOREARM_TWIST=THREE.MathUtils.degToRad(85);

interface HandBones {
  readonly shoulder:THREE.Bone;readonly elbow:THREE.Bone;readonly wrist:THREE.Bone;
  readonly socket:MeleeHandSocket;
}
const worldQ=(o:THREE.Object3D)=>o.getWorldQuaternion(new THREE.Quaternion());
const worldP=(o:THREE.Object3D)=>o.getWorldPosition(new THREE.Vector3());
/** A socket's world frame for the current pose. */
function socketWorld(s:MeleeHandSocket):{origin:THREE.Vector3;rotation:THREE.Quaternion;axis:THREE.Vector3}{
  const origin=new THREE.Vector3(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3();
  s.palm.matrixWorld.clone().multiply(s.local).decompose(origin,rotation,scale);
  return {origin,rotation,axis:new THREE.Vector3(0,1,0).applyQuaternion(rotation)};
}

/** How the clip's source held its weapon (baker measurement, two-handed
 * packs): which fist was usually the upper one on the handle. */
export interface MeleeSourceGrip {
  readonly rightHandUpperShare:number;
}

/**
 * Grip solver, run every frame after the clip pose:
 * 1. Each hand has a socket fitted once to this prop's handle thickness
 *    (fitMeleeHandSocket): where the handle lies in the palm and how far
 *    each digit closes to touch it.
 * 2. The prop rides the main hand's socket exactly, so the handle always
 *    runs through the main fist.
 * 3. A two-handed prop: the other fist's slot is next to the main fist on
 *    the handle (below it, or above it with the main fist moved down when
 *    the source held it that way). The other hand is turned so its socket
 *    lines up with the handle (the smallest turn; pronation goes into the
 *    forearm), and a two-bone arm solve puts the socket on the slot. It eases
 *    in and out with the distance the clip leaves between the fists.
 * Closed-form per frame: no iteration.
 */
export class StudioMeleePropPreview {
  readonly object:THREE.Group;
  readonly spec:MeleePropSpec;
  private readonly main:HandBones;
  private readonly other:HandBones|undefined;
  private readonly frames:ReadonlyMap<string,JointFrame>;
  /** Set per clip: how the clip's source held its weapon. */
  sourceGrip:MeleeSourceGrip|undefined;
  /** Last solve: 0 = main hand alone, 1 = both fists on the handle. */
  twoHandShare=0;
  /** Last solve: off socket distance from its slot before the arm solve (m). */
  offHandGapMeters=0;
  /** After the solve: each hand's socket off the handle (m, degrees). */
  residual={main:{meters:0,degrees:0},off:{meters:0,degrees:0}};
  /** Draw and sheathe clips (StudioMeleeHolder): where the weapon rests on
   * the body (holder bone and the weapon's frame in it) and its scabbard or
   * strap mesh, placed there every update. */
  rest:{readonly bone:THREE.Object3D;readonly local:THREE.Matrix4;readonly mesh:THREE.Object3D;
    /** Holder pose relative to the hand's pose at the swap (prop frame). */
    readonly correction:THREE.Matrix4}|undefined;
  /** This frame: resting on the body, or in the hand with this share of the
   * holder correction (StudioMeleeHolder.holderPhase). */
  phase:{readonly body:boolean;readonly correction:number;
    /** Clearance turn about the grip while in the hand (any clip). */
    readonly turn?:THREE.Quaternion;
    /** On the body: how far the hand is on the resting handle (0..1). */
    readonly grab?:number}={body:false,correction:0};
  /** This frame the main arm was moved so its fist holds the weapon where
   * the holder shift and clearance turn put it (follow()). */
  private followed=false;
  /** Where the weapon was to be this frame when the arm followed it. */
  private followTarget:THREE.Matrix4|undefined;
  /** The weapon frame in the clip's own fist this frame, before the holder
   * shift and clearance turn (set by follow() in the hand). */
  clipFrame:THREE.Matrix4|undefined;
  constructor(private readonly model:StudioHumanModel,id:MeleePropId,readonly hand:Hand,
    frames:ReadonlyMap<string,JointFrame>,options:{readonly twoHands?:boolean}={}){
    this.spec=MELEE_PROPS[id];
    this.frames=frames;
    const bones=(side:Hand):HandBones=>({
      shoulder:joint(model,"shoulder_"+side,side),elbow:joint(model,"elbow_"+side,side),
      wrist:joint(model,"wrist_"+side,side),
      socket:fitMeleeHandSocket(model,frames,side,this.spec.handleRadius)});
    this.main=bones(hand);
    // A shield on the other arm keeps that hand off the handle.
    this.other=this.spec.twoHanded&&options.twoHands!==false?bones(hand==="right"?"left":"right"):undefined;
    this.object=createMeleePropMesh(id);
    this.object.matrixAutoUpdate=false;
    this.update();
  }
  /** Fitted finger rest deltas: the main hand, and the other hand on a
   * two-handed prop (applied by the solve, weighted by the two-hand share). */
  get mainFingers():readonly SampledJointV1[]{return this.main.socket.fingers;}
  get mainSocket():MeleeHandSocket{return this.main.socket;}
  get otherSocket():MeleeHandSocket|undefined{return this.other?.socket;}
  /** Distance along the handle between the two fists' centres. */
  fistSpacing():number{
    return (this.main.socket.widthMeters+(this.other?.socket.widthMeters??0))/2+FIST_GAP_METERS;
  }
  /** Whether the other fist goes above the main one (toward the head). */
  private otherAbove():boolean{
    const upper=this.sourceGrip?.rightHandUpperShare;
    if(upper===undefined)return false;
    return this.hand==="right"?upper<.5:upper>=.5;
  }
  /** The prop's world frame and the other fist's slot for the current pose. */
  private placement():{origin:THREE.Vector3;rotation:THREE.Quaternion;axis:THREE.Vector3;
    slot?:THREE.Vector3}{
    this.model.human.spike.character.root.updateWorldMatrix(true,true);
    const main=socketWorld(this.main.socket);
    if(!this.other)return {origin:main.origin,rotation:main.rotation,axis:main.axis};
    const d=this.fistSpacing();
    if(!this.otherAbove())
      return {origin:main.origin,rotation:main.rotation,axis:main.axis,
        slot:main.origin.clone().addScaledVector(main.axis,-d)};
    // Other fist above: it takes the top grip and the prop slides up the
    // main fist, which now holds the handle one fist lower.
    const origin=main.origin.clone().addScaledVector(main.axis,d);
    return {origin,rotation:main.rotation,axis:main.axis,slot:origin.clone()};
  }
  private jointId(bone:THREE.Bone):string{
    for(const [id,b] of this.model.human.spike.bones)if(b===bone)return id;
    throw new Error("Unmapped melee grip bone");
  }
  /**
   * Other-arm solve for a two-handed prop. Takes the samples just applied
   * (FK posed), returns them with the other arm (shoulder, elbow, wrist) and
   * fingers changed so its socket holds the handle, or undefined when the
   * prop is one-handed or the hands are too far apart.
   */
  solve(samples:readonly SampledJointV1[]):readonly SampledJointV1[]|undefined{
    this.twoHandShare=0;this.offHandGapMeters=0;
    const off=this.other;
    // The other hand takes hold of a weapon in the main fist, not while it
    // turns into or out of its holder (one hand sheathes and draws). A
    // clearance turn is held by the main fist (follow()), so it may.
    if(!off||this.phase.body||this.phase.correction>0||
      (!this.followed&&this.phase.turn&&this.phase.turn.w<.9999))return undefined;
    const place=this.placement();
    if(!place.slot)return undefined;
    const sock=socketWorld(off.socket);
    const gap=sock.origin.distanceTo(place.slot);
    this.offHandGapMeters=gap;
    const w=THREE.MathUtils.smoothstep(OFF_HAND_FAR_METERS-gap,0,OFF_HAND_FAR_METERS-OFF_HAND_NEAR_METERS);
    if(w<=0)return undefined;
    // Turn the hand so its socket's handle line matches the prop's, both
    // toward the head (index fingers toward the blade in a two-handed hold),
    // by the smallest rotation: the hand keeps its roll from the clip.
    const turn=new THREE.Quaternion().setFromUnitVectors(sock.axis,place.axis);
    if(2*Math.acos(Math.min(1,Math.abs(turn.w)))>MAX_OFF_HAND_TURN)return undefined;
    const W=worldP(off.wrist),Qw=worldQ(off.wrist);
    const handWorld=turn.clone().multiply(Qw);
    let wristTarget=place.slot.clone().add(W.clone().sub(sock.origin).applyQuaternion(turn));
    // Out of the other arm's reach: the main hand brings the handle the
    // rest of the way (both arms share the gap, as two hands on one hilt).
    const updates=new Map<string,THREE.Quaternion>();
    const shortfall=this.reachShortfall(off,wristTarget);
    if(shortfall.lengthSq()>1e-8&&this.main.shoulder.parent){
      const main=this.armSolve(this.main,worldP(this.main.wrist).sub(shortfall),worldQ(this.main.wrist),false);
      if(main){
        const moved=main.wristAt.clone().sub(worldP(this.main.wrist)).multiplyScalar(w);
        wristTarget=wristTarget.add(moved);
        this.writeArm(this.main,main,w,updates);
      }
    }
    const arm=this.armSolve(off,wristTarget,handWorld,true);
    if(!arm)return undefined;
    this.writeArm(off,arm,w,updates);
    // The other hand's fingers close on the handle as it takes hold.
    const fingers=new Map(off.socket.fingers.map(f=>[f.jointId,f.rotation!] as const));
    const out=this.toSamples(samples,updates,fingers,w);
    this.twoHandShare=w;
    return out;
  }
  /** No main-arm solve this frame (fits pose the clip's own hand). */
  unfollow():void{this.followed=false;this.followTarget=undefined;}
  /** The main fist's socket in the prop's frame (below the origin by a
   * fist when the other fist holds the top grip). */
  private mainInProp():THREE.Matrix4{
    if(!this.other||!this.otherAbove())return new THREE.Matrix4();
    return new THREE.Matrix4().makeTranslation(0,-this.fistSpacing(),0);
  }
  /** The weapon frame the main fist holds now (socket world, prop frame). */
  private heldFrame():THREE.Matrix4{
    const s=socketWorld(this.main.socket);
    return new THREE.Matrix4().compose(s.origin,s.rotation,new THREE.Vector3(1,1,1))
      .multiply(this.mainInProp().invert());
  }
  /**
   * Main hand on the weapon (batch 4c): the weapon goes where the clip's fist
   * puts it plus the holder shift and the clearance turn (in the hand), or
   * rests on the body; the main arm is solved (two-bone, elbow plane kept,
   * pronation into the forearm) so the fist holds the handle there instead
   * of the weapon leaving the fist. On the body the hand closes onto the
   * resting handle by `phase.grab`. Takes the samples just applied (FK
   * posed); returns them changed, or undefined when nothing moves.
   */
  follow(samples:readonly SampledJointV1[]):readonly SampledJointV1[]|undefined{
    this.followed=false;this.followTarget=undefined;this.clipFrame=undefined;
    const rest=this.rest;
    let target:THREE.Matrix4,weight=1,fingers=0;
    if(this.phase.body){
      weight=fingers=this.phase.grab??0;
      if(!rest||weight<=1e-4)return undefined;
      target=rest.bone.matrixWorld.clone().multiply(rest.local);
    }else{
      const k=rest?this.phase.correction:0,q=this.phase.turn;
      const turned=q!==undefined&&Math.abs(q.w)<.99999;
      if(k<=0&&!turned)return undefined;
      target=this.heldFrame();
      this.clipFrame=target.clone();
      if(k>0&&rest){
        const t=new THREE.Vector3().setFromMatrixPosition(rest.correction).multiplyScalar(k);
        target.multiply(new THREE.Matrix4().makeTranslation(t));
      }
      if(turned)target.multiply(new THREE.Matrix4().makeRotationFromQuaternion(q));
    }
    // Wrist where the socket lands on the target, the palm kept as posed.
    const arm=this.main;
    arm.wrist.updateWorldMatrix(true,true);
    const socketNow=arm.socket.palm.matrixWorld.clone().multiply(arm.socket.local);
    const wristToSocket=arm.wrist.matrixWorld.clone().invert().multiply(socketNow);
    const wristWanted=target.clone().multiply(this.mainInProp()).multiply(wristToSocket.invert());
    const at=new THREE.Vector3(),q=new THREE.Quaternion(),sc=new THREE.Vector3();
    wristWanted.decompose(at,q,sc);
    const solved=this.armSolve(arm,at,q,true);
    if(!solved)return undefined;
    const updates=new Map<string,THREE.Quaternion>();
    this.writeArm(arm,solved,weight,updates);
    const grip=fingers>0?new Map(arm.socket.fingers.map(f=>[f.jointId,f.rotation!] as const)):new Map();
    this.followed=!this.phase.body;
    this.followTarget=target;
    return this.toSamples(samples,updates,grip,fingers);
  }
  /** Samples with arm updates (world-derived local rotations) and fingers
   * eased toward a grip by `w`. */
  private toSamples(samples:readonly SampledJointV1[],updates:ReadonlyMap<string,THREE.Quaternion>,
    fingers:ReadonlyMap<string,readonly [number,number,number,number]>,w:number):SampledJointV1[]{
    const toDelta=(jointId:string,q:THREE.Quaternion)=>{
      const frame=this.frames.get(jointId);
      if(!frame)return undefined;
      const d=frame.rest.clone().invert().multiply(q).normalize();
      return [d.x,d.y,d.z,d.w] as const;
    };
    const out:SampledJointV1[]=[];
    const done=new Set<string>();
    for(const sample of samples){
      const next=updates.get(sample.jointId),grip=fingers.get(sample.jointId);
      done.add(sample.jointId);
      if(next){const r=toDelta(sample.jointId,next);out.push(r?{...sample,rotation:r}:sample);continue;}
      if(grip){
        const from=new THREE.Quaternion(...(sample.rotation??[0,0,0,1]));
        const q=from.slerp(new THREE.Quaternion(...grip),w);
        out.push({...sample,rotation:[q.x,q.y,q.z,q.w]});continue;
      }
      out.push(sample);
    }
    for(const [jointId,next] of updates)if(!done.has(jointId)){
      const r=toDelta(jointId,next);if(r)out.push({jointId,rotation:r});
    }
    for(const [jointId,grip] of fingers)if(!done.has(jointId)){
      const q=new THREE.Quaternion().slerp(new THREE.Quaternion(...grip),w);
      out.push({jointId,rotation:[q.x,q.y,q.z,q.w]});
    }
    return out;
  }
  /** How far a wrist target lies outside an arm's reach (world vector from
   * the reachable point to the target; zero when reachable). */
  private reachShortfall(arm:HandBones,target:THREE.Vector3):THREE.Vector3{
    const S=worldP(arm.shoulder),E=worldP(arm.elbow),W=worldP(arm.wrist);
    const l1=E.distanceTo(S),l2=W.distanceTo(E);
    const to=target.clone().sub(S),d=to.length();
    const lo=Math.abs(l1-l2)+REACH_MARGIN_METERS,hi=l1+l2-REACH_MARGIN_METERS;
    if(d>=lo&&d<=hi)return new THREE.Vector3();
    return to.multiplyScalar(1-THREE.MathUtils.clamp(d,lo,hi)/d);
  }
  /**
   * Two-bone arm to a wrist target keeping the elbow's bend plane, with the
   * hand at `handWorld`. With `pronate`, the hand's turn about the forearm
   * goes into the forearm (the elbow's twist, shared by the forearm skin)
   * instead of wringing the wrist.
   */
  private armSolve(arm:HandBones,target:THREE.Vector3,handWorld:THREE.Quaternion,pronate:boolean):
    {Qs:THREE.Quaternion;Qe:THREE.Quaternion;Qw:THREE.Quaternion;wristAt:THREE.Vector3}|undefined{
    const S=worldP(arm.shoulder),E=worldP(arm.elbow),W=worldP(arm.wrist);
    const Qs=worldQ(arm.shoulder),Qe=worldQ(arm.elbow);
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
    const r1=new THREE.Quaternion().setFromUnitVectors(E.clone().sub(S).normalize(),
      elbowAt.clone().sub(S).normalize());
    const forearm=W.clone().sub(E).applyQuaternion(r1).normalize();
    const r2=new THREE.Quaternion().setFromUnitVectors(forearm,wristAt.clone().sub(elbowAt).normalize());
    const Qs2=r1.clone().multiply(Qs);
    let Qe2=r2.clone().multiply(r1).multiply(Qe);
    const restWrist=this.frames.get(this.jointId(arm.wrist))?.rest;
    if(pronate&&restWrist){
      const fa=wristAt.clone().sub(elbowAt).normalize();
      const m=handWorld.clone().multiply(Qe2.clone().multiply(restWrist).invert());
      const proj=m.x*fa.x+m.y*fa.y+m.z*fa.z;
      const twist=new THREE.Quaternion(fa.x*proj,fa.y*proj,fa.z*proj,m.w);
      if(twist.lengthSq()>1e-10){
        twist.normalize();
        if(twist.w<0)twist.set(-twist.x,-twist.y,-twist.z,-twist.w);
        const angle=2*Math.acos(Math.min(1,twist.w))*(Math.sign(proj*(m.w<0?-1:1))||1);
        const clamped=THREE.MathUtils.clamp(angle,-MAX_FOREARM_TWIST,MAX_FOREARM_TWIST);
        Qe2=new THREE.Quaternion().setFromAxisAngle(fa,clamped).multiply(Qe2);
      }
    }
    return {Qs:Qs2,Qe:Qe2,Qw:handWorld.clone(),wristAt};
  }
  /** Arm result as local rotations, eased in by `w` from the clip pose. */
  private writeArm(arm:HandBones,r:{Qs:THREE.Quaternion;Qe:THREE.Quaternion;Qw:THREE.Quaternion},
    w:number,into:Map<string,THREE.Quaternion>):void{
    if(!arm.shoulder.parent||arm.elbow.parent!==arm.shoulder||arm.wrist.parent!==arm.elbow)return;
    const blend=(a:THREE.Quaternion,b:THREE.Quaternion)=>a.clone().slerp(b,w);
    const Qs=blend(worldQ(arm.shoulder),r.Qs),Qe=blend(worldQ(arm.elbow),r.Qe),Qw=blend(worldQ(arm.wrist),r.Qw);
    const local=(parent:THREE.Quaternion,world:THREE.Quaternion)=>parent.clone().invert().multiply(world);
    into.set(this.jointId(arm.shoulder),local(worldQ(arm.shoulder.parent),Qs));
    into.set(this.jointId(arm.elbow),local(Qs,Qe));
    into.set(this.jointId(arm.wrist),local(Qe,Qw));
  }
  update():void{
    const place=this.placement();
    const measure=(s:MeleeHandSocket,target:THREE.Vector3|undefined)=>{
      if(!target)return {meters:0,degrees:0};
      const at=socketWorld(s);
      // Distance from the handle axis line and the handle direction error.
      const off=at.origin.clone().sub(target);
      off.addScaledVector(place.axis,-off.dot(place.axis));
      return {meters:off.length(),degrees:THREE.MathUtils.radToDeg(at.axis.angleTo(place.axis))};
    };
    this.residual={main:measure(this.main.socket,place.origin),
      off:this.other&&place.slot&&this.twoHandShare>.99?measure(this.other.socket,place.slot):{meters:0,degrees:0}};
    this.object.matrix.compose(place.origin,place.rotation,new THREE.Vector3(1,1,1));
    let resting:THREE.Matrix4|undefined;
    if(this.rest){
      resting=this.rest.bone.matrixWorld.clone().multiply(this.rest.local);
      this.rest.mesh.matrix.copy(resting);
      this.rest.mesh.matrixWorldNeedsUpdate=true;
    }
    if(this.phase.body&&resting){
      this.object.matrix.copy(resting);
      // The fist on the resting handle (fully at the swap side's end).
      this.residual={main:(this.phase.grab??0)>=.999?this.fistOff(resting):{meters:0,degrees:0},
        off:{meters:0,degrees:0}};
    }else if(this.followed&&this.followTarget){
      // The main arm was solved to hold it where it should be: it rides the
      // fist; the residual is how far the fist is from that pose.
      this.residual={main:this.fistOff(this.followTarget),off:this.residual.off};
    }else if(!this.phase.body){
      // Not followed (no solve this frame): the turn and shift about the
      // grip are applied to the weapon itself.
      let meters=0,degrees=0;
      if(this.rest&&this.phase.correction>0){
        const t=new THREE.Vector3().setFromMatrixPosition(this.rest.correction).multiplyScalar(this.phase.correction);
        this.object.matrix.multiply(new THREE.Matrix4().makeTranslation(t));
        meters=t.length();
      }
      if(this.phase.turn&&Math.abs(this.phase.turn.w)<.99999){
        this.object.matrix.multiply(new THREE.Matrix4().makeRotationFromQuaternion(this.phase.turn));
        degrees=THREE.MathUtils.radToDeg(2*Math.acos(Math.min(1,Math.abs(this.phase.turn.w))));
      }
      if(meters>0||degrees>0)this.residual={main:{meters,degrees},off:{meters:0,degrees:0}};
    }
    this.object.matrixWorldNeedsUpdate=true;
  }
  /** Main socket off a weapon frame: distance from its handle axis (m) and
   * the angle between the socket and weapon frames (degrees). */
  private fistOff(frame:THREE.Matrix4):{meters:number;degrees:number}{
    const want=frame.clone().multiply(this.mainInProp());
    const o=new THREE.Vector3(),r=new THREE.Quaternion(),sc=new THREE.Vector3();
    want.decompose(o,r,sc);
    const at=socketWorld(this.main.socket);
    const axis=new THREE.Vector3(0,1,0).applyQuaternion(r);
    const off=at.origin.clone().sub(o);off.addScaledVector(axis,-off.dot(axis));
    return {meters:off.length(),degrees:THREE.MathUtils.radToDeg(at.rotation.angleTo(r))};
  }
  dispose():void{
    if(this.rest){
      this.rest.mesh.removeFromParent();
      this.rest.mesh.traverse(o=>{
        if(o instanceof THREE.Mesh){o.geometry.dispose();(o.material as THREE.Material).dispose();}
      });
    }
    this.object.removeFromParent();
    this.object.traverse(o=>{
      if(o instanceof THREE.Mesh){
        o.geometry.dispose();
        for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose();
      }
    });
  }
}
