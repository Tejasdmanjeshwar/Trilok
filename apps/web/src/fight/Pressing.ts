import {type SpacingClass, STALK_CONFIG} from "../movement/CombatSpacing";
import {meleePace, LAB_PLAYER_LOOK} from "../actors/LabOpponents";
import {exposedReach} from "@trilok/combat";
import {
  PURSUIT, type BowRead, chargeChance, catchMs, readStamina, STALK_COMMIT, loweredCommitChance, judgesInTime,
  STAMINA
} from "@trilok/combat-ai";
import {walkable} from "../movement/Route";
import {SHOT_TIMING} from "../combat/ShotTiming";
import * as THREE from "three";
import {type BodyLimits, bodyLimits} from "../movement/FighterBody";
import {isReadying} from "../combat/BowReadiness";
import {labNow} from "../core/LabClock";
import type {AnimatedWarrior} from "../actors/AnimatedWarrior";
import type {HitWeight} from "../combat/HitReactions";
import {type BodyImpactResult, BODY_IMPACT, bodyImpact, blowImpulse} from "../combat/BodyImpact";
import {type BodyCondition, BREATH_COST, SOUND_BODY} from "../combat/BodyCondition";
import type {Fight} from "./Fight";
import type {Moves} from "./Moves";
import {MISS_PUNISH_CONFIG, ESCAPE_MAX_SPEED, OUTSKIRTS, DODGE_EDGE_METERS, LOW_SWING} from "./tuning";

/**
 * C6.6 6c, the committed charge: a melee fighter near an archer that backs
 * away, starts a draw or idles in its turn decides once, from what it reads
 * of the bow and its nature (@trilok/combat-ai PURSUIT), after its reaction.
 * Committed, it runs into its strike and takes the opening it makes (no
 * second roll); else it edges in, slowed and off the arrow's line (never a
 * hard stop). The same for both fighters (the hero by its nature).
 */
/** Below this stamina share a blade presses no archer out of its turn. */
const PRESS_MIN_SHARE=.2;
/** An archer's top speed share while it nocks, draws or holds a draw. */
const ARCHER_STANCE={readyingSpeedShare:.45};

/** What it needs of the rest of the fight. */
export type PressingNeeds=Pick<Moves,
  "blowLandsFrom"|"canAct"|"composureOf"|"dodgingInStride"|"fighterEvent"|"landedBlow"|"mobility"|"skinned"|
  "stanceOf"|"strayRandom"|"weaponSide">;
/** When a fighter presses in on an opening or an idle opponent, and what its breath allows. */
export function createPressing(fight:Fight,moves:PressingNeeds){
  const {duel,session,HERO_NATURE,manual,hero,enemy,movement,fighters,combatLog,skinnedActors,legacyMotion,arenaBare,
    labQuery,binding,page}=fight;
  /** Phase C: whether this fighter holds the live exchange (its attack is in
   * flight); in the legacy turn flow, whether it owns the turn. */
  const holdsExchange=(id:"hero"|"enemy"):boolean=>session.continuous?!!session.strike(id):
    session.state.activeActorId===id;
  const spacingClass=(id:"hero"|"enemy"):SpacingClass=>{
    const equipped=session.state.actors[id]?.equippedId??"";
    return equipped==="bow"||equipped==="rakshasa_bow"?"ranged":"melee";
  };
  const bladePace=(id:"hero"|"enemy"):number=>meleePace(id==="hero"?LAB_PLAYER_LOOK:duel.opponent);
  /** Its temper now: the hero's nature, the opponent's with how the fight goes. */
  const aggressionOf=(id:"hero"|"enemy"):number=>id==="hero"?HERO_NATURE.aggression:
    Math.min(1,Math.max(0,duel.enemyBrain.profile.aggression+duel.enemyBrain.temperNow("hero",(session.state.actors.enemy?.hp??1)/Math.max(1,session.state.actors.enemy?.maxHp??1))));
  /**
   * A blade runs at the archer (or where it is going), at its weapon's pace,
   * up to maxMeters and stopping inside its strike's reach. Returns how long
   * the run takes (ms), 0 when there is none.
   */
  function pressIn(id:"hero"|"enemy",why:string,now:number,maxMeters:number,committed=true):number{
    if(manual&&id==="hero")return 0;
    const actor=id==="hero"?hero:enemy,archer=id==="hero"?enemy:hero;
    // Into its strike's reach (the exposed opening's), else the stalk's edge.
    const reach=exposedReach(session.state,session.catalog,id);
    const target=movement.destination(archer.root)??archer.root.position;
    const flat=target.clone().sub(actor.root.position).setY(0);
    // Owner (16 Dec): a run that ends where its own blow cannot land from
    // stood idle at 2.45 m (the blow closes 2.42 from a stop): it runs on to
    // where the opening's blow lands from, the same measure the opening uses.
    const rulesStop=reach?Math.max(reach.min,reach.max-MISS_PUNISH_CONFIG.reachMarginMeters):STALK_CONFIG.goalMeters;
    const lands=reach?moves.blowLandsFrom(actor,reach.attackId):null;
    const stopAt=lands===null?rulesStop:Math.max(reach!.min,Math.min(rulesStop,lands));
    const run=Math.min(maxMeters,flat.length()-stopAt);
    if(run<=STALK_CONFIG.stopMeters)return 0;
    const tired=moves.mobility(id).speed;
    const mps=PURSUIT.runMps*bladePace(id)*tired;
    const to=actor.root.position.clone().addScaledVector(flat.normalize(),run);
    actor.play("idle");
    if(fighters[id].state==="ready")moves.fighterEvent(actor,"move",now);
    // Physics stage 1: the run takes the time its body needs (stretched when
    // asked faster than it can accelerate).
    const ms=movement.stepTo(actor.root,to,now,run/mps*1000);
    duel.press={id,why,endsAt:now+ms,committed};
    combatLog.add(now,"move",id,`${why}: ${run.toFixed(2)} m in ${Math.round(ms)} ms at ${mps.toFixed(1)} m/s (weapon pace ${bladePace(id).toFixed(2)}${tired<1?`, tired x${tired.toFixed(2)}`:""}), `+
      `${to.distanceTo(target).toFixed(2)} m from the archer`);
    return ms;
  }
  /** What a fighter reads from the archer's bow (PURSUIT): drawn is aimed
   * at it; nocking or drawing, readying; else lowered. */
  function bowRead(archer:"hero"|"enemy",now:number):BowRead{
    const state=duel.bowReady[archer].state(now);
    return state==="drawn"?"aimed":state==="drawing"||duel.heldDraw&&archer==="hero"?"readying":"lowered";
  }
  /** Its reaction time (ms), as its nature has it. */
  const reactionOf=(id:"hero"|"enemy"):number=>id==="hero"?HERO_NATURE.reactionMs:duel.enemyBrain.profile.perceptionDelayTicks;
  function considerPress(id:"hero"|"enemy",why:string,now:number,withinMeters:number):void{
    if(manual&&id==="hero")return;
    const other=id==="hero"?"enemy":"hero";
    if(!skinnedActors||legacyMotion||spacingClass(id)!=="melee"||spacingClass(other)!=="ranged"||duel.press||duel.pressQueued)return;
    if(!["ready","moving"].includes(fighters[id].state)||session.state.phase==="complete")return;
    // Its stance: catching its breath, it lets the archer be.
    if(!moves.stanceOf(id).presses)return;
    // Up a wall or behind one, the archer is reached by the way round first.
    if(!walkable(hero.root.position,enemy.root.position,arenaBare))return;
    // Owner (16 Dec): it chases and strikes out of turn only with the legs
    // for it; spent, it waits for its own turn.
    if(duel.stamina.share(id)<PRESS_MIN_SHARE){
      if(!duel.tooTiredToPress[id])combatLog.add(now,"move",id,`too tired to press the archer (stamina ${Math.round(duel.stamina.share(id)*100)}%)`);
      duel.tooTiredToPress[id]=true;return;
    }
    duel.tooTiredToPress[id]=false;
    // A shot already on its way leaves nothing to decide (it lands first).
    if(session.state.pending||session.state.pendingProjectile)return;
    const reach=exposedReach(session.state,session.catalog,id);
    const distance=movement.separation(hero.root,enemy.root);
    if(!reach||distance>reach.max+withinMeters)return;
    const read=bowRead(other,now);
    const aggression=aggressionOf(id);
    const reaction=id==="hero"?HERO_NATURE.reactionMs:duel.enemyBrain.profile.perceptionDelayTicks;
    // 7a: behind a shield it advances confidently: a bow aimed at it is
    // only a shot it can block (read as readying), at its slower pace.
    const shielded=!!session.state.actors[id]?.carriedDefenseMoveIds?.includes("shield_guard");
    let chance=chargeChance(aggression,shielded&&read==="aimed"?"readying":read),race="";
    const insight=id==="hero"?HERO_NATURE.insight:duel.enemyBrain.profile.insight??.5;
    if(read==="lowered"){
      // Owner (16 Dec): a free archer keeps its range, so the blade commits
      // only when it can catch it, by the stamina it reads on both bodies and
      // its nature (STALK_COMMIT); else it stalks.
      const run=PURSUIT.runMps*bladePace(id)*moves.mobility(id).speed;
      const back=ESCAPE_MAX_SPEED*moves.mobility(other).speed;
      const ms=catchMs(distance-reach.max,run,back);
      const archerShare=readStamina(duel.stamina.share(other),insight,moves.strayRandom);
      const composure=moves.composureOf(id);
      const r={aggression,composure,staminaEdge:duel.stamina.share(id)-archerShare,catchable:ms<=STALK_COMMIT.catchWithinMs};
      chance=loweredCommitChance(r);
      race=`; catches it in ${Number.isFinite(ms)?`~${Math.round(ms)} ms`:"never"} (its run ${run.toFixed(1)} m/s, the backpedal ${back.toFixed(1)})`+
        `${r.catchable?"":": a hopeless chase"}; stamina ${Math.round(duel.stamina.share(id)*100)}% against ~${Math.round(archerShare*100)}%, composure ${composure.toFixed(2)}`;
    }
    if(read==="readying"){
      // The race: its run against the shot (full draw, the aim settled).
      const run=Math.max(0,distance-reach.max);
      const arrival=reaction+run/(PURSUIT.runMps*bladePace(id)*moves.mobility(id).speed)*1000;
      const shotIn=duel.bowReady[other].readyInMs(now)+SHOT_TIMING.settleMs;
      const inTime=judgesInTime(arrival,shotIn,insight,moves.strayRandom);
      if(!inTime)chance*=PURSUIT.lateFactor;
      race=`; arrives in ~${Math.round(arrival)} ms, the shot in ${Math.round(shotIn)}: judges it ${inTime?"in time":"late"}`;
    }
    // Out of breath, the archer cannot keep away: most go for it.
    if(duel.stamina.winded(other))chance=Math.max(chance,.5+.5*aggression);
    const shift=moves.stanceOf(id).commitShift;
    if(shift)chance=Math.min(1,Math.max(0,chance+shift));
    const detail=`(${moves.stanceOf(id).label.toLowerCase()}, bow ${read}${shielded?", behind its shield":""}, aggression ${aggression.toFixed(2)}, chance ${chance.toFixed(2)}${race})`;
    const committed=moves.strayRandom()<chance;
    combatLog.add(now,"move",id,`${committed?"commits":"is cautious"} as the archer ${why==="pursues the retreat"?"backs away":why==="charges the draw"?"draws":"hesitates"} ${detail}`);
    duel.pressQueued={id,why,startAt:now+reaction,maxMeters:withinMeters+reach.max,committed};
  }
  /** Not committed: an advance slowed and angled off the arrow's line,
   * ending outside its reach (PURSUIT.edge). */
  function edgeIn(id:"hero"|"enemy",now:number):void{
    const actor=id==="hero"?hero:enemy,archer=id==="hero"?enemy:hero;
    const reach=exposedReach(session.state,session.catalog,id);
    if(!reach)return;
    const e=PURSUIT.edge;
    const flat=archer.root.position.clone().sub(actor.root.position).setY(0);
    const meters=Math.min(e.meters,flat.length()-(reach.max+e.outsideReachMeters));
    if(meters<=STALK_CONFIG.stopMeters){combatLog.add(now,"move",id,"keeps its distance, cautious");return;}
    const ahead=flat.normalize();
    // Off the line, toward whichever side keeps it inside the arena.
    const way=(sign:number)=>ahead.clone().applyAxisAngle(new THREE.Vector3(0,1,0),sign*e.offLineDeg*Math.PI/180);
    const inArena=(d:THREE.Vector3)=>actor.root.position.clone().addScaledVector(d,meters).setY(0).length()<OUTSKIRTS.radius-DODGE_EDGE_METERS;
    const dir=[1,-1].map(way).find(inArena)??ahead;
    const mps=PURSUIT.runMps*(e.speedShare+e.eagerShare*aggressionOf(id))*bladePace(id)*moves.mobility(id).speed;
    const ms=meters/mps*1000;
    if(fighters[id].state==="ready")moves.fighterEvent(actor,"move",now);
    movement.stepTo(actor.root,actor.root.position.clone().addScaledVector(dir,meters),now,ms);
    combatLog.add(now,"move",id,`edges in, cautious: ${meters.toFixed(2)} m in ${Math.round(ms)} ms at ${mps.toFixed(1)} m/s, ${e.offLineDeg} deg off the arrow's line`);
  }
  /** How long an archer idles before the blade decides (?idle-charge-ms=; "off" never). */
  const IDLE_CHARGE_MS=labQuery.get("idle-charge-ms")==="off"?Infinity:
    Number.isFinite(Number(labQuery.get("idle-charge-ms")))&&labQuery.has("idle-charge-ms")?Math.max(0,Number(labQuery.get("idle-charge-ms"))):PURSUIT.idleMs;
  function idlePressFrame(now:number):void{
    // Phase C: the archer is the fighter with the bow (no turn owner).
    const archer=session.continuous?(["hero","enemy"] as const).find(id=>spacingClass(id)==="ranged"):
      session.state.activeActorId as "hero"|"enemy"|undefined;
    if(!archer||!skinnedActors||legacyMotion)return;
    const blade=archer==="hero"?"enemy":"hero";
    const idle=spacingClass(archer)==="ranged"&&spacingClass(blade)==="melee"&&session.state.phase!=="complete"&&
      !session.state.pending&&bowRead(archer,now)==="lowered"&&fighters[archer].state==="ready"&&moves.canAct(archer);
    const key=session.state.turn+":"+archer;
    if(!idle){duel.archerIdle=null;return;}
    if(duel.archerIdle?.key!==key)duel.archerIdle={key,since:now};
    // Owner (16 Dec): the stalk goes on while the archer idles; the blade
    // reads it again each stretch (stamina and the gap change).
    if(now-duel.archerIdle.since<IDLE_CHARGE_MS||duel.press||duel.pressQueued||!moves.stanceOf(blade).stalks)return;
    duel.archerIdle.since=now;
    considerPress(blade,"closes as the archer hesitates",now,PURSUIT.chargeWithinMeters);
  }
  /** C6.6 physics stage 1: a fighter's body limits (build, tiredness, a slow). */
  function limitsOf(id:"hero"|"enemy"):BodyLimits{
    const look=id==="hero"?LAB_PLAYER_LOOK:duel.opponent;
    const st=moves.stanceOf(id);
    const own=bodyLimits({weight:look.body["macro/weight"]??.5,muscle:look.body["macro/muscle"]??.5},moves.mobility(id).speed);
    // Its stance: braced, slower and steadier; on its toes, quicker to step.
    const limits={...own,topMps:own.topMps*st.speedShare,absorbMps:own.absorbMps*st.balanceShare,stepMps:own.stepMps*st.balanceShare};
    // Owner (16 Dec): nocking and drawing take concentration and a steady
    // stance: the archer walks, it does not run (the blade's chance).
    return spacingClass(id)==="ranged"&&isReadying(duel.bowReady[id].state(labNow()))?{...limits,topMps:limits.topMps*ARCHER_STANCE.readyingSpeedShare}:limits;
  }
  /** Physics stage 2 (aim solve): the drawn arrow's yaw off the opponent at
   * the release, and the spine's turn that held it there. */
  function aimNote(archer:AnimatedWarrior):string{
    const b=moves.skinned(archer);
    if(!b)return "";
    const e=b.aimErrorDeg;
    return e===null?"; no arrow on the string at release (aim not measured)":
      `; the drawn arrow points ${e.toFixed(1)} deg off its aim, spine turned ${b.aimTwistDeg.toFixed(1)} deg and ${b.aimPitchDeg.toFixed(1)} up to aim`;
  }
  function blowShove(breakdown:{readonly moveId:string},attacker:AnimatedWarrior,target:AnimatedWarrior,
    weight:HitWeight,momentum:number):{impact:BodyImpactResult;what:string;massKg:number;absorbMps:number;stepMps:number}{
    const move=session.catalog.attacks[breakdown.moveId];
    const attackerId=attacker===hero?"hero":"enemy",targetId=target===hero?"hero":"enemy";
    const melee=move?.delivery==="melee_contact";
    const kicked=move?.intent?.includes("kick")??false;
    const prop=moves.weaponSide(attackerId).weapon;
    const nominal=!melee?BODY_IMPACT.arrow:kicked?BODY_IMPACT.kick:BODY_IMPACT.weapons[prop];
    const drive=melee?moves.landedBlow(attackerId)?.drive??1:1;
    const weapon=drive===1?nominal:{...nominal,swingMps:nominal.swingMps*drive};
    const what=!melee?"arrow":kicked?"kick":`${weight} ${prop}`;
    const runUp=momentum>0?{attackerKg:limitsOf(attackerId).massKg,mps:momentum}:undefined;
    const limits=limitsOf(targetId);
    return {impact:bodyImpact(blowImpulse(weapon,weight,runUp),limits),what:what+(drive===1?"":` x${drive.toFixed(2)}`)+(runUp?` with a ${momentum.toFixed(1)} m/s run-up`:""),
      massKg:limits.massKg,absorbMps:limits.absorbMps,stepMps:limits.stepMps};
  }
  function conditionOf(id:"hero"|"enemy"):BodyCondition{
    const a=session.state.actors[id]!;
    return forcedCondition??duel.wounds[id].condition(a.hp/a.maxHp,duel.stamina.winded(id)?1:
      Math.max(duel.stamina.fatigue(id),BREATH_COST.shows*(1-duel.wounds[id].breath(labNow()))));
  }
  /** Review: `?condition=limp-left` (limp-right, tired, hurt, torso, head, arm-left, arm-right). */
  const forcedCondition=((name:string|null):BodyCondition|null=>name===null?null:({...SOUND_BODY,
    tired:+(name==="tired"),hurt:+(name==="hurt"),torso:+(name==="torso"),head:+(name==="head"),
    limp:{left:+(name==="limp-left"),right:+(name==="limp-right")},
    arm:{left:+(name==="arm-left"),right:+(name==="arm-right")}}))(labQuery.get("condition"));
  function staminaFrame(now:number,render:boolean):void{
    // Changing the focused threat must never charge a swing twice or hide
    // the other fighter's effort from the next tactical decision.
    for (const id of ["hero","enemy"] as const) {
      const p = session.strike(id);
      if (!p || duel.staminaSwing[id] === p.startedTick) continue;
      duel.staminaSwing[id] = p.startedTick;
      const move = session.catalog.attacks[p.moveId]!;
      if (move.delivery === "melee_contact") duel.stamina.swing(id, move.intent, now);
      else if (move.delivery === "ranged_projectile" && !move.staminaFree) duel.stamina.shot(id, now);
    }
    const frame=(id:"hero"|"enemy")=>({
      drawHeld:duel.bowReady[id].state(now)==="drawn",
      standing:!binding.active&&!movement.activity((id==="hero"?hero:enemy).root)&&fighters[id].state==="ready",
      strolling:fighters[id].state==="moving"&&!movement.activity((id==="hero"?hero:enemy).root)&&
        movement.paceOf((id==="hero"?hero:enemy).root)<=STAMINA.cost.walkFreeMps,
      restRate:moves.stanceOf(id).restRate*duel.wounds[id].breath(now),
      wounds:1-session.state.actors[id]!.hp/session.state.actors[id]!.maxHp,
    });
    duel.stamina.frame(now,{hero:frame("hero"),enemy:frame("enemy")});
    if (render) for (const id of ["hero", "enemy"] as const) page.staminaBars[id].style.width = (100 * duel.stamina.share(id)).toFixed(1) + "%";
    for (const id of ["hero", "enemy"] as const) moves.skinned(id === "hero" ? hero : enemy)?.condition(conditionOf(id));
    // Physics stage 1: each body's limits from its build and how tired it is.
    for (const id of ["hero", "enemy"] as const) movement.setLimits((id === "hero" ? hero : enemy).root, limitsOf(id));
    for (const id of ["hero", "enemy"] as const) {
      const s = duel.lowSwings[id], on = s.count >= LOW_SWING.after && now - s.at < LOW_SWING.holdSeconds * 1000;
      moves.skinned(id === "hero" ? hero : enemy)?.lowStance(on ? 1 : 0);
    }
    // 6c: the kneel out of a roll, logged as it starts and ends.
    for (const id of ["hero", "enemy"] as const) {
      const k = moves.skinned(id === "hero" ? hero : enemy)?.kneeling ?? false;
      if (k !== duel.kneelSeen[id]) { duel.kneelSeen[id] = k; combatLog.add(now, "move", id, k ? "kneels out of its roll" :
        `rises from its kneel (${moves.skinned(id === "hero" ? hero : enemy)?.kneelExit || "reset"})`); }
    }
  }
  /** Starts a decided press after its reaction; a press that ends in reach
   * while the archer holds the turn catches it (the exposed opening). */
  function pressFrame(now:number):void{
    idlePressFrame(now);
    if(duel.pressQueued&&now>=duel.pressQueued.startAt){
      const q=duel.pressQueued;duel.pressQueued=null;
      if(["ready","moving"].includes(fighters[q.id].state)&&session.state.phase!=="complete"){
        // Already in reach: no run, it takes the opening where it stands.
        if(q.committed){if(!pressIn(q.id,q.why,now,q.maxMeters))duel.press={id:q.id,why:q.why,endsAt:now,committed:true,followed:true};}
        else edgeIn(q.id,now);
      }else if(session.state.phase!=="complete")combatLog.add(now,"move",q.id,`gives up the ${q.committed?"charge":"advance"} (${fighters[q.id].state})`);
    }
    // A hit, a defence or its own blow breaks a run (the hit's push or the
    // dodge has taken over its movement): nothing to catch, nothing to follow.
    // Owner (16 Dec): a dodge in its stride does not break it.
    if(duel.press&&!["ready","moving"].includes(fighters[duel.press.id].state)&&
       !(fighters[duel.press.id].state==="defending"&&moves.dodgingInStride(duel.press.id,now))){
      combatLog.add(now,"move",duel.press.id,`its ${duel.press.committed?"charge":"advance"} is broken (${fighters[duel.press.id].state})`);
      duel.press=null;
    }
    if(duel.press&&now>=duel.press.endsAt){
      const {id,why,committed,followed}=duel.press;
      duel.press=null;
      const distance=movement.separation(hero.root,enemy.root);
      if(session.offerExposed(id,now,distance)){
        // Committed: it strikes as it arrives (no second thought).
        if(committed)duel.committedOpening=id;
        combatLog.add(now,"counter",id,`catches the archer (${why}; sep ${distance.toFixed(2)} m)`);
      }else{
        const refused=session.exposedRefusal(id,now,distance);
        if(refused)combatLog.add(now,"counter",id,`arrives without an opening (${why}; ${refused})`);
      }
      // Only while the archer still holds its turn (in its own, it simply acts).
      if(!session.state.counterWindow&&committed&&!followed&&session.state.phase!=="complete"&&!holdsExchange(id)){
        // The archer moved off: a committed charge follows it, once, without
        // a second thought (no stop between the runs).
        const reach=exposedReach(session.state,session.catalog,id);
        if(reach&&distance>reach.max&&pressIn(id,"follows the archer",now,PURSUIT.chargeWithinMeters)>0)
          (duel.press as {followed?:boolean}|null)!.followed=true;
      }
    }
  }
  return {holdsExchange,spacingClass,bladePace,aggressionOf,pressIn,bowRead,reactionOf,considerPress,aimNote,blowShove,
    conditionOf,staminaFrame,pressFrame};
}
