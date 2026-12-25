import {describe,it,expect,vi} from "vitest";
import {Matrix4,Scene,Vector3 as V} from "three";
import {readFileSync} from "node:fs";
import {bodyMaterial,guardMaterial,CombatEffects} from "../apps/web/src/effects/CombatEffects";
import {trailStyle,trailEdge,WeaponTrail} from "../apps/web/src/effects/WeaponTrails";
import {capsule,measureProps,propFrame,type PropFrame} from "../apps/web/src/studio/PropCollisionShapes";
import {createMeleePropMesh,MELEE_PROP_IDS} from "../apps/web/src/studio/StudioMeleeProps";
import {ImpactEffectDirector} from "../apps/web/src/feedback/ImpactEffectDirector";
import {FOLEY} from "../apps/web/src/feedback/Foley";
import {ProjectileClashEffects} from "../apps/web/src/effects/ProjectileClashEffects";

describe("7b.5 material contacts",()=>{
  const board:PropFrame={id:"round",matrix:new Matrix4(),shapes:[
    {kind:"disc",half:new V(.3,.3,.01),z:.01,bossRadius:.05,rim:.006}]};
  function at(x:number,y=0){
    const head={id:"gada",matrix:new Matrix4().makeTranslation(x,y,.025),shapes:[capsule("head",.01,0,0,0,0)]};
    const hit=measureProps(head,board,1)!;
    expect(hit.touching).toBe(true);
    return guardMaterial(hit);
  }
  it("distinguishes a wood strike, iron boss, diagonal stud and bronze rim",()=>{
    expect([at(.15),at(0),at(.074,.074),at(.297)]).toEqual(["smash","steel","steel","steel"]);
  });
  it("selects cut, blunt, armour and arrow responses",()=>{
    expect(["sword","hand-axe","kick","mace"].map(id=>bodyMaterial(id,false,false))).toEqual(["cut","cut","thud","thud"]);
    expect(bodyMaterial("bow",true,false)).toBe("arrow");
    expect(bodyMaterial("bow",true,true)).toBe("armour");
  });
  it("admits guard and body contacts separately, suppresses repeats, clears on reset",()=>{
    const d=new ImpactEffectDirector();
    expect(["guard","guard","body","body"].map(k=>d.claim("hero/3/0/"+k))).toEqual([true,false,true,false]);
    d.clear();expect(d.claim("hero/3/0/body")).toBe(true);
  });
  it("keeps audio with reduced motion without producing fragments on a windup",()=>{
    const scene=new Scene(),sound=vi.fn(),fx=new CombatEffects(scene,sound,true);
    fx.glint("hero",new V(),5);fx.update(15);expect(sound).not.toHaveBeenCalled();
    fx.impact("steel",new V(),new V(),1,20);fx.update(40);
    expect(sound).toHaveBeenCalledTimes(1);
    expect(scene.children.some(o=>o.visible)).toBe(false);
    fx.dispose();expect(scene.children).toHaveLength(0);
  });
  it("keeps every sample inside the mono 24 kHz bank",()=>{
    const wav=readFileSync("apps/web/src/feedback/foley.wav");
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(wav.readUInt16LE(22)).toBe(1);
    const bytes=wav.readUInt32LE(wav.indexOf("data")+4);
    let end=0;
    for(const [start,length] of Object.values(FOLEY)){
      expect(start).toBeGreaterThanOrEqual(end);
      end=start+length;expect(end*2).toBeLessThanOrEqual(bytes);
    }
  });
  it("emits a single ground contact even across a slow landing frame",()=>{
    const p=new ProjectileClashEffects(new Scene()),ground=vi.fn();
    p.onGround=ground;
    p.launchTrajectory("a",{kind:"ballistic",startTick:0,origin:{x:0,y:1,z:0},
      velocity:{x:8,y:-5,z:0},acceleration:{x:0,y:0,z:0}},0);
    p.flyOn("a",80,{center:new V(),ground:{height:()=>0},radius:10});
    p.update(120);expect(ground).not.toHaveBeenCalled();
    p.update(300);p.update(340);
    expect(ground).toHaveBeenCalledTimes(1);expect(ground.mock.calls[0]![0].y).toBe(0);
    p.dispose();
  });
});
describe("7b.5 posed motion",()=>{
  it.each(MELEE_PROP_IDS)("uses a nonzero scoring edge or head for %s",id=>{
    const prop=propFrame(createMeleePropMesh(id)),a=new V(),b=new V();
    expect(trailEdge(prop,trailStyle(id,false),a,b)).toBe(true);
    expect(a.distanceTo(b)).toBeGreaterThan(.01);
    expect(a.distanceTo(b)).toBeLessThan(.5);
  });
  it("subdivides a turn and leaves gaps for cancellations, hit changes, stalls and teleports",()=>{
    const prop=propFrame(createMeleePropMesh("sword")),trail=new WeaponTrail(new Scene());
    const sample=(time:number,key:string,x:number,angle=.6)=>{
      prop.matrix.makeRotationZ(angle).setPosition(x,0,0);
      trail.sample(key,prop,false,time);trail.update(time);
      return trail.mesh.geometry.drawRange.count;
    };
    sample(0,"one",0,0);
    const arc=sample(24,"one",0);
    expect(arc).toBeGreaterThan(6);
    trail.break();expect(sample(40,"one",.1)).toBe(arc);
    expect(sample(55,"two",.2)).toBe(arc);
    expect(sample(71,"two",4)).toBe(arc);
    expect(sample(130,"two",4.1)).toBe(arc);
    trail.update(300);expect(trail.mesh.visible).toBe(false);trail.dispose();
  });
});
