import type { WebGLRenderer } from "three";
import type { RenderMeter } from "../core/RenderPerformance";

type Sample = NonNullable<ReturnType<RenderMeter["draw"]>>;
interface TimerExtension { TIME_ELAPSED_EXT:number; GPU_DISJOINT_EXT:number }

/** One asynchronous sample in flight. Never wait for the GPU or use gl.finish. */
export class PerformancePanel {
  private readonly output = document.createElement("pre");
  private readonly toggle = document.createElement("input");
  private readonly gl: WebGL2RenderingContext;
  private timer: TimerExtension | null = null;
  private query: WebGLQuery | null = null;
  private active = false;
  private gpuMs: number | null = null;
  private nextQuery = 0;
  private queryFrame = 0;
  get gpuSupported():boolean { return this.timer !== null; }
  get enabled(): boolean { return this.toggle.checked; }

  constructor(private readonly renderer: WebGLRenderer, reset: () => void,
    private readonly onGpu: (frame:number,ms:number)=>void) {
    this.gl = renderer.getContext() as WebGL2RenderingContext;
    let tools = document.querySelector("#contact-tools div");
    if (!tools) {
      const panel = document.createElement("details");
      panel.id = "contact-tools";
      panel.innerHTML = '<summary aria-label="Developer tools">DEV</summary><div></div>';
      document.querySelector(".tools")!.append(panel);
      tools = panel.querySelector("div")!;
    }
    const label = document.createElement("label");
    this.toggle.type = "checkbox";
    label.append(this.toggle, "Performance");
    tools.append(label);
    this.output.id = "performance-readout";
    this.output.hidden = true;
    this.output.style.cssText = "position:fixed;bottom:16%;left:1%;max-width:96vw;white-space:pre-wrap;background:#101612ec;color:#f9edc9;padding:8px;z-index:41;pointer-events:none;font:12px/1.4 monospace";
    document.body.append(this.output);
    this.toggle.onchange = () => {
      this.disposeQuery();
      this.output.hidden = !this.enabled;
      this.output.textContent = "Measuring frame times...";
      if (this.enabled && typeof this.gl.createQuery === "function")
        this.timer = this.gl.getExtension("EXT_disjoint_timer_query_webgl2");
      reset();
    };
  }

  begin(now:number, frame:number): void {
    const gl = this.gl, timer = this.timer;
    if (!timer || gl.isContextLost()) return;
    if (this.query) {
      const disjoint = gl.getParameter(timer.GPU_DISJOINT_EXT);
      if (!disjoint && !gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) return;
      this.gpuMs = disjoint ? null : gl.getQueryParameter(this.query, gl.QUERY_RESULT) / 1e6;
      if (this.gpuMs !== null && this.queryFrame > 0) this.onGpu(this.queryFrame,this.gpuMs);
      gl.deleteQuery(this.query);
      this.query = null;
    }
    if (now < this.nextQuery) return;
    this.nextQuery = now + 250;
    this.queryFrame = frame;
    this.query = gl.createQuery();
    if (this.query) {
      gl.beginQuery(timer.TIME_ELAPSED_EXT,this.query);
      this.active = true;
    }
  }
  end(): void {
    if (this.active && this.timer) this.gl.endQuery(this.timer.TIME_ELAPSED_EXT);
    this.active = false;
  }
  forgetFrame(): void { this.queryFrame = 0; }
  disposeQuery(): void {
    this.end();
    if (this.query) this.gl.deleteQuery(this.query);
    this.query = this.timer = this.gpuMs = null;
  }
  show(s:Sample, profile:string, target:number, shadow:number): void {
    const canvas = this.renderer.domElement, info = this.renderer.info.render;
    this.output.textContent = [
      s.fps.toFixed(1) + " FPS  |  simulation " + s.hz.toFixed(1) + " Hz",
      "Steps/draw " + s.steps.toFixed(1) + "  peak " + s.peak,
      "Frame ms  avg " + s.meanMs.toFixed(1) + "  p95 " + s.p95.toFixed(1) + "  p99 " + s.p99.toFixed(1),
      "Over 50 ms " + s.long + "  est. missed @" + target + " " + s.missed,
      "CPU ms  ticks " + s.simulation.toFixed(1) + "  visuals " + s.presentation.toFixed(1) + "  submit " + s.submit.toFixed(1),
      "GPU ms " + (this.gpuMs?.toFixed(1) ?? (this.timer ? "pending" : "unsupported")),
      profile + "  " + canvas.width + " x " + canvas.height + "  shadows " + shadow,
      info.calls + " calls  " + info.triangles + " triangles",
    ].join("\n");
  }
}
