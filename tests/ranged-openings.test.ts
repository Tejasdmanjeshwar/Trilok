import { describe, expect, it } from "vitest";
import {
  COUNTER_WINDOW_DAMAGE_SHARE, EXPOSED_OPENINGS_PER_TURN, counterWindowRefusal, deferCounterWindow, endTurn, exposedOffer, exposedReach,
  openExposedWindow, queueAttack, queueOpeningAttack, resolveReaction, validateCombatCatalog,
  type EncounterState, type ProjectileAttackGeometry,
} from "../packages/combat/src/index";
import { ENEMY_PROFILES, OPENING_UTILITY, openingTerms } from "../packages/combat-ai/src/index";
import { createPreviewEncounter, PREVIEW_CATALOG } from "../apps/web/src/combat/preview-encounter";
import { MOVING_SHOT, movingShot, shotPlan, SHOT_TIMING } from "../apps/web/src/combat/ShotTiming";

/** C6.6 Phase 6b (owner, 13 Dec): openings for any weapon; a bow's quick draw. */
const C = PREVIEW_CATALOG;
function duel(hero: string, enemy: string): EncounterState {
  // These fixtures explicitly exercise legacy out-of-turn openings and refunds.
  const base = createPreviewEncounter();
  const s = {...base, rules: {...base.rules, flow: "turns" as const}};
  return {...s, actors: {...s.actors, hero: {...s.actors.hero!, equippedId: hero},
    enemy: {...s.actors.enemy!, equippedId: enemy}}};
}
/** A straight shot leaving at `release` (the geometry the rules carry). */
function shot(start: number, release: number): ProjectileAttackGeometry {
  return {
    incoming: {kind: "ballistic", startTick: release, origin: {x: 0, y: 1.5, z: 0}, velocity: {x: 0, y: 0, z: 45},
      acceleration: {x: 0, y: 0, z: 0}},
    defenderLaunchOrigin: {x: 0, y: 1.5, z: 9},
    attackerPosition: {kind: "ballistic", startTick: start, origin: {x: 0, y: 1.2, z: 0},
      velocity: {x: 0, y: 0, z: 0}, acceleration: {x: 0, y: 0, z: 0}},
  };
}
/** The enemy archer's arrow, missed (no defence). */
function missedArrow() {
  const s = endTurn(duel("bow", "rakshasa_bow"), "hero");
  const q = queueAttack(s, {attackerId: "enemy", defenderId: "hero", moveId: "rakshasa_arrow",
    distanceAtStartMeters: 9, startedTick: 1000, intendedRegionId: null}, C);
  return resolveReaction(q, {defenderId: "hero", defenseMoveId: null, reactionTick: null,
    resolvedTick: q.pending!.impactTick, distanceAtImpactMeters: 9, contact: false, actualRegionId: null}, C);
}

describe("C6.6 Phase 6b ranged openings", () => {
  it("the catalog is valid, and each weapon takes an opening with one of its own attacks", () => {
    expect(() => validateCombatCatalog(C)).not.toThrow();
    expect(C.equipment.rakshasa_bow!.openingAttackIds).toMatchObject({missed: "rakshasa_quick_draw"});
    expect(() => validateCombatCatalog({...C, equipment: {...C.equipment,
      bow: {...C.equipment.bow!, openingAttackIds: {missed: "slash"}}}})).toThrow(/opening attack/);
  });
  it("an arrow that missed opens the archer's quick draw (out of turn, free, at a share of its damage)", () => {
    const r = missedArrow();
    const w = r.state.counterWindow!;
    expect(w).toMatchObject({actorId: "hero", againstId: "enemy", cause: "missed", attackId: "quick_draw", chain: 1});
    const energy = r.state.actors.hero!.resource;
    const t = queueOpeningAttack(r.state, C, {attackerId: "hero", distanceAtStartMeters: 9, startedTick: w.opensTick + 200,
      intendedRegionId: null});
    expect(t.pending).toMatchObject({attackerId: "hero", defenderId: "enemy", moveId: "quick_draw",
      opening: {cause: "missed", damageShare: COUNTER_WINDOW_DAMAGE_SHARE.missed}});
    expect(t.actors.hero!.resource).toBe(energy);
    expect(t.counterWindow).toBeNull();
    const before = t.activeActorId, hp = t.actors.enemy!.hp;
    const hit = resolveReaction(t, {defenderId: "enemy", defenseMoveId: null, reactionTick: null,
      resolvedTick: t.pending!.impactTick, distanceAtImpactMeters: 9, contact: true, actualRegionId: "torso"}, C);
    expect(hp - hit.state.actors.enemy!.hp).toBe(Math.round(C.attacks.quick_draw!.damage * COUNTER_WINDOW_DAMAGE_SHARE.missed));
    // Out of turn: the turn it came in resumes, its budget untouched.
    expect(hit.state.phase).toBe("decision");
    expect(hit.state.activeActorId).toBe(before);
    expect(hit.state.turnBudget).toEqual(t.turnBudget);
  });
  it("needs room to draw, and an answer to an answer is the last", () => {
    const r = missedArrow();
    const w = r.state.counterWindow!;
    expect(counterWindowRefusal(r.state, C, "hero", w.opensTick + 10, 1.5)).toBe("too_close");
    expect(counterWindowRefusal(r.state, C, "hero", w.opensTick + 10, 2.5)).toBeNull();
    const t = queueOpeningAttack(r.state, C, {attackerId: "hero", distanceAtStartMeters: 9, startedTick: w.opensTick + 200});
    const miss = resolveReaction(t, {defenderId: "enemy", defenseMoveId: null, reactionTick: null,
      resolvedTick: t.pending!.impactTick, distanceAtImpactMeters: 9, contact: false, actualRegionId: null}, C);
    expect(miss.state.counterWindow ?? null).toBeNull();
  });
  it("a sword fighter dodging an arrow gets no opening it could never reach", () => {
    const s = endTurn(duel("sword", "rakshasa_bow"), "hero");
    const q = queueAttack(s, {attackerId: "enemy", defenderId: "hero", moveId: "rakshasa_arrow",
      distanceAtStartMeters: 9, startedTick: 1000}, C);
    const r = resolveReaction(q, {defenderId: "hero", defenseMoveId: null, reactionTick: null,
      resolvedTick: q.pending!.impactTick, distanceAtImpactMeters: 9, contact: false, actualRegionId: null}, C);
    expect(r.state.counterWindow ?? null).toBeNull();
  });
  it("an archer within a blade's reach in its turn is exposed (capped per turn), and a strike cuts its draw", () => {
    const s = duel("sword", "rakshasa_bow");
    const archerTurn = endTurn(s, "hero");
    const reach = exposedReach(archerTurn, C, "hero")!;
    expect(reach.max).toBeGreaterThan(1.9);
    expect(reach.attackId).toBe("rapid_slash"); // the blow a run into reach is measured for
    expect(openExposedWindow(archerTurn, C, "hero", 100, reach.max + .5)).toBe(archerTurn);
    expect(openExposedWindow(s, C, "enemy", 100, 1.5)).toBe(s); // a blade's own turn: nothing
    const open = openExposedWindow(archerTurn, C, "hero", 100, 1.5);
    expect(open.counterWindow).toMatchObject({actorId: "hero", againstId: "enemy", cause: "exposed",
      attackId: "rapid_slash", chain: 0});
    // The archer draws; the window stays open until its arrow leaves.
    const drawing = queueAttack(open, {attackerId: "enemy", defenderId: "hero", moveId: "rakshasa_arrow",
      distanceAtStartMeters: 1.5, startedTick: 200, projectileGeometry: shot(200, 900)}, C);
    expect(drawing.counterWindow?.cause).toBe("exposed");
    expect(counterWindowRefusal(drawing, C, "hero", 950, 1.5)).toBe("busy");
    const spent = drawing.actors.enemy!.resource;
    const cut = queueOpeningAttack(drawing, C, {attackerId: "hero", distanceAtStartMeters: 1.5, startedTick: 400});
    expect(cut.pending?.moveId).toBe("rapid_slash");
    expect(cut.actors.enemy!.resource).toBe(spent + C.attacks.rakshasa_arrow!.resourceCost);
    // Its strike dodged: the archer may answer once (chain 1).
    const dodged = resolveReaction(cut, {defenderId: "enemy", defenseMoveId: null, reactionTick: null,
      resolvedTick: cut.pending!.impactTick, distanceAtImpactMeters: 1.5, contact: false}, C);
    expect(dodged.state.counterWindow).toMatchObject({actorId: "enemy", cause: "missed", chain: 1});
    // At most EXPOSED_OPENINGS_PER_TURN in one turn.
    let st = archerTurn;
    for (let i = 0; i < EXPOSED_OPENINGS_PER_TURN; i++) st = {...openExposedWindow(st, C, "hero", 100 + i, 1.5), counterWindow: null};
    expect(openExposedWindow(st, C, "hero", 200, 1.5)).toBe(st);
  });
  it("defers a fighter's own opening, keeping its length (6c: it opens as the roll ends)", () => {
    const s = duel("sword", "rakshasa_bow");
    const archerTurn = endTurn(s, "hero");
    const open = openExposedWindow(archerTurn, C, "hero", 100, 1.5);
    const w = open.counterWindow!;
    const later = deferCounterWindow(open, "hero", 900);
    expect(later.counterWindow).toMatchObject({opensTick: 900, closesTick: w.closesTick + 800});
    expect(counterWindowRefusal(later, C, "hero", 500, 1.5)).toBe("closed");
    expect(counterWindowRefusal(later, C, "hero", 950, 1.5)).toBeNull();
    // Never earlier, never another fighter's.
    expect(deferCounterWindow(open, "hero", 50)).toBe(open);
    expect(deferCounterWindow(open, "enemy", 900)).toBe(open);
  });
  it("says why an exposed opening is refused (6c: a committed charge that arrives without one)", () => {
    const s = duel("sword", "rakshasa_bow");
    const archerTurn = endTurn(s, "hero");
    const reach = exposedReach(archerTurn, C, "hero")!;
    expect(exposedOffer(s, C, "hero", 100, 1.5)).toBe("its own turn");
    expect(exposedOffer(s, C, "enemy", 100, 1.5)).toBe("the turn's fighter is not an archer");
    expect(exposedOffer(archerTurn, C, "hero", 100, reach.max + .5)).toMatch(/^out of reach/);
    expect(exposedOffer(archerTurn, C, "hero", 100, 1.5)).toMatchObject({cause: "exposed", actorId: "hero"});
    let st = archerTurn;
    for (let i = 0; i < EXPOSED_OPENINGS_PER_TURN; i++) st = {...openExposedWindow(st, C, "hero", 100 + i, 1.5), counterWindow: null};
    expect(exposedOffer(st, C, "hero", 200, 1.5)).toMatch(/openings are spent/);
  });
});

describe("C6.6 Phase 6b: the precision beat moves with the blow", () => {
  const arrowAt = (input: object) => queueAttack(createPreviewEncounter(), {attackerId: "hero", defenderId: "enemy",
    moveId: "arrow", distanceAtStartMeters: 7, startedTick: 0, ...input}, C).pending!.offense!.policy.targetOffsetTicks;
  it("keeps the authored beat for an authored shot", () => {
    expect(arrowAt({})).toBe(C.attacks.arrow!.offensiveTiming!.targetOffsetTicks);
  });
  it("a drawn bow's fast shot has its beat at its release, before the arrow lands", () => {
    // Owner log 13 Dec: the beat stayed at +715 ms while the arrow hit at
    // +387 ms: it could never be pressed in time.
    expect(arrowAt({hitOffsetsTicks: [387], offenseBeatOffsetTicks: 254})).toBe(254);
    // Without a tell from the presentation, it keeps its share of the time.
    expect(arrowAt({hitOffsetsTicks: [575]})).toBe(Math.round(715 * 575 / 1150));
    // Never at or after the hit.
    expect(arrowAt({hitOffsetsTicks: [387], offenseBeatOffsetTicks: 900})).toBeLessThan(387);
  });
});

describe("C6.6 Phase 6b shooting", () => {
  it("a drawn bow looses at once (after its aim settles), never later than authored", () => {
    const drawn = shotPlan({authoredImpactMs: 1150, authoredReleaseMs: 715, readyInMs: 0, releaseLeadMs: 34, distanceMeters: 9});
    expect(drawn.releaseMs).toBe(SHOT_TIMING.settleMs + 34);
    expect(drawn.impactMs).toBe(Math.round(drawn.releaseMs + 9 / 45 * 1000));
    const empty = shotPlan({authoredImpactMs: 1150, authoredReleaseMs: 715, readyInMs: 900, releaseLeadMs: 34, distanceMeters: 9});
    expect(empty.releaseMs).toBe(715);
    expect(shotPlan({authoredImpactMs: 650, authoredReleaseMs: 404, readyInMs: 900, releaseLeadMs: 34, distanceMeters: 30}).impactMs).toBe(650);
  });
  it("an arrow never leaves before the archer faces its target (owner, 16 Dec: loosed 168 deg off)", () => {
    const base = {authoredImpactMs: 650, authoredReleaseMs: 404, readyInMs: 900, releaseLeadMs: 34, distanceMeters: 4};
    const faced = shotPlan({...base, faceInMs: 0}), turning = shotPlan({...base, faceInMs: 600});
    expect(faced.releaseMs).toBe(404);
    expect(turning.releaseMs).toBe(600);
    // It still flies its flight after the later release (never lands before it leaves).
    expect(turning.impactMs).toBeGreaterThan(turning.releaseMs);
  });
  it("loosing on the move is a skill: planted below it, paced and straying by haste above it", () => {
    expect(movingShot(0, 3)).toEqual({onTheMove: false, paceMps: 0, spreadMeters: 0});
    const capable = movingShot(.6, 3), elite = movingShot(.9, 3);
    expect(capable.onTheMove && elite.onTheMove).toBe(true);
    expect(capable.paceMps).toBeCloseTo(MOVING_SHOT.maxMps * .6);
    expect(elite.paceMps).toBeGreaterThan(capable.paceMps);
    expect(elite.spreadMeters).toBeLessThan(capable.spreadMeters);
    expect(movingShot(.9, 0).onTheMove).toBe(false);
  });
  it("the opponent's skill tiers rise in composure (archery on the move)", () => {
    const [n, c, e] = [ENEMY_PROFILES.novice, ENEMY_PROFILES.capable, ENEMY_PROFILES.elite].map(p => p.composure);
    expect(n!).toBeLessThan(MOVING_SHOT.minSkill);
    expect(c!).toBeGreaterThanOrEqual(MOVING_SHOT.minSkill);
    expect(e!).toBeGreaterThan(c!);
  });
});

describe("C6.6 Phase 6b opening utility", () => {
  it("weighs a finishing blow up, being answered and being hurt down", () => {
    const p = ENEMY_PROFILES.capable;
    const sum = (t: Record<string, number>) => Object.values(t).reduce((a, b) => a + b, 0);
    const plain = sum(openingTerms(p, {damage: 5, targetHp: 50, ownHpShare: .8, answerable: false}));
    expect(sum(openingTerms(p, {damage: 5, targetHp: 4, ownHpShare: .8, answerable: false}))).toBeCloseTo(plain + OPENING_UTILITY.finisher);
    expect(sum(openingTerms(p, {damage: 5, targetHp: 50, ownHpShare: .8, answerable: true}))).toBeLessThan(plain);
    expect(sum(openingTerms(p, {damage: 5, targetHp: 50, ownHpShare: .1, answerable: false}))).toBeLessThan(plain);
    // An elite takes more of them than a novice.
    expect(sum(openingTerms(ENEMY_PROFILES.elite, {damage: 5, targetHp: 50, ownHpShare: .8, answerable: true})))
      .toBeGreaterThan(sum(openingTerms(ENEMY_PROFILES.novice, {damage: 5, targetHp: 50, ownHpShare: .8, answerable: true})));
  });
});
