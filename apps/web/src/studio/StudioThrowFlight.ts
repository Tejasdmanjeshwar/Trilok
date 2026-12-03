/**
 * Thrown-weapon flight aimed at a target point. Engine-neutral maths (plain
 * arrays, metres, seconds, +Y up) so the game, and later Unity, can use the
 * same launch: the projectile leaves the release point at the clip's release
 * marker and follows a gravity arc that ends at the target. The animation
 * only has to point roughly the right way; it never decides where the weapon
 * lands. In the game the combat code owns the start and target; this only
 * shapes the visible path between them.
 */
export type Vec3=readonly [number,number,number];

export const THROW_GRAVITY=9.81;

/** Per-weapon throw speeds (m/s). The nominal speed gives a flat, fast arc;
 * a far target raises it up to the maximum, beyond which it is out of range. */
export interface ThrowWeaponFlight {
  readonly nominalSpeed:number;
  readonly maxSpeed:number;
  /** End-over-end spin (revolutions per second); 0 = flies point first. */
  readonly spinRevPerSecond:number;
}
export const THROW_FLIGHT=Object.freeze({
  javelin:Object.freeze({nominalSpeed:18,maxSpeed:30,spinRevPerSecond:0}),
  axe:Object.freeze({nominalSpeed:11,maxSpeed:18,spinRevPerSecond:2.5}),
} satisfies Record<string,ThrowWeaponFlight>);

export interface ThrowLaunch {
  readonly start:Vec3;
  readonly target:Vec3;
  readonly velocity:Vec3;
  readonly speed:number;
  /** Seconds from release to reaching the target. */
  readonly flightSeconds:number;
}

/** Slowest launch that reaches a point `distance` away horizontally and
 * `rise` above the start: v^2 = g (rise + sqrt(rise^2 + distance^2)). */
export function minimumThrowSpeed(distance:number,rise:number,gravity=THROW_GRAVITY):number{
  return Math.sqrt(gravity*(rise+Math.hypot(rise,distance)));
}

/** Low-arc launch from `start` to `target`, at the nominal speed or the
 * least speed that reaches; undefined when even the maximum can't. */
export function solveThrowLaunch(start:Vec3,target:Vec3,weapon:ThrowWeaponFlight,
  gravity=THROW_GRAVITY):ThrowLaunch|undefined{
  const dx=target[0]-start[0],dz=target[2]-start[2];
  const distance=Math.hypot(dx,dz),rise=target[1]-start[1];
  if(!(distance>.05)||![...start,...target].every(Number.isFinite))return undefined;
  const speed=Math.max(weapon.nominalSpeed,minimumThrowSpeed(distance,rise,gravity)*1.0001);
  if(speed>weapon.maxSpeed)return undefined;
  const v2=speed*speed;
  const disc=v2*v2-gravity*(gravity*distance*distance+2*rise*v2);
  if(disc<0)return undefined;
  const angle=Math.atan((v2-Math.sqrt(disc))/(gravity*distance));
  const horizontal=speed*Math.cos(angle);
  const velocity:Vec3=[dx/distance*horizontal,speed*Math.sin(angle),dz/distance*horizontal];
  return {start,target,velocity,speed,flightSeconds:distance/horizontal};
}

/** Position and velocity `t` seconds after release (clamped to the landing). */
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
 * the axe edge) reaches the target instead of the origin. `offsetAtLanding`
 * gives that offset in world axes for a candidate launch. Two passes settle
 * it: the landing direction barely moves between them. */
export function solveThrowLaunchForPoint(start:Vec3,target:Vec3,weapon:ThrowWeaponFlight,
  offsetAtLanding:(launch:ThrowLaunch)=>Vec3,gravity=THROW_GRAVITY):ThrowLaunch|undefined{
  let launch=solveThrowLaunch(start,target,weapon,gravity);
  for(let pass=0;pass<3&&launch;pass++){
    const o=offsetAtLanding(launch);
    const aimed=solveThrowLaunch(start,[target[0]-o[0],target[1]-o[1],target[2]-o[2]],weapon,gravity);
    if(!aimed)return undefined;
    launch={...aimed,target};
  }
  return launch;
}
