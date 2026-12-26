import {
  gradeOffense, aimBallisticAt, sampleTrajectory, exposedReach, angleBetween, type MeleeMissReason,
  MELEE_CONTACT_CONFIG, type ProjectileClash, moveEffects, type ReactionResolution, COUNTER_WINDOW_TICKS
} from "@trilok/combat";
import type {AnimatedWarrior} from "../actors/AnimatedWarrior";
import * as THREE from "three";
import {drawnFlight} from "../combat/ArrowFlight";
import {
  threatPressure, holdsVulnerableAimChance, reflexCanAct, flinchLatencyMs, protectiveReflexChance, seesThreat,
  PROTECTIVE_REFLEX
} from "@trilok/combat-ai";
import type {SpatialImpact} from "../combat/CombatHitVolumes";
import {ARCHERY_REACTION} from "../combat/sequences";
import {firstGroundContact} from "../combat/ArrowGround";
import {permitHit} from "../combat/OpponentContact";
import {guardMaterial} from "../effects/CombatEffects";
import {GUARD_FEEL} from "../combat/ImpactFeel";
import {presentationForAttack} from "../combat/attack-presentation";
import {WEAPON_WEAR} from "../combat/WeaponWear";
import {LAB_ARENA} from "../movement/CombatSpacing";
import type {Fight} from "./Fight";
import type {Moves} from "./Moves";
import {
  ARROW_LATE_MS, REFLEX_SLIP, ESCAPE_ROLL, DODGE_SPACING_METERS, DODGE_SPACING_SPEED, DEFENCE_SHOWN_MS,
  SHIELD_ARROW
} from "./tuning";

/** Owner (16 Dec): an arrow is aimed at the body as it is at the release
 * (and where it is going over the flight: `leadShare` of its velocity),
 * at most `maxShiftMeters` from the point chosen at the press. The same
 * for both archers. */
const ARROW_AIM={tracks:true,leadShare:1,maxShiftMeters:2.5,nerveMs:150};

/** What it needs of the rest of the fight. */
export type ProjectilesNeeds=Pick<Moves,
  "applyMoveEffects"|"chestHeight"|"chosenDefense"|"defenceFeedback"|"defenseGeometry"|"dodgeCheck"|
  "dodgingInStride"|"drawRate"|"guardTaken"|"holdContact"|"mobility"|"noteSwingHeight"|"noteWound"|"notice"|
  "perfectDodgeMoment"|"presentConfirmedHit"|"setPhase"|"skinned"|"spacingClass"|"strayRandom"|"takeWear"|
  "updateHud">;
/** Arrows in flight: aim, guard, clash, and how each ends. */
export function createProjectiles(fight:Fight,moves:ProjectilesNeeds){
  const {duel,session,heroStray,movement,aimCursor,enemyHitVolumes,camera,hero,heroSocket,skinnedActors,legacyMotion,
    enemy,heroHitVolumes,archerySkill,combatLog,HERO_NATURE,fighters,clashPoint,projectiles,visualFeedback,
    effects,director,projectileTarget,arenaGround,targetPoint,sound,opponentContact,invariants,defenceShownAt,
    impactDirector}=fight;
  /** The grade a shot's release gets: captured, else (the opponent's beat is
   * already decided) the one its planned let-go will get. */
  function releaseGrade(pending:NonNullable<typeof session.state.pending>):string{
    const planned=pending.attackerId==="enemy"&&pending.offense&&duel.enemyBeat?.key===pending.startedTick+":"+pending.hitIndex?
      gradeOffense(duel.enemyBeat.at-(pending.startedTick+pending.offense.policy.targetOffsetTicks),pending.offense.policy):null;
    return pending.offense?.grade??planned??"none";
  }
  /** The flight a shot wants now, leaving `from` at tick `at`: at the body as
   * it is, leading its motion over the flight (the point chosen at the press,
   * up to a second earlier, missed a moving blade by 0.45-1.18 m: 3 of 10
   * shots). Not a dodge already made against it: that is the dodge's to
   * decide. The body aims the bow along it (aimBows), so nothing about the
   * aim is decided at the release itself. */
  function aimedFlight(pending:NonNullable<typeof session.state.pending>,attacker:AnimatedWarrior,defender:AnimatedWarrior,
    from:THREE.Vector3,at:number,now:number):{flight:ReturnType<typeof aimBallisticAt>;tracked:number}{
    const planned=pending.projectileGeometry!.incoming,release=planned.kind==="ballistic"?planned.startTick:at;
    const key=pending.attackerId+":"+pending.startedTick,marked=heroLoosing(pending);
    if(duel.shotAim?.key!==key)duel.shotAim={key,shift:new THREE.Vector3(),nerve:null,mark:null,point:new THREE.Vector3()};
    // The player's shot goes where its marker is (which follows the
    // opponent), not where it was when let go.
    if(marked&&(!duel.shotAim.mark||moves.chosenDefense()?.technique!=="dodge"))duel.shotAim.mark=markerPoint().add(heroStray);
    const point=duel.shotAim.mark?.clone()??new THREE.Vector3().copy(sampleTrajectory(planned,pending.impactTick).position as THREE.Vector3Like);
    // (Once it dodges, the aim stays where it was, not back at the press's.)
    if(ARROW_AIM.tracks&&duel.arrowTargetAtShot&&moves.chosenDefense()?.technique!=="dodge"){
      const shift=(duel.shotAim.mark?new THREE.Vector3():defender.root.position.clone().sub(duel.arrowTargetAtShot))
        .addScaledVector(movement.velocityOf(defender.root).setY(0),Math.max(0,pending.impactTick-at)/1000*ARROW_AIM.leadShare);
      if(shift.length()>ARROW_AIM.maxShiftMeters)shift.setLength(ARROW_AIM.maxShiftMeters);
      duel.shotAim.shift.copy(shift);
    }
    point.add(duel.shotAim.shift);
    // The archer's nerve goes, or holds, just before it looses: in time for
    // the bow to be seen to move.
    if(!duel.shotAim.nerve&&now>=release-ARROW_AIM.nerveMs)duel.shotAim.nerve=nerveAim(pending,attacker,defender,planned,point,now).clone().sub(point);
    if(duel.shotAim.nerve)point.add(duel.shotAim.nerve);
    duel.shotAim.point.copy(point);
    return {flight:aimBallisticAt(at,{x:from.x,y:from.y,z:from.z},{x:point.x,y:point.y,z:point.z},pending.impactTick,
      planned.kind==="ballistic"?planned.acceleration:{x:0,y:-9.81,z:0}),tracked:duel.shotAim.shift.length()};
  }
  /** The player's aimed shot is let go and its arrow is still on the string. */
  function heroLoosing(pending=session.state.pending):boolean{
    const path=pending?.projectileGeometry?.incoming;
    return pending?.attackerId==="hero"&&path?.kind==="ballistic"&&duel.incomingProjectileId===null&&
      session.catalog.attacks[pending.moveId]?.targeting?.mode==="free_aim";
  }
  /** The marker shows from the draw until the arrow leaves: marker, bow and
   * arrow are one line, as a gun's sight, barrel and bullet are. */
  const markerShown=():boolean=>!!duel.heldDraw||heroLoosing();
  /** The point in the world under the marker. */
  function markerPoint():THREE.Vector3{
    const {x,y}=aimCursor.value;
    return enemyHitVolumes.snapshotCameraAim(camera,x,y,hero.socketWorld(heroSocket),36).toward;
  }
  /** Each archer's bow is brought onto the flight it wants, from the draw on:
   * the shot under way, a countershot's planned flight, or (drawn and held)
   * the player's marker, the opponent's chest. */
  function aimBows(now:number):void{
    if(!skinnedActors||legacyMotion)return;
    for(const id of ["hero","enemy"] as const){
      const [archer,target]=id==="hero"?[hero,enemy]:[enemy,hero],body=moves.skinned(archer);
      if(!body)continue;
      const line=body.drawnArrow;
      if(!line){body.aimArrow(null);continue;}
      const pending=session.state.pending,planned=pending?.projectileGeometry?.incoming;
      let v:{readonly x:number;readonly y:number;readonly z:number}|null=null;
      if(duel.pendingInterceptRelease&&pending?.attackerId!==id){
        const f=duel.pendingInterceptRelease.plan.flight;
        if(f.kind==="ballistic")v=f.velocity;
      }else if(pending&&pending.attackerId===id&&planned?.kind==="ballistic"){
        const at=Math.max(Math.floor(now),planned.startTick);
        if(pending.impactTick-at>=10){
          const f=aimedFlight(pending,archer,target,line.nock,at,now).flight;
          if(f.kind==="ballistic")v=f.velocity;
        }
      }
      if(!v){
        const marked=id==="hero"&&!!duel.heldDraw;
        const chest=marked?markerPoint():(target===hero?heroHitVolumes:enemyHitVolumes).worldCenter("torso",new THREE.Vector3());
        const seconds=line.nock.distanceTo(chest)/drawnFlight(moves.drawRate(id,now)).speedMetersPerSecond;
        // Where it will be by then, and up by what the arrow falls on the way.
        v=chest.sub(line.nock).divideScalar(Math.max(.01,seconds));
        if(!marked)v=new THREE.Vector3().copy(v as THREE.Vector3Like).add(movement.velocityOf(target.root).setY(0));
        v={x:v.x,y:v.y+9.81*seconds/2,z:v.z};
      }
      body.aimArrow(new THREE.Vector3(v.x,v.y,v.z).normalize());
    }
  }
  /** A blade's pressure on an archer (threatPressure; 0 with no blade). */
  function bladePressure(archer:AnimatedWarrior,threat:AnimatedWarrior,distanceMeters=movement.separation(archer.root,threat.root)):number{
    const reach=exposedReach(session.state,session.catalog,threat===hero?"hero":"enemy")?.max;
    return reach===undefined?0:threatPressure(distanceMeters,reach);
  }
  /**
   * At the release: a shot aimed at a vulnerable region holds there only on
   * the archer's nerve (holdsVulnerableAimChance), else it is pulled onto the
   * body's default region. Returns the point to aim at.
   */
  function nerveAim(pending:NonNullable<typeof session.state.pending>,attacker:AnimatedWarrior,defender:AnimatedWarrior,
    planned:NonNullable<NonNullable<typeof session.state.pending>["projectileGeometry"]>["incoming"],aimed:THREE.Vector3,now:number):THREE.Vector3{
    const who=defender===hero?"hero":"enemy",archer=attacker===hero?"hero":"enemy";
    const anatomy=session.state.actors[who]?.anatomyId?session.catalog.anatomies?.[session.state.actors[who]!.anatomyId!]:undefined;
    if(!anatomy)return aimed;
    const volumes=defender===hero?heroHitVolumes:enemyHitVolumes;
    const release=planned.kind==="ballistic"?planned.startTick:planned.segments[0]!.startTick;
    const region=volumes.firstTrajectoryContact(planned,release,pending.impactTick+ARROW_LATE_MS)?.actualRegionId;
    if(!region||(anatomy.regions[region]?.vulnerabilityMultiplier??1)<=1)return aimed;
    const grade=releaseGrade(pending),pressure=bladePressure(attacker,defender),composure=archerySkill(archer);
    const chance=holdsVulnerableAimChance(composure,pressure,grade);
    if(chance>=1||moves.strayRandom()<chance){
      combatLog.add(now,"attack",archer,`holds its aim on the ${region} through a ${grade} release (chance ${chance.toFixed(2)})`);
      return aimed;
    }
    combatLog.add(now,"attack",archer,`a ${grade} release pulls the shot off the ${region} onto the ${anatomy.defaultRegionId} `+
      `(composure ${composure.toFixed(2)}, pressure ${pressure.toFixed(2)}, chance ${chance.toFixed(2)})`);
    return volumes.worldCenter(anatomy.defaultRegionId,new THREE.Vector3());
  }
  const reflexOf=(who:"hero"|"enemy"):number=>who==="hero"?HERO_NATURE.reflex:duel.enemyBrain.profile.reflex??0;
  /** REFLEX_SLIP: once per arrow, leadMs before it arrives (and no earlier
   * than readMs before its release). */
  function reflexFrame(now:number):void{
    const p=session.state.pending;
    const path=p?.projectileGeometry?.incoming;
    if(!p||!path)return;
    const key=p.attackerId+":"+p.startedTick+":"+p.hitIndex;
    if(key===duel.reflexKey)return;
    const release=path.kind==="ballistic"?path.startTick:path.segments[0]!.startTick;
    // Decided when the flinch could start (the release seen), or at once
    // leadMs before impact when there is no time for one (logged).
    const reflex=reflexOf(p.attackerId==="hero"?"enemy":"hero");
    const at=p.impactTick-REFLEX_SLIP.leadMs;
    if(now<(reflexCanAct(reflex,p.impactTick-release)?Math.max(at,release+flinchLatencyMs(reflex)):at))return;
    duel.reflexKey=key;
    protectiveReflex(p,p.attackerId==="hero"?enemy:hero,now);
  }
  /** Where the flight would meet the body as it stands; a region worth
   * protecting may be slipped (protectiveReflexChance). */
  function protectiveReflex(pending:NonNullable<typeof session.state.pending>,defender:AnimatedWarrior,now:number):void{
    const path=pending.projectileGeometry?.incoming;
    const body=moves.skinned(defender);
    if(!path||!body||!skinnedActors||legacyMotion)return;
    const who=defender===hero?"hero":"enemy";
    if(["staggered","floored","down"].includes(fighters[who].state))return;
    const release=path.kind==="ballistic"?path.startTick:path.segments[0]!.startTick;
    const volumes=defender===hero?heroHitVolumes:enemyHitVolumes;
    const meets=volumes.firstTrajectoryContact(path,release,pending.impactTick+ARROW_LATE_MS);
    const region=meets?.actualRegionId;
    const anatomyId=session.state.actors[who]?.anatomyId;
    const vulnerability=region&&anatomyId?session.catalog.anatomies?.[anatomyId]?.regions[region]?.vulnerabilityMultiplier??1:1;
    const grade=releaseGrade(pending);
    const reflex=reflexOf(who);
    const chance=protectiveReflexChance(reflex,vulnerability,grade);
    if(!meets||!region||chance<=0)return;
    duel.reflexStats.aimed++;
    // Only a shot it can see: the archer within its field of view.
    const archer=defender===hero?enemy:hero;
    const toArcher=archer.root.position.clone().sub(defender.root.position);
    const bearing=THREE.MathUtils.radToDeg(angleBetween(defender.root.rotation.y,Math.atan2(toArcher.x,toArcher.z)));
    if(!seesThreat(bearing)){
      combatLog.add(now,"defence",who,`does not see the shot at its ${region} (the archer ${Math.round(Math.abs(bearing))} deg off its facing)`);
      return;
    }
    // A flinch is a reaction to the shot seen leaving: too quick, no flinch.
    const flight=pending.impactTick-release;
    if(!reflexCanAct(reflex,flight)){
      combatLog.add(now,"defence",who,`no time to flinch from the shot at its ${region}: it flies ${Math.round(flight)} ms, `+
        `the flinch needs ${Math.round(flinchLatencyMs(reflex)+PROTECTIVE_REFLEX.outMs)} ms (reflex ${reflex.toFixed(2)})`);
      return;
    }
    const roll=moves.strayRandom();
    if(roll>=chance){
      combatLog.add(now,"defence",who,`does not read the ${grade} shot at its ${region} (reflex ${reflex.toFixed(2)}, chance ${chance.toFixed(2)})`);
      return;
    }
    // Sideways off the flight's line, away from where it would meet the body.
    const from=sampleTrajectory(path,release).position,to=sampleTrajectory(path,pending.impactTick).position;
    const across=new THREE.Vector3(-(to.z-from.z),0,to.x-from.x).normalize();
    const off=meets.impactPoint.clone().sub(defender.root.position).dot(across);
    const away=across.multiplyScalar(off>0?-1:1);
    body.slip({x:away.x,z:away.z},REFLEX_SLIP.slipDeg);
    duel.reflexStats.slipped++;
    // Off balance: no defence for a moment after.
    const steady=now+PROTECTIVE_REFLEX.offBalanceMs*moves.mobility(who).recoveryTime;
    duel.bodyEffects[who].offBalanceUntil=Math.max(duel.bodyEffects[who].offBalanceUntil,steady);
    if(who==="hero")duel.defenceLockUntil=Math.max(duel.defenceLockUntil,steady);
    else duel.enemyDefenceLockUntil=Math.max(duel.enemyDefenceLockUntil,steady);
    combatLog.add(now,"defence",who,`slips the ${grade} shot at its ${region} by reflex (reflex ${reflex.toFixed(2)}, chance ${chance.toFixed(2)}): `+
      `upper body jerks ${REFLEX_SLIP.slipDeg} deg off its line, off balance ${PROTECTIVE_REFLEX.offBalanceMs} ms`);
  }
  function arrowMiss(pending:NonNullable<typeof session.state.pending>,impact:SpatialImpact|null,
    now:number):MeleeMissReason|undefined{
    if(!pending.projectileGeometry||!impact||impact.contact)return undefined;
    const defender=pending.attackerId==="hero"?enemy:hero;
    const moved=duel.arrowTargetAtShot?duel.arrowTargetAtShot.distanceTo(defender.root.position):0;
    const reason:MeleeMissReason=moves.chosenDefense()?.technique==="dodge"&&moves.dodgeCheck()?.threatened!==false?"evaded":
      moved>MELEE_CONTACT_CONFIG.targetMovedMeters?"target_moved":"off_target";
    combatLog.add(now,"miss",pending.attackerId==="hero"?"hero":"enemy",`${pending.moveId} misses: ${reason} `+
      `(target moved ${moved.toFixed(2)} m since the shot, flight ends ${impact.impactPoint.distanceTo(
        defender.root.position.clone().setY(impact.impactPoint.y)).toFixed(2)} m from its centre line)`);
    duel.sweepStats.misses["arrow:"+reason]=(duel.sweepStats.misses["arrow:"+reason]??0)+1;
    return reason;
  }
  /**
   * One authoritative midair clash: two launched arrows meet, one or both
   * shatter, and the SAME survivor mesh continues without a new release clip.
   */
  function playProjectileClash(clash: ProjectileClash, now: number): void {
    const time=clash.clashTick;
    duel.lastClashTick=time;
    const computedPoint=clash.interceptionPlan?.clashPoint;
    if(computedPoint){
      clashPoint.set(computedPoint.x,computedPoint.y,computedPoint.z);
    }else{
      projectiles.position(clash.incomingProjectileId,time,clashPoint);
    }
    projectiles.clash(clash.incomingProjectileId,clash.interceptorProjectileId,
      clash.verdict,clashPoint);
    visualFeedback.emit("intercept",clashPoint,now,0,false);
    effects.impact("snap",clashPoint,new THREE.Vector3(0,1,0),.7,now,duel.quality==="low","block");
    director.impact(.13);
    if (clash.continuation && clash.survivingProjectileId) {
      const continued=clash.continuation;
      const target=continued.defenderId==="hero" ? hero : enemy;
      const hitVolumes=continued.defenderId==="hero" ? heroHitVolumes : enemyHitVolumes;
      target.root.getWorldPosition(projectileTarget);
      projectileTarget.y+=moves.chestHeight(target,1.7);
      // Solved projectile flight continues unchanged, with the SAME object,
      // velocity, gravity and ID. Never redirect to the opponent after clash.
      if(continued.trajectory){
        duel.followthroughAim=null;
      }else{
        duel.followthroughAim=continued.source==="incoming"
          ? duel.shotSnapshot : hitVolumes.snapshot(clashPoint,"torso",36);
        const destination=duel.followthroughAim?.toward ?? projectileTarget;
        projectiles.continue(continued.projectileId,destination,
          time,Math.max(1,continued.impactTick-time));
      }
      moves.setPhase("projectile","counter",now);
      duel.choreography.cancel();
      duel.lastMessage=continued.source==="interceptor"
        ? "CLASH · Interception arrow survived and is continuing toward the attacker!"
        : "CLASH · Incoming arrow survived and is still approaching!";
      moves.notice(continued.source==="interceptor" ? "INTERCEPT SURVIVES · COUNTER!" :
        "INCOMING ARROW SURVIVES",continued.source==="incoming");
    } else {
      // A move can win the clash yet suppress follow-through. Retire the visual
      // survivor rather than leaving a frozen arrow hanging in the world.
      if(clash.survivingProjectileId)projectiles.stop(clash.survivingProjectileId);
      duel.followthroughAim=null;
      moves.setPhase("reaction","reaction",now);
      duel.choreography.start(ARCHERY_REACTION,now);
      duel.lastMessage=clash.verdict==="mutual_destruction"
        ? "CLASH · Both projectiles shattered in midair."
        : "CLASH · Interception won, but this move prohibits follow-through.";
      moves.notice(clash.verdict==="mutual_destruction"
        ? "MID-AIR CLASH · BOTH ARROWS DESTROYED"
        : "PROJECTILE NEUTRALIZED · NO COUNTER");
    }
    moves.updateHud();
  }
  function finishSurvivingProjectile(now:number):void {
    const pending=session.state.pendingProjectile;
    if(!pending || duel.presentation!=="projectile")return;
    const volumes=pending.defenderId==="hero"?heroHitVolumes:enemyHitVolumes;
    const end=Math.min(Math.floor(now),pending.impactTick);
    const met=pending.trajectory && end>=duel.lastClashTick
      ? firstGroundContact(pending.trajectory,duel.lastClashTick,end,arenaGround):null;
    const hit=pending.trajectory && end>=duel.lastClashTick
      ? volumes.firstTrajectoryContact(pending.trajectory,duel.lastClashTick,met?.tick??end)
      : null;
    if(!hit && now<pending.impactTick)return;
    const spatial=hit ?? (met?{actualRegionId:null,contact:false,impactPoint:new THREE.Vector3(met.point.x,met.point.y,met.point.z)}:pending.trajectory
      ? volumes.impactTrajectory(pending.trajectory,duel.lastClashTick,pending.impactTick)
      : duel.followthroughAim?volumes.impact(duel.followthroughAim):null);
    const from=pending.attackerId==="hero"?hero:enemy;
    const to=pending.defenderId==="hero"?hero:enemy;
    const result=session.projectileIfReady(now,{
      projectileId:pending.projectileId,
      distanceAtImpactMeters:movement.separationForHit(from.root,to.root),
      ...(spatial?{
        actualRegionId:spatial.actualRegionId,contact:spatial.contact,
        ...(spatial.contactTick!==undefined?{contactTick:spatial.contactTick}:{})
      }:{contact:false,actualRegionId:null}),
    });
    if(!result)return;
    if(result.outcome.damage>0){
      moves.applyMoveEffects(pending.defenderId as "hero"|"enemy",pending.moveId,
        moveEffects(session.catalog,pending.moveId,result.outcome.breakdown.actualRegionId,result.outcome.damage),now);
      moves.noteWound(result.outcome.breakdown,now);
      moves.presentConfirmedHit(result.outcome.breakdown,spatial,
        pending.projectileId,now);
      moves.notice((pending.source==="interceptor"?"COUNTER HIT · ":"ARROW HIT · ")+
        result.outcome.damage+" DAMAGE");
    }else{
      projectiles.stop(pending.projectileId);
      if(spatial)targetPoint.copy(spatial.impactPoint);
      else{to.root.getWorldPosition(targetPoint);targetPoint.y+=moves.chestHeight(to,1.7);}
      sound.play("miss");
      visualFeedback.emit("miss",targetPoint,now,0,pending.defenderId==="hero");
      moves.notice("SURVIVING PROJECTILE MISSED",true);
    }
    duel.lastMessage="Surviving projectile resolved at its first contact or miss.";
    duel.followthroughAim=null;
    duel.shotSnapshot=null;
    moves.setPhase("reaction","reaction",now);
    duel.choreography.start(ARCHERY_REACTION,now);
  }
  function playOutcome(result: ReactionResolution, now: number, guardPoint?: THREE.Vector3, arrowContact?:ReturnType<typeof moves.defenseGeometry>["contact"],stuck?:ReturnType<typeof moves.defenseGeometry>["stuck"]): void {
    const out = result.outcome;
    moves.noteWound(out.breakdown,now);
    if(duel.sweep.key.startsWith(out.attackerId+"|"+out.breakdown.moveId+"|")&&duel.sweep.key.endsWith("|"+out.hitIndex)){
      const permit=permitHit(duel.sweep.hit,duel.sweep.strike?.prop,out.result,out.damage,out.breakdown.actualRegionId,now);
      if(permit){
        opponentContact.permits.set(out.attackerId,permit);
        combatLog.add(now,"contact",out.attackerId,permit.surface+" penetration allowed on "+permit.region+" for 120 ms");
      }
    }
    combatLog.add(now, "outcome", out.attackerId, `${out.breakdown.moveId} on ${out.defenderId}: ${out.result}` +
      (out.technique ? ` ${out.technique} ${out.grade}` : "") + (out.meleeContest?` ${out.meleeContest}`:"") + ` dmg ${out.damage}; hp hero ${session.state.actors.hero?.hp} ` +
      `enemy ${session.state.actors.enemy?.hp}; sep ${movement.separation(hero.root, enemy.root).toFixed(2)} m`);
    if(out.technique==="dodge"&&out.grade==="perfect"&&out.result==="countered")
      moves.perfectDodgeMoment(out.defenderId as "hero"|"enemy",now,session.catalog.attacks[out.breakdown.moveId]?.delivery==="ranged_projectile");
    if(out.projectileClash){
      playProjectileClash(out.projectileClash,now);
      return;
    }
    if(out.effects?.length)moves.applyMoveEffects(out.defenderId as "hero"|"enemy",out.breakdown.moveId,out.effects,now);
    if(out.technique==="weapon_deflect"){
      const broken=out.meleeContest==="broken_through"||out.meleeContest==="staggered";
      moves.guardTaken(out.defenderId as "hero"|"enemy",out.breakdown.moveId,broken?"partial":out.grade,now);
    }
    if(session.catalog.attacks[out.breakdown.moveId]?.delivery==="melee_contact")
      moves.noteSwingHeight(out.attackerId as "hero"|"enemy",out.defenderId as "hero"|"enemy",now);
    if(session.state.counterWindow?.cause==="unbalanced")
      combatLog.add(now,"counter",session.state.counterWindow.actorId,`may follow up on the unbalanced ${out.defenderId} `+
        `(${session.state.counterWindow.attackId}, ${COUNTER_WINDOW_TICKS.unbalanced} ms)`);
    // Phase 3b: a dodge against a melee blow carries on away from the
    // attacker: an archer reopens its shooting distance, a melee fighter
    // takes a short step out of reach (less far when the blade grazed it).
    if (skinnedActors && !legacyMotion && out.technique === "dodge" && !out.counter &&
        (out.result === "countered" || out.result === "missed" || out.result === "hit") &&
        session.catalog.attacks[out.breakdown.moveId]?.delivery === "melee_contact") {
      const id = out.defenderId as "hero" | "enemy";
      const kind = moves.spacingClass(id) === "ranged" ? "ranged" : "melee";
      const grazed = out.damage > 0;
      const roll = kind === "ranged" && !grazed && ESCAPE_ROLL.rollGrades.includes(out.grade);
      // A dodge made to roll whose roll does not come turns back to the threat.
      if (!roll) {
        duel.rollWay[id] = null;
        if (duel.rollFacing?.id === id && duel.rollFacing.from !== undefined) duel.rollFacing = null;
      }
      duel.afterDodgeSpacing = {id, meters: roll ? ESCAPE_ROLL.meters : DODGE_SPACING_METERS[kind][grazed ? "grazed" : "clean"],
        speed: DODGE_SPACING_SPEED[kind], grazed, notBefore: now, cause: roll ? "roll" : "dodge"};
    }
    {
      const delivery = session.catalog.attacks[out.breakdown.moveId]?.delivery;
      const id = out.defenderId as "hero" | "enemy";
      const missed = out.damage === 0 && !out.counter &&
        (out.result === "missed" || out.result === "out_of_reach" || out.technique === "dodge" && out.result !== "hit");
      if (skinnedActors && !legacyMotion && missed && moves.spacingClass(out.attackerId as "hero" | "enemy") !== moves.spacingClass(id)) {
        if (delivery === "melee_contact" && !out.technique && moves.spacingClass(id) === "ranged")
          duel.afterDodgeSpacing = {id, meters: DODGE_SPACING_METERS.ranged.clean, speed: DODGE_SPACING_SPEED.ranged,
            grazed: false, notBefore: now, cause: "miss"};
        else if (delivery === "ranged_projectile" && moves.spacingClass(id) === "melee" &&
            (!out.technique || out.technique === "dodge"))
          duel.afterMissClose = {id, notBefore: now};
      }
    }
    if (skinnedActors && out.damage > 0 && out.meleeContest!=="blocked") {
      // A melee strike that landed: its weapon must have been at the body.
      const contact = duel.feelContacts[duel.feelContacts.length - 1];
      if (contact && contact.attacker === out.attackerId && now - contact.atMs < 600) {
        // Where the blade touched (the sweep's verdict), not where it was at
        // the impact cue (it touches up to the contact window after it).
        const gap = duel.sweepContactGap && now - duel.sweepContactGap.at < 100 ? duel.sweepContactGap.gap : contact.gapMeters;
        invariants.strikeLanded(out.attackerId, gap, out.damage);
        contact.outcome = {result: out.result, technique: out.technique ?? null,
          grade: out.grade ?? null, damage: out.damage, sepNow: Math.round(movement.separation(hero.root, enemy.root)*100)/100};
      }
    }
    const projectileId=duel.incomingProjectileId;
    duel.incomingProjectileId=null;
    const target = out.defenderId === "hero" ? hero : enemy;
    const isHero = out.defenderId === "hero";
    target.root.getWorldPosition(targetPoint);
    targetPoint.y += moves.chestHeight(target, 1.7);
    if (duel.impactWorldPoint) targetPoint.copy(duel.impactWorldPoint);
    if(out.technique==="weapon_deflect"&&out.grade!=="miss"&&guardPoint)targetPoint.copy(guardPoint);
    if(out.meleeContest==="clashed"||out.meleeContest==="repelled"){
      if(out.meleeContest==="repelled")moves.applyMoveEffects(out.attackerId as "hero"|"enemy",out.breakdown.moveId,[{kind:"off_balance",ms:350}],now);
    } else if(out.meleeContest==="knocked_aside"){
      if(out.damage>0)moves.presentConfirmedHit(out.breakdown,duel.pendingSpatialImpact,projectileId,now,out.interruption);
    } else if (out.result === "out_of_reach" || out.result === "missed") {
      moves.notice(out.result === "out_of_reach" ? "OUT OF REACH" : "MISSED", true);
      sound.play("miss");
    } else if (arrowContact && out.breakdown.reasons.includes("shield_stop") && (!out.technique || out.grade === "miss")) {
      // In the shield's way, with no parry made: the arm takes it.
      moves.guardTaken(isHero?"hero":"enemy",out.breakdown.moveId,"partial",now);
      moves.holdContact(now,"bow",true,false);
      const along=stuck?.velocity??new THREE.Vector3(0,0,1);
      effects.impact(guardMaterial(arrowContact),arrowContact.point,along,.58,now,duel.quality==="low","block");
      moves.skinned(target)?.jolt({x:along.x,z:along.z},GUARD_FEEL.guardDeg);
      visualFeedback.emit("parry",targetPoint,now,0,isHero);
      moves.notice((isHero?"":"ENEMY ")+"SHIELD · BLOCKED");
    } else if (out.technique && out.grade !== "miss" && out.damage===0) {
      const kind = out.technique === "dodge" ? "dodge" :
        out.technique === "projectile_intercept" ? "intercept" : "parry";
      // R4: the defence started at the input keeps playing (restarting it at
      // the strike hid the evade behind a hitch).
      const shownAt = defenceShownAt.get(out.defenderId);
      if ((!skinnedActors || shownAt === undefined || now - shownAt > DEFENCE_SHOWN_MS) && !moves.dodgingInStride(out.defenderId as "hero" | "enemy", now))
        target.play(kind === "dodge" ? "dodge" :
          kind === "intercept" ? "intercept" : "parry");
      defenceShownAt.delete(out.defenderId);
      if (isHero && skinnedActors) {
        const timeline = duel.feelDefences[duel.feelDefences.length - 1];
        if (timeline && timeline.resultAt === undefined) timeline.resultAt = now;
      }
      if (skinnedActors) moves.defenceFeedback(kind, out.grade, target, now);
      director.setShot("counter");
      visualFeedback.emit(kind, targetPoint, now, out.damage, isHero);
      if(arrowContact&&out.technique==="weapon_deflect"&&impactDirector.claim(projectileId+"/guard/"+arrowContact.timeMs)){
        moves.holdContact(now,"bow",true,false);
        effects.impact(guardMaterial(arrowContact),arrowContact.point,arrowContact.relativeMps??arrowContact.normal??new THREE.Vector3(0,1,0),out.grade==="perfect"?.8:.58,now,duel.quality==="low",out.grade==="perfect"?"parry":"block");
      }
      moves.notice((isHero ? "" : "ENEMY ") +
        kind.toUpperCase() + " · " + out.grade.toUpperCase());
      const incoming=session.catalog.attacks[out.breakdown.moveId];
      const guardedFeel=incoming?.delivery==="melee_contact"
        ?presentationForAttack(incoming).feel:null;
      if(guardedFeel && kind==="parry"){
        // A measured contest already recoiled the losing weapon at contact.
        if(skinnedActors&&!legacyMotion&&!out.meleeContest){
          // Physics stage 2: both take it in the arms and torso (a jolt each
          // way), feet planted: it slid the striker 0.3 m and the guard 0.15 m.
          // (7b: the force contest decides who gives ground, with steps.)
          const striker=out.attackerId==="hero"?hero:enemy;
          const s2t=target.root.position.clone().sub(striker.root.position);
          moves.skinned(striker)?.jolt({x:-s2t.x,z:-s2t.z},GUARD_FEEL.recoilDeg);
          moves.skinned(target)?.jolt({x:s2t.x,z:s2t.z},GUARD_FEEL.guardDeg);
        }

        director.impact(guardedFeel.cameraShake*.6,guardedFeel.cameraFocus*.45);
      }
    } else if (out.damage > 0) {
      // A hit cuts a mistimed dodge short: the body stops where the strike
      // caught it (it no longer carries on clear of a blow that landed).
      if (skinnedActors && !legacyMotion && movement.activity(target.root) === "evade") movement.halt(target.root, now);
      moves.presentConfirmedHit(out.breakdown,duel.pendingSpatialImpact,projectileId,now,out.interruption);
      moves.notice((out.breakdown.offenseGrade==="perfect"?"✦ PERFECT RHYTHM · ":
        out.breakdown.offenseGrade==="good"?"GOOD RHYTHM · ":"")+
        (out.breakdown.critical?"PRECISION CRITICAL · ":"")+
        out.damage+" DAMAGE");
    }
    // A dodged or missed arrow flies on and lands in the ground (a real
    // miss: owner, 12 Dec, it vanished mid-air); a parried or intercepted one
    // is stopped by the guard or the clash.
    if(projectileId && out.damage===0){
      const flewOn=out.technique==="dodge"||!out.technique||out.grade==="miss";
      if(stuck&&projectiles.embed(projectileId,stuck.object,stuck.point,stuck.velocity,SHIELD_ARROW.depth))
        moves.takeWear(isHero?"hero":"enemy","shield",WEAPON_WEAR.arrow,now,stuck.velocity,stuck.point);
      else if(out.technique==="weapon_deflect"&&out.grade!=="miss"&&arrowContact?.relativeMps){
        projectiles.knockAside(projectileId,arrowContact.point,arrowContact.relativeMps,arrowContact.normal??arrowContact.relativeMps.clone().negate(),arenaGround);
        combatLog.add(now,"contact",out.defenderId,`knocks the arrow aside with its ${arrowContact.partB}`);
      }
      else if(skinnedActors && flewOn)projectiles.flyOn(projectileId,now,{ground:arenaGround,center:LAB_ARENA.center,radius:LAB_ARENA.radius});
      else projectiles.stop(projectileId);
    }
    defenceShownAt.delete(out.defenderId);
    duel.impactWorldPoint = null;
    if(out.meleeContest==="broken_through"||out.meleeContest==="staggered")moves.notice("GUARD BROKEN");
    if(out.meleeContest==="knocked_aside")moves.notice("GUARD KNOCKED ASIDE");
    const trace = out.breakdown.reasons;
    const mitigation = trace.some(reason => reason.startsWith("armor:"))
      ? " · ARMOR" : "";
    duel.lastMessage = out.damage + " damage" + mitigation + ". " +
      (session.state.phase === "complete" ? "Encounter complete." :
       out.attackerId === "hero" ? "Continue if you have actions." : "Recover and respond.");
    moves.updateHud();
  }
  return {aimedFlight,heroLoosing,markerShown,markerPoint,aimBows,bladePressure,reflexFrame,arrowMiss,
    finishSurvivingProjectile,playOutcome};
}
