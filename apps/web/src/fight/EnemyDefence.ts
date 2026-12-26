import {type PendingAttack, INTENT_TUNING, gradeReactionV2} from "@trilok/combat";
import type {DefenderSight, DefenseIntent} from "@trilok/combat-ai";
import {defenseOpeningTick} from "../combat/BufferedDefense";
import {FEINT_CONFIG} from "../actors/SkinnedWarriorMotions";
import * as THREE from "three";
import {defenceTimeline} from "../combat/ActionTimeline";
import type {Fight} from "./Fight";
import type {Moves} from "./Moves";
import {
  FREE_SWING, DODGE_WHIFF_MS, PARRY_WHIFF_MS, DEFENCE_RECOVERY_MS, DODGE_BACK_MS, DEFENCE_ACTIVE_MS
} from "./tuning";

/** C6.6 Phase 5: a defender that read a feint as false sees the real
 * strike after this share of its reaction delay (it was watching for it). */
const FEINT_READ_CONFIG={primedDelayShare:.5};

/** What it needs of the rest of the fight. */
export type EnemyDefenceNeeds=Pick<Moves,
  "beginDodgeCheck"|"dodgeMove"|"dodgingInStride"|"fighterEvent"|"launchInterception"|"looseBow"|"meleeStop"|
  "mobility"|"readyBow"|"rollIntended"|"showEnemyIntent"|"skinned"|"swingsFree"|"updateHud">;
/** What the opponent sees coming, and what it does about it. */
export function createEnemyDefence(fight:Fight,moves:EnemyDefenceNeeds){
  const {duel,session,combatLog,LAB_SKILL,movement,hero,enemy,skinnedActors,defenceShownAt,sound}=fight;
  function defenderSight(pending:PendingAttack):DefenderSight{
    const drawn=pending.attackerId==="hero"&&pending.hitIndex===0&&duel.heldDrawShownAt?.startedTick===pending.startedTick?Math.floor(duel.heldDrawShownAt.since):null;
    const threatFromTick=pending.hitIndex>0?pending.hits[pending.hitIndex-1]!.impactTick:drawn??pending.startedTick;
    const options=session.legalReactions();
    const aimFromTick=options.length?Math.min(...options.map(o=>defenseOpeningTick(pending,o))):null;
    const path=pending.projectileGeometry?.incoming;
    const releaseTick=path?(path.kind==="ballistic"?path.startTick:path.segments[0]!.startTick):undefined;
    return releaseTick===undefined?{threatFromTick,aimFromTick}:{threatFromTick,aimFromTick,releaseTick};
  }
  /** The opponent perceives each hit after its reaction delay and only then
   * picks its answer (or none) from what it has seen. */
  /** C6.6 Phase 5: when a pending feint's swing breaks off (tick), if any. */
  function feintBreakTick(pending:PendingAttack):number|null{
    const feints=session.catalog.attacks[pending.moveId]?.pattern?.feintAtTicks;
    return pending.hitIndex===0&&feints?.length?pending.startedTick+feints[feints.length-1]!:null;
  }
  /**
   * C6.6 Phase 5: the opponent sees a feint's swing like any strike. Unless it
   * reads it as false (enemyBrain.readsFeint, by skill), it answers it where
   * that swing would land, too early for the rules (a whiff it must recover
   * from); either way it looks again at the real strike once the swing breaks
   * off, after its reaction delay.
   */
  function perceiveFeint(pending:PendingAttack,key:string,tick:number,now:number):boolean{
    const breakTick=feintBreakTick(pending);
    if(breakTick===null)return false;
    if(duel.feintRecheck?.key===key){
      if(tick<duel.feintRecheck.at||tick<duel.enemyDefenceLockUntil||duel.plannedEnemyDefense)return true;
      // Seen from the break-off; a primed reader's shorter delay is already in
      // `at`, so the brain counts its reaction from where it then perceives.
      const sight={threatFromTick:Math.min(duel.feintRecheck.breakTick,duel.feintRecheck.at-duel.enemyBrain.profile.perceptionDelayTicks),
        aimFromTick:defenderSight(pending).aimFromTick};
      duel.feintRecheck=null;
      duel.enemyBrain.forgetReaction();
      let plan=readyOrDodge(duel.enemyBrain.planReaction(session.state,session.catalog,"enemy",tick,sight),tick);
      if(plan&&plan.atTick<duel.enemyDefenceLockUntil)plan=null;
      duel.plannedEnemyDefense=plan;
      combatLog.add(now,"perceive","enemy",`${pending.moveId}: the real strike seen +${Math.round(tick-breakTick)} ms after the break-off; `+
        (plan?`answers ${plan.technique} at ${Math.round(plan.atTick-pending.impactTick)} ms from impact`:`no answer (${duel.enemyBrain.lastRefusal??"its whiff recovery"})`));
      if(plan){duel.enemyIntent="DEFENSE READY";moves.updateHud();}
      return true;
    }
    if(duel.perceivedHitKey===key)return true;
    const sight=defenderSight(pending);
    if(tick<duel.enemyBrain.perceivesAt(sight))return true;
    duel.perceivedHitKey=key;
    const reads=tick<breakTick&&duel.enemyBrain.readsFeint();
    // One that read the feint is watching for the real strike: it sees it
    // sooner (FEINT_READ_CONFIG.primedDelayShare of its reaction delay).
    const delay=duel.enemyBrain.profile.perceptionDelayTicks*(reads?FEINT_READ_CONFIG.primedDelayShare:1);
    duel.feintRecheck={key,at:Math.max(tick,Math.round(breakTick+delay)),breakTick};
    if(tick>=breakTick)return true;
    let fooled:DefenseIntent|null=null;
    if(!reads){
      const plan=duel.enemyBrain.planReaction(session.state,session.catalog,"enemy",tick,sight);
      // Where the swing it shows would land (it breaks off just before).
      const fake=breakTick+Math.round(FEINT_CONFIG.breakLeadSeconds*1000);
      if(plan)fooled={...plan,atTick:Math.max(tick,plan.atTick+fake-pending.impactTick)};
      duel.enemyBrain.forgetReaction();
    }
    duel.plannedEnemyDefense=fooled;
    combatLog.add(now,"perceive","enemy",`${pending.moveId}: sees a swing +${Math.round(tick-sight.threatFromTick)} ms after it shows (${LAB_SKILL}); `+
      (reads?"reads it as a feint, waits for the real strike":fooled?`takes it as real, answers ${fooled.technique} where it would land (${Math.round(fooled.atTick-pending.impactTick)} ms from the real impact)`:
        "takes it as real, no answer"));
    return true;
  }
  function perceiveEnemyDefense(now:number):void{
    const pending=session.state.pending;
    if(!pending||pending.defenderId!=="enemy")return;
    // A practice swing out of reach is nothing to defend from, unless the
    // two close before it lands.
    if(moves.swingsFree("hero",pending.startedTick)&&movement.separation(hero.root,enemy.root)>
        moves.meleeStop(hero,session.catalog.attacks[pending.moveId]!.reachMeters)+FREE_SWING.ignoredBeyondMeters)return;
    const key=pending.startedTick+":"+pending.hitIndex;
    const tick=Math.floor(now);
    if(perceiveFeint(pending,key,tick,now))return;
    if(duel.perceivedHitKey===key)return;
    const sight=defenderSight(pending);
    if(tick<duel.enemyBrain.perceivesAt(sight))return;
    duel.perceivedHitKey=key;
    duel.plannedEnemyDefense=duel.enemyBrain.planReaction(session.state,session.catalog,"enemy",tick,sight);
    duel.plannedEnemyDefense=readyOrDodge(duel.plannedEnemyDefense,tick);
    // A read can revise a chase, never an attack already committed. Keep
    // staging, counter windows and equipment recovery on their own clocks.
    if (session.continuous && !duel.stagingCapture && !session.strike("enemy")) {
      // (An arrow it has no answer to finds it running as well as standing.)
      const trade = session.catalog.attacks[pending.moveId]?.delivery === "melee_contact" &&
        pending.impactTick - now < INTENT_TUNING.deliberateMs;
      if (duel.plans.enemy && (duel.plannedEnemyDefense || trade)) {
        duel.plans.enemy = null;
        movement.halt(enemy.root, now);
        combatLog.add(now,"move","enemy","reconsiders approach under threat");
      }
      if (!duel.plannedEnemyDefense && now >= duel.enemyPauseUntil) duel.enemyThinkAt = Math.min(duel.enemyThinkAt, now);
    }
    const hit=pending.hits[pending.hitIndex]!;
    const answer=duel.plannedEnemyDefense?`answers ${duel.plannedEnemyDefense.technique} at ${Math.round(duel.plannedEnemyDefense.atTick-hit.impactTick)} ms from impact`+
      (duel.enemyBrain.lastAnticipated?" (read the release from the draw)":""):
      `no answer (${duel.enemyBrain.lastRefusal??"none planned"})`;
    combatLog.add(now,"perceive","enemy",`${pending.moveId} hit ${pending.hitIndex+1}: seen +${Math.round(tick-sight.threatFromTick)} ms after it shows `+
      `(${LAB_SKILL}, reaction ${duel.enemyBrain.profile.perceptionDelayTicks} ms; aim ${sight.aimFromTick!==null&&sight.aimFromTick<=tick?"seen":"not yet seen"}), `+
      `${Math.round(hit.impactTick-tick)} ms before impact; ${answer}`);
    if(duel.plannedEnemyDefense){duel.enemyIntent="DEFENSE READY";moves.updateHud();}
  }
  /**
   * C6.6 Phase 5: an opponent planning a countershot readies its bow when it
   * sees the shot coming; one whose arrow won't be drawn in time to leave
   * inside the window dodges instead (its own timing error kept).
   */
  function readyOrDodge(plan:DefenseIntent|null,tick:number):DefenseIntent|null{
    if(!plan||plan.technique!=="projectile_intercept")return plan;
    moves.readyBow("enemy",tick,"seeing the shot drawn");
    const options=session.legalReactions();
    const intercept=options.find(o=>o.technique==="projectile_intercept");
    const readyIn=duel.bowReady.enemy.readyInMs(plan.atTick);
    if(!intercept||gradeReactionV2(plan.atTick+readyIn-intercept.targetTick,intercept.timing)!=="miss")return plan;
    const dodge=options.find(o=>o.technique==="dodge");
    combatLog.add(tick,"perceive","enemy",`bow not drawn in time (${Math.round(readyIn)} ms): ${dodge?"dodges instead":"no answer"}`);
    return dodge?{...plan,technique:"dodge",atTick:dodge.targetTick+(plan.atTick-intercept.targetTick)}:null;
  }
  /**
   * C6.6 Phase 5 (review only): what a defender could read of each melee hit,
   * at its defence window's opening, halfway through it and 60 ms before
   * impact, beside the swing that is actually coming (the read's accuracy).
   */
  const readSampled=new Set<string>();
  function sampleStrikeReads(now:number):void{
    const pending=session.state.pending;
    if(!pending||session.catalog.attacks[pending.moveId]?.delivery!=="melee_contact")return;
    const hit=pending.hits[pending.hitIndex]!;
    const options=session.legalReactions();
    if(!options.length)return;
    const opens=Math.min(...options.map(o=>defenseOpeningTick(pending,o)));
    const attacker=pending.attackerId==="hero"?hero:enemy;
    for(const [label,at] of [["opens",opens],["mid",(opens+hit.impactTick)/2],["late",hit.impactTick-60]] as const){
      const key=pending.startedTick+":"+pending.hitIndex+":"+label;
      if(now<at||readSampled.has(key))continue;
      readSampled.add(key);
      if(readSampled.size>400)readSampled.clear();
      const read=moves.skinned(attacker)?.visibleStrike()??null;
      const coming=moves.skinned(attacker)?.nextStrikeLine()?.kind??null;
      if(!read)continue;
      const f=(v:THREE.Vector3|null)=>v?v.toArray().map(x=>x.toFixed(2)).join(","):"-";
      combatLog.add(now,"perceive",pending.defenderId,`read ${pending.moveId} hit ${pending.hitIndex+1} ${label} (${Math.round(hit.impactTick-now)} ms to impact): `+
        `reads ${read.kind}, swing is ${coming??"unknown"}; tip ${f(read.tip)} motion ${f(read.motion)} height ${read.heightMeters.toFixed(2)} clip ${moves.skinned(attacker)?.shownNow?.clip??"-"}`);
    }
  }
  /** AI reactions are scheduled from the telegraph, not granted at impact. */
  function applyEnemyDefense(now: number): number | undefined {
    if (session.strike("enemy")||session.clashLocked) return undefined;
    perceiveEnemyDefense(now);
    const pending = session.state.pending;
    if (!pending || pending.defenderId !== "enemy" || !duel.plannedEnemyDefense) return undefined;
    const scheduled = duel.plannedEnemyDefense.atTick;
    if (Math.floor(now) < scheduled) return scheduled;
    const chosen = duel.plannedEnemyDefense;
    duel.plannedEnemyDefense = null;
    const readyIn = chosen.technique === "projectile_intercept" ? duel.bowReady.enemy.readyInMs(chosen.atTick) : 0;
    const capture = session.captureDefense(chosen.technique, chosen.atTick, "enemy", readyIn);
    if (!capture.accepted) {
      combatLog.add(now, "defence", "enemy", `${chosen.technique} refused: ${capture.reason}`);
      if (skinnedActors && capture.reason === "too_early") {
        // The same whiff as the player's (R4): the body answers, it must
        // recover before another.
        const dodge = chosen.technique === "dodge";
        duel.enemyDefenceLockUntil = now + (dodge ? DODGE_WHIFF_MS : PARRY_WHIFF_MS) * moves.mobility("enemy").recoveryTime;
        moves.fighterEvent(enemy, "defend", now, defenceTimeline(dodge ? "dodge" : "parry", dodge ? DODGE_WHIFF_MS : PARRY_WHIFF_MS,
          DEFENCE_RECOVERY_MS, []));
        if (dodge) moves.skinned(enemy)?.pickDodge("short");
        enemy.play(dodge ? "dodge" : "parry");
        defenceShownAt.set("enemy", now);
        sound.play(dodge ? "dodge" : "parry");
      }
    }
    if (capture.accepted && chosen.technique === "projectile_intercept") {
      if (readyIn > 0) combatLog.add(now, "defence", "enemy", `countershot waits ${Math.round(readyIn)} ms for the draw`);
      moves.looseBow("enemy", now);
    }
    if (capture.accepted) {
      combatLog.add(now, "defence", "enemy", `${chosen.technique} accepted, ${Math.round(chosen.atTick - capture.option.targetTick)} ms from strike`);
      if (chosen.technique === "dodge") {
        const grade = gradeReactionV2(Math.floor(chosen.atTick) - capture.option.targetTick, capture.option.timing);
        moves.beginDodgeCheck(enemy);
        moves.dodgeMove(enemy, hero, now, grade === "partial", moves.rollIntended("enemy", grade));
      }
      // 7a: a parry pressed early is a block (the same rule as the player's).
      const blocking = chosen.technique === "weapon_deflect" &&
        gradeReactionV2(Math.floor(chosen.atTick) - capture.option.targetTick, capture.option.timing) === "partial";
      if (blocking) moves.skinned(enemy)?.pickParry(true);
      if (!moves.dodgingInStride("enemy", now)) enemy.play(chosen.technique === "dodge" ? "dodge" :
        chosen.technique === "projectile_intercept" ? "intercept" : "parry");
      defenceShownAt.set("enemy", now);
      moves.fighterEvent(enemy, "defend", now, defenceTimeline(chosen.technique, chosen.technique === "dodge" ? DODGE_BACK_MS :
        DEFENCE_ACTIVE_MS, DEFENCE_RECOVERY_MS, chosen.technique === "dodge" ? ["evade"] : ["guard"]));
      if (chosen.technique === "projectile_intercept") {
        moves.launchInterception("enemy", chosen.atTick + readyIn);
      } else {
        sound.play(chosen.technique === "dodge" ? "dodge" : "parry");
      }
      moves.showEnemyIntent(chosen.technique === "dodge" ? "DODGING" : blocking ? "BLOCKING" : "PARRYING");
    }
    return undefined;
  }
  const counterPresentable=():boolean=>duel.presentation==="reaction"||duel.presentation==="choice"||
    duel.presentation==="enemy_pause"||duel.presentation==="attack"||duel.presentation==="windup";
  return {feintBreakTick,sampleStrikeReads,applyEnemyDefense,counterPresentable};
}
