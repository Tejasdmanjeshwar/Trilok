import {describe,expect,it} from "vitest";
import {createAnatomyPreset,sampleAnimationRootTrajectory,sampleAnimationTrack,validateAnimationClip,
  type Quat} from "../packages/character-core/src/index";
import {RELEASE_AFTER_ID,RELEASE_ID,RELEASE_MATCH_SECONDS,loadBakedStudioAnimation}
  from "../apps/web/src/studio/StudioAnimationLibrary";
import {matchClipStart} from "../apps/web/src/studio/StudioPoseMatch";
import {studioTrajectoryOffset} from "../apps/web/src/studio/StudioRootTrajectory";
import kevinRelease from "../assets/animations/library/combat-actions/archer-bow-shot-release.clip.json";

const graph=createAnatomyPreset({archetype:"human"});
const angle=(a:Quat,b:Quat)=>2*Math.acos(Math.min(1,Math.abs(a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3])))*180/Math.PI;

describe("Bow · release starts where Bow · arrow from quiver ends",()=>{
  const release=loadBakedStudioAnimation(RELEASE_ID,graph);
  const from=loadBakedStudioAnimation(RELEASE_AFTER_ID,graph);
  const authored=kevinRelease as unknown as typeof release;
  it("is valid and keeps the authored length and markers' clip",()=>{
    validateAnimationClip(release,graph);
    expect(release.durationSeconds).toBe(authored.durationSeconds);
  });
  it("starts at the end pose of arrow from quiver, joint for joint",()=>{
    for(const track of release.tracks){
      if(track.channel!=="rotation")continue;
      const source=from.tracks.find(t=>t.jointId===track.jointId&&t.channel==="rotation")!;
      expect(angle(sampleAnimationTrack(track,0) as Quat,sampleAnimationTrack(source,from.durationSeconds) as Quat),
        track.jointId).toBeLessThan(.01);
    }
  });
  it("is Kevin's authored release once matched",()=>{
    for(const track of release.tracks){
      if(track.channel!=="rotation")continue;
      const own=authored.tracks.find(t=>t.jointId===track.jointId&&t.channel==="rotation")!;
      for(const t of [RELEASE_MATCH_SECONDS,authored.durationSeconds*.7,authored.durationSeconds])
        expect(angle(sampleAnimationTrack(track,t) as Quat,sampleAnimationTrack(own,t) as Quat),
          track.jointId+" @"+t).toBeLessThan(.01);
    }
  });
  it("moves smoothly over the match (no joint jumps more than 12° in a 60 Hz step)",()=>{
    for(const track of release.tracks){
      if(track.channel!=="rotation")continue;
      for(let t=0;t<RELEASE_MATCH_SECONDS;t+=1/60){
        const a=sampleAnimationTrack(track,t) as Quat,b=sampleAnimationTrack(track,t+1/60) as Quat;
        const own=authored.tracks.find(x=>x.jointId===track.jointId&&x.channel==="rotation")!;
        const authoredStep=angle(sampleAnimationTrack(own,t) as Quat,sampleAnimationTrack(own,t+1/60) as Quat);
        expect(angle(a,b),track.jointId+" @"+t.toFixed(3)).toBeLessThan(Math.max(12,authoredStep+6));
      }
    }
  });
  it("keeps the hips where arrow from quiver leaves them",()=>{
    for(const hip of [.9,1.1]){
      const a=studioTrajectoryOffset(from,from.durationSeconds,hip).offset;
      const b=studioTrajectoryOffset(release,0,hip).offset;
      expect(Math.hypot(a[0]-b[0],a[1]-b[1])).toBeLessThan(1e-6);
      const late=studioTrajectoryOffset(release,release.durationSeconds,hip).offset;
      const own=studioTrajectoryOffset(authored,authored.durationSeconds,hip).offset;
      expect(Math.hypot(late[0]-own[0],late[1]-own[1])).toBeLessThan(1e-6);
    }
    expect(sampleAnimationRootTrajectory(release,0)!.positionMeters).toEqual([0,0,0]);
  });
  it("rejects a match longer than the clip",()=>{
    expect(()=>matchClipStart(authored,from,authored.durationSeconds+1)).toThrow();
  });
});
