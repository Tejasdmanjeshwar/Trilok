import * as THREE from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {ARENA_TERRACE, type SeededRandom} from "./terrain";

/**
 * The terrace as drawn (ARENA_TERRACE): a wall of dressed stone courses, a
 * paved deck and ramp, and a pale coping along every sheer edge, so the drop
 * is seen before it is met. One vertex-coloured mesh.
 */
export function terraceGeometry(random: SeededRandom, base: number): THREE.BufferGeometry {
  const t = ARENA_TERRACE, parts: THREE.BufferGeometry[] = [];
  const top = (u: number) => t.height * Math.min(1, Math.max(0, (u - t.foot) / (t.head - t.foot)));
  const slope = Math.atan2(t.height, t.head - t.foot);
  const stone = new THREE.Color(0x8d7f67), pale = new THREE.Color(0xc4b492), moss = new THREE.Color(0x5b6d4a), c = new THREE.Color();
  // (Local: x along the ramp, y up, z across; placed at the end.)
  const block = (w: number, h: number, d: number, at: readonly [number, number, number], color: THREE.Color, tilt = 0, corner?: (x: number, y: number) => number) => {
    const g = new THREE.BoxGeometry(w, h, d), p = g.getAttribute("position") as THREE.BufferAttribute;
    if (tilt) g.rotateZ(tilt);
    g.translate(...at);
    if (corner) for (let i = 0; i < p.count; i++) p.setY(i, corner(p.getX(i), p.getY(i)));
    g.computeVertexNormals();
    const tint = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      // Mossy and damp at its foot.
      c.copy(color).lerp(moss, .55 * Math.max(0, 1 - p.getY(i) / .7)).toArray(tint, i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(tint, 3));
    parts.push(g);
  };
  const shade = () => stone.clone().multiplyScalar(random.range(.82, 1.12)).lerp(pale, random.range(0, .25));
  const COURSE = .5, JOINT = .018, DEPTH = .34;
  // The two long walls: courses cut along the ramp.
  for (const side of [-1, 1]) for (let row = 0; row * COURSE < t.height; row++) {
    const y0 = row * COURSE, y1 = y0 + COURSE, from = t.foot + y0 / t.height * (t.head - t.foot);
    for (let u = from - random.range(0, .4); u < t.end;) {
      const w = random.range(.75, 1.25), a = Math.max(from, u), b = u + w > t.end - .3 ? t.end : u + w;
      if (b - a > .08) block(b - a - JOINT, COURSE - JOINT, DEPTH, [(a + b) / 2, (y0 + y1) / 2, side * (t.half - DEPTH / 2 - random.range(0, .03))], shade(), 0,
        (x, y) => Math.min(y, Math.max(y0 - .02, top(x) - .05)));
      u = b;
    }
  }
  // The deck's end.
  for (let row = 0; row * COURSE < t.height; row++) for (let v = -t.half - random.range(0, .5); v < t.half;) {
    const w = random.range(.7, 1.15), a = Math.max(-t.half + DEPTH, v), b = v + w > t.half - DEPTH - .3 ? t.half - DEPTH : v + w;
    if (b - a > .08) block(DEPTH, COURSE - JOINT, b - a - JOINT, [t.end - DEPTH / 2 - random.range(0, .03), (row + .5) * COURSE, (a + b) / 2], shade());
    v = b < t.half - DEPTH ? b : t.half;
  }
  // Core, seen through the joints as mortar.
  const mortar = new THREE.Color(0x4a4438), inset = .05;
  const paving = (from: number, to: number, tilt: number) => {
    const length = to - from, along = length / Math.cos(tilt), slabs = Math.round(along / .85);
    for (let i = 0; i < slabs; i++) for (let j = 0; j < 4; j++) {
      const u = from + (i + .5) * length / slabs, half = t.half - .3, w = half / 2;
      block(along / slabs - JOINT, .12, w - JOINT, [u + Math.sin(tilt) * .06, top(u) - .06 * Math.cos(tilt), -half + (j + .5) * w], shade().lerp(pale, .25), tilt);
    }
    // The coping: a pale kerb flush with the walls.
    for (const side of [-1, 1]) for (let i = 0; i < slabs; i++) {
      const u = from + (i + .5) * length / slabs;
      block(along / slabs - JOINT, .17, .3, [u + Math.sin(tilt) * .08, top(u) - .078 * Math.cos(tilt), side * (t.half - .15)], pale.clone().multiplyScalar(random.range(.92, 1.08)), tilt);
    }
  };
  paving(t.foot + .25, t.head, slope);
  paving(t.head, t.end - .3, 0);
  for (let j = 0; j < 4; j++) block(.3, .17, t.half / 2 - JOINT, [t.end - .15, t.height - .078, -t.half + (j + .5) * t.half / 2], pale.clone().multiplyScalar(random.range(.92, 1.08)));
  block(t.end - t.foot - inset * 2, t.height, (t.half - inset) * 2, [(t.foot + t.end) / 2, t.height / 2, 0], mortar, 0, (x, y) => y > .1 ? top(x) - .07 : y);
  // The ramp's ridge at its head: the box above is cut there by a second one.
  block(t.end - t.head - inset, t.height - .1, (t.half - inset) * 2, [(t.head + t.end - inset) / 2, (t.height - .1) / 2, 0], mortar);
  const geometry = mergeGeometries(parts.map(g => g.toNonIndexed()))!;
  for (const g of parts) g.dispose();
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(t.along.x, 0, t.along.z), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-t.along.z, 0, t.along.x)).setPosition(t.x, base, t.z);
  geometry.applyMatrix4(m);
  geometry.computeBoundingSphere();
  return geometry;
}
