import {expect,it} from "vitest";
import {Vector3} from "three";
import {RigCheckPose} from "../apps/web/src/studio/StudioRigCheck";
import {RigWeapon} from "../apps/web/src/studio/RigWeapon";
import {SelfCollision,CLEARANCE} from "../apps/web/src/studio/SelfCollision";
import {MELEE_PROP_IDS,StudioMeleePropPreview,type MeleePropId} from "../apps/web/src/studio/StudioMeleeProps";
import {model,pose,spike} from "./studio-held-4c-harness";

function fixture(id?:MeleePropId,side:"left"|"right"="right"){
  const rig=new RigCheckPose(spike.graph,pose.rigFK,spike.bones,t=>pose.applyRigTargets(t));
  rig.reset();
  const c=new SelfCollision(model);
  rig.collision=c;
  if(id){
    const prop=new StudioMeleePropPreview(model,id,side,pose.animationFrames);
    rig.setWeapon(new RigWeapon(prop,.5));
  }
  return {rig,c};
}
it.each(MELEE_PROP_IDS)("keeps %s held during a nudge and a drag toward the pelvis",id=>{
  const {rig,c}=fixture(id),w=rig.weapon!;
  try{
    expect(w.closed()).toBe(true);
    expect(c.depth).toBeLessThanOrEqual(CLEARANCE.epsilon);
    const anchor=w.world(),feet=rig.controlPoint("foot_left");
    const near=anchor.clone().add(new Vector3(0,-.02,0));
    rig.solve(w.lead,near);
    expect(w.world().distanceTo(near)).toBeLessThan(.005);
    const target=new Vector3(0,1,.17);
    const result=rig.solve(w.lead,target);
    expect(w.world().distanceTo(target)).toBeCloseTo(result.reachMeters,6);
    expect(w.closed()).toBe(true);
    expect(c.depth).toBeLessThanOrEqual(CLEARANCE.epsilon);
    expect(rig.controlPoint("foot_left").distanceTo(feet)).toBeLessThan(1e-6);
    expect(c.requested.distanceTo(target)).toBeLessThan(1e-6);
    expect(c.achieved.distanceTo(w.world())).toBeLessThan(1e-6);
    if(id==="gada")expect(c.blocked).toBe(true);
  }finally{w.prop.dispose();}
});
it("reproduces the unrestricted gada drag, then restores clearance and both grips",()=>{
  const {rig,c}=fixture("gada"),w=rig.weapon!;
  try{
    rig.preventClipping(false);
    rig.solve(w.lead,new Vector3(0,1,.17));
    const before=c.depth;
    expect(before).toBeGreaterThan(.01);
    rig.preventClipping(true);
    console.log("Gada pelvis target · penetration in metres",{before,after:c.depth});
    expect(w.closed()).toBe(true);
    expect(c.depth).toBeLessThanOrEqual(CLEARANCE.epsilon);
  }finally{w.prop.dispose();}
});
it("detects a crossing between clear frames, and drops history when the weapon changes",()=>{
  const {rig,c}=fixture("sword","left"),w=rig.weapon!;
  try{
    // Translate the local socket in world space for a synthetic fast crossing.
    const hand=w.prop.mainSocket,p=hand.palm,save=p.matrixWorld.clone();
    try{
      const centre=c.body[1]!.a.clone();
      p.matrixWorld.setPosition(0,0,0);
      const at=centre.sub(w.world());
      p.matrixWorld.setPosition(at.clone().add(new Vector3(-1.5,0,0)));
      expect(c.sample()).toBe(0);c.remember();
      p.matrixWorld.setPosition(at.clone().add(new Vector3(1.5,0,0)));
      expect(c.sample()).toBe(0);
      expect(c.sample(true)).toBeGreaterThan(.01);
      c.bind();c.bind(w.prop);
      expect(c.sample(true)).toBe(0);
    }finally{p.matrixWorld.copy(save);}
  }finally{w.prop.dispose();}
});
it("measures the idle melee pass and the bounded playback correction on a fresh pose",()=>{
  const {rig,c}=fixture("gada"),w=rig.weapon!;
  try{
    const poseAtRest=w.world();
    for(let i=0;i<16;i++)c.playback(1/60,w.prop);
    const start=performance.now();
    for(let i=0;i<200;i++)c.playback(1/60,w.prop);
    const ms=(performance.now()-start)/200;
    expect(w.world().distanceTo(poseAtRest)).toBeLessThan(1e-6);
    expect(c.tests).toBeLessThan(c.body.length*(c.arms.length+c.weapons.length));
    rig.preventClipping(false);
    rig.solve(w.lead,new Vector3(0,1,.17));
    const depth=c.depth,closed=w.constraint();
    c.enabled=true;c.forget();
    const shoulders=["shoulder_left","shoulder_right"].map(role=>spike.bones.get(spike.graph.joints.find(j=>j.role===role)!.id)!);
    const authored=shoulders.map(b=>b.quaternion.clone());
    const t=performance.now();
    c.playback(1/60,w.prop);
    console.log("Melee pass · idle ms per actor",ms,"correction ms",performance.now()-t,"penetration m",depth,c.depth);
    expect(c.depth).toBeLessThan(depth);
    const first=c.depth;
    for(let i=0;i<5;i++){
      shoulders.forEach((b,j)=>{b.quaternion.copy(authored[j]!);b.updateWorldMatrix(true,true);});
      c.playback(1/60,w.prop);
    }
    console.log("Six frames · remaining m",c.depth);
    // Hand and haft favour opposite turns. Replaying the same pose must
    // keep the improvement instead of alternating back to the clipped pose.
    expect(c.depth).toBeLessThanOrEqual(first+1e-8);
    // World components rotate, but the rigid turn keeps the relative grip error.
    expect(Math.hypot(...w.constraint())).toBeCloseTo(Math.hypot(...closed),6);
  }finally{w.prop.dispose();}
});
