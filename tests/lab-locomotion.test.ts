import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import type {AnimationClipV1} from "../packages/character-core/src/animation";
import {LabLocomotion,LOCOMOTION_RATE,type LocomotionClip} from "../apps/web/src/actors/LabLocomotion";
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
    const globs=[...source.matchAll(/"\.\.\/\.\.\/\.\.\/\.\.\/assets\/animations\/library\/([^"*]+)\*\.clip\.json"/g)].map(m=>m[1]!);
    expect(globs.length).toBeGreaterThan(5);
    for(const [id,c] of Object.entries(LAB_CLIPS)){
      const dir=c.file.slice(0,c.file.lastIndexOf("/")+1);
      expect(globs.includes(dir),id+" in "+dir).toBe(true);
    }
  });
  it("matches the authored speed to the real one; walks for circling, runs for closing",()=>{
    const loco=new LabLocomotion(set());
    const walk=loco.step(1/60,.9,0);
    expect(walk.clips.map(c=>c.id)).toEqual(["forward-walk"]);
    expect(walk.rate).toBeCloseTo(.9,6);
    expect(walk.amount).toBe(1);
    const run=loco.step(1/60,3,0);
    expect(run.clips.map(c=>c.id)).toEqual(["forward-run"]);
    const mid=loco.step(1/60,2,0);
    expect(mid.authored*mid.rate).toBeCloseTo(2,6);
  });
  it("blends the two directions either side; a diagonal is half and half",()=>{
    const loco=new LabLocomotion(set());
    const d=loco.step(1/60,.7,.7);
    const w=Object.fromEntries(d.clips.map(c=>[c.id,c.weight]));
    expect(w["forward-walk"]).toBeCloseTo(.5,6);
    expect(w["left-walk"]).toBeCloseTo(.5,6);
    const back=loco.step(1/60,-.9,0);
    expect(back.clips.map(c=>c.id)).toEqual(["back-walk"]);
    const right=loco.step(1/60,0,-1);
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
  it("very slow: the slowest rate, and the step fades toward standing; stopped: none",()=>{
    const loco=new LabLocomotion(set());
    const slow=loco.step(1/60,.3,0);
    expect(slow.rate).toBe(LOCOMOTION_RATE.min);
    expect(slow.amount).toBeCloseTo(.3/LOCOMOTION_RATE.min,6);
    expect(loco.step(1/60,0,0).amount).toBe(0);
  });
});
