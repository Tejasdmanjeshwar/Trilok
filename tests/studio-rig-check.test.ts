import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {createSkinningSpike} from "../apps/web/src/characters/geometry/SkinningSpike";
import {AnatomicalFK} from "../apps/web/src/characters/geometry/AnatomicalFK";
import {RigCheckPose,RIG_LIMBS,RIG_CHECK_CONFIG,deformationColors,posedPositions,skinHealth,
  skeletonIndex,weightColors,type RigLimb} from "../apps/web/src/studio/StudioRigCheck";

/** C6.6 7b.0: the rig check poses through the shared FK and solver. */
function fixture(){
  const rig=createSkinningSpike();
  const fk=new AnatomicalFK(rig.graph,rig.bones);
  const pose=new RigCheckPose(rig.graph,fk,rig.bones);
  return {rig,fk,pose};
}
describe("7b.0 rig check",()=>{
  it("FK: a freedom stops at its calibrated limit",()=>{
    const {rig,fk,pose}=fixture();
    const elbow=pose.joint("elbow_right")!;
    const max=fk.frames.get(elbow)!.freedoms.get("flexion")!.max;
    expect(pose.set(elbow,"flexion",5)).toBe(max);
    expect(pose.freedoms(elbow).find(f=>f.motion==="flexion")).toMatchObject({radians:max,pinned:true});
    // Only this joint moved; a reset returns it to rest.
    const wrist=rig.bones.get(pose.joint("wrist_right")!)!;
    const bent=wrist.getWorldPosition(new THREE.Vector3());
    pose.reset(elbow);
    expect(wrist.getWorldPosition(new THREE.Vector3()).distanceTo(bent)).toBeGreaterThan(.05);
    rig.dispose();
  });
  for(const limb of ["hand_left","hand_right","foot_left","foot_right"] as RigLimb[]){
    it("IK: "+limb+" reaches a reachable target, inside every limit",()=>{
      const {rig,fk,pose}=fixture();
      // A target the limb can reach: where a legal pose puts it.
      const free=pose.limbFreedoms(limb);
      free.forEach((f,i)=>pose.set(f.jointId,f.motion,f.min+(f.max-f.min)*(.3+.1*(i%3))));
      const target=pose.effector(limb).getWorldPosition(new THREE.Vector3());
      pose.reset();
      const r=pose.solve(limb,target);
      expect(r.reached,`${limb} ${r.reachMeters.toFixed(4)} m off`).toBe(true);
      for(const f of free){
        const v=pose.freedoms(f.jointId).find(x=>x.motion===f.motion)!.radians;
        expect(v).toBeGreaterThanOrEqual(f.min-1e-9);expect(v).toBeLessThanOrEqual(f.max+1e-9);
      }
      void fk;rig.dispose();
    });
  }
  it("IK: an out-of-reach target leaves the arm reaching toward it and says how far",()=>{
    const {rig,pose}=fixture();
    const shoulder=rig.bones.get(pose.joint("shoulder_right")!)!.getWorldPosition(new THREE.Vector3());
    const target=shoulder.clone().add(new THREE.Vector3(-2,0,0));
    let r=pose.solve("hand_right",target);
    for(let i=0;i<6&&!r.reached;i++)r=pose.solve("hand_right",target);
    expect(r.reached).toBe(false);
    expect(r.reachMeters).toBeGreaterThan(1);
    // The arm points at it, the elbow open (this test rig rests at a 19.8
    // deg bend with 4 deg more opening allowed: within 0.1 rad of that limit;
    // measured 0.066 rad, about 3 mm of reach).
    const at=(role:string)=>rig.bones.get(pose.joint(role)!)!.getWorldPosition(new THREE.Vector3());
    const elbow=pose.freedoms(pose.joint("elbow_right")!).find(f=>f.motion==="flexion")!;
    expect(elbow.radians-elbow.min).toBeLessThan(.1);
    expect(THREE.MathUtils.radToDeg(at("wrist_right").sub(at("shoulder_right")).angleTo(target.clone().sub(at("shoulder_right"))))).toBeLessThan(3);
    rig.dispose();
  });
  it("a wrist or ankle and its limb's target are one selection",()=>{
    const {pose}=fixture();
    for(const limb of RIG_LIMBS){
      const id=pose.effectorJoint(limb)!;
      expect(pose.roleOf(id)).toBe((limb.startsWith("hand")?"wrist_":"ankle_")+limb.split("_")[1]);
      expect(pose.limbOf(id)).toBe(limb);
      expect(pose.freedoms(id).length).toBeGreaterThan(0);
    }
    expect(pose.limbOf(pose.joint("elbow_left")!)).toBeUndefined();
  });
  it("weights: a bone's heat map and the skin's health",()=>{
    const {rig,pose}=fixture();
    const elbow=rig.bones.get(pose.joint("elbow_right")!)!;
    const w=weightColors(rig.mesh.geometry,skeletonIndex(rig.mesh,elbow));
    expect(w.influenced).toBeGreaterThan(0);
    expect(w.maxWeight).toBeGreaterThan(.5);
    expect(w.colors.length).toBe(rig.mesh.geometry.getAttribute("position").count*3);
    const h=skinHealth(rig.mesh.geometry);
    expect([h.unweighted,h.badSum]).toEqual([0,0]);
    rig.dispose();
  });
  it("deformation: none at rest, and a bent elbow stretches and compresses its skin",()=>{
    const {rig,pose}=fixture();
    rig.character.root.updateWorldMatrix(true,true);
    const rest=posedPositions(rig.mesh);
    expect(deformationColors(rig.mesh.geometry,rest,posedPositions(rig.mesh)).over10).toBe(0);
    pose.set(pose.joint("elbow_right")!,"flexion",2);
    rig.mesh.skeleton.update();
    const d=deformationColors(rig.mesh.geometry,rest,posedPositions(rig.mesh));
    expect(d.maxStretch).toBeGreaterThan(1.01);
    expect(d.maxCompress).toBeLessThan(.99);
    void RIG_CHECK_CONFIG;rig.dispose();
  });
});
