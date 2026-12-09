import type {Motion} from "./AnimatedWarrior";

/**
 * C6.6 Lab integration, batch L1: which source clips present each combat
 * motion on the skinned character, and how their time is mapped onto the
 * combat's own action time. Presentation only: the combat sequence decides
 * when a strike lands; the clip is timed so its strike marker shows there.
 */
export type LabWeapon="sword"|"bow";

/** A clip in a motion's chain, with the markers that are matched to combat
 * cues (seconds into that clip). */
export interface LabClipRef {
  readonly id:string;
  /** Where the strike (or release) lands in this clip, seconds. */
  readonly strikes?:readonly number[];
}
export interface LabMotionSource {
  readonly clips:readonly LabClipRef[];
  /** The clip runs at its own speed and holds its last frame (reactions);
   * otherwise its strikes are matched to the combat's impacts. */
  readonly natural?:boolean;
}
export interface LabMotionTiming {
  /** Combat action length (ms): the motion's sequence duration. */
  readonly durationMs:number;
  /** Combat impact (or release) times (ms), in order. */
  readonly impactsMs:readonly number[];
}

/** Clip lengths and marker times (s), from the baked clips and manifests
 * (checked by tests/lab-skinned-warrior.test.ts against the files). */
export const LAB_CLIPS:Readonly<Record<string,{readonly file:string;readonly durationSeconds:number;
  readonly strikes:readonly number[]}>>=Object.freeze({
  "sword-shield-slash-1":{file:"mixamo-packs/sword-shield/sword-shield-slash-1",durationSeconds:1.5,strikes:[0.6]},
  "sword-shield-slash-3":{file:"mixamo-packs/sword-shield/sword-shield-slash-3",durationSeconds:1.5667,strikes:[0.8162]},
  "sword-shield-attack-3":{file:"mixamo-packs/sword-shield/sword-shield-attack-3",durationSeconds:1.7333,strikes:[0.7505]},
  "ual2-sword-regular-c":{file:"actions/ual2-sword-regular-c",durationSeconds:2,strikes:[0.65]},
  "ual2-sword-regular-combo":{file:"actions/ual2-sword-regular-combo",durationSeconds:3,strikes:[0.249,0.717,1.551]},
  "ual2-sword-block":{file:"actions/ual2-sword-block",durationSeconds:1.2333,strikes:[]},
  "ual1-roll":{file:"locomotion/traversal/ual1-roll",durationSeconds:1.4667,strikes:[]},
  "ual1-hit-chest":{file:"actions/ual1-hit-chest",durationSeconds:0.3333,strikes:[]},
  "ual1-hit-head":{file:"actions/ual1-hit-head",durationSeconds:0.4333,strikes:[]},
  "ual2-hit-knockback":{file:"actions/ual2-hit-knockback",durationSeconds:0.8333,strikes:[]},
  "sword-shield-impact-1":{file:"mixamo-packs/sword-shield/sword-shield-impact-1",durationSeconds:0.7,strikes:[]},
  "sword-shield-power-up":{file:"mixamo-packs/sword-shield/sword-shield-power-up",durationSeconds:2.3667,strikes:[0.4828]},
  "archer-draw-arrow-from-quiver":{file:"archery-actions/archer-draw-arrow-from-quiver",durationSeconds:1.0333,strikes:[]},
  "archer-bow-shot-release":{file:"combat-actions/archer-bow-shot-release",durationSeconds:0.8,strikes:[0.0336]},
});

const clip=(id:string):LabClipRef=>({id,strikes:LAB_CLIPS[id]?.strikes});
const SWORD:Readonly<Record<Motion,LabMotionSource>>={
  idle:{clips:[]},
  attack:{clips:[clip("sword-shield-slash-1")]},
  melee:{clips:[clip("sword-shield-slash-1")]},
  rapid_melee:{clips:[clip("ual2-sword-regular-c")]},
  heavy_melee:{clips:[clip("sword-shield-slash-3")]},
  windup:{clips:[clip("sword-shield-attack-3")]},
  flurry_melee:{clips:[clip("ual2-sword-regular-combo")]},
  feint_melee:{clips:[clip("sword-shield-slash-3")]},
  delayed_melee:{clips:[clip("sword-shield-attack-3")]},
  riposte:{clips:[clip("ual2-sword-regular-c")]},
  parry:{clips:[clip("ual2-sword-block")],natural:true},
  intercept:{clips:[clip("ual2-sword-block")],natural:true},
  dodge:{clips:[clip("ual1-roll")],natural:true},
  hit:{clips:[clip("ual1-hit-chest")],natural:true},
  hit_heavy:{clips:[clip("ual2-hit-knockback")],natural:true},
  hit_arm:{clips:[clip("sword-shield-impact-1")],natural:true},
  hit_head:{clips:[clip("ual1-hit-head")],natural:true},
  victory:{clips:[clip("sword-shield-power-up")],natural:true},
};
const BOW:Readonly<Record<Motion,LabMotionSource>>={
  ...SWORD,
  // The draw from the quiver, then the release at the combat's release cue.
  attack:{clips:[clip("archer-draw-arrow-from-quiver"),clip("archer-bow-shot-release")]},
  intercept:{clips:[clip("archer-bow-shot-release")]},
  parry:{clips:[clip("ual1-hit-chest")],natural:true},
};
export function labMotionSource(weapon:LabWeapon,motion:Motion):LabMotionSource{
  return (weapon==="bow"?BOW:SWORD)[motion];
}

/** Combat timing per motion when the caller gives none (from the legacy
 * proxy's clips and the combat sequences: ARCHERY_ATTACK releases at 715 ms,
 * MELEE_ATTACK strikes at 1450 ms, ...). */
export const LAB_DEFAULT_TIMING:Readonly<Record<Motion,LabMotionTiming>>=Object.freeze({
  idle:{durationMs:2000,impactsMs:[]},
  attack:{durationMs:1500,impactsMs:[715]},
  melee:{durationMs:2350,impactsMs:[1450]},
  rapid_melee:{durationMs:1190,impactsMs:[720]},
  heavy_melee:{durationMs:2750,impactsMs:[1850]},
  windup:{durationMs:2180,impactsMs:[1850]},
  flurry_melee:{durationMs:2160,impactsMs:[900,1080,1500]},
  feint_melee:{durationMs:2660,impactsMs:[2240]},
  delayed_melee:{durationMs:2860,impactsMs:[2400]},
  riposte:{durationMs:950,impactsMs:[560]},
  intercept:{durationMs:740,impactsMs:[370]},
  parry:{durationMs:730,impactsMs:[]},
  dodge:{durationMs:730,impactsMs:[]},
  hit:{durationMs:730,impactsMs:[]},
  hit_heavy:{durationMs:880,impactsMs:[]},
  hit_arm:{durationMs:720,impactsMs:[]},
  hit_head:{durationMs:760,impactsMs:[]},
  victory:{durationMs:1500,impactsMs:[]},
});

export const LAB_MOTIONS=Object.freeze(Object.keys(LAB_DEFAULT_TIMING) as Motion[]);

/** One point of the time map: action time (ms) ↔ chain time (s). */
export interface WarpAnchor {readonly ms:number;readonly s:number}
/**
 * Maps the motion's action time onto its clip chain (the clips end to end).
 * - Natural motions play at their own speed and hold their last frame.
 * - Otherwise the chain's strikes land on the combat's impacts, in order.
 *   Before the first strike the clip runs at its own speed, started late
 *   enough (holding its first frame meanwhile, while the attacker closes
 *   in), or sped up when the impact comes sooner than its windup. Between
 *   strikes it is stretched to fit; after the last it runs at its own speed
 *   and holds its end.
 * Pairs beyond the shorter list are ignored (a pattern with more hits than
 * the clip has strikes keeps the clip's own timing after its last strike).
 */
export function labWarp(source:LabMotionSource,timing:LabMotionTiming):readonly WarpAnchor[]{
  const lengths=source.clips.map(c=>LAB_CLIPS[c.id]?.durationSeconds??0);
  const total=lengths.reduce((a,b)=>a+b,0);
  if(total<=0)return [{ms:0,s:0}];
  if(source.natural)return [{ms:0,s:0},{ms:total*1000,s:total}];
  const strikes:number[]=[];
  let offset=0;
  source.clips.forEach((c,i)=>{for(const s of c.strikes??[])strikes.push(offset+s);offset+=lengths[i]!;});
  const n=Math.min(strikes.length,timing.impactsMs.length);
  if(!n)return [{ms:0,s:0},{ms:total*1000,s:total}];
  const anchors:WarpAnchor[]=[];
  const first=timing.impactsMs[0]!,lead=strikes[0]!*1000;
  if(first>=lead)anchors.push({ms:first-lead,s:0});
  else anchors.push({ms:0,s:0});
  for(let i=0;i<n;i++){
    const ms=timing.impactsMs[i]!,s=strikes[i]!;
    const last=anchors[anchors.length-1]!;
    // Keep the map increasing in both (a later impact never maps earlier).
    if(ms>last.ms&&s>last.s)anchors.push({ms,s});
  }
  const end=anchors[anchors.length-1]!;
  anchors.push({ms:end.ms+(total-end.s)*1000,s:total});
  return anchors;
}
/** Chain time (s) at action time `ms` (held at both ends). */
export function sampleWarp(anchors:readonly WarpAnchor[],ms:number):number{
  if(ms<=anchors[0]!.ms)return anchors[0]!.s;
  for(let i=1;i<anchors.length;i++){
    const a=anchors[i-1]!,b=anchors[i]!;
    if(ms<=b.ms)return a.s+(b.s-a.s)*(ms-a.ms)/Math.max(1e-9,b.ms-a.ms);
  }
  return anchors[anchors.length-1]!.s;
}
/** Which clip of the chain, and its own time, at chain time `s`. */
export function chainAt(source:LabMotionSource,s:number):{index:number;seconds:number}{
  let at=s;
  for(let i=0;i<source.clips.length;i++){
    const d=LAB_CLIPS[source.clips[i]!.id]?.durationSeconds??0;
    if(at<=d||i===source.clips.length-1)return {index:i,seconds:Math.max(0,Math.min(d,at))};
    at-=d;
  }
  return {index:0,seconds:0};
}
