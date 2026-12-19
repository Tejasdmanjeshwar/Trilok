import { describe, expect, it } from "vitest";
import { chooseStance, STANCES, stanceOptions, type StanceId } from "../apps/web/src/combat/TurnStance";
import { FighterStamina } from "../apps/web/src/combat/FighterStamina";

const at = (self: "ranged" | "melee", other: "ranged" | "melee", separation = 5, selfShare = 1) =>
  stanceOptions({self, other, separation, selfShare});

describe("owner 16 Dec: a stance for the opponent's turn, not an end-turn button", () => {
  it("offers two: the one that fits the matchup, then its opposite trade", () => {
    expect(at("ranged", "melee")).toEqual(["keep_range", "catch_breath"]);
    expect(at("melee", "ranged")).toEqual(["stalk", "brace"]);
    expect(at("melee", "melee", 2)).toEqual(["brace", "stay_light"]);
    expect(at("melee", "melee", 6)).toEqual(["stay_light", "brace"]);
    expect(at("ranged", "ranged")).toEqual(["stay_light", "catch_breath"]);
  });
  it("a tired fighter is offered its breath first", () => {
    for (const [s, o] of [["ranged", "melee"], ["melee", "ranged"], ["melee", "melee"], ["ranged", "ranged"]] as const)
      expect(at(s, o, 3, .2)[0]).toBe("catch_breath");
  });
  it("the two offers always differ", () => {
    for (const s of ["ranged", "melee"] as const) for (const o of ["ranged", "melee"] as const)
      for (const d of [1, 6]) for (const sh of [.1, 1]) { const [a, b] = at(s, o, d, sh); expect(a).not.toBe(b); }
  });
  it("every stance changes something real, and trades something away", () => {
    const neutral = {keepsRange: false, stalks: false, presses: true, commitShift: 0, restRate: 1, speedShare: 1, balanceShare: 1, dodgeShare: 1, guardUp: false};
    for (const [id, e] of Object.entries(STANCES) as [StanceId, typeof STANCES[StanceId]][]) {
      const changed = Object.entries(neutral).filter(([k, v]) => e[k as keyof typeof e] !== v);
      expect(changed.length, id).toBeGreaterThan(0);
    }
    // The trades: bracing is slower, catching breath is shorter to dodge, staying light never rests.
    expect(STANCES.brace.speedShare).toBeLessThan(1); expect(STANCES.brace.balanceShare).toBeGreaterThan(1);
    expect(STANCES.catch_breath.restRate).toBeGreaterThan(1); expect(STANCES.catch_breath.dodgeShare).toBeLessThan(1);
    expect(STANCES.stay_light.dodgeShare).toBeGreaterThan(1); expect(STANCES.stay_light.restRate).toBe(0);
    expect(STANCES.stalk.commitShift).toBeGreaterThan(0); expect(STANCES.stalk.restRate).toBeLessThan(1);
  });
  it("the AI takes the fitting stance mostly; an aggressive one leans to the forward offer", () => {
    const pick = (aggression: number, offer: readonly [StanceId, StanceId]) => {
      let alt = 0, seed = 1;
      const draw = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < 2000; i++) if (chooseStance(offer, aggression, draw) === offer[1]) alt++;
      return alt / 2000;
    };
    // Close melee: brace fits; stay light is forward.
    expect(pick(.5, ["brace", "stay_light"])).toBeCloseTo(.2, 1);
    expect(pick(.9, ["brace", "stay_light"])).toBeGreaterThan(pick(.3, ["brace", "stay_light"]));
    // Stalk is forward: an aggressive blade rarely braces instead.
    expect(pick(.9, ["stalk", "brace"])).toBeLessThan(pick(.3, ["stalk", "brace"]));
  });
});

describe("a stance's rest rate on the stamina pool", () => {
  const nature = {endurance: .5, build: "balanced" as const, discipline: "mixed" as const};
  const rested = (restRate: number) => {
    const s = new FighterStamina({hero: nature, enemy: nature}, () => {});
    s.effort("hero", "jump", 30, 0);
    s.frame(0, {hero: {standing: true, drawHeld: false}, enemy: {standing: true, drawHeld: false}});
    s.frame(8000, {hero: {standing: true, drawHeld: false, restRate}, enemy: {standing: true, drawHeld: false}});
    return s.share("hero");
  };
  it("catching breath rests faster, on its toes not at all", () => {
    expect(rested(2)).toBeGreaterThan(rested(1));
    expect(rested(0)).toBeLessThan(rested(1));
  });
});
