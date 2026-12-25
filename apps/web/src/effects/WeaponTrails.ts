import {airUniforms,refraction,type AirWake} from "./AirWake";
import * as T from "three";
import {weaponParts} from "../combat/WeaponSurfaces";
import type {PropFrame} from "../studio/PropCollisionShapes";

const styles={
  sword:[185,.34,.8,0],greatsword:[250,.48,.8,1],axe:[190,.18,.7,2],
  blunt:[210,.22,.5,3],thrust:[110,.028,.6,4],
} as const;
export type TrailStyle=keyof typeof styles;
export function trailStyle(id:string,thrust:boolean):TrailStyle{
  return thrust?"thrust":id==="sword"||id==="greatsword"?id:id.endsWith("-axe")?"axe":"blunt";
}
/** Sample the scoring geometry. The blunt profile spans the head, never the shaft. */
export function trailEdge(frame:PropFrame,style:TrailStyle,a:T.Vector3,b:T.Vector3){
  const parts=weaponParts(frame);
  const edge=parts.find(p=>p.surface==="tip")??parts.find(p=>p.surface==="edge"||p.surface==="blunt");
  if(!edge)return false;
  const s=edge.shape;
  b.copy(s.b);
  if(style==="axe")a.copy(s.a);
  else if(style==="blunt"){
    a.copy(s.a);a.y-=s.r;b.y+=s.r;
  }else if(style==="thrust"){
    a.copy(b);a.x-=.014;b.x+=.014;
  }else{
    a.copy(b);a.y-=styles[style][1];
  }
  a.applyMatrix4(frame.matrix);b.applyMatrix4(frame.matrix);
  return true;
}

const count=32;
const shader=`
  varying vec2 v;
  uniform float profile,power;
  float grain(vec2 p){
    return fract(sin(dot(p,vec2(41.35,87.13)))*1784.45);
  }
  float silk(vec2 p){
    vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(grain(i),grain(i+vec2(1.,0.)),f.x),mix(grain(i+vec2(0.,1.)),grain(i+1.),f.x),f.y);
  }
  void main(){
    // age: 0 at the weapon, 1 where it has died away. y: 1 at its far edge.
    float age=clamp(v.x,0.,1.),y=v.y;
    bool heavy=profile==2.||profile==3.;
    // The wake closes toward the path of the edge (a head's, on its middle).
    float inner=heavy?0.:smoothstep(age*.72-.12,age*.72+.5,y);
    float middle=1.-smoothstep(.35-.2*age,1.-.45*age,abs(y-.5)*2.);
    float body=(heavy?middle:inner*(1.-smoothstep(.965,1.,y)))*(1.-smoothstep(.55,1.,age));
    // Air drawn out along the arc in threads, not blocks.
    float threads=silk(vec2(age*3.2+power*3.,y*(profile==1.?30.:17.)))*.65+silk(vec2(age*7.,y*61.))*.35;
    float streak=smoothstep(.42,.86,threads);
    float edge=heavy?0.:exp(-pow((y-.955)/.028,2.))*(1.-age);
    float lead=exp(-age*8.);
    vec3 tint=vec3(.88,.94,1.);
    float alpha=body*(.1+.52*streak*(1.-age)+.34*lead)+edge*.85;
    if(profile==1.)alpha=body*(.09+.58*streak*(1.-age)+.4*lead)+edge*.7;
    if(profile==2.)alpha=body*(.1+.62*streak*(1.-age)+.3*lead);
    if(profile==3.){alpha=body*(.1+.5*streak*(1.-age)+.16*lead);tint=vec3(.8,.72,.58);}
    alpha*=smoothstep(0.,.05,age);
    if(profile==4.)alpha=1.-smoothstep(.1,1.,abs(y-.5)*2.+age*.6);
    // Pressed air bends what is behind it: out ahead of the edge, back in
    // its wake. A broad or heavy weapon presses most.
    vec2 gradient=vec2(dFdx(y),dFdy(y)),across=gradient/max(.00001,length(gradient));
    float push=profile==1.?17.:profile==2.?14.:profile==3.?20.:profile==4.?4.:6.;
    // (As a lens does: one smooth swell, never cut up by the threads.)
    float swell=silk(vec2(age*2.6+power*3.,y*2.4))-.5,bow=sin(y*3.1416)*(.7+swell);
    vec2 displacement=(across*bow+vec2(-across.y,across.x)*swell*.8)*push*(.75+.7*power)*pow(1.-age,.7);
    gl_FragColor=vec4(tint,alpha*strength);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor=refractScene(gl_FragColor,displacement,smoothstep(0.,.5,body)*min(1.,strength*2.2)*(1.-age*age));
  }`;
/** A bounded strip per fighter. Disconnected spans get no triangles. */
export class WeaponTrail {
  private readonly points=Array.from({length:count},()=>({a:new T.Vector3(),b:new T.Vector3(),at:0,join:false}));
  private readonly a=new T.Vector3();
  private readonly b=new T.Vector3();
  private readonly pos=new T.BufferAttribute(new Float32Array(count*6),3).setUsage(T.DynamicDrawUsage);
  private readonly uv=new T.BufferAttribute(new Float32Array(count*4),2).setUsage(T.DynamicDrawUsage);
  private readonly indices=new T.BufferAttribute(new Uint16Array((count-1)*6),1).setUsage(T.DynamicDrawUsage);
  private readonly geometry=new T.BufferGeometry().setAttribute("position",this.pos).setAttribute("uv",this.uv).setIndex(this.indices);
  private readonly material=new T.ShaderMaterial({
    transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true,
    uniforms:{...airUniforms(),profile:{value:0},strength:{value:0},power:{value:0}},
    vertexShader:"varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:refraction+"uniform float strength;\n"+shader,
  });
  readonly mesh=new T.Mesh(this.geometry,this.material);
  private key="";
  private speed=0;
  /** A committed blow (heavy, a charge, a leap): it presses more air. */
  private power=0;
  private shapes?:PropFrame["shapes"];
  private readonly rotation=new T.Quaternion();
  private readonly previous=new T.Quaternion();
  private readonly offset=new T.Vector3();
  private readonly lastOffset=new T.Vector3();
  private readonly scale=new T.Vector3();
  private readonly between=new T.Matrix4();
  private readonly posAt=new T.Vector3();
  private readonly rotAt=new T.Quaternion();
  private style:TrailStyle="sword";
  private length=0;
  private cursor=0;
  private last(){return this.points[(this.cursor+count-1)%count]!;}
  private lastPulse=-Infinity;
  private lastDust=-Infinity;
  private readonly travel=new T.Vector3();
  constructor(scene:T.Scene,private readonly air?:AirWake,
    private readonly gust?:(p:T.Vector3,v:T.Vector3,style:TrailStyle,now:number)=>void){
    air?.attach(this.mesh);
    this.mesh.visible=false;this.mesh.name="Weapon sweep";this.mesh.frustumCulled=false;scene.add(this.mesh);
  }
  /** `mps`: the measured swing (SwingMeter), or the edge's own travel. */
  sample(key:string,frame:PropFrame,thrust:boolean,now:number,mps?:number,power=0){
    const style=trailStyle(frame.id,thrust);
    if(!trailEdge(frame,style,this.a,this.b)){this.break();return;}
    if(style!==this.style||this.shapes!==frame.shapes){
      this.clear();this.style=style;this.shapes=frame.shapes;
    }
    const prev=this.last(),dt=now-prev.at;
    if(key===this.key&&dt<=0)return;
    frame.matrix.decompose(this.offset,this.rotation,this.scale);
    const span=Math.max(this.b.distanceTo(prev.b),this.a.distanceTo(prev.a));
    const angle=this.previous.angleTo(this.rotation);
    const swing=mps??span*1000/dt;
    const join=key===this.key&&dt>0&&dt<=55&&span<1.3&&angle<2&&swing>1.3;
    this.power=power;
    if(join)this.speed=T.MathUtils.clamp(swing/12,.35,1);
    if(join&&swing>3.5&&style!=="thrust"&&style!=="sword"){
      this.travel.subVectors(this.b,prev.b).multiplyScalar(1000/dt);
      if(style==="blunt"&&now-this.lastPulse>=60){
        this.air?.pulse(this.b,this.travel,now,"head",1+.7*power);this.lastPulse=now;
      }
      if(now-this.lastDust>=68){
        this.gust?.(this.a.y<this.b.y?this.a:this.b,this.travel,style,now);
        this.lastDust=now;
      }
    }
    // Subdivide large angular steps around the grip instead of cutting
    // straight across the arc between low-frequency animation samples.
    const steps=join?Math.min(4,Math.ceil(Math.max(span/.22,angle/.2))):1;
    for(let i=1;i<=steps;i++){
      const t=i/steps,next=this.points[this.cursor]!;
      if(i<steps){
        this.between.compose(this.posAt.lerpVectors(this.lastOffset,this.offset,t),
          this.rotAt.slerpQuaternions(this.previous,this.rotation,t),this.scale);
        trailEdge({id:frame.id,shapes:frame.shapes,matrix:this.between},style,next.a,next.b);
      }else{next.a.copy(this.a);next.b.copy(this.b);}
      next.at=now-dt*(1-t);next.join=join;
      this.cursor=(this.cursor+1)%count;this.length=Math.min(count,this.length+1);
    }
    this.previous.copy(this.rotation);this.lastOffset.copy(this.offset);this.key=key;
  }
  break(){this.key="";}
  update(now:number){
    const [life,,strength,profile]=styles[this.style];
    let written=0;
    for(let i=0;i<this.length;i++){
      const sample=this.points[(this.cursor+count-1-i)%count]!;
      const age=(now-sample.at)/(life*(1+.4*this.power));
      if(age>1){this.length=i;break;}
      const j=i*2;
      this.pos.setXYZ(j,sample.a.x,sample.a.y,sample.a.z);this.pos.setXYZ(j+1,sample.b.x,sample.b.y,sample.b.z);
      this.uv.setXY(j,age,0);this.uv.setXY(j+1,age,1);
      if(i&&this.points[(this.cursor+count-i)%count]!.join){
        const index=this.indices.array;
        index[written++]=j-2;index[written++]=j-1;index[written++]=j;
        index[written++]=j;index[written++]=j-1;index[written++]=j+1;
      }
    }
    this.mesh.visible=written>0;
    if(!written)return;
    this.geometry.setDrawRange(0,written);
    this.material.uniforms.profile!.value=profile;this.material.uniforms.strength!.value=Math.min(1.1,strength*this.speed*(1+.45*this.power));
    this.material.uniforms.power!.value=this.power;
    this.pos.needsUpdate=this.uv.needsUpdate=this.indices.needsUpdate=true;
  }
  clear(){this.lastPulse=this.lastDust=-Infinity;this.break();this.length=0;this.mesh.visible=false;}
  dispose(){this.mesh.removeFromParent();this.geometry.dispose();this.material.dispose();}
}
