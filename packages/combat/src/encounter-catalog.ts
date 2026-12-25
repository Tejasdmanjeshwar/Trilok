import type {
  OpeningCause, MoveEffectSpec,
  AttackDelivery, CombatCatalog, ReactionPolicyOverride, ReactionTechnique,
} from "./encounter-types";
import { validateTimingProfile } from "./encounter-timing";
import { validateAttackTurnPolicy } from "./encounter-economy";
import { STANDARD_RHYTHM, validateOffensiveTiming } from "./offensive-timing";
import { validateTargetCatalog } from "./encounter-damage";
import { validateMeleeExecution } from "./melee-execution";
import { WEAPON_INTENTS, validateMeleeIntents } from "./melee-intents";

const TECHNIQUES: readonly ReactionTechnique[] = ["dodge", "weapon_deflect", "projectile_intercept"];
const DELIVERIES: readonly AttackDelivery[] = ["melee_contact", "ranged_projectile", "area"];
const OPENING_CAUSES: readonly OpeningCause[] = ["parry", "dodge", "missed", "exposed", "unbalanced"];

function assertId(id: string): void {
  if (!id || typeof id !== "string") throw new Error("Missing catalog identifier.");
}
function nonnegative(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) throw new Error("Invalid " + label + ".");
}
function known<T extends string>(value: string, valid: readonly T[]): value is T {
  return valid.includes(value as T);
}
function validatePolicy(policy?: ReactionPolicyOverride): void {
  if (!policy) return;
  if (policy.mode && !["inherit", "extend", "replace"].includes(policy.mode)) {
    throw new Error("Unknown reaction policy mode.");
  }
  for (const key of ["allow", "deny"] as const) {
    const items = policy[key] ?? [];
    if (new Set(items).size !== items.length || items.some(item => !known(item, TECHNIQUES))) {
      throw new Error("Unknown or duplicate reaction policy technique.");
    }
  }
  if ((policy.allow ?? []).some(item => policy.deny?.includes(item))) {
    throw new Error("Reaction technique cannot be both allowed and denied.");
  }
  if (policy.mode === "replace" && policy.allow === undefined) {
    throw new Error("Replacement policy requires an explicit allow list (possibly empty).");
  }
}

function validateTimingReferences(
  references: Partial<Record<ReactionTechnique, string>> | undefined,
  catalog: CombatCatalog,
  owner: string,
): void {
  if (!references) return;
  for (const [technique, profileId] of Object.entries(references)) {
    if (!known(technique, TECHNIQUES) || !profileId || !catalog.timings[profileId]) {
      throw new Error("Unknown timing technique/profile on " + owner + ": " + technique);
    }
  }
}

/** Validate authored content once at loading; never silently ignore bad IDs. */
export function validateCombatCatalog(catalog: CombatCatalog): void {
  validateTargetCatalog(catalog);
  validateMeleeIntents();
  for (const [id, move] of Object.entries(catalog.attacks)) {
    assertId(id);
    if (move.id !== id || !known(move.delivery, DELIVERIES)) throw new Error("Invalid attack definition: " + id);
    nonnegative(move.damage, "damage");
    nonnegative(move.resourceCost, "attack cost");
    nonnegative(move.reachMeters, "reach");
    nonnegative(move.engageRangeMeters, "engagement");
    validateMeleeExecution(id, move.execution);
    if (move.intent !== undefined && (move.delivery !== "melee_contact" ||
        !WEAPON_INTENTS.sword_shield.some(i => i.kind === move.intent && i.available === "now"))) {
      throw new Error("Unknown or unavailable melee intent on " + id + ": " + move.intent);
    }
    nonnegative(move.impactOffsetTicks, "impact marker");
    if (move.openingMinRangeMeters !== undefined) nonnegative(move.openingMinRangeMeters, "opening range");
    if (move.steadiness !== undefined) nonnegative(move.steadiness, "steadiness");
    if (move.targeting?.spreadMeters !== undefined) nonnegative(move.targeting.spreadMeters, "spread");
    if (move.reachMeters <= 0 || move.engageRangeMeters < move.reachMeters || move.impactOffsetTicks <= 0) {
      throw new Error("Invalid attack range or impact timing: " + id);
    }
    if (move.projectilePower !== undefined && (!Number.isFinite(move.projectilePower) ||
        move.projectilePower <= 0)) {
      throw new Error("Invalid incoming projectile power: " + id);
    }
    if (move.impactEffects) {
      const keys = new Set<string>();
      for (const effect of move.impactEffects) {
        if (!/^[a-z][a-z0-9_]*$/.test(effect.id) ||
            !["damage","critical"].includes(effect.when) ||
            keys.has(effect.id)) {
          throw new Error("Invalid or duplicate impact effect: " + id);
        }
        keys.add(effect.id);
      }
    }
    // C6.6 6c: secondary effects (stagger, off balance, slow).
    for (const effect of move.secondaryEffects ?? []) {
      if (!["stagger", "off_balance", "slow"].includes(effect.kind) || !(effect.ms > 0) || !Number.isFinite(effect.ms) ||
          (effect.kind === "slow") !== (effect.speedFactor !== undefined) ||
          effect.speedFactor !== undefined && !(effect.speedFactor > 0 && effect.speedFactor < 1) ||
          effect.regions?.some(r => !/^[a-z][a-z0-9_]*$/.test(r))) {
        throw new Error("Invalid secondary effect: " + id);
      }
    }
    if(move.pattern){
      const {kind,feintAtTicks=[],swingLeadTicks=180}=move.pattern;
      const hits=move.hits??[{offsetTicks:move.impactOffsetTicks}];
      if(move.delivery!=="melee_contact"||!["flurry","feint","delayed"].includes(kind)||
          !Number.isSafeInteger(swingLeadTicks)||swingLeadTicks<120||swingLeadTicks>400||
          (kind==="flurry" && hits.length<2) ||
          (kind!=="flurry" && hits.length!==1) ||
          (kind!=="feint" && feintAtTicks.length>0)||
          (kind==="feint" && feintAtTicks.length===0)||
          feintAtTicks.length>3||
          hits[0]!.offsetTicks<=swingLeadTicks+80)
        throw new Error("Invalid enemy attack pattern: "+id);
      let last=0;
      for(const cue of feintAtTicks){
        if(!Number.isSafeInteger(cue)||cue<150||cue<=last||
            cue>=move.impactOffsetTicks-swingLeadTicks-200)
          throw new Error("Feint cue must precede real impact: "+id);
        last=cue;
      }
      for(let i=1;i<hits.length;i++){
        if(hits[i]!.offsetTicks-hits[i-1]!.offsetTicks<=swingLeadTicks+80)
          throw new Error("Pattern strikes must leave separate defense windows: "+id);
      }
    }
    validatePolicy(move.reactionPolicy);
    const counterPolicy = move.counterPolicy;
    if (counterPolicy) {
      if (!["allow", "deny", "override"].includes(counterPolicy.mode) ||
          (counterPolicy.mode === "override" && !counterPolicy.counterId) ||
          (counterPolicy.mode !== "override" && counterPolicy.counterId !== undefined) ||
          (counterPolicy.counterId && !catalog.counters?.[counterPolicy.counterId])) {
        throw new Error("Invalid move-level perfect counter policy: " + id);
      }
    }
    if (move.turnPolicy) validateAttackTurnPolicy(move.turnPolicy);
    if (move.offensiveTiming) validateOffensiveTiming(move.offensiveTiming,move.impactOffsetTicks);
    validateTimingReferences(move.timingProfileOverrides, catalog, "attack " + id);
    if (move.hits !== undefined) {
      if (move.hits.length < 1 || move.hits.length > 16) {
        throw new Error("Attack must contain between one and sixteen impact markers.");
      }
      const hitIds = new Set<string>();
      let previous = 0;
      for (const hit of move.hits) {
        if (!hit.id || hitIds.has(hit.id) || !Number.isSafeInteger(hit.offsetTicks) ||
            hit.offsetTicks <= previous || hit.offsetTicks > 600_000) {
          throw new Error("Attack hit IDs and offsets must be unique and strictly increasing.");
        }
        if (hit.damageMultiplier !== undefined &&
            (!Number.isFinite(hit.damageMultiplier) ||
             hit.damageMultiplier <= 0 || hit.damageMultiplier > 10)) {
          throw new Error("Invalid hit damage multiplier.");
        }
        validateTimingReferences(hit.timingProfileOverrides, catalog, "attack hit " + hit.id);
        hitIds.add(hit.id);
        previous = hit.offsetTicks;
      }
      if (move.hits[0]!.offsetTicks !== move.impactOffsetTicks) {
        throw new Error("First hit offset must equal the legacy impact offset.");
      }
    }
  }
  for (const [id, defense] of Object.entries(catalog.defenses)) {
    assertId(id);
    if (defense.id !== id || !known(defense.technique, TECHNIQUES)) throw new Error("Invalid defense definition: " + id);
    if (defense.impactEffects) {
      const effects=new Set<string>();
      for(const effect of defense.impactEffects) {
        if(!/^[a-z][a-z0-9_]*$/.test(effect.id) ||
           !["damage","critical"].includes(effect.when) ||
           effects.has(effect.id)) {
          throw new Error("Invalid defensive impact effect: "+id);
        }
        effects.add(effect.id);
      }
    }
    nonnegative(defense.resourceCost, "defense cost");
    for (const [ticks, what] of [[defense.meleeClearanceTicks, "melee"], [defense.rangedClearanceTicks, "ranged"]] as const) {
      if (ticks !== undefined && (!Number.isSafeInteger(ticks) || ticks < 0 || ticks > 300)) {
        throw new Error(`Invalid ${what} clearance ticks: ` + id);
      }
    }
    const clash = defense.projectileInterception;
    if (clash?.flight) {
      const flight=clash.flight;
      if(!Number.isFinite(flight.minSpeed)||flight.minSpeed<0||
         !Number.isFinite(flight.maxSpeed)||flight.maxSpeed<flight.minSpeed||
         !Number.isSafeInteger(flight.releaseDelayTicks)||
         flight.releaseDelayTicks<0||flight.releaseDelayTicks>2000||
         !Number.isFinite(flight.gravity.x)||!Number.isFinite(flight.gravity.y)||
         !Number.isFinite(flight.gravity.z)||
         !Number.isFinite(flight.contactRadiusMeters)||flight.contactRadiusMeters<=0||
         !Number.isFinite(flight.targetRadiusMeters)||flight.targetRadiusMeters<=0){
        throw new Error("Invalid interception flight configuration: "+id);
      }
    }
    if (clash) {
      if (defense.technique !== "projectile_intercept" ||
          !Number.isFinite(clash.power) || clash.power <= 0 ||
          !Number.isFinite(clash.continuationDamage) || clash.continuationDamage <= 0 ||
          !Number.isSafeInteger(clash.launchLeadTicks) ||
          !Number.isSafeInteger(clash.clashLeadTicks) ||
          !Number.isSafeInteger(clash.continuationTicks) ||
          clash.launchLeadTicks < 100 || clash.launchLeadTicks > 10000 ||
          clash.clashLeadTicks < 40 || clash.clashLeadTicks >= clash.launchLeadTicks ||
          clash.continuationTicks < 100 || clash.continuationTicks > 10000 ||
          (clash.deadband !== undefined &&
            (!Number.isFinite(clash.deadband) || clash.deadband < 0))) {
        throw new Error("Invalid projectile interception specification: " + id);
      }
      for (const [grade, multiplier] of Object.entries(clash.gradePower ?? {})) {
        if (!["perfect","good","partial","miss"].includes(grade) ||
            !Number.isFinite(multiplier) || multiplier < 0 || multiplier > 10) {
          throw new Error("Invalid interception grade power: " + grade);
        }
      }
    }
    if (defense.perfectCounterId && !catalog.counters?.[defense.perfectCounterId]) {
      throw new Error("Defense references an unknown perfect counter: " + defense.id);
    }
    if (defense.perfectEnergyRefund !== undefined) {
      nonnegative(defense.perfectEnergyRefund, "perfect defense refund");
      if (!Number.isSafeInteger(defense.perfectEnergyRefund) || defense.perfectEnergyRefund > 20) {
        throw new Error("Invalid perfect defense Energy refund.");
      }
    }
    nonnegative(defense.cooldownTurns, "cooldown");
    if (!Number.isInteger(defense.cooldownTurns)) throw new Error("Cooldown must be an integer.");
    if (!catalog.timings[defense.timingProfileId] || !catalog.outcomes[defense.outcomeProfileId] ||
        (defense.timingOverrideProfileId !== undefined &&
          !catalog.timings[defense.timingOverrideProfileId])) {
      throw new Error("Unknown timing or outcome profile: " + id);
    }
    const deliveries = defense.grantsAgainst ?? [];
    if (new Set(deliveries).size !== deliveries.length || deliveries.some(d => !known(d, DELIVERIES))) {
      throw new Error("Invalid granted defense delivery: " + id);
    }
  }
  for (const [id, counter] of Object.entries(catalog.counters ?? {})) {
    assertId(id);
    if (counter.id !== id || !["ranged_projectile", "melee_contact"].includes(counter.delivery) ||
        (counter.delivery === "ranged_projectile" && counter.presentation !== "bow_shot") ||
        (counter.delivery === "melee_contact" && counter.presentation !== "sword_riposte") ||
        !Number.isSafeInteger(counter.impactOffsetTicks) ||
        counter.impactOffsetTicks < 100 || counter.impactOffsetTicks > 10_000 ||
        !Number.isFinite(counter.damage) || counter.damage <= 0 ||
        (counter.reachMeters !== undefined && !(counter.reachMeters > 0 && counter.reachMeters <= 10))) {
      throw new Error("Invalid authored counter: " + id);
    }
    if (!["pierce", "slash", "blunt", "divine"].includes(counter.damageType)) {
      throw new Error("Unknown counter damage type: " + id);
    }
  }
  for (const [id, equipment] of Object.entries(catalog.equipment)) {
    assertId(id);
    if (equipment.id !== id || !equipment.label) throw new Error("Invalid equipment: " + id);
    nonnegative(equipment.switchCost, "switch cost");
    if (equipment.evadeClearanceShare !== undefined &&
        (!(equipment.evadeClearanceShare >= 0) || equipment.evadeClearanceShare > 1)) {
      throw new Error("Invalid evade clearance share: " + id);
    }
    if (new Set(equipment.attackMoveIds).size !== equipment.attackMoveIds.length ||
        new Set(equipment.defenseMoveIds).size !== equipment.defenseMoveIds.length) {
      throw new Error("Duplicate equipment move references: " + id);
    }
    if (equipment.attackMoveIds.some(move => !catalog.attacks[move]) ||
        equipment.defenseMoveIds.some(move => !catalog.defenses[move])) {
      throw new Error("Equipment references unknown move: " + id);
    }
    // Phase 6b: an opening is taken with one of the weapon's own attacks.
    for (const [cause, move] of Object.entries(equipment.openingAttackIds ?? {})) {
      if (!OPENING_CAUSES.includes(cause as OpeningCause) || !move || !equipment.attackMoveIds.includes(move)) {
        throw new Error("Invalid opening attack on " + id + ": " + cause);
      }
    }
  }
  for (const [delivery, perTechnique] of Object.entries(catalog.reactionTimingDefaults ?? {})) {
    if (!known(delivery, DELIVERIES)) throw new Error("Invalid default timing delivery.");
    validateTimingReferences(perTechnique, catalog, "delivery " + delivery);
  }
  for (const [id, timing] of Object.entries(catalog.timings)) {
    assertId(id);
    validateTimingProfile(timing);
  }
  for (const [id, outcome] of Object.entries(catalog.outcomes)) {
    assertId(id);
    for (const grade of ["perfect", "good", "partial", "miss"] as const) {
      nonnegative(outcome[grade], "damage multiplier");
    }
  }
}

/**
 * Shared data. "Bow intercepts ranged" is an equipped defense technique,
 * not a hardcoded exception in the resolver.
 */
/** C6.6 6c: an arrow in a leg: the body moves at 70% for 4 s (tunable). */
export const LEG_WOUND_SLOW = { kind: "slow", ms: 4000, speedFactor: .7, regions: ["left_leg", "right_leg"] } as const satisfies MoveEffectSpec;
export const DEFAULT_COMBAT_CATALOG: CombatCatalog = {
  equipment: {
    // Phase 6b: a bow takes an opening (an arrow that missed it, one it
    // dodged) with a quick draw; a blade strikes an archer exposed in its
    // reach with a rapid slash.
    bow: { id: "bow", label: "Longbow", basicAttackId: "arrow", attackMoveIds: ["arrow", "quick_draw", "recover_shot"], defenseMoveIds: ["evade", "countershot"], switchCost: 2,
      openingAttackIds: { missed: "quick_draw", dodge: "quick_draw" },
      // Owner (16 Dec): a bow is light: the archer is off a blade's line in
      // half the time a heavy weapon's wielder needs (90 ms, not 180).
      evadeClearanceShare: .5 },
    sword: { id: "sword", label: "Sword", basicAttackId: "slash", attackMoveIds: ["rapid_slash", "slash", "thrust", "kick", "feint_slash", "heavy_crush"], defenseMoveIds: ["evade", "blade_deflect"], switchCost: 2,
      openingAttackIds: { exposed: "rapid_slash" } },
    // Nothing in the hands, or both busy with a weapon (rearm): a kick and
    // the feet are all there is. Nobody carries it as a weapon.
    fists: { id: "fists", label: "Bare hands", basicAttackId: "kick", attackMoveIds: ["kick"], defenseMoveIds: ["evade"], switchCost: 0 },
  },
  attacks: {
    // Precision Arrow: 2 Energy (a slash's price: at range it is the safer
    // blow, so not also the cheaper one), at most 3 a turn: Energy decides.
    arrow: { id: "arrow", delivery: "ranged_projectile", damage: 18, reachMeters: 36, engageRangeMeters: 36, impactOffsetTicks: 1150, resourceCost: 2,
      damageType: "pierce", targeting: { mode: "free_aim", precisionCriticalMultiplier: 1.4 },
      turnPolicy: { continuation: "continue", maxUsesPerTurn: 3 },
      // C6.6 6c: an arrow in the leg slows the body for a while.
      secondaryEffects: [LEG_WOUND_SLOW],
      // A drawn shot's beat: let go once the aim settles at full draw (a
      // wider window than a blade's: a draw is held, a swing is not).
      offensiveTiming: { ...STANDARD_RHYTHM,targetOffsetTicks:715,goodWindowTicks:250,perfectWindowTicks:100 } },
    // Phase 6b: a snap shot: nocked, drawn and loosed in one motion, aimed
    // but not settled (it strays). Free as a turn's first action (as the
    // blade's rapid slash), and a bow's counter through an opening, which
    // needs room to draw.
    quick_draw: { id: "quick_draw", delivery: "ranged_projectile", damage: 9, reachMeters: 36, engageRangeMeters: 36, impactOffsetTicks: 650, resourceCost: 0,
      damageType: "pierce", targeting: { mode: "actor", spreadMeters: .15 }, openingMinRangeMeters: 2,
      secondaryEffects: [LEG_WOUND_SLOW],
      turnPolicy: { continuation: "continue", firstActionOnly: true, freeAction: true, maxUsesPerTurn: 1 } },
    recover_shot: { id: "recover_shot", delivery: "ranged_projectile", damage: 8, reachMeters: 36, engageRangeMeters: 36, impactOffsetTicks: 1150, resourceCost: 0,
      damageType: "pierce", targeting: { mode: "actor" },
      // Owner (16 Dec): automatic, and free of stamina and Energy; it needs
      // range and a steady stance (its stray under pressure or on the move
      // is doubled).
      staminaFree: true, steadiness: 2,
      turnPolicy: { continuation: "end", maxUsesPerTurn: 1, energyGainOnCompletion: 2 } },
    rapid_slash: { id: "rapid_slash", delivery: "melee_contact", damage: 9, reachMeters: 1.9,
      engageRangeMeters: 15, impactOffsetTicks: 720, resourceCost: 0,
      damageType: "slash", targeting: { mode: "actor" }, intent: "slash",
      turnPolicy: { continuation: "continue", firstActionOnly: true, freeAction: true, maxUsesPerTurn: 1 },
      // C6.6 6c: the quick cut that catches an archer up close throws it
      // off balance: the blade may follow up (one mistake is costly).
      secondaryEffects: [{ kind: "off_balance", ms: 700 }],
      offensiveTiming: { ...STANDARD_RHYTHM,targetOffsetTicks:560,goodWindowTicks:95,perfectWindowTicks:40 } },
    slash: { id: "slash", delivery: "melee_contact", damage: 22, reachMeters: 1.9, engageRangeMeters: 15, impactOffsetTicks: 1450, resourceCost: 2,
      damageType: "slash", targeting: { mode: "actor" }, intent: "slash",
      turnPolicy: { continuation: "continue", maxUsesPerTurn: 3 },
      offensiveTiming: { ...STANDARD_RHYTHM,targetOffsetTicks:1240 } },
    // C6.6 Phase 5: a swing begun and broken off before it lands (the feint
    // cue), then the real one: a defender who answers the first is still
    // recovering when the second comes. The opponent's deceiver, the same
    // rule for the player.
    feint_slash: { id: "feint_slash", delivery: "melee_contact", damage: 14, reachMeters: 1.9, engageRangeMeters: 15, impactOffsetTicks: 1460, resourceCost: 2,
      damageType: "slash", targeting: { mode: "actor" }, intent: "slash",
      pattern: { kind: "feint", feintAtTicks: [900], swingLeadTicks: 210 },
      turnPolicy: { continuation: "end", maxUsesPerTurn: 1 } },
    // Phase 3b: a point attack through an opening; narrow, stiff once
    // committed, a little longer reach.
    thrust: { id: "thrust", delivery: "melee_contact", damage: 20, reachMeters: 2.1, engageRangeMeters: 15, impactOffsetTicks: 1450, resourceCost: 2,
      damageType: "pierce", targeting: { mode: "actor" }, intent: "thrust",
      turnPolicy: { continuation: "continue", maxUsesPerTurn: 2 },
      offensiveTiming: { ...STANDARD_RHYTHM,targetOffsetTicks:1240 } },
    // Phase 4: a quick front kick that drives the target back (its intent's
    // pushMeters): space for the blade, little damage.
    kick: { id: "kick", delivery: "melee_contact", damage: 6, reachMeters: 1.3, engageRangeMeters: 15, impactOffsetTicks: 650, resourceCost: 1,
      damageType: "blunt", targeting: { mode: "actor" }, intent: "kick",
      turnPolicy: { continuation: "continue", maxUsesPerTurn: 1 },
      secondaryEffects: [{ kind: "off_balance", ms: 900 }],
      offensiveTiming: { ...STANDARD_RHYTHM,targetOffsetTicks:500,goodWindowTicks:95,perfectWindowTicks:40 } },
    heavy_crush: {
      id: "heavy_crush", delivery: "melee_contact", damage: 26,
      reachMeters: 2, engageRangeMeters: 15, impactOffsetTicks: 1850, resourceCost: 4,
      damageType: "blunt", targeting: { mode: "actor" }, intent: "heavy_strike",
      turnPolicy: { continuation: "end", maxUsesPerTurn: 1 },
      secondaryEffects: [{ kind: "stagger", ms: 800 }],
      reactionPolicy: { mode: "inherit", deny: ["weapon_deflect"] },
      counterPolicy: { mode: "deny" },
      timingProfileOverrides: { dodge: "heavy_dodge" },
      offensiveTiming: { ...STANDARD_RHYTHM,targetOffsetTicks:1590,goodWindowTicks:135,perfectWindowTicks:55,
        goodBonus:.10,perfectBonus:.20,chainBonusPerHit:.04 },
    },
  },
  defenses: {
    evade: { id: "evade", technique: "dodge", resourceCost: 1, cooldownTurns: 0, timingProfileId: "standard", outcomeProfileId: "dodge",
      // Phase 2 (Tejas, 11 Dec): a dodge must be pressed early enough for
      // the body to clear the blade. Physics stage 1: the body moves on its
      // dodge clip's own curve now (the old 80 ms assumed a 4.7 m/s burst
      // from the first frame, a slide). Measured on the clips (source m) in
      // the first 180 ms: the quick strafes 0.43-0.65 m, the hop back from
      // its push-off 0.35 m; in 140 ms a strafe is 0.32-0.51 m off an
      // arrow's line. So the press comes 180 ms ahead of a blade and 140 ms
      // ahead of an arrow. Whether that clears a given blade is the evasion
      // check's (the blade's path against the body on the clip).
      meleeClearanceTicks: 180, rangedClearanceTicks: 140 },
    // 7a (owner, 15 Dec): the guard and the parry are one defence along
    // its timing. Pressed close to the blow it deflects (good: no damage,
    // an opening; perfect: the riposte, and Energy back plus one). Pressed
    // earlier, the guard is up in time: a block (partial: a share gets
    // through, no opening). A mistimed parry falls back to a block.
    blade_deflect: { id: "blade_deflect", technique: "weapon_deflect", resourceCost: 1, cooldownTurns: 0, timingProfileId: "standard", outcomeProfileId: "parry", perfectEnergyRefund: 1, perfectEnergyGain: 1 },
    // 7a: a shield's guard (carried, EncounterActor.carriedDefenseMoveIds):
    // the same timing, a smaller share through a block, and raised against
    // arrows as well (its own timing for both). Arrows stuck in it and its
    // wear are 7c.
    shield_guard: { id: "shield_guard", technique: "weapon_deflect", resourceCost: 1, cooldownTurns: 0, timingProfileId: "standard",
      timingOverrideProfileId: "shield_guard", outcomeProfileId: "shield", perfectEnergyRefund: 1, perfectEnergyGain: 1 },
    countershot: { id: "countershot", technique: "projectile_intercept", resourceCost: 2, cooldownTurns: 0, timingProfileId: "standard", outcomeProfileId: "parry", perfectEnergyRefund: 0 },
  },
  counters: {
    sword_riposte: {
      id: "sword_riposte", delivery: "melee_contact", damage: 30,
      damageType: "slash", impactOffsetTicks: 560, presentation: "sword_riposte",
    },
    bow_countershot: {
      id: "bow_countershot", delivery: "ranged_projectile", damage: 22,
      damageType: "pierce", impactOffsetTicks: 710, presentation: "bow_shot",
    },
  },
  timings: {
    // Fallback for authored content that does not yet select delivery defaults.
    standard: { earlyTicks: 380, lateTicks: 280, perfectTicks: 90, goodTicks: 200 },
    // Melee: a defence must beat the blow (owner, 11 Dec): no late side, so
    // the hit reaction plays the instant the blade lands (a 120 ms late
    // window held it back after contact).
    melee_dodge: { earlyTicks: 280, lateTicks: 0, perfectTicks: 65, goodTicks: 140 },
    // 7a: the guard is up from 600 ms before the blow (a block); within
    // 100 ms it deflects, within 45 ms perfectly (was 130 / 70 / 35).
    melee_parry: { earlyTicks: 600, lateTicks: 0, perfectTicks: 45, goodTicks: 100 },
    shield_guard: { earlyTicks: 600, lateTicks: 0, perfectTicks: 45, goodTicks: 100 },
    ranged_dodge: { earlyTicks: 170, lateTicks: 90, perfectTicks: 50, goodTicks: 95 },
    ranged_parry: { earlyTicks: 90, lateTicks: 50, perfectTicks: 25, goodTicks: 50 },
    heavy_dodge: { earlyTicks: 360, lateTicks: 0, perfectTicks: 75, goodTicks: 150 },
  },
  reactionTimingDefaults: {
    melee_contact: {
      dodge: "melee_dodge",
      weapon_deflect: "melee_parry",
    },
    ranged_projectile: {
      dodge: "ranged_dodge",
      weapon_deflect: "ranged_parry",
      projectile_intercept: "ranged_parry",
    },
  },
  outcomes: {
    dodge: { perfect: 0, good: 0, partial: 0.36, miss: 1 },
    // 7a: a deflection lets nothing through; a block (partial) a share.
    parry: { perfect: 0, good: 0, partial: 0.3, miss: 1 },
    shield: { perfect: 0, good: 0, partial: 0.12, miss: 1 },
  },
  anatomies: {
    humanoid: {
      id: "humanoid", defaultRegionId: "torso",
      regions: {
        head: { id: "head", vulnerabilityMultiplier: 1.5, criticalEligible: true, staggerMultiplier: 0.3 },
        neck: { id: "neck", vulnerabilityMultiplier: 1.2, criticalEligible: true, staggerMultiplier: 0.25 },
        torso: { id: "torso", vulnerabilityMultiplier: 1, criticalEligible: false },
        right_arm: { id: "right_arm", vulnerabilityMultiplier: 0.85, criticalEligible: false, staggerMultiplier: 0.15 },
        left_arm: { id: "left_arm", vulnerabilityMultiplier: 0.85, criticalEligible: false, staggerMultiplier: 0.15 },
        right_leg: { id: "right_leg", vulnerabilityMultiplier: 0.8, criticalEligible: false, staggerMultiplier: 0.2 },
        left_leg: { id: "left_leg", vulnerabilityMultiplier: 0.8, criticalEligible: false, staggerMultiplier: 0.2 },
      },
    },
    horned_beast: {
      id: "horned_beast", defaultRegionId: "body",
      regions: {
        body: { id: "body", vulnerabilityMultiplier: 1, criticalEligible: false },
        horn: { id: "horn", vulnerabilityMultiplier: 1.8, criticalEligible: true, staggerMultiplier: 0.5 },
        tail: { id: "tail", vulnerabilityMultiplier: 0.7, criticalEligible: false },
      },
    },
  },
  armor: {
    iron_helmet: {
      id: "iron_helmet", label: "Iron Helmet",
      coverage: [{ regionId: "head", protection: 0.55, suppressesCritical: true,
        damageTypeModifiers: { pierce: 1, blunt: 0.55, divine: 0.4 } }],
    },
    chestplate: {
      id: "chestplate", label: "Chestplate",
      coverage: [{ regionId: "torso", protection: 0.4, damageTypeModifiers: { blunt: 0.55 } }],
    },
    horn_guard: {
      id: "horn_guard", label: "Horn Guard",
      coverage: [{ regionId: "horn", protection: 0.65, suppressesCritical: true }],
    },
  },
};
