import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {describe,expect,it} from "vitest";
import {ANIMAL_USES,STUDIO_ANIMALS,clipsForUse,type AnimalUse}
  from "../apps/web/src/studio/StudioAnimalCatalog";

interface Gltf {
  asset:{copyright?:string};
  animations:{name:string;channels:{sampler:number;target:{node:number;path:string}}[];
    samplers:{output:number}[]}[];
  accessors:{count:number;bufferView:number;byteOffset?:number;min?:number[];max?:number[]}[];
  bufferViews:{byteOffset?:number}[];
  meshes:{primitives:{attributes:Record<string,number>}[]}[];
}
function readGlb(id:string):{bytes:Buffer;json:Gltf;bin:Buffer} {
  const bytes=readFileSync("assets/animals/"+id+".glb");
  const length=bytes.readUInt32LE(12);
  return {bytes,json:JSON.parse(bytes.subarray(20,20+length).toString("utf8")) as Gltf,
    bin:bytes.subarray(28+length)};
}
describe("Studio animals",()=>{
  for(const animal of STUDIO_ANIMALS)describe(animal.label,()=>{
    const {bytes,json,bin}=readGlb(animal.id);
    it("lists every clip in the model exactly once",()=>{
      expect(animal.clips.map(c=>c.name).sort()).toEqual(json.animations.map(a=>a.name).sort());
    });
    it("has clips for ride, battle and war",()=>{
      for(const use of Object.keys(ANIMAL_USES) as AnimalUse[])
        expect(clipsForUse(animal,use).length,use).toBeGreaterThan(0);
    });
    it("stands on the floor at its stated real height",()=>{
      const position=json.accessors[json.meshes[0]!.primitives[0]!.attributes.POSITION!]!;
      expect(position.min![1]).toBeCloseTo(0,3);
      expect(position.max![1]).toBeCloseTo(animal.heightMeters,2);
    });
    it("loops only clips that return to their start without travelling",()=>{
      for(const clip of animal.clips.filter(c=>c.loop)){
        const source=json.animations.find(a=>a.name===clip.name)!;
        const channel=source.channels.find(c=>c.target.path==="translation")!;
        const accessor=json.accessors[source.samplers[channel.sampler]!.output]!;
        const start=(json.bufferViews[accessor.bufferView]!.byteOffset??0)+(accessor.byteOffset??0);
        for(let axis=0;axis<3;axis++)
          expect(bin.readFloatLE(start+(accessor.count-1)*12+axis*4),clip.name)
            .toBeCloseTo(bin.readFloatLE(start+axis*4),2);
      }
    });
    it("records its license and exact file in the notices",()=>{
      expect(json.asset.copyright).toMatch(/CC0/);
      expect(readFileSync("THIRD_PARTY_NOTICES.md","utf8"))
        .toContain(createHash("sha256").update(bytes).digest("hex"));
    });
  });
});
