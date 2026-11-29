import {describe,expect,it} from "vitest";
import {createAnatomyPreset,validateAnimationClip} from "../packages/character-core/src/index";
import {STUDIO_ANIMATIONS,isFullBodyStudioAnimation,loadBakedStudioAnimation}
  from "../apps/web/src/studio/StudioAnimationLibrary";
import {catalogEntry} from "../apps/web/src/studio/StudioAnimationCatalog";
import {optionCategory} from "../apps/web/src/studio/StudioPoseWorkspace";
import {STUDIO_TRAJECTORY_BOUND_HIP_RATIO,STUDIO_TRAJECTORY_MIN_BOUND_METERS,
  hasStudioTrajectory,studioTrajectoryOffset} from "../apps/web/src/studio/StudioRootTrajectory";
import {createSkinningSpike} from "../apps/web/src/characters/geometry/SkinningSpike";
import {restHipHeightMeters} from "../apps/web/src/studio/StudioFootGrounding";
import actions from "../assets/animations/library/actions/manifest.json";
import traversal from "../assets/animations/library/locomotion/traversal/manifest.json";

const graph=createAnatomyPreset({archetype:"human"});
const ids=[...actions.entries,...traversal.entries].map(e=>e.id);
const sampleTimes=(duration:number)=>Array.from({length:31},(_,i)=>duration*i/30);

describe("C6.5 full-body action clips in the Studio",()=>{
  it("lists all 41 baked clips in the base picker with a catalog category",()=>{
    expect(ids).toHaveLength(41);
    const listed=new Set(STUDIO_ANIMATIONS.map(a=>a.id));
    for(const id of ids){
      expect(listed.has(id),id).toBe(true);
      expect(isFullBodyStudioAnimation(id),id).toBe(true);
      expect(optionCategory(id),id).toBe(catalogEntry(id)!.category);
    }
    // Movement transitions stays last; older clips are not full-body.
    expect(STUDIO_ANIMATIONS.at(-1)?.id).toBe("locomotion-preview");
    expect(isFullBodyStudioAnimation("human-kevin-idle")).toBe(false);
    expect(isFullBodyStudioAnimation(null)).toBe(false);
  });
  it("keeps the pelvis locked and carries a rest-relative hip path",()=>{
    for(const id of ids){
      const clip=loadBakedStudioAnimation(id,graph);
      validateAnimationClip(clip,graph);
      expect(clip.rootMotion,id).toBe("locked");
      expect(clip.tracks.some(t=>t.channel==="translation"),id).toBe(false);
      expect(hasStudioTrajectory(clip),id).toBe(true);
      const entry=[...actions.entries,...traversal.entries].find(e=>e.id===id)!;
      expect(clip.rootTrajectory!.behavior,id).toBe(entry.playback==="loop"?"loop":"one_shot");
    }
  });
  it("lowers a crouch from the first frame and scales the offset with leg length",()=>{
    const crouch=loadBakedStudioAnimation("ual1-crouch-idle-loop",graph);
    const source=crouch.rootTrajectory!.sourceHipHeightMeters!;
    const atSource=studioTrajectoryOffset(crouch,0,source);
    // Starts crouched: about half a metre below standing, not at zero.
    expect(atSource.offset[1]).toBeLessThan(-.4);
    expect(atSource.offset[2]).toBe(0);
    const tall=studioTrajectoryOffset(crouch,0,source*1.5);
    expect(tall.offset[1]).toBeCloseTo(atSource.offset[1]*1.5,6);
  });
  it("drops forward travel and stays inside the visual bound on every body",()=>{
    for(const id of ids){
      const clip=loadBakedStudioAnimation(id,graph);
      const source=clip.rootTrajectory!.sourceHipHeightMeters!;
      for(const hip of [source*.8,source,source*1.5]){
        const bound=Math.max(STUDIO_TRAJECTORY_MIN_BOUND_METERS,
          STUDIO_TRAJECTORY_BOUND_HIP_RATIO*hip);
        for(const t of sampleTimes(clip.durationSeconds)){
          const {offset}=studioTrajectoryOffset(clip,t,hip);
          expect(offset[2]).toBe(0);
          expect(Math.hypot(offset[0],offset[1]),id).toBeLessThanOrEqual(bound+1e-9);
        }
      }
    }
  });
  it("measures a plausible rest hip height on the default body",()=>{
    const spike=createSkinningSpike();
    try{
      const hip=restHipHeightMeters(spike);
      expect(hip).toBeGreaterThan(.6);
      expect(hip).toBeLessThan(1.4);
    }finally{spike.dispose();}
  });
  it("ignores clips without a C6.5 hip path",()=>{
    const idle=loadBakedStudioAnimation("human-kevin-idle",graph);
    expect(hasStudioTrajectory(idle)).toBe(false);
    expect(studioTrajectoryOffset(idle,0,1).offset).toEqual([0,0,0]);
  });
});
