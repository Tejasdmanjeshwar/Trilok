import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {classifyStrikePath,readVisibleStrike,sweepOrStraight} from "../apps/web/src/actors/StrikeLine";

const v=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z);
const path=(...p:[number,number,number][])=>p.map(q=>v(...q));

describe("C6.6 Phase 5: a strike's line from the tip's path",()=>{
  // Tip paths through contact (100 ms before the strike marker, at it and
  // 100 ms after), measured on the opponent's body (12 Dec).
  it("reads the axe's downward chop as an overhead, though its marker is at the top",()=>{
    const p=path([-.4,2.2,-.5],[-.4,2.2,.9],[.9,.5,.9]);
    expect(classifyStrikePath(p,p[1]!,0).kind).toBe("overhead");
  });
  it("reads the axe's horizontal swing, coming round from his back, as a sweep",()=>{
    const p=path([-1.5,1,-.1],[-.1,1.4,1.4],[.8,1.8,-.9]);
    expect(classifyStrikePath(p,p[1]!,0).kind).toBe("sweep");
  });
  it("reads a blade pushed straight ahead as a thrust",()=>{
    const p=path([0,1.9,.4],[0,1.9,.6],[0,2,.7]);
    expect(classifyStrikePath(p,p[1]!,0).kind).toBe("thrust");
  });
  it("counts no turn for a path straight over the head, behind to front",()=>{
    const p=path([0,2.2,-.4],[0,1.2,.9]);
    expect(classifyStrikePath(p,p[1]!,0).kind).toBe("overhead");
  });
  it("splits lines by the dodge they need",()=>{
    expect(sweepOrStraight("sweep")).toBe("sweep");
    expect(sweepOrStraight("overhead")).toBe("straight");
    expect(sweepOrStraight("thrust")).toBe("straight");
  });
});

describe("C6.6 Phase 5: what a defender reads of a strike now",()=>{
  const h=2;
  it("reads a blade drawn back behind the attacker as a sweep to come",()=>{
    expect(readVisibleStrike(v(-.2,.9,-1),h)).toBe("sweep");
  });
  it("reads a blade out to a side as a sweep",()=>{
    expect(readVisibleStrike(v(.8,1.2,.3),h)).toBe("sweep");
  });
  it("reads a blade raised high and well ahead as an overhead, cocked over the head as a sweep",()=>{
    expect(readVisibleStrike(v(0,1.9,.7),h)).toBe("overhead");
    expect(readVisibleStrike(v(0,2.1,0),h)).toBe("sweep");
  });
  it("reads a blade held low on the centre line as coming straight on",()=>{
    expect(readVisibleStrike(v(0,1,.4),h)).toBe("thrust");
  });
  it("reads a blade moving in front by its path, not its pose",()=>{
    // Raised and ahead (an overhead by pose) but sweeping round.
    const tip=v(.3,1.8,.8);
    expect(readVisibleStrike(tip,h,path([-.6,1.7,.6],[-.2,1.8,.8],[.3,1.8,.8]))).toBe("sweep");
    // A short move is still read by its pose.
    expect(readVisibleStrike(tip,h,path([.25,1.8,.8],[.3,1.8,.8]))).toBe("overhead");
  });
});
