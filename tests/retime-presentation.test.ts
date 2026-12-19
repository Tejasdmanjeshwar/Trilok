import { describe, expect, it } from "vitest";
import { presentationForAttack, retimePresentation } from "../apps/web/src/combat/attack-presentation";
import { PREVIEW_CATALOG } from "../apps/web/src/combat/preview-encounter";

describe("C6.6: a presentation retimed to the hits as performed", () => {
  it("lands its impact cue on the new hit, keeps cue order and the tail", () => {
    const move = PREVIEW_CATALOG.attacks.slash!;
    const plan = presentationForAttack(move);
    const out = retimePresentation(plan, [800]);
    const impact = out.sequence.cues.find(c => c.type === "melee_impact")!;
    expect(impact.atMs).toBe(800);
    expect(out.sequence.durationMs).toBe(plan.sequence.durationMs - (move.impactOffsetTicks - 800));
    const times = out.sequence.cues.map(c => c.atMs);
    const before = plan.sequence.cues.map(c => c.atMs);
    // Same order as authored.
    const order = (xs: number[]) => xs.map((_, i) => i).sort((a, b) => xs[a]! - xs[b]! || a - b);
    expect(order(times)).toEqual(order(before));
    expect(out.approachDurationMs).toBeLessThanOrEqual(700);
  });
  it("leaves an unchanged timing alone", () => {
    const move = PREVIEW_CATALOG.attacks.slash!;
    const plan = presentationForAttack(move);
    expect(retimePresentation(plan, [move.impactOffsetTicks])).toBe(plan);
  });
});
