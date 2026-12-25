import * as THREE from "three";
import type {StudioHumanModel} from "./StudioHumanModel";
import {createArrow,type BowReferenceV1} from "./StudioArchery";
import {SoftMesh,skinHolds} from "./StudioSoftGear";

/**
 * An archer's carried gear, fitted to this body's own torso (presentation
 * only):
 * - Bow strap: a baldric over the left shoulder to the right hip. The bow
 *   hangs from one loop on it behind the left shoulder blade (the "nail
 *   catch": a peg tied to the bow just above the arrow rest slips into the
 *   loop). It lies flat on the back, upper limb up toward the left shoulder,
 *   string on the lower-left side, so the bow hand reaches over its own
 *   shoulder to the grip. Nothing crosses the chest except the strap.
 * - Quiver: on a strap over the right shoulder to the left hip, top behind
 *   the right shoulder, the arrows' nocks above it for the draw hand.
 * Everything is measured once from the posed skin in the chest's frame
 * (clavicles and neck fix that frame, whatever the pose), then rides on the
 * chest bone, but for the straps: they bend with the skin they lie on
 * (StudioSoftGear). The bow sits outside the quiver where they cross, leaned off
 * the back only as far as the body and quiver need.
 */

/** Torso frame "T": origin at the chest joint, +X the body's left, +Y up
 * the spine, +Z forward. */
interface Torso {
  readonly chest:THREE.Bone;
  readonly pelvis:THREE.Bone;
  /** T → chest-bone local. */
  readonly toChest:THREE.Matrix4;
  /** Torso, shoulder and hip skin in T (the straps wrap these). */
  readonly points:readonly THREE.Vector3[];
  /** The body's vertex each of them is. */
  readonly vertex:readonly number[];
  /** Their triangles (three of `points` each). */
  readonly triangles:readonly number[];
  /** With the head, without the hips: what the bow and quiver must clear. */
  readonly obstacles:readonly THREE.Vector3[];
  readonly clavicleY:number;
  /** Half the distance between the shoulder joints. */
  readonly shoulderX:number;
  readonly hipY:number;
}

const boneOf=(model:StudioHumanModel,role:string):THREE.Bone=>{
  const {graph,bones}=model.human.spike;
  const joint=graph.joints.find(j=>j.role===role);
  const bone=joint&&bones.get(joint.id);
  if(!bone)throw new Error("Missing archery gear joint "+role);
  return bone;
};
const TORSO_ROLES=new Set(["chest","spine_lower","pelvis","clavicle_left","clavicle_right","neck","shoulder_left","shoulder_right"]);
const OBSTACLE_ROLES=new Set([...TORSO_ROLES,"head","jaw"]);
/** The side of a hip is the thigh's skin (left out, a strap ran 4 cm inside
 * it): this far below the pelvis joint it is still wrapped (m). */
const HIP_ROLES=new Set(["hip_left","hip_right"]),HIP_BELOW=.06;

export function measureTorso(model:StudioHumanModel):Torso{
  const {spike,mesh}=model.human;
  spike.character.root.updateMatrixWorld(true);
  mesh.updateWorldMatrix(true,false);
  const chest=boneOf(model,"chest");
  const toChestLocal=chest.matrixWorld.clone().invert();
  const at=(role:string)=>boneOf(model,role).getWorldPosition(new THREE.Vector3()).applyMatrix4(toChestLocal);
  const clavL=at("clavicle_left"),clavR=at("clavicle_right");
  const left=clavL.clone().sub(clavR).normalize();
  const up=at("neck").sub(clavL.clone().add(clavR).multiplyScalar(.5).projectOnVector(left));
  up.addScaledVector(left,-up.dot(left)).normalize();
  const forward=left.clone().cross(up).normalize();
  const toChest=new THREE.Matrix4().makeBasis(left,up,forward);
  const worldToT=toChest.clone().invert().multiply(toChestLocal);
  // Dominant-bone torso skin.
  const {graph,bones,skeleton}=spike;
  const roleOfBone=new Map<number,string>();
  skeleton.bones.forEach((bone,i)=>{
    for(const [id,b] of bones)if(b===bone){
      const role=graph.joints.find(j=>j.id===id)?.role;
      if(role)roleOfBone.set(i,role);
    }
  });
  const indices=mesh.geometry.getAttribute("skinIndex");
  const weights=mesh.geometry.getAttribute("skinWeight");
  const lowest=at("pelvis").applyMatrix4(toChest.clone().invert()).y-HIP_BELOW;
  const points:THREE.Vector3[]=[],vertex:number[]=[],obstacles:THREE.Vector3[]=[];
  const p=new THREE.Vector3();
  for(let i=0;i<indices.count;i++){
    let best=-1,w=0;
    for(let k=0;k<4;k++){const wk=weights.getComponent(i,k);if(wk>w){w=wk;best=indices.getComponent(i,k);}}
    const role=roleOfBone.get(best)??"";
    const hip=HIP_ROLES.has(role);
    if(!hip&&!OBSTACLE_ROLES.has(role))continue;
    mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld).applyMatrix4(worldToT);
    if(!hip)obstacles.push(p.clone());
    if(hip?p.y>lowest:TORSO_ROLES.has(role)){points.push(p.clone());vertex.push(i);}
  }
  const place=new Map(vertex.map((v,k)=>[v,k] as const)),faces=mesh.geometry.index!,triangles:number[]=[];
  for(let i=0;i<faces.count;i+=3){
    const [a,b,c]=[0,1,2].map(k=>place.get(faces.getX(i+k)));
    if(a!==undefined&&b!==undefined&&c!==undefined)triangles.push(a,b,c);
  }
  if(points.length<200)throw new Error("Too little torso skin for archery gear");
  const t=(role:string)=>boneOf(model,role).getWorldPosition(new THREE.Vector3()).applyMatrix4(worldToT);
  return {chest,pelvis:boneOf(model,"pelvis"),toChest,points,vertex,triangles,obstacles,
    clavicleY:t("clavicle_left").y,
    shoulderX:Math.abs(t("shoulder_left").x-t("shoulder_right").x)/2,
    hipY:t("pelvis").y};
}

/** Monotone-chain convex hull of 2D points, counter-clockwise. */
function hull2(points:readonly THREE.Vector2[]):THREE.Vector2[]{
  const s=[...points].sort((a,b)=>a.x-b.x||a.y-b.y);
  const cross=(o:THREE.Vector2,a:THREE.Vector2,b:THREE.Vector2)=>(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);
  const lower:THREE.Vector2[]=[],upper:THREE.Vector2[]=[];
  for(const p of s){while(lower.length>=2&&cross(lower.at(-2)!,lower.at(-1)!,p)<=0)lower.pop();lower.push(p);}
  for(const p of [...s].reverse()){while(upper.length>=2&&cross(upper.at(-2)!,upper.at(-1)!,p)<=0)upper.pop();upper.push(p);}
  return [...lower.slice(0,-1),...upper.slice(0,-1)];
}

/**
 * A strap around the torso in the plane through `from` (top of a shoulder)
 * and `to` (the opposite hip), containing the forward axis: the convex hull
 * of the skin cut there (its triangles: between its vertices it stands
 * higher), over the strap's width, pushed out by `thickness`. Returned in T,
 * evenly resampled, with outward normals.
 */
export function strapLoop({points,triangles}:Pick<Torso,"points"|"triangles">,from:THREE.Vector3,to:THREE.Vector3,
  thickness:number,width=.01,samples=96):{path:THREE.Vector3[];normals:THREE.Vector3[]}{
  const z=new THREE.Vector3(0,0,1);
  const e1=to.clone().sub(from).setZ(0).normalize();
  const n=e1.clone().cross(z).normalize();
  const side=points.map(q=>q.clone().sub(from).dot(n)),flat:THREE.Vector2[]=[];
  for(const off of [-width/2,0,width/2])for(let t=0;t<triangles.length;t+=3)for(let k=0;k<3;k++){
    const a=triangles[t+k]!,b=triangles[t+(k+1)%3]!,sa=side[a]!-off,sb=side[b]!-off;
    if(sa<0===sb<0)continue;
    const d=points[a]!.clone().lerp(points[b]!,sa/(sa-sb)).sub(from);
    flat.push(new THREE.Vector2(d.dot(e1),d.z));
  }
  if(flat.length<12)throw new Error("Strap plane misses the torso");
  const ring=hull2(flat);
  // Resample by arc length, then offset along the polygon normal.
  const lengths=[0];
  for(let i=1;i<=ring.length;i++)lengths.push(lengths[i-1]!+ring[i%ring.length]!.distanceTo(ring[i-1]!));
  const total=lengths.at(-1)!;
  const path:THREE.Vector3[]=[],normals:THREE.Vector3[]=[];
  for(let k=0;k<samples;k++){
    const s=total*k/samples;
    let i=1;while(i<lengths.length-1&&lengths[i]!<s)i++;
    const a=ring[(i-1)%ring.length]!,b=ring[i%ring.length]!;
    const f=(s-lengths[i-1]!)/((lengths[i]!-lengths[i-1]!)||1);
    const q=a.clone().lerp(b,f);
    const edge=b.clone().sub(a).normalize();
    const out=new THREE.Vector2(edge.y,-edge.x);// CCW hull: outward is right of the edge
    q.addScaledVector(out,thickness);
    path.push(from.clone().addScaledVector(e1,q.x).addScaledVector(z,q.y));
    normals.push(e1.clone().multiplyScalar(out.x).addScaledVector(z,out.y).normalize());
  }
  return {path,normals};
}

/** The strap point on the back (normal pointing backward) nearest height `y`. */
function backPoint(loop:{path:THREE.Vector3[];normals:THREE.Vector3[]},y:number){
  let best=-1,score=Infinity;
  loop.path.forEach((p,i)=>{
    if(loop.normals[i]!.z>-.5)return;
    const s=Math.abs(p.y-y);
    if(s<score){score=s;best=i;}
  });
  if(best<0)throw new Error("Strap has no back side");
  return {point:loop.path[best]!.clone(),normal:loop.normals[best]!.clone()};
}

/** Uniform grid for "nearest skin point" queries. A query only looks
 * `cap` far: farther than that reads as `cap` (the layout only needs to
 * know what is close). */
class PointGrid{
  private readonly cells=new Map<number,THREE.Vector3[]>();
  constructor(points:readonly THREE.Vector3[],private readonly cell=.03){
    for(const p of points){
      const k=this.key(Math.floor(p.x/cell),Math.floor(p.y/cell),Math.floor(p.z/cell));
      let list=this.cells.get(k);if(!list){list=[];this.cells.set(k,list);}list.push(p);
    }
  }
  private key(i:number,j:number,k:number){return ((i+512)*1024+(j+512))*1024+(k+512);}
  nearest(p:THREE.Vector3,cap:number):number{
    const r=Math.ceil(cap/this.cell),c=this.cell;
    const i0=Math.floor(p.x/c),j0=Math.floor(p.y/c),k0=Math.floor(p.z/c);
    let least=cap*cap;
    for(let i=i0-r;i<=i0+r;i++)for(let j=j0-r;j<=j0+r;j++)for(let k=k0-r;k<=k0+r;k++){
      const list=this.cells.get(this.key(i,j,k));
      if(list)for(const q of list){const d=q.distanceToSquared(p);if(d<least)least=d;}
    }
    return Math.sqrt(least);
  }
}
/** Closest distance from p to segment ab. */
const toSegment=(p:THREE.Vector3,a:THREE.Vector3,b:THREE.Vector3)=>
  new THREE.Line3(a,b).closestPointToPoint(p,true,new THREE.Vector3()).distanceTo(p);

export interface ArcheryGearLayout {
  /** Bow frame on the back, in T. */
  readonly bow:THREE.Matrix4;
  /** Quiver frame in T: origin at the top centre, -Y down its axis. */
  readonly quiver:THREE.Matrix4;
  readonly quiverRadius:number;
  readonly quiverLength:number;
  readonly bowStrap:ReturnType<typeof strapLoop>;
  readonly quiverStrap:ReturnType<typeof strapLoop>;
  /** Strap point the bow hangs from, and the peg on the bow (the loop's
   * ring sits on the peg; a short tab joins it to the strap), in T. */
  readonly loop:THREE.Vector3;
  readonly peg:THREE.Vector3;
  /** Least clearance from the stave and string to the body skin (m). */
  readonly bowClearance:number;
  readonly quiverClearance:number;
}

/** Bow dimensions the layout needs. */
type BowDims=Pick<BowReferenceV1,"hand"|"limbLengthMeters"|"handleLengthMeters"|"handleRadiusMeters"|
  "stringRestMeters"|"arrowLengthMeters">;

export function layoutArcheryGear(torso:Torso,d:BowDims):ArcheryGearLayout{
  const {points,clavicleY,shoulderX,hipY}=torso;
  const grid=new PointGrid(torso.obstacles);
  const s=shoulderX/.17;
  // Bow over the bow hand's shoulder, quiver over the draw hand's (mirrored
  // for a right-hand bow).
  const side=d.hand==="left"?1:-1;
  const strapThickness=.006;
  // Shoulder tops (between neck and shoulder joint) and hips.
  const top=(side:1|-1)=>{
    const x=side*shoulderX*.55;
    let y=-Infinity;
    for(const p of points)if(Math.abs(p.x-x)<.02&&Math.abs(p.z)<.06)y=Math.max(y,p.y);
    return new THREE.Vector3(x,Number.isFinite(y)?y:clavicleY,0);
  };
  // (The skin's own side there: aimed inside it, the strap met it lower, on the thigh.)
  const hip=(side:1|-1)=>{
    let x=shoulderX*.85;
    for(const p of points)if(Math.abs(p.y-hipY)<.015*s)x=Math.max(x,side*p.x);
    return new THREE.Vector3(side*x,hipY,0);
  };
  const bowStrap=strapLoop(torso,top(side as 1|-1),hip(-side as 1|-1),strapThickness);
  const quiverStrap=strapLoop(torso,top(-side as 1|-1),hip(side as 1|-1),strapThickness);
  // Quiver: top behind the right shoulder blade, leaning toward the spine.
  const quiverRadius=.042*s,quiverLength=Math.max(.3,d.arrowLengthMeters-.2*s);
  const qAt=backPoint(quiverStrap,clavicleY-.01*s);
  const qDown=new THREE.Vector3(side*Math.sin(THREE.MathUtils.degToRad(22)),-Math.cos(THREE.MathUtils.degToRad(22)),0);
  const fitTube=(anchor:THREE.Vector3,normal:THREE.Vector3,down:THREE.Vector3,radius:number,length:number)=>{
    // Lean the bottom off the back until the tube clears the skin.
    for(let lean=0;lean<=40;lean+=2.5){
      const axis=down.clone().applyAxisAngle(new THREE.Vector3().crossVectors(down,new THREE.Vector3(0,0,1)).normalize(),
        -THREE.MathUtils.degToRad(lean)).normalize();
      const topCentre=anchor.clone().addScaledVector(normal,radius+.004);
      let clear=Infinity;
      for(let k=0;k<=8;k++)clear=Math.min(clear,grid.nearest(topCentre.clone().addScaledVector(axis,length*k/8),radius+.03)-radius);
      if(clear>=.004||lean===40)return {top:topCentre,axis,clear};
    }
    throw new Error("unreachable");
  };
  const q=fitTube(qAt.point,qAt.normal,qDown,quiverRadius,quiverLength);
  // Quiver frame: -Y along its axis (top → bottom), +Z out of the back.
  const qy=q.axis.clone().negate();
  const qz=new THREE.Vector3(0,0,-1).addScaledVector(qy,-new THREE.Vector3(0,0,-1).dot(qy)).normalize();
  const qx=qy.clone().cross(qz).normalize();
  const quiver=new THREE.Matrix4().makeBasis(qx,qy,qz).setPosition(q.top);
  const quiverAxis=(k:number)=>q.top.clone().addScaledVector(q.axis,quiverLength*k);
  // Bow: catch just above the arrow rest, on the strap behind the left blade.
  const catchY=d.handleLengthMeters/2+.04*s;
  const loopAt=backPoint(bowStrap,clavicleY-.035*s);
  const theta=THREE.MathUtils.degToRad(42);
  const limb=new THREE.Vector3(side*Math.sin(theta),Math.cos(theta),0);// upper limb: up toward the bow shoulder
  const inPlane=new THREE.Vector3(-side*Math.cos(theta),Math.sin(theta),0);// bow +Z: string falls low on the bow side
  const staveClear=(world:THREE.Matrix4)=>{
    const local=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z).applyMatrix4(world);
    const upperTip=local(0,d.limbLengthMeters,-d.stringRestMeters);
    const lowerTip=local(0,-d.limbLengthMeters,-d.stringRestMeters);
    const brace=local(0,0,-d.stringRestMeters);
    let clear=Infinity;
    const sample=(p:THREE.Vector3,radius:number)=>{
      const b=grid.nearest(p,radius+.03)-radius,q=toSegment(p,quiverAxis(0),quiverAxis(1))-quiverRadius-radius;
      clear=Math.min(clear,b,q);
    };
    for(let k=-10;k<=10;k++)sample(local(0,d.limbLengthMeters*k/10,0),d.handleRadiusMeters);
    for(let k=0;k<=6;k++){sample(upperTip.clone().lerp(brace,k/6),.002);sample(lowerTip.clone().lerp(brace,k/6),.002);}
    return clear;
  };
  // Of the placements that clear, the one closest to lying flat on the back:
  // least standoff from the loop, plus 1 cm per degree of lean (either way).
  const place=(lean:number,out:number)=>{
    const y=limb.clone().applyAxisAngle(inPlane,THREE.MathUtils.degToRad(lean)).normalize();
    const x=y.clone().cross(inPlane).normalize();
    const z=x.clone().cross(y).normalize();
    const peg=loopAt.point.clone().addScaledVector(loopAt.normal,d.handleRadiusMeters+.004+out);
    const world=new THREE.Matrix4().makeBasis(x,y,z).setPosition(peg.addScaledVector(y,-catchY));
    return {world,clear:staveClear(world)};
  };
  const MAX_OUT=.12,CLEAR=.004;
  let best:{world:THREE.Matrix4;clear:number;cost:number}|undefined;
  const leans=[0];for(let a=3;a<=30;a+=3)leans.push(a,-a);
  for(const lean of leans){
    const leanCost=.01*Math.abs(lean);
    if(best&&best.clear>=CLEAR&&leanCost>=best.cost)break;
    const far=place(lean,MAX_OUT);
    if(far.clear<CLEAR){
      if(!best||best.clear<CLEAR&&far.clear>best.clear)best={...far,cost:Infinity};
      continue;
    }
    let lo=0,hi=MAX_OUT,found=far;
    const near=place(lean,0);
    if(near.clear>=CLEAR){found=near;hi=0;}
    else for(let i=0;i<6;i++){
      const mid=(lo+hi)/2,at=place(lean,mid);
      if(at.clear>=CLEAR){hi=mid;found=at;}else lo=mid;
    }
    const cost=hi+leanCost;
    if(!best||best.clear<CLEAR||cost<best.cost)best={...found,cost};
  }
  return {bow:best!.world,peg:new THREE.Vector3(0,catchY,0).applyMatrix4(best!.world),quiver,quiverRadius,quiverLength,
    bowStrap,quiverStrap,loop:loopAt.point,
    bowClearance:best!.clear,quiverClearance:q.clear};
}

/** Number of arrows in a full quiver. */
export const QUIVER_ARROWS=6;

export class StudioArcheryGear {
  readonly object=new THREE.Group();
  readonly layout:ArcheryGearLayout;
  private readonly torso:Torso;
  private readonly straps:SoftMesh[]=[];
  private readonly quiver=new THREE.Group();
  private readonly arrows:THREE.Object3D[]=[];
  /** How far the quiver arrows' nocks stand above the rim. */
  private readonly stickOut:number;
  /** The arrow in the draw hand between the quiver and the string. */
  private readonly handArrow:THREE.Object3D;
  constructor(model:StudioHumanModel,d:BowReferenceV1){
    this.torso=measureTorso(model);
    this.layout=layoutArcheryGear(this.torso,d);
    const L=this.layout;
    this.object.name="StudioArcheryGear";
    this.object.matrixAutoUpdate=false;
    const leather=new THREE.MeshStandardMaterial({color:0x5a3a22,roughness:.85});
    const strapMat=new THREE.MeshStandardMaterial({color:0x3b2616,roughness:.9});
    const brass=new THREE.MeshStandardMaterial({color:0xb08d57,metalness:.6,roughness:.4});
    const factor=d.limbLengthMeters/.64;
    const holds=skinHolds(model,this.torso.points,this.torso.vertex),frame=this.torsoWorld();
    const thick=.0045*factor;
    for(const [name,{path}] of [["BowStrap",L.bowStrap],["QuiverStrap",L.quiverStrap]] as const){
      const curve=new THREE.CatmullRomCurve3([...path],true);
      const along=path.length,round=5,strap=new THREE.Mesh(new THREE.TubeGeometry(curve,along,thick,round,true),strapMat);
      strap.name=name;strap.matrixAutoUpdate=false;this.object.add(strap);
      this.straps.push(new SoftMesh(model,strap,holds.loop(Array.from({length:along},(_,i)=>curve.getPointAt(i/along))),i=>Math.floor(i/(round+1))%along,frame));
    }
    const ring=new THREE.Mesh(new THREE.TorusGeometry(.012*factor,.0028*factor,6,14),brass);
    ring.name="BowStrapLoop";ring.position.copy(L.peg);
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),new THREE.Vector3(0,1,0).transformDirection(L.bow));
    this.object.add(ring);
    const tabDir=L.peg.clone().sub(L.loop);
    if(tabDir.length()>.005){
      const tab=new THREE.Mesh(new THREE.CylinderGeometry(.004*factor,.004*factor,tabDir.length(),5),strapMat);
      tab.position.copy(L.loop).add(L.peg).multiplyScalar(.5);
      tab.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),tabDir.normalize());
      tab.name="BowStrapTab";this.object.add(tab);
    }
    // Quiver tube: open top, slightly narrower foot.
    const tube=new THREE.Mesh(new THREE.CylinderGeometry(L.quiverRadius,L.quiverRadius*.85,
      L.quiverLength,14,1,true),leather);
    tube.position.y=-L.quiverLength/2;tube.name="QuiverTube";
    (tube.material as THREE.Material).side=THREE.DoubleSide;
    const foot=new THREE.Mesh(new THREE.CircleGeometry(L.quiverRadius*.85,14),leather);
    foot.rotation.x=Math.PI/2;foot.position.y=-L.quiverLength;foot.name="QuiverFoot";
    const rim=new THREE.Mesh(new THREE.TorusGeometry(L.quiverRadius,.004*factor,6,18),brass);
    rim.rotation.x=Math.PI/2;rim.name="QuiverRim";
    this.quiver.add(tube,foot,rim);
    this.quiver.name="Quiver";
    this.quiver.matrixAutoUpdate=false;
    this.quiver.matrix.copy(L.quiver);
    const shaft=new THREE.MeshStandardMaterial({color:0xb38b55,roughness:.75});
    const steel=new THREE.MeshStandardMaterial({color:0xd4dbe0,metalness:.7,roughness:.28});
    const feather=new THREE.MeshStandardMaterial({color:0xe6e0c7,side:THREE.DoubleSide});
    const fletchings=[0x8c5a3c,0xe6e0c7,0x6e7f5a].map(color=>
      new THREE.MeshStandardMaterial({color,side:THREE.DoubleSide,roughness:.9}));
    const stickOut=d.arrowLengthMeters-L.quiverLength+.02*factor;
    this.stickOut=stickOut;
    for(let i=0;i<QUIVER_ARROWS;i++){
      const arrow=createArrow(d,factor,{shaft,steel,gold:brass,feather:fletchings[i%3]!});
      const a=i/QUIVER_ARROWS*Math.PI*2+.4,r=L.quiverRadius*(i%2?.55:.3);
      // Point down into the quiver, nocks up; a little uneven.
      arrow.rotation.set(Math.PI/2+(i%3-1)*.04,0,(i%2?.05:-.04));
      arrow.position.set(Math.cos(a)*r,stickOut-(i%3)*.012*factor,Math.sin(a)*r);
      arrow.name="QuiverArrow"+i;
      this.arrows.push(arrow);this.quiver.add(arrow);
    }
    this.object.add(this.quiver);
    this.handArrow=createArrow(d,factor,{shaft,steel,gold:brass,feather});
    this.handArrow.name="HandArrow";this.handArrow.visible=false;
    this.handArrow.matrixAutoUpdate=false;
    this.object.add(this.handArrow);
    this.update();
  }
  /** The quiver on its way over from where it hung before (the other
   * shoulder's layout) to here, `k` 0..1: across the back, a little off it. */
  quiverFrom(was:THREE.Matrix4,k:number):void{
    const at=new THREE.Vector3(),q=new THREE.Quaternion(),one=new THREE.Vector3(1,1,1),to=at.clone(),turn=q.clone();
    was.decompose(at,q,one);this.layout.quiver.decompose(to,turn,one);
    at.lerp(to,k).z-=.05*Math.sin(Math.PI*k);
    this.quiver.matrix.compose(at,q.slerp(turn,k),one);
    this.quiver.matrixWorldNeedsUpdate=true;
  }
  /** Shoulder half-width and clavicle height in the torso frame. */
  get torsoSize():{shoulderX:number;clavicleY:number}{
    return {shoulderX:this.torso.shoulderX,clavicleY:this.torso.clavicleY};
  }
  /** Torso frame in world: chest-bone world × T (+X left, +Y up, +Z forward). */
  torsoWorld():THREE.Matrix4{
    return this.torso.chest.matrixWorld.clone().multiply(this.torso.toChest);
  }
  /** The bow's frame while it hangs on the back. */
  bowBackWorld():THREE.Matrix4{return this.torsoWorld().multiply(this.layout.bow);}
  /** World point of a quiver arrow's nock (the one the draw hand takes). */
  arrowNockWorld():THREE.Vector3{
    const arrow=this.arrows[0]!;
    this.update();
    return arrow.getWorldPosition(new THREE.Vector3());
  }
  /** Where the taken arrow's shaft crosses the quiver mouth (world): it
   * slides out through this point. */
  arrowRimWorld():THREE.Vector3{
    const arrow=this.arrows[0]!;
    this.update();
    return arrow.localToWorld(new THREE.Vector3(0,0,this.stickOut));
  }
  /** Quiver axis out of its mouth (world). */
  quiverUpWorld():THREE.Vector3{
    return new THREE.Vector3(0,1,0).transformDirection(this.torsoWorld().multiply(this.layout.quiver));
  }
  /** Show the drawn arrow with its nock at `nock`, pointing `tip` (world);
   * null hides it. */
  holdArrow(nock:THREE.Vector3|null,tip?:THREE.Vector3):void{
    this.handArrow.visible=nock!==null;
    if(!nock||!tip)return;
    const world=new THREE.Matrix4().compose(nock,
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),tip.clone().normalize()),
      new THREE.Vector3(1,1,1));
    this.handArrow.matrix.copy(this.torsoWorld().invert().multiply(world));
    this.handArrow.matrixWorldNeedsUpdate=true;
  }
  /** Hide the arrow being drawn (true while it is out of the quiver). */
  setArrowTaken(taken:boolean):void{this.arrows[0]!.visible=!taken;}
  update():void{
    this.torso.chest.updateWorldMatrix(true,false);
    this.object.matrix.copy(this.torsoWorld());
    for(const strap of this.straps)strap.bend(this.object.matrix);
    this.object.matrixWorldNeedsUpdate=true;
    this.object.updateMatrixWorld(true);
  }
  dispose():void{
    this.object.removeFromParent();
    const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();
    this.object.traverse(o=>{
      if(o instanceof THREE.Mesh){
        geometries.add(o.geometry);
        for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);
      }
    });
    geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
    this.object.clear();
  }
}
