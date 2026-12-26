import * as THREE from "three";
import {roomBefore, TRAVERSAL, runDodgeKind, takeoff, runJumpKind} from "../movement/Traversal";
import {jumpTier, JUMP_ABILITY} from "../actors/Evasion";
import {LAB_PLAYER_LOOK} from "../actors/LabOpponents";
import {LAB_TRAVERSAL} from "../actors/SkinnedWarriorMotions";
import {FIGHTER_STATE_RULES, reeling} from "../combat/FighterStates";
import {SNATCH} from "../actors/WeaponCarry";
import {WINDED} from "../combat/FighterStamina";
import {KNOCKDOWN, fallFor, type FallId, fitsRoom} from "../combat/Knockdown";
import type {AnimatedWarrior} from "../actors/AnimatedWarrior";
import type {Flat} from "../combat/HitDirection";
import type {BodyImpactResult} from "../combat/BodyImpact";
import {slopeSlide, gradeAlong} from "../movement/Slope";
import {reactionTimeline, defenceTimeline} from "../combat/ActionTimeline";
import {defenseOpeningTick} from "../combat/BufferedDefense";
import type {SkinnedWarrior} from "../actors/SkinnedWarrior";
import {BODY_CONDITION, lameSpeed} from "../combat/BodyCondition";
import {type Branch, resolveBranch, branch} from "../input/DirectIntent";
import {DirectControls} from "../input/DirectControls";
import {stickPace, STICK_SPRINT} from "../input/Hybrid";
import {labSlowMotion} from "../core/LabClock";
import {clearView} from "../camera/ViewClearance";
import type {Fight, Roll, Id} from "./Fight";
import type {Moves} from "./Moves";
import {OUTSKIRTS, DODGE_EDGE_METERS, ROLL_SPEED_SHARE, DEFENCE_RECOVERY_MS, EVADE_BUFFER_MS} from "./tuning";

/** A dodge whose clip stays in place: ground (m) and time (ms). */
const DODGE_STEP={meters:1.3,ms:380};

/** What it needs of the rest of the fight. */
export type DirectPlayNeeds=Pick<Moves,
  "attemptDefense"|"bodyOf"|"bowEquipped"|"changeWeapon"|"fighterAvailable"|"fighterEvent"|"freeHands"|"fsm"|
  "handsAction"|"handsOf"|"heroCounterOpen"|"heroCounterRising"|"isPlayerDecision"|"lyingNear"|"markerShown"|
  "notice"|"otherWeapon"|"peakMps"|"pickUpAction"|"pickUpWeapon"|"rayToCircle"|"recovering"|"rollPending"|"skinned"|
  "slideForWeapon"|"snatchable"|"startPlayerAttack"|"strikeCancel"|"strikePress"|"strikeRelease"|"strikeSeparation"|
  "support"|"takeCounterWindow"|"walkToWeapon"|"weaponButtons">;
/** The player's own hand: moving, dodging, jumping and striking from held keys, stick and pointer. */
export function createDirectPlay(fight:Fight,moves:DirectPlayNeeds){
  const {duel,enemy,hero,desired,combatLog,movement,fighters,arenaGround,heroHitVolumes,enemyHitVolumes,session,
    defenseBuffer,defenceShownAt,camera,aimCursor,binding,hybrid,viewScene,page}=fight;
  const targetYaw=()=>Math.atan2(enemy.root.position.x-hero.root.position.x,enemy.root.position.z-hero.root.position.z);
  function interruptDirect(){
    duel.preparing=null;duel.follow=null;duel.evadeWish=null;duel.lastCut="";
    moves.strikeCancel("interrupted");
    desired.setScalar(0);
  }
  /** Ground free along `dir` (unit), up to `meters`: to the arena's edge, the
   * opponent, or (on foot) a step too high to take. */
  function openGround(dir:THREE.Vector3,meters:number,onFoot=true,actor=hero):number{
    const at=actor.root.position,to=(actor===hero?enemy:hero).root.position.clone().sub(at);
    const free=roomBefore(dir,to,Math.min(meters,Math.max(0,moves.rayToCircle(at,dir,OUTSKIRTS.radius-DODGE_EDGE_METERS))));
    const end=at.clone().addScaledVector(dir,free);
    return onFoot&&Math.abs(duel.arena.groundHeight(end.x,end.z)-at.y)>.48?0:free;
  }
  const heroJumpTier=()=>jumpTier(LAB_PLAYER_LOOK.body["macro/weight"]??.5,LAB_PLAYER_LOOK.body["macro/muscle"]??.5,duel.stamina.share("hero"));
  /** A dodge on the run: a dive, a roll or a lunge along the run, by the body
   * (runDodgeKind), over the clip's own ground. Null: not running, or no room.
   * Toward a weapon of its own on the ground it rolls from a stand too, and
   * takes it up as it goes by (`grab`). */
  const logRoll=(run:Roll,now:number)=>combatLog.add(now,"move","hero",
    `${run.grab?`rolls for its ${run.grab}`:"dodges on the run"} (${run.kind}): ${run.meters.toFixed(2)} m in ${Math.round(run.ms)} ms`);
  function runDodge():Roll|null{
    const velocity=movement.velocityOf(hero.root).setY(0),speed=velocity.length();
    const run=rollAlong("hero",(desired.lengthSq()>.01?desired.clone():velocity).normalize(),speed);
    if(run?.grab)duel.reaching.hero=run.grab;
    return run;
  }
  function rollAlong(id:Id,dir:THREE.Vector3,speed:number):Roll|null{
    const actor=id==="hero"?hero:enemy,body=moves.skinned(actor),running=speed>=TRAVERSAL.rollMps;
    if(!body||dir.lengthSq()<.5||!running&&!moves.bodyOf(id)?.lying().length)return null;
    const look=id==="hero"?LAB_PLAYER_LOOK:duel.opponent,able=runDodgeKind(jumpTier(look.body["macro/weight"]??.5,look.body["macro/muscle"]??.5,duel.stamina.share(id)),duel.wounds[id].lameness());
    const roll=(kind:typeof able):Roll|null=>{
      const {id:clip,startSeconds}=LAB_TRAVERSAL.dodge[kind],r=LAB_TRAVERSAL.rate;
      let curve=body.traverse(clip,1,startSeconds);
      if(!curve)return null;
      // Entered at the run's speed, never past what a defending body does.
      const most=FIGHTER_STATE_RULES.defending.maxSpeed*ROLL_SPEED_SHARE/Math.max(.1,moves.peakMps(curve.profile,curve.meters,curve.ms));
      const rate=Math.min(most,THREE.MathUtils.clamp(speed/(curve.meters/curve.ms*1000),r.min,r.max));
      curve=body.traverse(clip,rate,startSeconds)!;
      const grab=kind==="heavy"?null:moves.snatchable(id,dir,{...curve,lowAt:SNATCH.rollLowAt});
      if(grab)body.snatch(grab.item);
      return {dir:grab?.dir??dir,meters:grab?.meters??curve.meters,ms:curve.ms,profile:curve.profile,kind,grab:grab?.item??null};
    };
    const run=roll(able);
    if(!run||!running&&!run.grab||!run.grab&&openGround(dir,run.meters,true,actor)<run.meters-.05){body.cancelEscapeRoll();return null;}
    return run;
  }
  /** Shows a dodge or jump travelling along `dir`: the body turns into it. */
  function headInto(dir:THREE.Vector3,now:number,ms:number){
    duel.rollFacing={id:"hero",yaw:Math.atan2(dir.x,dir.z),ends:now+ms};
  }
  function directEvade(now:number,jump:boolean):boolean{
    const body=moves.skinned(hero);
    return !!body&&duel.stamina.share("hero")>WINDED.atShare&&(jump?directJump(body,now):directDodge(body,now));
  }
  /** Whether the hero's body is free to leave the ground: what it is doing
   * decides, not whose phase of the fight shows. */
  const heroMayEvade=(now:number)=>!duel.runtimeFault&&!duel.falling.hero&&now>=duel.defenceLockUntil&&!duel.plans.hero&&!moves.recovering(hero,now)&&moves.fighterAvailable("hero")&&
    ["ready","moving"].includes(fighters.hero.state)&&!movement.activity(hero.root);
  /** Put on the ground so often in a fight, and no more (KNOCKDOWN.perFight). */
  const mayFall=(id:"hero"|"enemy")=>duel.timesDown[id]<KNOCKDOWN.perFight;
  /** The knockdown a heavy blow brings this body (fallFor), and the ground it
   * covers; null: it staggers. */
  function knockedDown(target:AnimatedWarrior,blow:Flat|null,region:string|null|undefined,rolling:boolean,impact?:BodyImpactResult){
    const id=target===hero?"hero":"enemy",body=moves.skinned(target);
    if(!body||!mayFall(id))return null;
    const facing=target.root.getWorldQuaternion(new THREE.Quaternion()),inverse=facing.clone().invert();
    const own=(v:THREE.Vector3)=>v.applyQuaternion(inverse);
    const velocity=movement.velocityOf(target.root).setY(0),push=blow?new THREE.Vector3(blow.x,0,blow.z).normalize():null;
    let kind=fallFor({rolling,velocity:own(velocity.clone()),push:push&&own(push.clone()),region,overwhelms:impact?.kind==="down"});
    if(!kind)return null;
    // It goes down with the speed it had and what the blow adds to its mass.
    if(push&&impact)velocity.addScaledVector(push,impact.deltaMps);
    const mps=velocity.length();
    const plan=(k:FallId)=>{
      const f=body.knockdown(k,mps);
      if(!f)return null;
      const dir=new THREE.Vector3(f.heading.x,0,f.heading.z).applyQuaternion(facing).setY(0).normalize();
      // Down a slope a falling body goes further, up one less.
      const meters=f.meters*slopeSlide(gradeAlong(arenaGround,target.root.position.x,target.root.position.z,dir.x,dir.z));
      return {...f,dir,meters,room:openGround(dir,meters,false,target)};
    };
    let fall=plan(kind),why=rolling?"struck in its roll":`struck in the ${region??"body"} at ${mps.toFixed(1)} m/s`;
    if(!fall)return null;
    if(!rolling&&!fitsRoom(fall.meters,fall.room)){
      why+=`, ${fall.room.toFixed(1)} m free ahead`;kind="swept";fall=plan(kind);
      if(!fall)return null;
    }
    return {...fall,id:kind,why,meters:Math.min(fall.meters,fall.room)};
  }
  function flooredFrame(now:number):void{
    for(const [id,actor,volumes] of [["hero",hero,heroHitVolumes],["enemy",enemy,enemyHitVolumes]] as const){
      volumes.untouchable=!!moves.skinned(actor)?.limp;
      const floored=fighters[id].state==="floored";
      if(duel.wasFloored[id]&&!floored&&fighters[id].state!=="down")combatLog.add(now,"reaction",id,"is back on its feet");
      duel.wasFloored[id]=floored;
    }
  }
  /** A heavy blow taken in the air: the stagger waits for the landing. */
  function staggerFrame(now:number):void{
    for(const id of ["hero","enemy"] as const){
      const due=duel.staggerAfterRoll[id],actor=id==="hero"?hero:enemy,body=moves.skinned(actor);
      if(!due||body?.dodgeBody==="in_air"||body?.dodgeBody==="rolling")continue;
      duel.staggerAfterRoll[id]=null;
      // (Something else has the body since: another blow, a fall.)
      if(!body||(session.state.actors[id]?.hp??0)<=0||reeling(fighters[id].state))continue;
      movement.halt(actor.root,now);
      if(!moves.fighterEvent(actor,"hit",now,reactionTimeline("heavy")))continue;
      if(due.blow)body.hitFrom(due.blow,due.region);
      body.hitWeight("heavy");
      actor.play("hit_heavy");
      combatLog.add(now,"reaction",id,"comes up out of its roll staggering");
    }
  }
  function evadeFrame(now:number):void{
    if(!duel.evadeWish)return;
    const {jump,until,late}=duel.evadeWish;
    // Pressed too late for this blow: it waits for the blow to pass.
    if(late&&duel.presentation==="windup"&&session.state.pending&&now<=until)return;
    // A dodge pressed as the blow comes is the timed defence; earlier it
    // simply moves the body, and the blow meets it or not.
    const pending=session.state.pending;
    const option=!jump&&duel.presentation==="windup"&&pending?.defenderId==="hero"&&now>=duel.defenceLockUntil?
      session.legalReactions().find(o=>o.technique==="dodge"):undefined;
    if(option&&now>=defenseOpeningTick(pending!,option)-defenseBuffer.leadTicks){
      duel.evadeWish=null;moves.attemptDefense("dodge",now);
    }else if(heroMayEvade(now)){
      duel.evadeWish=null;
      if(!directEvade(now,jump))moves.notice(duel.stamina.winded("hero")?"OUT OF BREATH":"NO ROOM",true);
    }else if(now>until){duel.evadeWish=null;moves.notice("STILL RECOVERING",true);}
  }
  /** A jump leaves the ground with the velocity the body has: running, it is
   * a running jump in that direction and lands still running. */
  function directJump(body:SkinnedWarrior,now:number):boolean{
    const tier=heroJumpTier(),lame=duel.wounds.hero.lameness();
    const leave=takeoff(movement.velocityOf(hero.root),desired,FIGHTER_STATE_RULES.defending.maxSpeed*ROLL_SPEED_SHARE);
    const dir=new THREE.Vector3(leave.x,0,leave.z),speed=dir.length();
    if(speed>.01)dir.divideScalar(speed);
    const running=speed>=TRAVERSAL.runMps;
    body.jumpTier=tier&&lame<BODY_CONDITION.lameFrom?tier:"hop";
    // Thrown with the run's speed; gravity and the ground on its way decide
    // when it lands (JumpFlight), and the stick has the body again at once.
    const from=hero.root.position.clone(),room=speed>.1?openGround(dir,8,false):0;
    const ground=(t:number,y=0)=>{
      const m=Math.min(room,speed*t);
      return moves.support(from.x+dir.x*m,from.z+dir.z*m,from.y+y)-from.y;
    };
    let clip:string=LAB_TRAVERSAL.jump[runJumpKind(tier,lame)],flight=running?body.jump(clip,ground):null;
    if(!flight){clip=body.evasionBody("jump")?.clipId??"";flight=body.jump(clip,ground);}
    if(!flight)return false;
    const ms=flight.landSeconds*1000;
    if(!moves.fighterEvent(hero,"defend",now,defenceTimeline("dodge",ms,0,["evade"])))return false;
    body.suppressDodgeTravel();
    hero.play("dodge");
    const wants=speed*ms/1000,meters=Math.min(room,wants);
    if(meters>.01)movement.dodgeAway(hero.root,dir,now,ms*meters/wants,meters,t=>t,meters>wants-.01);
    if(running)headInto(dir,now,ms);
    duel.defenceLockUntil=duel.airUntil=now+ms;duel.airborne={at:now,from:from.y,flight};
    defenceShownAt.set("hero",now);
    duel.stamina.effort("hero","jump",JUMP_ABILITY.effortPoints[tier??"hop"],now);
    combatLog.add(now,"move","hero",`${running?"running ":""}jump (${clip}): ${speed.toFixed(1)} m/s off the ground, ${meters.toFixed(2)} m, lands after ${Math.round(ms)} ms ${(flight.base(ms/1000)*100).toFixed(0)} cm ${flight.base(ms/1000)<0?"lower":"higher"}`);
    return true;
  }
  function directDodge(body:SkinnedWarrior,now:number):boolean{
    const run=runDodge();
    const away=hero.root.position.clone().sub(enemy.root.position).setY(0).normalize();
    const dir=run?.dir??(desired.lengthSq()>.01?desired.clone().normalize():away);
    const side=dir.x*away.z-dir.z*away.x;
    const travel=Math.abs(side)<.48?"back":side>0?"right":"left";
    const curve=run??body.dodgeCurve(travel);
    // A clip in place hops its ground in one quick step, as a timed dodge does.
    const ms=curve?.ms??DODGE_STEP.ms;
    const meters=run?.meters??openGround(dir,Math.min(2,curve?.meters??DODGE_STEP.meters));
    if(!moves.fighterEvent(hero,"defend",now,defenceTimeline("dodge",ms,DEFENCE_RECOVERY_MS,["evade"])))return false;
    if(!run)body.pickDodge(travel);
    body.suppressDodgeTravel();
    hero.play("dodge");
    if(meters>.01)movement.dodgeAway(hero.root,dir,now,ms,meters,curve?.profile);
    if(run)headInto(dir,now,ms);
    duel.defenceLockUntil=now+ms+DEFENCE_RECOVERY_MS;
    defenceShownAt.set("hero",now);
    duel.evadeUntil=duel.defenceLockUntil+450;
    if(run)logRoll(run,now);
    return true;
  }
  function directAttack(kind:Branch,now:number){
    const weapon=session.state.actors.hero!.equippedId;
    if(moves.heroCounterOpen(now)&&moves.takeCounterWindow("hero",now))return;
    const busy=!!moves.handsOf("hero")?.busy;
    if(busy||!moves.isPlayerDecision()||now<duel.defenceLockUntil||!["ready","moving"].includes(fighters.hero.state)){
      // Kept and struck as soon as it may (the latest press wins).
      duel.evadeWish=null;
      duel.follow={kind,weapon,until:Math.max(now+750,session.strike("hero")?.impactTick??0,duel.defenceLockUntil)+1250};
      return;
    }
    const legal=session.legalAttacks("enemy",moves.strikeSeparation());
    const id=weapon==="fists"?"kick":moves.bowEquipped("hero")?(kind==="special"?"recover_shot":kind==="kick"?undefined:"quick_draw"):
      resolveBranch(kind,now<duel.chainUntil?duel.lastCut:"",legal);
    if(!id||!legal.includes(id)){moves.notice("UNAVAILABLE · CHECK WEAPON AND ENERGY",true);return}
    moves.startPlayerAttack(now,false,undefined,undefined,id);
    if(session.strike("hero")?.moveId===id){
      duel.lastCut=id;duel.chainUntil=session.strike("hero")!.impactTick+1250;
      combatLog.add(now,"input","hero","manual "+kind+" → "+id);
    }
  }
  // The stick owns its heading through a camera cut. Explicit lock uses
  // target-relative strafe, with no dependency on camera animation.
  const cameraForward=new THREE.Vector3();
  const torsoScreen=new THREE.Vector3(),headScreen=new THREE.Vector3(),bowScreen=new THREE.Vector2(),drawOffset=new THREE.Vector2();
  function trackBow(c:DirectControls){
    camera.updateMatrixWorld();
    const visible=enemyHitVolumes.visibleRegionIds;
    const center=visible.includes("torso")?"torso":visible[0];
    if(!center){aimCursor.recenter();return}
    enemyHitVolumes.aimCenter(center,torsoScreen).project(camera);
    if(visible.includes("head"))enemyHitVolumes.worldCenter("head",headScreen).project(camera);
    else headScreen.copy(torsoScreen);
    if(torsoScreen.z>1||torsoScreen.z< -1){aimCursor.recenter();return}
    // Use apparent body size, including a leaning opponent. Do not pull a
    // deliberate offset back to the centre or choose a different hit region.
    const scale=THREE.MathUtils.clamp(Math.hypot((headScreen.x-torsoScreen.x)*camera.aspect,
      headScreen.y-torsoScreen.y),.04,.65);
    // (Let go, the control's own offset is back at zero: the shot keeps its.)
    if(duel.heldDraw&&duel.heldDraw.releasedAt===null)drawOffset.set(c.aimX,c.aimY);
    const {x,y}=drawOffset;
    bowScreen.set(torsoScreen.x+x*scale/camera.aspect,torsoScreen.y+y*scale);
    const legs=y<-.43;
    if(legs||(Math.abs(x)>.19&&y<.65))
      enemyHitVolumes.assistLimb(camera,bowScreen,scale,legs);
    aimCursor.absolute(bowScreen.x,bowScreen.y,"touch");
  }
  /** A held strike draws the bow as soon as the hero may. */
  function drawWhenFree(now:number):void{
    if(now>=duel.defenceLockUntil&&moves.isPlayerDecision()&&["ready","moving"].includes(fighters.hero.state)&&!moves.heroCounterOpen(now)&&!moves.heroCounterRising(now)&&
      session.legalAttacks("enemy",movement.separation(hero.root,enemy.root)).includes("arrow"))moves.strikePress("mouse");
  }
  function directFrame(c:DirectControls,now:number,dt:number){
    if(duel.presentation==="intro"||duel.presentation==="boss_transition"||session.state.phase==="complete"){
      if(c.events.length||c.owners.size||duel.preparing!==null||duel.follow)c.clear();
      if(session.state.phase==="complete")c.label("Duel over · Pause to restart");
      return;
    }
    if(binding.active){
      c.rotate(targetYaw(),dt,false);
      while(c.events.length&&c.events[0]!.time<=now+1e-6){
        const {action,phase}=c.events.shift()!;
        if(phase!=="down")continue;
        if(action==="strike"||action==="heavy")binding.choose("push");
        if(action==="guard")binding.choose("redirect");
        if(action==="kick"||action==="technique")binding.choose("strike");
        if(action==="dodge"||action==="cancel")binding.choose("release");
      }
      if(c.axis().y<-.65)binding.choose("release");
      c.label("Weapon bind");
      return;
    }
    const bow=moves.bowEquipped("hero"),guard=c.held("guard");
    c.rotate(targetYaw(),dt,bow&&(guard||!!duel.heldDraw));
    const {x,y}=c.axis();
    const magnitude=Math.hypot(x,y);
    if(hybrid){
      if(magnitude<=.08)c.movementYaw=null;
      else if(c.movementYaw===null){
        camera.getWorldDirection(cameraForward);
        c.movementYaw=Math.atan2(cameraForward.x,cameraForward.z);
      }
    }
    const yaw=c.mode==="lock"?targetYaw():(c.movementYaw??c.yaw);
    const spent=duel.stamina.winded("hero");
    if(spent)c.releaseSprint();
    const sprint=c.held("sprint")&&!guard&&!spent&&duel.wounds.hero.lameness()<BODY_CONDITION.lameFrom;
    const top=movement.limitsOf(hero.root).topMps;
    let pace=Math.min(top,sprint?7:guard?1.65:3.1);
    if(hybrid){
      const analog=!!(c.x||c.y);
      // (A walk on a hurt leg is slower too, as an opponent's is.)
      const base=(analog?stickPace(magnitude):magnitude*(sprint?5.35:3.25))*lameSpeed(duel.wounds.hero.lameness());
      // Even with sprint lock, feathering the stick toward neutral must
      // brake the body instead of maintaining full speed until release.
      const speed=c.sprintLocked&&sprint?Math.max(base,4.4*THREE.MathUtils.smoothstep(magnitude,.12,STICK_SPRINT.from)):base;
      const cap=guard?1.85:sprint?5.35:4;
      pace=magnitude>0?Math.min(top,cap,speed)/magnitude:0;
      if(duel.heldDraw&&c.precisionSlow&&!c.slowUsed&&Math.hypot(c.aimX,c.aimY)>.15){
        c.slowUsed=true;labSlowMotion(.72,420,140);
      }
    }
    // Out of breath it walks until some is back.
    if(spent)pace=Math.min(pace,WINDED.walkMps/Math.max(magnitude,1));
    desired.set(y*Math.sin(yaw)-x*Math.cos(yaw),0,y*Math.cos(yaw)+x*Math.sin(yaw)).multiplyScalar(pace);
    if(duel.fetching!==null){
      const near=moves.lyingNear("hero"),stop=!near||now>duel.fetching||duel.preparing!==null||!!duel.heldDraw||!!duel.evadeWish||!!duel.follow;
      if(stop)duel.fetching=null;
      else if(moves.freeHands("hero",now)){
        // Running at it, it keeps running until it can slide by it.
        const mps=movement.speedOf(hero.root,now),run=mps>=SNATCH.slideMps&&near.meters>1&&duel.stamina.share("hero")>WINDED.atShare;
        const go=run?near.at.clone().sub(hero.root.position).setY(0).setLength(Math.max(mps,SNATCH.slideMps+.3)):moves.walkToWeapon("hero",near.at,now,2.4);
        if(run&&moves.slideForWeapon("hero",now)){duel.fetching=null;desired.set(0,0,0);}
        else if(go)desired.copy(go);
        else{duel.fetching=null;desired.set(0,0,0);moves.pickUpWeapon("hero",near,now);}
      }
    }
    if(duel.paired){
      // Both have their hands full (pairedFrame): nothing is asked of them.
      desired.set(0,0,0);duel.follow=null;duel.evadeWish=null;duel.preparing=null;
      c.events.length=0;c.label(duel.paired.sequence.says.label);
      return;
    }
    while(c.events.length && c.events[0]!.time<=now+1e-6){
      const {action,phase,time}=c.events.shift()!;
      if(action==="wheel"){
        c.wheelGesture(phase,time);
        continue;
      }
      if(action==="strike"||action==="heavy"){
        if(phase==="cancel"){interruptDirect();continue}
        if(phase==="down"){
          if(duel.preparing!==null||duel.heldDraw||moves.recovering(hero,now)&&!bow)continue;
          if(moves.heroCounterOpen(now)&&moves.takeCounterWindow("hero",now))continue;
          duel.preparing=time;
          c.slowUsed=false;
          if(bow)drawWhenFree(now);
        }else if(duel.preparing!==null){
          const held=time-duel.preparing;duel.preparing=null;
          if(duel.heldDraw){
            if(held<200&&session.legalAttacks("enemy",movement.separation(hero.root,enemy.root)).includes("quick_draw")){
              moves.strikeCancel("quick shot");directAttack("light",now);
            }else{
              if(hybrid)trackBow(c);
              moves.strikeRelease("mouse");
            }
          }else if(bow&&held>=200){
            // Held, but the body was never free to draw: nothing is on the
            // string, so nothing is loosed. (It nocked and shot in one go,
            // out of a hold that had shown no draw and no marker.)
            combatLog.add(now,"input","hero",`lets go after ${Math.round(held)} ms with no arrow drawn (the body was not free)`);
            moves.notice("NOT DRAWN",true);
          }else{
            const kind=action==="heavy"?"heavy":branch(held);
            directAttack(kind!=="light"||bow?kind:now<duel.airUntil&&duel.airUntil-now<300?"descending":
              now<duel.evadeUntil?"evade":sprint&&movement.speedOf(hero.root,now)>3?"running":"light",now);
          }
        }
        continue;
      }
      if(phase!=="down")continue;
      if(action==="lock")c.mode=c.mode==="lock"?(hybrid?"assist":"free"):"lock";
      if(action==="camera"&&hybrid){c.orbit=0;c.mode="assist"}
      if(action==="camera"&&!hybrid)c.mode=c.mode==="free"?"assist":c.mode==="assist"?"lock":"free";
      if(action==="cancel"){interruptDirect();c.wheel(false)}
      if(action==="bow"||action==="sword"){
        interruptDirect();c.wheel(false);
        if(now>=duel.defenceLockUntil||moves.handsOf("hero"))moves.changeWeapon(action);
      }
      if(action==="hands"){interruptDirect();c.wheel(false);moves.handsAction(now)}
      if(action==="pickup"){interruptDirect();c.wheel(false);moves.pickUpAction(now)}
      if(action==="swap"){
        interruptDirect();c.wheel(false);
        if(now>=duel.defenceLockUntil||moves.handsOf("hero"))moves.changeWeapon(moves.otherWeapon());
      }
      if(action==="kick"||action==="technique"||action==="special"){
        interruptDirect();c.wheel(false);directAttack(action,now);
      }
      if(action==="guard"&&!bow){interruptDirect()}
      if(action==="guard"&&duel.presentation==="windup"&&!duel.heldDraw&&now>=duel.defenceLockUntil&&
         session.legalReactions().some(o=>o.technique!=="dodge")){
        interruptDirect();moves.attemptDefense("parry",now);
      }
      if(action==="jump"||action==="dodge"){
        // The way the stick points is the way it goes.
        const way=desired.clone();
        interruptDirect();desired.copy(way);
        duel.evadeWish={jump:action==="jump",until:now+EVADE_BUFFER_MS};
      }
    }
    evadeFrame(now);
    if(duel.weaponWish){if(now>duel.weaponWish.until)duel.weaponWish=null;else moves.changeWeapon(duel.weaponWish.to)}
    // Still held as the body comes free (after a blow, a dodge, a shot): it draws now.
    if(bow&&duel.preparing!==null&&!duel.heldDraw&&(c.held("strike")||c.held("heavy")))drawWhenFree(now);

    if(duel.follow){
      // (Pressed while the hands were at work: struck with what they come up with.)
      if(now>duel.follow.until||duel.follow.weapon!=="fists"&&duel.follow.weapon!==session.state.actors.hero!.equippedId||moves.recovering(hero,now))duel.follow=null;
      else if(!moves.handsOf("hero")?.busy&&now>=duel.defenceLockUntil&&moves.isPlayerDecision()&&["ready","moving"].includes(fighters.hero.state)){
        const kind=duel.follow.kind;duel.follow=null;directAttack(kind,now);
      }
    }
    const pending=session.state.pending;
    if(guard&&!bow&&duel.presentation==="windup"&&pending?.defenderId==="hero"&&!session.activeDefense){
      const option=session.legalReactions().find(o=>o.technique==="weapon_deflect");
      const key=pending.startedTick+"/"+pending.hitIndex;
      if(option&&key!==duel.guardKey&&now>=defenseOpeningTick(pending,option)){
        duel.guardKey=key;moves.attemptDefense("parry",now);
      }
    }
    // Past a dodge's or jump's recovery the stick takes over from the rest of
    // its clip (blended from the pose shown).
    if(fighters.hero.state==="defending"&&now>=duel.defenceLockUntil&&desired.lengthSq()>.01&&!movement.activity(hero.root)&&
       !session.activeDefense&&!moves.rollPending("hero")&&!moves.skinned(hero)?.kneeling){
      moves.fsm(hero).settle(now,false);hero.play("idle");
    }
    if(!movement.activity(hero.root)&&!moves.recovering(hero,now)&&!moves.skinned(hero)?.kneeling&&
       ["ready","moving"].includes(fighters.hero.state)&&now>=duel.defenceLockUntil&&!session.strike("hero")){
      if(duel.preparing!==null){
        const share=THREE.MathUtils.smoothstep(now-duel.preparing,0,360);
        desired.multiplyScalar(hybrid?1-share*(bow?.32:.42):.5);
      }
      if((desired.lengthSq()>.001||movement.speedOf(hero.root,now)>.2)&&fighters.hero.state==="ready")
        moves.fighterEvent(hero,"move",now);
      // A sprint runs the way it goes (steerFacing), not sideways at the target.
      duel.sprinting=sprint&&desired.length()>3.3&&!duel.heldDraw&&duel.preparing===null;
      movement.drive(hero.root,desired,now,hybrid);
    }else if(hybrid){
      duel.sprinting=false;
      movement.clearDrive(hero.root);
    }
    const cue=now<duel.airUntil?"Airborne":duel.heldDraw?"Draw":duel.preparing!==null?(bow?"Wait":branch(now-duel.preparing)):
      guard?bow?"Aim":"Guard":duel.follow?"Follow-up":spent?"Out of breath":sprint?"Sprint":"";
    moves.weaponButtons(c);
    c.label([bow?"Bow":session.state.actors.hero!.equippedId!=="fists"?"Sword":moves.handsOf("hero")?.busy?"Drawing":"Bare hands",hybrid?(c.mode==="lock"?"Locked":""):c.mode,cue].filter(Boolean).join(" · "));
  }
  const focusPoint=new THREE.Vector3(),viewDir=new THREE.Vector3();
  function directView(c:DirectControls){
    const aim=moves.bowEquipped("hero")&&(c.held("guard")||moves.markerShown());
    const yaw=c.yaw;
    const distance=aim?2.2:camera.aspect<1?5.4:3.6;
    focusPoint.copy(hero.root.position);
    focusPoint.y+=1.45;
    const shoulder=aim?.44:Math.min(.55,camera.aspect*.6);
    focusPoint.x-=Math.cos(yaw)*shoulder;
    focusPoint.z+=Math.sin(yaw)*shoulder;
    viewDir.set(Math.sin(yaw)*Math.cos(c.pitch),-Math.sin(c.pitch),Math.cos(yaw)*Math.cos(c.pitch));
    // Sweep from shoulder to camera so what is between shortens the boom.
    clearView(focusPoint,camera.position.copy(focusPoint).addScaledVector(viewDir,-distance),viewScene);
    camera.lookAt(focusPoint.add(viewDir));
    camera.fov=aim?46:60;
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    aimCursor.recenter();
    page.aimMarker.hidden=!aim;
  }
  return {targetYaw,interruptDirect,openGround,logRoll,runDodge,rollAlong,headInto,mayFall,knockedDown,flooredFrame,
    staggerFrame,trackBow,directFrame,directView};
}
