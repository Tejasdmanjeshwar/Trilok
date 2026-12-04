/**
 * Thrown-weapon flight. Engine-neutral maths (plain arrays, metres, seconds,
 * +Y up) so the game, and later another engine, can use the same launch: the
 * projectile leaves the release point on a gravity arc. The animation only
 * has to point roughly the right way; it never decides where the weapon
 * lands. In the game the combat code owns the start and target; this only
 * shapes the visible path between them.
 *
 * Rule (owner, 2026-12-04): each weapon has a believable speed band and a
 * preferred release angle. For a target, try the preferred angle; if the
 * speed it needs is inside the band, use it. Closer targets use the band's
 * minimum speed on a flatter arc (as real short throws are); farther ones
 * raise the angle toward the longest reach at up to the maximum speed, past
 * which the target is out of range. Every reachable target has a low and a
 * high arc at a given speed; the high arc lobs over cover.
 */
export type Vec3=readonly [number,number,number];

export const THROW_GRAVITY=9.81;

export interface ThrowWeaponFlight {
  /** Believable release speeds (m/s). */
  readonly minSpeed:number;
  readonly maxSpeed:number;
  /** Release angle above horizontal used whenever its speed is in the band. */
  readonly preferredAngleDegrees:number;
  /** End-over-end spin (revolutions per second); 0 = flies point first. */
  readonly spinRevPerSecond:number;
}
export const THROW_FLIGHT=Object.freeze({
  javelin:Object.freeze({minSpeed:15,maxSpeed:30,preferredAngleDegrees:35,spinRevPerSecond:0}),
  axe:Object.freeze({minSpeed:9,maxSpeed:18,preferredAngleDegrees:30,spinRevPerSecond:2.5}),
} satisfies Record<string,ThrowWeaponFlight>);

export type ThrowArc="low"|"high";
export interface ThrowLaunch {
  readonly start:Vec3;
  /** Where the arc ends (the target, or the landing point of a free throw). */
  readonly target:Vec3;
  readonly velocity:Vec3;
  readonly speed:number;
  /** Release angle above horizontal (radians). */
  readonly angle:number;
  /** Seconds from release to the end of the arc. */
  readonly flightSeconds:number;
}

/** Speed that reaches a point `distance` away horizontally and `rise` above
 * the start when released at `angle`; undefined if that angle can't. */
export function throwSpeedAtAngle(distance:number,rise:number,angle:number,
  gravity=THROW_GRAVITY):number|undefined{
  const c=Math.cos(angle),denom=2*c*c*(distance*Math.tan(angle)-rise);
  return denom>0?Math.sqrt(gravity*distance*distance/denom):undefined;
}
/** Release angle (low or high arc) reaching that point at `speed`;
 * undefined when it is out of reach at that speed. */
export function throwAngleAtSpeed(distance:number,rise:number,speed:number,arc:ThrowArc,
  gravity=THROW_GRAVITY):number|undefined{
  const v2=speed*speed;
  const disc=v2*v2-gravity*(gravity*distance*distance+2*rise*v2);
  if(disc<0)return undefined;
  const root=Math.sqrt(disc);
  return Math.atan((v2+(arc==="high"?root:-root))/(gravity*distance));
}
/** Slowest launch that reaches the point: v^2 = g (rise + sqrt(rise^2 + d^2)). */
export function minimumThrowSpeed(distance:number,rise:number,gravity=THROW_GRAVITY):number{
  return Math.sqrt(gravity*(rise+Math.hypot(rise,distance)));
}

function launch(start:Vec3,target:Vec3,horizontal:readonly [number,number],
  speed:number,angle:number,flightSeconds:number):ThrowLaunch{
  const h=speed*Math.cos(angle);
  return {start,target,speed,angle,flightSeconds,
    velocity:[horizontal[0]*h,speed*Math.sin(angle),horizontal[1]*h]};
}

/** Launch from `start` to `target` by the rule above; undefined when even
 * the maximum speed can't reach. */
export function solveThrowLaunch(start:Vec3,target:Vec3,weapon:ThrowWeaponFlight,
  arc:ThrowArc="low",gravity=THROW_GRAVITY):ThrowLaunch|undefined{
  const dx=target[0]-start[0],dz=target[2]-start[2];
  const distance=Math.hypot(dx,dz),rise=target[1]-start[1];
  if(!(distance>.05)||![...start,...target].every(Number.isFinite))return undefined;
  const preferred=weapon.preferredAngleDegrees*Math.PI/180;
  let speed=throwSpeedAtAngle(distance,rise,preferred,gravity);
  let angle:number|undefined=preferred;
  if(speed===undefined||speed>weapon.maxSpeed){
    speed=weapon.maxSpeed;angle=throwAngleAtSpeed(distance,rise,speed,arc,gravity);
  }else if(speed<weapon.minSpeed){
    speed=weapon.minSpeed;angle=throwAngleAtSpeed(distance,rise,speed,arc,gravity);
  }else if(arc==="high"){
    angle=throwAngleAtSpeed(distance,rise,speed,arc,gravity);
  }
  if(angle===undefined)return undefined;
  return launch(start,target,[dx/distance,dz/distance],speed,angle,
    distance/(speed*Math.cos(angle)));
}

/** No target: the preferred angle at the middle of the speed band, along the
 * horizontal `forward`, until the arc comes down to `groundY`. */
export function freeThrowLaunch(start:Vec3,forward:readonly [number,number],
  weapon:ThrowWeaponFlight,groundY:number,gravity=THROW_GRAVITY):ThrowLaunch{
  const len=Math.hypot(forward[0],forward[1]);
  if(!(len>1e-9))throw new Error("Free throw needs a horizontal direction");
  const dir=[forward[0]/len,forward[1]/len] as const;
  const speed=(weapon.minSpeed+weapon.maxSpeed)/2;
  const angle=weapon.preferredAngleDegrees*Math.PI/180;
  const vy=speed*Math.sin(angle),drop=start[1]-groundY;
  const t=(vy+Math.sqrt(Math.max(0,vy*vy+2*gravity*drop)))/gravity;
  const h=speed*Math.cos(angle)*t;
  return launch(start,[start[0]+dir[0]*h,groundY,start[2]+dir[1]*h],dir,speed,angle,t);
}

/** Position and velocity `t` seconds after release (clamped to the end). */
export function throwFlightAt(launch:ThrowLaunch,t:number,gravity=THROW_GRAVITY):
  {readonly position:Vec3;readonly velocity:Vec3}{
  const s=Math.max(0,Math.min(launch.flightSeconds,t));
  const [x,y,z]=launch.start,[vx,vy,vz]=launch.velocity;
  return {position:[x+vx*s,y+vy*s-.5*gravity*s*s,z+vz*s],velocity:[vx,vy-gravity*s,vz]};
}

/** Total end-over-end spin so the weapon arrives at `neededRadians` (the
 * turn that puts its edge along the landing path, in [0, 2pi)) after the
 * whole turns nearest the weapon's nominal rate. */
export function throwSpinRadians(neededRadians:number,flightSeconds:number,
  revPerSecond:number):number{
  const turn=2*Math.PI;
  const needed=((neededRadians%turn)+turn)%turn;
  const whole=Math.max(0,Math.round((revPerSecond*turn*flightSeconds-needed)/turn));
  return needed+turn*whole;
}

/** Re-aim so a point `offset` from the projectile origin (the javelin tip,
 * the axe edge) ends the arc instead of the origin. `offsetAtLanding` gives
 * that offset in world axes for a candidate launch; a few passes settle it.
 * With no target (`target` undefined) the point comes down to `groundY`. */
export function solveThrowLaunchForPoint(start:Vec3,target:Vec3|undefined,weapon:ThrowWeaponFlight,
  offsetAtLanding:(launch:ThrowLaunch)=>Vec3,
  options:{arc?:ThrowArc;forward?:readonly [number,number];groundY?:number}={},
  gravity=THROW_GRAVITY):ThrowLaunch|undefined{
  const solve=(o:Vec3)=>target?
    solveThrowLaunch(start,[target[0]-o[0],target[1]-o[1],target[2]-o[2]],weapon,options.arc,gravity):
    freeThrowLaunch(start,options.forward??[0,1],weapon,(options.groundY??0)-o[1],gravity);
  let result=solve([0,0,0]);
  for(let pass=0;pass<3&&result;pass++)result=solve(offsetAtLanding(result));
  return result&&target?{...result,target}:result;
}
