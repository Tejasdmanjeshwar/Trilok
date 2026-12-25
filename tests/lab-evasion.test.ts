import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {chooseEvasion,evasionRead,EVASION_CONFIG,jumpTier,type EvasionBlade,type EvasionOption,type EvasionSphere} from "../apps/web/src/actors/Evasion";

/** A standing body (defender frame: x left, y up, z toward the attacker). */
const STANDING:EvasionSphere[]=[
  {center:[0,1.62,0],radius:.11},{center:[0,1.3,0],radius:.2},{center:[0,1.0,0],radius:.18},
  {center:[.1,.5,0],radius:.1},{center:[-.1,.5,0],radius:.1},
];
const lowered=(drop:number):EvasionSphere[]=>STANDING.map(s=>s.center[1]>.9?{...s,center:[s.center[0],s.center[1]-drop,s.center[2]]}:s);
const option=(way:EvasionOption["way"],body:EvasionSphere[],dir:[number,number],meters:number,clip:string|null=way):EvasionOption=>
  ({way,clipId:clip,bodyAt:()=>body,move:{dir,meters,ms:300},stamina:meters,inArena:true,room:5});
/** A level sweep across the defender at `height`, reaching `reach` m into it, at 300 ms. */
const sweep=(height:number,reach:number):EvasionBlade[]=>[-60,-30,0,30,60].map((d,i)=>({ms:300+d,
  base:new THREE.Vector3(-1+i*.5,height,1.4),tip:new THREE.Vector3(-1+i*.5,height,1.4-reach)}));

describe("6c evasion chosen against the swing's path",()=>{
  const options=[
    option("back",STANDING,[0,-1],1.3),option("left",STANDING,[1,0],1.1),option("right",STANDING,[-1,0],1.1),
    option("duck",lowered(.45),[0,-1],.25),option("jump",STANDING,[0,-1],.4,null),
  ];
  it("hops back out of a sweep it can outrun (most ground gained)",()=>{
    const c=chooseEvasion(sweep(1.3,1.6),options)!;
    expect(c.way).toBe("back");
    expect(c.scores.find(s=>s.way==="back")!.clears).toBe(true);
  });
  it("made with the intent to roll, takes the clearing way most along the roll (owner, 15 Dec)",()=>{
    // A short cut every way clears: the hop back gains most ground; a
    // roll heading left makes the sidestep left the dodge that leads into it.
    expect(chooseEvasion(sweep(1.3,.3),options)!.way).toBe("back");
    const c=chooseEvasion(sweep(1.3,.3),options,undefined,undefined,[1,0])!;
    expect(c.scores.find(s=>s.way==="left")!.clears).toBe(true);
    expect(c.way).toBe("left");
  });
  it("ducks a long high sweep it cannot outrun or step out of",()=>{
    const c=chooseEvasion(sweep(1.6,3.5),options)!;
    expect(c.way).toBe("duck");
    expect(c.scores.find(s=>s.way==="back")!.clears).toBe(false);
  });
  it("meaning to duck, ducks a blow that passes overhead, and no other (owner, 24 Dec)",()=>{
    // Both the hop back and the duck clear a short head-high cut.
    expect(chooseEvasion(sweep(1.6,1.6),options)!.way).toBe("back");
    expect(chooseEvasion(sweep(1.6,1.6),options,undefined,undefined,undefined,"duck")!.way).toBe("duck");
    // At the waist the duck is cut: the way that clears is taken.
    expect(chooseEvasion(sweep(1.0,1.6),options,undefined,undefined,undefined,"duck")!.way).toBe("back");
  });
  it("never offers a way without a clip (no jump clip yet)",()=>{
    const c=chooseEvasion(sweep(.5,3.5),options)!;
    expect(c.scores.some(s=>s.way==="jump")).toBe(false);
  });
  it("a misread of the height can send it the wrong way",()=>{
    const read={heightMeters:-.5,sideMeters:0,timingMs:0};
    // Read 0.5 m lower than it is (a head-high sweep read at the chest):
    // the duck that truly clears no longer looks clear.
    const c=chooseEvasion(sweep(1.6,3.5),options,read)!;
    expect(c.scores.find(s=>s.way==="duck")!.clears).toBe(false);
  });
  it("reads perfectly with full insight, within the bounds without",()=>{
    expect(evasionRead(1,[0,.5,1])).toEqual({heightMeters:-0,sideMeters:0,timingMs:0});
    const r=evasionRead(0,[0,1,.5]);
    expect(r.heightMeters).toBeCloseTo(-EVASION_CONFIG.read.heightMeters,6);
    expect(r.sideMeters).toBeCloseTo(EVASION_CONFIG.read.sideMeters,6);
  });
});

/** Physics stage 1: a way that travels goes on its clip's own curve. */
describe("physics stage 1: evasion scored on the clip's travel curve",()=>{
  // A blade through the body's middle 150 ms after the press.
  const thrust:EvasionBlade[]=[{ms:150,base:new THREE.Vector3(0,1.3,1.4),tip:new THREE.Vector3(0,1.3,-.3)}];
  const step=(profile?:(t:number)=>number):EvasionOption=>({way:"left",clipId:"left",bodyAt:()=>STANDING,
    move:{dir:[1,0],meters:1.5,ms:600,...(profile?{profile}:{})},stamina:1.5,inArena:true,room:5});
  it("a step that is slow to start does not clear what the eased burst would",()=>{
    const slowStart=(t:number)=>t*t*t;
    expect(chooseEvasion(thrust,[step()])!.scores[0]!.clears).toBe(true);
    expect(chooseEvasion(thrust,[step(slowStart)])!.scores[0]!.clears).toBe(false);
  });
  it("a step that is quick off the mark clears",()=>{
    const quick=(t:number)=>Math.min(1,t*2.2);
    expect(chooseEvasion(thrust,[step(quick)])!.scores[0]!.clears).toBe(true);
  });
});

/** 6c close-out: the jump a body can make, from its build and stamina. */
describe("6c close-out: jump tiers by body and stamina",()=>{
  it("gives an athletic body the high jump, a balanced one a hop, a heavy one none",()=>{
    expect(jumpTier(.45,.8,1)).toBe("athletic");
    expect(jumpTier(.5,.5,1)).toBe("hop");
    expect(jumpTier(.97,.4,1)).toBeNull();
  });
  it("loses the high jump when tired, then any jump",()=>{
    expect(jumpTier(.45,.8,.4)).toBe("hop");
    expect(jumpTier(.45,.8,.1)).toBeNull();
  });
});
