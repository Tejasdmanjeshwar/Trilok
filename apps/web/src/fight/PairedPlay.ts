import type {DamageBreakdown} from "@trilok/combat";
import {SequencePlayer} from "@trilok/choreography";
import * as THREE from "three";
import type {SkinContact, WoundKind} from "../effects/SkinWounds";
import type {SkinnedWarrior} from "../actors/SkinnedWarrior";
import {momentOf, startedBy, type Act, type Step} from "../combat/PairedSequence";
import {PAIRED_SEQUENCES} from "../combat/PairedSequences";
import {attackTimeline, reactionTimeline} from "../combat/ActionTimeline";
import {bodyMaterial} from "../effects/CombatEffects";
import {HIT_FLASH, IMPACT_SLOWMO} from "../combat/ImpactFeel";
import {labSlowMotion} from "../core/LabClock";
import {STEP_ROOM_SHARE} from "../combat/BodyImpact";
import type {Fight, Id, Paired} from "./Fight";
import type {Moves} from "./Moves";

/** What it needs of the rest of the fight. */
export type PairedPlayNeeds=Pick<Moves,
  "bodyOf"|"bossFight"|"enemyDropsPlan"|"fallsDead"|"fighterEvent"|"fsm"|"motionTiming"|"notice"|"openGround"|
  "resolveIntent"|"resumeCombat"|"skinned"|"strayRandom"|"targetBody"|"updateHud"|"weaponSide">;
/** What a step finds as it comes. */
interface Scene{
  readonly p:Paired;readonly foe:Id;readonly now:number;
  readonly attacker:Fight["hero"];readonly target:Fight["hero"];
  readonly body:SkinnedWarrior;readonly other:SkinnedWarrior;
  /** From the one who acts to the other; where the wound is now. */
  readonly way:THREE.Vector3;readonly at:THREE.Vector3;
  /** Broken off before its last part. */
  readonly broken:boolean;
}
/** Plays the sequences two fighters go through together (combat/PairedSequences). */
export function createPairedPlay(fight:Fight,moves:PairedPlayNeeds){
  const {duel,labQuery,session,binding,movement,hero,enemy,combatLog,effects,blood,director,reduceMotion,slowmoOff}=fight;
  /** `?stuck=1`: every blow that can start one does (reviews). */
  const forced=labQuery.get("stuck")==="1";
  const low=()=>duel.quality==="low";
  const worded=(text:string,p:Paired,foe:Id)=>text.replace(/\{(\w+)\}/g,(all,word:string)=>
    ({foe,weapon:moves.weaponSide(p.by).weapon,region:p.region,edge:p.edge} as Record<string,string>)[word]??all);

  /** Whether the blow that struck now starts one: from here both are held
   * until it is over (pairedFrame). */
  function startPaired(hit:DamageBreakdown,mark:{skin:SkinContact;kind:WoundKind},way:THREE.Vector3,now:number):boolean{
    const by:Id=hit.attackerId==="hero"?"hero":"enemy",foe:Id=by==="hero"?"enemy":"hero",body=moves.bodyOf(by),target=session.state.actors[foe]!;
    if(!body||session.strike(by)||session.strike(foe)||session.state.counterWindow?.actorId===foe||binding.tracking||
      duel.falling[by]||duel.falling[foe]||by==="hero"&&duel.airborne||foe==="enemy"&&moves.bossFight())return false;
    const edge=mark.kind,played=duel.timesPaired[by],sequence=startedBy(PAIRED_SEQUENCES,{edge,region:hit.actualRegionId,
      share:forced?1:hit.finalDamage/target.maxHp,left:target.hp/target.maxHp,spill:forced?1:duel.spilled[foe]},
      kind=>forced?0:played[kind]??0);
    if(!sequence||!forced&&moves.strayRandom()>=sequence.start.chance[edge]!)return false;
    const {grip,says,kind,durationMs}=sequence;
    if(grip&&!body.catchWeapon(mark.skin,way,grip.depth[edge]!,edge==="stab",grip.shift))return false;
    played[kind]=(played[kind]??0)+1;
    // (It cannot follow up on a blow that holds it.)
    if(session.state.counterWindow)session.state={...session.state,counterWindow:null};
    const steps=new SequencePlayer<Act["type"],Step>();
    steps.start(sequence,now);
    const p=duel.paired={by,sequence,steps,region:hit.actualRegionId!,edge,at:now,skin:mark.skin,
      wound:mark.skin.bone.worldToLocal(mark.skin.point.clone()),brace:null,endsAt:null,waits:false};
    for(const id of ["hero","enemy"] as const){
      movement.halt((id==="hero"?hero:enemy).root,now);
      if(duel.plans[id])if(id==="enemy")moves.enemyDropsPlan("its attack",now,says.why);else duel.plans.hero=null;
    }
    duel.bodyEffects[foe].staggerUntil=Math.max(duel.bodyEffects[foe].staggerUntil,now+durationMs);
    if(by==="hero"){duel.follow=null;duel.weaponWish=null;}
    combatLog.add(now,"contact",by,worded(says.starts,p,foe));
    moves.notice(by==="hero"?says.by:says.foe,by!=="hero");
    return true;
  }

  function said({p,foe,now,broken}:Scene,harm:number):void{
    combatLog.add(now,"contact",p.by,`${worded(broken?p.sequence.says.broken:p.sequence.says.done,p,foe)} after ${Math.round(now-p.at)} ms: ${harm} more harm, hp ${foe} ${session.state.actors[foe]!.hp}`);
  }
  /** What each kind of step does (combat/PairedSequence): one entry each. */
  const acts:{readonly [K in Act["type"]]:(act:Extract<Act,{type:K}>,scene:Scene)=>void}={
    strike({motion,move:moveIds,reachMeters,landsMs,stepMs,restMs},{p,now,attacker,target,body}){
      const sequence={durationMs:landsMs+restMs,cues:[{type:"melee_impact",atMs:landsMs}]},move=session.catalog.attacks[moveIds[p.by]];
      // Up to it at once, to where the blow reaches.
      const reach=move?.reachMeters??reachMeters,shape=moves.targetBody(target),intent=moves.resolveIntent(attacker,target,move,motion,shape,now),timing=moves.motionTiming(sequence);
      const plan=(meters:number)=>body.planStrike(motion,timing,meters,reach,stepMs,shape,intent);
      const stop=plan(movement.separation(attacker.root,target.root))?.stopMeters;
      if(stop!==undefined){plan(stop);movement.approach(attacker.root,target.root,stop,now,stepMs);}
      const {grip}=p.sequence,held=grip?grip.outMs-grip.fromMs:0;
      moves.fighterEvent(attacker,"attack",now,attackTimeline(p.sequence.id,[landsMs],sequence.durationMs+held,["melee"]));
      attacker.play(motion,timing);
    },
    jolt({who,way,deg},{body,other,way:on}){
      const s=way==="on"?1:-1;
      (who==="by"?body:other).jolt({x:on.x*s,z:on.z*s},deg);
    },
    contact({power},{body,at,way,now}){
      effects.impact(bodyMaterial("kick",false,false),body.kickingFoot()?.tip??at,way,power,now,low(),"hit");
    },
    note({text},{p,foe,now}){combatLog.add(now,"contact",p.by,worded(text,p,foe));},
    let_go(_,{body}){body.freeWeapon();},
    bleed({spill},{at,way,now}){
      const out=way.clone().negate().setY(.35).normalize();
      blood.spray(at,out.clone().multiplyScalar(3),out,spill,now,low());
      effects.mist(at,out.clone().multiplyScalar(1.2),spill,now);
    },
    shake({shake,kick}){director.impact(shake,kick);},
    harm({share},scene){
      const {foe}=scene,{hp,maxHp}=session.state.actors[foe]!,harm=share==="all"?hp:Math.min(hp,Math.max(1,Math.round(maxHp*share)));
      if(harm>0)session.suffer(foe,harm);
      moves.updateHud();
      said(scene,harm);
    },
    reel({sendsMps,how},{p,foe,target,other,way,now}){
      if(other.limp||other.floored||moves.fsm(target).state==="down")return;
      other.hitFrom({x:way.x,z:way.z},p.region);other.hitWeight("heavy");
      if(!reduceMotion)other.flash(HIT_FLASH.strength.heavy);
      movement.halt(target.root,now);
      if(session.state.actors[foe]!.hp<=0){
        if(!slowmoOff){const c=IMPACT_SLOWMO.finishingBlow;labSlowMotion(c.scale,c.ms+110,c.easeMs,110);}
        moves.fallsDead(foe,way.clone().multiplyScalar(sendsMps),now,how);
        return;
      }
      // On its own feet, back the way it is sent, if there is room.
      const step=other.stepReaction(),back=new THREE.Vector3(0,0,-1).applyQuaternion(target.root.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
      const free=step?moves.openGround(back,step.meters,false,target):0;
      if(step&&free<step.meters*STEP_ROOM_SHARE)other.dropStepReaction();
      moves.fighterEvent(target,"hit",now,reactionTimeline("heavy"));
      target.play("hit_heavy");
      if(step&&other.stepTaken)movement.carry(target.root,back,now,step.ms,Math.min(step.meters,free),step.profile);
    },
  };
  /** (The table has an entry of each act's own kind: the compiler cannot
   * follow that through the union.) */
  const perform=(act:Act,scene:Scene)=>(acts[act.type] as (act:Act,scene:Scene)=>void)(act,scene);

  /** The sequence under way, a frame on. */
  function pairedFrame(now:number):void{
    const p=duel.paired;
    if(!p)return;
    if(p.endsAt!==null){
      if(now<p.endsAt)return;
      duel.paired=null;
      if(p.waits)moves.resumeCombat(now);
      return;
    }
    const {sequence,by}=p,{grip,brace}=sequence;
    const foe:Id=by==="hero"?"enemy":"hero",attacker=by==="hero"?hero:enemy,target=foe==="hero"?hero:enemy;
    const body=moves.skinned(attacker)!,other=moves.skinned(target)!;
    const way=target.root.position.clone().sub(attacker.root.position).setY(0).normalize();
    const broken=!!(duel.falling.hero||duel.falling.enemy||body.limp||other.limp||grip&&!body.weaponCaught);
    p.skin.bone.updateWorldMatrix(true,false);
    const at=p.skin.bone.localToWorld(p.wound.clone()),scene:Scene={p,foe,now,attacker,target,body,other,way,at,broken};
    if(!broken){
      for(const step of p.steps.advance(now)?.cues??[])perform(step,scene);
      const moment=momentOf(sequence,now-p.at);
      if(brace&&moment.braced>0&&!p.brace){const foot=body.kickingFoot();if(foot)p.brace=other.bracePoint(foot.tip,at,brace.onto);}
      if(grip)body.pullWeapon(moment.out*(grip.depth[p.edge]!+grip.clear),p.brace,moment.braced);
      if(now<p.at+sequence.durationMs)return;
    }
    p.endsAt=now+sequence.afterMs;
    for(const act of sequence.ends)perform(act,scene);
    if(!sequence.ends.some(act=>act.type==="harm"))said(scene,0);
  }
  return {startPaired,pairedFrame};
}
