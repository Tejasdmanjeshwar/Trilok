import {DISPLAY_BUDGET} from "../core/RenderPerformance";

/** The interval ending now belongs to the previous draw. Drop the scene
 * copy only on repeated slow wake frames, before reducing scene resolution.
 * Retain every gameplay tick and the same silhouettes at both settings. */
export class WakeBudget {
  private elapsed=0;
  private active=0;
  private late=0;
  private spare=0;
  private previous=false;
  detail=true;
  reset(){
    this.elapsed=this.active=this.late=this.spare=0;
    this.previous=false;
    this.detail=true;
  }
  observe(ms:number,target:number,copied:boolean,simulationMs:number){
    const active=this.previous;
    this.previous=copied&&simulationMs<1000/target;
    const b=DISPLAY_BUDGET,limit=1000/target;
    if(!(ms>0)||ms>=b.hitchMs)return this.detail;
    if(!this.detail){
      if(ms<=limit*b.restoreMeanRatio)this.spare+=ms;
      else this.spare=Math.max(0,this.spare-4*ms);
      if(this.spare>=b.restoreMs)this.reset();
      return this.detail;
    }
    this.elapsed+=ms;
    if(active){
      this.active++;
      if(ms>limit*b.slowRatio)this.late++;
    }
    if(this.elapsed>=b.reportMs){
      if(this.active>=6&&this.late>=Math.ceil(this.active*.5))this.detail=false;
      this.elapsed=this.active=this.late=0;
    }
    return this.detail;
  }
}
