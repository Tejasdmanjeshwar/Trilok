import {Vector3 as V} from "three";
import type {SkinnedWarrior} from "../actors/SkinnedWarrior";
import type {WeaponSide} from "./WeaponContest";
import {WeaponBind,bindForce,chooseBindAction,type BindAction,type BindEnd,type Pair,type Side} from "./WeaponBind";

const ids=["hero","enemy"] as const;
type Hands=Pair<NonNullable<ReturnType<SkinnedWarrior["bindWeapon"]>>>;
const frames=(hands:Hands)=>({hero:hands.hero.frame,enemy:hands.enemy.frame});
type Mind={perceptionDelayTicks:number;aggression:number;insight?:number};
interface Hooks {
  actor(id:Side):SkinnedWarrior;
  side(id:Side):WeaponSide;
  mind():Mind;
  spend(id:Side,points:number,now:number):void;
  log(now:number,message:string):void;
  enter(now:number):void;
  exit(now:number,end:BindEnd):void;
}

/** One contact pair per duel. Only the observed settling phase can enter
 * a contest. Body clearance always has the last word on the resulting pose. */
export class LiveBind {
  private link:WeaponBind|undefined;
  private request:BindAction|undefined;
  private decideAt=0;
  private lastAIRead:BindAction|"brace"="brace";
  private source="";
  private recoil:(()=>void)|undefined;
  private totals={candidates:0,entered:0,separated:0};
  constructor(private readonly hooks:Hooks){}
  get contest(){return this.link?.contest;}
  get slipMps(){return this.link?.slipMps??0;}
  get active(){return !!this.contest;}
  get tracking(){return !!this.link;}
  report(){
    const c=this.contest;
    return {...this.totals,phase:c?"bound":this.link?"settling":"free",source:this.source,
      pressure:c?.pressure,actions:c?.effort,levers:this.link?.arms};
  }
  reset(){
    this.link=undefined;this.request=undefined;this.recoil=undefined;this.source="";
    this.totals={candidates:0,entered:0,separated:0};
  }
  private hands(){
    const hero=this.hooks.actor("hero").bindWeapon(),enemy=this.hooks.actor("enemy").bindWeapon();
    return hero&&enemy?{hero,enemy}:null;
  }
  offer(now:number,source:"clash"|"block",speed:number,recoil:()=>void){
    const hands=this.hands();
    const link=!this.link&&hands&&WeaponBind.start(now,frames(hands),speed);
    if(!link){recoil();return;}
    this.link=link;
    this.source=source;
    this.recoil=recoil;
    this.totals.candidates++;
  }
  choose(action:BindAction){
    if(this.active)this.request=action;
  }
  /** Move both material points together, through the existing one- or
   * two-handed arm solver. Never move roots to repair a lost bind. */
  pose(now:number){
    const link=this.link,c=link?.contest;
    if(!link||!c)return;
    const hands=this.hands();
    if(!hands||!link.observe(now,frames(hands)))return this.finish(now,{reason:"separated"});
    const locations=link.positions(frames(hands));
    const axis=this.hooks.actor("enemy").root.position.clone().sub(this.hooks.actor("hero").root.position).setY(0).normalize();
    const age=now-c.began;
    const turn=Number(c.action("hero",now)==="redirect")-Number(c.action("enemy",now)==="redirect");
    const target=link.point.clone().addScaledVector(axis,c.pressure*.135)
      .addScaledVector(new V(axis.z,0,-axis.x),turn*.075);
    target.y+=.012*Math.sin(age*.018)+.005*Math.sin(age*.047);
    for(const id of ids){
      const p=locations[id];
      const goal=target.clone().sub(p).clampLength(0,.018).add(p);
      if(!this.hooks.actor(id).steerContact(hands[id].object,p,goal))return this.finish(now,{reason:"separated"});
    }
  }
  /** Read both fighters only after body and weapon obstruction corrections. */
  tick(now:number,distance:number,valid:boolean,settled:boolean,frozen=false){
    const link=this.link;
    if(!link)return;
    const hands=this.hands(),wasBound=this.active;
    if(!valid||!hands||!link.observe(now,frames(hands),frozen))return this.finish(now,{reason:"separated"});
    const c=link.contest;
    if(!c)return;
    const mind=this.hooks.mind();
    if(!wasBound){
      this.recoil=undefined;
      this.totals.entered++;
      this.lastAIRead="brace";
      this.decideAt=now+Math.max(180,mind.perceptionDelayTicks);
      this.hooks.enter(now);
      this.hooks.log(now,`bind from ${this.source}, levers ${link.arms.hero.toFixed(2)} / ${link.arms.enemy.toFixed(2)} m`);
    }
    const h=this.hooks.side("hero"),e=this.hooks.side("enemy");
    if(!settled||frozen){
      if(now-c.began>320||this.request==="release")this.finish(now,{reason:"separated"});
      return;
    }
    if(Math.min(h.stamina,e.stamina)<=.01){
      const winner=h.stamina>e.stamina?"hero":"enemy";
      return this.finish(now,h.stamina===e.stamina?{reason:"timeout"}:{reason:"exhausted",winner});
    }
    const moves:Partial<Pair<BindAction>>={};
    if(this.request&&c.available("hero",this.request,now,distance))moves.hero=this.request;
    this.request=undefined;
    const delay=Math.max(105,mind.perceptionDelayTicks);
    const observed=c.effort.hero;
    if(now-observed.at>=delay)this.lastAIRead=c.action("hero",now);
    if(now>=this.decideAt){
      moves.enemy=chooseBindAction(c,this.lastAIRead,distance,e.stamina,mind.aggression,mind.insight??.5);
      this.decideAt=now+Math.max(440,delay+265);
    }
    const forces={hero:bindForce({...h,twoHands:hands.hero.twoHands},link.arms.hero),
      enemy:bindForce({...e,twoHands:hands.enemy.twoHands},link.arms.enemy)};
    const result=c.step(now,forces,distance,moves);
    for(const id of ids){
      this.hooks.spend(id,c.cost[id],now);
      c.cost[id]=0;
    }
    if(moves.hero||moves.enemy)this.hooks.log(now,`bind choices ${moves.hero??"-"} / ${moves.enemy??"-"}, force ${forces.hero.toFixed(2)} / ${forces.enemy.toFixed(2)}, pressure ${c.pressure.toFixed(2)}`);
    if(result)this.finish(now,result);
  }
  private finish(now:number,end:BindEnd){
    const contest=this.contest;
    const recoil=this.recoil;
    this.link=undefined;this.recoil=undefined;this.request=undefined;
    if(end.reason==="separated")this.totals.separated++;
    if(!contest){recoil?.();return;}
    this.hooks.log(now,`bind ended ${end.reason} ${end.winner??end.leaver??""} after ${Math.round(now-contest.began)} ms, pressure ${contest.pressure.toFixed(2)}`);
    this.hooks.exit(now,end);
  }
}
