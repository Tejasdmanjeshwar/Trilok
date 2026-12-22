/** One completed draw behind the opaque loading cover. A previous
 * encounter's compiler completion cannot open the current fight. */
export class RenderWarmup {
  private generation=0;
  private state:"waiting"|"compiling"|"draw"|"ready"="waiting";
  private started=0;
  elapsed(now:number){return now-this.started;}
  get ready(){return this.state==="ready";}
  reset(){this.generation++;this.state="waiting";}
  prepare(now:number,compile:()=>Promise<unknown>,fail:(error:unknown)=>void):boolean {
    if(this.state==="waiting"){
      const ticket=this.generation;
      this.started=now;
      this.state="compiling";
      const finish=()=>{if(ticket===this.generation)this.state="draw";};
      try{
        void compile().then(finish,error=>{finish();fail(error);});
      } catch(error){finish();fail(error);}
    }
    // A stalled compiler must not hold gameplay behind the cover forever.
    if(this.state==="compiling" && now-this.started>=5000)this.state="draw";
    return this.state==="draw";
  }
  drawn(){this.generation++;this.state="ready";}
}
