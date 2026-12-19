import { describe, expect, it } from "vitest";
import {
  ENEMY_PROFILES, EnemyCombatBrain, HABIT_CONFIG, habitBonus, journaledBrain, journalFromLog, journalText,
  replayJournal,
} from "../packages/combat-ai/src/index";
import { EncounterSession } from "../apps/web/src/combat/EncounterSession";

/** C6.6 Phase 5 (plan 10.6, 20.4): bounded habit learning; decisions replay from the log. */
describe("C6.6 Phase 5 habit learning", () => {
  it("expects a move more with each sighting, up to a bound", () => {
    expect(habitBonus(0, 1)).toBe(0);
    expect(habitBonus(2, 1)).toBeCloseTo(2 * HABIT_CONFIG.perSighting);
    expect(habitBonus(50, 1)).toBe(HABIT_CONFIG.maxBonus);
    expect(habitBonus(3, .5)).toBeLessThan(habitBonus(3, 1));
  });

  it("answers a repeated heavy attack more often over a fight, but never every one", () => {
    // Many seeded fights: how often the elite answers the heavy the k-th time it sees it.
    const rate = (sightings: number): number => {
      let answered = 0;
      const fights = 400;
      for (let seed = 1; seed <= fights; seed++) {
        const session = new EncounterSession();
        session.state = {...session.state, actors: {...session.state.actors,
          hero: {...session.state.actors.hero!, equippedId: "sword"},
          enemy: {...session.state.actors.enemy!, equippedId: "rakshasa_sword"}}};
        session.attack("hero", "enemy", "heavy_crush", 1.7, 100);
        // Hashed, as the game seeds it (xorshift's first draw from a tiny seed is near 0).
        const brain = new EnemyCombatBrain(ENEMY_PROFILES.elite, Math.imul(seed, 0x9e3779b1) | 0 || 7);
        for (let k = 0; k < sightings; k++) brain.observeMove("hero", "heavy_crush");
        const plan = brain.planReaction(session.state, session.catalog, "enemy", 600,
          {threatFromTick: 100, aimFromTick: null});
        if (plan) answered++;
      }
      return answered / fights;
    };
    const first = rate(0), fifth = rate(4), tenth = rate(9);
    expect(fifth).toBeGreaterThan(first + .08);
    expect(tenth).toBeGreaterThanOrEqual(fifth);
    expect(tenth).toBeLessThan(1);
  });
});

describe("C6.6 Phase 5 decision replay", () => {
  it("a fresh brain with the journal's profile and seed gives the same decisions", () => {
    const session = new EncounterSession();
    const {brain, journal} = journaledBrain(ENEMY_PROFILES.capable, 4242, session.catalog);
    for (let i = 0; i < 6; i++) {
      session.reset();
      session.attack("hero", "enemy", "arrow", 8, 100 + i, "head");
      brain.observeMove("hero", "arrow");
      brain.planReaction(session.state, session.catalog, "enemy", 400, {threatFromTick: 100, aimFromTick: 300});
      brain.readsFeint();
      brain.takesOpening();
      brain.observeAttack("hero", "head");
    }
    // Through the saved log's text and back.
    const log = "+ 0.000s f1 dt0 note - x\n# decision journal " + journalText(journal) + "\n";
    const back = journalFromLog(log)!;
    const replay = replayJournal(back, session.catalog);
    expect(replay.entries).toBe(journal.entries.length);
    expect(replay.decisions).toBeGreaterThan(6);
    expect(replay.mismatches).toEqual([]);
    // Another seed is another fight.
    expect(replayJournal({...back, seed: 4243}, session.catalog).mismatches.length).toBeGreaterThan(0);
  });
});
