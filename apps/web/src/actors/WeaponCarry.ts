import * as THREE from "three";
import type {MeleePropId} from "../studio/StudioMeleeProps";

/**
 * Weapons are carried, not swapped (owner, 25 Dec): what is not in hand is
 * on the body or on the ground, and it changes place only where a hand is.
 * Each hand has its own line of work (put this away, take that), played on
 * its arm over whatever the legs do. Pure rules and times here; the actor
 * (SkinnedWarrior) shows them, the fight (main) decides what they allow.
 */
export type CarryItem="bow"|"main"|"offhand"|"shield";
export type CarryPlace="hand"|"body"|"ground";
export type Places=Readonly<Partial<Record<CarryItem,CarryPlace>>>;
export type Hand="left"|"right";
/** What a fighter fights with: its bow, its hand weapon(s), or nothing. */
export type Held="bow"|"melee"|"none";
export const HAND_OF:Readonly<Record<CarryItem,Hand>>={bow:"left",main:"right",offhand:"left",shield:"left"};
export const otherSide=(h:Hand):Hand=>h==="left"?"right":"left";
/** Owner (25 Dec): the arm that strikes, or draws the string, badly hurt and
 * the other one sound enough and free: the weapon goes over to that. Two
 * hands on one weapon stay on it and change places. */
export const EXCHANGE={
  /** Hurt this much (0..1), and this much worse than the other arm. */
  hurt:.5,worse:.25,
  /** The hands meet this long after it starts (s). */
  swapAt:.32,
  /** They come together and part over this, each way (s). */
  leadSeconds:.3,
  /** Where: from the chest (body frame, m on 1.75 m), and half the way
   * between the palms. */
  at:[0,-.16,.34],apart:.045,
  /** What hangs on the body comes round to the other side over this (s). */
  roundSeconds:.7,
  /** Clips made ready for the other hand in one frame. */
  clipsPerFrame:1,
  /** The weaker hand's blows keep this share of their weight. */
  weakerHand:.88,
  /** On a two-handed weapon the hand that does not lead counts this much of
   * its arm's injury. */
  second:.5,
} as const;
export const armGivesOut=(hurt:Readonly<Record<Hand,number>>,main:Hand,c=EXCHANGE):boolean=>
  hurt[main]>=c.hurt&&hurt[main]-hurt[otherSide(main)]>=c.worse;
/** Long weapons go over the shoulder, the rest hang at the hip. */
const LONG:ReadonlySet<MeleePropId>=new Set<MeleePropId>(["greatsword","battle-axe","war-hammer","gada"]);
export const restsOn=(item:CarryItem,prop:MeleePropId|undefined):"back"|"hip"=>
  item==="bow"||item==="shield"||item==="main"&&!!prop&&LONG.has(prop)?"back":"hip";

/** One reach of a hand: its clips in turn, and when in them (s) the hand is
 * at the weapon's place. Measured from the palms' paths. */
export interface Reach {readonly clips:readonly {readonly id:string;readonly until:number}[];readonly swapAt:number;readonly rate:number}
const REACHES={
  hip:{take:{clips:[{id:"sword-shield-draw-1",until:.5},{id:"sword-shield-draw-2",until:.7667}],swapAt:.47,rate:1.25},
    put:{clips:[{id:"sword-shield-sheathe-1",until:1.12},{id:"sword-shield-sheathe-2",until:.6}],swapAt:1.05,rate:1.55}},
  back:{take:{clips:[{id:"greatsword-draw-1",until:.4667},{id:"greatsword-draw-2",until:.7667}],swapAt:.45,rate:1.1},
    put:{clips:[{id:"axe-disarm-over-shoulder",until:1.6333}],swapAt:.84,rate:1.45}},
  /** The left hand over its own shoulder: the bow, the shield. */
  left:{take:{clips:[{id:"longbow-equip-bow",until:.9}],swapAt:.28,rate:1},
    put:{clips:[{id:"longbow-disarm-bow",until:1.1}],swapAt:.42,rate:1.1}},
} as const satisfies Record<string,Record<"take"|"put",Reach>>;
/** Every clip the carrying uses (the left hand's hip draw is mirrored). */
export const CARRY_CLIPS:readonly string[]=[...new Set(Object.values(REACHES).flatMap(r=>[...r.take.clips,...r.put.clips].map(c=>c.id)))]
  .flatMap(id=>id.startsWith("sword-shield")?[id,id+"-mirror"]:[id]);
/** Along the ground on one side out of a run, and up again. */
export const SLIDE_CLIPS=["ual2-slide-start","ual2-slide-loop","ual2-slide-exit"] as const;
export const PICK_UP={
  /** Bends down for it, the right hand to the floor (measured: its palm is
   * lowest at 1.35 s), and up again. */
  clip:"getup-lifting",from:.5,grabAt:1.38,until:2.35,rate:1.45,
  /** Within this of it (m), standing still enough (m/s). */
  reachMeters:3,mps:.6,
  /** The body stands this far short of it (m, on a body of 1.75 m): where
   * the hand comes down. */
  standOff:.42,
  /** The hand goes over onto it for this long (s), has it once this near
   * (m), and at the latest this long after the clip's own moment, if it is
   * within `graspMeters` of it by then. */
  leadSeconds:.42,touchMeters:.09,lateSeconds:.22,graspMeters:.3,
  /** Let go of the way down again over this (s). */
  easeSeconds:.3,
  /** The knees bend by at most this share of the hips' height more than the
   * clip's do: a tall body, or a weapon lying lower than it stands. */
  stoopShare:.34};
/** Owner (26 Dec): taken in passing, out of a roll or a slide. The body
 * goes by it and the hand has it as it goes: no clip decides when. */
export const SNATCH={
  /** The way bends to a weapon within this angle of it (deg). */
  aimDeg:42,
  /** The body passes it this far to the side of the hand that takes it (m). */
  asideMeters:.3,
  /** A roll or slide covers this share of its own ground, for it to be low
   * where the weapon is. */
  stretch:{min:.55,max:1.35},
  /** The hand goes for it from this many arm's lengths off, this fast (share
   * a second), and has let go of the way after this (s). */
  from:1.75,perSecond:11,easeSeconds:.16,
  /** From this speed (m/s) a body can slide for it; a slide starts within
   * this of it (m), lasts this long (ms) and covers this at a run. */
  slideMps:3.3,slide:{ms:1050,meters:3.1,lowAt:.42},
  /** Where in a roll the shoulders are lowest (share of its time). */
  rollLowAt:.5,
  /** A slide is hard work (stamina points). */
  slidePoints:8,
} as const;
/** The way a roll or slide goes to have the weapon under the hand where the
 * body is lowest. `to`: the weapon from the body (m); `dir`: the way it was
 * asked to go (unit); `meters` and `profile`: its own ground, by its time.
 * Null: the weapon is not on that way. */
export function snatchWay(to:{readonly x:number;readonly z:number},dir:{readonly x:number;readonly z:number},
  move:{readonly meters:number;readonly profile:(t:number)=>number;readonly lowAt:number},hand:Hand,c=SNATCH):
  {readonly dir:{readonly x:number;readonly z:number};readonly meters:number}|null{
  const far=Math.hypot(to.x,to.z);
  if(far<1e-3||(to.x*dir.x+to.z*dir.z)/far<Math.cos(c.aimDeg*Math.PI/180))return null;
  // (Body frame: its left is +x where it faces +z.)
  const aside=Math.min(c.asideMeters,far*.6)*(hand==="right"?1:-1),turn=Math.asin(aside/far);
  const x=to.x/far,z=to.z/far,sin=Math.sin(turn),cos=Math.cos(turn);
  const way={x:x*cos+z*sin,z:z*cos-x*sin},along=far*Math.cos(turn);
  const meters=along/Math.max(.05,move.profile(move.lowAt));
  if(meters>move.meters*c.stretch.max+.35)return null;
  return {dir:way,meters:Math.max(move.meters*c.stretch.min,Math.min(move.meters*c.stretch.max,meters))};
}
/** How much the hand goes for a weapon it is passing: by how far that is
 * from its shoulder, in arm's lengths. */
export const snatchShare=(armLengths:number,c=SNATCH):number=>{
  const x=Math.max(0,Math.min(1,(c.from-armLengths)/(c.from-1)));
  return x*x*(3-2*x);
};
/** How far the hips come down for a hand to reach (m): `down` and `out` from
 * its shoulder to where the wrist must be, on an arm of `arm`. */
export const stoop=(down:number,out:number,arm:number,most:number):number=>
  Math.max(0,Math.min(most,down-Math.sqrt(Math.max(0,arm*arm-out*out))));
export const CARRY={
  /** An arm goes over to its clip and comes back over this (s). */
  blendIn:.12,blendOut:.22,
  /** The hand is led onto the weapon's place over this, round the swap (s). */
  leadSeconds:.24,
  /** The most the wrist turns off its clip for it (rad). */
  wristRad:1.4,
  /** A weapon taken settles into the grip (or into its place) over this (s). */
  settleSeconds:.16,
  /** In hand and ready this long after it was taken (s). */
  readySeconds:.26,
  /** The second hand starts this much after the first (s); with both going
   * over the back, one waits for the other. */
  stagger:.08,crossed:.34,
  /** A let-go weapon's hand opens for this long before the other work (s). */
  dropSeconds:.06,
  /** An arm hurt to its worst works at this share of the pace. */
  hurtPace:.5,
} as const;

export interface CarryStep {
  readonly item:CarryItem;readonly hand:Hand;readonly kind:"take"|"put"|"drop";
  /** Seconds from the start of the switch. */
  readonly from:number;readonly swapAt:number;readonly until:number;
  readonly reach:Reach|null;readonly rate:number;readonly mirrored:boolean;
}
export interface CarryPlan {readonly steps:readonly CarryStep[];
  /** What it was asked for, when that is in hand and ready, and when both
   * arms are done (s). */
  readonly to:Held;readonly readyAt:number;readonly doneAt:number}
export interface CarryAsk {
  readonly to:Held;readonly places:Places;readonly prop?:MeleePropId;readonly offhandProp?:MeleePropId;
  /** What is in hand is let fall, not put away. */
  readonly drop?:boolean;
  /** 0..1, how hurt each arm is. */
  readonly hurt?:Readonly<Record<Hand,number>>;
}
const partOf=(item:CarryItem):Held=>item==="bow"?"bow":"melee";
/** What each hand does to get from what is held to `to`. Null: nothing to
 * do, or what is asked for is not on the body. */
export function planCarry(a:CarryAsk,c=CARRY):CarryPlan|null{
  const items=Object.keys(a.places) as CarryItem[];
  const at=(item:CarryItem)=>a.places[item];
  const puts=items.filter(i=>at(i)==="hand"&&partOf(i)!==a.to),takes=items.filter(i=>at(i)==="body"&&partOf(i)===a.to);
  if(a.to!=="none"&&!["hand","body"].includes(at(a.to==="bow"?"bow":"main")??""))return null;
  if(!puts.length&&!takes.length)return null;
  const steps:CarryStep[]=[],busy:Record<Hand,number>={left:0,right:0};
  const over=(i:CarryItem)=>restsOn(i,i==="offhand"?a.offhandProp:a.prop)==="back";
  const add=(item:CarryItem,kind:"take"|"put"|"drop",from:number)=>{
    const hand=HAND_OF[item];
    if(kind==="drop"){steps.push({item,hand,kind,from,swapAt:from+c.dropSeconds/2,until:from+c.dropSeconds,reach:null,rate:1,mirrored:false});busy[hand]=from+c.dropSeconds;return;}
    const place=hand==="left"&&item!=="offhand"?"left":restsOn(item,item==="offhand"?a.offhandProp:a.prop);
    const reach:Reach=REACHES[place][kind],pace=1-(1-c.hurtPace)*Math.max(0,Math.min(1,a.hurt?.[hand]??0)),rate=reach.rate*pace;
    const length=reach.clips.reduce((s,x)=>s+x.until,0),swapAt=from+reach.swapAt/rate;
    // (Its own arm goes on to the next thing once this one is out of it.)
    steps.push({item,hand,kind,from,swapAt,until:from+length/rate,reach,rate,mirrored:item==="offhand"});
    busy[hand]=swapAt+c.settleSeconds;
  };
  // The hand weapon first where both are put away: it is the longer way.
  for(const i of [...puts].sort((x,y)=>x==="main"?-1:y==="main"?1:0))add(i,a.drop?"drop":"put",busy[HAND_OF[i]]);
  for(const i of takes){
    const other=steps.find(s=>s.hand!==HAND_OF[i]&&s.kind==="put");
    const crossed=other&&over(i)&&over(other.item)?c.crossed:steps.length?c.stagger:0;
    add(i,"take",Math.max(busy[HAND_OF[i]],crossed,
      // A bow is drawn with the right hand: it is taken as that comes free.
      i==="bow"&&other?other.swapAt-.3:0));
  }
  const taken=steps.filter(s=>s.kind==="take"),main=taken.find(s=>s.item===(a.to==="bow"?"bow":"main"))??taken[0];
  const last=Math.max(...steps.map(s=>s.swapAt));
  // (Ready when the other one is out of its hands too: a hurt arm is slow.)
  const cleared=Math.max(0,...steps.filter(s=>s.kind!=="take").map(s=>s.swapAt));
  return {steps,to:a.to,readyAt:main?Math.max(main.swapAt,cleared)+c.readySeconds:last+c.settleSeconds,
    doneAt:Math.max(...steps.map(s=>s.until),last+c.settleSeconds)};
}
/** Where a step's arm is in its clips at `t` (s of the switch), and how much
 * of it shows. */
export function reachAt(step:CarryStep,t:number,c=CARRY):{readonly id:string;readonly seconds:number;readonly weight:number}|null{
  if(!step.reach||t<=step.from||t>=step.until)return null;
  let s=(t-step.from)*step.rate,k=0;
  while(k<step.reach.clips.length-1&&s>step.reach.clips[k]!.until){s-=step.reach.clips[k]!.until;k++;}
  const clip=step.reach.clips[k]!;
  const ease=(x:number)=>{const v=Math.max(0,Math.min(1,x));return v*v*(3-2*v);};
  return {id:clip.id+(step.mirrored?"-mirror":""),seconds:Math.min(clip.until,s),
    weight:Math.min(ease((t-step.from)/c.blendIn),ease((step.until-t)/c.blendOut))};
}
/** How much the hand is led onto the weapon's own place at `t`. */
export const leadAt=(swapAt:number,t:number,c:{readonly leadSeconds:number}=CARRY):number=>{
  const x=1-Math.abs(t-swapAt)/c.leadSeconds;
  return x<=0?0:x*x*(3-2*x);
};

/** A blow that beats a weapon by far more than the hand on it holds tears it
 * out (WeaponContest's force and resistance, which count the strength,
 * stamina and wounds of both). The same for both fighters. */
export const DISARM={
  /** A guard beaten by this much; a swing beaten back by this much. */
  guard:2.9,swing:2.4,
  /** Two hands on it hold this much more. */
  twoHands:1.35,
  /** The arm that holds it hurt this badly by a heavy blow lets it go. */
  arm:.6} as const;
export const tornOut=(force:number,resistance:number,o:{readonly twoHands:boolean;readonly swing:boolean},c=DISARM):boolean=>
  force>0&&resistance>0&&force/resistance>(o.swing?c.swing:c.guard)*(o.twoHands?c.twoHands:1);

/** Where an item rests on the body: its frame's axes (body frame: x left,
 * y up, z forward) and its grip against a bone (m). `out`: the way off the
 * skin. */
export interface RestPose {readonly bone:"chest"|"pelvis";readonly at:readonly [number,number,number];
  /** The weapon's length (grip to head), and the way its flat faces. */
  readonly along:readonly [number,number,number];readonly out:readonly [number,number,number]}
/** `loop`: it hangs in one, by its haft: head up at the belt, `at` for the
 * loop itself. */
export function restPose(item:CarryItem,on:"back"|"hip",loop=false):RestPose{
  if(item==="shield")return {bone:"chest",at:[0,-.12,-.08],along:[0,1,0],out:[0,0,-1]};
  if(item==="bow")return {bone:"chest",at:[.04,-.1,-.08],along:[.45,.89,0],out:[0,0,-1]};
  if(on==="back")return {bone:"chest",at:[-.15,.24,-.08],along:[.42,-.9,0],out:[0,0,-1]};
  const side=item==="offhand"?-1:1;
  if(loop)return {bone:"pelvis",at:[.13*side,.09,.02],along:[.1*side,.97,-.22],out:[side,0,0]};
  return {bone:"pelvis",at:[.16*side,.1,.12],along:[.1*side,-.72,-.68],out:[side,0,0]};
}
/** The rotation that lays `length` along `along` with `flat` facing `out`. */
/** The same place on the body's other side. */
export const mirroredRest=(p:RestPose,mirror:boolean):RestPose=>{
  const m=([x,y,z]:readonly [number,number,number]):readonly [number,number,number]=>[-x,y,z];
  return mirror?{bone:p.bone,at:m(p.at),along:m(p.along),out:m(p.out)}:p;
};
export function restRotation(pose:RestPose,length:THREE.Vector3,flat:THREE.Vector3):THREE.Quaternion{
  const y=new THREE.Vector3(...pose.along).normalize(),z=new THREE.Vector3(...pose.out);
  z.addScaledVector(y,-z.dot(y)).normalize();
  const l=length.clone().normalize(),f=flat.clone().addScaledVector(l,-flat.dot(l)).normalize();
  const to=new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y,z),y,z);
  const from=new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(l,f),l,f);
  return new THREE.Quaternion().setFromRotationMatrix(to.multiply(from.transpose()));
}
