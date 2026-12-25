import * as THREE from "three";
import {describe,expect,it} from "vitest";
import {BodySkin,lowestSkin,skinClearance} from "../apps/web/src/characters/geometry/BodySkin";

/** A box "foot" 24 cm long, 8 cm wide, its joint 9 cm above its sole. */
function foot(){
  const geometry=new THREE.BoxGeometry(.08,.1,.24,4,4,8).translate(0,.05,.06);
  const n=geometry.getAttribute("position").count;
  geometry.setAttribute("skinIndex",new THREE.Uint16BufferAttribute(new Uint16Array(n*4),4));
  geometry.setAttribute("skinWeight",new THREE.Float32BufferAttribute(Float32Array.from({length:n*4},(_,i)=>i%4?0:1),4));
  const bone=new THREE.Bone();bone.position.y=.09;
  const mesh=new THREE.SkinnedMesh(geometry,new THREE.MeshBasicMaterial());
  mesh.add(bone);mesh.updateMatrixWorld(true);mesh.bind(new THREE.Skeleton([bone]));
  const drawn=()=>{
    mesh.updateMatrixWorld(true);mesh.skeleton.update();
    let low=Infinity;const v=new THREE.Vector3();
    for(let i=0;i<n;i++)low=Math.min(low,mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld).y);
    return low;
  };
  return {bone,mesh,drawn};
}
describe("the drawn body's ground points",()=>{
  it("a foot's lowest point is the drawn one, flat, tipped or rolled",()=>{
    const {bone,mesh,drawn}=foot(),sole=new BodySkin(mesh).sole([bone],new THREE.Vector3(0,0,1));
    for(const [pitch,roll] of [[0,0],[35,0],[-25,0],[0,20],[50,-15],[-40,10]] as const){
      bone.rotation.set(THREE.MathUtils.degToRad(pitch),0,THREE.MathUtils.degToRad(roll));
      const low=drawn();
      expect(lowestSkin(sole).y,`${pitch}/${roll}`).toBeCloseTo(low,3);
    }
  });
  it("a body on any side rests on its skin",()=>{
    const {bone,mesh,drawn}=foot(),skin=new BodySkin(mesh);
    for(const turn of [[180,0],[90,0],[0,90],[140,-70],[-100,45]] as const){
      bone.rotation.set(THREE.MathUtils.degToRad(turn[0]),0,THREE.MathUtils.degToRad(turn[1]));
      const low=drawn();
      expect(lowestSkin(skin.all).y,turn.join("/")).toBeCloseTo(low,2);
    }
  });
  it("clearance is taken from the ground under each point, on a slope too",()=>{
    const {bone,mesh}=foot(),sole=new BodySkin(mesh).sole([bone],new THREE.Vector3(0,0,1));
    const low=lowestSkin(sole).y;
    expect(skinClearance(sole,()=>low-.05)).toBeCloseTo(.05,6);
    // Rising 1 in 4 ahead: the toes (18 cm on) are the first in it.
    expect(skinClearance(sole,(_x,z)=>low+z*.25)).toBeCloseTo(-.18*.25,2);
  });
});
