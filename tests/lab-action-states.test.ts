import {describe,expect,it} from "vitest";
import {LAB_RECOVERY_MS,LabActionStates,labActionState} from "../apps/web/src/actors/LabActionStates";

/** C6.6: the fighter's action state machine. */
describe("C6.6 action states",()=>{
  it("classifies every motion",()=>{
    expect(labActionState("idle")).toBe("idle");
    expect(labActionState("rapid_melee")).toBe("attack");
    expect(labActionState("dodge")).toBe("defence");
    expect(labActionState("hit_head")).toBe("hit");
    expect(labActionState("defeat")).toBe("defeat");
  });
  it("a light hit on a stepping fighter is a flinch: layered, a short stagger",()=>{
    const s=new LabActionStates();
    expect(s.request("hit",null,1000,{moving:true})).toBe("layer");
    expect(s.state).toBe("idle");
    expect(s.recovering(1000+LAB_RECOVERY_MS.flinch-1)).toBe(true);
    expect(s.recovering(1000+LAB_RECOVERY_MS.flinch)).toBe(false);
  });
  it("a hit during an action plays in full and staggers; idle waits, the combat's moves don't",()=>{
    const s=new LabActionStates<string>();
    expect(s.request("heavy_melee","a",0)).toBe("start");
    expect(s.request("hit_heavy","h",100)).toBe("start");
    expect(s.state).toBe("hit");
    expect(s.recovering(100+LAB_RECOVERY_MS.heavy-1)).toBe(true);
    // Back to idle waits for the recovery point.
    expect(s.request("idle","i",300)).toBe("queue");
    expect(s.update(500)).toBeNull();
    expect(s.update(100+LAB_RECOVERY_MS.heavy)?.payload).toBe("i");
    expect(s.state).toBe("idle");
    // A combat-timed move is never delayed by the presenter.
    expect(s.request("hit","h",2000)).toBe("start");
    expect(s.request("dodge","d",2100)).toBe("start");
  });
  it("a light hit while attacking is a full reaction, and its end releases nothing early",()=>{
    const s=new LabActionStates();
    s.request("melee",null,0);
    expect(s.request("hit",null,10)).toBe("start");
    expect(s.finished(100)).toBeNull();
    expect(s.state).toBe("hit");
    expect(s.finished(10+LAB_RECOVERY_MS.light)).toBeNull();
    expect(s.state).toBe("idle");
  });
  it("defeat is final until reset",()=>{
    const s=new LabActionStates();
    expect(s.request("defeat",null,0)).toBe("start");
    expect(s.request("hit",null,10)).toBe("ignore");
    expect(s.request("idle",null,10)).toBe("ignore");
    expect(s.recovering(1e9)).toBe(true);
    s.reset();
    expect(s.state).toBe("idle");
    expect(s.recovering(0)).toBe(false);
  });
});

describe("a hit whose clip ends before its recovery point", () => {
  it("ends at the recovery point with nothing queued", async () => {
    const {LabActionStates} = await import("../apps/web/src/actors/LabActionStates");
    const s = new LabActionStates();
    s.request("hit", null, 0, {weight: "light"});
    expect(s.finished(200)).toBeNull(); // the clip ended early: still reeling
    expect(s.state).toBe("hit");
    s.update(400);
    expect(s.state).toBe("hit");
    s.update(600);
    expect(s.state).toBe("idle");
  });
  it("a dodge or jump on a tap plays through whatever asks for the idle meanwhile",()=>{
    const s=new LabActionStates<string>();
    s.commit(1700);
    expect(s.request("dodge","jump",1000)).toBe("start");
    expect(s.request("idle","phase change",1367)).toBe("queue");
    expect(s.state).toBe("defence");
    expect(s.update(1699)).toBeNull();
    expect(s.update(1700)?.payload).toBe("phase change");
    expect(s.state).toBe("idle");
    // A hit still cuts it, and leaves nothing of it behind.
    s.commit(3000);s.request("dodge","d",2000);s.request("idle","i",2100);
    expect(s.request("hit","h",2200)).toBe("start");
    expect(s.state).toBe("hit");
    expect(s.request("dodge","next",2300)).toBe("start");
    expect(s.request("idle","i",2301)).toBe("start");
  });
});
