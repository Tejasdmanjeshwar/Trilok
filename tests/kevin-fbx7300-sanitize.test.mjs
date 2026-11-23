import {describe,it,expect} from "vitest";
import {detachUnboundKevinFbx7300LayerCurves}
  from "../scripts/lib/kevin-fbx7300-sanitize.mjs";

const header=Buffer.concat([
  Buffer.from("Kaydara FBX Binary  \0\x1a\0","binary"),
  Buffer.from([0x84,0x1c,0,0]), // binary FBX 7300
]);
const propLong=x=>{
  const b=Buffer.alloc(9);b[0]=76;b.writeBigInt64LE(BigInt(x),1);return b;
};
const propString=x=>{
  const s=Buffer.from(x);
  const b=Buffer.alloc(5);b[0]=83;b.writeUInt32LE(s.length,1);
  return Buffer.concat([b,s]);
};
function node(name,props,children,offset){
  const title=Buffer.from(name),data=Buffer.concat(props);
  const content=[];let next=offset+13+title.length+data.length;
  for(const child of children){
    const entry=node(child.name,child.props,child.children??[],next);
    content.push(entry);next+=entry.length;
  }
  if(children.length)content.push(Buffer.alloc(13));
  const bytes=Buffer.concat([Buffer.alloc(13),title,data,...content]);
  bytes.writeUInt32LE(offset+bytes.length,0);
  bytes.writeUInt32LE(props.length,4);
  bytes.writeUInt32LE(data.length,8);
  bytes.writeUInt8(title.length,12);
  return bytes;
}
function example(){
  const curveIds=Array.from({length:51},(_,i)=>100+i);
  const objects={name:"Objects",props:[],children:[
    {name:"AnimationLayer",props:[propLong(1)]},
    ...curveIds.map(id=>({name:"AnimationCurveNode",props:[propLong(id)]})),
  ]};
  const connections={name:"Connections",props:[],children:[
    ...curveIds.map(id=>({name:"C",props:[
      propString("OO"),propLong(id),propLong(1)]})),
    // Exactly one genuine model-bound curve must survive untouched.
    {name:"C",props:[
      propString("OP"),propLong(curveIds[0]),propLong(999),
      propString("Lcl Rotation")]},
  ]};
  const a=node(objects.name,objects.props,objects.children,header.length);
  const b=node(connections.name,connections.props,connections.children,
    header.length+a.length);
  return Buffer.concat([header,a,b,Buffer.alloc(13)]);
}
describe("Kevin FBX 7300 source-only curve compatibility",()=>{
  it("detaches only model-unbound layer links and preserves original bytes",()=>{
    const original=example(),snapshot=Buffer.from(original);
    const result=detachUnboundKevinFbx7300LayerCurves(original);
    expect(result.totalCurveNodes).toBe(51);
    expect(result.detachedUnboundCurveNodes).toBe(50);
    expect(original.equals(snapshot)).toBe(true);
    expect(result.bytes.length).toBe(original.length);
    expect([...result.bytes].filter((n,i)=>n!==original[i])).toHaveLength(50);
  });
  it("fails closed for unsupported or already-processed source",()=>{
    const original=example();
    const altered=Buffer.from(original);
    altered.writeUInt32LE(7700,23);
    expect(()=>detachUnboundKevinFbx7300LayerCurves(altered))
      .toThrow(/7300/);
    const once=detachUnboundKevinFbx7300LayerCurves(original);
    expect(()=>detachUnboundKevinFbx7300LayerCurves(once.bytes))
      .toThrow(/unbound/);
  });
});
