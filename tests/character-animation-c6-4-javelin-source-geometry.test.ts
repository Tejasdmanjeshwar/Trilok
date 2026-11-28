import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {FBXLoader} from "three/addons/loaders/FBXLoader.js";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";

/**
 * Source-only diagnostic: inspect the actual Human_Javelin FBX model from
 * the owner-supplied throwing archive. This deliberately does not infer the
 * blade end from the hand helper or from the procedural Studio prop.
 */
describe("C6.4 original Kevin javelin model geometry",()=>{
  it("reports the source model pivot, mesh bounds and blade-end cross sections",()=>{
    const archive=readFileSync("assets/Human Throwing Animations FREE.zip");
    const fbx=execFileSync("python3",["-c",`
import io,sys,zipfile
z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))
hits=[n for n in z.namelist() if n.lower().endswith("/human_javelin.fbx") or n.lower()=="human_javelin.fbx"]
if len(hits)!=1: raise SystemExit("Expected exactly one Human_Javelin.fbx, found: "+repr(hits))
sys.stdout.buffer.write(z.read(hits[0]))
`],{input:archive,maxBuffer:16*1024*1024});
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
      scene=new FBXLoader().parse(fbx.buffer.slice(
        fbx.byteOffset,fbx.byteOffset+fbx.byteLength),"");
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
