import {LAB_ARENA, ARENA_OUTSKIRTS_METERS} from "../movement/CombatSpacing";
import {EVASION_CONFIG} from "../actors/Evasion";
import {LAB_CHARGES} from "../actors/SkinnedWarriorMotions";
import type {HitWeight} from "../combat/HitReactions";
import {RANGED_CONTACT_LATE_TICKS} from "@trilok/combat";

/** Numbers that more than one module of the fight goes by. */

/** The arena and its outskirts: where a fighter may go to get clear. */
export const OUTSKIRTS = {center: LAB_ARENA.center, radius: LAB_ARENA.radius + ARENA_OUTSKIRTS_METERS};
/** Physics stage 2: the blow's impulse and what it does to the struck body. */
export const STEP_REACTION_ID="hit-receiving-an-uppercut";
export const ESCAPE_MAX_SPEED=3.8;
/** Their durations (ms): a steady burst of ~4.3 m/s that clears 15 cm in
 * ~45 ms (it must read as clearing the strike it is timed against: at 380
 * ms it cleared 97 ms after the strike in CI), under the 5 m/s limit. */
export const DODGE_BACK_MS=EVASION_CONFIG.hop.ms;
/** A dodge stays this far inside the arena's edge (m). */
export const DODGE_EDGE_METERS=.3;
/** Phase 3b (Tejas, 11-12 Dec): after a dodge against a melee blow the
 * dodger carries straight on away from the attacker, as the dodge's own
 * follow-through (it starts the moment the dodge clip ends, not at the
 * turn's end): an archer reopens its shooting distance, a melee fighter
 * steps just out of reach (m). A dodge the blade still grazed (geometry
 * decided) carries on less far. Its pace (m/s): an archer at the escape's
 * run (ESCAPE_MAX_SPEED), a melee fighter at a back-pedal; both under the
 * 5 m/s limit of a defending fighter. */
export const DODGE_SPACING_METERS={ranged:{clean:2.4,grazed:1.6},melee:{clean:.6,grazed:.3}} as const;
export const DODGE_SPACING_SPEED={ranged:3,melee:2.3} as const;
/** Owner (C6.6 6c, earned escapes): a ranged fighter that dodges a melee
 * blow perfectly (untouched) rolls clear instead of the carry above: it
 * turns toward the way out (escapePlan), dives forward and comes up facing
 * the threat. It starts once the dodge's own burst is over (out of the
 * blade's reach: the blow has resolved). Tired, it rolls shorter (the
 * dodge's distance share) and slower (its speed share); it costs a dodge's
 * stamina per metre. Its counter opening (quick draw) opens as it comes up.
 * `rate` plays the dive clip faster than authored; `turnDegPerSecond` caps
 * how fast it turns to the way out and back. No clip for its weapon
 * (LAB_ESCAPE_ROLLS) or no room: the ordinary carry. The same for both
 * fighters, by discipline.
 * With `riseIntoDraw`, an archer whose opening waits for it readies its bow
 * as it gets back on its feet (the roll's rise lead, measured on the clip):
 * the draw comes in on its upper body over the end of the roll, so it comes
 * up drawing rather than standing first. */
export const ESCAPE_ROLL={meters:2.8,rate:1.3,turnDegPerSecond:540,minMeters:1.2,riseIntoDraw:true,
  /** 6c: the dodge and the roll together cover at most this (m): the roll
   * is what the dodge left of it. */
  totalMeters:4.5,
  /** 6c: an archer whose opening waits for it comes out of the roll
   * kneeling ("kneel": the legs held low where it is back on its feet, the
   * draw and the shot on the upper body, rising after the release) or
   * standing ("rise"). */
  // Owner (16 Dec): the first version, coming up drawing and loosing as
  // it rises, read better than the kneel ("broken animation, robotic").
  exit:"rise" as "kneel"|"rise",
  /** Owner (16 Dec): the grades of a blade's dodge an archer rolls out of
   * (a perfect one only, before: it never rolled in a 71 s fight). */
  rollGrades:["perfect","good"] as readonly string[],
  /** Owner (15 Dec): the roll chains out of the dodge as it lands (its
   * travel this far along), carrying its momentum, not after it has
   * settled (it stood ~0.5 s before rolling). */
  chainAtTravel:.85,
  /** Owner (15 Dec): a dodge made with the intent to roll (a perfect dodge
   * by an archer, the grade known at the press) is one action with it: its
   * travel leans this share toward the roll's way, and the body turns into
   * the roll from this share of the dodge's time (in the air), so the dive
   * carries straight on. */
  intentLeanShare:.4,intentTurnFromShare:.35} as const;
/** An escape roll peaks at most at this share of the defending speed limit. */
export const ROLL_SPEED_SHARE=.95;
export const LOW_SWING={belowHipShare:.75,after:2,holdSeconds:5};
/** A tap this long before a rolled fighter's opening opens (as it rises)
 * is kept and taken as it opens (ms). */
export const ROLL_COUNTER_BUFFER_MS=300;
/** Owner (13 Dec): a miss is punished by footwork, the same rule for the
 * hero and the opponent. A melee blow that misses an archer (no defence:
 * out of reach, short, wide) lets the archer back off as after a dodge
 * (DODGE_SPACING_METERS.ranged.clean). An arrow that misses a melee
 * fighter (or that it dodged) sends it charging in while the archer
 * recovers: up to closeMeters at its weapon's pace (pressIn), stopping inside its strike's
 * reach (exposedReach, less reachMarginMeters). The archer that missed is
 * pinned meanwhile: it makes no room until the charge has ended (pinSlackMs
 * more). A charge that ends in reach while the archer still holds the turn
 * catches it recovering: the exposed opening at once (no grace: the miss is
 * what let it in). Tunable; the same for both fighters. */
export const MISS_PUNISH_CONFIG={closeMeters:6,reachMarginMeters:.25,pinSlackMs:200};
/** Owner (C6.6): a sudden threat to a vulnerable region is slipped by
 * instinct. Whether is the general rule (@trilok/combat-ai
 * protectiveReflexChance: the defender's reflex, the region's vulnerability
 * from its anatomy, how hard the release was to read); this is how it shows:
 * the upper body jerks sideways off the flight's line (ProceduralPose.slip:
 * the hit volumes move with the bones, so the flight still decides). The
 * same for both fighters (the hero's reflex is HERO_NATURE's). */
export const REFLEX_SLIP={slipDeg:28,
  /** The slip starts this long before the arrow is due (it is out by
   * ~50 ms and held, ProceduralPose slip), and never before the flinch
   * can start (the release seen, flinchLatencyMs after). */
  leadMs:70};
/** Phase 6b: the turn and reach last seen for exposed openings (offerExposed). */
/** Phase 6b: an archer is exposed only once it could have kept its distance:
 * in reach for graceMs while able to act (its turn handed to it, not
 * staggered or defending) and with the blade recovered from its own blow.
 * Tunable; the same for both fighters. */
export const EXPOSED_OPENING={graceMs:600};
export const DEFENCE_SHOWN_MS=1500,DODGE_WHIFF_MS=450,PARRY_WHIFF_MS=320;
/** A foot coming down this fast in an attack is a landing (m/s). */
export const LEAP_DOWN_MPS=2.4;
/** Phase 4: how long after an arrow lands its archer is open to a stalker (ms). */
export const STALK_OPENING_MS=2500;
/** How deep an arrow goes into a shield (m), and how long it stays (exchanges). */
export const SHIELD_ARROW={depth:.07};
/** The clips a body leaps or runs into its blow with. */
export const CHARGE_CLIPS:ReadonlySet<string>=new Set(Object.values(LAB_CHARGES).flat().flatMap(s=>s.clips.map(c=>c.id)));
/** Longest a stagger may hold the opponent's turn (ms): past the heaviest
 * hit's reaction, a stuck state is reported and the turn goes on. */
export const STAGGER_LIMIT_MS = 2500;
/** A dodge pressed later than this before its blow is not shown (ms). */
export const LATE_DODGE_SHOWN_MS = 200;
/** A parry's (or intercept's) active time and any defence's recovery (ms),
 * for its action timeline. */
export const DEFENCE_ACTIVE_MS = 250, DEFENCE_RECOVERY_MS = 200;
/** A turn into a roll that does not come (the dodge was not clean) ends
 * this long after its dodge (ms). */
export const ROLL_INTENT_HOLD_MS = 600;
/** Phase 2: without a defence window (none legal), the defender still
 * braces this long before the blow (ms). */
export const BRACE_FALLBACK_LEAD_MS = 300;
/** Phase 4: the defender guards for the whole threat: a melee blow from
 * its start (its run in and wind-up), not only once the defence window
 * opens; a projectile from the window (the archer's draw is far off). */
export const GUARD_WHOLE_MELEE_THREAT = true;
export const MOVE_NAMES: Readonly<Record<string, string>> = {
  arrow: "Arrow",
  recover_shot: "Recovery shot",
  quick_draw: "Quick draw",
  rakshasa_quick_draw: "Quick draw",
  slash: "Quick slash",
  rapid_slash: "Rapid slash",
  feint_slash: "Feint",
  rakshasa_rapid_slash: "Rapid slash",
  thrust: "Thrust",
  rakshasa_thrust: "Thrust",
  kick: "Kick",
  rakshasa_kick: "Kick",
  heavy_crush: "Heavy crush",
};
/** The distance a hero melee strike is planned over: a free swing lunges
 * this far past its own reach. */
export const FREE_SWING={lungeMeters:.7,ignoredBeyondMeters:.9};
/** A gap this much past what the windup closes is still swung at (m). */
export const CLOSING_SLACK_METERS=.3;
/**
 * C6.6 Phase 4: a run handed into the strike (owner, 12 Dec: "use the
 * momentum... the locomotion is part of the attack"). runSpeed: the run's
 * speed at the hand-over (m/s); slowMs: how long the windup takes to slow it
 * to the strike; peakShare: a carried run cruises under this share of the
 * closing limit (LAB_MAX_CLOSE_SPEED), taking longer if it must. A blow landed with at least momentumMps carried pushes the
 * target farther (pushPerMps per m/s over it, at most maxExtraPush m) and
 * lands as a heavy hit from heavyAboveMps. damageBonus is a share of the
 * blow's damage, 0: the owner's call (the core's damage is unchanged).
 */
export const RUN_UP_CONFIG={enabled:true,runSpeed:4.2,slowMs:450,peakShare:.9,momentumMps:2.5,pushPerMps:.3,maxExtraPush:.7,heavyAboveMps:3.5,damageBonus:0};
/** Tunable: the longest an attack waits for its run to be allowed (ms). */
export const CLOSE_WAIT_MAX_MS = 3000;
/** How far a blow jolts a body lying on the ground (deg). */
export const LYING_JOLT_DEG:Readonly<Record<HitWeight,number>>={flinch:5,light:9,heavy:15};
/** Phase 4: how long past its planned impact an arrow's flight is still swept for contact (ms). */
export const ARROW_LATE_MS=RANGED_CONTACT_LATE_TICKS;
/** A jump or dodge pressed while the body is still busy is kept this long
 * and starts the moment it may; a tap is enough, nothing is held. */
export const EVADE_BUFFER_MS=350;
/** How a killed body's speed runs out as its legs go (its travel per m/s, s). */
export const DEAD_WEIGHT=(()=>{const seconds=.45,ms=1100,left=Math.exp(-ms/1000/seconds);
  return {seconds:seconds*(1-left),ms,profile:(t:number)=>(1-Math.exp(-t*ms/1000/seconds))/(1-left)};})();
