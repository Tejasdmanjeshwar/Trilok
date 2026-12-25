import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { CombatCameraDirector } from "../apps/web/src/camera/CombatCameraDirector";
import { CAMERA_PUNCH, impactLayers } from "../apps/web/src/combat/ImpactFeel";

/** Phase 6 (impact and reactions): a landed blow layers what struck and
 * what it struck; the camera is punched along the blow. */
describe("impact layers", () => {
  it("a blade cuts, a kick thuds, an arrow thunks, armour rings", () => {
    expect(impactLayers({melee: true, kick: false, armoured: false, heavy: false})).toEqual(["flesh_cut"]);
    expect(impactLayers({melee: true, kick: false, armoured: false, heavy: true})).toEqual(["flesh_cut", "flesh_thud"]);
    expect(impactLayers({melee: true, kick: true, armoured: false, heavy: true})).toEqual(["flesh_thud"]);
    expect(impactLayers({melee: false, kick: false, armoured: false, heavy: false})).toEqual(["arrow_thunk"]);
    expect(impactLayers({melee: true, kick: false, armoured: true, heavy: true})).toEqual(["flesh_cut", "armour_ring"]);
  });
  it("the camera punch moves along the blow, is capped and dies away", () => {
    vi.stubGlobal("window", {matchMedia: () => ({matches: false})});
    try {
      const hero = new THREE.Group(), enemy = new THREE.Group();
      enemy.position.set(0, 0, -3);
      const camera = new THREE.PerspectiveCamera(44, 1.5, .1, 180);
      const director = new CombatCameraDirector(camera, hero, enemy);
      director.punch({x: 1, z: 0}, CAMERA_PUNCH.meters.heavy, CAMERA_PUNCH.decay);
      expect(director.punchNow).toBeCloseTo(CAMERA_PUNCH.meters.heavy, 6);
      director.punch({x: 1, z: 0}, 1);
      expect(director.punchNow).toBeCloseTo(.25, 6);
      for (let i = 0; i < 30; i++) director.update(1 / 60, true);
      expect(director.punchNow).toBeLessThan(.01);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
