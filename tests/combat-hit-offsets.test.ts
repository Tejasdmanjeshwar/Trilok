import { describe, expect, it } from "vitest";
import { fairHitOffsets, queueAttack } from "../packages/combat/src/index";
import { PREVIEW_CATALOG, createPreviewEncounter } from "../apps/web/src/combat/preview-encounter";
import { EncounterSession } from "../apps/web/src/combat/EncounterSession";

/** C6.6: a hit lands when the animation's swing lands, within fair bounds. */
describe("hit times from the performance", () => {
  const state = createPreviewEncounter();
  it("takes the performance's time, never later than authored", () => {
    const slash = PREVIEW_CATALOG.attacks.slash!;
    expect(fairHitOffsets(state, { defenderId: "enemy", moveId: "slash" }, PREVIEW_CATALOG, [800])).toEqual([800]);
    expect(fairHitOffsets(state, { defenderId: "enemy", moveId: "slash" }, PREVIEW_CATALOG, [5000]))
      .toEqual([slash.impactOffsetTicks]);
  });
  it("never sooner than a defence window can open after the strike shows", () => {
    const [t] = fairHitOffsets(state, { defenderId: "enemy", moveId: "slash" }, PREVIEW_CATALOG, [50]);
    const session = new EncounterSession();
    session.equip("hero", "sword");
    const next = queueAttack(session.state, { attackerId: "hero", defenderId: "enemy", moveId: "slash",
      distanceAtStartMeters: 1.5, startedTick: 1000, hitOffsetsTicks: [50] }, PREVIEW_CATALOG);
    const hit = next.pending!.hits[0]!;
    expect(hit.impactTick).toBe(1000 + t!);
    for (const timing of Object.values(hit.timingByDefenseId))
      expect(hit.impactTick - timing.earlyTicks).toBeGreaterThanOrEqual(1000);
  });
  it("a draw already seen is its own warning: the arrow lands as soon as it flies there", () => {
    const shielded = { ...state, actors: { ...state.actors, enemy: { ...state.actors.enemy!, equippedId: "rakshasa_sword", carriedDefenseMoveIds: ["shield_guard"] } } };
    const at = (shownTicks: number) => fairHitOffsets(shielded, { defenderId: "enemy", moveId: "arrow", shownTicks }, PREVIEW_CATALOG, [330])[0];
    expect(at(700)).toBe(330);
    expect(at(0)).toBeGreaterThan(330);
    expect(at(100)).toBeLessThanOrEqual(at(0)!);
  });
  it("keeps every hit of a combination in order and fair", () => {
    const id = Object.keys(PREVIEW_CATALOG.attacks).find(k => (PREVIEW_CATALOG.attacks[k]!.hits?.length ?? 0) > 1)!;
    const n = PREVIEW_CATALOG.attacks[id]!.hits!.length;
    const out = fairHitOffsets(state, { defenderId: "hero", moveId: id }, PREVIEW_CATALOG, Array(n).fill(10));
    for (let i = 1; i < n; i++) expect(out[i]!).toBeGreaterThan(out[i - 1]!);
  });
});
