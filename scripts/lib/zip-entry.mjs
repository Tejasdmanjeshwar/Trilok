/**
 * Minimal read-only ZIP access for the private Kevin bakers (stored or
 * deflate entries only). Entry names are literal, never glob patterns:
 * Kevin "[RM]" folders contain brackets. Replaces the earlier python3
 * zipfile one-liners so bakes run on machines without Python.
 */
import {readFileSync} from "node:fs";
import {inflateRawSync} from "node:zlib";

const cache=new Map();
function centralDirectory(archivePath){
  let entry=cache.get(archivePath);
  if(entry)return entry;
  const archive=readFileSync(archivePath);
  let eocd=-1;
  for(let i=archive.length-22;i>=Math.max(0,archive.length-22-65535);i--)
    if(archive.readUInt32LE(i)===0x06054b50){eocd=i;break;}
  if(eocd<0)throw Error("Zip end-of-central-directory record not found: "+archivePath);
  const count=archive.readUInt16LE(eocd+10);
  let p=archive.readUInt32LE(eocd+16);
  const entries=new Map();
  for(let n=0;n<count;n++){
    if(archive.readUInt32LE(p)!==0x02014b50)throw Error("Bad zip central directory entry");
    const method=archive.readUInt16LE(p+10);
    const compressed=archive.readUInt32LE(p+20),size=archive.readUInt32LE(p+24);
    const nameLength=archive.readUInt16LE(p+28),extra=archive.readUInt16LE(p+30);
    const comment=archive.readUInt16LE(p+32),local=archive.readUInt32LE(p+42);
    const name=archive.subarray(p+46,p+46+nameLength).toString("utf8");
    p+=46+nameLength+extra+comment;
    entries.set(name,{method,compressed,size,local});
  }
  entry={archive,entries};
  cache.set(archivePath,entry);
  return entry;
}
/** File (non-directory) entry names, in central-directory order. */
export function listZipEntries(archivePath){
  return [...centralDirectory(archivePath).entries.keys()].filter(n=>!n.endsWith("/"));
}
/** Bytes of one literal entry name; rejects absolute/parent paths and oversize entries. */
export function readZipEntry(archivePath,name,maxBytes=32*1024*1024){
  if(name.startsWith("/")||name.split("/").includes(".."))throw Error("Unsafe zip entry "+name);
  const {archive,entries}=centralDirectory(archivePath);
  const e=entries.get(name);
  if(!e)throw Error("Missing zip entry "+name);
  if(e.size>=maxBytes)throw Error("Zip entry too large "+name);
  if(e.method!==0&&e.method!==8)throw Error(`Unsupported zip method ${e.method} for ${name}`);
  const start=e.local+30+archive.readUInt16LE(e.local+26)+archive.readUInt16LE(e.local+28);
  const raw=archive.subarray(start,start+e.compressed);
  const data=e.method===8?inflateRawSync(raw):Buffer.from(raw);
  if(data.length!==e.size)throw Error("Zip entry size mismatch "+name);
  return data;
}
