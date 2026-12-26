import type {PendingAttack, DamageType} from "@trilok/combat";
import * as THREE from "three";
import {ARCHERY_REACTION, type CombatCue} from "../combat/sequences";
import type {AnimatedWarrior} from "../actors/AnimatedWarrior";
import {presentationForAttack} from "../combat/attack-presentation";
import type {Fight} from "./Fight";
import type {Moves} from "./Moves";

/** What it needs of the rest of the fight. */
export type ExchangesNeeds=Pick<Moves,
  "activeIncomingId"|"aimNote"|"aimedFlight"|"applyEnemyDefense"|"archerFrame"|"arrowMiss"|"beginPerfectCounter"|
  "blowKey"|"chestHeight"|"chosenDefense"|"classifyInterruption"|"defenseGeometry"|"finishPerfectCounter"|
  "meleeVerdict"|"playOutcome"|"powerOf"|"recordContact"|"setPhase"|"showEnemyIntent"|"skinned"|"swingsHeard"|
  "trajectoryImpact"|"updateHud">;
/** A blow's moments as they come due: the release, the impact, the hand-over to the next turn. */
export function createExchanges(fight:Fight,moves:ExchangesNeeds){
  const {duel,skinnedActors,legacyMotion,session,enemyHitVolumes,movement,hero,enemy,heroHitVolumes,defenseBuffer,
    director,combatLog,heroSocket,targetPoint,projectiles,drawOffsets,effects,air,sound,runtimeGuard}=fight;
  /** The force of the blow that is landing, for the rules. */
  function blowIn(pending:PendingAttack,verdict:Exclude<ReturnType<typeof moves.meleeVerdict>,"wait">,now:number):{contactShare?:number;contactType?:DamageType}{
    if(verdict)return verdict.contactShare===undefined?{}:{contactShare:verdict.contactShare,...(verdict.contactType?{contactType:verdict.contactType}:{})};
    if(!skinnedActors||legacyMotion||!pending.projectileGeometry||!duel.pendingSpatialImpact?.actualRegionId)return {};
    const power=moves.powerOf(pending.attackerId==="hero"?"hero":"enemy",pending.moveId,duel.pendingSpatialImpact.actualRegionId,1,now);
    return {contactShare:power.share,contactType:power.type};
  }
  function landPlayerHit(now: number): void {
    const pending = session.state.pending;
    if(!pending || pending.attackerId!=="hero" || duel.presentation!=="attack")return;
    const waitingForDefense=moves.applyEnemyDefense(now);
    const option=session.activeDefense
      ? session.legalReactions().find(x=>x.moveId===session.activeDefense!.moveId &&
        x.technique==="projectile_intercept") : undefined;
    const clashTick=session.activeInterceptionPlan?.clashTick ?? option?.clashTick;
    if(clashTick!==undefined){
      if(now<clashTick)return;
    }else if(pending.projectileGeometry){
      if(!duel.pendingSpatialImpact)
        duel.pendingSpatialImpact=moves.trajectoryImpact(pending,enemyHitVolumes,now);
      if(!duel.pendingSpatialImpact)return; // Projectile has not touched or expired.
    }else if(now<pending.impactTick)return;
    const distance=movement.separationForHit(hero.root,enemy.root);
    if(!option && !pending.projectileGeometry && !duel.pendingSpatialImpact && duel.shotSnapshot)
      duel.pendingSpatialImpact=enemyHitVolumes.impact(duel.shotSnapshot);
    if(duel.pendingSpatialImpact)duel.impactWorldPoint=duel.pendingSpatialImpact.impactPoint;
    if(!pending.projectileGeometry&&clashTick===undefined&&!waitingForDefense)moves.recordContact(hero,"enemy",now);
    const verdict=clashTick===undefined&&!waitingForDefense?moves.meleeVerdict(now):null;
    if(verdict==="wait")return;
    if(verdict)duel.pendingSpatialImpact={actualRegionId:verdict.actualRegionId,contact:verdict.contact,
      impactPoint:duel.impactWorldPoint??enemy.root.position.clone()};
    const geometry=moves.defenseGeometry(now);
    const arrowReason=geometry.arrowGuard?undefined:moves.arrowMiss(pending,duel.pendingSpatialImpact,now);
    const missReason=verdict?.missReason??arrowReason;
    const guardPoint=geometry.point??(duel.sweep.key===moves.blowKey()?duel.sweep.guard?.contact?.point:undefined);
    const result=session.resolveIfReady(now,distance,waitingForDefense,
      duel.pendingSpatialImpact?{...duel.pendingSpatialImpact,dodgeThreat:geometry.dodgeThreat,arrowGuard:geometry.arrowGuard,shieldStop:geometry.shieldStop,meleeContest:verdict?.meleeContest,...(missReason?{missReason}:{}),...blowIn(pending,verdict,now)}:undefined,
      skinnedActors&&!legacyMotion?moves.classifyInterruption:undefined);
    if(!result)return;
    duel.enemyBrain.observeAttack(result.outcome.attackerId,result.outcome.breakdown.intendedRegionId??result.outcome.breakdown.actualRegionId);
    if(result.outcome.hitIndex===0)duel.enemyBrain.observeMove(result.outcome.attackerId,pending.moveId);
    moves.playOutcome(result,now,guardPoint,geometry.contact,geometry.stuck);
    duel.pendingSpatialImpact=null;
    duel.plannedEnemyDefense=null;
    if(result.outcome.counter)moves.beginPerfectCounter(result.outcome.counter,now);
  }
  function finishEnemyImpact(now: number): void {
    const pending=session.state.pending;
    if(!pending || pending.attackerId!=="enemy" || duel.presentation!=="windup")return;
    const option=session.activeDefense
      ? session.legalReactions().find(x=>x.moveId===session.activeDefense!.moveId &&
        x.technique==="projectile_intercept") : undefined;
    const clashTick=session.activeInterceptionPlan?.clashTick??option?.clashTick;
    if(clashTick!==undefined){
      if(now<clashTick)return;
    }else if(pending.projectileGeometry){
      if(!duel.pendingSpatialImpact)
        duel.pendingSpatialImpact=moves.trajectoryImpact(pending,heroHitVolumes,now);
      if(!duel.pendingSpatialImpact)return;
    }else if(now<pending.impactTick)return;
    const distance=movement.separationForHit(enemy.root,hero.root);
    if (!pending.projectileGeometry && pending.intendedRegionId) {
      duel.pendingSpatialImpact = heroHitVolumes.meleeImpact(
        enemy.socketWorld(new THREE.Vector3()), pending.intendedRegionId,
        session.catalog.attacks[pending.moveId]!.reachMeters, distance);
    }
    if(!option && !pending.projectileGeometry && !duel.pendingSpatialImpact && duel.shotSnapshot)
      duel.pendingSpatialImpact=heroHitVolumes.impact(duel.shotSnapshot);
    if(duel.pendingSpatialImpact)duel.impactWorldPoint=duel.pendingSpatialImpact.impactPoint;
    if(!pending.projectileGeometry&&clashTick===undefined)moves.recordContact(enemy,"hero",now);
    const verdict=clashTick===undefined?moves.meleeVerdict(now):null;
    if(verdict==="wait")return;
    if(verdict)duel.pendingSpatialImpact={actualRegionId:verdict.actualRegionId,contact:verdict.contact,
      impactPoint:duel.impactWorldPoint??hero.root.position.clone()};
    const geometry=moves.defenseGeometry(now);
    const arrowReason=geometry.arrowGuard?undefined:moves.arrowMiss(pending,duel.pendingSpatialImpact,now);
    const missReason=verdict?.missReason??arrowReason;
    const guardPoint=geometry.point??(duel.sweep.key===moves.blowKey()?duel.sweep.guard?.contact?.point:undefined);
    const result=session.resolveIfReady(now,distance,undefined,
      duel.pendingSpatialImpact?{...duel.pendingSpatialImpact,dodgeThreat:geometry.dodgeThreat,arrowGuard:geometry.arrowGuard,shieldStop:geometry.shieldStop,meleeContest:verdict?.meleeContest,...(missReason?{missReason}:{}),...blowIn(pending,verdict,now)}:undefined,
      skinnedActors&&!legacyMotion?moves.classifyInterruption:undefined);
    if(!result)return;
    duel.enemyBrain.observeAttack(result.outcome.attackerId,result.outcome.breakdown.intendedRegionId??result.outcome.breakdown.actualRegionId);
    if(result.outcome.hitIndex===0)duel.enemyBrain.observeMove(result.outcome.attackerId,pending.moveId);
    moves.playOutcome(result,now,guardPoint,geometry.contact,geometry.stuck);
    duel.pendingSpatialImpact=null;
    // A multi-hit attack is still in the defender's reaction phase after its
    // first hit. Do NOT cancel the choreography, retreat, or enter next turn.
    // The domain advances the hit cursor and resets chosen defense per hit.
    if(!result.outcome.finalHit){
      defenseBuffer.clear();
      duel.enemyBrain.observeDefense("hero",result.outcome.technique);
      const next=session.state.pending!;
      moves.showEnemyIntent("COMBINATION · HIT "+(next.hitIndex+1)+"/"+next.hits.length);
      duel.lastMessage="STRIKE "+(result.outcome.hitIndex+1)+
        " RESOLVED · React again when the next weapon swing connects!";
      director.setShot("defense");
      moves.updateHud();
      return;
    }
    duel.enemyBrain.observeDefense("hero",result.outcome.technique);
    if(result.outcome.projectileClash)return;
    if(result.outcome.counter){
      moves.beginPerfectCounter(result.outcome.counter,now);
      return;
    }
    // Owner: a melee attacker stays close after its strike (it pressed in);
    // spacing for the weapon it then holds moves it, at a walk the gait
    // shows. The pre-rework review still walks back to its mark.
    if (!skinnedActors || legacyMotion) {
      movement.retreat(enemy.root,now,ARCHERY_REACTION.durationMs);
    }
    duel.enemyBrain.markRecovering();
    moves.setPhase("reaction","reaction",now);
    duel.choreography.start(ARCHERY_REACTION,now);
    // Phase 4 (owner, 12 Dec: "it stops midway"): hit, dodged or parried, the
    // swing plays through its follow-through and recovery and then returns to
    // idle on its own, as the hero's does (it was cut to idle at the impact).
    if (!skinnedActors || legacyMotion) enemy.play("idle");
  }
  /** Back to idle, unless the fighter's attack is still following through (it
   * ends on its own; a new action may still cut in). */
  function idleAfterFollowThrough(w: AnimatedWarrior): void {
    if (skinnedActors && !legacyMotion && moves.skinned(w)?.actionState === "attack") return;
    w.play("idle");
  }
  function onCue(cue: CombatCue, at: number, now: number): void {
    combatLog.add(now, "cue", session.state.pending?.attackerId ?? session.state.pendingCounter?.attackerId ?? "",
      `${cue} (due ${Math.round(now - at)} ms ago)`);
    switch (cue) {
      case "counter_impact":
        moves.finishPerfectCounter(now);
        break;
      case "camera_draw":
      case "melee_draw":
        director.setShot(session.state.pending?.attackerId === "enemy" ? "enemy_attack" : "attack");
        break;
      case "bow_release": {
        const enemyAttacks = session.state.pending?.attackerId === "enemy";
        const attacker = enemyAttacks ? enemy : hero;
        const defender = enemyAttacks ? hero : enemy;
        attacker.socketWorld(heroSocket);
        defender.root.getWorldPosition(targetPoint);
        targetPoint.y += moves.chestHeight(defender, 1.7);
        const pending=session.state.pending;
        if(!pending)break;
        const id=moves.activeIncomingId();
        if(!id)break;
        duel.incomingProjectileId=id;
        if(pending.projectileGeometry){
          // Owner (quick draw log: the arrow left 1.06 m from the bow hand, a
          // dodge still carrying the archer when the shot was planned): the
          // arrow leaves from the bow hand where it is now, re-aimed at the
          // same point at the same tick; the shared geometry is updated, so
          // the flight drawn, the hit test and the instincts stay one.
          const planned=pending.projectileGeometry.incoming;
          if(skinnedActors&&!legacyMotion&&planned.kind==="ballistic"&&pending.impactTick-Math.floor(at)>=10){
            // The arrow leaves along the drawn arrow, whatever it was aimed
            // at (owner, 24 Dec: it flew at the target from a bow pointing
            // elsewhere). The body has been bringing the bow onto this flight
            // since the draw (aimBows); what it did not reach is a miss.
            const line=moves.skinned(attacker)?.drawnArrow,who=enemyAttacks?"enemy":"hero";
            // From the string: at arm's length the bow is already past the body.
            const from=line?.nock??heroSocket;
            const {flight:ideal,tracked}=moves.aimedFlight(pending,attacker,defender,from,Math.floor(at),now);
            if(tracked>.05)combatLog.add(now,"attack",who,`tracks its target to the release: aim moved ${tracked.toFixed(2)} m`);
            if(duel.arrowTargetAtShot&&moves.chosenDefense()?.technique!=="dodge")duel.arrowTargetAtShot=defender.root.position.clone();
            let incoming=ideal;
            if(line&&ideal.kind==="ballistic"){
              const v=ideal.velocity,wanted=new THREE.Vector3(v.x,v.y,v.z),along=line.rest.clone().sub(line.nock).normalize();
              const off=THREE.MathUtils.radToDeg(along.angleTo(wanted)),reach=defender.root.position.distanceTo(attacker.root.position);
              combatLog.add(now,"attack",who,`the arrow flies as the bow points: ${off.toFixed(1)} deg off its aim (${(Math.tan(Math.min(1.4,off*Math.PI/180))*reach).toFixed(2)} m at the target)`);
              along.multiplyScalar(wanted.length());
              incoming={...ideal,velocity:{x:along.x,y:along.y,z:along.z}};
            }
            session.state={...session.state,pending:{...pending,projectileGeometry:{...pending.projectileGeometry,incoming}}};
          }
          const flightPath=session.state.pending!.projectileGeometry!.incoming;
          projectiles.launchTrajectory(id,flightPath,at);
          // Phase 3b (ArrowFlight): how far the bow hand is from where the
          // flight was planned to leave, and the hand at full draw learned
          // for the archer's next shot.
          const path=planned;
          if(path.kind==="ballistic"&&skinnedActors&&!legacyMotion){
            const planned=new THREE.Vector3(path.origin.x,path.origin.y,path.origin.z);
            const aim=new THREE.Vector3(path.origin.x+path.velocity.x,0,path.origin.z+path.velocity.z);
            const {ahead,left}=moves.archerFrame(attacker,aim);
            const rel=heroSocket.clone().sub(attacker.root.position);
            const drawn={ahead:rel.dot(ahead),up:rel.y,side:rel.dot(left)};
            drawOffsets.set(attacker,drawn);
            const flown=flightPath.kind==="ballistic"?flightPath.velocity:path.velocity;
            const speed=Math.hypot(flown.x,flown.y,flown.z);
            combatLog.add(now,"attack",enemyAttacks?"enemy":"hero",`arrow leaves at ${speed.toFixed(1)} m/s, `+
              `${Math.round(pending.impactTick-path.startTick)} ms flight; bow hand ${heroSocket.distanceTo(planned).toFixed(2)} m from the planned start${flightPath!==path?" (leaves from the bow)":""} `+
              `(hand ahead ${drawn.ahead.toFixed(2)}, up ${drawn.up.toFixed(2)}, left ${drawn.side.toFixed(2)} m; height ${(moves.chestHeight(attacker,1.7)/.62).toFixed(2)} m)`+
              moves.aimNote(attacker));
          }
        }else{
          projectiles.launch(id,heroSocket,duel.shotSnapshot?.toward ?? targetPoint,
            at,Math.max(1,pending.impactTick-at));
        }
        if(!enemyAttacks&&pending.startedTick===duel.chargedShotTick){
          effects.glint("hero",heroSocket,now);
          air.pulse(heroSocket,targetPoint.clone().sub(heroSocket),now,"release");
          duel.chargedShotTick=undefined;
        }
        sound.play("release");
        break;
      }
      case "melee_swing": {
        const pending=session.state.pending;
        if(!pending)break;
        const feel=presentationForAttack(session.catalog.attacks[pending.moveId]!).feel;
        if(feel&&!moves.swingsHeard(pending)){
          sound.play(feel.swingSound);
        }
        break;
      }
      case "melee_impact":
        if (session.state.pending?.attackerId === "enemy") {
          moves.recordContact(enemy, "hero", now);
          finishEnemyImpact(now);
        } else {
          moves.recordContact(hero, "enemy", now);
          landPlayerHit(now);
        }
        break;
      case "arrow_hit":
        // (Phase 4: the shot's impact time opens the archer to a stalker,
        // whether it hit or not.)
        duel.lastArrowLandedAt = at;
        // Deadline fallback only. Swept projectile-body contact normally wins
        // and resolves earlier, using the exact hit point and contact tick.
        if (session.state.pending?.attackerId === "enemy") finishEnemyImpact(now);
        else landPlayerHit(now);
        break;
      case "melee_recover":
        // C6.6: a melee attacker stays where its strike took it (it presses);
        // an archer facing it opens the distance itself (spacing, escapes).
        // The pre-rework review still walks back to its place.
        if (!skinnedActors || legacyMotion) {
          if (session.state.pending?.attackerId === "enemy") {
            movement.retreat(enemy.root, now, 675);
          } else {
            movement.retreat(hero.root, now, 675);
          }
        }
        director.setShot("decision");
        break;
      case "camera_defense":
        director.setShot("defense");
        break;
      case "feint_flash": {
        // Presentation-only: the swing breaks off here (no hit cursor, no
        // damage). C6.6 Phase 5: no text tells it apart; the defender reads
        // the motion (the old "FALSE SWING" notice told it for them).
        const pending=session.state.pending;
        if(pending){
          runtimeGuard.record(now,pending.attackerId+"-feint",pending.moveId);
          combatLog.add(now,"attack",pending.attackerId,`${pending.moveId}: the swing breaks off (feint)`);
          moves.updateHud();
        }
        break;
      }
      case "enemy_swing": {
        director.setShot("windup");
        const pending=session.state.pending;
        if(pending){
          const feel=presentationForAttack(session.catalog.attacks[pending.moveId]!).feel;
          if(feel&&!moves.swingsHeard(pending)){
            sound.play(feel.swingSound);
          }
        }
        break;
      }
      case "enemy_impact":
        // A pattern move's contact (the same for the hero's: Phase 5 feint).
        if (session.state.pending?.attackerId === "hero") {
          moves.recordContact(hero, "enemy", now);
          landPlayerHit(now);
          break;
        }
        if (session.state.pending?.attackerId === "enemy") moves.recordContact(enemy, "hero", now);
        finishEnemyImpact(now);
        break;
      case "reaction_close":
        finishEnemyImpact(now);
        break;
      case "camera_recover":
        director.setShot("decision");
        break;
    }
  }
  return {landPlayerHit,finishEnemyImpact,idleAfterFollowThrough,onCue};
}
