import * as THREE from "three";
import {describe,expect,it} from "vitest";
import {WEAPON_WEAR,guardShare,isBroken,wear} from "../apps/web/src/combat/WeaponWear";
import {contestGuard,swingImpulse,type WeaponSide} from "../apps/web/src/combat/WeaponContest";
import {cutGeometry,snapProp,splitShield} from "../apps/web/src/actors/PropBreak";
import {createMeleePropMesh} from "../apps/web/src/studio/StudioMeleeProps";
import {isCapsule,propFrame,registerProp} from "../apps/web/src/studio/PropCollisionShapes";
import {strikingParts} from "../apps/web/src/combat/WeaponSurfaces";
import {EncounterSession} from "../apps/web/src/combat/EncounterSession";
import {defenseIdsOf} from "../packages/combat/src/index";
import {PREVIEW_CATALOG,createPreviewEncounter} from "../apps/web/src/combat/preview-encounter";

const side=(weapon:WeaponSide["weapon"],over:Partial<WeaponSide>={}):WeaponSide=>({weapon,muscle:.5,stamina:1,condition:1,heavy:false,...over});
const kinds=Object.keys(WEAPON_WEAR.toughness).filter(k=>k!=="shield") as WeaponSide["weapon"][];
describe("7c: weapons and shields wear, and very rarely break",()=>{
  it("a sound one breaks under no blow there is",()=>{
    const hardest=Math.max(...kinds.map(k=>swingImpulse(side(k,{muscle:1,heavy:true,drive:1.35}))));
    for(const item of ["shield",...kinds] as const)expect(wear(item,1,hardest).broke,item).toBe(false);
  });
  it("a whole fight's guarding costs a little, more under heavier weapons",()=>{
    const after=(by:WeaponSide["weapon"])=>{
      let c=1;
      for(let i=0;i<12;i++)c=wear("shield",c,swingImpulse(side(by,{heavy:i%3===0}))*guardShare("partial")).condition;
      return c;
    };
    expect(after("sword")).toBeGreaterThan(.9);
    expect(after("gada")).toBeLessThan(after("sword"));
    expect(after("gada")).toBeGreaterThan(.55);
  });
  it("a worn one breaks only under a blow past its condition, and is then broken for good",()=>{
    const blow=swingImpulse(side("war-hammer",{muscle:1,heavy:true}));
    expect(wear("sword",.6,30).broke).toBe(false);
    const r=wear("shield",WEAPON_WEAR.worn,blow);
    expect(r.broke).toBe(true);expect(isBroken(r.condition)).toBe(true);
    expect(wear("shield",r.condition,blow)).toEqual({condition:r.condition,broke:false});
    // Wear alone never breaks anything.
    let c=1;for(let i=0;i<500;i++)c=wear("sword",c,40).condition;
    expect(c).toBe(WEAPON_WEAR.worn);expect(isBroken(c)).toBe(false);
  });
  it("a worn guard holds less; a parry spares what it is made with",()=>{
    const blow=side("greatsword",{heavy:true});
    expect(contestGuard(blow,side("sword",{condition:.5}),"good",true,null).resistance)
      .toBeLessThan(contestGuard(blow,side("sword"),"good",true,null).resistance);
    expect(guardShare("perfect")).toBeLessThan(guardShare("partial"));
  });
  it("the wear stays with the fighter; a broken shield takes its guard with it",()=>{
    const s=new EncounterSession(PREVIEW_CATALOG,()=>createPreviewEncounter(["rakshasa_sword"],undefined,{enemy:["shield_guard"]}));
    expect(defenseIdsOf(PREVIEW_CATALOG,s.state.actors.enemy!)).toContain("shield_guard");
    s.setCondition("enemy","shield",.8);s.setCondition("enemy","rakshasa_sword",.9);
    expect(s.state.actors.enemy!.weaponCondition).toEqual({shield:.8,rakshasa_sword:.9});
    s.loseCarried("enemy","shield_guard");
    expect(defenseIdsOf(PREVIEW_CATALOG,s.state.actors.enemy!)).not.toContain("shield_guard");
  });
});
describe("7c: a weapon snaps",()=>{
  const top=(o:THREE.Object3D)=>new THREE.Box3().setFromObject(o);
  it("cuts the triangles across the break",()=>{
    const g=new THREE.BoxGeometry(1,2,1),m=new THREE.Matrix4();
    for(const above of [true,false]){
      const cut=cutGeometry(g,m,.25,above);cut.computeBoundingBox();
      expect(cut.boundingBox!.min.y).toBeCloseTo(above?.25:-1,6);
      expect(cut.boundingBox!.max.y).toBeCloseTo(above?1:.25,6);
      expect(cut.getAttribute("normal").count).toBe(cut.getAttribute("position").count);
    }
  });
  it("a shield comes apart into its boards, together as wide as it was, itself untouched",()=>{
    const o=new THREE.Group(),mesh=new THREE.Mesh(new THREE.CylinderGeometry(.35,.35,.03,24).rotateX(Math.PI/2));
    o.add(mesh);registerProp(o,"round",[{kind:"disc",half:new THREE.Vector3(.35,.35,.015),z:0}]);
    const whole=mesh.geometry,{pieces,mend}=splitShield(o),all=new THREE.Box3();
    expect(pieces).toHaveLength(3);
    for(const p of pieces){
      const box=new THREE.Box3();
      p.traverse(m=>{if(m instanceof THREE.Mesh){m.geometry.computeBoundingBox();box.union(m.geometry.boundingBox!);}});
      const size=box.getSize(new THREE.Vector3());
      expect(Math.min(size.x,size.y)).toBeLessThan(.6);
      all.union(box);
    }
    expect(all.getSize(new THREE.Vector3()).x).toBeCloseTo(.7,2);
    expect(mesh.geometry).toBe(whole);
    mend();
  });
  it.each(kinds)("%s: a stub in the hand, the rest in one piece, whole again after",id=>{
    const o=createMeleePropMesh(id),whole=top(o),shapes=propFrame(o).shapes,{piece,y,mend}=snapProp(o);
    expect(top(o).max.y).toBeLessThanOrEqual(y+1e-6);
    expect(top(o).min.y).toBeCloseTo(whole.min.y,6);
    expect(top(piece).min.y).toBeGreaterThanOrEqual(y-1e-6);
    expect(top(piece).max.y).toBeCloseTo(whole.max.y,6);
    for(const s of propFrame(o).shapes)if(isCapsule(s))expect(Math.max(s.a.y,s.b.y)).toBeLessThanOrEqual(y+1e-6);
    // A sword's stub still cuts; a haft without its head only knocks.
    expect(strikingParts(propFrame(o),false).length>0).toBe(id.endsWith("sword"));
    mend();
    expect(top(o).max.y).toBeCloseTo(whole.max.y,6);
    expect(propFrame(o).shapes).toBe(shapes);
  });
});
