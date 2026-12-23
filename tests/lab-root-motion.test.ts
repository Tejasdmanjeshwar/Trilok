import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import type {AnimationClipV1} from "../packages/character-core/src/animation";
import {Group} from "three";
import {CombatMovementController} from "../apps/web/src/movement/CombatMovementController";
import {walkDuringStrike,clipForward,LAB_FOLLOW_THROUGH_METERS,LAB_MAX_CLOSE_SPEED,LAB_MAX_TRAVEL_SCALE,
  LAB_ROOT_MOTIONS,planStrikeWarp,travelScale,MIN_CLOSE_SPEED,AVERAGE_CLOSE_SPEED} from "../apps/web/src/actors/LabRootMotion";
import {LAB_KICK_CLIPS,LAB_CLIPS,LAB_DEFAULT_TIMING,LAB_DEFENCE_STARTS,LAB_DODGE_PUSH_OFF,labMotionPool,labWarp,type LabFamily} from "../apps/web/src/actors/SkinnedWarriorMotions";

const clip=(id:string):AnimationClipV1=>JSON.parse(readFileSync(
  "assets/animations/library/"+LAB_CLIPS[id]!.file+".clip.json","utf8")) as AnimationClipV1;

/** C6.6 rework R3: clip root motion warped to the contact distance. */
describe("C6.6 R3 strike warp",()=>{
  it("runs the part the lunge can't cover, finishing as the swing starts",()=>{
    const p=planStrikeWarp({gapMeters:4,travelMeters:1,clipStartMs:900,fallbackApproachMs:1100});
    expect(p.scale).toBe(1);
    expect(p.approachMeters).toBeCloseTo(3,6);
    expect(p.approachMs).toBe(900);
    expect(p.capMeters).toBeCloseTo(1+LAB_FOLLOW_THROUGH_METERS,6);
  });
  it("shortens the lunge when already close, to nothing inside reach",()=>{
    const near=planStrikeWarp({gapMeters:.4,travelMeters:.8,clipStartMs:600,fallbackApproachMs:500});
    expect(near.approachMeters).toBe(0);
    expect(near.scale).toBeCloseTo(.5,6);
    expect(near.strikeTravelMeters).toBeCloseTo(.4,6);
    const inside=planStrikeWarp({gapMeters:-.3,travelMeters:.8,clipStartMs:600,fallbackApproachMs:500});
    expect(inside.scale).toBe(0);
  });
  it("stretches the lunge (at most 1.5x) when the run alone would skate",()=>{
    const p=planStrikeWarp({gapMeters:8,travelMeters:2,clipStartMs:500,fallbackApproachMs:1100});
    const speed=p.approachMeters/(p.approachMs/1000);
    expect(p.scale).toBeGreaterThan(1);
    expect(p.scale).toBeLessThanOrEqual(LAB_MAX_TRAVEL_SCALE);
    expect(p.approachMeters+p.strikeTravelMeters).toBeCloseTo(8,6);
    // Either the run is at the gait's limit or the lunge is at its limit.
    expect(speed<=LAB_MAX_CLOSE_SPEED+1e-6||p.scale===LAB_MAX_TRAVEL_SCALE).toBe(true);
  });
  it("in-place swings keep the old timed approach",()=>{
    const p=planStrikeWarp({gapMeters:2,travelMeters:.05,clipStartMs:0,fallbackApproachMs:800});
    expect(p.approachMeters).toBe(2);expect(p.approachMs).toBe(800);
  });
  it("every melee attack clip's strike is ahead of its start, and its travel is measured",()=>{
    const families:LabFamily[]=["one-hand","shield","two-hand"];
    const rows:string[]=[];
    for(const f of families)for(const m of LAB_ROOT_MOTIONS){
      for(const source of labMotionPool(f,m)){
        const ref=source.clips[0]!;
        const c=clip(ref.id);
        expect(c.rootTrajectory,ref.id).toBeTruthy();
        const strike=(ref.strikes??LAB_CLIPS[ref.id]!.strikes)[0];
        if(strike===undefined)continue;
        const travel=clipForward(c,strike)*travelScale(c,.977);
        // Clips never pull the attacker backward into its strike.
        expect(travel,ref.id).toBeGreaterThan(-.1);
        // The clip's windup fits the domain's impact without a big speed-up.
        const timing=LAB_DEFAULT_TIMING[m];
        const start=labWarp(source,timing)[0]!.ms;
        expect(start,ref.id).toBeGreaterThanOrEqual(0);
        rows.push(f+"/"+m+"/"+ref.id+" "+travel.toFixed(2)+"m start "+start.toFixed(0)+"ms");
      }
    }
    expect(rows.length).toBeGreaterThan(20);
  });
  it("leaps and lunges exist for long closes in each melee family",()=>{
    const longest=(f:LabFamily)=>Math.max(...[...LAB_ROOT_MOTIONS].flatMap(m=>labMotionPool(f,m).map(s=>{
      const ref=s.clips[0]!,c=clip(ref.id),strike=(ref.strikes??LAB_CLIPS[ref.id]!.strikes)[0];
      return strike===undefined?0:clipForward(c,strike)*travelScale(c,.977);
    })));
    expect(longest("two-hand")).toBeGreaterThan(1.5);
    // Sword (with or without a shield): a stepping lunge, the rest is run.
    expect(longest("shield")).toBeGreaterThan(1.2);
    expect(longest("one-hand")).toBeGreaterThan(1.2);
  });

});

/** C6.6 rework R4: defences show on the press. */
describe("C6.6 R4 defence clip starts",()=>{
  it("each starts at most a frame or two before its motion begins",()=>{
    for(const [id,start] of Object.entries(LAB_DEFENCE_STARTS)){
      const c=clip(id);
      const t=c.rootTrajectory!;
      // First of: the hips move 3 cm, or a joint turns 12°.
      const hips=t.timesSeconds.find((_,i)=>Math.hypot(...t.positionsMeters[i]!)>.03)??Infinity;
      const turn=(a:readonly number[],b:readonly number[])=>
        2*Math.acos(Math.min(1,Math.abs(a[0]!*b[0]!+a[1]!*b[1]!+a[2]!*b[2]!+a[3]!*b[3]!)));
      const rotations=c.tracks.filter(k=>k.channel==="rotation");
      const joints=rotations[0]!.timesSeconds.find((_,i)=>rotations.some(k=>
        turn(k.values[0]!,k.values[Math.min(i,k.values.length-1)]!)>12*Math.PI/180))??Infinity;
      const onset=Math.min(hips,joints);
      expect(Number.isFinite(onset),id).toBe(true);
      expect(start,id).toBeLessThan(onset);
      expect(onset-start,id).toBeLessThanOrEqual(.07);
    }
  });
  it("a defence's warp starts at its offset and plays the rest at its rate",()=>{
    const dodge=labMotionPool("one-hand","dodge").find(s=>s.clips[0]!.id==="dodge-back")!;
    const w=labWarp(dodge,LAB_DEFAULT_TIMING.dodge);
    expect(w[0]).toEqual({ms:0,s:LAB_DODGE_PUSH_OFF["dodge-back"]});
    expect(w[1]!.ms).toBeCloseTo((LAB_CLIPS["dodge-back"]!.durationSeconds-LAB_DODGE_PUSH_OFF["dodge-back"]!)*1000/1.6,3);
  });
  it("a long-wind-in dodge starts at its push-off: the hips rising out of the crouch, its travel begun",()=>{
    for(const [id,start] of Object.entries(LAB_DODGE_PUSH_OFF)){
      const t=clip(id).rootTrajectory!;
      const at=(s:number)=>t.positionsMeters[t.timesSeconds.findIndex(x=>x>=s-1e-6)]!;
      // The crouch's lowest point before the start, and the hips rising from it.
      const before=t.timesSeconds.map((x,i)=>({x,y:t.positionsMeters[i]![1]})).filter(p=>p.x<=start);
      const low=before.reduce((a,b)=>b.y<a.y?b:a);
      expect(start-low.x,id).toBeLessThanOrEqual(.1);
      expect(at(start+.1)[1]!,id).toBeGreaterThan(at(start)[1]!);
      // Its travel is under way: faster over the next 0.2 s than over the 0.2 s before.
      const z=(s:number)=>Math.abs(at(s)[2]!);
      expect(z(start+.2)-z(start),id).toBeGreaterThan(z(start)-z(start-.2));
    }
  });
});

describe("closing pace into a blow (owner, 16 Dec)", () => {
  it("never walks a short gap in over the whole windup", () => {
    // The owner's log: 0.61 m over 825 ms (0.7 m/s) as the swing played.
    for (const input of [
      {gapMeters:.7,travelMeters:.1,clipStartMs:109,fallbackApproachMs:825},
      {gapMeters:1.4,travelMeters:.8,clipStartMs:109,fallbackApproachMs:825},
      {gapMeters:1.2,travelMeters:.5,clipStartMs:900,fallbackApproachMs:1100},
    ]) {
      const p = planStrikeWarp(input);
      if (p.approachMeters > .3) expect(p.approachMeters / (p.approachMs / 1000)).toBeGreaterThanOrEqual(MIN_CLOSE_SPEED - 1e-6);
      expect(p.approachMeters / (p.approachMs / 1000)).toBeLessThanOrEqual(AVERAGE_CLOSE_SPEED + 1e-6);
    }
  });
});

describe("attack footwork during live movement",()=>{
  it.each([["axe-downward",.97,388],["axe-horizontal",1.35,279]] as const)(
    "%s still walks after the requested approach time", (id,distance,ms)=>{
      const m=new CombatMovementController("fixed",7);
      m.physicsBody=true;m.physicalTravel=true;
      const actor=new Group(),target=new Group();
      target.position.z=1+distance;
      m.register(actor);m.register(target);m.update(0);
      const duration=m.approach(actor,target,1,0,ms);
      expect(duration).toBeGreaterThan(ms+100);
      let covered=0;
      for(let t=16;t<duration;t+=16){
        m.update(t);
        const intent=m.locomotionIntent(actor,.016);
        if(t>ms&&intent.forward>.05){
          expect(walkDuringStrike("rapid_melee",id,!!intent.stepping)).toBe(true);
          covered++;
        }
      }
      expect(covered).toBeGreaterThan(5);
      for(let t=Math.ceil(duration);t<duration+1500;t+=16)m.update(t);
      expect(m.locomotionIntent(actor,.016).stepping).toBeFalsy();
      expect(walkDuringStrike("rapid_melee",id,false)).toBe(false);
    });
  it("keeps authored footwork on kicks, jumps, spins, lunges and unreviewed clips",()=>{
    for(const id of [...LAB_KICK_CLIPS,"greatsword-jump-attack","greatsword-high-spin-attack",
      "axe-360-low","axe-360-high","sword-shield-attack-1","sword-shield-attack-2",
      "sword-shield-attack-3","new-attack"]){
      expect(walkDuringStrike("melee",id,true),id).toBe(false);
    }
    expect(walkDuringStrike("dodge","axe-horizontal",true)).toBe(false);
  });
});
