import {
  type AttackSpec, meleeIntent, INTENT_CONFIG, resolveMeleeIntent, angleBetween, MELEE_CONTACT_CONFIG
} from "@trilok/combat";
import {LAB_CLIPS, strikesLeft} from "../actors/SkinnedWarriorMotions";
import {reachableSwings} from "../actors/LabBladeReach";
import type {AnimatedWarrior, Motion} from "../actors/AnimatedWarrior";
import {isBlunt} from "../combat/BlowPower";
import * as THREE from "three";
import {swingTimes, type SwingEffort} from "../combat/FighterEffort";
import {retimePresentation, presentationForAttack} from "../combat/attack-presentation";
import {carriedRunMs} from "../movement/CombatMovementController";
import {LAB_MAX_CLOSE_SPEED} from "../actors/LabRootMotion";
import {labNow} from "../core/LabClock";
import {PURSUIT} from "@trilok/combat-ai";
import {BODY_CONDITION} from "../combat/BodyCondition";
import type {Fight, ChargePlan, MeleePerformance, CombatCueLike} from "./Fight";
import type {Moves} from "./Moves";
import {FREE_SWING, RUN_UP_CONFIG, DODGE_SPACING_SPEED, CLOSING_SLACK_METERS} from "./tuning";

/**
 * C6.6: a move is performed by a swing of its own weight: its clip's first
 * swing lands between these shares of the move's authored first hit. A
 * rapid slash is a quick swing (not a slow one hurried), a heavy blow a
 * long wind-up (not a quick swing). Tunable.
 */
const TIMELY_SWING={minShare:.4,maxShare:1.1};
/** How far inside the blow's reach a run stops (m): the target may step. */
const BLOW_STOP_MARGIN_METERS=.15;
const CHASE_LOOK_MS=50,CHASE_LEAD_SECONDS=.5;
/**
 * Owner (24 Dec: sprint, jump and hit as one; charging and attacking): a
 * body at a run (`mps`) with a single, plain blow to give goes into it by a
 * charge clip (LAB_CHARGES): its last strides, the leap or the slide, and the
 * blow are one motion. It carries as far as the clip does, within `fit` of
 * that. A legs' effort (`points`): not when tired (`staminaAbove`) or lame.
 * What the run has over the clip's own first strides runs out in `glideMs`.
 * An opponent decides as its run begins, by its temper; the player's is the
 * blow struck at a sprint.
 */
const CHARGE={mps:3,chance:.5,aggressionWeight:1,staminaAbove:.35,fit:{min:.55,max:1.25},points:9,runInMeters:.6,holdMs:400,glideMs:400};
/** The windup's own lunge (m), and its time before the strike not spent
 * closing (ms). */
const WINDUP_LUNGE_METERS=.5,WINDUP_STRIKE_LEAD_MS=700;
/** The closing run's average speed (m/s; its peak is a third faster). */
const CLOSING_RUN_SPEED=5;

/** What it needs of the rest of the fight. */
export type MeleeReachNeeds=Pick<Moves,
  "aggressionOf"|"bladePace"|"bowEquipped"|"commitEffort"|"fighterEvent"|"meleeStop"|"mobility"|"nextStop"|
  "planEffort"|"skinned"|"strayRandom"|"strikeHeightPitch"|"styleOf"|"swingIntent"|"weaponSide">;
/** Choosing the blow that reaches, and closing in to land it. */
export function createMeleeReach(fight:Fight,moves:MeleeReachNeeds){
  const {duel,MELEE_TIMING_FROM_CLIP,hero,movement,combatLog,heroHitVolumes,enemyHitVolumes,enemy,manual,session,
    legacyMotion,expectedClips,runUps,carriedSpeed,skinnedActors,fighters,chargePlans}=fight;
  function swingRange(move:AttackSpec):[number,number,number]{
    const first=move.hits?.[0]?.offsetTicks??move.impactOffsetTicks;
    return [first*TIMELY_SWING.minShare,first*TIMELY_SWING.maxShare,moveHits(move)];
  }
  /** The move's hit count: a clip with more swings than that is cut off
   * mid-swing when the move ends (a rapid slash played a flurry's two-swing
   * clip, 12 Dec). */
  const moveHits=(move:AttackSpec)=>move.hits?.length??1;
  const swingsOf=(clipId:string)=>LAB_CLIPS[clipId]?.strikes.length??1;
  /** The candidates whose swing fits the move (no more swings than its
   * hits, the first landing in its time); none that fit, the closest. */
  function timelyCandidates<T extends {id:string;strikeMs?:number;reachMeters:number|null;line?:string|null}>(all:readonly T[],move:AttackSpec,minReach:number,bluntSlash:boolean):readonly T[]{
    // Owner (16 Dec): a clip with a swing for every hit first (a three-blow
    // combo by a three-blow clip, not a two-swing one with a blow missing).
    const exact=all.filter(c=>swingsOf(c.id)===moveHits(move));
    const whole=exact.length?exact:all.filter(c=>swingsOf(c.id)<=moveHits(move));
    const [lo,hi]=swingRange(move);
    return reachableSwings(whole.length?whole:all,minReach,MELEE_TIMING_FROM_CLIP?[lo,hi]:null,bluntSlash);
  }
  function resolveIntent(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec|undefined,motion:Motion,
    body:readonly {center:[number,number,number];radius:number}[],now:number):string|undefined{
    duel.strikeAim=null;
    const body3=moves.skinned(attacker);
    if(!move?.intent||!body3)return undefined;
    const intent=meleeIntent(moves.styleOf(attacker),move.intent);
    if(!intent)return undefined;
    const to=target.root.position.clone().sub(attacker.root.position).setY(0);
    const who=attacker===hero?"hero":"enemy";
    // Owner (15 Dec): never the same swing twice running while another fits;
    // a follow-up out of a swing links on from where that swing left the
    // weapon (the start nearest the blade now, any line the intent accepts).
    const weapon=moves.weaponSide(who).weapon;
    const bluntSlash=intent.kind==="slash"&&isBlunt(weapon);
    const timely=timelyCandidates(body3.intentCandidates(motion,body,intent.kind),move,
      intent.rangeMeters.min*INTENT_CONFIG.minReachShare,bluntSlash);
    const links=new Map(timely.map(c=>[c.id,body3.linkMeters(c.id)] as const));
    // Two weapons: the hand that did not strike last goes first.
    const last=duel.lastSwing[who],again=(id:string)=>last&&body3.dualWields?Number(strikesLeft(id)===strikesLeft(last)):0;
    const following=[...links.values()].some(v=>v!==null);
    const candidates=[...timely].sort((a,b)=>again(a.id)-again(b.id)||(following?(links.get(a.id)??1e3)-(links.get(b.id)??1e3):0));
    const r=resolveMeleeIntent(intent,{
      separationMeters:movement.separation(attacker.root,target.root),
      bearingDegrees:THREE.MathUtils.radToDeg(angleBetween(attacker.root.rotation.y,Math.atan2(to.x,to.z))),
      recoveringMs:0,committed:false,candidates,avoidId:duel.lastSwing[who]??undefined,anyFittingLine:following});
    let linkNote="";
    // A follow-up lists what it could link on with (why it picked its swing).
    if(following)linkNote+=`; follow-up candidates ${candidates.map(c=>`${c.id}(${c.line??"?"}, reach ${c.reachMeters?.toFixed(2)??"-"}, link ${links.get(c.id)?.toFixed(2)??"-"})`).join(", ")}`;
    if(r.status==="execute"){
      const link=links.get(r.candidateId);
      if(link!==null&&link!==undefined)linkNote+=`; links on from ${duel.lastSwing[who]??"its swing"}: the weapon starts ${link.toFixed(2)} m from where it is`;
      duel.lastSwing[who]=r.candidateId;
    }
    combatLog.add(now,"attack",who,`intent ${intent.kind} (${moves.styleOf(attacker)}): ${r.stages.join("; ")}${linkNote}`);
    if(r.status!=="execute"){duel.intentStats.rejected[r.status==="rejected"?r.reason:"queued"]=(duel.intentStats.rejected[r.status==="rejected"?r.reason:"queued"]??0)+1;
      // A kick never plays another intent's clip: its own kick runs in (the
      // geometry then decides whether the foot lands).
      // It runs in aimed like any execution (a kick without its aim landed
      // its foot 0.44 m beside the body), the farthest-reaching kick first.
      if(intent.kind==="kick"){
        const kick=body3.intentCandidates(motion,body,"kick").sort((a,b)=>(b.reachMeters??-1)-(a.reachMeters??-1))[0];
        if(kick&&(kick.aimDegrees??0)!==0){duel.intentStats.aimed++;duel.strikeAim={attacker:who,rad:THREE.MathUtils.degToRad(kick.aimDegrees??0)};}
        return kick?.id;
      }
      return undefined;}
    duel.intentStats.resolved++;
    if(r.lineFits)duel.intentStats.lineFits++;
    const key=intent.kind+":"+(r.line??"none");
    duel.intentStats.lines[key]=(duel.intentStats.lines[key]??0)+1;
    if(Math.abs(r.aimDegrees)>0){duel.intentStats.aimed++;duel.strikeAim={attacker:who,rad:THREE.MathUtils.degToRad(r.aimDegrees)};}
    return r.candidateId;
  }
  /**
   * R3: a melee attacker closes to its contact distance. A skinned body splits
   * it between a run (done before the swing starts) and the clip's own lunge
   * or leap, warped so the strike lands at contact; otherwise (the proxy, the
   * pre-R3 review) the old timed approach.
   */
  /** Phase 3: the target's body to plan a blow against, in its frame: the
   * core only (torso, head, legs). Arms move between planning and the blow (a
   * raised shield arm planned a greatsword 0.4 m too far out). */
  function targetBody(target:AnimatedWarrior):{center:[number,number,number];radius:number}[]{
    const targetVolumes=target===hero?heroHitVolumes:enemyHitVolumes;
    const exposed=new Set(targetVolumes.visibleRegionIds.filter(id=>!/arm|hand/.test(id)));
    target.root.updateWorldMatrix(true,false);
    return targetVolumes.describe().filter(d=>exposed.has(d.regionId)).map(d=>({
      center:target.root.worldToLocal(new THREE.Vector3(...d.center)).toArray() as [number,number,number],radius:d.radius}));
  }
  const swingsFree=(attackerId:string,startedTick:number|undefined)=>
    duel.freeSwingTick!==null&&attackerId==="hero"&&startedTick===duel.freeSwingTick;
  /** The hero's distance to its target for the rules' engagement check: a
   * blade may be swung from anywhere (only its contact decides a hit). */
  function strikeSeparation():number{
    const gap=movement.separation(hero.root,enemy.root);
    if(!manual||moves.bowEquipped("hero"))return gap;
    const {attacks,equipment}=session.catalog;
    return Math.min(gap,...equipment[session.state.actors.hero!.equippedId]!.attackMoveIds
      .filter(id=>attacks[id]?.delivery==="melee_contact").map(id=>attacks[id]!.engageRangeMeters));
  }
  /** Where a strike of `reach` is planned from: the target, or (a free
   * swing) one lunge away. */
  const plannedSeparation=(attacker:AnimatedWarrior,target:AnimatedWarrior,reach:number,free:boolean,charge?:ChargePlan)=>
    free?charge?charge.stopMeters+charge.travelMeters:moves.meleeStop(attacker,reach)+FREE_SWING.lungeMeters:movement.separation(attacker.root,target.root);
  function performMelee(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec,motion:Motion,now:number,free=false,charge?:ChargePlan):MeleePerformance{
    const body=targetBody(target);
    // Phase 3b: the intent resolved from the live situation picks the
    // execution (the clip whose line fits) and its aim.
    const clipId=charge?.id??resolveIntent(attacker,target,move,motion,body,now);
    if(charge){
      const id=attacker===hero?"hero":"enemy";
      duel.strikeAim=null;duel.lastSwing[id]=charge.id;duel.stamina.effort(id,"charge",CHARGE.points,now);
      combatLog.add(now,"attack",id,`charges (${charge.id}): ${charge.travelMeters.toFixed(2)} m to the blow, from ${movement.speedOf(attacker.root,now).toFixed(1)} m/s at ${movement.separation(attacker.root,target.root).toFixed(2)} m`);
    }
    // A feint keeps its authored timing: its break-off and real strike are
    // spaced to catch a defender who answered the first (Phase 5).
    const schedule=MELEE_TIMING_FROM_CLIP&&move.pattern?.kind!=="feint"?moves.skinned(attacker)?.strikeSchedule(motion,
      plannedSeparation(attacker,target,move.reachMeters,free,charge),move.reachMeters,body,clipId,swingRange(move))??null:null;
    if(!MELEE_TIMING_FROM_CLIP||legacyMotion)return {clipId,body,charge};
    const effort=moves.planEffort(attacker===hero?"hero":"enemy",moves.swingIntent(move,motion),now);
    if(!schedule)return {clipId,body,effort,charge};
    const authored=move.hits?.map(h=>h.offsetTicks)??[move.impactOffsetTicks];
    // Supply missing intervals from the move before scaling the whole chain.
    const wantedMs=authored.map((_,i)=>schedule.hitsMs[i]??0);
    for(let i=schedule.hitsMs.length;i<authored.length;i++)wantedMs[i]=wantedMs[i-1]!+authored[i]!-authored[i-1]!;
    return {clipId:schedule.clipId,body,effort,charge,wantedMs:swingTimes(wantedMs,schedule.runMs,effort.rate),runMs:schedule.runMs};
  }
  /** The pending attack's hit times (ms after its start), and the log line
   * comparing them with the authored ones. */
  function performedPlan<T extends Parameters<typeof retimePresentation>[0]>(plan:T,move:AttackSpec,perf:MeleePerformance|null,now:number,who:"hero"|"enemy"):T{
    const pending=session.state.pending;
    for(const key of expectedClips.keys())if(key.startsWith(who+"/"))expectedClips.delete(key);
    if(!perf?.effort||!pending)return plan;
    moves.commitEffort(who,perf.effort,now);
    const hits=pending.hits.map(h=>h.impactTick-pending.startedTick);
    const authored=move.hits?.map(h=>h.offsetTicks)??[move.impactOffsetTicks];
    if(perf.wantedMs)combatLog.add(now,"attack",who,`timing: hits at +${hits.join("/")} ms as ${perf.clipId} swings `+
      `(clip wants +${perf.wantedMs.join("/")}, run ${perf.runMs} ms; authored +${authored.join("/")})`);
    return retimePresentation(plan,hits,perf.effort.recovery) as T;
  }
  function closeIn(attacker:AnimatedWarrior,target:AnimatedWarrior,reach:number,
    plan:{readonly motion:Motion;readonly approachDurationMs:number;
      readonly sequence:{readonly durationMs:number;readonly cues:readonly CombatCueLike[]}},now:number,
    move?:AttackSpec,perf?:MeleePerformance|null):void{
    const body=perf?.body??targetBody(target);
    const clipId=perf?perf.clipId:resolveIntent(attacker,target,move,plan.motion,body,now);
    const free=attacker===hero&&swingsFree("hero",session.strike("hero")?.startedTick);
    // Phase 4: a run that just ended at speed is carried into this attack.
    const runUp=runUps.get(attacker);runUps.delete(attacker);
    // Owner (16 Dec): else the pace its body has now (a run cut short, a
    // closing step): the blow starts on the move, not from a standstill.
    const moving=movement.speedOf(attacker.root,now);
    const carried=runUp&&Math.abs(now-runUp.at)<=200?runUp.speed:moving>.8?moving:0;
    carriedSpeed.set(attacker,carried);
    const glide=perf?.charge?Math.max(0,carried-perf.charge.openMps):0,glideMeters=glide*CHARGE.glideMs/2000;
    const warp=moves.skinned(attacker)?.planStrike(plan.motion,motionTiming(plan.sequence,perf?.effort),
      plannedSeparation(attacker,target,reach,free,perf?.charge)-glideMeters,reach,plan.approachDurationMs,body,clipId)??null;
    duel.lastStrikePlan=warp?{...warp,gap:warp.gapMeters,stop:warp.stopMeters}:null;
    combatLog.add(now,"attack",attacker===hero?"hero":"enemy",warp?`close-in: stop ${warp.stopMeters.toFixed(2)} m `+
      `(weapon reach ${warp.measuredReach?.toFixed(2)??"est."}), run ${warp.approachMeters.toFixed(2)} m in ${Math.round(warp.approachMs)} ms, `+
      `lunge ${warp.strikeTravelMeters.toFixed(2)} m, swing starts +${Math.round(warp.clipStartMs)} ms`+
      // Standing still before the swing (the run done, the blow not begun).
      `, waits ${Math.max(0,Math.round(warp.clipStartMs-(warp.approachMeters>.05?warp.approachMs:0)))} ms`:"close-in: timed approach");
    const tilt=moves.strikeHeightPitch(attacker,target);
    if(tilt!==0)combatLog.add(now,"attack",attacker===hero?"hero":"enemy",
      `height fit: tilts ${THREE.MathUtils.radToDeg(tilt).toFixed(0)} deg ${tilt>0?"up":"down"} toward the target's torso`);
    if(perf?.charge){
      // (The clip has the strides: the run's whole speed on top of them
      // carried it into the target before its blow.)
      movement.handOver(attacker.root,glide,now);
      if(glideMeters>.05)movement.approach(attacker.root,target.root,
        movement.separation(attacker.root,target.root)-glideMeters,now,CHARGE.glideMs,{start:glide,end:0});
      return;
    }
    // Its own momentum runs out under it as it swings.
    if(free)return;
    if(!warp){
      movement.approach(attacker.root,target.root,moves.meleeStop(attacker,reach),now,plan.approachDurationMs);
      return;
    }
    if(carried>0&&warp.approachMeters>.05){
      // Slows from the run's speed over the windup (a linear slowing covers
      // speed * time / 2), the upper body already in the attack.
      // Never so short that the slowing run must cruise past the attacking
      // limit (6c: a target that hopped back leaves a long gap).
      const ms=carriedRunMs(warp.approachMeters,carried,
        Math.max(warp.approachMs,Math.min(RUN_UP_CONFIG.slowMs*1.5,2*warp.approachMeters/carried*1000)),
        LAB_MAX_CLOSE_SPEED*RUN_UP_CONFIG.peakShare);
      movement.approach(attacker.root,target.root,warp.stopMeters+warp.strikeTravelMeters,now,ms,{start:carried,end:0});
      combatLog.add(now,"attack",attacker===hero?"hero":"enemy",
        `run-up: ${carried.toFixed(1)} m/s carried into the attack, slowing over ${warp.approachMeters.toFixed(2)} m in ${Math.round(ms)} ms`);
      return;
    }
    if(warp.approachMeters>.05){
      movement.approach(attacker.root,target.root,warp.stopMeters+warp.strikeTravelMeters,now,warp.approachMs);
      return;
    }
    // Too close for this blow (it would pass beyond the target): a step back
    // to its distance during the windup, at a back-pedal.
    const sep=movement.separation(attacker.root,target.root),want=warp.stopMeters+warp.strikeTravelMeters;
    if(sep<want-MELEE_CONTACT_CONFIG.tooCloseMeters*.5){
      const away=attacker.root.position.clone().sub(target.root.position).setY(0).normalize();
      const to=target.root.position.clone().addScaledVector(away,want).setY(attacker.root.position.y);
      const ms=Math.max(200,(want-sep)/DODGE_SPACING_SPEED.melee*1000);
      movement.stepTo(attacker.root,to,now,ms);
      combatLog.add(now,"move",attacker===hero?"hero":"enemy",`steps back ${(want-sep).toFixed(2)} m to strike (${sep.toFixed(2)} m is too close) in ${Math.round(ms)} ms`);
    }
  }
  /**
   * R3.1: a melee attack from farther than its own windup can close at a
   * believable run (a rapid slash has 0.7 s to its strike) starts with a
   * closing run, as in Expedition 33; the attack, its tells and its reaction
   * windows begin on arrival, so they are the same at any distance. Returns
   * the run's length (ms), 0 when none is needed.
   */
  /** Owner (16 Dec): where the target will be, for a blow planned now: a
   * target moving away (backing off, keeping its range) is as far as where
   * its move ends. */
  function predictedSeparation(attacker:AnimatedWarrior,target:AnimatedWarrior,landsMs:number):number{
    const now=movement.separation(attacker.root,target.root);
    const to=movement.destination(target.root);
    // A body moved by hand has no end to its move: how far it backs off by
    // the blow, at the speed it has.
    return to?Math.max(now,to.clone().setY(0).distanceTo(attacker.root.position.clone().setY(0))):now+recedingMps(attacker,target)*Math.min(1,landsMs/1000);
  }
  /** How fast the target gets away from it (m/s; 0: it does not). */
  function recedingMps(attacker:AnimatedWarrior,target:AnimatedWarrior):number{
    const away=target.root.position.clone().sub(attacker.root.position).setY(0).normalize();
    return Math.max(0,movement.velocityOf(target.root).dot(away));
  }
  /** How much farther than its windup can close a melee attack starts (m;
   * <= 0: the blow lands from here), and what it closes. */
  function closingGap(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec):{over:number;gap:number;within:number;stop:number}{
    const stop=moves.meleeStop(attacker,move.reachMeters);
    const impact=strikeLandsInMs(attacker,target,move,stop);
    const gap=predictedSeparation(attacker,target,impact)-stop;
    const within=closableInWindup(impact,attacker);
    return {over:gap-(within+CLOSING_SLACK_METERS),gap,within,stop};
  }
  function strikeLandsInMs(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec,fromMeters:number):number{
    const presentation=presentationForAttack(move);
    const authored=presentation.sequence.cues.find(c=>
      c.type==="melee_impact"||c.type==="enemy_impact")?.atMs??move.impactOffsetTicks;
    if(!MELEE_TIMING_FROM_CLIP||move.pattern?.kind==="feint")return authored;
    const id=attacker===hero?"hero":"enemy",key=`${id}/${session.state.actors[id]!.equippedId}/${move.id}`;
    const schedule=moves.skinned(attacker)?.strikeSchedule(presentation.motion,fromMeters,move.reachMeters,targetBody(target),expectedClips.get(key),swingRange(move));
    const first=schedule?.hitsMs[0];
    if(first===undefined)return authored;
    expectedClips.set(key,schedule!.clipId);
    const effort=moves.planEffort(id,moves.swingIntent(move,presentation.motion),labNow());
    return Math.min(authored,Math.max(0,first-schedule!.runMs)/effort.rate);
  }
  /** The farthest a melee blow lands from when its body starts it at rest
   * (the end of a run, m), less a margin; null for a move that is not melee
   * or a body not ready. closingGap allows CLOSING_SLACK_METERS past this. */
  const blowLandsFrom=(attacker:AnimatedWarrior,moveId:string)=>standingStrike(attacker,moveId)?.reachM??null;
  function standingStrike(attacker:AnimatedWarrior,moveId:string):{landsMs:number;reachM:number}|null{
    const move=session.catalog.attacks[moveId];
    if(!skinnedActors||legacyMotion||!moves.skinned(attacker)?.skinnedReady||move?.delivery!=="melee_contact")return null;
    const target=attacker===hero?enemy:hero,stop=moves.meleeStop(attacker,move.reachMeters);
    const landsMs=Math.round(strikeLandsInMs(attacker,target,move,stop));
    return {landsMs,reachM:stop+closableInWindup(landsMs,attacker,0)-BLOW_STOP_MARGIN_METERS};
  }
  function closingRun(attacker:AnimatedWarrior,target:AnimatedWarrior,moveId:string,now:number):number{
    if(!skinnedActors||legacyMotion||!moves.skinned(attacker)?.skinnedReady)return 0;
    const move=session.catalog.attacks[moveId];
    if(!move||move.delivery!=="melee_contact")return 0;
    const {over,gap,within,stop}=closingGap(attacker,target,move);
    if(over<=0)return 0;
    const charge=chargePlanned(attacker,target,move,gap+stop,now);
    if(charge&&movement.speedOf(attacker.root,now)>=CHARGE.mps&&chargeFits(charge,gap+stop))return 0;
    // Still busy (a dodge, a reaction): the run waits for it (-1), never an
    // attack from out of range, its swing gliding the distance (owner's log,
    // 12 Dec: a rapid slash from 5.75 m while its arrow dodge ended).
    if(fighters[attacker===hero?"hero":"enemy"].state!=="moving"&&!moves.fighterEvent(attacker,"move",now))return -1;
    // Running: the locomotion shows (out of whatever it was showing).
    if(fighters[attacker===hero?"hero":"enemy"].state!=="moving"||moves.skinned(attacker)?.actionState!=="idle")attacker.play("idle");
    // After a target on the move it runs as a hand would drive it: at where
    // the target is going, looked at every CHASE_LOOK_MS, never braking for a
    // spot the target has left (owner, 24 Dec: each run ended short of a
    // walking archer, and it gave the attack up).
    // (The same whether a hand moves the target or its own spacing does: an
    // archer stepping back was chased 30 s without a blow, 25 Dec.)
    if((manual||movement.paceOf(target.root)>.3)&&attacker===enemy&&movement.physicsBody){
      const id="enemy",mps=Math.min(PURSUIT.runMps*moves.bladePace(id)*moves.mobility(id).speed,movement.limitsOf(attacker.root).topMps);
      const stop=moves.nextStop(),line=new THREE.Vector3(stop.x,0,stop.z).sub(attacker.root.position).setY(0);
      const lead=Math.min(CHASE_LEAD_SECONDS,line.length()/mps);
      if(stop===target.root.position)line.addScaledVector(movement.velocityOf(target.root).setY(0),lead);
      if(movement.activity(attacker.root))movement.halt(attacker.root,now);
      movement.drive(attacker.root,line.setLength(mps),now);
      return CHASE_LOOK_MS;
    }
    const pace=movement.paceOf(attacker.root);
    if(RUN_UP_CONFIG.enabled){
      // Phase 4 run-up: the run doesn't brake before the attack. It ends at
      // its running speed, farther out by what that speed carries while the
      // windup slows it (linear, RUN_UP_CONFIG.slowMs), and the attack
      // begins on the move (closeIn picks the speed up).
      const speed=RUN_UP_CONFIG.runSpeed,carry=speed*RUN_UP_CONFIG.slowMs/2000;
      const end=charge?charge.stopMeters+charge.travelMeters:Math.min(gap+stop-.05,stop+within*.8+carry);
      const distance=gap+stop-end;
      if(distance>.3){
        // Speeding up over the first quarter, then at speed to the end.
        // (Stretched to the body: a slower run hands less speed over.)
        const asked=Math.max(250,distance/(speed/1.14)*1000);
        // Owner (16 Dec): a run already under way goes on from its pace (a
        // plan from rest braked the body at each link of its chase).
        const ms=movement.approach(attacker.root,target.root,end,now,asked,{start:Math.min(speed,pace),end:speed})||asked;
        runUps.set(attacker,{speed:speed*asked/ms,at:now+ms});
        if(charge)chargePlans.get(attacker)!.until=now+ms+CHARGE.holdMs;
        return ms;
      }
    }
    const distance=gap-within*.8;
    const asked=Math.max(300,distance/CLOSING_RUN_SPEED*1000);
    const ms=movement.approach(attacker.root,target.root,stop+within*.8,now,asked,pace>.5?{start:pace,end:0}:undefined)||asked;
    return ms;
  }
  function chargeOptions(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec):readonly ChargePlan[]{
    const id=attacker===hero?"hero":"enemy";
    if(!skinnedActors||legacyMotion||move.delivery!=="melee_contact"||move.intent==="kick"||move.pattern||moveHits(move)!==1||
      duel.wounds[id].lameness()>=BODY_CONDITION.lameFrom||duel.stamina.share(id)<CHARGE.staminaAbove)return [];
    const [lo,hi]=swingRange(move);
    const all=(moves.skinned(attacker)?.chargeOptions(targetBody(target),move.reachMeters)??[]).filter(c=>c.strikeMs>=lo&&c.strikeMs<=hi);
    const other=all.filter(c=>c.id!==duel.lastSwing[id]);
    return other.length?other:all;
  }
  const oneOf=<T>(all:readonly T[]):T|null=>all.length?all[Math.min(all.length-1,Math.floor(moves.strayRandom()*all.length))]!:null;
  /** Whether an opponent's run at the target, `separation` m away, is to end in a charge. */
  function chargePlanned(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec,separation:number,now:number):ChargePlan|null{
    const known=chargePlans.get(attacker);
    if(known?.moveId===move.id&&now<=known.until){known.until=now+CHARGE.holdMs;return known.plan;}
    const id=attacker===hero?"hero":"enemy";
    const options=chargeOptions(attacker,target,move).filter(c=>separation-c.stopMeters>=c.travelMeters+CHARGE.runInMeters);
    const chance=THREE.MathUtils.clamp(CHARGE.chance+(moves.aggressionOf(id)-.5)*CHARGE.aggressionWeight,0,1);
    const plan=options.length&&moves.strayRandom()<chance?oneOf(options):null;
    chargePlans.set(attacker,{moveId:move.id,plan,until:now+CHARGE.holdMs});
    if(plan)combatLog.add(now,"attack",id,`means to charge in (${plan.id}, ${plan.travelMeters.toFixed(1)} m, chance ${chance.toFixed(2)})`);
    return plan;
  }
  const chargeFits=(c:ChargePlan,separation:number)=>{const k=(separation-c.stopMeters)/c.travelMeters;return k>=CHARGE.fit.min&&k<=CHARGE.fit.max;};
  /** The charge this attack goes in by, from the speed the body has now. */
  function chargeNow(attacker:AnimatedWarrior,target:AnimatedWarrior,move:AttackSpec,now:number):{plan:ChargePlan;reaches:boolean}|null{
    const known=chargePlans.get(attacker),runUp=runUps.get(attacker);
    chargePlans.delete(attacker);
    const mps=Math.max(movement.speedOf(attacker.root,now),runUp&&Math.abs(now-runUp.at)<=200?runUp.speed:0);
    if(mps<CHARGE.mps)return null;
    const separation=movement.separation(attacker.root,target.root);
    if(attacker===hero&&manual){
      if(!duel.controls?.held("sprint"))return null;
      const options=chargeOptions(attacker,target,move),fitting=options.filter(c=>chargeFits(c,separation));
      // (The target too far for any: it charges the way it runs, and misses.)
      const plan=oneOf(fitting.length?fitting:options.filter(c=>separation-c.stopMeters>c.travelMeters*CHARGE.fit.max));
      return plan&&{plan,reaches:fitting.length>0};
    }
    return known?.moveId===move.id&&known.plan&&now<=known.until&&chargeFits(known.plan,separation)?{plan:known.plan,reaches:true}:null;
  }
  /** Ground the attack's own windup closes (m): a lunge of about half a
   * metre, and a jog until the swing starts (it takes ~0.7 s to the strike). */
  const closableInWindup=(impactMs:number,attacker?:AnimatedWarrior,
    /** The speed it starts at (m/s): default the speed it carries now. */
    startMps?:number):number=>{
    const t=Math.max(0,impactMs-WINDUP_STRIKE_LEAD_MS)/1000;
    if(!attacker||!skinnedActors)return WINDUP_LUNGE_METERS+4.5*t;
    // Owner (16 Dec): what this body covers before its strike, from the speed
    // it already carries, at its own acceleration and top speed (a tired or
    // braced body less), not a fixed jog.
    const l=movement.limitsOf(attacker.root),v0=Math.min(l.topMps,startMps??movement.speedOf(attacker.root,labNow()));
    const toTop=Math.max(0,(l.topMps-v0)/l.accel);
    const run=t<=toTop?v0*t+.5*l.accel*t*t:v0*toTop+.5*l.accel*toTop*toTop+l.topMps*(t-toTop);
    return WINDUP_LUNGE_METERS+run;
  };
  /** A sequence's length and the ticks a presenter times its strike or
   * release markers to (C6.6 skinned actors; the proxy ignores them). */
  function motionTiming(sequence:{readonly durationMs:number;readonly cues:readonly CombatCueLike[]},effort?:SwingEffort){
    const marked=new Set(["melee_impact","enemy_impact","bow_release","counter_impact"]);
    const feintsMs=sequence.cues.filter(cue=>cue.type==="feint_flash").map(cue=>cue.atMs).sort((a,b)=>a-b);
    return {durationMs:sequence.durationMs,
      ...(effort?{swingRate:effort.rate,recoveryScale:effort.recovery}:{}),
      impactsMs:sequence.cues.filter(cue=>marked.has(cue.type)).map(cue=>cue.atMs).sort((a,b)=>a-b),
      ...(feintsMs.length?{feintsMs}:{})};
  }
  return {resolveIntent,targetBody,swingsFree,strikeSeparation,performMelee,performedPlan,closeIn,recedingMps,
    closingGap,blowLandsFrom,standingStrike,closingRun,chargeNow,motionTiming};
}
