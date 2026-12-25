import {describe,expect,it} from "vitest";
import {Matrix4,Vector3 as V} from "three";
import {GuardInterception,predictBlade,steerGuard} from "../apps/web/src/combat/GuardInterception";
import {capsule,measureProps,propFrame,sweepProps,type PropFrame} from "../apps/web/src/studio/PropCollisionShapes";
import {RigWeapon} from "../apps/web/src/studio/RigWeapon";
import {bone,buildLoadout,disposeLoadout,loadClip,poseFrame} from "./studio-held-4c-harness";

const shapes=[capsule("blade",.01,0,0,0,1)];
const blade=(x:number,angle=0):PropFrame=>({id:"sword",shapes,
  matrix:new Matrix4().makeRotationZ(angle).setPosition(x,0,0)});

describe("7b.2 predicted guard contact",()=>{
  it("leads translation and rotation, truncates at impact and follows a reversal",()=>{
    const a=blade(0),b=blade(.04,.1);
    const lead=predictBlade(a,b,16,32);
    expect(lead.matrix.elements[12]).toBeCloseTo(.12);
    expect(lead.matrix.elements[0]).toBeCloseTo(Math.cos(.3));
    expect(predictBlade(b,a,16,8).matrix.elements[12]).toBeCloseTo(-.02);
    expect(predictBlade(a,b,16,0)).toBe(b);
    expect(predictBlade(a,b,100,10)).toBe(b);
    expect(predictBlade(a,{...b,shapes:[...shapes]},16,10).matrix).toBe(b.matrix);
  });

  it("reports entry, not deepest overlap, when both moving blades cross in one tick",()=>{
    const hit=sweepProps(blade(-.3),blade(.2),blade(.3),blade(-.2),100,116,true);
    expect(hit?.timeMs).toBeCloseTo(107.68,4);
    expect(hit?.relativeMps?.x).toBeCloseTo(62.5);
    expect(hit?.alongB).not.toBeNull();
    expect(sweepProps(blade(.3),blade(0),blade(.1),blade(0),0,16,true)).toBeNull();
  });

  it("does not chase the far side of a predicted crossing or credit it before it happens",()=>{
    const guard=new GuardInterception();
    guard.step(0,150,blade(-.22),blade(0),()=>blade(0));
    guard.step(16,150,blade(-.12),blade(0),()=>{throw Error("already aligned");});
    expect(guard.contact).toBeNull();
    guard.step(32,150,blade(-.23),blade(0),()=>blade(0));
    expect(guard.contact).toBeNull();
  });

  it("sweeps a fast point against a round shield and rejects a miss outside the rim",()=>{
    const shield:PropFrame={id:"round",shapes:[{kind:"disc",half:new V(.25,.25,.01),z:0}],matrix:new Matrix4()};
    const shot=(x:number,z:number)=>({...blade(x),matrix:new Matrix4().makeTranslation(x,0,z)});
    const hit=sweepProps(shot(.1,-.5),shield,shot(.1,.5),shield,0,16,true);
    expect(hit?.partB).toBe("disc");
    expect(hit?.timeMs).toBeCloseTo(7.68,3);
    expect(sweepProps(shot(.3,-.5),shield,shot(.3,.5),shield,0,16,true)).toBeNull();
  });

  it("uses the corrected geometry and isolates simultaneous blows, pauses and swaps",()=>{
    const first=new GuardInterception(),other=new GuardInterception();
    const still=()=>blade(0);
    first.step(0,100,blade(-.3),blade(0),still);
    first.step(0,100,blade(.3),blade(0),still);
    expect(first.contact).toBeNull();
    first.step(16,100,blade(.3),blade(0),still);
    expect(first.contact?.touching).toBe(true);
    other.step(16,100,blade(.3),blade(0),still);
    other.step(32,100,{...blade(-.3),shapes:[...shapes]},blade(0),still);
    other.step(95,100,blade(.3),blade(0),still);
    expect(other.contact).toBeNull();
    other.step(100,100,blade(.3),blade(0),()=>blade(.29));
    expect(other.contact?.timeMs).toBeGreaterThan(95);
  });

  it("moves the sword's grip effector into an approaching weapon on the character rig",()=>{
    const kit=buildLoadout("sword","right","round");
    try{
      const prop=kit.weapon!,w=new RigWeapon(prop,.55);
      const point=w.world(),guard=propFrame(prop.object);
      const wrist=bone("wrist_right"),shoulder=bone("shoulder_right");
      const across=new V(1,0,0).transformDirection(guard.matrix);
      const incoming:PropFrame={id:"test",shapes:[capsule("head",.02,0,0,0,0)],
        matrix:new Matrix4().setPosition(point.clone().addScaledVector(across,.15))};
      const gap=measureProps(incoming,guard,0)!;
      expect(gap.gapMeters).toBeGreaterThan(.06);
      const hit=new GuardInterception();
      hit.step(100,100,incoming,guard,goal=>{
        const at=new RigWeapon(prop,goal.alongB).world();
        steerGuard({wrist,shoulder},at,at.clone().add(goal.moveB),1);
        prop.update();
        return propFrame(prop.object);
      });
      expect(measureProps(incoming,propFrame(prop.object),100)!.gapMeters).toBeLessThan(.005);
      expect(hit.contact?.touching).toBe(true);
    }finally{disposeLoadout(kit);}
  });

  it("preserves the relative palm transforms in a two-handed blocking clip",()=>{
    const kit=buildLoadout("greatsword","right","none");
    try{
      const clip=loadClip("assets/animations/library/mixamo-packs/greatsword/greatsword-blocking-1.clip.json");
      poseFrame(clip,kit,clip.durationSeconds*.5);
      const prop=kit.weapon!,w=new RigWeapon(prop,.5),at=w.world();
      const relative=()=>prop.mainSocket.palm.matrixWorld.clone().invert().multiply(prop.otherSocket!.palm.matrixWorld);
      const before=relative();
      steerGuard({shoulder:bone("shoulder_right"),wrist:bone("wrist_right"),support:{shoulder:bone("shoulder_left"),wrist:bone("wrist_left")}},
        at,at.clone().add(new V(0,.2,.1)),1);
      prop.update();
      expect(w.world().distanceTo(at)).toBeGreaterThan(.001);
      relative().elements.forEach((v,i)=>expect(v).toBeCloseTo(before.elements[i]!,6));
    }finally{disposeLoadout(kit);}
  });
});
