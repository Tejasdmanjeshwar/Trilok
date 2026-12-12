import * as THREE from "three";

/**
 * C6.6 rework R2: spacing and the dance between actions.
 *
 * Fighters keep a distance set by what both hold (the usual range bands of
 * one-on-one combat): two melee fighters close, just outside a step-in
 * strike; melee against a bow at a middle distance the archer can shoot
 * from and the melee fighter must cross; two archers far apart. While a
 * decision is being made they don't stand still: they circle about their
 * midpoint at a walk, now one way, now the other, now pausing, and drift
 * back to their band (closing or opening the gap) inside the arena. When an
 * archer is caught inside a melee fighter's reach it escapes first (a
 * backstep, or a sidestep toward the arena's centre when its back is to the
 * edge) before shooting or switching weapons.
 *
 * Presentation: the combat rules are unchanged; the distance is what the
 * AI reads (it chooses melee when close, bow when far).
 */
export type SpacingClass="melee"|"ranged";
export interface SpacingBand {readonly ideal:number;readonly min:number;readonly max:number}
export function spacingBand(a:SpacingClass,b:SpacingClass):SpacingBand{
  if(a==="melee"&&b==="melee")return {ideal:2.7,min:2.2,max:3.4};
  if(a==="ranged"&&b==="ranged")return {ideal:13,min:11,max:15};
  return {ideal:7,min:5.5,max:8.5};
}
/**
 * C6.6 Phase 4 (owner, 12 Dec: "a melee attacker should slowly get close to
 * its target after every action the target makes"): a melee fighter facing
 * an archer stalks it, closing to the edge of its own strike (goalMeters)
 * in the opening after each shot lands (openingMps), the archer's band
 * otherwise (walkMps: for a caller that wants a steady stalk). The archer
 * still opens to its band and escapes when caught inside
 * ESCAPE_INSIDE_METERS, so the gap becomes a chase, not a standoff.
 */
export const STALK_CONFIG={goalMeters:2.7,walkMps:1.1,openingMps:1.9,stopMeters:.12};
/** Inside this an archer facing a melee fighter escapes before acting. */
export const ESCAPE_INSIDE_METERS=4;
export interface ArenaBounds {readonly center:THREE.Vector3;readonly radius:number}
export const LAB_ARENA:ArenaBounds={center:new THREE.Vector3(0,0,0),radius:9.5};
/** How far past the arena's edge a fighter may go to get clear (m): a
 * cornered fighter may step out and come back in rather than pass through
 * its opponent (owner, 12 Dec). Footwork drifts back inside; nothing ends
 * beyond it. */
export const ARENA_OUTSKIRTS_METERS=2;

const CIRCLE_SPEED=.85;        // m/s tangential, a slow walk
const CLOSE_SPEED=1.4;         // m/s toward or away from the band
/** The slowest a gap adjustment walks (m/s): a walk the clips show at a
 * believable cadence, not a shuffle. */
const MIN_ADJUST_SPEED=.75;
/** A gap adjustment starts past this error and stops inside the other (m). */
const START_ADJUST=.45,STOP_ADJUST=.12;
const CENTERING_SPEED=.7;
/** A lone circler's speed against the pair's (1.0: the same 0.85 m/s). */
const HOLD_CIRCLE_FACTOR=1.3;
/** How fast circling speeds up or slows (m/s²): about 0.65 s to reverse (short, slow-speed phases are where feet slide). */
const CIRCLE_ACCELERATION=2.6;
const TURN_SECONDS=[2.5,5.5] as const;

export class CombatSpacing {
  private direction=1;
  private untilTurn=3;
  private readonly random:()=>number;
  /** Last frame (review metrics). */
  state={circling:0,distance:0,ideal:0};
  private circlingSpeed=0;
  private adjusting=false;
  /** A new encounter: standing, first turn as at the start. */
  reset():void{this.circlingSpeed=0;this.direction=1;this.untilTurn=3;this.adjusting=false;}
  constructor(seed:number,private readonly arena:ArenaBounds=LAB_ARENA){
    let a=seed>>>0;
    this.random=()=>{a=(a+0x6d2b79f5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);
      t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
  }
  /** New positions for a decision-time frame (both actors free to move).
   * `calm`: 0..1, how much circling to allow (the player aiming slows it). */
  step(dt:number,a:THREE.Vector3,b:THREE.Vector3,band:SpacingBand,calm=1,
    /** `a` aims (the player drawing a bow): it doesn't circle, but an
     * archer still backs away to its band while it aims (owner, 11 Dec:
     * repeatedly reported; it stood still while a melee opponent stood at
     * 1-3 m, and that opponent never opens a gap). Its legs walk under the
     * held draw (SkinnedWarrior layers the aim over the locomotion). */
    holdA=false,
    /** Who holds what. A melee fighter closes a gap but never opens one (it
     * presses: after its attack it stays in); a ranged one opens a gap but
     * never closes one (it keeps its distance). Omitted: both do both. */
    classes?:{readonly a:SpacingClass;readonly b:SpacingClass},
    /** Phase 4: a melee fighter facing an archer stalks it (STALK_CONFIG)
     * at this speed (m/s); 0 or omitted: the band as before. */
    stalkMps=0):{a:THREE.Vector3;b:THREE.Vector3}{
    const na=a.clone(),nb=b.clone();
    if(!(dt>0))return {a:na,b:nb};
    this.untilTurn-=dt;
    if(this.untilTurn<=0){
      // Circle the other way, or stand (half the time: the fighters
      // circle sometimes, as the owner asked, and mostly hold their guard).
      const r=this.random();
      this.direction=r<.5?0:this.direction===0?(r<.75?1:-1):-this.direction;
      this.untilTurn=TURN_SECONDS[0]+(TURN_SECONDS[1]-TURN_SECONDS[0])*this.random();
    }
    const mid=a.clone().add(b).multiplyScalar(.5);
    const axis=b.clone().sub(a);axis.y=0;
    const distance=axis.length();
    if(distance<1e-3)return {a:na,b:nb};
    axis.divideScalar(distance);
    // Circling: both move tangentially about the midpoint.
    const tangent=new THREE.Vector3(-axis.z,0,axis.x);
    // Eased: a fighter accelerates into a step and slows out of it (no
    // instant reversals, which read as jitter; owner report).
    const wanted=CIRCLE_SPEED*this.direction*Math.max(0,Math.min(1,calm));
    const change=CIRCLE_ACCELERATION*dt;
    this.circlingSpeed+=Math.max(-change,Math.min(change,wanted-this.circlingSpeed));
    const circling=this.circlingSpeed;
    // Holding `a`: `b` alone circles, a little faster (the same feel of
    // movement, half the angular rate).
    if(holdA)nb.addScaledVector(tangent,circling*HOLD_CIRCLE_FACTOR*dt);
    else{
      na.addScaledVector(tangent,-circling*dt);
      nb.addScaledVector(tangent,circling*dt);
    }
    // Back toward the band, by whoever wants it: too far, the melee
    // fighters close; too close, the archers open (both share it when
    // both may; holding `a`, only `b` moves).
    const error=distance-band.ideal;
    let backA=0;
    const drift=new THREE.Vector3();
    // Start and stop (owner: jittery feet backing away): a fighter adjusting
    // the gap walks at a real walking pace or stands. It starts once the gap
    // is clearly off (START_ADJUST) and walks until it is right (STOP_ADJUST),
    // never creeping at a fraction of a step (a shuffle that slides); the
    // last step is cut so it does not overshoot.
    if(!this.adjusting&&Math.abs(error)>START_ADJUST)this.adjusting=true;
    if(this.adjusting&&Math.abs(error)<=STOP_ADJUST)this.adjusting=false;
    const stalker=stalkMps>0&&classes&&classes.a!==classes.b?(classes.a==="melee"?"a":"b"):null;
    if(stalker){
      const step=stalkStep(distance,stalkMps,dt);
      if(stalker==="a"&&!holdA){na.addScaledVector(axis,step);backA=step;}
      else if(stalker==="b")nb.addScaledVector(axis,-step);
    }
    if(this.adjusting){
      const pace=Math.min(CLOSE_SPEED,Math.abs(error)*1.2);
      // (A stalker keeps its own goal, not the band.)
      const may=(c:SpacingClass|undefined)=>!c||(stalker?c==="ranged"&&error<0:(error>0?c==="melee":c==="ranged")||
        classes?.a===classes?.b);
      const moveA=(!holdA||error<0)&&may(classes?.a),moveB=may(classes?.b);
      // Each mover walks at least a walking pace; together they never
      // cover more than the error this frame.
      const movers=(moveA?1:0)+(moveB?1:0);
      const each=movers?Math.min(Math.max(MIN_ADJUST_SPEED,pace/movers)*dt,Math.abs(error)/movers)*Math.sign(error):0;
      if(moveA){na.addScaledVector(axis,each);backA=each;}
      if(moveB)nb.addScaledVector(axis,-each);
    }
    // Inside the arena: the pair drifts back toward the centre when either
    // would leave it.
    const limit=this.arena.radius;
    const outA=na.distanceTo(this.arena.center)-limit,outB=nb.distanceTo(this.arena.center)-limit;
    if(outA>0||outB>0||mid.distanceTo(this.arena.center)>limit-distance/2){
      const toCenter=this.arena.center.clone().sub(mid);toCenter.y=0;
      if(toCenter.lengthSq()>1e-6){
        toCenter.normalize().multiplyScalar(CENTERING_SPEED*dt);
        na.add(toCenter);nb.add(toCenter);
        drift.copy(toCenter);
      }
    }
    // Aiming: only its walk back to the band (no circling or drift).
    if(holdA)na.copy(a).addScaledVector(axis,backA).add(backA?drift:new THREE.Vector3());
    for(const p of [na,nb]){
      const offset=p.clone().sub(this.arena.center);offset.y=0;
      // Out in the outskirts (a cornered dodge): it drifts back in above;
      // never past them.
      if(offset.length()>limit+ARENA_OUTSKIRTS_METERS)p.copy(this.arena.center).add(offset.setLength(limit+ARENA_OUTSKIRTS_METERS)).setY(p.y);
    }
    na.y=a.y;nb.y=b.y;
    this.state={circling,distance,ideal:band.ideal};
    return {a:na,b:nb};
  }
}
/** Phase 4: how far a stalker steps toward its target this frame (m): at
 * `mps` until it is at STALK_CONFIG.goalMeters, never past it. */
export function stalkStep(distance:number,mps:number,dt:number):number{
  const left=distance-STALK_CONFIG.goalMeters;
  if(left<=STALK_CONFIG.stopMeters||!(dt>0))return 0;
  return Math.min(mps*dt,left);
}
/** Where an archer caught close escapes: straight back from the threat, or
 * sideways toward the arena's centre when the edge is behind it. */
export function escapeDirection(actor:THREE.Vector3,threat:THREE.Vector3,distance:number,
  arena:ArenaBounds=LAB_ARENA):"back"|"left"|"side"{
  const away=actor.clone().sub(threat);away.y=0;away.normalize();
  const landing=actor.clone().addScaledVector(away,distance);
  if(landing.distanceTo(arena.center)<=arena.radius)return "back";
  // "side" is the actor's right (facing the threat); pick the side nearer the centre.
  const toward=away.clone().negate();
  const right=new THREE.Vector3(-toward.z,0,toward.x);
  const center=arena.center.clone().sub(actor);center.y=0;
  return right.dot(center)>=0?"side":"left";
}

/**
 * Owner: a cornered archer sidesteps out and keeps its distance, aware of
 * the arena. Candidate headings fan out from straight away from the threat
 * (0, ±35, ±70, ±105 degrees); each landing is scored on the distance it
 * puts between the archer and the threat, with a penalty for ending near
 * the wall (it would be cornered again) and a hard rule that it stays a
 * metre inside. Straight back wins when it is open; a wall behind turns it
 * into a diagonal or a sidestep toward open ground.
 */
export interface EscapePlan {
  /** "back": straight away (a back hop); "step": a strafe to `to`. */
  readonly way:"back"|"step";
  readonly to:THREE.Vector3;
  readonly headingDegrees:number;
}
const ESCAPE_HEADINGS=[0,35,-35,70,-70,105,-105];
const WALL_MARGIN=1;
/**
 * Owner (12 Dec): a ranged fighter must not get cornered. Where it lands
 * after a dodge or a step back is scored by the escape room it leaves:
 * open ground behind it, away from the threat, for the next dodge (up to
 * needMeters counts, weighted by weight per metre).
 */
export const ESCAPE_ROOM_CONFIG={needMeters:4,weight:1.2};
/** Open ground (m) from `from` to the arena's edge, straight away from the
 * threat: the room its next back-step or dodge would have. */
export function escapeRoom(from:THREE.Vector3,threat:THREE.Vector3,arena:ArenaBounds=LAB_ARENA):number{
  const dir=from.clone().sub(threat);dir.y=0;
  if(dir.lengthSq()<1e-8)return 0;
  dir.normalize();
  const ox=from.x-arena.center.x,oz=from.z-arena.center.z;
  const b=ox*dir.x+oz*dir.z,c=ox*ox+oz*oz-arena.radius*arena.radius;
  const disc=b*b-c;
  return disc<0?0:Math.max(0,-b+Math.sqrt(disc));
}
export function escapePlan(actor:THREE.Vector3,threat:THREE.Vector3,distance:number,
  arena:ArenaBounds=LAB_ARENA):EscapePlan{
  const away=actor.clone().sub(threat);away.y=0;
  if(away.lengthSq()<1e-6)away.set(1,0,0);
  away.normalize();
  let best:{score:number;plan:EscapePlan}|null=null;
  for(const deg of ESCAPE_HEADINGS){
    const dir=away.clone().applyAxisAngle(new THREE.Vector3(0,1,0),deg*Math.PI/180);
    const to=actor.clone().addScaledVector(dir,distance);to.y=actor.y;
    const inside=arena.radius-Math.hypot(to.x-arena.center.x,to.z-arena.center.z);
    if(inside<WALL_MARGIN)continue;
    const gap=Math.hypot(to.x-threat.x,to.z-threat.z);
    // The escape room it leaves for the next dodge (away from the threat
    // from where it lands), and a slight preference for the straighter
    // heading (less turning).
    const room=Math.min(ESCAPE_ROOM_CONFIG.needMeters,escapeRoom(to,threat,arena));
    const score=gap+ESCAPE_ROOM_CONFIG.weight*room-.004*Math.abs(deg);
    if(!best||score>best.score)best={score,plan:{way:deg===0?"back":"step",to,headingDegrees:deg}};
  }
  if(best)return best.plan;
  // Nowhere a full step lands inside (it stands in the outskirts, e.g.
  // after a dodge carried it there): the heading that brings it furthest
  // in, among those that do not close on the threat nor go further out (owner log, 12 Dec:
  // "toward the centre" walked it 2.4 m into the opponent, 1.84 -> 0.61 m).
  // None: it holds where it is.
  const gapNow=Math.hypot(actor.x-threat.x,actor.z-threat.z);
  const insideNow=arena.radius-Math.hypot(actor.x-arena.center.x,actor.z-arena.center.z);
  let held:{inside:number;plan:EscapePlan}|null=null;
  for(let deg=-180;deg<180;deg+=15){
    const dir=away.clone().applyAxisAngle(new THREE.Vector3(0,1,0),deg*Math.PI/180);
    const to=actor.clone().addScaledVector(dir,distance);to.y=actor.y;
    if(Math.hypot(to.x-threat.x,to.z-threat.z)<gapNow)continue;
    const inside=arena.radius-Math.hypot(to.x-arena.center.x,to.z-arena.center.z);
    if(inside<insideNow)continue;
    if(!held||inside>held.inside)held={inside,plan:{way:deg===0?"back":"step",to,headingDegrees:deg}};
  }
  return held?.plan??{way:"step",to:actor.clone(),headingDegrees:0};
}
