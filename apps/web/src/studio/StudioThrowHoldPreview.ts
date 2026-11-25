import * as THREE from "three";
import type {StudioHumanModel} from "./StudioHumanModel";
import {C64_THROWING_SOURCE_ATTACHMENT,C64_THROWING_PROP_REFERENCE} from "./StudioThrowingHand";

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
    const metal=new THREE.MeshStandardMaterial({color:0xa9aeb2,metalness:.60,roughness:.36});
    this.object.add(this.modelRoot);
    const add=(geometry:THREE.BufferGeometry,mat:THREE.Material,
      y=0,angle=0)=>{
      const mesh=new THREE.Mesh(geometry,mat);
      mesh.position.y=y;mesh.rotation.z=angle;
      mesh.castShadow=true;mesh.receiveShadow=true;this.modelRoot.add(mesh);
      return mesh;
    };
    const lathe=(profile:readonly (readonly [number,number])[],mat:THREE.Material,
      segments=16,rotation=0,offsetY=0):THREE.Mesh=>{
      const geometry=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),segments);
      const mesh=add(geometry,mat,offsetY,rotation);
      return mesh;
    };
    const blade=(points:readonly (readonly [number,number])[],depth:number,
      mat:THREE.Material,bevel=.002):THREE.Mesh=>{
      const shape=new THREE.Shape();
      shape.moveTo(points[0]![0],points[0]![1]);
      for(let i=1;i<points.length;i++)shape.lineTo(points[i]![0],points[i]![1]);
      shape.closePath();
      const geometry=new THREE.ExtrudeGeometry(shape,{
        depth,bevelEnabled:bevel>0,bevelSegments:2,steps:1,
        bevelSize:bevel,bevelThickness:bevel,curveSegments:8,
      });
      const mesh=add(geometry,mat);
      mesh.position.y=0;
      mesh.castShadow=true;mesh.receiveShadow=true;
      return mesh;
    };
    if(kind==="spear"){
      // Source Javelin FBX: long, slender wood shaft and faceted metal head.
      // Human_Javelin.fbx source bounds: Y=-0.522466 to +1.136143 m.
      // The source model's +90-degree X pivot maps its local +Y shaft to
      // runtime prop-object local +Z. Preserve its non-centred pivot.
      const sourceMin=C64_THROWING_PROP_REFERENCE.spear.longitudinalMinMeters;
      const sourceMax=C64_THROWING_PROP_REFERENCE.spear.longitudinalMaxMeters;
      lathe([[.004,sourceMin],[.0137,-.49],[.0137,-.30],[.0137,.45],
        [.014,.78],[.016,.92],[.012,1.02],[.006,sourceMax]],material,12);
      blade([[0,1.00],[-.025,1.045],[-.020,1.105],[0,sourceMax],
        [.020,1.105],[.025,1.045]],.012,metal,.0025);
      lathe([[.012,.90],[.015,.91],[.015,.98],[.012,.99]],metal,12);
    }else if(kind==="stone"){
      // Human_Baseball.fbx source bounds: 88.81 x 89.82 x 90.75 mm.
      // The former 42 x 30 x 38 mm BigRock-derived proxy was the wrong asset.
      const geometry=new THREE.IcosahedronGeometry(C64_THROWING_PROP_REFERENCE.ball.diameterMeters/2,3);
      geometry.computeVertexNormals();
      const rockMat=new THREE.MeshStandardMaterial({color:0x77766f,
        roughness:.96,metalness:.01,flatShading:true});
      const mesh=add(geometry,rockMat);
      mesh.scale.set(1,1,1);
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
      const mesh=add(geometry,material);
      mesh.castShadow=true;mesh.receiveShadow=true;
    }else{
      // Source ThrowingAxe FBX silhouette: shaped steel head and timber haft.
      lathe([[.003,-.15],[.008,-.14],[.009,.10],[.013,.13],
        [.011,.15],[.006,.16]],material,12);
      blade([[0,.075],[.018,.105],[.070,.155],[.108,.185],
        [.125,.235],[.105,.258],[.065,.248],[.028,.205],
        [.010,.145]],.018,metal,.003);
      lathe([[.010,-.14],[.011,-.12],[.010,-.06],[.009,.02]],metal,12);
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
    // Human_Javelin.fbx stores vertices along source-local +Y and its Model
    // node carries Lcl Rotation=(90,0,0). Convert that model transform into
    // the target wrist-local basis before composing it under the converted
    // B-handProp.R helper. The vertices and non-centred pivot remain intact.
    // Human_Javelin.fbx is FBX 7700 with GlobalSettings UpAxis=Z.
    // FBXLoader leaves this 7700 scene in source axes, so the source scene
    // must be normalized to Trilok Y-up (-90° X) before applying the Model
    // node's authored +90° X rotation. These two source transforms cancel for
    // the source-local +Y shaft; omitting the scene conversion rotates the
    // javelin 90° away from Kevin's actual grip/hold axis.
    const sourceSceneAxisConversion=new THREE.Quaternion().setFromEuler(
      new THREE.Euler(-Math.PI/2,0,0,"XYZ"));
    const sourceModelNodeRotation=new THREE.Quaternion().setFromEuler(
      new THREE.Euler(Math.PI/2,0,0,"XYZ"));
    // FBXLoader's Z-up scene normalization (-90 degrees X) and the
    // Human_Javelin Model-node rotation (+90 degrees X) cancel. The raw
    // runtime geometry therefore retains the source-local +Y shaft axis.
    const sourcePropLocalRotation=sourceSceneAxisConversion.clone()
      .multiply(sourceModelNodeRotation).normalize();
    // The helper transform is an operator in its own frame, so it is
    // conjugated above. The mesh vertices, however, remain in the source prop
    // coordinate basis; convert that geometry frame exactly once with C.
    // Using identity here leaves the shaft 57.6 degrees off Kevin's axis.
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
    // The source helper is already expressed in meters. Preserve prop scale
    // across body presets; adapt finger pose against the actual mesh instead.
    const helperPosition=new THREE.Vector3(...source.translationMeters)
      .applyQuaternion(sourceToTarget);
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
