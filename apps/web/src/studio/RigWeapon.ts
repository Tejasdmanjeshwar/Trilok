import {Matrix4,Vector3} from "three";
import {propFrame} from "./PropCollisionShapes";
import type {StudioMeleePropPreview} from "./StudioMeleeProps";
import type {RigLimb} from "./StudioRigCheck";

/** A fresh manual prop has its origin at the lead fist. All offsets are
 * construction coordinates, independent of world orientation and body size. */
export class RigWeapon{
  readonly lead:RigLimb;
  readonly support:RigLimb;
  readonly point=new Vector3();
  private readonly frame=new Matrix4();
  private readonly slot=new Vector3();
  private readonly axis=new Vector3();
  constructor(readonly prop:StudioMeleePropPreview,readonly fraction:number|null){
    this.lead=prop.hand==="right"?"hand_right":"hand_left";
    this.support=prop.hand==="right"?"hand_left":"hand_right";
    if(fraction===null)return;
    if(!Number.isFinite(fraction)||fraction<0||fraction>1)throw new RangeError("Invalid weapon fraction");
    const parts=propFrame(prop.object).shapes;
    const first=parts[0]!,last=parts.at(-1)!;
    if(first.kind==="blade"&&last.kind==="blade"){
      const start=first.a.y-first.r;
      this.point.y=start+fraction*(last.b.y+last.r-start);
    }else{
      const head=parts.find(p=>p.kind==="head");
      if(head?.kind==="head")this.point.lerpVectors(head.a,head.b,.5).multiplyScalar(fraction);
    }
  }
  world(out=new Vector3()){
    const s=this.prop.mainSocket;
    return out.copy(this.point).applyMatrix4(this.frame.multiplyMatrices(s.palm.matrixWorld,s.local));
  }
  /** Fit the second socket on each trial, including handle alignment.
   * Roll about the shaft is free. Both arms retain their calibrated limits. */
  closed(){return this.constraint().every(x=>Math.abs(x)<.008);}
  constraint(){
    const s=this.prop.otherSocket;
    if(!s)return [];
    this.world(this.slot);
    this.slot.set(0,-this.prop.fistSpacing(),0).applyMatrix4(this.frame);
    this.axis.set(0,1,0).transformDirection(this.frame);
    this.frame.multiplyMatrices(s.palm.matrixWorld,s.local);
    const gap=new Vector3().setFromMatrixPosition(this.frame).sub(this.slot);
    const turn=new Vector3(0,1,0).transformDirection(this.frame).sub(this.axis);
    return [...gap.multiplyScalar(8).toArray(),...turn.multiplyScalar(.8).toArray()];
  }
}
