import * as THREE from "three";
import {createKevinPropMesh,KEVIN_PROP_MESH_TO_HAND_PROP} from "./StudioKevinPropMeshes";
import type {StudioHumanModel} from "./StudioHumanModel";
import {C64_THROWING_SOURCE_ATTACHMENT} from "./StudioThrowingHand";

/** Convert a source-wrist-local attachment rotation into the target
 * wrist's actual local bind basis. A local rotation is a basis-relative
 * operator, so it must be conjugated by the source-to-target basis change;
 * left-multiplying alone rotates its axis but does not change its basis.
 */
export function retargetAttachmentLocalRotation(
  sourceToTarget:THREE.Quaternion,
  sourceLocalRotation:THREE.Quaternion,
):THREE.Quaternion{
  const basis=sourceToTarget.clone().normalize();
  return basis.clone().multiply(sourceLocalRotation)
    .multiply(basis.clone().invert()).normalize();
}
/** Convert a prop geometry frame that is still stored in source-local
 * coordinates into the target wrist-local basis. Unlike an operator acting
 * inside the helper frame (which is conjugated), the geometry frame itself
 * is left-multiplied by the source-to-target basis. The custom runtime spear
 * geometry uses the same local +Y axis as Human_Javelin.fbx. Omitting this
 * conversion leaves the shaft 48.50 degrees off under the source-correct ZYX
 * helper convention (measured by the regression test).
 */
export function retargetAttachmentGeometryRotation(
  sourceToTarget:THREE.Quaternion,
  sourcePropLocalRotation:THREE.Quaternion,
):THREE.Quaternion{
  return sourceToTarget.clone().normalize()
    .multiply(sourcePropLocalRotation).normalize();
}
/** Ratio placing Kevin's grip point at the same fraction of this hand. */
export function throwingGripScale(targetWristToKnuckleMeters:number,
  sourceWristToKnuckleMeters:number):number{
  const scale=targetWristToKnuckleMeters/sourceWristToKnuckleMeters;
  if(!Number.isFinite(scale)||scale<.5||scale>1.5)
    throw new Error("Unsupported throwing hand proportions");
  return scale;
}
/** Compose the source-calibrated helper under the animated wrist.
 * This is the sole world transform for a Kevin-authored throwing prop. */
export function composeWristAttachmentWorldMatrix(
  wristWorld:THREE.Matrix4,
  helperLocal:THREE.Matrix4,
  target=new THREE.Matrix4(),
):THREE.Matrix4{
  return target.multiplyMatrices(wristWorld,helperLocal);
}

/** Presentation-only prop attached to the EXISTING C1 primary hand socket.
 * Its geometry is authored by Trilok; no Kevin FBX/mesh is copied here.
 * A throwing release, trajectory or gameplay hit is NEVER created in C6.4.
 * Grip fit is provisional until the real source-skinned contact is accepted. */
export type ThrowHoldKind="spear"|"stone"|"boomerang"|"weapon";
export class StudioThrowHoldPreview {
  readonly object=new THREE.Group();
  private readonly wrist:THREE.Bone;
  private readonly helperLocal:THREE.Matrix4;
  private readonly modelRoot=new THREE.Group();
  constructor(private readonly model:StudioHumanModel,readonly kind:ThrowHoldKind,
    readonly hand:"left"|"right"){
    const {spike}=model.human;
    const graph=spike.graph;
    const joint=(role:string)=>{
      const id=graph.joints.find(j=>j.role===role&&
        (!role.startsWith("finger_")||j.id.includes("arm["+hand+",0]")))?.id;
      const bone=id&&spike.bones.get(id);
      if(!bone)throw Error("Missing throw-ready anatomical hand landmark "+role);
      return bone;
    };
    spike.character.root.updateWorldMatrix(true,true);
    const position=(role:string)=>joint(role).getWorldPosition(new THREE.Vector3());
    const index=position("finger_index_0");
    const little=position("finger_little_0");
    const width=index.distanceTo(little);
    if(!Number.isFinite(width)||width<.012||width>.20)
      throw Error("Unsupported throw-ready hand width");
    const material=new THREE.MeshStandardMaterial({color:0x75533a,roughness:.77});
    this.object.add(this.modelRoot);
    const add=(geometry:THREE.BufferGeometry,mat:THREE.Material,
      y=0,angle=0)=>{
      const mesh=new THREE.Mesh(geometry,mat);
      mesh.position.y=y;mesh.rotation.z=angle;
      mesh.castShadow=true;mesh.receiveShadow=true;this.modelRoot.add(mesh);
      return mesh;
    };
    if(kind==="spear"){
      // Kevin Human_Javelin mesh (1.659 m, grip 0.522 m from the butt).
      this.modelRoot.add(createKevinPropMesh("javelin"));
    }else if(kind==="stone"){
      // Kevin Human_Baseball mesh (90.8 mm), the ball used by ThrowBall01.
      this.modelRoot.add(createKevinPropMesh("baseball"));
    }else if(kind==="boomerang"){
      // The supplied FREE pack contains no boomerang mesh. Create an original
      // curved aerodynamic V profile, not crossed bars or a box approximation.
      const shape=new THREE.Shape();
      shape.moveTo(-.012,0);
      shape.quadraticCurveTo(-.078,.026,-.145,.135);
      shape.quadraticCurveTo(-.153,.151,-.139,.157);
      shape.quadraticCurveTo(-.128,.164,-.115,.148);
      shape.quadraticCurveTo(-.066,.090,0,.052);
      shape.quadraticCurveTo(.066,.090,.115,.148);
      shape.quadraticCurveTo(.128,.164,.139,.157);
      shape.quadraticCurveTo(.153,.151,.145,.135);
      shape.quadraticCurveTo(.078,.026,.012,0);
      shape.closePath();
      const geometry=new THREE.ExtrudeGeometry(shape,{depth:.012,
        bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:.003,
        bevelThickness:.003,curveSegments:12});
      geometry.translate(0,0,-.006); // centre the plate on the grip plane
      const mesh=add(geometry,material);
      // The original V is drawn in shape XY and extruded along +Z. Kevin's
      // boomerang spins flat about the prop-plane normal (mesh +X), with the
      // arms toward mesh +Y; rotate the extrusion normal from +Z to +X.
      mesh.rotation.set(0,Math.PI/2,0);
      mesh.castShadow=true;mesh.receiveShadow=true;
    }else{
      // Kevin Human_ThrowingAxe mesh, used by ThrowWeapon01.
      this.modelRoot.add(createKevinPropMesh("throwing-axe"));
    }
    const source=C64_THROWING_SOURCE_ATTACHMENT;
    const sourceRest=new THREE.Quaternion(...source.sourceHandRestWorldQuaternion);
    const frameConversion=new THREE.Quaternion(...source.frameConversion);
    // Convert a transform expressed in the source wrist's local bind basis
    // into the target wrist's local bind basis:
    // inverse(targetRest) * Ftarget * inverse(Fsource) * sourceRest.
    // This is the exact basis change implied by the checked-in retarget profile;
    // do not substitute the animated/retargeted world wrist pose here.
    const targetRest=new THREE.Quaternion(...source.targetHandRestWorldQuaternion);
    const sourceToTarget=targetRest.clone().invert()
      .multiply(frameConversion).multiply(sourceRest).normalize();
    // Kevin prop meshes are mesh-local; map them into B-handProp with the
    // rotation measured from Kevin's own throw flights (see
    // KEVIN_PROP_MESH_TO_HAND_PROP), then into the target wrist bind frame.
    const sourcePropLocalRotation=new THREE.Quaternion(...KEVIN_PROP_MESH_TO_HAND_PROP);
    const sourceGeometryRotation=retargetAttachmentGeometryRotation(
      sourceToTarget,sourcePropLocalRotation);
    const helperRotation=new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        THREE.MathUtils.degToRad(source.rotationEulerDegrees[0]),
        THREE.MathUtils.degToRad(source.rotationEulerDegrees[1]),
        THREE.MathUtils.degToRad(source.rotationEulerDegrees[2]),
        source.rotationOrder,
      ));
    const targetHelperRotation=retargetAttachmentLocalRotation(
      sourceToTarget,helperRotation);
    // The prop mesh keeps its real size, but the grip POINT is anatomical:
    // Kevin's B-handProp offset is scaled by this hand's wrist-to-middle-
    // knuckle length so it stays inside the fist (an unscaled 11.4 cm lands
    // past a 10.9 cm Trilok hand's knuckles).
    const helperPosition=new THREE.Vector3(...source.translationMeters)
      .applyQuaternion(sourceToTarget)
      .multiplyScalar(throwingGripScale(position("wrist_"+hand).distanceTo(
        position("finger_middle_0")),source.sourceWristToMiddleKnuckleMeters));
    const wristId=graph.joints.find(j=>j.role==="wrist_"+hand)?.id;
    const wrist=wristId&&spike.bones.get(wristId);
    if(!wrist)throw Error("Missing retargeted wrist for source prop helper");
    this.wrist=wrist;
    this.helperLocal=new THREE.Matrix4().compose(helperPosition,
      targetHelperRotation,new THREE.Vector3(1,1,1));
    // Geometry orientation is calibrated once from source FBX basis metadata.
    // It is never flipped based on a live wrist/actor pose.
    this.modelRoot.quaternion.copy(sourceGeometryRotation);
    this.update();
  }
  /** Actual source-local +Y shaft axis after model-node and basis transforms. */
  getLongitudinalAxisWorld():THREE.Vector3{
    this.object.updateWorldMatrix(true,true);
    const axisInProp=new THREE.Vector3(0,1,0).applyQuaternion(this.modelRoot.quaternion);
    return axisInProp.transformDirection(this.object.matrixWorld);
  }
  update():void{
    this.model.human.spike.character.root.updateWorldMatrix(true,true);
    this.object.matrixAutoUpdate=false;
    composeWristAttachmentWorldMatrix(this.wrist.matrixWorld,this.helperLocal,this.object.matrix);
    this.object.matrixWorldNeedsUpdate=true;
  }
  dispose():void{
    this.object.removeFromParent();
    const materials=new Set<THREE.Material>();
    this.object.traverse(o=>{if(o instanceof THREE.Mesh){
      o.geometry.dispose();
      const owned=Array.isArray(o.material)?o.material:[o.material];
      for(const m of owned)materials.add(m);
    }});
    for(const m of materials) m.dispose();
    this.object.clear();
  }
}
