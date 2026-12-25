import {describe,expect,it} from "vitest";
import {BODY_IMPACT,blowImpulse,bodyImpact} from "../apps/web/src/combat/BodyImpact";
import {bodyLimits} from "../apps/web/src/movement/FighterBody";

const balanced=bodyLimits({weight:.5,muscle:.5});
const light=bodyLimits({weight:.1,muscle:.4});
const tank=bodyLimits({weight:.95,muscle:.6});
const w=BODY_IMPACT.weapons;

describe("physics stage 2: a blow is an impulse on the struck body",()=>{
  it("a light sword cut and an arrow are taken on planted feet",()=>{
    expect(bodyImpact(blowImpulse(w.sword,"light"),balanced).kind).toBe("absorb");
    expect(bodyImpact(blowImpulse(BODY_IMPACT.arrow,"heavy"),light).kind).toBe("absorb");
  });
  it("a heavier weapon and a committed swing push harder",()=>{
    expect(blowImpulse(w.gada,"heavy")).toBeGreaterThan(blowImpulse(w.greatsword,"heavy"));
    expect(blowImpulse(w.sword,"heavy")).toBeGreaterThan(blowImpulse(w.sword,"light"));
  });
  it("a kick makes a balanced body step back; a tank's mass takes less of it",()=>{
    const kick=blowImpulse(BODY_IMPACT.kick,"light");
    const a=bodyImpact(kick,balanced),b=bodyImpact(kick,tank);
    expect(a.kind).toBe("step");
    expect(b.deltaMps).toBeLessThan(a.deltaMps);
  });
  it("a heavy gada blow on a light body would put it down",()=>{
    expect(bodyImpact(blowImpulse(w.gada,"heavy"),light).kind).toBe("down");
  });
  it("a run-up adds the attacker's momentum",()=>{
    expect(blowImpulse(w.sword,"light",{attackerKg:85,mps:4})).toBeGreaterThan(blowImpulse(w.sword,"light")+30);
  });
  it("the step share grows with the shove within the clip's own range",()=>{
    const lo=bodyImpact(balanced.massKg*(balanced.absorbMps+.01),balanced);
    const hi=bodyImpact(balanced.massKg*(balanced.stepMps-.01),balanced);
    expect(lo.kind).toBe("step");expect(hi.kind).toBe("step");
    expect(lo.stepShare).toBeGreaterThanOrEqual(BODY_IMPACT.stepShare.min);
    expect(hi.stepShare).toBeLessThanOrEqual(BODY_IMPACT.stepShare.max);
    expect(hi.stepShare).toBeGreaterThan(lo.stepShare);
  });
  it("a tired body stands a shove worse",()=>{
    const kick=blowImpulse(BODY_IMPACT.kick,"light");
    const fresh=bodyLimits({weight:.5,muscle:.5},1),spent=bodyLimits({weight:.5,muscle:.5},.75);
    expect(spent.absorbMps).toBeLessThan(fresh.absorbMps);
    expect(bodyImpact(kick,spent).stepShare).toBeGreaterThan(bodyImpact(kick,fresh).stepShare);
  });
});
