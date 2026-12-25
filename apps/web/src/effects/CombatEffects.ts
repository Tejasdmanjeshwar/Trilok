import {ParticleSlots} from "./ParticleSlots";
import type {AirWake} from "./AirWake";
import {ImpactBursts} from "./ImpactBursts";
import * as T from "three";
import type {PropContact,PropFrame} from "../studio/PropCollisionShapes";
import {WeaponTrail} from "./WeaponTrails";

export type ContactSound="steel"|"armour"|"shield"|"smash"|"cut"|"thud"|"arrow"|"earth"|"snap";
type Actor="hero"|"enemy";
export function guardMaterial(c:PropContact):ContactSound{
  if(c.a==="kick")return "thud";
  if(c.partB==="disc"||c.partB==="box"){
    if(c.metalFitting)return "steel";
    return ["gada","war-hammer","mace"].includes(c.a)?"smash":"shield";
  }
  const timber=(id:string,part:string)=>part==="haft"&&id!=="sword"&&id!=="greatsword";
  return timber(c.a,c.partA)||timber(c.b,c.partB)?"shield":"steel";
}
export function bodyMaterial(id:string,arrow:boolean,armoured:boolean):ContactSound{
  if(armoured)return id==="kick"?"thud":"armour";
  if(arrow)return "arrow";
  return id==="sword"||id==="greatsword"||id.endsWith("-axe")?"cut":"thud";
}

const recipes={
  // Count, speed, lifetime (s), length, thickness, sRGB.
  steel:[16,7,.5,.15,.0095,0xffd28a],
  armour:[9,5.4,.36,.11,.008,0xffdf9d],
  shield:[7,3,.55,.06,.013,0x9a6f42],
  smash:[10,4.1,.7,.085,.02,0x74492a],
  cut:[6,2.1,.16,.05,.009,0x781d19],
  thud:[4,1.3,.15,.025,.014,0x997858],
  arrow:[3,1.6,.13,.023,.006,0x793426],
  earth:[7,2.4,.5,.03,.024,0x7d6242],
  snap:[8,3.1,.24,.062,.008,0xcba16f],
} as const;
/** How a contact ends sets what it throws: fragments (times the material's
 * own count), its flash (m) and light, smoke puffs, the pressure front (m)
 * and the dust driven out from under it (m). `hit` is a body struck. */
export const BURSTS={
  hit:{shed:1,flash:0,glow:0,smoke:0,front:0,ground:0},
  heavy:{shed:1.7,flash:0,glow:0,smoke:2,front:.62,ground:.7},
  block:{shed:1.35,flash:.3,glow:.3,smoke:1,front:.5,ground:0},
  parry:{shed:4,flash:.62,glow:1,smoke:2,front:1.35,ground:.95},
  clash:{shed:3,flash:.5,glow:.8,smoke:2,front:1,ground:.6},
  break:{shed:4.6,flash:.5,glow:.7,smoke:5,front:1.7,ground:1.2},
} as const;
export type Burst=keyof typeof BURSTS;
/** Metal contacts flash hot; wood and leather barely. */
const HOT:Partial<Record<ContactSound,number>>={steel:1,armour:.7,smash:.34,shield:.26,arrow:0};
const SMOKE:Partial<Record<ContactSound,readonly [number,number]>>={
  steel:[0xa9a59c,.34],armour:[0xa9a59c,.26],shield:[0x7d6a55,.6],smash:[0x75624d,.5],snap:[0x8f7a62,.34],thud:[0x94806a,.3]};
export const EARTH=0x80664a;
const slots=256;
const up=new T.Vector3(0,1,0);
function highlight(scene:T.Scene){
  const mesh=new T.Mesh(new T.PlaneGeometry(.24,.24),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{pulse:{value:0}},
    vertexShader:`varying vec2 v;
      void main(){v=uv*2.-1.;vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);
        p.xy+=position.xy;p.z+=.035;gl_Position=projectionMatrix*p;}`,
    fragmentShader:`varying vec2 v; uniform float pulse;
      void main(){float ray=exp(-28.*abs(v.x))+exp(-48.*abs(v.y));
        float a=(ray+exp(-7.*length(v)))*(1.-smoothstep(.0,1.,length(v)));
        gl_FragColor=vec4(1.,.87,.61,pulse*a);}`
  }));
  mesh.visible=false;scene.add(mesh);
  return {mesh,at:-Infinity};
}

/** One instanced batch for directional fragments and sparks. The same
 * classified impact starts its sound once, even if particles are disabled. */
export class CombatEffects {
  private readonly trails:Record<Actor,WeaponTrail>;
  private readonly lights:Record<Actor,ReturnType<typeof highlight>>;
  private readonly geometry=new T.InstancedBufferGeometry();
  private readonly material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    // Premultiplied: a spark adds its light, a chip covers.
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
    uniforms:{now:{value:0}},
    // shape: length, width, spark (1) or chip (0), the ground's height.
    // tint.w: a number of its own.
    vertexShader:`
      uniform float now;
      attribute vec4 origin,velocity,shape,tint;
      varying vec2 v; varying vec4 color; varying float spark;
      void main(){
        float t=clamp((now-origin.w)*.001/velocity.w,0.,1.),age=t*velocity.w;
        // The air slows it, it falls, and it skips once off the ground.
        float drag=mix(1.6,3.2,shape.z),gone=exp(-drag*age);
        vec3 point=origin.xyz+velocity.xyz*(1.-gone)/drag-vec3(0.,4.9*age*age,0.);
        vec3 speed=velocity.xyz*gone-vec3(0.,9.8*age,0.);
        float under=shape.w-point.y;
        if(under>0.){point.y=shape.w+.004+under*mix(.12,.38,shape.z)*(1.-t);speed.y*=-.38;speed.xz*=.6;}
        vec4 p=modelViewMatrix*vec4(point,1.);
        vec3 seen=mat3(modelViewMatrix)*speed;
        vec2 axis=normalize(seen.xy+vec2(.0001,0.));
        // A streak is what a shutter sees of it; a chip tumbles.
        float turn=tint.w*6.28+age*(9.+17.*tint.w)*(1.-t*.7);
        if(shape.z<.5)axis=vec2(cos(turn),sin(turn));
        float longer=mix(1.,.22+length(seen.xy)*.16,shape.z);
        float thin=max(shape.y*mix(.35+.65*abs(cos(turn*1.7)),1.,shape.z),-p.z*.0011);
        p.xy+=axis*position.x*shape.x*longer+vec2(-axis.y,axis.x)*position.y*thin;
        gl_Position=projectionMatrix*p;v=uv*2.-1.;spark=shape.z;
        // Steel cools as it flies: white, yellow, orange, a dull red.
        float heat=1.-t;
        vec3 hot=vec3(1.,.16+.84*smoothstep(.12,.8,heat),.03+.82*smoothstep(.55,1.,heat));
        float flicker=.72+.28*sin(age*190.+tint.w*40.);
        color=shape.z>.5?vec4(hot*tint.xyz*(.6+7.*heat*heat)*flicker,smoothstep(0.,.3,heat)):
          vec4(tint.xyz*(.6+.55*abs(sin(turn*1.3+1.))),smoothstep(0.,.28,heat));
      }`,
    fragmentShader:`varying vec2 v; varying vec4 color; varying float spark;
      void main(){
        // (A streak burns brightest at its head.)
        float a=spark>.5?(1.-smoothstep(.1,1.,abs(v.y)))*smoothstep(-1.,.75,v.x)*(1.-smoothstep(.8,1.,v.x)):
          1.-smoothstep(.72,1.,max(abs(v.x)+abs(v.y)*.45,abs(v.y)));
        a*=color.a;
        gl_FragColor=vec4(color.rgb,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor=vec4(gl_FragColor.rgb*a,spark>.5?a*.6:a);
      }`,
  });
  private readonly batch=new T.Mesh(this.geometry,this.material);
  private cursor=0;
  readonly particles:ParticleSlots;
  private readonly color=new T.Color();
  private readonly axis=new T.Vector3();
  private readonly side=new T.Vector3();
  private readonly other=new T.Vector3();
  private readonly velocity=new T.Vector3();
  private readonly bursts:ImpactBursts|null;
  /** The ground under a point: where fragments land and dust is driven. */
  ground:{height(x:number,z:number):number;normal(x:number,z:number):T.Vector3}={height:()=>0,normal:()=>up};
  private put(name:string,j:number,x:number,y:number,z:number,w:number){
    const attr=this.geometry.getAttribute(name) as T.InstancedBufferAttribute;
    attr.setXYZW(j,x,y,z,w);attr.needsUpdate=true;
  }
  constructor(scene:T.Scene,private readonly audio:(id:ContactSound,power:number)=>void,private readonly reduced=false,private readonly air?:AirWake,gust?:ConstructorParameters<typeof WeaponTrail>[2],lights=false){
    this.bursts=reduced?null:new ImpactBursts(scene,lights);
    this.trails={hero:new WeaponTrail(scene,air,gust),enemy:new WeaponTrail(scene,air,gust)};
    this.lights={hero:highlight(scene),enemy:highlight(scene)};
    const plane=new T.PlaneGeometry();
    this.geometry.setIndex(plane.index);
    for(const name of ["position","uv"])this.geometry.setAttribute(name,plane.getAttribute(name));
    for(const name of ["origin","velocity","shape","tint"])
      this.geometry.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(slots*4),4).setUsage(T.DynamicDrawUsage));
    this.particles=new ParticleSlots(this.geometry,["origin","velocity","shape","tint"],80);
    this.batch.visible=false;this.batch.frustumCulled=false;this.batch.name="Contact fragments";
    scene.add(this.batch);
  }
  glint(id:Actor,at:T.Vector3,now:number){
    if(this.reduced)return;
    this.lights[id].mesh.position.copy(at);this.lights[id].at=now;
  }
  pose(id:Actor,tip:T.Vector3|null,key:string|null,frame:PropFrame|null,thrust:boolean,now:number,mps?:number,power=0){
    if(this.reduced)return;
    const light=this.lights[id];
    if(tip&&now-light.at<190)light.mesh.position.copy(tip);
    if(frame&&key)this.trails[id].sample(key,frame,thrust,now,mps,power);
    else this.trails[id].break();
  }
  impact(id:ContactSound,point:T.Vector3,direction:T.Vector3,power:number,now:number,low=false,burst:Burst="hit"){
    const strength=T.MathUtils.clamp(power,.2,1);
    this.audio(id,strength);
    if(this.reduced)return;
    const b=BURSTS[burst],k=.6+.4*strength,hot=HOT[id]??0;
    // (What a body sheds is Blood's.)
    if(id!=="cut"&&id!=="arrow")this.fragments(id,point,direction,strength,now,low,b.shed);
    // (Struck off a shield's iron or its wood, sparks still fly at a parry.)
    if(burst!=="hit"&&burst!=="heavy"&&id!=="steel")this.fragments("steel",point,direction,strength*.7,now,low,b.shed*hot);
    if(b.flash&&hot)this.bursts?.flash(point,b.flash*k*(.55+.45*hot),b.glow*k*hot,hot<.5?0xffc489:0xffb765,now);
    const smoke=SMOKE[id];
    if(b.smoke&&smoke)this.bursts?.smoke(point,this.axis.copy(direction.lengthSq()>1e-8?direction:up).normalize().multiplyScalar(.9),
      Math.ceil(b.smoke*(low?.5:1)),.16+.07*b.front,smoke[0],smoke[1],now);
    if(b.front)this.air?.pulse(point,up,now,"front",b.front*k);
    if(b.ground)this.slam(point,b.ground*k,.3*k,now,low,false);
  }
  /** The ground takes it: dust driven out along it from under `point`, with
   * a wave through the air and clods where something struck it. */
  slam(point:T.Vector3,radius:number,alpha:number,now:number,low=false,struck=true){
    if(this.reduced)return;
    const normal=this.ground.normal(point.x,point.z),at=this.under.set(point.x,this.ground.height(point.x,point.z),point.z).addScaledVector(normal,.02);
    this.bursts?.ground(at,normal,radius,Math.ceil((low?3:7)*Math.max(.8,radius)),EARTH,alpha,now);
    if(!struck)return;
    this.fragments("earth",at,normal,Math.min(1,radius*.7),now,low,1+radius);
    if(radius>.9){
      this.air?.pulse(at,normal,now,"ground",1+radius*.5);
      this.air?.pulse(at,normal,now,"front",radius*.7);
    }
  }
  /** The fine part of what an edge throws from a body: a breath of red. */
  mist(at:T.Vector3,way:T.Vector3,amount:number,now:number){
    if(!this.reduced)this.bursts?.smoke(at,this.axis.copy(way).clampLength(0,1.6),amount>.6?2:1,.035+.05*amount,0x360505,.4+.3*amount,now);
  }
  /** A foot or a body thrown off the ground, or dragged over it: dust and
   * clods along `way` (m/s). */
  scuff(point:T.Vector3,way:T.Vector3,power:number,now:number,low=false){
    if(this.reduced)return;
    const normal=this.ground.normal(point.x,point.z),at=this.under.set(point.x,this.ground.height(point.x,point.z),point.z).addScaledVector(normal,.07);
    this.axis.copy(way).clampLength(0,3.2).addScaledVector(normal,.35);
    this.bursts?.smoke(at,this.axis,low?1:power>.6?3:2,.15+.13*power,EARTH,.34+.3*power,now);
    this.fragments("earth",at,way.clone().normalize().addScaledVector(normal,.8),power*.7,now,low,.5+.6*power);
  }
  private readonly under=new T.Vector3();
  fragments(id:ContactSound,point:T.Vector3,direction:T.Vector3,strength:number,now:number,low=false,shed=1){
    if(this.reduced||shed<=0)return;
    const floor=this.ground.height(point.x,point.z);
    const [count,speed,life,length,width,hex]=recipes[id];
    const metal=id==="steel"||id==="armour";
    const color=this.color.setHex(hex);
    const axis=this.axis.copy(direction.lengthSq()>1e-8?direction:up).normalize();
    const side=this.side.crossVectors(axis,Math.abs(axis.y)>.95?this.other.set(1,0,0):up).normalize();
    const other=this.other.crossVectors(axis,side);
    const v=this.velocity;
    for(let i=0;i<Math.ceil(count*shed*(.5+.5*strength)*(low ? .55 : 1));i++){
      const angle=++this.cursor*2.399963;
      // Its own speed, and how far off the blow's line it goes: most near it.
      const k=.55+.45*((this.cursor*.754877)%1),own=(this.cursor*.430159)%1,off=(this.cursor*.245122)%1;
      const j=this.particles.take(now,life*k*1000,id==="earth");
      if(j<0)continue;
      const spread=(id==="cut" ? .4 : metal?1.7:1.2)*off;
      v.copy(axis).addScaledVector(side,Math.sin(angle)*spread).addScaledVector(other,Math.cos(angle)*spread)
        .normalize().multiplyScalar(speed*(.3+.85*own)*(.4+.6*strength));
      this.put("origin",j,point.x,point.y,point.z,now);
      this.put("velocity",j,v.x,v.y,v.z,life*k);
      // (A break throws whole splinters among the chips.)
      const big=!metal&&shed>4&&own>.6?2.3:1;
      this.put("shape",j,length*k*big,width*big*(.6+.6*((this.cursor*.569840)%1)),metal?1:0,floor);
      this.put("tint",j,color.r,color.g,color.b,(this.cursor*.381966)%1);
    }
  }
  update(now:number){
    this.material.uniforms.now!.value=now;
    this.particles.expire(now);
    this.bursts?.update(now);
    this.batch.visible=this.particles.active>0;
    for(const id of ["hero","enemy"] as const){
      this.trails[id].update(now);
      const {at,mesh}=this.lights[id],t=(now-at)/190;
      mesh.visible=t>=0&&t<1;
      if(mesh.visible)mesh.material.uniforms.pulse!.value=Math.sin(t*Math.PI)*.95;
    }
  }
  clear(){
    this.cursor=0;this.particles.reset();this.bursts?.clear();this.batch.visible=false;
    for(const id of ["hero","enemy"] as const){
      this.trails[id].clear();this.lights[id].at=-Infinity;this.lights[id].mesh.visible=false;
    }
  }
  dispose(){
    this.bursts?.dispose();
    this.batch.removeFromParent();this.geometry.dispose();this.material.dispose();
    for(const id of ["hero","enemy"] as const){
      this.trails[id].dispose();
      const {mesh}=this.lights[id];mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();
    }
  }
}
