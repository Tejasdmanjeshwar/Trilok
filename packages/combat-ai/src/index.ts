/**
 * Lightweight, deterministic HFSM + Utility combat policy.
 *
 * SRP: this package chooses intents only. It never edits HP, resources,
 * cooldowns, combat phases or reaction outcomes. The core is authoritative.
 */
import { SeededRandom } from "./random";
import { ANTICIPATION, temperShift, type Capability, type Temperament } from "./nature";
import {
  INTENT_TUNING, resolveStrikeGoal, plainAttackId, type CombatRead, type StrikeGoal,
  attackCost, getLegalAttackMoves, getLegalEquipmentSwitches, getLegalReactions,
  type CombatCatalog, type EncounterActor, type EncounterState,
  type ReactionTechnique,
} from "@trilok/combat";

export type Tactic = "observe" | "decide" | "commit" | "react" | "recover" | "defeated";
export type TacticalParent = "outside" | "engaged" | "terminal";
export type TacticalBranch = "offense" | "defense" | "recovery" | null;
export interface TacticalPath {
  readonly parent: TacticalParent;
  readonly branch: TacticalBranch;
  readonly leaf: Tactic;
}
/** A small explicit hierarchy, not a costly general-purpose planner. */
function tacticalPath(leaf: Tactic): TacticalPath {
  switch (leaf) {
    case "decide":
    case "commit": return { parent: "engaged", branch: "offense", leaf };
    case "react": return { parent: "engaged", branch: "defense", leaf };
    case "recover": return { parent: "engaged", branch: "recovery", leaf };
    case "defeated": return { parent: "terminal", branch: null, leaf };
    case "observe": return { parent: "outside", branch: null, leaf };
  }
}
export type CombatIntent =
  | { readonly kind: "attack"; readonly moveId: string }
  | { readonly kind: "equip"; readonly equipmentId: string }
  | { readonly kind: "end_turn" }
  /** Phase C (continuous flow): nothing worth starting now; look again
   * after a moment (there is no turn to end). */
  | { readonly kind: "hold" };
export interface DefenseIntent {
  readonly moveId: string;
  readonly technique: ReactionTechnique;
  readonly atTick: number;
}
/**
 * C6.6 Phase 5: what the defender can see of the current hit. `threatFromTick`:
 * when this strike becomes visible (its motion starts: the attack's start for
 * the first hit, the previous impact for a later one). `aimFromTick`: when
 * where it is aimed becomes readable (null: never, e.g. no aim shown). The
 * defender decides only once it has perceived the threat (its reaction delay
 * after it shows) and only from what it has seen by then.
 */
export interface DefenderSight {
  readonly threatFromTick: number;
  readonly aimFromTick: number | null;
  /** A projectile: when it leaves (it can be reacted to only once seen
   * leaving; before, only anticipated from the draw: ANTICIPATION). */
  readonly releaseTick?: number;
}
export type FightingStyle = "duelist" | "trickster" | "brute";
/**
 * A fighter's nature: what training and body allow (Capability) and what it
 * chooses to do (Temperament), both general (never tied to one weapon, move
 * or body part; see nature.ts). Moves say what they demand, bodies say what
 * is vulnerable.
 */
export interface AIProfile extends Capability, Temperament {
  /** Distinct authored move choices, regardless of combat tier. */
  readonly fightingStyle?: FightingStyle;
  readonly id: string;
}
/** The skill tiers: capability by training, with a neutral temperament
 * (nature.ts TEMPERAMENTS shifts and varies them per fighter). */
export const ENEMY_PROFILES = {
  novice: {
    id: "novice", fightingStyle:"brute", awareness: .43, perceptionDelayTicks: 330,
    timingErrorTicks: 160, aggression: .48, conservation: .68,
    switchingPreference: .35, defensePreference: .42,
    decisionNoise: .28, minThinkTicks: 340, intelligence: .2, insight: .35, counterTake: .3, composure: 0,
    reflex: .45, adaptability: .1, endurance: .45,
  },
  capable: {
    id: "capable", fightingStyle:"duelist", awareness: .70, perceptionDelayTicks: 250,
    timingErrorTicks: 105, aggression: .62, conservation: .48,
    switchingPreference: .60, defensePreference: .66,
    decisionNoise: .15, minThinkTicks: 270, intelligence: .6, insight: .6, counterTake: .55, composure: .6,
    reflex: .78, adaptability: .25, endurance: .6,
  },
  elite: {
    id: "elite", fightingStyle:"trickster", awareness: .83, perceptionDelayTicks: 190,
    timingErrorTicks: 70, aggression: .73, conservation: .37,
    switchingPreference: .76, defensePreference: .78,
    decisionNoise: .09, minThinkTicks: 230, intelligence: .95, insight: .85, counterTake: .8, composure: .9,
    reflex: .9, adaptability: .4, endurance: .75,
  },
} satisfies Record<string, AIProfile>;

export interface AIDecisionContext {
  readonly state: EncounterState;
  readonly catalog: CombatCatalog;
  readonly actorId: string;
  readonly targetId: string;
  readonly distanceMeters: number;
  readonly tick: number;
  /** AI-only phase gate; domain attack legality is still queried first. */
  readonly observation?: CombatRead;
  readonly attackAllowlist?: readonly string[];
}

/** Phase C, Slice 4. Profile weights shape preference, never eligibility.
 * A read contains only threats that have crossed the perception delay. */
export function tacticalGoal(read: CombatRead, aggression: number, style: FightingStyle): StrikeGoal {
  if (read.incomingMs !== null) return "interrupt";
  if (read.stamina < INTENT_TUNING.tired) return "conserve";
  if (read.openingMs > 0 || read.targetFacingError >= INTENT_TUNING.flankDegrees ||
      style === "trickster" && read.targetGuarded || style === "brute" && aggression > .65) return "exploit";
  return "attack";
}

export interface ActionScore {
  readonly intent: CombatIntent;
  readonly score: number;
  readonly detail: string;
}
export interface DecisionTrace {
  readonly turn: number;
  readonly tactic: Tactic;
  readonly scores: readonly ActionScore[];
  readonly selected: CombatIntent;
}

export function validateProfile(profile: AIProfile): void {
  if(profile.fightingStyle && !["duelist","trickster","brute"].includes(profile.fightingStyle))
    throw new Error("Unknown AI fighting style.");
  if (profile.intelligence !== undefined && (!Number.isFinite(profile.intelligence) || profile.intelligence < 0 || profile.intelligence > 1)) throw new Error("Invalid AI intelligence.");
  for (const property of ["awareness", "aggression", "conservation", "switchingPreference", "defensePreference", "decisionNoise"] as const) {
    if (!Number.isFinite(profile[property]) || profile[property] < 0 || profile[property] > 1) {
      throw new Error("Invalid AI profile probability: " + property);
    }
  }
  for (const property of ["insight", "composure", "reflex", "counterTake", "adaptability", "endurance"] as const) {
    const v = profile[property];
    if (v !== undefined && (!Number.isFinite(v) || v < 0 || v > 1)) throw new Error("Invalid AI profile probability: " + property);
  }
  for (const property of ["perceptionDelayTicks", "timingErrorTicks", "minThinkTicks"] as const) {
    if (!Number.isSafeInteger(profile[property]) || profile[property] < 0 || profile[property] > 5000) {
      throw new Error("Invalid AI timing: " + property);
    }
  }
}

function clamp(v: number, a = 0, b = 1): number { return Math.min(b, Math.max(a, v)); }
/** Pure threat recognition model; profiles supply skill, memory supplies pattern frequency. */
/** C6.6 Phase 5: share of its timing error a defender aims inside a
 * window that ends at the clash (tunable). */
export const AIM_INSIDE_EDGE_SHARE = .5;
/**
 * C6.6 Phase 5 (plan 10.6, learning without cheating): each sighting of the
 * same move in this encounter makes the defender expect it a little more
 * (awareness, scaled by intelligence) and time it a little better, up to a
 * bound; habit alone never lifts its awareness above maxAwareness, so it
 * never answers every one.
 */
export const HABIT_CONFIG = { perSighting: .05, maxBonus: .25, timingShare: .35, maxAwareness: .92 };
/** How much a defender has come to expect a move seen `sightings` times (0..maxBonus). */
export function habitBonus(sightings: number, intelligence: number): number {
  return Math.min(HABIT_CONFIG.maxBonus, Math.max(0, sightings) * HABIT_CONFIG.perSighting * intelligence);
}
/**
 * C6.6 Phase 5: where a defender aims its press. It aims a share of its own
 * imprecision inside where the window ends (a countershot also before the
 * clash), as a fighter would: aiming at the window's last tick (a melee
 * deflect's ends at impact) refused every late error, half its answers
 * (4 of 5 feint answers in a probe).
 */
export function defenseAimTick(choice: {technique: string; targetTick: number; clashTick: number;
  timing: {earlyTicks: number; lateTicks: number}}, timingErrorTicks: number): number {
  const end = choice.targetTick + choice.timing.lateTicks;
  const windowEnd = choice.technique === "projectile_intercept" ? Math.min(end, choice.clashTick) : end;
  const edge = windowEnd - Math.round(timingErrorTicks * AIM_INSIDE_EDGE_SHARE);
  return Math.max(choice.targetTick - choice.timing.earlyTicks, Math.min(choice.targetTick, edge));
}
export function threatRecognition(profile: AIProfile, repeatCount: number, weakPoint: boolean): number {
  const intelligence = profile.intelligence ?? profile.awareness;
  return clamp(profile.awareness + Math.max(0, Math.min(5, repeatCount)) * .10 * intelligence +
    (weakPoint ? .16 * intelligence : 0));
}
function equipmentClass(catalog: CombatCatalog, id: string): "ranged" | "melee" {
  const moves = catalog.equipment[id]?.attackMoveIds ?? [];
  const ranged = moves.filter(move => catalog.attacks[move]?.delivery === "ranged_projectile").length;
  return ranged > moves.length / 2 ? "ranged" : "melee";
}
function averageExpectedDamage(actor: EncounterActor, catalog: CombatCatalog, weaponId: string): number {
  const moves = catalog.equipment[weaponId]?.attackMoveIds ?? [];
  const attackValues = moves.flatMap(id => {
    const move = catalog.attacks[id];
    return move && move.resourceCost <= actor.resource ? [move] : [];
  });
  if (!attackValues.length) return 0;
  return Math.max(...attackValues.map(move =>
    (move.damage + (move.turnPolicy?.energyGainOnCompletion ?? 0) * 2) /
    Math.max(1, move.resourceCost + 1)));
}

/**
 * HFSM is event-driven and owns commitments, not combat legality.
 * The only policy decisions take place in decide/react modes.
 */
/** C6.6 Phase 6b: what an opening offers the one who may take it. */
export interface OpeningContext {
  /** The damage its opening attack would deal. */
  readonly damage: number;
  readonly targetHp: number;
  /** Its own health (0-1). */
  readonly ownHpShare: number;
  /** Whether the other could answer if it misses (an answer to an answer is the last). */
  readonly answerable: boolean;
}
/** C6.6 Phase 6b: the opening utility's weights (tunable). */
export const OPENING_UTILITY = {
  /** Temper: (aggression - 0.5) x this. */
  aggression: .3,
  /** A blow that would end the fight. */
  finisher: .4,
  /** Being answered if it misses: x (1 - aggression). */
  risk: .2,
  /** Hurt (under `hurtShare`): x conservation. */
  caution: .25, hurtShare: .3,
};
/** The terms of the opening utility (their sum is the chance it takes it). */
export function openingTerms(profile: AIProfile, context?: OpeningContext): Record<string, number> {
  const skill = profile.counterTake ?? profile.aggression ?? .5;
  if (!context) return { skill };
  const w = OPENING_UTILITY;
  return {
    skill,
    temper: (profile.aggression - .5) * w.aggression,
    finisher: context.damage >= context.targetHp ? w.finisher : 0,
    risk: context.answerable ? -w.risk * (1 - profile.aggression) : 0,
    caution: context.ownHpShare < w.hurtShare ? -w.caution * profile.conservation : 0,
  };
}

export class EnemyCombatBrain {
  private readonly random: SeededRandom;
  private tactic: Tactic = "observe";
  private currentPath: TacticalPath = tacticalPath("observe");
  private transition(leaf: Tactic): void {
    if (this.currentPath.parent === "terminal" && leaf !== "observe" && leaf !== "defeated") {
      throw new Error("Defeated AI must be reset before re-entering combat.");
    }
    this.tactic = leaf;
    this.currentPath = tacticalPath(leaf);
  }
  private recentMove: string | null = null;
  private readonly observedDefenses=new Map<string,{parry:number;dodge:number;ignored:number}>();
  private battleStyle:FightingStyle|null=null;
  private aggressionBonus=0;
  private awarenessBonus=0;
  private lastTargetId = "hero";
  /** How far its temper has moved with the fight (nature.ts temperShift):
   * its blows on `targetId` answered or not, and its own health. */
  temperNow(targetId: string, ownHpShare: number): number {
    const seen = this.observedDefenses.get(targetId);
    return temperShift(this.profile, { landed: seen?.ignored ?? 0,
      answered: seen ? seen.parry + seen.dodge : 0, ownHpShare });
  }
  /** Phase changes retain seeded RNG and learned player habits. */
  setBattleStage(style:FightingStyle,aggressionBonus:number,awarenessBonus:number):void {
    if(!["duelist","trickster","brute"].includes(style) ||
       !Number.isFinite(aggressionBonus)||aggressionBonus<0||aggressionBonus>.3||
       !Number.isFinite(awarenessBonus)||awarenessBonus<0||awarenessBonus>.3)
      throw new Error("Invalid boss AI phase tuning.");
    this.battleStyle=style;
    this.aggressionBonus=aggressionBonus;
    this.awarenessBonus=awarenessBonus;
  }

  /** Count only resolved player reactions, never predictions or telegraphs. */
  observeDefense(defenderId:string,technique:ReactionTechnique|null):void {
    const previous=this.observedDefenses.get(defenderId)??{parry:0,dodge:0,ignored:0};
    const next={...previous};
    if(technique==="weapon_deflect"||technique==="projectile_intercept")next.parry++;
    else if(technique==="dodge")next.dodge++;
    else next.ignored++;
    const total=next.parry+next.dodge+next.ignored;
    if(total>8){
      next.parry=Math.floor(next.parry*6/total);
      next.dodge=Math.floor(next.dodge*6/total);
      next.ignored=Math.floor(next.ignored*6/total);
    }
    this.observedDefenses.set(defenderId,next);
  }
  get observedDefenseHistory():Readonly<{parry:number;dodge:number;ignored:number}>|null {
    const item=this.observedDefenses.get("hero");
    return item?{...item}:null;
  }
  private readonly observedTargets = new Map<string,{region:string;streak:number}>();
  /** C6.6 Phase 5: how often each attacker's move has been seen (this encounter). */
  private readonly observedMoves = new Map<string,number>();
  private switchTurn = -1;
  private reactionToken: string | null = null;
  private plannedReaction: DefenseIntent | null = null;
  private _trace: DecisionTrace | null = null;
  constructor(readonly profile: AIProfile = ENEMY_PROFILES.capable, seed = 119) {
    validateProfile(profile);
    this.random = new SeededRandom(seed);
  }
  get state(): Tactic { return this.tactic; }
  get path(): TacticalPath { return this.currentPath; }
  get trace(): DecisionTrace | null { return this._trace; }
  reset(): void {
    // Callers replace the brain to replay the exact RNG sequence.
    this.transition("observe");
    this.recentMove = null;
    this.battleStyle=null;
    this.aggressionBonus=0;
    this.awarenessBonus=0;
    this.lastTargetId="hero";
    this.observedTargets.clear();
    this.observedMoves.clear();
    this.observedDefenses.clear();
    this.switchTurn = -1;
    this.reactionToken = null;
    this.plannedReaction = null;
    this._trace = null;
  }
  /** C6.6 Phase 5: one more sighting of `moveId` by `attackerId` (habit). */
  observeMove(attackerId: string, moveId: string): void {
    const key = attackerId + "|" + moveId;
    this.observedMoves.set(key, (this.observedMoves.get(key) ?? 0) + 1);
  }
  /** Times `moveId` by `attackerId` has been seen this encounter. */
  sightings(attackerId: string, moveId: string): number {
    return this.observedMoves.get(attackerId + "|" + moveId) ?? 0;
  }
  observeAttack(attackerId: string, regionId: string | null): void {
    if (!regionId) { this.observedTargets.delete(attackerId); return; }
    const previous = this.observedTargets.get(attackerId);
    this.observedTargets.set(attackerId, {region:regionId,
      streak:previous?.region===regionId ? Math.min(6,previous.streak+1) : 1});
  }
  selectTargetRegion(state:EncounterState,catalog:CombatCatalog,targetId:string,moveId:string):string|null {
    const target=state.actors[targetId], move=catalog.attacks[moveId];
    const anatomy=target?.anatomyId ? catalog.anatomies?.[target.anatomyId] : undefined;
    if(!target||!move||!anatomy||move.targeting?.mode!=="free_aim")return null;
    const intelligence=this.profile.intelligence ?? this.profile.awareness;
    const scored=Object.values(anatomy.regions)
      .filter(region=>target.regionExposure?.[region.id]!=="hidden")
      .map(region=>{
        const protectedSpot=target.regionExposure?.[region.id]==="protected";
        const armor=(target.equippedArmorIds??[]).reduce((value,id)=>{
          const cover=catalog.armor?.[id]?.coverage.find(item=>item.regionId===region.id);
          return value*(1-Math.min(1,(cover?.protection??0)*
            (cover?.damageTypeModifiers?.[move.damageType??"blunt"]??1)));
        },1);
        return {id:region.id, score:(protectedSpot?1:region.vulnerabilityMultiplier)*armor+
          (region.criticalEligible&&!protectedSpot?.12*intelligence:0)};
      }).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
    if(!scored.length)return null;
    return this.random.next()<intelligence || target.regionExposure?.[anatomy.defaultRegionId]==="hidden"
      ?scored[0]!.id:anatomy.defaultRegionId;
  }
  /** When this defender has perceived the hit (its reaction delay after it shows). */
  perceivesAt(sight: DefenderSight): number {
    return sight.threatFromTick + this.profile.perceptionDelayTicks;
  }
  markCommitted(): void { this.transition("commit"); }
  markRecovering(): void { this.transition("recover"); }
  onEncounter(state: EncounterState, actorId: string): void {
    if (state.actors[actorId]?.hp === 0 || state.phase === "complete") {
      this.transition("defeated");
    } else if (state.rules.flow === "continuous" && (state.pending?.attackerId === actorId ||
        state.threats?.some(p => p.attackerId === actorId))) {
      this.transition("commit");
    } else if (state.pending?.defenderId === actorId) {
      this.transition("react");
    } else if (state.pending?.attackerId === actorId) {
      this.transition("commit");
    } else if (state.phase === "decision" && (state.rules.flow === "continuous" || state.activeActorId === actorId)) {
      this.transition("decide");
    } else {
      this.transition("observe");
    }
  }

  /** Score legal domain actions; never fabricate a move or bypass Energy. */
  decide(ctx: AIDecisionContext): CombatIntent {
    const { state, catalog, actorId, targetId, distanceMeters, tick } = ctx;
    if (!Number.isFinite(distanceMeters) || distanceMeters < 0 ||
        !Number.isSafeInteger(tick) || tick < 0) throw new Error("Invalid AI decision context.");
    this.onEncounter(state, actorId);
    if (state.rules.flow === "continuous" && this.tactic === "react") this.transition("decide");
    const actor = state.actors[actorId];
    const target = state.actors[targetId];
    const continuous = state.rules.flow === "continuous";
    if (!actor || !target || this.tactic !== "decide" ||
        (!continuous && state.activeActorId !== actorId)) {
      throw new Error("AI cannot decide outside its own decision phase.");
    }
    this.lastTargetId = targetId;
    const aggression = clamp(this.profile.aggression + this.aggressionBonus + this.temperNow(targetId, actor.hp / Math.max(1, actor.maxHp)));
    const candidates: ActionScore[] = [];
    const normalizedEnergy = actor.resource / Math.max(1, actor.maxResource);
    const targetFraction = target.hp / Math.max(1, target.maxHp);
    // Phase C: no per-turn budget (Energy and cooldowns brake the tempo).
    const remaining = continuous ? Infinity : state.rules.maxActionsPerTurn - state.turnBudget.actionsUsed;
    if(ctx.attackAllowlist &&
        (new Set(ctx.attackAllowlist).size!==ctx.attackAllowlist.length ||
         ctx.attackAllowlist.some(id=>!catalog.attacks[id])))
      throw new Error("Invalid AI phase attack allowlist.");
    const allowed=ctx.attackAllowlist ? new Set(ctx.attackAllowlist) : null;
    const available = getLegalAttackMoves(state, catalog, targetId, distanceMeters, { attackerId: actorId, tick })
      .filter(id=>!allowed||allowed.has(id));
    const seen = continuous ? ctx.observation : undefined;
    // Owner (24 Dec): a target out of breath is the moment to press. The
    // fighter spends of its own reserve for it, the bolder the deeper.
    const pressing = !!seen?.targetWinded && seen.stamina > INTENT_TUNING.tired * (1 - aggression);
    const read = seen && pressing ? { ...seen, stamina: Math.max(seen.stamina, INTENT_TUNING.tired) } : seen;
    const plain = plainAttackId(catalog, state.rules, actor.equippedId);
    const preferred = read && resolveStrikeGoal(tacticalGoal(read, aggression,
      this.battleStyle ?? this.profile.fightingStyle ?? "duelist"), read, catalog, available,
      id => attackCost(state.rules, catalog.attacks[id]!, plain));
    const incoming = read?.incomingMs ?? null;
    const canBeat = preferred && incoming !== null && preferred.contactMs < incoming;
    // An arrow lands whether it closes in or stands there: only a blade it
    // would run onto is a trade to hold back from.
    const badTrade = incoming !== null && !canBeat && !read?.targetRanged;
    for (const moveId of available) {
      const move = catalog.attacks[moveId]!;
      const recovery = continuous ? 0 : move.turnPolicy?.energyGainOnCompletion ?? 0;
      const maxReach = read?.strikes?.[moveId]?.reachM ?? move.reachMeters;
      const isMelee = move.delivery === "melee_contact";
      const viable = isMelee ? clamp((move.engageRangeMeters - distanceMeters) /
        Math.max(1, move.engageRangeMeters - maxReach)) : 1;
      const expected = move.damage / Math.max(1, target.hp);
      const costPenalty = attackCost(state.rules, move, plain) / Math.max(1, actor.maxResource);
      const ending = move.turnPolicy?.continuation !== "continue";
      let score = .34 + aggression * .23 +
        clamp(expected * 1.8, 0, .5) +
        (isMelee ? .12 * viable : distanceMeters >= 4 ? .14 : -.07);
      // Distant melee attacks require a conspicuous approach. Switching to
      // ranged equipment can be safer and more effective at this distance.
      if (isMelee) score -= clamp((distanceMeters - maxReach) / 12) * .48;
      score -= costPenalty * this.profile.conservation * .55;
      score -= !continuous && ending && remaining > 1 ? .10 : 0;
      score -= this.recentMove === moveId ? .15 : 0;
      // (Phase C: the opener is no longer free, only quick and cheap.)
      if(move.turnPolicy?.freeAction)score+=continuous?.15:.7;
      if(move.pattern){
        const style=this.battleStyle??this.profile.fightingStyle??"duelist";
        const affinity={
          duelist:{flurry:.24,feint:.025,delayed:-.045},
          trickster:{flurry:.08,feint:.26,delayed:.07},
          brute:{flurry:-.02,feint:-.10,delayed:.28},
        } as const;
        score+=affinity[style][move.pattern.kind];
        // A wounded enemy becomes less predictable and more willing to commit.
        if(actor.hp/actor.maxHp<.45)
          score+=(move.pattern.kind==="delayed"?.14:.07)*
            aggression;
        const history=this.observedDefenses.get(targetId);
        const total=history ? history.parry+history.dodge+history.ignored : 0;
        const confidence=(this.profile.intelligence??this.profile.awareness)*Math.min(1,total/4);
        if(history&&total>0){
          const ratio=move.pattern.kind==="feint" ? history.parry/total
            :move.pattern.kind==="delayed" ? history.dodge/total
            :history.ignored/total;
          score+=confidence*ratio*.20;
        }
      }
      if (targetFraction < .25 && move.damage >= target.hp) score += .27;
      if (recovery > 0) {
        const missing = (actor.maxResource - actor.resource) / Math.max(1, actor.maxResource);
        score = .13 + missing * .82 + (normalizedEnergy < .2 ? .2 : 0) -
          (targetFraction < .25 ? .14 : 0);
      }
      let detail = recovery ? "recovery" : "attack";
      if (read && preferred) {
        if (moveId === preferred.moveId) {
          detail = preferred.goal + " / " + preferred.reason;
          score += canBeat ? .85 : badTrade ? 0 : preferred.goal === "attack" ? .24 : .48;
        }
        if (badTrade) score -= (1 - aggression) * .85;
        if (pressing && isMelee) score += .12 + .25 * aggression;
        if (read.stamina < INTENT_TUNING.tired && !move.staminaFree)
          score -= this.profile.conservation * (1 + costPenalty);
        if (read.facingError > INTENT_TUNING.guardAngle) score -= .55;
      }
      candidates.push({ intent: { kind: "attack", moveId }, score, detail });
    }
    if (continuous || this.switchTurn !== state.turn) {
      const alternatives = getLegalEquipmentSwitches(state, catalog, actorId);
      for (const equipmentId of alternatives) {
        const next = catalog.equipment[equipmentId]!;
        const currentClass = equipmentClass(catalog, actor.equippedId);
        const nextClass = equipmentClass(catalog, equipmentId);
        const appropriate = distanceMeters > 5 ? "ranged" : "melee";
        const match = nextClass === appropriate ? .44 : -.26;
        const difference = averageExpectedDamage(actor, catalog, equipmentId) -
          averageExpectedDamage(actor, catalog, actor.equippedId);
        const afterCost = actor.resource;
        const canAttack = next.attackMoveIds.some(id => {
          const move = catalog.attacks[id]!;
          return (!allowed||allowed.has(id)) &&
            attackCost(state.rules, move, plainAttackId(catalog, state.rules, equipmentId)) <= afterCost && move.engageRangeMeters >= distanceMeters;
        });
        const score = .26 + match * this.profile.switchingPreference +
          clamp(difference * .03, -.20, .20) +
          (currentClass === nextClass ? -.12 : .07) -
          (afterCost < 2 ? .19 : 0) -
          (canAttack ? 0 : .32);
        candidates.push({ intent: { kind: "equip", equipmentId }, score, detail: "weapon compatibility" });
      }
    }
    let endScore = available.length ? .05 + (normalizedEnergy < .16 ? .08 : 0) :
      .33 + (normalizedEnergy > .4 ? -.18 : .05);
    let holdReason = continuous ? "hold and look again" : "conserve Energy";
    if (read) {
      if (badTrade) {
        endScore += .68 + this.profile.defensePreference * (1 - aggression);
        holdReason = "avoid late trade";
      } else if (read.stamina < INTENT_TUNING.tired && !read.openingMs) {
        endScore += .35 + this.profile.conservation;
        holdReason = "catch breath";
      } else if (read.facingError > INTENT_TUNING.guardAngle) {
        endScore += .8;
        holdReason = "turn to face";
      }
    }
    candidates.push({ intent: continuous ? { kind: "hold" } : { kind: "end_turn" }, score: endScore,
      detail: holdReason });
    // Bounded candidate enumeration and reproducible noise. No frame-loop planning.
    if (candidates.length > 32) throw new Error("AI action budget exceeded.");
    const ranked = candidates.map(c => ({
      ...c, score: c.score + (this.random.next() - .5) * this.profile.decisionNoise,
    })).sort((a,b) => b.score - a.score);
    const selected = ranked[0]!.intent;
    if (selected.kind === "attack") this.recentMove = selected.moveId;
    if (selected.kind === "equip") this.switchTurn = state.turn;
    this._trace = { turn: state.turn, tactic: this.tactic, scores: ranked, selected };
    this.transition(selected.kind === "end_turn" || selected.kind === "hold" ? "recover" : "commit");
    return selected;
  }

  /**
   * C6.6 Phase 5: whether this defender reads a feint's swing as false
   * (seeded, once per call: the caller asks once per feint it sees). The
   * same swing fools a player who answers it; this is the opponent's eye.
   */
  readsFeint(): boolean {
    return this.random.next() < (this.profile.insight ?? this.profile.intelligence ?? .5);
  }
  /**
   * C6.6 Phase 5: whether it takes a counter window it has seen (seeded,
   * one draw per window). Phase 6b: a utility, not a coin: its skill's
   * readiness to counter (counterTake), its temper, a blow that would end
   * the fight, the risk of being answered if it misses, and caution when
   * hurt (OPENING_UTILITY). The same rules the player's opponent plays by.
   */
  takesOpening(context?: OpeningContext): boolean {
    const shift = this.temperNow(this.lastTargetId, context?.ownHpShare ?? 1);
    const terms = openingTerms(shift ? { ...this.profile, aggression: clamp(this.profile.aggression + shift) } : this.profile, context);
    const chance = clamp(Object.values(terms).reduce((a, b) => a + b, 0));
    const roll = this.random.next();
    this.lastOpening = { chance, roll, terms };
    return roll < chance;
  }
  /** The last opening decision's utility, for the log. */
  lastOpening: { chance: number; roll: number; terms: Readonly<Record<string, number>> } | null = null;
  /** Forget the reaction planned for the pending hit (after a feint, the
   * real strike is planned afresh from when it shows). */
  /** Why the last planReaction gave no answer (for the log), if it did not. */
  lastRefusal: string | null = null;
  /** Whether its last planned answer to a projectile was a read of the draw
   * (ANTICIPATION) rather than a reaction to seeing it leave. */
  lastAnticipated = false;
  forgetReaction(): void { this.reactionToken = null; this.plannedReaction = null; }

  /**
   * A single attempt per pending hit. Uses only domain-authorized reactions,
   * bounded perception and seeded imprecision; can intentionally do nothing.
   * It never modifies hit results or widens reaction windows.
   */
  planReaction(state: EncounterState, catalog: CombatCatalog, defenderId: string,
    nowTick: number, sight?: DefenderSight): DefenseIntent | null {
    if (!Number.isSafeInteger(nowTick) || nowTick < 0) throw new Error("Invalid perception tick.");
    const pending = state.pending;
    if (!pending || pending.defenderId !== defenderId) return null;
    const hit = pending.hits[pending.hitIndex]!;
    const token = pending.attackerId + "|" + pending.startedTick + "|" + pending.moveId +
      "|" + pending.hitIndex + "|" + hit.id;
    if (this.reactionToken === token) return this.plannedReaction;
    // Phase 5: not perceived yet, so nothing is decided (ask again later).
    if (sight && nowTick < this.perceivesAt(sight)) return null;
    this.reactionToken = token;
    this.plannedReaction = null;
    this.onEncounter(state, defenderId);
    const available = getLegalReactions(state, catalog);
    const memory=this.observedTargets.get(pending.attackerId);
    // Where the blow is aimed counts only once it can be seen.
    const aimed=!sight||(sight.aimFromTick!==null&&sight.aimFromTick<=nowTick)?pending.intendedRegionId:null;
    const repeated=aimed && memory?.region===aimed ? memory.streak : 0;
    const anatomyId=state.actors[defenderId]?.anatomyId;
    const vulnerable=aimed&&anatomyId
      ?catalog.anatomies?.[anatomyId]?.regions[aimed] : undefined;
    const weakThreat=!!vulnerable && vulnerable.vulnerabilityMultiplier>1 &&
      state.actors[defenderId]?.regionExposure?.[aimed!]!=="protected";
    const intelligence=this.profile.intelligence??this.profile.awareness;
    const base=clamp(threatRecognition(this.profile,repeated,weakThreat)+this.awarenessBonus);
    const habit=habitBonus(this.sightings(pending.attackerId,pending.moveId),intelligence);
    const awareness=habit>0?Math.min(Math.max(base,HABIT_CONFIG.maxAwareness),clamp(base+habit)):base;
    this.lastAnticipated = false;
    if (!available.length) { this.lastRefusal = "no legal reaction"; return null; }
    if (this.random.next() >= awareness) { this.lastRefusal = `missed it (awareness ${awareness.toFixed(2)})`; return null; }
    const actor = state.actors[defenderId]!;
    const weighted = available.map(option => {
      const outcome = catalog.outcomes[option.outcomeProfileId]!;
      const remaining = actor.resource - option.resourceCost;
      let score = (1 - outcome.good) * .55 +
        (option.technique === "dodge" ? .13 : this.profile.defensePreference * .34);
      score -= remaining < 1 ? this.profile.conservation * .23 : 0;
      score -= option.resourceCost / Math.max(1,actor.maxResource) * .19;
      score += (weakThreat ? .18*intelligence : 0) + repeated*.05*intelligence;
      score += (this.random.next() - .5) * this.profile.decisionNoise;
      return { option, score };
    }).sort((a,b) => b.score - a.score);
    let choice = weighted[0]!.option;
    // The action is triggered after perceiving the attack, with uncertainty
    // that sometimes places the input outside its legal graded window.
    const timingError = Math.round((this.random.next() * 2 - 1) * this.profile.timingErrorTicks *
      (1-Math.min(.6,repeated*.12*intelligence+(weakThreat?.12*intelligence:0)+
        habit/HABIT_CONFIG.maxBonus*HABIT_CONFIG.timingShare*intelligence)));
    let targetTick = defenseAimTick(choice, this.profile.timingErrorTicks) + timingError;
    // A projectile too quick to answer after seeing it leave: only a read of
    // the draw can time it (a guess, by insight; ANTICIPATION).
    let anticipated = false;
    if (sight?.releaseTick !== undefined && targetTick < sight.releaseTick + this.profile.perceptionDelayTicks) {
      const insight = this.profile.insight ?? this.profile.intelligence ?? .5;
      const read = clamp(insight * ANTICIPATION.readShare);
      if (this.random.next() >= read) {
        this.lastRefusal = `too quick to see leave (answer ${targetTick - sight.releaseTick} ms after the release, `+
          `reaction ${this.profile.perceptionDelayTicks} ms) and the release not read (insight ${read.toFixed(2)})`;
        return null;
      }
      // A read can only take it out of the line: nobody parries a shot it
      // never saw leave.
      if (choice.technique !== "dodge") {
        const dodge = available.find(option => option.technique === "dodge");
        if (!dodge) { this.lastRefusal = `read the release, but a ${choice.technique} needs the shot seen leaving`; return null; }
        targetTick += defenseAimTick(dodge, this.profile.timingErrorTicks) - defenseAimTick(choice, this.profile.timingErrorTicks);
        choice = dodge;
      }
      anticipated = true;
      targetTick += Math.round((this.random.next() * 2 - 1) * ANTICIPATION.guessErrorTicks * (1 - insight));
    }
    const intercept = choice.technique === "projectile_intercept";
    const perceivedAt = sight ? nowTick : Math.max(nowTick, pending.startedTick + this.profile.perceptionDelayTicks);
    // The rules' own window decides, as for the player (only a countershot
    // must also be loosed before the clash).
    if (targetTick < perceivedAt || targetTick > choice.targetTick + choice.timing.lateTicks ||
        targetTick < choice.targetTick - choice.timing.earlyTicks ||
        (intercept && targetTick > choice.clashTick)) {
      this.lastRefusal = `${choice.technique} timing ${targetTick - choice.targetTick} ms off, outside its window${anticipated ? " (guessed the release)" : ""}`;
      return null;
    }
    this.lastRefusal = null;
    this.lastAnticipated = anticipated;
    this.plannedReaction = { moveId: choice.moveId, technique: choice.technique, atTick: targetTick };
    return this.plannedReaction;
  }
}
export * from "./decision-journal";
export * from "./nature";
export * from "./stamina";
export { SeededRandom } from "./random";
