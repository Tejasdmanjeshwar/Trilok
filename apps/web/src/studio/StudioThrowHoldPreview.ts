import * as THREE from "three";
import type {StudioHumanModel} from "./StudioHumanModel";

/** Presentation-only prop attached to the EXISTING C1 primary hand socket.
 * Its geometry is authored by Trilok; no Kevin FBX/mesh is copied here.
 * A throwing release, trajectory or gameplay hit is NEVER created in C6.4.
 * Grip fit is provisional until the real source-skinned contact is accepted. */
export type ThrowHoldKind="spear"|"stone"|"boomerang"|"weapon";
export class StudioThrowHoldPreview {
  readonly object=new THREE.Group();
  private readonly socketId:string;
  private readonly socketOffset:THREE.Matrix4;
  constructor(private readonly model:StudioHumanModel,kind:ThrowHoldKind,
    hand:"left"|"right"="right"){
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
    const material=new THREE.MeshStandardMaterial({color:0x75533a,roughness:.77});
    const metal=new THREE.MeshStandardMaterial({color:0xa9aeb2,metalness:.60,roughness:.36});
    const add=(geometry:THREE.BufferGeometry,mat:THREE.Material,
      y=0,angle=0)=>{
      const mesh=new THREE.Mesh(geometry,mat);
      mesh.position.y=y;mesh.rotation.z=angle;
      mesh.castShadow=true;this.object.add(mesh);
      return mesh;
    };
    if(kind==="spear"){
      add(new THREE.CylinderGeometry(.011,.013,1.50,10),material,-.12);
      add(new THREE.ConeGeometry(.033,.19,12),metal,.72);
      add(new THREE.CylinderGeometry(.016,.016,.06,10),metal,.58);
    }else if(kind==="stone"){
      add(new THREE.IcosahedronGeometry(.052,1),
        new THREE.MeshStandardMaterial({color:0x807e75,roughness:.95}));
    }else if(kind==="boomerang"){
      add(new THREE.BoxGeometry(.37,.029,.045),material,.08,.57);
      add(new THREE.BoxGeometry(.37,.029,.045),material,.08,-.57);
    }else{
      add(new THREE.CylinderGeometry(.012,.013,.24,10),material,-.07);
      add(new THREE.ConeGeometry(.038,.29,10),metal,.18);
    }
    const orientation=new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(forward,across,normal));
    const center=palm.clone().addScaledVector(forward,.025)
      .addScaledVector(normal,.009);
    const placement=new THREE.Matrix4().compose(center,orientation,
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
