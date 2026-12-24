import {ParticleSlots} from "./ParticleSlots";
import * as THREE from "three";
import type {Footfall} from "./Footfalls";

const CAPACITY=20;
const smooth=(t:number)=>t*t*(3-2*t);
/** Seamless multi-scale noise. One generated texture shared by every puff. */
export function dustNoise(){
  const size=128,bytes=new Uint8Array(size*size);
  let seed=1847;
  for(const grid of [4,8,16,32]){
    const values=Float32Array.from({length:grid*grid},()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296);
    const value=(x:number,y:number)=>values[(y%grid)*grid+x%grid]!;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=x*grid/size,v=y*grid/size,i=Math.floor(u),j=Math.floor(v),a=smooth(u-i),b=smooth(v-j);
      const n=(value(i,j)*(1-a)+value(i+1,j)*a)*(1-b)+(value(i,j+1)*(1-a)+value(i+1,j+1)*a)*b;
      const index=y*size+x;
      bytes[index]=bytes[index]!+Math.floor(n*120*Math.pow(4/grid,.8));
    }
  }
  const map=new THREE.DataTexture(bytes,size,size,THREE.RedFormat);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.generateMipmaps=true;map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}
export function dustCount(step:Footfall,low:boolean){
  if(step.surface==="sandstone"&&step.strength<.16)return 0;
  return low?1:step.surface==="soil"?3:step.strength>.68?2:1;
}

/** World-space puffs stay behind as the foot rises. Each quad fades into
 * the tangent plane of its own contact, even on an uneven patch. */
export class FootDust {
  private readonly noise=dustNoise();
  private readonly geometry=new THREE.InstancedBufferGeometry();
  private readonly material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,premultipliedAlpha:true,
    uniforms:{noiseMap:{value:this.noise},clockMs:{value:0}},
    vertexShader:`
      uniform float clockMs;
      attribute vec4 originTime, driftLife, surfaceSize, shape;
      varying vec2 local;
      varying vec4 params;
      varying float floorFade;
      void main(){
        float age=clamp((clockMs-originTime.w)/driftLife.w,0.,1.);
        float spread=1.-pow(1.-age,2.);
        float size=surfaceSize.w*(1.+1.45*spread);
        vec3 n=surfaceSize.xyz;
        vec3 center=originTime.xyz+driftLife.xyz*spread+n*size*(.09+.14*age);
        vec3 viewRight=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x);
        vec3 viewUp=vec3(viewMatrix[0].y,viewMatrix[1].y,viewMatrix[2].y);
        vec3 world=center+size*(viewRight*position.x*shape.z+viewUp*position.y*.72);
        floorFade=dot(world-originTime.xyz,n)/size;
        local=uv*2.-1.;
        params=vec4(age,shape.x,shape.y,shape.w);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      uniform sampler2D noiseMap;
      varying vec2 local;
      varying vec4 params;
      varying float floorFade;
      void main(){
        float t=params.x, seed=params.z;
        float c=cos(seed),s=sin(seed);
        vec2 uvNoise=mat2(c,-s,s,c)*local*.36+vec2(seed,t*.21);
        float noise=texture2D(noiseMap,uvNoise).r;
        float edge=length(local)+.48*(.45-noise)+.23*t;
        float mask=(1.-smoothstep(.18,.94,edge))*smoothstep(.03+.39*t,.51+.22*t,noise);
        float alpha=params.y*mask*smoothstep(0.,.15,t)*(1.-smoothstep(.18,1.,t))*smoothstep(0.,.15,floorFade);
        vec3 tint=mix(vec3(.36,.27,.18),vec3(.19,.12,.07),params.w);
        gl_FragColor=vec4(tint,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <premultiplied_alpha_fragment>
      }`,
  });
  private readonly mesh=new THREE.Mesh(this.geometry,this.material);
  private cursor=0;
  readonly particles:ParticleSlots;
  private readonly side=new THREE.Vector3();
  private put(name:string,slot:number,x:number,y:number,z:number,w:number){
    const a=this.geometry.getAttribute(name) as THREE.InstancedBufferAttribute;
    a.setXYZW(slot,x,y,z,w);a.needsUpdate=true;
  }
  constructor(scene:THREE.Scene){
    const plane=new THREE.PlaneGeometry(1,1);
    this.geometry.setIndex(plane.index);
    this.geometry.setAttribute("position",plane.attributes.position!);
    this.geometry.setAttribute("uv",plane.attributes.uv!);
    for(const key of ["originTime","driftLife","surfaceSize","shape"])
      this.geometry.setAttribute(key,new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY*4),4).setUsage(THREE.DynamicDrawUsage));
    this.particles=new ParticleSlots(this.geometry,["originTime","driftLife","surfaceSize","shape"],6);
    this.mesh.name="FootDust";this.mesh.frustumCulled=false;this.mesh.visible=false;
    scene.add(this.mesh);
  }
  emit(step:Footfall,now:number,low:boolean,secondary=false){
    const {point,normal,drift,strength,surface}=step;
    const count=dustCount(step,low);
    for(let i=0;i<count;i++){
      this.cursor++;
      const seed=(this.cursor*.61803399)%1;
      const life=190+105*strength+50*seed;
      const travel=.045+.14*strength+.035*i;
      const spread=(i===0?0:i===1?1:-1)*.065;
      const slot=this.particles.take(now,life,secondary);
      if(slot<0)continue;
      this.put("originTime",slot,point.x,point.y,point.z,now);
      const side=this.side.crossVectors(normal,drift).multiplyScalar(spread);
      this.put("driftLife",slot,drift.x*travel+side.x,drift.y*travel+side.y,drift.z*travel+side.z,life);
      this.put("surfaceSize",slot,normal.x,normal.y,normal.z,.08+.045*strength+.015*seed);
      this.put("shape",slot,.09+.09*strength,seed*6.28,1.1+.45*seed,surface==="soil"?1:0);

    }
  }
  update(now:number){
    this.material.uniforms.clockMs!.value=now;
    this.particles.expire(now);
    this.mesh.visible=this.particles.active>0;
  }
  reset(){this.mesh.visible=false;this.cursor=0;this.particles.reset();}
  dispose(){this.mesh.removeFromParent();this.geometry.dispose();this.material.dispose();this.noise.dispose();}
}
