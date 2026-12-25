import {describe,expect,it} from "vitest";
import {Vector3 as V,Matrix4} from "three";
import {exchangeReaction,recoilPose,recoilTarget} from "../apps/web/src/combat/WeaponReaction";
import {steerGuard} from "../apps/web/src/combat/GuardInterception";
import {capsule,sweepProps,measureProps} from "../apps/web/src/studio/PropCollisionShapes";
import {RigWeapon} from "../apps/web/src/studio/RigWeapon";
import {bone,buildLoadout,disposeLoadout,loadClip,poseFrame} from "./studio-held-4c-harness";

const line=new V(0,0,1);
const hit={normal:new V(1,0,0),relativeMps:new V(8,0,3)};
const arm=(side:string)=>({wrist:bone("wrist_"+side),elbow:bone("elbow_"+side),shoulder:bone("shoulder_"+side)});

describe("7b.4 weapon reactions",()=>{
  it("separates swept crossing blades along the measured normal and preserves the input",()=>{
    const shapes=[capsule("blade",.01,0,0,0,1)];
    const frame=(x:number)=>({id:"sword",shapes,matrix:new Matrix4().makeTranslation(x,0,0)});
    const contact=sweepProps(frame(-.15),frame(.15),frame(.05),frame(-.05),0,16,true)!;
    const pair=exchangeReaction(contact,line,"clashed",35,35);
    expect(contact.normal?.x).toBeCloseTo(1);
    const moved=pair.map((r,i)=>{
      const at=new V(i?-.04:.04,0,0);
      const target=recoilTarget(at,contact.point,r,recoilPose(r,.05));
      return frame(target.x+(i ? .01 : -.01));
    });
    expect(measureProps(moved[0]!,moved[1]!,50)!.gapMeters).toBeGreaterThan(.02);
    expect(moved[0]!.matrix.elements[12]).toBeLessThan(0);
  });
  it("redirects a parry along the guard and scales yield by impulse and leverage",()=>{
    const [a,b]=exchangeReaction(hit,line,"deflected",60,100);
    expect(a.direction.x).toBeLessThan(0);
    expect(a.direction.z).toBeGreaterThan(.5);
    expect(b.travel).toBeLessThan(a.travel);
    expect(exchangeReaction(hit,line,"blocked",50,55)[1].travel).toBeGreaterThan(
      exchangeReaction(hit,line,"blocked",50,100)[1].travel);
    expect(exchangeReaction(hit,line,"blocked",10,55)[1].travel).toBeLessThan(b.travel);
    expect(hit.relativeMps.toArray()).toEqual([8,0,3]);
  });
  it("leaves a driving weapon free in either order and catches the loser",()=>{
    const [driver,loser]=exchangeReaction(hit,line,"driving",70,20);
    const reverse=exchangeReaction({normal:hit.normal.clone().negate(),relativeMps:null},line,"repelled",20,70);
    expect(reverse).toEqual([loser,driver]);
    expect(driver.travel).toBeLessThan(loser.travel);
    const at=new V(.3,1,.2);
    expect(recoilTarget(at,new V(),driver,recoilPose(driver,0))).toEqual(at);
    expect(recoilPose(loser,0).catchWeight).toBe(1);
  });
  it("carries force up the chain, recovers smoothly and leaves no residual correction",()=>{
    const outcomes=["knocked_aside","broken_through","staggered"] as const;
    let duration=0;
    for(const result of outcomes){
      const r=exchangeReaction({relativeMps:null},line,result,80,20)[1];
      expect(r.duration).toBeGreaterThan(duration);
      duration=r.duration;
      const early=recoilPose(r,.02);
      expect(early.wrist).toBeGreaterThan(early.elbow);
      expect(early.elbow).toBeGreaterThan(early.shoulder);
      expect(early.torso).toBe(0);
      expect(recoilPose(r,.1).torso).toBeGreaterThan(0);
      expect(recoilPose(r,r.duration-.001).travel).toBeLessThan(.0001);
      expect(Object.values(recoilPose(r,r.duration+.01)).every(n=>n===0)).toBe(true);
    }
  });
  it("yields the shield arm and returns smoothly to the block without pulling the sword or feet",()=>{
    const kit=buildLoadout("sword","right","round");
    try{
      const clip=loadClip("assets/animations/library/mixamo-packs/sword-shield/sword-shield-block-idle.clip.json");
      const shield=kit.shield!,left=arm("left");
      const r=exchangeReaction(hit,line,"blocked",42,55)[1];
      const point=()=>new V(.1,.1,0).applyMatrix4(shield.object.matrix);
      const still=()=>["wrist_right","ankle_left","ankle_right"].map(id=>bone(id).getWorldPosition(new V()));
      let peak=0,previous:V|undefined;
      for(let i=0;i<=15;i++){
        poseFrame(clip,kit,clip.durationSeconds*.5);
        const at=point(),before=still(),weights=recoilPose(r,i/60);
        steerGuard(left,at,recoilTarget(at,at,r,weights),1,weights);
        shield.update();
        const moved=point();
        expect(still()).toEqual(before);
        if(previous)expect(moved.distanceTo(previous)).toBeLessThan(.06);
        peak=Math.max(peak,moved.distanceTo(at));
        if(i===15)expect(moved.distanceTo(at)).toBeLessThan(.00001);
        previous=moved;
      }
      expect(peak).toBeGreaterThan(.01);
    }finally{disposeLoadout(kit);}
  });
  it.each(["sword","greatsword"] as const)("keeps feet and grip fixed relative to their supports during %s recoil",weapon=>{
    const two=weapon==="greatsword";
    const kit=buildLoadout(weapon,"right",two?"none":"round");
    try{
      const clip=loadClip("assets/animations/library/mixamo-packs/greatsword/greatsword-blocking-1.clip.json");
      poseFrame(clip,kit,clip.durationSeconds*.5);
      const prop=kit.weapon!,w=new RigWeapon(prop,.55),at=w.world();
      const hands=()=>prop.mainSocket.palm.matrixWorld.clone().invert().multiply(prop.otherSocket!.palm.matrixWorld);
      const grip=two?hands():null;
      const feet=()=>["pelvis","ankle_left","ankle_right"].map(id=>bone(id).getWorldPosition(new V()));
      const planted=feet(),lead=arm("right"),joints=Object.values(lead);
      const before=joints.map(j=>j.quaternion.clone());
      const r=exchangeReaction(hit,line,"broken_through",65,35)[1];
      const pose=recoilPose(r,.09);
      const target=recoilTarget(at,at,r,pose);
      steerGuard({...lead,support:two?arm("left"):undefined},at,target,1,pose);
      prop.update();
      expect(w.world().distanceTo(target)).toBeLessThan(at.distanceTo(target));
      expect(feet()).toEqual(planted);
      joints.forEach((j,i)=>{
        const angle=before[i]!.angleTo(j.quaternion);
        expect(angle).toBeGreaterThan(.00001);
        expect(angle).toBeLessThan(.49);
      });
      if(grip)hands().elements.forEach((v,i)=>expect(v).toBeCloseTo(grip.elements[i]!,6));
    }finally{disposeLoadout(kit);}
  });
});
