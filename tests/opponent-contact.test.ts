import {describe,expect,it} from "vitest";
import {Group,Vector3 as V} from "three";
import {createMeleePropMesh,MELEE_PROP_IDS} from "../apps/web/src/studio/StudioMeleeProps";
import {propFrame} from "../apps/web/src/studio/PropCollisionShapes";
import {strikeContact,weaponParts} from "../apps/web/src/combat/WeaponSurfaces";
import {allowance,bodyCorrection,bodyGap,poseCorrection,obstruction,permitHit} from "../apps/web/src/combat/OpponentContact";
import {CombatMovementController} from "../apps/web/src/movement/CombatMovementController";

const sphere=(x:number,y:number,z=0,radius=.03)=>({center:[x,y,z] as const,radius,regionId:"left_arm"});
const sword=propFrame(createMeleePropMesh("sword"));
const strike=(x:number,y:number,tick=100)=>({prop:sword,body:[sphere(x,y)],tick});

describe("7b.3a opposing bodies and real striking surfaces",()=>{
  it("clears a crossing pair of limbs and respects height and arena limits",()=>{
    const axis=new V(1,0,0);
    const gap=bodyGap([sphere(0,1)],[sphere(-.02,1)],axis);
    expect(gap).toBeCloseTo(.092);
    expect(bodyGap([sphere(0,1)],[sphere(0,1.5)],axis)).toBe(0);
    const m=new CombatMovementController(),a=new Group(),b=new Group();
    m.bounds={center:new V(),radius:1};
    b.position.x=1;
    m.separatePoses(a,b,axis,gap,0);
    expect(a.position.x).toBeCloseTo(-gap);
    expect(b.position.x).toBe(1);
  });
  it("crossed arms never move the bodies; an arm in the other's chest does",()=>{
    const axis=new V(1,0,0),torso=(x:number)=>({center:[x,1,0] as const,radius:.15,regionId:"torso"});
    expect(bodyCorrection([sphere(0,1)],[sphere(-.02,1)],axis).gap).toBeCloseTo(0);
    expect(bodyCorrection([sphere(0,1)],[torso(.05)],axis).gap).toBeGreaterThan(.05);
  });
  it("clears overlapping intervals even when the second correction would re-enter the first",()=>{
    const axis=new V(1,0,0),a=[sphere(0,1)],b=[sphere(-.1,1),sphere(0,1)];
    expect(bodyGap(a,b,axis)).toBeCloseTo(.172);
    expect(bodyGap(a,b.reverse(),axis)).toBeCloseTo(.172);
    expect(poseCorrection(a,b,axis).gap).toBeCloseTo(.072);
  });
  it("keeps boards solid without giving a shield a cutting surface",()=>{
    for(const kind of ["disc","box"] as const){
      const prop={...sword,id:"shield",shapes:[{kind,half:new V(.2,.2,.02),z:0}]};
      const body=[sphere(0,.1,.04)];
      expect(obstruction(prop,body,undefined,0).excess).toBeCloseTo(.01);
      expect(strikeContact(undefined,{prop,body,tick:10},false)).toBeUndefined();
    }
  });
  it("allows a thrust through the taper only up to its depth budget",()=>{
    const frame=strike(0,.88),hit=strikeContact(undefined,frame,true)!;
    const permit=permitHit(hit,sword,"hit",10,"left_arm",100)!;
    const body=[sphere(0,.9,0,.09)];
    expect(obstruction(sword,body,permit,100).excess).toBe(0);
    expect(obstruction(sword,body,permit,220).excess).toBeGreaterThan(.03);
    expect(obstruction(sword,[sphere(0,.4)],permit,100).excess).toBeGreaterThan(0);
  });
  it.each(MELEE_PROP_IDS)("keeps the %s grip solid without damage",id=>{
    const prop=propFrame(createMeleePropMesh(id)),body=[sphere(0,-.04)];
    expect(obstruction(prop,body,undefined,0).excess).toBeGreaterThan(0);
    expect(strikeContact(undefined,{prop,body,tick:0},false)).toBeUndefined();
    expect(weaponParts(prop).some(p=>p.surface!=="solid")).toBe(true);
  });
  it.each(MELEE_PROP_IDS)("has a live %s striking surface for both attack intents",id=>{
    const prop=propFrame(createMeleePropMesh(id));
    const parts=weaponParts(prop);
    for(const thrust of [false,true]){
      const target=thrust&&parts.some(p=>p.surface==="tip")?"tip":
        parts.some(p=>p.surface==="edge")?"edge":"blunt";
      const faces=parts.filter(p=>p.surface===target);
      expect(faces.length).toBeGreaterThan(0);
      for(const {shape} of faces){
        const {x,y}=shape.a.clone().lerp(shape.b,.5);
        const hit=(z:number)=>strikeContact(undefined,{prop,body:[sphere(x,y,z,.01)],tick:10},thrust);
        expect(hit(shape.r+.009)?.surface).toBe(target);
        expect(hit(shape.r+.011)).toBeUndefined();
      }
      expect(strikeContact(undefined,{prop,body:[sphere(0,-.04)],tick:10},thrust)).toBeUndefined();
    }
  });
  it("keeps a sword thrust point-only",()=>{
    expect(strikeContact(undefined,strike(0,.4),true)).toBeUndefined();
  });
  it("requires the axe bit, the hammer face or the mace head",()=>{
    for(const [id,x,y,surface] of [["hand-axe",-.11,.25,"edge"],["war-hammer",-.13,.4,"blunt"],["mace",0,.33,"blunt"]] as const){
      const prop=propFrame(createMeleePropMesh(id));
      expect(strikeContact(undefined,{prop,body:[sphere(x,y)],tick:10},false)?.surface).toBe(surface);
    }
  });
  it("sweeps a moving limb across the edge, without connecting separate props or stale poses",()=>{
    const a=strike(-.2,.4),b=strike(.2,.4,120);
    const hit=strikeContact(a,b,false)!;
    expect(hit.surface).toBe("edge");
    expect(hit.tick).toBeGreaterThan(100);
    expect(hit.tick).toBeLessThan(120);
    expect(strikeContact(a,b,true)).toBeUndefined();
    expect(strikeContact(a,{...b,tick:200},false)).toBeUndefined();
    expect(strikeContact(a,{...b,prop:propFrame(createMeleePropMesh("sword"))},false)).toBeUndefined();
    const entry=obstruction(sword,b.body,undefined,120,{...a,now:100});
    expect(entry.target.x).toBeGreaterThan(.2);
  });
  it("only allows confirmed damaging sharp contact on the same weapon, region and surface",()=>{
    for(const thrust of [true,false]){
      const hit=strikeContact(undefined,strike(0,thrust?.85:.4),thrust)!;
      const permit=permitHit(hit,sword,"hit",2,"left_arm",110)!;
      expect(permit.surface).toBe(thrust?"tip":"edge");
      const depth=(at:number)=>allowance(permit,sword,hit.surface,"left_arm",at);
      expect(depth(110)).toBe(thrust?.06:.035);
      expect(depth(170)).toBeCloseTo(depth(110)/2);
      expect(depth(230)).toBe(0);
      expect(allowance(permit,sword,"solid","left_arm",110)).toBe(0);
      expect(allowance(permit,sword,hit.surface,"head",110)).toBe(0);
      expect(allowance(permit,propFrame(createMeleePropMesh("sword")),hit.surface,"left_arm",110)).toBe(0);
      expect(permitHit(hit,sword,"blocked",2,"left_arm",110)).toBeUndefined();
      expect(permitHit(hit,sword,"hit",0,"left_arm",110)).toBeUndefined();
      expect(permitHit({...hit,surface:"blunt"},sword,"hit",2,"left_arm",110)).toBeUndefined();
    }
  });
});

it("distinguishes hammer shaft clearance from a damaging face",()=>{
  const prop=propFrame(createMeleePropMesh("war-hammer"));
  const body=[sphere(.01,.2)];
  expect(obstruction(prop,body,undefined,0)).toMatchObject({kind:"haft",part:"solid",region:"left_arm"});
  expect(strikeContact(undefined,{prop,body,tick:0},false)).toBeUndefined();
  const face=[sphere(-.16,.4)];
  expect(obstruction(prop,face,undefined,0)).toMatchObject({kind:"head",part:"blunt"});
  expect(strikeContact(undefined,{prop,body:face,tick:0},false)?.contact).toBe(true);
});
