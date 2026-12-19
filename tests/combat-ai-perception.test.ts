import { describe, expect, it } from "vitest";
import { EnemyCombatBrain, ENEMY_PROFILES, defenseAimTick, type AIProfile } from "../packages/combat-ai/src/index";
import { getLegalReactions } from "../packages/combat/src/index";
import { EncounterSession } from "../apps/web/src/combat/EncounterSession";

/** C6.6 Phase 5: the opponent decides only from what it has seen. */
const sure: AIProfile = { ...ENEMY_PROFILES.capable, awareness: 1, timingErrorTicks: 0,
  perceptionDelayTicks: 250, decisionNoise: 0, defensePreference: 1 };

describe("Phase 5 perception", () => {
  it("decides nothing before it has perceived the strike, then answers", () => {
    const session = new EncounterSession();
    session.attack("hero", "enemy", "arrow", 8, 100);
    const brain = new EnemyCombatBrain(sure, 1);
    const sight = { threatFromTick: 100, aimFromTick: 1000 };
    expect(brain.perceivesAt(sight)).toBe(350);
    expect(brain.planReaction(session.state, session.catalog, "enemy", 349, sight)).toBeNull();
    // Not perceived yet is not "no answer": asked again once it sees, it answers.
    const planned = brain.planReaction(session.state, session.catalog, "enemy", 350, sight);
    expect(planned).toMatchObject({ technique: "weapon_deflect", atTick: 1250 });
  });

  it("reacts later at a lower skill, and too late is no answer", () => {
    const sight = { threatFromTick: 100, aimFromTick: null };
    const delays = (["elite", "capable", "novice"] as const)
      .map(k => new EnemyCombatBrain(ENEMY_PROFILES[k], 1).perceivesAt(sight));
    expect(delays[0]).toBeLessThan(delays[1]!);
    expect(delays[1]).toBeLessThan(delays[2]!);
    const session = new EncounterSession();
    session.attack("hero", "enemy", "arrow", 8, 100);
    // A strike that shows only just before impact leaves no time to answer.
    const late = { threatFromTick: 1100, aimFromTick: null };
    expect(new EnemyCombatBrain(sure, 1).planReaction(session.state, session.catalog, "enemy", 1350, late)).toBeNull();
  });

  it("uses where the blow is aimed only once it can see it", () => {
    const session = new EncounterSession();
    session.attack("hero", "enemy", "arrow", 8, 100, "head");
    const pending = session.state.pending!;
    expect(pending.intendedRegionId).toBe("head");
    // Same seed and state: only what is seen of the aim differs.
    const trace = (seed: number, aimFromTick: number | null) => {
      const brain = new EnemyCombatBrain({ ...sure, timingErrorTicks: 120, intelligence: 1 }, seed);
      brain.observeAttack("hero", "head");brain.observeAttack("hero", "head");brain.observeAttack("hero", "head");
      return brain.planReaction(session.state, session.catalog, "enemy", 400, { threatFromTick: 100, aimFromTick });
    };
    let sharper = 0;
    for (let seed = 1; seed <= 40; seed++) {
      // Not yet visible is the same as never visible.
      expect(trace(seed, 5000)).toEqual(trace(seed, null));
      const unseen = trace(seed, null), seen = trace(seed, 100);
      if (!unseen || !seen) continue;
      // Seen, the repeated aim at a weak spot sharpens its timing (about
      // where it aims: defenseAimTick).
      const choice = getLegalReactions(session.state, session.catalog).find(r => r.moveId === seen.moveId)!;
      const aim = defenseAimTick(choice, 120);
      expect(Math.abs(seen.atTick - aim)).toBeLessThanOrEqual(Math.abs(unseen.atTick - aim));
      if (Math.abs(seen.atTick - aim) < Math.abs(unseen.atTick - aim)) sharper++;
    }
    expect(sharper).toBeGreaterThan(5);
  });
});

import * as THREE from "three";
import { readVisibleStrike } from "../apps/web/src/actors/StrikeLine";
describe("Phase 5: reading a strike from the visible weapon", () => {
  it("a side draw is a sweep, one raised well ahead an overhead, else straight on", () => {
    expect(readVisibleStrike(new THREE.Vector3(.7, 1.2, .2), 1.8)).toBe("sweep");
    expect(readVisibleStrike(new THREE.Vector3(-.6, 1.9, 0), 1.8)).toBe("sweep");
    expect(readVisibleStrike(new THREE.Vector3(.1, 1.9, .6), 1.8)).toBe("overhead");
    // Cocked over or behind the head, it swings round (measured 12 Dec).
    expect(readVisibleStrike(new THREE.Vector3(.1, 1.9, -.3), 1.8)).toBe("sweep");
    expect(readVisibleStrike(new THREE.Vector3(.1, 1.1, .4), 1.8)).toBe("thrust");
  });
  it("aims inside a window that ends at its target, as far as the window allows", () => {
    const deflect = {technique: "weapon_deflect", targetTick: 1460, clashTick: 1460, timing: {earlyTicks: 130, lateTicks: 0}};
    expect(defenseAimTick(deflect, 70)).toBe(1460 - 35);
    expect(defenseAimTick(deflect, 400)).toBe(1460 - 130);
    // Room past the target already: it aims at the target.
    expect(defenseAimTick({...deflect, timing: {earlyTicks: 170, lateTicks: 90}}, 120)).toBe(1460);
    // A countershot must also be loosed before its clash.
    expect(defenseAimTick({technique: "projectile_intercept", targetTick: 900, clashTick: 920,
      timing: {earlyTicks: 100, lateTicks: 90}}, 80)).toBe(880);
  });
});
