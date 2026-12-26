import {
  type DamageBreakdown, type PendingAttack, followStep, type WeaponStyle, type AttackSpec, meleeExecution,
  intentExecution, gradeReactionV2, sampleTrajectory, type V3, sweepContact, type MeleeContest,
  type MeleeMissReason, type DamageType, angleBetween, meleeMissReason
} from "@trilok/combat";
import type {AnimatedWarrior, Motion} from "../actors/AnimatedWarrior";
import {superArmour, hitWeight, type HitWeight, strikeHitWeight} from "../combat/HitReactions";
import {stalkStep, STALK_CONFIG, LAB_ARENA} from "../movement/CombatSpacing";
import * as THREE from "three";
import {labNow} from "../core/LabClock";
import {BODY_COLLISION} from "../movement/CombatMovementController";
import {FIGHTER_STATE_RULES, reeling} from "../combat/FighterStates";
import {defenseOpeningTick} from "../combat/BufferedDefense";
import {ArrowGuard, DodgeThreat, arrowLine, KickFrame} from "../combat/ReactionContact";
import {type HeldItem, wear, WEAPON_WEAR, guardShare} from "../combat/WeaponWear";
import {LAB_PLAYER_LOOK, labDiscipline} from "../actors/LabOpponents";
import {
  swingDrive, type WeaponSide, meetSwings, contestSwings, swingImpulse, contestGuard
} from "../combat/WeaponContest";
import {armStrength, blowShare, swingInjury} from "../combat/BodyCondition";
import {type Striker, blowPower, blowType, isBlunt} from "../combat/BlowPower";
import type {EffortIntent, SwingEffort} from "../combat/FighterEffort";
import {BODY_IMPACT} from "../combat/BodyImpact";
import {pointVelocity} from "../studio/PropCollisionShapes";
import {exchangeReaction} from "../combat/WeaponReaction";
import {tornOut} from "../actors/WeaponCarry";
import {guardMaterial} from "../effects/CombatEffects";
import {GuardInterception} from "../combat/GuardInterception";
import {strikeContact, knockContact, KNOCK} from "../combat/WeaponSurfaces";
import {resolveBladeSweep} from "../combat/BladeSweep";
import type {Fight, Sweep} from "./Fight";
import type {Moves} from "./Moves";
import {RUN_UP_CONFIG, STALK_OPENING_MS, CHARGE_CLIPS} from "./tuning";

/**
 * Strike tracking (state-machine rework; owner: hits through the air). A
 * melee attacker follows its target until the defence window of the strike
 * coming opens (its commit point), so a fighter that stepped away earlier (a
 * dodge of a combination's first hit, a stagger) is closed on again and the
 * blow that lands reaches the body; a dodge timed inside the window escapes
 * it. Measured before: 12 of 16 landed enemy strikes hit with the weapon
 * 0.7-2.4 m off the body, the defender having dodged an earlier hit.
 */
const TRACK_TOLERANCE_METERS = .15;
const TRACK_MAX_SPEED = 4.5;
const P3_SCENARIO_MOVES: Record<string, {back: number; side: number; ms: number}> = {
  ahead: {back: 0, side: 0, ms: 0},
  retreat: {back: 1.1, side: 0, ms: 640},
  circle: {back: 0, side: 1.2, ms: 700},
  rush: {back: -.35, side: 0, ms: 300},
  // Retarget during commitment: the target goes far round the attacker's
  // side, beyond any tracking allowance.
  flank: {back: -.2, side: 1.7, ms: 1000},
};
/** The blood its last wound spilled (0-1), and the least a killing one does. */
const KILL_SPILL=.6;
/** Read final world poses after both collision corrections. Never bridge a
 * guard, a parked strike changing owners, or a discontinuity in the pose. */
/** A contact this hard (N s) throws and sounds all it can: a heavy blow's. */
const HARD_CONTACT=45;

/** What it needs of the rest of the fight. */
export type StrikesNeeds=Pick<Moves,
  "aggressionOf"|"blowShove"|"bodyOf"|"bossFight"|"bowEquipped"|"composureOf"|"conditionOf"|"disarm"|
  "feintBreakTick"|"fsm"|"holdContact"|"meleeStop"|"notice"|"pendingRanged"|"recovering"|"shotRegion"|"skinned"|
  "spacingClass"|"stanceOf"|"swingsFree">;
/** What a swing is and does: its effort, its path, what it meets, and the verdict on it. */
export function createStrikes(fight:Fight,moves:StrikesNeeds){
  const {duel,hero,session,skinnedActors,carriedSpeed,enemy,manual,fighters,movement,legacyMotion,heroHitVolumes,
    enemyHitVolumes,scene,renderer,combatLog,labQuery,effects,director,dodges,HERO_NATURE,binding,impactDirector,
    sound,bindUI,opponentContact}=fight;
  function hitForce(breakdown:DamageBreakdown, target:AnimatedWarrior, attacker:AnimatedWarrior) {
    const id = target === hero ? "hero" : "enemy";
    const actor = session.state.actors[id];
    const move = session.catalog.attacks[breakdown.moveId];
    const boss = id === "enemy" && skinnedActors && moves.bossFight();
    const input = {damage: breakdown.finalDamage, defenderMaxHp: actor?.maxHp ?? 100,
      critical: breakdown.critical, moveCost: move?.resourceCost ?? 0,
      armour: superArmour({boss, phase: boss ? duel.bossPhases.current.id : 1}),
      moving: (moves.skinned(target)?.shownNow.speed ?? 0) > .15 && moves.fsm(target).state === "ready"};
    const momentum=breakdown.finalDamage>0&&move?.delivery==="melee_contact"?carriedSpeed.get(attacker)??0:0;
    const base=hitWeight(input);
    const weight:HitWeight=momentum>=RUN_UP_CONFIG.heavyAboveMps&&base==="light"?"heavy":base;
    return {input,weight,momentum};
  }
  function classifyInterruption(hit:DamageBreakdown,strike:PendingAttack,tick:number):HitWeight{
    const id=strike.attackerId==="hero"?"hero":"enemy";
    const target=id==="hero"?hero:enemy;
    const attacker=id==="hero"?enemy:hero;
    const {input,weight,momentum}=hitForce(hit,target,attacker);
    const {impact}=moves.blowShove(hit,attacker,target,weight,momentum);
    const move=session.catalog.attacks[strike.moveId]!;
    const committed=move.delivery==="melee_contact"&&tick>=strike.impactTick-execOf(target,move).commitLeadTicks;
    return strikeHitWeight(input,weight,impact.kind,committed,tick<duel.bodyEffects[id].offBalanceUntil);
  }
  /** Phase 3b: the fastest a melee attacker closes on a target that moves
   * away before its commit (m/s, average; its run peaks ~1.45x higher, under
   * the 7 m/s attacking limit). A target that backs off faster opens a gap
   * the blow may not cover: geometry decides. */
  /**
   * Phase 4: a melee fighter stalks an archer through the archer's own turn
   * too (owner: it waited at 7 m through three shots, then sprinted in). It
   * moves alone, whenever it is free (ready, not reeling, not already moving)
   * and no shot it hasn't yet taken is aimed at it (the arrow flies to where
   * it stood when the shot began). The same rule for the hero and the
   * opponent.
   */
  function stalkFrame(now: number, dt: number): void {
    const heroClass = moves.spacingClass("hero"), enemyClass = moves.spacingClass("enemy");
    if (heroClass === enemyClass || session.state.phase === "complete") return;
    const id = heroClass === "melee" ? "hero" : "enemy";
    if(manual&&id==="hero")return;
    const stalker = id === "hero" ? hero : enemy, archer = id === "hero" ? enemy : hero;
    if (fighters[id].state !== "ready" || moves.recovering(stalker, now) || movement.activity(stalker.root)) return;
    const pending = session.state.pending;
    if (pending) {
      if (pending.attackerId === id) return;
      if (session.catalog.attacks[pending.moveId]?.delivery !== "ranged_projectile") return;
      if (!(duel.lastArrowLandedAt >= pending.startedTick)) return;
    }
    if (!(now - duel.lastArrowLandedAt < STALK_OPENING_MS)) return;
    const distance = movement.separation(stalker.root, archer.root);
    const step = stalkStep(distance, STALK_CONFIG.openingMps, dt);
    if (step <= 0) return;
    const toward = archer.root.position.clone().sub(stalker.root.position).setY(0).normalize();
    const next = stalker.root.position.clone().addScaledVector(toward, step);
    const offset = next.clone().sub(LAB_ARENA.center).setY(0);
    if (offset.length() > LAB_ARENA.radius - .5) return;
    // Movement rework: walked at its gait (drive), not placed.
    driveToward(stalker.root, next, dt, now);
    // (Its facing is steerFacing's, at a body's turn: owner, 19 Dec, no snaps.)
  }
  /** Movement rework (owner, 18 Dec): walk toward where a per-frame rule
   * wants the body this frame, as a desired velocity within its gait
   * (CombatMovementController.drive). With the proxy (no physical body) it is
   * placed there, as before. */
  function driveToward(actor: THREE.Object3D, next: THREE.Vector3, dtSeconds: number, now: number): void {
    if (!movement.physicsBody || legacyMotion) { movement.rehome(actor, next); return; }
    if (!(dtSeconds > 0)) return;
    const v = next.clone().sub(actor.position).setY(0).divideScalar(dtSeconds);
    movement.drive(actor, v, now);
  }
  function updateBodyRadii(): void {
    const now = labNow();
    if (now - duel.bodyRadiiAt < 500) return;
    duel.bodyRadiiAt = now;
    for (const [actor, volumes] of [[hero, heroHitVolumes], [enemy, enemyHitVolumes]] as const) {
      if (moves.skinned(actor)?.limp) continue;
      let torso = 0;
      for (const v of volumes.describe()) if (v.regionId === "torso") torso = Math.max(torso, v.radius);
      if (torso > 0) movement.setBodyRadius(actor.root, torso * BODY_COLLISION.radiusScale);
    }
  }
  let sceneObjects=0,sceneCountedAt=-1;
  function labPerf(){
    if(++sceneCountedAt%60===0){let n=0;scene.traverse(()=>{n++;});sceneObjects=n;}
    const heap=(performance as {memory?:{usedJSHeapSize:number}}).memory?.usedJSHeapSize;
    return {metricsMs:+duel.metricsCost.ms.toFixed(2),metricsChars:duel.metricsCost.chars,geometries:renderer.info.memory.geometries,
      textures:renderer.info.memory.textures,programs:renderer.info.programs?.length??0,calls:renderer.info.render.calls,
      objects:sceneObjects,heapMb:heap?+(heap/1048576).toFixed(1):null,logEvents:combatLog.size};
  }
  function trackStrike(now: number): void {
    if (!skinnedActors || legacyMotion) return;
    const pending = session.state.pending;
    if (!pending || (duel.presentation !== "windup" && duel.presentation !== "attack")) return;
    const move = session.catalog.attacks[pending.moveId];
    if (!move || move.delivery !== "melee_contact") return;
    const attacker = pending.attackerId === "hero" ? hero : enemy;
    const target = attacker === hero ? enemy : hero;
    if (moves.swingsFree(pending.attackerId, pending.startedTick)) return;
    const hit = pending.hits[pending.hitIndex];
    const impact = hit?.impactTick ?? pending.impactTick;
    const commit = strikeCommitTick();
    const key = pending.startedTick + ":" + pending.hitIndex;
    if (now >= commit) {
      if (duel.trackNote.key !== key) duel.trackNote = {key, sepAtCommit: movement.separation(attacker.root, target.root),
        leadMs: impact - commit, moves: 0, late: true};
      else if (duel.trackNote.sepAtCommit === null) {
        duel.trackNote.sepAtCommit = movement.separation(attacker.root, target.root);
        duel.trackNote.leadMs = impact - commit;
      }
      // Phase 3a: committed, the attacker follows a target that moved away
      // along the attack's line only within its distance allowance.
      // Phase 5 (owner, 13 Dec): an accepted dodge escapes this blow; its
      // attacker no longer follows it (each hit of a combo is dodged on its
      // own: the next hit follows again). A deflect meets the blade.
      if (duel.sweep.key === blowKey() && duel.sweep.targetAtCommit && now <= impact && !chosenDefense()) {
        if (!duel.sweep.line) duel.sweep.line = duel.sweep.targetAtCommit.clone().sub(attacker.root.position).setY(0).normalize();
        const away = target.root.position.clone().sub(duel.sweep.targetAtCommit).setY(0).dot(duel.sweep.line);
        const exec = execOf(attacker, move);
        const step = followStep(away - duel.sweep.followed, now - duel.sweep.followAt, duel.sweep.followed, exec);
        duel.sweep.followAt = now;
        if (step > 1e-4) {
          const dir = target.root.position.clone().sub(attacker.root.position).setY(0).normalize();
          attacker.root.position.addScaledVector(dir, step);
          duel.sweep.followed += step;
        }
      }
      return;
    }
    if (duel.trackNote.key !== key) duel.trackNote = {key, sepAtCommit: null, leadMs: impact - commit, moves: 0, late: false};
    // A clip on its own footwork is not carried after a target: its planted
    // feet would drag.
    if (moves.skinned(attacker)?.ownFootwork) return;
    const want = (duel.lastStrikePlan?.stop ?? moves.meleeStop(attacker, move.reachMeters)) +
      (duel.lastStrikePlan?.strikeTravelMeters ?? 0);
    if (movement.separation(attacker.root, target.root) - want <= TRACK_TOLERANCE_METERS) return;
    const toward = attacker.root.position.clone().sub(target.root.position).setY(0).normalize();
    const leftMs = Math.max(150, commit - now);
    // No faster than a body closes: what it cannot cover by its commit stays.
    const reachable = movement.separation(attacker.root, target.root) - TRACK_MAX_SPEED * leftMs / 1000;
    const goal = Math.max(want, reachable);
    const desired = target.root.position.clone().addScaledVector(toward, goal);
    const planned = movement.destination(attacker.root);
    // Already headed to its striking distance of where the target stands (a
    // run-up that lands after the commit point included): no re-plan, which
    // would cut the run short.
    if (planned && Math.abs(Math.hypot(planned.x - target.root.position.x, planned.z - target.root.position.z) - want) <=
        TRACK_TOLERANCE_METERS) return;
    if (planned && planned.setY(0).distanceTo(desired.setY(0)) <= TRACK_TOLERANCE_METERS) return;
    movement.approach(attacker.root, target.root, goal, now, leftMs);
    // Never faster than its state allows: a carried pace into a short re-plan
    // peaks above the average, so it takes a little longer instead.
    const limit = FIGHTER_STATE_RULES[moves.fsm(attacker).state].maxSpeed, peak = movement.peakSpeedOf(attacker.root);
    if (peak > limit) movement.approach(attacker.root, target.root, goal, now, leftMs * peak / limit * 1.05);
    duel.trackedStrikes++;
    combatLog.add(now, "move", attacker === hero ? "hero" : "enemy", `tracks its target (off by ${(movement.separation(attacker.root, target.root) - want).toFixed(2)} m, ${Math.round(commit - now)} ms to commit${goal > want + 1e-3 ? `, ${(goal - want).toFixed(2)} m out of its reach` : ""})`);
    duel.trackNote.moves++;
  }
  // ---------------------------------------------------------------- Phase 3a
  // One melee blow in space, for either attacker: its commitment point, its
  // bounded turn after it, the blade's sweep and the verdict at impact.
  /** Phase 3b: a fighter's weapon style for its intents (the first duel's
   * two weapons; other one-handed weapons use the sword-and-shield set,
   * other two-handed ones the greatsword's). */
  const styleOf = (actor: AnimatedWarrior): WeaponStyle =>
    moves.skinned(actor)?.shownNow.family === "two-hand" ? "greatsword" : "sword_shield";
  /** The execution data a melee blow runs with: its intent's for the
   * attacker's weapon, the move's own on top. */
  const execOf = (actor: AnimatedWarrior, move: AttackSpec) => meleeExecution(intentExecution(styleOf(actor), move));
  /** The pending melee blow's commitment point (ms): the earlier of the
   * defence window opening and the attack's own commit lead. Before it the
   * attacker closes and turns freely; after it, only within its tracking. */
  function strikeCommitTick(): number {
    const pending = session.state.pending!;
    const move = session.catalog.attacks[pending.moveId]!;
    const impact = pending.hits[pending.hitIndex]?.impactTick ?? pending.impactTick;
    const own = impact - execOf(pending.attackerId === "hero" ? hero : enemy, move).commitLeadTicks;
    const dodge = session.legalReactions().find(o => o.technique === "dodge");
    return dodge ? Math.min(own, defenseOpeningTick(pending, dodge)) : own;
  }
  /** The chosen defence against the pending blow and its timing grade
   * (known at the press), or null. */
  function chosenDefense(): {technique: string; grade: ReturnType<typeof gradeReactionV2>} | null {
    const captured = session.activeDefense;
    if (!captured) return null;
    const option = session.legalReactions().find(o => o.moveId === captured.moveId);
    if (!option) return null;
    return {technique: option.technique, grade: gradeReactionV2(Math.floor(captured.tick) - option.targetTick, option.timing)};
  }
  const pendingMelee = (): boolean => {
    const pending = session.state.pending;
    return !!pending && !pending.projectileGeometry &&
      session.catalog.attacks[pending.moveId]?.delivery === "melee_contact";
  };
  /** Phase 3 scenarios (`?p3scenario=`): at each melee blow's commitment
   * the defender (either fighter) stands, backs off, circles or rushes in,
   * so geometry, bounded tracking and the miss reasons can be checked. */
  const P3_SCENARIO = labQuery.get("p3scenario");
  function applyScenario(attacker: AnimatedWarrior, defender: AnimatedWarrior, now: number): void {
    const move = P3_SCENARIO ? P3_SCENARIO_MOVES[P3_SCENARIO] : undefined;
    if (!move || move.ms <= 0) return;
    const back = defender.root.position.clone().sub(attacker.root.position).setY(0).normalize();
    const left = new THREE.Vector3(back.z, 0, -back.x);
    const to = defender.root.position.clone().addScaledVector(back, move.back).addScaledVector(left, move.side);
    movement.stepTo(defender.root, to, now, move.ms);
    combatLog.add(now, "note", defender === hero ? "hero" : "enemy", `scenario ${P3_SCENARIO}: moves ${to.distanceTo(defender.root.position).toFixed(2)} m at commitment`);
  }
  const arrowGuards=new WeakMap<object,ArrowGuard>();
  /** Review: `?wear=0.5`: the condition every weapon and shield starts in. */
  const startCondition=Math.min(1,Math.max(.3,Number(labQuery.get("wear"))||1));
  const itemKey=(id:"hero"|"enemy",item:HeldItem):string=>item==="shield"?"shield":session.state.actors[id]!.equippedId+(item==="offhand"?":offhand":"");
  const itemCondition=(id:"hero"|"enemy",item:HeldItem):number=>session.state.actors[id]!.weaponCondition?.[itemKey(id,item)]??startCondition;
  const strikingItem=(id:"hero"|"enemy"):HeldItem=>moves.skinned(id==="hero"?hero:enemy)?.strikingOffhand?"offhand":"main";
  /** 7c: what a weapon or a shield took of a blow (N s): it wears, and one
   * driven past what it can take breaks there. Whether it broke. */
  function takeWear(id:"hero"|"enemy",item:HeldItem,force:number,now:number,way:THREE.Vector3,at:THREE.Vector3):boolean{
    if(!skinnedActors||legacyMotion||moves.bowEquipped(id))return false;
    const held=(id==="hero"?LAB_PLAYER_LOOK:duel.opponent).loadout.melee;
    const kind=item==="shield"?"shield":(item==="offhand"?held?.offhand:held?.prop)??"sword",was=itemCondition(id,item),{condition,broke}=wear(kind,was,force);
    if(condition===was)return false;
    session.setCondition(id,itemKey(id,item),condition);
    combatLog.add(now,"contact",id,broke?`its ${kind} breaks: ${force.toFixed(0)} N s, more than it could take at ${Math.round(was*100)}% (${(WEAPON_WEAR.toughness[kind]*was).toFixed(0)})`:
      `its ${kind} wears to ${(condition*100).toFixed(1)}% (${force.toFixed(0)} N s)`);
    if(!broke)return false;
    if(item==="shield")session.loseCarried(id,"shield_guard");
    const push=way.clone().setY(0);
    moves.skinned(id==="hero"?hero:enemy)?.breakHeld(item,push.lengthSq()>1e-6?push.setLength(1.6).setY(1.2):new THREE.Vector3(0,1.2,0));
    effects.impact(item==="shield"?"smash":"steel",at,way,1,now,duel.quality==="low","break");
    director.impact(.3,.7);
    moves.notice(`${id==="hero"?"YOUR":"ENEMY"} ${item==="shield"?"SHIELD":"WEAPON"} BREAKS`,id==="hero");
    return true;
  }
  function exposedBody(actor:AnimatedWarrior){
    const volumes=actor===hero?heroHitVolumes:enemyHitVolumes;
    if(volumes.untouchable)return [];
    const exposed=new Set(volumes.visibleRegionIds);
    return moves.skinned(actor)!.contactBody().filter(d=>exposed.has(d.regionId));
  }
  function beginDodgeCheck(actor:AnimatedWarrior){
    const defense=session.activeDefense;
    if(!defense||!skinnedActors||legacyMotion)return;
    dodges.set(defense,new DodgeThreat(exposedBody(actor),moves.pendingRanged()&&moves.shotRegion(actor)!==null));
  }
  function dodgeCheck(){
    return session.activeDefense?dodges.get(session.activeDefense):undefined;
  }
  /** Each arrow's flight against the shield its target carries: wood in its
   * way stops it, raised or not (owner, 24 Dec). The same for both fighters. */
  const shieldStops=new WeakMap<object,ArrowGuard>();
  function sampleCarriedShield(now:number){
    const p=session.state.pending,path=p?.projectileGeometry?.incoming;
    if(!p||!path||!skinnedActors||legacyMotion)return null;
    let check=shieldStops.get(path);
    if(!check){check=new ArrowGuard();shieldStops.set(path,check);}
    const shield=moves.skinned(p.defenderId==="hero"?hero:enemy)?.carriedShield()??null;
    check.sample(path,shield?.frame??null,now,-Infinity);
    return check;
  }
  function sampleArrowGuard(now:number){
    const defense=session.activeDefense,p=session.state.pending,path=p?.projectileGeometry?.incoming;
    if(!defense||!p||!path||chosenDefense()?.technique!=="weapon_deflect")return;
    const body=moves.skinned(p.defenderId==="hero"?hero:enemy)!,shielded=defense.moveId==="shield_guard";
    let check=arrowGuards.get(defense);
    if(!check){check=new ArrowGuard();arrowGuards.set(defense,check);}
    if(!check.contact)body.interceptGuard(check.steer,check.line??=arrowLine(path,p.impactTick),shielded,now,p.impactTick);
    check.sample(path,body.guardFrame(shielded),now,defense.tick);
    return check;
  }
  function defenseGeometry(now:number){
    const dodgeThreat=dodgeCheck()?.threatened;
    const guard=skinnedActors&&!legacyMotion?sampleArrowGuard(now):undefined;
    const arrowGuard=guard?.before(duel.pendingSpatialImpact?.contactTick);
    if(guard&&session.state.pending)combatLog.add(now,"contact",session.state.pending.defenderId,
      arrowGuard?"arrow intercepted by guard":guard.contact?"guard arrived after arrow contact":"arrow missed guard");
    const pending=session.state.pending,path=pending?.projectileGeometry?.incoming;
    const stop=path&&duel.pendingSpatialImpact?.shieldStop?shieldStops.get(path)?.contact??undefined:undefined;
    const contact=stop??(arrowGuard?guard?.contact??undefined:undefined);
    // An arrow a shield meets sticks in it, parried or only in its way.
    const shield=pending&&(stop||session.activeDefense?.moveId==="shield_guard")?moves.skinned(pending.defenderId==="hero"?hero:enemy)?.carriedShield():null;
    const stuck=contact&&path&&shield?{object:shield.object,point:contact.point,velocity:new THREE.Vector3().copy(sampleTrajectory(path,contact.timeMs).velocity as THREE.Vector3Like)}:undefined;
    if(stop&&pending)combatLog.add(now,"contact",pending.defenderId,`the arrow meets its shield (${stop.partB})`);
    return {dodgeThreat,arrowGuard,shieldStop:!!stop,contact,stuck,point:contact?.point};
  }
  const blowKey = (): string => {
    const p = session.state.pending;
    return p ? `${p.attackerId}|${p.moveId}|${p.startedTick}|${p.hitIndex}` : "";
  };
  const v3 = (v: THREE.Vector3): V3 => [v.x, v.y, v.z];
  /** A blow's measured strength against its clip's own (WeaponContest). */
  const driveOf=(id:"hero"|"enemy",tick:number,velocity?:THREE.Vector3|null,normal?:THREE.Vector3|null,local?:THREE.Vector3)=>
    swingDrive(velocity,normal,moves.skinned(id==="hero"?hero:enemy)?.strikeMps(tick,local));
  function weaponSide(id:"hero"|"enemy",moveId?:string,drive=1,item:HeldItem=moveId?strikingItem(id):"main"):WeaponSide{
    const look=id==="hero"?LAB_PLAYER_LOOK:duel.opponent;
    // (A dual wielder's: the weapon this swing strikes with.)
    return {weapon:(moves.skinned(id==="hero"?hero:enemy)?.strikingWeapon as WeaponSide["weapon"]|null|undefined)??look.loadout.melee?.prop??"sword",muscle:(look.body["macro/muscle"]??.5)*armStrength(armInjury(id)),
      stamina:duel.stamina.share(id),condition:itemCondition(id,item),
      heavy:!!moveId&&session.catalog.attacks[moveId]?.intent==="heavy_strike",drive};
  }
  /** What a move strikes with. */
  function strikerOf(id:"hero"|"enemy",moveId:string):Striker{
    const move=session.catalog.attacks[moveId];
    return move?.delivery==="ranged_projectile"||!move&&!session.catalog.counters?.[moveId]?"arrow":move?.intent==="kick"?"kick":weaponSide(id).weapon;
  }
  /** Owner (26 Dec): how much of its move's damage a blow does (BlowPower). */
  function powerOf(id:"hero"|"enemy",moveId:string,region:string|null|undefined,drive:number,now:number){
    const foe=id==="hero"?"enemy":"hero",of=(x:"hero"|"enemy")=>(x==="hero"?LAB_PLAYER_LOOK:duel.opponent).body;
    const weapon=strikerOf(id,moveId),injury=weapon==="kick"?duel.wounds[id].lameness():armInjury(id);
    const power=blowPower({weapon,condition:weapon==="arrow"?1:itemCondition(id,strikingItem(id)),muscle:of(id)["macro/muscle"]??.5,weight:of(id)["macro/weight"]??.5,
      stamina:duel.stamina.share(id),injury,injured:blowShare(injury),weakerHand:weapon!=="kick"&&weapon!=="arrow"&&moves.bodyOf(id)?.mainHand==="left",drive},
      {muscle:of(foe)["macro/muscle"]??.5,weight:of(foe)["macro/weight"]??.5,stamina:duel.stamina.share(foe),open:duel.wounds[foe].open(region)});
    if(region)combatLog.add(now,"effect",id,`${moveId} does x${power.share.toFixed(2)} of its damage (${power.why||"nothing for or against it"})`);
    const own=session.catalog.attacks[moveId]?.damageType??session.catalog.counters?.[moveId]?.damageType??"slash";
    return {share:power.share,type:blowType(weapon,own)};
  }
  /** The injury in the arms it swings with, and the nerve its wounds leave it. */
  const armInjury=(id:"hero"|"enemy"):number=>{const body=moves.skinned(id==="hero"?hero:enemy);return swingInjury(moves.conditionOf(id),body?.swinging??"right",body?.mainHand);};
  function planEffort(id:"hero"|"enemy",intent:EffortIntent,now:number){
    const player=id==="hero",look=player?LAB_PLAYER_LOOK:duel.opponent;
    const mind=player?HERO_NATURE:duel.enemyBrain.profile,rig=moves.skinned(player?hero:enemy);
    const actor=session.state.actors[id]!,effect=duel.bodyEffects[id];
    const other=player?"enemy":"hero";
    return duel.efforts[id].plan({...weaponSide(id),health:actor.hp/actor.maxHp,
      heightM:rig?.heightMeters??1.78,gripSpanM:rig?.gripSpanM??0,weight:look.body["macro/weight"]??.5,
      fatigue:duel.stamina.fatigue(id),guardUp:moves.stanceOf(id).guardUp,
      balance:now<effect.offBalanceUntil ? .65 : moves.stanceOf(id).balanceShare,
      mobility:effect.slow&&effect.slow.until>now?effect.slow.factor:1,
      specialist:labDiscipline(look)===(intent==="draw"?"ranged":"melee"),
      aggression:moves.aggressionOf(id),composure:moves.composureOf(id),reflex:mind.reflex??.5,insight:mind.insight??.5,
      threatened:!!session.strike(other)||movement.separation(hero.root,enemy.root)<=2.1},intent,now);
  }
  function commitEffort(id:"hero"|"enemy",plan:SwingEffort,now:number){
    duel.efforts[id].commit(plan,now);
    if(plan.surge)duel.stamina.effort(id,"surge",10,now);
    combatLog.add(now,"attack",id,`${plan.surge?"adrenaline":"effort"} x${plan.rate.toFixed(2)}, recovery x${plan.recovery.toFixed(2)}, estimated acceleration ${plan.acceleration.toFixed(1)} rad/s², momentum ${plan.momentum.toFixed(2)} kg m²/s`);
  }
  function noteWound(hit:DamageBreakdown,now:number){
    const id=hit.defenderId==="hero"?"hero":"enemy",blunt=isBlunt(strikerOf(hit.attackerId==="hero"?"hero":"enemy",hit.moveId));
    const armoured=hit.reasons.some(r=>r.startsWith("armor:"));
    duel.spilled[id]=duel.wounds[id].hurt(hit.finalDamage/session.state.actors[id]!.maxHp,hit.actualRegionId,now,{blunt,critical:hit.critical});
    // (The blow that kills has broken what it struck, however little was left.)
    if(session.state.actors[id]!.hp<=0&&(!blunt||duel.spilled[id]>0))duel.spilled[id]=Math.max(duel.spilled[id],KILL_SPILL);
    if(hit.finalDamage>0&&!armoured)combatLog.add(now,"effect",id,`${hit.actualRegionId??"body"} spills ${duel.spilled[id].toFixed(2)}, breath back x${duel.wounds[id].breath(now).toFixed(2)}`);
    if(hit.finalDamage>0)duel.efforts[id].hurt(now,hit.finalDamage/session.state.actors[id]!.maxHp,hit.actualRegionId);
  }
  function swingIntent(move:AttackSpec,motion:Motion):EffortIntent{
    if(move.pattern?.kind==="feint")return "feint";
    if(move.intent==="kick"||move.intent==="thrust"||move.intent==="heavy_strike"||move.intent==="counter")return move.intent;
    return motion==="rapid_melee"?"rapid":motion==="heavy_melee"?"heavy_strike":"slash";
  }
  function bindAllowed(){
    const st=session.state;
    return st.phase!=="complete"&&!st.pendingCounter&&!st.pendingProjectile&&
      !duel.plans.hero&&!duel.plans.enemy&&!reeling(fighters.hero.state)&&!reeling(fighters.enemy.state);
  }
  /** Posed weapons are heard from their measured speed (sampleSwings). A kick
   * and the proxy keep the authored cue. */
  const swingsHeard=(p:PendingAttack)=>skinnedActors&&!legacyMotion&&session.catalog.attacks[p.moveId]?.intent!=="kick";
  function sampleSwings(now:number){
    for(const id of ["hero","enemy"] as const){
      const actor=moves.skinned(id==="hero"?hero:enemy);
      const p=session.strike(id),counter=session.state.pendingCounter;
      const move=p&&session.catalog.attacks[p.moveId];
      let key:string|null=null;
      if(!binding.tracking){
        if(counter?.attackerId===id&&now>=counter.impactTick-220&&now<=counter.impactTick+120){
          key="counter/"+counter.impactTick;
        }else if(p&&move?.delivery==="melee_contact"&&move.intent!=="kick"){
          const impact=p.hits[p.hitIndex]?.impactTick??p.impactTick;
          const contest=(session.state.pending?.attackerId===id?duel.sweep:duel.background?.sweep)?.contest;
          const start=Math.max(moves.feintBreakTick(p)??p.startedTick,impact-(move.intent==="heavy_strike"?350:220));
          if(now>=start&&now<=impact+100&&contest!=="blocked"&&contest!=="clashed"&&contest!=="repelled")
            key=p.startedTick+"/"+p.hitIndex+"/"+(contest??"swing");
        }
      }
      const tip=move?.delivery==="melee_contact"||key?actor?.weaponSegment()?.tip??null:null;
      if(tip&&p&&move?.intent==="heavy_strike"){
        const until=(p.hits[p.hitIndex]?.impactTick??p.impactTick)-now;
        if(until>260&&until<=450&&impactDirector.claim([id,p.startedTick,p.hitIndex,"windup"].join("/")))
          effects.glint(id,tip,now);
      }
      const blade=key?actor?.incomingBlade()??null:null,meter=duel.swingMeters[id];
      const thrust=counter?.attackerId===id?counter.damageType==="pierce":move?.intent==="thrust";
      const mps=meter.sample(blade,(id==="hero"?hero:enemy).root.position,thrust,now);
      // A swing is heard as it gets up to speed: most of its clip's strike.
      if(key&&meter.heardAt(key.replace(/\/[a-z]+$/,""),mps,Math.max(3,.6*(actor?.strikeMps()??8))))
        sound.swing(mps,BODY_IMPACT.weapons[weaponSide(id).weapon].massKg);
      effects.pose(id,tip,key,blade,thrust,now,mps,move?.intent==="heavy_strike"||CHARGE_CLIPS.has(actor?.shownNow.clip??"")?1:0);
    }
  }
  function bindFrame(now:number,render:boolean){
    if(!binding.tracking)return;
    const st=session.state,distance=movement.separation(hero.root,enemy.root);
    const valid=bindAllowed();
    binding.tick(now,distance,valid,!st.pending&&!duel.background&&st.phase==="decision");
    if(render&&binding.contest)bindUI.show(binding.contest,now,distance);
  }
  /** Resolve the two active swings once, after both poses have been sampled.
   * A driving weapon still needs its own body sweep to do damage. */
  function clashSwings(now:number):void{
    const other=duel.background?.sweep,p=session.state.pending;
    if(!other||!p||other.contest||duel.sweep.contest||duel.sweep.currentBlade?.now!==now||other.currentBlade?.now!==now)return;
    const q=session.strike(p.defenderId);
    if(!q||q.defenderId!==p.attackerId)return;
    const hit=meetSwings(duel.sweep.currentBlade,other.currentBlade,duel.sweep.previousBlade,other.previousBlade);
    if(!hit)return;
    const a=p.attackerId==="hero"?"hero":"enemy",b=a==="hero"?"enemy":"hero";
    const first=a==="hero"?hero:enemy,second=a==="hero"?enemy:hero;
    session.lockClash();
    // Each weapon's own speed where they meet: the faster one drives through.
    const own=(s:Sweep,local?:THREE.Vector3)=>{
      const from=s.previousBlade,to=s.currentBlade!,dt=from?to.now-from.now:0;
      return from&&local&&dt>0&&dt<=50?pointVelocity(local,from.blade.matrix,to.blade.matrix,dt):null;
    };
    const left=weaponSide(a,p.moveId,driveOf(a,hit.timeMs,own(duel.sweep,hit.localA),hit.normal,hit.localA));
    const right=weaponSide(b,q.moveId,driveOf(b,hit.timeMs,own(other,hit.localB),hit.normal?.clone().negate(),hit.localB));
    [duel.sweep.contest,other.contest]=contestSwings(left,right);
    const reactions=exchangeReaction(hit,second.root.position.clone().sub(first.root.position),
      duel.sweep.contest,swingImpulse(left),swingImpulse(right));
    const recoil=()=>{
      moves.skinned(first)?.repelWeapon(hit.point,reactions[0],false,hit.localA);
      moves.skinned(second)?.repelWeapon(hit.point,reactions[1],false,hit.localB);
    };
    if(duel.sweep.contest==="clashed")binding.offer(now,"clash",hit.relativeMps?.length()??0,recoil);
    else recoil();
    const way=hit.relativeMps??second.root.position.clone().sub(first.root.position),met=Math.max(swingImpulse(left),swingImpulse(right))*WEAPON_WEAR.striker;
    takeWear(a,strikingItem(a),met,now,way.clone().negate(),hit.point);
    takeWear(b,strikingItem(b),met,now,way,hit.point);
    for(const [id,met,own,push] of [[a,swingImpulse(right),swingImpulse(left),way.clone().negate()],[b,swingImpulse(left),swingImpulse(right),way]] as const)
      if(tornOut(met,own,{twoHands:moves.bodyOf(id)?.swinging==="both",swing:true}))
        moves.disarm(id,strikingItem(id),push,`${met.toFixed(0)} against its own ${own.toFixed(0)} N s`,now);
    combatLog.add(now,"contact",a,`weapon clash ${a} ${duel.sweep.contest}, ${b} ${other.contest} at ${hit.timeMs.toFixed(1)} ms (${swingImpulse(left).toFixed(1)} vs ${swingImpulse(right).toFixed(1)} N s, swings x${left.drive!.toFixed(2)} and x${right.drive!.toFixed(2)})`);
    if(impactDirector.claim(blowKey()+"/clash")){
      moves.holdContact(now,swingImpulse(left)>swingImpulse(right)?left.weapon:right.weapon,true,false);
      const direction=hit.relativeMps??hit.normal??second.root.position.clone().sub(first.root.position);
      effects.impact(guardMaterial(hit),hit.point,direction,Math.max(swingImpulse(left),swingImpulse(right))/HARD_CONTACT,now,duel.quality==="low","clash");
      director.impact(.16,.3);
    }
    moves.notice("WEAPON CLASH");
  }
  /** After the pose of the frame: the attacker's blade and the defender's
   * body, inside the blow's contact window. */
  function recordSweep(now: number): void {
    if (!skinnedActors || legacyMotion) return;
    if(!pendingMelee()){sampleCarriedShield(now);sampleArrowGuard(now);return;}
    const pending = session.state.pending!;
    const key = blowKey();
    if(duel.sweep.key!==key)opponentContact.permits.delete(pending.attackerId);
    if (duel.sweep.key !== key) duel.sweep = {key, samples: [], targetAtCommit: null, trackedDeg: 0, line: null, followed: 0, followAt: now};
    const attacker = pending.attackerId === "hero" ? hero : enemy;
    const defender = attacker === hero ? enemy : hero;
    if (!duel.sweep.targetAtCommit && now >= strikeCommitTick()) {
      duel.sweep.targetAtCommit = defender.root.position.clone();
      duel.sweep.followAt = now;
      applyScenario(attacker, defender, now);
    }
    const exec = execOf(attacker, session.catalog.attacks[pending.moveId]!);
    const impact = pending.hits[pending.hitIndex]?.impactTick ?? pending.impactTick;
    const end=impact+exec.contactLateTicks;
    const weaponSwing=session.catalog.attacks[pending.moveId]?.intent!=="kick";
    const start=impact-exec.contactWindowTicks;
    if(now>end&&(!weaponSwing||!duel.sweep.strike||duel.sweep.strike.tick>=end))return;
    const guardWindow=duel.sweep.bodyAt===undefined&&now>=impact-200&&session.activeDefense;
    const choice=guardWindow?chosenDefense():null;
    if(!duel.sweep.contest&&choice?.technique==="weapon_deflect"&&choice.grade!=="miss"&&guardWindow){
      const foot=!weaponSwing&&moves.skinned(attacker)?.kickingFoot();
      const incoming=weaponSwing?moves.skinned(attacker)?.incomingBlade():foot?(duel.sweep.foot??=new KickFrame()).frame(foot):null;
      if(incoming){
        const guard=duel.sweep.guard??=new GuardInterception();
        moves.skinned(defender)?.interceptGuard(guard,incoming,guardWindow.moveId==="shield_guard",now,impact);
      }
    }
    const active=now>=start;
    const thrust=session.catalog.attacks[pending.moveId]?.intent==="thrust";
    if(weaponSwing&&!active&&now>=start-50){
      const prop=moves.skinned(attacker)?.incomingBlade();
      if(prop){
        if(duel.sweep.strike)duel.sweep.earlier=duel.sweep.strike;
        duel.sweep.strike={prop,body:exposedBody(defender),tick:now};
        dodgeCheck()?.sample(duel.sweep.strike,thrust,{start,end});
      }else {delete duel.sweep.strike;delete duel.sweep.earlier;}
    }
    if(!active&&(!duel.sweep.guard?.contact||duel.sweep.contest))return;
    if(active){
      const blade = weaponSwing?moves.skinned(attacker)?.weaponSegment():moves.skinned(attacker)?.kickingFoot();
      if (!blade) return;
      const body=exposedBody(defender);
      duel.sweep.samples.push({tick: Math.round(now), base: v3(blade.base), tip: v3(blade.tip), body});
      if(duel.sweep.bodyAt===undefined){
        if(weaponSwing){
          const prop=moves.skinned(attacker)?.incomingBlade();
          if(!prop){delete duel.sweep.strike;delete duel.sweep.earlier;return;}
          const current={prop,body,tick:now};
          const hit=strikeContact(duel.sweep.strike,current,thrust,{start,end},duel.sweep.earlier);
          if(!hit&&!duel.sweep.knock){const knock=knockContact(duel.sweep.strike,current,thrust,{start,end},duel.sweep.earlier);if(knock)duel.sweep.knock=knock;}
          if(duel.sweep.strike)duel.sweep.earlier=duel.sweep.strike;
          if(hit)duel.sweep.hit=hit;
          duel.sweep.strike=current;
        }
        if(weaponSwing&&duel.sweep.strike)dodgeCheck()?.sample(duel.sweep.strike,thrust,{start,end});
        if(!weaponSwing)dodgeCheck()?.kick(duel.sweep.samples.at(-1)!);
        const bodyHit=weaponSwing?duel.sweep.hit:sweepContact(duel.sweep.samples.slice(-2),undefined,true);
        // A timed guard has the whole contact window to meet the blade: a brush
        // on the arm that brings it there decides nothing before then.
        const shielding=choice?.technique==="weapon_deflect"&&choice.grade!=="miss"&&!!bodyHit?.regionId?.endsWith("_arm")&&now<end;
        if(bodyHit?.contact&&bodyHit.tick!==null&&!shielding)duel.sweep.bodyAt=bodyHit.tick;
      }
    }
    const c=duel.sweep.guard?.contact;
    if(c&&!duel.sweep.contest&&guardWindow&&choice?.grade&&choice.grade!=="miss"&&c.timeMs<=end&&c.timeMs<=(duel.sweep.bodyAt??Infinity)){
      const a=attacker===hero?"hero":"enemy",b=a==="hero"?"enemy":"hero";
      const shield=guardWindow.moveId==="shield_guard";
      const striker=weaponSide(a,pending.moveId,driveOf(a,c.timeMs,c.relativeMps,c.normal,weaponSwing?c.localA:undefined));
      const item=shield?"shield":"main",way=c.relativeMps??defender.root.position.clone().sub(attacker.root.position);
      let contest=contestGuard(striker,weaponSide(b,undefined,1,item),choice.grade,shield,c.alongB);
      // 7c: a guard that breaks stops nothing more.
      if(takeWear(b,item,contest.force*guardShare(choice.grade),now,way,c.point)&&contest.result!=="staggered")contest={...contest,result:"broken_through"};
      if(weaponSwing)takeWear(a,strikingItem(a),contest.force*WEAPON_WEAR.striker,now,way.clone().negate(),c.point);
      duel.sweep.contest=contest.result;
      if(!shield&&tornOut(contest.force,contest.resistance,{twoHands:moves.bodyOf(b)?.swinging==="both",swing:false}))
        moves.disarm(b,"main",way,`${contest.force.toFixed(0)} against ${contest.resistance.toFixed(0)} N s`,now);
      const reactions=exchangeReaction(c,defender.root.position.clone().sub(attacker.root.position),
        contest.result,contest.force,contest.resistance);
      const recoil=()=>{
        if(weaponSwing)moves.skinned(attacker)?.repelWeapon(c.point,reactions[0],false,c.localA);
        else moves.skinned(attacker)?.jolt(reactions[0].direction,reactions[0].torso*12);
        moves.skinned(defender)?.repelWeapon(c.point,reactions[1],shield,c.localB);
      };
      if(weaponSwing&&!shield&&contest.result==="blocked"&&pending.hitIndex===pending.hits.length-1)
        binding.offer(now,"block",c.relativeMps?.length()??0,recoil);
      else recoil();
      if(weaponSwing&&contest.result!=="broken_through"&&contest.result!=="staggered")
        moves.holdContact(now,weaponSide(a).weapon,true,false);
      if(impactDirector.claim(blowKey()+"/guard"))effects.impact(guardMaterial(c),c.point,c.relativeMps??c.normal??defender.root.position.clone().sub(attacker.root.position),
        contest.force/HARD_CONTACT,now,duel.quality==="low",choice.grade==="perfect"?"parry":contest.result==="blocked"?"block":"clash");
      combatLog.add(now,"contact",b,`guard ${c.partA} on ${c.partB} at ${c.timeMs.toFixed(1)} ms: ${contest.result} (${contest.force.toFixed(1)} vs ${contest.resistance.toFixed(1)} N s, swing x${striker.drive!.toFixed(2)})`);
    }
    if(active&&now<=end&&weaponSwing&&duel.background&&!session.activeDefense&&!duel.sweep.contest){
      const weapon=moves.skinned(attacker)?.incomingBlade();
      if(weapon){
        duel.sweep.previousBlade=duel.sweep.currentBlade;
        duel.sweep.currentBlade={now,blade:weapon,bodyAt:duel.sweep.bodyAt??null};
      }
    }
    if (duel.sweep.samples.length > 120) duel.sweep.samples.shift();
  }
  const landedBlow=(by:"hero"|"enemy")=>duel.blowTravel?.by===by&&labNow()-duel.blowTravel.at<300?duel.blowTravel:null;
  /** The verdict for the pending melee blow at its resolution: contact from
   * the blade's sweep, or a miss with its reason. Null: not decided by
   * geometry (a projectile or the legacy view). */
  function meleeVerdict(now: number): {actualRegionId: string | null; contact: boolean; meleeContest?:MeleeContest; missReason?: MeleeMissReason;contactShare?:number;contactType?:DamageType} | "wait" | null {
    if (!skinnedActors || legacyMotion || !pendingMelee()) return null;
    const pending = session.state.pending!;
    const chosen = chosenDefense();
    const guarding=chosen?.technique==="weapon_deflect"&&chosen.grade!=="miss";
    const meleeContest=duel.sweep.key===blowKey()?duel.sweep.contest:undefined;
    if(meleeContest==="clashed"||meleeContest==="repelled"||meleeContest==="deflected"||meleeContest==="blocked")
      return {contact:false,actualRegionId:null,meleeContest};
    const attacker = pending.attackerId === "hero" ? hero : enemy;
    const defender = attacker === hero ? enemy : hero;
    const move = session.catalog.attacks[pending.moveId]!;
    const exec = execOf(attacker, move);
    const who = pending.attackerId === "hero" ? "hero" : "enemy";
    const impactTick = pending.hits[pending.hitIndex]?.impactTick ?? pending.impactTick;
    // A timed but unconnected guard cannot protect a body the blade touched.
    // Wait for a final sample when input lands on the impact tick.
    if(guarding&&!meleeContest&&now<impactTick+exec.contactLateTicks&&duel.sweep.bodyAt===undefined)return "wait";
    const contest=meleeContest??(guarding?"uncovered":undefined);
    const deadline=impactTick+exec.contactLateTicks;
    // Resolution runs before pose sampling. Allow the straddling tick to
    // supply its clipped final segment before declaring a weapon miss.
    if(!duel.sweep.hit&&duel.sweep.key===blowKey()&&duel.sweep.strike&&duel.sweep.strike.tick<deadline&&
      now>=deadline&&now-duel.sweep.strike.tick<=50)return "wait";
    const hit=move.intent==="kick"?resolveBladeSweep(duel.sweep,blowKey(),now,deadline):
      (duel.sweep.key===blowKey()?duel.sweep.hit??(now<deadline?undefined:duel.sweep.hit=duel.sweep.knock):undefined)??(now<deadline?"wait":sweepContact([]));
    if(hit==="wait")return hit;
    if (hit.contact) {
      if(hit.point)duel.impactWorldPoint=new THREE.Vector3().fromArray(hit.point);
      combatLog.add(now, "contact", who, `${pending.moveId} ${duel.sweep.hit?.surface??"foot"} sweep touches ${hit.regionId} (gap ${hit.gapMeters.toFixed(3)} m over ${duel.sweep.samples.length} samples, turned ${duel.sweep.trackedDeg.toFixed(0)} deg and followed ${duel.sweep.followed.toFixed(2)} m after commit, contact ${hit.tick === null ? "?" : Math.round(hit.tick - (pending.hits[pending.hitIndex]?.impactTick ?? pending.impactTick))} ms from impact)`);
      duel.sweepStats.contacts++;
      duel.sweepContactGap = {at: now, gap: hit.gapMeters};
      const motion=duel.sweep.hit?.motion;
      if(motion){
        const {local,velocity,closing,normal,gripRelativeMps,angularSpeed,acceleration}=motion;
        duel.blowTravel={by:who,velocity,drive:driveOf(who,hit.tick??now,closing,normal,local),at:now};
        combatLog.add(now,"contact",who,`at contact ${velocity.length().toFixed(2)} m/s (${gripRelativeMps.toFixed(2)} relative to grip), ${angularSpeed.toFixed(2)} rad/s, ${acceleration?.length().toFixed(1)??"unknown"} m/s², x${duel.blowTravel.drive.toFixed(2)} of its clip`);
      }else{
        const i = Math.max(1, duel.sweep.samples.findIndex(sample => hit.tick !== null && sample.tick >= hit.tick));
        const a = duel.sweep.samples[Math.min(i, duel.sweep.samples.length - 1) - 1], b = duel.sweep.samples[Math.min(i, duel.sweep.samples.length - 1)];
        const velocity=a&&b&&b.tick>a.tick?new THREE.Vector3(b.tip[0]-a.tip[0],b.tip[1]-a.tip[1],b.tip[2]-a.tip[2]).multiplyScalar(1000/(b.tick-a.tick)):null;
        duel.blowTravel=velocity&&{by:who,velocity,drive:driveOf(who,hit.tick??now,velocity),at:now};
      }
      const power=powerOf(who,pending.moveId,hit.regionId,duel.blowTravel?.drive??1,now);
      return {actualRegionId: hit.regionId, contact: true,meleeContest:contest,contactType:power.type,
        contactShare:power.share*(duel.sweep.hit&&duel.sweep.hit===duel.sweep.knock?KNOCK.share:1)};
    }
    const to = defender.root.position.clone().sub(attacker.root.position).setY(0);
    const bearing = THREE.MathUtils.radToDeg(angleBetween(attacker.root.rotation.y, Math.atan2(to.x, to.z)));
    const reason = meleeMissReason({
      evading: chosen?.technique === "dodge"&&dodgeCheck()?.threatened!==false,
      separationMeters: movement.separation(attacker.root, defender.root),
      reachMeters: move.reachMeters,
      bearingDegrees: bearing, arcDegrees: exec.arcDegrees,
      targetMovedMeters: duel.sweep.targetAtCommit ? duel.sweep.targetAtCommit.distanceTo(defender.root.position) : 0,
      ...(duel.lastStrikePlan ? {plannedMeters: duel.lastStrikePlan.stop} : {}),
    });
    const shownNow = moves.skinned(attacker)?.shownNow;
    const blade = moves.skinned(attacker)?.weaponSegment();
    const local = (v: THREE.Vector3) => attacker.root.worldToLocal(v.clone()).toArray().map(x => x.toFixed(2)).join(",");
    combatLog.add(now, "miss", who, `${pending.moveId} misses: ${reason} (clip ${shownNow?.clip ?? "-"}@${shownNow?.clipSeconds.toFixed(3) ?? "-"}s, blade ${blade ? local(blade.base) + " to " + local(blade.tip) : "-"} local, ${Number.isFinite(hit.gapMeters)?hit.gapMeters.toFixed(3)+" m from the body":duel.sweep.strike?"no scoring surface contact":"no blade sample"}, bearing ${bearing.toFixed(0)} deg, sep ${movement.separation(attacker.root, defender.root).toFixed(2)} m, turned ${duel.sweep.trackedDeg.toFixed(0)} deg and followed ${duel.sweep.followed.toFixed(2)} m after commit)`);
    duel.sweepStats.misses[reason] = (duel.sweepStats.misses[reason] ?? 0) + 1;
    return {actualRegionId: null, contact: false, missReason: reason,meleeContest:contest};
  }
  return {hitForce,classifyInterruption,stalkFrame,driveToward,updateBodyRadii,labPerf,trackStrike,styleOf,execOf,
    strikeCommitTick,chosenDefense,pendingMelee,takeWear,exposedBody,beginDodgeCheck,dodgeCheck,
    sampleCarriedShield,defenseGeometry,blowKey,driveOf,weaponSide,powerOf,planEffort,commitEffort,noteWound,
    swingIntent,bindAllowed,swingsHeard,sampleSwings,bindFrame,clashSwings,recordSweep,landedBlow,meleeVerdict};
}
