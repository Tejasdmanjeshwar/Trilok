import * as THREE from "three";

/** Immutable triangle soup copied into the prop-root coordinate frame.
 * Each rendered mesh remains a separate closed surface so overlapping parts
 * (shaft, collar and head) are evaluated as a union rather than parity-cancelled. */
export interface PropSurface {
  readonly triangles: readonly THREE.Triangle[];
  readonly bounds: THREE.Box3;
}
export type PropSurfaceSet = readonly PropSurface[];

const rayDirection = new THREE.Vector3(1, 0.3713906763541037, 0.17320508075688773).normalize();

/** Build exact contact surfaces from the meshes that are actually rendered.
 * Transforming once keeps the forensic query independent of scene parenting and
 * avoids rebuilding triangles during morphology/contact candidate evaluation. */
export function buildPropSurfaceSet(root: THREE.Object3D): PropSurfaceSet {
  root.updateMatrixWorld(true);
  const inverseRoot = root.matrixWorld.clone().invert();
  const surfaces: PropSurface[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const geometry = object.geometry;
    const position = geometry.getAttribute("position");
    if (!position || position.count < 3) throw new Error("Throwing prop mesh has no triangle positions");
    const index = geometry.getIndex();
    const relative = new THREE.Matrix4().multiplyMatrices(inverseRoot, object.matrixWorld);
    const triangles: THREE.Triangle[] = [];
    const bounds = new THREE.Box3();
    const read = (vertex: number, target: THREE.Vector3) =>
      target.fromBufferAttribute(position, vertex).applyMatrix4(relative);
    const triangleCount = index ? index.count / 3 : position.count / 3;
    if (!Number.isInteger(triangleCount)) throw new Error("Throwing prop geometry is not triangulated");
    for (let i = 0; i < triangleCount; i++) {
      const ia = index ? index.getX(i * 3) : i * 3;
      const ib = index ? index.getX(i * 3 + 1) : i * 3 + 1;
      const ic = index ? index.getX(i * 3 + 2) : i * 3 + 2;
      read(ia, a); read(ib, b); read(ic, c);
      const triangle = new THREE.Triangle(a.clone(), b.clone(), c.clone());
      if (triangle.getArea() <= 1e-12) continue;
      triangles.push(triangle);
      bounds.expandByPoint(a).expandByPoint(b).expandByPoint(c);
    }
    if (triangles.length === 0) throw new Error("Throwing prop mesh has no non-degenerate triangles");
    surfaces.push(Object.freeze({ triangles: Object.freeze(triangles), bounds }));
  });
  if (surfaces.length === 0) throw new Error("Throwing prop has no rendered mesh surfaces");
  return Object.freeze(surfaces);
}

/** Exact nearest-triangle distance with an odd/even ray inside test for one
 * closed rendered mesh. The ray is deliberately oblique to avoid axis-aligned
 * edge/vertex degeneracy. */
function signedDistanceToSurface(point: THREE.Vector3, surface: PropSurface): number {
  const closest = new THREE.Vector3();
  const hit = new THREE.Vector3();
  let minimumSquared = Infinity;
  for (const triangle of surface.triangles) {
    triangle.closestPointToPoint(point, closest);
    minimumSquared = Math.min(minimumSquared, point.distanceToSquared(closest));
  }
  const distance = Math.sqrt(minimumSquared);
  if (distance <= 1e-8) return 0;

  const ray = new THREE.Ray(point, rayDirection);
  const intersections: number[] = [];
  for (const triangle of surface.triangles) {
    if (!ray.intersectTriangle(triangle.a, triangle.b, triangle.c, false, hit)) continue;
    const t = hit.clone().sub(point).dot(rayDirection);
    if (t > 1e-8 && !intersections.some(existing => Math.abs(existing - t) <= 1e-7))
      intersections.push(t);
  }
  return intersections.length % 2 === 1 ? -distance : distance;
}

/** Signed distance to the union of the actual rendered prop meshes.
 * Negative means the skinned point is inside a mesh; positive is outside. */
export function signedDistanceToPropSurfaces(
  point: THREE.Vector3,
  surfaces: PropSurfaceSet,
): number {
  let nearest = Infinity;
  for (const surface of surfaces) {
    // A point outside an expanded AABB cannot be inside this closed mesh.
    if (surface.bounds.containsPoint(point)) {
      nearest = Math.min(nearest, signedDistanceToSurface(point, surface));
      if (nearest < 0) return nearest;
    } else {
      const boxDistance = new THREE.Vector3(
        Math.max(surface.bounds.min.x - point.x, 0, point.x - surface.bounds.max.x),
        Math.max(surface.bounds.min.y - point.y, 0, point.y - surface.bounds.max.y),
        Math.max(surface.bounds.min.z - point.z, 0, point.z - surface.bounds.max.z),
      ).length();
      nearest = Math.min(nearest, boxDistance);
    }
  }
  return nearest;
}
