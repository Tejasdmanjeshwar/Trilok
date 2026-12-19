import {describe,expect,it} from "vitest";
import {FootSlideProbe,VISIBLE_SLIDE_SPEED,defenceLatencies,segmentSphereGap} from "../apps/web/src/actors/LabFeelProbe";

/** C6.6 rework R0: the feel measurements themselves. */
describe("C6.6 R0 foot slide probe",()=>{
  it("measures a planted foot that slides, and ignores a stepping foot",()=>{
    const probe=new FootSlideProbe();
    const dt=1/60;
    let rightX=0;
    for(let i=0;i<180;i++){
      const t=i*dt;
      // Left: on the ground, sliding forward 0.4 m/s. Right: stepping (up
      // and down, moving forward only while lifted, still when down).
      const lift=Math.max(0,Math.sin(t*Math.PI*2))*.12;
      if(lift>0)rightX+=1.6*dt;
      probe.sample({left:{x:.4*t,y:.05,z:0},right:{x:rightX,y:.05+lift,z:.2}},"locomotion",dt);
    }
    const r=probe.report().locomotion!;
    expect(r.plantedSeconds).toBeGreaterThan(2.9);
    // The left foot slides; the right foot, when down, is still.
    expect(r.slideMeters).toBeGreaterThan(.4*3*.95);
    expect(r.slideMeters).toBeLessThan(.4*3*1.15);
  });
  it("F batch: with the floor given, a low swing is not a plant; a sole on the floor that slides is",()=>{
    const probe=new FootSlideProbe();
    const dt=1/60;
    let swingX=0;
    for(let i=0;i<180;i++){
      const t=i*dt,phase=(t*1.5)%1;
      // A guarded walk's foot: down and still for 60% of the cycle, then a
      // low 3 cm swing forward at 2 m/s (the relative rule saw a plant).
      const down=phase<.6,lift=down?0:Math.sin((phase-.6)/.4*Math.PI)*.03;
      swingX+=lift/.03*3*dt;   // a bell-shaped swing speed, 3 m/s at its top
      // The other foot: on the floor, sliding 0.3 m/s.
      probe.sample({"left:heel":{x:swingX,y:lift,z:0},"right:heel":{x:.3*t,y:.004,z:.2}},"locomotion",dt,0);
    }
    const r=probe.report().locomotion!;
    // Only the sliding foot's 3 s and the walking foot's 60% are planted.
    expect(r.plantedSeconds).toBeGreaterThan(3+3*.55);
    expect(r.plantedSeconds).toBeLessThan(3+3*.65);
    // Its slide is the sliding foot's alone: 0.9 m.
    expect(r.slideMeters).toBeGreaterThan(.9*.95);
    expect(r.slideMeters).toBeLessThan(.9*1.05);
  });
  it("reports a planted, still foot as no slide, per state",()=>{
    const probe=new FootSlideProbe();
    for(let i=0;i<120;i++)probe.sample({left:{x:0,y:.04,z:0}},"idle",1/60);
    const r=probe.report().idle!;
    expect(r.slideMeters).toBe(0);
    expect(r.visibleShare).toBe(0);
    expect(VISIBLE_SLIDE_SPEED).toBeGreaterThan(0);
  });
});
describe("C6.6 R0 defence timeline and contact gap",()=>{
  it("times the defence from the key press",()=>{
    const r=defenceLatencies({kind:"dodge",inputAt:1000,motionAt:1002,firstFrameAt:1020,evadedAt:1400,resultAt:1001,strikeAt:1300});
    expect(r).toEqual({kind:"dodge",motionMs:2,firstFrameMs:20,evadedMs:400,resultMs:1,resultVsStrikeMs:-299,evadedVsStrikeMs:100});
  });
  it("measures the weapon's gap to the nearest volume surface",()=>{
    const spheres=[{center:[0,1,0] as [number,number,number],radius:.2},{center:[0,1,3] as [number,number,number],radius:.2}];
    expect(segmentSphereGap({x:1,y:1,z:0},{x:.5,y:1,z:0},spheres)).toBeCloseTo(.3,9);
    expect(segmentSphereGap({x:1,y:1,z:0},{x:-1,y:1,z:0},spheres)).toBe(0);
  });
});
