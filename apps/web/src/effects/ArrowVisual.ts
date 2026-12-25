import * as THREE from "three";
import {mergeGeometries} from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Stylized medieval arrow, pointing along local +Y. Shared by both flight renderers. */
export const ARROW_TIP_OFFSET = .70;
/** Length of the visual from nock to tip (m), at scale 1 (sized for the
 * old proxies). */
export const ARROW_VISUAL_LENGTH = 1.25;
/** A visual's scale for a fighter of this height (m): a real arrow is about
 * 0.42 of the archer's height, and slimmer than the stylized one. */
export function arrowVisualScale(archerHeightMeters:number):THREE.Vector3 {
  const s=.42*archerHeightMeters/ARROW_VISUAL_LENGTH;
  return new THREE.Vector3(s*.7,s,s*.7);
}
export interface ArrowPalette {
  readonly shaft?: number;
  readonly head?: number;
  readonly feathers?: number;
}
/** One geometry and one material for every arrow of a colour: each is one
 * draw, so as many as the fight leaves behind can stay. */
const made=new Map<string,THREE.BufferGeometry>();
const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.72,metalness:.08,side:THREE.DoubleSide});
function arrowGeometry(palette:ArrowPalette):THREE.BufferGeometry {
  const colors=[palette.shaft??0x8d6741,palette.head??0x8f9792,palette.feathers??0xd9e5cf],key=colors.join();
  let geometry=made.get(key);
  if(geometry)return geometry;
  const part=(g:THREE.BufferGeometry,hex:number)=>{
    const c=new THREE.Color(hex),n=g.getAttribute("position").count;
    g.setAttribute("color",new THREE.BufferAttribute(Float32Array.from({length:n*3},(_,i)=>c.toArray()[i%3]!),3));
    return g;
  };
  // Three feather vanes: distinct silhouette even when seen from above.
  const shape=new THREE.Shape();
  shape.moveTo(.027,-.51);
  for(const [x,y] of [[.17,-.48],[.20,-.40],[.125,-.29],[.032,-.33]] as const)shape.lineTo(x,y);
  shape.closePath();
  geometry=mergeGeometries([
    part(new THREE.CylinderGeometry(.027,.031,1.05,7),colors[0]!),
    part(new THREE.ConeGeometry(.085,.20,6).translate(0,.60,0),colors[1]!),
    part(new THREE.CylinderGeometry(.044,.044,.085,6).translate(0,-.51,0),colors[1]!),
    ...[0,1,2].map(i=>part(new THREE.ShapeGeometry(shape).rotateY(i*Math.PI*2/3),colors[2]!)),
  ]);
  made.set(key,geometry);
  return geometry;
}
export function createArrowVisual(palette:ArrowPalette={}):THREE.Group {
  const arrow=new THREE.Group();
  arrow.name="MedievalArrow";
  arrow.add(new THREE.Mesh(arrowGeometry(palette),material));
  return arrow;
}
