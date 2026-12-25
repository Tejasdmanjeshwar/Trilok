import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {SkinWounds,SKIN_WOUNDS} from "../apps/web/src/effects/SkinWounds";
import {Blood,BLOOD} from "../apps/web/src/effects/Blood";
import {BodyImpacts,BODY_IMPACT_FX} from "../apps/web/src/effects/BodyImpacts";
import {digsIn} from "../apps/web/src/effects/ProjectileClashEffects";
import {biteReaction} from "../apps/web/src/combat/WeaponReaction";
import {BodyWounds,armStrength,blowShare,nerveLeft,SOUND_BODY,swingInjury,woundStray} from "../apps/web/src/combat/BodyCondition";

const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
/** A limb of two bones up Y, bending at 0.5 m, 6 cm thick. */
function limb(){
  const geometry=new THREE.CylinderGeometry(.06,.06,1,24,40).translate(0,.5,0),at=geometry.getAttribute("position");
  const index:number[]=[],weight:number[]=[];
  for(let i=0;i<at.count;i++){index.push(+(at.getY(i)>.5),0,0,0);weight.push(1,0,0,0);}
  geometry.setAttribute("skinIndex",new THREE.Uint16BufferAttribute(index,4));
  geometry.setAttribute("skinWeight",new THREE.Float32BufferAttribute(weight,4));
  const lower=new THREE.Bone(),upper=new THREE.Bone();upper.position.y=.5;lower.add(upper);
  const mesh=new THREE.SkinnedMesh(geometry,new THREE.MeshStandardMaterial());
  mesh.add(lower);mesh.updateMatrixWorld(true);mesh.bind(new THREE.Skeleton([lower,upper]));
  return {mesh,upper};
}
const flat={height:()=>0,normal:()=>V(0,1,0)};

describe("Phase 8: wounds in the skin",()=>{
  it("lies where the blow met the skin and goes with the bone",()=>{
    const {mesh,upper}=limb(),wounds=new SkinWounds(mesh);
    const hit=wounds.add("cut",V(.07,.8,0),V(0,-3,1),.8,1000)!;
    expect(hit.bone).toBe(upper);
    expect(hit.point.distanceTo(V(.06,.8,0))).toBeLessThan(.02);
    expect(hit.normal.x).toBeGreaterThan(.95);
    // The limb bends a quarter turn about Z: the wound bleeds from there now.
    upper.rotation.z=Math.PI/2;mesh.updateMatrixWorld(true);
    const seen:{at:THREE.Vector3;out:THREE.Vector3;age:number}[]=[];
    wounds.bleeding(3000,(_,at,out,_grave,age)=>seen.push({at:at.clone(),out:out.clone(),age}));
    expect(seen).toHaveLength(1);
    expect(seen[0]!.at.distanceTo(V(-.3,.56,0))).toBeLessThan(.02);
    expect(seen[0]!.out.y).toBeGreaterThan(.95);
    expect(seen[0]!.age).toBeCloseTo(2);
  });
  it("keeps the gravest when it is full, bleeds from none that is a bruise, and forgets on a new fight",()=>{
    const {mesh}=limb(),wounds=new SkinWounds(mesh);
    for(let i=0;i<SKIN_WOUNDS.max+4;i++)wounds.add(i%2?"cut":"bruise",V(.06,.05+i*.06,0),V(0,1,0),.1+i*.05,i);
    expect(wounds.count).toBe(SKIN_WOUNDS.max);
    let open=0,least=1;wounds.bleeding(100,(_,_at,_out,grave)=>{open++;least=Math.min(least,grave);});
    expect(open).toBe(SKIN_WOUNDS.max/2);expect(least).toBeGreaterThan(.25);
    wounds.clear();
    expect(wounds.count).toBe(0);
  });
  it("costs what the wounded part does, the same for whoever has it, and nothing to a sound body",()=>{
    expect([armStrength(0),blowShare(0),nerveLeft(SOUND_BODY),woundStray(SOUND_BODY)]).toEqual([1,1,1,0]);
    const arm={...SOUND_BODY,arm:{left:0,right:1}},head={...SOUND_BODY,head:1};
    expect([swingInjury(arm,"left"),swingInjury(arm,"right"),swingInjury(arm,"both")]).toEqual([0,1,1]);
    expect(blowShare(1)).toBeLessThan(.9);expect(armStrength(1)).toBeLessThan(.9);
    expect(nerveLeft(head)).toBeLessThan(.8);expect(nerveLeft(arm)).toBe(1);
    expect(woundStray(head)).toBeGreaterThan(woundStray(arm));
  });
  it("the blade stops in the body and comes back out of it, unless its next blow is due",()=>{
    const into=V(0,0,1),going=V(4,0,2);
    for(const kind of ["cut","chop","stab","bruise"] as const){
      const bite=biteReaction(kind,into,going)!;
      expect(bite.catchBlade).toBe(true);expect(bite.direction.dot(into)).toBeLessThan(-.5);
      expect(biteReaction(kind,into,going,.15)).toBeNull();
    }
    // An edge is drawn out along its cut, a stab straight back.
    expect(biteReaction("cut",into,going)!.direction.x).toBeGreaterThan(.4);
    expect(biteReaction("stab",into,going)!.direction.x).toBeCloseTo(0);
  });
  it("an arrow that grazes turns in, one that goes in does not",()=>{
    const out=V(1,0,0),graze=digsIn(V(-2,0,40),out),straight=V(-40,0,5);
    expect(graze.length()).toBeCloseTo(V(-2,0,40).length());
    expect(-graze.clone().normalize().dot(out)).toBeCloseTo(.62);
    expect(graze.z).toBeGreaterThan(0);
    expect(digsIn(straight,out).equals(straight)).toBe(true);
  });
});

describe("blood",()=>{
  it("is thrown the way the blow went, falls and marks the ground, and never more than its two draws hold",()=>{
    const scene=new THREE.Scene(),blood=new Blood(scene,flat);
    blood.spray(V(0,1.2,0),V(6,0,0),V(0,0,1),.8,0);
    const thrown=blood.counts;
    expect(thrown.drops).toBeGreaterThan(40);expect(thrown.stains).toBeGreaterThan(5);
    const at=scene.getObjectByName("Blood stains") as THREE.Mesh,origin=at.geometry.getAttribute("origin");
    let x=0;for(let i=0;i<thrown.stains;i++){x+=origin.getX(i)/thrown.stains;expect(origin.getY(i)).toBe(0);}
    expect(x).toBeGreaterThan(.2);
    blood.update(3000);
    expect(blood.counts).toEqual({drops:0,stains:thrown.stains});
    for(let i=0;i<60;i++)blood.spray(V(0,1.2,0),V(6,0,0),V(0,0,1),1,3000+i);
    expect(blood.counts.stains).toBe(BLOOD.stains);expect(blood.counts.drops).toBeLessThanOrEqual(BLOOD.drops);
    blood.clear();expect(blood.counts).toEqual({drops:0,stains:0});
    blood.dispose();expect(scene.children).toHaveLength(0);
  });
  it("runs from a grave wound, less and less, and gathers once under a body at rest",()=>{
    const run=(grave:number,lying=false,from=0)=>{
      const blood=new Blood(new THREE.Scene(),flat),wound={};
      for(let t=from;t<from+2000;t+=16){blood.bleed(wound,V(0,lying?.1:1,0),V(1,0,0),grave,t/1000,lying,t);blood.update(t);}
      return blood.counts.stains;
    };
    expect(run(.3)).toBe(0);
    expect(run(.9)).toBeGreaterThan(5);
    expect(run(.9,false,60_000)).toBeLessThan(run(.9)/3);
    expect(run(.9,true,200_000)).toBe(1);
  });
  it("holds still for whoever wants less motion: the marks, no drops",()=>{
    const blood=new Blood(new THREE.Scene(),flat,true);
    blood.spray(V(0,1,0),V(5,0,0),V(0,0,1),.8,0);
    expect(blood.counts.drops).toBe(0);expect(blood.counts.stains).toBeGreaterThan(0);
  });
});

describe("a body on the ground",()=>{
  const drop=(mps:number,slide=0)=>{
    const body=new BodyImpacts(),hits:number[]=[];let drags=0;
    for(let t=0;t<1200;t+=16){
      const y=Math.max(.12,.6-mps*t/1000);
      body.sample(t,[{center:[slide*t/1000,y,0],radius:.12}],()=>0,(_,v)=>hits.push(v),()=>drags++);
    }
    return {hits,drags};
  };
  it("is heard once as it lands, as hard as it came down; laid down, not at all",()=>{
    const hard=drop(4);
    expect(hard.hits).toHaveLength(1);expect(hard.hits[0]).toBeCloseTo(4,0);expect(hard.drags).toBe(0);
    expect(drop(.5).hits).toHaveLength(0);
  });
  it("drags dust only while it slides",()=>{
    expect(drop(4,2.5).drags).toBeGreaterThan(5);
    expect(drop(4,BODY_IMPACT_FX.dragMps/2).drags).toBe(0);
  });
  it("does not count one already lying there when it is first looked at",()=>{
    const body=new BodyImpacts();let hits=0;
    for(let t=0;t<200;t+=16)body.sample(t,[{center:[0,.12,0],radius:.12}],()=>0,()=>hits++,()=>{});
    expect(hits).toBe(0);
  });
});

describe("each part has its toughness",()=>{
  it("a light blow on a sound part spills nothing; struck again it opens, more each time",()=>{
    const w=new BodyWounds(),spills=[0,1,2,3,4].map(()=>w.hurt(.06,"left_arm",0));
    expect(spills[0]).toBe(0);
    for(let i=1;i<spills.length;i++)expect(spills[i]!).toBeGreaterThanOrEqual(spills[i-1]!);
    expect(spills[4]!).toBeGreaterThan(.5);
    // The parts not struck are still whole.
    expect(w.hurt(.06,"right_leg",0)).toBe(0);
  });
  it("the same blow opens a neck and not a thigh; a heavy one opens a sound part at once",()=>{
    expect(new BodyWounds().hurt(.08,"neck",0)).toBeGreaterThan(new BodyWounds().hurt(.08,"left_leg",0));
    expect(new BodyWounds().hurt(.3,"torso",0)).toBeGreaterThan(.5);
  });
  it("breath comes back slower with the vitals hurt or blood running, not with a hurt leg",()=>{
    const hit=(share:number,region:string)=>{const w=new BodyWounds();w.hurt(share,region,0);return w;};
    expect(new BodyWounds().breath(0)).toBe(1);
    const chest=hit(.4,"torso"),leg=hit(.4,"left_leg");
    expect(chest.breath(0)).toBeLessThan(.6);
    expect(leg.breath(0)).toBeGreaterThan(chest.breath(0));
    // The bleeding slackens; the chest stays hurt.
    expect(leg.bleeding(60_000)).toBeLessThan(leg.bleeding(0)*.2);
    expect(leg.breath(60_000)).toBeGreaterThan(.95);
    expect(chest.breath(60_000)).toBeLessThan(.6);
  });
});
