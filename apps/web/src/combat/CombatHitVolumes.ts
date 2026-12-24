import * as THREE from "three";
import { sampleTrajectory, type ProjectileTrajectory } from "@trilok/combat";
import type { CombatCatalog, EncounterActor } from "@trilok/combat";

export interface AimSnapshot {
  readonly regionId: string | null;
  readonly from: THREE.Vector3;
  readonly toward: THREE.Vector3;
  readonly maxRange: number;
}
export interface SpatialImpact {
  readonly actualRegionId: string | null;
  readonly contact: boolean;
  readonly impactPoint: THREE.Vector3;
  /** First swept contact (integer simulation tick); absent on a miss. */
  readonly contactTick?: number;
  readonly contactNormal?: THREE.Vector3;
  readonly velocity?: THREE.Vector3;
  /** Parent bone/rig socket for persistent effects; never sent into pure combat. */
  readonly attachment?: THREE.Object3D;
  /** A shield on its arm met the arrow before the body did. */
  readonly shieldStop?: boolean;
}

/** One hit sphere on a body bone (C6.6 skinned actors): center and radius
 * in the bone's own frame. A region may have several (the first is the one
 * aimed at). */
export interface HitVolumeSpec {
  readonly regionId: string;
  readonly parent: THREE.Object3D;
  readonly center: THREE.Vector3;
  readonly radius: number;
}

/**
 * Rig-following authored coarse hit volumes. The geometry is deliberately not
 * rendered; it is an inexpensive spatial query proxy, not the visual mesh.
 * The combat domain receives only stable region IDs.
 */
export class CombatHitVolumes {
  private readonly proxies: THREE.Mesh[] = [];
  private readonly byRegion = new Map<string, THREE.Mesh>();
  private readonly caster = new THREE.Raycaster();
  /** Nothing touches the body now (it is on the ground: combat/Knockdown). */
  untouchable = false;
  private readonly screenPoint = new THREE.Vector2();
  private readonly worldPoint = new THREE.Vector3();
  private readonly rayDirection = new THREE.Vector3();
  constructor(
    readonly rig: THREE.Object3D,
    readonly actor: EncounterActor,
    catalog: CombatCatalog,
  ) {
    const anatomy = actor.anatomyId ? catalog.anatomies?.[actor.anatomyId] : undefined;
    if (!anatomy) throw new Error("Hit volumes require an authored anatomy.");
    const torso = rig.getObjectByName("Torso") ?? rig;
    const anchors: Readonly<Record<string, [string, number, number, number, number]>> = {
      head: ["Torso", 0, 2.40, 0, .35],
      neck: ["Torso", 0, 2.04, .35, .17],
      torso: ["Torso", 0, 1.46, 0, .57],
      right_arm: ["LeftArm", -.03, -.40, 0, .25],
      left_arm: ["RightArm", .03, -.40, 0, .25],
      right_leg: ["LeftLeg", 0, -.33, 0, .24],
      left_leg: ["RightLeg", 0, -.33, 0, .24],
      body: ["Torso", 0, 1.40, 0, .70],
      horn: ["Torso", 0, 2.72, .10, .24],
      tail: ["Torso", 0, .85, -.65, .26],
    };
    for (const regionId of Object.keys(anatomy.regions)) {
      const spec = anchors[regionId] ?? ["Torso", 0, 1.5, 0, .32];
      const [anchorName,x,y,z,radius] = spec;
      const anchor = rig.getObjectByName(anchorName) ?? torso;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 10, 8),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      mesh.position.set(x,y,z);
      mesh.name = "HitVolume_" + regionId;
      mesh.userData.regionId = regionId;
      mesh.layers.set(13);
      // Keep visible to Raycaster even when parent animations advance,
      // but material visible:false prevents GPU draws.
      anchor.add(mesh);
      this.proxies.push(mesh);
      this.byRegion.set(regionId, mesh);
    }
    this.caster.layers.set(13);
  }

  /**
   * Moves the volumes onto another body (the C6.6 skinned character, whose
   * bones carry them from then on). Region ids stay the anatomy's; regions
   * the layout doesn't cover keep their current volume.
   */
  rebind(layout: readonly HitVolumeSpec[]): void {
    const covered = new Set(layout.map(spec => spec.regionId));
    for (const spec of layout) {
      if (!this.byRegion.has(spec.regionId)) throw new Error("Unknown hit region: " + spec.regionId);
      if (!(spec.radius > 0) || ![spec.center.x, spec.center.y, spec.center.z].every(Number.isFinite))
        throw new Error("Invalid hit volume: " + spec.regionId);
    }
    for (let i = this.proxies.length - 1; i >= 0; i--) {
      const proxy = this.proxies[i]!;
      if (!covered.has(proxy.userData.regionId as string)) continue;
      proxy.removeFromParent();
      proxy.geometry.dispose();
      (proxy.material as THREE.Material).dispose();
      this.proxies.splice(i, 1);
    }
    for (const id of covered) this.byRegion.delete(id);
    for (const spec of layout) {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(spec.radius, 10, 8),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      mesh.position.copy(spec.center);
      mesh.name = "HitVolume_" + spec.regionId;
      mesh.userData.regionId = spec.regionId;
      mesh.layers.set(13);
      spec.parent.add(mesh);
      this.proxies.push(mesh);
      if (!this.byRegion.has(spec.regionId)) this.byRegion.set(spec.regionId, mesh);
    }
  }

  /** Use the struck region's nearest sphere only to orient and attach a
   * decal. The sweep remains the sole source of the impact position. */
  surfaceAt(region:string,point:THREE.Vector3){
    let distance=Infinity,hit:THREE.Mesh|undefined;
    const center=new THREE.Vector3(),scale=new THREE.Vector3();
    for(const mesh of this.proxies){
      if(mesh.userData.regionId!==region)continue;
      mesh.getWorldPosition(center);mesh.getWorldScale(scale);
      const gap=Math.abs(center.distanceTo(point)-(mesh.geometry as THREE.SphereGeometry).parameters.radius*scale.x);
      if(gap<distance){hit=mesh;distance=gap;}
    }
    if(!hit?.parent||distance>.065)return;
    const normal=point.clone().sub(hit.getWorldPosition(center)).normalize();
    if(normal.lengthSq()>.5)return {point,normal,anchor:hit.parent};
  }

  /** The volumes now (review metrics): region, world center and radius. */
  describe(): { regionId: string; center: [number, number, number]; radius: number }[] {
    this.rig.updateWorldMatrix(true, true);
    const scale = new THREE.Vector3();
    return this.proxies.map(mesh => {
      const c = mesh.getWorldPosition(new THREE.Vector3());
      mesh.getWorldScale(scale);
      const radius = (mesh.geometry as THREE.SphereGeometry).parameters.radius * scale.x;
      return { regionId: mesh.userData.regionId as string,
        center: [c.x, c.y, c.z] as [number, number, number], radius };
    });
  }

  get visibleRegionIds(): readonly string[] {
    return [...this.byRegion.keys()].filter(id =>
      this.actor.regionExposure?.[id] !== "hidden");
  }

  // Touch aim starts midway down the body, independent of sphere ordering.
  // Keep worldCenter's first-sphere contract for authored moves and the AI.
  private readonly aimSample=new THREE.Vector3();
  aimCenter(regionId:string,target:THREE.Vector3):THREE.Vector3 {
    if(this.actor.regionExposure?.[regionId]==="hidden")throw new Error("Hidden aim region: "+regionId);
    target.setScalar(0);
    let count=0;
    for(const mesh of this.proxies){
      if(mesh.userData.regionId!==regionId)continue;
      target.add(mesh.getWorldPosition(this.aimSample));
      count++;
    }
    if(!count)throw new Error("Unknown aim region: "+regionId);
    return target.divideScalar(count);
  }

  /** Nudge a deliberate drag toward a nearby limb. This adjusts only the
   * displayed cursor. Camera ray and swept contact still decide what is hit. */
  assistLimb(camera:THREE.PerspectiveCamera,point:THREE.Vector2,scale:number,legs:boolean):void {
    const suffix=legs?"_leg":"_arm";
    const radius=Math.min(.32*scale,.105);
    let nearest=radius,x=point.x,y=point.y;
    for(const mesh of this.proxies){
      const id=mesh.userData.regionId as string;
      if(!id.endsWith(suffix)||this.actor.regionExposure?.[id]==="hidden")continue;
      const screen=mesh.getWorldPosition(this.aimSample).project(camera);
      if(screen.z< -1||screen.z>1||Math.abs(screen.x)>1||Math.abs(screen.y)>1)continue;
      const distance=Math.hypot((point.x-screen.x)*camera.aspect,point.y-screen.y);
      if(distance<nearest){nearest=distance;x=screen.x;y=screen.y}
    }
    const weight=.68*(1-THREE.MathUtils.smoothstep(nearest,radius*.54,radius));
    point.x+=(x-point.x)*weight;
    point.y+=(y-point.y)*weight;
  }

  worldCenter(regionId: string, target = new THREE.Vector3()): THREE.Vector3 {
    const mesh = this.byRegion.get(regionId);
    if (!mesh || this.actor.regionExposure?.[regionId] === "hidden") {
      throw new Error("Unknown or hidden region: " + regionId);
    }
    this.rig.updateWorldMatrix(true, true);
    return mesh.getWorldPosition(target);
  }

  /** Exact rig collider raycast for mouse/touch selecting a body region. */
  pickCamera(camera: THREE.Camera, nx: number, ny: number): string | null {
    if (!Number.isFinite(nx) || !Number.isFinite(ny) || Math.abs(nx) > 1 || Math.abs(ny) > 1) {
      return null;
    }
    this.rig.updateWorldMatrix(true,true);
    this.caster.setFromCamera(this.screenPoint.set(nx,ny), camera);
    this.caster.near=.001;this.caster.far=Infinity;
    const hit = this.firstVisibleHit();
    return hit ? (hit.object.userData.regionId as string) : null;
  }

  snapshot(from: THREE.Vector3, regionId: string, maxRange: number): AimSnapshot {
    if (!Number.isFinite(maxRange) || maxRange <= 0) throw new Error("Invalid attack range.");
    const point = this.worldCenter(regionId, this.worldPoint);
    return {
      regionId,
      from: from.clone(),
      toward: point.clone(),
      maxRange,
    };
  }

  /**
   * Manual screen-space aim. No auto-snap: the cursor ray either intersects a
   * visible region or aims into empty space. Weapon-origin impact is resolved
   * later, so an intended headshot is not automatically a successful headshot.
   */
  snapshotCameraAim(camera: THREE.Camera, nx: number, ny: number,
    weaponOrigin: THREE.Vector3, maxRange: number): AimSnapshot {
    if (![nx,ny,maxRange].every(Number.isFinite) ||
        nx < -1 || nx > 1 || ny < -1 || ny > 1 || maxRange <= 0) {
      throw new Error("Invalid screen aim or range.");
    }
    this.rig.updateWorldMatrix(true,true);
    this.caster.setFromCamera(this.screenPoint.set(nx,ny),camera);
    this.caster.near=.001;this.caster.far=Infinity;
    const hit=this.firstVisibleHit();
    const toward=new THREE.Vector3();
    if (hit) {
      // The camera ray hits the *front surface*, whereas the arrow launches
      // from a different point (the bow). Target a shallow point INSIDE the
      // actually selected region to make that converging ballistic path robust.
      // No selected collider => no assistance and no fabricated hit.
      const sphere=hit.object as THREE.Mesh;
      const center=sphere.getWorldPosition(new THREE.Vector3());
      const radius=sphere.geometry instanceof THREE.SphereGeometry
        ? sphere.geometry.parameters.radius *
          sphere.getWorldScale(new THREE.Vector3()).x : .18;
      const inset=Math.min(.14,Math.max(.035,radius*.60));
      // Inwards along the line of sight: it stays under the marker.
      const along=this.caster.ray.direction;
      toward.copy(hit.point).addScaledVector(along,
        Math.min(inset,Math.max(0,center.clone().sub(hit.point).dot(along))));
    } else {
      const center=this.rig.getWorldPosition(new THREE.Vector3())
        .add(new THREE.Vector3(0,1.6,0));
      const normal=camera.getWorldDirection(new THREE.Vector3());
      const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,center);
      if (!this.caster.ray.intersectPlane(plane,toward)) {
        toward.copy(this.caster.ray.origin)
          .addScaledVector(this.caster.ray.direction,
            Math.max(4,this.caster.ray.origin.distanceTo(center)));
      }
    }
    return {
      regionId: hit ? (hit.object.userData.regionId as string) : null,
      from: weaponOrigin.clone(),
      toward,
      maxRange,
    };
  }

  /**
   * Swept first-contact query. All impact consumers share this one timestamp,
   * region and point. Raycasting uses the same deterministic trajectory model
   * as the visual projectile; frame skipping cannot pass through a limb.
   */
  firstTrajectoryContact(
    trajectory:ProjectileTrajectory,startTick:number,endTick:number,
  ):SpatialImpact | null {
    if(!Number.isFinite(startTick)||!Number.isFinite(endTick)||
       endTick<startTick)throw new Error("Invalid projectile contact interval.");
    this.rig.updateWorldMatrix(true,true);
    const start=sampleTrajectory(trajectory,startTick).position;
    const previous=new THREE.Vector3(start.x,start.y,start.z);
    const current=new THREE.Vector3();
    const iterations=Math.max(1,Math.ceil((endTick-startTick)/12));
    for(let i=1;i<=iterations;i++){
      const t0=startTick+(endTick-startTick)*(i-1)/iterations;
      const t1=startTick+(endTick-startTick)*i/iterations;
      const p=sampleTrajectory(trajectory,t1).position;
      current.set(p.x,p.y,p.z);
      this.rayDirection.copy(current).sub(previous);
      const segmentLength=this.rayDirection.length();
      if(segmentLength>1e-6){
        this.caster.set(previous,this.rayDirection.multiplyScalar(1/segmentLength));
        this.caster.near=.00001;
        this.caster.far=segmentLength;
        const hit=this.firstVisibleHit();
        if(hit){
          const fraction=Math.max(0,Math.min(1,hit.distance/segmentLength));
          const contactTick=Math.ceil(t0+(t1-t0)*fraction);
          const at=sampleTrajectory(trajectory,contactTick);
          const center=hit.object.getWorldPosition(new THREE.Vector3());
          const normal=hit.point.clone().sub(center).normalize();
          return {
            actualRegionId:hit.object.userData.regionId as string,
            contact:true,impactPoint:hit.point.clone(),
            contactTick,contactNormal:normal,
            velocity:new THREE.Vector3(at.velocity.x,at.velocity.y,at.velocity.z),
            attachment:hit.object.parent ?? this.rig,
          };
        }
      }
      previous.copy(current);
    }
    return null;
  }

  /** Backwards-compatible spatial query for callers needing an explicit miss. */
  impactTrajectory(
    trajectory:ProjectileTrajectory,startTick:number,endTick:number,
  ):SpatialImpact {
    const hit=this.firstTrajectoryContact(trajectory,startTick,endTick);
    if(hit)return hit;
    const p=sampleTrajectory(trajectory,endTick).position;
    return {actualRegionId:null,contact:false,
      impactPoint:new THREE.Vector3(p.x,p.y,p.z)};
  }

  /**
   * Explicit spatial contact/miss for melee, regardless of approach timing.
   * Even a swing fired before the actor reaches the target returns a real miss
   * snapshot, never an omitted actualRegionId that would abort the render loop.
   * The chosen region is an aim point, not a guaranteed hit.
   */
  meleeImpact(
    weaponOrigin: THREE.Vector3, regionId: string,
    reachMeters: number, separationMeters: number,
  ): SpatialImpact {
    if (![reachMeters, separationMeters].every(Number.isFinite) ||
        reachMeters <= 0 || separationMeters < 0) {
      throw new Error("Invalid melee range.");
    }
    const toward = this.worldCenter(regionId, new THREE.Vector3());
    if (separationMeters > reachMeters + .0001) {
      return { actualRegionId: null, contact: false, impactPoint: toward };
    }
    return this.impact({
      regionId, from: weaponOrigin.clone(), toward,
      maxRange: weaponOrigin.distanceTo(toward) + .65,
    });
  }

  /** Contact is resolved at impact, NOT inferred from the intended region. */
  impact(aim: AimSnapshot): SpatialImpact {
    this.rig.updateWorldMatrix(true,true);
    const distance = aim.from.distanceTo(aim.toward);
    if (distance < .001 || distance > aim.maxRange) {
      return { actualRegionId: null, contact: false, impactPoint: aim.toward.clone() };
    }
    this.rayDirection.copy(aim.toward).sub(aim.from).normalize();
    this.caster.set(aim.from,this.rayDirection);
    this.caster.near = .001;
    this.caster.far = Math.min(aim.maxRange, distance + .65);
    const hit = this.firstVisibleHit();
    return {
      actualRegionId: hit?.object.userData.regionId as string | undefined ?? null,
      contact: !!hit,
      impactPoint: hit ? hit.point.clone() : aim.toward.clone(),
    };
  }

  private firstVisibleHit(): THREE.Intersection | null {
    if (this.untouchable) return null;
    const candidates = this.caster.intersectObjects(this.proxies, false);
    return candidates.find(hit =>
      this.actor.regionExposure?.[hit.object.userData.regionId as string] !== "hidden") ?? null;
  }

  dispose(): void {
    for (const proxy of this.proxies) {
      proxy.removeFromParent();
      proxy.geometry.dispose();
      (proxy.material as THREE.Material).dispose();
    }
    this.byRegion.clear();
    this.proxies.length = 0;
  }
}

export function normalizedPointer(
  element: Pick<HTMLElement, "getBoundingClientRect">, x: number, y: number,
): { x: number; y: number } | null {
  const rect = element.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  return {
    x: (x - rect.left) * 2 / rect.width - 1,
    y: 1 - (y - rect.top) * 2 / rect.height,
  };
}
