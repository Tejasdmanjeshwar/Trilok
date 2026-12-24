import {describe,expect,it} from "vitest";
import {Matrix4,Vector3} from "three";
import {getLegalReactions,queueAttack,resolveCounter,resolveReaction,takeCounterWindow,
  type ProjectileTrajectory} from "../packages/combat/src/index";
import {createPreviewEncounter,PREVIEW_CATALOG as C} from "../apps/web/src/combat/preview-encounter";
import {ArrowGuard,CounterSweep,DodgeThreat,KickFrame} from "../apps/web/src/combat/ReactionContact";
import {createMeleePropMesh} from "../apps/web/src/studio/StudioMeleeProps";
import {propFrame,sweepProps} from "../apps/web/src/studio/PropCollisionShapes";

const sword=propFrame(createMeleePropMesh("sword"));
const body=(x:number,y=.4)=>[{regionId:"left_arm",center:[x,y,0] as const,radius:.04}];
function incoming(arrow=false){
  const s=createPreviewEncounter();
  return queueAttack({...s,actors:{...s.actors,hero:{...s.actors.hero!,equippedId:arrow?"bow":"sword"},
    enemy:{...s.actors.enemy!,equippedId:"rakshasa_sword"}}},
    {attackerId:"hero",defenderId:"enemy",moveId:arrow?"arrow":"slash",distanceAtStartMeters:1.6,startedTick:0},C);
}
function defend(arrow=false){
  const s=incoming(arrow);
  const option=getLegalReactions(s,C).find(o=>o.technique==="weapon_deflect")!;
  return {s,input:{defenderId:"enemy",defenseMoveId:option.moveId,reactionTick:option.targetTick,
    resolvedTick:s.pending!.impactTick,distanceAtImpactMeters:1.6,actualRegionId:null,contact:false}};
}
describe("real-time defense and retaliation",()=>{
  it("keeps a confirmed perfect parry when its independent riposte falls short",()=>{
    const {s,input}=defend();
    const r=resolveReaction(s,{...input,meleeContest:"deflected"},C);
    expect(r.outcome).toMatchObject({grade:"perfect",damage:0,result:"countered"});
    expect(r.outcome.breakdown.actualRegionId).toBeNull();
    const counter=r.state.pendingCounter!,check=new CounterSweep(counter);
    check.sample(counter.impactTick-100,sword,body(0));
    check.sample(counter.impactTick,sword,body(0,-.05));
    check.sample(counter.impactTick+20,null,body(0));
    check.sample(counter.impactTick+61,sword,body(0));
    expect(check.hit).toBeUndefined();
    const miss=resolveCounter(r.state,check.deadline+1,C,{actualRegionId:null});
    expect(miss.outcome.damage).toBe(0);
    expect(miss.outcome.breakdown.reasons).toContain("spatial_miss");
    expect(miss.state.actors.hero!.hp).toBe(s.actors.hero!.hp);
    expect(miss.state.pendingCounter).toBeNull();
  });
  it("resolves an opening against the first swept limb, including a late crossing",()=>{
    const {s,input}=defend();
    const r=resolveReaction(s,{...input,defenseMoveId:null,reactionTick:null},C);
    const w=r.state.counterWindow!;
    const state=takeCounterWindow(r.state,C,"enemy",w.opensTick+100,1.6);
    const check=new CounterSweep(state.pendingCounter!),t=check.counter.impactTick;
    check.sample(t,sword,body(-.2));
    check.sample(t+20,sword,body(.2));
    expect(check.hit?.surface).toBe("edge");
    const landed=resolveCounter(state,t+20,C,{actualRegionId:check.hit!.regionId});
    expect(landed.outcome.breakdown.actualRegionId).toBe("left_arm");
    expect(landed.outcome.damage).toBeGreaterThan(0);
    expect(resolveCounter(state,t+20,C,{actualRegionId:null}).outcome.damage).toBe(0);
  });
  it("does not invent body contact for a successful block",()=>{
    const {s,input}=defend();
    const r=resolveReaction(s,{...input,meleeContest:"blocked"},C);
    expect(r.outcome).toMatchObject({grade:"partial",damage:0,counter:null,result:"countered"});
    expect(r.outcome.breakdown.actualRegionId).toBeNull();
  });
  it("requires a threat at the pre-dodge pose and clearance at the actual pose",()=>{
    const s=incoming(),option=getLegalReactions(s,C).find(o=>o.technique==="dodge")!;
    const resolve=(dodgeThreat:boolean,contact=false)=>resolveReaction(s,{defenderId:"enemy",
      defenseMoveId:option.moveId,reactionTick:option.targetTick,resolvedTick:s.pending!.impactTick,
      distanceAtImpactMeters:1.6,dodgeThreat,contact,actualRegionId:contact?"torso":null},C);
    const wide=new DodgeThreat(body(.6)),threat=new DodgeThreat(body(0));
    for(const check of [wide,threat])check.sample({tick:10,prop:sword,body:body(.4)},false);
    const miss=resolve(wide.threatened);
    expect(miss.outcome).toMatchObject({grade:"miss",result:"missed",damage:0,energyRefunded:0});
    expect(miss.state.counterWindow).toBeNull();
    expect(resolve(threat.threatened).outcome).toMatchObject({grade:"perfect",result:"countered"});
    const graze=resolve(true,true);
    expect(graze.outcome).toMatchObject({grade:"partial",counter:null,energyRefunded:0,result:"hit"});
    expect(graze.outcome.damage).toBeGreaterThan(0);
  });
  it("requires the arrow to cross a guard before it reaches the body",()=>{
    const path:ProjectileTrajectory={kind:"ballistic",origin:{x:0,y:.4,z:-.3},startTick:0,
      velocity:{x:0,y:0,z:30},acceleration:{x:0,y:0,z:0}};
    const guard=new ArrowGuard();
    guard.sample(path,sword,0,0);
    guard.sample(path,sword,20,0);
    expect(guard.before(5)).toBe(false);
    expect(guard.before(15)).toBe(true);
    const {s,input}=defend(true);
    const resolve=(arrowGuard:boolean)=>resolveReaction(s,{...input,arrowGuard,contact:true,actualRegionId:"torso"},C);
    expect(resolve(false).outcome.damage).toBeGreaterThan(0);
    expect(resolve(false).outcome.grade).toBe("miss");
    expect(resolve(true).outcome.damage).toBe(0);
  });
  it("an arrow that meets a carried shield is blocked, with a defence or without",()=>{
    const {s,input}=defend(true);
    const hit={contact:true,actualRegionId:"torso" as string|null};
    const none={defenderId:input.defenderId,defenseMoveId:null,reactionTick:null,resolvedTick:input.resolvedTick,distanceAtImpactMeters:input.distanceAtImpactMeters};
    expect(resolveReaction(s,{...none,...hit},C).outcome.damage).toBeGreaterThan(0);
    const r=resolveReaction(s,{...none,contact:true,actualRegionId:null,shieldStop:true},C);
    expect(r.outcome).toMatchObject({damage:0,result:"countered",technique:null,counter:null});
    expect(r.outcome.breakdown.reasons).toContain("shield_stop");
    // A parry made too late does not open the shield.
    expect(resolveReaction(s,{...input,arrowGuard:false,...hit,shieldStop:true},C).outcome.damage).toBe(0);
  });
  it("checks the kicking foot against the board",()=>{
    const kick=new KickFrame();
    const foot=(z:number)=>kick.frame({base:new Vector3(0,0,z),tip:new Vector3(.12,0,z)});
    const board={id:"shield",matrix:new Matrix4(),shapes:[{kind:"disc" as const,half:new Vector3(.3,.3,.02),z:0}]};
    expect(sweepProps(foot(-.2),board,foot(.2),board,0,16,true)?.touching).toBe(true);
    expect(sweepProps(foot(-.2),board,foot(-.15),board,0,16,true)).toBeNull();
  });
});
