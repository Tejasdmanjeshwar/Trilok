import * as THREE from "three";
import type {StudioHumanModel} from "./StudioHumanModel";
import {sourceHandSamples,signedFiniteCylinderDistance} from "./StudioSourceContact";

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
    const wrist=position("wrist_"+hand),palm=position("palm_"+hand);
    const middle=position("finger_middle_0"),index=position("finger_index_0");
    const little=position("finger_little_0");
    const forward=middle.clone().sub(wrist).normalize();
    const span=index.clone().sub(little);
    const width=span.length();
    if(!Number.isFinite(width)||width<.012||width>.20)
      throw Error("Unsupported throw-ready hand width");
    const across=span.addScaledVector(forward,-span.dot(forward)).normalize();
    const normal=forward.clone().cross(across).normalize();
    if(across.lengthSq()<.8||normal.lengthSq()<.8)
      throw Error("Degenerate throw-ready anatomical palm frame");
    const scale=THREE.MathUtils.clamp(width/.062,.7,1.2);
    this.radiusMeters=kind==="stone"?THREE.MathUtils.clamp(width*.275,.012,.027)/scale:
      kind==="boomerang"?.0115:kind==="spear"?.012:.0095;
    this.shaftGripLengthMeters=kind==="spear"?.15:kind==="weapon"?.19:.06;
    const material=new THREE.MeshStandardMaterial({color:0x75533a,roughness:.77});
    const metal=new THREE.MeshStandardMaterial({color:0xa9aeb2,metalness:.60,roughness:.36});
    const add=(geometry:THREE.BufferGeometry,mat:THREE.Material,
      y=0,angle=0)=>{
      const mesh=new THREE.Mesh(geometry,mat);
      mesh.position.y=y;mesh.rotation.z=angle;
      mesh.castShadow=true;this.object.add(mesh);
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
      mesh.rotation.x=Math.PI/2;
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
      mesh.rotation.x=Math.PI/2;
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
    // All shaft props and the boomerang use local +Y as their authored
    // longitudinal/forward axis. Previously +Y mapped to the knuckle span,
    // rotating the spear across the fingers despite a stable socket offset.
    // Use a proper right-handed orthonormal frame from the CURRENT posed hand.
    const along=forward;
    const sideways=across;
    const depth=sideways.clone().cross(along).normalize();
    const orientation=new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(sideways,along,depth));
    const center=palm.clone().addScaledVector(along,
      kind==="stone"?.008:kind==="boomerang"?.005:.025)
      .addScaledVector(normal,kind==="stone"?.008:.009);
    // Bounded one-time fit against the CURRENT skinned Kevin hand, never
    // an animation-frame teleport. Preserve the authored wrist/shoulder,
    // prop's rigid local orientation, and a single palm-relative socket offset.
    // Small hand-sized search only: an obviously ungraspable pose is reported
    // by measureSkinnedGrip, not hidden by shifting the actor or enlarging it.
    // Fit against the same 32 source-vertex samples as the final acceptance
    // diagnostics; otherwise an unscored finger can penetrate the prop.
    const sampleRegions=sourceHandSamples(model,hand,32);
    const mesh=model.human.mesh;
    mesh.updateWorldMatrix(true,false);
    const pads=new Map<string,THREE.Vector3[]>();
    for(const region of ["palm","thumb","index","middle","ring","little"]){
      pads.set(region,(sampleRegions.get(region as
        "thumb"|"index"|"middle"|"ring"|"little")??[]).map(i=>
        mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld)));
    }
    const surface=(point:THREE.Vector3):number=>{
      if(kind==="stone")return point.length()-this.radiusMeters;
      if(kind==="boomerang"){
        let minimum=Infinity;
        for(const side of [-1,1]){
          const dy=Math.cos(.8),dz=side*Math.sin(.8);
          const alongArm=THREE.MathUtils.clamp(point.y*dy+point.z*dz,0,.15);
          minimum=Math.min(minimum,Math.hypot(point.x,
            point.y-dy*alongArm,point.z-dz*alongArm)-this.radiusMeters);
        }
        return minimum;
      }
      return signedFiniteCylinderDistance(point.x,point.y,point.z,
        this.radiusMeters,this.shaftGripLengthMeters);
    };
    const score=(point:THREE.Vector3,invRotation:THREE.Quaternion):number=>{
      const local=new THREE.Vector3();
      let value=0,support=0;
      for(const [digit,positions] of pads){
        let nearest=Infinity,penetration=0;
        for(const skin of positions){
          local.copy(skin).sub(point).applyQuaternion(invRotation).divideScalar(scale);
          const signed=surface(local)*scale;
          nearest=Math.min(nearest,Math.abs(signed));
          penetration=Math.max(penetration,-signed);
        }
        // Fit to the SAME six-millimetre source-finger support gate
        // measured by the forensic acceptance report.
        if(digit!=="palm"&&nearest<=.006)support++;
        // Fit against the SAME real palm and finger regions later sampled
        // by measureSkinnedGrip. Ignoring palm penetration during fitting
        // let broad muscular palms swallow the shaft/stone undetected.
        // The palm is a collision constraint, not an extra gripping digit.
        const weight=digit==="palm"?1.5:
          digit==="thumb"||digit==="index"?2:1;
        value+=weight*Math.min(.035,nearest)**2+
          24*Math.max(0,penetration-.001)**2+
          // Strongly prefer the unchanged strict 3 mm skin-intrusion gate.
          // A distant but contactless prop is still penalized by two-digit
          // support and surface-distance terms above.
          1200*Math.max(0,penetration-.003)**2;
      }
      // A high contact count is physically preferable to a one-point touch.
      return value+Math.max(0,3-support)*.00004+
        // A throwable stone is only a valid hold with at least TWO real
        // gripping digits. Prefer that physical support over a mathematically
        // closer thumb-only stone perched against the palm of tall characters.
        (kind==="stone"&&support<2?.004:0);
    };
    // A boomerang's grasp station is on one of its two rigid wings, not
    // necessarily in a fixed plane through the native palm. Calibrate a
    // bounded palm-forward roll ONCE against real skinned finger pads.
    // Never track or rotate the prop in response to later animation frames.
    const rolls=kind==="boomerang"?[-.4,-.2,0,.2,.4]:[0];
    let chosen=center.clone(),chosenRotation=orientation,lowest=Infinity;
    for(const roll of rolls){
      const rotated=new THREE.Quaternion().setFromAxisAngle(along,roll)
        .multiply(orientation).normalize();
      const inverse=rotated.clone().invert();
      let fitted=center.clone(),best=score(fitted,inverse);
      // Tall hands can spread the thumb and index more than the former 22 mm
      // search neighborhood. A stone can move within that measured hand
      // envelope ONCE; shafts keep their narrow, stable grip calibration.
      const steps=kind==="stone"?[.016,.008,.003,.0015,.0005]:
        [.008,.003,.0015,.0005];
      for(const step of steps){
        const origin=fitted.clone();
        for(const x of [-2,-1,0,1,2])
          for(const y of [-1,0,1])
            for(const z of [-2,-1,0,1,2]){
              const proposed=origin.clone()
                .addScaledVector(sideways,x*step)
                .addScaledVector(along,y*step)
                .addScaledVector(normal,z*step);
              // Bounded 22 mm hand-sized search; no actor-root offsets.
              if(proposed.distanceTo(center)>
                (kind==="stone"?.05*scale:.022))continue;
              const candidate=score(proposed,inverse);
              if(candidate+1e-12<best){best=candidate;fitted=proposed;}
            }
      }
      if(best+1e-12<lowest){
        lowest=best;chosen=fitted;chosenRotation=rotated;
      }
    }
    const placement=new THREE.Matrix4().compose(chosen,chosenRotation,
      new THREE.Vector3(scale,scale,scale));
    this.socketOffset=spike.character.socketWorld(this.socketId)
      .invert().multiply(placement);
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
