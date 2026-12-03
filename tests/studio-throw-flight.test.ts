import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {THROW_FLIGHT,THROW_GRAVITY,minimumThrowSpeed,solveThrowLaunch,
  solveThrowLaunchForPoint,throwFlightAt,throwSpinRadians,type Vec3}
  from "../apps/web/src/studio/StudioThrowFlight";
import {PROP_MESH_TO_HAND_PROP} from "../apps/web/src/studio/StudioPropMeshes";
import {reflectX} from "../apps/web/src/studio/StudioThrowHoldPreview";
import {catalogEntry} from "../apps/web/src/studio/StudioAnimationCatalog";

const close=(a:Vec3,b:Vec3)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

describe("Thrown-weapon flight to a target",()=>{
  const start:Vec3=[.3,1.9,.2];
  it("lands exactly on the target at the flight time",()=>{
    for(const weapon of [THROW_FLIGHT.javelin,THROW_FLIGHT.axe])
      for(const distance of [3,8,15]){
        const target:Vec3=[.3,0,distance];
        const launch=solveThrowLaunch(start,target,weapon)!;
        expect(launch,String(distance)).toBeDefined();
        expect(close(throwFlightAt(launch,launch.flightSeconds).position,target)).toBeLessThan(1e-9);
        // Clamped after landing: the weapon stays where it landed.
        expect(close(throwFlightAt(launch,launch.flightSeconds+5).position,target)).toBeLessThan(1e-9);
        expect(close(throwFlightAt(launch,0).position,start)).toBe(0);
      }
  });
  it("uses the nominal speed when it reaches, more when needed, none past the maximum",()=>{
    const near=solveThrowLaunch(start,[.3,0,8],THROW_FLIGHT.axe)!;
    expect(near.speed).toBeCloseTo(THROW_FLIGHT.axe.nominalSpeed,10);
    const far=solveThrowLaunch(start,[.3,0,18],THROW_FLIGHT.axe)!;
    expect(far.speed).toBeGreaterThan(THROW_FLIGHT.axe.nominalSpeed);
    expect(far.speed).toBeLessThanOrEqual(THROW_FLIGHT.axe.maxSpeed);
    expect(solveThrowLaunch(start,[.3,0,60],THROW_FLIGHT.axe)).toBeUndefined();
    // Range limit: the maximum speed's reach on flat ground (~v^2/g).
    expect(minimumThrowSpeed(THROW_FLIGHT.axe.maxSpeed**2/THROW_GRAVITY,0))
      .toBeCloseTo(THROW_FLIGHT.axe.maxSpeed,6);
  });
  it("takes the low arc",()=>{
    const launch=solveThrowLaunch(start,[.3,0,10],THROW_FLIGHT.javelin)!;
    expect(Math.atan2(launch.velocity[1],Math.hypot(launch.velocity[0],launch.velocity[2])))
      .toBeLessThan(Math.PI/4);
  });
  it("re-aims so the tip or edge, not the grip, reaches the target",()=>{
    const target:Vec3=[.3,0,8];
    const offset:Vec3=[0,-.2,.6];
    const launch=solveThrowLaunchForPoint(start,target,THROW_FLIGHT.javelin,()=>offset)!;
    const end=throwFlightAt(launch,launch.flightSeconds).position;
    expect(close([end[0]+offset[0],end[1]+offset[1],end[2]+offset[2]],target)).toBeLessThan(1e-9);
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
