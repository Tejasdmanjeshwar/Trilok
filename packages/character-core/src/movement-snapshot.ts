import type {LocomotionIntent} from "./locomotion";

/**
 * C6.3 simulation-independent input contract. Coordinates are metres,
 * right-handed +Y up, character-forward +Z, local-right +X. The caller owns
 * all world displacement, collisions, velocity and simulation time; this
 * value is a snapshot, never an animation-generated movement command.
 */
export interface MovementSnapshotV1 {
  readonly schemaVersion:1;
  readonly tick:number;
  readonly timeSeconds:number;
  readonly position:readonly [number,number,number];
  /** World orientation of the character root, unit quaternion [x,y,z,w]. */
  readonly orientation:readonly [number,number,number,number];
  /** Simulation-authoritative world velocity in metres per second. */
  readonly velocity:readonly [number,number,number];
  /** Signed yaw rate in radians per second, positive toward local +X. */
  readonly yawRateRadiansPerSecond:number;
  readonly grounded:boolean;
  readonly mode:"idle"|"walk"|"jog"|"sprint"|"airborne";
}
const finite=(n:number)=>Number.isFinite(n);
const vector=(v:readonly number[],count:number)=>
  Array.isArray(v)&&v.length===count&&v.every(finite);

/** Strict validation at the presentation boundary, before touching a root. */
export function validateMovementSnapshot(snapshot:MovementSnapshotV1):void{
  if(snapshot?.schemaVersion!==1 || !Number.isSafeInteger(snapshot.tick) ||
    snapshot.tick<0 || !finite(snapshot.timeSeconds) ||
    snapshot.timeSeconds<0 || !vector(snapshot.position,3) ||
    !vector(snapshot.velocity,3) || !vector(snapshot.orientation,4) ||
    !finite(snapshot.yawRateRadiansPerSecond) ||
    typeof snapshot.grounded!=="boolean" ||
    !["idle","walk","jog","sprint","airborne"].includes(snapshot.mode))
    throw new Error("Invalid C6.3 movement snapshot");
  const length=Math.hypot(...snapshot.orientation);
  if(Math.abs(length-1)>1e-5)throw new Error("Movement orientation must be normalized");
  if(snapshot.mode==="airborne"&&snapshot.grounded)
    throw new Error("Airborne snapshot cannot be grounded");
}

/**
 * Maps authoritative world velocity into local authored-clip direction.
 * Normalization speeds are a caller-provided presentation tuning, never
 * physical movement created by animation. No Three.js dependency.
 */
export function locomotionIntentFromSnapshot(
  snapshot:MovementSnapshotV1,
  maxSpeedMetersPerSecond:number,
  maxYawRateRadiansPerSecond:number,
):LocomotionIntent{
  validateMovementSnapshot(snapshot);
  if(!finite(maxSpeedMetersPerSecond)||maxSpeedMetersPerSecond<=0||
    !finite(maxYawRateRadiansPerSecond)||maxYawRateRadiansPerSecond<=0)
    throw new Error("Invalid movement presentation speed calibration");
  const [x,y,z,w]=snapshot.orientation;
  const [vx,vy,vz]=snapshot.velocity;
  // Inverse quaternion vector rotation; yaw is supplied by the caller's
  // root orientation rather than guessed from a rendered foot displacement.
  const ix=w*vx-y*vz+z*vy;
  const iy=w*vy-z*vx+x*vz;
  const iz=w*vz-x*vy+y*vx;
  const iw=x*vx+y*vy+z*vz;
  const localX=ix*w+iw*x+iy*z-iz*y;
  const localZ=iz*w+iw*z+ix*y-iy*x;
  const magnitude=Math.hypot(localX,localZ);
  const factor=magnitude>maxSpeedMetersPerSecond?
    maxSpeedMetersPerSecond/magnitude:1;
  return {
    forward:localZ*factor/maxSpeedMetersPerSecond,
    lateral:localX*factor/maxSpeedMetersPerSecond,
    turn:Math.max(-1,Math.min(1,
      snapshot.yawRateRadiansPerSecond/maxYawRateRadiansPerSecond)),
    grounded:snapshot.grounded,
  };
}
