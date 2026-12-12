import {describe,expect,it} from "vitest";
import {CombatEventLog} from "../apps/web/src/combat/CombatEventLog";
import {FighterStates} from "../apps/web/src/combat/FighterStates";

describe("combat event log", () => {
  it("writes events in order on one clock, with frame and dt", () => {
    const log=new CombatEventLog();
    log.describe(["opponent seed 9"]);
    log.frame(1000,16);
    log.add(1000,"phase","","choice -> windup");
    log.frame(1016,16);
    log.add(1250,"contact","enemy","weapon-to-body 0.1 m");
    const text=log.text();
    expect(text).toContain("# opponent seed 9");
    const lines=text.trim().split("\n").filter(l=>!l.startsWith("#"));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^\+\s+0\.000s f1\s+dt16\s+phase/);
    expect(lines[1]).toMatch(/^\+\s+0\.250s f2\s+dt16\s+contact\s+enemy\s+weapon-to-body/);
  });
  it("marks hitches, stays bounded and restarts on reset", () => {
    const log=new CombatEventLog(16);
    log.add(0,"note","","start");
    log.frame(200,150);
    expect(log.counts().frame).toBe(1);
    for(let i=0;i<40;i++)log.add(i,"note","",String(i));
    expect(log.size).toBe(16);
    expect(log.text()).toContain("dropped");
    log.reset();
    expect(log.size).toBe(0);
  });
  it("hears every fighter state request, refused ones too", () => {
    const seen:string[]=[];
    const f=new FighterStates(()=>false);
    f.onTransition=t=>seen.push(`${t.from}>${t.to ?? "refused"}:${t.event}`);
    f.send("attack",0);
    f.send("defeat",1);
    f.send("attack",2);
    expect(seen).toEqual(["ready>attacking:attack","attacking>down:defeat","down>refused:attack"]);
  });
});
