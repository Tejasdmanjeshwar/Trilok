import { describe, expect, it } from "vitest";
import {
  DEFAULT_MELEE_EXECUTION, MELEE_CONTACT_CONFIG, followStep, meleeExecution, meleeMissReason, sweepContact, trackYaw,
  validateMeleeExecution, type BodySphere, type SweepSample,
} from "../packages/combat/src/index";
import { EncounterSession } from "../apps/web/src/combat/EncounterSession";
import { DEFAULT_COMBAT_CATALOG } from "../packages/combat/src/index";

/** How far ahead of the blow a dodge is timed (the evade's clearance). */
// The defending hero holds its bow: a light weapon's clearance (owner, 16 Dec).
const CLEAR = Math.round(DEFAULT_COMBAT_CATALOG.defenses.evade!.meleeClearanceTicks! *
  DEFAULT_COMBAT_CATALOG.equipment.bow!.evadeClearanceShare!);

const deg = Math.PI / 180;
const body: BodySphere[] = [{ regionId: "torso", center: [0, 1.2, 0], radius: .2 }];

describe("C6.6 Phase 3a melee execution: geometry, bounded tracking, miss reasons", () => {
  it("fills defaults and validates authored execution data", () => {
    expect(meleeExecution()).toEqual(DEFAULT_MELEE_EXECUTION);
    expect(DEFAULT_MELEE_EXECUTION.contactLateTicks).toBe(50);
    expect(meleeExecution({ tracking: { maxDegrees: 10 } }).tracking).toEqual({ degreesPerSecond: 60, maxDegrees: 10, maxMeters: .2, metersPerSecond: 2 });
    expect(() => validateMeleeExecution("x", { arcDegrees: 0 })).toThrow();
    expect(() => validateMeleeExecution("x", { tracking: { maxDegrees: 400 } })).toThrow();
  });

  it("turns freely before commitment and never past the allowance after it", () => {
    const exec = meleeExecution({ tracking: { degreesPerSecond: 90, maxDegrees: 30 } });
    // Before commitment: the free rate (540 deg/s), a 50 deg turn in 0.1 s.
    let r = trackYaw(0, 50 * deg, 100, false, { trackedRadians: 0 }, exec);
    expect(r.yaw / deg).toBeCloseTo(50, 6);
    // After: 90 deg/s, so 9 deg in 0.1 s, and 30 deg in all.
    r = trackYaw(0, 90 * deg, 100, true, { trackedRadians: 0 }, exec);
    expect(r.yaw / deg).toBeCloseTo(9, 6);
    let yaw = 0, state = { trackedRadians: 0 };
    for (let i = 0; i < 100; i++) ({ yaw, state } = trackYaw(yaw, 90 * deg, 16, true, state, exec));
    expect(yaw / deg).toBeCloseTo(30, 6);
    expect(state.trackedRadians / deg).toBeCloseTo(30, 6);
    // Turning the shortest way across +-180.
    r = trackYaw(170 * deg, -170 * deg, 1000, false, { trackedRadians: 0 }, exec);
    expect(Math.cos(r.yaw - (-170 * deg))).toBeCloseTo(1, 6);
  });

  it("follows a target after commitment only within its distance allowance", () => {
    const exec = meleeExecution();
    expect(followStep(1, 100, 0, exec)).toBeCloseTo(.2, 6);    // 2 m/s
    expect(followStep(1, 100, .15, exec)).toBeCloseTo(.05, 6); // .2 m in all
    expect(followStep(1, 100, .2, exec)).toBe(0);
    expect(followStep(-.2, 100, 0, exec)).toBe(0);             // never backs off
  });

  it("finds a blade passing through the body between two frames", () => {
    // The blade jumps from left of the body to right of it in one frame:
    // neither sampled pose touches, the sweep between them does.
    const samples: SweepSample[] = [
      { tick: 0, base: [-.9, 1.2, .3], tip: [-.6, 1.2, .3], body },
      { tick: 16, base: [.6, 1.2, -.3], tip: [.9, 1.2, -.3], body },
    ];
    const hit = sweepContact(samples);
    expect(hit.contact).toBe(true);
    expect(hit.regionId).toBe("torso");
    // The same swing 0.3 m further out misses, with the gap measured.
    const wide = samples.map(s => ({ ...s, base: [s.base[0], s.base[1], s.base[2] + .6] as const, tip: [s.tip[0], s.tip[1], s.tip[2] + .6] as const }));
    const miss = sweepContact(wide);
    expect(miss.contact).toBe(false);
    expect(miss.gapMeters).toBeGreaterThan(MELEE_CONTACT_CONFIG.bladeRadiusMeters + MELEE_CONTACT_CONFIG.toleranceMeters);
  });

  it("gives the first reason that applies to a miss", () => {
    const base = { evading: false, separationMeters: 1, reachMeters: 1.5, bearingDegrees: 0, arcDegrees: 120, targetMovedMeters: 0 };
    expect(meleeMissReason({ ...base, evading: true, separationMeters: 9 })).toBe("evaded");
    expect(meleeMissReason({ ...base, separationMeters: .4, plannedMeters: .9 })).toBe("too_close");
    expect(meleeMissReason({ ...base, separationMeters: .8, plannedMeters: .9 })).toBe("blade_short");
    expect(meleeMissReason({ ...base, separationMeters: 2 })).toBe("out_of_reach");
    expect(meleeMissReason({ ...base, bearingDegrees: 70 })).toBe("outside_arc");
    expect(meleeMissReason({ ...base, targetMovedMeters: .5 })).toBe("target_moved");
    expect(meleeMissReason(base)).toBe("blade_short");
  });

  it("an undefended blow that makes no contact misses, with its reason, for either fighter", () => {
    for (const [attacker, defender] of [["enemy", "hero"], ["hero", "enemy"]] as const) {
      const session = new EncounterSession();
    // Either fighter can initiate without a handover.
      if (attacker === "hero") session.equip("hero", "sword");
      session.attack(attacker, defender, attacker === "enemy" ? "overhead_slash" : "slash", 1.2, 2000);
      const impact = session.state.pending!.impactTick;
      const late = attacker === "enemy" ? impact + 1000 : impact;
      const r = session.resolveIfReady(late, 1.2, undefined, { actualRegionId: null, contact: false, missReason: "blade_short" })!;
      expect(r.outcome).toMatchObject({ result: "missed", damage: 0, missReason: "blade_short" });
    }
  });

  it("a timed evade stays an evade (no miss reason) when the sweep also missed", () => {
    const session = new EncounterSession();
    // Either fighter can initiate without a handover.
    session.attack("enemy", "hero", "overhead_slash", 6, 2000);
    const impact = session.state.pending!.impactTick;
    expect(session.captureDefense("dodge", impact - CLEAR).accepted).toBe(true);
    const r = session.resolveIfReady(impact, 1.8, undefined, { actualRegionId: null, contact: false, missReason: "evaded" })!;
    expect(r.outcome).toMatchObject({ result: "countered", grade: "perfect", damage: 0 });
    expect(r.outcome.missReason).toBeUndefined();
  });

  it("a timed dodge the blade still touched is a graze, not an evade (geometry has the final say)", () => {
    const session = new EncounterSession();
    // Either fighter can initiate without a handover.
    session.attack("enemy", "hero", "overhead_slash", 6, 2000);
    const impact = session.state.pending!.impactTick;
    expect(session.captureDefense("dodge", impact - CLEAR).accepted).toBe(true);
    const r = session.resolveIfReady(impact, 1.2, undefined, { actualRegionId: "torso", contact: true })!;
    expect(r.outcome).toMatchObject({ result: "hit", grade: "partial", counter: null, energyRefunded: 0 });
    // The graze: the dodge outcome's partial share of the blow.
    expect(r.outcome.damage).toBeGreaterThan(0);
    expect(r.outcome.missReason).toBeUndefined();
  });
});

/** C6.6: a fast swing sampled a few times keeps its arc between samples
 * (the straight chord between tips cut it 0.29 m short at 45 degrees). */
describe("sweep between samples follows the blade's arc", () => {
  it("touches a body on the arc between two samples 90 degrees apart", () => {
    const body: BodySphere[] = [{ regionId: "torso", center: [Math.SQRT1_2 * .95, 1, Math.SQRT1_2 * .95], radius: .08 }];
    const samples: SweepSample[] = [
      { tick: 0, base: [0, 1, 0], tip: [1, 1, 0], body },
      { tick: 16, base: [0, 1, 0], tip: [0, 1, 1], body },
    ];
    expect(sweepContact(samples).contact).toBe(true);
  });
});
