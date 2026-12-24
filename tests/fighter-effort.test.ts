import {describe,expect,it} from "vitest";
import {FighterEffort,swingTimes,type Capability} from "../apps/web/src/combat/FighterEffort";
import {LAB_CLIPS,labWarp,sampleWarp} from "../apps/web/src/actors/SkinnedWarriorMotions";
import {BowReadiness} from "../apps/web/src/combat/BowReadiness";
import {drawnFlight,arrowReleaseMs} from "../apps/web/src/combat/ArrowFlight";
import {shotPlan} from "../apps/web/src/combat/ShotTiming";
import {presentationForAttack,retimePresentation} from "../apps/web/src/combat/attack-presentation";
import {PREVIEW_CATALOG} from "../apps/web/src/combat/preview-encounter";
import {EncounterSession} from "../apps/web/src/combat/EncounterSession";
import {swingDrive} from "../apps/web/src/combat/WeaponContest";
import {strikeContact,strikingParts,SwingMeter} from "../apps/web/src/combat/WeaponSurfaces";
import {Vector3} from "three";
import {createMeleePropMesh} from "../apps/web/src/studio/StudioMeleeProps";
import {propFrame} from "../apps/web/src/studio/PropCollisionShapes";

const fighter:Capability={weapon:"sword",gripSpanM:0,muscle:.65,weight:.5,heightM:1.78,
  health:1,stamina:.8,fatigue:0,balance:1,mobility:1,condition:1,specialist:true,
  aggression:.7,composure:.8,insight:.7,reflex:.8,guardUp:false,threatened:true};

describe("fighter effort",()=>{
  it("uses the same physical and mental inputs regardless of identity",()=>{
    const plan=(diff:Partial<Capability>)=>new FighterEffort().plan({...fighter,...diff},"slash",100);
    const normal=plan({});
    expect(plan({...fighter})).toEqual(normal);
    for(const change of [{muscle:.2},{condition:.4},{fatigue:1,stamina:0},{health:.3},
      {mobility:.7},{balance:.7},{specialist:false},{reflex:.3,insight:.3,composure:.3}]){
      expect(plan(change).rate).toBeLessThan(normal.rate);
    }
    const axe=plan({weapon:"battle-axe",gripSpanM:.1});
    expect(axe.inertia).toBeGreaterThan(normal.inertia);
    expect(plan({weapon:"gada",gripSpanM:.1}).redirect).toBeLessThan(axe.redirect);
    expect(axe.redirect).toBeGreaterThan(plan({weapon:"battle-axe"}).redirect);
    expect(axe.rate).toBeGreaterThan(plan({weapon:"battle-axe"}).rate);
    expect(plan({heightM:2}).inertia).toBeGreaterThan(normal.inertia);
  });
  it("distinguishes commitment, braking, counters and unarmed leg motion",()=>{
    const state=new FighterEffort();
    const heavy=state.plan(fighter,"heavy_strike",0),quick=state.plan(fighter,"rapid",0);
    expect(heavy.acceleration).toBeGreaterThan(quick.acceleration);
    expect(heavy.recovery).toBeGreaterThan(quick.recovery);
    expect(heavy.redirect).toBeLessThan(state.plan(fighter,"feint",0).redirect);
    expect(state.plan(fighter,"counter",0).recovery).toBeLessThan(heavy.recovery);
    expect(state.plan(fighter,"kick",0)).toEqual(state.plan({...fighter,weapon:"gada",condition:0,gripSpanM:.1},"kick",0));
  });
  it("reserves effort for guard and applies arm pain only to arm actions",()=>{
    const state=new FighterEffort(),normal=state.plan(fighter,"slash",0);
    const defensive=state.plan({...fighter,guardUp:true},"slash",0);
    expect(defensive.recovery).toBeLessThan(normal.recovery);
    expect(defensive.rate).toBeLessThan(normal.rate);
    const torso=new FighterEffort();
    torso.hurt(0,.2,"torso");
    state.hurt(0,.2,"left_arm");
    expect(state.plan(fighter,"slash",100).rate).toBeLessThan(torso.plan(fighter,"slash",100).rate);
    expect(state.plan(fighter,"kick",100)).toEqual(torso.plan(fighter,"kick",100));
    expect(state.plan(fighter,"slash",5000)).toEqual(normal);
  });
  it("requires coinciding stress, capacity, danger, temperament and commitment",()=>{
    const state=new FighterEffort(),hurt={...fighter,health:.18,stamina:.35,fatigue:.55};
    const attempt=(diff:Partial<Capability>={},now=500)=>state.plan({...hurt,...diff},"heavy_strike",now);
    const ordinary=attempt();
    expect(ordinary.surge).toBe(false);
    state.hurt(0,.3);
    for(const change of [{health:1},{health:0},{balance:.6},{threatened:false},{mobility:.5},
      {aggression:.1,reflex:.1,composure:.1},{stamina:.02}]){
      expect(attempt(change).surge).toBe(false);
    }
    expect(state.plan(hurt,"feint",500).surge).toBe(false);
    expect(attempt({},6000).surge).toBe(false);
    const burst=attempt();
    expect(burst.surge).toBe(true);
    expect(burst.rate).toBeGreaterThan(ordinary.rate);
    expect(burst.recovery).toBeGreaterThan(ordinary.recovery);
    expect(attempt()).toEqual(burst);
    state.commit(burst,500);
    state.hurt(900,.2);
    expect(attempt({},1000).surge).toBe(false);
    expect(attempt({},1000).rate).toBeLessThan(ordinary.rate);
    expect(attempt({},32000).surge).toBe(false);
    state.hurt(32000,.3);
    expect(attempt({},32500).surge).toBe(true);
  });
  it.each([.8,1.12])("scales the actual swing at x%s and preserves closure and contact",rate=>{
    const id="sword-shield-slash-1",strikes=LAB_CLIPS[id]!.strikes;
    const t=strikes[0]!,run=250,raw=run+t*1000;
    const wanted=swingTimes([raw,raw+400],run,rate);
    expect(wanted[1]!-wanted[0]!).toBeCloseTo(400/rate,-1);
    const session=new EncounterSession();
    session.equip("hero","sword");
    session.attack("hero","enemy","slash",1.5,100,null,undefined,wanted.slice(0,1));
    const impact=session.state.pending!.impactTick-100;
    const plan=presentationForAttack(PREVIEW_CATALOG.attacks.slash!);
    const timed=retimePresentation(plan,[impact],1.2).sequence;
    expect(timed.cues.find(c=>c.type==="melee_impact")!.atMs).toBe(impact);
    expect(timed.durationMs-impact).toBe(Math.round((plan.sequence.durationMs-1450)*1.2));
    const warp=labWarp({clips:[{id,strikes}]},{durationMs:timed.durationMs,impactsMs:[impact],swingRate:rate,recoveryScale:1.2});
    expect(Math.abs(warp[0]!.ms-run)).toBeLessThan(1);
    expect(sampleWarp(warp,impact)).toBeCloseTo(t);
    expect(sampleWarp(warp,impact-100)).toBeCloseTo(t-.1*rate,4);
    expect(sampleWarp(warp,impact+120)).toBeCloseTo(t+.1,4);
  });
  it.each([false,true])("charges committed recovery once after a hit or miss (%s)",contact=>{
    const duel=new EncounterSession();
    duel.equip("hero","sword");
    duel.attack("hero","enemy","slash",1.5,100,null,undefined,[800],undefined,undefined,1.4);
    const tick=duel.state.pending!.impactTick;
    const resolved=duel.resolveIfReady(tick,1.5,undefined,{contact,actualRegionId:contact?"torso":null})!;
    expect(resolved.outcome.damage>0).toBe(contact);
    expect(resolved.state.actors.hero!.readyAtTick).toBe(tick+Math.round(duel.state.rules.continuous!.recoveryTicks!*1.4));
  });
  it("measures contact velocity and acceleration without crossing equipment changes",()=>{
    const axe=propFrame(createMeleePropMesh("battle-axe"));
    const frame=(tick:number,z:number)=>({tick,prop:{...axe,matrix:axe.matrix.clone().setPosition(0,0,z)},
      body:[{regionId:"torso",center:[-.17,.37,0] as const,radius:.03}]});
    const a=frame(0,-.3),b=frame(20,-.2),c=frame(40,0);
    const motion=strikeContact(b,c,false,undefined,a)!.motion!;
    expect(motion.velocity.z).toBeCloseTo(10);
    expect(motion.acceleration!.z).toBeCloseTo(250);
    expect(motion.angularSpeed).toBe(0);
    expect(motion.gripRelativeMps).toBeCloseTo(0);
    expect(strikeContact(b,c,false,undefined,{...a,prop:propFrame(createMeleePropMesh("mace"))})!.motion!.acceleration).toBeNull();
    expect(strikeContact(a,frame(100,0),false)!.motion).toBeUndefined();
  });
  it("recovers slower from heavier weapons",()=>{
    const recovery=(weapon:Capability["weapon"])=>new FighterEffort().plan({...fighter,weapon},"slash",0).recovery;
    expect(recovery("hand-axe")).toBeLessThan(recovery("greatsword"));
    expect(recovery("greatsword")).toBeLessThan(recovery("gada"));
    expect(recovery("gada")/recovery("hand-axe")).toBeGreaterThan(1.15);
  });
  it("separates the blow's closing speed from the target's own movement",()=>{
    const mace=propFrame(createMeleePropMesh("mace"));
    const head=strikingParts(mace,false)[0]!.shape;
    const frame=(tick:number,z:number,body:number)=>({tick,prop:{...mace,matrix:mace.matrix.clone().setPosition(0,0,z)},
      body:[{regionId:"torso",center:[head.a.x,head.a.y,body] as const,radius:.1}]});
    const away=strikeContact(frame(0,-.25,.05),frame(20,-.05,.09),false)!.motion!;
    expect(away.velocity.z).toBeCloseTo(10);
    expect(away.closing.z).toBeCloseTo(8);
    expect(away.normal.z).toBeGreaterThan(.99);
  });
  it("compares measured force: fatigue, retreat, glance and either side alike",()=>{
    const mace=propFrame(createMeleePropMesh("mace")),head=strikingParts(mace,false)[0]!.shape;
    // A 10 m/s clip performed at `rate`, by a fighter facing `side`.
    const drive=(rate:number,retreat=0,offset=0,side=1)=>{
      const frame=(tick:number,z:number,body:number)=>({tick,prop:{...mace,matrix:mace.matrix.clone().setPosition(0,0,z*side)},
        body:[{regionId:"torso",center:[head.a.x,head.a.y+offset,body*side] as const,radius:.1}]});
      const m=strikeContact(frame(0,-.05-.2*rate,.05),frame(20,-.05,.05+retreat*.02),false)!.motion!;
      return swingDrive(m.closing,m.normal,10);
    };
    expect(drive(1)).toBeCloseTo(1,1);
    expect(drive(.8)).toBeLessThan(drive(1));
    expect(drive(1,2)).toBeLessThan(drive(1));
    expect(drive(1,0,.12)).toBeLessThan(drive(1));
    expect(drive(1.1,1,0,-1)).toBeCloseTo(drive(1.1,1,0,1));
  });
  it("hears and trails the swing, never the run or a teleport",()=>{
    const prop=propFrame(createMeleePropMesh("sword"));
    const at=(z:number,angle=0)=>({...prop,matrix:prop.matrix.clone().makeRotationX(angle).setPosition(0,0,z)});
    const meter=new SwingMeter(),root=(z:number)=>new Vector3(0,0,z);
    expect(meter.sample(at(0),root(0),false,0)).toBe(0);
    expect(meter.sample(at(.1),root(.1),false,16)).toBeCloseTo(0);
    const swung=meter.sample(at(.2,.3),root(.2),false,32);
    expect(swung).toBeGreaterThan(8);
    expect(meter.heardAt("a",swung,8)).toBe(true);
    expect(meter.heardAt("a",swung,8)).toBe(false);
    expect(meter.heardAt("b",3,8)).toBe(false);
    expect(meter.sample(at(3),root(3),false,48)).toBe(0);
    expect(meter.sample(at(3,.4),root(3),false,300)).toBe(0);
  });
  it("holds the nock duration fixed and shares draw speed with the flight plan",()=>{
    const bow=new BowReadiness(),state=new FighterEffort();
    const rate=state.plan(fighter,"draw",0).rate;
    bow.ready(0,rate);
    expect(bow.readyInMs(0)).toBe(bow.config.nockMs+Math.round(bow.config.drawMs/rate));
    expect(state.plan({...fighter,fatigue:1},"draw",0).rate).toBeLessThan(rate);
    const land=(share:number)=>{
      const flight=drawnFlight(rate,share);
      const plan=shotPlan({authoredImpactMs:1150,authoredReleaseMs:715,readyInMs:0,releaseLeadMs:34,distanceMeters:9},flight);
      expect(arrowReleaseMs(9,plan.impactMs,{...flight,earliestReleaseMs:plan.releaseMs})).toBeCloseTo(plan.releaseMs,0);
      return plan.impactMs;
    };
    expect(land(.35)).toBeGreaterThan(land(1));
  });
});
