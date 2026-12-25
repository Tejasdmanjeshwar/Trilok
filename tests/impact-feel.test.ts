import {describe,expect,it} from "vitest";
import {defenceSlowMotionAllowed,IMPACT_FEEL,knockbackTarget,KNOCKBACK_EDGE_METERS,SLOW_MOTION_POLICY} from "../apps/web/src/combat/ImpactFeel";

describe("impact feel", () => {
  it("heavier blows push further, freeze longer and shake more", () => {
    const [f,l,h]=[IMPACT_FEEL.flinch,IMPACT_FEEL.light,IMPACT_FEEL.heavy];
    expect(f.knockbackMeters).toBeLessThan(l.knockbackMeters);
    expect(l.knockbackMeters).toBeLessThan(h.knockbackMeters);
    expect(f.hitStopMs).toBeLessThan(l.hitStopMs);
    expect(l.hitStopMs).toBeLessThan(h.hitStopMs);
    expect(h.hitStopMs).toBeLessThanOrEqual(120);
    expect(h.shake).toBeGreaterThan(l.shake);
  });
  it("pushes along the blow's line", () => {
    const to=knockbackTarget({x:0,z:0},{x:1,z:0},.8,9.5);
    expect(to.x).toBeCloseTo(1.8);expect(to.z).toBeCloseTo(0);
  });
  it("shortens a push at the arena's edge, never turns it", () => {
    const to=knockbackTarget({x:7,z:0},{x:8.6,z:0},.8,9.5);
    expect(Math.hypot(to.x,to.z)).toBeLessThanOrEqual(9.5-KNOCKBACK_EDGE_METERS+1e-6);
    expect(to.z).toBeCloseTo(0);
    expect(to.x).toBeGreaterThanOrEqual(8.6);
  });
});

describe("slow motion is rare (owner, 15 Dec)", () => {
  it("slows only the player's perfect defence of a blade, at most once per cooldown", () => {
    const c = SLOW_MOTION_POLICY.cooldownMs;
    expect(defenceSlowMotionAllowed("hero", false, 1000, null)).toBe(true);
    expect(defenceSlowMotionAllowed("enemy", false, 1000, null)).toBe(false);
    expect(defenceSlowMotionAllowed("hero", true, 1000, null)).toBe(false);
    expect(defenceSlowMotionAllowed("hero", false, 1000 + c - 1, 1000)).toBe(false);
    expect(defenceSlowMotionAllowed("hero", false, 1000 + c, 1000)).toBe(true);
  });
});
