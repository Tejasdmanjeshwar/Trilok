import { describe, expect, it } from "vitest";
import { configureLabClock, labFrame, labNow, labSlowMotion, labTimeScale } from "../apps/web/src/core/LabClock";

describe("C6.6 Phase 2 perfect-dodge slow motion clock", () => {
  it("runs full speed for the lead-in, then slow, then eases back to full speed", () => {
    configureLabClock("?lab-step=60");
    const step = 1000 / 60;
    const start = labNow();
    labSlowMotion(.3, 300, 120, 33);
    const advances: number[] = [];
    let last = start;
    for (let i = 0; i < 80; i++) { const t = labFrame(0); advances.push(t - last); last = t; }
    // The first two frames (the 33 ms lead-in) play at full speed.
    expect(advances[0]).toBeCloseTo(step, 6);
    expect(advances[1]).toBeCloseTo(step, 6);
    // Then slow at x0.3.
    expect(advances[3]).toBeCloseTo(step * .3, 6);
    // It ends: back to full speed, never faster.
    expect(Math.max(...advances)).toBeLessThanOrEqual(step + 1e-9);
    expect(advances.at(-1)).toBeCloseTo(step, 6);
    expect(labTimeScale()).toBe(1);
  });
});
