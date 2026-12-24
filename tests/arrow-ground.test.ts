import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {firstGroundContact} from "../apps/web/src/combat/ArrowGround";
import {ProjectileClashEffects} from "../apps/web/src/effects/ProjectileClashEffects";
import {createArena} from "../apps/web/src/world/arena";
import {ARENA_RISES,ARENA_STONES,arenaRelief} from "../apps/web/src/world/terrain";
import {CombatHitVolumes} from "../apps/web/src/combat/CombatHitVolumes";
import {createWarrior} from "../apps/web/src/actors/warrior";
import {createPreviewEncounter,PREVIEW_CATALOG} from "../apps/web/src/combat/preview-encounter";
import type {ProjectileTrajectory} from "../packages/combat/src/index";

const arena=createArena(119,"low",{relief:arenaRelief,stones:true});
const ground={height:(x:number,z:number)=>arena.groundHeight(x,z)};
/** A level shot along x at 43 m/s, `over` m above the ground's level. */
const shot=(x:number,z:number,over:number):ProjectileTrajectory=>({kind:"ballistic",startTick:0,
  origin:{x,y:over,z},velocity:{x:43,y:0,z:0},acceleration:{x:0,y:-9.81,z:0}});

describe("what stops an arrow",()=>{
  it("a stone does, at its near side; over its top it flies on",()=>{
    for(const s of ARENA_STONES){
      const met=firstGroundContact(shot(s.x-4,s.z,s.top-.1),0,200,ground)!;
      expect(Math.hypot(met.point.x-s.x,met.point.z-s.z)).toBeCloseTo(s.radius,2);
      expect(met.point.x).toBeLessThan(s.x);
      expect(firstGroundContact(shot(s.x-4,s.z,s.top+.5),0,200,ground)).toBeNull();
    }
  });
  it("the mound does, on the side it is shot at",()=>{
    const m=ARENA_RISES.mound,met=firstGroundContact(shot(m.x-4,m.z,.6),0,200,ground)!;
    expect(met.point.x).toBeLessThan(m.x);
    expect(met.point.y).toBeCloseTo(ground.height(met.point.x,met.point.z),2);
    expect(firstGroundContact(shot(m.x-4,m.z,1.5),0,200,ground)).toBeNull();
  });
  it("is the same however the flight is cut into frames",()=>{
    const s=ARENA_STONES[0],path=shot(s.x-4,s.z,.3),whole=firstGroundContact(path,0,200,ground)!;
    let cut=null;
    for(let t=0;t<200&&!cut;t+=16.7)cut=firstGroundContact(path,t,t+16.7,ground);
    expect(cut!.tick).toBeCloseTo(whole.tick,1);
  });
  it("the arrow drawn stops there, and does not stick in a stone",()=>{
    const s=ARENA_STONES[0];
    for(const lodges of [true,false]){
      const p=new ProjectileClashEffects(new THREE.Scene());
      p.ground=ground;p.onGround=()=>lodges;
      p.launchTrajectory("a",shot(s.x-4,s.z,.3),0);
      p.update(60);p.update(150);
      // It waits for the resolver, then is done.
      expect(p.poolState).toMatchObject({inUse:1,lodged:0});
      p.flyOn("a",160,{ground,center:new THREE.Vector3(),radius:12});p.update(176);
      expect(p.poolState.lodged).toBe(lodges?1:0);
      expect(p.poolState.inUse).toBe(lodges?1:0);
      p.dispose();
    }
  });
});
describe("the point under the marker",()=>{
  it("is under the marker, on a body and beside it",()=>{
    const rig=createWarrior("rakshasa"),volumes=new CombatHitVolumes(rig.root,createPreviewEncounter().actors.enemy!,PREVIEW_CATALOG);
    const center=volumes.worldCenter("torso").clone(),camera=new THREE.PerspectiveCamera(48,1.5,.05,100);
    camera.position.copy(center).add(new THREE.Vector3(1.5,.6,6));camera.lookAt(center);camera.updateMatrixWorld(true);
    for(const [x,y] of [[0,0],[.03,.05],[-.05,-.3],[.6,.2]] as const){
      const on=volumes.snapshotCameraAim(camera,x,y,center,36).toward.project(camera);
      expect(on.x).toBeCloseTo(x,5);expect(on.y).toBeCloseTo(y,5);
    }
    volumes.dispose();rig.dispose();
  });
});
