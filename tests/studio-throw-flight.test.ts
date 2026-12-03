import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {THROW_FLIGHT,THROW_GRAVITY,freeThrowLaunch,minimumThrowSpeed,solveThrowLaunch,
  solveThrowLaunchForPoint,throwAngleAtSpeed,throwFlightAt,throwSpeedAtAngle,
  throwSpinRadians,type Vec3}
  from "../apps/web/src/studio/StudioThrowFlight";
import {PROP_MESH_TO_HAND_PROP} from "../apps/web/src/studio/StudioPropMeshes";
import {reflectX} from "../apps/web/src/studio/StudioThrowHoldPreview";
import {catalogEntry} from "../apps/web/src/studio/StudioAnimationCatalog";

const close=(a:Vec3,b:Vec3)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

describe("Thrown-weapon flight to a target",()=>{
  const start:Vec3=[.3,1.9,.2];
  const deg=(r:number)=>r*180/Math.PI;
  it("lands exactly on the target at the flight time, on either arc",()=>{
    for(const weapon of [THROW_FLIGHT.javelin,THROW_FLIGHT.axe])
      for(const distance of [3,8,15,25])for(const arc of ["low","high"] as const){
        const target:Vec3=[.3,0,distance];
        const launch=solveThrowLaunch(start,target,weapon,arc)!;
        expect(launch,distance+" "+arc).toBeDefined();
        expect(close(throwFlightAt(launch,launch.flightSeconds).position,target)).toBeLessThan(1e-9);
        // Clamped after landing: the weapon stays where it landed.
        expect(close(throwFlightAt(launch,launch.flightSeconds+5).position,target)).toBeLessThan(1e-9);
        expect(close(throwFlightAt(launch,0).position,start)).toBe(0);
        expect(launch.speed).toBeGreaterThanOrEqual(weapon.minSpeed-1e-9);
        expect(launch.speed).toBeLessThanOrEqual(weapon.maxSpeed+1e-9);
      }
  });
  it("uses the preferred angle when its speed is in the band",()=>{
    const javelin=solveThrowLaunch(start,[.3,0,40],THROW_FLIGHT.javelin)!;
    expect(deg(javelin.angle)).toBeCloseTo(THROW_FLIGHT.javelin.preferredAngleDegrees,9);
    expect(javelin.speed).toBeGreaterThan(THROW_FLIGHT.javelin.minSpeed);
    expect(javelin.speed).toBeLessThan(THROW_FLIGHT.javelin.maxSpeed);
    const axe=solveThrowLaunch(start,[.3,0,15],THROW_FLIGHT.axe)!;
    expect(deg(axe.angle)).toBeCloseTo(THROW_FLIGHT.axe.preferredAngleDegrees,9);
  });
  it("throws close targets flatter at the minimum speed",()=>{
    const near=solveThrowLaunch(start,[.3,0,8],THROW_FLIGHT.javelin)!;
    expect(near.speed).toBeCloseTo(THROW_FLIGHT.javelin.minSpeed,9);
    expect(deg(near.angle)).toBeLessThan(THROW_FLIGHT.javelin.preferredAngleDegrees);
  });
  it("raises the angle for far targets at the maximum speed, then runs out of range",()=>{
    const far=solveThrowLaunch(start,[.3,0,90],THROW_FLIGHT.javelin)!;
    expect(far.speed).toBeCloseTo(THROW_FLIGHT.javelin.maxSpeed,9);
    expect(deg(far.angle)).toBeGreaterThan(THROW_FLIGHT.javelin.preferredAngleDegrees);
    expect(deg(far.angle)).toBeLessThan(45);
    expect(solveThrowLaunch(start,[.3,0,40],THROW_FLIGHT.axe)).toBeUndefined();
    // Reach on flat ground at the maximum speed is about v^2/g.
    expect(minimumThrowSpeed(THROW_FLIGHT.axe.maxSpeed**2/THROW_GRAVITY,0))
      .toBeCloseTo(THROW_FLIGHT.axe.maxSpeed,6);
  });
  it("gives two angles for one target at one speed",()=>{
    const low=throwAngleAtSpeed(20,-1.9,18,"low")!,high=throwAngleAtSpeed(20,-1.9,18,"high")!;
    expect(high).toBeGreaterThan(low);
    for(const angle of [low,high])
      expect(throwSpeedAtAngle(20,-1.9,angle)).toBeCloseTo(18,9);
  });
  it("throws free at the preferred angle and mid-band speed down to the ground",()=>{
    const free=freeThrowLaunch(start,[0,1],THROW_FLIGHT.axe,0);
    expect(deg(free.angle)).toBeCloseTo(THROW_FLIGHT.axe.preferredAngleDegrees,9);
    expect(free.speed).toBeCloseTo((THROW_FLIGHT.axe.minSpeed+THROW_FLIGHT.axe.maxSpeed)/2,9);
    const end=throwFlightAt(free,free.flightSeconds).position;
    expect(end[1]).toBeCloseTo(0,9);
    expect(end[0]).toBeCloseTo(.3,9);
    expect(end[2]).toBeGreaterThan(10);
  });
  it("re-aims so the tip or edge, not the grip, reaches the target or the ground",()=>{
    const target:Vec3=[.3,0,25];
    const offset:Vec3=[0,-.2,.6];
    const launch=solveThrowLaunchForPoint(start,target,THROW_FLIGHT.javelin,()=>offset)!;
    const end=throwFlightAt(launch,launch.flightSeconds).position;
    expect(close([end[0]+offset[0],end[1]+offset[1],end[2]+offset[2]],target)).toBeLessThan(1e-9);
    const free=solveThrowLaunchForPoint(start,undefined,THROW_FLIGHT.javelin,()=>offset,
      {forward:[0,1],groundY:0})!;
    expect(throwFlightAt(free,free.flightSeconds).position[1]+offset[1]).toBeCloseTo(0,9);
  });
  it("spins whole turns near the nominal rate plus the turn that leads with the edge",()=>{
    const total=throwSpinRadians(1,.6,2.5);
    const turns=(total-1)/(2*Math.PI);
    expect(turns-Math.round(turns)).toBeCloseTo(0,10);
    expect(Math.abs(total/(2*Math.PI)-1.5)).toBeLessThanOrEqual(.5+1/(2*Math.PI));
    expect(throwSpinRadians(-1,.6,0)).toBeCloseTo(2*Math.PI-1,10);
  });
});

describe("Throwing prop hold from Kevin's authored scene",()=>{
  it("matches Human_ThrowingAxe_R under HandProp.R (rest diag(1,-1,-1), Euler XYZ 180/90/0)",()=>{
    const restOfHandProp=new THREE.Matrix4().makeScale(1,-1,-1);
    // Blender XYZ Euler = Rz * Ry * Rx.
    const object=new THREE.Matrix4().makeRotationY(Math.PI/2)
      .multiply(new THREE.Matrix4().makeRotationX(Math.PI));
    const expected=new THREE.Quaternion().setFromRotationMatrix(restOfHandProp.multiply(object));
    const actual=new THREE.Quaternion(...PROP_MESH_TO_HAND_PROP["throwing-axe"]);
    expect(1-Math.abs(expected.dot(actual))).toBeLessThan(1e-12);
  });
  it("puts the javelin tip along -Y, the direction it flies",()=>{
    const tip=new THREE.Vector3(0,1,0)
      .applyQuaternion(new THREE.Quaternion(...PROP_MESH_TO_HAND_PROP.javelin));
    expect(tip.distanceTo(new THREE.Vector3(0,-1,0))).toBeLessThan(1e-12);
  });
  it("holds the left hand as the sagittal reflection of the right",()=>{
    const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(.3,-1.1,.7));
    const s=new THREE.Matrix4().makeScale(-1,1,1);
    const expected=s.clone().multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(s);
    const actual=new THREE.Matrix4().makeRotationFromQuaternion(reflectX(q));
    expect(actual.elements.every((v,i)=>Math.abs(v-expected.elements[i]!)<1e-12)).toBe(true);
    // Kevin's Human_ThrowingAxe_L is Euler (180,-90,0): the reflected _R.
    const right=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4()
      .makeRotationY(Math.PI/2).multiply(new THREE.Matrix4().makeRotationX(Math.PI)));
    const left=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4()
      .makeRotationY(-Math.PI/2).multiply(new THREE.Matrix4().makeRotationX(Math.PI)));
    expect(1-Math.abs(reflectX(right).dot(left))).toBeLessThan(1e-12);
  });
});

describe("Left-hand throws",()=>{
  it("are catalogued as the mirrored throw clips",()=>{
    expect(catalogEntry("throwing-spear-release-mirrored")?.label).toBe("Spear · throw · left hand");
    expect(catalogEntry("throwing-weapon-release-mirrored")?.label).toBe("Axe · throw · left hand");
    expect(catalogEntry("throw.axe.release.left")?.assetId).toBe("throwing-weapon-release-mirrored");
  });
});
