import {airUniforms,refraction,type AirWake} from "./AirWake";
import * as THREE from "three";
import type {SlopeGround} from "../movement/Slope";
import {firstGroundContact} from "../combat/ArrowGround";
import {RigidProp,localBox} from "../actors/LabPropPhysics";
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
  root: THREE.Group;
  readonly trail: THREE.Mesh;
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
  /** Looked at for the ground up to this tick, and when it met it. */
  swept: number;
  met: number | null;
}
/**
 * C6.6 Phase 4 (owner, 12 Dec): arrows are pooled; a missed one is a pool
 * slot until it is done. maxFlights: the pool's size at most (it starts at
 * two, never more than two in the air, and grows only for arrows left on
 * the ground), lodgedMs/fadeMs: how long one stays there, then fades. A
 * missed arrow goes back to the pool once farther than farMeters past the
 * arena's edge or after flightMs. perBody (owner, 25 Dec): an arrow in a
 * body stays for the fight, this many at most, then the oldest is used again.
 */
export const PROJECTILE_POOL_CONFIG={maxFlights:14,perBody:16,lodgedMs:12000,fadeMs:1400,farMeters:12,flightMs:3000,groundDepth:.18};
/** A shaft that has just stuck shivers about its point (degrees, Hz, s), and
 * is as thick as it is (flying, it is drawn thicker, to be seen). */
const LODGED={girth:.5,degrees:3.2,hz:21,seconds:.5};
/** The way an arrow goes on in flesh: one that only grazes the skin turns in
 * (its point catches), or it would lie along it, its head in the open.
 * `out`: the skin's normal. */
export function digsIn(velocity:THREE.Vector3,out:THREE.Vector3,least=.62):THREE.Vector3{
  const n=out.clone().normalize().negate(),along=velocity.clone().projectOnPlane(n);
  if(velocity.dot(n)>=least*velocity.length()||along.lengthSq()<1e-9)return velocity.clone();
  return along.setLength(Math.sqrt(1-least*least)).addScaledVector(n,least).multiplyScalar(velocity.length());
}
/** 7c: an arrow knocked aside: the share of its speed into the guard that
 * bounces back, the share of the rest it keeps, how fast that leaves it at
 * least and at most, a little up (m/s), and its tumble (rad/s). */
export const ARROW_KNOCK={bounce:.3,keeps:.12,mps:{min:2.5,max:5.5},liftMps:1.2,spin:9};
function makeWake(color:number,air?:AirWake){
  const geo=new THREE.BufferGeometry();
  const uv=[],indices=[];
  for(let i=0;i<9;i++){
    const j=i*2;
    uv.push(i/8,0,i/8,1);
    if(i)indices.push(j-2,j-1,j,j,j-1,j+1);
  }
  geo.setIndex(indices).setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute("position",new THREE.BufferAttribute(new Float32Array(18*3),3).setUsage(THREE.DynamicDrawUsage));
  const trail=new THREE.Mesh(geo,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    uniforms:{...airUniforms(),fade:{value:1},clock:{value:0},direction:{value:new THREE.Vector3()},tint:{value:new THREE.Color(color)}},
    vertexShader:`uniform vec3 direction; varying vec2 strip;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        vec2 d=(mat3(modelViewMatrix)*direction).xy;
        p.xy+=normalize(vec2(-d.y,d.x)+vec2(.00001,0.))*(uv.y-.5)*max(.17,-p.z*.025)*(.56+.44*uv.x);
        gl_Position=projectionMatrix*p;strip=uv;
      }`,
    fragmentShader:refraction+`varying vec2 strip; uniform vec3 tint;uniform float clock,fade;
      void main(){
        float t=strip.x,y=strip.y*2.-1.;
        float phase=t*25.-clock*.035;
        float ripple=sin(phase)+.35*sin(phase*1.74);
        float tipFade=1.-smoothstep(.91,1.,t);
        float envelope=smoothstep(.0,.4,t)*fade*tipFade;
        float core=exp(-abs(y)*11.)*(.45+.55*t);
        float helix=exp(-abs(y-.44*sin(phase))*23.)+exp(-abs(y+.37*cos(phase))*29.);
        float shear=exp(-abs(y-.16*ripple)*3.);
        vec2 gradient=vec2(dFdx(y),dFdy(y));
        vec2 n=gradient/max(.00001,length(gradient));
        float lateral=1.-smoothstep(.72,1.,abs(y));
        float a=(core+.28*helix+.17*shear)*envelope*lateral;
        gl_FragColor=vec4(mix(tint,vec3(1.),core),min(.96,a));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor=refractScene(gl_FragColor,n*(3.*ripple+sign(y)*2.),
          envelope*(1.-smoothstep(.15,.98,abs(y))));
      }`,
  }));
  trail.name="Arrow air wake";trail.frustumCulled=false;trail.visible=false;
  air?.attach(trail);
  return trail;
}
/** Fades an arrow with a material of its own, for as long as it fades (the
 * others share theirs). */
function setOpacity(root:THREE.Object3D,opacity:number):void{
  const mesh=root.children[0] as THREE.Mesh,own=mesh.userData.shared as THREE.Material|undefined;
  if(opacity<1){
    if(!own){mesh.userData.shared=mesh.material;mesh.material=(mesh.material as THREE.Material).clone();(mesh.material as THREE.Material).transparent=true;}
    (mesh.material as THREE.Material).opacity=opacity;
  }else if(own){(mesh.material as THREE.Material).dispose();mesh.material=own;delete mesh.userData.shared;}
}
function createFlight(color: number,air?:AirWake): Flight {
  const root=createArrowVisual({feathers:color===0x9de3d7?0x8ac6ba:0xe2d8bc});
  root.visible=false;
  const trail=makeWake(color,air);
  return {
    id:null,root,trail,from:new THREE.Vector3(),to:new THREE.Vector3(),
    point:new THREE.Vector3(),direction:new THREE.Vector3(),
    start:0,duration:1,flying:false,trajectory:null,lodgedAt:null,swept:0,met:null,
  };
}
/**
 * Two stable, pooled in-flight projectile identities; independent attached
 * arrows are retained in a bounded wound history. A surviving interception
 * continues with its SAME mesh and ID. Pure domain decides outcomes.
 * Retiring a flight never discards a previously lodged wound.
 */
export class ProjectileClashEffects {
  private readonly group=new THREE.Group();
  private readonly flights: Flight[];
  private readonly tails:ReturnType<typeof makeWake>[];
  private cursor=0;
  private clock=0;
  private readonly up=new THREE.Vector3(0,1,0);
  /** Says false when the arrow does not stick there (a stone). */
  onGround?:(point:THREE.Vector3,velocity:THREE.Vector3,now:number)=>boolean|void;
  /** What stops every arrow in the air, hit or miss. */
  ground?:SlopeGround;
  private readonly temp=new THREE.Vector3();
  private readonly embedded: EmbeddedArrow[]=[];
  /** Arrows no longer in a body, for the next ones shot. */
  private readonly spare:THREE.Group[]=[];
  private readonly arrowScale=new THREE.Vector3(1,1,1);
  setScale(effect:number,arrow:THREE.Vector3=new THREE.Vector3(1,1,1)):void {
    if(!(effect>0)||![arrow.x,arrow.y,arrow.z].every(v=>v>0))throw new Error("Invalid effect scale.");
    this.arrowScale.copy(arrow);
    for(const f of this.flights)f.root.scale.copy(arrow);
  }
  private get tipOffset():number{return ARROW_TIP_OFFSET*this.arrowScale.y;}
  get embeddedCount():number { return this.embedded.length; }
  embeddedCountFor(ownerId:string):number {
    return this.embedded.filter(item=>item.ownerId===ownerId).length;
  }

  constructor(scene: THREE.Scene,private readonly air?:AirWake) {
    this.flights=[createFlight(0xf2dcae,air),createFlight(0x9de3d7,air)];
    this.tails=[makeWake(0xffffff,air),makeWake(0xffffff,air)];
    for(const f of this.flights)this.group.add(f.root,f.trail);
    this.group.add(...this.tails);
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
      free=createFlight(this.flights.length%2?0x9de3d7:0xf2dcae,this.air);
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
    f.root.visible=true;
    f.trail.visible=false;
    this.place(f,start);
  }
  /** Renderer consumes the same mathematical trajectory as the combat domain. */
  launchTrajectory(id:string,path:ProjectileTrajectory,now:number):void {
    const f=this.acquire(id);
    f.trajectory=path;
    f.start=path.kind==="ballistic"?path.startTick:path.segments[0]!.startTick;
    f.duration=1;
    f.swept=f.start;f.met=null;
    f.flying=true;
    f.root.visible=true;
    f.trail.visible=false;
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
  flyOn(id:string,at:number,arena:{readonly ground:SlopeGround;readonly center:THREE.Vector3;readonly radius:number}):void{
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
  /** 7c: a guard knocks the arrow aside: off its face, most of its speed
   * gone, it tumbles to the ground and lies there (a temporary arrow, as a
   * missed one). `normal`: the guard's surface where they met. */
  knockAside(id:string,point:THREE.Vector3,velocity:THREE.Vector3,normal:THREE.Vector3,ground:SlopeGround):void{
    const f=this.find(id);
    if(!f?.flying)return;
    this.retire(f,point);
    f.direction.copy(velocity).normalize();
    f.root.position.copy(point).addScaledVector(f.direction,-this.tipOffset);
    f.root.quaternion.setFromUnitVectors(this.up,f.direction);
    f.root.updateWorldMatrix(true,false);
    const n=normal.clone().normalize(),into=velocity.dot(n),c=ARROW_KNOCK;
    const out=velocity.clone().addScaledVector(n,-(1+c.bounce)*into).multiplyScalar(c.keeps).clampLength(c.mps.min,c.mps.max);
    out.y+=c.liftMps;
    const spin=f.direction.clone().cross(out).normalize().multiplyScalar(c.spin);
    this.loose.set(f,{body:new RigidProp({box:localBox(f.root),massKg:.07},f.root.matrixWorld,out,spin),ground,until:this.clock+PROJECTILE_POOL_CONFIG.flightMs});
    f.trajectory=null;f.trail.visible=false;
  }
  private readonly loose=new Map<Flight,{body:RigidProp;ground:SlopeGround;until:number}>();
  private readonly landing=new Map<Flight,{ground:SlopeGround;center:THREE.Vector3;radius:number;until:number}>();
  /** Back to the pool: hidden, unaddressed, opaque again. */
  private release(f:Flight):void{
    this.landing.delete(f);this.passing.delete(f);this.loose.delete(f);
    f.id=null;f.flying=false;f.trajectory=null;f.lodgedAt=null;
    f.root.visible=f.trail.visible=false;
    f.root.scale.copy(this.arrowScale);this.shivers.delete(f.root);setOpacity(f.root,1);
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
   * Its slot takes a spare arrow for the next shot; the embedded visual is
   * never a guessed replacement arrow or detached particle.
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
    flight.root.scale.x*=LODGED.girth;flight.root.scale.z*=LODGED.girth;
    flight.root.updateWorldMatrix(true,false);
    anchor.updateWorldMatrix(true,false);
    anchor.attach(flight.root);
    this.shiver(flight.root,depth);
    this.retire(flight,contact);
    const ownerId=retention.ownerId??null,own=this.embedded.filter(item=>item.ownerId===ownerId);
    if(own.length>=PROJECTILE_POOL_CONFIG.perBody){
      // This body has all it can hold: a temporary arrow goes before one
      // that stays, the oldest first.
      const oldest=own.find(item=>item.expiresAtTurn!==null)??own[0]!;
      this.embedded.splice(this.embedded.indexOf(oldest),1);
      this.disposeEmbedded(oldest.root);
    }
    this.embedded.push({root:flight.root,ownerId,expiresAtTurn});
    // The slot flies on with another arrow.
    flight.root=this.spare.pop()??createArrowVisual();
    flight.root.visible=false;flight.root.scale.copy(this.arrowScale);
    this.group.add(flight.root);
    flight.id=null;flight.flying=false;flight.trajectory=null;flight.trail.visible=false;
    this.landing.delete(flight);this.passing.delete(flight);this.loose.delete(flight);
    return true;
  }
  private disposeEmbedded(root:THREE.Group):void {root.removeFromParent();this.shivers.delete(root);this.spare.push(root);}
  private readonly shivers=new Map<THREE.Object3D,{at:number;turn:THREE.Quaternion;tip:THREE.Vector3;reach:number}>();
  /** It struck and stopped dead: its free end swings about where it went in. */
  private shiver(root:THREE.Object3D,depth:number):void{
    if(this.air?.reduced)return;
    const reach=(ARROW_TIP_OFFSET-depth)*root.scale.y,turn=root.quaternion.clone();
    this.shivers.set(root,{at:this.clock,turn,reach,tip:new THREE.Vector3(0,reach,0).applyQuaternion(turn).add(root.position)});
  }
  private shiverFrame(now:number):void{
    for(const [root,s] of this.shivers){
      const t=(now-s.at)/1000,done=t>=LODGED.seconds;
      const angle=done?0:THREE.MathUtils.degToRad(LODGED.degrees)*Math.exp(-7*t)*Math.sin(t*LODGED.hz*Math.PI*2);
      root.quaternion.copy(s.turn).multiply(this.swing.setFromAxisAngle(this.across,angle));
      root.position.copy(s.tip).addScaledVector(this.temp.copy(this.up).applyQuaternion(root.quaternion),-s.reach);
      if(done)this.shivers.delete(root);
    }
  }
  private readonly swing=new THREE.Quaternion();
  private readonly across=new THREE.Vector3(1,0,0);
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
  stop(id:string,point?:THREE.Vector3):void{
    const f=this.find(id);
    if(!f)return;
    this.retire(f,point);
    this.passing.delete(f);this.landing.delete(f);this.loose.delete(f);
    f.flying=false;f.id=null;f.trajectory=null;
    f.root.visible=f.trail.visible=false;
  }
  clash(
    incomingId:string,interceptorId:string,
    verdict:ProjectileClashVerdict,point:THREE.Vector3,at:number,
  ):void{
    // The stronger arrow survives the collision as the exact same visual.
    if(verdict!=="incoming_survives")this.stop(incomingId,point);
    if(verdict!=="interceptor_survives")this.stop(interceptorId,point);
  }
  /** New action: retire shots, but preserve old wounds and what has landed. */
  clearActive():void{
    for(const tail of this.tails)tail.visible=false;
    for(const f of this.flights)if(f.lodgedAt===null&&!this.loose.has(f))this.release(f);
  }
  /** Restart/dispose: forget both active shots and wound history. */
  clear():void{
    this.clearActive();
    for(const f of this.flights)this.release(f);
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
  private retire(f:Flight,point?:THREE.Vector3){
    if(!f.trail.visible||this.air?.reduced)return;
    const tail=this.tails[this.cursor++%2]!;
    const src=(f.trail.material as THREE.ShaderMaterial).uniforms;
    const u=tail.material.uniforms;
    u.direction!.value.copy(src.direction!.value);
    u.tint!.value.copy(src.tint!.value);
    const position=tail.geometry.getAttribute("position") as THREE.BufferAttribute;
    position.copyArray(f.trail.geometry.getAttribute("position").array);
    if(point)for(const j of [16,17])position.setXYZ(j,point.x,point.y,point.z);
    position.needsUpdate=true;
    tail.userData.at=this.clock;tail.visible=true;
  }
  update(now:number):void{
    const seconds=Math.min(.1,Math.max(0,(now-this.clock)/1000));
    this.clock=now;
    for(const tail of this.tails)if(tail.visible){
      const age=Math.max(0,now-tail.userData.at)/145;
      tail.visible=age<1;
      tail.material.uniforms.fade!.value=(1-Math.min(1,age))**2;
      tail.material.uniforms.clock!.value=now;
    }
    this.shiverFrame(now);
    for(const f of this.flights){
      if(f.lodgedAt!==null){
        const fade=(now-f.lodgedAt-PROJECTILE_POOL_CONFIG.lodgedMs)/PROJECTILE_POOL_CONFIG.fadeMs;
        if(fade>=1)this.release(f);
        else if(fade>0)setOpacity(f.root,1-fade);
        continue;
      }
      if(!f.flying)continue;
      const fall=this.loose.get(f);
      if(fall){
        fall.body.step(seconds,(x,z)=>fall.ground.height(x,z));
        fall.body.matrix().decompose(f.root.position,f.root.quaternion,this.temp);
        if(fall.body.asleep||now>fall.until){this.loose.delete(f);f.flying=false;f.lodgedAt=now;}
        continue;
      }
      const land=this.landing.get(f),ground=land?.ground??this.ground;
      if(f.trajectory&&ground&&f.met===null&&now>f.swept){
        // It stops where it meets the ground and waits there for the
        // resolver's word (a miss: flyOn), as at the end of its flight.
        f.met=firstGroundContact(f.trajectory,f.swept,now,ground)?.tick??null;
        f.swept=now;
      }
      const shown=Math.min(now,f.met??now);
      this.place(f,shown);
      f.trail.visible=now>f.start;
      const t=Math.min(1,Math.max(0,(now-f.start)/f.duration));
      (f.trail.material as THREE.ShaderMaterial).uniforms.clock!.value=now;
      (f.trail.material as THREE.ShaderMaterial).uniforms.direction!.value.copy(f.direction);
      const positions=f.trail.geometry.getAttribute("position") as THREE.BufferAttribute;
      for(let i=0;i<9;i++){
        const t0=Math.max(0,t-(8-i)*.015);
        if(f.trajectory){
          const pos=sampleTrajectory(f.trajectory,Math.max(f.start,shown-(8-i)*15)).position;
          f.point.set(pos.x,pos.y,pos.z);
        }else{
          f.point.copy(f.from).lerp(f.to,t0);
        }
        positions.setXYZ(i*2,f.point.x,f.point.y,f.point.z);
        positions.setXYZ(i*2+1,f.point.x,f.point.y,f.point.z);
      }
      positions.needsUpdate=true;
      // A missed arrow lands: it sticks in the ground where its flight meets
      // it (the same pooled mesh); one far off past the arena, or in the air
      // too long, goes straight back to the pool.
      if(land&&f.trajectory){
        if(f.met!==null){
          const {position,velocity}=sampleTrajectory(f.trajectory,f.met);
          const contact=new THREE.Vector3(position.x,position.y,position.z),v=new THREE.Vector3(velocity.x,velocity.y,velocity.z);
          // (On the ground exactly; a stone's side is not a height to be set to.)
          const y=land.ground.height(contact.x,contact.z);
          if(Math.abs(y-contact.y)<.05)contact.y=y;
          const lodges=this.onGround?.(contact,v,now)!==false,dir=v.normalize();
          this.retire(f,contact);
          if(!lodges){this.release(f);continue;}
          f.root.position.copy(contact).addScaledVector(dir,PROJECTILE_POOL_CONFIG.groundDepth-this.tipOffset);
          f.root.quaternion.setFromUnitVectors(this.up,dir);
          f.root.scale.x*=LODGED.girth;f.root.scale.z*=LODGED.girth;
          this.shiver(f.root,PROJECTILE_POOL_CONFIG.groundDepth/this.arrowScale.y);
          f.trail.visible=false;
          this.landing.delete(f);
          f.flying=false;f.id=null;f.trajectory=null;f.lodgedAt=now;
          continue;
        }
        const p=sampleTrajectory(f.trajectory,now).position;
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
  }
  dispose():void{
    this.clearEmbedded();
    for(const f of this.flights){
      f.trail.geometry.dispose();
      (f.trail.material as THREE.Material).dispose();
    }
    for(const tail of this.tails){tail.geometry.dispose();tail.material.dispose();}
    this.group.removeFromParent();
  }
}
