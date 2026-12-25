import {
  endTurn, equipCombatant, rearm, getLegalAttackMoves, getLegalEquipmentSwitches,
  getLegalReactions, getInterceptionPlan, gradeReactionV2,
  queueAttack, attackCost, plainAttackId, focusThreat, captureOffensiveTiming, resolveReaction, resolveCounter,
  counterWindowRefusal, takeCounterWindow, queueOpeningAttack, openBindWindow, openExposedWindow, exposedOffer, deferCounterWindow,
  resolveProjectileContinuation, adjustEnergy, sufferHarm, continuousEnergyGain, isContinuous,
  type CombatCatalog, type EncounterState, type ReactionOption,
  type ReactionResolution, type ReactionTechnique, type CounterResolution,
  type ProjectileContinuationResolution,
  type ProjectileAttackGeometry, type InterceptionPlan,
  type DamageType, type OffenseGrade, type MeleeContest, type MeleeMissReason,
} from "@trilok/combat";
import { createPreviewEncounter, PREVIEW_CATALOG } from "./preview-encounter";

export interface CapturedDefense {
  readonly moveId: string;
  readonly tick: number;
  readonly plan?: InterceptionPlan;
}
export type DefenseCaptureResult =
  | { readonly accepted: true; readonly option: ReactionOption }
  | { readonly accepted: false; readonly reason: "unavailable" | "too_early" | "too_late" | "already_selected" | "not_ready" };

/**
 * Shared browser-agnostic encounter controller.
 * Both human and AI go through the same costs, legality and impact resolution.
 * No copies of HP/Energy math or damage rules live here.
 */
export class EncounterSession {
  state: EncounterState;
  private selectedDefense: CapturedDefense | null = null;
  readonly catalog: CombatCatalog;
  private readonly factory: () => EncounterState;
  constructor(
    catalog: CombatCatalog = PREVIEW_CATALOG,
    create: () => EncounterState = createPreviewEncounter,
  ) {
    this.catalog = catalog;
    this.factory = create;
    this.state = create();
  }
  /** Phase C: the combat clock the rules last saw (ms; cooldowns read it). */
  private clockMs = -1;
  strike(id: string) {
    return this.state.pending?.attackerId === id ? this.state.pending :
      this.state.threats?.find(p => p.attackerId === id);
  }
  focus(id: string): void {
    const attack = this.strike(id);
    if (attack) this.state = focusThreat(this.state, attack);
  }
  spent: Record<string, number> = {};
  regained: Record<string, number> = {};
  reset(): void {
    this.spent = {};
    this.regained = {};
    this.selectedDefense = null;
    this.state = this.factory();
    this.clockMs = -1;
  }
  /** Phase C: no turns, so there is no turn to own. */
  get continuous(): boolean { return isContinuous(this.state); }
  /**
   * Phase C: advance the combat clock and regain each fighter's Energy over
   * the time since the last call (continuous flow only). `body` reports each
   * fighter's stamina share and whether it is balanced (off balance or
   * staggered regains nothing).
   */
  advance(nowMs: number, body: (actorId: string) => {staminaShare: number; balanced: boolean}): void {
    if (!Number.isFinite(nowMs) || nowMs <= this.clockMs) return;
    const previous = this.clockMs;
    this.clockMs = nowMs;
    // A declined opening must stop reserving the AI's decision and movement.
    // Keep its inclusive last tick available even on fractional frame times.
    const window = this.state.counterWindow;
    if (this.continuous && window && Math.floor(nowMs) > window.closesTick) {
      this.state = {...this.state, counterWindow: null};
    }
    const economy = this.state.rules.continuous;
    if (!this.continuous || !economy || previous < 0 || this.state.phase === "complete") return;
    for (const id of this.state.turnOrder) {
      const actor = this.state.actors[id];
      if (!actor || actor.hp <= 0 || actor.resource >= actor.maxResource || this.strike(id) ||
          this.state.pendingCounter?.attackerId === id) continue;
      const dt = Math.max(0, nowMs - Math.max(previous, actor.readyAtTick ?? 0));
      this.state = adjustEnergy(this.state, id, continuousEnergyGain(economy, dt, body(id)));
      this.regained[id] = (this.regained[id] ?? 0) + (this.state.actors[id]!.resource - actor.resource);
    }
  }
  /** One domain-authoritative offensive timing input per committed move. */
  captureOffense(nowMs:number,attackerId="hero",final=false):OffenseGrade {
    const prior = this.state.pending;
    const p = this.strike(attackerId);
    const state = p ? focusThreat(this.state, p) : this.state;
    const result=captureOffensiveTiming(state,attackerId,Math.floor(nowMs),{final});
    this.state = prior && prior !== p ? focusThreat(result.state, prior) : result.state;
    return result.grade;
  }
  /** C6.6 Phase 5: why `actorId` cannot take its counter window now (null: it can). */
  counterRefusal(actorId: string, nowMs: number, distanceMeters: number) {
    return counterWindowRefusal(this.state, this.catalog, actorId, Math.floor(nowMs), distanceMeters);
  }
  /** Harm that is nobody's blow (a fall); whether it ended the fight. */
  suffer(actorId:"hero"|"enemy",damage:number):boolean{
    this.state=sufferHarm(this.state,actorId,damage);
    return this.state.phase==="complete"&&(this.state.actors[actorId]?.hp??1)<=0;
  }
  winBind(winner:"hero"|"enemy",nowMs:number):boolean{
    const before=this.state;
    this.state=openBindWindow(before,this.catalog,winner,winner==="hero"?"enemy":"hero",Math.floor(nowMs));
    return this.state!==before;
  }
  /** Takes the open counter window; the counter then resolves like a riposte (counterIfReady). */
  takeCounter(actorId: string, nowMs: number, distanceMeters: number): void {
    this.state = takeCounterWindow(this.state, this.catalog, actorId, Math.floor(nowMs), distanceMeters);
  }
  get activeDefense(): CapturedDefense | null { return this.selectedDefense; }
  get activeInterceptionPlan(): InterceptionPlan | null {
    return this.selectedDefense?.plan ?? null;
  }
  cost(actorId: string, moveId: string): number {
    const weapon = this.state.actors[actorId]!.equippedId;
    return attackCost(this.state.rules, this.catalog.attacks[moveId]!, plainAttackId(this.catalog, this.state.rules, weapon));
  }
  legalAttacks(targetId: string, distanceMeters: number, atMs = this.clockMs): readonly string[] {
    return getLegalAttackMoves(this.state, this.catalog, targetId, distanceMeters,
      atMs > 0 ? {tick: Math.floor(atMs)} : {});
  }
  legalSwitches(actorId: string): readonly string[] {
    return getLegalEquipmentSwitches(this.state, this.catalog, actorId);
  }
  // A parked hit may become focused again after the other actor recovers.
  // A clash already sampled for that hit cannot be defended a second time.
  private readonly metWeapons=new WeakSet<object>();
  lockClash():void{
    for(const p of [this.state.pending,...(this.state.threats??[])]){
      const hit=p?.hits[p.hitIndex];
      if(hit)this.metWeapons.add(hit);
    }
  }
  get clashLocked():boolean{
    const p=this.state.pending;
    return !!p&&this.metWeapons.has(p.hits[p.hitIndex]!);
  }
  legalReactions(): readonly ReactionOption[] {
    return this.clashLocked?[]:getLegalReactions(this.state, this.catalog);
  }
  equip(actorId: string, weaponId: string): void {
    this.state = equipCombatant(this.state, actorId, weaponId, this.catalog);
  }
  /** Its hands hold this now (WeaponCarry): the rules follow the body. */
  rearm(actorId: string, weaponId: string, lost: readonly string[] = []): void {
    this.state = rearm(this.state, this.catalog, actorId, weaponId, lost);
  }
  end(actorId: string): void { this.state = endTurn(this.state, actorId); }
  attack(attackerId: string, defenderId: string, moveId: string,
    distanceMeters: number, nowMs: number, intendedRegionId: string | null = null,
    projectileGeometry?: ProjectileAttackGeometry, hitOffsetsTicks?: readonly number[],
    offenseBeatOffsetTicks?: number, offenseInputTick?: number, recoveryScale?:number, shownTicks?: number): void {
    if (this.selectedDefense && this.continuous) throw new Error("Committed to defence");
    const before = this.state.actors[attackerId]?.resource ?? 0;
    this.state = queueAttack(this.state, {
      attackerId, defenderId, moveId,
      distanceAtStartMeters: distanceMeters, startedTick: Math.floor(nowMs),
      intendedRegionId,
      ...(projectileGeometry ? { projectileGeometry } : {}),
      ...(hitOffsetsTicks ? { hitOffsetsTicks } : {}),
      ...(recoveryScale!==undefined?{recoveryScale}:{}),
      ...(shownTicks !== undefined ? { shownTicks } : {}),
      ...(offenseBeatOffsetTicks !== undefined ? { offenseBeatOffsetTicks } : {}),
      ...(offenseInputTick !== undefined ? { offenseInputTick: Math.floor(offenseInputTick) } : {}),
    }, this.catalog);
    this.spent[attackerId] = (this.spent[attackerId] ?? 0) + (before - this.state.actors[attackerId]!.resource);
  }
  /** C6.6 Phase 6b: the opening taken with its weapon's opening attack, out of turn. */
  openingAttack(attackerId: string, distanceMeters: number, nowMs: number, intendedRegionId: string | null = null,
    projectileGeometry?: ProjectileAttackGeometry, hitOffsetsTicks?: readonly number[],
    offenseBeatOffsetTicks?: number, offenseInputTick?: number, recoveryScale?:number, shownTicks?: number): void {
    const before = this.state.actors[attackerId]!.resource;
    this.state = queueOpeningAttack(this.state, this.catalog, {
      attackerId, distanceAtStartMeters: distanceMeters, startedTick: Math.floor(nowMs), intendedRegionId,
      ...(projectileGeometry ? { projectileGeometry } : {}),
      ...(hitOffsetsTicks ? { hitOffsetsTicks } : {}),
      ...(recoveryScale!==undefined?{recoveryScale}:{}),
      ...(shownTicks !== undefined ? { shownTicks } : {}),
      ...(offenseBeatOffsetTicks !== undefined ? { offenseBeatOffsetTicks } : {}),
      ...(offenseInputTick !== undefined ? { offenseInputTick: Math.floor(offenseInputTick) } : {}),
    });
    this.selectedDefense = null;
    this.spent[attackerId] = (this.spent[attackerId] ?? 0) + (before - this.state.actors[attackerId]!.resource);
  }
  /** C6.6 Phase 6b: an archer within a blade's reach in its turn is exposed (openExposedWindow). */
  offerExposed(actorId: string, nowMs: number, distanceMeters: number): boolean {
    const before = this.state.counterWindow;
    this.state = openExposedWindow(this.state, this.catalog, actorId, Math.floor(nowMs), distanceMeters);
    return this.state.counterWindow !== before;
  }
  /** C6.6 6c: this fighter's own opening opens at `nowMs` instead (keeping its length). */
  deferCounterWindow(actorId: string, nowMs: number): boolean {
    const before = this.state.counterWindow;
    this.state = deferCounterWindow(this.state, actorId, Math.floor(nowMs));
    return this.state.counterWindow !== before;
  }
  /** 7c: the condition a weapon (or "shield") is left in by what it took:
   * it stays with the actor, for the fights after this one. */
  setCondition(actorId: string, item: string, condition: number): void {
    const actor = this.state.actors[actorId]!;
    this.state = {...this.state, actors: {...this.state.actors,
      [actorId]: {...actor, weaponCondition: {...actor.weaponCondition, [item]: condition}}}};
  }
  /** 7c: its shield is gone: so is the guard it carried. */
  loseCarried(actorId: string, defenseId: string): void {
    const actor = this.state.actors[actorId]!;
    this.state = {...this.state, actors: {...this.state.actors,
      [actorId]: {...actor, carriedDefenseMoveIds: (actor.carriedDefenseMoveIds ?? []).filter(id => id !== defenseId)}}};
  }
  /** Why an exposed opening would be refused now (null: it would open). */
  exposedRefusal(actorId: string, nowMs: number, distanceMeters: number): string | null {
    const offer = exposedOffer(this.state, this.catalog, actorId, Math.floor(nowMs), distanceMeters);
    return typeof offer === "string" ? offer : null;
  }
  /**
   * The caller submits its observed/scheduled tick. The same domain grade
   * applies regardless of whether a player tapped or an AI policy scheduled it.
   */
  captureDefense(technique: ReactionTechnique, nowMs: number,
    defenderId = "hero",
    /** C6.6 Phase 5: how long until the defender's weapon can act (a bow
     * still to be nocked and drawn, BowReadiness); an interception leaves
     * then, not at the press, and must still be feasible from there. */
    readyInMs = 0): DefenseCaptureResult {
    const pending = this.state.pending;
    if (!pending || this.state.phase !== "reaction" || pending.defenderId !== defenderId) {
      return { accepted: false, reason: "unavailable" };
    }
    if ((this.state.actors[defenderId]?.readyAtTick ?? 0) > nowMs) return {accepted:false, reason:"not_ready"};
    if (this.selectedDefense) return { accepted: false, reason: "already_selected" };
    const option = this.legalReactions().find(item => item.technique === technique);
    if (!option) return { accepted: false, reason: "unavailable" };
    const tick = Math.floor(nowMs);
    const offset = tick - option.targetTick;
    if (tick < pending.startedTick || offset < -option.timing.earlyTicks) {
      return { accepted: false, reason: "too_early" };
    }
    if (offset > option.timing.lateTicks || gradeReactionV2(offset, option.timing) === "miss") {
      return { accepted: false, reason: "too_late" };
    }
    const late=option.technique==="projectile_intercept"?Math.max(0,Math.ceil(readyInMs)):0;
    // Drawn too late to leave inside the window.
    if(late>0&&gradeReactionV2(offset+late,option.timing)==="miss")return {accepted:false,reason:"not_ready"};
    const plan=option.feasibleWindow
      ? getInterceptionPlan(this.state,this.catalog,option.moveId,tick+late)
      : null;
    if(option.feasibleWindow && !plan)
      return {accepted:false,reason:late>0&&getInterceptionPlan(this.state,this.catalog,option.moveId,tick)?"not_ready":"unavailable"};
    this.selectedDefense = { moveId: option.moveId, tick: tick+late,
      ...(plan ? {plan}:{}),
    };
    return { accepted: true, option };
  }

  /** Apply damage only when a surviving ORIGINAL projectile reaches its target. */
  projectileIfReady(
    nowMs: number,
    input: {
      readonly projectileId: string;
      readonly distanceAtImpactMeters: number;
      readonly actualRegionId?: string | null;
      readonly contact?: boolean;
      readonly contactTick?: number;
    },
  ): ProjectileContinuationResolution | null {
    const pending = this.state.pendingProjectile;
    if (!pending || pending.projectileId !== input.projectileId ||
        Math.floor(nowMs) < (input.contactTick ?? pending.impactTick)) return null;
    const result = resolveProjectileContinuation(this.state, {
      ...input, resolvedTick: Math.floor(nowMs),
    }, this.catalog);
    this.state = result.state;
    return result;
  }

  /** The domain alone applies a perfect melee-parry riposte. */
  counterIfReady(nowMs: number, impact: Parameters<typeof resolveCounter>[3]): CounterResolution | null {
    const counter = this.state.pendingCounter;
    if (!counter || Math.floor(nowMs) < counter.impactTick) return null;
    const result = resolveCounter(this.state, Math.floor(nowMs), this.catalog,impact);
    this.state = result.state;
    return result;
  }

  /**
   * waitUntilTick lets the AI deliver a previously scheduled *late* reaction
   * instead of being prematurely resolved at impact. No fake frame-based grades.
   */
  resolveIfReady(nowMs: number, distanceAtImpactMeters: number,
    waitUntilTick?: number,
    spatial?: {
      readonly actualRegionId: string | null;
      readonly contact: boolean;
      readonly contactTick?: number;
      /** Phase 3: why a melee blow made no contact. */
      readonly missReason?: MeleeMissReason;
      readonly contactShare?: number;
      readonly contactType?: DamageType;
      readonly meleeContest?: MeleeContest;
      readonly dodgeThreat?:boolean;
      readonly arrowGuard?:boolean;
      readonly shieldStop?:boolean;
    },
    classifyInterruption?: Parameters<typeof resolveReaction>[3],
  ): ReactionResolution | null {
    const pending = this.state.pending;
    if (!pending) return null;
    const tick = Math.floor(nowMs);
    const option = this.selectedDefense
      ? this.legalReactions().find(item => item.moveId === this.selectedDefense!.moveId)
      : undefined;
    const isIntercept = option?.technique === "projectile_intercept" &&
      this.selectedDefense !== null;
    const physicalProjectile=!!pending.projectileGeometry && spatial!==undefined;
    if (tick < (isIntercept ?
      this.selectedDefense?.plan?.clashTick ?? option!.clashTick :
      physicalProjectile ? spatial.contactTick ?? pending.impactTick :
      pending.impactTick)) return null;
    if (!this.selectedDefense && !this.clashLocked) {
      if (physicalProjectile) {
        // Do not postpone contact because a possible input window runs later.
      } else if (pending.defenderId === "hero") {
        const options = this.legalReactions();
        const latest = Math.max(0, ...options.map(item => item.timing.lateTicks));
        if (tick < pending.impactTick + latest) return null;
      } else if (waitUntilTick !== undefined && tick < waitUntilTick) {
        return null;
      }
    }
    const result = resolveReaction(this.state, {
      defenderId: pending.defenderId, hitId: pending.hits[pending.hitIndex]!.id,
      defenseMoveId: this.selectedDefense?.moveId ?? null,
      reactionTick: this.selectedDefense?.tick ?? null,
      resolvedTick: tick,
      distanceAtImpactMeters,
      ...(spatial ? {
        meleeContest:spatial.meleeContest,
        dodgeThreat:spatial.dodgeThreat,
        arrowGuard:spatial.arrowGuard,
        shieldStop:spatial.shieldStop,
        actualRegionId:spatial.actualRegionId,
        contact:spatial.contact,
        ...(spatial.contactTick!==undefined ? {contactTick:spatial.contactTick}:{}),
        ...(spatial.missReason ? {missReason:spatial.missReason}:{}),
        ...(spatial.contactShare!==undefined ? {contactShare:spatial.contactShare}:{}),
        ...(spatial.contactType!==undefined ? {contactType:spatial.contactType}:{}),
      } : {}),
    }, this.catalog, classifyInterruption);
    this.state = result.state;
    this.spent[pending.defenderId] = (this.spent[pending.defenderId] ?? 0) + result.outcome.energySpent;
    this.selectedDefense = null;
    return result;
  }
}
