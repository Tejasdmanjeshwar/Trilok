import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {make} from "./helpers/studio-two-hand-fixtures";
import {StudioPosePreview} from "../apps/web/src/studio/StudioPosePreview";
import {StudioBowPreview} from "../apps/web/src/studio/StudioArchery";
import {StudioArcheryGear} from "../apps/web/src/studio/StudioArcheryGear";
import {createWaistBelt} from "../apps/web/src/studio/StudioWaistBelt";
import {bodySkin,signedDistance} from "../apps/web/src/studio/StudioMeleeHolder";

/** Owner (26 Dec): straps and belts take the skin's weights, so that they
 * bend with it instead of cutting into it. */
describe("straps and belt on a bending body",()=>{
  const {human,model}=make(),pose=new StudioPosePreview(model),root=human.spike.character.root;
  const joint=(role:string)=>human.spike.bones.get(human.spike.graph.joints.find(j=>j.role===role)!.id)!;
  pose.setGrip("bow-left");
  const bow=new StudioBowPreview(model,pose.bowPoseResult!);
  pose.setGrip("none");pose.setPose("neutral");root.updateMatrixWorld(true);
  const from=performance.now(),gear=new StudioArcheryGear(model,bow.descriptor),between=performance.now();
  const hip=joint("hip_left").getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(.17,-.02,0));
  const belt=createWaistBelt(model,[[hip]],1);
  console.log("soft gear ms: gear",(between-from).toFixed(0),"belt",(performance.now()-between).toFixed(0));
  const worn=[...["BowStrap","QuiverStrap"].map(n=>gear.object.getObjectByName(n)!),...belt.object.children] as THREE.Mesh[];
  const points=(m:THREE.Mesh)=>{m.updateWorldMatrix(true,true);m.updateMatrixWorld(true);
    return Array.from({length:m.geometry.getAttribute("position").count},(_,i)=>m.localToWorld(new THREE.Vector3().fromBufferAttribute(m.geometry.getAttribute("position"),i)));};
  const rest=worn.map(points),chest=joint("chest"),pelvis=joint("pelvis");
  const was=[chest,pelvis].map(b=>b.matrixWorld.clone().invert());
  const bendBelt=()=>{belt.object.matrixAutoUpdate=false;belt.object.matrix.copy(pelvis.matrixWorld).multiply(was[1]!);belt.bend(belt.object.matrix);};
  const bend=(turns:Record<string,readonly [number,number,number]>)=>{
    const kept=Object.keys(turns).map(r=>[joint(r),joint(r).quaternion.clone()] as const);
    // About the world's axes: +x bends forward, +z to the side.
    for(const [r,t] of Object.entries(turns)){
      const b=joint(r),up=b.parent!.getWorldQuaternion(new THREE.Quaternion());
      b.quaternion.premultiply(up.clone().invert().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...t))).multiply(up));
      root.updateMatrixWorld(true);
    }
    gear.update();bendBelt();
    const skin=bodySkin(model),depth=(ps:THREE.Vector3[])=>Math.max(0,...ps.map(p=>-signedDistance(skin,p)));
    const out=worn.map((m,i)=>{
      const b=i<2?0:1,rigid=(b?pelvis:chest).matrixWorld.clone().multiply(was[b]!);
      return {now:depth(points(m)),rigid:depth(rest[i]!.map(p=>p.clone().applyMatrix4(rigid)))};
    });
    for(const [b,q] of kept)b.quaternion.copy(q);
    root.updateMatrixWorld(true);gear.update();bendBelt();
    return out;
  };
  it("lies on the skin where it was fitted",()=>{
    for(const o of bend({}))expect(o.now).toBeLessThan(.01);
    worn.forEach((m,i)=>points(m).forEach((p,k)=>{if(p.distanceTo(rest[i]![k]!)>1e-5)throw new Error("moved");}));
  });
  it.each([
    ["bent forward",{spine_lower:[.6,0,0],chest:[.3,0,0]}],
    ["leaning over",{spine_lower:[0,0,.45],chest:[0,0,.2]}],
    ["turned",{spine_lower:[0,.5,0],chest:[0,.3,0]}],
    ["a knee up",{hip_left:[-1.4,0,0]}],
    ["both arms up",{shoulder_left:[0,0,1.6],shoulder_right:[0,0,-1.6],clavicle_left:[0,0,.35],clavicle_right:[0,0,-.35]}],
  ] as const)("%s",(name,turns)=>{
    const out=bend(turns as never);
    console.log("mm in the skin,",name,JSON.stringify(out.map(o=>[+(o.now*1000).toFixed(1),"rigid",+(o.rigid*1000).toFixed(1)].join(" "))));
    out.forEach((o,k)=>expect(o.now).toBeLessThan(k<2?.012:.02));
    if(name==="bent forward")for(const o of out.slice(0,2))expect(o.now).toBeLessThan(o.rigid/5);
  });
});
