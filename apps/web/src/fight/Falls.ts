import {labNow} from "../core/LabClock";
import {CONTROLLER} from "../movement/CollideAndSlide";
import {JUMP_ARC} from "../actors/JumpArc";
import {meansToDrop, landingFor, fallHarm, dropOf, LANDING} from "../movement/Landing";
import {reeling, type FighterEvent} from "../combat/FighterStates";
import {defenceTimeline, reactionTimeline} from "../combat/ActionTimeline";
import {LAB_TRAVERSAL} from "../actors/SkinnedWarriorMotions";
import type {SkinnedWarrior} from "../actors/SkinnedWarrior";
import {HIT_FLASH} from "../combat/ImpactFeel";
import * as THREE from "three";
import type {AnimatedWarrior} from "../actors/AnimatedWarrior";
import type {Fight} from "./Fight";
import type {Moves} from "./Moves";

/** From this high a step off an edge shows a fall (m). */
const DROP_SHOWN_METERS = 1;
/** How much of a slip's fall the body still fights, before physics has it. */
const SLIP_FLAIL = .45;
/** Of the hips' way down, what they would sink on level ground too (m). */
const LYING_DROP = .5;

/** What it needs of the rest of the fight. */
export type FallsNeeds=Pick<Moves,
  "fighterEvent"|"openGround"|"resumeCombat"|"skinned"|"support"|"updateHud">;
/** The height each body is at: on the ground, in a jump, over an edge, limp; and how it lands. */
export function createFalls(fight:Fight,moves:FallsNeeds){
  const {duel,hero,enemy,fighters,movement,combatLog,session,legacyMotion,reduceMotion,defenceShownAt,arenaGround,
    effects,director}=fight;
  /** Each fighter's height: on the ground under it, in its jump's flight
   * (JumpFlight), or falling, with gravity, to what is below. A limp body is
   * followed once a frame, before it is posed (`limps`): moved after that, its
   * root dragged the pose just laid on it along. */
  function followGround(limps = false): void {
    const now = labNow(), dt = Math.min(.05, Math.max(0, now - duel.groundedAt) / 1000);
    duel.groundedAt = now;
    if (duel.airborne && now - duel.airborne.at >= duel.airborne.flight.landSeconds * 1000) {
      const { flight } = duel.airborne, end = flight.landSeconds, mps = (flight.height(end - .03) - flight.height(end)) / .03;
      duel.airborne = null;
      landed("hero", mps, now, false, true);
    }
    for (const id of ["hero", "enemy"] as const) {
      const actor = id === "hero" ? hero : enemy, p = actor.root.position;
      const limp = moves.skinned(actor)?.limp;
      if (limp) { duel.slippedAt[id] = duel.falling[id]?.mps ?? duel.slippedAt[id]; duel.falling[id] = null; if (limps) followLimp(id, limp, now, dt); continue; }
      if (id === "hero" && duel.airborne) { p.y = duel.airborne.from + jumpHeight(duel.airborne, now); duel.falling.hero = null; continue; }
      const under = moves.support(p.x, p.z, p.y);
      if (!duel.falling[id] && p.y - under > CONTROLLER.snap && dt > 0) {
        duel.falling[id] = {mps: 0};
        const ms = Math.sqrt(2 * (p.y - under) / JUMP_ARC.gravity) * 1000;
        moves.skinned(actor)?.offGround(ms);
        if (p.y - under > DROP_SHOWN_METERS) dropOff(id, ms, now, duel.falling[id]!);
      }
      const f = duel.falling[id];
      if (f) {
        f.mps += JUMP_ARC.gravity * dt; p.y -= f.mps * dt;
        // A slip: from here physics has the body, and the ground.
        if (f.limpAt !== undefined && now >= f.limpAt && moves.skinned(actor)?.fallLimp()) continue;
        if (p.y > under) continue;
        duel.falling[id] = null; p.y = under; landed(id, f.mps, now, false, f.meant); continue;
      }
      // Up a step at a body's pace (a slope is slower than that).
      p.y = under > p.y && p.y > under - CONTROLLER.step - 1e-6 ? Math.min(under, p.y + CONTROLLER.riseMps * dt) : under;
    }
  }
  /** Off an edge: on purpose it goes down legs first, to land and roll; slipped
   * or knocked off it flails, and physics takes it down (`meansToDrop`). */
  function dropOff(id: "hero" | "enemy", ms: number, now: number, fall: NonNullable<typeof duel.falling.hero>): void {
    const actor = id === "hero" ? hero : enemy, body = moves.skinned(actor), state = fighters[id].state;
    const speed = movement.speedOf(actor.root, now), way = movement.velocityOf(actor.root).setY(0).normalize(), yaw = actor.root.rotation.y;
    const carried = ["carried", "knockback"].includes(movement.activity(actor.root) ?? "");
    fall.meant = meansToDrop(!reeling(state) && !carried && state !== "attacking" && state !== "down", speed, way.x * Math.sin(yaw) + way.z * Math.cos(yaw));
    combatLog.add(now, "move", id, `${fall.meant ? "drops" : "slips"} off an edge at ${speed.toFixed(1)} m/s, ${Math.round(ms)} ms to the ground`);
    if (!body || body.floored || state === "down") return;
    const event: [FighterEvent, Parameters<typeof moves.fighterEvent>[3]] = fall.meant ? ["defend", defenceTimeline("dodge", ms, 0, ["evade"])] : ["knockdown", reactionTimeline("heavy")];
    if (!moves.fighterEvent(actor, event[0], now, event[1])) return;
    if (!fall.meant) {
      fall.limpAt = now + ms * SLIP_FLAIL;
      movement.handOver(actor.root, speed, now);
      body.reactWith(LAB_TRAVERSAL.fall.slip);
      body.hitWeight("heavy");
      actor.play("hit_heavy");
      return;
    }
    if (id === "hero") duel.defenceLockUntil = duel.airUntil = now + ms;
    body.traverse(LAB_TRAVERSAL.fall.air, 1, 0);
    body.suppressDodgeTravel();
    actor.play("dodge");
  }
  /** The jump's height (m from where it left). Past an edge the leap is over
   * and the body goes down as off any drop, its own clip's rise behind it. */
  function jumpHeight(jump: NonNullable<typeof duel.airborne>, now: number): number {
    const t = (now - jump.at) / 1000, { flight } = jump, height = flight.height(t);
    if (!jump.drops && height < -.25 && flight.base(flight.landSeconds) < -DROP_SHOWN_METERS) {
      jump.drops = true;
      const body = moves.skinned(hero);
      body?.traverse(LAB_TRAVERSAL.fall.air, 1, 0);
      body?.suppressDodgeTravel();
      hero.play("dodge");
    }
    return jump.drops ? height : flight.base(t);
  }
  function followLimp(id: "hero" | "enemy", limp: NonNullable<SkinnedWarrior["limp"]>, now: number, dt: number): void {
    const actor = id === "hero" ? hero : enemy, p = actor.root.position;
    let seen = duel.limpSeen[id];
    if (!seen) {
      seen = duel.limpSeen[id] = {over: Math.max(.2, limp.at.y - p.y), landed: false};
      // (How high a slip's fall began, by the speed it already has.)
      if (duel.slippedAt[id]) seen.from = limp.at.y + duel.slippedAt[id] ** 2 / (2 * JUMP_ARC.gravity);
      duel.slippedAt[id] = 0;
      // What its root still had to go is the body's own speed now: carried on
      // under a body already lying, it shook it (owner, 25 Dec).
      movement.handOver(actor.root, 0, now);
      movement.clearBodyRadius(actor.root);
      if (limp.fell) combatLog.add(now, "move", id, `goes over the edge: physics has the body, ${(limp.at.y - duel.arena.groundHeight(limp.at.x, limp.at.z)).toFixed(1)} m up`);
    }
    if (!limp.fell) return;
    // (Its hips come down on it: from standing height to lying.)
    seen.over = Math.max(.12, seen.over - 1.2 * dt);
    movement.place(actor.root, limp.at.x, limp.at.z);
    p.y = Math.max(duel.arena.groundHeight(limp.at.x, limp.at.z), limp.at.y - seen.over);
    if (limp.landedMps === null) seen.landed = false;
    else if (!seen.landed) { seen.landed = true; landed(id, Math.max(limp.landedMps, seen.from === undefined ? 0 : Math.sqrt(2 * JUMP_ARC.gravity * Math.max(0, seen.from - limp.at.y - LYING_DROP))), now, true); }
    if (!limp.still || (session.state.actors[id]?.hp ?? 0) <= 0) return;
    const up = moves.skinned(actor)?.riseFromFall();
    if (!up) return;
    duel.limpSeen[id] = null;
    movement.place(actor.root, p.x, p.z);
    duel.turnVelocity[id] = 0;
    combatLog.add(now, "reaction", id, `at rest on its ${up.lying}: gets up by ${up.clip} in ${Math.round(up.ms)} ms (${Math.round(up.vigour * 100)}% left in it)`);
  }
  /** A body meets the ground at `mps` (Landing). */
  function landed(id: "hero" | "enemy", mps: number, now: number, limp = false, meant = false): void {
    const actor = id === "hero" ? hero : enemy, body = moves.skinned(actor), speed = movement.speedOf(actor.root, now);
    const who = session.state.actors[id];
    if (!body || !who || legacyMotion) return;
    const alive = who.hp > 0, how = limp ? "limp" : landingFor(mps, speed, meant);
    // (A limp body is heard part by part: BodyImpacts.)
    if (!limp) landingEffect(actor, mps, now);
    if (how === "soft" || !alive) return;
    const harm = Math.round(who.maxHp * fallHarm(mps, how)), before = who.hp;
    const dead = harm > 0 && session.suffer(id, harm);
    combatLog.add(now, "reaction", id, `lands at ${mps.toFixed(1)} m/s (a ${dropOf(mps, JUMP_ARC.gravity).toFixed(1)} m drop): ${how}, ${harm} harm, hp ${before} -> ${session.state.actors[id]!.hp}`);
    if (harm > 0) { moves.updateHud(); if (!reduceMotion) body.flash(HIT_FLASH.strength.light); }
    if (dead) {
      movement.halt(actor.root, now);
      moves.fighterEvent(actor, "defeat", now);
      actor.play("defeat");
      moves.resumeCombat(now);
      return;
    }
    if (limp || body.floored) return;
    if (how === "roll") {
      const { fall, rate } = LAB_TRAVERSAL, dir = movement.velocityOf(actor.root).setY(0).normalize();
      const curve = body.traverse(fall.roll, rate.min, .12);
      if (curve && moves.fighterEvent(actor, "defend", now, defenceTimeline("dodge", curve.ms, 0, ["evade"]))) {
        // (No further than what it came with carries it.)
        const meters = moves.openGround(dir, curve.meters * THREE.MathUtils.clamp(speed / 4, .6, .82), false, actor);
        body.suppressDodgeTravel();
        actor.play("dodge");
        movement.dodgeAway(actor.root, dir, now, curve.ms, meters, curve.profile);
        duel.rollFacing = {id, yaw: Math.atan2(dir.x, dir.z), ends: now + curve.ms};
        if (id === "hero") { duel.defenceLockUntil = now + curve.ms; defenceShownAt.set("hero", now); }
        return;
      }
    }
    movement.halt(actor.root, now);
    moves.fighterEvent(actor, "hit", now, reactionTimeline("heavy"));
    body.reactWith(LAB_TRAVERSAL.fall.hard);
    body.hitWeight("heavy");
    actor.play("hit_heavy");
  }
  /** Dust and the camera, by how hard it came down. */
  function landingEffect(actor: AnimatedWarrior, mps: number, now: number): void {
    const at = actor.root.position, point = new THREE.Vector3(at.x, arenaGround.height(at.x, at.z) + .02, at.z);
    const k = THREE.MathUtils.clamp((mps - 1.6) / 9, 0, 1);
    if (!k) return;
    effects.slam(point, .5 + k, .34 + .3 * k, now, duel.quality === "low");
    if (mps > LANDING.softMps) director.impact(.1 + .16 * k);
  }
  return {followGround};
}
