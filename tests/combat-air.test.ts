import {describe,expect,it,vi} from "vitest";
import {Bone,Group,Scene,Vector3} from "three";
import {AirWake} from "../apps/web/src/effects/AirWake";
import {ContactPose,holdMs} from "../apps/web/src/feedback/ContactPose";
import {ProjectileClashEffects} from "../apps/web/src/effects/ProjectileClashEffects";
import {WeaponTrail} from "../apps/web/src/effects/WeaponTrails";
import {createMeleePropMesh} from "../apps/web/src/studio/StudioMeleeProps";
import {propFrame} from "../apps/web/src/studio/PropCollisionShapes";
import {strikeContact,type StrikeFrame} from "../apps/web/src/combat/WeaponSurfaces";
import {DrawPose} from "../apps/web/src/core/DrawPose";

describe("7b.5d air and contact timing",()=>{
  it("prioritises short sword contacts and bounds exceptional heavy contacts",()=>{
    expect(holdMs("sword",true,false)).toBe(46);
    expect(holdMs("sword",false,false)).toBeLessThan(holdMs("greatsword",false,false));
    expect(holdMs("war-hammer",false,true)).toBe(100);
    expect(holdMs("bow",false,false)).toBe(0);
  });
  it("restores the same sweep, contact time and target after an interpolated render",()=>{
    function simulate(enabled:boolean){
      const root=new Group(),shoulder=new Bone(),sword=createMeleePropMesh("sword");
      root.add(shoulder);shoulder.add(sword);
      const pose=new ContactPose(),blend=new DrawPose([root]);
      const snapshot=(tick:number):StrikeFrame=>({tick,prop:propFrame(sword),
        body:[{regionId:"left_arm",center:[.02,.44,0],radius:.07}]});
      shoulder.position.x=-.19;
      const initial=snapshot(0);
      blend.capture();
      if(enabled)pose.request(0,90,()=>[shoulder,sword]);
      shoulder.position.x=.19;root.position.z=.01;
      pose.apply(20);blend.apply(.5);
      root.updateMatrixWorld(true);
      if(enabled)expect(shoulder.matrixWorld.elements[12]).toBeCloseTo(-.19);
      blend.restore();pose.restore();
      expect(shoulder.matrixAutoUpdate).toBe(true);
      expect(shoulder.matrixWorld.elements[12]).toBeCloseTo(.19);
      return strikeContact(initial,snapshot(30),false);
    }
    const result=simulate(false);
    expect(result?.contact).toBe(true);
    expect(simulate(true)).toEqual(result);
  });
  it("retires the wake independently of the arrow and drops it on reset",()=>{
    const scene=new Scene(),air=new AirWake(scene),p=new ProjectileClashEffects(scene,air);
    const visible=()=>{
      let count=0;
      scene.traverseVisible(o=>{if(o.name==="Arrow air wake")count++;});return count;
    };
    p.launch("a",new Vector3(),new Vector3(0,1,0),0,150);
    p.update(90);p.stop("a");p.update(110);
    expect(p.poolState.inUse).toBe(0);expect(visible()).toBe(1);
    p.launch("b",new Vector3(),new Vector3(0,0,1),110,180);
    p.update(120);expect(visible()).toBe(2);
    p.update(245);expect(visible()).toBe(1);
    p.clear();expect(visible()).toBe(0);
    p.dispose();air.dispose();expect(scene.children.length).toBe(0);
  });
  it("rejects stale samples and emits pressure only from moving heads",()=>{
    const scene=new Scene(),air=new AirWake(scene),gust=vi.fn(),w=new WeaponTrail(scene,air,gust);
    const prop=propFrame(createMeleePropMesh("mace"));
    w.sample("a",prop,false,0);w.sample("a",prop,false,16);
    prop.matrix.makeTranslation(.12,0,0);w.sample("a",prop,false,160);
    expect(gust).not.toHaveBeenCalled();
    prop.matrix.makeTranslation(.24,0,0);w.sample("a",prop,false,176);
    expect(gust).toHaveBeenCalledTimes(1);
    air.update(185);expect(scene.children.some(c=>c.visible)).toBe(true);
    air.update(300);expect(scene.children.some(c=>c.visible)).toBe(false);
    w.dispose();air.dispose();
  });
  it("suppresses pressure fronts in reduced motion",()=>{
    const scene=new Scene(),air=new AirWake(scene,true);
    air.pulse(new Vector3(),new Vector3(0,1,0),0,"release");air.update(40);
    expect(scene.children.some(o=>o.visible)).toBe(false);
    air.dispose();
  });
});
