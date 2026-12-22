import * as THREE from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";

/** Lab only, before attachment and shadow setup. The draw hand always
 * takes arrow zero. All other arrows are rigid in the quiver's frame.
 * Each part owns its geometry. The gear retains material ownership. */
export function batchQuiver(gear:THREE.Object3D):void {
  const quiver=gear.getObjectByName("Quiver");
  if(!quiver)return;
  const spare=quiver.children.filter(child=>/^QuiverArrow[1-9]\d*$/.test(child.name));
  const groups=new Map<THREE.Material,THREE.BufferGeometry[]>();
  for(const arrow of spare){
    arrow.updateMatrix();
    for(const part of arrow.children){
      if(!(part instanceof THREE.Mesh)||Array.isArray(part.material)||part.children.length)return;
      part.updateMatrix();
      const parts=groups.get(part.material)??[];
      parts.push(part.geometry.clone().applyMatrix4(
        new THREE.Matrix4().multiplyMatrices(arrow.matrix,part.matrix)));
      groups.set(part.material,parts);
    }
  }
  const batches:THREE.Mesh[]=[];
  for(const [material,parts] of groups){
    const geometry=mergeGeometries(parts);
    if(!geometry){
      for(const mesh of batches)mesh.geometry.dispose();
      return;
    }
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name="QuiverSpareParts";
    mesh.matrixAutoUpdate=false;
    batches.push(mesh);
  }
  for(const arrow of spare){
    for(const part of arrow.children)(part as THREE.Mesh).geometry.dispose();
    arrow.clear();
    arrow.userData={};
    arrow.removeFromParent();
  }
  for(const mesh of batches)quiver.add(mesh);
}
