import {describe,expect,it,vi} from "vitest";
import {readFileSync} from "node:fs";
import * as THREE from "three";
import {clipForward} from "../apps/web/src/actors/LabRootMotion";
import {LAB_CHARGES,LAB_CLIPS,LAB_DEFAULT_TIMING,LAB_ESCAPE_ROLLS,LAB_ESCAPE_ROLL_RISE_SECONDS,LAB_FAMILIES,LAB_SIGNATURE_MOTIONS,LabMoveStyle,chainAt,labMotionPool,labMotionSource,
  labWarp,LAB_SIDESTEPS,LAB_THRUSTS,LAB_WINDUP_FIT,sampleWarp} from "../apps/web/src/actors/SkinnedWarriorMotions";
import {ADULT_AGE_MACRO,LAB_BUILD_MELEE,LAB_PLAYER_LOOK,labEnemyEquipment,labMeleeFamily,
  makeHumanAgeYears,rollLabOpponent,labOpponentStats,LAB_ARCHETYPES,type LabFighterLook} from "../apps/web/src/actors/LabOpponents";
import {createHumanHeadRecipe,DEFAULT_HUMAN_HEAD_MORPHOLOGY} from "../packages/character-core/src/morphology-head";
import type {Motion} from "../apps/web/src/actors/AnimatedWarrior";
import {validateBodyWeights} from "../apps/web/src/characters/geometry/MakeHumanBodyTargets";
import {createPreviewEncounter,PREVIEW_CATALOG} from "../apps/web/src/combat/preview-encounter";
import {getLegalEquipmentSwitches} from "../packages/combat/src/index";
import {CombatHitVolumes} from "../apps/web/src/combat/CombatHitVolumes";
import {CombatCameraDirector} from "../apps/web/src/camera/CombatCameraDirector";

/** C6.6 Lab integration (L1 and phase A): the skinned Lab actor's clip
 * pools and their timing against the combat's own ticks, random opponents,
 * hit volumes on the body and the camera framing. */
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
/** Combo clips: one reviewed strike per swing, from the audit's measured
 * swing peaks (the manifests mark one). */
/** Owner (16 Dec): the Combo pack's three-blow combos (blows measured on
 * the source; the manifest marks one of them). */
const THREE_BLOWS=new Set(["combo-one-hand-club","combo-dual-weapon","combo-two-hand-club"]);
const COMBOS=new Set(["axe-combo-attack-2","axe-combo-attack-3","greatsword-slash-2","sword-shield-slash-2",
  // (Its third blow never comes forward: played to the end of its second.)
  "combo-two-hand-sword"]);
/** Strikes moved to where the posed blade is out in front (C6.6 Phase 4,
 * measured on the body: tests/strike-markers holds every one to it); the
 * manifest marker had it still raised. */
const MEASURED:Record<string,number>={"ual2-sword-regular-c":.67,"sword-shield-attack-1":1.17,
  "axe-run-jump-attack":1.74,"greatsword-slide-attack":1.28,
  "greatsword-slash-1":.65,"greatsword-slash-3":.95,"greatsword-slash-5":.48,"greatsword-jump-attack":1.11,
  "greatsword-high-spin-attack":1.135,"axe-360-low":.985,"axe-downward":.845,
  "melee-attack-1h-right":.3,"melee-attack-polearm":.4};
/** Its manifest marker is on the run-in (.18 s), not on a blow. */
const MISMARKED=new Set(["greatsword-slide-attack"]);

describe("C6.6 Lab: clip table",()=>{
  it.each(Object.entries(LAB_CLIPS))("%s: length and strike match the baked clip and its markers",(id,entry)=>{
    const e=entry as typeof LAB_CLIPS[string];
    const clip=JSON.parse(readFileSync(LIB+e.file+".clip.json","utf8")) as {durationSeconds:number};
    expect(Math.abs(clip.durationSeconds-e.durationSeconds)).toBeLessThan(.002);
    const marked=(manifestEvents(e.file)??[]).filter(x=>x.kind==="strike"||x.kind==="release")
      .map(x=>x.at*clip.durationSeconds);
    if(COMBOS.has(id)||THREE_BLOWS.has(id)){
      const n=THREE_BLOWS.has(id)?3:2;
      expect(e.strikes.length).toBe(n);
      for(let i=1;i<n;i++)expect(e.strikes[i-1]!).toBeLessThan(e.strikes[i]!);
      expect(e.strikes[n-1]!).toBeLessThan(e.durationSeconds);
      // The marked strike is one of the swings.
      expect(Math.min(...e.strikes.map(s=>Math.abs(s-marked[0]!)))).toBeLessThan(.21);
      return;
    }
    expect(e.strikes.length).toBe(marked.length);
    // (A left-hand swing is its clip's mirror: measured the same.)
    const own=e.mirrorOf??id;
    if(own in MEASURED){
      expect(e.strikes[0]).toBe(MEASURED[own]);
      if(!MISMARKED.has(own))expect(Math.abs(e.strikes[0]!-marked[0]!)).toBeLessThan(.21);
      return;
    }
    e.strikes.forEach((s,i)=>expect(Math.abs(s-marked[i]!)).toBeLessThan(.002));
  });
  it("gives every motion of every weapon family a pool of known clips",()=>{
    for(const family of LAB_FAMILIES)for(const motion of MOTIONS){
      const pool=labMotionPool(family,motion);
      expect(pool.length,family+" "+motion).toBeGreaterThan(0);
      for(const source of pool){
        expect(source.clips.length).toBeGreaterThan(0);
        for(const c of source.clips)expect(LAB_CLIPS[c.id],c.id).toBeDefined();
      }
    }
  });
  it("every blade can charge: one blow each, carried in over two metres or more (owner, 24 Dec)",()=>{
    for(const family of LAB_FAMILIES){
      expect(LAB_CHARGES[family].length,family).toBe(family==="bow"?0:3);
      for(const s of LAB_CHARGES[family]){
        const {id,strikes}=s.clips[0]!;
        const clip=JSON.parse(readFileSync(LIB+LAB_CLIPS[id]!.file+".clip.json","utf8")) as Parameters<typeof clipForward>[0];
        expect(strikes,id).toHaveLength(1);
        expect(clipForward(clip,strikes![0]!),id).toBeGreaterThan(2);
        // Lands within a plain or a heavy blow's own time (their authored 1450 and 1850 ms).
        expect(strikes![0]!*1000/(s.rate??1),id).toBeLessThan(1450*1.1);
        // On the move from its first strides: a run goes on into it.
        expect(clipForward(clip,.3)/.3*(s.rate??1),id).toBeGreaterThan(1.5);
      }
    }
  });
  it("uses idles that loop, the new dodges with their travel, and timed attacks",()=>{
    for(const family of LAB_FAMILIES){
      for(const s of labMotionPool(family,"idle"))expect(s.loop,family).toBe(true);
      const dodges=labMotionPool(family,"dodge").map(s=>[s.clips[0]!.id,s.travel]);
      // Physics stage 1: the sidesteps are the quick strafes (real steps).
      const side=LAB_SIDESTEPS[family];
      expect(dodges).toEqual(expect.arrayContaining([[side.right,"right"],[side.left,"left"],["dodge-back","back"],["sword-shield-crouch","short"]]));
      for(const motion of ["melee","rapid_melee","heavy_melee","flurry_melee","riposte"] as Motion[])
        if(family!=="bow")for(const s of labMotionPool(family,motion))
          expect(s.clips.some(c=>(c.strikes?.length??0)>0),family+" "+motion+" "+s.clips[0]!.id).toBe(true);
    }
    // One swing per hit: a single-hit move's clip swings once (a two-swing
    // clip in the rapid pool was cut off in its second swing, 12 Dec).
    for(const family of LAB_FAMILIES)if(family!=="bow")
      for(const motion of ["attack","melee","rapid_melee","heavy_melee","windup","feint_melee","delayed_melee","riposte"] as Motion[])
        for(const s of labMotionPool(family,motion))
          expect(s.clips.reduce((n,c)=>n+(c.strikes?.length??0),0),family+" "+motion+" "+s.clips[0]!.id).toBeLessThanOrEqual(1);
    // Two-handed weapons swing two-handed clips (the greatsword pack) or the
    // axe swings the grip solver holds in both hands; shields guard.
    expect(labMotionPool("two-hand","melee").every(s=>/^(greatsword|axe)-/.test(s.clips[0]!.id))).toBe(true);
    expect(labMotionPool("shield","parry").every(s=>s.clips[0]!.id.startsWith("sword-shield-block"))).toBe(true);
  });
});

describe("C6.6 Lab: move variety",()=>{
  it("draws each fighter's own subset, the same for the same seed",()=>{
    const subset=(seed:number)=>MOTIONS.map(m=>new LabMoveStyle(seed).subset("one-hand",m).map(s=>s.clips[0]!.id));
    expect(subset(5)).toEqual(subset(5));
    const styles=[1,2,3,4,5,6,7,8].map(seed=>JSON.stringify(subset(seed)));
    expect(new Set(styles).size).toBeGreaterThan(3);
    for(const seed of [1,2,3]){
      const style=new LabMoveStyle(seed);
      for(const m of MOTIONS){
        const pool=labMotionPool("two-hand",m);
        const s=style.subset("two-hand",m);
        // Signature motions (idle, death): one clip, kept by this fighter.
        if(LAB_SIGNATURE_MOTIONS.has(m)){expect(s).toHaveLength(1);continue;}
        expect(s.length).toBe(pool.length>2?Math.min(s.length,3):pool.length);
        expect(s.length).toBeGreaterThanOrEqual(Math.min(2,pool.length));
      }
    }
  });
  it("never plays the same clip twice in a row when it has a choice",()=>{
    const style=new LabMoveStyle(9);
    for(const family of LAB_FAMILIES)for(const m of MOTIONS){
      if(style.subset(family,m).length<2)continue;
      let last="";
      for(let i=0;i<20;i++){const id=style.pick(family,m).clips[0]!.id;expect(id).not.toBe(last);last=id;}
    }
  });
});

describe("C6.6 Lab: clip time on the combat's ticks",()=>{
  const strikeTimes=(source:ReturnType<typeof labMotionSource>)=>{
    const out:number[]=[];let offset=0;
    for(const c of source.clips){for(const s of c.strikes??[])out.push(offset+s);offset+=LAB_CLIPS[c.id]!.durationSeconds;}
    return out;
  };
  it("lands each strike or release on its impact tick, for every clip of every attack pool",()=>{
    const cases:[Motion,number,number[]][]=[
      ["melee",2350,[1450]],["rapid_melee",1190,[720]],["heavy_melee",2750,[1850]],
      ["windup",2180,[1850]],["riposte",950,[560]],["delayed_melee",2860,[2400]],
      ["flurry_melee",2160,[700,1100,1700]],["attack",1500,[715]],
    ];
    for(const family of LAB_FAMILIES)for(const [motion,durationMs,impactsMs] of cases){
      for(const source of labMotionPool(family,motion)){
        const anchors=labWarp(source,{durationMs,impactsMs});
        const strikes=strikeTimes(source);
        const label=family+" "+motion+" "+source.clips.map(c=>c.id).join("+");
        impactsMs.slice(0,strikes.length).forEach((ms,i)=>{
          // A later strike may be dropped to keep time running forward.
          const s=sampleWarp(anchors,ms);
          if(i===0)expect(Math.abs(s-strikes[0]!),label).toBeLessThan(1e-6);
          else expect(s,label).toBeGreaterThan(strikes[0]!);
        });
        for(let ms=0,last=-1;ms<=durationMs+5000;ms+=10){
          const s=sampleWarp(anchors,ms);expect(s,label).toBeGreaterThanOrEqual(last-1e-9);last=s;
        }
      }
    }
  });
  it("plays the windup at the clip's own speed when there is time, and holds the first frame before",()=>{
    const source={clips:[{id:"sword-shield-slash-1",strikes:LAB_CLIPS["sword-shield-slash-1"]!.strikes}]};
    const anchors=labWarp(source,{durationMs:2350,impactsMs:[1450]});
    const strike=LAB_CLIPS["sword-shield-slash-1"]!.strikes[0]!;
    expect(anchors[0]!.ms).toBeCloseTo(1450-strike*1000,6);
    expect(sampleWarp(anchors,0)).toBe(0);
    expect((sampleWarp(anchors,1400)-sampleWarp(anchors,1300))*1000).toBeCloseTo(100,6);
  });
  it("draws a thrust back over the time there is, and drives it home at its own pace",()=>{
    for(const source of Object.values(LAB_THRUSTS).flat()){
      const strike=source.clips[0]!.strikes![0]!*1000,{seconds,ms}=source.coil!;
      const slow=labWarp(source,{durationMs:1400,impactsMs:[600]});
      expect(slow[0]!.ms).toBeCloseTo(Math.max(0,600-strike-ms),6);
      expect(sampleWarp(slow,600-(strike-seconds*1000))).toBeCloseTo(seconds,6);
      expect(sampleWarp(slow,600)).toBeCloseTo(strike/1000,6);
      // No time to draw it back slowly: as the clip has it.
      expect(labWarp(source,{durationMs:900,impactsMs:[strike]})[0]).toEqual({ms:0,s:0});
    }
  });
  it("speeds the windup up by at most a fifth, coming in further on when time is shorter",()=>{
    const source={clips:[{id:"ual2-sword-regular-c",strikes:LAB_CLIPS["ual2-sword-regular-c"]!.strikes}]};
    const strike=LAB_CLIPS["ual2-sword-regular-c"]!.strikes[0]!;
    const anchors=labWarp(source,{durationMs:1190,impactsMs:[300]});
    expect(anchors[0]!.ms).toBe(0);
    expect(anchors[0]!.s).toBeCloseTo(Math.max(0,strike-.3*LAB_WINDUP_FIT.maxSpeedUp),6);
    expect(sampleWarp(anchors,300)).toBeCloseTo(strike,6);
    const rate=(sampleWarp(anchors,200)-sampleWarp(anchors,100))/.1;
    expect(rate).toBeLessThanOrEqual(LAB_WINDUP_FIT.maxSpeedUp+1e-6);
  });
  it("plays reactions at their own speed (or the dodge's rate) and holds the last frame",()=>{
    const hit=labMotionSource("one-hand","hit");
    const anchors=labWarp(hit,LAB_DEFAULT_TIMING.hit);
    const d=LAB_CLIPS[hit.clips[0]!.id]!.durationSeconds;
    expect(sampleWarp(anchors,100)).toBeCloseTo(.1,6);
    expect(sampleWarp(anchors,9000)).toBeCloseTo(d,6);
    const back=labMotionPool("one-hand","dodge").find(s=>s.travel==="back")!;
    const fast=labWarp(back,LAB_DEFAULT_TIMING.dodge);
    // From its start offset (R4: the anticipation is skipped).
    expect(sampleWarp(fast,500)).toBeCloseTo((back.startSeconds??0)+.5*(back.rate??1),6);
  });
  it("walks a two-clip chain (draw from the quiver, then release)",()=>{
    const source=labMotionSource("bow","attack");
    const draw=LAB_CLIPS["archer-draw-arrow-from-quiver"]!.durationSeconds;
    expect(chainAt(source,draw*.5)).toEqual({index:0,seconds:draw*.5});
    const after=chainAt(source,draw+.2);
    expect(after.index).toBe(1);expect(after.seconds).toBeCloseTo(.2,6);
  });
});

describe("C6.6 Lab phase A: random adult opponents",()=>{
  const looks=Array.from({length:400},(_,i)=>rollLabOpponent(i+1));
  it("are adults with valid bodies, and differ",()=>{
    expect(makeHumanAgeYears(ADULT_AGE_MACRO)).toBeCloseTo(18,6);
    expect(makeHumanAgeYears(.5)).toBeCloseTo(25,6);
    for(const look of looks){
      expect(look.body["macro/age"]!).toBeGreaterThan(ADULT_AGE_MACRO);
      expect(makeHumanAgeYears(look.body["macro/age"]!)).toBeGreaterThanOrEqual(18);
      expect(()=>validateBodyWeights(look.body)).not.toThrow();
    }
    expect(new Set(looks.map(l=>JSON.stringify(l.body))).size).toBe(looks.length);
    expect(rollLabOpponent(42)).toEqual(rollLabOpponent(42));
    for(const build of ["tank","balanced","nimble"])expect(looks.some(l=>l.build===build),build).toBe(true);
  });
  it("come in real builds: short to very tall, lean to sumo, with their own faces",()=>{
    const kinds=new Set(looks.map(l=>l.archetype));
    for(const k of Object.keys(LAB_ARCHETYPES))expect(kinds.has(k as never),k).toBe(true);
    const h=looks.map(l=>l.body["macro/height"]!),w=looks.map(l=>l.body["macro/weight"]!);
    expect(Math.min(...h)).toBeLessThan(.1);expect(Math.max(...h)).toBeGreaterThan(.88);
    expect(Math.min(...w)).toBeLessThan(.1);expect(Math.max(...w)).toBeGreaterThan(.95);
    for(const l of looks){
      expect(LAB_ARCHETYPES[l.archetype!].build).toBe(l.build);
      expect(()=>createHumanHeadRecipe({...DEFAULT_HUMAN_HEAD_MORPHOLOGY,...l.shape} as never)).not.toThrow();
    }
    expect(new Set(looks.map(l=>JSON.stringify(l.shape))).size).toBe(looks.length);
    // A sumo carries a belly; a muscular build a V torso.
    const sumo=looks.find(l=>l.archetype==="sumo")!;
    expect(sumo.body["native/stomach/stomach-pregnant-decr-incr"]!).toBeGreaterThan(.5);
  });
  it("are rarely bosses: bigger, stronger, any build; a regular body is the same seed for seed",()=>{
    const bosses=looks.filter(l=>l.boss);
    expect(bosses.length/looks.length).toBeGreaterThan(.06);
    expect(bosses.length/looks.length).toBeLessThan(.2);
    for(const build of ["tank","nimble"])expect(bosses.some(b=>b.build===build),build).toBe(true);
    const mean=(xs:readonly LabFighterLook[],k:string)=>xs.reduce((t,l)=>t+l.body[k]!,0)/xs.length;
    const regular=looks.filter(l=>!l.boss);
    expect(mean(bosses,"macro/height")).toBeGreaterThan(mean(regular,"macro/height")+.1);
    expect(mean(bosses,"macro/muscle")).toBeGreaterThan(mean(regular,"macro/muscle"));
    for(const l of bosses){
      const stats=labOpponentStats(l);
      expect(stats.hp).toBeGreaterThan(2*labOpponentStats({...l,boss:false}).hp);
      expect(stats.energy).toBeGreaterThan(5);
      expect(l.label.startsWith("BOSS")).toBe(true);
    }
    // Forcing changes only the boss shaping, never a regular body.
    const r=regular[0]!;
    expect(rollLabOpponent(r.seed,{boss:false})).toEqual(r);
    expect(rollLabOpponent(r.seed,{boss:true}).boss).toBe(true);
    const enc=createPreviewEncounter(["rakshasa_sword"],labOpponentStats(bosses[0]!));
    expect(enc.actors.enemy!.maxHp).toBe(170);
  });
  it("carry one or two weapons that suit their build",()=>{
    let one=0,two=0,bowOnly=0;
    for(const look of looks){
      const {melee,bow}=look.loadout;
      const count=(melee?1:0)+(bow?1:0);
      expect(count).toBeGreaterThanOrEqual(1);expect(count).toBeLessThanOrEqual(2);
      if(count===1)one++;else two++;
      if(!melee)bowOnly++;
      if(melee)expect(LAB_BUILD_MELEE[look.build].some(m=>m.prop===melee.prop&&m.shield===melee.shield),look.label).toBe(true);
      if(look.build==="tank"){
        expect(bow).toBe(false);
        expect(["mace","gada","battle-axe","greatsword","war-hammer"]).toContain(melee!.prop);
        expect(melee!.shield).toBe(false);
      }
      // Heavy builds are heavier and stronger than light ones.
      if(look.build==="tank")expect(look.body["macro/weight"]!).toBeGreaterThanOrEqual(.68);
      if(look.build==="nimble")expect(look.body["macro/weight"]!).toBeLessThanOrEqual(.4);
    }
    expect(one).toBeGreaterThan(0);expect(two).toBeGreaterThan(0);expect(bowOnly).toBeGreaterThan(0);
  });
  it("present their weapon with the clips that suit how it is held",()=>{
    expect(labMeleeFamily({prop:"gada",shield:false})).toBe("two-hand");
    expect(labMeleeFamily({prop:"battle-axe",shield:false})).toBe("two-hand");
    expect(labMeleeFamily({prop:"mace",shield:true})).toBe("shield");
    expect(labMeleeFamily({prop:"hand-axe",shield:false})).toBe("one-hand");
    expect(LAB_PLAYER_LOOK.loadout).toEqual({melee:{prop:"sword",shield:false},bow:true});
    expect(LAB_PLAYER_LOOK.body["macro/muscle"]!).toBeGreaterThan(.6);
  });
  it("only carry into the combat the weapons they have (look only: the existing sword and bow moves)",()=>{
    for(const look of looks.slice(0,60)){
      const equipment=labEnemyEquipment(look.loadout);
      const state=createPreviewEncounter(equipment);
      const actor=state.actors.enemy!;
      expect(actor.loadoutIds).toEqual(equipment);
      expect(actor.equippedId).toBe(equipment[0]);
      const switches=getLegalEquipmentSwitches(state,PREVIEW_CATALOG,"enemy");
      for(const id of switches)expect(equipment).toContain(id);
      if(equipment.length===1)expect(switches).toEqual([]);
    }
    expect(createPreviewEncounter().actors.enemy!.loadoutIds).toEqual(["rakshasa_sword","rakshasa_bow"]);
  });
});

describe("C6.6 Lab phase A: hit volumes on the body",()=>{
  it("move onto other bones, keep their region ids, and are what rays hit",()=>{
    const rig=new THREE.Group();
    for(const name of ["Torso","LeftArm","RightArm","LeftLeg","RightLeg"]){
      const g=new THREE.Group();g.name=name;rig.add(g);
    }
    const volumes=new CombatHitVolumes(rig,createPreviewEncounter().actors.enemy!,PREVIEW_CATALOG);
    const before=volumes.describe();
    expect(before.find(v=>v.regionId==="head")!.center[1]).toBeCloseTo(2.4,6);
    const body=new THREE.Group();body.position.set(0,0,0);rig.add(body);
    const bone=new THREE.Object3D();bone.position.set(0,1.5,0);body.add(bone);
    volumes.rebind([
      {regionId:"head",parent:bone,center:new THREE.Vector3(0,.12,0),radius:.1},
      {regionId:"torso",parent:bone,center:new THREE.Vector3(0,-.2,0),radius:.18},
      {regionId:"torso",parent:bone,center:new THREE.Vector3(0,-.5,0),radius:.17},
    ]);
    const after=volumes.describe();
    expect(after.filter(v=>v.regionId==="torso")).toHaveLength(2);
    expect(after.find(v=>v.regionId==="head")!.center[1]).toBeCloseTo(1.62,6);
    // Regions the layout leaves out keep their volume.
    expect(after.find(v=>v.regionId==="left_leg")).toBeDefined();
    expect(volumes.worldCenter("head").y).toBeCloseTo(1.62,6);
    const aim=volumes.snapshot(new THREE.Vector3(0,1.62,5),"head",36);
    expect(volumes.impact(aim).actualRegionId).toBe("head");
    const low=volumes.impact({regionId:"torso",from:new THREE.Vector3(0,1.0,5),toward:new THREE.Vector3(0,1.0,0),maxRange:36});
    expect(low.actualRegionId).toBe("torso");
    expect(()=>volumes.rebind([{regionId:"wing",parent:bone,center:new THREE.Vector3(),radius:.1}])).toThrow();
    volumes.dispose();
  });
});

describe("C6.6 Lab phase A: camera framing by height",()=>{
  it("is unchanged at proxy scale, and keeps the old composition at human scale",()=>{
    vi.stubGlobal("window",{matchMedia:()=>({matches:false})});
    try{
      const HERO=new THREE.Vector3(-3.8,0,2.7),ENEMY=new THREE.Vector3(3.3,0,-3.8);
      const shoot=(kh:number,ke:number)=>{
        // The Lab closes the fighters' places in by the player's scale.
        const middle=HERO.clone().add(ENEMY).multiplyScalar(.5);
        const hero=new THREE.Group();hero.position.copy(middle.clone().addScaledVector(HERO.clone().sub(middle),kh));
        const enemy=new THREE.Group();enemy.position.copy(middle.clone().addScaledVector(ENEMY.clone().sub(middle),kh));
        const camera=new THREE.PerspectiveCamera(44,1.5,.1,180);
        const director=new CombatCameraDirector(camera,hero,enemy);
        director.setFraming(kh,ke);
        const out:Record<string,{hero:number;enemy:number;z:number;dz:number}>={};
        for(const shot of ["decision","aim","enemy_attack","windup","defense","attack"] as const){
          director.setShot(shot);
          for(let i=0;i<3;i++)director.update(.016,true);
          camera.updateMatrixWorld(true);
          const share=(at:THREE.Object3D,height:number)=>{
            const a=at.position.clone().project(camera),b=at.position.clone().add(new THREE.Vector3(0,height,0)).project(camera);
            return b.y-a.y;
          };
          out[shot]={hero:share(hero,2.75*kh),enemy:share(enemy,3.3*ke),
            z:camera.position.z-hero.position.z,dz:camera.getWorldDirection(new THREE.Vector3()).z};
        }
        return out;
      };
      const old=shoot(1,1);
      const human=shoot(1.75/2.75,1.75/3.3);
      for(const shot of Object.keys(old)){
        // The player's share is kept; the opponent shows its true size
        // beside it (human beside human, where the rakshasa proxy was 1.2×).
        expect(human[shot]!.hero/old[shot]!.hero,shot).toBeGreaterThan(.96);
        expect(human[shot]!.hero/old[shot]!.hero,shot).toBeLessThan(1.04);
        const expected=(1.75/3.3)/(1.75/2.75);
        expect(human[shot]!.enemy/old[shot]!.enemy/expected,shot).toBeGreaterThan(.9);
        expect(human[shot]!.enemy/old[shot]!.enemy/expected,shot).toBeLessThan(1.1);
        // Still behind the player, looking toward the opponent.
        expect(human[shot]!.z,shot).toBeGreaterThan(0);
        expect(human[shot]!.dz,shot).toBeLessThan(0);
      }
    }finally{vi.unstubAllGlobals();}
  });
});

describe("C6.6 Lab: the skinned actor leaves combat on the proxy until its body is built",()=>{
  it("gives the same root, sockets and facing as the plain proxy through the same calls",async()=>{
    const {createAnimatedWarrior}=await import("../apps/web/src/actors/AnimatedWarrior");
    const {createSkinnedWarrior}=await import("../apps/web/src/actors/SkinnedWarrior");
    const plain=createAnimatedWarrior("rakshasa"),skinned=createSkinnedWarrior("rakshasa",{look:rollLabOpponent(3),seed:3});
    try{
      const target=new THREE.Vector3(3,0,-2);
      for(const w of [plain,skinned]){
        w.root.position.set(1,0,1);w.face(target);w.equip("sword");
        w.setLocomotionIntent({forward:.5,lateral:0,turn:0,grounded:true});
        w.play("melee",{durationMs:2350,impactsMs:[1450]});
      }
      expect(skinned.skinnedReady).toBe(false);
      expect(skinned.meleeStopMeters(1.9)).toBe(1.9);
      expect(["side","back","short"]).toContain(skinned.pickDodge());
      for(const ms of [0,400,900,1450,2000]){
        plain.update(1/60,ms);skinned.update(1/60,ms);
        const a=plain.socketWorld(new THREE.Vector3()),b=skinned.socketWorld(new THREE.Vector3());
        expect(a.distanceTo(b)).toBeLessThan(1e-9);
        expect(plain.root.quaternion.angleTo(skinned.root.quaternion)).toBeLessThan(1e-9);
      }
    }finally{plain.dispose();skinned.dispose();}
  });
});

describe("C6.6 Lab: arrows and effects at human size",()=>{
  it("sizes the arrow to the archer and keeps its tip on the trajectory and in the wound",async()=>{
    const {arrowVisualScale,ARROW_TIP_OFFSET,ARROW_VISUAL_LENGTH,createArrowVisual}=await import("../apps/web/src/effects/ArrowVisual");
    const {ProjectileClashEffects}=await import("../apps/web/src/effects/ProjectileClashEffects");
    const arrow=arrowVisualScale(2.11);
    // About 0.89 m for a 2.11 m archer (the proxy arrow is 1.25 m), slimmer.
    expect(arrow.y*ARROW_VISUAL_LENGTH).toBeCloseTo(.42*2.11,6);
    expect(arrow.x).toBeLessThan(arrow.y);
    const visual=createArrowVisual();
    const length=new THREE.Box3().setFromObject(visual).getSize(new THREE.Vector3()).y;
    expect(Math.abs(length-ARROW_VISUAL_LENGTH)).toBeLessThan(.06);
    const scene=new THREE.Scene();
    const fx=new ProjectileClashEffects(scene);
    fx.setScale(.77,arrow);
    const from=new THREE.Vector3(0,1.5,0),to=new THREE.Vector3(0,1.5,-8);
    fx.launch("a",from,to,0,1000);
    fx.update(500);
    const flight=scene.getObjectsByProperty("name","MedievalArrow").find(o=>o.visible)!;
    expect(flight.scale.y).toBeCloseTo(arrow.y,6);
    // The visual's tip (local +Y, ARROW_TIP_OFFSET) sits on the path point.
    flight.updateWorldMatrix(true,false);
    const tip=new THREE.Vector3(0,ARROW_TIP_OFFSET,0).applyMatrix4(flight.matrixWorld);
    expect(tip.distanceTo(new THREE.Vector3(0,1.5,-4))).toBeLessThan(1e-6);
    // Embedded: the tip goes in by the scaled depth.
    const bone=new THREE.Object3D();scene.add(bone);
    expect(fx.embed("a",bone,new THREE.Vector3(0,1.5,-8),new THREE.Vector3(0,0,-1),.12)).toBe(true);
    const lodged=bone.children[0]!;lodged.updateWorldMatrix(true,false);
    const lodgedTip=new THREE.Vector3(0,ARROW_TIP_OFFSET,0).applyMatrix4(lodged.matrixWorld);
    expect(lodgedTip.z).toBeCloseTo(-8-.12*arrow.y,6);
    // The next flight is the same size.
    fx.launch("b",from,to,0,1000);fx.update(10);
    const next=scene.getObjectsByProperty("name","MedievalArrow").find(o=>o.visible&&o!==lodged)!;
    expect(next.scale.y).toBeCloseTo(arrow.y,6);
    fx.dispose();
  });
});

describe("C6.6 Lab: idles with breaks",()=>{
  it("loops one quiet base idle per family and breaks it with the larger idles",async()=>{
    const {LAB_IDLE_BREAKS,LAB_IDLE_BREAK_SECONDS}=await import("../apps/web/src/actors/SkinnedWarriorMotions");
    type Clip={durationSeconds:number;tracks:{channel:string;values:number[][]}[]};
    const read=(id:string)=>JSON.parse(readFileSync(LIB+LAB_CLIPS[id]!.file+".clip.json","utf8")) as Clip;
    const seam=(c:Clip)=>Math.max(...c.tracks.filter(t=>t.channel==="rotation").map(t=>{
      const a=t.values[0]!,b=t.values[t.values.length-1]!;
      const d=Math.abs(a[0]!*b[0]!+a[1]!*b[1]!+a[2]!*b[2]!+a[3]!*b[3]!);
      return 2*Math.acos(Math.min(1,d))*180/Math.PI;}));
    for(const family of LAB_FAMILIES){
      // Each fighter keeps one base loop from its family's (LAB_SIGNATURE_MOTIONS).
      const base=labMotionPool(family,"idle").map(b=>b.clips[0]!.id);
      expect(base.length).toBeGreaterThan(0);
      // Each base loop closes cleanly (no visible hitch at the seam).
      for(const id of base)expect(seam(read(id)),family+" "+id).toBeLessThan(2);
      const breaks=LAB_IDLE_BREAKS[family];
      expect(breaks.length,family).toBeGreaterThan(0);
      for(const b of breaks){
        expect(LAB_CLIPS[b],b).toBeDefined();
        expect(base).not.toContain(b);
        // Long enough to blend in and back out.
        expect(LAB_CLIPS[b]!.durationSeconds).toBeGreaterThan(LAB_IDLE_BREAK_SECONDS.blendIn+LAB_IDLE_BREAK_SECONDS.blendOut);
      }
    }
    expect(LAB_IDLE_BREAK_SECONDS.next[0]).toBeGreaterThanOrEqual(5);
  });
});

describe("C6.6 Lab: the bow shot on the combat's release cue",()=>{
  it("draws at its own speed and holds the full draw, or draws faster, releasing on the cue",async()=>{
    const {labBowWarp}=await import("../apps/web/src/actors/SkinnedWarriorMotions");
    const draw=LAB_CLIPS["archer-draw-arrow-from-quiver"]!.durationSeconds;
    const marker=draw+LAB_CLIPS["archer-bow-shot-release"]!.strikes[0]!;
    // Unaimed: 1.07 s of draw before a 715 ms cue: drawn faster.
    const quick=labBowWarp(0,715);
    expect(sampleWarp(quick,715)).toBeCloseTo(marker,6);
    // Aimed (already at full draw): held until the release.
    const aimed=labBowWarp(draw,715);
    expect(sampleWarp(aimed,0)).toBeCloseTo(draw,6);
    expect(sampleWarp(aimed,600)).toBeCloseTo(draw,6);
    expect(sampleWarp(aimed,715)).toBeCloseTo(marker,6);
    // Plenty of time: the clip's own speed, then the hold.
    const slow=labBowWarp(0,3000);
    expect(sampleWarp(slow,500)).toBeCloseTo(.5,6);
    expect(sampleWarp(slow,2000)).toBeCloseTo(draw,6);
    expect(sampleWarp(slow,3000)).toBeCloseTo(marker,6);
    for(const w of [quick,aimed,slow,labBowWarp(.4,715)]){
      for(let i=1;i<w.length;i++)expect(w[i]!.ms).toBeGreaterThan(w[i-1]!.ms);
      let last=-1;
      for(let ms=0;ms<4000;ms+=10){const s=sampleWarp(w,ms);expect(s).toBeGreaterThanOrEqual(last-1e-9);last=s;}
    }
  });
  it("rises into the draw from where each escape roll is back on its feet (source hips)",()=>{
    for(const id of new Set(Object.values(LAB_ESCAPE_ROLLS).flat())){
      const rise=LAB_ESCAPE_ROLL_RISE_SECONDS[id];
      expect(rise,id).toBeDefined();
      const clip=JSON.parse(readFileSync(LIB+LAB_CLIPS[id]!.file+".clip.json","utf8")) as
        {durationSeconds:number;rootTrajectory:{timesSeconds:number[];positionsMeters:number[][]}};
      const {timesSeconds:t,positionsMeters:p}=clip.rootTrajectory;
      expect(rise!).toBeLessThan(clip.durationSeconds);
      // Past the lowest point of the roll, and the hips risen at least
      // a third of the way back (on its feet, not on the ground).
      const lowest=p.reduce((k,x,j)=>x[1]!<p[k]![1]!?j:k,0);
      const at=t.findIndex(x=>x>=rise!-1e-4);
      expect(t[lowest]!,id).toBeLessThan(rise!);
      expect(p[at]![1]!,id).toBeGreaterThan(p[lowest]![1]!*2/3);
    }
  });
});
