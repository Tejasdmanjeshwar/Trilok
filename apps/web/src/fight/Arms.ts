import {type Held, EXCHANGE, armGivesOut, PICK_UP, type CarryItem, snatchWay, SNATCH} from "../actors/WeaponCarry";
import * as THREE from "three";
import {defenceTimeline} from "../combat/ActionTimeline";
import {BODY_CONDITION} from "../combat/BodyCondition";
import {DirectControls} from "../input/DirectControls";
import {TRAVERSAL} from "../movement/Traversal";
import {WINDED} from "../combat/FighterStamina";
import {PURSUIT} from "@trilok/combat-ai";
import {walkable} from "../movement/Route";
import type {Fight, Id} from "./Fight";
import type {Moves} from "./Moves";
import {DEFENCE_RECOVERY_MS} from "./tuning";

/** The winner stands a while before it puts its weapon away (ms). */
const SHEATHE_AFTER_MS=2600;
/** The hero this near, an opponent takes its weapon up on the move (m). */
const SNATCH_THREAT_METERS=4.5;

/** What it needs of the rest of the fight. */
export type ArmsNeeds=Pick<Moves,
  "bowEquipped"|"conditionOf"|"enemyDropsPlan"|"enemyStartWeapon"|"fighterAvailable"|"fighterEvent"|"fsm"|
  "looseBow"|"mobility"|"notice"|"openGround"|"recovering"|"rollAlong"|"showEnemyIntent"|"skinned"|"strikeCancel"|
  "updateHud">;
/** Drawing, sheathing, switching, dropping and picking up weapons. */
export function createArms(fight:Fight,moves:ArmsNeeds){
  const {duel,skinnedActors,legacyMotion,hero,enemy,session,fighters,combatLog,sound,movement,defenceShownAt,arenaBare}=fight;
  const bodyOf=(id:Id)=>skinnedActors&&!legacyMotion?moves.skinned(id==="hero"?hero:enemy):undefined;
  const handsOf=(id:Id)=>bodyOf(id)?.carried;
  /** Its body is built and its weapons are on it. */
  const carries=(id:Id)=>Object.keys(handsOf(id)?.places??{}).length>0;
  const weaponIn=(id:Id,held:Held):string=>held==="none"?"fists":
    session.state.actors[id]!.loadoutIds.find(w=>w.includes("bow")===(held==="bow"))??"fists";
  const freeHands=(id:Id,now:number):boolean=>moves.fighterAvailable(id)&&!duel.plans[id]&&!moves.recovering(id==="hero"?hero:enemy,now)&&
    ["ready","moving"].includes(fighters[id].state)&&duel.pickingUp[id]===null;
  function weaponsFrame(now:number):void{
    for(const id of ["hero","enemy"] as const){
      const body=bodyOf(id),actor=session.state.actors[id];
      if(!body||!actor||!carries(id)||duel.paired)continue;
      if(duel.pickingUp[id]!==null){
        if(fighters[id].state!=="defending")duel.pickingUp[id]=null;
        else if(now>=duel.pickingUp[id]!){duel.pickingUp[id]=null;moves.fsm(id==="hero"?hero:enemy).settle(now,false);body.play("idle");}
      }
      const down=duel.reaching[id];
      if(down&&body.carried.places[down]!=="ground"){
        duel.reaching[id]=null;combatLog.add(now,"move",id,`has its ${down} in hand again`);sound.play("ui");
      }else if(down&&fighters[id].state!=="defending"){
        duel.reaching[id]=null;combatLog.add(now,"move",id,`comes up without its ${down}: broken off, or out of its hand's reach`);
      }
      if(session.state.phase==="complete"){
        // The one left standing puts its weapon away.
        if(duel.weaponsOut&&actor.hp>0&&now-duel.phaseAt>SHEATHE_AFTER_MS&&fighters[id].state!=="down"){
          duel.weaponsOut=false;body.atEase(true);body.play("idle");body.carry("none");
        }
        continue;
      }
      if(!duel.weaponsOut||actor.hp<=0||session.strike(id))continue;
      // Both hands full of two weapons, or a shield still slung: seen to.
      const {places,busy,held}=body.carried;
      if(!busy&&held!=="none"&&freeHands(id,now)&&(held==="bow"?["main","offhand","shield"] as const:["offhand","shield"] as const)
        .some(i=>places[i]===(held==="bow"?"hand":"body")))body.carry(held);
      tendArms(id,now);
      const hands=body.carried,want=weaponIn(id,hands.busy?"none":hands.held);
      const lost=([["bow","bow"],["main","melee"]] as const).filter(([i])=>hands.places[i]==="ground").map(([,h])=>weaponIn(id,h));
      if(want===actor.equippedId&&lost.join()===(actor.lostIds??[]).join())continue;
      session.rearm(id,want,lost);
      moves.looseBow(id,now);
      if(id==="enemy"&&want!=="fists")duel.enemyThinkAt=Math.min(duel.enemyThinkAt,now);
      moves.updateHud();
    }
  }
  /** Owner (25 Dec): the arm that strikes, or draws the string, too badly hurt
   * for it, the weapon goes over to the other hand: at the first moment with
   * its hands free and no blow on its way. Its gear is made ready before. */
  function tendArms(id:Id,now:number):void{
    const body=bodyOf(id),{arm}=moves.conditionOf(id);
    if(!body)return;
    const main=body.mainHand;
    if(arm[main]<EXCHANGE.hurt*.5||arm[main]<arm[main==="left"?"right":"left"]||!body.readyOtherHand())return;
    if(!armGivesOut(arm,main)||session.strike(id==="hero"?"enemy":"hero")||!freeHands(id,now)||id==="hero"&&!!duel.heldDraw)return;
    const two=body.swinging==="both",to=main==="left"?"right":"left",ms=body.changeHands();
    if(ms===null)return;
    weaponsFrame(now);
    combatLog.add(now,"move",id,`its ${main} arm is too hurt to ${moves.bowEquipped(id)?"draw":two?"lead":"strike"} with: ${two?`leads with the ${to} hand`:`goes over to the ${to} hand`} (ready in ${Math.round(ms)} ms)`);
  }
  /** Before the fight both stand with their weapons on them; it opens with
   * both drawing. */
  function sheathed():void{
    for(const id of ["hero","enemy"] as const){
      const body=bodyOf(id);
      if(body&&carries(id)&&body.carried.held!=="none"){body.arrange("none");body.atEase(true);}
    }
  }
  function drawWeapons(now:number):void{
    sheathed();duel.weaponsOut=true;
    for(const id of ["hero","enemy"] as const){
      bodyOf(id)?.atEase(false);
      if(bodyOf(id))switchWeapon(id,id==="hero"||moves.enemyStartWeapon()==="bow"?"bow":"melee",now);
    }
  }
  function switchWeapon(id:Id,to:Held,now:number,drop=false):boolean{
    const body=bodyOf(id),actor=id==="hero"?hero:enemy;
    if(!body)return false;
    if(id==="hero"&&duel.heldDraw)moves.strikeCancel("weapon switch");
    if(body.actionState!=="idle")actor.play("idle");
    const {held}=body.carried,ms=body.carry(to,{drop});
    if(ms===null)return false;
    moves.looseBow(id,now);
    weaponsFrame(now);
    sound.play("ui");
    combatLog.add(now,"move",id,`${[held==="none"?"":drop?"lets go of its weapon":"puts its weapon away",to==="none"?"":`draws its ${to==="bow"?"bow":"blade"}`].filter(Boolean).join(" and ")}: ready in ${Math.round(ms)} ms`);
    return true;
  }
  /** Its own weapon lying nearest, within reach of the way up or down. */
  function lyingNear(id:Id){
    const at=(id==="hero"?hero:enemy).root.position;
    return (bodyOf(id)?.lying()??[]).map(w=>({...w,meters:Math.hypot(w.at.x-at.x,w.at.z-at.z)}))
      .filter(w=>Math.abs(w.at.y-at.y)<.7).sort((a,b)=>a.meters-b.meters)[0];
  }
  /** The walk to where its hand comes down on the weapon (m/s), or null once
   * it stands there. */
  function walkToWeapon(id:Id,at:THREE.Vector3,now:number,most:number):THREE.Vector3|null{
    const root=(id==="hero"?hero:enemy).root,way=at.clone().sub(root.position).setY(0);
    if(way.lengthSq()<1e-3)way.set(Math.sin(root.rotation.y),0,Math.cos(root.rotation.y));
    const left=way.length()-PICK_UP.standOff*(bodyOf(id)?.heightMeters??1.75)/1.75;
    if(Math.abs(left)<.13&&movement.speedOf(root,now)<PICK_UP.mps)return null;
    return way.normalize().multiplyScalar(Math.sign(left)*Math.min(most,Math.abs(left)*3.4));
  }
  function pickUpWeapon(id:Id,weapon:{readonly item:CarryItem;readonly at:THREE.Vector3},now:number):boolean{
    const body=bodyOf(id),actor=id==="hero"?hero:enemy;
    if(!body||!freeHands(id,now))return false;
    const ms=body.pickUp(weapon.item);
    if(ms===null)return false;
    if(!moves.fighterEvent(actor,"defend",now,defenceTimeline("dodge",ms,0,["evade"]))){body.play("idle");return false;}
    // It turns to it as it goes down.
    const way=weapon.at.clone().sub(actor.root.position);
    movement.halt(actor.root,now);
    duel.rollFacing={id,yaw:Math.atan2(way.x,way.z),ends:now+ms};
    duel.pickingUp[id]=now+ms;duel.reaching[id]=weapon.item;
    if(id==="hero")duel.defenceLockUntil=now+ms;else duel.enemyDefenceLockUntil=now+ms;
    weaponsFrame(now);
    combatLog.add(now,"move",id,`bends down for its ${weapon.item} (${Math.round(ms)} ms, open to a blow)`);
    return true;
  }
  /** Which of its weapons on the ground a roll that way can take up, and how
   * it must go to do it. One already armed takes only what its other hand can
   * hold beside what it has (then puts one of them away). */
  function snatchable(id:Id,dir:THREE.Vector3,move:{readonly meters:number;readonly profile:(t:number)=>number;readonly lowAt:number}){
    const body=bodyOf(id),actor=id==="hero"?hero:enemy;
    if(!body||!carries(id))return null;
    const {held,places}=body.carried;
    for(const weapon of body.lying()){
      if(held!=="none"&&!(weapon.item==="main"&&places.bow==="hand"))continue;
      const at=actor.root.position;
      if(Math.abs(weapon.at.y-at.y)>.7)continue;
      const way=snatchWay({x:weapon.at.x-at.x,z:weapon.at.z-at.z},dir,move,body.handOf(weapon.item));
      if(!way)continue;
      const along=new THREE.Vector3(way.dir.x,0,way.dir.z);
      if(moves.openGround(along,way.meters,true,actor)>=way.meters-.05)return {item:weapon.item,dir:along,meters:way.meters};
    }
    return null;
  }
  /** Out of a run it goes down and slides by its weapon, and has it as it
   * comes up. Whether it does. */
  function slideForWeapon(id:Id,now:number):boolean{
    const body=bodyOf(id),actor=id==="hero"?hero:enemy,velocity=movement.velocityOf(actor.root).setY(0),mps=velocity.length();
    if(!body||mps<SNATCH.slideMps||!freeHands(id,now)||(duel.wounds[id].lameness()>=BODY_CONDITION.lameFrom))return false;
    const slide=body.slide(mps),grab=slide&&snatchable(id,velocity.normalize(),{...slide,lowAt:SNATCH.slide.lowAt});
    // (Too far yet: it runs on until a slide covers it.)
    if(!slide||!grab||grab.meters>slide.meters*1.1){body.cancelEscapeRoll();return false;}
    if(!moves.fighterEvent(actor,"defend",now,defenceTimeline("dodge",slide.ms,0,["evade"]))){body.cancelEscapeRoll();return false;}
    body.snatch(grab.item);duel.reaching[id]=grab.item;
    body.suppressDodgeTravel();actor.play("dodge");
    movement.dodgeAway(actor.root,grab.dir,now,slide.ms,grab.meters,slide.profile);
    duel.rollFacing={id,yaw:Math.atan2(grab.dir.x,grab.dir.z),ends:now+slide.ms};
    if(id==="hero"){duel.defenceLockUntil=now+slide.ms;defenceShownAt.set("hero",now);}else duel.enemyDefenceLockUntil=now+slide.ms;
    duel.stamina.effort(id,"slide",SNATCH.slidePoints,now);
    combatLog.add(now,"move",id,`slides for its ${grab.item}: ${grab.meters.toFixed(2)} m in ${Math.round(slide.ms)} ms at ${mps.toFixed(1)} m/s`);
    return true;
  }
  /** Torn out of its hand by a blow. */
  function disarm(id:Id,item:CarryItem,way:THREE.Vector3,why:string,now:number):boolean{
    const push=way.clone().setY(0);
    if(!bodyOf(id)?.letGo(item,push.lengthSq()>1e-6?push.setLength(1.3).setY(.9):new THREE.Vector3(0,.9,0)))return false;
    weaponsFrame(now);
    combatLog.add(now,"contact",id,`is disarmed: its ${item} is torn out of its hand (${why})`);
    moves.notice(id==="hero"?"DISARMED · Pick it up, or switch weapon":"ENEMY DISARMED",id==="hero");
    if(id==="hero"){duel.follow=null;duel.weaponWish=null;}
    else{
      if(duel.plans.enemy){movement.halt(enemy.root,now);moves.enemyDropsPlan("its attack",now,"its weapon is gone");}
      // (Not before the weapon has come down: until then it lies nowhere.)
      duel.enemyThinkAt=now+Math.max(900,duel.enemyBrain.profile.perceptionDelayTicks);
    }
    return true;
  }
  /** It goes to its weapon and takes it up: bending down over it, or, running
   * at it, sliding by it. Whether there is one near enough. */
  function fetchWeapon(now:number):boolean{
    const near=lyingNear("hero");
    if(!near)return false;
    const running=movement.speedOf(hero.root,now)>=SNATCH.slideMps;
    if(near.meters>(running?2.2:1)*PICK_UP.reachMeters)return false;
    duel.fetching=now+(running?1800:2600);
    return true;
  }
  /** G: takes up its weapon where it is by it, else lets go of the one in hand. */
  function handsAction(now:number):void{
    if(fetchWeapon(now))return;
    if(freeHands("hero",now)&&handsOf("hero")?.held!=="none")switchWeapon("hero","none",now,true);
  }
  /** What a switch draws: the one not in hand (or on its way to it). */
  function otherWeapon():"bow"|"sword"{
    const hands=carries("hero")?handsOf("hero"):undefined;
    if(!hands)return moves.bowEquipped("hero")?"sword":"bow";
    if(duel.weaponWish)return duel.weaponWish.to==="bow"?"sword":"bow";
    return hands.held==="melee"||hands.held==="none"&&hands.places.main!=="body"?"bow":"sword";
  }
  /** The two weapon buttons (DirectControls.quick). */
  function weaponButtons(c:DirectControls):void{
    const hands=carries("hero")?handsOf("hero"):undefined,to=otherWeapon();
    c.quick(hands&&hands.places[to==="bow"?"bow":"main"]!=="body"?null:to,!!hands&&Object.values(hands.places).includes("ground"));
  }
  /** The button: only ever takes up. */
  function pickUpAction(now:number):void{
    if(fetchWeapon(now))return;
    const near=lyingNear("hero");
    moves.notice(near?`YOUR WEAPON IS ${near.meters.toFixed(0)} M AWAY`:"NOTHING OF YOURS TO PICK UP",true);
  }
  function enemyRollsForWeapon(at:THREE.Vector3,now:number):boolean{
    const body=bodyOf("enemy"),dir=at.clone().sub(enemy.root.position).setY(0);
    if(!body||dir.length()<1.1||moves.mobility("enemy").speed<.8)return false;
    const run=moves.rollAlong("enemy",dir.normalize(),TRAVERSAL.rollMps);
    if(!run?.grab||!moves.fighterEvent(enemy,"defend",now,defenceTimeline("dodge",run.ms,DEFENCE_RECOVERY_MS,["evade"]))){body.cancelEscapeRoll();return false;}
    body.suppressDodgeTravel();enemy.play("dodge");
    movement.dodgeAway(enemy.root,run.dir,now,run.ms,run.meters,run.profile);
    duel.rollFacing={id:"enemy",yaw:Math.atan2(run.dir.x,run.dir.z),ends:now+run.ms};
    duel.enemyDefenceLockUntil=now+run.ms+DEFENCE_RECOVERY_MS;duel.reaching.enemy=run.grab;
    combatLog.add(now,"move","enemy",`rolls for its ${run.grab}: ${run.meters.toFixed(2)} m in ${Math.round(run.ms)} ms`);
    return true;
  }
  /** An empty-handed opponent draws what it still carries, else goes for what
   * it lost. Whether its hands (or its legs) have it now. */
  function enemyRearms(now:number):boolean{
    const hands=handsOf("enemy");
    if(!hands||!duel.weaponsOut)return false;
    if(hands.busy)return true;
    if(hands.held!=="none"||!freeHands("enemy",now))return false;
    const far=movement.separation(enemy.root,hero.root)>5,ready=(["bow","main"] as const).filter(i=>hands.places[i]==="body");
    const draw=ready.find(i=>(i==="bow")===far)??ready[0];
    if(draw&&switchWeapon("enemy",draw==="bow"?"bow":"melee",now)){moves.showEnemyIntent("DRAWS ITS WEAPON");return true;}
    const near=lyingNear("enemy");
    if(!near||near.meters>9)return false;
    // With the hero close it does not stop to bend down: it slides or dives by it.
    if(movement.separation(enemy.root,hero.root)<SNATCH_THREAT_METERS&&duel.stamina.share("enemy")>WINDED.atShare&&(slideForWeapon("enemy",now)||enemyRollsForWeapon(near.at,now))){
      moves.showEnemyIntent("GOES FOR ITS WEAPON");return true;
    }
    const go=walkToWeapon("enemy",near.at,now,Math.min(PURSUIT.runMps*moves.mobility("enemy").speed,movement.limitsOf(enemy.root).topMps));
    if(!go){
      if(pickUpWeapon("enemy",near,now))moves.showEnemyIntent("PICKS UP ITS WEAPON");
      return true;
    }
    if(!walkable(enemy.root.position,near.at,arenaBare))return false;
    if(fighters.enemy.state!=="moving"&&!moves.fighterEvent(enemy,"move",now))return true;
    if(moves.skinned(enemy)?.actionState!=="idle")enemy.play("idle");
    moves.showEnemyIntent("GOES FOR ITS WEAPON");
    movement.drive(enemy.root,go,now);
    return true;
  }
  return {bodyOf,handsOf,carries,freeHands,weaponsFrame,sheathed,drawWeapons,switchWeapon,lyingNear,walkToWeapon,
    pickUpWeapon,snatchable,slideForWeapon,disarm,handsAction,otherWeapon,weaponButtons,pickUpAction,enemyRearms};
}
