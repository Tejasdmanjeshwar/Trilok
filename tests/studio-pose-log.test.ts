import {describe,expect,it} from "vitest";
import {PoseActionLog,POSE_LOG_CONFIG,poseResultNumbers,type PoseLogInput} from "../apps/web/src/studio/StudioPoseLog";
import type {RigResult} from "../apps/web/src/studio/StudioRigCheckView";

/** C6.6 7b.0: the Pose by hand action log (owner, 18 Dec). */
function fixture(){
  let t=0;
  const log=new PoseActionLog(()=>t,POSE_LOG_CONFIG,()=>new Date("2026-12-18T10:00:00Z"));
  return {log,at:(ms:number)=>{t=ms;}};
}
const limb=(reach:number):RigResult=>({kind:"limb",solve:{limb:"hand_left",reachMeters:reach,reached:reach<.005,iterations:9,pinned:["elbow_left flexion max"]}});
const move=(extra:Partial<PoseLogInput>={}):PoseLogInput=>({action:"move",target:"Left hand",key:"move:hand_left",via:"pointer",gesture:1,...extra});

describe("7b.0 pose action log",()=>{
  it("one drag is one entry: its steps, its result, its joints from start to end",()=>{
    const {log,at}=fixture();
    log.record(move({result:limb(.02),changes:[{joint:"Elbow (left)",motion:"flexion",from:0,to:.5,limit:null}]}));
    at(400);
    log.record(move({result:limb(.001),detail:"to (0.300, 1.200, 0.100) m",
      changes:[{joint:"Elbow (left)",motion:"flexion",from:.5,to:1.2,limit:"max"},{joint:"Shoulder (left)",motion:"abduction",from:0,to:.3,limit:null}]}));
    expect(log.entries).toHaveLength(1);
    const e=log.entries[0]!;
    expect(e).toMatchObject({n:1,steps:2,atMs:0,endMs:400,detail:"to (0.300, 1.200, 0.100) m"});
    expect(e.changes.find(c=>c.motion==="flexion")).toMatchObject({from:0,to:1.2,limit:"max"});
    expect(poseResultNumbers(e.result!)).toBe("hand_left reached, 1.0 mm off, 9 iterations; at a limit: elbow_left flexion max");
    const feet=[{limb:"foot_left",reachMeters:0,reached:true,iterations:4,pinned:[]}] as const;
    expect(poseResultNumbers({kind:"body",feet,heldBackMeters:.3})).toBe("foot_left planted 0.0 mm; hips held back 300.0 mm by the planted legs");
  });
  it("a new press, another control or a pause makes a new entry",()=>{
    const {log,at}=fixture();
    log.record(move());
    log.record(move({gesture:2}));
    log.record(move({gesture:2,key:"move:hand_right",target:"Right hand"}));
    // Panel steps join within the window, not after it.
    const set={action:"set",target:"Elbow (left) flexion",key:"set:e/flexion",via:"panel"} as const;
    at(1000);log.record(set);at(2000);log.record(set);at(2000+POSE_LOG_CONFIG.coalesceMs+1);log.record(set);
    expect(log.entries.map(e=>[e.n,e.steps])).toEqual([[1,1],[2,1],[3,1],[4,2],[5,1]]);
  });
  it("a joint moved there and back is not listed; released goals are kept",()=>{
    const {log}=fixture();
    log.record(move({released:["foot_left"],changes:[{joint:"Knee (left)",motion:"flexion",from:0,to:.4,limit:null}]}));
    log.record(move({changes:[{joint:"Knee (left)",motion:"flexion",from:.4,to:0,limit:null}]}));
    expect(log.entries[0]!.changes).toEqual([]);
    expect(log.entries[0]!.released).toEqual(["foot_left"]);
  });
  it("clearing (the whole pose reset) starts a new log",()=>{
    const {log}=fixture();
    log.record(move());log.record(move({gesture:2}));
    const v=log.version;
    log.clear("whole pose reset to rest, both feet planted");
    expect(log.version).toBeGreaterThan(v);
    expect(log.entries).toEqual([]);
    expect(log.text()).toContain("(whole pose reset to rest, both feet planted); 0 actions.");
    log.record(move({gesture:3}));
    expect(log.entries[0]!.n).toBe(1);
  });
  it("keeps the latest entries and says how many were dropped",()=>{
    let t=0;
    const log=new PoseActionLog(()=>t,{...POSE_LOG_CONFIG,maxEntries:3});
    for(let i=0;i<5;i++){t+=10;log.record(move({gesture:i}));}
    expect(log.entries.map(e=>e.n)).toEqual([3,4,5]);
    expect(log.text()).toContain("(2 earliest actions dropped; the log keeps 3.)");
  });
  it("reads as plain text: action, how, result, joints, hips, then the caller's lines",()=>{
    const {log,at}=fixture();
    at(1250);
    log.record(move({detail:"to (0.300, 1.200, 0.100) m",result:limb(.051),released:["foot_right"],body:"offset (0.0, -12.0, 0.0) cm",
      changes:[{joint:"Elbow (left)",motion:"flexion",from:0,to:Math.PI/2,limit:"max"},{joint:"Hip (right)",motion:"abduction",from:-1e-5,to:-.0087,limit:null}]}));
    const text=log.text({describe:()=>"Left hand cannot reach.",header:["Page: /studio"],footer:["Pose now:"]});
    expect(text.split("\n")).toEqual([
      "Trilok Studio · Pose by hand · action log",
      "Started 2026-12-18T10:00:00.000Z (posing by hand turned on); 1 action.",
      "Page: /studio",
      "",
      "#1 +1.3 s move Left hand by pointer: to (0.300, 1.200, 0.100) m",
      "   result: hand_left short, 51.0 mm off, 9 iterations; at a limit: elbow_left flexion max",
      "   says: Left hand cannot reach.",
      "   released: foot_right",
      "   hips: offset (0.0, -12.0, 0.0) cm",
      "   joints: Elbow (left) flexion 0.0→90.0° (at max); Hip (right) abduction 0.0→-0.5°",
      "",
      "Pose now:"]);
  });
});
