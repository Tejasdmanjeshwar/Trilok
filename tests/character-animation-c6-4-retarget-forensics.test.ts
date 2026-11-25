import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";

/** Verify the BONE calibration evidence preserved in game-integrated assets,
 * without pretending that successful quaternion math proves rendered contact.
 * No owner ZIP, FBX, second skeleton or independent animation is published. */
const dir="assets/animations/studio-v1/kevin/c64";
type Quaternion=readonly [number,number,number,number];
interface Calibration {
  sourceId:string;targetId:string;
  sourceRestWorldRotation:Quaternion;
  sourceAnatomicalFrameWorld:Quaternion;
  targetAnatomicalFrameWorld:Quaternion;
  frameConversion:Quaternion;
}
interface Profile {
  sourceRigSha256:string;targetRigSha256:string;
  calibrations:Calibration[];
}
const read=<T>(file:string):T=>JSON.parse(readFileSync(dir+"/"+file,"utf8")) as T;
const angle=(a:Quaternion,b:Quaternion)=>{
  const dot=Math.abs(a.reduce((sum,value,i)=>sum+value*b[i]!,0));
  return 2*Math.acos(Math.min(1,Math.max(-1,dot)));
};
const families=["kevin-free-melee-2","kevin-free-archer-2"] as const;
describe("C6.4 audited source-family retarget calibration",()=>{
  it("keeps shared source-to-MakeHuman anatomical frames across FBX 7700/7300",()=>{
    const melee=read<Profile>(families[0]+".profile.json");
    const other=read<Profile>(families[1]+".profile.json");
    expect(melee.calibrations).toHaveLength(49);
    expect(other.calibrations).toHaveLength(49);
    // Source rig fingerprints may differ because 7700 uses a distinct
    // B-root parent; their corresponding ANATOMICAL frames must not.
    expect(melee.sourceRigSha256).not.toBe(other.sourceRigSha256);
    expect(melee.targetRigSha256).toBe(other.targetRigSha256);
    const byTarget=new Map(other.calibrations.map(c=>[c.targetId,c]));
    for(const c of melee.calibrations){
      const peer=byTarget.get(c.targetId);
      expect(peer?.sourceId).toBe(c.sourceId);
      if(!peer)continue;
      for(const field of ["sourceRestWorldRotation",
        "sourceAnatomicalFrameWorld","targetAnatomicalFrameWorld",
        "frameConversion"] as const)
        expect(angle(c[field],peer[field]),c.sourceId+"/"+field).toBeLessThan(1e-5);
    }
  });
  it("preserves all 23 immutable baked clip hashes, 49 channels and legal local quaternions",()=>{
    const manifest=read<{
      families:{entries:{id:string;bakeSha256:string}[]}[];
    }>("manifest.json");
    const entries=manifest.families.flatMap(f=>f.entries);
    expect(entries).toHaveLength(23);
    for(const entry of entries){
      const raw=readFileSync(dir+"/"+entry.id+".clip.json");
      expect(createHash("sha256").update(raw).digest("hex")).toBe(entry.bakeSha256);
      const clip=JSON.parse(raw.toString("utf8")) as {
        rootMotion:string;
        rig:{rootJointId:string};
        tracks:{jointId:string;channel:string;timesSeconds:number[];
          values:Quaternion[]|number[][]}[];
      };
      const rotations=clip.tracks.filter(t=>t.channel==="rotation");
      const translations=clip.tracks.filter(t=>t.channel==="translation");
      expect(rotations).toHaveLength(49);
      expect(new Set(rotations.map(t=>t.jointId)).size).toBe(49);
      expect(translations.length).toBeLessThanOrEqual(1);
      expect(clip.rootMotion).toBe(translations.length?"visual_only":"locked");
      if(translations.length){
        expect(translations[0]!.jointId).toBe(clip.rig.rootJointId);
        for(const offset of translations[0]!.values as number[][])
          expect(Math.hypot(...offset)).toBeLessThanOrEqual(.25+1e-8);
      }
      for(const track of rotations){
        expect(track.values).toHaveLength(track.timesSeconds.length);
        for(let i=0;i<track.values.length;i++){
          const q=track.values[i]!;
          expect(q.every(Number.isFinite)).toBe(true);
          expect(Math.abs(Math.hypot(...q)-1)).toBeLessThan(1e-5);
          if(i>0){
            // FBX quaternion-sign discontinuities are corrected by the
            // authoritative bake. No arbitrary anatomically valid motion
            // magnitude is removed to make this pass.
            const prior=track.values[i-1]!;
            expect(q.reduce((sum,v,j)=>sum+v*prior[j]!,0))
              .toBeGreaterThanOrEqual(-1e-7);
          }
        }
      }
    }
  });
});
