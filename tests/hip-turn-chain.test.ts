import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { carryHipTurn, carryHipTurnChain, hipYaw, travelInTurnedHips, turnHips } from "../apps/web/src/actors/PoseLayers";

/** Owner (13 Dec): the archer's hips deformed while aiming on the move. */
type Q = [number, number, number, number];
const yaw = (deg: number): Q => {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(deg));
  return [q.x, q.y, q.z, q.w];
};
const pose = (hips: number, rest: number) => [
  {jointId: "hips", rotation: yaw(hips)},
  {jointId: "spine", rotation: yaw(rest)}, {jointId: "spine1", rotation: yaw(rest)},
  {jointId: "chest", rotation: yaw(rest)},
];
/** The chest's turn in the hips' parent frame (deg), and each spine joint's own turn. */
function measure(p: readonly {jointId: string; rotation?: readonly number[]}[]) {
  const q = (id: string) => new THREE.Quaternion(...(p.find(j => j.jointId === id)!.rotation as Q));
  const chest = q("hips").multiply(q("spine")).multiply(q("spine1")).multiply(q("chest"));
  const angle = (x: THREE.Quaternion) => THREE.MathUtils.radToDeg(2 * Math.acos(Math.min(1, Math.abs(x.w))));
  return {chest: angle(chest), worst: Math.max(angle(q("spine")), angle(q("spine1")), angle(q("chest")))};
}

describe("aiming hip turn on the move", () => {
  // Walking legs keep the hips square (0); the bow stance turns them 84 deg.
  const walking = pose(0, 0), aiming = pose(84, 0);
  it("turns the upper body as far as the one-joint version", () => {
    const one = measure(carryHipTurn(walking, aiming, "hips", "spine", 1));
    const chain = measure(carryHipTurnChain(walking, aiming, "hips", ["spine", "spine1", "chest"], 1));
    expect(chain.chest).toBeCloseTo(one.chest, 3);
    expect(one.chest).toBeCloseTo(84, 3);
  });
  it("no spine joint twists more than its share", () => {
    const one = measure(carryHipTurn(walking, aiming, "hips", "spine", 1));
    const chain = measure(carryHipTurnChain(walking, aiming, "hips", ["spine", "spine1", "chest"], 1));
    expect(one.worst).toBeCloseTo(84, 3);
    expect(chain.worst).toBeCloseTo(28, 3);
  });
  it("follows the layer weight, and leaves a pose without a turn alone", () => {
    const half = measure(carryHipTurnChain(walking, aiming, "hips", ["spine", "spine1", "chest"], .5));
    expect(half.chest).toBeCloseTo(42, 3);
    expect(carryHipTurnChain(walking, walking, "hips", ["spine", "spine1", "chest"], 1)).toEqual(walking);
  });
});

describe("drawing on the move keeps the side-on stance in the hips", () => {
  // Measured live (13 Dec): strafing away from the draw hand, the strafe
  // clip turned the hips +67 deg and the stance wanted -88 deg: 155 deg of
  // spine twist. Turning the hips to the stance leaves the spine its own pose.
  it("reads the stance's turn from rest, either way round", () => {
    expect(THREE.MathUtils.radToDeg(hipYaw(yaw(-91), yaw(0)))).toBeCloseTo(-91, 3);
    expect(THREE.MathUtils.radToDeg(hipYaw(yaw(170), yaw(-20)))).toBeCloseTo(-170, 3);
  });
  it("the legs walk in the turned hips' frame and the body still travels the same way", () => {
    const turn = THREE.MathUtils.degToRad(-90);
    // Hips turned 90 deg right: travelling left is walking backward for the legs...
    const left = travelInTurnedHips(0, 1, turn);
    expect(left.forward).toBeCloseTo(-1, 6);
    expect(left.left).toBeCloseTo(0, 6);
    // ...and travelling at the target is a step to the legs' left.
    const ahead = travelInTurnedHips(1, 0, turn);
    expect(ahead.forward).toBeCloseTo(0, 6);
    expect(ahead.left).toBeCloseTo(1, 6);
    // Round trip: the legs' direction turned back by the hips is the travel.
    const legs = travelInTurnedHips(.6, -.8, .7), c = Math.cos(.7), s = Math.sin(.7);
    expect(legs.forward * c - legs.left * s).toBeCloseTo(.6, 6);
    expect(legs.forward * s + legs.left * c).toBeCloseTo(-.8, 6);
  });
  it("turns only the hips, about up", () => {
    const turned = turnHips(pose(67, 5), "hips", THREE.MathUtils.degToRad(-155));
    expect(THREE.MathUtils.radToDeg(hipYaw(turned[0]!.rotation!, yaw(0)))).toBeCloseTo(-88, 3);
    expect(turned.slice(1)).toEqual(pose(67, 5).slice(1));
  });
});
