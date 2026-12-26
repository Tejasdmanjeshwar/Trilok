import * as THREE from "three";
import {type DamageBreakdown, type ReactionResolution, effectsForAttack, sampleTrajectory} from "@trilok/combat";
import {type SpatialImpact, CombatHitVolumes} from "../combat/CombatHitVolumes";
import {bodyMaterial} from "../effects/CombatEffects";
import {isBlunt, type Striker} from "../combat/BlowPower";
import {blowDirection, type Flat, angleDeg} from "../combat/HitDirection";
import {
  HIT_FLASH, RANGED_FEEL_SHARE, CAMERA_PUNCH, ARMOUR_RECOIL, IMPACT_SLOWMO, IMPACT_FEEL
} from "../combat/ImpactFeel";
import {labSlowMotion} from "../core/LabClock";
import {STEP_ROOM_SHARE} from "../combat/BodyImpact";
import {reactionTimeline} from "../combat/ActionTimeline";
import {presentationForAttack} from "../combat/attack-presentation";
import {DISARM} from "../actors/WeaponCarry";
import type {ImpactVisualContext} from "../feedback/ImpactEffectDirector";
import {firstGroundContact} from "../combat/ArrowGround";
import type {Fight, Id} from "./Fight";
import type {Moves} from "./Moves";
import {DEAD_WEIGHT, OUTSKIRTS, DODGE_EDGE_METERS, LYING_JOLT_DEG, STEP_REACTION_ID, ARROW_LATE_MS} from "./tuning";

/** What it needs of the rest of the fight. */
export type BlowsNeeds=Pick<Moves,
  "blowShove"|"bodyOf"|"bowEquipped"|"breakDraw"|"chestHeight"|"conditionOf"|"disarm"|"fighterEvent"|"fsm"|
  "handsOf"|"hitForce"|"hitsStone"|"holdContact"|"knockedDown"|"landedBlow"|"markWound"|"mayFall"|"rayToCircle"|
  "sampleCarriedShield"|"skinned"|"startPaired"|"strikeCancel"|"weaponSide">;
/** What a confirmed blow shows and does to the one it hits. */
export function createBlows(fight:Fight,moves:BlowsNeeds){
  const {duel,hero,enemy,movement,combatLog,session,impactDirector,runtimeGuard,targetPoint,visualFeedback,director,
    sound,skinnedActors,heroHitVolumes,enemyHitVolumes,surfaceMarks,reduceMotion,effects,legacyMotion,slowmoOff,
    projectiles,arenaGround}=fight;
  /** Dead: it goes on with the speed it has (`had`, m/s), and only the ground
   * stops it. */
  function fallsDead(id:Id,had:THREE.Vector3,now:number,how:string):void{
    const target=id==="hero"?hero:enemy;
    if(had.length()>.2)movement.carry(target.root,had,now,DEAD_WEIGHT.ms,had.length()*DEAD_WEIGHT.seconds,DEAD_WEIGHT.profile);
    moves.fighterEvent(target,"defeat",now);
    target.play("defeat");
    const death=moves.skinned(target)?.lastDeath;
    combatLog.add(now,"fighter",id,"falls "+how+(death?
      ` (${death.clip}: struck ${death.push.z>0?"from behind":"from the front"} in the ${death.region??"body"}, ${death.weight??"light"})`:""));
  }
  /** One contact event controls presentation. Authors select effects by ID. */
  function presentConfirmedHit(
    breakdown:DamageBreakdown,
    spatial:SpatialImpact|null,
    projectileId:string|null,
    now:number,
    interruption?:ReactionResolution["outcome"]["interruption"],
  ):void {
    const eventId=[breakdown.attackerId,projectileId??duel.sweep.key,breakdown.hitId,session.state.turn,"body"].join("/");
    if(!impactDirector.claim(eventId))return;
    const isHero=breakdown.defenderId==="hero";
    if(isHero && breakdown.finalDamage>0){
      // A bow's hold outlives the blow: still held, it draws again once the body is free.
      if(duel.evadeWish?.late)duel.evadeWish=null;
      if(duel.controls){duel.preparing=moves.bowEquipped("hero")&&duel.preparing!==null?now:null;duel.follow=null;duel.lastCut=""}
      if(duel.heldDraw)moves.strikeCancel("hit");
    }
    runtimeGuard.record(now,"damage",breakdown.moveId+" / "+breakdown.defenderId+
      " / "+breakdown.finalDamage+" / "+(breakdown.actualRegionId??"none"));
    const target=isHero?hero:enemy;
    if(spatial)targetPoint.copy(spatial.impactPoint);
    else{
      target.root.getWorldPosition(targetPoint);
      targetPoint.y+=moves.chestHeight(target,1.65);
    }
    if(breakdown.attackerId==="hero" && breakdown.offenseGrade && breakdown.offenseGrade!=="miss")
      runtimeGuard.record(now,"rhythm-hit",breakdown.offenseGrade+" x"+breakdown.offenseMultiplier);
    const kind=breakdown.critical?"critical":
      breakdown.reasons.some(reason=>reason.startsWith("armor:"))?"armor":
      breakdown.reasons.includes("weak_point")?"weakpoint":"hit";
    visualFeedback.emit(kind,targetPoint,now,breakdown.finalDamage,isHero);
    const region=breakdown.actualRegionId;
    // Hit-stun and super-armour (combat/HitReactions): the blow's weight
    // decides flinch, hit or stagger; an armoured boss keeps its footing.
    // Phase 4: a blow carried out of a run lands harder (the same for both
    // fighters): a heavy hit from RUN_UP_CONFIG.heavyAboveMps, unless the
    // target's super-armour holds it to a flinch.
    const attackerBody=breakdown.attackerId==="hero"?hero:enemy;
    const {weight:forceWeight,momentum}=moves.hitForce(breakdown,target,attackerBody);
    const weight=interruption?.weight??forceWeight;
    if(interruption)combatLog.add(now,"reaction",isHero?"hero":"enemy",
      `${interruption.moveId} ${interruption.result} on ${breakdown.moveId} (${weight})`);
    if(breakdown.finalDamage>0)moves.breakDraw(isHero?"hero":"enemy",now,weight);
    // Hit in a dodge (owner, 24 Dec: a roll cut to a standing hurt pose in one
    // frame): a light blow is shown over the dodge, which plays on; a heavy one
    // staggers a body on its feet at once, one in the air as it lands, and breaks
    // a roll into a tumble (combat/Knockdown).
    const dodgeBody=(session.state.actors[breakdown.defenderId]?.hp??1)>0?moves.skinned(target)?.dodgeBody??null:null;
    // On the ground already, a blow jolts it where it lies: the fall and the
    // getting up go on.
    const lies=moves.fsm(target).state==="floored"&&(session.state.actors[breakdown.defenderId]?.hp??1)>0;
    const rides=dodgeBody!==null&&(weight!=="heavy"||dodgeBody==="in_air"||
      dodgeBody==="rolling"&&!moves.mayFall(isHero?"hero":"enemy"));
    moves.skinned(target)?.hitWeight(rides?"flinch":weight);
    // Phase 6: the blow's direction (the blade's travel or the arrow's
    // flight, swung off the line between the fighters): the reaction clip,
    // the torso's kick and the knockback follow it.
    const melee=session.catalog.attacks[breakdown.moveId]?.delivery==="melee_contact";
    const landed=melee?moves.landedBlow(breakdown.attackerId==="hero"?"hero":"enemy"):null;
    const travel=melee?landed?.velocity??null:
      spatial?.velocity&&spatial.velocity.lengthSq()>1e-6?spatial.velocity:null;
    const kicked=session.catalog.attacks[breakdown.moveId]?.intent==="kick";
    const weapon=!melee?"bow":kicked?"kick":moves.weaponSide(breakdown.attackerId==="hero"?"hero":"enemy").weapon;
    if(weight!=="flinch"||breakdown.critical)moves.holdContact(now,weapon,false,weight==="heavy"||breakdown.critical);
    director.accent(weapon.endsWith("-axe"),!melee&&breakdown.critical);
    const material=bodyMaterial(weapon,!melee,breakdown.reasons.some(r=>r.startsWith("armor:")));
    if(weapon.endsWith("-axe"))sound.chop();
    const mark=skinnedActors?moves.markWound(target,breakdown,weapon,targetPoint,travel?new THREE.Vector3(travel.x,travel.y,travel.z):null,projectileId,now):null;
    if(!skinnedActors&&material==="cut"&&region&&travel){
      const surface=(isHero?heroHitVolumes:enemyHitVolumes).surfaceAt(region,targetPoint);
      if(surface)surfaceMarks.add("slash",{...surface,tangent:new THREE.Vector3(travel.x,travel.y,travel.z)});
    }
    if(!reduceMotion&&weight==="heavy"&&weapon!=="kick"&&isBlunt(weapon as Striker)){
      try{
        const pad=navigator.getGamepads?.().find(p=>p?.connected&&p.vibrationActuator);
        void pad?.vibrationActuator.playEffect("dual-rumble",{duration:95,strongMagnitude:.65,weakMagnitude:.25}).catch(()=>{});
      }catch{/* A sandboxed page can deny Gamepad access. */}
    }
    effects.impact(material,targetPoint,travel?new THREE.Vector3(travel.x,travel.y,travel.z):
      target.root.position.clone().sub(attackerBody.root.position),(weight==="heavy"?1:.64)*(landed?.drive??1),now,duel.quality==="low",weight==="heavy"&&melee?"heavy":"hit");
    const blow=skinnedActors&&!legacyMotion?blowDirection({x:attackerBody.root.position.x,z:attackerBody.root.position.z},
      {x:target.root.position.x,z:target.root.position.z},travel?{x:travel.x,z:travel.z}:null):null;
    if(blow)moves.skinned(target)?.hitFrom(blow,region);
    // Deep enough, its blade may stay in the wound: both are held by it then.
    const holds=mark&&melee&&!kicked&&!rides&&!lies&&weight!=="flinch"&&interruption?.result!=="continued"&&
      moves.startPaired(breakdown,mark,travel?new THREE.Vector3(travel.x,travel.y,travel.z):new THREE.Vector3(),now);
    if(skinnedActors&&!legacyMotion){

      // Phase 6: the struck body glows; the camera is jolted along the blow.
      const flash=HIT_FLASH.strength[weight]*(breakdown.critical?1.25:1);
      if(!reduceMotion)moves.skinned(target)?.flash(flash);
      const share=melee?1:RANGED_FEEL_SHARE;
      const punch=CAMERA_PUNCH.meters[weight]*share*(breakdown.critical?1.3:1);
      if(blow)director.punch(blow,punch,CAMERA_PUNCH.decay);
      // A blade landing on armour bounces: the attacker is shoved back, its
      // torso jolted (the same for both fighters).
      const armoured=melee&&breakdown.reasons.some(r=>r.startsWith("armor:"));
      if(armoured){
        const back={x:attackerBody.root.position.x-target.root.position.x,z:attackerBody.root.position.z-target.root.position.z};
        // Physics stage 2: the bounce is in the arms and torso; the feet
        // stay where they are (it slid the attacker 0.18 m in 0.2 s before).
        moves.skinned(attackerBody)?.jolt(back,ARMOUR_RECOIL.deg);
      }
      combatLog.add(now,"reaction",isHero?"hero":"enemy",`impact: flash ${flash.toFixed(2)}, sound ${weight} ${material}`+
        (blow?`, camera punch ${punch.toFixed(3)} m along the blow`:"")+(armoured?`, the ${breakdown.attackerId}'s ${kicked?"kick":"blade"} bounces off armour (its torso jolted ${ARMOUR_RECOIL.deg} deg)`:""));
      // A finishing blow slows the fight for a moment (game time).
      const defenderHp=session.state.actors[breakdown.defenderId]?.hp;
      if(!slowmoOff&&!holds&&defenderHp!==undefined&&defenderHp<=0){
        const c=IMPACT_SLOWMO.finishingBlow;
        labSlowMotion(c.scale,c.ms+110,c.easeMs,110);
        combatLog.add(now,"camera",breakdown.attackerId,`finishing blow slow motion x${c.scale} for ${c.ms} ms of game time`);
      }
    }
    duel.lastHitWeight = {who: target === hero ? "hero" : "enemy", weight, moveId: breakdown.moveId};
    // Physics stage 2: the blow as an impulse on the struck body's mass and
    // balance (combat/BodyImpact). Absorbed: the reaction plays in place, the
    // feet planted. Over the absorb limit: the stepping reaction, its own feet
    // carrying the body back. Super-armour (a flinch) keeps its footing.
    const shove=skinnedActors&&!legacyMotion?moves.blowShove(breakdown,attackerBody,target,forceWeight,momentum):null;
    const lethal=!holds&&skinnedActors&&!legacyMotion&&(session.state.actors[breakdown.defenderId]?.hp??1)<=0;
    // Before the blow stops it: a fall carries the speed the body has.
    const fall=weight==="heavy"&&!holds&&!lethal&&!rides&&!lies&&interruption?.result!=="continued"?
      moves.knockedDown(target,blow,region,dodgeBody==="rolling",shove?.impact):null;
    // A blow stops what the struck body was doing on its feet (a run, a
    // step): it brakes from the speed it has (before, the knockback replaced
    // the move; taken on planted feet, a charge ran on through the hit).
    const had=movement.velocityOf(target.root).setY(0);
    if(shove&&!rides&&!lies&&!fall&&interruption?.result!=="continued"){const act=movement.activity(target.root);if(act&&act!=="carried")movement.halt(target.root,now);}
    // Owner (15 Dec): the killing blow is the fall itself: the body goes down
    // on it (it reacted, stood, and only fell ~0.75 s later, as the turn ended).
    // (A body on the move brakes and stumbles on its own running legs: the
    // stepping reaction starts from a stand.)
    const running=shove?.impact.kind==="step"&&movement.speedOf(target.root,now)>1;
    let stepCurve=!lethal&&!holds&&!rides&&!lies&&!fall&&!running&&shove&&shove.impact.kind!=="absorb"&&weight!=="flinch"?moves.skinned(target)?.stepReaction()??null:null;
    let noRoom=false;
    if(stepCurve&&shove){
      const back=new THREE.Vector3(0,0,-1).applyQuaternion(target.root.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
      const room=moves.rayToCircle(target.root.position,back,OUTSKIRTS.radius-DODGE_EDGE_METERS);
      if(room<stepCurve.meters*shove.impact.stepShare*STEP_ROOM_SHARE){moves.skinned(target)?.dropStepReaction();stepCurve=null;noRoom=true;}
    }
    if (lethal) {
      // Dead weight: it goes on with the speed it had and what the blow gave
      // it, and only the ground stops it (LabRagdoll, once it is down).
      if(blow&&shove)had.add(new THREE.Vector3(blow.x,0,blow.z).normalize().multiplyScalar(shove.impact.deltaMps));
      movement.halt(target.root,now);
      fallsDead(isHero?"hero":"enemy",had,now,"on the killing blow");
    } else if (fall) {
      const who=isHero?"hero":"enemy";
      duel.timesDown[who]++;
      moves.fighterEvent(target,"knockdown",now,reactionTimeline("heavy"));
      target.play("hit_heavy");
      movement.carry(target.root,fall.dir,now,fall.ms,fall.meters,fall.profile);
      if(isHero){duel.airUntil=now;duel.evadeWish=null;}
      combatLog.add(now,"reaction",who,`knocked down (${fall.id}: ${fall.why}): ${fall.clipId} from ${fall.fromSeconds.toFixed(2)} s, `+
        `${fall.meters.toFixed(2)} m over ${Math.round(fall.ms)} ms, down in ${Math.round(fall.landsMs)} ms, up by ${fall.getUp} in ${Math.round(fall.upMs)} ms (${Math.round(fall.vigour*100)}% left in it)`);
    } else if (stepCurve) {
      moves.fighterEvent(target, "hit", now, reactionTimeline("heavy"));
      target.play("hit_heavy");
    } else if (lies) {
      if(blow)moves.skinned(target)?.jolt(blow,LYING_JOLT_DEG[weight]);
      combatLog.add(now,"reaction",isHero?"hero":"enemy",`struck on the ground (${weight})`);
    } else if (weight === "flinch" || rides) {
      // The upper body flinches; the fighter's state does not change.
      target.play("hit");
      if(rides){
        if(weight==="heavy")duel.staggerAfterRoll[isHero?"hero":"enemy"]={blow,region};
        combatLog.add(now,"reaction",isHero?"hero":"enemy",`struck in its dodge (${weight}, ${(dodgeBody??"").replace("_"," ")}): the dodge plays on`+
          (weight==="heavy"?", it staggers as it comes down":""));
      }
    } else {
    moves.fighterEvent(target, "hit", now, reactionTimeline(weight));
    target.play(weight==="heavy"?"hit_heavy":
      region==="head"?"hit_head":
      region==="right_arm"||region==="left_arm"?"hit_arm":"hit");
    }
    {
      const r=moves.skinned(target)?.lastReaction;
      const who=isHero?"hero":"enemy";
      if(blow&&r){
        const deg=(f:Flat)=>Math.round(Math.atan2(f.x,f.z)*180/Math.PI);
        combatLog.add(now,"reaction",who,`${weight} ${region??"body"} hit from ${travel?(melee?(session.catalog.attacks[breakdown.moveId]?.intent==="kick"?"the kick's travel":"the blade's travel"):"the arrow's flight"):"the line"}: `+
          `${r.clip} leans ${deg(r.lean)} deg, the blow pushes ${deg(r.push)} deg (own frame; 0 ahead, 90 left), `+
          `${angleDeg(r.lean,r.push).toFixed(0)} deg apart (score ${r.score})`);
      }
      if(blow)duel.reactionChecks.push({who,at:now,from:target.root.position.clone(),dir:blow});
    }
    const move=session.catalog.attacks[breakdown.moveId];
    const feel=move?.delivery==="melee_contact" ? presentationForAttack(move).feel : null;
    // Contact pose is applied only at draw time.
    const impact=IMPACT_FEEL[weight];
    const share=feel?1:RANGED_FEEL_SHARE;
    if(feel){
      director.impact(feel.cameraShake+impact.shake+(breakdown.critical?.03:0),feel.cameraFocus);
    }else{
      director.impact((breakdown.critical?.23:isHero?.15:.12)+impact.shake*share);
    }
    if(skinnedActors&&!legacyMotion&&shove){
      const who=isHero?"hero":"enemy";
      const body=moves.skinned(target);
      const i=shove.impact;
      let moved="";
      if(stepCurve&&body?.stepTaken){
        // Back the way its feet go (the clip steps straight back from its facing).
        const back=new THREE.Vector3(0,0,-1).applyQuaternion(target.root.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
        const room=moves.rayToCircle(target.root.position,back,OUTSKIRTS.radius-DODGE_EDGE_METERS);
        const meters=Math.min(stepCurve.meters*i.stepShare,room);
        movement.carry(target.root,back,now,stepCurve.ms,meters,stepCurve.profile);
        const off=blow?Math.round(angleDeg({x:back.x,z:back.z},blow)):null;
        moved=`; steps back ${meters.toFixed(2)} m over ${Math.round(stepCurve.ms)} ms on ${STEP_REACTION_ID}'s own feet`+
          (meters<stepCurve.meters*i.stepShare-.01?" (arena edge)":"")+(off!==null?`, ${off} deg off the blow`:"")+
          (i.kind==="down"?"; the most it can step out of":"");
      }else if(i.kind!=="absorb")moved=weight==="flinch"?"; super-armour keeps its footing":lethal?`; carried ${(had.length()*DEAD_WEIGHT.seconds).toFixed(2)} m as it falls`:
        fall?"; goes down":running||rides?"; taken on the move":noRoom?"; no room behind it to step (arena edge): taken in place":"; no stepping clip loaded, taken in place";
      combatLog.add(now,"move",who,`blow ${shove.what}: impulse ${i.impulse.toFixed(0)} N s, `+
        `${i.deltaMps.toFixed(2)} m/s on ${shove.massKg.toFixed(0)} kg (absorbs ${shove.absorbMps.toFixed(2)}, steps under ${shove.stepMps.toFixed(2)}): `+
        `${i.kind==="absorb"?"taken on planted feet":i.kind}`+moved);
    }
    // The arm that holds it, badly hurt and struck hard, lets it go.
    if(weight==="heavy"&&!lethal&&!holds&&blow&&region?.endsWith("_arm")){
      const who=isHero?"hero":"enemy",side=region.startsWith("left")?"left":"right",places=moves.handsOf(who)?.places,holds=moves.bodyOf(who);
      const item=places&&(["main","offhand","bow"] as const).find(i=>places[i]==="hand"&&holds?.handOf(i)===side);
      if(item&&moves.conditionOf(who).arm[side]>=DISARM.arm)moves.disarm(who,item,new THREE.Vector3(blow.x,0,blow.z),`a heavy blow on its hurt ${side} arm`,now);
    }
    const context:ImpactVisualContext={
      projectileId,point:targetPoint.clone(),
      normal:spatial?.contactNormal?.clone()??new THREE.Vector3(0,1,0),
      velocity:spatial?.velocity?.clone()??new THREE.Vector3(),
      regionId:region,attachment:spatial?.attachment??null,
      tick:spatial?.contactTick??Math.floor(now),presentAtMs:now,
      breakdown,turn:session.state.turn,
    };
    impactDirector.dispatch(
      eventId+"/attachments",
      effectsForAttack(session.catalog,breakdown.moveId,breakdown),context);
    if(projectileId)projectiles.stop(projectileId);
  }
  /** Find actual first contact, not a guessed hit at the authored deadline. */
  const arrowCheckedThrough=new WeakMap<object,number>();
  /** Where a flight met the ground or a stone. */
  const arrowStopped=new WeakMap<object,NonNullable<ReturnType<typeof firstGroundContact>>>();
  function trajectoryImpact(
    pending:NonNullable<typeof session.state.pending>,
    volumes:CombatHitVolumes,
    now:number,
  ):SpatialImpact|null {
    const path=pending.projectileGeometry?.incoming;
    if(!path)return null;
    const release=path.kind==="ballistic"?path.startTick:path.segments[0]!.startTick;
    if(now<release)return null;
    // Phase 4 (owner, 12 Dec: arrows missed a target that had not moved and
    // vanished): the flight was planned to END at the aimed point, a shallow
    // point inside the volume as it stood at the shot; a body that swayed a
    // few cm since left the arrow stopping just short. An arrow flies on: its
    // contact is swept along the same path for ARROW_LATE_MS more (at 45 m/s,
    // ~0.9 m), so a body just behind the aimed point is hit, a real miss
    // still misses (and the arrow flies on to the ground).
    const late=pending.impactTick+ARROW_LATE_MS;
    const end=Math.min(Math.floor(now),late);
    // Never let a fighter moving into an arrow's old path get hit behind it.
    const start=Math.min(end,arrowCheckedThrough.get(path)??release);
    // The ground or a stone in the way stops it first.
    const met=arrowStopped.get(path)??firstGroundContact(path,start,end,arenaGround);
    const hit=met&&met.tick<=start?null:volumes.firstTrajectoryContact(path,start,met?.tick??end);
    arrowCheckedThrough.set(path,end);
    const shield=moves.sampleCarriedShield(now)?.contact;
    if(shield&&shield.timeMs<=(hit?.contactTick??met?.tick??Infinity))
      return {actualRegionId:null,contact:true,contactTick:Math.ceil(shield.timeMs),impactPoint:shield.point.clone(),shieldStop:true};
    if(hit){
      const carried=moves.skinned(pending.defenderId==="hero"?hero:enemy)?.carriedShield();
      if(carried){
        const {position,velocity}=sampleTrajectory(path,hit.contactTick??now),board=new THREE.Vector3().setFromMatrixPosition(carried.frame.matrix);
        const off=new THREE.Line3().set(new THREE.Vector3().copy(position as THREE.Vector3Like).addScaledVector(new THREE.Vector3().copy(velocity as THREE.Vector3Like),-.05),new THREE.Vector3().copy(position as THREE.Vector3Like))
          .closestPointToPoint(board,true,new THREE.Vector3()).sub(board);
        combatLog.add(now,"contact",pending.defenderId,`the arrow passes its shield ${off.length().toFixed(2)} m from the middle (${off.y>=0?"over":"under"} by ${Math.abs(off.y).toFixed(2)})`);
      }
      return hit;
    }
    if(met){
      if(!arrowStopped.has(path)){
        arrowStopped.set(path,met);
        combatLog.add(now,"miss",pending.attackerId==="hero"?"hero":"enemy",`the arrow meets ${moves.hitsStone(met.point)?"a stone":"the ground"} at (${met.point.x.toFixed(2)}, ${met.point.y.toFixed(2)}, ${met.point.z.toFixed(2)}), ${Math.round(met.tick-release)} ms out`);
      }
      if(now<pending.impactTick)return null;
      return {actualRegionId:null,contact:false,impactPoint:new THREE.Vector3(met.point.x,met.point.y,met.point.z)};
    }
    if(now<late)return null;
    const p=sampleTrajectory(path,pending.impactTick).position;
    return {actualRegionId:null,contact:false,
      impactPoint:new THREE.Vector3(p.x,p.y,p.z)};
  }
  return {fallsDead,presentConfirmedHit,trajectoryImpact};
}
