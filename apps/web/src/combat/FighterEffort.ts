import {BODY_IMPACT} from "./BodyImpact";
import type {WeaponSide} from "./WeaponContest";

export type EffortIntent="rapid"|"slash"|"heavy_strike"|"thrust"|"feint"|"counter"|"kick"|"draw";
export interface Capability extends Omit<WeaponSide,"heavy"|"drive"> {
  heightM:number; gripSpanM:number; weight:number; health:number; fatigue:number;
  balance:number; mobility:number; specialist:boolean;
  aggression:number; composure:number; insight:number; reflex:number;
  threatened:boolean; guardUp:boolean;
}
const clamp=(x:number,min=0,max=1)=>Math.max(min,Math.min(max,x));
// Fraction of available drive and braking demand. The clip owns the
// underlying arc, so a short jab can still land before a committed cut.
const effort:Record<EffortIntent,readonly [number,number]>={
  rapid:[.68,.76],slash:[.78,1],heavy_strike:[.98,1.24],thrust:[.8,.92],
  feint:[.56,.72],counter:[.87,.85],kick:[.88,1.1],draw:[.8,1],
};

export interface SwingEffort {
  rate:number; recovery:number; redirect:number; surge:boolean;
  inertia:number; acceleration:number; momentum:number;
}

/** One fighter's short-lived stress response. Previewing a move must never
 * spend the reserve. Only an accepted action can commit the burst. */
export class FighterEffort {
  private hurtAt=-Infinity;
  private shock=0;
  private armPain=0;
  private spentAt=-Infinity;
  redirect=1;
  hurt(now:number,share:number,region?:string|null){
    const remaining=this.remaining(now);
    this.armPain=clamp(this.armPain*remaining+(region?.endsWith("_arm")?share:0));
    this.shock=clamp(share+this.shock*remaining);
    this.hurtAt=now;
  }
  private remaining(now:number){return clamp(1-(now-this.hurtAt)/5000);}
  commit(plan:SwingEffort,now:number){
    this.redirect=plan.redirect;
    if(plan.surge)this.spentAt=now;
  }
  plan(c:Capability,intent:EffortIntent,now:number):SwingEffort{
    const [drive,brake]=effort[intent];
    const leg=intent==="kick",draw=intent==="draw";
    const skill=.45*c.insight+.35*c.reflex+.2*Number(c.specialist);
    const control=clamp(.55*skill+.45*c.composure);
    const pressure=this.shock*this.remaining(now);
    const crash=clamp(1-(now-this.spentAt)/8000);
    // A fresh severe wound, immediate danger and a committed response
    // must coincide. Repeated attacks at low HP cannot refresh the burst.
    const surge=now-this.spentAt>30000&&this.hurtAt>this.spentAt&&
      c.health>0&&c.health<.3&&pressure>.1&&c.threatened&&drive>=.85&&
      c.stamina>.14&&c.balance>=.8&&c.mobility>.6&&
      c.aggression*.45+c.composure*.35+c.reflex*.2+pressure>.9;
    const fatigue=c.fatigue*(surge ? .35 : 1);
    // A defensive cut retains room to return to guard. Recent arm pain
    // limits grip effort. The existing wound effect supplies leg mobility.
    const restrained=c.guardUp&&(intent==="slash"||intent==="rapid"||intent==="thrust");
    const pain=leg?0:this.armPain*this.remaining(now)*(surge ? .2 : .6);
    const intentDrive=drive*(restrained ? .85 : 1)*(1+.12*(c.aggression-.5)-pressure*(1-control)*.3);
    const strength=.78+.42*c.muscle+.1*(c.weight-.5);
    const available=strength*(1-pain)*(.91+.18*control)*(1-.22*fatigue)*(1-.14*(1-c.health))*
      clamp(c.balance,.65,1.08)*(.65+.35*c.mobility)*(surge?1.28:1-.12*crash);
    // Equivalent rotational load about the grip. Radius of gyration is
    // authored alongside mass. Thrusts accelerate mostly in translation.
    const weapon=BODY_IMPACT.weapons[c.weapon];
    const scale=clamp(c.heightM/1.78,.75,1.3);
    const limb=(leg ? .48 : .28)*scale**2;
    const load=leg?BODY_IMPACT.kick.massKg*.24**2:draw?0:
      weapon.massKg*weapon.gyrationM**2*(intent==="thrust" ? .45 : 1);
    const inertia=limb+load;
    const leverage=leg?1:(draw?1:1+clamp(c.gripSpanM*2.5,0,.4))*(.85+.15*c.condition);
    // Effective torque in N m. Use a bounded rate relative to the
    // authored motion to retain its weight and the rig's windup limits.
    const acceleration=48*available*intentDrive*leverage/inertia;
    const rate=clamp((acceleration/(leg?48:draw?136:95))**.18,.76,1.16);
    const omega=draw?0:rate*(leg?BODY_IMPACT.kick.swingMps:weapon.swingMps)/(.65*scale+(leg ? .35 : weapon.gyrationM));
    const momentum=inertia*omega;
    const resistance=momentum/(8*available*leverage);
    const redirect=clamp((.88+.24*control)/(1+.38*resistance*brake),.48,1);
    const recovery=clamp((restrained ? .85 : 1)*brake*(.6+.52*resistance+.18*fatigue+.13*crash+(surge ? .35 : 0)),.75,1.55);
    return {rate,recovery,redirect,surge,inertia,acceleration,momentum};
  }
}

/** Apply the same rate to each marker, leaving the approach untouched. */
export function swingTimes(hits:readonly number[],runMs:number,rate:number):number[]{
  return hits.map(t=>runMs+Math.round((t-runMs)/rate));
}
