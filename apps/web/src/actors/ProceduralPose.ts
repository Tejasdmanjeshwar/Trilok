import * as THREE from "three";

/**
 * C6.6 Phase 1, layer 4: procedural adjustments on top of the animated pose,
 * as world-space rotations of the spine, chest, neck and head:
 *
 * - lean: the torso tips into the body's acceleration (starting a run,
 *   braking, cutting sideways) and back as it settles;
 * - look-at: the head and neck (and a little of the chest) turn toward the
 *   opponent when the clip's own head looks elsewhere;
 * - recoil kick: a damped spring that throws the torso away from a blow and
 *   lets it come back (Phase 4 adds the blow's direction and body part);
 * - breathing: a slow rise and fall of the chest, faster after exertion.
 *
 * Every input is smoothed (springs), so nothing here can snap the pose.
 * Pure: the actor gives it the body's motion and directions and applies
 * the rotations it returns.
 */
export const PROCEDURAL_POSE_CONFIG={
  /** Phase 2: the weight shifted back off a coming blow (deg, at full anticipation). */
  brace:{deg:4},
  lean:{
    /** Degrees of lean per m/s^2 of acceleration, and the most (deg). */
    degPerAccel:1.4,maxDeg:7,
    /** Smoothing of the acceleration (s) and of the lean (s). */
    accelSettle:.1,settle:.12,
    /** Share of the lean on the spine and on the chest. */
    split:{spine:.55,chest:.45},
  },
  look:{
    /** The most the head turns toward the opponent (deg) beyond what the
     * clip does, sideways and up or down; smoothing (s). */
    maxYawDeg:40,maxPitchDeg:20,settle:.1,
    /** Physics stage 1 (owner: after a roll the head turns back to the
     * opponent, never abruptly): the head turns no faster than this (deg/s),
     * and the chest's share follows the head more slowly (s), so the eyes
     * and head lead and the chest comes after. */
    maxDegPerSecond:360,chestSettle:.28,
    /** Share of the turn on the chest, neck and head. */
    split:{chest:.15,neck:.35,head:.5},
  },
  kick:{
    /** Spring frequency (Hz) and damping ratio; the most it throws (deg). */
    hz:3.2,damping:.42,maxDeg:16,
    split:{spine:.4,chest:.6},
  },
  /** Owner (C6.6 balance): an instinctive slip of the head off a shot's
   * line, as a flinch is: out fast (settle s: ~86% in 2x), held for
   * holdSeconds, back slower (returnSettle s). Mostly from the spine and
   * chest (the head's centre moves ~20 cm at maxDeg). The neck's share is
   * not held by a strike (a committed swing still jerks the head a little;
   * the torso's shares follow the torso allowance). */
  slip:{settle:.025,holdSeconds:.25,returnSettle:.12,maxDeg:28,split:{spine:.45,chest:.35,neck:.2}},
  breath:{
    /** Rest and exerted: amplitude (deg) and rate (Hz); exertion fades
     * over this (s). */
    restDeg:.9,exertedDeg:2.4,restHz:.25,exertedHz:.55,fadeSeconds:6,
  },
  /** Tired (stamina): breathing stays at least this exerted (x fatigue)
   * and the chest stoops forward (deg x fatigue), settling (s). */
  fatigue:{breathFloor:1,stoopDeg:7,settle:.8},
  /** Injured (BodyCondition, at 1): the body curls over a torso wound and
   * when badly hurt, sinks to the side of a hurt arm or leg, and the head
   * hangs. Never in a strike (the torso allowance). */
  injury:{curlDeg:11,sideDeg:8,headDeg:14,settle:.6},
  /** The procedural layer counts as shaping the frame (the review's layer
   * count) from this size (deg, lean, look-at and kick; not breathing). */
  activeDeg:2,
  /** The torso allowance's smoothing (s). */
  torsoSettle:.08,
  /** C6.6 height fit: a strike tilts the spine and chest up or down toward
   * the target's torso (+ up), at most maxDeg; smoothing (s); shares. */
  strike:{maxDeg:42,settle:.12,split:{spine:.5,chest:.5}},
};

export interface ProceduralInput {
  readonly dt:number;
  /** The body's facing and right (world, horizontal, unit). */
  readonly forward:THREE.Vector3;
  readonly right:THREE.Vector3;
  /** Ground velocity (world, m/s). */
  readonly velocity:THREE.Vector3;
  /** How far the head must turn to face the opponent, yaw (+ to the body's
   * left) and pitch (+ up), rad; null when there is nothing to look at. */
  readonly look:{yaw:number;pitch:number}|null;
  /** C6.6 height fit: the strike's tilt toward the target's torso (rad,
   * + up); 0 or omitted: none. Applies during a strike (not the torso
   * allowance's). */
  readonly strikePitch?:number;
  /** 0..1: how much look-at and lean the motion playing allows (a roll or a
   * defeat keeps its own head). */
  readonly allow:number;
  /** 0..1: how much the torso may be moved (lean, kick, breathing, the
   * chest's share of the look-at). 0 during a strike: the chest carries the
   * arms, and a few degrees there move the blade 10 cm at its tip. */
  readonly torso?:number;
  /** Phase 2: the anticipation of a blow (0..1) and the ground direction
   * away from it (unit, world): the weight shifts back off the threat. */
  readonly brace?:{readonly weight:number;readonly away:THREE.Vector3};
  /** 0..1: how tired the body is (stamina): laboured breathing, a stoop. */
  readonly fatigue?:number;
  /** Injuries: curl and head 0..1, side -1..1 (+ to the body's left). */
  readonly injury?:{readonly curl:number;readonly side:number;readonly head:number};
}
export interface ProceduralOutput {
  /** World rotations to put on each joint (the chain's corrections stack:
   * the chest's is on top of the spine's). */
  readonly spine:THREE.Quaternion;
  readonly chest:THREE.Quaternion;
  readonly neck:THREE.Quaternion;
  readonly head:THREE.Quaternion;
  /** Lean, look-at and kick, deg (the layer's size), and each one. */
  readonly sizeDeg:number;
  readonly parts:{leanDeg:number;lookDeg:number;kickDeg:number;breathDeg:number};
}

const UP=new THREE.Vector3(0,1,0);
const deg=THREE.MathUtils.DEG2RAD;
/** Critically damped smoothing toward a target (exact exponential step). */
const settle=(value:number,target:number,dt:number,seconds:number)=>value+(target-value)*(1-Math.exp(-dt/Math.max(1e-3,seconds)));

export class ProceduralPose {
  private velocity=new THREE.Vector3();
  private accel=new THREE.Vector3();
  private lean=new THREE.Vector3(); // tilt toward a horizontal direction (rad per unit)
  private yaw=0;private chestYaw=0;private pitch=0;private strikePitch=0;
  private kickAngle=0;private kickSpeed=0;
  private readonly kickDir=new THREE.Vector3(0,0,-1);
  private slipAngle=0;private slipTarget=0;private slipHold=0;
  private readonly slipDir=new THREE.Vector3(1,0,0);
  private exertion=0;private breathPhase=0;private stoop=0;private curl=0;private side=0;private hang=0;
  private primed=false;
  private torso=1;
  constructor(readonly config=PROCEDURAL_POSE_CONFIG){}
  /** A blow throws the torso toward `away` (world, horizontal) by about
   * `degrees` (the spring's first swing). */
  kick(away:THREE.Vector3,degrees:number):void{
    const d=away.clone().setY(0);
    if(d.lengthSq()<1e-8)return;
    this.kickDir.copy(d.normalize());
    const k=this.config.kick,w=2*Math.PI*k.hz;
    // An impulse whose first swing peaks near `degrees`.
    this.kickSpeed+=Math.min(k.maxDeg,degrees)*deg*w*1.6;
  }
  /** An instinctive slip toward `away` (world, horizontal) of about
   * `degrees` at its first swing (config.slip). */
  slip(away:THREE.Vector3,degrees:number):void{
    const d=away.clone().setY(0);
    if(d.lengthSq()<1e-8)return;
    this.slipDir.copy(d.normalize());
    this.slipTarget=Math.min(this.config.slip.maxDeg,degrees)*deg;
    this.slipHold=this.config.slip.holdSeconds;
  }
  /** Exertion (0..1) raised by an action: breathing quickens, then fades. */
  exert(amount:number):void{this.exertion=Math.min(1,this.exertion+amount);}
  reset():void{this.stoop=this.curl=this.side=this.hang=0;this.primed=false;this.torso=1;this.kickAngle=0;this.kickSpeed=0;this.slipAngle=0;this.slipTarget=0;this.slipHold=0;this.lean.set(0,0,0);this.yaw=0;this.chestYaw=0;this.pitch=0;this.strikePitch=0;}
  update(input:ProceduralInput):ProceduralOutput{
    const c=this.config,dt=Math.max(0,input.dt);
    // Lean into acceleration.
    if(!this.primed){this.velocity.copy(input.velocity);this.primed=true;}
    const raw=dt>0?input.velocity.clone().sub(this.velocity).divideScalar(dt):new THREE.Vector3();
    raw.y=0;
    this.velocity.copy(input.velocity);
    // A teleport or a clip's root jump is not acceleration.
    if(raw.length()>40)raw.set(0,0,0);
    const ka=1-Math.exp(-dt/c.lean.accelSettle);
    this.accel.lerp(raw,ka);
    const want=this.accel.clone().multiplyScalar(c.lean.degPerAccel*deg*input.allow);
    if(input.brace&&input.brace.weight>0)want.addScaledVector(input.brace.away,c.brace.deg*deg*input.brace.weight*input.allow);
    const max=c.lean.maxDeg*deg;
    if(want.length()>max)want.setLength(max);
    this.lean.lerp(want,1-Math.exp(-dt/c.lean.settle));
    // Look-at.
    const ty=input.look?THREE.MathUtils.clamp(input.look.yaw,-c.look.maxYawDeg*deg,c.look.maxYawDeg*deg)*input.allow:0;
    const tp=input.look?THREE.MathUtils.clamp(input.look.pitch,-c.look.maxPitchDeg*deg,c.look.maxPitchDeg*deg)*input.allow:0;
    const capped=(value:number,target:number)=>{
      const next=settle(value,target,dt,c.look.settle),most=c.look.maxDegPerSecond*deg*dt;
      return value+THREE.MathUtils.clamp(next-value,-most,most);
    };
    this.yaw=capped(this.yaw,ty);
    this.pitch=capped(this.pitch,tp);
    this.chestYaw=settle(this.chestYaw,this.yaw,dt,c.look.chestSettle);
    const ts=THREE.MathUtils.clamp(input.strikePitch??0,-c.strike.maxDeg*deg,c.strike.maxDeg*deg);
    this.strikePitch=settle(this.strikePitch,ts,dt,c.strike.settle);
    // Recoil kick: a damped spring.
    const w=2*Math.PI*c.kick.hz;
    const steps=Math.max(1,Math.ceil(dt/.004));
    for(let i=0;i<steps;i++){
      const h=dt/steps;
      const a=-w*w*this.kickAngle-2*c.kick.damping*w*this.kickSpeed;
      this.kickSpeed+=a*h;this.kickAngle+=this.kickSpeed*h;
    }
    this.kickAngle=THREE.MathUtils.clamp(this.kickAngle,-c.kick.maxDeg*deg,c.kick.maxDeg*deg);
    // Slip: out fast, held, back.
    if(this.slipHold>0){this.slipHold-=dt;this.slipAngle=settle(this.slipAngle,this.slipTarget,dt,c.slip.settle);}
    else this.slipAngle=settle(this.slipAngle,0,dt,c.slip.returnSettle);
    // Breathing.
    const fatigue=THREE.MathUtils.clamp(input.fatigue??0,0,1);
    this.exertion=Math.max(fatigue*c.fatigue.breathFloor,this.exertion-dt/c.breath.fadeSeconds);
    this.stoop=settle(this.stoop,fatigue*c.fatigue.stoopDeg*deg,dt,c.fatigue.settle);
    const inj=input.injury,I=c.injury;
    this.curl=settle(this.curl,(inj?.curl??0)*I.curlDeg*deg,dt,I.settle);
    this.side=settle(this.side,(inj?.side??0)*I.sideDeg*deg,dt,I.settle);
    this.hang=settle(this.hang,(inj?.head??0)*I.headDeg*deg*input.allow,dt,I.settle);
    const hz=c.breath.restHz+(c.breath.exertedHz-c.breath.restHz)*this.exertion;
    this.breathPhase=(this.breathPhase+dt*hz*2*Math.PI)%(2*Math.PI);
    const breath=(c.breath.restDeg+(c.breath.exertedDeg-c.breath.restDeg)*this.exertion)*deg*Math.sin(this.breathPhase);
    // The torso's allowance settles quickly (a strike starting fades it).
    this.torso=settle(this.torso,input.torso??1,dt,c.torsoSettle);
    const T=this.torso;
    // Rotations. Tipping the top toward a direction d: about up x d.
    const tip=(dir:THREE.Vector3,angle:number)=>{
      if(Math.abs(angle)<1e-7||dir.lengthSq()<1e-10)return new THREE.Quaternion();
      return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3().crossVectors(UP,dir).normalize(),angle);
    };
    const leanAngle=this.lean.length(),leanDir=leanAngle>0?this.lean.clone().divideScalar(leanAngle):new THREE.Vector3();
    const kickQ=(share:number)=>tip(this.kickDir,this.kickAngle*share*T);
    const slipQ=(share:number,allow:number)=>tip(this.slipDir,this.slipAngle*share*allow);
    const leanQ=(share:number)=>tip(leanDir,leanAngle*share*T);
    // Breathing: the chest lifts (tips back a little) on the in-breath.
    const breathQ=tip(input.forward,(this.stoop-Math.max(0,breath))*T);
    // Look: yaw about up (+ left), pitch about the body's right (+ looks up).
    const lookQ=(share:number,yaw=this.yaw)=>new THREE.Quaternion().setFromAxisAngle(UP,yaw*share)
      .multiply(new THREE.Quaternion().setFromAxisAngle(input.right,this.pitch*share));
    // Height fit: about the body's right, + tilts the top up and back.
    const strikeQ=(share:number)=>new THREE.Quaternion().setFromAxisAngle(input.right,this.strikePitch*share);
    const injuryQ=(share:number)=>tip(input.forward,this.curl*share*T).multiply(tip(input.right,-this.side*share*T));
    const spine=injuryQ(.5).multiply(leanQ(c.lean.split.spine).multiply(kickQ(c.kick.split.spine)).multiply(slipQ(c.slip.split.spine,T)).multiply(strikeQ(c.strike.split.spine)));
    const chest=injuryQ(.5).multiply(leanQ(c.lean.split.chest).multiply(kickQ(c.kick.split.chest)).multiply(slipQ(c.slip.split.chest,T)).multiply(lookQ(c.look.split.chest*T,this.chestYaw)).multiply(breathQ)
      .multiply(strikeQ(c.strike.split.chest)));
    const neck=lookQ(c.look.split.neck).multiply(slipQ(c.slip.split.neck,1));
    const head=tip(input.forward,this.hang).multiply(lookQ(c.look.split.head));
    const lookDeg=Math.hypot(this.yaw,this.pitch)/deg;
    const parts={leanDeg:leanAngle*T/deg,lookDeg,kickDeg:(Math.abs(this.kickAngle)+Math.abs(this.slipAngle))*T/deg,breathDeg:Math.abs(breath)*T/deg};
    return {spine,chest,neck,head,sizeDeg:parts.leanDeg+parts.lookDeg+parts.kickDeg,parts};
  }
}
