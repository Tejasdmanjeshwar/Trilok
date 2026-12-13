import type { CombatCatalog } from "@trilok/combat";
import { EnemyCombatBrain, type AIProfile } from "./index";

/**
 * C6.6 Phase 5 (plan 20.4, determinism and debugging): every call that feeds
 * or asks the opponent's brain is recorded with its inputs and its answer,
 * beside the brain's profile and seed. A fresh brain with that profile and
 * seed, fed the same calls in the same order, must give the same decisions
 * (replayJournal), so a fight can be replayed from its log.
 */
export interface JournalEntry {
  readonly call: string;
  /** JSON of the call's arguments (the catalog is written as "$catalog"). */
  readonly args: string;
  /** JSON of its answer. */
  readonly result: string;
}
export interface DecisionJournal {
  readonly profile: AIProfile;
  readonly seed: number;
  readonly entries: JournalEntry[];
}

/** The brain's calls that change it or draw from its seeded random. */
export const JOURNALED_CALLS = [
  "reset", "setBattleStage", "observeDefense", "observeMove", "observeAttack", "selectTargetRegion",
  "markCommitted", "markRecovering", "onEncounter", "decide", "readsFeint", "takesOpening",
  "forgetReaction", "planReaction",
] as const;
const CATALOG = "$catalog";

function encode(value: unknown, catalog: CombatCatalog): string {
  return JSON.stringify(value === undefined ? null : value, (_key, v) => v === catalog ? CATALOG : v) ?? "null";
}
function decode(text: string, catalog: CombatCatalog): unknown {
  return JSON.parse(text, (_key, v) => v === CATALOG ? catalog : v);
}

/** A brain whose journaled calls are recorded in `journal`. */
export function journaledBrain(profile: AIProfile, seed: number, catalog: CombatCatalog):
  {brain: EnemyCombatBrain; journal: DecisionJournal} {
  const journal: DecisionJournal = {profile, seed, entries: []};
  const target = new EnemyCombatBrain(profile, seed);
  const calls = new Set<string>(JOURNALED_CALLS);
  const brain = new Proxy(target, {
    get(t, name, receiver) {
      const value = Reflect.get(t, name, receiver);
      if (typeof name !== "string" || !calls.has(name) || typeof value !== "function") return value;
      return (...args: unknown[]) => {
        const recorded = encode(args, catalog);
        const result = (value as (...a: unknown[]) => unknown).apply(t, args);
        journal.entries.push({call: name, args: recorded, result: encode(result, catalog)});
        return result;
      };
    },
  });
  return {brain, journal};
}

/** Replays a journal on a fresh brain: the entries whose answer differs (none: replayed exactly). */
export function replayJournal(journal: DecisionJournal, catalog: CombatCatalog):
  {readonly entries: number; readonly decisions: number; readonly mismatches: readonly number[]} {
  const brain = new EnemyCombatBrain(journal.profile, journal.seed) as unknown as
    Record<string, (...a: unknown[]) => unknown>;
  const mismatches: number[] = [];
  let decisions = 0;
  journal.entries.forEach((entry, i) => {
    const args = decode(entry.args, catalog) as unknown[];
    const result = encode(brain[entry.call]!.apply(brain, args), catalog);
    if (entry.result !== "null") decisions++;
    if (result !== entry.result) mismatches.push(i);
  });
  return {entries: journal.entries.length, decisions, mismatches};
}

/** The journal as text, for the end of a saved combat log. */
export function journalText(journal: DecisionJournal): string {
  return JSON.stringify(journal);
}
/** Reads a journal back from a saved combat log (null when it holds none). */
export function journalFromLog(log: string): DecisionJournal | null {
  const marker = "# decision journal ";
  const at = log.lastIndexOf(marker);
  if (at < 0) return null;
  const line = log.slice(at + marker.length).split("\n")[0]!;
  return JSON.parse(line) as DecisionJournal;
}
