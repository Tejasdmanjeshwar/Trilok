import type {MeleePropId} from "../studio/StudioMeleeProps";
import type {SkinToneId} from "../studio/StudioAppearance";
import {labRandom,type LabFamily} from "./SkinnedWarriorMotions";

/**
 * C6.6 Lab, phase A: random adult opponents and the athletic player.
 *
 * Each encounter rolls a new opponent: a MakeHuman body (age at or above the
 * 18-year point of the age slider), a build class from its weight and
 * muscle, and one or two weapons that suit the build. The weapons are look
 * only (phase A): a melee weapon presents the combat's existing sword moves
 * and a bow its bow moves, so the combat rules are unchanged; an opponent
 * with no bow never switches to one, and one with only a bow never draws a
 * blade (its domain loadout lists only what it carries).
 */
export type LabBuild="tank"|"balanced"|"nimble";
export interface LabMeleeLook {
  readonly prop:MeleePropId;
  /** A round shield in the other hand. */
  readonly shield:boolean;
}
export interface LabLoadout {
  readonly melee?:LabMeleeLook;
  readonly bow:boolean;
}
export interface LabFighterLook {
  readonly seed:number;
  readonly build:LabBuild;
  /** MakeHuman body recipe (macro and native ids, as the Studio uses). */
  readonly body:Readonly<Record<string,number>>;
  readonly tone:SkinToneId;
  readonly loadout:LabLoadout;
  /** For the HUD and review metrics. */
  readonly label:string;
  /** A boss: rare, bigger and stronger, and fights in phases. */
  readonly boss?:boolean;
}
/** How often an opponent is a boss (owner: bosses are rare). */
export const LAB_BOSS_CHANCE=.12;
/** Combat stats of an opponent (the player has 100 HP and 4 Energy). A
 * regular fighter is a short fight; a boss is a long, hard one. */
export interface LabOpponentStats {readonly hp:number;readonly energy:number;readonly armor:readonly string[]}
export function labOpponentStats(look:LabFighterLook):LabOpponentStats{
  if(look.boss)return {hp:170,energy:7,armor:["iron_helmet"]};
  return {hp:look.build==="tank"?80:look.build==="balanced"?70:60,energy:5,
    armor:look.build==="tank"?["iron_helmet"]:[]};
}

/** MakeHuman age macro: 0.1875 is 11 years, 0.5 is 25 years, 1 is 90 years
 * (linear between). 18 years is 0.34375. */
export function makeHumanAgeYears(macro:number):number{
  if(macro<.1875)return 1+macro/.1875*10;
  if(macro<.5)return 11+(macro-.1875)/(.5-.1875)*14;
  return 25+(macro-.5)/.5*65;
}
export const ADULT_AGE_MACRO=.34375;
/** Up to about 64 years: older bodies are fine, frail ones aren't fighters. */
const MAX_AGE_MACRO=.8;

const TONES:readonly SkinToneId[]=["porcelain","light","neutral","golden","olive","amber","deep","rich"];
/** Weapons each build carries (docs/character-studio-c6-6-lab-animation-audit.md §5). */
export const LAB_BUILD_MELEE:Readonly<Record<LabBuild,readonly LabMeleeLook[]>>=Object.freeze({
  tank:[{prop:"mace",shield:false},{prop:"gada",shield:false},{prop:"battle-axe",shield:false},
    {prop:"greatsword",shield:false},{prop:"war-hammer",shield:false}],
  balanced:[{prop:"greatsword",shield:false},{prop:"sword",shield:false},{prop:"sword",shield:true},
    {prop:"hand-axe",shield:true},{prop:"mace",shield:true}],
  nimble:[{prop:"sword",shield:false},{prop:"sword",shield:true},{prop:"hand-axe",shield:true},
    {prop:"mace",shield:true},{prop:"hand-axe",shield:false}],
});
/** Builds that may carry a bow (a tank's weapons are all heavy melee). */
const BOW_BUILDS:ReadonlySet<LabBuild>=new Set(["balanced","nimble"]);

const range=(r:()=>number,lo:number,hi:number)=>lo+(hi-lo)*r();
const round=(v:number)=>Math.round(v*1000)/1000;

export function rollLabOpponent(seed:number,force?:{boss?:boolean}):LabFighterLook{
  const r=labRandom(seed);
  const roll=r();
  const build:LabBuild=roll<.34?"tank":roll<.7?"balanced":"nimble";
  // Its own stream: a regular opponent's body is the same seed for seed.
  const boss=force?.boss??labRandom((seed^0x0b055eed)>>>0)()<LAB_BOSS_CHANCE;
  // Mostly clearly female or male, sometimes in between.
  const sexRoll=r();
  const sex=sexRoll<.45?range(r,0,.15):sexRoll<.9?range(r,.85,1):range(r,.25,.75);
  const shape=(boss?{
    // A boss, nimble to huge: taller and more muscled than its build's
    // regulars; a tank boss is a giant (to about 2.2 m).
    tank:{weight:[.8,1],muscle:[.8,1],height:[.85,.97]},
    balanced:{weight:[.45,.7],muscle:[.75,1],height:[.7,.88]},
    nimble:{weight:[.15,.4],muscle:[.7,.95],height:[.55,.78]},
  }:{
    // Height capped short of the slider's giants (its top is about 2.4 m).
    tank:{weight:[.68,1],muscle:[.6,1],height:[.45,.8]},
    balanced:{weight:[.4,.65],muscle:[.5,.82],height:[.35,.72]},
    nimble:{weight:[.12,.4],muscle:[.45,.75],height:[.25,.62]},
  })[build];
  // Ancestry: three weights summing to exactly 1.
  const a=r(),b=r(),cc=r(),sum=a+b+cc;
  const african=round(a/sum),asian=round(b/sum),caucasian=round(1-african-asian);
  const body:Record<string,number>={
    "macro/sex":round(sex),
    "macro/age":round(range(r,ADULT_AGE_MACRO+.01,MAX_AGE_MACRO)),
    "macro/weight":round(range(r,shape.weight[0]!,shape.weight[1]!)),
    "macro/muscle":round(range(r,shape.muscle[0]!,shape.muscle[1]!)),
    "macro/height":round(range(r,shape.height[0]!,shape.height[1]!)),
    "macro/proportions":round(range(r,.4,.9)),
    "macro/african":african,"macro/asian":asian,"macro/caucasian":caucasian,
  };
  if(sex<.5){
    body["macro/breastSize"]=round(range(r,.3,.7));
    body["macro/breastFirmness"]=round(range(r,.4,.8));
  }
  const tone=TONES[Math.floor(r()*TONES.length)]!;
  // One or two weapons: a melee weapon, a bow, or both (the combat has one
  // melee and one ranged slot). A tank always carries one heavy weapon.
  const melees=LAB_BUILD_MELEE[build];
  const melee=melees[Math.floor(r()*melees.length)]!;
  let loadout:LabLoadout;
  if(!BOW_BUILDS.has(build))loadout={melee,bow:false};
  else{
    const k=r();
    loadout=k<.45?{melee,bow:false}:k<.7?{bow:true}:{melee,bow:true};
  }
  const years=Math.round(makeHumanAgeYears(body["macro/age"]!));
  const weapons=[loadout.melee&&(loadout.melee.prop+(loadout.melee.shield?" + shield":"")),
    loadout.bow?"bow":undefined].filter(Boolean).join(", ");
  return Object.freeze({seed,build,body:Object.freeze(body),tone,loadout:Object.freeze(loadout),
    label:`${boss?"BOSS · ":""}${build}, ${years} years, ${weapons}`,boss});
}

/** The player: athletic and balanced, with the longbow and the sword. */
export const LAB_PLAYER_LOOK:LabFighterLook=Object.freeze({
  seed:0,build:"balanced",
  body:Object.freeze({"macro/sex":1,"macro/age":.5,"macro/muscle":.72,"macro/weight":.46,
    "macro/height":.6,"macro/proportions":.78}),
  tone:"golden",loadout:Object.freeze({melee:{prop:"sword" as const,shield:false},bow:true}),
  label:"player, athletic",
});

/** Which clip family presents a weapon look. */
export function labMeleeFamily(look:LabMeleeLook|undefined):LabFamily{
  if(!look)return "one-hand";
  if(look.shield)return "shield";
  return ["greatsword","battle-axe","war-hammer","gada"].includes(look.prop)?"two-hand":"one-hand";
}
/** The combat loadout (equipment ids) the opponent carries. */
export function labEnemyEquipment(loadout:LabLoadout):readonly string[]{
  return [...(loadout.melee?["rakshasa_sword"]:[]),...(loadout.bow?["rakshasa_bow"]:[])];
}
