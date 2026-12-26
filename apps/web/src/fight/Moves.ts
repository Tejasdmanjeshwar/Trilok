import type {AnimatedWarrior, Motion} from "../actors/AnimatedWarrior";
import type {SkinnedWarrior} from "../actors/SkinnedWarrior";
import type {
  DamageBreakdown, ReactionTechnique, AttackSpec, PendingAttack, WeaponStyle, MeleeExecution, gradeReactionV2,
  BodySphere, DamageType, MeleeContest, MeleeMissReason, MoveEffectSpec, meleeIntent, CombatRead,
  ProjectileAttackGeometry, ReactionResolution, aimBallisticAt, PendingCounter
} from "@trilok/combat";
import type * as THREE from "three";
import type {SkinContact, WoundKind} from "../effects/SkinWounds";
import type {SpacingClass} from "../movement/CombatSpacing";
import type {BowRead} from "@trilok/combat-ai";
import type {HitWeight} from "../combat/HitReactions";
import type {BodyImpactResult} from "../combat/BodyImpact";
import type {BodyCondition} from "../combat/BodyCondition";
import type {AimDevice} from "@trilok/input";
import type {CameraShot} from "../camera/CombatCameraDirector";
import type {HeldItem} from "../combat/WeaponWear";
import type {DodgeThreat, ArrowGuard} from "../combat/ReactionContact";
import type {PropContact} from "../studio/PropCollisionShapes";
import type {WeaponSide} from "../combat/WeaponContest";
import type {EffortIntent, SwingEffort} from "../combat/FighterEffort";
import type {StanceId, StanceEffect} from "../combat/TurnStance";
import type {Fighter} from "../combat/Fighter";
import type {FighterEvent} from "../combat/FighterStates";
import type {ActionSpec} from "../combat/ActionTimeline";
import type {retimePresentation} from "../combat/attack-presentation";
import type {Spot} from "../movement/Route";
import type {Held, Places, CarryItem} from "../actors/WeaponCarry";
import type {DirectControls} from "../input/DirectControls";
import type {SpatialImpact, CombatHitVolumes} from "../combat/CombatHitVolumes";
import type {CombatCue} from "../combat/sequences";
import type {Flat} from "../combat/HitDirection";
import type {FallId} from "../combat/Knockdown";
import type {Presentation, ChargePlan, MeleePerformance, CombatCueLike, Id, Fight, Roll, StrikeContext} from "./Fight";

/** What the modules of a fight can ask of each other. Each names the few it needs (`…Needs`); main.ts puts them together. */
export interface Moves{
  // main.ts
  support(x:number,z:number,feet:number):number;
  skinned(actor:AnimatedWarrior):SkinnedWarrior|undefined;
  enemyStartWeapon():"sword"|"bow";
  meleeStop(actor:AnimatedWarrior,reach:number):number;
  chestHeight(actor:AnimatedWarrior,proxy:number):number;
  holdContact(now:number,weapon:string,guard:boolean,heavy:boolean):void;
  hitsStone(p:{readonly x:number;readonly z:number}):boolean;
  markWound(target:AnimatedWarrior,hit:DamageBreakdown,weapon:string,point:THREE.Vector3,travel:THREE.Vector3|null,projectileId:string|null,now:number):{skin:SkinContact;kind:WoundKind}|null;
  bossFight():boolean;
  logPending(now:number,durationMs:number):void;
  defenceFeedback(kind:"dodge"|"parry"|"intercept",grade:string,target:AnimatedWarrior,now:number):void;
  recordContact(attacker:AnimatedWarrior,defender:"hero"|"enemy",now:number):void;
  opponentTitle():string;
  notice(message:string,warning?:boolean):void;
  setPhase(next:Presentation,shot:CameraShot,now?:number):void;
  composureOf(id:"hero"|"enemy"):number;
  heldWeaponName(equippedId:string):string;
  recovering(actor:AnimatedWarrior,now?:number):boolean;
  mobility(id:"hero" | "enemy"):{ speed: number; dodgeDistance: number; recoveryTime: number; };
  applyMoveEffects(id:"hero" | "enemy",moveId:string,effects:readonly MoveEffectSpec[],now:number):void;
  fsm(actor:AnimatedWarrior):Fighter;
  fighterEvent(actor:AnimatedWarrior,event:FighterEvent,now:number,action?:ActionSpec):boolean;
  changeWeapon(id:string):void;
  energyText(value:number):string;
  restoreStrike(context:StrikeContext):void;
  parkStrike():void;
  // Falls.ts
  followGround(limps?:boolean):void;
  // Pressing.ts
  holdsExchange(id:"hero"|"enemy"):boolean;
  spacingClass(id:"hero"|"enemy"):SpacingClass;
  bladePace(id:"hero"|"enemy"):number;
  aggressionOf(id:"hero"|"enemy"):number;
  pressIn(id:"hero"|"enemy",why:string,now:number,maxMeters:number,committed?:boolean):number;
  bowRead(archer:"hero"|"enemy",now:number):BowRead;
  reactionOf(id:"hero"|"enemy"):number;
  considerPress(id:"hero"|"enemy",why:string,now:number,withinMeters:number):void;
  aimNote(archer:AnimatedWarrior):string;
  blowShove(breakdown:{readonly moveId:string},attacker:AnimatedWarrior,target:AnimatedWarrior,weight:HitWeight,momentum:number):{impact:BodyImpactResult;what:string;massKg:number;absorbMps:number;stepMps:number};
  conditionOf(id:"hero"|"enemy"):BodyCondition;
  staminaFrame(now:number,render:boolean):void;
  pressFrame(now:number):void;
  // Evasions.ts
  needsEscape(actorId:"hero"|"enemy",ranged:boolean):boolean;
  escape(actor:AnimatedWarrior,threat:AnimatedWarrior,now:number):number;
  backAwayTo(actor:AnimatedWarrior,to:THREE.Vector3,now:number,ms:number,speeds?:{readonly start:number;readonly end:number}):number;
  rayToCircle(from:THREE.Vector3,dir:THREE.Vector3,radius:number):number;
  peakMps(profile:((t:number)=>number)|undefined,meters:number,ms:number):number;
  guardTaken(id:"hero"|"enemy",moveId:string,grade:string,now:number):void;
  noteSwingHeight(attackerId:"hero"|"enemy",defenderId:"hero"|"enemy",now:number):void;
  resumeUnlessRolled(now:number):void;
  rollPending(id:string):boolean;
  rolledOpeningHolds(now:number):boolean;
  escapeRollMove(id:"hero"|"enemy",now:number):boolean;
  dodgingInStride(id:"hero"|"enemy",now:number):boolean;
  strideStepFrame(now:number):void;
  shotRegion(defender:AnimatedWarrior):string|null;
  rollIntended(id:"hero"|"enemy",grade:string):boolean;
  dodgeMove(actor:AnimatedWarrior,attacker:AnimatedWarrior,now:number,grazed?:boolean,rollIntent?:boolean):void;
  heroReactionWindow(now:number):{ now: number; locked: boolean; options: { technique: ReactionTechnique; opens: number; target: number; closes: number; perfect: number; good: number; }[]; } | null;
  // Bows.ts
  bowEquipped(id:"hero" | "enemy"):boolean;
  bowFrame(now:number):void;
  freeToDraw(id:"hero" | "enemy",now:number):boolean;
  drawPace(id:"hero" | "enemy",now:number):number;
  breakDraw(id:"hero" | "enemy",now:number,weight:string):void;
  drawsFirst(move:AttackSpec):boolean;
  drawRate(id:"hero"|"enemy",now:number):number;
  readyBow(id:"hero" | "enemy",now:number,why:string):void;
  looseBow(id:"hero" | "enemy",now:number):void;
  heroBeatOpen():PendingAttack | null;
  strikeAccepted():boolean;
  strikeOnceArmed():void;
  strikePress(device:AimDevice):void;
  strikeRelease(device:AimDevice):void;
  tryLooseDraw(now:number):boolean;
  strikeCancel(reason?:string):void;
  enemyBeatFrame(now:number):void;
  // Strikes.ts
  hitForce(breakdown:DamageBreakdown,target:AnimatedWarrior,attacker:AnimatedWarrior):{ input: { damage: number; defenderMaxHp: number; critical: boolean; moveCost: number; armour: number; moving: boolean; }; weight: HitWeight; momentum: number; };
  classifyInterruption(hit:DamageBreakdown,strike:PendingAttack,tick:number):HitWeight;
  stalkFrame(now:number,dt:number):void;
  driveToward(actor:THREE.Object3D,next:THREE.Vector3,dtSeconds:number,now:number):void;
  updateBodyRadii():void;
  labPerf():{ metricsMs: number; metricsChars: number; geometries: number; textures: number; programs: number; calls: number; objects: number; heapMb: number | null; logEvents: number; };
  trackStrike(now:number):void;
  styleOf(actor:AnimatedWarrior):WeaponStyle;
  execOf(actor:AnimatedWarrior,move:AttackSpec):MeleeExecution;
  strikeCommitTick():number;
  chosenDefense():{technique: string; grade: ReturnType<typeof gradeReactionV2>} | null;
  pendingMelee():boolean;
  takeWear(id:"hero"|"enemy",item:HeldItem,force:number,now:number,way:THREE.Vector3,at:THREE.Vector3):boolean;
  exposedBody(actor:AnimatedWarrior):BodySphere[];
  beginDodgeCheck(actor:AnimatedWarrior):void;
  dodgeCheck():DodgeThreat | undefined;
  sampleCarriedShield(now:number):ArrowGuard | null;
  defenseGeometry(now:number):{ dodgeThreat: boolean | undefined; arrowGuard: boolean | undefined; shieldStop: boolean; contact: PropContact | undefined; stuck: { object: THREE.Object3D<THREE.Object3DEventMap>; point: THREE.Vector3; velocity: THREE.Vector3; } | undefined; point: THREE.Vector3 | undefined; };
  blowKey():string;
  driveOf(id:"hero"|"enemy",tick:number,velocity?:THREE.Vector3|null,normal?:THREE.Vector3|null,local?:THREE.Vector3):number;
  weaponSide(id:"hero"|"enemy",moveId?:string,drive?:number,item?:HeldItem):WeaponSide;
  powerOf(id:"hero"|"enemy",moveId:string,region:string|null|undefined,drive:number,now:number):{ share: number; type: DamageType; };
  planEffort(id:"hero"|"enemy",intent:EffortIntent,now:number):SwingEffort;
  commitEffort(id:"hero"|"enemy",plan:SwingEffort,now:number):void;
  noteWound(hit:DamageBreakdown,now:number):void;
  swingIntent(move:AttackSpec,motion:Motion):EffortIntent;
  bindAllowed():boolean;
  swingsHeard(p:PendingAttack):boolean;
  sampleSwings(now:number):void;
  bindFrame(now:number,render:boolean):void;
  clashSwings(now:number):void;
  recordSweep(now:number):void;
  landedBlow(by:"hero"|"enemy"):{ by: "hero" | "enemy"; velocity: THREE.Vector3; drive: number; at: number; } | null;
  meleeVerdict(now:number):{actualRegionId: string | null; contact: boolean; meleeContest?:MeleeContest; missReason?: MeleeMissReason;contactShare?:number;contactType?:DamageType} | "wait" | null;
  // Spacing.ts
  steerFacing(name:"hero" | "enemy",now:number,dtMs:number):void;
  strikeHeightPitch(attacker:AnimatedWarrior,target:AnimatedWarrior):number;
  stanceOffer(id:"hero" | "enemy"):readonly [StanceId, StanceId];
  stanceOf(id:"hero" | "enemy"):StanceEffect;
  continuousStanceFrame(now:number):void;
  spacingFrame(now:number):void;
  pendingRanged():boolean;
  perfectDodgeMoment(who:"hero" | "enemy",now:number,ranged:boolean):void;
  logAnimation(now:number):void;
  // Hud.ts
  recoveryChoiceOpen(now?:number):boolean;
  queueableIntent(now?:number):{intent: NonNullable<ReturnType<typeof meleeIntent>>; leftMs: number; moveId: string} | null;
  decisionFrame():void;
  isPlayerDecision(releasing?:boolean):boolean;
  guardIntent(id:"hero"|"enemy"):boolean;
  combatRead(id:"hero" | "enemy",now:number):CombatRead;
  updateMovePicker():void;
  updateHud():void;
  // Shots.ts
  archerFrame(attacker:AnimatedWarrior,toward:THREE.Vector3):{ahead:THREE.Vector3;left:THREE.Vector3};
  withShotRelease<T extends Parameters<typeof retimePresentation>[0]>(plan:T,move:AttackSpec):T;
  shootsWhileEscaping(id:"hero"|"enemy",now:number):boolean;
  strayRandom():number;
  facingOffDeg(actor:AnimatedWarrior,at:THREE.Vector3):number;
  prepareShot(attacker:AnimatedWarrior,defender:AnimatedWarrior,move:AttackSpec,now:number,aimAt?:THREE.Vector3,letGoShare?:number):{geometry:ProjectileAttackGeometry;hitOffsets:number[];beatMs:number;shownMs:number};
  releaseScheduledInterception(now:number):void;
  // PlayerTurn.ts
  startPlayerAttack(now?:number,escaped?:boolean,openingMove?:string,letGo?:{readonly moveId: string; readonly beatTick: number; readonly inputTick: number; readonly drawnShare: number},directMove?:string):void;
  launchInterception(defenderId:"hero"|"enemy",inputTick:number):void;
  attemptDefense(kind:"dodge" | "parry",atTick?:number,fromBuffer?:boolean):void;
  // MeleeReach.ts
  resolveIntent(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec|undefined,motion:Motion,body:readonly {center:[number,number,number];radius:number}[],now:number):string|undefined;
  targetBody(target:AnimatedWarrior):{center:[number,number,number];radius:number}[];
  swingsFree(attackerId:string,startedTick:number|undefined):boolean;
  strikeSeparation():number;
  performMelee(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec,motion:Motion,now:number,free?:boolean,charge?:ChargePlan):MeleePerformance;
  performedPlan<T extends Parameters<typeof retimePresentation>[0]>(plan:T,move:AttackSpec,perf:MeleePerformance|null,now:number,who:"hero"|"enemy"):T;
  closeIn(attacker:AnimatedWarrior,target:AnimatedWarrior,reach:number,plan:{readonly motion:Motion;readonly approachDurationMs:number;
    readonly sequence:{readonly durationMs:number;readonly cues:readonly CombatCueLike[]}},now:number,move?:AttackSpec,perf?:MeleePerformance|null):void;
  recedingMps(attacker:AnimatedWarrior,target:AnimatedWarrior):number;
  closingGap(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec):{over:number;gap:number;within:number;stop:number};
  blowLandsFrom(attacker:AnimatedWarrior,moveId:string):number | null;
  standingStrike(attacker:AnimatedWarrior,moveId:string):{landsMs:number;reachM:number}|null;
  closingRun(attacker:AnimatedWarrior,target:AnimatedWarrior,moveId:string,now:number):number;
  chargeNow(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec,now:number):{plan:ChargePlan;reaches:boolean}|null;
  motionTiming(sequence:{readonly durationMs:number;readonly cues:readonly CombatCueLike[]},effort?:SwingEffort):{ feintsMs?: number[] | undefined; impactsMs: number[]; swingRate?: number | undefined; recoveryScale?: number | undefined; durationMs: number; };
  // EnemyTurn.ts
  showEnemyIntent(text:string):void;
  beginEnemyAttack(moveId:string,now:number,opening?:boolean):void;
  outrunBy(attacker:AnimatedWarrior,target:AnimatedWarrior,moveId:string,leftMs:number):string | null;
  fighterAvailable(id:"hero" | "enemy"):boolean;
  advantageFrame(now:number):void;
  enemyDropsPlan(moveId:string,now:number,why:string | null):void;
  nextStop():Spot;
  enemyThinkFrame(now:number):void;
  resumeCombat(now:number):void;
  activeIncomingId():string | null;
  // Arms.ts
  bodyOf(id:Id):SkinnedWarrior | undefined;
  handsOf(id:Id):{ readonly held: Held; readonly busy: boolean; readonly places: Places; } | undefined;
  carries(id:Id):boolean;
  freeHands(id:Id,now:number):boolean;
  weaponsFrame(now:number):void;
  sheathed():void;
  drawWeapons(now:number):void;
  switchWeapon(id:Id,to:Held,now:number,drop?:boolean):boolean;
  lyingNear(id:Id):{ meters: number; item: CarryItem; at: THREE.Vector3; } | undefined;
  walkToWeapon(id:Id,at:THREE.Vector3,now:number,most:number):THREE.Vector3|null;
  pickUpWeapon(id:Id,weapon:{readonly item:CarryItem;readonly at:THREE.Vector3},now:number):boolean;
  snatchable(id:Id,dir:THREE.Vector3,move:{readonly meters:number;readonly profile:(t:number)=>number;readonly lowAt:number}):{ item: CarryItem; dir: THREE.Vector3; meters: number; } | null;
  slideForWeapon(id:Id,now:number):boolean;
  disarm(id:Id,item:CarryItem,way:THREE.Vector3,why:string,now:number):boolean;
  handsAction(now:number):void;
  otherWeapon():"bow"|"sword";
  weaponButtons(c:DirectControls):void;
  pickUpAction(now:number):void;
  enemyRearms(now:number):boolean;
  // Blows.ts
  fallsDead(id:Id,had:THREE.Vector3,now:number,how:string):void;
  presentConfirmedHit(breakdown:DamageBreakdown,spatial:SpatialImpact|null,projectileId:string|null,now:number,interruption?:ReactionResolution["outcome"]["interruption"]):void;
  trajectoryImpact(pending:NonNullable<Fight["session"]["state"]["pending"]>,volumes:CombatHitVolumes,now:number):SpatialImpact|null;
  // PairedPlay.ts
  startPaired(hit:DamageBreakdown,mark:{skin:SkinContact;kind:WoundKind},way:THREE.Vector3,now:number):boolean;
  pairedFrame(now:number):void;
  // Projectiles.ts
  aimedFlight(pending:NonNullable<Fight["session"]["state"]["pending"]>,attacker:AnimatedWarrior,defender:AnimatedWarrior,from:THREE.Vector3,at:number,now:number):{flight:ReturnType<typeof aimBallisticAt>;tracked:number};
  heroLoosing(pending?:PendingAttack | null):boolean;
  markerShown():boolean;
  markerPoint():THREE.Vector3;
  aimBows(now:number):void;
  bladePressure(archer:AnimatedWarrior,threat:AnimatedWarrior,distanceMeters?:number):number;
  reflexFrame(now:number):void;
  arrowMiss(pending:NonNullable<Fight["session"]["state"]["pending"]>,impact:SpatialImpact|null,now:number):MeleeMissReason|undefined;
  finishSurvivingProjectile(now:number):void;
  playOutcome(result:ReactionResolution,now:number,guardPoint?:THREE.Vector3,arrowContact?:ReturnType<Moves["defenseGeometry"]>["contact"],stuck?:ReturnType<Moves["defenseGeometry"]>["stuck"]):void;
  // EnemyDefence.ts
  feintBreakTick(pending:PendingAttack):number|null;
  sampleStrikeReads(now:number):void;
  applyEnemyDefense(now:number):number | undefined;
  counterPresentable():boolean;
  // Counters.ts
  heroCounterRising(now:number):boolean;
  heroCounterOpen(now:number):boolean;
  takeCounterWindow(id:"hero"|"enemy",now:number):boolean;
  canAct(id:"hero"|"enemy"):boolean;
  counterFrame(now:number):void;
  beginPerfectCounter(counter:PendingCounter,now:number,opening?:string):void;
  finishPerfectCounter(now:number):void;
  // Exchanges.ts
  landPlayerHit(now:number):void;
  finishEnemyImpact(now:number):void;
  idleAfterFollowThrough(w:AnimatedWarrior):void;
  onCue(cue:CombatCue,at:number,now:number):void;
  // DirectPlay.ts
  targetYaw():number;
  interruptDirect():void;
  openGround(dir:THREE.Vector3,meters:number,onFoot?:boolean,actor?:AnimatedWarrior):number;
  logRoll(run:Roll,now:number):void;
  runDodge():Roll|null;
  rollAlong(id:Id,dir:THREE.Vector3,speed:number):Roll|null;
  headInto(dir:THREE.Vector3,now:number,ms:number):void;
  mayFall(id:"hero"|"enemy"):boolean;
  knockedDown(target:AnimatedWarrior,blow:Flat|null,region:string|null|undefined,rolling:boolean,impact?:BodyImpactResult):{ id: FallId; why: string; meters: number; dir: THREE.Vector3; room: number; clipId: string; ms: number; profile: (t: number) => number; heading: Flat; fromSeconds: number; landsMs: number; upMs: number; getUp: string; vigour: number; } | null;
  flooredFrame(now:number):void;
  staggerFrame(now:number):void;
  trackBow(c:DirectControls):void;
  directFrame(c:DirectControls,now:number,dt:number):void;
  directView(c:DirectControls):void;
}
