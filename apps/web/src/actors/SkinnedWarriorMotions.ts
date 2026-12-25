import type {Motion} from "./AnimatedWarrior";

/**
 * C6.6 Lab integration, batch L1: which source clips present each combat
 * motion on the skinned character, and how their time is mapped onto the
 * combat's own action time. Presentation only: the combat sequence decides
 * when a strike lands; the clip is timed so its strike marker shows there.
 */

/** A clip in a motion's chain, with the markers that are matched to combat
 * cues (seconds into that clip). */
export interface LabClipRef {
  readonly id:string;
  /** Where the strike (or release) lands in this clip, seconds. */
  readonly strikes?:readonly number[];
  /** C6.6 Phase 5: a feint: the clip is broken off here (s), before its
   * strike, and the chain goes on into the real one. */
  readonly untilSeconds?:number;
  /** Natural chains (a fall, then getting up): where the clip begins (s). */
  readonly fromSeconds?:number;
  /** Natural chains: this clip's own speed on top of the chain's, and how
   * long the pose before it is held (ms). */
  readonly rate?:number;
  readonly waitMs?:number;
}
/** How long a clip runs in its chain (s): to its break-off when a feint. */
export function labClipLength(ref:LabClipRef):number{
  const clip=LAB_CLIPS[ref.id];
  return Math.max(0,(ref.untilSeconds??clip?.endSeconds??clip?.durationSeconds??0)-(ref.fromSeconds??0));
}
/** Tunable: a feint breaks its swing off this long before the strike it
 * shows would land (s), the blade already committed and coming. */
export const FEINT_CONFIG={breakLeadSeconds:.12};
/**
 * C6.6 Phase 5: a feint's motion: a real strike clip (`lead`) begun as if
 * to land, broken off FEINT_CONFIG.breakLeadSeconds before its strike, then
 * the real one. Its break-off is matched to the move's feint cue.
 */
export function labFeintSource(lead:string,real:LabMotionSource):LabMotionSource{
  const strike=LAB_CLIPS[lead]?.strikes[0]??.5;
  return {clips:[{id:lead,strikes:[],untilSeconds:Math.max(.15,strike-FEINT_CONFIG.breakLeadSeconds)},...real.clips]};
}
/** Heavy hits made for the head: only a heavy blow to the head shows them. */
export const LAB_BIG_HEAD_HITS:readonly string[]=["hit-big-hit-to-head-1","hit-big-hit-to-head-2","hit-big-hit-to-head-3"];
/** Physics stage 2: hit-pack clips are authored unarmed (a boxer's guard):
 * the arms keep the fighter's own guard over them (weapon in hand). */
export const LAB_KEEP_ARMS:ReadonlySet<string>=new Set(["hit-receiving-an-uppercut",
  "hit-rib-hit","hit-stomach-hit","hit-kidney-hit","hit-head-hit","hit-big-rib-hit","hit-big-stomach-hit",
  "hit-hit-to-body-1","hit-hit-to-body-2","hit-big-kidney-hit",...LAB_BIG_HEAD_HITS,"longbow-dodge-left","longbow-dodge-right"]);
/**
 * Owner (16 Dec): the dodge for a shot is not the run a blade's sidestep is.
 * A shot at the head is slipped: the body bends off its line (the dodge
 * pack's lean, which sways the hips 0.15 m and comes back: it does not
 * step). A shot below the head is stepped out of: the first stride of a
 * side dodge (longbow-dodge-*: 0.24-0.33 m in its first 0.2 s, 1.9 m in
 * all), cut where the step is done, the fighter's own arms kept. The same
 * short step answers a blade dodged late (graded partial).
 */
export const LAB_SHORT_DODGES=Object.freeze({
  slip:Object.freeze({left:"dodge-left",right:"dodge-right",startSeconds:.1,rate:1.5}),
  step:Object.freeze({left:"longbow-dodge-left",right:"longbow-dodge-right"}),
});
export interface LabMotionSource {
  readonly clips:readonly LabClipRef[];
  /** The clip runs at its own speed and holds its last frame (reactions);
   * otherwise its strikes are matched to the combat's impacts. */
  readonly natural?:boolean;
  /** Loops (idles): sampled modulo its length. */
  readonly loop?:boolean;
  /** Natural motions: playback speed (1 = the clip's own). */
  readonly rate?:number;
  /** Drawn back to here (s) over this much longer (ms) than the clip takes:
   * a quick blow is seen coming, and is still quick. */
  readonly coil?:{readonly seconds:number;readonly ms:number};
  /** Natural motions: where the clip starts (s). R4: defences skip their
   * anticipation, so the evade or guard shows on the press. */
  readonly startSeconds?:number;
  /** Dodges: which way the body travels (the presenter moves the root). */
  readonly travel?:"side"|"left"|"right"|"back"|"short"|"jump";
  /** 6c close-out: a jump's tier (which bodies can make it, JUMP_ABILITY). */
  readonly jump?:"hop"|"athletic";
  /** Owner (16 Dec): only for these weapons in hand (a combo authored for
   * one weapon: a club's swings are not a greatsword's). Omitted: any. */
  readonly props?:readonly string[];
}
export interface LabMotionTiming {
  readonly swingRate?:number;
  readonly recoveryScale?:number;
  /** Combat action length (ms): the motion's sequence duration. */
  readonly durationMs:number;
  /** Combat impact (or release) times (ms), in order. */
  readonly impactsMs:readonly number[];
  /** A feint's break-off times (ms), matched to its broken-off clips. */
  readonly feintsMs?:readonly number[];
}

/** Clip lengths and marker times (s), from the baked clips and manifests
 * (checked by tests/lab-skinned-warrior.test.ts against the files). Combo
 * clips carry the swing peaks measured in the animation audit, one per hit.
 * A strike is where the posed weapon cuts through a body ahead, measured
 * on the body (tests/strike-markers.test.ts), not the manifest's marker:
 * the two-handed ones marked the top of the wind-up, 0.1-0.2 s before the
 * cut, so the blow was judged with the blade still behind the shoulder. */
export interface LabClipEntry{readonly file:string;readonly durationSeconds:number;
  readonly strikes:readonly number[];
  /** A left/right mirror of this clip, made on the body (C6.6 dodges). */
  readonly mirrorOf?:string;
  /** Played to here (s), not to its end: a combo's blow the move has no
   * hit for is left out (the body blends on from here). */
  readonly endSeconds?:number;
  /** Strikes (by index) the left hand makes; a mirrored clip's all are. */
  readonly leftStrikes?:readonly number[]}
const CLIPS:Readonly<Record<string,LabClipEntry>>={
  "dodge-left":{file:"mixamo-packs/dodge/dodge-right",durationSeconds:1.4333,strikes:[],mirrorOf:"dodge-right"},
  "sword-shield-slash-1":{file:"mixamo-packs/sword-shield/sword-shield-slash-1",durationSeconds:1.5,strikes:[0.6]},
  "sword-shield-slash-2":{file:"mixamo-packs/sword-shield/sword-shield-slash-2",durationSeconds:3.5333,strikes:[0.7,1.23]},
  "sword-shield-slash-3":{file:"mixamo-packs/sword-shield/sword-shield-slash-3",durationSeconds:1.5667,strikes:[0.8163]},
  "sword-shield-slash-5":{file:"mixamo-packs/sword-shield/sword-shield-slash-5",durationSeconds:1.3667,strikes:[0.5836]},
  "sword-shield-attack-1":{file:"mixamo-packs/sword-shield/sword-shield-attack-1",durationSeconds:2.3333,strikes:[1.17]},
  "sword-shield-attack-2":{file:"mixamo-packs/sword-shield/sword-shield-attack-2",durationSeconds:1.3,strikes:[0.6162]},
  "sword-shield-attack-3":{file:"mixamo-packs/sword-shield/sword-shield-attack-3",durationSeconds:1.7333,strikes:[0.7505]},
  "sword-shield-block-1":{file:"mixamo-packs/sword-shield/sword-shield-block-1",durationSeconds:0.5667,strikes:[]},
  "sword-shield-block-2":{file:"mixamo-packs/sword-shield/sword-shield-block-2",durationSeconds:0.5,strikes:[]},
  "sword-shield-impact-1":{file:"mixamo-packs/sword-shield/sword-shield-impact-1",durationSeconds:0.7,strikes:[]},
  "sword-shield-impact-2":{file:"mixamo-packs/sword-shield/sword-shield-impact-2",durationSeconds:0.9667,strikes:[]},
  "sword-shield-impact-3":{file:"mixamo-packs/sword-shield/sword-shield-impact-3",durationSeconds:0.7,strikes:[]},
  "sword-shield-power-up":{file:"mixamo-packs/sword-shield/sword-shield-power-up",durationSeconds:2.3667,strikes:[0.4828]},
  "sword-shield-idle-1":{file:"mixamo-packs/sword-shield/sword-shield-idle-1",durationSeconds:3.6,strikes:[]},
  "sword-shield-block-idle":{file:"mixamo-packs/sword-shield/sword-shield-block-idle",durationSeconds:1.3667,strikes:[]},
  "sword-shield-idle-2":{file:"mixamo-packs/sword-shield/sword-shield-idle-2",durationSeconds:7.4333,strikes:[]},
  "sword-shield-idle-3":{file:"mixamo-packs/sword-shield/sword-shield-idle-3",durationSeconds:8.6667,strikes:[]},
  "sword-shield-idle-4":{file:"mixamo-packs/sword-shield/sword-shield-idle-4",durationSeconds:2.5,strikes:[]},
  "sword-shield-death-1":{file:"mixamo-packs/sword-shield/sword-shield-death-1",durationSeconds:2.3,strikes:[]},
  "sword-shield-death-2":{file:"mixamo-packs/sword-shield/sword-shield-death-2",durationSeconds:3.9,strikes:[]},
  "greatsword-slash-1":{file:"mixamo-packs/greatsword/greatsword-slash-1",durationSeconds:1.2667,strikes:[0.65]},
  "greatsword-slash-2":{file:"mixamo-packs/greatsword/greatsword-slash-2",durationSeconds:3.5333,strikes:[0.84,1.775]},
  "greatsword-slash-3":{file:"mixamo-packs/greatsword/greatsword-slash-3",durationSeconds:1.8333,strikes:[0.95]},
  "greatsword-slash-5":{file:"mixamo-packs/greatsword/greatsword-slash-5",durationSeconds:1.4333,strikes:[0.48]},
  "greatsword-high-spin-attack":{file:"mixamo-packs/greatsword/greatsword-high-spin-attack",durationSeconds:1.8667,strikes:[1.135]},
  "greatsword-jump-attack":{file:"mixamo-packs/greatsword/greatsword-jump-attack",durationSeconds:2.1667,strikes:[1.11]},
  "greatsword-slide-attack":{file:"mixamo-packs/greatsword/greatsword-slide-attack",durationSeconds:2.1333,strikes:[1.28]},
  "axe-run-jump-attack":{file:"mixamo-packs/axe/axe-run-jump-attack",durationSeconds:3.6667,strikes:[1.74]},
  "greatsword-blocking-1":{file:"mixamo-packs/greatsword/greatsword-blocking-1",durationSeconds:0.5,strikes:[]},
  "greatsword-blocking-2":{file:"mixamo-packs/greatsword/greatsword-blocking-2",durationSeconds:0.9667,strikes:[]},
  "greatsword-blocking-3":{file:"mixamo-packs/greatsword/greatsword-blocking-3",durationSeconds:0.5,strikes:[]},
  "greatsword-impact-1":{file:"mixamo-packs/greatsword/greatsword-impact-1",durationSeconds:0.8667,strikes:[]},
  "greatsword-impact-2":{file:"mixamo-packs/greatsword/greatsword-impact-2",durationSeconds:1.2,strikes:[]},
  "greatsword-impact-3":{file:"mixamo-packs/greatsword/greatsword-impact-3",durationSeconds:1.2667,strikes:[]},
  "greatsword-impact-4":{file:"mixamo-packs/greatsword/greatsword-impact-4",durationSeconds:0.6667,strikes:[]},
  "greatsword-impact-5":{file:"mixamo-packs/greatsword/greatsword-impact-5",durationSeconds:0.9667,strikes:[]},
  "greatsword-power-up":{file:"mixamo-packs/greatsword/greatsword-power-up",durationSeconds:3.1,strikes:[2.3839]},
  "greatsword-idle-1":{file:"mixamo-packs/greatsword/greatsword-idle-1",durationSeconds:2,strikes:[]},
  "greatsword-idle-2":{file:"mixamo-packs/greatsword/greatsword-idle-2",durationSeconds:2.9,strikes:[]},
  "greatsword-idle-3":{file:"mixamo-packs/greatsword/greatsword-idle-3",durationSeconds:3.6,strikes:[]},
  "greatsword-idle-4":{file:"mixamo-packs/greatsword/greatsword-idle-4",durationSeconds:3.7,strikes:[]},
  "greatsword-idle-5":{file:"mixamo-packs/greatsword/greatsword-idle-5",durationSeconds:7.5,strikes:[]},
  "greatsword-death-1":{file:"mixamo-packs/greatsword/greatsword-death-1",durationSeconds:2.4,strikes:[]},
  "greatsword-death-2":{file:"mixamo-packs/greatsword/greatsword-death-2",durationSeconds:2.5,strikes:[]},
  "axe-horizontal":{file:"mixamo-packs/axe/axe-horizontal",durationSeconds:2.4,strikes:[0.9504]},
  "axe-360-low":{file:"mixamo-packs/axe/axe-360-low",durationSeconds:2.5,strikes:[0.985]},
  "axe-360-high":{file:"mixamo-packs/axe/axe-360-high",durationSeconds:3.1667,strikes:[1.0513]},
  "axe-downward":{file:"mixamo-packs/axe/axe-downward",durationSeconds:2.2667,strikes:[0.845]},
  "axe-combo-attack-2":{file:"mixamo-packs/axe/axe-combo-attack-2",durationSeconds:4.2,strikes:[1.02,1.625]},
  "axe-combo-attack-3":{file:"mixamo-packs/axe/axe-combo-attack-3",durationSeconds:2.7333,strikes:[1.01,1.66]},
  "axe-block-react-large":{file:"mixamo-packs/axe/axe-block-react-large",durationSeconds:1,strikes:[]},
  "axe-react-large-from-left":{file:"mixamo-packs/axe/axe-react-large-from-left",durationSeconds:1,strikes:[]},
  "axe-react-large-from-right":{file:"mixamo-packs/axe/axe-react-large-from-right",durationSeconds:1.7,strikes:[]},
  "axe-react-large-gut":{file:"mixamo-packs/axe/axe-react-large-gut",durationSeconds:1.4667,strikes:[]},
  // Physics stage 2: the stepping reaction (three steps back, standing).
  "hit-receiving-an-uppercut":{file:"mixamo-packs/hit/hit-receiving-an-uppercut",durationSeconds:1.6667,strikes:[]},
  "axe-taunt-battlecry":{file:"mixamo-packs/axe/axe-taunt-battlecry",durationSeconds:2.8333,strikes:[]},
  "axe-taunt-chest-thump":{file:"mixamo-packs/axe/axe-taunt-chest-thump",durationSeconds:2.5333,strikes:[]},
  "axe-idle":{file:"mixamo-packs/axe/axe-idle",durationSeconds:1.8,strikes:[]},
  "axe-block-idle":{file:"mixamo-packs/axe/axe-block-idle",durationSeconds:1.6667,strikes:[]},
  // C6.6 walking: each weapon pack's combat locomotion (LAB_LOCOMOTION_SETS).
  "axe-run-back":{file:"mixamo-packs/axe/axe-run-back",durationSeconds:0.8,strikes:[]},
  "axe-run-forward":{file:"mixamo-packs/axe/axe-run-forward",durationSeconds:0.7333,strikes:[]},
  "axe-unarmed-run-back":{file:"mixamo-packs/axe/axe-unarmed-run-back",durationSeconds:0.7667,strikes:[]},
  "axe-unarmed-walk-back":{file:"mixamo-packs/axe/axe-unarmed-walk-back",durationSeconds:1.3,strikes:[]},
  "axe-walk-back":{file:"mixamo-packs/axe/axe-walk-back",durationSeconds:1.3667,strikes:[]},
  "axe-walk-forward":{file:"mixamo-packs/axe/axe-walk-forward",durationSeconds:1.3333,strikes:[]},
  "axe-walk-left":{file:"mixamo-packs/axe/axe-walk-left",durationSeconds:1.2333,strikes:[]},
  "axe-walk-right":{file:"mixamo-packs/axe/axe-walk-right",durationSeconds:1.2667,strikes:[]},
  "greatsword-run-1":{file:"mixamo-packs/greatsword/greatsword-run-1",durationSeconds:0.7333,strikes:[]},
  "greatsword-run-2":{file:"mixamo-packs/greatsword/greatsword-run-2",durationSeconds:0.6,strikes:[]},
  "greatsword-strafe-1":{file:"mixamo-packs/greatsword/greatsword-strafe-1",durationSeconds:1.1,strikes:[]},
  "greatsword-strafe-2":{file:"mixamo-packs/greatsword/greatsword-strafe-2",durationSeconds:1.1667,strikes:[]},
  "greatsword-strafe-3":{file:"mixamo-packs/greatsword/greatsword-strafe-3",durationSeconds:0.5667,strikes:[]},
  "greatsword-strafe-4":{file:"mixamo-packs/greatsword/greatsword-strafe-4",durationSeconds:0.6333,strikes:[]},
  "greatsword-walk-1":{file:"mixamo-packs/greatsword/greatsword-walk-1",durationSeconds:1.3667,strikes:[]},
  "greatsword-walk-2":{file:"mixamo-packs/greatsword/greatsword-walk-2",durationSeconds:1.3,strikes:[]},
  "locomotion-left-strafe":{file:"mixamo-packs/locomotion/locomotion-left-strafe",durationSeconds:0.6667,strikes:[]},
  "locomotion-left-strafe-walking":{file:"mixamo-packs/locomotion/locomotion-left-strafe-walking",durationSeconds:1.0333,strikes:[]},
  "locomotion-right-strafe":{file:"mixamo-packs/locomotion/locomotion-right-strafe",durationSeconds:0.6333,strikes:[]},
  "locomotion-right-strafe-walking":{file:"mixamo-packs/locomotion/locomotion-right-strafe-walking",durationSeconds:1.0333,strikes:[]},
  "locomotion-running":{file:"mixamo-packs/locomotion/locomotion-running",durationSeconds:0.7,strikes:[]},
  "locomotion-walking":{file:"mixamo-packs/locomotion/locomotion-walking",durationSeconds:1.0333,strikes:[]},
  "sword-shield-run-1":{file:"mixamo-packs/sword-shield/sword-shield-run-1",durationSeconds:0.7,strikes:[]},
  "sword-shield-run-2":{file:"mixamo-packs/sword-shield/sword-shield-run-2",durationSeconds:0.5333,strikes:[]},
  "sword-shield-strafe-1":{file:"mixamo-packs/sword-shield/sword-shield-strafe-1",durationSeconds:1.1333,strikes:[]},
  "sword-shield-strafe-2":{file:"mixamo-packs/sword-shield/sword-shield-strafe-2",durationSeconds:1.3,strikes:[]},
  "sword-shield-strafe-3":{file:"mixamo-packs/sword-shield/sword-shield-strafe-3",durationSeconds:0.6667,strikes:[]},
  "sword-shield-strafe-4":{file:"mixamo-packs/sword-shield/sword-shield-strafe-4",durationSeconds:0.7,strikes:[]},
  "sword-shield-walk-1":{file:"mixamo-packs/sword-shield/sword-shield-walk-1",durationSeconds:1.1,strikes:[]},
  "sword-shield-walk-2":{file:"mixamo-packs/sword-shield/sword-shield-walk-2",durationSeconds:1.2667,strikes:[]},
  "axe-idle-looking-1":{file:"mixamo-packs/axe/axe-idle-looking-1",durationSeconds:11.2667,strikes:[]},
  "axe-idle-looking-2":{file:"mixamo-packs/axe/axe-idle-looking-2",durationSeconds:7.6667,strikes:[]},
  "ual2-sword-regular-a":{file:"actions/ual2-sword-regular-a",durationSeconds:0.4333,strikes:[0.25]},
  "ual2-sword-regular-b":{file:"actions/ual2-sword-regular-b",durationSeconds:0.5333,strikes:[0.2501]},
  "ual2-sword-regular-c":{file:"actions/ual2-sword-regular-c",durationSeconds:2,strikes:[0.67]},
  "ual2-sword-regular-combo":{file:"actions/ual2-sword-regular-combo",durationSeconds:3,strikes:[0.249,0.717,1.551]},
  "ual2-sword-block":{file:"actions/ual2-sword-block",durationSeconds:1.2333,strikes:[]},
  // (Out of a run, along the ground, and up again: a weapon taken in passing.)
  "ual2-slide-start":{file:"locomotion/traversal/ual2-slide-start",durationSeconds:.8333,strikes:[]},
  "ual2-slide-loop":{file:"locomotion/traversal/ual2-slide-loop",durationSeconds:2,strikes:[]},
  "ual2-slide-exit":{file:"locomotion/traversal/ual2-slide-exit",durationSeconds:.5,strikes:[]},
  "ual1-roll":{file:"locomotion/traversal/ual1-roll",durationSeconds:1.4667,strikes:[]},
  "ual1-hit-chest":{file:"actions/ual1-hit-chest",durationSeconds:0.3333,strikes:[]},
  "ual1-hit-head":{file:"actions/ual1-hit-head",durationSeconds:0.4333,strikes:[]},
  "ual2-hit-knockback":{file:"actions/ual2-hit-knockback",durationSeconds:0.8333,strikes:[]},
  "ual1-death01":{file:"actions/ual1-death01",durationSeconds:2.4,strikes:[]},
  "archer-draw-arrow-from-quiver":{file:"archery-actions/archer-draw-arrow-from-quiver",durationSeconds:1.0333,strikes:[]},
  "archer-bow-shot-release":{file:"combat-actions/archer-bow-shot-release",durationSeconds:0.8,strikes:[0.0336]},
  "archer-bow-idle-01":{file:"combat/archer-bow-idle-01",durationSeconds:1.3333,strikes:[]},
  "archer-bow-idle-02":{file:"combat/archer-bow-idle-02",durationSeconds:1.3333,strikes:[]},
  // Mixamo dodges (Dodge pack, C6.6 phase A): the torso sways right in
  // place; a hop back about 2.3 m; a duck low and away to the right.
  "dodge-right":{file:"mixamo-packs/dodge/dodge-right",durationSeconds:1.4333,strikes:[]},
  "longbow-dodge-left":{file:"mixamo-packs/longbow/longbow-dodge-left",durationSeconds:.9667,strikes:[]},
  "longbow-dodge-right":{file:"mixamo-packs/longbow/longbow-dodge-right",durationSeconds:.9667,strikes:[]},
  "dodge-back":{file:"mixamo-packs/dodge/dodge-back",durationSeconds:2.6667,strikes:[]},
  "sword-shield-crouch":{file:"mixamo-packs/sword-shield/sword-shield-crouch",durationSeconds:0.5667,strikes:[]},
  "sword-shield-crouching-1":{file:"mixamo-packs/sword-shield/sword-shield-crouching-1",durationSeconds:0.5,strikes:[]},
  // 6c close-out: in-place jumps over a low blade (hips, source: the hop
  // up 0.40 m at 0.30 s, off the ground 0.13-0.63 s; the athletic jump up
  // 0.52 m at 0.50 s, off 0.17-0.77 s). The others crouch too long first.
  // 6c close-out: the longbow pack's held aim (baked drawn, nock at 0;
  // Studio-checked: string at the draw fingers, arrow through the rest).
  "longbow-aim-overdraw":{file:"mixamo-packs/longbow/longbow-aim-overdraw",durationSeconds:3.6667,strikes:[]},
  // 6d stage C: the pack's aim walks (loops, baked drawn: nock at 0) and the
  // release out of the held aim (nock 0, release 0.15 s; Studio-checked, see
  // "Prop-specific clip intake" in the C6.6 review).
  "longbow-aim-walk-forward":{file:"mixamo-packs/longbow/longbow-aim-walk-forward",durationSeconds:1.2,strikes:[]},
  "longbow-aim-walk-back":{file:"mixamo-packs/longbow/longbow-aim-walk-back",durationSeconds:1.4667,strikes:[]},
  "longbow-aim-walk-left":{file:"mixamo-packs/longbow/longbow-aim-walk-left",durationSeconds:1.2,strikes:[]},
  "longbow-aim-walk-right":{file:"mixamo-packs/longbow/longbow-aim-walk-right",durationSeconds:1.3,strikes:[]},
  "longbow-aim-recoil":{file:"mixamo-packs/longbow/longbow-aim-recoil",durationSeconds:.7,strikes:[.15]},
  // 6c close-out: crouched guards, blended into the legs for a lowered
  // stance (LAB_LOW_STANCE): hips 0.43 m (axe) and 0.59 m (shield) down.
  "axe-crouch-idle":{file:"mixamo-packs/axe/axe-crouch-idle",durationSeconds:1.6667,strikes:[]},
  "sword-shield-crouch-idle":{file:"mixamo-packs/sword-shield/sword-shield-crouch-idle",durationSeconds:2.4,strikes:[]},
  "greatsword-jump-2":{file:"mixamo-packs/greatsword/greatsword-jump-2",durationSeconds:.9,strikes:[]},
  "sword-shield-jump-2":{file:"mixamo-packs/sword-shield/sword-shield-jump-2",durationSeconds:.9667,strikes:[]},
  // Phase 4: front kicks (the packs' own). Strike: the kicking toe's
  // farthest reach ahead, measured on the posed body (60 Hz samples).
  "sword-shield-kick":{file:"mixamo-packs/sword-shield/sword-shield-kick",durationSeconds:1.2,strikes:[0.617]},
  "greatsword-kick-1":{file:"mixamo-packs/greatsword/greatsword-kick-1",durationSeconds:1.5,strikes:[0.617]},
  "greatsword-kick-2":{file:"mixamo-packs/greatsword/greatsword-kick-2",durationSeconds:1.7333,strikes:[0.783]},
  "axe-kick-1":{file:"mixamo-packs/axe/axe-kick-1",durationSeconds:1.8667,strikes:[0.767]},
  "axe-kick-2":{file:"mixamo-packs/axe/axe-kick-2",durationSeconds:1.4,strikes:[0.8]},
  // Owner (25 Dec): thrusts (LAB_THRUSTS): the point levelled and driven
  // straight ahead (measured with a sword and a greatsword: 22 m/s along the
  // blade, the tip out to 1.69 m and 1.74 m, and held there 0.3 s).
  "melee-attack-1h-right":{file:"combat-actions/melee-attack-1h-right",durationSeconds:1.1,strikes:[.3]},
  "melee-attack-polearm":{file:"combat-actions/melee-attack-polearm",durationSeconds:1.3667,strikes:[.4]},
  // C6.6 6c (owner, 15 Dec): the longbow pack's deaths (for one-handed
  // fighters: the bow-held clips are out, see LAB_LOCOMOTION_SETS).
  // C6.6 6c: the archer's escape roll (a dive and roll holding the bow,
  // 3.61 m in 1.63 s on the source).
  "longbow-dive-forward":{file:"mixamo-packs/longbow/longbow-dive-forward",durationSeconds:1.6333,strikes:[]},
  "longbow-death-backward-1":{file:"mixamo-packs/longbow/longbow-death-backward-1",durationSeconds:3.0667,strikes:[]},
  "longbow-death-forward-1":{file:"mixamo-packs/longbow/longbow-death-forward-1",durationSeconds:3.1667,strikes:[]},
  // Owner (16 Dec): the Combo pack (owner's FBX). Strikes: the weapon hand's
  // speed peaks with the hand out in front of the hips (60 Hz, on the
  // source). One-hand club: blows at 0.65, 1.30, 2.22 and 2.73 s; it is
  // played to 2.5 s (three blows, a combo is three hits). Twin weapons:
  // left 0.73, right 1.15, both 1.78 s. Two-hand sword: 0.63, 1.27, 2.20
  // (the hands' second peak at 1.53 s is the same cut carried through).
  // Two-hand club: three heavy blows at 1.45, 2.82 and 3.90 s.
  "combo-one-hand-club":{file:"mixamo-packs/combo/combo-one-hand-club",durationSeconds:3.6333,strikes:[0.65,1.3,2.22],endSeconds:2.5},
  "combo-dual-weapon":{file:"mixamo-packs/combo/combo-dual-weapon",durationSeconds:3.6333,strikes:[0.73,1.15,1.78],
    // Measured: the left arm drives the first and third blow.
    leftStrikes:[0,2]},
  "combo-two-hand-sword":{file:"mixamo-packs/combo/combo-two-hand-sword",durationSeconds:3.2667,strikes:[0.65,1.33],endSeconds:1.95},
  "combo-two-hand-club":{file:"mixamo-packs/combo/combo-two-hand-club",durationSeconds:5.4333,strikes:[1.54,2.86,3.93]},
  // Owner (24 Dec): moves made on the run (LAB_TRAVERSAL), the injured gait
  // (LAB_INJURED) and hits by the part struck. Hips, source: the running
  // jumps rise 0.57 m (athletic) and 0.15 m (low); the roll is lowest at
  // 0.75 s, on its feet again by 1.2 s.
  "sword-shield-jump-1":{file:"mixamo-packs/sword-shield/sword-shield-jump-1",durationSeconds:.8333,strikes:[]},
  "greatsword-jump-1":{file:"mixamo-packs/greatsword/greatsword-jump-1",durationSeconds:.6333,strikes:[]},
  "injured-run-jump":{file:"mixamo-packs/injured/injured-run-jump",durationSeconds:.7333,strikes:[]},
  // Weapons put away, drawn and picked up; the empty-handed fighter's blows
  // (WeaponCarry). A step off an edge, on purpose.
  "sword-shield-draw-1":{file:"mixamo-packs/sword-shield/sword-shield-draw-1",durationSeconds:0.5,strikes:[]},
  "sword-shield-draw-2":{file:"mixamo-packs/sword-shield/sword-shield-draw-2",durationSeconds:0.7667,strikes:[]},
  "sword-shield-sheathe-1":{file:"mixamo-packs/sword-shield/sword-shield-sheathe-1",durationSeconds:1.2667,strikes:[]},
  "sword-shield-sheathe-2":{file:"mixamo-packs/sword-shield/sword-shield-sheathe-2",durationSeconds:0.8,strikes:[]},
  "greatsword-draw-1":{file:"mixamo-packs/greatsword/greatsword-draw-1",durationSeconds:0.4667,strikes:[]},
  "greatsword-draw-2":{file:"mixamo-packs/greatsword/greatsword-draw-2",durationSeconds:0.7667,strikes:[]},
  "axe-disarm-over-shoulder":{file:"mixamo-packs/axe/axe-disarm-over-shoulder",durationSeconds:1.6333,strikes:[]},
  "longbow-equip-bow":{file:"mixamo-packs/longbow/longbow-equip-bow",durationSeconds:0.9,strikes:[]},
  "longbow-disarm-bow":{file:"mixamo-packs/longbow/longbow-disarm-bow",durationSeconds:1.1,strikes:[]},
  "getup-lifting":{file:"mixamo-packs/getup/getup-lifting",durationSeconds:7.2,strikes:[]},
  "ual1-punch-jab":{file:"actions/ual1-punch-jab",durationSeconds:0.8667,strikes:[.1499]},
  "longbow-fall-a-loop":{file:"mixamo-packs/longbow/longbow-fall-a-loop",durationSeconds:1.0667,strikes:[]},
  "sword-shield-draw-1-mirror":{file:"mixamo-packs/sword-shield/sword-shield-draw-1",durationSeconds:0.5,strikes:[],mirrorOf:"sword-shield-draw-1"},
  "sword-shield-draw-2-mirror":{file:"mixamo-packs/sword-shield/sword-shield-draw-2",durationSeconds:0.7667,strikes:[],mirrorOf:"sword-shield-draw-2"},
  "sword-shield-sheathe-1-mirror":{file:"mixamo-packs/sword-shield/sword-shield-sheathe-1",durationSeconds:1.2667,strikes:[],mirrorOf:"sword-shield-sheathe-1"},
  "sword-shield-sheathe-2-mirror":{file:"mixamo-packs/sword-shield/sword-shield-sheathe-2",durationSeconds:0.8,strikes:[],mirrorOf:"sword-shield-sheathe-2"},
  "getup-lifting-mirror":{file:"mixamo-packs/getup/getup-lifting",durationSeconds:7.2,strikes:[],mirrorOf:"getup-lifting"},
  "axe-unarmed-idle":{file:"mixamo-packs/axe/axe-unarmed-idle",durationSeconds:1.8,strikes:[]},
  "adventure-hard-landing":{file:"mixamo-packs/adventure/adventure-hard-landing",durationSeconds:2,strikes:[]},
  "adventure-falling-idle":{file:"mixamo-packs/adventure/adventure-falling-idle",durationSeconds:.7,strikes:[]},
  "adventure-falling-to-roll":{file:"mixamo-packs/adventure/adventure-falling-to-roll",durationSeconds:1.4667,strikes:[]},
  "longbow-dodge-forward":{file:"mixamo-packs/longbow/longbow-dodge-forward",durationSeconds:1,strikes:[]},
  "injured-walk":{file:"mixamo-packs/injured/injured-walk",durationSeconds:1.6333,strikes:[]},
  "injured-run":{file:"mixamo-packs/injured/injured-run",durationSeconds:.6333,strikes:[]},
  "injured-walk-backwards":{file:"mixamo-packs/injured/injured-walk-backwards",durationSeconds:1.6667,strikes:[]},
  "injured-run-backwards":{file:"mixamo-packs/injured/injured-run-backwards",durationSeconds:.6,strikes:[]},
  "injured-walk-mirror":{file:"mixamo-packs/injured/injured-walk",durationSeconds:1.6333,strikes:[],mirrorOf:"injured-walk"},
  "injured-run-mirror":{file:"mixamo-packs/injured/injured-run",durationSeconds:.6333,strikes:[],mirrorOf:"injured-run"},
  "injured-walk-backwards-mirror":{file:"mixamo-packs/injured/injured-walk-backwards",durationSeconds:1.6667,strikes:[],mirrorOf:"injured-walk-backwards"},
  "injured-run-backwards-mirror":{file:"mixamo-packs/injured/injured-run-backwards",durationSeconds:.6,strikes:[],mirrorOf:"injured-run-backwards"},
  "injured-idle":{file:"mixamo-packs/injured/injured-idle",durationSeconds:9.2333,strikes:[]},
  "injured-idle-mirror":{file:"mixamo-packs/injured/injured-idle",durationSeconds:9.2333,strikes:[],mirrorOf:"injured-idle"},
  "injured-hurting-idle":{file:"mixamo-packs/injured/injured-hurting-idle",durationSeconds:5.9667,strikes:[]},
  "injured-stumble-idle":{file:"mixamo-packs/injured/injured-stumble-idle",durationSeconds:5.0667,strikes:[]},
  "hit-rib-hit":{file:"mixamo-packs/hit/hit-rib-hit",durationSeconds:1,strikes:[]},
  "hit-stomach-hit":{file:"mixamo-packs/hit/hit-stomach-hit",durationSeconds:1.2,strikes:[]},
  "hit-kidney-hit":{file:"mixamo-packs/hit/hit-kidney-hit",durationSeconds:1.1333,strikes:[]},
  "hit-head-hit":{file:"mixamo-packs/hit/hit-head-hit",durationSeconds:1.4333,strikes:[]},
  "hit-big-rib-hit":{file:"mixamo-packs/hit/hit-big-rib-hit",durationSeconds:1.6,strikes:[]},
  "hit-big-stomach-hit":{file:"mixamo-packs/hit/hit-big-stomach-hit",durationSeconds:1.4,strikes:[]},
  "hit-hit-to-body-1":{file:"mixamo-packs/hit/hit-hit-to-body-1",durationSeconds:1.1667,strikes:[]},
  "hit-hit-to-body-2":{file:"mixamo-packs/hit/hit-hit-to-body-2",durationSeconds:1.3333,strikes:[]},
  "hit-big-kidney-hit":{file:"mixamo-packs/hit/hit-big-kidney-hit",durationSeconds:1.6,strikes:[]},
  "hit-big-hit-to-head-1":{file:"mixamo-packs/hit/hit-big-hit-to-head-1",durationSeconds:1.6333,strikes:[]},
  "hit-big-hit-to-head-2":{file:"mixamo-packs/hit/hit-big-hit-to-head-2",durationSeconds:1.5667,strikes:[]},
  "hit-big-hit-to-head-3":{file:"mixamo-packs/hit/hit-big-hit-to-head-3",durationSeconds:1.3,strikes:[]},
  // Owner (16 Dec): the Death pack, chosen by the killing blow (labDeathFor).
  // Root travel on the source: flying back 1.42 m back, falling back 0.63 m
  // back, falling forward 0.87 m, from the back 1.15 m and back headshot
  // 0.99 m forward, crouching headshot 0.96 m forward from a kneel.
  "death-flying-back":{file:"mixamo-packs/death/death-flying-back",durationSeconds:3.0333,strikes:[]},
  "death-falling-back":{file:"mixamo-packs/death/death-falling-back",durationSeconds:2.2,strikes:[]},
  "death-falling-forward":{file:"mixamo-packs/death/death-falling-forward",durationSeconds:2.5667,strikes:[]},
  "death-from-the-back":{file:"mixamo-packs/death/death-from-the-back",durationSeconds:2.9667,strikes:[]},
  "death-from-back-headshot":{file:"mixamo-packs/death/death-from-back-headshot",durationSeconds:3.7,strikes:[]},
  "death-crouching-headshot-front":{file:"mixamo-packs/death/death-crouching-headshot-front",durationSeconds:1.9,strikes:[]},
  // Owner (24 Dec): knocked down and up again (combat/Knockdown).
  "hit-livershot-knockdown":{file:"mixamo-packs/hit/hit-livershot-knockdown",durationSeconds:2.8,strikes:[]},
  "hit-livershot-knockdown-mirror":{file:"mixamo-packs/hit/hit-livershot-knockdown",durationSeconds:2.8,strikes:[],mirrorOf:"hit-livershot-knockdown"},
  "knockdown-running-hit-to-head":{file:"mixamo-packs/knockdown/knockdown-running-hit-to-head",durationSeconds:2.5333,strikes:[]},
  "knockdown-running-hit-to-head-mirror":{file:"mixamo-packs/knockdown/knockdown-running-hit-to-head",durationSeconds:2.5333,strikes:[],mirrorOf:"knockdown-running-hit-to-head"},
  "knockdown-running-hit-to-side":{file:"mixamo-packs/knockdown/knockdown-running-hit-to-side",durationSeconds:2.8,strikes:[]},
  "knockdown-running-hit-to-side-mirror":{file:"mixamo-packs/knockdown/knockdown-running-hit-to-side",durationSeconds:2.8,strikes:[],mirrorOf:"knockdown-running-hit-to-side"},
  "knockdown-tripping":{file:"mixamo-packs/knockdown/knockdown-tripping",durationSeconds:2.1,strikes:[]},
  "knockdown-tripping-mirror":{file:"mixamo-packs/knockdown/knockdown-tripping",durationSeconds:2.1,strikes:[],mirrorOf:"knockdown-tripping"},
  "ual2-laytoidle":{file:"actions/ual2-laytoidle",durationSeconds:1.5333,strikes:[]},
  "ual2-laytoidle-mirror":{file:"actions/ual2-laytoidle",durationSeconds:1.5333,strikes:[],mirrorOf:"ual2-laytoidle"},
  "getup-getting-up-1":{file:"mixamo-packs/getup/getup-getting-up-1",durationSeconds:2.7,strikes:[]},
  "getup-getting-up-1-mirror":{file:"mixamo-packs/getup/getup-getting-up-1",durationSeconds:2.7,strikes:[],mirrorOf:"getup-getting-up-1"},
  "getup-getting-up-2":{file:"mixamo-packs/getup/getup-getting-up-2",durationSeconds:8.6,strikes:[]},
  "getup-getting-up-3":{file:"mixamo-packs/getup/getup-getting-up-3",durationSeconds:7.6,strikes:[]},
  "getup-stumble-backwards":{file:"mixamo-packs/getup/getup-stumble-backwards",durationSeconds:3.3333,strikes:[]},
  "knockdown-quick-get-up":{file:"mixamo-packs/knockdown/knockdown-quick-get-up",durationSeconds:1.6667,strikes:[]},
  "knockdown-quick-get-up-mirror":{file:"mixamo-packs/knockdown/knockdown-quick-get-up",durationSeconds:1.6667,strikes:[],mirrorOf:"knockdown-quick-get-up"},
  "hit-hit-to-the-legs":{file:"mixamo-packs/hit/hit-hit-to-the-legs",durationSeconds:3.1667,strikes:[]},
  "hit-fall-flat":{file:"mixamo-packs/hit/hit-fall-flat",durationSeconds:2.5333,strikes:[]},
  "hit-sweep-fall":{file:"mixamo-packs/hit/hit-sweep-fall",durationSeconds:2.5,strikes:[]},
  "hit-shoulder-hit-and-fall":{file:"mixamo-packs/hit/hit-shoulder-hit-and-fall",durationSeconds:3.1,strikes:[]},
  "hit-shoulder-hit-and-fall-mirror":{file:"mixamo-packs/hit/hit-shoulder-hit-and-fall",durationSeconds:3.1,strikes:[],mirrorOf:"hit-shoulder-hit-and-fall"},
};
/**
 * Owner (24 Dec): two weapons, two hands. The one-handed swings a dual
 * wielder also makes with its left hand: each clip's mirror, made on the
 * body when it loads, so the step and the hips drive that side too.
 */
export const LAB_LEFT_SWINGS:readonly string[]=["sword-shield-slash-1","sword-shield-slash-3","sword-shield-slash-5",
  "sword-shield-attack-3","axe-horizontal","axe-downward","axe-360-high",
  "ual2-sword-regular-a","ual2-sword-regular-b","ual2-sword-regular-c"];
export const leftSwing=(id:string):string=>id+"-left";
export const LAB_CLIPS:Readonly<Record<string,LabClipEntry>>=Object.freeze({...CLIPS,
  ...Object.fromEntries(LAB_LEFT_SWINGS.map(id=>[leftSwing(id),{...CLIPS[id]!,mirrorOf:id}]))});
/** Which hand's weapon a clip strikes with at `seconds`: its next blow's
 * (just after a blow, still that blow's). */
export function strikesLeft(id:string|null,seconds=0):boolean{
  const e=id?LAB_CLIPS[id]:undefined;
  if(!e?.leftStrikes)return !!e?.mirrorOf&&e.strikes.length>0;
  const i=e.strikes.findIndex(t=>seconds<=t+.1);
  return e.leftStrikes.includes(i<0?e.strikes.length-1:i);
}
/** Phase 4: each family's kicks (the kick intent's executions). */
export const LAB_KICKS:Readonly<Record<LabFamily,readonly string[]>>=Object.freeze({
  "one-hand":["axe-kick-1","axe-kick-2"],
  dual:["axe-kick-1","axe-kick-2"],
  shield:["sword-shield-kick"],
  "two-hand":["greatsword-kick-1","greatsword-kick-2"],
  bow:[],
});
/** Owner (25 Dec): a weapon with a point thrusts with it (the thrust
 * intent's executions, by the weapon in hand). Any other makes the thrust's
 * quick straight blow with a swing. */
export const LAB_THRUSTS:Readonly<Record<string,readonly LabMotionSource[]>>=(()=>{
  // (Measured: the hand farthest back.)
  const at=(id:string,seconds:number,ms:number):LabMotionSource=>({...labStrikeSource(id),coil:{seconds,ms}});
  return Object.freeze({sword:[at("melee-attack-1h-right",.125,260)],greatsword:[at("melee-attack-polearm",.25,170)]});
})();
export const LAB_KICK_CLIPS:ReadonlySet<string>=new Set(Object.values(LAB_KICKS).flat());
/** A kick or a thrust as a motion source (its strike matched to the combat's impact). */
export function labStrikeSource(id:string):LabMotionSource{return {clips:[{id,strikes:LAB_CLIPS[id]?.strikes}]};}

/**
 * Weapon families (C6.6 phase A, docs/character-studio-c6-6-lab-animation-audit.md
 * §2): which clips suit a weapon. The new weapons are look only: each family
 * presents the combat's existing sword (or bow) moves with clips that suit
 * how it is held.
 */
export type LabFamily="one-hand"|"shield"|"two-hand"|"bow"|"dual";
export const LAB_FAMILIES:readonly LabFamily[]=["one-hand","shield","two-hand","bow","dual"];
type Pools=Readonly<Record<Motion,readonly LabMotionSource[]>>;
const c=(id:string):LabClipRef=>({id,strikes:LAB_CLIPS[id]?.strikes});
const one=(...ids:string[]):LabMotionSource[]=>ids.map(id=>({clips:[c(id)]}));
const natural=(...ids:string[]):LabMotionSource[]=>ids.map(id=>({clips:[c(id)],natural:true,
  ...(LAB_DEFENCE_STARTS[id]?{startSeconds:LAB_DEFENCE_STARTS[id]}:{})}));
/**
 * R4: where each defence clip starts (s): one frame before its motion
 * begins (measured: hips move 3 cm or a joint turns 12°), so a press shows
 * the evade or guard at once instead of a still wind-in. Checked against
 * the clip files by tests/lab-root-motion.test.ts.
 */
export const LAB_DEFENCE_STARTS:Readonly<Record<string,number>>=Object.freeze({
  "dodge-right":.1,"axe-block-react-large":.1,
  "sword-shield-block-1":.07,"sword-shield-block-2":.03,
  "greatsword-blocking-1":.1,"greatsword-blocking-3":.03,
});
/**
 * Physics stage 1: where a dodge with a long wind-in starts: at its push-off
 * (the hips rising out of the crouch, as its travel begins). The hop back
 * crouches for 0.5 s and only travels from 0.6 s; started at its first
 * motion (0.17 s) it covered 0.16 m in the 180 ms a dodge has before the
 * blade, on its own feet. Checked against the clip by tests/lab-root-motion.
 */
export const LAB_DODGE_PUSH_OFF:Readonly<Record<string,number>>=Object.freeze({"dodge-back":.6});
const loops=(...ids:string[]):LabMotionSource[]=>ids.map(id=>({clips:[c(id)],natural:true,loop:true}));
/**
 * Physics stage 1: a sidestep is a real step to the side, the body carried
 * on the clip's own travel (the quick strafes: 0.5-0.7 m in their first
 * 0.2 s, 1.4-2.4 m in all). The dodge pack's "right" only leans the torso
 * (0.1 m of travel); the body used to be slid 1.1 m under it.
 */
export const LAB_SIDESTEPS:Readonly<Record<LabFamily,{readonly left:string;readonly right:string}>>={
  "one-hand":{left:"sword-shield-strafe-3",right:"sword-shield-strafe-4"},
  dual:{left:"sword-shield-strafe-3",right:"sword-shield-strafe-4"},
  shield:{left:"sword-shield-strafe-3",right:"sword-shield-strafe-4"},
  "two-hand":{left:"greatsword-strafe-3",right:"greatsword-strafe-4"},
  bow:{left:"sword-shield-strafe-3",right:"sword-shield-strafe-4"},
};
const sidesteps=(f:LabFamily):LabMotionSource[]=>[
  {clips:[c(LAB_SIDESTEPS[f].left)],natural:true,travel:"left"},
  {clips:[c(LAB_SIDESTEPS[f].right)],natural:true,travel:"right"},
];
/** Owner (24 Dec): the duck, down in .25 s (the hips 43 cm), a moment under
 * the blade, and up. (The dodge pack's own bobs 19 cm and is on its way up
 * after .3 s: measured, it cleared a blade by 0-9 cm.) */
const DUCK:LabMotionSource={clips:[c("sword-shield-crouch"),{...c("sword-shield-crouch-idle"),untilSeconds:.3},c("sword-shield-crouching-1")],
  natural:true,travel:"short",rate:1.4,startSeconds:.3};
const DODGES:readonly LabMotionSource[]=[
  {clips:[c("dodge-back")],natural:true,travel:"back",rate:1.6,startSeconds:LAB_DODGE_PUSH_OFF["dodge-back"]},
  DUCK,
  {clips:[c("ual1-roll")],natural:true,travel:"side"},
  {clips:[c("greatsword-jump-2")],natural:true,travel:"jump",jump:"hop"},
  {clips:[c("sword-shield-jump-2")],natural:true,travel:"jump",jump:"athletic"},
];
/** One-handed weapons without a shield (sword, hand axe, mace). */
const ONE_HAND:Pools={
  idle:loops("axe-idle"),
  attack:one("sword-shield-slash-1","sword-shield-slash-5","axe-horizontal","ual2-sword-regular-c"),
  melee:one("sword-shield-slash-1","sword-shield-slash-3","sword-shield-slash-5","sword-shield-attack-3",
    "axe-horizontal","ual2-sword-regular-c"),
  rapid_melee:one("ual2-sword-regular-a","ual2-sword-regular-b","sword-shield-slash-5",
    "sword-shield-slash-1"),
  heavy_melee:one("axe-downward","axe-360-high","sword-shield-slash-3"),
  windup:one("axe-downward","ual2-sword-regular-c"),
  flurry_melee:[...one("sword-shield-slash-2","ual2-sword-regular-combo"),
    // Owner (16 Dec): the club combo for the one-handed axe and mace.
    {clips:[c("combo-one-hand-club")],props:["mace","hand-axe"]}],
  feint_melee:one("sword-shield-slash-3","axe-horizontal"),
  delayed_melee:one("sword-shield-attack-3","axe-downward"),
  riposte:one("ual2-sword-regular-c","sword-shield-slash-5","ual2-sword-regular-b"),
  parry:natural("ual2-sword-block","axe-block-react-large"),
  intercept:natural("ual2-sword-block"),
  dodge:[...sidesteps("one-hand"),...DODGES],
  hit:natural("ual1-hit-chest","sword-shield-impact-2","axe-react-large-gut","hit-rib-hit","hit-stomach-hit","hit-kidney-hit","hit-hit-to-body-1","hit-hit-to-body-2"),
  // Heavy hits stagger (a knockdown would leave the fighter on the ground
  // into its next turn).
  // Phase 6: and one thrown straight back (a heavy frontal blow to the head).
  hit_heavy:natural("axe-react-large-from-left","axe-react-large-from-right","axe-react-large-gut","greatsword-impact-3","hit-big-rib-hit","hit-big-stomach-hit","hit-big-kidney-hit",...LAB_BIG_HEAD_HITS),
  hit_arm:natural("sword-shield-impact-1","sword-shield-impact-3"),
  hit_head:natural("ual1-hit-head","sword-shield-impact-3","hit-head-hit"),
  victory:natural("axe-taunt-battlecry","axe-taunt-chest-thump","sword-shield-power-up"),
  defeat:natural("ual1-death01","sword-shield-death-1","sword-shield-death-2",
    "longbow-death-backward-1","longbow-death-forward-1"),
};
/** One-handed weapon and a round shield: the sword and shield pack first
 * (its off arm guards), singles from the others. */
const SHIELD:Pools={
  ...ONE_HAND,
  idle:loops("sword-shield-idle-4"),
  attack:one("sword-shield-slash-1","sword-shield-slash-5","sword-shield-attack-3"),
  melee:one("sword-shield-slash-1","sword-shield-slash-3","sword-shield-slash-5","sword-shield-attack-3",
    "axe-horizontal"),
  rapid_melee:one("sword-shield-slash-5","sword-shield-slash-1","ual2-sword-regular-a"),
  flurry_melee:one("sword-shield-slash-2","ual2-sword-regular-combo"),
  parry:natural("sword-shield-block-1","sword-shield-block-2"),
  intercept:natural("sword-shield-block-1","sword-shield-block-2"),
  hit:natural("sword-shield-impact-1","sword-shield-impact-2","ual1-hit-chest","hit-rib-hit","hit-stomach-hit","hit-kidney-hit","hit-hit-to-body-1","hit-hit-to-body-2"),
  victory:natural("sword-shield-power-up","axe-taunt-battlecry"),
  defeat:natural("sword-shield-death-1","sword-shield-death-2"),
};
/** Two-handed weapons (greatsword, battle axe, war hammer, gada): the
 * greatsword pack, and axe swings held in both hands by the grip solver. */
const TWO_HAND:Pools={
  idle:loops("greatsword-idle-1"),
  attack:one("greatsword-slash-1","greatsword-slash-5","axe-horizontal"),
  melee:one("greatsword-slash-1","greatsword-slash-3","greatsword-slash-5","axe-horizontal","axe-360-low"),
  rapid_melee:one("greatsword-slash-5","greatsword-slash-1"),
  heavy_melee:one("greatsword-high-spin-attack","axe-downward","axe-360-high","greatsword-slash-3"),
  windup:one("axe-downward","greatsword-jump-attack"),
  flurry_melee:[...one("axe-combo-attack-3","axe-combo-attack-2","greatsword-slash-2"),
    // Owner (16 Dec): the club combo for the gada, battle axe and war
    // hammer; the two-hand sword combo for the greatsword.
    {clips:[c("combo-two-hand-club")],props:["gada","battle-axe","war-hammer"]},
    // (Its own third blow never comes forward: a quick slash ends it.)
    {clips:[c("combo-two-hand-sword"),c("greatsword-slash-5")],props:["greatsword"]}],
  feint_melee:one("greatsword-slash-3","greatsword-high-spin-attack"),
  delayed_melee:one("greatsword-high-spin-attack","axe-downward"),
  riposte:one("greatsword-slash-5"),
  parry:natural("greatsword-blocking-1","greatsword-blocking-2","greatsword-blocking-3"),
  intercept:natural("greatsword-blocking-1","greatsword-blocking-3"),
  dodge:[...sidesteps("two-hand"),...DODGES],
  hit:natural("greatsword-impact-1","greatsword-impact-3","greatsword-impact-5","hit-rib-hit","hit-stomach-hit","hit-kidney-hit","hit-hit-to-body-1","hit-hit-to-body-2"),
  hit_heavy:natural("greatsword-impact-2","greatsword-impact-3","axe-react-large-gut","hit-big-rib-hit","hit-big-stomach-hit","hit-big-kidney-hit",...LAB_BIG_HEAD_HITS),
  hit_arm:natural("greatsword-impact-4","greatsword-impact-1"),
  hit_head:natural("greatsword-impact-2","ual1-hit-head","hit-head-hit"),
  victory:natural("greatsword-power-up","axe-taunt-battlecry"),
  defeat:natural("greatsword-death-1","greatsword-death-2"),
};
/**
 * Owner (16 Dec): two one-handed weapons (sword, hand axe or mace in each
 * hand, any pair; rare). Plain moves are the one-handed set; the twin
 * weapons combo is its main combination. Each single swing comes from
 * either hand (LAB_LEFT_SWINGS).
 */
const eitherHand=(pool:readonly LabMotionSource[]):LabMotionSource[]=>[...pool,
  ...pool.filter(s=>s.clips.every(c=>LAB_LEFT_SWINGS.includes(c.id))).map(s=>({...s,clips:s.clips.map(r=>c(leftSwing(r.id)))}))];
const DUAL:Pools={
  ...ONE_HAND,
  attack:eitherHand(ONE_HAND.attack),melee:eitherHand(ONE_HAND.melee),rapid_melee:eitherHand(ONE_HAND.rapid_melee),
  heavy_melee:eitherHand(ONE_HAND.heavy_melee),windup:eitherHand(ONE_HAND.windup),feint_melee:eitherHand(ONE_HAND.feint_melee),
  delayed_melee:eitherHand(ONE_HAND.delayed_melee),riposte:eitherHand(ONE_HAND.riposte),
  flurry_melee:[...one("combo-dual-weapon"),...one("sword-shield-slash-2","ual2-sword-regular-combo")],
  dodge:[...sidesteps("dual"),...DODGES],
};
/** Bow: the draw from the quiver, then the release at the combat's release
 * cue; the countershot is the release alone. */
const BOW:Pools={
  ...ONE_HAND,
  // Base loops with a clean seam (under 2 deg); each archer keeps one.
  idle:loops("archer-bow-idle-02"),
  // The Studio's archery: Bow · arrow from quiver (grab, nock, draw to the
  // anchor), then Bow · release (pose-matched to the full draw). The Lab
  // times the pair itself (labBowWarp): an aiming archer is already drawn.
  attack:[{clips:[c("archer-draw-arrow-from-quiver"),c("archer-bow-shot-release")]}],
  intercept:[{clips:[c("archer-draw-arrow-from-quiver"),c("archer-bow-shot-release")]}],
  parry:natural("ual1-hit-chest"),
  // Phase 6: the archer's reactions also lean back and to each side
  // (measured on the body: its own clips only hunch forward, so a blow
  // pushing it back or sideways had nothing that moved that way).
  hit:natural("ual1-hit-chest","sword-shield-impact-1","greatsword-impact-1","hit-rib-hit","hit-stomach-hit","hit-kidney-hit","hit-hit-to-body-1","hit-hit-to-body-2"),
  hit_arm:natural("ual1-hit-chest","sword-shield-impact-3"),
  hit_head:natural("ual1-hit-head","sword-shield-impact-3","hit-head-hit"),
  hit_heavy:natural("axe-react-large-gut","ual1-hit-chest","axe-react-large-from-left","axe-react-large-from-right","hit-big-rib-hit","hit-big-stomach-hit","hit-big-kidney-hit",...LAB_BIG_HEAD_HITS),
  victory:natural("sword-shield-power-up"),
  defeat:natural("ual1-death01"),
};
/**
 * C6.6 Phase 2: the guard a fighter lifts when a blow is coming (on the
 * upper body, over whatever the legs do). A looping guard idle where the
 * pack has one; a block clip held at its highest guard otherwise (`hold`:
 * the frame where the hands are highest, found on the body). An archer has
 * none (it backs away).
 */
export const LAB_GUARD:Readonly<Record<LabFamily,{readonly id:string;readonly hold?:boolean}|null>>=Object.freeze({
  "one-hand":{id:"axe-block-idle"},
  dual:{id:"axe-block-idle"},
  shield:{id:"sword-shield-block-idle"},
  "two-hand":{id:"greatsword-blocking-2",hold:true},
  bow:null,
});
/**
 * 7a: the guard taking a blow (a block: the parry pressed early, its
 * partial grade), apart from the deflections in each family's parry pool.
 * An archer has no parry (it dodges or shoots back).
 */
export const LAB_BLOCKS:Readonly<Record<LabFamily,readonly string[]>>=Object.freeze({
  "one-hand":["axe-block-react-large"],dual:["axe-block-react-large"],shield:["sword-shield-block-2"],"two-hand":["greatsword-blocking-2"],bow:[],
});
/**
 * Owner (24 Dec): the charge: a body arriving at a run goes on into one of
 * these, the last strides, the leap (or the slide under the guard) and the
 * blow one motion. `leapMeters`: how high the hips are thrown (the clip's own
 * 1.1 m is a tale's).
 */
export const LAB_CHARGES:Readonly<Record<LabFamily,readonly LabMotionSource[]>>=(()=>{
  const at=(id:string,rate:number):LabMotionSource=>({clips:[c(id)],rate});
  const all=[at("axe-run-jump-attack",1.25),at("greatsword-jump-attack",1.1),at("greatsword-slide-attack",1.1)];
  return Object.freeze({"one-hand":all,shield:all,dual:all,"two-hand":all,bow:[]});
})();
export const LAB_LEAP_METERS:Readonly<Record<string,number>>=Object.freeze({"axe-run-jump-attack":.35});
const POOLS:Readonly<Record<LabFamily,Pools>>={"one-hand":ONE_HAND,shield:SHIELD,"two-hand":TWO_HAND,bow:BOW,dual:DUAL};
/**
 * Idles (game animation practice: a base loop most of the time, broken now
 * and then by an idle break that plays once and hands back): each family's
 * base loop is the quietest clip with a clean loop seam (measured), its
 * breaks the larger idles (look around, shift, adjust the grip). A break
 * comes after a random 6-14 s of standing (4-9 s the first time), never the
 * same one twice running, blended in and out of the base, and only while
 * standing still out of combat motions.
 */
export const LAB_IDLE_BREAKS:Readonly<Record<LabFamily,readonly string[]>>=Object.freeze({
  "one-hand":["axe-idle-looking-1","axe-idle-looking-2"],
  dual:["axe-idle-looking-1","axe-idle-looking-2"],
  shield:["sword-shield-idle-1","sword-shield-idle-2","sword-shield-idle-3"],
  "two-hand":["greatsword-idle-2","greatsword-idle-3","greatsword-idle-4","greatsword-idle-5"],
  bow:["archer-bow-idle-01"],
});
/**
 * C6.6 6c: each family's escape roll after a perfect dodge (a forward dive
 * and roll: the body turns to the way out and dives). Archers only for
 * now: a melee fighter wants to stay close, and keeps its short step.
 */
export const LAB_ESCAPE_ROLLS:Readonly<Record<LabFamily,readonly string[]>>=Object.freeze({
  "one-hand":[],dual:[],shield:[],"two-hand":[],bow:["longbow-dive-forward"],
});
/**
 * C6.6 6c: the clip time (s) at which each escape roll is back on its feet,
 * from the source hips (longbow-dive-forward: lowest 0.77 m down at 0.90 s,
 * 0.50 m down and on its feet at 1.233 s, standing by 1.53 s). An archer that
 * rises into its draw starts the draw here, layered on the upper body and
 * full by the roll's end, so it comes up already drawing.
 */
/**
 * 6c close-out: an escape roll is trimmed to its distance, starting into
 * the dive (never later than maxStartSeconds, nor closer than
 * beforeRiseSeconds to its rise), so the body moves at the clip's own
 * travel. longbow-dive-forward leaves the ground by 0.3 s and is low and
 * rolling by 0.7 s.
 */
/**
 * 6c close-out: knees bent ahead of repeated low swings. The family's
 * crouched guard is blended into the legs and hips (lower body only) at up
 * to maxWeight while the fighter stands ready, settling over settleSeconds.
 * A body cue: the evasion still poses the real dodge clips.
 */
export const LAB_LOW_STANCE={
  clips:{"one-hand":"axe-crouch-idle",dual:"axe-crouch-idle",shield:"sword-shield-crouch-idle","two-hand":"axe-crouch-idle",bow:"axe-crouch-idle"} as Readonly<Record<LabFamily,string>>,
  maxWeight:.3,settleSeconds:.35};
// Owner (16 Dec): starting at 0.68 s skipped the dive (the body already
// low and rolling): it read as a jump to the kneel. It starts before the
// body leaves the ground (0.3 s).
export const LAB_ROLL_TRIM={maxStartSeconds:.25,beforeRiseSeconds:.4};
export const LAB_ESCAPE_ROLL_RISE_SECONDS:Readonly<Record<string,number>>=Object.freeze({
  "longbow-dive-forward":1.233,
});
/** 6d stage C (owner, 16 Dec: "the initial version of dodge roll with
 * shooting close to the end of the frame while in roll was better"): an
 * archer whose opening waits for its roll starts drawing at the roll's
 * lowest point (longbow-dive-forward: 0.90 s, measured from the source
 * hips), not once it is back on its feet (1.233 s). The draw comes in on
 * the upper body while it tumbles and is full on the upper body by the
 * rise, so the shot looses as the roll ends rather than ~0.4 s after it. */
export const LAB_ESCAPE_ROLL_DRAW_SECONDS:Readonly<Record<string,number>>=Object.freeze({
  "longbow-dive-forward":.9,
});
/**
 * Owner (24 Dec): jumping or dodging on the run is one movement, in the
 * direction the body is going, by what the body can do. A jump: the
 * athletic leap, a low one, or a lame one. A dodge: a dive and roll, a
 * tucked roll, or (a heavy, tired or lame body) a lunging step.
 */
export const LAB_TRAVERSAL={
  jump:{athletic:"sword-shield-jump-1",low:"greatsword-jump-1",lame:"injured-run-jump"},
  dodge:{athletic:{id:"longbow-dive-forward",startSeconds:.2},ordinary:{id:"adventure-falling-to-roll",startSeconds:.12},
    heavy:{id:"longbow-dodge-forward",startSeconds:.05}},
  /** Off an edge on purpose (legs under it) or not (arms and legs flail),
   * and what lands the first: on its feet, or a roll. */
  fall:{air:"longbow-fall-a-loop",slip:"adventure-falling-idle",hard:"adventure-hard-landing",roll:"adventure-falling-to-roll"},
  /** The dodge's playback, by the speed it is entered at. */
  rate:{min:1.15,max:1.5},
} as const;
/**
 * Owner (24 Dec): the injured pack. Its gait favours one leg; the other
 * leg's is its mirror. Arms stay the fighter's own (a weapon in hand).
 * Strafes stay the weapon's (the pack has none).
 */
export const LAB_INJURED={
  /** The leg the pack's own gait favours (measured: tests/lab-locomotion). */
  lameLeg:"right" as "left"|"right",
  gait:{SIDE_A:{forward:{walk:"injured-walk",run:"injured-run"},back:{walk:"injured-walk-backwards",run:"injured-run-backwards"}},
    SIDE_B:{forward:{walk:"injured-walk-mirror",run:"injured-run-mirror"},back:{walk:"injured-walk-backwards-mirror",run:"injured-run-backwards-mirror"}}},
  /** A lame leg's idle is its side's; all on the upper body only: the feet
   * keep the guard's stance (24 Dec: each stood its own way, and a tired
   * fighter shuffled between the two, 4.5 steps a second). */
  idle:{hurt:"injured-hurting-idle",lameright:"injured-idle",lameleft:"injured-idle-mirror",tired:"injured-stumble-idle"},
  /** Only an injured leg limps (24 Dec), from this injury until it is below
   * `off`; it changes legs once the other is worse by `swapBy`. The gait
   * comes in over `gaitSeconds`, in step with the one before it; the idle
   * over `idleSeconds`, over at most `idleWeight` of the guard. */
  on:.35,off:.25,swapBy:.1,gaitSeconds:.7,idleSeconds:.9,idleWeight:.85,
} as const;
export const LAB_INJURED_CLIPS:readonly string[]=[...Object.values(LAB_INJURED.gait).flatMap(g=>Object.values(g).flatMap(d=>[d.walk,d.run])),
  ...Object.values(LAB_INJURED.idle)];
export const LAB_IDLE_BREAK_SECONDS={first:[4,9] as const,next:[6,14] as const,blendIn:.4,blendOut:.5};
/** The bow shot's clip time against the combat's release cue (ms): from
 * clip time `fromSeconds` (an aiming archer may already be at full draw),
 * draw at the clip's own speed and hold the full draw until the release,
 * or draw faster when there isn't time; the release clip's marker lands on
 * the cue; the follow-through plays at its own speed. */
export function labBowWarp(fromSeconds:number,releaseCueMs:number):WarpAnchor[]{
  const draw=LAB_CLIPS["archer-draw-arrow-from-quiver"]!.durationSeconds;
  const release=LAB_CLIPS["archer-bow-shot-release"]!;
  const marker=draw+release.strikes[0]!;
  const end=draw+release.durationSeconds;
  const from=Math.min(Math.max(0,fromSeconds),draw);
  const anchors:WarpAnchor[]=[{ms:0,s:from}];
  const drawn=(draw-from)*1000,holdUntil=releaseCueMs-release.strikes[0]!*1000;
  if(drawn<holdUntil){
    if(drawn>0)anchors.push({ms:drawn,s:draw});
    anchors.push({ms:holdUntil,s:draw});
  }
  anchors.push({ms:Math.max(releaseCueMs,1),s:marker});
  anchors.push({ms:Math.max(releaseCueMs,1)+(end-marker)*1000,s:end});
  return anchors;
}

/** 6d stage C: the release out of a held aim (LAB_AIM_RECOIL): its first
 * frame (the overdraw's pose) held until the marker must come, the marker
 * on the release cue, the follow-through at its own speed. */
export function labHeldReleaseWarp(releaseCueMs:number,clipId:string):WarpAnchor[]{
  const c=LAB_CLIPS[clipId]!,marker=c.strikes[0]??0,cue=Math.max(releaseCueMs,1);
  const anchors:WarpAnchor[]=[{ms:0,s:0}];
  const holdUntil=cue-marker*1000;
  if(holdUntil>1)anchors.push({ms:holdUntil,s:0});
  anchors.push({ms:cue,s:marker},{ms:cue+(c.durationSeconds-marker)*1000,s:c.durationSeconds});
  return anchors;
}
/** Every clip a family's motion may play (with `prop`: those for that
 * weapon; a source without `props` suits any). */
export function labMotionPool(family:LabFamily,motion:Motion,prop?:string):readonly LabMotionSource[]{
  const pool=POOLS[family][motion];
  return prop===undefined?pool:pool.filter(s=>labSuits(s,prop));
}
export function labSuits(s:LabMotionSource,prop:string|undefined):boolean{
  return !s.props||prop===undefined||s.props.includes(prop);
}
/** The first (reference) clip choice of a family's motion. */
export function labMotionSource(family:LabFamily,motion:Motion):LabMotionSource{
  return POOLS[family][motion][0]!;
}
/** Deterministic random numbers (mulberry32) for styles and picks. */
export function labRandom(seed:number):()=>number{
  let a=seed>>>0;
  return ()=>{
    a=(a+0x6d2b79f5)>>>0;
    let t=a;
    t=Math.imul(t^(t>>>15),t|1);
    t^=t+Math.imul(t^(t>>>7),t|61);
    return ((t^(t>>>14))>>>0)/4294967296;
  };
}
/**
 * A fighter's style: its own subset of each pool (two or three clips where
 * the pool has more), drawn once per fighter, so two opponents with the same
 * weapon move differently. Picks avoid repeating a motion's last clip.
 */
/** A fighter's signature motions (owner, 15 Dec): one clip each, kept for
 * the whole fight, so each fighter stands and dies its own way. */
export const LAB_SIGNATURE_MOTIONS:ReadonlySet<Motion>=new Set<Motion>(["idle","defeat"]);
export class LabMoveStyle {
  private readonly chosen=new Map<string,readonly LabMotionSource[]>();
  private readonly once=new Map<string,unknown>();
  private readonly last=new Map<string,LabMotionSource>();
  private readonly random:()=>number;
  constructor(seed:number){this.random=labRandom(seed);}
  subset(family:LabFamily,motion:Motion,prop?:string):readonly LabMotionSource[]{
    const key=family+"/"+(prop??"")+"/"+motion;
    const known=this.chosen.get(key);
    if(known)return known;
    const pool=[...labMotionPool(family,motion,prop)];
    const size=LAB_SIGNATURE_MOTIONS.has(motion)?Math.min(1,pool.length):
      pool.length>2?2+Math.floor(this.random()*2):pool.length;
    for(let i=pool.length-1;i>0;i--){const j=Math.floor(this.random()*(i+1));[pool[i],pool[j]]=[pool[j]!,pool[i]!];}
    const subset=pool.slice(0,size);
    this.chosen.set(key,subset);
    return subset;
  }
  /** One of `options`, drawn once for this fighter and kept (its run set). */
  choose<T>(key:string,options:readonly T[]):T{
    if(!this.once.has(key))this.once.set(key,options[Math.floor(this.random()*options.length)]);
    return this.once.get(key) as T;
  }
  pick(family:LabFamily,motion:Motion,prop?:string):LabMotionSource{
    const subset=this.subset(family,motion,prop);
    const key=family+"/"+(prop??"")+"/"+motion;
    const previous=this.last.get(key);
    const options=subset.length>1?subset.filter(s=>s!==previous):subset;
    const next=options[Math.floor(this.random()*options.length)]!;
    this.last.set(key,next);
    return next;
  }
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
  defeat:{durationMs:2400,impactsMs:[]},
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
/** Physics stage 2: how much faster than authored a windup may play. */
export const LAB_WINDUP_FIT={maxSpeedUp:1.2};
/** The windup (ms) a source's first strike needs at its own speed; 0 without one. */
export function labWindupMs(source:LabMotionSource):number{
  let offset=0;
  for(const c of source.clips){
    const t=c.strikes?.[0];
    if(t!==undefined&&c.untilSeconds===undefined)return (offset+t)*1000+(source.coil?.ms??0);
    offset+=labClipLength(c);
  }
  return 0;
}
export function labWarp(source:LabMotionSource,timing:LabMotionTiming):readonly WarpAnchor[]{
  const lengths=source.clips.map(labClipLength);
  const total=lengths.reduce((a,b)=>a+b,0);
  if(total<=0)return [{ms:0,s:0}];
  if(source.natural){
    const from=Math.min(total,Math.max(0,source.startSeconds??0));
    const anchors:WarpAnchor[]=[{ms:0,s:from}];
    let ms=0,s=0;
    source.clips.forEach((c,i)=>{
      const begin=Math.max(from,s);
      if(c.waitMs)anchors.push({ms:ms+=c.waitMs,s:begin});
      s+=lengths[i]!;
      if(s>begin)anchors.push({ms:ms+=(s-begin)*1000/((source.rate??1)*(c.rate??1)),s});
    });
    return anchors;
  }
  // Marks in the chain matched to action times: each strike to its impact,
  // each feint's break-off to its feint cue (Phase 5).
  const strikes:number[]=[],feints:number[]=[];
  let offset=0;
  source.clips.forEach((c,i)=>{
    if(c.untilSeconds!==undefined)feints.push(offset+c.untilSeconds);
    else for(const s of c.strikes??[])strikes.push(offset+s);
    offset+=lengths[i]!;});
  const n=Math.min(strikes.length,timing.impactsMs.length);
  if(!n)return [{ms:0,s:0},{ms:total*1000,s:total}];
  const marks=[...strikes.slice(0,n).map((s,i)=>({s,ms:timing.impactsMs[i]!})),
    ...feints.slice(0,timing.feintsMs?.length??0).map((s,i)=>({s,ms:timing.feintsMs![i]!}))].sort((a,b)=>a.s-b.s);
  const anchors:WarpAnchor[]=[];
  const first=marks[0]!.ms,lead=marks[0]!.s*1000;
  const windup=lead/(timing.swingRate??1);
  if(first>=windup){
    const drawn=source.coil&&Math.min(source.coil.ms,first-windup);
    anchors.push({ms:first-windup-(drawn??0),s:0});
    if(drawn)anchors.push({ms:first-windup+source.coil!.seconds*1000/(timing.swingRate??1),s:source.coil!.seconds});
  }
  // Physics stage 2: a windup is sped up by at most LAB_WINDUP_FIT; with
  // less time than that, the clip comes in further on (blended from the
  // pose before), its swing at a body's own speed. A 720 ms windup was
  // squeezed into 383 ms before (owner's log, 15 Dec).
  else anchors.push({ms:0,s:Math.max(0,(lead-first*LAB_WINDUP_FIT.maxSpeedUp)/1000)});
  for(const {ms,s} of marks){
    const last=anchors[anchors.length-1]!;
    // Keep the map increasing in both (a later impact never maps earlier).
    if(ms>last.ms&&s>last.s)anchors.push({ms,s});
  }
  const end=anchors[anchors.length-1]!;
  anchors.push({ms:end.ms+(total-end.s)*1000*(timing.recoveryScale??1),s:total});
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
    const d=labClipLength(source.clips[i]!);
    if(at<=d||i===source.clips.length-1)return {index:i,seconds:(source.clips[i]!.fromSeconds??0)+Math.max(0,Math.min(d,at))};
    at-=d;
  }
  return {index:0,seconds:0};
}

/**
 * C6.6 walking: each weapon's directional locomotion (LabLocomotion): guarded
 * walks in four directions and runs where its pack has them. The bow uses
 * the generic locomotion pack (no backward walk there: the unarmed one).
 */
export type LabLocomotionSet=Readonly<Record<"forward"|"back"|"left"|"right",
  {readonly walk:string;readonly run?:string}>>;
/** Each weapon's locomotion sets; a fighter keeps one (LabMoveStyle.choose).
 * Archers: the generic pack. (The longbow pack's bow-held walks and runs,
 * idles and deaths are out: authored without a bow, the bow hand is half
 * open with the bow under the knuckles, or opens while the bow stays in it;
 * owner check, 15 Dec. Back once their bow grip passes the Studio checks.) */
export const LAB_LOCOMOTION_SETS:Readonly<Record<LabFamily,readonly LabLocomotionSet[]>>=Object.freeze({
  "one-hand":[{forward:{walk:"axe-walk-forward",run:"axe-run-forward"},back:{walk:"axe-walk-back",run:"axe-run-back"},left:{walk:"axe-walk-left"},right:{walk:"axe-walk-right"}}],
  dual:[{forward:{walk:"axe-walk-forward",run:"axe-run-forward"},back:{walk:"axe-walk-back",run:"axe-run-back"},left:{walk:"axe-walk-left"},right:{walk:"axe-walk-right"}}],
  "shield":[{forward:{walk:"sword-shield-walk-1",run:"sword-shield-run-1"},back:{walk:"sword-shield-walk-2",run:"sword-shield-run-2"},left:{walk:"sword-shield-strafe-2",run:"sword-shield-strafe-3"},right:{walk:"sword-shield-strafe-1",run:"sword-shield-strafe-4"}}],
  "two-hand":[{forward:{walk:"greatsword-walk-1",run:"greatsword-run-2"},back:{walk:"greatsword-walk-2",run:"greatsword-run-1"},left:{walk:"greatsword-strafe-1",run:"greatsword-strafe-3"},right:{walk:"greatsword-strafe-2",run:"greatsword-strafe-4"}}],
  "bow":[{forward:{walk:"locomotion-walking",run:"locomotion-running"},back:{walk:"axe-unarmed-walk-back",run:"axe-unarmed-run-back"},left:{walk:"locomotion-left-strafe-walking",run:"locomotion-left-strafe"},right:{walk:"locomotion-right-strafe-walking",run:"locomotion-right-strafe"}}],
});

/**
 * Owner (16 Dec): the death a killing blow brings, from the blow (the push
 * in the fighter's own frame: +z ahead, +x its left), its weight and where
 * it landed. From behind: thrown forward (shot through the head, or struck
 * in the back). From the front: a heavy blow throws the body back off its
 * feet; one to the body folds it forward over the wound; one to the head
 * drops it back. From the side (or no blow given): the fighter's own death.
 * Data, tunable.
 */
export const LAB_DEATHS=Object.freeze({
  /** A blow counts as from behind/in front within this angle of the line (deg). */
  lineDeg:60,
  fromBehind:{head:"death-from-back-headshot",body:"death-from-the-back"},
  fromFront:{heavy:"death-flying-back",body:"death-falling-forward",head:"death-falling-back"},
  /** Body regions a frontal blow folds the body over. */
  foldRegions:Object.freeze(["torso","abdomen","chest","pelvis"]) as readonly string[],
});
/** The clips labDeathFor may choose (fetched with a fighter's extras). */
export const LAB_DEATH_CLIPS:readonly string[]=[...Object.values(LAB_DEATHS.fromBehind),...Object.values(LAB_DEATHS.fromFront)];
export function labDeathFor(push:{x:number;z:number}|null,weight:"flinch"|"light"|"heavy"|undefined,region:string|null|undefined):string|null{
  if(!push)return null;
  const len=Math.hypot(push.x,push.z);
  if(len<1e-6)return null;
  const c=Math.cos(LAB_DEATHS.lineDeg*Math.PI/180);
  const head=!!region&&/head|neck/.test(region);
  // Pushed ahead: the blow came from behind.
  if(push.z/len>=c)return head?LAB_DEATHS.fromBehind.head:LAB_DEATHS.fromBehind.body;
  if(-push.z/len>=c){
    if(weight==="heavy")return LAB_DEATHS.fromFront.heavy;
    if(head)return LAB_DEATHS.fromFront.head;
    return region&&LAB_DEATHS.foldRegions.includes(region)?LAB_DEATHS.fromFront.body:LAB_DEATHS.fromFront.head;
  }
  return null;
}

/**
 * 6d stage C: walking with a held draw, the longbow pack's own aim walks in
 * four directions (the whole body: legs, side-on hips and the drawn bow
 * together) in place of the walk with the held aim layered over it.
 */
export const LAB_AIM_WALK={enabled:true,
  set:{forward:{walk:"longbow-aim-walk-forward"},back:{walk:"longbow-aim-walk-back"},
    left:{walk:"longbow-aim-walk-left"},right:{walk:"longbow-aim-walk-right"}} as LabLocomotionSet,
  /** Faster than the aim walks can show (their fastest authored pace times
   * LOCOMOTION_RATE.max), plus this (m/s), the held aim is layered over the
   * run again. */
  fadeMps:.5};
/** 6d stage C: the release out of a held aim (the pack's own recoil, from
 * the overdraw's pose) in place of the quiver draw's release. */
export const LAB_AIM_RECOIL={enabled:true,clipId:"longbow-aim-recoil"};
