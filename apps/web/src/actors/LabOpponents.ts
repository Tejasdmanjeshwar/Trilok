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
  /** Owner (16 Dec): a second one-handed weapon in the left hand instead
   * (sword, hand axe or mace; never with a shield). Rare. */
  readonly offhand?:MeleePropId;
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
  /** How the body is built (LAB_ARCHETYPES). */
  readonly archetype?:LabArchetype;
  /** Face and skull shape (the Studio's head morphology, 1 = neutral). */
  readonly shape?:Readonly<Record<string,number>>;
}
/**
 * C6.6 body variety (owner report: every opponent the same proportions).
 * Real builds, each with its own ranges on the full MakeHuman sliders
 * (weight, muscle, height from short to very tall) and the native shape
 * controls that make the build read (a belly, a V torso, a double chin):
 * the build class (tank, balanced, nimble) follows from it.
 */
export type LabArchetype="sumo"|"strongman"|"heavyset"|"athletic"|"muscular"|"dad-bod"|"tall"|"short"|
  "lean"|"wiry"|"lanky";
type Span=readonly [number,number];
interface ArchetypeShape{readonly build:LabBuild;readonly weight:Span;readonly muscle:Span;readonly height:Span;
  readonly native?:Readonly<Record<string,Span>>}
export const LAB_ARCHETYPES:Readonly<Record<LabArchetype,ArchetypeShape>>=Object.freeze({
  sumo:{build:"tank",weight:[.94,1],muscle:[.3,.55],height:[.2,.6],native:{
    "native/stomach/stomach-pregnant-decr-incr":[.6,1],"native/neck/neck-double-decr-incr":[.5,.9],
    "native/measure/measure-waist-circ-decr-incr":[.4,.8]}},
  strongman:{build:"tank",weight:[.8,1],muscle:[.75,1],height:[.55,.9],native:{
    "native/torso/torso-vshape-decr-incr":[.2,.5],"native/measure/measure-upperarm-circ-decr-incr":[.3,.6],
    "native/measure/measure-neck-circ-decr-incr":[.3,.6]}},
  heavyset:{build:"tank",weight:[.7,.86],muscle:[.25,.5],height:[.3,.75],native:{
    "native/stomach/stomach-pregnant-decr-incr":[.3,.6],"native/measure/measure-waist-circ-decr-incr":[.3,.6]}},
  athletic:{build:"balanced",weight:[.38,.52],muscle:[.7,.88],height:[.35,.8],native:{
    "native/torso/torso-vshape-decr-incr":[.2,.4]}},
  muscular:{build:"balanced",weight:[.5,.65],muscle:[.88,1],height:[.4,.85],native:{
    "native/torso/torso-vshape-decr-incr":[.4,.7],"native/torso/torso-muscle-pectoral-decr-incr":[.3,.6],
    "native/armslegs/l-upperarm-shoulder-muscle-decr-incr":[.3,.6],"native/armslegs/r-upperarm-shoulder-muscle-decr-incr":[.3,.6]}},
  "dad-bod":{build:"balanced",weight:[.58,.66],muscle:[.15,.4],height:[.25,.7],native:{
    "native/stomach/stomach-pregnant-decr-incr":[.2,.45],"native/stomach/stomach-tone-decr-incr":[-.6,-.2]}},
  tall:{build:"balanced",weight:[.4,.6],muscle:[.5,.8],height:[.85,.94]},
  short:{build:"balanced",weight:[.4,.64],muscle:[.45,.8],height:[0,.18]},
  lean:{build:"nimble",weight:[.05,.25],muscle:[.35,.65],height:[.25,.8]},
  wiry:{build:"nimble",weight:[.1,.35],muscle:[.5,.75],height:[0,.25]},
  lanky:{build:"nimble",weight:[.1,.3],muscle:[.3,.55],height:[.8,.93],native:{
    "native/torso/torso-scale-horiz-decr-incr":[-.3,0]}},
});
const ARCHETYPES_BY_BUILD=(b:LabBuild)=>(Object.keys(LAB_ARCHETYPES) as LabArchetype[]).filter(k=>LAB_ARCHETYPES[k].build===b);
/** The Studio's head morphology keys and their limits (character-core). */
const HEAD_SHAPE:Readonly<Record<string,Span>>=Object.freeze({
  skullWidth:[.9,1.1],skullHeight:[.93,1.07],forehead:[.93,1.07],brow:[.92,1.08],cheeks:[.92,1.08],
  jawWidth:[.91,1.09],chin:[.92,1.08],faceDepth:[.94,1.06],eyeSpacing:[.95,1.05],
});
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
/**
 * Owner (16 Dec): dual wielding is rare. A fighter with a one-handed weapon
 * and no shield takes a second one at this chance (its own random stream,
 * so every other part of a seed's opponent is unchanged); the pair is any
 * two of the light weapons (sword and axe, two swords, two maces...).
 * Never a heavy weapon.
 */
export const LAB_DUAL_WIELD={chance:.35,weapons:["sword","hand-axe","mace"] as readonly MeleePropId[]};
function dualWield(seed:number,melee:LabMeleeLook):LabMeleeLook{
  const w=LAB_DUAL_WIELD.weapons;
  if(melee.shield||!w.includes(melee.prop))return melee;
  const r=labRandom((seed^0x2d0a1b17)>>>0);
  if(r()>=LAB_DUAL_WIELD.chance)return melee;
  return {prop:melee.prop,shield:false,offhand:w[Math.floor(r()*w.length)]!};
}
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
  // The build's archetype and the face, from their own stream (the build
  // and the weapons keep their seeds).
  const shapeRandom=labRandom((seed^0x5a4e7b1d)>>>0);
  const kinds=ARCHETYPES_BY_BUILD(build);
  const archetype=kinds[Math.floor(shapeRandom()*kinds.length)]!;
  const kind=LAB_ARCHETYPES[archetype];
  // Mostly clearly female or male, sometimes in between.
  const sexRoll=r();
  const sex=sexRoll<.45?range(r,0,.15):sexRoll<.9?range(r,.85,1):range(r,.25,.75);
  // A boss of the same build: taller and more muscled (a tank boss a giant).
  const lift=(v:Span,by:number,top:number):Span=>[Math.min(top,v[0]+by),Math.min(top,v[1]+by)];
  const shape=boss?{weight:kind.weight,muscle:lift(kind.muscle,.15,1),height:lift(kind.height,.15,.97)}:kind;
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
  for(const [id,span] of Object.entries(kind.native??{}))body[id]=round(range(shapeRandom,span[0],span[1]));
  const face=Object.fromEntries(Object.entries(HEAD_SHAPE).map(([k,span])=>[k,round(range(shapeRandom,span[0],span[1]))]));
  const tone=TONES[Math.floor(r()*TONES.length)]!;
  // One or two weapons: a melee weapon, a bow, or both (the combat has one
  // melee and one ranged slot). A tank always carries one heavy weapon.
  const melees=LAB_BUILD_MELEE[build];
  const melee=dualWield(seed,melees[Math.floor(r()*melees.length)]!);
  let loadout:LabLoadout;
  if(!BOW_BUILDS.has(build))loadout={melee,bow:false};
  else{
    const k=r();
    loadout=k<.45?{melee,bow:false}:k<.7?{bow:true}:{melee,bow:true};
  }
  const years=Math.round(makeHumanAgeYears(body["macro/age"]!));
  const weapons=[loadout.melee&&(loadout.melee.prop+(loadout.melee.shield?" + shield":"")+
    (loadout.melee.offhand?" + "+loadout.melee.offhand:"")),
    loadout.bow?"bow":undefined].filter(Boolean).join(", ");
  return Object.freeze({seed,build,body:Object.freeze(body),tone,loadout:Object.freeze(loadout),
    label:`${boss?"BOSS · ":""}${build} (${archetype}), ${years} years, ${weapons}`,boss,archetype,
    shape:Object.freeze(face)});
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
  if(look.offhand)return "dual";
  return ["greatsword","battle-axe","war-hammer","gada"].includes(look.prop)?"two-hand":"one-hand";
}
/** The combat loadout (equipment ids) the opponent carries. */
/** 7a: the defences a fighter carries apart from its weapon: a shield's guard. */
export function labCarriedDefenses(look:LabFighterLook):readonly string[]{
  return look.loadout.melee?.shield?["shield_guard"]:[];
}
export function labEnemyEquipment(loadout:LabLoadout):readonly string[]{
  return [...(loadout.melee?["rakshasa_sword"]:[]),...(loadout.bow?["rakshasa_bow"]:[])];
}

/** The HUD's name for the weapon a fighter holds (owner: the HUD named a
 * greatsword while the opponent held a mace and shield). The combat's melee
 * equipment is shared by every melee prop, so the name comes from what the
 * body actually carries; a bow keeps the equipment's own name. */
export function labHeldWeaponName(look:LabFighterLook,equipmentId:string,equipmentLabel:string):string{
  const melee=look.loadout.melee;
  if(equipmentId.endsWith("bow")||!melee)return equipmentLabel;
  const name=melee.prop.split("-").map(w=>w[0]!.toUpperCase()+w.slice(1)).join(" ");
  const title=(id:string)=>id.split("-").map(w=>w[0]!.toUpperCase()+w.slice(1)).join(" ");
  return (look.boss?"Boss ":"Rakshasa ")+name+(melee.shield?" + Shield":"")+(melee.offhand?" + "+title(melee.offhand):"");
}

/** What a fighter trained with, by what it carries (stamina's nudge):
 * melee only, a bow only, or both. */
export function labDiscipline(look:LabFighterLook):"melee"|"mixed"|"ranged"{
  const {melee,bow}=look.loadout;
  return bow?(melee?"mixed":"ranged"):"melee";
}

/** How fast a melee weapon lets its fighter run someone down (x a run's
 * pace; @trilok/combat-ai PURSUIT): light blades fastest, heavy two-handed
 * weapons slowest; a shield slows any of them (shieldPace). Data, tunable. */
export const MELEE_PACE:Readonly<Record<MeleePropId,number>>={
  sword:1,"hand-axe":.97,mace:.92,"battle-axe":.86,greatsword:.84,gada:.82,"war-hammer":.8,
};
export const MELEE_SHIELD_PACE=.9;
export function meleePace(look:LabFighterLook):number{
  const melee=look.loadout.melee;
  return melee?MELEE_PACE[melee.prop]*(melee.shield?MELEE_SHIELD_PACE:1):1;
}
