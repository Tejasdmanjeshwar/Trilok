import {shotPlan} from "../apps/web/src/combat/ShotTiming";
import {describe,expect,it} from "vitest";
import {aimBallisticAt,getLegalReactions,queueAttack,type ProjectileTrajectory} from "../packages/combat/src/index";
import {createPreviewEncounter,PREVIEW_CATALOG} from "../apps/web/src/combat/preview-encounter";
import {EncounterSession} from "../apps/web/src/combat/EncounterSession";
import {BOW_PACE,BOW_READINESS,bowPace,BowReadiness,HeldArrow} from "../apps/web/src/combat/BowReadiness";

describe("C6.6 Phase 5: a bow's readiness",()=>{
  const full=BOW_READINESS.nockMs+BOW_READINESS.drawMs;
  it("nocks and draws, then holds the draw only so long",()=>{
    const bow=new BowReadiness();
    expect(bow.state(0)).toBe("empty");
    expect(bow.readyInMs(0)).toBe(full);
    bow.ready(100);
    expect(bow.state(100+full-1)).toBe("drawing");
    expect(bow.readyInMs(100+full/2)).toBe(full/2);
    expect(bow.state(100+full)).toBe("drawn");
    // Readying again keeps its time.
    bow.ready(500);
    expect(bow.readyInMs(500)).toBe(100+full-500);
    // A held draw is eased after holdMs: its arrow stays nocked, so drawing
    // it again takes only the draw.
    const eased=100+full+BOW_READINESS.holdMs+1;
    expect(bow.state(eased)).toBe("nocked");
    expect(bow.readyInMs(eased)).toBe(BOW_READINESS.drawMs);
    bow.ready(eased);
    expect(bow.state(eased+BOW_READINESS.drawMs)).toBe("drawn");
  });
  it("an archer aiming its own shot holds its draw as long as it aims",()=>{
    const bow=new BowReadiness();
    bow.ready(0);
    for(let t=full;t<=full+3*BOW_READINESS.holdMs;t+=500)bow.holdAim(t);
    expect(bow.state(full+3*BOW_READINESS.holdMs+1)).toBe("drawn");
  });
  it("is empty once loosed",()=>{
    const bow=new BowReadiness();
    bow.ready(0);
    bow.loose();
    expect(bow.state(full)).toBe("empty");
  });
});

describe("C6.6 Phase 5: a countershot leaves when the bow is drawn",()=>{
  const gravity={x:0,y:-9.81,z:0};
  const A={x:10,y:1.5,z:0},B={x:0,y:1.5,z:0};
  const stillA:ProjectileTrajectory={kind:"ballistic",startTick:0,origin:A,velocity:{x:0,y:0,z:0},acceleration:{x:0,y:0,z:0}};
  const session=()=>{
    const s=new EncounterSession(PREVIEW_CATALOG,()=>{
      const base=createPreviewEncounter();
      return {...base,actors:{...base.actors,enemy:{...base.actors.enemy!,equippedId:"rakshasa_bow"}}};
    });
    s.state=queueAttack(s.state,{attackerId:"hero",defenderId:"enemy",moveId:"arrow",distanceAtStartMeters:10,startedTick:0,
      projectileGeometry:{incoming:aimBallisticAt(715,A,B,1150,gravity),defenderLaunchOrigin:B,attackerPosition:stillA}},PREVIEW_CATALOG);
    return s;
  };
  it("a drawn bow answers at the press",()=>{
    const s=session();
    const option=getLegalReactions(s.state,PREVIEW_CATALOG).find(o=>o.technique==="projectile_intercept")!;
    expect(s.captureDefense("projectile_intercept",option.targetTick,"enemy",0).accepted).toBe(true);
  });
  it("an empty bow caught by the arrow is not ready in time",()=>{
    const s=session();
    const option=getLegalReactions(s.state,PREVIEW_CATALOG).find(o=>o.technique==="projectile_intercept")!;
    const r=s.captureDefense("projectile_intercept",option.targetTick,"enemy",BOW_READINESS.nockMs+BOW_READINESS.drawMs);
    expect(r).toEqual({accepted:false,reason:"not_ready"});
  });
});

describe("owner (16 Dec): a hold cut short lets the draw down", () => {
  it("eases a drawn bow to nocked (no held draw), and a later draw takes only the draw time", () => {
    const b = new BowReadiness();
    b.ready(0);
    const full = b.config.nockMs + b.config.drawMs;
    expect(b.state(full + 10)).toBe("drawn");
    b.ease();
    expect(b.state(full + 20)).toBe("nocked");
    expect(b.readyInMs(full + 20)).toBe(b.config.drawMs);
    // An empty bow stays empty.
    const e = new BowReadiness(); e.ease(); expect(e.state(0)).toBe("empty");
  });
});

it("keeps the original release timing and draw share when a dodge delays firing",()=>{
  const shot=new HeldArrow("arrow",100,1000);
  const bow=new BowReadiness();
  bow.ready(100);
  shot.release(550);
  bow.holdAim(1100);
  shot.release(1200);
  expect(shot.releasedAt).toBe(550);
  expect(shot.share).toBe(.5);
  expect(bow.state(1200)).toBe("drawn");
  bow.loose();
  expect(bow.state(1200)).toBe("empty");
});

describe("owner (24 Dec): an archer nocks and draws at its own pace", () => {
  it("skill quickens it; a tired body and a hurt arm slow it", () => {
    expect(bowPace(1, .9, 0, 0)).toBeGreaterThan(bowPace(1, .7, 0, 0));
    expect(bowPace(1, 0, 0, 0)).toBeCloseTo(BOW_PACE.unskilled);
    expect(bowPace(1, .7, 1, 0)).toBeLessThan(bowPace(1, .7, .4, 0));
    expect(bowPace(1, .7, 0, 1)).toBeCloseTo(bowPace(1, .7, 0, 0) * (1 - BOW_PACE.hurtArm));
    expect(bowPace(.76, 0, 1, 1)).toBe(BOW_PACE.min);
  });
  it("the pace is the nock's as well as the draw's, and a broken draw starts again", () => {
    const b = new BowReadiness(), full = b.config.nockMs + b.config.drawMs;
    expect(b.readyInMs(0, .5)).toBe(full * 2);
    b.ready(0, .5);
    expect(b.state(full * 2 - 1)).toBe("drawing");
    b.ease();
    expect(b.readyInMs(full, .5)).toBe(b.config.drawMs * 2);
    b.loose();
    expect(b.readyInMs(full, .5)).toBe(full * 2);
  });
  it("an ordinary archer draws in about 0.7 s, a spent and hurt one in little over 1 s", () => {
    const b = new BowReadiness();
    expect(b.readyInMs(0, bowPace(1, .5, 0, 0))).toBeLessThan(720);
    expect(b.readyInMs(0, bowPace(1, .9, 0, 0))).toBeLessThan(b.readyInMs(0, bowPace(1, .4, 0, 0)));
    expect(b.readyInMs(0, bowPace(.85, .3, 1, 1))).toBeLessThan(1100);
  });
  it("knows how long its draw has shown, and when its arrow is on the string", () => {
    const b = new BowReadiness();
    expect(b.shownMs(0)).toBe(0);
    b.ready(100);
    expect(b.nockInMs(200)).toBe(b.config.nockMs - 100);
    expect(b.nockInMs(100 + b.config.nockMs)).toBe(0);
    expect(b.shownMs(1100)).toBe(1000);
    b.ease();
    expect(b.shownMs(1200)).toBe(0);
    b.ready(1300);
    expect(b.nockInMs(1300)).toBe(0);
  });
  it("a tap is a shot at once: its arrow leaves the moment it is on the string",()=>{
    const plan=(nockInMs:number)=>shotPlan({authoredImpactMs:1150,authoredReleaseMs:640,readyInMs:700,releaseLeadMs:34,distanceMeters:6,letGo:true,nockInMs});
    expect(plan(0).releaseMs).toBe(34);
    expect(plan(300).releaseMs).toBe(334);
    expect(plan(300).impactMs-plan(0).impactMs).toBe(300);
  });
});
