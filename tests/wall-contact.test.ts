import {Vector3} from "three";
import {describe,expect,it} from "vitest";
import {outOfWall,trunkOut,wallNear} from "../apps/web/src/combat/WallContact";
import {collideAndSlide,CONTROLLER} from "../apps/web/src/movement/CollideAndSlide";

/** A 3 m cliff: rock from x = 0 on. */
const cliff={height:(x:number)=>x>0?3:0};
const at=(x:number,y=1)=>new Vector3(x,y,0);
describe("bodies and walls",()=>{
  it("moves a shoulder out of the rock by exactly what is in it",()=>{
    expect(outOfWall(at(-.3),.2,0,cliff)).toBeNull();
    const out=outOfWall(at(-.05),.2,0,cliff)!;
    expect(out.x).toBeCloseTo(-.15,1);
    expect(Math.abs(out.z)).toBeLessThan(.02);
  });
  it("finds the way out from deep inside, and none where there is none",()=>{
    expect(outOfWall(at(.4),.1,0,cliff)!.x).toBeCloseTo(-.5,1);
    expect(outOfWall(at(5),.1,0,cliff)).toBeNull();
  });
  it("is no wall to a body on top of it, nor is a hillside",()=>{
    expect(outOfWall(at(-.05,4),.2,3,cliff)).toBeNull();
    const hill={height:(x:number)=>x*.6};
    expect(outOfWall(at(.8,.3),.2,0,hill)).toBeNull();
  });
  it("lets the trunk move the body, never an arm",()=>{
    const arm={regionId:"left_arm",center:[.1,1,0] as [number,number,number],radius:.06},chest={regionId:"torso",center:[-.1,1,0] as [number,number,number],radius:.2};
    expect(trunkOut([arm],0,cliff)).toBeNull();
    expect(trunkOut([arm,chest],0,cliff)!.x).toBeCloseTo(-.1,1);
  });
  it("looks for walls only where there is one",()=>{
    expect(wallNear(-3,0,0,cliff)).toBe(false);
    expect(wallNear(-1,0,0,cliff)).toBe(true);
  });
  it("stops a walking body its own width from the wall",()=>{
    const r=collideAndSlide({x:-2,z:0},{x:1,z:0},.35,0,{solids:[],ground:cliff,bounds:null});
    expect(r.x).toBeLessThan(-(.35+CONTROLLER.wallGap)+.02);
    expect(r.x).toBeGreaterThan(-.8);
  });
});
