import {isReadying} from "../combat/BowReadiness";
import {presentationForAttack} from "../combat/attack-presentation";
import type {BossPhase} from "../combat/BossPhaseDirector";
import {ENEMY_PAUSE_DEADLINE_MS} from "../combat/CombatRuntimeGuard";
import type {AnimatedWarrior} from "../actors/AnimatedWarrior";
import {PURSUIT, catchMs, takesAdvantage} from "@trilok/combat-ai";
import {labNow} from "../core/LabClock";
import {reeling} from "../combat/FighterStates";
import {nextOnWay} from "../movement/Route";
import * as THREE from "three";
import type {Fight} from "./Fight";
import type {Moves} from "./Moves";
import {CLOSE_WAIT_MAX_MS} from "./tuning";

/** The opponent runs in when the attack needs it (waiting out a dodge or a
 * reaction first), then attacks. */
/** The enemy's turn must end inside the runtime guard's deadline for its
 * pause (CombatRuntimeGuard: 5 s from the phase): a chase gives up by then
 * less this margin (ms). */
const ENEMY_TURN_MARGIN_MS = 800;

/** What it needs of the rest of the fight. */
export type EnemyTurnNeeds=Pick<Moves,
  "aggressionOf"|"bladePace"|"chargeNow"|"closeIn"|"closingGap"|"closingRun"|"combatRead"|"drawsFirst"|
  "enemyRearms"|"escape"|"fighterEvent"|"freeToDraw"|"fsm"|"handsOf"|"idleAfterFollowThrough"|"logPending"|
  "looseBow"|"mobility"|"motionTiming"|"needsEscape"|"notice"|"opponentTitle"|"parkStrike"|"performMelee"|
  "performedPlan"|"prepareShot"|"readyBow"|"recedingMps"|"recovering"|"setPhase"|"shootsWhileEscaping"|"skinned"|
  "spacingClass"|"strayRandom"|"strikeCancel"|"switchWeapon"|"updateHud"|"withShotRelease">;
/** What the opponent does with its turn: thinks, closes in, attacks, gives up. */
export function createEnemyTurn(fight:Fight,moves:EnemyTurnNeeds){
  const {duel,page,session,movement,enemy,hero,skinnedActors,legacyMotion,LAB_TARGET_REGION,heroHitVolumes,heroSocket,
    runtimeGuard,projectiles,director,sound,P3_ENEMY_MOVES,combatLog,manual,binding,arenaBare,fighters}=fight;
  function showEnemyIntent(text: string): void {
    duel.enemyIntent = text;
    page.enemyIntentLabel.textContent = "AI · " + duel.enemyIntent;
  }
  function beginEnemyAttack(moveId: string, now: number,
    /** Phase 6b: an opening taken with this attack (out of turn). */
    opening = false): void {
    // Still reeling (or otherwise busy): the attack waits its turn (an
    // opening does not wait: it is gone).
    // Phase C: the hero committed first, or the move is no longer legal
    // (Energy, cooldown, reach): the plan is dropped and its brain looks again.
    if (!opening && session.continuous && (duel.plannedEnemyDefense || !fighterAvailable("enemy") ||
        !session.legalAttacks("hero", movement.separation(enemy.root, hero.root)).includes(moveId))) {
      enemyDropsPlan(moveId, now, fighterAvailable("enemy") ? "no longer legal" : "an exchange is already live");
      return;
    }
    // It draws before it looses, as the player does, and draws again if a hit
    // broke its draw (owner, 24 Dec: its arrow left before it could have
    // nocked and drawn, whatever had just struck it).
    if (!opening && skinnedActors && !legacyMotion && moves.drawsFirst(session.catalog.attacks[moveId]!) && duel.bowReady.enemy.state(now) !== "drawn") {
      if (moves.freeToDraw("enemy", now) && !isReadying(duel.bowReady.enemy.state(now))) {
        moves.readyBow("enemy", now, "draws to shoot");
        showEnemyIntent("DRAWING");
      }
      const drawing = isReadying(duel.bowReady.enemy.state(now));
      duel.plans.enemy = {at: now + (drawing ? Math.min(100, Math.max(1, duel.bowReady.enemy.readyInMs(now))) : 100), run: t => beginEnemyAttack(moveId, t)};
      return;
    }
    if (!moves.fighterEvent(enemy, "attack", now)) {
      if (!opening) duel.plans.enemy = {at: now + 100, run: t => beginEnemyAttack(moveId, t)};
      return;
    }
    const move = session.catalog.attacks[moveId]!;
    const targetRegion=LAB_TARGET_REGION??duel.enemyBrain.selectTargetRegion(session.state,session.catalog,"hero",moveId);
    const enemyShot=move.delivery==="ranged_projectile"
      ? heroHitVolumes.snapshot(enemy.socketWorld(heroSocket),targetRegion??"torso",move.reachMeters)
      : null;
    runtimeGuard.record(now,"enemy-attack",moveId);
    duel.shotReleaseMs = null;
    if (!opening) moves.parkStrike();
    const enemyPerf = move.delivery==="melee_contact" && skinnedActors ?
      moves.performMelee(enemy, hero, move, presentationForAttack(move).motion, now, false, opening ? undefined : moves.chargeNow(enemy, hero, move, now)?.plan) : null;
    const shot = enemyShot ? moves.prepareShot(enemy, hero, move, now, enemyShot.toward) : null;
    if (shot) moves.looseBow("enemy", now);
    if (opening) session.openingAttack("enemy", movement.separation(enemy.root, hero.root), now, targetRegion,
      shot?.geometry, enemyPerf?.wantedMs ?? shot?.hitOffsets, shot?.beatMs,undefined,enemyPerf?.effort?.recovery,shot?.shownMs);
    else session.attack("enemy", "hero", moveId,
      movement.separation(enemy.root, hero.root), now, targetRegion,
      shot?.geometry, enemyPerf?.wantedMs ?? shot?.hitOffsets, shot?.beatMs,undefined,enemyPerf?.effort?.recovery,shot?.shownMs);
    duel.arrowTargetAtShot=enemyShot?hero.root.position.clone():null;
    duel.shotSnapshot=enemyShot;
    duel.impactWorldPoint = null;
    duel.pendingSpatialImpact = null;
    duel.enemyBrain.markCommitted();
    duel.plannedEnemyDefense = null;
    if (!duel.background) projectiles.clearActive();
    duel.incomingProjectileId = null;
    duel.interceptorProjectileId = null;
    duel.followthroughAim = null;
    duel.pendingInterceptRelease=null;
    const presentationPlan = moves.performedPlan(moves.withShotRelease(presentationForAttack(move), move), move, enemyPerf, now, "enemy");
    moves.logPending(now,presentationPlan.sequence.durationMs);
    if (presentationPlan.feel) director.anticipate(presentationPlan.feel.cameraFocus);
    moves.setPhase("windup", "defense", now);
    duel.choreography.start(presentationPlan.sequence, now);
    if (move.delivery === "melee_contact") {
      moves.closeIn(enemy, hero, move.reachMeters, presentationPlan, now, move, enemyPerf);
      sound.play(presentationPlan.feel?.windupSound ?? "melee_ready");
      enemy.play(presentationPlan.motion,moves.motionTiming(presentationPlan.sequence,enemyPerf?.effort));
      // (A feint is announced as the strike it pretends to be.)
      showEnemyIntent(move.pattern && move.pattern.kind!=="feint" ? move.pattern.kind.toUpperCase()+" · "+
        moveId.replaceAll("_"," ").toUpperCase() : "MELEE · SLASH");
      duel.lastMessage = move.pattern?.kind==="flurry"
        ? "TWO STRIKES INCOMING · React separately to each!"
        : move.pattern?.kind==="delayed"
        ? "DELAYED HEAVY · Wait for the actual impact!"
        : "Rakshasa melee attack incoming. React at the impact!";
    } else {
      enemy.play(presentationPlan.motion,moves.motionTiming(presentationPlan.sequence,enemyPerf?.effort));
      sound.play("draw");
      showEnemyIntent("RANGED · " + moveId.replaceAll("_", " ").toUpperCase());
      duel.lastMessage = "Rakshasa arrow incoming. Ranged timing is tighter!";
    }
    if (!session.strike("hero")) hero.play("idle");
    moves.updateHud();
  }
  /** A stage transition is a readable non-combat beat, never a free attack.
   * It only begins between actions and is constrained by the phase director. */
  function beginBossTransition(stage:BossPhase,now:number):void {
    runtimeGuard.record(now,"boss-stage","phase "+stage.roman+" / "+stage.name);
    duel.enemyBrain.setBattleStage(stage.fightingStyle,
      stage.aggressionBonus,stage.awarenessBonus);
    page.bossTransitionIndex.textContent="PHASE "+stage.roman;
    page.bossTransitionName.textContent=stage.name;
    page.bossTransitionSubtitle.textContent=stage.subtitle;
    enemy.play("idle");
    hero.play("idle");
    director.resetAccents();
    director.impact(stage.id===3?.23:.14,stage.id===3?1:.6);
    sound.play(stage.id===3?"boss_enrage":"boss_awaken");
    showEnemyIntent("TRANSFORMING · "+stage.name);
    duel.lastMessage=stage.subtitle+" · Prepare for a new fighting style.";
    moves.notice("RAKSHASA · PHASE "+stage.roman);
    moves.setPhase("boss_transition","enemy_attack",now);
  }
  /** B1: bounded tactical HFSM + utility choice with stage-aware attack choices. */
  function beginEnemyDecision(now: number): void {
    if (session.continuous ? !fighterAvailable("enemy") : session.state.phase !== "decision" || session.state.activeActorId !== "enemy") return;
    const nextStage=duel.bossPhases.advance(session.state);
    if(nextStage){beginBossTransition(nextStage,now);return;}
    const stage=duel.bossPhases.current;
    duel.enemyBrain.setBattleStage(stage.fightingStyle,
      stage.aggressionBonus,stage.awarenessBonus);
    const intent = duel.enemyBrain.decide({
      state: session.state, catalog: session.catalog,
      actorId: "enemy", targetId: "hero",
      distanceMeters: movement.separation(enemy.root, hero.root),
      tick: Math.floor(now), observation: moves.combatRead("enemy", now),
      // Lab: `?p3enemymoves=a,b` limits the opponent to these moves (the
      // Phase 3b intent runs exercise one intent at a time).
      attackAllowlist:session.state.actors.enemy!.equippedId==="fists"?undefined:P3_ENEMY_MOVES ?? stage.attackAllowlist,
    });
    const evaluation = duel.enemyBrain.trace?.scores[0];
    if (evaluation) combatLog.add(now, "perceive", "enemy",
      evaluation.detail + " -> " + (intent.kind === "attack" ? intent.moveId : intent.kind));
    if (intent.kind === "equip" && moves.handsOf("enemy")) {
      const to = intent.equipmentId.includes("bow") ? "bow" : "melee";
      if (moves.needsEscape("enemy", to === "bow")) moves.escape(enemy, hero, now);
      if (moves.switchWeapon("enemy", to, now)) showEnemyIntent("SWITCHING WEAPONS");
      duel.enemyThinkAt = now + 250;
      if (duel.presentation === "enemy_pause") resumeCombat(now);
      return;
    }
    if (intent.kind === "equip") {
      session.equip("enemy", intent.equipmentId);
      moves.looseBow("enemy", now);
      const newClass = intent.equipmentId === "rakshasa_bow" ? "bow" : "sword";
      enemy.equip(newClass);
      enemy.play("idle");
      if (moves.needsEscape("enemy", newClass === "bow")) duel.enemyPauseUntil = now + moves.escape(enemy, hero, now);
      showEnemyIntent("SWITCHING TO " + newClass.toUpperCase());
      duel.lastMessage = "The guardian changes to " + newClass.toUpperCase() +
        ". Equipment changed.";
      duel.enemyPauseUntil = Math.max(duel.enemyPauseUntil, now + 640);
      duel.enemyThinkAt = duel.enemyPauseUntil;
      if (!session.state.pending) moves.setPhase("enemy_pause", "defense", now);
      return;
    }
    if (intent.kind === "hold" || intent.kind === "end_turn") {
      // Phase C: nothing worth starting: it watches and looks again (its
      // nature sets how long).
      duel.enemyThinkAt = now + duel.enemyBrain.profile.minThinkTicks * (1.5 + moves.strayRandom());
      showEnemyIntent("WATCHING");
      combatLog.add(now, "move", "enemy", `holds (look again in ${Math.round(duel.enemyThinkAt - now)} ms)`);
      if (duel.presentation === "enemy_pause") resumeCombat(now);
      return;
    }
    const moveId = intent.moveId;
    if (moves.needsEscape("enemy", session.catalog.attacks[moveId]?.delivery === "ranged_projectile") &&
        !moves.shootsWhileEscaping("enemy", now)) {
      // The archer makes room before it shoots (Phase 6b: a skilled one
      // looses as it goes).
      showEnemyIntent("MAKING ROOM");
      duel.plans.enemy = {at: now + moves.escape(enemy, hero, now), run: t => beginEnemyAttack(moveId, t)};
      enemyActsAfterMove(now);
      return;
    }
    closeThenAttack(moveId, now);
  }
  function closeThenAttack(moveId: string, now: number,
    until = Math.min(now + CLOSE_WAIT_MAX_MS, (duel.presentation === "enemy_pause" ? duel.phaseAt : now) + ENEMY_PAUSE_DEADLINE_MS - ENEMY_TURN_MARGIN_MS)): void {
    // Phase C: the hero struck first while it closed: the run is let go.
    if (session.continuous && (duel.plannedEnemyDefense || !fighterAvailable("enemy"))) { enemyDropsPlan(moveId, now, "an exchange is already live"); return; }
    const run = moves.closingRun(enemy, hero, moveId, now);
    if (run < 0) {
      // Still busy at the give-up time: the attack is let go (it swung from
      // out of range before).
      if (now >= until) { enemyGivesUpAttack(moveId, now, "it was still busy when its turn ran out"); return; }
      duel.plans.enemy = {at: Math.min(now + 100, until), run: t => closeThenAttack(moveId, t, until)};
      return;
    }
    if (run > 0) {
      // Owner (16 Dec): it swings only once it arrives where the blow lands:
      // the target may have moved during the run (an archer keeping its
      // range), so it looks again on arrival and runs again if it must.
      if (now >= until) { enemyGivesUpAttack(moveId, now); return; }
      // The catch rule (stalk and commit): a target pulling away faster than
      // it can run is not chased; it lets the attack go and stalks.
      // (A sprint or a jump away is short: a hand-moved target is judged only
      // after a second's chase.)
      const lost = manual && until - now > CLOSE_WAIT_MAX_MS - 1000 ? null : outrunBy(enemy, hero, moveId, until - now);
      if (lost) { enemyGivesUpAttack(moveId, now, lost); return; }
      showEnemyIntent("CLOSING IN");
      // Looked at again on arrival, or at the give-up time at the latest (a
      // run re-planned 3 ms before it was due ran past the turn's deadline:
      // the owner's "Combat stalled in enemy_pause", 19 Dec).
      duel.plans.enemy = {at: Math.min(now + run, until), run: t => closeThenAttack(moveId, t, until)};
      enemyActsAfterMove(now);
      return;
    }
    beginEnemyAttack(moveId, now);
  }
  /** The catch rule (stalk and commit), judged on each arrival of a chase:
   * a target pulling away faster than the attacker gains on it within the
   * time left is let go (it stalks instead). Returns why, or null to go on.
   * The same for both fighters. */
  function outrunBy(attacker: AnimatedWarrior, target: AnimatedWarrior, moveId: string, leftMs: number): string | null {
    const move = session.catalog.attacks[moveId];
    const id = attacker === hero ? "hero" : "enemy";
    const away = manual && target === hero ? moves.recedingMps(attacker, target) : movement.activity(target.root) ? movement.paceOf(target.root) : 0;
    const chase = PURSUIT.runMps * moves.bladePace(id) * moves.mobility(id).speed;
    const gap = move ? Math.max(0, moves.closingGap(attacker, target, move).over) : 0;
    return away > 0 && catchMs(gap, chase, away) > leftMs ?
      `it runs ${chase.toFixed(1)} m/s, the target moves off at ${away.toFixed(1)}` : null;
  }
  /** The target kept out of reach through the whole chase: the opponent
   * gives the attack up and ends its turn (it does not swing at the air). */
  function enemyGivesUpAttack(moveId: string, now: number, why?: string): void {
    combatLog.add(now, "move", "enemy", `gives up ${moveId}: ${why ?? `the target kept out of its reach for ${CLOSE_WAIT_MAX_MS} ms`} (sep ${movement.separation(hero.root, enemy.root).toFixed(2)} m)`);
    enemyDropsPlan(moveId, now, null);
  }
  function fighterAvailable(id: "hero" | "enemy"): boolean {
    if(binding.active||duel.paired)return false;
    const st = session.state;
    return st.phase !== "complete" && !session.strike(id) && !session.activeDefense &&
      !st.pendingCounter && !st.pendingProjectile && (st.actors[id]?.readyAtTick ?? 0) <= labNow();
  }
  function advantageFrame(now: number): void {
    const state = moves.fsm(hero).states, open = reeling(state.state);
    const key = open ? state.since : duel.bodyEffects.hero.offBalanceUntil;
    if (!open && now >= key) { duel.advantage = null; return; }
    if (duel.advantage?.key === key) return;
    duel.advantage = {key, ...takesAdvantage({aggression: moves.aggressionOf("enemy"), conservation: duel.enemyBrain.profile.conservation}, moves.strayRandom)};
    if (duel.advantage.press) duel.enemyThinkAt = Math.min(duel.enemyThinkAt, now + duel.enemyBrain.profile.perceptionDelayTicks);
    combatLog.add(now, "perceive", "enemy", `the hero is ${open ? state.state : "off balance"}: ` +
      (duel.advantage.press ? duel.advantage.finish ? "goes in for the finishing blow" : "keeps at it" : "lets it recover"));
  }
  /** Reconsider a plan after its own fighter becomes busy or loses range. */
  function enemyDropsPlan(moveId: string, now: number, why: string | null): void {
    if (why) combatLog.add(now, "move", "enemy", `drops ${moveId}: ${why}`);
    duel.plans.enemy = null;
    duel.enemyThinkAt = now + duel.enemyBrain.profile.minThinkTicks;
    if (duel.presentation === "enemy_pause" && fighterAvailable("enemy")) resumeCombat(now);
  }
  /** The way to the hero is not straight (it stands on the terrace, or behind
   * it): a fighter that must come close walks round or up first. */
  const nextStop = () => nextOnWay(enemy.root.position, hero.root.position, duel.arena.way, arenaBare);
  function enemyGoesRound(now: number): boolean {
    if (!duel.arena.way.length || !movement.physicsBody || legacyMotion || moves.spacingClass("enemy") !== "melee") return false;
    const stop = nextStop();
    if (stop === hero.root.position) return false;
    const way = new THREE.Vector3(stop.x, 0, stop.z).sub(enemy.root.position).setY(0);
    if (fighters.enemy.state !== "moving" && !moves.fighterEvent(enemy, "move", now)) return true;
    if (moves.skinned(enemy)?.actionState !== "idle") enemy.play("idle");
    movement.drive(enemy.root, way.setLength(Math.min(PURSUIT.runMps * moves.bladePace("enemy") * moves.mobility("enemy").speed, movement.limitsOf(enemy.root).topMps)), now);
    return true;
  }
  /** Re-evaluate on the AI clock, including during the player's strike. */
  function enemyThinkFrame(now: number): void {
    if (duel.stagingCapture || !session.continuous || duel.runtimeFault || !["choice","attack"].includes(duel.presentation) || duel.plans.enemy) return;
    if (!fighterAvailable("enemy") || session.state.counterWindow || moves.recovering(enemy, now) ||
        duel.plannedEnemyDefense || now < duel.enemyDefenceLockUntil) return;
    if (!["ready", "moving"].includes(fighters.enemy.state) || moves.skinned(enemy)?.kneeling) return;
    // (One still tumbling is struck where it comes to rest, not where it was.)
    if (fighters.hero.state === "floored" && (!duel.advantage?.press || movement.activity(hero.root) === "carried")) return;
    if (moves.enemyRearms(now)) return;
    if (enemyGoesRound(now) || now < duel.enemyThinkAt) return;
    beginEnemyDecision(now);
  }
  /** The opponent moves (an escape, a closing run) before its attack: shown as
   * its pause, so a boss transition's card closes and the stall guard times
   * the move rather than the transition. */
  function enemyActsAfterMove(now: number): void {
    if (!session.state.pending && duel.presentation !== "enemy_pause") moves.setPhase("enemy_pause", "defense", now);
  }
  function showEnding(now: number): void {
    if (session.state.phase !== "complete") return;
    duel.controls?.clear();
    const won = session.state.victorId === "hero";
    // A step still under way (footwork, a move away) ends where it is.
    // (Not one going down: the ground stops that.)
    for (const actor of [hero, enemy]) if (moves.fsm(actor).state !== "down") movement.halt(actor.root, now);
    combatLog.add(now, "fighter", "hero", duel.stamina.summary("hero"));
    combatLog.add(now, "fighter", "enemy", duel.stamina.summary("enemy"));
    duel.lastMessage = won ? "Victory! The guardian has fallen." : "Defeat. Restart to try again.";
    if(duel.heldDraw)moves.strikeCancel("encounter ended");
    moves.setPhase(won ? "victory" : "defeat", won ? "victory" : "reaction", now);
    // A fighter already down on its killing blow (presentConfirmedHit) keeps
    // falling: its clip is not started again.
    const loser = won ? enemy : hero;
    const fallen = skinnedActors && moves.fsm(loser).state === "down";
    if (won) hero.play("victory");
    else if (!fallen) hero.play(skinnedActors ? "defeat" : "hit");
    if (skinnedActors && !(won && fallen)) enemy.play(won ? "defeat" : "victory");
    if (!fallen) moves.fighterEvent(loser, "defeat", now);
    moves.updateHud();
  }
  function resumeCombat(now: number): void {
    if (duel.paired) { duel.paired.waits = true; return; }
    if (duel.background && session.state.pending) return;
    if (session.state.phase === "complete") {
      showEnding(now);
    } else if (session.continuous) {
      // Phase C: the exchange is over and nobody's turn begins: both fighters
      // are free; the opponent looks again after its think time.
      moves.idleAfterFollowThrough(hero);
      moves.idleAfterFollowThrough(enemy);
      if (duel.announceOpponent && skinnedActors) duel.lastMessage = "Your opponent: " + moves.opponentTitle() + ".";
      else if (duel.presentation === "intro") duel.lastMessage = "Strike when you are ready.";
      duel.announceOpponent = false;
      duel.enemyThinkAt = Math.max(duel.enemyThinkAt, now + (duel.advantage?.press ? 0 : duel.enemyBrain.profile.minThinkTicks));
      moves.setPhase("choice", "decision", now);
    }
  }
  function activeIncomingId(): string | null {
    const attack = session.state.pending;
    if (!attack) return null;
    return "attack:" + attack.attackerId + ":" +
      attack.startedTick + ":" + attack.hits[attack.hitIndex]!.id;
  }
  return {showEnemyIntent,beginEnemyAttack,outrunBy,fighterAvailable,advantageFrame,enemyDropsPlan,nextStop,
    enemyThinkFrame,resumeCombat,activeIncomingId};
}
