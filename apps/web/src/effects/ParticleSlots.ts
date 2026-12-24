import type {InstancedBufferAttribute,InstancedBufferGeometry} from "three";

/** Dense live prefix shared by all attributes of an instanced batch.
 * The shader evaluates motion. CPU only moves a record when a slot expires. */
export class ParticleSlots {
  private readonly ends:Float64Array;
  private readonly secondary:Uint8Array;
  private readonly attributes:InstancedBufferAttribute[];
  private secondaryCount=0;
  private checkedAt=-Infinity;
  evicted=0;
  dropped=0;
  constructor(private readonly geometry:InstancedBufferGeometry,keys:string[],private readonly reserve:number){
    this.attributes=keys.map(key=>geometry.getAttribute(key) as InstancedBufferAttribute);
    const capacity=this.attributes[0]!.count;
    this.ends=new Float64Array(capacity);
    this.secondary=new Uint8Array(capacity);
    this.geometry.instanceCount=0;
  }
  get active(){return this.geometry.instanceCount;}
  expire(now:number){
    if(this.checkedAt===now||!this.active)return;
    this.checkedAt=now;
    for(let i=this.active-1;i>=0;i--){
      if(this.ends[i]!>now)continue;
      this.secondaryCount-=this.secondary[i]!;
      const last=--this.geometry.instanceCount;
      if(i===last)continue;
      this.ends[i]=this.ends[last]!;
      this.secondary[i]=this.secondary[last]!;
      for(const attribute of this.attributes){
        attribute.copyAt(i,attribute,last);
        attribute.needsUpdate=true;
      }
    }
  }
  take(now:number,lifeMs:number,secondary=false){
    this.expire(now);
    let slot=this.active;
    if(secondary&&(this.secondaryCount>=this.ends.length-this.reserve||slot===this.ends.length)){
      this.dropped++;return -1;
    }
    if(slot===this.ends.length){
      // Reclaim decorative debris first, then the contact closest to expiry.
      slot=0;
      for(let i=1;i<this.ends.length;i++){
        if(this.secondary[i]!>this.secondary[slot]!||
          (this.secondary[i]===this.secondary[slot]&&this.ends[i]!<this.ends[slot]!))slot=i;
      }
      this.evicted++;
      this.secondaryCount-=this.secondary[slot]!;
    }else this.geometry.instanceCount++;
    this.ends[slot]=now+lifeMs;
    this.secondary[slot]=Number(secondary);
    if(secondary)this.secondaryCount++;
    return slot;
  }
  reset(){
    this.geometry.instanceCount=this.secondaryCount=this.dropped=this.evicted=0;
    this.checkedAt=-Infinity;
  }
}
