export type CombatPresentation =
  | "intro" | "choice" | "attack" | "windup" | "reaction"
  | "enemy_pause" | "boss_transition" | "counter" | "projectile" | "victory" | "defeat";
export interface RuntimeSnapshot {
  readonly nowMs:number;
  readonly phaseAtMs:number;
  readonly presentation:CombatPresentation;
  readonly domainPhase:"decision"|"reaction"|"complete";
  readonly turn:number;
  readonly actorId:string;
  readonly pendingImpactTick:number|null;
  readonly counterImpactTick:number|null;
  readonly projectileImpactTick:number|null;
  readonly sequenceId:string|null;
}
interface Event {
  readonly atMs:number;
  readonly kind:string;
  readonly detail:string;
}
/**
 * Bounded local diagnostics and a phase deadline guard. A renderer failure
 * must become a visible recoverable error, never an unhandled RAF exception
 * that leaves players facing an unresponsive combat screen.
 * Reports are kept in memory, and are only copied when the user requests it.
 */
/** The longest the enemy's turn (its pause: deciding, closing in) may run
 * before the guard calls it a stall (ms). */
export const ENEMY_PAUSE_DEADLINE_MS=5000;
export class CombatRuntimeGuard {
  private readonly history:Event[]=[];
  private lastFrame:number|null=null;
  private graceUntil=0;
  private frames=0;
  private slowFrames=0;
  private worstFrameMs=0;
  private faultMessage:string|null=null;
  constructor(private readonly capacity=96) {
    if(!Number.isSafeInteger(capacity)||capacity<1||capacity>4096)
      throw new Error("Invalid combat diagnostic capacity.");
  }
  get fault():string|null { return this.faultMessage; }
  /** The latest events (newest last), for the Lab's review state. */
  recent(count=8):readonly {atMs:number;kind:string;detail:string}[] {
    return this.history.slice(-count).map(e=>({atMs:Math.round(e.atMs),kind:e.kind,detail:e.detail}));
  }
  record(atMs:number,kind:string,detail=""):void {
    this.history.push({atMs,kind,detail:detail.slice(0,200)});
    if(this.history.length>this.capacity)this.history.shift();
  }
  reset():void {
    this.history.length=0;
    this.lastFrame=null;
    this.graceUntil=0;
    this.frames=0;
    this.slowFrames=0;
    this.worstFrameMs=0;
    this.faultMessage=null;
  }
  /** Presentation metrics use draw intervals. Phase deadlines stay on game time. */
  drawn(intervalMs:number):void {
    this.frames++;
    if (intervalMs > 50) this.slowFrames++;
    this.worstFrameMs = Math.max(this.worstFrameMs, intervalMs);
  }
  inspect(snapshot:RuntimeSnapshot):string|null {
    if(this.faultMessage)return this.faultMessage;
    if(!Number.isFinite(snapshot.nowMs)||!Number.isFinite(snapshot.phaseAtMs))
      return "Invalid combat clock.";
    if(this.lastFrame!==null){
      const delta=snapshot.nowMs-this.lastFrame;
      if(delta < -1)return "Combat clock moved backwards.";
      // The browser may suspend a hidden page; do not misreport tab resumes.
      if(delta>3000)this.graceUntil=snapshot.nowMs+5000;
    }
    this.lastFrame=snapshot.nowMs;
    if(snapshot.presentation==="choice" || snapshot.presentation==="victory" ||
       snapshot.presentation==="defeat")return null;
    if(snapshot.nowMs < this.graceUntil)return null;
    const entered=snapshot.phaseAtMs;
    let deadline=entered+6000;
    if(snapshot.presentation==="attack"||snapshot.presentation==="windup")
      deadline=Math.max(entered+6500,(snapshot.pendingImpactTick??entered)+3500);
    else if(snapshot.presentation==="projectile")
      deadline=Math.max(entered+5000,(snapshot.projectileImpactTick??entered)+3500);
    else if(snapshot.presentation==="counter")
      deadline=Math.max(entered+4200,(snapshot.counterImpactTick??entered)+3000);
    else if(snapshot.presentation==="reaction")deadline=entered+5000;
    // The intro waits for the fighters' bodies (C6.6); the Lab opens the
    // fight itself after 90 s whatever happens.
    else if(snapshot.presentation==="intro")deadline=entered+120_000;
    else if(snapshot.presentation==="enemy_pause"||snapshot.presentation==="boss_transition")
      deadline=entered+ENEMY_PAUSE_DEADLINE_MS;
    if(snapshot.nowMs>deadline)
      return "Combat stalled in "+snapshot.presentation+" beyond its recovery deadline.";
    return null;
  }
  fail(error:unknown,snapshot:RuntimeSnapshot):string {
    const message=error instanceof Error?error.message:String(error);
    this.faultMessage=message.slice(0,300);
    this.record(snapshot.nowMs,"fatal",this.faultMessage);
    return this.faultMessage;
  }
  report(build:string,snapshot:RuntimeSnapshot):string {
    return JSON.stringify({
      build, fault:this.faultMessage, snapshot, metrics:{
        frames:this.frames,slowFrames:this.slowFrames,
        longestFrameMs:Math.round(this.worstFrameMs),
      }, events:this.history,
    },null,2);
  }
}
