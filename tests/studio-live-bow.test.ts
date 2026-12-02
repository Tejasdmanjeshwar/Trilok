import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {BOW_CANT_LIMIT_RADIANS,aimBow,cantAxis,nockOnString,studioBowCantStyle,twistAngle} from "../apps/web/src/studio/StudioLiveBow";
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
describe("tilt in Kevin's archer clips",()=>{
  // Early in the draw: grip ahead, fingers behind and a little off the bow's
  // own +Z; the bow forearm points 30° away from the arrow.
  const start=new THREE.Matrix4().makeRotationY(deg(8)).setPosition(0,1.4,.5);
  const fingers=new THREE.Vector3(.06,1.44,-.05);
  const rest=bow(.02);
  const rotated=(q:THREE.Quaternion)=>{
    const p=new THREE.Vector3(),r=new THREE.Quaternion(),s=new THREE.Vector3();
    start.decompose(p,r,s);
    return new THREE.Matrix4().compose(p,q.clone().multiply(r),s);
  };
  it("rolls about the grip-to-fingers line, so the fingers stay on the string at every tilt",()=>{
    const before=nockOnString(start,fingers,rest);
    expect(before).not.toBeNull();
    const axis=cantAxis(start,fingers,rest.stringRestMeters);
    for(const tilt of [10,20,35,50]){
      const after=nockOnString(rotated(new THREE.Quaternion().setFromAxisAngle(axis,deg(tilt))),fingers,rest);
      expect(after,`fingers off the string at ${tilt}°`).not.toBeNull();
      expect(after!.distanceTo(before!)).toBeLessThan(1e-9);
    }
  });
  it("a forearm roll alone swings the arrow off the fingers (the bug this replaced)",()=>{
    const forearm=new THREE.Vector3(0,0,1).applyAxisAngle(new THREE.Vector3(0,1,0),deg(30));
    const swung=new THREE.Quaternion().setFromAxisAngle(forearm,deg(35));
    // Pivot at the wrist, 8 cm behind the grip along the forearm.
    const wrist=new THREE.Vector3(0,1.4,.5).addScaledVector(forearm,-.08);
    const grip=new THREE.Vector3(0,1.4,.5).sub(wrist).applyQuaternion(swung).add(wrist);
    const p=new THREE.Vector3(),r=new THREE.Quaternion(),s=new THREE.Vector3();
    start.decompose(p,r,s);
    const world=new THREE.Matrix4().compose(grip,swung.clone().multiply(r),s);
    const local=fingers.clone().applyMatrix4(world.clone().invert());
    expect(Math.hypot(local.x-.02,local.y)).toBeGreaterThan(Math.hypot(
      nockOnString(start,fingers,rest)!.x-.02,nockOnString(start,fingers,rest)!.y)+.03);
    expect(nockOnString(world,fingers,rest),"the old tilt drops the string").toBeNull();
  });
  it("uses the bow's own arrow axis when the fingers aren't behind it",()=>{
    const z=new THREE.Vector3().setFromMatrixColumn(start,2).normalize();
    expect(cantAxis(start,null,.2).angleTo(z)).toBeLessThan(1e-9);
    expect(cantAxis(start,new THREE.Vector3(0,1.4,.8),.2).angleTo(z)).toBeLessThan(1e-9);
  });
  it("splits a roll into the forearm's share (twist about its axis)",()=>{
    const axis=new THREE.Vector3(0,0,1);
    const q=new THREE.Quaternion().setFromAxisAngle(axis,deg(35));
    expect(twistAngle(q,axis)).toBeCloseTo(deg(35),9);
    const tilted=new THREE.Vector3(0,0,1).applyAxisAngle(new THREE.Vector3(0,1,0),deg(30));
    expect(twistAngle(q,tilted)).toBeLessThan(deg(35));
    expect(twistAngle(q,tilted)).toBeGreaterThan(deg(28));
  });
});
