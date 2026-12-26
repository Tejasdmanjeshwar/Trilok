import {labNow} from "../core/LabClock";
import {resolveMeleeIntent, INTENT_TUNING, gradeReactionV2} from "@trilok/combat";
import {presentationForAttack} from "../combat/attack-presentation";
import {isReadying} from "../combat/BowReadiness";
import {defenseOpeningTick} from "../combat/BufferedDefense";
import {defenceTimeline} from "../combat/ActionTimeline";
import type {Fight, MeleePerformance} from "./Fight";
import type {Moves} from "./Moves";
import {
  MOVE_NAMES, CLOSE_WAIT_MAX_MS, LATE_DODGE_SHOWN_MS, EVADE_BUFFER_MS, DODGE_WHIFF_MS, PARRY_WHIFF_MS,
  DEFENCE_RECOVERY_MS, DODGE_BACK_MS, OUTSKIRTS, DODGE_EDGE_METERS, DEFENCE_ACTIVE_MS
} from "./tuning";

/** What it needs of the rest of the fight. */
export type PlayerTurnNeeds=Pick<Moves,
  "activeIncomingId"|"beginDodgeCheck"|"bowEquipped"|"chargeNow"|"closeIn"|"closingGap"|"closingRun"|"dodgeMove"|
  "dodgingInStride"|"escape"|"fighterAvailable"|"fighterEvent"|"finishEnemyImpact"|"headInto"|"heroCounterOpen"|
  "holdsExchange"|"isPlayerDecision"|"logPending"|"logRoll"|"looseBow"|"mobility"|"motionTiming"|"needsEscape"|
  "notice"|"outrunBy"|"parkStrike"|"performMelee"|"performedPlan"|"prepareShot"|"queueableIntent"|"rayToCircle"|
  "readyBow"|"recovering"|"releaseScheduledInterception"|"restoreStrike"|"rollIntended"|"runDodge"|"setPhase"|
  "shootsWhileEscaping"|"skinned"|"strikeCancel"|"strikeSeparation"|"takeCounterWindow"|"updateHud"|
  "updateMovePicker"|"withShotRelease">;
/** The player's attack from the first press to the swing or the shot, and the defence it asks for. */
export function createPlayerTurn(fight:Fight,moves:PlayerTurnNeeds){
  const {duel,movement,hero,enemy,combatLog,runtimeGuard,session,commandDeck,manual,aimCursor,enemyHitVolumes,camera,
    heroSocket,skinnedActors,director,projectiles,sound,fighters,defenseBuffer,defenceShownAt,desired}=fight;
  function startPlayerAttack(now = labNow(), escaped = false,
    /** Phase 6b: an opening taken with this attack (out of turn). */
    openingMove?: string,
    /** C6.6 strike gesture: a shot drawn while held and let go now. */
    letGo?: {readonly moveId: string; readonly beatTick: number; readonly inputTick: number; readonly drawnShare: number}, directMove?:string): void {
    // C6.6 Phase 5: in an opening, the strike is the counter.
    // (A manual one out of reach was offered by directAttack: it swings anyway.)
    if (!letGo && !openingMove && !directMove && moves.heroCounterOpen(now)) { moves.takeCounterWindow("hero", now); return; }
    // Phase 3b: an intent chosen while the hero still recovers from its last
    // action waits for it (queued) when that is soon enough for the intent,
    // rather than being refused.
    const queueable = escaped || letGo || directMove ? null : moves.queueableIntent(now);
    if (queueable) {
      const r = resolveMeleeIntent(queueable.intent, {separationMeters: movement.separation(hero.root, enemy.root),
        bearingDegrees: 0, recoveringMs: queueable.leftMs, committed: false, candidates: []});
      combatLog.add(now, "input", "hero", `intent ${queueable.intent.kind} during recovery: ${r.stages.join("; ")}`);
      if (r.status === "queued") {
        duel.intentStats.queued++;
        // Re-evaluate at the transition. A new hit may have closed it.
        const until = now + r.afterMs + INTENT_TUNING.bufferMs;
        const run = (t: number): void => {
          if (t > until) { moves.notice("FOLLOW-UP EXPIRED", true); return; }
          if (!moves.isPlayerDecision()) { duel.plans.hero = {at: t + 16, run}; return; }
          startPlayerAttack(t);
        };
        duel.plans.hero = {at: now + r.afterMs + 1, run};
        duel.lastMessage = (MOVE_NAMES[queueable.moveId] ?? queueable.moveId) + " queued.";
        moves.updateHud();
        return;
      }
    }
    if (!escaped && !moves.isPlayerDecision(!!letGo)) {
      // Every refused input says why (the review reads it).
      runtimeGuard.record(now, "input-refused", "attack: " + [
        duel.runtimeFault ? "fault" : "", duel.presentation !== "choice" ? "phase " + duel.presentation : "",
        duel.plans.hero ? "scheduled" : "", moves.recovering(hero) ? "recovering" : "",
        session.state.phase !== "decision" ? "core " + session.state.phase : "",
        !session.continuous && session.state.activeActorId !== "hero" ? "not hero's turn" : ""].filter(Boolean).join(", "));
      return;
    }
    // The deck's choice as of now: on a slow frame the click can come before
    // the HUD refreshed after the last action (CI: Rapid Slash, first action
    // only, still selected after a bow shot; the attack then threw).
    if (!escaped) moves.updateMovePicker();
    const moveId = openingMove ?? letGo?.moveId ?? directMove ?? commandDeck.selectedMoveId;
    if (!openingMove && !session.legalAttacks("enemy", moves.strikeSeparation()).includes(moveId)) {
      runtimeGuard.record(now, "input-refused", "attack: " + moveId + " not legal now");
      moves.notice("MOVE UNAVAILABLE · CHOOSE ANOTHER", true);
      return;
    }
    if (!escaped && moves.needsEscape("hero", session.catalog.attacks[moveId]?.delivery === "ranged_projectile") &&
        !moves.shootsWhileEscaping("hero", now)) {
      // Too close to shoot: make room first, then loose (the aim is taken
      // after the escape). Phase 6b: a skilled archer looses as it goes.
      const at = now + moves.escape(hero, enemy, now);
      duel.plans.hero = {at, run: t => startPlayerAttack(t, true, undefined, letGo)};
      duel.lastMessage = "Making room to shoot.";
      moves.updateHud();
      return;
    }
    if (!escaped) {
      const run = manual?0:moves.closingRun(hero, enemy, moveId, now);
      if (run < 0) {
        // Still busy (a dodge): the run, and the attack, wait for it.
        duel.plans.hero = {at: now + 100, run: t => startPlayerAttack(t,false,undefined,letGo)};
        return;
      }
      if (run > 0) {
        // Owner (16 Dec): looks again on arrival (the target may have moved);
        // a target that keeps away for CLOSE_WAIT_MAX_MS is let go.
        if (duel.heroChaseSince === null) duel.heroChaseSince = now;
        const lost = moves.outrunBy(hero, enemy, moveId, CLOSE_WAIT_MAX_MS - (now - duel.heroChaseSince));
        if (now - duel.heroChaseSince >= CLOSE_WAIT_MAX_MS || lost) {
          duel.heroChaseSince = null;
          combatLog.add(now, "move", "hero", `gives up ${moveId}: ${lost ?? "the target kept out of its reach"} (sep ${movement.separation(hero.root, enemy.root).toFixed(2)} m)`);
          moves.notice("OUT OF REACH", true);
          moves.updateHud();
          return;
        }
        duel.plans.hero = {at: now + run, run: t => startPlayerAttack(t)};
        duel.lastMessage = "Closing in.";
        moves.updateHud();
        return;
      }
    }
    if (!openingMove && !moves.fighterAvailable("hero")) {
      runtimeGuard.record(now, "input-refused", "attack: an exchange is already live");
      duel.heroChaseSince = null;
      return;
    }
    if (!moves.fighterEvent(hero, "attack", now)) return;
    if (!openingMove) moves.parkStrike();
    duel.heroChaseSince = null;
    combatLog.add(now, "input", "hero", (openingMove ? "counter" : commandDeck.goal) + " -> " + moveId);
    runtimeGuard.record(now,"player-input","attack "+moveId);
    const move = session.catalog.attacks[moveId];
    if (!move) return;
    duel.freeSwingTick = null;
    const charge = openingMove ? null : moves.chargeNow(hero, enemy, move, now);
    const freeSwing = manual && !openingMove && move.delivery === "melee_contact" && (charge ? !charge.reaches : moves.closingGap(hero, enemy, move).over > 0);
    let heroPerf: MeleePerformance | null = null;
    try {
      // A manual aim ray is selected in screen space, never snapped to a
      // preselected region. The core still resolves actual contact at impact.
      const manualAim = move.targeting?.mode === "free_aim";
      const aimPoint = aimCursor.value;
      const candidate = manualAim
        ? enemyHitVolumes.snapshotCameraAim(camera, aimPoint.x, aimPoint.y,
            hero.socketWorld(heroSocket), move.reachMeters)
        : move.delivery === "ranged_projectile"
          ? enemyHitVolumes.snapshot(hero.socketWorld(heroSocket),
              "torso", move.reachMeters)
          : null;
      duel.shotReleaseMs = null;
      heroPerf = move.delivery==="melee_contact" && skinnedActors ?
        moves.performMelee(hero, enemy, move, presentationForAttack(move).motion, now, freeSwing, charge?.plan) : null;
      const shot = move.delivery === "ranged_projectile" ? moves.prepareShot(hero, enemy, move, now, candidate?.toward, letGo?.drawnShare) : null;
      if (shot) moves.looseBow("hero", now);
      if (openingMove) session.openingAttack("hero", movement.separation(hero.root, enemy.root), now,
        manualAim ? candidate?.regionId ?? null : null, shot?.geometry, heroPerf?.wantedMs ?? shot?.hitOffsets, shot?.beatMs,undefined,heroPerf?.effort?.recovery,shot?.shownMs);
      else session.attack("hero", "enemy", moveId,
        moves.strikeSeparation(), now,
        manualAim ? candidate?.regionId ?? null : null,
        shot?.geometry, heroPerf?.wantedMs ?? shot?.hitOffsets,
        letGo ? letGo.beatTick - Math.floor(now) : shot?.beatMs, letGo?.inputTick,heroPerf?.effort?.recovery,shot?.shownMs);
      if (freeSwing) {
        duel.freeSwingTick = session.strike("hero")?.startedTick ?? null;
        combatLog.add(now, "attack", "hero", `swings with the target out of reach (${movement.separation(hero.root, enemy.root).toFixed(2)} m): no run, no homing`);
      }
      if(shot&&letGo&&letGo.drawnShare>=1)duel.chargedShotTick=session.strike("hero")?.startedTick;
      duel.arrowTargetAtShot = move.delivery === "ranged_projectile" ? enemy.root.position.clone() : null;
      duel.shotSnapshot = candidate;
      duel.impactWorldPoint = null;
      duel.pendingSpatialImpact = null;
    } catch (error) {
      if (duel.background) { moves.restoreStrike(duel.background); duel.background = null; }
      runtimeGuard.record(now, "attack-error", error instanceof Error ? error.message : String(error));
      moves.notice(error instanceof Error ? error.message : "Attack unavailable", true);
      moves.updateHud();
      return;
    }
    // Phase 5: the opponent decides once it has seen the strike (applyEnemyDefense).
    duel.plannedEnemyDefense = null;
    duel.enemyIntent = "WATCHING ATTACK";
    const presentationPlan = moves.performedPlan(moves.withShotRelease(presentationForAttack(move), move), move, heroPerf, now, "hero");
    moves.logPending(now,presentationPlan.sequence.durationMs);
    if (presentationPlan.feel) director.anticipate(presentationPlan.feel.cameraFocus);
    moves.setPhase("attack", "attack", now);
    duel.choreography.start(presentationPlan.sequence, now);
    if (move.delivery === "melee_contact") {
      moves.closeIn(hero, enemy, move.reachMeters, presentationPlan, now, move, heroPerf);
    }
    hero.play(presentationPlan.motion,moves.motionTiming(presentationPlan.sequence,heroPerf?.effort));
    if (!session.strike("enemy")) enemy.play("idle");
    if (!duel.background) projectiles.clearActive();
    duel.incomingProjectileId = null;
    duel.interceptorProjectileId = null;
    duel.followthroughAim = null;
    duel.pendingInterceptRelease=null;
    sound.play(presentationPlan.feel?.windupSound ?? "draw");
    duel.lastMessage = (MOVE_NAMES[moveId] ?? moveId) + (openingMove ? " into the opening." : " committed. " +
      session.cost("hero", moveId) + " Energy spent.");
    moves.updateHud();
  }
  /**
   * Both arrows must already exist before collision. The interceptor launches
   * once, from its actual bow socket, aimed at the incoming flight's projected
   * clash location. No animation or arrow is created after a perfect clash.
   */
  function launchInterception(defenderId:"hero"|"enemy",inputTick:number):void {
    const pending=session.state.pending;
    const plan=session.activeInterceptionPlan;
    const incomingId=moves.activeIncomingId();
    if(!pending||!plan||!incomingId)return;
    duel.interceptorProjectileId="intercept:"+defenderId+":"+
      pending.startedTick+":"+pending.hits[pending.hitIndex]!.id;
    // The original arrow is already moving along the exact ballistic model.
    // The defender's one authored release will follow this solved intercept arc.
    duel.pendingInterceptRelease={id:duel.interceptorProjectileId,plan};
    moves.releaseScheduledInterception(inputTick);
  }
  function attemptDefense(kind: "dodge" | "parry",
    atTick?:number, fromBuffer=false): void {
    // Phase 5: in the opponent's turn, before any shot of its shows, the
    // parry key readies the bow (anticipation).
    if (kind === "parry" && !fromBuffer && duel.presentation !== "windup" && moves.bowEquipped("hero") &&
        !moves.holdsExchange("hero") && !isReadying(duel.bowReady.hero.state(labNow()))) {
      moves.readyBow("hero", labNow(), "anticipating");
      moves.notice("NOCKING · READY FOR THEIR SHOT");
      moves.updateHud();
      return;
    }
    if (duel.runtimeFault || duel.presentation !== "windup" ||
        session.state.pending?.defenderId !== "hero") {
      if (!duel.runtimeFault) moves.notice("NO INCOMING STRIKE", true);
      return;
    }
    const now = labNow();
    // R4: a whiffed defence is committed to its recovery; presses in it are
    // ignored (mashing never finds the window).
    if (skinnedActors && (now < duel.defenceLockUntil || fighters.hero.state === "floored")) { moves.notice("STILL RECOVERING", true); return; }
    const inputTime=atTick ?? now;
    const available = session.legalReactions();
    if (kind === "parry" && !available.some(o => o.technique !== "dodge")) kind = "dodge";
    const option = kind === "dodge"
      ? available.find(o => o.technique === "dodge")
      : available.find(o => o.technique !== "dodge");
    if (!option) {
      moves.notice("DEFENSE UNAVAILABLE · CHECK EQUIPMENT/ENERGY", true);
      return;
    }
    const ready = session.state.actors.hero?.readyAtTick ?? 0;
    if (inputTime < ready) {
      const queued = !fromBuffer && defenseBuffer.offer(kind, session.state.pending!, option, inputTime, ready);
      moves.notice(queued ? "DEFENSE QUEUED" : "STILL RECOVERING", !queued);
      return;
    }
    // Phase 5: a countershot needs an arrow nocked and drawn. A press while
    // the opponent's arrow is still to come readies the bow (anticipation),
    // with no whiff; in the window it looses as soon as the bow is drawn.
    if (option.technique === "projectile_intercept" && moves.bowEquipped("hero") && !fromBuffer &&
        Math.floor(inputTime) < defenseOpeningTick(session.state.pending!, option) &&
        !isReadying(duel.bowReady.hero.state(now))) {
      moves.readyBow("hero", now, "anticipating the shot");
      moves.notice("NOCKING · LOOSE IN THE WINDOW");
      moves.updateHud();
      return;
    }
    const readyIn = option.technique === "projectile_intercept" ? duel.bowReady.hero.readyInMs(Math.floor(inputTime)) : 0;
    const capture = session.captureDefense(option.technique, inputTime, "hero", readyIn);
    if(capture.accepted && duel.heldDraw && kind!=="dodge")moves.strikeCancel(option.technique);
    if (capture.accepted && option.technique === "projectile_intercept") {
      if (readyIn > 0) combatLog.add(now, "defence", "hero", `countershot waits ${Math.round(readyIn)} ms for the draw`);
      moves.looseBow("hero", now);
    }
    if (!capture.accepted && capture.reason === "not_ready") {
      // Caught without an arrow ready: it starts nocking now (too late for
      // this one, maybe in time for the next).
      moves.readyBow("hero", now, "caught empty");
      combatLog.add(now, "defence", "hero", `${kind} refused: not_ready (bow drawn in ${Math.round(readyIn)} ms)`);
      moves.notice("BOW NOT READY", true);
      moves.updateHud();
      return;
    }
    if (!capture.accepted) {
      if (capture.reason === "too_early" && !fromBuffer &&
          defenseBuffer.offer(kind,session.state.pending!,option,inputTime)) {
        runtimeGuard.record(now,"input-buffer",kind+" queued for "+option.targetTick);
        moves.notice("DEFENSE QUEUED · READY AT THE WINDOW");
        return;
      }
      // Owner (16 Dec): a dodge pressed with the blow this close played a
      // duck the hit cut 43-123 ms in (6 times in one fight: "animations end
      // mid frame"). The hit answers alone.
      const blowIn = (session.state.pending?.hits[session.state.pending.hitIndex]?.impactTick ?? Infinity) - now;
      const cutShort = kind === "dodge" && capture.reason === "too_late" && blowIn < LATE_DODGE_SHOWN_MS;
      if (cutShort) combatLog.add(now, "defence", "hero", `dodge pressed ${Math.max(0, Math.round(blowIn))} ms before the blow: too late to show (the hit answers)`);
      // Not dropped: if the blow misses, the dodge follows at once.
      if(cutShort&&duel.controls)duel.evadeWish={jump:false,until:now+EVADE_BUFFER_MS,late:true};
      if (skinnedActors && !cutShort && (capture.reason === "too_early" || capture.reason === "too_late") && !fromBuffer) {
        // R4: the early press plays (a parry raised, a short duck) and must
        // recover before another; the strike still lands on its own time.
        // Phase 2: a late press answers too (the body always answers; the
        // rules still decide the blow lands).
        duel.defenceLockUntil = now + (kind === "dodge" ? DODGE_WHIFF_MS : PARRY_WHIFF_MS) * moves.mobility("hero").recoveryTime;
        // The fighter is defending while its body shows it (a refused dodge
        // that kept the state "ready" broke the state/animation agreement
        // for ~0.8 s in the owner's log, 11 Dec); the rules still refused it.
        moves.fighterEvent(hero, "defend", now, defenceTimeline(kind, kind === "dodge" ? DODGE_WHIFF_MS : PARRY_WHIFF_MS,
          DEFENCE_RECOVERY_MS, []));
        if (kind === "dodge") moves.skinned(hero)?.pickDodge("short");
        hero.play(kind);
        defenceShownAt.set("hero", now);
        sound.play(kind);
      }
      combatLog.add(now, "defence", "hero", `${kind} refused: ${capture.reason}`);
      if (capture.reason !== "already_selected") {
        moves.notice(capture.reason === "too_early" ? "TOO EARLY" :
          capture.reason === "too_late" ? "TOO LATE" : "DEFENSE UNAVAILABLE", true);
      }
      return;
    }
    defenseBuffer.clear();
    combatLog.add(now, "defence", "hero", `${kind} accepted, ${Math.round(Math.floor(inputTime) - capture.option.targetTick)} ms from strike, ` +
      `grade ${gradeReactionV2(Math.floor(inputTime) - capture.option.targetTick, capture.option.timing)}` + (fromBuffer ? " (buffered)" : ""));
    if (skinnedActors) {
      const pending = session.state.pending;
      duel.feelDefences.push({kind, inputAt: now, strikeAt: pending?.impactTick});
      if (duel.feelDefences.length > 20) duel.feelDefences.shift();
    }
    runtimeGuard.record(inputTime,fromBuffer?"buffered-defense":"defense",
      kind+" / "+capture.option.moveId);
    let ranFor = 0;
    if (kind === "dodge") {
      moves.beginDodgeCheck(hero);
      const grade = gradeReactionV2(Math.floor(inputTime) - capture.option.targetTick, capture.option.timing);
      const run=duel.controls?moves.runDodge():null;
      if(run){
        ranFor=run.ms;
        moves.skinned(hero)?.suppressDodgeTravel();
        movement.dodgeAway(hero.root,run.dir,now,run.ms,run.meters,run.profile);
        moves.headInto(run.dir,now,run.ms);
        duel.defenceLockUntil=now+run.ms;
        moves.logRoll(run,now);
      }else if(duel.controls&&desired.lengthSq()>.01){
        const dir=desired.clone().normalize();
        const away=hero.root.position.clone().sub(enemy.root.position).normalize();
        const side=dir.x*away.z-dir.z*away.x;
        moves.skinned(hero)?.pickDodge(Math.abs(side)<.48?"back":side>0?"right":"left");
        moves.skinned(hero)?.suppressDodgeTravel();
        movement.dodgeAway(hero.root,dir,now,DODGE_BACK_MS,Math.min(1.65,Math.max(0,moves.rayToCircle(hero.root.position,dir,OUTSKIRTS.radius-DODGE_EDGE_METERS))));
      }else moves.dodgeMove(hero, enemy, now, grade === "partial", moves.rollIntended("hero", grade));
    }
    // 7a: a parry pressed early is a block: the guard takes the blow.
    const blocking = option.technique === "weapon_deflect" &&
      gradeReactionV2(Math.floor(inputTime) - capture.option.targetTick, capture.option.timing) === "partial";
    if (blocking) moves.skinned(hero)?.pickParry(true);
    moves.fighterEvent(hero, "defend", now, defenceTimeline(kind, kind === "dodge" ? ranFor || DODGE_BACK_MS : DEFENCE_ACTIVE_MS,
      DEFENCE_RECOVERY_MS, kind === "dodge" ? ["evade"] : ["guard"]));
    if (!moves.dodgingInStride("hero", now)) hero.play(option.technique === "projectile_intercept" ? "intercept" : kind);
    defenceShownAt.set("hero", now);
    if (option.technique === "projectile_intercept") {
      launchInterception("hero", inputTime + readyIn);
    } else {
      sound.play(kind);
    }
    moves.notice((kind === "dodge" ? "DODGE" : blocking ? "BLOCK" : "PARRY") +
      " TIMED · " + option.resourceCost + " ENERGY");
    moves.updateHud();
    moves.finishEnemyImpact(now);
  }
  return {startPlayerAttack,launchInterception,attemptDefense};
}
