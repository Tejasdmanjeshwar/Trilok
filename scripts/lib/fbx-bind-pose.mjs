/**
 * The bind pose (global matrices by model name) of a binary FBX, read from
 * its "Pose" node of type BindPose. Owner (20 Dec): the RPG Character pack's
 * animation files carry no bind pose (each file's node transforms are its
 * own first frame), and its model is FBX 6.1, which three's FBXLoader does
 * not read; the rest every clip is retargeted from comes from here.
 * 32-bit node records only (FBX before 7.5). Reads, never writes.
 */
import {inflateSync} from "node:zlib";

export function readFbxBindPose(bytes){
  const b=Buffer.from(bytes);
  if(b.subarray(0,21).toString("binary")!=="Kaydara FBX Binary  \0")throw Error("Not a binary FBX");
  const version=b.readUInt32LE(23);
  if(version>=7500)throw Error("readFbxBindPose reads FBX before 7.5 (got "+version+")");
  const props=(o,n)=>{
    const out=[];
    for(let i=0;i<n;i++){
      const t=String.fromCharCode(b[o]);o+=1;
      if(t==="S"||t==="R"){const l=b.readUInt32LE(o);out.push(b.subarray(o+4,o+4+l));o+=4+l;}
      else if(t==="L"){out.push(Number(b.readBigInt64LE(o)));o+=8;}
      else if(t==="I"){out.push(b.readInt32LE(o));o+=4;}
      else if(t==="D"){out.push(b.readDoubleLE(o));o+=8;}
      else if(t==="F"){out.push(b.readFloatLE(o));o+=4;}
      else if(t==="Y"){out.push(b.readInt16LE(o));o+=2;}
      else if(t==="C"||t==="B"){out.push(b[o]);o+=1;}
      else if("fdlib".includes(t)){
        const count=b.readUInt32LE(o),encoding=b.readUInt32LE(o+4),length=b.readUInt32LE(o+8);o+=12;
        let raw=b.subarray(o,o+length);o+=length;
        if(encoding===1)raw=inflateSync(raw);
        const size={f:4,d:8,l:8,i:4,b:1}[t];
        if(raw.length!==count*size)throw Error("Bad FBX array");
        out.push(Array.from({length:count},(_,k)=>t==="d"?raw.readDoubleLE(k*8):t==="f"?raw.readFloatLE(k*4):
          t==="i"?raw.readInt32LE(k*4):t==="l"?Number(raw.readBigInt64LE(k*8)):raw[k]));
      }else throw Error("Unknown FBX property type "+t);
    }
    return out;
  };
  const node=o=>{
    const end=b.readUInt32LE(o),n=b.readUInt32LE(o+4),length=b.readUInt32LE(o+8),nameLength=b[o+12];
    if(end===0)return {node:null,next:o+13};
    if(end<=o||end>b.length)throw Error("Invalid FBX node bounds");
    const name=b.toString("latin1",o+13,o+13+nameLength);
    const start=o+13+nameLength;
    const p=props(start,n);
    const kids=[];let c=start+length;
    while(c<end-13){const r=node(c);if(!r.node)break;kids.push(r.node);c=r.next;}
    return {node:{name,props:p,kids},next:end};
  };
  const top=[];
  for(let o=27;o<b.length-200;){const r=node(o);if(!r.node)break;top.push(r.node);o=r.next;}
  const found=[];
  const walk=n=>{if(n.name==="Pose"&&n.kids.some(k=>k.name==="Type"&&String(k.props[0])==="BindPose"))found.push(n);n.kids.forEach(walk);};
  top.forEach(walk);
  if(!found.length)throw Error("No bind pose in the FBX");
  const pose=new Map();
  for(const p of found)for(const k of p.kids){
    if(k.name!=="PoseNode")continue;
    const ref=k.kids.find(x=>x.name==="Node")?.props[0];
    let matrix=k.kids.find(x=>x.name==="Matrix")?.props;
    if(matrix?.length===1&&Array.isArray(matrix[0]))matrix=matrix[0];
    if(ref===undefined||!matrix||matrix.length!==16)throw Error("Bad bind pose node");
    // FBX 6.1 names the node ("B_Pelvis\0\x01Model"); 7.x gives its id.
    const name=Buffer.isBuffer(ref)?ref.toString("latin1").split("\0")[0].replace(/^Model::/,""):String(ref);
    if(!pose.has(name))pose.set(name,matrix);
  }
  return {version,pose};
}
