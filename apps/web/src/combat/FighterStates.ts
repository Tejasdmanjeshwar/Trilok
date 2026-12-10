/**
 * C6.6: each fighter's gameplay state machine (owner report: a fighter
 * still reeling from a hit slid in to attack; restarts left fighters where
 * they ended). The presenter has its own animation states (LabActionStates);
 * this one decides what the fighter may DO, and every move, attack, defence
 * and reaction goes through it.
 *
 *   ready      standing guard or circling between actions (idle, locomotion)
 *   moving     a run, an escape or a reposition before acting (locomotion)
 *   attacking  its attack (the attack clip; its own approach and lunge)
 *   defending  a dodge, parry or intercept (the defence clip)
 *   staggered  a hit reaction, until its recovery frame (the hit clip):
 *              it may not move, circle or attack; it may defend the next
 *              strike of a combination
 *   down       defeated (the defeat clip), until a new encounter
 *
 * A refused transition changes nothing and is reported, so the caller waits
 * (it never forces an animation over another state's).
 */
export type FighterState="ready"|"moving"|"attacking"|"defending"|"staggered"|"down";
export type FighterEvent="move"|"attack"|"defend"|"hit"|"defeat"|"settle"|"reset";

const NEXT:Readonly<Record<FighterState,Partial<Record<FighterEvent,FighterState>>>>=Object.freeze({
  ready:{move:"moving",attack:"attacking",defend:"defending",hit:"staggered",defeat:"down",settle:"ready"},
  moving:{move:"moving",attack:"attacking",defend:"defending",hit:"staggered",defeat:"down",settle:"ready"},
  attacking:{attack:"attacking",defend:"defending",hit:"staggered",defeat:"down",settle:"ready"},
  defending:{defend:"defending",hit:"staggered",defeat:"down",settle:"ready",attack:"attacking"},
  staggered:{defend:"defending",hit:"staggered",defeat:"down",settle:"ready"},
  down:{},
});

export interface FighterTransition{readonly at:number;readonly from:FighterState;readonly event:FighterEvent;
  readonly to:FighterState|null}

export class FighterStates{
  private current:FighterState="ready";
  private sinceMs=0;
  readonly log:FighterTransition[]=[];
  /** `recovering(now)`: whether its hit reaction still holds it. */
  constructor(private readonly recovering:(now:number)=>boolean){}
  get state():FighterState{return this.current;}
  get since():number{return this.sinceMs;}
  /** May it start this (without changing anything)? */
  can(event:FighterEvent,now:number):boolean{
    if(event==="reset")return true;
    if(event==="settle"&&this.current==="staggered"&&this.recovering(now))return false;
    // Out of a stagger only once recovered (a defence of the next strike
    // aside).
    if(this.current==="staggered"&&event!=="defend"&&event!=="hit"&&event!=="defeat"&&this.recovering(now))
      return false;
    return NEXT[this.current][event]!==undefined;
  }
  /** Applies it if allowed; returns whether it was. */
  send(event:FighterEvent,now:number):boolean{
    const from=this.current;
    const to=event==="reset"?"ready":this.can(event,now)?NEXT[from][event]!:null;
    this.log.push({at:now,from,event,to});
    if(this.log.length>40)this.log.shift();
    if(!to)return false;
    if(to!==from)this.sinceMs=now;
    this.current=to;
    return true;
  }
  /** Each frame between actions: back to ready once what it was doing is
   * over (`busy`: its move or sequence still runs). */
  settle(now:number,busy:boolean):void{
    if(busy||this.current==="ready"||this.current==="down")return;
    if(this.can("settle",now))this.send("settle",now);
  }
}
