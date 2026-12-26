import {describe,expect,it} from "vitest";
import {SequencePlayer} from "../packages/choreography/src/index";
import {momentOf,startedBy,validatePaired,type DeepBlow,type PairedSequence} from "../apps/web/src/combat/PairedSequence";
import {PAIRED_SEQUENCES} from "../apps/web/src/combat/PairedSequences";

const [pullFree,head]=PAIRED_SEQUENCES as [PairedSequence,PairedSequence];
const deep:DeepBlow={edge:"stab",region:"torso",share:.25,left:.6,spill:1};
const started=(changes:Partial<DeepBlow>,played=0)=>startedBy(PAIRED_SEQUENCES,{...deep,...changes},()=>played);
const harm=(s:PairedSequence)=>s.ends.find(a=>a.type==="harm");

describe("a weapon that stays in the wound",()=>{
  it("is rare, and not the end in the body",()=>{
    for(const edge of ["chop","stab","cut"] as const)for(const region of ["torso","abdomen"])
      expect(started({edge,region})).toBe(pullFree);
    for(const chance of Object.values(pullFree.start.chance))expect(chance).toBeLessThanOrEqual(.2);
    expect(harm(pullFree)).toEqual({type:"harm",share:.03});
  });
  it("takes a deep blow of an edge that bleeds hard, once in a fight",()=>{
    for(const c of [{share:.19},{spill:.7},{region:"left_arm"},{region:null},{edge:"bruise"}] as Partial<DeepBlow>[])expect(started(c)).toBeNull();
    expect(started({},1)).toBeNull();
  });
  it("in the head is the last blow, and only near the end of a life",()=>{
    for(const region of ["head","neck"]){
      expect(started({region,left:.3})).toBe(head);
      expect(started({region,left:0})).toBe(head);
      expect(started({region,left:.31})).toBeNull();
    }
    expect(harm(head)).toEqual({type:"harm",share:"all"});
  });
  it("lets a body go that the blow itself has killed",()=>{
    expect(started({left:0})).toBeNull();
  });
  it("counts both as the same kind",()=>{
    expect(head.kind).toBe(pullFree.kind);
  });
});

describe("pulling it out",()=>{
  const {brace,grip}=pullFree,{fromMs,outMs,pace}=grip!;
  it("holds until a foot is on the body, and gives only then",()=>{
    expect(momentOf(pullFree,300)).toEqual({braced:0,out:0,clipMs:300});
    expect(brace!.onMs).toBeLessThanOrEqual(fromMs);
    expect(momentOf(pullFree,fromMs)).toEqual({braced:1,out:0,clipMs:fromMs});
    expect(momentOf(pullFree,(fromMs+outMs)/2).out).toBeLessThan(.2);
    expect(momentOf(pullFree,outMs).out).toBe(1);
  });
  it("keeps the leg there while it pushes, and never back in time",()=>{
    let last=-1;
    for(let ms=0;ms<=outMs+300;ms+=10){const {clipMs}=momentOf(pullFree,ms);expect(clipMs).toBeGreaterThan(last);last=clipMs;}
    expect(momentOf(pullFree,outMs).clipMs-fromMs).toBeCloseTo((outMs-fromMs)*pace,6);
  });
  it("comes step by step, each once",()=>{
    const player=new SequencePlayer<string,PairedSequence["cues"][number]>(),seen:string[]=[];
    player.start(pullFree,1000);
    for(let now=1000;now<=1000+outMs+100;now+=1000/60)seen.push(...player.advance(now)?.cues.map(c=>c.id)??[]);
    expect(seen).toEqual(pullFree.cues.map(c=>c.id));
  });
});

describe("a new sequence",()=>{
  // Data alone: no weapon held in the wound, no foot on the body.
  const {grip:_grip,brace:_brace,...rest}=pullFree;
  const shove:PairedSequence={...rest,id:"shove",kind:"shove",durationMs:400,
    start:{regions:["torso"],minShare:.1,minSpill:0,left:{above:0},chance:{bruise:.3}},
    cues:[{id:"push",atMs:200,type:"jolt",who:"foe",way:"on",deg:8}],ends:[{type:"reel",sendsMps:1,how:"shoved"}]};
  it("needs neither a held weapon nor a foot on the body, and may start from a blunt blow",()=>{
    expect(()=>validatePaired(shove)).not.toThrow();
    expect(startedBy([...PAIRED_SEQUENCES,shove],{...deep,edge:"bruise",spill:0},()=>0)).toBe(shove);
    expect(momentOf(shove,300)).toEqual({braced:0,out:0,clipMs:300});
  });
  it("is refused when it cannot be played",()=>{
    const broken:Partial<PairedSequence>[]=[
      {start:{...shove.start,chance:{}}},{start:{...shove.start,chance:{bruise:2}}},{start:{...shove.start,regions:[]}},{perFight:0},
      {brace:{onto:["torso"],fromMs:300,onMs:500}},{grip:pullFree.grip!},{ends:[{type:"let_go"}]},
      {cues:[{id:"late",atMs:900,type:"note",text:"-"}]}];
    for(const change of broken)expect(()=>validatePaired({...shove,...change}),JSON.stringify(change)).toThrow();
    // What holds a weapon must let it go, and know how deep it is.
    expect(()=>validatePaired({...pullFree,ends:pullFree.ends.slice(1)})).toThrow();
    expect(()=>validatePaired({...pullFree,start:{...pullFree.start,chance:{bruise:.1}}})).toThrow();
  });
});
