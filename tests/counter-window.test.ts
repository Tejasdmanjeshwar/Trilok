import { EncounterSession } from "../apps/web/src/combat/EncounterSession";
import { describe, expect, it } from "vitest";
import {
  COUNTER_WINDOW_DAMAGE_SHARE, COUNTER_WINDOW_TICKS, counterWindowRefusal, endTurn, getLegalReactions,
  queueAttack, resolveCounter, resolveReaction, takeCounterWindow, type EncounterState,
} from "../packages/combat/src/index";
import { createPreviewEncounter, PREVIEW_CATALOG } from "../apps/web/src/combat/preview-encounter";

/** C6.6 Phase 5 (plan 11.3): an opening the defender may take, not a guaranteed counter. */
function swordDuel(): EncounterState {
  const s = createPreviewEncounter();
  return {...s, actors: {...s.actors, hero: {...s.actors.hero!, equippedId: "sword"},
    enemy: {...s.actors.enemy!, equippedId: "rakshasa_sword"}}};
}
function slashAt(defense: string | null, grade: "perfect" | "good", contact: boolean | undefined) {
  const state = queueAttack(swordDuel(), {attackerId: "hero", defenderId: "enemy", moveId: "slash",
    distanceAtStartMeters: 1.7, startedTick: 100}, PREVIEW_CATALOG);
  const option = defense ? getLegalReactions(state, PREVIEW_CATALOG).find(o => o.moveId === defense)! : null;
  // Perfect: on its target; good: just outside the perfect band, early.
  const tick = option ? option.targetTick - (grade === "perfect" ? 0 : option.timing.perfectTicks + 5) : state.pending!.impactTick;
  return resolveReaction(state, {defenderId: "enemy", defenseMoveId: defense, reactionTick: option ? tick : null,
    resolvedTick: state.pending!.impactTick, distanceAtImpactMeters: 1.7,
    ...(contact === undefined ? {} : {contact})}, PREVIEW_CATALOG);
}

describe("C6.6 Phase 5 counter windows", () => {
  it("a good parry opens a window; taken in time it counters for its share of the riposte", () => {
    const r = slashAt("blade_deflect", "good", true);
    expect(r.outcome.grade).toBe("good");
    expect(r.outcome.counter).toBeNull();
    const w = r.state.counterWindow!;
    expect(w).toMatchObject({actorId: "enemy", againstId: "hero", counterId: "sword_riposte", cause: "parry"});
    expect(w.closesTick - w.opensTick).toBe(COUNTER_WINDOW_TICKS.parry);
    const taken = takeCounterWindow(r.state, PREVIEW_CATALOG, "enemy", w.opensTick + 200, 1.7);
    expect(taken.counterWindow).toBeNull();
    expect(taken.pendingCounter!.damage).toBe(Math.round(30 * COUNTER_WINDOW_DAMAGE_SHARE.parry));
    const hit = resolveCounter(taken, taken.pendingCounter!.impactTick, PREVIEW_CATALOG,{actualRegionId:"torso"});
    expect(hit.outcome).toMatchObject({attackerId: "enemy", defenderId: "hero"});
  });
  it("a perfect parry still ripostes on its own (no window)", () => {
    const r = slashAt("blade_deflect", "perfect", true);
    expect(r.outcome.counter?.presentation).toBe("sword_riposte");
    expect(r.state.counterWindow ?? null).toBeNull();
  });
  it("an evading dodge or a blow that missed opens one; a dodge the blade touched does not", () => {
    expect(slashAt("evade", "perfect", false).state.counterWindow?.cause).toBe("dodge");
    expect(slashAt(null, "perfect", false).state.counterWindow?.cause).toBe("missed");
    expect(slashAt("evade", "perfect", true).state.counterWindow ?? null).toBeNull();
    // A blow that landed opens nothing.
    expect(slashAt(null, "perfect", true).state.counterWindow ?? null).toBeNull();
  });
  it("is not guaranteed: it closes, the counter must reach, and only its owner may take it", () => {
    const r = slashAt("evade", "perfect", false);
    const w = r.state.counterWindow!;
    expect(counterWindowRefusal(r.state, PREVIEW_CATALOG, "enemy", w.closesTick + 1, 1.7)).toBe("closed");
    expect(counterWindowRefusal(r.state, PREVIEW_CATALOG, "enemy", w.opensTick + 10, 2.9)).toBeNull();
    expect(counterWindowRefusal(r.state, PREVIEW_CATALOG, "enemy", w.opensTick + 10, 3.2)).toBe("out_of_reach");
    expect(counterWindowRefusal(r.state, PREVIEW_CATALOG, "hero", w.opensTick + 10, 1.7)).toBe("none");
    expect(counterWindowRefusal(r.state, PREVIEW_CATALOG, "enemy", w.opensTick + 10, 1.7)).toBeNull();
    expect(() => takeCounterWindow(r.state, PREVIEW_CATALOG, "enemy", w.closesTick + 1, 1.7)).toThrow(/closed/);
  });
  it("releases an ignored counter window after its inclusive closing tick", () => {
    const session = new EncounterSession();
    session.state = slashAt("evade", "perfect", false).state;
    const window = session.state.counterWindow!;
    const balanced = () => ({balanced:true, staminaShare:1});
    session.advance(window.closesTick + .5, balanced);
    expect(session.state.counterWindow).toBe(window);
    session.advance(window.closesTick + 1, balanced);
    expect(session.state.counterWindow).toBeNull();
    expect(session.legalAttacks("hero", 1.7)).toContain("overhead_slash");
  });
  it("closes when the attacker acts again first", () => {
    const r = slashAt("evade", "perfect", false);
    expect(r.state.counterWindow).toBeTruthy();
    // Whoever acts next: a queued attack closes the opening.
    const s = r.state.activeActorId === "hero" ? r.state : endTurn(r.state, r.state.activeActorId);
    const next = queueAttack(s, {attackerId: s.activeActorId, defenderId: s.activeActorId === "hero" ? "enemy" : "hero",
      moveId: s.activeActorId === "hero" ? "slash" : "rakshasa_rapid_slash", distanceAtStartMeters: 1.7,
      startedTick: r.state.counterWindow!.opensTick + 350}, PREVIEW_CATALOG);
    expect(next.counterWindow).toBeNull();
  });
});
