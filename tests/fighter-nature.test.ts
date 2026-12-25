import { describe, expect, it } from "vitest";
import {
  EnemyCombatBrain, ENEMY_PROFILES, PROTECTIVE_REFLEX, protectiveReflexChance, sampleNature,
  temperamentFor, temperShift, TEMPERAMENTS, TRAIT_TIME_RANGES, validateProfile, type TemperamentId,
  COMPOSURE_UNDER_THREAT, composureShortfall, holdsVulnerableAimChance, PURSUIT, chargeChance, judgesInTime, STALK_COMMIT, catchMs, loweredCommitChance, takesAdvantage, readStamina, releaseErrorTicks, seesThreat, SeededRandom, flinchLatencyMs, reflexCanAct, threatPressure,
} from "../packages/combat-ai/src/index";
import { EncounterSession } from "../apps/web/src/combat/EncounterSession";
import { MELEE_PACE, MELEE_SHIELD_PACE } from "../apps/web/src/actors/LabOpponents";
import { DEFAULT_COMBAT_CATALOG } from "../packages/combat/src/index";

const ids = Object.keys(TEMPERAMENTS) as TemperamentId[];
const tiers = [ENEMY_PROFILES.novice, ENEMY_PROFILES.capable, ENEMY_PROFILES.elite];

describe("fighter nature (general traits, temperaments as data)", () => {
  it("samples every tier and temperament within bounds, deterministically", () => {
    for (const tier of tiers) for (const t of ids) for (let seed = 1; seed < 40; seed++) {
      const p = sampleNature(tier, t, seed);
      expect(() => validateProfile(p)).not.toThrow();
      expect(() => new EnemyCombatBrain(p, seed)).not.toThrow();
      expect(sampleNature(tier, t, seed)).toEqual(p);
      for (const [k, [lo, hi]] of Object.entries(TRAIT_TIME_RANGES) as [keyof typeof p, readonly [number, number]][]) {
        expect(p[k]).toBeGreaterThanOrEqual(lo); expect(p[k]).toBeLessThanOrEqual(hi);
      }
    }
  });
  it("varies fighters of the same tier and temperament by seed", () => {
    const a = sampleNature(ENEMY_PROFILES.capable, "balanced", 3), b = sampleNature(ENEMY_PROFILES.capable, "balanced", 4);
    expect(a.aggression).not.toBe(b.aggression);
    expect(Math.abs(a.aggression - ENEMY_PROFILES.capable.aggression)).toBeLessThanOrEqual(.06 + 1e-9);
  });
  it("a temperament reads as its kind across seeds", () => {
    const mean = (t: TemperamentId, k: "aggression" | "defensePreference" | "composure" | "adaptability") => {
      let sum = 0; for (let s = 1; s <= 50; s++) sum += sampleNature(ENEMY_PROFILES.capable, t, s)[k] ?? 0; return sum / 50;
    };
    expect(mean("aggressive", "aggression")).toBeGreaterThan(mean("defensive", "aggression") + .25);
    expect(mean("defensive", "defensePreference")).toBeGreaterThan(mean("aggressive", "defensePreference") + .2);
    expect(mean("agile", "composure")).toBeGreaterThan(mean("balanced", "composure") + .1);
    expect(mean("adaptive", "adaptability")).toBeGreaterThan(mean("balanced", "adaptability") + .4);
  });
  it("draws every temperament from seeds", () => {
    const seen = new Set<string>(); for (let s = 0; s < 200; s++) seen.add(temperamentFor(s));
    expect([...seen].sort()).toEqual([...ids].sort());
  });
  it("skill raises reflex; temperament may tune it", () => {
    expect(ENEMY_PROFILES.novice.reflex).toBeLessThan(ENEMY_PROFILES.capable.reflex);
    expect(ENEMY_PROFILES.capable.reflex).toBeLessThan(ENEMY_PROFILES.elite.reflex);
  });
});

describe("protective reflex: the urge is the body's, the chance the fighter's", () => {
  const anatomy = DEFAULT_COMBAT_CATALOG.anatomies!.humanoid!.regions;
  it("no urge for regions not more vulnerable than the torso", () => {
    for (const r of ["torso", "left_arm", "right_leg"]) expect(protectiveReflexChance(1, anatomy[r]!.vulnerabilityMultiplier, "good")).toBe(0);
  });
  it("head and neck from their vulnerability, not their names", () => {
    expect(protectiveReflexChance(.8, anatomy.head!.vulnerabilityMultiplier, "good")).toBeCloseTo(.8);
    expect(protectiveReflexChance(.8, anatomy.neck!.vulnerabilityMultiplier, "good")).toBeCloseTo(.8);
    expect(protectiveReflexChance(.8, 1.1, "good")).toBeCloseTo(.4);
  });
  it("a low-skilled fighter slips less, and a perfect release is far harder to read", () => {
    const at = (p: { reflex: number } | undefined, read: string) => protectiveReflexChance(p!.reflex, 1.5, read);
    const [n, c, e] = tiers;
    expect(at(n, "good")).toBeLessThan(at(c, "good"));
    expect(at(c, "good")).toBeLessThan(at(e, "good"));
    for (const p of tiers) expect(at(p, "perfect")).toBeLessThan(at(p, "good") * .6);
    expect(at(n, "perfect")).toBeLessThan(.02);
    expect(PROTECTIVE_REFLEX.difficulty.perfect).toBeGreaterThan(1);
  });
});

describe("temper moves with the fight, by adaptability", () => {
  const p = { conservation: .7, adaptability: 1 };
  it("presses when its blows land, holds back when answered", () => {
    expect(temperShift(p, { landed: 4, answered: 0, ownHpShare: 1 })).toBeGreaterThan(0);
    expect(temperShift(p, { landed: 0, answered: 4, ownHpShare: 1 })).toBeLessThan(0);
  });
  it("hurt: a conserving fighter holds back, a reckless one presses", () => {
    expect(temperShift({ conservation: .8, adaptability: 1 }, { landed: 0, answered: 0, ownHpShare: .2 })).toBeLessThan(0);
    expect(temperShift({ conservation: .2, adaptability: 1 }, { landed: 0, answered: 0, ownHpShare: .2 })).toBeGreaterThan(0);
  });
  it("an unadaptable fighter keeps its temper; the shift is bounded", () => {
    expect(temperShift({ conservation: .8, adaptability: 0 }, { landed: 9, answered: 0, ownHpShare: .1 })).toBe(0);
    expect(Math.abs(temperShift({ conservation: 1, adaptability: 1 }, { landed: 0, answered: 99, ownHpShare: 0 }))).toBeLessThanOrEqual(.2);
  });
  it("the brain reads its temper from what it has seen of its target", () => {
    const brain = new EnemyCombatBrain({ ...ENEMY_PROFILES.capable, adaptability: 1 }, 5);
    expect(brain.temperNow("hero", 1)).toBe(0);
    for (let i = 0; i < 4; i++) brain.observeDefense("hero", null);
    expect(brain.temperNow("hero", 1)).toBeGreaterThan(0);
  });
});

describe("a projectile is answered only once seen leaving, or by reading the draw", () => {
  const sure = { ...ENEMY_PROFILES.capable, awareness: 1, timingErrorTicks: 0,
    perceptionDelayTicks: 250, decisionNoise: 0, defensePreference: 1 };
  const plan = (insight: number, releaseTick: number) => {
    const session = new EncounterSession();
    session.attack("hero", "enemy", "arrow", 8, 100);
    const brain = new EnemyCombatBrain({ ...sure, insight }, 1);
    const out = brain.planReaction(session.state, session.catalog, "enemy", 400, { threatFromTick: 100, aimFromTick: null, releaseTick });
    return { out, brain };
  };
  it("a long flight is reacted to after the release is seen", () => {
    const { out, brain } = plan(0, 500);
    expect(out).not.toBeNull();
    expect(brain.lastAnticipated).toBe(false);
  });
  it("a short flight needs the release read from the draw: no insight, no answer", () => {
    const { out, brain } = plan(0, 1200);
    expect(out).toBeNull();
    expect(brain.lastRefusal).toMatch(/too quick to see leave/);
  });
  it("full insight reads the release (a guess)", () => {
    const { out, brain } = plan(1, 1200);
    expect(out).not.toBeNull();
    expect(brain.lastAnticipated).toBe(true);
  });
  it("lower insight anticipates less often", () => {
    const rate = (insight: number) => { let n = 0; for (let s = 1; s <= 200; s++) {
      const session = new EncounterSession(); session.attack("hero", "enemy", "arrow", 8, 100);
      if (new EnemyCombatBrain({ ...sure, insight }, s).planReaction(session.state, session.catalog, "enemy", 400,
        { threatFromTick: 100, aimFromTick: null, releaseTick: 1200 })) n++; } return n / 200; };
    expect(rate(ENEMY_PROFILES.novice.insight)).toBeLessThan(rate(ENEMY_PROFILES.elite.insight) - .2);
  });
});

describe("the flinch takes time; composure under threat", () => {
  it("a slower reflex needs a longer flight to flinch", () => {
    expect(flinchLatencyMs(ENEMY_PROFILES.novice.reflex)).toBeGreaterThan(flinchLatencyMs(ENEMY_PROFILES.elite.reflex));
    expect(reflexCanAct(.9, 60)).toBe(false);
    expect(reflexCanAct(.9, 400)).toBe(true);
    expect(reflexCanAct(.45, 170)).toBe(false);
    expect(reflexCanAct(.9, 170)).toBe(true);
  });
  it("pressure is full within the threat's reach, none beyond its pressure distance", () => {
    expect(threatPressure(1, 2)).toBe(1);
    expect(threatPressure(2 + COMPOSURE_UNDER_THREAT.pressureMeters, 2)).toBe(0);
    expect(threatPressure(4, 2)).toBeCloseTo(.5);
    expect(composureShortfall(.9, .5)).toBe(0);
    expect(composureShortfall(.3, 1)).toBeCloseTo(.7);
  });
});

describe("a read of the draw only dodges", () => {
  it("a defender that would parry dodges instead when it must guess the release", () => {
    const session = new EncounterSession();
    session.attack("hero", "enemy", "arrow", 8, 100);
    const brain = new EnemyCombatBrain({ ...ENEMY_PROFILES.capable, awareness: 1, timingErrorTicks: 0, perceptionDelayTicks: 250,
      decisionNoise: 0, defensePreference: 1, insight: 1 }, 1);
    const out = brain.planReaction(session.state, session.catalog, "enemy", 400, { threatFromTick: 100, aimFromTick: null, releaseTick: 1200 });
    expect(out?.technique).toBe("dodge");
    const seen = new EncounterSession(); seen.attack("hero", "enemy", "arrow", 8, 100);
    const far = new EnemyCombatBrain({ ...ENEMY_PROFILES.capable, awareness: 1, timingErrorTicks: 0, perceptionDelayTicks: 250,
      decisionNoise: 0, defensePreference: 1, insight: 1 }, 1)
      .planReaction(seen.state, seen.catalog, "enemy", 400, { threatFromTick: 100, aimFromTick: null, releaseTick: 500 });
    expect(far?.technique).toBe("weapon_deflect");
  });
});

describe("nerve: holding a vulnerable aim through the release", () => {
  it("a perfect release always holds; a pressed non-perfect one does not", () => {
    expect(holdsVulnerableAimChance(.2, 1, "perfect")).toBe(1);
    expect(holdsVulnerableAimChance(.9, 1, "good")).toBe(0);
    expect(holdsVulnerableAimChance(.7, 0, "good")).toBeCloseTo(.7);
    expect(holdsVulnerableAimChance(.7, 0, "miss")).toBeLessThan(holdsVulnerableAimChance(.7, 0, "good"));
    expect(holdsVulnerableAimChance(.7, .5, "good")).toBeLessThan(holdsVulnerableAimChance(.7, 0, "good"));
  });
});

describe("a fighter's own release: error relative to the move's window", () => {
  const perfectRate = (timingErrorTicks: number, window: number) => {
    const r = new SeededRandom(17); let n = 0;
    for (let i = 0; i < 4000; i++) if (Math.abs(releaseErrorTicks(timingErrorTicks, window, () => r.next())) <= window) n++;
    return n / 4000;
  };
  it("skill sets how often a release is perfect, about the same on any window", () => {
    const [n, c, e] = tiers.map(p => perfectRate(p.timingErrorTicks, 100));
    expect(n).toBeGreaterThan(.2); expect(n).toBeLessThan(.34);
    expect(c).toBeGreaterThan(.34); expect(c).toBeLessThan(.46);
    expect(e).toBeGreaterThan(.5); expect(e).toBeLessThan(.64);
    expect(Math.abs(perfectRate(105, 40) - perfectRate(105, 100))).toBeLessThan(.04);
  });
});
describe("a slip needs sight", () => {
  it("sees within its field of view, not behind", () => {
    expect(seesThreat(0)).toBe(true); expect(seesThreat(-90)).toBe(true); expect(seesThreat(160)).toBe(false);
  });
});

describe("pressing an archer: by temper and weapon", () => {
  it("an aggressive fighter presses more often than a cautious one", () => {
    expect(chargeChance(.9, "lowered")).toBeGreaterThan(chargeChance(.3, "lowered"));
    expect(chargeChance(1, "lowered")).toBeLessThanOrEqual(1);
    expect(chargeChance(0, "aimed")).toBeGreaterThanOrEqual(0);
    // A bow drawn and aimed at it holds back all but the reckless.
    expect(chargeChance(.62, "aimed")).toBeLessThan(chargeChance(.62, "readying") / 2);
    expect(chargeChance(1, "aimed")).toBeGreaterThan(chargeChance(.3, "aimed"));
    expect(PURSUIT.runMps).toBeGreaterThan(3); // faster than an archer's backpedal (ESCAPE_MAX_SPEED 3 m/s)
  });
  it("light blades run an archer down faster than heavy weapons; a shield slows", () => {
    expect(MELEE_PACE.sword).toBeGreaterThan(MELEE_PACE["war-hammer"]);
    expect(MELEE_SHIELD_PACE).toBeLessThan(1);
    for (const pace of Object.values(MELEE_PACE)) expect(PURSUIT.runMps * pace * MELEE_SHIELD_PACE).toBeGreaterThan(3);
  });
});

describe("owner 16 Dec: stalk a free archer, commit on its nock or its fatigue", () => {
  const fresh = {aggression: .6, composure: .55, staminaEdge: 0, catchable: true};
  it("a fresh archer free to move is stalked, not charged", () => {
    expect(loweredCommitChance(fresh)).toBeLessThan(.35);
    // Its nock is the moment: committing on a readying bow is far likelier.
    expect(chargeChance(.6, "readying")).toBeGreaterThan(2 * loweredCommitChance(fresh));
  });
  it("a tired archer facing a fresh blade gets no chance", () => {
    expect(loweredCommitChance({...fresh, staminaEdge: .6})).toBeGreaterThan(.75);
    // A fresher archer than the blade is not pressed harder for it.
    expect(loweredCommitChance({...fresh, staminaEdge: -.5})).toBe(loweredCommitChance(fresh));
  });
  it("aggression presses harder, a rattled fighter rushes, but never a hopeless chase", () => {
    expect(loweredCommitChance({...fresh, aggression: .9})).toBeGreaterThan(loweredCommitChance(fresh));
    expect(loweredCommitChance({...fresh, composure: .1})).toBeGreaterThan(loweredCommitChance({...fresh, composure: .9}));
    expect(loweredCommitChance({...fresh, aggression: 1, composure: 0, staminaEdge: 1, catchable: false})).toBe(0);
  });
  it("catching: the run's gain on the backpedal, and the tired backpedal is caught sooner", () => {
    expect(catchMs(1.3, 4.3, 3)).toBeCloseTo(1000, 0);
    expect(catchMs(2, 3, 3)).toBe(Infinity);
    expect(catchMs(0, 1, 3)).toBe(0);
    // A fresh archer kept at 5.5 m is out of a 2.7 m reach's catch; tired (x0.7), it is not.
    expect(catchMs(5.5 - 2.7, 4.3, 3)).toBeGreaterThan(STALK_COMMIT.catchWithinMs);
    expect(catchMs(5.5 - 2.7, 4.3, 3 * .7)).toBeLessThan(STALK_COMMIT.catchWithinMs);
  });
  it("insight reads the archer's stamina truer", () => {
    expect(readStamina(.5, 1, () => 1)).toBe(.5);
    expect(readStamina(.5, 0, () => 1)).toBeCloseTo(.5 + STALK_COMMIT.readError);
  });
});

describe("C6.6 6c: the committed charge judges its race against the shot", () => {
  it("an arrival well before the shot is judged in time, well after it late; insight narrows the misjudgement", () => {
    const mid = () => .5;
    expect(judgesInTime(800, 1200, .5, mid)).toBe(true);
    expect(judgesInTime(1600, 1200, .5, mid)).toBe(false);
    // A near thing: an insightless fighter can misjudge it either way, a perfect one never.
    expect(judgesInTime(1250, 1200, 0, () => 0)).toBe(true);
    expect(judgesInTime(1250, 1200, 1, () => 0)).toBe(false);
  });
});

describe("an opponent on the ground", () => {
  it("is gone in on by temper, and finished off less often than it is pressed", () => {
    const count = (aggression: number, conservation: number) => {
      const random = new SeededRandom(5), n = { press: 0, finish: 0 };
      for (let i = 0; i < 400; i++) {
        const a = takesAdvantage({ aggression, conservation }, () => random.next());
        n.press += +a.press; n.finish += +a.finish;
      }
      return n;
    };
    const bold = count(.9, .1), wary = count(.2, .9);
    expect(bold.press).toBeGreaterThan(340);
    expect(wary.press).toBeGreaterThan(40);
    expect(wary.press).toBeLessThan(200);
    expect(bold.finish).toBeGreaterThan(wary.finish * 2);
    expect(bold.finish).toBeLessThan(bold.press);
  });
});
