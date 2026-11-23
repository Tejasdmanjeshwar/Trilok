import * as THREE from "three";
import type {StudioHumanModel} from "./StudioHumanModel";
import {sourceHandSamples,signedFiniteCylinderDistance} from "./StudioSourceContact";
import {C64_THROWING_SOURCE_ATTACHMENT} from "./StudioThrowingHand";

/** Presentation-only prop attached to the EXISTING C1 primary hand socket.
 * Its geometry is authored by Trilok; no Kevin FBX/mesh is copied here.
 * A throwing release, trajectory or gameplay hit is NEVER created in C6.4.
 * Grip fit is provisional until the real source-skinned contact is accepted. */
export type ThrowHoldKind="spear"|"stone"|"boomerang"|"weapon";
export class StudioThrowHoldPreview {
  readonly object=new THREE.Group();
  private readonly socketId:string;
  private readonly socketOffset:THREE.Matrix4;
  private readonly radiusMeters:number;
  private readonly shaftGripLengthMeters:number;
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
    const scale=THREE.MathUtils.clamp(width/.062,.7,1.2);
    this.radiusMeters=kind==="stone"?THREE.MathUtils.clamp(width*.275,.012,.027)/scale:
      kind==="boomerang"?.0115:kind==="spear"?.012:.0095;
    this.shaftGripLengthMeters=kind==="spear"?.15:kind==="weapon"?.19:.06;
    const material=new THREE.MeshStandardMaterial({color:0x75533a,roughness:.77});
    const metal=new THREE.MeshStandardMaterial({color:0xa9aeb2,metalness:.60,roughness:.36});
    const modelRoot=new THREE.Group();
    this.object.add(modelRoot);
    const add=(geometry:THREE.BufferGeometry,mat:THREE.Material,
      y=0,angle=0)=>{
      const mesh=new THREE.Mesh(geometry,mat);
      mesh.position.y=y;mesh.rotation.z=angle;
      mesh.castShadow=true;mesh.receiveShadow=true;modelRoot.add(mesh);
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
      // The 1.66 m source length is retained; the grip lies on the shaft.
      lathe([[.004,-.76],[.009,-.72],[.011,-.58],[.010,.52],
        [.012,.68],[.014,.70],[.010,.72],[.006,.73]],material,12);
      blade([[0,.68],[-.025,.75],[-.020,.91],[0,1.02],
        [.020,.91],[.025,.75]],.012,metal,.0025);
      lathe([[.012,.57],[.015,.58],[.015,.64],[.012,.65]],metal,12);
    }else if(kind==="stone"){
      // Irregular faceted throwable rock, proportioned from the supplied
      // Human_BigRock FBX (approximately 520 x 467 x 277 mm before hand fit).
      const geometry=new THREE.DodecahedronGeometry(1,1);
      const p=geometry.getAttribute("position");
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
        const noise=1+.12*Math.sin(i*12.9898)+.055*Math.cos(i*4.123);
        p.setXYZ(i,x*noise*.021,y*noise*.015,z*noise*.019);
      }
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
    // Preserve the original FBX model transform (90-degree X rotation)
    // separately from the animated B-handProp.R helper transform.
    modelRoot.rotation.x=Math.PI/2;
    modelRoot.updateMatrix();
    const source=C64_THROWING_SOURCE_ATTACHMENT;
    const sourceRest=new THREE.Quaternion(...source.sourceHandRestWorldQuaternion);
    const frameConversion=new THREE.Quaternion(...source.frameConversion);
    // Retargeting does not leave the source hand at the raw C1 bind pose:
    // in source-anatomical mode its rest world orientation is
    // sourceFrame * inverse(targetFrame) * targetRest. Convert the helper
    // through that actual retargeted wrist frame before attaching it to C1.
    const sourceFrame=new THREE.Quaternion(...source.sourceAnatomicalFrameWorld);
    const targetFrame=new THREE.Quaternion(...source.targetAnatomicalFrameWorld);
    const targetRest=new THREE.Quaternion(...source.targetHandRestWorldQuaternion);
    const retargetedHandRest=sourceFrame.clone()
      .multiply(targetFrame.clone().invert()).multiply(targetRest).normalize();
    const sourceToTarget=retargetedHandRest.clone().invert()
      .multiply(frameConversion).multiply(sourceRest).normalize();
    const helperRotation=new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        THREE.MathUtils.degToRad(source.rotationEulerDegrees[0]),
        THREE.MathUtils.degToRad(source.rotationEulerDegrees[1]),
        THREE.MathUtils.degToRad(source.rotationEulerDegrees[2]),
        source.rotationOrder,
      ));
    const targetHelperRotation=sourceToTarget.clone()
      .multiply(helperRotation).normalize();
    const helperPosition=new THREE.Vector3(...source.translationMeters)
      .applyQuaternion(sourceToTarget).multiplyScalar(scale);
    const wristId=graph.joints.find(j=>j.role==="wrist_"+hand)?.id;
    const wrist=wristId&&spike.bones.get(wristId);
    if(!wrist)throw Error("Missing retargeted wrist for source prop helper");
    spike.character.root.updateWorldMatrix(true,true);
    const helperLocal=new THREE.Matrix4().compose(helperPosition,
      targetHelperRotation,new THREE.Vector3(scale,scale,scale));
    const helperWorld=new THREE.Matrix4().multiplyMatrices(
      wrist.matrixWorld,helperLocal);
    // The existing C1 primary socket is only the attachment carrier. Its
    // local offset is derived from the source helper's wrist-space transform,
    // not guessed from a palm-forward axis or a per-frame fit.
    this.socketOffset=spike.character.socketWorld(this.socketId)
      .invert().multiply(helperWorld);
    this.update();
  }
  update():void{
    this.object.matrixAutoUpdate=false;
    this.object.matrix.multiplyMatrices(
      this.model.human.spike.character.socketWorld(this.socketId),
      this.socketOffset);
    this.object.matrixWorldNeedsUpdate=true;
  }
  /** Optional owner-forensics only. Probe the REAL posed MakeHuman skin in
   * weapon-local meters: no synthetic hand collider, cached contact point,
   * or frame-to-frame object repositioning. Zero means a sampled surface
   * vertex lies on the physical prop surface; positive intrusion is explicit.
   * This is not a complete triangle-continuous grasp quality gate. */
  measureSkinnedGrip(maximumPerRegion=32):Readonly<{
    nearestByRegionMeters:Readonly<Record<string,number>>;
    maximumPenetrationMeters:number;
    supportedDigits:number;
  }> {
    const samples=sourceHandSamples(this.model,this.hand,maximumPerRegion);
    const mesh=this.model.human.mesh;
    this.model.human.spike.character.root.updateWorldMatrix(true,true);
    mesh.updateWorldMatrix(true,false);
    this.object.updateWorldMatrix(true,true);
    const inverse=this.object.matrixWorld.clone().invert();
    const source=new THREE.Vector3();
    const nearestByRegionMeters:Record<string,number>={};
    let maximumPenetrationMeters=0,supportedDigits=0;
    for(const [region,indices] of samples){
      let nearest=Infinity;
      for(const vertex of indices){
        mesh.getVertexPosition(vertex,source)
          .applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
        let signed:number;
        if(this.kind==="stone"){
          signed=source.length()-this.radiusMeters;
        }else if(this.kind==="boomerang"){
          // Closest surface of the two connected V arms, approximated as
          // a finite capsule. Rounded edges are a diagnostic approximation.
          let min=Infinity;
          for(const side of [-1,1]){
            const dy=Math.cos(.8),dz=side*Math.sin(.8);
            const projection=THREE.MathUtils.clamp(
              source.y*dy+source.z*dz,0,.15);
            const distance=Math.hypot(source.x,source.y-dy*projection,
              source.z-dz*projection)-this.radiusMeters;
            min=Math.min(min,distance);
          }
          signed=min;
        }else{
          signed=signedFiniteCylinderDistance(
            source.x,source.y,source.z,this.radiusMeters,
            this.shaftGripLengthMeters);
        }
        nearest=Math.min(nearest,Math.abs(signed));
        maximumPenetrationMeters=Math.max(maximumPenetrationMeters,-signed);
      }
      nearestByRegionMeters[region]=nearest;
      if(region!=="palm"&&nearest<=.006)supportedDigits++;
    }
    return Object.freeze({nearestByRegionMeters:Object.freeze(nearestByRegionMeters),
      maximumPenetrationMeters,supportedDigits});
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
