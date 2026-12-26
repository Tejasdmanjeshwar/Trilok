import {isReadying, type BowReadinessState, bowPace, BOW_READINESS, HeldArrow} from "../combat/BowReadiness";
import type {AttackSpec, PendingAttack} from "@trilok/combat";
import {labNow} from "../core/LabClock";
import type {AimDevice} from "@trilok/input";
import {PURSUIT, releaseErrorTicks} from "@trilok/combat-ai";
import {SHOT_TIMING} from "../combat/ShotTiming";
import type {Fight} from "./Fight";
import type {Moves} from "./Moves";

/** What it needs of the rest of the fight. */
export type BowsNeeds=Pick<Moves,
  "conditionOf"|"considerPress"|"handsOf"|"heroCounterOpen"|"heroCounterRising"|"isPlayerDecision"|"notice"|
  "planEffort"|"queueableIntent"|"recovering"|"skinned"|"startPlayerAttack"|"strayRandom"|"updateHud"|
  "updateMovePicker"|"weaponsFrame">;
/** Drawing, holding and loosing the bow, by hand and by the opponent. */
export function createBows(fight:Fight,moves:BowsNeeds){
  const {duel,session,hero,enemy,fighters,combatLog,skinnedActors,legacyMotion,archerySkill,binding,strike,manual,
    commandDeck,runtimeGuard,sound}=fight;
  function bowEquipped(id: "hero" | "enemy"): boolean {
    return session.state.actors[id]?.equippedId?.includes("bow") ?? false;
  }
  /**
   * Each frame: the opponent sees the hero aiming (after its perception delay)
   * and readies its bow to answer; a draw let down shows as let down.
   */
  function bowFrame(now: number): void {
    // A short side step hands its clip back to the guard as the body stops
    // (its stride would otherwise run on in place).
    for (const n of ["hero", "enemy"] as const) {
      const at = duel.shortStepEnds[n];
      if (at === null || now < at) continue;
      duel.shortStepEnds[n] = null;
      const a = n === "hero" ? hero : enemy;
      const shownMotion = moves.skinned(a)?.shownNow.motion;
      if (fighters[n].state === "defending" && shownMotion === "dodge") {
        moves.skinned(a)?.commit(now);
        a.play("idle");
        combatLog.add(now, "anim", n, "its step is done: the stride hands back to the guard");
      }
    }
    if (duel.rollRise && now >= duel.rollRise.at) { readyBow(duel.rollRise.id, now, "rises into the draw out of its roll"); duel.rollRise = null; }
    if (duel.heroAimSince !== null && now >= duel.heroAimSince + duel.enemyBrain.profile.perceptionDelayTicks && freeToDraw("enemy", now))
      readyBow("enemy", now, "sees the hero aim");
    // Aiming its own shot, the hero holds its draw (the opponent's own shot
    // has no aim phase: it shoots from its decision).
    if (duel.heroAimSince !== null) duel.bowReady.hero.holdAim(now);
    for (const id of ["hero", "enemy"] as const) {
      const state = duel.bowReady[id].state(now);
      // A draw held too long is eased, in view: the bow lowers (its arrow
      // stays nocked), so a shot from it draws again first. Both fighters.
      if (bowShown[id] === "drawn" && state === "nocked")
        combatLog.add(now, "move", id, `bow: eases its draw after holding it ${(duel.bowReady[id].config.holdMs / 1000).toFixed(1)} s (arrow stays nocked; drawn again in ${Math.round(duel.bowReady[id].readyInMs(now))} ms)`);
      bowShown[id] = state;
      if (!isReadying(state) && moves.skinned(id === "hero" ? hero : enemy)?.aimingBow) moves.skinned(id === "hero" ? hero : enemy)?.setAiming(false);
    }
  }
  const bowShown: Record<"hero" | "enemy", BowReadinessState> = {hero: "empty", enemy: "empty"};
  /** On its feet and in command of its arms: not reeling, falling or dodging. */
  function freeToDraw(id: "hero" | "enemy", now: number): boolean {
    return ["ready", "moving"].includes(fighters[id].state) && !moves.recovering(id === "hero" ? hero : enemy, now);
  }
  /** How fast this archer nocks and draws now: the same rule for both. */
  function drawPace(id: "hero" | "enemy", now: number): number {
    if (!skinnedActors || legacyMotion) return 1;
    const arm = moves.conditionOf(id).arm;
    return bowPace(drawRate(id, now), archerySkill(id), duel.stamina.fatigue(id), Math.max(arm.left, arm.right));
  }
  /** A hit breaks the draw; one that staggers the archer shakes the arrow off the string. */
  function breakDraw(id: "hero" | "enemy", now: number, weight: string): void {
    const bow = duel.bowReady[id], was = bow.state(now), dropped = weight === "heavy";
    if (was === "empty" || !dropped && was === "nocked") return;
    if (dropped) bow.loose(); else bow.ease();
    bowShown[id] = bow.state(now);
    moves.skinned(id === "hero" ? hero : enemy)?.setAiming(false);
    combatLog.add(now, "reaction", id, dropped ? "bow: staggered, it loses the arrow off its string" : "bow: the hit breaks its draw (arrow still nocked)");
  }
  /** A shot whose own time holds a full nock and draw: never loosed sooner
   * than the archer has drawn (a quick draw is snapped off undrawn). */
  const drawsFirst = (move: AttackSpec): boolean =>
    move.delivery === "ranged_projectile" && move.impactOffsetTicks >= BOW_READINESS.nockMs + BOW_READINESS.drawMs;
  /** A fighter starts readying its bow (it shows the nock and draw). */
  function drawRate(id:"hero"|"enemy",now:number){
    return skinnedActors&&!legacyMotion?moves.planEffort(id,"draw",now).rate:1;
  }
  function readyBow(id: "hero" | "enemy", now: number, why: string): void {
    const was = duel.bowReady[id].state(now);
    if (!bowEquipped(id) || isReadying(was)) return;
    duel.bowReady[id].ready(now,drawPace(id,now));
    moves.skinned(id === "hero" ? hero : enemy)?.setAiming(true,duel.bowReady[id].readyInMs(now));
    combatLog.add(now, "move", id, `bow: ${was === "nocked" ? "draws its nocked arrow" : "nocks and draws"} (${why}), drawn in ${Math.round(duel.bowReady[id].readyInMs(now))} ms`);
  }
  /** The fighter's arrow is loosed (a shot or a countershot). */
  function looseBow(id: "hero" | "enemy", now: number): void {
    if (duel.bowReady[id].state(now) === "empty") return;
    duel.bowReady[id].loose();
    if (id === "enemy") moves.skinned(enemy)?.setAiming(false);
  }
  const drawsWhileHeld = (move: AttackSpec | undefined): boolean =>
    move?.delivery === "ranged_projectile" && move.targeting?.mode === "free_aim";
  function heroBeatOpen(): PendingAttack | null {
    const p = session.strike("hero");
    return p?.attackerId === "hero" && p.offense && p.offense.inputTick === null ? p : null;
  }
  function strikeAccepted(): boolean {
    if(binding.active||duel.paired)return false;
    return !duel.runtimeFault && (moves.isPlayerDecision() || moves.heroCounterOpen(labNow()) || moves.heroCounterRising(labNow()) || heroBeatOpen() !== null ||
      !!moves.queueableIntent() || strike.held);
  }
  function strikeOnceArmed(): void {
    if (!duel.strikeWaits || moves.handsOf("hero")?.busy) return;
    const {device, tapped} = duel.strikeWaits;
    duel.strikeWaits = null;
    // (A bow only tapped was never drawn.)
    if (tapped && bowEquipped("hero")) return;
    strikePress(device);
    if (tapped) strikeRelease(device);
  }
  function strikePress(device: AimDevice): void {
    const now = labNow();
    if (!strikeAccepted() || duel.heldDraw) return;
    if (moves.handsOf("hero")?.busy) { duel.strikeWaits = {device, tapped: false}; return; }
    // (What its hand has just closed on counts now: until the next frame it
    // was still empty-handed to the rules, and ran in instead of drawing.)
    moves.weaponsFrame(now);
    if (moves.heroCounterRising(now)) {
      // Kept for the opening a moment away (taken as the hero comes up).
      if (!duel.rollCounterQueued) combatLog.add(now, "input", "hero", `counter tapped as it rises (${device}): taken as its opening opens`);
      duel.rollCounterQueued = true;
      return;
    }
    if (!strike.press(now, device)) return;
    combatLog.add(now, "input", "hero", `holds to strike (${device})`);
    // Within an attack: the hold times its next hit.
    const open = heroBeatOpen();
    if (open && session.strike("hero")) { duel.armedBeat = {startedTick: open.startedTick, hitIndex: open.hitIndex}; duel.swingHeld = isSwing(open.moveId); return; }
    if (moves.isPlayerDecision()) moves.updateMovePicker();
    const move = session.catalog.attacks[manual&&bowEquipped("hero")?"arrow":commandDeck.selectedMoveId];
    if (moves.isPlayerDecision() && !moves.heroCounterOpen(now) && drawsWhileHeld(move)) {
      readyBow("hero", now, "draws to shoot");
      duel.heldDraw = new HeldArrow(move!.id, now, now + duel.bowReady.hero.readyInMs(now));
      duel.heroAimSince = now;
      moves.considerPress("enemy", "charges the draw", now, PURSUIT.chargeWithinMeters);
      moves.updateHud();
      return;
    }
    moves.startPlayerAttack(now);
    const p = heroBeatOpen();
    duel.armedBeat = p ? {startedTick: p.startedTick, hitIndex: p.hitIndex} : null;
    // A swing reports its beat at the let-go; a shot that does not draw while
    // held (a recovering shot, a quick draw) has no let-go to report.
    duel.swingHeld = isSwing(session.state.pending?.attackerId === "hero" ? session.state.pending.moveId : commandDeck.selectedMoveId);
  }
  const isSwing = (moveId: string | undefined): boolean =>
    !!moveId && session.catalog.attacks[moveId]?.delivery === "melee_contact";
  function strikeRelease(device: AimDevice): void {
    const now = labNow();
    if (duel.strikeWaits?.device === device) { duel.strikeWaits.tapped = true; return; }
    const held = strike.release(now, device);
    if (held === null) return;
    combatLog.add(now, "input", "hero", `lets go (${device}) after ${Math.round(held)} ms`);
    if (duel.heldDraw) {
      duel.heldDraw.release(now);
      if(!tryLooseDraw(now)) {
        combatLog.add(now,"input","hero","release waits for dodge recovery");
        moves.notice("SHOT QUEUED");
      }
      return;
    }
    // The hit the hold was for: the one armed at the press, or the first hit
    // of an attack that started while it was held (after a closing run or an
    // escape: the press began it).
    const p = heroBeatOpen();
    const armed = duel.armedBeat ?? (p && p.hitIndex === 0 && p.startedTick >= now - held ? {startedTick: p.startedTick, hitIndex: 0} : null);
    const swung = duel.swingHeld;
    duel.armedBeat = null;
    duel.swingHeld = false;
    const graded = p && armed && p.startedTick === armed.startedTick && p.hitIndex === armed.hitIndex && now < p.impactTick;
    // Held past the blow (or the swing ended first): it went without a beat.
    if (!graded) { if (swung) combatLog.add(now, "input", "hero", "lets the swing go after it landed (no beat)"); return; }
    const grade = session.captureOffense(now, "hero", true);
    runtimeGuard.record(now, "offense-beat", grade);
    combatLog.add(now, "input", "hero", `lets the swing go: ${grade} (beat ${Math.round(now - (p.startedTick + p.offense!.policy.targetOffsetTicks))} ms)`);
    if (grade === "perfect") sound.play("ui");
  }
  /** The release keeps its original timing through a dodge. A hit or cancel
   * clears it before recovery. Legality and Energy are checked at actual fire. */
  function tryLooseDraw(now:number):boolean {
    const draw=duel.heldDraw;
    if(!draw || draw.releasedAt===null)return false;
    const inputTick=draw.releasedAt;
    if(!moves.isPlayerDecision(true) || (skinnedActors && fighters.hero.state==="defending") ||
        now<duel.defenceLockUntil)return false;
    duel.heldDraw = null;
    duel.heroAimSince = null;
    const share = draw.share;
    combatLog.add(now, "input", "hero", `lets the draw go ${Math.round(inputTick - draw.since)} ms after drawing `+
      `(${share >= 1 ? `full draw +${Math.round(inputTick - draw.fullAt)} ms` : `${Math.round(share * 100)}% drawn`})`);
    moves.startPlayerAttack(now, false, undefined, {moveId: draw.moveId, beatTick: draw.fullAt + SHOT_TIMING.settleMs, inputTick, drawnShare: share});
    const shot = session.strike("hero");
    duel.heldDrawShownAt = shot?.attackerId === "hero" ? {since: draw.since, startedTick: shot.startedTick} : null;
    const grade = session.state.pending?.attackerId === "hero" ? session.state.pending.offense?.grade : null;
    if (grade) {
      runtimeGuard.record(now, "offense-beat", grade);
      combatLog.add(now, "input", "hero", `the shot's beat: ${grade} (${Math.round(inputTick - draw.fullAt - SHOT_TIMING.settleMs)} ms from the settled draw)`);
      if (grade === "perfect") sound.play("ui");
    }
    if(!shot && !duel.plans.hero){
      duel.bowReady.hero.ease();
      moves.updateHud();
    }
    return true;
  }
  function strikeCancel(reason?:string): void {
    duel.strikeWaits = null;
    if (!strike.cancel() && !duel.heldDraw) return;
    duel.armedBeat = null;
    duel.swingHeld = false;
    if (duel.heldDraw) {
      const now = labNow();
      duel.heldDraw = null;
      duel.heroAimSince = null;
      duel.bowReady.hero.ease();
      bowShown.hero = duel.bowReady.hero.state(now);
      moves.skinned(hero)?.setAiming(false);
      combatLog.add(now,"input","hero",reason ? "draw ended: "+reason : "lowers the draw (let go without shooting)");
      if(reason==="hit")moves.notice("DRAW BROKEN",true);
      if(!reason)moves.updateHud();
    }
  }
  function enemyBeatFrame(now: number): void {
    const p = session.strike("enemy");
    if (p?.attackerId !== "enemy" || !p.offense || p.offense.inputTick !== null) { duel.enemyBeat = null; return; }
    const key = p.startedTick + ":" + p.hitIndex;
    if (duel.enemyBeat?.key !== key) duel.enemyBeat = {key, at: p.startedTick + p.offense.policy.targetOffsetTicks +
      releaseErrorTicks(duel.enemyBrain.profile.timingErrorTicks, p.offense.policy.perfectWindowTicks, moves.strayRandom)};
    if (now < duel.enemyBeat.at || now >= p.impactTick) return;
    try {
      const grade = session.captureOffense(now, "enemy", true);
      combatLog.add(now, "input", "enemy", `lets the blow go: ${grade} (beat ${Math.round(now - (p.startedTick + p.offense.policy.targetOffsetTicks))} ms)`);
    } catch { /* the attack moved on */ }
  }
  return {bowEquipped,bowFrame,freeToDraw,drawPace,breakDraw,drawsFirst,drawRate,readyBow,looseBow,heroBeatOpen,
    strikeAccepted,strikeOnceArmed,strikePress,strikeRelease,tryLooseDraw,strikeCancel,enemyBeatFrame};
}
