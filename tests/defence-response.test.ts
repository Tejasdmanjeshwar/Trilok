import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {classifyStrikeLine,planDodge} from "../apps/web/src/actors/StrikeLine";
import {ProceduralPose} from "../apps/web/src/actors/ProceduralPose";

const v=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z);
const open=()=>true;

describe("C6.6 Phase 2: strike lines read from the blade",()=>{
  it("tells a sweep, an overhead and a thrust apart by the tip's motion",()=>{
    expect(classifyStrikeLine(v(-.6,.05,.1),v(-.3,1.2,.8),.5).kind).toBe("sweep");
    expect(classifyStrikeLine(v(.05,-.7,.2),v(.05,1,.9),.5).kind).toBe("overhead");
    expect(classifyStrikeLine(v(.05,-.1,.6),v(0,1.2,1.1),.5).kind).toBe("thrust");
    // A chop: mostly forward but falling hard is an overhead, not a thrust.
    expect(classifyStrikeLine(v(.05,-.4,.6),v(0,.9,1),.5).kind).toBe("overhead");
    // A rising cut is dodged like a sweep (it covers the side).
    expect(classifyStrikeLine(v(.1,.6,.2),v(0,1.5,.6),.5).kind).toBe("sweep");
  });
});

describe("C6.6 Phase 2: the dodge answers the line",()=>{
  const toward=v(0,0,1);// the attacker is ahead (+z); the defender's left is +x
  it("goes straight back from a sweep",()=>{
    const p=planDodge("sweep",toward,.3,open);
    expect(p.way).toBe("back");
    expect(p.away.z).toBeCloseTo(-1);
    expect(p.distanceScale).toBe(1);
  });
  it("goes back and away from an overhead's side, keeping its back clearance",()=>{
    // Blade on the defender's left (+x): back and to the right (-x).
    const p=planDodge("overhead",toward,.25,open);
    expect(p.way).toBe("back-right");
    expect(p.away.x).toBeLessThan(0);
    expect(p.away.z).toBeLessThan(0);
    // The back share of the longer dodge is the full clearance.
    expect(-p.away.z*p.distanceScale).toBeCloseTo(1,5);
    expect(planDodge("thrust",toward,-.25,open).way).toBe("back-left");
  });
  it("takes the other side, or straight back, when the arena has no room",()=>{
    const noLeft=(a:THREE.Vector3)=>a.x<=0;
    expect(planDodge("overhead",toward,-.25,noLeft).way).toBe("back-right");
    expect(planDodge("overhead",toward,-.25,()=>false).way).toBe("back");
  });
  it("sidesteps an arrow",()=>{
    const p=planDodge("ranged",toward,null,open);
    expect(["left","right"]).toContain(p.way);
    expect(Math.abs(p.away.z)).toBeLessThan(1e-9);
  });
  it("goes straight back when nothing is known of the strike",()=>{
    expect(planDodge(null,toward,null,open).way).toBe("back");
  });
});

describe("C6.6 Phase 2: the weight shifts back off a coming blow",()=>{
  it("leans away from the threat while braced and settles after",()=>{
    const p=new ProceduralPose();
    const dt=1/60,still=v(0,0,0);
    const input={dt,forward:v(0,0,1),right:v(-1,0,0),velocity:still,look:null,allow:1};
    let out=p.update(input);
    for(let i=0;i<40;i++)out=p.update({...input,brace:{weight:1,away:v(0,0,-1)}});
    const tip=v(0,1,0).applyQuaternion(out.spine.clone().multiply(out.chest));
    expect(tip.z).toBeLessThan(-.03);
    expect(out.parts.leanDeg).toBeLessThanOrEqual(p.config.lean.maxDeg+1e-6);
    for(let i=0;i<90;i++)out=p.update(input);
    expect(out.parts.leanDeg).toBeLessThan(.3);
  });
});
