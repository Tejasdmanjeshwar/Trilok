import {reeling} from "../combat/FighterStates";
import {
  exposedReach, COUNTER_WINDOW_DAMAGE_SHARE, OPENING_CHAIN_LIMIT, type PendingCounter,
  MELEE_COUNTER_REACH_METERS
} from "@trilok/combat";
import {SWORD_RIPOSTE_COUNTER} from "../combat/sequences";
import {CounterSweep} from "../combat/ReactionContact";
import {attackTimeline, reactionTimeline} from "../combat/ActionTimeline";
import {permitHit} from "../combat/OpponentContact";
import {bodyMaterial} from "../effects/CombatEffects";
import type {Fight} from "./Fight";
import type {Moves} from "./Moves";
import {ROLL_COUNTER_BUFFER_MS, CLOSING_SLACK_METERS, EXPOSED_OPENING} from "./tuning";

/** What it needs of the rest of the fight. */
export type CountersNeeds=Pick<Moves,
  "beginEnemyAttack"|"chestHeight"|"closeIn"|"closingGap"|"commitEffort"|"counterPresentable"|"driveOf"|
  "fighterEvent"|"fsm"|"holdContact"|"looseBow"|"motionTiming"|"noteWound"|"notice"|"planEffort"|"powerOf"|
  "rollPending"|"setPhase"|"showEnemyIntent"|"skinned"|"startPlayerAttack"|"updateHud"|"weaponSide">;
/** Openings to strike back in, and the blows they allow. */
export function createCounters(fight:Fight,moves:CountersNeeds){
  const {duel,session,fighters,hero,enemy,movement,combatLog,manual,skinnedActors,legacyMotion,MELEE_TIMING_FROM_CLIP,
    opponentContact,sound,targetPoint,impactDirector,effects,visualFeedback,director}=fight;
  /** The hero is rising from a roll and its opening opens within
   * ROLL_COUNTER_BUFFER_MS: a tap now is kept for it. */
  function heroCounterRising(now:number):boolean{
    const w=session.state.counterWindow;
    return !!w&&w.actorId==="hero"&&duel.rolledOpening?.actorId==="hero"&&duel.rolledOpening.opensTick===w.opensTick&&
      moves.counterPresentable()&&now<w.opensTick&&now>=w.opensTick-ROLL_COUNTER_BUFFER_MS;
  }
  function heroCounterOpen(now:number):boolean{
    const w=session.state.counterWindow;
    return !!w&&w.actorId==="hero"&&moves.counterPresentable()&&!moves.rollPending("hero")&&now>=w.opensTick&&now<=w.closesTick&&
      !reeling(fighters.hero.state)&&now>=duel.defenceLockUntil;
  }
  function takeCounterWindow(id:"hero"|"enemy",now:number):boolean{
    const actor=id==="hero"?hero:enemy,other=id==="hero"?enemy:hero;
    const distance=movement.separation(actor.root,other.root);
    const refusal=session.counterRefusal(id,now,distance);
    const w=session.state.counterWindow;
    if(refusal||!w){
      const said=(w?w.opensTick:0)+":"+refusal;
      if(duel.counterRefusalSaid!==said){duel.counterRefusalSaid=said;
        combatLog.add(now,"counter",id,`counter refused: ${refusal} (sep ${distance.toFixed(2)} m)`);}
      if(id==="hero"&&!manual){moves.notice(refusal==="out_of_reach"?"TOO FAR TO COUNTER":refusal==="too_close"?"TOO CLOSE TO DRAW":"OPENING CLOSED");moves.updateHud();}
      return false;
    }
    announceOpening(w,now);
    combatLog.add(now,"counter",id,`takes the opening (${w.cause}) ${Math.round(now-w.opensTick)} ms in, `+
      `${Math.round(w.closesTick-now)} ms left; sep ${distance.toFixed(2)} m`+(w.attackId?` with ${w.attackId}`:""));
    counterStats.taken[id]++;
    if(w.attackId){
      // Owner (16 Dec): an opening is taken only when its blow lands from
      // here (an exposed archer struck at from 2.5 m, backing off: the
      // blade swung at the air). Too far: it lets it pass.
      const move=session.catalog.attacks[w.attackId];
      if(skinnedActors&&!legacyMotion&&move?.delivery==="melee_contact"){
        const c=moves.closingGap(actor,other,move);
        if(c.over>0){
          combatLog.add(now,"counter",id,`lets the opening pass: its blow would fall short (the target will be ${(c.gap+c.stop).toFixed(2)} m away, it closes ${(c.within+c.stop+CLOSING_SLACK_METERS).toFixed(2)} m)`);
          if(id==="hero"&&!manual){moves.notice("TOO FAR TO COUNTER");moves.updateHud();}
          return false;
        }
      }
      // Phase 6b: a real attack, out of turn, through the usual attack (an
      // exposed archer's draw is cut: its arrow is lost).
      const interrupted=session.state.pending;
      if(id==="hero")moves.startPlayerAttack(now,true,w.attackId);else moves.beginEnemyAttack(w.attackId,now,true);
      if(interrupted&&session.state.pending!==interrupted){
        moves.looseBow(interrupted.attackerId as "hero"|"enemy",now);
        combatLog.add(now,"counter",interrupted.attackerId,`its ${interrupted.moveId} is cut short: the arrow is lost (Energy back)`);
      }
      // 6c: the blow an imbalance invited lands before the guard returns (the
      // window bounds how late it may be taken). Duels showed a 700 ms lock
      // over before a follow-up taken 200 ms in could land, so it was dodged.
      const followUp=session.state.pending;
      if(w.cause==="unbalanced"&&followUp?.attackerId===id&&followUp.hits.length){
        const lands=followUp.hits[0]!.impactTick,other=id==="hero"?"enemy":"hero";
        if(other==="hero")duel.defenceLockUntil=Math.max(duel.defenceLockUntil,lands);else duel.enemyDefenceLockUntil=Math.max(duel.enemyDefenceLockUntil,lands);
        combatLog.add(now,"effect",other,`still off balance when the follow-up lands (+${Math.round(lands-now)} ms): no defence`);
      }
      return true;
    }
    session.takeCounter(id,now,distance);
    beginPerfectCounter(session.state.pendingCounter!,now,w.cause);
    return true;
  }
  /**
   * Phase 6b: an archer taking its turn within a blade's reach is exposed: the
   * blade is offered an opening when the turn starts within reach, and when the
   * archer steps into reach (the rules cap them per turn). The same for both.
   */
  /** Whether a fighter can act in its turn now (handed to it, not staggered or defending). */
  function canAct(id:"hero"|"enemy"):boolean{
    // Phase C: either fighter acts from the shared neutral state too.
    return (session.continuous?["choice","attack","enemy_pause","windup"].includes(duel.presentation):
      id==="hero"?duel.presentation==="choice"||duel.presentation==="attack":
      duel.presentation==="enemy_pause"||duel.presentation==="windup")&&
      ["ready","moving","attacking"].includes(moves.fsm(id==="hero"?hero:enemy).state);
  }
  function offerExposed(now:number):void{
    if(!skinnedActors||legacyMotion||session.state.phase==="complete")return;
    // Phase C: the exposed archer is the one whose shot is live.
    const archer=(session.continuous?session.state.pending?.attackerId:session.state.activeActorId) as "hero"|"enemy"|undefined;
    if(!archer)return;
    const blade=archer==="hero"?"enemy":"hero";
    const reach=exposedReach(session.state,session.catalog,blade);
    const distance=movement.separation(hero.root,enemy.root);
    const archerActs=canAct(archer);
    const bladeFree=["ready","moving"].includes(moves.fsm(blade==="hero"?hero:enemy).state);
    const exposed=!!reach&&distance<=reach.max&&distance>=reach.min&&archerActs&&bladeFree;
    const key=session.state.turn+":"+archer;
    if(duel.exposedWatch.key!==key||!exposed){duel.exposedWatch={key,since:exposed?now:null,offered:false};return;}
    duel.exposedWatch.since??=now;
    // Once per stretch in reach (the rules cap a turn's openings).
    if(duel.exposedWatch.offered||now-duel.exposedWatch.since<EXPOSED_OPENING.graceMs)return;
    duel.exposedWatch.offered=true;
    if(session.offerExposed(blade,now,distance))
      combatLog.add(now,"counter",blade,`the ${archer} is exposed in its reach (sep ${distance.toFixed(2)} m, `+
        `in reach ${Math.round(now-duel.exposedWatch.since)} ms while it could act)`);
  }
  /** A window, announced once as it opens (also when it is taken in the
   * frame it opens: a tap kept while rising). */
  function announceOpening(w:NonNullable<typeof session.state.counterWindow>,now:number):void{
    const key=w.actorId+":"+w.opensTick;
    if(duel.counterWindowSeen===key)return;
    duel.counterWindowSeen=key;
    counterStats.opened[w.actorId as "hero"|"enemy"]++;
    combatLog.add(now,"counter",w.actorId,`opening (${w.cause}): may counter for ${w.closesTick-w.opensTick} ms`);
    if(w.actorId==="hero"){moves.notice("OPENING · COUNTER NOW");moves.updateHud();}
  }
  /** Each frame: a newly opened window is announced; the opponent decides on its own. */
  function counterFrame(now:number):void{
    offerExposed(now);
    const w=session.state.counterWindow;
    // A committed charge's mark lasts only while its opening is open.
    if(!w){duel.committedOpening=null;return;}
    const key=w.actorId+":"+w.opensTick;
    if(now>=w.opensTick&&!moves.rollPending(w.actorId))announceOpening(w,now);
    if(w.actorId==="enemy"&&skinnedActors&&moves.counterPresentable()&&!moves.rollPending("enemy")){
      if(duel.enemyCounterAt?.key!==key&&w.cause==="exposed"&&duel.committedOpening==="enemy"){
        // C6.6 6c: an opening its own committed charge made is taken as it
        // arrives: the strike was the run's intent (no second thought).
        duel.committedOpening=null;
        duel.enemyCounterAt={key,at:now,take:true};
        combatLog.add(now,"counter","enemy","strikes as it arrives (committed charge)");
      }
      if(duel.enemyCounterAt?.key!==key){
        // Phase 6b: a utility (combat-ai openingTerms), not a coin.
        const base=w.attackId?session.catalog.attacks[w.attackId]?.damage:session.catalog.counters?.[w.counterId]?.damage;
        const me=session.state.actors.enemy!,them=session.state.actors.hero!;
        const take=duel.enemyBrain.takesOpening({damage:Math.round((base??0)*COUNTER_WINDOW_DAMAGE_SHARE[w.cause]),
          targetHp:them.hp,ownHpShare:me.hp/me.maxHp,answerable:(w.chain??1)+1<=OPENING_CHAIN_LIMIT});
        const u=duel.enemyBrain.lastOpening;
        const why=u?` (chance ${u.chance.toFixed(2)}: ${Object.entries(u.terms).filter(([,v])=>v!==0).map(([k,v])=>`${k} ${v>0?"+":""}${v.toFixed(2)}`).join(", ")})`:"";
        // Its own roll's opening is not seen but planned as it rises: taken as
        // it opens, as the hero's tap kept while rising (ROLL_COUNTER_BUFFER_MS).
        const rolled=duel.rolledOpening?.actorId==="enemy"&&duel.rolledOpening.opensTick===w.opensTick;
        const delay=rolled?0:duel.enemyBrain.profile.perceptionDelayTicks;
        duel.enemyCounterAt={key,at:w.opensTick+delay,take};
        combatLog.add(now,"counter","enemy",(take?rolled?"takes its opening as it comes up out of the roll":
          `sees the opening, counters in ${delay} ms`:"lets the opening pass")+why);
      }
      if(duel.enemyCounterAt.take&&now>=duel.enemyCounterAt.at&&now<=w.closesTick&&!reeling(fighters.enemy.state)&&
        now>=duel.enemyDefenceLockUntil&&(session.state.actors.enemy?.readyAtTick??0)<=now){
        duel.enemyCounterAt.take=false;
        takeCounterWindow("enemy",now);
      }
    }
    if(w.actorId==="hero"&&now>w.closesTick&&counterStats.expiredKey!==key){counterStats.expiredKey=key;moves.updateHud();}
  }
  const counterStats={opened:{hero:0,enemy:0},taken:{hero:0,enemy:0},expiredKey:""};
  /**
   * A perfect counter is authored gameplay with its own delayed impact.
   * It costs no extra action and does not open another reaction window.
   * Movement can still carry the opponent clear of the swing.
   */
  function beginPerfectCounter(counter: PendingCounter, now: number, opening?: string): void {
    const fighter = counter.attackerId === "hero" ? hero : enemy;
    const target = counter.defenderId === "hero" ? hero : enemy;
    const ranged = counter.presentation === "bow_shot";
    if (ranged) throw new Error("Ranged interception continues its existing arrow, not a second attack.");
    const side=fighter===hero?"hero":"enemy";
    const effort=skinnedActors&&!legacyMotion&&MELEE_TIMING_FROM_CLIP?moves.planEffort(side,"counter",now):undefined;
    let sequence=SWORD_RIPOSTE_COUNTER;
    if(effort){
      const impact=Math.round((counter.impactTick-counter.startedTick)/effort.rate);
      counter={...counter,impactTick:counter.startedTick+impact,recoveryScale:effort.recovery};
      session.state={...session.state,pendingCounter:counter};
      const tail=sequence.durationMs-sequence.cues.find(c=>c.type==="counter_impact")!.atMs;
      sequence={...sequence,durationMs:impact+Math.round(tail*effort.recovery),
        cues:sequence.cues.map(c=>c.type==="counter_impact"?{...c,atMs:impact}:c)};
      moves.commitEffort(side,effort,now);
      duel.stamina.swing(side,"counter",now);
    }
    duel.counterSweep=skinnedActors&&!legacyMotion?new CounterSweep(counter):null;
    opponentContact.permits.delete(counter.attackerId);
    moves.setPhase("counter", "counter", now);
    fighter.face(target.root.position);
    moves.fighterEvent(fighter, "attack", now, attackTimeline("riposte",
      sequence.cues.filter(c => c.type === "counter_impact").map(c => c.atMs),
      sequence.durationMs, ["melee"]));
    // Owner (24 Dec): it goes in as far as its own blade reaches (the
    // catalogue's 2.2 m left it swinging at the air after a hop back).
    if(skinnedActors&&!legacyMotion)moves.closeIn(fighter,target,session.catalog.counters?.[counter.id]?.reachMeters??MELEE_COUNTER_REACH_METERS,
      {motion:"riposte",approachDurationMs:(counter.impactTick-counter.startedTick)*.8,sequence},now);
    fighter.play("riposte",moves.motionTiming(sequence,effort));
    if(skinnedActors&&!legacyMotion)moves.skinned(fighter)?.strikeMps(undefined,undefined,true);
    else sound.play("slash");
    duel.choreography.start(sequence, now);
    moves.showEnemyIntent(counter.attackerId === "enemy" ? "AUTOMATIC COUNTER" : "COUNTERED");
    duel.lastMessage = opening ? "COUNTER · Taking the opening" : "PERFECT PARRY · Riposte";
    moves.notice(opening ? "COUNTER" : "PERFECT PARRY · RIPOSTE");
    moves.updateHud();
  }
  function finishPerfectCounter(now: number): void {
    const queued = session.state.pendingCounter;
    if (!queued || duel.presentation !== "counter" || now < queued.impactTick) return;
    const check=duel.counterSweep?.counter===queued?duel.counterSweep:null;
    const hit=check?.hit;
    if(check&&!hit&&now<=check.deadline)return;
    const by=queued.attackerId==="hero"?"hero":"enemy";
    const drive=moves.driveOf(by,hit?.tick??now,hit?.motion?.closing,hit?.motion?.normal,hit?.motion?.local);
    const power=skinnedActors&&!legacyMotion&&hit?.regionId?moves.powerOf(by,queued.id,hit.regionId,drive,now):null;
    const result = session.counterIfReady(now,skinnedActors&&!legacyMotion?{actualRegionId:hit?.regionId??null,...(power?{share:power.share,damageType:power.type}:{})}:"legacy");
    if (!result) return;
    duel.counterSweep=null;
    const victim = result.outcome.defenderId === "hero" ? hero : enemy;
    const {damage,breakdown}=result.outcome;
    moves.noteWound(breakdown,now);
    const detail=hit?.tick!=null?hit.surface+" on "+hit.regionId+" at "+Math.round(hit.tick-queued.impactTick)+" ms from impact":
      skinnedActors&&!legacyMotion?"no scoring contact":"legacy";
    combatLog.add(now,"counter",queued.attackerId,queued.id+" "+detail+" dmg "+damage+"; hp "+queued.defenderId+" "+session.state.actors[queued.defenderId]?.hp);
    if(!damage){
      duel.lastMessage="Counter missed";
      moves.notice("COUNTER MISSED",true);
      sound.play("miss");
      moves.updateHud();
      return;
    }
    const permit=permitHit(hit,check?.prop,"hit",damage,breakdown.actualRegionId,now);
    if(permit)opponentContact.permits.set(queued.attackerId,permit);
    if(hit?.point)targetPoint.fromArray(hit.point);
    else{
      victim.root.getWorldPosition(targetPoint);
      targetPoint.y += moves.chestHeight(victim, 1.65);
    }
    const side=queued.attackerId==="hero"?"hero":"enemy";
    moves.holdContact(now,moves.weaponSide(side).weapon,false,false);
    if(impactDirector.claim("counter/"+queued.id+"/"+queued.impactTick))effects.impact(bodyMaterial(moves.weaponSide(side).weapon,false,breakdown.reasons.some(r=>r.startsWith("armor:"))),
      targetPoint,victim.root.position.clone().sub((side==="hero"?hero:enemy).root.position),.78*drive,now,duel.quality==="low");
    visualFeedback.emit("critical", targetPoint, now,
      result.outcome.damage, result.outcome.defenderId === "hero");
    // The struck fighter's state follows its body (it was still "attacking"
    // through the riposte's hit clip: Phase 2/3 duel runs).
    moves.fighterEvent(victim, "hit", now, reactionTimeline("light"));
    victim.play("hit");
    director.impact(.20);
    moves.notice("COUNTER STRIKE · " + result.outcome.damage + " DAMAGE");
    duel.lastMessage = "Counter dealt " + result.outcome.damage + " damage.";
    moves.updateHud();
  }
  return {heroCounterRising,heroCounterOpen,takeCounterWindow,canAct,counterFrame,beginPerfectCounter,
    finishPerfectCounter};
}
