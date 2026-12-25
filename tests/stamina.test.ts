import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  AVERAGE_PHYSIQUE, backCost, bodyCostShare, dodgeCost, drawHeldCost, shotCost, swingCost, effectiveEndurance, ENEMY_PROFILES, fatigueAt, mobilityAt, runCost, sampleNature,
  STAMINA, StaminaPool,
} from "../packages/combat-ai/src/index";
import { FighterStamina } from "../apps/web/src/combat/FighterStamina";
import { CombatMovementController } from "../apps/web/src/movement/CombatMovementController";
import { ProceduralPose } from "../apps/web/src/actors/ProceduralPose";

describe("B: stamina, the body's reserve for a fight", () => {
  it("comes from endurance, its build and its body: muscle helps, years do not", () => {
    const of = (body: Partial<typeof AVERAGE_PHYSIQUE>) => effectiveEndurance(.6, "balanced", { ...AVERAGE_PHYSIQUE, ...body });
    expect(of({})).toBe(.6);
    expect(of({ muscle: .9 })).toBeGreaterThan(.6);
    expect(of({ muscle: .1 })).toBeLessThan(.6);
    expect(of({ age: .8 })).toBeLessThan(.6);
    expect(of({ age: .3 })).toBe(.6);
    expect(effectiveEndurance(.6, "tank")).toBeGreaterThan(effectiveEndurance(.6, "nimble"));
    expect(effectiveEndurance(1, "tank", { muscle: 1, weight: .5, age: .5 })).toBeLessThanOrEqual(1);
    expect(effectiveEndurance(0, "nimble", { muscle: 0, weight: .5, age: 1 })).toBeGreaterThanOrEqual(0);
  });
  it("a heavy body pays more to move, a strong one less to swing and draw", () => {
    const heavy = { ...AVERAGE_PHYSIQUE, weight: 1 }, strong = { ...AVERAGE_PHYSIQUE, muscle: 1 };
    expect(bodyCostShare("run", heavy)).toBeGreaterThan(1);
    expect(bodyCostShare("swing", heavy)).toBe(1);
    expect(bodyCostShare("heavy", strong)).toBeLessThan(1);
    expect(bodyCostShare("draw", strong)).toBeLessThan(1);
    expect(bodyCostShare("run", strong)).toBe(1);
  });
  it("is a trait of every tier, sampled per fighter, and grows with skill", () => {
    expect(ENEMY_PROFILES.novice.endurance).toBeLessThan(ENEMY_PROFILES.capable.endurance);
    expect(ENEMY_PROFILES.capable.endurance).toBeLessThan(ENEMY_PROFILES.elite.endurance);
    const a = sampleNature(ENEMY_PROFILES.capable, "balanced", 1).endurance!, b = sampleNature(ENEMY_PROFILES.capable, "balanced", 2).endurance!;
    expect(a).not.toBe(b);
    expect(Math.abs(a - ENEMY_PROFILES.capable.endurance)).toBeLessThanOrEqual(.06 + 1e-9);
  });
  it("costs only exertion: walking footwork is free, running, dodging and holding a draw are not", () => {
    expect(runCost(3, STAMINA.cost.walkFreeMps)).toBe(0);
    expect(runCost(3, 4)).toBeCloseTo(3 * STAMINA.cost.runPerMeter);
    expect(dodgeCost(1.3)).toBeCloseTo(1.3 * STAMINA.cost.dodgePerMeter);
    expect(drawHeldCost(2000)).toBeCloseTo(2 * STAMINA.cost.drawHeldPerSecond);
    expect(swingCost("heavy_strike")).toBeGreaterThan(swingCost("slash"));
    expect(swingCost(undefined)).toBe(STAMINA.cost.swingDefault);
  });
  it("never stops an action: spending stops at 0 and only mobility falls, to its floor", () => {
    const p = new StaminaPool(.5);
    p.spend(p.max * 3, 0);
    expect(p.current).toBe(0);
    expect(p.mobility).toEqual({ speed: STAMINA.effect.spent.speed, dodgeDistance: STAMINA.effect.spent.dodgeDistance,
      recoveryTime: STAMINA.effect.spent.recoveryTime });
  });
  it("tires only below its mark, more as it empties", () => {
    expect(fatigueAt(1)).toBe(0);
    expect(fatigueAt(STAMINA.effect.fromShare)).toBe(0);
    expect(fatigueAt(STAMINA.effect.fromShare / 2)).toBeCloseTo(.5);
    expect(fatigueAt(0)).toBe(1);
    expect(mobilityAt(0)).toEqual({ speed: 1, dodgeDistance: 1, recoveryTime: 1 });
    const half = mobilityAt(.5);
    expect(half.speed).toBeLessThan(1);expect(half.speed).toBeGreaterThan(STAMINA.effect.spent.speed);
  });
  it("comes back while standing, only after a pause, faster with endurance", () => {
    const slow = new StaminaPool(.2), fast = new StaminaPool(.8);
    slow.spend(50, 0); fast.spend(50, 0);
    slow.rest(500, 500); expect(slow.current).toBeCloseTo(slow.max - 50); // within afterMs
    slow.rest(2000, 3000); fast.rest(2000, 3000);
    expect(slow.current).toBeGreaterThan(slow.max - 50);
    expect(fast.current - (fast.max - 50)).toBeGreaterThan(slow.current - (slow.max - 50));
    // Seconds of rest, not a refill.
    expect(slow.current).toBeLessThan(slow.max);
  });
  it("each effort has its own pause: a heavy strike's breath takes longer than a slash's", () => {
    const back = (effort: "swing" | "heavy") => { const p = new StaminaPool(.5); p.spend(20, 0, effort); p.rest(1200, 1200); return p.current - (p.max - 20); };
    expect(back("swing")).toBeGreaterThan(0);
    expect(back("heavy")).toBe(0);
  });
  it("comes back fast in a fresh fighter, slower with wounds and with the fight's work", () => {
    const p = new StaminaPool(.6), fresh = p.recoveryRate();
    expect(fresh).toBeGreaterThan(5);
    expect(p.recoveryRate(.5)).toBeLessThan(fresh);
    expect(p.recoveryRate(1)).toBeCloseTo(fresh * (1 - STAMINA.recovery.woundLoss));
    for (let i = 0; i < 8; i++) p.spend(p.max, i * 1000);
    expect(p.recoveryRate()).toBeCloseTo(fresh * (1 - STAMINA.recovery.wearLoss));
    p.reset(); expect(p.recoveryRate()).toBe(fresh);
  });
});

describe("B: each fighter's stamina in the Lab", () => {
  const natures = { hero: { endurance: .6, build: "balanced" },
    enemy: { endurance: .6, build: "balanced" } } as const;
  it("charges runs, dodges, heavy swings and held draws; a push costs nothing; standing rests", () => {
    const logs: string[] = [];
    const s = new FighterStamina(natures, (_, who, t) => logs.push(who + " " + t));
    s.travel("hero", "knockback", 3, 6, 0);
    expect(s.share("hero")).toBe(1);
    s.travel("hero", "step", 4, 5, 0);
    s.travel("hero", "evade", 1.3, 4, 0);
    s.swing("hero", "heavy_strike", 0);
    s.frame(0, { hero: { standing: false, drawHeld: true }, enemy: { standing: true, drawHeld: false } });
    s.frame(1000, { hero: { standing: false, drawHeld: true }, enemy: { standing: true, drawHeld: false } });
    const spent = s.spentBy("hero");
    expect(Object.keys(spent).sort()).toEqual(["dodge", "held draw", "run", "swings"]);
    expect(s.share("enemy")).toBe(1);
    expect(s.share("hero")).toBeLessThan(1);
  });
  it("logs tiring once and its totals at the end", () => {
    const logs: string[] = [];
    const s = new FighterStamina(natures, (_, who, t) => logs.push(who + " " + t));
    for (let i = 0; i < 40; i++) s.travel("enemy", "approach", 2, 5, i);
    expect(logs.filter(l => l.startsWith("enemy tires")).length).toBe(1);
    expect(s.fatigue("enemy")).toBeGreaterThan(0);
    expect(s.mobility("enemy").speed).toBeLessThan(1);
    expect(s.summary("enemy")).toMatch(/lowest \d+%.*run/);
    s.reset();
    expect(s.share("enemy")).toBe(1);
  });
});

describe("B: the movement reports ground covered (stamina's one drain)", () => {
  it("reports each move's metres and speed as it plays", () => {
    const m = new CombatMovementController();
    const a = new THREE.Object3D();
    m.register(a);
    const seen: { kind: string; meters: number; speed: number }[] = [];
    m.onTravel = (_, kind, meters, speed) => seen.push({ kind, meters, speed });
    m.update(0);
    m.stepTo(a, new THREE.Vector3(4, 0, 0), 0, 1000);
    for (let t = 16; t <= 1100; t += 16) m.update(t);
    const total = seen.reduce((n, s) => n + s.meters, 0);
    expect(total).toBeCloseTo(4, 2);
    expect(seen.every(s => s.kind === "step")).toBe(true);
    expect(Math.max(...seen.map(s => s.speed))).toBeGreaterThan(4);
  });
});

describe("B: the body shows how tired it is", () => {
  const forward = new THREE.Vector3(0, 0, 1), right = new THREE.Vector3(-1, 0, 0);
  const base = { forward, right, look: null, allow: 1, velocity: new THREE.Vector3() };
  it("breathes hard and stoops while tired, and not when fresh", () => {
    const fresh = new ProceduralPose(), tired = new ProceduralPose();
    let a = fresh.update({ ...base, dt: 1 / 60 }), b = tired.update({ ...base, dt: 1 / 60, fatigue: 1 });
    let freshMax = 0, tiredMax = 0, tiredForward = 0;
    for (let i = 0; i < 600; i++) {
      a = fresh.update({ ...base, dt: 1 / 60 }); b = tired.update({ ...base, dt: 1 / 60, fatigue: 1 });
      freshMax = Math.max(freshMax, a.parts.breathDeg); tiredMax = Math.max(tiredMax, b.parts.breathDeg);
      tiredForward = new THREE.Vector3(0, 1, 0).applyQuaternion(b.chest).z;
    }
    expect(tiredMax).toBeGreaterThan(freshMax * 1.8);
    // A stoop: the chest tips forward on average (sampled at the last frame,
    // with the breath at most lifting it back by its amplitude).
    expect(tiredForward).toBeGreaterThan(Math.sin((7 - 2.4) * Math.PI / 180) - 1e-3);
  });
});

describe("owner (16 Dec): an archer's work costs too", () => {
  it("an arrow loosed costs a slash's price; backing away costs at any pace", () => {
    expect(shotCost()).toBe(swingCost("slash"));
    // A 2.4 m backpedal at 1.9 m/s (under the free walk) is paid...
    expect(runCost(2.4, 1.9)).toBe(0);
    expect(backCost(2.4, 1.9)).toBeCloseTo(2.4 * STAMINA.cost.backPerMeter, 6);
    // ...and faster than a walk, at least a run's price.
    expect(backCost(2.4, 4)).toBe(Math.max(runCost(2.4, 4), 2.4 * STAMINA.cost.backPerMeter));
  });
  it("the fight's totals name shots and backing away", () => {
    const s = new FighterStamina({hero: {endurance: .6, build: "balanced"},
      enemy: {endurance: .6, build: "balanced"}}, () => {});
    s.shot("hero", 0); s.backAway("hero", 2.4, 1.9, 10);
    expect(s.spentBy("hero")).toEqual({shots: 2, "backing away": 2.4 * STAMINA.cost.backPerMeter});
  });
});
