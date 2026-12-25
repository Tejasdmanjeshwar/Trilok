import * as THREE from "three";
/** The ground's height under a point (world m). */
export type FloorAt=(x:number,z:number)=>number;

/**
 * C6.6 6d stage D (owner: the grip opens and the weapon falls as a physics
 * prop). A dropped weapon is a rigid body: its own mass and a box inertia
 * from its size, gravity, and contacts with the floor at the corners of its
 * box (impulses with restitution and Coulomb friction), so it lands on its
 * heaviest end, tumbles, slides a little and comes to rest. Pure: no scene
 * access, the caller places the prop from `position` and `quaternion`.
 */
export const PROP_PHYSICS={
  gravity:9.81,
  /** Bounce of a contact (0: dead, 1: perfectly elastic). */
  restitution:.22,
  /** Coulomb friction against the floor. */
  friction:.6,
  /** Velocity lost per second in the air (linear, angular). */
  linearDamping:.05,angularDamping:.6,
  /** Resting spin damping applies below twice `sleepSpeed` (m/s); asleep
   * once visibly still (3 mm, 1 deg) on its contacts for `sleepSeconds`. */
  sleepSpeed:.06,sleepSeconds:.35,
  /** Spin lost per second while resting on the floor at walking-pace speeds. */
  restingSpinDamping:6,
  /** Fixed sub-step (s). */
  step:1/240,
  /** Never faster than this when let go (m/s, rad/s): a hand's speed at a
   * frame hitch is not a throw (only what is shown counts: traverseVisible). */
  maxSpeed:6,maxAngular:10,
  /** Owner (18 Dec: "the weapon is teleported or thrown away a large
   * distance; see how we lose grip naturally"): a dying hand's fingers go
   * slack, they do not fling. While `hold` is given, the grip point is
   * pulled to the hand (catching up over `gripTau` s, times the grip's
   * strength) and the prop's turn to the hand's (at `twistRate` per second,
   * times the strength squared: the fingers let the weapon pivot before
   * they let it go), so it hangs and swings in a loosening hand. */
  gripTau:.03,twistRate:40,
  /** Ground this far over a point of it (m) is the face of a cliff, not a
   * floor: it is pushed out sideways, this far a step at most, and slides
   * down it at this friction. */
  wall:.12,wallStep:.02,wallFriction:.15,
};

export interface RigidPropSpec{
  /** The box in the prop's own frame (m). */
  readonly box:THREE.Box3;
  readonly massKg:number;
  /** Where it touches the floor, in its own frame: its mesh's outermost
   * points (localPoints). Default: the box's corners and edge midpoints. */
  readonly points?:readonly THREE.Vector3[];
}

/** A box's corners and, along its longest side, its edges' midpoints (a
 * long blade or bow touches down between its ends too). */
export function contactPoints(box:THREE.Box3):THREE.Vector3[]{
  const s=box.getSize(new THREE.Vector3());
  const out:THREE.Vector3[]=[];
  for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1])
    out.push(new THREE.Vector3(x*s.x/2,y*s.y/2,z*s.z/2));
  const axis=s.x>=s.y&&s.x>=s.z?0:s.y>=s.z?1:2;
  for(const a of [-1,1])for(const b of [-1,1]){
    const p=new THREE.Vector3();
    const other=[0,1,2].filter(i=>i!==axis);
    p.setComponent(other[0]!,a*s.getComponent(other[0]!)/2);
    p.setComponent(other[1]!,b*s.getComponent(other[1]!)/2);
    out.push(p);
  }
  return out;
}

export class RigidProp{
  /** Centre of mass (world) and orientation of the prop's frame. */
  readonly position=new THREE.Vector3();
  readonly quaternion=new THREE.Quaternion();
  readonly velocity=new THREE.Vector3();
  /** World angular velocity (rad/s). */
  readonly angular=new THREE.Vector3();
  /** Where the box's centre is in the prop's frame. */
  readonly centre:THREE.Vector3;
  private readonly points:THREE.Vector3[];
  private readonly invMass:number;
  private readonly invInertia:THREE.Vector3;
  private quiet=0;
  private carry=0;
  private restAt:{p:THREE.Vector3;q:THREE.Quaternion}|null=null;
  asleep=false;
  /** 6d (owner, 18 Dec): the loosening grip (PROP_PHYSICS.gripTau): the
   * point of the prop in the hand (its own frame), the hand's frame for the
   * prop and its velocities, and the grip's strength (0..1). */
  private grip:{local:THREE.Vector3;at:THREE.Vector3;given:THREE.Vector3;velocity:THREE.Vector3;q:THREE.Quaternion;angular:THREE.Vector3;strength:number}|null=null;
  /** Still held by a loosening grip. */
  get held():boolean{return !!this.grip;}
  /**
   * Holds the prop in a loosening hand this frame: `frame` is where the hand
   * would hold it (the prop frame's world matrix), `local` the point of the
   * prop in the palm (its own frame), `strength` 1 (held) to 0 (let go).
   * Call before step, every frame it is held.
   */
  hold(frame:THREE.Matrix4,local:THREE.Vector3,strength:number,dt:number):void{
    const at=new THREE.Vector3(),q=new THREE.Quaternion(),sc=new THREE.Vector3();
    frame.decompose(at,q,sc);
    at.copy(local).applyQuaternion(q).add(new THREE.Vector3().setFromMatrixPosition(frame));
    const g=this.grip,velocity=new THREE.Vector3(),angular=new THREE.Vector3();
    if(g&&dt>0){
      velocity.copy(at).sub(g.given).divideScalar(dt);
      const dq=q.clone().multiply(g.q.clone().invert());
      if(dq.w<0)dq.set(-dq.x,-dq.y,-dq.z,-dq.w);
      const sn=Math.sqrt(Math.max(0,1-dq.w*dq.w));
      if(sn>1e-6)angular.set(dq.x/sn,dq.y/sn,dq.z/sn).multiplyScalar(2*Math.acos(Math.min(1,dq.w))/dt);
    }else{velocity.copy(this.velocity);angular.copy(this.angular);}
    this.grip={local:local.clone(),at:at.clone(),given:at,velocity,q,angular,strength:Math.max(0,Math.min(1,strength))};
    this.asleep=false;
  }
  /** The fingers open: from here it falls on its own. */
  release():void{this.grip=null;}
  /** First floor contact's closing speed (m/s), for review. */
  landedAt:number|null=null;
  /** The floor it last stepped on (world y), for review. */
  floorY=0;
  /** Review: its lowest contact above the floor (m) and how far its long
   * side tips out of level (deg). */
  rest():{low:number;tilt:number}{
    let low=Infinity;
    for(const p of this.points)low=Math.min(low,this.position.y+p.clone().applyQuaternion(this.quaternion).y-this.floorY);
    let far=this.points[0],len=-1;
    for(const p of this.points)if(p.length()>len){len=p.length();far=p;}
    const along=(far??new THREE.Vector3(0,1,0)).clone().normalize().applyQuaternion(this.quaternion);
    return {low,tilt:Math.asin(Math.min(1,Math.abs(along.y)))*180/Math.PI};
  }
  constructor(spec:RigidPropSpec,frame:THREE.Matrix4,velocity:THREE.Vector3,angular:THREE.Vector3){
    const box=spec.box.isEmpty()?new THREE.Box3(new THREE.Vector3(-.05,-.05,-.05),new THREE.Vector3(.05,.05,.05)):spec.box;
    this.centre=box.getCenter(new THREE.Vector3());
    this.points=spec.points?.length?spec.points.map(p=>p.clone().sub(this.centre)):contactPoints(box);
    const m=Math.max(.05,spec.massKg),s=box.getSize(new THREE.Vector3()).max(new THREE.Vector3(.02,.02,.02));
    this.invMass=1/m;
    // A solid box's principal moments.
    this.invInertia=new THREE.Vector3(12/(m*(s.y*s.y+s.z*s.z)),12/(m*(s.x*s.x+s.z*s.z)),12/(m*(s.x*s.x+s.y*s.y)));
    const scale=new THREE.Vector3(),origin=new THREE.Vector3();
    frame.decompose(origin,this.quaternion,scale);
    this.position.copy(this.centre).applyQuaternion(this.quaternion).add(origin);
    this.velocity.copy(velocity).clampLength(0,PROP_PHYSICS.maxSpeed);
    this.angular.copy(angular).clampLength(0,PROP_PHYSICS.maxAngular);
  }
  /** The prop frame's world matrix (origin where the prop's own origin is). */
  matrix(out=new THREE.Matrix4()):THREE.Matrix4{
    const origin=this.centre.clone().applyQuaternion(this.quaternion).negate().add(this.position);
    return out.compose(origin,this.quaternion,new THREE.Vector3(1,1,1));
  }
  /** Applies a world impulse `j` at world offset `r` from the centre of mass. */
  private impulse(j:THREE.Vector3,r:THREE.Vector3):void{
    this.velocity.addScaledVector(j,this.invMass);
    this.angular.add(this.applyInvInertia(r.clone().cross(j)));
  }
  /** I^-1 (world) applied to a world vector. */
  private applyInvInertia(v:THREE.Vector3):THREE.Vector3{
    const inv=this.quaternion.clone().invert();
    const local=v.clone().applyQuaternion(inv);
    local.multiply(this.invInertia);
    return local.applyQuaternion(this.quaternion);
  }
  /** The effective inverse mass of a contact at `r` along `n`. */
  private effective(r:THREE.Vector3,n:THREE.Vector3):number{
    const rn=r.clone().cross(n);
    return this.invMass+this.applyInvInertia(rn).cross(r).dot(n);
  }
  /** `floor`: the ground's height under a point (world). */
  step(dt:number,floor:number|FloorAt):void{
    if(this.asleep||!(dt>0))return;
    const floorAt=typeof floor==="number"?()=>floor:floor;
    this.floorY=floorAt(this.position.x,this.position.z);
    const c=PROP_PHYSICS;
    this.carry=Math.min(this.carry+dt,.1);
    while(this.carry>=c.step){this.carry-=c.step;this.sub(c.step,floorAt);}
  }
  private sub(h:number,floorAt:FloorAt):void{
    const c=PROP_PHYSICS;
    this.velocity.y-=c.gravity*h;
    this.velocity.multiplyScalar(Math.max(0,1-c.linearDamping*h));
    this.position.addScaledVector(this.velocity,h);
    const w=this.angular.length();
    if(w>1e-9){
      const dq=new THREE.Quaternion().setFromAxisAngle(this.angular.clone().divideScalar(w),w*h);
      this.quaternion.premultiply(dq).normalize();
    }
    if(this.grip&&this.grip.strength>0)this.held_(h);
    const up=new THREE.Vector3(0,1,0);
    let touching=false,near=false,deepest=0;
    const angles:number[]=[];
    const walled=this.offWall(floorAt);
    for(const p of this.points){
      const r=p.clone().applyQuaternion(this.quaternion);
      if(walled&&this.inWall(r,floorAt))continue;
      const y=this.position.y+r.y,floorY=floorAt(this.position.x+r.x,this.position.z+r.z);
      // (Resting contact flickers between sub-steps: within a few mm counts.)
      if(y<floorY+.005){near=true;angles.push(Math.atan2(r.z,r.x));}
      if(y>=floorY)continue;
      touching=true;deepest=Math.max(deepest,floorY-y);
      const vp=this.velocity.clone().add(this.angular.clone().cross(r));
      const vn=vp.y;
      if(vn>=0)continue;
      if(this.landedAt===null)this.landedAt=-vn;
      const jn=-(1+(vn<-.5?c.restitution:0))*vn/this.effective(r,up);
      this.impulse(up.clone().multiplyScalar(jn),r);
      // Friction against the sliding part of the contact's velocity.
      const after=this.velocity.clone().add(this.angular.clone().cross(r));
      const vt=after.setY(0);
      const speed=vt.length();
      if(speed>1e-6){
        const t=vt.divideScalar(speed);
        const jt=Math.min(speed/this.effective(r,t),c.friction*jn);
        this.impulse(t.multiplyScalar(-jt),r);
      }
    }
    // Out of the floor (positional correction, no added energy).
    if(deepest>0)this.position.y+=deepest;
    if(touching)this.angular.multiplyScalar(Math.max(0,1-c.angularDamping*4*h));
    else this.angular.multiplyScalar(Math.max(0,1-c.angularDamping*h));
    // Settling on the floor (barely moving): the rocking between corners
    // that sequential contact impulses leave dies out quickly; only where
    // it stands (its centre of mass over its contacts), never a slow topple
    // off an edge held up by damping.
    const supported=near&&standsOn(angles);
    if(supported&&this.velocity.length()<c.sleepSpeed*2)this.angular.multiplyScalar(Math.max(0,1-c.restingSpinDamping*h));
    // At rest: on the floor and visibly still (the centre within 3 mm and
    // the turn within 1 deg) for sleepSeconds; sub-step contact noise in the
    // velocities does not count.
    // (Its speeds are left out: contact impulses flicker them on a prop that
    // stays put; still for this long, it cannot be mid-bounce.)
    if(supported&&this.restAt&&
      this.position.distanceTo(this.restAt.p)<.003&&this.quaternion.angleTo(this.restAt.q)<.017){
      this.quiet+=h;
      if(this.quiet>=c.sleepSeconds){this.asleep=true;this.velocity.set(0,0,0);this.angular.set(0,0,0);}
    }else{this.quiet=0;this.restAt={p:this.position.clone(),q:this.quaternion.clone()};}
  }
  /** How far the ground is over a point at `r` from the centre: a wall. */
  private inWall(r:THREE.Vector3,floorAt:FloorAt):boolean{
    return floorAt(this.position.x+r.x,this.position.z+r.z)-this.position.y-r.y>PROP_PHYSICS.wall;
  }
  /** Part of it in the face of a cliff and part clear of it: out it goes, by
   * the way from the one to the other, and falls on. (All of it under the
   * ground has no such way: that is a floor.) */
  private offWall(floorAt:FloorAt):boolean{
    const c=PROP_PHYSICS,n=new THREE.Vector3(),clear=new THREE.Vector3(),within:THREE.Vector3[]=[];
    for(const p of this.points){
      const r=p.clone().applyQuaternion(this.quaternion);
      if(this.inWall(r,floorAt)){within.push(r);n.sub(r);}else clear.add(r);
    }
    const free=this.points.length-within.length;
    if(!within.length||!free)return false;
    n.divideScalar(within.length).add(clear.divideScalar(free)).setY(0);
    if(n.lengthSq()<1e-6)return false;
    n.normalize();
    let deep=0,at=within[0]!;
    for(const r of within){
      const p=r.clone();let d=0;
      while(d<1&&this.inWall(p,floorAt)){d+=.04;p.addScaledVector(n,.04);}
      if(d>deep){deep=d;at=r;}
    }
    this.position.addScaledVector(n,Math.min(deep,c.wallStep));
    const v=this.velocity.clone().add(this.angular.clone().cross(at)),vn=v.dot(n);
    if(vn<0){
      const jn=-vn/this.effective(at,n);
      this.impulse(n.clone().multiplyScalar(jn),at);
      const along=v.addScaledVector(n,-vn),speed=along.length();
      if(speed>1e-6){
        along.divideScalar(speed);
        this.impulse(along.multiplyScalar(-Math.min(speed/this.effective(at,along),c.wallFriction*jn)),at);
      }
    }
    return true;
  }
  /** One sub-step of the loosening grip: the grip point's velocity toward
   * the hand's (soft, by strength), and its turn toward the hand's. */
  private held_(h:number):void{
    const g=this.grip!,c=PROP_PHYSICS,s=g.strength;
    // The hand moves on through the frame (its velocity), not in a jump.
    g.at.addScaledVector(g.velocity,h);
    const r=g.local.clone().sub(this.centre).applyQuaternion(this.quaternion);
    const point=this.position.clone().add(r);
    const want=g.velocity.clone().addScaledVector(g.at.clone().sub(point),1/c.gripTau);
    for(let i=0;i<2;i++)for(const axis of AXES){
      const now=this.velocity.clone().add(this.angular.clone().cross(r)).dot(axis);
      const j=(want.dot(axis)-now)/this.effective(r,axis)*s;
      this.impulse(axis.clone().multiplyScalar(j),r);
    }
    const dq=g.q.clone().multiply(this.quaternion.clone().invert());
    if(dq.w<0)dq.set(-dq.x,-dq.y,-dq.z,-dq.w);
    const sn=Math.sqrt(Math.max(0,1-dq.w*dq.w)),err=new THREE.Vector3();
    if(sn>1e-6)err.set(dq.x/sn,dq.y/sn,dq.z/sn).multiplyScalar(2*Math.acos(Math.min(1,dq.w)));
    const target=g.angular.clone().addScaledVector(err,c.twistRate*.25);
    this.angular.lerp(target,1-Math.exp(-c.twistRate*s*s*h));
  }
}
const AXES=[new THREE.Vector3(1,0,0),new THREE.Vector3(0,1,0),new THREE.Vector3(0,0,1)];

/** Whether a centre of mass stands over its floor contacts: the contacts'
 * directions around it (seen from above) leave no gap of half a turn or
 * more, so it is inside their outline (a thin blade on its guard and tip
 * included; balanced on one edge, never). */
function standsOn(angles:number[]):boolean{
  if(angles.length<3)return false;
  const a=[...angles].sort((x,y)=>x-y);
  let gap=a[0]!+2*Math.PI-a[a.length-1]!;
  for(let i=1;i<a.length;i++)gap=Math.max(gap,a[i]!-a[i-1]!);
  return gap<Math.PI-.005;
}

/** A prop's box in its own frame, from its meshes (local geometry bounds). */
export function localBox(object:THREE.Object3D):THREE.Box3{
  object.updateWorldMatrix(true,true);
  const inverse=object.matrixWorld.clone().invert();
  const box=new THREE.Box3(),part=new THREE.Box3(),m=new THREE.Matrix4();
  object.traverseVisible(o=>{
    const mesh=o as THREE.Mesh;
    if(!mesh.isMesh||!mesh.geometry||!mesh.visible)return;
    if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
    if(!mesh.geometry.boundingBox)return;
    part.copy(mesh.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(inverse,mesh.matrixWorld));
    box.union(part);
  });
  return box;
}

/** Directions the outermost mesh points are taken along (localPoints). */
const HULL_DIRECTIONS:THREE.Vector3[]=(()=>{
  const out:THREE.Vector3[]=[];
  for(const x of [-1,0,1])for(const y of [-1,0,1])for(const z of [-1,0,1])
    if(x||y||z)out.push(new THREE.Vector3(x,y,z).normalize());
  return out;
})();
/**
 * 6d stage D: where a prop can touch the floor, in its own frame: its
 * meshes' outermost vertices along 26 directions, and along its long axis
 * every `spacing` m the vertices furthest out across it (a curved bow's
 * limbs, a blade's edge), so it rests on its own shape, not its box.
 */
export function localPoints(object:THREE.Object3D,box:THREE.Box3,spacing=.08):THREE.Vector3[]{
  object.updateWorldMatrix(true,true);
  const inverse=object.matrixWorld.clone().invert();
  const verts:THREE.Vector3[]=[];
  const m=new THREE.Matrix4();
  object.traverseVisible(o=>{
    const mesh=o as THREE.Mesh;
    const pos=mesh.isMesh&&mesh.visible?mesh.geometry?.getAttribute("position"):undefined;
    if(!pos)return;
    m.multiplyMatrices(inverse,mesh.matrixWorld);
    const step=Math.max(1,Math.floor(pos.count/4000));
    for(let i=0;i<pos.count;i+=step)verts.push(new THREE.Vector3().fromBufferAttribute(pos,i).applyMatrix4(m));
  });
  if(!verts.length)return [];
  const out=new Set<THREE.Vector3>();
  const c=box.getCenter(new THREE.Vector3());
  for(const d of HULL_DIRECTIONS){
    let best=verts[0]!,score=-Infinity;
    for(const v of verts){const s=v.x*d.x+v.y*d.y+v.z*d.z;if(s>score){score=s;best=v;}}
    out.add(best);
  }
  const size=box.getSize(new THREE.Vector3());
  const axis=size.x>=size.y&&size.x>=size.z?0:size.y>=size.z?1:2;
  const across=[0,1,2].filter(i=>i!==axis);
  const lo=box.min.getComponent(axis),n=Math.max(1,Math.ceil(size.getComponent(axis)/spacing));
  const bins:THREE.Vector3[][]=Array.from({length:n},()=>[]);
  for(const v of verts)bins[Math.min(n-1,Math.floor((v.getComponent(axis)-lo)/spacing))]!.push(v);
  for(const bin of bins){
    if(!bin.length)continue;
    for(const k of across)for(const sign of [-1,1]){
      let best=bin[0]!,score=-Infinity;
      for(const v of bin){const s=(v.getComponent(k)-c.getComponent(k))*sign;if(s>score){score=s;best=v;}}
      out.add(best);
    }
  }
  return [...out].map(v=>v.clone());
}
