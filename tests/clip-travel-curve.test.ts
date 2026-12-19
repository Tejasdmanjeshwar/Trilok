import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import type {AnimationClipV1} from "../packages/character-core/src/animation";
import {clipTravelCurve} from "../apps/web/src/actors/LabRootMotion";
import {LAB_CLIPS,LAB_DODGE_PUSH_OFF,LAB_SHORT_DODGES} from "../apps/web/src/actors/SkinnedWarriorMotions";

const load=(id:string)=>JSON.parse(readFileSync(`assets/animations/library/${LAB_CLIPS[id]!.file}.clip.json`,"utf8")) as AnimationClipV1;

describe("physics stage 1: a travelling clip's own curve",()=>{
  it("the stepping reaction: 1.1 m back, carried only while its feet travel",()=>{
    const clip=load("hit-receiving-an-uppercut");
    const c=clipTravelCurve(clip,0,1,1)!;
    expect(c.meters).toBeGreaterThan(1.05);expect(c.meters).toBeLessThan(1.3);
    // The clip lasts 1.67 s; its travel is done well before (its recovery plays in place).
    expect(c.ms).toBeLessThan(clip.durationSeconds*1000*.85);
    expect(c.ms).toBeGreaterThan(700);
  });
  it("a quick strafe is off the mark fast (a real step, not an eased slide)",()=>{
    const c=clipTravelCurve(load("sword-shield-strafe-4"),0,1,1)!;
    expect(c.meters).toBeGreaterThan(1.8);
    // A third of the way in time, well over a quarter of the way in ground.
    expect(c.profile(1/3)).toBeGreaterThan(.25);
  });
  it("never backs up, starts at 0 and ends at 1",()=>{
    for(const [id,start,rate] of [["hit-receiving-an-uppercut",0,1],["sword-shield-strafe-3",0,1],
      ["dodge-back",LAB_DODGE_PUSH_OFF["dodge-back"]!,1.6],["greatsword-strafe-4",0,1]] as const){
      const c=clipTravelCurve(load(id),start,rate,1)!;
      expect(c.profile(0),id).toBeCloseTo(0,6);expect(c.profile(1),id).toBeCloseTo(1,6);
      let last=0;
      for(let i=1;i<=100;i++){const v=c.profile(i/100);expect(v,id).toBeGreaterThanOrEqual(last-1e-9);last=v;}
    }
  });
  it("the hop back from its push-off covers a third of a metre in the 180 ms before the blade",()=>{
    // (From its first motion, 0.17 s, it covered 0.16 m.)
    const c=clipTravelCurve(load("dodge-back"),LAB_DODGE_PUSH_OFF["dodge-back"]!,1.6,1)!;
    expect(c.profile(180/c.ms)*c.meters).toBeGreaterThan(.3);
  });
  it("a shot is slipped in place and stepped from on a real stride, not a run (owner, 16 Dec)",()=>{
    // The slip leans and comes back: under the travel that counts as a move.
    const slip=clipTravelCurve(load(LAB_SHORT_DODGES.slip.right),0,1,1)!;
    expect(slip.meters).toBeLessThan(.3);
    // The step's first 320 ms: about half a metre of its own stride.
    for(const id of [LAB_SHORT_DODGES.step.left,LAB_SHORT_DODGES.step.right]){
      const c=clipTravelCurve(load(id),0,1,1)!;
      const m=c.profile(320/c.ms)*c.meters;
      expect(m,id).toBeGreaterThan(.4);expect(m,id).toBeLessThan(.8);
    }
  });
  it("scales its meters to the body and its time to the rate",()=>{
    const clip=load("dodge-back");
    const a=clipTravelCurve(clip,0,1,1)!,b=clipTravelCurve(clip,0,2,.9)!;
    expect(b.meters).toBeCloseTo(a.meters*.9,6);
    expect(b.ms).toBeCloseTo(a.ms/2,6);
  });
});
