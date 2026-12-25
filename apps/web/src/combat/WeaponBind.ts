import {Vector3 as V} from "three";
import {measureProps,type PropFrame,type PropContact} from "../studio/PropCollisionShapes";
import {BODY_IMPACT} from "./BodyImpact";
import type {WeaponSide} from "./WeaponContest";

export type Side="hero"|"enemy";
export type BindAction="push"|"redirect"|"strike"|"release";
export type Pair<T>={hero:T;enemy:T};
export type BindEnd={reason:"separated"|"released"|"timeout"|"pressure"|"redirect"|"strike"|"exhausted";winner?:Side;leaver?:Side};
export type Grip=WeaponSide & {twoHands:boolean};
const other=(id:Side):Side=>id==="hero"?"enemy":"hero";
const sign=(id:Side)=>id==="hero"?1:-1;
const down=(v:number)=>Math.max(0,Math.min(1,v));
const local=(prop:PropFrame,p:V)=>p.clone().applyMatrix4(prop.matrix.clone().invert());
const material=(prop:PropFrame,p:V)=>p.clone().applyMatrix4(prop.matrix);
const crossed=(a:PropFrame,b:PropFrame)=>Math.abs(new V(0,1,0).transformDirection(a.matrix)
  .dot(new V(0,1,0).transformDirection(b.matrix)))<.96;
const pair=(props:Pair<PropFrame>,point:V)=>({hero:local(props.hero,point),enemy:local(props.enemy,point)});

/** Relative bracing force. A short grip-to-contact lever resists turning.
 * Mass adds inertia but cannot substitute for a tired or damaged grip. */
export function bindForce(g:Grip,arm:number){
  const mass=BODY_IMPACT.weapons[g.weapon].massKg;
  return (.65+.7*down(g.muscle))*(.25+.75*down(g.stamina))*down(g.condition)*
    (g.twoHands?1.23:1)*Math.sqrt((3+mass)/4.2)*(.72/(.32+Math.max(.08,arm)));
}

interface Effort {move:BindAction|"brace";at:number}
const brace=():Effort=>({move:"brace",at:-Infinity});
export class BindContest {
  pressure=0;
  readonly effort:Pair<Effort>={hero:brace(),enemy:brace()};
  readonly cost:Pair<number>={hero:0,enemy:0};
  private last:number;
  constructor(readonly began:number){this.last=began;}
  action(id:Side,now:number){
    const e=this.effort[id];
    return now-e.at<520?e.move:"brace";
  }
  canStrike(id:Side,distance:number){
    return distance<=1.65&&this.pressure*sign(id)>=.28;
  }
  available(id:Side,move:BindAction,now:number,distance:number){
    if(move==="release")return true;
    if(move==="strike")return this.canStrike(id,distance);
    return now-this.effort[id].at>=420;
  }
  /** Process both commitments against the same pre-step state. */
  step(now:number,forces:Pair<number>,distance:number,requests:Partial<Pair<BindAction>>):BindEnd|undefined{
    const dt=Math.min(50,Math.max(0,now-this.last))/1000;
    this.last=now;
    if(now-this.began>=2600)return {reason:"timeout"};
    if(requests.hero==="release"||requests.enemy==="release")
      return {reason:"released",leaver:requests.hero==="release"?"hero":"enemy"};
    const moves:Partial<Pair<BindAction>>={};
    for(const id of ["hero","enemy"] as const){
      const move=requests[id];
      if(move&&this.available(id,move,now,distance))moves[id]=move;
    }
    let bonus=0;
    for(const id of ["hero","enemy"] as const){
      const move=moves[id],opponent=other(id);
      if(move==="redirect"){
        const e=this.effort[opponent],age=now-e.at;
        this.cost[id]+=4;
        if(e.move==="push"&&age>=90&&age<=390&&forces[id]*2>=forces[opponent])
          return {reason:"redirect",winner:id};
        bonus-=sign(id)*.24;
      }
      if(move==="strike"){
        this.cost[id]+=5;
        return {reason:"strike",winner:id};
      }
    }
    const force=(id:Side)=>{
      const move=moves[id];
      if(move)this.effort[id]={move,at:now};
      const action=this.action(id,now);
      const push=action==="push";
      this.cost[id]+=dt*(push?18:4);
      return forces[id]*(push?2.25:action==="brace"?1:.65);
    };
    const a=force("hero"),b=force("enemy");
    this.pressure+=bonus+dt*2.55*(a-b)/Math.max(.1,a+b);
    if(Math.abs(this.pressure)>=1)return {reason:"pressure",winner:this.pressure>0?"hero":"enemy"};
  }
}

/** Start only on an actual balanced clash or a held weapon block. The
 * settling phase observes unassisted animation on successive physics ticks.
 * A swept crossing by itself never attaches the two weapons. */
export class WeaponBind {
  contest?:BindContest;
  private samples=1;
  private elapsed=0;
  private last:number;
  private readonly anchors:Pair<V>;
  private readonly shapes:Pair<PropFrame["shapes"]>;
  private prior:Pair<V>;
  slipMps=0;
  readonly point:V;
  readonly arms:Pair<number>;
  private constructor(readonly began:number,props:Pair<PropFrame>,contact:PropContact){
    this.last=began;
    this.point=contact.point.clone();
    this.anchors=pair(props,this.point);
    this.shapes={hero:props.hero.shapes,enemy:props.enemy.shapes};
    this.prior={hero:this.point.clone(),enemy:this.point.clone()};
    this.arms={hero:this.anchors.hero.length(),enemy:this.anchors.enemy.length()};
  }
  static start(now:number,props:Pair<PropFrame>,speed:number){
    if(speed>3.5||!crossed(props.hero,props.enemy))return;
    const c=measureProps(props.hero,props.enemy,now);
    if(!c?.touching||c.gapMeters<-.035||[c.partA,c.partB].some(k=>k==="disc"||k==="box"))return;
    return new WeaponBind(now,props,c);
  }
  observe(now:number,props:Pair<PropFrame>,frozen=false){
    const ms=now-this.last;
    if(ms<0||ms>65||props.hero.shapes!==this.shapes.hero||props.enemy.shapes!==this.shapes.enemy||
      !crossed(props.hero,props.enemy))return false;
    const c=measureProps(props.hero,props.enemy,now);
    if(!c||c.gapMeters>(this.contest ? .012 : .003)||c.gapMeters<-.04)return false;
    const p=this.positions(props);
    if(p.hero.distanceTo(p.enemy)>(this.contest ? .045 : .065))return false;
    if(ms<=0)return true;
    const slip=p.hero.clone().sub(this.prior.hero).sub(p.enemy).add(this.prior.enemy).length();
    this.slipMps=frozen?0:slip*1000/ms;
    this.prior=p;
    if(!this.contest){
      if(slip>ms*.0016||c.point.distanceTo(this.point)>.075)return false;
      // Hit-stop repeats a single pose. It supplies no evidence of a bind.
      if(!frozen){
        this.elapsed+=ms;
        if(++this.samples>=3&&this.elapsed>=50){
          this.contest=new BindContest(now);
          this.point.copy(p.hero).lerp(p.enemy,.5);
        }
      }
    }
    this.last=now;
    return true;
  }
  positions(props:Pair<PropFrame>){
    return {hero:material(props.hero,this.anchors.hero),enemy:material(props.enemy,this.anchors.enemy)};
  }
}

export function chooseBindAction(c:BindContest,seen:BindAction|"brace",distance:number,stamina:number,
  aggression:number,insight:number):BindAction{
  if(stamina<.12||c.pressure>.72)return "release";
  if(c.canStrike("enemy",distance))return "strike";
  if(seen==="push"&&insight>=.48)return "redirect";
  return aggression>=.3||c.pressure<0?"push":"redirect";
}
