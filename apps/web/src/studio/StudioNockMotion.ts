import * as THREE from "three";
import type {NockTiming} from "./StudioNockFromQuiver";

/**
 * Where the draw hand goes, and where the arrow in it points, during
 * Bow · arrow from quiver (presentation only). All points are world space,
 * measured each frame from the body, quiver and bow:
 * - to the grab: onto the nock of the quiver's front arrow;
 * - lift: up and a little out along the quiver's line; the arrow slides out
 *   through the quiver mouth (it points from the hand through the rim
 *   point, so it never cuts the quiver wall or the back);
 * - swing: out and over the draw-side shoulder, clear of the head, then
 *   down to the braced string from above and behind, on one smooth curve;
 *   once the arrow is clear of the quiver its tip turns out to the draw
 *   side (away from the body), then forward onto the arrow line;
 * - settle: the nock on the braced string, the arrow from it through the
 *   rest.
 */
export interface NockScene {
  /** Nock of the arrow the hand takes, where its shaft crosses the quiver
   * mouth, and the quiver's axis out of its mouth. */
  readonly arrowNock:THREE.Vector3;
  readonly arrowRim:THREE.Vector3;
  readonly quiverUp:THREE.Vector3;
  /** Torso frame (+X body left, +Y up, +Z forward) and its scale. */
  readonly torso:THREE.Matrix4;
  readonly shoulderX:number;
  readonly clavicleY:number;
  /** -1 for a right draw hand, +1 for a left one (torso X). */
  readonly side:-1|1;
  /** Braced string centre and the arrow rest on the bow (world). */
  readonly string:THREE.Vector3;
  readonly rest:THREE.Vector3;
  readonly arrowLength:number;
}
export interface NockPose {
  /** Where the drawing fingers should be. */
  readonly hand:THREE.Vector3;
  /** Direction from the arrow's nock to its tip. */
  readonly tip:THREE.Vector3;
}

const smooth=(x:number)=>{const c=Math.min(1,Math.max(0,x));return c*c*(3-2*c);};
const axisOf=(m:THREE.Matrix4,i:number)=>new THREE.Vector3().setFromMatrixColumn(m,i).normalize();
/** Turn unit direction a toward b by share w (shortest arc). */
function toward(a:THREE.Vector3,b:THREE.Vector3,w:number):THREE.Vector3{
  if(w<=0)return a.clone().normalize();
  const q=new THREE.Quaternion().setFromUnitVectors(a.clone().normalize(),b.clone().normalize());
  return a.clone().normalize().applyQuaternion(new THREE.Quaternion().slerp(q,Math.min(1,w)));
}
const scaleOf=(s:NockScene)=>s.shoulderX/.17;

/** Top of the lift: up the quiver's line and a little out to the draw side. */
export function nockLiftPoint(s:NockScene):THREE.Vector3{
  const k=scaleOf(s);
  return s.arrowNock.clone().addScaledVector(s.quiverUp,.3*k)
    .addScaledVector(axisOf(s.torso,0),s.side*.08*k);
}
/** Over the shoulder: high above the draw-side shoulder (the hand passes
 * at least an arm's bend from it, elbow up), a little outside it, beside the head. */
export function nockOverPoint(s:NockScene):THREE.Vector3{
  const k=scaleOf(s);
  return new THREE.Vector3(s.side*(s.shoulderX+.12*k),s.clavicleY+.34*k,.02*k).applyMatrix4(s.torso);
}
/** Just above and behind the string: the hand comes down onto it. */
export function nockApproachPoint(s:NockScene):THREE.Vector3{
  const k=scaleOf(s);
  const along=s.rest.clone().sub(s.string).normalize();
  return s.string.clone().addScaledVector(axisOf(s.torso,1),.08*k).addScaledVector(along,-.06*k);
}

export function nockPose(t:number,m:NockTiming,s:NockScene):NockPose{
  const along=s.rest.clone().sub(s.string).normalize();
  const lifted=nockLiftPoint(s);
  // Through the rim while any of the shaft is still in the quiver.
  const pivot=(hand:THREE.Vector3)=>s.arrowRim.clone().sub(hand).normalize();
  if(t<=m.lift)return {hand:s.arrowNock.clone(),tip:pivot(s.arrowNock)};
  if(t<=m.swing){
    const hand=s.arrowNock.clone().lerp(lifted,smooth((t-m.lift)/(m.swing-m.lift)));
    return {hand,tip:pivot(hand)};
  }
  if(t<=m.settle){
    const u=(t-m.swing)/(m.settle-m.swing);
    const curve=new THREE.CatmullRomCurve3([lifted,nockOverPoint(s),nockApproachPoint(s),s.string],
      false,"centripetal");
    // Even speed along the curve (arc length), eased at both ends.
    const hand=curve.getPointAt(smooth(u));
    // Out of the quiver, the tip turns out to the draw side and a little
    // down, then onto the arrow line.
    const out=axisOf(s.torso,0).multiplyScalar(s.side).addScaledVector(axisOf(s.torso,1),-.35)
      .addScaledVector(axisOf(s.torso,2),-.2).normalize();
    const tip=toward(toward(pivot(hand),out,smooth(u/.5)),along,smooth((u-.35)/.65));
    return {hand,tip};
  }
  return {hand:s.string.clone(),tip:along};
}
