import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {BOW_CANT_LIMIT_RADIANS,aimBow,studioBowCantStyle} from "../apps/web/src/studio/StudioLiveBow";
import type {BowReferenceV1} from "../apps/web/src/studio/StudioArchery";

/** Bow fitted to its draw hand during full-body clips: aim, cant and string. */
// Longest believable draw: 2 limb lengths = 1.28 m.
const bow=(restX:number)=>({stringRestMeters:.2,maximumDrawMeters:.3,arrowLengthMeters:.75,
  limbLengthMeters:.64,arrowRest:{lateralOffsetMeters:restX}}) as unknown as BowReferenceV1;
const deg=THREE.MathUtils.degToRad;
const forward=new THREE.Vector3(0,0,1);
const grip=(roll=0)=>new THREE.Matrix4().makeRotationZ(roll).setPosition(0,1.4,.5);
const nockWorld=(aim:ReturnType<typeof aimBow>)=>aim.nockLocal!.clone().applyMatrix4(aim.world);
const axis=(aim:ReturnType<typeof aimBow>,i:number)=>
  new THREE.Vector3().setFromMatrixColumn(aim.world,i).normalize();

describe("bow aimed by the clip's hands",()=>{
  it("puts the nock on the draw fingers and the arrow beside the grip",()=>{
    const draw=new THREE.Vector3(.03,1.45,-.05);
    const aim=aimBow(grip(),draw,bow(.02),null,forward);
    expect(aim.nockLocal).not.toBeNull();
    expect(nockWorld(aim).distanceTo(draw)).toBeLessThan(1e-6);
    expect(aim.nockLocal!.x).toBeCloseTo(.02,9);
    expect(aim.nockLocal!.y).toBeCloseTo(0,9);
    // Grip stays in the hand.
    expect(new THREE.Vector3().setFromMatrixPosition(aim.world).distanceTo(new THREE.Vector3(0,1.4,.5))).toBeLessThan(1e-9);
  });
  it("cants about the arrow line only: the aim doesn't change",()=>{
    const draw=new THREE.Vector3(.1,1.5,-.1);
    const upright=aimBow(grip(),draw,bow(0),0,forward);
    const canted=aimBow(grip(),draw,bow(0),deg(35),forward);
    expect(axis(canted,2).angleTo(axis(upright,2))).toBeLessThan(1e-9);
    expect(axis(canted,1).angleTo(axis(upright,1))).toBeCloseTo(deg(35),6);
    expect(nockWorld(canted).distanceTo(draw)).toBeLessThan(1e-6);
  });
  it("reads the wrist's roll as the cant it asks for",()=>{
    const draw=new THREE.Vector3(0,1.4,-.2);
    expect(Math.abs(aimBow(grip(deg(50)),draw,bow(0),null,forward).handCant)).toBeCloseTo(deg(50),6);
    expect(BOW_CANT_LIMIT_RADIANS.traditional).toBeCloseTo(deg(35),9);
    expect(BOW_CANT_LIMIT_RADIANS.target).toBeCloseTo(deg(10),9);
    expect(studioBowCantStyle("?bow-cant=target")).toBe("target");
    expect(studioBowCantStyle("")).toBe("traditional");
  });
  it("braces the string when the hands are apart, and lengthens the arrow for a long draw",()=>{
    const far=aimBow(grip(),new THREE.Vector3(0,1.4,-2),bow(0),null,forward);
    expect(far.nockLocal).toBeNull();
    expect(axis(far,2).angleTo(forward)).toBeLessThan(1e-9);
    const behind=aimBow(grip(),new THREE.Vector3(0,1.4,1),bow(0),null,forward);
    expect(behind.nockLocal,"fingers in front of the bow are not on the string").toBeNull();
    const face=aimBow(grip(),new THREE.Vector3(0,1.4,-.4),bow(0),null,forward);
    expect(face.nockLocal!.z).toBeCloseTo(-.9,9);
    expect(face.drawMeters).toBeCloseTo(.7,9);
    expect(face.arrowLengthMeters).toBeCloseTo(.95,9);
    const short=aimBow(grip(),new THREE.Vector3(0,1.4,.1),bow(0),null,forward);
    expect(short.arrowLengthMeters).toBeCloseTo(.75,9);
  });
});
