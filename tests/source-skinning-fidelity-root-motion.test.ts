import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {SourceSkinningFidelity} from "../apps/web/src/characters/geometry/SourceSkinningFidelity";

/** GPU skinning as three.js computes it, then to world space. */
function skinnedWorld(mesh:THREE.SkinnedMesh,vertex:number):THREE.Vector3 {
  const position=mesh.geometry.getAttribute("position");
  const index=mesh.geometry.getAttribute("skinIndex");
  const weight=mesh.geometry.getAttribute("skinWeight");
  const bind=new THREE.Vector3().fromBufferAttribute(position,vertex).applyMatrix4(mesh.bindMatrix);
  const sum=new THREE.Vector3();
  for(let j=0;j<4;j++){
    const w=weight.getComponent(vertex,j);
    if(!w)continue;
    const b=index.getComponent(vertex,j);
    const m=new THREE.Matrix4().multiplyMatrices(mesh.skeleton.bones[b]!.matrixWorld,
      mesh.skeleton.boneInverses[b]!);
    sum.addScaledVector(bind.clone().applyMatrix4(m),w);
  }
  return sum.applyMatrix4(mesh.bindMatrixInverse).applyMatrix4(mesh.matrixWorld);
}

function rig(){
  const root=new THREE.Group();
  const bones:THREE.Bone[]=[];
  for(let i=0;i<5;i++){
    const bone=new THREE.Bone();
    bone.position.set(i*.1,.2*i,0);
    (i?bones[i-1]!:root).add(bone);
    bones.push(bone);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute([.05,.5,.02],3));
  // GPU keeps four influences; the source vertex has five (an "overloaded" row).
  geometry.setAttribute("skinIndex",new THREE.Uint16BufferAttribute([1,2,3,4],4));
  geometry.setAttribute("skinWeight",new THREE.Float32BufferAttribute([.3,.3,.2,.2],4));
  const mesh=new THREE.SkinnedMesh(geometry,new THREE.MeshBasicMaterial());
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  const fidelity=new SourceSkinningFidelity(mesh,new Uint32Array([0]),
    new Map([[0,new Map([[0,.1],[1,.3],[2,.2],[3,.2],[4,.2]])]]));
  return {root,bones,mesh,fidelity};
}

describe("source skin fidelity under a moved character root",()=>{
  it("moves corrected vertices rigidly with the root (C6.5 hip-path offset)",()=>{
    const pose=(bones:THREE.Bone[])=>bones.forEach((b,i)=>
      b.quaternion.setFromEuler(new THREE.Euler(.4*i,.3,-.2*i)));
    const still=rig();pose(still.bones);
    still.root.updateMatrixWorld(true);still.fidelity.update();
    const expected=skinnedWorld(still.mesh,0);

    const moved=rig();pose(moved.bones);
    const shift=new THREE.Matrix4().compose(new THREE.Vector3(.1,-.6,.3),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0,.7,0)),new THREE.Vector3(1,1,1));
    moved.root.applyMatrix4(shift);
    moved.root.updateMatrixWorld(true);moved.fidelity.update();
    const actual=skinnedWorld(moved.mesh,0);
    expect(actual.distanceTo(expected.clone().applyMatrix4(shift))).toBeLessThan(1e-5);
  });
});
