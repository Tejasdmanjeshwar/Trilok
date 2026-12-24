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
 *   floored    knocked down by a blow (combat/Knockdown), until it is back on
 *              its feet: it can do nothing, and nothing reaches it
 *   down       defeated (the defeat clip), until a new encounter
 *
 * A refused transition changes nothing and is reported, so the caller waits
 * (it never forces an animation over another state's).
 */
export type FighterState="ready"|"moving"|"attacking"|"defending"|"staggered"|"floored"|"down";
export type FighterEvent="move"|"attack"|"defend"|"hit"|"knockdown"|"defeat"|"settle"|"reset";

/**
 * What each state allows, as data (state-machine rework): the transitions,
 * the speed limit the invariants check (CombatInvariants) and what a later
 * state needs are all read from here, so a new state is one row.
 *
 *   canMove    may start a run, an escape or a reposition
 *   canAttack  may start (or chain into) an attack
 *   canDefend  may dodge or parry (a staggered fighter may defend the next
 *              strike of a combination)
 *   maxSpeed   the fastest its body may cross the ground (m/s): standing
 *              guard and circling is a walk (circling plus closing to the
 *              band), a closing run a sprint (its peak), a dodge a burst; a
 *              hit drives it back (its knockback, combat/ImpactFeel: a heavy
 *              blow 0.8 m in 0.36 s); a defeat barely moves it
 */
export interface FighterStateRules {
  readonly canMove:boolean;readonly canAttack:boolean;readonly canDefend:boolean;
  readonly maxSpeed:number;
}
export const FIGHTER_STATE_RULES:Readonly<Record<FighterState,FighterStateRules>>=Object.freeze({
  ready:{canMove:true,canAttack:true,canDefend:true,maxSpeed:2.6},
  moving:{canMove:true,canAttack:true,canDefend:true,maxSpeed:7},
  attacking:{canMove:false,canAttack:true,canDefend:true,maxSpeed:7},
  defending:{canMove:false,canAttack:true,canDefend:true,maxSpeed:5},
  staggered:{canMove:false,canAttack:false,canDefend:true,maxSpeed:5},
  // (It goes down with the speed it was running at.)
  floored:{canMove:false,canAttack:false,canDefend:false,maxSpeed:7},
  down:{canMove:false,canAttack:false,canDefend:false,maxSpeed:.5},
});
/** Held by a blow it took, on its feet or on the ground. */
export const reeling=(state:FighterState):boolean=>state==="staggered"||state==="floored";
const TARGET:Readonly<Record<Exclude<FighterEvent,"reset">,FighterState>>=Object.freeze({
  move:"moving",attack:"attacking",defend:"defending",hit:"staggered",knockdown:"floored",defeat:"down",settle:"ready",
});
function permits(state:FighterState,event:Exclude<FighterEvent,"reset">):boolean{
  const r=FIGHTER_STATE_RULES[state];
  if(state==="down")return false;
  switch(event){
    case "move":return r.canMove;
    case "attack":return r.canAttack;
    case "defend":return r.canDefend;
    default:return true;
  }
}

export interface FighterTransition{readonly at:number;readonly from:FighterState;readonly event:FighterEvent;
  readonly to:FighterState|null}

export class FighterStates{
  private current:FighterState="ready";
  private sinceMs=0;
  readonly log:FighterTransition[]=[];
  /** Every request (applied or refused), for the combat event log. */
  onTransition?:(t:FighterTransition)=>void;
  /** `recovering(now)`: whether its hit reaction still holds it. */
  constructor(private readonly recovering:(now:number)=>boolean){}
  get state():FighterState{return this.current;}
  get since():number{return this.sinceMs;}
  /** May it start this (without changing anything)? */
  can(event:FighterEvent,now:number):boolean{
    if(event==="reset")return true;
    if(event==="settle"&&reeling(this.current)&&this.recovering(now))return false;
    // Out of a stagger only once recovered (a defence of the next strike
    // aside).
    if(this.current==="staggered"&&event!=="defend"&&event!=="hit"&&event!=="knockdown"&&event!=="defeat"&&this.recovering(now))
      return false;
    return permits(this.current,event);
  }
  /** Applies it if allowed; returns whether it was. */
  send(event:FighterEvent,now:number):boolean{
    const from=this.current;
    const to=event==="reset"?"ready":this.can(event,now)?TARGET[event]:null;
    const t={at:now,from,event,to};
    this.log.push(t);
    this.onTransition?.(t);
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
