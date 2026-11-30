import {readFileSync} from "node:fs";
import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {createSkinningSpike} from "../apps/web/src/characters/geometry/SkinningSpike";

/** C6.5 owner review 2026-11-30: weapons fitted off the hand after a
 * full-body clip moved the character. CPU skin reads (handle fitting, body
 * collision envelopes) use the mesh's attached-mode bindMatrixInverse, which
 * three.js refreshes in updateMatrixWorld but NOT in updateWorldMatrix. */
const world=(mesh:THREE.SkinnedMesh,i:number)=>
  mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);

describe("character root offset and CPU skin reads",()=>{
  it("updateMatrixWorld keeps CPU-skinned vertices on the moved root; updateWorldMatrix does not",()=>{
    const spike=createSkinningSpike();
    try{
      const root=spike.character.root,mesh=spike.mesh;
      root.updateMatrixWorld(true);
      const ids=[0,Math.floor(mesh.geometry.getAttribute("position").count/2)];
      const rest=ids.map(i=>world(mesh,i));
      const offset=new THREE.Vector3(.03,-.5,0);
      // The Studio's path: move, then updateMatrixWorld.
      root.position.copy(offset);root.updateMatrixWorld(true);
      ids.forEach((i,k)=>expect(world(mesh,i).distanceTo(rest[k]!.clone().add(offset))).toBeLessThan(1e-6));
      root.position.set(0,0,0);root.updateMatrixWorld(true);
      ids.forEach((i,k)=>expect(world(mesh,i).distanceTo(rest[k]!)).toBeLessThan(1e-6));
      // The old path leaves the skin read at the previous offset (three 0.180).
      root.position.copy(offset);root.updateMatrixWorld(true);
      root.position.set(0,0,0);root.updateWorldMatrix(true,true);
      expect(world(mesh,ids[0]!).distanceTo(rest[0]!)).toBeGreaterThan(.4);
    }finally{spike.dispose();}
  });
  it("the Studio moves the character root only through placeCharacterRoot",()=>{
    const source=readFileSync("apps/web/src/studio/StudioViewport.ts","utf8");
    const moves=source.match(/character\.root\.position\.set\(/g)??[];
    expect(moves).toHaveLength(0);
    expect(source).toMatch(/function placeCharacterRoot[\s\S]{0,200}root\.updateMatrixWorld\(true\)/);
  });
});
