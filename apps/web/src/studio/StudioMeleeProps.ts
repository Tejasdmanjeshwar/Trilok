import * as THREE from "three";
import type {StudioHumanModel} from "./StudioHumanModel";
import {fitHandleCenter} from "./StudioWeaponGrip";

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
 * - One hand: the prop rides the main palm in that frame.
 * - Two hands (two-handed props): when the other hand is near the handle the
 *   handle runs along the line between the two fists, the upper fist at the
 *   main grip and the lower one sliding along the handle; the prop eases
 *   back to the main hand alone as the hands part. The source clips carry
 *   both hands on one handle, so the line between them is the handle,
 *   whatever weapon (and hand orientation convention) the clip was made with.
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

/** Two-hand blend: full at or under this palm gap, none from FAR on. */
const TWO_HAND_NEAR_METERS=.32,TWO_HAND_FAR_METERS=.46;

/** One melee prop in a hand; see the module comment for the grip rule. */
export class StudioMeleePropPreview {
  readonly object:THREE.Group;
  readonly spec:MeleePropSpec;
  private readonly main:{palm:THREE.Bone;local:THREE.Matrix4};
  private readonly other:{palm:THREE.Bone;local:THREE.Matrix4}|undefined;
  /** 0 = held in the main hand alone, 1 = along the line between the fists. */
  twoHandShare=0;
  constructor(private readonly model:StudioHumanModel,id:MeleePropId,readonly hand:Hand){
    this.spec=MELEE_PROPS[id];
    this.main=handGripFrame(model,hand,this.spec.handleRadius);
    this.other=this.spec.twoHanded?handGripFrame(model,hand==="right"?"left":"right",
      this.spec.handleRadius):undefined;
    this.object=createMeleePropMesh(id);
    this.object.matrixAutoUpdate=false;
    this.update();
  }
  update():void{
    this.model.human.spike.character.root.updateWorldMatrix(true,true);
    const main=this.main.palm.matrixWorld.clone().multiply(this.main.local);
    const p=new THREE.Vector3(),r1=new THREE.Quaternion(),s=new THREE.Vector3();
    main.decompose(p,r1,s);
    let rotation=r1,position=p;
    this.twoHandShare=0;
    if(this.other){
      const q=new THREE.Vector3().setFromMatrixPosition(
        this.other.palm.matrixWorld.clone().multiply(this.other.local));
      const gap=p.distanceTo(q);
      const w=THREE.MathUtils.smoothstep(TWO_HAND_FAR_METERS-gap,0,TWO_HAND_FAR_METERS-TWO_HAND_NEAR_METERS);
      if(w>0&&gap>.03){
        const blade=new THREE.Vector3(0,1,0).applyQuaternion(r1);
        // Handle direction toward the head: from the lower fist to the upper.
        const line=p.clone().sub(q).normalize();
        const mainIsUpper=line.dot(blade)>=0;
        const axis=mainIsUpper?line:line.clone().negate();
        const lead=new THREE.Vector3(-1,0,0).applyQuaternion(r1);
        lead.addScaledVector(axis,-lead.dot(axis));
        if(lead.lengthSq()>1e-6){
          lead.normalize().negate(); // handle +X
          const z=lead.clone().cross(axis).normalize();
          const r2=new THREE.Quaternion().setFromRotationMatrix(
            new THREE.Matrix4().makeBasis(lead,axis,z));
          // The upper fist is at the main grip (0); with the main hand
          // lower, the origin is the other fist's place up the handle.
          const lowest=this.spec.handle[0]+.04;
          const along=mainIsUpper?0:Math.min(gap,-lowest);
          const p2=p.clone().addScaledVector(axis,along);
          rotation=r1.clone().slerp(r2,w);
          position=p.clone().lerp(p2,w);
          this.twoHandShare=w;
        }
      }
    }
    this.object.matrix.compose(position,rotation,new THREE.Vector3(1,1,1));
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
