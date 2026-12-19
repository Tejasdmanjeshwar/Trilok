import { describe, expect, it } from "vitest";
import { EnemyCombatBrain, ENEMY_PROFILES } from "../packages/combat-ai/src/index";
import { FEINT_CONFIG, LAB_CLIPS, labClipLength, labFeintSource, labWarp, sampleWarp } from "../apps/web/src/actors/SkinnedWarriorMotions";

/** C6.6 Phase 5: a feint shows a real swing, breaks it off, then strikes. */
describe("C6.6 Phase 5 feints", () => {
  const real = { clips: [{ id: "sword-shield-slash-3", strikes: LAB_CLIPS["sword-shield-slash-3"]!.strikes }] };

  it("cuts the lead swing just before its strike, which no longer counts as a strike", () => {
    const source = labFeintSource("sword-shield-slash-1", real);
    expect(source.clips).toHaveLength(2);
    const lead = source.clips[0]!;
    expect(lead.strikes).toEqual([]);
    expect(lead.untilSeconds).toBeCloseTo(.6 - FEINT_CONFIG.breakLeadSeconds, 6);
    expect(labClipLength(lead)).toBeCloseTo(lead.untilSeconds!, 6);
    expect(labClipLength(source.clips[1]!)).toBe(LAB_CLIPS["sword-shield-slash-3"]!.durationSeconds);
  });

  it("matches the break-off to the feint cue and the real strike to the impact", () => {
    const source = labFeintSource("sword-shield-slash-1", real);
    const anchors = labWarp(source, { durationMs: 1820, impactsMs: [1460], feintsMs: [900] });
    const cut = source.clips[0]!.untilSeconds!;
    expect(sampleWarp(anchors, 900)).toBeCloseTo(cut, 3);
    expect(sampleWarp(anchors, 1460)).toBeCloseTo(cut + LAB_CLIPS["sword-shield-slash-3"]!.strikes[0]!, 3);
    // Increasing throughout (never runs backwards).
    for (let i = 1; i < anchors.length; i++) {
      expect(anchors[i]!.ms).toBeGreaterThan(anchors[i - 1]!.ms);
      expect(anchors[i]!.s).toBeGreaterThan(anchors[i - 1]!.s);
    }
  });

  it("reads feints more often with skill (seeded)", () => {
    const rate = (k: keyof typeof ENEMY_PROFILES): number => {
      const brain = new EnemyCombatBrain(ENEMY_PROFILES[k], 7);
      let reads = 0;
      for (let i = 0; i < 2000; i++) if (brain.readsFeint()) reads++;
      return reads / 2000;
    };
    const novice = rate("novice"), capable = rate("capable"), elite = rate("elite");
    expect(novice).toBeCloseTo(.35, 1);
    expect(capable).toBeCloseTo(.6, 1);
    expect(elite).toBeCloseTo(.85, 1);
  });
});
