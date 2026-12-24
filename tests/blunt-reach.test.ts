import {describe,expect,it} from "vitest";
import {Group,Vector3} from "three";
import {posedHead,reachableSwings} from "../apps/web/src/actors/LabBladeReach";
import {createMeleePropMesh} from "../apps/web/src/studio/StudioMeleeProps";
import {propFrame} from "../apps/web/src/studio/PropCollisionShapes";
import {EncounterSession} from "../apps/web/src/combat/EncounterSession";
import {strikeContact,strikingParts,weaponParts} from "../apps/web/src/combat/WeaponSurfaces";

describe("weapon head swing planning",()=>{
  it.each(["gada","mace","war-hammer"] as const)("plans with the scoring face of the %s",id=>{
    const root=new Group(),object=createMeleePropMesh(id);
    root.position.set(3,0,-2);
    root.rotation.y=.6;
    root.add(object);
    object.rotation.x=Math.PI/2;
    object.position.set(.1,1,.3);
    const prop=propFrame(object);
    const head=weaponParts(prop).find(part=>part.surface==="blunt")!.shape;
    const pose=posedHead(head,prop.matrix,root);
    expect(pose.base).toEqual(pose.tip);
    const probe=(point:Vector3)=>strikeContact(undefined,{prop,tick:10,
      body:[{regionId:"torso",center:root.localToWorld(point).toArray(),radius:.02}]},false);
    expect(probe(pose.base.clone().add(new Vector3(0,pose.radius+.019,0)))?.surface).toBe("blunt");
    expect(probe(pose.base.clone().add(new Vector3(0,pose.radius+.021,0)))).toBeUndefined();
    expect(probe(object.position.clone())).toBeUndefined();
  });
  it("plans both battle axe bits and resolves a thrust on either one",()=>{
    const root=new Group(),axe=createMeleePropMesh("battle-axe");
    root.add(axe);
    axe.rotation.y=Math.PI/2;
    const prop=propFrame(axe);
    const bits=strikingParts(prop,false);
    expect(bits).toHaveLength(2);
    for(const {shape} of bits){
      const {base,tip}=posedHead(shape,prop.matrix,root);
      expect(base.distanceTo(tip)).toBeGreaterThan(.08);
      const duel=new EncounterSession();
      duel.equip("hero","sword"); // Lab melee moves share this domain slot.
      duel.attack("hero","enemy","thrust",1.5,100);
      const tick=duel.state.pending!.impactTick;
      const body=[{regionId:"left_arm",center:tip.toArray(),radius:.02}];
      const hit=strikeContact(undefined,{prop,body,tick},true);
      expect(hit?.surface).toBe("edge");
      const result=duel.resolveIfReady(tick,1.5,undefined,{contact:!!hit,actualRegionId:hit?.regionId??null});
      expect(result?.outcome.damage).toBeGreaterThan(0);
    }
  });
  it("chooses the closest reachable timing when fast clips miss the target",()=>{
    const fast={strikeMs:550,reachMeters:-.24},near={strikeMs:816,reachMeters:1.46};
    const slow={strikeMs:950,reachMeters:1.39};
    expect(reachableSwings([fast,slow,near],.765,[288,792])).toEqual([near]);
    expect(reachableSwings([fast],.765,[288,792])).toEqual([fast]);
    expect(reachableSwings([near,slow],.765,[288,990])).toEqual([near,slow]);
  });
});

describe("war hammer rapid slash",()=>{
  it("prefers an arc to a faster thrust only when it can reach",()=>{
    const thrust={line:"thrust",strikeMs:383,reachMeters:.84};
    const arc={line:"overhead",strikeMs:816,reachMeters:1.08};
    const fast={line:"sweep",strikeMs:550,reachMeters:.57};
    const range=[288,792] as const;
    expect(reachableSwings([fast,thrust,arc],.765,range,true)).toEqual([arc]);
    expect(reachableSwings([fast,thrust,arc],.765,range)).toEqual([thrust]);
    expect(reachableSwings([fast,thrust],.765,range,true)).toEqual([thrust]);
  });

  it("counts crossings within partial steps only during the damaging interval",()=>{
    const hammer=propFrame(createMeleePropMesh("war-hammer"));
    const body=[{regionId:"left_arm",center:[-.105,.4,0] as const,radius:.04}];
    const frame=(tick:number,z:number)=>({prop:{...hammer,matrix:hammer.matrix.clone().setPosition(0,0,z)},body,tick});
    const active={start:25,end:150};
    const early=frame(15,-.4),late=frame(155,.4);
    expect(strikeContact(early,frame(35,.2),false,active)?.tick).toBeGreaterThanOrEqual(25);
    expect(strikeContact(frame(135,-.4),late,false,active)?.tick).toBeLessThanOrEqual(150);
    expect(strikeContact(frame(15,0),frame(35,.4),false,active)).toBeUndefined();
    expect(strikeContact(frame(135,-.4),frame(155,0),false,active)).toBeUndefined();
    expect(strikeContact(undefined,late,false,active)).toBeUndefined();
  });
});
