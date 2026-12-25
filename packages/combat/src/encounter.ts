import type {
  DamageBreakdown, StrikeInterruption, MeleeContest, AttackDelivery, CombatCatalog, CombatantId, EncounterActor, EncounterState,
  ReactionOption, ReactionPolicyOverride, ReactionResolution, ReactionTechnique,
  TimingAdjustments, PendingHit, AttackHitSpec, AttackSpec, EncounterRules, DamageType,
  PendingCounter, CounterResolution, ProjectileContinuationResolution, ProjectileAttackGeometry,
  OffenseGrade, CounterWindow, OpeningCause, PendingAttack, PendingOpening, MoveEffectSpec,
} from "./encounter-types";
import { validateCombatCatalog } from "./encounter-catalog";
import { gradeOffense, offensiveMultiplier } from "./offensive-timing";
import { gradeReactionWindow, resolveEffectiveTiming, validateTimingAdjustments } from "./encounter-timing";
import { resolveDefaultRegion, resolveRegionDamage, validateActorTargets } from "./encounter-damage";
import { calculateProjectileClash } from "./encounter-clash";
import type { MeleeMissReason } from "./melee-execution";
import {
  findInterceptionWindow, planInterception, sampleTrajectory, validateTrajectory,
  type InterceptionMove, type InterceptionPlan, type InterceptionWindow,
} from "./projectile-motion";
import {
  attackCooldownTicks, attackCost, emptyTurnBudget, isContinuous, LEGACY_ENCOUNTER_RULES, mayContinueTurn,
  plainAttackId, recordAttackAction, transitionTurn, validateEncounterRules,
} from "./encounter-economy";
export { gradeReactionWindow as gradeReactionV2 } from "./encounter-timing";

const DEFAULT_BY_DELIVERY: Readonly<Record<AttackDelivery, readonly ReactionTechnique[]>> = {
  melee_contact: ["dodge", "weapon_deflect"],
  ranged_projectile: ["dodge", "weapon_deflect", "projectile_intercept"],
  area: [],
};

/** 7a: an actor's defences: what it carries (a shield's guard) first, then
 * its weapon's. A carried guard needs a close-combat weapon in hand (one
 * that parries): with the bow drawn, the shield is slung. */
export function defenseIdsOf(catalog: CombatCatalog, actor: EncounterActor): readonly string[] {
  const own = catalog.equipment[actor.equippedId]?.defenseMoveIds ?? [];
  const inHand = own.some(id => catalog.defenses[id]?.technique === "weapon_deflect");
  return [...(inHand ? actor.carriedDefenseMoveIds ?? [] : []), ...own];
}
function validTick(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}
function assertDistance(distance: number): void {
  if (!Number.isFinite(distance) || distance < 0) throw new Error("Invalid target distance.");
}
function getActor(state: EncounterState, actorId: string): EncounterActor {
  const actor = state.actors[actorId];
  if (!actor) throw new Error("Unknown combatant: " + actorId);
  return actor;
}
/** Whether this actor may begin an action now: no exchange is live and (in
 * the legacy turn flow) it owns the turn. Phase C: no turn owner. */
function mayAct(state: EncounterState, actorId: string): boolean {
  if (isContinuous(state)) return state.phase !== "complete" &&
    state.pending?.attackerId !== actorId && !state.threats?.some(p => p.attackerId === actorId) &&
    !state.pendingCounter && !state.pendingProjectile;
  return state.phase === "decision" && !state.pending && !state.pendingCounter && !state.pendingProjectile &&
    (isContinuous(state) || state.activeActorId === actorId);
}
/** Phase C: the attacker a target implies when none is named: the turn's
 * owner, or with no turns the living opponent (a duel). */
function attackerFor(state: EncounterState, defenderId: string): string | undefined {
  if (!isContinuous(state)) return state.activeActorId;
  return state.turnOrder.find(id => id !== defenderId && (state.actors[id]?.hp ?? 0) > 0);
}
function assertDecision(state: EncounterState, actorId: string): EncounterActor {
  if (!mayAct(state, actorId)) {
    throw new Error("Combatant cannot act outside their decision phase.");
  }
  const actor = getActor(state, actorId);
  if (actor.hp <= 0 || actor.status !== "ready") throw new Error("Combatant cannot act.");
  return actor;
}
function withActor(state: EncounterState, actor: EncounterActor): EncounterState {
  return { ...state, actors: { ...state.actors, [actor.id]: actor } };
}

/** Validate loadouts, turn order and initial resources, then clone the authored data. */
export function createEncounter(
  actors: readonly EncounterActor[],
  catalog: CombatCatalog,
  activeActorId: CombatantId = actors[0]?.id ?? "",
  rules: EncounterRules = LEGACY_ENCOUNTER_RULES,
): EncounterState {
  validateCombatCatalog(catalog);
  validateEncounterRules(rules);
  if (actors.length < 2) throw new Error("An encounter requires at least two combatants.");
  const ids = new Set<string>();
  const map: Record<string, EncounterActor> = {};
  for (const actor of actors) {
    if (!actor.id || ids.has(actor.id)) throw new Error("Duplicate/invalid combatant ID.");
    ids.add(actor.id);
    if (!Number.isFinite(actor.hp) || !Number.isFinite(actor.maxHp) ||
        actor.maxHp <= 0 || actor.hp <= 0 || actor.hp > actor.maxHp ||
        !Number.isFinite(actor.resource) || !Number.isFinite(actor.maxResource) ||
        actor.resource < 0 || actor.resource > actor.maxResource ||
        actor.status !== "ready" && actor.status !== "stunned") {
      throw new Error("Invalid combatant stats.");
    }
    if (!actor.loadoutIds.length || new Set(actor.loadoutIds).size !== actor.loadoutIds.length ||
        !actor.loadoutIds.includes(actor.equippedId) ||
        actor.loadoutIds.some(id => !catalog.equipment[id])) {
      throw new Error("Combatant has an invalid equipment loadout.");
    }
    for (const [key, until] of Object.entries(actor.cooldownUntilTurn)) {
      if (!catalog.defenses[key] || !validTick(until)) throw new Error("Invalid reaction cooldown.");
    }
    validateActorTargets(actor, catalog);
    if (actor.switchedOnTurn !== null && !validTick(actor.switchedOnTurn)) {
      throw new Error("Invalid last-switch turn.");
    }
    map[actor.id] = {
      ...actor,
      loadoutIds: [...actor.loadoutIds],
      cooldownUntilTurn: { ...actor.cooldownUntilTurn },
      equippedArmorIds: actor.equippedArmorIds ? [...actor.equippedArmorIds] : undefined,
      regionExposure: actor.regionExposure ? { ...actor.regionExposure } : undefined,
    };
  }
  if (!ids.has(activeActorId)) throw new Error("Unknown initial combatant.");
  return {
    actors: map,
    turnOrder: actors.map(actor => actor.id),
    turn: 1,
    activeActorId,
    rules: { ...rules },
    turnBudget: emptyTurnBudget(),
    defenseUsesSinceTurn: {},
    phase: "decision",
    pending: null,
    pendingCounter: null,
    pendingProjectile: null,
    victorId: null,
  };
}

/** Domain-authoritative legal equipment options for humans and AI. */
export function getLegalEquipmentSwitches(
  state: EncounterState,
  catalog: CombatCatalog,
  actorId: CombatantId,
): readonly string[] {
  // A strike snapshots timing and interception geometry for the equipment
  // facing it. Preserve that loadout until its last hit resolves. This
  // restriction is specific to equipping, so the target can still strike.
  if (!mayAct(state, actorId) || state.pending?.defenderId === actorId ||
      state.threats?.some(p => p.defenderId === actorId)) return [];
  const actor = state.actors[actorId];
  if (!actor || actor.hp <= 0 || actor.status !== "ready" ||
      (!isContinuous(state) && actor.switchedOnTurn === state.turn)) return [];
  return actor.loadoutIds.filter(id => {
    const equipment = catalog.equipment[id];
    return id !== actor.equippedId && equipment !== undefined && !actor.lostIds?.includes(id);
  });
}

/** What the hands hold now, whatever put it there or took it away: its
 * weapons change hands in their own time, also while a blow is on its way
 * (which is timed against every defence it could have by then). `fists`:
 * nothing, or not ready yet. `lost`: which of its weapons lie on the ground. */
export function rearm(state: EncounterState, catalog: CombatCatalog, actorId: string, equipmentId: string,
  lost: readonly string[] = []): EncounterState {
  const actor = getActor(state, actorId);
  if (!catalog.equipment[equipmentId] || equipmentId !== "fists" && !actor.loadoutIds.includes(equipmentId)) {
    throw new Error("Not one of its weapons: " + equipmentId);
  }
  if (lost.some(id => !actor.loadoutIds.includes(id))) throw new Error("Not one of its weapons: " + lost.join(", "));
  return withActor(state, { ...actor, equippedId: equipmentId, lostIds: [...lost] });
}

export function equipCombatant(
  state: EncounterState,
  actorId: string,
  equipmentId: string,
  catalog: CombatCatalog,
): EncounterState {
  const actor = assertDecision(state, actorId);
  if (actor.equippedId === equipmentId) return state;
  if (!getLegalEquipmentSwitches(state, catalog, actorId).includes(equipmentId)) {
    throw new Error("Equipment switch unavailable: loadout, turn limit or Energy.");
  }
  return withActor(state, {
    ...actor, equippedId: equipmentId,
    switchedOnTurn: state.turn,
  });
}

/** Authoritative affordable-move query, shared by UI, scripted opponents and AI. */
/**
 * The attacks the actor may start at the target now. Phase C (continuous
 * flow): any ready actor (attackerId, by default the target's opponent),
 * no per-turn limits; a move on cooldown at `tick` is not offered, and the
 * weapon's plain attack stays legal when Energy cannot pay for it.
 */
export function getLegalAttackMoves(
  state: EncounterState,
  catalog: CombatCatalog,
  defenderId: CombatantId,
  distanceMeters: number,
  options: { readonly attackerId?: CombatantId; readonly tick?: number } = {},
): readonly string[] {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) return [];
  const attackerId = options.attackerId ?? attackerFor(state, defenderId);
  if (attackerId === undefined || !mayAct(state, attackerId)) return [];
  const actor = state.actors[attackerId];
  const defender = state.actors[defenderId];
  if (!actor || actor.hp <= 0 || actor.status !== "ready" ||
      !defender || defender.hp <= 0 || defender.id === actor.id) return [];
  const equipment = catalog.equipment[actor.equippedId];
  if (!equipment) return [];
  if (isContinuous(state)) {
    if ((actor.readyAtTick ?? 0) > (options.tick ?? Infinity)) return [];
    const plain = plainAttackId(catalog, state.rules, actor.equippedId);
    return equipment.attackMoveIds.filter(id => {
      const move = catalog.attacks[id];
      if (!move || distanceMeters > move.engageRangeMeters) return false;
      if (options.tick !== undefined && (actor.moveReadyAtTick?.[id] ?? 0) > options.tick) return false;
      return attackCost(state.rules, move, plain) <= actor.resource + 1e-9;
    });
  }
  if (state.turnBudget.actionsUsed >= state.rules.maxActionsPerTurn) return [];
  return equipment.attackMoveIds.filter(id => {
    const move = catalog.attacks[id];
    if (!move) return false;
    return move.resourceCost <= actor.resource &&
      (!move.turnPolicy?.firstActionOnly || (state.turnBudget.actionsUsed === 0 &&
        Object.keys(state.turnBudget.moveUses).length === 0)) &&
      distanceMeters <= move.engageRangeMeters &&
      (move.turnPolicy?.maxUsesPerTurn === undefined ||
        (state.turnBudget.moveUses[id] ?? 0) < move.turnPolicy.maxUsesPerTurn);
  });
}

/** A single commitment supplies the recovery for the entire blow, even
 * when another threat takes focus between hits. */
function recoveryTicks(state: EncounterState, scale=1): number {
  if(!Number.isFinite(scale)||scale<=0) throw new Error("Invalid recovery scale.");
  return Math.round((state.rules.continuous?.recoveryTicks ?? 0)*scale);
}

export interface QueueAttackInput {
  readonly recoveryScale?: number;
  readonly attackerId: string;
  readonly defenderId: string;
  readonly moveId: string;
  readonly distanceAtStartMeters: number;
  readonly startedTick: number;
  /** Difficulty, accessibility and status adjustments snapshotted when queued. */
  readonly reactionTiming?: TimingAdjustments;
  /** Stable desired target; never inferred to be the actual impacted region. */
  readonly intendedRegionId?: string | null;
  /** Pure snapshots supplied by a spatial adapter, optional for legacy matches. */
  readonly projectileGeometry?: ProjectileAttackGeometry;
  /**
   * C6.6: when each hit would land as the attack is performed (ticks after
   * its start, e.g. the swing of the animation that plays it). The rules
   * keep each within fairHitOffsets' bounds: never later than authored,
   * never so soon that a defence window would open before the strike shows.
   */
  readonly hitOffsetsTicks?: readonly number[];
  /** How long the first strike has already been shown as the attack starts
   * (ticks): a bow held at the draw is the warning, its arrow need not wait
   * after it is let go. */
  readonly shownTicks?: number;
  /**
   * C6.6 Phase 6b: when the attack's beat (its offensive timing target)
   * shows as performed (ticks after its start), e.g. a bow's release. Kept
   * before its first hit. Omitted, a retimed attack's beat keeps its share
   * of the time to its first hit: the beat always moves with the blow.
   */
  readonly offenseBeatOffsetTicks?: number;
  /**
   * C6.6 strike gesture: when the beat was already performed as the attack
   * is queued (a held draw let go: the release queues the shot), the tick
   * it was let go. Graded at once against the beat, which may then lie
   * before the attack's start (offenseBeatOffsetTicks <= 0: the draw).
   */
  readonly offenseInputTick?: number;
}

/**
 * C6.6: the hit times an attack may take. Each hit lands at most at its
 * authored offset, and at least its defender's widest defence window
 * (earlyTicks) after the strike shows (`shownTicks` before the attack's
 * start, or the previous hit): no blow is faster than it can be answered. `wanted`: the times the
 * performance asks for; the result is each clamped in turn.
 */
export function fairHitOffsets(state: EncounterState, input: Pick<QueueAttackInput,
  "defenderId" | "moveId" | "reactionTiming" | "shownTicks">, catalog: CombatCatalog,
  wanted: readonly number[]): number[] {
  const move = catalog.attacks[input.moveId];
  if (!move) throw new Error("Unknown attack move.");
  const authored: readonly AttackHitSpec[] = move.hits ??
    [{ id: "impact", offsetTicks: move.impactOffsetTicks }];
  if (wanted.length !== authored.length || wanted.some(t => !Number.isFinite(t)))
    throw new Error("Hit offsets must give one finite time per hit.");
  const shown = input.shownTicks ?? 0;
  if (!Number.isFinite(shown) || shown < 0) throw new Error("Invalid time shown.");
  const defender = getActor(state, input.defenderId);
  const defenseIds = defenseIdsOf(catalog, defender);
  let previous = 0;
  return authored.map((hit, i) => {
    const lead = Math.max(1, ...defenseIds.map(id => {
      const defense = catalog.defenses[id];
      return defense ? resolveEffectiveTiming(move, defense, catalog, input.reactionTiming ?? {}, hit).earlyTicks : 0;
    }));
    const floor = i ? previous + lead : Math.max(1, lead - shown);
    const t = Math.round(Math.max(floor, Math.min(hit.offsetTicks, wanted[i]!)));
    // An authored time already inside the floor stays as authored.
    previous = Math.min(t, Math.max(hit.offsetTicks, previous + 1));
    return previous;
  });
}

/**
 * An attack is pending until its authored contact tick.
 * Selecting a move does not deal damage, regardless of attacker identity.
 */
function payForAttack(state: EncounterState, catalog: CombatCatalog, attacker: EncounterActor,
  moveId: string, tick: number): EncounterState {
  const move = catalog.attacks[moveId]!;
  // Charge once at commitment, including attacks subsequently interrupted.
  const cooldown = attackCooldownTicks(state.rules, move);
  const paid: EncounterActor = {
    ...attacker,
    resource: Math.max(0, attacker.resource - attackCost(state.rules, move, plainAttackId(catalog, state.rules, attacker.equippedId))),
    ...(cooldown > 0 ? { moveReadyAtTick: { ...attacker.moveReadyAtTick, [move.id]: tick + cooldown } } : {}),
  };
  return withActor(state, paid);
}

export function queueAttack(
  state: EncounterState,
  input: QueueAttackInput,
  catalog: CombatCatalog,
): EncounterState {
  const attacker = assertDecision(state, input.attackerId);
  if (input.attackerId === input.defenderId) throw new Error("Self-targeting is not supported.");
  const defender = getActor(state, input.defenderId);
  if (defender.hp <= 0) throw new Error("Cannot target a defeated combatant.");
  if (!validTick(input.startedTick)) throw new Error("Invalid attack start tick.");
  assertDistance(input.distanceAtStartMeters);
  const move = catalog.attacks[input.moveId];
  if (!move || !getLegalAttackMoves(
    state, catalog, input.defenderId, input.distanceAtStartMeters,
    { attackerId: input.attackerId, tick: input.startedTick },
  ).includes(input.moveId)) {
    if (!isContinuous(state) && move?.turnPolicy?.maxUsesPerTurn !== undefined &&
        (state.turnBudget.moveUses[input.moveId] ?? 0) >= move.turnPolicy.maxUsesPerTurn) {
      throw new Error("Attack move has reached its per-turn use limit.");
    }
    throw new Error("Attack unavailable: equipment, Energy, range or action budget.");
  }
  const pending = buildPendingAttack(state, input, catalog);
  if (isContinuous(state)) {
    const next = payForAttack(state, catalog, attacker, move.id, input.startedTick);
    return {
      ...next,
      threats: state.pending ? [...(state.threats ?? []), state.pending] : state.threats ?? [],
      counterWindow: null,
      turnBudget: emptyTurnBudget(),
      phase: "reaction",
      pending,
    };
  }
  const next = withActor(state, { ...attacker, resource: attacker.resource - move.resourceCost });
  const window = state.counterWindow;
  return {
    ...next,
    // The attacker acting again closes an opening against it, unless the
    // opening is its own exposure (Phase 6b: an archer drawing within a
    // blade's reach stays open to it while it draws).
    counterWindow: window?.cause === "exposed" && window.againstId === input.attackerId ? window : null,
    turnBudget: recordAttackAction(next.turnBudget, move.id, pending.turnPolicy.freeAction),
    phase: "reaction",
    pending,
  };
}

/** The pending attack a move becomes when it starts (shared by a turn's
 * own attack and one taken through an opening). */
function buildPendingAttack(state: EncounterState, input: QueueAttackInput, catalog: CombatCatalog,
  opening?: PendingOpening): PendingAttack {
  const move = catalog.attacks[input.moveId];
  if (!move) throw new Error("Unknown attack move.");
  const defender = getActor(state, input.defenderId);
  if(input.projectileGeometry){
    validateTrajectory(input.projectileGeometry.incoming);
    validateTrajectory(input.projectileGeometry.attackerPosition);
  }
  const targeting = move.targeting ?? { mode: "actor" as const };
  const intendedRegionId = input.intendedRegionId ?? null;
  if (intendedRegionId !== null) {
    const anatomy = defender.anatomyId ? catalog.anatomies?.[defender.anatomyId] : undefined;
    if (targeting.mode !== "free_aim" || !anatomy?.regions[intendedRegionId] ||
        defender.regionExposure?.[intendedRegionId] === "hidden") {
      throw new Error("Invalid or hidden aimed region.");
    }
  }
  const policy = move.turnPolicy ?? { continuation: "end" as const };
  const adjustments = input.reactionTiming ?? {};
  validateTimingAdjustments(adjustments);
  const authoredHits: readonly AttackHitSpec[] = move.hits ??
    [{ id: "impact", offsetTicks: move.impactOffsetTicks }];
  if(input.recoveryScale!==undefined) recoveryTicks(state,input.recoveryScale);
  const fitted = input.hitOffsetsTicks ? fairHitOffsets(state, input, catalog, input.hitOffsetsTicks) : null;
  const rawHits: readonly AttackHitSpec[] = fitted ?
    authoredHits.map((hit, i) => ({ ...hit, offsetTicks: fitted[i]! })) : authoredHits;
  // (A weapon may change hands before the blow lands: rearm.)
  const defenseIds = [...new Set([defender.equippedId, ...defender.loadoutIds, "fists"]
    .flatMap(id => catalog.equipment[id] ? defenseIdsOf(catalog, { ...defender, equippedId: id }) : []))];
  const hits: PendingHit[] = rawHits.map(hit => {
    const impactTick = input.startedTick + hit.offsetTicks;
    if (!validTick(impactTick)) throw new Error("Invalid attack impact tick.");
    const timingByDefenseId: Record<string, ReturnType<typeof resolveEffectiveTiming>> = {};
    const interceptionWindows: Record<string, InterceptionWindow> = {};
    for (const defenseId of defenseIds) {
      const defense = catalog.defenses[defenseId];
      if (!defense) throw new Error("Equipped defense is absent from the catalog.");
      timingByDefenseId[defenseId] =
        resolveEffectiveTiming(move, defense, catalog, adjustments, hit);
      const flight = defense.projectileInterception?.flight;
      if (flight && input.projectileGeometry && move.delivery === "ranged_projectile") {
        const geometry = input.projectileGeometry;
        const incomingStart=geometry.incoming.kind==="ballistic"
          ? geometry.incoming.startTick : geometry.incoming.segments[0]!.startTick;
        const interval=clashInterval(incomingStart,impactTick);
        if(!interval)continue;
        const config: InterceptionMove = {
          minSpeed: flight.minSpeed, maxSpeed: flight.maxSpeed,
          releaseDelayTicks: flight.releaseDelayTicks,
          acceleration: flight.gravity,
          ...interval,
          continuationHorizonTicks: 900,
          targetRadiusMeters: flight.targetRadiusMeters,
          contactRadiusMeters: flight.contactRadiusMeters,
        };
        const earliestInput=Math.max(input.startedTick,
          incomingStart-flight.releaseDelayTicks);
        const latestInput=impactTick-flight.releaseDelayTicks-38;
        const window = earliestInput<=latestInput ? findInterceptionWindow({
          attackStartedTick: input.startedTick, attackImpactTick: impactTick,
          earliestInputTick: earliestInput,
          latestInputTick: latestInput,
          inputStepTicks: 6,
          base: {
            incoming: geometry.incoming,
            launchOrigin: geometry.defenderLaunchOrigin,
            targetAtTick: tick => sampleTrajectory(geometry.attackerPosition,tick).position,
            move: config,
          },
        }) : null;
        if (window) interceptionWindows[defenseId] = window;
      }
    }
    return {
      id: hit.id,
      impactTick,
      damageMultiplier: hit.damageMultiplier ?? 1,
      timingByDefenseId,
      ...(Object.keys(interceptionWindows).length ?
        { interceptionWindows } : {}),
    };
  });
  return {
    attackerId: input.attackerId,
    defenderId: input.defenderId,
    moveId: input.moveId,
    startedTick: input.startedTick,
    hitIndex: 0,
    ...(input.recoveryScale!==undefined?{recoveryScale:input.recoveryScale}:{}),
    hits,
    turnPolicy: { ...policy },
    targeting: { ...targeting },
    intendedRegionId,
    damageType: (move.damageType ?? "blunt") as DamageType,
    ...(input.projectileGeometry ? { projectileGeometry: input.projectileGeometry } : {}),
    ...(opening ? { opening } : {}),
    impactTick: hits[0]!.impactTick,
    // (An opening's attack is out of the turn's rhythm.)
    ...(move.offensiveTiming && !opening ? {offense:performedOffense(move,input,hits[0]!.impactTick-input.startedTick)}:{}),
  };
}

/** C6.6 Phase 6b: an attack's beat as it is performed (see
 * QueueAttackInput.offenseBeatOffsetTicks), before its first hit; a beat
 * performed before the attack was queued (a held draw) may lie before it. */
function offenseBeat(move: AttackSpec, input: QueueAttackInput, firstHitTicks: number): number {
  const authored = move.offensiveTiming!.targetOffsetTicks;
  const authoredFirst = move.hits?.[0]?.offsetTicks ?? move.impactOffsetTicks;
  const beat = input.offenseBeatOffsetTicks ??
    (firstHitTicks === authoredFirst ? authored : Math.round(authored * firstHitTicks / authoredFirst));
  if (!Number.isFinite(beat)) throw new Error("Invalid offensive beat.");
  // A held draw's beat is the draw's (it may lie before or after the shot
  // it queues: let go early, the beat had not come yet).
  if (input.offenseInputTick !== undefined)
    return Math.max(-MAX_DRAW_HOLD_TICKS, Math.min(MAX_DRAW_HOLD_TICKS, Math.round(beat)));
  return Math.max(0, Math.min(firstHitTicks - 1, Math.round(beat)));
}
/** How long before its attack a held beat (a draw) may lie (ticks). */
const MAX_DRAW_HOLD_TICKS = 60_000;
/** The attack's timing state as queued: open, or already graded when its
 * beat was performed before it (a held draw let go). */
function performedOffense(move: AttackSpec, input: QueueAttackInput, firstHitTicks: number): NonNullable<PendingAttack["offense"]> {
  const policy = {...move.offensiveTiming!, targetOffsetTicks: offenseBeat(move, input, firstHitTicks)};
  if (input.offenseInputTick === undefined) return {policy, grade: null, inputTick: null, connected: false};
  if (!validTick(input.offenseInputTick) || input.offenseInputTick > input.startedTick)
    throw new Error("A held beat is let go no later than its attack starts.");
  const grade = gradeOffense(input.offenseInputTick - (input.startedTick + policy.targetOffsetTicks), policy);
  return {policy, grade, inputTick: input.offenseInputTick, connected: false};
}

/** Capture a single committed attack timing input. Immutable, domain authoritative. */
export function captureOffensiveTiming(
  state:EncounterState,attackerId:string,inputTick:number,
  /** C6.6 strike gesture: a release is the one chance: too early or too
   * late is graded a miss (consumed) instead of refused. */
  options:{readonly final?:boolean}={},
):{state:EncounterState;grade:OffenseGrade} {
  const pending=state.pending;
  if(!pending||state.phase!=="reaction"||pending.attackerId!==attackerId||
      !pending.offense||pending.offense.inputTick!==null) {
    throw new Error("Offensive timing unavailable or already used.");
  }
  if(!validTick(inputTick)||inputTick<pending.startedTick||inputTick>=pending.impactTick)
    throw new Error("Offensive timing input outside the active attack.");
  const target=pending.startedTick+pending.offense.policy.targetOffsetTicks;
  const offset=inputTick-target;
  // Reject premature input without consuming the one chance; late presses never
  // earn an unintended second opportunity after the authored cue passes.
  if(!options.final&&offset < -pending.offense.policy.goodWindowTicks-150)
    throw new Error("Offensive timing input too early.");
  if(!options.final&&offset > pending.offense.policy.goodWindowTicks)
    throw new Error("Offensive timing input too late.");
  const grade=gradeOffense(offset,pending.offense.policy);
  return {grade,state:{...state,pending:{...pending,
    offense:{...pending.offense,grade,inputTick},
  }}};
}

function permittedTechniques(
  delivery: AttackDelivery,
  policy?: ReactionPolicyOverride,
): ReadonlySet<ReactionTechnique> {
  const defaults = DEFAULT_BY_DELIVERY[delivery];
  let result: Set<ReactionTechnique>;
  switch (policy?.mode ?? "inherit") {
    case "replace":
      result = new Set(policy?.allow ?? []);
      break;
    case "extend":
      result = new Set([...defaults, ...(policy?.allow ?? [])]);
      break;
    case "inherit":
      result = policy?.allow ? new Set(defaults.filter(item => policy.allow!.includes(item))) : new Set(defaults);
      break;
  }
  for (const item of policy?.deny ?? []) result.delete(item);
  return result;
}

/** One legality query for controllers, UI, and future AI policies. */
export function getLegalReactions(
  state: EncounterState,
  catalog: CombatCatalog,
): readonly ReactionOption[] {
  const pending = state.pending;
  if (!pending || state.phase !== "reaction") return [];
  const defender = getActor(state, pending.defenderId);
  if (defender.hp <= 0 || defender.status !== "ready") return [];
  const weapon = catalog.equipment[defender.equippedId];
  const attack = catalog.attacks[pending.moveId];
  if (!weapon || !attack) throw new Error("Pending attack references invalid content.");
  const permitted = permittedTechniques(attack.delivery, attack.reactionPolicy);
  if (isContinuous(state) && (state.threats?.some(p => p.attackerId === defender.id) ||
      (defender.readyAtTick ?? 0) > pending.impactTick)) return [];
  const uses = state.defenseUsesSinceTurn[defender.id] ?? 0;
  return defenseIdsOf(catalog, defender).flatMap(moveId => {
    const move = catalog.defenses[moveId];
    if (!move) throw new Error("Unknown equipped reaction move.");
    const cost = isContinuous(state) ? (move.technique === "projectile_intercept" ? move.resourceCost : 0)
      : uses === 0 ? 0 : move.resourceCost;
    const denied = attack.reactionPolicy?.deny?.includes(move.technique) ?? false;
    const hasException = move.grantsAgainst?.includes(attack.delivery) &&
      attack.reactionPolicy?.mode !== "replace";
    if (denied || (!permitted.has(move.technique) && !hasException) ||
        defender.resource < cost ||
        (defender.cooldownUntilTurn[move.id] ?? 0) > state.turn) return [];
    const hit = pending.hits[pending.hitIndex];
    const timing = hit?.timingByDefenseId[move.id];
    if (!timing) throw new Error("Missing snapshotted timing for equipped reaction.");
    const clash = move.technique === "projectile_intercept" && attack.delivery === "ranged_projectile"
      ? move.projectileInterception : undefined;
    const computedWindow = clash?.flight && pending.projectileGeometry
      ? hit?.interceptionWindows?.[move.id] : undefined;
    if (clash?.flight && pending.projectileGeometry && !computedWindow) return [];
    const targetTick = computedWindow?.recommendedTick ??
      hit!.impactTick - (clash?.launchLeadTicks ??
        (attack.delivery !== "ranged_projectile"
          ? Math.round((move.meleeClearanceTicks ?? 0) * (move.technique === "dodge" ? weapon.evadeClearanceShare ?? 1 : 1))
          : move.rangedClearanceTicks ?? 0));
    const recommendedPlan = computedWindow && clash?.flight && pending.projectileGeometry
      ? solveInterceptionPlan(pending, move, targetTick, hit!.impactTick)
      : null;
    const clashTick = recommendedPlan?.clashTick ??
      hit!.impactTick - (clash?.clashLeadTicks ?? 0);
    if (clash && (targetTick < pending.startedTick || clashTick <= targetTick)) return [];
    const effectiveTiming = computedWindow ? {
      ...timing,
      earlyTicks: targetTick-computedWindow.firstTick,
      lateTicks: computedWindow.lastTick-targetTick,
      perfectTicks: Math.max(0,Math.min(
        targetTick-computedWindow.perfectStartTick,
        computedWindow.perfectEndTick-targetTick,
      )),
      goodTicks: Math.max(0,Math.min(70,
        Math.max(targetTick-computedWindow.firstTick,
          computedWindow.lastTick-targetTick))),
    } : timing;
    return [{
      moveId: move.id,
      technique: move.technique,
      resourceCost: cost,
      timingProfileId: timing.sourceProfileId,
      timing: effectiveTiming,
      targetTick,
      clashTick,
      ...(computedWindow ? {feasibleWindow:computedWindow} : {}),
      outcomeProfileId: move.outcomeProfileId,
    }];
  });
}

// A valid short flight can have no time left for a countershot.
// Keep the attack and the other defenses intact in that case.
function clashInterval(start:number,impact:number){
  const earliestClashTick=start+18,latestClashTick=impact-30;
  return earliestClashTick<=latestClashTick?{earliestClashTick,latestClashTick}:null;
}

/** Shared by the core, browser and AI: exact planning for a committed input tick. */
function solveInterceptionPlan(
  pending: NonNullable<EncounterState["pending"]>,
  move: NonNullable<CombatCatalog["defenses"][string]>,
  inputTick: number,
  impactTick: number,
): InterceptionPlan | null {
  const spec=move.projectileInterception?.flight;
  const geometry=pending.projectileGeometry;
  if(!spec||!geometry)return null;
  const incomingStart=geometry.incoming.kind==="ballistic"
    ? geometry.incoming.startTick : geometry.incoming.segments[0]!.startTick;
  const interval=clashInterval(incomingStart,impactTick);
  if(!interval)return null;
  return planInterception({
    incoming:geometry.incoming,inputTick,
    launchOrigin:geometry.defenderLaunchOrigin,
    targetAtTick: tick=>sampleTrajectory(geometry.attackerPosition,tick).position,
    move:{
      minSpeed:spec.minSpeed,maxSpeed:spec.maxSpeed,
      acceleration:spec.gravity,releaseDelayTicks:spec.releaseDelayTicks,
      ...interval,
      continuationHorizonTicks:900,
      contactRadiusMeters:spec.contactRadiusMeters,
      targetRadiusMeters:spec.targetRadiusMeters,
    },
  });
}
export function getInterceptionPlan(
  state: EncounterState,catalog:CombatCatalog,
  defenseMoveId:string,inputTick:number,
): InterceptionPlan|null {
  const pending=state.pending;
  const move=catalog.defenses[defenseMoveId];
  if(!pending||!move?.projectileInterception?.flight ||
    !pending.projectileGeometry)return null;
  const option=getLegalReactions(state,catalog).find(x=>x.moveId===defenseMoveId);
  if(!option?.feasibleWindow||inputTick<option.feasibleWindow.firstTick||
     inputTick>option.feasibleWindow.lastTick)return null;
  return solveInterceptionPlan(pending,move,inputTick,pending.impactTick);
}

export interface ResolveReactionInput {
  /** Would this path have touched the body where the dodge began? */
  readonly dodgeThreat?: boolean;
  /** Measured interception of a projectile by a held guard. */
  readonly arrowGuard?: boolean;
  /** The arrow met a shield the defender carries before its body: blocked,
   * whatever the defender chose, or did not. */
  readonly shieldStop?: boolean;
  readonly meleeContest?: MeleeContest;
  readonly defenderId: CombatantId;
  /** Optional stale-event guard for delayed animation/network adapters. */
  readonly hitId?: string;
  readonly defenseMoveId: string | null;
  readonly reactionTick: number | null;
  readonly resolvedTick: number;
  readonly distanceAtImpactMeters: number;
  /** Omitted = existing actor-targeted behavior (default region). Null = spatial miss. */
  readonly actualRegionId?: string | null;
  /** Explicit projectile/weapon contact outcome from the spatial adapter. */
  readonly contact?: boolean;
  /** Authoritative first swept contact: only legal for ranged contact=true. */
  readonly contactTick?: number;
  /** Phase 3: why a melee blow made no contact (with contact=false). */
  readonly missReason?: MeleeMissReason;
  /** How much of the move's damage this contact does (0..3]: the weapon it
   * was struck with, who swung it and who it struck, as measured. */
  readonly contactShare?: number;
  /** How the weapon in hand hurts, where that is not the move's own way. */
  readonly contactType?: DamageType;
}

function nextLivingActor(state: EncounterState, currentId: string, actors: Readonly<Record<string, EncounterActor>>): string {
  const order = state.turnOrder;
  const start = order.indexOf(currentId);
  for (let step = 1; step <= order.length; step++) {
    const id = order[(start + step) % order.length]!;
    const actor = actors[id];
    if (actor && actor.hp > 0 && actor.status === "ready") return id;
  }
  // Do not deadlock if the only living actor is stunned; statuses need a separate scheduler in v0.4-B.
  return currentId;
}

/**
 * Explicit turn completion is needed when an actor chooses not to spend all
 * of its possible actions. A move cannot be abandoned midway through impact.
 */
export function endTurn(
  state: EncounterState,
  actorId: CombatantId,
): EncounterState {
  if (isContinuous(state)) throw new Error("There are no turns to end in the continuous flow.");
  assertDecision(state, actorId);
  const nextId = nextLivingActor(state, actorId, state.actors);
  return transitionTurn(state, state.actors, nextId);
}

/** C6.6 Phase 5: how long a counter window stays open, by its cause (ticks). */
export const COUNTER_WINDOW_TICKS = { bind: 700, dodge: 700, parry: 700, missed: 550, exposed: 1800, unbalanced: 900 } as const;
/** A taken window's counter deals this share of the weapon's riposte damage
 * (a perfect parry's automatic riposte deals it all), or of the opening
 * attack's own (Phase 6b; an exposed archer is struck in full). */
export const COUNTER_WINDOW_DAMAGE_SHARE = { bind: .7, dodge: .6, parry: .7, missed: .5, exposed: 1, unbalanced: .8 } as const;
/** A taken window's counter lunges in up to this far past its reach (m):
 * a riposte from a dodge steps back in. */
export const COUNTER_WINDOW_LUNGE_METERS = .8;
/** C6.6 Phase 6b: how many openings deep an answer may go. A fault's
 * opening is 1 deep, an exposed archer's 0: its strike, missed or dodged,
 * may still be answered (1); an answer to an answer is the last. */
export const OPENING_CHAIN_LIMIT = 1;
/** C6.6 Phase 6b: exposed openings in one turn: when it starts within
 * reach, and once more when it steps into reach. */
export const EXPOSED_OPENINGS_PER_TURN = 2;
function openingCause(technique: string | null, grade: string, evaded: boolean,
  missed: boolean): OpeningCause | null {
  if (technique === "dodge") return evaded && (grade === "perfect" || grade === "good") ? "dodge" : null;
  if (technique === "weapon_deflect") return grade === "good" ? "parry" : null;
  if (!technique) return missed ? "missed" : null;
  return null;
}
/** C6.6 6c: the secondary effects a landed blow has on the region it struck. */
export function moveEffects(catalog: CombatCatalog, moveId: string, regionId: string | null,
  damage: number): readonly MoveEffectSpec[] {
  if (!(damage > 0)) return [];
  return (catalog.attacks[moveId]?.secondaryEffects ?? []).filter(e =>
    !e.regions?.length || (regionId !== null && e.regions.includes(regionId)));
}
/** Whether these effects leave the body open to a follow-up. */
export const opensFollowUp = (effects: readonly MoveEffectSpec[]): boolean =>
  effects.some(e => e.kind === "stagger" || e.kind === "off_balance");
/** The melee counter the defender's equipped weapon can strike with. */
function weaponCounterId(state: EncounterState, catalog: CombatCatalog, actorId: string): string | null {
  const actor = state.actors[actorId];
  const ids = actor ? defenseIdsOf(catalog, actor) : [];
  for (const id of ids) {
    const counterId = catalog.defenses[id]?.perfectCounterId;
    if (counterId && catalog.counters?.[counterId]?.delivery === "melee_contact") return counterId;
  }
  return null;
}
/** Winning the leverage contest creates one opportunity. The ensuing
 * strike still has to reach its target during its own active frames. */
export function openBindWindow(state:EncounterState,catalog:CombatCatalog,actorId:string,againstId:string,tick:number):EncounterState{
  if(!isContinuous(state)||state.phase!=="decision"||state.pending||state.threats?.length||
    state.pendingProjectile||state.pendingCounter||actorId===againstId||!validTick(tick)||
    (state.actors[actorId]?.hp??0)<=0||(state.actors[againstId]?.hp??0)<=0||
    (state.counterWindow&&state.counterWindow.closesTick>=tick))return state;
  const counterId=weaponCounterId(state,catalog,actorId);
  if(!counterId)return state;
  return {...state,counterWindow:{actorId,againstId,counterId,cause:"bind",chain:1,
    opensTick:tick,closesTick:tick+COUNTER_WINDOW_TICKS.bind}};
}
/**
 * C6.6 Phase 6b: how an actor takes an opening of this cause: with its
 * weapon's opening attack (EquipmentSpec.openingAttackIds), or, against a
 * melee blow, its parry's automatic counter (as before). Null: it cannot.
 */
export function openingCounterFor(state: EncounterState, catalog: CombatCatalog, actorId: string,
  cause: OpeningCause, against: AttackDelivery | null): {counterId: string; attackId?: string} | null {
  const actor = state.actors[actorId];
  const own = actor ? catalog.equipment[actor.equippedId]?.openingAttackIds : undefined;
  // 6c: a follow-up on an unbalanced body is taken, failing its own, with
  // the weapon's quickest blow (the one that strikes an exposed archer).
  const attackId = own?.[cause] ?? (cause === "unbalanced" ? own?.exposed : undefined);
  if (attackId && catalog.attacks[attackId]) return {counterId: attackId, attackId};
  if (cause === "unbalanced") return null;
  if (against !== "melee_contact") return null;
  const counterId = weaponCounterId(state, catalog, actorId);
  return counterId ? {counterId} : null;
}
/** How far an opening can be taken from (m): its attack's or counter's reach. */
function openingReach(catalog: CombatCatalog, window: CounterWindow): {min: number; max: number} {
  const attack = window.attackId ? catalog.attacks[window.attackId] : undefined;
  if (attack) return {min: attack.openingMinRangeMeters ?? 0,
    max: attack.reachMeters + (attack.delivery === "melee_contact" ? COUNTER_WINDOW_LUNGE_METERS : 0)};
  const counter = catalog.counters?.[window.counterId];
  return {min: 0, max: (counter?.reachMeters ?? MELEE_COUNTER_REACH_METERS) + COUNTER_WINDOW_LUNGE_METERS};
}
/** The tick an interrupted shot's arrow leaves (it cannot be interrupted after). */
function releaseTick(pending: PendingAttack): number | null {
  const path = pending.projectileGeometry?.incoming;
  return !path ? null : path.kind === "ballistic" ? path.startTick : path.segments[0]!.startTick;
}
/** Why a counter window cannot be taken now, or null when it can. */
export function counterWindowRefusal(state: EncounterState, catalog: CombatCatalog, actorId: string,
  tick: number, distanceMeters: number): "none" | "closed" | "busy" | "out_of_reach" | "too_close" | null {
  const window = state.counterWindow;
  if (!window || window.actorId !== actorId) return "none";
  if (tick < window.opensTick || tick > window.closesTick) return "closed";
  if (state.phase === "complete" || state.pendingCounter || state.pendingProjectile) return "busy";
  if (isContinuous(state) && window.attackId) {
    const actor = getActor(state, actorId);
    const move = catalog.attacks[window.attackId]!;
    if (state.threats?.length || (actor.moveReadyAtTick?.[move.id] ?? 0) > tick ||
        attackCost(state.rules, move, plainAttackId(catalog, state.rules, actor.equippedId)) > actor.resource + 1e-9) return "busy";
  }
  // An exposed archer may be struck while it draws, until its arrow leaves.
  if (state.pending) {
    const release = window.cause === "exposed" && state.pending.attackerId === window.againstId
      ? releaseTick(state.pending) : null;
    if (release === null || tick >= release) return "busy";
  }
  const reach = openingReach(catalog, window);
  if (distanceMeters > reach.max + 0.0001) return "out_of_reach";
  if (distanceMeters < reach.min - 0.0001) return "too_close";
  return null;
}
/**
 * C6.6 6c: a fighter's own opening opens later, at `opensTick`, keeping its
 * length (an archer's counter after an escape roll opens as it comes up,
 * not while it is still rolling). Only later, never earlier; another
 * fighter's window is left as it is.
 */
export function deferCounterWindow(state: EncounterState, actorId: string, opensTick: number): EncounterState {
  const window = state.counterWindow;
  if (!window || window.actorId !== actorId || !validTick(opensTick) || opensTick <= window.opensTick) return state;
  const shift = Math.floor(opensTick) - window.opensTick;
  return {...state, counterWindow: {...window, opensTick: window.opensTick + shift, closesTick: window.closesTick + shift}};
}
/** C6.6 Phase 5: the defender takes its opening; the counter resolves on its own impact like a riposte. */
export function takeCounterWindow(state: EncounterState, catalog: CombatCatalog, actorId: string,
  tick: number, distanceMeters: number): EncounterState {
  const refusal = counterWindowRefusal(state, catalog, actorId, tick, distanceMeters);
  if (refusal) throw new Error("Counter window cannot be taken: " + refusal + ".");
  const window = state.counterWindow!;
  if (window.attackId) throw new Error("This opening is taken with an attack (queueOpeningAttack).");
  const counter = catalog.counters![window.counterId]!;
  return { ...state, counterWindow: null, pendingCounter: {
    id: counter.id, attackerId: actorId, defenderId: window.againstId,
    startedTick: tick, impactTick: tick + counter.impactOffsetTicks,
    damage: Math.max(1, Math.round(counter.damage * COUNTER_WINDOW_DAMAGE_SHARE[window.cause])),
    damageType: counter.damageType, delivery: counter.delivery,
    presentation: counter.presentation,
  } };
}
/**
 * C6.6 Phase 6b: the defender takes its opening with its weapon's opening
 * attack: a real attack, out of turn, that flies or swings like any other
 * (and may be defended). It costs nothing and uses none of the turn; the
 * turn it interrupts resumes after it. An exposed archer struck while it
 * draws loses that shot (its Energy is given back).
 */
export function queueOpeningAttack(state: EncounterState, catalog: CombatCatalog,
  input: Omit<QueueAttackInput, "moveId" | "defenderId">): EncounterState {
  const refusal = counterWindowRefusal(state, catalog, input.attackerId, input.startedTick,
    input.distanceAtStartMeters);
  if (refusal) throw new Error("Counter window cannot be taken: " + refusal + ".");
  const window = state.counterWindow!;
  if (!window.attackId) throw new Error("This opening is taken with its automatic counter (takeCounterWindow).");
  const attacker = getActor(state, input.attackerId);
  if (attacker.hp <= 0 || getActor(state, window.againstId).hp <= 0) throw new Error("Opening combatants must be alive.");
  const pending = buildPendingAttack(state, {...input, moveId: window.attackId, defenderId: window.againstId}, catalog,
    {cause: window.cause, damageShare: COUNTER_WINDOW_DAMAGE_SHARE[window.cause], chain: window.chain ?? 0});
  if (isContinuous(state)) {
    const paid = payForAttack(state, catalog, attacker, window.attackId, input.startedTick);
    return {...paid, counterWindow: null, phase: "reaction", pending};
  }
  // Only legacy turn encounters refund interrupted shots.
  const interrupted = state.pending;
  const refunded = interrupted ? withActor(state, {...getActor(state, interrupted.attackerId),
    resource: Math.min(getActor(state, interrupted.attackerId).maxResource,
      getActor(state, interrupted.attackerId).resource + (catalog.attacks[interrupted.moveId]?.resourceCost ?? 0))}) : state;
  return {...refunded, counterWindow: null, phase: "reaction", pending};
}
/** C6.6 Phase 6b: how near an actor must be to strike an exposed archer
 * (m), or null when its weapon has no exposed opening attack. */
export function exposedReach(state: EncounterState, catalog: CombatCatalog, actorId: string): {min: number; max: number; attackId: string} | null {
  const counter = openingCounterFor(state, catalog, actorId, "exposed", null);
  if (!counter?.attackId) return null;
  const reach = openingReach(catalog, {actorId, againstId: actorId, counterId: counter.counterId,
    attackId: counter.attackId, cause: "exposed", opensTick: 0, closesTick: 0});
  return reach ? {...reach, attackId: counter.attackId} : null;
}
/**
 * C6.6 Phase 6b: an archer taking its turn within a blade's reach is
 * exposed: the blade may strike it out of turn (an opening, "exposed"),
 * when its turn starts within reach and once more when it steps into reach
 * (EXPOSED_OPENINGS_PER_TURN). The caller (which knows where the bodies
 * stand) offers it; the rules decide. Unchanged state when not eligible.
 */
export function openExposedWindow(state: EncounterState, catalog: CombatCatalog, actorId: string,
  tick: number, distanceMeters: number): EncounterState {
  const offer = exposedOffer(state, catalog, actorId, tick, distanceMeters);
  if (typeof offer === "string") return state;
  const given = state.exposedOpenings?.turn === state.turn ? state.exposedOpenings.count : 0;
  return {...state, counterWindow: offer, exposedOpenings: {turn: state.turn, count: given + 1}};
}

/** The exposed window openExposedWindow would open, or why it would not. */
export function exposedOffer(state: EncounterState, catalog: CombatCatalog, actorId: string,
  tick: number, distanceMeters: number): CounterWindow | string {
  // Phase C: with no turns, the exposure is the archer's live shot (with
  // none, the blade may simply attack).
  const archerId = isContinuous(state) ? state.pending?.attackerId ?? "" : state.activeActorId;
  if (isContinuous(state) && !state.pending) return "no shot is live";
  if (actorId === archerId) return "its own turn";
  if (state.phase === "complete") return "the fight is over";
  if (state.counterWindow || state.pendingCounter) return "another opening is open";
  if (state.pendingProjectile) return "an arrow is in flight";
  if (!validTick(tick)) return "invalid tick";
  const actor = state.actors[actorId], archer = state.actors[archerId];
  if (!actor || !archer || actor.hp <= 0 || archer.hp <= 0) return "a fighter is down";
  if (actor.status !== "ready") return `it is ${actor.status}`;
  const archerWeapon = catalog.equipment[archer.equippedId];
  const ranged = !!archerWeapon?.attackMoveIds.length &&
    archerWeapon.attackMoveIds.every(id => catalog.attacks[id]?.delivery === "ranged_projectile");
  if (!ranged) return "the turn's fighter is not an archer";
  if (state.pending && (state.pending.attackerId !== archerId || (releaseTick(state.pending) ?? -1) <= tick))
    return "the shot is already loosed";
  const given = state.exposedOpenings?.turn === state.turn ? state.exposedOpenings.count : 0;
  if (given >= EXPOSED_OPENINGS_PER_TURN) return `the turn's ${EXPOSED_OPENINGS_PER_TURN} openings are spent`;
  const counter = openingCounterFor(state, catalog, actorId, "exposed", null);
  if (!counter?.attackId) return "no opening attack";
  const window: CounterWindow = {actorId, againstId: archerId, counterId: counter.counterId, attackId: counter.attackId,
    cause: "exposed", chain: 0, opensTick: tick, closesTick: tick + COUNTER_WINDOW_TICKS.exposed};
  const reach = openingReach(catalog, window);
  if (distanceMeters > reach.max || distanceMeters < reach.min)
    return `out of reach (${distanceMeters.toFixed(2)} m, reach ${reach.min.toFixed(2)}-${reach.max.toFixed(2)})`;
  return window;
}

/** Authored perfect-reaction counter selected by the incoming and defensive moves. */
/** How far a melee counter reaches when its spec names no reach (m). */
export const MELEE_COUNTER_REACH_METERS = 2.2;
/**
 * C6.6 Phase 4: an arrow's flight is planned to end at the aimed point, but
 * the arrow flies on; a body that swayed just behind that point is met a
 * few ticks after the planned impact. Contact up to this many ticks late is
 * accepted (20 ticks: ~0.9 m at 45 m/s); a later one is not a hit of this
 * shot.
 */
export const RANGED_CONTACT_LATE_TICKS = 20;
/** C6.6: a blow whose posed geometry touched the defender (contact true)
 * is in reach up to this far past the move's nominal reach (m): bodies of
 * different sizes reach different distances (a tall fighter's kick touched
 * at 1.50 m and was refused by the nominal 1.30). Beyond it, never. */
export const CONTACT_REACH_SLACK_METERS = 0.5;

function selectPerfectCounter(
  state: EncounterState, catalog: CombatCatalog, defenseMoveId: string,
  incomingMoveId: string, startedTick: number, distanceMeters: number,
): PendingCounter | null {
  const incoming = catalog.attacks[incomingMoveId];
  const defense = catalog.defenses[defenseMoveId];
  if (!incoming || !defense || incoming.counterPolicy?.mode === "deny") return null;
  const counterId = incoming.counterPolicy?.mode === "override"
    ? incoming.counterPolicy.counterId : defense.perfectCounterId;
  if (!counterId) return null;
  const counter = catalog.counters?.[counterId];
  if (!counter) throw new Error("Perfect counter references missing authored move.");
  // The defender's own weapon must reach: the incoming move's reach (an
  // arrow's 36 m) says nothing about whether a sword can answer it.
  if (counter.delivery === "melee_contact" &&
      distanceMeters > (counter.reachMeters ?? MELEE_COUNTER_REACH_METERS) + 0.0001) return null;
  const pending = state.pending!;
  return {
    id: counter.id,
    attackerId: pending.defenderId,
    defenderId: pending.attackerId,
    startedTick,
    impactTick: startedTick + counter.impactOffsetTicks,
    damage: counter.damage,
    damageType: counter.damageType,
    delivery: counter.delivery,
    presentation: counter.presentation,
  };
}

/**
 * Exactly one reaction-generated counter, resolved on its own authored impact.
 * Counters are not new attack actions and cannot be countered recursively.
 */
export function resolveCounter(
  state: EncounterState,
  resolvedTick: number,
  catalog: CombatCatalog,
  /** A real-time miss has no struck region. Only abstract encounters use the default. */
  impact: {actualRegionId:string|null;share?:number;damageType?:DamageType} | "legacy",
): CounterResolution {
  const pending = state.pendingCounter;
  if (!pending) throw new Error("No pending counter.");
  if (!validTick(resolvedTick) || resolvedTick < pending.impactTick) {
    throw new Error("Counter cannot resolve before its impact.");
  }
  const attacker = getActor(state, pending.attackerId);
  const defender = getActor(state, pending.defenderId);
  if (attacker.hp <= 0 || defender.hp <= 0) throw new Error("Counter combatants must be alive.");
  if (!catalog.counters?.[pending.id]) throw new Error("Missing counter definition.");
  const breakdown = resolveRegionDamage({
    attackerId: attacker.id,
    defender,
    moveId: pending.id,
    hitId: "counter-impact",
    baseDamage: pending.damage*(impact==="legacy"?1:impact.share??1),
    damageType: (impact==="legacy"?undefined:impact.damageType) ?? pending.damageType,
    targeting: { mode: "actor" },
    intendedRegionId: null,
    actualRegionId: impact==="legacy"?resolveDefaultRegion(defender,catalog):impact.actualRegionId,
    reactionMultiplier: 1,
    inReach: true,
    contact: impact==="legacy"||impact.actualRegionId!==null,
  }, catalog);
  const updatedDefender = { ...defender, hp: defender.hp - breakdown.finalDamage };
  const actors = { ...state.actors, [defender.id]: updatedDefender };
  if(isContinuous(state)&&pending.recoveryScale!==undefined){
    actors[attacker.id]={...attacker,readyAtTick:Math.max(attacker.readyAtTick??0,
      resolvedTick+recoveryTicks(state,pending.recoveryScale))};
  }
  const remaining = Object.values(actors).filter(actor => actor.hp > 0);
  const complete = remaining.length <= 1;
  return {
    state: {
      ...state, actors, pendingCounter: null,
      phase: complete ? "complete" : state.phase,
      victorId: complete ? remaining[0]?.id ?? null : state.victorId,
      activeActorId: complete ? remaining[0]?.id ?? attacker.id : state.activeActorId,
    },
    outcome: {
      counterId: pending.id,
      attackerId: attacker.id,
      defenderId: defender.id,
      damage: breakdown.finalDamage,
      breakdown,
    },
  };
}

/**
 * Apply damage only when a surviving projectile reaches a combatant.
 * Projectile identity is retained from launch through clash to final impact.
 */
export function resolveProjectileContinuation(
  state: EncounterState,
  input: {
    readonly projectileId: string;
    readonly resolvedTick: number;
    readonly actualRegionId?: string | null;
    readonly contact?: boolean;
    readonly distanceAtImpactMeters: number;
    /** First swept body contact; may precede planned arrival. */
    readonly contactTick?: number;
  },
  catalog: CombatCatalog,
): ProjectileContinuationResolution {
  const pending = state.pendingProjectile;
  if (!pending || pending.projectileId !== input.projectileId) {
    throw new Error("No matching surviving projectile.");
  }
  const gate=input.contactTick ?? pending.impactTick;
  if(input.contactTick!==undefined &&
     (!validTick(input.contactTick) || input.contact!==true ||
      input.contactTick<pending.startedTick || input.contactTick>pending.impactTick)){
    throw new Error("Invalid surviving projectile contact timestamp.");
  }
  if (!validTick(input.resolvedTick) || input.resolvedTick < gate) {
    throw new Error("Surviving projectile has not reached contact or expiry.");
  }
  assertDistance(input.distanceAtImpactMeters);
  const attacker = getActor(state, pending.attackerId);
  const defender = getActor(state, pending.defenderId);
  if (attacker.hp <= 0 || defender.hp <= 0) throw new Error("Projectile combatant defeated.");
  if (pending.targeting.mode === "free_aim" && pending.intendedRegionId !== null &&
      input.actualRegionId === undefined) {
    throw new Error("Free-aim survivor requires an authoritative impact result.");
  }
  const actualRegionId = input.actualRegionId === undefined
    ? resolveDefaultRegion(defender, catalog) : input.actualRegionId;
  const damage = resolveRegionDamage({
    attackerId: attacker.id, defender, moveId: pending.moveId,
    hitId: "survivor:" + pending.projectileId,
    baseDamage: pending.damage, damageType: pending.damageType,
    targeting: pending.targeting, intendedRegionId: pending.intendedRegionId,
    actualRegionId, reactionMultiplier: 1,
    inReach: input.distanceAtImpactMeters <=
      (pending.source === "incoming"
        ? catalog.attacks[pending.moveId]?.reachMeters ?? 36 : 36),
    contact: input.contact !== false,
  }, catalog);
  const actors = {
    ...state.actors,
    [defender.id]: { ...defender, hp: defender.hp - damage.finalDamage },
  };
  const alive = Object.values(actors).filter(actor => actor.hp > 0);
  const complete = alive.length <= 1;
  return {
    state: {
      ...state, actors, pendingProjectile: null,
      phase: complete ? "complete" : state.phase,
      victorId: complete ? alive[0]?.id ?? null : state.victorId,
      activeActorId: complete ? alive[0]?.id ?? attacker.id : state.activeActorId,
    },
    outcome: {
      projectileId: pending.projectileId, source: pending.source,
      attackerId: attacker.id, defenderId: defender.id,
      damage: damage.finalDamage, breakdown: damage,
      contact: input.contact !== false,
    },
  };
}

/** Harm that is nobody's blow (a fall): the same for any combatant, and it
 * can end the encounter. */
export function sufferHarm(state: EncounterState, actorId: string, damage: number): EncounterState {
  const actor = state.actors[actorId], harm = Math.round(damage);
  if (!actor || !(harm > 0) || actor.hp <= 0 || state.phase === "complete") return state;
  const actors = { ...state.actors, [actorId]: { ...actor, hp: Math.max(0, actor.hp - harm) } };
  const alive = Object.values(actors).filter(a => a.hp > 0);
  if (alive.length > 1) return { ...state, actors };
  return { ...state, actors, phase: "complete", pending: null, ...(state.threats ? { threats: [] } : {}), counterWindow: null, pendingCounter: null,
    pendingProjectile: null, victorId: alive[0]?.id ?? null, activeActorId: alive[0]?.id ?? actorId };
}

/**
 * Exactly one authoritative impact, with no user/AI branching.
 * The caller supplies observed distance and input timestamp; the domain
 * validates them against move reach, timing and equipped capabilities.
 */
export function focusThreat(state: EncounterState, attack: PendingAttack): EncounterState {
  if (state.pending === attack) return state;
  if (!state.threats?.includes(attack)) throw new Error("Stale threat");
  const threats = state.threats.filter(p => p !== attack);
  if (state.pending) threats.push(state.pending);
  return {...state, pending: attack, threats, phase: "reaction"};
}

export function resolveReaction(
  state: EncounterState,
  input: ResolveReactionInput,
  catalog: CombatCatalog,
  classifyInterruption?: (hit: DamageBreakdown, strike: PendingAttack, tick: number) => StrikeInterruption["weight"],
): ReactionResolution {
  if (state.pending?.defenderId !== input.defenderId && state.threats?.length) {
    const match = state.threats.find(p => p.defenderId === input.defenderId);
    if (match) state = focusThreat(state, match);
  }
  const pending = state.pending;
  if (!pending || state.phase !== "reaction") throw new Error("No pending reaction.");
  if (pending.defenderId !== input.defenderId) throw new Error("Wrong defending combatant.");
  const hit = pending.hits[pending.hitIndex];
  if (!hit || hit.impactTick !== pending.impactTick) throw new Error("Invalid pending hit cursor.");
  if (input.hitId !== undefined && input.hitId !== hit.id) {
    throw new Error("Reaction references a stale or unknown hit ID.");
  }
  if (!validTick(input.resolvedTick)) {
    throw new Error("Attack resolution tick must be valid.");
  }
  if (input.reactionTick !== null && (!validTick(input.reactionTick) ||
      input.reactionTick < pending.startedTick ||
      input.reactionTick > input.resolvedTick)) {
    throw new Error("Invalid reaction input timestamp.");
  }
  assertDistance(input.distanceAtImpactMeters);
  const attack = catalog.attacks[pending.moveId];
  if (!attack) throw new Error("Pending attack move no longer exists.");
  const defender = getActor(state, pending.defenderId);
  const attacker = getActor(state, pending.attackerId);
  let chosen: ReactionOption | undefined;
  if (input.defenseMoveId === null && input.reactionTick !== null) {
    throw new Error("Reaction timestamp requires an equipped defense move.");
  }
  if (input.defenseMoveId !== null) {
    chosen = getLegalReactions(state, catalog).find(option => option.moveId === input.defenseMoveId);
    if (!chosen) throw new Error("Unavailable or illegal defense move.");
    if (input.reactionTick === null) throw new Error("Selected defense requires an input timestamp.");
  }
  const trajectoryPlan = chosen && input.reactionTick!==null
    ? getInterceptionPlan(state,catalog,chosen.moveId,input.reactionTick)
    : null;
  if(chosen?.feasibleWindow && !trajectoryPlan){
    throw new Error("Reaction trajectory is not physically feasible at input time.");
  }
  const timedGrade = chosen
    ? gradeReactionWindow(input.reactionTick! -
      (chosen.technique==="projectile_intercept" ? chosen.targetTick :
        input.contactTick ?? chosen.targetTick), chosen.timing)
    : "miss";
  const contest=input.meleeContest;
  const stopped=contest==="clashed"||contest==="repelled";
  const swing=stopped||contest==="driving";
  const broken=contest==="broken_through"||contest==="staggered";
  const arrowParry=attack.delivery==="ranged_projectile"&&chosen?.technique==="weapon_deflect";
  const guarded=contest==="deflected"||contest==="blocked"||
    input.shieldStop===true||(arrowParry&&input.arrowGuard===true&&timedGrade!=="miss");
  if(input.shieldStop&&attack.delivery!=="ranged_projectile")throw new Error("Only an arrow is stopped by a carried shield.");
  const failed=!input.shieldStop&&(broken||contest==="uncovered"||(arrowParry&&input.arrowGuard===false));
  if(contest&&(attack.delivery!=="melee_contact"||
    (swing ? !!chosen : chosen?.technique!=="weapon_deflect"||timedGrade==="miss")||
    (stopped&&input.contact!==false)||
    (contest==="deflected"&&timedGrade==="partial"))){
    throw new Error("Invalid melee contest for this reaction.");
  }
  // Spent defences stay spent. Only an actual deflection retains the
  // perfect grade, its refund and its riposte.
  const dodgeTouched=chosen?.technique==="dodge"&&input.contact===true;
  const unthreatened=chosen?.technique==="dodge"&&input.contact===false&&
    (input.dodgeThreat===false||input.distanceAtImpactMeters>attack.reachMeters&&input.dodgeThreat!==true);
  const grade=failed||unthreatened?"miss":
    contest==="knocked_aside"||contest==="blocked"||(dodgeTouched&&timedGrade!=="miss")?"partial":timedGrade;
  const isClash = chosen?.technique === "projectile_intercept" &&
    attack.delivery === "ranged_projectile" && grade !== "miss" &&
    catalog.defenses[chosen.moveId]?.projectileInterception !== undefined;
  if(input.contactTick!==undefined &&
     (attack.delivery!=="ranged_projectile" || input.contact!==true ||
      !validTick(input.contactTick) ||
      input.contactTick<pending.startedTick || input.contactTick>pending.impactTick+RANGED_CONTACT_LATE_TICKS ||
      input.contactTick>input.resolvedTick)){
    throw new Error("Invalid ranged contact tick.");
  }
  const earliestResolution = isClash ?
    trajectoryPlan?.clashTick ?? chosen!.clashTick :
    input.contactTick ?? pending.impactTick;
  if (input.resolvedTick < earliestResolution) {
    throw new Error("Attack cannot resolve before its clash or impact tick.");
  }
  const share=input.contactShare??1;
  if(!(share>0&&share<=3))throw new Error("Invalid contact share.");
  const outcome = chosen ? catalog.outcomes[chosen.outcomeProfileId]! : null;
  const inReach = input.distanceAtImpactMeters <= attack.reachMeters + 0.0001 ||
    (input.contact === true && input.distanceAtImpactMeters <= attack.reachMeters + CONTACT_REACH_SLACK_METERS);
  // No contact can occur outside reach: an aimed melee swing must resolve
  // as out_of_reach, not demand a spatial hit proxy that is physically impossible.
  // Within reach, actual aimed contacts still require authoritative geometry.
  if (!isClash && inReach && input.contact !== false &&
      pending.targeting.mode === "free_aim" &&
      pending.intendedRegionId !== null &&
      defender.anatomyId !== undefined &&
      input.actualRegionId === undefined) {
    throw new Error("Aimed shots require an authoritative impact region or explicit spatial miss.");
  }
  const actualRegionId = isClash || guarded || !inReach || input.contact === false
    ? null : input.actualRegionId === undefined
      ? resolveDefaultRegion(defender, catalog) : input.actualRegionId;
  const rawBreakdown = resolveRegionDamage({
    attackerId: attacker.id,
    defender,
    moveId: pending.moveId,
    hitId: hit.id,
    baseDamage: attack.damage * hit.damageMultiplier * (pending.opening?.damageShare ?? 1) * share,
    ...(pending.offense ? {
      offenseGrade: pending.offense.grade ?? "miss" as OffenseGrade,
      offenseMultiplier: offensiveMultiplier(pending.offense.grade,
        state.turnBudget.rhythmChain,pending.offense.policy),
    } : {}),
    damageType: input.contactType ?? pending.damageType,
    targeting: pending.targeting,
    intendedRegionId: pending.intendedRegionId,
    actualRegionId,
    // Phase 3b (Tejas, 11 Dec): timing is always available, geometry has
    // the final say. A dodge the blade still touched is a graze at best
    // (the partial grade), however well it was timed.
    reactionMultiplier: isClash || guarded ? 0 : failed ? 1 : dodgeTouched
      ? Math.max(outcome?.[grade] ?? 1, outcome?.partial ?? 1) : (outcome?.[grade] ?? 1),
    inReach,
    contact: !isClash && !guarded && input.contact !== false,
  }, catalog);
  const clash = isClash ? calculateProjectileClash(
    pending, attack, catalog.defenses[chosen!.moveId]!, grade,
    catalog, trajectoryPlan?.clashTick ?? chosen!.clashTick,trajectoryPlan,
  ) : null;
  const breakdown = clash ? {
    ...rawBreakdown, reasons: ["projectile_clash", clash.verdict],
  } : guarded ? {...rawBreakdown,reasons:["guard_contact",contest??(input.shieldStop?"shield_stop":"arrow_deflect")]} : rawBreakdown;
  const damage = breakdown.finalDamage;
  // One shared free first reaction per actor; any later dodge, deflect, or
  // intercept pays the authored cost. Changing technique cannot reset it.
  const defenseCost = chosen?.resourceCost ?? 0;
  const perfectDeflect = grade === "perfect" && chosen &&
    (chosen.technique === "weapon_deflect" || chosen.technique === "projectile_intercept");
  const requestedRefund = perfectDeflect ? (catalog.defenses[chosen!.moveId]?.perfectEnergyRefund ?? 0) : 0;
  // 7a: a perfect parry may also gain Energy beyond what it cost.
  const requestedGain = isContinuous(state) && chosen?.technique === "dodge" && grade === "perfect" ? state.rules.continuous?.evadeGain ?? 0 : perfectDeflect ? (catalog.defenses[chosen!.moveId]?.perfectEnergyGain ?? 0) : 0;
  const refundedSoFar = state.turnBudget.perfectRefundUsedByActor[defender.id] ?? 0;
  const refundAllowance = Math.max(0, state.rules.maxPerfectDefenseRefundPerTurn - refundedSoFar);
  const energyRefunded = Math.max(0, Math.min(
    Math.min(requestedRefund, defenseCost) + requestedGain, refundAllowance,
    defender.maxResource - (defender.resource - defenseCost),
  ));
  const updatedDefender: EncounterActor = {
    ...defender,
    hp: Math.max(0, defender.hp - damage),
    // Phase C: a blow that lands bleeds some momentum away.
    resource: Math.max(0, defender.resource - defenseCost + energyRefunded -
      (isContinuous(state) && damage > 0 ? state.rules.continuous?.energyLostOnHit ?? 0 : 0)),
    cooldownUntilTurn: chosen ? {
      ...defender.cooldownUntilTurn,
      // A zero-turn cooldown permits independent reactions to each combo hit.
      [chosen.moveId]: state.turn +
        (catalog.defenses[chosen.moveId]!.cooldownTurns === 0
          ? 0 : catalog.defenses[chosen.moveId]!.cooldownTurns + 1),
    } : defender.cooldownUntilTurn,
  };
  const actors = { ...state.actors, [defender.id]: updatedDefender };
  const remaining = Object.values(actors).filter(actor => actor.hp > 0);
  const complete = remaining.length <= 1;
  const nextIndex = pending.hitIndex + 1;
  const nextHit = pending.hits[nextIndex];
  const finalHit = !nextHit || complete || stopped;
  // Multi-hit actions advance their chain once. Reactions, misses and ungraded
  // hits cannot manufacture a rhythm bonus.
  const connected=(pending.offense?.connected??false)||damage>0;
  const chain=finalHit
    ? pending.offense && connected &&
      (pending.offense.grade==="good"||pending.offense.grade==="perfect")
      ? Math.min(pending.offense.policy.maxChain,state.turnBudget.rhythmChain+1) : 0
    : state.turnBudget.rhythmChain;
  const budget = energyRefunded > 0
    ? {
      ...state.turnBudget,
      perfectRefundUsedByActor: {
        ...state.turnBudget.perfectRefundUsedByActor,
        [defender.id]: refundedSoFar + energyRefunded,
      },
    }
    : state.turnBudget;
  const continuing: EncounterState = {
    ...state,
    actors,
    turnBudget: { ...budget, rhythmChain:chain },
    defenseUsesSinceTurn: chosen ? {
      ...state.defenseUsesSinceTurn,
      [defender.id]: (state.defenseUsesSinceTurn[defender.id] ?? 0) + 1,
    } : state.defenseUsesSinceTurn,
    pending: finalHit ? null : {
      ...pending,
      hitIndex: nextIndex,
      impactTick: nextHit!.impactTick,
      // C6.6 strike gesture: each hit has its own beat, the same lead
      // before it as the first hit's.
      ...(pending.offense ? {offense:{...pending.offense,connected,grade:null,inputTick:null,policy:{
        ...pending.offense.policy,targetOffsetTicks:Math.max(nextHit!.impactTick-pending.startedTick-
          (pending.hits[0]!.impactTick-pending.startedTick-pending.offense.policy.targetOffsetTicks),
          hit.impactTick-pending.startedTick+1)}}} : {}),
    },
  };
  let nextState: EncounterState;
  if (complete) {
    nextState = {
      ...continuing,
      phase: "complete",
      pending: null,
      victorId: remaining[0]?.id ?? null,
      activeActorId: remaining[0]?.id ?? attacker.id,
      turn: state.turn + 1,
    };
  } else if (!finalHit) {
    nextState = continuing;
  } else if (pending.opening && !isContinuous(state)) {
    // C6.6 Phase 6b: an attack taken through an opening is out of turn:
    // the turn it interrupted resumes, its budget and rhythm untouched.
    nextState = { ...continuing, turnBudget: { ...continuing.turnBudget, rhythmChain: state.turnBudget.rhythmChain },
      phase: "decision", pending: null };
  } else {
    const completedGain = isContinuous(state) ? (connected ? state.rules.continuous?.hitGain ?? 0 : 0)
      : pending.turnPolicy.energyGainOnCompletion ?? 0;
    // Recovery is awarded once, after the final impact, even on a miss.
    const currentAttacker = continuing.actors[attacker.id]!;
    const updatedAttacker: EncounterActor = {
      ...currentAttacker,
      ...(isContinuous(state) ? {readyAtTick: input.resolvedTick + recoveryTicks(state,pending.recoveryScale)} : {}),
      resource: Math.min(currentAttacker.maxResource, currentAttacker.resource + completedGain),
    };
    const nextActors = {
      ...continuing.actors,
      [attacker.id]: updatedAttacker,
    };
    const afterCompletion = { ...continuing, actors: nextActors };
    if (isContinuous(state)) {
      // Phase C: the exchange is over; nobody's turn begins. Either fighter
      // may act next (`turn` counts exchanges).
      nextState = { ...afterCompletion, phase: "decision", pending: null, turn: state.turn + 1 };
    } else if (mayContinueTurn(afterCompletion, pending.turnPolicy)) {
      nextState = {
        ...afterCompletion,
        phase: "decision",
        pending: null,
      };
    } else {
      const nextActor = nextLivingActor(state, attacker.id, nextActors);
      nextState = transitionTurn(afterCompletion, nextActors, nextActor);
    }
  }
  // Only final, successful perfect defenses may produce a retaliation.
  // Phase 3: a timed evade that the rules grade as a full escape stays an
  // evade (and keeps its counter) when the blade's sweep also missed; one
  // the blade touched is not an evade (Phase 3b: geometry decides).
  const evadedByTiming = !isClash && !dodgeTouched && chosen?.technique === "dodge" &&
    (outcome?.[grade] ?? 1) === 0;
  const counter = !isClash && finalHit && !complete && grade === "perfect" && chosen &&
    damage === 0 && inReach && (guarded || evadedByTiming || input.contact !== false &&
    !breakdown.reasons.includes("region_miss"))
    ? selectPerfectCounter(state, catalog, chosen.moveId, pending.moveId, input.resolvedTick,
      input.distanceAtImpactMeters)
    : null;
  if (counter) nextState = { ...nextState, pendingCounter: counter };
  // C6.6 Phase 5: short of a perfect riposte, a good defence or a blow
  // that missed opens a window the defender may take with a counter.
  // (A good parry may let a little through; a dodge or a miss lets nothing.)
  // Phase 6b: any weapon may take one (its opening attack: a bow's quick
  // draw after an arrow missed it or it dodged one); an answer to an answer
  // is the last (OPENING_CHAIN_LIMIT).
  const openingChain = pending.opening ? pending.opening.chain + 1 : 1;
  const window = !stopped && !broken && contest!=="knocked_aside" && !counter && !isClash && finalHit && !complete && openingChain <= OPENING_CHAIN_LIMIT &&
    (damage === 0 || chosen?.technique === "weapon_deflect")
    ? openingCause(chosen?.technique ?? null, grade, evadedByTiming, input.contact === false || !inReach)
    : null;
  const taker = window ? openingCounterFor(nextState, catalog, pending.defenderId, window, attack.delivery) : null;
  nextState = { ...nextState, counterWindow: window && taker ? {
    actorId: pending.defenderId, againstId: pending.attackerId, counterId: taker.counterId,
    ...(taker.attackId ? { attackId: taker.attackId } : {}), chain: openingChain,
    cause: window, opensTick: input.resolvedTick, closesTick: input.resolvedTick + COUNTER_WINDOW_TICKS[window],
  } : null };
  // C6.6 6c (C): a blow that staggers or unbalances the body it lands on
  // leaves it open: the fighter that landed it may follow up (an answer's
  // depth, OPENING_CHAIN_LIMIT, as any opening).
  const effects:MoveEffectSpec[] = [...moveEffects(catalog, pending.moveId, breakdown.actualRegionId, damage)];
  if(contest==="staggered")effects.push({kind:"stagger",ms:650});
  else if(broken||contest==="knocked_aside")effects.push({kind:"off_balance",ms:broken?700:350});
  if (!nextState.counterWindow && !counter && !isClash && finalHit && !complete && opensFollowUp(effects) &&
      (pending.opening ? pending.opening.chain + 1 : 1) <= OPENING_CHAIN_LIMIT) {
    const follow = openingCounterFor(nextState, catalog, pending.attackerId, "unbalanced", attack.delivery);
    if (follow?.attackId) nextState = { ...nextState, counterWindow: {
      actorId: pending.attackerId, againstId: pending.defenderId, counterId: follow.counterId, attackId: follow.attackId,
      chain: pending.opening ? pending.opening.chain + 1 : 1, cause: "unbalanced",
      opensTick: input.resolvedTick, closesTick: input.resolvedTick + COUNTER_WINDOW_TICKS.unbalanced } };
  }
  let interruption: StrikeInterruption | undefined;
  if (state.threats?.length) {
    // Only future, unreleased strikes can be stopped. A flinch keeps the
    // original strike and its contact checks, without queuing a new attack.
    const threats = state.threats.filter(p => {
      if (p.attackerId !== defender.id || !damage) return true;
      const weight = classifyInterruption?.(breakdown, p, input.resolvedTick);
      const result = (releaseTick(p) ?? Infinity) <= input.resolvedTick ? "released" :
        p.impactTick <= input.resolvedTick ? "due" :
        weight === "flinch" && updatedDefender.hp > 0 ? "continued" : "interrupted";
      if (weight) interruption = {moveId: p.moveId, weight, result};
      return result !== "interrupted";
    });
    nextState = {...nextState, threats, counterWindow: null};
    if (threats.length !== state.threats.length) {
      const hurt = nextState.actors[defender.id]!;
      nextState = withActor(nextState, {...hurt, readyAtTick: input.resolvedTick + (state.rules.continuous?.recoveryTicks ?? 0)});
    }
    if (!nextState.pending && threats.length) {
      nextState = {...focusThreat(nextState, threats[0]!), victorId: null};
    }
  }
  if (clash) nextState = { ...nextState, pendingProjectile: clash.continuation };
  return {
    state: nextState,
    outcome: {
      attackerId: attacker.id,
      defenderId: defender.id,
      hitId: hit.id,
      hitIndex: pending.hitIndex,
      finalHit,
      defenseMoveId: chosen?.moveId ?? null,
      technique: chosen?.technique ?? null,
      grade,
      damage,
      energySpent: defenseCost,
      energyRefunded,
      counter,
      ...(interruption ? {interruption} : {}),
      ...(contest?{meleeContest:contest}:{}),
      projectileClash: clash,
      breakdown,
      result: clash || stopped ? "clash" : !inReach ? "out_of_reach" : guarded || evadedByTiming ? "countered" :
        input.contact === false || breakdown.reasons.includes("region_miss") ? "missed" :
        damage === 0 ? "countered" : "hit",
      ...(input.missReason && input.contact === false && !clash && !guarded && !evadedByTiming ? {missReason: input.missReason} : {}),
      ...(effects.length ? {effects} : {}),
    },
  };
}
