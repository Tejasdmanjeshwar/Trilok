/**
 * The Gameplay Lab's clock (C6.6 rework R0). Normally the page clock. With
 * `?lab-step=<fps>` every rendered frame advances the game by exactly one
 * step of 1/fps s, whatever the real frame time: a slow (software-rendered)
 * test machine then plays the same frames a fast one would, so the feel
 * measurements (foot slide, defence timing, contact) are comparable.
 * Every game-time read in the Lab goes through labNow().
 */
let stepMs:number|null=null;
let virtual=0,lastReal=0;
let tick:number|null=null;
export const SIM_STEP_MS=1000/60;
const MAX_CATCHUP_MS=250;
let catchupMs=MAX_CATCHUP_MS;
/** Live steering and end poses share a bounded game clock. Excess wall time
 * pauses the encounter instead of replaying a burst of movement next draw. */
export function setLiveControlsClock(active:boolean):void {
  catchupMs=active?3*SIM_STEP_MS:MAX_CATCHUP_MS;
}
/** Discard suspended wall time here, before movement trajectories and
 * deadlines read the clock. Never skip ahead by changing a fighter's tick. */
function elapsed(realNow:number):number {
  return Math.min(catchupMs,Math.max(0,realNow-lastReal));
}
export function reanchorLabClock():void { lastReal=performance.now(); }
export function setLabTick(at:number|null):void { tick=at; }

/** Presentation deadlines use real time. Never replay missed draws or
 * oversubmit on a 120 Hz screen. Fixed review owns its own cadence. */
export class DrawClock {
  private due=-Infinity;
  reset():void { this.due=-Infinity; }
  ready(wall:number):boolean {
    // A slightly early refresh must not cost an entire display interval.
    // After a missed refresh advance by whole slots, keeping the phase.
    const tolerance=2;
    if(wall+tolerance<this.due) return false;
    if(wall-this.due>=MAX_CATCHUP_MS) this.due=wall;
    this.due+=(1+Math.floor((wall+tolerance-this.due)/SIM_STEP_MS))*SIM_STEP_MS;
    return true;
  }
}
/**
 * C6.6 Phase 2: slow motion. The whole game clock runs slower (rules,
 * bodies and effects together, so nothing drifts apart), easing back to
 * full speed at its end. `until` is game time (ms).
 */
let slow:{scale:number;from:number;until:number;easeMs:number}|null=null;
// `from`: game time the slowing starts (a short full-speed lead-in first).
/**
 * Review measurements (the per-frame `data-lab-actors` report, the pose
 * and foot probes) cost every frame and only tests read them: on under
 * browser automation or with `?lab-review`, off for players.
 */
let review=false;
export const labReview=():boolean=>review;
export function configureLabClock(search:string,automated=false):void{
  const query=new URLSearchParams(search);
  setLiveControlsClock(false);
  review=automated||query.has("lab-review");
  const fps=Number(query.get("lab-step"));
  stepMs=Number.isFinite(fps)&&fps>=10&&fps<=240?1000/fps:null;
  tick=null;
  virtual=lastReal=performance.now();
  slow=null;
}
/** How fast game time runs now (1 = real time). */
export function labTimeScale(at=virtual):number{
  if(!slow||at>=slow.until||at<slow.from)return 1;
  const left=slow.until-at;
  if(left>=slow.easeMs)return slow.scale;
  // The last part eases back to full speed.
  const k=1-left/slow.easeMs;
  return slow.scale+(1-slow.scale)*k*k*(3-2*k);
}
/**
 * Runs the game clock at `scale` until `gameMs` of game time from now,
 * starting `delayMs` from now (full speed until then, so what triggered
 * it reads at once before time slows).
 */
export function labSlowMotion(scale:number,gameMs:number,easeMs=Math.min(120,gameMs),delayMs=0):void{
  const now=labNow();
  const until=now+Math.max(0,gameMs);
  slow={scale:Math.min(1,Math.max(.05,scale)),from:Math.min(until,now+Math.max(0,delayMs)),until,easeMs:Math.max(1,easeMs)};
}
/** Game time now (ms). */
export function labNow():number{
  return tick ?? (stepMs===null?virtual+elapsed(performance.now())*labTimeScale():virtual);
}
/** The game time the frame being drawn shows (not advancing within the
 * frame: per-frame rates divide by whole frames). */
export function labFrameTime():number{return tick??virtual;}
/** A rendered frame: the game time it shows. */
export function labFrame(realNow:number):number{
  const real=stepMs===null?elapsed(realNow):stepMs;
  lastReal=Math.max(lastReal,realNow);
  virtual+=real*labTimeScale();
  if(slow&&virtual>=slow.until)slow=null;
  return virtual;
}
export const labFixedStepMs=():number|null=>stepMs;
