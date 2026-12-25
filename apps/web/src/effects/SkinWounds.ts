import * as THREE from "three";

/**
 * Phase 8 (owner, 25 Dec): wounds in the skin itself. Each is kept where it
 * is on the body at rest and drawn by the skin's own material, so it wraps
 * round the limb and bends with it: no meshes, no textures, no extra draw.
 * Looks only: what a wound does is combat/BodyCondition's.
 */
export type WoundKind="cut"|"chop"|"stab"|"bruise";
export const SKIN_WOUNDS={
  /** Kept per body; past it the slightest goes. */
  max:10,
  /** Half length and half width (m) at a slight wound and at a grave one. */
  size:{cut:[.035,.085,.0022,.0055],chop:[.022,.045,.005,.011],stab:[.006,.009,.006,.009],bruise:[.028,.06,.028,.06]} as Readonly<Record<WoundKind,readonly [number,number,number,number]>>,
  /** Blood runs down the skin this far at most (m), over so long (s). */
  flow:{cut:.16,chop:.24,stab:.2,bruise:0} as Readonly<Record<WoundKind,number>>,
  flowSeconds:9,
  /** A bruise comes up over this; blood dulls as it dries (s). */
  bruiseSeconds:5,drySeconds:45,
};
const CODE:Readonly<Record<WoundKind,number>>={cut:0,chop:1,stab:2,bruise:3};
export interface SkinContact{
  /** On the skin as posed now (world). */
  readonly point:THREE.Vector3;readonly normal:THREE.Vector3;
  /** The bone that carries it there. */
  readonly bone:THREE.Bone;
}
interface Wound{vertex:number;kind:WoundKind;grave:number;at:number;center:THREE.Vector4;along:THREE.Vector4;normal:THREE.Vector4;flow:THREE.Vector4}

const HEAD=/* glsl */`
#define SKIN_WOUNDS ${SKIN_WOUNDS.max}
uniform int uWounds;
uniform vec4 uWoundAt[SKIN_WOUNDS]; // centre, half length
uniform vec4 uWoundAlong[SKIN_WOUNDS]; // along it, half width
uniform vec4 uWoundOut[SKIN_WOUNDS]; // out of the skin, kind
uniform vec4 uWoundFlow[SKIN_WOUNDS]; // down it, how far the blood has run
uniform vec2 uWoundAge[SKIN_WOUNDS]; // come up 0-1, dried 0-1
varying vec3 vSkinRest;
float woundHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float woundNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(woundHash(i),woundHash(i+vec2(1,0)),f.x),mix(woundHash(i+vec2(0,1)),woundHash(i+vec2(1,1)),f.x),f.y);
}
// Colour and cover; wet; how deep under the skin (m).
void skinWounds(out vec4 tint,out float wet,out float deep){
  tint=vec4(0.);wet=0.;deep=0.;
  // Skin pulled far out of its shape (an armpit under a raised arm) would
  // pull the wound out with it.
  vec3 rx=dFdx(vSkinRest),ry=dFdy(vSkinRest),px=dFdx(vViewPosition),py=dFdy(vViewPosition);
  float slack=1.-smoothstep(2.6,5.,max(dot(px,px)/max(dot(rx,rx),1e-12),dot(py,py)/max(dot(ry,ry),1e-12)));
  for(int i=0;i<SKIN_WOUNDS;i++){
    if(i>=uWounds)break;
    vec4 at=uWoundAt[i],flow=uWoundFlow[i];
    vec3 d=vSkinRest-at.xyz;
    float reach=at.w*1.6+flow.w+.03;
    if(dot(d,d)>reach*reach)continue;
    vec3 T=uWoundAlong[i].xyz,N=uWoundOut[i].xyz,B=cross(N,T);
    float L=at.w,W=uWoundAlong[i].w,kind=uWoundOut[i].w,seed=float(i)*7.31+at.x*91.,dry=uWoundAge[i].y;
    // Not through to the far side of a limb.
    float side=smoothstep(-.055,-.03,dot(d,N))*slack;
    vec2 p=vec2(dot(d,T),dot(d,B));
    if(kind>2.5){
      float n=woundNoise(p*70.+seed)*.6+woundNoise(p*190.+seed)*.4;
      float r=length(p)/L+(n-.5)*.75;
      float m=side*(1.-smoothstep(.35,1.1,r))*uWoundAge[i].x;
      vec3 c=mix(vec3(.17,.045,.12),vec3(.36,.10,.12),smoothstep(.2,.95,r));
      float k=m*(.42+.38*n);
      tint=vec4(mix(tint.rgb,c,k),max(tint.a,k));
      continue;
    }
    float jag=(woundNoise(vec2(p.x*120.,seed))-.5)*W*.75;
    float x=p.x/L,open=W*sqrt(max(0.,1.-x*x));
    float e=abs(p.y+jag)-open; // under 0: in the wound
    float ends=smoothstep(1.35,.95,abs(x));
    float inside=side*(1.-smoothstep(-.0008,.0006,e))*step(abs(x),1.);
    float lip=side*ends*(1.-smoothstep(0.,.0035+W,e));
    float smear=side*ends*(1.-smoothstep(0.,.014,e+(woundNoise(p*230.+seed)-.35)*.014));
    // Blood: a few runs from along it, each its own way and length.
    float run=0.;
    if(flow.w>.001){
      vec3 F=flow.xyz,G=normalize(cross(N,F));
      float u=dot(d,F),v=dot(d,G),span=abs(dot(T,G))*L+.004;
      float start=clamp(v/max(span,.001),-1.,1.)*dot(T,F)*sign(dot(T,G)+1e-5)*L;
      u-=start;
      float bend=(woundNoise(vec2(u*38.,seed))-.5)*.009*smoothstep(0.,.05,u);
      // (Lanes: each may hold one run, off its middle; few reach far.)
      float lane=.0135,cell=floor((v+bend)/lane),h=woundHash(vec2(cell,seed)),h2=woundHash(vec2(seed,cell+3.7));
      float off=abs(fract((v+bend)/lane)-.3-.4*h2);
      float far=flow.w*(.12+.88*h*h)*step(.3,h2);
      float wide=(.07+.15*h)*mix(1.25,.7,clamp(u/max(far,.001),0.,1.))+.05*smoothstep(far-.01,far-.002,u);
      run=side*step(abs(v+bend),span)*step(-.002,u)*(1.-smoothstep(far-.004,far,u))*(1.-smoothstep(wide-.06,wide+.02,off));
    }
    vec3 blood=mix(vec3(.30,.008,.010),vec3(.115,.012,.010),dry);
    vec3 flesh=mix(vec3(.22,.012,.014),vec3(.075,.006,.006),smoothstep(0.,-W*.7,e));
    float k=max(run*.95,smear*.62);
    tint=vec4(mix(tint.rgb,blood,k),max(tint.a,k));
    float red=lip*.5*(1.-k);
    tint=vec4(mix(tint.rgb,vec3(.42,.085,.07),red),max(tint.a,red));
    tint=vec4(mix(tint.rgb,flesh,inside),max(tint.a,inside));
    wet=max(wet,max(max(run,inside),smear*.6)*(1.-.75*dry));
    deep=max(deep,inside*W*.8*smoothstep(0.,-W*.6,e));
    deep-=lip*(1.-inside)*W*.16+run*.0005;
  }
}
`;

/** Puts the wounds into a skin material (before it is first compiled). */
function paint(material:THREE.MeshStandardMaterial,uniforms:Record<string,THREE.IUniform>):void{
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader=shader.vertexShader
      .replace("#include <common>","#include <common>\nattribute vec3 skinRest;\nvarying vec3 vSkinRest;")
      .replace("#include <begin_vertex>","#include <begin_vertex>\nvSkinRest=skinRest;");
    shader.fragmentShader=shader.fragmentShader
      .replace("#include <common>","#include <common>\n"+HEAD)
      .replace("#include <color_fragment>",`#include <color_fragment>
        vec4 woundTint=vec4(0.);float woundWet=0.,woundDeep=0.;
        if(uWounds>0){skinWounds(woundTint,woundWet,woundDeep);diffuseColor.rgb=mix(diffuseColor.rgb,woundTint.rgb,woundTint.a);}`)
      .replace("#include <roughnessmap_fragment>","#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.2,woundWet*.85);")
      .replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
        if(uWounds>0){
          // The cut's depth as the light sees it (as a bump map does).
          vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);
          float det=dot(sx,r1)*faceDirection;
          vec3 grad=sign(det)*(dFdx(-woundDeep)*r1+dFdy(-woundDeep)*r2);
          normal=normalize(abs(det)*normal-clamp(grad,-abs(det)*1.4,abs(det)*1.4));
        }`);
  };
  material.customProgramCacheKey=()=>"skin-wounds";
}

/** One body's wounds. Made with the body at rest, before its first draw. */
export class SkinWounds{
  private readonly wounds:Wound[]=[];
  private readonly rest:THREE.BufferAttribute;
  private readonly normals:THREE.BufferAttribute|THREE.InterleavedBufferAttribute;
  /** The bone each vertex moves with most. */
  private readonly owner:Uint16Array;
  private readonly bones:Uint16Array;private readonly weights:Float32Array;
  private readonly restInverse:THREE.Matrix4[];
  private readonly uniforms:Record<string,THREE.IUniform>={
    uWounds:{value:0},
    ...Object.fromEntries(["uWoundAt","uWoundAlong","uWoundOut","uWoundFlow"].map(n=>[n,{value:Array.from({length:SKIN_WOUNDS.max},()=>new THREE.Vector4())}])),
    uWoundAge:{value:Array.from({length:SKIN_WOUNDS.max},()=>new THREE.Vector2())},
  };
  private settled=false;
  constructor(private readonly mesh:THREE.SkinnedMesh){
    const g=mesh.geometry,n=g.getAttribute("position").count,rest=new Float32Array(n*3),v=new THREE.Vector3();
    const index=g.getAttribute("skinIndex"),weight=g.getAttribute("skinWeight");
    this.owner=new Uint16Array(n);this.bones=new Uint16Array(n*4);this.weights=new Float32Array(n*4);
    mesh.updateWorldMatrix(true,true);
    for(let i=0;i<n;i++){
      mesh.getVertexPosition(i,v).toArray(rest,i*3);
      let most=-1;
      for(let k=0;k<4;k++){const w=weight.getComponent(i,k);this.weights[i*4+k]=w;this.bones[i*4+k]=index.getComponent(i,k);if(w>most){most=w;this.owner[i]=index.getComponent(i,k);}}
    }
    this.rest=new THREE.BufferAttribute(rest,3);
    this.normals=g.getAttribute("normal");
    g.setAttribute("skinRest",this.rest);
    // (Rest points are in the mesh's frame: into each bone's.)
    this.restInverse=mesh.skeleton.bones.map(b=>b.matrixWorld.clone().invert().multiply(mesh.matrixWorld));
    for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material])
      if(m instanceof THREE.MeshStandardMaterial)paint(m,this.uniforms);
  }
  get count():number{return this.wounds.length;}
  /** The skin nearest a point, or first met from it along `way` (an arrow's
   * flight), as posed now; null when none is near. */
  private find(point:THREE.Vector3,way?:THREE.Vector3):{vertex:number;turn:THREE.Matrix4;slide:THREE.Vector3;contact:SkinContact}|null{
    const bones=this.mesh.skeleton.bones,turns=bones.map((b,i)=>b.matrixWorld.clone().multiply(this.restInverse[i]!));
    const p=new THREE.Vector3(),d=way?.clone().normalize(),here=new THREE.Vector3();
    let best=-1,least=Infinity;
    const a=this.rest.array as Float32Array;
    for(let i=0;i<this.owner.length;i++){
      const x=a[i*3]!,y=a[i*3+1]!,z=a[i*3+2]!;
      let dx=-point.x,dy=-point.y,dz=-point.z;
      for(let k=i*4;k<i*4+4;k++){
        const w=this.weights[k]!;
        if(!w)continue;
        const e=turns[this.bones[k]!]!.elements;
        dx+=w*(e[0]!*x+e[4]!*y+e[8]!*z+e[12]!);dy+=w*(e[1]!*x+e[5]!*y+e[9]!*z+e[13]!);dz+=w*(e[2]!*x+e[6]!*y+e[10]!*z+e[14]!);
      }
      const square=dx*dx+dy*dy+dz*dz;
      let cost=square;
      if(d){
        const t=dx*d.x+dy*d.y+dz*d.z,off=square-t*t;
        if(off>.0009||t<-.2||t>.35)continue;
        cost=t+.3+off*20;
      }
      if(cost<least){least=cost;best=i;here.set(dx,dy,dz);}
    }
    if(best<0)return way?this.find(point):null;
    if(!d&&least>.04)return null;
    const turn=turns[this.owner[best]!]!;
    p.copy(here).add(point);
    const normal=new THREE.Vector3().fromBufferAttribute(this.normals,best).transformDirection(turn);
    // Between the vertices: the point itself, on the skin's plane there.
    const from=d?point.clone().addScaledVector(d,p.clone().sub(point).dot(d)):point.clone();
    const slide=from.sub(p);slide.addScaledVector(normal,-slide.dot(normal)).clampLength(0,.02);
    return {vertex:best,turn,slide,contact:{point:p.clone().add(slide),normal,bone:bones[this.owner[best]!]!}};
  }
  at(point:THREE.Vector3,way?:THREE.Vector3):SkinContact|null{return this.find(point,way)?.contact??null;}
  /** `travel`: the way the edge went across the body. `grave`: 0-1. */
  add(kind:WoundKind,point:THREE.Vector3,travel:THREE.Vector3|null,grave:number,now:number,way?:THREE.Vector3):SkinContact|null{
    const hit=this.find(point,way);
    if(!hit)return null;
    const back=hit.turn.clone().invert(),c=SKIN_WOUNDS,g=THREE.MathUtils.clamp(grave,0,1);
    const normal=new THREE.Vector3().fromBufferAttribute(this.normals,hit.vertex).normalize();
    const inSkin=(v:THREE.Vector3)=>v.transformDirection(back).addScaledVector(normal,-v.dot(normal));
    const along=travel&&travel.lengthSq()>1e-8?inSkin(travel.clone()):new THREE.Vector3();
    if(along.lengthSq()<.01)along.set(normal.y,normal.z,normal.x).cross(normal);
    along.normalize();
    // (Down as it stands now; under an overhang it drips, it does not run.)
    const down=inSkin(new THREE.Vector3(0,-1,0)),steep=down.length();
    const [l0,l1,w0,w1]=c.size[kind],center=new THREE.Vector3().fromBufferAttribute(this.rest,hit.vertex).add(inSkin(hit.slide.clone()).multiplyScalar(hit.slide.length()));
    const wound:Wound={vertex:hit.vertex,kind,grave:g,at:now,center:new THREE.Vector4(center.x,center.y,center.z,l0+(l1-l0)*g),
      along:new THREE.Vector4(along.x,along.y,along.z,w0+(w1-w0)*g),normal:new THREE.Vector4(normal.x,normal.y,normal.z,CODE[kind]),
      flow:new THREE.Vector4(...(steep>1e-3?down.divideScalar(steep):along.clone()).toArray(),c.flow[kind]*(.35+.65*g)*Math.min(1,steep*1.5))};
    if(this.wounds.length>=c.max){
      const least=this.wounds.reduce((a,b)=>b.grave<a.grave?b:a);
      this.wounds.splice(this.wounds.indexOf(least),1);
    }
    this.wounds.push(wound);
    this.settled=false;this.update(now);
    return hit.contact;
  }
  /** Blood runs and dries, bruises come up. Nothing to do once all have. */
  update(now:number):void{
    if(this.settled)return;
    const u=this.uniforms,c=SKIN_WOUNDS;
    this.settled=true;
    this.wounds.forEach((w,i)=>{
      const s=Math.max(0,(now-w.at)/1000),run=1-Math.exp(-3*Math.min(1,s/c.flowSeconds));
      (u.uWoundAt!.value as THREE.Vector4[])[i]!.copy(w.center);
      (u.uWoundAlong!.value as THREE.Vector4[])[i]!.copy(w.along);
      (u.uWoundOut!.value as THREE.Vector4[])[i]!.copy(w.normal);
      const f=(u.uWoundFlow!.value as THREE.Vector4[])[i]!.copy(w.flow);f.w*=run/.95;
      (u.uWoundAge!.value as THREE.Vector2[])[i]!.set(.25+.75*Math.min(1,s/c.bruiseSeconds),Math.min(1,s/c.drySeconds));
      if(s<c.drySeconds)this.settled=false;
    });
    u.uWounds!.value=this.wounds.length;
  }
  /** Every open wound as the body is posed now: where, out of the skin, how
   * grave and how old (s). (The vectors are used again: copy to keep.) */
  bleeding(now:number,visit:(wound:object,at:THREE.Vector3,out:THREE.Vector3,grave:number,age:number)=>void):void{
    const {turn,at,out}=this.posed;
    for(const w of this.wounds){
      if(w.kind==="bruise")continue;
      const bone=this.owner[w.vertex]!;
      turn.multiplyMatrices(this.mesh.skeleton.bones[bone]!.matrixWorld,this.restInverse[bone]!);
      visit(w,at.set(w.center.x,w.center.y,w.center.z).applyMatrix4(turn),
        out.set(w.normal.x,w.normal.y,w.normal.z).transformDirection(turn),w.grave,Math.max(0,now-w.at)/1000);
    }
  }
  private readonly posed={turn:new THREE.Matrix4(),at:new THREE.Vector3(),out:new THREE.Vector3()};
  clear():void{this.wounds.length=0;this.settled=false;this.update(0);}
}
