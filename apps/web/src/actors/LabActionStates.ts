import type {Motion} from "./AnimatedWarrior";
import {HIT_STUN_MS,type HitWeight} from "../combat/HitReactions";

/**
 * C6.6: the fighter's action state machine (owner report: a fighter that
 * was hit attacked straight away, its hit reaction cut off mid-flinch).
 *
 * Every motion request goes through here. Each state says what may cut it
 * short; a request that may not is queued (the latest wins) and starts at
 * the state's exit. A hit sets a recovery time; the combat asks
 * `recovering` before the fighter may act again (the opponent's next
 * decision, the player's input), so the stagger always plays out.
 *
 *   idle      : anything starts at once.
 *   attack    : anything the combat starts cuts it (its own timing rules).
 *   defence   : an attack, a hit or its next defence cuts it. A return to
 *               idle waits until the body is through it (`commit`): a jump
 *               or a dodge under way is never dropped because the fight
 *               around it changed phase (owner, 24 Dec).
 *   hit       : a new hit or a defeat cut it; a return to idle waits for its recovery point. An attack or a defence is
 *               timed by the combat and starts at once: the combat itself
 *               does not start one while `recovering` (main.ts), so the
 *               stagger is never cut short by the fighter's own intent.
 *   defeat    : final.
 * A light hit while stepping (circling) is a flinch on the upper body
 * (`layer`): the legs keep stepping and the state does not change. Standing,
 * it is a full hit reaction.
 */
export type LabActionState="idle"|"attack"|"defence"|"hit"|"defeat";
/** Recovery after a hit, by its weight (combat/HitReactions: one table). */
export const LAB_RECOVERY_MS=HIT_STUN_MS;
export function labActionState(motion:Motion):LabActionState{
  if(motion==="idle"||motion==="victory")return "idle";
  if(motion==="defeat")return "defeat";
  if(motion==="hit"||motion==="hit_heavy"||motion==="hit_arm"||motion==="hit_head")return "hit";
  if(motion==="dodge"||motion==="parry"||motion==="intercept")return "defence";
  return "attack";
}
export interface LabActionRequest<T>{readonly motion:Motion;readonly payload:T}
export type LabActionDecision="start"|"layer"|"queue"|"ignore";

export class LabActionStates<T=unknown>{
  private current:LabActionState="idle";
  private recoverAt=-Infinity;
  private queued:LabActionRequest<T>|null=null;
  private committedUntil=-Infinity;
  get state():LabActionState{return this.current;}
  get pending():Motion|null{return this.queued?.motion??null;}
  /** Until when (ms) the fighter may not start an action of its own. */
  get recoveryUntil():number{return this.recoverAt;}
  recovering(now:number):boolean{return this.current==="defeat"||now<this.recoverAt;}
  /**
   * A motion is asked for. `heavy` marks a strong hit (a stagger, never
   * layered); `clipMs` is how long its reaction plays (recovery is the
   * longer of it and the state's minimum, capped at the clip).
   */
  request(motion:Motion,payload:T,now:number,
    info:{heavy?:boolean;moving?:boolean;
      /** The hit's weight decided by the combat (HitReactions: hit-stun and
       * super-armour); overrides `heavy` and `moving`. */
      weight?:HitWeight}={}):LabActionDecision{
    const next=labActionState(motion);
    if(this.current==="defeat")return "ignore";
    if(next==="defeat"){this.enter("defeat",now);this.queued=null;return "start";}
    if(next==="hit"){
      const heavy=info.weight?info.weight==="heavy":info.heavy||motion==="hit_heavy";
      const flinch=info.weight?info.weight==="flinch":!heavy&&this.current==="idle"&&!!info.moving;
      // A flinch (a light hit on a fighter stepping, or on an armoured
      // one): the upper body only; the legs and any action carry on.
      if(flinch&&this.current!=="hit"){
        this.recoverAt=Math.max(this.recoverAt,now+LAB_RECOVERY_MS.flinch);
        return "layer";
      }
      this.enter("hit",now);
      this.recoverAt=now+(heavy?LAB_RECOVERY_MS.heavy:LAB_RECOVERY_MS.light);
      // Whatever was waiting was the fighter's own intent; a hit cancels it.
      this.queued=null;
      return "start";
    }
    if(this.current==="hit"&&now<this.recoverAt&&next==="idle"){
      this.queued={motion,payload};
      return "queue";
    }
    if(this.current==="defence"&&now<this.committedUntil&&next==="idle"){
      this.queued={motion,payload};
      return "queue";
    }
    this.queued=null;
    this.enter(next,now);
    return "start";
  }
  /** The body is committed to the defence it starts, until then (ms). */
  commit(until:number):void{this.committedUntil=until;}
  /** The running motion ended (its clip played out) or the presenter went
   * back to idle. */
  finished(now:number):LabActionRequest<T>|null{
    if(this.current==="defeat")return null;
    if(this.current==="hit"&&now<this.recoverAt)return null;
    return this.release(now);
  }
  /** Each frame: a queued request whose wait is over starts. */
  update(now:number):LabActionRequest<T>|null{
    if(this.current==="defeat")return null;
    // A hit whose clip ended before its recovery point went back to the
    // idle pose with nothing queued: it is over at the recovery point too
    // (it stayed "hit" forever, so the fighter never left its stagger and
    // the opponent's turn stalled: owner's fault report, 11 Dec).
    if(this.current==="hit"&&now>=this.recoverAt)return this.release(now);
    if(this.current==="defence"&&this.queued&&now>=this.committedUntil)return this.release(now);
    return null;
  }
  /** The running hit reaction's own recovery frame (ms on the page clock). */
  /** A reaction whose end nobody knew yet (a fall): known now. */
  endsAt(at:number):void{if(this.current==="hit")this.recoverAt=at;}
  holdUntil(at:number):void{if(this.current==="hit")this.recoverAt=Math.max(this.recoverAt,at);}
    reset():void{this.current="idle";this.recoverAt=this.committedUntil=-Infinity;this.queued=null;}
  private enter(state:LabActionState,_now:number):void{
    this.current=state;
    if(state!=="defence")this.committedUntil=-Infinity;
  }
  private release(now:number):LabActionRequest<T>|null{
    const q=this.queued;
    this.queued=null;
    if(q){this.enter(labActionState(q.motion),now);return q;}
    this.current="idle";
    return null;
  }
}
