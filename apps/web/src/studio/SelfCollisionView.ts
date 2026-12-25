import {BufferAttribute,BufferGeometry,LineBasicMaterial,LineSegments,Vector3 as V,type Scene} from "three";
import type {SelfCollision} from "./SelfCollision";

export const bodyOptions={enabled:"Prevent self-clipping",volumes:"Body collision volumes",
  contacts:"Self-contact points",depth:"Penetration depth",targets:"Requested and achieved targets"};
export const bodyDefaults=()=>({enabled:true,volumes:false,contacts:false,depth:false,targets:false});
export type BodyOptions=ReturnType<typeof bodyDefaults>;
export function bodySwitches(container:HTMLElement,settings:BodyOptions,change:()=>void){
  for(const k of Object.keys(bodyOptions) as (keyof BodyOptions)[]){
    const label=document.createElement("label"),input=document.createElement("input");
    label.className="studio-switch";input.name=k;input.type="checkbox";
    const key="trilok.selfCollision.v1."+k;
    try{const stored=localStorage.getItem(key);if(stored!==null)settings[k]=stored==="true";}catch{/* Private storage */}
    input.checked=settings[k];
    input.onchange=()=>{
      settings[k]=input.checked;
      try{localStorage.setItem(key,String(input.checked));}catch{/* Session only */}
      change();
    };
    label.append(input,bodyOptions[k]);container.append(label);
  }
}

/** Independent of the character hierarchy and allocated only on request. */
export class SelfCollisionView{
  private readonly start=new V();
  private readonly end=new V();
  private lines?:LineSegments<BufferGeometry,LineBasicMaterial>;
  constructor(readonly scene:Scene,readonly options:BodyOptions){}
  dispose(){
    const l=this.lines;
    if(l){l.removeFromParent();l.geometry.dispose();l.material.dispose();this.lines=undefined;}
  }
  draw(...actors:(SelfCollision|undefined)[]){
    const f=this.options;
    if(!f.volumes&&!f.targets&&!f.contacts){this.dispose();return;}
    if(!this.lines){
      const g=new BufferGeometry();
      for(const k of ["position","color"])g.setAttribute(k,new BufferAttribute(new Float32Array(3*8192),3));
      this.lines=new LineSegments(g,new LineBasicMaterial({vertexColors:true,transparent:true,opacity:.83,depthTest:false,depthWrite:false}));
      this.lines.frustumCulled=false;this.lines.renderOrder=999;
      this.scene.add(this.lines);
    }
    const g=this.lines.geometry,position=g.getAttribute("position"),color=g.getAttribute("color");
    let i=0;
    const line=(a:V,b:V,c:number)=>{
      for(const v of [a,b]){
        position.setXYZ(i,v.x,v.y,v.z);
        color.setXYZ(i++,(c>>16)/255,((c>>8)&255)/255,(c&255)/255);
      }
    };
    const cross=(p:V,c:number)=>{
      for(let k=0;k<3;k++){
        const v=new V().setComponent(k,.038);
        line(p.clone().sub(v),p.clone().add(v),c);
      }
    };
    for(const a of actors){
      if(!a)continue;
      if(f.volumes)for(const p of [...a.body,...a.arms]){
        // Read the matrices being displayed into separate scratch endpoints.
        // Never write interpolated positions into the solver's swept history.
        const start=this.start,end=this.end;
        p.endpoints(start,end);
        const axis=end.clone().sub(start).normalize();
        if(!axis.lengthSq())axis.y=1;
        const u=new V().crossVectors(axis,Math.abs(axis.y)>.9?new V(1,0,0):new V(0,1,0)).normalize();
        const v=new V().crossVectors(axis,u);
        for(const side of [u,v])for(const sign of [-1,1]){
          const offset=side.clone().multiplyScalar(sign*p.r);
          line(start.clone().add(offset),end.clone().add(offset),0x48dcb6);
          const centre=sign===1?end:start;
          let prev=centre.clone().addScaledVector(side,p.r);
          for(let j=1;j<=8;j++){
            const t=j*Math.PI/8,next=centre.clone().addScaledVector(side,p.r*Math.cos(t)).addScaledVector(axis,sign*p.r*Math.sin(t));
            line(prev,next,0x48dcb6);prev=next;
          }
        }
      }
      if(f.contacts&&(a.depth>0||a.blocked))cross(a.depth>0?a.contact:a.obstruction,0xff3020);
      if(f.targets&&a.hasTarget){
        line(a.requested,a.achieved,0xffffff);cross(a.requested,0xff9e14);cross(a.achieved,0x15ffff);
      }
    }
    g.setDrawRange(0,i);position.needsUpdate=true;color.needsUpdate=true;
  }
}
export const depthText=(s:SelfCollision)=>s.depth>0?s.pair+" · "+(s.depth*1000).toFixed(1)+" mm":s.blocked?"Clear · path overlap "+(s.blockedDepth*1000).toFixed(1)+" mm":"Clear · 0 mm";
