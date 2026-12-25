/**
 * What the ground does to a body that comes down on it, by the speed it
 * meets it at (owner, 25 Dec: falls follow the drop, not a clip's length).
 * The same for both fighters. Pure rules, m/s.
 */
export const LANDING = {
  /** The legs take this without a pause (a jump on the level: about 3.5). */
  softMps: 5,
  /** Past this no legs hold it: down in a heap (about 4 m). */
  crashMps: 10,
  /** Fast enough over the ground to roll out of it. */
  rollMps: 2.2,
  /** Damage begins here (about 1.4 m) and takes a whole life here (12 m). */
  hurtMps: 5.2, deadlyMps: 15.3,
  /** The share of it a roll leaves, and a body that could not brace takes. */
  roll: .5, limp: 1.35,
} as const;
export type LandingKind = "soft" | "roll" | "hard" | "crash";

/** How a body lands on its feet at `mps`, going `ground` m/s over it. */
export function landingFor(mps: number, ground: number, c = LANDING): LandingKind {
  if (mps < c.softMps) return "soft";
  if (mps >= c.crashMps) return "crash";
  return ground >= c.rollMps ? "roll" : "hard";
}
/** The share of a whole life a landing takes: by its energy. */
export function fallHarm(mps: number, how: LandingKind | "limp", c = LANDING): number {
  const share = (mps * mps - c.hurtMps ** 2) / (c.deadlyMps ** 2 - c.hurtMps ** 2);
  return Math.max(0, Math.min(1, share * (how === "roll" ? c.roll : how === "limp" ? c.limp : 1)));
}
/** How far a drop of `mps` was (m), for the log. */
export const dropOf = (mps: number, gravity: number): number => mps * mps / (2 * gravity);
