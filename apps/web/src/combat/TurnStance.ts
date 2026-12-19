/**
 * Owner (16 Dec): no "end turn". A fighter that passes its turn takes a
 * stance for the opponent's turn, offered by the situation (the matchup,
 * the distance, both fighters' stamina), two at a time: the one that fits,
 * and its opposite trade. Each stance changes something real while the
 * opponent acts (how it moves, rests, takes a blow, dodges, presses),
 * shown on the body, never only a label. The player still defends live.
 * The same rules for both fighters: the AI picks by its nature.
 * Pure (no Three.js, no DOM); its numbers are data.
 */
export type StanceId = "keep_range" | "catch_breath" | "stalk" | "brace" | "stay_light";
export type StanceClass = "ranged" | "melee";

export interface StanceEffect {
  readonly label: string;
  /** What the body does, for the log and the status line. */
  readonly does: string;
  /** An archer backs off by instinct from a blade inside its range. */
  readonly keepsRange: boolean;
  /** A blade presses an archer between its moves (reads it, edges in). */
  readonly stalks: boolean;
  /** Presses at all (a charge on a draw, a retreat run down). */
  readonly presses: boolean;
  /** Added to its chance to commit on an archer. */
  readonly commitShift: number;
  /** Standing rest's rate (x). */
  readonly restRate: number;
  /** Top speed (x). */
  readonly speedShare: number;
  /** How hard a blow it takes on its feet before stepping (x). */
  readonly balanceShare: number;
  /** How far its dodges carry (x). */
  readonly dodgeShare: number;
  /** Its guard held up (the body's cue). */
  readonly guardUp: boolean;
  /** A forward stance (an aggressive fighter leans to it). */
  readonly forward: boolean;
}

const effect = (e: Partial<StanceEffect> & Pick<StanceEffect, "label" | "does">): StanceEffect => Object.freeze({
  keepsRange: false, stalks: false, presses: true, commitShift: 0, restRate: 1, speedShare: 1,
  balanceShare: 1, dodgeShare: 1, guardUp: false, forward: false, ...e,
});

export const STANCES: Readonly<Record<StanceId, StanceEffect>> = Object.freeze({
  keep_range: effect({label: "Keep range", does: "backs off by instinct while the blade closes (spends stamina)", keepsRange: true}),
  catch_breath: effect({label: "Catch breath", does: "stands and gets its breath back twice as fast; slower to dodge, closer to stepping under a blow",
    presses: false, commitShift: -.1, restRate: 2, balanceShare: .9, dodgeShare: .9}),
  stalk: effect({label: "Stalk", does: "edges in and reads the archer, quicker to charge its draw; rests at half the rate",
    stalks: true, commitShift: .15, restRate: .5, forward: true}),
  brace: effect({label: "Brace", does: "guard up, feet set: takes harder blows without stepping, moves and dodges shorter",
    commitShift: -.15, speedShare: .75, balanceShare: 1.35, dodgeShare: .85, guardUp: true}),
  stay_light: effect({label: "Stay light", does: "on its toes: dodges carry further, no rest, steps under a lighter blow",
    keepsRange: true, restRate: 0, balanceShare: .85, dodgeShare: 1.15, forward: true}),
});

export const STANCE_RULES = {
  /** Under this share of its stamina it is offered its breath first. */
  tiredShare: .35,
  /** Melee fighters this close are in each other's reach (m). */
  closeMeters: 3.5,
  /** The AI: its chance to take the second offer, and how far its temper
   * moves it toward a forward stance (or away). */
  altBase: .2, aggressionWeight: .6,
};

export interface StanceSituation {
  readonly self: StanceClass;
  readonly other: StanceClass;
  readonly separation: number;
  /** Its stamina share. */
  readonly selfShare: number;
}

/** The two stances offered: the one that fits, then its opposite trade. */
export function stanceOptions(s: StanceSituation, rules = STANCE_RULES): readonly [StanceId, StanceId] {
  const tired = s.selfShare < rules.tiredShare;
  if (s.self === "ranged" && s.other === "melee") return tired ? ["catch_breath", "keep_range"] : ["keep_range", "catch_breath"];
  if (s.self === "melee" && s.other === "ranged") return tired ? ["catch_breath", "brace"] : ["stalk", "brace"];
  if (s.self === "melee") {
    if (tired) return ["catch_breath", "brace"];
    return s.separation < rules.closeMeters ? ["brace", "stay_light"] : ["stay_light", "brace"];
  }
  return tired ? ["catch_breath", "stay_light"] : ["stay_light", "catch_breath"];
}

/** The AI's pick: the stance that fits, or now and then the other, an
 * aggressive fighter leaning to the forward one. */
export function chooseStance(options: readonly [StanceId, StanceId], aggression: number, draw: () => number,
  rules = STANCE_RULES): StanceId {
  const [main, alt] = options;
  const lean = (STANCES[alt].forward ? 1 : STANCES[main].forward ? -1 : 0) * (aggression - .5) * rules.aggressionWeight;
  const chance = Math.min(1, Math.max(0, rules.altBase + lean));
  return draw() < chance ? alt : main;
}
