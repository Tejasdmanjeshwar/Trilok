import {type TrackingState, trackYaw, exposedReach} from "@trilok/combat";
import * as THREE from "three";
import {turnStep} from "../movement/FighterBody";
import {CombatHitVolumes} from "../combat/CombatHitVolumes";
import type {AnimatedWarrior} from "../actors/AnimatedWarrior";
import {type StanceId, stanceOptions, type StanceEffect, STANCES, chooseStance} from "../combat/TurnStance";
import {SPACING, nextLookMs, archerMove, pauseAfterMoveMs, bladeMove} from "../combat/SpacingBrain";
import {escapePlan} from "../movement/CombatSpacing";
import {PURSUIT} from "@trilok/combat-ai";
import {walkable} from "../movement/Route";
import {defenceSlowMotionAllowed} from "../combat/ImpactFeel";
import {labSlowMotion} from "../core/LabClock";
import type {Fight} from "./Fight";
import type {Moves} from "./Moves";
import {ESCAPE_ROLL, OUTSKIRTS, DODGE_EDGE_METERS, ESCAPE_MAX_SPEED} from "./tuning";

/** C6.6 height fit (owner, 12 Dec: blows between a short and a tall
 * fighter missed): a strike tilts toward the target's torso by the height
 * between the two torsos over the distance; under minGapMeters, none. */
const STRIKE_HEIGHT_CONFIG = {minGapMeters: .12, maxDeg: 18, downDeg: 42};
/** Only a confirmed escape starts slow motion. */
const PERFECT_DODGE_SLOWMO = {scale: .3, startAfterMs: 33, afterImpactMs: 160, easeMs: 120};

/** What it needs of the rest of the fight. */
export type SpacingNeeds=Pick<Moves,
  "aggressionOf"|"backAwayTo"|"bladePace"|"blowKey"|"bowRead"|"chosenDefense"|"considerPress"|"execOf"|
  "fighterEvent"|"fsm"|"holdsExchange"|"mobility"|"pendingMelee"|"rayToCircle"|"reactionOf"|"recovering"|
  "rollPending"|"skinned"|"spacingClass"|"strayRandom"|"strikeCommitTick"|"swingsFree">;
/** Where each fighter wants to stand and which way it faces between the blows. */
export function createSpacing(fight:Fight,moves:SpacingNeeds){
  const {duel,hero,enemy,fighters,movement,session,skinnedActors,legacyMotion,hybrid,desired,heroHitVolumes,
    enemyHitVolumes,combatLog,manual,strike,arenaBare,slowmoOff,invariants}=fight;
  const tracking: Record<"hero" | "enemy", TrackingState> = {hero: {trackedRadians: 0}, enemy: {trackedRadians: 0}};
  /** Each frame: a fighter faces its opponent, except a melee attacker in its
   * blow, which turns at a body's rate and, once committed, only within its
   * attack's tracking allowance: attacks never home. */
  function steerFacing(name: "hero" | "enemy", now: number, dtMs: number): void {
    const actor = name === "hero" ? hero : enemy;
    const other = name === "hero" ? enemy : hero;
    // On the ground, and getting up, it lies the way it fell.
    if (fighters[name].state === "floored") {
      duel.turnVelocity[name] = 0;
      if (duel.rollFacing?.id === name) duel.rollFacing = null;
      return;
    }
    // 6c: an escape roll faces its way out, then turns back to the threat,
    // both at a body's capped rate (never a snap).
    if (duel.rollFacing?.id === name && now >= (duel.rollFacing.from ?? 0)) {
      const to = other.root.position.clone().sub(actor.root.position);
      const goal = now < duel.rollFacing.ends ? duel.rollFacing.yaw : Math.atan2(to.x, to.z);
      const yaw = actor.root.rotation.y;
      const diff = Math.atan2(Math.sin(goal - yaw), Math.cos(goal - yaw));
      // Out of the roll it turns back at its body's rate (stage 1), built up
      // and braked like any turn (turnStep).
      const limits = movement.limitsOf(actor.root);
      const rate = now < duel.rollFacing.ends ? THREE.MathUtils.degToRad(ESCAPE_ROLL.turnDegPerSecond) :
        Math.min(THREE.MathUtils.degToRad(ESCAPE_ROLL.turnDegPerSecond), limits.turnRadPerSecond);
      const turned = turnStep(yaw, goal, duel.turnVelocity[name], dtMs / 1000, rate, limits.turnAccelRadPerSecond2);
      duel.turnVelocity[name] = turned.velocity;
      const step = Math.abs(turned.yaw - yaw);
      actor.face(actor.root.position.clone().add(new THREE.Vector3(Math.sin(turned.yaw), 0, Math.cos(turned.yaw))));
      // The head keeps the threat (eased in by the roll's allowance, then
      // turning ahead of the body as it comes up).
      moves.skinned(actor)?.lookAt(other.root.position);
      if (now >= duel.rollFacing.ends && Math.abs(diff) <= step) duel.rollFacing = null;
      return;
    }
    const pending = session.state.pending;
    const striking = skinnedActors && !legacyMotion && moves.pendingMelee() && pending!.attackerId === name &&
      (duel.presentation === "windup" || duel.presentation === "attack");
    if (!striking) {
      tracking[name] = {trackedRadians: 0};
      // Physics stage 1: it turns to face at its body's rate (never a snap).
      const to = other.root.position.clone().sub(actor.root.position);
      if(duel.controls&&!hybrid&&name==="hero"&&duel.controls.mode==="free"&&!duel.heldDraw&&!duel.controls.held("guard")&&!moves.holdsExchange(name)){
        to.copy(desired);
      }
      if(duel.controls&&name==="hero"&&duel.sprinting&&fighters.hero.state==="moving")to.copy(desired);
      if (to.x * to.x + to.z * to.z > 1e-6) {
        const yaw = actor.root.rotation.y, goal = Math.atan2(to.x, to.z);
        const limits = movement.limitsOf(actor.root);
        const turned = turnStep(yaw, goal, duel.turnVelocity[name], Math.max(0, dtMs) / 1000,
          limits.turnRadPerSecond, limits.turnAccelRadPerSecond2);
        duel.turnVelocity[name] = turned.velocity;
        actor.face(actor.root.position.clone().add(new THREE.Vector3(Math.sin(turned.yaw), 0, Math.cos(turned.yaw))));
        moves.skinned(actor)?.lookAt(other.root.position);
      }
      moves.skinned(actor)?.aimStrikeHeight(0);
      return;
    }
    duel.turnVelocity[name] = 0;
    if (moves.swingsFree(name, pending!.startedTick)) { moves.skinned(actor)?.aimStrikeHeight(0); return; }
    // (Nor does it follow a body down that ducks under it.)
    if (moves.chosenDefense()?.technique !== "dodge") moves.skinned(actor)?.aimStrikeHeight(strikeHeightPitch(actor, other));
    const exec = moves.execOf(actor, session.catalog.attacks[pending!.moveId]!);
    const to = other.root.position.clone().sub(actor.root.position).setY(0);
    const committed = now >= moves.strikeCommitTick();
    // Phase 5: committed and dodged, the blow no longer turns after it.
    if (committed && moves.chosenDefense()?.technique === "dodge") return;
    // Phase 3b: aimed so the chosen clip's blade goes through the target.
    const aim = duel.strikeAim?.attacker === name ? duel.strikeAim.rad : 0;
    const r = trackYaw(actor.root.rotation.y, Math.atan2(to.x, to.z) + aim, committed?dtMs*duel.efforts[name].redirect:dtMs, committed, tracking[name], exec);
    tracking[name] = r.state;
    const deg = THREE.MathUtils.radToDeg(r.state.trackedRadians);
    if (duel.sweep.key === moves.blowKey()) duel.sweep.trackedDeg = deg;
    duel.sweepStats.maxTrackedDeg = Math.max(duel.sweepStats.maxTrackedDeg, deg);
    if (deg > exec.tracking.maxDegrees + 1e-6) duel.sweepStats.overAllowance++;
    const dist = Math.max(1, to.length());
    actor.face(actor.root.position.clone().add(new THREE.Vector3(Math.sin(r.yaw) * dist, 0, Math.cos(r.yaw) * dist)));
  }
  function torsoHeight(volumes: CombatHitVolumes): number | null {
    const at = volumes.describe().filter(v => v.regionId === "torso").map(v => v.center[1]);
    return at.length ? at.reduce((a, b) => a + b) / at.length : null;
  }
  function strikeHeightPitch(attacker: AnimatedWarrior, target: AnimatedWarrior): number {
    // (A thrust has only its point, and comes in low, out of a lunge: from
    // where that is. Level with its own chest, it met a thigh or went by.)
    const own = moves.skinned(attacker)?.thrustHeight ?? torsoHeight(attacker === hero ? heroHitVolumes : enemyHitVolumes);
    const aim = torsoHeight(target === hero ? heroHitVolumes : enemyHitVolumes);
    if (own === null || aim === null || Math.abs(aim - own) < STRIKE_HEIGHT_CONFIG.minGapMeters) return 0;
    const along = Math.max(.6, movement.separation(attacker.root, target.root));
    // (Down to a body on the ground it stoops as far as it can.)
    const max = THREE.MathUtils.degToRad(moves.fsm(target).state === "floored" ? STRIKE_HEIGHT_CONFIG.downDeg : STRIKE_HEIGHT_CONFIG.maxDeg);
    return THREE.MathUtils.clamp(Math.atan2(aim - own, along), -max, max);
  }
  function stanceOffer(id: "hero" | "enemy"): readonly [StanceId, StanceId] {
    const other = id === "hero" ? "enemy" : "hero";
    return stanceOptions({self: moves.spacingClass(id), other: moves.spacingClass(other),
      separation: movement.separation(hero.root, enemy.root), selfShare: duel.stamina.share(id)});
  }
  const stanceOf = (id: "hero" | "enemy"): StanceEffect => STANCES[duel.stances[id] ?? stanceOffer(id)[0]];
  function continuousStanceFrame(now: number): void {
    if (session.state.phase === "complete") return;
    const offer = stanceOffer("enemy"), key = offer.join("/");
    if (key !== duel.enemyStanceOfferKey) {
      duel.enemyStanceOfferKey = key;
      const chosen = chooseStance(offer, moves.aggressionOf("enemy"), moves.strayRandom);
      if (chosen !== duel.stances.enemy) combatLog.add(now, "stance", "enemy", `takes its stance: ${STANCES[chosen].label} (offered ${offer.map(o => STANCES[o].label).join(" / ")}, aggression ${moves.aggressionOf("enemy").toFixed(2)}): ${STANCES[chosen].does}`);
      duel.stances.enemy = chosen;
    }
    if (duel.stances.hero !== null && !stanceOffer("hero").includes(duel.stances.hero)) duel.stances.hero = null;
  }
  /** Free to reposition now: not acting, not reeling, not answering a blow,
   * not holding an opening, and (the opponent) not in its own turn's plan. */
  function spacingFree(id: "hero" | "enemy", now: number): boolean {
    if(manual&&id==="hero")return false;
    const actor = id === "hero" ? hero : enemy;
    // Owner log (16 Dec): a fighter whose last step ended in the opponent's
    // turn stays "moving" (it settles only between turns); standing, it is
    // free (it never backed off once the blade's turn began).
    const state = fighters[id].state;
    // Owner (16 Dec): an archer's own back-away step far enough along is
    // free to chain into the next (it never stops dead between them).
    const chaining = (moves.spacingClass(id) === "ranged" && now < duel.backingUntil[id] &&
      (movement.travelShare(actor.root, now) ?? 0) >= SPACING.archer.chainAtShare) ||
      // Movement rework: a blade's closing step chains into the next too.
      (duel.bladeChain[id] !== null && movement.activity(actor.root) === "step" &&
        (movement.travelShare(actor.root, now) ?? 0) >= SPACING.blade.chainAtShare);
    if ((state !== "ready" && state !== "moving") || moves.recovering(actor, now) || (movement.activity(actor.root) && !chaining)) return false;
    if (moves.skinned(actor)?.kneeling || duel.afterDodgeSpacing?.id === id || moves.rollPending(id)) return false;
    const p = session.state.pending;
    // Its own blow, or one coming at it (a dodge's moment): it stays.
    if (p && (p.attackerId === id || p.defenderId === id)) return false;
    if (session.state.counterWindow?.actorId === id || session.state.pendingCounter?.attackerId === id) return false;
    if (session.continuous) {
      // Phase C: a fighter whose own plan is under way (a run, an escape) or
      // whose strike is held stays with it.
      if (duel.plans[id] || (id === "hero" && (strike.held || duel.heldDraw)) || (id === "enemy" && duel.presentation === "enemy_pause")) return false;
    } else if (session.state.activeActorId === id) {
      // The opponent's own turn is its brain's; the player's, while it chooses.
      if (id === "enemy" || duel.presentation !== "choice" || duel.plans.hero || strike.held || duel.heldDraw) return false;
    }
    return true;
  }
  /**
   * Owner (16 Dec): continuous, reactive spacing between a bow and a blade
   * (SpacingBrain): the archer keeps its range while its stamina lasts, in
   * both turns; the blade closes the gap outside its reach (its commit is the
   * stalk-and-commit rule, considerPress). Each looks again after its own
   * reaction time with variance and pauses a varying moment after a move, so
   * the two never start and stop in step. The same for the player's fighter.
   */
  function spacingFrame(now: number): void {
    if (!skinnedActors || legacyMotion || session.state.phase === "complete") return;
    for (const id of ["hero", "enemy"] as const) {
      const other = id === "hero" ? "enemy" : "hero";
      const role = moves.spacingClass(id);
      if (role === moves.spacingClass(other)) continue;
      const actor = id === "hero" ? hero : enemy, threat = id === "hero" ? enemy : hero;
      // The opponent starting to move is seen after its reaction time.
      const otherMoving = !!movement.activity(threat.root)||(manual&&movement.speedOf(threat.root,now)>.35);
      if (otherMoving && !duel.opponentWasMoving[id]) duel.spacingLookAt[id] = Math.min(duel.spacingLookAt[id], now + nextLookMs(moves.reactionOf(id), moves.strayRandom));
      duel.opponentWasMoving[id] = otherMoving;
      if (now < duel.spacingLookAt[id] || !spacingFree(id, now)) continue;
      duel.spacingLookAt[id] = now + nextLookMs(moves.reactionOf(id), moves.strayRandom);
      const separation = movement.separation(actor.root, threat.root), share = duel.stamina.share(id);
      if (role === "ranged") {
        // Drawing it plants its feet; its stance may be to catch its breath.
        if (moves.bowRead(id, now) !== "lowered" || !stanceOf(id).keepsRange) continue;
        if (duel.missPin?.archer === id && now < duel.missPin.until) continue;
        const move = archerMove({separation, share, mobility: moves.mobility(id).speed}, moves.strayRandom);
        if (!move) {
          if (share < SPACING.archer.minShare && separation < SPACING.archer.preferMeters && !duel.tooTiredToKeep[id])
            combatLog.add(now, "move", id, `too tired to keep its range (stamina ${Math.round(share * 100)}%)`);
          duel.tooTiredToKeep[id] = share < SPACING.archer.minShare;
          continue;
        }
        duel.tooTiredToKeep[id] = false;
        const away = actor.root.position.clone().sub(threat.root.position).setY(0).normalize();
        const turn = (deg: number) => away.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), deg * Math.PI / 180);
        const room = (dir: THREE.Vector3) => moves.rayToCircle(actor.root.position, dir, OUTSKIRTS.radius - DODGE_EDGE_METERS);
        // Its way if there is room, else the other arc, else across.
        let dir = [move.offDeg, -move.offDeg, move.offDeg >= 0 ? 75 : -75, move.offDeg >= 0 ? -75 : 75].map(turn)
          .find(d => room(d) >= move.meters * .8) ?? null;
        let meters = dir ? Math.min(move.meters, room(dir)) : 0;
        let cornered = false;
        if (!dir) {
          // Owner logs (16 Dec): at the arena's edge every way back had no
          // room and it stood 6 s and 19 s while the blade closed. It slips
          // out along the edge or past the blade instead (escapePlan: the
          // way that keeps the most distance and room for the next).
          const plan = escapePlan(actor.root.position, threat.root.position, move.meters);
          const out = plan.to.clone().sub(actor.root.position).setY(0);
          if (out.length() < .3) continue;
          meters = out.length(); dir = out.normalize(); cornered = true;
        }
        const mps = ESCAPE_MAX_SPEED * move.pace * moves.mobility(id).speed;
        // Chained onto a step still under way: from the pace it has.
        const carried = Math.min(mps, movement.paceOf(actor.root));
        if (fighters[id].state !== "moving") moves.fighterEvent(actor, "move", now);
        actor.play("idle");
        const ms = moves.backAwayTo(actor, actor.root.position.clone().addScaledVector(dir, meters), now, meters / mps * 1000,
          carried > .3 ? {start: carried, end: 0} : undefined);
        combatLog.add(now, "move", id, `${cornered ? "cornered at the edge, slips out along it" : move.why}: ${meters.toFixed(2)} m ${cornered ? `(${Math.round(THREE.MathUtils.radToDeg(away.angleTo(dir)))} deg off straight back)` : Math.abs(move.offDeg) < 1 ? "straight back" : `on an arc (${Math.round(move.offDeg)} deg)`} in ${Math.round(ms)} ms (blade at ${separation.toFixed(2)} m; stamina ${Math.round(share * 100)}%)`);
        // Under threat it looks again before the step ends (it chains on);
        // at ease, it pauses as anyone does.
        duel.spacingLookAt[id] = now + (move.why === "backs off from the blade" || cornered ? ms * SPACING.archer.chainAtShare
          : ms + pauseAfterMoveMs(moves.aggressionOf(id), moves.strayRandom));
        // The blade may run the retreat down (out of its own turn).
        if (!moves.holdsExchange(other)) moves.considerPress(other, "pursues the retreat", now, PURSUIT.withinMeters);
      } else {
        // A duelist can see the player retreat after the normal perception delay.
        const withdrawing=manual&&id==="enemy"&&otherMoving&&movement.velocityOf(threat.root)
          .dot(threat.root.position.clone().sub(actor.root.position))>separation*.6;
        if ((!stanceOf(id).presses&&!withdrawing) || duel.press || duel.pressQueued) continue;
        // (Round a wall, or up one, it goes by enemyGoesRound.)
        if (!walkable(actor.root.position, threat.root.position, arenaBare)) continue;
        const reach = exposedReach(session.state, session.catalog, id);
        if (!reach) continue;
        const chained = duel.bladeChain[id] !== null && movement.activity(actor.root) === "step";
        const move = bladeMove({separation, reachMeters: reach.max, share, aggression: withdrawing?Math.min(1,moves.aggressionOf(id)+.18):moves.aggressionOf(id),
          ...(chained ? {side: duel.bladeChain[id]!} : {})}, moves.strayRandom);
        duel.bladeChain[id] = null;
        if (!move) continue;
        const toward = threat.root.position.clone().sub(actor.root.position).setY(0).normalize();
        const dir = [move.offDeg, -move.offDeg, 0].map(deg => toward.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), deg * Math.PI / 180))
          .find(d => moves.rayToCircle(actor.root.position, d, OUTSKIRTS.radius - DODGE_EDGE_METERS) >= move.meters) ?? null;
        if (!dir) continue;
        const mps = move.pace * moves.bladePace(id) * moves.mobility(id).speed;
        if (fighters[id].state !== "moving") moves.fighterEvent(actor, "move", now);
        actor.play("idle");
        // Chained onto a step under way: from the pace it has (no stop between).
        const carried = Math.min(mps, movement.paceOf(actor.root));
        const ms = movement.stepTo(actor.root, actor.root.position.clone().addScaledVector(dir, move.meters), now, move.meters / mps * 1000,
          carried > .3 ? {start: carried, end: 0} : undefined);
        combatLog.add(now, "move", id, `${move.why}: ${move.meters.toFixed(2)} m in ${Math.round(ms)} ms, ${Math.round(Math.abs(move.offDeg))} deg off the line (archer at ${separation.toFixed(2)} m; stamina ${Math.round(share * 100)}%)${chained ? " (walks on)" : ""}`);
        // More gap than this move covers: it looks again before the move
        // ends and walks on; else it settles as anyone does.
        const gapAfter = separation - move.meters - (reach.max + SPACING.blade.outsideReachMeters);
        if (gapAfter > .25) {
          duel.bladeChain[id] = Math.sign(move.offDeg) || 1;
          duel.spacingLookAt[id] = now + ms * SPACING.blade.chainAtShare;
        } else duel.spacingLookAt[id] = now + ms + pauseAfterMoveMs(moves.aggressionOf(id), moves.strayRandom);
      }
    }
  }
  const pendingRanged = (): boolean => {
    const p = session.state.pending;
    return !!p && session.catalog.attacks[p.moveId]?.delivery === "ranged_projectile";
  };
  function perfectDodgeMoment(who: "hero" | "enemy", now: number,ranged:boolean): void {
    if (slowmoOff || !defenceSlowMotionAllowed(who, ranged, now, duel.defenceSlowmoAt)) return;
    duel.defenceSlowmoAt = now;
    const c = PERFECT_DODGE_SLOWMO;
    const length = c.afterImpactMs;
    labSlowMotion(c.scale, length, c.easeMs, c.startAfterMs);
    combatLog.add(now, "camera", who, `perfect dodge slow motion x${c.scale} from +${c.startAfterMs} ms to +${Math.round(length)} ms of game time`);
  }
  /** What each body showed last frame, and the invariant count (event log). */
  const shownLast = new Map<string, string>();
  const defenceVisibleLogged = new Map<string, number>();
  function logAnimation(now: number): void {
    for (const [name, actor] of [["hero", hero], ["enemy", enemy]] as const) {
      const body = moves.skinned(actor);
      if (!body) continue;
      const p = body.shownNow;
      const key = `${p.motion}|${p.clip ?? "-"}|${body.actionState}`;
      if (shownLast.get(name) !== key) {
        shownLast.set(name, key);
        combatLog.add(now, "anim", name, `${p.motion} clip ${p.clip ?? "-"} (${body.actionState})`);
      }
      // Phase 2: when a defence first visibly moved the body (the input to
      // the body answering), once per defence.
      const d = body.defenceTiming;
      if (d && d.visibleAt !== null && defenceVisibleLogged.get(name) !== d.motionAt) {
        defenceVisibleLogged.set(name, d.motionAt);
        combatLog.add(now, "anim", name, `${d.motion} visible +${Math.round(d.visibleAt - d.motionAt)} ms (${d.visibleFrames} frames)` +
          (d.firstFrameAt !== null ? `, clip +${Math.round(d.firstFrameAt - d.motionAt)} ms` : ""));
      }
    }
    const violations = invariants.violations;
    if (violations > duel.violationsLast)
      combatLog.add(now, "invariant", "", `violations ${duel.violationsLast} -> ${violations}: ${invariants.latest ?? "-"}` +
        // What each body was doing on its feet (the move and how far along).
        ` (moves: ${(["hero", "enemy"] as const).map(n => {const r = (n === "hero" ? hero : enemy).root, k = movement.activity(r), sh = movement.travelShare(r, now);
          return `${n} ${k ?? "none"}${sh !== null ? ` at ${Math.round(sh * 100)}%` : ""}, shown ${moves.skinned(n === "hero" ? hero : enemy)?.shownNow.clip ?? "-"}`;}).join("; ")})`);
    duel.violationsLast = violations;
  }
  return {steerFacing,strikeHeightPitch,stanceOffer,stanceOf,continuousStanceFrame,spacingFrame,pendingRanged,
    perfectDodgeMoment,logAnimation};
}
