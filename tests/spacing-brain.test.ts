import { describe, expect, it } from "vitest";
import { archerMove, bladeMove, forwardDodgeDeg, nextLookMs, pauseAfterMoveMs, SPACING } from "../apps/web/src/combat/SpacingBrain";

describe("SpacingBrain", () => {
  it("staggers looks by reaction and variance (never in step)", () => {
    expect(nextLookMs(300, () => 0)).toBeCloseTo(300 * SPACING.lookFactor.min);
    expect(nextLookMs(300, () => 1)).toBeCloseTo(300 * SPACING.lookFactor.max);
    expect(nextLookMs(0, () => .5)).toBeGreaterThan(0);
  });
  it("an eager fighter pauses less after a move", () => {
    expect(pauseAfterMoveMs(1, () => 1)).toBeLessThan(pauseAfterMoveMs(0, () => 1));
    expect(pauseAfterMoveMs(0, () => 0)).toBe(SPACING.pauseMs.min);
  });
  it("the archer keeps its range while it has stamina", () => {
    expect(archerMove({separation: 3, share: .9, mobility: 1}, () => .5)).not.toBeNull();
    expect(archerMove({separation: 3, share: .1, mobility: 1}, () => .5)).toBeNull();
    expect(archerMove({separation: SPACING.archer.preferMeters, share: .9, mobility: 1}, () => .5)).toBeNull();
    const near = archerMove({separation: 1.5, share: .9, mobility: 1}, () => 0)!;
    const far = archerMove({separation: 6, share: .9, mobility: 1}, () => 0)!;
    expect(near.meters).toBeGreaterThan(far.meters);
    expect(near.pace).toBeGreaterThan(far.pace);
  });
  it("the blade closes outside its reach, never past it", () => {
    const m = bladeMove({separation: 6, reachMeters: 2, share: .9, aggression: .8}, () => .5)!;
    expect(m.meters).toBeGreaterThan(0);
    expect(m.meters).toBeLessThanOrEqual(6 - 2.5);
    expect(bladeMove({separation: 2.6, reachMeters: 2, share: .9, aggression: .8}, () => .5)).toBeNull();
    expect(bladeMove({separation: 6, reachMeters: 2, share: .1, aggression: .8}, () => .5)).toBeNull();
    const calm = bladeMove({separation: 6, reachMeters: 2, share: .9, aggression: 0}, () => .5)!;
    expect(m.pace).toBeGreaterThan(calm.pace);
  });
  it("only an athletic blade with stamina angles its arrow dodge forward", () => {
    expect(forwardDodgeDeg(false, 1, 1)).toBe(0);
    expect(forwardDodgeDeg(true, .2, 1)).toBe(0);
    expect(forwardDodgeDeg(true, .9, 1)).toBeGreaterThan(forwardDodgeDeg(true, .9, 0));
  });
});

describe("owner (16 Dec): a light bow, a quick body", () => {
  it("halves a dodge's clearance for a bow, keeps it for a blade", async () => {
    const {DEFAULT_COMBAT_CATALOG} = await import("../packages/combat/src/index");
    expect(DEFAULT_COMBAT_CATALOG.equipment.bow!.evadeClearanceShare).toBe(.5);
    expect(DEFAULT_COMBAT_CATALOG.equipment.sword!.evadeClearanceShare).toBeUndefined();
  });
  it("moves 1.8-3.5 m and chains on before its step ends", async () => {
    const {SPACING, archerMove} = await import("../apps/web/src/combat/SpacingBrain");
    const near = archerMove({separation: 1.5, share: 1, mobility: 1}, () => .9)!;
    expect(near.meters).toBeCloseTo(SPACING.archer.stepMeters.max, 5);
    expect(SPACING.archer.stepMeters.min).toBeGreaterThanOrEqual(1.8);
    expect(SPACING.archer.chainAtShare).toBeLessThan(1);
  });
});
