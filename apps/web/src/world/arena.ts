import * as THREE from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import type { Solid } from "../movement/CollideAndSlide";
import { LAB_ARENA } from "../movement/CombatSpacing";
import type { Spot } from "../movement/Route";
import { ARENA_STONES, SeededRandom, TERRACE_WAY, terraceHeight, flatLength, terrainHeight, valueNoise } from "./terrain";
import { terraceGeometry } from "./terrace";

export type ArenaQuality = "high" | "low";

export interface ArenaInstance {
  readonly root: THREE.Group;
  /** Ground IK batch: the height of the surface drawn under a point (the
   * stone plinth's top in the arena, the terrain outside it): what feet
   * stand on. */
  groundHeight(x: number, z: number): number;
  /** What stands on it and stops a body (the stones). `groundHeight` has
   * their tops; `bareHeight` is the ground without them. */
  readonly solids: readonly Solid[];
  bareHeight(x: number, z: number): number;
  /** What a body goes by, round and up what stands in its way (Route). */
  readonly way: readonly Spot[];
  /** The ruins' columns, out of a body's way but not of the camera's. */
  readonly columns: readonly Solid[];
  dispose(): void;
}
/** The stone plinth: its radius and the height of its top (m). */
export const ARENA_PLINTH = { radius: 14.5, top: 0.04, height: 0.16 };
/** The terrain mesh is drawn this far below the terrain height (m). */
const GROUND_SINK = 0.09;
export interface ArenaOptions {
  /** The arena's ground over the plinth's top (m); none: flat. */
  relief?: (x: number, z: number) => number;
  /** With its low stones (ARENA_STONES) and its terrace (ARENA_TERRACE). */
  stones?: boolean;
}
/** Ground IK batch: a test relief for the arena, gentle bumps on a slight
 * slope (up to about 12 deg), flat at the centre's height. */
export function testRelief(x: number, z: number): number {
  return 0.12 * Math.sin(0.8 * x) * Math.cos(0.6 * z) + 0.05 * Math.sin(1.9 * x + 1.3 * z) + 0.03 * x;
}

/** Bake small spatial groups, keeping shadow casters separate. Source
 * meshes here own their geometry, materials are shared with the arena. */
function batchScenery(root:THREE.Group, section:THREE.Group):void {
  section.updateMatrixWorld(true);
  const batches=new Map<string,THREE.Mesh[]>();
  section.traverse(node=>{
    if(!(node instanceof THREE.Mesh))return;
    const key=node.material.uuid+"/"+node.castShadow;
    const batch=batches.get(key)??[];
    batch.push(node);
    batches.set(key,batch);
  });
  for(const meshes of batches.values()){
    const first=meshes[0]!;
    const parts=meshes.map(m=>m.geometry.applyMatrix4(m.matrixWorld));
    const geometry=mergeGeometries(parts);
    if(!geometry)throw new Error("Incompatible arena geometry");
    for(const part of parts)part.dispose();
    geometry.computeBoundingSphere();
    const mesh=new THREE.Mesh(geometry,first.material);
    mesh.castShadow=first.castShadow;
    root.add(mesh);
  }
}

function addColumn(
  parent: THREE.Group,
  x: number,
  z: number,
  seed: number,
  stone: THREE.Material,
  accents: THREE.Material,
  broken = false,
): void {
  const root = new THREE.Group();
  root.position.set(x, terrainHeight(x, z, seed), z);
  root.rotation.y = (x * 0.13 + z * 0.3) % Math.PI;
  parent.add(root);
  const height = broken ? 2.3 : 4.3;
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.35, 1.25), accents);
  base.position.y = 0.18;
  base.castShadow = true;
  root.add(base);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.45, height, 8, 1), stone);
  shaft.position.y = 0.4 + height / 2;
  shaft.castShadow = true;
  root.add(shaft);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.28, 1.2), accents);
  cap.position.y = 0.4 + height + 0.14;
  cap.rotation.z = broken ? 0.2 : 0;
  cap.castShadow = true;
  root.add(cap);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.16, 8), accents);
  ring.position.y = 0.55;
  root.add(ring);
}

export function createArena(seed: number, quality: ArenaQuality, options: ArenaOptions = {}): ArenaInstance {
  const random = new SeededRandom(seed);
  const root = new THREE.Group();
  root.name = "ProceduralForestShrine";

  const groundGeometry = new THREE.PlaneGeometry(180, 180, quality === "high" ? 144 : 80, quality === "high" ? 144 : 80);
  groundGeometry.rotateX(-Math.PI / 2);
  const positions = groundGeometry.getAttribute("position") as THREE.BufferAttribute;
  const colors = new Float32Array(positions.count * 3);
  const base = new THREE.Color();
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const h = terrainHeight(x, z, seed);
    positions.setY(i, h - GROUND_SINK);
    const variation = valueNoise(x * 0.17, z * 0.17, seed + 417);
    const patch = Math.sin(x * 0.34 + z * 0.49) * 0.04;
    base.setRGB(0.19 + variation * 0.10 + patch, 0.29 + variation * 0.14 + patch, 0.21 + variation * 0.085);
    colors[i * 3] = base.r;
    colors[i * 3 + 1] = base.g;
    colors[i * 3 + 2] = base.b;
  }
  groundGeometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  groundGeometry.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.98, metalness: 0 }));
  ground.receiveShadow = true;
  root.add(ground);

  // Old stone rings define a safe center with generous camera sight lines.
  const sandstone = new THREE.MeshStandardMaterial({ color: 0x988970, roughness: 0.95 });
  const stoneLight = new THREE.MeshStandardMaterial({ color: 0xc0ae8c, roughness: 0.9 });
  const moss = new THREE.MeshStandardMaterial({ color: 0x576f4d, roughness: 1 });
  const relief = options.relief;
  // The arena's ground as drawn is what feet stand on: a disc fine enough
  // for its slopes, a rim down to the clearing, and its rings laid on it.
  const height = (x: number, z: number) => ARENA_PLINTH.top + (relief ? relief(x, z) : 0);
  const drape = (geometry: THREE.BufferGeometry, material: THREE.Material, lift: number) => {
    geometry.rotateX(-Math.PI / 2);
    const p = geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + height(p.getX(i), p.getZ(i)) + lift);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    root.add(mesh);
    return p;
  };
  const floor = new THREE.RingGeometry(0, ARENA_PLINTH.radius, relief ? 144 : 64, relief ? 72 : 1);
  const floorStone = sandstone.clone();
  const at = drape(floor, floorStone, 0);
  if (relief) {
    // Worn lighter on top, mossy where it dips and where it is steep: a
    // slope is seen before it is felt.
    const tint = new Float32Array(at.count * 3), normal = floor.getAttribute("normal");
    const top = new THREE.Color(0xc0ae8c), low = new THREE.Color(0x66734f), level = new THREE.Color(0x988970), c = new THREE.Color();
    for (let i = 0; i < at.count; i++) {
      const h = at.getY(i) - ARENA_PLINTH.top, steep = Math.min(1, (1 - normal.getY(i)) / 0.06);
      c.copy(level).lerp(h > 0 ? top : low, Math.min(1, Math.abs(h) / 0.7) * 0.8).lerp(low, steep * 0.8);
      c.toArray(tint, i * 3);
    }
    floor.setAttribute("color", new THREE.BufferAttribute(tint, 3));
    floorStone.color.set(0xffffff);
    floorStone.vertexColors = true;
  }
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_PLINTH.radius, ARENA_PLINTH.radius + 0.4, ARENA_PLINTH.height, 64, 1, true), sandstone);
  rim.position.y = ARENA_PLINTH.top - ARENA_PLINTH.height / 2;
  rim.receiveShadow = true;
  root.add(rim);
  drape(new THREE.TorusGeometry(ARENA_PLINTH.radius - 0.5, 0.11, 6, 96), stoneLight, 0.03);
  drape(new THREE.TorusGeometry(LAB_ARENA.radius, 0.055, 5, 128), moss, 0.015);

  const solids: Solid[] = (options.stones ? ARENA_STONES : []).map(s => ({ ...s, top: ARENA_PLINTH.top + s.top }));
  for (const s of solids) {
    const block = new THREE.Mesh(new THREE.CylinderGeometry(s.radius, s.radius, s.top + 0.3, 28), stoneLight);
    block.position.set(s.x, (s.top - 0.3) / 2, s.z);
    block.castShadow = block.receiveShadow = true;
    root.add(block);
  }

  if (options.stones) {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 });
    const terrace = new THREE.Mesh(terraceGeometry(random, ARENA_PLINTH.top), material);
    terrace.name = "Terrace";
    terrace.castShadow = terrace.receiveShadow = true;
    root.add(terrace);
  }

  const ruins = [
    [-13.8, -9.8, false], [13.5, -10, false],
    [-15.6, 4.8, true], [14.2, 7.0, true],
    [-8.3, -18, true], [8.7, -19, false],
  ] as const;
  for(const side of [-1,1]){
    const section=new THREE.Group();
    for(const [x,z,broken] of ruins)
      if(Math.sign(x)===side) addColumn(section,x,z,seed,sandstone,stoneLight,broken);
    batchScenery(root,section);
  }
  const columns: Solid[] = ruins.map(([x, z, broken]) =>
    ({ x, z, radius: 0.85, top: terrainHeight(x, z, seed) + (broken ? 2.3 : 4.3) + 0.7 }));

  const treeCount = quality === "high" ? 160 : 72;
  const trunkGeometry = new THREE.CylinderGeometry(0.17, 0.37, 1, 7);
  const foliageGeometry = new THREE.IcosahedronGeometry(1, quality === "high" ? 1 : 0);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x544435, roughness: 1 });
  const foliageMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96 });
  const trunk = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, treeCount);
  const crownLow = new THREE.InstancedMesh(foliageGeometry, foliageMaterial, treeCount);
  const crownHigh = new THREE.InstancedMesh(foliageGeometry, foliageMaterial, treeCount);
  const matrix = new THREE.Object3D();
  const canopyColor = new THREE.Color();
  for (let i = 0; i < treeCount; i++) {
    const angle = random.range(-Math.PI, Math.PI);
    const radius = Math.sqrt(random.range(0.085, 1)) * 78;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    // Keep the near-player and primary camera corridors free of foliage.
    const y = terrainHeight(x, z, seed);
    const height = random.range(4.6, 9);
    const spread = random.range(1.4, 2.7);
    matrix.position.set(x, y + height * 0.31, z);
    matrix.rotation.set(0, angle, 0);
    matrix.scale.set(0.8 + spread * 0.25, height * 0.62, 0.8 + spread * 0.25);
    matrix.updateMatrix();
    trunk.setMatrixAt(i, matrix.matrix);
    matrix.position.set(x, y + height * 0.72, z);
    matrix.scale.set(spread, height * 0.30, spread);
    matrix.updateMatrix();
    crownLow.setMatrixAt(i, matrix.matrix);
    matrix.position.set(x + 0.25, y + height * 0.91, z - 0.12);
    matrix.scale.set(spread * 0.76, height * 0.26, spread * 0.74);
    matrix.updateMatrix();
    crownHigh.setMatrixAt(i, matrix.matrix);
    canopyColor.setHSL(random.range(0.27, 0.36), random.range(0.25, 0.47), random.range(0.22, 0.38));
    crownLow.setColorAt(i, canopyColor);
    canopyColor.offsetHSL(0.005, 0, 0.075);
    crownHigh.setColorAt(i, canopyColor);
  }
  trunk.instanceMatrix.needsUpdate = true;
  crownLow.instanceMatrix.needsUpdate = true;
  crownHigh.instanceMatrix.needsUpdate = true;
  if (crownLow.instanceColor) crownLow.instanceColor.needsUpdate = true;
  if (crownHigh.instanceColor) crownHigh.instanceColor.needsUpdate = true;
  trunk.computeBoundingSphere();
  crownLow.computeBoundingSphere();
  crownHigh.computeBoundingSphere();
  root.add(trunk, crownLow, crownHigh);

  const rockCount = quality === "high" ? 105 : 48;
  const rock = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: 0x7b7d70, roughness: 1 }),
    rockCount,
  );
  for (let i = 0; i < rockCount; i++) {
    const a = random.range(0, Math.PI * 2);
    const r = Math.sqrt(random.range(0.05, 1)) * 75;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const scale = random.range(0.3, 1.6);
    matrix.position.set(x, terrainHeight(x, z, seed) + scale * 0.14, z);
    matrix.rotation.set(random.range(0, 0.2), a, random.range(-0.3, 0.3));
    matrix.scale.set(scale, scale * random.range(0.35, 0.75), scale * 0.8);
    matrix.updateMatrix();
    rock.setMatrixAt(i, matrix.matrix);
  }
  rock.instanceMatrix.needsUpdate = true;
  rock.computeBoundingSphere();
  root.add(rock);

  const grassCount = quality === "high" ? 240 : 86;
  const shrub = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.55, 1.5, 5),
    new THREE.MeshStandardMaterial({ color: 0x4d7651, roughness: 1, side: THREE.DoubleSide }),
    grassCount,
  );
  for (let i = 0; i < grassCount; i++) {
    const a = random.range(0, Math.PI * 2);
    const r = Math.sqrt(random.range(0.12, 1)) * 64;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const scale = random.range(0.4, 1.2);
    matrix.position.set(x, terrainHeight(x, z, seed) + 0.6 * scale, z);
    matrix.rotation.set(0, a, 0);
    matrix.scale.set(scale, scale, scale);
    matrix.updateMatrix();
    shrub.setMatrixAt(i, matrix.matrix);
  }
  shrub.instanceMatrix.needsUpdate = true;
  shrub.computeBoundingSphere();
  root.add(shrub);

  // Distant mountains are inexpensive silhouettes, softened by scene fog.
  const mountainMaterial = new THREE.MeshStandardMaterial({ color: 0x566f67, roughness: 1, flatShading: true });
  const ridges=Array.from({length:5},()=>new THREE.Group());
  for (let i = 0; i < 19; i++) {
    const angle = (i / 19) * Math.PI * 2;
    const radius = 89 + random.range(-5, 7);
    const mountain = new THREE.Mesh(new THREE.ConeGeometry(random.range(10, 22), random.range(24, 43), 5), mountainMaterial);
    mountain.position.set(Math.cos(angle) * radius, -2, Math.sin(angle) * radius);
    mountain.rotation.y = angle;
    ridges[Math.floor(i/4)]!.add(mountain);
  }
  for(const ridge of ridges)batchScenery(root,ridge);
  // The arena stays at the world origin for its lifetime. Explicitly
  // update the matrices before freezing this subtree (including instances).
  root.updateMatrixWorld(true);
  root.traverse(o=>{o.matrixAutoUpdate=false;o.matrixWorldAutoUpdate=false;});

  const bareHeight = (x: number, z: number) =>
    flatLength(x, z) <= ARENA_PLINTH.radius ? options.stones ? Math.max(height(x, z), ARENA_PLINTH.top + terraceHeight(x, z)) : height(x, z)
      : terrainHeight(x, z, seed) - GROUND_SINK;
  return {
    root,
    solids,
    way: options.stones ? TERRACE_WAY : [],
    columns,
    bareHeight,
    groundHeight(x: number, z: number): number {
      let y = bareHeight(x, z);
      for (const s of solids) if (s.top > y && (x - s.x) ** 2 + (z - s.z) ** 2 < s.radius ** 2) y = s.top;
      return y;
    },
    dispose() {
      const geometry = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        if(object instanceof THREE.InstancedMesh)object.dispose();
        geometry.add(object.geometry);
        const entries = Array.isArray(object.material) ? object.material : [object.material];
        entries.forEach((material) => materials.add(material));
      });
      geometry.forEach((item) => item.dispose());
      materials.forEach((item) => item.dispose());
      root.removeFromParent();
    },
  };
}
