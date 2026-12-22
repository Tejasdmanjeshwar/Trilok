/** Wall-clock presentation statistics. Never feed these estimates into combat. */
export const DISPLAY_BUDGET = {
  high: {target:60, maxRatio:1.5, shadow:2048},
  low: {target:30, maxRatio:1, shadow:1024},
  fallbackShadow:512, shadowMs:45, pressureMs:3000, hitchMs:250,
  slowRatio:1.16, tailRatio:1.6, restoreMs:8000,
  restoreMeanRatio:1.08, restoreTailShare:.08, restoreSpareShare:.8,
  minScale:.7, scaleStep:.1, longFrameMs:50, reportMs:1000,
} as const;

/** Evaluate a rolling three-second history of one-second windows. A single
 * hitch or an alternating cadence cannot repeatedly flip the graphics mode. */
export class AdaptiveDisplay {
  private elapsed=0;
  private count=0;
  private tail=0;
  private cpuBound=0;
  private busy=0;
  private pressure=0;
  private severe=0;
  private headroom=0;
  private spare=0;
  private reductions=0;
  private lastMean=0;
  private blocked=false;
  fallback=false;
  get scale():number {
    return Math.max(DISPLAY_BUDGET.minScale,1-this.reductions*DISPLAY_BUDGET.scaleStep);
  }
  clearPressure():void {
    this.elapsed=this.count=this.tail=this.cpuBound=this.busy=0;
    this.pressure=this.severe=this.headroom=this.spare=0;
    this.lastMean=0;
    this.blocked=false;
  }
  reset():void {
    this.clearPressure();
    this.fallback=false;
    this.reductions=0;
  }
  observe(ms:number,target:number,simulationMs=0,frameCpuMs=Infinity):"shadow"|"pixels"|null {
    const b=DISPLAY_BUDGET, budget=1000/target;
    if(!(ms>0)||ms>=b.hitchMs) return null;
    this.elapsed+=ms;
    this.count++;
    if(ms>budget*b.tailRatio) this.tail++;
    if(frameCpuMs<budget*.85) this.spare++;
    if(Number.isFinite(frameCpuMs)&&frameCpuMs>=budget)this.busy++;
    if(simulationMs>=budget) this.cpuBound++;
    if(this.elapsed+1e-6<b.reportMs) return null;
    const mean=this.elapsed/this.count;
    const limited=this.cpuBound>this.count/2;
    const busy=this.busy>=this.count*.5;
    const strained=mean>budget*b.slowRatio || this.tail>this.count*.05;
    // Permit occasional missed refreshes when the complete callback
    // regularly finishes early. Do not require eight perfect seconds.
    // A late browser callback can miss a refresh even with spare CPU time.
    // Allow sparse misses during recovery, never sustained overload.
    const stable=mean<=budget*1.03 && this.tail<=this.count*.02 ||
      mean<=budget*b.restoreMeanRatio && this.tail<=this.count*b.restoreTailShare &&
      this.spare>=this.count*b.restoreSpareShare;
    this.spare=0;
    this.elapsed=this.count=this.tail=this.cpuBound=this.busy=0;
    this.pressure=strained&&!stable&&!limited ? this.pressure+b.reportMs : 0;
    this.severe=mean>b.shadowMs ? this.severe+b.reportMs : 0;
    this.headroom=stable ? this.headroom+b.reportMs : Math.max(0,this.headroom-2*b.reportMs);
    if(!this.fallback && this.severe>=b.pressureMs) {
      this.fallback=true;
      this.clearPressure();
      return "shadow";
    }
    if(this.headroom>=b.restoreMs){
      this.clearPressure();
      if(this.reductions){this.reductions--;return "pixels";}
      if(this.fallback){this.fallback=false;return "shadow";}
    }
    if(this.pressure>=b.pressureMs && !this.blocked && this.scale>b.minScale){
      // At moderate load stop reducing detail if the previous reduction
      // failed to improve cadence. Severe load still gets the safety floor.
      if(this.lastMean && mean>=this.lastMean*.97 && mean<=b.shadowMs) {
        this.blocked=true;
        // Full callback time can include driver waits. Trial one step,
        // then undo it if the callback stays busy and cadence did not improve.
        if(busy && this.reductions>0){
          this.reductions--;
          return "pixels";
        }
        return null;
      }
      this.lastMean=mean;
      this.pressure=0;
      this.reductions++;
      return "pixels";
    }
    return null;
  }
}

export class RenderMeter {
  private last: number | null = null;
  private elapsed = 0;
  private count = 0;
  private ticks = 0;
  private peak = 0;
  private long = 0;
  private missed = 0;
  private simulation = 0;
  private presentation = 0;
  private submit = 0;
  private readonly intervals = new Float64Array(256);
  intervalMs = 0;

  reset(): void {
    this.last = null;
    this.intervalMs = this.elapsed = this.count = this.ticks = this.peak = 0;
    this.long = this.missed = this.simulation = this.presentation = this.submit = 0;
  }
  /** Called exactly once per successful draw. First draw anchors the interval.
   * Timestamps stay real even during hit stop, slow motion or lab-step replay. */
  draw(now: number, steps: number, target: number, detailed: boolean,
    simulationMs = 0, presentationMs = 0, submitMs = 0) {
    const previous = this.last;
    this.last = now;
    this.intervalMs = previous === null ? 0 : now - previous;
    const ms = this.intervalMs;
    if (ms <= 0) return null;
    this.elapsed += ms;
    if (detailed) {
      this.ticks += steps;
      this.peak = Math.max(this.peak,steps);
      this.simulation += simulationMs;
      this.presentation += presentationMs;
      this.submit += submitMs;
      if (ms > DISPLAY_BUDGET.longFrameMs) this.long++;
      this.missed += Math.max(0,Math.round(ms * target / 1000) - 1);
      this.intervals[this.count % this.intervals.length] = ms;
    }
    this.count++;
    if (this.elapsed < DISPLAY_BUDGET.reportMs) return null;
    const n = this.count;
    const fps = 1000 * n / this.elapsed;
    const sorted = detailed ? this.intervals.slice(0,n).sort() : null;
    const percentile = (q:number) => sorted?.[Math.ceil(sorted.length*q)-1] ?? 0;
    const report = {fps, meanMs:this.elapsed/n, p95:percentile(.95), p99:percentile(.99),
      hz:1000*this.ticks/this.elapsed, steps:this.ticks/n, peak:this.peak, long:this.long,
      missed:this.missed, simulation:this.simulation/n, presentation:this.presentation/n,
      submit:this.submit/n};
    this.reset();
    this.last = now;
    this.intervalMs = ms;
    return report;
  }
}
