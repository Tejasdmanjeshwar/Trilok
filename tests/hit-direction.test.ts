import { describe, expect, it } from "vitest";
import { angleDeg, blowDirection, fittingReactions, pickReaction, reactionScore, toLocal, toWorld } from "../apps/web/src/combat/HitDirection";

/** C6.6 Phase 6: a hit reads in the direction of the blow (same rules for both fighters). */
describe("the blow's direction", () => {
  it("is the line from attacker to target, swung toward the blade's travel across it", () => {
    const line = blowDirection({x: 0, z: 0}, {x: 0, z: 2}, null)!;
    expect(line.x).toBeCloseTo(0, 9); expect(line.z).toBeCloseTo(1, 9);
    // A cut travelling to world +x swings the push that way (share .8: 39 deg off the line).
    const cut = blowDirection({x: 0, z: 0}, {x: 0, z: 2}, {x: 3, z: 0})!;
    expect(cut.x).toBeGreaterThan(0);
    expect(angleDeg(cut, line)).toBeCloseTo(Math.atan(.8) * 180 / Math.PI, 6);
    // A thrust (travel along the line) is the line.
    const thrust = blowDirection({x: 0, z: 0}, {x: 0, z: 2}, {x: 0, z: 5})!;
    expect(angleDeg(thrust, line)).toBeCloseTo(0, 6);
    // The same rule whichever fighter strikes (mirrored geometry).
    const back = blowDirection({x: 0, z: 2}, {x: 0, z: 0}, {x: -3, z: 0})!;
    expect(back.x).toBeCloseTo(-cut.x, 9); expect(back.z).toBeCloseTo(-cut.z, 9);
  });
  it("turns into a fighter's own frame and back", () => {
    for (const yaw of [0, .7, -2.4]) {
      const w = {x: .6, z: -.8}, l = toLocal(w, yaw), r = toWorld(l, yaw);
      expect(r.x).toBeCloseTo(w.x, 9); expect(r.z).toBeCloseTo(w.z, 9);
    }
    // Facing +x (yaw +90 deg in three.js), a push to world +x is straight ahead.
    const ahead = toLocal({x: 1, z: 0}, Math.PI / 2);
    expect(ahead.z).toBeCloseTo(1, 9); expect(ahead.x).toBeCloseTo(0, 9);
  });
});

describe("the reaction that answers it", () => {
  // Measured on the body (13 Dec): where each clip throws the head (x: left, z: ahead).
  const clips = [
    {id: "from-left", lean: {x: -.28, y: -.23, z: -.03}},
    {id: "from-right", lean: {x: .54, y: -.10, z: -.09}},
    {id: "thrown-back", lean: {x: .03, y: -.13, z: -.76}},
    {id: "gut-fold", lean: {x: -.30, y: -.27, z: .27}},
    {id: "no-lean", lean: {x: .01, y: 0, z: .02}},
  ];
  it("a push to the fighter's right plays the clip thrown right; to its left, the one thrown left", () => {
    expect(pickReaction(clips, {x: -1, z: 0})!.pick.id).toBe("from-left");
    expect(pickReaction(clips, {x: 1, z: 0})!.pick.id).toBe("from-right");
  });
  it("a frontal blow throws the body back, or doubles it over", () => {
    expect(pickReaction(clips, {x: 0, z: -1})!.pick.id).toBe("thrown-back");
    expect(pickReaction(clips.filter(c => c.id !== "thrown-back"), {x: 0, z: -1})!.pick.id).toBe("gut-fold");
    expect(reactionScore(clips[3]!.lean, {x: 0, z: -1})).toBeCloseTo(.85, 9);
  });
  it("a blow to the head never doubles the body over", () => {
    const noBack = clips.filter(c => c.id !== "thrown-back");
    expect(pickReaction(noBack, {x: 0, z: -1}, undefined, false)!.pick.id).not.toBe("gut-fold");
    expect(reactionScore(clips[3]!.lean, {x: 0, z: -1}, undefined, false)).toBeLessThan(0);
  });
  it("a clip without a lean has no direction", () => {
    expect(reactionScore(clips[4]!.lean, {x: 1, z: 0})).toBe(0);
  });
  it("every clip that leans nearly as well as the best may answer a blow, a bad one never", () => {
    const at = (id: string, deg: number) => ({id, lean: {x: Math.sin(deg * Math.PI / 180) * .3, y: 0, z: Math.cos(deg * Math.PI / 180) * .3}});
    const pool = [at("dead on", 90), at("near", 60), at("off", 20), at("against", -90)];
    const ids = (push: {x: number; z: number}) => fittingReactions(pool, push, {least: .6, slack: .25}).map(c => c.id);
    expect(ids({x: 1, z: 0})).toEqual(["dead on", "near"]);
    expect(ids({x: 0, z: -1})).toEqual([]);
  });
});
