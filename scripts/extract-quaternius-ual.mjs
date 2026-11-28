/**
 * C6.5 source-data extraction for Quaternius UAL1 + UAL2 Standard (CC0).
 * Offline only: the public build never needs the large GLB/ZIP archives.
 *
 * Usage: node scripts/extract-quaternius-ual.mjs \
 *   --selection assets/animations/sources/ual-c65-selection-v1.json \
 *   --ual1 UAL1_Standard.glb --ual2 UAL2_Standard.glb --output out.json
 *
 * Both packs share one mannequin skeleton. The rest nodes and inverse-bind
 * matrices must be identical, so one source rig, one retarget profile and one
 * manifest per library folder serve every selected clip. Each clip keeps its
 * own pack provenance. The original C6.2 UAL1 extractor stays unchanged so
 * the committed UAL1 locomotion source remains reproducible.
 */
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {createHash} from "node:crypto";
import {dirname,resolve} from "node:path";

export const UAL_FAMILIES=Object.freeze({
  ual1:Object.freeze({
    origin:"https://quaternius.itch.io/universal-animation-library",
    revision:"ual1-standard-v1",
    archiveSha256:"cc73fc4e495b82958207316596317a3f40b9fa38065bde1027937452da537724",
    glbSha256:"69591853d817488edaa8fd9bf8fc1d821eaeaf789f8627b3cd23b41c4ed67997",
    sourceFilename:"Unreal-Godot/UAL1_Standard.glb",
  }),
  ual2:Object.freeze({
    origin:"https://quaternius.itch.io/universal-animation-library-2",
    revision:"ual2-standard-v1",
    archiveSha256:"4008ea208a604773a2b2177d965f0f5d3195498b5bf838c3f5785d68e95f2a68",
    glbSha256:"8cee20ab1bc55130092447e810e26df22dd2803eccc54f52137a7d54d7ab88a8",
    sourceFilename:"Unreal-Godot/UAL2_Standard.glb",
  }),
});

const flag=name=>{
  const i=process.argv.indexOf(name);
  if(i<0||!process.argv[i+1])throw new Error("Missing "+name);
  return process.argv[i+1];
};
const sha256=buffer=>createHash("sha256").update(buffer).digest("hex");

function parseGlb(bytes){
  if(bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2||
    bytes.readUInt32LE(8)!==bytes.length)throw new Error("Invalid glTF v2 binary");
  let at=12,gltf,bin;
  while(at<bytes.length){
    const length=bytes.readUInt32LE(at),type=bytes.readUInt32LE(at+4);
    if(type===0x4e4f534a)gltf=JSON.parse(bytes.subarray(at+8,at+8+length).toString("utf8"));
    else if(type===0x004e4942)bin=bytes.subarray(at+8,at+8+length);
    at+=8+length;
  }
  if(!gltf||!bin)throw new Error("Incomplete GLB chunks");
  if(gltf.accessors.some(a=>a.sparse))throw new Error("Sparse glTF accessors unsupported");
  const dimensions={SCALAR:1,VEC3:3,VEC4:4,MAT4:16};
  const accessor=index=>{
    const a=gltf.accessors[index],view=gltf.bufferViews[a?.bufferView];
    if(!a||!view||a.componentType!==5126||!(a.type in dimensions)||view.buffer!==0)
      throw new Error("Unexpected glTF accessor "+index);
    const n=dimensions[a.type],stride=view.byteStride??n*4;
    if(stride<n*4)throw new Error("Invalid accessor stride");
    const start=(view.byteOffset??0)+(a.byteOffset??0);
    const values=[];
    for(let i=0;i<a.count;i++){
      const vector=[];
      for(let k=0;k<n;k++){
        const p=start+i*stride+k*4;
        if(p+4>bin.length)throw new Error("Accessor out of bounds");
        const number=bin.readFloatLE(p);
        if(!Number.isFinite(number))throw new Error("Nonfinite source motion");
        vector.push(number);
      }
      values.push(n===1?vector[0]:vector);
    }
    return values;
  };
  const nodes=gltf.nodes.map((n,i)=>({
    name:n.name??"node_"+i,parent:null,
    translation:n.translation??[0,0,0],rotation:n.rotation??[0,0,0,1],scale:n.scale??[1,1,1],
  }));
  for(let i=0;i<gltf.nodes.length;i++)
    for(const child of gltf.nodes[i].children??[]){
      if(nodes[child].parent!==null)throw new Error("Multiple source parents");
      nodes[child].parent=i;
    }
  const skin=(gltf.skins??[]).find(s=>s.joints?.length>=60&&Number.isInteger(s.inverseBindMatrices));
  if(!skin)throw new Error("No glTF skin with inverse bind matrices");
  const inverses=accessor(skin.inverseBindMatrices);
  if(inverses.length!==skin.joints.length||inverses.some(m=>m.length!==16))
    throw new Error("Malformed source inverse bind matrices");
  const sourceSkin={jointNames:skin.joints.map(i=>{
    if(!Number.isSafeInteger(i)||!nodes[i])throw new Error("Invalid skin joint index");
    return nodes[i].name;
  }),inverseBindMatrices:inverses};
  return {gltf,accessor,nodes,sourceSkin};
}

function extractClip(parsed,animation){
  const {accessor,nodes}=parsed;
  const tracks={};
  let timesSeconds;
  for(const channel of animation.channels){
    const path=channel.target.path;
    if(path==="scale")continue;
    if(path!=="rotation"&&path!=="translation")throw new Error("Unexpected glTF track");
    const sampler=animation.samplers[channel.sampler];
    if(sampler.interpolation&&sampler.interpolation!=="LINEAR")
      throw new Error("Unsupported source interpolation "+animation.name);
    const times=accessor(sampler.input);
    const values=accessor(sampler.output);
    if(!timesSeconds)timesSeconds=times;
    else if(times.length!==timesSeconds.length||times.some((t,i)=>Math.abs(t-timesSeconds[i])>1e-5))
      throw new Error("Nonuniform source sampler times "+animation.name);
    const name=nodes[channel.target.node]?.name;
    if(!name||!values.length||values.length!==times.length)
      throw new Error("Bad source animation channel "+animation.name);
    tracks[name]??={};
    if(tracks[name][path])throw new Error("Duplicate source motion channel");
    tracks[name][path]=values;
  }
  if(!timesSeconds||timesSeconds[0]!==0)throw new Error("Source clip lacks t=0 "+animation.name);
  return {timesSeconds,tracks,durationSeconds:timesSeconds.at(-1)};
}

const selection=JSON.parse(await readFile(resolve(flag("--selection")),"utf8"));
if(selection.schemaVersion!==1||!Array.isArray(selection.clips)||!selection.clips.length)
  throw new Error("Invalid UAL clip selection");
const parsed={};
for(const family of Object.keys(UAL_FAMILIES)){
  const bytes=await readFile(resolve(flag("--"+family)));
  const actual=sha256(bytes);
  if(actual!==UAL_FAMILIES[family].glbSha256)
    throw new Error(family+" GLB hash "+actual+" does not match the pinned source");
  parsed[family]=parseGlb(bytes);
}
// One shared rig: identical rest nodes and inverse-bind matrices.
const same=JSON.stringify(parsed.ual1.nodes)===JSON.stringify(parsed.ual2.nodes)&&
  JSON.stringify(parsed.ual1.sourceSkin)===JSON.stringify(parsed.ual2.sourceSkin);
if(!same)throw new Error("UAL1 and UAL2 rest skeletons differ; one shared profile is invalid");

const ids=new Set();
const clips=[];
for(const entry of selection.clips){
  const {family,sourceName,id,folder,playback,root}=entry;
  if(!(family in UAL_FAMILIES)||!/^[a-z][a-z0-9-]{0,60}$/.test(id)||ids.has(id)||
    !["actions","locomotion/traversal"].includes(folder)||
    !["loop","once"].includes(playback)||root!=="trajectory")
    throw new Error("Invalid selection entry "+JSON.stringify(entry));
  ids.add(id);
  const animation=parsed[family].gltf.animations.find(a=>a.name===sourceName);
  if(!animation)throw new Error("Missing "+family+" animation "+sourceName);
  clips.push({id,sourceName,family,folder,playback,root,...extractClip(parsed[family],animation)});
}
const source={
  schemaVersion:1,
  creator:"Quaternius",license:"CC0-1.0",
  // The shared rig is taken from UAL1; every clip names its own pack below.
  origin:UAL_FAMILIES.ual1.origin,
  sourceArchiveSha256:UAL_FAMILIES.ual1.archiveSha256,
  sourceGlbSha256:UAL_FAMILIES.ual1.glbSha256,
  sourceFilename:UAL_FAMILIES.ual1.sourceFilename,
  families:UAL_FAMILIES,
  importer:"scripts/extract-quaternius-ual.mjs@1",
  selectionSha256:sha256(await readFile(resolve(flag("--selection")))),
  nodes:parsed.ual1.nodes,clips,sourceSkin:parsed.ual1.sourceSkin,
};
const output=resolve(flag("--output"));
await mkdir(dirname(output),{recursive:true});
// Source values are float32. Nine significant digits round-trip every float32
// exactly, so this is lossless and keeps the committed JSON compact.
const float32=value=>Number(Math.fround(value).toPrecision(9));
const text=JSON.stringify(source,(key,value)=>
  typeof value==="number"&&!Number.isInteger(value)?float32(value):value)+"\n";
await writeFile(output,text);
console.log(JSON.stringify({clips:clips.length,bytes:Buffer.byteLength(text),
  byFolder:Object.fromEntries(["actions","locomotion/traversal"].map(f=>[f,clips.filter(c=>c.folder===f).length]))}));
