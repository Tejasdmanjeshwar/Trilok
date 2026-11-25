import * as THREE from "three";
import type {StudioHumanModel} from "./StudioHumanModel";
import {sourceHandSamples} from "./StudioSourceContact";
import {C64_THROWING_SOURCE_ATTACHMENT,C64_THROWING_PROP_REFERENCE} from "./StudioThrowingHand";

/** Transform an object-space ray direction into a mesh-local direction.
 * Points are transformed with the full inverse affine matrix; directions must
 * use its linear part and be renormalized. Reusing the object-space direction
 * in mesh-local coordinates gives incorrect ray parity whenever a prop mesh
 * is rotated or scaled relative to the attachment root.
 */
export function transformContactRayDirection(
  directionInObject:THREE.Vector3,
  objectToMesh:THREE.Matrix4,
):THREE.Vector3{
  const transformed=directionInObject.clone().transformDirection(objectToMesh);
  if(!Number.isFinite(transformed.x)||!Number.isFinite(transformed.y)||
    !Number.isFinite(transformed.z)||transformed.lengthSq()<.999)
    throw new Error("Invalid transformed throwing-contact ray direction");
  return transformed;
}

/** Convert a closest point back into the attachment object's metric space
 * before measuring distance. Local-space distances are not comparable when
 * source prop parts have different scale transforms.
 */
export function contactDistanceInObjectSpace(
  pointInObject:THREE.Vector3,
  closestPointInMesh:THREE.Vector3,
  meshToObject:THREE.Matrix4,
):number{
  return pointInObject.distanceTo(closestPointInMesh.clone().applyMatrix4(meshToObject));
}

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
/** Reverse a prop's directed longitudinal tip only when it points away from
 * the Studio humanoid's authored forward axis (-Z in actor-local space).
 * The half-turn axis is perpendicular to both the current shaft and forward
 * vectors, so the shaft centerline is preserved exactly while the non-centred
 * source pivot stays fixed.
 *
 * This is deliberately a direction test, not an unsigned shaft-alignment test:
 * a spear can be perfectly aligned with the hand and still have its blade at
 * the trailing end. The correction is evaluated in the animated attachment
 * frame at the selected clip's first authored pose.
 */
export function orientPropTipTowardActorForward(
  geometryLocalRotation:THREE.Quaternion,
  attachmentWorldRotation:THREE.Quaternion,
  actorWorldRotation:THREE.Quaternion,
):THREE.Quaternion{
  const shaftWorld=new THREE.Vector3(0,1,0)
    .applyQuaternion(geometryLocalRotation)
    .applyQuaternion(attachmentWorldRotation).normalize();
  const actorForward=new THREE.Vector3(0,0,-1)
    .applyQuaternion(actorWorldRotation).normalize();
  if(shaftWorld.dot(actorForward)>=0)
    return geometryLocalRotation.clone().normalize();
  const flipAxisWorld=new THREE.Vector3().crossVectors(shaftWorld,actorForward);
  if(flipAxisWorld.lengthSq()<1e-8){
    const actorUp=new THREE.Vector3(0,1,0).applyQuaternion(actorWorldRotation);
    flipAxisWorld.copy(actorUp)
      .addScaledVector(shaftWorld,-actorUp.dot(shaftWorld));
  }
  if(flipAxisWorld.lengthSq()<1e-8)
    throw new Error("Cannot determine a stable spearhead-forward correction axis");
  flipAxisWorld.normalize().applyQuaternion(attachmentWorldRotation.clone().invert()).normalize();
  const flip=new THREE.Quaternion().setFromAxisAngle(flipAxisWorld,Math.PI);
  return flip.multiply(geometryLocalRotation).normalize();
}
/** Presentation-only prop attached to the EXISTING C1 primary hand socket.
 * Its geometry is authored by Trilok; no Kevin FBX/mesh is copied here.
 * A throwing release, trajectory or gameplay hit is NEVER created in C6.4.
 * Grip fit is provisional until the real source-skinned contact is accepted. */
export type ThrowHoldKind="spear"|"stone"|"boomerang"|"weapon";
export class StudioThrowHoldPreview {
  readonly object=new THREE.Group();
  private readonly socketId:string;
  private readonly socketOffset:THREE.Matrix4;
  private readonly sourceSocketOffset=new THREE.Matrix4();
  private attachmentOffsetMeters=0;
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
    const socket=graph.sockets.find(s=>s.purpose==="primary_grip"&&
      graph.joints.some(j=>j.id===s.parentJointId&&j.role==="palm_"+hand));
    if(!socket)throw Error("Missing canonical throw-ready hand socket");
    this.socketId=socket.id;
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
    spike.character.root.updateWorldMatrix(true,true);
    const helperLocal=new THREE.Matrix4().compose(helperPosition,
      targetHelperRotation,new THREE.Vector3(1,1,1));
    const helperWorld=new THREE.Matrix4().multiplyMatrices(
      wrist.matrixWorld,helperLocal);
    const attachmentWorldPosition=new THREE.Vector3();
    const attachmentWorldRotation=new THREE.Quaternion();
    const attachmentWorldScale=new THREE.Vector3();
    helperWorld.decompose(attachmentWorldPosition,attachmentWorldRotation,
      attachmentWorldScale);
    const actorWorldRotation=spike.character.root.getWorldQuaternion(
      new THREE.Quaternion());
    // The source javelin's +Y endpoint contains the actual point. Compare it
    // with the Studio humanoid's authored local -Z forward direction (not +Z,
    // which is the rear axis for this character). Reverse only the spear tip
    // around the shaft pivot; shaft line, source dimensions, helper transform
    // and hand contact remain.
    this.modelRoot.quaternion.copy(kind==="spear"
      ?orientPropTipTowardActorForward(sourceGeometryRotation,
        attachmentWorldRotation,actorWorldRotation)
      :sourceGeometryRotation);
    // The existing C1 primary socket is only the attachment carrier. Its
    // local offset is derived from the source helper's wrist-space transform,
    // not guessed from a palm-forward axis or a per-frame fit.
    this.socketOffset=spike.character.socketWorld(this.socketId)
      .invert().multiply(helperWorld);
    this.sourceSocketOffset.copy(this.socketOffset);
    this.update();
  }
  /** Apply a bounded presentation-only correction along the source helper's
   * palm-to-prop vector. Positive values move away from the palm; negative
   * values move toward it. Source prop scale/orientation remain unchanged. */
  setAttachmentOffsetMeters(offsetMeters:number):void{
    if(!Number.isFinite(offsetMeters)||Math.abs(offsetMeters)>.025+1e-8)
      throw Error("Throwing prop contact offset exceeds the 25 mm calibration bound");
    this.attachmentOffsetMeters=offsetMeters;
    const position=new THREE.Vector3().setFromMatrixPosition(this.sourceSocketOffset);
    const palmToProp=position.clone().normalize();
    position.addScaledVector(palmToProp,offsetMeters);
    this.socketOffset.copy(this.sourceSocketOffset).setPosition(position);
    this.update();
  }
  getAttachmentOffsetMeters():number{return this.attachmentOffsetMeters;}
  /** Actual source-local +Y shaft axis after model-node and basis transforms. */
  getLongitudinalAxisWorld():THREE.Vector3{
    this.object.updateWorldMatrix(true,true);
    const axisInProp=new THREE.Vector3(0,1,0).applyQuaternion(this.modelRoot.quaternion);
    return axisInProp.transformDirection(this.object.matrixWorld);
  }
  update():void{
    this.object.matrixAutoUpdate=false;
    this.object.matrix.multiplyMatrices(
      this.model.human.spike.character.socketWorld(this.socketId),
      this.socketOffset);
    this.object.matrixWorldNeedsUpdate=true;
  }
  /** Measure rendered prop triangles against the posed MakeHuman hand.
   * No cylinder/sphere/capsule surrogate is used. Signed penetration is
   * determined by ray parity against each rendered prop mesh. */
  measureSkinnedGrip(maximumPerRegion=32):Readonly<{
    nearestByRegionMeters:Readonly<Record<string,number>>;
    maximumPenetrationMeters:number;
    supportedDigits:number;
    thumbContact:boolean;
    contactVerticesByRegion:Readonly<Record<string,number>>;
  }> {
    const samples=sourceHandSamples(this.model,this.hand,maximumPerRegion);
    const mesh=this.model.human.mesh;
    this.model.human.spike.character.root.updateWorldMatrix(true,true);
    mesh.updateWorldMatrix(true,false);
    this.object.updateWorldMatrix(true,true);
    const inverseObject=this.object.matrixWorld.clone().invert();
    const props:THREE.Mesh[]=[];
    this.object.traverse(node=>{if(node instanceof THREE.Mesh)props.push(node);});
    if(props.length===0)throw Error("Throwing prop has no rendered surface geometry");
    const surfaces=props.map(prop=>{
      prop.updateWorldMatrix(true,false);
      const relative=new THREE.Matrix4().multiplyMatrices(inverseObject,prop.matrixWorld);
      const inverse=relative.clone().invert();
      const position=prop.geometry.getAttribute("position");
      const index=prop.geometry.getIndex();
      const triangles:Array<readonly [number,number,number]>=[];
      const count=index?index.count:position.count;
      for(let i=0;i+2<count;i+=3)
        triangles.push(index?[index.getX(i),index.getX(i+1),index.getX(i+2)]:[i,i+1,i+2]);
      if(!triangles.length)throw Error("Throwing prop mesh has no triangles");
      return {position,relative,inverse,triangles};
    });
    const nearestByRegionMeters:Record<string,number>={};
    const contactVerticesByRegion:Record<string,number>={};
    const point=new THREE.Vector3(),local=new THREE.Vector3();
    const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
    const closest=new THREE.Vector3(),rayHit=new THREE.Vector3();
    const triangle=new THREE.Triangle();
    const direction=new THREE.Vector3(1,.371,.127).normalize();
    let maximumPenetrationMeters=0,supportedDigits=0;
    for(const [region,indices] of samples){
      let nearest=Infinity,penetration=0,contactVertices=0;
      for(const vertex of indices){
        mesh.getVertexPosition(vertex,point)
          .applyMatrix4(mesh.matrixWorld).applyMatrix4(inverseObject);
        let nearestSigned=Infinity;
        for(const surface of surfaces){
          local.copy(point).applyMatrix4(surface.inverse);
          let distance=Infinity;
          const intersections:number[]=[];
          const ray=new THREE.Ray(local,
            transformContactRayDirection(direction,surface.inverse));
          for(const [ia,ib,ic] of surface.triangles){
            a.fromBufferAttribute(surface.position,ia);
            b.fromBufferAttribute(surface.position,ib);
            c.fromBufferAttribute(surface.position,ic);
            triangle.set(a,b,c);
            triangle.closestPointToPoint(local,closest);
            const d=contactDistanceInObjectSpace(point,closest,surface.relative);
            if(d<distance)distance=d;
            const hit=ray.intersectTriangle(a,b,c,false,rayHit);
            if(hit)intersections.push(hit.distanceTo(local));
          }
          intersections.sort((u,v)=>u-v);
          let crossings=0,last=-Infinity;
          for(const value of intersections)
            if(value>1e-7&&value-last>1e-6){crossings++;last=value;}
          const signed=(crossings&1)===1?-distance:distance;
          if(signed<nearestSigned)nearestSigned=signed;
        }
        const gap=Math.abs(nearestSigned);
        nearest=Math.min(nearest,gap);
        // A supported digit must have a genuine near-surface vertex.
        // Deeply embedded vertices are penetration failures, not support.
        if(nearestSigned>=-.003&&nearestSigned<=.003)contactVertices++;
        penetration=Math.max(penetration,-nearestSigned);
      }
      nearestByRegionMeters[region]=nearest;
      contactVerticesByRegion[region]=contactVertices;
      maximumPenetrationMeters=Math.max(maximumPenetrationMeters,penetration);
      if(region!=="palm"&&contactVertices>=3)supportedDigits++;
    }
    return Object.freeze({nearestByRegionMeters:Object.freeze(nearestByRegionMeters),
      maximumPenetrationMeters,supportedDigits,
      thumbContact:(contactVerticesByRegion.thumb??0)>=3,
      contactVerticesByRegion:Object.freeze(contactVerticesByRegion)});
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
