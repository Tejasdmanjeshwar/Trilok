# Paired sequences: two fighters, one description

A paired sequence is something two fighters go through together after a deep blow: a sword
stays in the wound, a foot goes against the body, the sword is pulled out. It is data. The
player does not know which sequence it plays.

| File | What it holds |
| --- | --- |
| `apps/web/src/combat/PairedSequences.ts` | The sequences. **A new one is a new entry here.** |
| `apps/web/src/combat/PairedSequence.ts` | What an entry may say, its timing, and the check that refuses one that cannot be played (it runs when the game loads) |
| `apps/web/src/fight/PairedPlay.ts` | Starts and plays them; one table entry for each kind of step |
| `tests/paired-sequence.test.ts` | The rules, and a second sequence made only of data |

## What an entry says

- `start`: what the blow must be. Weapon edge (or blunt) with a chance for each, the regions it
  may land on, how much life it took, how much is left, how much it bled.
- `kind`, `perFight`: how often a fighter may play one of this kind in a fight.
- `cues`: the timed steps (ms after the blow). Kinds: `strike` (an attack clip that reaches the
  other), `jolt`, `contact`, `note` (combat log), `bleed`, `shake`, `harm`, `reel`, and
  `let_go` (at the end only).
- `grip` (optional): the weapon is held in the wound, how deep, and when it comes out.
- `brace` (optional): a foot goes onto the other's body, where, and when.
- `ends`: the last part. It also plays, at once, if the sequence is broken off (either fighter
  falls or goes limp, or the weapon is knocked loose).
- `afterMs`: how long both are still held after that.
- `says`: the texts for the player, the controls and the combat log.

The same entry serves both fighters. The first entry that a blow fits is the one that may start.

## What still needs code or animation

- **An animation** that suits the motion, if the library has none.
- **A new kind of step or contact** (a hand on a throat, a throw): one more `Act` type and one
  entry in the table of `PairedPlay.ts`, once; after that every sequence can use it.
- **Another way to start** than a blow that landed (a grab, a button): `start` covers blows only.

To see the stuck weapon every time: `?stuck=1` in the game's address.
