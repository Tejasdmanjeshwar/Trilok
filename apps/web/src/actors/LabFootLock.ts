import * as THREE from "three";
import {carryingPivot,contactsAt,footContacts,plantFoot,type FootContacts,type FootPivot} from "../characters/geometry/ReverseFoot";
import {lowestSkin,type SkinPoint} from "../characters/geometry/BodySkin";

/**
 * C6.6 rework R1: planted feet stay put (foot locking, the usual last step
 * after matching the gait to the ground speed).
 *
 * While the body travels, a foot that comes down (near its recent lowest
 * height, barely moving vertically) is anchored where it landed. Until the
 * clip lifts it again, a two-bone leg solve (hip and knee) holds the ankle
 * so the foot stays on its anchor; the hold lets go when the foot lifts or
 * would have to stretch more than `MAX_REACH` from the clip's pose. It takes
 * hold at once (the anchor is where the foot lands, so nothing moves) and
 * eases out, so the leg never snaps.
 *
 * The foot is the shared reverse foot (ReverseFoot.ts; owner, 18 Dec): the
 * same heel, ball and toe-tip contacts as the Studio's planted feet, and
 * the same order for which one carries the foot (the heel from touchdown,
 * the ball once the heel lifts, the tips once the ball does). Same rules
 * for every fighter and for posing by hand.
 */
const PLANT_HEIGHT=.03,PLANT_VERTICAL_SPEED=.25,MAX_REACH=.14;
/** Owner (19 Dec, legs flapping): a hold comes in and goes out over this
 * (s), on a smoothstep (it was 0.08 s linear: the foot started and stopped
 * at full speed, a knee jolt each time). */
const EASE_SECONDS=.12;
const smooth=(x:number)=>{const k=Math.max(0,Math.min(1,x));return k*k*(3-2*k);};
/** A residual correction fades out between `fadeFrom` and 1 of MAX_REACH
 * instead of cutting off there (a cut dropped up to 14 cm in a frame). */
const RESIDUAL_FADE_FROM=.7;
/** A step's lift (share of its height) at `k` of the step: up quickly
 * (ease-out over the first `rise`), down softly (smoothstep over the last
 * `fall`). Owner (19 Dec): the square root of a sine it was left the ground
 * at infinite speed, a knee snap on each step's first frame; a plain sine
 * left it so slowly the foot skimmed the floor (walking slide 0.18 -> 0.31). */
export const STEP_LIFT={rise:.3,fall:.3,
  /** The foot travels over the step's middle: it lifts for this share of
   * the step before it moves, and is over its landing this share before it
   * comes down (moving at both ends, a 0.24 s step scuffed the floor at
   * about 1 m/s). */
  hold:.15};
export const stepLift=(k:number)=>{
  if(k<=0||k>=1)return 0;
  if(k<STEP_LIFT.rise){const u=k/STEP_LIFT.rise;return 1-(1-u)*(1-u);}
  if(k>1-STEP_LIFT.fall)return smooth((1-k)/STEP_LIFT.fall);
  return 1;
};
const residualShare=(len:number)=>1-smooth((len/MAX_REACH-RESIDUAL_FADE_FROM)/(1-RESIDUAL_FADE_FROM));
const GROUND_WINDOW_SECONDS=1.2;
/** F batch: with the clip's stance given, a contact within this of the
 * foot's lowest is on the ground (m). */
const STANCE_NEAR=.02;
/**
 * 6d stage C (the idle foot slide, owner: feet glide while standing). While
 * the body stands (no clip of its own on the legs), planted feet are held
 * too: turning on the spot, a guard, a breath or a blend settling no longer
 * drags them over the ground. A held foot the pose pulls more than
 * `reach` away takes a short step to where the pose has it, lifted
 * `lift` m at its middle over `seconds` (one foot at a time), instead of
 * gliding there. The reach is measured along the ground (24 Dec: with the
 * height counted, a foot on a slope was nearly out of reach where it stood,
 * and stepped again for every degree the body turned: "like dancing").
 */
export const STANDING_FOOT_LOCK={enabled:true,reach:.12,seconds:.2,lift:.05};
/**
 * F batch (owner: feet slide while walking and strafing). Travelling with
 * the clip's stance given, a held foot the body has carried past
 * `MAX_REACH` while the clip still has it down takes a quick lifted step
 * to where the pose has it, instead of letting go (letting go eased the
 * foot 14 cm over the ground in 80 ms: the walk's visible slide, measured
 * mostly on short starts and stops, where the walk cannot match the body).
 */
/** Movement rework: a swinging foot's least height over the planted sole
 * (m; human gait's minimum toe clearance is about 1.5-2 cm), coming in over
 * `rampSeconds` of the swing, lifted at most `maxLift` a frame (m). */
export const SWING_CLEARANCE={enabled:true,meters:.02,maxLift:.08,
  /** A quicker walk swings higher: more per m/s of the hips, up to `most` (m). */
  perMps:.02,most:.06,rampSeconds:.08,
  /** The lift goes out over this (s) once the swing ends. */
  fadeSeconds:.1};
/** Movement rework: travelling, a foot the clip lifts is let go over this
 * long (s), easing in (smoothstep): it rises with the swing before its
 * correction moves it. */
export const SWING_RELEASE={enabled:true,seconds:.22,
  /** A foot let go away from its pose is carried there off the ground: this
   * share of the distance, at most `lift` (m), from `from` (m) on. */
  liftShare:.35,lift:.05,from:.03};
/**
 * Owner (19 Dec, "legs flapping"): a foot is down only while the animation
 * keeps it still on the ground. The clips' stance tables count a foot moving
 * up to 0.25 m/s plus a quarter of the walk's speed as down (0.5 m/s on a
 * 1 m/s walk), and a walk's handover forces one foot down: the lock held
 * feet the walk had already started to swing, the hold grew to 13-22 cm
 * (measured), and the knee bent and straightened to keep it until a
 * catch-up step snapped it free. The usual foot-lock rule: travelling, a
 * foot whose animated sole moves over the ground faster than `mps` plus
 * `share` of the hips' speed (eased over `seconds`) is not down; a held one
 * is let go as its swing starts.
 */
// Review: `?travel-step=<m>` tries another catch-up reach.
if(typeof location!=="undefined"){const q=Number(new URLSearchParams(location.search).get("travel-step"));if(Number.isFinite(q)&&q>0)queueMicrotask(()=>{(TRAVEL_FOOT_STEP as {reach:number}).reach=q;});
  const sec=Number(new URLSearchParams(location.search).get("travel-step-s"));if(Number.isFinite(sec)&&sec>0)queueMicrotask(()=>{(TRAVEL_FOOT_STEP as {seconds:number}).seconds=sec;});}
/** Further (m) than this from its pose, a foot is not held or brought in. */
const STAND_IN_REACH=.8;
/** A foot near the ground is slowed by it: over the ground it goes at most
 * `mps`, plus `perMeter` for its height, up to `most` (m/s). The last word on
 * a foot's place: a step's landing, a foot let go and a pose settling all
 * skimmed the floor at up to 17 m/s for a frame or two (measured in game). */
export const FLOOR_GRIP={mps:.4,perMeter:220,most:11};
/** A foot coming down moves at most this far (m) in the frame it is caught. */
const LANDING_MOVE=.04;
export const STANCE_MOTION={enabled:false,mps:.3,share:.25,seconds:.03};
/** `seconds` (owner, 19 Dec, legs flapping): 0.14 s flicked a foot 20 cm
 * through the air with the knee at about 6 rad/s; at 0.24 s the legs' shake
 * fell 1.00 -> 0.86% and snaps 0.37 -> 0.29% (hero, measured), 0.30 s let
 * the feet slide more. */
export const TRAVEL_FOOT_STEP={enabled:true,seconds:.24,lift:.04,
  /** Movement rework: how far (m) a foot the clip has down may trail the
   * pose before it steps (was MAX_REACH, 14 cm). */
  reach:.22,
  /** With the other foot already in a step, a held foot waits for it to
   * land up to this far (m), then steps as well. It never drags. */
  waitReach:.34,
  /** A body carried fast (a lunge under a clip that has both feet down)
   * steps quicker, and sets the foot down this share of a step's travel
   * ahead of its pose: at one pace the two feet fell behind in turn, and
   * the one that waited was dragged (measured at 1.9 m/s). */
  quicken:.35,ahead:.5,aheadMost:.18};
/** How long a catch-up step takes at this speed of the hips (s). */
export const travelStepSeconds=(mps:number,c=TRAVEL_FOOT_STEP)=>c.seconds/(1+c.quicken*Math.max(0,mps-.4));

interface Point {history:{t:number;y:number}[];last:THREE.Vector3|null}
const PIVOTS=["heel","ball","tip"] as const;
interface Leg {
  readonly hip:THREE.Bone;readonly knee:THREE.Bone;readonly ankle:THREE.Bone;readonly toe:THREE.Bone;
  /** The sole's contacts in the foot's bones (the reverse foot). */
  readonly contacts:FootContacts;
  /** The drawn sole (BodySkin); empty: the contacts stand for it. */
  readonly sole:readonly SkinPoint[];
  /** Which contact carries the foot (state-machine rework, owner: feet
   * slide when walking; the reverse foot's order); null: free. */
  mode:FootPivot|null;
  anchor:THREE.Vector3|null;weight:number;
  /** The horizontal correction applied last frame (carried over when the
   * pivot moves from heel to ball, so the foot does not jump). */
  error:THREE.Vector3;
  /** Released for over-reach: no new anchor until the foot lifts. */
  blocked:boolean;
  /** Movement rework: seconds since it was let go while travelling (the
   * swing's release, SWING_RELEASE). */
  released:number;
  /** Standing: a corrective step under way (from where the foot was held). */
  step:{from:THREE.Vector3;t:number;seconds:number;lift:number;
    /** Set down ahead of the pose by this share of a step's travel. */
    ahead?:number;
    /** The pose's foot last frame and its ground velocity (the landing is led by it). */
    prev?:THREE.Vector3;velocity?:THREE.Vector3;
    /** Where it comes down, fixed once it is over it (STEP_LIFT.hold). */
    landAt?:THREE.Vector3}|null;
  /** Each contact's recent heights, for touchdown. */
  points:Record<FootPivot,Point>;
  /** The pose's lowest contact last frame (world), and its eased speed
   * over the ground (m/s): STANCE_MOTION. */
  poseLast:THREE.Vector3|null;poseSpeed:number;
}
export class LabFootLock {
  private readonly legs:Leg[];
  private time=0;
  /** How far off the ground each foot is to be now (m): in a step, let go
   * and on its way to its pose, or swinging. The ground step keeps to it. */
  private readonly air=[0,0];
  private hipsSpeed=0;
  get clearance():{left:number;right:number}{return {left:this.air[0]!,right:this.air[1]!};}
  /** Corrections applied last frame (m), for review metrics. */
  last:{left:number;right:number}={left:0,right:0};
  /** Which contact carries each foot now (null: free), for review. */
  get pivots():{left:FootPivot|null;right:FootPivot|null}{return {left:this.legs[0]!.mode,right:this.legs[1]!.mode};}
  /** `bones` gives each leg joint by role; the body must be at rest (the
   * sole's contacts are measured from it, on the lowest foot joint, or on
   * the drawn sole when `soleOf` gives it). */
  constructor(bones:(role:string)=>THREE.Bone|undefined,
    soleOf?:(bones:readonly THREE.Bone[],forward:THREE.Vector3)=>readonly SkinPoint[]){
    this.legs=(["left","right"] as const).map(side=>{
      const get=(r:string)=>{const b=bones(r+"_"+side);if(!b)throw new Error("Missing leg joint "+r+"_"+side);return b;};
      const ankle=get("ankle"),toe=get("toe"),joints=[ankle,bones("foot_"+side),toe].flatMap(b=>b?[b]:[]);
      const at=(b:THREE.Object3D)=>b.getWorldPosition(new THREE.Vector3()),forward=at(toe).sub(at(ankle)).setY(0).normalize();
      const sole=soleOf?.(joints,forward)??[];
      const floor=sole.length?lowestSkin(sole).y:Math.min(...joints.map(b=>at(b).y));
      return {hip:get("hip"),knee:get("knee"),ankle,toe,sole,contacts:footContacts(plantFoot(ankle,toe,floor)),
        mode:null,anchor:null,weight:0,error:new THREE.Vector3(),blocked:false,step:null,released:0,poseLast:null,poseSpeed:0,
        points:{heel:{history:[],last:null},ball:{history:[],last:null},tip:{history:[],last:null}}};
    });
  }
  /** Where a leg's contacts are now (world). */
  private contactsOf(l:Leg):Record<FootPivot,THREE.Vector3>{
    l.toe.updateWorldMatrix(true,false);
    return contactsAt(l.contacts,l.ankle,l.toe);
  }
  /** The lowest point of a foot as posed now (world). */
  private lowest(l:Leg):THREE.Vector3{
    const at=this.contactsOf(l);
    if(l.sole.length)return lowestSkin(l.sole);
    const ball=at.ball.setY(at.ball.y-l.contacts.ballHeight);
    return [at.heel,ball,at.tip].reduce((a,p)=>p.y<a.y?p:a);
  }
  get lowPoints():{left:THREE.Vector3;right:THREE.Vector3}{return {left:this.lowest(this.legs[0]!),right:this.lowest(this.legs[1]!)};}
  // Some retargeted walks carry their whole stance on the toe tips.
  // Remove only the sustained toe-down bias. Leave heel strike, steep
  // toe-off and a free swing to the clip. Ground IK adds the slope later.
  private readonly pitch=[0,0];
  settleSoles(dt:number,stance:{left:number;right:number}|null):void{
    this.legs.forEach((leg,i)=>{
      if(!stance){this.pitch[i]=0;return;}
      const {heel,tip}=this.contactsOf(leg);
      const axis=new THREE.Vector3(tip.z-heel.z,0,heel.x-tip.x);
      const pitch=Math.atan2(heel.y-tip.y,axis.length());
      const support=i===0?stance.left:stance.right;
      const wanted=support>=.5&&!leg.step ? THREE.MathUtils.clamp(pitch-.012,0,.45) : 0;
      const last=this.pitch[i]!,rate=dt*6;
      const angle=this.pitch[i]=last+THREE.MathUtils.clamp(wanted-last,-rate,rate);
      if(angle>0&&axis.lengthSq()>1e-6)turnBone(leg.ankle,new THREE.Quaternion().setFromAxisAngle(axis.normalize(),-angle));
    });
  }
  /** Preserve the corrected sole angle if the two-hand grip rewrites the pose. */
  anklePose(){return this.legs.map(leg=>leg.ankle.quaternion.clone());}
  restoreAnkles(pose:readonly THREE.Quaternion[]){
    this.legs.forEach((leg,i)=>{leg.ankle.quaternion.copy(pose[i]!);leg.ankle.updateWorldMatrix(true,true);});
  }
  /** F batch (review): each foot's sole contacts on the body as drawn
   * (world): heel, ball (the sole under the toe joint) and toe tips, keyed
   * "left:heel" and so on, for the slide probe's floor rule. */
  soleContacts():Record<string,THREE.Vector3>{
    const out:Record<string,THREE.Vector3>={};
    this.legs.forEach((l,i)=>{
      const side=i===0?"left":"right",at=this.contactsOf(l);
      out[side+":heel"]=at.heel;out[side+":ball"]=at.ball.clone().setY(at.ball.y-l.contacts.ballHeight);out[side+":tip"]=at.tip;
    });
    return out;
  }
  /** Is this point planted this frame (near its recent lowest, barely
   * moving vertically)? Updates its history. */
  private planted(p:Point,at:THREE.Vector3,dt:number):boolean{
    p.history.push({t:this.time,y:at.y});
    while(p.history.length&&p.history[0]!.t<this.time-GROUND_WINDOW_SECONDS)p.history.shift();
    const ground=Math.min(...p.history.map(h=>h.y));
    const vy=p.last?Math.abs(at.y-p.last.y)/dt:Infinity;
    p.last=at.clone();
    return at.y-ground<PLANT_HEIGHT&&vy<PLANT_VERTICAL_SPEED;
  }
  /** Each foot held fully where it was planted this frame (its leg's pose
   * is the lock's exact answer). */
  get held():{left:boolean;right:boolean}{
    const h=(l:Leg)=>!!l.mode&&!!l.anchor&&l.weight>=1&&!l.step;
    return {left:h(this.legs[0]!),right:h(this.legs[1]!)};
  }
  /** Review: each leg's state this frame. */
  get debugLegs():{mode:string|null;weight:number;error:number;ex:number;ez:number;pose:number;px:number|null;pz:number|null;py:number|null;hx:number|null;hz:number|null;share:number|null;step:boolean;blocked:boolean}[]{
    return this.legs.map((l,i)=>({mode:l.mode,weight:+l.weight.toFixed(3),error:+l.error.length().toFixed(4),ex:+l.error.x.toFixed(4),ez:+l.error.z.toFixed(4),pose:+l.poseSpeed.toFixed(3),px:l.poseLast?+l.poseLast.x.toFixed(4):null,pz:l.poseLast?+l.poseLast.z.toFixed(4):null,py:l.poseLast?+l.poseLast.y.toFixed(4):null,hx:this.hipsLast?+this.hipsLast.x.toFixed(4):null,hz:this.hipsLast?+this.hipsLast.z.toFixed(4):null,
      share:this.lastShare[i]??null,step:!!l.step,blocked:l.blocked}));
  }
  private lastShare:(number|null)[]=[null,null];
  /** The floor held this foot up last frame (placeFeet): it presses on it. */
  private pressing=[false,false];
  private hipsLast:THREE.Vector3|null=null;
  /** Corrective steps taken while standing (review). */
  standingSteps=0;
  /** F batch: catch-up steps taken while travelling (TRAVEL_FOOT_STEP). */
  travelSteps=0;
  /** After the pose is applied. `travelling`: the body is moving over the
   * ground; `standing` (6d stage C): it stands with no clip of its own on
   * the legs (STANDING_FOOT_LOCK). Otherwise clips keep their own feet. */
  apply(dt:number,travelling:boolean,standing=false,
    /** F batch: while travelling, how much of the walk shown has each foot
     * down (its clips' stance, LabLocomotion). Given, a foot is planted
     * while its share is at least half, instead of by the height guess. */
    stance?:{readonly left:number;readonly right:number},
    /** The body has stopped and its last step is coming down: what is
     * planted stays planted, whatever the walk's cycle says. */
    stopping=false):void{
    this.air.fill(0);
    if(!(dt>0)||dt>.2){for(const l of this.legs)this.free(l);return;}
    this.time+=dt;
    const stand=standing&&!travelling&&STANDING_FOOT_LOCK.enabled;
    const active=travelling||stand;
    if(!active)for(const l of this.legs)l.step=null;
    const hipsNow=this.legs.reduce((v,l)=>v.add(l.hip.getWorldPosition(new THREE.Vector3())),new THREE.Vector3()).multiplyScalar(1/this.legs.length);
    const rehomed=!!this.hipsLast&&this.hipsLast.distanceTo(hipsNow)>STAND_IN_REACH;
    const hipsSpeed=this.hipsLast?Math.hypot(hipsNow.x-this.hipsLast.x,hipsNow.z-this.hipsLast.z)/dt:0;
    this.hipsLast=hipsNow;this.hipsSpeed+=(hipsSpeed-this.hipsSpeed)*(1-Math.exp(-dt/.1));
    this.legs.forEach((leg,i)=>{
      const at=this.contactsOf(leg);
      // Put somewhere else (a reset, a rehome): nothing to hold there.
      // (The body, not the foot: a clip that threw its foot 0.8 m from where
      // it was held had it there in one frame, measured in strikes.)
      if(rehomed){this.free(leg);this.shown[i]=null;}
      const down={heel:false,ball:false,tip:false};
      let share=stance&&travelling?(i===0?stance.left:stance.right):undefined;
      // A run's foot that has come down onto the floor is planted, though
      // its clip calls it down only later: with the other foot in the air it
      // skidded until then (~100 ms a stride in a sprint, measured).
      if(share!==undefined&&share<.5&&this.pressing[i]&&(leg.mode||leg.weight<=0)&&!this.legs[1-i]!.mode)share=1;
      this.lastShare[i]=share===undefined?null:+share.toFixed(3);
      // The animated sole's speed over the ground (STANCE_MOTION).
      const low=PIVOTS.reduce((a,p)=>at[p].y<at[a].y?p:a,"heel" as FootPivot);
      const lowAt=at[low];
      if(leg.poseLast){
        const v=Math.hypot(lowAt.x-leg.poseLast.x,lowAt.z-leg.poseLast.z)/dt;
        leg.poseSpeed+=(v-leg.poseSpeed)*(1-Math.exp(-dt/STANCE_MOTION.seconds));
      }
      leg.poseLast=lowAt.clone();
      const moving=STANCE_MOTION.enabled&&share!==undefined&&leg.poseSpeed>STANCE_MOTION.mps+STANCE_MOTION.share*hipsSpeed;
      if(share!==undefined){
        // The clip says whether the foot is down; its contacts near the
        // foot's lowest are the ones on the ground.
        if(share>=.5&&!moving){
          const low=Math.min(at.heel.y,at.ball.y-leg.contacts.ballHeight,at.tip.y);
          down.heel=at.heel.y-low<STANCE_NEAR;down.ball=at.ball.y-leg.contacts.ballHeight-low<STANCE_NEAR;down.tip=at.tip.y-low<STANCE_NEAR;
        }
        for(const p of PIVOTS){leg.points[p].history.length=0;leg.points[p].last=null;}
      }else if(active)for(const p of PIVOTS)down[p]=this.planted(leg.points[p],at[p],dt);
      // A standing body's weight is on its planted feet: they are let go
      // only to step. (Coming to a stand, from a walk or a clip, the height
      // guess above has no history yet and called both feet up: both were
      // let go in one frame and glided into the idle at 2-5 m/s, measured.)
      if((stand||stopping&&travelling)&&leg.mode&&!leg.step)down[leg.mode]=true;
      if(leg.step&&share!==undefined&&share<.5&&leg.step.t>0){
        // The clip has lifted this foot since: its own swing takes over from
        // where the step has it. (The step held on, and the other foot could
        // not take its own: it slid.)
        leg.step=null;leg.mode=null;leg.weight=1;leg.released=0;
      }
      if(leg.step){this.stepLeg(leg,at,dt,i);return;}
      if(!down.heel&&!down.ball&&!down.tip)leg.blocked=false;
      // (With the clip's stance given it steps instead of waiting to lift.)
      if(stand||share!==undefined)leg.blocked=false;
      // (Not after the body was put somewhere else: that place is gone.)
      if(stand&&!leg.mode&&this.shown[i]&&this.shown[i]!.heel.distanceTo(at.heel)<STAND_IN_REACH){
        // Off the ground as the body comes to a stand: the lower foot, with
        // no other to stand on, goes straight down; else it steps in, or
        // waits where it is for the other's step to land.
        const other=this.legs[1-i]!,was=this.shown[i]!,off=this.shown[1-i];
        const low=PIVOTS.reduce((a,p)=>was[p].y<was[a].y?p:a,"tip" as FootPivot);
        const above=off?was[low].y-Math.min(off.heel.y,off.ball.y,off.tip.y):0;
        const alone=!other.mode&&above<=0;
        if(alone||other.mode){
          leg.mode=low;leg.anchor=was[low].clone();leg.weight=1;leg.blocked=false;
          // (On the ground already: held there; the reach below decides.)
          if(!alone&&!other.step&&above>PLANT_HEIGHT){
            leg.step={from:leg.anchor.clone(),t:0,seconds:STANDING_FOOT_LOCK.seconds,lift:STANDING_FOOT_LOCK.lift};
            this.standingSteps++;
            this.stepLeg(leg,at,dt,i);
            return;
          }
          down[low]=true;
        }
      }
      // Pivot (the reverse foot's order): the lowest contact on the ground.
      // A new pivot's anchor carries last frame's correction, so nothing
      // jumps; none on the ground: the foot is free.
      if(!leg.blocked){
        const next=carryingPivot(at,leg.contacts,down,leg.mode);
        if(next!==leg.mode){
          if(!next){
            // Let go from where it stands (a pose that jumped in this frame
            // took it along: up to 11 cm, measured in game).
            const was=this.shown[i]?.[leg.mode!];
            if(was)leg.error.copy(was).sub(at[leg.mode!]).setY(0);
            leg.mode=null;
          }
          else if(!leg.mode){
            // F batch: a foot that lands is held at once, at full weight.
            // Its anchor is where it is now (plus any correction still
            // easing out), so nothing moves; the 80 ms ease-in this
            // replaces let the clip's foot travel a share of the way on
            // every step (a slide at each touchdown).
            leg.mode=next;leg.anchor=at[next].clone().addScaledVector(leg.error,smooth(leg.weight));
            // (Where the foot is, not where a pose that jumped this frame
            // would have it: it steps there.)
            this.caught(leg.anchor,i,next);
            leg.error.multiplyScalar(smooth(leg.weight));leg.weight=1;
          }
          else{
            // The foot rolls onto its next pivot where it stands. (Taken from
            // the pose and the last frame's correction, a pose that jumped in
            // that frame carried a held foot 13-43 cm: measured in game.)
            leg.mode=next;
            const was=this.shown[i]?.[next];
            leg.anchor=was?was.clone().setY(at[next].y):at[next].clone().add(leg.error);
          }
        }
      }
      const point=at[leg.mode??"heel"];
      if(stand&&leg.mode&&leg.anchor&&leg.weight>=1&&Math.hypot(leg.anchor.x-point.x,leg.anchor.z-point.z)>STANDING_FOOT_LOCK.reach&&
        !this.legs.some(l=>l.step)){
        // Pulled too far while standing: step there (one foot at a time;
        // the other holds until this one is down).
        const c=STANDING_FOOT_LOCK;
        leg.step={from:leg.anchor.clone(),t:0,seconds:c.seconds,lift:c.lift};
        this.standingSteps++;
        this.stepLeg(leg,at,dt,i);
        return;
      }
      // While the clip has the foot down, it may trail further before it
      // steps (a body speeding up pushes off a foot further behind).
      const reach=share!==undefined&&share>=.5?TRAVEL_FOOT_STEP.reach:MAX_REACH;
      const trail=leg.mode&&leg.anchor?leg.anchor.distanceTo(point):0;
      const steps=share!==undefined&&share>=.5&&TRAVEL_FOOT_STEP.enabled;
      if(steps&&leg.mode&&leg.anchor&&trail>(
        // The other foot in the air (its swing, or a step): this one carries
        // the body, and waits. (Both were off the ground, measured.)
        this.legs.some((l,k)=>l.step||k!==i&&(!l.mode||(k===0?stance!.left:stance!.right)<.5))?TRAVEL_FOOT_STEP.waitReach:reach)){
        // Carried too far while the clip has the foot down: step there.
        const c=TRAVEL_FOOT_STEP;
        leg.step={from:leg.anchor.clone(),t:0,seconds:travelStepSeconds(this.hipsSpeed),lift:c.lift,ahead:c.ahead};
        this.travelSteps++;
        this.stepLeg(leg,at,dt,i);
        return;
      }
      // (Standing, a foot pulled too far while the other steps waits for its
      // own step; let go "until it lifts", it never lifted and drifted.)
      if(!steps&&trail>(stand?TRAVEL_FOOT_STEP.waitReach:reach)){
        // Too far from the clip's own pose: let go (ease out), no re-anchor
        // until this foot lifts (re-anchoring mid-stance was a visible hop).
        leg.mode=null;leg.blocked=!stand;
        if(stand)leg.weight=0;
      }
      const step=dt/EASE_SECONDS;
      if(!leg.mode&&share!==undefined&&SWING_RELEASE.enabled&&leg.weight>0){
        // Movement rework: let go over the swing, slowly at first, so the
        // foot rises before it moves (the 80 ms release glided a foot held
        // 10-20 cm off its pose along the floor as it lifted).
        leg.released+=dt;
        const k=Math.min(1,leg.released/SWING_RELEASE.seconds);
        leg.weight=Math.min(leg.weight,1-k*k*(3-2*k));
      }else{
        if(leg.mode)leg.released=0;
        leg.weight=Math.max(0,Math.min(1,leg.weight+(leg.mode?step:-step)));
      }
      let moved=0;
      if(leg.anchor&&leg.weight>0){
        const error=leg.mode?leg.anchor.clone().sub(point):leg.error.clone();
        error.y=Math.min(0,error.y);   // never lift the foot to an anchor
        const away=Math.hypot(error.x,error.z),w=leg.weight;
        if(!leg.mode&&away>SWING_RELEASE.from)
          this.air[i]=error.y=4*w*(1-w)*Math.min(SWING_RELEASE.lift,away*SWING_RELEASE.liftShare);
        if(error.lengthSq()<4e-6)error.set(0,0,0);
        if(leg.mode)leg.error.copy(error).setY(0);
        const target=leg.ankle.getWorldPosition(new THREE.Vector3()).addScaledVector(error,smooth(leg.weight));
        const attitude=leg.mode&&this.pitch[i]!>0?leg.ankle.getWorldQuaternion(new THREE.Quaternion()):null;
        if(error.lengthSq()>0)moved=solveLeg(leg,target);
        if(attitude)setWorldQuaternion(leg.ankle,attitude);
        // A second pass: the hip swing also turns the foot, so the pivot
        // lands a little off (5-22 mm measured); correct what is left.
        // (A foot just let go too: missed by as much, it hopped as it left.)
        if(leg.mode?leg.weight>=1:moved>0){
          const pivot=this.contactsOf(leg)[leg.mode??"heel"];
          const rest=(leg.mode?leg.anchor.clone():point.clone().addScaledVector(error,smooth(leg.weight))).sub(pivot);
          if(leg.mode)rest.y=Math.min(0,rest.y);
          rest.multiplyScalar(residualShare(rest.length()));
          if(rest.lengthSq()>1e-6)
            moved+=solveLeg(leg,leg.ankle.getWorldPosition(new THREE.Vector3()).add(rest));
          if(attitude)setWorldQuaternion(leg.ankle,attitude);
        }
      }
      if(leg.weight<=0){leg.anchor=null;leg.error.set(0,0,0);}
      if(i===0)this.last.left=moved;else this.last.right=moved;
    });
    if(stance&&travelling&&SWING_CLEARANCE.enabled)this.clearSwing(stance,dt);else{this.swingSeconds=[0,0];this.swingWeight=[0,0];}
  }
  /**
   * Movement rework: a swinging foot never drops below the planted foot's
   * sole plus a clearance (the usual foot IK). The walks, retargeted to
   * these bodies, passed the swinging toe 0-5 cm under the planted sole
   * (measured in game): it scraped through the floor.
   */
  private swingSeconds=[0,0];
  /** The swing lift's weight per leg (1 swinging, fading out after). */
  private swingWeight=[0,0];
  /** The clearance's ramp-in when the swing last ran (kept while it fades). */
  private swingRamp=[0,0];
  private clearSwing(stance:{readonly left:number;readonly right:number},dt:number):void{
    const share=[stance.left,stance.right];
    const lowOf=(l:Leg)=>this.lowest(l).y;
    this.legs.forEach((leg,i)=>{
      const other=this.legs[1-i]!;
      const swinging=!(share[i]!>=.5||!(share[1-i]!>=.5)||leg.step||leg.mode);
      if(swinging){this.swingSeconds[i]!+=dt;this.swingWeight[i]=1;}
      else{
        // Owner (19 Dec, legs flapping): the lift goes out over
        // `fadeSeconds` (the foot comes down onto its hold); dropped in the
        // frame the foot was caught, the knee jumped up to 0.5 rad
        // (measured in game, one in two walking touchdowns).
        this.swingSeconds[i]=0;
        this.swingWeight[i]=leg.step?0:Math.max(0,this.swingWeight[i]!-dt/SWING_CLEARANCE.fadeSeconds);
      }
      const w=this.swingWeight[i]!;
      if(!(w>0))return;
      const fade=w*w*(3-2*w);
      // The planted foot's sole is the floor (the grounding rests it there);
      // the clearance comes in over the swing's first moment (a foot
      // leaving the ground is not popped up).
      if(swinging)this.swingRamp[i]=Math.min(1,this.swingSeconds[i]!/SWING_CLEARANCE.rampSeconds);
      const c=SWING_CLEARANCE,clear=Math.min(c.most,c.meters+c.perMps*this.hipsSpeed)*this.swingRamp[i]!;
      const floor=lowOf(other)+clear;
      this.air[i]=Math.max(this.air[i]!,clear*fade);
      // Two passes: lifting the ankle also pitches the foot.
      for(let pass=0;pass<2;pass++){
        const deficit=(floor-lowOf(leg))*(pass===0?fade:1);
        if(deficit<=1e-4)break;
        solveLeg(leg,leg.ankle.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0,Math.min(deficit,SWING_CLEARANCE.maxLift),0)));
        if(!swinging)break;
      }
    });
  }
  /**
   * Movement rework: stride warping. Each foot's place along the travel
   * direction (`dir`, world, unit, on the ground) about the hips is scaled
   * by `stride` (blended in by `weight`): a longer or shorter step at the
   * same cadence, so the planted foot sweeps back under the hips at the
   * body's speed. Run before apply (the lock then holds what it shows).
   */
  warpStride(dir:THREE.Vector3,stride:number,weight=1):void{
    const k=(stride-1)*Math.max(0,Math.min(1,weight));
    if(Math.abs(k)<1e-4)return;
    const c=new THREE.Vector3();
    for(const l of this.legs)c.add(l.hip.getWorldPosition(new THREE.Vector3()));
    c.multiplyScalar(1/this.legs.length);
    const d=dir.clone().setY(0);
    if(d.lengthSq()<1e-8)return;
    d.normalize();
    for(const l of this.legs){
      const a=l.ankle.getWorldPosition(new THREE.Vector3());
      const along=a.clone().sub(c).dot(d);
      solveLeg(l,a.addScaledVector(d,along*k));
    }
  }
  /** A foot is caught near where it was last shown (LANDING_MOVE). */
  private caught(anchor:THREE.Vector3,i:number,pivot:FootPivot):void{
    const was=this.shown[i]?.[pivot],by=was?anchor.clone().sub(was).setY(0):null;
    if(by&&by.length()>LANDING_MOVE)anchor.sub(by.setLength(by.length()-LANDING_MOVE));
  }
  /** A step (standing or catching up): from where the foot was held to
   * where the pose has it, lifted at its middle; then it plants again
   * there. Runs from the frame the step starts (no frame of the bare pose). */
  private stepLeg(leg:Leg,at:Record<FootPivot,THREE.Vector3>,dt:number,i:number):void{
    const c=leg.step!;
    c.t+=dt/c.seconds;
    const k=Math.min(1,c.t),kh=Math.min(1,Math.max(0,(k-STEP_LIFT.hold)/(1-2*STEP_LIFT.hold))),e=kh*kh*(3-2*kh);
    const point=at[leg.mode??"heel"];
    // Lifted clear until it lands, so it never drags over the ground on the way.
    // It lands where the pose's foot will be when it lands (led by the
    // body's motion), so it touches down still, not at the body's speed.
    if(c.prev&&dt>0){
      // Low-passed: the pose foot's frame-to-frame velocity is noisy, and
      // led by up to the whole step it shook the landing (the knee zigzagged
      // through catch-up steps: measured in game).
      const v=point.clone().sub(c.prev).divideScalar(dt);v.y=0;
      if(c.velocity)c.velocity.lerp(v,1-Math.exp(-dt/STEP_LEAD.seconds));else c.velocity=v;
    }
    c.prev=point.clone();
    // Once over its landing it comes straight down there (led on to the
    // end, the foot glided with the body as it touched down).
    let land:THREE.Vector3;
    if(c.landAt)land=c.landAt.clone();
    else{
      const v=c.velocity??new THREE.Vector3(),lead=Math.min((c.ahead??0)*c.seconds,TRAVEL_FOOT_STEP.aheadMost/Math.max(.1,v.length()));
      land=point.clone().addScaledVector(v,(1-k)*c.seconds+lead);
      if(kh>=1)c.landAt=land.clone();
    }
    const to=c.from.clone().lerp(land,e);to.y=point.y+stepLift(k)*c.lift;
    this.air[i]=stepLift(k)*c.lift;
    const error=to.clone().sub(point);
    leg.error.copy(error).setY(0);
    let moved=0;
    if(error.lengthSq()>4e-6)moved=solveLeg(leg,leg.ankle.getWorldPosition(new THREE.Vector3()).add(error));
    {
      // The whole sole clears the ground, not only the pivot: lifting the
      // ankle pitches the foot, and a toe-down foot dragged its tip over
      // the ground (measured in game: 2.5 m/s at the tip, within 1.5 cm).
      const now=this.contactsOf(leg),pivot=now[leg.mode??"heel"];
      const low=this.lowest(leg).y;
      const rest=new THREE.Vector3(to.x-pivot.x,Math.max(0,to.y-low),to.z-pivot.z);
      rest.multiplyScalar(residualShare(rest.length()));
      if(rest.lengthSq()>1e-6)
        moved+=solveLeg(leg,leg.ankle.getWorldPosition(new THREE.Vector3()).add(rest));
    }
    if(k>=1){
      // Landed: held where it landed from this frame (the body moves on
      // under it); it lets go as usual when its contacts lift.
      leg.step=null;leg.error.set(0,0,0);leg.blocked=false;
      // Held where it came down; what the pose has moved on since is the
      // hold's correction, as for any held foot.
      if(leg.mode){
        leg.anchor=(c.landAt??point).clone().setY(point.y);leg.weight=1;
        this.caught(leg.anchor,i,leg.mode);
        leg.error.copy(leg.anchor).sub(point).setY(0);
      }else{leg.anchor=null;leg.weight=0;}
    }
    if(i===0)this.last.left=moved;else this.last.right=moved;
  }
  /**
   * Ground IK batch (GroundIK): each foot's lowest sole onto its target
   * (world y; null leaves that foot), blended by `weight`, with the leg's
   * two-bone solve (it never straightens a leg past the pose's own reach).
   * `slope`: a planted foot's turn onto the ground's slope (applied first:
   * turning the foot moves its heel and toe). Last of the leg steps.
   * Returns how far each foot was moved (m).
   */
  placeFeet(target:{readonly left:number|null;readonly right:number|null},weight:number,
    slope?:{readonly left:THREE.Quaternion|null;readonly right:THREE.Quaternion|null},
    limits:{maxUp:number;maxDown:number}={maxUp:.3,maxDown:.3}):{left:number;right:number}{
    const moved={left:0,right:0},w=Math.max(0,Math.min(1,weight));
    if(w<=0)return moved;
    this.legs.forEach((leg,i)=>{
      const side=i===0?"left":"right",want=target[side];
      if(want===null||!Number.isFinite(want))return;
      const lowOf=()=>this.lowest(leg).y;
      // The foot keeps the animation's turn in the world (only its place
      // changes): bending the knee turned the foot with the shin, so the
      // heel and toe tipped and slid (1-1.6 cm sideways for a 1 cm lift,
      // measured), and the lowest point went the wrong way.
      const start=lowOf();
      const q=slope?.[side];
      if(q)turnBone(leg.ankle,new THREE.Quaternion().slerp(q,w));
      this.pressing[i]=want-start>1e-3;
      const total=THREE.MathUtils.clamp((want-start)*w,-limits.maxDown,limits.maxUp);
      placeLimb(leg,lowOf,start+total,Infinity);
      moved[side]=Math.abs(lowOf()-start);
    });
    return moved;
  }
  /** No sole under the floor (world y under each foot); feet above it are left. */
  keepAbove(floor:{readonly left:number;readonly right:number}):void{
    const low=this.legs.map(leg=>this.lowest(leg).y);
    const up=(i:number,y:number)=>low[i]!<y-.003?y:null;
    const left=up(0,floor.left),right=up(1,floor.right);
    if(left===null&&right===null)return;
    const pressing=[...this.pressing];
    this.placeFeet({left,right},1);
    this.pressing=pressing;
  }
  /** Keeps feet from skimming the floor (world y under each): FLOOR_GRIP.
   * `share`: how much of the body's weight is on them (a fall takes it off). */
  gripFloor(floor:{readonly left:number;readonly right:number},dt:number,share=1):void{
    if(!(dt>0)||share<=0)return;
    const c=FLOOR_GRIP;
    this.legs.forEach((leg,i)=>{
      const was=this.shown[i];
      if(!was)return;
      const now=this.contactsOf(leg),up=Math.max(0,this.lowest(leg).y-(i===0?floor.left:floor.right));
      const most=(c.most-(c.most-Math.min(c.most,c.mps+c.perMeter*up))*Math.min(1,share))*dt;
      // By the contact it rests on: the others may turn about it.
      const low=PIVOTS.reduce((a,p)=>now[p].y<now[a].y?p:a,"tip" as FootPivot);
      const pivot=PIVOTS.reduce((a,p)=>now[p].y<now[low].y+STANCE_NEAR&&
        Math.hypot(now[p].x-was[p].x,now[p].z-was[p].z)<Math.hypot(now[a].x-was[a].x,now[a].z-was[a].z)?p:a,low);
      const by=was[pivot].clone().sub(now[pivot]).setY(0),d=by.length();
      if(d<=most+1e-4)return;
      const foot=leg.ankle.getWorldQuaternion(new THREE.Quaternion());
      solveLeg(leg,leg.ankle.getWorldPosition(new THREE.Vector3()).addScaledVector(by,1-most/d));
      setWorldQuaternion(leg.ankle,foot);
    });
  }
  /** Where each held foot stands, once its pose is final (world). */
  private soles:(THREE.Vector3|null)[]=[null,null];
  /** Every contact as last shown (world). */
  private shown:(Record<FootPivot,THREE.Vector3>|null)[]=[null,null];
  markSoles():void{
    this.legs.forEach((leg,i)=>{this.shown[i]=this.contactsOf(leg);});
    this.legs.forEach((leg,i)=>{this.soles[i]=leg.mode&&leg.weight>=1&&!leg.step?this.contactsOf(leg)[leg.mode]:null;});
  }
  /** The body was moved after its pose: the held feet go back to where they
   * stood, as far as the hold allows. The next pose starts from there. */
  keepSoles():void{
    this.legs.forEach((leg,i)=>{
      const stood=this.soles[i];
      if(!stood||!leg.mode)return;
      const by=stood.clone().sub(this.contactsOf(leg)[leg.mode]).setY(0);
      if(by.lengthSq()<1e-8||by.length()>MAX_REACH)return;
      const foot=leg.ankle.getWorldQuaternion(new THREE.Quaternion());
      solveLeg(leg,leg.ankle.getWorldPosition(new THREE.Vector3()).add(by));
      setWorldQuaternion(leg.ankle,foot);
    });
  }
  /** Whether each leg is in a corrective step now (its lift is the step's). */
  get stepping():{left:boolean;right:boolean}{return {left:!!this.legs[0]!.step,right:!!this.legs[1]!.step};}
  /** Each foot's forward on the ground (heel to toe tip, world, level). */
  footForward(side:"left"|"right"):THREE.Vector3{
    const at=this.contactsOf(this.legs[side==="left"?0:1]!);
    return at.tip.clone().sub(at.heel).setY(0).normalize();
  }
  private free(l:Leg):void{
    l.mode=null;l.anchor=null;l.weight=0;l.error.set(0,0,0);l.blocked=false;l.step=null;l.poseLast=null;l.poseSpeed=0;
    for(const p of PIVOTS)l.points[p].last=null;
  }
  reset():void{this.pressing=[false,false];this.soles=[null,null];this.shown=[null,null];this.air.fill(0);this.hipsSpeed=0;this.pitch.fill(0);this.hipsLast=null;this.swingSeconds=[0,0];this.swingWeight=[0,0];for(const l of this.legs){this.free(l);for(const p of PIVOTS)l.points[p].history=[];}}
}

/** How far straight down (m, negative) the ankle can go before the leg is
 * at the two-bone solve's reach (solveLeg's own limit). */
export function reachDown(leg:{hip:THREE.Bone;knee:THREE.Bone;ankle:THREE.Bone}):number{
  const A=leg.hip.getWorldPosition(new THREE.Vector3()),B=leg.knee.getWorldPosition(new THREE.Vector3()),C=leg.ankle.getWorldPosition(new THREE.Vector3());
  const max=Math.max(A.distanceTo(C),A.distanceTo(B)+B.distanceTo(C)-1e-3);
  const r=C.sub(A),flat=r.x*r.x+r.z*r.z;
  return Math.min(0,-Math.sqrt(Math.max(0,max*max-flat))-r.y);
}
/** Give a bone this turn in the world (its children follow). */
function setWorldQuaternion(bone:THREE.Bone,q:THREE.Quaternion):void{
  const parent=bone.parent?bone.parent.getWorldQuaternion(new THREE.Quaternion()):new THREE.Quaternion();
  bone.quaternion.copy(parent.invert().multiply(q)).normalize();
  bone.updateMatrixWorld(true);
}
/** Bends a limb until its end's lowest point (`lowOf`, world y) is at `want`,
 * the end keeping its turn in the world. */
export function placeLimb(limb:{hip:THREE.Bone;knee:THREE.Bone;ankle:THREE.Bone},lowOf:()=>number,want:number,most:number):void{
  const end=limb.ankle.getWorldQuaternion(new THREE.Quaternion()),start=lowOf();
  const goal=start+THREE.MathUtils.clamp(want-start,-most,most);
  for(let pass=0;pass<2;pass++){
    // Only as far down as the limb reaches: an ankle asked past it was
    // swung toward the target by the hip, and the foot slid sideways
    // (2-3 m/s while standing, measured). The pelvis brings it the rest.
    const d=Math.max(goal-lowOf(),reachDown(limb));
    if(Math.abs(d)<=1e-4)break;
    solveLeg(limb,limb.ankle.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0,d,0)));
    setWorldQuaternion(limb.ankle,end);
  }
}
/** Rotate a bone in world space by `r` (its children follow). */
export function turnBone(bone:THREE.Bone,r:THREE.Quaternion):void{
  const parent=bone.parent?bone.parent.getWorldQuaternion(new THREE.Quaternion()):new THREE.Quaternion();
  bone.quaternion.premultiply(parent.clone().invert().multiply(r).multiply(parent)).normalize();
  bone.updateMatrixWorld(true);
}
/**
 * Owner (19 Dec: "legs flapping"): the two-bone solve's two classic faults.
 * Near a straight leg the knee angle moves without bound for a small change
 * of reach (acos at 1), and the bend axis taken from the leg's own bend
 * (hip-knee x knee-ankle) swings or flips once the leg is nearly straight.
 * Soft IK: past `softShare` of the leg's length the reach eases in
 * exponentially and never quite straightens; and under `straightSin` of
 * bend the knee keeps its last hinge (held in the thigh's frame).
 */
export const LEG_SOLVE={softShare:.95,straightSin:.15};
// Review: `?leg-soft=<share>` tries another soft share (1: no soft IK).
{const q=typeof location!=="undefined"?Number(new URLSearchParams(location.search).get("leg-soft")):NaN;
  if(Number.isFinite(q)&&q>0&&q<=1)LEG_SOLVE.softShare=q;}
const kneeHinges=new WeakMap<THREE.Bone,THREE.Vector3>();
/** Soft IK: the reach a target `d` away is solved to (m). */
export function softReach(d:number,length:number,share=LEG_SOLVE.softShare):number{
  const ds=length*share,soft=length-ds;
  return d<=ds||soft<=0?d:ds+soft*(1-Math.exp(-(d-ds)/soft));
}
/** Two-bone solve: bend the knee to the hip-ankle distance wanted, then
 * swing the hip so the ankle reaches `target`, keeping the knee's plane.
 * Returns how far the ankle moved (m). */
/** A step's landing is led by the pose foot's velocity, low-passed over this (s). */
export const STEP_LEAD={seconds:.08};
export function solveLeg(leg:{hip:THREE.Bone;knee:THREE.Bone;ankle:THREE.Bone},target:THREE.Vector3):number{
  const A=leg.hip.getWorldPosition(new THREE.Vector3());
  const B=leg.knee.getWorldPosition(new THREE.Vector3());
  const C=leg.ankle.getWorldPosition(new THREE.Vector3());
  const start=C.clone();
  const upper=A.distanceTo(B),lower=B.distanceTo(C);
  const reach=A.distanceTo(C);
  // Soft IK toward a straight leg; a reach the pose already has is kept
  // (a straight-legged clip frame is not bent by its own foot's hold).
  const d=A.distanceTo(target);
  const want=THREE.MathUtils.clamp(Math.max(softReach(d,upper+lower),Math.min(d,reach)),Math.abs(upper-lower)+1e-3,
    Math.max(reach,upper+lower-1e-3));
  // Knee: interior angle for the wanted hip-ankle distance.
  const ba=A.clone().sub(B).normalize(),bc=C.clone().sub(B).normalize();
  const now=Math.acos(THREE.MathUtils.clamp(ba.dot(bc),-1,1));
  const wanted=Math.acos(THREE.MathUtils.clamp((upper*upper+lower*lower-want*want)/(2*upper*lower),-1,1));
  const thigh=leg.hip.getWorldQuaternion(new THREE.Quaternion());
  const cross=ba.clone().cross(bc);
  let axis:THREE.Vector3|null=null;
  const sin=cross.length();
  const held=kneeHinges.get(leg.knee);
  {
    // The bend axis passes from the pose's own (bent) to the held hinge
    // (near straight) by degrees: switched at a threshold, a leg near it
    // flipped between the two each frame (a knee wobble).
    const w=Math.min(1,sin/LEG_SOLVE.straightSin);
    const own=sin>1e-5?cross.clone().divideScalar(sin):null;
    if(held){
      const h=held.clone().applyQuaternion(thigh);
      axis=own&&(w>=1||own.dot(h)>0)?h.multiplyScalar(1-w).addScaledVector(own,w).normalize():h;
    }else axis=own;
    if(w>=1&&own)kneeHinges.set(leg.knee,own.clone().applyQuaternion(thigh.clone().invert()));
  }
  if(axis&&Math.abs(want-reach)>1e-4){
    // Rotating bc about axis (ba x bc) by +d moves it away from ba (opens).
    turnBone(leg.knee,new THREE.Quaternion().setFromAxisAngle(axis,wanted-now));
  }
  // Hip: swing the hip-ankle line onto the target.
  const C2=leg.ankle.getWorldPosition(new THREE.Vector3());
  const from=C2.sub(A).normalize(),to=target.clone().sub(A).normalize();
  turnBone(leg.hip,new THREE.Quaternion().setFromUnitVectors(from,to));
  return leg.ankle.getWorldPosition(new THREE.Vector3()).distanceTo(start);
}
