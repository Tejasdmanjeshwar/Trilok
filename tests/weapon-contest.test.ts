import {describe,expect,it} from "vitest";
import {Matrix4,Vector3} from "three";
import {sweepContact,type MeleeContest,type SweepSample} from "../packages/combat/src/index";
import {EncounterSession} from "../apps/web/src/combat/EncounterSession";
import {contestGuard,contestSwings,meetSwings,swingDrive,swingImpulse,SWING_DRIVE,type WeaponSide} from "../apps/web/src/combat/WeaponContest";
import {capsule} from "../apps/web/src/studio/PropCollisionShapes";

const sword:WeaponSide={weapon:"sword",muscle:.5,stamina:1,condition:1,heavy:false};
const gada:WeaponSide={...sword,weapon:"gada",heavy:true};
const shapes=[capsule("blade",.01,0,0,0,1)];
const frame=(now:number,x:number,bodyAt:number|null=null)=>({now,bodyAt,
  blade:{id:"sword",shapes,matrix:new Matrix4().makeTranslation(x,0,0)}});

describe("7b.3 weapon contest",()=>{
  it("a heavy gada overwhelms an early sword guard but a perfect beat can turn it",()=>{
    expect(contestGuard(gada,sword,"partial",false,.5).result).toBe("staggered");
    expect(contestGuard(gada,sword,"good",false,.5).result).toBe("broken_through");
    expect(contestGuard(gada,sword,"perfect",false,.5).result).toBe("deflected");
    expect(contestGuard(sword,sword,"partial",false,.5).result).toBe("blocked");
  });
  it("accounts for stamina, muscle, leverage, shield and weapon condition",()=>{
    const hold=(side:WeaponSide,along=.5,shield=false)=>contestGuard(sword,side,"partial",shield,along);
    expect(hold({...sword,condition:.6}).result).toBe("knocked_aside");
    expect(hold({...sword,stamina:0}).resistance).toBeLessThan(hold(sword).resistance);
    expect(hold({...sword,muscle:1}).resistance).toBeGreaterThan(hold(sword).resistance);
    expect(hold(sword,0).resistance).toBeGreaterThan(hold(sword,1).resistance);
    expect(hold(sword,.5,true).resistance).toBeGreaterThan(hold(sword).resistance);
  });
  it("takes force from the measured swing, less for a glancing one",()=>{
    const v=new Vector3(0,0,10),into=new Vector3(0,0,1),along=new Vector3(1,0,0);
    expect(swingDrive(v,into,10)).toBeCloseTo(1);
    expect(swingDrive(v,along,10)).toBeLessThan(swingDrive(v,into,10));
    expect(swingDrive(v.clone().multiplyScalar(1.2),into,10)).toBeCloseTo(1.2);
    expect(swingDrive(v.clone().multiplyScalar(9),into,10)).toBe(SWING_DRIVE.max);
    expect(swingDrive(new Vector3(),into,10)).toBe(SWING_DRIVE.min);
    // Nothing measured: the weapon's nominal swing.
    expect(swingDrive(null,into,10)).toBe(1);
    expect(swingDrive(v,null,null)).toBe(1);
    expect(swingImpulse({...sword,drive:1.2})).toBeCloseTo(1.2*swingImpulse(sword));
    const slow={...sword,drive:.8},fast={...sword,drive:1.2};
    expect(contestSwings(fast,slow)).toEqual(["driving","repelled"]);
    expect(contestSwings({...sword,drive:.95},{...sword,drive:1.1})).toEqual(["clashed","clashed"]);
  });
  it("a head-heavy weapon hits harder than it parries",()=>{
    const hold=(weapon:WeaponSide["weapon"],shield=false)=>contestGuard({...sword,heavy:true},{...sword,weapon},"partial",shield,.5).resistance;
    // A gada no longer shrugs off a committed sword blow by mass alone.
    expect(contestGuard({...sword,heavy:true},{...gada,heavy:false},"partial",false,.5).result).toBe("knocked_aside");
    expect(hold("greatsword")).toBeGreaterThan(hold("gada"));
    expect(hold("sword")).toBeGreaterThan(hold("mace"));
    expect(hold("mace",true)).toBeGreaterThan(hold("sword",true));
  });
  it("tests between ticks and respects earlier body hits and stale samples",()=>{
    const a=frame(0,-.3),b=frame(0,.3),c=frame(16,.3),d=frame(16,-.3);
    const hit=meetSwings(c,d,a,b)!;
    expect(hit.timeMs).toBeCloseTo(7.733,3);
    // The impact lay between frames, so the same material point has
    // already moved away from the crossing in the current pose.
    expect(hit.localA!.x).toBeCloseTo(.01);
    expect(hit.localB!.x).toBeCloseTo(-.01);
    expect(meetSwings({...c,bodyAt:6},d,a,b)).toBeNull();
    expect(meetSwings(c,d,a)).toBeNull();
    expect(meetSwings(frame(100,.3),frame(100,-.3),a,b)).toBeNull();
    const part=(tick:number,x:number):SweepSample=>({tick,base:[x,0,0],tip:[x,1,0],
      body:[{regionId:"torso",center:[0,.5,0],radius:.1}]});
    const samples=[part(1,.13),part(10,0)];
    expect(sweepContact(samples,undefined,true).tick).toBeLessThan(sweepContact(samples).tick!);
  });
  it("resolves symmetric clashes, and only the driving blow can still land",()=>{
    expect(contestSwings(sword,sword)).toEqual(["clashed","clashed"]);
    expect(contestSwings(gada,sword)).toEqual(["driving","repelled"]);
    expect(contestSwings(sword,gada)).toEqual(["repelled","driving"]);
    for(const left of [sword,gada]){
      const duel=new EncounterSession();
      duel.equip("hero","sword");
      duel.attack("hero","enemy","rapid_slash",1.5,100);
      duel.attack("enemy","hero","rakshasa_rapid_slash",1.5,100,"torso");
      duel.lockClash();
      const results=contestSwings(left,sword);
      for(const id of ["hero","enemy"]){
        duel.focus(id);
        const meleeContest=results[id==="hero"?0:1],contact=meleeContest==="driving";
        const r=duel.resolveIfReady(820,1.5,undefined,{contact,actualRegionId:contact?"torso":null,meleeContest})!;
        expect(r.outcome.damage>0).toBe(contact);
        if(!contact)expect(r.outcome.result).toBe("clash");
        expect(r.state.counterWindow).toBeNull();
      }
      expect(duel.state.pending).toBeNull();
    }
  });
  it("a parked weapon cannot defend again after focus changes, and a fresh exchange can",()=>{
    const duel=new EncounterSession();
    duel.equip("hero","sword");
    duel.attack("hero","enemy","rapid_slash",1.5,100);
    duel.attack("enemy","hero","rakshasa_rapid_slash",1.5,100,"torso");
    duel.lockClash();
    duel.focus("enemy");
    const stop={contact:false,actualRegionId:null,meleeContest:"clashed" as const};
    expect(duel.resolveIfReady(820,1.5,undefined,stop)?.outcome.result).toBe("clash");
    expect(duel.legalReactions()).toEqual([]);
    expect(duel.resolveIfReady(820,1.5,undefined,stop)?.outcome.result).toBe("clash");
    duel.attack("hero","enemy","slash",1.5,2000);
    expect(duel.legalReactions().length).toBeGreaterThan(0);
  });
  it("a stopped multi-hit swing cannot resume its remaining hits",()=>{
    const duel=new EncounterSession();
    duel.equip("hero","sword");
    duel.attack("enemy","hero","rakshasa_crosscut",1.5,100,"torso");
    const tick=duel.state.pending!.impactTick;
    expect(duel.state.pending!.hits.length).toBeGreaterThan(1);
    const r=duel.resolveIfReady(tick+500,1.5,undefined,{contact:false,actualRegionId:null,meleeContest:"repelled"})!;
    expect(r.outcome).toMatchObject({damage:0,finalHit:true,result:"clash"});
    expect(r.state.pending).toBeNull();
  });
  function defend(meleeContest:MeleeContest,contact=true){
    const d=new EncounterSession();
    d.equip("hero","sword");
    d.attack("hero","enemy","slash",1.2,100);
    const tick=d.state.pending!.impactTick;
    const t=d.legalReactions().find(o=>o.technique==="weapon_deflect")!.targetTick;
    expect(d.captureDefense("weapon_deflect",t,"enemy").accepted).toBe(true);
    return d.resolveIfReady(tick,1.2,undefined,{contact,actualRegionId:contact?"torso":null,meleeContest})!;
  }
  it("requires measured contact for a perfect parry and its reward",()=>{
    expect(defend("deflected").outcome).toMatchObject({damage:0,grade:"perfect"});
    for(const verdict of ["uncovered","broken_through","staggered"] as const){
      const r=defend(verdict);
      expect(r.outcome).toMatchObject({grade:"miss",counter:null,energyRefunded:0});
      expect(r.outcome.damage).toBeGreaterThan(0);
      expect(defend(verdict,false).outcome.damage).toBe(0);
    }
    expect(defend("staggered").outcome.effects).toContainEqual({kind:"stagger",ms:650});
    expect(defend("broken_through").state.counterWindow?.cause).toBe("unbalanced");
    expect(defend("knocked_aside").outcome.grade).toBe("partial");
    expect(()=>defend("clashed")).toThrow(/contest/);
  });
});
