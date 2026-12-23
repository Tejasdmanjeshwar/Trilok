import {describe,expect,it} from "vitest";
import {Group,Vector3} from "three";
import {posedHead,reachableSwings} from "../apps/web/src/actors/LabBladeReach";
import {createMeleePropMesh} from "../apps/web/src/studio/StudioMeleeProps";
import {propFrame} from "../apps/web/src/studio/PropCollisionShapes";
import {strikeContact,weaponParts} from "../apps/web/src/combat/WeaponSurfaces";

describe("blunt swing planning",()=>{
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
  it("chooses the closest reachable timing when fast clips miss the target",()=>{
    const fast={strikeMs:550,reachMeters:-.24},near={strikeMs:816,reachMeters:1.46};
    const slow={strikeMs:950,reachMeters:1.39};
    expect(reachableSwings([fast,slow,near],.765,[288,792])).toEqual([near]);
    expect(reachableSwings([fast],.765,[288,792])).toEqual([fast]);
    expect(reachableSwings([near,slow],.765,[288,990])).toEqual([near,slow]);
  });
});
