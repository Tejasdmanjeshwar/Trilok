import * as THREE from "three";
import javelin from "../../../../assets/animations/studio-v1/kevin/throwing/props/javelin.prop.json";
import throwingAxe from "../../../../assets/animations/studio-v1/kevin/throwing/props/throwing-axe.prop.json";
import baseball from "../../../../assets/animations/studio-v1/kevin/throwing/props/baseball.prop.json";

/**
 * Kevin throwing-pack prop meshes (mesh-local, meters, palette colors baked
 * per corner from HumanAnimations_ColorPalette.png). Every prop shares one
 * mesh-local convention: grip at the origin, +Y toward the tip/head,
 * +Z toward the blade edge, +X normal to the blade plane.
 */
export type KevinPropId = "javelin"|"throwing-axe"|"baseball";
type PropData={id:string;sourceAsset:string;positions:number[];colors:number[]};
const PROPS:Readonly<Record<KevinPropId,PropData>>={javelin,"throwing-axe":throwingAxe,baseball};

/**
 * Rotation from Kevin prop mesh-local axes into B-handProp local axes,
 * measured from Kevin's own throw animations (not from FBX node metadata):
 * - ThrowSpear01_R: after release the javelin flies along B-handProp -Y and
 *   pitches with its trajectory, so mesh +Y (tip) -> B-handProp -Y.
 * - ThrowWeapon01_R: the axe spins end-over-end about B-handProp +Z with a
 *   forward overhand sense, so mesh +X (blade-plane normal) -> +Z and the
 *   leading blade edge mesh +Z -> +X.
 * - ThrowBoomerang01_R: flat spin about B-handProp +Z, consistent with the
 *   same blade-plane normal mapping.
 * This is a 180-degree rotation about (X+Z)/sqrt(2). The FBX model-node
 * +90 degree X rotation is the authoring scene's axis setup, not the
 * attachment, and must not be applied.
 */
export const KEVIN_PROP_MESH_TO_HAND_PROP=Object.freeze(
  [Math.SQRT1_2,0,Math.SQRT1_2,0] as const);

export function createKevinPropMesh(id:KevinPropId):THREE.Mesh{
  const data=PROPS[id];
  if(data.positions.length===0||data.positions.length!==data.colors.length||data.positions.length%9!==0)
    throw new Error("Invalid Kevin prop mesh: "+id);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(data.positions,3));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(data.colors,3));
  geometry.computeVertexNormals();
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.72,
    metalness:.08,flatShading:true});
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name="kevin-prop:"+data.sourceAsset;
  mesh.castShadow=true;mesh.receiveShadow=true;
  return mesh;
}
