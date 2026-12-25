import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { CombatCameraDirector, STANCE_SHOT } from "../apps/web/src/camera/CombatCameraDirector";

/** Owner (13 Dec, Expedition 33's battle camera): a melee hero idling or
 * strafing in its own turn is framed from close behind its right shoulder. */
describe("melee stance shot", () => {
  const setup = (enemyAt: THREE.Vector3) => {
    const hero = new THREE.Group(), enemy = new THREE.Group();
    enemy.position.copy(enemyAt);
    const camera = new THREE.PerspectiveCamera(44, 1.5, .1, 180);
    const director = new CombatCameraDirector(camera, hero, enemy);
    director.setCombatAxisReference(new THREE.Vector3(0, 0, -1));
    director.setShot("decision");
    director.setIdleStance(true);
    director.update(.016, true);
    return {camera, director};
  };
  it("sits behind the hero's right shoulder, whichever way the line runs", () => {
    vi.stubGlobal("window", {matchMedia: () => ({matches: false})});
    try {
      for (const deg of [0, 70, 160, -110]) {
        const fwd = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(deg));
        const {camera, director} = setup(fwd.clone().multiplyScalar(3));
        expect(director.framedShot).toBe("stance");
        const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
        // A 2.75 m fighter (scale 1): offsets in its heights.
        expect(camera.position.dot(right), String(deg)).toBeCloseTo(STANCE_SHOT.side * 2.75, 5);
        expect(camera.position.dot(fwd), String(deg)).toBeCloseTo(STANCE_SHOT.ahead * 2.75, 5);
        expect(camera.position.y).toBeCloseTo(STANCE_SHOT.height * 2.75, 5);
        // Looking toward the opponent, a little down.
        const dir = camera.getWorldDirection(new THREE.Vector3());
        expect(dir.y).toBeLessThan(0);
        expect(dir.clone().setY(0).normalize().dot(fwd)).toBeGreaterThan(.8);
      }
    } finally { vi.unstubAllGlobals(); }
  });
  it("frames by the fighter's own height (a smaller fighter, a closer camera)", () => {
    vi.stubGlobal("window", {matchMedia: () => ({matches: false})});
    try {
      const {camera, director} = setup(new THREE.Vector3(0, 0, -3));
      director.setFraming(1.8 / 2.75, undefined);
      director.update(.016, true);
      expect(camera.position.x).toBeCloseTo(STANCE_SHOT.side * 1.8, 5);
      expect(camera.position.y).toBeCloseTo(STANCE_SHOT.height * 1.8, 5);
    } finally { vi.unstubAllGlobals(); }
  });
  it("is only the decision's framing: other shots are untouched", () => {
    vi.stubGlobal("window", {matchMedia: () => ({matches: false})});
    try {
      const {director} = setup(new THREE.Vector3(0, 0, -3));
      director.setShot("windup");
      expect(director.framedShot).toBe("windup");
      director.setShot("decision");
      director.setIdleStance(false);
      expect(director.framedShot).toBe("decision");
    } finally { vi.unstubAllGlobals(); }
  });
});
describe("melee stance shot, close in", () => {
  it("slides out to the right to show the opponent, keeping the hero on the left", () => {
    vi.stubGlobal("window", {matchMedia: () => ({matches: false})});
    try {
      const hero = new THREE.Group(), enemy = new THREE.Group();
      enemy.position.set(0, 0, -1.6);
      const camera = new THREE.PerspectiveCamera(52, 1.6, .1, 180);
      const director = new CombatCameraDirector(camera, hero, enemy);
      director.setFraming(2.1 / 2.75, 2.2 / 2.75);
      director.setShot("decision");
      director.setIdleStance(true);
      director.update(.016, true);
      // Still behind and on the right (the fighter's right is +x here).
      expect(camera.position.x).toBeGreaterThan(0);
      expect(camera.position.z).toBeGreaterThan(0);
      expect(director.clearance!).toBeGreaterThan(director.clearanceBefore!);
      // The hero on the left half of the picture.
      camera.updateMatrixWorld();
      const onScreen = new THREE.Vector3(0, 1.3, 0).project(camera);
      expect(onScreen.x).toBeLessThan(0);
    } finally { vi.unstubAllGlobals(); }
  });
});
