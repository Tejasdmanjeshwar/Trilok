import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import {bindTemplateToSemanticRig,parseAnatomicalOBJ} from
  "../apps/web/src/characters/geometry/AnatomicalTemplate";
import {MakeHumanBodyController,bodyTargetFactors,decodeBodyTargetBinary,PINNED_BODY_REVISION,
  type BodyAtlas,type BodyTarget} from "../apps/web/src/characters/geometry/MakeHumanBodyTargets";
import type {SourceRig,SourceWeights} from "../apps/web/src/characters/geometry/OfficialHumanRig";
import {LAB_PLAYER_LOOK,rollLabOpponent} from "../apps/web/src/actors/LabOpponents";

/** C6.6 loading: a Lab fighter downloads only the body targets its recipe
 * uses, from per-target binary files; the body must come out identical. */
const dir="apps/web/public/anatomy/";
const atlas=JSON.parse(readFileSync("assets/cache/makehuman-body-v1.json","utf8")) as BodyAtlas;
const index=JSON.parse(readFileSync(dir+"makehuman-body-v1-bin.json","utf8")) as
  {revision:string;sourceManifestHash:string;targets:{id:string;file:string;rows:number;sha256:string}[]};
const fromBinary=(id:string):BodyTarget=>{
  const entry=index.targets.find(t=>t.id===id)!;
  const raw=gunzipSync(readFileSync(dir+"makehuman-body-v1-bin/"+entry.file));
  expect(createHash("sha256").update(raw).digest("hex")).toBe(entry.sha256);
  const buffer=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength) as ArrayBuffer;
  return decodeBodyTargetBinary(id,buffer);
};
const human=()=>bindTemplateToSemanticRig(
  parseAnatomicalOBJ(readFileSync(dir+"makehuman-base.obj","utf8"),{includeGroups:["body"]}),
  {rig:JSON.parse(readFileSync(dir+"makehuman-default.mhskel","utf8")) as SourceRig,
   weights:JSON.parse(readFileSync(dir+"makehuman-default_weights.mhw","utf8")) as SourceWeights});

describe("C6.6 per-target body files",()=>{
  it("decode exactly to the atlas rows",()=>{
    expect(index.targets.length).toBe(846);
    expect(index.revision).toBe(PINNED_BODY_REVISION);
    const rows=new Map(atlas.payload.targets.map(t=>[t.id,t.rows]));
    for(const entry of index.targets.filter((_,i)=>i%9===0)){
      const decoded=fromBinary(entry.id);
      expect(Array.from(decoded.rows),entry.id).toEqual(Array.from(rows.get(entry.id)!));
    }
  });
  it("a fighter needs well under a tenth of the atlas",()=>{
    for(const look of [LAB_PLAYER_LOOK,...Array.from({length:30},(_,i)=>rollLabOpponent(i+1))]){
      const ids=[...bodyTargetFactors(look.body).keys()];
      expect(ids.length,look.label).toBeLessThan(100);
      for(const id of ids)expect(index.targets.some(t=>t.id===id),id).toBe(true);
    }
  });
  it("builds the same body from the subset as from the whole atlas",()=>{
    const look=rollLabOpponent(7);
    const ids=[...bodyTargetFactors(look.body).keys()];
    const a=human(),b=human();
    const full=new MakeHumanBodyController(a,atlas);
    const part=new MakeHumanBodyController(b,{subset:true,revision:index.revision,
      sourceManifestHash:index.sourceManifestHash,targets:ids.map(fromBinary)});
    try{full.apply(look.body);part.apply(look.body);}finally{full.dispose();part.dispose();}
    const pa=a.mesh.geometry.getAttribute("position").array,pb=b.mesh.geometry.getAttribute("position").array;
    expect(pb.length).toBe(pa.length);
    let worst=0;
    for(let i=0;i<pa.length;i++)worst=Math.max(worst,Math.abs(pa[i]!-pb[i]!));
    expect(worst).toBe(0);
    a.dispose();b.dispose();
  });
});
