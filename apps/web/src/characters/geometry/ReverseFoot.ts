import * as THREE from "three";

/**
 * C6.6 7b.0: the reverse foot (owner, 18 Dec: "build the reverse foot with
 * roll and toe planting"). The industry's foot rig (Maya's and Rigify's
 * reverse foot; the roll of Unity's and Unreal's foot IK): a planted foot
 * is a rigid sole on the ground, turned by one Roll about three nested
 * pivots on its lateral axis:
 *  - roll < 0: on the heel; the toes lift (the foot pivots on the heel);
 *  - 0 < roll <= ball: onto the ball; the heel lifts and the toes stay
 *    planted (the toe joint bends back by as much: toe planting);
 *  - roll > ball: up onto the toe tips; the toes, now bent as far as the
 *    ball roll took them, lift with the foot about their tips.
 * The rest of the standard reverse-foot set, composed in its usual order
 * (swivel, then bank, then roll; the toes last):
 *  - swivel: the foot turns flat on the ground about the heel, the ball or
 *    the toe tips (Maya's heel / ball / toe pivots: a pivot on the ball);
 *    positive turns the toes out, on either foot;
 *  - bank: the foot rocks onto its outer edge (+, inversion) or its inner
 *    edge (-, eversion) about that edge;
 *  - toes: the toes lift (+) or curl (-) on their own, the foot still;
 *  - the floor: a planted foot is never moved below the ground.
 * Pure geometry: it says where the ankle and the toes must be (world
 * transforms); the caller's leg IK and joint fits put them there. Shared by
 * the Studio's posing (rolled by its controls) and the Lab's foot lock
 * (moved by clips, below): the same foot for posing by hand and for every
 * fighter.
 */
export const REVERSE_FOOT_CONFIG={
  /** The heel's contact point: this far behind the ankle, on the ground (m). */
  heelBackMeters:.05,
  /** The toe tips: this far ahead of the toe joint (m). */
  toeTipMeters:.05,
  /** Roll range (rad): back onto the heel; forward onto the toe tips. */
  roll:{min:-.5,max:1.2},
  /** Roll taken on the ball before the foot goes up onto the tips (rad),
   * at most the toes' own backward bend (the caller clamps it to the toe
   * joint's limit). About 35 degrees: a heel rise on planted toes. */
  ballRadians:.6,
  /** Half the sole's width (m): the edges it banks on, either side of its
   * line, midway between heel and ball. */
  soleHalfWidthMeters:.045,
  /** Bank range (rad): onto the inner edge (eversion, about 15 degrees) or
   * the outer edge (inversion, about 26): the subtalar joint's range. */
  bank:{min:-.26,max:.45},
  /** Swivel range (rad), about the chosen pivot; the hip's rotation is the
   * real bound. */
  swivel:{min:-.8,max:.8},
  /** The toes on their own (rad): lifted (+) or curled (-). */
  toes:{min:-.6,max:.45},
};
export type FootPivot="heel"|"ball"|"tip";
/** A planted foot's controls (rad). */
export interface FootControls{
  readonly roll:number;readonly bank:number;readonly swivel:number;
  readonly swivelPivot:FootPivot;readonly toes:number;
}
export const FLAT_FOOT:FootControls={roll:0,bank:0,swivel:0,swivelPivot:"ball",toes:0};

/** A foot planted on the ground: its bones' world transforms at roll 0
 * and the pivots it rolls about (world). */
export interface PlantedFoot{
  readonly ankle:THREE.Matrix4;
  readonly toe:THREE.Matrix4;
  readonly heel:THREE.Vector3;
  readonly ball:THREE.Vector3;
  readonly tip:THREE.Vector3;
  /** The roll axis (unit): positive roll about it lifts the heel. */
  readonly axis:THREE.Vector3;
  /** The sole's edges on the ground (world), and the bank axis (unit, along
   * the foot): positive bank about it lifts the inner edge. */
  readonly inner:THREE.Vector3;
  readonly outer:THREE.Vector3;
  readonly long:THREE.Vector3;
  /** The ground's height when planted (world). */
  readonly groundY:number;
  /** +1 or -1: the sign of a swivel about +Y that turns the toes outward
   * (away from the midline), so a positive swivel is "out" on either foot. */
  readonly outward:number;
}
/** Which pivot carries a rolled foot. */
export type RollPivot="heel"|"flat"|"ball"|"tip";
export interface RolledFoot{readonly ankle:THREE.Matrix4;readonly toe:THREE.Matrix4;readonly pivot:RollPivot}

/** Plants a foot where its bones are now, on a ground of height `groundY`
 * (world, up +Y). `ankleAxis` (world), when given, is the ankle's own
 * flexion axis: the foot rolls about it laid level, so the roll is one the
 * ankle can make (a foot that toes out has an oblique ankle axis; a roll
 * across the foot would ask the ankle for an inversion it does not have).
 * Without it the foot rolls across its length. */
export function plantFoot(ankle:THREE.Object3D,toe:THREE.Object3D,groundY:number,ankleAxis?:THREE.Vector3,
  /** A point on the body's midline, such as the pelvis (world): the inner
   * edge is the one nearer it. */
  midline?:THREE.Vector3,cfg=REVERSE_FOOT_CONFIG):PlantedFoot{
  ankle.updateWorldMatrix(true,false);toe.updateWorldMatrix(true,false);
  const a=new THREE.Vector3().setFromMatrixPosition(ankle.matrixWorld);
  const ball=new THREE.Vector3().setFromMatrixPosition(toe.matrixWorld);
  const up=new THREE.Vector3(0,1,0);
  const forward=ball.clone().sub(a).projectOnPlane(up);
  if(forward.lengthSq()<1e-10)throw new Error("A foot with no length along the ground");
  forward.normalize();
  const heel=a.clone().setY(groundY).addScaledVector(forward,-cfg.heelBackMeters);
  const tip=ball.clone().setY(groundY).addScaledVector(forward,cfg.toeTipMeters);
  // Across the foot (up x forward). Positive roll about it tips the heel's
  // side (behind the ball) upward.
  const across=new THREE.Vector3().crossVectors(up,forward).normalize();
  const level=ankleAxis?.clone().projectOnPlane(up);
  const axis=level&&level.lengthSq()>1e-6?level.normalize().multiplyScalar(Math.sign(level.dot(across))||1):across;
  // The edges: either side of the sole's line, midway between heel and ball.
  const mid=heel.clone().add(ball.clone().setY(groundY)).multiplyScalar(.5);
  const edgeA=mid.clone().addScaledVector(across,cfg.soleHalfWidthMeters),edgeB=mid.clone().addScaledVector(across,-cfg.soleHalfWidthMeters);
  // The inner edge is the one nearer the body's midline, measured level
  // (the world origin's vertical by default).
  const centre=(midline??new THREE.Vector3()).clone().setY(0);
  const toMid=(p:THREE.Vector3)=>p.clone().setY(0).distanceTo(centre);
  const [inner,outer]=toMid(edgeA)<toMid(edgeB)?[edgeA,edgeB]:[edgeB,edgeA];
  // Positive bank lifts the inner edge (onto the outer edge: inversion).
  const long=forward.clone();
  const lifted=inner.clone().sub(outer).applyAxisAngle(long,.1).add(outer);
  if(lifted.y<inner.y)long.negate();
  const turnedTip=tip.clone().sub(heel).applyAxisAngle(up,.1).add(heel);
  const outward=toMid(turnedTip)>toMid(tip)?1:-1;
  return {ankle:ankle.matrixWorld.clone(),toe:toe.matrixWorld.clone(),heel,ball,tip,axis,inner,outer,long,groundY,outward};
}
/** The planted foot moved by `delta` (world): a foot placed elsewhere keeps
 * its orientation and pivots. */
export function movePlantedFoot(f:PlantedFoot,delta:THREE.Vector3):PlantedFoot{
  // The floor: the sole's ground points never go below the ground.
  const d=delta.clone();
  const lowest=Math.min(f.heel.y,f.tip.y,f.inner.y,f.outer.y);
  if(lowest+d.y<f.groundY)d.y=f.groundY-lowest;
  const t=new THREE.Matrix4().makeTranslation(d.x,d.y,d.z);
  return {...f,ankle:t.clone().multiply(f.ankle),toe:t.clone().multiply(f.toe),heel:f.heel.clone().add(d),
    ball:f.ball.clone().add(d),tip:f.tip.clone().add(d),inner:f.inner.clone().add(d),outer:f.outer.clone().add(d),
    axis:f.axis.clone(),long:f.long.clone()};
}
/** A turn of `radians` about `axis` through `pivot` (world). */
function turnAbout(pivot:THREE.Vector3,axis:THREE.Vector3,radians:number):THREE.Matrix4{
  return new THREE.Matrix4().makeTranslation(pivot.x,pivot.y,pivot.z)
    .multiply(new THREE.Matrix4().makeRotationAxis(axis,radians))
    .multiply(new THREE.Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z));
}
/** Where the ankle and the toes go for a foot's controls: swivel, then
 * bank, then roll; the toes on their own. `ballRadians` is the roll taken
 * on the ball (the toes' backward bend). */
export function poseFoot(f:PlantedFoot,c:FootControls,ballRadians:number):RolledFoot{
  const up=new THREE.Vector3(0,1,0);
  const pivot=c.swivelPivot==="heel"?f.heel:c.swivelPivot==="tip"?f.tip:f.ball.clone().setY(f.groundY);
  const swivel=turnAbout(pivot,up,c.swivel*f.outward);
  const bank=c.bank>=0?turnAbout(f.outer,f.long,c.bank):turnAbout(f.inner,f.long,c.bank);
  const outer=swivel.multiply(bank);
  // The toes on their own: lifted (+) about the toe joint.
  const toeBent=turnAbout(f.ball,f.axis,-c.toes).multiply(f.toe);
  const r=rollFoot({...f,toe:toeBent},c.roll,ballRadians);
  return {ankle:outer.clone().multiply(r.ankle),toe:outer.clone().multiply(r.toe),pivot:r.pivot};
}
/** Where the ankle and the toes go for a roll. `ballRadians` is the roll
 * taken on the ball (the toes' backward bend). */
export function rollFoot(f:PlantedFoot,roll:number,ballRadians:number):RolledFoot{
  if(roll<0){
    const m=turnAbout(f.heel,f.axis,roll);
    return {ankle:m.clone().multiply(f.ankle),toe:m.clone().multiply(f.toe),pivot:"heel"};
  }
  if(roll===0)return {ankle:f.ankle.clone(),toe:f.toe.clone(),pivot:"flat"};
  const onBall=Math.min(roll,ballRadians),onTip=roll-onBall;
  const ball=turnAbout(f.ball,f.axis,onBall);
  if(onTip<=0)return {ankle:ball.clone().multiply(f.ankle),toe:f.toe.clone(),pivot:"ball"};
  const tip=turnAbout(f.tip,f.axis,onTip);
  return {ankle:tip.clone().multiply(ball).multiply(f.ankle),toe:tip.clone().multiply(f.toe),pivot:"tip"};
}

/**
 * The same foot moved by a clip (the Lab's foot lock; owner, 18 Dec: "move
 * the Lab foot lock onto the shared reverse foot"). A clip, not a roll
 * control, turns the foot, so its contacts are carried in its own bones:
 * the heel in the ankle's frame, the ball at the toe joint, the toe tips in
 * the toe's frame, measured once from a planted foot (the rest pose).
 */
export interface FootContacts{
  /** The heel's contact point in the ankle bone's frame. */
  readonly heel:THREE.Vector3;
  /** The toe tips' contact point in the toe bone's frame. */
  readonly tip:THREE.Vector3;
  /** The ball (the toe joint) above the sole at rest (m). */
  readonly ballHeight:number;
}
/** A planted foot's contacts, carried in its bones from now on. */
export function footContacts(f:PlantedFoot):FootContacts{
  return {heel:f.heel.clone().applyMatrix4(f.ankle.clone().invert()),tip:f.tip.clone().applyMatrix4(f.toe.clone().invert()),
    ballHeight:f.ball.y-f.groundY};
}
/** Where a clip-moved foot's contacts are now (world). */
export function contactsAt(c:FootContacts,ankle:THREE.Object3D,toe:THREE.Object3D):Record<FootPivot,THREE.Vector3>{
  return {heel:c.heel.clone().applyMatrix4(ankle.matrixWorld),ball:new THREE.Vector3().setFromMatrixPosition(toe.matrixWorld),
    tip:c.tip.clone().applyMatrix4(toe.matrixWorld)};
}
/** Which contact carries a clip-moved foot: the reverse foot's order, by
 * the foot's roll (the heel's rise against the ball, from rest). Rolled
 * back: the heel; rolled forward: the ball, then the toe tips once the ball
 * has left the ground; within `flatRadians` either way the foot is flat,
 * and the contact holding now (`hold`) keeps it, so a flat foot does not
 * flicker. Only contacts on the ground (`down`) can carry it. (A "lowest
 * point" rule picked the tips for standing feet: the tips are 23 cm ahead
 * of the heel, so a clip's 1-degree toes-down stance put them lowest.) */
export function carryingPivot(at:Readonly<Record<FootPivot,THREE.Vector3>>,c:FootContacts,
  down:Readonly<Record<FootPivot,boolean>>,hold:FootPivot|null,flatRadians=.05):FootPivot|null{
  const run=Math.hypot(at.ball.x-at.heel.x,at.ball.z-at.heel.z);
  const roll=Math.atan2(at.heel.y-(at.ball.y-c.ballHeight),Math.max(run,1e-6));
  const order:readonly FootPivot[]=roll<-flatRadians?["heel","ball","tip"]:roll>flatRadians?["ball","tip","heel"]:
    hold?[hold,"heel","ball","tip"]:["heel","ball","tip"];
  return order.find(p=>down[p])??null;
}
