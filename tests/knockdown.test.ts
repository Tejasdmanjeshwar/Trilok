import {readFileSync} from "node:fs";
import {describe,expect,it} from "vitest";
import {FALLS,GET_UPS,KNOCKDOWN,KNOCKDOWN_CLIPS,able,fallClips,fresh,risePace,vigour,fallFor,fallPace,fitsRoom,type FallCause} from "../apps/web/src/combat/Knockdown";
import {SOUND_BODY} from "../apps/web/src/combat/BodyCondition";
import {LAB_CLIPS,chainAt,labClipLength,labWarp,sampleWarp,type LabMotionSource} from "../apps/web/src/actors/SkinnedWarriorMotions";

const cause=(over:Partial<FallCause>):FallCause=>
  ({rolling:false,velocity:{x:0,z:4.5},push:{x:0,z:-1},region:"torso",overwhelms:false,...over});
/** Hip height (m, from standing) and head-up of a clip then. */
function lying(id:string,seconds:number){
  const clip=JSON.parse(readFileSync(`assets/animations/library/${LAB_CLIPS[id]!.file}.clip.json`,"utf8"));
  const near=(times:number[])=>times.reduce((b,t,i)=>Math.abs(t-seconds)<Math.abs(times[b]!-seconds)?i:b,0);
  const track=clip.tracks.find((t:{jointId:string;channel:string})=>t.jointId.endsWith("pelvis/joint")&&t.channel==="rotation");
  const [x,,z]=track.values[near(track.timesSeconds)] as number[];
  const path=clip.rootTrajectory;
  return {hips:path.positionsMeters[near(path.timesSeconds)][1]+(path.restOffsetMeters?.[1]??0) as number,upright:1-2*(x!*x!+z!*z!)};
}
describe("knocked down and up again",()=>{
  it("a heavy blow in a roll breaks it; standing or walking it staggers",()=>{
    expect(fallFor(cause({rolling:true,velocity:{x:0,z:1}}))).toBe("tumble");
    expect(fallFor(cause({velocity:{x:0,z:0}}))).toBeNull();
    expect(fallFor(cause({velocity:{x:0,z:KNOCKDOWN.runMps-.1},region:"head"}))).toBeNull();
  });
  it("at a run the fall follows where it was struck and from where",()=>{
    expect(fallFor(cause({region:"head"}))).toBe("head");
    expect(fallFor(cause({region:"left_leg"}))).toBe("legs");
    expect(fallFor(cause({region:"left_leg",velocity:{x:0,z:2.9}}))).toBe("trip");
    expect(fallFor(cause({push:{x:0,z:1}}))).toBe("flat");
    expect(fallFor(cause({push:{x:1,z:0}}))).toBe("side_left");
    expect(fallFor(cause({push:{x:-1,z:0}}))).toBe("side_right");
    expect(fallFor(cause({velocity:{x:0,z:-3}}))).toBe("thrown");
  });
  it("a body blow it cannot step out of drops it to its knees, not one in the back or the arm",()=>{
    const still={velocity:{x:0,z:0},overwhelms:true};
    expect(fallFor(cause(still))).toBe("folded");
    expect(fallFor(cause({...still,push:{x:0,z:1}}))).toBeNull();
    expect(fallFor(cause({...still,region:"left_arm"}))).toBeNull();
  });
  it("a fall goes about as far as the body's speed takes it, within its limits",()=>{
    for(const f of Object.values(FALLS).flat())for(const mps of [0,2,4,7]){
      const p=fallPace(f,mps);
      expect(p.rate).toBeGreaterThanOrEqual(KNOCKDOWN.rate.min);expect(p.rate).toBeLessThanOrEqual(KNOCKDOWN.rate.max);
      expect(p.travel).toBeGreaterThanOrEqual(KNOCKDOWN.travel.min);expect(p.travel).toBeLessThanOrEqual(KNOCKDOWN.travel.max);
    }
    const f=FALLS.head[0]!,p=fallPace(f,f.mps*1.1);
    expect(p.rate*p.travel*f.mps).toBeCloseTo(f.mps*1.1,6);
    expect(fitsRoom(2,1)).toBe(false);expect(fitsRoom(2,1.5)).toBe(true);
  });
  it("every fall ends on the ground, in the clips' length, and every get-up on the feet",()=>{
    for(const id of KNOCKDOWN_CLIPS)expect(LAB_CLIPS[id],id).toBeDefined();
    for(const [id,f] of Object.entries(FALLS).flatMap(([id,fs])=>fs.map(f=>[id,f] as const))){
      expect(f.from,id).toBeLessThan(f.until);
      expect(f.until,id).toBeLessThanOrEqual(LAB_CLIPS[f.clip]!.durationSeconds);
      const end=lying(f.clip,f.until);
      if(f.ends)expect(end.hips,id).toBeLessThan(-.6);
      else expect(end.upright,id).toBeGreaterThan(.8);
    }
    for(const [id,g] of Object.entries(GET_UPS).flatMap(([id,ups])=>ups.map(g=>[id,g] as const))){
      expect(lying(g.clip,g.from).hips,id).toBeLessThan(-.6);
      expect(lying(g.clip,g.until).upright,id).toBeGreaterThan(.8);
    }
  });
  it("no two falls or get-ups running look the same",()=>{
    for(const ups of Object.values(GET_UPS))for(const last of ups)for(const roll of [0,.5,.999])expect(fresh(ups,last,roll)).not.toBe(last);
    expect(fresh(["only"],"only",.3)).toBe("only");
    expect(fallClips(FALLS.head[0]!)).toHaveLength(2);
    expect(KNOCKDOWN.perFight).toBe(1);
  });
  it("the less a body has left, the longer it lies there and the slower it rises",()=>{
    const worn=(over:object)=>vigour({...SOUND_BODY,...over});
    expect(worn({})).toBe(1);
    expect(worn({tired:1})).toBeLessThan(worn({tired:.4}));
    expect(worn({tired:1,hurt:1,limp:{left:1,right:0},torso:1})).toBe(0);
    expect(risePace(1).lieMs).toBeLessThan(200);expect(risePace(0).lieMs).toBeGreaterThan(500);
    expect(risePace(1).rate).toBeGreaterThan(risePace(.5).rate);
    // From its fall to its feet: always slower with less left, and never without a way up.
    const upMs=(ends:keyof typeof GET_UPS,left:number)=>{
      const r=risePace(left),ms=able(GET_UPS[ends],left).map(u=>r.lieMs+(u.until-u.from)*1000/(r.rate*(u.pace??1)));
      return ms.reduce((a,b)=>a+b,0)/ms.length;
    };
    for(const ends of ["back","side","front"] as const)
      for(let i=0;i<20;i++)expect(upMs(ends,i/20),`${ends} ${i/20}`).toBeGreaterThan(upMs(ends,(i+1)/20)-60);
    for(const ends of ["back","side","front"] as const){expect(upMs(ends,1)).toBeLessThan(2100);expect(upMs(ends,0)).toBeLessThan(5400);}
    for(const [id,falls] of Object.entries(FALLS))for(let i=0;i<=20;i++)expect(able(falls,i/20).length,id).toBeGreaterThan(0);
    // Only a fresh body rolls through a trip.
    expect(able(FALLS.trip,1)).toHaveLength(2);expect(able(FALLS.trip,.3)).toHaveLength(1);
  });
  it("a clip in a chain waits for its turn and keeps its own speed",()=>{
    const warp=labWarp({natural:true,rate:1,clips:[{id:"ual2-laytoidle",untilSeconds:1},{id:"ual2-laytoidle",untilSeconds:1,rate:.5,waitMs:300}]},{durationMs:0,impactsMs:[]});
    expect(sampleWarp(warp,1200)).toBeCloseTo(1,6);
    expect(sampleWarp(warp,1800)).toBeCloseTo(1.25,6);
    expect(warp.at(-1)).toEqual({ms:3300,s:2});
  });
  it("a chained clip begins where it is asked to",()=>{
    const source:LabMotionSource={natural:true,rate:1.2,clips:[
      {id:FALLS.flat[0]!.clip,strikes:[],fromSeconds:.3,untilSeconds:1.85},{id:GET_UPS.front[0]!.clip,strikes:[],fromSeconds:.3,untilSeconds:1.66}]};
    expect(labClipLength(source.clips[0]!)).toBeCloseTo(1.55,6);
    expect(chainAt(source,0)).toEqual({index:0,seconds:.3});
    expect(chainAt(source,1.65).index).toBe(1);
    expect(chainAt(source,1.65).seconds).toBeCloseTo(.4,6);
    expect(labWarp(source,{durationMs:100,impactsMs:[]} as never).at(-1)!.ms).toBeCloseTo((1.55+1.36)/1.2*1000,3);
  });
});
