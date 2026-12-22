import type {SampledJointV1} from "@trilok/character-core";

/** DEV comparison only. One real aligned blend every 12 draws. Worker
 * results are measurements and can never write to the character. */
class BlendWorkerProbe {
  private worker:Worker|undefined;
  private pendingSync=0;
  private pendingPack=0;
  private buffer=new ArrayBuffer(0);
  private expected=new Float64Array(0);
  private count=0;
  private sent=0;
  private frame=-1;
  private times:number[]=[];
  private sync=0;
  private pack=0;
  private compute=0;
  private error=0;
  private failed=false;
  armed=false;
  reset(){
    this.worker?.terminate();
    this.worker=undefined;
    this.armed=this.failed=false;
    this.frame=-1;
    this.sent=0;
    this.times.length=0;
    this.sync=this.pack=this.compute=this.error=0;
  }
  private stop(){
    this.failed=true;
    this.armed=false;
    this.worker?.terminate();
    this.worker=undefined;
  }
  begin(frame:number){
    this.armed=false;
    if(this.failed||this.times.length>=120)return;
    if(this.sent && !this.buffer.byteLength && performance.now()-this.sent>2000){this.stop();return;}
    if(frame%12 || (this.sent && !this.buffer.byteLength))return;
    this.frame=frame;
    this.armed=true;
  }
  capture(a:readonly SampledJointV1[],b:readonly SampledJointV1[],weight:number,
    result:readonly SampledJointV1[],start:number){
    this.armed=false;
    if(!a.length)return;
    const end=performance.now();
    try{
      if(!this.worker){
        this.worker=new Worker(new URL("./PoseProbe.worker.ts",import.meta.url),{type:"module"});
        const current=this.worker;
        this.worker.onerror=e=>{e.preventDefault();if(current===this.worker)this.stop();};
        this.worker.onmessage=({data})=>{
          if(current!==this.worker||data.frame!==this.frame||this.failed)return;
          this.times.push(performance.now()-this.sent);
          this.compute+=data.compute;
          this.sync+=this.pendingSync;
          this.pack+=this.pendingPack;
          this.buffer=data.buffer;
          const out=new Float64Array(this.buffer);
          for(let i=0;i<this.count*4;i++)
            this.error=Math.max(this.error,Math.abs(this.expected[i]!-out[(i>>2)*8+(i&3)]!));
          if(this.times.length===120)this.worker?.terminate();
        };
      }
      const before=performance.now();
      this.count=a.length;
      if(this.buffer.byteLength<a.length*64){
        this.buffer=new ArrayBuffer(a.length*64);
        this.expected=new Float64Array(a.length*4);
      }
      const packed=new Float64Array(this.buffer);
      const rest=[0,0,0,1];
      for(let i=0;i<a.length;i++){
        packed.set(a[i]!.rotation??rest,i*8);
        packed.set(b[i]!.rotation??rest,i*8+4);
        this.expected.set(result[i]!.rotation!,i*4);
      }
      this.sent=performance.now();
      this.worker.postMessage({buffer:this.buffer,count:a.length,weight,frame:this.frame},[this.buffer]);
      this.pendingSync=end-start;
      this.pendingPack=performance.now()-before;
    }catch{this.stop();}
  }
  report():string {
    if(this.failed)return "# pose worker unavailable or timed out\n";
    const times=this.times.slice().sort((a,b)=>a-b),n=times.length;
    if(!n)return "";
    const avg=(v:number)=>(v/n).toFixed(3);
    return "# pose worker samples="+n+" syncMs="+avg(this.sync)+" packAndSendMs="+avg(this.pack)+
      " workerComputeMs="+avg(this.compute)+" roundTripP50Ms="+times[Math.ceil(n*.5)-1]!.toFixed(3)+
      " roundTripP95Ms="+times[Math.ceil(n*.95)-1]!.toFixed(3)+" maxError="+this.error+"\n";
  }
}
export const poseProbe=new BlendWorkerProbe();
