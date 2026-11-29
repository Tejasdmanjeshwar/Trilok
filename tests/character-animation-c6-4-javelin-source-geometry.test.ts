import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {FBXLoader} from "three/addons/loaders/FBXLoader.js";
import {readFileSync} from "node:fs";
import {inflateRawSync} from "node:zlib";

/** Read every entry whose name matches from a plain zip archive (stored or deflate). */
function readZipEntries(archive:Buffer,match:(name:string)=>boolean):{name:string,data:Buffer}[]{
  let eocd=-1;
  for(let i=archive.length-22;i>=Math.max(0,archive.length-22-65535);i--)
    if(archive.readUInt32LE(i)===0x06054b50){eocd=i;break;}
  if(eocd<0)throw Error("Zip end-of-central-directory record not found");
  const count=archive.readUInt16LE(eocd+10);
  let p=archive.readUInt32LE(eocd+16);
  const hits:{name:string,data:Buffer}[]=[];
  for(let n=0;n<count;n++){
    if(archive.readUInt32LE(p)!==0x02014b50)throw Error("Bad zip central directory entry");
    const method=archive.readUInt16LE(p+10),compressed=archive.readUInt32LE(p+20);
    const nameLength=archive.readUInt16LE(p+28),extra=archive.readUInt16LE(p+30),comment=archive.readUInt16LE(p+32);
    const local=archive.readUInt32LE(p+42);
    const name=archive.subarray(p+46,p+46+nameLength).toString("utf8");
    p+=46+nameLength+extra+comment;
    if(!match(name))continue;
    const start=local+30+archive.readUInt16LE(local+26)+archive.readUInt16LE(local+28);
    const raw=archive.subarray(start,start+compressed);
    if(method!==0&&method!==8)throw Error(`Unsupported zip method ${method} for ${name}`);
    hits.push({name,data:method===8?inflateRawSync(raw):Buffer.from(raw)});
  }
  return hits;
}

/**
 * Source-only diagnostic: inspect the actual Human_Javelin FBX model from
 * the owner-supplied throwing archive. This deliberately does not infer the
 * blade end from the hand helper or from the procedural Studio prop.
 */
describe("C6.4 original Kevin javelin model geometry",()=>{
  it("reports the source model pivot, mesh bounds and blade-end cross sections",()=>{
    const archive=readFileSync("assets/Human Throwing Animations FREE.zip");
    const hits=readZipEntries(archive,name=>{
      const lower=name.toLowerCase();
      return lower.endsWith("/human_javelin.fbx")||lower==="human_javelin.fbx";
    });
    const [hit]=hits;
    if(hits.length!==1||!hit)
      throw Error("Expected exactly one Human_Javelin.fbx, found: "+JSON.stringify(hits.map(h=>h.name)));
    // A plain ArrayBuffer copy for FBXLoader (Buffer.buffer may be a shared pool).
    const fbx=new Uint8Array(hit.data);
    // FBXLoader creates image elements for referenced textures even though
    // this source-only diagnostic never renders them. Supply the smallest
    // inert image-element shim so geometry parsing remains Node-compatible.
    const previousDocument=globalThis.document;
    Object.defineProperty(globalThis,"document",{configurable:true,value:{
      createElementNS:()=>({
        addEventListener:()=>{},removeEventListener:()=>{},
        set src(_value:string){},
      }),
    }});
    let scene:THREE.Group;
    try{
      scene=new FBXLoader().parse(fbx.buffer,"");
    }finally{
      if(previousDocument===undefined)delete (globalThis as {document?:Document}).document;
      else Object.defineProperty(globalThis,"document",{configurable:true,value:previousDocument});
    }
    scene.updateMatrixWorld(true);
    const model=scene.getObjectByName("Model")??scene;
    const axis=new THREE.Vector3(0,1,0);
    const meshes: {name:string;path:string;vertices:number;min:number[];max:number[];
      meshLocalMatrix:number[];meshWorldMatrix:number[];
      parentTransforms:unknown[]}[]=[];
    const points:THREE.Vector3[]=[];
    scene.traverse(object=>{
      if(!(object instanceof THREE.Mesh))return;
      const mesh=object as THREE.Mesh;
      const geometry=mesh.geometry;
      const position=geometry.getAttribute("position");
      if(!position)return;
      geometry.computeBoundingBox();
      const box=geometry.boundingBox!;
      const min=box.min.clone(),max=box.max.clone();
      const path:string[]=[];
      for(let node:THREE.Object3D|null=mesh;node;node=node.parent)path.unshift(node.name||node.type);
      meshes.push({name:mesh.name,path:path.join("/"),vertices:position.count,
        min:min.toArray(),max:max.toArray(),
        meshLocalMatrix:mesh.matrix.toArray(),
        meshWorldMatrix:mesh.matrixWorld.toArray(),
        parentTransforms:(()=>{const chain:unknown[]=[];
          for(let node:THREE.Object3D|null=mesh;node;node=node.parent)
            chain.push({name:node.name||node.type,position:node.position.toArray(),
              quaternion:node.quaternion.toArray(),scale:node.scale.toArray(),
              matrix:node.matrix.toArray()});
          return chain;
        })()});
      for(let i=0;i<position.count;i++){
        // Preserve mesh-local coordinates and also compute source-world
        // vertices after every FBX parent/model transform.
        const p=new THREE.Vector3().fromBufferAttribute(position,i);
        points.push(p.applyMatrix4(mesh.matrixWorld));
      }
    });
    expect(meshes.length).toBeGreaterThan(0);
    expect(points.length).toBeGreaterThan(0);
    const sourceMesh=scene.getObjectByName("Human_Javelin") as THREE.Mesh|undefined;
    expect(sourceMesh).toBeTruthy();
    const meshWorld=sourceMesh!.matrixWorld;
    const worldAxis=new THREE.Vector3(0,1,0).transformDirection(meshWorld);
    const worldAxisOrigin=new THREE.Vector3().setFromMatrixPosition(meshWorld);
    const projections=points.map(p=>p.clone().sub(worldAxisOrigin).dot(worldAxis));
    const lo=Math.min(...projections),hi=Math.max(...projections);
    const extent=hi-lo;
    const bins=Array.from({length:20},(_,i)=>({i,from:lo+extent*i/20,to:lo+extent*(i+1)/20,
      maxRadius:0,meanRadius:0,count:0}));
    for(const p of points){
      const relative=p.clone().sub(worldAxisOrigin);
      const s=relative.dot(worldAxis);
      const i=Math.min(19,Math.max(0,Math.floor((s-lo)/extent*20)));
      const radial=relative.addScaledVector(worldAxis,-s).length();
      const b=bins[i]!;
      b.maxRadius=Math.max(b.maxRadius,radial);b.meanRadius+=radial;b.count++;
    }
    for(const b of bins)if(b.count)b.meanRadius/=b.count;
    const report={source:"Human_Javelin.fbx",modelName:model.name,
      modelWorldMatrix:model.matrixWorld.toArray(),axisMeshLocal:axis.toArray(),meshWorldMatrices:meshes.map(m=>m.path),
      longitudinalMin:lo,longitudinalMax:hi,longitudinalExtent:extent,
      meshes,bins};
    console.info("C64_SOURCE_JAVELIN_GEOMETRY "+JSON.stringify(report));
    expect(extent).toBeGreaterThan(1.5);
  });
});
