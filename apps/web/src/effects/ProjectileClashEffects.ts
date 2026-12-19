import * as THREE from "three";
import { createArrowVisual, ARROW_TIP_OFFSET } from "./ArrowVisual";
import {
  appendTrajectorySegment, sampleTrajectory, type ProjectileTrajectory, type ProjectileClashVerdict,
} from "@trilok/combat";

/** An embedded projectile belongs to a defender and may expire after a number of turns. */
export interface EmbeddedArrowRetention {
  readonly ownerId?: string;
  /** Null/omitted means the arrow stays for the rest of the encounter. */
  readonly expiresAtTurn?: number | null;
}
interface EmbeddedArrow {
  readonly root: THREE.Group;
  readonly ownerId: string | null;
  readonly expiresAtTurn: number | null;
}

interface Flight {
  id: string | null;
  readonly root: THREE.Group;
  readonly trail: THREE.Line;
  readonly from: THREE.Vector3;
  readonly to: THREE.Vector3;
  readonly point: THREE.Vector3;
  readonly direction: THREE.Vector3;
  start: number;
  duration: number;
  flying: boolean;
  trajectory: ProjectileTrajectory | null;
  /** Phase 4: a missed arrow stuck in the ground since (ms); the slot
   * returns to the pool once it has faded. */
  lodgedAt: number | null;
}
/**
 * C6.6 Phase 4 (owner, 12 Dec): arrows are pooled; a missed one is a pool
 * slot until it is done. maxFlights: the pool's size at most (it starts at
 * two, never more than two in the air, and grows only for arrows lodged in
 * the ground; full, the oldest lodged arrow is recycled). A missed arrow back to the pool once farther than
 * farMeters past the arena's edge (out of the fight's view) or after
 * flightMs in the air; stuck in the ground, it stays lodgedMs, then fades
 * over fadeMs and returns.
 */
export const PROJECTILE_POOL_CONFIG={maxFlights:6,farMeters:12,flightMs:3000,lodgedMs:4000,fadeMs:600,groundDepth:.18};
function createFlight(color: number): Flight {
  const root=createArrowVisual({feathers:color===0x9de3d7?0x8ac6ba:0xe2d8bc});
  root.visible=false;
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.BufferAttribute(new Float32Array(9*3),3));
  const trail=new THREE.Line(geo,new THREE.LineBasicMaterial({
    color,transparent:true,opacity:.54,depthWrite:false,
  }));
  trail.visible=false;
  return {
    id:null,root,trail,from:new THREE.Vector3(),to:new THREE.Vector3(),
    point:new THREE.Vector3(),direction:new THREE.Vector3(),
    start:0,duration:1,flying:false,trajectory:null,lodgedAt:null,
  };
}
/** Fades a pooled arrow (its own materials: createArrowVisual makes them per arrow). */
function setOpacity(root:THREE.Object3D,opacity:number):void{
  root.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return;
    for(const m of Array.isArray(o.material)?o.material:[o.material]){
      m.transparent=opacity<1;m.opacity=opacity;m.depthWrite=opacity>=1;
    }
  });
}
/**
 * Two stable, pooled in-flight projectile identities; independent attached
 * arrows are retained in a bounded wound history. A surviving interception
 * continues with its SAME mesh and ID. Pure domain decides outcomes.
 * Retiring a flight never discards a previously lodged wound.
 */
export class ProjectileClashEffects {
  private readonly group=new THREE.Group();
  private readonly flights: Flight[]=[
    createFlight(0xf2dcae),createFlight(0x9de3d7),
  ];
  private readonly up=new THREE.Vector3(0,1,0);
  private readonly ringMaterial=new THREE.MeshBasicMaterial({
    color:0xffedbf,transparent:true,opacity:0,depthWrite:false,
    blending:THREE.AdditiveBlending,
  });
  private readonly ring=new THREE.Mesh(new THREE.TorusGeometry(.27,.055,7,20),this.ringMaterial);
  private readonly shards: THREE.Mesh[]=[];
  private burstAt=-1;
  private readonly burstPoint=new THREE.Vector3();
  private readonly temp=new THREE.Vector3();
  private readonly embedded: EmbeddedArrow[]=[];
  private static readonly MAX_EMBEDDED=16;
  /** C6.6 human-size fighters: arrow visuals and clash sparks at their
   * scale (1 for the proxies). */
  private effectScale=1;
  private readonly arrowScale=new THREE.Vector3(1,1,1);
  /** Clash rings and sparks only (the arrows keep their size). */
  setEffectScale(effect:number):void{
    if(!(effect>0))throw new Error("Invalid effect scale.");
    this.effectScale=effect;
  }
  setScale(effect:number,arrow:THREE.Vector3=new THREE.Vector3(1,1,1)):void {
    if(!(effect>0)||![arrow.x,arrow.y,arrow.z].every(v=>v>0))throw new Error("Invalid effect scale.");
    this.effectScale=effect;
    this.arrowScale.copy(arrow);
    for(const f of this.flights)f.root.scale.copy(arrow);
  }
  private get tipOffset():number{return ARROW_TIP_OFFSET*this.arrowScale.y;}
  get embeddedCount():number { return this.embedded.length; }
  embeddedCountFor(ownerId:string):number {
    return this.embedded.filter(item=>item.ownerId===ownerId).length;
  }

  constructor(scene: THREE.Scene) {
    for(const f of this.flights)this.group.add(f.root,f.trail);
    this.ring.visible=false;
    this.group.add(this.ring);
    const material=new THREE.MeshBasicMaterial({
      color:0xf6dc9b,transparent:true,opacity:.94,depthWrite:false,
      blending:THREE.AdditiveBlending,
    });
    const geometry=new THREE.TetrahedronGeometry(.09,0);
    for(let i=0;i<8;i++){
      const shard=new THREE.Mesh(geometry,material);
      shard.visible=false;
      this.group.add(shard);
      this.shards.push(shard);
    }
    scene.add(this.group);
  }
  private find(id:string):Flight | undefined{return this.flights.find(f=>f.id===id);}
  private acquire(id:string):Flight{
    const existing=this.find(id);
    if(existing)return existing;
    let free=this.flights.find(f=>(f.id===null || !f.flying)&&f.lodgedAt===null);
    // Two arrows in the air at most (the clash model's two identities); the
    // pool grows only for arrows already lodged in the ground.
    if(!free&&this.flights.filter(f=>f.flying).length>=2)
      throw new Error("Only two concurrent clash projectiles are supported.");
    if(!free&&this.flights.length<PROJECTILE_POOL_CONFIG.maxFlights){
      free=createFlight(this.flights.length%2?0x9de3d7:0xf2dcae);
      free.root.scale.copy(this.arrowScale);
      this.flights.push(free);this.group.add(free.root,free.trail);
    }
    if(!free){
      // Every slot busy: the arrow lodged longest goes back first.
      const lodged=this.flights.filter(f=>f.lodgedAt!==null).sort((a,b)=>a.lodgedAt!-b.lodgedAt!)[0];
      if(lodged){this.release(lodged);free=lodged;}
    }
    if(!free)throw new Error("Only two concurrent clash projectiles are supported.");
    free.id=id;return free;
  }
  launch(id:string,from:THREE.Vector3,to:THREE.Vector3,start:number,duration:number):void{
    if(!id || !Number.isFinite(duration) || duration<=0)throw new Error("Invalid projectile flight.");
    const f=this.acquire(id);
    f.from.copy(from); f.to.copy(to);
    f.start=start; f.duration=duration; f.flying=true;
    f.trajectory=null;
    f.root.visible=f.trail.visible=true;
    this.place(f,start);
  }
  /** Renderer consumes the same mathematical trajectory as the combat domain. */
  launchTrajectory(id:string,path:ProjectileTrajectory,now:number):void {
    const f=this.acquire(id);
    f.trajectory=path;
    f.start=path.kind==="ballistic"?path.startTick:path.segments[0]!.startTick;
    f.duration=1;
    f.flying=true;
    f.root.visible=f.trail.visible=true;
    this.place(f,now);
  }

  /**
   * Redirect a previously launched projectile from its current position.
   * This operation retains the same ID and mesh instance.
   */
  /** C6.6: a dodged arrow flies on past where the target was (along its
   * flight at the moment) and is gone after `meters`; it does not stop in
   * mid air. */
  flyPast(id:string,at:number,meters=10,durationMs=420):void{
    const f=this.find(id);
    if(!f||!f.flying)return;
    const here=this.position(id,at,new THREE.Vector3());
    const before=this.position(id,Math.max(f.start,at-30),new THREE.Vector3());
    const direction=here.clone().sub(before);
    if(direction.lengthSq()<1e-8)direction.copy(f.to).sub(f.from);
    if(direction.lengthSq()<1e-8){this.stop(id);return;}
    direction.normalize();
    this.launch(id,here,here.clone().addScaledVector(direction,meters),at,durationMs);
    this.passing.add(f);
  }
  private readonly passing=new Set<Flight>();
  /**
   * C6.6 Phase 4 (owner, 12 Dec: "if the arrow had actually missed, it
   * would have flown past and hit the ground"): a missed arrow keeps its own
   * flight (speed and drop; gravity is added if its path had none) until it
   * meets the ground, and sticks there (a temporary lodged arrow, gone at
   * `expiresAtTurn`). One flying off far past the arena is gone after
   * `maxMs`. A straight (non-trajectory) flight flies past as before.
   */
  flyOn(id:string,at:number,arena:{readonly groundY:number;readonly center:THREE.Vector3;readonly radius:number}):void{
    const f=this.find(id);
    if(!f||!f.flying)return;
    if(!f.trajectory){this.flyPast(id,at);return;}
    const sample=sampleTrajectory(f.trajectory,at);
    const segments=f.trajectory.kind==="ballistic"?[f.trajectory]:f.trajectory.segments;
    const last=segments[segments.length-1]!;
    if(last.acceleration.y>-1&&at>last.startTick)
      f.trajectory=appendTrajectorySegment(f.trajectory,at,sample.velocity,{x:0,y:-9.81,z:0});
    this.landing.set(f,{...arena,until:at+PROJECTILE_POOL_CONFIG.flightMs});
  }
  private readonly landing=new Map<Flight,{groundY:number;center:THREE.Vector3;radius:number;until:number}>();
  /** Back to the pool: hidden, unaddressed, opaque again. */
  private release(f:Flight):void{
    this.landing.delete(f);this.passing.delete(f);
    f.id=null;f.flying=false;f.trajectory=null;f.lodgedAt=null;
    f.root.visible=f.trail.visible=false;
    setOpacity(f.root,1);
  }
  /** Flights in use (flying or lodged) and the pool's size (review metrics). */
  get poolState():{inUse:number;lodged:number;size:number}{
    return {inUse:this.flights.filter(f=>f.flying||f.lodgedAt!==null).length,
      lodged:this.flights.filter(f=>f.lodgedAt!==null).length,size:this.flights.length};
  }
  continue(id:string,to:THREE.Vector3,at:number,duration:number):void{
    const f=this.find(id);
    if(!f || !f.flying)throw new Error("Cannot continue missing projectile: "+id);
    // The visual mesh is shifted behind the tip. Continuation must use
    // the trajectory's reference point, never its rendered shaft center.
    this.position(id,at,this.temp);
    this.launch(id,this.temp,to,at,duration);
  }
  position(id:string,at:number,target=new THREE.Vector3()):THREE.Vector3{
    const f=this.find(id);
    if(!f || !f.flying)throw new Error("No in-flight projectile: "+id);
    const t=Math.min(1,Math.max(0,(at-f.start)/f.duration));
    if(f.trajectory){
      const position=sampleTrajectory(f.trajectory,at).position;
      return target.set(position.x,position.y,position.z);
    }
    return target.copy(f.from).lerp(f.to,t);
  }
  /** Transfer the original in-flight arrow mesh to the actual struck bone.
   * A new pooled flight slot is prepared for future attacks; the embedded
   * visual is never a guessed replacement arrow or detached particle.
   */
  embed(id:string,anchor:THREE.Object3D,contact:THREE.Vector3,
    velocity:THREE.Vector3,depth=.12,
    retention:EmbeddedArrowRetention={}):boolean {
    const expiresAtTurn=retention.expiresAtTurn??null;
    if(expiresAtTurn!==null && (!Number.isSafeInteger(expiresAtTurn) ||
        expiresAtTurn<1))throw new Error("Invalid lodged arrow expiry turn.");
    const index=this.flights.findIndex(f=>f.id===id && f.flying);
    if(index<0 || velocity.lengthSq()<.000001)return false;
    const flight=this.flights[index]!;
    const direction=velocity.clone().normalize();
    flight.root.position.copy(contact).addScaledVector(direction,
      -(ARROW_TIP_OFFSET-depth)*this.arrowScale.y);
    flight.root.quaternion.setFromUnitVectors(this.up,direction);
    flight.root.updateWorldMatrix(true,false);
    anchor.updateWorldMatrix(true,false);
    anchor.attach(flight.root);
    flight.trail.removeFromParent();
    flight.trail.geometry.dispose();
    (flight.trail.material as THREE.Material).dispose();
    this.embedded.push({
      root:flight.root,ownerId:retention.ownerId??null,expiresAtTurn,
    });
    if(this.embedded.length>ProjectileClashEffects.MAX_EMBEDDED){
      // Preserve severe wounds where possible: retire the oldest temporary
      // arrow before an encounter-long trophy. The bound protects mobile GPUs.
      const temporary=this.embedded.findIndex(item=>item.expiresAtTurn!==null);
      const [oldest]=this.embedded.splice(temporary>=0?temporary:0,1);
      this.disposeEmbedded(oldest!.root);
    }
    const replacement=createFlight(index===0?0xf2dcae:0x9de3d7);
    replacement.root.scale.copy(this.arrowScale);
    this.flights[index]=replacement;
    this.group.add(replacement.root,replacement.trail);
    return true;
  }
  private disposeEmbedded(root:THREE.Group):void {
    root.traverse(object=>{
      if(!(object instanceof THREE.Mesh))return;
      object.geometry.dispose();
      (object.material as THREE.Material).dispose();
    });
    root.removeFromParent();
  }
  /** Called by the encounter clock. Expires only temporary arrows. */
  expireTurn(turn:number):number {
    if(!Number.isSafeInteger(turn)||turn<1)throw new Error("Invalid turn number.");
    let removed=0;
    for(let i=this.embedded.length-1;i>=0;i--){
      const item=this.embedded[i]!;
      if(item.expiresAtTurn!==null && turn>=item.expiresAtTurn){
        this.disposeEmbedded(item.root);
        this.embedded.splice(i,1);
        removed++;
      }
    }
    return removed;
  }
  clearEmbedded():void {
    for(const item of this.embedded)this.disposeEmbedded(item.root);
    this.embedded.length=0;
  }
  stop(id:string):void{
    const f=this.find(id);
    if(!f)return;
    this.passing.delete(f);this.landing.delete(f);
    f.flying=false;f.id=null;f.trajectory=null;
    f.root.visible=f.trail.visible=false;
  }
  clash(
    incomingId:string,interceptorId:string,
    verdict:ProjectileClashVerdict,point:THREE.Vector3,at:number,
  ):void{
    // The stronger arrow survives the collision as the exact same visual.
    if(verdict!=="incoming_survives")this.stop(incomingId);
    if(verdict!=="interceptor_survives")this.stop(interceptorId);
    this.burstPoint.copy(point);this.burstAt=at;
    this.ring.position.copy(point);this.ring.scale.setScalar(.3*this.effectScale);
    this.ring.visible=true;
    this.ring.lookAt(point.x,point.y,point.z+1);
    this.ringMaterial.opacity=1;
    for(let i=0;i<this.shards.length;i++){
      const shard=this.shards[i]!;
      shard.visible=true;
      shard.position.copy(point);
      shard.rotation.set(i*.35,i*.7,0);
    }
  }
  /** New action: retire shots and clash sparks, but preserve old wounds. */
  clearActive():void{
    for(const f of this.flights)this.release(f);
    this.burstAt=-1;this.ring.visible=false;
    for(const shard of this.shards)shard.visible=false;
  }
  /** Restart/dispose: forget both active shots and wound history. */
  clear():void{
    this.clearActive();
    this.clearEmbedded();
  }
  private place(f:Flight,now:number):void{
    if(f.trajectory){
      const sample=sampleTrajectory(f.trajectory,now);
      f.direction.set(sample.velocity.x,sample.velocity.y,sample.velocity.z).normalize();
      f.root.position.set(sample.position.x,sample.position.y,sample.position.z)
        .addScaledVector(f.direction,-this.tipOffset);
    }else{
      const t=Math.min(1,Math.max(0,(now-f.start)/f.duration));
      f.direction.copy(f.to).sub(f.from).normalize();
      f.root.position.copy(f.from).lerp(f.to,t)
        .addScaledVector(f.direction,-this.tipOffset);
    }
    f.root.quaternion.setFromUnitVectors(this.up,f.direction);
  }
  update(now:number):void{
    for(const f of this.flights){
      if(f.lodgedAt!==null){
        const fade=(now-f.lodgedAt-PROJECTILE_POOL_CONFIG.lodgedMs)/PROJECTILE_POOL_CONFIG.fadeMs;
        if(fade>=1)this.release(f);
        else if(fade>0)setOpacity(f.root,1-fade);
        continue;
      }
      if(!f.flying)continue;
      this.place(f,now);
      const t=Math.min(1,Math.max(0,(now-f.start)/f.duration));
      const positions=f.trail.geometry.getAttribute("position") as THREE.BufferAttribute;
      for(let i=0;i<9;i++){
        const t0=Math.max(0,t-(8-i)*.015);
        if(f.trajectory){
          const pos=sampleTrajectory(f.trajectory,Math.max(f.start,now-(8-i)*14)).position;
          f.point.set(pos.x,pos.y,pos.z);
        }else{
          f.point.copy(f.from).lerp(f.to,t0);
        }
        positions.setXYZ(i,f.point.x,f.point.y,f.point.z);
      }
      positions.needsUpdate=true;
      // A missed arrow lands: it sticks in the ground where its flight meets
      // it (the same pooled mesh); one far off past the arena, or in the air
      // too long, goes straight back to the pool.
      const land=this.landing.get(f);
      if(land&&f.trajectory){
        const sample=sampleTrajectory(f.trajectory,now);
        const p=sample.position;
        const v=new THREE.Vector3(sample.velocity.x,sample.velocity.y,sample.velocity.z);
        if(p.y<=land.groundY&&v.y<0){
          // Back along the flight to the ground plane (a slow frame overshoots).
          const back=(land.groundY-p.y)/v.y;
          const contact=new THREE.Vector3(p.x,p.y,p.z).addScaledVector(v,back);contact.y=land.groundY;
          const dir=v.normalize();
          f.root.position.copy(contact).addScaledVector(dir,PROJECTILE_POOL_CONFIG.groundDepth-this.tipOffset);
          f.root.quaternion.setFromUnitVectors(this.up,dir);
          f.trail.visible=false;
          this.landing.delete(f);
          f.flying=false;f.id=null;f.trajectory=null;f.lodgedAt=now;
          continue;
        }
        if(Math.hypot(p.x-land.center.x,p.z-land.center.z)>land.radius+PROJECTILE_POOL_CONFIG.farMeters||now>=land.until){
          this.release(f);
          continue;
        }
      }
      // A dodged arrow is gone once it has flown on past.
      if(this.passing.has(f)&&t>=1){
        this.passing.delete(f);
        f.flying=false;f.id=null;f.trajectory=null;
        f.root.visible=f.trail.visible=false;
        continue;
      }
      // Stop only once the impact resolver has consumed the flight. At t=1
      // the arrow stays at its destination for slow frames/reaction grace.
    }
    if(this.burstAt<0)return;
    const t=Math.min(1,(now-this.burstAt)/430);
    this.ring.visible=t<1;
    this.ring.scale.setScalar((.3+t*3.7)*this.effectScale);
    this.ringMaterial.opacity=(1-t)*.9;
    for(let i=0;i<this.shards.length;i++){
      const shard=this.shards[i]!;
      shard.visible=t<1;
      const angle=i*Math.PI*2/this.shards.length;
      const radius=t*1.4*this.effectScale;
      shard.position.set(this.burstPoint.x+Math.cos(angle)*radius,
        this.burstPoint.y+Math.sin(angle*1.5)*radius,
        this.burstPoint.z+Math.sin(angle)*radius);
      shard.scale.setScalar(Math.max(.08,1-t)*this.effectScale);
    }
    if(t>=1)this.burstAt=-1;
  }
  dispose():void{
    this.clearEmbedded();
    for(const f of this.flights){
      f.root.traverse(object=>{
        if(!(object instanceof THREE.Mesh))return;
        object.geometry.dispose();
        (object.material as THREE.Material).dispose();
      });
      f.trail.geometry.dispose();
      (f.trail.material as THREE.Material).dispose();
    }
    this.ring.geometry.dispose();
    this.ringMaterial.dispose();
    if(this.shards.length){
      this.shards[0]!.geometry.dispose();
      (this.shards[0]!.material as THREE.Material).dispose();
    }
    this.group.removeFromParent();
  }
}
