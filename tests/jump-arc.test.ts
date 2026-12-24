import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import type {AnimationClipV1} from "../packages/character-core/src";
import {ballisticJump,jumpArc,jumpFlight,JUMP_ARC} from "../apps/web/src/actors/JumpArc";
import {LAB_CLIPS,LAB_TRAVERSAL,labMotionPool} from "../apps/web/src/actors/SkinnedWarriorMotions";

/** Owner (24 Dec): "jump feels floaty". Every jump falls as thrown. */
const read=(id:string)=>JSON.parse(readFileSync("assets/animations/library/"+LAB_CLIPS[id]!.file+".clip.json","utf8")) as AnimationClipV1;
const jumps=[...Object.values(LAB_TRAVERSAL.jump),
  ...labMotionPool("one-hand","dodge").filter(s=>s.jump).map(s=>s.clips[0]!.id)];

describe("jump flight",()=>{
  it.each(jumps)("%s falls under one gravity, about the real one or a little over",id=>{
    const clip=read(id),arc=jumpArc(clip)!,shown=ballisticJump(clip).rootTrajectory!;
    const t=shown.timesSeconds,y=shown.positionsMeters.map(p=>p[1]!);
    const g:number[]=[];
    for(let i=1;i<t.length-1;i++){
      if(t[i-1]!<=arc.from+.001||t[i+1]!>=arc.to-.001)continue;
      const a=t[i]!-t[i-1]!,b=t[i+1]!-t[i]!;
      if(Math.min(a,b)<.01)continue;
      g.push(-2*((y[i+1]!-y[i]!)/b-(y[i]!-y[i-1]!)/a)/(a+b)*arc.rate**2);
    }
    expect(g.length).toBeGreaterThan(3);
    for(const v of g){expect(v).toBeGreaterThan(9.5);expect(v).toBeLessThan(JUMP_ARC.gravity+.5);}
    // As high as the clip jumps, on the ground at both ends.
    expect(Math.max(...y)).toBeLessThanOrEqual(arc.heightMeters+1e-9);
    expect(Math.max(...y)).toBeGreaterThan(arc.heightMeters*.97);
    expect((arc.to-arc.startSeconds)/arc.rate).toBeLessThan(.75);
  });
  it("lands where its path meets the ground, not on a timer",()=>{
    const arc=jumpArc(read(jumps[0]!))!;
    const over=(land:number)=>jumpFlight(arc,1,t=>t>.35?land:0);
    const flat=over(0),drop=over(-1),ledge=over(.2);
    expect(flat.landSeconds).toBeCloseTo((arc.to-arc.startSeconds)/arc.rate,2);
    expect(drop.landSeconds).toBeGreaterThan(flat.landSeconds+.12);
    expect(ledge.landSeconds).toBeLessThan(flat.landSeconds-.03);
    for(const [f,end] of [[flat,0],[drop,-1],[ledge,.2]] as const){
      expect(f.base(f.landSeconds)).toBeCloseTo(end,3);
      // The body (its ground and the clip's rise) moves under one gravity throughout.
      const air=f.landSeconds-f.offSeconds,y=(s:number)=>f.base(f.offSeconds+s)+4*arc.heightMeters*(s/air)*(1-s/air);
      const g=(s:number)=>-(y(s+.02)-2*y(s)+y(s-.02))/.0004;
      for(const s of [.1,.2,air-.05])expect(g(s)).toBeCloseTo(8*arc.heightMeters/((arc.to-arc.from)/arc.rate)**2,3);
      expect((arc.to-arc.from)/f.rate).toBeCloseTo(air,6);
    }
  });
});
