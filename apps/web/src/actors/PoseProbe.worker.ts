import {blendPacked} from "./PoseKernel";
const scope=self as unknown as {postMessage(message:unknown,transfer:Transferable[]):void};
self.onmessage=({data}:MessageEvent<{buffer:ArrayBuffer;count:number;weight:number;frame:number}>)=>{
  const {buffer,count,weight,frame}=data;
  const start=performance.now();
  blendPacked(new Float64Array(buffer),count,weight);
  scope.postMessage({buffer,frame,compute:performance.now()-start},[buffer]);
};
