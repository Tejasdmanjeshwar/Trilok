import * as THREE from "three";
import javelin from "../../../../assets/animations/library/props/javelin.prop.json";
import throwingAxe from "../../../../assets/animations/library/props/throwing-axe.prop.json";
import baseball from "../../../../assets/animations/library/props/baseball.prop.json";

/**
 * Kevin throwing-pack prop meshes (mesh-local, meters, palette colors baked
 * per corner from HumanAnimations_ColorPalette.png). Every prop shares one
 * mesh-local convention: grip at the origin, +Y toward the tip/head,
 * +Z toward the blade edge, +X normal to the blade plane.
 */
export type ThrowingPropId = "javelin"|"throwing-axe"|"baseball";
type PropData={id:string;sourceAsset:string;positions:number[];colors:number[]};
const PROPS:Readonly<Record<ThrowingPropId,PropData>>={javelin,"throwing-axe":throwingAxe,baseball};

/**
 * Rotation from each Kevin prop's mesh-local axes into B-handProp local axes,
 * read from Kevin's own authored scene (HumanM_ThrowingAnimationsFREE_2.0
 * .blend in the pack's Blender files): every prop is bone-parented to
 * HandProp.R, whose rest frame equals the FBX B-handProp.R frame (checked:
 * the .blend B-hand.R -> B-handProp.R rest rotation matches the FBX helper's
 * ZYX Euler to 1e-4). Prop rotation in that frame is diag(1,-1,-1) times the
 * object's Euler rotation:
 * - Human_Javelin_R, Human_Baseball.R: Euler (0,0,0) -> 180 deg about X
 *   (tip, mesh +Y, to B-handProp -Y: the javelin flies along -Y).
 * - Human_ThrowingAxe_R: Euler XYZ (180, 90, 0) deg -> -90 deg about Y:
 *   head (+Y) stays +Y, blade-plane normal (+X) -> +Z (the end-over-end spin
 *   axis in ThrowWeapon01_R), leading blade edge (+Z) -> -X.
 * The earlier shared mapping (180 deg about (X+Z)/sqrt2, fitted to the
 * flights alone) had the axe head and edge flipped: a flight fixes the spin
 * axis, not which end is the head. The boomerang is Trilok's own mesh (the
 * pack has none) and keeps that flat-spin mapping. Left-hand holds are the
 * sagittal reflection of the right (Kevin's _L props are exactly that).
 */
const X180=Object.freeze([1,0,0,0] as const);
export const PROP_MESH_TO_HAND_PROP=Object.freeze({
  javelin:X180,
  baseball:X180,
  "throwing-axe":Object.freeze([0,-Math.SQRT1_2,0,Math.SQRT1_2] as const),
  boomerang:Object.freeze([Math.SQRT1_2,0,Math.SQRT1_2,0] as const),
});

export function createThrowingPropMesh(id:ThrowingPropId):THREE.Mesh{
  const data=PROPS[id];
  if(data.positions.length===0||data.positions.length!==data.colors.length||data.positions.length%9!==0)
    throw new Error("Invalid throwing prop mesh: "+id);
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
