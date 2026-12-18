import * as THREE from "three";

/**
 * C6.6 grounding (owner report: fighters float). The Lab's idles and the
 * locomotion mixer turn the joints but leave the hips at standing height, so
 * a crouched guard (the axe and sword-and-shield idles bend the knees about
 * 15 cm) lifts the feet off the floor.
 *
 * The usual fix, a pelvis offset: after the pose, find the lower foot's sole
 * and move the body so it rests on the floor (down when floating, up when
 * sinking). It eases (no pops between clips) and is clamped; clips that
 * carry their own hip path (jumps, rolls, falls) keep it instead.
 */
const EASE_SECONDS=.06,MAX_DROP=.4,MAX_LIFT=.15;
export class LabGrounding{
  /** The lowest point it rests on, now (world y). */
  private readonly lowest:()=>number;
  /** Sole below the lowest foot joint at rest (m). */
  private readonly sole:number;
  /** Offset applied (m): what the review reports. */
  offset=0;
  /** The lower sole's height above the floor before the correction (m). */
  gap=0;
  /** `feet`: the foot joints (the lowest of them rests on the floor), or a
   * measure of the lowest point (movement rework: the planted foot's sole
   * contacts while walking; the lowest joint was often the swinging toe,
   * pointed down, which put it on the floor and lifted the planted foot). */
  constructor(feet:readonly THREE.Object3D[]|(()=>number),restFloorY:number){
    if(typeof feet==="function")this.lowest=feet;
    else{
      if(!feet.length)throw new Error("Grounding needs foot joints");
      const p=new THREE.Vector3();
      this.lowest=()=>Math.min(...feet.map(f=>f.getWorldPosition(p).y));
    }
    this.sole=this.lowest()-restFloorY;
  }
  /** After the pose is applied (world matrices current): how far to move the
   * drawn body vertically, eased from the last frame. `current`: the
   * body's present vertical offset; `free`: a clip with its own hip path
   * (returns it unchanged, and the ease restarts from it). */
  solve(dt:number,floorY:number,current:number,free:boolean):number{
    this.gap=this.lowest()-this.sole-floorY;
    if(free){this.offset=current;return current;}
    const want=THREE.MathUtils.clamp(current-this.gap,-MAX_DROP,MAX_LIFT);
    const k=dt>0?1-Math.exp(-dt/EASE_SECONDS):1;
    this.offset+=(want-this.offset)*k;
    return this.offset;
  }
}
