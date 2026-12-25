import {Footfalls} from "./effects/Footfalls";
import {Blood} from "./effects/Blood";
import {BodyImpacts} from "./effects/BodyImpacts";
import {FootDust} from "./effects/FootDust";
import {modeSelector,STICK_SPRINT,stickPace} from "./input/Hybrid";
import { DIRECT_CATALOG } from "./combat/direct-catalog";
import { DirectControls } from "./input/DirectControls";
import { branch, resolveBranch, type Branch } from "./input/DirectIntent";
import {poseProbe} from "./actors/BlendWorkerProbe";
import {RenderWarmup} from "./core/RenderWarmup";
import { DrawPose } from "./core/DrawPose";
import { FrameSummary, PerformanceHistory, type CostStage } from "./core/PerformanceHistory";
import { ShadowGrid } from "./core/ShadowGrid";
import { AdaptiveDisplay, DISPLAY_BUDGET, RenderMeter } from "./core/RenderPerformance";
import { PerformancePanel } from "./ui/PerformancePanel";
import { INTENT_TUNING, STRIKE_GOALS, resolveStrikeGoal, type CombatRead } from "@trilok/combat";
import {reachableSwings} from "./actors/LabBladeReach";
import {LiveBind} from "./combat/LiveBind";
import {bindPanel,bindKeys} from "./ui/BindPanel";
import {biteReaction,exchangeReaction} from "./combat/WeaponReaction";
import {WEAPON_WEAR,guardShare,isBroken,wear,type HeldItem} from "./combat/WeaponWear";
import type {SkinContact,WoundKind} from "./effects/SkinWounds";
import {contestGuard,contestSwings,swingDrive,swingImpulse,meetSwings,type SwingFrame,type WeaponSide} from "./combat/WeaponContest";
import {sweepContact,type DamageType,type MeleeContest} from "@trilok/combat";
import {GuardInterception} from "./combat/GuardInterception";
import {OpponentContact,permitHit} from "./combat/OpponentContact";
import {blowPower,blowType,isBlunt,type Striker} from "./combat/BlowPower";
import {STUCK,pulling,sticking,type Edge} from "./combat/StuckWeapon";
import {DISARM,armGivesOut,EXCHANGE,PICK_UP,SNATCH,snatchWay,tornOut,type CarryItem,type Held} from "./actors/WeaponCarry";
import {clearWalls} from "./combat/WallContact";
import {pointVelocity} from "./studio/PropCollisionShapes";
import {KNOCK,knockContact,strikeContact,SwingMeter,type StrikeFrame,type StrikeHit} from "./combat/WeaponSurfaces";
import {ArrowGuard,arrowLine,CounterSweep,DodgeThreat,KickFrame} from "./combat/ReactionContact";
import {resolveBladeSweep} from "./combat/BladeSweep";
import {contactTools} from "./ContactTools";
import * as THREE from "three";
import {
  aimBallisticAt, sampleTrajectory, effectsForAttack, gradeReactionV2,
  type DamageBreakdown,
  type ProjectileAttackGeometry,
  type InterceptionPlan,
  type ReactionResolution, type PendingCounter, type ProjectileClash,
  meleeExecution, MELEE_COUNTER_REACH_METERS, exposedReach, COUNTER_WINDOW_DAMAGE_SHARE, OPENING_CHAIN_LIMIT, meleeMissReason, MELEE_CONTACT_CONFIG, RANGED_CONTACT_LATE_TICKS, intentExecution, meleeIntent, resolveMeleeIntent, INTENT_CONFIG,
  type WeaponStyle, type AttackSpec, trackYaw, angleBetween, followStep,
  type MeleeMissReason, type SweepSample, type TrackingState, type V3, type PendingAttack,
  fairHitOffsets,
  gradeOffense, moveEffects, COUNTER_WINDOW_TICKS, type MoveEffectSpec,
} from "@trilok/combat";
import { MOVING_SHOT, movingShot, shotPlan, SHOT_TIMING, underDrawSpread } from "./combat/ShotTiming";
import { EnemyCombatBrain, ENEMY_PROFILES, STAMINA, takesAdvantage, isTemperament, COMPOSURE_UNDER_THREAT, composureShortfall, holdsVulnerableAimChance, flinchLatencyMs, releaseErrorTicks, seesThreat, PURSUIT, chargeChance, judgesInTime, STALK_COMMIT, catchMs, loweredCommitChance, readStamina, type BowRead, journaledBrain, threatPressure, PROTECTIVE_REFLEX, protectiveReflexChance, reflexCanAct, sampleNature, temperamentFor, type AIProfile, journalText, type DecisionJournal, type DefenderSight, type DefenseIntent } from "@trilok/combat-ai";
import { SequencePlayer } from "@trilok/choreography";
import { arenaRelief } from "./world/terrain";
import { ARENA_PLINTH, createArena, testRelief, type ArenaInstance, type ArenaQuality } from "./world/arena";
import { createAnimatedWarrior, type AnimatedWarrior, type Motion } from "./actors/AnimatedWarrior";
import {armStrength, blowShare, BODY_CONDITION, BREATH_COST, BodyWounds, lameSpeed, nerveLeft, SOUND_BODY, swingInjury, woundStray, type BodyCondition} from "./combat/BodyCondition";
import {roomBefore, runDodgeKind, runJumpKind, takeoff, TRAVERSAL} from "./movement/Traversal";
import { FighterStamina, WINDED } from "./combat/FighterStamina";
import type { StrikeWarpPlan } from "./actors/LabRootMotion";
import { LAB_MAX_CLOSE_SPEED } from "./actors/LabRootMotion";
import { createSkinnedWarrior, PROXY_HEIGHT_METERS, type DodgeTravel, type SkinnedWarrior } from "./actors/SkinnedWarrior";
import { POSE_LAYER_CONFIG } from "./actors/PoseLayers";
import { bodyLimits, turnStep, turnTimeMs, type BodyLimits } from "./movement/FighterBody";
import { LAB_PLAYER_LOOK, labCarriedDefenses, labDiscipline, meleePace, labEnemyEquipment, labHeldWeaponName, labOpponentStats, rollLabOpponent, type LabFighterLook } from "./actors/LabOpponents";
import { createPreviewEncounter, PREVIEW_CATALOG } from "./combat/preview-encounter";
import { arrowVisualScale } from "./effects/ArrowVisual";
import {JUMP_ARC,type JumpFlight} from "./actors/JumpArc";
import {CONTROLLER,supportHeight} from "./movement/CollideAndSlide";
import {LANDING,dropOf,fallHarm,landingFor,meansToDrop} from "./movement/Landing";
import { nextOnWay, walkable } from "./movement/Route";
import { configureLabClock, setLiveControlsClock, DrawClock, SIM_STEP_MS, setLabTick, reanchorLabClock, labFixedStepMs, labFrame, labNow, labReview, labSlowMotion, labTimeScale } from "./core/LabClock";
import { CombatEventLog } from "./combat/CombatEventLog";
import { nextLookMs, pauseAfterMoveMs, archerMove, bladeMove, forwardDodgeDeg, SPACING } from "./combat/SpacingBrain";
import { gradeAlong, slopeEffort, slopeSlide } from "./movement/Slope";
import { ARENA_OUTSKIRTS_METERS, CombatSpacing, ESCAPE_INSIDE_METERS, ESCAPE_ROOM_CONFIG, LAB_ARENA, escapeRoom, STALK_CONFIG, escapePlan, stalkStep, spacingBand, type SpacingClass } from "./movement/CombatSpacing";
configureLabClock(location.search, navigator.webdriver === true);
import { defenceLatencies, segmentSphereGap, type DefenceTimeline } from "./actors/LabFeelProbe";
import { planDodge } from "./actors/StrikeLine";
import {FighterEffort,swingTimes,type SwingEffort,type EffortIntent} from "./combat/FighterEffort";
import { BODY_IMPACT, blowImpulse, bodyImpact, type BodyImpactResult, STEP_ROOM_SHARE } from "./combat/BodyImpact";
import { chooseEvasion, EVASION_CONFIG, evasionRead, JUMP_ABILITY, jumpTier, type EvasionOption, type EvasionWay } from "./actors/Evasion";
import { CombatCameraDirector, type CameraShot } from "./camera/CombatCameraDirector";
import { CombatEffects,guardMaterial,bodyMaterial } from "./effects/CombatEffects";
import { digsIn, ProjectileClashEffects } from "./effects/ProjectileClashEffects";
import { SurfaceMarks } from "./effects/SurfaceMarks";
import { arrowWoundLifetime } from "./effects/ArrowWoundLifetime";
import { CombatFeedback } from "./feedback/CombatFeedback";
import { ImpactEffectDirector, type ImpactVisualContext } from "./feedback/ImpactEffectDirector";
import { CombatAudio } from "./feedback/CombatAudio";
import { ARCHERY_REACTION, SWORD_RIPOSTE_COUNTER, archeryAttackAt, archeryAttackFor, type CombatCue } from "./combat/sequences";
import { FEINT_CONFIG, LAB_CHARGES, LAB_CLIPS, LAB_SHORT_DODGES, LAB_TRAVERSAL, strikesLeft } from "./actors/SkinnedWarriorMotions";
import {firstGroundContact} from "./combat/ArrowGround";
import { drawnFlight, ARROW_FLIGHT_CONFIG, arrowReleaseMs, defaultDrawOffset, type DrawOffset } from "./combat/ArrowFlight";
import { presentationForAttack, retimePresentation } from "./combat/attack-presentation";
import {WakeBudget} from "./effects/WakeBudget";
import { AirWake } from "./effects/AirWake";
import { groundNormal } from "./actors/GroundIK";
import { ContactPose,holdMs } from "./feedback/ContactPose";
import {clearView,type ViewScene} from "./camera/ViewClearance";
import { BufferedDefense, defenseOpeningTick } from "./combat/BufferedDefense";
import { BOW_READINESS, HeldArrow, BowReadiness, bowPace, isReadying, type BowReadinessState } from "./combat/BowReadiness";
import { chooseStance, STANCES, stanceOptions, type StanceEffect, type StanceId } from "./combat/TurnStance";
import { type FighterEvent, FIGHTER_STATE_RULES, reeling } from "./combat/FighterStates";
import { type FallId, KNOCKDOWN, fallFor, fitsRoom } from "./combat/Knockdown";
import { Fighter } from "./combat/Fighter";
import { attackTimeline, defenceTimeline, reactionTimeline, type ActionSpec, type ActionTag } from "./combat/ActionTimeline";
import { CombatInvariants } from "./combat/CombatInvariants";
import { hitWeight, strikeHitWeight, superArmour, HEAVY_MOVE_COST, type HitWeight } from "./combat/HitReactions";
import { ARMOUR_RECOIL, CAMERA_PUNCH, defenceSlowMotionAllowed, GUARD_FEEL, HIT_FLASH, IMPACT_FEEL, IMPACT_SLOWMO, RANGED_FEEL_SHARE, knockbackTarget, SLOW_MOTION_POLICY } from "./combat/ImpactFeel";
import { HIT_DIRECTION_CONFIG, angleDeg, blowDirection, type Flat } from "./combat/HitDirection";
import { CombatRuntimeGuard, ENEMY_PAUSE_DEADLINE_MS, type RuntimeSnapshot } from "./combat/CombatRuntimeGuard";
import { EncounterSession } from "./combat/EncounterSession";
import { BossPhaseDirector, RAKSHASA_PHASES, type BossPhase } from "./combat/BossPhaseDirector";
import { CombatCommandDeck } from "./ui/CombatCommandDeck";
import {
  CombatHitVolumes, type AimSnapshot, type SpatialImpact,
} from "./combat/CombatHitVolumes";
import { AimCursor, StrikeGesture, assistAim, type AimDevice } from "@trilok/input";
import { BrowserAimInput } from "./input/BrowserAimInput";

import { BODY_COLLISION, BODY_TRACKING, CombatMovementController, carriedRunMs } from "./movement/CombatMovementController";
import { getBuildIdentity, compactBuildLabel, formatBuildReport } from "./build-info";
import "./style.css";

const buildIdentity = getBuildIdentity();
const host = document.querySelector<HTMLDivElement>("#app");
if (!host) throw new Error("Missing application element.");
host.innerHTML = [
  '<main class="game"><div id="viewport" class="viewport"></div><div class="vignette"></div>',
  '<header class="top"><div class="brand-stack"><div class="brand">✦ <strong>TRILOK</strong><span id="playable-version"></span></div>',
  '<div class="header-links"><details class="build-picker"><summary id="build-summary" aria-label="Show build version and commit details"></summary>',
  '<div class="build-popover"><div class="build-field"><b>PLAYABLE</b><span id="build-playable"></span></div>',
  '<div class="build-field"><b>COMBAT CORE</b><span id="build-core"></span></div>',
  '<div class="build-field"><b>CHANNEL</b><span id="build-channel"></span></div>',
  '<div class="build-field"><b>COMMIT</b><code id="build-commit"></code></div>',
  '<div class="build-field"><b>BUILT (UTC)</b><span id="build-time"></span></div>',
  '<div class="build-field"><b>BUILD ID</b><code id="build-id"></code></div>',
  '<div class="build-actions"><button type="button" id="copy-build">COPY DETAILS</button><a href="/build-info.json" target="_blank" rel="noopener noreferrer">MANIFEST</a></div>',
  '</div></details><a id="character-studio-link" class="lab-link" href="/studio/" aria-label="Open Character Studio">✦ CHARACTER STUDIO</a></div></div>',
  '<div class="tools"><span id="fps">— FPS</span><button id="quality" type="button" aria-label="Toggle graphics quality">⚙ HIGH</button>',
  '<button id="combat-log" type="button" aria-label="Download the combat event log (Shift+L)" title="Download the combat event log (Shift+L)">LOG</button>',
  '<button id="audio" aria-label="Toggle sound">♫</button></div></header>',
  '<div class="location">ARANYA · THE FORGOTTEN SHRINE</div>',
  '<section class="enemy"><div>RAKSHASA <small>THE GUARDIAN · HFSM + UTILITY AI</small></div><div id="boss-phase-name" class="boss-phase-name" role="status">PHASE I · SENTINEL</div><div class="bar"><span id="enemy-bar"></span></div><div class="stamina-track" title="Stamina (temporary)"><span id="enemy-stamina"></span></div><p id="enemy-hp"></p><p id="enemy-energy"></p><p id="enemy-weapon"></p><p id="enemy-intent"></p><p id="enemy-wounds"></p></section>',
  '<section id="boss-transition" class="boss-transition" role="status" aria-live="assertive" aria-atomic="true" hidden><small id="boss-transition-index">PHASE II</small><b id="boss-transition-name">VEIL OF DECEIT</b><p id="boss-transition-subtitle"></p></section>',
  '<div id="feedback" class="feedback" role="status" aria-live="polite"></div>',
  '<section class="command-panel" aria-label="Combat command deck">',
  '<div class="command-heading"><span class="command-ornament">✦</span><div><b>CHOOSE YOUR INTENT</b><small>THE WARRIOR’S DECREE</small></div><span class="command-key">Q · CYCLE</span></div>',
  '<div id="move-deck" class="move-deck" role="group" aria-label="Strike goals"></div>',
  '<div id="aim-controls" class="aim-controls"><span id="aim-instructions">MOVE CROSSHAIR · CLICK OR FIRE</span>',
  '<span id="aim-armor-hint" role="status"></span></div><span id="move-hint"></span></section>',
  '<div id="aim-marker" class="aim-marker" aria-hidden="true"><span>⊕</span><small id="aim-marker-label"></small></div>',
  '<footer class="hud"><section class="hero"><div class="sigil">✶</div><div class="hero-info"><strong>TRIAL WARRIOR</strong><small>THE WAYFARER · ARMS <span class="weapon-keys">[1 / 2]</span></small>',
  '<div id="weapon-deck" class="weapon-deck" role="group" aria-label="Equipped arms"></div>',
  '<div class="bar hero-bar"><span id="hero-bar"></span></div><div class="stamina-track" title="Stamina (temporary)"><span id="hero-stamina"></span></div><p id="hero-hp"></p>',
  '<p id="hero-wounds"></p><p id="hero-chain"></p><div class="energy-info"><b id="hero-energy-label">ENERGY</b><span id="actions-left"></span></div>',
  '<div class="energy-track"><span id="hero-energy-bar"></span></div></div></section>',
  '<div class="actions"><button id="attack" class="primary">➶ <span>STRIKE<small>SPACE</small></span></button>',
  '<button id="react">✦ <span>PARRY<small>P</small></span></button>',
  '<button id="dodge">↝ <span>DODGE<small>D</small></span></button>',
  '<button id="stance-toggle">✓ <span><b id="stance-main">STANCE</b><small>E</small></span></button>',
  '<button id="alt-stance">⇄ <span><b id="stance-alt">STANCE</b><small>F</small></span></button>',
  '<button id="restart">↻ <span>RESTART<small>R</small></span></button></div></footer>',
  '<aside class="status"><b id="phase">THE DUEL BEGINS</b><span id="message">Select STRIKE to begin.</span></aside>',
  '<div id="loading" class="loading">✦ <span>ENTERING THE SHRINE</span></div>',
  '<div id="actor-status" class="actor-status" role="status" hidden></div>',
  '<section id="runtime-fault" class="runtime-fault" role="alert" hidden><div class="fault-panel"><b>COMBAT INTERRUPTED</b><p id="fault-description">A recoverable game error occurred.</p><small>The fight is paused to protect combat state. Restart the encounter or copy a local diagnostic report.</small><div class="fault-actions"><button id="fault-restart" type="button">RESTART ENCOUNTER</button><button id="fault-copy" type="button">COPY DIAGNOSTICS</button></div></div></section></main>',
].join("");

function query<T extends HTMLElement>(selector: string): T {
  const result = host!.querySelector<T>(selector);
  if (!result) throw new Error("Missing element " + selector);
  return result;
}
query<HTMLElement>("#playable-version").textContent =
  "COMBAT ARENA · V" + buildIdentity.playableVersion;
query<HTMLElement>("#build-summary").textContent = compactBuildLabel(buildIdentity);
query<HTMLElement>("#build-playable").textContent = "v" + buildIdentity.playableVersion;
query<HTMLElement>("#build-core").textContent = "v" + buildIdentity.combatEngineVersion;
query<HTMLElement>("#build-channel").textContent = buildIdentity.channel;
query<HTMLElement>("#build-commit").textContent = buildIdentity.commitSha;
query<HTMLElement>("#build-time").textContent = buildIdentity.builtAtUtc;
query<HTMLElement>("#build-id").textContent = buildIdentity.buildId;
const copyBuildButton = query<HTMLButtonElement>("#copy-build");
copyBuildButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(formatBuildReport(buildIdentity));
    copyBuildButton.textContent = "COPIED";
  } catch {
    copyBuildButton.textContent = "COPY UNAVAILABLE";
  }
});
const viewport = query<HTMLDivElement>("#viewport");
const qualityButton = query<HTMLButtonElement>("#quality");
const attackButton = query<HTMLButtonElement>("#attack");
const parryButton = query<HTMLButtonElement>("#react");
const dodgeButton = query<HTMLButtonElement>("#dodge");
const moveDeckRoot = query<HTMLElement>("#move-deck");
const weaponDeckRoot = query<HTMLElement>("#weapon-deck");
const moveHint = query<HTMLElement>("#move-hint");
const aimControls = query<HTMLElement>("#aim-controls");
const aimArmorHint = query<HTMLElement>("#aim-armor-hint");
const aimMarker = query<HTMLElement>("#aim-marker");
const aimMarkerLabel = query<HTMLElement>("#aim-marker-label");
const stanceButton = query<HTMLButtonElement>("#stance-toggle");
const altStanceButton = query<HTMLButtonElement>("#alt-stance");
const stanceMainLabel = query<HTMLElement>("#stance-main"), stanceAltLabel = query<HTMLElement>("#stance-alt");
const heroEnergyBar = query<HTMLElement>("#hero-energy-bar");
const heroEnergyLabel = query<HTMLElement>("#hero-energy-label");
const enemyEnergyLabel = query<HTMLElement>("#enemy-energy");
const enemyWeaponLabel = query<HTMLElement>("#enemy-weapon");
const enemyWoundsLabel = query<HTMLElement>("#enemy-wounds");
const heroWoundsLabel = query<HTMLElement>("#hero-wounds");
const enemyIntentLabel = query<HTMLElement>("#enemy-intent");
const bossPhaseName=query<HTMLElement>("#boss-phase-name");
const bossTransition=query<HTMLElement>("#boss-transition");
const bossTransitionIndex=query<HTMLElement>("#boss-transition-index");
const bossTransitionName=query<HTMLElement>("#boss-transition-name");
const bossTransitionSubtitle=query<HTMLElement>("#boss-transition-subtitle");
const actionsLeftLabel = query<HTMLElement>("#actions-left");
const restartButton = query<HTMLButtonElement>("#restart");
const audioButton = query<HTMLButtonElement>("#audio");
const fpsDisplay = query<HTMLElement>("#fps");
const phaseDisplay = query<HTMLElement>("#phase");
const messageDisplay = query<HTMLElement>("#message");
const heroHp = query<HTMLElement>("#hero-hp");
const enemyHp = query<HTMLElement>("#enemy-hp");
const heroBar = query<HTMLElement>("#hero-bar");
const enemyBar = query<HTMLElement>("#enemy-bar");
/** B: stamina's readout. Temporary (owner): the body should carry it
 * (breathing, a stoop, slower moves); remove these two once it reads. */
const staminaBars = {hero: query<HTMLElement>("#hero-stamina"), enemy: query<HTMLElement>("#enemy-stamina")};
const feedback = query<HTMLElement>("#feedback");
const heroChain=query<HTMLElement>("#hero-chain");
const loading = query<HTMLElement>("#loading");
const loadingText = query<HTMLElement>("#loading span");
const runtimeFaultPanel = query<HTMLElement>("#runtime-fault");
const actorStatus = query<HTMLElement>("#actor-status");
/** Says while the characters load, and why if one can't (the fight goes on
 * with the placeholder body, never silently). */
/** C6.6: the battle opens only once the fighters' own bodies are built and
 * their clips loaded (the placeholder bodies are never shown while they
 * load). A failed build, or a wait past this long, opens the fight with the
 * placeholder and says why in the status line. */
const CHARACTER_WAIT_MS = 90_000;
let charactersWaitSince = labNow();
let battleOpenedAfterMs: number | null = null;
/** The opponent is named when the first turn opens. */
let announceOpponent = true;
function charactersReady(now: number): boolean {
  if (!skinnedActors) return true;
  const bodies = [skinned(hero)!, skinned(enemy)!];
  if (bodies.some(b => b.buildFault || b.clipFault)) return true;
  if (bodies.every(b => b.presentReady)) return true;
  return now - charactersWaitSince > CHARACTER_WAIT_MS;
}
function updateActorStatus(): void {
  if (!skinnedActors) return;
  const bodies = [skinned(hero)!, skinned(enemy)!];
  const fault = bodies.map(b => b.buildFault).find(Boolean);
  const clipFault = bodies.map(b => b.clipFault).find(Boolean);
  // Say what is actually on screen: the placeholder only while a body is
  // not built; a built body still fetching animations is not a placeholder.
  const text = fault ? "Character model failed to load (placeholder shown): " + fault :
    clipFault ? "Some character animations failed to load: " + clipFault :
    bodies.every(b => b.presentReady) || presentation === "intro" ? "" :
    bodies.some(b => !b.skinnedReady) ? "Character model still loading (placeholder shown)." :
    "Loading character animations…";
  if (actorStatus.textContent !== text) actorStatus.textContent = text;
  actorStatus.hidden = !text;
  actorStatus.classList.toggle("is-fault", !!fault);
}
const faultDescription = query<HTMLElement>("#fault-description");
const faultRestartButton = query<HTMLButtonElement>("#fault-restart");
const faultCopyButton = query<HTMLButtonElement>("#fault-copy");

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const c63GameplayReview=new URLSearchParams(location.search).has("c63-gameplay-metrics");
let quality: ArenaQuality = /Android|iPhone|iPad/i.test(navigator.userAgent) ? "low" : "high";
qualityButton.textContent = "⚙ " + (quality === "high" ? "HIGH" : "MOBILE");
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ca497);
scene.fog = new THREE.FogExp2(0x8ca497, 0.0095);
const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 220);
const renderer = new THREE.WebGLRenderer({ antialias: quality === "high", powerPreference: "high-performance" });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.45;
viewport.appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xc5dced, 0x314337, 2.1));
scene.add(new THREE.AmbientLight(0xacc7ae, 0.2));
const sun = new THREE.DirectionalLight(0xffd8a0, 3.5);
sun.position.set(-23, 31, 19);
sun.target.position.set(0, 0, 0);
scene.add(sun, sun.target);
/**
 * Owner (18 Dec: "our character model needs shadow"; real-time light and
 * shadow on phones too, no blob). The sun's shadow covers the fight, not
 * the whole arena: a box `halfMeters` either side of the fighters' midpoint
 * (plus `spreadShare` of their separation, at most `maxHalfMeters`),
 * following them, so the map's texels go where the bodies are (the old
 * 46 m box spread 2048 texels over the whole arena). HIGH: 2048 soft;
 * MOBILE: 1024 plain filtering. Sustained real frame pressure can reduce
 * either map to 512, independently of the simulation step.
 */
const SHADOW_CONFIG = { halfMeters: 6, spreadShare: .6, maxHalfMeters: 14, stepMeters: 1,
  // Small: larger, the shadow began 3-4 cm off the feet and they looked to float.
  bias: -0.0001, normalBias: 0.01 };
const SUN_OFFSET = sun.position.clone();
let shadowHalf = 0;
const display = new AdaptiveDisplay();
const meter = new RenderMeter();
const drawClock = new DrawClock();
const perfHistory = new PerformanceHistory();
const pacing=new FrameSummary();
const warmup=new RenderWarmup();
const markCost = (stage: CostStage):void => perfHistory.mark(stage);
// Three updates scene matrices before scene.onBeforeRender, then builds the
// visible list, submits shadows and resets its counters for the main pass.
scene.onBeforeRender=()=>{
  // Three has propagated the final (possibly interpolated) bone matrices.
  contactOverlay?.drawBody(skinned(hero)?.selfCollision,skinned(enemy)?.selfCollision);
  markCost("renderList");
};
// Break down main-pass submission only during explicit DEV capture.
const direct=renderer.renderBufferDirect;
const profileDirect:typeof direct=(view,world,geometry,material,object,group)=>{
  const equipment=object.userData.labEquipment===true;
  perfHistory.direct(material.uuid,equipment);
  if(!perfHistory.submitting) return direct.call(renderer,view,world,geometry,material,object,group);
  markCost(equipment ? "equipmentDraw" : (object as THREE.SkinnedMesh).isSkinnedMesh ? "skinDraw" :
    material.transparent ? "transparentDraw" : "opaqueDraw");
  direct.call(renderer,view,world,geometry,material,object,group);
  markCost("submit");
};
const renderShadows=renderer.shadowMap.render.bind(renderer.shadowMap);
renderer.shadowMap.render=(lights,world,view)=>{
  if(!perfHistory.recording) return renderShadows(lights,world,view);
  const before=renderer.info.render, calls=before.calls, triangles=before.triangles;
  markCost("shadowPass");
  renderShadows(lights,world,view);
  perfHistory.shadows(before.calls-calls,before.triangles-triangles);
  markCost("mainSetup");
};
scene.onAfterRender=()=>markCost("renderEnd");

function applyResolution(): void {
  const ratio = Math.min(devicePixelRatio || 1, DISPLAY_BUDGET[quality].maxRatio);
  renderer.setPixelRatio(ratio * display.scale);
}
function applyQuality(): void {
  const high = quality === "high";
  applyResolution();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = true;
  renderer.shadowMap.type = high && !display.fallback ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  sun.castShadow = true;
  const size = display.fallback ? DISPLAY_BUDGET.fallbackShadow : DISPLAY_BUDGET[quality].shadow;
  sun.shadow.mapSize.set(size, size);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 90;
  sun.shadow.bias = SHADOW_CONFIG.bias;
  sun.shadow.normalBias = SHADOW_CONFIG.normalBias;
  sun.shadow.map?.dispose();
  sun.shadow.map = null;
  shadowHalf = 0;
  renderer.shadowMap.needsUpdate = true;
}
/** The sun's shadow box over the fight this frame (SHADOW_CONFIG). */
const shadowGrid = new ShadowGrid(SUN_OFFSET);
function followShadow(): void {
  const c = SHADOW_CONFIG;
  // DrawPose changes local matrices for the draw only. Both roots are in scene space.
  if(hero.root.matrixAutoUpdate) hero.root.updateMatrix();
  if(enemy.root.matrixAutoUpdate) enemy.root.updateMatrix();
  const mid=shadowGrid.center(hero.root.matrix,enemy.root.matrix,c,sun.shadow.mapSize.x);
  const half=shadowGrid.half;
  if (half !== shadowHalf) {
    shadowHalf = half;
    const cam = sun.shadow.camera;
    cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half;
    cam.updateProjectionMatrix();
  }
  sun.target.position.copy(mid);
  sun.position.copy(mid).add(SUN_OFFSET);
  sun.target.updateMatrixWorld();
}
applyQuality();

/** The arena's ground: level in the middle with a mound, a terrace and a
 * hollow around it (arenaRelief). `?lab-ground=flat` levels it, `uneven`
 * covers it in bumps (reviews). */
const LAB_GROUND = new URLSearchParams(location.search).get("lab-ground");
const LAB_GROUND_RELIEF = LAB_GROUND === "flat" ? undefined : LAB_GROUND === "uneven" ? testRelief : arenaRelief;
const LAB_GROUND_OPTIONS = {relief: LAB_GROUND_RELIEF, stones: LAB_GROUND === null};
let arena: ArenaInstance = createArena(119, quality, LAB_GROUND_OPTIONS);
/** What the fighters' feet stand on: the surface drawn (GroundIK). */
const arenaGround = {height: (x: number, z: number) => arena.groundHeight(x, z)};
/** What a body can stand on under a point, its feet at `feet`: the ground,
 * or a stone's top it has reached. */
const support = (x: number, z: number, feet: number) => supportHeight({solids: arena.solids, ground: arenaBare, bounds: null}, x, z, feet);
const arenaBare = {height: (x: number, z: number) => arena.bareHeight(x, z)};
/** A body off the ground without a jump (it went over an edge). */
const falling: Record<"hero" | "enemy", {mps: number; meant?: boolean; limpAt?: number} | null> = {hero: null, enemy: null};
let groundedAt = 0;
/** Each fighter's height: on the ground under it, in its jump's flight
 * (JumpFlight), or falling, with gravity, to what is below. A limp body is
 * followed once a frame, before it is posed (`limps`): moved after that, its
 * root dragged the pose just laid on it along. */
function followGround(limps = false): void {
  const now = labNow(), dt = Math.min(.05, Math.max(0, now - groundedAt) / 1000);
  groundedAt = now;
  if (airborne && now - airborne.at >= airborne.flight.landSeconds * 1000) {
    const { flight } = airborne, end = flight.landSeconds, mps = (flight.height(end - .03) - flight.height(end)) / .03;
    airborne = null;
    landed("hero", mps, now, false, true);
  }
  for (const id of ["hero", "enemy"] as const) {
    const actor = id === "hero" ? hero : enemy, p = actor.root.position;
    const limp = skinned(actor)?.limp;
    if (limp) { slippedAt[id] = falling[id]?.mps ?? slippedAt[id]; falling[id] = null; if (limps) followLimp(id, limp, now, dt); continue; }
    if (id === "hero" && airborne) { p.y = airborne.from + jumpHeight(airborne, now); falling.hero = null; continue; }
    const under = support(p.x, p.z, p.y);
    if (!falling[id] && p.y - under > CONTROLLER.snap && dt > 0) {
      falling[id] = {mps: 0};
      const ms = Math.sqrt(2 * (p.y - under) / JUMP_ARC.gravity) * 1000;
      skinned(actor)?.offGround(ms);
      if (p.y - under > DROP_SHOWN_METERS) dropOff(id, ms, now, falling[id]!);
    }
    const f = falling[id];
    if (f) {
      f.mps += JUMP_ARC.gravity * dt; p.y -= f.mps * dt;
      // A slip: from here physics has the body, and the ground.
      if (f.limpAt !== undefined && now >= f.limpAt && skinned(actor)?.fallLimp()) continue;
      if (p.y > under) continue;
      falling[id] = null; p.y = under; landed(id, f.mps, now, false, f.meant); continue;
    }
    // Up a step at a body's pace (a slope is slower than that).
    p.y = under > p.y && p.y > under - CONTROLLER.step - 1e-6 ? Math.min(under, p.y + CONTROLLER.riseMps * dt) : under;
  }
}
/** From this high a step off an edge shows a fall (m). */
const DROP_SHOWN_METERS = 1;
/** How much of a slip's fall the body still fights, before physics has it. */
const SLIP_FLAIL = .45;
/** Off an edge: on purpose it goes down legs first, to land and roll; slipped
 * or knocked off it flails, and physics takes it down (`meansToDrop`). */
function dropOff(id: "hero" | "enemy", ms: number, now: number, fall: NonNullable<typeof falling.hero>): void {
  const actor = id === "hero" ? hero : enemy, body = skinned(actor), state = fighters[id].state;
  const speed = movement.speedOf(actor.root, now), way = movement.velocityOf(actor.root).setY(0).normalize(), yaw = actor.root.rotation.y;
  const carried = ["carried", "knockback"].includes(movement.activity(actor.root) ?? "");
  fall.meant = meansToDrop(!reeling(state) && !carried && state !== "attacking" && state !== "down", speed, way.x * Math.sin(yaw) + way.z * Math.cos(yaw));
  combatLog.add(now, "move", id, `${fall.meant ? "drops" : "slips"} off an edge at ${speed.toFixed(1)} m/s, ${Math.round(ms)} ms to the ground`);
  if (!body || body.floored || state === "down") return;
  const event: [FighterEvent, Parameters<typeof fighterEvent>[3]] = fall.meant ? ["defend", defenceTimeline("dodge", ms, 0, ["evade"])] : ["knockdown", reactionTimeline("heavy")];
  if (!fighterEvent(actor, event[0], now, event[1])) return;
  if (!fall.meant) {
    fall.limpAt = now + ms * SLIP_FLAIL;
    movement.handOver(actor.root, speed, now);
    body.reactWith(LAB_TRAVERSAL.fall.slip);
    body.hitWeight("heavy");
    actor.play("hit_heavy");
    return;
  }
  if (id === "hero") defenceLockUntil = airUntil = now + ms;
  body.traverse(LAB_TRAVERSAL.fall.air, 1, 0);
  body.suppressDodgeTravel();
  actor.play("dodge");
}
/** The jump's height (m from where it left). Past an edge the leap is over
 * and the body goes down as off any drop, its own clip's rise behind it. */
function jumpHeight(jump: NonNullable<typeof airborne>, now: number): number {
  const t = (now - jump.at) / 1000, { flight } = jump, height = flight.height(t);
  if (!jump.drops && height < -.25 && flight.base(flight.landSeconds) < -DROP_SHOWN_METERS) {
    jump.drops = true;
    const body = skinned(hero);
    body?.traverse(LAB_TRAVERSAL.fall.air, 1, 0);
    body?.suppressDodgeTravel();
    hero.play("dodge");
  }
  return jump.drops ? height : flight.base(t);
}
/** Physics alone has the body: its actor goes where it goes, the ground
 * hurts it by the speed it meets it at, and at rest it gets up from how it
 * lies (or does not). */
const slippedAt: Record<"hero" | "enemy", number> = {hero: 0, enemy: 0};
/** Of the hips' way down, what they would sink on level ground too (m). */
const LYING_DROP = .5;
const limpSeen: Record<"hero" | "enemy", {over: number; landed: boolean; from?: number} | null> = {hero: null, enemy: null};
function followLimp(id: "hero" | "enemy", limp: NonNullable<SkinnedWarrior["limp"]>, now: number, dt: number): void {
  const actor = id === "hero" ? hero : enemy, p = actor.root.position;
  let seen = limpSeen[id];
  if (!seen) {
    seen = limpSeen[id] = {over: Math.max(.2, limp.at.y - p.y), landed: false};
    // (How high a slip's fall began, by the speed it already has.)
    if (slippedAt[id]) seen.from = limp.at.y + slippedAt[id] ** 2 / (2 * JUMP_ARC.gravity);
    slippedAt[id] = 0;
    // What its root still had to go is the body's own speed now: carried on
    // under a body already lying, it shook it (owner, 25 Dec).
    movement.handOver(actor.root, 0, now);
    movement.clearBodyRadius(actor.root);
    if (limp.fell) combatLog.add(now, "move", id, `goes over the edge: physics has the body, ${(limp.at.y - arena.groundHeight(limp.at.x, limp.at.z)).toFixed(1)} m up`);
  }
  if (!limp.fell) return;
  // (Its hips come down on it: from standing height to lying.)
  seen.over = Math.max(.12, seen.over - 1.2 * dt);
  movement.place(actor.root, limp.at.x, limp.at.z);
  p.y = Math.max(arena.groundHeight(limp.at.x, limp.at.z), limp.at.y - seen.over);
  if (limp.landedMps === null) seen.landed = false;
  else if (!seen.landed) { seen.landed = true; landed(id, Math.max(limp.landedMps, seen.from === undefined ? 0 : Math.sqrt(2 * JUMP_ARC.gravity * Math.max(0, seen.from - limp.at.y - LYING_DROP))), now, true); }
  if (!limp.still || (session.state.actors[id]?.hp ?? 0) <= 0) return;
  const up = skinned(actor)?.riseFromFall();
  if (!up) return;
  limpSeen[id] = null;
  movement.place(actor.root, p.x, p.z);
  turnVelocity[id] = 0;
  combatLog.add(now, "reaction", id, `at rest on its ${up.lying}: gets up by ${up.clip} in ${Math.round(up.ms)} ms (${Math.round(up.vigour * 100)}% left in it)`);
}
/** A body meets the ground at `mps` (Landing). */
function landed(id: "hero" | "enemy", mps: number, now: number, limp = false, meant = false): void {
  const actor = id === "hero" ? hero : enemy, body = skinned(actor), speed = movement.speedOf(actor.root, now);
  const who = session.state.actors[id];
  if (!body || !who || legacyMotion) return;
  const alive = who.hp > 0, how = limp ? "limp" : landingFor(mps, speed, meant);
  // (A limp body is heard part by part: BodyImpacts.)
  if (!limp) landingEffect(actor, mps, now);
  if (how === "soft" || !alive) return;
  const harm = Math.round(who.maxHp * fallHarm(mps, how)), before = who.hp;
  const dead = harm > 0 && session.suffer(id, harm);
  combatLog.add(now, "reaction", id, `lands at ${mps.toFixed(1)} m/s (a ${dropOf(mps, JUMP_ARC.gravity).toFixed(1)} m drop): ${how}, ${harm} harm, hp ${before} -> ${session.state.actors[id]!.hp}`);
  if (harm > 0) { updateHud(); if (!reduceMotion) body.flash(HIT_FLASH.strength.light); }
  if (dead) {
    movement.halt(actor.root, now);
    fighterEvent(actor, "defeat", now);
    actor.play("defeat");
    resumeCombat(now);
    return;
  }
  if (limp || body.floored) return;
  if (how === "roll") {
    const { fall, rate } = LAB_TRAVERSAL, dir = movement.velocityOf(actor.root).setY(0).normalize();
    const curve = body.traverse(fall.roll, rate.min, .12);
    if (curve && fighterEvent(actor, "defend", now, defenceTimeline("dodge", curve.ms, 0, ["evade"]))) {
      // (No further than what it came with carries it.)
      const meters = openGround(dir, curve.meters * THREE.MathUtils.clamp(speed / 4, .6, .82), false, actor);
      body.suppressDodgeTravel();
      actor.play("dodge");
      movement.dodgeAway(actor.root, dir, now, curve.ms, meters, curve.profile);
      rollFacing = {id, yaw: Math.atan2(dir.x, dir.z), ends: now + curve.ms};
      if (id === "hero") { defenceLockUntil = now + curve.ms; defenceShownAt.set("hero", now); }
      return;
    }
  }
  movement.halt(actor.root, now);
  fighterEvent(actor, "hit", now, reactionTimeline("heavy"));
  body.reactWith(LAB_TRAVERSAL.fall.hard);
  body.hitWeight("heavy");
  actor.play("hit_heavy");
}
/** Dust and the camera, by how hard it came down. */
function landingEffect(actor: AnimatedWarrior, mps: number, now: number): void {
  const at = actor.root.position, point = new THREE.Vector3(at.x, arenaGround.height(at.x, at.z) + .02, at.z);
  const k = THREE.MathUtils.clamp((mps - 1.6) / 9, 0, 1);
  if (!k) return;
  effects.slam(point, .5 + k, .34 + .3 * k, now, quality === "low");
  if (mps > LANDING.softMps) director.impact(.1 + .16 * k);
}
/** How high its feet are, for what it clears. */
const feetOf = (actor: THREE.Object3D) => actor === hero.root && airborne ?
  airborne.from + airborne.flight.height((labNow() - airborne.at) / 1000) : actor.position.y;
/** The hero's jump under way: when and from what height it was thrown. */
let airborne: {readonly at: number; readonly from: number; readonly flight: JumpFlight; drops?: boolean} | null = null;
scene.add(arena.root);
// C6.6 (batch L1, default since phase A) presents both combatants with the
// Studio's skinned character; combat runs on the same proxies either way.
const labQuery=new URLSearchParams(location.search);
// The Studio's skinned characters are the Lab's fighters (C6.6 phase A);
// `?actors=proxy` keeps the old placeholder bodies (combat rules reviews).
const skinnedActors=labQuery.get("actors")!=="proxy";
const contactOverlay=skinnedActors?contactTools(scene,labQuery.has("prop-contacts")):undefined;
if (skinnedActors) loadingText.textContent = "SUMMONING THE FIGHTERS";
// C6.6 phase A: a random adult opponent every encounter (`?opponent=<n>`
// fixes the first one, for reviews), its weapons look only.
const opponentSeeds=(():()=>number=>{
  const fixed=Number(labQuery.get("opponent"));
  let next=Number.isSafeInteger(fixed)&&fixed>0?fixed:
    (crypto.getRandomValues(new Uint32Array(1))[0]!>>>1)+1;
  return ()=>next++;
})();
// Bosses are rare (LAB_BOSS_CHANCE); `?boss=1` makes every opponent one,
// `?boss=0` none (reviews).
const forcedBoss=labQuery.get("boss")==="1"?{boss:true}:labQuery.get("boss")==="0"?{boss:false}:undefined;
const rollOpponent=(seed:number)=>rollLabOpponent(seed,forcedBoss);
let opponentSeed=opponentSeeds();
let opponent:LabFighterLook=rollOpponent(opponentSeed);
const createActor=(role:"archer"|"rakshasa"):AnimatedWarrior=>
  skinnedActors?createSkinnedWarrior(role,role==="archer"?
    {look:LAB_PLAYER_LOOK,seed:7,legacyMotion:labQuery.has("lab-legacy-motion"),ground:arenaGround,profile:markCost}:
    {look:opponent,seed:opponentSeed,legacyMotion:labQuery.has("lab-legacy-motion"),ground:arenaGround,profile:markCost}):createAnimatedWarrior(role);
const hero: AnimatedWarrior = createActor("archer");
const enemy: AnimatedWarrior = createActor("rakshasa");
const drawPose=new DrawPose([hero.root,enemy.root,camera]);
const skinned=(actor:AnimatedWarrior):SkinnedWarrior|undefined=>
  skinnedActors?actor as SkinnedWarrior:undefined;
/** The opponent's starting weapon class (its first carried weapon). */
const enemyStartWeapon=():"sword"|"bow"=>
  skinnedActors&&!opponent.loadout.melee?"bow":"sword";
/** Where a melee attacker stops: the combat reach, or closer for a human
 * body that couldn't reach that far (presentation only). */
const meleeStop=(actor:AnimatedWarrior,reach:number):number=>
  skinned(actor)?.meleeStopMeters(reach)??reach;
/** Chest height above the actor root (m): the proxy's, or 62 % of the
 * human body's measured height. */
const chestHeight=(actor:AnimatedWarrior,proxy:number):number=>{
  const body=skinned(actor);
  return body?.skinnedReady?body.heightMeters*.62:proxy;
};
// Ground IK batch: the fighters stand on the plinth's top (their roots
// were 0.15 and 0.12 m up, from the proxy era: the skinned bodies, grounded
// to the root, stood 8-11 cm above the stone in every state).
const HERO_HOME=new THREE.Vector3(-3.8, ARENA_PLINTH.top, 2.7);
const ENEMY_HOME=new THREE.Vector3(3.3, ARENA_PLINTH.top, -3.8);
hero.root.position.copy(HERO_HOME);
enemy.root.position.copy(ENEMY_HOME);
scene.add(hero.root, enemy.root);
hero.face(enemy.root.position);
enemy.face(hero.root.position);
const director = new CombatCameraDirector(camera, hero.root, enemy.root);
const viewScene:ViewScene={ground:(x,z)=>arena.groundHeight(x,z),get columns(){return arena.columns;}};
director.view=viewScene;
const movement = new CombatMovementController("fixed",FIGHTER_STATE_RULES.moving.maxSpeed);
// `?lab-legacy-motion`: the pre-R1 motion, to measure before against after.
const legacyMotion = labQuery.has("lab-legacy-motion");
/** Action cancel windows (combat/ActionTimeline): observed and logged by
 * default; `?actionRules=enforce` refuses what they don't allow. */
const requestedControls=labQuery.get("controls");
const manual=skinnedActors&&!legacyMotion&&requestedControls!=="classic"&&
  (!labReview()||requestedControls==="direct"||requestedControls==="hybrid");
setLiveControlsClock(manual);
const hybrid=manual&&requestedControls!=="direct";
let controls:DirectControls|undefined;
const actionRulesMode = labQuery.get("actionRules") === "enforce" ? "enforce" as const : "observe" as const;
movement.physicalTravel = skinnedActors && !legacyMotion;
// C6.6 physics stage 1: bodies follow their plans within their limits.
movement.physicsBody = skinnedActors && !legacyMotion;
/** The arena and its outskirts: where a fighter may go to get clear. */
const OUTSKIRTS = {center: LAB_ARENA.center, radius: LAB_ARENA.radius + ARENA_OUTSKIRTS_METERS};
if (skinnedActors) movement.bounds = OUTSKIRTS;
movement.ground = arenaBare;
movement.solids = arena.solids;
movement.feetOf = feetOf;
// Nobody walks off a ledge without meaning to; the player may.
movement.mindsEdge = actor => !(manual && actor === hero.root) && !falling[actor === hero.root ? "hero" : "enemy"] &&
  !["carried", "knockback"].includes(movement.activity(actor) ?? "");
movement.offGround = actor => !!falling[actor === hero.root ? "hero" : "enemy"];
movement.onCollide = (actor, n, into) => {
  if (into > .5) combatLog.add(labNow(), "move", actor === hero.root ? "hero" : "enemy",
    `meets something solid at ${into.toFixed(1)} m/s and slides along it (${n.x.toFixed(2)}, ${n.z.toFixed(2)})`);
};
// R2: the camera follows the combat line as the fighters circle.
if (skinnedActors) director.setCombatAxisReference(ENEMY_HOME.clone().sub(HERO_HOME));
movement.register(hero.root);
movement.register(enemy.root);
hero.equip("bow");
enemy.equip(enemyStartWeapon());
const sound = new CombatAudio();
const wakeBudget=new WakeBudget();
const air=new AirWake(scene,reduceMotion);
const contactPose=new ContactPose();
function holdContact(now:number,weapon:string,guard:boolean,heavy:boolean){
  if(reduceMotion||!skinnedActors||legacyMotion||binding.tracking)return;
  contactPose.request(now,holdMs(weapon,guard,heavy),()=>[
    ...skinned(hero)!.contactArms(),...skinned(enemy)!.contactArms()
  ]);
}
const effects = new CombatEffects(scene,(id,power)=>sound.contact(id,power),reduceMotion,air,(head,travel,style,now)=>{
  const {x,z}=head,y=arenaGround.height(x,z),gap=head.y-y;
  if(gap>.28||gap<-.08)return;
  const normal=groundNormal(arenaGround,x,z),point=new THREE.Vector3(x,y,z).addScaledVector(normal,.005);
  const drift=travel.clone().projectOnPlane(normal).normalize();
  const strength=Math.min(1,travel.length()/10)*(1-Math.max(0,gap)/.28);
  const surface=Math.hypot(x,z)<=ARENA_PLINTH.radius?"sandstone":"soil";
  footDust.emit({point,normal,drift,strength,side:"left",surface},now,quality==="low"||display.fallback,true);
  if(gap<=.035&&travel.y< -1){
    // A head or a great blade driven into the ground.
    if(style==="blunt"||style==="greatsword"){
      if(now-groundStruckAt<240)return;
      groundStruckAt=now;
      effects.slam(point,.5+.8*strength,.25+.3*strength,now,quality==="low");
      if(style==="blunt"&&surface==="sandstone"&&gap<=0)air.pulse(point,normal,now,"stone");
    }else effects.fragments("earth",point,drift.addScaledVector(normal,1.6),strength,now,quality==="low");
  }
},quality!=="low");
let groundStruckAt=-Infinity;
effects.ground={height:(x,z)=>arena.groundHeight(x,z),normal:(x,z)=>groundNormal(arenaGround,x,z)};
const blood=new Blood(scene,effects.ground,reduceMotion);
const projectiles = new ProjectileClashEffects(scene,air);
projectiles.ground=arenaGround;
projectiles.onGround=(point,v,now)=>{
  // Earth holds an arrow; a stone breaks it.
  const stone=hitsStone(point);
  effects.impact(stone?"snap":"earth",point,stone?v.clone().multiplyScalar(-.2):new THREE.Vector3(v.x,Math.abs(v.y),v.z),.38,now,quality==="low");
  return !stone;
};
/** A point on the ground is a stone's (its side counts: the bisected contact is just inside). */
function hitsStone(p:{readonly x:number;readonly z:number}):boolean{return arena.groundHeight(p.x,p.z)>arena.bareHeight(p.x,p.z)+.01;}
const surfaceMarks = new SurfaceMarks();
const visualFeedback = new CombatFeedback(scene, host!, reduceMotion);
const impactDirector = new ImpactEffectDirector();
impactDirector
  .register("wound_mark", context => {
    // (A skinned body's wounds are in its skin: markWound.)
    if(!skinnedActors&&context.attachment&&!context.breakdown?.reasons.some(r=>r.startsWith("armor:")))surfaceMarks.add("wound",{
      point:context.point,normal:context.normal,anchor:context.attachment,
    });
  })
  .register("embed_arrow", context => {
    if(!context.projectileId || !context.attachment || !context.breakdown) return;
    const lifetime = arrowWoundLifetime(context.breakdown);
    // In the skin where it met it, and there for the fight (Phase 8).
    const skin = woundAt?.id === context.projectileId ? woundAt.skin : null;
    const expiresAtTurn = skinnedActors || lifetime.turns === null ? null :
      (context.turn ?? session.state.turn) + lifetime.turns;
    projectiles.embed(context.projectileId,skin?.bone??context.attachment,
      skin?.point??context.point,skin?digsIn(context.velocity,skin.normal):context.velocity,skin?SHAFT_DEPTH[lifetime.severity]:.12,{
        ownerId:context.breakdown.defenderId,expiresAtTurn,
      });
  });
/** How deep a shaft goes in by the wound it made (its head is .2 long), and
 * where the last one met the skin. */
const SHAFT_DEPTH={minor:.2,deep:.23,severe:.27};
let woundAt:{id:string;skin:SkinContact}|null=null;
/** Phase 8: the blow's mark in the struck body's skin. */
function markWound(target:AnimatedWarrior,hit:DamageBreakdown,weapon:string,point:THREE.Vector3,travel:THREE.Vector3|null,projectileId:string|null,now:number):{skin:SkinContact;kind:WoundKind}|null{
  if(!(hit.finalDamage>0)||hit.reasons.some(r=>r.startsWith("armor:")))return null;
  const force=THREE.MathUtils.clamp(hit.finalDamage/session.state.actors[hit.defenderId]!.maxHp/WOUND_GRAVE+(hit.critical?.25:0),0,1);
  const spill=spilled[hit.defenderId==="hero"?"hero":"enemy"];
  const kind:WoundKind=projectileId?"stab":isBlunt(weapon as Striker)?"bruise":weapon.endsWith("-axe")?"chop":
    session.catalog.attacks[hit.moveId]?.intent==="thrust"?"stab":"cut";
  // (A light blow scratches a sound part: it runs only once the part gives.)
  const grave=kind==="bruise"?force:Math.max(.35*force,spill);
  const skin=skinned(target)?.wound(kind,point,travel,grave,projectileId&&travel?travel:undefined);
  if(skin&&projectileId)woundAt={id:projectileId,skin};
  // An edge flings blood along its way, an arrow little and back the way it
  // came; what a blunt blow spills is BodyWounds' to say.
  if(skin&&spill>.04){
    const thrown=travel?travel.clone().multiplyScalar(projectileId?-.03:.55):new THREE.Vector3(),amount=spill*(kind==="chop"?1:kind==="cut"?.85:kind==="stab"?.45:.35);
    blood.spray(skin.point,thrown,skin.normal,amount,now,quality==="low");
    effects.mist(skin.point,thrown.addScaledVector(skin.normal,.6),amount,now);
  }
  return skin?{skin,kind}:null;
}
/** A blow that takes this share of a whole life leaves the gravest mark. */
const WOUND_GRAVE=.24;
const heroSocket = new THREE.Vector3();
const targetPoint = new THREE.Vector3();
const footDust=new FootDust(scene);
const footfalls={hero:new Footfalls(),enemy:new Footfalls()};
let choreography = new SequencePlayer<CombatCue>();
type Presentation =
  | "intro" | "choice" | "attack" | "windup" | "reaction"
  | "enemy_pause" | "boss_transition" | "counter" | "projectile" | "victory" | "defeat";

const session = new EncounterSession(manual?DIRECT_CATALOG:PREVIEW_CATALOG,()=>
  skinnedActors?createPreviewEncounter(labEnemyEquipment(opponent.loadout),labOpponentStats(opponent),
    {hero:labCarriedDefenses(LAB_PLAYER_LOOK),enemy:labCarriedDefenses(opponent)})
    :createPreviewEncounter());
/** Only a boss fights in phases; a regular opponent keeps the first
 * stage's moves and never transforms. */
const bossFight=():boolean=>!!opponent.boss;
const opponentPhases=():BossPhaseDirector=>!skinnedActors||opponent.boss
  ?new BossPhaseDirector():new BossPhaseDirector("enemy",[RAKSHASA_PHASES[0]!]);
let bossPhases=opponentPhases();
const runtimeGuard = new CombatRuntimeGuard();
/** Owner request: the sequence of combat events with their timings, to
 * share for diagnosis (Shift+L or LOG downloads it). */
const combatLog = new CombatEventLog();
{
  const record = runtimeGuard.record.bind(runtimeGuard);
  runtimeGuard.record = (atMs: number, kind: string, detail = "") => {
    record(atMs, kind, detail);
    if (kind === "state-refused") return; // the fighter line already says it
    const k = /error|fault/.test(kind) ? "error" : kind === "phase" ? "phase" : /input|defense|buffer/.test(kind) ? "input" :
      /attack|feint/.test(kind) ? "attack" : "note";
    combatLog.add(atMs, k, /^enemy/.test(kind) ? "enemy" : /player|input|defense/.test(kind) ? "hero" : "",
      kind + (detail ? " " + detail : ""));
  };
  const who = (o: THREE.Object3D) => o === hero.root ? "hero" : o === enemy.root ? "enemy" : "?";
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const at = (o: THREE.Object3D) => `(${r2(o.position.x)}, ${r2(o.position.z)})`;
  const m = movement as unknown as Record<string, (...a: unknown[]) => unknown>;
  const v = (a: THREE.Vector3) => `(${r2(a.x)}, ${r2(a.z)})`;
  const describe: Record<string, (a: unknown[]) => string> = {
    approach: a => `to ${r2(a[2] as number)} m of ${who(a[1] as THREE.Object3D)} in ${Math.round(a[4] as number)} ms`,
    retreat: a => `home in ${Math.round(a[2] as number)} ms`,
    dodge: a => `${a[5]} ${r2(a[4] as number)} m from ${who(a[1] as THREE.Object3D)} in ${Math.round(a[3] as number)} ms` +
      (a[6] ? ` (${a[6] === true ? "step" : a[6]})` : ""),
    halt: () => "",
    stepTo: a => `to ${v(a[1] as THREE.Vector3)} in ${Math.round(a[3] as number)} ms`,
    push: a => `to ${v(a[1] as THREE.Vector3)} after ${Math.round(a[3] as number)} ms, over ${Math.round(a[4] as number)} ms`,
  };
  for (const [name, text] of Object.entries(describe)) {
    const original = m[name]!.bind(movement);
    m[name] = (...args: unknown[]) => {
      const actor = args[0] as THREE.Object3D;
      combatLog.add(labNow(), "move", who(actor), `${name} from ${at(actor)} ${text(args)}`.trim());
      return original(...args);
    };
  }
  const setShot = director.setShot.bind(director);
  let lastShot = "";
  director.setShot = ((shot: Parameters<typeof director.setShot>[0]) => {
    if (shot !== lastShot) combatLog.add(labNow(), "camera", "", "shot " + shot);
    lastShot = shot;
    return setShot(shot);
  }) as typeof director.setShot;
}
/** The attack just committed: its hits' impacts and defence windows. */
function logPending(now: number,durationMs:number): void {
  const p = session.state.pending;
  if (!p) return;
  // The attacker's action: its timeline from the combat's own impacts.
  const move = session.catalog.attacks[p.moveId];
  if (move && skinnedActors) {
    const tags: ActionTag[] = [move.delivery === "melee_contact" ? "melee" : "ranged"];
    if (move.resourceCost >= HEAVY_MOVE_COST) tags.push("heavy");
    // Bookkeeping: a bad timeline is reported, never stops the attack.
    try {
      fsm(p.attackerId === "hero" ? hero : enemy).begin(attackTimeline(p.moveId,
        p.hits.map(h => h.impactTick - now), Math.max(durationMs,
          ...p.hits.map(h => h.impactTick - now)), tags), now);
    } catch (error) {
      runtimeGuard.record(now, "timeline-error", error instanceof Error ? error.message : String(error));
    }
  }
  const windows = session.legalReactions().map(o =>
    `${o.technique} ${Math.round(o.targetTick - o.timing.earlyTicks - now)}..${Math.round(o.targetTick + o.timing.lateTicks - now)}ms`);
  combatLog.add(now, "attack", p.attackerId, `${p.moveId} -> ${p.defenderId} sep ${movement.separation(hero.root, enemy.root).toFixed(2)} m; ` +
    `hits at ${p.hits.map(h => "+" + Math.round(h.impactTick - now) + "ms").join(", ")}` +
    (windows.length ? `; windows (hit 1) ${windows.join(", ")}` : ""));
}
const defenseBuffer = new BufferedDefense(110);
let runtimeFault = false;
function runtimeSnapshot(nowMs:number):RuntimeSnapshot {
  return {
    nowMs,phaseAtMs:phaseAt,presentation,domainPhase:session.state.phase,
    turn:session.state.turn,actorId:session.state.activeActorId,
    pendingImpactTick:session.state.pending?.impactTick ?? null,
    counterImpactTick:session.state.pendingCounter?.impactTick ?? null,
    projectileImpactTick:session.state.pendingProjectile?.impactTick ?? null,
    sequenceId:choreography.sequenceId,
  };
}
const commandDeck = new CombatCommandDeck(moveDeckRoot, weaponDeckRoot, {
  onMoveSelected: () => updateHud(),
  onEquip: id => changeWeapon(id),
});
const heroHitVolumes = new CombatHitVolumes(hero.root, session.state.actors.hero!, session.catalog);
const enemyHitVolumes = new CombatHitVolumes(enemy.root, session.state.actors.enemy!, session.catalog);
// Skinned actors: the hit volumes ride the human body's bones, and the
// camera frames each fighter by its measured height.
/** Hit marker, damage numbers and banner, impact rings, sparks and wounds
 * at the fighters' human size (C6.6): the old sizes over the proxies' height
 * ratio. The opponent's ratio is the smaller (its proxy was the taller), so
 * the marks sized for it fit both. */
let heroFraming=1,enemyFraming=1;
/** C6.6 R2: spacing and the dance between actions (skinned Lab), and an
 * action deferred until an escape has made room. */
const spacing=new CombatSpacing(opponentSeed^0x9e3779b9);
/** Phase C: each fighter's own deferred action (a closing run, an escape,
 * a queued intent): two fighters plan at once, so each has its own slot. */
type Plan={at:number;run:(now:number)=>void};
const plans:Record<"hero"|"enemy",Plan|null>={hero:null,enemy:null};
/** Phase C: whether this fighter holds the live exchange (its attack is in
 * flight); in the legacy turn flow, whether it owns the turn. */
const holdsExchange=(id:"hero"|"enemy"):boolean=>session.continuous?!!session.strike(id):
  session.state.activeActorId===id;
const spacingClass=(id:"hero"|"enemy"):SpacingClass=>{
  const equipped=session.state.actors[id]?.equippedId??"";
  return equipped==="bow"||equipped==="rakshasa_bow"?"ranged":"melee";
};
const bladePace=(id:"hero"|"enemy"):number=>meleePace(id==="hero"?LAB_PLAYER_LOOK:opponent);
/** Its temper now: the hero's nature, the opponent's with how the fight goes. */
const aggressionOf=(id:"hero"|"enemy"):number=>id==="hero"?HERO_NATURE.aggression:
  Math.min(1,Math.max(0,enemyBrain.profile.aggression+enemyBrain.temperNow("hero",(session.state.actors.enemy?.hp??1)/Math.max(1,session.state.actors.enemy?.maxHp??1))));
/**
 * A blade runs at the archer (or where it is going), at its weapon's pace,
 * up to maxMeters and stopping inside its strike's reach. Returns how long
 * the run takes (ms), 0 when there is none.
 */
function pressIn(id:"hero"|"enemy",why:string,now:number,maxMeters:number,committed=true):number{
  if(manual&&id==="hero")return 0;
  const actor=id==="hero"?hero:enemy,archer=id==="hero"?enemy:hero;
  // Into its strike's reach (the exposed opening's), else the stalk's edge.
  const reach=exposedReach(session.state,session.catalog,id);
  const target=movement.destination(archer.root)??archer.root.position;
  const flat=target.clone().sub(actor.root.position).setY(0);
  // Owner (16 Dec): a run that ends where its own blow cannot land from
  // stood idle at 2.45 m (the blow closes 2.42 from a stop): it runs on to
  // where the opening's blow lands from, the same measure the opening uses.
  const rulesStop=reach?Math.max(reach.min,reach.max-MISS_PUNISH_CONFIG.reachMarginMeters):STALK_CONFIG.goalMeters;
  const lands=reach?blowLandsFrom(actor,reach.attackId):null;
  const stopAt=lands===null?rulesStop:Math.max(reach!.min,Math.min(rulesStop,lands));
  const run=Math.min(maxMeters,flat.length()-stopAt);
  if(run<=STALK_CONFIG.stopMeters)return 0;
  const tired=mobility(id).speed;
  const mps=PURSUIT.runMps*bladePace(id)*tired;
  const to=actor.root.position.clone().addScaledVector(flat.normalize(),run);
  actor.play("idle");
  if(fighters[id].state==="ready")fighterEvent(actor,"move",now);
  // Physics stage 1: the run takes the time its body needs (stretched when
  // asked faster than it can accelerate).
  const ms=movement.stepTo(actor.root,to,now,run/mps*1000);
  press={id,why,endsAt:now+ms,committed};
  combatLog.add(now,"move",id,`${why}: ${run.toFixed(2)} m in ${Math.round(ms)} ms at ${mps.toFixed(1)} m/s (weapon pace ${bladePace(id).toFixed(2)}${tired<1?`, tired x${tired.toFixed(2)}`:""}), `+
    `${to.distanceTo(target).toFixed(2)} m from the archer`);
  return ms;
}
/** What a fighter reads from the archer's bow (PURSUIT): drawn is aimed
 * at it; nocking or drawing, readying; else lowered. */
function bowRead(archer:"hero"|"enemy",now:number):BowRead{
  const state=bowReady[archer].state(now);
  return state==="drawn"?"aimed":state==="drawing"||heldDraw&&archer==="hero"?"readying":"lowered";
}
/**
 * C6.6 6c, the committed charge: a melee fighter near an archer that backs
 * away, starts a draw or idles in its turn decides once, from what it reads
 * of the bow and its nature (@trilok/combat-ai PURSUIT), after its reaction.
 * Committed, it runs into its strike and takes the opening it makes (no
 * second roll); else it edges in, slowed and off the arrow's line (never a
 * hard stop). The same for both fighters (the hero by its nature).
 */
/** Below this stamina share a blade presses no archer out of its turn. */
const PRESS_MIN_SHARE=.2;
const tooTiredToPress:Record<"hero"|"enemy",boolean>={hero:false,enemy:false};
/** Its reaction time (ms), as its nature has it. */
const reactionOf=(id:"hero"|"enemy"):number=>id==="hero"?HERO_NATURE.reactionMs:enemyBrain.profile.perceptionDelayTicks;
function considerPress(id:"hero"|"enemy",why:string,now:number,withinMeters:number):void{
  if(manual&&id==="hero")return;
  const other=id==="hero"?"enemy":"hero";
  if(!skinnedActors||legacyMotion||spacingClass(id)!=="melee"||spacingClass(other)!=="ranged"||press||pressQueued)return;
  if(!["ready","moving"].includes(fighters[id].state)||session.state.phase==="complete")return;
  // Its stance: catching its breath, it lets the archer be.
  if(!stanceOf(id).presses)return;
  // Up a wall or behind one, the archer is reached by the way round first.
  if(!walkable(hero.root.position,enemy.root.position,arenaBare))return;
  // Owner (16 Dec): it chases and strikes out of turn only with the legs
  // for it; spent, it waits for its own turn.
  if(stamina.share(id)<PRESS_MIN_SHARE){
    if(!tooTiredToPress[id])combatLog.add(now,"move",id,`too tired to press the archer (stamina ${Math.round(stamina.share(id)*100)}%)`);
    tooTiredToPress[id]=true;return;
  }
  tooTiredToPress[id]=false;
  // A shot already on its way leaves nothing to decide (it lands first).
  if(session.state.pending||session.state.pendingProjectile)return;
  const reach=exposedReach(session.state,session.catalog,id);
  const distance=movement.separation(hero.root,enemy.root);
  if(!reach||distance>reach.max+withinMeters)return;
  const read=bowRead(other,now);
  const aggression=aggressionOf(id);
  const reaction=id==="hero"?HERO_NATURE.reactionMs:enemyBrain.profile.perceptionDelayTicks;
  // 7a: behind a shield it advances confidently: a bow aimed at it is
  // only a shot it can block (read as readying), at its slower pace.
  const shielded=!!session.state.actors[id]?.carriedDefenseMoveIds?.includes("shield_guard");
  let chance=chargeChance(aggression,shielded&&read==="aimed"?"readying":read),race="";
  const insight=id==="hero"?HERO_NATURE.insight:enemyBrain.profile.insight??.5;
  if(read==="lowered"){
    // Owner (16 Dec): a free archer keeps its range, so the blade commits
    // only when it can catch it, by the stamina it reads on both bodies and
    // its nature (STALK_COMMIT); else it stalks.
    const run=PURSUIT.runMps*bladePace(id)*mobility(id).speed;
    const back=ESCAPE_MAX_SPEED*mobility(other).speed;
    const ms=catchMs(distance-reach.max,run,back);
    const archerShare=readStamina(stamina.share(other),insight,strayRandom);
    const composure=composureOf(id);
    const r={aggression,composure,staminaEdge:stamina.share(id)-archerShare,catchable:ms<=STALK_COMMIT.catchWithinMs};
    chance=loweredCommitChance(r);
    race=`; catches it in ${Number.isFinite(ms)?`~${Math.round(ms)} ms`:"never"} (its run ${run.toFixed(1)} m/s, the backpedal ${back.toFixed(1)})`+
      `${r.catchable?"":": a hopeless chase"}; stamina ${Math.round(stamina.share(id)*100)}% against ~${Math.round(archerShare*100)}%, composure ${composure.toFixed(2)}`;
  }
  if(read==="readying"){
    // The race: its run against the shot (full draw, the aim settled).
    const run=Math.max(0,distance-reach.max);
    const arrival=reaction+run/(PURSUIT.runMps*bladePace(id)*mobility(id).speed)*1000;
    const shotIn=bowReady[other].readyInMs(now)+SHOT_TIMING.settleMs;
    const inTime=judgesInTime(arrival,shotIn,insight,strayRandom);
    if(!inTime)chance*=PURSUIT.lateFactor;
    race=`; arrives in ~${Math.round(arrival)} ms, the shot in ${Math.round(shotIn)}: judges it ${inTime?"in time":"late"}`;
  }
  // Out of breath, the archer cannot keep away: most go for it.
  if(stamina.winded(other))chance=Math.max(chance,.5+.5*aggression);
  const shift=stanceOf(id).commitShift;
  if(shift)chance=Math.min(1,Math.max(0,chance+shift));
  const detail=`(${stanceOf(id).label.toLowerCase()}, bow ${read}${shielded?", behind its shield":""}, aggression ${aggression.toFixed(2)}, chance ${chance.toFixed(2)}${race})`;
  const committed=strayRandom()<chance;
  combatLog.add(now,"move",id,`${committed?"commits":"is cautious"} as the archer ${why==="pursues the retreat"?"backs away":why==="charges the draw"?"draws":"hesitates"} ${detail}`);
  pressQueued={id,why,startAt:now+reaction,maxMeters:withinMeters+reach.max,committed};
}
/** Not committed: an advance slowed and angled off the arrow's line,
 * ending outside its reach (PURSUIT.edge). */
function edgeIn(id:"hero"|"enemy",now:number):void{
  const actor=id==="hero"?hero:enemy,archer=id==="hero"?enemy:hero;
  const reach=exposedReach(session.state,session.catalog,id);
  if(!reach)return;
  const e=PURSUIT.edge;
  const flat=archer.root.position.clone().sub(actor.root.position).setY(0);
  const meters=Math.min(e.meters,flat.length()-(reach.max+e.outsideReachMeters));
  if(meters<=STALK_CONFIG.stopMeters){combatLog.add(now,"move",id,"keeps its distance, cautious");return;}
  const ahead=flat.normalize();
  // Off the line, toward whichever side keeps it inside the arena.
  const way=(sign:number)=>ahead.clone().applyAxisAngle(new THREE.Vector3(0,1,0),sign*e.offLineDeg*Math.PI/180);
  const inArena=(d:THREE.Vector3)=>actor.root.position.clone().addScaledVector(d,meters).setY(0).length()<OUTSKIRTS.radius-DODGE_EDGE_METERS;
  const dir=[1,-1].map(way).find(inArena)??ahead;
  const mps=PURSUIT.runMps*(e.speedShare+e.eagerShare*aggressionOf(id))*bladePace(id)*mobility(id).speed;
  const ms=meters/mps*1000;
  if(fighters[id].state==="ready")fighterEvent(actor,"move",now);
  movement.stepTo(actor.root,actor.root.position.clone().addScaledVector(dir,meters),now,ms);
  combatLog.add(now,"move",id,`edges in, cautious: ${meters.toFixed(2)} m in ${Math.round(ms)} ms at ${mps.toFixed(1)} m/s, ${e.offLineDeg} deg off the arrow's line`);
}
/** C6.6 6c: an archer idling in its turn (its bow lowered) gives the blade
 * time; it decides once per idle stretch whether to close (considerPress). */
let archerIdle:{key:string;since:number}|null=null;
/** How long an archer idles before the blade decides (?idle-charge-ms=; "off" never). */
const IDLE_CHARGE_MS=labQuery.get("idle-charge-ms")==="off"?Infinity:
  Number.isFinite(Number(labQuery.get("idle-charge-ms")))&&labQuery.has("idle-charge-ms")?Math.max(0,Number(labQuery.get("idle-charge-ms"))):PURSUIT.idleMs;
function idlePressFrame(now:number):void{
  // Phase C: the archer is the fighter with the bow (no turn owner).
  const archer=session.continuous?(["hero","enemy"] as const).find(id=>spacingClass(id)==="ranged"):
    session.state.activeActorId as "hero"|"enemy"|undefined;
  if(!archer||!skinnedActors||legacyMotion)return;
  const blade=archer==="hero"?"enemy":"hero";
  const idle=spacingClass(archer)==="ranged"&&spacingClass(blade)==="melee"&&session.state.phase!=="complete"&&
    !session.state.pending&&bowRead(archer,now)==="lowered"&&fighters[archer].state==="ready"&&canAct(archer);
  const key=session.state.turn+":"+archer;
  if(!idle){archerIdle=null;return;}
  if(archerIdle?.key!==key)archerIdle={key,since:now};
  // Owner (16 Dec): the stalk goes on while the archer idles; the blade
  // reads it again each stretch (stamina and the gap change).
  if(now-archerIdle.since<IDLE_CHARGE_MS||press||pressQueued||!stanceOf(blade).stalks)return;
  archerIdle.since=now;
  considerPress(blade,"closes as the archer hesitates",now,PURSUIT.chargeWithinMeters);
}
/** B: stamina each frame (FighterStamina): a melee blow spends it as it
 * starts (a heavy strike most), a drawn bow held spends it, standing still rests it; the
 * body shows how tired it is (breathing, a stoop). The same for both. */
const staminaSwing = {hero: -1, enemy: -1};
/** C6.6 physics stage 1: a fighter's body limits (build, tiredness, a slow). */
function limitsOf(id:"hero"|"enemy"):BodyLimits{
  const look=id==="hero"?LAB_PLAYER_LOOK:opponent;
  const st=stanceOf(id);
  const own=bodyLimits({weight:look.body["macro/weight"]??.5,muscle:look.body["macro/muscle"]??.5},mobility(id).speed);
  // Its stance: braced, slower and steadier; on its toes, quicker to step.
  const limits={...own,topMps:own.topMps*st.speedShare,absorbMps:own.absorbMps*st.balanceShare,stepMps:own.stepMps*st.balanceShare};
  // Owner (16 Dec): nocking and drawing take concentration and a steady
  // stance: the archer walks, it does not run (the blade's chance).
  return spacingClass(id)==="ranged"&&isReadying(bowReady[id].state(labNow()))?{...limits,topMps:limits.topMps*ARCHER_STANCE.readyingSpeedShare}:limits;
}
/** An archer's top speed share while it nocks, draws or holds a draw. */
const ARCHER_STANCE={readyingSpeedShare:.45};
/** Physics stage 2 (aim solve): the drawn arrow's yaw off the opponent at
 * the release, and the spine's turn that held it there. */
function aimNote(archer:AnimatedWarrior):string{
  const b=skinned(archer);
  if(!b)return "";
  const e=b.aimErrorDeg;
  return e===null?"; no arrow on the string at release (aim not measured)":
    `; the drawn arrow points ${e.toFixed(1)} deg off its aim, spine turned ${b.aimTwistDeg.toFixed(1)} deg and ${b.aimPitchDeg.toFixed(1)} up to aim`;
}
/** Physics stage 2: the blow's impulse and what it does to the struck body. */
const STEP_REACTION_ID="hit-receiving-an-uppercut";
function blowShove(breakdown:{readonly moveId:string},attacker:AnimatedWarrior,target:AnimatedWarrior,
  weight:HitWeight,momentum:number):{impact:BodyImpactResult;what:string;massKg:number;absorbMps:number;stepMps:number}{
  const move=session.catalog.attacks[breakdown.moveId];
  const attackerId=attacker===hero?"hero":"enemy",targetId=target===hero?"hero":"enemy";
  const melee=move?.delivery==="melee_contact";
  const kicked=move?.intent?.includes("kick")??false;
  const prop=weaponSide(attackerId).weapon;
  const nominal=!melee?BODY_IMPACT.arrow:kicked?BODY_IMPACT.kick:BODY_IMPACT.weapons[prop];
  const drive=melee?landedBlow(attackerId)?.drive??1:1;
  const weapon=drive===1?nominal:{...nominal,swingMps:nominal.swingMps*drive};
  const what=!melee?"arrow":kicked?"kick":`${weight} ${prop}`;
  const runUp=momentum>0?{attackerKg:limitsOf(attackerId).massKg,mps:momentum}:undefined;
  const limits=limitsOf(targetId);
  return {impact:bodyImpact(blowImpulse(weapon,weight,runUp),limits),what:what+(drive===1?"":` x${drive.toFixed(2)}`)+(runUp?` with a ${momentum.toFixed(1)} m/s run-up`:""),
    massKg:limits.massKg,absorbMps:limits.absorbMps,stepMps:limits.stepMps};
}
/** How each body looks and moves after what it has taken and spent. */
let wounds={hero:new BodyWounds(),enemy:new BodyWounds()};
function conditionOf(id:"hero"|"enemy"):BodyCondition{
  const a=session.state.actors[id]!;
  return forcedCondition??wounds[id].condition(a.hp/a.maxHp,stamina.winded(id)?1:
    Math.max(stamina.fatigue(id),BREATH_COST.shows*(1-wounds[id].breath(labNow()))));
}
/** Review: `?condition=limp-left` (limp-right, tired, hurt, torso, head, arm-left, arm-right). */
const forcedCondition=((name:string|null):BodyCondition|null=>name===null?null:({...SOUND_BODY,
  tired:+(name==="tired"),hurt:+(name==="hurt"),torso:+(name==="torso"),head:+(name==="head"),
  limp:{left:+(name==="limp-left"),right:+(name==="limp-right")},
  arm:{left:+(name==="arm-left"),right:+(name==="arm-right")}}))(labQuery.get("condition"));
function staminaFrame(now:number,render:boolean):void{
  // Changing the focused threat must never charge a swing twice or hide
  // the other fighter's effort from the next tactical decision.
  for (const id of ["hero","enemy"] as const) {
    const p = session.strike(id);
    if (!p || staminaSwing[id] === p.startedTick) continue;
    staminaSwing[id] = p.startedTick;
    const move = session.catalog.attacks[p.moveId]!;
    if (move.delivery === "melee_contact") stamina.swing(id, move.intent, now);
    else if (move.delivery === "ranged_projectile" && !move.staminaFree) stamina.shot(id, now);
  }
  const frame=(id:"hero"|"enemy")=>({
    drawHeld:bowReady[id].state(now)==="drawn",
    standing:!binding.active&&!movement.activity((id==="hero"?hero:enemy).root)&&fighters[id].state==="ready",
    strolling:fighters[id].state==="moving"&&!movement.activity((id==="hero"?hero:enemy).root)&&
      movement.paceOf((id==="hero"?hero:enemy).root)<=STAMINA.cost.walkFreeMps,
    restRate:stanceOf(id).restRate*wounds[id].breath(now),
    wounds:1-session.state.actors[id]!.hp/session.state.actors[id]!.maxHp,
  });
  stamina.frame(now,{hero:frame("hero"),enemy:frame("enemy")});
  if (render) for (const id of ["hero", "enemy"] as const) staminaBars[id].style.width = (100 * stamina.share(id)).toFixed(1) + "%";
  for (const id of ["hero", "enemy"] as const) skinned(id === "hero" ? hero : enemy)?.condition(conditionOf(id));
  // Physics stage 1: each body's limits from its build and how tired it is.
  for (const id of ["hero", "enemy"] as const) movement.setLimits((id === "hero" ? hero : enemy).root, limitsOf(id));
  for (const id of ["hero", "enemy"] as const) {
    const s = lowSwings[id], on = s.count >= LOW_SWING.after && now - s.at < LOW_SWING.holdSeconds * 1000;
    skinned(id === "hero" ? hero : enemy)?.lowStance(on ? 1 : 0);
  }
  // 6c: the kneel out of a roll, logged as it starts and ends.
  for (const id of ["hero", "enemy"] as const) {
    const k = skinned(id === "hero" ? hero : enemy)?.kneeling ?? false;
    if (k !== kneelSeen[id]) { kneelSeen[id] = k; combatLog.add(now, "move", id, k ? "kneels out of its roll" :
      `rises from its kneel (${skinned(id === "hero" ? hero : enemy)?.kneelExit || "reset"})`); }
  }
}
/** Starts a decided press after its reaction; a press that ends in reach
 * while the archer holds the turn catches it (the exposed opening). */
function pressFrame(now:number):void{
  idlePressFrame(now);
  if(pressQueued&&now>=pressQueued.startAt){
    const q=pressQueued;pressQueued=null;
    if(["ready","moving"].includes(fighters[q.id].state)&&session.state.phase!=="complete"){
      // Already in reach: no run, it takes the opening where it stands.
      if(q.committed){if(!pressIn(q.id,q.why,now,q.maxMeters))press={id:q.id,why:q.why,endsAt:now,committed:true,followed:true};}
      else edgeIn(q.id,now);
    }else if(session.state.phase!=="complete")combatLog.add(now,"move",q.id,`gives up the ${q.committed?"charge":"advance"} (${fighters[q.id].state})`);
  }
  // A hit, a defence or its own blow breaks a run (the hit's push or the
  // dodge has taken over its movement): nothing to catch, nothing to follow.
  // Owner (16 Dec): a dodge in its stride does not break it.
  if(press&&!["ready","moving"].includes(fighters[press.id].state)&&
     !(fighters[press.id].state==="defending"&&dodgingInStride(press.id,now))){
    combatLog.add(now,"move",press.id,`its ${press.committed?"charge":"advance"} is broken (${fighters[press.id].state})`);
    press=null;
  }
  if(press&&now>=press.endsAt){
    const {id,why,committed,followed}=press;
    press=null;
    const distance=movement.separation(hero.root,enemy.root);
    if(session.offerExposed(id,now,distance)){
      // Committed: it strikes as it arrives (no second thought).
      if(committed)committedOpening=id;
      combatLog.add(now,"counter",id,`catches the archer (${why}; sep ${distance.toFixed(2)} m)`);
    }else{
      const refused=session.exposedRefusal(id,now,distance);
      if(refused)combatLog.add(now,"counter",id,`arrives without an opening (${why}; ${refused})`);
    }
    // Only while the archer still holds its turn (in its own, it simply acts).
    if(!session.state.counterWindow&&committed&&!followed&&session.state.phase!=="complete"&&!holdsExchange(id)){
      // The archer moved off: a committed charge follows it, once, without
      // a second thought (no stop between the runs).
      const reach=exposedReach(session.state,session.catalog,id);
      if(reach&&distance>reach.max&&pressIn(id,"follows the archer",now,PURSUIT.chargeWithinMeters)>0)
        (press as {followed?:boolean}|null)!.followed=true;
    }
  }
}
/** An archer acting while a melee fighter is close escapes first. */
function needsEscape(actorId:"hero"|"enemy",ranged:boolean):boolean{
  if(manual&&actorId==="hero")return false;
  if(!skinnedActors||!ranged)return false;
  const other=actorId==="hero"?"enemy":"hero";
  if(spacingClass(other)!=="melee")return false;
  // Pinned after its own miss: it acts from where it stands.
  if(afterMissClose?.id===other||missPin?.archer===actorId&&labNow()<missPin.until)return false;
  const [a,b]=actorId==="hero"?[hero,enemy]:[enemy,hero];
  return movement.separation(a.root,b.root)<ESCAPE_INSIDE_METERS;
}
/** The escape: a backstep, or a sidestep toward the centre at the arena's
 * edge. Returns how long it takes (ms). */
function escape(actor:AnimatedWarrior,threat:AnimatedWarrior,now:number):number{
  fighterEvent(actor,"move",now);
  // Arena aware (owner): straight back when open, else a diagonal or a
  // sidestep toward open ground (CombatSpacing.escapePlan).
  const plan=escapePlan(actor.root.position,threat.root.position,ESCAPE_METERS);
  // A blade near it may run it down (PURSUIT): a backpedal is slower than a run.
  // (In its own turn it is coming already: its attack follows the retreat.)
  if(!holdsExchange(threat===hero?"hero":"enemy"))
    considerPress(threat===hero?"hero":"enemy","pursues the retreat",now,PURSUIT.withinMeters);
  const body=skinned(actor);
  // Skinned (current motion): a back-pedal or strafe the gait shows, at a
  // run's pace (the back hop with a 2.6 m dash peaked at 40 m/s and left
  // its dodge clip playing after the move ended: owner's log, 11 Dec).
  if(plan.way==="back"&&(!body||legacyMotion)){
    body?.pickDodge("back");
    // R3.1: the back hop's own clip carries the body (2.3 m); the proxy
    // and the pre-R3 review are moved.
    const own=body?.dodgeTravelMeters()??0;
    actor.play("dodge");
    if(own<=0)movement.dodge(actor.root,threat.root,now,700,2.6,"back");
    sound.play("ui");
    return own>0?900:760;
  }
  // A strafe the gait shows (not an in-place dodge clip skated across the
  // floor), at a run's pace: ~3.9 m/s average, under the moving limit.
  if(body&&!legacyMotion)actor.play("idle");
  else{body?.pickDodge("side");actor.play("dodge");}
  // At most a jog's pace: there is no sideways or backward sprint clip
  // (a 3.9 m/s sideways escape failed the frame, "no verified authored
  // clip for sprint right": owner's log, 11 Dec).
  // Tired, slower (stamina).
  const ms=Math.max(ESCAPE_STEP_MS,plan.to.distanceTo(actor.root.position)/ESCAPE_MAX_SPEED*1000)/mobility(actor===hero?"hero":"enemy").speed;
  const given=backAwayTo(actor,plan.to,now,ms);
  sound.play("ui");
  return given+60;
}
/** Owner (16 Dec): a step away from a blade (keeping range, making room)
 * is work at any pace: its ground is paid as backing away (stamina
 * backCost), not as a free walk. Returns the step's time (ms). */
function backAwayTo(actor:AnimatedWarrior,to:THREE.Vector3,now:number,ms:number,
  speeds?:{readonly start:number;readonly end:number}):number{
  const given=movement.stepTo(actor.root,to,now,ms,speeds);
  backingUntil[actor===hero?"hero":"enemy"]=now+given+BODY_TRACKING.overtimeMs;
  return given;
}
/** Until when each fighter's step is a back-away (ms). */
const backingUntil:Record<"hero"|"enemy",number>={hero:0,enemy:0};
/** Movement rework: a blade's closing step that chains into the next, and
 * the side of the line it keeps (null: none under way). */
const bladeChain:Record<"hero"|"enemy",number|null>={hero:null,enemy:null};
/** How far an escape carries the archer (m), and a strafe's length (ms). */
// Owner (16 Dec): a bow is light: the archer's backpedal tops 3.8 m/s (3 before).
const ESCAPE_METERS=2.4,ESCAPE_STEP_MS=620,ESCAPE_MAX_SPEED=3.8;
/** R3.1: a dodge on a strike. A clip with its own travel (a back hop, a duck
 * back) moves the body by it; an in-place one (a sway, a roll on the spot)
 * gets a short step rather than a 2 m skate. */
/** How far a reaction dodge carries the body: back out of a blade's reach,
 * or sideways off an arrow's line (m). */
const DODGE_CLEAR_METERS=EVASION_CONFIG.hop.meters,DODGE_SIDE_METERS=EVASION_CONFIG.sidestep.meters;
/** Their durations (ms): a steady burst of ~4.3 m/s that clears 15 cm in
 * ~45 ms (it must read as clearing the strike it is timed against: at 380
 * ms it cleared 97 ms after the strike in CI), under the 5 m/s limit. */
const DODGE_BACK_MS=EVASION_CONFIG.hop.ms,DODGE_SIDE_MS=EVASION_CONFIG.sidestep.ms;
/** Physics stage 1: a dodge on its clip's curve covers the clip's own
 * ground, a tired body a little less (the stamina's dodge distance, never
 * under this share, so the feet still read as the clip's steps). */
const DODGE_CLIP_MIN_SHARE=.8;
const dodgeShare=(dodgeDistance:number)=>Math.max(DODGE_CLIP_MIN_SHARE,Math.min(1,dodgeDistance));
/** A partial (grazed) dodge only sways: the blow still clips the body
 * (the rules deal it chip damage). Measured before: a partial dodge carried
 * the body 0.9 m clear and the weapon struck 0.8-2.4 m short of it. */
const DODGE_GRAZE_METERS=.2;
/** A dodge stays this far inside the arena's edge (m). */
const DODGE_EDGE_METERS=.3;
/** How far from `from` along the flat unit `dir` until the circle (centre
 * at the origin, `radius`) is crossed (0 when already outside). */
function rayToCircle(from:THREE.Vector3,dir:THREE.Vector3,radius:number):number{
  const px=from.x,pz=from.z,dx=dir.x,dz=dir.z;
  const b=px*dx+pz*dz,c=px*px+pz*pz-radius*radius;
  if(c>0)return 0;
  return -b+Math.sqrt(Math.max(0,b*b-c));
}
/** Phase 3b (Tejas, 11-12 Dec): after a dodge against a melee blow the
 * dodger carries straight on away from the attacker, as the dodge's own
 * follow-through (it starts the moment the dodge clip ends, not at the
 * turn's end): an archer reopens its shooting distance, a melee fighter
 * steps just out of reach (m). A dodge the blade still grazed (geometry
 * decided) carries on less far. Its pace (m/s): an archer at the escape's
 * run (ESCAPE_MAX_SPEED), a melee fighter at a back-pedal; both under the
 * 5 m/s limit of a defending fighter. */
const DODGE_SPACING_METERS={ranged:{clean:2.4,grazed:1.6},melee:{clean:.6,grazed:.3}} as const;
const DODGE_SPACING_SPEED={ranged:3,melee:2.3} as const;
/** Owner (C6.6 6c, earned escapes): a ranged fighter that dodges a melee
 * blow perfectly (untouched) rolls clear instead of the carry above: it
 * turns toward the way out (escapePlan), dives forward and comes up facing
 * the threat. It starts once the dodge's own burst is over (out of the
 * blade's reach: the blow has resolved). Tired, it rolls shorter (the
 * dodge's distance share) and slower (its speed share); it costs a dodge's
 * stamina per metre. Its counter opening (quick draw) opens as it comes up.
 * `rate` plays the dive clip faster than authored; `turnDegPerSecond` caps
 * how fast it turns to the way out and back. No clip for its weapon
 * (LAB_ESCAPE_ROLLS) or no room: the ordinary carry. The same for both
 * fighters, by discipline.
 * With `riseIntoDraw`, an archer whose opening waits for it readies its bow
 * as it gets back on its feet (the roll's rise lead, measured on the clip):
 * the draw comes in on its upper body over the end of the roll, so it comes
 * up drawing rather than standing first. */
const ESCAPE_ROLL={meters:2.8,rate:1.3,turnDegPerSecond:540,minMeters:1.2,riseIntoDraw:true,
  /** 6c: the dodge and the roll together cover at most this (m): the roll
   * is what the dodge left of it. */
  totalMeters:4.5,
  /** 6c: an archer whose opening waits for it comes out of the roll
   * kneeling ("kneel": the legs held low where it is back on its feet, the
   * draw and the shot on the upper body, rising after the release) or
   * standing ("rise"). */
  // Owner (16 Dec): the first version, coming up drawing and loosing as
  // it rises, read better than the kneel ("broken animation, robotic").
  exit:"rise" as "kneel"|"rise",
  /** Owner (16 Dec): the grades of a blade's dodge an archer rolls out of
   * (a perfect one only, before: it never rolled in a 71 s fight). */
  rollGrades:["perfect","good"] as readonly string[],
  /** Owner (15 Dec): the roll chains out of the dodge as it lands (its
   * travel this far along), carrying its momentum, not after it has
   * settled (it stood ~0.5 s before rolling). */
  chainAtTravel:.85,
  /** Owner (15 Dec): a dodge made with the intent to roll (a perfect dodge
   * by an archer, the grade known at the press) is one action with it: its
   * travel leans this share toward the roll's way, and the body turns into
   * the roll from this share of the dodge's time (in the air), so the dive
   * carries straight on. */
  intentLeanShare:.4,intentTurnFromShare:.35} as const;
/** An escape roll peaks at most at this share of the defending speed limit. */
const ROLL_SPEED_SHARE=.95;
/** The fastest a move on a travel curve goes (m/s). */
function peakMps(profile:((t:number)=>number)|undefined,meters:number,ms:number):number{
  if(!profile||ms<=0)return meters/Math.max(ms,1)*1000;
  let peak=0;const n=96;
  for(let i=1;i<=n;i++)peak=Math.max(peak,(profile(i/n)-profile((i-1)/n))*n);
  return peak*meters/(ms/1000);
}
/** Where each fighter's last dodge started (the roll's share of ESCAPE_ROLL.totalMeters). */
const dodgeFrom:{hero:THREE.Vector3|null;enemy:THREE.Vector3|null}={hero:null,enemy:null};
const kneelSeen={hero:false,enemy:false};
/**
 * 6c close-out: knees bent ahead of repeated low swings (owner plan). A
 * melee blow whose blade comes in below belowHipShare of the defender's
 * hip height counts as low; after `after` low blows in a row the defender
 * lowers its stance (a body cue, the same for both) until a blow comes in
 * high or none comes for holdSeconds.
 */
/**
 * 7a: what a blow taken on the guard costs the body (stamina points, by
 * grade: a perfect parry turns it for almost nothing, a block absorbs it).
 * A heavy strike costs heavyFactor times as much; a shield shieldFactor.
 * A block taken below giveWayBelow of the stamina gives way: the guard is
 * driven aside, off balance (no defence) for giveWayMs. The same for both.
 */
const GUARD_STAMINA={perfect:.5,good:2,partial:4,heavyFactor:2,shieldFactor:.6,giveWayBelow:.15,giveWayMs:700};
function guardTaken(id:"hero"|"enemy",moveId:string,grade:string,now:number):void{
  if(grade!=="perfect"&&grade!=="good"&&grade!=="partial")return;
  const move=session.catalog.attacks[moveId];
  const heavy=move?.intent==="heavy_strike";
  const shield=(session.state.actors[id]?.carriedDefenseMoveIds??[]).includes("shield_guard")&&bowEquipped(id)===false;
  const tiredBefore=stamina.share(id)<GUARD_STAMINA.giveWayBelow;
  const points=GUARD_STAMINA[grade]*(heavy?GUARD_STAMINA.heavyFactor:1)*(shield?GUARD_STAMINA.shieldFactor:1);
  stamina.effort(id,"guard",points,now);
  combatLog.add(now,"defence",id,`${grade==="partial"?"blocks":grade==="perfect"?"parries perfectly":"parries"} `+
    `${moveId}${shield?" on its shield":""}: ${points.toFixed(1)} stamina`);
  if(grade==="partial"&&tiredBefore)combatLog.add(now,"defence",id,"its guard gives way: too tired to hold the blow");
  if(grade==="partial"&&tiredBefore)applyMoveEffects(id,moveId,[{kind:"off_balance",ms:GUARD_STAMINA.giveWayMs}],now);
}
const LOW_SWING={belowHipShare:.75,after:2,holdSeconds:5};
const lowSwings={hero:{count:0,at:-Infinity},enemy:{count:0,at:-Infinity}};
function noteSwingHeight(attackerId:"hero"|"enemy",defenderId:"hero"|"enemy",now:number):void{
  const blade=skinned(attackerId==="hero"?hero:enemy)?.visibleStrike(),body=skinned(defenderId==="hero"?hero:enemy);
  if(!blade||!body)return;
  const defender=defenderId==="hero"?hero:enemy;
  const height=blade.tipWorld.y-defender.root.position.y,low=height<LOW_SWING.belowHipShare*body.hipHeightMeters;
  const s=lowSwings[defenderId],was=s.count>=LOW_SWING.after;
  s.count=low?s.count+1:0;s.at=now;
  if(s.count>=LOW_SWING.after&&!was)combatLog.add(now,"move",defenderId,
    `lowers its stance: ${s.count} low swings in a row (the last at ${height.toFixed(2)} m)`);
}
/** A rolling archer readies its bow at `at` (ESCAPE_ROLL.riseIntoDraw). */
let rollRise:{id:"hero"|"enemy";at:number}|null=null;
let rollFacing:{id:"hero"|"enemy";yaw:number;ends:number;from?:number}|null=null;
/** Owner (15 Dec): the way a dodge made with the intent to roll heads (the
 * roll carries on along it), by fighter. */
const rollWay:{hero:THREE.Vector3|null;enemy:THREE.Vector3|null}={hero:null,enemy:null};
/** The opening a roll deferred: the turn is not handed over (the reaction
 * phase's end) until it has been taken or has closed. */
let rolledOpening:{actorId:string;opensTick:number}|null=null;
/** The phase held for a rolled fighter's opening (rolledOpeningHolds): the
 * reaction after a blow the hero rolled from, or the hero's own attack phase
 * when the opponent rolled from its blow mid-turn (its next action waits, as
 * the opponent's turn waits for the hero's). The same rule for both. */
let turnHeld:Presentation|null=null;
/** Ends a phase into the next turn or action, unless a rolled opening holds it. */
function resumeUnlessRolled(now:number):void{
  if(!rolledOpeningHolds(now)){resumeCombat(now);return;}
  if(turnHeld!==presentation){turnHeld=presentation;
    combatLog.add(now,"phase","-",`${presentation} held: ${rolledOpening!.actorId}'s rolled opening opens in ${Math.max(0,Math.round(rolledOpening!.opensTick-now))} ms`);}
}
/** A tap this long before a rolled fighter's opening opens (as it rises)
 * is kept and taken as it opens (ms). */
const ROLL_COUNTER_BUFFER_MS=300;
let rollCounterQueued=false;
let heroCounterWas="";
/** A perfect dodge that is about to roll: its opening is not shown or taken
 * until the roll has deferred it (it opens as the fighter comes up). */
const rollPending=(id:string):boolean=>afterDodgeSpacing?.cause==="roll"&&afterDodgeSpacing.id===id;
function rolledOpeningHolds(now:number):boolean{
  const w=session.state.counterWindow;
  if(!rolledOpening||!w||w.actorId!==rolledOpening.actorId||w.opensTick!==rolledOpening.opensTick||now>w.closesTick)
    rolledOpening=null;
  return !!rolledOpening;
}
let afterDodgeSpacing:{id:"hero"|"enemy";meters:number;speed:number;grazed:boolean;notBefore:number;
  cause:"dodge"|"miss"|"roll"}|null=null;
/** Owner (13 Dec): a miss is punished by footwork, the same rule for the
 * hero and the opponent. A melee blow that misses an archer (no defence:
 * out of reach, short, wide) lets the archer back off as after a dodge
 * (DODGE_SPACING_METERS.ranged.clean). An arrow that misses a melee
 * fighter (or that it dodged) sends it charging in while the archer
 * recovers: up to closeMeters at its weapon's pace (pressIn), stopping inside its strike's
 * reach (exposedReach, less reachMarginMeters). The archer that missed is
 * pinned meanwhile: it makes no room until the charge has ended (pinSlackMs
 * more). A charge that ends in reach while the archer still holds the turn
 * catches it recovering: the exposed opening at once (no grace: the miss is
 * what let it in). Tunable; the same for both fighters. */
const MISS_PUNISH_CONFIG={closeMeters:6,reachMarginMeters:.25,pinSlackMs:200};
let afterMissClose:{id:"hero"|"enemy";notBefore:number}|null=null;
/** Owner (C6.6): a sudden threat to a vulnerable region is slipped by
 * instinct. Whether is the general rule (@trilok/combat-ai
 * protectiveReflexChance: the defender's reflex, the region's vulnerability
 * from its anatomy, how hard the release was to read); this is how it shows:
 * the upper body jerks sideways off the flight's line (ProceduralPose.slip:
 * the hit volumes move with the bones, so the flight still decides). The
 * same for both fighters (the hero's reflex is HERO_NATURE's). */
const REFLEX_SLIP={slipDeg:28,
  /** The slip starts this long before the arrow is due (it is out by
   * ~50 ms and held, ProceduralPose slip), and never before the flinch
   * can start (the release seen, flinchLatencyMs after). */
  leadMs:70};
const reflexStats={aimed:0,slipped:0};
/** The shot whose reflex was decided (once per flight). */
let reflexKey="";
/** The archer that missed may not make room before `until` (MISS_PUNISH_CONFIG). */
let missPin:{archer:"hero"|"enemy";until:number}|null=null;
/** A charge after a miss: when it ends, the opening it may have earned. */
/** A blade pressing an archer (pressIn): it ends at endsAt, then offers the
 * exposed opening if it is in reach while the archer holds the turn. */
let press:{id:"hero"|"enemy";why:string;endsAt:number;committed:boolean;followed?:boolean}|null=null;
/** C6.6 6c: the fighter whose committed charge made the opening now open. */
let committedOpening:"hero"|"enemy"|null=null;
/** A press decided, starting after the presser's reaction (considerPress). */
let pressQueued:{id:"hero"|"enemy";why:string;startAt:number;maxMeters:number;committed:boolean}|null=null;
/** Phase 6b: the turn and reach last seen for exposed openings (offerExposed). */
/** Phase 6b: an archer is exposed only once it could have kept its distance:
 * in reach for graceMs while able to act (its turn handed to it, not
 * staggered or defending) and with the blade recovered from its own blow.
 * Tunable; the same for both fighters. */
const EXPOSED_OPENING={graceMs:600};
let exposedWatch:{key:string;since:number|null;offered:boolean}={key:"",since:null,offered:false};
/** 6c: the earned escape roll (ESCAPE_ROLL); false when it cannot roll
 * (no clip for its weapon, or no room), the caller then carries it on. */
function escapeRollMove(id:"hero"|"enemy",now:number):boolean{
  const actor=id==="hero"?hero:enemy,threat=id==="hero"?enemy:hero;
  const body=skinned(actor);
  if(!body)return false;
  const mob=mobility(id);
  // What the dodge itself covered counts against the whole move.
  const dodged=dodgeFrom[id]?dodgeFrom[id]!.distanceTo(actor.root.position):0;
  const want=Math.min(ESCAPE_ROLL.meters*mob.dodgeDistance,ESCAPE_ROLL.totalMeters-dodged);
  const plan=escapePlan(actor.root.position,threat.root.position,want);
  // Owner (15 Dec): the roll carries on the way its dodge was heading.
  const planned=plan.to.clone().sub(actor.root.position).setY(0);
  const wayOut=capRollTurn(actor,threat,rollWay[id]??(planned.lengthSq()>1e-6?planned:actor.root.position.clone().sub(threat.root.position)));
  rollWay[id]=null;
  const roomOut=rayToCircle(actor.root.position,wayOut,OUTSKIRTS.radius-DODGE_EDGE_METERS);
  let meters=Math.min(want,roomOut);
  if(meters<ESCAPE_ROLL.minMeters)return false;
  const rate=ESCAPE_ROLL.rate*mob.speed;
  const kneel=ESCAPE_ROLL.riseIntoDraw&&ESCAPE_ROLL.exit==="kneel"&&bowEquipped(id)&&session.state.counterWindow?.actorId===id;
  let roll=body.escapeRoll(rate,kneel,meters);
  if(!roll)return false;
  // Owner (16 Dec): the dive always shows (the clip starts by
  // LAB_ROLL_TRIM.maxStartSeconds): the roll covers the clip's own travel
  // from there, past the dodge's share if need be, or, with no room for
  // it, there is no roll (the hop and the spacing carry it on).
  if(roll.clipMeters!==undefined&&roll.clipMeters>meters+.05){
    if(roll.clipMeters>roomOut){
      combatLog.add(now,"move",id,`no room to roll (the dive needs ${roll.clipMeters.toFixed(2)} m, ${roomOut.toFixed(2)} m to the edge)`);
      body.cancelEscapeRoll();
      return false;
    }
    meters=roll.clipMeters;
    roll=body.escapeRoll(rate,kneel,meters)??roll;
  }
  const away=wayOut.clone().multiplyScalar(meters);
  const to=actor.root.position.clone().add(away);
  const way=wayOut;
  // Never faster than a defending body moves (FIGHTER_STATE_RULES): the
  // whole roll trimmed to 2.8 m peaked at 5.5 m/s. Played slower instead,
  // so its feet still match its travel.
  const peak=peakMps(roll.profile,meters,roll.ms),limit=FIGHTER_STATE_RULES.defending.maxSpeed*ROLL_SPEED_SHARE;
  if(peak>limit){roll=body.escapeRoll(rate*limit/peak,kneel,meters)??roll;}
  const ms=roll.ms;
  body.suppressDodgeTravel();
  fighterEvent(actor,"defend",now,defenceTimeline("escape-roll",ms,DEFENCE_RECOVERY_MS,["evade"]));
  actor.play("dodge");
  // The body follows the trimmed clip's own travel (6c close-out).
  movement.dodgeAway(actor.root,away,now,ms,meters,roll.profile);
  rollFacing={id,yaw:Math.atan2(away.x,away.z),ends:now+ms};
  const opens=session.deferCounterWindow(id,now+ms);
  if(opens)rolledOpening={actorId:id,opensTick:session.state.counterWindow!.opensTick};
  // 6d stage C: the draw starts at the roll's lowest point (drawLeadMs),
  // so the shot looses as the roll ends (owner, 16 Dec).
  if(opens&&ESCAPE_ROLL.riseIntoDraw&&bowEquipped(id))rollRise={id,at:now+Math.max(0,ms-roll.drawLeadMs)};
  updateHud();
  combatLog.add(now,"move",id,`rolls clear after the perfect dodge: ${Math.round(THREE.MathUtils.radToDeg(threat.root.position.clone().sub(actor.root.position).setY(0).angleTo(way)))} deg from facing the blade, ${meters.toFixed(2)} m in ${Math.round(ms)} ms, `+
    `${to.distanceTo(threat.root.position).toFixed(2)} m from the opponent (the dodge covered ${dodged.toFixed(2)} m; `+
    `clip from ${roll.startSeconds.toFixed(2)} s, ${roll.clipMeters?Math.round(meters/roll.clipMeters*100):"?"}% of its travel)`+
    (opens?"; its opening waits until it comes up"+(kneel?", kneeling":""):""));
  return true;
}
/** Owner (24 Dec): a blow high enough to pass overhead is ducked, which
 * keeps the fighter in reach to answer it (the dodge's opening). The player
 * means to by dodging with no direction; an opponent with a blade by its
 * temper. Whether it clears is the blade's path (Evasion), as it reads it. */
const DUCK={chance:.45,aggressionWeight:.8};
function meansToDuck(id:"hero"|"enemy"):boolean{
  if(bowEquipped(id)||wounds[id].lameness()>=BODY_CONDITION.lameFrom)return false;
  return id==="hero"&&manual?desired.lengthSq()<=.01:
    strayRandom()<DUCK.chance+(aggressionOf(id)-.5)*DUCK.aggressionWeight;
}
/** 6c: the blade around its coming strike (seconds of clip) that an
 * evasion is tested against. */
const EVASION_BLADE_OFFSETS=[-.12,-.08,-.04,0,.04,.08,.12] as const;
const EVASION_TRAVEL:Readonly<Record<EvasionWay,DodgeTravel>>={back:"back",left:"left",right:"right",duck:"short",jump:"jump"};
/** 6c (Evasion): the way out of a blade, chosen against its coming path on
 * the real bodies as this fighter reads it (insight), each way posed by its
 * own dodge clip. `back` is the arena-aware way back (planDodge). Null when
 * the path or the clips are not there (the line-based choice stands). */
function evasionFor(actor:AnimatedWarrior,attacker:AnimatedWarrior,now:number,back:THREE.Vector3,toward:THREE.Vector3,
  /** Owner (15 Dec): the roll's way, for a dodge made with the intent to
   * roll: among the ways that clear, the one most along it (Evasion). */
  rollToward?:THREE.Vector3|null):
  {travel:DodgeTravel;away:THREE.Vector3;meters:number;ms:number;profile:((t:number)=>number)|undefined;note:string}|null{
  const body=skinned(actor),blade=skinned(attacker)?.strikeAhead(EVASION_BLADE_OFFSETS);
  const pending=session.state.pending;
  if(!body||!blade||!pending)return null;
  const id=actor===hero?"hero":"enemy";
  const untilMs=Math.max(0,(pending.hits[pending.hitIndex]?.impactTick??pending.impactTick)-now);
  actor.root.updateWorldMatrix(true,false);
  const inv=actor.root.getWorldQuaternion(new THREE.Quaternion()).invert();
  const local=(v:THREE.Vector3)=>v.clone().applyQuaternion(inv);
  const path=blade.map(b=>({ms:untilMs+b.dt*1000,base:actor.root.worldToLocal(b.base.clone()),tip:actor.root.worldToLocal(b.tip.clone())}));
  const mob=mobility(id);
  // The jump this body can make now: its build and its stamina (owner: an
  // athletic defender can use an athletic jump).
  const look=id==="hero"?LAB_PLAYER_LOOK:opponent;
  const tier=jumpTier(look.body["macro/weight"]??.5,look.body["macro/muscle"]??.5,stamina.share(id));
  body.jumpTier=tier;
  const left=new THREE.Vector3(toward.z,0,-toward.x);
  const straightBack=toward.clone().negate();
  const ways:{way:EvasionWay;away:THREE.Vector3;meters:number;ms:number}[]=[
    {way:"back",away:back.clone().setY(0).normalize(),meters:EVASION_CONFIG.hop.meters,ms:EVASION_CONFIG.hop.ms},
    {way:"left",away:left.clone(),meters:EVASION_CONFIG.sidestep.meters,ms:EVASION_CONFIG.sidestep.ms},
    {way:"right",away:left.clone().negate(),meters:EVASION_CONFIG.sidestep.meters,ms:EVASION_CONFIG.sidestep.ms},
    {way:"duck",away:straightBack,meters:EVASION_CONFIG.duck.meters,ms:EVASION_CONFIG.duck.ms},
    {way:"jump",away:straightBack,meters:EVASION_CONFIG.jump.meters,ms:EVASION_CONFIG.jump.ms},
  ];
  // Physics stage 1: a way with travel of its own goes on its clip's curve.
  const curves=new Map(ways.map(w=>[w.way,body.dodgeCurve(EVASION_TRAVEL[w.way])] as const));
  const fit=(w:{way:EvasionWay;meters:number;ms:number})=>{
    const c=curves.get(w.way);
    return c?{meters:c.meters*dodgeShare(mob.dodgeDistance),ms:c.ms,profile:c.profile}:{meters:w.meters*mob.dodgeDistance,ms:w.ms};
  };
  const options:EvasionOption[]=ways.map(w=>{
    const shown=body.evasionBody(EVASION_TRAVEL[w.way]);
    const f=fit(w),meters=f.meters,d=local(w.away);
    const land=actor.root.position.clone().addScaledVector(w.away,meters);
    return {way:w.way,clipId:shown?.clipId??null,bodyAt:ms=>shown?.at(ms)??null,
      move:{dir:[d.x,d.z],meters,ms:f.ms,...(f.profile?{profile:f.profile}:{})},stamina:meters,
      inArena:actor.root.position.clone().addScaledVector(w.away,meters*1.2).setY(0).length()<OUTSKIRTS.radius,
      room:escapeRoom(land,attacker.root.position)};
  });
  const insight=id==="hero"?HERO_NATURE.insight:enemyBrain.profile.insight??.5;
  const read=evasionRead(insight,[strayRandom(),strayRandom(),strayRandom()]);
  const pref=rollToward?local(rollToward):null;
  const choice=chooseEvasion(path,options,read,undefined,pref?[pref.x,pref.z]:undefined,!pref&&meansToDuck(id)?"duck":null);
  if(!choice)return null;
  const w=ways.find(x=>x.way===choice.way)!;
  const s=choice.scores.find(x=>x.way===choice.way)!;
  const all=choice.scores.map(x=>`${x.way} ${x.clearance.toFixed(2)}`).join(", ");
  const offered=options.filter(o=>!o.clipId&&(o.way!=="jump"||tier)).map(o=>o.way);
  if(choice.way==="jump"&&tier)stamina.effort(id,"jump",JUMP_ABILITY.effortPoints[tier],now);
  const f=fit(w);
  return {travel:EVASION_TRAVEL[choice.way],away:w.away,meters:f.meters,ms:f.ms,profile:f.profile,
    note:`evades ${choice.way} against the blade's path as read (${s.clears?"clears":"best"} ${s.clearance.toFixed(2)} m; ${all}; `+
      `read off by ${read.heightMeters.toFixed(2)} m high, ${read.sideMeters.toFixed(2)} m side, ${Math.round(read.timingMs)} ms`+
      (offered.length?`; no clip for ${offered.join(", ")}`:"")+
      (tier?`; can ${tier==="athletic"?"jump high":"hop"}`:"; too heavy or tired to jump")+")"};
}
/** Owner (16 Dec): the short dodge (LAB_SHORT_DODGES). slipRegions: the
 * regions a shot is slipped from (the body bends, the feet stay); below
 * them it steps aside for stepMs of its side dodge's own stride (0.5-0.6 m
 * on a balanced body), the clip handed back to the guard as the step ends. */
const SHORT_DODGE={slipRegions:["head","neck"] as readonly string[],stepMs:320};
/**
 * Owner (16 Dec): a fighter running (a charge, a closing step) dodges an
 * arrow in its stride: the run goes on, the dodge layered on it. A shot at
 * the head: the upper body slips. Below: a quick side step, its ground laid
 * over the run (the run's path shifts with it), the body leaning into it.
 * The same rule for both fighters.
 */
const STRIDE_DODGE={minMps:1.5,meters:.55,ms:240,leanDeg:12};
const strideDodgeUntil:Record<"hero"|"enemy",number>={hero:-Infinity,enemy:-Infinity};
const strideSteps:Record<"hero"|"enemy",{dir:THREE.Vector3;meters:number;from:number;ms:number;done:number}|null>={hero:null,enemy:null};
/** Running fast enough to dodge in its stride. */
function inStride(actor:AnimatedWarrior):boolean{
  const kind=movement.activity(actor.root);
  return (kind==="step"||kind==="approach")&&movement.paceOf(actor.root)>=STRIDE_DODGE.minMps;
}
/** Dodging in its stride now (its clip stays the run's). */
const dodgingInStride=(id:"hero"|"enemy",now:number):boolean=>now<strideDodgeUntil[id];
function strideDodge(actor:AnimatedWarrior,id:"hero"|"enemy",region:string|null,aside:THREE.Vector3,now:number,why:string):void{
  const body=skinned(actor)!;
  // Until its defence settles (strideStepFrame clears it).
  strideDodgeUntil[id]=Infinity;
  const pace=movement.paceOf(actor.root);
  if(region!==null&&SHORT_DODGE.slipRegions.includes(region)){
    body.slip({x:aside.x,z:aside.z},REFLEX_SLIP.slipDeg);
    combatLog.add(now,"move",id,`slips ${why} in its stride: the head and upper body bend ${REFLEX_SLIP.slipDeg} deg off its line, the run goes on at ${pace.toFixed(1)} m/s`);
    return;
  }
  const room=rayToCircle(actor.root.position,aside,OUTSKIRTS.radius-DODGE_EDGE_METERS);
  const meters=Math.min(STRIDE_DODGE.meters*mobility(id).dodgeDistance,room);
  strideSteps[id]={dir:aside.clone().setY(0).normalize(),meters,from:now,ms:STRIDE_DODGE.ms,done:0};
  body.slip({x:aside.x,z:aside.z},STRIDE_DODGE.leanDeg);
  combatLog.add(now,"move",id,`steps out of ${why} in its stride: ${meters.toFixed(2)} m aside in ${STRIDE_DODGE.ms} ms, leaning ${STRIDE_DODGE.leanDeg} deg, the run goes on at ${pace.toFixed(1)} m/s`);
}
/** Lays each stride step's ground over the run, fast out, then settled. */
function strideStepFrame(now:number):void{
  for(const id of ["hero","enemy"] as const){
    if(strideDodgeUntil[id]===Infinity&&fighters[id].state!=="defending")strideDodgeUntil[id]=now;
    const s=strideSteps[id];
    if(!s)continue;
    const t=Math.min(1,(now-s.from)/s.ms),share=1-(1-t)*(1-t);
    (id==="hero"?hero:enemy).root.position.addScaledVector(s.dir,(share-s.done)*s.meters);
    s.done=share;
    if(t>=1)strideSteps[id]=null;
  }
}
/** Where the coming shot would meet this body as it stands (null: none). */
function shotRegion(defender:AnimatedWarrior):string|null{
  const pending=session.state.pending,path=pending?.projectileGeometry?.incoming;
  if(!pending||!path)return null;
  const release=path.kind==="ballistic"?path.startTick:path.segments[0]!.startTick;
  const volumes=defender===hero?heroHitVolumes:enemyHitVolumes;
  return volumes.firstTrajectoryContact(path,release,pending.impactTick+ARROW_LATE_MS)?.actualRegionId??null;
}
/** A short step's end: the clip hands back to the guard as the body stops. */
const shortStepEnds:{hero:number|null;enemy:number|null}={hero:null,enemy:null};
function shortDodgeMove(actor:AnimatedWarrior,id:"hero"|"enemy",side:"left"|"right",kind:"slip"|"step",
  dir:THREE.Vector3,now:number,why:string):void{
  const body=skinned(actor)!;
  const curve=body.shortDodge(side,kind);
  body.suppressDodgeTravel();
  if(kind==="slip"||!curve){
    // The lean's own sway (0.15 m at the hips) and the upper body slipped
    // off the flight's line (the hit volumes move with the bones).
    body.slip({x:dir.x,z:dir.z},REFLEX_SLIP.slipDeg);
    combatLog.add(now,"move",id,`slips ${why}: bends ${side} off its line, feet planted (${LAB_SHORT_DODGES.slip[side]}, upper body ${REFLEX_SLIP.slipDeg} deg)`);
    return;
  }
  // The stride's first stepMs (less, tired), on the clip's own curve.
  const ms=Math.min(curve.ms,SHORT_DODGE.stepMs*mobility(id).dodgeDistance);
  const share=Math.max(1e-3,curve.profile(ms/curve.ms));
  const room=rayToCircle(actor.root.position,dir,OUTSKIRTS.radius-DODGE_EDGE_METERS);
  const meters=Math.min(curve.meters*share,room);
  movement.dodgeAway(actor.root,dir,now,ms,meters,t=>curve.profile(t*ms/curve.ms)/share);
  shortStepEnds[id]=now+ms;
  combatLog.add(now,"move",id,`steps ${side} out of ${why}: ${meters.toFixed(2)} m in ${Math.round(ms)} ms on ${curve.clipId}'s own stride`+
    (meters<curve.meters*share-.01?" (arena edge)":""));
}
/** Owner (15 Dec): a perfect dodge of a blade by a fighter that rolls out of
 * it (an archer, ESCAPE_ROLL) is made with the intent to roll: known at the
 * press, as its grade is. The same rule for both fighters. */
function rollIntended(id:"hero"|"enemy",grade:string):boolean{
  return skinnedActors&&!legacyMotion&&ESCAPE_ROLL.rollGrades.includes(grade)&&pendingMelee()&&spacingClass(id)==="ranged"&&
    bowEquipped(id);
}
/** Owner (16 Dec): a dive straight back turned the archer's back on the
 * blade ("looks wrong direction"): the roll's way turns at most
 * ROLL_MAX_TURN_DEG from facing its threat (deg), back and across, the
 * side with more room. 6d (seed 13): nor does it close on its threat: the
 * way the dodge chose is kept from the dodge's start, and a dodge that
 * carried the archer past the blade left it pointing at the swordsman (7
 * deg from facing, the roll ending 1.14 m from it and its counter refused
 * as too close). So it turns at least ROLL_MIN_TURN_DEG (across). */
const ROLL_MAX_TURN_DEG=110,ROLL_MIN_TURN_DEG=90;
function capRollTurn(actor:AnimatedWarrior,threat:AnimatedWarrior,way:THREE.Vector3):THREE.Vector3{
  const facing=threat.root.position.clone().sub(actor.root.position).setY(0).normalize();
  const w=way.clone().setY(0).normalize();
  const deg=THREE.MathUtils.radToDeg(facing.angleTo(w));
  if(deg>=ROLL_MIN_TURN_DEG&&deg<=ROLL_MAX_TURN_DEG)return w;
  const up=new THREE.Vector3(0,1,0),rad=(deg<ROLL_MIN_TURN_DEG?ROLL_MIN_TURN_DEG:ROLL_MAX_TURN_DEG)*Math.PI/180;
  const side=(sign:number)=>facing.clone().applyAxisAngle(up,sign*rad);
  // Its own side first (the way's lean), else the side with more room.
  const lean=Math.sign(facing.x*w.z-facing.z*w.x)||1;
  const room=(d:THREE.Vector3)=>rayToCircle(actor.root.position,d,OUTSKIRTS.radius-DODGE_EDGE_METERS);
  const a=side(-lean),b=side(lean);
  return room(a)>=room(b)*.8?a:b;
}
/** The way out a roll will take from here (escapePlan), as a unit vector. */
function rollHeading(actor:AnimatedWarrior,threat:AnimatedWarrior):THREE.Vector3{
  const plan=escapePlan(actor.root.position,threat.root.position,ESCAPE_ROLL.meters);
  const d=plan.to.clone().sub(actor.root.position).setY(0);
  return capRollTurn(actor,threat,d.lengthSq()>1e-6?d.normalize():actor.root.position.clone().sub(threat.root.position).setY(0).normalize());
}
function dodgeMove(actor:AnimatedWarrior,attacker:AnimatedWarrior,now:number,grazed=false,rollIntent=false):void{
  const body=skinned(actor);
  const id=actor===hero?"hero":"enemy";
  dodgeFrom[id]=actor.root.position.clone();
  const way=rollIntent&&!grazed?rollHeading(actor,attacker):null;
  rollWay[id]=way;
  // With the intent to roll: the dodge leans toward the roll's way and the
  // body turns into it in the air (one action, two clips).
  const lean=(d:THREE.Vector3):THREE.Vector3=>way?d.clone().setY(0).normalize().multiplyScalar(1-ESCAPE_ROLL.intentLeanShare)
    .addScaledVector(way,ESCAPE_ROLL.intentLeanShare).normalize():d;
  const turnInto=(ms:number):void=>{
    if(way)rollFacing={id,yaw:Math.atan2(way.x,way.z),from:now+ms*ESCAPE_ROLL.intentTurnFromShare,ends:now+ms+ROLL_INTENT_HOLD_MS};
  };
  if(body&&!legacyMotion){
    // C6.6: the dodge suits what comes. A blade: back, out of its reach (a
    // back hop). An arrow or a thrown blade: stepping back keeps you on its
    // line, so sideways, left or right, whichever stays in the arena (a
    // sidestep that way). Either way a quick burst, fast at the start, done
    // before the strike lands (it is pressed at most ~0.3 s before); the
    // clip plays in place over it.
    const move=session.state.pending?session.catalog.attacks[session.state.pending.moveId]:undefined;
    const ranged=move?.delivery==="ranged_projectile";
    // Phase 2: the way is chosen from what comes, read from the attacker's
    // blade (StrikeLine): a sweep, straight back out of its reach; an
    // overhead or a thrust, back and off its line, away from its side; an
    // arrow, sideways. Within the arena either way.
    // Phase 5: read from the weapon as it shows now (readVisibleStrike), not
    // from the swing still to come; the swing's own line is logged beside it.
    const line=ranged?null:skinned(attacker)?.visibleStrike()??null;
    const coming=ranged||!line?null:skinned(attacker)?.nextStrikeLine()?.kind??null;
    const toward=attacker.root.position.clone().sub(actor.root.position).setY(0).normalize();
    const left=new THREE.Vector3(toward.z,0,-toward.x);
    const bladeSide=line?line.tipWorld.clone().sub(actor.root.position).setY(0).dot(left):null;
    // Tired, it carries less far (stamina).
    const reach=(grazed?DODGE_GRAZE_METERS:ranged?DODGE_SIDE_METERS:DODGE_CLEAR_METERS)*mobility(actor===hero?"hero":"enemy").dodgeDistance;
    const plan=planDodge(ranged?"ranged":line?.kind??null,toward,bladeSide,
      away=>actor.root.position.clone().addScaledVector(away,reach*1.2).setY(0).length()<OUTSKIRTS.radius,
      undefined,
      // Lands where the next dodge still has room (owner: never cornered).
      away=>escapeRoom(actor.root.position.clone().addScaledVector(away,reach),attacker.root.position),
      ESCAPE_ROOM_CONFIG.needMeters);
    // Owner (16 Dec): a shot, or a blade dodged late, is answered by a
    // short dodge, never the blade's running sidestep: a slip for the head,
    // a side step below it, the body moving exactly as the clip's feet do.
    if(ranged||grazed){
      const side:"left"|"right"=plan.way==="left"||plan.way==="right"?plan.way:
        bladeSide!==null?(bladeSide>=0?"right":"left"):
        rayToCircle(actor.root.position,left,OUTSKIRTS.radius)>=rayToCircle(actor.root.position,left.clone().negate(),OUTSKIRTS.radius)?"left":"right";
      const region=ranged?shotRegion(actor):null;
      let aside=side==="left"?left:left.clone().negate(),why=ranged?`a shot at its ${region??"body"}`:"a blade it dodged late";
      // Owner (16 Dec): an athletic blade steps out of an arrow toward the archer.
      if(ranged&&spacingClass(id)==="melee"){
        const look=id==="hero"?LAB_PLAYER_LOOK:opponent;
        const tier=jumpTier(look.body["macro/weight"]??.5,look.body["macro/muscle"]??.5,stamina.share(id));
        const deg=forwardDodgeDeg(tier==="athletic",stamina.share(id),aggressionOf(id));
        if(deg>0){
          const sign=side==="left"?-1:1;
          aside=aside.clone().applyAxisAngle(new THREE.Vector3(0,1,0),sign*deg*Math.PI/180);
          if(aside.dot(toward)<0)aside=(side==="left"?left:left.clone().negate()).clone().applyAxisAngle(new THREE.Vector3(0,1,0),-sign*deg*Math.PI/180);
          why+=`, angled ${Math.round(deg)} deg toward the archer (athletic)`;
        }
      }
      if(ranged&&inStride(actor)){strideDodge(actor,id,region,aside,now,why);return;}
      shortDodgeMove(actor,id,side,region!==null&&SHORT_DODGE.slipRegions.includes(region)?"slip":"step",aside,now,why);
      return;
    }
    // 6c: against a blade, the way is chosen against its coming path as
    // this fighter reads it (Evasion): a hop back, a sidestep, a duck.
    const evasion=!ranged&&!grazed?evasionFor(actor,attacker,now,plan.away,toward,way):null;
    if(evasion){
      body.pickDodge(evasion.travel);
      body.suppressDodgeTravel();
      const dir=lean(evasion.away);
      const room=rayToCircle(actor.root.position,dir,OUTSKIRTS.radius-DODGE_EDGE_METERS);
      movement.dodgeAway(actor.root,dir,now,evasion.ms,Math.min(evasion.meters,room),evasion.profile);
      turnInto(evasion.ms);
      combatLog.add(now,"move",actor===hero?"hero":"enemy",evasion.note+
        (line?` (the blade shows a ${line.kind}; the swing is ${coming??"unknown"})`:"")+
        (way?`; with the intent to roll: leans ${Math.round(angleDeg({x:evasion.away.x,z:evasion.away.z},{x:dir.x,z:dir.z}))} deg toward the roll's way and turns into it in the air`:""));
      return;
    }
    body.pickDodge(plan.way==="left"?"left":plan.way==="right"?"right":"back");
    body.suppressDodgeTravel();
    // It ends where it lands (no spring back) at a body's speed: ~4.7 m/s
    // at its peak where the old 0.3 s dash peaked near 24 m/s.
    // A diagonal covers more ground to keep its back share; it takes
    // longer by the same factor, so its speed stays a body's (the 5 m/s
    // defending limit in CombatInvariants).
    const scale=grazed?1:plan.distanceScale;
    // Never out of the arena: at its edge the dodge is shorter (the way it
    // takes stays; it found none that fits in full).
    const room=rayToCircle(actor.root.position,plan.away,OUTSKIRTS.radius-DODGE_EDGE_METERS);
    // Physics stage 1: on the picked clip's own curve when it travels (a
    // sidestep, a hop back), as far as it goes (tired, a little less).
    const curve=grazed?null:body.dodgeCurve();
    const dir=lean(plan.away);
    if(curve)movement.dodgeAway(actor.root,dir,now,curve.ms,
      Math.min(curve.meters*dodgeShare(mobility(actor===hero?"hero":"enemy").dodgeDistance),room),curve.profile);
    else movement.dodgeAway(actor.root,dir,now,(ranged?DODGE_SIDE_MS:DODGE_BACK_MS)*scale,Math.min(reach*scale,room));
    turnInto(curve?curve.ms:(ranged?DODGE_SIDE_MS:DODGE_BACK_MS)*scale);
    combatLog.add(now,"move",actor===hero?"hero":"enemy",`dodge way ${plan.way}`+
      (line?` from a ${line.kind} as it shows (blade ${bladeSide!>=0?"left":"right"} ${Math.abs(bladeSide!).toFixed(2)} m; the swing is ${coming??"unknown"}${coming&&coming!==line.kind?", misread":""})`:
        ranged?" from an arrow":" (no strike line)"));
    return;
  }
  const travel=body?.pickDodge();
  movement.dodge(actor.root,attacker.root,now,travel==="back"?950:750,
    travel==="back"?2.2:travel==="short"?.9:2,travel==="back"?"back":"side");
}
/** R0 feel measurements (skinned Lab): defence response timelines and the
 * weapon-to-body gap at each melee impact. */
const feelDefences:DefenceTimeline[]=[];
/** R4: when each fighter's defence motion started (it isn't restarted at
 * the strike), and the lockout after a whiffed (too early) press. */
const defenceShownAt=new Map<string,number>();
const DEFENCE_SHOWN_MS=1500,DODGE_WHIFF_MS=450,PARRY_WHIFF_MS=320;
let defenceLockUntil=-Infinity;
/** The hero's reaction window for the strike coming (page clock, ms), for
 * the review: when a press is accepted, the target, when it closes. */
function heroReactionWindow(now:number){
  const pending=session.state.pending;
  if(!pending||pending.defenderId!=="hero"||presentation!=="windup")return null;
  const options=session.legalReactions().map(o=>({technique:o.technique,
    opens:defenseOpeningTick(pending,o),target:o.targetTick,closes:o.targetTick+o.timing.lateTicks,
    perfect:o.timing.perfectTicks,good:o.timing.goodTicks}));
  return {now,locked:now<defenceLockUntil,options};
}
/** R4: a defence lands with weight: a perfect one stops time briefly and
 * punches the camera (a parry also sparks, see playOutcome); a good one less. */
function defenceFeedback(kind:"dodge"|"parry"|"intercept",grade:string,target:AnimatedWarrior,now:number):void{
  if(reduceMotion)return;
  const perfect=grade==="perfect";
  if(kind==="dodge"){
    // The opponent's dodge plays at full speed (SLOW_MOTION_POLICY: no
    // freeze or slowing for its defences).
    if(SLOW_MOTION_POLICY.forHeroOnly&&target!==hero)return;

    director.impact(perfect?.18:.08,perfect?.35:.15);
  }else if(kind==="parry"&&perfect){

    director.impact(.5,.6);
    // Keep the existing perfect-parry slow-motion policy separate from the arm hold.
    const parrier=target===hero?"hero":"enemy";
    if(!slowmoOff&&skinnedActors&&!legacyMotion&&defenceSlowMotionAllowed(parrier,pendingRanged(),now,defenceSlowmoAt)){
      defenceSlowmoAt=now;
      const c=IMPACT_SLOWMO.perfectParry;
      labSlowMotion(c.scale,c.ms+110,c.easeMs,110);
      combatLog.add(now,"camera",target===hero?"hero":"enemy",`perfect parry slow motion x${c.scale} for ${c.ms} ms of game time`);
    }
  }
}
/** R3: the last melee close (run and lunge split). */
let lastStrikePlan:(StrikeWarpPlan&{gap:number;stop:number})|null=null;
const feelContacts:{attacker:string;moveId:string;gapMeters:number|null;atMs:number;
  separation?:number;clip?:string|null;clipSeconds?:number|null;motion?:string|null;
  plan?:Record<string,number>|null;root?:number|null;local?:Record<string,unknown>|null;track?:Record<string,unknown>;outcome?:Record<string,unknown>}[]=[];
/** R0 report: slide per actor and state, defence latencies, contact gaps. */
function feelReport(){
  const d=skinned(hero)?.defenceTiming;
  const timelines=feelDefences.map(t=>{
    // The actor's own timeline belongs to the latest defence only.
    const own=t===feelDefences[feelDefences.length-1]&&d&&d.motionAt>=t.inputAt-1?d:null;
    return defenceLatencies({...t,motionAt:own?.motionAt,firstFrameAt:own?.firstFrameAt??undefined,
      evadedAt:own?.evadedAt??undefined});
  });
  return {slide:{hero:skinned(hero)?.feel.slide,enemy:skinned(enemy)?.feel.slide},
    ground:{hero:skinned(hero)?.feel.ground,enemy:skinned(enemy)?.feel.ground},
    defences:timelines,contacts:feelContacts,strike:lastStrikePlan};
}
// The slide report sorts its samples: refreshed twice a second, not per frame.
let feelAt=-Infinity,feelLast:ReturnType<typeof feelReport>|undefined;
function feelCached(now:number){
  if(!feelLast||now-feelAt>=500){feelLast=feelReport();feelAt=now;}
  return feelLast;
}
// Phase 2: one contact per blow. The impact cue (due a moment after the
// blow's tick) and the loop's resolution at that tick both record it, so
// a blow resolved before its cue still has its weapon-to-body gap.
let contactKey="";
function recordContact(attacker:AnimatedWarrior,defender:"hero"|"enemy",now:number):void{
  if(!skinnedActors)return;
  const pending=session.state.pending;
  const key=pending?`${pending.attackerId}|${pending.moveId}|${pending.impactTick}|${pending.hitIndex}`:"";
  if(key&&key===contactKey)return;
  contactKey=key;
  const segment=skinned(attacker)?.weaponSegment()??null;
  const volumes=(defender==="hero"?heroHitVolumes:enemyHitVolumes).describe();
  const gap=segment?segmentSphereGap(segment.base,segment.tip,volumes):null;
  const shown=skinned(attacker)?.presentation;
  feelContacts.push({attacker:attacker===hero?"hero":"enemy",moveId:pending?.moveId??"?",
    gapMeters:gap===null?null:Math.round(gap*1000)/1000,atMs:Math.round(now),
    // What the attacker showed at the contact (the strike's clip and how
    // far into it), and how far apart the fighters stood.
    separation:Math.round(movement.separation(hero.root,enemy.root)*1000)/1000,
    clip:shown?.clip??null,clipSeconds:shown?Math.round(shown.clipSeconds*1000)/1000:null,
    motion:shown?.motion??null,plan:lastStrikePlan&&{gap:Math.round(lastStrikePlan.gap*100)/100,
      stop:Math.round(lastStrikePlan.stop*100)/100,approach:Math.round(lastStrikePlan.approachMeters*100)/100,
      approachMs:Math.round(lastStrikePlan.approachMs),scale:Math.round(lastStrikePlan.scale*100)/100,
      lunge:Math.round(lastStrikePlan.strikeTravelMeters*100)/100},
    root:shown?.rootMotion?Math.round(shown.rootMotion.travel*100)/100:null,
    local:segment?(()=>{const r=attacker.root;const f=(v:THREE.Vector3)=>r.worldToLocal(v.clone()).toArray().map(x=>Math.round(x*100)/100);
      return {base:f(segment.base),tip:f(segment.tip),reach:(lastStrikePlan as {measuredReach?:number|null}|null)?.measuredReach??null};})():null,
    track:{...trackNote,sepAtCommit:trackNote.sepAtCommit===null?null:Math.round(trackNote.sepAtCommit*100)/100}});
  if(feelContacts.length>40)feelContacts.shift();
  const c=feelContacts[feelContacts.length-1]!;
  combatLog.add(now,"contact",c.attacker,`${c.moveId} weapon-to-body ${c.gapMeters??"?"} m, sep ${c.separation} m, `+
    `clip ${c.clip??"-"}@${c.clipSeconds??"-"}s, planned stop ${lastStrikePlan?.stop.toFixed(2)??"-"} m`);
}
const markScale=():number=>Math.min(heroFraming,enemyFraming);
function applyMarkScale():void{
  const k=markScale();
  (host as HTMLElement).style.setProperty("--lab-mark-scale",k.toFixed(3));
  visualFeedback.setScale(k);
  surfaceMarks.setScale(k);
}
/** Where each fighter starts an encounter (the circling moves the movement
 * controller's "home" with them; a new encounter starts from here). */
const heroStart=HERO_HOME.clone(),enemyStart=ENEMY_HOME.clone();
function placeAtStart():void{
  movement.rehome(hero.root,heroStart);
  movement.rehome(enemy.root,enemyStart);
  movement.reset();
  hero.face(enemy.root.position);enemy.face(hero.root.position);
}
skinned(hero)?.onBody(info=>{
  heroHitVolumes.rebind(info.hitVolumes);
  // The old composition at human scale: the fighters' places close in about
  // their midpoint by the player's height over the proxy's, and the camera's
  // offsets scale the same way, so the player keeps its screen share and
  // the opponent shows its true size beside it (C6.6 phase A). The combat
  // ranges are unaffected: the start stays beyond 5 m and inside every
  // engage range.
  const k=info.heightMeters/PROXY_HEIGHT_METERS.archer;
  const middle=HERO_HOME.clone().add(ENEMY_HOME).multiplyScalar(.5);
  const place=(home:THREE.Vector3)=>{
    const p=middle.clone().addScaledVector(home.clone().sub(middle),k);
    p.y=home.y;return p;
  };
  heroStart.copy(place(HERO_HOME));
  enemyStart.copy(place(ENEMY_HOME));
  placeAtStart();
  director.setFraming(k,undefined);
  heroFraming=k;
  applyMarkScale();
  // Arrows sized to the archer.
  const arrow=arrowVisualScale(info.heightMeters);
  projectiles.setScale(markScale(),arrow);
});
skinned(enemy)?.onBody(info=>{
  enemyHitVolumes.rebind(info.hitVolumes);
  enemyFraming=info.heightMeters/PROXY_HEIGHT_METERS.rakshasa;
  applyMarkScale();
  director.setFraming(undefined,info.heightMeters/PROXY_HEIGHT_METERS.rakshasa);
});
const aimCursor = new AimCursor();
let hoveredRegion: string | null = null;
let shotSnapshot: AimSnapshot | null = null;
let pendingSpatialImpact: SpatialImpact | null = null;
let followthroughAim: AimSnapshot | null = null;
let incomingProjectileId: string | null = null;
let interceptorProjectileId: string | null = null;
let pendingInterceptRelease: { id:string; plan:InterceptionPlan } | null = null;
let lastClashTick=0;
const clashPoint = new THREE.Vector3();
const projectileTarget = new THREE.Vector3();
let impactWorldPoint: THREE.Vector3 | null = null;
/** C6.6 Phase 5: the opponent's skill (reaction delay, awareness, timing
 * error, from ENEMY_PROFILES); `?skill=novice|capable|elite`. */
const LAB_SKILL:keyof typeof ENEMY_PROFILES=(()=>{const v=labQuery.get("skill");
  return v&&v in ENEMY_PROFILES?v as keyof typeof ENEMY_PROFILES:"capable";})();
/** The opponent's temperament (@trilok/combat-ai TEMPERAMENTS), drawn from
 * its seed, and its own variation around tier and temperament
 * (sampleNature); `?temper=<id>` picks one, `?temper=fixed` keeps the tier
 * exactly. The same opponent seed gives the same nature. */
const LAB_TEMPER=labQuery.get("temper");
const opponentNature=():{profile:AIProfile;temper:string}=>{
  const tier=ENEMY_PROFILES[LAB_SKILL];
  if(LAB_TEMPER==="fixed")return {profile:tier,temper:"tier"};
  const temper=LAB_TEMPER&&isTemperament(LAB_TEMPER)?LAB_TEMPER:temperamentFor(opponentSeed|0);
  return {profile:sampleNature(tier,temper,opponentSeed|0),temper};
};
/** The opponent as the player reads it: its look, skill and temperament. */
const opponentTitle=():string=>{const t=opponentNature().temper;return `${opponent.label} · ${LAB_SKILL}${t==="tier"?"":", "+t}`;};
/** The player's own nature: general capability traits read by the same
 * rules as the opponent's (tunable; `?composure=0..1`, `?reflex=0..1`,
 * `?aggression=0..1`: how eagerly it presses an archer; `?endurance=0..1`:
 * its stamina). */
const HERO_NATURE=(()=>{const q=(k:string,d:number)=>{const v=Number(labQuery.get(k));return labQuery.has(k)&&Number.isFinite(v)?Math.max(0,Math.min(1,v)):d;};
  return {composure:q("composure",.7),reflex:q("reflex",ENEMY_PROFILES.capable.reflex),
    aggression:q("aggression",ENEMY_PROFILES.capable.aggression),reactionMs:ENEMY_PROFILES.capable.perceptionDelayTicks,
    insight:q("insight",ENEMY_PROFILES.capable.insight),
    endurance:q("endurance",ENEMY_PROFILES.capable.endurance)};})();
/** Encounters so far: with the opponent's seed it seeds the brain, so each
 * encounter varies but replays the same from its log. */
let encounterIndex=0;
// C6.6 Phase 5: every call to the brain is journaled (decision-journal),
// so the fight's decisions replay from the saved log and the seed.
let decisionJournal:DecisionJournal|null=null;
const newEnemyBrain=():EnemyCombatBrain=>{
  const made=journaledBrain(opponentNature().profile,
    (Math.imul(opponentSeed|0,0x9e3779b1)^Math.imul(encounterIndex+1,0x85ebca6b))|0||119,session.catalog);
  decisionJournal=made.journal;
  const p=made.brain.profile;
  combatLog.add(labNow(),"session","enemy",`nature: ${opponentTitle()} (aggression ${p.aggression.toFixed(2)}, defence ${p.defensePreference.toFixed(2)}, `+
    `reaction ${p.perceptionDelayTicks} ms, insight ${(p.insight??0).toFixed(2)}, composure ${(p.composure??0).toFixed(2)}, `+
    `reflex ${(p.reflex??0).toFixed(2)}, adaptability ${(p.adaptability??0).toFixed(2)})`);
  return made.brain;
};
let enemyBrain = newEnemyBrain();
/** B: both fighters' stamina (@trilok/combat-ai stamina.ts), made with the
 * opponent's nature; the same rules for both. */
const physiqueOf=(look:typeof opponent)=>({muscle:look.body["macro/muscle"]??.5,weight:look.body["macro/weight"]??.5,age:look.body["macro/age"]??.5});
const newStamina=():FighterStamina=>{
  const made=new FighterStamina({
    hero:{endurance:HERO_NATURE.endurance,build:LAB_PLAYER_LOOK.build,body:physiqueOf(LAB_PLAYER_LOOK)},
    enemy:{endurance:enemyBrain.profile.endurance??ENEMY_PROFILES.capable.endurance,build:opponent.build,body:physiqueOf(opponent)},
  },(now,who,text)=>combatLog.add(now,"fighter",who,text));
  combatLog.add(labNow(),"session","hero",made.describe("hero"));
  combatLog.add(labNow(),"session","enemy",made.describe("enemy"));
  return made;
};
let stamina = newStamina();
movement.onTravel=(actor,kind,meters,speed)=>{
  const id=actor===hero.root?"hero":"enemy",now=labNow();
  if(kind==="step"&&now<backingUntil[id])stamina.backAway(id,meters,speed,now);
  else stamina.travel(id,kind,meters*slopeEffort(movement.gradeOf(actor)),speed,now);
};
// Physics stage 1: a plan asked faster than the body can follow is given
// the time it needs.
movement.onStretch=(actor,kind,asked,given)=>{
  const id=actor===hero.root?"hero":"enemy",l=movement.limitsOf(actor);
  combatLog.add(labNow(),"move",id,`${kind} takes ${Math.round(given)} ms, not the ${Math.round(asked)} ms asked: its body `+
    `(accel ${l.accel.toFixed(1)} m/s^2, top ${l.topMps.toFixed(1)} m/s) cannot make it sooner`);
};
// Physics stage 1: a plan the body could not make (too far, too soon).
movement.onShortfall=(actor,kind,meters)=>{
  const id=actor===hero.root?"hero":"enemy",l=movement.limitsOf(actor);
  combatLog.add(labNow(),"move",id,`${kind} falls ${meters.toFixed(2)} m short of its plan when its time is up `+
    `(body limits: accel ${l.accel.toFixed(1)}, brake ${l.brake.toFixed(1)} m/s^2)`);
};
/** The hit the opponent has perceived (logged once). */
let perceivedHitKey:string|null=null;
let plannedEnemyDefense: DefenseIntent | null = null;
/** C6.6 Phase 5: each fighter's bow, nocked and drawn or not (BowReadiness). */
const bowReady = {hero: new BowReadiness(), enemy: new BowReadiness()};
function bowEquipped(id: "hero" | "enemy"): boolean {
  return session.state.actors[id]?.equippedId?.includes("bow") ?? false;
}
/** Since when the hero has aimed its shot (visible to the opponent). */
let heroAimSince: number | null = null;
/**
 * Each frame: the opponent sees the hero aiming (after its perception delay)
 * and readies its bow to answer; a draw let down shows as let down.
 */
function bowFrame(now: number): void {
  // A short side step hands its clip back to the guard as the body stops
  // (its stride would otherwise run on in place).
  for (const n of ["hero", "enemy"] as const) {
    const at = shortStepEnds[n];
    if (at === null || now < at) continue;
    shortStepEnds[n] = null;
    const a = n === "hero" ? hero : enemy;
    const shownMotion = skinned(a)?.shownNow.motion;
    if (fighters[n].state === "defending" && shownMotion === "dodge") {
      skinned(a)?.commit(now);
      a.play("idle");
      combatLog.add(now, "anim", n, "its step is done: the stride hands back to the guard");
    }
  }
  if (rollRise && now >= rollRise.at) { readyBow(rollRise.id, now, "rises into the draw out of its roll"); rollRise = null; }
  if (heroAimSince !== null && now >= heroAimSince + enemyBrain.profile.perceptionDelayTicks && freeToDraw("enemy", now))
    readyBow("enemy", now, "sees the hero aim");
  // Aiming its own shot, the hero holds its draw (the opponent's own shot
  // has no aim phase: it shoots from its decision).
  if (heroAimSince !== null) bowReady.hero.holdAim(now);
  for (const id of ["hero", "enemy"] as const) {
    const state = bowReady[id].state(now);
    // A draw held too long is eased, in view: the bow lowers (its arrow
    // stays nocked), so a shot from it draws again first. Both fighters.
    if (bowShown[id] === "drawn" && state === "nocked")
      combatLog.add(now, "move", id, `bow: eases its draw after holding it ${(bowReady[id].config.holdMs / 1000).toFixed(1)} s (arrow stays nocked; drawn again in ${Math.round(bowReady[id].readyInMs(now))} ms)`);
    bowShown[id] = state;
    if (!isReadying(state) && skinned(id === "hero" ? hero : enemy)?.aimingBow) skinned(id === "hero" ? hero : enemy)?.setAiming(false);
  }
}
const bowShown: Record<"hero" | "enemy", BowReadinessState> = {hero: "empty", enemy: "empty"};
/** On its feet and in command of its arms: not reeling, falling or dodging. */
function freeToDraw(id: "hero" | "enemy", now: number): boolean {
  return ["ready", "moving"].includes(fighters[id].state) && !recovering(id === "hero" ? hero : enemy, now);
}
/** How fast this archer nocks and draws now: the same rule for both. */
function drawPace(id: "hero" | "enemy", now: number): number {
  if (!skinnedActors || legacyMotion) return 1;
  const arm = conditionOf(id).arm;
  return bowPace(drawRate(id, now), archerySkill(id), stamina.fatigue(id), Math.max(arm.left, arm.right));
}
/** A hit breaks the draw; one that staggers the archer shakes the arrow off the string. */
function breakDraw(id: "hero" | "enemy", now: number, weight: string): void {
  const bow = bowReady[id], was = bow.state(now), dropped = weight === "heavy";
  if (was === "empty" || !dropped && was === "nocked") return;
  if (dropped) bow.loose(); else bow.ease();
  bowShown[id] = bow.state(now);
  skinned(id === "hero" ? hero : enemy)?.setAiming(false);
  combatLog.add(now, "reaction", id, dropped ? "bow: staggered, it loses the arrow off its string" : "bow: the hit breaks its draw (arrow still nocked)");
}
/** A shot whose own time holds a full nock and draw: never loosed sooner
 * than the archer has drawn (a quick draw is snapped off undrawn). */
const drawsFirst = (move: AttackSpec): boolean =>
  move.delivery === "ranged_projectile" && move.impactOffsetTicks >= BOW_READINESS.nockMs + BOW_READINESS.drawMs;
/** A fighter starts readying its bow (it shows the nock and draw). */
function drawRate(id:"hero"|"enemy",now:number){
  return skinnedActors&&!legacyMotion?planEffort(id,"draw",now).rate:1;
}
function readyBow(id: "hero" | "enemy", now: number, why: string): void {
  const was = bowReady[id].state(now);
  if (!bowEquipped(id) || isReadying(was)) return;
  bowReady[id].ready(now,drawPace(id,now));
  skinned(id === "hero" ? hero : enemy)?.setAiming(true,bowReady[id].readyInMs(now));
  combatLog.add(now, "move", id, `bow: ${was === "nocked" ? "draws its nocked arrow" : "nocks and draws"} (${why}), drawn in ${Math.round(bowReady[id].readyInMs(now))} ms`);
}
/** The fighter's arrow is loosed (a shot or a countershot). */
function looseBow(id: "hero" | "enemy", now: number): void {
  if (bowReady[id].state(now) === "empty") return;
  bowReady[id].loose();
  if (id === "enemy") skinned(enemy)?.setAiming(false);
}
let enemyIntent = "OBSERVING";
let presentation: Presentation = "intro";
let phaseAt = labNow();
let noticeUntil = 0;
let enemyPauseUntil = 0;
let lastMessage = (skinnedActors ? "Your opponent: " + opponentTitle() + ". " : "") +
  "Choose a move. Basic strikes, guard and evade are free.";
const INTRO_MS = reduceMotion ? 250 : 1500;
const browserAim = manual ? null : new BrowserAimInput(renderer.domElement, aimCursor, {
  active: () => strikeAccepted(),
  aiming: () => aimedMoveChosen,
  press: device => strikePress(device),
  release: device => strikeRelease(device),
  cancel: () => strikeCancel(),
});
/**
 * C6.6 strike gesture (owner, 13 Dec): one input for every attack, every
 * device: hold to commit, aim while held, let go on the tell; the release
 * is the precision beat (no beat button, no bar). An aimed shot draws while
 * held and looses when let go (its beat: full draw, the aim settled); any
 * other move commits on the press and its swing is timed by the release
 * (each hit of a combo its own hold). Let go without acting: cancel.
 */
const strike = new StrikeGesture();
/** A shot being drawn while held: since when, and when it is fully drawn. */
let heldDraw: HeldArrow | null = null;
/** The hero's attack and hit a hold times (a release grades only that hit). */
let armedBeat: {startedTick: number; hitIndex: number} | null = null;
/** The hold started or armed a swing: its release reports a beat or its absence. */
let swingHeld = false;
/** An aimed move (free aim) is chosen in the hero's decision. */
let aimedMoveChosen = false;
const drawsWhileHeld = (move: AttackSpec | undefined): boolean =>
  move?.delivery === "ranged_projectile" && move.targeting?.mode === "free_aim";
function heroBeatOpen(): PendingAttack | null {
  const p = session.strike("hero");
  return p?.attackerId === "hero" && p.offense && p.offense.inputTick === null ? p : null;
}
function strikeAccepted(): boolean {
  if(binding.active||stuck)return false;
  return !runtimeFault && (isPlayerDecision() || heroCounterOpen(labNow()) || heroCounterRising(labNow()) || heroBeatOpen() !== null ||
    !!queueableIntent() || strike.held);
}
/** Pressed while the weapon is still on its way to the hand: it strikes with
 * that weapon once it is there (`tapped`: let go again meanwhile). */
let strikeWaits: {device: AimDevice; tapped: boolean} | null = null;
function strikeOnceArmed(): void {
  if (!strikeWaits || handsOf("hero")?.busy) return;
  const {device, tapped} = strikeWaits;
  strikeWaits = null;
  // (A bow only tapped was never drawn.)
  if (tapped && bowEquipped("hero")) return;
  strikePress(device);
  if (tapped) strikeRelease(device);
}
function strikePress(device: AimDevice): void {
  const now = labNow();
  if (!strikeAccepted() || heldDraw) return;
  if (handsOf("hero")?.busy) { strikeWaits = {device, tapped: false}; return; }
  // (What its hand has just closed on counts now: until the next frame it
  // was still empty-handed to the rules, and ran in instead of drawing.)
  weaponsFrame(now);
  if (heroCounterRising(now)) {
    // Kept for the opening a moment away (taken as the hero comes up).
    if (!rollCounterQueued) combatLog.add(now, "input", "hero", `counter tapped as it rises (${device}): taken as its opening opens`);
    rollCounterQueued = true;
    return;
  }
  if (!strike.press(now, device)) return;
  combatLog.add(now, "input", "hero", `holds to strike (${device})`);
  // Within an attack: the hold times its next hit.
  const open = heroBeatOpen();
  if (open && session.strike("hero")) { armedBeat = {startedTick: open.startedTick, hitIndex: open.hitIndex}; swingHeld = isSwing(open.moveId); return; }
  if (isPlayerDecision()) updateMovePicker();
  const move = session.catalog.attacks[manual&&bowEquipped("hero")?"arrow":commandDeck.selectedMoveId];
  if (isPlayerDecision() && !heroCounterOpen(now) && drawsWhileHeld(move)) {
    readyBow("hero", now, "draws to shoot");
    heldDraw = new HeldArrow(move!.id, now, now + bowReady.hero.readyInMs(now));
    heroAimSince = now;
    considerPress("enemy", "charges the draw", now, PURSUIT.chargeWithinMeters);
    updateHud();
    return;
  }
  startPlayerAttack(now);
  const p = heroBeatOpen();
  armedBeat = p ? {startedTick: p.startedTick, hitIndex: p.hitIndex} : null;
  // A swing reports its beat at the let-go; a shot that does not draw while
  // held (a recovering shot, a quick draw) has no let-go to report.
  swingHeld = isSwing(session.state.pending?.attackerId === "hero" ? session.state.pending.moveId : commandDeck.selectedMoveId);
}
const isSwing = (moveId: string | undefined): boolean =>
  !!moveId && session.catalog.attacks[moveId]?.delivery === "melee_contact";
function strikeRelease(device: AimDevice): void {
  const now = labNow();
  if (strikeWaits?.device === device) { strikeWaits.tapped = true; return; }
  const held = strike.release(now, device);
  if (held === null) return;
  combatLog.add(now, "input", "hero", `lets go (${device}) after ${Math.round(held)} ms`);
  if (heldDraw) {
    heldDraw.release(now);
    if(!tryLooseDraw(now)) {
      combatLog.add(now,"input","hero","release waits for dodge recovery");
      notice("SHOT QUEUED");
    }
    return;
  }
  // The hit the hold was for: the one armed at the press, or the first hit
  // of an attack that started while it was held (after a closing run or an
  // escape: the press began it).
  const p = heroBeatOpen();
  const armed = armedBeat ?? (p && p.hitIndex === 0 && p.startedTick >= now - held ? {startedTick: p.startedTick, hitIndex: 0} : null);
  const swung = swingHeld;
  armedBeat = null;
  swingHeld = false;
  const graded = p && armed && p.startedTick === armed.startedTick && p.hitIndex === armed.hitIndex && now < p.impactTick;
  // Held past the blow (or the swing ended first): it went without a beat.
  if (!graded) { if (swung) combatLog.add(now, "input", "hero", "lets the swing go after it landed (no beat)"); return; }
  const grade = session.captureOffense(now, "hero", true);
  runtimeGuard.record(now, "offense-beat", grade);
  combatLog.add(now, "input", "hero", `lets the swing go: ${grade} (beat ${Math.round(now - (p.startedTick + p.offense!.policy.targetOffsetTicks))} ms)`);
  if (grade === "perfect") sound.play("ui");
}
/** The release keeps its original timing through a dodge. A hit or cancel
 * clears it before recovery. Legality and Energy are checked at actual fire. */
function tryLooseDraw(now:number):boolean {
  const draw=heldDraw;
  if(!draw || draw.releasedAt===null)return false;
  const inputTick=draw.releasedAt;
  if(!isPlayerDecision(true) || (skinnedActors && fighters.hero.state==="defending") ||
      now<defenceLockUntil)return false;
  heldDraw = null;
  heroAimSince = null;
  const share = draw.share;
  combatLog.add(now, "input", "hero", `lets the draw go ${Math.round(inputTick - draw.since)} ms after drawing `+
    `(${share >= 1 ? `full draw +${Math.round(inputTick - draw.fullAt)} ms` : `${Math.round(share * 100)}% drawn`})`);
  startPlayerAttack(now, false, undefined, {moveId: draw.moveId, beatTick: draw.fullAt + SHOT_TIMING.settleMs, inputTick, drawnShare: share});
  const shot = session.strike("hero");
  heldDrawShownAt = shot?.attackerId === "hero" ? {since: draw.since, startedTick: shot.startedTick} : null;
  const grade = session.state.pending?.attackerId === "hero" ? session.state.pending.offense?.grade : null;
  if (grade) {
    runtimeGuard.record(now, "offense-beat", grade);
    combatLog.add(now, "input", "hero", `the shot's beat: ${grade} (${Math.round(inputTick - draw.fullAt - SHOT_TIMING.settleMs)} ms from the settled draw)`);
    if (grade === "perfect") sound.play("ui");
  }
  if(!shot && !plans.hero){
    bowReady.hero.ease();
    updateHud();
  }
  return true;
}
function strikeCancel(reason?:string): void {
  strikeWaits = null;
  if (!strike.cancel() && !heldDraw) return;
  armedBeat = null;
  swingHeld = false;
  if (heldDraw) {
    const now = labNow();
    heldDraw = null;
    heroAimSince = null;
    bowReady.hero.ease();
    bowShown.hero = bowReady.hero.state(now);
    skinned(hero)?.setAiming(false);
    combatLog.add(now,"input","hero",reason ? "draw ended: "+reason : "lowers the draw (let go without shooting)");
    if(reason==="hit")notice("DRAW BROKEN",true);
    if(!reason)updateHud();
  }
}
/**
 * The opponent times its own beats by the same rule: it lets each blow go
 * at the beat, off by its precision against the move's window
 * (releaseErrorTicks, seeded).
 */
let enemyBeat: {key: string; at: number} | null = null;
function enemyBeatFrame(now: number): void {
  const p = session.strike("enemy");
  if (p?.attackerId !== "enemy" || !p.offense || p.offense.inputTick !== null) { enemyBeat = null; return; }
  const key = p.startedTick + ":" + p.hitIndex;
  if (enemyBeat?.key !== key) enemyBeat = {key, at: p.startedTick + p.offense.policy.targetOffsetTicks +
    releaseErrorTicks(enemyBrain.profile.timingErrorTicks, p.offense.policy.perfectWindowTicks, strayRandom)};
  if (now < enemyBeat.at || now >= p.impactTick) return;
  try {
    const grade = session.captureOffense(now, "enemy", true);
    combatLog.add(now, "input", "enemy", `lets the blow go: ${grade} (beat ${Math.round(now - (p.startedTick + p.offense.policy.targetOffsetTicks))} ms)`);
  } catch { /* the attack moved on */ }
}


/** A foot coming down this fast in an attack is a landing (m/s). */
const LEAP_DOWN_MPS=2.4;
/** What of a body meets the ground, and how hard: a knockdown, a fall, a
 * roll and a corpse alike (BodyImpacts). */
const bodyImpacts={hero:new BodyImpacts(),enemy:new BodyImpacts()};
/** Whether this dodge or jump has pushed off yet. */
const pushedOff={hero:false,enemy:false};
const hipsNow=new THREE.Vector3();
function bodyOnGround(id:"hero"|"enemy",now:number){
  const actor=id==="hero"?hero:enemy,body=skinned(actor),low=quality==="low";
  // A dodge, a roll or a jump kicks the ground away behind it.
  const off=body?.shownNow.motion==="dodge",going=movement.velocityOf(actor.root).setY(0);
  if(!off)pushedOff[id]=false;
  else if(!pushedOff[id]&&going.length()>1.4){
    pushedOff[id]=true;
    effects.scuff(actor.root.position,going.multiplyScalar(-.45),Math.min(1,.45+going.length()*.12),now,low);
  }
  // (Standing, nothing but its feet can.)
  const at=body?.hipsAt(hipsNow);
  if(!body||!at||at.y-arena.groundHeight(at.x,at.z)>HIPS_LOW){bodyImpacts[id].reset();return;}
  bodyImpacts[id].sample(now,body.trunk(),(x,z)=>arena.groundHeight(x,z),(point,mps,way)=>{
    const k=Math.min(1,mps/6.5);
    effects.slam(point,.5+.85*k,.36+.34*k,now,low);
    if(way.length()>1)effects.scuff(point,way.clone().multiplyScalar(.5),k,now,low);
    sound.contact("thud",Math.min(1,.25+.75*k));
    if(mps>2.6)director.impact(.06+.16*k);
    combatLog.add(now,"move",id,`hits the ground at ${mps.toFixed(1)} m/s`);
  },(point,way)=>effects.scuff(point,way.clone().multiplyScalar(.4),Math.min(.8,way.length()*.16),now,low));
}
/** Hips under this (m) are on their way to the ground or on it. */
const HIPS_LOW=.68;
/** Open wounds bleed (Blood). */
function bleedFrame(now:number){
  if(skinnedActors)for(const actor of [hero,enemy]){
    const body=skinned(actor),lying=!!body&&(body.floored||body.limp!==null||fsm(actor).state==="down");
    body?.bleeding(now,(wound,at,out,grave,age)=>blood.bleed(wound,at,out,grave,age,lying,now,quality==="low"));
  }
  blood.update(now);
}
function sampleSteps(now:number){
  for(const id of ["hero","enemy"] as const){
    const actor=id==="hero"?hero:enemy;
    const sole=skinned(actor)?.soleSample();
    if(!sole){footfalls[id].reset();continue;}
    footfalls[id].sample(now,actor.root.position,sole,arenaGround,ARENA_PLINTH.radius,step=>{
      sound.play("step");
      if(!reduceMotion)footDust.emit(step,now,quality==="low"||display.fallback);
      // Down from a leap into its blow.
      const clip=skinned(actor)?.shownNow.clip;
      if((step.drop??0)>LEAP_DOWN_MPS&&fighters[id].state==="attacking"&&clip&&(CHARGE_CLIPS.has(clip)||clip.includes("jump")))
        effects.slam(step.point,Math.min(1.35,.55+.14*step.drop!),.4,now,quality==="low");
    });
    bodyOnGround(id,now);
  }
}

function notice(message: string, warning = false): void {
  feedback.textContent = message;
  feedback.className = warning ? "feedback visible warning" : "feedback visible";
  noticeUntil = labNow() + 1250;
}

function setPhase(next: Presentation, shot: CameraShot, now = labNow()): void {
  if (presentation !== next) defenseBuffer.clear();
  runtimeGuard.record(now,"phase",presentation+" -> "+next+" (turn "+session.state.turn+")");
  presentation = next;
  phaseAt = now;
  director.setShot(shot);
  if (next === "choice" || next === "victory" || next === "defeat" || next === "enemy_pause") {
    choreography.cancel();
  }
  updateHud();
}

/** C6.6: a fighter still staggered by a hit may not act yet (its reaction
 * plays out; LabActionStates). */
let heroWasRecovering = false;
let lastTellKey = "";
let chargedShotTick:number|undefined;
/** The strike the hero is answering (its bar marks the result). */
let currentStrikeKey = "";
/** The latest hit's weight (the review reads it). */
let lastHitWeight: {who: string; weight: HitWeight; moveId: string} | null = null;
/** Heavy blows taken in a roll, shown as it comes up (staggerFrame). */
/** When each fighter was last back on its feet after a knockdown (ms). */
let timesDown={hero:0,enemy:0};
/** Times each one's weapon has stuck in this fight, and the one in now. */
let timesStuck={hero:0,enemy:0};
let stuck:Stuck|null=null;
let staggerAfterRoll:Record<"hero"|"enemy",{blow:ReturnType<typeof blowDirection>|null;region:DamageBreakdown["actualRegionId"]}|null>={hero:null,enemy:null};
function hitForce(breakdown:DamageBreakdown, target:AnimatedWarrior, attacker:AnimatedWarrior) {
  const id = target === hero ? "hero" : "enemy";
  const actor = session.state.actors[id];
  const move = session.catalog.attacks[breakdown.moveId];
  const boss = id === "enemy" && skinnedActors && bossFight();
  const input = {damage: breakdown.finalDamage, defenderMaxHp: actor?.maxHp ?? 100,
    critical: breakdown.critical, moveCost: move?.resourceCost ?? 0,
    armour: superArmour({boss, phase: boss ? bossPhases.current.id : 1}),
    moving: (skinned(target)?.shownNow.speed ?? 0) > .15 && fsm(target).state === "ready"};
  const momentum=breakdown.finalDamage>0&&move?.delivery==="melee_contact"?carriedSpeed.get(attacker)??0:0;
  const base=hitWeight(input);
  const weight:HitWeight=momentum>=RUN_UP_CONFIG.heavyAboveMps&&base==="light"?"heavy":base;
  return {input,weight,momentum};
}

function classifyInterruption(hit:DamageBreakdown,strike:PendingAttack,tick:number):HitWeight{
  const id=strike.attackerId==="hero"?"hero":"enemy";
  const target=id==="hero"?hero:enemy;
  const attacker=id==="hero"?enemy:hero;
  const {input,weight,momentum}=hitForce(hit,target,attacker);
  const {impact}=blowShove(hit,attacker,target,weight,momentum);
  const move=session.catalog.attacks[strike.moveId]!;
  const committed=move.delivery==="melee_contact"&&tick>=strike.impactTick-execOf(target,move).commitLeadTicks;
  return strikeHitWeight(input,weight,impact.kind,committed,tick<bodyEffects[id].offBalanceUntil);
}
/**
 * Strike tracking (state-machine rework; owner: hits through the air). A
 * melee attacker follows its target until the defence window of the strike
 * coming opens (its commit point), so a fighter that stepped away earlier (a
 * dodge of a combination's first hit, a stagger) is closed on again and the
 * blow that lands reaches the body; a dodge timed inside the window escapes
 * it. Measured before: 12 of 16 landed enemy strikes hit with the weapon
 * 0.7-2.4 m off the body, the defender having dodged an earlier hit.
 */
const TRACK_TOLERANCE_METERS = .15;
/** Phase 3b: the fastest a melee attacker closes on a target that moves
 * away before its commit (m/s, average; its run peaks ~1.45x higher, under
 * the 7 m/s attacking limit). A target that backs off faster opens a gap
 * the blow may not cover: geometry decides. */
/**
 * Phase 4: a melee fighter stalks an archer through the archer's own turn
 * too (owner: it waited at 7 m through three shots, then sprinted in). It
 * moves alone, whenever it is free (ready, not reeling, not already moving)
 * and no shot it hasn't yet taken is aimed at it (the arrow flies to where
 * it stood when the shot began). The same rule for the hero and the
 * opponent.
 */
function stalkFrame(now: number, dt: number): void {
  const heroClass = spacingClass("hero"), enemyClass = spacingClass("enemy");
  if (heroClass === enemyClass || session.state.phase === "complete") return;
  const id = heroClass === "melee" ? "hero" : "enemy";
  if(manual&&id==="hero")return;
  const stalker = id === "hero" ? hero : enemy, archer = id === "hero" ? enemy : hero;
  if (fighters[id].state !== "ready" || recovering(stalker, now) || movement.activity(stalker.root)) return;
  const pending = session.state.pending;
  if (pending) {
    if (pending.attackerId === id) return;
    if (session.catalog.attacks[pending.moveId]?.delivery !== "ranged_projectile") return;
    if (!(lastArrowLandedAt >= pending.startedTick)) return;
  }
  if (!(now - lastArrowLandedAt < STALK_OPENING_MS)) return;
  const distance = movement.separation(stalker.root, archer.root);
  const step = stalkStep(distance, STALK_CONFIG.openingMps, dt);
  if (step <= 0) return;
  const toward = archer.root.position.clone().sub(stalker.root.position).setY(0).normalize();
  const next = stalker.root.position.clone().addScaledVector(toward, step);
  const offset = next.clone().sub(LAB_ARENA.center).setY(0);
  if (offset.length() > LAB_ARENA.radius - .5) return;
  // Movement rework: walked at its gait (drive), not placed.
  driveToward(stalker.root, next, dt, now);
  // (Its facing is steerFacing's, at a body's turn: owner, 19 Dec, no snaps.)
}
/** Movement rework (owner, 18 Dec): walk toward where a per-frame rule
 * wants the body this frame, as a desired velocity within its gait
 * (CombatMovementController.drive). With the proxy (no physical body) it is
 * placed there, as before. */
function driveToward(actor: THREE.Object3D, next: THREE.Vector3, dtSeconds: number, now: number): void {
  if (!movement.physicsBody || legacyMotion) { movement.rehome(actor, next); return; }
  if (!(dtSeconds > 0)) return;
  const v = next.clone().sub(actor.position).setY(0).divideScalar(dtSeconds);
  movement.drive(actor, v, now);
}
/** Crowd control: each body's ground radius from its widest torso sphere
 * (bodies change with each opponent; refreshed twice a second). */
let bodyRadiiAt = -Infinity;
function updateBodyRadii(): void {
  const now = labNow();
  if (now - bodyRadiiAt < 500) return;
  bodyRadiiAt = now;
  for (const [actor, volumes] of [[hero, heroHitVolumes], [enemy, enemyHitVolumes]] as const) {
    if (skinned(actor)?.limp) continue;
    let torso = 0;
    for (const v of volumes.describe()) if (v.regionId === "torso") torso = Math.max(torso, v.radius);
    if (torso > 0) movement.setBodyRadius(actor.root, torso * BODY_COLLISION.radiusScale);
  }
}
/** Audit: what the review metrics cost last frame, and the renderer's load. */
let metricsCost={ms:0,chars:0};
let sceneObjects=0,sceneCountedAt=-1;
function labPerf(){
  if(++sceneCountedAt%60===0){let n=0;scene.traverse(()=>{n++;});sceneObjects=n;}
  const heap=(performance as {memory?:{usedJSHeapSize:number}}).memory?.usedJSHeapSize;
  return {metricsMs:+metricsCost.ms.toFixed(2),metricsChars:metricsCost.chars,geometries:renderer.info.memory.geometries,
    textures:renderer.info.memory.textures,programs:renderer.info.programs?.length??0,calls:renderer.info.render.calls,
    objects:sceneObjects,heapMb:heap?+(heap/1048576).toFixed(1):null,logEvents:combatLog.size};
}
/** Phase 4: how long after an arrow lands its archer is open to a stalker (ms). */
const STALK_OPENING_MS=2500;
/** When the last arrow landed or missed (the stalker's opening). */
let lastArrowLandedAt=-Infinity;
/** Peak speed (m/s) of a kick's shove on the target (Phase 4); the stagger limit is 5. */
const KICK_PUSH_PEAK_SPEED=4;
const TRACK_MAX_SPEED = 4.5;
function trackStrike(now: number): void {
  if (!skinnedActors || legacyMotion) return;
  const pending = session.state.pending;
  if (!pending || (presentation !== "windup" && presentation !== "attack")) return;
  const move = session.catalog.attacks[pending.moveId];
  if (!move || move.delivery !== "melee_contact") return;
  const attacker = pending.attackerId === "hero" ? hero : enemy;
  const target = attacker === hero ? enemy : hero;
  if (swingsFree(pending.attackerId, pending.startedTick)) return;
  const hit = pending.hits[pending.hitIndex];
  const impact = hit?.impactTick ?? pending.impactTick;
  const commit = strikeCommitTick();
  const key = pending.startedTick + ":" + pending.hitIndex;
  if (now >= commit) {
    if (trackNote.key !== key) trackNote = {key, sepAtCommit: movement.separation(attacker.root, target.root),
      leadMs: impact - commit, moves: 0, late: true};
    else if (trackNote.sepAtCommit === null) {
      trackNote.sepAtCommit = movement.separation(attacker.root, target.root);
      trackNote.leadMs = impact - commit;
    }
    // Phase 3a: committed, the attacker follows a target that moved away
    // along the attack's line only within its distance allowance.
    // Phase 5 (owner, 13 Dec): an accepted dodge escapes this blow; its
    // attacker no longer follows it (each hit of a combo is dodged on its
    // own: the next hit follows again). A deflect meets the blade.
    if (sweep.key === blowKey() && sweep.targetAtCommit && now <= impact && !chosenDefense()) {
      if (!sweep.line) sweep.line = sweep.targetAtCommit.clone().sub(attacker.root.position).setY(0).normalize();
      const away = target.root.position.clone().sub(sweep.targetAtCommit).setY(0).dot(sweep.line);
      const exec = execOf(attacker, move);
      const step = followStep(away - sweep.followed, now - sweep.followAt, sweep.followed, exec);
      sweep.followAt = now;
      if (step > 1e-4) {
        const dir = target.root.position.clone().sub(attacker.root.position).setY(0).normalize();
        attacker.root.position.addScaledVector(dir, step);
        sweep.followed += step;
      }
    }
    return;
  }
  if (trackNote.key !== key) trackNote = {key, sepAtCommit: null, leadMs: impact - commit, moves: 0, late: false};
  // A clip on its own footwork is not carried after a target: its planted
  // feet would drag.
  if (skinned(attacker)?.ownFootwork) return;
  const want = (lastStrikePlan?.stop ?? meleeStop(attacker, move.reachMeters)) +
    (lastStrikePlan?.strikeTravelMeters ?? 0);
  if (movement.separation(attacker.root, target.root) - want <= TRACK_TOLERANCE_METERS) return;
  const toward = attacker.root.position.clone().sub(target.root.position).setY(0).normalize();
  const leftMs = Math.max(150, commit - now);
  // No faster than a body closes: what it cannot cover by its commit stays.
  const reachable = movement.separation(attacker.root, target.root) - TRACK_MAX_SPEED * leftMs / 1000;
  const goal = Math.max(want, reachable);
  const desired = target.root.position.clone().addScaledVector(toward, goal);
  const planned = movement.destination(attacker.root);
  // Already headed to its striking distance of where the target stands (a
  // run-up that lands after the commit point included): no re-plan, which
  // would cut the run short.
  if (planned && Math.abs(Math.hypot(planned.x - target.root.position.x, planned.z - target.root.position.z) - want) <=
      TRACK_TOLERANCE_METERS) return;
  if (planned && planned.setY(0).distanceTo(desired.setY(0)) <= TRACK_TOLERANCE_METERS) return;
  movement.approach(attacker.root, target.root, goal, now, leftMs);
  // Never faster than its state allows: a carried pace into a short re-plan
  // peaks above the average, so it takes a little longer instead.
  const limit = FIGHTER_STATE_RULES[fsm(attacker).state].maxSpeed, peak = movement.peakSpeedOf(attacker.root);
  if (peak > limit) movement.approach(attacker.root, target.root, goal, now, leftMs * peak / limit * 1.05);
  trackedStrikes++;
  combatLog.add(now, "move", attacker === hero ? "hero" : "enemy", `tracks its target (off by ${(movement.separation(attacker.root, target.root) - want).toFixed(2)} m, ${Math.round(commit - now)} ms to commit${goal > want + 1e-3 ? `, ${(goal - want).toFixed(2)} m out of its reach` : ""})`);
  trackNote.moves++;
}
let trackedStrikes = 0;
/** The weapon-to-body gap where the last sweep touched (m), and when. */
let sweepContactGap: {at: number; gap: number} | null = null;

// ---------------------------------------------------------------- Phase 3a
// One melee blow in space, for either attacker: its commitment point, its
// bounded turn after it, the blade's sweep and the verdict at impact.
/** Phase 3b: a fighter's weapon style for its intents (the first duel's
 * two weapons; other one-handed weapons use the sword-and-shield set,
 * other two-handed ones the greatsword's). */
const styleOf = (actor: AnimatedWarrior): WeaponStyle =>
  skinned(actor)?.shownNow.family === "two-hand" ? "greatsword" : "sword_shield";
/** The execution data a melee blow runs with: its intent's for the
 * attacker's weapon, the move's own on top. */
const execOf = (actor: AnimatedWarrior, move: AttackSpec) => meleeExecution(intentExecution(styleOf(actor), move));
/** The pending melee blow's commitment point (ms): the earlier of the
 * defence window opening and the attack's own commit lead. Before it the
 * attacker closes and turns freely; after it, only within its tracking. */
function strikeCommitTick(): number {
  const pending = session.state.pending!;
  const move = session.catalog.attacks[pending.moveId]!;
  const impact = pending.hits[pending.hitIndex]?.impactTick ?? pending.impactTick;
  const own = impact - execOf(pending.attackerId === "hero" ? hero : enemy, move).commitLeadTicks;
  const dodge = session.legalReactions().find(o => o.technique === "dodge");
  return dodge ? Math.min(own, defenseOpeningTick(pending, dodge)) : own;
}
/** The chosen defence against the pending blow and its timing grade
 * (known at the press), or null. */
function chosenDefense(): {technique: string; grade: ReturnType<typeof gradeReactionV2>} | null {
  const captured = session.activeDefense;
  if (!captured) return null;
  const option = session.legalReactions().find(o => o.moveId === captured.moveId);
  if (!option) return null;
  return {technique: option.technique, grade: gradeReactionV2(Math.floor(captured.tick) - option.targetTick, option.timing)};
}
const pendingMelee = (): boolean => {
  const pending = session.state.pending;
  return !!pending && !pending.projectileGeometry &&
    session.catalog.attacks[pending.moveId]?.delivery === "melee_contact";
};
/** Phase 3 scenarios (`?p3scenario=`): at each melee blow's commitment
 * the defender (either fighter) stands, backs off, circles or rushes in,
 * so geometry, bounded tracking and the miss reasons can be checked. */
const P3_SCENARIO = labQuery.get("p3scenario");
const P3_ENEMY_MOVES = labQuery.get("p3enemymoves")?.split(",").filter(Boolean) ?? null;
/** 6c close-out, Lab: `?lab-target=left_leg` makes the opponent aim at this
 * region (geometry still decides what it hits); with
 * `?p3enemymoves=rakshasa_heavy`, it shows the slow and the stagger on demand. */
const LAB_TARGET_REGION = labQuery.get("lab-target");
const P3_SCENARIO_MOVES: Record<string, {back: number; side: number; ms: number}> = {
  ahead: {back: 0, side: 0, ms: 0},
  retreat: {back: 1.1, side: 0, ms: 640},
  circle: {back: 0, side: 1.2, ms: 700},
  rush: {back: -.35, side: 0, ms: 300},
  // Retarget during commitment: the target goes far round the attacker's
  // side, beyond any tracking allowance.
  flank: {back: -.2, side: 1.7, ms: 1000},
};
function applyScenario(attacker: AnimatedWarrior, defender: AnimatedWarrior, now: number): void {
  const move = P3_SCENARIO ? P3_SCENARIO_MOVES[P3_SCENARIO] : undefined;
  if (!move || move.ms <= 0) return;
  const back = defender.root.position.clone().sub(attacker.root.position).setY(0).normalize();
  const left = new THREE.Vector3(back.z, 0, -back.x);
  const to = defender.root.position.clone().addScaledVector(back, move.back).addScaledVector(left, move.side);
  movement.stepTo(defender.root, to, now, move.ms);
  combatLog.add(now, "note", defender === hero ? "hero" : "enemy", `scenario ${P3_SCENARIO}: moves ${to.distanceTo(defender.root.position).toFixed(2)} m at commitment`);
}
/** The current blow's sweep record (reset per blow). */
const opponentContact=new OpponentContact();
/** What the walls moved this fight (the combat log's report). */
const wallContacts={bodyPeakMm:0,limbs:0,props:0};
let counterSweep:CounterSweep|null=null;
const dodges=new WeakMap<object,DodgeThreat>();
const arrowGuards=new WeakMap<object,ArrowGuard>();
/** Review: `?wear=0.5`: the condition every weapon and shield starts in. */
const startCondition=Math.min(1,Math.max(.3,Number(labQuery.get("wear"))||1));
const itemKey=(id:"hero"|"enemy",item:HeldItem):string=>item==="shield"?"shield":session.state.actors[id]!.equippedId+(item==="offhand"?":offhand":"");
const itemCondition=(id:"hero"|"enemy",item:HeldItem):number=>session.state.actors[id]!.weaponCondition?.[itemKey(id,item)]??startCondition;
const strikingItem=(id:"hero"|"enemy"):HeldItem=>skinned(id==="hero"?hero:enemy)?.strikingOffhand?"offhand":"main";
/** 7c: what a weapon or a shield took of a blow (N s): it wears, and one
 * driven past what it can take breaks there. Whether it broke. */
function takeWear(id:"hero"|"enemy",item:HeldItem,force:number,now:number,way:THREE.Vector3,at:THREE.Vector3):boolean{
  if(!skinnedActors||legacyMotion||bowEquipped(id))return false;
  const held=(id==="hero"?LAB_PLAYER_LOOK:opponent).loadout.melee;
  const kind=item==="shield"?"shield":(item==="offhand"?held?.offhand:held?.prop)??"sword",was=itemCondition(id,item),{condition,broke}=wear(kind,was,force);
  if(condition===was)return false;
  session.setCondition(id,itemKey(id,item),condition);
  combatLog.add(now,"contact",id,broke?`its ${kind} breaks: ${force.toFixed(0)} N s, more than it could take at ${Math.round(was*100)}% (${(WEAPON_WEAR.toughness[kind]*was).toFixed(0)})`:
    `its ${kind} wears to ${(condition*100).toFixed(1)}% (${force.toFixed(0)} N s)`);
  if(!broke)return false;
  if(item==="shield")session.loseCarried(id,"shield_guard");
  const push=way.clone().setY(0);
  skinned(id==="hero"?hero:enemy)?.breakHeld(item,push.lengthSq()>1e-6?push.setLength(1.6).setY(1.2):new THREE.Vector3(0,1.2,0));
  effects.impact(item==="shield"?"smash":"steel",at,way,1,now,quality==="low","break");
  director.impact(.3,.7);
  notice(`${id==="hero"?"YOUR":"ENEMY"} ${item==="shield"?"SHIELD":"WEAPON"} BREAKS`,id==="hero");
  return true;
}
function exposedBody(actor:AnimatedWarrior){
  const volumes=actor===hero?heroHitVolumes:enemyHitVolumes;
  if(volumes.untouchable)return [];
  const exposed=new Set(volumes.visibleRegionIds);
  return skinned(actor)!.contactBody().filter(d=>exposed.has(d.regionId));
}
function beginDodgeCheck(actor:AnimatedWarrior){
  const defense=session.activeDefense;
  if(!defense||!skinnedActors||legacyMotion)return;
  dodges.set(defense,new DodgeThreat(exposedBody(actor),pendingRanged()&&shotRegion(actor)!==null));
}
function dodgeCheck(){
  return session.activeDefense?dodges.get(session.activeDefense):undefined;
}
/** Each arrow's flight against the shield its target carries: wood in its
 * way stops it, raised or not (owner, 24 Dec). The same for both fighters. */
const shieldStops=new WeakMap<object,ArrowGuard>();
function sampleCarriedShield(now:number){
  const p=session.state.pending,path=p?.projectileGeometry?.incoming;
  if(!p||!path||!skinnedActors||legacyMotion)return null;
  let check=shieldStops.get(path);
  if(!check){check=new ArrowGuard();shieldStops.set(path,check);}
  const shield=skinned(p.defenderId==="hero"?hero:enemy)?.carriedShield()??null;
  check.sample(path,shield?.frame??null,now,-Infinity);
  return check;
}
/** How deep an arrow goes into a shield (m), and how long it stays (exchanges). */
const SHIELD_ARROW={depth:.07};
function sampleArrowGuard(now:number){
  const defense=session.activeDefense,p=session.state.pending,path=p?.projectileGeometry?.incoming;
  if(!defense||!p||!path||chosenDefense()?.technique!=="weapon_deflect")return;
  const body=skinned(p.defenderId==="hero"?hero:enemy)!,shielded=defense.moveId==="shield_guard";
  let check=arrowGuards.get(defense);
  if(!check){check=new ArrowGuard();arrowGuards.set(defense,check);}
  if(!check.contact)body.interceptGuard(check.steer,check.line??=arrowLine(path,p.impactTick),shielded,now,p.impactTick);
  check.sample(path,body.guardFrame(shielded),now,defense.tick);
  return check;
}
function defenseGeometry(now:number){
  const dodgeThreat=dodgeCheck()?.threatened;
  const guard=skinnedActors&&!legacyMotion?sampleArrowGuard(now):undefined;
  const arrowGuard=guard?.before(pendingSpatialImpact?.contactTick);
  if(guard&&session.state.pending)combatLog.add(now,"contact",session.state.pending.defenderId,
    arrowGuard?"arrow intercepted by guard":guard.contact?"guard arrived after arrow contact":"arrow missed guard");
  const pending=session.state.pending,path=pending?.projectileGeometry?.incoming;
  const stop=path&&pendingSpatialImpact?.shieldStop?shieldStops.get(path)?.contact??undefined:undefined;
  const contact=stop??(arrowGuard?guard?.contact??undefined:undefined);
  // An arrow a shield meets sticks in it, parried or only in its way.
  const shield=pending&&(stop||session.activeDefense?.moveId==="shield_guard")?skinned(pending.defenderId==="hero"?hero:enemy)?.carriedShield():null;
  const stuck=contact&&path&&shield?{object:shield.object,point:contact.point,velocity:new THREE.Vector3().copy(sampleTrajectory(path,contact.timeMs).velocity as THREE.Vector3Like)}:undefined;
  if(stop&&pending)combatLog.add(now,"contact",pending.defenderId,`the arrow meets its shield (${stop.partB})`);
  return {dodgeThreat,arrowGuard,shieldStop:!!stop,contact,stuck,point:contact?.point};
}
type Sweep = {
  earlier?:StrikeFrame; strike?:StrikeFrame; hit?:StrikeHit; knock?:StrikeHit; foot?:KickFrame;
  contest?:MeleeContest; previousBlade?:SwingFrame; currentBlade?:SwingFrame; bodyAt?:number;
  guard?:GuardInterception; key: string; samples: SweepSample[]; targetAtCommit: THREE.Vector3 | null; trackedDeg: number;
  line: THREE.Vector3 | null; followed: number; followAt: number};
const freshSweep = (): Sweep => ({key: "", samples: [], targetAtCommit: null, trackedDeg: 0, line: null, followed: 0, followAt: 0});
let sweep: Sweep = freshSweep();
const blowKey = (): string => {
  const p = session.state.pending;
  return p ? `${p.attackerId}|${p.moveId}|${p.startedTick}|${p.hitIndex}` : "";
};
const v3 = (v: THREE.Vector3): V3 => [v.x, v.y, v.z];
/** A blow's measured strength against its clip's own (WeaponContest). */
const driveOf=(id:"hero"|"enemy",tick:number,velocity?:THREE.Vector3|null,normal?:THREE.Vector3|null,local?:THREE.Vector3)=>
  swingDrive(velocity,normal,skinned(id==="hero"?hero:enemy)?.strikeMps(tick,local));
function weaponSide(id:"hero"|"enemy",moveId?:string,drive=1,item:HeldItem=moveId?strikingItem(id):"main"):WeaponSide{
  const look=id==="hero"?LAB_PLAYER_LOOK:opponent;
  // (A dual wielder's: the weapon this swing strikes with.)
  return {weapon:(skinned(id==="hero"?hero:enemy)?.strikingWeapon as WeaponSide["weapon"]|null|undefined)??look.loadout.melee?.prop??"sword",muscle:(look.body["macro/muscle"]??.5)*armStrength(armInjury(id)),
    stamina:stamina.share(id),condition:itemCondition(id,item),
    heavy:!!moveId&&session.catalog.attacks[moveId]?.intent==="heavy_strike",drive};
}
/** What a move strikes with. */
function strikerOf(id:"hero"|"enemy",moveId:string):Striker{
  const move=session.catalog.attacks[moveId];
  return move?.delivery==="ranged_projectile"||!move&&!session.catalog.counters?.[moveId]?"arrow":move?.intent==="kick"?"kick":weaponSide(id).weapon;
}
/** Owner (26 Dec): how much of its move's damage a blow does (BlowPower). */
function powerOf(id:"hero"|"enemy",moveId:string,region:string|null|undefined,drive:number,now:number){
  const foe=id==="hero"?"enemy":"hero",of=(x:"hero"|"enemy")=>(x==="hero"?LAB_PLAYER_LOOK:opponent).body;
  const weapon=strikerOf(id,moveId),injury=weapon==="kick"?wounds[id].lameness():armInjury(id);
  const power=blowPower({weapon,condition:weapon==="arrow"?1:itemCondition(id,strikingItem(id)),muscle:of(id)["macro/muscle"]??.5,weight:of(id)["macro/weight"]??.5,
    stamina:stamina.share(id),injury,injured:blowShare(injury),weakerHand:weapon!=="kick"&&weapon!=="arrow"&&bodyOf(id)?.mainHand==="left",drive},
    {muscle:of(foe)["macro/muscle"]??.5,weight:of(foe)["macro/weight"]??.5,stamina:stamina.share(foe),open:wounds[foe].open(region)});
  if(region)combatLog.add(now,"effect",id,`${moveId} does x${power.share.toFixed(2)} of its damage (${power.why||"nothing for or against it"})`);
  const own=session.catalog.attacks[moveId]?.damageType??session.catalog.counters?.[moveId]?.damageType??"slash";
  return {share:power.share,type:blowType(weapon,own)};
}
/** The injury in the arms it swings with, and the nerve its wounds leave it. */
const armInjury=(id:"hero"|"enemy"):number=>{const body=skinned(id==="hero"?hero:enemy);return swingInjury(conditionOf(id),body?.swinging??"right",body?.mainHand);};
const composureOf=(id:"hero"|"enemy"):number=>(id==="hero"?HERO_NATURE.composure:enemyBrain.profile.composure??.5)*nerveLeft(conditionOf(id));
const freshEfforts=()=>({hero:new FighterEffort(),enemy:new FighterEffort()});
let efforts=freshEfforts();
function planEffort(id:"hero"|"enemy",intent:EffortIntent,now:number){
  const player=id==="hero",look=player?LAB_PLAYER_LOOK:opponent;
  const mind=player?HERO_NATURE:enemyBrain.profile,rig=skinned(player?hero:enemy);
  const actor=session.state.actors[id]!,effect=bodyEffects[id];
  const other=player?"enemy":"hero";
  return efforts[id].plan({...weaponSide(id),health:actor.hp/actor.maxHp,
    heightM:rig?.heightMeters??1.78,gripSpanM:rig?.gripSpanM??0,weight:look.body["macro/weight"]??.5,
    fatigue:stamina.fatigue(id),guardUp:stanceOf(id).guardUp,
    balance:now<effect.offBalanceUntil ? .65 : stanceOf(id).balanceShare,
    mobility:effect.slow&&effect.slow.until>now?effect.slow.factor:1,
    specialist:labDiscipline(look)===(intent==="draw"?"ranged":"melee"),
    aggression:aggressionOf(id),composure:composureOf(id),reflex:mind.reflex??.5,insight:mind.insight??.5,
    threatened:!!session.strike(other)||movement.separation(hero.root,enemy.root)<=2.1},intent,now);
}
function commitEffort(id:"hero"|"enemy",plan:SwingEffort,now:number){
  efforts[id].commit(plan,now);
  if(plan.surge)stamina.effort(id,"surge",10,now);
  combatLog.add(now,"attack",id,`${plan.surge?"adrenaline":"effort"} x${plan.rate.toFixed(2)}, recovery x${plan.recovery.toFixed(2)}, estimated acceleration ${plan.acceleration.toFixed(1)} rad/s², momentum ${plan.momentum.toFixed(2)} kg m²/s`);
}
/** The blood its last wound spilled (0-1), and the least a killing one does. */
const KILL_SPILL=.6;
const spilled={hero:0,enemy:0};
function noteWound(hit:DamageBreakdown,now:number){
  const id=hit.defenderId==="hero"?"hero":"enemy",blunt=isBlunt(strikerOf(hit.attackerId==="hero"?"hero":"enemy",hit.moveId));
  const armoured=hit.reasons.some(r=>r.startsWith("armor:"));
  spilled[id]=wounds[id].hurt(hit.finalDamage/session.state.actors[id]!.maxHp,hit.actualRegionId,now,{blunt,critical:hit.critical});
  // (The blow that kills has broken what it struck, however little was left.)
  if(session.state.actors[id]!.hp<=0&&(!blunt||spilled[id]>0))spilled[id]=Math.max(spilled[id],KILL_SPILL);
  if(hit.finalDamage>0&&!armoured)combatLog.add(now,"effect",id,`${hit.actualRegionId??"body"} spills ${spilled[id].toFixed(2)}, breath back x${wounds[id].breath(now).toFixed(2)}`);
  if(hit.finalDamage>0)efforts[id].hurt(now,hit.finalDamage/session.state.actors[id]!.maxHp,hit.actualRegionId);
}
function swingIntent(move:AttackSpec,motion:Motion):EffortIntent{
  if(move.pattern?.kind==="feint")return "feint";
  if(move.intent==="kick"||move.intent==="thrust"||move.intent==="heavy_strike"||move.intent==="counter")return move.intent;
  return motion==="rapid_melee"?"rapid":motion==="heavy_melee"?"heavy_strike":"slash";
}
const bindUI=bindPanel(action=>{if(!controls?.paused)binding.choose(action);});
const binding=new LiveBind({
  actor:id=>skinned(id==="hero"?hero:enemy)!,
  side:id=>weaponSide(id),
  mind:()=>enemyBrain.profile,
  spend:(id,points,now)=>stamina.effort(id,"bind",points,now),
  log:(now,line)=>combatLog.add(now,"contact","",line),
  enter(now){
    interruptDirect();
    defenseBuffer.clear();
    for(const actor of [hero,enemy]){
      movement.clearDrive(actor.root);
      movement.halt(actor.root,now);
    }
    controls?.wheel(false);
    notice("WEAPON BIND");
    updateHud();
  },
  exit(now,end){
    bindUI.hide();
    if(!bindAllowed())return;
    if(!session.state.pending&&!background){
      for(const actor of [hero,enemy]){
        actor.play("idle");
        fsm(actor).end();
        fsm(actor).settle(now,false);
      }
      resumeCombat(now);
    }
    const retreat=end.leaver??(end.winner&&end.reason!=="strike"?(end.winner==="hero"?"enemy":"hero"):undefined);
    if(retreat){
      const actor=retreat==="hero"?hero:enemy,other=actor===hero?enemy:hero;
      const away=actor.root.position.clone().sub(other.root.position).setY(0).normalize();
      const step=Math.min(end.leaver ? .46 : .24,rayToCircle(actor.root.position,away,OUTSKIRTS.radius-DODGE_EDGE_METERS));
      if(step>.03)movement.stepTo(actor.root,actor.root.position.clone().addScaledVector(away,step),now,300);
      if(end.winner)skinned(actor)?.jolt(away,GUARD_FEEL.recoilDeg);
    }
    if(end.winner&&session.winBind(end.winner,now)){
      if(end.reason==="strike"||end.reason==="redirect"){
        takeCounterWindow(end.winner,now);
      }else{
        notice(end.winner==="hero"?"BIND WON · COUNTER NOW":"GUARD FORCED ASIDE");
        updateHud();
      }
    }else notice(end.reason==="released"?"DISENGAGED":"WEAPONS SEPARATE");
  }
});
function bindAllowed(){
  const st=session.state;
  return st.phase!=="complete"&&!st.pendingCounter&&!st.pendingProjectile&&
    !plans.hero&&!plans.enemy&&!reeling(fighters.hero.state)&&!reeling(fighters.enemy.state);
}
/** Read final world poses after both collision corrections. Never bridge a
 * guard, a parked strike changing owners, or a discontinuity in the pose. */
/** A contact this hard (N s) throws and sounds all it can: a heavy blow's. */
const HARD_CONTACT=45;
/** The clips a body leaps or runs into its blow with. */
const CHARGE_CLIPS:ReadonlySet<string>=new Set(Object.values(LAB_CHARGES).flat().flatMap(s=>s.clips.map(c=>c.id)));
/** Posed weapons are heard from their measured speed (sampleSwings). A kick
 * and the proxy keep the authored cue. */
const swingsHeard=(p:PendingAttack)=>skinnedActors&&!legacyMotion&&session.catalog.attacks[p.moveId]?.intent!=="kick";
const freshMeters=()=>({hero:new SwingMeter(),enemy:new SwingMeter()});
let swingMeters=freshMeters();
function sampleSwings(now:number){
  for(const id of ["hero","enemy"] as const){
    const actor=skinned(id==="hero"?hero:enemy);
    const p=session.strike(id),counter=session.state.pendingCounter;
    const move=p&&session.catalog.attacks[p.moveId];
    let key:string|null=null;
    if(!binding.tracking){
      if(counter?.attackerId===id&&now>=counter.impactTick-220&&now<=counter.impactTick+120){
        key="counter/"+counter.impactTick;
      }else if(p&&move?.delivery==="melee_contact"&&move.intent!=="kick"){
        const impact=p.hits[p.hitIndex]?.impactTick??p.impactTick;
        const contest=(session.state.pending?.attackerId===id?sweep:background?.sweep)?.contest;
        const start=Math.max(feintBreakTick(p)??p.startedTick,impact-(move.intent==="heavy_strike"?350:220));
        if(now>=start&&now<=impact+100&&contest!=="blocked"&&contest!=="clashed"&&contest!=="repelled")
          key=p.startedTick+"/"+p.hitIndex+"/"+(contest??"swing");
      }
    }
    const tip=move?.delivery==="melee_contact"||key?actor?.weaponSegment()?.tip??null:null;
    if(tip&&p&&move?.intent==="heavy_strike"){
      const until=(p.hits[p.hitIndex]?.impactTick??p.impactTick)-now;
      if(until>260&&until<=450&&impactDirector.claim([id,p.startedTick,p.hitIndex,"windup"].join("/")))
        effects.glint(id,tip,now);
    }
    const blade=key?actor?.incomingBlade()??null:null,meter=swingMeters[id];
    const thrust=counter?.attackerId===id?counter.damageType==="pierce":move?.intent==="thrust";
    const mps=meter.sample(blade,(id==="hero"?hero:enemy).root.position,thrust,now);
    // A swing is heard as it gets up to speed: most of its clip's strike.
    if(key&&meter.heardAt(key.replace(/\/[a-z]+$/,""),mps,Math.max(3,.6*(actor?.strikeMps()??8))))
      sound.swing(mps,BODY_IMPACT.weapons[weaponSide(id).weapon].massKg);
    effects.pose(id,tip,key,blade,thrust,now,mps,move?.intent==="heavy_strike"||CHARGE_CLIPS.has(actor?.shownNow.clip??"")?1:0);
  }
}
function bindFrame(now:number,render:boolean){
  if(!binding.tracking)return;
  const st=session.state,distance=movement.separation(hero.root,enemy.root);
  const valid=bindAllowed();
  binding.tick(now,distance,valid,!st.pending&&!background&&st.phase==="decision");
  if(render&&binding.contest)bindUI.show(binding.contest,now,distance);
}
/** Resolve the two active swings once, after both poses have been sampled.
 * A driving weapon still needs its own body sweep to do damage. */
function clashSwings(now:number):void{
  const other=background?.sweep,p=session.state.pending;
  if(!other||!p||other.contest||sweep.contest||sweep.currentBlade?.now!==now||other.currentBlade?.now!==now)return;
  const q=session.strike(p.defenderId);
  if(!q||q.defenderId!==p.attackerId)return;
  const hit=meetSwings(sweep.currentBlade,other.currentBlade,sweep.previousBlade,other.previousBlade);
  if(!hit)return;
  const a=p.attackerId==="hero"?"hero":"enemy",b=a==="hero"?"enemy":"hero";
  const first=a==="hero"?hero:enemy,second=a==="hero"?enemy:hero;
  session.lockClash();
  // Each weapon's own speed where they meet: the faster one drives through.
  const own=(s:Sweep,local?:THREE.Vector3)=>{
    const from=s.previousBlade,to=s.currentBlade!,dt=from?to.now-from.now:0;
    return from&&local&&dt>0&&dt<=50?pointVelocity(local,from.blade.matrix,to.blade.matrix,dt):null;
  };
  const left=weaponSide(a,p.moveId,driveOf(a,hit.timeMs,own(sweep,hit.localA),hit.normal,hit.localA));
  const right=weaponSide(b,q.moveId,driveOf(b,hit.timeMs,own(other,hit.localB),hit.normal?.clone().negate(),hit.localB));
  [sweep.contest,other.contest]=contestSwings(left,right);
  const reactions=exchangeReaction(hit,second.root.position.clone().sub(first.root.position),
    sweep.contest,swingImpulse(left),swingImpulse(right));
  const recoil=()=>{
    skinned(first)?.repelWeapon(hit.point,reactions[0],false,hit.localA);
    skinned(second)?.repelWeapon(hit.point,reactions[1],false,hit.localB);
  };
  if(sweep.contest==="clashed")binding.offer(now,"clash",hit.relativeMps?.length()??0,recoil);
  else recoil();
  const way=hit.relativeMps??second.root.position.clone().sub(first.root.position),met=Math.max(swingImpulse(left),swingImpulse(right))*WEAPON_WEAR.striker;
  takeWear(a,strikingItem(a),met,now,way.clone().negate(),hit.point);
  takeWear(b,strikingItem(b),met,now,way,hit.point);
  for(const [id,met,own,push] of [[a,swingImpulse(right),swingImpulse(left),way.clone().negate()],[b,swingImpulse(left),swingImpulse(right),way]] as const)
    if(tornOut(met,own,{twoHands:bodyOf(id)?.swinging==="both",swing:true}))
      disarm(id,strikingItem(id),push,`${met.toFixed(0)} against its own ${own.toFixed(0)} N s`,now);
  combatLog.add(now,"contact",a,`weapon clash ${a} ${sweep.contest}, ${b} ${other.contest} at ${hit.timeMs.toFixed(1)} ms (${swingImpulse(left).toFixed(1)} vs ${swingImpulse(right).toFixed(1)} N s, swings x${left.drive!.toFixed(2)} and x${right.drive!.toFixed(2)})`);
  if(impactDirector.claim(blowKey()+"/clash")){
    holdContact(now,swingImpulse(left)>swingImpulse(right)?left.weapon:right.weapon,true,false);
    const direction=hit.relativeMps??hit.normal??second.root.position.clone().sub(first.root.position);
    effects.impact(guardMaterial(hit),hit.point,direction,Math.max(swingImpulse(left),swingImpulse(right))/HARD_CONTACT,now,quality==="low","clash");
    director.impact(.16,.3);
  }
  notice("WEAPON CLASH");
}
/** After the pose of the frame: the attacker's blade and the defender's
 * body, inside the blow's contact window. */
function recordSweep(now: number): void {
  if (!skinnedActors || legacyMotion) return;
  if(!pendingMelee()){sampleCarriedShield(now);sampleArrowGuard(now);return;}
  const pending = session.state.pending!;
  const key = blowKey();
  if(sweep.key!==key)opponentContact.permits.delete(pending.attackerId);
  if (sweep.key !== key) sweep = {key, samples: [], targetAtCommit: null, trackedDeg: 0, line: null, followed: 0, followAt: now};
  const attacker = pending.attackerId === "hero" ? hero : enemy;
  const defender = attacker === hero ? enemy : hero;
  if (!sweep.targetAtCommit && now >= strikeCommitTick()) {
    sweep.targetAtCommit = defender.root.position.clone();
    sweep.followAt = now;
    applyScenario(attacker, defender, now);
  }
  const exec = execOf(attacker, session.catalog.attacks[pending.moveId]!);
  const impact = pending.hits[pending.hitIndex]?.impactTick ?? pending.impactTick;
  const end=impact+exec.contactLateTicks;
  const weaponSwing=session.catalog.attacks[pending.moveId]?.intent!=="kick";
  const start=impact-exec.contactWindowTicks;
  if(now>end&&(!weaponSwing||!sweep.strike||sweep.strike.tick>=end))return;
  const guardWindow=sweep.bodyAt===undefined&&now>=impact-200&&session.activeDefense;
  const choice=guardWindow?chosenDefense():null;
  if(!sweep.contest&&choice?.technique==="weapon_deflect"&&choice.grade!=="miss"&&guardWindow){
    const foot=!weaponSwing&&skinned(attacker)?.kickingFoot();
    const incoming=weaponSwing?skinned(attacker)?.incomingBlade():foot?(sweep.foot??=new KickFrame()).frame(foot):null;
    if(incoming){
      const guard=sweep.guard??=new GuardInterception();
      skinned(defender)?.interceptGuard(guard,incoming,guardWindow.moveId==="shield_guard",now,impact);
    }
  }
  const active=now>=start;
  const thrust=session.catalog.attacks[pending.moveId]?.intent==="thrust";
  if(weaponSwing&&!active&&now>=start-50){
    const prop=skinned(attacker)?.incomingBlade();
    if(prop){
      if(sweep.strike)sweep.earlier=sweep.strike;
      sweep.strike={prop,body:exposedBody(defender),tick:now};
      dodgeCheck()?.sample(sweep.strike,thrust,{start,end});
    }else {delete sweep.strike;delete sweep.earlier;}
  }
  if(!active&&(!sweep.guard?.contact||sweep.contest))return;
  if(active){
    const blade = weaponSwing?skinned(attacker)?.weaponSegment():skinned(attacker)?.kickingFoot();
    if (!blade) return;
    const body=exposedBody(defender);
    sweep.samples.push({tick: Math.round(now), base: v3(blade.base), tip: v3(blade.tip), body});
    if(sweep.bodyAt===undefined){
      if(weaponSwing){
        const prop=skinned(attacker)?.incomingBlade();
        if(!prop){delete sweep.strike;delete sweep.earlier;return;}
        const current={prop,body,tick:now};
        const hit=strikeContact(sweep.strike,current,thrust,{start,end},sweep.earlier);
        if(!hit&&!sweep.knock){const knock=knockContact(sweep.strike,current,thrust,{start,end},sweep.earlier);if(knock)sweep.knock=knock;}
        if(sweep.strike)sweep.earlier=sweep.strike;
        if(hit)sweep.hit=hit;
        sweep.strike=current;
      }
      if(weaponSwing&&sweep.strike)dodgeCheck()?.sample(sweep.strike,thrust,{start,end});
      if(!weaponSwing)dodgeCheck()?.kick(sweep.samples.at(-1)!);
      const bodyHit=weaponSwing?sweep.hit:sweepContact(sweep.samples.slice(-2),undefined,true);
      // A timed guard has the whole contact window to meet the blade: a brush
      // on the arm that brings it there decides nothing before then.
      const shielding=choice?.technique==="weapon_deflect"&&choice.grade!=="miss"&&!!bodyHit?.regionId?.endsWith("_arm")&&now<end;
      if(bodyHit?.contact&&bodyHit.tick!==null&&!shielding)sweep.bodyAt=bodyHit.tick;
    }
  }
  const c=sweep.guard?.contact;
  if(c&&!sweep.contest&&guardWindow&&choice?.grade&&choice.grade!=="miss"&&c.timeMs<=end&&c.timeMs<=(sweep.bodyAt??Infinity)){
    const a=attacker===hero?"hero":"enemy",b=a==="hero"?"enemy":"hero";
    const shield=guardWindow.moveId==="shield_guard";
    const striker=weaponSide(a,pending.moveId,driveOf(a,c.timeMs,c.relativeMps,c.normal,weaponSwing?c.localA:undefined));
    const item=shield?"shield":"main",way=c.relativeMps??defender.root.position.clone().sub(attacker.root.position);
    let contest=contestGuard(striker,weaponSide(b,undefined,1,item),choice.grade,shield,c.alongB);
    // 7c: a guard that breaks stops nothing more.
    if(takeWear(b,item,contest.force*guardShare(choice.grade),now,way,c.point)&&contest.result!=="staggered")contest={...contest,result:"broken_through"};
    if(weaponSwing)takeWear(a,strikingItem(a),contest.force*WEAPON_WEAR.striker,now,way.clone().negate(),c.point);
    sweep.contest=contest.result;
    if(!shield&&tornOut(contest.force,contest.resistance,{twoHands:bodyOf(b)?.swinging==="both",swing:false}))
      disarm(b,"main",way,`${contest.force.toFixed(0)} against ${contest.resistance.toFixed(0)} N s`,now);
    const reactions=exchangeReaction(c,defender.root.position.clone().sub(attacker.root.position),
      contest.result,contest.force,contest.resistance);
    const recoil=()=>{
      if(weaponSwing)skinned(attacker)?.repelWeapon(c.point,reactions[0],false,c.localA);
      else skinned(attacker)?.jolt(reactions[0].direction,reactions[0].torso*12);
      skinned(defender)?.repelWeapon(c.point,reactions[1],shield,c.localB);
    };
    if(weaponSwing&&!shield&&contest.result==="blocked"&&pending.hitIndex===pending.hits.length-1)
      binding.offer(now,"block",c.relativeMps?.length()??0,recoil);
    else recoil();
    if(weaponSwing&&contest.result!=="broken_through"&&contest.result!=="staggered")
      holdContact(now,weaponSide(a).weapon,true,false);
    if(impactDirector.claim(blowKey()+"/guard"))effects.impact(guardMaterial(c),c.point,c.relativeMps??c.normal??defender.root.position.clone().sub(attacker.root.position),
      contest.force/HARD_CONTACT,now,quality==="low",choice.grade==="perfect"?"parry":contest.result==="blocked"?"block":"clash");
    combatLog.add(now,"contact",b,`guard ${c.partA} on ${c.partB} at ${c.timeMs.toFixed(1)} ms: ${contest.result} (${contest.force.toFixed(1)} vs ${contest.resistance.toFixed(1)} N s, swing x${striker.drive!.toFixed(2)})`);
  }
  if(active&&now<=end&&weaponSwing&&background&&!session.activeDefense&&!sweep.contest){
    const weapon=skinned(attacker)?.incomingBlade();
    if(weapon){
      sweep.previousBlade=sweep.currentBlade;
      sweep.currentBlade={now,blade:weapon,bodyAt:sweep.bodyAt??null};
    }
  }
  if (sweep.samples.length > 120) sweep.samples.shift();
}


/** The last melee contact: whose, when, its velocity (m/s, world: the
 * blow's direction comes from it) and its measured strength. */
let blowTravel: {by:"hero"|"enemy"; velocity:THREE.Vector3; drive:number; at: number} | null = null;
const landedBlow=(by:"hero"|"enemy")=>blowTravel?.by===by&&labNow()-blowTravel.at<300?blowTravel:null;
/** Phase 6: each landed hit's target, checked once its push is over: did
 * it move the way the blow pushed (the log's "reaction check"). */
const reactionChecks: {who: "hero" | "enemy"; at: number; from: THREE.Vector3; dir: Flat}[] = [];
/** The verdict for the pending melee blow at its resolution: contact from
 * the blade's sweep, or a miss with its reason. Null: not decided by
 * geometry (a projectile or the legacy view). */
function meleeVerdict(now: number): {actualRegionId: string | null; contact: boolean; meleeContest?:MeleeContest; missReason?: MeleeMissReason;contactShare?:number;contactType?:DamageType} | "wait" | null {
  if (!skinnedActors || legacyMotion || !pendingMelee()) return null;
  const pending = session.state.pending!;
  const chosen = chosenDefense();
  const guarding=chosen?.technique==="weapon_deflect"&&chosen.grade!=="miss";
  const meleeContest=sweep.key===blowKey()?sweep.contest:undefined;
  if(meleeContest==="clashed"||meleeContest==="repelled"||meleeContest==="deflected"||meleeContest==="blocked")
    return {contact:false,actualRegionId:null,meleeContest};
  const attacker = pending.attackerId === "hero" ? hero : enemy;
  const defender = attacker === hero ? enemy : hero;
  const move = session.catalog.attacks[pending.moveId]!;
  const exec = execOf(attacker, move);
  const who = pending.attackerId === "hero" ? "hero" : "enemy";
  const impactTick = pending.hits[pending.hitIndex]?.impactTick ?? pending.impactTick;
  // A timed but unconnected guard cannot protect a body the blade touched.
  // Wait for a final sample when input lands on the impact tick.
  if(guarding&&!meleeContest&&now<impactTick+exec.contactLateTicks&&sweep.bodyAt===undefined)return "wait";
  const contest=meleeContest??(guarding?"uncovered":undefined);
  const deadline=impactTick+exec.contactLateTicks;
  // Resolution runs before pose sampling. Allow the straddling tick to
  // supply its clipped final segment before declaring a weapon miss.
  if(!sweep.hit&&sweep.key===blowKey()&&sweep.strike&&sweep.strike.tick<deadline&&
    now>=deadline&&now-sweep.strike.tick<=50)return "wait";
  const hit=move.intent==="kick"?resolveBladeSweep(sweep,blowKey(),now,deadline):
    (sweep.key===blowKey()?sweep.hit??(now<deadline?undefined:sweep.hit=sweep.knock):undefined)??(now<deadline?"wait":sweepContact([]));
  if(hit==="wait")return hit;
  if (hit.contact) {
    if(hit.point)impactWorldPoint=new THREE.Vector3().fromArray(hit.point);
    combatLog.add(now, "contact", who, `${pending.moveId} ${sweep.hit?.surface??"foot"} sweep touches ${hit.regionId} (gap ${hit.gapMeters.toFixed(3)} m over ${sweep.samples.length} samples, turned ${sweep.trackedDeg.toFixed(0)} deg and followed ${sweep.followed.toFixed(2)} m after commit, contact ${hit.tick === null ? "?" : Math.round(hit.tick - (pending.hits[pending.hitIndex]?.impactTick ?? pending.impactTick))} ms from impact)`);
    sweepStats.contacts++;
    sweepContactGap = {at: now, gap: hit.gapMeters};
    const motion=sweep.hit?.motion;
    if(motion){
      const {local,velocity,closing,normal,gripRelativeMps,angularSpeed,acceleration}=motion;
      blowTravel={by:who,velocity,drive:driveOf(who,hit.tick??now,closing,normal,local),at:now};
      combatLog.add(now,"contact",who,`at contact ${velocity.length().toFixed(2)} m/s (${gripRelativeMps.toFixed(2)} relative to grip), ${angularSpeed.toFixed(2)} rad/s, ${acceleration?.length().toFixed(1)??"unknown"} m/s², x${blowTravel.drive.toFixed(2)} of its clip`);
    }else{
      const i = Math.max(1, sweep.samples.findIndex(sample => hit.tick !== null && sample.tick >= hit.tick));
      const a = sweep.samples[Math.min(i, sweep.samples.length - 1) - 1], b = sweep.samples[Math.min(i, sweep.samples.length - 1)];
      const velocity=a&&b&&b.tick>a.tick?new THREE.Vector3(b.tip[0]-a.tip[0],b.tip[1]-a.tip[1],b.tip[2]-a.tip[2]).multiplyScalar(1000/(b.tick-a.tick)):null;
      blowTravel=velocity&&{by:who,velocity,drive:driveOf(who,hit.tick??now,velocity),at:now};
    }
    const power=powerOf(who,pending.moveId,hit.regionId,blowTravel?.drive??1,now);
    return {actualRegionId: hit.regionId, contact: true,meleeContest:contest,contactType:power.type,
      contactShare:power.share*(sweep.hit&&sweep.hit===sweep.knock?KNOCK.share:1)};
  }
  const to = defender.root.position.clone().sub(attacker.root.position).setY(0);
  const bearing = THREE.MathUtils.radToDeg(angleBetween(attacker.root.rotation.y, Math.atan2(to.x, to.z)));
  const reason = meleeMissReason({
    evading: chosen?.technique === "dodge"&&dodgeCheck()?.threatened!==false,
    separationMeters: movement.separation(attacker.root, defender.root),
    reachMeters: move.reachMeters,
    bearingDegrees: bearing, arcDegrees: exec.arcDegrees,
    targetMovedMeters: sweep.targetAtCommit ? sweep.targetAtCommit.distanceTo(defender.root.position) : 0,
    ...(lastStrikePlan ? {plannedMeters: lastStrikePlan.stop} : {}),
  });
  const shownNow = skinned(attacker)?.shownNow;
  const blade = skinned(attacker)?.weaponSegment();
  const local = (v: THREE.Vector3) => attacker.root.worldToLocal(v.clone()).toArray().map(x => x.toFixed(2)).join(",");
  combatLog.add(now, "miss", who, `${pending.moveId} misses: ${reason} (clip ${shownNow?.clip ?? "-"}@${shownNow?.clipSeconds.toFixed(3) ?? "-"}s, blade ${blade ? local(blade.base) + " to " + local(blade.tip) : "-"} local, ${Number.isFinite(hit.gapMeters)?hit.gapMeters.toFixed(3)+" m from the body":sweep.strike?"no scoring surface contact":"no blade sample"}, bearing ${bearing.toFixed(0)} deg, sep ${movement.separation(attacker.root, defender.root).toFixed(2)} m, turned ${sweep.trackedDeg.toFixed(0)} deg and followed ${sweep.followed.toFixed(2)} m after commit)`);
  sweepStats.misses[reason] = (sweepStats.misses[reason] ?? 0) + 1;
  return {actualRegionId: null, contact: false, missReason: reason,meleeContest:contest};
}
const sweepStats: {contacts: number; misses: Record<string, number>; maxTrackedDeg: number; overAllowance: number} =
  {contacts: 0, misses: {}, maxTrackedDeg: 0, overAllowance: 0};
/** Each fighter's turning speed (rad/s), for turnStep. */
const turnVelocity: Record<"hero" | "enemy", number> = {hero: 0, enemy: 0};
const tracking: Record<"hero" | "enemy", TrackingState> = {hero: {trackedRadians: 0}, enemy: {trackedRadians: 0}};
/** Each frame: a fighter faces its opponent, except a melee attacker in its
 * blow, which turns at a body's rate and, once committed, only within its
 * attack's tracking allowance: attacks never home. */
function steerFacing(name: "hero" | "enemy", now: number, dtMs: number): void {
  const actor = name === "hero" ? hero : enemy;
  const other = name === "hero" ? enemy : hero;
  // On the ground, and getting up, it lies the way it fell.
  if (fighters[name].state === "floored") {
    turnVelocity[name] = 0;
    if (rollFacing?.id === name) rollFacing = null;
    return;
  }
  // 6c: an escape roll faces its way out, then turns back to the threat,
  // both at a body's capped rate (never a snap).
  if (rollFacing?.id === name && now >= (rollFacing.from ?? 0)) {
    const to = other.root.position.clone().sub(actor.root.position);
    const goal = now < rollFacing.ends ? rollFacing.yaw : Math.atan2(to.x, to.z);
    const yaw = actor.root.rotation.y;
    const diff = Math.atan2(Math.sin(goal - yaw), Math.cos(goal - yaw));
    // Out of the roll it turns back at its body's rate (stage 1), built up
    // and braked like any turn (turnStep).
    const limits = movement.limitsOf(actor.root);
    const rate = now < rollFacing.ends ? THREE.MathUtils.degToRad(ESCAPE_ROLL.turnDegPerSecond) :
      Math.min(THREE.MathUtils.degToRad(ESCAPE_ROLL.turnDegPerSecond), limits.turnRadPerSecond);
    const turned = turnStep(yaw, goal, turnVelocity[name], dtMs / 1000, rate, limits.turnAccelRadPerSecond2);
    turnVelocity[name] = turned.velocity;
    const step = Math.abs(turned.yaw - yaw);
    actor.face(actor.root.position.clone().add(new THREE.Vector3(Math.sin(turned.yaw), 0, Math.cos(turned.yaw))));
    // The head keeps the threat (eased in by the roll's allowance, then
    // turning ahead of the body as it comes up).
    skinned(actor)?.lookAt(other.root.position);
    if (now >= rollFacing.ends && Math.abs(diff) <= step) rollFacing = null;
    return;
  }
  const pending = session.state.pending;
  const striking = skinnedActors && !legacyMotion && pendingMelee() && pending!.attackerId === name &&
    (presentation === "windup" || presentation === "attack");
  if (!striking) {
    tracking[name] = {trackedRadians: 0};
    // Physics stage 1: it turns to face at its body's rate (never a snap).
    const to = other.root.position.clone().sub(actor.root.position);
    if(controls&&!hybrid&&name==="hero"&&controls.mode==="free"&&!heldDraw&&!controls.held("guard")&&!holdsExchange(name)){
      to.copy(desired);
    }
    if(controls&&name==="hero"&&sprinting&&fighters.hero.state==="moving")to.copy(desired);
    if (to.x * to.x + to.z * to.z > 1e-6) {
      const yaw = actor.root.rotation.y, goal = Math.atan2(to.x, to.z);
      const limits = movement.limitsOf(actor.root);
      const turned = turnStep(yaw, goal, turnVelocity[name], Math.max(0, dtMs) / 1000,
        limits.turnRadPerSecond, limits.turnAccelRadPerSecond2);
      turnVelocity[name] = turned.velocity;
      actor.face(actor.root.position.clone().add(new THREE.Vector3(Math.sin(turned.yaw), 0, Math.cos(turned.yaw))));
      skinned(actor)?.lookAt(other.root.position);
    }
    skinned(actor)?.aimStrikeHeight(0);
    return;
  }
  turnVelocity[name] = 0;
  if (swingsFree(name, pending!.startedTick)) { skinned(actor)?.aimStrikeHeight(0); return; }
  // (Nor does it follow a body down that ducks under it.)
  if (chosenDefense()?.technique !== "dodge") skinned(actor)?.aimStrikeHeight(strikeHeightPitch(actor, other));
  const exec = execOf(actor, session.catalog.attacks[pending!.moveId]!);
  const to = other.root.position.clone().sub(actor.root.position).setY(0);
  const committed = now >= strikeCommitTick();
  // Phase 5: committed and dodged, the blow no longer turns after it.
  if (committed && chosenDefense()?.technique === "dodge") return;
  // Phase 3b: aimed so the chosen clip's blade goes through the target.
  const aim = strikeAim?.attacker === name ? strikeAim.rad : 0;
  const r = trackYaw(actor.root.rotation.y, Math.atan2(to.x, to.z) + aim, committed?dtMs*efforts[name].redirect:dtMs, committed, tracking[name], exec);
  tracking[name] = r.state;
  const deg = THREE.MathUtils.radToDeg(r.state.trackedRadians);
  if (sweep.key === blowKey()) sweep.trackedDeg = deg;
  sweepStats.maxTrackedDeg = Math.max(sweepStats.maxTrackedDeg, deg);
  if (deg > exec.tracking.maxDegrees + 1e-6) sweepStats.overAllowance++;
  const dist = Math.max(1, to.length());
  actor.face(actor.root.position.clone().add(new THREE.Vector3(Math.sin(r.yaw) * dist, 0, Math.cos(r.yaw) * dist)));
}
/** C6.6 height fit (owner, 12 Dec: blows between a short and a tall
 * fighter missed): a strike tilts toward the target's torso by the height
 * between the two torsos over the distance; under minGapMeters, none. */
const STRIKE_HEIGHT_CONFIG = {minGapMeters: .12, maxDeg: 18, downDeg: 42};
function torsoHeight(volumes: CombatHitVolumes): number | null {
  const at = volumes.describe().filter(v => v.regionId === "torso").map(v => v.center[1]);
  return at.length ? at.reduce((a, b) => a + b) / at.length : null;
}
function strikeHeightPitch(attacker: AnimatedWarrior, target: AnimatedWarrior): number {
  // (A thrust has only its point, and comes in low, out of a lunge: from
  // where that is. Level with its own chest, it met a thigh or went by.)
  const own = skinned(attacker)?.thrustHeight ?? torsoHeight(attacker === hero ? heroHitVolumes : enemyHitVolumes);
  const aim = torsoHeight(target === hero ? heroHitVolumes : enemyHitVolumes);
  if (own === null || aim === null || Math.abs(aim - own) < STRIKE_HEIGHT_CONFIG.minGapMeters) return 0;
  const along = Math.max(.6, movement.separation(attacker.root, target.root));
  // (Down to a body on the ground it stoops as far as it can.)
  const max = THREE.MathUtils.degToRad(fsm(target).state === "floored" ? STRIKE_HEIGHT_CONFIG.downDeg : STRIKE_HEIGHT_CONFIG.maxDeg);
  return THREE.MathUtils.clamp(Math.atan2(aim - own, along), -max, max);
}
/** Longest a stagger may hold the opponent's turn (ms): past the heaviest
 * hit's reaction, a stuck state is reported and the turn goes on. */
const STAGGER_LIMIT_MS = 2500;
/** Stances persist while they fit the current spacing and stamina. */
const stances: Record<"hero" | "enemy", StanceId | null> = {hero: null, enemy: null};

function stanceOffer(id: "hero" | "enemy"): readonly [StanceId, StanceId] {
  const other = id === "hero" ? "enemy" : "hero";
  return stanceOptions({self: spacingClass(id), other: spacingClass(other),
    separation: movement.separation(hero.root, enemy.root), selfShare: stamina.share(id)});
}
const stanceOf = (id: "hero" | "enemy"): StanceEffect => STANCES[stances[id] ?? stanceOffer(id)[0]];
/**
 * Phase C: stances are continuous behaviours, never a pick at a hand-off.
 * The opponent's nature chooses again whenever its situation (the offer)
 * changes; the player's stays as chosen (any time, E or F) while it is
 * still offered, else the one that fits.
 */
let enemyStanceOfferKey = "";
function continuousStanceFrame(now: number): void {
  if (session.state.phase === "complete") return;
  const offer = stanceOffer("enemy"), key = offer.join("/");
  if (key !== enemyStanceOfferKey) {
    enemyStanceOfferKey = key;
    const chosen = chooseStance(offer, aggressionOf("enemy"), strayRandom);
    if (chosen !== stances.enemy) combatLog.add(now, "stance", "enemy", `takes its stance: ${STANCES[chosen].label} (offered ${offer.map(o => STANCES[o].label).join(" / ")}, aggression ${aggressionOf("enemy").toFixed(2)}): ${STANCES[chosen].does}`);
    stances.enemy = chosen;
  }
  if (stances.hero !== null && !stanceOffer("hero").includes(stances.hero)) stances.hero = null;
}
const tooTiredToKeep: Record<"hero" | "enemy", boolean> = {hero: false, enemy: false};
/** Owner (16 Dec): when each fighter looks at the spacing again (ms), and
 * whether its opponent was moving at its last frame (a move it starts is
 * seen after this fighter's own reaction time, never at once). */
const spacingLookAt: Record<"hero" | "enemy", number> = {hero: -Infinity, enemy: -Infinity};
const opponentWasMoving: Record<"hero" | "enemy", boolean> = {hero: false, enemy: false};
/** Free to reposition now: not acting, not reeling, not answering a blow,
 * not holding an opening, and (the opponent) not in its own turn's plan. */
function spacingFree(id: "hero" | "enemy", now: number): boolean {
  if(manual&&id==="hero")return false;
  const actor = id === "hero" ? hero : enemy;
  // Owner log (16 Dec): a fighter whose last step ended in the opponent's
  // turn stays "moving" (it settles only between turns); standing, it is
  // free (it never backed off once the blade's turn began).
  const state = fighters[id].state;
  // Owner (16 Dec): an archer's own back-away step far enough along is
  // free to chain into the next (it never stops dead between them).
  const chaining = (spacingClass(id) === "ranged" && now < backingUntil[id] &&
    (movement.travelShare(actor.root, now) ?? 0) >= SPACING.archer.chainAtShare) ||
    // Movement rework: a blade's closing step chains into the next too.
    (bladeChain[id] !== null && movement.activity(actor.root) === "step" &&
      (movement.travelShare(actor.root, now) ?? 0) >= SPACING.blade.chainAtShare);
  if ((state !== "ready" && state !== "moving") || recovering(actor, now) || (movement.activity(actor.root) && !chaining)) return false;
  if (skinned(actor)?.kneeling || afterDodgeSpacing?.id === id || rollPending(id)) return false;
  const p = session.state.pending;
  // Its own blow, or one coming at it (a dodge's moment): it stays.
  if (p && (p.attackerId === id || p.defenderId === id)) return false;
  if (session.state.counterWindow?.actorId === id || session.state.pendingCounter?.attackerId === id) return false;
  if (session.continuous) {
    // Phase C: a fighter whose own plan is under way (a run, an escape) or
    // whose strike is held stays with it.
    if (plans[id] || (id === "hero" && (strike.held || heldDraw)) || (id === "enemy" && presentation === "enemy_pause")) return false;
  } else if (session.state.activeActorId === id) {
    // The opponent's own turn is its brain's; the player's, while it chooses.
    if (id === "enemy" || presentation !== "choice" || plans.hero || strike.held || heldDraw) return false;
  }
  return true;
}
/**
 * Owner (16 Dec): continuous, reactive spacing between a bow and a blade
 * (SpacingBrain): the archer keeps its range while its stamina lasts, in
 * both turns; the blade closes the gap outside its reach (its commit is the
 * stalk-and-commit rule, considerPress). Each looks again after its own
 * reaction time with variance and pauses a varying moment after a move, so
 * the two never start and stop in step. The same for the player's fighter.
 */
function spacingFrame(now: number): void {
  if (!skinnedActors || legacyMotion || session.state.phase === "complete") return;
  for (const id of ["hero", "enemy"] as const) {
    const other = id === "hero" ? "enemy" : "hero";
    const role = spacingClass(id);
    if (role === spacingClass(other)) continue;
    const actor = id === "hero" ? hero : enemy, threat = id === "hero" ? enemy : hero;
    // The opponent starting to move is seen after its reaction time.
    const otherMoving = !!movement.activity(threat.root)||(manual&&movement.speedOf(threat.root,now)>.35);
    if (otherMoving && !opponentWasMoving[id]) spacingLookAt[id] = Math.min(spacingLookAt[id], now + nextLookMs(reactionOf(id), strayRandom));
    opponentWasMoving[id] = otherMoving;
    if (now < spacingLookAt[id] || !spacingFree(id, now)) continue;
    spacingLookAt[id] = now + nextLookMs(reactionOf(id), strayRandom);
    const separation = movement.separation(actor.root, threat.root), share = stamina.share(id);
    if (role === "ranged") {
      // Drawing it plants its feet; its stance may be to catch its breath.
      if (bowRead(id, now) !== "lowered" || !stanceOf(id).keepsRange) continue;
      if (missPin?.archer === id && now < missPin.until) continue;
      const move = archerMove({separation, share, mobility: mobility(id).speed}, strayRandom);
      if (!move) {
        if (share < SPACING.archer.minShare && separation < SPACING.archer.preferMeters && !tooTiredToKeep[id])
          combatLog.add(now, "move", id, `too tired to keep its range (stamina ${Math.round(share * 100)}%)`);
        tooTiredToKeep[id] = share < SPACING.archer.minShare;
        continue;
      }
      tooTiredToKeep[id] = false;
      const away = actor.root.position.clone().sub(threat.root.position).setY(0).normalize();
      const turn = (deg: number) => away.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), deg * Math.PI / 180);
      const room = (dir: THREE.Vector3) => rayToCircle(actor.root.position, dir, OUTSKIRTS.radius - DODGE_EDGE_METERS);
      // Its way if there is room, else the other arc, else across.
      let dir = [move.offDeg, -move.offDeg, move.offDeg >= 0 ? 75 : -75, move.offDeg >= 0 ? -75 : 75].map(turn)
        .find(d => room(d) >= move.meters * .8) ?? null;
      let meters = dir ? Math.min(move.meters, room(dir)) : 0;
      let cornered = false;
      if (!dir) {
        // Owner logs (16 Dec): at the arena's edge every way back had no
        // room and it stood 6 s and 19 s while the blade closed. It slips
        // out along the edge or past the blade instead (escapePlan: the
        // way that keeps the most distance and room for the next).
        const plan = escapePlan(actor.root.position, threat.root.position, move.meters);
        const out = plan.to.clone().sub(actor.root.position).setY(0);
        if (out.length() < .3) continue;
        meters = out.length(); dir = out.normalize(); cornered = true;
      }
      const mps = ESCAPE_MAX_SPEED * move.pace * mobility(id).speed;
      // Chained onto a step still under way: from the pace it has.
      const carried = Math.min(mps, movement.paceOf(actor.root));
      if (fighters[id].state !== "moving") fighterEvent(actor, "move", now);
      actor.play("idle");
      const ms = backAwayTo(actor, actor.root.position.clone().addScaledVector(dir, meters), now, meters / mps * 1000,
        carried > .3 ? {start: carried, end: 0} : undefined);
      combatLog.add(now, "move", id, `${cornered ? "cornered at the edge, slips out along it" : move.why}: ${meters.toFixed(2)} m ${cornered ? `(${Math.round(THREE.MathUtils.radToDeg(away.angleTo(dir)))} deg off straight back)` : Math.abs(move.offDeg) < 1 ? "straight back" : `on an arc (${Math.round(move.offDeg)} deg)`} in ${Math.round(ms)} ms (blade at ${separation.toFixed(2)} m; stamina ${Math.round(share * 100)}%)`);
      // Under threat it looks again before the step ends (it chains on);
      // at ease, it pauses as anyone does.
      spacingLookAt[id] = now + (move.why === "backs off from the blade" || cornered ? ms * SPACING.archer.chainAtShare
        : ms + pauseAfterMoveMs(aggressionOf(id), strayRandom));
      // The blade may run the retreat down (out of its own turn).
      if (!holdsExchange(other)) considerPress(other, "pursues the retreat", now, PURSUIT.withinMeters);
    } else {
      // A duelist can see the player retreat after the normal perception delay.
      const withdrawing=manual&&id==="enemy"&&otherMoving&&movement.velocityOf(threat.root)
        .dot(threat.root.position.clone().sub(actor.root.position))>separation*.6;
      if ((!stanceOf(id).presses&&!withdrawing) || press || pressQueued) continue;
      // (Round a wall, or up one, it goes by enemyGoesRound.)
      if (!walkable(actor.root.position, threat.root.position, arenaBare)) continue;
      const reach = exposedReach(session.state, session.catalog, id);
      if (!reach) continue;
      const chained = bladeChain[id] !== null && movement.activity(actor.root) === "step";
      const move = bladeMove({separation, reachMeters: reach.max, share, aggression: withdrawing?Math.min(1,aggressionOf(id)+.18):aggressionOf(id),
        ...(chained ? {side: bladeChain[id]!} : {})}, strayRandom);
      bladeChain[id] = null;
      if (!move) continue;
      const toward = threat.root.position.clone().sub(actor.root.position).setY(0).normalize();
      const dir = [move.offDeg, -move.offDeg, 0].map(deg => toward.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), deg * Math.PI / 180))
        .find(d => rayToCircle(actor.root.position, d, OUTSKIRTS.radius - DODGE_EDGE_METERS) >= move.meters) ?? null;
      if (!dir) continue;
      const mps = move.pace * bladePace(id) * mobility(id).speed;
      if (fighters[id].state !== "moving") fighterEvent(actor, "move", now);
      actor.play("idle");
      // Chained onto a step under way: from the pace it has (no stop between).
      const carried = Math.min(mps, movement.paceOf(actor.root));
      const ms = movement.stepTo(actor.root, actor.root.position.clone().addScaledVector(dir, move.meters), now, move.meters / mps * 1000,
        carried > .3 ? {start: carried, end: 0} : undefined);
      combatLog.add(now, "move", id, `${move.why}: ${move.meters.toFixed(2)} m in ${Math.round(ms)} ms, ${Math.round(Math.abs(move.offDeg))} deg off the line (archer at ${separation.toFixed(2)} m; stamina ${Math.round(share * 100)}%)${chained ? " (walks on)" : ""}`);
      // More gap than this move covers: it looks again before the move
      // ends and walks on; else it settles as anyone does.
      const gapAfter = separation - move.meters - (reach.max + SPACING.blade.outsideReachMeters);
      if (gapAfter > .25) {
        bladeChain[id] = Math.sign(move.offDeg) || 1;
        spacingLookAt[id] = now + ms * SPACING.blade.chainAtShare;
      } else spacingLookAt[id] = now + ms + pauseAfterMoveMs(aggressionOf(id), strayRandom);
    }
  }
}
/** A dodge pressed later than this before its blow is not shown (ms). */
const LATE_DODGE_SHOWN_MS = 200;
let heroQueueWasOpen = "";
/** A parry's (or intercept's) active time and any defence's recovery (ms),
 * for its action timeline. */
const DEFENCE_ACTIVE_MS = 250, DEFENCE_RECOVERY_MS = 200;
/** A turn into a roll that does not come (the dodge was not clean) ends
 * this long after its dodge (ms). */
const ROLL_INTENT_HOLD_MS = 600;
/** Only a confirmed escape starts slow motion. */
const PERFECT_DODGE_SLOWMO = {scale: .3, startAfterMs: 33, afterImpactMs: 160, easeMs: 120};
const slowmoOff = new URLSearchParams(location.search).get("slowmo") === "off";
/** When a perfect defence last slowed the fight (SLOW_MOTION_POLICY). */
let defenceSlowmoAt: number | null = null;
const pendingRanged = (): boolean => {
  const p = session.state.pending;
  return !!p && session.catalog.attacks[p.moveId]?.delivery === "ranged_projectile";
};
function perfectDodgeMoment(who: "hero" | "enemy", now: number,ranged:boolean): void {
  if (slowmoOff || !defenceSlowMotionAllowed(who, ranged, now, defenceSlowmoAt)) return;
  defenceSlowmoAt = now;
  const c = PERFECT_DODGE_SLOWMO;
  const length = c.afterImpactMs;
  labSlowMotion(c.scale, length, c.easeMs, c.startAfterMs);
  combatLog.add(now, "camera", who, `perfect dodge slow motion x${c.scale} from +${c.startAfterMs} ms to +${Math.round(length)} ms of game time`);
}
/** Phase 2: without a defence window (none legal), the defender still
 * braces this long before the blow (ms). */
const BRACE_FALLBACK_LEAD_MS = 300;
/** Phase 4: the defender guards for the whole threat: a melee blow from
 * its start (its run in and wind-up), not only once the defence window
 * opens; a projectile from the window (the archer's draw is far off). */
const GUARD_WHOLE_MELEE_THREAT = true;
/** What each body showed last frame, and the invariant count (event log). */
const shownLast = new Map<string, string>();
const defenceVisibleLogged = new Map<string, number>();
let violationsLast = 0;
function logAnimation(now: number): void {
  for (const [name, actor] of [["hero", hero], ["enemy", enemy]] as const) {
    const body = skinned(actor);
    if (!body) continue;
    const p = body.shownNow;
    const key = `${p.motion}|${p.clip ?? "-"}|${body.actionState}`;
    if (shownLast.get(name) !== key) {
      shownLast.set(name, key);
      combatLog.add(now, "anim", name, `${p.motion} clip ${p.clip ?? "-"} (${body.actionState})`);
    }
    // Phase 2: when a defence first visibly moved the body (the input to
    // the body answering), once per defence.
    const d = body.defenceTiming;
    if (d && d.visibleAt !== null && defenceVisibleLogged.get(name) !== d.motionAt) {
      defenceVisibleLogged.set(name, d.motionAt);
      combatLog.add(now, "anim", name, `${d.motion} visible +${Math.round(d.visibleAt - d.motionAt)} ms (${d.visibleFrames} frames)` +
        (d.firstFrameAt !== null ? `, clip +${Math.round(d.firstFrameAt - d.motionAt)} ms` : ""));
    }
  }
  const violations = invariants.violations;
  if (violations > violationsLast)
    combatLog.add(now, "invariant", "", `violations ${violationsLast} -> ${violations}: ${invariants.latest ?? "-"}` +
      // What each body was doing on its feet (the move and how far along).
      ` (moves: ${(["hero", "enemy"] as const).map(n => {const r = (n === "hero" ? hero : enemy).root, k = movement.activity(r), sh = movement.travelShare(r, now);
        return `${n} ${k ?? "none"}${sh !== null ? ` at ${Math.round(sh * 100)}%` : ""}, shown ${skinned(n === "hero" ? hero : enemy)?.shownNow.clip ?? "-"}`;}).join("; ")})`);
  violationsLast = violations;
}
type TrackNote = {key: string; sepAtCommit: number | null; leadMs: number; moves: number; late: boolean};
const freshTrackNote = (): TrackNote => ({key: "", sepAtCommit: null, leadMs: 0, moves: 0, late: false});
let trackNote: TrackNote = freshTrackNote();
/** The opponent's weapon as its body shows it (LabOpponents). */
function heldWeaponName(equippedId: string): string {
  const label = session.catalog.equipment[equippedId]?.label ?? equippedId;
  return skinnedActors ? labHeldWeaponName(opponent, equippedId, label) : label;
}
function recovering(actor: AnimatedWarrior, now = labNow()): boolean {
  return skinnedActors && !legacyMotion && ((skinned(actor)?.recovering(now) ?? false) ||
    now < bodyEffects[actor === hero ? "hero" : "enemy"].staggerUntil);
}
/** C6.6 6c (C): what landed blows have left on each body (MoveEffectSpec):
 * staggered (no action, no defence), off balance (no defence), slowed. */
interface BodyEffects {staggerUntil: number; offBalanceUntil: number; slow: {until: number; factor: number} | null}
const freshBodyEffects = (): BodyEffects => ({staggerUntil: -Infinity, offBalanceUntil: -Infinity, slow: null});
const bodyEffects: Record<"hero" | "enemy", BodyEffects> = {hero: freshBodyEffects(), enemy: freshBodyEffects()};
/** A fighter's mobility now: tiredness (stamina), then a slowing wound. */
function mobility(id: "hero" | "enemy") {
  const s = stamina.mobility(id), slow = bodyEffects[id].slow;
  // Its stance: how far its dodges carry.
  const m = {...s, speed: s.speed * lameSpeed(wounds[id].lameness()), dodgeDistance: s.dodgeDistance * stanceOf(id).dodgeShare};
  return slow && labNow() < slow.until ? {...m, speed: m.speed * slow.factor} : m;
}
/** Applies a landed blow's secondary effects to `id` (a tired body recovers slower). */
function applyMoveEffects(id: "hero" | "enemy", moveId: string, effects: readonly MoveEffectSpec[], now: number): void {
  if (!skinnedActors || legacyMotion || !effects.length) return;
  const e = bodyEffects[id], recovery = stamina.mobility(id).recoveryTime;
  for (const effect of effects) {
    const until = now + effect.ms * (effect.kind === "slow" ? 1 : recovery);
    if (effect.kind === "stagger") e.staggerUntil = Math.max(e.staggerUntil, until);
    if (effect.kind === "stagger" || effect.kind === "off_balance") {
      e.offBalanceUntil = Math.max(e.offBalanceUntil, until);
      if (id === "hero") defenceLockUntil = Math.max(defenceLockUntil, until);
      else enemyDefenceLockUntil = Math.max(enemyDefenceLockUntil, until);
    }
    if (effect.kind === "slow") e.slow = {until: Math.max(e.slow?.until ?? 0, until),
      factor: Math.min(e.slow && now < e.slow.until ? e.slow.factor : 1, effect.speedFactor ?? 1)};
    combatLog.add(now, "effect", id, `${moveId} leaves it ${effect.kind === "off_balance" ? "off balance" : effect.kind === "stagger" ? "staggered" : "slowed"}` +
      (effect.kind === "slow" ? ` to x${effect.speedFactor} for ${effect.ms} ms` : ` for ${Math.round(until - now)} ms`) +
      (effect.kind === "slow" ? "" : effect.kind === "stagger" ? " (no action, no defence)" : " (no defence)"));
  }
  updateHud();
}
/** C6.6: each fighter's gameplay state (combat/FighterStates). */
const fighters = {
  hero: new Fighter("hero", now => recovering(hero, now), actionRulesMode),
  enemy: new Fighter("enemy", now => recovering(enemy, now), actionRulesMode),
};
for (const [name, f] of Object.entries(fighters) as [string, Fighter][]) {
  f.onPhase = (action, phase, at, first) => combatLog.add(at, "action", name, `${action.id} ${phase}` +
    (first ? ` (startup ${Math.round(action.startupMs)} ms, active ${Math.round(action.activeMs)} ms, ` +
      `recovery ${Math.round(action.recoveryMs)} ms${action.impactsMs.length ? ", impacts +" + action.impactsMs.map(Math.round).join("/+") + " ms" : ""}` +
      `${action.tags.length ? ", " + action.tags.join(" ") : ""})` : ""));
  f.onConflict = c => combatLog.add(c.at, "action", name, `${c.event} during ${c.action} ${c.phase}: ` +
    (actionRulesMode === "enforce" ? "refused" : "would be refused (observing)"));
  f.onTransition = t => {
    if (t.event === "settle" && t.to === t.from) return;
    combatLog.add(t.at, "fighter", name, t.to === null ? `${t.from} x ${t.event} REFUSED` :
      `${t.from} -> ${t.to} (${t.event})`);
  };
}
/** Step 1 of the state-machine rework: what must always hold, every frame
 * (combat/CombatInvariants), reported with the Lab's state. */
const invariants = new CombatInvariants();
function sampleInvariants(dt: number): void {
  invariants.tick(dt);
  const now = labNow();
  for (const actor of [hero, enemy]) {
    const body = skinned(actor);
    if (!body?.skinnedReady) continue;
    const id = actor === hero ? "hero" : "enemy", state = fsm(actor).state;
    // (Off the ground, or dead weight, it keeps the speed it had.)
    if (falling[id] || id === "hero" && airborne || body.limp || state === "down" && movement.activity(actor.root) === "carried") {
      // (Seen again, it is judged from there, not from where it left off.)
      invariants.forget(id);
      continue;
    }
    invariants.sample(id, {
      x: actor.root.position.x, z: actor.root.position.z,
      // Owner (16 Dec): a dodge in its stride is still a run (its limits).
      state: state === "defending" && dodgingInStride(id, now) ? "moving" : state, animation: body.actionState,
    }, dt);
  }
}
const fsm = (actor: AnimatedWarrior): Fighter => actor === hero ? fighters.hero : fighters.enemy;
/** Sends a gameplay event; a refusal is recorded (the caller waits). */
function fighterEvent(actor: AnimatedWarrior, event: FighterEvent, now: number, action?: ActionSpec): boolean {
  if (!skinnedActors) return true;
  // Owner (16 Dec): a fighter that attacks out of a dodge made to roll
  // gives the roll up: its body turns back to its target, not on into the
  // roll's way (a counter shot was loosed 168 deg off, facing away).
  if (event === "attack") {
    const id = actor === hero ? "hero" : "enemy";
    if (rollFacing?.id === id) {
      combatLog.add(now, "move", id, "gives up its roll to attack: turns back to its target");
      rollFacing = null;
    }
    rollWay[id] = null;
  }
  const ok = fsm(actor).request(event, now, action);
  // What it started plays through its active part: nothing hands the body
  // back to its idle or gait before (LabActionStates).
  if (ok && event === "defend" && action) skinned(actor)?.commit(now + action.startupMs + action.activeMs);
  if (!ok) runtimeGuard.record(now, "state-refused", (actor === hero ? "hero " : "enemy ") +
    fsm(actor).state + " x " + event);
  return ok;
}
/** Phase 3b: the hero's own attack clip still playing out after its blow
 * resolved (the attack's recovery), or a hit/defence recovery. */
function heroRecoveryLeftMs(now = labNow()): number {
  const attackTail = presentation === "attack" && session.state.pending === null && choreography.running
    ? choreography.remaining(now) : 0;
  const reaction = recovering(hero, now) ? (skinned(hero)?.recoveryUntil ?? now) - now : 0;
  return Math.max(0, (session.state.actors.hero?.readyAtTick ?? 0) - now, attackTail, Number.isFinite(reaction) ? reaction : 0);
}
/** Phase 3b: the hero's turn, its last blow resolved, only its recovery
 * left: the next intent may be chosen now. */
function recoveryChoiceOpen(now = labNow()): boolean {
  if(binding.active||stuck)return false;
  return !runtimeFault && (presentation === "choice" || presentation === "attack") && !plans.hero &&
    heroRecoveryLeftMs(now) > 0 && !session.state.pending && !session.state.pendingCounter &&
    session.state.phase === "decision" && (session.continuous || session.state.activeActorId === "hero");
}
/** Phase 3b: the hero is only recovering (its turn, nothing else in the
 * way) and the selected melee intent may queue behind that recovery. */
function queueableIntent(now = labNow()): {intent: NonNullable<ReturnType<typeof meleeIntent>>; leftMs: number; moveId: string} | null {
  if (!recoveryChoiceOpen(now)) return null;
  const move = session.catalog.attacks[commandDeck.selectedMoveId];
  const intent = move?.intent ? meleeIntent(styleOf(hero), move.intent) : undefined;
  const leftMs = heroRecoveryLeftMs(now);
  return intent && intent.available === "now" && leftMs <= intent.queueMs ? {intent, leftMs, moveId: move!.id} : null;
}
/**
 * Owner log (16 Dec, softlock): the turn came back to the player while its
 * last swing still recovered; the HUD drawn then disabled the stances, and
 * nothing redrew it when the recovery ended, so every button stayed grey.
 * The HUD is redrawn whenever the player's choice opens or closes. With no
 * attack it can afford, it says a stance ends the turn.
 */
let decisionOpen = false;
function decisionFrame(): void {
  const open = isPlayerDecision();
  if (open === decisionOpen) {
    if ((open || recoveryChoiceOpen()) && !heldDraw && labNow() >= nextIntentRefresh) updateMovePicker();
    return;
  }
  decisionOpen = open;
  updateHud();
}
function isPlayerDecision(releasing=false): boolean {
  return !runtimeFault && (presentation === "choice" || (session.continuous && (presentation === "enemy_pause" || presentation === "windup" || (releasing && presentation === "reaction")))) &&
    !plans.hero && !recovering(hero) && fighterAvailable("hero") &&
    (session.continuous ? !session.state.pendingCounter && !session.state.pendingProjectile : session.state.activeActorId === "hero");
}

const MOVE_NAMES: Readonly<Record<string, string>> = {
  arrow: "Arrow",
  recover_shot: "Recovery shot",
  quick_draw: "Quick draw",
  rakshasa_quick_draw: "Quick draw",
  slash: "Quick slash",
  rapid_slash: "Rapid slash",
  feint_slash: "Feint",
  rakshasa_rapid_slash: "Rapid slash",
  thrust: "Thrust",
  rakshasa_thrust: "Thrust",
  kick: "Kick",
  rakshasa_kick: "Kick",
  heavy_crush: "Heavy crush",
};
function moveDescription(moveId: string): string {
  const move = session.catalog.attacks[moveId]!;
  const cost = session.cost("hero", moveId);
  return (cost ? cost + " EN" : "FREE") + (move.turnPolicy?.freeAction ? " / quick opener" : "");
}

/** Use the same domain legality query as the scripted opponent and future AI. */
function guardIntent(id:"hero"|"enemy"):boolean {
  return controls&&id==="hero"?controls.held("guard")&&!bowEquipped(id):stanceOf(id).guardUp;
}
/** Its melee moves on its own body, for either fighter's read: the clip,
 * effort and reach a swing started now would have. */
function performedStrikes(id: "hero" | "enemy"): NonNullable<CombatRead["strikes"]> {
  const self = id === "hero" ? hero : enemy;
  const out: Record<string, {landsMs: number; reachM: number}> = {};
  if (!skinnedActors || legacyMotion || bowEquipped(id)) return out;
  for (const moveId of session.catalog.equipment[session.state.actors[id]!.equippedId]!.attackMoveIds) {
    const strike = standingStrike(self, moveId);
    if (strike) out[moveId] = strike;
  }
  return out;
}
function combatRead(id: "hero" | "enemy", now: number): CombatRead {
  const self = id === "hero" ? hero : enemy, target = self === hero ? enemy : hero;
  const other = id === "hero" ? "enemy" : "hero";
  const line = target.root.position.clone().sub(self.root.position).setY(0).normalize();
  const incoming = session.strike(other);
  // The opponent learns the hit only through its existing perception clock.
  const seen = incoming && (id === "hero" ||
    perceivedHitKey === incoming.startedTick + ":" + incoming.hitIndex);
  return {
    distance: movement.separation(self.root, target.root),
    separatingMps: movement.velocityOf(target.root).sub(movement.velocityOf(self.root)).dot(line),
    facingError: facingOffDeg(self, target.root.position),
    targetFacingError: facingOffDeg(target, self.root.position),
    targetDown: fighters[other].state === "floored", ...(id === "enemy" && advantage?.press ? {finish: advantage.finish} : {}),
    targetRanged: bowEquipped(other), targetWinded: stamina.winded(other), targetGuarded: guardIntent(other),
    stamina: stamina.share(id), guarded: guardIntent(id),
    openingMs: Math.max(0, (session.state.actors[other]?.readyAtTick ?? 0) - now,
      (skinned(target)?.recoveryUntil ?? 0) - now),
    incomingMs: seen ? Math.max(0, incoming.impactTick - now) : null,
    strikes: performedStrikes(id),
  };
}
let nextIntentRefresh = 0;
function updateMovePicker(): void {
  const player = session.state.actors.hero!;
  // Phase 3b: the next intent may be chosen during the last action's
  // recovery (it queues), so the deck is open then too.
  const now = labNow(), read = combatRead("hero", now);
  nextIntentRefresh = now + INTENT_TUNING.rethinkMs;
  const available = isPlayerDecision() || recoveryChoiceOpen()
    ? session.legalAttacks("enemy", read.distance, now + heroRecoveryLeftMs(now))
    : [];
  const cost = (id: string) => session.cost("hero", id);
  const choices = STRIKE_GOALS.flatMap(goal => {
    if (goal === "exploit" && bowEquipped("hero")) return [];
    const choice = resolveStrikeGoal(goal, read, session.catalog, available, cost);
    return choice ? [choice] : [];
  });
  commandDeck.update({
    choices, cost,
    catalog: session.catalog,
    equippedId: player.equippedId,
    equipmentIds: player.loadoutIds,
    legalMoveIds: available,
    legalSwitchIds: isPlayerDecision() ? session.legalSwitches("hero") : [],
    canDecide: (isPlayerDecision() || recoveryChoiceOpen()) && !heldDraw,
  });
  const selected = commandDeck.selectedMoveId;
  const move = session.catalog.attacks[selected];
  // Incoming arrows, AI intent changes and reaction cameras do not
  // invalidate an arrow already held. Only explicit interruptions do.
  const canAim = !!heldDraw || (isPlayerDecision() &&
    move?.targeting?.mode === "free_aim" && available.includes(selected));
  aimedMoveChosen = canAim;
  // C6.6 strike gesture: the reticle shows only while a shot is drawn (held).
  aimControls.hidden = true;
  aimMarker.hidden = !markerShown();
  skinned(hero)?.setAiming(heldDraw !== null || (bowEquipped("hero") && isReadying(bowReady.hero.state(labNow()))));
  if (presentation !== "windup" || heldDraw) {
    if (hybrid?!!heldDraw:canAim) director.setShot("aim");
    else if (isPlayerDecision()) director.setShot("decision");
  }
  const choice = choices.find(c => c.goal === commandDeck.goal);
  moveHint.textContent = choice ? choice.reason + " / " + moveDescription(selected) :
    isPlayerDecision() ? "No attack in range" : "Recovering";
  const counterOpen = heroCounterOpen(labNow()) || heroCounterRising(labNow());
  attackButton.disabled = !heldDraw && !counterOpen && heroBeatOpen() === null &&
    (!(isPlayerDecision() || queueableIntent()) || !available.includes(selected));
  const action = query<HTMLElement>("#attack span");
  if (action.firstChild) action.firstChild.textContent = counterOpen ? "COUNTER" : canAim ? "HOLD · DRAW" : "STRIKE";
}

function updateHud(): void {
  const state = session.state;
  const player = state.actors.hero!;
  const opponent = state.actors.enemy!;
  heroHp.textContent = player.hp + " / " + player.maxHp + " HP";
  enemyHp.textContent = opponent.hp + " / " + opponent.maxHp + " HP";
  heroBar.style.width = 100 * player.hp / player.maxHp + "%";
  enemyBar.style.width = 100 * opponent.hp / opponent.maxHp + "%";
  heroEnergyBar.style.width = 100 * player.resource / player.maxResource + "%";
  heroEnergyLabel.textContent = "ENERGY " + energyText(player.resource) + " / " + player.maxResource;
  enemyEnergyLabel.textContent = "ENERGY " + energyText(opponent.resource) + " / " + opponent.maxResource;
  enemyWeaponLabel.textContent = heldWeaponName(opponent.equippedId);
  const bossPhase=bossPhases.current;
  bossPhaseName.textContent="PHASE "+bossPhase.roman+" · "+bossPhase.name;
  bossPhaseName.style.display=skinnedActors&&!bossFight()?"none":"";
  host!.querySelector(".game")?.setAttribute("data-boss-phase",String(bossPhase.id));
  bossTransition.hidden=presentation!=="boss_transition";
  const enemyArrows = projectiles.embeddedCountFor("enemy");
  const heroArrows = projectiles.embeddedCountFor("hero");
  enemyWoundsLabel.textContent = enemyArrows ? "➶ " + enemyArrows + " ARROWS LODGED" : "";
  heroWoundsLabel.textContent = heroArrows ? "➶ " + heroArrows + " ARROWS LODGED" : "";
  heroChain.textContent=state.turnBudget.rhythmChain>0 ? "✦ RHYTHM CHAIN ×"+state.turnBudget.rhythmChain : "";
  enemyIntentLabel.textContent = "AI · " + enemyIntent;
  actionsLeftLabel.hidden = true;
  phaseDisplay.textContent = state.phase === "complete" ? state.victorId === "hero" ? "VICTORY" : "DEFEAT"
    : state.threats?.length ? "BOTH STRIKING" : state.pending ? (state.pending.attackerId === "hero" ? "YOUR STRIKE" : "INCOMING") : "THE DUEL";
  messageDisplay.textContent = lastMessage;
  // Phase C: the stances are behaviours chosen at any time (no turn ends).
  stanceButton.disabled = altStanceButton.disabled = session.continuous ? state.phase === "complete" : !isPlayerDecision();
  {
    const [main, alt] = stanceOffer("hero");
    stanceMainLabel.textContent = STANCES[main].label.toUpperCase();
    stanceAltLabel.textContent = STANCES[alt].label.toUpperCase();
    stanceButton.title = STANCES[main].does;
    altStanceButton.title = STANCES[alt].does;
    if (session.continuous) {
      const current = stances.hero ?? main;
      stanceButton.setAttribute("aria-pressed", String(current === main));
      altStanceButton.setAttribute("aria-pressed", String(current === alt));
    }
  }
  const reactions = presentation === "windup" ? session.legalReactions() : [];
  const parry = reactions.find(option => option.technique !== "dodge");
  const dodge = reactions.find(option => option.technique === "dodge");
  const already = session.activeDefense !== null;
  parryButton.disabled = (!parry && !dodge) || already || presentation !== "windup";
  dodgeButton.disabled = !dodge || already || presentation !== "windup";
  const parryName = parry?.technique === "projectile_intercept" ? "INTERCEPT" : parry ? "PARRY" : "EVADE";
  query<HTMLElement>("#react span").firstChild!.textContent = parryName;
  hero.root.visible = true;
  enemy.root.visible = true;
  updateMovePicker();
}

 /** Phase 3b: each archer's bow hand at full draw in its own frame, as
 * measured at its last release (ArrowFlight; a share of its height before
 * its first). */
const drawOffsets=new Map<AnimatedWarrior,DrawOffset>();
/** The archer's frame toward a target: ahead (flat), up, its left. */
function archerFrame(attacker:AnimatedWarrior,toward:THREE.Vector3):{ahead:THREE.Vector3;left:THREE.Vector3}{
  const ahead=toward.clone().sub(attacker.root.position).setY(0);
  if(ahead.lengthSq()<1e-6)ahead.set(0,0,1);
  ahead.normalize();
  return {ahead,left:new THREE.Vector3(ahead.z,0,-ahead.x)};
}
/** Where the arrow will leave: the bow hand at full draw (predicted at the
 * shot's start, when the hand may still be low at the quiver). */
function drawOrigin(attacker:AnimatedWarrior,toward:THREE.Vector3,
  /** Phase 6b: where the archer will stand at the release (on the move). */
  root:THREE.Vector3=attacker.root.position):THREE.Vector3{
  const o=drawOffsets.get(attacker)??defaultDrawOffset(chestHeight(attacker,1.7)/.62);
  const {ahead,left}=archerFrame(attacker,toward);
  return root.clone().setY(root.y+o.up)
    .addScaledVector(ahead,o.ahead).addScaledVector(left,o.side);
}
/** The release of the shot being planned (ms after its start). */
let shotReleaseMs:number|null=null;
/** One immutable snapshot shared by the reaction planner, renderer and hit test. */
function projectileGeometry(
  attacker:AnimatedWarrior, defender:AnimatedWarrior,
  startTick:number,destination:THREE.Vector3,impactMs:number,
  /** Phase 6b: the earliest the arrow can leave (ms; a drawn bow, a quick draw). */
  earliestReleaseMs:number,flightConfig:ReturnType<typeof drawnFlight>,
):ProjectileAttackGeometry {
  const attackerHit=attacker===hero?heroHitVolumes:enemyHitVolumes;
  // Phase 3b (ArrowFlight): from the bow hand at the planned draw speed:
  // the archer looses by the flight's time before the impact. Phase 6b:
  // from where it will stand then (an archer loosing on the move).
  const flight={...flightConfig,earliestReleaseMs};
  const skinnedShot=skinnedActors&&!legacyMotion;
  const roughRelease=arrowReleaseMs(drawOrigin(attacker,destination).distanceTo(destination),impactMs,flight);
  const origin=skinnedShot?drawOrigin(attacker,destination,movement.positionAt(attacker.root,startTick+roughRelease)):attacker.socketWorld(new THREE.Vector3());
  // Every rig must release before its actual contact tick. A drawn shot
  // can land before the default clip's 715 ms release.
  const releaseMs=arrowReleaseMs(origin.distanceTo(destination),impactMs,flight);
  shotReleaseMs=releaseMs;
  const stationaryTarget=attackerHit.worldCenter("torso",new THREE.Vector3());
  const plain=(v:THREE.Vector3)=>({x:v.x,y:v.y,z:v.z});
  return {
    incoming:aimBallisticAt(startTick+Math.round(releaseMs),plain(origin),plain(destination),
      startTick+impactMs,{x:0,y:-9.81,z:0}),
    defenderLaunchOrigin:plain(defender.socketWorld(new THREE.Vector3())),
    attackerPosition:{
      kind:"ballistic",startTick,
      origin:plain(stationaryTarget),
      velocity:{x:0,y:0,z:0},
      acceleration:{x:0,y:0,z:0},
    },
  };
}
/** The shot's presentation with its release where the flight needs it. */
function withShotRelease<T extends Parameters<typeof retimePresentation>[0]>(plan:T,move:AttackSpec):T{
  if(move.delivery!=="ranged_projectile"||shotReleaseMs===null)return plan;
  // Phase 6b: at the shot's own hit time (a drawn bow, a quick draw).
  const pending=session.state.pending;
  const timed=pending?retimePresentation(plan,pending.hits.map(h=>h.impactTick-pending.startedTick)) as T:plan;
  // The follow-through after the release plays out within the shot.
  const release=LAB_CLIPS["archer-bow-shot-release"]!;
  return {...timed,sequence:archeryAttackFor(shotReleaseMs,(release.durationSeconds-(release.strikes[0]??0))*1000,timed.sequence)};
}
/** Phase 6b: an archer skilled enough to loose on the move makes its room
 * and shoots at once (its step carries the shot); true when it did. */
function shootsWhileEscaping(id:"hero"|"enemy",now:number):boolean{
  if(!skinnedActors||legacyMotion||archerySkill(id)<MOVING_SHOT.minSkill)return false;
  const [actor,threat]=id==="hero"?[hero,enemy]:[enemy,hero];
  escape(actor,threat,now);
  combatLog.add(now,"move",id,"makes room as it shoots (archery on the move)");
  return true;
}
/** Phase 6b: from full draw to the arrow leaving (the release clip's lead, ms). */
const RELEASE_LEAD_MS=Math.round((LAB_CLIPS["archer-bow-shot-release"]!.strikes[0]??.25)*1000);
/** A bow shot on the move reads the archer's composure (MOVING_SHOT). */
const archerySkill=composureOf;
/** Seeded stray for hurried shots (repeatable runs). */
/** The stray draws, seeded by the opponent (reseeded each encounter). */
const straySeed=():number=>(opponentSeed*2654435761)>>>0||1;
let strayState=straySeed();
const strayRandom=():number=>{strayState^=strayState<<13;strayState^=strayState>>>17;strayState^=strayState<<5;return (strayState>>>0)/4294967296;};
/**
 * Phase 6b: a shot as this archer can loose it now. On the move by its skill
 * (MOVING_SHOT: it keeps its step at its pace, or plants its feet first),
 * from a drawn bow at once (shotPlan), within the rules' fair bounds, its
 * arrow straying by its haste (the move's own spread and its pace). Call
 * before the bow is loosed. The same for the player and the opponent.
 */
/** How far (deg) a body faces off the point `at`, on the ground. */
function facingOffDeg(actor:AnimatedWarrior,at:THREE.Vector3):number{
  const to=at.clone().sub(actor.root.position);
  if(to.x*to.x+to.z*to.z<1e-6)return 0;
  const d=Math.atan2(to.x,to.z)-actor.root.rotation.y;
  return Math.abs(THREE.MathUtils.radToDeg(Math.atan2(Math.sin(d),Math.cos(d))));
}
/** Within this the aim solve's spine turn takes up the rest (deg). */
const SHOT_FACE_ALLOWANCE_DEG=15;
/** A shot loosed before the body has finished turning to it strays by this
 * much per degree still to turn (m/deg): 40 deg short, 0.4 m. */
const SHOT_FACE_STRAY={metersPerDeg:.01};
/** How far the hero's shot strays from its marker (seen: the marker and the
 * bow move by it as it looses). */
const heroStray=new THREE.Vector3();
function prepareShot(attacker:AnimatedWarrior,defender:AnimatedWarrior,move:AttackSpec,now:number,aimAt?:THREE.Vector3,
  /** C6.6 strike gesture: a draw held and let go, and how much was drawn. */
  letGoShare?:number):
  {geometry:ProjectileAttackGeometry;hitOffsets:number[];beatMs:number;shownMs:number}{
  const id=attacker===hero?"hero":"enemy";
  // A blade near the archer may charge its draw (PURSUIT).
  considerPress(id==="hero"?"enemy":"hero","charges the draw",now,PURSUIT.chargeWithinMeters);
  const kind=movement.activity(attacker.root);
  const speed=movement.paceOf(attacker.root);
  const walking=kind==="step"||kind==="retreat"||kind==="approach";
  const moving=movingShot(archerySkill(id),walking?speed:0);
  const destination=movement.destination(attacker.root);
  if(moving.onTheMove&&destination){
    const left=destination.distanceTo(attacker.root.position);
    if(left>.05&&speed>moving.paceMps)movement.stepTo(attacker.root,destination,now,Math.max(120,left/moving.paceMps*1000));
  }else if(walking)movement.halt(attacker.root,now);
  const target=aimAt?.clone()??(defender===hero?heroHitVolumes:enemyHitVolumes).worldCenter("torso",new THREE.Vector3());
  const authoredRelease=archeryAttackAt(move.impactOffsetTicks).cues.find(c=>c.type==="bow_release")!.atMs;
  const rate=drawRate(id,now);
  // (Snapped off undrawn, a tired, hurt or unskilled archer's shot is weaker and strays.)
  const snapped=letGoShare===undefined&&!drawsFirst(move)&&bowReady[id].state(now)!=="drawn"?Math.min(1,drawPace(id,now)):undefined;
  const flight=drawnFlight(rate,letGoShare??snapped);
  const pace=drawPace(id,now),readyIn=bowReady[id].readyInMs(now,pace);
  // Owner (16 Dec): the body turns to what it shoots first (at its rate);
  // the aim solve only fine-tunes the spine.
  const faceDeg=facingOffDeg(attacker,target);
  const faceLimits=movement.limitsOf(attacker.root);
  const faceInMs=turnTimeMs(THREE.MathUtils.degToRad(Math.max(0,faceDeg-SHOT_FACE_ALLOWANCE_DEG)),faceLimits.turnRadPerSecond,faceLimits.turnAccelRadPerSecond2);
  const plan=shotPlan({authoredImpactMs:move.impactOffsetTicks,authoredReleaseMs:authoredRelease,readyInMs:readyIn,
    releaseLeadMs:RELEASE_LEAD_MS,distanceMeters:drawOrigin(attacker,target).distanceTo(target),letGo:letGoShare!==undefined,nockInMs:bowReady[id].nockInMs(now),faceInMs},flight);
  if(faceDeg>SHOT_FACE_ALLOWANCE_DEG)combatLog.add(now,"attack",id,`turns ${faceDeg.toFixed(0)} deg to face its target before it looses (${Math.round(faceInMs)} ms at its body's rate)`);
  // The draw is the warning: an arrow already drawn leaves as it is let go
  // (owner, 25 Dec: it waited up to half a second after the release).
  const shownMs=Math.floor(bowReady[id].shownMs(now));
  const impact=fairHitOffsets(session.state,{defenderId:defender===hero?"hero":"enemy",moveId:move.id,shownTicks:shownMs},session.catalog,[plan.impactMs])[0]!;
  // The fair window is the rule: when it closes before the body has turned
  // (a 143 deg turn out of a roll), the arrow leaves at the window's latest
  // and the turn still left strays it (SHOT_FACE_STRAY), same for both sides.
  const latestRelease=impact-ARROW_FLIGHT_CONFIG.minFlightMs;
  const unturnedDeg=plan.releaseMs>latestRelease&&faceInMs>0?
    Math.max(0,faceDeg-SHOT_FACE_ALLOWANCE_DEG)*Math.min(1,(plan.releaseMs-latestRelease)/faceInMs):0;
  if(unturnedDeg>0)combatLog.add(now,"attack",id,`looses before it has turned: ${unturnedDeg.toFixed(0)} deg still to turn when its window closes (strays ${(unturnedDeg*SHOT_FACE_STRAY.metersPerDeg).toFixed(2)} m)`);
  // A hurried shot strays: a point within the spread, across the line.
  // Composure under threat: a blade closing on the archer presses its shot
  // (where the blade will be at the release); a shortfall strays it.
  const defenderId=defender===hero?"hero":"enemy";
  const threatReach=exposedReach(session.state,session.catalog,defenderId)?.max;
  const closing=movement.activity(defender.root)==="approach"?movement.paceOf(defender.root):0;
  const atRelease=movement.separation(attacker.root,defender.root)-closing*plan.releaseMs/1000;
  const pressure=bladePressure(attacker,defender,atRelease);
  // Owner (16 Dec): a shot that needs range and a steady stance (the
  // recovery shot) strays more under pressure and on the move.
  const steadiness=move.steadiness??1;
  const pressed=composureShortfall(archerySkill(id),pressure)*COMPOSURE_UNDER_THREAT.strayMeters*steadiness;
  const hurtStray=woundStray(conditionOf(id));
  const spread=(move.targeting?.spreadMeters??0)+moving.spreadMeters*steadiness+underDrawSpread(letGoShare??snapped??1)+pressed+hurtStray+unturnedDeg*SHOT_FACE_STRAY.metersPerDeg;
  const aimed=target.clone();
  if(spread>0){
    const line=target.clone().sub(attacker.root.position).setY(0).normalize();
    const across=new THREE.Vector3(-line.z,0,line.x);
    const r=spread*Math.sqrt(strayRandom()),a=strayRandom()*Math.PI*2;
    target.addScaledVector(across,r*Math.cos(a)).setY(target.y+r*Math.sin(a));
  }
  if(id==="hero")heroStray.copy(target).sub(aimed);
  const geometry=projectileGeometry(attacker,defender,Math.floor(now),target,impact,Math.min(plan.releaseMs,latestRelease),flight);
  combatLog.add(now,"attack",id,`shot: bow ${bowReady[id].state(now)} (drawn in ${Math.round(readyIn)} ms, nominal ${flight.speedMetersPerSecond.toFixed(1)} m/s), release +${Math.round(shotReleaseMs??0)} ms, `+
    `hits +${impact} ms (authored +${move.impactOffsetTicks}); ${moving.onTheMove?`on the move at ${moving.paceMps.toFixed(1)} m/s`:walking&&speed>.05?"plants its feet":kind?`from its ${kind}`:"standing"}`+
    (pressure>0?`; a blade within ${atRelease.toFixed(1)} m (reach ${threatReach!.toFixed(1)}): pressure ${pressure.toFixed(2)}, composure ${archerySkill(id).toFixed(2)}`+
      (pressed>0?`, hurried +${pressed.toFixed(2)} m`:", holds its nerve"):"")+
    (spread>0?`; strays up to ${spread.toFixed(2)} m`+(hurtStray>0?` (wounds ${hurtStray.toFixed(2)})`:""):"")+(steadiness!==1&&(pressed>0||moving.spreadMeters>0)?` (needs a steady stance: x${steadiness} under pressure or on the move)`:""));
  // The shot's beat is its release: the one tell a player learns to time.
  return {geometry,hitOffsets:[impact],beatMs:Math.round(shotReleaseMs??plan.releaseMs),shownMs};
}

function releaseScheduledInterception(now:number):void {
  const pending=pendingInterceptRelease;
  if(!pending||now<pending.plan.releaseTick)return;
  pendingInterceptRelease=null;
  projectiles.launchTrajectory(pending.id,pending.plan.flight,now);
  sound.play("release");
}

function startPlayerAttack(now = labNow(), escaped = false,
  /** Phase 6b: an opening taken with this attack (out of turn). */
  openingMove?: string,
  /** C6.6 strike gesture: a shot drawn while held and let go now. */
  letGo?: {readonly moveId: string; readonly beatTick: number; readonly inputTick: number; readonly drawnShare: number}, directMove?:string): void {
  // C6.6 Phase 5: in an opening, the strike is the counter.
  // (A manual one out of reach was offered by directAttack: it swings anyway.)
  if (!letGo && !openingMove && !directMove && heroCounterOpen(now)) { takeCounterWindow("hero", now); return; }
  // Phase 3b: an intent chosen while the hero still recovers from its last
  // action waits for it (queued) when that is soon enough for the intent,
  // rather than being refused.
  const queueable = escaped || letGo || directMove ? null : queueableIntent(now);
  if (queueable) {
    const r = resolveMeleeIntent(queueable.intent, {separationMeters: movement.separation(hero.root, enemy.root),
      bearingDegrees: 0, recoveringMs: queueable.leftMs, committed: false, candidates: []});
    combatLog.add(now, "input", "hero", `intent ${queueable.intent.kind} during recovery: ${r.stages.join("; ")}`);
    if (r.status === "queued") {
      intentStats.queued++;
      // Re-evaluate at the transition. A new hit may have closed it.
      const until = now + r.afterMs + INTENT_TUNING.bufferMs;
      const run = (t: number): void => {
        if (t > until) { notice("FOLLOW-UP EXPIRED", true); return; }
        if (!isPlayerDecision()) { plans.hero = {at: t + 16, run}; return; }
        startPlayerAttack(t);
      };
      plans.hero = {at: now + r.afterMs + 1, run};
      lastMessage = (MOVE_NAMES[queueable.moveId] ?? queueable.moveId) + " queued.";
      updateHud();
      return;
    }
  }
  if (!escaped && !isPlayerDecision(!!letGo)) {
    // Every refused input says why (the review reads it).
    runtimeGuard.record(now, "input-refused", "attack: " + [
      runtimeFault ? "fault" : "", presentation !== "choice" ? "phase " + presentation : "",
      plans.hero ? "scheduled" : "", recovering(hero) ? "recovering" : "",
      session.state.phase !== "decision" ? "core " + session.state.phase : "",
      !session.continuous && session.state.activeActorId !== "hero" ? "not hero's turn" : ""].filter(Boolean).join(", "));
    return;
  }
  // The deck's choice as of now: on a slow frame the click can come before
  // the HUD refreshed after the last action (CI: Rapid Slash, first action
  // only, still selected after a bow shot; the attack then threw).
  if (!escaped) updateMovePicker();
  const moveId = openingMove ?? letGo?.moveId ?? directMove ?? commandDeck.selectedMoveId;
  if (!openingMove && !session.legalAttacks("enemy", strikeSeparation()).includes(moveId)) {
    runtimeGuard.record(now, "input-refused", "attack: " + moveId + " not legal now");
    notice("MOVE UNAVAILABLE · CHOOSE ANOTHER", true);
    return;
  }
  if (!escaped && needsEscape("hero", session.catalog.attacks[moveId]?.delivery === "ranged_projectile") &&
      !shootsWhileEscaping("hero", now)) {
    // Too close to shoot: make room first, then loose (the aim is taken
    // after the escape). Phase 6b: a skilled archer looses as it goes.
    const at = now + escape(hero, enemy, now);
    plans.hero = {at, run: t => startPlayerAttack(t, true, undefined, letGo)};
    lastMessage = "Making room to shoot.";
    updateHud();
    return;
  }
  if (!escaped) {
    const run = manual?0:closingRun(hero, enemy, moveId, now);
    if (run < 0) {
      // Still busy (a dodge): the run, and the attack, wait for it.
      plans.hero = {at: now + 100, run: t => startPlayerAttack(t,false,undefined,letGo)};
      return;
    }
    if (run > 0) {
      // Owner (16 Dec): looks again on arrival (the target may have moved);
      // a target that keeps away for CLOSE_WAIT_MAX_MS is let go.
      if (heroChaseSince === null) heroChaseSince = now;
      const lost = outrunBy(hero, enemy, moveId, CLOSE_WAIT_MAX_MS - (now - heroChaseSince));
      if (now - heroChaseSince >= CLOSE_WAIT_MAX_MS || lost) {
        heroChaseSince = null;
        combatLog.add(now, "move", "hero", `gives up ${moveId}: ${lost ?? "the target kept out of its reach"} (sep ${movement.separation(hero.root, enemy.root).toFixed(2)} m)`);
        notice("OUT OF REACH", true);
        updateHud();
        return;
      }
      plans.hero = {at: now + run, run: t => startPlayerAttack(t)};
      lastMessage = "Closing in.";
      updateHud();
      return;
    }
  }
  if (!openingMove && !fighterAvailable("hero")) {
    runtimeGuard.record(now, "input-refused", "attack: an exchange is already live");
    heroChaseSince = null;
    return;
  }
  if (!fighterEvent(hero, "attack", now)) return;
  if (!openingMove) parkStrike();
  heroChaseSince = null;
  combatLog.add(now, "input", "hero", (openingMove ? "counter" : commandDeck.goal) + " -> " + moveId);
  runtimeGuard.record(now,"player-input","attack "+moveId);
  const move = session.catalog.attacks[moveId];
  if (!move) return;
  freeSwingTick = null;
  const charge = openingMove ? null : chargeNow(hero, enemy, move, now);
  const freeSwing = manual && !openingMove && move.delivery === "melee_contact" && (charge ? !charge.reaches : closingGap(hero, enemy, move).over > 0);
  let heroPerf: MeleePerformance | null = null;
  try {
    // A manual aim ray is selected in screen space, never snapped to a
    // preselected region. The core still resolves actual contact at impact.
    const manualAim = move.targeting?.mode === "free_aim";
    const aimPoint = aimCursor.value;
    const candidate = manualAim
      ? enemyHitVolumes.snapshotCameraAim(camera, aimPoint.x, aimPoint.y,
          hero.socketWorld(heroSocket), move.reachMeters)
      : move.delivery === "ranged_projectile"
        ? enemyHitVolumes.snapshot(hero.socketWorld(heroSocket),
            "torso", move.reachMeters)
        : null;
    shotReleaseMs = null;
    heroPerf = move.delivery==="melee_contact" && skinnedActors ?
      performMelee(hero, enemy, move, presentationForAttack(move).motion, now, freeSwing, charge?.plan) : null;
    const shot = move.delivery === "ranged_projectile" ? prepareShot(hero, enemy, move, now, candidate?.toward, letGo?.drawnShare) : null;
    if (shot) looseBow("hero", now);
    if (openingMove) session.openingAttack("hero", movement.separation(hero.root, enemy.root), now,
      manualAim ? candidate?.regionId ?? null : null, shot?.geometry, heroPerf?.wantedMs ?? shot?.hitOffsets, shot?.beatMs,undefined,heroPerf?.effort?.recovery,shot?.shownMs);
    else session.attack("hero", "enemy", moveId,
      strikeSeparation(), now,
      manualAim ? candidate?.regionId ?? null : null,
      shot?.geometry, heroPerf?.wantedMs ?? shot?.hitOffsets,
      letGo ? letGo.beatTick - Math.floor(now) : shot?.beatMs, letGo?.inputTick,heroPerf?.effort?.recovery,shot?.shownMs);
    if (freeSwing) {
      freeSwingTick = session.strike("hero")?.startedTick ?? null;
      combatLog.add(now, "attack", "hero", `swings with the target out of reach (${movement.separation(hero.root, enemy.root).toFixed(2)} m): no run, no homing`);
    }
    if(shot&&letGo&&letGo.drawnShare>=1)chargedShotTick=session.strike("hero")?.startedTick;
    arrowTargetAtShot = move.delivery === "ranged_projectile" ? enemy.root.position.clone() : null;
    shotSnapshot = candidate;
    impactWorldPoint = null;
    pendingSpatialImpact = null;
  } catch (error) {
    if (background) { restoreStrike(background); background = null; }
    runtimeGuard.record(now, "attack-error", error instanceof Error ? error.message : String(error));
    notice(error instanceof Error ? error.message : "Attack unavailable", true);
    updateHud();
    return;
  }
  // Phase 5: the opponent decides once it has seen the strike (applyEnemyDefense).
  plannedEnemyDefense = null;
  enemyIntent = "WATCHING ATTACK";
  const presentationPlan = performedPlan(withShotRelease(presentationForAttack(move), move), move, heroPerf, now, "hero");
  logPending(now,presentationPlan.sequence.durationMs);
  if (presentationPlan.feel) director.anticipate(presentationPlan.feel.cameraFocus);
  setPhase("attack", "attack", now);
  choreography.start(presentationPlan.sequence, now);
  if (move.delivery === "melee_contact") {
    closeIn(hero, enemy, move.reachMeters, presentationPlan, now, move, heroPerf);
  }
  hero.play(presentationPlan.motion,motionTiming(presentationPlan.sequence,heroPerf?.effort));
  if (!session.strike("enemy")) enemy.play("idle");
  if (!background) projectiles.clearActive();
  incomingProjectileId = null;
  interceptorProjectileId = null;
  followthroughAim = null;
  pendingInterceptRelease=null;
  sound.play(presentationPlan.feel?.windupSound ?? "draw");
  lastMessage = (MOVE_NAMES[moveId] ?? moveId) + (openingMove ? " into the opening." : " committed. " +
    session.cost("hero", moveId) + " Energy spent.");
  updateHud();
}

/** Phase 3b: the aim the resolver chose for the coming blow (rad, + to
 * the attacker's left of its target), applied while it turns freely. */
let strikeAim:{attacker:"hero"|"enemy";rad:number}|null=null;
const intentStats={resolved:0,lineFits:0,aimed:0,queued:0,rejected:{} as Record<string,number>,
  lines:{} as Record<string,number>};
/**
 * C6.6: a move is performed by a swing of its own weight: its clip's first
 * swing lands between these shares of the move's authored first hit. A
 * rapid slash is a quick swing (not a slow one hurried), a heavy blow a
 * long wind-up (not a quick swing). Tunable.
 */
const TIMELY_SWING={minShare:.4,maxShare:1.1};
function swingRange(move:AttackSpec):[number,number,number]{
  const first=move.hits?.[0]?.offsetTicks??move.impactOffsetTicks;
  return [first*TIMELY_SWING.minShare,first*TIMELY_SWING.maxShare,moveHits(move)];
}
/** The move's hit count: a clip with more swings than that is cut off
 * mid-swing when the move ends (a rapid slash played a flurry's two-swing
 * clip, 12 Dec). */
const moveHits=(move:AttackSpec)=>move.hits?.length??1;
const swingsOf=(clipId:string)=>LAB_CLIPS[clipId]?.strikes.length??1;
/** The candidates whose swing fits the move (no more swings than its
 * hits, the first landing in its time); none that fit, the closest. */
function timelyCandidates<T extends {id:string;strikeMs?:number;reachMeters:number|null;line?:string|null}>(all:readonly T[],move:AttackSpec,minReach:number,bluntSlash:boolean):readonly T[]{
  // Owner (16 Dec): a clip with a swing for every hit first (a three-blow
  // combo by a three-blow clip, not a two-swing one with a blow missing).
  const exact=all.filter(c=>swingsOf(c.id)===moveHits(move));
  const whole=exact.length?exact:all.filter(c=>swingsOf(c.id)<=moveHits(move));
  const [lo,hi]=swingRange(move);
  return reachableSwings(whole.length?whole:all,minReach,MELEE_TIMING_FROM_CLIP?[lo,hi]:null,bluntSlash);
}
/** The clip each fighter swung last (resolveIntent: not twice running). */
const lastSwing:{hero:string|null;enemy:string|null}={hero:null,enemy:null};
function resolveIntent(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec|undefined,motion:Motion,
  body:readonly {center:[number,number,number];radius:number}[],now:number):string|undefined{
  strikeAim=null;
  const body3=skinned(attacker);
  if(!move?.intent||!body3)return undefined;
  const intent=meleeIntent(styleOf(attacker),move.intent);
  if(!intent)return undefined;
  const to=target.root.position.clone().sub(attacker.root.position).setY(0);
  const who=attacker===hero?"hero":"enemy";
  // Owner (15 Dec): never the same swing twice running while another fits;
  // a follow-up out of a swing links on from where that swing left the
  // weapon (the start nearest the blade now, any line the intent accepts).
  const weapon=weaponSide(who).weapon;
  const bluntSlash=intent.kind==="slash"&&isBlunt(weapon);
  const timely=timelyCandidates(body3.intentCandidates(motion,body,intent.kind),move,
    intent.rangeMeters.min*INTENT_CONFIG.minReachShare,bluntSlash);
  const links=new Map(timely.map(c=>[c.id,body3.linkMeters(c.id)] as const));
  // Two weapons: the hand that did not strike last goes first.
  const last=lastSwing[who],again=(id:string)=>last&&body3.dualWields?Number(strikesLeft(id)===strikesLeft(last)):0;
  const following=[...links.values()].some(v=>v!==null);
  const candidates=[...timely].sort((a,b)=>again(a.id)-again(b.id)||(following?(links.get(a.id)??1e3)-(links.get(b.id)??1e3):0));
  const r=resolveMeleeIntent(intent,{
    separationMeters:movement.separation(attacker.root,target.root),
    bearingDegrees:THREE.MathUtils.radToDeg(angleBetween(attacker.root.rotation.y,Math.atan2(to.x,to.z))),
    recoveringMs:0,committed:false,candidates,avoidId:lastSwing[who]??undefined,anyFittingLine:following});
  let linkNote="";
  // A follow-up lists what it could link on with (why it picked its swing).
  if(following)linkNote+=`; follow-up candidates ${candidates.map(c=>`${c.id}(${c.line??"?"}, reach ${c.reachMeters?.toFixed(2)??"-"}, link ${links.get(c.id)?.toFixed(2)??"-"})`).join(", ")}`;
  if(r.status==="execute"){
    const link=links.get(r.candidateId);
    if(link!==null&&link!==undefined)linkNote+=`; links on from ${lastSwing[who]??"its swing"}: the weapon starts ${link.toFixed(2)} m from where it is`;
    lastSwing[who]=r.candidateId;
  }
  combatLog.add(now,"attack",who,`intent ${intent.kind} (${styleOf(attacker)}): ${r.stages.join("; ")}${linkNote}`);
  if(r.status!=="execute"){intentStats.rejected[r.status==="rejected"?r.reason:"queued"]=(intentStats.rejected[r.status==="rejected"?r.reason:"queued"]??0)+1;
    // A kick never plays another intent's clip: its own kick runs in (the
    // geometry then decides whether the foot lands).
    // It runs in aimed like any execution (a kick without its aim landed
    // its foot 0.44 m beside the body), the farthest-reaching kick first.
    if(intent.kind==="kick"){
      const kick=body3.intentCandidates(motion,body,"kick").sort((a,b)=>(b.reachMeters??-1)-(a.reachMeters??-1))[0];
      if(kick&&(kick.aimDegrees??0)!==0){intentStats.aimed++;strikeAim={attacker:who,rad:THREE.MathUtils.degToRad(kick.aimDegrees??0)};}
      return kick?.id;
    }
    return undefined;}
  intentStats.resolved++;
  if(r.lineFits)intentStats.lineFits++;
  const key=intent.kind+":"+(r.line??"none");
  intentStats.lines[key]=(intentStats.lines[key]??0)+1;
  if(Math.abs(r.aimDegrees)>0){intentStats.aimed++;strikeAim={attacker:who,rad:THREE.MathUtils.degToRad(r.aimDegrees)};}
  return r.candidateId;
}
/**
 * R3: a melee attacker closes to its contact distance. A skinned body splits
 * it between a run (done before the swing starts) and the clip's own lunge
 * or leap, warped so the strike lands at contact; otherwise (the proxy, the
 * pre-R3 review) the old timed approach.
 */
/** Phase 3: the target's body to plan a blow against, in its frame: the
 * core only (torso, head, legs). Arms move between planning and the blow (a
 * raised shield arm planned a greatsword 0.4 m too far out). */
function targetBody(target:AnimatedWarrior):{center:[number,number,number];radius:number}[]{
  const targetVolumes=target===hero?heroHitVolumes:enemyHitVolumes;
  const exposed=new Set(targetVolumes.visibleRegionIds.filter(id=>!/arm|hand/.test(id)));
  target.root.updateWorldMatrix(true,false);
  return targetVolumes.describe().filter(d=>exposed.has(d.regionId)).map(d=>({
    center:target.root.worldToLocal(new THREE.Vector3(...d.center)).toArray() as [number,number,number],radius:d.radius}));
}
/** C6.6: a melee attack's performance, chosen before it is committed: the
 * clip and effort set its swing times after the remaining run. Both
 * fighters use the same fairHitOffsets bounds and committed markers. */
interface MeleePerformance{readonly clipId?:string;readonly body:{center:[number,number,number];radius:number}[];
  readonly wantedMs?:number[];readonly runMs?:number;readonly effort?:SwingEffort;
  /** The charge it goes in by (CHARGE). */
  readonly charge?:ChargePlan}
/** Owner (24 Dec): a manual melee attack is never refused for distance.
 * Out of what its windup closes it swings where the body goes: its own
 * lunge, no run to the target, no turn after it. When that strike began. */
let freeSwingTick:number|null=null;
const swingsFree=(attackerId:string,startedTick:number|undefined)=>
  freeSwingTick!==null&&attackerId==="hero"&&startedTick===freeSwingTick;
/** The distance a hero melee strike is planned over: a free swing lunges
 * this far past its own reach. */
const FREE_SWING={lungeMeters:.7,ignoredBeyondMeters:.9};
/** The hero's distance to its target for the rules' engagement check: a
 * blade may be swung from anywhere (only its contact decides a hit). */
function strikeSeparation():number{
  const gap=movement.separation(hero.root,enemy.root);
  if(!manual||bowEquipped("hero"))return gap;
  const {attacks,equipment}=session.catalog;
  return Math.min(gap,...equipment[session.state.actors.hero!.equippedId]!.attackMoveIds
    .filter(id=>attacks[id]?.delivery==="melee_contact").map(id=>attacks[id]!.engageRangeMeters));
}
/** Where a strike of `reach` is planned from: the target, or (a free
 * swing) one lunge away. */
const plannedSeparation=(attacker:AnimatedWarrior,target:AnimatedWarrior,reach:number,free:boolean,charge?:ChargePlan)=>
  free?charge?charge.stopMeters+charge.travelMeters:meleeStop(attacker,reach)+FREE_SWING.lungeMeters:movement.separation(attacker.root,target.root);
function performMelee(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec,motion:Motion,now:number,free=false,charge?:ChargePlan):MeleePerformance{
  const body=targetBody(target);
  // Phase 3b: the intent resolved from the live situation picks the
  // execution (the clip whose line fits) and its aim.
  const clipId=charge?.id??resolveIntent(attacker,target,move,motion,body,now);
  if(charge){
    const id=attacker===hero?"hero":"enemy";
    strikeAim=null;lastSwing[id]=charge.id;stamina.effort(id,"charge",CHARGE.points,now);
    combatLog.add(now,"attack",id,`charges (${charge.id}): ${charge.travelMeters.toFixed(2)} m to the blow, from ${movement.speedOf(attacker.root,now).toFixed(1)} m/s at ${movement.separation(attacker.root,target.root).toFixed(2)} m`);
  }
  // A feint keeps its authored timing: its break-off and real strike are
  // spaced to catch a defender who answered the first (Phase 5).
  const schedule=MELEE_TIMING_FROM_CLIP&&move.pattern?.kind!=="feint"?skinned(attacker)?.strikeSchedule(motion,
    plannedSeparation(attacker,target,move.reachMeters,free,charge),move.reachMeters,body,clipId,swingRange(move))??null:null;
  if(!MELEE_TIMING_FROM_CLIP||legacyMotion)return {clipId,body,charge};
  const effort=planEffort(attacker===hero?"hero":"enemy",swingIntent(move,motion),now);
  if(!schedule)return {clipId,body,effort,charge};
  const authored=move.hits?.map(h=>h.offsetTicks)??[move.impactOffsetTicks];
  // Supply missing intervals from the move before scaling the whole chain.
  const wantedMs=authored.map((_,i)=>schedule.hitsMs[i]??0);
  for(let i=schedule.hitsMs.length;i<authored.length;i++)wantedMs[i]=wantedMs[i-1]!+authored[i]!-authored[i-1]!;
  return {clipId:schedule.clipId,body,effort,charge,wantedMs:swingTimes(wantedMs,schedule.runMs,effort.rate),runMs:schedule.runMs};
}
/** Tunable: melee hits land when the performing clip's swings land (false:
 * every attack keeps its authored timing, the clip waiting for it). */
const MELEE_TIMING_FROM_CLIP=labQuery.get("melee-timing")!=="authored";
/** The pending attack's hit times (ms after its start), and the log line
 * comparing them with the authored ones. */
function performedPlan<T extends Parameters<typeof retimePresentation>[0]>(plan:T,move:AttackSpec,perf:MeleePerformance|null,now:number,who:"hero"|"enemy"):T{
  const pending=session.state.pending;
  for(const key of expectedClips.keys())if(key.startsWith(who+"/"))expectedClips.delete(key);
  if(!perf?.effort||!pending)return plan;
  commitEffort(who,perf.effort,now);
  const hits=pending.hits.map(h=>h.impactTick-pending.startedTick);
  const authored=move.hits?.map(h=>h.offsetTicks)??[move.impactOffsetTicks];
  if(perf.wantedMs)combatLog.add(now,"attack",who,`timing: hits at +${hits.join("/")} ms as ${perf.clipId} swings `+
    `(clip wants +${perf.wantedMs.join("/")}, run ${perf.runMs} ms; authored +${authored.join("/")})`);
  return retimePresentation(plan,hits,perf.effort.recovery) as T;
}
function closeIn(attacker:AnimatedWarrior,target:AnimatedWarrior,reach:number,
  plan:{readonly motion:Motion;readonly approachDurationMs:number;
    readonly sequence:{readonly durationMs:number;readonly cues:readonly CombatCueLike[]}},now:number,
  move?:AttackSpec,perf?:MeleePerformance|null):void{
  const body=perf?.body??targetBody(target);
  const clipId=perf?perf.clipId:resolveIntent(attacker,target,move,plan.motion,body,now);
  const free=attacker===hero&&swingsFree("hero",session.strike("hero")?.startedTick);
  // Phase 4: a run that just ended at speed is carried into this attack.
  const runUp=runUps.get(attacker);runUps.delete(attacker);
  // Owner (16 Dec): else the pace its body has now (a run cut short, a
  // closing step): the blow starts on the move, not from a standstill.
  const moving=movement.speedOf(attacker.root,now);
  const carried=runUp&&Math.abs(now-runUp.at)<=200?runUp.speed:moving>.8?moving:0;
  carriedSpeed.set(attacker,carried);
  const glide=perf?.charge?Math.max(0,carried-perf.charge.openMps):0,glideMeters=glide*CHARGE.glideMs/2000;
  const warp=skinned(attacker)?.planStrike(plan.motion,motionTiming(plan.sequence,perf?.effort),
    plannedSeparation(attacker,target,reach,free,perf?.charge)-glideMeters,reach,plan.approachDurationMs,body,clipId)??null;
  lastStrikePlan=warp?{...warp,gap:warp.gapMeters,stop:warp.stopMeters}:null;
  combatLog.add(now,"attack",attacker===hero?"hero":"enemy",warp?`close-in: stop ${warp.stopMeters.toFixed(2)} m `+
    `(weapon reach ${warp.measuredReach?.toFixed(2)??"est."}), run ${warp.approachMeters.toFixed(2)} m in ${Math.round(warp.approachMs)} ms, `+
    `lunge ${warp.strikeTravelMeters.toFixed(2)} m, swing starts +${Math.round(warp.clipStartMs)} ms`+
    // Standing still before the swing (the run done, the blow not begun).
    `, waits ${Math.max(0,Math.round(warp.clipStartMs-(warp.approachMeters>.05?warp.approachMs:0)))} ms`:"close-in: timed approach");
  const tilt=strikeHeightPitch(attacker,target);
  if(tilt!==0)combatLog.add(now,"attack",attacker===hero?"hero":"enemy",
    `height fit: tilts ${THREE.MathUtils.radToDeg(tilt).toFixed(0)} deg ${tilt>0?"up":"down"} toward the target's torso`);
  if(perf?.charge){
    // (The clip has the strides: the run's whole speed on top of them
    // carried it into the target before its blow.)
    movement.handOver(attacker.root,glide,now);
    if(glideMeters>.05)movement.approach(attacker.root,target.root,
      movement.separation(attacker.root,target.root)-glideMeters,now,CHARGE.glideMs,{start:glide,end:0});
    return;
  }
  // Its own momentum runs out under it as it swings.
  if(free)return;
  if(!warp){
    movement.approach(attacker.root,target.root,meleeStop(attacker,reach),now,plan.approachDurationMs);
    return;
  }
  if(carried>0&&warp.approachMeters>.05){
    // Slows from the run's speed over the windup (a linear slowing covers
    // speed * time / 2), the upper body already in the attack.
    // Never so short that the slowing run must cruise past the attacking
    // limit (6c: a target that hopped back leaves a long gap).
    const ms=carriedRunMs(warp.approachMeters,carried,
      Math.max(warp.approachMs,Math.min(RUN_UP_CONFIG.slowMs*1.5,2*warp.approachMeters/carried*1000)),
      LAB_MAX_CLOSE_SPEED*RUN_UP_CONFIG.peakShare);
    movement.approach(attacker.root,target.root,warp.stopMeters+warp.strikeTravelMeters,now,ms,{start:carried,end:0});
    combatLog.add(now,"attack",attacker===hero?"hero":"enemy",
      `run-up: ${carried.toFixed(1)} m/s carried into the attack, slowing over ${warp.approachMeters.toFixed(2)} m in ${Math.round(ms)} ms`);
    return;
  }
  if(warp.approachMeters>.05){
    movement.approach(attacker.root,target.root,warp.stopMeters+warp.strikeTravelMeters,now,warp.approachMs);
    return;
  }
  // Too close for this blow (it would pass beyond the target): a step back
  // to its distance during the windup, at a back-pedal.
  const sep=movement.separation(attacker.root,target.root),want=warp.stopMeters+warp.strikeTravelMeters;
  if(sep<want-MELEE_CONTACT_CONFIG.tooCloseMeters*.5){
    const away=attacker.root.position.clone().sub(target.root.position).setY(0).normalize();
    const to=target.root.position.clone().addScaledVector(away,want).setY(attacker.root.position.y);
    const ms=Math.max(200,(want-sep)/DODGE_SPACING_SPEED.melee*1000);
    movement.stepTo(attacker.root,to,now,ms);
    combatLog.add(now,"move",attacker===hero?"hero":"enemy",`steps back ${(want-sep).toFixed(2)} m to strike (${sep.toFixed(2)} m is too close) in ${Math.round(ms)} ms`);
  }
}
/**
 * R3.1: a melee attack from farther than its own windup can close at a
 * believable run (a rapid slash has 0.7 s to its strike) starts with a
 * closing run, as in Expedition 33; the attack, its tells and its reaction
 * windows begin on arrival, so they are the same at any distance. Returns
 * the run's length (ms), 0 when none is needed.
 */
/** Owner (16 Dec): where the target will be, for a blow planned now: a
 * target moving away (backing off, keeping its range) is as far as where
 * its move ends. */
function predictedSeparation(attacker:AnimatedWarrior,target:AnimatedWarrior,landsMs:number):number{
  const now=movement.separation(attacker.root,target.root);
  const to=movement.destination(target.root);
  // A body moved by hand has no end to its move: how far it backs off by
  // the blow, at the speed it has.
  return to?Math.max(now,to.clone().setY(0).distanceTo(attacker.root.position.clone().setY(0))):now+recedingMps(attacker,target)*Math.min(1,landsMs/1000);
}
/** How fast the target gets away from it (m/s; 0: it does not). */
function recedingMps(attacker:AnimatedWarrior,target:AnimatedWarrior):number{
  const away=target.root.position.clone().sub(attacker.root.position).setY(0).normalize();
  return Math.max(0,movement.velocityOf(target.root).dot(away));
}
/** How much farther than its windup can close a melee attack starts (m;
 * <= 0: the blow lands from here), and what it closes. */
function closingGap(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec):{over:number;gap:number;within:number;stop:number}{
  const stop=meleeStop(attacker,move.reachMeters);
  const impact=strikeLandsInMs(attacker,target,move,stop);
  const gap=predictedSeparation(attacker,target,impact)-stop;
  const within=closableInWindup(impact,attacker);
  return {over:gap-(within+CLOSING_SLACK_METERS),gap,within,stop};
}
/** Owner (16 Dec): when its blow lands after it starts (ms): the clip that
 * performs it swings at its own speed (performMelee), never later than
 * authored. Measured from the authored time alone, a quick slash (+751 ms
 * by its clip, +1450 authored) was judged to close 3 m in its windup and
 * swung from 2.1 m at an archer backing away.
 * The swing a move is expected to play stays the same until this fighter
 * next attacks: asking again never picks another one. */
const expectedClips=new Map<string,string>();
function strikeLandsInMs(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec,fromMeters:number):number{
  const presentation=presentationForAttack(move);
  const authored=presentation.sequence.cues.find(c=>
    c.type==="melee_impact"||c.type==="enemy_impact")?.atMs??move.impactOffsetTicks;
  if(!MELEE_TIMING_FROM_CLIP||move.pattern?.kind==="feint")return authored;
  const id=attacker===hero?"hero":"enemy",key=`${id}/${session.state.actors[id]!.equippedId}/${move.id}`;
  const schedule=skinned(attacker)?.strikeSchedule(presentation.motion,fromMeters,move.reachMeters,targetBody(target),expectedClips.get(key),swingRange(move));
  const first=schedule?.hitsMs[0];
  if(first===undefined)return authored;
  expectedClips.set(key,schedule!.clipId);
  const effort=planEffort(id,swingIntent(move,presentation.motion),labNow());
  return Math.min(authored,Math.max(0,first-schedule!.runMs)/effort.rate);
}
/** A gap this much past what the windup closes is still swung at (m). */
const CLOSING_SLACK_METERS=.3;
/** The farthest a melee blow lands from when its body starts it at rest
 * (the end of a run, m), less a margin; null for a move that is not melee
 * or a body not ready. closingGap allows CLOSING_SLACK_METERS past this. */
const blowLandsFrom=(attacker:AnimatedWarrior,moveId:string)=>standingStrike(attacker,moveId)?.reachM??null;
function standingStrike(attacker:AnimatedWarrior,moveId:string):{landsMs:number;reachM:number}|null{
  const move=session.catalog.attacks[moveId];
  if(!skinnedActors||legacyMotion||!skinned(attacker)?.skinnedReady||move?.delivery!=="melee_contact")return null;
  const target=attacker===hero?enemy:hero,stop=meleeStop(attacker,move.reachMeters);
  const landsMs=Math.round(strikeLandsInMs(attacker,target,move,stop));
  return {landsMs,reachM:stop+closableInWindup(landsMs,attacker,0)-BLOW_STOP_MARGIN_METERS};
}
/** How far inside the blow's reach a run stops (m): the target may step. */
const BLOW_STOP_MARGIN_METERS=.15;
const CHASE_LOOK_MS=50,CHASE_LEAD_SECONDS=.5;
function closingRun(attacker:AnimatedWarrior,target:AnimatedWarrior,moveId:string,now:number):number{
  if(!skinnedActors||legacyMotion||!skinned(attacker)?.skinnedReady)return 0;
  const move=session.catalog.attacks[moveId];
  if(!move||move.delivery!=="melee_contact")return 0;
  const {over,gap,within,stop}=closingGap(attacker,target,move);
  if(over<=0)return 0;
  const charge=chargePlanned(attacker,target,move,gap+stop,now);
  if(charge&&movement.speedOf(attacker.root,now)>=CHARGE.mps&&chargeFits(charge,gap+stop))return 0;
  // Still busy (a dodge, a reaction): the run waits for it (-1), never an
  // attack from out of range, its swing gliding the distance (owner's log,
  // 12 Dec: a rapid slash from 5.75 m while its arrow dodge ended).
  if(fighters[attacker===hero?"hero":"enemy"].state!=="moving"&&!fighterEvent(attacker,"move",now))return -1;
  // Running: the locomotion shows (out of whatever it was showing).
  if(fighters[attacker===hero?"hero":"enemy"].state!=="moving"||skinned(attacker)?.actionState!=="idle")attacker.play("idle");
  // After a target on the move it runs as a hand would drive it: at where
  // the target is going, looked at every CHASE_LOOK_MS, never braking for a
  // spot the target has left (owner, 24 Dec: each run ended short of a
  // walking archer, and it gave the attack up).
  // (The same whether a hand moves the target or its own spacing does: an
  // archer stepping back was chased 30 s without a blow, 25 Dec.)
  if((manual||movement.paceOf(target.root)>.3)&&attacker===enemy&&movement.physicsBody){
    const id="enemy",mps=Math.min(PURSUIT.runMps*bladePace(id)*mobility(id).speed,movement.limitsOf(attacker.root).topMps);
    const stop=nextStop(),line=new THREE.Vector3(stop.x,0,stop.z).sub(attacker.root.position).setY(0);
    const lead=Math.min(CHASE_LEAD_SECONDS,line.length()/mps);
    if(stop===target.root.position)line.addScaledVector(movement.velocityOf(target.root).setY(0),lead);
    if(movement.activity(attacker.root))movement.halt(attacker.root,now);
    movement.drive(attacker.root,line.setLength(mps),now);
    return CHASE_LOOK_MS;
  }
  const pace=movement.paceOf(attacker.root);
  if(RUN_UP_CONFIG.enabled){
    // Phase 4 run-up: the run doesn't brake before the attack. It ends at
    // its running speed, farther out by what that speed carries while the
    // windup slows it (linear, RUN_UP_CONFIG.slowMs), and the attack
    // begins on the move (closeIn picks the speed up).
    const speed=RUN_UP_CONFIG.runSpeed,carry=speed*RUN_UP_CONFIG.slowMs/2000;
    const end=charge?charge.stopMeters+charge.travelMeters:Math.min(gap+stop-.05,stop+within*.8+carry);
    const distance=gap+stop-end;
    if(distance>.3){
      // Speeding up over the first quarter, then at speed to the end.
      // (Stretched to the body: a slower run hands less speed over.)
      const asked=Math.max(250,distance/(speed/1.14)*1000);
      // Owner (16 Dec): a run already under way goes on from its pace (a
      // plan from rest braked the body at each link of its chase).
      const ms=movement.approach(attacker.root,target.root,end,now,asked,{start:Math.min(speed,pace),end:speed})||asked;
      runUps.set(attacker,{speed:speed*asked/ms,at:now+ms});
      if(charge)chargePlans.get(attacker)!.until=now+ms+CHARGE.holdMs;
      return ms;
    }
  }
  const distance=gap-within*.8;
  const asked=Math.max(300,distance/CLOSING_RUN_SPEED*1000);
  const ms=movement.approach(attacker.root,target.root,stop+within*.8,now,asked,pace>.5?{start:pace,end:0}:undefined)||asked;
  return ms;
}
/**
 * C6.6 Phase 4: a run handed into the strike (owner, 12 Dec: "use the
 * momentum... the locomotion is part of the attack"). runSpeed: the run's
 * speed at the hand-over (m/s); slowMs: how long the windup takes to slow it
 * to the strike; peakShare: a carried run cruises under this share of the
 * closing limit (LAB_MAX_CLOSE_SPEED), taking longer if it must. A blow landed with at least momentumMps carried pushes the
 * target farther (pushPerMps per m/s over it, at most maxExtraPush m) and
 * lands as a heavy hit from heavyAboveMps. damageBonus is a share of the
 * blow's damage, 0: the owner's call (the core's damage is unchanged).
 */
const RUN_UP_CONFIG={enabled:true,runSpeed:4.2,slowMs:450,peakShare:.9,momentumMps:2.5,pushPerMps:.3,maxExtraPush:.7,heavyAboveMps:3.5,damageBonus:0};
/**
 * Owner (24 Dec: sprint, jump and hit as one; charging and attacking): a
 * body at a run (`mps`) with a single, plain blow to give goes into it by a
 * charge clip (LAB_CHARGES): its last strides, the leap or the slide, and the
 * blow are one motion. It carries as far as the clip does, within `fit` of
 * that. A legs' effort (`points`): not when tired (`staminaAbove`) or lame.
 * What the run has over the clip's own first strides runs out in `glideMs`.
 * An opponent decides as its run begins, by its temper; the player's is the
 * blow struck at a sprint.
 */
const CHARGE={mps:3,chance:.5,aggressionWeight:1,staminaAbove:.35,fit:{min:.55,max:1.25},points:9,runInMeters:.6,holdMs:400,glideMs:400};
interface ChargePlan{readonly id:string;readonly travelMeters:number;readonly stopMeters:number;readonly openMps:number}
/** What each fighter's run is meant to end in (null: a plain blow). */
const chargePlans=new Map<AnimatedWarrior,{moveId:string;plan:ChargePlan|null;until:number}>();
function chargeOptions(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec):readonly ChargePlan[]{
  const id=attacker===hero?"hero":"enemy";
  if(!skinnedActors||legacyMotion||move.delivery!=="melee_contact"||move.intent==="kick"||move.pattern||moveHits(move)!==1||
    wounds[id].lameness()>=BODY_CONDITION.lameFrom||stamina.share(id)<CHARGE.staminaAbove)return [];
  const [lo,hi]=swingRange(move);
  const all=(skinned(attacker)?.chargeOptions(targetBody(target),move.reachMeters)??[]).filter(c=>c.strikeMs>=lo&&c.strikeMs<=hi);
  const other=all.filter(c=>c.id!==lastSwing[id]);
  return other.length?other:all;
}
const oneOf=<T>(all:readonly T[]):T|null=>all.length?all[Math.min(all.length-1,Math.floor(strayRandom()*all.length))]!:null;
/** Whether an opponent's run at the target, `separation` m away, is to end in a charge. */
function chargePlanned(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec,separation:number,now:number):ChargePlan|null{
  const known=chargePlans.get(attacker);
  if(known?.moveId===move.id&&now<=known.until){known.until=now+CHARGE.holdMs;return known.plan;}
  const id=attacker===hero?"hero":"enemy";
  const options=chargeOptions(attacker,target,move).filter(c=>separation-c.stopMeters>=c.travelMeters+CHARGE.runInMeters);
  const chance=THREE.MathUtils.clamp(CHARGE.chance+(aggressionOf(id)-.5)*CHARGE.aggressionWeight,0,1);
  const plan=options.length&&strayRandom()<chance?oneOf(options):null;
  chargePlans.set(attacker,{moveId:move.id,plan,until:now+CHARGE.holdMs});
  if(plan)combatLog.add(now,"attack",id,`means to charge in (${plan.id}, ${plan.travelMeters.toFixed(1)} m, chance ${chance.toFixed(2)})`);
  return plan;
}
const chargeFits=(c:ChargePlan,separation:number)=>{const k=(separation-c.stopMeters)/c.travelMeters;return k>=CHARGE.fit.min&&k<=CHARGE.fit.max;};
/** The charge this attack goes in by, from the speed the body has now. */
function chargeNow(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec,now:number):{plan:ChargePlan;reaches:boolean}|null{
  const known=chargePlans.get(attacker),runUp=runUps.get(attacker);
  chargePlans.delete(attacker);
  const mps=Math.max(movement.speedOf(attacker.root,now),runUp&&Math.abs(now-runUp.at)<=200?runUp.speed:0);
  if(mps<CHARGE.mps)return null;
  const separation=movement.separation(attacker.root,target.root);
  if(attacker===hero&&manual){
    if(!controls?.held("sprint"))return null;
    const options=chargeOptions(attacker,target,move),fitting=options.filter(c=>chargeFits(c,separation));
    // (The target too far for any: it charges the way it runs, and misses.)
    const plan=oneOf(fitting.length?fitting:options.filter(c=>separation-c.stopMeters>c.travelMeters*CHARGE.fit.max));
    return plan&&{plan,reaches:fitting.length>0};
  }
  return known?.moveId===move.id&&known.plan&&now<=known.until&&chargeFits(known.plan,separation)?{plan:known.plan,reaches:true}:null;
}
/** A run that ended at speed, waiting to be picked up by its attack. */
const runUps=new Map<AnimatedWarrior,{speed:number;at:number}>();
/** The speed an attack started with (m/s), for its blow's momentum. */
const carriedSpeed=new Map<AnimatedWarrior,number>();
/** Ground the attack's own windup closes (m): a lunge of about half a
 * metre, and a jog until the swing starts (it takes ~0.7 s to the strike). */
const closableInWindup=(impactMs:number,attacker?:AnimatedWarrior,
  /** The speed it starts at (m/s): default the speed it carries now. */
  startMps?:number):number=>{
  const t=Math.max(0,impactMs-WINDUP_STRIKE_LEAD_MS)/1000;
  if(!attacker||!skinnedActors)return WINDUP_LUNGE_METERS+4.5*t;
  // Owner (16 Dec): what this body covers before its strike, from the speed
  // it already carries, at its own acceleration and top speed (a tired or
  // braced body less), not a fixed jog.
  const l=movement.limitsOf(attacker.root),v0=Math.min(l.topMps,startMps??movement.speedOf(attacker.root,labNow()));
  const toTop=Math.max(0,(l.topMps-v0)/l.accel);
  const run=t<=toTop?v0*t+.5*l.accel*t*t:v0*toTop+.5*l.accel*toTop*toTop+l.topMps*(t-toTop);
  return WINDUP_LUNGE_METERS+run;
};
/** The windup's own lunge (m), and its time before the strike not spent
 * closing (ms). */
const WINDUP_LUNGE_METERS=.5,WINDUP_STRIKE_LEAD_MS=700;
/** The closing run's average speed (m/s; its peak is a third faster). */
const CLOSING_RUN_SPEED=5;
/** A sequence's length and the ticks a presenter times its strike or
 * release markers to (C6.6 skinned actors; the proxy ignores them). */
function motionTiming(sequence:{readonly durationMs:number;readonly cues:readonly CombatCueLike[]},effort?:SwingEffort){
  const marked=new Set(["melee_impact","enemy_impact","bow_release","counter_impact"]);
  const feintsMs=sequence.cues.filter(cue=>cue.type==="feint_flash").map(cue=>cue.atMs).sort((a,b)=>a-b);
  return {durationMs:sequence.durationMs,
    ...(effort?{swingRate:effort.rate,recoveryScale:effort.recovery}:{}),
    impactsMs:sequence.cues.filter(cue=>marked.has(cue.type)).map(cue=>cue.atMs).sort((a,b)=>a-b),
    ...(feintsMs.length?{feintsMs}:{})};
}
type CombatCueLike={readonly type:string;readonly atMs:number};

function showEnemyIntent(text: string): void {
  enemyIntent = text;
  enemyIntentLabel.textContent = "AI · " + enemyIntent;
}

function beginEnemyAttack(moveId: string, now: number,
  /** Phase 6b: an opening taken with this attack (out of turn). */
  opening = false): void {
  // Still reeling (or otherwise busy): the attack waits its turn (an
  // opening does not wait: it is gone).
  // Phase C: the hero committed first, or the move is no longer legal
  // (Energy, cooldown, reach): the plan is dropped and its brain looks again.
  if (!opening && session.continuous && (plannedEnemyDefense || !fighterAvailable("enemy") ||
      !session.legalAttacks("hero", movement.separation(enemy.root, hero.root)).includes(moveId))) {
    enemyDropsPlan(moveId, now, fighterAvailable("enemy") ? "no longer legal" : "an exchange is already live");
    return;
  }
  // It draws before it looses, as the player does, and draws again if a hit
  // broke its draw (owner, 24 Dec: its arrow left before it could have
  // nocked and drawn, whatever had just struck it).
  if (!opening && skinnedActors && !legacyMotion && drawsFirst(session.catalog.attacks[moveId]!) && bowReady.enemy.state(now) !== "drawn") {
    if (freeToDraw("enemy", now) && !isReadying(bowReady.enemy.state(now))) {
      readyBow("enemy", now, "draws to shoot");
      showEnemyIntent("DRAWING");
    }
    const drawing = isReadying(bowReady.enemy.state(now));
    plans.enemy = {at: now + (drawing ? Math.min(100, Math.max(1, bowReady.enemy.readyInMs(now))) : 100), run: t => beginEnemyAttack(moveId, t)};
    return;
  }
  if (!fighterEvent(enemy, "attack", now)) {
    if (!opening) plans.enemy = {at: now + 100, run: t => beginEnemyAttack(moveId, t)};
    return;
  }
  const move = session.catalog.attacks[moveId]!;
  const targetRegion=LAB_TARGET_REGION??enemyBrain.selectTargetRegion(session.state,session.catalog,"hero",moveId);
  const enemyShot=move.delivery==="ranged_projectile"
    ? heroHitVolumes.snapshot(enemy.socketWorld(heroSocket),targetRegion??"torso",move.reachMeters)
    : null;
  runtimeGuard.record(now,"enemy-attack",moveId);
  shotReleaseMs = null;
  if (!opening) parkStrike();
  const enemyPerf = move.delivery==="melee_contact" && skinnedActors ?
    performMelee(enemy, hero, move, presentationForAttack(move).motion, now, false, opening ? undefined : chargeNow(enemy, hero, move, now)?.plan) : null;
  const shot = enemyShot ? prepareShot(enemy, hero, move, now, enemyShot.toward) : null;
  if (shot) looseBow("enemy", now);
  if (opening) session.openingAttack("enemy", movement.separation(enemy.root, hero.root), now, targetRegion,
    shot?.geometry, enemyPerf?.wantedMs ?? shot?.hitOffsets, shot?.beatMs,undefined,enemyPerf?.effort?.recovery,shot?.shownMs);
  else session.attack("enemy", "hero", moveId,
    movement.separation(enemy.root, hero.root), now, targetRegion,
    shot?.geometry, enemyPerf?.wantedMs ?? shot?.hitOffsets, shot?.beatMs,undefined,enemyPerf?.effort?.recovery,shot?.shownMs);
  arrowTargetAtShot=enemyShot?hero.root.position.clone():null;
  shotSnapshot=enemyShot;
  impactWorldPoint = null;
  pendingSpatialImpact = null;
  enemyBrain.markCommitted();
  plannedEnemyDefense = null;
  if (!background) projectiles.clearActive();
  incomingProjectileId = null;
  interceptorProjectileId = null;
  followthroughAim = null;
  pendingInterceptRelease=null;
  const presentationPlan = performedPlan(withShotRelease(presentationForAttack(move), move), move, enemyPerf, now, "enemy");
  logPending(now,presentationPlan.sequence.durationMs);
  if (presentationPlan.feel) director.anticipate(presentationPlan.feel.cameraFocus);
  setPhase("windup", "defense", now);
  choreography.start(presentationPlan.sequence, now);
  if (move.delivery === "melee_contact") {
    closeIn(enemy, hero, move.reachMeters, presentationPlan, now, move, enemyPerf);
    sound.play(presentationPlan.feel?.windupSound ?? "melee_ready");
    enemy.play(presentationPlan.motion,motionTiming(presentationPlan.sequence,enemyPerf?.effort));
    // (A feint is announced as the strike it pretends to be.)
    showEnemyIntent(move.pattern && move.pattern.kind!=="feint" ? move.pattern.kind.toUpperCase()+" · "+
      moveId.replaceAll("_"," ").toUpperCase() : "MELEE · SLASH");
    lastMessage = move.pattern?.kind==="flurry"
      ? "TWO STRIKES INCOMING · React separately to each!"
      : move.pattern?.kind==="delayed"
      ? "DELAYED HEAVY · Wait for the actual impact!"
      : "Rakshasa melee attack incoming. React at the impact!";
  } else {
    enemy.play(presentationPlan.motion,motionTiming(presentationPlan.sequence,enemyPerf?.effort));
    sound.play("draw");
    showEnemyIntent("RANGED · " + moveId.replaceAll("_", " ").toUpperCase());
    lastMessage = "Rakshasa arrow incoming. Ranged timing is tighter!";
  }
  if (!session.strike("hero")) hero.play("idle");
  updateHud();
}

/** A stage transition is a readable non-combat beat, never a free attack.
 * It only begins between actions and is constrained by the phase director. */
function beginBossTransition(stage:BossPhase,now:number):void {
  runtimeGuard.record(now,"boss-stage","phase "+stage.roman+" / "+stage.name);
  enemyBrain.setBattleStage(stage.fightingStyle,
    stage.aggressionBonus,stage.awarenessBonus);
  bossTransitionIndex.textContent="PHASE "+stage.roman;
  bossTransitionName.textContent=stage.name;
  bossTransitionSubtitle.textContent=stage.subtitle;
  enemy.play("idle");
  hero.play("idle");
  director.resetAccents();
  director.impact(stage.id===3?.23:.14,stage.id===3?1:.6);
  sound.play(stage.id===3?"boss_enrage":"boss_awaken");
  showEnemyIntent("TRANSFORMING · "+stage.name);
  lastMessage=stage.subtitle+" · Prepare for a new fighting style.";
  notice("RAKSHASA · PHASE "+stage.roman);
  setPhase("boss_transition","enemy_attack",now);
}

/** B1: bounded tactical HFSM + utility choice with stage-aware attack choices. */
function beginEnemyDecision(now: number): void {
  if (session.continuous ? !fighterAvailable("enemy") : session.state.phase !== "decision" || session.state.activeActorId !== "enemy") return;
  const nextStage=bossPhases.advance(session.state);
  if(nextStage){beginBossTransition(nextStage,now);return;}
  const stage=bossPhases.current;
  enemyBrain.setBattleStage(stage.fightingStyle,
    stage.aggressionBonus,stage.awarenessBonus);
  const intent = enemyBrain.decide({
    state: session.state, catalog: session.catalog,
    actorId: "enemy", targetId: "hero",
    distanceMeters: movement.separation(enemy.root, hero.root),
    tick: Math.floor(now), observation: combatRead("enemy", now),
    // Lab: `?p3enemymoves=a,b` limits the opponent to these moves (the
    // Phase 3b intent runs exercise one intent at a time).
    attackAllowlist:session.state.actors.enemy!.equippedId==="fists"?undefined:P3_ENEMY_MOVES ?? stage.attackAllowlist,
  });
  const evaluation = enemyBrain.trace?.scores[0];
  if (evaluation) combatLog.add(now, "perceive", "enemy",
    evaluation.detail + " -> " + (intent.kind === "attack" ? intent.moveId : intent.kind));
  if (intent.kind === "equip" && handsOf("enemy")) {
    const to = intent.equipmentId.includes("bow") ? "bow" : "melee";
    if (needsEscape("enemy", to === "bow")) escape(enemy, hero, now);
    if (switchWeapon("enemy", to, now)) showEnemyIntent("SWITCHING WEAPONS");
    enemyThinkAt = now + 250;
    if (presentation === "enemy_pause") resumeCombat(now);
    return;
  }
  if (intent.kind === "equip") {
    session.equip("enemy", intent.equipmentId);
    looseBow("enemy", now);
    const newClass = intent.equipmentId === "rakshasa_bow" ? "bow" : "sword";
    enemy.equip(newClass);
    enemy.play("idle");
    if (needsEscape("enemy", newClass === "bow")) enemyPauseUntil = now + escape(enemy, hero, now);
    showEnemyIntent("SWITCHING TO " + newClass.toUpperCase());
    lastMessage = "The guardian changes to " + newClass.toUpperCase() +
      ". Equipment changed.";
    enemyPauseUntil = Math.max(enemyPauseUntil, now + 640);
    enemyThinkAt = enemyPauseUntil;
    if (!session.state.pending) setPhase("enemy_pause", "defense", now);
    return;
  }
  if (intent.kind === "hold" || intent.kind === "end_turn") {
    // Phase C: nothing worth starting: it watches and looks again (its
    // nature sets how long).
    enemyThinkAt = now + enemyBrain.profile.minThinkTicks * (1.5 + strayRandom());
    showEnemyIntent("WATCHING");
    combatLog.add(now, "move", "enemy", `holds (look again in ${Math.round(enemyThinkAt - now)} ms)`);
    if (presentation === "enemy_pause") resumeCombat(now);
    return;
  }
  const moveId = intent.moveId;
  if (needsEscape("enemy", session.catalog.attacks[moveId]?.delivery === "ranged_projectile") &&
      !shootsWhileEscaping("enemy", now)) {
    // The archer makes room before it shoots (Phase 6b: a skilled one
    // looses as it goes).
    showEnemyIntent("MAKING ROOM");
    plans.enemy = {at: now + escape(enemy, hero, now), run: t => beginEnemyAttack(moveId, t)};
    enemyActsAfterMove(now);
    return;
  }
  closeThenAttack(moveId, now);
}
/** Tunable: the longest an attack waits for its run to be allowed (ms). */
const CLOSE_WAIT_MAX_MS = 3000;
/** When the hero's chase for its attack began (null: not chasing). */
let heroChaseSince: number | null = null;
/** The opponent runs in when the attack needs it (waiting out a dodge or a
 * reaction first), then attacks. */
/** The enemy's turn must end inside the runtime guard's deadline for its
 * pause (CombatRuntimeGuard: 5 s from the phase): a chase gives up by then
 * less this margin (ms). */
const ENEMY_TURN_MARGIN_MS = 800;
function closeThenAttack(moveId: string, now: number,
  until = Math.min(now + CLOSE_WAIT_MAX_MS, (presentation === "enemy_pause" ? phaseAt : now) + ENEMY_PAUSE_DEADLINE_MS - ENEMY_TURN_MARGIN_MS)): void {
  // Phase C: the hero struck first while it closed: the run is let go.
  if (session.continuous && (plannedEnemyDefense || !fighterAvailable("enemy"))) { enemyDropsPlan(moveId, now, "an exchange is already live"); return; }
  const run = closingRun(enemy, hero, moveId, now);
  if (run < 0) {
    // Still busy at the give-up time: the attack is let go (it swung from
    // out of range before).
    if (now >= until) { enemyGivesUpAttack(moveId, now, "it was still busy when its turn ran out"); return; }
    plans.enemy = {at: Math.min(now + 100, until), run: t => closeThenAttack(moveId, t, until)};
    return;
  }
  if (run > 0) {
    // Owner (16 Dec): it swings only once it arrives where the blow lands:
    // the target may have moved during the run (an archer keeping its
    // range), so it looks again on arrival and runs again if it must.
    if (now >= until) { enemyGivesUpAttack(moveId, now); return; }
    // The catch rule (stalk and commit): a target pulling away faster than
    // it can run is not chased; it lets the attack go and stalks.
    // (A sprint or a jump away is short: a hand-moved target is judged only
    // after a second's chase.)
    const lost = manual && until - now > CLOSE_WAIT_MAX_MS - 1000 ? null : outrunBy(enemy, hero, moveId, until - now);
    if (lost) { enemyGivesUpAttack(moveId, now, lost); return; }
    showEnemyIntent("CLOSING IN");
    // Looked at again on arrival, or at the give-up time at the latest (a
    // run re-planned 3 ms before it was due ran past the turn's deadline:
    // the owner's "Combat stalled in enemy_pause", 19 Dec).
    plans.enemy = {at: Math.min(now + run, until), run: t => closeThenAttack(moveId, t, until)};
    enemyActsAfterMove(now);
    return;
  }
  beginEnemyAttack(moveId, now);
}
/** The catch rule (stalk and commit), judged on each arrival of a chase:
 * a target pulling away faster than the attacker gains on it within the
 * time left is let go (it stalks instead). Returns why, or null to go on.
 * The same for both fighters. */
function outrunBy(attacker: AnimatedWarrior, target: AnimatedWarrior, moveId: string, leftMs: number): string | null {
  const move = session.catalog.attacks[moveId];
  const id = attacker === hero ? "hero" : "enemy";
  const away = manual && target === hero ? recedingMps(attacker, target) : movement.activity(target.root) ? movement.paceOf(target.root) : 0;
  const chase = PURSUIT.runMps * bladePace(id) * mobility(id).speed;
  const gap = move ? Math.max(0, closingGap(attacker, target, move).over) : 0;
  return away > 0 && catchMs(gap, chase, away) > leftMs ?
    `it runs ${chase.toFixed(1)} m/s, the target moves off at ${away.toFixed(1)}` : null;
}
/** The target kept out of reach through the whole chase: the opponent
 * gives the attack up and ends its turn (it does not swing at the air). */
function enemyGivesUpAttack(moveId: string, now: number, why?: string): void {
  combatLog.add(now, "move", "enemy", `gives up ${moveId}: ${why ?? `the target kept out of its reach for ${CLOSE_WAIT_MAX_MS} ms`} (sep ${movement.separation(hero.root, enemy.root).toFixed(2)} m)`);
  enemyDropsPlan(moveId, now, null);
}

function fighterAvailable(id: "hero" | "enemy"): boolean {
  if(binding.active||stuck)return false;
  const st = session.state;
  return st.phase !== "complete" && !session.strike(id) && !session.activeDefense &&
    !st.pendingCounter && !st.pendingProjectile && (st.actors[id]?.readyAtTick ?? 0) <= labNow();
}
/** Phase C: when the opponent's brain looks at the fight again (ms). */
let enemyThinkAt = 0;
/** What it makes of the hero reeling or on the ground: decided once each
 * time, by its nature. */
let advantage: {readonly key: number; readonly press: boolean; readonly finish: boolean} | null = null;
function advantageFrame(now: number): void {
  const state = fsm(hero).states, open = reeling(state.state);
  const key = open ? state.since : bodyEffects.hero.offBalanceUntil;
  if (!open && now >= key) { advantage = null; return; }
  if (advantage?.key === key) return;
  advantage = {key, ...takesAdvantage({aggression: aggressionOf("enemy"), conservation: enemyBrain.profile.conservation}, strayRandom)};
  if (advantage.press) enemyThinkAt = Math.min(enemyThinkAt, now + enemyBrain.profile.perceptionDelayTicks);
  combatLog.add(now, "perceive", "enemy", `the hero is ${open ? state.state : "off balance"}: ` +
    (advantage.press ? advantage.finish ? "goes in for the finishing blow" : "keeps at it" : "lets it recover"));
}
// A capture fixture can measure idle spacing, initial equipment and a held
// draw before autonomous initiation. Defence, movement and the combat clock
// remain live. Normal play and ordinary browser tests never enter this mode.
let stagingCapture = labReview() && labQuery.has("lab-stage-opponent");
if (stagingCapture) window.addEventListener("trilok:finish-staging", () => {
  stagingCapture = false;
}, {once:true});
/** Reconsider a plan after its own fighter becomes busy or loses range. */
function enemyDropsPlan(moveId: string, now: number, why: string | null): void {
  if (why) combatLog.add(now, "move", "enemy", `drops ${moveId}: ${why}`);
  plans.enemy = null;
  enemyThinkAt = now + enemyBrain.profile.minThinkTicks;
  if (presentation === "enemy_pause" && fighterAvailable("enemy")) resumeCombat(now);
}
/** The way to the hero is not straight (it stands on the terrace, or behind
 * it): a fighter that must come close walks round or up first. */
const nextStop = () => nextOnWay(enemy.root.position, hero.root.position, arena.way, arenaBare);
function enemyGoesRound(now: number): boolean {
  if (!arena.way.length || !movement.physicsBody || legacyMotion || spacingClass("enemy") !== "melee") return false;
  const stop = nextStop();
  if (stop === hero.root.position) return false;
  const way = new THREE.Vector3(stop.x, 0, stop.z).sub(enemy.root.position).setY(0);
  if (fighters.enemy.state !== "moving" && !fighterEvent(enemy, "move", now)) return true;
  if (skinned(enemy)?.actionState !== "idle") enemy.play("idle");
  movement.drive(enemy.root, way.setLength(Math.min(PURSUIT.runMps * bladePace("enemy") * mobility("enemy").speed, movement.limitsOf(enemy.root).topMps)), now);
  return true;
}
/** Re-evaluate on the AI clock, including during the player's strike. */
function enemyThinkFrame(now: number): void {
  if (stagingCapture || !session.continuous || runtimeFault || !["choice","attack"].includes(presentation) || plans.enemy) return;
  if (!fighterAvailable("enemy") || session.state.counterWindow || recovering(enemy, now) ||
      plannedEnemyDefense || now < enemyDefenceLockUntil) return;
  if (!["ready", "moving"].includes(fighters.enemy.state) || skinned(enemy)?.kneeling) return;
  // (One still tumbling is struck where it comes to rest, not where it was.)
  if (fighters.hero.state === "floored" && (!advantage?.press || movement.activity(hero.root) === "carried")) return;
  if (enemyRearms(now)) return;
  if (enemyGoesRound(now) || now < enemyThinkAt) return;
  beginEnemyDecision(now);
}

/** The opponent moves (an escape, a closing run) before its attack: shown as
 * its pause, so a boss transition's card closes and the stall guard times
 * the move rather than the transition. */
function enemyActsAfterMove(now: number): void {
  if (!session.state.pending && presentation !== "enemy_pause") setPhase("enemy_pause", "defense", now);
}

function showEnding(now: number): void {
  if (session.state.phase !== "complete") return;
  controls?.clear();
  const won = session.state.victorId === "hero";
  // A step still under way (footwork, a move away) ends where it is.
  // (Not one going down: the ground stops that.)
  for (const actor of [hero, enemy]) if (fsm(actor).state !== "down") movement.halt(actor.root, now);
  combatLog.add(now, "fighter", "hero", stamina.summary("hero"));
  combatLog.add(now, "fighter", "enemy", stamina.summary("enemy"));
  lastMessage = won ? "Victory! The guardian has fallen." : "Defeat. Restart to try again.";
  if(heldDraw)strikeCancel("encounter ended");
  setPhase(won ? "victory" : "defeat", won ? "victory" : "reaction", now);
  // A fighter already down on its killing blow (presentConfirmedHit) keeps
  // falling: its clip is not started again.
  const loser = won ? enemy : hero;
  const fallen = skinnedActors && fsm(loser).state === "down";
  if (won) hero.play("victory");
  else if (!fallen) hero.play(skinnedActors ? "defeat" : "hit");
  if (skinnedActors && !(won && fallen)) enemy.play(won ? "defeat" : "victory");
  if (!fallen) fighterEvent(loser, "defeat", now);
  updateHud();
}

function resumeCombat(now: number): void {
  if (stuck) { stuck.waits = true; return; }
  if (background && session.state.pending) return;
  if (session.state.phase === "complete") {
    showEnding(now);
  } else if (session.continuous) {
    // Phase C: the exchange is over and nobody's turn begins: both fighters
    // are free; the opponent looks again after its think time.
    idleAfterFollowThrough(hero);
    idleAfterFollowThrough(enemy);
    if (announceOpponent && skinnedActors) lastMessage = "Your opponent: " + opponentTitle() + ".";
    else if (presentation === "intro") lastMessage = "Strike when you are ready.";
    announceOpponent = false;
    enemyThinkAt = Math.max(enemyThinkAt, now + (advantage?.press ? 0 : enemyBrain.profile.minThinkTicks));
    setPhase("choice", "decision", now);
  }
}

function activeIncomingId(): string | null {
  const attack = session.state.pending;
  if (!attack) return null;
  return "attack:" + attack.attackerId + ":" +
    attack.startedTick + ":" + attack.hits[attack.hitIndex]!.id;
}

/**
 * Both arrows must already exist before collision. The interceptor launches
 * once, from its actual bow socket, aimed at the incoming flight's projected
 * clash location. No animation or arrow is created after a perfect clash.
 */
function launchInterception(defenderId:"hero"|"enemy",inputTick:number):void {
  const pending=session.state.pending;
  const plan=session.activeInterceptionPlan;
  const incomingId=activeIncomingId();
  if(!pending||!plan||!incomingId)return;
  interceptorProjectileId="intercept:"+defenderId+":"+
    pending.startedTick+":"+pending.hits[pending.hitIndex]!.id;
  // The original arrow is already moving along the exact ballistic model.
  // The defender's one authored release will follow this solved intercept arc.
  pendingInterceptRelease={id:interceptorProjectileId,plan};
  releaseScheduledInterception(inputTick);
}

function attemptDefense(kind: "dodge" | "parry",
  atTick?:number, fromBuffer=false): void {
  // Phase 5: in the opponent's turn, before any shot of its shows, the
  // parry key readies the bow (anticipation).
  if (kind === "parry" && !fromBuffer && presentation !== "windup" && bowEquipped("hero") &&
      !holdsExchange("hero") && !isReadying(bowReady.hero.state(labNow()))) {
    readyBow("hero", labNow(), "anticipating");
    notice("NOCKING · READY FOR THEIR SHOT");
    updateHud();
    return;
  }
  if (runtimeFault || presentation !== "windup" ||
      session.state.pending?.defenderId !== "hero") {
    if (!runtimeFault) notice("NO INCOMING STRIKE", true);
    return;
  }
  const now = labNow();
  // R4: a whiffed defence is committed to its recovery; presses in it are
  // ignored (mashing never finds the window).
  if (skinnedActors && (now < defenceLockUntil || fighters.hero.state === "floored")) { notice("STILL RECOVERING", true); return; }
  const inputTime=atTick ?? now;
  const available = session.legalReactions();
  if (kind === "parry" && !available.some(o => o.technique !== "dodge")) kind = "dodge";
  const option = kind === "dodge"
    ? available.find(o => o.technique === "dodge")
    : available.find(o => o.technique !== "dodge");
  if (!option) {
    notice("DEFENSE UNAVAILABLE · CHECK EQUIPMENT/ENERGY", true);
    return;
  }
  const ready = session.state.actors.hero?.readyAtTick ?? 0;
  if (inputTime < ready) {
    const queued = !fromBuffer && defenseBuffer.offer(kind, session.state.pending!, option, inputTime, ready);
    notice(queued ? "DEFENSE QUEUED" : "STILL RECOVERING", !queued);
    return;
  }
  // Phase 5: a countershot needs an arrow nocked and drawn. A press while
  // the opponent's arrow is still to come readies the bow (anticipation),
  // with no whiff; in the window it looses as soon as the bow is drawn.
  if (option.technique === "projectile_intercept" && bowEquipped("hero") && !fromBuffer &&
      Math.floor(inputTime) < defenseOpeningTick(session.state.pending!, option) &&
      !isReadying(bowReady.hero.state(now))) {
    readyBow("hero", now, "anticipating the shot");
    notice("NOCKING · LOOSE IN THE WINDOW");
    updateHud();
    return;
  }
  const readyIn = option.technique === "projectile_intercept" ? bowReady.hero.readyInMs(Math.floor(inputTime)) : 0;
  const capture = session.captureDefense(option.technique, inputTime, "hero", readyIn);
  if(capture.accepted && heldDraw && kind!=="dodge")strikeCancel(option.technique);
  if (capture.accepted && option.technique === "projectile_intercept") {
    if (readyIn > 0) combatLog.add(now, "defence", "hero", `countershot waits ${Math.round(readyIn)} ms for the draw`);
    looseBow("hero", now);
  }
  if (!capture.accepted && capture.reason === "not_ready") {
    // Caught without an arrow ready: it starts nocking now (too late for
    // this one, maybe in time for the next).
    readyBow("hero", now, "caught empty");
    combatLog.add(now, "defence", "hero", `${kind} refused: not_ready (bow drawn in ${Math.round(readyIn)} ms)`);
    notice("BOW NOT READY", true);
    updateHud();
    return;
  }
  if (!capture.accepted) {
    if (capture.reason === "too_early" && !fromBuffer &&
        defenseBuffer.offer(kind,session.state.pending!,option,inputTime)) {
      runtimeGuard.record(now,"input-buffer",kind+" queued for "+option.targetTick);
      notice("DEFENSE QUEUED · READY AT THE WINDOW");
      return;
    }
    // Owner (16 Dec): a dodge pressed with the blow this close played a
    // duck the hit cut 43-123 ms in (6 times in one fight: "animations end
    // mid frame"). The hit answers alone.
    const blowIn = (session.state.pending?.hits[session.state.pending.hitIndex]?.impactTick ?? Infinity) - now;
    const cutShort = kind === "dodge" && capture.reason === "too_late" && blowIn < LATE_DODGE_SHOWN_MS;
    if (cutShort) combatLog.add(now, "defence", "hero", `dodge pressed ${Math.max(0, Math.round(blowIn))} ms before the blow: too late to show (the hit answers)`);
    // Not dropped: if the blow misses, the dodge follows at once.
    if(cutShort&&controls)evadeWish={jump:false,until:now+EVADE_BUFFER_MS,late:true};
    if (skinnedActors && !cutShort && (capture.reason === "too_early" || capture.reason === "too_late") && !fromBuffer) {
      // R4: the early press plays (a parry raised, a short duck) and must
      // recover before another; the strike still lands on its own time.
      // Phase 2: a late press answers too (the body always answers; the
      // rules still decide the blow lands).
      defenceLockUntil = now + (kind === "dodge" ? DODGE_WHIFF_MS : PARRY_WHIFF_MS) * mobility("hero").recoveryTime;
      // The fighter is defending while its body shows it (a refused dodge
      // that kept the state "ready" broke the state/animation agreement
      // for ~0.8 s in the owner's log, 11 Dec); the rules still refused it.
      fighterEvent(hero, "defend", now, defenceTimeline(kind, kind === "dodge" ? DODGE_WHIFF_MS : PARRY_WHIFF_MS,
        DEFENCE_RECOVERY_MS, []));
      if (kind === "dodge") skinned(hero)?.pickDodge("short");
      hero.play(kind);
      defenceShownAt.set("hero", now);
      sound.play(kind);
    }
    combatLog.add(now, "defence", "hero", `${kind} refused: ${capture.reason}`);
    if (capture.reason !== "already_selected") {
      notice(capture.reason === "too_early" ? "TOO EARLY" :
        capture.reason === "too_late" ? "TOO LATE" : "DEFENSE UNAVAILABLE", true);
    }
    return;
  }
  defenseBuffer.clear();
  combatLog.add(now, "defence", "hero", `${kind} accepted, ${Math.round(Math.floor(inputTime) - capture.option.targetTick)} ms from strike, ` +
    `grade ${gradeReactionV2(Math.floor(inputTime) - capture.option.targetTick, capture.option.timing)}` + (fromBuffer ? " (buffered)" : ""));
  if (skinnedActors) {
    const pending = session.state.pending;
    feelDefences.push({kind, inputAt: now, strikeAt: pending?.impactTick});
    if (feelDefences.length > 20) feelDefences.shift();
  }
  runtimeGuard.record(inputTime,fromBuffer?"buffered-defense":"defense",
    kind+" / "+capture.option.moveId);
  let ranFor = 0;
  if (kind === "dodge") {
    beginDodgeCheck(hero);
    const grade = gradeReactionV2(Math.floor(inputTime) - capture.option.targetTick, capture.option.timing);
    const run=controls?runDodge():null;
    if(run){
      ranFor=run.ms;
      skinned(hero)?.suppressDodgeTravel();
      movement.dodgeAway(hero.root,run.dir,now,run.ms,run.meters,run.profile);
      headInto(run.dir,now,run.ms);
      defenceLockUntil=now+run.ms;
      logRoll(run,now);
    }else if(controls&&desired.lengthSq()>.01){
      const dir=desired.clone().normalize();
      const away=hero.root.position.clone().sub(enemy.root.position).normalize();
      const side=dir.x*away.z-dir.z*away.x;
      skinned(hero)?.pickDodge(Math.abs(side)<.48?"back":side>0?"right":"left");
      skinned(hero)?.suppressDodgeTravel();
      movement.dodgeAway(hero.root,dir,now,DODGE_BACK_MS,Math.min(1.65,Math.max(0,rayToCircle(hero.root.position,dir,OUTSKIRTS.radius-DODGE_EDGE_METERS))));
    }else dodgeMove(hero, enemy, now, grade === "partial", rollIntended("hero", grade));
  }
  // 7a: a parry pressed early is a block: the guard takes the blow.
  const blocking = option.technique === "weapon_deflect" &&
    gradeReactionV2(Math.floor(inputTime) - capture.option.targetTick, capture.option.timing) === "partial";
  if (blocking) skinned(hero)?.pickParry(true);
  fighterEvent(hero, "defend", now, defenceTimeline(kind, kind === "dodge" ? ranFor || DODGE_BACK_MS : DEFENCE_ACTIVE_MS,
    DEFENCE_RECOVERY_MS, kind === "dodge" ? ["evade"] : ["guard"]));
  if (!dodgingInStride("hero", now)) hero.play(option.technique === "projectile_intercept" ? "intercept" : kind);
  defenceShownAt.set("hero", now);
  if (option.technique === "projectile_intercept") {
    launchInterception("hero", inputTime + readyIn);
  } else {
    sound.play(kind);
  }
  notice((kind === "dodge" ? "DODGE" : blocking ? "BLOCK" : "PARRY") +
    " TIMED · " + option.resourceCost + " ENERGY");
  updateHud();
  finishEnemyImpact(now);
}

/** Weapons change hands (WeaponCarry; owner, 25 Dec): the body does it, in
 * the time it takes, and the rules hold only what its hands hold: no
 * striking or guarding with a weapon that is not in them. The same for both
 * fighters. */
type Id="hero"|"enemy";
const bodyOf=(id:Id)=>skinnedActors&&!legacyMotion?skinned(id==="hero"?hero:enemy):undefined;
const handsOf=(id:Id)=>bodyOf(id)?.carried;
/** Its body is built and its weapons are on it. */
const carries=(id:Id)=>Object.keys(handsOf(id)?.places??{}).length>0;
const weaponIn=(id:Id,held:Held):string=>held==="none"?"fists":
  session.state.actors[id]!.loadoutIds.find(w=>w.includes("bow")===(held==="bow"))??"fists";
/** Until when each is bent down for a weapon (ms), and what is asked of the
 * hero's hands while it is not yet free. */
const pickingUp:Record<Id,number|null>={hero:null,enemy:null};
/** What each is reaching down for, for the log once it is over. */
const reaching:Record<Id,CarryItem|null>={hero:null,enemy:null};
let weaponWish:{to:"bow"|"sword";until:number}|null=null;
/** The hero goes to its weapon and bends for it, until then at the latest (ms). */
let fetching:number|null=null;
/** Sheathed until the fight opens, and again once it is won. */
let weaponsOut=false;
const freeHands=(id:Id,now:number):boolean=>fighterAvailable(id)&&!plans[id]&&!recovering(id==="hero"?hero:enemy,now)&&
  ["ready","moving"].includes(fighters[id].state)&&pickingUp[id]===null;
function weaponsFrame(now:number):void{
  for(const id of ["hero","enemy"] as const){
    const body=bodyOf(id),actor=session.state.actors[id];
    if(!body||!actor||!carries(id)||stuck)continue;
    if(pickingUp[id]!==null){
      if(fighters[id].state!=="defending")pickingUp[id]=null;
      else if(now>=pickingUp[id]!){pickingUp[id]=null;fsm(id==="hero"?hero:enemy).settle(now,false);body.play("idle");}
    }
    const down=reaching[id];
    if(down&&body.carried.places[down]!=="ground"){
      reaching[id]=null;combatLog.add(now,"move",id,`has its ${down} in hand again`);sound.play("ui");
    }else if(down&&fighters[id].state!=="defending"){
      reaching[id]=null;combatLog.add(now,"move",id,`comes up without its ${down}: broken off, or out of its hand's reach`);
    }
    if(session.state.phase==="complete"){
      // The one left standing puts its weapon away.
      if(weaponsOut&&actor.hp>0&&now-phaseAt>SHEATHE_AFTER_MS&&fighters[id].state!=="down"){
        weaponsOut=false;body.atEase(true);body.play("idle");body.carry("none");
      }
      continue;
    }
    if(!weaponsOut||actor.hp<=0||session.strike(id))continue;
    // Both hands full of two weapons, or a shield still slung: seen to.
    const {places,busy,held}=body.carried;
    if(!busy&&held!=="none"&&freeHands(id,now)&&(held==="bow"?["main","offhand","shield"] as const:["offhand","shield"] as const)
      .some(i=>places[i]===(held==="bow"?"hand":"body")))body.carry(held);
    tendArms(id,now);
    const hands=body.carried,want=weaponIn(id,hands.busy?"none":hands.held);
    const lost=([["bow","bow"],["main","melee"]] as const).filter(([i])=>hands.places[i]==="ground").map(([,h])=>weaponIn(id,h));
    if(want===actor.equippedId&&lost.join()===(actor.lostIds??[]).join())continue;
    session.rearm(id,want,lost);
    looseBow(id,now);
    if(id==="enemy"&&want!=="fists")enemyThinkAt=Math.min(enemyThinkAt,now);
    updateHud();
  }
}
/** Owner (25 Dec): the arm that strikes, or draws the string, too badly hurt
 * for it, the weapon goes over to the other hand: at the first moment with
 * its hands free and no blow on its way. Its gear is made ready before. */
function tendArms(id:Id,now:number):void{
  const body=bodyOf(id),{arm}=conditionOf(id);
  if(!body)return;
  const main=body.mainHand;
  if(arm[main]<EXCHANGE.hurt*.5||arm[main]<arm[main==="left"?"right":"left"]||!body.readyOtherHand())return;
  if(!armGivesOut(arm,main)||session.strike(id==="hero"?"enemy":"hero")||!freeHands(id,now)||id==="hero"&&!!heldDraw)return;
  const two=body.swinging==="both",to=main==="left"?"right":"left",ms=body.changeHands();
  if(ms===null)return;
  weaponsFrame(now);
  combatLog.add(now,"move",id,`its ${main} arm is too hurt to ${bowEquipped(id)?"draw":two?"lead":"strike"} with: ${two?`leads with the ${to} hand`:`goes over to the ${to} hand`} (ready in ${Math.round(ms)} ms)`);
}
/** Before the fight both stand with their weapons on them; it opens with
 * both drawing. */
function sheathed():void{
  for(const id of ["hero","enemy"] as const){
    const body=bodyOf(id);
    if(body&&carries(id)&&body.carried.held!=="none"){body.arrange("none");body.atEase(true);}
  }
}
function drawWeapons(now:number):void{
  sheathed();weaponsOut=true;
  for(const id of ["hero","enemy"] as const){
    bodyOf(id)?.atEase(false);
    if(bodyOf(id))switchWeapon(id,id==="hero"||enemyStartWeapon()==="bow"?"bow":"melee",now);
  }
}
/** The winner stands a while before it puts its weapon away (ms). */
const SHEATHE_AFTER_MS=2600;
function switchWeapon(id:Id,to:Held,now:number,drop=false):boolean{
  const body=bodyOf(id),actor=id==="hero"?hero:enemy;
  if(!body)return false;
  if(id==="hero"&&heldDraw)strikeCancel("weapon switch");
  if(body.actionState!=="idle")actor.play("idle");
  const {held}=body.carried,ms=body.carry(to,{drop});
  if(ms===null)return false;
  looseBow(id,now);
  weaponsFrame(now);
  sound.play("ui");
  combatLog.add(now,"move",id,`${[held==="none"?"":drop?"lets go of its weapon":"puts its weapon away",to==="none"?"":`draws its ${to==="bow"?"bow":"blade"}`].filter(Boolean).join(" and ")}: ready in ${Math.round(ms)} ms`);
  return true;
}
/** Its own weapon lying nearest, within reach of the way up or down. */
function lyingNear(id:Id){
  const at=(id==="hero"?hero:enemy).root.position;
  return (bodyOf(id)?.lying()??[]).map(w=>({...w,meters:Math.hypot(w.at.x-at.x,w.at.z-at.z)}))
    .filter(w=>Math.abs(w.at.y-at.y)<.7).sort((a,b)=>a.meters-b.meters)[0];
}
/** The walk to where its hand comes down on the weapon (m/s), or null once
 * it stands there. */
function walkToWeapon(id:Id,at:THREE.Vector3,now:number,most:number):THREE.Vector3|null{
  const root=(id==="hero"?hero:enemy).root,way=at.clone().sub(root.position).setY(0);
  if(way.lengthSq()<1e-3)way.set(Math.sin(root.rotation.y),0,Math.cos(root.rotation.y));
  const left=way.length()-PICK_UP.standOff*(bodyOf(id)?.heightMeters??1.75)/1.75;
  if(Math.abs(left)<.13&&movement.speedOf(root,now)<PICK_UP.mps)return null;
  return way.normalize().multiplyScalar(Math.sign(left)*Math.min(most,Math.abs(left)*3.4));
}
function pickUpWeapon(id:Id,weapon:{readonly item:CarryItem;readonly at:THREE.Vector3},now:number):boolean{
  const body=bodyOf(id),actor=id==="hero"?hero:enemy;
  if(!body||!freeHands(id,now))return false;
  const ms=body.pickUp(weapon.item);
  if(ms===null)return false;
  if(!fighterEvent(actor,"defend",now,defenceTimeline("dodge",ms,0,["evade"]))){body.play("idle");return false;}
  // It turns to it as it goes down.
  const way=weapon.at.clone().sub(actor.root.position);
  movement.halt(actor.root,now);
  rollFacing={id,yaw:Math.atan2(way.x,way.z),ends:now+ms};
  pickingUp[id]=now+ms;reaching[id]=weapon.item;
  if(id==="hero")defenceLockUntil=now+ms;else enemyDefenceLockUntil=now+ms;
  weaponsFrame(now);
  combatLog.add(now,"move",id,`bends down for its ${weapon.item} (${Math.round(ms)} ms, open to a blow)`);
  return true;
}
/** Which of its weapons on the ground a roll that way can take up, and how
 * it must go to do it. One already armed takes only what its other hand can
 * hold beside what it has (then puts one of them away). */
function snatchable(id:Id,dir:THREE.Vector3,move:{readonly meters:number;readonly profile:(t:number)=>number;readonly lowAt:number}){
  const body=bodyOf(id),actor=id==="hero"?hero:enemy;
  if(!body||!carries(id))return null;
  const {held,places}=body.carried;
  for(const weapon of body.lying()){
    if(held!=="none"&&!(weapon.item==="main"&&places.bow==="hand"))continue;
    const at=actor.root.position;
    if(Math.abs(weapon.at.y-at.y)>.7)continue;
    const way=snatchWay({x:weapon.at.x-at.x,z:weapon.at.z-at.z},dir,move,body.handOf(weapon.item));
    if(!way)continue;
    const along=new THREE.Vector3(way.dir.x,0,way.dir.z);
    if(openGround(along,way.meters,true,actor)>=way.meters-.05)return {item:weapon.item,dir:along,meters:way.meters};
  }
  return null;
}
/** Out of a run it goes down and slides by its weapon, and has it as it
 * comes up. Whether it does. */
function slideForWeapon(id:Id,now:number):boolean{
  const body=bodyOf(id),actor=id==="hero"?hero:enemy,velocity=movement.velocityOf(actor.root).setY(0),mps=velocity.length();
  if(!body||mps<SNATCH.slideMps||!freeHands(id,now)||(wounds[id].lameness()>=BODY_CONDITION.lameFrom))return false;
  const slide=body.slide(mps),grab=slide&&snatchable(id,velocity.normalize(),{...slide,lowAt:SNATCH.slide.lowAt});
  // (Too far yet: it runs on until a slide covers it.)
  if(!slide||!grab||grab.meters>slide.meters*1.1){body.cancelEscapeRoll();return false;}
  if(!fighterEvent(actor,"defend",now,defenceTimeline("dodge",slide.ms,0,["evade"]))){body.cancelEscapeRoll();return false;}
  body.snatch(grab.item);reaching[id]=grab.item;
  body.suppressDodgeTravel();actor.play("dodge");
  movement.dodgeAway(actor.root,grab.dir,now,slide.ms,grab.meters,slide.profile);
  rollFacing={id,yaw:Math.atan2(grab.dir.x,grab.dir.z),ends:now+slide.ms};
  if(id==="hero"){defenceLockUntil=now+slide.ms;defenceShownAt.set("hero",now);}else enemyDefenceLockUntil=now+slide.ms;
  stamina.effort(id,"slide",SNATCH.slidePoints,now);
  combatLog.add(now,"move",id,`slides for its ${grab.item}: ${grab.meters.toFixed(2)} m in ${Math.round(slide.ms)} ms at ${mps.toFixed(1)} m/s`);
  return true;
}
/** Torn out of its hand by a blow. */
function disarm(id:Id,item:CarryItem,way:THREE.Vector3,why:string,now:number):boolean{
  const push=way.clone().setY(0);
  if(!bodyOf(id)?.letGo(item,push.lengthSq()>1e-6?push.setLength(1.3).setY(.9):new THREE.Vector3(0,.9,0)))return false;
  weaponsFrame(now);
  combatLog.add(now,"contact",id,`is disarmed: its ${item} is torn out of its hand (${why})`);
  notice(id==="hero"?"DISARMED · Pick it up, or switch weapon":"ENEMY DISARMED",id==="hero");
  if(id==="hero"){follow=null;weaponWish=null;}
  else{
    if(plans.enemy){movement.halt(enemy.root,now);enemyDropsPlan("its attack",now,"its weapon is gone");}
    // (Not before the weapon has come down: until then it lies nowhere.)
    enemyThinkAt=now+Math.max(900,enemyBrain.profile.perceptionDelayTicks);
  }
  return true;
}
/** It goes to its weapon and takes it up: bending down over it, or, running
 * at it, sliding by it. Whether there is one near enough. */
function fetchWeapon(now:number):boolean{
  const near=lyingNear("hero");
  if(!near)return false;
  const running=movement.speedOf(hero.root,now)>=SNATCH.slideMps;
  if(near.meters>(running?2.2:1)*PICK_UP.reachMeters)return false;
  fetching=now+(running?1800:2600);
  return true;
}
/** G: takes up its weapon where it is by it, else lets go of the one in hand. */
function handsAction(now:number):void{
  if(fetchWeapon(now))return;
  if(freeHands("hero",now)&&handsOf("hero")?.held!=="none")switchWeapon("hero","none",now,true);
}
/** What a switch draws: the one not in hand (or on its way to it). */
function otherWeapon():"bow"|"sword"{
  const hands=carries("hero")?handsOf("hero"):undefined;
  if(!hands)return bowEquipped("hero")?"sword":"bow";
  if(weaponWish)return weaponWish.to==="bow"?"sword":"bow";
  return hands.held==="melee"||hands.held==="none"&&hands.places.main!=="body"?"bow":"sword";
}
/** The two weapon buttons (DirectControls.quick). */
function weaponButtons(c:DirectControls):void{
  const hands=carries("hero")?handsOf("hero"):undefined,to=otherWeapon();
  c.quick(hands&&hands.places[to==="bow"?"bow":"main"]!=="body"?null:to,!!hands&&Object.values(hands.places).includes("ground"));
}
/** The button: only ever takes up. */
function pickUpAction(now:number):void{
  if(fetchWeapon(now))return;
  const near=lyingNear("hero");
  notice(near?`YOUR WEAPON IS ${near.meters.toFixed(0)} M AWAY`:"NOTHING OF YOURS TO PICK UP",true);
}
/** The hero this near, an opponent takes its weapon up on the move (m). */
const SNATCH_THREAT_METERS=4.5;
function enemyRollsForWeapon(at:THREE.Vector3,now:number):boolean{
  const body=bodyOf("enemy"),dir=at.clone().sub(enemy.root.position).setY(0);
  if(!body||dir.length()<1.1||mobility("enemy").speed<.8)return false;
  const run=rollAlong("enemy",dir.normalize(),TRAVERSAL.rollMps);
  if(!run?.grab||!fighterEvent(enemy,"defend",now,defenceTimeline("dodge",run.ms,DEFENCE_RECOVERY_MS,["evade"]))){body.cancelEscapeRoll();return false;}
  body.suppressDodgeTravel();enemy.play("dodge");
  movement.dodgeAway(enemy.root,run.dir,now,run.ms,run.meters,run.profile);
  rollFacing={id:"enemy",yaw:Math.atan2(run.dir.x,run.dir.z),ends:now+run.ms};
  enemyDefenceLockUntil=now+run.ms+DEFENCE_RECOVERY_MS;reaching.enemy=run.grab;
  combatLog.add(now,"move","enemy",`rolls for its ${run.grab}: ${run.meters.toFixed(2)} m in ${Math.round(run.ms)} ms`);
  return true;
}
/** An empty-handed opponent draws what it still carries, else goes for what
 * it lost. Whether its hands (or its legs) have it now. */
function enemyRearms(now:number):boolean{
  const hands=handsOf("enemy");
  if(!hands||!weaponsOut)return false;
  if(hands.busy)return true;
  if(hands.held!=="none"||!freeHands("enemy",now))return false;
  const far=movement.separation(enemy.root,hero.root)>5,ready=(["bow","main"] as const).filter(i=>hands.places[i]==="body");
  const draw=ready.find(i=>(i==="bow")===far)??ready[0];
  if(draw&&switchWeapon("enemy",draw==="bow"?"bow":"melee",now)){showEnemyIntent("DRAWS ITS WEAPON");return true;}
  const near=lyingNear("enemy");
  if(!near||near.meters>9)return false;
  // With the hero close it does not stop to bend down: it slides or dives by it.
  if(movement.separation(enemy.root,hero.root)<SNATCH_THREAT_METERS&&stamina.share("enemy")>WINDED.atShare&&(slideForWeapon("enemy",now)||enemyRollsForWeapon(near.at,now))){
    showEnemyIntent("GOES FOR ITS WEAPON");return true;
  }
  const go=walkToWeapon("enemy",near.at,now,Math.min(PURSUIT.runMps*mobility("enemy").speed,movement.limitsOf(enemy.root).topMps));
  if(!go){
    if(pickUpWeapon("enemy",near,now))showEnemyIntent("PICKS UP ITS WEAPON");
    return true;
  }
  if(!walkable(enemy.root.position,near.at,arenaBare))return false;
  if(fighters.enemy.state!=="moving"&&!fighterEvent(enemy,"move",now))return true;
  if(skinned(enemy)?.actionState!=="idle")enemy.play("idle");
  showEnemyIntent("GOES FOR ITS WEAPON");
  movement.drive(enemy.root,go,now);
  return true;
}
function changeWeapon(id: string): void {
  if (id !== "bow" && id !== "sword") return;
  const hands = carries("hero") ? handsOf("hero") : undefined;
  if (hands) {
    const now = labNow(), to = id === "bow" ? "bow" : "melee", main = id === "bow" ? "bow" : "main";
    if (hands.places[main] === "ground") { notice(`YOUR ${id.toUpperCase()} IS ON THE GROUND · pick it up first`, true); return; }
    if (!hands.places[main]) return;
    // Asked for again while the other is still on its way to its place: let go of.
    const again = hands.busy && Object.entries(hands.places).some(([i, at]) => at === "hand" && (i === "bow") !== (to === "bow"));
    if (hands.busy ? !again : hands.held === to) { weaponWish = null; return; }
    if (!isPlayerDecision() || !freeHands("hero", now) || now < defenceLockUntil) { weaponWish = {to: id, until: now + 700}; return; }
    weaponWish = null;
    if (!switchWeapon("hero", to, now, again)) return;
    if (needsEscape("hero", to === "bow") && !manual) escape(hero, enemy, now);
    lastMessage = "Drawing the " + session.catalog.equipment[id]!.label.toLowerCase() + ".";
    updateHud();
    return;
  }
  if (!isPlayerDecision()) return;
  try {
    session.equip("hero", id);
  } catch (error) {
    notice(error instanceof Error ? error.message : "Cannot equip weapon", true);
    updateHud();
    return;
  }
  if(heldDraw)strikeCancel("weapon switch");
  hero.equip(id);
  looseBow("hero", labNow());
  // Drawing a bow with a melee fighter close: step out of reach first.
  if (needsEscape("hero", id === "bow")) escape(hero, enemy, labNow());
  lastMessage = "Equipped " + session.catalog.equipment[id]!.label +
    ". Weapon ready.";
  sound.play("ui");
  updateHud();
}

/** Phase C: Energy recovers continuously; shown to one decimal. */
const energyText = (value: number): string => Number.isInteger(value) ? String(value) : value.toFixed(1);
let energyShownKey = "";
/** Phase C: the HUD follows Energy as it recovers (redrawn only when the
 * shown tenths change, not every frame). */
function resetMeter(): void {
  perfHistory.boundary();
  performancePanel.forgetFrame();
  combatLog.reanchor();
  meter.reset();
  display.clearPressure();
  wakeBudget.reset();air.setDetail(true);
  fpsDisplay.textContent = "Measuring FPS";
}
const performancePanel = new PerformancePanel(renderer, resetMeter, (frame, ms) => perfHistory.gpu(frame,ms));
function visibilityChanged():void {
  if(document.hidden)sound.stop();
  reanchorLabClock();
  drawClock.reset();
  resetMeter();
  drawPose.clear();
}
document.addEventListener("visibilitychange", visibilityChanged);
const adaptiveToggle = document.createElement("input");
adaptiveToggle.type = "checkbox";
adaptiveToggle.checked = labFixedStepMs() === null;
const adaptiveLabel = document.createElement("label");
adaptiveLabel.append(adaptiveToggle, "Adaptive effects, resolution and shadows");
document.querySelector("#contact-tools div")?.append(adaptiveLabel);
function resetQuality(): void {
  display.reset();
  resetMeter();
  applyQuality();
}
adaptiveToggle.onchange = resetQuality;
const combatDebug = document.createElement("pre");
const combatToggle = document.createElement("input");
combatToggle.type = "checkbox";
const debugLabel = document.createElement("label");
debugLabel.append(combatToggle, "Continuous combat");
document.querySelector("#contact-tools div")?.append(debugLabel);
combatDebug.hidden = true;
combatDebug.style.cssText = "position:fixed;top:15%;left:1%;background:#111d;color:white;padding:8px;z-index:40;pointer-events:none;font:12px monospace";
document.body.append(combatDebug);
combatToggle.onchange = () => { combatDebug.hidden = !combatToggle.checked; };
function energyFrame(render: boolean): void {
  if (render && combatToggle.checked) {
    combatDebug.textContent = (background ? "Simultaneous strikes" : "Continuous combat") + "\n" +
      "Goal " + commandDeck.goal + " / " + commandDeck.selectedMoveId + "   AI " +
      (plannedEnemyDefense?.technique ?? enemyBrain.trace?.scores[0]?.detail ?? "observing") + "\n" +
      (["hero","enemy"] as const).map(id => {
        const a = session.state.actors[id]!, p = session.strike(id);
        const left = Math.max(0, Math.ceil((a.readyAtTick ?? 0) - labNow()));
        const reason = p ? "committed " + p.moveId : left ? "recovery " + left + "ms" :
          plans[id] ? "moving" : fighterAvailable(id) ? "ready" : "busy";
        const denied = session.catalog.equipment[a.equippedId]!.attackMoveIds.flatMap(move => {
        if (session.cost(id, move) > a.resource) return [move + ": Energy"];
        if ((a.moveReadyAtTick?.[move] ?? 0) > labNow()) return [move + ": cooldown"];
        if (session.catalog.attacks[move]!.engageRangeMeters < movement.separation(hero.root,enemy.root)) return [move + ": range"];
        return [];
      });
      return id + " " + fighters[id].state + " " + reason + "  Energy " + a.resource.toFixed(2) + "/" + a.maxResource +
          "  spent " + (session.spent[id] ?? 0) + "  regen " + (session.regained[id] ?? 0).toFixed(2) +
          "  incoming " + (session.strike(id === "hero" ? "enemy" : "hero")?.moveId ?? "-") + "\n" + denied.join(", ");
      }).join("\n");
  }
  if (!session.continuous) return;
  const key = Math.floor(session.state.actors.hero!.resource * 10) + "/" + Math.floor(session.state.actors.enemy!.resource * 10);
  if (key !== energyShownKey) { energyShownKey = key; updateHud(); }
}
function chooseHeroStance(which: 0 | 1 = 0): void {
  // Phase C: a stance is a behaviour taken at any time; nothing ends.
  if (session.state.phase === "complete") return;
  const offer = stanceOffer("hero"), chosen = offer[which];
  if (stances.hero === chosen) return;
  stances.hero = chosen;
  runtimeGuard.record(labNow(), "player-input", "stance " + chosen);
  combatLog.add(labNow(), "stance", "hero", `takes its stance: ${STANCES[chosen].label} (offered ${offer.map(o => STANCES[o].label).join(" / ")}): ${STANCES[chosen].does}`);
  lastMessage = STANCES[chosen].label + ".";
  updateHud();
}

function reset(): void {
  binding.reset();bindUI.hide();
  opponentContact.reset();
  Object.assign(wallContacts,{bodyPeakMm:0,limbs:0,props:0});
  counterSweep=null;staggerAfterRoll={hero:null,enemy:null};timesDown={hero:0,enemy:0};timesStuck={hero:0,enemy:0};stuck=null;
  heroHitVolumes.untouchable=enemyHitVolumes.untouchable=false;
  if(controls){
    controls.clear();
    preparing=null; follow=null; lastCut="";
    airUntil=evadeUntil=chainUntil=0;airborne=falling.hero=falling.enemy=limpSeen.hero=limpSeen.enemy=null;slippedAt.hero=slippedAt.enemy=0;groundedAt=0;groundStruckAt=-Infinity;evadeWish=null;sprinting=false;
    guardKey="";controls.pitch=.16;controls.mode="assist";
  }
  stagingCapture = false;
  energyShownKey = "";
  choreography.cancel();
  background?.choreography.cancel();
  background = null;
  choreography = new SequencePlayer<CombatCue>();
  commandDeck.reset(); nextIntentRefresh = 0;
  plans.hero = plans.enemy = null; enemyThinkAt = 0; advantage = null; wasFloored.hero = wasFloored.enemy = false; enemyStanceOfferKey = ""; decisionOpen = false; rollFacing = null; turnVelocity.hero = turnVelocity.enemy = 0; defenceSlowmoAt = null; rollWay.hero = rollWay.enemy = null; shortStepEnds.hero = shortStepEnds.enemy = null; lastSwing.hero = lastSwing.enemy = null; rolledOpening = null; rollRise = null; turnHeld = null; rollCounterQueued = false;
  dodgeFrom.hero = dodgeFrom.enemy = null; kneelSeen.hero = kneelSeen.enemy = false; lowSwings.hero = {count:0,at:-Infinity}; lowSwings.enemy = {count:0,at:-Infinity};
  bodyEffects.hero = freshBodyEffects(); bodyEffects.enemy = freshBodyEffects();
  strike.cancel(); heldDraw = null; heldDrawShownAt = null; armedBeat = null; swingHeld = false; heroAimSince = null; enemyBeat = null;
  runtimeFault=false;
  runtimeFaultPanel.hidden=true;
  runtimeGuard.reset();
  combatLog.reset();
  perfHistory.reset();
  pacing.reset();
  warmup.reset();
  poseProbe.reset();
  drawPose.clear();
  resetMeter();
  defenseBuffer.clear();
  // A new encounter: its own invariant count (and placing the fighters is
  // not a speed), and its own review lists.
  invariants.reset();
  violationsLast = 0;
  feelContacts.length = 0;
  feelDefences.length = 0;
  lastStrikePlan = null;
  runUps.clear();
  chargePlans.clear();
  carriedSpeed.clear();
  lastArrowLandedAt = -Infinity;
  afterMissClose = null;
  missPin = null;
  backingUntil.hero = backingUntil.enemy = 0;
  bladeChain.hero = bladeChain.enemy = null;
  strideDodgeUntil.hero = strideDodgeUntil.enemy = -Infinity; strideSteps.hero = strideSteps.enemy = null;
  spacingLookAt.hero = spacingLookAt.enemy = -Infinity; opponentWasMoving.hero = opponentWasMoving.enemy = false;
  tooTiredToPress.hero = tooTiredToPress.enemy = false;
  press = null; pressQueued = null; committedOpening = null; archerIdle = null;
  reflexKey = "";
  exposedWatch = {key: "", since: null, offered: false};
  reactionChecks.length = 0;
  blowTravel = null;
  swingMeters=freshMeters();
  expectedClips.clear();
  choreography.cancel();
  director.resetAccents();
  chargedShotTick=undefined;
  air.clear();contactPose.clear();
  effects.clear();blood.clear();
  sound.stop();
  projectiles.clear();
  surfaceMarks.clear();
  incomingProjectileId = null;
  interceptorProjectileId = null;
  followthroughAim = null;
  pendingInterceptRelease=null;
  impactDirector.clear();
  visualFeedback.reset();
  footfalls.hero.reset();footfalls.enemy.reset();footDust.reset();bodyImpacts.hero.reset();bodyImpacts.enemy.reset();woundAt=null;
  // C6.6: a new encounter starts from the starting places, not where the
  // last one ended.
  placeAtStart();
  if(controls)controls.yaw=targetYaw();
  spacing.reset();
  fighters.hero.reset(labNow());
  fighters.enemy.reset(labNow());
  if (skinnedActors) {
    // A new opponent every encounter (C6.6 phase A).
    opponentSeed = opponentSeeds();
    opponent = rollOpponent(opponentSeed);
    skinned(enemy)?.restyle(opponent, opponentSeed);
    skinned(hero)?.resetFight();
  }
  session.reset();
  bossPhases = opponentPhases();
  shotSnapshot = null;
  aimCursor.recenter();
  hoveredRegion = null;
  pendingSpatialImpact = null;
  impactWorldPoint = null;
  encounterIndex++;
  bowReady.hero.loose();bowReady.enemy.loose();
  // Every encounter starts clean (owner, 15 Dec): the fight's own state
  // below; only reusable assets (loaded clips, fitted props, the scene)
  // carry over. tests/fight-reset.test.ts keeps this list complete.
  afterDodgeSpacing = null; aimedMoveChosen = false; arrowTargetAtShot = null; shotAim = null; markWasBlocked = false; shotReleaseMs = null;
  contactKey = ""; currentStrikeKey = ""; lastTellKey = ""; staminaSwing.hero = staminaSwing.enemy = -1;
  counterRefusalSaid = ""; counterWindowSeen = null; enemyCounterAt = null; heroCounterWas = ""; heroQueueWasOpen = "";
  defenceLockUntil = -Infinity; enemyDefenceLockUntil = -Infinity; enemyPauseUntil = 0;
  feelAt = -Infinity; feelLast = undefined; feintRecheck = null; heroChaseSince = null; stances.hero = stances.enemy = null; tooTiredToKeep.hero = tooTiredToKeep.enemy = false; heroWasRecovering = false;
  lastClashTick = 0; lastHitWeight = null; strikeAim = null;
  sweep = freshSweep(); sweepContactGap = null; trackNote = freshTrackNote(); trackedStrikes = 0;
  bodyRadiiAt = -Infinity; strayState = straySeed();
  enemyBrain = newEnemyBrain();
  stamina = newStamina();
  efforts=freshEfforts();
  freeSwingTick=null;
  wounds={hero:new BodyWounds(),enemy:new BodyWounds()};
  perceivedHitKey = null;
  plannedEnemyDefense = null;
  enemyIntent = "OBSERVING";
  pickingUp.hero=pickingUp.enemy=reaching.hero=reaching.enemy=null;weaponWish=null;strikeWaits=null;fetching=null;weaponsOut=false;
  hero.equip("bow");
  enemy.equip(enemyStartWeapon());
  hero.play("idle");
  enemy.play("idle");
  feedback.classList.remove("visible");
  noticeUntil = 0;
  lastMessage = (skinnedActors ? "Your opponent: " + opponentTitle() + ". " : "") +
    "Choose a move. Energy and actions determine whether you may continue.";
  if (skinnedActors) {
    // The new opponent's body is being built: cover the arena until it is.
    charactersWaitSince = labNow();
    announceOpponent = true;
    loadingText.textContent = "A NEW OPPONENT APPROACHES";
    loading.classList.remove("hidden");
    setPhase("intro", "intro");
    return;
  }
  loading.classList.add("hidden");
  setPhase("choice", "decision");
}

/** Phase 4: a blow's tail: it resolved (nothing pending, no counter), only
 * the presentation's recovery is left (the camera settling). The fighters
 * move between actions here as in a decision. */
function blowTail(): boolean {
  // (Not once the fight is decided: the fallen fighter must not walk.)
  return presentation === "reaction" && !session.state.pending && !session.state.pendingCounter &&
    session.state.phase !== "complete" && (session.state.actors.hero?.hp ?? 0) > 0 &&
    (session.state.actors.enemy?.hp ?? 0) > 0;
}
/** Three compiles hidden meshes too. Submit once after both actors arrive,
 * including hidden effect materials, without changing gameplay visibility. */
function compileArena():Promise<unknown> {
  scene.updateMatrixWorld(true);
  return renderer.compileAsync(scene,camera);
}
/** Dead: it goes on with the speed it has (`had`, m/s), and only the ground
 * stops it. */
function fallsDead(id:Id,had:THREE.Vector3,now:number,how:string):void{
  const target=id==="hero"?hero:enemy;
  if(had.length()>.2)movement.carry(target.root,had,now,DEAD_WEIGHT.ms,had.length()*DEAD_WEIGHT.seconds,DEAD_WEIGHT.profile);
  fighterEvent(target,"defeat",now);
  target.play("defeat");
  const death=skinned(target)?.lastDeath;
  combatLog.add(now,"fighter",id,"falls "+how+(death?
    ` (${death.clip}: struck ${death.push.z>0?"from behind":"from the front"} in the ${death.region??"body"}, ${death.weight??"light"})`:""));
}
/** A weapon stuck in the other's body (combat/StuckWeapon). */
interface Stuck{
  readonly by:Id;readonly region:string;readonly kills:boolean;readonly edge:Edge;readonly at:number;
  /** Where the wound is: on the bone that carries it, and the way out. */
  readonly skin:SkinContact;readonly wound:THREE.Vector3;
  tugged:boolean;kicks:boolean;
  /** The foot against the body: where, and that it is there. */
  brace:SkinContact|null;braced:boolean;
  /** Out, it is over then (ms). */
  endsAt:number|null;
  /** The fight went on meanwhile, and waits for it. */
  waits:boolean;
}
/** `?stuck=1`: every blow of an edge or a point into the trunk sticks, and
 * into the head near the end (reviews). */
const forcedStuck=labQuery.get("stuck")==="1";
/** Whether the blade that struck now stays in: from here both are held, until
 * the one has pulled it out of the other (stuckFrame). */
function staysIn(hit:DamageBreakdown,mark:{skin:SkinContact;kind:WoundKind},way:THREE.Vector3,now:number):boolean{
  const by:Id=hit.attackerId==="hero"?"hero":"enemy",foe:Id=by==="hero"?"enemy":"hero",body=bodyOf(by),target=session.state.actors[foe]!;
  if(!body||mark.kind==="bruise"||session.strike(by)||session.strike(foe)||session.state.counterWindow?.actorId===foe||binding.tracking||
    falling[by]||falling[foe]||by==="hero"&&airborne||foe==="enemy"&&bossFight())return false;
  const {chance,kills}=sticking({edge:mark.kind,region:hit.actualRegionId,share:forcedStuck?1:hit.finalDamage/target.maxHp,left:target.hp/target.maxHp,
    spill:forcedStuck?1:spilled[foe],before:forcedStuck?0:timesStuck[by]});
  if(!chance||!forcedStuck&&strayRandom()>=chance)return false;
  if(!body.catchWeapon(mark.skin,way,STUCK.depth[mark.kind],mark.kind==="stab",STUCK.shift))return false;
  timesStuck[by]++;
  // (It cannot follow up on a blow that holds its weapon.)
  if(session.state.counterWindow)session.state={...session.state,counterWindow:null};
  stuck={by,region:hit.actualRegionId!,kills,edge:mark.kind,at:now,skin:mark.skin,wound:mark.skin.bone.worldToLocal(mark.skin.point.clone()),
    tugged:false,kicks:false,brace:null,braced:false,endsAt:null,waits:false};
  for(const id of ["hero","enemy"] as const){
    movement.halt((id==="hero"?hero:enemy).root,now);
    if(plans[id])if(id==="enemy")enemyDropsPlan("its attack",now,"a weapon is stuck");else plans.hero=null;
  }
  bodyEffects[foe].staggerUntil=Math.max(bodyEffects[foe].staggerUntil,now+STUCK.kickMs+STUCK.pullMs);
  if(by==="hero"){follow=null;weaponWish=null;}
  combatLog.add(now,"contact",by,`its ${weaponSide(by).weapon} stays in the ${foe}'s ${hit.actualRegionId} (${mark.kind}${kills?", the last blow":""})`);
  notice(by==="hero"?"WEAPON STUCK · PULLING IT OUT":"ITS WEAPON IS STUCK IN YOU",by!=="hero");
  return true;
}
/** Pulls at it, puts a foot against the other for support, and pulls it out
 * by force. */
function stuckFrame(now:number):void{
  const s=stuck;
  if(!s)return;
  const foe:Id=s.by==="hero"?"enemy":"hero",attacker=s.by==="hero"?hero:enemy,target=foe==="hero"?hero:enemy;
  const body=skinned(attacker)!,other=skinned(target)!;
  const way=target.root.position.clone().sub(attacker.root.position).setY(0).normalize();
  if(s.endsAt!==null){
    if(now<s.endsAt)return;
    stuck=null;
    if(s.waits)resumeCombat(now);
    return;
  }
  const spoiled=falling.hero||falling.enemy||body.limp||other.limp||!body.weaponCaught;
  if(!s.kicks&&!spoiled){
    s.kicks=true;
    const sequence={durationMs:STUCK.kickMs+STUCK.afterMs,cues:[{type:"melee_impact",atMs:STUCK.kickMs}]},move=session.catalog.attacks[s.by==="hero"?"kick":"rakshasa_kick"];
    // Up to it at once, to where the kick reaches: the hilt is in its hand.
    const reach=move?.reachMeters??1.4,shape=targetBody(target),kick=resolveIntent(attacker,target,move,"rapid_melee",shape,now),timing=motionTiming(sequence);
    const plan=(meters:number)=>body.planStrike("rapid_melee",timing,meters,reach,STUCK.stepMs,shape,kick);
    const stop=plan(movement.separation(attacker.root,target.root))?.stopMeters;
    if(stop!==undefined){plan(stop);movement.approach(attacker.root,target.root,stop,now,STUCK.stepMs);}
    fighterEvent(attacker,"attack",now,attackTimeline("pull-free",[STUCK.kickMs],sequence.durationMs+STUCK.pullMs,["melee"]));
    attacker.play("rapid_melee",timing);
  }
  if(!s.tugged&&now>=s.at+STUCK.tugMs){
    s.tugged=true;
    const back={x:-way.x,z:-way.z};
    body.jolt(back,9);other.jolt(back,7);
  }
  s.skin.bone.updateWorldMatrix(true,false);
  const at=s.skin.bone.localToWorld(s.wound.clone());
  if(!spoiled){
    const pull=pulling(now-s.at),foot=body.kickingFoot();
    if(pull.foot>0&&!s.brace&&foot)s.brace=other.bracePoint(foot.tip,at);
    body.pullWeapon(pull.out*(STUCK.depth[s.edge]+STUCK.clear),s.brace,pull.foot);
    if(!s.braced&&now>=s.at+STUCK.kickMs){
      // The foot is on it: it pushes, the arms and the back pull.
      s.braced=true;
      other.jolt(way,6);body.jolt({x:-way.x,z:-way.z},8);
      effects.impact(bodyMaterial("kick",false,false),foot?.tip??at,way,.35,now,quality==="low","hit");
      combatLog.add(now,"contact",s.by,`puts a foot against the ${foe} and pulls`);
    }
    if(now<s.at+STUCK.kickMs+STUCK.pullMs)return;
  }
  body.freeWeapon();body.jolt({x:-way.x,z:-way.z},7);
  s.endsAt=now+STUCK.afterMs;
  const actor=session.state.actors[foe]!,normal=way.clone().negate().setY(.35).normalize();
  blood.spray(at,normal.clone().multiplyScalar(3),normal,STUCK.tearSpill,now,quality==="low");
  effects.mist(at,normal.clone().multiplyScalar(1.2),STUCK.tearSpill,now);
  director.impact(.16,.2);
  const harm=Math.min(actor.hp,s.kills?actor.hp:Math.max(1,Math.round(actor.maxHp*STUCK.tears)));
  if(harm>0)session.suffer(foe,harm);
  updateHud();
  const dead=session.state.actors[foe]!.hp<=0;
  combatLog.add(now,"contact",s.by,`${spoiled?"its weapon is torn loose from":"pulls its weapon out of"} the ${foe} after ${Math.round(now-s.at)} ms: ${harm} more harm, hp ${foe} ${session.state.actors[foe]!.hp}`);
  if(other.limp||other.floored||fsm(target).state==="down")return;
  const blow={x:way.x,z:way.z};
  other.hitFrom(blow,s.region);other.hitWeight("heavy");
  if(!reduceMotion)other.flash(HIT_FLASH.strength.heavy);
  movement.halt(target.root,now);
  if(dead){
    if(!slowmoOff){const c=IMPACT_SLOWMO.finishingBlow;labSlowMotion(c.scale,c.ms+110,c.easeMs,110);}
    fallsDead(foe,way.clone().multiplyScalar(STUCK.sends),now,"as the weapon comes out");
    return;
  }
  // On its own feet, back the way the foot sends it, if there is room.
  const step=other.stepReaction(),back=new THREE.Vector3(0,0,-1).applyQuaternion(target.root.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
  const free=step?openGround(back,step.meters,false,target):0;
  if(step&&free<step.meters*STEP_ROOM_SHARE)other.dropStepReaction();
  fighterEvent(target,"hit",now,reactionTimeline("heavy"));
  target.play("hit_heavy");
  if(step&&other.stepTaken)movement.carry(target.root,back,now,step.ms,Math.min(step.meters,free),step.profile);
}
/** How far a blow jolts a body lying on the ground (deg). */
const LYING_JOLT_DEG:Readonly<Record<HitWeight,number>>={flinch:5,light:9,heavy:15};
/** One contact event controls presentation. Authors select effects by ID. */
function presentConfirmedHit(
  breakdown:DamageBreakdown,
  spatial:SpatialImpact|null,
  projectileId:string|null,
  now:number,
  interruption?:ReactionResolution["outcome"]["interruption"],
):void {
  const eventId=[breakdown.attackerId,projectileId??sweep.key,breakdown.hitId,session.state.turn,"body"].join("/");
  if(!impactDirector.claim(eventId))return;
  const isHero=breakdown.defenderId==="hero";
  if(isHero && breakdown.finalDamage>0){
    // A bow's hold outlives the blow: still held, it draws again once the body is free.
    if(evadeWish?.late)evadeWish=null;
    if(controls){preparing=bowEquipped("hero")&&preparing!==null?now:null;follow=null;lastCut=""}
    if(heldDraw)strikeCancel("hit");
  }
  runtimeGuard.record(now,"damage",breakdown.moveId+" / "+breakdown.defenderId+
    " / "+breakdown.finalDamage+" / "+(breakdown.actualRegionId??"none"));
  const target=isHero?hero:enemy;
  if(spatial)targetPoint.copy(spatial.impactPoint);
  else{
    target.root.getWorldPosition(targetPoint);
    targetPoint.y+=chestHeight(target,1.65);
  }
  if(breakdown.attackerId==="hero" && breakdown.offenseGrade && breakdown.offenseGrade!=="miss")
    runtimeGuard.record(now,"rhythm-hit",breakdown.offenseGrade+" x"+breakdown.offenseMultiplier);
  const kind=breakdown.critical?"critical":
    breakdown.reasons.some(reason=>reason.startsWith("armor:"))?"armor":
    breakdown.reasons.includes("weak_point")?"weakpoint":"hit";
  visualFeedback.emit(kind,targetPoint,now,breakdown.finalDamage,isHero);
  const region=breakdown.actualRegionId;
  // Hit-stun and super-armour (combat/HitReactions): the blow's weight
  // decides flinch, hit or stagger; an armoured boss keeps its footing.
  // Phase 4: a blow carried out of a run lands harder (the same for both
  // fighters): a heavy hit from RUN_UP_CONFIG.heavyAboveMps, unless the
  // target's super-armour holds it to a flinch.
  const attackerBody=breakdown.attackerId==="hero"?hero:enemy;
  const {weight:forceWeight,momentum}=hitForce(breakdown,target,attackerBody);
  const weight=interruption?.weight??forceWeight;
  if(interruption)combatLog.add(now,"reaction",isHero?"hero":"enemy",
    `${interruption.moveId} ${interruption.result} on ${breakdown.moveId} (${weight})`);
  if(breakdown.finalDamage>0)breakDraw(isHero?"hero":"enemy",now,weight);
  // Hit in a dodge (owner, 24 Dec: a roll cut to a standing hurt pose in one
  // frame): a light blow is shown over the dodge, which plays on; a heavy one
  // staggers a body on its feet at once, one in the air as it lands, and breaks
  // a roll into a tumble (combat/Knockdown).
  const dodgeBody=(session.state.actors[breakdown.defenderId]?.hp??1)>0?skinned(target)?.dodgeBody??null:null;
  // On the ground already, a blow jolts it where it lies: the fall and the
  // getting up go on.
  const lies=fsm(target).state==="floored"&&(session.state.actors[breakdown.defenderId]?.hp??1)>0;
  const rides=dodgeBody!==null&&(weight!=="heavy"||dodgeBody==="in_air"||
    dodgeBody==="rolling"&&!mayFall(isHero?"hero":"enemy"));
  skinned(target)?.hitWeight(rides?"flinch":weight);
  // Phase 6: the blow's direction (the blade's travel or the arrow's
  // flight, swung off the line between the fighters): the reaction clip,
  // the torso's kick and the knockback follow it.
  const melee=session.catalog.attacks[breakdown.moveId]?.delivery==="melee_contact";
  const landed=melee?landedBlow(breakdown.attackerId==="hero"?"hero":"enemy"):null;
  const travel=melee?landed?.velocity??null:
    spatial?.velocity&&spatial.velocity.lengthSq()>1e-6?spatial.velocity:null;
  const kicked=session.catalog.attacks[breakdown.moveId]?.intent==="kick";
  const weapon=!melee?"bow":kicked?"kick":weaponSide(breakdown.attackerId==="hero"?"hero":"enemy").weapon;
  if(weight!=="flinch"||breakdown.critical)holdContact(now,weapon,false,weight==="heavy"||breakdown.critical);
  director.accent(weapon.endsWith("-axe"),!melee&&breakdown.critical);
  const material=bodyMaterial(weapon,!melee,breakdown.reasons.some(r=>r.startsWith("armor:")));
  if(weapon.endsWith("-axe"))sound.chop();
  const mark=skinnedActors?markWound(target,breakdown,weapon,targetPoint,travel?new THREE.Vector3(travel.x,travel.y,travel.z):null,projectileId,now):null;
  if(!skinnedActors&&material==="cut"&&region&&travel){
    const surface=(isHero?heroHitVolumes:enemyHitVolumes).surfaceAt(region,targetPoint);
    if(surface)surfaceMarks.add("slash",{...surface,tangent:new THREE.Vector3(travel.x,travel.y,travel.z)});
  }
  if(!reduceMotion&&weight==="heavy"&&weapon!=="kick"&&isBlunt(weapon as Striker)){
    try{
      const pad=navigator.getGamepads?.().find(p=>p?.connected&&p.vibrationActuator);
      void pad?.vibrationActuator.playEffect("dual-rumble",{duration:95,strongMagnitude:.65,weakMagnitude:.25}).catch(()=>{});
    }catch{/* A sandboxed page can deny Gamepad access. */}
  }
  effects.impact(material,targetPoint,travel?new THREE.Vector3(travel.x,travel.y,travel.z):
    target.root.position.clone().sub(attackerBody.root.position),(weight==="heavy"?1:.64)*(landed?.drive??1),now,quality==="low",weight==="heavy"&&melee?"heavy":"hit");
  const blow=skinnedActors&&!legacyMotion?blowDirection({x:attackerBody.root.position.x,z:attackerBody.root.position.z},
    {x:target.root.position.x,z:target.root.position.z},travel?{x:travel.x,z:travel.z}:null):null;
  if(blow)skinned(target)?.hitFrom(blow,region);
  // Deep enough, its blade may stay in the wound: both are held by it then.
  const holds=mark&&melee&&!kicked&&!rides&&!lies&&weight!=="flinch"&&interruption?.result!=="continued"&&
    staysIn(breakdown,mark,travel?new THREE.Vector3(travel.x,travel.y,travel.z):new THREE.Vector3(),now);
  if(skinnedActors&&!legacyMotion){

    // Phase 6: the struck body glows; the camera is jolted along the blow.
    const flash=HIT_FLASH.strength[weight]*(breakdown.critical?1.25:1);
    if(!reduceMotion)skinned(target)?.flash(flash);
    const share=melee?1:RANGED_FEEL_SHARE;
    const punch=CAMERA_PUNCH.meters[weight]*share*(breakdown.critical?1.3:1);
    if(blow)director.punch(blow,punch,CAMERA_PUNCH.decay);
    // A blade landing on armour bounces: the attacker is shoved back, its
    // torso jolted (the same for both fighters).
    const armoured=melee&&breakdown.reasons.some(r=>r.startsWith("armor:"));
    if(armoured){
      const back={x:attackerBody.root.position.x-target.root.position.x,z:attackerBody.root.position.z-target.root.position.z};
      // Physics stage 2: the bounce is in the arms and torso; the feet
      // stay where they are (it slid the attacker 0.18 m in 0.2 s before).
      skinned(attackerBody)?.jolt(back,ARMOUR_RECOIL.deg);
    }
    combatLog.add(now,"reaction",isHero?"hero":"enemy",`impact: flash ${flash.toFixed(2)}, sound ${weight} ${material}`+
      (blow?`, camera punch ${punch.toFixed(3)} m along the blow`:"")+(armoured?`, the ${breakdown.attackerId}'s ${kicked?"kick":"blade"} bounces off armour (its torso jolted ${ARMOUR_RECOIL.deg} deg)`:""));
    // A finishing blow slows the fight for a moment (game time).
    const defenderHp=session.state.actors[breakdown.defenderId]?.hp;
    if(!slowmoOff&&!holds&&defenderHp!==undefined&&defenderHp<=0){
      const c=IMPACT_SLOWMO.finishingBlow;
      labSlowMotion(c.scale,c.ms+110,c.easeMs,110);
      combatLog.add(now,"camera",breakdown.attackerId,`finishing blow slow motion x${c.scale} for ${c.ms} ms of game time`);
    }
  }
  lastHitWeight = {who: target === hero ? "hero" : "enemy", weight, moveId: breakdown.moveId};
  // Physics stage 2: the blow as an impulse on the struck body's mass and
  // balance (combat/BodyImpact). Absorbed: the reaction plays in place, the
  // feet planted. Over the absorb limit: the stepping reaction, its own feet
  // carrying the body back. Super-armour (a flinch) keeps its footing.
  const shove=skinnedActors&&!legacyMotion?blowShove(breakdown,attackerBody,target,forceWeight,momentum):null;
  const lethal=!holds&&skinnedActors&&!legacyMotion&&(session.state.actors[breakdown.defenderId]?.hp??1)<=0;
  // Before the blow stops it: a fall carries the speed the body has.
  const fall=weight==="heavy"&&!holds&&!lethal&&!rides&&!lies&&interruption?.result!=="continued"?
    knockedDown(target,blow,region,dodgeBody==="rolling",shove?.impact):null;
  // A blow stops what the struck body was doing on its feet (a run, a
  // step): it brakes from the speed it has (before, the knockback replaced
  // the move; taken on planted feet, a charge ran on through the hit).
  const had=movement.velocityOf(target.root).setY(0);
  if(shove&&!rides&&!lies&&!fall&&interruption?.result!=="continued"){const act=movement.activity(target.root);if(act&&act!=="carried")movement.halt(target.root,now);}
  // Owner (15 Dec): the killing blow is the fall itself: the body goes down
  // on it (it reacted, stood, and only fell ~0.75 s later, as the turn ended).
  // (A body on the move brakes and stumbles on its own running legs: the
  // stepping reaction starts from a stand.)
  const running=shove?.impact.kind==="step"&&movement.speedOf(target.root,now)>1;
  let stepCurve=!lethal&&!holds&&!rides&&!lies&&!fall&&!running&&shove&&shove.impact.kind!=="absorb"&&weight!=="flinch"?skinned(target)?.stepReaction()??null:null;
  let noRoom=false;
  if(stepCurve&&shove){
    const back=new THREE.Vector3(0,0,-1).applyQuaternion(target.root.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
    const room=rayToCircle(target.root.position,back,OUTSKIRTS.radius-DODGE_EDGE_METERS);
    if(room<stepCurve.meters*shove.impact.stepShare*STEP_ROOM_SHARE){skinned(target)?.dropStepReaction();stepCurve=null;noRoom=true;}
  }
  if (lethal) {
    // Dead weight: it goes on with the speed it had and what the blow gave
    // it, and only the ground stops it (LabRagdoll, once it is down).
    if(blow&&shove)had.add(new THREE.Vector3(blow.x,0,blow.z).normalize().multiplyScalar(shove.impact.deltaMps));
    movement.halt(target.root,now);
    fallsDead(isHero?"hero":"enemy",had,now,"on the killing blow");
  } else if (fall) {
    const who=isHero?"hero":"enemy";
    timesDown[who]++;
    fighterEvent(target,"knockdown",now,reactionTimeline("heavy"));
    target.play("hit_heavy");
    movement.carry(target.root,fall.dir,now,fall.ms,fall.meters,fall.profile);
    if(isHero){airUntil=now;evadeWish=null;}
    combatLog.add(now,"reaction",who,`knocked down (${fall.id}: ${fall.why}): ${fall.clipId} from ${fall.fromSeconds.toFixed(2)} s, `+
      `${fall.meters.toFixed(2)} m over ${Math.round(fall.ms)} ms, down in ${Math.round(fall.landsMs)} ms, up by ${fall.getUp} in ${Math.round(fall.upMs)} ms (${Math.round(fall.vigour*100)}% left in it)`);
  } else if (stepCurve) {
    fighterEvent(target, "hit", now, reactionTimeline("heavy"));
    target.play("hit_heavy");
  } else if (lies) {
    if(blow)skinned(target)?.jolt(blow,LYING_JOLT_DEG[weight]);
    combatLog.add(now,"reaction",isHero?"hero":"enemy",`struck on the ground (${weight})`);
  } else if (weight === "flinch" || rides) {
    // The upper body flinches; the fighter's state does not change.
    target.play("hit");
    if(rides){
      if(weight==="heavy")staggerAfterRoll[isHero?"hero":"enemy"]={blow,region};
      combatLog.add(now,"reaction",isHero?"hero":"enemy",`struck in its dodge (${weight}, ${(dodgeBody??"").replace("_"," ")}): the dodge plays on`+
        (weight==="heavy"?", it staggers as it comes down":""));
    }
  } else {
  fighterEvent(target, "hit", now, reactionTimeline(weight));
  target.play(weight==="heavy"?"hit_heavy":
    region==="head"?"hit_head":
    region==="right_arm"||region==="left_arm"?"hit_arm":"hit");
  }
  {
    const r=skinned(target)?.lastReaction;
    const who=isHero?"hero":"enemy";
    if(blow&&r){
      const deg=(f:Flat)=>Math.round(Math.atan2(f.x,f.z)*180/Math.PI);
      combatLog.add(now,"reaction",who,`${weight} ${region??"body"} hit from ${travel?(melee?(session.catalog.attacks[breakdown.moveId]?.intent==="kick"?"the kick's travel":"the blade's travel"):"the arrow's flight"):"the line"}: `+
        `${r.clip} leans ${deg(r.lean)} deg, the blow pushes ${deg(r.push)} deg (own frame; 0 ahead, 90 left), `+
        `${angleDeg(r.lean,r.push).toFixed(0)} deg apart (score ${r.score})`);
    }
    if(blow)reactionChecks.push({who,at:now,from:target.root.position.clone(),dir:blow});
  }
  const move=session.catalog.attacks[breakdown.moveId];
  const feel=move?.delivery==="melee_contact" ? presentationForAttack(move).feel : null;
  // Contact pose is applied only at draw time.
  const attacker=breakdown.attackerId==="hero"?hero:enemy;
  const impact=IMPACT_FEEL[weight];
  const share=feel?1:RANGED_FEEL_SHARE;
  if(feel){
    director.impact(feel.cameraShake+impact.shake+(breakdown.critical?.03:0),feel.cameraFocus);
  }else{
    director.impact((breakdown.critical?.23:isHero?.15:.12)+impact.shake*share);
  }
  if(skinnedActors&&!legacyMotion&&shove){
    const who=isHero?"hero":"enemy";
    const body=skinned(target);
    const i=shove.impact;
    let moved="";
    if(stepCurve&&body?.stepTaken){
      // Back the way its feet go (the clip steps straight back from its facing).
      const back=new THREE.Vector3(0,0,-1).applyQuaternion(target.root.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
      const room=rayToCircle(target.root.position,back,OUTSKIRTS.radius-DODGE_EDGE_METERS);
      const meters=Math.min(stepCurve.meters*i.stepShare,room);
      movement.carry(target.root,back,now,stepCurve.ms,meters,stepCurve.profile);
      const off=blow?Math.round(angleDeg({x:back.x,z:back.z},blow)):null;
      moved=`; steps back ${meters.toFixed(2)} m over ${Math.round(stepCurve.ms)} ms on ${STEP_REACTION_ID}'s own feet`+
        (meters<stepCurve.meters*i.stepShare-.01?" (arena edge)":"")+(off!==null?`, ${off} deg off the blow`:"")+
        (i.kind==="down"?"; the most it can step out of":"");
    }else if(i.kind!=="absorb")moved=weight==="flinch"?"; super-armour keeps its footing":lethal?`; carried ${(had.length()*DEAD_WEIGHT.seconds).toFixed(2)} m as it falls`:
      fall?"; goes down":running||rides?"; taken on the move":noRoom?"; no room behind it to step (arena edge): taken in place":"; no stepping clip loaded, taken in place";
    combatLog.add(now,"move",who,`blow ${shove.what}: impulse ${i.impulse.toFixed(0)} N s, `+
      `${i.deltaMps.toFixed(2)} m/s on ${shove.massKg.toFixed(0)} kg (absorbs ${shove.absorbMps.toFixed(2)}, steps under ${shove.stepMps.toFixed(2)}): `+
      `${i.kind==="absorb"?"taken on planted feet":i.kind}`+moved);
  }
  // The arm that holds it, badly hurt and struck hard, lets it go.
  if(weight==="heavy"&&!lethal&&!holds&&blow&&region?.endsWith("_arm")){
    const who=isHero?"hero":"enemy",side=region.startsWith("left")?"left":"right",places=handsOf(who)?.places,holds=bodyOf(who);
    const item=places&&(["main","offhand","bow"] as const).find(i=>places[i]==="hand"&&holds?.handOf(i)===side);
    if(item&&conditionOf(who).arm[side]>=DISARM.arm)disarm(who,item,new THREE.Vector3(blow.x,0,blow.z),`a heavy blow on its hurt ${side} arm`,now);
  }
  const context:ImpactVisualContext={
    projectileId,point:targetPoint.clone(),
    normal:spatial?.contactNormal?.clone()??new THREE.Vector3(0,1,0),
    velocity:spatial?.velocity?.clone()??new THREE.Vector3(),
    regionId:region,attachment:spatial?.attachment??null,
    tick:spatial?.contactTick??Math.floor(now),presentAtMs:now,
    breakdown,turn:session.state.turn,
  };
  impactDirector.dispatch(
    eventId+"/attachments",
    effectsForAttack(session.catalog,breakdown.moveId,breakdown),context);
  if(projectileId)projectiles.stop(projectileId);
}

/** Find actual first contact, not a guessed hit at the authored deadline. */
const arrowCheckedThrough=new WeakMap<object,number>();
/** Where a flight met the ground or a stone. */
const arrowStopped=new WeakMap<object,NonNullable<ReturnType<typeof firstGroundContact>>>();
function trajectoryImpact(
  pending:NonNullable<typeof session.state.pending>,
  volumes:CombatHitVolumes,
  now:number,
):SpatialImpact|null {
  const path=pending.projectileGeometry?.incoming;
  if(!path)return null;
  const release=path.kind==="ballistic"?path.startTick:path.segments[0]!.startTick;
  if(now<release)return null;
  // Phase 4 (owner, 12 Dec: arrows missed a target that had not moved and
  // vanished): the flight was planned to END at the aimed point, a shallow
  // point inside the volume as it stood at the shot; a body that swayed a
  // few cm since left the arrow stopping just short. An arrow flies on: its
  // contact is swept along the same path for ARROW_LATE_MS more (at 45 m/s,
  // ~0.9 m), so a body just behind the aimed point is hit, a real miss
  // still misses (and the arrow flies on to the ground).
  const late=pending.impactTick+ARROW_LATE_MS;
  const end=Math.min(Math.floor(now),late);
  // Never let a fighter moving into an arrow's old path get hit behind it.
  const start=Math.min(end,arrowCheckedThrough.get(path)??release);
  // The ground or a stone in the way stops it first.
  const met=arrowStopped.get(path)??firstGroundContact(path,start,end,arenaGround);
  const hit=met&&met.tick<=start?null:volumes.firstTrajectoryContact(path,start,met?.tick??end);
  arrowCheckedThrough.set(path,end);
  const shield=sampleCarriedShield(now)?.contact;
  if(shield&&shield.timeMs<=(hit?.contactTick??met?.tick??Infinity))
    return {actualRegionId:null,contact:true,contactTick:Math.ceil(shield.timeMs),impactPoint:shield.point.clone(),shieldStop:true};
  if(hit){
    const carried=skinned(pending.defenderId==="hero"?hero:enemy)?.carriedShield();
    if(carried){
      const {position,velocity}=sampleTrajectory(path,hit.contactTick??now),board=new THREE.Vector3().setFromMatrixPosition(carried.frame.matrix);
      const off=new THREE.Line3().set(new THREE.Vector3().copy(position as THREE.Vector3Like).addScaledVector(new THREE.Vector3().copy(velocity as THREE.Vector3Like),-.05),new THREE.Vector3().copy(position as THREE.Vector3Like))
        .closestPointToPoint(board,true,new THREE.Vector3()).sub(board);
      combatLog.add(now,"contact",pending.defenderId,`the arrow passes its shield ${off.length().toFixed(2)} m from the middle (${off.y>=0?"over":"under"} by ${Math.abs(off.y).toFixed(2)})`);
    }
    return hit;
  }
  if(met){
    if(!arrowStopped.has(path)){
      arrowStopped.set(path,met);
      combatLog.add(now,"miss",pending.attackerId==="hero"?"hero":"enemy",`the arrow meets ${hitsStone(met.point)?"a stone":"the ground"} at (${met.point.x.toFixed(2)}, ${met.point.y.toFixed(2)}, ${met.point.z.toFixed(2)}), ${Math.round(met.tick-release)} ms out`);
    }
    if(now<pending.impactTick)return null;
    return {actualRegionId:null,contact:false,impactPoint:new THREE.Vector3(met.point.x,met.point.y,met.point.z)};
  }
  if(now<late)return null;
  const p=sampleTrajectory(path,pending.impactTick).position;
  return {actualRegionId:null,contact:false,
    impactPoint:new THREE.Vector3(p.x,p.y,p.z)};
}

/** The grade a shot's release gets: captured, else (the opponent's beat is
 * already decided) the one its planned let-go will get. */
function releaseGrade(pending:NonNullable<typeof session.state.pending>):string{
  const planned=pending.attackerId==="enemy"&&pending.offense&&enemyBeat?.key===pending.startedTick+":"+pending.hitIndex?
    gradeOffense(enemyBeat.at-(pending.startedTick+pending.offense.policy.targetOffsetTicks),pending.offense.policy):null;
  return pending.offense?.grade??planned??"none";
}
/** The flight a shot wants now, leaving `from` at tick `at`: at the body as
 * it is, leading its motion over the flight (the point chosen at the press,
 * up to a second earlier, missed a moving blade by 0.45-1.18 m: 3 of 10
 * shots). Not a dodge already made against it: that is the dodge's to
 * decide. The body aims the bow along it (aimBows), so nothing about the
 * aim is decided at the release itself. */
function aimedFlight(pending:NonNullable<typeof session.state.pending>,attacker:AnimatedWarrior,defender:AnimatedWarrior,
  from:THREE.Vector3,at:number,now:number):{flight:ReturnType<typeof aimBallisticAt>;tracked:number}{
  const planned=pending.projectileGeometry!.incoming,release=planned.kind==="ballistic"?planned.startTick:at;
  const key=pending.attackerId+":"+pending.startedTick,marked=heroLoosing(pending);
  if(shotAim?.key!==key)shotAim={key,shift:new THREE.Vector3(),nerve:null,mark:null,point:new THREE.Vector3()};
  // The player's shot goes where its marker is (which follows the
  // opponent), not where it was when let go.
  if(marked&&(!shotAim.mark||chosenDefense()?.technique!=="dodge"))shotAim.mark=markerPoint().add(heroStray);
  const point=shotAim.mark?.clone()??new THREE.Vector3().copy(sampleTrajectory(planned,pending.impactTick).position as THREE.Vector3Like);
  // (Once it dodges, the aim stays where it was, not back at the press's.)
  if(ARROW_AIM.tracks&&arrowTargetAtShot&&chosenDefense()?.technique!=="dodge"){
    const shift=(shotAim.mark?new THREE.Vector3():defender.root.position.clone().sub(arrowTargetAtShot))
      .addScaledVector(movement.velocityOf(defender.root).setY(0),Math.max(0,pending.impactTick-at)/1000*ARROW_AIM.leadShare);
    if(shift.length()>ARROW_AIM.maxShiftMeters)shift.setLength(ARROW_AIM.maxShiftMeters);
    shotAim.shift.copy(shift);
  }
  point.add(shotAim.shift);
  // The archer's nerve goes, or holds, just before it looses: in time for
  // the bow to be seen to move.
  if(!shotAim.nerve&&now>=release-ARROW_AIM.nerveMs)shotAim.nerve=nerveAim(pending,attacker,defender,planned,point,now).clone().sub(point);
  if(shotAim.nerve)point.add(shotAim.nerve);
  shotAim.point.copy(point);
  return {flight:aimBallisticAt(at,{x:from.x,y:from.y,z:from.z},{x:point.x,y:point.y,z:point.z},pending.impactTick,
    planned.kind==="ballistic"?planned.acceleration:{x:0,y:-9.81,z:0}),tracked:shotAim.shift.length()};
}
/** The aim of the shot under way: how far it has followed its target, where
 * the archer's nerve moved it (null: not yet tried), the point under the
 * player's marker (its own aimed shots), and the point it comes to. */
let shotAim:{key:string;shift:THREE.Vector3;nerve:THREE.Vector3|null;mark:THREE.Vector3|null;point:THREE.Vector3}|null=null;
/** The player's aimed shot is let go and its arrow is still on the string. */
function heroLoosing(pending=session.state.pending):boolean{
  const path=pending?.projectileGeometry?.incoming;
  return pending?.attackerId==="hero"&&path?.kind==="ballistic"&&incomingProjectileId===null&&
    session.catalog.attacks[pending.moveId]?.targeting?.mode==="free_aim";
}
/** The marker shows from the draw until the arrow leaves: marker, bow and
 * arrow are one line, as a gun's sight, barrel and bullet are. */
const markerShown=():boolean=>!!heldDraw||heroLoosing();
/** The point in the world under the marker. */
function markerPoint():THREE.Vector3{
  const {x,y}=aimCursor.value;
  return enemyHitVolumes.snapshotCameraAim(camera,x,y,hero.socketWorld(heroSocket),36).toward;
}
/** Each archer's bow is brought onto the flight it wants, from the draw on:
 * the shot under way, a countershot's planned flight, or (drawn and held)
 * the player's marker, the opponent's chest. */
function aimBows(now:number):void{
  if(!skinnedActors||legacyMotion)return;
  for(const id of ["hero","enemy"] as const){
    const [archer,target]=id==="hero"?[hero,enemy]:[enemy,hero],body=skinned(archer);
    if(!body)continue;
    const line=body.drawnArrow;
    if(!line){body.aimArrow(null);continue;}
    const pending=session.state.pending,planned=pending?.projectileGeometry?.incoming;
    let v:{readonly x:number;readonly y:number;readonly z:number}|null=null;
    if(pendingInterceptRelease&&pending?.attackerId!==id){
      const f=pendingInterceptRelease.plan.flight;
      if(f.kind==="ballistic")v=f.velocity;
    }else if(pending&&pending.attackerId===id&&planned?.kind==="ballistic"){
      const at=Math.max(Math.floor(now),planned.startTick);
      if(pending.impactTick-at>=10){
        const f=aimedFlight(pending,archer,target,line.nock,at,now).flight;
        if(f.kind==="ballistic")v=f.velocity;
      }
    }
    if(!v){
      const marked=id==="hero"&&!!heldDraw;
      const chest=marked?markerPoint():(target===hero?heroHitVolumes:enemyHitVolumes).worldCenter("torso",new THREE.Vector3());
      const seconds=line.nock.distanceTo(chest)/drawnFlight(drawRate(id,now)).speedMetersPerSecond;
      // Where it will be by then, and up by what the arrow falls on the way.
      v=chest.sub(line.nock).divideScalar(Math.max(.01,seconds));
      if(!marked)v=new THREE.Vector3().copy(v as THREE.Vector3Like).add(movement.velocityOf(target.root).setY(0));
      v={x:v.x,y:v.y+9.81*seconds/2,z:v.z};
    }
    body.aimArrow(new THREE.Vector3(v.x,v.y,v.z).normalize());
  }
}
/** A blade's pressure on an archer (threatPressure; 0 with no blade). */
function bladePressure(archer:AnimatedWarrior,threat:AnimatedWarrior,distanceMeters=movement.separation(archer.root,threat.root)):number{
  const reach=exposedReach(session.state,session.catalog,threat===hero?"hero":"enemy")?.max;
  return reach===undefined?0:threatPressure(distanceMeters,reach);
}
/**
 * At the release: a shot aimed at a vulnerable region holds there only on
 * the archer's nerve (holdsVulnerableAimChance), else it is pulled onto the
 * body's default region. Returns the point to aim at.
 */
function nerveAim(pending:NonNullable<typeof session.state.pending>,attacker:AnimatedWarrior,defender:AnimatedWarrior,
  planned:NonNullable<NonNullable<typeof session.state.pending>["projectileGeometry"]>["incoming"],aimed:THREE.Vector3,now:number):THREE.Vector3{
  const who=defender===hero?"hero":"enemy",archer=attacker===hero?"hero":"enemy";
  const anatomy=session.state.actors[who]?.anatomyId?session.catalog.anatomies?.[session.state.actors[who]!.anatomyId!]:undefined;
  if(!anatomy)return aimed;
  const volumes=defender===hero?heroHitVolumes:enemyHitVolumes;
  const release=planned.kind==="ballistic"?planned.startTick:planned.segments[0]!.startTick;
  const region=volumes.firstTrajectoryContact(planned,release,pending.impactTick+ARROW_LATE_MS)?.actualRegionId;
  if(!region||(anatomy.regions[region]?.vulnerabilityMultiplier??1)<=1)return aimed;
  const grade=releaseGrade(pending),pressure=bladePressure(attacker,defender),composure=archerySkill(archer);
  const chance=holdsVulnerableAimChance(composure,pressure,grade);
  if(chance>=1||strayRandom()<chance){
    combatLog.add(now,"attack",archer,`holds its aim on the ${region} through a ${grade} release (chance ${chance.toFixed(2)})`);
    return aimed;
  }
  combatLog.add(now,"attack",archer,`a ${grade} release pulls the shot off the ${region} onto the ${anatomy.defaultRegionId} `+
    `(composure ${composure.toFixed(2)}, pressure ${pressure.toFixed(2)}, chance ${chance.toFixed(2)})`);
  return volumes.worldCenter(anatomy.defaultRegionId,new THREE.Vector3());
}
const reflexOf=(who:"hero"|"enemy"):number=>who==="hero"?HERO_NATURE.reflex:enemyBrain.profile.reflex??0;
/** REFLEX_SLIP: once per arrow, leadMs before it arrives (and no earlier
 * than readMs before its release). */
function reflexFrame(now:number):void{
  const p=session.state.pending;
  const path=p?.projectileGeometry?.incoming;
  if(!p||!path)return;
  const key=p.attackerId+":"+p.startedTick+":"+p.hitIndex;
  if(key===reflexKey)return;
  const release=path.kind==="ballistic"?path.startTick:path.segments[0]!.startTick;
  // Decided when the flinch could start (the release seen), or at once
  // leadMs before impact when there is no time for one (logged).
  const reflex=reflexOf(p.attackerId==="hero"?"enemy":"hero");
  const at=p.impactTick-REFLEX_SLIP.leadMs;
  if(now<(reflexCanAct(reflex,p.impactTick-release)?Math.max(at,release+flinchLatencyMs(reflex)):at))return;
  reflexKey=key;
  protectiveReflex(p,p.attackerId==="hero"?enemy:hero,now);
}
/** Where the flight would meet the body as it stands; a region worth
 * protecting may be slipped (protectiveReflexChance). */
function protectiveReflex(pending:NonNullable<typeof session.state.pending>,defender:AnimatedWarrior,now:number):void{
  const path=pending.projectileGeometry?.incoming;
  const body=skinned(defender);
  if(!path||!body||!skinnedActors||legacyMotion)return;
  const who=defender===hero?"hero":"enemy";
  if(["staggered","floored","down"].includes(fighters[who].state))return;
  const release=path.kind==="ballistic"?path.startTick:path.segments[0]!.startTick;
  const volumes=defender===hero?heroHitVolumes:enemyHitVolumes;
  const meets=volumes.firstTrajectoryContact(path,release,pending.impactTick+ARROW_LATE_MS);
  const region=meets?.actualRegionId;
  const anatomyId=session.state.actors[who]?.anatomyId;
  const vulnerability=region&&anatomyId?session.catalog.anatomies?.[anatomyId]?.regions[region]?.vulnerabilityMultiplier??1:1;
  const grade=releaseGrade(pending);
  const reflex=reflexOf(who);
  const chance=protectiveReflexChance(reflex,vulnerability,grade);
  if(!meets||!region||chance<=0)return;
  reflexStats.aimed++;
  // Only a shot it can see: the archer within its field of view.
  const archer=defender===hero?enemy:hero;
  const toArcher=archer.root.position.clone().sub(defender.root.position);
  const bearing=THREE.MathUtils.radToDeg(angleBetween(defender.root.rotation.y,Math.atan2(toArcher.x,toArcher.z)));
  if(!seesThreat(bearing)){
    combatLog.add(now,"defence",who,`does not see the shot at its ${region} (the archer ${Math.round(Math.abs(bearing))} deg off its facing)`);
    return;
  }
  // A flinch is a reaction to the shot seen leaving: too quick, no flinch.
  const flight=pending.impactTick-release;
  if(!reflexCanAct(reflex,flight)){
    combatLog.add(now,"defence",who,`no time to flinch from the shot at its ${region}: it flies ${Math.round(flight)} ms, `+
      `the flinch needs ${Math.round(flinchLatencyMs(reflex)+PROTECTIVE_REFLEX.outMs)} ms (reflex ${reflex.toFixed(2)})`);
    return;
  }
  const roll=strayRandom();
  if(roll>=chance){
    combatLog.add(now,"defence",who,`does not read the ${grade} shot at its ${region} (reflex ${reflex.toFixed(2)}, chance ${chance.toFixed(2)})`);
    return;
  }
  // Sideways off the flight's line, away from where it would meet the body.
  const from=sampleTrajectory(path,release).position,to=sampleTrajectory(path,pending.impactTick).position;
  const across=new THREE.Vector3(-(to.z-from.z),0,to.x-from.x).normalize();
  const off=meets.impactPoint.clone().sub(defender.root.position).dot(across);
  const away=across.multiplyScalar(off>0?-1:1);
  body.slip({x:away.x,z:away.z},REFLEX_SLIP.slipDeg);
  reflexStats.slipped++;
  // Off balance: no defence for a moment after.
  const steady=now+PROTECTIVE_REFLEX.offBalanceMs*mobility(who).recoveryTime;
  bodyEffects[who].offBalanceUntil=Math.max(bodyEffects[who].offBalanceUntil,steady);
  if(who==="hero")defenceLockUntil=Math.max(defenceLockUntil,steady);
  else enemyDefenceLockUntil=Math.max(enemyDefenceLockUntil,steady);
  combatLog.add(now,"defence",who,`slips the ${grade} shot at its ${region} by reflex (reflex ${reflex.toFixed(2)}, chance ${chance.toFixed(2)}): `+
    `upper body jerks ${REFLEX_SLIP.slipDeg} deg off its line, off balance ${PROTECTIVE_REFLEX.offBalanceMs} ms`);
}
/** Owner (16 Dec): an arrow is aimed at the body as it is at the release
 * (and where it is going over the flight: `leadShare` of its velocity),
 * at most `maxShiftMeters` from the point chosen at the press. The same
 * for both archers. */
const ARROW_AIM={tracks:true,leadShare:1,maxShiftMeters:2.5,nerveMs:150};
/** Phase 4: how long past its planned impact an arrow's flight is still swept for contact (ms). */
const ARROW_LATE_MS=RANGED_CONTACT_LATE_TICKS;
/** Phase 3b: arrows fly where they were aimed when loosed (no homing);
 * the flight against the body's hit volumes decides. Why one missed. */
let arrowTargetAtShot:THREE.Vector3|null=null;
function arrowMiss(pending:NonNullable<typeof session.state.pending>,impact:SpatialImpact|null,
  now:number):MeleeMissReason|undefined{
  if(!pending.projectileGeometry||!impact||impact.contact)return undefined;
  const defender=pending.attackerId==="hero"?enemy:hero;
  const moved=arrowTargetAtShot?arrowTargetAtShot.distanceTo(defender.root.position):0;
  const reason:MeleeMissReason=chosenDefense()?.technique==="dodge"&&dodgeCheck()?.threatened!==false?"evaded":
    moved>MELEE_CONTACT_CONFIG.targetMovedMeters?"target_moved":"off_target";
  combatLog.add(now,"miss",pending.attackerId==="hero"?"hero":"enemy",`${pending.moveId} misses: ${reason} `+
    `(target moved ${moved.toFixed(2)} m since the shot, flight ends ${impact.impactPoint.distanceTo(
      defender.root.position.clone().setY(impact.impactPoint.y)).toFixed(2)} m from its centre line)`);
  sweepStats.misses["arrow:"+reason]=(sweepStats.misses["arrow:"+reason]??0)+1;
  return reason;
}

/**
 * One authoritative midair clash: two launched arrows meet, one or both
 * shatter, and the SAME survivor mesh continues without a new release clip.
 */
function playProjectileClash(clash: ProjectileClash, now: number): void {
  const time=clash.clashTick;
  lastClashTick=time;
  const computedPoint=clash.interceptionPlan?.clashPoint;
  if(computedPoint){
    clashPoint.set(computedPoint.x,computedPoint.y,computedPoint.z);
  }else{
    projectiles.position(clash.incomingProjectileId,time,clashPoint);
  }
  projectiles.clash(clash.incomingProjectileId,clash.interceptorProjectileId,
    clash.verdict,clashPoint,now);
  visualFeedback.emit("intercept",clashPoint,now,0,false);
  effects.impact("snap",clashPoint,new THREE.Vector3(0,1,0),.7,now,quality==="low","block");
  director.impact(.13);
  if (clash.continuation && clash.survivingProjectileId) {
    const continued=clash.continuation;
    const target=continued.defenderId==="hero" ? hero : enemy;
    const hitVolumes=continued.defenderId==="hero" ? heroHitVolumes : enemyHitVolumes;
    target.root.getWorldPosition(projectileTarget);
    projectileTarget.y+=chestHeight(target,1.7);
    // Solved projectile flight continues unchanged, with the SAME object,
    // velocity, gravity and ID. Never redirect to the opponent after clash.
    if(continued.trajectory){
      followthroughAim=null;
    }else{
      followthroughAim=continued.source==="incoming"
        ? shotSnapshot : hitVolumes.snapshot(clashPoint,"torso",36);
      const destination=followthroughAim?.toward ?? projectileTarget;
      projectiles.continue(continued.projectileId,destination,
        time,Math.max(1,continued.impactTick-time));
    }
    setPhase("projectile","counter",now);
    choreography.cancel();
    lastMessage=continued.source==="interceptor"
      ? "CLASH · Interception arrow survived and is continuing toward the attacker!"
      : "CLASH · Incoming arrow survived and is still approaching!";
    notice(continued.source==="interceptor" ? "INTERCEPT SURVIVES · COUNTER!" :
      "INCOMING ARROW SURVIVES",continued.source==="incoming");
  } else {
    // A move can win the clash yet suppress follow-through. Retire the visual
    // survivor rather than leaving a frozen arrow hanging in the world.
    if(clash.survivingProjectileId)projectiles.stop(clash.survivingProjectileId);
    followthroughAim=null;
    setPhase("reaction","reaction",now);
    choreography.start(ARCHERY_REACTION,now);
    lastMessage=clash.verdict==="mutual_destruction"
      ? "CLASH · Both projectiles shattered in midair."
      : "CLASH · Interception won, but this move prohibits follow-through.";
    notice(clash.verdict==="mutual_destruction"
      ? "MID-AIR CLASH · BOTH ARROWS DESTROYED"
      : "PROJECTILE NEUTRALIZED · NO COUNTER");
  }
  updateHud();
}

function finishSurvivingProjectile(now:number):void {
  const pending=session.state.pendingProjectile;
  if(!pending || presentation!=="projectile")return;
  const volumes=pending.defenderId==="hero"?heroHitVolumes:enemyHitVolumes;
  const end=Math.min(Math.floor(now),pending.impactTick);
  const met=pending.trajectory && end>=lastClashTick
    ? firstGroundContact(pending.trajectory,lastClashTick,end,arenaGround):null;
  const hit=pending.trajectory && end>=lastClashTick
    ? volumes.firstTrajectoryContact(pending.trajectory,lastClashTick,met?.tick??end)
    : null;
  if(!hit && now<pending.impactTick)return;
  const spatial=hit ?? (met?{actualRegionId:null,contact:false,impactPoint:new THREE.Vector3(met.point.x,met.point.y,met.point.z)}:pending.trajectory
    ? volumes.impactTrajectory(pending.trajectory,lastClashTick,pending.impactTick)
    : followthroughAim?volumes.impact(followthroughAim):null);
  const from=pending.attackerId==="hero"?hero:enemy;
  const to=pending.defenderId==="hero"?hero:enemy;
  const result=session.projectileIfReady(now,{
    projectileId:pending.projectileId,
    distanceAtImpactMeters:movement.separationForHit(from.root,to.root),
    ...(spatial?{
      actualRegionId:spatial.actualRegionId,contact:spatial.contact,
      ...(spatial.contactTick!==undefined?{contactTick:spatial.contactTick}:{})
    }:{contact:false,actualRegionId:null}),
  });
  if(!result)return;
  if(result.outcome.damage>0){
    applyMoveEffects(pending.defenderId as "hero"|"enemy",pending.moveId,
      moveEffects(session.catalog,pending.moveId,result.outcome.breakdown.actualRegionId,result.outcome.damage),now);
    noteWound(result.outcome.breakdown,now);
    presentConfirmedHit(result.outcome.breakdown,spatial,
      pending.projectileId,now);
    notice((pending.source==="interceptor"?"COUNTER HIT · ":"ARROW HIT · ")+
      result.outcome.damage+" DAMAGE");
  }else{
    projectiles.stop(pending.projectileId);
    if(spatial)targetPoint.copy(spatial.impactPoint);
    else{to.root.getWorldPosition(targetPoint);targetPoint.y+=chestHeight(to,1.7);}
    sound.play("miss");
    visualFeedback.emit("miss",targetPoint,now,0,pending.defenderId==="hero");
    notice("SURVIVING PROJECTILE MISSED",true);
  }
  lastMessage="Surviving projectile resolved at its first contact or miss.";
  followthroughAim=null;
  shotSnapshot=null;
  setPhase("reaction","reaction",now);
  choreography.start(ARCHERY_REACTION,now);
}

function playOutcome(result: ReactionResolution, now: number, guardPoint?: THREE.Vector3, arrowContact?:ReturnType<typeof defenseGeometry>["contact"],stuck?:ReturnType<typeof defenseGeometry>["stuck"]): void {
  const out = result.outcome;
  noteWound(out.breakdown,now);
  if(sweep.key.startsWith(out.attackerId+"|"+out.breakdown.moveId+"|")&&sweep.key.endsWith("|"+out.hitIndex)){
    const permit=permitHit(sweep.hit,sweep.strike?.prop,out.result,out.damage,out.breakdown.actualRegionId,now);
    if(permit){
      opponentContact.permits.set(out.attackerId,permit);
      combatLog.add(now,"contact",out.attackerId,permit.surface+" penetration allowed on "+permit.region+" for 120 ms");
    }
  }
  combatLog.add(now, "outcome", out.attackerId, `${out.breakdown.moveId} on ${out.defenderId}: ${out.result}` +
    (out.technique ? ` ${out.technique} ${out.grade}` : "") + (out.meleeContest?` ${out.meleeContest}`:"") + ` dmg ${out.damage}; hp hero ${session.state.actors.hero?.hp} ` +
    `enemy ${session.state.actors.enemy?.hp}; sep ${movement.separation(hero.root, enemy.root).toFixed(2)} m`);
  if(out.technique==="dodge"&&out.grade==="perfect"&&out.result==="countered")
    perfectDodgeMoment(out.defenderId as "hero"|"enemy",now,session.catalog.attacks[out.breakdown.moveId]?.delivery==="ranged_projectile");
  if(out.projectileClash){
    playProjectileClash(out.projectileClash,now);
    return;
  }
  if(out.effects?.length)applyMoveEffects(out.defenderId as "hero"|"enemy",out.breakdown.moveId,out.effects,now);
  if(out.technique==="weapon_deflect"){
    const broken=out.meleeContest==="broken_through"||out.meleeContest==="staggered";
    guardTaken(out.defenderId as "hero"|"enemy",out.breakdown.moveId,broken?"partial":out.grade,now);
  }
  if(session.catalog.attacks[out.breakdown.moveId]?.delivery==="melee_contact")
    noteSwingHeight(out.attackerId as "hero"|"enemy",out.defenderId as "hero"|"enemy",now);
  if(session.state.counterWindow?.cause==="unbalanced")
    combatLog.add(now,"counter",session.state.counterWindow.actorId,`may follow up on the unbalanced ${out.defenderId} `+
      `(${session.state.counterWindow.attackId}, ${COUNTER_WINDOW_TICKS.unbalanced} ms)`);
  // Phase 3b: a dodge against a melee blow carries on away from the
  // attacker: an archer reopens its shooting distance, a melee fighter
  // takes a short step out of reach (less far when the blade grazed it).
  if (skinnedActors && !legacyMotion && out.technique === "dodge" && !out.counter &&
      (out.result === "countered" || out.result === "missed" || out.result === "hit") &&
      session.catalog.attacks[out.breakdown.moveId]?.delivery === "melee_contact") {
    const id = out.defenderId as "hero" | "enemy";
    const kind = spacingClass(id) === "ranged" ? "ranged" : "melee";
    const grazed = out.damage > 0;
    const roll = kind === "ranged" && !grazed && ESCAPE_ROLL.rollGrades.includes(out.grade);
    // A dodge made to roll whose roll does not come turns back to the threat.
    if (!roll) {
      rollWay[id] = null;
      if (rollFacing?.id === id && rollFacing.from !== undefined) rollFacing = null;
    }
    afterDodgeSpacing = {id, meters: roll ? ESCAPE_ROLL.meters : DODGE_SPACING_METERS[kind][grazed ? "grazed" : "clean"],
      speed: DODGE_SPACING_SPEED[kind], grazed, notBefore: now, cause: roll ? "roll" : "dodge"};
  }
  {
    const delivery = session.catalog.attacks[out.breakdown.moveId]?.delivery;
    const id = out.defenderId as "hero" | "enemy";
    const missed = out.damage === 0 && !out.counter &&
      (out.result === "missed" || out.result === "out_of_reach" || out.technique === "dodge" && out.result !== "hit");
    if (skinnedActors && !legacyMotion && missed && spacingClass(out.attackerId as "hero" | "enemy") !== spacingClass(id)) {
      if (delivery === "melee_contact" && !out.technique && spacingClass(id) === "ranged")
        afterDodgeSpacing = {id, meters: DODGE_SPACING_METERS.ranged.clean, speed: DODGE_SPACING_SPEED.ranged,
          grazed: false, notBefore: now, cause: "miss"};
      else if (delivery === "ranged_projectile" && spacingClass(id) === "melee" &&
          (!out.technique || out.technique === "dodge"))
        afterMissClose = {id, notBefore: now};
    }
  }
  if (skinnedActors && out.damage > 0 && out.meleeContest!=="blocked") {
    // A melee strike that landed: its weapon must have been at the body.
    const contact = feelContacts[feelContacts.length - 1];
    if (contact && contact.attacker === out.attackerId && now - contact.atMs < 600) {
      // Where the blade touched (the sweep's verdict), not where it was at
      // the impact cue (it touches up to the contact window after it).
      const gap = sweepContactGap && now - sweepContactGap.at < 100 ? sweepContactGap.gap : contact.gapMeters;
      invariants.strikeLanded(out.attackerId, gap, out.damage);
      contact.outcome = {result: out.result, technique: out.technique ?? null,
        grade: out.grade ?? null, damage: out.damage, sepNow: Math.round(movement.separation(hero.root, enemy.root)*100)/100};
    }
  }
  const projectileId=incomingProjectileId;
  incomingProjectileId=null;
  const target = out.defenderId === "hero" ? hero : enemy;
  const isHero = out.defenderId === "hero";
  target.root.getWorldPosition(targetPoint);
  targetPoint.y += chestHeight(target, 1.7);
  if (impactWorldPoint) targetPoint.copy(impactWorldPoint);
  if(out.technique==="weapon_deflect"&&out.grade!=="miss"&&guardPoint)targetPoint.copy(guardPoint);
  if(out.meleeContest==="clashed"||out.meleeContest==="repelled"){
    if(out.meleeContest==="repelled")applyMoveEffects(out.attackerId as "hero"|"enemy",out.breakdown.moveId,[{kind:"off_balance",ms:350}],now);
  } else if(out.meleeContest==="knocked_aside"){
    if(out.damage>0)presentConfirmedHit(out.breakdown,pendingSpatialImpact,projectileId,now,out.interruption);
  } else if (out.result === "out_of_reach" || out.result === "missed") {
    notice(out.result === "out_of_reach" ? "OUT OF REACH" : "MISSED", true);
    sound.play("miss");
  } else if (arrowContact && out.breakdown.reasons.includes("shield_stop") && (!out.technique || out.grade === "miss")) {
    // In the shield's way, with no parry made: the arm takes it.
    guardTaken(isHero?"hero":"enemy",out.breakdown.moveId,"partial",now);
    holdContact(now,"bow",true,false);
    const along=stuck?.velocity??new THREE.Vector3(0,0,1);
    effects.impact(guardMaterial(arrowContact),arrowContact.point,along,.58,now,quality==="low","block");
    skinned(target)?.jolt({x:along.x,z:along.z},GUARD_FEEL.guardDeg);
    visualFeedback.emit("parry",targetPoint,now,0,isHero);
    notice((isHero?"":"ENEMY ")+"SHIELD · BLOCKED");
  } else if (out.technique && out.grade !== "miss" && out.damage===0) {
    const kind = out.technique === "dodge" ? "dodge" :
      out.technique === "projectile_intercept" ? "intercept" : "parry";
    // R4: the defence started at the input keeps playing (restarting it at
    // the strike hid the evade behind a hitch).
    const shownAt = defenceShownAt.get(out.defenderId);
    if ((!skinnedActors || shownAt === undefined || now - shownAt > DEFENCE_SHOWN_MS) && !dodgingInStride(out.defenderId as "hero" | "enemy", now))
      target.play(kind === "dodge" ? "dodge" :
        kind === "intercept" ? "intercept" : "parry");
    defenceShownAt.delete(out.defenderId);
    if (isHero && skinnedActors) {
      const timeline = feelDefences[feelDefences.length - 1];
      if (timeline && timeline.resultAt === undefined) timeline.resultAt = now;
    }
    if (skinnedActors) defenceFeedback(kind, out.grade, target, now);
    director.setShot("counter");
    visualFeedback.emit(kind, targetPoint, now, out.damage, isHero);
    if(arrowContact&&out.technique==="weapon_deflect"&&impactDirector.claim(projectileId+"/guard/"+arrowContact.timeMs)){
      holdContact(now,"bow",true,false);
      effects.impact(guardMaterial(arrowContact),arrowContact.point,arrowContact.relativeMps??arrowContact.normal??new THREE.Vector3(0,1,0),out.grade==="perfect"?.8:.58,now,quality==="low",out.grade==="perfect"?"parry":"block");
    }
    notice((isHero ? "" : "ENEMY ") +
      kind.toUpperCase() + " · " + out.grade.toUpperCase());
    const incoming=session.catalog.attacks[out.breakdown.moveId];
    const guardedFeel=incoming?.delivery==="melee_contact"
      ?presentationForAttack(incoming).feel:null;
    if(guardedFeel && kind==="parry"){
      // A measured contest already recoiled the losing weapon at contact.
      if(skinnedActors&&!legacyMotion&&!out.meleeContest){
        // Physics stage 2: both take it in the arms and torso (a jolt each
        // way), feet planted: it slid the striker 0.3 m and the guard 0.15 m.
        // (7b: the force contest decides who gives ground, with steps.)
        const striker=out.attackerId==="hero"?hero:enemy;
        const s2t=target.root.position.clone().sub(striker.root.position);
        skinned(striker)?.jolt({x:-s2t.x,z:-s2t.z},GUARD_FEEL.recoilDeg);
        skinned(target)?.jolt({x:s2t.x,z:s2t.z},GUARD_FEEL.guardDeg);
      }

      director.impact(guardedFeel.cameraShake*.6,guardedFeel.cameraFocus*.45);
    }
  } else if (out.damage > 0) {
    // A hit cuts a mistimed dodge short: the body stops where the strike
    // caught it (it no longer carries on clear of a blow that landed).
    if (skinnedActors && !legacyMotion && movement.activity(target.root) === "evade") movement.halt(target.root, now);
    presentConfirmedHit(out.breakdown,pendingSpatialImpact,projectileId,now,out.interruption);
    notice((out.breakdown.offenseGrade==="perfect"?"✦ PERFECT RHYTHM · ":
      out.breakdown.offenseGrade==="good"?"GOOD RHYTHM · ":"")+
      (out.breakdown.critical?"PRECISION CRITICAL · ":"")+
      out.damage+" DAMAGE");
  }
  // A dodged or missed arrow flies on and lands in the ground (a real
  // miss: owner, 12 Dec, it vanished mid-air); a parried or intercepted one
  // is stopped by the guard or the clash.
  if(projectileId && out.damage===0){
    const flewOn=out.technique==="dodge"||!out.technique||out.grade==="miss";
    if(stuck&&projectiles.embed(projectileId,stuck.object,stuck.point,stuck.velocity,SHIELD_ARROW.depth))
      takeWear(isHero?"hero":"enemy","shield",WEAPON_WEAR.arrow,now,stuck.velocity,stuck.point);
    else if(out.technique==="weapon_deflect"&&out.grade!=="miss"&&arrowContact?.relativeMps){
      projectiles.knockAside(projectileId,arrowContact.point,arrowContact.relativeMps,arrowContact.normal??arrowContact.relativeMps.clone().negate(),arenaGround);
      combatLog.add(now,"contact",out.defenderId,`knocks the arrow aside with its ${arrowContact.partB}`);
    }
    else if(skinnedActors && flewOn)projectiles.flyOn(projectileId,now,{ground:arenaGround,center:LAB_ARENA.center,radius:LAB_ARENA.radius});
    else projectiles.stop(projectileId);
  }
  defenceShownAt.delete(out.defenderId);
  impactWorldPoint = null;
  if(out.meleeContest==="broken_through"||out.meleeContest==="staggered")notice("GUARD BROKEN");
  if(out.meleeContest==="knocked_aside")notice("GUARD KNOCKED ASIDE");
  const trace = out.breakdown.reasons;
  const mitigation = trace.some(reason => reason.startsWith("armor:"))
    ? " · ARMOR" : "";
  lastMessage = out.damage + " damage" + mitigation + ". " +
    (session.state.phase === "complete" ? "Encounter complete." :
     out.attackerId === "hero" ? "Continue if you have actions." : "Recover and respond.");
  updateHud();
}

/**
 * C6.6 Phase 5: what a defender can see of the current hit. The strike shows
 * when its motion starts (the attack's start, or the previous impact for a
 * later hit of a combination); where it is aimed shows at its tell, when the
 * defence window opens (the same moment the player's glint shows).
 */
/** When the hero's held draw began (it shows from then: the shot it lets go
 * is seen drawn, not only from the let-go). */
let heldDrawShownAt:{since:number;startedTick:number}|null=null;
function defenderSight(pending:PendingAttack):DefenderSight{
  const drawn=pending.attackerId==="hero"&&pending.hitIndex===0&&heldDrawShownAt?.startedTick===pending.startedTick?Math.floor(heldDrawShownAt.since):null;
  const threatFromTick=pending.hitIndex>0?pending.hits[pending.hitIndex-1]!.impactTick:drawn??pending.startedTick;
  const options=session.legalReactions();
  const aimFromTick=options.length?Math.min(...options.map(o=>defenseOpeningTick(pending,o))):null;
  const path=pending.projectileGeometry?.incoming;
  const releaseTick=path?(path.kind==="ballistic"?path.startTick:path.segments[0]!.startTick):undefined;
  return releaseTick===undefined?{threatFromTick,aimFromTick}:{threatFromTick,aimFromTick,releaseTick};
}
/** The opponent perceives each hit after its reaction delay and only then
 * picks its answer (or none) from what it has seen. */
/** C6.6 Phase 5: when a pending feint's swing breaks off (tick), if any. */
function feintBreakTick(pending:PendingAttack):number|null{
  const feints=session.catalog.attacks[pending.moveId]?.pattern?.feintAtTicks;
  return pending.hitIndex===0&&feints?.length?pending.startedTick+feints[feints.length-1]!:null;
}
/** C6.6 Phase 5: a defender that read a feint as false sees the real
 * strike after this share of its reaction delay (it was watching for it). */
const FEINT_READ_CONFIG={primedDelayShare:.5};
/** After a feint, the opponent looks again at the real strike from here. */
let feintRecheck:{key:string;at:number;breakTick:number}|null=null;
/** The opponent's own whiffed defence recovery (a press refused too early). */
let enemyDefenceLockUntil=-Infinity;
/**
 * C6.6 Phase 5: the opponent sees a feint's swing like any strike. Unless it
 * reads it as false (enemyBrain.readsFeint, by skill), it answers it where
 * that swing would land, too early for the rules (a whiff it must recover
 * from); either way it looks again at the real strike once the swing breaks
 * off, after its reaction delay.
 */
function perceiveFeint(pending:PendingAttack,key:string,tick:number,now:number):boolean{
  const breakTick=feintBreakTick(pending);
  if(breakTick===null)return false;
  if(feintRecheck?.key===key){
    if(tick<feintRecheck.at||tick<enemyDefenceLockUntil||plannedEnemyDefense)return true;
    // Seen from the break-off; a primed reader's shorter delay is already in
    // `at`, so the brain counts its reaction from where it then perceives.
    const sight={threatFromTick:Math.min(feintRecheck.breakTick,feintRecheck.at-enemyBrain.profile.perceptionDelayTicks),
      aimFromTick:defenderSight(pending).aimFromTick};
    feintRecheck=null;
    enemyBrain.forgetReaction();
    let plan=readyOrDodge(enemyBrain.planReaction(session.state,session.catalog,"enemy",tick,sight),tick);
    if(plan&&plan.atTick<enemyDefenceLockUntil)plan=null;
    plannedEnemyDefense=plan;
    combatLog.add(now,"perceive","enemy",`${pending.moveId}: the real strike seen +${Math.round(tick-breakTick)} ms after the break-off; `+
      (plan?`answers ${plan.technique} at ${Math.round(plan.atTick-pending.impactTick)} ms from impact`:`no answer (${enemyBrain.lastRefusal??"its whiff recovery"})`));
    if(plan){enemyIntent="DEFENSE READY";updateHud();}
    return true;
  }
  if(perceivedHitKey===key)return true;
  const sight=defenderSight(pending);
  if(tick<enemyBrain.perceivesAt(sight))return true;
  perceivedHitKey=key;
  const reads=tick<breakTick&&enemyBrain.readsFeint();
  // One that read the feint is watching for the real strike: it sees it
  // sooner (FEINT_READ_CONFIG.primedDelayShare of its reaction delay).
  const delay=enemyBrain.profile.perceptionDelayTicks*(reads?FEINT_READ_CONFIG.primedDelayShare:1);
  feintRecheck={key,at:Math.max(tick,Math.round(breakTick+delay)),breakTick};
  if(tick>=breakTick)return true;
  let fooled:DefenseIntent|null=null;
  if(!reads){
    const plan=enemyBrain.planReaction(session.state,session.catalog,"enemy",tick,sight);
    // Where the swing it shows would land (it breaks off just before).
    const fake=breakTick+Math.round(FEINT_CONFIG.breakLeadSeconds*1000);
    if(plan)fooled={...plan,atTick:Math.max(tick,plan.atTick+fake-pending.impactTick)};
    enemyBrain.forgetReaction();
  }
  plannedEnemyDefense=fooled;
  combatLog.add(now,"perceive","enemy",`${pending.moveId}: sees a swing +${Math.round(tick-sight.threatFromTick)} ms after it shows (${LAB_SKILL}); `+
    (reads?"reads it as a feint, waits for the real strike":fooled?`takes it as real, answers ${fooled.technique} where it would land (${Math.round(fooled.atTick-pending.impactTick)} ms from the real impact)`:
      "takes it as real, no answer"));
  return true;
}
function perceiveEnemyDefense(now:number):void{
  const pending=session.state.pending;
  if(!pending||pending.defenderId!=="enemy")return;
  // A practice swing out of reach is nothing to defend from, unless the
  // two close before it lands.
  if(swingsFree("hero",pending.startedTick)&&movement.separation(hero.root,enemy.root)>
      meleeStop(hero,session.catalog.attacks[pending.moveId]!.reachMeters)+FREE_SWING.ignoredBeyondMeters)return;
  const key=pending.startedTick+":"+pending.hitIndex;
  const tick=Math.floor(now);
  if(perceiveFeint(pending,key,tick,now))return;
  if(perceivedHitKey===key)return;
  const sight=defenderSight(pending);
  if(tick<enemyBrain.perceivesAt(sight))return;
  perceivedHitKey=key;
  plannedEnemyDefense=enemyBrain.planReaction(session.state,session.catalog,"enemy",tick,sight);
  plannedEnemyDefense=readyOrDodge(plannedEnemyDefense,tick);
  // A read can revise a chase, never an attack already committed. Keep
  // staging, counter windows and equipment recovery on their own clocks.
  if (session.continuous && !stagingCapture && !session.strike("enemy")) {
    // (An arrow it has no answer to finds it running as well as standing.)
    const trade = session.catalog.attacks[pending.moveId]?.delivery === "melee_contact" &&
      pending.impactTick - now < INTENT_TUNING.deliberateMs;
    if (plans.enemy && (plannedEnemyDefense || trade)) {
      plans.enemy = null;
      movement.halt(enemy.root, now);
      combatLog.add(now,"move","enemy","reconsiders approach under threat");
    }
    if (!plannedEnemyDefense && now >= enemyPauseUntil) enemyThinkAt = Math.min(enemyThinkAt, now);
  }
  const hit=pending.hits[pending.hitIndex]!;
  const answer=plannedEnemyDefense?`answers ${plannedEnemyDefense.technique} at ${Math.round(plannedEnemyDefense.atTick-hit.impactTick)} ms from impact`+
    (enemyBrain.lastAnticipated?" (read the release from the draw)":""):
    `no answer (${enemyBrain.lastRefusal??"none planned"})`;
  combatLog.add(now,"perceive","enemy",`${pending.moveId} hit ${pending.hitIndex+1}: seen +${Math.round(tick-sight.threatFromTick)} ms after it shows `+
    `(${LAB_SKILL}, reaction ${enemyBrain.profile.perceptionDelayTicks} ms; aim ${sight.aimFromTick!==null&&sight.aimFromTick<=tick?"seen":"not yet seen"}), `+
    `${Math.round(hit.impactTick-tick)} ms before impact; ${answer}`);
  if(plannedEnemyDefense){enemyIntent="DEFENSE READY";updateHud();}
}
/**
 * C6.6 Phase 5: an opponent planning a countershot readies its bow when it
 * sees the shot coming; one whose arrow won't be drawn in time to leave
 * inside the window dodges instead (its own timing error kept).
 */
function readyOrDodge(plan:DefenseIntent|null,tick:number):DefenseIntent|null{
  if(!plan||plan.technique!=="projectile_intercept")return plan;
  readyBow("enemy",tick,"seeing the shot drawn");
  const options=session.legalReactions();
  const intercept=options.find(o=>o.technique==="projectile_intercept");
  const readyIn=bowReady.enemy.readyInMs(plan.atTick);
  if(!intercept||gradeReactionV2(plan.atTick+readyIn-intercept.targetTick,intercept.timing)!=="miss")return plan;
  const dodge=options.find(o=>o.technique==="dodge");
  combatLog.add(tick,"perceive","enemy",`bow not drawn in time (${Math.round(readyIn)} ms): ${dodge?"dodges instead":"no answer"}`);
  return dodge?{...plan,technique:"dodge",atTick:dodge.targetTick+(plan.atTick-intercept.targetTick)}:null;
}
/**
 * C6.6 Phase 5 (review only): what a defender could read of each melee hit,
 * at its defence window's opening, halfway through it and 60 ms before
 * impact, beside the swing that is actually coming (the read's accuracy).
 */
const readSampled=new Set<string>();
function sampleStrikeReads(now:number):void{
  const pending=session.state.pending;
  if(!pending||session.catalog.attacks[pending.moveId]?.delivery!=="melee_contact")return;
  const hit=pending.hits[pending.hitIndex]!;
  const options=session.legalReactions();
  if(!options.length)return;
  const opens=Math.min(...options.map(o=>defenseOpeningTick(pending,o)));
  const attacker=pending.attackerId==="hero"?hero:enemy;
  for(const [label,at] of [["opens",opens],["mid",(opens+hit.impactTick)/2],["late",hit.impactTick-60]] as const){
    const key=pending.startedTick+":"+pending.hitIndex+":"+label;
    if(now<at||readSampled.has(key))continue;
    readSampled.add(key);
    if(readSampled.size>400)readSampled.clear();
    const read=skinned(attacker)?.visibleStrike()??null;
    const coming=skinned(attacker)?.nextStrikeLine()?.kind??null;
    if(!read)continue;
    const f=(v:THREE.Vector3|null)=>v?v.toArray().map(x=>x.toFixed(2)).join(","):"-";
    combatLog.add(now,"perceive",pending.defenderId,`read ${pending.moveId} hit ${pending.hitIndex+1} ${label} (${Math.round(hit.impactTick-now)} ms to impact): `+
      `reads ${read.kind}, swing is ${coming??"unknown"}; tip ${f(read.tip)} motion ${f(read.motion)} height ${read.heightMeters.toFixed(2)} clip ${skinned(attacker)?.shownNow?.clip??"-"}`);
  }
}
/** AI reactions are scheduled from the telegraph, not granted at impact. */
function applyEnemyDefense(now: number): number | undefined {
  if (session.strike("enemy")||session.clashLocked) return undefined;
  perceiveEnemyDefense(now);
  const pending = session.state.pending;
  if (!pending || pending.defenderId !== "enemy" || !plannedEnemyDefense) return undefined;
  const scheduled = plannedEnemyDefense.atTick;
  if (Math.floor(now) < scheduled) return scheduled;
  const chosen = plannedEnemyDefense;
  plannedEnemyDefense = null;
  const readyIn = chosen.technique === "projectile_intercept" ? bowReady.enemy.readyInMs(chosen.atTick) : 0;
  const capture = session.captureDefense(chosen.technique, chosen.atTick, "enemy", readyIn);
  if (!capture.accepted) {
    combatLog.add(now, "defence", "enemy", `${chosen.technique} refused: ${capture.reason}`);
    if (skinnedActors && capture.reason === "too_early") {
      // The same whiff as the player's (R4): the body answers, it must
      // recover before another.
      const dodge = chosen.technique === "dodge";
      enemyDefenceLockUntil = now + (dodge ? DODGE_WHIFF_MS : PARRY_WHIFF_MS) * mobility("enemy").recoveryTime;
      fighterEvent(enemy, "defend", now, defenceTimeline(dodge ? "dodge" : "parry", dodge ? DODGE_WHIFF_MS : PARRY_WHIFF_MS,
        DEFENCE_RECOVERY_MS, []));
      if (dodge) skinned(enemy)?.pickDodge("short");
      enemy.play(dodge ? "dodge" : "parry");
      defenceShownAt.set("enemy", now);
      sound.play(dodge ? "dodge" : "parry");
    }
  }
  if (capture.accepted && chosen.technique === "projectile_intercept") {
    if (readyIn > 0) combatLog.add(now, "defence", "enemy", `countershot waits ${Math.round(readyIn)} ms for the draw`);
    looseBow("enemy", now);
  }
  if (capture.accepted) {
    combatLog.add(now, "defence", "enemy", `${chosen.technique} accepted, ${Math.round(chosen.atTick - capture.option.targetTick)} ms from strike`);
    if (chosen.technique === "dodge") {
      const grade = gradeReactionV2(Math.floor(chosen.atTick) - capture.option.targetTick, capture.option.timing);
      beginDodgeCheck(enemy);
      dodgeMove(enemy, hero, now, grade === "partial", rollIntended("enemy", grade));
    }
    // 7a: a parry pressed early is a block (the same rule as the player's).
    const blocking = chosen.technique === "weapon_deflect" &&
      gradeReactionV2(Math.floor(chosen.atTick) - capture.option.targetTick, capture.option.timing) === "partial";
    if (blocking) skinned(enemy)?.pickParry(true);
    if (!dodgingInStride("enemy", now)) enemy.play(chosen.technique === "dodge" ? "dodge" :
      chosen.technique === "projectile_intercept" ? "intercept" : "parry");
    defenceShownAt.set("enemy", now);
    fighterEvent(enemy, "defend", now, defenceTimeline(chosen.technique, chosen.technique === "dodge" ? DODGE_BACK_MS :
      DEFENCE_ACTIVE_MS, DEFENCE_RECOVERY_MS, chosen.technique === "dodge" ? ["evade"] : ["guard"]));
    if (chosen.technique === "projectile_intercept") {
      launchInterception("enemy", chosen.atTick + readyIn);
    } else {
      sound.play(chosen.technique === "dodge" ? "dodge" : "parry");
    }
    showEnemyIntent(chosen.technique === "dodge" ? "DODGING" : blocking ? "BLOCKING" : "PARRYING");
  }
  return undefined;
}

/**
 * C6.6 Phase 5: counter windows. A good parry, a good or perfect dodge, or
 * a blow that missed opens one for the defender while the attacker
 * recovers (the rules core: COUNTER_WINDOW_TICKS). The player takes it with
 * a strike, the opponent by skill (profile counterTake) after its reaction delay.
 * Not guaranteed: it closes, the attacker may act first, and the counter
 * must reach (a dodge that carried the defender away may leave it short).
 */
let counterWindowSeen:string|null=null;
let counterRefusalSaid="";
let enemyCounterAt:{key:string;at:number;take:boolean}|null=null;
const counterPresentable=():boolean=>presentation==="reaction"||presentation==="choice"||
  presentation==="enemy_pause"||presentation==="attack"||presentation==="windup";
/** The hero is rising from a roll and its opening opens within
 * ROLL_COUNTER_BUFFER_MS: a tap now is kept for it. */
function heroCounterRising(now:number):boolean{
  const w=session.state.counterWindow;
  return !!w&&w.actorId==="hero"&&rolledOpening?.actorId==="hero"&&rolledOpening.opensTick===w.opensTick&&
    counterPresentable()&&now<w.opensTick&&now>=w.opensTick-ROLL_COUNTER_BUFFER_MS;
}
function heroCounterOpen(now:number):boolean{
  const w=session.state.counterWindow;
  return !!w&&w.actorId==="hero"&&counterPresentable()&&!rollPending("hero")&&now>=w.opensTick&&now<=w.closesTick&&
    !reeling(fighters.hero.state)&&now>=defenceLockUntil;
}
function takeCounterWindow(id:"hero"|"enemy",now:number):boolean{
  const actor=id==="hero"?hero:enemy,other=id==="hero"?enemy:hero;
  const distance=movement.separation(actor.root,other.root);
  const refusal=session.counterRefusal(id,now,distance);
  const w=session.state.counterWindow;
  if(refusal||!w){
    const said=(w?w.opensTick:0)+":"+refusal;
    if(counterRefusalSaid!==said){counterRefusalSaid=said;
      combatLog.add(now,"counter",id,`counter refused: ${refusal} (sep ${distance.toFixed(2)} m)`);}
    if(id==="hero"&&!manual){notice(refusal==="out_of_reach"?"TOO FAR TO COUNTER":refusal==="too_close"?"TOO CLOSE TO DRAW":"OPENING CLOSED");updateHud();}
    return false;
  }
  announceOpening(w,now);
  combatLog.add(now,"counter",id,`takes the opening (${w.cause}) ${Math.round(now-w.opensTick)} ms in, `+
    `${Math.round(w.closesTick-now)} ms left; sep ${distance.toFixed(2)} m`+(w.attackId?` with ${w.attackId}`:""));
  counterStats.taken[id]++;
  if(w.attackId){
    // Owner (16 Dec): an opening is taken only when its blow lands from
    // here (an exposed archer struck at from 2.5 m, backing off: the
    // blade swung at the air). Too far: it lets it pass.
    const move=session.catalog.attacks[w.attackId];
    if(skinnedActors&&!legacyMotion&&move?.delivery==="melee_contact"){
      const c=closingGap(actor,other,move);
      if(c.over>0){
        combatLog.add(now,"counter",id,`lets the opening pass: its blow would fall short (the target will be ${(c.gap+c.stop).toFixed(2)} m away, it closes ${(c.within+c.stop+CLOSING_SLACK_METERS).toFixed(2)} m)`);
        if(id==="hero"&&!manual){notice("TOO FAR TO COUNTER");updateHud();}
        return false;
      }
    }
    // Phase 6b: a real attack, out of turn, through the usual attack (an
    // exposed archer's draw is cut: its arrow is lost).
    const interrupted=session.state.pending;
    if(id==="hero")startPlayerAttack(now,true,w.attackId);else beginEnemyAttack(w.attackId,now,true);
    if(interrupted&&session.state.pending!==interrupted){
      looseBow(interrupted.attackerId as "hero"|"enemy",now);
      combatLog.add(now,"counter",interrupted.attackerId,`its ${interrupted.moveId} is cut short: the arrow is lost (Energy back)`);
    }
    // 6c: the blow an imbalance invited lands before the guard returns (the
    // window bounds how late it may be taken). Duels showed a 700 ms lock
    // over before a follow-up taken 200 ms in could land, so it was dodged.
    const followUp=session.state.pending;
    if(w.cause==="unbalanced"&&followUp?.attackerId===id&&followUp.hits.length){
      const lands=followUp.hits[0]!.impactTick,other=id==="hero"?"enemy":"hero";
      if(other==="hero")defenceLockUntil=Math.max(defenceLockUntil,lands);else enemyDefenceLockUntil=Math.max(enemyDefenceLockUntil,lands);
      combatLog.add(now,"effect",other,`still off balance when the follow-up lands (+${Math.round(lands-now)} ms): no defence`);
    }
    return true;
  }
  session.takeCounter(id,now,distance);
  beginPerfectCounter(session.state.pendingCounter!,now,w.cause);
  return true;
}
/**
 * Phase 6b: an archer taking its turn within a blade's reach is exposed: the
 * blade is offered an opening when the turn starts within reach, and when the
 * archer steps into reach (the rules cap them per turn). The same for both.
 */
/** Whether a fighter can act in its turn now (handed to it, not staggered or defending). */
function canAct(id:"hero"|"enemy"):boolean{
  // Phase C: either fighter acts from the shared neutral state too.
  return (session.continuous?["choice","attack","enemy_pause","windup"].includes(presentation):
    id==="hero"?presentation==="choice"||presentation==="attack":
    presentation==="enemy_pause"||presentation==="windup")&&
    ["ready","moving","attacking"].includes(fsm(id==="hero"?hero:enemy).state);
}
function offerExposed(now:number):void{
  if(!skinnedActors||legacyMotion||session.state.phase==="complete")return;
  // Phase C: the exposed archer is the one whose shot is live.
  const archer=(session.continuous?session.state.pending?.attackerId:session.state.activeActorId) as "hero"|"enemy"|undefined;
  if(!archer)return;
  const blade=archer==="hero"?"enemy":"hero";
  const reach=exposedReach(session.state,session.catalog,blade);
  const distance=movement.separation(hero.root,enemy.root);
  const archerActs=canAct(archer);
  const bladeFree=["ready","moving"].includes(fsm(blade==="hero"?hero:enemy).state);
  const exposed=!!reach&&distance<=reach.max&&distance>=reach.min&&archerActs&&bladeFree;
  const key=session.state.turn+":"+archer;
  if(exposedWatch.key!==key||!exposed){exposedWatch={key,since:exposed?now:null,offered:false};return;}
  exposedWatch.since??=now;
  // Once per stretch in reach (the rules cap a turn's openings).
  if(exposedWatch.offered||now-exposedWatch.since<EXPOSED_OPENING.graceMs)return;
  exposedWatch.offered=true;
  if(session.offerExposed(blade,now,distance))
    combatLog.add(now,"counter",blade,`the ${archer} is exposed in its reach (sep ${distance.toFixed(2)} m, `+
      `in reach ${Math.round(now-exposedWatch.since)} ms while it could act)`);
}
/** A window, announced once as it opens (also when it is taken in the
 * frame it opens: a tap kept while rising). */
function announceOpening(w:NonNullable<typeof session.state.counterWindow>,now:number):void{
  const key=w.actorId+":"+w.opensTick;
  if(counterWindowSeen===key)return;
  counterWindowSeen=key;
  counterStats.opened[w.actorId as "hero"|"enemy"]++;
  combatLog.add(now,"counter",w.actorId,`opening (${w.cause}): may counter for ${w.closesTick-w.opensTick} ms`);
  if(w.actorId==="hero"){notice("OPENING · COUNTER NOW");updateHud();}
}
/** Each frame: a newly opened window is announced; the opponent decides on its own. */
function counterFrame(now:number):void{
  offerExposed(now);
  const w=session.state.counterWindow;
  // A committed charge's mark lasts only while its opening is open.
  if(!w){committedOpening=null;return;}
  const key=w.actorId+":"+w.opensTick;
  if(now>=w.opensTick&&!rollPending(w.actorId))announceOpening(w,now);
  if(w.actorId==="enemy"&&skinnedActors&&counterPresentable()&&!rollPending("enemy")){
    if(enemyCounterAt?.key!==key&&w.cause==="exposed"&&committedOpening==="enemy"){
      // C6.6 6c: an opening its own committed charge made is taken as it
      // arrives: the strike was the run's intent (no second thought).
      committedOpening=null;
      enemyCounterAt={key,at:now,take:true};
      combatLog.add(now,"counter","enemy","strikes as it arrives (committed charge)");
    }
    if(enemyCounterAt?.key!==key){
      // Phase 6b: a utility (combat-ai openingTerms), not a coin.
      const base=w.attackId?session.catalog.attacks[w.attackId]?.damage:session.catalog.counters?.[w.counterId]?.damage;
      const me=session.state.actors.enemy!,them=session.state.actors.hero!;
      const take=enemyBrain.takesOpening({damage:Math.round((base??0)*COUNTER_WINDOW_DAMAGE_SHARE[w.cause]),
        targetHp:them.hp,ownHpShare:me.hp/me.maxHp,answerable:(w.chain??1)+1<=OPENING_CHAIN_LIMIT});
      const u=enemyBrain.lastOpening;
      const why=u?` (chance ${u.chance.toFixed(2)}: ${Object.entries(u.terms).filter(([,v])=>v!==0).map(([k,v])=>`${k} ${v>0?"+":""}${v.toFixed(2)}`).join(", ")})`:"";
      // Its own roll's opening is not seen but planned as it rises: taken as
      // it opens, as the hero's tap kept while rising (ROLL_COUNTER_BUFFER_MS).
      const rolled=rolledOpening?.actorId==="enemy"&&rolledOpening.opensTick===w.opensTick;
      const delay=rolled?0:enemyBrain.profile.perceptionDelayTicks;
      enemyCounterAt={key,at:w.opensTick+delay,take};
      combatLog.add(now,"counter","enemy",(take?rolled?"takes its opening as it comes up out of the roll":
        `sees the opening, counters in ${delay} ms`:"lets the opening pass")+why);
    }
    if(enemyCounterAt.take&&now>=enemyCounterAt.at&&now<=w.closesTick&&!reeling(fighters.enemy.state)&&
      now>=enemyDefenceLockUntil&&(session.state.actors.enemy?.readyAtTick??0)<=now){
      enemyCounterAt.take=false;
      takeCounterWindow("enemy",now);
    }
  }
  if(w.actorId==="hero"&&now>w.closesTick&&counterStats.expiredKey!==key){counterStats.expiredKey=key;updateHud();}
}
const counterStats={opened:{hero:0,enemy:0},taken:{hero:0,enemy:0},expiredKey:""};

/**
 * A perfect counter is authored gameplay with its own delayed impact.
 * It costs no extra action and does not open another reaction window.
 * Movement can still carry the opponent clear of the swing.
 */
function beginPerfectCounter(counter: PendingCounter, now: number, opening?: string): void {
  const fighter = counter.attackerId === "hero" ? hero : enemy;
  const target = counter.defenderId === "hero" ? hero : enemy;
  const ranged = counter.presentation === "bow_shot";
  if (ranged) throw new Error("Ranged interception continues its existing arrow, not a second attack.");
  const side=fighter===hero?"hero":"enemy";
  const effort=skinnedActors&&!legacyMotion&&MELEE_TIMING_FROM_CLIP?planEffort(side,"counter",now):undefined;
  let sequence=SWORD_RIPOSTE_COUNTER;
  if(effort){
    const impact=Math.round((counter.impactTick-counter.startedTick)/effort.rate);
    counter={...counter,impactTick:counter.startedTick+impact,recoveryScale:effort.recovery};
    session.state={...session.state,pendingCounter:counter};
    const tail=sequence.durationMs-sequence.cues.find(c=>c.type==="counter_impact")!.atMs;
    sequence={...sequence,durationMs:impact+Math.round(tail*effort.recovery),
      cues:sequence.cues.map(c=>c.type==="counter_impact"?{...c,atMs:impact}:c)};
    commitEffort(side,effort,now);
    stamina.swing(side,"counter",now);
  }
  counterSweep=skinnedActors&&!legacyMotion?new CounterSweep(counter):null;
  opponentContact.permits.delete(counter.attackerId);
  setPhase("counter", "counter", now);
  fighter.face(target.root.position);
  fighterEvent(fighter, "attack", now, attackTimeline("riposte",
    sequence.cues.filter(c => c.type === "counter_impact").map(c => c.atMs),
    sequence.durationMs, ["melee"]));
  // Owner (24 Dec): it goes in as far as its own blade reaches (the
  // catalogue's 2.2 m left it swinging at the air after a hop back).
  if(skinnedActors&&!legacyMotion)closeIn(fighter,target,session.catalog.counters?.[counter.id]?.reachMeters??MELEE_COUNTER_REACH_METERS,
    {motion:"riposte",approachDurationMs:(counter.impactTick-counter.startedTick)*.8,sequence},now);
  fighter.play("riposte",motionTiming(sequence,effort));
  if(skinnedActors&&!legacyMotion)skinned(fighter)?.strikeMps(undefined,undefined,true);
  else sound.play("slash");
  choreography.start(sequence, now);
  showEnemyIntent(counter.attackerId === "enemy" ? "AUTOMATIC COUNTER" : "COUNTERED");
  lastMessage = opening ? "COUNTER · Taking the opening" : "PERFECT PARRY · Riposte";
  notice(opening ? "COUNTER" : "PERFECT PARRY · RIPOSTE");
  updateHud();
}

function finishPerfectCounter(now: number): void {
  const queued = session.state.pendingCounter;
  if (!queued || presentation !== "counter" || now < queued.impactTick) return;
  const check=counterSweep?.counter===queued?counterSweep:null;
  const hit=check?.hit;
  if(check&&!hit&&now<=check.deadline)return;
  const by=queued.attackerId==="hero"?"hero":"enemy";
  const drive=driveOf(by,hit?.tick??now,hit?.motion?.closing,hit?.motion?.normal,hit?.motion?.local);
  const power=skinnedActors&&!legacyMotion&&hit?.regionId?powerOf(by,queued.id,hit.regionId,drive,now):null;
  const result = session.counterIfReady(now,skinnedActors&&!legacyMotion?{actualRegionId:hit?.regionId??null,...(power?{share:power.share,damageType:power.type}:{})}:"legacy");
  if (!result) return;
  counterSweep=null;
  const victim = result.outcome.defenderId === "hero" ? hero : enemy;
  const {damage,breakdown}=result.outcome;
  noteWound(breakdown,now);
  const detail=hit?.tick!=null?hit.surface+" on "+hit.regionId+" at "+Math.round(hit.tick-queued.impactTick)+" ms from impact":
    skinnedActors&&!legacyMotion?"no scoring contact":"legacy";
  combatLog.add(now,"counter",queued.attackerId,queued.id+" "+detail+" dmg "+damage+"; hp "+queued.defenderId+" "+session.state.actors[queued.defenderId]?.hp);
  if(!damage){
    lastMessage="Counter missed";
    notice("COUNTER MISSED",true);
    sound.play("miss");
    updateHud();
    return;
  }
  const permit=permitHit(hit,check?.prop,"hit",damage,breakdown.actualRegionId,now);
  if(permit)opponentContact.permits.set(queued.attackerId,permit);
  if(hit?.point)targetPoint.fromArray(hit.point);
  else{
    victim.root.getWorldPosition(targetPoint);
    targetPoint.y += chestHeight(victim, 1.65);
  }
  const side=queued.attackerId==="hero"?"hero":"enemy";
  holdContact(now,weaponSide(side).weapon,false,false);
  if(impactDirector.claim("counter/"+queued.id+"/"+queued.impactTick))effects.impact(bodyMaterial(weaponSide(side).weapon,false,breakdown.reasons.some(r=>r.startsWith("armor:"))),
    targetPoint,victim.root.position.clone().sub((side==="hero"?hero:enemy).root.position),.78*drive,now,quality==="low");
  visualFeedback.emit("critical", targetPoint, now,
    result.outcome.damage, result.outcome.defenderId === "hero");
  // The struck fighter's state follows its body (it was still "attacking"
  // through the riposte's hit clip: Phase 2/3 duel runs).
  fighterEvent(victim, "hit", now, reactionTimeline("light"));
  victim.play("hit");
  director.impact(.20);
  notice("COUNTER STRIKE · " + result.outcome.damage + " DAMAGE");
  lastMessage = "Counter dealt " + result.outcome.damage + " damage.";
  updateHud();
}

/** The force of the blow that is landing, for the rules. */
function blowIn(pending:PendingAttack,verdict:Exclude<ReturnType<typeof meleeVerdict>,"wait">,now:number):{contactShare?:number;contactType?:DamageType}{
  if(verdict)return verdict.contactShare===undefined?{}:{contactShare:verdict.contactShare,...(verdict.contactType?{contactType:verdict.contactType}:{})};
  if(!skinnedActors||legacyMotion||!pending.projectileGeometry||!pendingSpatialImpact?.actualRegionId)return {};
  const power=powerOf(pending.attackerId==="hero"?"hero":"enemy",pending.moveId,pendingSpatialImpact.actualRegionId,1,now);
  return {contactShare:power.share,contactType:power.type};
}
function landPlayerHit(now: number): void {
  const pending = session.state.pending;
  if(!pending || pending.attackerId!=="hero" || presentation!=="attack")return;
  const waitingForDefense=applyEnemyDefense(now);
  const option=session.activeDefense
    ? session.legalReactions().find(x=>x.moveId===session.activeDefense!.moveId &&
      x.technique==="projectile_intercept") : undefined;
  const clashTick=session.activeInterceptionPlan?.clashTick ?? option?.clashTick;
  if(clashTick!==undefined){
    if(now<clashTick)return;
  }else if(pending.projectileGeometry){
    if(!pendingSpatialImpact)
      pendingSpatialImpact=trajectoryImpact(pending,enemyHitVolumes,now);
    if(!pendingSpatialImpact)return; // Projectile has not touched or expired.
  }else if(now<pending.impactTick)return;
  const distance=movement.separationForHit(hero.root,enemy.root);
  if(!option && !pending.projectileGeometry && !pendingSpatialImpact && shotSnapshot)
    pendingSpatialImpact=enemyHitVolumes.impact(shotSnapshot);
  if(pendingSpatialImpact)impactWorldPoint=pendingSpatialImpact.impactPoint;
  if(!pending.projectileGeometry&&clashTick===undefined&&!waitingForDefense)recordContact(hero,"enemy",now);
  const verdict=clashTick===undefined&&!waitingForDefense?meleeVerdict(now):null;
  if(verdict==="wait")return;
  if(verdict)pendingSpatialImpact={actualRegionId:verdict.actualRegionId,contact:verdict.contact,
    impactPoint:impactWorldPoint??enemy.root.position.clone()};
  const geometry=defenseGeometry(now);
  const arrowReason=geometry.arrowGuard?undefined:arrowMiss(pending,pendingSpatialImpact,now);
  const missReason=verdict?.missReason??arrowReason;
  const guardPoint=geometry.point??(sweep.key===blowKey()?sweep.guard?.contact?.point:undefined);
  const result=session.resolveIfReady(now,distance,waitingForDefense,
    pendingSpatialImpact?{...pendingSpatialImpact,dodgeThreat:geometry.dodgeThreat,arrowGuard:geometry.arrowGuard,shieldStop:geometry.shieldStop,meleeContest:verdict?.meleeContest,...(missReason?{missReason}:{}),...blowIn(pending,verdict,now)}:undefined,
    skinnedActors&&!legacyMotion?classifyInterruption:undefined);
  if(!result)return;
  enemyBrain.observeAttack(result.outcome.attackerId,result.outcome.breakdown.intendedRegionId??result.outcome.breakdown.actualRegionId);
  if(result.outcome.hitIndex===0)enemyBrain.observeMove(result.outcome.attackerId,pending.moveId);
  playOutcome(result,now,guardPoint,geometry.contact,geometry.stuck);
  pendingSpatialImpact=null;
  plannedEnemyDefense=null;
  if(result.outcome.counter)beginPerfectCounter(result.outcome.counter,now);
}

function finishEnemyImpact(now: number): void {
  const pending=session.state.pending;
  if(!pending || pending.attackerId!=="enemy" || presentation!=="windup")return;
  const option=session.activeDefense
    ? session.legalReactions().find(x=>x.moveId===session.activeDefense!.moveId &&
      x.technique==="projectile_intercept") : undefined;
  const clashTick=session.activeInterceptionPlan?.clashTick??option?.clashTick;
  if(clashTick!==undefined){
    if(now<clashTick)return;
  }else if(pending.projectileGeometry){
    if(!pendingSpatialImpact)
      pendingSpatialImpact=trajectoryImpact(pending,heroHitVolumes,now);
    if(!pendingSpatialImpact)return;
  }else if(now<pending.impactTick)return;
  const distance=movement.separationForHit(enemy.root,hero.root);
  if (!pending.projectileGeometry && pending.intendedRegionId) {
    pendingSpatialImpact = heroHitVolumes.meleeImpact(
      enemy.socketWorld(new THREE.Vector3()), pending.intendedRegionId,
      session.catalog.attacks[pending.moveId]!.reachMeters, distance);
  }
  if(!option && !pending.projectileGeometry && !pendingSpatialImpact && shotSnapshot)
    pendingSpatialImpact=heroHitVolumes.impact(shotSnapshot);
  if(pendingSpatialImpact)impactWorldPoint=pendingSpatialImpact.impactPoint;
  if(!pending.projectileGeometry&&clashTick===undefined)recordContact(enemy,"hero",now);
  const verdict=clashTick===undefined?meleeVerdict(now):null;
  if(verdict==="wait")return;
  if(verdict)pendingSpatialImpact={actualRegionId:verdict.actualRegionId,contact:verdict.contact,
    impactPoint:impactWorldPoint??hero.root.position.clone()};
  const geometry=defenseGeometry(now);
  const arrowReason=geometry.arrowGuard?undefined:arrowMiss(pending,pendingSpatialImpact,now);
  const missReason=verdict?.missReason??arrowReason;
  const guardPoint=geometry.point??(sweep.key===blowKey()?sweep.guard?.contact?.point:undefined);
  const result=session.resolveIfReady(now,distance,undefined,
    pendingSpatialImpact?{...pendingSpatialImpact,dodgeThreat:geometry.dodgeThreat,arrowGuard:geometry.arrowGuard,shieldStop:geometry.shieldStop,meleeContest:verdict?.meleeContest,...(missReason?{missReason}:{}),...blowIn(pending,verdict,now)}:undefined,
    skinnedActors&&!legacyMotion?classifyInterruption:undefined);
  if(!result)return;
  enemyBrain.observeAttack(result.outcome.attackerId,result.outcome.breakdown.intendedRegionId??result.outcome.breakdown.actualRegionId);
  if(result.outcome.hitIndex===0)enemyBrain.observeMove(result.outcome.attackerId,pending.moveId);
  playOutcome(result,now,guardPoint,geometry.contact,geometry.stuck);
  pendingSpatialImpact=null;
  // A multi-hit attack is still in the defender's reaction phase after its
  // first hit. Do NOT cancel the choreography, retreat, or enter next turn.
  // The domain advances the hit cursor and resets chosen defense per hit.
  if(!result.outcome.finalHit){
    defenseBuffer.clear();
    enemyBrain.observeDefense("hero",result.outcome.technique);
    const next=session.state.pending!;
    showEnemyIntent("COMBINATION · HIT "+(next.hitIndex+1)+"/"+next.hits.length);
    lastMessage="STRIKE "+(result.outcome.hitIndex+1)+
      " RESOLVED · React again when the next weapon swing connects!";
    director.setShot("defense");
    updateHud();
    return;
  }
  enemyBrain.observeDefense("hero",result.outcome.technique);
  if(result.outcome.projectileClash)return;
  if(result.outcome.counter){
    beginPerfectCounter(result.outcome.counter,now);
    return;
  }
  // Owner: a melee attacker stays close after its strike (it pressed in);
  // spacing for the weapon it then holds moves it, at a walk the gait
  // shows. The pre-rework review still walks back to its mark.
  if (!skinnedActors || legacyMotion) {
    movement.retreat(enemy.root,now,ARCHERY_REACTION.durationMs);
  }
  enemyBrain.markRecovering();
  setPhase("reaction","reaction",now);
  choreography.start(ARCHERY_REACTION,now);
  // Phase 4 (owner, 12 Dec: "it stops midway"): hit, dodged or parried, the
  // swing plays through its follow-through and recovery and then returns to
  // idle on its own, as the hero's does (it was cut to idle at the impact).
  if (!skinnedActors || legacyMotion) enemy.play("idle");
}
/** Back to idle, unless the fighter's attack is still following through (it
 * ends on its own; a new action may still cut in). */
function idleAfterFollowThrough(w: AnimatedWarrior): void {
  if (skinnedActors && !legacyMotion && skinned(w)?.actionState === "attack") return;
  w.play("idle");
}

function onCue(cue: CombatCue, at: number, now: number): void {
  combatLog.add(now, "cue", session.state.pending?.attackerId ?? session.state.pendingCounter?.attackerId ?? "",
    `${cue} (due ${Math.round(now - at)} ms ago)`);
  switch (cue) {
    case "counter_impact":
      finishPerfectCounter(now);
      break;
    case "camera_draw":
    case "melee_draw":
      director.setShot(session.state.pending?.attackerId === "enemy" ? "enemy_attack" : "attack");
      break;
    case "bow_release": {
      const enemyAttacks = session.state.pending?.attackerId === "enemy";
      const attacker = enemyAttacks ? enemy : hero;
      const defender = enemyAttacks ? hero : enemy;
      attacker.socketWorld(heroSocket);
      defender.root.getWorldPosition(targetPoint);
      targetPoint.y += chestHeight(defender, 1.7);
      const pending=session.state.pending;
      if(!pending)break;
      const id=activeIncomingId();
      if(!id)break;
      incomingProjectileId=id;
      if(pending.projectileGeometry){
        // Owner (quick draw log: the arrow left 1.06 m from the bow hand, a
        // dodge still carrying the archer when the shot was planned): the
        // arrow leaves from the bow hand where it is now, re-aimed at the
        // same point at the same tick; the shared geometry is updated, so
        // the flight drawn, the hit test and the instincts stay one.
        const planned=pending.projectileGeometry.incoming;
        if(skinnedActors&&!legacyMotion&&planned.kind==="ballistic"&&pending.impactTick-Math.floor(at)>=10){
          // The arrow leaves along the drawn arrow, whatever it was aimed
          // at (owner, 24 Dec: it flew at the target from a bow pointing
          // elsewhere). The body has been bringing the bow onto this flight
          // since the draw (aimBows); what it did not reach is a miss.
          const line=skinned(attacker)?.drawnArrow,who=enemyAttacks?"enemy":"hero";
          // From the string: at arm's length the bow is already past the body.
          const from=line?.nock??heroSocket;
          const {flight:ideal,tracked}=aimedFlight(pending,attacker,defender,from,Math.floor(at),now);
          if(tracked>.05)combatLog.add(now,"attack",who,`tracks its target to the release: aim moved ${tracked.toFixed(2)} m`);
          if(arrowTargetAtShot&&chosenDefense()?.technique!=="dodge")arrowTargetAtShot=defender.root.position.clone();
          let incoming=ideal;
          if(line&&ideal.kind==="ballistic"){
            const v=ideal.velocity,wanted=new THREE.Vector3(v.x,v.y,v.z),along=line.rest.clone().sub(line.nock).normalize();
            const off=THREE.MathUtils.radToDeg(along.angleTo(wanted)),reach=defender.root.position.distanceTo(attacker.root.position);
            combatLog.add(now,"attack",who,`the arrow flies as the bow points: ${off.toFixed(1)} deg off its aim (${(Math.tan(Math.min(1.4,off*Math.PI/180))*reach).toFixed(2)} m at the target)`);
            along.multiplyScalar(wanted.length());
            incoming={...ideal,velocity:{x:along.x,y:along.y,z:along.z}};
          }
          session.state={...session.state,pending:{...pending,projectileGeometry:{...pending.projectileGeometry,incoming}}};
        }
        const flightPath=session.state.pending!.projectileGeometry!.incoming;
        projectiles.launchTrajectory(id,flightPath,at);
        // Phase 3b (ArrowFlight): how far the bow hand is from where the
        // flight was planned to leave, and the hand at full draw learned
        // for the archer's next shot.
        const path=planned;
        if(path.kind==="ballistic"&&skinnedActors&&!legacyMotion){
          const planned=new THREE.Vector3(path.origin.x,path.origin.y,path.origin.z);
          const aim=new THREE.Vector3(path.origin.x+path.velocity.x,0,path.origin.z+path.velocity.z);
          const {ahead,left}=archerFrame(attacker,aim);
          const rel=heroSocket.clone().sub(attacker.root.position);
          const drawn={ahead:rel.dot(ahead),up:rel.y,side:rel.dot(left)};
          drawOffsets.set(attacker,drawn);
          const flown=flightPath.kind==="ballistic"?flightPath.velocity:path.velocity;
          const speed=Math.hypot(flown.x,flown.y,flown.z);
          combatLog.add(now,"attack",enemyAttacks?"enemy":"hero",`arrow leaves at ${speed.toFixed(1)} m/s, `+
            `${Math.round(pending.impactTick-path.startTick)} ms flight; bow hand ${heroSocket.distanceTo(planned).toFixed(2)} m from the planned start${flightPath!==path?" (leaves from the bow)":""} `+
            `(hand ahead ${drawn.ahead.toFixed(2)}, up ${drawn.up.toFixed(2)}, left ${drawn.side.toFixed(2)} m; height ${(chestHeight(attacker,1.7)/.62).toFixed(2)} m)`+
            aimNote(attacker));
        }
      }else{
        projectiles.launch(id,heroSocket,shotSnapshot?.toward ?? targetPoint,
          at,Math.max(1,pending.impactTick-at));
      }
      if(!enemyAttacks&&pending.startedTick===chargedShotTick){
        effects.glint("hero",heroSocket,now);
        air.pulse(heroSocket,targetPoint.clone().sub(heroSocket),now,"release");
        chargedShotTick=undefined;
      }
      sound.play("release");
      break;
    }
    case "melee_swing": {
      const pending=session.state.pending;
      if(!pending)break;
      const feel=presentationForAttack(session.catalog.attacks[pending.moveId]!).feel;
      if(feel&&!swingsHeard(pending)){
        sound.play(feel.swingSound);
      }
      break;
    }
    case "melee_impact":
      if (session.state.pending?.attackerId === "enemy") {
        recordContact(enemy, "hero", now);
        finishEnemyImpact(now);
      } else {
        recordContact(hero, "enemy", now);
        landPlayerHit(now);
      }
      break;
    case "arrow_hit":
      // (Phase 4: the shot's impact time opens the archer to a stalker,
      // whether it hit or not.)
      lastArrowLandedAt = at;
      // Deadline fallback only. Swept projectile-body contact normally wins
      // and resolves earlier, using the exact hit point and contact tick.
      if (session.state.pending?.attackerId === "enemy") finishEnemyImpact(now);
      else landPlayerHit(now);
      break;
    case "melee_recover":
      // C6.6: a melee attacker stays where its strike took it (it presses);
      // an archer facing it opens the distance itself (spacing, escapes).
      // The pre-rework review still walks back to its place.
      if (!skinnedActors || legacyMotion) {
        if (session.state.pending?.attackerId === "enemy") {
          movement.retreat(enemy.root, now, 675);
        } else {
          movement.retreat(hero.root, now, 675);
        }
      }
      director.setShot("decision");
      break;
    case "camera_defense":
      director.setShot("defense");
      break;
    case "feint_flash": {
      // Presentation-only: the swing breaks off here (no hit cursor, no
      // damage). C6.6 Phase 5: no text tells it apart; the defender reads
      // the motion (the old "FALSE SWING" notice told it for them).
      const pending=session.state.pending;
      if(pending){
        runtimeGuard.record(now,pending.attackerId+"-feint",pending.moveId);
        combatLog.add(now,"attack",pending.attackerId,`${pending.moveId}: the swing breaks off (feint)`);
        updateHud();
      }
      break;
    }
    case "enemy_swing": {
      director.setShot("windup");
      const pending=session.state.pending;
      if(pending){
        const feel=presentationForAttack(session.catalog.attacks[pending.moveId]!).feel;
        if(feel&&!swingsHeard(pending)){
          sound.play(feel.swingSound);
        }
      }
      break;
    }
    case "enemy_impact":
      // A pattern move's contact (the same for the hero's: Phase 5 feint).
      if (session.state.pending?.attackerId === "hero") {
        recordContact(hero, "enemy", now);
        landPlayerHit(now);
        break;
      }
      if (session.state.pending?.attackerId === "enemy") recordContact(enemy, "hero", now);
      finishEnemyImpact(now);
      break;
    case "reaction_close":
      finishEnemyImpact(now);
      break;
    case "camera_recover":
      director.setShot("decision");
      break;
  }
}

// Manual input is consumed only at fixed simulation boundaries. The session
// still owns resources, hit timing, recovery, reaction windows and legality.
let preparing:number|null=null;
let sprinting=false;
let follow:{kind:Branch;until:number;weapon:string}|null=null;
let lastCut="", chainUntil=0, airUntil=0, evadeUntil=0, guardKey="";
const desired=new THREE.Vector3();
const targetYaw=()=>Math.atan2(enemy.root.position.x-hero.root.position.x,enemy.root.position.z-hero.root.position.z);
function interruptDirect(){
  preparing=null;follow=null;evadeWish=null;lastCut="";
  strikeCancel("interrupted");
  desired.setScalar(0);
}
/** Ground free along `dir` (unit), up to `meters`: to the arena's edge, the
 * opponent, or (on foot) a step too high to take. */
function openGround(dir:THREE.Vector3,meters:number,onFoot=true,actor=hero):number{
  const at=actor.root.position,to=(actor===hero?enemy:hero).root.position.clone().sub(at);
  const free=roomBefore(dir,to,Math.min(meters,Math.max(0,rayToCircle(at,dir,OUTSKIRTS.radius-DODGE_EDGE_METERS))));
  const end=at.clone().addScaledVector(dir,free);
  return onFoot&&Math.abs(arena.groundHeight(end.x,end.z)-at.y)>.48?0:free;
}
const heroJumpTier=()=>jumpTier(LAB_PLAYER_LOOK.body["macro/weight"]??.5,LAB_PLAYER_LOOK.body["macro/muscle"]??.5,stamina.share("hero"));
/** A dodge on the run: a dive, a roll or a lunge along the run, by the body
 * (runDodgeKind), over the clip's own ground. Null: not running, or no room.
 * Toward a weapon of its own on the ground it rolls from a stand too, and
 * takes it up as it goes by (`grab`). */
const logRoll=(run:Roll,now:number)=>combatLog.add(now,"move","hero",
  `${run.grab?`rolls for its ${run.grab}`:"dodges on the run"} (${run.kind}): ${run.meters.toFixed(2)} m in ${Math.round(run.ms)} ms`);
type Roll={dir:THREE.Vector3;meters:number;ms:number;profile:(t:number)=>number;kind:string;grab:CarryItem|null};
function runDodge():Roll|null{
  const velocity=movement.velocityOf(hero.root).setY(0),speed=velocity.length();
  const run=rollAlong("hero",(desired.lengthSq()>.01?desired.clone():velocity).normalize(),speed);
  if(run?.grab)reaching.hero=run.grab;
  return run;
}
function rollAlong(id:Id,dir:THREE.Vector3,speed:number):Roll|null{
  const actor=id==="hero"?hero:enemy,body=skinned(actor),running=speed>=TRAVERSAL.rollMps;
  if(!body||dir.lengthSq()<.5||!running&&!bodyOf(id)?.lying().length)return null;
  const look=id==="hero"?LAB_PLAYER_LOOK:opponent,able=runDodgeKind(jumpTier(look.body["macro/weight"]??.5,look.body["macro/muscle"]??.5,stamina.share(id)),wounds[id].lameness());
  const roll=(kind:typeof able):Roll|null=>{
    const {id:clip,startSeconds}=LAB_TRAVERSAL.dodge[kind],r=LAB_TRAVERSAL.rate;
    let curve=body.traverse(clip,1,startSeconds);
    if(!curve)return null;
    // Entered at the run's speed, never past what a defending body does.
    const most=FIGHTER_STATE_RULES.defending.maxSpeed*ROLL_SPEED_SHARE/Math.max(.1,peakMps(curve.profile,curve.meters,curve.ms));
    const rate=Math.min(most,THREE.MathUtils.clamp(speed/(curve.meters/curve.ms*1000),r.min,r.max));
    curve=body.traverse(clip,rate,startSeconds)!;
    const grab=kind==="heavy"?null:snatchable(id,dir,{...curve,lowAt:SNATCH.rollLowAt});
    if(grab)body.snatch(grab.item);
    return {dir:grab?.dir??dir,meters:grab?.meters??curve.meters,ms:curve.ms,profile:curve.profile,kind,grab:grab?.item??null};
  };
  const run=roll(able);
  if(!run||!running&&!run.grab||!run.grab&&openGround(dir,run.meters,true,actor)<run.meters-.05){body.cancelEscapeRoll();return null;}
  return run;
}
/** Shows a dodge or jump travelling along `dir`: the body turns into it. */
function headInto(dir:THREE.Vector3,now:number,ms:number){
  rollFacing={id:"hero",yaw:Math.atan2(dir.x,dir.z),ends:now+ms};
}
function directEvade(now:number,jump:boolean):boolean{
  const body=skinned(hero);
  return !!body&&stamina.share("hero")>WINDED.atShare&&(jump?directJump(body,now):directDodge(body,now));
}
/** A jump or dodge pressed while the body is still busy is kept this long
 * and starts the moment it may; a tap is enough, nothing is held. */
const EVADE_BUFFER_MS=350;
let evadeWish:{jump:boolean;until:number;late?:boolean}|null=null;
/** Whether the hero's body is free to leave the ground: what it is doing
 * decides, not whose phase of the fight shows. */
const heroMayEvade=(now:number)=>!runtimeFault&&!falling.hero&&now>=defenceLockUntil&&!plans.hero&&!recovering(hero,now)&&fighterAvailable("hero")&&
  ["ready","moving"].includes(fighters.hero.state)&&!movement.activity(hero.root);
/** How a killed body's speed runs out as its legs go (its travel per m/s, s). */
const DEAD_WEIGHT=(()=>{const seconds=.45,ms=1100,left=Math.exp(-ms/1000/seconds);
  return {seconds:seconds*(1-left),ms,profile:(t:number)=>(1-Math.exp(-t*ms/1000/seconds))/(1-left)};})();
/** Put on the ground so often in a fight, and no more (KNOCKDOWN.perFight). */
const mayFall=(id:"hero"|"enemy")=>timesDown[id]<KNOCKDOWN.perFight;
/** The knockdown a heavy blow brings this body (fallFor), and the ground it
 * covers; null: it staggers. */
function knockedDown(target:AnimatedWarrior,blow:Flat|null,region:string|null|undefined,rolling:boolean,impact?:BodyImpactResult){
  const id=target===hero?"hero":"enemy",body=skinned(target);
  if(!body||!mayFall(id))return null;
  const facing=target.root.getWorldQuaternion(new THREE.Quaternion()),inverse=facing.clone().invert();
  const own=(v:THREE.Vector3)=>v.applyQuaternion(inverse);
  const velocity=movement.velocityOf(target.root).setY(0),push=blow?new THREE.Vector3(blow.x,0,blow.z).normalize():null;
  let kind=fallFor({rolling,velocity:own(velocity.clone()),push:push&&own(push.clone()),region,overwhelms:impact?.kind==="down"});
  if(!kind)return null;
  // It goes down with the speed it had and what the blow adds to its mass.
  if(push&&impact)velocity.addScaledVector(push,impact.deltaMps);
  const mps=velocity.length();
  const plan=(k:FallId)=>{
    const f=body.knockdown(k,mps);
    if(!f)return null;
    const dir=new THREE.Vector3(f.heading.x,0,f.heading.z).applyQuaternion(facing).setY(0).normalize();
    // Down a slope a falling body goes further, up one less.
    const meters=f.meters*slopeSlide(gradeAlong(arenaGround,target.root.position.x,target.root.position.z,dir.x,dir.z));
    return {...f,dir,meters,room:openGround(dir,meters,false,target)};
  };
  let fall=plan(kind),why=rolling?"struck in its roll":`struck in the ${region??"body"} at ${mps.toFixed(1)} m/s`;
  if(!fall)return null;
  if(!rolling&&!fitsRoom(fall.meters,fall.room)){
    why+=`, ${fall.room.toFixed(1)} m free ahead`;kind="swept";fall=plan(kind);
    if(!fall)return null;
  }
  return {...fall,id:kind,why,meters:Math.min(fall.meters,fall.room)};
}
/** Owner (25 Dec): a body on the ground can be struck where a blow reaches
 * it; only while physics alone has it, nothing does. */
const wasFloored={hero:false,enemy:false};
function flooredFrame(now:number):void{
  for(const [id,actor,volumes] of [["hero",hero,heroHitVolumes],["enemy",enemy,enemyHitVolumes]] as const){
    volumes.untouchable=!!skinned(actor)?.limp;
    const floored=fighters[id].state==="floored";
    if(wasFloored[id]&&!floored&&fighters[id].state!=="down")combatLog.add(now,"reaction",id,"is back on its feet");
    wasFloored[id]=floored;
  }
}
/** A heavy blow taken in the air: the stagger waits for the landing. */
function staggerFrame(now:number):void{
  for(const id of ["hero","enemy"] as const){
    const due=staggerAfterRoll[id],actor=id==="hero"?hero:enemy,body=skinned(actor);
    if(!due||body?.dodgeBody==="in_air"||body?.dodgeBody==="rolling")continue;
    staggerAfterRoll[id]=null;
    // (Something else has the body since: another blow, a fall.)
    if(!body||(session.state.actors[id]?.hp??0)<=0||reeling(fighters[id].state))continue;
    movement.halt(actor.root,now);
    if(!fighterEvent(actor,"hit",now,reactionTimeline("heavy")))continue;
    if(due.blow)body.hitFrom(due.blow,due.region);
    body.hitWeight("heavy");
    actor.play("hit_heavy");
    combatLog.add(now,"reaction",id,"comes up out of its roll staggering");
  }
}
function evadeFrame(now:number):void{
  if(!evadeWish)return;
  const {jump,until,late}=evadeWish;
  // Pressed too late for this blow: it waits for the blow to pass.
  if(late&&presentation==="windup"&&session.state.pending&&now<=until)return;
  // A dodge pressed as the blow comes is the timed defence; earlier it
  // simply moves the body, and the blow meets it or not.
  const pending=session.state.pending;
  const option=!jump&&presentation==="windup"&&pending?.defenderId==="hero"&&now>=defenceLockUntil?
    session.legalReactions().find(o=>o.technique==="dodge"):undefined;
  if(option&&now>=defenseOpeningTick(pending!,option)-defenseBuffer.leadTicks){
    evadeWish=null;attemptDefense("dodge",now);
  }else if(heroMayEvade(now)){
    evadeWish=null;
    if(!directEvade(now,jump))notice(stamina.winded("hero")?"OUT OF BREATH":"NO ROOM",true);
  }else if(now>until){evadeWish=null;notice("STILL RECOVERING",true);}
}
/** A jump leaves the ground with the velocity the body has: running, it is
 * a running jump in that direction and lands still running. */
function directJump(body:SkinnedWarrior,now:number):boolean{
  const tier=heroJumpTier(),lame=wounds.hero.lameness();
  const leave=takeoff(movement.velocityOf(hero.root),desired,FIGHTER_STATE_RULES.defending.maxSpeed*ROLL_SPEED_SHARE);
  const dir=new THREE.Vector3(leave.x,0,leave.z),speed=dir.length();
  if(speed>.01)dir.divideScalar(speed);
  const running=speed>=TRAVERSAL.runMps;
  body.jumpTier=tier&&lame<BODY_CONDITION.lameFrom?tier:"hop";
  // Thrown with the run's speed; gravity and the ground on its way decide
  // when it lands (JumpFlight), and the stick has the body again at once.
  const from=hero.root.position.clone(),room=speed>.1?openGround(dir,8,false):0;
  const ground=(t:number,y=0)=>{
    const m=Math.min(room,speed*t);
    return support(from.x+dir.x*m,from.z+dir.z*m,from.y+y)-from.y;
  };
  let clip:string=LAB_TRAVERSAL.jump[runJumpKind(tier,lame)],flight=running?body.jump(clip,ground):null;
  if(!flight){clip=body.evasionBody("jump")?.clipId??"";flight=body.jump(clip,ground);}
  if(!flight)return false;
  const ms=flight.landSeconds*1000;
  if(!fighterEvent(hero,"defend",now,defenceTimeline("dodge",ms,0,["evade"])))return false;
  body.suppressDodgeTravel();
  hero.play("dodge");
  const wants=speed*ms/1000,meters=Math.min(room,wants);
  if(meters>.01)movement.dodgeAway(hero.root,dir,now,ms*meters/wants,meters,t=>t,meters>wants-.01);
  if(running)headInto(dir,now,ms);
  defenceLockUntil=airUntil=now+ms;airborne={at:now,from:from.y,flight};
  defenceShownAt.set("hero",now);
  stamina.effort("hero","jump",JUMP_ABILITY.effortPoints[tier??"hop"],now);
  combatLog.add(now,"move","hero",`${running?"running ":""}jump (${clip}): ${speed.toFixed(1)} m/s off the ground, ${meters.toFixed(2)} m, lands after ${Math.round(ms)} ms ${(flight.base(ms/1000)*100).toFixed(0)} cm ${flight.base(ms/1000)<0?"lower":"higher"}`);
  return true;
}
/** A dodge whose clip stays in place: ground (m) and time (ms). */
const DODGE_STEP={meters:1.3,ms:380};
function directDodge(body:SkinnedWarrior,now:number):boolean{
  const run=runDodge();
  const away=hero.root.position.clone().sub(enemy.root.position).setY(0).normalize();
  const dir=run?.dir??(desired.lengthSq()>.01?desired.clone().normalize():away);
  const side=dir.x*away.z-dir.z*away.x;
  const travel=Math.abs(side)<.48?"back":side>0?"right":"left";
  const curve=run??body.dodgeCurve(travel);
  // A clip in place hops its ground in one quick step, as a timed dodge does.
  const ms=curve?.ms??DODGE_STEP.ms;
  const meters=run?.meters??openGround(dir,Math.min(2,curve?.meters??DODGE_STEP.meters));
  if(!fighterEvent(hero,"defend",now,defenceTimeline("dodge",ms,DEFENCE_RECOVERY_MS,["evade"])))return false;
  if(!run)body.pickDodge(travel);
  body.suppressDodgeTravel();
  hero.play("dodge");
  if(meters>.01)movement.dodgeAway(hero.root,dir,now,ms,meters,curve?.profile);
  if(run)headInto(dir,now,ms);
  defenceLockUntil=now+ms+DEFENCE_RECOVERY_MS;
  defenceShownAt.set("hero",now);
  evadeUntil=defenceLockUntil+450;
  if(run)logRoll(run,now);
  return true;
}
function directAttack(kind:Branch,now:number){
  const weapon=session.state.actors.hero!.equippedId;
  if(heroCounterOpen(now)&&takeCounterWindow("hero",now))return;
  const busy=!!handsOf("hero")?.busy;
  if(busy||!isPlayerDecision()||now<defenceLockUntil||!["ready","moving"].includes(fighters.hero.state)){
    // Kept and struck as soon as it may (the latest press wins).
    evadeWish=null;
    follow={kind,weapon,until:Math.max(now+750,session.strike("hero")?.impactTick??0,defenceLockUntil)+1250};
    return;
  }
  const legal=session.legalAttacks("enemy",strikeSeparation());
  const id=weapon==="fists"?"kick":bowEquipped("hero")?(kind==="special"?"recover_shot":kind==="kick"?undefined:"quick_draw"):
    resolveBranch(kind,now<chainUntil?lastCut:"",legal);
  if(!id||!legal.includes(id)){notice("UNAVAILABLE · CHECK WEAPON AND ENERGY",true);return}
  startPlayerAttack(now,false,undefined,undefined,id);
  if(session.strike("hero")?.moveId===id){
    lastCut=id;chainUntil=session.strike("hero")!.impactTick+1250;
    combatLog.add(now,"input","hero","manual "+kind+" → "+id);
  }
}
// The stick owns its heading through a camera cut. Explicit lock uses
// target-relative strafe, with no dependency on camera animation.
const cameraForward=new THREE.Vector3();
const torsoScreen=new THREE.Vector3(),headScreen=new THREE.Vector3(),bowScreen=new THREE.Vector2(),drawOffset=new THREE.Vector2();
function trackBow(c:DirectControls){
  camera.updateMatrixWorld();
  const visible=enemyHitVolumes.visibleRegionIds;
  const center=visible.includes("torso")?"torso":visible[0];
  if(!center){aimCursor.recenter();return}
  enemyHitVolumes.aimCenter(center,torsoScreen).project(camera);
  if(visible.includes("head"))enemyHitVolumes.worldCenter("head",headScreen).project(camera);
  else headScreen.copy(torsoScreen);
  if(torsoScreen.z>1||torsoScreen.z< -1){aimCursor.recenter();return}
  // Use apparent body size, including a leaning opponent. Do not pull a
  // deliberate offset back to the centre or choose a different hit region.
  const scale=THREE.MathUtils.clamp(Math.hypot((headScreen.x-torsoScreen.x)*camera.aspect,
    headScreen.y-torsoScreen.y),.04,.65);
  // (Let go, the control's own offset is back at zero: the shot keeps its.)
  if(heldDraw&&heldDraw.releasedAt===null)drawOffset.set(c.aimX,c.aimY);
  const {x,y}=drawOffset;
  bowScreen.set(torsoScreen.x+x*scale/camera.aspect,torsoScreen.y+y*scale);
  const legs=y<-.43;
  if(legs||(Math.abs(x)>.19&&y<.65))
    enemyHitVolumes.assistLimb(camera,bowScreen,scale,legs);
  aimCursor.absolute(bowScreen.x,bowScreen.y,"touch");
}
/** A held strike draws the bow as soon as the hero may. */
function drawWhenFree(now:number):void{
  if(now>=defenceLockUntil&&isPlayerDecision()&&["ready","moving"].includes(fighters.hero.state)&&!heroCounterOpen(now)&&!heroCounterRising(now)&&
    session.legalAttacks("enemy",movement.separation(hero.root,enemy.root)).includes("arrow"))strikePress("mouse");
}
function directFrame(c:DirectControls,now:number,dt:number){
  if(presentation==="intro"||presentation==="boss_transition"||session.state.phase==="complete"){
    if(c.events.length||c.owners.size||preparing!==null||follow)c.clear();
    if(session.state.phase==="complete")c.label("Duel over · Pause to restart");
    return;
  }
  if(binding.active){
    c.rotate(targetYaw(),dt,false);
    while(c.events.length&&c.events[0]!.time<=now+1e-6){
      const {action,phase}=c.events.shift()!;
      if(phase!=="down")continue;
      if(action==="strike"||action==="heavy")binding.choose("push");
      if(action==="guard")binding.choose("redirect");
      if(action==="kick"||action==="technique")binding.choose("strike");
      if(action==="dodge"||action==="cancel")binding.choose("release");
    }
    if(c.axis().y<-.65)binding.choose("release");
    c.label("Weapon bind");
    return;
  }
  const bow=bowEquipped("hero"),guard=c.held("guard");
  c.rotate(targetYaw(),dt,bow&&(guard||!!heldDraw));
  const {x,y}=c.axis();
  const magnitude=Math.hypot(x,y);
  if(hybrid){
    if(magnitude<=.08)c.movementYaw=null;
    else if(c.movementYaw===null){
      camera.getWorldDirection(cameraForward);
      c.movementYaw=Math.atan2(cameraForward.x,cameraForward.z);
    }
  }
  const yaw=c.mode==="lock"?targetYaw():(c.movementYaw??c.yaw);
  const spent=stamina.winded("hero");
  if(spent)c.releaseSprint();
  const sprint=c.held("sprint")&&!guard&&!spent&&wounds.hero.lameness()<BODY_CONDITION.lameFrom;
  const top=movement.limitsOf(hero.root).topMps;
  let pace=Math.min(top,sprint?7:guard?1.65:3.1);
  if(hybrid){
    const analog=!!(c.x||c.y);
    // (A walk on a hurt leg is slower too, as an opponent's is.)
    const base=(analog?stickPace(magnitude):magnitude*(sprint?5.35:3.25))*lameSpeed(wounds.hero.lameness());
    // Even with sprint lock, feathering the stick toward neutral must
    // brake the body instead of maintaining full speed until release.
    const speed=c.sprintLocked&&sprint?Math.max(base,4.4*THREE.MathUtils.smoothstep(magnitude,.12,STICK_SPRINT.from)):base;
    const cap=guard?1.85:sprint?5.35:4;
    pace=magnitude>0?Math.min(top,cap,speed)/magnitude:0;
    if(heldDraw&&c.precisionSlow&&!c.slowUsed&&Math.hypot(c.aimX,c.aimY)>.15){
      c.slowUsed=true;labSlowMotion(.72,420,140);
    }
  }
  // Out of breath it walks until some is back.
  if(spent)pace=Math.min(pace,WINDED.walkMps/Math.max(magnitude,1));
  desired.set(y*Math.sin(yaw)-x*Math.cos(yaw),0,y*Math.cos(yaw)+x*Math.sin(yaw)).multiplyScalar(pace);
  if(fetching!==null){
    const near=lyingNear("hero"),stop=!near||now>fetching||preparing!==null||!!heldDraw||!!evadeWish||!!follow;
    if(stop)fetching=null;
    else if(freeHands("hero",now)){
      // Running at it, it keeps running until it can slide by it.
      const mps=movement.speedOf(hero.root,now),run=mps>=SNATCH.slideMps&&near.meters>1&&stamina.share("hero")>WINDED.atShare;
      const go=run?near.at.clone().sub(hero.root.position).setY(0).setLength(Math.max(mps,SNATCH.slideMps+.3)):walkToWeapon("hero",near.at,now,2.4);
      if(run&&slideForWeapon("hero",now)){fetching=null;desired.set(0,0,0);}
      else if(go)desired.copy(go);
      else{fetching=null;desired.set(0,0,0);pickUpWeapon("hero",near,now);}
    }
  }
  if(stuck){
    // Both have their hands full (stuckFrame): nothing is asked of them.
    desired.set(0,0,0);follow=null;evadeWish=null;preparing=null;
    c.events.length=0;c.label("Weapon stuck");
    return;
  }
  while(c.events.length && c.events[0]!.time<=now+1e-6){
    const {action,phase,time}=c.events.shift()!;
    if(action==="wheel"){
      c.wheelGesture(phase,time);
      continue;
    }
    if(action==="strike"||action==="heavy"){
      if(phase==="cancel"){interruptDirect();continue}
      if(phase==="down"){
        if(preparing!==null||heldDraw||recovering(hero,now)&&!bow)continue;
        if(heroCounterOpen(now)&&takeCounterWindow("hero",now))continue;
        preparing=time;
        c.slowUsed=false;
        if(bow)drawWhenFree(now);
      }else if(preparing!==null){
        const held=time-preparing;preparing=null;
        if(heldDraw){
          if(held<200&&session.legalAttacks("enemy",movement.separation(hero.root,enemy.root)).includes("quick_draw")){
            strikeCancel("quick shot");directAttack("light",now);
          }else{
            if(hybrid)trackBow(c);
            strikeRelease("mouse");
          }
        }else if(bow&&held>=200){
          // Held, but the body was never free to draw: nothing is on the
          // string, so nothing is loosed. (It nocked and shot in one go,
          // out of a hold that had shown no draw and no marker.)
          combatLog.add(now,"input","hero",`lets go after ${Math.round(held)} ms with no arrow drawn (the body was not free)`);
          notice("NOT DRAWN",true);
        }else{
          const kind=action==="heavy"?"heavy":branch(held);
          directAttack(kind!=="light"||bow?kind:now<airUntil&&airUntil-now<300?"descending":
            now<evadeUntil?"evade":sprint&&movement.speedOf(hero.root,now)>3?"running":"light",now);
        }
      }
      continue;
    }
    if(phase!=="down")continue;
    if(action==="lock")c.mode=c.mode==="lock"?(hybrid?"assist":"free"):"lock";
    if(action==="camera"&&hybrid){c.orbit=0;c.mode="assist"}
    if(action==="camera"&&!hybrid)c.mode=c.mode==="free"?"assist":c.mode==="assist"?"lock":"free";
    if(action==="cancel"){interruptDirect();c.wheel(false)}
    if(action==="bow"||action==="sword"){
      interruptDirect();c.wheel(false);
      if(now>=defenceLockUntil||handsOf("hero"))changeWeapon(action);
    }
    if(action==="hands"){interruptDirect();c.wheel(false);handsAction(now)}
    if(action==="pickup"){interruptDirect();c.wheel(false);pickUpAction(now)}
    if(action==="swap"){
      interruptDirect();c.wheel(false);
      if(now>=defenceLockUntil||handsOf("hero"))changeWeapon(otherWeapon());
    }
    if(action==="kick"||action==="technique"||action==="special"){
      interruptDirect();c.wheel(false);directAttack(action,now);
    }
    if(action==="guard"&&!bow){interruptDirect()}
    if(action==="guard"&&presentation==="windup"&&!heldDraw&&now>=defenceLockUntil&&
       session.legalReactions().some(o=>o.technique!=="dodge")){
      interruptDirect();attemptDefense("parry",now);
    }
    if(action==="jump"||action==="dodge"){
      // The way the stick points is the way it goes.
      const way=desired.clone();
      interruptDirect();desired.copy(way);
      evadeWish={jump:action==="jump",until:now+EVADE_BUFFER_MS};
    }
  }
  evadeFrame(now);
  if(weaponWish){if(now>weaponWish.until)weaponWish=null;else changeWeapon(weaponWish.to)}
  // Still held as the body comes free (after a blow, a dodge, a shot): it draws now.
  if(bow&&preparing!==null&&!heldDraw&&(c.held("strike")||c.held("heavy")))drawWhenFree(now);

  if(follow){
    // (Pressed while the hands were at work: struck with what they come up with.)
    if(now>follow.until||follow.weapon!=="fists"&&follow.weapon!==session.state.actors.hero!.equippedId||recovering(hero,now))follow=null;
    else if(!handsOf("hero")?.busy&&now>=defenceLockUntil&&isPlayerDecision()&&["ready","moving"].includes(fighters.hero.state)){
      const kind=follow.kind;follow=null;directAttack(kind,now);
    }
  }
  const pending=session.state.pending;
  if(guard&&!bow&&presentation==="windup"&&pending?.defenderId==="hero"&&!session.activeDefense){
    const option=session.legalReactions().find(o=>o.technique==="weapon_deflect");
    const key=pending.startedTick+"/"+pending.hitIndex;
    if(option&&key!==guardKey&&now>=defenseOpeningTick(pending,option)){
      guardKey=key;attemptDefense("parry",now);
    }
  }
  // Past a dodge's or jump's recovery the stick takes over from the rest of
  // its clip (blended from the pose shown).
  if(fighters.hero.state==="defending"&&now>=defenceLockUntil&&desired.lengthSq()>.01&&!movement.activity(hero.root)&&
     !session.activeDefense&&!rollPending("hero")&&!skinned(hero)?.kneeling){
    fsm(hero).settle(now,false);hero.play("idle");
  }
  if(!movement.activity(hero.root)&&!recovering(hero,now)&&!skinned(hero)?.kneeling&&
     ["ready","moving"].includes(fighters.hero.state)&&now>=defenceLockUntil&&!session.strike("hero")){
    if(preparing!==null){
      const share=THREE.MathUtils.smoothstep(now-preparing,0,360);
      desired.multiplyScalar(hybrid?1-share*(bow?.32:.42):.5);
    }
    if((desired.lengthSq()>.001||movement.speedOf(hero.root,now)>.2)&&fighters.hero.state==="ready")
      fighterEvent(hero,"move",now);
    // A sprint runs the way it goes (steerFacing), not sideways at the target.
    sprinting=sprint&&desired.length()>3.3&&!heldDraw&&preparing===null;
    movement.drive(hero.root,desired,now,hybrid);
  }else if(hybrid){
    sprinting=false;
    movement.clearDrive(hero.root);
  }
  const cue=now<airUntil?"Airborne":heldDraw?"Draw":preparing!==null?(bow?"Wait":branch(now-preparing)):
    guard?bow?"Aim":"Guard":follow?"Follow-up":spent?"Out of breath":sprint?"Sprint":"";
  weaponButtons(c);
  c.label([bow?"Bow":session.state.actors.hero!.equippedId!=="fists"?"Sword":handsOf("hero")?.busy?"Drawing":"Bare hands",hybrid?(c.mode==="lock"?"Locked":""):c.mode,cue].filter(Boolean).join(" · "));
}
const focusPoint=new THREE.Vector3(),viewDir=new THREE.Vector3();
function directView(c:DirectControls){
  const aim=bowEquipped("hero")&&(c.held("guard")||markerShown());
  const yaw=c.yaw;
  const distance=aim?2.2:camera.aspect<1?5.4:3.6;
  focusPoint.copy(hero.root.position);
  focusPoint.y+=1.45;
  const shoulder=aim?.44:Math.min(.55,camera.aspect*.6);
  focusPoint.x-=Math.cos(yaw)*shoulder;
  focusPoint.z+=Math.sin(yaw)*shoulder;
  viewDir.set(Math.sin(yaw)*Math.cos(c.pitch),-Math.sin(c.pitch),Math.cos(yaw)*Math.cos(c.pitch));
  // Sweep from shoulder to camera so what is between shortens the boom.
  clearView(focusPoint,camera.position.copy(focusPoint).addScaledVector(viewDir,-distance),viewScene);
  camera.lookAt(focusPoint.add(viewDir));
  camera.fov=aim?46:60;
  camera.updateProjectionMatrix();camera.updateMatrixWorld();
  aimCursor.recenter();
  aimMarker.hidden=!aim;
}

function keyDown(event: KeyboardEvent): void {
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
  if(binding.active&&bindKeys[event.code]&&!controls?.paused){
    event.preventDefault();event.stopImmediatePropagation();
    binding.choose(bindKeys[event.code]!);return;
  }
  if (event.code === "KeyL" && event.shiftKey) { event.preventDefault(); downloadCombatLog(); return; }
  if(manual)return;
  if(binding.active&&event.code!=="KeyR")return;
  if (event.code === "KeyP") attemptDefense("parry");
  if (event.code === "KeyD") attemptDefense("dodge");
  if (event.code === "KeyE") chooseHeroStance(0);
  if (event.code === "KeyF") chooseHeroStance(1);
  if (event.code === "Digit1") changeWeapon("bow");
  if (event.code === "Digit2") changeWeapon("sword");
  if (event.code === "KeyR") reset();
  if (event.code === "KeyQ") commandDeck.cycle(1);
}
// C6.6 strike gesture: the strike button is held and let go like the view
// (a keyboard's Enter on it is a press and let-go at once).
attackButton.addEventListener("pointerdown", event => {
  if (event.button !== 0) return;
  // The release counts wherever the finger or pointer ends up.
  attackButton.setPointerCapture(event.pointerId);
  strikePress(event.pointerType === "mouse" ? "mouse" : "touch");
});
attackButton.addEventListener("pointerup", event => strikeRelease(event.pointerType === "mouse" ? "mouse" : "touch"));
attackButton.addEventListener("pointercancel", () => strikeCancel());
attackButton.addEventListener("click", event => { if (event.detail === 0) { strikePress("keyboard"); strikeRelease("keyboard"); } });
parryButton.addEventListener("click", () => attemptDefense("parry"));
dodgeButton.addEventListener("click", () => attemptDefense("dodge"));
stanceButton.addEventListener("click", () => chooseHeroStance(0));
altStanceButton.addEventListener("click", () => chooseHeroStance(1));
restartButton.addEventListener("click", reset);
/** Downloads the combat event log as text (owner: to share for diagnosis). */
function combatReport():string { return combatLog.text() + pacing.text() + perfHistory.text() + poseProbe.report()+ "\n# Opponent contact "+JSON.stringify(opponentContact.stats)+"\n# Wall contact "+JSON.stringify(wallContacts)+"\n# Binds "+JSON.stringify(binding.report())+"\n"; }
function downloadCombatLog(): void {
  combatLog.describe([
    `saved ${new Date().toISOString()}`,
    `build ${buildIdentity.buildId} commit ${buildIdentity.commitSha}`,
    `page ${location.pathname}${location.search}`,
    `opponent seed ${opponentSeed} ${opponentTitle()}; hero ${session.state.actors.hero?.loadoutIds?.join(", ") ?? ""}`,
    `viewport ${innerWidth}x${innerHeight} @${devicePixelRatio}; quality ${quality}; ${navigator.userAgent}`,
  ]);
  const blob = new Blob([combatReport()+(decisionJournal?`# decision journal ${journalText(decisionJournal)}\n`:"")], {type: "text/plain"});
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `trilok-combat-log-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
query<HTMLButtonElement>("#combat-log").addEventListener("click", downloadCombatLog);
// The same text for automated reviews (e2e evidence).
(globalThis as {trilokCombatLog?: () => string}).trilokCombatLog = combatReport;
(globalThis as {trilokDecisionJournal?: () => string}).trilokDecisionJournal = () =>
  decisionJournal ? journalText(decisionJournal) : "";
// C6.6 Phase 5 (review only): each clip's strike lines, posed on each body.
let reviewCamera:{who:"hero"|"enemy";ahead:number;side:number;up?:number;lookY?:number}|null=null;
if (labReview()) (globalThis as {trilokReviewCamera?: (v: typeof reviewCamera) => void}).trilokReviewCamera = v => { reviewCamera = v; };
if (labReview()) (globalThis as {trilokStrikeTips?: (o: number[]) => unknown}).trilokStrikeTips = (o: number[]) =>
  Object.fromEntries(Object.keys(LAB_CLIPS).filter(id => LAB_CLIPS[id]!.strikes.length).map(id => [id,
    [hero, enemy].map(a => skinned(a)?.strikeTipsOf(id, o) ?? null)]));
if (labReview()) (globalThis as {trilokStrikeLines?: () => unknown}).trilokStrikeLines = () =>
  Object.fromEntries(Object.keys(LAB_CLIPS).filter(id => LAB_CLIPS[id]!.strikes.length).map(id => [id,
    [hero, enemy].map(a => skinned(a)?.strikeLinesOf(id)?.map(l => l.kind+"("+l.tip.join(",")+" m "+l.motion.join(",")+")").join(" ") ?? null)]));
if (labReview()) (globalThis as {trilokSpineTwist?: (chain?: boolean, stance?: boolean) => unknown}).trilokSpineTwist = (chain?: boolean, stance?: boolean) => {
  if (chain !== undefined) POSE_LAYER_CONFIG.hipTurnChain = chain;
  if (stance !== undefined) POSE_LAYER_CONFIG.aimStanceLegs = stance;
  return [hero, enemy].map(a => skinned(a)?.spineTwist() ?? null);
};
if (labReview()) (globalThis as {trilokHitDirection?: (on: boolean) => void}).trilokHitDirection = on => { HIT_DIRECTION_CONFIG.enabled = on; };
if (labReview()) (globalThis as {trilokReactionLean?: (ids: string[]) => unknown}).trilokReactionLean = (ids: string[]) =>
  Object.fromEntries(ids.map(id => [id, [hero, enemy].map(a => skinned(a)?.reactionLeanOf(id) ?? null)]));
if (labReview()) (globalThis as {trilokStrafe?: (who: "hero" | "enemy", side: number, meters: number, ms: number) => void}).trilokStrafe =
  (who, side, meters, ms) => {
    const a = who === "hero" ? hero : enemy, b = who === "hero" ? enemy : hero;
    const fwd = b.root.position.clone().sub(a.root.position).setY(0).normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    movement.stepTo(a.root, a.root.position.clone().addScaledVector(right, side * meters), labNow(), ms);
  };
// Review (6d stage D checks): a fighter's health set directly, so a duel
// reaches a death in a few blows.
if (labReview()) (globalThis as {trilokSetHp?: (who: "hero" | "enemy", hp: number) => void}).trilokSetHp = (who, hp) => {
  const actor = session.state.actors[who];
  if (actor) session.state = {...session.state, actors: {...session.state.actors, [who]: {...actor, hp: Math.max(1, Math.min(actor.maxHp, hp))}}};
};
// Lab: why the next intent may or may not be chosen during recovery.
audioButton.addEventListener("click", () => {
  const enabled = sound.toggle();
  audioButton.textContent = enabled ? "♪" : "♫";
  audioButton.setAttribute("aria-pressed", String(enabled));
});
qualityButton.addEventListener("click", () => {
  quality = quality === "high" ? "low" : "high";
  qualityButton.textContent = "⚙ " + (quality === "high" ? "HIGH" : "MOBILE");
  arena.dispose();
  arena = createArena(119, quality, LAB_GROUND_OPTIONS);
  scene.add(arena.root);
  resetQuality();
  resize();
});
window.addEventListener("keydown", keyDown);
function resize(): void {
  const width = Math.max(1, viewport.clientWidth);
  const height = Math.max(1, viewport.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  // (Sized after this frame was drawn: the new canvas is empty.)
  if (presentation !== "intro") renderer.render(scene, camera);
}
const observer = new ResizeObserver(resize);
observer.observe(viewport);
resize();
updateHud();

/** The longest step bodies, effects and the camera integrate in one frame
 * (s): past it a frame is a hitch (a tab switch, a stall) and is clamped. */
const FRAME_DELTA_CAP_SECONDS = .25;
// Preserve the independent cue cursor and physical samples of each live strike.
// Only the focused strike drives the HUD. Both advance on the same clock.
function strikeContext(id: string) {
  return {id, choreography, presentation, phaseAt, shotSnapshot, pendingSpatialImpact, followthroughAim, incomingProjectileId, interceptorProjectileId, pendingInterceptRelease, impactWorldPoint, currentStrikeKey, sweep, sweepContactGap, trackNote, lastStrikePlan, strikeAim, arrowTargetAtShot, shotReleaseMs, contactKey};
}
type StrikeContext = ReturnType<typeof strikeContext>;
let background: StrikeContext | null = null;
function restoreStrike(context: StrikeContext): void {
  ({choreography, presentation, phaseAt, shotSnapshot, pendingSpatialImpact, followthroughAim, incomingProjectileId, interceptorProjectileId, pendingInterceptRelease, impactWorldPoint, currentStrikeKey, sweep, sweepContactGap, trackNote, lastStrikePlan, strikeAim, arrowTargetAtShot, shotReleaseMs, contactKey} = context);
  session.focus(context.id);
}
function parkStrike(): void {
  const p = session.state.pending;
  if (!p) return;
  background = strikeContext(p.attackerId);
  choreography = new SequencePlayer<CombatCue>();
  sweep = freshSweep();
  trackNote = freshTrackNote();
  currentStrikeKey = contactKey = "";
  sweepContactGap = strikeAim = pendingSpatialImpact = lastStrikePlan = null;
}
function swapStrikes(): void {
  const other = background;
  const p = session.state.pending;
  if (!other || !p) return;
  background = strikeContext(p.attackerId);
  restoreStrike(other);
}
function bothStrikes(sample: (now: number) => void, now: number): void {
  sample(now);
  if (!background) return;
  swapStrikes();
  sample(now);
  swapStrikes();
}
function reconcileStrikes(): void {
  if (!background) return;
  if (session.state.pending?.attackerId === background.id) {
    restoreStrike(background);
    background = null;
    updateHud();
  } else if (!session.strike(background.id)) {
    background.choreography.cancel();
    background = null;
    updateHud();
  }
}
function advanceBackground(now: number): void {
  if (!background) return;
  const other = session.strike(background.id);
  const p = session.state.pending;
  if (!p || !other) { reconcileStrikes(); return; }
  // Stable ordering, including when initiation order is reversed.
  if (other.impactTick < p.impactTick || (p.impactTick === other.impactTick && other.attackerId < p.attackerId))
    swapStrikes();
  const first = session.state.pending!;
  const sample = choreography.advance(now);
  if (sample) for (const cue of sample.cues) {
    if (session.state.pending?.attackerId !== first.attackerId) break;
    onCue(cue.type, now - sample.elapsedMs + cue.atMs, now);
  }
  if (session.state.pending?.attackerId === first.attackerId) {
    if (first.attackerId === "hero") landPlayerHit(now);
    else finishEnemyImpact(now);
  }
  if (session.state.threats?.length) swapStrikes();
  else reconcileStrikes();
}

let previous = labNow();
function simulate(now: number, render: boolean): void {
  const elapsedSeconds = Math.min(1, Math.max(0, (now - previous) / 1000));
  // Rendering/clip integration is capped to prevent large visual jumps;
  // travel speed is derived from the ACTUAL elapsed interval instead.
  // (Capped at a real hitch only: at 0.05 s a slow device's bodies played
  // slower than the world on every frame over 50 ms and then caught up in
  // bursts, uneven motion; a 3 fps CI frame never showed the bow's release.)
  const delta = Math.min(FRAME_DELTA_CAP_SECONDS, elapsedSeconds);
  previous = now;
  markCost("combat");
  // Phase C: Energy recovers over time, slower when tired, not at all while
  // reeling (the same rule for both fighters).
  session.advance(now, id => {
    const actor = id === "hero" ? hero : enemy;
    return {staminaShare: stamina.share(id as "hero" | "enemy"),
      balanced: !recovering(actor, now) && (!skinnedActors || !reeling(fsm(actor).state))};
  });
  const expiredArrows = projectiles.expireTurn(session.state.turn);
  if (expiredArrows > 0) updateHud();
  if (presentation === "intro" && now - phaseAt >= INTRO_MS && warmup.ready && charactersReady(now)) {
    loading.classList.add("hidden");
    resetMeter();
    // C6.6 loading: how long the fighters took to be ready (ms).
    battleOpenedAfterMs = now - charactersWaitSince;
    drawWeapons(now);
    resumeCombat(now);
  }
  // C6.6: the opponent acts only once out of a hit's stagger.
  // The fighter's state too: its hit clip can outlast the hold, and a
  // decision taken then had its closing run refused and the attack then
  // glided 5 m at 12 m/s (owner's log, 11 Dec).
  if (presentation === "enemy_pause" && now >= enemyPauseUntil && !plans.enemy &&
      !recovering(enemy, now) && (!skinnedActors || !reeling(fsm(enemy).state) ||
        now - fsm(enemy).states.since > STAGGER_LIMIT_MS * (fsm(enemy).state === "floored" ? 4 : 1))) {
    if (skinnedActors && reeling(fsm(enemy).state))
      combatLog.add(now, "error", "enemy", `still ${fsm(enemy).state} after ${STAGGER_LIMIT_MS} ms: its turn goes on`);
    resumeCombat(now);
  }
  // Not while the opponent's escape or closing run is under way: the
  // decision is already made (re-deciding every frame restarted the run and
  // the action never came: a stall after the phase II transition).
  if (presentation === "boss_transition" && !plans.enemy && !recovering(enemy, now) && now - phaseAt >=
      (reduceMotion?600:1750)) {
    resumeCombat(now);
  }
  markCost("movement");
  flooredFrame(now);
  staggerFrame(now);
  if(presentation==="intro")sheathed();
  else{weaponsFrame(now);strikeOnceArmed();}
  if(controls)directFrame(controls,now,elapsedSeconds);
  movement.update(now);
  if(heldDraw?.releasedAt!=null)tryLooseDraw(now);
  // The player's controls follow the hero's stagger (enabled once over).
  const heroRecovering = recovering(hero, now);
  if (heroRecovering !== heroWasRecovering) { heroWasRecovering = heroRecovering; updateHud(); }
  // Phase 3b: the deck opens for a queued intent once the last blow has
  // resolved (its recovery can start before that).
  const queueOpen = String(recoveryChoiceOpen(now)) + "/" + String(!!queueableIntent(now));
  if (queueOpen !== heroQueueWasOpen) { heroQueueWasOpen = queueOpen; updateHud(); }
  // 6c: the counter button follows a rolled hero's opening (rising, open,
  // closed); a tap kept while rising is taken as it opens.
  const counterNow = heroCounterOpen(now) ? "open" : heroCounterRising(now) ? "rising" : "";
  if (counterNow !== heroCounterWas) { heroCounterWas = counterNow; updateHud(); }
  if (rollCounterQueued && counterNow !== "rising") {
    rollCounterQueued = false;
    if (counterNow === "open") startPlayerAttack(now);
  }
  for (const id of ["hero", "enemy"] as const) {
    const action = plans[id];
    if (!action || now < action.at) continue;
    // (A move scheduled before a hit waits out the stagger: in the turn
    // flow either fighter's; Phase C: its own fighter's only, so a blow
    // can be taken at a reeling opponent.)
    if (session.continuous ? recovering(id === "hero" ? hero : enemy, now) : recovering(hero, now) || recovering(enemy, now)) action.at = now + 50;
    else { plans[id] = null; action.run(now); }
  }
  markCost("AI");
  advantageFrame(now);
  enemyThinkFrame(now);
  markCost("tactics");
  energyFrame(render);
  // C6.6: each strike's tell, a glint on the opponent's weapon as its
  // reaction window opens (every strike of a combination has its own).
  // C6.6 Phase 2: the defender anticipates the blow (one rule for both
  // fighters): from the moment its defence window opens until the attack
  // is over, its weight shifts back off the threat and its guard lifts.
  if (skinnedActors) {
    const pending = session.state.pending;
    let bracing: "hero" | "enemy" | null = null;
    if (pending && (presentation === "windup" || presentation === "attack" || presentation === "projectile")) {
      const options = session.legalReactions();
      const opens = options.length ? Math.min(...options.map(o => defenseOpeningTick(pending, o))) :
        (pending.impactTick ?? now) - BRACE_FALLBACK_LEAD_MS;
      const melee = session.catalog.attacks[pending.moveId]?.delivery === "melee_contact";
      const from = GUARD_WHOLE_MELEE_THREAT && melee ? Math.min(opens, pending.startedTick) : opens;
      if (now >= from && !session.strike(pending.defenderId)) bracing = pending.defenderId === "hero" ? "hero" : "enemy";
    }
    // Its stance: braced, its guard stays up through the opponent's turn.
    const guardUp = (id: "hero" | "enemy") => guardIntent(id) && !holdsExchange(id) && (fighters[id].state === "ready" || (manual&&id==="hero"&&fighters[id].state==="moving"));
    const preparingMelee=manual&&preparing!==null&&!bowEquipped("hero")&&!session.strike("hero")&&
      ["ready","moving"].includes(fighters.hero.state);
    // A shield bearer keeps its shield up against a bow it has seen drawn.
    const facesBow=!!skinned(enemy)?.carriedShield()&&(heroAimSince!==null&&now>=heroAimSince+enemyBrain.profile.perceptionDelayTicks||
      pendingRanged()&&session.state.pending!.defenderId==="enemy");
    skinned(hero)?.brace((!manual&&bracing==="hero")||guardUp("hero")||preparingMelee,enemy.root.position);
    skinned(enemy)?.brace(bracing === "enemy" || facesBow || guardUp("enemy"), hero.root.position, facesBow);
  }
  if (skinnedActors && presentation === "windup") {
    const pending = session.state.pending;
    const option = pending?.defenderId === "hero" ? session.legalReactions()[0] : undefined;
    if (pending && option) {
      const key = pending.startedTick + ":" + pending.hits[pending.hitIndex]!.id;
      currentStrikeKey = key;
      if (key !== lastTellKey && now >= defenseOpeningTick(pending, option)) {
        lastTellKey = key;
        const attacker = pending.attackerId === "hero" ? hero : enemy;
        const segment = skinned(attacker)?.weaponSegment();
        if(segment)effects.glint(pending.attackerId==="hero"?"hero":"enemy",segment.tip,now);
        sound.play("draw");
      }
    }
  }
  if (skinnedActors && labReview()) bothStrikes(sampleStrikeReads, now);
  if (skinnedActors) bowFrame(now);
  if(!binding.active)counterFrame(now);
  enemyBeatFrame(now);
  stuckFrame(now);
  reflexFrame(now);
  // R2: between actions the fighters keep their spacing and circle.
  // Settle each fighter back to ready once its own action is over.
  if (skinnedActors) { fighters.hero.tick(now); fighters.enemy.tick(now); }
  if (skinnedActors) {
    // Phase 4: the blow's tail (resolved, only the camera's recovery left)
    // is between actions too: a fighter whose clip is done is ready and
    // moves (it stood ~0.7 s after every exchange).
    const between = presentation === "choice" || presentation === "enemy_pause" ||
      presentation === "boss_transition" || blowTail();
    for (const actor of [hero, enemy]) {
      // One clock: a state lasts as long as what shows it. A defence or a
      // hit reaction is over when its animation (and any movement) is, in
      // any phase (a stagger no longer outlasts its hit clip through the
      // opponent's whole sequence; a dodge no longer ends at its burst while
      // the clip still plays). Attacks and runs end between actions.
      const state = fsm(actor).state;
      const own = state === "defending" || reeling(state);
      const animating = (skinned(actor)?.actionState ?? "idle") !== "idle";
      // (An attack's clip may hold, e.g. a bow after its release: attacks
      // settle between actions as before, or a follow-up could not move.)
      // Phase 4: a melee swing's follow-through is still the attack (the
      // attacker is committed, an opening): it settles when the clip ends
      // on its own, about a second on; a bow's hold still settles between.
      // Phase 6b: a bow's release follow-through too (its clip ends on its
      // own; it held "ready" while it still showed the shot: ~1.5 breaches
      // of the state/animation invariant per arrow).
      const followingThrough = state === "attacking" && skinned(actor)?.actionState === "attack";
      fsm(actor).settle(now, ((session.continuous ? !!session.strike(actor === hero ? "hero" : "enemy") : !between) && !own) || (own && animating) || followingThrough ||
        (manual&&actor===hero&&state==="moving"&&(desired.lengthSq()>.001||movement.speedOf(hero.root,now)>.2)) ||
        (state==="moving"&&(movement.driveOf(actor.root,now)?.lengthSq()??0)>.01) ||
        !!movement.activity(actor.root) || (!!plans[actor === hero ? "hero" : "enemy"] && state === "moving"));
    }
  }
  if(manual&&afterDodgeSpacing?.id==="hero")afterDodgeSpacing=null;
  if (afterDodgeSpacing && skinnedActors) {
    const actor = afterDodgeSpacing.id === "hero" ? hero : enemy;
    const threat = actor === hero ? enemy : hero;
    const state = fighters[afterDodgeSpacing.id].state;
    const opening = session.state.counterWindow;
    if (now - afterDodgeSpacing.notBefore > 2500 || reeling(state) || state === "down" ||
        state === "attacking" || session.state.pendingCounter?.attackerId === afterDodgeSpacing.id) afterDodgeSpacing = null;
    // Phase 5: its own opening holds the step away (it would carry it out
    // of the counter's reach) until the opening is taken or closes.
    else if (afterDodgeSpacing.cause !== "roll" && opening?.actorId === afterDodgeSpacing.id &&
      now <= opening.closesTick) { /* waits */ }
    // As soon as the dodge's own burst is over (its clip blends into the
    // gait rather than playing out first).
    else if (!movement.activity(actor.root) || (afterDodgeSpacing.cause === "roll" &&
      (movement.travelShare(actor.root, now) ?? 1) >= ESCAPE_ROLL.chainAtTravel)) {
      const {id, meters, speed, grazed, cause} = afterDodgeSpacing;
      afterDodgeSpacing = null;
      // (A roll never ends the frame early: the rest of it, the movement
      // and the checks included, still runs. An early return here skipped
      // them on the roll's first frame, and the next frame moved two
      // frames' ground at once: the 7 m/s "breach" at its start.)
      const rolled = cause === "roll" && escapeRollMove(id, now);
      if (!rolled) {
      // Where it lands leaves room for the next dodge (escapePlan).
      const plan = escapePlan(actor.root.position, threat.root.position, meters);
      const stepMeters = plan.to.distanceTo(actor.root.position);
      const ms = Math.max(250, stepMeters / (speed * mobility(id).speed) * 1000);
      // The gait shows the move (not the dodge clip skated across).
      actor.play("idle");
      if (state === "ready") fighterEvent(actor, "move", now);
      backAwayTo(actor, plan.to, now, ms);
      combatLog.add(now, "move", actor === hero ? "hero" : "enemy",
        `keeps its distance after the ${cause}${grazed ? " (grazed)" : ""}: ${plan.way} ${stepMeters.toFixed(2)} m of ${meters.toFixed(2)} in ${Math.round(ms)} ms, `+
        `${plan.to.distanceTo(threat.root.position).toFixed(2)} m from the opponent`);
      }
    }
  }
  // Phase 6: a landed hit's target, once its push is over (600 ms): how
  // far it moved and how far off the blow's direction.
  while (reactionChecks.length && now - reactionChecks[0]!.at > 600) {
    const c = reactionChecks.shift()!;
    const body = c.who === "hero" ? hero : enemy;
    const moved = {x: body.root.position.x - c.from.x, z: body.root.position.z - c.from.z};
    const meters = Math.hypot(moved.x, moved.z);
    combatLog.add(now, "reaction", c.who, `check: moved ${meters.toFixed(2)} m` +
      (meters > .05 ? `, ${angleDeg(moved, c.dir).toFixed(0)} deg off the blow` : " (held its ground)"));
  }
  if (afterMissClose && skinnedActors) {
    const id = afterMissClose.id;
    const actor = id === "hero" ? hero : enemy, archer = id === "hero" ? enemy : hero;
    const state = fighters[id].state;
    if (now - afterMissClose.notBefore > 2500 || session.state.phase === "complete" ||
        reeling(state) || state === "down" || state === "attacking") afterMissClose = null;
    else if (!movement.activity(actor.root) && (state === "ready" || state === "moving")) {
      afterMissClose = null;
      const ms = pressIn(id, "closes in after the arrow missed", now, MISS_PUNISH_CONFIG.closeMeters);
      if (ms > 0) missPin = {archer: id === "hero" ? "enemy" : "hero", until: now + ms + MISS_PUNISH_CONFIG.pinSlackMs};
    }
  }
  markCost("movement");
  if(!binding.active&&!stuck){strideStepFrame(now);pressFrame(now);}
  staminaFrame(now,render);
  continuousStanceFrame(now);
  if(!binding.active&&!stuck)spacingFrame(now);
  decisionFrame();
  if(binding.active||stuck){
    movement.clearDrive(hero.root);movement.clearDrive(enemy.root);
  }else if (skinnedActors && !plans.hero && !plans.enemy && !movement.activity(hero.root) && !movement.activity(enemy.root) &&
      fighters.hero.state === "ready" && fighters.enemy.state === "ready" &&
      ((presentation === "choice" || presentation === "enemy_pause") && session.state.phase === "decision" ||
        blowTail())) {
    const band = spacingBand(spacingClass("hero"), spacingClass("enemy"));
    // Phase 4: a melee fighter stalks an archer in the opening after each
    // shot lands (the archer nocks again): after the target's action, not
    // a constant chase (that ran the aiming archer round the arena and left
    // no still moment). Not while it is being aimed at: the arrow flies to
    // where the target stood at the shot's start.
    const opening = now - lastArrowLandedAt < STALK_OPENING_MS;
    const next = spacing.step(delta, hero.root.position, enemy.root.position, band, 1,
      // The archer stands while drawing (a standing clip); the opponent
      // keeps moving around it.
      !aimMarker.hidden, {a: spacingClass("hero"), b: spacingClass("enemy")},
      opening ? STALK_CONFIG.openingMps : 0);
    // Movement rework (owner, 18 Dec): the circling and gap keeping are a
    // desired velocity the bodies walk at within their gait (drive), not a
    // placement (it snapped from standing to 0.75 m/s in a frame).
    if(!manual)driveToward(hero.root, next.a, delta, now);
    driveToward(enemy.root, next.b, delta, now);
    // (Facing: steerFacing's eased turn, not a snap each frame.)
  } else if (skinnedActors && !legacyMotion) {
    stalkFrame(now, delta);
  }
  if (presentation === "windup") {
    const buffered=defenseBuffer.take(session.state.pending,now);
    if (buffered) attemptDefense(buffered.kind,now,true);
  }
  markCost("impacts");
  releaseScheduledInterception(now);
  advanceBackground(now);
  const sequenceId = choreography.sequenceId;
  const sample = choreography.advance(now);
  if (sample) {
    const base = now - sample.elapsedMs;
    for (const cue of sample.cues) {
      if (choreography.sequenceId !== null &&
          choreography.sequenceId !== sequenceId) break;
      onCue(cue.type, base + cue.atMs, now);
    }
    if (sample.finished && choreography.sequenceId === null) {
      if (presentation === "attack") {
        // Normal attacks resolve on their authored impact cue.
        // This fallback handles an interrupted/very slow render callback.
        landPlayerHit(now);
        if (!session.state.pending) resumeUnlessRolled(now);
      } else if (presentation === "windup") {
        finishEnemyImpact(now);
      } else if (presentation === "reaction") {
        resumeUnlessRolled(now);
      } else if (presentation === "counter") {
        finishPerfectCounter(now);
        if (!session.state.pendingCounter) resumeCombat(now);
      }
    }
  }
  // A late AI reaction may outlast the final animation cue. Keep the pending
  // hit alive until the scheduled input resolves, not until a render frame.
  if (presentation === "attack" && session.state.pending?.attackerId === "hero") {
    // The enemy's arrow must launch BEFORE the clash, not when damage is due.
    applyEnemyDefense(now);
    releaseScheduledInterception(now);
    landPlayerHit(now);
  }
  if (presentation === "attack" && !choreography.running && session.state.pending === null) {
    resumeUnlessRolled(now);
  }
  // 6c: a phase held for a rolled fighter's opening ends once it is taken
  // (the phase moved on) or closes.
  if (turnHeld && (presentation !== turnHeld || !rolledOpeningHolds(now))) {
    const held = turnHeld;
    turnHeld = null;
    if (presentation === held && !choreography.running) resumeCombat(now);
  }
  if (presentation === "counter") finishPerfectCounter(now);
  if (presentation === "projectile") finishSurvivingProjectile(now);
  if (presentation === "windup") {
    releaseScheduledInterception(now);
    finishEnemyImpact(now);
  }
  if (noticeUntil && now > noticeUntil) {
    feedback.classList.remove("visible");
    noticeUntil = 0;
  }
  markCost("movement");
  const motionElapsed = Math.max(0, now - phaseAt);
  if(!binding.active){
    steerFacing("hero", now, elapsedSeconds * 1000);
    steerFacing("enemy", now, elapsedSeconds * 1000);
  }
  // Movement controller sampled the committed presentation transforms above.
  // Pose presentation never changes actor position, legal combat reach or
  // dodge/parry windows. The legacy proxy is not a C5 skinned character.
  followGround(true);
  aimBows(now);
  hero.setLocomotionIntent(movement.locomotionIntent(hero.root,elapsedSeconds));
  enemy.setLocomotionIntent(movement.locomotionIntent(enemy.root,elapsedSeconds));
  markCost("pose");

  if(binding.active){
    // Preserve the contact pose while the arm solver animates pressure.
    hero.hold?.();enemy.hold?.();
  }else{
    const heroStrike = session.strike("hero");
    const enemyStrike = session.strike("enemy");
    const heroClipTime = heroStrike ? Math.max(0, now - heroStrike.startedTick) : motionElapsed;
    const counter = session.state.pendingCounter;
    // (Pulling its weapon out, it goes by that.)
    const pullTime = stuck ? pulling(now - stuck.at).legMs : undefined;
    hero.update(delta, stuck?.by === "hero" ? pullTime :
      counter && counter.attackerId === "hero" ? motionElapsed :
      heroStrike || presentation === "attack" || presentation === "reaction" ? heroClipTime : undefined);
    enemy.update(delta, stuck?.by === "enemy" ? pullTime :
      counter && counter.attackerId === "enemy" ? motionElapsed :
      enemyStrike ? Math.max(0, now - enemyStrike.startedTick) : presentation === "windup" ? motionElapsed : undefined);
  }
  // A resolved strike can promote the parked attack during this tick.
  // Restore its context before reading either fighter's geometry.
  reconcileStrikes();
  if (render) {
    markCost("diagnostics");
    updateRenderDiagnostics(now);
    markCost("contacts");
  }
  bothStrikes(trackStrike, now);
  markCost("movement");
  movement.update(now);
  followGround();
  // One authoritative sample per live blow after movement, before draw interpolation.
  markCost("contacts");
  const sampleStrikes=()=>{
    if(binding.active)binding.pose(now);
    const counter=session.state.pendingCounter;
    if(counter&&counterSweep?.counter===counter&&presentation==="counter"&&now>=counter.impactTick-80){
      const actor=counter.attackerId==="hero"?hero:enemy;
      counterSweep.sample(now,skinned(actor)!.incomingBlade(),exposedBody(actor===hero?enemy:hero));
    }
    bothStrikes(recordSweep,now);
    if(background)clashSwings(now);
  };
  if(skinnedActors&&!legacyMotion&&skinned(hero)!.skinnedReady&&skinned(enemy)!.skinnedReady){
    opponentContact.resolve(skinned(hero)!,skinned(enemy)!,now,(axis,gap,source)=>{
      const attack=session.state.pending;
      if(attack&&gap>=.005){
        const at=attack.hits[attack.hitIndex]?.impactTick??attack.impactTick;
        combatLog.add(now,"contact",attack.attackerId,`${attack.moveId} clearance ${source}, ${Math.round(gap*1000)} mm requested at ${Math.round(now-at)} ms from impact`);
      }
      movement.separatePoses(hero.root,enemy.root,axis,gap,now);
      followGround();
    },sampleStrikes,()=>{
      // The bodies meet: neither run nor lunge presses on into the other.
      movement.endApproach(hero.root,enemy.root);
      skinned(hero)!.stopAdvance();skinned(enemy)!.stopAdvance();
    });
    // Tracking and clearance move the body after its pose. The planted
    // feet stay on the ground they stood on.
    skinned(hero)!.keepSoles();skinned(enemy)!.keepSoles();
    // Out of the walls (WallContact): a cliff's side, a stone's.
    for(const id of ["hero","enemy"] as const){
      const actor=id==="hero"?hero:enemy,body=skinned(actor)!;
      const met=clearWalls(body,arenaGround,elapsedSeconds,by=>{movement.nudge(actor.root,by,now);followGround();body.keepSoles();});
      if(met){wallContacts.bodyPeakMm=Math.max(wallContacts.bodyPeakMm,met.bodyMm);wallContacts.limbs+=met.limbs;wallContacts.props+=met.props;}
    }
    skinned(hero)!.settleContact(elapsedSeconds);skinned(enemy)!.settleContact(elapsedSeconds);
  }else sampleStrikes();
  if(skinnedActors&&!legacyMotion&&!binding.active)sampleSteps(now);
  bindFrame(now,render);
  sound.bind(binding.contest?.pressure??null,binding.slipMps);
  if(skinnedActors&&!legacyMotion)sampleSwings(now);
  markCost("movement");
  if (skinnedActors) {
    sampleInvariants(elapsedSeconds);
    updateBodyRadii();
    logAnimation(now);
  }
  // Aim and camera projection feed the next shot, including on catch-up ticks.
  markCost("cameraAim");
  updateAimAndCamera(delta);
}
function updateRenderDiagnostics(now: number): void {
  if(skinnedActors)updateActorStatus();
  contactOverlay?.body(skinned(hero)?.selfCollision,skinned(enemy)?.selfCollision);
  const propContacts=contactOverlay?.active?contactOverlay.update(labNow(),skinned(hero)!.contactProps(),skinned(enemy)!.contactProps()):undefined;
  if(skinnedActors&&labReview()){
    // Review metrics for the skinned Lab actors (C6.6 L1): what each shows.
    const view=(w:AnimatedWarrior)=>{
      const s=w as SkinnedWarrior;
      return {ready:s.skinnedReady,yaw:+w.root.rotation.y.toFixed(4),...s.presentation,load:s.loadTimings,clipFault:s.clipFault,
        action:s.actionState,recovering:s.recovering(labNow()),
        aim:s.aimErrorDeg===null?null:{errorDeg:+s.aimErrorDeg.toFixed(2),twistDeg:+s.aimTwistDeg.toFixed(2)}};
    };
    const volumes=(v:CombatHitVolumes)=>v.describe().map(d=>({...d,
      center:d.center.map(n=>Math.round(n*1000)/1000),radius:Math.round(d.radius*1000)/1000}));
    const metricsStart=performance.now();
    renderer.domElement.dataset.labActors=JSON.stringify({propContacts,bind:binding.report(),opponentContact:opponentContact.stats,perf:labPerf(),hero:view(hero),enemy:view(enemy),phase:presentation,
      movementFeel:(([h,e])=>({hero:h,enemy:e}))(movement.feelReport()),
      openedAfterMs:battleOpenedAfterMs,
      opponent:{seed:opponentSeed,label:opponent.label,build:opponent.build,body:opponent.body,
        loadout:opponent.loadout,equipment:session.state.actors.enemy?.loadoutIds},
      separation:movement.separation(hero.root,enemy.root),
      camera:{shot:director.framedShot,position:camera.position.toArray(),fov:camera.fov,
        heroAt:hero.root.position.toArray(),enemyAt:enemy.root.position.toArray(),
        sightline:director.clearance,sightlineBefore:director.clearanceBefore},
      volumes:{hero:volumes(heroHitVolumes),enemy:volumes(enemyHitVolumes)},
      feel:feelCached(now),
      clock:now,reaction:heroReactionWindow(now),
      // C6.6 strike gesture: the beat the hero's hold is timing (its swing's,
      // or its drawn shot's: full draw, the aim settled), on this clock.
      strike:{held:strike.held,now:labNow(),beat:heldDraw?heldDraw.fullAt+SHOT_TIMING.settleMs:
        (()=>{const p=heroBeatOpen();return p?p.startedTick+p.offense!.policy.targetOffsetTicks:null;})()},
      fighters:{hero:fighters.hero.state,enemy:fighters.enemy.state},
      stamina:{hero:{share:stamina.share("hero"),fatigue:stamina.fatigue("hero")},enemy:{share:stamina.share("enemy"),fatigue:stamina.fatigue("enemy")}},
      invariants:invariants.report(),
      guard:runtimeGuard.recent(),
      lastHit:lastHitWeight,arrowPool:projectiles.poolState,tracked:trackedStrikes,strikes:sweepStats,intents:intentStats,log:{events:combatLog.size,counts:combatLog.counts()},
      spacing:{...spacing.state,line:Math.atan2(enemy.root.position.x-hero.root.position.x,
        enemy.root.position.z-hero.root.position.z),scheduled:!!(plans.hero||plans.enemy)}});
    metricsCost={ms:performance.now()-metricsStart,chars:renderer.domElement.dataset.labActors.length};
  }
  if(c63GameplayReview)renderer.domElement.dataset.c63Gameplay=JSON.stringify({
    hero:hero.locomotionSource,enemy:enemy.locomotionSource,
    // The animation path never sets either authoritative actor transform.
  });
}
function updateAimAndCamera(delta: number): void {
  // Owner (13 Dec): a melee hero idling or strafing in its own turn is
  // framed side-on (STANCE_SHOT); anything else keeps its shot.
  director.setIdleStance(skinnedActors && !legacyMotion && presentation === "choice" &&
    spacingClass("hero") === "melee" && !session.state.pending && !reviewCamera &&
    (fighters.hero.state === "ready" || fighters.hero.state === "moving"));
  if(controls && !hybrid && presentation!=="intro" && session.state.phase!=="complete"){directView(controls);return}
  if(hybrid&&controls){
    director.orbit=controls.orbit;
  }
  // (The view holds while the arrow is on the string: a cut would move the mark.)
  director.drawing=markerShown();
  director.update(delta);
  if(hybrid&&controls){
    if(markerShown())trackBow(controls);
    return;
  }
  browserAim?.update(delta);
  // C6.6 strike gesture: slight aim assist while a shot is drawn (by device:
  // none for a mouse), toward the opponent's visible regions.
  if (heldDraw && aimedMoveChosen) {
    const targets = enemyHitVolumes.visibleRegionIds.map(id => {
      const p = enemyHitVolumes.worldCenter(id, new THREE.Vector3()).project(camera);
      return {x: p.x, y: p.y};
    });
    const assisted = assistAim(aimCursor.value, targets, delta);
    if (assisted !== aimCursor.value) aimCursor.absolute(assisted.x, assisted.y, assisted.device);
  }
}

/** The bow is on the marker within this (deg). */
const AIM_SETTLED_DEG = 2;
const markerScreen = new THREE.Vector3();
let markWasBlocked = false;
/** The ground or a stone stands between the drawn arrow and its mark. */
function markBlocked(): boolean {
  const from = skinned(hero)?.drawnArrow?.nock;
  if (!from) return false;
  const v = (heroLoosing() ? shotAim?.point.clone() ?? markerPoint() : markerPoint()).sub(from);
  return firstGroundContact({kind: "ballistic", startTick: 0, origin: from, velocity: v, acceleration: {x: 0, y: 0, z: 0}}, 0, 1000, arenaGround) !== null;
}
function present(now: number): void {
  air.update(now);
  effects.update(now);
  bleedFrame(now);
  footDust.update(now);
  projectiles.update(now);
  aimMarker.hidden = !(markerShown() || controls && !hybrid && bowEquipped("hero") && controls.held("guard"));
  if (!aimMarker.hidden) {
    // Loosing, it is where the shot is aimed now: its lead and stray show.
    const loosed = heroLoosing() ? shotAim?.point : undefined;
    const point = loosed ? markerScreen.copy(loosed).project(camera) : aimCursor.value;
    aimMarker.classList.toggle("aim-settling", (skinned(hero)?.aimErrorDeg ?? Infinity) > AIM_SETTLED_DEG);
    aimMarker.style.opacity = "1";
    aimMarker.style.left = ((point.x * .5 + .5) * viewport.clientWidth) + "px";
    aimMarker.style.top = ((1 - (point.y * .5 + .5)) * viewport.clientHeight) + "px";
    const blocked = markBlocked();
    const region = blocked ? null : enemyHitVolumes.pickCamera(camera, aimCursor.value.x, aimCursor.value.y);
    if (region !== hoveredRegion || blocked !== markWasBlocked) {
      hoveredRegion = region;
      markWasBlocked = blocked;
      aimMarkerLabel.textContent = region
        ? region.replaceAll("_", " ").toUpperCase() : blocked ? "BLOCKED" : "MISS";
      const armor = region !== null && (
        session.state.actors.enemy!.equippedArmorIds?.some(id =>
          session.catalog.armor?.[id]?.coverage.some(cover =>
            cover.regionId === region && cover.protection > 0)) ?? false);
      const weakness = region !== null &&
        session.catalog.anatomies?.humanoid?.regions[region]?.criticalEligible;
      aimArmorHint.textContent = armor ? "ARMORED · CRITICAL BLOCKED" :
        weakness ? "WEAK POINT · PRECISION SHOT" :
        region ? "TARGET: " + region.replaceAll("_", " ").toUpperCase() :
        "NO TARGET · SHOT WILL MISS";
      aimMarker.classList.toggle("aim-on-target", region !== null);
    }
  } else {
    hoveredRegion = null;
  }
  visualFeedback.update(now, camera);
  // Review only: a fixed camera beside one fighter (body checks).
  if (reviewCamera) {
    const who = reviewCamera.who === "hero" ? hero : enemy;
    const fwd = new THREE.Vector3(Math.sin(who.root.rotation.y), 0, Math.cos(who.root.rotation.y));
    const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
    const at = who.root.position.clone().setY(who.root.position.y + (reviewCamera.lookY ?? 1.0));
    camera.position.copy(at).addScaledVector(fwd, reviewCamera.ahead).addScaledVector(side, reviewCamera.side).setY(at.y + (reviewCamera.up ?? .3));
    camera.lookAt(at);
  }
}

/** A change of resolution or shadows empties the canvas: it waits for the
 * next frame and is drawn over at once (owner, 25 Dec: applied after a frame
 * was drawn, it wiped that frame and the screen was black until the next). */
let pendingDetail: "shadow" | "pixels" | null = null;
function drawFrame(realNow:number, steps:number, started:number, now:number, cinematic:boolean): void {
  const detailed = perfHistory.recording;
  const simulated = performance.now();
  markCost("visuals");
  const blend=drawPose.active;
  const alpha=Math.max(0,Math.min(1,(now-previous)/SIM_STEP_MS));
  let prepared=0;
  try {
    if(binding.tracking)contactPose.clear();
    else contactPose.apply(now);
    if(blend){
      markCost("interpolate");
      drawPose.apply(alpha);
    }
    markCost("visuals");
    present(blend?previous-(1-alpha)*SIM_STEP_MS:previous);
    followShadow();
    if (detailed) performancePanel.begin(realNow,combatLog.frameId);
    prepared = detailed ? performance.now() : 0;
    if (pendingDetail === "shadow") applyQuality();
    else if (pendingDetail) applyResolution();
    pendingDetail = null;
    renderer.renderBufferDirect=detailed ? profileDirect : direct;
    markCost("sceneMatrices");
    renderer.render(scene,camera);
  } catch(error) {
    perfHistory.fault(combatLog.frameId);
    throw error;
  } finally {
    if (detailed) performancePanel.end();
    if(blend){
      markCost("restore");
      drawPose.restore();
    }
    contactPose.restore();
    perfHistory.mark(null);
  }
  if (document.hidden) return;
  const target = DISPLAY_BUDGET[quality].target;
  const sample = meter.draw(realNow, steps, target, detailed, simulated - started,
    prepared - simulated, detailed ? performance.now() - prepared : 0);
  pacing.add(combatLog.frameId,presentation,meter.intervalMs,started,simulated,performance.now(),realNow);
  runtimeGuard.drawn(meter.intervalMs);
  if (detailed) {
    const canvas = renderer.domElement, info = renderer.info.render;
    const graphics = quality+" target="+target+" "+canvas.width+"x"+canvas.height+
      " shadow="+sun.shadow.mapSize.x+" shadowSync=draw adaptive="+adaptiveToggle.checked+
      " wakeBytes="+air.textureBytes+" copied="+Number(air.copied(info.frame))+
      " fragments="+effects.particles.active+" dust="+footDust.particles.active+
      " evicted="+(effects.particles.evicted+footDust.particles.evicted)+
      " dropped="+(effects.particles.dropped+footDust.particles.dropped);
    perfHistory.finish(combatLog.frameId,meter.intervalMs,steps,presentation,graphics,
      info.calls,info.triangles,performancePanel.gpuSupported,sample);
  }
  if (sample) {
    fpsDisplay.textContent = Math.round(sample.fps) + " FPS";
    if (detailed) performancePanel.show(sample, quality === "high" ? "High" : "Mobile",
      target, sun.shadow.mapSize.x);
  }
  if (adaptiveToggle.checked && presentation !== "intro" && !cinematic) {
    const detail=wakeBudget.observe(meter.intervalMs,target,air.copied(renderer.info.render.frame),simulated-started);
    air.setDetail(detail&&!display.fallback);
    const change = display.observe(meter.intervalMs,target,simulated-started,performance.now()-started);
    if (change) pendingDetail = change;
  }
}
/**
 * The browser render loop must never fail silently. No arbitrary state repair:
 * pause the encounter, keep diagnostic context, and offer a clean restart.
 */
window.addEventListener("error", e => combatLog.add(labNow(), "error", "",
  `${e.message} at ${e.filename?.split("/").pop() ?? "?"}:${e.lineno}:${e.colno}`));
window.addEventListener("unhandledrejection", e => combatLog.add(labNow(), "error", "",
  "unhandled rejection: " + (e.reason instanceof Error ? e.reason.message : String(e.reason))));
{
  const original = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    combatLog.add(labNow(), "error", "", "console.error: " + args.map(a => a instanceof Error ? a.message : String(a)).join(" "));
    original(...args);
  };
  const warn = console.warn.bind(console);
  console.warn = (...args: unknown[]) => {
    combatLog.add(labNow(), "error", "", "console.warn: " + args.map(a => a instanceof Error ? a.message : String(a)).join(" "));
    warn(...args);
  };
}
function guardedFrame(realNow:number):void {
  if(controls?.paused&&!runtimeFault){sound.bind(null);reanchorLabClock();return}
  if(runtimeFault||document.hidden)return;
  if(labFixedStepMs()===null&&!drawClock.ready(realNow))return;
  const now=labFrame(realNow);
  try {
    const step=SIM_STEP_MS;
    const cinematic=labTimeScale()<1;
    // Keep review captures on exact ticks. Live draws share one interpolation
    // fraction across the camera, both fighters, equipment and their shadows.
    const interpolate=cinematic || (labFixedStepMs()===null && !reviewCamera);
    if(!interpolate && drawPose.active) drawPose.clear();
    const started = performance.now();
    let steps = 0;
    combatLog.beginDraw(Math.min(previous+step,now),realNow);
    if (performancePanel.enabled && presentation !== "intro"){
      perfHistory.begin(started);
      if(labQuery.has("pose-worker-probe"))poseProbe.begin(combatLog.frameId);
    }
    // The game clock already bounds catch-up. Never move previous past
    // unsampled motion. Every subsystem sees the exact tick being simulated.
    try {
      while (previous + step <= now + 1e-6) {
        const last=previous+step*2>now+1e-6;
        if(interpolate && last) {
          markCost("interpolate");
          drawPose.capture();
        }
        setLabTick(previous+step);
        simulate(previous+step,last);
        steps++;
      }
    } finally { setLabTick(null); }
    if(presentation==="intro"){
      // The cover is fully opaque. Keep loading, simulation and diagnostics
      // alive without submitting incomplete models or counting phantom FPS.
      if(charactersReady(now) && warmup.prepare(performance.now(),compileArena,
        error=>console.warn("Shader warm-up failed",error))){
        const at=performance.now();
        followShadow();
        renderer.renderBufferDirect=direct;
        renderer.render(scene,camera);
        warmup.drawn();
        combatLog.add(now,"frame","",`shaders warmed: wait ${warmup.elapsed(at).toFixed(1)} ms, first draw ${(performance.now()-at).toFixed(1)} ms, ${renderer.info.programs?.length??0} programs, ${renderer.info.render.calls} calls`);
      }
    }else drawFrame(realNow,steps,started,now,cinematic);
    const violation=runtimeGuard.inspect(runtimeSnapshot(now));
    if(violation)throw new Error(violation);
  }catch(error){
    perfHistory.fault(combatLog.frameId);
    runtimeFault=true;
    const message=runtimeGuard.fail(error,runtimeSnapshot(now));
    combatLog.add(now,"error","","runtime fault: "+message);
    console.error("[Trilok combat runtime]",error);
    faultDescription.textContent=message;
    runtimeFaultPanel.hidden=false;
    defenseBuffer.clear();
    choreography.cancel();
    try { renderer.render(scene,camera); } catch { /* HTML recovery still works */ }
  }
}
faultRestartButton.addEventListener("click",reset);
faultCopyButton.addEventListener("click",async()=>{
  // The combat event log's latest lines go with it (what led to the fault).
  const tail=combatLog.text().trimEnd().split("\n");
  const report=runtimeGuard.report(formatBuildReport(buildIdentity),
    runtimeSnapshot(labNow()))+"\n\n"+[...tail.filter(l=>l.startsWith("#")),...tail.filter(l=>!l.startsWith("#")).slice(-200)].join("\n")+"\n"+pacing.text()+perfHistory.text(24);
  try {
    await navigator.clipboard.writeText(report);
    faultCopyButton.textContent="REPORT COPIED";
  } catch { faultCopyButton.textContent="COPY UNAVAILABLE"; }
});
if(manual){
  controls=new DirectControls(renderer.domElement,{
    hybrid,bow:()=>bowEquipped("hero"),now:labNow,reset,interrupt:interruptDirect,active:()=>!runtimeFault&&presentation!=="intro",
    target:(x,y)=>{
      const p=enemy.root.position.clone();p.y+=1;p.project(camera);
      return p.z<1&&Math.hypot(x-innerWidth*(1+p.x)/2,y-innerHeight*(1-p.y)/2)<80;
    }
  });
  controls.yaw=targetYaw();
}else if(requestedControls==="classic"&&skinnedActors&&!legacyMotion){
  document.querySelector(".tools")?.prepend(modeSelector("classic"));
}
renderer.setAnimationLoop(guardedFrame);
window.addEventListener("pagehide", () => {
  renderer.setAnimationLoop(null);
  document.removeEventListener("visibilitychange", visibilityChanged);
  performancePanel.disposeQuery();
  observer.disconnect();
  bindUI.dispose();
  window.removeEventListener("keydown", keyDown);
  choreography.cancel();
  arena.dispose();
  footDust.dispose();blood.dispose();
  air.dispose();
  effects.dispose();
  projectiles.dispose();
  surfaceMarks.dispose();
  visualFeedback.dispose();
  sound.dispose();
  commandDeck.dispose();
  browserAim?.dispose();
  controls?.dispose();
  heroHitVolumes.dispose();
  enemyHitVolumes.dispose();
  hero.dispose();
  enemy.dispose();
  renderer.dispose();
}, { once: true });
