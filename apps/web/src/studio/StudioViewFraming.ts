import * as THREE from "three";
import {STUDIO_VIEWS,type StudioView} from "./StudioPresentation";

export interface FittedStudioView {
  readonly position:THREE.Vector3;
  readonly target:THREE.Vector3;
}

/**
 * Fit the real skinned geometry into the available perspective field of view.
 * Camera movement is presentation-only: it never scales the anatomy, changes
 * the skeletal root, or substitutes a fixed "tall character" zoom constant.
 * A fraction of the frustum is reserved for the Studio overlay.
 */
export function fittedStudioView(view:StudioView,
  bounds:THREE.Box3|undefined,aspect:number,verticalFovDegrees:number):FittedStudioView {
  if(!Number.isFinite(aspect)||aspect<=0||
    !Number.isFinite(verticalFovDegrees)||verticalFovDegrees<=0||
    verticalFovDegrees>=170)throw new Error("Invalid Studio camera projection");
  const preset=STUDIO_VIEWS[view];
  const baseTarget=new THREE.Vector3(...preset.target);
  const basePosition=new THREE.Vector3(...preset.position);
  if(!bounds||bounds.isEmpty())return {position:basePosition,target:baseTarget};
  const center=bounds.getCenter(new THREE.Vector3());
  const size=bounds.getSize(new THREE.Vector3());
  if(![center.x,center.y,center.z,size.x,size.y,size.z]
    .every(Number.isFinite))throw new Error("Invalid skinned view bounds");
  const halfFov=THREE.MathUtils.degToRad(verticalFovDegrees)*.5;
  const horizontalHalfFov=Math.atan(Math.tan(halfFov)*aspect);
  // The camera looks DOWN and diagonally across the anatomy. Vertical
  // height alone is insufficient: near-side feet/head corners use more
  // frustum area than the box's simple Y extent predicts. Fit all eight
  // actual world-space corners in view-space (no camera/mesh scaling).
  const direction=basePosition.sub(baseTarget).normalize();
  const cameraRight=new THREE.Vector3().crossVectors(
    new THREE.Vector3(0,1,0),direction).normalize();
  const cameraUp=new THREE.Vector3().crossVectors(
    direction,cameraRight).normalize();
  // Keep 12% of the frustum available for locomotion swing and overlay UI.
  const tangentV=Math.tan(halfFov)*.88;
  const tangentH=Math.tan(horizontalHalfFov)*.88;
  const offset=new THREE.Vector3();
  let distance=basePosition.distanceTo(baseTarget);
  for(const x of [bounds.min.x,bounds.max.x])
    for(const y of [bounds.min.y,bounds.max.y])
      for(const z of [bounds.min.z,bounds.max.z]){
        offset.set(x-center.x,y-center.y,z-center.z);
        const towardCamera=offset.dot(direction);
        distance=Math.max(distance,
          towardCamera+Math.abs(offset.dot(cameraRight))/tangentH,
          towardCamera+Math.abs(offset.dot(cameraUp))/tangentV);
      }
  return {target:center,position:center.clone().addScaledVector(direction,distance)};
}
