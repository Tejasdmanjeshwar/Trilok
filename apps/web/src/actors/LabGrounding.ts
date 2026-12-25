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
  readonly lowest:()=>number;
  /** Sole below the lowest foot joint at rest (m). */
  readonly sole:number;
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
  solve(dt:number,floorY:number,current:number,free:boolean,
    /** Ground IK batch: the lift the clip itself shows here (its lowest
     * sole above its own floor, m): 0 standing, the height in a roll or a
     * jump. Clips with their own hip path are grounded to it instead of
     * trusted (their recorded hip height floated the body 5-12 cm). */
    authored=0):number{
    this.gap=this.lowest()-this.sole-floorY;
    if(free){this.offset=current;return current;}
    return this.solveError(dt,current,this.gap-authored,authored);
  }
  /** Ground IK batch: the same with the error already measured (how far the
   * deciding foot hangs above its target, m; GroundIK.pelvisError).
   * `lift`: the clip's own lift, allowed above the usual rise limit. */
  solveError(dt:number,current:number,error:number,lift=0,
    /** How far the body may be lowered (m); a clip that goes to the ground
     * (a roll) takes the hip height. */
    maxDrop=MAX_DROP):number{
    const want=THREE.MathUtils.clamp(current-error,-maxDrop,MAX_LIFT+Math.max(0,lift));
    const k=dt>0?1-Math.exp(-dt/EASE_SECONDS):1;
    this.offset+=(want-this.offset)*k;
    return this.offset;
  }
}
