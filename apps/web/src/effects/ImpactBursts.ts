import * as T from "three";
import {ParticleSlots} from "./ParticleSlots";
import {dustNoise} from "./FootDust";

/**
 * What a hard contact throws besides its fragments: a flash, smoke or dust
 * with volume, and dust driven out along the ground. One instanced batch of
 * quads (one draw), moved by its shader; a light that falls on both bodies.
 */
const SLOTS=96;
const KIND={flash:0,puff:1,ring:2} as const;
export const BURST_LIGHT={ms:150,range:5.5,intensity:15} as const;
const KEYS=["origin","motion","frame","look","shape"];

export class ImpactBursts {
  private readonly noise=dustNoise();
  private readonly geometry=new T.InstancedBufferGeometry();
  private readonly material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    // Premultiplied: a flash adds its light, smoke covers.
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
    uniforms:{noiseMap:{value:this.noise},now:{value:0}},
    vertexShader:`
      uniform float now;
      attribute vec4 origin,motion,frame,look,shape;
      varying vec2 v;varying vec4 tint,life;varying float floorFade;
      void main(){
        float t=clamp((now-origin.w)/motion.w,0.,1.),age=t*motion.w*.001;
        float grown=1.-pow(1.-t,3.);
        float size=frame.w*mix(1.,shape.x,grown);
        vec3 n=frame.xyz,at=origin.xyz+motion.xyz*(1.-exp(-5.*age))*.2;
        vec3 right=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x);
        vec3 up=vec3(viewMatrix[0].y,viewMatrix[1].y,viewMatrix[2].y);
        if(shape.w>1.5){
          right=normalize(cross(n,vec3(.31,.02,.95)));up=cross(right,n);
        }else if(shape.w>.5)at.y+=.16*age;
        vec3 world=at+size*(right*position.x+up*position.y);
        // A puff on the ground thins out into it.
        floorFade=dot(n,n)<.5||shape.w>1.5?1.:dot(world-origin.xyz,n)/(size*.3);
        v=uv*2.-1.;tint=look;life=vec4(t,shape.y,shape.z,shape.w);
        vec4 p=viewMatrix*vec4(world,1.);
        // (A flash stands before what made it.)
        if(shape.w<.5)p.z+=.09;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform sampler2D noiseMap;
      varying vec2 v;varying vec4 tint,life;varying float floorFade;
      void main(){
        float t=life.x,seed=life.z,r=length(v);
        vec3 color;float a=0.,add=0.;
        if(life.w<.5){
          // White heat, uneven rays, a soft halo; all of it gone in frames.
          float angle=atan(v.y,v.x)*.1591549;
          float ray=texture2D(noiseMap,vec2(angle*2.,seed)).r*texture2D(noiseMap,vec2(angle*5.,seed+.37)).r;
          float reach=.2+1.1*smoothstep(.12,.42,ray);
          float body=exp(-r*r*(120.+260.*t)),rays=exp(-r*7./reach)*(1.-smoothstep(.6,1.,r))*(1.-t);
          float halo=exp(-r*4.2)*(1.-smoothstep(.55,1.,r))*.22;
          add=(body*2.2+rays*1.2+halo)*life.y*pow(1.-t,2.2);
          color=mix(tint.rgb,vec3(1.,.96,.88),clamp(body*1.6+rays*.35,0.,1.))*add*2.2;
        }else if(life.w<1.5){
          float c=cos(seed*6.28+t*.8),s=sin(seed*6.28+t*.8);
          vec2 q=mat2(c,-s,s,c)*v;
          float big=texture2D(noiseMap,q*.22+vec2(seed,seed*.7+t*.1)).r;
          float fine=texture2D(noiseMap,q*.6+vec2(seed*.3+big*.12,-t*.2)).r;
          float n=big*.62+fine*.5;
          // It frays as it thins: billows first, wisps last.
          float edge=r+1.15*(.55-n);
          a=(1.-smoothstep(.16,.78,edge))*smoothstep(.24+.36*t,.4+.4*t,n)*1.25;
          a*=life.y*smoothstep(0.,.07,t)*pow(1.-t,1.25)*smoothstep(0.,1.,floorFade);
          // Lit from above, darker beneath: a volume, not a disc.
          color=tint.rgb*(.34+.95*n+.3*v.y);
          color*=a;
        }else{
          float angle=atan(v.y,v.x)*.1591549,front=.16+.8*(1.-pow(1.-t,3.));
          float n=texture2D(noiseMap,vec2(angle*4.,seed+r*.55-t*.25)).r;
          float d=(r-front)/(.07+.2*t);
          float band=exp(-d*d*(d>0.?5.:1.))*smoothstep(.2+.34*t,.6+.2*t,n+.18);
          a=band*life.y*1.2*pow(1.-t,1.2)*(1.-smoothstep(.9,1.,r));
          color=tint.rgb*(.5+.8*n)*a;
        }
        if(a+add<.002)discard;
        gl_FragColor=vec4(color/max(a,life.w<.5?1.:.001),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor=life.w<.5?vec4(gl_FragColor.rgb,0.):vec4(gl_FragColor.rgb*a,a);
      }`,
  });
  private readonly mesh=new T.Mesh(this.geometry,this.material);
  private readonly light:T.PointLight|null;
  private lit={at:-Infinity,power:0};
  private readonly particles:ParticleSlots;
  private seed=0;
  private readonly color=new T.Color();
  private readonly side=new T.Vector3();
  private readonly out=new T.Vector3();
  private readonly none=new T.Vector3();
  constructor(scene:T.Scene,lights:boolean){
    const plane=new T.PlaneGeometry(2,2);
    this.geometry.setIndex(plane.index);
    for(const name of ["position","uv"])this.geometry.setAttribute(name,plane.getAttribute(name));
    for(const name of KEYS)this.geometry.setAttribute(name,
      new T.InstancedBufferAttribute(new Float32Array(SLOTS*4),4).setUsage(T.DynamicDrawUsage));
    this.particles=new ParticleSlots(this.geometry,KEYS,24);
    this.mesh.name="Impact bursts";this.mesh.visible=false;this.mesh.frustumCulled=false;
    scene.add(this.mesh);
    // (Always in the scene: a light that comes and goes recompiles every
    // material.)
    this.light=lights?new T.PointLight(0xffb066,0,BURST_LIGHT.range,2):null;
    if(this.light)scene.add(this.light);
  }
  get active(){return this.particles.active;}
  private put(at:T.Vector3,motion:T.Vector3,normal:T.Vector3,size:number,hex:number,grow:number,alpha:number,kind:number,ms:number,now:number){
    const j=this.particles.take(now,ms,kind===KIND.puff);
    if(j<0)return;
    this.seed=(this.seed+.61803399)%1;
    const c=this.color.setHex(hex),set=(name:string,x:number,y:number,z:number,w:number)=>{
      const a=this.geometry.getAttribute(name) as T.InstancedBufferAttribute;a.setXYZW(j,x,y,z,w);a.needsUpdate=true;};
    set("origin",at.x,at.y,at.z,now);set("motion",motion.x,motion.y,motion.z,ms);
    set("frame",normal.x,normal.y,normal.z,size);set("look",c.r,c.g,c.b,1);
    set("shape",grow,alpha,this.seed,kind);
  }
  /** `size`: how far its rays reach (m); `glow`: the light it throws (0-1). */
  flash(at:T.Vector3,size:number,glow:number,hex:number,now:number){
    this.put(at,this.none,this.none,size,hex,1.25,Math.min(1.3,.55+glow),KIND.flash,70+70*glow,now);
    if(!this.light||glow<=0)return;
    this.light.position.copy(at);this.light.color.setHex(hex);
    this.lit={at:now,power:glow};
  }
  /** Smoke or dust at a contact, carried along `way`. */
  smoke(at:T.Vector3,way:T.Vector3,count:number,size:number,hex:number,alpha:number,now:number){
    for(let i=0;i<count;i++){
      const a=(this.seed+i/count)*6.283;
      this.out.copy(way).add(this.side.set(Math.cos(a)*.7,.35+.3*Math.sin(a*2.3),Math.sin(a)*.7));
      this.put(this.side.copy(at).addScaledVector(this.out,size*.55),this.out.multiplyScalar(.7+1.1*this.seed),this.none,size*(.55+.6*this.seed),hex,2.6,alpha,KIND.puff,430+330*this.seed,now);
    }
  }
  /** Dust driven out along the ground from under a blow or a landing. */
  ground(at:T.Vector3,normal:T.Vector3,radius:number,count:number,hex:number,alpha:number,now:number){
    this.put(at,this.none,normal,radius,hex,1,alpha,KIND.ring,430+160*radius,now);
    for(let i=0;i<count;i++){
      const a=(this.seed+i/count)*6.283,speed=radius*(3.4+1.6*this.seed);
      this.out.set(Math.cos(a),0,Math.sin(a)).projectOnPlane(normal).normalize();
      this.side.copy(at).addScaledVector(this.out,radius*.16);
      this.out.multiplyScalar(speed).addScaledVector(normal,.35);
      this.put(this.side,this.out,normal,.13+.12*radius,hex,2.6,Math.min(1,alpha*1.7),KIND.puff,520+420*this.seed,now);
    }
  }
  update(now:number){
    this.material.uniforms.now!.value=now;
    this.particles.expire(now);
    this.mesh.visible=this.particles.active>0;
    if(this.light){
      const t=(now-this.lit.at)/BURST_LIGHT.ms;
      this.light.intensity=t>=0&&t<1?BURST_LIGHT.intensity*this.lit.power*(1-t)**2:0;
    }
  }
  clear(){
    this.particles.reset();this.mesh.visible=false;this.lit.at=-Infinity;this.seed=0;
    if(this.light)this.light.intensity=0;
  }
  dispose(){
    this.mesh.removeFromParent();this.light?.removeFromParent();this.light?.dispose();
    this.geometry.dispose();this.material.dispose();this.noise.dispose();
  }
}
