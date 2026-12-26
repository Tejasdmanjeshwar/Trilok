import type {AnimatedWarrior} from "../actors/AnimatedWarrior";
import * as THREE from "three";
import {defaultDrawOffset, drawnFlight, arrowReleaseMs, ARROW_FLIGHT_CONFIG} from "../combat/ArrowFlight";
import {
  type ProjectileAttackGeometry, aimBallisticAt, type AttackSpec, fairHitOffsets, exposedReach
} from "@trilok/combat";
import {retimePresentation} from "../combat/attack-presentation";
import {LAB_CLIPS} from "../actors/SkinnedWarriorMotions";
import {archeryAttackFor, archeryAttackAt} from "../combat/sequences";
import {MOVING_SHOT, movingShot, shotPlan, underDrawSpread} from "../combat/ShotTiming";
import {PURSUIT, composureShortfall, COMPOSURE_UNDER_THREAT} from "@trilok/combat-ai";
import {turnTimeMs} from "../movement/FighterBody";
import {woundStray} from "../combat/BodyCondition";
import type {Fight} from "./Fight";
import type {Moves} from "./Moves";

/** Phase 6b: from full draw to the arrow leaving (the release clip's lead, ms). */
const RELEASE_LEAD_MS=Math.round((LAB_CLIPS["archer-bow-shot-release"]!.strikes[0]??.25)*1000);
/** Within this the aim solve's spine turn takes up the rest (deg). */
const SHOT_FACE_ALLOWANCE_DEG=15;
/** A shot loosed before the body has finished turning to it strays by this
 * much per degree still to turn (m/deg): 40 deg short, 0.4 m. */
const SHOT_FACE_STRAY={metersPerDeg:.01};

/** What it needs of the rest of the fight. */
export type ShotsNeeds=Pick<Moves,
  "bladePressure"|"chestHeight"|"conditionOf"|"considerPress"|"drawPace"|"drawRate"|"drawsFirst"|"escape">;
/** Setting up a shot: from where, at what, with how much of the draw. */
export function createShots(fight:Fight,moves:ShotsNeeds){
  const {duel,drawOffsets,hero,heroHitVolumes,enemyHitVolumes,skinnedActors,legacyMotion,movement,session,archerySkill,
    enemy,combatLog,heroStray,projectiles,sound}=fight;
  /** The archer's frame toward a target: ahead (flat), up, its left. */
  function archerFrame(attacker:AnimatedWarrior,toward:THREE.Vector3):{ahead:THREE.Vector3;left:THREE.Vector3}{
    const ahead=toward.clone().sub(attacker.root.position).setY(0);
    if(ahead.lengthSq()<1e-6)ahead.set(0,0,1);
    ahead.normalize();
    return {ahead,left:new THREE.Vector3(ahead.z,0,-ahead.x)};
  }
  /** Where the arrow will leave: the bow hand at full draw (predicted at the
   * shot's start, when the hand may still be low at the quiver). */
  function drawOrigin(attacker:AnimatedWarrior,toward:THREE.Vector3,
    /** Phase 6b: where the archer will stand at the release (on the move). */
    root:THREE.Vector3=attacker.root.position):THREE.Vector3{
    const o=drawOffsets.get(attacker)??defaultDrawOffset(moves.chestHeight(attacker,1.7)/.62);
    const {ahead,left}=archerFrame(attacker,toward);
    return root.clone().setY(root.y+o.up)
      .addScaledVector(ahead,o.ahead).addScaledVector(left,o.side);
  }
  /** One immutable snapshot shared by the reaction planner, renderer and hit test. */
  function projectileGeometry(
    attacker:AnimatedWarrior, defender:AnimatedWarrior,
    startTick:number,destination:THREE.Vector3,impactMs:number,
    /** Phase 6b: the earliest the arrow can leave (ms; a drawn bow, a quick draw). */
    earliestReleaseMs:number,flightConfig:ReturnType<typeof drawnFlight>,
  ):ProjectileAttackGeometry {
    const attackerHit=attacker===hero?heroHitVolumes:enemyHitVolumes;
    // Phase 3b (ArrowFlight): from the bow hand at the planned draw speed:
    // the archer looses by the flight's time before the impact. Phase 6b:
    // from where it will stand then (an archer loosing on the move).
    const flight={...flightConfig,earliestReleaseMs};
    const skinnedShot=skinnedActors&&!legacyMotion;
    const roughRelease=arrowReleaseMs(drawOrigin(attacker,destination).distanceTo(destination),impactMs,flight);
    const origin=skinnedShot?drawOrigin(attacker,destination,movement.positionAt(attacker.root,startTick+roughRelease)):attacker.socketWorld(new THREE.Vector3());
    // Every rig must release before its actual contact tick. A drawn shot
    // can land before the default clip's 715 ms release.
    const releaseMs=arrowReleaseMs(origin.distanceTo(destination),impactMs,flight);
    duel.shotReleaseMs=releaseMs;
    const stationaryTarget=attackerHit.worldCenter("torso",new THREE.Vector3());
    const plain=(v:THREE.Vector3)=>({x:v.x,y:v.y,z:v.z});
    return {
      incoming:aimBallisticAt(startTick+Math.round(releaseMs),plain(origin),plain(destination),
        startTick+impactMs,{x:0,y:-9.81,z:0}),
      defenderLaunchOrigin:plain(defender.socketWorld(new THREE.Vector3())),
      attackerPosition:{
        kind:"ballistic",startTick,
        origin:plain(stationaryTarget),
        velocity:{x:0,y:0,z:0},
        acceleration:{x:0,y:0,z:0},
      },
    };
  }
  /** The shot's presentation with its release where the flight needs it. */
  function withShotRelease<T extends Parameters<typeof retimePresentation>[0]>(plan:T,move:AttackSpec):T{
    if(move.delivery!=="ranged_projectile"||duel.shotReleaseMs===null)return plan;
    // Phase 6b: at the shot's own hit time (a drawn bow, a quick draw).
    const pending=session.state.pending;
    const timed=pending?retimePresentation(plan,pending.hits.map(h=>h.impactTick-pending.startedTick)) as T:plan;
    // The follow-through after the release plays out within the shot.
    const release=LAB_CLIPS["archer-bow-shot-release"]!;
    return {...timed,sequence:archeryAttackFor(duel.shotReleaseMs,(release.durationSeconds-(release.strikes[0]??0))*1000,timed.sequence)};
  }
  /** Phase 6b: an archer skilled enough to loose on the move makes its room
   * and shoots at once (its step carries the shot); true when it did. */
  function shootsWhileEscaping(id:"hero"|"enemy",now:number):boolean{
    if(!skinnedActors||legacyMotion||archerySkill(id)<MOVING_SHOT.minSkill)return false;
    const [actor,threat]=id==="hero"?[hero,enemy]:[enemy,hero];
    moves.escape(actor,threat,now);
    combatLog.add(now,"move",id,"makes room as it shoots (archery on the move)");
    return true;
  }
  const strayRandom=():number=>{duel.strayState^=duel.strayState<<13;duel.strayState^=duel.strayState>>>17;duel.strayState^=duel.strayState<<5;return (duel.strayState>>>0)/4294967296;};
  /**
   * Phase 6b: a shot as this archer can loose it now. On the move by its skill
   * (MOVING_SHOT: it keeps its step at its pace, or plants its feet first),
   * from a drawn bow at once (shotPlan), within the rules' fair bounds, its
   * arrow straying by its haste (the move's own spread and its pace). Call
   * before the bow is loosed. The same for the player and the opponent.
   */
  /** How far (deg) a body faces off the point `at`, on the ground. */
  function facingOffDeg(actor:AnimatedWarrior,at:THREE.Vector3):number{
    const to=at.clone().sub(actor.root.position);
    if(to.x*to.x+to.z*to.z<1e-6)return 0;
    const d=Math.atan2(to.x,to.z)-actor.root.rotation.y;
    return Math.abs(THREE.MathUtils.radToDeg(Math.atan2(Math.sin(d),Math.cos(d))));
  }
  function prepareShot(attacker:AnimatedWarrior,defender:AnimatedWarrior,move:AttackSpec,now:number,aimAt?:THREE.Vector3,
    /** C6.6 strike gesture: a draw held and let go, and how much was drawn. */
    letGoShare?:number):
    {geometry:ProjectileAttackGeometry;hitOffsets:number[];beatMs:number;shownMs:number}{
    const id=attacker===hero?"hero":"enemy";
    // A blade near the archer may charge its draw (PURSUIT).
    moves.considerPress(id==="hero"?"enemy":"hero","charges the draw",now,PURSUIT.chargeWithinMeters);
    const kind=movement.activity(attacker.root);
    const speed=movement.paceOf(attacker.root);
    const walking=kind==="step"||kind==="retreat"||kind==="approach";
    const moving=movingShot(archerySkill(id),walking?speed:0);
    const destination=movement.destination(attacker.root);
    if(moving.onTheMove&&destination){
      const left=destination.distanceTo(attacker.root.position);
      if(left>.05&&speed>moving.paceMps)movement.stepTo(attacker.root,destination,now,Math.max(120,left/moving.paceMps*1000));
    }else if(walking)movement.halt(attacker.root,now);
    const target=aimAt?.clone()??(defender===hero?heroHitVolumes:enemyHitVolumes).worldCenter("torso",new THREE.Vector3());
    const authoredRelease=archeryAttackAt(move.impactOffsetTicks).cues.find(c=>c.type==="bow_release")!.atMs;
    const rate=moves.drawRate(id,now);
    // (Snapped off undrawn, a tired, hurt or unskilled archer's shot is weaker and strays.)
    const snapped=letGoShare===undefined&&!moves.drawsFirst(move)&&duel.bowReady[id].state(now)!=="drawn"?Math.min(1,moves.drawPace(id,now)):undefined;
    const flight=drawnFlight(rate,letGoShare??snapped);
    const pace=moves.drawPace(id,now),readyIn=duel.bowReady[id].readyInMs(now,pace);
    // Owner (16 Dec): the body turns to what it shoots first (at its rate);
    // the aim solve only fine-tunes the spine.
    const faceDeg=facingOffDeg(attacker,target);
    const faceLimits=movement.limitsOf(attacker.root);
    const faceInMs=turnTimeMs(THREE.MathUtils.degToRad(Math.max(0,faceDeg-SHOT_FACE_ALLOWANCE_DEG)),faceLimits.turnRadPerSecond,faceLimits.turnAccelRadPerSecond2);
    const plan=shotPlan({authoredImpactMs:move.impactOffsetTicks,authoredReleaseMs:authoredRelease,readyInMs:readyIn,
      releaseLeadMs:RELEASE_LEAD_MS,distanceMeters:drawOrigin(attacker,target).distanceTo(target),letGo:letGoShare!==undefined,nockInMs:duel.bowReady[id].nockInMs(now),faceInMs},flight);
    if(faceDeg>SHOT_FACE_ALLOWANCE_DEG)combatLog.add(now,"attack",id,`turns ${faceDeg.toFixed(0)} deg to face its target before it looses (${Math.round(faceInMs)} ms at its body's rate)`);
    // The draw is the warning: an arrow already drawn leaves as it is let go
    // (owner, 25 Dec: it waited up to half a second after the release).
    const shownMs=Math.floor(duel.bowReady[id].shownMs(now));
    const impact=fairHitOffsets(session.state,{defenderId:defender===hero?"hero":"enemy",moveId:move.id,shownTicks:shownMs},session.catalog,[plan.impactMs])[0]!;
    // The fair window is the rule: when it closes before the body has turned
    // (a 143 deg turn out of a roll), the arrow leaves at the window's latest
    // and the turn still left strays it (SHOT_FACE_STRAY), same for both sides.
    const latestRelease=impact-ARROW_FLIGHT_CONFIG.minFlightMs;
    const unturnedDeg=plan.releaseMs>latestRelease&&faceInMs>0?
      Math.max(0,faceDeg-SHOT_FACE_ALLOWANCE_DEG)*Math.min(1,(plan.releaseMs-latestRelease)/faceInMs):0;
    if(unturnedDeg>0)combatLog.add(now,"attack",id,`looses before it has turned: ${unturnedDeg.toFixed(0)} deg still to turn when its window closes (strays ${(unturnedDeg*SHOT_FACE_STRAY.metersPerDeg).toFixed(2)} m)`);
    // A hurried shot strays: a point within the spread, across the line.
    // Composure under threat: a blade closing on the archer presses its shot
    // (where the blade will be at the release); a shortfall strays it.
    const defenderId=defender===hero?"hero":"enemy";
    const threatReach=exposedReach(session.state,session.catalog,defenderId)?.max;
    const closing=movement.activity(defender.root)==="approach"?movement.paceOf(defender.root):0;
    const atRelease=movement.separation(attacker.root,defender.root)-closing*plan.releaseMs/1000;
    const pressure=moves.bladePressure(attacker,defender,atRelease);
    // Owner (16 Dec): a shot that needs range and a steady stance (the
    // recovery shot) strays more under pressure and on the move.
    const steadiness=move.steadiness??1;
    const pressed=composureShortfall(archerySkill(id),pressure)*COMPOSURE_UNDER_THREAT.strayMeters*steadiness;
    const hurtStray=woundStray(moves.conditionOf(id));
    const spread=(move.targeting?.spreadMeters??0)+moving.spreadMeters*steadiness+underDrawSpread(letGoShare??snapped??1)+pressed+hurtStray+unturnedDeg*SHOT_FACE_STRAY.metersPerDeg;
    const aimed=target.clone();
    if(spread>0){
      const line=target.clone().sub(attacker.root.position).setY(0).normalize();
      const across=new THREE.Vector3(-line.z,0,line.x);
      const r=spread*Math.sqrt(strayRandom()),a=strayRandom()*Math.PI*2;
      target.addScaledVector(across,r*Math.cos(a)).setY(target.y+r*Math.sin(a));
    }
    if(id==="hero")heroStray.copy(target).sub(aimed);
    const geometry=projectileGeometry(attacker,defender,Math.floor(now),target,impact,Math.min(plan.releaseMs,latestRelease),flight);
    combatLog.add(now,"attack",id,`shot: bow ${duel.bowReady[id].state(now)} (drawn in ${Math.round(readyIn)} ms, nominal ${flight.speedMetersPerSecond.toFixed(1)} m/s), release +${Math.round(duel.shotReleaseMs??0)} ms, `+
      `hits +${impact} ms (authored +${move.impactOffsetTicks}); ${moving.onTheMove?`on the move at ${moving.paceMps.toFixed(1)} m/s`:walking&&speed>.05?"plants its feet":kind?`from its ${kind}`:"standing"}`+
      (pressure>0?`; a blade within ${atRelease.toFixed(1)} m (reach ${threatReach!.toFixed(1)}): pressure ${pressure.toFixed(2)}, composure ${archerySkill(id).toFixed(2)}`+
        (pressed>0?`, hurried +${pressed.toFixed(2)} m`:", holds its nerve"):"")+
      (spread>0?`; strays up to ${spread.toFixed(2)} m`+(hurtStray>0?` (wounds ${hurtStray.toFixed(2)})`:""):"")+(steadiness!==1&&(pressed>0||moving.spreadMeters>0)?` (needs a steady stance: x${steadiness} under pressure or on the move)`:""));
    // The shot's beat is its release: the one tell a player learns to time.
    return {geometry,hitOffsets:[impact],beatMs:Math.round(duel.shotReleaseMs??plan.releaseMs),shownMs};
  }
  function releaseScheduledInterception(now:number):void {
    const pending=duel.pendingInterceptRelease;
    if(!pending||now<pending.plan.releaseTick)return;
    duel.pendingInterceptRelease=null;
    projectiles.launchTrajectory(pending.id,pending.plan.flight,now);
    sound.play("release");
  }
  return {archerFrame,withShotRelease,shootsWhileEscaping,strayRandom,facingOffDeg,prepareShot,
    releaseScheduledInterception};
}
