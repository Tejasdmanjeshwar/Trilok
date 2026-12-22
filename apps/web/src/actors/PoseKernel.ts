import {Quaternion} from "three";

/** Pairs of local rotations. Overwrite the first half of each pair. */
export function blendPacked(data:Float64Array,count:number,weight:number):void {
  const a=new Quaternion(),b=new Quaternion();
  for(let i=0;i<count*8;i+=8)
    a.fromArray(data,i).slerp(b.fromArray(data,i+4),weight).toArray(data,i);
}
