import {describe,expect,it} from "vitest";
import {actionPhase,attackTimeline,defenceTimeline,mayCancel,reactionTimeline,ACTIVE_LEAD_MS,ACTIVE_TRAIL_MS} from "../apps/web/src/combat/ActionTimeline";
import {Fighter} from "../apps/web/src/combat/Fighter";

describe("action timelines", () => {
  const combo=attackTimeline("rapid",[700,1000],1400,["melee"]);
  it("builds an attack's phases from the combat's impacts", () => {
    expect(combo.startupMs).toBe(700-ACTIVE_LEAD_MS);
    expect(combo.startupMs+combo.activeMs).toBe(1000+ACTIVE_TRAIL_MS);
    expect(combo.recoveryMs).toBe(1400-1000-ACTIVE_TRAIL_MS);
    expect(combo.tags).toContain("multi-hit");
    expect(actionPhase(combo,0)).toBe("startup");
    expect(actionPhase(combo,700)).toBe("active");
    expect(actionPhase(combo,1200)).toBe("recovery");
    expect(actionPhase(combo,1400)).toBe("done");
  });
  it("cancel windows are data: defence any time, a chain only in recovery", () => {
    expect(mayCancel(combo,100,"defend")).toBe(true);
    expect(mayCancel(combo,100,"attack")).toBe(false);
    expect(mayCancel(combo,1200,"attack")).toBe(true);
    expect(mayCancel(combo,100,"defeat")).toBe(true);
  });
  it("a hit reaction holds for its weight's stun, a defence lets anything follow", () => {
    const heavy=reactionTimeline("heavy");
    expect(heavy.recoveryMs).toBe(1050);
    expect(mayCancel(heavy,100,"attack")).toBe(false);
    expect(mayCancel(heavy,100,"defend")).toBe(true);
    expect(mayCancel(defenceTimeline("dodge",300,200,["evade"]),50,"attack")).toBe(true);
  });
  it("rejects impacts outside the active phase", () => {
    expect(()=>attackTimeline("bad",[500],-1,[])).not.toThrow();
    expect(()=>defenceTimeline("bad",-5,0,[])).toThrow();
  });
});

describe("fighter: one authority", () => {
  it("observes a cancel-window conflict without changing behaviour", () => {
    const f=new Fighter("hero",()=>false,"observe");
    const seen:string[]=[];
    f.onPhase=(a,p)=>seen.push(a.id+":"+p);
    expect(f.request("attack",0,attackTimeline("slash",[500],900,["melee"]))).toBe(true);
    expect(f.request("attack",100)).toBe(true);
    expect(f.conflictTotal).toBe(1);
    f.tick(500);f.tick(700);f.tick(1000);
    expect(seen).toEqual(["slash:startup","slash:active","slash:recovery","slash:done"]);
    expect(f.action).toBeNull();
  });
  it("enforces the windows when asked", () => {
    const f=new Fighter("enemy",()=>false,"enforce");
    f.request("attack",0,attackTimeline("slash",[500],900,["melee"]));
    expect(f.request("attack",100)).toBe(false);
    expect(f.state).toBe("attacking");
    expect(f.request("defend",100,defenceTimeline("parry",250,200,["guard"]))).toBe(true);
    expect(f.state).toBe("defending");
  });
});
