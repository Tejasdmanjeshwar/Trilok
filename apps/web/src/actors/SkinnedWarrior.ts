import {loadOptionalClips} from "../core/ClipQueue";
import {clipPose} from "./ClipPose";
import {batchMeleeParts,batchRigidParts} from "./BatchQuiver";
import {snapProp,splitShield} from "./PropBreak";
import type {HeldItem} from "../combat/WeaponWear";
import {refreshSkin} from "../studio/RefreshSkin";
import {blendPoses} from "./BlendPoses";
import {SelfCollision} from "../studio/SelfCollision";
import {posedHead,LAB_REACH_WINDOW_OFFSETS,LAB_CONTACT_DEPTH_METERS,windowReach,longAxis,stopAtReach,estimatedStop} from "./LabBladeReach";
import * as THREE from "three";
import {classifyStrikePath,STRIKE_LINE_FOLLOW_SECONDS,readVisibleStrike,VISIBLE_READ_CONFIG,STRIKE_LINE_LEAD_SECONDS,type StrikeLine,type StrikeLineKind} from "./StrikeLine";
import type {
  CanonicalLocomotionMixer,AnimationClipV1,SampledJointV1,
} from "@trilok/character-core";
import type {BodySphere,IntentCandidate,WeaponId} from "@trilok/combat";
import {createAnimatedWarrior,type AnimatedWarrior,type Motion} from "./AnimatedWarrior";
import type {WarriorRole} from "./warrior";
import {ballisticJump,jumpArc,jumpFlight,type JumpFlight} from "./JumpArc";
import {labMotionPool,strikesLeft,LAB_AIM_WALK,LAB_AIM_RECOIL,type LabLocomotionSet} from "./SkinnedWarriorMotions";
import {HIT_FLASH} from "../combat/ImpactFeel";
import {FOLD_REGIONS,HIT_DIRECTION_CONFIG,fittingReactions,pickReaction,reactionScore,type Flat,type ReactionLean} from "../combat/HitDirection";
/** Phase 3: planned against the defender's own hit volumes, the stop puts
 * the blade this far inside the contact distance (m): into the body, not
 * grazing its edge (at 0.04 m, blows by a short fighter on a tall one's
 * legs missed by 0.09 m). */
const LAB_CONTACT_INSIDE_METERS=.15;
/** Blade thickness plus the contact tolerance (MELEE_CONTACT_CONFIG). */
const LAB_CONTACT_REACH_METERS=.06;
/** A defender's hit sphere in its own frame (x its left, y up, z its
 * forward), for planning a strike against it. */
/** Owner (15 Dec): a follow-up links on at its swing's wind-up, this long
 * before its strike (s): the linked swing is the one whose wind-up starts
 * nearest where the last swing left the weapon. */
/** Owner (16 Dec): a reaction other than the last is taken when it scores
 * at least `least` and within `slack` of the best (1 = leans exactly
 * with the blow). */
const REACTION_VARIETY={least:.6,slack:.25};
const LINK_LEAD_SECONDS=.35;
/** Physics stage 2: the aim solve (the spine turned to keep a nocked arrow
 * on its aim, left and right, up and down): its most turn (deg), how fast it closes the error (per
 * second), its turning speed cap (deg/s), and how fast it eases back off
 * the string (per second). */
export const AIM_SOLVE={enabled:true,maxDeg:45,maxDegPerSecond:240,releaseGainPerSecond:5,
  /** Up and down (deg): a target up or down a slope. */
  maxPitchDeg:30,
  /** A blow shakes the aim: for this long (s) after it, and with a hurt arm
   * or torso, the bow comes back at a share of that speed. */
  shaken:{seconds:.45,share:.2},hurtShare:.45,
  /** Once on its aim (within `deg`) it is held there this much faster, so
   * a change of clip under it does not swing the bow off. */
  steady:{deg:3,gain:4},
  /** The drawn arrow's line is still the arrow's this long after the string
   * has gone (ms): the release falls between two poses. */
  lineMs:120};
/** Physics stage 1: a dodge clip's own ground travel (SkinnedWarrior.dodgeCurve). */
export interface DodgeCurve {readonly clipId:string;readonly meters:number;readonly ms:number;readonly profile:(t:number)=>number}
export interface StrikeBodySphere {readonly center:readonly [number,number,number];readonly radius:number}
/** Phase 3b: the aim search (deg) and the least reach gain (m) it must
 * bring to turn the attacker off the straight line. */
const INTENT_AIM={maxDegrees:20,stepDegrees:4,minGainMeters:.05,tiltMeters:.3,deepMeters:.25};
/** Phase 3b: the attack pools an intent may draw its execution from. */
const INTENT_POOLS:readonly Motion[]=["melee","rapid_melee","heavy_melee","windup","attack"];
const LAB_MIN_CONTACT_METERS=.75;
const LAB_DODGE_BY_TRAVEL=(f:LabFamily,travel:DodgeTravel,jump?:"hop"|"athletic"|null)=>
  labMotionPool(f,"dodge").filter(s=>s.travel===travel&&(travel!=="jump"||(!!jump&&s.jump===jump)));
import {STEP_REACTION} from "../combat/BodyImpact";
import {LAB_INJURED,LAB_INJURED_CLIPS,LAB_TRAVERSAL,LAB_SHORT_DODGES,chainAt,labWindupMs,LAB_WINDUP_FIT,LAB_KEEP_ARMS,LAB_BIG_HEAD_HITS,LAB_GUARD,LAB_KICKS,LAB_KICK_CLIPS,LAB_THRUSTS,labStrikeSource,LAB_LOCOMOTION_SETS,LAB_CLIPS,LAB_DEFAULT_TIMING,LAB_IDLE_BREAKS,LAB_IDLE_BREAK_SECONDS,LAB_ESCAPE_ROLLS,LAB_ESCAPE_ROLL_RISE_SECONDS,LAB_ESCAPE_ROLL_DRAW_SECONDS,LAB_ROLL_TRIM,LAB_LOW_STANCE,LAB_BLOCKS,LAB_MOTIONS,
  LabMoveStyle,labBowWarp,labHeldReleaseWarp,labClipLength,labDeathFor,LAB_CHARGES,LAB_LEAP_METERS,LAB_DEATH_CLIPS,labFeintSource,labRandom,labWarp,sampleWarp,type LabFamily,type LabMotionSource,type LabMotionTiming,type WarpAnchor} from "./SkinnedWarriorMotions";
import {labMeleeFamily,LAB_PLAYER_LOOK,type LabFighterLook} from "./LabOpponents";
import type {HitVolumeSpec} from "../combat/CombatHitVolumes";
import type {StudioHumanModel} from "../studio/StudioHumanModel";
import type {StudioPosePreview} from "../studio/StudioPosePreview";
import {strikingParts,type Part} from "../combat/WeaponSurfaces";
import {propFrame,type PropFrame} from "../studio/PropCollisionShapes";
import {RigWeapon} from "../studio/RigWeapon";
import {recoilPose,recoilTarget,type WeaponReaction} from "../combat/WeaponReaction";
import {steerGuard,type GuardInterception} from "../combat/GuardInterception";
import type {StudioMeleePropPreview} from "../studio/StudioMeleeProps";
import type {StudioRoundShieldPreview} from "../studio/StudioShieldGrip";
import type {StudioBowPreview} from "../studio/StudioArchery";
import type {LabBow} from "./LabBow";
import {FootSlideProbe,GroundGapProbe,type SlideStats,type GroundGapStats} from "./LabFeelProbe";
import type {EvasionSphere} from "./Evasion";
import {PosePopProbe,type LayerWeights,type PopReport,type Quat} from "./PoseProbe";
import {turnChain,hangAs,additive,breakOff,type BrokenOff,carryHipTurn,carryHipTurnChain,hipYaw,travelInTurnedHips,turnHips,CLIP_DESPIKE_RULES,CorrectionLimiter,despikeRotations,featheredMask,Inertializer,SolverSmoother,SOLVER_SMOOTHING,maskedBlend,POSE_LAYER_CONFIG,worldToDelta,easeHeldOff,type HeldOff} from "./PoseLayers";
import {PROCEDURAL_POSE_CONFIG,ProceduralPose} from "./ProceduralPose";
import {labFrameTime,labNow,labReview} from "../core/LabClock";
import type {CombatLocomotionIntent} from "../movement/CombatMovementController";
import {labGait} from "./LabGait";
import {LabFootLock,placeLimb,solveLeg,turnBone} from "./LabFootLock";
import {FALLS,GET_UPS,KNOCKDOWN_CLIPS,able,fallClips,fallPace,fresh,risePace,vigour,type FallId,type GetUp,type Lying} from "../combat/Knockdown";
import {SkinWounds,type SkinContact,type WoundKind} from "../effects/SkinWounds";
import {BodySkin,lowestSkin,skinClearance,type SkinPoint} from "../characters/geometry/BodySkin";
import {LabGrounding} from "./LabGrounding";
import {blendedSway,clipTravel,fromTurnedHips,LOCOMOTION_SWAY} from "./LocomotionSway";
import {footDerivedPath,footPathOffset,FOOT_ROOT_MOTION,startPhase,type FootPath} from "./FootRootMotion";
import {RigidProp,localBox,localPoints} from "./LabPropPhysics";
import {LabRagdoll,type RagdollRest} from "./LabRagdoll";
import {BODY_IMPACT} from "../combat/BodyImpact";
import {clipStance,footSweepSpeed,idealClipSlide,LOCOMOTION_SWEEP_SAMPLES,LabLocomotion,LOCOMOTION_RATE,LOCOMOTION_STOP,type LocomotionClip} from "./LabLocomotion";
import {LabActionStates,labActionState,type LabActionState} from "./LabActionStates";
import {REACTION_PACE,type HitWeight} from "../combat/HitReactions";
import {walkDuringStrike,clipForward,clipLateral,clipTravelCurve,LAB_DODGE_ROOT_METERS,LAB_ROOT_MOTIONS,LAB_UNPLANNED_TRAVEL_METERS,planStrikeWarp,travelScale,
  type StrikeWarpPlan,AVERAGE_CLOSE_SPEED,clipTravelFrom} from "./LabRootMotion";
import {HandedClips} from "./HandedClips";
import type {WaistBelt} from "../studio/StudioWaistBelt";
import {CARRY,CARRY_CLIPS,HAND_OF,PICK_UP,SLIDE_CLIPS,SNATCH,leadAt,planCarry,reachAt,restPose,mirroredRest,EXCHANGE,otherSide,restRotation,restsOn,snatchShare,stoop,type CarryItem,type CarryPlace,type CarryPlan,type CarryStep,type Hand,type Held,type Places} from "./WeaponCarry";
import {hasStudioTrajectory,studioTrajectoryOffset} from "../studio/StudioRootTrajectory";
import {SOUND_BODY,type BodyCondition,type Swinging} from "../combat/BodyCondition";
import {soleTarget,swingRise,footErrors,GROUND_IK,groundNormal,pelvisError,slopeTurn,type GroundQuery,type Side} from "./GroundIK";

/** The Studio character code, loaded only when a skinned actor is made (it
 * is large; the default Lab never downloads it). */
async function studioModules(){
  const [human,morph,posing,melee,archery,directional,library,core,grip,shield,skin,holder,belt]=await Promise.all([
    import("../studio/StudioHumanModel"),import("../studio/StudioMorphCatalog"),
    import("../studio/StudioPosePreview"),import("../studio/StudioMeleeProps"),
    import("../studio/StudioArchery"),import("../studio/StudioDirectionalLocomotion"),
    import("../studio/StudioAnimationLibrary"),import("@trilok/character-core"),
    import("../studio/StudioFullBodyGrip"),import("../studio/StudioShieldGrip"),
    import("../studio/StudioSkinMaterial"),import("../studio/StudioMeleeHolder"),
    import("../studio/StudioWaistBelt"),
  ]);
  const bow=await import("./LabBow");
  return {buildStudioHuman:human.buildStudioHuman,defaultStudioMorphState:morph.defaultStudioMorphState,
    StudioPosePreview:posing.StudioPosePreview,StudioMeleePropPreview:melee.StudioMeleePropPreview,
    StudioBowPreview:archery.StudioBowPreview,mirroredBowResult:archery.mirroredBowResult,installDirectionalLocomotion:directional.installDirectionalLocomotion,
    loadStudioLocomotionLibrary:library.loadStudioLocomotionLibrary,
    CanonicalLocomotionMixer:core.CanonicalLocomotionMixer,withHeldGrip:grip.withHeldGrip,
    canonicalBodyMask:core.canonicalBodyMask,mirrorRestDeltaClip:core.mirrorRestDeltaClip,
    StudioRoundShieldPreview:shield.StudioRoundShieldPreview,
    applyStudioSkinMaterial:skin.applyStudioSkinMaterial,
    createMeleeHolderMesh:holder.createMeleeHolderMesh,holderHangsAt:holder.holderHangsAt,createWaistBelt:belt.createWaistBelt,bodySkin:holder.bodySkin,signedDistance:holder.signedDistance,objectSamplePoints:holder.objectSamplePoints,LabBow:bow.LabBow};
}
type StudioModules=Awaited<ReturnType<typeof studioModules>>;

/**
 * C6.6 Lab integration: the Studio's skinned MakeHuman character presents a
 * Gameplay Lab combatant (L1), at its own human size (phase A).
 *
 * Presentation only. The legacy combat proxy (createAnimatedWarrior) keeps
 * the root (moved by the movement controller) and keeps animating; it is
 * only no longer drawn. Once the body is built, the combat's hit volumes move
 * onto its bones (onBody, CombatHitVolumes.rebind), projectiles leave from
 * its hands and embed in it, and the camera frames it by its measured
 * height. The body plays the Studio's locomotion mixer from the movement
 * intent, a weapon-ready idle when standing, and source clips for combat
 * motions from its weapon family's pools (SkinnedWarriorMotions), timed so
 * their strikes land on the combat's own impact ticks.
 */
const clipFiles=import.meta.glob<AnimationClipV1>([
  "../../../../assets/animations/library/actions/*.clip.json",
  "../../../../assets/animations/library/combat/*.clip.json",
  "../../../../assets/animations/library/locomotion/traversal/*.clip.json",
  "../../../../assets/animations/library/combat-actions/*.clip.json",
  "../../../../assets/animations/library/archery-actions/*.clip.json",
  "../../../../assets/animations/library/mixamo-packs/sword-shield/*.clip.json",
  "../../../../assets/animations/library/mixamo-packs/greatsword/*.clip.json",
  "../../../../assets/animations/library/mixamo-packs/axe/*.clip.json",
  "../../../../assets/animations/library/mixamo-packs/dodge/*.clip.json",
  "../../../../assets/animations/library/mixamo-packs/locomotion/*.clip.json",
  "../../../../assets/animations/library/mixamo-packs/longbow/*.clip.json",
  "../../../../assets/animations/library/mixamo-packs/hit/*.clip.json",
  "../../../../assets/animations/library/mixamo-packs/combo/*.clip.json",
  "../../../../assets/animations/library/mixamo-packs/death/*.clip.json",
  "../../../../assets/animations/library/mixamo-packs/injured/*.clip.json",
  "../../../../assets/animations/library/mixamo-packs/adventure/*.clip.json",
  "../../../../assets/animations/library/mixamo-packs/knockdown/*.clip.json",
  "../../../../assets/animations/library/mixamo-packs/getup/getup-getting-up-{1,2,3}.clip.json",
  "../../../../assets/animations/library/mixamo-packs/getup/getup-stumble-backwards.clip.json",
  "../../../../assets/animations/library/mixamo-packs/getup/getup-lifting.clip.json",
],{import:"default"});
const clipCache=new Map<string,Promise<AnimationClipV1>>();
/** The get-up and the fall's clip shown last, by either fighter in any fight. */
const lastShown:{getUp?:GetUp;fall?:string}={};
/** The longest step a body integrates in one frame (s): the caller's cap
 * (a real hitch only; at 0.05 a slow device's body lagged its world). */
const LAB_FRAME_DELTA_CAP=.25;
/** Phase 6: the hit motions whose clips are chosen by the blow's direction. */
const HIT_MOTIONS:readonly Motion[]=["hit","hit_heavy","hit_arm","hit_head"];
/** Empty hands: held up to fight (its first frame), and hanging at ease. */
const FISTS_CLIP="ual1-punch-jab",EASE_CLIP="axe-unarmed-idle";
const QUIVER_CLIP="archer-draw-arrow-from-quiver",RELEASE_CLIP="archer-bow-shot-release";
/** 6c close-out: a full draw held past the quiver clip plays the longbow
 * pack's aim (over the walking legs when it steps), not a frozen frame. */
const AIM_HOLD_CLIP="longbow-aim-overdraw";
/** How much of the overdraw hold plays, there and back (s): its pose stays
 * within 10 deg of the full draw the release starts from (measured). */
export const AIM_HOLD_SPAN={seconds:1};
/** The clips that hold a drawn bow aimed (the draw, and the held aim past
 * it): layered over walking legs with the draw's side-on hip turn carried
 * in the spine, and the release out of them. Physics stage 2 (owner's
 * report: the archer aimed the wrong way): the held aim and the release were
 * missing here, so walking with them dropped the hip turn and the arrow
 * pointed 93-138 deg off the opponent. */
const aimingClip=(id:string|null):boolean=>id===QUIVER_CLIP||id===AIM_HOLD_CLIP||id===RELEASE_CLIP||id===LAB_AIM_RECOIL.clipId;
/** The clip that looses the arrow and its release (s of clip). */
const releaseAt=(id:string|null):number|null=>id===RELEASE_CLIP||id===LAB_AIM_RECOIL.clipId?LAB_CLIPS[id]?.strikes[0]??0:null;
/** 6c: the kneel out of an escape roll. It rises this long after the
 * shot's release (s of clip), at `riseRate` through the roll's own rise; at
 * once when the gait asks it to move (share of a walk, for `moveHeldMs`), when another motion
 * takes over (a hit, a dodge), or after `maxHoldMs` without a shot. */
/**
 * 6d stage D (owner: death). The grip opens partway into the fall (this
 * share of the death clip, or at ground contact if sooner) and the weapons
 * in hand fall as rigid props (LabPropPhysics); the body goes from its death
 * clip to a ragdoll (LabRagdoll) when it reaches the ground: the pelvis or
 * the chest within these heights of the floor (m), or the clip's last
 * `endShare`. From there on physics alone has it (owner, 24 Dec). A shield is let go of
 * like any weapon (owner, 25 Dec: strapped to the arm it went through the
 * ground).
 */
export const LAB_DEATH_PHYSICS={enabled:true,gripOpensShare:.3,contact:{pelvis:.32,chest:.34},endShare:.92,
  /** Owner (18 Dec: the weapon "gets teleported or thrown away a large
   * distance"; "see how we lose grip naturally"). From `gripOpensShare` the
   * fingers loosen over `looseSeconds` (PROP_PHYSICS.gripTau: the weapon
   * hangs, pivots and slides in the hand) and let go when the hand comes
   * down within `handFloorMeters` of the ground, when the weapon itself
   * touches it, or when the grip has gone: it drops by the hand, not
   * flung by the arm's swing. */
  drop:{looseSeconds:.6,handFloorMeters:.08},
  /** A bow's mass (kg; a longbow 0.7-1 kg). Melee weapons: BODY_IMPACT. */
  bowMassKg:.9,
  /** A round shield's (kg). */
  shieldMassKg:3.5,
  /** Speeds at the hand-over are averaged over this long (s). */
  speedWindowSeconds:.1,
  /** The particle roles the ragdoll starts from (their last frame gives its speed). */
  roles:["pelvis","spine_lower","chest","neck","head",...["shoulder","elbow","wrist","palm","hip","knee","ankle","toe"]
    .flatMap(r=>[r+"_left",r+"_right"])] as readonly string[]};
export const KNEEL_EXIT={afterReleaseSeconds:.2,riseRate:1.3,moveGait:.3,moveHeldMs:150,maxHoldMs:2500};
/** Review: one weapon's drop at a death (LAB_DEATH_PHYSICS.drop). */
interface DropReport{v:number;w:number;size:number[];jumpMeters?:number;released?:string;releaseAfterMs?:number;releaseMps?:number;restFromHandMeters?:number;travelMeters?:number}
function loadClip(id:string):Promise<AnimationClipV1>{
  const known=clipCache.get(id);
  if(known)return known;
  const file=LAB_CLIPS[id]?.file;
  const loader=file&&clipFiles["../../../../assets/animations/library/"+file+".clip.json"];
  if(!loader)return Promise.reject(new Error("Unknown Lab clip "+id));
  // A failed download is retried (twice, with a pause), and forgotten if it
  // still fails, so a later request tries again (C6.6 loading).
  const attempt=(n:number):Promise<AnimationClipV1>=>loader().catch(error=>n>=2?Promise.reject(error):
    new Promise<void>(r=>setTimeout(r,400*(n+1))).then(()=>attempt(n+1)));
  let loading=attempt(0);
  if(id===RELEASE_CLIP){
    // As in the Studio: Bow · release starts where Bow · arrow from quiver
    // ends (full draw), easing into its own motion (StudioPoseMatch).
    const raw=loading;
    loading=Promise.all([raw,loadClip(QUIVER_CLIP),import("../studio/StudioPoseMatch"),
      import("../studio/StudioAnimationLibrary")])
      .then(([release,quiver,match,library])=>match.matchClipStart(release,quiver,library.RELEASE_MATCH_SECONDS));
  }
  // Phase 1: isolated one-sample jerks in the source are spread out.
  if(LAB_DESPIKE)loading=loading.then(despikeClip);
  loading=loading.catch(error=>{clipCache.delete(id);throw error;});
  clipCache.set(id,loading);
  return loading;
}
const LAB_DESPIKE=!(typeof location!=="undefined"&&/[?&](poseLayers=off|poseLayersOff=[^&]*despike)/.test(location.search));
/** Source samples repaired by despikeClip, per clip (review). */
export const labDespiked:Record<string,number>={};
function despikeClip(clip:AnimationClipV1):AnimationClipV1{
  let total=0;
  const tracks=clip.tracks.map(track=>{
    if(track.channel!=="rotation")return track;
    let values=track.values as never,repaired=0;
    for(const rule of CLIP_DESPIKE_RULES){const r=despikeRotations(track.timesSeconds,values,rule);values=r.values as never;repaired+=r.repaired;}
    total+=repaired;
    return repaired?{...track,values}:track;
  });
  labDespiked[clip.id??"clip"]=total;
  return total?{...clip,tracks}:clip;
}
/** F batch (review): the slide probe files travel faster than this (m/s)
 * as "run", so walking and strafing are read on their own. */
const LAB_PROBE_RUN_SPEED=2;
// F: the gait (the walk's cadence, direction and the foot lock's stance)
// reads the root's ground velocity through a short filter. The 80 ms one the
// procedural lean wants made the walk trail the body by ~4 frames (measured
// 67 ms, ~0.5 m/s while speeding up or stopping): planted feet slid until
// the lock let go, and the walk played on after the body had stopped.
const LAB_GAIT_SMOOTH_SECONDS=.02;
const LAB_LEAN_SMOOTH_SECONDS=.08;
/** A weapon caught in the other's body: its other end comes with the hand,
 * toward this far below the shoulder (share of the height), by at most so much
 * (rad). The foot against that body: at least so far `apart` from the wound
 * (m), its middle so far off the skin (`sole`, m). */
const CAUGHT={below:.12,maxRad:.7,apart:.16,sole:.035};
/** Movement rework: the cardinal directions' angles (rad; + left), for start phase matching. */
const START_ANGLE={forward:0,left:Math.PI/2,back:Math.PI,right:-Math.PI/2} as const;
/** Movement rework (owner, 18 Dec): walking, the grounding rests the foot
 * the clips have planted on the floor (not the lowest joint, often the
 * swinging toe: measured in game, the swing toe passed 0-5 cm below the
 * planted foot's sole, scraping through the floor). */
export const LOCOMOTION_GROUNDING={plantedFoot:true};
/** Ground IK batch: every clip is grounded to its own lift (clipLift).
 * `rate`: samples per second. */
export const GROUND_LIFT={enabled:true,rate:30,
  /** A whole-body lift that never reaches this is the retarget's drift, not
   * a hop (a strike held both feet 3 cm up for 0.4 s): shown on the floor
   * (m). Real hops and dives measured 15-50 cm. */
  minFlight:.06,
  /** Nor can a body stay up longer than gravity lets it (s; a 50 cm dive is
   * .64 s): a height held longer is drift too (a death clip lay 8 cm over
   * the floor for 1.7 s, measured on the skin). */
  longestFlight:.7}
/** Ground IK batch: each stretch where the whole body is off the ground
 * but never higher than `minFlight` is put back down (the feet keep their
 * lift above the body's), and so is any height held for `longest` samples.
 * In place. */
export function groundShallowFlight(lift:{readonly body:Float32Array;readonly [part:string]:Float32Array},minFlight:number,longest=Infinity):void{
  const b=lift.body,parts=Object.values(lift).filter(a=>a!==b);
  const held=new Float32Array(b.length);
  for(let i=0;i+longest<=b.length;i++){
    const low=Math.min(...b.subarray(i,i+longest));
    if(low>0)for(let k=i;k<i+longest;k++)held[k]=Math.max(held[k]!,low);
  }
  held.forEach((h,k)=>{for(const a of [...parts,b])a[k]=Math.max(0,a[k]!-h);});
  for(let i=0;i<b.length;){
    if(!(b[i]!>0)){i++;continue;}
    let j=i,peak=0;
    while(j<b.length&&b[j]!>0){peak=Math.max(peak,b[j]!);j++;}
    if(peak<minFlight)for(let k=i;k<j;k++){
      for(const a of parts)a[k]=Math.max(0,a[k]!-b[k]!);
      b[k]=0;
    }
    i=j;
  }
};
/** Phase 1: motions whose clip may play on the upper body over walking
 * legs (a guard, a windup, a bow shot); the others keep their own legs (a
 * lunge, a roll, a fall). */
const LAB_MASKABLE=new Set<Motion>(["parry","windup"]);
const labMaskable=(m:Motion,f:LabFamily)=>LAB_MASKABLE.has(m)||(f==="bow"&&(m==="attack"||m==="intercept"));
/** Phase 1: how much look-at and lean each motion allows (1 if unlisted). */
const LAB_PROCEDURAL_ALLOW:Partial<Record<Motion,number>>={dodge:.3,defeat:0,victory:.3,hit:.5,hit_heavy:.3,hit_arm:.5,hit_head:.2};
/** Phase 1: the recoil kick's first swing by hit weight (deg). */
/** C6.6 Phase 2: the anticipation of a coming blow: how fast it eases in
 * and out (s, full range) and how much of the guard clip the upper body
 * takes (0..1). The weight shift is PROCEDURAL_POSE_CONFIG.brace. */
export const BRACE_CONFIG={inSeconds:.18,outSeconds:.35,guardWeight:.8};
/** A shield held against a bow (owner, 24 Dec): its middle is carried to
 * `ahead` of the breastbone on the line to the archer (m), over `seconds`;
 * the block's own pose holds it half a metre to the side of the chest. */
export const COVER_CONFIG={ahead:.36,drop:.1,seconds:.22,passes:3,turnDeg:50};
/** The free hand on a wound: the injury it takes, how long it takes to get
 * there (s), the wrist's place from chest to hips and off the body's middle
 * (m, + left and ahead), where the elbow hangs and the fingers point (left,
 * up, ahead), and the pace it is let go at. */
const HOLD_WOUND={from:.3,seconds:.45,down:.68,side:.035,elbow:[.35,-1,-.45],fingers:[-1,-.15,-.05],belowMps:3.2,
  /** The wrist and the forearm this far off the trunk (m): the hand lies on it. */
  off:.036,forearm:.044,fingertips:.016,hand:.17} as const;
const LAB_KICK_DEG={flinch:5,light:8,heavy:12};
/** The pre-Phase 1 blend lengths (s), for `?poseLayers=off`. */
/** Ground this far under a body going down, gone in one `step` (m): an edge. */
const EDGE_FALL={meters:.6,step:.4,
  /** Come to rest: no joint faster than this (m/s) for that long (s), or so
   * long after it landed. */
  still:{mps:.5,seconds:.2,most:1.6},
  /** Its landing is judged once the whole trunk is down (s). */
  landSeconds:.08,
  /** How long the first pose of getting up takes to come out of the heap (s). */
  blendSeconds:.55} as const;
/** A falling body is laid along the ground under it as its hips come down:
 * from and to these shares of its standing hip height, on the slope over
 * `span` (m, about a body's length), at most `maxDeg`. */
const LAY_ON_GROUND={from:.95,to:.4,span:1.2,maxDeg:35};
/** Knocked down: a limb the clip has this near the floor leans on it, and
 * one this far off does not (m); the most a limb and the whole body are moved
 * to meet the ground (m); how long lying blends into getting up (s). */
/** How long a dodge's clip takes to have the whole body (ms, measured). */
const EVASION_BLEND_MS=220;
const ON_GROUND={near:.05,off:.2,reachMeters:.3,mostMeters:.4,riseBlendSeconds:.3,
  /** What a hand holds stays this far over the ground (m), turned by at most this (rad). */
  propMeters:.02,propTurn:1.4};
const LEGACY_BLEND_SECONDS={default:.15,player:.08,hit:.05,idle:.15};
/** A blow on a body moving faster than this is taken on its own legs (m/s). */
const HIT_ON_LEGS_MPS=.3;
/** In a dodge the body is off its feet with its hips under this share of
 * their standing height, or both feet this high (m). */
const OFF_FEET={hips:.72,lift:.08,
  /** ... and rolling with its hips tipped over this far (cosine). */
  over:.5};
/** A finished clip hands back to the weapon idle after this long (ms). */
const RETURN_TO_IDLE_MS=120;
/** The proxy heights the Lab camera was framed for (m). */
export const PROXY_HEIGHT_METERS:Readonly<Record<WarriorRole,number>>={archer:2.75,rakshasa:3.3};

/** What the body tells the Lab once it is built (and after a restyle). */
export interface SkinnedBodyInfo {
  readonly heightMeters:number;
  readonly hitVolumes:readonly HitVolumeSpec[];
}
export type DodgeTravel="side"|"left"|"right"|"back"|"short"|"jump";
export interface SkinnedWarrior extends AnimatedWarrior {
  /** The skinned character is loaded and drawn (the proxy until then). */
  readonly skinnedReady:boolean;
  readonly selfCollision:SelfCollision|undefined;
  contactBody():BodySphere[];
  steerContact(object:THREE.Object3D,point:THREE.Vector3,target:THREE.Vector3):boolean;
  /** After the bodies' contacts: an arm they held off its pose comes back to
   * it by degrees once let go. */
  /** An arm or a leg bent so its point `from` comes to `to` (a wall). */
  steerLimb(region:"left_arm"|"right_arm"|"left_leg"|"right_leg",from:THREE.Vector3,to:THREE.Vector3):boolean;
  settleContact(seconds:number):void;
  bindWeapon():{object:THREE.Object3D;frame:PropFrame;twoHands:boolean}|null;
  guardFrame(shielded:boolean):PropFrame|null;
  /** The shield on its arm (null: none, slung with the bow out, or dropped):
   * it stops what meets it, raised or not. */
  carriedShield():{readonly object:THREE.Object3D;readonly frame:PropFrame}|null;
  soleSample():import("../effects/Footfalls").SoleSample|null;
  /** The swing shown moves on its clip's own feet, not on the gait. */
  readonly ownFootwork:boolean;
  /** The bodies touch: the clip's lunge carries this fighter no further. */
  stopAdvance():void;
  /** After the body was moved past its pose: held feet back where they stood. */
  keepSoles():void;
  kickingFoot():{base:THREE.Vector3;tip:THREE.Vector3}|null;
  contactArms():THREE.Object3D[];
  incomingBlade():PropFrame|null;
  repelWeapon(point:THREE.Vector3,response:WeaponReaction,shielded?:boolean,local?:THREE.Vector3):void;
  interceptGuard(hit:GuardInterception,blade:PropFrame,shielded:boolean,now:number,impact:number):void;
  /** Held geometry for the optional contact overlay, excluding dropped props. */
  contactProps():THREE.Object3D[];
  /** Why the character could not be built (the proxy stays), or null. */
  readonly buildFault:string|null;
  /** The body asked for last is built and its clips are loaded: it can be
   * shown (false while a new opponent's body is being built). */
  readonly presentReady:boolean;
  /** Its required animations failed to download (after retries). */
  readonly clipFault:string|null;
  /** C6.6 loading, ms: code, body (download and morph; with the Studio's
   * stages: source, body-atlas, body-morph), clips. */
  readonly loadTimings:Readonly<Record<string,number>>;
  readonly look:LabFighterLook;
  /** Measured standing height (m) of the body shown, or the proxy's. */
  readonly heightMeters:number;
  /** Called with the body each time one is built (now, if it is ready). */
  onBody(listener:(info:SkinnedBodyInfo)=>void):void;
  /** A new body and weapons (a new opponent); the old one shows until the
   * new one is built. */
  restyle(look:LabFighterLook,seed:number):void;
  /** Chooses the next dodge clip and says which way it travels, so the
   * root moves the way the body does. */
  pickDodge(prefer?:DodgeTravel):DodgeTravel;
  /** 6c: this fighter's dodge clip for a way, and its hit volumes posed by
   * it `ms` after the press (actor frame, in place: its trajectory's sway
   * and drop shown as the body shows them); null without one. */
  evasionBody(prefer:DodgeTravel):{clipId:string;at(ms:number):readonly EvasionSphere[]|null}|null;
  /** 6c: the blade (or kicking foot) at the running motion's next strike,
   * `offsets` seconds of clip around it, in world space from where the
   * fighter stands, with the strike's own travel still to come added; null
   * when no strike comes. */
  strikeAhead(offsets:readonly number[]):{dt:number;base:THREE.Vector3;tip:THREE.Vector3}[]|null;
  /** Owner (15 Dec): how far (m) the weapon's tip is now from where an
   * intent candidate's swing starts (its clip's first frame, actor frame):
   * a follow-up links on from where the last swing left the weapon. Null
   * when either is unknown (no swing shown, no blade). */
  linkMeters(clipId:string):number|null;
  /** Physics stage 1: a dodge's own ground travel, from where it starts at
   * its rate: how far the clip carries this body (m), over how long (ms),
   * and its curve (share of the meters at a share of the time, never
   * backing up). For `prefer`, that way's clip; without, the picked dodge.
   * Null for an in-place dodge (under LAB_DODGE_ROOT_METERS) or none loaded. */
  dodgeCurve(prefer?:DodgeTravel):DodgeCurve|null;
  /** Physics stage 2: the next heavy hit plays the stepping reaction
   * (STEP_REACTION), its arms in the fighter's guard; its travel curve, the
   * caller carries the body on it. Null when not loaded. */
  stepReaction():DodgeCurve|null;
  /** The next heavy hit knocks the body down and it gets up again
   * (combat/Knockdown), from a body moving at `mps`: the fall's own travel,
   * the caller carries the body on it (`heading`: which way in the body's own
   * frame), when it lands and when it is up (ms). Null when not loaded. */
  knockdown(fall:FallId,mps:number):(DodgeCurve&{readonly heading:Flat;readonly fromSeconds:number;
    readonly landsMs:number;readonly upMs:number;readonly getUp:string;readonly vigour:number})|null;
  /** Knocked down, until it is on its feet again. */
  readonly floored:boolean;
  /** Where its hips are (world), as posed last. */
  hipsAt(out:THREE.Vector3):THREE.Vector3|null;
  /** Owner (16 Dec): the short dodge (LAB_SHORT_DODGES) plays next: a slip
   * (in place, null returned) or a side step (its travel curve returned). */
  shortDodge(way:"left"|"right",kind:"slip"|"step"):DodgeCurve|null;
  /** The stepping reaction asked for is not played (no room behind). */
  dropStepReaction():void;
  /** Which way the drawn arrow is wanted (world, unit; null: level, at the
   * opponent). The body turns to it as far and as fast as it can. */
  aimArrow(direction:THREE.Vector3|null):void;
  /** The drawn arrow as last shown (nock to rest, world): the way it will
   * fly. Null with none on the string. */
  readonly drawnArrow:{readonly nock:THREE.Vector3;readonly rest:THREE.Vector3}|null;
  /** Physics stage 2 (aim solve): how far the drawn arrow points off its
   * aim (deg; null with none on the string), and the spine's turn. */
  readonly aimErrorDeg:number|null;
  readonly aimTwistDeg:number;readonly aimPitchDeg:number;
  /** Whether the last hit played started the stepping reaction. */
  readonly stepTaken:boolean;
  /** R3.1: how far the picked dodge's own clip carries the body (m); 0 for
   * an in-place dodge (the caller steps the root instead). */
  dodgeTravelMeters():number;
  /** The next dodge's clip does not move the body (the caller moves it: a
   * reaction dodge's quick clearing burst). */
  suppressDodgeTravel():void;
  /** C6.6 6c: the next dodge is this weapon's escape roll, played at `rate`
   * (its clip's own speed is 1); false when it has none (or not loaded). */
  /** Plays the family's escape roll at `rate`; null without one. The rise
   * lead: how long before the roll's end it is back on its feet (ms), where
   * a draw readied then is layered on (LAB_ESCAPE_ROLL_RISE_SECONDS). */
  /** Drops an escape roll asked for but not played (no room for it). */
  cancelEscapeRoll():void;
  escapeRoll(rate:number,kneel?:boolean,meters?:number):{riseLeadMs:number;
    /** 6d stage C: how long before the roll's end a waiting draw starts (ms;
     * LAB_ESCAPE_ROLL_DRAW_SECONDS, else the rise). */
    drawLeadMs:number;ms:number;startSeconds:number;
    /** What the trimmed clip itself travels on this body (m), and its travel curve. */
    clipMeters?:number;profile?:(t:number)=>number}|null;
  /** 6c: kneeling out of an escape roll (its legs held low, the upper body
   * drawing and shooting); it rises after the shot's release. */
  readonly kneeling:boolean;
  /** Physics stage 1: where the head looks (the opponent), apart from where
   * the body faces (a turn at the body's rate, a roll's way out): the eyes
   * and head lead, the body follows. */
  lookAt(target:THREE.Vector3):void;
  /** Why the last kneel ended (log). */
  readonly kneelExit:string;
  /** 6c close-out: the jump it can make now (JUMP_ABILITY); null: none. */
  jumpTier:"hop"|"athletic"|null;
  /** 7a: the next parry shows a block (the guard taking the blow) rather
   * than a deflection; false when the family has no block clip. */
  pickParry(block:boolean):boolean;
  /** 6c close-out: lower the stance (0..1, knees bent) ahead of low swings. */
  lowStance(level:number):void;
  /** Standing hip height (m). */
  readonly hipHeightMeters:number;
  /** The next hit's weight, decided by the combat (HitReactions). */
  hitWeight(weight:HitWeight):void;
  /** Phase 6: the next hit's blow pushes this way (world, on the ground):
   * the reaction clip, the torso's kick follow it. */
  hitFrom(direction:Flat,regionId?:string|null):void;
  /** Phase 6: the torso is jolted toward `direction` (world) by about
   * `degrees` (an attacker's blade bouncing off armour). */
  jolt(direction:Flat,degrees:number):void;
  /** Owner (C6.6 balance): the head slips toward `direction` (world) by
   * instinct, about `degrees` (ProceduralPose.slip). */
  slip(direction:Flat,degrees:number):void;
  /** How tired and injured the body is (BodyCondition): it breathes hard and
   * stoops, limps on a hurt leg and curls over its wounds. */
  condition(state:BodyCondition):void;
  /** A wound in the skin where it was struck (SkinWounds): `travel` the way
   * the edge went, `way` an arrow's flight, `grave` 0-1. Where it is. */
  wound(kind:WoundKind,point:THREE.Vector3,travel:THREE.Vector3|null,grave:number,way?:THREE.Vector3):SkinContact|null;
  /** Every open wound (SkinWounds.bleeding), and the trunk as posed, in life
   * or death: what meets the ground when it goes down. */
  bleeding:SkinWounds["bleeding"];
  trunk():{center:readonly number[];radius:number}[];
  /** The hands on what it strikes with now. */
  readonly swinging:Swinging;
  /** A jump's flight over the ground on its way (JumpFlight), readied as
   * the next dodge; null when it cannot show it. */
  jump(clipId:string,ground:(seconds:number,height:number)=>number):JumpFlight|null;
  /** Off the ground for `ms` (a fall): its feet do not reach for it. */
  offGround(ms:number):void;
  /** Physics alone has the body (LabRagdoll): whether it went over an edge,
   * where its hips are, how hard it met the ground (m/s; null: still in the
   * air) and whether it has come to rest. */
  readonly limp:{readonly fell:boolean;readonly at:THREE.Vector3;readonly landedMps:number|null;readonly still:boolean}|null;
  /** Knocked off an edge: physics has the body from now. */
  fallLimp():boolean;
  /** Alive and at rest after a fall: its actor is put where it lies, and it
   * gets up from there. */
  riseFromFall():{clip:string;lying:Lying;ms:number;vigour:number}|null;
  /** The next stagger plays this clip: a hard landing, a slip. */
  reactWith(clipId:string):boolean;
  /** A clip that travels forward, readied as the next dodge (LAB_TRAVERSAL):
   * how far and how long it goes; null when it cannot show it. */
  traverse(clipId:string,rate:number,startSeconds:number):DodgeCurve|null;
  /** Phase 6: the body glows briefly (0..1, see HIT_FLASH). */
  flash(strength:number):void;
  /** Phase 6: the body's glow now (0..1; review). */
  readonly flashLevel:number;
  /** Phase 6: the last directional reaction (clip, how well its lean
   * matched, both in the fighter's frame), for the log. */
  readonly lastReaction:{clip:string;score:number;lean:Flat;push:Flat}|null;
  /** The action state (LabActionStates) and whether a hit's stagger still
   * holds the fighter (the combat waits before it may act). */
  readonly actionState:LabActionState;
  recovering(now:number):boolean;
  /** The body is committed to its dodge, jump or guard until then (ms): a
   * return to idle asked for before waits. */
  commit(until:number):void;
  /** The weapon the current swing strikes with (either hand's), or null
   * without a melee weapon. */
  readonly strikingWeapon:string|null;
  /** Dual wielding: the swing shown strikes with the left hand's weapon. */
  readonly strikingOffhand:boolean;
  /** 7c: a held thing breaks: a shield falls off the arm, a weapon snaps
   * and what comes off falls (`velocity`: how the blow sends it, m/s). */
  breakHeld(item:HeldItem,velocity:THREE.Vector3):void;
  /** Weapons change hands (WeaponCarry): what is asked for is drawn from the
   * body, what is held put away or let fall. When it is in hand and ready
   * (ms), or null: nothing to do, or what is asked for is not on the body. */
  carry(to:Held,options?:{readonly drop?:boolean}):number|null;
  /** What it holds, whether its hands are at work on a weapon, and where its
   * things are. */
  readonly carried:{readonly held:Held;readonly busy:boolean;readonly places:Places};
  /** All of it at once: `to` in hand, the rest on the body. */
  arrange(to:Held):void;
  /** The hand it strikes with and draws the string with, and the one a thing
   * of its own is held in. */
  readonly mainHand:Hand;
  handOf(item:CarryItem):Hand;
  /** What is in its hands goes over to the other one (ms until it is ready
   * to fight with it again); null: not now, or not with this weapon. */
  changeHands():number|null;
  /** Gets its gear and clips ready for the other hand, a little a frame;
   * true once they are. */
  readyOtherHand():boolean;
  /** Out of the hand and away (a blow tore it out, or it is let fall). */
  letGo(item:CarryItem,velocity:THREE.Vector3):boolean;
  /** Its weapon stays in the other's body (combat/PairedSequence): there it
   * rides `bone`, `depth` (m) in from the skin at `point`, its hands on it,
   * until it is let out. `aside`: the most it is moved for that (m). */
  catchWeapon(at:SkinContact,way:THREE.Vector3,depth:number,point:boolean,aside:number):boolean;
  freeWeapon():boolean;
  readonly weaponCaught:boolean;
  /** Pulls at the caught weapon: `out` (m) along itself toward the hand, the
   * nearer foot brought onto the other's skin at `brace` by `foot` (0-1). */
  pullWeapon(out:number,brace:SkinContact|null,foot:number):void;
  /** Where a foot coming from `from` finds these regions of this body (`onto`),
   * clear of the wound at `wound`. */
  bracePoint(from:THREE.Vector3,wound:THREE.Vector3,onto:readonly string[]):SkinContact|null;
  /** Its things on the ground, and where each is taken hold of. */
  lying():readonly {readonly item:CarryItem;readonly at:THREE.Vector3}[];
  /** Bends down for one of them; how long that takes (ms), or null. */
  pickUp(item:CarryItem):number|null;
  /** The next dodge takes this weapon up as it goes by it. */
  snatch(item:CarryItem):boolean;
  /** Readies a slide on the ground out of a run at this speed (m/s), as the
   * next dodge: its ground, time and way. */
  slide(mps:number):DodgeCurve|null;
  /** At ease: empty hands hang instead of being held up to fight. */
  atEase(on:boolean):void;
  readonly dualWields:boolean;
  /** When the current action's recovery ends (page clock, ms). */
  readonly recoveryUntil:number;
  /** A new encounter (out of any defeat or stagger): the fighter's own fight state is cleared (its
   * actions, pending moves, aim, brace, fatigue, hit direction, idle
   * breaks); the body and its loaded clips and props are kept. */
  resetFight():void;
  /** The player is aiming a bow shot: the archer takes an arrow from the
   * quiver, nocks and draws to the anchor, and holds the full draw (as the
   * Studio's Bow · arrow from quiver); off, it lowers back to the idle. */
  setAiming(on:boolean,readyMs?:number):void;
  readonly gripSpanM:number;
  /** R0 feel measurements: planted-foot slide per state, and the last
   * defence's response times (page clock, ms). */
  readonly feel:{slide:Record<string,SlideStats>;ground:Record<string,GroundGapStats>;
    defence:{motion:Motion;motionAt:number;firstFrameAt:number|null;evadedAt:number|null;
      /** Phase 2: the first frame the body visibly answered (a tracked
       * point 2 cm from where the pose shown before the press had it), and
       * how many frames after the press. */
      visibleAt:number|null;visibleFrames:number|null}|null};
  /** The held melee weapon's long axis in world space (base, tip), if any. */
  weaponSegment():{base:THREE.Vector3;tip:THREE.Vector3}|null;
  /** Phase 2: the line of the running motion's next strike (from the blade
   * posed on this body) and where its tip will be, in world space from
   * where the fighter stands and faces now. Null when no strike comes. */
  nextStrikeLine():(StrikeLine&{tipWorld:THREE.Vector3})|null;
  /** 7b.6: how fast this clip carries the weapon through its
   * nearest strike (m/s, on this body, no effort applied): over the whole
   * strike, or at the moment it showed at `tick`. `local`: that point of
   * the weapon (prop frame), its outer part otherwise. Only from poses measured
   * already: `measure` poses them now, before the tick's pose. */
  strikeMps(tick?:number,local?:THREE.Vector3,measure?:boolean):number|null;
  /** Phase 5: whether the bow is being drawn or held drawn. */
  readonly aimingBow:boolean;
  /** Phase 5 (review): each strike's line in a clip, posed on this body. */
  strikeLinesOf(clipId:string):readonly StrikeLine[]|null;
  /** Phase 5 (review): the blade tip around each strike of a clip. */
  strikeTipsOf(clipId:string,offsets:readonly number[]):number[][][]|null;
  /** Review: each joint from the hips up the spine, turned from its rest (deg). */
  spineTwist():{joint:string;deg:number;yaw:number}[];
  /** Review (Phase 6): where a clip throws the chest and head (see reactionLean). */
  reactionLeanOf(clipId:string):{t:number;chest:number[];head:number[]}|null;
  /** Phase 5: the strike as a defender reads it now, from the weapon's
   * visible pose (readVisibleStrike); null when no weapon shows. */
  visibleStrike():{kind:StrikeLineKind;tipWorld:THREE.Vector3;tip:THREE.Vector3;
    motion:THREE.Vector3|null;heightMeters:number}|null;
  /** Phase 2: a blow is coming from `from` (on) or the threat is over
   * (off): the weight shifts back off it and the guard lifts (LAB_GUARD),
   * eased in and out (BRACE_CONFIG). */
  /** `cover`: its shield goes between its chest and what threatens it (COVER_CONFIG). */
  brace(on:boolean,from?:THREE.Vector3,cover?:boolean):void;
  /** Where a melee attacker stops (m): the combat reach, or closer when the
   * body and weapon can't reach that far (presentation only). */
  meleeStopMeters(reachMeters:number):number;
  /** R3: picks the attack's clip now and splits the closing between a run
   * and the clip's own lunge (motion warping). `gapMeters`: distance still
   * to cover to the contact distance. Null when the clip has no travel to
   * use (the caller approaches as before). The next play(name) uses it. */
  /** The charges this body can go into at a run (LAB_CHARGES): how far each
   * carries it to its blow (m), when that lands, how far from the target
   * (planStrike's stop, for a move of this reach), and the pace of its own
   * first strides (m/s). */
  chargeOptions(body:readonly StrikeBodySphere[],reachMeters:number):{readonly id:string;readonly strikeMs:number;readonly stopMeters:number;readonly travelMeters:number;readonly openMps:number}[];
  /** C6.6: when the clip that would perform this strike lands its swings,
   * at its own speed (ms from the attack's start: the run still needed to
   * its stop, then the clip's strikes), and which clip; null without one. */
  strikeSchedule(name:Motion,separationMeters:number,reachMeters:number,
    body?:readonly StrikeBodySphere[],clipId?:string,swing?:readonly [number,number,number?]):{clipId:string;hitsMs:number[];runMs:number}|null;
  planStrike(name:Motion,timing:LabMotionTiming,separationMeters:number,reachMeters:number,
    fallbackApproachMs:number,body?:readonly StrikeBodySphere[],clipId?:string):(StrikeWarpPlan&{stopMeters:number;gapMeters:number;measuredReach:number|null;clipStartMs:number})|null;
  /** Phase 3b: the clips that could carry a melee intent now (the
   * fighter's own pick for `name` first, then its other attack clips),
   * each with its attack line, its blade's reach into `body` and the
   * facing offset that best puts the blade through it. */
  intentCandidates(name:Motion,body:readonly StrikeBodySphere[],intent?:string):IntentCandidate[];
  /** The motion and clip shown now, and the weapon family and ground speed
   * (cheap, per frame; `presentation` is the full review report). */
  /** The dodge under way, and whether it has the body on its feet now (null: none). */
  readonly dodgeBody:"on_feet"|"in_air"|"rolling"|null;
  readonly shownNow:{motion:Motion;clip:string|null;clipSeconds:number;family:LabFamily;speed:number};
  /** Owner (16 Dec): the death the last killing blow chose (null: the
   * fighter's own), with the blow in its frame (+z ahead), region, weight. */
  readonly lastDeath:{clip:string;push:Flat;region:string|null;weight:string|undefined}|null;
  /** C6.6 height fit: tilt strikes toward the target's torso (rad, + up;
   * 0: none). Applies while a melee strike plays. */
  aimStrikeHeight(rad:number):void;
  /** Where the point of the thrust under way (or about to be) comes in, not
   * tilted (world height); null: no thrust. */
  readonly thrustHeight:number|null;
  /** The last defence's response times (page clock, ms); `feel` adds the
   * foot slide report. */
  readonly defenceTiming:SkinnedWarrior["feel"]["defence"];
  /** What the skinned character shows now, for the Lab review metrics. */
  readonly presentation:{motion:Motion;clip:string|null;clipSeconds:number;family:LabFamily;
    clipsReady:boolean;fault:string|null;look:string;heightMeters:number;idle:string|null;
    /** R1: ground speed (m/s), gait cycle rate and the gait's authored speed. */
    gait:{speed:number;rate:number;authored:number};
    /** The weapon in hand (bow or melee prop id), the shield, and why a
     * weapon could not be fitted. */
    held:string|null;shield:boolean;weaponFault:string|null;
    /** Proxy surfaces still drawn (0 once the body shows). */
    proxyDrawn:number;
    /** Each locomotion clip's speed by root path and by foot sweep (m/s). */
    locomotionSpeeds:readonly {id:string;rootSpeed:number;sweepSpeed:number;
      /** Slide share the probe reports for the clip played perfectly. */
      ideal:number}[];
    /** The idle break playing (null: the base loop), and how many played. */
    idleBreak:string|null;idleBreaks:number;
    /** Aiming (drawn or drawing) and the bow presentation's state. */
    aiming:boolean;bow:LabBow["state"]|null;
    /** R3: the clip's root motion: forward travel committed to the actor
     * (m, this motion), its warp factor, and the body's visual offset. */
    rootMotion:{travel:number;scale:number;cap:number;offset:[number,number,number]};
    /** Grounding: the vertical offset applied and the sole's gap to the floor
     * before it (m). */
    grounding:{offset:number;gap:number}|null;
    /** Phase 1: the pose layers that shaped the last frame, and the pose
     * pops (one-frame joint speed spikes) counted so far. */
    layers:LayerWeights;pose:PopReport&{grip:{frames:number;limited:number}};
    /** Phase 1: the procedural layer's parts this frame (deg). */
    procedural:{leanDeg:number;lookDeg:number;kickDeg:number;breathDeg:number};
    heading:{root:number;chest:number|null;arrow:number|null}|null};
}

export function createSkinnedWarrior(role:WarriorRole,options:{look?:LabFighterLook;seed?:number;
  /** Optional cost boundaries inside the pose update. */
  profile?: (stage:"layers"|"skeleton"|"ground"|"weaponIK"|"feetIK"|"selfCollision"|"props"|"pose")=>void;
  /** Review only: the pre-R1 locomotion (intent-driven gait at the clips'
   * own rate, no foot lock), to measure before against after. */
  legacyMotion?:boolean;
  /** Ground IK batch: the ground under the feet (flat at the actor's
   * height when not given). */
  ground?:GroundQuery}={}):SkinnedWarrior{
  const proxy=createAnimatedWarrior(role);
  const root=proxy.root;
  const player=role==="archer";
  let look=options.look??LAB_PLAYER_LOOK;
  let style=new LabMoveStyle(options.seed??(player?7:11));
  let domainWeapon:"melee"|"bow"=player?"bow":"melee";
  const family=():LabFamily=>domainWeapon==="bow"?"bow":labMeleeFamily(look.loadout.melee);
  /** The melee weapon in hand (a pool's per-weapon clips: a club's combo). */
  const heldProp=():string|undefined=>domainWeapon==="bow"?undefined:look.loadout.melee?.prop??(player?"sword":undefined);
  const pool=(f:LabFamily,m:Motion)=>labMotionPool(f,m,heldProp());
  let motion:Motion="idle";
  let source:LabMotionSource={clips:[]};
  let warp:readonly WarpAnchor[]=[{ms:0,s:0}];
  let ownMs=0;
  // Phase 1: the clip clock's sync with the combat's (see frame()).
  let clockSync=true,clockDebt=0,lastActionMs:number|undefined,bodyHeld=false;

  let idleSource:LabMotionSource|undefined,idleSeconds=0;
  // Idle breaks (LAB_IDLE_BREAKS): the one playing, when the next comes.
  const breakRandom=labRandom(((options.seed??(player?7:11))*2654435761)>>>0);
  const breakRange=(r:readonly [number,number])=>r[0]+(r[1]-r[0])*breakRandom();
  let idleBreak:{id:string;seconds:number}|undefined,lastBreak:string|undefined;
  let idleBreaks=0,nextBreakIn=breakRange(LAB_IDLE_BREAK_SECONDS.first);
  // Bow aim: the draw from the quiver, held at full draw.
  let aiming=false,aimSeconds=0,aimHeld=0,aimRate=1;
  let pendingDodge:LabMotionSource|undefined;
  let dodgeTravelOff=false,dodgeCarried=false;
  let nextHitWeight:HitWeight|undefined;
  // The action state machine, and a light hit's upper-body flinch layer.
  const actions=new LabActionStates<LabMotionTiming|undefined>();
  let flinch:{source:LabMotionSource;seconds:number}|null=null;
  let legIds:ReadonlySet<string>=new Set();
  /** A blow taken on the move is an upper-body reaction: the legs go on
   * under it, braking or running on as the body does (owner, 24 Dec: the
   * whole-body reaction stood on planted feet while the body travelled up
   * to 2.3 m). For the whole reaction, so the legs change hands only once. */
  let hitOnLegs=false;
  /** Phase 6: each reaction clip's lean on this body (measured in the
   * background, one clip a frame), the next blow's direction, the clip
   * chosen for it and the last choice (for the log). */
  const leanCache=new Map<string,ReactionLean|null>();
  let nextHitDir:Flat|null=null,nextHitFold=true;
  /** Owner (16 Dec): where the last blow landed, and the death it chose. */
  let nextHitRegion:string|null=null,pendingDeath:LabMotionSource|undefined;
  let lastDeath:{clip:string;push:Flat;region:string|null;weight:string|undefined}|null=null;
  let pendingHitSource:LabMotionSource|undefined;
  /** Physics stage 2: the next heavy hit is the stepping reaction; whether it started. */
  let pendingStep:LabMotionSource|undefined,stepTaken=false;
  /** Knocked down (combat/Knockdown): from the blow until it is up again. */
  let floored=false,flooring:LabMotionSource|undefined;
  let lastReaction:{clip:string;score:number;lean:Flat;push:Flat}|null=null;
  /** The reaction clip played last (directionalHit: not twice running). */
  let lastHitClip:string|null=null;
  /** Phase 6: the hit flash: this body's own surfaces (materials copied at
   * build so the other fighter never glows) and the current pulse. */
  let flashSurfaces:{material:THREE.MeshStandardMaterial;base:THREE.Color;intensity:number}[]=[];
  let flashPulse:{strength:number;at:number}|null=null,flashNow=0;
  const flashColor=new THREE.Color(HIT_FLASH.color);
  const applyFlash=():void=>{
    skinWounds?.update(labNow());
    const level=flashPulse?flashPulse.strength*Math.max(0,1-(labNow()-flashPulse.at)/HIT_FLASH.ms):0;
    if(level<=0)flashPulse=null;
    if(level===flashNow)return;
    flashNow=level;
    for(const f of flashSurfaces){
      f.material.emissive.copy(f.base).lerp(flashColor,level);
      f.material.emissiveIntensity=f.intensity+(1-f.intensity)*level;
    }
  };
  let upperBody:ReadonlySet<string>=new Set();
  let grounding:LabGrounding|null=null;
  // C6.6 walking: the weapon's directional blend space (built once its
  // clips are in and their foot contacts measured on this body).
  let locomotion:{key:string;blend:LabLocomotion;fastest:number;clips:readonly LocomotionClip[]}|null=null;
  /** Movement rework: each locomotion clip's sole contacts per sample (body frame). */
  const clipSoles=new Map<string,Record<string,{x:number;y:number;z:number}[]>>();
  /** 6d stage C: the legs are finishing their step after a stop (the foot
   * lock holds the planted foot meanwhile). */
  let locoSettling=false;
  let aimWalking=false,aimWalkSettling=false;
  /** F batch: the walk's own hip sway (LocomotionSway), in the body's frame
   * (+ left, + forward), the last the locomotion showed; its eased weight;
   * and whether the locomotion carries the legs this frame. */
  const sway={left:0,forward:0,weight:0,live:false};
  /** F batch: which foot the walk shown has down this frame (its clips'
   * stance), for the foot lock; null when no walk shows. */
  /** Movement rework: the foot grounding rests on this frame (null: the lower). */
  let groundFoot:"left"|"right"|null=null;
  /** Ground IK batch: this frame's lift source (set at the grounding). */
  let liftSource:{kind:"clip";clip:string;seconds:number;share:number}|{kind:"walk"}|{kind:"stand"}={kind:"stand"};
  /** Movement rework: the stride the walk shown asks (stride warping), its weight. */
  let walkStride:{stride:number;weight:number}|null=null;
  /** The last ground direction travelled (world): a settling step keeps it. */
  const travelDir=new THREE.Vector3(0,0,1);
  let walkStance:{left:number;right:number}|null=null;
  /** Review: the foot lock's mode this frame (0 off, 1 travelling, 2 standing). */
  let footLockOn=0;
  /** F batch: records this frame's hip sway from a locomotion sample (its
   * clips at their times and weights), scaled by how much of the walk
   * shows; in the turned hips' frame, brought back to the body's. */
  const showSway=(clips:readonly {readonly id:string;readonly seconds:number;readonly weight:number}[],amount:number):void=>{
    if(!LOCOMOTION_SWAY.enabled||!part("sway")||!(amount>0))return;
    const parts=clips.flatMap(c=>{const clip=loadedClips.get(c.id);return clip?[{clip,seconds:c.seconds,weight:c.weight}]:[];});
    if(!parts.length)return;
    // Movement rework: each clip's surge and sway from its own planted feet
    // (FootRootMotion) where measured, else from its root path.
    let o={left:0,forward:0};
    for(const p of parts){
      const fp=footPaths.get(p.clip.id);
      const q=fp?footPathOffset(fp,p.seconds/p.clip.durationSeconds):blendedSway([{...p,weight:1}],clip=>travelScale(clip,hipHeight));
      o={left:o.left+q.left*p.weight,forward:o.forward+q.forward*p.weight};
    }
    const body=fromTurnedHips(o.forward*amount,o.left*amount,stanceYaw);
    sway.left=body.left;sway.forward=body.forward;sway.live=true;
  };
  /** Movement rework: start the walk in the direction asked at the phase
   * whose feet are nearest the standing feet (startPhase). */
  const matchStart=(blend:LabLocomotion,clips:readonly LocomotionClip[],forward:number,left:number):void=>{
    if(!footLock||!model)return;
    const angle=Math.atan2(left,forward);
    const dir=(["forward","left","back","right"] as const).reduce((a,d)=>{
      const diff=(x:number)=>{let v=Math.abs(angle-x);if(v>Math.PI)v=2*Math.PI-v;return v;};
      return diff(START_ANGLE[d])<diff(START_ANGLE[a])?d:a;},"forward" as LocomotionClip["direction"]);
    const clip=clips.find(c=>c.direction===dir&&c.gait==="walk");
    const soles=clip&&clipSoles.get(clip.id);
    if(!clip||!soles)return;
    const body=model.human.spike.character.root,c=footLock.soleContacts();
    const at=(k:string)=>{const v=body.worldToLocal(c[k]!.clone());return {x:v.x,z:v.z};};
    if(!c["left:heel"]||!c["right:heel"])return;
    const phase=startPhase(soles,clip.leftContact,{left:at("left:heel"),right:at("right:heel")});
    if(phase!==null)blend.setPhase(phase);
  };
  /** This fighter's own locomotion set for a weapon (kept for the fight). */
  const LOCO_SET_OVERRIDE=typeof location!=="undefined"?new URLSearchParams(location.search).get("bow-loco") as LabFamily|null:null;
  const locomotionSet=(f:LabFamily)=>style.choose("locomotion/"+f,LAB_LOCOMOTION_SETS[f==="bow"&&LOCO_SET_OVERRIDE&&LAB_LOCOMOTION_SETS[LOCO_SET_OVERRIDE]?LOCO_SET_OVERRIDE:f]);
  const locomotionIds=(f:LabFamily):string[]=>Object.values(locomotionSet(f)).flatMap(d=>d.run?[d.walk,d.run]:[d.walk]);
  /** Builds the blend space: each clip's ground speed from its root path and
   * its left foot's contact from posing this body (a one-off per clip). */
  const LAB_SWEEP_GAIT_SPEED=typeof location!=="undefined"&&new URLSearchParams(location.search).get("gaitSpeed")==="sweep";
  /** Each locomotion clip's speed by its root path and by its feet (the
   * review reads both). */
  const locomotionMeasures:{id:string;rootSpeed:number;sweepSpeed:number;ideal:number;footSpeed?:number}[]=[];
  /** Movement rework: each locomotion clip's travel from its planted feet. */
  const footPaths=new Map<string,FootPath>();
  /** Clips measured on this body (posing one is 48 poses: once each). */
  const measured=new Map<string,LocomotionClip>();
  /** The measured clips of a directional set (null until all are loaded). */
  const measureSet=(set:LabLocomotionSet):LocomotionClip[]|null=>{
    if(!pose||!model)return null;
    const ids=Object.values(set).flatMap(d=>d.run?[d.walk,d.run]:[d.walk]);
    if(!ids.every(id=>loadedClips.has(id)))return null;
    const graph=model.human.spike.graph;
    const boneFor=(role:string)=>{const j=graph.joints.find(x=>x.role===role);return j&&model!.human.spike.bones.get(j.id);};
    // Each foot's ankle and ball (toe): a planted foot pivots on one of them.
    const feet=[boneFor("foot_left"),boneFor("toe_left"),boneFor("foot_right"),boneFor("toe_right")];
    const pelvis=boneFor("pelvis");
    const at=new THREE.Vector3(),hip=new THREE.Vector3();
    const clips:LocomotionClip[]=[];
    for(const [direction,entry] of Object.entries(set) as [LocomotionClip["direction"],{walk:string;run?:string}][]){
      for(const [gait,id] of [["walk",entry.walk],["run",entry.run]] as const){
        if(!id)continue;
        const known=measured.get(direction+gait+id);
        if(known){clips.push(known);continue;}
        const clip=loadedClips.get(id)!;
        const d=clip.durationSeconds;
        const end=Math.hypot(clipForward(clip,d),clipLateral(clip,d));
        const rootSpeed=end/d*travelScale(clip,hipHeight);
        // Foot-sweep speed: how fast a planted foot moves back under the
        // hips on THIS body, measured from the pose itself (review only).
        const samples=LOCOMOTION_SWEEP_SAMPLES;
        const track:{y:number;x:number;z:number}[][]=feet.map(()=>[]);
        // F batch: the sole contacts in the body's own frame, for the slide
        // a perfect playback on the clip's own hip path would show.
        const soles:Record<string,{x:number;y:number;z:number}[]>={};
        const body=model.human.spike.character.root;
        for(let i=0;i<samples;i++){
          pose.applyAnimationSamples(clipPose(clip,d*i/samples));
          body.updateWorldMatrix(true,true);
          if(pelvis)pelvis.getWorldPosition(hip);else hip.set(0,0,0);
          feet.forEach((foot,k)=>{
            if(!foot)return;
            foot.getWorldPosition(at);
            track[k]!.push({y:at.y,x:at.x-hip.x,z:at.z-hip.z});
          });
          if(footLock)for(const [key,v] of Object.entries(footLock.soleContacts())){
            const p=body.worldToLocal(v);(soles[key]??=[]).push({x:p.x,y:p.y,z:p.z});
          }
        }
        const grouped=[[track[0]!,track[1]!],[track[2]!,track[3]!]];
        let contact=0;
        const left=track[0]!;
        if(left.length){let low=Infinity;left.forEach((p,i)=>{if(p.y<low){low=p.y;contact=i/samples;}});}
        const sweep=footSweepSpeed(grouped,d/samples);
        // The root path stays the gait's speed: measured with the foot lock
        // working, it slid less than the foot sweep on every body tried
        // (two-hand 18% vs 28%, one-hand 10-19% vs 14-23%); the sweep is
        // kept for review. `?gaitSpeed=sweep` plays by it.
        const speed=LAB_SWEEP_GAIT_SPEED&&sweep>.2?sweep:rootSpeed;
        locomotionMeasures.push({id,rootSpeed:Math.round(rootSpeed*1000)/1000,sweepSpeed:Math.round(sweep*1000)/1000,
          ideal:idealClipSlide(soles,d/samples,clipTravel(clip,hipHeight))});
        const stance=Object.keys(soles).length?clipStance(soles,d/samples,clipTravel(clip,hipHeight),rootSpeed):undefined;
        // Movement rework: the ground speed its planted feet show, and its
        // surge and sway from them (FootRootMotion), over its root path's.
        const fp=FOOT_ROOT_MOTION.enabled&&stance?footDerivedPath(soles,stance,d/samples):null;
        const footSpeed=fp?Math.hypot(fp.meanLeft,fp.meanForward):0;
        if(fp&&footSpeed>.2)footPaths.set(id,fp);else footPaths.delete(id);
        clipSoles.set(id,soles);
        const m=locomotionMeasures[locomotionMeasures.length-1];
        if(m&&m.id===id&&footSpeed>.2)m.footSpeed=Math.round(footSpeed*1000)/1000;
        const shownSpeed=footSpeed>.2&&!LAB_SWEEP_GAIT_SPEED?footSpeed:speed;
        const made:LocomotionClip={id,direction,gait,speed:shownSpeed,durationSeconds:d,leftContact:contact,...(stance?{stance}:{})};
        measured.set(direction+gait+id,made);clips.push(made);
      }
    }
    return clips;
  };
  /** The weapon's gait, or (limping) the injured one ahead and back. */
  const gaitSet=():LabLocomotionSet=>{
    const own=locomotionSet(family());
    return limping?{...own,...LAB_INJURED.gait[limping===LAB_INJURED.lameLeg?"SIDE_A":"SIDE_B"]}:own;
  };
  const gaitKey=():string=>family()+"/"+mainHand+"/"+(limping??"sound");
  /** Which leg it limps on, once that gait can be shown. */
  const updateLimp=():void=>{
    const l=condition.limp,worse=l.left>l.right?"left":"right";
    const side=limping&&l[worse]<l[limping]+LAB_INJURED.swapBy?limping:worse;
    const want=l[side]>=(side===limping?LAB_INJURED.off:LAB_INJURED.on)?side:null;
    if(want===limping)return;
    if(want&&!LAB_INJURED_CLIPS.every(id=>loadedClips.has(id)))return;
    limping=want;
  };
  const buildLocomotion=():void=>{
    const key=gaitKey();
    if(locomotion?.key===key)return;
    const clips=measureSet(gaitSet());
    if(!clips)return;
    try{
      const blend=new LabLocomotion(clips),was=locomotion;
      // Another gait taking over: a limp begun mid-stride fades in over the
      // walk in step with it; another weapon's settles from the pose shown.
      const limp=was&&!was.blend.standing&&was.key.startsWith(family()+"/"+mainHand+"/");
      fadingGait=limp?{blend:was.blend,seconds:0}:null;
      if(limp)blend.setPhase(was.blend.cycle);
      else if(was&&!was.blend.standing)inertia.transition(POSE_LAYER_CONFIG.inertia.locomotion);
      locomotion={key,blend,fastest:Math.max(...clips.map(c=>c.speed)),clips};
    }catch(error){console.warn("Lab locomotion unavailable",error);}
  };
  /** 6d stage C: the aim walks' blend space (LAB_AIM_WALK), for a bow. */
  let aimWalk:{blend:LabLocomotion;fastest:number}|null=null;
  let aimWalkTried=false;
  const buildAimWalk=():void=>{
    if(aimWalk||aimWalkTried||!LAB_AIM_WALK.enabled)return;
    const clips=measureSet(LAB_AIM_WALK.set);
    if(!clips)return;
    aimWalkTried=true;
    try{aimWalk={blend:new LabLocomotion(clips),fastest:Math.max(...clips.map(c=>c.speed))};}
    catch(error){console.warn("Lab aim walk unavailable",error);}
  };
  /** Review (Phase 6): where a clip throws the chest and head, in the
   * fighter's own frame (x: its left, z: ahead; m), their largest move from
   * the clip's first frame, the clip's root travel excluded. */
  const reactionLean=(clipId:string):{t:number;chest:number[];head:number[]}|null=>{
    const clip=loadedClips.get(clipId);
    if(!pose||!model||!clip||!procJoints.chest||!procJoints.head)return null;
    const character=model.human.spike.character.root;
    const kept=character.position.clone();
    character.position.set(0,0,0);
    const at=(b:THREE.Object3D)=>root.worldToLocal(b.getWorldPosition(new THREE.Vector3()));
    let best:{t:number;chest:number[];head:number[]}|null=null,bestLen=-1;
    try{
      let c0:THREE.Vector3|null=null,h0:THREE.Vector3|null=null;
      for(let t=0;t<=clip.durationSeconds+1e-6;t+=1/30){
        pose.applyAnimationSamples(clipPose(clip,t));
        root.updateWorldMatrix(true,true);
        const travel=new THREE.Vector3(clipLateral(clip,t),0,clipForward(clip,t));
        const c=at(procJoints.chest.bone).sub(travel),h=at(procJoints.head.bone).sub(travel);
        if(!c0||!h0){c0=c.clone();h0=h.clone();continue;}
        const dc=c.sub(c0),dh=h.sub(h0);
        const len=Math.hypot(dh.x,dh.z);
        if(len>bestLen){bestLen=len;best={t:+t.toFixed(2),chest:[dc.x,dc.y,dc.z].map(v=>+v.toFixed(3)),head:[dh.x,dh.y,dh.z].map(v=>+v.toFixed(3))};}
      }
    }finally{
      character.position.copy(kept);
      if(lastPose.length)pose.applyAnimationSamples(lastPose);
      root.updateWorldMatrix(true,true);
    }
    return best;
  };
  /** 6c: the hit volumes (actor frame) through a dodge clip, every 1/30 s,
   * posed on this body once (cleared with the strike measures). */
  const evasionCache=new Map<string,EvasionSphere[][]>();
  /** Its hit volumes as it is posed now (its own frame). */
  const volumesNow=():EvasionSphere[]=>{
    const scale=new THREE.Vector3(),w=new THREE.Vector3();
    return (bodyInfo?.hitVolumes??[]).map(v=>{
      v.parent.getWorldScale(scale);
      const l=root.worldToLocal(w.copy(v.center).applyMatrix4(v.parent.matrixWorld));
      return {center:[l.x,l.y,l.z] as [number,number,number],radius:v.radius*scale.x};
    });
  };
  const evasionFrames=(clipId:string):EvasionSphere[][]|null=>{
    const cached=evasionCache.get(clipId);
    if(cached)return cached;
    const clip=loadedClips.get(clipId);
    if(!pose||!model||!clip||!bodyInfo)return null;
    const character=model.human.spike.character.root;
    const kept=character.position.clone();
    const frames:EvasionSphere[][]=[];
    try{
      for(let t=0;t<=clip.durationSeconds+1e-6;t+=1/30){
        const off=hasStudioTrajectory(clip)?studioTrajectoryOffset(clip,t,hipHeight).offset:[0,0,0];
        // Sideways, the movement carries a dodge (dodgeCarried): its height only.
        character.position.set(0,off[1],off[2]);
        pose.applyAnimationSamples(clipPose(clip,t));
        root.updateWorldMatrix(true,true);
        frames.push(volumesNow());
      }
    }finally{
      character.position.copy(kept);
      if(lastPose.length)pose.applyAnimationSamples(lastPose);
      root.updateWorldMatrix(true,true);
    }
    evasionCache.set(clipId,frames);
    return frames;
  };
  /** Ground IK batch: each clip's own lift on this body (GROUND_LIFT): the
   * lowest sole above the clip's floor at 30 Hz, posed once per clip with
   * its hip path's height. The floor is its lowest sole over the clip, so
   * a standing frame is 0 whatever height its recorded hip path puts the
   * body at, and a roll or a jump keeps its true height. */
  type Lift<T>={left:T;right:T;body:T;handLeft:T;handRight:T};
  const liftCache=new Map<string,Lift<Float32Array>>();
  /** Each foot's lowest sole (world) as drawn now (null without the foot
   * lock). */
  const footLows=():Record<Side,THREE.Vector3>|null=>{
    if(!footLock)return null;
    return footLock.lowPoints;
  };
  /** The body's lowest surface (world y) as drawn now: its skin (a roll
   * rests on its back, not its feet). */
  const bodyLowNow=():number=>lowestSkin(bodySkin!.all).y;
  const clipLift=(clipId:string,seconds:number):Lift<number>=>{
    const none={left:0,right:0,body:0,handLeft:0,handRight:0};
    if(!GROUND_LIFT.enabled)return none;
    let lift=liftCache.get(clipId);
    if(!lift){
      const clip=loadedClips.get(clipId);
      if(!pose||!model||!clip||!grounding||!footLock||!hands.left||!hands.right)return none;
      const character=model.human.spike.character.root;
      const kept=character.position.clone();
      const raw:Lift<number[]>={left:[],right:[],body:[],handLeft:[],handRight:[]};
      try{
        for(let t=0;t<=clip.durationSeconds+1e-6;t+=1/GROUND_LIFT.rate){
          const off=hasStudioTrajectory(clip)?studioTrajectoryOffset(clip,t,hipHeight).offset:[0,0,0];
          character.position.set(0,off[1],0);
          pose.applyAnimationSamples(clipPose(clip,t));
          root.updateWorldMatrix(true,true);
          const y=root.getWorldPosition(new THREE.Vector3()).y,low=footLows();
          if(!low)return none;
          raw.left.push(low.left.y-y);raw.right.push(low.right.y-y);raw.body.push(bodyLowNow()-y);
          raw.handLeft.push(lowestSkin(hands.left!.skin).y-y);raw.handRight.push(lowestSkin(hands.right!.skin).y-y);
        }
      }finally{
        character.position.copy(kept);
        if(lastPose.length)pose.applyAnimationSamples(lastPose);
        root.updateWorldMatrix(true,true);
      }
      // The clip's floor: its body's lowest surface on its first frame (a
      // clip starts on the ground; its recorded hip path drifts, so the
      // lowest over the whole clip was a push-off sunk 8 cm into it).
      const floor=raw.body[0]!;
      // Each foot keeps its whole lift above that floor: taking a margin off
      // pinned a clip's low step to the floor, and it dragged (hit
      // reactions, 3.7 m/s at p90 measured).
      const of=(a:number[])=>Float32Array.from(a,v=>Math.max(0,v-floor));
      lift={left:of(raw.left),right:of(raw.right),body:of(raw.body),handLeft:of(raw.handLeft),handRight:of(raw.handRight)};
      groundShallowFlight(lift,GROUND_LIFT.minFlight,Math.round(GROUND_LIFT.longestFlight*GROUND_LIFT.rate));
      liftCache.set(clipId,lift);
    }
    const at=(a:Float32Array)=>{
      const f=Math.max(0,seconds)*GROUND_LIFT.rate,i=Math.min(a.length-1,Math.floor(f)),j=Math.min(a.length-1,i+1);
      return a[i]!+(a[j]!-a[i]!)*Math.min(1,f-i);
    };
    return {left:at(lift.left),right:at(lift.right),body:at(lift.body),handLeft:at(lift.handLeft),handRight:at(lift.handRight)};
  };
  /** Ground IK batch: the ground under a point, above the actor's own
   * height (m; 0 on flat ground). */
  const groundQuery=options.ground??null;
  // (In a jump the body follows its flight, not the ground passing under it.)
  let airborneUntil=0;
  // (A falling body's clip is stood on level ground, then laid along the
  // slope whole: layOnGround.)
  /** Sliding by a weapon: it rests on its side, not on its feet (held to the
   * ground by them, its knees went 0.4 m into it). */
  const sliding=()=>motion==="dodge"&&!!shown.clip&&(SLIDE_CLIPS as readonly string[]).includes(shown.clip);
  const laidDown=()=>floored||sliding()||!!death&&motion==="defeat";
  const groundRel=(p:{readonly x:number;readonly z:number},rootY:number)=>{
    if(!groundQuery||labNow()<airborneUntil||laidDown())return 0;
    // (A foot past an edge, or against a wall, stays at its body's height.)
    const d=groundQuery.height(p.x,p.z)-rootY;
    return Math.abs(d)>EDGE_FALL.meters?0:d;
  };
  /** Where each foot's lift comes from this frame: a clip's legs (its
   * own lift, GROUND_LIFT), walking legs (the lift above the planted or
   * lower foot, as the walk shows it) or standing (feet down; a corrective
   * step keeps its lift). Crossfaded when the source changes. */
  type LiftSource={kind:"clip";clip:string;seconds:number;share:number}|{kind:"walk"}|{kind:"stand"};
  let liftKey="",liftFrom:Record<Side,number>={left:0,right:0},liftFade=1,liftShown:Record<Side,number>={left:0,right:0};
  const footState=(source:LiftSource,rootY:number,dt:number,advance:boolean)=>{
    const low=footLows();
    if(!low||!grounding)return null;
    const raw={left:low.left.y-grounding.sole-rootY,right:low.right.y-grounding.sole-rootY};
    const gap={left:raw.left-groundRel(low.left,rootY),right:raw.right-groundRel(low.right,rootY)};
    // (A roll's feet are over its head: the ground is the one under its hips.)
    const hips=boneByRole("pelvis")?.getWorldPosition(new THREE.Vector3())??low.left;
    const bodyGap=()=>bodyLowNow()-grounding!.sole-rootY-groundRel(hips,rootY);
    const ref:Side=groundFoot??(raw.left<=raw.right?"left":"right");
    // (Never below the ground: a walk's swinging toe that dips under the
    // planted foot is lifted clear, not aimed into the floor.)
    const relative={left:Math.max(0,raw.left-raw[ref]),right:Math.max(0,raw.right-raw[ref])};
    let lift:Record<Side,number>,bodyLift=0,planted:Side[]=[];
    if(source.kind==="clip"){
      const c=clipLift(source.clip,source.seconds);
      lift={left:c.left*source.share+relative.left*(1-source.share),right:c.right*source.share+relative.right*(1-source.share)};
      bodyLift=c.body*source.share;
      planted=(["left","right"] as const).filter(s=>c[s]<GROUND_IK.plantedBelow);
    }else if(source.kind==="walk")lift=relative;
    else{const st=footLock?.stepping;lift={left:st?.left?relative.left:0,right:st?.right?relative.right:0};}
    const key=source.kind==="clip"?"clip:"+source.clip:source.kind;
    if(advance){
      if(key!==liftKey){liftKey=key;liftFrom={...liftShown};liftFade=0;}
      liftFade=Math.min(1,liftFade+dt/GROUND_IK.blendSeconds);
    }
    // The walk's lift is the pose's own (no fade: it is what is drawn).
    if(source.kind!=="walk"&&liftFade<1){
      const k=liftFade*liftFade*(3-2*liftFade);
      lift={left:liftFrom.left+(lift.left-liftFrom.left)*k,right:liftFrom.right+(lift.right-liftFrom.right)*k};
    }
    if(advance)liftShown={...lift};
    // The pelvis's error: a clip's planted feet (the one that hangs most
    // must reach) or, none planted (a roll, a jump), its body's lowest
    // surface; walking, the planted foot; standing, the lower foot.
    const err=footErrors(gap,lift);
    const pelvis=source.kind==="clip"?(planted.length?Math.max(...planted.map(s=>err[s])):bodyGap()-bodyLift):
      pelvisError(err,groundFoot);
    return {low,raw,gap,lift,pelvis,bodyLift};
  };
  /**
   * How far in front of the fighter (m, along its facing, the clip's own
   * travel excluded) the weapon reaches at the strikes of a motion: the
   * nearest of its strikes, sampled along the blade where it could meet a
   * body (knee to head height, within a body's width of the centre line).
   * Posed once per motion on this body, the two-hand grip solved.
   */
  /** The held blade's axis (base, tip) in the actor's own frame at given
   * times of a motion's clips, posed on this body with the two-hand grip
   * solved (the pose shown is put back after). Null without a melee weapon
   * or a loaded clip. */
  type Striker={readonly prop:StudioMeleePropPreview;readonly axis:readonly [THREE.Vector3,THREE.Vector3]};
  /** The weapon a clip strikes with then: the left hand's or the main one. */
  const strikerOf=(clipId:string|null,seconds=0):Striker|null=>
    kit.offhand&&kit.offhandAxis&&inHand("offhand")&&(strikesLeft(clipId,seconds)||!inHand("main"))?{prop:kit.offhand,axis:kit.offhandAxis}:
      kit.melee&&kit.meleeAxis&&inHand("main")?{prop:kit.melee,axis:kit.meleeAxis}:null;
  /** The one in the swing shown now. */
  const strikerNow=():Striker|null=>strikerOf(labActionState(motion)==="attack"?shown.clip:null,shown.clipSeconds);
  const bladeAt=(s:LabMotionSource,times:(ref:LabMotionSource["clips"][number])=>readonly number[],heads:readonly Part[]=[],by?:Striker):
    {clip:number;t:number;base:THREE.Vector3;tip:THREE.Vector3;radius?:number}[]|null=>{
    if(!pose||!model||!meleeProp||!strikerOf(null)||domainWeapon!=="melee")return null;
    const kick=s.clips.some(c=>LAB_KICK_CLIPS.has(c.id));
    const character=model.human.spike.character.root;
    const kept=character.position.clone();
    const graph=model.human.spike.graph;
    const out:{clip:number;t:number;base:THREE.Vector3;tip:THREE.Vector3;radius?:number}[]=[];
    character.position.set(0,0,0);
    try{
      for(const [index,ref] of s.clips.entries()){
        const clip=loadedClips.get(ref.id);
        if(!clip)return null;
        for(const t of times(ref)){
          let held:readonly SampledJointV1[]=clipPose(clip,Math.max(0,t));
          const {prop,axis}=by??strikerOf(ref.id,t)!;
          // The hips' own rise and fall (a lunge sinks by up to 30 cm, and the blade with it).
          character.position.y=hasStudioTrajectory(clip)?studioTrajectoryOffset(clip,Math.max(0,t),hipHeight).offset[1]:0;
          held=studio!.withHeldGrip(graph,held,prop.mainFingers,prop.mainFingers.map(g=>g.jointId));
          pose.applyAnimationSamples(held);
          root.updateWorldMatrix(true,true);
          prop.update();
          const solved=prop.solve(held);
          if(solved){pose.applyAnimationSamples(solved);root.updateWorldMatrix(true,true);prop.update();}
          // Phase 4: a kick strikes with the foot (ankle to toe of the foot
          // farther ahead), not the blade.
          if(kick){
            const foot=footSegment();
            if(foot){out.push({clip:index,t,base:root.worldToLocal(foot.base),tip:root.worldToLocal(foot.tip)});continue;}
          }
          // update() places the prop in world space (the frame then takes
          // the actor root back out of it).
          const m=prop.object.matrix;
          if(heads.length&&!kick){
            for(const {shape} of heads)out.push({clip:index,t,...posedHead(shape,m,root)});
            continue;
          }
          out.push({clip:index,t,base:root.worldToLocal(axis[0].clone().applyMatrix4(m)),
            tip:root.worldToLocal(axis[1].clone().applyMatrix4(m))});
        }
      }
    }finally{
      character.position.copy(kept);
      if(lastPose.length)pose.applyAnimationSamples(lastPose);
      root.updateWorldMatrix(true,true);
      for(const p of [meleeProp,offhandProp])if(p){
        p.update();
        p.object.matrix.premultiply(root.matrixWorld.clone().invert());
        p.object.matrixWorldNeedsUpdate=true;
      }
    }
    return out;
  };
  /**
   * How far in front of the fighter (m, along its facing, the clip's own
   * travel excluded) the weapon reaches at the strikes of a motion: the
   * nearest of its strikes, sampled along the blade where it could meet a
   * body (knee to head height, within a body's width of the centre line).
   * Posed once per motion on this body, the two-hand grip solved.
   */
  const reachCache=new Map<LabMotionSource,number|null>();
  const strikeReach=(s:LabMotionSource):number|null=>{
    if(reachCache.has(s))return reachCache.get(s)!;
    // Phase 3: each strike's best moment within the contact window before
    // it (the blade can cross the line ahead before the marker: a slash's
    // marker found it 0.3-1 m to the side, the blow then 0.21 m clear).
    const W=LAB_REACH_WINDOW_OFFSETS;
    const blades=bladeAt(s,ref=>(ref.strikes??[]).flatMap(t=>W.map(o=>t-o)));
    if(!blades)return null;
    const value=windowReach(blades,heightMeters);
    reachCache.set(s,value);
    return value;
  };
  /**
   * Phase 3: the farthest separation (m) at which this motion's blade, over
   * each strike's contact window, still meets the defender's own hit
   * volumes (facing the attacker); the least over its strikes. Null when
   * the blade never meets the body.
   */
  const windowBlades=new Map<LabMotionSource,{blades:ReturnType<typeof bladeAt>;stride:number}>();
  const strikeWindow=(s:LabMotionSource)=>{
    let cached=windowBlades.get(s);
    if(!cached){
      const W=LAB_REACH_WINDOW_OFFSETS;
      // Keep every face of a head in the same strike window. The long
      // axis runs through the haft and can miss both bits of an axe.
      // (A clip that strikes with both weapons is measured by their axes.)
      const by=strikerOf(s.clips[0]!.id,s.clips[0]!.strikes?.[0]);
      const oneWeapon=s.clips.every(c=>(c.strikes??[]).every(t=>strikerOf(c.id,t)?.prop===by?.prop));
      const heads=by&&oneWeapon&&!s.clips.some(c=>LAB_KICK_CLIPS.has(c.id))?
        strikingParts(propFrame(by.prop.object),false).filter(p=>p.shape.kind==="head"):[];
      const blades=bladeAt(s,ref=>(ref.strikes??[]).flatMap(t=>W.map(o=>t-o)),heads);
      cached={blades,stride:W.length*(heads.length||1)};
      windowBlades.set(s,cached);
    }
    return cached;
  };
  const bodyReach=(s:LabMotionSource,body:readonly StrikeBodySphere[]):number|null=>{
    const {blades,stride:n}=strikeWindow(s);
    // (A point goes for the trunk or the head, and is tilted up or down to
    // it (aimStrikeHeight): a leg set forward is no measure of how near it
    // must come.)
    if(s.coil)body=body.filter(sp=>sp.center[1]>heightMeters*.5);
    const tilts=s.coil?INTENT_AIM.tiltMeters:0;
    if(!blades||!body.length)return null;
    const p=new THREE.Vector3();
    let least=Infinity;
    for(let g=0;g<blades.length;g+=n){
      let best=-Infinity;
      for(const {base,tip,radius} of blades.slice(g,g+n))for(let i=0;i<=(base===tip?0:12);i++){
        p.lerpVectors(base,tip,i/12);
        for(const sp of body){
          // The sphere at separation D sits at (-x, y, D - z) here.
          const rr=sp.radius+(radius??LAB_CONTACT_REACH_METERS),dx=p.x+sp.center[0],dy=Math.max(0,Math.abs(p.y-sp.center[1])-tilts);
          const q=rr*rr-dx*dx-dy*dy;
          if(q>=0)best=Math.max(best,p.z+sp.center[2]+Math.sqrt(q));
        }
      }
      least=Math.min(least,best);
    }
    // (Its point goes in: a graze at the end of the arm is no thrust.)
    return Number.isFinite(least)?least-(s.coil?INTENT_AIM.deepMeters:0):null;
  };
  /** Phase 3b: the facing offset (deg, + to the left) that best puts this
   * motion's blade through the body at the separation it reaches: a blade
   * that passes beside the body is aimed, not stretched. 0 unless it gains
   * more than INTENT_AIM.minGainMeters. A thrust has only its point: that is
   * put on the body's middle (its reach is no longer for grazing a side). */
  const aimFor=(s:LabMotionSource,body:readonly StrikeBodySphere[],reach:number|null):number=>{
    if(!body.length)return 0;
    const at=reach??LAB_MIN_CONTACT_METERS;
    if(s.coil){
      const across=strikeLines(s)?.[0]?.tip[0]??0;
      return THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(-across/at,-.2,.2)));
    }
    let best=0,bestReach=reach??-Infinity;
    for(let a=-INTENT_AIM.maxDegrees;a<=INTENT_AIM.maxDegrees+1e-6;a+=INTENT_AIM.stepDegrees){
      if(Math.abs(a)<1e-6)continue;
      const dx=at*Math.sin(a*Math.PI/180);
      const r=bodyReach(s,body.map(sp=>({center:[sp.center[0]+dx,sp.center[1],sp.center[2]] as [number,number,number],radius:sp.radius})));
      if(r!==null&&r>bestReach+INTENT_AIM.minGainMeters){best=a;bestReach=r;}
    }
    return best;
  };
  const candidateSources=new Map<string,LabMotionSource>();
  /** Phase 5: the weapon tip's recent places (fighter frame) while attacking. */
  const tipTrail:{t:number;p:THREE.Vector3}[]=[];
  /** Phase 4: one source per kick clip (the reach caches key on it). */
  const strikeSources=new Map<string,LabMotionSource>();
  /**
   * Phase 2: each strike's line, from the blade itself: how its tip moves
   * over the last part before the strike (STRIKE_LINE_LEAD_SECONDS), in the
   * attacker's own frame (x its left, y up, z ahead). A sweep moves mostly
   * across, an overhead mostly down, a thrust mostly ahead. `tipX` is where
   * the tip is across the centre line at the strike.
   */
  /** The single-strike attack pools a move's swing may come from. */
  const LAB_ATTACK_MOTIONS:readonly Motion[]=["attack","melee","rapid_melee","heavy_melee","windup","delayed_melee","feint_melee"];
  /** R3: the clip that performs a strike, its lunge, and where it stops. */
  const chooseStrike=(self:{meleeStopMeters(r:number):number},name:Motion,separationMeters:number,reachMeters:number,
    body?:readonly StrikeBodySphere[],clipId?:string,swing?:readonly [number,number,number?])=>{
      if(!ready||options.legacyMotion||!LAB_ROOT_MOTIONS.has(name)||family()==="bow")return null;
      let gapMeters=separationMeters-self.meleeStopMeters(reachMeters);
      // Travel of a candidate to its first strike (body meters), if loaded.
      const travelOf=(s:LabMotionSource):number|null=>{
        const ref=s.clips[0],clip=ref&&loadedClips.get(ref.id);
        const strike=ref?.strikes?.[0];
        if(!clip||strike===undefined||!clip.rootTrajectory)return null;
        return Math.max(0,clipForward(clip,strike)*travelScale(clip,hipHeight));
      };
      // The fighter's own pick, unless the gap asks for a longer lunge or
      // leap its pool has (run, then jump in: the closing fits the attack).
      const chosen=clipId?candidateSources.get(clipId):undefined;
      let source=chosen??style.pick(family(),name,heldProp());
      // C6.6: a move is played by a swing of its weight (`swing`: when its
      // first swing may land, ms): a quick move by a quick swing, a heavy one
      // by a long wind-up; from the whole family when its own pool has none.
      const firstMs=(x:LabMotionSource)=>(x.clips[0]?.strikes?.[0]??0)*1000/(x.rate??1);
      // No more swings than the move has hits (swing[2]): the move's end
      // would cut the clip off mid-swing.
      const fits=(x:LabMotionSource)=>!!swing&&firstMs(x)>=swing[0]&&firstMs(x)<=swing[1]&&travelOf(x)!==null&&
        x.clips.reduce((n,c)=>n+(c.strikes?.length??0),0)<=(swing[2]??Infinity);
      if(!chosen&&swing&&!fits(source)){
        const own=pool(family(),name).filter(fits);
        const any=own.length?own:LAB_ATTACK_MOTIONS.flatMap(m=>pool(family(),m)).filter(fits);
        if(any.length)source=any[Math.floor(breakRandom()*any.length)]!;
      }
      let travel=travelOf(source);
      if(travel===null)return null;
      if(!chosen&&gapMeters>travel+1.5){
        const closers=pool(family(),name)
          .map(s=>({s,t:travelOf(s)})).filter((x):x is {s:LabMotionSource;t:number}=>x.t!==null&&x.t>travel!+.5);
        if(closers.length){
          const best=closers[Math.floor(breakRandom()*closers.length)]!;
          source=best.s;travel=best.t;
        }
      }
      // Where this clip's weapon actually reaches at its strikes, on this
      // body: the fighter stops there (a shorter reach than the estimate
      // left the blow 0.5-1.3 m short of the body).
      let measuredReach=strikeReach(source);
      // A clip whose blade doesn't come forward at its strike with the
      // weapon in hand (a greatsword leap with a gada lands it beside the
      // body) gives way to one of the pool's that does.
      if(!chosen&&measuredReach!==null&&measuredReach+LAB_CONTACT_DEPTH_METERS<LAB_MIN_CONTACT_METERS){
        const reaching=pool(family(),name).filter(c=>{
          const r=strikeReach(c);return r!==null&&r+LAB_CONTACT_DEPTH_METERS>=LAB_MIN_CONTACT_METERS&&travelOf(c)!==null;});
        if(reaching.length){
          source=reaching[Math.floor(breakRandom()*reaching.length)]!;
          travel=travelOf(source)!;measuredReach=strikeReach(source);
        }
      }
      // Phase 3: against the defender's own body when given (the same
      // geometry the contact check uses).
      const against=body?bodyReach(source,body):null;
      if(against!==null)measuredReach=against-LAB_CONTACT_INSIDE_METERS-LAB_CONTACT_DEPTH_METERS;
      const stopMeters=measuredReach===null?self.meleeStopMeters(reachMeters):
        stopAtReach(measuredReach,reachMeters);
      gapMeters=separationMeters-stopMeters;
      return {source,travel,stopMeters,gapMeters,measuredReach};
  };
  const lineCache=new Map<LabMotionSource,StrikeLine[]|null>();
  const strikeLines=(s:LabMotionSource):StrikeLine[]|null=>{
    if(lineCache.has(s))return lineCache.get(s)!;
    const lead=STRIKE_LINE_LEAD_SECONDS;
    // Through the contact: from the lead before the marker to the follow
    // after it (a marker can sit at the top of a chop, still overhead).
    const follow=STRIKE_LINE_FOLLOW_SECONDS;
    const blades=bladeAt(s,ref=>(ref.strikes??[]).flatMap(t=>[t-lead,t,t+follow]));
    let value:StrikeLine[]|null=null;
    if(blades&&blades.length>=3){
      let offset=0;const starts=s.clips.map(c=>{const o=offset;offset+=labClipLength(c);return o;});
      value=[];
      for(let i=0;i+2<blades.length;i+=3){
        const at=blades[i+1]!;
        value.push(classifyStrikePath([blades[i]!.tip,at.tip,blades[i+2]!.tip],at.tip,starts[at.clip]!+at.t));
      }
    }
    lineCache.set(s,value);
    return value;
  };
  // R3: the planned attack clip and its warp; the running motion's warp and
  // forward travel committed so far; the body's visual hip offset.
  let pendingStrike:{name:Motion;source:LabMotionSource;scale:number;cap:number}|undefined;
  /** 7a: a block asked for the next parry (its guard taking the blow). */
  let pendingParry:LabMotionSource|undefined;
  let rootWarp:{scale:number;cap:number;lateral?:boolean}|null=null;
  /** 6c: a kneel planned at the roll's rise, and the kneel held or rising. */
  let kneelPlan:{clipId:string}|null=null;
  let kneel:{clipId:string;seconds:number;rising:boolean;since:number;movingMs:number}|null=null;
  let kneelExit="";
  /** 6c close-out: the jump this body can make now (set by the Lab). */
  let jumpTier:"hop"|"athletic"|null=null;
  /** 6c close-out: the lowered stance asked for (0..1) and shown (settled). */
  let lowStanceAsked=0,lowStanceShown=0;
  let lowerMask:ReadonlyMap<string,number>=new Map();
  let rootTrack={clip:null as string|null,z:0,x:0,travel:0};
  const bodyOffset=new THREE.Vector3();
  let intent:CombatLocomotionIntent={forward:0,lateral:0,turn:0,grounded:true};
  let selfCollision:SelfCollision|undefined;
  let model:StudioHumanModel|undefined,pose:StudioPosePreview|undefined;
  let mixer:CanonicalLocomotionMixer|undefined;
  // Only rigid melee props have a fixed hull. Capture before batching so
  // vertex sampling and tie breaks use the original geometry at release.
  const dropHulls=new WeakMap<THREE.Object3D,{box:THREE.Box3;points:THREE.Vector3[]}>();
  type Prop={object:THREE.Object3D;update():void;dispose():void};
  /** 6d stage D: a death in progress (LAB_DEATH_PHYSICS): the props let go,
   * the ragdoll once down, and last frame's joints and prop frames (for
   * their speeds). */
  let death:{dropped:Map<THREE.Object3D,RigidProp>;opened:boolean;
    /** Killed on the ground: it goes limp as it lies, with no fall to show. */
    lay:boolean;
    /** The loosening grips (LAB_DEATH_PHYSICS.drop): the palm, the prop's
     * point in it (its own frame), the time since the fingers began to go. */
    grips:Map<THREE.Object3D,{palm:string;local:THREE.Vector3;age:number;report:DropReport;releasedAt?:THREE.Vector3}>;
  }|null=null;
  /** Physics alone has the body: dead and down, or gone over an edge
   * (`fell`; alive, it gets up from where it comes to lie: riseFromFall). */
  let limp:{ragdoll:LabRagdoll;pelvisRest:THREE.Vector3|null;fell:boolean;
    /** The skin about each of the ragdoll's joints, which rests on the ground. */
    skin:Map<string,SkinPoint[]>}|null=null;
  /** Recent frames of a body going down (oldest first) and their age (s):
   * speeds are taken over LAB_DEATH_PHYSICS.speedWindowSeconds, not one frame
   * (a clip catching up after a hit-stop moves a hand several frames' worth). */
  const past:{age:number;joints:Map<string,THREE.Vector3>;props:Map<THREE.Object3D,THREE.Matrix4>}[]=[];
  const dropped=(o:{object:THREE.Object3D}|undefined):boolean=>!!o&&!!death?.dropped.has(o.object);
  let prop:Prop|undefined,meleeProp:StudioMeleePropPreview|undefined;
  /** Owner (16 Dec): a second one-handed weapon in the left hand (dual). */
  let offhandProp:StudioMeleePropPreview|undefined;
  let shield:StudioRoundShieldPreview|undefined,shieldGrip:readonly SampledJointV1[]=[];
  let weaponLength=0,heldId:string|null=null,weaponFault:string|null=null;
  let lastPose:readonly SampledJointV1[]=[];
  let shown={clip:null as string|null,clipSeconds:0};
  /** The pace of the clip shown (clip seconds a second), and what a blow broke off. */
  let shownPace={clip:null as string|null,seconds:0,rate:1},broken:(BrokenOff&{clip:string})|null=null;
  let disposed=false,ready=false,building=0;
  let presentationFault:string|undefined;
  let buildFault:string|null=null;
  /** The last build ticket that finished (built or failed). */
  let settled=0;
  let heightMeters=PROXY_HEIGHT_METERS[role];
  let bodyInfo:SkinnedBodyInfo|undefined;
  const listeners:((info:SkinnedBodyInfo)=>void)[]=[];
  const loadedClips=new HandedClips<AnimationClipV1>((id,clip)=>studio!.mirrorRestDeltaClip(clip,model!.human.spike.graph,restRotations as never,id));
  const proxyMaterials:THREE.Material[]=[];
  let studio:StudioModules|undefined;

  /** Every weapon the fighter carries, fitted once on the fresh body (the
   * Studio fits from the rest pose; a refit after combat frames failed in
   * Chromium), then shown by the equipped weapon class. */
  type Kit={bow?:StudioBowPreview;labBow?:LabBow;melee?:StudioMeleePropPreview;offhand?:StudioMeleePropPreview;shield?:StudioRoundShieldPreview;
    shieldGrip:readonly SampledJointV1[];meleeLength:number;faults:string[];
    /** The melee weapon's long axis in its own frame (base, tip). */
    meleeAxis?:[THREE.Vector3,THREE.Vector3];offhandAxis?:[THREE.Vector3,THREE.Vector3]};
  let kit:Kit={shieldGrip:[],meleeLength:0,faults:[]};
  /** The hand it strikes with and draws the string with. HAND_OF's hands are
   * a right-hander's: everything asks handOf. */
  let mainHand:Hand="right";
  const sideOf=(rightHanders:Hand):Hand=>mainHand==="right"?rightHanders:otherSide(rightHanders);
  const handOf=(i:CarryItem):Hand=>sideOf(HAND_OF[i]);
  /** Where each of its things is (WeaponCarry): how one on the body sits
   * there, one on the ground as a body of its own, and one that has just
   * changed place on its way into the new one. */
  const places:Partial<Record<CarryItem,CarryPlace>>={};
  /** What the hip's holders hang from (StudioWaistBelt), on the pelvis. */
  type Belt=WaistBelt&{bone:THREE.Bone;local:THREE.Matrix4};
  let belt:Belt|null=null;
  type Rest={bone:THREE.Bone;local:THREE.Matrix4;holder?:THREE.Object3D;
    /** Along its handle: where the belt holds it, and its far end. */
    hang?:readonly [number,number]};
  let rests=new Map<CarryItem,Rest>();
  const lying=new Map<CarryItem,RigidProp>();
  /** The palm (and the wrist's turn) in each thing's own frame, as it holds it. */
  let palmIn=new Map<CarryItem,THREE.Vector3>(),wristIn=new Map<CarryItem,THREE.Quaternion>();
  /** The same things fitted to the other hand: put on when an arm is hurt. */
  type Outfit={kit:Kit;rests:Map<CarryItem,Rest>;belt:Belt|null;palmIn:Map<CarryItem,THREE.Vector3>;wristIn:Map<CarryItem,THREE.Quaternion>};
  let spare:Outfit|null=null;
  /** The weapons going from hand to hand, and what hangs on the body going
   * round it to the other side. */
  let exchanging:{seconds:number;swapAt:number;done:boolean}|null=null;
  let goingRound:{was:Map<THREE.Object3D,{bone:THREE.Bone;local:THREE.Matrix4}>;quiver:THREE.Matrix4|null;seconds:number}|null=null;
  const settling=new Map<CarryItem,{was:THREE.Matrix4;off:THREE.Matrix4|null;age:number}>();
  let carrying:{plan:CarryPlan;seconds:number;done:Set<CarryStep>}|null=null;
  /** Its hand goes down for a weapon: bent over it, or going by (`pass`).
   * `near`: how far the palm was from it; `at`: where it took it. */
  let picking:{item:CarryItem;seconds:number;pass:boolean;share:number;near:number;closing:boolean;at:THREE.Vector3|null}|null=null;
  let snatching:CarryItem|null=null;
  let easy=false,bareShown=0;
  /** The weapon stuck in the other's body: the bone it is in, the wound on
   * that and what of the weapon is in it, how it was turned as it went in, and
   * the hands on it (palm and wrist in its own frame). */
  let caught:{item:CarryItem;prop:Prop;bone:THREE.Object3D;wound:THREE.Vector3;entry:THREE.Vector3;
    turned:THREE.Quaternion;scale:THREE.Vector3;
    hands:{off:boolean;palm:THREE.Vector3;wrist:THREE.Quaternion}[];
    /** Pulled so far out (m); the foot against the body, and how far on it. */
    out:number;foot:{bone:THREE.Object3D;at:THREE.Vector3;share:number}|null}|null=null;
  /** (Its end is in the wound; the other end comes with the hand that pulls
   * at it, as far as it can turn there.) */
  const caughtWorld=(c:NonNullable<typeof caught>):THREE.Matrix4=>{
    c.bone.updateWorldMatrix(true,false);
    const wound=c.bone.localToWorld(c.wound.clone()),turn=c.turned.clone(),h=c.hands[0],arm=h&&hands[sideOf(h.off?"left":"right")];
    if(arm&&h){
      const out=h.palm.clone().sub(c.entry).applyQuaternion(turn).normalize();
      const to=arm.hip.getWorldPosition(new THREE.Vector3()).sub(wound);
      to.y-=CAUGHT.below*heightMeters;
      const lean=new THREE.Quaternion().setFromUnitVectors(out,to.normalize()),angle=2*Math.acos(Math.min(1,Math.abs(lean.w)));
      const by=new THREE.Quaternion().slerp(lean,Math.min(1,CAUGHT.maxRad/Math.max(1e-6,angle)));
      turn.premultiply(by);
      wound.addScaledVector(out.applyQuaternion(by),c.out);
    }
    return new THREE.Matrix4().compose(c.entry.clone().multiply(c.scale).applyQuaternion(turn).negate().add(wound),turn,c.scale);
  };
  const freeWeapon=():boolean=>{
    if(!caught)return false;
    settling.set(caught.item,{was:caughtWorld(caught),off:null,age:0});caught=null;
    return true;
  };
  const itemProp=(i:CarryItem):Prop|undefined=>i==="bow"?kit.bow:i==="main"?kit.melee:i==="offhand"?kit.offhand:kit.shield;
  const inHand=(i:CarryItem):boolean=>places[i]==="hand"&&!(i==="shield"&&broke("shield"));
  const propIdOf=(i:CarryItem)=>i==="main"?look.loadout.melee?.prop??"sword":i==="offhand"?look.loadout.melee?.offhand:undefined;
  const massOf=(i:CarryItem):number=>i==="bow"?LAB_DEATH_PHYSICS.bowMassKg:i==="shield"?LAB_DEATH_PHYSICS.shieldMassKg:BODY_IMPACT.weapons[propIdOf(i) as keyof typeof BODY_IMPACT.weapons]?.massKg??1.2;
  // R0 measurements.
  const footProbe=new FootSlideProbe();
  /** Ground IK batch: the soles against the real floor, per state (review). */
  const gapProbe=new GroundGapProbe();
  const popProbe=new PosePopProbe();
  /** Owner (19 Dec): the same measures on world rotations (what is seen:
   * a local jump the root's turn cancels is not a pop on screen). */
  const worldPopProbe=new PosePopProbe();
  // Review: the same joints straight after the blend (before the solvers).
  const kneeStages:{pre?:number[];lock?:number[];ik?:number[]}={};
  const blendPopProbe=new PosePopProbe(),prelockPopProbe=new PosePopProbe(),lockPopProbe=new PosePopProbe();
  const sampleBones=(probe:PosePopProbe,dt:number,label="stage")=>{const m=new Map<string,Quat>();for(const {id,bone} of popBones){const q=bone.quaternion;m.set(id,[q.x,q.y,q.z,q.w]);}probe.sample(m,dt,label,labNow());};
  let popJointIds:{id:string;joint:string}[]=[];
  let layers:LayerWeights={locomotion:0,action:0,reaction:0,procedural:0};
  /** The joints the pop probe watches (the body's main chain, no fingers). */
  const POP_ROLES=["pelvis","spine_lower","chest","neck","head",...["clavicle","shoulder","elbow","wrist","hip","knee","ankle"]
    .flatMap(r=>[r+"_left",r+"_right"])];
  let popBones:{id:string;bone:THREE.Object3D}[]=[];
  let legRoots:THREE.Object3D[]=[];
  let legBones:{id:string;bone:THREE.Object3D}[]=[];
  const solverSmoother=new SolverSmoother();
  // Review: `?solver-smooth-rad=<rad>` tries another jump threshold.
  const smoothing=(()=>{const q=typeof location!=="undefined"?Number(new URLSearchParams(location.search).get("solver-smooth-rad")):NaN;
    return Number.isFinite(q)&&q>0?{...SOLVER_SMOOTHING,minRad:q}:SOLVER_SMOOTHING;})();
  // Phase 1 layers: inertial transitions, the upper-body mask (feathered)
  // and its weight, the procedural layer and what it looks at.
  // `?poseLayers=off`: the pre-Phase 1 pipeline (one full-body clip at a
  // time, blends from a frozen pose), to compare before and after.
  const layerQuery=typeof location!=="undefined"?new URLSearchParams(location.search):new URLSearchParams();
  const layersOn=layerQuery.get("poseLayers")!=="off";
  // Review: `?poseLayersOff=<parts>` turns single parts off, to find what a
  // measured change comes from: inertia (frozen blends), procedural, grip
  // (correction limiter), clock and catchup (clip clock), mask, locojump,
  // fastlegs, despike (source clip repair).
  const partsOff=new Set((layerQuery.get("poseLayersOff")??"").split(",").filter(Boolean));
  const part=(name:string)=>layersOn&&!partsOff.has(name);
  const inertia=new Inertializer(part("inertia")?"inertial":"frozen");
  const gripLimiter=new CorrectionLimiter();
  const procedural=new ProceduralPose();
  let recoilMask=new Map<string,number>();
  let upperMask:ReadonlyMap<string,number>=new Map();
  let sideArm:Record<Hand,ReadonlyMap<string,number>>={left:new Map(),right:new Map()};
  let armsMask:ReadonlyMap<string,number>=new Map();
  let maskWeight=0,lastShownClip:string|null=null,locomotionWeight=0,sprintWeight=0;
  let lookTarget:THREE.Vector3|null=null;
  /** Physics stage 2 (aim solve): the spine's turn (rad) that keeps the
   * nocked arrow on the opponent, and the arrow's last error (deg). */
  let aimTwist=0,aimErrorDeg:number|null=null,steady=false;
  /** The same up and down, about `aimAxis` (the body's frame). */
  let aimPitch=0,aimAt:THREE.Vector3|null=null,shakenUntil=0;
  let drawn:{nock:THREE.Vector3;rest:THREE.Vector3;at:number}|null=null;
  const aimAxis=new THREE.Vector3(1,0,0);
  const aimTurn=()=>new THREE.Quaternion().setFromAxisAngle(aimAxis,aimPitch)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),aimTwist));
  let spineChain:string[]=[];
  /** Each upper arm, by the joints from the hips down to it. */
  let armChains:string[][]=[];
  /** The draw's side-on hip turn shown over walking legs (rad; see aimStanceLegs). */
  let stanceYaw=0;
  let spineBones=new Map<string,THREE.Object3D>();
  let procJoints:{hips?:{id:string;bone:THREE.Object3D};spine?:{id:string;bone:THREE.Object3D};chest?:{id:string;bone:THREE.Object3D};
    neck?:{id:string;bone:THREE.Object3D};head?:{id:string;bone:THREE.Object3D}}={};
  let headForwardLocal:THREE.Vector3|null=null;
  const lastHeadCorrection=new THREE.Quaternion();
  let proceduralParts={leanDeg:0,lookDeg:0,kickDeg:0,breathDeg:0};
  let probeAt:number|undefined;
  // F batch: the sole contacts' floor below the actor's root, learnt while it stands.
  let soleRest:number|undefined;
  // R1: the root's ground velocity (smoothed), and the body's hip height.
  const lastRoot=new THREE.Vector3();
  let velocityAt:number|undefined,hipHeight=.977;
  const velocity=new THREE.Vector3();
  const groundVelocity=new THREE.Vector3();
  let gaitShown={speed:0,rate:1,authored:0};
  let footLock:LabFootLock|undefined;
  /** The drawn skin that can touch the ground (BodySkin). */
  let bodySkin:BodySkin|undefined,skinWounds:SkinWounds|undefined;
  /** Each arm and the skin of its hand (what it leans on: onGround). */
  type Arm={hip:THREE.Bone;knee:THREE.Bone;ankle:THREE.Bone;skin:SkinPoint[]};
  const hands:{left?:Arm;right?:Arm}={};
  let defence:{motion:Motion;motionAt:number;firstFrameAt:number|null;evadedAt:number|null;
    pelvis:THREE.Vector3|null;visibleAt:number|null;visibleFrames:number|null;frames:number;
    shownBefore:THREE.Vector3[]|null}|null=null;
  // Phase 2: the anticipation of a blow (eased weight), where it comes
  // from, and the guard clip's held frame (found on the body) or its clock.
  let coverOn=false,coverWeight=0;
  let braceOn=false,braceWeight=0,guardSeconds=0;
  /** Stamina: how tired the body shows (0..1, ProceduralPose fatigue). */
  let condition:BodyCondition=SOUND_BODY;
  /** The leg it limps on now; how much of the injured idle shows, and which. */
  let fadingGait:{blend:LabLocomotion;seconds:number}|null=null,limpArms=0;
  let limping:"left"|"right"|null=null,hurtIdle=0,hurtIdleId:string|null=null;
  const braceFrom=new THREE.Vector3();
  const guardHold=new Map<string,number>();
  let guardApplied=0;
  const smoothstep=(x:number)=>{const c=Math.min(1,Math.max(0,x));return c*c*(3-2*c);};
  /** A held guard's frame: where the hands are highest above the hips,
   * posed on this body once (the pose shown is put back after). */
  const holdSeconds=(id:string,clip:AnimationClipV1):number=>{
    const known=guardHold.get(id);
    if(known!==undefined)return known;
    let best=clip.durationSeconds*.5,top=-Infinity;
    if(pose&&model){
      try{
        for(let i=0;i<=24;i++){
          const t=clip.durationSeconds*i/24;
          pose.applyAnimationSamples(clipPose(clip,t));
          root.updateWorldMatrix(true,true);
          const hip=boneWorld("pelvis"),l=boneWorld("palm_left"),r=boneWorld("palm_right");
          if(!hip||!l||!r)break;
          const h=(l.y+r.y)/2-hip.y;
          if(h>top){top=h;best=t;}
        }
      }finally{
        if(lastPose.length)pose.applyAnimationSamples(lastPose);
        root.updateWorldMatrix(true,true);
      }
    }
    guardHold.set(id,best);
    return best;
  };
  // Phase 2 probe: the tracked points of the pose last shown.
  let shownPoints:THREE.Vector3[]|null=null;
  const visibleBones:THREE.Bone[]=[];
  const visiblePositions:THREE.Vector3[]=[];
  /** C6.6 height fit: the strike's tilt toward the target's torso (rad). */
  let strikePitch=0;
  const VISIBLE_ROLES=["pelvis","head","palm_left","palm_right"],VISIBLE_METERS=.02;
  /** The strike measures are of this body holding this weapon: a new
   * fighter on the actor (a restart's opponent) or another weapon measures
   * again. Kept, a short fighter with a mace planned with the last
   * opponent's reach (owner log: stops 1.55 m with a 0.8 m reach, 19 of 24
   * blows short). */
  const clearStrikeMeasures=():void=>{reachCache.clear();windowBlades.clear();lineCache.clear();evasionCache.clear();};
  const disposeProps=():void=>{
    mendProps();
    for(const o of [{kit,rests,belt},spare] as (Omit<Outfit,"palmIn"|"wristIn">|null)[]){
      if(!o)continue;
      for(const worn of [...[...o.rests.values()].map(r=>r.holder),o.belt?.object])if(worn){
      worn.removeFromParent();
      worn.traverse(o=>{const m=o as THREE.Mesh;if(m.isMesh){m.geometry.dispose();(m.material as THREE.Material).dispose();}});
      }
      for(const p of [o.kit.labBow,o.kit.bow,o.kit.melee,o.kit.offhand,o.kit.shield])p?.dispose();
    }
    bowFit=null;rests.clear();belt=null;palmIn.clear();wristIn.clear();spare=null;exchanging=null;goingRound=null;mainHand="right";loadedClips.otherHand=false;
    lying.clear();settling.clear();carrying=null;picking=null;caught=null;
    for(const i of Object.keys(places) as CarryItem[])delete places[i];
    kit={shieldGrip:[],meleeLength:0,faults:[]};
    prop=undefined;meleeProp=undefined;offhandProp=undefined;shield=undefined;shieldGrip=[];weaponLength=0;heldId=null;weaponFault=null;
  };
  /** 7c: what broke in this fight: the pieces, which fall and lie where they
   * fall, and how each is made whole for the next. */
  let wreck:{item:HeldItem;object:THREE.Object3D;body:RigidProp;mend():void}[]=[];
  const broke=(item:HeldItem)=>wreck.some(w=>w.item===item);
  const mendProps=():void=>{for(const w of wreck)w.mend();wreck=[];selectProps();};
  /** Shows the equipped class's weapons and hides the other's. */
  let rebound:{object:THREE.Object3D;local:THREE.Vector3;point:THREE.Vector3;response:WeaponReaction;source?:LabMotionSource;age:number}|undefined;
  const selectProps=():void=>{
    rebound=undefined;
    clearStrikeMeasures();
    const bow=domainWeapon==="bow",of=<T,>(i:CarryItem,p:T|undefined)=>inHand(i)?p:undefined;
    prop=bow?of("bow",kit.bow):of("main",kit.melee);
    meleeProp=bow?undefined:of("main",kit.melee);
    offhandProp=bow?undefined:of("offhand",kit.offhand);
    shield=bow?undefined:of("shield",kit.shield);
    shieldGrip=shield?kit.shieldGrip:[];
    weaponLength=meleeProp?kit.meleeLength:0;
    heldId=prop?(bow?"bow":look.loadout.melee?.prop??"sword"):null;
    weaponFault=Object.keys(places).length?null:kit.faults.join("; ")||"no weapon for "+domainWeapon;
    // What is not in hand is on the body or on the ground, and seen there.
    for(const i of Object.keys(places) as CarryItem[])itemProp(i)!.object.visible=i!=="shield"||!broke("shield");
  };
  /** The held weapon decides how it stands, walks and fights. */
  const armed=():void=>{
    const next=places.bow==="hand"?"bow":"melee";
    if(next===domainWeapon){selectProps();return;}
    domainWeapon=next;selectProps();
    inertia.transition(POSE_LAYER_CONFIG.inertia.locomotion);
    preload();pickIdle();
    // (Whatever else it is doing it goes on with: bent down for it, say.)
    if(motion==="idle")startMotion(motion,undefined);
  };
  const stopCarrying=():void=>{
    if(!carrying&&!picking)return;
    if(carrying)inertia.transition(POSE_LAYER_CONFIG.inertia.player);
    carrying=null;picking=null;caught=null;
  };
  /** From where it is seen now into its new place, over CARRY.settleSeconds. */
  const move=(i:CarryItem,to:CarryPlace):void=>{
    const p=itemProp(i)!;
    root.updateWorldMatrix(true,false);
    settling.set(i,{was:root.matrixWorld.clone().multiply(p.object.matrix),off:null,age:0});
    lying.delete(i);places[i]=to;
  };
  const arrange=(to:Held):void=>{
    carrying=null;picking=null;caught=null;settling.clear();lying.clear();
    for(const i of Object.keys(places) as CarryItem[])places[i]=(i==="bow"?"bow":"melee")===to?"hand":"body";
  };
  const letGo=(i:CarryItem,velocity:THREE.Vector3):boolean=>{
    const p=itemProp(i);
    if(!p||!inHand(i))return false;
    const at=heldWorld(p),box=dropHulls.get(p.object)?.box??localBox(p.object);
    lying.set(i,new RigidProp({box,massKg:massOf(i),points:dropHulls.get(p.object)?.points??localPoints(p.object,box)},at,velocity,
      new THREE.Vector3(velocity.z,0,-velocity.x).multiplyScalar(1.8)));
    places[i]="ground";settling.delete(i);
    return true;
  };
  /** How each thing sits on this body when it is not in hand: laid by
   * WeaponCarry's places, then pushed off the skin until it is clear. (The
   * body stands neutral at the origin: buildProps.) */
  const fitRests=():void=>{
    if(!model||!studio)return;
    const hangs:THREE.Vector3[][]=[],wear=(o:THREE.Object3D)=>{
      o.matrixAutoUpdate=false;
      o.traverse(x=>{x.userData.skinnedLab=true;});
      root.add(o);
    };
    const items=(["bow","main","offhand","shield"] as const).filter(i=>itemProp(i));
    const skins=new Map<string,ReturnType<StudioModules["bodySkin"]>>(),scale=heightMeters/1.75;
    for(const i of items){
      const p=itemProp(i)!,propId=propIdOf(i),on=restsOn(i,propId),hangsAt=on==="hip"&&propId?studio.holderHangsAt(propId):[],loop=hangsAt.length===1,pose=mirroredRest(restPose(i,on,loop),mainHand==="left"),bone=boneByRole(pose.bone);
      if(!bone)continue;
      const at=heldWorld(p),palm=boneByRole("palm_"+handOf(i));
      if(palm)palmIn.set(i,palm.getWorldPosition(new THREE.Vector3()).applyMatrix4(at.clone().invert()));
      const wrist=boneByRole("wrist_"+handOf(i));
      if(wrist)wristIn.set(i,new THREE.Quaternion().setFromRotationMatrix(at).invert().multiply(wrist.getWorldQuaternion(new THREE.Quaternion())));
      const box=localBox(p.object),size=box.getSize(new THREE.Vector3()).toArray(),order=[0,1,2].sort((a,b)=>size[b]!-size[a]!);
      const unit=(k:number)=>new THREE.Vector3().setComponent(k,1);
      const axis=i==="main"?kit.meleeAxis:i==="offhand"?kit.offhandAxis:undefined;
      const turn=restRotation(pose,axis?axis[1].clone().sub(axis[0]):unit(order[0]!),unit(order[2]!));
      const anchor=loop?new THREE.Vector3(0,hangsAt[0]!,0):axis?palmIn.get(i)??axis[0]:box.getCenter(new THREE.Vector3());
      const out=new THREE.Vector3(...pose.out),spot=bone.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(...pose.at).multiplyScalar(scale));
      spot.sub(anchor.clone().applyQuaternion(turn));
      const holder=on==="hip"&&propId?studio.createMeleeHolderMesh(propId):undefined;
      const side=sideOf(i==="offhand"?"right":"left");
      let skin=skins.get(side);
      if(!skin)skins.set(side,skin=studio.bodySkin(model,{excludeArm:side}));
      // (The quiver is on the back too: the bow goes over it.)
      const points=[...studio.objectSamplePoints(p.object,120),...(holder?studio.objectSamplePoints(holder,60):[])].map(v=>v.applyQuaternion(turn));
      const clear=i==="bow"?.05:.012;
      for(let k=0;k<14;k++){
        let near=Infinity;
        for(const v of points)near=Math.min(near,studio.signedDistance(skin,v.clone().add(spot)));
        if(near>=clear)break;
        spot.addScaledVector(out,Math.max(.006,Math.min(.08,clear-near)));
      }
      const local=bone.matrixWorld.clone().invert().multiply(new THREE.Matrix4().compose(spot,turn,new THREE.Vector3(1,1,1)));
      if(holder&&propId){
        wear(holder);
        hangs.push(hangsAt.map(y=>new THREE.Vector3(0,y,0).applyQuaternion(turn).add(spot)));
      }
      rests.set(i,{bone,local,holder,...(holder&&propId?{hang:[hangsAt[0]!,loop?box.min.y-.02:box.max.y+.05]}:{})});
    }
    const pelvis=boneByRole("pelvis");
    if(hangs.length&&pelvis)try{
      const made=studio.createWaistBelt(model,hangs,scale);
      wear(made.object);
      belt={...made,bone:pelvis,local:pelvis.matrixWorld.clone().invert()};
    }catch(error){console.warn("Lab belt not fitted",error);}
  };
  const buildProps=():void=>{
    disposeProps();
    fitProps();
    for(const i of ["bow","main","offhand","shield"] as const)if(rests.has(i))places[i]="body";
    arrange(domainWeapon);
    selectProps();
  };
  /** How the bow sits in the left hand, as solved for this body. */
  let bowFit:{result:NonNullable<StudioPosePreview["bowPoseResult"]>;pose:readonly SampledJointV1[]}|null=null;
  const mirroredPose=(samples:readonly SampledJointV1[]):readonly SampledJointV1[]=>{
    const still={id:"still",retarget:{mode:"rest_delta"},durationSeconds:1,layer:{jointMask:[]},contacts:[],tracks:samples.flatMap(s=>s.rotation?[{jointId:s.jointId,channel:"rotation",timesSeconds:[0],values:[s.rotation]}]:[])};
    return studio!.mirrorRestDeltaClip(still as unknown as AnimationClipV1,model!.human.spike.graph,restRotations as never,"still-mirror")
      .tracks.flatMap(t=>t.channel==="rotation"?[{jointId:t.jointId,rotation:t.values[0]!}]:[]);
  };
  /** Everything it carries, fitted to `mainHand`. */
  const fitProps=():void=>{
    if(!model||!pose||!studio)return;
    const {StudioBowPreview,StudioMeleePropPreview,StudioRoundShieldPreview}=studio;
    // The Studio's grip, bow and shield fits measure the body in its own
    // frame (the Studio keeps it at the origin): fit with the body off the
    // actor root, then put it back. Props follow their hand sockets after.
    const character=model.human.spike.character.root;
    const parent=character.parent;
    parent?.remove(character);
    // Fitted at the origin (an R3 hip offset put back after).
    const fitOffset=character.position.clone();
    character.position.set(0,0,0);
    // The attached skin still carries the arena transform from torso calibration.
    refreshSkin(model);
    pose.applyAnimationSamples([]);
    pose.setGrip("none");pose.setPose("neutral");
    character.updateWorldMatrix(true,true);
    const fault=(what:string,error:unknown)=>{
      console.warn("Lab "+what+" not fitted",error);
      kit.faults.push(what+": "+String((error as Error)?.message??error));
    };
    // The player carries both; an opponent what its look lists.
    const melee=look.loadout.melee??(player?{prop:"sword" as const,shield:false}:undefined);
    if(look.loadout.bow||player){
      try{
        let result=bowFit?.result;
        if(result&&mainHand==="left"){
          // (Solved once: the other hand holds it as this one does, mirrored.)
          result=studio.mirroredBowResult(result,model.human.spike.graph);
          pose.applyAnimationSamples(mirroredPose(bowFit!.pose));
        }else{
          pose.setGrip("bow-left");pose.setPose("neutral");
          result=pose.bowPoseResult;
          if(!result?.reachable)throw new Error("bow pose unreachable");
          bowFit={result,pose:pose.captureUpperBodyPose()};
        }
        kit.bow=new StudioBowPreview(model,result);
        // The Studio's bow presentation: live string and arrow, quiver.
        kit.labBow=new studio.LabBow(model,kit.bow,pose.animationFrames);
        kit.labBow.quiverSeconds=LAB_CLIPS[QUIVER_CLIP]!.durationSeconds;
        kit.labBow.releaseSeconds=LAB_CLIPS[RELEASE_CLIP]!.durationSeconds;
        kit.labBow.lengthOf=id=>LAB_CLIPS[id]?.durationSeconds??1;
      }catch(error){fault("bow",error);}
      finally{pose.applyAnimationSamples([]);pose.setGrip("none");pose.setPose("neutral");}
    }
    if(melee?.shield){
      try{
        // Fitted in the sword and shield guard, its fist closed on the grip;
        // clips then carry it with that hand.
        const arm=sideOf("left");
        pose.setGrip(mainHand==="right"?"sword-shield-right":"sword-shield-left");pose.setPose("neutral");
        const graph=model.human.spike.graph;
        const kept=new Set(graph.joints.filter(j=>j.id.includes("arm["+arm+",0]")&&
          (j.role.startsWith("finger_")||j.role==="palm_"+arm)).map(j=>j.id));
        kit.shieldGrip=pose.captureUpperBodyPose().filter(s=>kept.has(s.jointId));
        kit.shield=new StudioRoundShieldPreview(model,arm);
      }catch(error){fault("shield",error);}
      finally{pose.setGrip("none");pose.setPose("neutral");}
    }
    if(melee){
      try{
        kit.melee=new StudioMeleePropPreview(model,melee.prop,mainHand,pose.animationFrames,
          {twoHands:!melee.shield&&!melee.offhand});
        const size=new THREE.Box3().setFromObject(kit.melee.object).getSize(new THREE.Vector3());
        kit.meleeLength=Math.max(size.x,size.y,size.z);
        kit.meleeAxis=longAxis(kit.melee.object);
      }catch(error){fault(melee.prop,error);}
    }
    if(melee?.offhand&&!melee.shield){
      try{
        kit.offhand=new StudioMeleePropPreview(model,melee.offhand,sideOf("left"),pose.animationFrames,{twoHands:false});
        kit.offhandAxis=longAxis(kit.offhand.object);
      }
      catch(error){fault(melee.offhand+" (off hand)",error);}
    }
    character.updateWorldMatrix(true,true);
    fitRests();
    parent?.add(character);
    character.position.copy(fitOffset);
    refreshSkin(model);
    for(const p of [kit.bow,kit.melee,kit.offhand,kit.shield,kit.labBow?.gear])if(p){
      p.object.traverse(x=>{
        if((x as THREE.Mesh).isMesh)x.castShadow=true;
      });
      if(p===kit.melee||p===kit.offhand||p===kit.shield){
        const box=localBox(p.object);
        if(!box.isEmpty())dropHulls.set(p.object,{box,points:localPoints(p.object,box)});
      }
      if(p===kit.melee||p===kit.offhand)batchMeleeParts(p.object);
      if(p===kit.shield||p===kit.labBow?.gear)batchRigidParts(p.object);
      p.object.traverse(x=>{x.userData.skinnedLab=true;x.userData.labEquipment=true;});
      root.add(p.object);
    }
  };
  /** Its things fitted to the other hand too, before that is needed: the
   * body stands neutral for it and is put back as it was. */
  /** Owner (26 Dec): a hand with a shield or a second weapon in it takes
   * nothing over (nor does a stub change hands). */
  const otherHandFree=():boolean=>!offhandProp&&!shield&&!broke("main");
  const fitSpare=():boolean=>{
    // (What could not be fitted to it stays in the hand it is in.)
    if(spare)return (Object.keys(places) as CarryItem[]).every(i=>spare!.rests.has(i));
    if(!model||!pose||!studio)return false;
    const own:Outfit={kit,rests,belt,palmIn,wristIn},hand=mainHand;
    kit={shieldGrip:[],meleeLength:0,faults:[]};rests=new Map();belt=null;palmIn=new Map();wristIn=new Map();mainHand=otherSide(hand);
    try{fitProps();}
    finally{
      spare={kit,rests,belt,palmIn,wristIn};({kit,rests,belt,palmIn,wristIn}=own);mainHand=hand;
      wear(spare,false);
      if(lastPose.length)pose.applyAnimationSamples(lastPose);
      root.updateWorldMatrix(true,true);
    }
    return fitSpare();
  };
  const wear=(o:Outfit,on:boolean):void=>{
    for(const x of [o.kit.bow?.object,o.kit.melee?.object,o.kit.offhand?.object,o.kit.shield?.object,o.kit.labBow?.gear.object,o.belt?.object,...[...o.rests.values()].map(r=>r.holder)])
      if(x)x.visible=on;
  };
  /** What it wears and holds is on the other side from here on: the clips,
   * the fits and all that was measured with them. */
  const otherHand=():void=>{
    const own:Outfit={kit,rests,belt,palmIn,wristIn},next=spare!;
    root.updateWorldMatrix(true,false);
    const seen=(o:THREE.Object3D|undefined)=>o&&root.matrixWorld.clone().multiply(o.matrix);
    const was:NonNullable<typeof goingRound>["was"]=new Map(),pass=(to:THREE.Object3D|undefined,from:THREE.Object3D|undefined,bone:THREE.Bone|undefined)=>{
      if(to&&from&&bone)was.set(to,{bone,local:bone.matrixWorld.clone().invert().multiply(seen(from)!)});};
    settling.clear();
    ({kit,rests,belt,palmIn,wristIn}=next);
    for(const i of Object.keys(places) as CarryItem[]){
      const to=itemProp(i)?.object,from=(i==="bow"?own.kit.bow:i==="main"?own.kit.melee:i==="offhand"?own.kit.offhand:own.kit.shield)?.object;
      if(places[i]==="hand"&&from)settling.set(i,{was:seen(from)!,off:null,age:0});
      else if(places[i]==="body")pass(to,from,rests.get(i)?.bone);
      pass(rests.get(i)?.holder,own.rests.get(i)?.holder,rests.get(i)?.bone);
    }
    goingRound={was,quiver:own.kit.labBow?.gear.layout.quiver??null,seconds:0};
    wear(own,false);wear(next,true);spare=own;
    mainHand=otherSide(mainHand);loadedClips.otherHand=mainHand==="left";
    leanCache.clear();liftCache.clear();guardHold.clear();measured.clear();aimWalk=null;aimWalkTried=false;
    selectProps();
    inertia.transition(POSE_LAYER_CONFIG.inertia.locomotion);
  };
  /** The clips this fighter's own moves use, fetched before the fight opens
   * so the first attack never waits; the rest of its weapon's pool (longer
   * lunges and leaps, R3) and its idle breaks follow in the background
   * (C6.6 loading: the full pools were 8-12 MB per fighter). */
  let clipsReady=false,clipFault:string|null=null,clipsStarted=0;
  const loadTimings:Record<string,number>={};
  let preloadGeneration=0;
  const preload=():void=>{
    const generation=++preloadGeneration, body=building;
    const current=()=>!disposed&&body===building&&generation===preloadGeneration&&family()===f;
    clipsReady=false;clipFault=null;clipsStarted=labNow();
    const f=family();
    // What it fights with now, and whatever else it carries: a weapon drawn
    // finds its motions there (it stood still until they had come).
    const other:LabFamily|null=domainWeapon==="bow"?player||look.loadout.melee?labMeleeFamily(look.loadout.melee):null:player||look.loadout.bow?"bow":null;
    const ofWeapon=(g:LabFamily,prop:string|undefined)=>[...LAB_MOTIONS.flatMap(m=>style.subset(g,m,prop)),...labMotionPool(g,"idle",prop)]
      .flatMap(s=>s.clips.map(c=>c.id)).concat(locomotionIds(g),LAB_GUARD[g]?[LAB_GUARD[g]!.id]:[],LAB_KICKS[g],(LAB_THRUSTS[prop??""]??[]).flatMap(s=>s.clips.map(c=>c.id)));
    const required=new Set([...ofWeapon(f,heldProp()),...(other?ofWeapon(other,other==="bow"?undefined:look.loadout.melee?.prop??"sword"):[]),
      ...(idleSource?idleSource.clips.map(c=>c.id):[]),
      ...(look.loadout.bow||player?[QUIVER_CLIP,RELEASE_CLIP]:[]),...CARRY_CLIPS,...SLIDE_CLIPS,FISTS_CLIP,EASE_CLIP,PICK_UP.clip,PICK_UP.clip+"-mirror"]);
    const extra=new Set([...LAB_MOTIONS.filter(m=>LAB_ROOT_MOTIONS.has(m)||HIT_MOTIONS.includes(m))
      .flatMap(m=>pool(f,m).flatMap(s=>s.clips.map(c=>c.id))),...LAB_IDLE_BREAKS[f],...LAB_ESCAPE_ROLLS[f],LAB_LOW_STANCE.clips[f],...LAB_INJURED_CLIPS,...Object.values(LAB_TRAVERSAL.jump),...Object.values(LAB_TRAVERSAL.fall),...Object.values(LAB_TRAVERSAL.dodge).map(d=>d.id),STEP_REACTION.clipId,LAB_SHORT_DODGES.slip.left,LAB_SHORT_DODGES.slip.right,LAB_SHORT_DODGES.step.left,LAB_SHORT_DODGES.step.right,...(f==="bow"?[AIM_HOLD_CLIP,LAB_AIM_RECOIL.clipId,...Object.values(LAB_AIM_WALK.set).map(d=>d.walk)]:[]),...LAB_DEATH_CLIPS,...KNOCKDOWN_CLIPS,...LAB_CHARGES[f].flatMap(s=>s.clips.map(c=>c.id)),
      // 6c: every way of evading (Evasion) is weighed, so every dodge clip.
      ...labMotionPool(f,"dodge").flatMap(s=>s.clips.map(c=>c.id))]
      .filter(id=>!required.has(id)));
    const fetchOne=async(id:string)=>{
      if(loadedClips.loaded(id))return;
      const clip=await loadClip(id);
      if(current()&&!loadedClips.loaded(id))loadedClips.set(id,onBody(id,clip));
    };
    const opened=()=>{
      if(!current())return;
      clipsReady=true;
      loadTimings.clips=labNow()-clipsStarted;
      const warn=(error:unknown)=>console.warn("Lab extra clips unavailable",error);
      if(labReview())void Promise.all([...extra].map(fetchOne)).catch(warn);
      else void loadOptionalClips(extra,current,fetchOne,warn);
    };
    const missing=[...required].filter(id=>!loadedClips.loaded(id));
    if(!missing.length)opened();
    else Promise.all(missing.map(fetchOne)).then(opened)
      .catch(error=>{
        if(!current())return;
        clipFault="animations unavailable ("+(error instanceof Error?error.message:String(error))+")";
        console.warn("Lab clips unavailable",error);
      });
  };
  const ensure=(s:LabMotionSource):void=>{
    for(const c of s.clips)if(!loadedClips.loaded(c.id))
      loadClip(c.id).then(clip=>{loadedClips.set(c.id,onBody(c.id,clip));}).catch(error=>console.warn(error));
  };
  /** A mirrored clip (LAB_CLIPS mirrorOf) is made for this body: each
   * joint's reflected orientation solved against its own rest. */
  let restRotations:ReadonlyMap<string,readonly [number,number,number,number]>=new Map();
  const JUMP_CLIPS:ReadonlySet<string>=new Set([...Object.values(LAB_TRAVERSAL.jump),
    ...labMotionPool("one-hand","dodge").filter(s=>s.jump).flatMap(s=>s.clips.map(c=>c.id))]);
  const onBody=(id:string,clip:AnimationClipV1):AnimationClipV1=>{
    if(JUMP_CLIPS.has(id)||LAB_LEAP_METERS[id]!==undefined)return ballisticJump(clip,LAB_LEAP_METERS[id]);
    if(!LAB_CLIPS[id]?.mirrorOf||!model)return clip;
    return studio!.mirrorRestDeltaClip(clip,model.human.spike.graph,restRotations as never,id);
  };
  /** A dodge clip's own ground travel (body m), 0 if not loaded. */
  const dodgeTravel=(s:LabMotionSource):number=>{
    const ref=s.clips[0],clip=ref&&loadedClips.get(ref.id);
    if(!clip||!clip.rootTrajectory)return 0;
    const end=clip.durationSeconds;
    return Math.hypot(clipForward(clip,end),clipLateral(clip,end))*travelScale(clip,hipHeight);
  };
  const dodgeCurveOf=(s:LabMotionSource|undefined):DodgeCurve|null=>{
    const id=s?.clips[0]?.id,clip=id?loadedClips.get(id):undefined;
    if(!s||!id||!clip)return null;
    const c=clipTravelCurve(clip,s.startSeconds??0,s.rate??1,travelScale(clip,hipHeight));
    return c&&c.meters>=LAB_DODGE_ROOT_METERS?{clipId:id,...c}:null;
  };
  const pickIdle=():void=>{
    idleSource=style.pick(family(),"idle",heldProp());idleSeconds=0;ensure(idleSource);
    idleBreak=undefined;nextBreakIn=breakRange(LAB_IDLE_BREAK_SECONDS.first);
  };
  /** Phase 6: the reaction source whose measured lean best answers the
   * blow (its own motion's pool first, then the other hit pools of the
   * same weight when none leans that way); undefined: nothing measured. */
  const ownFrame=(dirWorld:Flat):Flat=>{
    const q=root.getWorldQuaternion(new THREE.Quaternion()).invert();
    const v=new THREE.Vector3(dirWorld.x,0,dirWorld.z).applyQuaternion(q);
    return {x:v.x,z:v.z};
  };
  /** The log's measure of a source against a blow (whatever chose it). */
  const noteReaction=(src:LabMotionSource,dirWorld:Flat):void=>{
    const id=src.clips[0]?.id,l=id?leanCache.get(id):undefined;
    if(!id||!l){lastReaction=null;return;}
    const push=ownFrame(dirWorld);
    lastReaction={clip:id,score:+reactionScore(l,push,HIT_DIRECTION_CONFIG,nextHitFold).toFixed(2),lean:{x:l.x,z:l.z},push};
  };
  /** The hits whose way is known; the big head ones only for the head. */
  const measuredHits=(from:readonly LabMotionSource[],head:boolean):{src:LabMotionSource;lean:ReactionLean}[]=>from.flatMap(src=>{
    const id=src.clips[0]?.id,lean=id&&src.clips.length===1&&(head||!LAB_BIG_HEAD_HITS.includes(id))?leanCache.get(id):null;
    return lean?[{src,lean}]:[];
  });
  const directionalHit=(name:Motion,dirWorld:Flat):LabMotionSource|undefined=>{
    const push=ownFrame(dirWorld);
    const head=nextHitRegion==="head"||nextHitRegion==="neck";
    const known=(m:Motion)=>measuredHits(pool(family(),m),head);
    let best=pickReaction(known(name),push,HIT_DIRECTION_CONFIG,nextHitFold);
    if(!best||best.score<.3){
      const wider=(name==="hit_heavy"?["hit_heavy","hit"]:["hit","hit_arm","hit_head"]) as Motion[];
      const all=pickReaction(wider.flatMap(known),push,HIT_DIRECTION_CONFIG,nextHitFold);
      if(all&&(!best||all.score>best.score))best=all;
    }
    if(!best)return undefined;
    // Owner (16 Dec): not the same reaction twice running while another
    // leans nearly as well with the blow (an archer showed one clip 16
    // times to arrows from the front).
    // And any of those that do, not always the best one (24 Dec: most hits
    // of the library lean second best to every blow, and never showed).
    const idOf=(k:{src:LabMotionSource})=>k.src.clips[0]!.id;
    let fits=fittingReactions(known(name),push,REACTION_VARIETY,HIT_DIRECTION_CONFIG,nextHitFold);
    const big=fits.filter(k=>LAB_BIG_HEAD_HITS.includes(idOf(k)));
    if(big.length)fits=big;
    const fresh=fits.filter(k=>idOf(k)!==lastHitClip);
    if(fresh.length)fits=fresh;
    const pick=fits.length?fits[Math.floor(breakRandom()*fits.length)]!:best.pick,l=pick.lean;
    lastHitClip=idOf(pick);
    lastReaction={clip:lastHitClip,score:+reactionScore(l,push,HIT_DIRECTION_CONFIG,nextHitFold).toFixed(2),lean:{x:l.x,z:l.z},push};
    return pick.src;
  };
  const startMotion=(name:Motion,timing:LabMotionTiming|undefined):void=>{
    if(!HIT_MOTIONS.includes(name))hitOnLegs=false;
    const lay=floored&&name==="defeat";
    floored=HIT_MOTIONS.includes(name)&&!!flooring&&pendingHitSource===flooring;
    flooring=undefined;
    // Struck in the middle of an action: it breaks off (PoseLayers.breakOff).
    broken=HIT_MOTIONS.includes(name)&&!HIT_MOTIONS.includes(motion)&&motion!=="idle"&&shown.clip&&part("broken")?
      {clip:shown.clip,seconds:shown.clipSeconds,rate:shownPace.clip===shown.clip?shownPace.rate:1,age:0}:null;
    motion=name;ownMs=0;clockSync=true;clockDebt=0;lastActionMs=undefined;
    if(name==="defeat"&&LAB_DEATH_PHYSICS.enabled&&!options.legacyMotion&&part("death"))
      death={dropped:new Map(),grips:new Map(),opened:false,lay};
    if(!lay)past.length=0;
    if(name==="idle"){source={clips:[]};if(!idleSource)pickIdle();}
    else if(name==="dodge"&&pendingDodge){source=pendingDodge;pendingDodge=undefined;}
    else if(name==="parry"&&pendingParry){source=pendingParry;pendingParry=undefined;}
    else if(name==="defeat"&&pendingDeath){source=pendingDeath;pendingDeath=undefined;}
    else if(pendingStrike?.name===name)source=pendingStrike.source;
    else if(pendingHitSource&&HIT_MOTIONS.includes(name)){source=pendingHitSource;pendingHitSource=undefined;}
    else{
      source=style.pick(family(),name,heldProp());
      // Physics stage 2: with less time than its windup needs (a follow-up
      // on an opening), a swing of the pool that fits, the shortest
      // speed-up first, before one that must come in part-way.
      const first=(timing??LAB_DEFAULT_TIMING[name])?.impactsMs[0];
      if(first!==undefined&&!source.natural&&labWindupMs(source)>first*LAB_WINDUP_FIT.maxSpeedUp){
        const fits=pool(family(),name).filter(x=>!x.natural&&labWindupMs(x)>0&&labWindupMs(x)<=first*LAB_WINDUP_FIT.maxSpeedUp);
        if(fits.length)source=fits[Math.floor(breakRandom()*fits.length)]!;
      }
    }
    // (A step and a fall bring their own: their travel is timed on it.)
    const pace=name==="defeat"?REACTION_PACE.death:HIT_MOTIONS.includes(name)?REACTION_PACE[name==="hit_heavy"?"heavy":"light"]:undefined;
    if(pace&&source.natural&&source.rate===undefined&&!options.legacyMotion)source={...source,rate:pace};
    rootWarp=pendingStrike?.name===name?{scale:pendingStrike.scale,cap:pendingStrike.cap}
      :LAB_ROOT_MOTIONS.has(name)&&family()!=="bow"?{scale:1,cap:LAB_UNPLANNED_TRAVEL_METERS}
      // R3.1: a dodge with travel of its own moves the actor by it, both
      // ways (a back hop, a duck back); in-place dodges are stepped by the
      // caller (dodgeTravelMeters is 0 for them).
      :name==="dodge"&&!dodgeTravelOff&&dodgeTravel(source)>=LAB_DODGE_ROOT_METERS?{scale:1,cap:Infinity,lateral:true}:null;
    // A dodge the caller carries: its sideways hip path is that travel.
    dodgeCarried=name==="dodge"&&dodgeTravelOff;
    if(name==="dodge")dodgeTravelOff=false;
    pendingStrike=undefined;
    // Phase 5: a feint begins another real swing, broken off before its
    // strike (labFeintSource), then the planned strike.
    if(name==="feint_melee"&&timing?.feintsMs?.length&&source.clips.length&&!source.clips.some(c=>c.untilSeconds!==undefined)){
      const real=source.clips[0]!.id;
      const leads=[...pool(family(),"rapid_melee"),...pool(family(),"melee")]
        .map(x=>x.clips[0]!).filter(c=>c.id!==real&&(c.strikes?.length??0)===1&&(c.strikes![0]!)>=.35);
      if(leads.length)source=labFeintSource(leads[Math.floor(breakRandom()*leads.length)]!.id,source);
    }
    rootTrack={clip:null,z:0,x:0,travel:0};
    warp=labWarp(source,timing??LAB_DEFAULT_TIMING[name]);
    if((name==="attack"||name==="intercept")&&family()==="bow"){
      // The shot: from wherever the aim's draw has reached, the release on
      // the combat's release cue (labBowWarp).
      const t=timing??LAB_DEFAULT_TIMING[name];
      const cue=t.impactsMs[0]??t.durationMs*.5;
      // 6d stage C: out of a held aim (the overdraw), the pack's own
      // recoil, from the pose the hold shows, not back through the
      // quiver draw's last frame into its release.
      const recoil=LAB_AIM_RECOIL.clipId;
      if(LAB_AIM_RECOIL.enabled&&aimHeld>0&&loadedClips.has(recoil)&&part("recoil")){
        source={clips:[{id:recoil,strikes:LAB_CLIPS[recoil]!.strikes}],natural:true};
        warp=labHeldReleaseWarp(cue,recoil);
      }else warp=labBowWarp(aimSeconds,cue);
    }
    // (Into idle the draw goes on from where it is: an archer that rose
    // into its draw out of a roll.)
    // An evasive step does not take a second arrow from the quiver.
    if(name!=="idle" && !(name==="dodge" && aiming))aimSeconds=0;
    ensure(source);
    // A hit reaction holds the fighter for most of its own length (its
    // recovery frame), not a fixed time: nothing moves or acts the fighter
    // while it still reels (owner report: a hit fighter slid in to attack).
    if(labActionState(name)==="hit"){
      const length=warp[warp.length-1]!.ms;
      actions.holdUntil(labNow()+(floored?length:Math.min(1400,Math.max(450,length*.8))));
    }
    // Phase 1: from the pose shown, with its velocity (never from idle).
    const inertial=layersOn?POSE_LAYER_CONFIG.inertia:LEGACY_BLEND_SECONDS;
    inertia.transition(labActionState(name)==="hit"?inertial.hit:name==="idle"?inertial.idle:player?inertial.player:inertial.default,
      name==="idle"&&layersOn&&part("standlock")?POSE_LAYER_CONFIG.inertia.legsIntoIdle:undefined);
    if(labActionState(name)!=="idle")procedural.exert(labActionState(name)==="hit"?.5:.3);
  };

  /** Hit spheres on the body's bones, sized from it (see CombatHitVolumes). */
  let contactLayout:HitVolumeSpec[]=[];
  const hitLayout=(built:StudioHumanModel,weight:number):HitVolumeSpec[]=>{
    const {graph,bones}=built.human.spike;
    built.human.spike.character.root.updateWorldMatrix(true,true);
    const bone=(role:string,hand?:string):THREE.Object3D=>{
      const j=graph.joints.find(x=>x.role===role&&(!hand||x.id.includes("arm["+hand+",0]")));
      const b=j&&bones.get(j.id);
      if(!b)throw new Error("Missing body joint "+role);
      return b;
    };
    const at=(o:THREE.Object3D)=>o.getWorldPosition(new THREE.Vector3());
    const box=new THREE.Box3().setFromObject(built.human.mesh,true);
    const top=box.max.y;
    const out:HitVolumeSpec[]=[];
    const put=(regionId:string,parent:THREE.Object3D,world:THREE.Vector3,radius:number)=>{
      const scale=parent.getWorldScale(new THREE.Vector3()).x||1;
      out.push({regionId,parent,center:parent.worldToLocal(world.clone()),radius:radius/scale});
    };
    const head=bone("head"),neck=bone("neck"),chest=bone("chest"),pelvis=bone("pelvis");
    const H=at(head),N=at(neck),C=at(chest),P=at(pelvis);
    const skull=Math.max(.12,top-H.y);
    put("head",head,new THREE.Vector3(H.x,H.y+skull*.5,H.z),THREE.MathUtils.clamp(skull*.5,.085,.14));
    put("neck",neck,N.clone().lerp(H,.5),THREE.MathUtils.clamp(N.distanceTo(H)*.5,.045,.075));
    const shoulders=at(bone("shoulder_left")).distanceTo(at(bone("shoulder_right")));
    const torso=THREE.MathUtils.clamp(shoulders*.42*(.88+.35*weight),.12,.24);
    put("torso",chest,C.clone().lerp(N,.25),torso);
    put("torso",chest,P.clone().lerp(C,.5),torso*.95);
    put("torso",pelvis,P.clone().add(new THREE.Vector3(0,.02,0)),torso*.92);
    for(const side of ["left","right"] as const){
      const S=at(bone("shoulder_"+side)),E=at(bone("elbow_"+side)),W=at(bone("wrist_"+side));
      const upper=S.distanceTo(E),fore=E.distanceTo(W);
      const arm=side+"_arm";
      for(const k of [.3,.75])put(arm,bone("shoulder_"+side),S.clone().lerp(E,k),THREE.MathUtils.clamp(upper*.22,.045,.08));
      for(const k of [.3,.75])put(arm,bone("elbow_"+side),E.clone().lerp(W,k),THREE.MathUtils.clamp(fore*.2,.04,.065));
      const Hp=at(bone("hip_"+side)),K=at(bone("knee_"+side)),A=at(bone("ankle_"+side));
      const thigh=Hp.distanceTo(K),shin=K.distanceTo(A);
      const leg=side+"_leg";
      for(const k of [.3,.72])put(leg,bone("hip_"+side),Hp.clone().lerp(K,k),THREE.MathUtils.clamp(thigh*.2*(.9+.3*weight),.065,.12));
      for(const k of [.3,.72])put(leg,bone("knee_"+side),K.clone().lerp(A,k),THREE.MathUtils.clamp(shin*.15,.05,.08));
    }
    // Close the joint gaps for posed melee only. Keep projectile targeting stable.
    const ranged=out.slice();
    // The skull centre sits above and behind the jaw. Use the neutral
    // feet to find forward independently of the actor's world yaw.
    const forward=at(bone("toe_left")).sub(at(bone("ankle_left")))
      .add(at(bone("toe_right"))).sub(at(bone("ankle_right"))).setY(0).normalize();
    put("head",head,H.clone().addScaledVector(forward,.065),.085);
    for(const side of ["left","right"]){
      const joint=(name:string)=>name.startsWith("finger_")?bone(name,side):bone(name+"_"+side);
      const arm=side+"_arm",leg=side+"_leg";
      const add=(region:string,name:string,r:number)=>{
        const parent=joint(name);
        put(region,parent,at(parent),r);
      };
      add(arm,"shoulder",.091);
      add(arm,"elbow",.063);
      add(arm,"wrist",.049);
      add(arm,"palm",.073);
      add(arm,"finger_middle_0",.069);
      add(arm,"finger_middle_1",.056);
      add(arm,"finger_index_2",.035);
      add(arm,"finger_ring_2",.035);
      add(leg,"hip",.106);
      add(leg,"knee",.083);
      add(leg,"ankle",.062);
      add(leg,"foot",.065);
      add(leg,"toe",.051);
      put("torso",chest,at(joint("shoulder")).lerp(C,.55),torso*.78);
      for(const [a,b,r] of [["hip","knee",.095],["knee","ankle",.07]] as const)
        put(leg,joint(a),at(joint(a)).lerp(at(joint(b)),.51),r);
    }
    contactLayout=out;
    return ranged;
  };

  /** Proxy surfaces still drawn: the body, its props and anything attached
   * to them (arrows) are skipped, as are the invisible hit volumes. */
  const proxyDrawn=():number=>{
    let count=0;
    const visit=(o:THREE.Object3D):void=>{
      if(o.userData.skinnedLab||o.userData.regionId!==undefined||!o.visible)return;
      if(o instanceof THREE.Mesh||o instanceof THREE.Line||o instanceof THREE.Points){
        const m=o.material as THREE.Material|THREE.Material[];
        if((Array.isArray(m)?m:[m]).some(x=>x.visible))count++;
      }
      for(const c of o.children)visit(c);
    };
    for(const c of root.children)visit(c);
    return count;
  };
  const hideProxy=():void=>{
    if(proxyMaterials.length)return;
    // The proxy keeps its sockets; only its own surfaces stop drawing
    // (material, not visibility, so whatever stays attached still draws).
    root.traverse(o=>{
      // Meshes and lines (the proxy bow's string is a line).
      if(!(o instanceof THREE.Mesh||o instanceof THREE.Line||o instanceof THREE.Points)||
        o.userData.regionId!==undefined||o.userData.skinnedLab)return;
      const hidden=(m:THREE.Material)=>{const c=m.clone();c.visible=false;proxyMaterials.push(c);return c;};
      o.material=Array.isArray(o.material)?o.material.map(hidden):hidden(o.material);
    });
  };
  const build=async(next:LabFighterLook):Promise<void>=>{
    const ticket=++building;
    buildFault=null;
    try{
      const started=labNow();
      for(const k of Object.keys(loadTimings))delete loadTimings[k];
      studio??=await studioModules();
      loadTimings.code=labNow()-started;
      if(disposed||ticket!==building)return;
      studio.installDirectionalLocomotion();
      // Only the ~80 body targets this recipe uses (C6.6 loading).
      // The face's own shape too (C6.6 body variety; head morphology).
      const base=studio.defaultStudioMorphState();
      const built=await studio.buildStudioHuman({...base,body:next.body,
        shape:{...base.shape,...(next.shape??{})} as typeof base.shape},
        undefined,(stage,ms)=>{loadTimings[stage]=ms;},undefined,undefined,{bodyTargets:"per-target"});
      loadTimings.body=labNow()-started-loadTimings.code;
      if(disposed||ticket!==building){built.dispose();return;}
      studio.applyStudioSkinMaterial(built.human.mesh,{tone:next.tone,roughness:.74});
      // Swap bodies: the old one (if any) and its weapons go.
      disposeProps();
      if(model){root.remove(model.human.spike.character.root);model.dispose();}
      hideProxy();
      model=built;
      shownPoints=null;
      visibleBones.length=visiblePositions.length=0;
      for(const role of VISIBLE_ROLES){
        const bone=boneByRole(role);
        if(bone){visibleBones.push(bone);visiblePositions.push(new THREE.Vector3());}
      }
      pose=new studio.StudioPosePreview(built);
      bodySkin=new BodySkin(built.human.mesh);
      for(const side of ["left","right"] as const){
        const {graph,bones}=built.human.spike,of=(role:string)=>bones.get(graph.joints.find(j=>j.role===role)!.id)!;
        const wrist=of("wrist_"+side),palm:THREE.Bone[]=[];
        wrist.traverse(b=>{if((b as THREE.Bone).isBone)palm.push(b as THREE.Bone);});
        hands[side]={hip:of("shoulder_"+side),knee:of("elbow_"+side),ankle:wrist,skin:bodySkin.part(palm)};
      }
      footLock=new LabFootLock(role=>{
        const j=built.human.spike.graph.joints.find(x=>x.role===role);
        return j?built.human.spike.bones.get(j.id):undefined;
      },(bones,forward)=>bodySkin!.sole(bones,forward));
      mixer=new studio.CanonicalLocomotionMixer(built.human.spike.graph,
        studio.loadStudioLocomotionLibrary(built.human.spike.graph));
      upperBody=new Set(studio.canonicalBodyMask(built.human.spike.graph,"upper-body"));
      popBones=POP_ROLES.flatMap(r=>{
        const j=built.human.spike.graph.joints.find(x=>x.role===r);
        const b=j&&built.human.spike.bones.get(j.id);
        return b?[{id:r,bone:b}]:[];
      });
      popJointIds=POP_ROLES.flatMap(r=>{const j=built.human.spike.graph.joints.find(x=>x.role===r);return j?[{id:r,joint:j.id}]:[];});
      legBones=["hip","knee","ankle","foot","toe"].flatMap(r=>["_left","_right"].flatMap(side=>{
        const j=built.human.spike.graph.joints.find(x=>x.role===r+side);
        const b=j&&built.human.spike.bones.get(j.id);
        return b?[{id:r+side,bone:b}]:[];
      }));
      // Find actual chain roots, including rigs with intervening twist bones.
      legRoots=legBones.map(j=>j.bone).filter(bone=>{
        for(let p=bone.parent;p;p=p.parent)if(legBones.some(j=>j.bone===p))return false;
        return true;
      });
      solverSmoother.reset();heldOff.clear();armTurned.clear();
      popProbe.forget();worldPopProbe.forget();blendPopProbe.forget();prelockPopProbe.forget();lockPopProbe.forget();
      inertia.reset();procedural.reset();gripLimiter.reset();lastHeadCorrection.identity();
      {
        const roleOf=new Map(built.human.spike.graph.joints.map(j=>[j.id,j.role]));
        recoilMask=new Map([...roleOf].filter(([,role])=>role==="spine_lower"||role==="chest"||role==="neck").map(([id])=>[id,1]));
        upperMask=featheredMask(upperBody,id=>roleOf.get(id));
        for(const side of ["left","right"] as const)sideArm[side]=new Map(studio.canonicalBodyMask(built.human.spike.graph,`${side}-arm`).map(id=>[id,1] as const));
        armsMask=new Map(studio.canonicalBodyMask(built.human.spike.graph,"both-arms").map(id=>[id,1] as const));
        lowerMask=new Map(built.human.spike.graph.joints.map(j=>[j.id,1-(upperMask.get(j.id)??0)] as const).filter(([,w])=>w>0));
        legIds=new Set(built.human.spike.graph.joints.filter(j=>!upperBody.has(j.id)).map(j=>j.id));
        if(part("fastlegs"))inertia.setFastJoints(legIds,
          POSE_LAYER_CONFIG.inertia.legs);
        const joint=(role:string)=>{
          const j=built.human.spike.graph.joints.find(x=>x.role===role);
          const b=j&&built.human.spike.bones.get(j.id);
          return j&&b?{id:j.id,bone:b}:undefined;
        };
        procJoints={hips:joint("pelvis"),spine:joint("spine_lower"),chest:joint("chest"),neck:joint("neck"),head:joint("head")};
        // spine_lower up to the chest, in order (the aiming hip turn is shared along it).
        const parentOf=new Map(built.human.spike.graph.joints.map(j=>[j.id,j.parentId]));
        const chain:string[]=[];
        for(let id:string|null|undefined=procJoints.chest?.id;id;id=parentOf.get(id)){
          chain.unshift(id);
          if(id===procJoints.spine?.id)break;
        }
        spineChain=chain[0]===procJoints.spine?.id?chain:[];
        armChains=["shoulder_left","shoulder_right"].map(role=>{
          const arm:string[]=[];
          for(let id:string|null|undefined=built.human.spike.graph.joints.find(j=>j.role===role)?.id;id;id=id===procJoints.hips?.id?null:parentOf.get(id))arm.unshift(id);
          return arm;
        });
        leanCache.clear();
        spineBones=new Map([procJoints.hips?.id,...chain].flatMap(id=>{const b=id&&built.human.spike.bones.get(id);return b?[[id,b]]:[];}));
      }
      // Rest rotations, before any pose (the mirror solves against them).
      loadedClips.clear();
      restRotations=new Map(built.human.spike.graph.joints.flatMap(j=>{
        const b=built.human.spike.bones.get(j.id);
        return b?[[j.id,[b.quaternion.x,b.quaternion.y,b.quaternion.z,b.quaternion.w] as const]]:[];
      }));
      const character=built.human.spike.character.root;
      // Owner (18 Dec): the body casts its shadow (and takes its own).
      character.traverse(o=>{o.userData.skinnedLab=true;if((o as THREE.Mesh).isMesh){o.castShadow=true;o.receiveShadow=true;}});
      // Phase 6: the body's own copies of its surfaces, for the hit flash.
      flashSurfaces=[];flashPulse=null;flashNow=0;
      character.traverse(o=>{
        if(!(o instanceof THREE.SkinnedMesh))return;
        const own=(m:THREE.Material):THREE.Material=>{
          if(!(m instanceof THREE.MeshStandardMaterial))return m;
          const c=m.clone();
          flashSurfaces.push({material:c,base:c.emissive.clone(),intensity:c.emissiveIntensity});
          return c;
        };
        o.material=Array.isArray(o.material)?o.material.map(own):own(o.material);
      });
      skinWounds=new SkinWounds(built.human.mesh);
      // Human size: the body is not scaled to the proxy (phase A).
      character.scale.setScalar(1);
      root.add(character);
      root.updateWorldMatrix(true,true);
      // Phase 1 look-at: the head's own forward, from the rest pose.
      if(procJoints.head){
        const facing=new THREE.Vector3(0,0,1).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()));
        headForwardLocal=facing.applyQuaternion(procJoints.head.bone.getWorldQuaternion(new THREE.Quaternion()).invert());
      }
      // The new look first: its weapons are the ones fitted.
      look=next;
      selfCollision=new SelfCollision(built);
      buildProps();
      const box=new THREE.Box3().setFromObject(built.human.mesh,true);
      heightMeters=box.max.y-box.min.y;
      {
        const j=built.human.spike.graph.joints.find(x=>x.role==="hip_left");
        const b=j&&built.human.spike.bones.get(j.id);
        if(b)hipHeight=b.getWorldPosition(new THREE.Vector3()).y-box.min.y;
      }
      {
        // The soles rest on the floor (LabGrounding), measured at rest.
        const feet=["foot_left","foot_right","toe_left","toe_right"].map(role=>{
          const j=built.human.spike.graph.joints.find(x=>x.role===role);
          return j&&built.human.spike.bones.get(j.id);
        }).filter((b):b is THREE.Bone=>!!b);
        // Movement rework: on the reverse foot's sole contacts when the foot
        // lock has them, and while walking on the planted foot alone
        // (groundFoot, from the clips' stance).
        const lock=footLock;
        grounding=lock?new LabGrounding(()=>{
          const low=lock.lowPoints;
          return groundFoot?low[groundFoot].y:Math.min(low.left.y,low.right.y);
        },box.min.y):feet.length?new LabGrounding(feet,box.min.y):null;
      }
      bodyInfo={heightMeters,hitVolumes:hitLayout(built,next.body["macro/weight"]??.5)};
      idleSource=undefined;pickIdle();
      preload();
      lastPose=[];
      ready=true;
      settled=ticket;
      for(const listener of listeners)listener(bodyInfo);
    }catch(error){
      // The proxy stays drawn: combat never depends on this download.
      console.warn("Skinned Lab character unavailable",error);
      if(ticket===building){buildFault=String((error as Error)?.message??error);settled=ticket;}
    }
  };
  void build(look);

  const sampleSource=(s:LabMotionSource,seconds:number):SampledJointV1[]|undefined=>{
    const ref=s.clips[0];
    const clip=ref&&loadedClips.get(ref.id);
    if(!clip)return undefined;
    const d=clip.durationSeconds;
    return clipPose(clip,s.loop&&d>0?seconds%d:seconds);
  };
  /** The props place themselves in world space from the hand sockets (they
   * ride the actor root, so its transform is taken back out); a dropped one
   * from its own physics (6d stage D). */
  /** A held prop's world frame this frame. (Its matrix is not always in
   * the root's frame when read mid-frame: placeProps brings it there at the
   * frame's end; read as root-local, the dropped weapon began 7 m off and
   * showed there, the "teleport" of the owner's 18 Dec report.) */
  const heldWorld=(p:Prop):THREE.Matrix4=>{p.update();return p.object.matrix.clone();};
  const boneByRole=(role:string):THREE.Bone|undefined=>{
    const j=model?.human.spike.graph.joints.find(x=>x.role===role);
    return j?model!.human.spike.bones.get(j.id):undefined;
  };
  /** (Finger roles are the same on both hands: the arm tells them apart.) */
  const fingerBone=(role:string,side:Side):THREE.Bone|undefined=>{
    const j=model?.human.spike.graph.joints.find(x=>x.role===role&&x.id.includes("arm["+side+",0]"));
    return j?model!.human.spike.bones.get(j.id):undefined;
  };
  /** 6d (owner, 18 Dec): a dying hand's grip loosening (LAB_DEATH_PHYSICS.drop). */
  const loosenGrip=(p:Prop,body:RigidProp,grip:NonNullable<typeof death>["grips"] extends Map<unknown,infer G>?G:never,dt:number,floorY:number):void=>{
    if(!body.held&&grip.age>0)return;
    const c=LAB_DEATH_PHYSICS.drop;
    grip.age+=dt;
    p.update();
    const frame=p.object.matrix.clone();
    if(grip.report.jumpMeters===undefined)
      grip.report.jumpMeters=+new THREE.Vector3().setFromMatrixPosition(frame).distanceTo(new THREE.Vector3().setFromMatrixPosition(body.matrix())).toFixed(3);
    const hand=boneByRole(grip.palm)?.getWorldPosition(new THREE.Vector3());
    const k=Math.min(1,grip.age/c.looseSeconds);
    const why=hand&&hand.y-(groundQuery?.height(hand.x,hand.z)??floorY)<c.handFloorMeters?"hand down":body.landedAt!==null?"weapon touched the ground":k>=1?"grip gone":null;
    if(why){
      body.release();
      grip.releasedAt=body.position.clone();
      Object.assign(grip.report,{released:why,releaseAfterMs:Math.round(grip.age*1000),releaseMps:+body.velocity.length().toFixed(2)});
    }else body.hold(frame,grip.local,1-k*k*(3-2*k),dt);
  };
  /** A thing that has just changed place comes into the new one from where it
   * was: `frame` (its new place, world) is drawn back by what is left. */
  const settle=(i:CarryItem,frame:THREE.Matrix4,dt:number):void=>{
    const s=settling.get(i);
    if(!s)return;
    s.off??=frame.clone().invert().multiply(s.was);
    s.age+=dt;
    const k=smoothstep(s.age/CARRY.settleSeconds);
    if(k>=1){settling.delete(i);return;}
    const at=new THREE.Vector3(),q=new THREE.Quaternion(),one=new THREE.Vector3();
    s.off.decompose(at,q,one);
    frame.multiply(new THREE.Matrix4().compose(at.multiplyScalar(1-k),q.slerp(new THREE.Quaternion(),k),one.set(1,1,1)));
  };
  /** Where a thing sits on the body now. What hangs from the belt swings up
   * when its end would go into the ground (a slide, a roll, a fall). */
  const restWorld=({bone,local,hang}:{bone:THREE.Bone;local:THREE.Matrix4;hang?:readonly [number,number]}):THREE.Matrix4=>{
    const m=bone.matrixWorld.clone().multiply(local);
    if(!hang)return m;
    const from=new THREE.Vector3(0,hang[0],0).applyMatrix4(m),end=new THREE.Vector3(0,hang[1],0).applyMatrix4(m);
    const low=groundUnder(end.x,end.z)+.025;
    if(end.y>=low)return m;
    const way=end.sub(from),length=way.length(),flat=way.clone().setY(0);
    if(flat.lengthSq()<1e-4)flat.set(0,0,-1).transformDirection(root.matrixWorld).setY(0);
    const up=THREE.MathUtils.clamp((low-from.y)/length,-1,.5);
    const to=flat.normalize().multiplyScalar(Math.sqrt(1-up*up)).setY(up);
    const turn=new THREE.Quaternion().setFromUnitVectors(way.normalize(),to);
    return m.premultiply(new THREE.Matrix4().makeTranslation(-from.x,-from.y,-from.z))
      .premultiply(new THREE.Matrix4().makeRotationFromQuaternion(turn))
      .premultiply(new THREE.Matrix4().makeTranslation(from.x,from.y,from.z));
  };
  /** What hung on the other side comes round the back to this one. */
  const roundTheBody=(o:THREE.Object3D,inverse:THREE.Matrix4):void=>{
    const from=goingRound?.was.get(o);
    if(!from||!goingRound)return;
    const body=inverse.clone().multiply(from.bone.matrixWorld),to=body.clone().invert().multiply(o.matrix);
    const k=smoothstep(goingRound.seconds/EXCHANGE.roundSeconds),yaw=(m:THREE.Matrix4)=>Math.atan2(m.elements[12]!,-m.elements[14]!);
    const turn=(by:number)=>new THREE.Matrix4().makeRotationY(by).multiply(to),by=yaw(to)-yaw(from.local);
    const off=turn(by).invert().multiply(from.local),at=new THREE.Vector3(),q=new THREE.Quaternion(),one=new THREE.Vector3();
    off.decompose(at,q,one);
    o.matrix.copy(body).multiply(turn(by*(1-k))).multiply(new THREE.Matrix4().compose(at.multiplyScalar(1-k),q.slerp(new THREE.Quaternion(),k),one.set(1,1,1)));
  };
  /** What is on the body rides its bone; what is on the ground lies there. */
  const placeCarried=(inverse:THREE.Matrix4,dt:number):void=>{
    if(belt){
      const at=belt.bone.matrixWorld.clone().multiply(belt.local);
      belt.bend(at);
      belt.object.matrix.copy(inverse).multiply(at);
      belt.object.matrixWorldNeedsUpdate=true;
    }
    for(const i of Object.keys(places) as CarryItem[]){
      const p=itemProp(i)!,rest=rests.get(i),body=lying.get(i);
      if(rest?.holder){
        rest.holder.matrix.copy(inverse).multiply(restWorld(rest));
        roundTheBody(rest.holder,inverse);
        rest.holder.matrixWorldNeedsUpdate=true;
      }
      if(places[i]==="hand"||!p.object.visible)continue;
      if(body){body.step(dt,groundUnder);p.object.matrix.copy(body.matrix());}
      else if(rest){p.object.matrix.copy(restWorld(rest));settle(i,p.object.matrix,dt);}
      p.object.matrix.premultiply(inverse);
      if(!body)roundTheBody(p.object,inverse);
      p.object.matrixWorldNeedsUpdate=true;
    }
  };
  /** A weapon on the ground: how far the hand is on its way to it, and the
   * moment it has it. */
  const pickFrame=(p:NonNullable<typeof picking>,dt:number):void=>{
    const c=PICK_UP,at=(c.grabAt-c.from)/c.rate;
    p.seconds+=dt;
    if(p.at){
      p.share-=dt/(p.pass?SNATCH.easeSeconds:c.easeSeconds);
      if(p.share<=0&&p.pass)picking=null;
      p.share=Math.max(0,p.share);
      return;
    }
    const arm=hands[handOf(p.item)],grip=gripAt(p.item);
    if(p.pass){
      if(motion!=="dodge"||!lying.has(p.item)){picking=null;return;}
      if(arm&&grip){
        const goal=snatchShare(arm.hip.getWorldPosition(new THREE.Vector3()).distanceTo(grip)/armLength(arm));
        p.share+=THREE.MathUtils.clamp(goal-p.share,-SNATCH.perSecond*dt,SNATCH.perSecond*dt);
      }
    }else p.share=smoothstep((p.seconds-at+c.leadSeconds)/c.leadSeconds);
    const due=p.pass?!p.closing:p.seconds>=at+c.lateSeconds;
    if(p.near>c.touchMeters&&!(due&&p.near<=c.graspMeters))return;
    if(!p.pass&&p.seconds<at-.05)return;
    p.at=boneByRole("palm_"+handOf(p.item))!.getWorldPosition(new THREE.Vector3());
    // (Going by it, the hand comes along with the body.)
    if(p.pass)root.worldToLocal(p.at);
    move(p.item,"hand");armed();
  };
  /** Where a weapon on the ground is taken hold of (world). */
  const gripAt=(i:CarryItem):THREE.Vector3|null=>{
    const body=lying.get(i),grip=palmIn.get(i);
    return body&&grip?grip.clone().applyMatrix4(body.matrix()):null;
  };
  const armLength=(arm:Arm):number=>{
    const a=arm.hip.getWorldPosition(new THREE.Vector3()),b=arm.knee.getWorldPosition(new THREE.Vector3());
    return a.distanceTo(b)+b.distanceTo(arm.ankle.getWorldPosition(new THREE.Vector3()));
  };
  /** The knees bend until the hand can be where the weapon lies. */
  const stoopFrame=():void=>{
    if(!picking||picking.pass||picking.share<=0||!model)return;
    const side=handOf(picking.item),arm=hands[side],palm=boneByRole("palm_"+side),to=picking.at??gripAt(picking.item);
    if(!arm||!palm||!to)return;
    const from=arm.hip.getWorldPosition(new THREE.Vector3()),wrist=arm.ankle.getWorldPosition(new THREE.Vector3());
    const hand=palm.getWorldPosition(new THREE.Vector3()).distanceTo(wrist);
    const down=stoop(from.y-to.y,Math.hypot(to.x-from.x,to.z-from.z),(armLength(arm)+hand)*.96,PICK_UP.stoopShare*hipHeight)*picking.share;
    const character=model.human.spike.character.root;
    character.position.y-=down;
    character.updateWorldMatrix(false,true);
  };
  /** A hand goes onto a weapon that is not in it (`w`: how far), turned the
   * way it will hold it there. */
  const handOnto=(arm:Arm,palm:THREE.Bone,to:THREE.Vector3,hold:THREE.Quaternion|undefined,weapon:THREE.Matrix4|undefined,w:number):void=>{
    if(hold&&weapon){
      const now=arm.ankle.getWorldQuaternion(new THREE.Quaternion());
      const want=new THREE.Quaternion().setFromRotationMatrix(weapon).multiply(hold),angle=now.angleTo(want);
      turnBone(arm.ankle,now.clone().slerp(want,w*Math.min(1,CARRY.wristRad/Math.max(1e-6,angle))).multiply(now.invert()));
    }
    const wrist=arm.ankle.getWorldPosition(new THREE.Vector3());
    const kept=arm.ankle.getWorldQuaternion(new THREE.Quaternion());
    solveLeg(arm,wrist.addScaledVector(to.clone().sub(palm.getWorldPosition(new THREE.Vector3())),w));
    turnBone(arm.ankle,kept.multiply(arm.ankle.getWorldQuaternion(new THREE.Quaternion()).invert()));
  };
  /** The foot nearest a point goes onto it with its middle (`w`: how far). */
  const footOnto=(to:THREE.Vector3,w:number):void=>{
    const at=(role:string)=>boneByRole(role)?.getWorldPosition(new THREE.Vector3());
    const feet=(["left","right"] as const).flatMap(side=>{
      const a=at("foot_"+side),b=at("toe_"+side),leg={hip:boneByRole("hip_"+side),knee:boneByRole("knee_"+side),ankle:boneByRole("ankle_"+side)};
      return a&&b&&leg.hip&&leg.knee&&leg.ankle?[{leg:leg as Arm,middle:a.lerp(b,.5)}]:[];
    }).sort((a,b)=>a.middle.distanceTo(to)-b.middle.distanceTo(to))[0];
    if(!feet||w<=0)return;
    const {leg,middle}=feet,kept=leg.ankle.getWorldQuaternion(new THREE.Quaternion());
    solveLeg(leg,leg.ankle.getWorldPosition(new THREE.Vector3()).addScaledVector(to.clone().sub(middle),w));
    turnBone(leg.ankle,kept.multiply(leg.ankle.getWorldQuaternion(new THREE.Quaternion()).invert()));
  };
  /** The hand on its way to a weapon on the ground, and back. */
  const reachDown=(p:NonNullable<typeof picking>):void=>{
    const side=handOf(p.item),arm=hands[side],palm=boneByRole("palm_"+side),to=p.at?p.pass?root.localToWorld(p.at.clone()):p.at:gripAt(p.item);
    if(!arm||!palm||!to)return;
    if(p.share>0)handOnto(arm,palm,to,wristIn.get(p.item),lying.get(p.item)?.matrix(),p.share);
    if(p.at)return;
    const near=palm.getWorldPosition(new THREE.Vector3()).distanceTo(to);
    p.closing=near<p.near+.002||p.near>PICK_UP.graspMeters;p.near=near;
  };
  /** The hands' work on the weapons: each change of place at its moment, and
   * the arm layer over what the body does. */
  const carryFrame=(dt:number,target:readonly SampledJointV1[]):readonly SampledJointV1[]=>{
    if(picking)pickFrame(picking,dt);
    if(exchanging){
      const x=exchanging;
      x.seconds+=dt;
      if(!x.done&&x.seconds>=x.swapAt){x.done=true;otherHand();}
      if(x.seconds>=x.swapAt+EXCHANGE.leadSeconds)exchanging=null;
    }
    if(goingRound){
      const k=Math.min(1,(goingRound.seconds+=dt)/EXCHANGE.roundSeconds);
      if(goingRound.quiver)kit.labBow?.gear.quiverFrom(goingRound.quiver,smoothstep(k));
      if(k>=1)goingRound=null;
    }
    if(!carrying)return target;
    carrying.seconds+=dt;
    const {plan,seconds,done}=carrying;
    let changed=false;
    for(const step of plan.steps){
      if(seconds<step.swapAt||done.has(step))continue;
      done.add(step);changed=true;
      if(step.kind==="drop")letGo(step.item,new THREE.Vector3(0,-.2,0).addScaledVector(new THREE.Vector3(0,0,1).applyQuaternion(root.quaternion),.5));
      else move(step.item,step.kind==="take"?"hand":"body");
    }
    if(changed)armed();
    for(const step of plan.steps){
      const at=reachAt(step,seconds),clip=at&&loadedClips.get(at.id);
      if(at&&clip)target=maskedBlend(target,clipPose(clip,at.seconds),sideArm[sideOf(step.hand)],at.weight);
    }
    if(seconds>=plan.doneAt)carrying=null;
    return target;
  };
  /** The palm led onto the weapon where it lies, round the moment it is
   * taken or left there. */
  const leadHands=():void=>{
    const lead=(i:CarryItem,frame:THREE.Matrix4|undefined,w:number,most:number)=>{
      const grip=palmIn.get(i),palm=boneByRole("palm_"+handOf(i)),arm=guardArm(HAND_OF[i]==="left");
      if(!frame||!grip||!palm||!arm||w<=0)return;
      arm.support=undefined;
      // The hand turns the way it will hold it there.
      const hold=wristIn.get(i),now=arm.wrist.getWorldQuaternion(new THREE.Quaternion());
      if(hold){
        const want=new THREE.Quaternion().setFromRotationMatrix(frame).multiply(hold),angle=now.angleTo(want);
        const turned=now.clone().slerp(want,w*Math.min(1,CARRY.wristRad/Math.max(1e-6,angle)));
        arm.wrist.quaternion.copy(arm.wrist.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(turned)).normalize();
        arm.wrist.updateWorldMatrix(false,true);
      }
      const from=palm.getWorldPosition(new THREE.Vector3()),by=grip.clone().applyMatrix4(frame).sub(from).clampLength(0,most);
      for(let k=0;k<2;k++){
        const now=palm.getWorldPosition(new THREE.Vector3());
        steerGuard(arm,now,from.clone().addScaledVector(by,w),1);
      }
    };
    if(caught){
      if(caught.foot)footOnto(caught.foot.bone.localToWorld(caught.foot.at.clone()),caught.foot.share);
      const frame=caughtWorld(caught);
      for(const h of caught.hands){
        const side=sideOf(h.off?"left":"right"),palm=boneByRole("palm_"+side),arm=hands[side];
        if(palm&&arm)handOnto(arm,palm,h.palm.clone().applyMatrix4(frame),h.wrist,frame,1);
      }
    }
    if(carrying)for(const step of carrying.plan.steps){
      const rest=rests.get(step.item);
      if(step.kind!=="drop"&&rest)lead(step.item,restWorld(rest),leadAt(step.swapAt,carrying.seconds),.45);
    }
    if(picking)reachDown(picking);
    if(exchanging)handsMeet(exchanging);
  };
  /** Both hands come together before the body for what they pass over. */
  const handsMeet=(x:NonNullable<typeof exchanging>):void=>{
    // (Both are on a two-handed weapon already: they change places on it.)
    if(meleeProp?.otherSocket)return;
    const chest=boneByRole("chest"),w=leadAt(x.swapAt,x.seconds,{...CARRY,leadSeconds:EXCHANGE.leadSeconds});
    if(!chest||w<=0)return;
    const size=heightMeters/1.75,at=new THREE.Vector3(...EXCHANGE.at).multiplyScalar(size).applyQuaternion(root.quaternion).add(chest.getWorldPosition(new THREE.Vector3()));
    for(const off of [false,true]){
      const arm=guardArm(off),side=sideOf(off?"left":"right"),palm=boneByRole("palm_"+side);
      if(!arm||!palm)continue;
      arm.support=undefined;
      const from=palm.getWorldPosition(new THREE.Vector3());
      const to=at.clone().add(new THREE.Vector3((side==="left"?1:-1)*EXCHANGE.apart*size,0,0).applyQuaternion(root.quaternion));
      const goal=from.clone().lerp(to,w);
      for(let k=0;k<2;k++)steerGuard(arm,palm.getWorldPosition(new THREE.Vector3()),goal,1);
    }
  };
  const placeProps=(deltaSeconds:number,floorY:number):void=>{
    root.updateWorldMatrix(true,false);
    const inverse=root.matrixWorld.clone().invert();
    placeCarried(inverse,deltaSeconds);
    for(const p of [...heldNow(),kit.labBow?.gear]){
      if(!p)continue;
      const body=death?.dropped.get(p.object);
      if(body){
        const grip=death!.grips.get(p.object);
        if(grip)loosenGrip(p,body,grip,deltaSeconds,floorY);
        body.step(deltaSeconds,groundUnder);
        if(grip&&body.asleep&&grip.report.restFromHandMeters===undefined){
          const hand=boneByRole(grip.palm)?.getWorldPosition(new THREE.Vector3());
          if(hand)grip.report.restFromHandMeters=+Math.hypot(body.position.x-hand.x,body.position.z-hand.z).toFixed(2);
          if(grip.releasedAt)grip.report.travelMeters=+Math.hypot(body.position.x-grip.releasedAt.x,body.position.z-grip.releasedAt.z).toFixed(2);
        }
        p.object.matrix.copy(body.matrix());
      }else{
        if(caught?.prop===p)p.object.matrix.copy(caughtWorld(caught));else p.update();
        for(const i of settling.keys())if(itemProp(i)===p)settle(i,p.object.matrix,deltaSeconds);
      }
      p.object.matrix.premultiply(inverse);
      p.object.matrixWorldNeedsUpdate=true;
    }
    for(const {object,body} of wreck){
      body.step(deltaSeconds,groundUnder);
      object.matrix.copy(body.matrix()).premultiply(inverse);
      object.matrixWorldNeedsUpdate=true;
    }
  };
  /** The ground under a body lying there. Past an edge there is none: it
   * stays at its actor's height until the fall has it (overEdge). */
  const layHeight=(x:number,z:number,rootY:number)=>{
    const y=groundUnder(x,z);
    return Math.abs(y-rootY)>EDGE_FALL.meters?rootY:y;
  };
  /** Its hips are out over a drop, not over a slope: the ground is gone from
   * under it in one step on the way there (or from under its actor). */
  const overEdge=():boolean=>{
    const pelvis=boneByRole("pelvis");
    if(!pelvis||!groundQuery)return false;
    const e=pelvis.matrixWorld.elements,x=e[12]!,z=e[14]!,at=root.matrixWorld.elements,rootY=at[13]!;
    if(rootY-groundQuery.height(x,z)<=EDGE_FALL.meters)return false;
    let last=groundQuery.height(at[12]!,at[14]!);
    if(rootY-last>EDGE_FALL.step)return true;
    for(let i=1;i<=8;i++){
      const y=groundQuery.height(at[12]!+(x-at[12]!)*i/8,at[14]!+(z-at[14]!)*i/8);
      if(last-y>EDGE_FALL.step)return true;
      last=y;
    }
    return false;
  };
  /** A death clip is made for level ground: as the hips come down, the whole
   * body is turned to the slope under it and stands at that ground's height
   * (a clip throws it up to 2 m from where its actor stands). */
  const layOnGround=():void=>{
    const pelvis=boneByRole("pelvis");
    laidShare=0;
    if(!groundQuery||!model||!pelvis)return;
    const c=LAY_ON_GROUND,character=model.human.spike.character.root;
    root.updateWorldMatrix(true,true);
    const p=pelvis.getWorldPosition(new THREE.Vector3()),rootY=root.matrixWorld.elements[13]!;
    const x=Math.min(1,Math.max(0,(c.from-(p.y-rootY)/hipHeight)/(c.from-c.to)));
    const up=new THREE.Vector3(0,1,0),n=groundNormal(groundQuery,p.x,p.z,c.span);
    const full=new THREE.Quaternion().setFromUnitVectors(up,n),angle=up.angleTo(n);
    const share=x*x*(3-2*x)*Math.min(1,THREE.MathUtils.degToRad(c.maxDeg)/Math.max(1e-6,angle));
    laidShare=share;
    const turn=new THREE.Quaternion().slerp(full,share),y=layHeight(p.x,p.z,rootY);
    const world=character.matrixWorld.clone()
      .premultiply(new THREE.Matrix4().makeTranslation(-p.x,-rootY,-p.z))
      .premultiply(new THREE.Matrix4().makeRotationFromQuaternion(turn))
      .premultiply(new THREE.Matrix4().makeTranslation(p.x,y,p.z));
    if(character.parent)world.premultiply(character.parent.matrixWorld.clone().invert());
    world.decompose(character.position,character.quaternion,new THREE.Vector3());
    character.updateWorldMatrix(false,true);
  };
  /** How long a limp body has lain still (s). */
  let stillFor=0;
  /** How far the body is turned to the slope under it (0..1). */
  let laidShare=0;
  const groundUnder=(x:number,z:number)=>groundQuery?groundQuery.height(x,z):root.matrixWorld.elements[13]!;
  /** Knocked down: the slope under a body is not a plane. Its skin rests on
   * the ground itself, wherever it is highest, `lift` over it as the clip
   * is (a tumble leaves the ground). */
  const restOnGround=(lift:number):void=>{
    if(!model||!bodySkin)return;
    const character=model.human.spike.character.root;
    const up=THREE.MathUtils.clamp(lift-skinClearance(bodySkin.all,(x,z)=>layHeight(x,z,root.matrixWorld.elements[13]!)),-ON_GROUND.mostMeters,ON_GROUND.mostMeters);
    character.position.y+=up;
    character.updateWorldMatrix(false,true);
  };
  /** Knocked down or dead: what the hand holds is turned about the wrist
   * until neither end of it (a shield's rim) is in the ground. */
  const propEnds=new WeakMap<THREE.Object3D,readonly THREE.Vector3[]>();
  const keepOut=(p:Prop,wrist:THREE.Bone):void=>{
    let ends=propEnds.get(p.object);
    if(!ends){
      const box=localBox(p.object),c=box.getCenter(new THREE.Vector3()),half=box.getSize(new THREE.Vector3()).multiplyScalar(.5);
      ends=p===shield?Array.from({length:12},(_,i)=>new THREE.Vector3(c.x+half.x*Math.cos(i*Math.PI/6),c.y+half.y*Math.sin(i*Math.PI/6),c.z)):longAxis(p.object);
      propEnds.set(p.object,ends);
    }
    const at=heldWorld(p),pivot=wrist.getWorldPosition(new THREE.Vector3());
    let deep=0,arm:THREE.Vector3|null=null;
    for(const e of ends){
      const w=e.clone().applyMatrix4(at),d=groundUnder(w.x,w.z)+ON_GROUND.propMeters-w.y;
      if(d>deep){deep=d;arm=w.sub(pivot);}
    }
    if(!arm)return;
    const length=arm.length(),flat=Math.hypot(arm.x,arm.z);
    if(length<1e-3||flat<1e-3)return;
    const now=Math.asin(arm.y/length),want=Math.asin(THREE.MathUtils.clamp((arm.y+deep)/length,-1,1));
    // About the level axis across it: up, whichever way it points.
    turnBone(wrist,new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-arm.z,0,arm.x).divideScalar(flat),
      Math.min(want-now,ON_GROUND.propTurn)));
  };
  /** Knocked down: each hand and foot the clip leans on is put on the ground
   * under it, a palm or a sole turned to the slope as far as the body is not
   * turned already. The clip was made on a level floor: on a slope the low
   * hand hung in the air and the high one was in the ground. */
  const leanOnGround=(lift:Lift<number>):void=>{
    if(!footLock)return;
    const c=ON_GROUND,onIt=(h:number)=>1-THREE.MathUtils.smoothstep(h,c.near,c.off);
    const rest=(1-laidShare),low=footLock.lowPoints;
    const foot=(s:Side)=>low[s].y+(groundUnder(low[s].x,low[s].z)+lift[s]-low[s].y)*onIt(lift[s]);
    const flat=(s:Side)=>groundQuery?new THREE.Quaternion().slerp(
      slopeTurn(groundNormal(groundQuery,low[s].x,low[s].z),footLock!.footForward(s)),rest*onIt(lift[s])):null;
    footLock.placeFeet({left:foot("left"),right:foot("right")},1,{left:flat("left"),right:flat("right")});
    for(const side of ["left","right"] as const){
      const arm=hands[side],h=lift[side==="left"?"handLeft":"handRight"],w=onIt(h);
      if(!arm)continue;
      const at=lowestSkin(arm.skin),held=side!==mainHand?offhandProp??(prop===kit.bow?prop:undefined):meleeProp;
      if(groundQuery&&rest*w>0)turnBone(arm.ankle,new THREE.Quaternion().slerp(new THREE.Quaternion()
        .setFromUnitVectors(new THREE.Vector3(0,1,0),groundNormal(groundQuery,at.x,at.z)),rest*w));
      if(held)keepOut(held,arm.ankle);
      if(w>0)placeLimb(arm,()=>lowestSkin(arm.skin).y,at.y+(groundUnder(at.x,at.z)+h-at.y)*w,c.reachMeters);
      if(held&&w>0)keepOut(held,arm.ankle);
    }
  };
  /** Which of these roles' bones carries a bone (itself or its nearest above). */
  const carriers=(roles:readonly string[])=>{
    const roleOf=new Map<THREE.Object3D,string>();
    for(const r of roles){const b=boneByRole(r);if(b)roleOf.set(b,r);}
    const above=(b:THREE.Object3D|null):string|undefined=>{for(;b;b=b.parent){const r=roleOf.get(b);if(r)return r;}return undefined;};
    return {roleOf,above};
  };
  /** How thick the body is there (LabRagdoll): the middle one of the
   * distances from the skin those roles carry to the nearest of the lines. */
  const girthOf=(roles:readonly string[])=>{
    const {above}=carriers(roles),by=new Map<string,THREE.Vector3[]>();
    for(const {bone,local} of bodySkin?.all??[]){
      const r=above(bone);
      if(r)by.set(r,[...(by.get(r)??[]),local.clone().applyMatrix4(bone.matrixWorld)]);
    }
    return (of:readonly string[],lines:readonly (readonly [string,string])[]):number|undefined=>{
      const at=(r:string)=>new THREE.Vector3().setFromMatrixPosition(boneByRole(r)!.matrixWorld);
      const ends=lines.map(([a,b])=>new THREE.Line3(at(a),at(b))),near=new THREE.Vector3();
      const d=of.flatMap(r=>by.get(r)??[]).map(p=>Math.min(...ends.map(l=>l.closestPointToPoint(p,true,near).distanceTo(p)))).sort((a,b)=>a-b);
      return d[d.length>>1];
    };
  };
  /** The skin about each of these joints: the points of its own bones,
   * those nearer the next joint down with that one. */
  const skinByJoint=(roles:readonly string[]):Map<string,SkinPoint[]>=>{
    const {roleOf,above}=carriers(roles),next=new Map<string,string[]>(),out=new Map<string,SkinPoint[]>();
    for(const [b,r] of roleOf){const up=above(b.parent);if(up)next.set(up,[...(next.get(up)??[]),r]);}
    const at=new Map([...roleOf].map(([b,r])=>[r,new THREE.Vector3().setFromMatrixPosition(b.matrixWorld)] as const)),p=new THREE.Vector3();
    for(const point of bodySkin?.all??[]){
      const own=above(point.bone);
      if(!own)continue;
      p.copy(point.local).applyMatrix4(point.bone.matrixWorld);
      const role=[own,...(next.get(own)??[])].reduce((a,b)=>p.distanceToSquared(at.get(b)!)<p.distanceToSquared(at.get(a)!)?b:a);
      const list=out.get(role);if(list)list.push(point);else out.set(role,[point]);
    }
    return out;
  };
  /** How far the skin about a joint reaches under it, over the ground (m). */
  const skinDepth=(role:string,skin:readonly SkinPoint[]|undefined):number|undefined=>{
    const joint=boneByRole(role)?.matrixWorld.elements;
    return joint&&skin?.length?joint[13]!-groundUnder(joint[12]!,joint[14]!)-skinClearance(skin,groundUnder):undefined;
  };
  /** 6d stage D, each frame of a death clip: the weapons let go of, then the
   * ragdoll from the frame the body reaches the ground. */
  const deathFrame=(deltaSeconds:number):void=>{
    if(!death||!model)return;
    const c=LAB_DEATH_PHYSICS;
    const boneFor=boneByRole;
    // Read the synchronized subtree directly. getWorldPosition would
    // otherwise refresh all ancestors again for each recorded joint.
    root.updateWorldMatrix(true,true);
    const floorY=root.matrixWorld.elements[13]!;
    const groundAt=(x:number,z:number)=>groundQuery?groundQuery.height(x,z):floorY;
    const end=warp[warp.length-1]?.ms??0;
    const height=(role:string)=>{const e=boneFor(role)?.matrixWorld.elements;return e?e[13]!-groundAt(e[12]!,e[14]!):Infinity;};
    const near=death.lay||height("pelvis")<c.contact.pelvis||height("chest")<c.contact.chest||end>0&&ownMs>=end*c.endShare,fell=!limp&&overEdge();
    const down=near||fell||!!limp;
    if(!death.opened&&(down||end>0&&ownMs>=end*c.gripOpensShare)){
      death.opened=true;
      const dropReport:DropReport[]=[];
      for(const p of heldNow()){
        p.object.updateWorldMatrix(true,true);
        const now=heldWorld(p),from=past.find(f=>f.props.has(p.object));
        const before=from?.props.get(p.object),span=from?.age??0;
        const v=new THREE.Vector3(),w=new THREE.Vector3();
        const hull=dropHulls.get(p.object);
        const box=hull?.box??localBox(p.object),centre=box.getCenter(new THREE.Vector3());
        if(before&&span>0){
          const a=new THREE.Vector3(),qa=new THREE.Quaternion(),b=new THREE.Vector3(),qb=new THREE.Quaternion(),sc=new THREE.Vector3();
          now.decompose(a,qa,sc);before.decompose(b,qb,sc);
          // The centre of mass's speed (a long bow turning about the grip
          // moves its centre far faster than the hand).
          v.copy(centre).applyMatrix4(now).sub(centre.clone().applyMatrix4(before)).divideScalar(span);
          const dq=qa.clone().multiply(qb.clone().invert());
          if(dq.w<0)dq.set(-dq.x,-dq.y,-dq.z,-dq.w);
          const angle=2*Math.acos(Math.min(1,dq.w)),sn=Math.sqrt(Math.max(0,1-dq.w*dq.w));
          if(sn>1e-6)w.set(dq.x/sn,dq.y/sn,dq.z/sn).multiplyScalar(angle/span);
        }
        const mass=p===kit.bow?c.bowMassKg:p===kit.shield?c.shieldMassKg:BODY_IMPACT.weapons[(p===offhandProp?look.loadout.melee?.offhand:look.loadout.melee?.prop) as keyof typeof BODY_IMPACT.weapons]?.massKg??1.2;
        const body=new RigidProp({box,massKg:mass,points:hull?.points??localPoints(p.object,box)},now,v,w);
        death.dropped.set(p.object,body);
        const report:DropReport={v:+v.length().toFixed(2),w:+w.length().toFixed(2),size:box.getSize(new THREE.Vector3()).toArray().map(n=>+n.toFixed(3))};
        dropReport.push(report);
        // The hand holding it (the nearer palm) and the prop's point in it.
        const at=new THREE.Vector3().setFromMatrixPosition(now);
        const palm=["palm_right","palm_left"].map(r=>({r,b:boneFor(r)})).filter(x=>x.b)
          .map(x=>({r:x.r,p:x.b!.getWorldPosition(new THREE.Vector3())})).sort((a,b)=>a.p.distanceTo(at)-b.p.distanceTo(at))[0];
        if(palm)death.grips.set(p.object,{palm:palm.r,local:palm.p.clone().applyMatrix4(now.clone().invert()),age:0,report});
      }
      lastDeathDrop={props:death.dropped.size,atMs:Math.round(ownMs),drops:dropReport};
    }
    if(down&&!limp){goLimp(fell);lastDeathDrop={...(lastDeathDrop??{props:0,atMs:0}),ragdollAtMs:Math.round(ownMs)};}
    else if(!limp)recordPast(deltaSeconds);
  };
  /** A held prop where its arm has it now, as its parent (the actor) sees it. */
  const rideArm=(p:Prop):void=>{
    // (In the other's body it has its place already: placeProps.)
    if(caught?.prop===p)return;
    p.update();
    for(const i of settling.keys())if(itemProp(i)===p)settle(i,p.object.matrix,0);
    p.object.matrix.premultiply(root.matrixWorld.clone().invert());
    p.object.matrixWorldNeedsUpdate=true;
  };
  const heldNow=()=>(Object.keys(places) as CarryItem[]).filter(inHand).map(i=>itemProp(i)!);
  /** From here physics alone has the body, with the speed it had. */
  const goLimp=(fell:boolean):void=>{
      const c=LAB_DEATH_PHYSICS,boneFor=boneByRole;
      if(!model)return;
      const pelvis=boneFor("pelvis"),pelvisRest=pelvis?pelvis.position.clone():null;
      const from=past[0];
      // The rest (bind) pose: the ragdoll's neutral for its joint limits.
      const spike=model.human.spike;
      const restOf=(role:string):RagdollRest|undefined=>{
        const b=boneFor(role),i=b?spike.skeleton.bones.indexOf(b as THREE.Bone):-1,inv=i>=0?spike.skeleton.boneInverses[i]:undefined;
        if(!inv)return undefined;
        const at=new THREE.Vector3(),turn=new THREE.Quaternion();
        new THREE.Matrix4().copy(inv).invert().premultiply(spike.mesh.bindMatrix).decompose(at,turn,new THREE.Vector3());
        const frame=pose?.animationFrames.get(spike.graph.joints.find(j=>j.role===role)!.id);
        return {at,turn,range:m=>frame?.freedoms.get(m)};
      };
      try{limp={ragdoll:new LabRagdoll(boneFor,from?.joints??null,from?.age??0,restOf,breakRandom,girthOf(c.roles)),pelvisRest,fell,skin:skinByJoint(c.roles)};
        if(!death)actions.holdUntil(Infinity);}
      catch(error){console.warn("Lab ragdoll unavailable",error);}
  };
  /** This frame's joints and held props, for the speeds at the hand-over. */
  const recordPast=(deltaSeconds:number):void=>{
    const c=LAB_DEATH_PHYSICS,boneFor=boneByRole;
    for(const f of past)f.age+=deltaSeconds;
    const joints=new Map<string,THREE.Vector3>(),props=new Map<THREE.Object3D,THREE.Matrix4>();
    for(const role of c.roles){const b=boneFor(role);if(b)joints.set(role,new THREE.Vector3().setFromMatrixPosition(b.matrixWorld));}
    for(const p of heldNow())if(!dropped(p))props.set(p.object,heldWorld(p));
    past.push({age:0,joints,props});
    // Kept: the newest frame at least the window old, and those after it.
    while(past.length>1&&past[1]!.age>=c.speedWindowSeconds)past.shift();
  };
  /** Review: the last death's grip and ragdoll moments (ms into the clip). */
  let lastDeathDrop:{props:number;atMs:number;ragdollAtMs?:number;drops?:DropReport[]}|null=null;
  /** Ends a death (a new fight): the pelvis back, the props in hand again. */
  const endDeath=():void=>{
    if(!death&&!limp)return;
    model?.human.spike.character.root.quaternion.identity();
    if(limp?.pelvisRest)boneByRole("pelvis")?.position.copy(limp.pelvisRest);
    if(limp){inertia.reset();solverSmoother.reset();}
    death=null;limp=null;
  };
  /** Hurt in the trunk or the free arm: that hand is held to the wound while
   * the fighter is at rest or walking (never in a blow, guard or dodge). */
  let heldWound=0;
  const holdWoundFrame=(dt:number,mps:number):void=>{
    const c=HOLD_WOUND,own=sideOf("left"),mirror=own==="left"?1:-1,arm=hands[own],chest=boneByRole("chest"),pelvis=boneByRole("pelvis");
    const free=!death&&!floored&&domainWeapon==="melee"&&!offhandProp&&!shield?.object.visible&&!(meleeProp?.otherSocket&&meleeProp.twoHandShare>0);
    const hurt=Math.max(condition.torso,condition.arm[own]),on=free&&motion==="idle"&&!braceOn&&hurt>c.from&&mps<c.belowMps;
    heldWound=Math.min(1,Math.max(0,heldWound+(on?1:-1)*dt/c.seconds));
    if(!arm||!chest||!pelvis||heldWound<=0||death||floored)return;
    const far=boneByRole("shoulder_"+mainHand);
    if(!far)return;
    // (In the trunk's own frame: a fighting stance is turned from the root.)
    const left=arm.hip.getWorldPosition(new THREE.Vector3()).sub(far.getWorldPosition(new THREE.Vector3())).setY(0).normalize().multiplyScalar(mirror);
    const w=smoothstep(heldWound),turn=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.atan2(-left.z,left.x));
    const at=chest.getWorldPosition(new THREE.Vector3()).lerp(pelvis.getWorldPosition(new THREE.Vector3()),c.down);
    // On this body's own front, however big it is (owner, 25 Dec: a set
    // distance ahead of the spine put it 9 cm into a heavy belly).
    const ahead=new THREE.Vector3(0,0,1).applyQuaternion(turn);
    at.add(new THREE.Vector3(c.side*mirror,0,0).applyQuaternion(turn));
    if(selfCollision)for(let k=0;k<12;k++){
      const lack=c.off-selfCollision.offTrunk(at);
      if(lack<.002)break;
      at.addScaledVector(ahead,Math.max(.006,lack));
    }
    solveLeg(arm,arm.ankle.getWorldPosition(new THREE.Vector3()).lerp(at,w));
    // The elbow hangs at its side, the palm lies on the body.
    const spot=(b:THREE.Bone)=>b.getWorldPosition(new THREE.Vector3()),q=new THREE.Quaternion();
    const s=spot(arm.hip),line=spot(arm.ankle).sub(s).normalize(),flat=(v:THREE.Vector3)=>v.addScaledVector(line,-v.dot(line)).normalize();
    const from=flat(spot(arm.knee).sub(s)),to=flat(new THREE.Vector3(c.elbow[0]*mirror,c.elbow[1],c.elbow[2]).applyQuaternion(turn));
    turnBone(arm.hip,q.setFromAxisAngle(line,w*Math.atan2(line.dot(from.clone().cross(to)),from.dot(to))));
    // (The forearm goes around the flank: the elbow is swung out until it does.)
    if(selfCollision)for(let k=0;k<8;k++){
      const elbow=spot(arm.knee),hand=spot(arm.ankle);
      let lack=0;
      for(const f of [.15,.4,.65,.85])lack=Math.max(lack,c.forearm-selfCollision.offTrunk(elbow.clone().lerp(hand,f)));
      if(lack<.003)break;
      const arc=Math.max(.05,elbow.clone().sub(s).cross(line).length());
      const out=flat(elbow.clone().sub(s)),side=out.clone().cross(ahead).dot(line);
      turnBone(arm.hip,q.setFromAxisAngle(line,(side>=0?1:-1)*w*Math.min(.25,lack*1.6/arc)));
    }
    const middle=fingerBone("finger_middle_0",own),index=fingerBone("finger_index_0",own),wrist=spot(arm.ankle);
    if(middle&&index){
      const frame=(f:THREE.Vector3,palm:THREE.Vector3)=>new THREE.Matrix4().makeBasis(f,palm,f.clone().cross(palm));
      const along=spot(middle).sub(wrist).normalize(),across=spot(index).sub(spot(middle));
      const palm=along.clone().cross(across.addScaledVector(along,-across.dot(along)).normalize()).multiplyScalar(mirror);
      const fingers=new THREE.Vector3(c.fingers[0]*mirror,c.fingers[1],c.fingers[2]).normalize().applyQuaternion(turn),onto=ahead.clone().negate();
      // (The fingers follow the body round.)
      if(selfCollision)for(let k=0;k<6;k++){
        const lack=Math.max(c.fingertips-selfCollision.offTrunk(wrist.clone().addScaledVector(fingers,c.hand)),
          1.6*(c.fingertips+.008-selfCollision.offTrunk(wrist.clone().addScaledVector(fingers,c.hand*.55))));
        if(lack<.003)break;
        fingers.addScaledVector(ahead,lack/c.hand).normalize();
      }
      onto.addScaledVector(fingers,-onto.dot(fingers)).normalize();
      q.setFromRotationMatrix(frame(fingers,onto).multiply(frame(along,palm).transpose()));
      turnBone(arm.ankle,new THREE.Quaternion().slerp(q,w));
      // (Its thumb lies along the body too, not folded into the palm.)
      for(const a of [fingerBone("finger_thumb_0",own),fingerBone("finger_thumb_1",own)]){
        const tip=arm.skin?.filter(p=>p.bone.name.includes("finger[thumb]")).map(p=>p.local.clone().applyMatrix4(p.bone.matrixWorld))
          .sort((x,y)=>y.distanceToSquared(wrist)-x.distanceToSquared(wrist))[0];
        if(!a||!tip)continue;
        const lies=tip.sub(spot(a)).normalize(),into=lies.dot(onto);
        if(into>-.1)turnBone(a,new THREE.Quaternion().slerp(q.setFromUnitVectors(lies,lies.clone().addScaledVector(onto,-into-.15).normalize()),w));
      }
      // Whatever of it still goes in lifts the hand that much.
      let deep=0;
      if(selfCollision)for(const p of arm.skin??[])deep=Math.max(deep,-selfCollision.offTrunk(p.local.clone().applyMatrix4(p.bone.matrixWorld)));
      if(deep>.004){
        const hand=arm.ankle.getWorldQuaternion(new THREE.Quaternion());
        solveLeg(arm,spot(arm.ankle).addScaledVector(ahead,w*Math.min(.06,deep)));
        turnBone(arm.ankle,hand.multiply(arm.ankle.getWorldQuaternion(new THREE.Quaternion()).invert()));
      }
    }
    pose!.syncSkin();
  };
  const guardArm=(shielded:boolean)=>{
    const side=sideOf(shielded?"left":"right"),off=otherSide(side);
    const shoulder=boneByRole("shoulder_"+side),wrist=boneByRole("wrist_"+side);
    if(!shoulder||!wrist)return;
    let support:{shoulder:THREE.Bone;wrist:THREE.Bone;elbow?:THREE.Bone}|undefined;
    if(!shielded&&meleeProp?.otherSocket&&meleeProp.twoHandShare>0){
      const shoulder=boneByRole("shoulder_"+off),wrist=boneByRole("wrist_"+off);
      if(!shoulder||!wrist)return;
      support={shoulder,wrist,elbow:boneByRole("elbow_"+off)};
    }
    return {shoulder,wrist,elbow:boneByRole("elbow_"+side),support};
  };
  /** The shield to where it covers the chest from the threat (COVER_CONFIG). */
  const coverFrame=(dt:number)=>{
    const arm=shield&&!death&&!floored&&shield.object.visible&&!dropped(shield)?guardArm(true):undefined;
    const on=coverOn&&!!arm&&(motion==="idle"||motion==="parry");
    coverWeight=Math.min(1,Math.max(0,coverWeight+(on?1:-1)*dt/COVER_CONFIG.seconds));
    const chest=boneByRole("chest");
    if(!arm||!shield||!chest||coverWeight<=0)return;
    const c=COVER_CONFIG,w=smoothstep(coverWeight),at=chest.getWorldPosition(new THREE.Vector3());
    const toward=braceFrom.clone().sub(root.position).setY(0).normalize();
    const goal=at.clone().addScaledVector(toward,c.ahead);goal.y-=c.drop;
    const middle=()=>{shield!.update();return new THREE.Vector3().setFromMatrixPosition(shield!.object.matrix);};
    for(let i=0;i<c.passes;i++)steerGuard(arm,middle(),goal,w);
    // Its face to the archer, by the wrist.
    const n=new THREE.Vector3().setFromMatrixColumn((shield.update(),shield.object.matrix),2).normalize();
    if(n.dot(toward)<0)n.negate();
    const turn=new THREE.Quaternion().setFromUnitVectors(n,toward),angle=2*Math.acos(Math.min(1,Math.abs(turn.w)));
    if(angle>1e-3){
      const q=new THREE.Quaternion().slerp(turn,w*Math.min(1,THREE.MathUtils.degToRad(c.turnDeg)/angle));
      const parent=arm.wrist.parent!.getWorldQuaternion(new THREE.Quaternion());
      arm.wrist.quaternion.premultiply(parent.clone().invert().multiply(q).multiply(parent)).normalize();
      arm.wrist.updateWorldMatrix(false,true);
    }
    shield.update();
  };
  // Rewind the measured material point toward contact, then turn it out
  // of the opposing line. Ease back into authored follow-through.
  /** An arm held off its pose by what its weapon met. Let go, it came back
   * in one frame (up to 0.9 m at the wrist, mid-swing; measured). `pose`:
   * the joint as posed this frame, if it was steered in it. */
  const heldOff=new Map<THREE.Object3D,HeldOff>();
  /** The arm is about to be turned off this frame's pose (settleContact). */
  const holdOff=(arm:NonNullable<ReturnType<typeof guardArm>>)=>{
    for(const joint of [arm.shoulder,arm.elbow,arm.wrist,arm.support?.shoulder,arm.support?.elbow,arm.support?.wrist]){
      if(!joint)continue;
      const h=heldOff.get(joint);
      if(!h)heldOff.set(joint,{pose:joint.quaternion.clone(),off:new THREE.Quaternion()});
      else h.pose??=joint.quaternion.clone();
    }
  };
  /** How far each arm joint's pose turned this frame (rad). */
  const armTurned=new Map<THREE.Object3D,{was:THREE.Quaternion;by:number}>();
  const ARM_ROLES=["shoulder","elbow","wrist"].flatMap(j=>[j+"_left",j+"_right"]);
  const noteArms=()=>{
    for(const role of ARM_ROLES){
      const joint=boneByRole(role);
      if(!joint)continue;
      const t=armTurned.get(joint);
      if(!t)armTurned.set(joint,{was:joint.quaternion.clone(),by:0});
      else{t.by=t.was.angleTo(joint.quaternion);t.was.copy(joint.quaternion);}
    }
  };
  const reboundFrame=()=>{
    if(!rebound)return;
    const r=rebound,p=[meleeProp,offhandProp,shield].find(p=>p?.object===r.object);
    if(death||!p||dropped(p)){rebound=undefined;return;}
    const arm=guardArm(p!==meleeProp);
    if(!arm)return;
    // update() writes a world matrix. placeProps converts it after the
    // self-collision pass, so the final grip follows any clearance fix.
    p.update();
    const at=r.local.clone().applyMatrix4(r.object.matrix);
    const weights=recoilPose(r.response,r.age);
    steerGuard(arm,at,recoilTarget(at,r.point,r.response,weights),1,weights);
  };
  const frame=(deltaSeconds:number,actionMs:number|undefined):void=>{
    if(!ready||!pose||!mixer||!model)return;
    for(const h of heldOff.values())h.pose=null;
    // 6d stage D: down and limp: the ragdoll poses the body; nothing else.
    if(limp){
      const floorY=root.getWorldPosition(new THREE.Vector3()).y;
      const {skin,ragdoll}=limp;
      ragdoll.step(deltaSeconds,groundUnder,role=>skinDepth(role,skin.get(role)));
      ragdoll.apply();
      stillFor=ragdoll.speed<EDGE_FALL.still.mps?stillFor+deltaSeconds:0;
      // (Killed by the fall: its hands open on the way.)
      if(death&&!death.opened)deathFrame(deltaSeconds);
      // The skin helpers and correctives (the forearm's, the shoulder's) with
      // the joints: left as they were at the hand-over, they tore the skin.
      pose.syncSkin();
      placeProps(deltaSeconds,floorY);
      return;
    }
    // The motion's clock. The combat's (actionMs) is taken as is on the
    // motion's first frame (its strikes are timed on it); after that the clip
    // follows its changes. Phase 1: a clock that jumps back (a new phase
    // re-based it: the hero's dodge restarted at the windup's end) keeps the
    // clip's own pace; one that jumps ahead (a hit-stop held the body while
    // the combat's clock ran on) is caught up at a faster rate, not in one
    // frame. `?poseLayersOff=clock` (or poseLayers=off): the old adoption.
    {
      const step=deltaSeconds*1000,c=POSE_LAYER_CONFIG;
      const given=actionMs!==undefined&&Number.isFinite(actionMs)?actionMs:undefined;
      if(given!==undefined&&(clockSync||!part("clock"))){
        if(part("catchup")&&!clockSync&&ownMs>0&&given-ownMs>step*1.5&&given-ownMs<c.catchUpMaxMs)
          ownMs=Math.min(given,ownMs+step*c.catchUpRate);
        else ownMs=given;
      }else{
        let d=given!==undefined&&lastActionMs!==undefined?given-lastActionMs:step;
        if(d<0)d=step;
        // The combat's own pace is followed as is (a slow frame, its delta
        // capped, must not leave the clip behind); only what ran on while
        // the body was held is owed, and caught up at the faster rate.
        if(d>c.catchUpMaxMs){ownMs+=d;clockDebt=0;}
        else if(bodyHeld&&part("catchup"))clockDebt+=d;
        else ownMs+=d;
        if(clockDebt>0){
          const take=Math.min(clockDebt,step*(c.catchUpRate-1)+(bodyHeld?step:0));
          ownMs+=take;clockDebt-=take;
        }
      }
      clockSync=false;lastActionMs=given;bodyHeld=false;
    }
    // R1: the gait and its cycle rate follow the root's real ground speed
    // (the movement controller or a clip moves the root), so planted feet
    // keep pace with the ground. A turn on the spot keeps the caller's.
    // The frame's time, not the clock mid-frame: the root moved by whole
    // frames, so its speed is per frame (labNow() runs on within a frame,
    // by however long the frame's work took: on an uneven phone frame the
    // speed, the gait rate and the procedural lean read it as jitter).
    const nowMs=labFrameTime();
    root.updateWorldMatrix(true,false);
    const rootAt=root.getWorldPosition(new THREE.Vector3());
    if(velocityAt!==undefined&&nowMs>velocityAt){
      const dt=(nowMs-velocityAt)/1000;
      const raw=rootAt.clone().sub(lastRoot).divideScalar(dt);raw.y=0;
      // Teleports (a reset, a rehome) are not travel.
      if(raw.length()>14)raw.set(0,0,0);
      velocity.lerp(raw,1-Math.exp(-dt/LAB_LEAN_SMOOTH_SECONDS));
      groundVelocity.lerp(raw,1-Math.exp(-dt/LAB_GAIT_SMOOTH_SECONDS));
    }
    velocityAt=nowMs;lastRoot.copy(rootAt);
    // The actor's own axes (its facing may be set by quaternion). The body
    // faces +Z with its left on +X, so its right is -X: the mixer's
    // positive lateral plays the "right" clips (measured: they travel -X).
    const ahead=new THREE.Vector3(0,0,1).applyQuaternion(root.quaternion);ahead.y=0;ahead.normalize();
    const right=new THREE.Vector3(-1,0,0).applyQuaternion(root.quaternion);right.y=0;right.normalize();
    const gait=labGait(groundVelocity.dot(ahead),groundVelocity.dot(right),hipHeight);
    gaitShown={speed:gait.speed,rate:gait.rate,authored:gait.authored};
    const turning=gait.speed>.12?0:intent.turn;
    if(options.legacyMotion){
      // Before R1: the caller's intent (5 m/s at magnitude 1), backward
      // capped at the jog, the clips' own cycle rate.
      const m=Math.hypot(intent.forward,intent.lateral),cap=intent.forward<0&&m>.65?.65/m:1;
      mixer.setIntent({...intent,forward:intent.forward*cap,lateral:intent.lateral*cap});
      mixer.setPlaybackRate(1);
    }else{
      mixer.setIntent({forward:gait.forward,lateral:gait.lateral,turn:turning,grounded:intent.grounded});
      mixer.setPlaybackRate(gait.rate);
    }
    let moving=mixer.advance(deltaSeconds);
    // Phase 1: did the walk start, stop or hand over to the sprint this
    // frame (blended below, only if the walking legs are shown).
    let locomotionJumped=false;
    // Standing still: the weapon idle; moving: the locomotion mixer.
    idleSeconds+=deltaSeconds;
    let speed=Math.min(1,Math.hypot(gait.forward,gait.lateral)*3.2+Math.abs(turning)*1.5);
    // C6.6 walking: the weapon's own directional locomotion, speed matched
    // and phase synced (LabLocomotion). Faster than its runs can show (a
    // closing sprint), the general sprint takes over.
    if(!options.legacyMotion&&clipsReady){updateLimp();if(locomotion?.key!==gaitKey())buildLocomotion();}
    // Phase 6: one reaction clip's lean measured a frame, in the background.
    if(clipsReady&&!options.legacyMotion){
      const next=HIT_MOTIONS.flatMap(m=>pool(family(),m)).flatMap(src=>src.clips.map(c=>c.id))
        .find(id=>!leanCache.has(id)&&loadedClips.has(id));
      if(next){const r=reactionLean(next);leanCache.set(next,r?{x:r.head[0]!,y:r.head[1]!,z:r.head[2]!}:null);}
    }
    locoSettling=false;
    walkStance=null;walkStride=null;
    if(!options.legacyMotion&&locomotion?.key===gaitKey()){
      const ground=Math.hypot(groundVelocity.dot(ahead),groundVelocity.dot(right));
      const legs=travelInTurnedHips(groundVelocity.dot(ahead),-groundVelocity.dot(right),stanceYaw);
      // Movement rework: a walk from standing starts where its feet match
      // the stance the body has (start phase matching, FootRootMotion).
      if(locomotion.blend.standing&&Math.hypot(legs.forward,legs.left)>=LOCOMOTION_STOP&&footLock&&part("startmatch"))
        matchStart(locomotion.blend,locomotion.clips,legs.forward,legs.left);
      const sample=locomotion.blend.step(deltaSeconds,legs.forward,legs.left);
      locoSettling=!!sample.settling;
      if(sample.amount>0){
        const pack=(clips:typeof sample.clips):readonly SampledJointV1[]=>{
          let packed:readonly SampledJointV1[]=[];let sum=0;
          for(const c of clips){
            const clip=loadedClips.get(c.id);
            if(!clip)continue;
            sum+=c.weight;
            const p=clipPose(clip,c.seconds);
            packed=packed.length?blendPoses(packed,p,c.weight/sum):p;
          }
          return packed;
        };
        let packed=pack(sample.clips);
        if(fadingGait){
          const k=(fadingGait.seconds+=deltaSeconds)/LAB_INJURED.gaitSeconds;
          if(k>=1)fadingGait=null;
          else{
            const old=fadingGait.blend.step(deltaSeconds,legs.forward,legs.left);
            fadingGait.blend.setPhase(locomotion.blend.cycle);
            const from=pack(old.clips);
            if(from.length)packed=blendPoses(from,packed,k*k*(3-2*k));
          }
        }
        const fast=locomotion.fastest*1.3;
        const sprint=Math.min(1,Math.max(0,(ground-fast)/.8));
        // Phase 1: the sprint taking over or handing back (two gait cycles
        // not in step) settles from the pose shown.
        if(part("locojump")&&Math.abs(sprint-sprintWeight)>POSE_LAYER_CONFIG.locomotionJump)locomotionJumped=true;
        sprintWeight=sprint;
        moving=sprint>0?blendPoses(packed,moving,sprint):packed;
        speed=sprint>0?Math.max(speed,sample.amount):sample.amount;
        showSway(sample.clips,sample.amount*(1-sprint));
        if(sprint<.5)walkStance=sample.stance??null;
        walkStride={stride:sample.stride??1,weight:sample.amount*(1-sprint)};
        gaitShown={speed:ground,rate:sample.rate,authored:sample.authored};
      }else{
        // Turning on the spot is standing: the feet are held and step round
        // as the hips turn away from them (STANDING_FOOT_LOCK). The general
        // turn clip, faded in by the turn's speed, switched that hold off,
        // and a fighter keeps turning to face the other: neither foot was
        // held on a third of the hero's standing frames (measured).
        speed=0;fadingGait=null;
      }
    }
    let idlePose=idleSource&&sampleSource(idleSource,idleSeconds);
    // Idle breaks: only while standing in the idle (any motion, a step or
    // the aim cancels one). The countdown runs while standing and waits
    // while moving (R2: fighters circle between actions, with pauses).
    const drawing=aiming&&domainWeapon==="bow";
    const standing=motion==="idle"&&speed<.05&&!drawing;
    if(!standing){
      if(idleBreak){idleBreak=undefined;nextBreakIn=breakRange(LAB_IDLE_BREAK_SECONDS.next);}
    }else if(idleBreak){
      idleBreak.seconds+=deltaSeconds;
      if(idleBreak.seconds>=(loadedClips.get(idleBreak.id)?.durationSeconds??0)){
        idleBreak=undefined;nextBreakIn=breakRange(LAB_IDLE_BREAK_SECONDS.next);
      }
    }else if((nextBreakIn-=deltaSeconds)<=0){
      const options=LAB_IDLE_BREAKS[family()].filter(id=>loadedClips.has(id));
      const fresh=options.length>1?options.filter(id=>id!==lastBreak):options;
      const id=fresh[Math.floor(breakRandom()*fresh.length)];
      if(id){idleBreak={id,seconds:0};lastBreak=id;idleBreaks++;}
      else nextBreakIn=breakRange(LAB_IDLE_BREAK_SECONDS.next);
    }
    if(idleBreak&&idlePose){
      const clip=loadedClips.get(idleBreak.id)!;
      const t=idleBreak.seconds,{blendIn,blendOut}=LAB_IDLE_BREAK_SECONDS;
      const smooth=(x:number)=>{const c=Math.min(1,Math.max(0,x));return c*c*(3-2*c);};
      const w=Math.min(smooth(t/blendIn),smooth((clip.durationSeconds-t)/blendOut));
      // (Its feet are the guard's own: a break stands its own way.)
      idlePose=options.legacyMotion?blendPoses(idlePose,clipPose(clip,t),w):maskedBlend(idlePose,clipPose(clip,t),upperMask,w);
    }
    // Phase 1: the walk starting or stopping (its weight jumping, or the
    // pose source changing under it) settles from the pose shown.
    if(part("locojump")&&Math.abs(speed-locomotionWeight)>POSE_LAYER_CONFIG.locomotionJump)locomotionJumped=true;
    locomotionWeight=speed;
    // Injured or spent, standing: the injured pack's idle under the guard's
    // own arms; the limp keeps them too.
    if(idlePose&&!options.legacyMotion){
      const lame=Math.max(condition.limp.left,condition.limp.right);
      const level=Math.max(condition.hurt,lame,condition.torso,condition.tired);
      const id=LAB_INJURED.idle[level===condition.tired?"tired":level===lame?condition.limp.left>condition.limp.right?"lameleft":"lameright":"hurt"];
      if(hurtIdle<.02)hurtIdleId=id;
      const want=hurtIdleId===id&&level>=LAB_INJURED.off&&motion==="idle"?LAB_INJURED.idleWeight*level:0;
      hurtIdle+=Math.max(-1,Math.min(1,(want-hurtIdle)*8))*Math.min(1,deltaSeconds/LAB_INJURED.idleSeconds);
      // An empty hand goes where the clip takes it (to the wound).
      const held=offhandProp||shieldGrip.length||family()==="bow"?armsMask:sideArm[mainHand];
      const guard=idlePose,clip=hurtIdleId?loadedClips.get(hurtIdleId):undefined;
      // A bow's arms hang as in the guard, not with the trunk folded over them.
      const bowArms=(p:SampledJointV1[])=>family()==="bow"?hangAs(p,guard,armChains):p;
      if(clip&&hurtIdle>.02)idlePose=bowArms(maskedBlend(guard,maskedBlend(clipPose(clip,idleSeconds%clip.durationSeconds),guard,held,1),upperMask,hurtIdle));
      limpArms=Math.min(1,Math.max(0,limpArms+(limping?1:-1)*deltaSeconds/LAB_INJURED.gaitSeconds));
      if(limpArms>0&&speed>0&&armsMask.size)moving=blendPoses(moving,bowArms(maskedBlend(moving,guard,held,1)),limpArms);
    }
    let resting=idlePose?blendPoses(idlePose,moving,speed):moving;
    // Phase 2: the guard lifts on the upper body while a blow is coming
    // (over the idle or the walk; an action shown takes over from it).
    {
      const c=BRACE_CONFIG,k=braceOn?c.inSeconds:c.outSeconds;
      braceWeight=Math.min(1,Math.max(0,braceWeight+(braceOn?1:-1)*deltaSeconds/Math.max(1e-3,k)));
      const guard=LAB_GUARD[family()],clip=guard&&loadedClips.get(guard.id);
      guardApplied=0;
      if(braceWeight>0&&clip&&motion==="idle"&&!drawing&&upperMask.size&&part("guard")){
        guardSeconds=(guardSeconds+deltaSeconds)%clip.durationSeconds;
        const at=guard.hold?holdSeconds(guard.id,clip):guardSeconds;
        guardApplied=smoothstep(braceWeight)*c.guardWeight;
        resting=maskedBlend(resting,clipPose(clip,at),upperMask,guardApplied);
      }
    }
    // Empty hands are held up to fight, or hang.
    {
      const clip=loadedClips.get(easy?EASE_CLIP:FISTS_CLIP),bare=!prop&&!carrying&&!picking&&!heldNow().length;
      bareShown=Math.min(1,Math.max(0,bareShown+(bare?1:-1)*deltaSeconds/.25));
      if(bareShown>0&&clip&&armsMask.size&&!heldNow().length)resting=maskedBlend(resting,clipPose(clip,easy?idleSeconds%clip.durationSeconds:0),armsMask,smoothstep(bareShown));
    }
    // Phase 1 layers. 1: locomotion (the resting pose above). 2: the action
    // (a combat clip or the bow's draw), on the whole body, or on the upper
    // body over the walking legs. 3: additive reactions. 4: procedural.
    let target:readonly SampledJointV1[]=resting;
    shown={clip:null,clipSeconds:0};
    let shownFeint=false;
    let actionPose:readonly SampledJointV1[]|null=null,maskable=false,walkingStrike=false,reactionWeight=0;
    /** Rising into the draw out of a roll: the bow follows the draw. */
    let risingDraw=false;
    /** 6d stage C: the aim walk carries the legs (LAB_AIM_WALK). */
    aimWalking=false;aimWalkSettling=false;
    // Aiming a bow: take an arrow, nock, draw, then hold the full draw.
    if(motion==="idle"&&!drawing)aimSeconds=0;
    const quiver=loadedClips.get(QUIVER_CLIP);
    if(motion==="idle"&&drawing&&quiver){
      const full=aimSeconds>=quiver.durationSeconds;
      aimHeld=full?aimHeld+deltaSeconds:0;
      aimSeconds=Math.min(quiver.durationSeconds,aimSeconds+deltaSeconds*aimRate);
      // Owner: an archer must keep its distance while it aims: stepping,
      // the legs walk (feet locked) and the upper body holds the draw.
      const hold=full?loadedClips.get(AIM_HOLD_CLIP):undefined;
      if(hold){
        // Owner (16 Dec): the release looked late after a long hold: the
        // overdraw clip pulls on past its start (37 deg at the shoulder by
        // 3.5 s from the quiver's full draw, which the release starts
        // from), so letting go first went back to that pose. The hold now
        // breathes back and forth within its first AIM_HOLD_SPAN.seconds
        // (10 deg at most), and never jumps at a loop.
        const span=Math.min(AIM_HOLD_SPAN.seconds,hold.durationSeconds),u=aimHeld%(2*span);
        const t=u<=span?u:2*span-u;
        actionPose=clipPose(hold,t);maskable=true;
        shown={clip:AIM_HOLD_CLIP,clipSeconds:t};
        // 6d stage C: walking with the draw held, the pack's aim walks on
        // the whole body (legs, side-on hips and the drawn bow together)
        // instead of the held aim layered over a walk; the bow keeps the
        // overdraw's nocked draw (both are baked drawn, nock at 0).
        if(family()==="bow"&&part("aimwalk"))buildAimWalk();
        if(aimWalk&&part("aimwalk")){
          const ground=Math.hypot(groundVelocity.dot(ahead),groundVelocity.dot(right));
          const top=aimWalk.fastest*LOCOMOTION_RATE.max;
          const share=1-Math.min(1,Math.max(0,(ground-top)/LAB_AIM_WALK.fadeMps));
          const walk=aimWalk.blend.step(deltaSeconds,ground>top+LAB_AIM_WALK.fadeMps?0:groundVelocity.dot(ahead),
            ground>top+LAB_AIM_WALK.fadeMps?0:-groundVelocity.dot(right));
          let packed:readonly SampledJointV1[]=[];let sum=0;
          for(const c of walk.clips){
            const clip=loadedClips.get(c.id);
            if(!clip)continue;
            sum+=c.weight;
            const p=clipPose(clip,c.seconds);
            packed=packed.length?blendPoses(packed,p,c.weight/sum):p;
          }
          const w=packed.length?walk.amount*share:0;
          if(w>0){
            showSway(walk.clips,w);
            if(w>=.5)walkStance=walk.stance??null;
            walkStride={stride:walk.stride??1,weight:w};
            actionPose=blendPoses(actionPose,packed,w);
            maskable=w<.5;
            aimWalking=w>=.5;
            aimWalkSettling=!!walk.settling;
          }
        }
      }else{
        actionPose=clipPose(quiver,aimSeconds);maskable=true;
        shown={clip:QUIVER_CLIP,clipSeconds:aimSeconds};
      }
    }else aimHeld=0;
    if(motion!=="idle"&&source.clips.length){
      const end=warp[warp.length-1]!.ms;
      if(ownMs>end+RETURN_TO_IDLE_MS&&motion!=="defeat"&&motion!=="victory"){
        // The clip is over: what waited for it, or the weapon idle (blended).
        const next=actions.finished(labNow());
        if(next)startMotion(next.motion,next.payload);
        else startMotion("idle",undefined);
      }else{
        const s=sampleWarp(warp,ownMs);
        const at=chainAt(source,s);
        const ref=source.clips[at.index]!;
        const clip=loadedClips.get(ref.id);
        // Before the clip starts (an attacker closing in) the body keeps
        // its locomotion; an unloaded clip shows locomotion too.
        if(clip&&!(warp[0]!.ms>0&&ownMs<warp[0]!.ms)){
          // Physics can extend or interrupt the approach. Keep the gait
          // for its actual duration, independent of the attack clock.
          actionPose=clipPose(clip,at.seconds);
          walkingStrike=walkDuringStrike(motion,ref.id,!!intent.stepping);
          maskable=walkingStrike||hitOnLegs||labMaskable(motion,family())&&!rootWarp;
          shown={clip:ref.id,clipSeconds:at.seconds};
          shownFeint=ref.untilSeconds!==undefined;
          // Rising out of an escape roll with the bow readied: the draw on
          // the upper body from the moment it is back on its feet, full by
          // the roll's end (the idle draw goes on from there).
          const rise=LAB_ESCAPE_ROLL_RISE_SECONDS[ref.id];
          if(motion==="dodge"&&kneelPlan?.clipId===ref.id&&rise!==undefined&&at.seconds>=rise){
            // 6c: a roll that ends kneeling holds its legs where the body is
            // back on its feet, low (LAB_ESCAPE_ROLL_RISE_SECONDS), until the shot.
            kneel={clipId:ref.id,seconds:rise,rising:false,since:labNow(),movingMs:0};kneelPlan=null;
          }
          // 6d stage C: from the roll's lowest point (LAB_ESCAPE_ROLL_DRAW_SECONDS),
          // full on the upper body by the rise.
          const drawFrom=rise===undefined?undefined:Math.min(rise,LAB_ESCAPE_ROLL_DRAW_SECONDS[ref.id]??rise);
          if(motion==="dodge"&&drawing&&quiver&&rise!==undefined&&drawFrom!==undefined&&at.seconds>drawFrom&&upperMask.size&&part("rise")){
            aimSeconds=Math.min(quiver.durationSeconds,aimSeconds+deltaSeconds*aimRate);
            risingDraw=true;
            const w=drawFrom<rise?smoothstep((at.seconds-drawFrom)/(rise-drawFrom)):
              smoothstep((at.seconds-rise)/Math.max(1e-3,clip.durationSeconds-rise));
            actionPose=maskedBlend(actionPose,clipPose(quiver,aimSeconds),upperMask,w);
          }
        }
      }
    }
    options.profile?.("layers");
    // Physics stage 2: an unarmed reaction keeps the fighter's own guard arms.
    if(actionPose&&shown.clip&&LAB_KEEP_ARMS.has(shown.clip)&&armsMask.size)actionPose=maskedBlend(actionPose,resting,armsMask,1);
    if(broken&&actionPose){
      const clip=loadedClips.get(broken.clip)!;
      const pose=breakOff(broken,deltaSeconds,t=>clipPose(clip,Math.min(clip.durationSeconds,t)),actionPose,legIds,upperMask);
      if(pose)actionPose=pose as readonly SampledJointV1[];else broken=null;
    }
    // The mask comes in with the ground speed.
    {
      const m=POSE_LAYER_CONFIG.mask;
      const want=actionPose&&(maskable&&part("mask")||!part("mask")&&aimingClip(shown.clip))&&upperMask.size?hitOnLegs?1:Math.min(1,speed*m.speedGain):0;
      // A jump in the mask is blended like any change of pose (the legs
      // within POSE_LAYER_CONFIG.inertia.legs): eased over 0.2 s instead,
      // the legs glided as the archer stopped (aim slide 0.3% -> 9.5%).
      const next=layersOn?want:aimingClip(shown.clip)&&speed>.05?want:0;
      if(layersOn&&Math.abs(next-maskWeight)>POSE_LAYER_CONFIG.locomotionJump)inertia.transition(POSE_LAYER_CONFIG.inertia.locomotion);
      maskWeight=next;
      if(maskWeight<1e-3)maskWeight=0;
    }
    if(actionPose)target=maskWeight>0?blendPoses(actionPose,maskedBlend(resting,actionPose,
      layersOn?upperMask:new Map([...upperBody].map(id=>[id,1])),1),maskWeight):actionPose;
    // The bow draw and mobile swings retain their hip turn (in the
    // spine): the arrow points where the draw aims, not ~90 deg off.
    {
      // The legs this frame walked in hips turned by last frame's stance.
      const legsYaw=stanceYaw;
      const hipsId=procJoints.hips?.id,rest=hipsId?restRotations.get(hipsId):undefined;
      const own=hipsId?actionPose?.find(j=>j.jointId===hipsId)?.rotation:undefined;
      stanceYaw=POSE_LAYER_CONFIG.aimStanceLegs&&actionPose&&maskWeight>0&&aimingClip(shown.clip)&&
        hipsId&&rest&&own&&part("stance")?hipYaw(own,rest)*maskWeight:0;
      if(legsYaw&&hipsId)target=turnHips(target,hipsId,legsYaw);
    }
    if(actionPose&&maskWeight>0&&(walkingStrike||aimingClip(shown.clip))&&procJoints.hips&&procJoints.spine&&part("stance"))
      target=POSE_LAYER_CONFIG.hipTurnChain&&spineChain.length>1?carryHipTurnChain(target,actionPose,procJoints.hips.id,spineChain,maskWeight):
        carryHipTurn(target,actionPose,procJoints.hips.id,procJoints.spine.id,maskWeight);
    // Blend an authored directional lean without importing its root,
    // footwork or grip. The weapon solver owns the arms after animation.
    if(rebound){
      rebound.age+=deltaSeconds;
      if(death||rebound.age>=rebound.response.duration)rebound=undefined;
      else if(layersOn&&rebound.source&&!flinch){
        const src=rebound.source,clip=loadedClips.get(src.clips[0]!.id);
        if(clip){
          const start=src.startSeconds??0;
          const t=Math.min(clip.durationSeconds,start+rebound.age*(src.rate??1));
          reactionWeight=recoilPose(rebound.response,rebound.age).torso;
          target=additive(target,clipPose(clip,t),clipPose(clip,start),reactionWeight,recoilMask);
        }
      }
    }
    // A light hit while standing or stepping: a flinch added on the upper
    // body over whatever plays (eased in fast, out slower).
    if(flinch){
      const clip=loadedClips.get(flinch.source.clips[0]!.id);
      flinch.seconds+=deltaSeconds*(flinch.source.rate??1);
      const length=Math.min(.75,clip?.durationSeconds??0);
      if(!clip||flinch.seconds>=length)flinch=null;
      else{
        const t=flinch.seconds,w=Math.max(0,Math.min(1,t/.06,(length-t)/.25));
        if(layersOn)target=additive(target,clipPose(clip,t),clipPose(clip,flinch.source.startSeconds??0),w,upperMask);
        else{
          const hit=new Map(clipPose(clip,t).map(j=>[j.jointId,j]));
          target=blendPoses(target,target.map(j=>upperBody.has(j.jointId)?hit.get(j.jointId)??j:j),w);
        }
        reactionWeight=w;
      }
    }
    if(!options.legacyMotion)target=carryFrame(deltaSeconds,target);
    // The walk's jump is blended only when the legs show it (a clip's own
    // lunge changes the ground speed too: a blend restarted mid-strike
    // moved the blade at its impact).
    if(locomotionJumped&&(!actionPose||maskWeight>.05))inertia.transition(POSE_LAYER_CONFIG.inertia.locomotion);
    // A change of clip shown (a strike starting after the run-in, the next
    // clip of a chain) settles from the pose shown too.
    if(shown.clip===shownPace.clip&&deltaSeconds>1e-4)shownPace.rate=THREE.MathUtils.clamp((shown.clipSeconds-shownPace.seconds)/deltaSeconds,0,3);
    shownPace.clip=shown.clip;shownPace.seconds=shown.clipSeconds;
    if(shown.clip!==lastShownClip){
      if(layersOn&&(lastShownClip!==null||shown.clip!==null)){
        const mirrored=(id:string|null)=>id!==null&&LAB_CLIPS[id]?.mirrorOf!==undefined;
        inertia.transition(floored?ON_GROUND.riseBlendSeconds:player?POSE_LAYER_CONFIG.inertia.player:POSE_LAYER_CONFIG.inertia.default,
          mirrored(shown.clip)!==mirrored(lastShownClip)?POSE_LAYER_CONFIG.inertia.legsSwitch:undefined);
      }
      lastShownClip=shown.clip;
    }
    // 6c: kneeling: the legs (and hips) from the roll held low, the upper
    // body from whatever plays (the draw, the shot). It rises after the
    // shot's release (KNEEL_EXIT), or at once if it must move or is struck.
    let kneelOffset:readonly [number,number,number]|null=null;
    if(kneel){
      const roll=loadedClips.get(kneel.clipId);
      // (Moving for a while: the roll's own travel tails off over its last frames.)
      kneel.movingMs=motion!=="dodge"&&Math.hypot(gait.forward,gait.lateral)*3.2>KNEEL_EXIT.moveGait?kneel.movingMs+deltaSeconds*1000:0;
      const loosed=releaseAt(shown.clip);
      const shot=loosed!==null&&shown.clipSeconds>=loosed+KNEEL_EXIT.afterReleaseSeconds;
      const broken=!["dodge","idle","attack","intercept"].includes(motion)||motion==="dodge"&&shown.clip!==kneel.clipId||
        // (Ground covered only: turning to face the threat is done kneeling.)
        kneel.movingMs>KNEEL_EXIT.moveHeldMs||labNow()-kneel.since>KNEEL_EXIT.maxHoldMs;
      if(!kneel.rising&&(shot||broken)){
        kneel.rising=true;
        kneelExit=shot?"after the shot":!["dodge","idle","attack","intercept"].includes(motion)?motion:
          motion==="dodge"&&shown.clip!==kneel.clipId?"another dodge":labNow()-kneel.since>KNEEL_EXIT.maxHoldMs?"no shot came":"it moves";
      }
      if(kneel.rising)kneel.seconds+=deltaSeconds*KNEEL_EXIT.riseRate;
      if(!roll||kneel.seconds>=roll.durationSeconds){kneel=null;inertia.transition(POSE_LAYER_CONFIG.inertia.default);}
      else if(upperMask.size){
        target=maskedBlend(clipPose(roll,kneel.seconds),target,upperMask,1);
        if(hasStudioTrajectory(roll))kneelOffset=studioTrajectoryOffset(roll,kneel.seconds,hipHeight).offset;
      }
    }
    // 6c close-out: a lowered stance (knees bent) ahead of repeated low
    // swings: the crouched guard in the legs and hips, while standing ready.
    lowStanceShown+=((motion==="idle"&&!kneel?lowStanceAsked:0)-lowStanceShown)*Math.min(1,deltaSeconds/LAB_LOW_STANCE.settleSeconds);
    let lowOffset:readonly [number,number,number]|null=null;
    const crouch=lowStanceShown>.01&&lowerMask.size?loadedClips.get(LAB_LOW_STANCE.clips[family()]):undefined;
    if(crouch){
      const w=lowStanceShown*LAB_LOW_STANCE.maxWeight,t=(labNow()/1000)%crouch.durationSeconds;
      target=maskedBlend(target,clipPose(crouch,t),lowerMask,w);
      if(hasStudioTrajectory(crouch)){const o=studioTrajectoryOffset(crouch,t,hipHeight).offset;lowOffset=[o[0]*w,o[1]*w,0];}
    }
    layers={locomotion:actionPose?maskWeight:locomotionWeight,action:actionPose?1:guardApplied,reaction:reactionWeight,procedural:0};
    // R3: the clip's hip path. Forward travel of an attack moves the actor
    // (warped to its contact distance, capped short of the target); the
    // hip's rise, fall and sway move the drawn body (as in the Studio).
    const offsetTarget=new THREE.Vector3();
    const shownClip=shown.clip?loadedClips.get(shown.clip):undefined;
    if(shownClip&&!options.legacyMotion){
      if(hasStudioTrajectory(shownClip))
        offsetTarget.set(...studioTrajectoryOffset(shownClip,shown.clipSeconds,hipHeight).offset);
      // (A feint's broken-off swing carries the body nowhere: the planned
      // strike's travel is all the attack's.)
      if(rootWarp&&motion!=="idle"&&!shownFeint){
        const k=travelScale(shownClip,hipHeight);
        const z=Math.min(rootWarp.cap,clipForward(shownClip,shown.clipSeconds)*k*rootWarp.scale);
        // The body's left is local +X: in world, the opposite of `right`.
        const x=rootWarp.lateral?clipLateral(shownClip,shown.clipSeconds)*k*rootWarp.scale:0;
        if(rootTrack.clip===shown.clip){
          root.position.addScaledVector(ahead,z-rootTrack.z).addScaledVector(right,-(x-rootTrack.x));
          rootTrack.travel+=Math.hypot(z-rootTrack.z,x-rootTrack.x);
        }
        rootTrack.clip=shown.clip;rootTrack.z=z;rootTrack.x=x;
        // Travel committed to the actor is not shown again as an offset.
        if(rootWarp.lateral)offsetTarget.x=0;
      }
      if(dodgeCarried&&motion==="dodge"||floored)offsetTarget.x=0;
      // The hips are the legs' own under an upper-body reaction.
      if(hitOnLegs)offsetTarget.set(0,0,0);
    }else rootTrack.clip=null;
    if(kneelOffset)offsetTarget.set(...kneelOffset);
    else if(lowOffset)offsetTarget.add(new THREE.Vector3(...lowOffset));
    bodyOffset.lerp(offsetTarget,1-Math.exp(-deltaSeconds/.06));
    if(bodyOffset.lengthSq()<1e-8)bodyOffset.set(0,0,0);
    model.human.spike.character.root.position.copy(bodyOffset);
    model.human.spike.character.root.quaternion.identity();
    // F batch: the walk's hip sway, while the locomotion has the legs (the
    // same frames the foot lock holds travelling feet).
    {
      const legsWalk=sway.live&&(shown.clip===null||aimWalking||maskWeight>0)&&!kneelOffset;
      const step=deltaSeconds/LOCOMOTION_SWAY.easeSeconds;
      sway.weight=Math.max(0,Math.min(1,sway.weight+(legsWalk?step:-step)));
      if(sway.weight>0)model.human.spike.character.root.position.add(new THREE.Vector3(sway.left*sway.weight,0,sway.forward*sway.weight));
      sway.live=false;
    }
    target=inertia.step(target,deltaSeconds);
    lastPose=target;
    if(labReview()){
      const by=new Map(target.map(j=>[j.jointId,j.rotation]));const m=new Map<string,Quat>();
      for(const {id,joint} of popJointIds){const q=by.get(joint)??restRotations.get(joint);if(q)m.set(id,[q[0],q[1],q[2],q[3]]);}
      blendPopProbe.sample(m,deltaSeconds,"blend",labNow());
    }
    // The aim solve's turn, on the spine above the hips (the legs keep the
    // stance the clip or the roll left).
    if((aimTwist||aimPitch)&&procJoints.hips&&spineChain.length)target=turnChain(target,procJoints.hips.id,spineChain,aimTurn());
    // Layer 4: lean, look-at, recoil kick and breathing.
    if(part("procedural"))target=proceduralLayer(target,deltaSeconds,ahead,right);
    const graph=model.human.spike.graph;
    const withGrip=(samples:readonly SampledJointV1[],grip:readonly SampledJointV1[])=>
      grip.length?studio!.withHeldGrip(graph,samples,grip,grip.map(g=>g.jointId)):samples;
    let held:readonly SampledJointV1[]=target;
    if(meleeProp&&!dropped(meleeProp))held=withGrip(held,meleeProp.mainFingers);
    if(offhandProp&&!dropped(offhandProp))held=withGrip(held,offhandProp.mainFingers);
    held=withGrip(held,shieldGrip);
    options.profile?.("skeleton");
    pose.applyAnimationSamples(held);
    options.profile?.("ground");
    // Grounding: the lower sole on the floor, unless the clip carries its own
    // hip path (a jump, a roll, a fall).
    if(grounding&&!options.legacyMotion){
      // applyAnimationSamples has already refreshed the character subtree.
      const character=model.human.spike.character.root;
      // Ground IK batch: clips with their own hip path are grounded too, to
      // the lift they show themselves (clipLift): their recorded hip height
      // floated the body 5-12 cm in strikes, hits, dodges and the aim.
      // Without GROUND_LIFT they keep their hip path, as before.
      const free=!GROUND_LIFT.enabled&&!!shownClip&&hasStudioTrajectory(shownClip);
      // A layered strike walks just like an aimed shot. Its stance,
      // pelvis, sole lift and ankle preservation must use the same legs.
      const gaitLegs=aimWalking||(walkingStrike||hitOnLegs)&&maskWeight>0;
      const liftClip=kneel?.clipId??(shownClip&&!gaitLegs?shown.clip:null);
      liftSource=liftClip?{kind:"clip",clip:liftClip,seconds:kneel?kneel.seconds:shown.clipSeconds,share:kneel?1:1-maskWeight}:
        gaitLegs||walkStance||speed>.05?{kind:"walk"}:{kind:"stand"};
      // Walking: the planted foot (the clips' stance) rests on the floor.
      const st=walkStance&&LOCOMOTION_GROUNDING.plantedFoot?walkStance:null;
      groundFoot=st&&(st.left>=.5)!==(st.right>=.5)?(st.left>=.5?"left":"right"):null;
      const support=liftSource.kind==="stand"?{left:1,right:1}:
        liftSource.kind==="walk"&&gaitShown.speed<3.2?walkStance:null;
      footLock?.settleSoles(deltaSeconds,support);
      const rootY=root.getWorldPosition(new THREE.Vector3()).y;
      // The pelvis: down so the foot that hangs most reaches its target
      // (walking: the planted foot), GroundIK.
      const feetNow=GROUND_IK.enabled?footState(liftSource,rootY,deltaSeconds,true):null;
      // (A clip may take the body down to the ground: a roll.)
      const y=feetNow&&!free?grounding.solveError(deltaSeconds,bodyOffset.y,feetNow.pelvis,
        Math.max(feetNow.lift.left,feetNow.lift.right,feetNow.bodyLift),liftSource.kind==="clip"?hipHeight:undefined):
        grounding.solve(deltaSeconds,rootY,bodyOffset.y,free);
      if(!free){
        bodyOffset.y=y;
        if(character.position.y!==y){character.position.y=y;character.updateWorldMatrix(false,true);}
      }
    }
    if(laidDown()&&!options.legacyMotion)layOnGround();
    options.profile?.("weaponIK");
    // A bow in hand: the Studio's bow presentation (live string and arrow,
    // the quiver), on the clip shown.
    const showBow=(again=false)=>kit.labBow!.update(risingDraw?QUIVER_CLIP:shown.clip,risingDraw?aimSeconds:shown.clipSeconds,root.getWorldPosition(new THREE.Vector3()).y,deltaSeconds,again);
    if(kit.labBow&&domainWeapon==="bow"&&kit.bow&&prop===kit.bow&&!dropped(kit.bow))showBow();
    // Physics stage 2 (aim solve, owner's report 15 Dec: the archer aimed
    // the wrong way after a hit or a roll, its hips left 12-30 deg off the
    // draw by the kneel and the low stance): with an arrow on the string,
    // the spine turns until the arrow points where it is wanted (aimArrow),
    // at a body's rate; off the string it eases back. What it cannot reach
    // in time it does not: the arrow flies the way it points.
    {
      const line=domainWeapon==="bow"?kit.labBow?.arrowLine:null,c=AIM_SOLVE,rad=THREE.MathUtils.degToRad;
      if(c.enabled&&line&&(aimAt||lookTarget)&&spineChain.length){
        const inverse=root.getWorldQuaternion(new THREE.Quaternion()).invert();
        const want=aimAt?aimAt.clone():lookTarget!.clone().sub(line.nock).setY(0);
        const points=line.rest.clone().sub(line.nock);
        if(points.lengthSq()>1e-8&&want.x*want.x+want.z*want.z>1e-4){
          want.normalize().applyQuaternion(inverse);points.normalize().applyQuaternion(inverse);
          const d=Math.atan2(want.x,want.z)-Math.atan2(points.x,points.z),yaw=Math.atan2(Math.sin(d),Math.cos(d));
          const pitch=Math.asin(want.y)-Math.asin(THREE.MathUtils.clamp(points.y,-1,1));
          // The turn that puts the arrow on its aim now (a spine turn turns
          // the arrow by as much), taken in as the draw comes to full (no
          // twist while the arrow is still being nocked).
          const share=kit.labBow?.drawShare??1;
          const hurt=Math.max(condition.torso,condition.arm.left,condition.arm.right);
          if(labNow()<shakenUntil||aimErrorDeg===null)steady=false;
          else if(aimErrorDeg<c.steady.deg)steady=true;
          const step=rad(c.maxDegPerSecond)*deltaSeconds*(labNow()<shakenUntil?c.shaken.share:steady?c.steady.gain:1)*(1-(1-c.hurtShare)*hurt);
          const toward=(now:number,to:number,max:number)=>now+THREE.MathUtils.clamp(THREE.MathUtils.clamp(to*share,-rad(max),rad(max))-now,-step,step);
          const before=aimTurn().invert();
          aimAxis.set(-want.z,0,want.x).normalize();
          aimTwist=toward(aimTwist,aimTwist+yaw,c.maxDeg);
          aimPitch=toward(aimPitch,aimPitch+pitch,c.maxPitchDeg);
          // On this pose, not the next: a frame behind, a moving draw arm
          // left the arrow 1-5 deg off its aim.
          const change=new THREE.Quaternion().slerp(aimTurn().multiply(before),1/spineChain.length);
          const facing=inverse.clone().invert(),turn=facing.clone().multiply(change).multiply(inverse);
          for(const id of spineChain){
            const bone=spineBones.get(id);
            if(!bone?.parent)continue;
            const parent=bone.parent.getWorldQuaternion(new THREE.Quaternion());
            bone.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent)).normalize();
            bone.updateWorldMatrix(false,true);
          }
          showBow(true);
          const now=kit.labBow!.arrowLine;
          if(now)aimErrorDeg=THREE.MathUtils.radToDeg(now.rest.clone().sub(now.nock).applyQuaternion(inverse).angleTo(want));
        }
        const now=kit.labBow?.arrowLine;
        if(now)drawn={nock:now.nock.clone(),rest:now.rest.clone(),at:labNow()};
      }else{
        if(!drawn||labNow()-drawn.at>c.lineMs)aimErrorDeg=null;
        const ease=Math.exp(-deltaSeconds*c.releaseGainPerSecond);
        aimTwist*=ease;aimPitch*=ease;
        if(Math.abs(aimTwist)<1e-4)aimTwist=0;
        if(Math.abs(aimPitch)<1e-4)aimPitch=0;
      }
    }
    // A two-handed weapon: the other fist onto the handle where it reaches.
    if(meleeProp&&!dropped(meleeProp)){
      meleeProp.update();
      // Phase 1: the grip's correction eases when the solve snaps (it
      // gives up past its turn limit, or finds another answer).
      const ankles=footLock&&liftSource.kind!=="clip"?footLock.anklePose():null;
      // (Knocked down, the second hand lets go: it breaks the fall.)
      const raw=floored||carrying||picking?undefined:meleeProp.solve(held);
      if(!layersOn){if(raw)pose.applyAnimationSamples(raw);}
      else if(!part("grip")){if(raw)pose.applyAnimationSamples(raw);}
      else if(raw||gripLimiter.active)pose.applyAnimationSamples(gripLimiter.step(held,raw,deltaSeconds));
      if(ankles)footLock?.restoreAnkles(ankles);
    }
    options.profile?.("feetIK");
    stoopFrame();
    // R1: planted feet stay put while the locomotion carries the body. Last
    // of the pose steps: the two-hand grip above re-applies the whole pose,
    // and ran after the lock, undoing it (two-hand walks slid on ~90% of
    // their planted frames).
    if(footLock&&!options.legacyMotion){
      // The leg contacts refresh their own ancestor chains.
      // The legs walk under no clip, or under an upper-body action. (Held
      // through a blend as well, the lock's release slid the foot back:
      // measured worse, 8.3% vs 5.8% visible idle slide.)
      // 6d stage C: standing with no clip of its own on the legs (the idle,
      // the guard, the standing draw), planted feet are held as well.
      const standingFeet=(motion==="idle"||hitOnLegs)&&!kneel&&speed<.05&&(shown.clip===null||hitOnLegs||aimingClip(shown.clip))&&part("standlock");
      // F batch: while a walk shows, the lock follows its clips' stance,
      // at any speed (below 0.15 m/s the walk still played, unheld).
      const legsFree=shown.clip===null||aimWalking||(layersOn?maskWeight>0:aimingClip(shown.clip)&&motion==="idle");
      // Ground IK batch: a clip's own legs are held by its contacts too (a
      // foot it has planted stays where it landed; its own steps let go):
      // the usual foot locking. The mocap clips' planted feet drift 2-14 cm
      // per stance, which showed once the feet were on the floor.
      // (Not of a body going down: held as it fell away, a foot let go flew
      // to its clip's place in one frame, up to 45 cm.)
      const clipFeet=!legsFree&&GROUND_IK.clipFootLock&&!laidDown()&&liftSource.kind==="clip"&&liftSource.share>=.5&&part("cliplock")?
        clipLift(liftSource.clip,liftSource.seconds):null;
      // (The clip's word is taken once the foot shown is down as well: blending
      // in from a kick or a roll it was held 0.6 m up, then dropped.)
      const lowNow=clipFeet?footLock.lowPoints:null,bodyY=root.getWorldPosition(new THREE.Vector3()).y;
      const clipDown=(s:Side)=>clipFeet![s]<GROUND_IK.plantedBelow&&lowNow![s].y-bodyY<GROUND_IK.shownBelow?1:0;
      const clipStance=clipFeet?{left:clipDown("left"),right:clipDown("right")}:null;
      const stance=legsFree&&part("stance")?walkStance:clipStance;
      const travelling=legsFree&&(gait.speed>.15||locoSettling||aimWalkSettling||!!stance)||!!clipStance;
      footLockOn=travelling?1:standingFeet?2:0;
      // Movement rework: the walk's stride, warped to the body's speed
      // (LOCOMOTION_STRIDE), before the lock holds what it shows.
      if(groundVelocity.lengthSq()>.0025)travelDir.copy(groundVelocity).setY(0).normalize();
      if(legsFree&&walkStride&&part("stride"))footLock.warpStride(travelDir,walkStride.stride,walkStride.weight);
      if(labReview()){kneeStages.pre=popBones.filter(b=>b.id.startsWith("knee")).map(b=>+(2*Math.acos(Math.min(1,Math.abs(b.bone.quaternion.w)))).toFixed(4));sampleBones(prelockPopProbe,deltaSeconds);}
      footLock.apply(deltaSeconds,travelling,standingFeet&&!aimWalking,stance??undefined,legsFree&&(locoSettling||aimWalkSettling));
      if(labReview()){kneeStages.lock=popBones.filter(b=>b.id.startsWith("knee")).map(b=>+(2*Math.acos(Math.min(1,Math.abs(b.bone.quaternion.w)))).toFixed(4));const st=footLock.stepping;sampleBones(lockPopProbe,deltaSeconds,`${footLockOn}|${clipStance?"clip":stance?"walk":"-"}|${st.left||st.right?"step":""}|${motion}`);}
    }
    // Ground IK batch: each foot onto the ground under it plus its lift
    // (GroundIK), a planted foot turned to the slope. The last leg step: it
    // also takes up the pelvis's easing, so no foot floats in a change.
    let floors:{left:number;right:number}|null=null;
    if(footLock&&grounding&&GROUND_IK.enabled&&!options.legacyMotion&&!laidDown()&&part("groundik")){
      const rootY=root.getWorldPosition(new THREE.Vector3()).y;
      const f=footState(liftSource,rootY,deltaSeconds,false);
      if(f){
        // Where each foot goes: a clip's foot to the ground plus its own
        // lift. Walking or standing, a planted foot onto the ground; a
        // swinging (or stepping) foot is only kept out of the floor and
        // carried over the ground's rise under it, never pulled down
        // (pulled down, the swing skimmed the floor: walking slide 0.1 ->
        // 0.7 m/s measured).
        const ground=(s:Side)=>f.low[s].y-f.gap[s];
        floors={left:ground("left"),right:ground("right")};
        const st=footLock.stepping,pv=footLock.pivots,air=footLock.clearance;
        // Planted is what the foot lock holds (a foot the walk calls down
        // but the lock has let go of is being carried: pinned, it glided at
        // 1-3 m/s on walk starts, measured).
        const planted=(s:Side)=>!st[s]&&(liftSource.kind!=="walk"||pv[s]!==null);
        const ref=(["left","right"] as const).find(s=>planted(s));
        // Between steps nothing is held (a run, a foot let go): the foot the
        // body rests on is then the one the other's ground is taken from.
        // (It was none: that foot stayed level with the body on a slope.)
        const from:Side=ref??groundFoot??(f.raw.left<=f.raw.right?"left":"right");
        const slopeRise=(s:Side)=>groundRel(f.low[s],rootY)-groundRel(f.low[from],rootY);
        const rise=(s:Side):number=>!ref||planted(s)?slopeRise(s):swingRise(slopeRise(s),target(ref),f.low[ref].y);
        const target=(s:Side):number=>soleTarget(liftSource.kind,ground(s),f.low[s].y,f.lift[s],rise(s),planted(s),st[s],air[s]);
        const slope=groundQuery?{
          left:!st.left&&f.lift.left<GROUND_IK.plantedBelow?slopeTurn(groundNormal(groundQuery,f.low.left.x,f.low.left.z),footLock.footForward("left")):null,
          right:!st.right&&f.lift.right<GROUND_IK.plantedBelow?slopeTurn(groundNormal(groundQuery,f.low.right.x,f.low.right.z),footLock.footForward("right")):null}:undefined;
        // (Its knees bend further for a weapon on the ground.)
        footLock.placeFeet({left:target("left"),right:target("right")},1,slope,picking?{...GROUND_IK,maxUp:.6}:GROUND_IK);
      }
    }
    if((floored||sliding())&&shownClip&&shown.clip&&!options.legacyMotion){
      const lift=clipLift(shown.clip,shown.clipSeconds);
      // (After the grip and the limb solvers, which move it.)
      restOnGround(lift.body);leanOnGround(lift);
    }
    // Owner (19 Dec, legs flapping): the leg solvers' jumps settle like a
    // transition (SOLVER_SMOOTHING), hips to toes, parents first.
    if(labReview())kneeStages.ik=popBones.filter(b=>b.id.startsWith("knee")).map(b=>+(2*Math.acos(Math.min(1,Math.abs(b.bone.quaternion.w)))).toFixed(4));
    if(SOLVER_SMOOTHING.enabled&&footLock&&!options.legacyMotion&&!laidDown()&&part("solversmooth")){
      const held=footLock.held;
      for(const {id,bone} of legBones)solverSmoother.step(id,bone.quaternion,deltaSeconds,smoothing,held[id.endsWith("_left")?"left":"right"]);
      for(const leg of legRoots)leg.updateWorldMatrix(true,true);
      // Settling a jump can carry a toe through the floor (up to 8 cm at a
      // sprint's take-off, measured): it stays on top.
      // A step or a swing keeps its height too (settled out of it, a
      // stepping foot skimmed the floor at 5 m/s, measured).
      if(floors){const air=footLock.clearance;footLock.keepAbove({left:floors.left+air.left,right:floors.right+air.right});}
      if(floors&&part("floorgrip"))footLock.gripFloor(floors,deltaSeconds);
    }
    if(floored&&footLock&&groundQuery&&!death&&!options.legacyMotion&&part("floorgrip")){
      // Stumbling back before it goes down (and rising after), it is on its feet.
      const f=footLock.lowPoints,hips=boneByRole("pelvis")!.getWorldPosition(new THREE.Vector3());
      const up=hips.y-groundQuery.height(hips.x,hips.z);
      footLock.gripFloor({left:groundQuery.height(f.left.x,f.left.z),right:groundQuery.height(f.right.x,f.right.z)},deltaSeconds,
        THREE.MathUtils.smoothstep(up,.45*hipHeight,.8*hipHeight));
    }
    footLock?.markSoles();
    // 6d stage D: the grip opens, then the body goes limp on the ground.
    if(death&&motion==="defeat")deathFrame(deltaSeconds);
    else if(floored&&overEdge())goLimp(true);
    else if(HIT_MOTIONS.includes(motion))recordPast(deltaSeconds);
    coverFrame(deltaSeconds);
    holdWoundFrame(deltaSeconds,speed);
    reboundFrame();
    options.profile?.("selfCollision");
    if(selfCollision&&!options.legacyMotion){
      // (Knocked down, the ground has the say in where a held weapon points,
      // keepOut: put clear of the body after it, it went 16 cm into the floor.)
      if(!death&&!floored&&meleeProp&&!dropped(meleeProp)){
        selfCollision.playback(deltaSeconds,meleeProp,offhandProp);
      }else{
        // Archery and dropped weapons own their own constraints.
        selfCollision.bind();selfCollision.forget();
        if(selfCollision.inspect)selfCollision.sample();
      }
    }
    options.profile?.("props");
    leadHands();
    placeProps(deltaSeconds,root.getWorldPosition(new THREE.Vector3()).y);
    noteArms();
    options.profile?.("pose");
    // Phase 1: pose pops, on the rotations drawn (after every solver).
    // Review only: per bone per frame, nothing in play reads it.
    const review=labReview();
    if(review){
      const joints=new Map<string,Quat>();
      for(const {id,bone} of popBones){const q=bone.quaternion;joints.set(id,[q.x,q.y,q.z,q.w]);}
      const popLabel=(motion!=="idle"?motion:aimingClip(shown.clip)?"aim":speed>.05?"locomotion":"idle")+
        "|"+(shown.clip??"-")+(maskWeight>.05?"|layered":"")+(inertia.blending?"|blending":"");
      popProbe.sample(joints,deltaSeconds,popLabel,labNow());
      const world=new Map<string,Quat>(),wq=new THREE.Quaternion();
      for(const {id,bone} of popBones){bone.getWorldQuaternion(wq);world.set(id,[wq.x,wq.y,wq.z,wq.w]);}
      worldPopProbe.sample(world,deltaSeconds,popLabel,labNow());
    }
    // R0: planted-foot slide (review only), and the defence's response.
    root.updateWorldMatrix(true,true);
    const probeNow=labFrameTime(),probeDt=probeAt===undefined?0:(probeNow-probeAt)/1000;
    probeAt=probeNow;
    if(review){
      // F batch: each foot's sole contacts (heel, ball, toe tips) against
      // the floor: a contact is down when it is on the floor, and the
      // probe takes the one the foot pivots on. (The joints and the
      // relative rule read a perfectly played walk as sliding: its low
      // swing passed for a plant.) The floor is the grounding's: the
      // lowest contact of the two feet this frame. (The skeleton's feet
      // sit 10-15 cm off the drawn sole on some bodies, which the grounding
      // calibrates out, so the actor's height is not the contacts' floor.)
      const feet:Record<string,{x:number;y:number;z:number}>={};
      if(footLock)Object.assign(feet,footLock.soleContacts());
      let soleFloor=Infinity;
      for(const v of Object.values(feet))soleFloor=Math.min(soleFloor,v.y);
      // The lowest contact is the floor only while a foot is down: during a
      // catch-up step the other foot is often still in its swing, and the
      // lifted foot read as planted. So the floor is also learnt standing
      // (both feet down) below the root, and the lower of the two is used.
      const probeState=walkingStrike?"movingStrike":maskWeight>.5&&shown.clip?"layered":motion!=="idle"?motion:aimingClip(shown.clip)?"aim":speed>.05?(gaitShown.speed>LAB_PROBE_RUN_SPEED?"run":"locomotion"):"idle";
      const rootY=root.getWorldPosition(new THREE.Vector3()).y;
      if(probeState==="idle"&&Number.isFinite(soleFloor))
        soleRest=soleRest===undefined?soleFloor-rootY:soleRest+(soleFloor-rootY-soleRest)*.1;
      if(soleRest!==undefined)soleFloor=Math.min(soleFloor,rootY+soleRest);
      // Phase 1: an action on the upper body over walking legs is "layered".
      footProbe.sample(feet,probeState,probeDt,
        Number.isFinite(soleFloor)?soleFloor:undefined);
      // Ground IK batch: each foot's lowest sole against the actor's floor
      // (the grounding's rest calibration: the drawn sole, not the joints).
      if(grounding){
        const floor=rootY+grounding.sole,low:Record<string,{x:number;y:number;z:number}>={};
        for(const [k,v] of Object.entries(feet)){
          const side=k.slice(0,k.indexOf(":")),cur=low[side];
          const g=v.y-floor-groundRel(v,rootY);
          if(!cur||g<cur.y)low[side]={x:v.x,y:g,z:v.z};
        }
        gapProbe.sample(low,(motion!=="idle"?motion:probeState)+"|"+(shown.clip??"-"),probeDt);
      }
    }
    // The traversal above already refreshed every bone. Only the defence
    // snapshot outlives this tick, and it clones its points on entry.
    const points=visiblePositions;
    for(let i=0;i<visibleBones.length;i++)points[i]!.setFromMatrixPosition(visibleBones[i]!.matrixWorld);
    if(defence&&motion===defence.motion){
      const now=labNow();
      defence.frames++;
      if(defence.visibleAt===null&&defence.shownBefore&&points.length===defence.shownBefore.length&&
        points.some((v,i)=>v.distanceTo(defence!.shownBefore![i]!)>=VISIBLE_METERS)){
        defence.visibleAt=now;defence.visibleFrames=defence.frames;
      }
      if(defence.firstFrameAt===null&&shown.clip)defence.firstFrameAt=now;
      const pelvis=boneWorld("pelvis");
      if(pelvis&&!defence.pelvis)defence.pelvis=pelvis;
      else if(pelvis&&defence.pelvis&&defence.evadedAt===null&&
        Math.hypot(pelvis.x-defence.pelvis.x,pelvis.z-defence.pelvis.z,pelvis.y-defence.pelvis.y)>=.15)
        defence.evadedAt=now;
    }
    shownPoints=points;
  };
  /** Phase 1, layer 4: the procedural rotations (ProceduralPose) put on the
   * spine, chest, neck and head, each converted to its joint's rest delta
   * through its frame (the parent's world rotation, from the last frame, and
   * its rest). */
  const proceduralLayer=(pose:readonly SampledJointV1[],dt:number,ahead:THREE.Vector3,right:THREE.Vector3):readonly SampledJointV1[]=>{
    const {spine,chest,neck,head}=procJoints;
    if(!spine||!chest||!neck||!head||options.legacyMotion)return pose;
    // How far the head must turn to face the opponent: from its own facing
    // last frame, without last frame's correction.
    let look:{yaw:number;pitch:number}|null=null;
    if(lookTarget&&headForwardLocal){
      const hq=head.bone.getWorldQuaternion(new THREE.Quaternion());
      const facing=headForwardLocal.clone().applyQuaternion(hq).applyQuaternion(lastHeadCorrection.clone().invert());
      const at=head.bone.getWorldPosition(new THREE.Vector3());
      const to=new THREE.Vector3(lookTarget.x-at.x,0,lookTarget.z-at.z);
      const flat=new THREE.Vector3(facing.x,0,facing.z);
      if(to.lengthSq()>.01&&flat.lengthSq()>1e-4){
        to.normalize();flat.normalize();
        const yaw=Math.atan2(flat.x*to.z-flat.z*to.x,flat.x*to.x+flat.z*to.z);
        // Level gaze at the opponent (same height): undo the clip's tilt.
        look={yaw:-yaw,pitch:-Math.asin(THREE.MathUtils.clamp(facing.y,-1,1))};
      }
    }
    const out=procedural.update({dt,forward:ahead,right,velocity,look,allow:LAB_PROCEDURAL_ALLOW[motion]??1,
      // Height fit: only while a strike plays.
      strikePitch:labActionState(motion)==="attack"&&domainWeapon==="melee"?strikePitch:0,
      // A strike's chest carries the blade: no lean or look on the torso.
      torso:labActionState(motion)==="attack"&&domainWeapon==="melee"?0:1,
      brace:braceWeight>0&&part("guard")?{weight:smoothstep(braceWeight),
        away:root.position.clone().sub(braceFrom).setY(0).normalize()}:undefined,fatigue:condition.tired,
      injury:{curl:Math.max(condition.torso,condition.hurt*.7),head:Math.max(condition.head,condition.hurt*.6),
        side:Math.max(-1,Math.min(1,condition.arm.left-condition.arm.right+.5*(condition.limp.left-condition.limp.right)))}});
    proceduralParts=out.parts;
    layers.procedural=out.sizeDeg>=PROCEDURAL_POSE_CONFIG.activeDeg?Math.min(1,out.sizeDeg/10):0;
    const byId=new Map(pose.map(j=>[j.jointId,j]));
    const frameOf=(j:{id:string;bone:THREE.Object3D})=>{
      const parent=j.bone.parent?j.bone.parent.getWorldQuaternion(new THREE.Quaternion()):new THREE.Quaternion();
      const rest=restRotations.get(j.id);
      return rest?parent.multiply(new THREE.Quaternion(...rest)):parent;
    };
    for(const [j,c] of [[spine,out.spine],[chest,out.chest],[neck,out.neck],[head,out.head]] as const){
      const delta=byId.get(j.id)?.rotation??[0,0,0,1];
      byId.set(j.id,{jointId:j.id,rotation:worldToDelta(delta as Quat,frameOf(j),c) as [number,number,number,number]});
    }
    lastHeadCorrection.copy(out.head).multiply(out.neck).multiply(out.chest).multiply(out.spine);
    return [...byId.values()];
  };
  const boneWorld=(role:string):THREE.Vector3|undefined=>{
    const b=boneByRole(role);
    return b?b.getWorldPosition(new THREE.Vector3()):undefined;
  };
  /** Phase 4: the kicking foot in the world (ankle to toe), the foot whose
   * toe is farther ahead along the fighter's facing. */
  function footSegment():{base:THREE.Vector3;tip:THREE.Vector3}|null{
    const ahead=new THREE.Vector3(0,0,1).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()));
    let best:{base:THREE.Vector3;tip:THREE.Vector3}|null=null,bestZ=-Infinity;
    for(const side of ["left","right"]){
      const a=boneWorld("foot_"+side),t=boneWorld("toe_"+side);
      if(!a||!t)continue;
      const z=t.dot(ahead);
      if(z>bestZ){bestZ=z;best={base:a,tip:t};}
    }
    return best;
  }
  // Where the body points, against the way to the opponent (degrees, +
  // to the fighter's left): the root, the chest (square to the shoulder
  // line) and the arrow (draw hand to bow hand, while a bow is held).
  const headingReport=():{root:number;chest:number|null;arrow:number|null;head:number|null}|null=>{
    if(!ready||!model||!lookTarget)return null;
    const at=proxy.root.position;
    const want=Math.atan2(lookTarget.x-at.x,lookTarget.z-at.z);
    const off=(yaw:number)=>Math.round(THREE.MathUtils.radToDeg(Math.atan2(Math.sin(yaw-want),Math.cos(yaw-want))));
    const l=boneWorld("shoulder_left"),r=boneWorld("shoulder_right");
    // Facing +z the left shoulder is at +x: forward = (left - right) x up.
    const chest=l&&r?off(Math.atan2(-(l.z-r.z),l.x-r.x)):null;
    const bowHand=boneWorld("palm_"+sideOf("left")),drawHand=boneWorld("palm_"+mainHand);
    const arrow=domainWeapon==="bow"&&bowHand&&drawHand&&bowHand.distanceTo(drawHand)>.25?
      off(Math.atan2(bowHand.x-drawHand.x,bowHand.z-drawHand.z)):null;
    // The head's facing (its rest forward, as drawn this frame).
    let head:number|null=null;
    if(procJoints.head&&headForwardLocal){
      const f=headForwardLocal.clone().applyQuaternion(procJoints.head.bone.getWorldQuaternion(new THREE.Quaternion()));
      if(f.x*f.x+f.z*f.z>1e-4)head=off(Math.atan2(f.x,f.z));
    }
    return {root:off(proxy.root.rotation.y),chest,arrow,head};
  };
  const handWorld=(side:"left"|"right",out:THREE.Vector3):THREE.Vector3|undefined=>{
    if(!ready||!model)return undefined;
    const j=model.human.spike.graph.joints.find(x=>x.role==="palm_"+side);
    const b=j&&model.human.spike.bones.get(j.id);
    // getWorldPosition refreshes the hand and its ancestors only.
    return b?.getWorldPosition(out);
  };

  return {
    root,
    get locomotionSource(){return proxy.locomotionSource;},
    get skinnedReady(){return ready;},
    breakHeld(item,velocity){
      const p=item==="shield"?kit.shield:item==="offhand"?kit.offhand:kit.melee;
      if(!ready||death||!p||broke(item)||!p.object.visible)return;
      const at=heldWorld(p);
      const fall=(object:THREE.Object3D,massKg:number,mend:()=>void,flung=velocity)=>{
        const box=localBox(object);
        const body=new RigidProp({box,massKg,points:localPoints(object,box)},at,flung,
          new THREE.Vector3(flung.z,0,-flung.x).multiplyScalar(2.5));
        wreck.push({item,object,body,mend});
      };
      if(p===kit.shield){
        // Its boards go each their own way, off the middle.
        const {pieces,mend}=splitShield(p.object),middle=localBox(p.object).getCenter(new THREE.Vector3());
        const turned=new THREE.Quaternion().setFromRotationMatrix(at);
        for(const [i,piece] of pieces.entries()){
          root.add(piece);
          const off=localBox(piece).getCenter(new THREE.Vector3()).sub(middle).applyQuaternion(turned);
          fall(piece,LAB_DEATH_PHYSICS.shieldMassKg/pieces.length,i?()=>{}:mend,velocity.clone().addScaledVector(off,7));
        }
      }
      else{
        const axis=(p===kit.offhand?kit.offhandAxis:kit.meleeAxis)!,tip=axis[1].clone(),length=kit.meleeLength;
        const {piece,y,mend}=snapProp(p.object);
        root.add(piece);
        // (Its reach is measured again on what is left of it.)
        axis[1].y=y;
        if(p===kit.melee)kit.meleeLength=y-axis[0].y;
        const id=(p===kit.offhand?look.loadout.melee?.offhand:look.loadout.melee?.prop)??"sword";
        fall(piece,BODY_IMPACT.weapons[id].massKg*.5,()=>{mend();axis[1].copy(tip);if(p===kit.melee)kit.meleeLength=length;});
      }
      selectProps();
    },
    get strikingOffhand(){return domainWeapon==="melee"&&!!kit.offhand&&strikerNow()?.prop===kit.offhand;},
    get selfCollision(){return selfCollision;},
    repelWeapon(point,response,shielded=false,local){
      const p=shielded?shield:strikerNow()?.prop;
      if(!p||death||dropped(p))return;
      const object=p.object;
      const dir=response.direction;
      const candidates=measuredHits(pool(family(),response.torso>.4?"hit_heavy":"hit_arm").concat(pool(family(),"hit")),false);
      const best=pickReaction(candidates,ownFrame(dir),HIT_DIRECTION_CONFIG,false);
      const source=best&&best.score>.25?best.pick.src:undefined;
      rebound={object,point:point.clone(),local:local?.clone()??object.worldToLocal(point.clone()),response,source,age:0};
      // Contact was sampled after posing. Catch a swept crossing on this
      // draw too, before hit-stop can freeze the blades past each other.
      if(response.catchBlade&&local){
        const at=local.clone().applyMatrix4(propFrame(object).matrix);
        // (The rebound holds it from the next pose on.)
        const caught=heldNow().find(p=>p.object===object),arm=caught&&!dropped(caught)?guardArm(caught!==meleeProp):undefined;
        if(caught&&arm){steerGuard(arm,at,recoilTarget(at,point,response,recoilPose(response,0)),1);rideArm(caught);}
      }
      if(!source||!layersOn)procedural.kick(dir.clone(),response.torso*12);
    },
    get ownFootwork(){return ready&&!options.legacyMotion&&!!shown.clip&&LAB_ROOT_MOTIONS.has(motion)&&!walkDuringStrike(motion,shown.clip,true);},
    stopAdvance(){if(rootWarp&&rootTrack.clip===shown.clip&&rootTrack.clip)rootWarp={...rootWarp,cap:Math.min(rootWarp.cap,rootTrack.z)};},
    keepSoles(){if(ready&&!death)footLock?.keepSoles();},
    soleSample(){
      return ready&&!death&&footLock&&grounding?{
        contacts:footLock.soleContacts(),offset:grounding.sole,held:footLock.held,
      }:null;
    },
    contactBody(){
      if(!ready||death||limp)return [];
      root.updateWorldMatrix(true,true);
      return contactLayout.map(({regionId,parent,center,radius})=>({
        regionId,center:center.clone().applyMatrix4(parent.matrixWorld).toArray(),
        radius:radius*parent.matrixWorld.getMaxScaleOnAxis()
      }));
    },
    steerContact(object,point,target){
      const prop=[meleeProp,offhandProp,shield].find(p=>p?.object===object);
      if(!prop||death||dropped(prop))return false;
      const arm=guardArm(prop!==meleeProp);
      if(!arm)return false;
      holdOff(arm);
      steerGuard(arm,point,target,1);
      rideArm(prop);
      return true;
    },
    steerLimb(region,from,to){
      if(death||limp||!ready)return false;
      const side=region.startsWith("left")?"left":"right";
      if(region.endsWith("_arm")){
        // (A hand on a two-hand haft goes with the haft.)
        const arm=guardArm(side!==mainHand&&!(meleeProp?.otherSocket&&meleeProp.twoHandShare>0));
        if(!arm)return false;
        holdOff(arm);
        steerGuard(arm,from,to,1);
        for(const p of heldNow())if(!dropped(p))rideArm(p);
        return true;
      }
      const hip=boneByRole("hip_"+side),knee=boneByRole("knee_"+side),ankle=boneByRole("ankle_"+side);
      if(!hip||!knee||!ankle)return false;
      const foot=ankle.getWorldQuaternion(new THREE.Quaternion());
      solveLeg({hip,knee,ankle},ankle.getWorldPosition(new THREE.Vector3()).add(to).sub(from));
      ankle.quaternion.copy(ankle.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(foot)).normalize();
      ankle.updateMatrixWorld(true);
      return true;
    },
    settleContact(seconds){
      if(!heldOff.size)return;
      if(death||limp||!ready){heldOff.clear();return;}
      for(const [joint,h] of heldOff){
        if(easeHeldOff(joint.quaternion,h,seconds,armTurned.get(joint)?.by??0))heldOff.delete(joint);
        joint.updateWorldMatrix(false,true);
      }
      for(const p of heldNow())if(!dropped(p))rideArm(p);
    },
    bindWeapon(){
      const frame=this.incomingBlade();
      const by=strikerNow()?.prop;
      return frame&&meleeProp&&by?{object:by.object,frame,twoHands:!!meleeProp.otherSocket&&meleeProp.twoHandShare>0}:null;
    },
    guardFrame(shielded){
      const prop=shielded?shield:meleeProp;
      return ready&&!death&&motion==="parry"&&prop&&prop.object.visible&&!dropped(prop)?propFrame(prop.object):null;
    },
    carriedShield(){
      return ready&&!death&&shield&&shield.object.visible&&!dropped(shield)?{object:shield.object,frame:propFrame(shield.object)}:null;
    },
    kickingFoot(){
      return ready&&!death&&shown.clip&&LAB_KICK_CLIPS.has(shown.clip)?footSegment():null;
    },
    contactArms(){
      const arms:THREE.Object3D[]=[];
      for(const o of [boneByRole("shoulder_left"),boneByRole("shoulder_right"),meleeProp?.object,offhandProp?.object,shield?.object])
        if(o?.visible)arms.push(o);
      return arms;
    },
    incomingBlade(){
      const by=meleeProp&&strikerNow()?.prop;
      if(!ready||death||!by||!by.object.visible||dropped(by)||
        (shown.clip&&LAB_KICK_CLIPS.has(shown.clip)))return null;
      return propFrame(by.object);
    },
    interceptGuard(hit,blade,shielded,now,impact){
      const guard=shielded?shield:meleeProp;
      if(!ready||death||motion!=="parry"||!guard||!guard.object.visible||dropped(guard))return;
      const arm=guardArm(shielded);
      if(!arm)return;
      const frame=propFrame(guard.object);
      holdOff(arm);
      hit.step(now,impact,blade,frame,(goal,weight)=>{
        // Blade targets use the palm socket and the measured guard-to-tip fraction.
        // For a board or haft the nearest surface point rides the same rigid arm.
        const point=goal.alongB!==null&&meleeProp?
          new RigWeapon(meleeProp,goal.alongB).world():goal.point.clone().sub(goal.moveB);
        steerGuard(arm,point,point.clone().add(goal.moveB),weight);
        rideArm(guard);
        return propFrame(guard.object);
      });
    },
    contactProps(){
      return [meleeProp,offhandProp,shield].flatMap(p=>p&&p!==caught?.prop&&!dropped(p)&&p.object.visible?[p.object]:[]);
    },
    get buildFault(){return buildFault;},
    get presentReady(){return ready&&clipsReady&&settled===building&&!buildFault;},
    get clipFault(){return clipFault;},
    get loadTimings(){return {...loadTimings};},
    get look(){return look;},
    get heightMeters(){return heightMeters;},
    get presentation(){return {motion,...shown,family:family(),clipsReady,fault:presentationFault??null,
      look:look.label,heightMeters,idle:idleSource?.clips[0]?.id??null,gait:{...gaitShown},
      held:heldId,shield:!!shield,weaponFault,proxyDrawn:ready?proxyDrawn():0,
      idleBreak:idleBreak?.id??null,idleBreaks,aiming:aiming&&domainWeapon==="bow",
      locomotionSpeeds:locomotionMeasures.slice(-12),
      bow:kit.labBow&&domainWeapon==="bow"?{...kit.labBow.state}:null,
      grounding:grounding?{offset:grounding.offset,gap:grounding.gap}:null,
      rootMotion:{travel:rootTrack.travel,scale:rootWarp?.scale??0,cap:rootWarp?.cap??0,
        offset:[bodyOffset.x,bodyOffset.y,bodyOffset.z] as [number,number,number]},
      layers:{...layers},pose:{...popProbe.report(),motion:popProbe.motion(),world:{...worldPopProbe.report(),motion:worldPopProbe.motion()},blend:{motion:blendPopProbe.motion()},prelock:{motion:prelockPopProbe.motion()},lock:{motion:lockPopProbe.motion()},inertiaJumps:(inertia.debug??=labReview()?[]:null)?.slice(-60),inertiaAuto:inertia.autoCaptures,solverCaptures:solverSmoother.captures,grip:{frames:gripLimiter.frames,limited:gripLimiter.limitedFrames}},
      procedural:{...proceduralParts},heading:headingReport(),
      // 6d stage C (review): the legs' settle, the aim walk, standing steps.
      legs:{settling:locoSettling,aimWalking,standingSteps:footLock?.standingSteps??0,
        lock:footLock?[+footLock.last.left.toFixed(3),+footLock.last.right.toFixed(3)]:null,lockOn:footLockOn,
        pivots:footLock?[footLock.pivots.left,footLock.pivots.right]:null,dbg:labReview()&&footLock?footLock.debugLegs:null,kneeStages:labReview()?{...kneeStages}:null,knee:labReview()?popBones.filter(b=>b.id.startsWith("knee")).map(b=>+(2*Math.acos(Math.min(1,Math.abs(b.bone.quaternion.w)))).toFixed(4)):null},
      death:death?{opened:death.opened,dropped:death.dropped.size,ragdoll:!!limp,asleep:limp?.ragdoll.asleep??false,pelvisAt:limp?.ragdoll.at("pelvis")?.toArray().map(n=>+n.toFixed(3))??null,limitFix:+(limp?.ragdoll.limitFix??0).toFixed(2),limitBy:Object.fromEntries(Object.entries(limp?.ragdoll.limitBy??{}).map(([k,v])=>[k,Math.round(v)])),
        props:[...death.dropped.values()].map(b=>{const r=b.rest();return {at:b.position.toArray().map(n=>+n.toFixed(3)),asleep:b.asleep,low:+r.low.toFixed(3),tilt:Math.round(r.tilt),floor:+b.floorY.toFixed(3)};})}:null,
      lastDeath:lastDeathDrop};},
    face:target=>{proxy.face(target);(lookTarget??=new THREE.Vector3()).copy(target);},
    aimArrow(direction){aimAt=direction?(aimAt??new THREE.Vector3()).copy(direction):null;},
    get drawnArrow(){return drawn&&labNow()-drawn.at<=AIM_SOLVE.lineMs?drawn:null;},
    lookAt(target){(lookTarget??=new THREE.Vector3()).copy(target);},
    socketWorld(target){
      // Projectiles leave the bow hand (or the weapon hand) of the body.
      return handWorld(sideOf(domainWeapon==="bow"?"left":"right"),target)??proxy.socketWorld(target);
    },
    onBody(listener){listeners.push(listener);if(bodyInfo)listener(bodyInfo);},
    get actionState(){return actions.state;},
    recovering(now){return actions.recovering(now);},
    commit(until){actions.commit(until);},
    get dualWields(){return family()==="dual";},
    get strikingWeapon(){
      const by=domainWeapon==="melee"?strikerNow():null,held=look.loadout.melee;
      return by?(by.prop===kit.offhand?held?.offhand:held?.prop)??"sword":null;
    },
    get recoveryUntil(){return actions.recoveryUntil;},
    resetFight(){
      actions.reset();flinch=null;broken=null;procedural.reset();footLock?.reset();
      rebound=undefined;pendingDodge=undefined;pendingParry=undefined;dodgeTravelOff=false;pendingStrike=undefined;
      nextHitWeight=undefined;nextHitDir=null;nextHitFold=true;nextHitRegion=null;pendingDeath=undefined;lastDeath=null;pendingHitSource=undefined;lastReaction=null;pendingStep=undefined;stepTaken=false;floored=false;aimTwist=0;aimErrorDeg=null;aimPitch=0;aimAt=null;drawn=null;shakenUntil=0;
      skinWounds?.clear();heldWound=0;
      flashPulse=null;aiming=false;aimSeconds=0;braceOn=false;condition=SOUND_BODY;hurtIdle=0;strikePitch=0;lookTarget=null;kneelPlan=null;kneel=null;lowStanceAsked=0;lowStanceShown=0;
      idleBreak=undefined;idleBreaks=0;nextBreakIn=breakRange(LAB_IDLE_BREAK_SECONDS.first);tipTrail.length=0;
      // 6d stage D: the body and the weapons back from a death.
      endDeath();
      mendProps();
      exchanging=null;
      if(mainHand==="left"&&spare)otherHand();
      goingRound=null;
      easy=false;arrange(domainWeapon);selectProps();
      // 6d stage C: no step left half-settled from the last fight.
      locomotion?.blend.reset();aimWalk?.blend.reset();locoSettling=false;aimWalking=false;aimWalkSettling=false;sway.weight=0;sway.live=false;
      if(motion!=="idle")startMotion("idle",undefined);
    },
    restyle(next,seed){
      style=new LabMoveStyle(seed);
      // A new fighter may run its own set: rebuild the blend space.
      locomotion=null;measured.clear();aimWalk=null;aimWalkTried=false;
      this.resetFight();
      void build(next);
    },
    get dodgeBody(){
      if(motion!=="dodge"||!shown.clip||kneel)return null;
      const lift=clipLift(shown.clip,shown.clipSeconds),pelvis=boneByRole("pelvis"),hips=pelvis?.getWorldPosition(new THREE.Vector3());
      if(pelvis&&hips&&(hips.y-root.getWorldPosition(new THREE.Vector3()).y<hipHeight*OFF_FEET.hips||
        new THREE.Vector3(0,1,0).applyQuaternion(pelvis.getWorldQuaternion(new THREE.Quaternion())).y<OFF_FEET.over))return "rolling";
      return Math.min(lift.left,lift.right)>OFF_FEET.lift?"in_air":"on_feet";
    },
    get shownNow(){return {motion,clip:shown.clip,clipSeconds:shown.clipSeconds,family:family(),speed:gaitShown.speed};},
    get lastDeath(){return lastDeath;},
    get defenceTiming(){
      return defence?{motion:defence.motion,motionAt:defence.motionAt,
        firstFrameAt:defence.firstFrameAt,evadedAt:defence.evadedAt,
        visibleAt:defence.visibleAt,visibleFrames:defence.visibleFrames}:null;
    },
    get feel(){return {slide:footProbe.report(),ground:gapProbe.report(),defence:this.defenceTiming};},
    aimStrikeHeight(rad){strikePitch=Number.isFinite(rad)?rad:0;},
    get thrustHeight(){
      const s=pendingStrike?.source??source,y=s.coil?strikeLines(s)?.[0]?.tip[1]:undefined;
      return y===undefined?null:y+root.position.y;
    },
    brace(on,from,cover=false){
      braceOn=on;coverOn=cover;
      if(from)braceFrom.copy(from);
    },
    reactionLeanOf(clipId){return reactionLean(clipId);},
    spineTwist(){
      const ids=[procJoints.hips?.id,...spineChain].filter((x):x is string=>!!x);
      return ids.flatMap(id=>{
        const b=spineBones.get(id),r=restRotations.get(id);
        if(!b||!r)return [];
        const d=new THREE.Quaternion(...r).invert().multiply(b.quaternion);
        return [{joint:id,deg:Math.round(THREE.MathUtils.radToDeg(2*Math.acos(Math.min(1,Math.abs(d.w))))),
          yaw:Math.round(THREE.MathUtils.radToDeg(hipYaw([b.quaternion.x,b.quaternion.y,b.quaternion.z,b.quaternion.w],r)))}];
      }).concat([{joint:"stance",deg:Math.round(THREE.MathUtils.radToDeg(stanceYaw)),yaw:0}]);
    },
    strikeTipsOf(clipId,offsets){
      const strikes=LAB_CLIPS[clipId]?.strikes;
      const b=strikes?.length?bladeAt({clips:[{id:clipId,strikes}]},ref=>(ref.strikes??[]).flatMap(t=>offsets.map(o=>t+o))):null;
      if(!b)return null;
      const r=(v:number)=>Math.round(v*1000)/1000;
      return strikes!.map((_,i)=>b.slice(i*offsets.length,(i+1)*offsets.length).map(x=>x.tip.toArray().map(r)));
    },
    strikeLinesOf(clipId){
      const strikes=LAB_CLIPS[clipId]?.strikes;
      return strikes?.length?strikeLines({clips:[{id:clipId,strikes}]}):null;
    },
    strikeMps(tick,local,measure=false){
      if(!ready||motion==="idle"||!source.clips.length)return null;
      const window=measure?strikeWindow(source):windowBlades.get(source);
      if(!window?.blades?.length)return null;
      const W=LAB_REACH_WINDOW_OFFSETS,n=window.stride,heads=n/W.length;
      const now=sampleWarp(warp,ownMs-(tick===undefined?0:labNow()-tick));
      let offset=0;
      const at=source.clips.flatMap(c=>{const o=offset;offset+=labClipLength(c);return (c.strikes??[]).map(t=>o+t);});
      const strike=at.reduce((best,t,i)=>Math.abs(t-now)<Math.abs(at[best]!-now)?i:best,0);
      const [base,tip]=strikerNow()?.axis??[],axis=base&&tip?.clone().sub(base);
      const along=local&&axis?Math.max(0,Math.min(1,local.clone().sub(base!).dot(axis)/axis.lengthSq())):.75;
      const path=window.blades.slice(strike*n,(strike+1)*n).filter((_,i)=>i%heads===0)
        .map(b=>b.base.clone().lerp(b.tip,along));
      if(path.length<W.length)return null;
      // The window runs from after the marker back to before it.
      const speed=(i:number,j:number)=>path.slice(i,j).reduce((sum,p,k)=>sum+p.distanceTo(path[i+k+1]!),0)/(W[j]!-W[i]!)*(source.rate??1);
      if(tick===undefined)return speed(0,W.length-1);
      const before=at[strike]!-now,next=W.findIndex(o=>o>before);
      const i=Math.max(0,Math.min(W.length-2,(next<0?W.length:next)-1));
      return speed(i,i+1);
    },
    nextStrikeLine(){
      if(!ready||motion==="idle"||!source.clips.length)return null;
      const lines=strikeLines(source);
      if(!lines?.length)return null;
      const now=sampleWarp(warp,ownMs);
      const line=lines.find(l=>l.atSeconds>=now-.02)??null;
      if(!line)return null;
      root.updateWorldMatrix(true,false);
      return {...line,tipWorld:root.localToWorld(new THREE.Vector3(...line.tip))};
    },
    visibleStrike(){
      if(!ready||motion==="idle")return null;
      const seg=this.weaponSegment();
      if(!seg)return null;
      root.updateWorldMatrix(true,false);
      const local=root.worldToLocal(seg.tip.clone());
      // Its motion over the last VISIBLE_READ_CONFIG.motionMs (seen, so fair).
      const now=labNow(),then=tipTrail.find(x=>now-x.t<=VISIBLE_READ_CONFIG.motionMs);
      const moved=then?local.clone().sub(then.p):null;
      const seen=tipTrail.filter(x=>now-x.t<=VISIBLE_READ_CONFIG.motionMs).map(x=>x.p);
      return {kind:readVisibleStrike(local,heightMeters,[...seen,local]),tipWorld:seg.tip,tip:local,motion:moved,heightMeters};
    },
    weaponSegment(){
      // Phase 4: a kick's contact is its foot.
      if(shown.clip&&LAB_KICK_CLIPS.has(shown.clip))return footSegment();
      const by=domainWeapon==="melee"?strikerNow():null;
      if(!by)return null;
      by.prop.object.updateWorldMatrix(true,false);
      const m=by.prop.object.matrixWorld;
      return {base:by.axis[0].clone().applyMatrix4(m),tip:by.axis[1].clone().applyMatrix4(m)};
    },
    get aimingBow(){return aiming;},
    get gripSpanM(){return meleeProp?.otherSocket?meleeProp.fistSpacing():0;},
    setAiming(on,readyMs){
      if(on&&readyMs!==undefined)aimRate=(LAB_CLIPS[QUIVER_CLIP]!.durationSeconds-aimSeconds)*1000/Math.max(1,readyMs);
      if(!on)aimRate=1;
      if(on===aiming)return;
      aiming=on;
      if(motion==="idle")inertia.transition(layersOn?POSE_LAYER_CONFIG.inertia.aim:on?.12:.25);
      // The draw is kept until the next frame: firing turns the aim off
      // just before the shot starts, and the shot goes from the full draw.
    },
    pickDodge(prefer){
      // An escape asks for a way (back or sideways): the fighter's own clip
      // for it when its pool has one.
      const pool=prefer?LAB_DODGE_BY_TRAVEL(family(),prefer,jumpTier):[];
      pendingDodge=pool.length?pool[Math.floor(breakRandom()*pool.length)]!:style.pick(family(),"dodge",heldProp());
      return pendingDodge.travel??"side";
    },
    evasionBody(prefer){
      if(!ready||options.legacyMotion)return null;
      const s=LAB_DODGE_BY_TRAVEL(family(),prefer,jumpTier)[0];
      const id=s?.clips[0]?.id;
      if(!s||!id||!loadedClips.has(id))return null;
      const frames=evasionFrames(id);
      if(!frames?.length)return null;
      const start=s.startSeconds??0,rate=s.rate??1;
      // The body goes over from the pose it has into the clip's.
      const from=volumesNow();
      return {clipId:id,at:ms=>{
        const to=frames[Math.max(0,Math.min(frames.length-1,Math.round((start+ms/1000*rate)*30)))],k=THREE.MathUtils.smoothstep(ms,0,EVASION_BLEND_MS);
        return !to?null:k>=1?to:to.map((s,i)=>({radius:s.radius,center:s.center.map((x,j)=>THREE.MathUtils.lerp(from[i]!.center[j]!,x,k)) as [number,number,number]}));
      }};
    },
    strikeAhead(offsets){
      if(!ready||motion==="idle"||!source.clips.length)return null;
      const nowS=sampleWarp(warp,ownMs);
      let offset=0,found:{ref:LabMotionSource["clips"][number];t:number}|null=null;
      for(const ref of source.clips){
        const t=(ref.strikes??[]).find(x=>offset+x>=nowS-.02);
        if(t!==undefined){found={ref,t};break;}
        offset+=labClipLength(ref);
      }
      if(!found)return null;
      const {ref,t}=found;
      const blades=bladeAt({clips:[ref]},()=>offsets.map(o=>Math.max(0,t+o)));
      if(!blades||blades.length!==offsets.length)return null;
      // The strike's own travel still to come (its lunge), along its facing.
      const clip=loadedClips.get(ref.id);
      const warpNow=rootWarp;
      const z=(sec:number)=>clip&&warpNow?Math.min(warpNow.cap,clipForward(clip,sec)*travelScale(clip,hipHeight)*warpNow.scale):0;
      const from=shown.clip===ref.id?z(shown.clipSeconds):0;
      root.updateWorldMatrix(true,false);
      // Tilted at the waist toward a taller or shorter target (aimStrikeHeight).
      const lateral=new THREE.Vector3(1,0,0),waist=new THREE.Vector3(0,hipHeight*1.1,0);
      const tilted=(p:THREE.Vector3)=>p.clone().sub(waist).applyAxisAngle(lateral,-strikePitch).add(waist);
      return blades.map((b,j)=>{
        const dz=new THREE.Vector3(0,0,Math.max(0,z(Math.max(0,t+offsets[j]!))-from));
        return {dt:offsets[j]!,base:root.localToWorld(tilted(b.base).add(dz)),tip:root.localToWorld(tilted(b.tip).add(dz))};
      });
    },
    linkMeters(clipId){
      const s=candidateSources.get(clipId),from=shown.clip;
      if(!ready||!s?.clips[0]||!from||!LAB_CLIPS[from]?.strikes.length)return null;
      // Where the follow-up enters it: into its wind-up, LINK_LEAD_SECONDS
      // before its strike (its first frames are the pack's shared guard).
      const strike=s.clips[0].strikes?.[0];
      const at=strike!==undefined?Math.max(s.startSeconds??0,strike-LINK_LEAD_SECONDS):s.startSeconds??0;
      const start=bladeAt({clips:[s.clips[0]]},()=>[at]);
      // The weapon it will strike with, where that one is now.
      const by=strikerOf(s.clips[0].id,strike);
      const now=by&&bladeAt({clips:[{id:from,strikes:[]}]},()=>[shown.clipSeconds],[],by);
      return now?.[0]&&start?.[0]?now[0].tip.distanceTo(start[0].tip):null;
    },
    intentCandidates(name,body,intent){
      const sourceOf=(id:string)=>strikeSources.get(id)??strikeSources.set(id,labStrikeSource(id)).get(id)!;
      if(!ready||options.legacyMotion||family()==="bow")return [];
      const f=family(),seen=new Set<LabMotionSource>(),out:IntentCandidate[]=[];
      const add=(s:LabMotionSource,kickLine=false):void=>{
        const id=s.clips[0]?.id;
        if(seen.has(s)||!id||!loadedClips.get(id))return;
        seen.add(s);candidateSources.set(id,s);
        const reach=body.length?bodyReach(s,body):strikeReach(s);
        // A front kick drives the sole straight ahead: a thrust line (the
        // foot's arc up to it reads as overhead to the blade classifier).
        const first=s.clips[0]?.strikes?.[0];
        out.push({id,line:kickLine?"thrust":strikeLines(s)?.[0]?.kind??null,reachMeters:reach,aimDegrees:aimFor(s,body,reach),
          ...(first!==undefined?{strikeMs:Math.round(first*1000/(s.rate??1))}:{})});
      };
      // Phase 4: a kick is executed by the family's kicks only (and they
      // never execute another intent).
      if(intent==="kick"){
        LAB_KICKS[f].forEach(id=>add(sourceOf(id),true));
        return out;
      }
      const thrusts=intent==="thrust"?LAB_THRUSTS[heldProp()??""]:undefined;
      if(thrusts?.some(s=>loadedClips.get(s.clips[0]!.id))){thrusts.forEach(s=>add(s));return out;}
      add(style.pick(f,name,heldProp()));
      style.subset(f,name,heldProp()).forEach(s=>add(s));
      // Owner (16 Dec): a combination may be played by any of the weapon's
      // combos (its blows matched to the hits), not only this fighter's two.
      if(name==="flurry_melee")pool(f,name).forEach(s=>add(s));
      for(const m of INTENT_POOLS)pool(f,m).forEach(s=>add(s));
      return out;
    },
    chargeOptions(body,reachMeters){
      if(!ready||options.legacyMotion)return [];
      return LAB_CHARGES[family()].flatMap(s=>{
        const {id,strikes}=s.clips[0]!,clip=loadedClips.get(id),strike=strikes?.[0];
        const reach=clip&&strike!==undefined?bodyReach(s,body):null;
        if(!clip||strike===undefined||reach===null)return [];
        candidateSources.set(id,s);
        const rate=s.rate??1,scale=travelScale(clip,hipHeight);
        return [{id,openMps:clipForward(clip,.3)/.3*rate*scale,strikeMs:strike*1000/rate,stopMeters:stopAtReach(reach-LAB_CONTACT_INSIDE_METERS-LAB_CONTACT_DEPTH_METERS,reachMeters),travelMeters:clipForward(clip,strike)*scale}];
      });
    },
    strikeSchedule(name,separationMeters,reachMeters,body,clipId,swing){
      const c=chooseStrike(this,name,separationMeters,reachMeters,body,clipId,swing);
      const id=c?.source.clips[0]?.id;
      if(!c||!id)return null;
      candidateSources.set(id,c.source);
      const run=Math.max(0,c.gapMeters-c.travel);
      const runMs=run/AVERAGE_CLOSE_SPEED*1000;
      const hitsMs:number[]=[];let offset=(c.source.coil?.ms??0)/1000*(c.source.rate??1);
      for(const ref of c.source.clips){
        for(const t of ref.strikes??[])hitsMs.push(Math.round(runMs+(offset+t)*1000/(c.source.rate??1)));
        offset+=labClipLength(ref);
      }
      return hitsMs.length?{clipId:id,hitsMs,runMs:Math.round(runMs)}:null;
    },
    planStrike(name,timing,separationMeters,reachMeters,fallbackApproachMs,body,clipId){
      const c=chooseStrike(this,name,separationMeters,reachMeters,body,clipId);
      if(!c)return null;
      const {source,travel,stopMeters,gapMeters,measuredReach}=c;
      const start=labWarp(source,timing)[0]!.ms;
      const plan=planStrikeWarp({gapMeters,travelMeters:travel,clipStartMs:start,fallbackApproachMs});
      pendingStrike={name,source,scale:plan.scale,cap:plan.capMeters};
      return {...plan,stopMeters,gapMeters,measuredReach,clipStartMs:start};
    },
    suppressDodgeTravel(){dodgeTravelOff=true;},
    get kneeling(){return !!kneel&&!kneel.rising;},
    get kneelExit(){return kneelExit;},
    pickParry(block){
      const ids=block?LAB_BLOCKS[family()].filter(id=>loadedClips.has(id)):[];
      pendingParry=ids.length?{clips:[{id:ids[Math.floor(breakRandom()*ids.length)]!,strikes:[]}],natural:true}:undefined;
      return !!pendingParry;
    },
    lowStance(level){lowStanceAsked=Math.max(0,Math.min(1,level));},
    get hipHeightMeters(){return hipHeight;},
    get jumpTier(){return jumpTier;},
    set jumpTier(t){jumpTier=t;},
    cancelEscapeRoll(){pendingDodge=undefined;kneelPlan=null;snatching=null;},
    escapeRoll(rate,kneelExit,meters){
      const id=LAB_ESCAPE_ROLLS[family()].find(x=>loadedClips.has(x));
      if(!id)return null;
      kneelPlan=kneelExit&&LAB_ESCAPE_ROLL_RISE_SECONDS[id]!==undefined?{clipId:id}:null;
      const clip=loadedClips.get(id)!;
      const length=LAB_CLIPS[id]!.durationSeconds,rise=LAB_ESCAPE_ROLL_RISE_SECONDS[id]??length;
      // 6c close-out: trimmed to the distance, never stretched (LAB_ROLL_TRIM).
      const fit=meters!==undefined&&ready?clipTravelFrom(clip,meters,travelScale(clip,hipHeight),
        Math.min(LAB_ROLL_TRIM.maxStartSeconds,rise-LAB_ROLL_TRIM.beforeRiseSeconds)):null;
      const start=fit?.startSeconds??0;
      pendingDodge={clips:[{id,strikes:[]}],natural:true,rate,...(start>0?{startSeconds:start}:{})};
      const drawFrom=Math.max(start,Math.min(rise,LAB_ESCAPE_ROLL_DRAW_SECONDS[id]??rise));
      return {riseLeadMs:Math.max(0,length-rise)/rate*1000,drawLeadMs:Math.max(0,length-drawFrom)/rate*1000,ms:(length-start)/rate*1000,startSeconds:start,
        ...(fit?{clipMeters:fit.meters,profile:fit.profile}:{})};
    },
    hitWeight(w){nextHitWeight=w;},
    jolt(d,deg){procedural.kick(new THREE.Vector3(d.x,0,d.z),deg);},
    slip(d,deg){procedural.slip(new THREE.Vector3(d.x,0,d.z),deg);},
    condition(state){condition=state;},
    wound(kind,point,travel,grave,way){return skinWounds?.add(kind,point,travel,grave,labNow(),way)??null;},
    bleeding(now,visit){skinWounds?.bleeding(now,visit);},
    trunk(){
      if(!ready)return [];
      return contactLayout.filter(p=>p.regionId==="torso"||p.regionId==="head").map(({parent,center,radius})=>({
        center:center.clone().applyMatrix4(parent.matrixWorld).toArray(),radius:radius*parent.matrixWorld.getMaxScaleOnAxis()}));
    },
    get swinging(){
      const p=strikerNow()?.prop;
      return p&&p===kit.offhand?sideOf("left"):p?.otherSocket&&p.twoHandShare>0?"both":mainHand;
    },
    offGround(ms){airborneUntil=Math.max(airborneUntil,labNow()+ms);},
    jump(id,ground){
      const clip=ready&&!options.legacyMotion?loadedClips.get(id):undefined,arc=clip?jumpArc(clip):null;
      if(!clip||!arc)return null;
      const flight=jumpFlight(arc,travelScale(clip,hipHeight),ground);
      // (The crouch keeps its length: it starts that much nearer the leap.)
      pendingDodge={clips:[{id,strikes:[]}],natural:true,rate:flight.rate,startSeconds:Math.max(0,arc.from-flight.offSeconds*flight.rate)};
      airborneUntil=labNow()+flight.landSeconds*1000;
      return flight;
    },
    traverse(id,rate,startSeconds){
      if(!ready||options.legacyMotion||!loadedClips.has(id))return null;
      pendingDodge={clips:[{id,strikes:[]}],natural:true,rate,startSeconds};
      return dodgeCurveOf(pendingDodge);
    },
    flash(strength){if(strength>0&&flashSurfaces.length)flashPulse={strength:Math.min(1,strength),at:labNow()};},
    get flashLevel(){return flashNow;},
    hitFrom(d,region){nextHitRegion=region??null;nextHitFold=!region||FOLD_REGIONS.has(region);nextHitDir=Number.isFinite(d.x)&&Number.isFinite(d.z)&&Math.hypot(d.x,d.z)>1e-6?{x:d.x,z:d.z}:null;},
    get lastReaction(){return lastReaction;},
    stepReaction(){
      if(!ready||options.legacyMotion)return null;
      const src:LabMotionSource={clips:[{id:STEP_REACTION.clipId,strikes:[]}],natural:true,rate:REACTION_PACE.heavy,
        ...(STEP_REACTION.fromSeconds>0?{startSeconds:STEP_REACTION.fromSeconds}:{})};
      const curve=dodgeCurveOf(src);
      pendingStep=curve?src:undefined;stepTaken=false;
      return curve;
    },
    knockdown(id,mps){
      if(!ready||options.legacyMotion)return null;
      const left=vigour(condition),rise=risePace(left);
      const known=able(FALLS[id],left).flatMap(f=>fallClips(f).filter(c=>loadedClips.has(c)));
      if(!known.length)return null;
      const shownAs=fresh(known,lastShown.fall,breakRandom()),fall=FALLS[id].find(f=>fallClips(f).includes(shownAs))!,clip=loadedClips.get(shownAs)!;
      const ups=fall.ends&&able(GET_UPS[fall.ends],left).filter(u=>loadedClips.has(u.clip));
      if(ups&&!ups.length)return null;
      const up=ups&&fresh(ups,lastShown.getUp,breakRandom());
      let from=fall.from;
      // Out of a roll: from where the fall's hips are turned most like its own.
      const hips=fall.matched?procJoints.hips?.id:undefined,own=hips?lastPose.find(j=>j.jointId===hips)?.rotation:undefined;
      if(own){
        let best=-1;
        for(let t=fall.from;t<=fall.until;t+=1/30){
          const q=clipPose(clip,t).find(j=>j.jointId===hips)!.rotation!;
          const like=Math.abs(q[0]*own[0]+q[1]*own[1]+q[2]*own[2]+q[3]*own[3]);
          if(like>best){best=like;from=t;}
        }
      }
      const {rate,travel}=fallPace(fall,mps),until=fall.until,scale=travelScale(clip,hipHeight);
      const source:LabMotionSource={natural:true,rate,clips:[{id:shownAs,fromSeconds:from,untilSeconds:until},
        ...(up?[{id:up.clip,fromSeconds:up.from,untilSeconds:up.until,rate:rise.rate*(up.pace??1)/rate,waitMs:rise.lieMs}]:[])]};
      const x=clipLateral(clip,until)-clipLateral(clip,from),z=clipForward(clip,until)-clipForward(clip,from);
      const curve=clipTravelCurve(clip,from,rate,scale,undefined,until)!;
      pendingStep=flooring=source;stepTaken=false;
      lastShown.fall=shownAs;if(up)lastShown.getUp=up;
      return {clipId:shownAs,...curve,meters:curve.meters*travel,heading:{x,z},fromSeconds:from,
        landsMs:(until-from)/rate*1000,upMs:labWarp(source,{durationMs:0,impactsMs:[]}).at(-1)!.ms,getUp:up?up.clip:shownAs,vigour:left};
    },
    get floored(){return floored;},
    hipsAt(out){const pelvis=boneByRole("pelvis");return ready&&pelvis?pelvis.getWorldPosition(out):null;},
    get limp(){
      if(!limp)return null;
      const r=limp.ragdoll,still=EDGE_FALL.still;
      return {fell:limp.fell,at:r.at("pelvis")!,landedMps:r.lain<EDGE_FALL.landSeconds?null:r.landedMps,
        still:r.landedAt!==null&&(stillFor>=still.seconds||r.lain>=still.most)};
    },
    fallLimp(){
      if(ready&&!options.legacyMotion&&!limp&&!death)goLimp(true);
      return !!limp;
    },
    riseFromFall(){
      const pelvis=boneByRole("pelvis"),hips=procJoints.hips?.id;
      if(!limp||death||!pose||!model||!pelvis||!hips)return null;
      const left=vigour(condition),pace=risePace(left),at=limp.ragdoll.at("pelvis")!,{along,face}=limp.ragdoll.lying();
      const ends:Lying=face.y>.3?"back":face.y<-.3?"front":"side";
      const ups=able(GET_UPS[ends],left).filter(u=>loadedClips.has(u.clip));
      if(!ups.length)return null;
      const up=fresh(ups,lastShown.getUp,breakRandom());
      lastShown.getUp=up;
      // The actor goes to where the body lies, turned so that the clip's own
      // first pose lies the same way.
      const own=new THREE.Vector3(0,1,0).applyQuaternion(new THREE.Quaternion(...clipPose(loadedClips.get(up.clip)!,up.from).find(j=>j.jointId===hips)!.rotation!));
      const turn=pelvis.getWorldQuaternion(new THREE.Quaternion());
      root.position.set(at.x,root.position.y,at.z);
      root.rotation.y=Math.atan2(along.x,along.z)-Math.atan2(own.x,own.z);
      const character=model.human.spike.character.root;
      character.quaternion.identity();character.position.set(0,0,0);bodyOffset.set(0,0,0);
      root.updateWorldMatrix(true,true);
      pelvis.quaternion.copy(pelvis.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(turn));
      if(limp.pelvisRest)pelvis.position.copy(limp.pelvisRest);
      const shownPose=pose.capturePose();
      limp=null;stillFor=0;solverSmoother.reset();
      pendingHitSource=flooring={natural:true,rate:pace.rate*(up.pace??1),clips:[{id:up.clip,fromSeconds:up.from,untilSeconds:up.until,waitMs:pace.lieMs}]};
      startMotion("hit_heavy",undefined);
      inertia.adopt(shownPose,EDGE_FALL.blendSeconds);lastPose=shownPose;
      const ms=warp.at(-1)!.ms;
      actions.endsAt(labNow()+ms);
      return {clip:up.clip,lying:ends,ms,vigour:left};
    },
    reactWith(id){
      if(!ready||options.legacyMotion||!loadedClips.has(id))return false;
      pendingStep={clips:[{id,strikes:[]}],natural:true,rate:REACTION_PACE.heavy};
      return true;
    },
    dropStepReaction(){pendingStep=undefined;},
    shortDodge(way,kind){
      if(!ready||options.legacyMotion)return null;
      const d=LAB_SHORT_DODGES[kind],id=d[way];
      // Never another dodge in its place (a jump or a roll played for a
      // slip when the clip was not loaded): the lean, or the in-place duck.
      if(!loadedClips.has(id)){pendingDodge=LAB_DODGE_BY_TRAVEL(family(),"short",jumpTier)[0]??pendingDodge;return null;}
      pendingDodge={clips:[{id,strikes:[]}],natural:true,travel:way,...("startSeconds" in d?{startSeconds:d.startSeconds,rate:d.rate}:{})};
      return kind==="step"?dodgeCurveOf(pendingDodge):null;
    },
    get stepTaken(){return stepTaken;},
    get aimErrorDeg(){return aimErrorDeg;},
    get aimTwistDeg(){return THREE.MathUtils.radToDeg(aimTwist);},
    get aimPitchDeg(){return THREE.MathUtils.radToDeg(aimPitch);},
    dodgeCurve(prefer){
      if(!ready||options.legacyMotion)return null;
      return dodgeCurveOf(prefer?LAB_DODGE_BY_TRAVEL(family(),prefer,jumpTier)[0]:pendingDodge);
    },
    dodgeTravelMeters(){
      if(!ready||options.legacyMotion||!pendingDodge)return 0;
      const t=dodgeTravel(pendingDodge);
      return t>=LAB_DODGE_ROOT_METERS?t:0;
    },
    meleeStopMeters(reach){
      if(!ready)return reach;
      // Shoulder reach, the weapon, and a short step in the swing.
      // (R3: the step is the clip's own root motion now.)
      return estimatedStop(heightMeters,weaponLength,reach,options.legacyMotion);
    },
    equip(id:WeaponId){
      proxy.equip(id);
      const next=id==="bow"?"bow":"melee",changed=next!==domainWeapon;
      domainWeapon=next;arrange(next);selectProps();
      if(changed){preload();pickIdle();startMotion(motion,undefined);}
    },
    arrange(to){arrange(to);armed();},
    carry(to,o={}){
      if(!ready||death||limp||floored||options.legacyMotion||picking)return null;
      const plan=planCarry({to,places,prop:propIdOf("main"),offhandProp:propIdOf("offhand"),drop:o.drop,
        hurt:{left:condition.arm[sideOf("left")],right:condition.arm[mainHand]}});
      if(!plan)return null;
      if(carrying)inertia.transition(POSE_LAYER_CONFIG.inertia.player);
      carrying={plan,seconds:0,done:new Set()};
      return plan.readyAt*1000;
    },
    get mainHand(){return mainHand;},
    handOf,
    changeHands(){
      const main=domainWeapon==="bow"?kit.bow:kit.melee;
      if(!ready||death||limp||floored||options.legacyMotion||picking||carrying||exchanging||motion!=="idle"||!prop||prop!==main)return null;
      if(!otherHandFree()||!fitSpare())return null;
      exchanging={seconds:0,swapAt:EXCHANGE.swapAt,done:false};
      return (exchanging.swapAt+EXCHANGE.leadSeconds)*1000;
    },
    readyOtherHand(){return ready&&otherHandFree()&&fitSpare()&&!loadedClips.prepare(loadedClips.ids(),EXCHANGE.clipsPerFrame);},
    get carried(){
      return {held:(places.bow==="hand"?"bow":inHand("main")||inHand("offhand")?"melee":"none") as Held,
        busy:!!exchanging||!!picking&&!picking.at||!!carrying&&carrying.seconds<carrying.plan.readyAt,places};
    },
    letGo(item,velocity){
      if(!ready||death||!letGo(item,velocity))return false;
      stopCarrying();armed();
      return true;
    },
    catchWeapon(at,way,depth,point,aside){
      const by=strikerNow(),prop=by?.prop;
      if(!ready||death||limp||floored||options.legacyMotion||!by||!prop||dropped(prop as Prop))return false;
      stopCarrying();
      // Where it was drawn. (The skeleton may stand in a pose a measurement
      // left: only the hands' hold on it is read from that.)
      prop.object.updateWorldMatrix(true,false);
      const frame=prop.object.matrixWorld.clone(),own=prop.object.matrix.clone(),inverse=heldWorld(prop as Prop).invert(),item:CarryItem=prop===kit.offhand?"offhand":"main";
      const two=item==="main"&&!!meleeProp?.otherSocket&&meleeProp.twoHandShare>0;
      const hands=(two?[false,true]:[item==="offhand"]).flatMap(off=>{
        const side=sideOf(off?"left":"right"),palm=boneByRole("palm_"+side),wrist=boneByRole("wrist_"+side);
        return palm&&wrist?[{off,palm:palm.getWorldPosition(new THREE.Vector3()).applyMatrix4(inverse),
          wrist:new THREE.Quaternion().setFromRotationMatrix(inverse).multiply(wrist.getWorldQuaternion(new THREE.Quaternion()))}]:[];
      });
      prop.object.matrix.copy(own);prop.object.matrixWorldNeedsUpdate=true;
      // What is nearest the wound goes into it: the point, or that much of the edge.
      const [base,tip]=by.axis.map(v=>v.clone().applyMatrix4(frame)) as [THREE.Vector3,THREE.Vector3];
      const near=point?tip:new THREE.Line3(base,tip).closestPointToPoint(at.point,true,new THREE.Vector3());
      const into=way.lengthSq()>1e-6?way.clone().normalize():at.normal.clone().negate();
      if(into.dot(at.normal)>-.2)into.copy(at.normal).negate();
      const goes=near.clone().add(at.point.clone().addScaledVector(into,depth).sub(near).clampLength(0,aside)),bone=at.bone;
      const turned=new THREE.Quaternion(),scale=new THREE.Vector3();
      frame.decompose(new THREE.Vector3(),turned,scale);
      settling.set(item,{was:frame,off:null,age:0});
      caught={item,prop:prop as Prop,bone,wound:bone.worldToLocal(goes),entry:near.applyMatrix4(frame.clone().invert()),turned,scale,hands,out:0,foot:null};
      return true;
    },
    freeWeapon,
    pullWeapon(out,brace,foot){
      if(!caught)return;
      caught.out=out;
      caught.foot=brace?{bone:brace.bone,share:foot,at:caught.foot?.at??
        brace.bone.worldToLocal(brace.point.clone().addScaledVector(brace.normal,CAUGHT.sole))}:null;
    },
    bracePoint(from,wound,onto){
      const spots=contactLayout.filter(p=>onto.includes(p.regionId)).map(({parent,center,radius})=>{
        const c=center.clone().applyMatrix4(parent.matrixWorld);
        return c.addScaledVector(from.clone().sub(c).normalize(),radius*parent.matrixWorld.getMaxScaleOnAxis());
      }).filter(p=>p.distanceTo(wound)>=CAUGHT.apart).sort((a,b)=>a.distanceTo(from)-b.distanceTo(from));
      return spots[0]&&skinWounds?.at(spots[0])||null;
    },
    get weaponCaught(){return !!caught;},
    lying(){
      return [...lying].map(([item,body])=>({item,at:(palmIn.get(item)?.clone()??new THREE.Vector3()).applyMatrix4(body.matrix())}));
    },
    pickUp(item){
      const id=PICK_UP.clip+(handOf(item)==="left"?"-mirror":"");
      if(!ready||death||limp||floored||options.legacyMotion||!lying.has(item)||!loadedClips.has(id))return null;
      stopCarrying();
      pendingDodge={clips:[{id,strikes:[]}],natural:true,rate:PICK_UP.rate,startSeconds:PICK_UP.from};dodgeTravelOff=true;
      this.play("dodge");
      picking={item,seconds:0,pass:false,share:0,near:Infinity,closing:true,at:null};
      return (PICK_UP.until-PICK_UP.from)/PICK_UP.rate*1000;
    },
    snatch(item){snatching=ready&&!death&&!limp&&!floored&&lying.has(item)?item:null;return !!snatching;},
    slide(mps){
      const clips=SLIDE_CLIPS.map(id=>({id,...(id.endsWith("loop")?{untilSeconds:.12}:{})}));
      if(!ready||options.legacyMotion||!clips.every(c=>loadedClips.has(c.id)))return null;
      const c=SNATCH.slide,long=clips.reduce((t,x)=>t+(x.untilSeconds??LAB_CLIPS[x.id]!.durationSeconds),0);
      pendingDodge={natural:true,rate:long*1000/c.ms,clips};dodgeTravelOff=true;
      // It loses its speed to the ground as it goes, and comes up still moving.
      const meters=c.meters*Math.min(1.25,Math.max(.8,mps/4.5));
      return {clipId:clips[0]!.id,ms:c.ms,meters,profile:t=>(t-.32*t*t)/.68};
    },
    atEase(on){easy=on;
    },
    setLocomotion:moving=>proxy.setLocomotion(moving),
    setLocomotionIntent(value){
      proxy.setLocomotionIntent(value);
      intent={...value};
    },
    play(name,timing){
      // Another action, or a blow, stops the hands where they are.
      if(name!=="idle"){stopCarrying();if(!exchanging?.done)exchanging=null;if(name==="defeat"||HIT_MOTIONS.includes(name)||name==="dodge")freeWeapon();}
      else if(picking)picking=null;
      if(name==="dodge"&&snatching)picking={item:snatching,seconds:0,pass:true,share:0,near:Infinity,closing:true,at:null};
      snatching=null;
      // Never pull a new counter, dodge or hit back to a previous contact.
      if(name!=="idle"&&name!=="parry")rebound=undefined;
      const same=name===motion;
      proxy.play(name);
      if(same&&name==="idle"&&actions.state==="idle")return;
      const now=labNow();
      const weight=labActionState(name)==="hit"?nextHitWeight:undefined;
      if(labActionState(name)==="hit")nextHitWeight=undefined;
      const decision=actions.request(name,timing,now,
        {heavy:name==="hit_heavy",moving:gaitShown.speed>.15,weight});
      // Phase 1: a blow throws the torso away from the opponent (Phase 4
      // gives it the blow's own direction).
      // Phase 6: the blow's own direction when the combat gave one.
      const blow=labActionState(name)==="hit"?nextHitDir:null;
      if(labActionState(name)==="hit")nextHitDir=null;
      pendingHitSource=undefined;
      // Owner (16 Dec): the killing blow chooses the fall (labDeathFor): the
      // body goes the way it was struck; a blow from the side keeps the
      // fighter's own death.
      pendingDeath=undefined;
      if(name==="defeat")lastDeath=null;
      if(name==="defeat"&&nextHitDir&&!options.legacyMotion){
        const push=ownFrame(nextHitDir),id=labDeathFor(push,nextHitWeight,nextHitRegion);
        if(id&&loadedClips.get(id)){
          pendingDeath={clips:[{id,strikes:[]}],natural:true};
          lastDeath={clip:id,push,region:nextHitRegion,weight:nextHitWeight};
        }
        nextHitDir=null;nextHitWeight=undefined;
      }
      const directional=HIT_DIRECTION_CONFIG.enabled;
      lastReaction=null;
      if(blow&&(decision==="layer"||decision==="start")){
        // (Off: the old random pick, measured against the blow all the same.)
        pendingHitSource=directional?directionalHit(decision==="layer"?"hit":name,blow):style.pick(family(),decision==="layer"?"hit":name,heldProp());
        if(!directional&&pendingHitSource)noteReaction(pendingHitSource,blow);
      }
      if(labActionState(name)==="hit"){
        stepTaken=!!pendingStep&&decision==="start";
        if(stepTaken){pendingHitSource=pendingStep;lastReaction=null;}
        pendingStep=undefined;
      }
      if(labActionState(name)==="hit")shakenUntil=labNow()+AIM_SOLVE.shaken.seconds*1000;
      if(labActionState(name)==="hit"&&(decision==="layer"||decision==="start")&&((blow&&directional)||lookTarget)){
        const away=blow&&directional?new THREE.Vector3(blow.x,0,blow.z):root.position.clone().sub(lookTarget!);
        procedural.kick(away,LAB_KICK_DEG[decision==="layer"?"flinch":weight==="heavy"||name==="hit_heavy"?"heavy":"light"]);
      }
      if(decision==="layer"){
        const source=pendingHitSource??style.pick(family(),"hit",heldProp());
        pendingHitSource=undefined;
        ensure(source);
        flinch={source,seconds:source.startSeconds??0};
        return;
      }
      if(decision!=="start")return;
      if(name!=="idle")flinch=null;
      if(labActionState(name)==="hit")hitOnLegs=!stepTaken&&gaitShown.speed>HIT_ON_LEGS_MPS;
      startMotion(name,timing);
      if(name==="dodge"||name==="parry"||name==="intercept")
        defence={motion:name,motionAt:labNow(),firstFrameAt:null,evadedAt:null,pelvis:null,
          visibleAt:null,visibleFrames:null,frames:0,shownBefore:shownPoints?.map(v=>v.clone())??null};
    },
    hold(){bodyHeld=true;applyFlash();},
    update(delta,elapsedMs){
      proxy.update(delta,elapsedMs);
      // A request that waited for a stagger's recovery starts now.
      applyFlash();
      const released=actions.update(labNow());
      if(released){flinch=null;startMotion(released.motion,released.payload);}
      // Presentation must never stop the fight: a failing frame keeps the
      // last pose and is reported once.
      try{frame(Math.max(0,Math.min(LAB_FRAME_DELTA_CAP,delta)),elapsedMs);}
      catch(error){
        if(!presentationFault){presentationFault=String((error as Error)?.message??error);
          console.warn("Skinned Lab presentation frame failed",error);}
      }
      // Phase 5: where the weapon has been lately, in the fighter's frame
      // (what a defender saw of its motion).
      if(labActionState(motion)==="attack"&&ready){
        const seg=this.weaponSegment();
        if(seg){root.updateWorldMatrix(true,false);
          const now=labNow();tipTrail.push({t:now,p:root.worldToLocal(seg.tip.clone())});
          while(tipTrail.length&&now-tipTrail[0]!.t>VISIBLE_READ_CONFIG.motionMs*2)tipTrail.shift();}
      }else if(tipTrail.length)tipTrail.length=0;
    },
    dispose(){
      disposed=true;
      disposeProps();
      pose=undefined;
      if(model){root.remove(model.human.spike.character.root);model.dispose();}
      for(const m of proxyMaterials)m.dispose();
      proxy.dispose();
    },
  };
}
