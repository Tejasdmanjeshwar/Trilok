import {labNow} from "../core/LabClock";
import {ESCAPE_INSIDE_METERS, escapePlan, escapeRoom, ESCAPE_ROOM_CONFIG} from "../movement/CombatSpacing";
import type {AnimatedWarrior} from "../actors/AnimatedWarrior";
import {PURSUIT} from "@trilok/combat-ai";
import * as THREE from "three";
import {BODY_TRACKING} from "../movement/CombatMovementController";
import {
  EVASION_CONFIG, type EvasionWay, jumpTier, type EvasionOption, evasionRead, chooseEvasion, JUMP_ABILITY
} from "../actors/Evasion";
import {FIGHTER_STATE_RULES} from "../combat/FighterStates";
import {defenceTimeline} from "../combat/ActionTimeline";
import {BODY_CONDITION} from "../combat/BodyCondition";
import type {DodgeTravel} from "../actors/SkinnedWarrior";
import {LAB_PLAYER_LOOK} from "../actors/LabOpponents";
import {LAB_SHORT_DODGES} from "../actors/SkinnedWarriorMotions";
import {planDodge} from "../actors/StrikeLine";
import {forwardDodgeDeg} from "../combat/SpacingBrain";
import {angleDeg} from "../combat/HitDirection";
import {defenseOpeningTick} from "../combat/BufferedDefense";
import type {Fight} from "./Fight";
import type {Moves} from "./Moves";
import {
  ESCAPE_MAX_SPEED, LOW_SWING, ESCAPE_ROLL, OUTSKIRTS, DODGE_EDGE_METERS, ROLL_SPEED_SHARE, DEFENCE_RECOVERY_MS,
  REFLEX_SLIP, ARROW_LATE_MS, ROLL_INTENT_HOLD_MS, DODGE_BACK_MS
} from "./tuning";

/** How far an escape carries the archer (m), and a strafe's length (ms). */
// Owner (16 Dec): a bow is light: the archer's backpedal tops 3.8 m/s (3 before).
const ESCAPE_METERS=2.4,ESCAPE_STEP_MS=620;
/** R3.1: a dodge on a strike. A clip with its own travel (a back hop, a duck
 * back) moves the body by it; an in-place one (a sway, a roll on the spot)
 * gets a short step rather than a 2 m skate. */
/** How far a reaction dodge carries the body: back out of a blade's reach,
 * or sideways off an arrow's line (m). */
const DODGE_CLEAR_METERS=EVASION_CONFIG.hop.meters,DODGE_SIDE_METERS=EVASION_CONFIG.sidestep.meters;
const DODGE_SIDE_MS=EVASION_CONFIG.sidestep.ms;
/** Physics stage 1: a dodge on its clip's curve covers the clip's own
 * ground, a tired body a little less (the stamina's dodge distance, never
 * under this share, so the feet still read as the clip's steps). */
const DODGE_CLIP_MIN_SHARE=.8;
/** A partial (grazed) dodge only sways: the blow still clips the body
 * (the rules deal it chip damage). Measured before: a partial dodge carried
 * the body 0.9 m clear and the weapon struck 0.8-2.4 m short of it. */
const DODGE_GRAZE_METERS=.2;
/**
 * 6c close-out: knees bent ahead of repeated low swings (owner plan). A
 * melee blow whose blade comes in below belowHipShare of the defender's
 * hip height counts as low; after `after` low blows in a row the defender
 * lowers its stance (a body cue, the same for both) until a blow comes in
 * high or none comes for holdSeconds.
 */
/**
 * 7a: what a blow taken on the guard costs the body (stamina points, by
 * grade: a perfect parry turns it for almost nothing, a block absorbs it).
 * A heavy strike costs heavyFactor times as much; a shield shieldFactor.
 * A block taken below giveWayBelow of the stamina gives way: the guard is
 * driven aside, off balance (no defence) for giveWayMs. The same for both.
 */
const GUARD_STAMINA={perfect:.5,good:2,partial:4,heavyFactor:2,shieldFactor:.6,giveWayBelow:.15,giveWayMs:700};
/** Owner (24 Dec): a blow high enough to pass overhead is ducked, which
 * keeps the fighter in reach to answer it (the dodge's opening). The player
 * means to by dodging with no direction; an opponent with a blade by its
 * temper. Whether it clears is the blade's path (Evasion), as it reads it. */
const DUCK={chance:.45,aggressionWeight:.8};
/** 6c: the blade around its coming strike (seconds of clip) that an
 * evasion is tested against. */
const EVASION_BLADE_OFFSETS=[-.12,-.08,-.04,0,.04,.08,.12] as const;
const EVASION_TRAVEL:Readonly<Record<EvasionWay,DodgeTravel>>={back:"back",left:"left",right:"right",duck:"short",jump:"jump"};
/** Owner (16 Dec): the short dodge (LAB_SHORT_DODGES). slipRegions: the
 * regions a shot is slipped from (the body bends, the feet stay); below
 * them it steps aside for stepMs of its side dodge's own stride (0.5-0.6 m
 * on a balanced body), the clip handed back to the guard as the step ends. */
const SHORT_DODGE={slipRegions:["head","neck"] as readonly string[],stepMs:320};
/**
 * Owner (16 Dec): a fighter running (a charge, a closing step) dodges an
 * arrow in its stride: the run goes on, the dodge layered on it. A shot at
 * the head: the upper body slips. Below: a quick side step, its ground laid
 * over the run (the run's path shifts with it), the body leaning into it.
 * The same rule for both fighters.
 */
const STRIDE_DODGE={minMps:1.5,meters:.55,ms:240,leanDeg:12};
/** Owner (16 Dec): a dive straight back turned the archer's back on the
 * blade ("looks wrong direction"): the roll's way turns at most
 * ROLL_MAX_TURN_DEG from facing its threat (deg), back and across, the
 * side with more room. 6d (seed 13): nor does it close on its threat: the
 * way the dodge chose is kept from the dodge's start, and a dodge that
 * carried the archer past the blade left it pointing at the swordsman (7
 * deg from facing, the roll ending 1.14 m from it and its counter refused
 * as too close). So it turns at least ROLL_MIN_TURN_DEG (across). */
const ROLL_MAX_TURN_DEG=110,ROLL_MIN_TURN_DEG=90;

/** What it needs of the rest of the fight. */
export type EvasionsNeeds=Pick<Moves,
  "aggressionOf"|"applyMoveEffects"|"bowEquipped"|"considerPress"|"fighterEvent"|"holdsExchange"|"mobility"|
  "pendingMelee"|"resumeCombat"|"skinned"|"spacingClass"|"strayRandom"|"updateHud">;
/** Getting out of a blow's or an arrow's way: escapes, rolls, slips, dodges on the move. */
export function createEvasions(fight:Fight,moves:EvasionsNeeds){
  const {duel,manual,skinnedActors,hero,enemy,movement,legacyMotion,sound,session,combatLog,desired,HERO_NATURE,
    fighters,heroHitVolumes,enemyHitVolumes}=fight;
  /** An archer acting while a melee fighter is close escapes first. */
  function needsEscape(actorId:"hero"|"enemy",ranged:boolean):boolean{
    if(manual&&actorId==="hero")return false;
    if(!skinnedActors||!ranged)return false;
    const other=actorId==="hero"?"enemy":"hero";
    if(moves.spacingClass(other)!=="melee")return false;
    // Pinned after its own miss: it acts from where it stands.
    if(duel.afterMissClose?.id===other||duel.missPin?.archer===actorId&&labNow()<duel.missPin.until)return false;
    const [a,b]=actorId==="hero"?[hero,enemy]:[enemy,hero];
    return movement.separation(a.root,b.root)<ESCAPE_INSIDE_METERS;
  }
  /** The escape: a backstep, or a sidestep toward the centre at the arena's
   * edge. Returns how long it takes (ms). */
  function escape(actor:AnimatedWarrior,threat:AnimatedWarrior,now:number):number{
    moves.fighterEvent(actor,"move",now);
    // Arena aware (owner): straight back when open, else a diagonal or a
    // sidestep toward open ground (CombatSpacing.escapePlan).
    const plan=escapePlan(actor.root.position,threat.root.position,ESCAPE_METERS);
    // A blade near it may run it down (PURSUIT): a backpedal is slower than a run.
    // (In its own turn it is coming already: its attack follows the retreat.)
    if(!moves.holdsExchange(threat===hero?"hero":"enemy"))
      moves.considerPress(threat===hero?"hero":"enemy","pursues the retreat",now,PURSUIT.withinMeters);
    const body=moves.skinned(actor);
    // Skinned (current motion): a back-pedal or strafe the gait shows, at a
    // run's pace (the back hop with a 2.6 m dash peaked at 40 m/s and left
    // its dodge clip playing after the move ended: owner's log, 11 Dec).
    if(plan.way==="back"&&(!body||legacyMotion)){
      body?.pickDodge("back");
      // R3.1: the back hop's own clip carries the body (2.3 m); the proxy
      // and the pre-R3 review are moved.
      const own=body?.dodgeTravelMeters()??0;
      actor.play("dodge");
      if(own<=0)movement.dodge(actor.root,threat.root,now,700,2.6,"back");
      sound.play("ui");
      return own>0?900:760;
    }
    // A strafe the gait shows (not an in-place dodge clip skated across the
    // floor), at a run's pace: ~3.9 m/s average, under the moving limit.
    if(body&&!legacyMotion)actor.play("idle");
    else{body?.pickDodge("side");actor.play("dodge");}
    // At most a jog's pace: there is no sideways or backward sprint clip
    // (a 3.9 m/s sideways escape failed the frame, "no verified authored
    // clip for sprint right": owner's log, 11 Dec).
    // Tired, slower (stamina).
    const ms=Math.max(ESCAPE_STEP_MS,plan.to.distanceTo(actor.root.position)/ESCAPE_MAX_SPEED*1000)/moves.mobility(actor===hero?"hero":"enemy").speed;
    const given=backAwayTo(actor,plan.to,now,ms);
    sound.play("ui");
    return given+60;
  }
  /** Owner (16 Dec): a step away from a blade (keeping range, making room)
   * is work at any pace: its ground is paid as backing away (stamina
   * backCost), not as a free walk. Returns the step's time (ms). */
  function backAwayTo(actor:AnimatedWarrior,to:THREE.Vector3,now:number,ms:number,
    speeds?:{readonly start:number;readonly end:number}):number{
    const given=movement.stepTo(actor.root,to,now,ms,speeds);
    duel.backingUntil[actor===hero?"hero":"enemy"]=now+given+BODY_TRACKING.overtimeMs;
    return given;
  }
  const dodgeShare=(dodgeDistance:number)=>Math.max(DODGE_CLIP_MIN_SHARE,Math.min(1,dodgeDistance));
  /** How far from `from` along the flat unit `dir` until the circle (centre
   * at the origin, `radius`) is crossed (0 when already outside). */
  function rayToCircle(from:THREE.Vector3,dir:THREE.Vector3,radius:number):number{
    const px=from.x,pz=from.z,dx=dir.x,dz=dir.z;
    const b=px*dx+pz*dz,c=px*px+pz*pz-radius*radius;
    if(c>0)return 0;
    return -b+Math.sqrt(Math.max(0,b*b-c));
  }
  /** The fastest a move on a travel curve goes (m/s). */
  function peakMps(profile:((t:number)=>number)|undefined,meters:number,ms:number):number{
    if(!profile||ms<=0)return meters/Math.max(ms,1)*1000;
    let peak=0;const n=96;
    for(let i=1;i<=n;i++)peak=Math.max(peak,(profile(i/n)-profile((i-1)/n))*n);
    return peak*meters/(ms/1000);
  }
  function guardTaken(id:"hero"|"enemy",moveId:string,grade:string,now:number):void{
    if(grade!=="perfect"&&grade!=="good"&&grade!=="partial")return;
    const move=session.catalog.attacks[moveId];
    const heavy=move?.intent==="heavy_strike";
    const shield=(session.state.actors[id]?.carriedDefenseMoveIds??[]).includes("shield_guard")&&moves.bowEquipped(id)===false;
    const tiredBefore=duel.stamina.share(id)<GUARD_STAMINA.giveWayBelow;
    const points=GUARD_STAMINA[grade]*(heavy?GUARD_STAMINA.heavyFactor:1)*(shield?GUARD_STAMINA.shieldFactor:1);
    duel.stamina.effort(id,"guard",points,now);
    combatLog.add(now,"defence",id,`${grade==="partial"?"blocks":grade==="perfect"?"parries perfectly":"parries"} `+
      `${moveId}${shield?" on its shield":""}: ${points.toFixed(1)} stamina`);
    if(grade==="partial"&&tiredBefore)combatLog.add(now,"defence",id,"its guard gives way: too tired to hold the blow");
    if(grade==="partial"&&tiredBefore)moves.applyMoveEffects(id,moveId,[{kind:"off_balance",ms:GUARD_STAMINA.giveWayMs}],now);
  }
  function noteSwingHeight(attackerId:"hero"|"enemy",defenderId:"hero"|"enemy",now:number):void{
    const blade=moves.skinned(attackerId==="hero"?hero:enemy)?.visibleStrike(),body=moves.skinned(defenderId==="hero"?hero:enemy);
    if(!blade||!body)return;
    const defender=defenderId==="hero"?hero:enemy;
    const height=blade.tipWorld.y-defender.root.position.y,low=height<LOW_SWING.belowHipShare*body.hipHeightMeters;
    const s=duel.lowSwings[defenderId],was=s.count>=LOW_SWING.after;
    s.count=low?s.count+1:0;s.at=now;
    if(s.count>=LOW_SWING.after&&!was)combatLog.add(now,"move",defenderId,
      `lowers its stance: ${s.count} low swings in a row (the last at ${height.toFixed(2)} m)`);
  }
  /** Ends a phase into the next turn or action, unless a rolled opening holds it. */
  function resumeUnlessRolled(now:number):void{
    if(!rolledOpeningHolds(now)){moves.resumeCombat(now);return;}
    if(duel.turnHeld!==duel.presentation){duel.turnHeld=duel.presentation;
      combatLog.add(now,"phase","-",`${duel.presentation} held: ${duel.rolledOpening!.actorId}'s rolled opening opens in ${Math.max(0,Math.round(duel.rolledOpening!.opensTick-now))} ms`);}
  }
  /** A perfect dodge that is about to roll: its opening is not shown or taken
   * until the roll has deferred it (it opens as the fighter comes up). */
  const rollPending=(id:string):boolean=>duel.afterDodgeSpacing?.cause==="roll"&&duel.afterDodgeSpacing.id===id;
  function rolledOpeningHolds(now:number):boolean{
    const w=session.state.counterWindow;
    if(!duel.rolledOpening||!w||w.actorId!==duel.rolledOpening.actorId||w.opensTick!==duel.rolledOpening.opensTick||now>w.closesTick)
      duel.rolledOpening=null;
    return !!duel.rolledOpening;
  }
  /** 6c: the earned escape roll (ESCAPE_ROLL); false when it cannot roll
   * (no clip for its weapon, or no room), the caller then carries it on. */
  function escapeRollMove(id:"hero"|"enemy",now:number):boolean{
    const actor=id==="hero"?hero:enemy,threat=id==="hero"?enemy:hero;
    const body=moves.skinned(actor);
    if(!body)return false;
    const mob=moves.mobility(id);
    // What the dodge itself covered counts against the whole move.
    const dodged=duel.dodgeFrom[id]?duel.dodgeFrom[id]!.distanceTo(actor.root.position):0;
    const want=Math.min(ESCAPE_ROLL.meters*mob.dodgeDistance,ESCAPE_ROLL.totalMeters-dodged);
    const plan=escapePlan(actor.root.position,threat.root.position,want);
    // Owner (15 Dec): the roll carries on the way its dodge was heading.
    const planned=plan.to.clone().sub(actor.root.position).setY(0);
    const wayOut=capRollTurn(actor,threat,duel.rollWay[id]??(planned.lengthSq()>1e-6?planned:actor.root.position.clone().sub(threat.root.position)));
    duel.rollWay[id]=null;
    const roomOut=rayToCircle(actor.root.position,wayOut,OUTSKIRTS.radius-DODGE_EDGE_METERS);
    let meters=Math.min(want,roomOut);
    if(meters<ESCAPE_ROLL.minMeters)return false;
    const rate=ESCAPE_ROLL.rate*mob.speed;
    const kneel=ESCAPE_ROLL.riseIntoDraw&&ESCAPE_ROLL.exit==="kneel"&&moves.bowEquipped(id)&&session.state.counterWindow?.actorId===id;
    let roll=body.escapeRoll(rate,kneel,meters);
    if(!roll)return false;
    // Owner (16 Dec): the dive always shows (the clip starts by
    // LAB_ROLL_TRIM.maxStartSeconds): the roll covers the clip's own travel
    // from there, past the dodge's share if need be, or, with no room for
    // it, there is no roll (the hop and the spacing carry it on).
    if(roll.clipMeters!==undefined&&roll.clipMeters>meters+.05){
      if(roll.clipMeters>roomOut){
        combatLog.add(now,"move",id,`no room to roll (the dive needs ${roll.clipMeters.toFixed(2)} m, ${roomOut.toFixed(2)} m to the edge)`);
        body.cancelEscapeRoll();
        return false;
      }
      meters=roll.clipMeters;
      roll=body.escapeRoll(rate,kneel,meters)??roll;
    }
    const away=wayOut.clone().multiplyScalar(meters);
    const to=actor.root.position.clone().add(away);
    const way=wayOut;
    // Never faster than a defending body moves (FIGHTER_STATE_RULES): the
    // whole roll trimmed to 2.8 m peaked at 5.5 m/s. Played slower instead,
    // so its feet still match its travel.
    const peak=peakMps(roll.profile,meters,roll.ms),limit=FIGHTER_STATE_RULES.defending.maxSpeed*ROLL_SPEED_SHARE;
    if(peak>limit){roll=body.escapeRoll(rate*limit/peak,kneel,meters)??roll;}
    const ms=roll.ms;
    body.suppressDodgeTravel();
    moves.fighterEvent(actor,"defend",now,defenceTimeline("escape-roll",ms,DEFENCE_RECOVERY_MS,["evade"]));
    actor.play("dodge");
    // The body follows the trimmed clip's own travel (6c close-out).
    movement.dodgeAway(actor.root,away,now,ms,meters,roll.profile);
    duel.rollFacing={id,yaw:Math.atan2(away.x,away.z),ends:now+ms};
    const opens=session.deferCounterWindow(id,now+ms);
    if(opens)duel.rolledOpening={actorId:id,opensTick:session.state.counterWindow!.opensTick};
    // 6d stage C: the draw starts at the roll's lowest point (drawLeadMs),
    // so the shot looses as the roll ends (owner, 16 Dec).
    if(opens&&ESCAPE_ROLL.riseIntoDraw&&moves.bowEquipped(id))duel.rollRise={id,at:now+Math.max(0,ms-roll.drawLeadMs)};
    moves.updateHud();
    combatLog.add(now,"move",id,`rolls clear after the perfect dodge: ${Math.round(THREE.MathUtils.radToDeg(threat.root.position.clone().sub(actor.root.position).setY(0).angleTo(way)))} deg from facing the blade, ${meters.toFixed(2)} m in ${Math.round(ms)} ms, `+
      `${to.distanceTo(threat.root.position).toFixed(2)} m from the opponent (the dodge covered ${dodged.toFixed(2)} m; `+
      `clip from ${roll.startSeconds.toFixed(2)} s, ${roll.clipMeters?Math.round(meters/roll.clipMeters*100):"?"}% of its travel)`+
      (opens?"; its opening waits until it comes up"+(kneel?", kneeling":""):""));
    return true;
  }
  function meansToDuck(id:"hero"|"enemy"):boolean{
    if(moves.bowEquipped(id)||duel.wounds[id].lameness()>=BODY_CONDITION.lameFrom)return false;
    return id==="hero"&&manual?desired.lengthSq()<=.01:
      moves.strayRandom()<DUCK.chance+(moves.aggressionOf(id)-.5)*DUCK.aggressionWeight;
  }
  /** 6c (Evasion): the way out of a blade, chosen against its coming path on
   * the real bodies as this fighter reads it (insight), each way posed by its
   * own dodge clip. `back` is the arena-aware way back (planDodge). Null when
   * the path or the clips are not there (the line-based choice stands). */
  function evasionFor(actor:AnimatedWarrior,attacker:AnimatedWarrior,now:number,back:THREE.Vector3,toward:THREE.Vector3,
    /** Owner (15 Dec): the roll's way, for a dodge made with the intent to
     * roll: among the ways that clear, the one most along it (Evasion). */
    rollToward?:THREE.Vector3|null):
    {travel:DodgeTravel;away:THREE.Vector3;meters:number;ms:number;profile:((t:number)=>number)|undefined;note:string}|null{
    const body=moves.skinned(actor),blade=moves.skinned(attacker)?.strikeAhead(EVASION_BLADE_OFFSETS);
    const pending=session.state.pending;
    if(!body||!blade||!pending)return null;
    const id=actor===hero?"hero":"enemy";
    const untilMs=Math.max(0,(pending.hits[pending.hitIndex]?.impactTick??pending.impactTick)-now);
    actor.root.updateWorldMatrix(true,false);
    const inv=actor.root.getWorldQuaternion(new THREE.Quaternion()).invert();
    const local=(v:THREE.Vector3)=>v.clone().applyQuaternion(inv);
    const path=blade.map(b=>({ms:untilMs+b.dt*1000,base:actor.root.worldToLocal(b.base.clone()),tip:actor.root.worldToLocal(b.tip.clone())}));
    const mob=moves.mobility(id);
    // The jump this body can make now: its build and its stamina (owner: an
    // athletic defender can use an athletic jump).
    const look=id==="hero"?LAB_PLAYER_LOOK:duel.opponent;
    const tier=jumpTier(look.body["macro/weight"]??.5,look.body["macro/muscle"]??.5,duel.stamina.share(id));
    body.jumpTier=tier;
    const left=new THREE.Vector3(toward.z,0,-toward.x);
    const straightBack=toward.clone().negate();
    const ways:{way:EvasionWay;away:THREE.Vector3;meters:number;ms:number}[]=[
      {way:"back",away:back.clone().setY(0).normalize(),meters:EVASION_CONFIG.hop.meters,ms:EVASION_CONFIG.hop.ms},
      {way:"left",away:left.clone(),meters:EVASION_CONFIG.sidestep.meters,ms:EVASION_CONFIG.sidestep.ms},
      {way:"right",away:left.clone().negate(),meters:EVASION_CONFIG.sidestep.meters,ms:EVASION_CONFIG.sidestep.ms},
      {way:"duck",away:straightBack,meters:EVASION_CONFIG.duck.meters,ms:EVASION_CONFIG.duck.ms},
      {way:"jump",away:straightBack,meters:EVASION_CONFIG.jump.meters,ms:EVASION_CONFIG.jump.ms},
    ];
    // Physics stage 1: a way with travel of its own goes on its clip's curve.
    const curves=new Map(ways.map(w=>[w.way,body.dodgeCurve(EVASION_TRAVEL[w.way])] as const));
    const fit=(w:{way:EvasionWay;meters:number;ms:number})=>{
      const c=curves.get(w.way);
      return c?{meters:c.meters*dodgeShare(mob.dodgeDistance),ms:c.ms,profile:c.profile}:{meters:w.meters*mob.dodgeDistance,ms:w.ms};
    };
    const options:EvasionOption[]=ways.map(w=>{
      const shown=body.evasionBody(EVASION_TRAVEL[w.way]);
      const f=fit(w),meters=f.meters,d=local(w.away);
      const land=actor.root.position.clone().addScaledVector(w.away,meters);
      return {way:w.way,clipId:shown?.clipId??null,bodyAt:ms=>shown?.at(ms)??null,
        move:{dir:[d.x,d.z],meters,ms:f.ms,...(f.profile?{profile:f.profile}:{})},stamina:meters,
        inArena:actor.root.position.clone().addScaledVector(w.away,meters*1.2).setY(0).length()<OUTSKIRTS.radius,
        room:escapeRoom(land,attacker.root.position)};
    });
    const insight=id==="hero"?HERO_NATURE.insight:duel.enemyBrain.profile.insight??.5;
    const read=evasionRead(insight,[moves.strayRandom(),moves.strayRandom(),moves.strayRandom()]);
    const pref=rollToward?local(rollToward):null;
    const choice=chooseEvasion(path,options,read,undefined,pref?[pref.x,pref.z]:undefined,!pref&&meansToDuck(id)?"duck":null);
    if(!choice)return null;
    const w=ways.find(x=>x.way===choice.way)!;
    const s=choice.scores.find(x=>x.way===choice.way)!;
    const all=choice.scores.map(x=>`${x.way} ${x.clearance.toFixed(2)}`).join(", ");
    const offered=options.filter(o=>!o.clipId&&(o.way!=="jump"||tier)).map(o=>o.way);
    if(choice.way==="jump"&&tier)duel.stamina.effort(id,"jump",JUMP_ABILITY.effortPoints[tier],now);
    const f=fit(w);
    return {travel:EVASION_TRAVEL[choice.way],away:w.away,meters:f.meters,ms:f.ms,profile:f.profile,
      note:`evades ${choice.way} against the blade's path as read (${s.clears?"clears":"best"} ${s.clearance.toFixed(2)} m; ${all}; `+
        `read off by ${read.heightMeters.toFixed(2)} m high, ${read.sideMeters.toFixed(2)} m side, ${Math.round(read.timingMs)} ms`+
        (offered.length?`; no clip for ${offered.join(", ")}`:"")+
        (tier?`; can ${tier==="athletic"?"jump high":"hop"}`:"; too heavy or tired to jump")+")"};
  }
  /** Running fast enough to dodge in its stride. */
  function inStride(actor:AnimatedWarrior):boolean{
    const kind=movement.activity(actor.root);
    return (kind==="step"||kind==="approach")&&movement.paceOf(actor.root)>=STRIDE_DODGE.minMps;
  }
  /** Dodging in its stride now (its clip stays the run's). */
  const dodgingInStride=(id:"hero"|"enemy",now:number):boolean=>now<duel.strideDodgeUntil[id];
  function strideDodge(actor:AnimatedWarrior,id:"hero"|"enemy",region:string|null,aside:THREE.Vector3,now:number,why:string):void{
    const body=moves.skinned(actor)!;
    // Until its defence settles (strideStepFrame clears it).
    duel.strideDodgeUntil[id]=Infinity;
    const pace=movement.paceOf(actor.root);
    if(region!==null&&SHORT_DODGE.slipRegions.includes(region)){
      body.slip({x:aside.x,z:aside.z},REFLEX_SLIP.slipDeg);
      combatLog.add(now,"move",id,`slips ${why} in its stride: the head and upper body bend ${REFLEX_SLIP.slipDeg} deg off its line, the run goes on at ${pace.toFixed(1)} m/s`);
      return;
    }
    const room=rayToCircle(actor.root.position,aside,OUTSKIRTS.radius-DODGE_EDGE_METERS);
    const meters=Math.min(STRIDE_DODGE.meters*moves.mobility(id).dodgeDistance,room);
    duel.strideSteps[id]={dir:aside.clone().setY(0).normalize(),meters,from:now,ms:STRIDE_DODGE.ms,done:0};
    body.slip({x:aside.x,z:aside.z},STRIDE_DODGE.leanDeg);
    combatLog.add(now,"move",id,`steps out of ${why} in its stride: ${meters.toFixed(2)} m aside in ${STRIDE_DODGE.ms} ms, leaning ${STRIDE_DODGE.leanDeg} deg, the run goes on at ${pace.toFixed(1)} m/s`);
  }
  /** Lays each stride step's ground over the run, fast out, then settled. */
  function strideStepFrame(now:number):void{
    for(const id of ["hero","enemy"] as const){
      if(duel.strideDodgeUntil[id]===Infinity&&fighters[id].state!=="defending")duel.strideDodgeUntil[id]=now;
      const s=duel.strideSteps[id];
      if(!s)continue;
      const t=Math.min(1,(now-s.from)/s.ms),share=1-(1-t)*(1-t);
      (id==="hero"?hero:enemy).root.position.addScaledVector(s.dir,(share-s.done)*s.meters);
      s.done=share;
      if(t>=1)duel.strideSteps[id]=null;
    }
  }
  /** Where the coming shot would meet this body as it stands (null: none). */
  function shotRegion(defender:AnimatedWarrior):string|null{
    const pending=session.state.pending,path=pending?.projectileGeometry?.incoming;
    if(!pending||!path)return null;
    const release=path.kind==="ballistic"?path.startTick:path.segments[0]!.startTick;
    const volumes=defender===hero?heroHitVolumes:enemyHitVolumes;
    return volumes.firstTrajectoryContact(path,release,pending.impactTick+ARROW_LATE_MS)?.actualRegionId??null;
  }
  function shortDodgeMove(actor:AnimatedWarrior,id:"hero"|"enemy",side:"left"|"right",kind:"slip"|"step",
    dir:THREE.Vector3,now:number,why:string):void{
    const body=moves.skinned(actor)!;
    const curve=body.shortDodge(side,kind);
    body.suppressDodgeTravel();
    if(kind==="slip"||!curve){
      // The lean's own sway (0.15 m at the hips) and the upper body slipped
      // off the flight's line (the hit volumes move with the bones).
      body.slip({x:dir.x,z:dir.z},REFLEX_SLIP.slipDeg);
      combatLog.add(now,"move",id,`slips ${why}: bends ${side} off its line, feet planted (${LAB_SHORT_DODGES.slip[side]}, upper body ${REFLEX_SLIP.slipDeg} deg)`);
      return;
    }
    // The stride's first stepMs (less, tired), on the clip's own curve.
    const ms=Math.min(curve.ms,SHORT_DODGE.stepMs*moves.mobility(id).dodgeDistance);
    const share=Math.max(1e-3,curve.profile(ms/curve.ms));
    const room=rayToCircle(actor.root.position,dir,OUTSKIRTS.radius-DODGE_EDGE_METERS);
    const meters=Math.min(curve.meters*share,room);
    movement.dodgeAway(actor.root,dir,now,ms,meters,t=>curve.profile(t*ms/curve.ms)/share);
    duel.shortStepEnds[id]=now+ms;
    combatLog.add(now,"move",id,`steps ${side} out of ${why}: ${meters.toFixed(2)} m in ${Math.round(ms)} ms on ${curve.clipId}'s own stride`+
      (meters<curve.meters*share-.01?" (arena edge)":""));
  }
  /** Owner (15 Dec): a perfect dodge of a blade by a fighter that rolls out of
   * it (an archer, ESCAPE_ROLL) is made with the intent to roll: known at the
   * press, as its grade is. The same rule for both fighters. */
  function rollIntended(id:"hero"|"enemy",grade:string):boolean{
    return skinnedActors&&!legacyMotion&&ESCAPE_ROLL.rollGrades.includes(grade)&&moves.pendingMelee()&&moves.spacingClass(id)==="ranged"&&
      moves.bowEquipped(id);
  }
  function capRollTurn(actor:AnimatedWarrior,threat:AnimatedWarrior,way:THREE.Vector3):THREE.Vector3{
    const facing=threat.root.position.clone().sub(actor.root.position).setY(0).normalize();
    const w=way.clone().setY(0).normalize();
    const deg=THREE.MathUtils.radToDeg(facing.angleTo(w));
    if(deg>=ROLL_MIN_TURN_DEG&&deg<=ROLL_MAX_TURN_DEG)return w;
    const up=new THREE.Vector3(0,1,0),rad=(deg<ROLL_MIN_TURN_DEG?ROLL_MIN_TURN_DEG:ROLL_MAX_TURN_DEG)*Math.PI/180;
    const side=(sign:number)=>facing.clone().applyAxisAngle(up,sign*rad);
    // Its own side first (the way's lean), else the side with more room.
    const lean=Math.sign(facing.x*w.z-facing.z*w.x)||1;
    const room=(d:THREE.Vector3)=>rayToCircle(actor.root.position,d,OUTSKIRTS.radius-DODGE_EDGE_METERS);
    const a=side(-lean),b=side(lean);
    return room(a)>=room(b)*.8?a:b;
  }
  /** The way out a roll will take from here (escapePlan), as a unit vector. */
  function rollHeading(actor:AnimatedWarrior,threat:AnimatedWarrior):THREE.Vector3{
    const plan=escapePlan(actor.root.position,threat.root.position,ESCAPE_ROLL.meters);
    const d=plan.to.clone().sub(actor.root.position).setY(0);
    return capRollTurn(actor,threat,d.lengthSq()>1e-6?d.normalize():actor.root.position.clone().sub(threat.root.position).setY(0).normalize());
  }
  function dodgeMove(actor:AnimatedWarrior,attacker:AnimatedWarrior,now:number,grazed=false,rollIntent=false):void{
    const body=moves.skinned(actor);
    const id=actor===hero?"hero":"enemy";
    duel.dodgeFrom[id]=actor.root.position.clone();
    const way=rollIntent&&!grazed?rollHeading(actor,attacker):null;
    duel.rollWay[id]=way;
    // With the intent to roll: the dodge leans toward the roll's way and the
    // body turns into it in the air (one action, two clips).
    const lean=(d:THREE.Vector3):THREE.Vector3=>way?d.clone().setY(0).normalize().multiplyScalar(1-ESCAPE_ROLL.intentLeanShare)
      .addScaledVector(way,ESCAPE_ROLL.intentLeanShare).normalize():d;
    const turnInto=(ms:number):void=>{
      if(way)duel.rollFacing={id,yaw:Math.atan2(way.x,way.z),from:now+ms*ESCAPE_ROLL.intentTurnFromShare,ends:now+ms+ROLL_INTENT_HOLD_MS};
    };
    if(body&&!legacyMotion){
      // C6.6: the dodge suits what comes. A blade: back, out of its reach (a
      // back hop). An arrow or a thrown blade: stepping back keeps you on its
      // line, so sideways, left or right, whichever stays in the arena (a
      // sidestep that way). Either way a quick burst, fast at the start, done
      // before the strike lands (it is pressed at most ~0.3 s before); the
      // clip plays in place over it.
      const move=session.state.pending?session.catalog.attacks[session.state.pending.moveId]:undefined;
      const ranged=move?.delivery==="ranged_projectile";
      // Phase 2: the way is chosen from what comes, read from the attacker's
      // blade (StrikeLine): a sweep, straight back out of its reach; an
      // overhead or a thrust, back and off its line, away from its side; an
      // arrow, sideways. Within the arena either way.
      // Phase 5: read from the weapon as it shows now (readVisibleStrike), not
      // from the swing still to come; the swing's own line is logged beside it.
      const line=ranged?null:moves.skinned(attacker)?.visibleStrike()??null;
      const coming=ranged||!line?null:moves.skinned(attacker)?.nextStrikeLine()?.kind??null;
      const toward=attacker.root.position.clone().sub(actor.root.position).setY(0).normalize();
      const left=new THREE.Vector3(toward.z,0,-toward.x);
      const bladeSide=line?line.tipWorld.clone().sub(actor.root.position).setY(0).dot(left):null;
      // Tired, it carries less far (stamina).
      const reach=(grazed?DODGE_GRAZE_METERS:ranged?DODGE_SIDE_METERS:DODGE_CLEAR_METERS)*moves.mobility(actor===hero?"hero":"enemy").dodgeDistance;
      const plan=planDodge(ranged?"ranged":line?.kind??null,toward,bladeSide,
        away=>actor.root.position.clone().addScaledVector(away,reach*1.2).setY(0).length()<OUTSKIRTS.radius,
        undefined,
        // Lands where the next dodge still has room (owner: never cornered).
        away=>escapeRoom(actor.root.position.clone().addScaledVector(away,reach),attacker.root.position),
        ESCAPE_ROOM_CONFIG.needMeters);
      // Owner (16 Dec): a shot, or a blade dodged late, is answered by a
      // short dodge, never the blade's running sidestep: a slip for the head,
      // a side step below it, the body moving exactly as the clip's feet do.
      if(ranged||grazed){
        const side:"left"|"right"=plan.way==="left"||plan.way==="right"?plan.way:
          bladeSide!==null?(bladeSide>=0?"right":"left"):
          rayToCircle(actor.root.position,left,OUTSKIRTS.radius)>=rayToCircle(actor.root.position,left.clone().negate(),OUTSKIRTS.radius)?"left":"right";
        const region=ranged?shotRegion(actor):null;
        let aside=side==="left"?left:left.clone().negate(),why=ranged?`a shot at its ${region??"body"}`:"a blade it dodged late";
        // Owner (16 Dec): an athletic blade steps out of an arrow toward the archer.
        if(ranged&&moves.spacingClass(id)==="melee"){
          const look=id==="hero"?LAB_PLAYER_LOOK:duel.opponent;
          const tier=jumpTier(look.body["macro/weight"]??.5,look.body["macro/muscle"]??.5,duel.stamina.share(id));
          const deg=forwardDodgeDeg(tier==="athletic",duel.stamina.share(id),moves.aggressionOf(id));
          if(deg>0){
            const sign=side==="left"?-1:1;
            aside=aside.clone().applyAxisAngle(new THREE.Vector3(0,1,0),sign*deg*Math.PI/180);
            if(aside.dot(toward)<0)aside=(side==="left"?left:left.clone().negate()).clone().applyAxisAngle(new THREE.Vector3(0,1,0),-sign*deg*Math.PI/180);
            why+=`, angled ${Math.round(deg)} deg toward the archer (athletic)`;
          }
        }
        if(ranged&&inStride(actor)){strideDodge(actor,id,region,aside,now,why);return;}
        shortDodgeMove(actor,id,side,region!==null&&SHORT_DODGE.slipRegions.includes(region)?"slip":"step",aside,now,why);
        return;
      }
      // 6c: against a blade, the way is chosen against its coming path as
      // this fighter reads it (Evasion): a hop back, a sidestep, a duck.
      const evasion=!ranged&&!grazed?evasionFor(actor,attacker,now,plan.away,toward,way):null;
      if(evasion){
        body.pickDodge(evasion.travel);
        body.suppressDodgeTravel();
        const dir=lean(evasion.away);
        const room=rayToCircle(actor.root.position,dir,OUTSKIRTS.radius-DODGE_EDGE_METERS);
        movement.dodgeAway(actor.root,dir,now,evasion.ms,Math.min(evasion.meters,room),evasion.profile);
        turnInto(evasion.ms);
        combatLog.add(now,"move",actor===hero?"hero":"enemy",evasion.note+
          (line?` (the blade shows a ${line.kind}; the swing is ${coming??"unknown"})`:"")+
          (way?`; with the intent to roll: leans ${Math.round(angleDeg({x:evasion.away.x,z:evasion.away.z},{x:dir.x,z:dir.z}))} deg toward the roll's way and turns into it in the air`:""));
        return;
      }
      body.pickDodge(plan.way==="left"?"left":plan.way==="right"?"right":"back");
      body.suppressDodgeTravel();
      // It ends where it lands (no spring back) at a body's speed: ~4.7 m/s
      // at its peak where the old 0.3 s dash peaked near 24 m/s.
      // A diagonal covers more ground to keep its back share; it takes
      // longer by the same factor, so its speed stays a body's (the 5 m/s
      // defending limit in CombatInvariants).
      const scale=grazed?1:plan.distanceScale;
      // Never out of the arena: at its edge the dodge is shorter (the way it
      // takes stays; it found none that fits in full).
      const room=rayToCircle(actor.root.position,plan.away,OUTSKIRTS.radius-DODGE_EDGE_METERS);
      // Physics stage 1: on the picked clip's own curve when it travels (a
      // sidestep, a hop back), as far as it goes (tired, a little less).
      const curve=grazed?null:body.dodgeCurve();
      const dir=lean(plan.away);
      if(curve)movement.dodgeAway(actor.root,dir,now,curve.ms,
        Math.min(curve.meters*dodgeShare(moves.mobility(actor===hero?"hero":"enemy").dodgeDistance),room),curve.profile);
      else movement.dodgeAway(actor.root,dir,now,(ranged?DODGE_SIDE_MS:DODGE_BACK_MS)*scale,Math.min(reach*scale,room));
      turnInto(curve?curve.ms:(ranged?DODGE_SIDE_MS:DODGE_BACK_MS)*scale);
      combatLog.add(now,"move",actor===hero?"hero":"enemy",`dodge way ${plan.way}`+
        (line?` from a ${line.kind} as it shows (blade ${bladeSide!>=0?"left":"right"} ${Math.abs(bladeSide!).toFixed(2)} m; the swing is ${coming??"unknown"}${coming&&coming!==line.kind?", misread":""})`:
          ranged?" from an arrow":" (no strike line)"));
      return;
    }
    const travel=body?.pickDodge();
    movement.dodge(actor.root,attacker.root,now,travel==="back"?950:750,
      travel==="back"?2.2:travel==="short"?.9:2,travel==="back"?"back":"side");
  }
  /** The hero's reaction window for the strike coming (page clock, ms), for
   * the review: when a press is accepted, the target, when it closes. */
  function heroReactionWindow(now:number){
    const pending=session.state.pending;
    if(!pending||pending.defenderId!=="hero"||duel.presentation!=="windup")return null;
    const options=session.legalReactions().map(o=>({technique:o.technique,
      opens:defenseOpeningTick(pending,o),target:o.targetTick,closes:o.targetTick+o.timing.lateTicks,
      perfect:o.timing.perfectTicks,good:o.timing.goodTicks}));
    return {now,locked:now<duel.defenceLockUntil,options};
  }
  return {needsEscape,escape,backAwayTo,rayToCircle,peakMps,guardTaken,noteSwingHeight,resumeUnlessRolled,rollPending,
    rolledOpeningHolds,escapeRollMove,dodgingInStride,strideStepFrame,shotRegion,rollIntended,dodgeMove,
    heroReactionWindow};
}
