import {Vector3,type Matrix4} from "three";

interface Coverage {halfMeters:number;spreadShare:number;maxHalfMeters:number;stepMeters:number}

/** Quantize in the directional light's image plane. Snapping world X/Z
 * still moves both projected axes by fractions of a texel. */
export class ShadowGrid {
  half=0;
  private readonly right=new Vector3();
  private readonly up=new Vector3();
  private readonly midpoint=new Vector3();
  private readonly other=new Vector3();
  constructor(offset:Vector3) {
    this.right.set(0,1,0).cross(offset).normalize();
    this.up.crossVectors(offset,this.right).normalize();
  }
  center(a:Matrix4,b:Matrix4,c:Coverage,size:number):Vector3 {
    const mid=this.midpoint.setFromMatrixPosition(a);
    const other=this.other.setFromMatrixPosition(b);
    const needed=Math.min(c.maxHalfMeters,c.halfMeters+mid.distanceTo(other)*c.spreadShare);
    // Expand immediately, shrink with a quarter-step of hysteresis.
    if(needed>this.half || needed<this.half-1.25*c.stepMeters)
      this.half=Math.min(c.maxHalfMeters,Math.ceil(needed/c.stepMeters)*c.stepMeters);
    mid.lerp(other,.5).y=0;
    const texel=2*this.half/size;
    const x=mid.dot(this.right),y=mid.dot(this.up);
    return mid.addScaledVector(this.right,Math.round(x/texel)*texel-x)
      .addScaledVector(this.up,Math.round(y/texel)*texel-y);
  }
}
