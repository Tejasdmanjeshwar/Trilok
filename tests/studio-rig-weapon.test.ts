import {expect,it} from "vitest";
import {Vector3} from "three";
import {RigCheckPose} from "../apps/web/src/studio/StudioRigCheck";
import {RigWeapon} from "../apps/web/src/studio/RigWeapon";
import {StudioMeleePropPreview} from "../apps/web/src/studio/StudioMeleeProps";
import {posedPositions,deformationColors} from "../apps/web/src/studio/StudioSkinCheck";
import {human,model,pose,spike,loadClip,buildLoadout,poseFrame,disposeLoadout} from "./studio-held-4c-harness";

for(const [id,side,fraction] of [["sword","left",null],["sword","right",1],["greatsword","right",.5],["gada","left",1]] as const){
  it("places "+side+" "+id+" "+fraction,()=>{
    const rig=new RigCheckPose(spike.graph,pose.rigFK,spike.bones,t=>pose.applyRigTargets(t));
    const prop=new StudioMeleePropPreview(model,id,side,pose.animationFrames);
    const w=new RigWeapon(prop,fraction);
    rig.setWeapon(w);
    expect(w.closed()).toBe(true);
    if(prop.otherSocket)expect(new Vector3(0,1,0).transformDirection(prop.object.matrix).y).toBeGreaterThan(0);
    if(id==="sword")expect(w.point.y).toBeCloseTo(fraction===null?0:.85,6);
    if(id==="greatsword")expect(w.point.y).toBeCloseTo((.076+1.17)/2,6);
    const target=w.world().add(new Vector3(.02,.05,.04));
    const result=rig.solve(w.lead,target);
    const error=prop.object.localToWorld(w.point.clone()).distanceTo(target);
    console.log(id,side,"target error (m)",error);
    expect(error).toBeCloseTo(result.reachMeters,6);
    expect(result.reached).toBe(true);
    expect(w.constraint().every(x=>Math.abs(x)<.008)).toBe(true);
    expect(rig.solve(w.lead,new Vector3(6,6,6)).reached).toBe(false);
    expect(w.closed()).toBe(true);
    rig.setWeapon();rig.reset();prop.dispose();
  });
}
it("measures elbow strain in a two-hand guard against full flexion",()=>{
  const rig=new RigCheckPose(spike.graph,pose.rigFK,spike.bones,t=>pose.applyRigTargets(t));
  rig.reset();
  const mesh=human.mesh,rest=posedPositions(mesh);
  const elbows=["left","right"].map(side=>mesh.worldToLocal(spike.bones.get(rig.joint("elbow_"+side)!)!.getWorldPosition(new Vector3())));
  const stretch=()=>deformationColors(mesh.geometry,rest,posedPositions(mesh),
    i=>elbows.some(e=>e.distanceTo(new Vector3().fromArray(rest,i*3))<.08)).maxStretch-1;
  rig.set(rig.joint("elbow_right")!,"flexion",Math.PI);
  const full=stretch();
  rig.reset();
  const prop=new StudioMeleePropPreview(model,"greatsword","right",pose.animationFrames);
  rig.setWeapon(new RigWeapon(prop,.5));
  const manual=stretch();
  rig.setWeapon();prop.dispose();
  rig.reset();
  const kit=buildLoadout("greatsword","right","none");
  const values=[1,2,3].flatMap(index=>{
    const clip=loadClip("assets/animations/library/mixamo-packs/greatsword/greatsword-blocking-"+index+".clip.json");
    return [.25,.5,.75].map(t=>{poseFrame(clip,kit,t*clip.durationSeconds);return stretch();});
  });
  console.log({full,manual,values});
  expect(manual).toBeLessThan(full);
  expect(Math.max(...values)).toBeLessThan(full);
  disposeLoadout(kit);
});
