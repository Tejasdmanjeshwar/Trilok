import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import type {AnimationClipV1} from "../packages/character-core/src/animation";
import {cadenceAndStride,GAIT_SWITCH,LabLocomotion,LOCOMOTION_RATE,LOCOMOTION_SETTLE,LOCOMOTION_STRIDE,runShare,type LocomotionClip} from "../apps/web/src/actors/LabLocomotion";
import {LAB_CLIPS,LAB_LOCOMOTION_SETS} from "../apps/web/src/actors/SkinnedWarriorMotions";
import {clipForward,clipLateral} from "../apps/web/src/actors/LabRootMotion";

const clip=(id:string):AnimationClipV1=>JSON.parse(readFileSync(
  "assets/animations/library/"+LAB_CLIPS[id]!.file+".clip.json","utf8")) as AnimationClipV1;
const set=(walk=1,run=3):LocomotionClip[]=>(["forward","back","left","right"] as const).flatMap(direction=>[
  {id:direction+"-walk",direction,gait:"walk" as const,speed:walk,durationSeconds:1.2,leftContact:.25},
  {id:direction+"-run",direction,gait:"run" as const,speed:run,durationSeconds:.7,leftContact:.5}]);

/** C6.6 walking: the directional blend space. */
describe("C6.6 locomotion",()=>{
  it("each weapon's clips travel the way they are filed",()=>{
    for(const [family,sets] of Object.entries(LAB_LOCOMOTION_SETS))for(const dirs of sets)for(const [direction,ids] of Object.entries(dirs)){
      for(const id of [ids.walk,ids.run].filter(Boolean) as string[]){
        const c=clip(id),d=c.durationSeconds;
        const f=clipForward(c,d),l=clipLateral(c,d);
        const want={forward:[1,0],back:[-1,0],left:[0,1],right:[0,-1]}[direction]!;
        expect((f*want[0]!+l*want[1]!)/Math.hypot(f,l),family+"/"+id).toBeGreaterThan(.95);
        expect(LAB_CLIPS[id]!.durationSeconds).toBeCloseTo(d,3);
      }
    }
  });
  it("every Lab clip's file is in the actor's bundle (its glob)",()=>{
    const source=readFileSync("apps/web/src/actors/SkinnedWarrior.ts","utf8");
    const globs=[...source.matchAll(/"\.\.\/\.\.\/\.\.\/\.\.\/assets\/animations\/library\/([^"]+)\.clip\.json"/g)]
      .flatMap(m=>{const many=m[1]!.match(/^(.*)\{(.+)\}(.*)$/);return many?many[2]!.split(",").map(x=>many[1]!+x+many[3]!):[m[1]!];});
    expect(globs.length).toBeGreaterThan(5);
    for(const [id,c] of Object.entries(LAB_CLIPS)){
      const dir=c.file.slice(0,c.file.lastIndexOf("/")+1);
      expect(globs.includes(dir+"*")||globs.includes(c.file),id+" in "+dir).toBe(true);
    }
  });
  it("movement rework: on a diagonal the blended feet's vector sweep keeps pace with the body",()=>{
    const loco=new LabLocomotion(set(1.2,3));
    // 1 m/s at 45 deg between forward and left: two walks at half weight.
    const s=loco.step(1/60,Math.SQRT1_2,Math.SQRT1_2);
    expect(s.clips.map(c=>c.id).sort()).toEqual(["forward-walk","left-walk"]);
    // Their feet sweep the vector sum: |0.5*(1.2,0)+0.5*(0,1.2)| = 0.85 m/s
    // at rate 1, so the rate is 1/0.85 (the summed speeds, 1.2, gave 0.83:
    // the feet covered 71% of the body's travel).
    // (Movement rework: cadence times stride carries it, LOCOMOTION_STRIDE.)
    expect(s.rate*s.stride!).toBeCloseTo(1/(1.2*Math.SQRT1_2),4);
    let x=0,z=0;for(const c of s.clips){const a=c.id.startsWith("forward")?0:Math.PI/2;x+=c.weight*1.2*Math.cos(a)*s.rate*s.stride!;z+=c.weight*1.2*Math.sin(a)*s.rate*s.stride!;}
    expect(Math.hypot(x,z)).toBeCloseTo(1,4);
  });
  it("movement rework: walk or run, never half of each (a short switch at the geometric mean)",()=>{
    // Bow forward on the default body: walk 1.56, run 4.10 m/s; switch at 2.53.
    const at=Math.sqrt(1.56*4.1);
    expect(runShare(1.8,1.56,4.1)).toBe(0);
    expect(runShare(at-GAIT_SWITCH.bandMps/2-.01,1.56,4.1)).toBe(0);
    expect(runShare(at,1.56,4.1)).toBeCloseTo(.5,6);
    expect(runShare(at+GAIT_SWITCH.bandMps/2+.01,1.56,4.1)).toBe(1);
    // Linear across the range (before), 1.8 m/s was 9% run and 2.5 m/s 37%.
    const loco=new LabLocomotion(set(1,3));
    // (The switch waits for a foot contact and takes GAIT_SWITCH.blendSeconds:
    // held at a speed for a second, it has switched.)
    const hold=(v:number)=>{let s=loco.step(1/60,v,0);for(let i=0;i<60;i++)s=loco.step(1/60,v,0);return s;};
    expect(hold(1.5).clips.map(c=>c.id)).toEqual(["forward-walk"]);
    expect(hold(2.4).clips.map(c=>c.id)).toEqual(["forward-run"]);
    // Hysteresis: back a little under the switch, it keeps running.
    expect(hold(Math.sqrt(3)-.05).clips.map(c=>c.id)).toEqual(["forward-run"]);
  });
  it("movement rework: cadence and stride share a speed change, each within its limits",()=>{
    const a=cadenceAndStride(1.21);
    expect(a.rate).toBeCloseTo(1.1,6);expect(a.stride).toBeCloseTo(1.1,6);expect(a.amount).toBe(1);
    const b=cadenceAndStride(.64);
    expect(b.rate).toBeCloseTo(.8,6);expect(b.stride).toBeCloseTo(.8,6);
    // Past the stride's reach, cadence takes the rest.
    const c=cadenceAndStride(1.9,1);
    expect(c.stride).toBe(LOCOMOTION_STRIDE.stride.max);expect(c.rate*c.stride).toBeCloseTo(1.9,6);
  });
  it("matches the authored speed to the real one; walks for circling, runs for closing",()=>{
    const loco=new LabLocomotion(set());
    const walk=loco.step(1/60,.9,0);
    expect(walk.clips.map(c=>c.id)).toEqual(["forward-walk"]);
    // Movement rework: the speed is met by cadence and stride together
    // (LOCOMOTION_STRIDE), not cadence alone: 0.9x is ~0.95 rate x ~0.95 stride.
    expect(walk.rate*walk.stride!).toBeCloseTo(.9,6);
    expect(walk.rate).toBeGreaterThan(.9);expect(walk.stride!).toBeLessThan(1);
    expect(walk.amount).toBe(1);
    // (The switch to the run waits for a foot contact: see GAIT_SWITCH.)
    let run=loco.step(1/60,3,0);for(let i=0;i<60;i++)run=loco.step(1/60,3,0);
    expect(run.clips.map(c=>c.id)).toEqual(["forward-run"]);
    const mid=loco.step(1/60,2,0);
    expect(mid.authored*mid.rate*mid.stride!).toBeCloseTo(2,6);
  });
  it("blends the two directions either side; a diagonal is half and half",()=>{
    const loco=new LabLocomotion(set());
    const d=loco.step(1/60,.7,.7);
    const w=Object.fromEntries(d.clips.map(c=>[c.id,c.weight]));
    expect(w["forward-walk"]).toBeCloseTo(.5,6);
    expect(w["left-walk"]).toBeCloseTo(.5,6);
    // Owner (19 Dec): the direction is eased between frames now
    // (LOCOMOTION_DIRECTION, no clip swap in one frame), so each direction
    // is checked on a blend space that starts moving that way.
    const back=new LabLocomotion(set()).step(1/60,-.9,0);
    expect(back.clips.map(c=>c.id)).toEqual(["back-walk"]);
    const right=new LabLocomotion(set()).step(1/60,0,-1);
    expect(right.clips.map(c=>c.id)).toEqual(["right-walk"]);
  });
  it("keeps every clip on one phase, aligned on the left foot",()=>{
    const loco=new LabLocomotion(set());
    const a=loco.step(.3,.7,.7);
    const phase=(c:{id:string;seconds:number})=>{
      const x=set().find(s=>s.id===c.id)!;
      return ((c.seconds/x.durationSeconds-x.leftContact)%1+1)%1;
    };
    expect(phase(a.clips[0]!)).toBeCloseTo(phase(a.clips[1]!),6);
  });
  it("very slow: short, slow steps; slower still the step fades toward standing; stopped: none",()=>{
    const loco=new LabLocomotion(set());
    // Movement rework: 0.3 m/s on a 1 m/s walk is a short, slow step shown
    // whole (stride 0.6, rate 0.5), not the full step faded to the idle (a
    // shuffle).
    const slow=loco.step(1/60,.3,0);
    expect(slow.amount).toBe(1);
    expect(slow.stride!).toBeCloseTo(LOCOMOTION_STRIDE.stride.min,6);
    expect(slow.rate*slow.stride!).toBeCloseTo(.3,6);
    // Below the shortest, slowest step it fades.
    const slower=loco.step(1/60,.1,0);
    expect(slower.rate).toBe(LOCOMOTION_RATE.min);
    expect(slower.amount).toBeCloseTo(.1/(LOCOMOTION_RATE.min*LOCOMOTION_STRIDE.stride.min),6);
    // Stopped: the step in progress settles, then nothing.
    let t=0,s=loco.step(1/60,0,0);
    while(s.amount>0&&t<2){t+=1/60;s=loco.step(1/60,0,0);}
    expect(s.amount).toBe(0);
    // (At most half a cycle at the walk's rate limit: 0.5 x 1.2 s / 1.45.)
    expect(t).toBeLessThan(Math.max(LOCOMOTION_SETTLE.maxSeconds,.5*1.2/LOCOMOTION_RATE.max)+.03);
  });
  it("6d stage C: a stop finishes the step onto a foot contact while the walk eases out",()=>{
    const loco=new LabLocomotion(set());
    const phase=(c:{id:string;seconds:number})=>{
      const x=set().find(s=>s.id===c.id)!;
      return ((c.seconds/x.durationSeconds-x.leftContact)%1+1)%1;
    };
    // Walk 0.4 s (phase about a third of the way round), then stop.
    for(let i=0;i<24;i++)loco.step(1/60,1,0);
    const amounts:number[]=[];let last=0,s=loco.step(1/60,0,0);
    while(s.amount>0){expect(s.settling).toBe(true);amounts.push(s.amount);last=phase(s.clips[0]!);s=loco.step(1/60,0,0);}
    expect(amounts.length).toBeGreaterThan(3);
    for(let i=1;i<amounts.length;i++)expect(amounts[i]!).toBeLessThanOrEqual(amounts[i-1]!+1e-9);
    // It ended on the right foot's contact (half a cycle), within a frame.
    expect(Math.abs(last-.5)).toBeLessThan(.03);
    // Moving again mid-settle carries on walking.
    for(let i=0;i<24;i++)loco.step(1/60,1,0);
    loco.step(1/60,0,0);
    expect(loco.step(1/60,1,0).settling).toBe(false);
  });
  it("6d stage C: a run's cadence may quicken past a walk's limit",()=>{
    const loco=new LabLocomotion(set(1,2));
    // Movement rework: the stride takes its share first (to 1.3x), the
    // cadence the rest, up to the run's limit.
    const fast=loco.step(1/60,-4,0);
    expect(fast.rate).toBeGreaterThan(LOCOMOTION_RATE.max);
    expect(fast.rate*fast.stride!).toBeCloseTo(2,6);
    expect(loco.step(1/60,-5,0).rate).toBeCloseTo(LOCOMOTION_RATE.runMax,6);
  });
});
