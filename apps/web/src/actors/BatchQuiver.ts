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

/** Only for rigid, exclusively owned direct children, before attachment.
 * Preserve the parent socket, independent visibility and material identity. */
export function batchRigidParts(root:THREE.Object3D):void {
  const groups=new Map<string,THREE.Mesh[]>();
  for(const part of root.children){
    if(!(part instanceof THREE.Mesh)||part instanceof THREE.SkinnedMesh||part instanceof THREE.InstancedMesh||
      part.children.length||!part.visible||!part.matrixAutoUpdate||Array.isArray(part.material)||
      part.material.transparent||part.morphTargetInfluences||part.scale.x*part.scale.y*part.scale.z<=0)continue;
    const key=[part.material.uuid,part.castShadow,part.receiveShadow,part.renderOrder,
      part.layers.mask,!!part.geometry.index,Object.keys(part.geometry.attributes).sort().join(",")].join("/");
    const parts=groups.get(key)??[];
    parts.push(part);
    groups.set(key,parts);
  }
  for(const parts of groups.values()){
    if(parts.length<2)continue;
    const baked=parts.map(part=>{
      part.updateMatrix();
      return part.geometry.clone().applyMatrix4(part.matrix);
    });
    const merged=mergeGeometries(baked);
    for(const geometry of baked)geometry.dispose();
    if(!merged)continue;
    const first=parts[0]!;
    const batch=new THREE.Mesh(merged,first.material);
    batch.name="RigidEquipment";
    batch.matrixAutoUpdate=false;
    batch.castShadow=first.castShadow;
    batch.receiveShadow=first.receiveShadow;
    batch.renderOrder=first.renderOrder;
    batch.layers.mask=first.layers.mask;
    for(const part of parts){
      part.geometry.dispose();
      root.remove(part);
    }
    root.add(batch);
  }
}

/** Melee props are rigid in the socket frame. Keep named collision roots
 * and the blade's local frame intact for both camera and shadow passes. */
export function batchMeleeParts(root:THREE.Object3D):void {
  for(const child of root.children)if(child instanceof THREE.Group)batchRigidParts(child);
  batchRigidParts(root);
}
