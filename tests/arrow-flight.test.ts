import { describe, expect, it } from "vitest";
import { ARROW_FLIGHT_CONFIG, arrowReleaseMs, defaultDrawOffset } from "../apps/web/src/combat/ArrowFlight";
import { ARCHERY_ATTACK, archeryAttackFor } from "../apps/web/src/combat/sequences";

describe("arrow flight (Phase 3b)", () => {
  it("flies at one speed: a near target is reached sooner, never slower", () => {
    const speed = ARROW_FLIGHT_CONFIG.speedMetersPerSecond;
    for (const d of [2, 5, 7.4, 12]) {
      const release = arrowReleaseMs(d, 1150);
      expect((1150 - release) / 1000 * speed).toBeCloseTo(d, 5);
    }
  });
  it("never releases before the draw allows: a far shot flies faster instead", () => {
    expect(arrowReleaseMs(36, 1150)).toBe(ARROW_FLIGHT_CONFIG.earliestReleaseMs);
  });
  it("is always seen leaving the bow", () => {
    expect(1150 - arrowReleaseMs(0, 1150)).toBe(ARROW_FLIGHT_CONFIG.minFlightMs);
  });
  it("moves only the release cue and keeps the follow-through inside the shot", () => {
    const s = archeryAttackFor(1000, 766);
    expect(s.cues.find(c => c.type === "bow_release")!.atMs).toBe(1000);
    expect(s.cues.find(c => c.type === "arrow_hit")!.atMs).toBe(1150);
    expect(s.durationMs).toBe(1766);
    expect(archeryAttackFor(715).durationMs).toBe(ARCHERY_ATTACK.durationMs);
  });
  it("starts from the bow hand at full draw, above the shoulder line", () => {
    const o = defaultDrawOffset(1.8);
    expect(o.up).toBeGreaterThan(1.3);
    expect(o.ahead).toBeGreaterThan(.5);
  });
  it("always leaves before it lands, even when the window closes before the earliest release asked (owner's fault, 19 Dec)", () => {
    // A 143 deg turn out of a roll asked for a release at +733 ms; the fair
    // window put the impact at +715: the solve threw "Invalid ballistic aim".
    const flight = {...ARROW_FLIGHT_CONFIG, earliestReleaseMs: 733};
    const release = arrowReleaseMs(2.4, 715, flight);
    expect(release).toBeLessThanOrEqual(715 - ARROW_FLIGHT_CONFIG.minFlightMs);
    expect(release).toBeGreaterThan(0);
  });
});
