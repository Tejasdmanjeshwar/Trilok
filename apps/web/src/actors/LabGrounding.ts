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
  private readonly feet:readonly THREE.Object3D[];
  /** Sole below the lowest foot joint at rest (m). */
  private readonly sole:number;
  /** Offset applied (m): what the review reports. */
  offset=0;
  /** The lower sole's height above the floor before the correction (m). */
  gap=0;
  constructor(feet:readonly THREE.Object3D[],restFloorY:number){
    if(!feet.length)throw new Error("Grounding needs foot joints");
    this.feet=feet;
    this.sole=this.lowest()-restFloorY;
  }
  private lowest():number{
    const p=new THREE.Vector3();
    return Math.min(...this.feet.map(f=>f.getWorldPosition(p).y));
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
