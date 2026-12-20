import * as THREE from "three";
import {propFrame,isCapsule,measureProps,sweepProps,type PropFrame,type PropContact} from "./PropCollisionShapes";

const V=THREE.Vector3;
type V=THREE.Vector3;
/** Opt-in only. All geometry lives outside the actors so it cannot change
 * their bounds, hit volumes, or grip solves. Cyan/gold show opposing kits. */
export class PropContactOverlay {
  private readonly lines=new THREE.LineSegments(new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({vertexColors:true,depthTest:false,depthWrite:false,transparent:true,opacity:.9}));
  private readonly previous=new Map<THREE.Object3D,PropFrame>();
  private lastMs=0;
  constructor(scene:THREE.Scene,private readonly layers={shapes:true,trails:true,markers:true}){
    this.lines.frustumCulled=false;this.lines.renderOrder=1000;scene.add(this.lines);
  }
  dispose():void{
    this.lines.removeFromParent();this.lines.geometry.dispose();this.lines.material.dispose();this.previous.clear();
  }
  update(ms:number,left:readonly THREE.Object3D[],right:readonly THREE.Object3D[]=[]):PropContact[]{
    const points:number[]=[],colors:number[]=[],current=new Map<THREE.Object3D,PropFrame>();
    const line=(a:V,b:V,color:number)=>{
      points.push(...a.toArray(),...b.toArray());
      const c=new THREE.Color(color);colors.push(c.r,c.g,c.b,c.r,c.g,c.b);
    };
    const contacts:PropContact[]=[];
    const valid=ms>this.lastMs&&ms-this.lastMs<150;
    for(const obj of [...left,...right]){
      if(!obj.visible)continue;
      const f=propFrame(obj),old=valid?this.previous.get(obj):undefined;
      current.set(obj,f);
      const color=left.includes(obj)?0x20ffff:0xffb520;
      const world=(p:V)=>p.clone().applyMatrix4(f.matrix);
      for(const s of f.shapes){
        const capsule=isCapsule(s);
        const a=capsule?s.a:new V(0,0,s.z-s.half.z),b=capsule?s.b:new V(0,0,s.z+s.half.z);
        if(old&&this.layers.trails)for(const p of [a,b])line(p.clone().applyMatrix4(old.matrix),world(p),0xff66aa);
        if(!this.layers.shapes)continue;
        const axis=b.clone().sub(a).normalize();
        if(!axis.lengthSq())axis.set(0,1,0);
        const x=Math.abs(axis.z)>.99?new V(1,0,0):new V().crossVectors(axis,new V(0,0,1)).normalize();
        const y=new V().crossVectors(axis,x);
        const n=s.kind==="box"?4:12;
        const ring=(p:V,i:number)=>{
          const t=i*2*Math.PI/n;
          const u=s.kind==="box"?(i%4<2?1:-1):Math.cos(t);
          const v=s.kind==="box"?((i+1)%4<2?1:-1):Math.sin(t);
          return world(p.clone().addScaledVector(x,u*(capsule?s.r:s.half.x)).addScaledVector(y,v*(capsule?s.r:s.half.y)));
        };
        for(let i=0;i<n;i++){
          for(const p of [a,b])line(ring(p,i),ring(p,i+1),color);
          if(n===4||i%3===0)line(ring(a,i),ring(b,i),color);
        }
        if(capsule)for(const p of [a,b])for(const side of [x,y]){
          const arc=(i:number)=>world(p.clone().addScaledVector(side,s.r*Math.cos(i*Math.PI/6))
            .addScaledVector(axis,(p===a?-1:1)*s.r*Math.sin(i*Math.PI/6)));
          for(let i=0;i<6;i++)line(arc(i),arc(i+1),color);
        }
      }
    }
    for(const l of left)for(const r of right){
      const a=current.get(l),b=current.get(r),u=this.previous.get(l),v=this.previous.get(r);
      if(!a||!b)continue;
      const hit=valid&&u&&v?sweepProps(u,v,a,b,this.lastMs,ms):measureProps(a,b,ms);
      if(!hit)continue;
      contacts.push(hit);
      if(this.layers.markers&&hit.touching)for(const axis of [new V(.045,0,0),new V(0,.045,0),new V(0,0,.045)])
        line(hit.point.clone().sub(axis),hit.point.clone().add(axis),0xff3030);
    }
    this.previous.clear();current.forEach((f,o)=>this.previous.set(o,f));this.lastMs=ms;
    const g=this.lines.geometry;
    if(!g.hasAttribute("position")||g.getAttribute("position").count<points.length/3){
      g.dispose();
      for(const key of ["position","color"])g.setAttribute(key,new THREE.BufferAttribute(new Float32Array(points.length),3));
    }
    for(const [key,data] of [["position",points],["color",colors]] as const){
      const attr=g.getAttribute(key);attr.array.set(data);attr.needsUpdate=true;
    }
    g.setDrawRange(0,points.length/3);
    return contacts;
  }
}
