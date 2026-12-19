import { describe, expect, it } from "vitest";
import {
  DEFAULT_COMBAT_CATALOG, WEAPON_INTENTS, intentExecution, meleeExecution, meleeIntent, resolveMeleeIntent,
  validateCombatCatalog, validateMeleeIntents, type IntentCandidate,
} from "../packages/combat/src/index";

const ctx = (over: Partial<Parameters<typeof resolveMeleeIntent>[1]> = {}) => ({
  separationMeters: 1.5, bearingDegrees: 0, recoveringMs: 0, committed: false,
  candidates: [
    { id: "sweep-a", line: "sweep", reachMeters: 1.3, aimDegrees: 0 },
    { id: "thrust-a", line: "thrust", reachMeters: 1.1, aimDegrees: 8 },
    { id: "chop-a", line: "overhead", reachMeters: 1.2, aimDegrees: 0 },
  ] as IntentCandidate[],
  ...over,
});

describe("C6.6 Phase 3b: intents per weapon", () => {
  it("gives each of the first duel's weapons five to seven intents, validated with the catalog", () => {
    expect(() => validateMeleeIntents()).not.toThrow();
    expect(() => validateCombatCatalog(DEFAULT_COMBAT_CATALOG)).not.toThrow();
    for (const style of ["sword_shield", "greatsword"] as const) {
      const kinds = WEAPON_INTENTS[style].map(i => i.kind);
      expect(kinds.length).toBeGreaterThanOrEqual(5);
      expect(kinds.length).toBeLessThanOrEqual(7);
      expect(kinds).toEqual(expect.arrayContaining(["slash", "thrust", "heavy_strike", "guard", "counter", "feint"]));
    }
    // A greatsword reaches farther than a sword.
    expect(meleeIntent("greatsword", "slash")!.rangeMeters.max).toBeGreaterThan(meleeIntent("sword_shield", "slash")!.rangeMeters.max);
  });

  it("runs each attack with its intent's execution data, the move's own on top", () => {
    const thrust = intentExecution("sword_shield", DEFAULT_COMBAT_CATALOG.attacks.thrust!);
    expect(meleeExecution(thrust).arcDegrees).toBe(60);
    expect(meleeExecution(thrust).tracking.maxDegrees).toBe(8);
    const heavy = meleeExecution(intentExecution("greatsword", DEFAULT_COMBAT_CATALOG.attacks.heavy_crush!));
    expect(heavy.commitLeadTicks).toBe(450);
    expect(meleeExecution(intentExecution("sword_shield", {intent: "slash", execution: {arcDegrees: 90}})).arcDegrees).toBe(90);
    // No intent: the move's own data, as in Phase 3a.
    expect(intentExecution("sword_shield", {execution: {arcDegrees: 77}})).toEqual({arcDegrees: 77});
  });
});

describe("C6.6 Phase 3b: the resolver", () => {
  it("picks the clip whose attack line fits the intent, and its aim", () => {
    const thrust = resolveMeleeIntent(meleeIntent("sword_shield", "thrust")!, ctx());
    expect(thrust).toMatchObject({ status: "execute", candidateId: "thrust-a", line: "thrust", lineFits: true, aimDegrees: 8 });
    const heavy = resolveMeleeIntent(meleeIntent("greatsword", "heavy_strike")!, ctx());
    expect(heavy).toMatchObject({ status: "execute", candidateId: "chop-a", line: "overhead" });
    // The fighter's own pick first among equals (its style and variety).
    const slash = resolveMeleeIntent(meleeIntent("sword_shield", "slash")!, ctx());
    expect(slash).toMatchObject({ status: "execute", candidateId: "sweep-a" });
  });

  it("says so when no clip has the intent's line (no silent perfect attack)", () => {
    const r = resolveMeleeIntent(meleeIntent("sword_shield", "thrust")!, ctx({
      candidates: [{ id: "chop-a", line: "overhead", reachMeters: 1.2 }] }));
    expect(r).toMatchObject({ status: "execute", candidateId: "chop-a", lineFits: false });
    expect(r.stages.join(" ")).toMatch(/not this intent's/);
    const none = resolveMeleeIntent(meleeIntent("sword_shield", "slash")!, ctx({
      candidates: [{ id: "x", line: "sweep", reachMeters: null }] }));
    expect(none).toMatchObject({ status: "rejected", reason: "no_execution" });
  });

  it("fixes range and angle with footwork before commitment, within its limits", () => {
    const far = resolveMeleeIntent(meleeIntent("sword_shield", "slash")!, ctx({ separationMeters: 6 }));
    expect(far).toMatchObject({ status: "execute" });
    expect((far as {advanceMeters: number}).advanceMeters).toBeCloseTo(3.8, 6);
    const close = resolveMeleeIntent(meleeIntent("sword_shield", "thrust")!, ctx({ separationMeters: .5 }));
    expect((close as {retreatMeters: number}).retreatMeters).toBeCloseTo(.3, 6);
    expect(resolveMeleeIntent(meleeIntent("sword_shield", "thrust")!, ctx({ separationMeters: .1 })))
      .toMatchObject({ status: "rejected", reason: "too_close" });
    expect(resolveMeleeIntent(meleeIntent("sword_shield", "slash")!, ctx({ separationMeters: 40 })))
      .toMatchObject({ status: "rejected", reason: "out_of_range" });
  });

  it("queues an intent chosen during a short recovery, refuses one during a long one", () => {
    const slash = meleeIntent("sword_shield", "slash")!;
    expect(resolveMeleeIntent(slash, ctx({ recoveringMs: 300 }))).toMatchObject({ status: "queued", afterMs: 300 });
    expect(resolveMeleeIntent(slash, ctx({ recoveringMs: 900 }))).toMatchObject({ status: "rejected", reason: "recovering" });
    expect(resolveMeleeIntent(slash, ctx({ committed: true }))).toMatchObject({ status: "rejected", reason: "committed" });
  });

  it("refuses intents that later phases bring, saying which", () => {
    for (const kind of ["feint", "guard", "counter"] as const) {
      const r = resolveMeleeIntent(meleeIntent("greatsword", kind)!, ctx());
      expect(r).toMatchObject({ status: "rejected", reason: "unavailable" });
      expect(r.stages[0]).toMatch(/Phase \d/);
    }
  });

  it("kicks now (Phase 4): close range only, a shove that makes space", () => {
    for (const style of ["sword_shield", "greatsword"] as const) {
      const kick = meleeIntent(style, "kick")!;
      expect(kick.available).toBe("now");
      expect(kick.pushMeters).toBeGreaterThan(.5);
      expect(resolveMeleeIntent(kick, ctx({ separationMeters: 1.2 })).status).toBe("execute");
      expect(resolveMeleeIntent(kick, ctx({ separationMeters: 3 })).status).not.toBe("execute");
    }
  });

  it("never swings the same clip twice running while another fits the intent (owner, 15 Dec)", () => {
    const slash = meleeIntent("sword_shield", "slash")!;
    const first = resolveMeleeIntent(slash, ctx());
    expect(first.status === "execute" && first.candidateId).toBe("sweep-a");
    const next = resolveMeleeIntent(slash, ctx({ avoidId: "sweep-a" }));
    expect(next.status === "execute" && next.candidateId).not.toBe("sweep-a");
    // The only clip that can execute it still does.
    const only = resolveMeleeIntent(slash, ctx({ avoidId: "sweep-a",
      candidates: [{ id: "sweep-a", line: "sweep", reachMeters: 1.3 }] }));
    expect(only.status === "execute" && only.candidateId).toBe("sweep-a");
  });
  it("lets a follow-up link on: any line the intent accepts, in the caller's order", () => {
    const slash = meleeIntent("sword_shield", "slash")!;
    const linked = resolveMeleeIntent(slash, ctx({ anyFittingLine: true, candidates: [
      { id: "chop-a", line: "overhead", reachMeters: 1.2 }, { id: "sweep-a", line: "sweep", reachMeters: 1.3 }] }));
    expect(linked.status === "execute" && linked.candidateId).toBe("chop-a");
  });
  it("is the same resolver for every fighter: the result depends only on the situation", () => {
    const a = resolveMeleeIntent(meleeIntent("greatsword", "slash")!, ctx({ separationMeters: 2.1 }));
    const b = resolveMeleeIntent(meleeIntent("greatsword", "slash")!, ctx({ separationMeters: 2.1 }));
    expect(a).toEqual(b);
  });
});
