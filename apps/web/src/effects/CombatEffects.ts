import {ParticleSlots} from "./ParticleSlots";
import type {AirWake} from "./AirWake";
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
  steel:[13,4.9,.24,.105,.006,0xffce7a],
  armour:[7,3.8,.17,.071,.005,0xffdf9d],
  shield:[6,2.5,.29,.042,.011,0xc59660],
  smash:[10,3.6,.34,.055,.016,0xad7950],
  cut:[6,2.1,.16,.05,.009,0x781d19],
  thud:[4,1.3,.15,.025,.014,0x997858],
  arrow:[3,1.6,.13,.023,.006,0x793426],
  earth:[6,1.7,.23,.022,.014,0xa48056],
  snap:[8,3.1,.24,.062,.008,0xcba16f],
} as const;
const slots=96;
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
    transparent:true,depthWrite:false,uniforms:{now:{value:0}},
    vertexShader:`
      uniform float now;
      attribute vec4 origin,velocity,shape,tint;
      varying vec2 v; varying vec4 colorLife;
      void main(){
        float t=clamp((now-origin.w)*.001/velocity.w,0.,1.);
        float age=t*velocity.w;
        vec3 point=origin.xyz+velocity.xyz*age-vec3(0.,4.9*age*age,0.);
        vec4 p=modelViewMatrix*vec4(point,1.);
        vec2 axis=(mat3(modelViewMatrix)*(velocity.xyz-vec3(0.,9.8*age,0.))).xy;
        axis=normalize(axis+vec2(.0001,0.));
        p.xy+=(axis*position.x*shape.x+vec2(-axis.y,axis.x)*position.y*shape.y)*(1.-t*.6);
        gl_Position=projectionMatrix*p;v=uv*2.-1.;
        colorLife=vec4(tint.xyz*(1.+shape.z*(1.-t)*3.),tint.w*(1.-t*t));
      }`,
    fragmentShader:`varying vec2 v; varying vec4 colorLife;
      void main(){
        float edge=length(v*vec2(.91,1.));
        gl_FragColor=vec4(colorLife.rgb,colorLife.a*(1.-smoothstep(.35,1.,edge)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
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
  private put(name:string,j:number,x:number,y:number,z:number,w:number){
    const attr=this.geometry.getAttribute(name) as T.InstancedBufferAttribute;
    attr.setXYZW(j,x,y,z,w);attr.needsUpdate=true;
  }
  constructor(scene:T.Scene,private readonly audio:(id:ContactSound,power:number)=>void,private readonly reduced=false,air?:AirWake,gust?:ConstructorParameters<typeof WeaponTrail>[2]){
    this.trails={hero:new WeaponTrail(scene,air,gust),enemy:new WeaponTrail(scene,air,gust)};
    this.lights={hero:highlight(scene),enemy:highlight(scene)};
    const plane=new T.PlaneGeometry();
    this.geometry.setIndex(plane.index);
    for(const name of ["position","uv"])this.geometry.setAttribute(name,plane.getAttribute(name));
    for(const name of ["origin","velocity","shape","tint"])
      this.geometry.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(slots*4),4).setUsage(T.DynamicDrawUsage));
    this.particles=new ParticleSlots(this.geometry,["origin","velocity","shape","tint"],32);
    this.batch.visible=false;this.batch.frustumCulled=false;this.batch.name="Contact fragments";
    scene.add(this.batch);
  }
  glint(id:Actor,at:T.Vector3,now:number){
    if(this.reduced)return;
    this.lights[id].mesh.position.copy(at);this.lights[id].at=now;
  }
  pose(id:Actor,tip:T.Vector3|null,key:string|null,frame:PropFrame|null,thrust:boolean,now:number,mps?:number){
    if(this.reduced)return;
    const light=this.lights[id];
    if(tip&&now-light.at<190)light.mesh.position.copy(tip);
    if(frame&&key)this.trails[id].sample(key,frame,thrust,now,mps);
    else this.trails[id].break();
  }
  impact(id:ContactSound,point:T.Vector3,direction:T.Vector3,power:number,now:number,low=false){
    const strength=T.MathUtils.clamp(power,.2,1);
    this.audio(id,strength);
    if(this.reduced)return;
    this.fragments(id,point,direction,strength,now,low);
  }
  fragments(id:ContactSound,point:T.Vector3,direction:T.Vector3,strength:number,now:number,low=false){
    if(this.reduced)return;
    const [count,speed,life,length,width,hex]=recipes[id];
    const metal=id==="steel"||id==="armour";
    const color=this.color.setHex(hex);
    const axis=this.axis.copy(direction.lengthSq()>1e-8?direction:up).normalize();
    const side=this.side.crossVectors(axis,Math.abs(axis.y)>.95?this.other.set(1,0,0):up).normalize();
    const other=this.other.crossVectors(axis,side);
    const v=this.velocity;
    for(let i=0;i<Math.ceil(count*(.5+.5*strength)*(low ? .55 : 1));i++){
      const angle=++this.cursor*2.399963;
      const k=.55+.45*((this.cursor*.754877)%1);
      const j=this.particles.take(now,life*k*1000,id==="earth");
      if(j<0)continue;
      const spread=id==="cut" ? .32 : metal?1.4:.85;
      v.copy(axis).addScaledVector(side,Math.sin(angle)*spread*k).addScaledVector(other,Math.cos(angle)*spread*k)
        .normalize().multiplyScalar(speed*k*(.4+.6*strength));
      this.put("origin",j,point.x,point.y,point.z,now);
      this.put("velocity",j,v.x,v.y,v.z,life*k);
      this.put("shape",j,length*k,width,metal?1:0,0);
      this.put("tint",j,color.r,color.g,color.b,metal ? .96 : .78);
    }
  }
  update(now:number){
    this.material.uniforms.now!.value=now;
    this.particles.expire(now);
    this.batch.visible=this.particles.active>0;
    for(const id of ["hero","enemy"] as const){
      this.trails[id].update(now);
      const {at,mesh}=this.lights[id],t=(now-at)/190;
      mesh.visible=t>=0&&t<1;
      if(mesh.visible)mesh.material.uniforms.pulse!.value=Math.sin(t*Math.PI)*.95;
    }
  }
  clear(){
    this.cursor=0;this.particles.reset();this.batch.visible=false;
    for(const id of ["hero","enemy"] as const){
      this.trails[id].clear();this.lights[id].at=-Infinity;this.lights[id].mesh.visible=false;
    }
  }
  dispose(){
    this.batch.removeFromParent();this.geometry.dispose();this.material.dispose();
    for(const id of ["hero","enemy"] as const){
      this.trails[id].dispose();
      const {mesh}=this.lights[id];mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();
    }
  }
}
