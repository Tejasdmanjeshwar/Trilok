import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {LAB_CLIPS,LAB_DEFAULT_TIMING,chainAt,labMotionSource,labWarp,sampleWarp,
  type LabWeapon} from "../apps/web/src/actors/SkinnedWarriorMotions";
import type {Motion} from "../apps/web/src/actors/AnimatedWarrior";

/** C6.6 Lab integration, batch L1: the skinned Lab actor's clip choices and
 * their timing against the combat's own ticks. */
const LIB="assets/animations/library/";
type Event={kind:string;at:number};
function manifestEvents(file:string):Event[]|undefined{
  const folder=file.slice(0,file.lastIndexOf("/")),id=file.slice(file.lastIndexOf("/")+1);
  type Entry={id:string;events?:Event[]};
  const m=JSON.parse(readFileSync(LIB+folder+"/manifest.json","utf8")) as
    {entries?:Entry[];families?:unknown};
  const families=Array.isArray(m.families)?m.families as {entries?:Entry[]}[]:[];
  const all=[...(m.entries??[]),...families.flatMap(f=>f.entries??[])];
  return all.find(e=>e.id===id)?.events;
}
const MOTIONS=Object.keys(LAB_DEFAULT_TIMING) as Motion[];

describe("C6.6 L1: Lab clip table",()=>{
  it.each(Object.entries(LAB_CLIPS))("%s: length and strike match the baked clip and its markers",(_id,entry)=>{
    const e=entry as typeof LAB_CLIPS[string];
    const clip=JSON.parse(readFileSync(LIB+e.file+".clip.json","utf8")) as {durationSeconds:number};
    expect(Math.abs(clip.durationSeconds-e.durationSeconds)).toBeLessThan(.002);
    const marked=(manifestEvents(e.file)??[]).filter(x=>x.kind==="strike"||x.kind==="release")
      .map(x=>x.at*clip.durationSeconds);
    expect(e.strikes.length).toBe(marked.length);
    e.strikes.forEach((s,i)=>expect(Math.abs(s-marked[i]!)).toBeLessThan(.002));
  });
  it("gives every combat motion a clip for both the sword and the bow (idle is locomotion)",()=>{
    for(const weapon of ["sword","bow"] as LabWeapon[])for(const motion of MOTIONS){
      const source=labMotionSource(weapon,motion);
      if(motion==="idle"){expect(source.clips).toEqual([]);continue;}
      expect(source.clips.length,weapon+" "+motion).toBeGreaterThan(0);
      for(const c of source.clips)expect(LAB_CLIPS[c.id],c.id).toBeDefined();
    }
  });
});

describe("C6.6 L1: clip time on the combat's ticks",()=>{
  const strikeTimes=(weapon:LabWeapon,motion:Motion)=>{
    const source=labMotionSource(weapon,motion);
    const out:number[]=[];let offset=0;
    for(const c of source.clips){for(const s of c.strikes??[])out.push(offset+s);offset+=LAB_CLIPS[c.id]!.durationSeconds;}
    return out;
  };
  it("lands each strike or release on its impact tick (sword and bow attacks)",()=>{
    const cases:[LabWeapon,Motion,number,number[]][]=[
      ["sword","melee",2350,[1450]],["sword","rapid_melee",1190,[720]],["sword","heavy_melee",2750,[1850]],
      ["sword","windup",2180,[1850]],["sword","riposte",950,[560]],["sword","delayed_melee",2860,[2400]],
      ["sword","flurry_melee",2160,[700,1100,1700]],["bow","attack",1500,[715]],
    ];
    for(const [weapon,motion,durationMs,impactsMs] of cases){
      const source=labMotionSource(weapon,motion);
      const anchors=labWarp(source,{durationMs,impactsMs});
      const strikes=strikeTimes(weapon,motion);
      impactsMs.slice(0,strikes.length).forEach((ms,i)=>
        expect(Math.abs(sampleWarp(anchors,ms)-strikes[i]!),weapon+" "+motion+" hit "+i).toBeLessThan(1e-6));
      // Never backwards in time.
      for(let ms=0,last=-1;ms<=durationMs+2000;ms+=10){
        const s=sampleWarp(anchors,ms);expect(s).toBeGreaterThanOrEqual(last-1e-9);last=s;
      }
    }
  });
  it("plays the windup at the clip's own speed when there is time, and holds the first frame before",()=>{
    const source=labMotionSource("sword","melee");
    const anchors=labWarp(source,{durationMs:2350,impactsMs:[1450]});
    const strike=LAB_CLIPS["sword-shield-slash-1"]!.strikes[0]!;
    expect(anchors[0]!.ms).toBeCloseTo(1450-strike*1000,6);
    expect(sampleWarp(anchors,0)).toBe(0);
    // Own speed between the start and the strike.
    expect((sampleWarp(anchors,1400)-sampleWarp(anchors,1300))*1000).toBeCloseTo(100,6);
  });
  it("speeds the windup up when the impact comes sooner than the clip's own strike",()=>{
    const source=labMotionSource("sword","rapid_melee");
    const anchors=labWarp(source,{durationMs:1190,impactsMs:[300]});
    expect(anchors[0]).toEqual({ms:0,s:0});
    expect(sampleWarp(anchors,300)).toBeCloseTo(LAB_CLIPS["ual2-sword-regular-c"]!.strikes[0]!,6);
  });
  it("plays reactions at their own speed and holds the last frame",()=>{
    const source=labMotionSource("sword","hit");
    const anchors=labWarp(source,LAB_DEFAULT_TIMING.hit);
    const d=LAB_CLIPS["ual1-hit-chest"]!.durationSeconds;
    expect(sampleWarp(anchors,100)).toBeCloseTo(.1,6);
    expect(sampleWarp(anchors,5000)).toBeCloseTo(d,6);
  });
  it("walks a two-clip chain (draw from the quiver, then release)",()=>{
    const source=labMotionSource("bow","attack");
    const draw=LAB_CLIPS["archer-draw-arrow-from-quiver"]!.durationSeconds;
    expect(chainAt(source,draw*.5)).toEqual({index:0,seconds:draw*.5});
    const after=chainAt(source,draw+.2);
    expect(after.index).toBe(1);expect(after.seconds).toBeCloseTo(.2,6);
  });
});

describe("C6.6 L1: the skinned actor leaves combat on the proxy",()=>{
  it("gives the same root, sockets and facing as the plain proxy through the same calls",async()=>{
    const {createAnimatedWarrior}=await import("../apps/web/src/actors/AnimatedWarrior");
    const {createSkinnedWarrior}=await import("../apps/web/src/actors/SkinnedWarrior");
    const THREE=await import("three");
    const plain=createAnimatedWarrior("rakshasa"),skinned=createSkinnedWarrior("rakshasa");
    try{
      const target=new THREE.Vector3(3,0,-2);
      for(const w of [plain,skinned]){
        w.root.position.set(1,0,1);w.face(target);w.equip("sword");
        w.setLocomotionIntent({forward:.5,lateral:0,turn:0,grounded:true});
        w.play("melee",{durationMs:2350,impactsMs:[1450]});
      }
      for(const ms of [0,400,900,1450,2000]){
        plain.update(1/60,ms);skinned.update(1/60,ms);
        const a=plain.socketWorld(new THREE.Vector3()),b=skinned.socketWorld(new THREE.Vector3());
        expect(a.distanceTo(b)).toBeLessThan(1e-9);
        expect(plain.root.quaternion.angleTo(skinned.root.quaternion)).toBeLessThan(1e-9);
      }
    }finally{plain.dispose();skinned.dispose();}
  });
});
