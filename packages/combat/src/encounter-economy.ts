import type {
  AttackSpec, AttackTurnPolicy, CombatCatalog, ContinuousEconomy, EncounterActor, EncounterRules, EncounterState,
  TurnBudget,
} from "./encounter-types";

/** Existing one-action encounters keep their exact turn behavior during migration. */
export const LEGACY_ENCOUNTER_RULES: EncounterRules = {
  maxActionsPerTurn: 1,
  energyRegenPerTurn: 0,
  maxPerfectDefenseRefundPerTurn: 0,
};

/** Opt-in v0.4-A.2 tuning; the web adapter will adopt it in v0.4-B. */
export const STANDARD_ENCOUNTER_RULES: EncounterRules = {
  maxActionsPerTurn: 3,
  energyRegenPerTurn: 1,
  maxPerfectDefenseRefundPerTurn: 2,
};

/** Phase C: the continuous economy's defaults (tuned by measurement). */
export const CONTINUOUS_ECONOMY: ContinuousEconomy = {
  energyRegenPerSecond: .6,
  hitGain: .5, evadeGain: .5, recoveryTicks: 300,
  exhaustedRegenShare: .35,
  energyLostOnHit: .5,
  openerCost: 1,
  openerCooldownTicks: 2500,
};
/** Phase C: no turn owner; Energy recovers over time. The per-turn fields
 * are kept for the chain caps that still apply within one fighter's run of
 * initiative (the rhythm chain, the perfect-defence refund cap). */
export const CONTINUOUS_ENCOUNTER_RULES: EncounterRules = {
  ...STANDARD_ENCOUNTER_RULES,
  flow: "continuous",
  continuous: CONTINUOUS_ECONOMY,
};
export const isContinuous = (state: Pick<EncounterState, "rules">): boolean => state.rules.flow === "continuous";

/** Phase C: an attack's Energy cost under the rules (a free opener pays the
 * continuous opener cost). */
export function attackCost(rules: EncounterRules, move: AttackSpec, basicId?: string | null): number {
  if (rules.flow === "continuous" && move.id === basicId) return 0;
  return rules.flow === "continuous" && move.turnPolicy?.freeAction
    ? Math.max(move.resourceCost, rules.continuous?.openerCost ?? 0) : move.resourceCost;
}
/** Phase C: the move's cooldown after it starts (ticks; 0 for none). */
export function attackCooldownTicks(rules: EncounterRules, move: AttackSpec): number {
  if (rules.flow !== "continuous") return 0;
  return move.turnPolicy?.cooldownTicks ?? (move.turnPolicy?.freeAction ? rules.continuous?.openerCooldownTicks ?? 0 : 0);
}
/** Phase C: the weapon's plain attack, never gated by Energy (combat
 * document §17.3): the authored basic strike or first ordinary move. */
export function plainAttackId(catalog: CombatCatalog, rules: EncounterRules, equipmentId: string): string | null {
  const weapon = catalog.equipment[equipmentId];
  return weapon?.basicAttackId ?? weapon?.attackMoveIds.find(id => {
    const move = catalog.attacks[id];
    return move && !move.turnPolicy?.freeAction && !move.pattern && !move.turnPolicy?.energyGainOnCompletion;
  }) ?? null;
}
/**
 * Phase C: Energy regained over dtMs. The rate scales with stamina (a tired
 * body regains momentum slower) and stops while the fighter is off balance
 * or staggered. Pure; the runtime supplies the body's state.
 */
export function continuousEnergyGain(economy: ContinuousEconomy, dtMs: number,
  body: { readonly staminaShare: number; readonly balanced: boolean }): number {
  if (!body.balanced || !(dtMs > 0)) return 0;
  const share = Math.max(0, Math.min(1, body.staminaShare));
  return economy.energyRegenPerSecond * (economy.exhaustedRegenShare + (1 - economy.exhaustedRegenShare) * share) * dtMs / 1000;
}
/** Phase C: an actor's Energy moved by amount, within [0, max]. */
export function adjustEnergy(state: EncounterState, actorId: string, amount: number): EncounterState {
  const actor = state.actors[actorId];
  if (!actor || !Number.isFinite(amount) || amount === 0) return state;
  const resource = Math.max(0, Math.min(actor.maxResource, actor.resource + amount));
  return resource === actor.resource ? state : { ...state, actors: { ...state.actors, [actorId]: { ...actor, resource } } };
}

function boundedInteger(value: number, maximum: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0 || value > maximum) {
    throw new Error("Invalid " + label + ".");
  }
}

export function validateEncounterRules(rules: EncounterRules): void {
  boundedInteger(rules.maxActionsPerTurn, 16, "maximum actions per turn");
  if (rules.maxActionsPerTurn === 0) throw new Error("A turn must permit at least one attack.");
  boundedInteger(rules.energyRegenPerTurn, 100, "turn Energy regeneration");
  boundedInteger(rules.maxPerfectDefenseRefundPerTurn, 20, "perfect defense refund limit");
  if (rules.flow !== undefined && rules.flow !== "turns" && rules.flow !== "continuous") throw new Error("Unknown encounter flow.");
  if (rules.flow === "continuous") {
    const c = rules.continuous;
    if (!c) throw new Error("Continuous flow needs its economy.");
    for (const [key, value] of Object.entries(c)) {
      if (!Number.isFinite(value) || value < 0) throw new Error("Invalid continuous economy " + key + ".");
    }
    if (c.exhaustedRegenShare > 1) throw new Error("Invalid continuous economy exhaustedRegenShare.");
  }
}

export function validateAttackTurnPolicy(policy: AttackTurnPolicy): void {
  if (policy.continuation !== "continue" && policy.continuation !== "end") {
    throw new Error("Unknown attack turn continuation.");
  }
  if (policy.maxUsesPerTurn !== undefined) {
    boundedInteger(policy.maxUsesPerTurn, 16, "per-move use limit");
    if (policy.maxUsesPerTurn === 0) throw new Error("Move use limit must be positive.");
  }
  if (policy.freeAction && (!policy.firstActionOnly || policy.maxUsesPerTurn !== 1)) {
    throw new Error("Free attacks require first-action-only and once-per-turn limits.");
  }
  if (policy.cooldownTicks !== undefined && (!Number.isSafeInteger(policy.cooldownTicks) || policy.cooldownTicks < 0)) {
    throw new Error("Invalid attack cooldown.");
  }
  if (policy.energyGainOnCompletion !== undefined) {
    boundedInteger(policy.energyGainOnCompletion, 100, "Energy gain on completion");
    if (policy.energyGainOnCompletion > 0 && policy.continuation !== "end") {
      throw new Error("Energy-recovery moves must end the turn.");
    }
  }
}

/** No mutable references shared across turns. */
export function emptyTurnBudget(): TurnBudget {
  return { actionsUsed: 0, rhythmChain: 0, moveUses: {}, perfectRefundUsedByActor: {} };
}

export function recordAttackAction(budget: TurnBudget, moveId: string, freeAction = false): TurnBudget {
  return {
    ...budget,
    actionsUsed: budget.actionsUsed + (freeAction ? 0 : 1),
    moveUses: { ...budget.moveUses, [moveId]: (budget.moveUses[moveId] ?? 0) + 1 },
  };
}

export function mayContinueTurn(
  state: EncounterState,
  policy: AttackTurnPolicy,
): boolean {
  return policy.continuation === "continue" &&
    state.turnBudget.actionsUsed < state.rules.maxActionsPerTurn;
}

/** Called exactly once on a real actor transition (never per hit). */
export function transitionTurn(
  state: EncounterState,
  actors: Readonly<Record<string, EncounterActor>>,
  nextActorId: string,
): EncounterState {
  const next = actors[nextActorId];
  if (!next || next.hp <= 0) throw new Error("Cannot advance turn to defeated actor.");
  const regenerated: EncounterActor = {
    ...next,
    resource: Math.min(next.maxResource, next.resource + state.rules.energyRegenPerTurn),
  };
  return {
    ...state,
    actors: { ...actors, [nextActorId]: regenerated },
    activeActorId: nextActorId,
    turn: state.turn + 1,
    turnBudget: emptyTurnBudget(),
    defenseUsesSinceTurn: { ...state.defenseUsesSinceTurn, [nextActorId]: 0 },
    phase: "decision",
    pending: null,
  };
}
