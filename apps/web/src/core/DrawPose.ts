import {Matrix4, Quaternion, Vector3, type Object3D, type PerspectiveCamera} from "three";

/** Two local transforms for presentation only. Matrix-driven props and
 * skeletons use the same alpha. Never mutate bone quaternions or root positions. */
class PoseSlot {
  object!:Object3D;
  parent:Object3D|null=null;
  auto=true;
  camera?:PerspectiveCamera;
  fromFov=0;
  toFov=0;
  changed=false;
  readonly from=new Matrix4();
  readonly to=new Matrix4();
}

/** Reuse slots across consecutive live frames. Restore before any
 * contact, aim or input query, including when the WebGL draw throws. */
export class DrawPose {
  private readonly slots:PoseSlot[]=[];
  private count=0;
  private readonly a=new Vector3();
  private readonly b=new Vector3();
  private readonly scale=new Vector3();
  private readonly endScale=new Vector3();
  private readonly q=new Quaternion();
  private readonly endQ=new Quaternion();
  constructor(private readonly roots:readonly Object3D[]) {}

  private readonly remember=(object:Object3D)=>{
    const slot=this.slots[this.count]??=new PoseSlot();
    this.count++;
    slot.object=object;
    slot.camera=(object as PerspectiveCamera).isPerspectiveCamera ? object as PerspectiveCamera : undefined;
    if(slot.camera) slot.fromFov=slot.camera.fov;
    slot.parent=object.parent;
    slot.auto=object.matrixAutoUpdate;
    if(slot.auto) slot.from.compose(object.position,object.quaternion,object.scale);
    else slot.from.copy(object.matrix);
  };
  capture():void {
    this.count=0;
    for(const root of this.roots) root.traverseVisible(this.remember);
  }
  /** Discard references to replaced actors at reset. */
  clear():void { this.slots.length=this.count=0; }
  get active():boolean { return this.count>0; }

  apply(alpha:number):void {
    for(let i=0;i<this.count;i++){
      const s=this.slots[i]!, o=s.object;
      if(!o.visible||o.parent!==s.parent||o.matrixAutoUpdate!==s.auto) continue;
      if(s.camera){
        s.toFov=s.camera.fov;
        if(s.fromFov!==s.toFov){
          s.changed=true;
          s.camera.fov=s.fromFov+(s.toFov-s.fromFov)*alpha;
          s.camera.updateProjectionMatrix();
        }
      }
      if(s.auto) s.to.compose(o.position,o.quaternion,o.scale);
      else s.to.copy(o.matrix);
      if(s.from.equals(s.to)) continue;
      s.from.decompose(this.a,this.q,this.scale);
      if(s.auto){
        this.b.copy(o.position);
        this.endQ.copy(o.quaternion);
        this.endScale.copy(o.scale);
      } else s.to.decompose(this.b,this.endQ,this.endScale);
      // Do not blend teleports or changes of equipment scale.
      if(this.a.distanceToSquared(this.b)>1 || this.scale.distanceToSquared(this.endScale)>1e-8 ||
         !Number.isFinite(this.q.lengthSq()+this.endQ.lengthSq())) continue;
      s.changed=true;
      o.matrixAutoUpdate=false;
      o.matrix.compose(this.a.lerp(this.b,alpha),this.q.slerp(this.endQ,alpha),this.endScale);
      o.matrixWorldNeedsUpdate=true;
    }
  }
  restore():void {
    for(let i=0;i<this.count;i++){
      const s=this.slots[i]!;
      if(!s.changed) continue;
      if(s.camera && s.camera.fov!==s.toFov){
        s.camera.fov=s.toFov;
        s.camera.updateProjectionMatrix();
      }
      s.object.matrix.copy(s.to);
      s.object.matrixAutoUpdate=s.auto;
      s.changed=false;
    }
    for(const root of this.roots) root.updateMatrixWorld(true);
  }
}
