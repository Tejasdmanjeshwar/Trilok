import {describe,expect,it} from "vitest";
import {STUCK,pulling,sticking,type DeepBlow} from "../apps/web/src/combat/StuckWeapon";

const deep:DeepBlow={edge:"stab",region:"torso",share:.25,left:.6,spill:1,before:0};
const blow=(changes:Partial<DeepBlow>)=>sticking({...deep,...changes});

describe("a weapon that stays in the wound",()=>{
  it("is rare, and not the end in the body",()=>{
    for(const edge of ["chop","stab","cut"] as const)for(const region of STUCK.holds){
      expect(blow({edge,region})).toEqual({chance:STUCK.chance[edge],kills:false});
      expect(STUCK.chance[edge]).toBeLessThanOrEqual(.2);
    }
  });
  it("takes a deep blow that bleeds hard, once in a fight",()=>{
    for(const c of [{share:.19},{spill:.7},{before:1},{region:"left_arm"},{region:null}])expect(blow(c).chance).toBe(0);
  });
  it("in the head is the last blow, and only near the end of a life",()=>{
    for(const region of STUCK.kills){
      expect(blow({region,left:.3})).toEqual({chance:STUCK.headChance,kills:true});
      expect(blow({region,left:0}).kills).toBe(true);
      expect(blow({region,left:.31})).toEqual({chance:0,kills:false});
    }
  });
  it("lets a body go that the blow itself has killed",()=>{
    expect(blow({left:0}).chance).toBe(0);
  });
});

describe("pulling it out",()=>{
  const {kickMs,pullMs}=STUCK;
  it("holds until a foot is on the body, and gives only then",()=>{
    expect(pulling(STUCK.tugMs)).toEqual({foot:0,out:0,legMs:STUCK.tugMs});
    expect(pulling(kickMs)).toEqual({foot:1,out:0,legMs:kickMs});
    expect(pulling(kickMs+pullMs/2).out).toBeLessThan(.2);
    expect(pulling(kickMs+pullMs).out).toBe(1);
  });
  it("keeps the leg there while it pushes, and never back in time",()=>{
    let last=-1;
    for(let ms=0;ms<=kickMs+pullMs+300;ms+=10){const {legMs}=pulling(ms);expect(legMs).toBeGreaterThan(last);last=legMs;}
    expect(pulling(kickMs+pullMs).legMs-kickMs).toBeCloseTo(pullMs*STUCK.brace.pace,6);
  });
});
