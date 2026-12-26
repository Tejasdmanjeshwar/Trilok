import {type StrikeFrame, type StrikeHit, SwingMeter} from "../combat/WeaponSurfaces";
import {KickFrame, CounterSweep, DodgeThreat} from "../combat/ReactionContact";
import type {MeleeContest, SweepSample, InterceptionPlan, DamageBreakdown} from "@trilok/combat";
import type {SwingFrame} from "../combat/WeaponContest";
import {GuardInterception} from "../combat/GuardInterception";
import * as THREE from "three";
import {type SwingEffort, FighterEffort} from "../combat/FighterEffort";
import type {Act, PairedSequence, Step} from "../combat/PairedSequence";
import type {SkinContact, WoundKind} from "../effects/SkinWounds";
import type {CarryItem} from "../actors/WeaponCarry";
import type {ArenaQuality, ArenaInstance} from "../world/arena";
import type {JumpFlight} from "../actors/JumpArc";
import type {LabFighterLook} from "../actors/LabOpponents";
import {DirectControls} from "../input/DirectControls";
import {SequencePlayer} from "@trilok/choreography";
import type {CombatCue} from "../combat/sequences";
import {BossPhaseDirector} from "../combat/BossPhaseDirector";
import {BodyWounds} from "../combat/BodyCondition";
import type {DefenceTimeline} from "../actors/LabFeelProbe";
import type {StrikeWarpPlan} from "../actors/LabRootMotion";
import {type AimSnapshot, type SpatialImpact, CombatHitVolumes} from "../combat/CombatHitVolumes";
import {EnemyCombatBrain, type DefenseIntent, ENEMY_PROFILES} from "@trilok/combat-ai";
import {FighterStamina} from "../combat/FighterStamina";
import {BowReadiness, HeldArrow} from "../combat/BowReadiness";
import {labNow} from "../core/LabClock";
import {type AimDevice, AimCursor, StrikeGesture} from "@trilok/input";
import {BodyImpacts} from "../effects/BodyImpacts";
import type {HitWeight} from "../combat/HitReactions";
import {blowDirection, type Flat} from "../combat/HitDirection";
import type {StanceId} from "../combat/TurnStance";
import type {Branch} from "../input/DirectIntent";
import type {AnimatedWarrior} from "../actors/AnimatedWarrior";
import {CombatCameraDirector} from "../camera/CombatCameraDirector";
import type {ViewScene} from "../camera/ViewClearance";
import {CombatMovementController} from "../movement/CombatMovementController";
import {CombatAudio} from "../feedback/CombatAudio";
import {AirWake} from "../effects/AirWake";
import {CombatEffects} from "../effects/CombatEffects";
import {Blood} from "../effects/Blood";
import {ProjectileClashEffects} from "../effects/ProjectileClashEffects";
import {SurfaceMarks} from "../effects/SurfaceMarks";
import {CombatFeedback} from "../feedback/CombatFeedback";
import {ImpactEffectDirector} from "../feedback/ImpactEffectDirector";
import {EncounterSession} from "../combat/EncounterSession";
import {CombatRuntimeGuard} from "../combat/CombatRuntimeGuard";
import {CombatEventLog} from "../combat/CombatEventLog";
import {BufferedDefense} from "../combat/BufferedDefense";
import {CombatCommandDeck} from "../ui/CombatCommandDeck";
import {OpponentContact} from "../combat/OpponentContact";
import type {BindContest} from "../combat/WeaponBind";
import {LiveBind} from "../combat/LiveBind";
import {Fighter} from "../combat/Fighter";
import {CombatInvariants} from "../combat/CombatInvariants";
import type {DrawOffset} from "../combat/ArrowFlight";
import type {GamePage} from "../ui/GamePage";

/** What a fight is made of: its state, and the parts of the game it plays on. Shared by the modules of this folder; main.ts builds it. */

export type Presentation =
  | "intro" | "choice" | "attack" | "windup" | "reaction"
  | "enemy_pause" | "boss_transition" | "counter" | "projectile" | "victory" | "defeat";
/** Phase C: each fighter's own deferred action (a closing run, an escape,
 * a queued intent): two fighters plan at once, so each has its own slot. */
export type Plan={at:number;run:(now:number)=>void};
export type Sweep = {
  earlier?:StrikeFrame; strike?:StrikeFrame; hit?:StrikeHit; knock?:StrikeHit; foot?:KickFrame;
  contest?:MeleeContest; previousBlade?:SwingFrame; currentBlade?:SwingFrame; bodyAt?:number;
  guard?:GuardInterception; key: string; samples: SweepSample[]; targetAtCommit: THREE.Vector3 | null; trackedDeg: number;
  line: THREE.Vector3 | null; followed: number; followAt: number};
export type TrackNote = {key: string; sepAtCommit: number | null; leadMs: number; moves: number; late: boolean};
/** C6.6 6c (C): what landed blows have left on each body (MoveEffectSpec):
 * staggered (no action, no defence), off balance (no defence), slowed. */
export interface BodyEffects {staggerUntil: number; offBalanceUntil: number; slow: {until: number; factor: number} | null}
/** C6.6: a melee attack's performance, chosen before it is committed: the
 * clip and effort set its swing times after the remaining run. Both
 * fighters use the same fairHitOffsets bounds and committed markers. */
export interface MeleePerformance{readonly clipId?:string;readonly body:{center:[number,number,number];radius:number}[];
  readonly wantedMs?:number[];readonly runMs?:number;readonly effort?:SwingEffort;
  /** The charge it goes in by (CHARGE). */
  readonly charge?:ChargePlan}
export interface ChargePlan{readonly id:string;readonly travelMeters:number;readonly stopMeters:number;readonly openMps:number}
export type CombatCueLike={readonly type:string;readonly atMs:number};
/** Weapons change hands (WeaponCarry; owner, 25 Dec): the body does it, in
 * the time it takes, and the rules hold only what its hands hold: no
 * striking or guarding with a weapon that is not in them. The same for both
 * fighters. */
export type Id="hero"|"enemy";
/** A sequence both fighters are in (combat/PairedSequence, fight/PairedPlay). */
export interface Paired{
  /** Who acts, on the wound this blow of theirs made. */
  readonly by:Id;readonly sequence:PairedSequence;readonly steps:SequencePlayer<Act["type"],Step>;
  readonly region:string;readonly edge:WoundKind;readonly at:number;
  /** Where the wound is: on the bone that carries it, and the way out. */
  readonly skin:SkinContact;readonly wound:THREE.Vector3;
  /** Where the foot is against the body. */
  brace:SkinContact|null;
  /** Its last part has come, both are free then (ms). */
  endsAt:number|null;
  /** The fight went on meanwhile, and waits for it. */
  waits:boolean;
}
export type Roll={dir:THREE.Vector3;meters:number;ms:number;profile:(t:number)=>number;kind:string;grab:CarryItem|null};
export type StrikeContext={readonly id:string}&Pick<FightState,
  "choreography"|"presentation"|"phaseAt"|"shotSnapshot"|"pendingSpatialImpact"|
  "followthroughAim"|"incomingProjectileId"|"interceptorProjectileId"|"pendingInterceptRelease"|
  "impactWorldPoint"|"currentStrikeKey"|"sweep"|"sweepContactGap"|"trackNote"|
  "lastStrikePlan"|"strikeAim"|"arrowTargetAtShot"|"shotReleaseMs"|"contactKey">;

/** The state that more than one module reads or changes. `reset()` starts each fight from a fresh one. */
export interface FightState{
  /** The opponent is named when the first turn opens. */
  announceOpponent:boolean;
  readonly quality:ArenaQuality;
  readonly arena:ArenaInstance;
  /** A body off the ground without a jump (it went over an edge). */
  readonly falling:Record<"hero" | "enemy", {mps: number; meant?: boolean; limpAt?: number} | null>;
  groundedAt:number;
  /** Physics alone has the body: its actor goes where it goes, the ground
   * hurts it by the speed it meets it at, and at rest it gets up from how it
   * lies (or does not). */
  readonly slippedAt:Record<"hero" | "enemy", number>;
  readonly limpSeen:Record<"hero" | "enemy", {over: number; landed: boolean; from?: number} | null>;
  /** The hero's jump under way: when and from what height it was thrown. */
  airborne:{readonly at: number; readonly from: number; readonly flight: JumpFlight; drops?: boolean} | null;
  readonly opponent:LabFighterLook;
  controls:DirectControls|undefined;
  choreography:SequencePlayer<CombatCue>;
  readonly bossPhases:BossPhaseDirector;
  runtimeFault:boolean;
  readonly plans:Record<"hero"|"enemy",Plan|null>;
  readonly tooTiredToPress:Record<"hero"|"enemy",boolean>;
  /** C6.6 6c: an archer idling in its turn (its bow lowered) gives the blade
   * time; it decides once per idle stretch whether to close (considerPress). */
  archerIdle:{key:string;since:number}|null;
  /** B: stamina each frame (FighterStamina): a melee blow spends it as it
   * starts (a heavy strike most), a drawn bow held spends it, standing still rests it; the
   * body shows how tired it is (breathing, a stoop). The same for both. */
  readonly staminaSwing:{ hero: number; enemy: number; };
  /** How each body looks and moves after what it has taken and spent. */
  wounds:{ hero: BodyWounds; enemy: BodyWounds; };
  /** Until when each fighter's step is a back-away (ms). */
  readonly backingUntil:Record<"hero"|"enemy",number>;
  /** Movement rework: a blade's closing step that chains into the next, and
   * the side of the line it keeps (null: none under way). */
  readonly bladeChain:Record<"hero"|"enemy",number|null>;
  /** Where each fighter's last dodge started (the roll's share of ESCAPE_ROLL.totalMeters). */
  readonly dodgeFrom:{hero:THREE.Vector3|null;enemy:THREE.Vector3|null};
  readonly kneelSeen:{ hero: boolean; enemy: boolean; };
  readonly lowSwings:{ hero: { count: number; at: number; }; enemy: { count: number; at: number; }; };
  /** A rolling archer readies its bow at `at` (ESCAPE_ROLL.riseIntoDraw). */
  rollRise:{id:"hero"|"enemy";at:number}|null;
  rollFacing:{id:"hero"|"enemy";yaw:number;ends:number;from?:number}|null;
  /** Owner (15 Dec): the way a dodge made with the intent to roll heads (the
   * roll carries on along it), by fighter. */
  readonly rollWay:{hero:THREE.Vector3|null;enemy:THREE.Vector3|null};
  /** The opening a roll deferred: the turn is not handed over (the reaction
   * phase's end) until it has been taken or has closed. */
  rolledOpening:{actorId:string;opensTick:number}|null;
  /** The phase held for a rolled fighter's opening (rolledOpeningHolds): the
   * reaction after a blow the hero rolled from, or the hero's own attack phase
   * when the opponent rolled from its blow mid-turn (its next action waits, as
   * the opponent's turn waits for the hero's). The same rule for both. */
  turnHeld:Presentation|null;
  rollCounterQueued:boolean;
  heroCounterWas:string;
  afterDodgeSpacing:{id:"hero"|"enemy";meters:number;speed:number;grazed:boolean;notBefore:number;
    cause:"dodge"|"miss"|"roll"}|null;
  afterMissClose:{id:"hero"|"enemy";notBefore:number}|null;
  readonly reflexStats:{ aimed: number; slipped: number; };
  /** The shot whose reflex was decided (once per flight). */
  reflexKey:string;
  /** The archer that missed may not make room before `until` (MISS_PUNISH_CONFIG). */
  missPin:{archer:"hero"|"enemy";until:number}|null;
  /** A charge after a miss: when it ends, the opening it may have earned. */
  /** A blade pressing an archer (pressIn): it ends at endsAt, then offers the
   * exposed opening if it is in reach while the archer holds the turn. */
  press:{id:"hero"|"enemy";why:string;endsAt:number;committed:boolean;followed?:boolean}|null;
  /** C6.6 6c: the fighter whose committed charge made the opening now open. */
  committedOpening:"hero"|"enemy"|null;
  /** A press decided, starting after the presser's reaction (considerPress). */
  pressQueued:{id:"hero"|"enemy";why:string;startAt:number;maxMeters:number;committed:boolean}|null;
  exposedWatch:{key:string;since:number|null;offered:boolean};
  readonly strideDodgeUntil:Record<"hero"|"enemy",number>;
  readonly strideSteps:Record<"hero"|"enemy",{dir:THREE.Vector3;meters:number;from:number;ms:number;done:number}|null>;
  /** A short step's end: the clip hands back to the guard as the body stops. */
  readonly shortStepEnds:{hero:number|null;enemy:number|null};
  /** R0 feel measurements (skinned Lab): defence response timelines and the
   * weapon-to-body gap at each melee impact. */
  readonly feelDefences:DefenceTimeline[];
  defenceLockUntil:number;
  /** R3: the last melee close (run and lunge split). */
  lastStrikePlan:(StrikeWarpPlan&{gap:number;stop:number})|null;
  readonly feelContacts:{attacker:string;moveId:string;gapMeters:number|null;atMs:number;
    separation?:number;clip?:string|null;clipSeconds?:number|null;motion?:string|null;
    plan?:Record<string,number>|null;root?:number|null;local?:Record<string,unknown>|null;track?:Record<string,unknown>;outcome?:Record<string,unknown>}[];
  // Phase 2: one contact per blow. The impact cue (due a moment after the
  // blow's tick) and the loop's resolution at that tick both record it, so
  // a blow resolved before its cue still has its weapon-to-body gap.
  contactKey:string;
  shotSnapshot:AimSnapshot | null;
  pendingSpatialImpact:SpatialImpact | null;
  followthroughAim:AimSnapshot | null;
  incomingProjectileId:string | null;
  interceptorProjectileId:string | null;
  pendingInterceptRelease:{ id:string; plan:InterceptionPlan } | null;
  lastClashTick:number;
  impactWorldPoint:THREE.Vector3 | null;
  readonly enemyBrain:EnemyCombatBrain;
  readonly stamina:FighterStamina;
  /** The hit the opponent has perceived (logged once). */
  perceivedHitKey:string|null;
  plannedEnemyDefense:DefenseIntent | null;
  /** C6.6 Phase 5: each fighter's bow, nocked and drawn or not (BowReadiness). */
  readonly bowReady:{ hero: BowReadiness; enemy: BowReadiness; };
  /** Since when the hero has aimed its shot (visible to the opponent). */
  heroAimSince:number | null;
  enemyIntent:string;
  presentation:Presentation;
  phaseAt:number;
  noticeUntil:number;
  enemyPauseUntil:number;
  lastMessage:string;
  /** A shot being drawn while held: since when, and when it is fully drawn. */
  heldDraw:HeldArrow | null;
  /** The hero's attack and hit a hold times (a release grades only that hit). */
  armedBeat:{startedTick: number; hitIndex: number} | null;
  /** The hold started or armed a swing: its release reports a beat or its absence. */
  swingHeld:boolean;
  /** An aimed move (free aim) is chosen in the hero's decision. */
  aimedMoveChosen:boolean;
  /** Pressed while the weapon is still on its way to the hand: it strikes with
   * that weapon once it is there (`tapped`: let go again meanwhile). */
  strikeWaits:{device: AimDevice; tapped: boolean} | null;
  /**
   * The opponent times its own beats by the same rule: it lets each blow go
   * at the beat, off by its precision against the move's window
   * (releaseErrorTicks, seeded).
   */
  enemyBeat:{key: string; at: number} | null;
  /** What of a body meets the ground, and how hard: a knockdown, a fall, a
   * roll and a corpse alike (BodyImpacts). */
  readonly bodyImpacts:{ hero: BodyImpacts; enemy: BodyImpacts; };
  /** Whether this dodge or jump has pushed off yet. */
  readonly pushedOff:{ hero: boolean; enemy: boolean; };
  /** C6.6: a fighter still staggered by a hit may not act yet (its reaction
   * plays out; LabActionStates). */
  heroWasRecovering:boolean;
  lastTellKey:string;
  chargedShotTick:number|undefined;
  /** The strike the hero is answering (its bar marks the result). */
  currentStrikeKey:string;
  /** The latest hit's weight (the review reads it). */
  lastHitWeight:{who: string; weight: HitWeight; moveId: string} | null;
  /** Heavy blows taken in a roll, shown as it comes up (staggerFrame). */
  /** When each fighter was last back on its feet after a knockdown (ms). */
  timesDown:{ hero: number; enemy: number; };
  /** How often each has played a kind of paired sequence in this fight, and the one under way. */
  timesPaired:Record<Id,Record<string,number>>;
  paired:Paired|null;
  staggerAfterRoll:Record<"hero"|"enemy",{blow:ReturnType<typeof blowDirection>|null;region:DamageBreakdown["actualRegionId"]}|null>;
  /** Crowd control: each body's ground radius from its widest torso sphere
   * (bodies change with each opponent; refreshed twice a second). */
  bodyRadiiAt:number;
  /** Audit: what the review metrics cost last frame, and the renderer's load. */
  metricsCost:{ ms: number; chars: number; };
  /** When the last arrow landed or missed (the stalker's opening). */
  lastArrowLandedAt:number;
  trackedStrikes:number;
  /** The weapon-to-body gap where the last sweep touched (m), and when. */
  sweepContactGap:{at: number; gap: number} | null;
  counterSweep:CounterSweep|null;
  sweep:Sweep;
  efforts:{ hero: FighterEffort; enemy: FighterEffort; };
  readonly spilled:{ hero: number; enemy: number; };
  swingMeters:{ hero: SwingMeter; enemy: SwingMeter; };
  /** The last melee contact: whose, when, its velocity (m/s, world: the
   * blow's direction comes from it) and its measured strength. */
  blowTravel:{by:"hero"|"enemy"; velocity:THREE.Vector3; drive:number; at: number} | null;
  /** Phase 6: each landed hit's target, checked once its push is over: did
   * it move the way the blow pushed (the log's "reaction check"). */
  readonly reactionChecks:{who: "hero" | "enemy"; at: number; from: THREE.Vector3; dir: Flat}[];
  readonly sweepStats:{contacts: number; misses: Record<string, number>; maxTrackedDeg: number; overAllowance: number};
  /** Each fighter's turning speed (rad/s), for turnStep. */
  readonly turnVelocity:Record<"hero" | "enemy", number>;
  /** Stances persist while they fit the current spacing and stamina. */
  readonly stances:Record<"hero" | "enemy", StanceId | null>;
  /**
   * Phase C: stances are continuous behaviours, never a pick at a hand-off.
   * The opponent's nature chooses again whenever its situation (the offer)
   * changes; the player's stays as chosen (any time, E or F) while it is
   * still offered, else the one that fits.
   */
  enemyStanceOfferKey:string;
  readonly tooTiredToKeep:Record<"hero" | "enemy", boolean>;
  /** Owner (16 Dec): when each fighter looks at the spacing again (ms), and
   * whether its opponent was moving at its last frame (a move it starts is
   * seen after this fighter's own reaction time, never at once). */
  readonly spacingLookAt:Record<"hero" | "enemy", number>;
  readonly opponentWasMoving:Record<"hero" | "enemy", boolean>;
  heroQueueWasOpen:string;
  /** When a perfect defence last slowed the fight (SLOW_MOTION_POLICY). */
  defenceSlowmoAt:number | null;
  violationsLast:number;
  trackNote:TrackNote;
  readonly bodyEffects:Record<"hero" | "enemy", BodyEffects>;
  /**
   * Owner log (16 Dec, softlock): the turn came back to the player while its
   * last swing still recovered; the HUD drawn then disabled the stances, and
   * nothing redrew it when the recovery ended, so every button stayed grey.
   * The HUD is redrawn whenever the player's choice opens or closes. With no
   * attack it can afford, it says a stance ends the turn.
   */
  decisionOpen:boolean;
  nextIntentRefresh:number;
  /** The release of the shot being planned (ms after its start). */
  shotReleaseMs:number|null;
  strayState:number;
  /** Phase 3b: the aim the resolver chose for the coming blow (rad, + to
   * the attacker's left of its target), applied while it turns freely. */
  strikeAim:{attacker:"hero"|"enemy";rad:number}|null;
  readonly intentStats:{ resolved: number; lineFits: number; aimed: number; queued: number; rejected: Record<string, number>; lines: Record<string, number>; };
  /** The clip each fighter swung last (resolveIntent: not twice running). */
  readonly lastSwing:{hero:string|null;enemy:string|null};
  /** Owner (24 Dec): a manual melee attack is never refused for distance.
   * Out of what its windup closes it swings where the body goes: its own
   * lunge, no run to the target, no turn after it. When that strike began. */
  freeSwingTick:number|null;
  /** When the hero's chase for its attack began (null: not chasing). */
  heroChaseSince:number | null;
  /** Phase C: when the opponent's brain looks at the fight again (ms). */
  enemyThinkAt:number;
  /** What it makes of the hero reeling or on the ground: decided once each
   * time, by its nature. */
  advantage:{readonly key: number; readonly press: boolean; readonly finish: boolean} | null;
  // A capture fixture can measure idle spacing, initial equipment and a held
  // draw before autonomous initiation. Defence, movement and the combat clock
  // remain live. Normal play and ordinary browser tests never enter this mode.
  readonly stagingCapture:boolean;
  /** Until when each is bent down for a weapon (ms), and what is asked of the
   * hero's hands while it is not yet free. */
  readonly pickingUp:Record<Id,number|null>;
  /** What each is reaching down for, for the log once it is over. */
  readonly reaching:Record<Id,CarryItem|null>;
  weaponWish:{to:"bow"|"sword";until:number}|null;
  /** The hero goes to its weapon and bends for it, until then at the latest (ms). */
  fetching:number|null;
  /** Sheathed until the fight opens, and again once it is won. */
  weaponsOut:boolean;
  /** The aim of the shot under way: how far it has followed its target, where
   * the archer's nerve moved it (null: not yet tried), the point under the
   * player's marker (its own aimed shots), and the point it comes to. */
  shotAim:{key:string;shift:THREE.Vector3;nerve:THREE.Vector3|null;mark:THREE.Vector3|null;point:THREE.Vector3}|null;
  /** Phase 3b: arrows fly where they were aimed when loosed (no homing);
   * the flight against the body's hit volumes decides. Why one missed. */
  arrowTargetAtShot:THREE.Vector3|null;
  /**
   * C6.6 Phase 5: what a defender can see of the current hit. The strike shows
   * when its motion starts (the attack's start, or the previous impact for a
   * later hit of a combination); where it is aimed shows at its tell, when the
   * defence window opens (the same moment the player's glint shows).
   */
  /** When the hero's held draw began (it shows from then: the shot it lets go
   * is seen drawn, not only from the let-go). */
  heldDrawShownAt:{since:number;startedTick:number}|null;
  /** After a feint, the opponent looks again at the real strike from here. */
  feintRecheck:{key:string;at:number;breakTick:number}|null;
  /** The opponent's own whiffed defence recovery (a press refused too early). */
  enemyDefenceLockUntil:number;
  /**
   * C6.6 Phase 5: counter windows. A good parry, a good or perfect dodge, or
   * a blow that missed opens one for the defender while the attacker
   * recovers (the rules core: COUNTER_WINDOW_TICKS). The player takes it with
   * a strike, the opponent by skill (profile counterTake) after its reaction delay.
   * Not guaranteed: it closes, the attacker may act first, and the counter
   * must reach (a dodge that carried the defender away may leave it short).
   */
  counterWindowSeen:string|null;
  counterRefusalSaid:string;
  enemyCounterAt:{key:string;at:number;take:boolean}|null;
  // Manual input is consumed only at fixed simulation boundaries. The session
  // still owns resources, hit timing, recovery, reaction windows and legality.
  preparing:number|null;
  sprinting:boolean;
  follow:{kind:Branch;until:number;weapon:string}|null;
  lastCut:string;
  chainUntil:number;
  airUntil:number;
  evadeUntil:number;
  guardKey:string;
  evadeWish:{jump:boolean;until:number;late?:boolean}|null;
  /** Owner (25 Dec): a body on the ground can be struck where a blow reaches
   * it; only while physics alone has it, nothing does. */
  readonly wasFloored:{ hero: boolean; enemy: boolean; };
  background:StrikeContext | null;
}
/** What a fight plays on: built once by main.ts, the same for every fight. */
export interface Fight{
  readonly duel:FightState;
  readonly page:GamePage;
  readonly reduceMotion:boolean;
  readonly scene:THREE.Scene;
  readonly camera:THREE.PerspectiveCamera;
  readonly renderer:THREE.WebGLRenderer;
  readonly arenaGround:{ height: (x: number, z: number) => number; };
  readonly arenaBare:{ height: (x: number, z: number) => number; };
  readonly labQuery:URLSearchParams;
  readonly skinnedActors:boolean;
  readonly hero:AnimatedWarrior;
  readonly enemy:AnimatedWarrior;
  readonly director:CombatCameraDirector;
  readonly viewScene:ViewScene;
  readonly movement:CombatMovementController;
  readonly legacyMotion:boolean;
  readonly manual:boolean;
  readonly hybrid:boolean;
  readonly sound:CombatAudio;
  readonly air:AirWake;
  readonly effects:CombatEffects;
  readonly blood:Blood;
  readonly projectiles:ProjectileClashEffects;
  readonly surfaceMarks:SurfaceMarks;
  readonly visualFeedback:CombatFeedback;
  readonly impactDirector:ImpactEffectDirector;
  readonly heroSocket:THREE.Vector3;
  readonly targetPoint:THREE.Vector3;
  readonly session:EncounterSession;
  readonly runtimeGuard:CombatRuntimeGuard;
  readonly combatLog:CombatEventLog;
  readonly defenseBuffer:BufferedDefense;
  readonly commandDeck:CombatCommandDeck;
  readonly heroHitVolumes:CombatHitVolumes;
  readonly enemyHitVolumes:CombatHitVolumes;
  readonly defenceShownAt:Map<string, number>;
  readonly aimCursor:AimCursor;
  readonly clashPoint:THREE.Vector3;
  readonly projectileTarget:THREE.Vector3;
  readonly LAB_SKILL:keyof typeof ENEMY_PROFILES;
  readonly HERO_NATURE:{ composure: number; reflex: number; aggression: number; reactionMs: number; insight: number; endurance: number; };
  readonly strike:StrikeGesture;
  readonly P3_ENEMY_MOVES:string[] | null;
  readonly LAB_TARGET_REGION:string | null;
  readonly opponentContact:OpponentContact;
  readonly dodges:WeakMap<object, DodgeThreat>;
  readonly bindUI:{ hide(): void; dispose(): void; show(c: BindContest, now: number, distance: number): void; };
  readonly binding:LiveBind;
  readonly slowmoOff:boolean;
  readonly fighters:{ hero: Fighter; enemy: Fighter; };
  readonly invariants:CombatInvariants;
  readonly drawOffsets:Map<AnimatedWarrior, DrawOffset>;
  readonly archerySkill:(id: "hero" | "enemy") => number;
  readonly heroStray:THREE.Vector3;
  readonly MELEE_TIMING_FROM_CLIP:boolean;
  readonly expectedClips:Map<string, string>;
  readonly chargePlans:Map<AnimatedWarrior, { moveId: string; plan: ChargePlan | null; until: number; }>;
  readonly runUps:Map<AnimatedWarrior, { speed: number; at: number; }>;
  readonly carriedSpeed:Map<AnimatedWarrior, number>;
  readonly desired:THREE.Vector3;
}
export const freshSweep = (): Sweep => ({key: "", samples: [], targetAtCommit: null, trackedDeg: 0, line: null, followed: 0, followAt: 0});
export const freshEfforts=()=>({hero:new FighterEffort(),enemy:new FighterEffort()});
export const freshMeters=()=>({hero:new SwingMeter(),enemy:new SwingMeter()});
export const freshTrackNote = (): TrackNote => ({key: "", sepAtCommit: null, leadMs: 0, moves: 0, late: false});
export const freshBodyEffects = (): BodyEffects => ({staggerUntil: -Infinity, offBalanceUntil: -Infinity, slow: null});
/** The state each fight starts from. (What is left out, main.ts keeps: it is built from the opponent or the arena.) */
export type FreshFight=Omit<FightState,"quality"|"arena"|"opponent"|"bossPhases"|"enemyBrain"|"stamina"|"lastMessage"|"strayState"|"stagingCapture">;
export function freshFight():FreshFight{
  return {
    announceOpponent:true,
    falling:{hero: null, enemy: null},
    groundedAt:0,
    slippedAt:{hero: 0, enemy: 0},
    limpSeen:{hero: null, enemy: null},
    airborne:null,
    controls:undefined,
    choreography:new SequencePlayer<CombatCue>(),
    runtimeFault:false,
    plans:{hero:null,enemy:null},
    tooTiredToPress:{hero:false,enemy:false},
    archerIdle:null,
    staminaSwing:{hero: -1, enemy: -1},
    wounds:{hero:new BodyWounds(),enemy:new BodyWounds()},
    backingUntil:{hero:0,enemy:0},
    bladeChain:{hero:null,enemy:null},
    dodgeFrom:{hero:null,enemy:null},
    kneelSeen:{hero:false,enemy:false},
    lowSwings:{hero:{count:0,at:-Infinity},enemy:{count:0,at:-Infinity}},
    rollRise:null,
    rollFacing:null,
    rollWay:{hero:null,enemy:null},
    rolledOpening:null,
    turnHeld:null,
    rollCounterQueued:false,
    heroCounterWas:"",
    afterDodgeSpacing:null,
    afterMissClose:null,
    reflexStats:{aimed:0,slipped:0},
    reflexKey:"",
    missPin:null,
    press:null,
    committedOpening:null,
    pressQueued:null,
    exposedWatch:{key:"",since:null,offered:false},
    strideDodgeUntil:{hero:-Infinity,enemy:-Infinity},
    strideSteps:{hero:null,enemy:null},
    shortStepEnds:{hero:null,enemy:null},
    feelDefences:[],
    defenceLockUntil:-Infinity,
    lastStrikePlan:null,
    feelContacts:[],
    contactKey:"",
    shotSnapshot:null,
    pendingSpatialImpact:null,
    followthroughAim:null,
    incomingProjectileId:null,
    interceptorProjectileId:null,
    pendingInterceptRelease:null,
    lastClashTick:0,
    impactWorldPoint:null,
    perceivedHitKey:null,
    plannedEnemyDefense:null,
    bowReady:{hero: new BowReadiness(), enemy: new BowReadiness()},
    heroAimSince:null,
    enemyIntent:"OBSERVING",
    presentation:"intro",
    phaseAt:labNow(),
    noticeUntil:0,
    enemyPauseUntil:0,
    heldDraw:null,
    armedBeat:null,
    swingHeld:false,
    aimedMoveChosen:false,
    strikeWaits:null,
    enemyBeat:null,
    bodyImpacts:{hero:new BodyImpacts(),enemy:new BodyImpacts()},
    pushedOff:{hero:false,enemy:false},
    heroWasRecovering:false,
    lastTellKey:"",
    chargedShotTick:undefined,
    currentStrikeKey:"",
    lastHitWeight:null,
    timesDown:{hero:0,enemy:0},
    timesPaired:{hero:{},enemy:{}},
    paired:null,
    staggerAfterRoll:{hero:null,enemy:null},
    bodyRadiiAt:-Infinity,
    metricsCost:{ms:0,chars:0},
    lastArrowLandedAt:-Infinity,
    trackedStrikes:0,
    sweepContactGap:null,
    counterSweep:null,
    sweep:freshSweep(),
    efforts:freshEfforts(),
    spilled:{hero:0,enemy:0},
    swingMeters:freshMeters(),
    blowTravel:null,
    reactionChecks:[],
    sweepStats:{contacts: 0, misses: {}, maxTrackedDeg: 0, overAllowance: 0},
    turnVelocity:{hero: 0, enemy: 0},
    stances:{hero: null, enemy: null},
    enemyStanceOfferKey:"",
    tooTiredToKeep:{hero: false, enemy: false},
    spacingLookAt:{hero: -Infinity, enemy: -Infinity},
    opponentWasMoving:{hero: false, enemy: false},
    heroQueueWasOpen:"",
    defenceSlowmoAt:null,
    violationsLast:0,
    trackNote:freshTrackNote(),
    bodyEffects:{hero: freshBodyEffects(), enemy: freshBodyEffects()},
    decisionOpen:false,
    nextIntentRefresh:0,
    shotReleaseMs:null,
    strikeAim:null,
    intentStats:{resolved:0,lineFits:0,aimed:0,queued:0,rejected:{} as Record<string,number>,
  lines:{} as Record<string,number>},
    lastSwing:{hero:null,enemy:null},
    freeSwingTick:null,
    heroChaseSince:null,
    enemyThinkAt:0,
    advantage:null,
    pickingUp:{hero:null,enemy:null},
    reaching:{hero:null,enemy:null},
    weaponWish:null,
    fetching:null,
    weaponsOut:false,
    shotAim:null,
    arrowTargetAtShot:null,
    heldDrawShownAt:null,
    feintRecheck:null,
    enemyDefenceLockUntil:-Infinity,
    counterWindowSeen:null,
    counterRefusalSaid:"",
    enemyCounterAt:null,
    preparing:null,
    sprinting:false,
    follow:null,
    lastCut:"",
    chainUntil:0,
    airUntil:0,
    evadeUntil:0,
    guardKey:"",
    evadeWish:null,
    wasFloored:{hero:false,enemy:false},
    background:null,
  };
}
