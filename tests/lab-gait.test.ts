import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import * as THREE from "three";
import {bindTemplateToSemanticRig,parseAnatomicalOBJ} from "../apps/web/src/characters/geometry/AnatomicalTemplate";
import {StudioPosePreview} from "../apps/web/src/studio/StudioPosePreview";
import {createAnimationSampler,type AnimationClipV1} from "../packages/character-core/src/animation";
import {LAB_GAIT_SPEEDS,labGait} from "../apps/web/src/actors/LabGait";
import {travel} from "../apps/web/src/movement/CombatMovementController";

/** C6.6 rework R1: locomotion matched to the ground speed. */
describe("C6.6 R1 gait from ground speed",()=>{
  const hip=LAB_GAIT_SPEEDS.hipHeight;
  it("idles when still, walks slower down to 45 %, then fades to idle",()=>{
    expect(labGait(0,0,hip)).toMatchObject({forward:0,lateral:0,rate:1});
    const slow=labGait(1.2,0,hip);
    expect(slow.forward).toBeCloseTo(.32,6);
    expect(slow.rate).toBeCloseTo(1.2/LAB_GAIT_SPEEDS.walk,6);
    const crawl=labGait(.5,0,hip);
    expect(crawl.forward).toBeLessThan(.32);
    expect(crawl.rate).toBeCloseTo(.45,6);
  });
  it("plays each authored speed at its own rate, and blends in between",()=>{
    for(const [v,m] of [[LAB_GAIT_SPEEDS.walk,.32],[LAB_GAIT_SPEEDS.jog,.65],[LAB_GAIT_SPEEDS.sprint,1]] as const){
      const g=labGait(v,0,hip);
      expect(g.forward).toBeCloseTo(m,6);expect(g.rate).toBeCloseTo(1,6);
    }
    const mid=labGait((LAB_GAIT_SPEEDS.walk+LAB_GAIT_SPEEDS.jog)/2,0,hip);
    expect(mid.rate).toBeCloseTo(1,6);
    expect(mid.forward).toBeCloseTo((.32+.65)/2,6);
  });
  it("has no backward sprint: fast backward travel is a faster jog",()=>{
    const back=labGait(-6,0,hip);
    expect(back.forward).toBeCloseTo(-.65,6);
    expect(back.rate).toBeCloseTo(6/LAB_GAIT_SPEEDS.jog,6);
    // Backward walking is slower than forward walking (authored).
    expect(labGait(-LAB_GAIT_SPEEDS.walkBackward,0,hip).rate).toBeCloseTo(1,6);
  });
  it("sprints only where a sprint is authored: never with a backward part",()=>{
    // A sideways dash leaning back blends the backward-diagonal neighbour,
    // which has no sprint: it stays in the jog band.
    const dash=labGait(-.3,6,hip);
    expect(Math.hypot(dash.forward,dash.lateral)).toBeCloseTo(.65,6);
    // Straight sideways and forward-diagonal still sprint.
    expect(Math.hypot(labGait(0,7,hip).forward,labGait(0,7,hip).lateral)).toBeGreaterThan(.65);
    expect(Math.hypot(labGait(4,4,hip).forward,labGait(4,4,hip).lateral)).toBeGreaterThan(.65);
  });
  it("scales the authored speeds with the body's legs",()=>{
    const tall=labGait(LAB_GAIT_SPEEDS.walk*1.2,0,hip*1.2);
    expect(tall.rate).toBeCloseTo(1,6);expect(tall.forward).toBeCloseTo(.32,6);
  });
  it("travels with physical acceleration and arrives on time",()=>{
    expect(travel(0)).toBe(0);expect(travel(1)).toBeCloseTo(1,9);expect(travel(.5)).toBeCloseTo(.5,9);
    let peak=0;
    for(let i=1;i<=1000;i++)peak=Math.max(peak,(travel(i/1000)-travel((i-1)/1000))*1000);
    // Peak speed 1/(1-0.25) of the average, against 3x for the old dash.
    expect(peak).toBeLessThan(1.34);
    expect((travel(.01)-travel(0))*100).toBeLessThan(.1);
  });
});

describe("C6.6 R1 the clips' authored ground speeds",()=>{
  it("match LAB_GAIT_SPEEDS (planted feet measured on the default body)",()=>{
    const A="apps/web/public/anatomy/";
    const human=bindTemplateToSemanticRig(parseAnatomicalOBJ(readFileSync(A+"makehuman-base.obj","utf8"),{includeGroups:["body"]}),
      {rig:JSON.parse(readFileSync(A+"makehuman-default.mhskel","utf8")),weights:JSON.parse(readFileSync(A+"makehuman-default_weights.mhw","utf8"))});
    const pose=new StudioPosePreview({human,sourceJawOpeningRadians:0} as never);
    const g=human.spike.graph;
    const bone=(r:string)=>human.spike.bones.get(g.joints.find(j=>j.role===r)!.id)!;
    const L="assets/animations/library/locomotion/";
    pose.applyAnimationSamples([]);human.spike.character.root.updateWorldMatrix(true,true);
    expect(bone("hip_left").getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(LAB_GAIT_SPEEDS.hipHeight,2);
    const measure=(file:string)=>{
      const clip=JSON.parse(readFileSync(L+file+".clip.json","utf8")) as AnimationClipV1;
      const s=createAnimationSampler(clip,g);const N=240,dt=clip.durationSeconds/N;
      const tracks:Record<string,THREE.Vector3[]>={left:[],right:[]};
      for(let i=0;i<=N;i++){
        pose.applyAnimationSamples(s.sample(i*dt) as never);human.spike.character.root.updateWorldMatrix(true,true);
        for(const side of ["left","right"]){
          const a=bone("foot_"+side).getWorldPosition(new THREE.Vector3()),b=bone("toe_"+side).getWorldPosition(new THREE.Vector3());
          tracks[side]!.push(a.y<b.y?a:b);
        }
      }
      const v=new THREE.Vector3();let n=0;
      for(const t of Object.values(tracks)){
        const ground=Math.min(...t.map(p=>p.y));
        for(let i=1;i<t.length;i++)if(t[i]!.y-ground<.02&&t[i-1]!.y-ground<.02){
          v.add(new THREE.Vector3(t[i]!.x-t[i-1]!.x,0,t[i]!.z-t[i-1]!.z).divideScalar(dt));n++;
        }
      }
      return v.divideScalar(n).negate();
    };
    const walk=measure("base/human-kevin-walk"),jog=measure("base/human-kevin-run");
    const sprint=measure("directional/human-kevin-sprint-forward");
    const back=measure("directional/human-kevin-walk-backward");
    const right=measure("directional/human-kevin-walk-right");
    expect(walk.length()/LAB_GAIT_SPEEDS.walk).toBeCloseTo(1,1);
    expect(jog.length()/LAB_GAIT_SPEEDS.jog).toBeCloseTo(1,1);
    expect(back.length()/LAB_GAIT_SPEEDS.walkBackward).toBeCloseTo(1,1);
    // Sprint plants are short: the mean is within 15 %.
    expect(Math.abs(sprint.length()/LAB_GAIT_SPEEDS.sprint-1)).toBeLessThan(.15);
    // Directions: forward is +Z, the body's right is -X.
    expect(walk.z).toBeGreaterThan(0);expect(back.z).toBeLessThan(0);expect(right.x).toBeLessThan(0);
  });
});
