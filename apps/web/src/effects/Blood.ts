import * as T from "three";
import {ParticleSlots} from "./ParticleSlots";

/**
 * Blood in the air and on the ground (owner, 25 Dec). A drop is thrown the
 * way the blow went, falls on its own and leaves a stain where it lands;
 * the stains stay for the fight. Two instanced draws in all, moved by their
 * shaders: the CPU works out each drop's landing once, as it is thrown.
 */
export const BLOOD={drops:360,stains:128,
  /** An open wound (this grave) spurts, then drips: drops a second and how long (s). */
  open:.4,spurt:{rate:16,seconds:1.1},drip:{rate:1.5,seconds:26},
  /** Under a body at rest it gathers: radius (m), and how long that takes (s). */
  pool:{meters:.34,seconds:14}};
const G=9.81;
const NOISE=/* glsl */`
  float bh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float bn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(bh(i),bh(i+vec2(1,0)),f.x),mix(bh(i+vec2(0,1)),bh(i+vec2(1,1)),f.x),f.y);}`;
const DROP=["origin","velocity","shape"],STAIN=["origin","frame","look"];
type Ground={height(x:number,z:number):number;normal(x:number,z:number):T.Vector3};

function batch(name:string,keys:string[],count:number,vertexShader:string,fragmentShader:string,ground:boolean){
  const plane=new T.PlaneGeometry(2,2),geometry=new T.InstancedBufferGeometry();
  geometry.setIndex(plane.index);
  for(const k of ["position","uv"])geometry.setAttribute(k,plane.getAttribute(k));
  for(const k of keys)geometry.setAttribute(k,new T.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage));
  geometry.instanceCount=0;
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{now:{value:0}},vertexShader,fragmentShader,...(ground?{polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-6}:{})});
  const mesh=new T.Mesh(geometry,material);
  mesh.name=name;mesh.frustumCulled=false;mesh.visible=false;
  if(ground)mesh.renderOrder=-3;
  const put=(key:string,j:number,x:number,y:number,z:number,w:number)=>{
    const a=geometry.getAttribute(key) as T.InstancedBufferAttribute;a.setXYZW(j,x,y,z,w);a.needsUpdate=true;};
  return {geometry,material,mesh,put};
}

export class Blood{
  private readonly drops=batch("Blood drops",DROP,BLOOD.drops,`
    uniform float now;attribute vec4 origin,velocity,shape;
    varying vec2 v;varying float fade;
    void main(){
      float t=clamp((now-origin.w)*.001,0.,velocity.w);
      vec3 at=origin.xyz+velocity.xyz*t-vec3(0.,${(G/2).toFixed(3)}*t*t,0.);
      vec3 speed=velocity.xyz-vec3(0.,${G}*t,0.);
      vec4 p=viewMatrix*vec4(at,1.);
      vec2 seen=(viewMatrix*vec4(speed,0.)).xy;
      // Drawn out by its speed, as a shutter sees it; it wobbles as it goes.
      float r=max(shape.x*(1.+.22*sin(t*70.+shape.z*40.)),-p.z*.0009),pull=r+length(seen)*.0065*shape.y;
      vec2 a=normalize(seen+vec2(.0001,0.));
      p.xy+=a*position.x*pull+vec2(-a.y,a.x)*position.y*r;
      gl_Position=projectionMatrix*p;v=position.xy;fade=smoothstep(0.,.018,t);
    }`,`
    varying vec2 v;varying float fade;
    void main(){
      // Thick at its head, a thread behind.
      float wide=max(.001,mix(.12,1.,smoothstep(-1.,.45,v.x))*sqrt(max(0.,1.-v.x*v.x))),d=abs(v.y)/wide;
      float a=1.-smoothstep(.55,1.,d);
      if(a*fade<.02)discard;
      gl_FragColor=vec4(mix(vec3(.13,.003,.004),vec3(.055,.001,.002),smoothstep(.9,.2,d)),a*fade*.95);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,false);
  private readonly marks=batch("Blood stains",STAIN,BLOOD.stains,`
    uniform float now;attribute vec4 origin,frame,look;
    varying vec2 v;varying vec3 how;
    void main(){
      float age=(now-origin.w)*.001,grown=clamp(age/max(.03,look.z),0.,1.);
      grown=age<0.?0.:mix(look.z>.5?.12:.6,1.,1.-pow(1.-grown,2.));
      vec3 n=frame.xyz,a=normalize(vec3(cos(look.x),0.,sin(look.x))-n*dot(vec3(cos(look.x),0.,sin(look.x)),n)),b=cross(n,a);
      vec3 at=origin.xyz+n*.006+frame.w*grown*(a*position.x*look.y+b*position.y);
      v=position.xy;how=vec3(look.w,clamp(age/40.,0.,1.),look.y);
      gl_Position=projectionMatrix*viewMatrix*vec4(at,1.);
    }`,NOISE+`
    varying vec2 v;varying vec3 how;
    void main(){
      float seed=how.x*57.,r=length(v),angle=atan(v.y,v.x);
      float edge=r+(bn(vec2(cos(angle),sin(angle))*2.4+seed)-.5)*.42+(bn(v*7.+seed)-.5)*.2;
      float body=1.-smoothstep(.5,.56,edge);
      // Small ones thrown off round it, further the way it was going.
      vec2 cell=floor(v*5.+seed),f=fract(v*5.+seed)-.5;
      float h=bh(cell),spot=step(.6+.12*r,h)*(1.-smoothstep(.1,.16+.2*(h-.6),length(f-(vec2(bh(cell+3.),bh(cell+7.))-.5)*.4)));
      spot*=(1.-smoothstep(.72,.95,r));
      float a=max(body,spot);
      if(a<.02)discard;
      // It dries from its rim, and dulls.
      float thick=smoothstep(.56,.2,edge);
      vec3 wet=mix(vec3(.145,.006,.006),vec3(.07,.003,.004),thick),dry=mix(vec3(.12,.022,.014),vec3(.075,.014,.01),thick);
      vec3 color=mix(wet,dry,how.y)+(1.-how.y)*thick*.05*vec3(1.,.8,.75)*smoothstep(.45,.75,bn(v*3.+seed*2.));
      gl_FragColor=vec4(color,a*mix(.93,.8,how.y));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,true);
  private readonly slots:ParticleSlots;
  private nextStain=0;
  private seed=0;
  /** Drops owed to each open wound, a pool under each body once. */
  private readonly owed=new Map<object,number>();
  private readonly pooled=new Set<object>();
  private last=0;
  private readonly a=new T.Vector3();private readonly b=new T.Vector3();private readonly c=new T.Vector3();
  constructor(scene:T.Scene,private readonly ground:Ground,private readonly reduced=false){
    this.slots=new ParticleSlots(this.drops.geometry,DROP,40);
    scene.add(this.drops.mesh,this.marks.mesh);
  }
  get counts(){return {drops:this.slots.active,stains:this.marks.geometry.instanceCount};}
  // (No even spread: drawn from one, a drop's ways line up and it flies in rows.)
  private rnd(){this.seed=Math.imul(this.seed^this.seed>>>15,0x2c1b3c6d)+0x9e3779b9|0;return ((this.seed^this.seed>>>13)>>>0)/4294967296;}
  /** One drop from here at this speed; where it lands it leaves its mark. */
  private drop(at:T.Vector3,v:T.Vector3,size:number,now:number,secondary:boolean,mark:boolean){
    // Its flight time, against the ground where it comes down.
    let floor=this.ground.height(at.x,at.z),t=0;
    for(let i=0;i<3;i++){
      t=(v.y+Math.sqrt(Math.max(0,v.y*v.y+2*G*Math.max(0,at.y-floor))))/G;
      floor=this.ground.height(at.x+v.x*t,at.z+v.z*t);
    }
    if(!(t>0)||t>3)return;
    if(!this.reduced){
      const j=this.slots.take(now,t*1000,secondary);
      if(j>=0){
        this.drops.put("origin",j,at.x,at.y,at.z,now);this.drops.put("velocity",j,v.x,v.y,v.z,t);
        this.drops.put("shape",j,size,1,this.rnd(),0);
      }
    }
    if(!mark)return;
    const over=Math.hypot(v.x,v.z),down=Math.abs(v.y-G*t);
    this.stain(at.x+v.x*t,at.z+v.z*t,size*(6+7*this.rnd())*Math.min(1.6,.6+down/6),Math.atan2(v.z,v.x),1+Math.min(1.7,over/Math.max(1,down)*1.3),0,now+t*1000);
  }
  private stain(x:number,z:number,size:number,angle:number,stretch:number,grow:number,born:number){
    const g=this.marks.geometry,j=this.nextStain++%BLOOD.stains,n=this.ground.normal(x,z);
    g.instanceCount=Math.min(BLOOD.stains,Math.max(g.instanceCount,j+1));
    this.marks.put("origin",j,x,this.ground.height(x,z),z,born);
    this.marks.put("frame",j,n.x,n.y,n.z,size);
    this.marks.put("look",j,angle,stretch,grow,this.rnd());
  }
  /** Thrown from a wound by the blow: `way` its speed (m/s), `out` off the
   * skin, `amount` 0-1. An edge flings it along its own way in a sheet. */
  spray(at:T.Vector3,way:T.Vector3,out:T.Vector3,amount:number,now:number,low=false){
    const count=Math.ceil((18+110*amount)*(low?.4:1)),along=this.a.copy(way);
    const mps=Math.min(9,along.length());
    if(mps>1e-3)along.normalize();else along.copy(out);
    const side=this.b.crossVectors(along,out);
    if(side.lengthSq()<1e-4)side.set(1,0,0);
    side.normalize();
    for(let i=0;i<count;i++){
      const k=this.rnd(),q=this.rnd(),s=this.rnd()-.5,far=k*k;
      const v=this.c.copy(along).multiplyScalar(mps*(.12+.55*far))
        .addScaledVector(out,.4+2.3*q*q).addScaledVector(side,s*(.5+1.1*q));
      v.y+=.4+1.2*this.rnd();
      // (Most of it fine, a few heavy drops among it; those mark the ground.)
      const heavy=i%5===0;
      this.drop(at,v,heavy?.004+.0045*this.rnd()*(.6+amount):.0014+.0022*this.rnd(),now,!heavy,heavy);
    }
  }
  /** An open wound, each frame: it spurts, then drips behind the body as it
   * goes; at rest on the ground, it gathers under it. */
  bleed(wound:object,at:T.Vector3,out:T.Vector3,grave:number,ageSeconds:number,lying:boolean,now:number,low=false){
    if(grave<BLOOD.open)return;
    const {spurt,drip,pool}=BLOOD,dt=Math.min(.1,Math.max(0,(now-this.last)/1000));
    const beat=.35+.65*Math.max(0,Math.sin(ageSeconds*9.5)),fast=spurt.rate*Math.exp(-ageSeconds/spurt.seconds)*beat;
    let owed=(this.owed.get(wound)??0)+dt*grave*(fast+drip.rate*Math.exp(-ageSeconds/drip.seconds))*(low?.6:1);
    for(;owed>=1;owed--){
      const push=fast>drip.rate?.7+1.1*this.rnd():.12;
      const v=this.c.copy(out).multiplyScalar(push);v.x+=(this.rnd()-.5)*.35;v.z+=(this.rnd()-.5)*.35;
      this.drop(at,v,.003+.0035*this.rnd(),now,true,true);
    }
    this.owed.set(wound,owed);
    if(!lying||this.pooled.has(wound)||at.y-this.ground.height(at.x,at.z)>.45)return;
    this.pooled.add(wound);
    this.stain(at.x,at.z,pool.meters*(.45+.55*grave),this.rnd()*6.28,1.25,pool.seconds,now);
  }
  update(now:number){
    this.last=now;
    this.slots.expire(now);
    this.drops.material.uniforms.now!.value=this.marks.material.uniforms.now!.value=now;
    this.drops.mesh.visible=this.slots.active>0;
    this.marks.mesh.visible=this.marks.geometry.instanceCount>0;
  }
  clear(){
    this.slots.reset();this.marks.geometry.instanceCount=0;this.nextStain=0;this.seed=0;this.owed.clear();this.pooled.clear();
    this.drops.mesh.visible=this.marks.mesh.visible=false;
  }
  dispose(){for(const {mesh,geometry,material} of [this.drops,this.marks]){mesh.removeFromParent();geometry.dispose();material.dispose();}}
}
