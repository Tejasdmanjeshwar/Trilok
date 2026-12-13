import {describe,expect,it} from "vitest";
import {AIM_ASSIST,assistAim,StrikeGesture} from "../packages/input/src/index";

describe("C6.6 strike gesture: hold, aim, let go (every device)",()=>{
  it("holds from press to release and reports how long",()=>{
    const g=new StrikeGesture();
    expect(g.press(100,"touch")).toBe(true);
    expect(g.held).toBe(true);
    expect(g.heldMs(400)).toBe(300);
    // Another device cannot steal or end the hold.
    expect(g.press(200,"mouse")).toBe(false);
    expect(g.release(400,"mouse")).toBeNull();
    expect(g.release(650,"touch")).toBe(550);
    expect(g.held).toBe(false);
  });
  it("can be let go without acting (cancel)",()=>{
    const g=new StrikeGesture();
    expect(g.cancel()).toBe(false);
    g.press(0,"gamepad");
    expect(g.cancel()).toBe(true);
    expect(g.release(10,"gamepad")).toBeNull();
  });
});

describe("C6.6 slight aim assist, by device",()=>{
  const target=[{x:.05,y:0}];
  it("a mouse is never assisted",()=>{
    expect(assistAim({x:0,y:0,device:"mouse"},target,.05)).toEqual({x:0,y:0,device:"mouse"});
  });
  it("a thumb or stick drifts toward a near target, never past it, not toward a far one",()=>{
    const touch=assistAim({x:0,y:0,device:"touch"},target,.05);
    expect(touch.x).toBeGreaterThan(0);expect(touch.x).toBeLessThan(.05);
    const pad=assistAim({x:0,y:0,device:"gamepad"},target,.05);
    expect(pad.x).toBeGreaterThan(touch.x);
    expect(assistAim({x:0,y:0,device:"gamepad"},[{x:AIM_ASSIST.radius+.01,y:0}],.05).x).toBe(0);
  });
});
