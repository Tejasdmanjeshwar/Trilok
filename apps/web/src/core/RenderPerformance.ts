/** Wall-clock presentation statistics. Never feed these estimates into combat. */
export const DISPLAY_BUDGET = {
  high: {target:60, maxRatio:1.5, shadow:2048},
  low: {target:30, maxRatio:1, shadow:1024},
  fallbackShadow:512, shadowMs:45, pressureMs:3000, hitchMs:250,
  minScale:.7, scaleStep:.1, longFrameMs:50, reportMs:1000,
} as const;

export class AdaptiveDisplay {
  private slowMs = 0;
  private overloadedMs = 0;
  private reductions = 0;
  fallback = false;
  get scale(): number {
    return Math.max(DISPLAY_BUDGET.minScale, 1 - this.reductions * DISPLAY_BUDGET.scaleStep);
  }
  clearPressure(): void { this.slowMs = this.overloadedMs = 0; }
  reset(): void {
    this.clearPressure();
    this.fallback = false;
    this.reductions = 0;
  }
  /** One step down at a time. Resist isolated stalls and alternating frames.
   * Manual profile selection restores full quality. No in-fight oscillation. */
  observe(ms: number, target: number): "shadow" | "pixels" | null {
    const b = DISPLAY_BUDGET;
    if (!(ms > 0)) return null;
    const weight = Math.min(ms,b.hitchMs);
    this.slowMs = Math.max(0,this.slowMs + (ms > b.shadowMs ? weight : -weight));
    this.overloadedMs = Math.max(0,this.overloadedMs + (ms > 1250 / target ? weight : -weight));
    if (!this.fallback && this.slowMs >= b.pressureMs) {
      this.fallback = true;
      this.clearPressure();
      return "shadow";
    }
    if (this.scale > b.minScale && this.overloadedMs >= b.pressureMs) {
      this.reductions++;
      this.clearPressure();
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
