# Character Studio C6.6 — implementation review

C6.6 scope is in the [C6 plan](character-studio-c6-plan.md) (Gameplay Lab integration, aim and projectiles, C6.5 follow-ups, morphology, optimization and the C6 phase acceptance). Same working rules as C6.5: one implementation branch (`feat/c6-6`), push once per batch, merge only on owner approval, targeted Chromium checks via `e2e/chromium-targets.json`, the full matrix only at the end of C6.

## Batch 1 — Mixamo packs: greatsword, sword and shield, axe (2026-12-05)

Owner: retarget the supplied Mixamo packs as the first C6.6 step; remove the source files once baked; shrink and optimize the clip storage later in C6.6.

- **Packs:** Great Sword (51 clips), Pro Sword and Shield (51) and Pro Melee Axe (47): 149 clips, about 280 s of motion. The plain Sword and Shield pack is the Pro set without the two draw clips, so it isn't used.
- **Source catalog** (`assets/animations/sources/mixamo-packs-v1.json`, built by `scripts/catalog-c66-mixamo-packs.py`):
  - archive and per-clip SHA-256, durations
  - asset ID (`greatsword-slash-3`), product ID (`attack.greatsword.slash-3`), label ("Greatsword · slash 3") and category from the file name
  - loop for idles, walks, runs, strafes and crouch moves; one-shot for the rest
  - exact duplicate files are kept once
- **Baker** (`scripts/bake-c66-mixamo-packs.mjs`): the archery source baker generalised to packs. Same Mixamo source mapping, world-delta retarget, MakeHuman FK and residual check (worst 0.000003°). The pelvis is locked; the hip path is the reference-only trajectory (up to 4.3 m of travel in the jump and slide attacks).
  - **Markers:** one-shot attacks and spells get wind-up, strike (or release) and recover from source hand speed relative to the hips (the Kevin action rule).
  - **Footer fix:** the pack FBX files end one byte longer than three's FBXLoader allows for, so it read the footer as a node ("Unknown property type"). The baker cuts the file 160 bytes after the top-level null record, where the loader stops; nothing after that record is read.
  - **Key budget:** the clip contract allows 8192 keys over all tracks (167 a track). 11 long clips (idles up to 11 s, combos, jump and slide attacks) are sampled evenly at 167 keys, about 15 fps for the longest idle and 47 fps for the 3.5 s slash.
- **Source files:** the owner's zips were pushed to a temporary orphan branch (`tmp/mixamo-sources`) that the bake workflow reads; they never enter the code history. The committed clips match a fresh bake byte for byte. The branch is to be deleted once the batch is reviewed (this session can't delete branches; the owner deletes it); without it, PR runs of the bake workflow skip with a notice. A draft GitHub release was the first choice, but this session can't create releases.
- **Size:** 38 MB of clip JSON (about 14 MB compressed). The clip manifests are bundled; the clips are fetched only when selected (`ensureStudioAnimation`), so they add nothing to Studio startup. The compact clip format comes later in C6.6.
- **Studio:** three new chips in Base · body motion: Greatsword, Sword & shield and Axe. Each pack's clips appear under its own chip only, as the alt set does.
- **Chromium:** a sample of ten clips (stance, attack, walk and run, block, hit and death) at 0, 50 and 100%, three-quarter view. The check waits for an on-demand clip to arrive before reading it.
- **Not yet:** held weapons for these clips (a greatsword, sword and shield or axe in the hands), keep/drop review.

## Batch 2 — Melee props in any clip, two-handed grip, loops without drift (2026-12-05)

Owner review of batch 1:
1. Greatsword clips: the weapon was not oriented or gripped properly.
2. Sword and shield draw and sheathe: the sword passed through the body and jumped.
3. Some clips displaced the character (strafes).
4. Battle axe and war hammer props were needed (and a hand axe and mace).
5. Any melee prop should work in any melee clip, sword in axe clips and so on, or no prop; the sword in the sword and shield clips should be replaceable.

Causes:
- **(1)** C5 weapons ride the main hand only, at the angle our own clips hold them. The Mixamo clips were animated with Mixamo's weapon, so the blade pointed elsewhere and the second hand wasn't on the hilt.
- **(2)** The sword is always in the hand, so a draw passes it through the hip, and the C5 clearance solve then pushes it out of the body (the jump).
- **(3)** The Studio shows a clip's vertical and sideways hip path and drops forward travel; in a strafe the sideways path is the travel.

Changes (items 1, 3, 4 and 5; item 2 moved to batch 4):
- **Melee loadout** ("Weapon and grip" → "Melee weapon and shield…"): weapon (sword, greatsword, hand axe, battle axe, mace, war hammer or none), weapon hand, and a heater or round shield (or none) on the other arm. It works in any full-body clip, and it is not a C5 grip (no pose solve, no clearance pushing).
- **Props** (`StudioMeleeProps.ts`): built in code, each in its handle frame: grip at the origin, +Y toward the head, -X the leading edge. That is the C5 sword hand frame (handle across the closed fingers from little finger to index, knuckles leading), so one fist rule holds every prop. Each prop has a handle span; two-handed ones (greatsword, battle axe, war hammer) leave room for the second fist.
- **Grip rule:** one hand: the prop rides the main palm in that frame, measured once on the palm bone. Two-handed prop with the other fist within 0.32 m: the handle runs along the line between the fists (the source clip had both hands on one handle, so that line is the handle whatever weapon the clip was made with), the upper fist at the main grip; it eases back to one hand as the fists part (0.32–0.46 m). The fists close as in the axe ready stance, from the hold clip for each side.
- **Loops keep their sway, not their drift:** a looping move's steady sideways and vertical drift over the cycle is removed from the shown hip path (it is travel, for gameplay). One-shots keep theirs.
- **Chromium:** eight pack clips, each with a different loadout (including no weapon with a shield, the left hand, and a strafe), at 0, 50 and 100 %. `fullBodyEquipment` accepts `melee:<weapon>:<hand>:<shield>`. The Studio metrics report the melee prop and its two-hand share.

## Batch 3 — Per-frame grip solver (2026-12-06)

Owner review of batch 2: the hands still did not grip the handle properly; a proper solver was needed for gripping, prop alignment and adjustment. Agreed: solve every frame (it is cheap: one two-bone IK and a few vector ops).

Causes:
- The handle followed the line between the fists, so any gap or skew in the retargeted hands tilted the prop, and the off fist was never moved onto the handle.
- The fingers used one closed-fist pose for every handle thickness.

Changes:
- **Source grip measured in the bake:** for the two-handed pack the baker records, per frame, the handle direction in each wrist's frame (from the source fists), and the manifest keeps the average (`grip`: direction per hand, spread, hand gap, upper-hand share, frames used). Measured: spread about 12°, hand gap 0.15 m, right hand upper 90 % of frames. Every Mixamo pack clip uses it; other clips use the anatomical fist line.
- **Solver per frame** (`StudioMeleePropPreview.solve`): the prop's axis comes from the main wrist and the measured grip; the off fist gets the nearest free slot on the handle (a fist width apart, inside the handle ends); a two-bone IK moves the off arm there keeping its elbow plane, and the off wrist turns onto the handle (at most 70°). Full weight under 0.22 m between the fists, none from 0.40 m. The solved pose replaces the clip pose for that frame (the clip data is unchanged).
- **Finger wrap by handle thickness:** the sword-handle contact angles are scaled to each prop's handle radius (within the joint limits).
- **Chromium:** eight targets (greatsword, battle axe, war hammer, hand axe, sword and shield) at 0, 50 and 100 % from the three-quarter view and a new `three-quarter-close` view. A fully two-handed frame whose off fist ends more than 1.5 cm from its slot fails.

## Batch 3b — Hand sockets fitted to the handle (2026-12-06)

Owner review of batch 3: the grip still failed in every clip, for example the handle beside both fists (greatsword draw 2), through the wrist with clawed fingers (blocking 3), the hands on top of the handle (crouching 6), and a fist closed beside an axe shaft. It has to work for every clip, prop and hand.

Causes (batch 3):
- The handle direction was the line between the source's two fists, not the line through our closed fist, so the prop pivoted out of the hand.
- The fist frame was fitted against whatever finger pose was showing when the prop was made, and the fingers then closed by fixed angles without regard to where the handle was.
- The check measured the other fist against the target the solver itself set (always zero), and the CI close view was too far out to show a grip.

Changes:
- **Hand sockets** (`StudioMeleeGrip.ts`): for each hand and handle thickness, the handle is laid across the open palm at the knuckle crease (12° hammer-grip lean); each finger closes from open until its skin touches the handle; the thumb takes the pose that wraps the handle over the fingers without entering it. Fitted on the skinned hand mesh in the palm's frame (independent of the arm and the clip), about 0.1 s per hand, cached per body shape.
- **Prop on the main socket:** the prop rides the main hand's socket exactly, so the handle always runs through that fist. Its direction agrees with the source clips' fist line to 19° (right) and 4° (left).
- **Other hand per frame:** its socket is turned onto the handle by the smallest turn (its pronation goes into the forearm twist, not the wrist), and a two-bone arm solve puts it on its slot one fist from the main fist (above or below, as the source held it). When the slot is out of reach, the main arm brings the handle the rest of the way. Its fingers close as it takes hold; it lets go with distance (0.20–0.36 m).
- **Checks on the skin, not the solver:**
  - Vitest: every digit of both hands touches each handle thickness within 2 mm and enters it by less than 2.5 mm; every key of all 149 pack clips with the greatsword, battle axe and war hammer, both lead hands: main fist exact, other fist within 3 mm and 1° whenever it holds, and a skin check of both hands on every 12th held key. Measured: other fist within 1.8 mm and 0.4°; the greatsword pack holds with both hands on 90 % of keys.
  - Chromium: the Studio's hand focus (`right-hand`, `left-hand`) for close-ups; a frame fails if the handle is more than 1 mm or 1° off the main socket, or 3 mm or 2° off the other socket while it holds.
- Known: in a few keys of clips made for another weapon (axe battle cry, greatsword slide attack), a long haft passes close to the other forearm; batch 4 (draw, sheathe and clearance) covers it.

## Batch 3c — Frame shown on load, two-handed gada (2026-12-06)

Owner review of batch 3b: the grip works. Two follow-ups:
- **Frame shown on load:** picking a clip or changing the loadout on a paused clip showed a frame without its grip solve, for every solver (melee, bow, throw, clearance). Cause: the clip poses its first frame as it is created, and the held props were built just after; a loadout change rebuilt the props without posing the frame again. Fix: rebuilding the held props poses the shown frame again (guarded so a pose in progress is not repeated). Chromium: a clip whose frame on load differs in its hold from the same frame after a seek fails.
- **Gada:** a two-handed Indian gada is added next to the mace (kept): fluted brass head (22 cm, 8 ribs) with a band and crown finial, collar rings and flared neck, wooden shaft with a wrapped grip and a round knob, about 1.2 m overall. The grip sweep covers it on every pack clip (other fist within 0.5 mm when holding).

## Batch 4 — Draw and sheathe: holders on the body (2026-12-08)

Owner review (batch 1): drawing and sheathing clipped through the body and the weapon teleported between hand and body. PR #161 (batches 1–3c) was merged first; batch 4 is on its own branch.

Changes:
- **Swap markers and holders (catalog and bake):** the ten draw, sheathe, equip and disarm clips carry a `swap` marker where the hand is at the holder (measured from the retargeted hands: draw 1 and sheathe 1 end there, draw 2 and sheathe 2 start there; the axe equip and disarm clips swap mid-clip) and a holder bone (chest for the back, pelvis for the hip). The timeline marker reads "Hand ⇄ holder".
- **Holder from the clip** (`StudioMeleeHolder.ts`): at the swap the weapon's pose in the hand, in the holder bone's frame, is where it rests, so it never jumps. A one-time fit (per clip, weapon, hand and body shape; about 0.5–1 s) turns it about its grip and moves it up to 8 cm so it and its holder rest against the body without entering it: flat on the back (handle in the back's plane, blade or bit flat), or hanging from the belt (blade tip down and back).
- **Turn in the hand:** for 0.3 s on the hand side of the swap the weapon turns about the grip into (or out of) its holder pose; it reaches the holder pose exactly at the swap. The other hand does not grab during the turn, and the fingers follow the clip while it rests.
- **Holders:** a leather scabbard with a brass throat and chape for the sword and greatsword; a leather strap loop for the hafted weapons. Shown in draw and sheathe clips.
- **Checks:**
  - Vitest: every holder clip with every weapon at 60 Hz. The clip's own weapon rests within 6 mm of the skin (others within 2 cm); the turn adds at most 1.5 cm of depth beyond what the clip's hand motion already has (4 cm for other weapons); and no step exceeds the weapon's own motion by more than 8 cm per 1/60 s. Measured on the clip's own weapons: rest at most 3 mm inside.
  - Chromium: the holder fit fails above 1 cm; the main-socket check is skipped while the weapon rests or turns.
- Known:
  - In the axe over-shoulder clips the clip's hand moves the axe 2–3 cm into the upper back while placing it; that motion is not changed.
  - Other weapons in clips made for a different one (for example a gada in the sword belt draw) can sit oddly.
  - The scabbard shows only in draw and sheathe clips.

## Batch 4b — No clipping in draw and sheathe; melee shield as Sword and shield (2026-12-08)

Owner review of batch 4: the sword went through the hip in the sword and shield draw and sheathe, and the shield in Melee weapon + shield sat differently from Sword and shield. No clipping is acceptable.

Causes:
- The inside test only looked about 8–12 cm around each point: a blade point deep in the hip or buttock is farther than that from any skin and read as outside, so the holder fit and the tests both passed while the blade went through the hip.
- In the hand the weapon followed the clip exactly; the clips were made for other weapons, so ours passed into the body (for example 2–3 cm with the axe over the shoulder).
- The melee shield was fitted in whatever clip frame was showing, and the shield hand's wrist and fingers were not kept as Sword and shield keeps them.
- A preferred belt hang turned the rested sword up to 58° from where the hand leaves it, and that turn in the hand passed through the body.

Changes:
- **Inside test:** the nearest skin is searched outward until certain; far from any skin a point is inside when its cell is enclosed by the body's cross-section at that height (each horizontal layer flood filled from outside, arms left out so an arm against the torso doesn't close a pocket). Skinning for the test is done in one typed-array pass (exact to three's own, about 20x faster).
- **Margin:** the weapon and holder keep 5 mm off the skin in every fitted frame.
- **Holder fit:** scored at least every 0.08 s while the weapon rests, and on the empty holder across the rest of the clip; no belt-hang preference (it rests where the hand leaves it, turned and moved only as needed to clear and lie flat on the back).
- **Clearance in the hand:** a turn about the grip, keyed every 1/30 s from the swap outward (starting at the holder's turn so the weapon meets its holder pose exactly), easing back toward none where it stays clear; keys are added where the interpolated turn would enter the body, and fast changes are smoothed where the body allows. Fitted once per clip, weapon, hand and body shape (about 0.5–5 s the first time).
- **Shield:** the melee shield is fitted in the Sword and shield guard pose, and the shield hand's wrist, palm and fingers are kept as that pose holds them in every clip.
- **Checks:** every draw and sheathe clip with every weapon: the clip's own weapon at 60 Hz, others at 15 Hz. Each clip's own weapon and its holder never enter the body (under 1 mm on the skin) and never jump; other weapons are listed where they still do (hand axe in the sword belt draw 9 mm and sheathe 7 mm). Chromium images at five points of each clip, and Sword and shield next to the melee shield.


## Batch 4c — One weapon system; fist on the handle; shields and weapons off the body (2026-12-09)

Owner review of batch 4b:
1. The shield clipped through the forearm and thigh (Idle (alt), Melee weapon and shield: sword and heater shield).
2. In draw and sheathe the hand missed the handle (Greatsword · draw 1 at its end, 0.47 s).
3. Sword and shield (the "Weapon and grip" choice) and Melee weapon and shield with a sword and shield played the same clip differently, and Sword and shield still put the sword through the chest in its draw. Every version has to be checked, not one.

Causes:
- **(3)** The Studio had two systems for the same weapons. The C5 choices (One-handed sword, Two-handed greatsword, Sword and shield) kept the C5 path in clips: the sword fixed in the hand and the C5 clearance push, with no holders, hand-over or grip solver. Batches 2–4b only changed the melee loadout, and the checks only covered the loadout.
- **(1)** Idle (alt) is a base motion, not a full-body clip. There the melee shield arm followed the idle (hanging, so the shield went into the thigh), and the shield hand was not held in the guard angle the shield was fitted to, so the forearm went through the board. Inside the clearance test, the source rig's forearm helper bones (`C2_SKIN_PROXIMAL_FOREARM_*`) were not counted as forearm.
- **(2)** The holder fit turns and shifts the resting weapon (up to 8 cm) to clear the body, but the hand followed the clip and never reached the moved handle. In the hand, the holder shift and the clearance turn moved the weapon about the grip, off the fist. The Chromium grip check was skipped in exactly those frames.

Changes:
- **One system per kind of motion** (`StudioHeldResolution.ts`): what you pick is resolved for what plays. In full-body clips One-handed sword, Two-handed greatsword and Sword and shield become the melee loadout (sword, greatsword, sword with heater shield, or round shield for the round type). Outside full-body clips (poses and base motions with upper-body layers), a sword, greatsword or sword-and-shield loadout uses the C5 grip and guard. Staff, bow and throwing weapons stay C5; the axes, mace, war hammer and gada stay melee. Changing either control re-enters the shown clip at the same time.
- **Fist on the handle** (`StudioMeleePropPreview.follow`): the weapon goes where the clip's fist, the holder shift and the clearance turn put it, and a two-bone arm solve (elbow plane kept, pronation into the forearm) moves the main fist there. In draw and sheathe, the hand closes onto the resting handle over the 0.3 s before a take's swap (and lets go over 0.3 s after a put's), so at the swap the fist holds it. The weapon is never off the fist.
- **Shield off the body:**
  - Base motions and static poses: a melee shield arm takes the Sword and shield guard (whole arm), as Sword and shield does.
  - Full-body clips: the shield hand keeps the guard angle, and a turn of the shield arm at the shoulder is fitted across the clip (keys every 1/30 s, checked between keys, three times where the arm turns) so the board, rim and straps stay 1.5 cm off the body. The turn is applied to the shoulder after the pose and its correctives are set, so only the arm and the shield move. The shield arm itself is left out of the skin (it carries the shield), and stuck searches restart from more seeds.
- **Weapon off the body in every full-body clip** (draw and sheathe keep their holder track): a turn of the weapon wrist is fitted the same way, so the fist and weapon turn together and the arm stays as the clip moves it (at most 90°, 1.5 cm off the skin).
- **Clearance skin:** the forearm helper bones count as forearm, per-body vertex classes and morphed positions are cached, and skin weights are read straight from their arrays (about 40 % faster per frame).
- **No stall when choosing a clip:** the weapon and shield fits run as steps, about 8 ms per animation frame, while the clip plays; the turns apply once fitted (cached per clip, weapon, shield and body shape). Draw and sheathe holder fits stay as in batch 4b.
- **Metrics and Chromium:** the Studio metrics report the weapon and shield fits and what the choice resolved to. The main-fist check now runs in every frame the hand holds the weapon (the hand-over included), and a weapon or shield fit that leaves more than 1 mm inside the body fails. `fullBodyEquipment` takes a list, so one clip is shown once per weapon choice: Sword and shield next to Melee weapon + heater in the draws, sheathe and idle; Two-handed greatsword next to the melee greatsword in draw 1; One-handed sword next to the melee sword in a UAL attack; and Idle (alt) with Sword and shield, the melee sword and heater, and a hand axe and heater.

Checks (Vitest, `tests/studio-melee-held-4c.test.ts`, on the skinned body with the Studio's frame order):
- Resolution: each C5 melee choice becomes its loadout in full-body clips and comes back unchanged outside them; choices with no counterpart stay as they are.
- Draw and sheathe, each clip with its own weapon at 60 Hz and at the swap: the main fist is within 1 mm and 1° of the handle whenever it holds it, and the weapon stays out of the body. Greatsword · draw 1 at its end: the fist closes on the resting handle, and the weapon does not move at the swap.
- Shields: every sword and shield clip with a heater (sword right) and a round shield (sword left), played at 30 Hz: under 1 mm inside the body.
- Weapons: every clip of each pack with its own weapon (not the draws), at 30 Hz: under 2 mm inside, with the fist on the handle.

Wider sweep (local, same harness, every full-body clip the Studio plays: 249 clips, 234 outside draw and sheathe; played at 30 Hz, failing above 1 mm inside):

| Loadout | Clips | Still entering the body |
|---|---|---|
| Heater shield, sword right / left | 249 / 249 | none / none |
| Round shield, sword right | 249 | Greatsword · death 2 (one frame at 0.47 s, 32 mm, a sub-millisecond spike where the fall changes direction) |
| Round shield, sword left | 249 | UAL roll (44 mm at 0.03 s) |
| Sword, greatsword, hand axe (right hand) | 234 each | none |
| Battle axe (right hand) | 234 | Kevin idles 01→04 and 04 (arms folded: 19 and 45 mm) |
| Sword (left hand) | 234 | UAL roll |

Known:
- The exceptions above: the floor roll, a death fall, and a two-handed axe in the folded-arms idles (the off hand lets go when the wrist turns, and the main arm then holds the haft where the fit did not expect it).
- The fits apply a fraction of a second to a few seconds after a clip is first chosen (longer clips take longer); until then the clip plays without them.

## Gameplay Lab integration (C6.6 main goal)

Plan (owner, 2026-12-10: "start with 1"):
- **L1 — Skinned actors behind `?actors=skinned`.** The Studio's skinned character presents both combatants. Locomotion comes from the movement intent; combat motions come from source clips timed to the combat's ticks; the sword and bow ride the hands. The legacy proxy stays the authority-facing rig (root, hit volumes, projectile sockets, attachments) and keeps animating, only undrawn. The default Lab is unchanged until the owner accepts.
- **L2 — Motion quality.** Combat idles per weapon (sword ready, bow hold) over the locomotion legs, upper-body masking while moving, the approach blend, reaction choice by hit region, dodge direction, and per-role variety.
- **L3 — Weapons and attachments.** Live bowstring and arrow on the bow attack (Studio live bow), sword holder and draw on weapon swaps, embedded arrows and wounds attached to the skinned body, the rakshasa's own look (a body preset; C7 keeps nonhuman anatomy).
- **L4 — Proof and switch-over.** A check that combat state and replays are identical with and without skinned actors, desktop and touch Chromium passes, frame-time and memory measurements, then the default switched to skinned with `?actors=legacy` kept as a fallback.

### Batch L1 (2026-12-10)

- `actors/SkinnedWarrior.ts`: `createSkinnedWarrior(role)` implements the Lab actor contract. It wraps the proxy (`createAnimatedWarrior`): root, facing, sockets, hit volumes and attachments are the proxy's. The proxy's own surfaces get invisible material clones (raycasts and attached arrows unaffected). The Studio code (MakeHuman build, pose preview, locomotion library, props) is a lazy chunk loaded only with the flag. The proxy stays drawn if loading fails.
- `actors/SkinnedWarriorMotions.ts`: a source clip chain per motion and weapon, plus the time map. Strikes (or the bow release) land on the combat's impact ticks; the windup runs at the clip's own speed when there is time (the first frame is held, with the locomotion pose, while the attacker closes in) or is sped up when the impact comes sooner. Between strikes the clip is stretched; after the last strike it runs at its own speed and holds its end. Reactions play at their own speed.
  - Sword: melee → Sword and shield · slash 1; rapid → UAL sword regular C; heavy and feint → slash 3; overhead windup and delayed → attack 3; flurry → UAL sword combo (three strikes); riposte → regular C; parry → UAL sword block; dodge → UAL roll; hits → UAL chest, head and knockback hits and Sword and shield · impact 1; victory → power up.
  - Bow: attack → Kevin draw from the quiver, then Bow · release at the release cue.
- `main.ts`: `?actors=skinned` picks the actor; `play()` now passes the sequence length and impact ticks (the proxy ignores them); the canvas carries `data-lab-actors` review metrics in that mode.
- Checks: `tests/lab-skinned-warrior.test.ts` covers the clip table against the baked clips and markers, every motion having a clip, strikes landing on ticks, monotone time, reactions and chains, and the skinned actor giving the same root and sockets as the plain proxy. `e2e/lab-skinned-actors.spec.ts` (run by the targeted Chromium workflow) captures idle, a sword attack and the enemy turn.

Known in L1:
- Idle is the locomotion idle (no weapon-ready stance yet).
- The bow has no live string or arrow.
- Embedded arrows and wounds follow the hidden proxy's body.
- The rakshasa is the default human at the proxy's larger scale.

### Phase A — human size, random opponents, weapon families (2026-12-10)

Owner direction (2026-12-10): "in first phase we will do A. So add the animations, appropriate random characters, fix the issues. Then we will plan phase B." A: the new weapons are look only; each reuses the combat's existing sword or bow moves, and the combat rules are unchanged. Phase B (real weapons with their own moves) is planned next.

- **New Mixamo clips** (owner uploads): a dodge pack (the "Dodging", "Dodging Right" and "Dodging Back" FBX files zipped as `Dodge_Pack.zip`; hips measured: a duck low and away right, a torso sway right in place, a hop back of 2.3 m) and "Locomotion Pack" (idle, walk, run, strafes, turns, jump). Catalogued in `mixamo-packs-v1.json`, baked by the pack workflow (run 48409719245; the three existing packs rebaked byte-identical) into `mixamo-packs/dodge` and `mixamo-packs/locomotion`, and listed in the Studio (dodges under the Dodge chip, the locomotion pack on its own chip).
- **No scaling.** The body stays at its human size (the default MakeHuman body measures 1.88 m in the Lab's units, the athletic player 2.11 m; the proxies were 2.75 m and 3.3 m). The weapon, bow and shield fits run once on the fresh body, off the actor root, in its own frame, as the Studio fits them (on a moved and turned actor, or refitted after combat frames, they failed); a weapon swap shows the other fitted weapon.
  - **Colliders:** once the body is built, the combat hit volumes move onto its bones (`CombatHitVolumes.rebind`): head (skull from the head bone to the crown), neck, three torso spheres (chest, belly, pelvis; sized from shoulder width and weight), two per upper arm and forearm, two per thigh and shin, each sized from its segment. Region ids are the anatomical sides. Arrows aim at and embed in the visible body; projectiles leave its bow hand; effect points use 62 % of its height.
  - **Camera and layout:** the old composition at human scale. When the player's body is built, the fighters' starting places close in about their midpoint by the player's height over its proxy's (`CombatMovementController.rehome`; 9.6 m apart becomes about 6.1 m, still beyond the AI's 5 m ranged threshold and inside every engage range), and every camera offset scales the same way (`CombatCameraDirector.setFraming`; focus heights by each fighter's own height). The player keeps its screen share exactly and the opponent shows its true size beside it (the rakshasa proxy was 1.2× the player's). Over-the-shoulder framing as before.
  - **Melee stop point:** a human-sized attacker closes to where its body and weapon reach (0.38 × height + 0.85 × weapon length + a 0.15 m step), never beyond the combat reach. Presentation only: the combat measures reach as before.
- **Random adult opponents** (`actors/LabOpponents.ts`), a new one on every restart (`?opponent=<n>` fixes the first): build class (tank, balanced, nimble) with weight, muscle and height ranges (height capped below the slider's 2.4 m giants); age at or above 18 (the MakeHuman age slider's 0.344) up to about 64; sex, ancestry, proportions and skin tone random. Weapons by build, one or two: tank one heavy weapon (mace, gada, battle axe, greatsword, war hammer); balanced and nimble a melee weapon (greatsword, sword, sword or hand axe or mace with a round shield, hand axe), a bow, or both. The combat loadout lists only what the opponent carries, so a bow-only opponent never draws a blade and a melee-only one never switches to a bow.
- **The player:** athletic, balanced build (muscle 0.72, weight 0.46), longbow and sword.
- **Weapon families and move pools** (`SkinnedWarriorMotions`, from the audit): one-handed, shield, two-handed and bow pools for every motion. Each fighter draws its own subset of each pool (seeded) and never plays the same clip twice in a row. Combo clips carry one strike per swing (the audit's measured peaks). Two-handed weapons are held in both hands by the grip solver; the shield is fitted in the guard and rides the left fist.
- **States:** a weapon-ready idle when standing (sword and shield idles, axe idles, greatsword idles, bow idles), blended with the locomotion mixer by speed; finished clips return to the idle on their own. Dodges use the new clips (sway right, duck, hop back, or the roll) and the root moves the way the clip does (sideways, a short step, or 2.2 m back). Hits per region from each family's impact clips (heavy hits stagger rather than knock down, which would leave the fighter on the ground into its turn); a defeat (death clips) for the loser and a victory taunt for the winner. The player's blends are 0.08 s.

Checks: `tests/lab-skinned-warrior.test.ts` (clip table against the baked clips and markers, every family and motion, strikes on ticks for every pool clip, styles, no repeats, opponents adult, valid and suited to their build, the combat loadout, hit volume rebinding, camera shares); `e2e/lab-skinned-actors.spec.ts` (a gada tank: body height, volumes on the body, weapon idles, the attacker's closest approach; five more opponents idle and attacking).

Known in phase A:
- The new weapons use the existing sword and bow numbers and moves (phase B gives them their own).
- No clearance fit in the Lab: the batch 4c fits run in the Studio; mace, war hammer and gada still need that sweep.
- Hit reactions don't yet pick the side of the hit; the right sway is the only sideways dodge (no left mirror yet).
- The locomotion pack is in the Studio; the Lab's locomotion mixer still uses the existing library.

**Default switched (2026-12-10).** Owner report: the Lab still showed the placeholder bodies (the Studio's "Return to game" link opens `/` without the flag). The skinned characters are now the Lab's default; `?actors=proxy` keeps the placeholders (the combat rules e2e specs pin it). While the characters load, a status line says so; if a body can't be built, the line says why and the placeholder fights on (never silently).

**Battle opens on ready characters (2026-12-10).** Owner: "It is taking time for initial generation and loads the old dummy character first. Show the battle screen only after we have the actual characters ready." The loading screen ("Summoning the fighters") now stays up until both bodies are built and their clips loaded (`SkinnedWarrior.presentReady`); the intro then opens the first turn. A restart covers the arena the same way while the new opponent's body is built ("A new opponent approaches"), and the first turn names the opponent. If a body fails to build, or nothing is ready after 90 s, the fight opens with the placeholder body and the status line says why. The runtime guard gives the intro 120 s (it stopped the loop at its usual 6 s while the bodies built).

**Arrows and effects at human size; placeholder bow string (2026-12-10).** Owner (preview screenshot): "I can see white thread like line in screen. Arrow is still the old scale and is very large. Even hit marker and damage mark."
- The thread was the placeholder bow's string: a line, which the placeholder hiding (meshes only) missed. Lines and points are hidden too; the review metrics count placeholder surfaces still drawn (`proxyDrawn`, 0 in the e2e).
- Arrows in flight and lodged are sized to the archer (`arrowVisualScale`: 0.42 × height, slimmer than the stylized proxy arrow; about 0.89 m for the 2.11 m player instead of 1.25 m), with the tip kept on the trajectory and the wound depth scaled. Impact and clash rings, sparks and their spread, wound marks and damage numbers scale by the player's height over the proxy's (`setScale` on CombatEffects, ProjectileClashEffects, CombatFeedback, SurfaceMarks). The default proxy Lab is unchanged (scale 1).

**Bow, idles and mark size (2026-12-10).** Owner: the hit marker and damage marks were still too large; idles should follow practice (a base idle with rarer idles that break the repetition); the bow had no proper draw or release and was misaligned ("I want answer from you").

What was wrong with the bow: the clips were the Studio's own (Bow · arrow from quiver, Bow · release), but the Lab played them on the body only. The bow was welded to the hand in its static fit with the string braced, none of the Studio's bow layer ran: no quiver or arrow taken from it, no string pulled by the draw hand, no nocked arrow, no bow placed by the release clip's own bow-prop track, and the release clip wasn't pose-matched to the end of the draw, so it jumped. The shot was also squeezed: the 1.07 s draw had to fit the combat's 715 ms release cue.

Fixed:
- `actors/LabBow.ts` runs the Studio's bow presentation (the StudioViewport fullBodyBow / quiverDraw / kevinBow logic with `StudioLiveBow` and `StudioArcheryGear`): quiver on the back; the arrow taken at the grab and carried in the draw fingers, turning onto the arrow line before the nock; from the nock the string on the fingers to full draw; in the release, the bow on the clip's prop track (eased from the full draw), the string braced and the arrow gone at the release marker; every other clip carries the bow fitted to the hand and kept off the body.
- The release clip is pose-matched to the end of the draw, as in the Studio (`matchClipStart`).
- The archer draws while the player aims (Precision Arrow selected): arrow from the quiver, nock, full draw held; firing releases on the cue (`labBowWarp`: from wherever the draw has reached, at the clip's own speed with a hold, or faster when there isn't time).
- Idles: one quiet base loop per weapon family (the measured quietest with a clean seam: axe idle, sword and shield idle 4, greatsword idle 1, bow ready 2) and idle breaks (look around, shifts, grip adjustments: the family's larger idles), the first after 4–9 s of standing, then every 6–14 s, never the same twice running, blended in over 0.4 s and out over 0.5 s, cancelled by any step, aim or combat motion.
- Hit marker (the aim reticle and label), the damage banner, damage numbers, impact and clash rings, sparks and wound marks scale by the smaller of the two fighters' height ratios over their proxies (about 0.57–0.64), from `--lab-mark-scale`. Arrows stay sized to the archer.

## Combat feel rework (R0–R4), before Phase B (2026-12-10)

Owner direction: turn-based combat inspired by Expedition 33, slightly skewed to real time, respecting skill and tactics; attacks feel misaligned and unresponsive; feet slide when running and moving back; dodge and parry don't feel responsive and their effect is barely visible; combatants should strafe and circle while a decision is made; spacing by loadouts (melee vs melee close, melee vs ranged a slight distance, ranged vs ranged far); a melee attacker closes by walking, running or jumping; an archer keeps its distance (a quick dodge or escape sideways or back, by the arena) before shooting or switching. "Let's do R0-R4 first, hopefully ai adjusts to this."

Defaults taken while the owner's two questions are open: distance shapes movement and the AI's choices in R0–R4 but not damage or hit rules (rules change with Phase B balancing); the player's fighter moves on its own during decisions (as in Expedition 33).

### R0 — measurements

`actors/LabFeelProbe.ts`, reported in the Lab metrics (`feel`) and the Chromium evidence (`lab-feel--metrics.json`):
- **Foot slide:** per actor and state (idle, locomotion, aim, each combat motion): planted seconds, slide metres, mean and 95th percentile planted-foot speed, share of planted time above 0.15 m/s. A foot is planted within 3.5 cm of its lowest height in the last 1.2 s and moving under 0.12 m/s vertically.
- **Defence response:** from the key press to the defence motion, its first frame, the body visibly evading (pelvis 15 cm away), and the result shown; each against the strike's impact time.
- **Contact:** at every melee impact, the gap from the attacker's weapon (its long axis) to the defender's nearest hit volume.
- **Fixed-step clock** (`core/LabClock.ts`, `?lab-step=<fps>`): every rendered frame advances the game by exactly 1/fps s, so the software-rendered test machine (about 20 fps) measures what a fast one would. All Lab game time reads go through `labNow()`. The R0 baseline test runs at 60 steps per second.

### R1 — locomotion matched to the ground

Measured causes of the foot slide: the locomotion clips are in place and their cycles ran at their own rate whatever the body's speed; the gait was picked from a speed normalised to 5 m/s (so 5 m/s showed the sprint, authored at about 8 m/s); approaches started at 3× their average speed (the old dash curve) and retreats peaked at 1.5×; backward travel was capped at a jog while the body moved faster; and the Lab passed strafes mirrored (the body's right is -X; the movement intent's positive lateral is +X).

- **Authored ground speeds** (`LabGait.ts`): measured from the planted feet of each clip on the default body (hip 0.977 m): walk 2.27 m/s, backward walk 1.78, jog 4.6, sprint 7.5; scaled by each body's hip height. `tests/lab-gait.test.ts` measures them again from the clips.
- **Gait and cycle rate from the root's real ground velocity** (smoothed over 80 ms): below a walk the walk slows to 45 % then fades to idle; between authored speeds the gaits blend and the cycle rate is the speed over the blend's authored speed (60–160 %); backward travel tops out at the jog, played faster. `CanonicalLocomotionMixer.setPlaybackRate` (new, default 1: the Studio is unchanged).
- **Travel with physical acceleration** (`travel`, a trapezoid velocity profile: 25 % speeding up, 25 % slowing down, peak 1.33× the average) for the skinned Lab's approaches and retreats.
- **Foot lock** (`LabFootLock.ts`): while the locomotion carries the body, a foot that comes down is anchored and a two-bone leg solve holds it until the clip lifts it (or it would stretch over 14 cm), eased in and out over 80 ms.
- `?lab-legacy-motion` keeps the pre-R1 motion so one review run measures before and after (the R0 test runs both).

### R2 — spacing and the dance between actions

`movement/CombatSpacing.ts`, skinned Lab only:
- **Range bands** by what both hold: two melee fighters 2.2–3.4 m (ideal 2.7, just outside a step-in strike); melee against a bow 5.5–8.5 m (7); two archers 11–15 m (13). The AI reads the distance, so it chooses melee when close and the bow when far, with no rule change.
- **Circling between actions** (the player's decision and the opponent's pause): both move about their midpoint at a slow walk (0.85 m/s), switching direction or standing every 2.5–5.5 s (standing half the time: they circle sometimes and mostly hold their guard; idle breaks count standing time only), closing or opening toward the band at up to 1.4 m/s, drifting back to the centre when either nears the arena's edge (9.5 m). They keep facing each other; circling slows to 30 % while the player aims. The locomotion (R1) shows the strafes and backpedals at the travel's speed.
- **Escapes:** an archer about to shoot, or switching to the bow, while a melee fighter is inside 4 m first makes room: a back hop (2.6 m), or a sidestep toward the centre when the edge is behind it, then acts (the player's shot is aimed after the escape; the opponent's intent reads "Making room").
- **Camera:** every shot's offsets turn with the hero-to-enemy line, so the camera stays behind the player looking at the opponent as they circle.

### R3 — the strike lands where the clip strikes (root motion with a warp target)

Measured cause: the melee clips carry their own travel in their reference hip path (a step of 0.3–0.5 m in most swings; 0.9–1.8 m lunges in the sword and shield attacks; 2.3 m in the greatsword's jump attack and high spin), and the Lab dropped it: the actor slid in by a timed lerp that could still be running while the swing played, and the swing then stepped in place. Their vertical path (a jump's rise, a crouch, a fall) was dropped too.

- **Root motion** (`actors/LabRootMotion.ts`): an attack clip's forward travel now moves the actor, scaled so its first strike lands at the contact distance ("motion warping"). Its hip rise, fall and sway move the drawn body, as in the Studio (`studioTrajectoryOffset`), eased over 60 ms.
- **Closing split** (`planStrikeWarp`): the run covers what the clip's lunge can't and finishes as the swing starts. When already close the lunge shrinks (to nothing inside reach). When the run alone would need more than 7 m/s, the lunge stretches (at most 1.5×). A follow-through may carry the attacker 0.3 m past contact distance, never through the target.
- **Closing by the attack:** a gap over 1.5 m longer than the fighter's own swing picks a longer lunge or leap from its weapon's pool (the greatsword's jump attack or spin, the sword's stepping lunge), so a melee fighter runs and then leaps or lunges in, as the distance asks.
- **Timing stays the combat's:** the domain's impact ticks and reaction windows are unchanged; the clip is still timed onto them (labWarp). An attack's tell is the same every time, which is what makes a reaction a skill.
- The Lab metrics report each close (`feel.strike`: gap, run, lunge, warp factor) and the travel each motion committed (`presentation.rootMotion`). `tests/lab-root-motion.test.ts` checks the split and measures every melee clip's travel from the files.

### R4 — defence feel

Measured causes: a defence started on the press was restarted from its first frame when the strike resolved (a visible hitch at the moment that matters); the dodge and parry clips open with a still wind-in of 0.1–0.2 s; a successful dodge had no feedback at all; and pressing early cost nothing, so mashing found the window. (The R0 "result before the strike" reading was a measurement error: the result time was taken at the press, not when the result showed; fixed.)

- **One defence motion per press:** the outcome no longer restarts it (player and opponent).
- **Defences start at their motion** (`LAB_DEFENCE_STARTS`): one frame before the hips or a joint start moving (measured from the files and checked by the tests).
- **Weight on success:** a perfect dodge stops time 80 ms with a light camera punch and a whoosh; a good one 40 ms. A perfect parry stops 110 ms with a stronger punch (on top of the existing guard clash, spark and the counter opening).
- **Whiffs commit:** a press before the window (outside the 110 ms input buffer) plays the defence (a raised guard, a short duck), says "Too early", and locks defences out for 320 ms (parry) or 450 ms (dodge). The strike still lands on its own time.
- **Windows not changed:** the domain's windows (melee parry: accepted 130 ms early to 70 ms late, good ±70, perfect ±35; melee dodge 280 early to 120 late, perfect ±65) are left as authored. With consistent tells, whiff recovery and feedback in place, their size should be tuned from play, not guessed; the domain already takes a window scale (difficulty, accessibility) for that.
- The Lab metrics publish the hero's live reaction window (`reaction`); the R0 review now dodges once, just before the strike, instead of mashing.

### R3.1 — from the first R3/R4 measurements

The Chromium review of R3/R4 (fixed step, legacy against current motion) showed: the opponent's run slides far less (95th-percentile planted-foot speed 8.1 → 0.8 m/s), its strikes slide less (windup 12.9 → 2.5 m/s), the combat line turns while circling and settles at 7 m, and the defence result now shows at the strike (+14 ms). It also showed four problems, fixed here:
- **A rapid strike from range skated** (hero rapid slash at 11 m/s): it has 0.7 s to its strike, and from 7 m no run fits. A melee attack from farther than its windup can close (a half-metre lunge plus a jog until the swing) now starts with a **closing run** (5 m/s average, peak a third faster); the attack, its tells and its windows begin on arrival, the same at any distance (as in Expedition 33). The intent reads "Closing in".
- **Dodges skated:** the side dodges are in-place sways and rolls, but the root was carried 2 m. A dodge clip with its own travel (the back hop, 2.3 m; the duck back, 0.5 m) now moves the body by it; an in-place one gets a 0.7 m step the gait shows.
- **A side escape** (the arena's edge behind the archer) is a quick strafe the gait shows, not a dodge clip carried sideways.
- **Aiming while circling slid the feet** (the draw is a standing clip): the archer holds its ground while drawing, and the opponent alone circles it and keeps the band.

### Bosses are rare (owner direction, 2026-12-10)

"Not all opponents need to have phases and be a boss. Boss encounters should be rare, difficulty and stats should be high. A boss can be from nimble to a tanky huge build."
- About 12 % of opponents are bosses (`LAB_BOSS_CHANCE`, drawn from its own random stream, so a regular opponent's body is unchanged seed for seed). `?boss=1` makes every opponent a boss, `?boss=0` none (the reviews use regulars).
- **A boss** keeps the three-phase fight (Sentinel, Veil of Deceit, Unbound Fury, with its transitions and stronger AI per phase) and has 170 HP, 7 Energy and a helmet. Its body is any build, taller and more muscled than its build's regulars: a nimble boss is lean and quick, a tank boss a giant (about 2.2 m).
- **A regular opponent** never transforms: it fights with the first stage's moves throughout, has 60 (nimble), 70 (balanced) or 80 (tank) HP and 5 Energy, and only tanks wear the helmet. The phase banner is hidden.
- Not changed yet: move damage is the same for bosses and regulars (a per-fighter damage scale is a Phase B rule change).

## Loading (owner report, 2026-12-10: over a minute, sometimes a placeholder)

Causes found:
- **Body data:** every Lab body waited for the whole 846-target MakeHuman atlas: 36.6 MB of gzip that becomes 158 MB of JSON to parse, although one body uses about 84 targets (one opponent: 84; the player: 15).
- **Animations:** each fighter fetched every clip its weapon's pool has (8–12 MB of JSON; R3 had widened this to whole pools), and the fight opened only when all had arrived.
- **No retry:** one failed clip download left the fighter "not ready" for good, so the fight opened only at the 90 s timeout.
- **A wrong status line:** "Character model still loading (placeholder shown)" showed while the real bodies were on screen and only animations were still arriving.

Changes:
- **Per-target body files** (`scripts/fetch-makehuman-body.mjs`): the same pinned rows, one gzip file per target, generated in the build from the verified chunks (not committed). The format is lossless: every displacement has at most three decimals (the build fails otherwise), stored as int16 thousandths, with vertex ids as uint16 steps; each file's SHA-256 is pinned in its index. `loadBodyTargets` fetches only a recipe's targets (bounded concurrency, retried, cached for the page) and checks every file. `buildStudioHuman(…, {bodyTargets:"per-target"})` uses it for the Lab; the Studio's sliders keep the full atlas.
  - Measured on a desktop, before → after: 36.6 MB → 4.6 MB to download for the first body, and 1,170 ms → 71 ms to unpack. A second body downloads only the targets it doesn't share. `tests/lab-body-targets.test.ts` checks that the files decode to exactly the atlas rows and that a body built from them is identical, vertex for vertex.
- **Animations:** the fight waits only for the clips this fighter's own moves use; the rest of its pool (longer lunges, idle breaks) follows in the background. Failed downloads are retried twice and then forgotten so a later request tries again; a required clip that still fails is reported as a fault (the fight opens) instead of a silent 90 s wait.
- **The status line** says what is on screen: the placeholder only while a body isn't built, "Loading character animations…" otherwise.
- **Measurements:** the Lab reports each fighter's load stages (`load`: code, source, body-atlas, body-morph, body, clips, ms) and how long the battle took to open (`openedAfterMs`). The Chromium review records the bytes downloaded and fails if the atlas chunks are fetched.

## Action states and hit recovery (owner report: a hit fighter attacked at once)

`actors/LabActionStates.ts` is each fighter's action state machine (idle, attack, defence, hit, defeat); every motion request goes through it.
- **A hit staggers.** Recovery is 520 ms for a light hit and 900 ms for a heavy one. The combat does not let a staggered fighter act (`recovering`): the opponent's next decision, a boss transition, a scheduled escape or closing run, and the player's controls all wait it out, so the reaction plays instead of being cut by the next attack.
- **Combat-timed motions** (attacks, defences) are never delayed by the presenter: their strike must stay on the combat's own clock. The combat itself doesn't start them during a stagger. Only the return to idle waits for a hit's recovery point.
- **Layering:** a light hit while the fighter is stepping (circling) is a flinch on the upper body only (`canonicalBodyMask(…, "upper-body")`, 300 ms stagger); the legs keep stepping. Standing, it is a full hit reaction.
- **Defeat** is final until the next encounter resets the machine.
- `tests/lab-action-states.test.ts` covers the rules; the Lab's metrics show each fighter's state and whether it is recovering.

## Grounding and walking (owner report: floating, friction, sliding, jitter)

Causes found:
- **Floating:** the idles and locomotion turn the joints only; nothing lowered the hips. The axe and sword-and-shield guards bend the knees about 15 cm (their clips' own hip path says so: -0.15 m) and the greatsword's 5 cm, so the feet hung that far above the floor.
- **Walking:**
  - One forward walk, jog and sprint set was turned to fake strafes and backpedals.
  - Circling (0.85 m/s) played the 2.3 m/s walk at 45% while fading toward the idle: a shuffle.
  - The foot lock then pinned that, re-anchoring when a foot strayed 14 cm (pops).
  - Circling reversed instantly.

Changes:
- **Grounding** (`actors/LabGrounding.ts`): the standard pelvis offset. After the pose, the lower sole is set on the floor (down when floating, up when sinking, eased over 60 ms, clamped). Clips with their own hip path (jumps, rolls, falls) keep it. The Lab reports the offset and the gap it closed.
- **Directional locomotion** (`actors/LabLocomotion.ts`, `LAB_LOCOMOTION`): each weapon pack's own combat locomotion, the guarded walks forward, back, left and right (about 1–1.5 m/s), with runs and strafe runs where the pack has them. The bow uses the generic pack.
  - The two clips either side of the travel direction blend by angle, walk to run by speed.
  - The playback rate makes the blend's authored ground speed (measured from each clip's own root path, scaled to the body) equal the real speed, within 0.35–1.45×.
  - All clips share one phase, aligned on each clip's left-foot contact (measured by posing this body).
  - Faster than a pack's runs can show (a closing sprint), the general sprint takes over.
  - `tests/lab-locomotion.test.ts` checks each clip travels the way it is filed, the speed match, the direction blend and the phase sync.
- **Circling eases** (2.6 m/s²: about 0.65 s to reverse; slow phases are where feet slide) instead of flipping direction instantly.

## Dodges that clear, strike tells, and pressing after a melee strike (owner report)

Causes found:
- **Dodge:** whether a dodge works is decided by timing alone. Its 0.7 m step (or the clip's slow 2.3 m hop) didn't take the body out of the blade's path before the strike landed, so the blade still crossed the body.
- **Hit sparks after a dodge:** combinations strike two or three times, each strike needs its own defence, and only the on-screen bar marked each one.
- **The walk back:** after any melee strike the attacker walked back to its starting place (the old "return to the line" of turn-based combat).

Changes:
- **A reaction dodge clears the swing:** a 1.2 m burst back and to the side in 0.32 s, fast at the start (a dash), whatever the clip's own travel (the clip plays in place). The swing, warped to where the defender stood when it began, cuts empty air. Escapes keep the clip's own back hop.
- **Each strike has a tell in the world:** a glint on the opponent's weapon (and a sound) as each strike's reaction window opens, the second and third strikes of a combination included.
- **Melee presses, archers keep distance:** after its strike a melee attacker stays in (no walk back). Between actions a melee fighter only ever closes a gap and an archer only ever opens one (`CombatSpacing.step(…, classes)`); the archer still escapes before acting when caught inside 4 m.

## Body variety (owner report: same proportions, colour changes only)

Cause: four sliders in narrow ranges (measured heights 1.71–2.16 m, nobody short), no shape controls, no face variation.

Change: eleven builds, each with its own ranges on the full sliders and the MakeHuman shape controls that make it read (`LAB_ARCHETYPES`).
- **Tank:** sumo (belly, double chin, thick waist), strongman (V torso, thick arms and neck), heavyset (belly).
- **Balanced:** athletic, muscular (V torso, chest, shoulders), dad bod (soft belly), tall, short.
- **Nimble:** lean, wiry and short, lanky.

Every opponent also gets its own face and skull shape, from the Studio's head morphology: skull width and height, forehead, brow, cheeks, jaw, chin, depth, eye spacing.

A boss is its build, taller and more muscled. The build class (and so the weapons) keeps its seed; the archetype and the face come from their own random stream. The camera was checked: it frames from the player and only aims at the opponent's chest, so a big opponent shows big.

## Combat phases: from robotic to cinematic (plan and status)

The owner's plan ("Trilok combat: from robotic to cinematic") set eight phases; sub-phases were split while building. Recorded here so the plan lives with the code.

| Phase | Covers | Status |
|---|---|---|
| 1. Animation layering | One layered pose pipeline: legs, upper body, additive reactions, lean and look-at; no returns to idle | Built. Pose pops per exchange 6.33 → 0.05 (hero), 11.36 → 0.02 (opponent). Open: the opponent's idle foot slide rose from 1.8% to about 6%. |
| 2. Responsive defence | Dodge and parry move on the input frame; a brace pose; dodges away from the threat | Built |
| 3. Intents and contextual resolution (3a, 3b) | 3a: hits decided by geometry, bounded tracking, a reason for every miss. 3b: intents as data, the attack clip fitted to the live situation | Built |
| 4. Continuous duel | Decision windows, autonomous footwork, stalking, run-ups, attacks started on the move | Built |
| 5. Perception and fair anticipation (5a–5c) | The opponent decides from what it can see; feints, counter windows, replay from log and seed | Built |
| 6. Impact and reactions (6a, 6b) | 6a: reactions by the blow's direction. 6b: hit flash, camera punch, slow motion, openings, quick draw, AI utility scoring; then fighter nature, reflex, nerve, AI release timing, pursuit | **Signed off (14 Dec 2026)** at f19d591 |
| 6c. Effort and commitment | B: stamina (built, being measured). The committed charge: a melee fighter decides once and runs into its strike (no run, stop, run); caution by nature while a bow is drawn and aimed at it, closing while the archer nocks and draws; no hard stops. C: secondary effects of moves as data (stagger, slow, off balance) with the openings. Close-out: roll trimmed to its travel, jump dodges, low stance, aim hold | **Built (15 Dec 2026)**, awaiting the owner's battle test |
| 6d. The physical body (stages 1–4) | 1: mass, momentum, acceleration, braking and turning from the build and stamina; moves as goals within them; dodges and reactions carried on their clips' own feet. 2: blows as impulses against balance (planted, stepping, down); the attacker's recoil in the torso; follow-up windups no longer squeezed; the archer's aim solve. 3: transitions (leg settle, the opponent's idle foot slide, longbow aim-walk and recoil). 4: death: the grip opens, the weapon falls as a physics prop, the death clip plays out, then a ragdoll settles its last pose | **Stages 1 and 2 built (15 Dec 2026); 3 and 4 built (17 Dec 2026)**, awaiting the owner's battle test |
| 7. Blocking and parry for every prop | Passive and active block for shields and weapons, arrows stuck in shields, shield durability and breaking, sword deflection of arrows, parries by real weapon-to-weapon contact. 7a: block and guard along the parry's timing, shield guard, Energy from a perfect parry. 7b: parries by blade contact and force. 7c: shield damage | 7a and 7b built for the existing weapons; new Indian families wait for models and clips; 7c built 25 Dec 2026 (last section) (see "Phase 7b: production-grade weapon contact" and its re-plan "7b re-plan after the design audit") |
| 8. Lodged arrows and flesh wounds | Shafts lodged and moving with the bone, wrapped decals, deep cuts painted into the skin; then the wounds' effects on existing traits (head: precision and composure; legs: mobility; arms: power), shown on the body (a limp, a held arm). Dismemberment later (roadmap C8) | Built (25 Dec 2026; last section), awaiting the owner's battle test |

Order: 6c, then 6d (owner, 15 Dec: the physics before 7b and 7c), then 7, then 8. D (body-part durability) is not a separate rules phase: its effects arrive with the visible wounds in Phase 8, so no injury is a hidden meter.

Also open (6d, 17 Dec):
- (Fixed 17 Dec: the roll turns at least across its threat, see "Roll shot, seed 13".) Not yet checked: the risen counter shot after a roll.
- The CI idle-break check now takes either fighter's first break: the stalking swordsman stands only between advances (owner, 17 Dec: stalking and keeping distance is intended), and its first break came at 70 s in one local run and not within 240 s in another, on 803eb15 as on 909e2cc.
- The slide probe reports 100% even for perfect playback of moving feet (`idealClipSlide` 1.0 for every locomotion clip), so moving-foot slide is not measured; the idle numbers are valid.
- The quiver strap stands slightly off the chest in some lying poses; it follows the chest bone, not the skin.

Also open: #26 (low trailing-sword ready stance), the arrow volley decisions, showing the opponent's nature on screen (battle-first UI: in the long run the body carries state, not bars; stamina's bar is temporary), and shields and detailed dodge and parry (Phase 7).

### 6c B: stamina

A reserve for the whole fight, apart from Energy (@trilok/combat-ai `stamina.ts`, `apps/web/src/combat/FighterStamina.ts`).
- **Reserve:** 40–100 points by a new endurance trait (by tier: novice .45, capable .6, elite .75; sampled per fighter), nudged by build (tank +.05, nimble −.05) and training (melee +.12, both 0, bow only −.12). The hero: `?endurance=0..1`.
- **Spent by:** ground covered faster than a walk (1.8 a metre; footwork and circling at a walk are free), dodges (5 a metre), each melee blow by its intent (heavy strike 7; slash, thrust, kick 2; feint 1), a drawn bow held (4 a second). One drain seam: the movement controller reports ground covered (`onTravel`).
- **Recovers** standing still, 0.8–2.4 a second by endurance, 1.5 s after the last exertion.
- **Tired** below half, fully at empty: speed (runs, escapes, the step after a dodge) to ×0.7, dodge distance to ×0.6, recovery (defence lockouts, off balance) to ×1.6. It never stops an action.
- **Shown by the body:** breathing stays laboured and the chest stoops (`ProceduralPose` fatigue). A thin bar under each health bar is temporary.

Measured (14 Dec): a duel driver at the fixed step that times every release perfectly and strikes in every opening; "open" never defends, "defend" dodges each blow. Seeds: bow hero vs melee 9, 13, 699462696; sword hero vs AI archer 11, 22, 18, 38. Before is f19d591.
- v1 (reserve 60–140; heavy swings by energy cost ≥ 4): almost no one tired (1 of 20 fighter-fights), and no swing ever counted as heavy (the overhead costs 1 energy).
- v2 (reserve 40–100): the blade side ran itself to 0% (chasing cost 42–86 points).
- v3 (as above):

| | Open driver | Defend driver |
|---|---|---|
| Bow hero vs melee | won 3/3 → 3/3 | 3/3 → 3/3 (hp 75/48/84 → 78/70/76) |
| Sword hero vs AI archer | won 3/4 → 1/4 | 3/4 → 2/4 |

Lowest stamina, defend driver: long fights (37–74 s) took one or both sides to 9–47%; short fights (18–43 s) left both above 68%. The sword hero's losses (the archer at 2–9 hp) come from chasing: it tires to 25–36% while the archer it chases stays at 37–89%, and its catches fall (13 → 9, open driver). Chasing an archer that keeps away is honest work, but it is also the run, stop, run pursuit the owner rejected; the committed charge (6c) replaces it, and stamina is re-measured then rather than tuned around the old chase. Run-to-run noise without any change is up to ±60 hp on one seed.

### 6c plan: what comes next (agreed with the owner, 14 Dec)

The game is turn-based inside, but it must never feel turn-based: no abrupt start and stop.

1. **The committed charge** (replaces run, stop, run). The owner's log: the melee fighter ran in, stopped 2.45 m short (the edge of its reach) and rolled again whether to take the opening (declined at 11.7 s and 42.3 s), while the archer's turn lasted 17 s.
   - The charge is decided once, from the fighter's nature and what it reads, and carries its intent: committed, it runs into its own strike range and swings in one motion. No second roll for an opening it created; the roll stays for openings it did not create.
   - It reads the bow (BowReadiness, the same rules for both fighters). Drawn and aimed at it: cautious by nature, an advance slowed and angled off the arrow's line (never a hard stop), unless reckless. Empty, nocking or drawing: the window to close or attack.
   - Physics stays honest: a 0.9 s nock and draw beats a charge from the 7 m band (about 1.2 s of running plus its reaction), so it judges whether it can arrive in time, misjudging by its insight, and a cautious one can lose that race.
   - It may act during the archer's turn when the archer is idle or reloading, never while its bow is drawn and aimed.
2. **The archer's ways out are earned, not free.** Today "makes room to shoot" at the start of its turn always succeeds and undoes the blade's gains. A backpedal (about 3 m/s) cannot outrun a run (4–5 m/s): stepping back invites the pursuit (stamina decides a long footrace); real space comes from a dodge or roll that beats a blow (the gap opens in the attacker's recovery) or a counter (quick draw, kick).
3. **C: secondary effects of moves, as data:** stagger, slow, off balance, combined with the openings, so one close-range mistake by an archer is very costly.
4. **Measure 6c:** both directions and both drivers (open, defend), wins, hp, catches, charges committed and declined, lowest stamina; re-measure stamina with the charge before any further stamina tuning. Then the preview and the owner's sign-off.

After 6c: Phase 7 (a shield advances confidently but slower and takes arrows; blocks and parries for every prop), then Phase 8.

### 6c: the roll rises into the draw (owner, 15 Dec)

The owner asked whether an archer must stand up after its escape roll before it can shoot. It had to: the draw only played on an idle body, so the roll ended, the archer stood, then nocked and drew.

Now, when the roll defers an opening (`ESCAPE_ROLL.riseIntoDraw`), the archer readies its bow at the moment it is back on its feet. That moment is `LAB_ESCAPE_ROLL_RISE_SECONDS`, measured from the source hips: longbow-dive-forward is lowest at 0.90 s, back on its feet (0.50 m low) at 1.233 s, and standing by 1.53 s. At rate 1.3 that is 306 ms before the roll ends. The draw comes in on the upper body over those last frames, full by the roll's end, and the bow follows it. The shot that takes the opening then picks up the draw where it is.

Three local defend-mode duels (seeds 3 and 8, plus a seed-3 screenshot run) each had a rolled opening taken the same way:
- The bow was readied 306 ms before the roll ended.
- The shot started "bow drawing (drawn in 583 ms)", not 900, so it released at about +405 ms.
- The frames go crouch, rise turning into the draw, quiver, nock, release, with no stand-still between.

The same rule applies to both fighters.

**The enemy archer's roll (owner, 15 Dec).** In a duel against an elite archer (seed 11, `?skill=elite`, sword hero), the enemy rolled and rose into its draw, but never took the opening. The enemy rolls during the hero's turn, and the hero still had actions: its next attack started during the roll, before the opening opened, so the archer had to dodge again. The hero's roll already held the opponent's turn hand-off for its opening; now any phase ending while a rolled opening is pending is held (`turnHeld`, `nextTurnUnlessRolled`), the hero's own attack phase included.

The enemy also takes its own rolled opening as it opens, planned as it rises, like the hero's tap kept while rising, instead of after a perception delay.

Same duel after the change: all three rolls went "attack held", bow readied on rising, "takes the opening (dodge) 11 ms in", and the shot started "bow drawing (drawn in 583 ms)". The turn returned to the hero after each counter. No errors.

### 6c: the rest of the plan, built together (owner, 15 Dec)

The owner asked for the rest of 6c in one batch, with local duels and a single CI run at the end.

**Evasion chosen against the swing's path** (`apps/web/src/actors/Evasion.ts`). When a fighter dodges a blade, it no longer picks its way from the line's kind alone (sweep: back; overhead or thrust: back and off the line).
- **The swing:** the attacker's blade (or kicking foot) is posed on its own body through the coming strike's contact window, ±0.12 s around it. The lunge it still has to travel is added (`strikeAhead`).
- **Each way out:** the defender's own hit volumes are posed through its authored dodge clip, as the body shows it, with the trajectory's drop and sway (`evasionBody`). The ground that way covers is added: hop back 1.3 m, sidestep 1.1 m, duck 0.25 m, all at the evade profile and shortened when tired.
- **The choice:** every way that clears the blade by 6 cm ranks equal; then ground gained from the attacker, then stamina, then room. It is decided once, at the press.
- **The read:** the blade is read imperfectly, by insight. A reader with none misjudges its height by up to 0.3 m, its side by up to 0.25 m and its timing by up to 90 ms (`EVASION_CONFIG.read`), drawn once per blow.
- **What it cannot do:** there is no jump clip, so a jump is never offered (the log says "no clip for jump"). Grazed dodges and arrows keep their old ways.

Geometry still has the final say: the blade's real sweep against the real body decides contact, so a misread or a way that does not clear is paid for.

**The whole move is bounded.** The dodge and the roll together cover at most 3.25 m (`ESCAPE_ROLL.totalMeters`); after a 1.3 m hop the roll covers 1.95 m. Measured in duels: hop 300 ms plus roll 1256 ms, so 1.56 s in all. That is over the 1.1–1.3 s planned: playing the dive faster than ×1.3 would only make it skate more. The dive clip covers 3.6 m, so a 1.95 m roll shows its body moving at 54% of the clip's own travel.

**The kneel exit** (`ESCAPE_ROLL.exit: "kneel"`, `KNEEL_EXIT`). An archer whose opening waits for it comes out of the roll low and shoots from there.
- **The legs and hips** are held at the roll's rise frame (`LAB_ESCAPE_ROLL_RISE_SECONDS`, hips 0.50 m low on the source). The upper body plays the draw and the shot over them.
- **It rises** through the rest of the roll clip, 0.2 s after the release.
- **It rises early** when another motion takes over (a hit, a dodge), when it must move (ground speed held for 150 ms; turning to face the threat is done kneeling), or after 2.5 s without a shot.
- **What it looks like:** a deep lunge (front knee bent, rear leg back), not a knee on the ground: there is no one-knee kneel clip. The hit volumes follow the bones, so it is truly lower.
- **Check** (bow hero, seed 8, side camera): the archer kneeled at the rise, nocked and drew, took the opening 11 ms in, and rose "after the shot" 0.6 s later. Two rolls, both the same.

**Secondary effects of moves, as data (C)** (`MoveEffectSpec`, `AttackSpec.secondaryEffects`, `moveEffects`). A blow that lands can leave the body:
- **staggered:** no action, no defence;
- **off balance:** no defence;
- **slowed:** its movement at a share of its speed.

A tired body recovers slower (×recovery time). A stagger or off-balance leaves it open: the fighter that landed the blow gets a follow-up opening (cause `"unbalanced"`, 900 ms, 80% damage), taken with its weapon's quickest blow (its exposed-opening attack). An answer's depth applies as for any opening (`OPENING_CHAIN_LIMIT`), so it does not chain on.

| Move | Effect |
|---|---|
| rapid slash (the cut that catches an exposed archer) | off balance 700 ms |
| kick | off balance 900 ms |
| heavy crush (and the opponent's heavies) | stagger 800 ms |
| arrow, quick draw, in a leg | slowed to ×0.7 for 4 s (`LEG_WOUND_SLOW`) |

The opponent's versions inherit these, the same rules for both. So an archer caught at close range takes the rapid slash, is thrown off balance, and the blade follows up: one mistake costs two blows. No effect has its own body clip yet: the hit reaction shows the blow, the lock shows in what the fighter cannot do, and the slow in its slower gait. A limp is Phase 8.

**"Makes room" is earned** (plan item 2). This was already in place from the committed charge: an archer backing away at 3 m/s invites the blade's pursuit at its run (5 m/s × weapon pace × stamina), decided once by its nature and what it reads of the bow. A pursuit that ends in reach while the archer still holds its turn catches it (the exposed opening). The measurement below counts how often that happens.

**Combat log:** an opening taken in the frame it opens (a counter tapped while rising) is now announced before it is taken. Before, the "opening (dodge)" line was missing.

**Two faults the duels found, fixed in the same batch.**
- **The follow-up was dodged.** Off balance locked the guard for 700 ms. A follow-up taken 200 ms into its window landed 640–990 ms after the blow, after the guard was back, so the archer dodged it ("perfect") and often countered. The reward had become a cost: the sword hero threw 2–8 damage rapid slashes into counters instead of its 19–25 damage slash. Now the blow an imbalance invited lands before the guard returns (the victim's defence lock runs to its impact), and the 900 ms window still bounds how late it may be taken. The same for both fighters.
- **A carried run broke the speed limit.** The hop back leaves gaps the baseline never had: the sword hero slashed from 5.5 m, the farthest its advance allows. A run-up carried into that close-in eases for 30% of its time and slows for 70%, so 3.55 m from 4.2 m/s in 735 ms cruised at about 8 m/s, over the attacking limit of 7 (two breaches, 7.2–8.1 m/s). The fault was already there; 6c only exposed it. A carried run now takes the time it needs to cruise under 90% of the closing limit (`carriedRunMs`, `RUN_UP_CONFIG.peakShare`): that run takes about 0.9 s.

**Measured** (scripted duels, Lab step 60; baseline 17060a5 completed 12 of 14, the final build 10 of 14 before the run was stopped). Hero wins:

| Duels | Baseline | Final |
|---|---|---|
| Bow hero vs melee (seeds 9, 13, 699462696, open and defend) | 6/6 | 6/6 |
| Sword hero vs AI archer, open (11, 18, 22, 38) | 2/4 | 2/4 |

- Speed breaches: 0 (the build before the run-up fix had 2).
- The AI archer now evades back 3–7 times a fight and kneels out of most rolls.
- Follow-ups after off balance landed 29 times with the guard locked.
- No arrow hit a leg, so the slow was never seen in a duel.
- No stagger was seen.
- These are scripted drivers: the owner's own battle test is the measure that counts.

### 6c close-out (owner, 15 Dec)

The items left over from 6c, built in the same batch as 7a.

- **The roll follows its own travel.** It no longer plays the whole dive clip, stretched over a shorter distance (the body slid at 54% of the clip's travel). It starts into the clip where the rest of the dive covers the distance it has to go (`clipTravelFrom`, at most 0.7 s in; `LAB_ROLL_TRIM`). The ground moves on the clip's own travel curve (`Move.profile`), so the feet do not skate. A hop plus a 1.95 m roll should take about 1.1 s. **Not measured in a duel.**
- **Jump dodges.** A fighter can now jump a low sweep, with two clips that jump on the spot: a hop (`greatsword-jump-2`, hips 0.40 m up) and an athletic jump (`sword-shield-jump-2`, 0.52 m). Which one it may use depends on its body and breath (`jumpTier`, `JUMP_ABILITY`): power is muscle less weight. Athletic needs power ≥ 0.15 and stamina ≥ 50%; a hop needs power ≥ −0.25 and stamina ≥ 20%. A jump costs 3 or 6 stamina. The swing's real path against the jumping body still decides: a dwarf's flat sweep is low to a tall defender, and only the geometry says so.
- **Low stance.** After two swings in a row below 75% of its hip height, a fighter bends its knees into its family's crouch, blended at 30% into the lower body. It keeps this for 5 s (`LOW_SWING`, `LAB_LOW_STANCE`). The log says "lowers its stance".
- **The aim holds.** After a full draw, the archer plays the longbow overdraw loop while it waits. The bow stays nocked to the fingers through any clip that has a studio "nock" event.
- **Lab switch:** `&lab-target=<region>` makes the AI aim at that region, for example `left_leg`.
- **Not done:** the opponent's idle foot slide (a long investigation, left for later), and longbow aim-walk and recoil clips (only the overdraw hold is used).

## Phase 7b: production-grade weapon contact (plan, owner, 18 Dec)

**Read this before any work on parries, blocks, weapon contact or body contact.**

### The owner's bar
- The combat must be **high-quality, production-grade**, on a par with shipped third-person melee games. "Works mechanically" is not the bar: a parry that only cancels the attack, weapons passing through each other, or a canned clip snapping in all fail it.
- The owner's standing rules still apply: realistic and cinematic; the same rules for player and AI; body cues over UI; never scale characters; every transition blended; never visibly turn-based.

### The architecture: animation-driven, collision-informed, reaction-authored
- **Weapon movement comes from the animation.** Collision shapes follow the animated hand sockets (as strike lines do today).
- **Contact is decided by geometry:** swept capsule segments for blades, boxes for shields, sampled between frames (no tunnelling). Contact reports the attacking and defending weapons, the contact point, its position along each blade, the time and the relative velocity.
- **Combat rules are separate from collision.** The collision layer reports contact; the rules decide the outcome.
- **Reactions are authored animations plus procedural adjustment** (IK, additive recoil), blended inertially.
- **Perceived realism over physical exactness.** We assist the contact honestly (below) rather than simulate everything, and never let an outcome turn on something the player can't see.

### Decisions (with reasons)
- **The guard is steered to meet the blade.** The incoming attack is known ahead (its clip, timing and strike line), so the defender's guard is steered by arm IK (upper-body additive) to intercept the predicted blade path at the contact time. Geometry then confirms the contact. Fixed parry clips rarely cross an arbitrary swing, and a parry must never fail because two canned clips missed each other. If the body cannot reach the interception point, it is a block or a miss, with the reason logged.
- **Timing stays on the input.** The press graded against the impact (phase 2, 7a) decides the quality; the geometry decides whether contact is physically possible.
- **No physics library (Rapier or similar).** Our own capsule and sweep geometry already answers the overlap questions, and a library would not fix poses.
- **No paired animations for ordinary parries:** the Mixamo library has none. Paired or synchronized animation is for set pieces later (disarms, executions, shield bashes).
- **Content gaps are reported, not hidden.** Where a directional reaction clip is missing for a weapon family, IK steering and procedural recoil cover what they can; what they can't is listed.

### Plan (one batch each, targeted checks only)

| Step | Work | Done when |
|---|---|---|
| 7b.0 | Rig check in the Studio (Inspect): pose by hand (FK sliders within the calibrated limits; IK hands and feet, elbow and knee directions, hips, chest aim, head look-at, automatic shoulder follow; a move/rotate gizmo), bone-weight and deformation views, skin health. Every later 7b step stands on this rig | Done (18 Dec); see "7b.0 Rig check" below |
| 7b.1 | Collision shapes for every prop (blade capsule segments from the mesh, shield boxes); a debug overlay; an inventory of parry and block clips per family; a measurement of how often today's clips cross | Baseline and content gaps known |
| 7b.2 | Predicted interception: arm IK steers the guard to the incoming blade's predicted path and contact time; a swept blade-to-blade test returns the contact | Parries make visible contact, nothing clips through |
| 7b.3 | Contact resolution and the force contest: the incoming blade is stopped and deflected at the contact point. Blow force from weapon mass and swing kind, against parry strength × stamina × weapon condition × timing. Outcomes: deflected, knocked aside, broken through, staggered. Same rules for both fighters | A gada can break through a light sword; a perfect parry turns the swing aside |
| 7b.4 | Reactions: authored reactions by direction and force, plus procedural recoil up the arm chain (wrist, elbow, shoulder), blended; the attacker's upper body takes the deflection | Both fighters react as one exchange |
| 7b.5 | Effects: sparks at the contact point, a clang by material, a 60–90 ms hit-stop on the two weapons only, a camera kick | A clash reads as weight |
| 7b.6 | Tuning per weapon: gada, two-handed sword, sword and shield, light sword | Each weapon fights like itself |

**Re-planned 18 Dec** after the audit against the owner's two design documents: 7b.1a, Phase C (continuous action economy) and 7b.3b (binds) are inserted, and the order changes. See "7b re-plan after the design audit" at the end of this document; it supersedes the table above where they differ.

### 7b.0 Rig check (built 18 Dec)
The owner asked whether the FK and IK work as they do in Blender after auto-rigging, so that later systems (guards that meet a blade, grips) stand on an accurate rig. The Studio's Inspect section now has "Pose by hand" (code: the rig check). The player-facing copy avoids "rig" and "skinning", per the Studio copy rule; the foundation test now also scans this panel.

**What it does:**
- Click a joint on the body, or choose it from a grouped list. Each freedom has a slider in degrees, bounded by the calibrated anatomical limit. The slider says when it is held at a limit.
- Drag a cyan diamond to place a hand or foot. The constrained IK solves within the same limits. The panel reports the distance left, the iterations and which freedoms are held at a limit.
- The skin can show as a skin, as one bone's weights (viridis) or as deformation (edge stretch and compression against the rest pose; blue, grey, orange).
- Skin health shows vertices, unweighted vertices and weights that don't sum to 1.
- Weapons are hidden while posing. Leaving Inspect or turning the switch off restores the pose and the props. `?rig-review` exposes the controller for scripted checks.

**Accessibility (owner: production-grade control, accessibility, UI and UX):**
- Native controls throughout, with labels.
- Sliders announce degrees, the range and when a limit is reached.
- Targets also move with buttons, or with arrow keys and Page Up/Down.
- One polite live region announces each result once per action, never per frame.
- Colour-blind-safe ramps with text legends.
- 44 px touch targets; visible focus; forced-colours support.
- No horizontal overflow on a Pixel 7.

**Measured on the default Studio body:**

| Check | Result |
|---|---|
| Skin health | 14,517 vertices; 0 unweighted; 0 with sums off 1 |
| FK clamp | Left elbow flexion via the End key: 140° against a 140.4° limit; marked "at upper limit" |
| Weights (left elbow bone) | 259 vertices influenced, strongest weight 0.66. The forearm is shared with its neighbour; the crease is low weight |
| Weights (right shoulder bone) | 622 vertices, strongest 1.00 |
| Deformation (left elbow at 140°) | Largest stretch +80%, largest compression −32%; 75 edges change by more than 10% (back of the elbow and the crease) |
| IK, real pointer drag of the right hand up and out | Ends 51 mm short. The clavicle (abduction, flexion) and the shoulder flexion stop at their limits rather than bend unnaturally |
| IK, keyboard nudge of the left hand 0.8 m right | Ends 19 mm short; the shoulder and elbow are at their limits; the result is announced |
| Unit tests (`tests/studio-rig-check.test.ts`, the spike rig) | FK clamp; IK reaches each hand and foot within 5 mm and within limits; an out-of-reach target leaves the arm at its limit; the hand points at the target within 3°; weights and health; deformation is none at rest and stretches and compresses at a bent elbow |

**Findings for later steps (not fixed here):**
- At full elbow flexion, a few edges stretch by 80%. That is a correctives or weights question for the arm work in 7b.2; the deformation view makes it visible.
- The IK effector is the wrist, not the palm. Grips (7b.2) need a palm or grip socket target.

**Not built yet:** posing while holding a weapon. Not checked: screen-reader output on a real reader (only the ARIA attributes and the live text were read back), and the shoulder deformation with `SourceSkinningFidelity` at extreme poses.

#### 7b.0, second batch: the standard control set and a gizmo (owner, 18 Dec)

The owner fed back two things:
- Selecting an ankle selected only its IK target.
- What is the industry's standard control set?

The research the owner shared agrees with ours: Unity's four IK goals plus look-at and elbow/knee hints, and Rigify/HumanIK's hips, chest and clavicle controls. The owner then asked for a gizmo to grab, move and rotate.

**Decisions (with reasons):**
- **One selection.** A control and its joint are the same selection: hand target and wrist, foot target and ankle, elbow direction and elbow, knee direction and knee, hips and pelvis, chest aim and chest, head look-at and head. A target covers its joint on screen, so clicking either selects both.
- **Controls stay put once moved, like world-space IK controls in a 3D package.** Both feet start planted. Whenever anything moves, one full-body pass re-solves in parent-first order: hips (placed directly), chest aim, head look-at, hands, then feet.
- **A slider on a held chain releases that goal and says so.** Otherwise the IK would undo the slider. The wrist and ankle are exempt, because they don't move their own target point.
- **Elbow and knee direction targets are soft.** Our solver isn't two-bone IK: it bounds every joint of the chain, so the textbook way of steering the bend doesn't apply. The middle joint is pulled toward the target's side of the limb (weight 0.08, then 0.03 in the exact second pass). The joint limits always win.
- **Head look-at and chest aim share the turn between their two joints** (neck and head; lower spine and chest) rather than putting it all in one.
- **The hips control the centre of gravity.** The offset is bounded by the Studio's pelvis bound of 0.35 m per axis. Pelvis tilt is ±17° forward/back and ±11° to the side, within a standing person's pelvic range (Levine and Whittle 1996).
- **Automatic shoulder follow uses the scapulohumeral rhythm.** Past 30° of arm elevation, the clavicle rises about 1° for every 2° of the arm, and protracts at a quarter of the forward raise, within its limits (Inman 1944; McClure 2001). Sliders follow it directly. In the IK it is a soft pull, so reach isn't lost. A switch turns it off.
- **The gizmo is three.js `TransformControls`, driven from our own pointer handlers.** Its own DOM listeners are disconnected, so a gizmo press never orbits the camera or counts as a focus tap.
  - Move mode (G) carries the selected control.
  - Rotate mode (R) turns the selected joint. The rotation is fitted to the joint's own freedoms within their limits; for the hips it becomes pelvis yaw and tilt.
  - Escape clears the selection. A control can also be dragged freely.
- **Accessibility follows the first batch:**
  - a single grouped select for joints and controls;
  - a radio group for the gizmo mode;
  - a nudge pad with arrow keys and Page Up/Down;
  - pelvis tilt sliders that read degrees and limits;
  - a "Held in place" list with a Release button per goal, and "Plant both feet";
  - one announcement per action.
  The shapes differ as well as the colours: diamonds for hands and feet, pyramids for direction targets, balls for aims, a ring for the hips.

**Measured:**

| Check | Result |
|---|---|
| Unit tests (test rig, 18 in this file) | Lowering the hips 15 cm with the feet held: feet within 5 mm, both knees bend over 0.4 rad, 6.5 ms. A knee direction target moved the knee out 137 mm; an elbow target moved the elbow 48 mm; the hand and foot still reached within 5 mm. Look-at and chest aim end 0.00° off, sharing the turn (each joint carries at least half of the other's share); a target behind the head stops at the neck's limits and reports it. Shoulder follow: 0 at 20° of arm abduction, 20° of clavicle at 70°. A knee slider releases the held foot; a wrist slider doesn't release the hand. The rotate gizmo recovers an elbow pose within 1° and stops at limits; the hips gizmo becomes tilt. A full pass with 4 limbs and 2 aims takes 35 ms |
| Browser, real body: hips nudged down about 12 cm | Planted feet drift 0.00 mm; left knee at 52.8°; 8.6 ms per step with two feet held |
| Pelvis forward tilt via the End key | 17°, "at upper limit" read out |
| Knee direction target moved 24 cm to the side | Knee moved 86 mm; the foot stays on its target |
| Head look-at, chest aim | 0.0° off |
| A full pass: 4 limbs, 2 aims, 1 direction target | 31 ms |
| Gizmo Move: Y arrow dragged on the right hand | Hand raised 22 cm, reached 0.0 mm off |
| Gizmo Rotate: ring dragged on the left elbow | Stopped at its lower flexion limit (−39°), reported "40° short of the gizmo" |
| Keys | R → rotate, G → move (for a joint with a control), Escape clears |
| Release / turn off | The Release button frees the goal; no page errors; no overflow on a Pixel 7 |

**Not checked:**
- The solve time on a phone. 31 ms for a full pass was measured on the desktop CPU; it is fine when dragging one control but would be about 30 frames a second with everything held.
- A real screen reader.
- The gizmo by touch on a real device; only the emulated phone layout was checked.
- Whether automatic shoulder follow closes the earlier 51 mm high-reach shortfall. That wasn't re-measured.

Then 7c (arrows stuck in shields, wear, breaking, a sword deflecting an arrow) reuses 7b's contact layer (done 25 Dec 2026, last section). A blade stopping at the body on a hit, instead of passing through, belongs with Phase 8 (lodged arrows and wounds).

### What Trilok already has (don't rebuild it)
- Weapon placement from hand sockets; strike lines measured per clip and per body.
- Swept blade-to-body contact sampled between frames, with logged gaps (phase 3a).
- Hit zones by body region; reactions by the blow's direction (6a).
- Attack data separate from animation; strike timing from the clip (3b).
- Spacing, stalking, root-motion warping (phase 4).
- Inertial blends, layered poses, additive reactions (phase 1).
- Hit-stop, slow motion and camera punch, global for now (6b).
- Balance and stamina; blows as impulses against balance (6c, 6d).

### Missing for production grade
- Blade-to-blade and blade-to-shield contact.
- Guards that meet the blade.
- Resolving the contact at the contact point.
- Effects at the contact point.
- Hit-stop local to the two weapons.

### References to check
Gameplay to study:
- *Sekiro: Shadows Die Twice*: parry feel, timing, metal-on-metal audio, attacker and defender reactions, posture. Study the Genichiro and Isshin fights.
- *For Honor*: directional guards, weapon archetypes against each other, attack snap distances for spacing.
- *Ghost of Tsushima*: cinematic parries and the counter that follows; sound and effects in sync.
- *Sifu*: transitions, interruption, responsiveness.
- *Kingdom Come: Deliverance II*: grounded guards, weight and follow-through.

Technique to read:
- Swept capsule collision, continuous collision detection.
- Animation-driven hit detection.
- Motion warping.
- Pose matching, inertialization.
- Hit-stop and impact feedback.
- Relative IK: *EA Sports MMA*, "Contact Sport", Computer Graphics World, 2011.
- Jonathan Cooper, *Game Anim: Video Game Animation Explained*: synchronized damage animations, IK locators, interpenetration.
- "Interaction Patches for Multi-Character Animation" (research paper).
- *The Last of Us Part II*: motion matching (GDC 2021) and synchronized melee.
- Ubisoft Toronto: "Developing combat systems that pack a punch".
- The Capsule Parry project on GitHub: a sweep-between-frames example, not a production architecture.

## Phase 7a — block and guard (owner, 15 Dec)

The owner's decisions: a perfect parry gains Energy; a late or mistimed parry falls back to a block. A heavy blow's risk to the parry is a force contest, left to 7b.

**One defence, graded along its timing.** A block and a parry are the same press. When it lands decides which it is (`melee_parry` and the new `shield_guard` timing):

| Press | Grade | Damage through | Opening | Stamina |
|---|---|---|---|---|
| within 45 ms of impact | perfect parry | 0 | riposte, +1 Energy net | 0.5 |
| within 100 ms | good parry | 0 | counter window 700 ms | 2 |
| 100–600 ms early | block | 30% blade, 12% shield | none | 4 |
| later or earlier | miss | full | none | none |

- **Stamina.** Costs are multiplied by 2 against heavy blows and by 0.6 behind a shield (`GUARD_STAMINA`). Below 15% stamina a block gives way: the blow is taken as a block, and the fighter is off balance for 700 ms ("too tired to hold the blow").
- **Energy.** A perfect parry refunds its cost and gains 1 more (`perfectEnergyGain`). A parry now earns what a dodge does not, which answers the owner's point that dodge and counter beat parry.
- **The shield guard** (`shield_guard`) is a carried defence: a fighter with a shield (`labCarriedDefenses`) tries it before its weapon's parry. It is slung while a bow is drawn. It lets less through on a block (12%), and its perfect answer is the sword riposte. A shielded fighter reads an aimed bow as only readying, behind its shield.
- **The look.** A block plays the family's block clip (`LAB_BLOCKS`). The notice reads "BLOCK TIMED", and the opponent's intent shows "BLOCKING".
- **The AI** needed no change. Its choice already scores each defence by how much its outcome lets through, so the shield and the wider window raise its preference through the rules. The same rules apply to player and AI.
- **Check** (seed 13, sword vs sword and shield, 3 min capped, 19 s of fight): the opponent parried perfectly on its shield (0.3 stamina, shield factor), and its riposte hit the hero. No block (partial) and no give-way came up in that short run: those grades are covered by `tests/guard-block.test.ts` only.
- **Next.** 7b: parries decided by real blade contact, with no props clipping through each other; and a force contest (blow force from weapon mass and swing kind, against parry strength × stamina × weapon condition, eased by timing). 7c: arrows stuck in shields, wear and breaking. Weapon wear (owner, 15 Dec): weapons wear, but little within one battle; wear carries across battles in the story, through each weapon's durability. A break in a single battle is very rare: only under extreme force, a blow far past what the weapon's condition can take.

## Strike measures belong to the body that made them (owner log, 15 Dec)

Owner log: a tank (sumo) with a mace, after a restart. 20 of its 24 blows missed, 19 of them short or out of reach. It stopped at 1.45–1.56 m with a "weapon reach" of 1.35–1.46 m, and the blade passed 0.10–0.19 m short. `sword-shield-slash-1` and `axe-horizontal` measured 1.57–1.71 m. The same seed in a fresh page measured 1.06–1.15 m, stopped at about 0.9 m, and landed 12 of 13 blows.

The cause: every restart puts a new random opponent on the same enemy actor (`restyle`). The strike measures (reach, the blade's path, its line) were cached per clip and never cleared, so the new fighter planned with the last fighter's arms and weapon. They are now cleared whenever the body or weapons are rebuilt and on a weapon switch (`clearStrikeMeasures`).

Check, a duel restarted after three blows of a 2.04 m two-handed fighter: the next opponent (strongman, battle-axe) measured 0.92–1.03 m, stopped at 1.02–1.13 m, and landed 11 of 11.

## Every fight starts clean (owner rule, 15 Dec)

Every encounter clears its own state before it starts; only safe reusable assets carry over: loaded clips, built bodies and fitted props while the fighter is the same, and the arena scene. The strike-measure bug above broke this.

An audit of the Lab's module state found 30 per-fight values that `reset()` did not clear. Among them were the dodge spacing, counter keys, defence locks, the "made room this turn" mark (turns restart at 1, so a restarted fight could skip making room on its first turn), the sweep and tracking notes, and the stray draws, which are now reseeded with the new opponent.

`tests/fight-reset.test.ts` now requires every top-level `let` in `main.ts` to be reset in `reset()` or listed as kept with its reason: frame clocks, quality, load timing, the arena, the review camera, and values that the reset sets indirectly.

The fighters: `resetFight()` (it replaces `resetActions`) clears an actor's own fight state for both fighters on every restart, and `restyle` uses it: actions, pending dodge and strike plans, aim and draw progress, brace, fatigue, the coming hit's direction and weight, the hit flash, the look target, idle-break timers, and the weapon trail. Before, the hero, which is not rebuilt, kept all of it. The body and its loaded clips stay. Pose-blend weights ease out on their own (no pop).

Check, a duel restarted after three blows (seed 9, then a new opponent): the second fight ran normally, the enemy landed 7 of 7, and there were no page errors. Seen in that run and in earlier ones from before this change, so not caused by it: one presentation fault, "No verified authored clip for sprint left" (the frame's pose was not updated).

The cause: sprints are authored only from forward round to straight left and right. A sideways dash leaning slightly back blended in the backward-diagonal neighbour, which has no sprint, and the mixer rightly refused. `labGait` kept only travel more than about 22° past sideways out of the sprint band; now any travel with a backward part stays a (faster) jog. Test in `tests/lab-gait.test.ts`.

## Prop-specific clip intake (rule, owner direction 15 Dec)

The longbow pack's draw and aim clips first came in like any other pack clip: retargeted and listed, with the bow just carried in the hand. In the Studio the arms were at full draw while the string stayed braced, there was no arrow, and the bow pointed away from the draw hand. The retarget was correct; the intake skipped the bow's own pipeline.

**Rule:** a clip that uses a prop (bow, shield, two-handed handle, thrown weapon) goes through that prop's established pipeline and constraints at bake time, not only through the body retarget. For each such clip:
1. **Dedupe** against clips already baked for that prop. A repeat is dropped, not baked twice (`DUPLICATE_OF` in the catalog script). `longbow-draw-arrow` is the archery source clip `archer-draw-arrow-from-quiver` again (same 1.0333 s, worst joint difference 1.49°), so it is dropped.
2. **Measure the prop's markers from the source hands**, as the archery source bake does (grab, nock, release), and never set them by hand or by eye.
3. **Check the prop's limits on the target body** with the same numbers the live prop uses, from one shared module. For the bow that is `BowDrawLimits.ts`: string at most 60° off the draw forearm, draw at most two limb lengths, anchor within 0.3 m of the head. Any violation fails the bake.
4. **Record what was measured** in the manifest so tests can pin it (`archery` summary per clip).
5. **Play it through the prop's path**, not a generic carry. The Studio's nocked draw now serves any clip with a nock marker; the grab (arrow from the quiver) is optional, and a release marker braces the string and eases the bow back to its fitted grip.

A clip that cannot meet its prop's constraints is pulled from use, as the longbow idles, walks and deaths were for archers (bow under the knuckles, hand opening on the bow), rather than shown with a misaligned prop.

**Longbow aim clips, as baked** (`"archery":"drawn"` in the catalog). The release is the first moment the source draw hand moves faster than 3 m/s relative to the hips over two 1/30 s spans, sampled at 60 Hz.

| Clip | Markers | Draw forearm off string | Draw (m) | Anchor (m) |
|---|---|---|---|---|
| aim overdraw | nock 0 | 24.3° | 0.67–0.80 | 0.23 |
| aim recoil | nock 0, release 0.15 s | 26.3° | 0.67–0.78 | 0.26 |
| aim walk forward / back / left / right | nock 0 | 29.9 / 29.9 / 37.2 / 31.8° | 0.63–0.67 | 0.20–0.26 |

**Studio check** (forensics at 0.1, 0.6 and 0.9 of each clip, three-quarter and side views):
- Overdraw, walk forward, and recoil before its release: drawn and nocked, with the string at the draw fingers and the arrow through the rest.
- Recoil after its release: braced.
- Walk forward keeps the hand's roll, a 33° cant.

The Lab does not play these clips yet: archers use the checked archer clips. When it does, LabBow's quiver path is to be generalised the same way.

## Phase 6d — the physical body, stages 1 and 2 (owner, 15 Dec)

The owner's report: animations did not blend naturally (attacks, damage, movement were immediate), a push slid the body, the head snapped to the opponent after a roll, and the archer aimed the wrong way after a hit or a dodge. The owner asked for close-to-real combat physics (acceleration, braking, momentum, force, reaction) with the animation following the physics, at production quality.

What the audit measured before the change:
- Every hit reaction clip in use is in place (hip sway 0.26 m at most, back to the start), while the code slid the body 0.32 m (light) or 0.8 m (heavy) under it. That is the slide.
- The side dodge moved the body 1.1 m in 270 ms under a clip that only leans (0.1 m of travel); the hop back moved it 1.3 m in 300 ms.
- A follow-up re-entered a swing mid-windup, squeezed from 720 to 383 ms.

### Stage 1: a body with mass and limits (`movement/FighterBody`, `CombatMovementController`)

- **Limits from the build** (MakeHuman weight and muscle) and stamina (`BODY_PHYSICS`): mass 52–118 kg; acceleration 8, braking 11 m/s²; top speed 7 m/s; turning 560°/s for a balanced fresh build. Power (muscle less weight) raises or lowers them; a spent body keeps 60%, never under 45%.
- **Moves are goals.** The body tracks its plan (a critically damped spring plus the plan's own acceleration) within its limits, in 8 ms steps. A new plan starts from the speed and direction it has (momentum); without one it brakes to rest.
- **A plan the body cannot make is given the time it needs**, before it starts: its peak acceleration and speed are checked against the body's, and its time stretched (`onStretch`, logged: "approach takes 1532 ms, not the 1129 ms asked"). Callers that time on a move (a pursuit, a run into a strike) use the time given. The body never runs faster than its plan's own peak by more than 10%: it never sprints to catch up.
- **A blow stops the struck body's own move** (a run, a step); it brakes from the speed it has. (In the first check an arrow broke a charge but the move ran on, and the body reached 7.8 m/s while staggered: fixed.)
- **Facing** turns at the body's rate, never a snap. The head looks at the opponent at most 360°/s and the chest follows it more slowly (`ProceduralPose` look). Out of a roll the body turns back at its rate, the head leading.
- **Dodges travel on their clip's own curve** (`clipTravelCurve`): as far as the clip's feet go (a tired body 80% at least), ending when the feet stop (the recovery plays in place). The sidesteps are the quick strafes (`LAB_SIDESTEPS`: 1.4–2.4 m, a third of a metre or more in 140 ms) in place of the dodge pack's lean. The hop back starts at its push-off (`LAB_DODGE_PUSH_OFF`, 0.6 s): from its first motion (the crouch) it covered 0.16 m in the 180 ms before a blade, from the push-off 0.35 m. The evasion choice is scored on these curves.
- **The rules' dodge clearance** follows (`evade`): pressed 180 ms ahead of a blade (was 80) and, new, 140 ms ahead of an arrow (`rangedClearanceTicks`). A dodge pressed later is too late: the body cannot get clear in time.

### Stage 2: blows as impulses (`combat/BodyImpact`)

- **The impulse** is (weapon mass + the body behind the blow) × swing speed × transfer, plus a share of a run-up's momentum. Weapon masses and speeds are data (sword 1.2 kg at 13 m/s, gada 6 kg at 8 m/s; a kick 10 kg at 7 m/s; an edge passes on 60%, a blunt head all). The struck body's change of speed is impulse / its mass.
- **Balance decides what happens**: under the body's absorb limit (0.45 m/s for a balanced fresh build) the feet stay planted and the reaction plays in place (no slide). Up to its step limit (1.35 m/s) it steps back on the stepping reaction (the Hit pack's "receiving an uppercut"), the body carried on the clip's own feet, 75–125% of its 1.13 m by how hard the shove was. Beyond, it would go down: there is no rules state for a downed fighter yet, so it is shown as the largest stagger and logged.
- **The stepping clip's arms** are the fighter's own guard (`LAB_KEEP_ARMS`): the Hit pack is authored unarmed.
- **The attacker's recoil** off armour, and both fighters on a guard, are torso jolts; the feet stay (they slid 0.18–0.3 m before). Who gives ground on a guard is 7b's force contest.
- **Follow-ups**: a windup plays at most 20% faster than authored (`LAB_WINDUP_FIT`); a swing of the pool whose windup fits is chosen first; with less time the clip comes in further on, blended from the pose before, never squeezed.
- **The archer's aim solve**: with an arrow on the string the spine turns until the arrow points at the opponent (yaw only), taken in as the draw comes to full, at most 240°/s, easing back off the string. The cause of the owner's report was twofold. First, the hips were left 12–30° off the draw by the kneel and the low stance; the solve corrects that. Second, and worse, the side-on hip turn of the draw was kept only while the draw clip itself showed. The overdraw hold and the release, layered over walking legs, dropped it, so a shot loosed on the move was 93–138° off, with the bow hand 1.4–1.9 m from where the shot was planned (the old logs show it too). Now every aiming clip (draw, hold, release: `aimingClip`) keeps the turn. Each release logs the arrow's error and the spine's turn.

### Checks

- Unit tests: `fighter-body` (limits, stretch, speed cap, momentum, braking, exact carry), `body-impact`, `clip-travel-curve` (on the real clips), `lab-evasion` (scored on the curve), `pose-layers` (the aim turn), `lab-skinned-warrior` (windup cap), `lab-root-motion` (push-off), and the encounter tests on the new clearance.
- Aim probe (seed 11, the opponent archer, three shots): the arrow is within 0.4–0.5° of the opponent at full draw and release, the spine turned at most about 4° during the draw. Before the solve was changed to take its turn in with the draw, it trailed the draw by 3–7°.
- Duels (sword, 3 minutes each, capped), 0 errors and 0 invariant breaks on each:
  - Seed 13 and seed 11: light cuts and arrows taken on planted feet. Step reactions measured "0.61 m/s on 85 kg, steps back 0.50 m over 972 ms" and "0.45 m/s on 91 kg, 0.65 m, 35° off the blow". 4 and 6 stretched plans (e.g. an approach of 1532 ms, not the 1129 ms asked); one shortfall of 0.07 m. One dodge refused as too late under the 180 ms clearance.
  - Seed 8 (hero archer, defending; rolls and kneel shots): four releases at 4.0°, 3.9°, 0.5° and 8.0° off the opponent, the bow hand 0.02–0.14 m from the planned start. Before the `aimingClip` fix the same seed released on the move 131–138° off.
  - Seed 11 releases (the opponent archer): 3.3°, 0.3°, 2.9° (a quick shot before full draw), 0.3°.
- Not checked here: the knockdown (no fight produced a shove over the step limit), a stepping reaction at the arena's edge, the 2-hand and shield families' sidesteps in a fight.

### Owner's battle test of 6d stages 1–2 (15 Dec) and the fixes

The owner's log (greatsword tank against the hero archer, 80 s) showed:
- **Slow motion too often.** There were five slow-motion moments in 80 s; three were the opponent dodging an arrow. Now (`SLOW_MOTION_POLICY`) a perfect dodge or parry slows time only for the player, only against a blade, and at most once every 30 s. The opponent's defences play at full speed, with no freeze. The finishing blow still slows.
- **The same strike every time.** The greatsword's quick slash was `greatsword-slash-5` in all 10 attacks, and a follow-up restarted the same clip mid-recovery. The cause: only one clip on the slash's preferred line (sweep) fits its timing, and the resolver always ranked that line first. Now the clip swung last is picked again only when no other fitting clip can execute the intent (`avoidId`). A follow-up out of a swing accepts any line the intent allows, ordered by where the weapon is now: the candidate whose swing starts nearest the blade comes first (`linkMeters`; logged "links on from …").
- **The roll came late and apart from its dodge.** The hop back travelled its clip's own 2 m over about 1 s, and the roll waited until it had settled: 535 ms standing between them. It then planned its own way out, and the body spun round to dive. Now a perfect dodge by an archer is made with the intent to roll (the grade is known at the press):
  - its travel leans 40% toward the roll's way;
  - the body turns into the roll from 35% of the dodge's time, in the air;
  - the roll chains out of it at 85% of the dodge's travel, carrying its momentum, and runs on the same way;
  - the dodge and the roll together may cover 4.5 m (was 3.25; the roll got only 1.27 m).
  - among the dodge ways that clear the blade, the one heading most toward the roll's way is taken (`chooseEvasion`'s preference), so a roll to the left starts from a sidestep left rather than a hop back.
  - The path never bends: it is fixed at takeoff (up and along that way), and only the body's facing turns, so the forward dive (our only roll clip) lands going on the same way. Back and side roll clips would let the archer keep facing the threat instead (directional rolls, as with lock-on): not in the library yet.
- **Death came late.** The killing blow played a hit reaction, the fighter stood, and it fell 750 ms later as the turn ended. Now it falls on the killing blow.
- **Stepping in place at the arena's edge.** One step reaction moved 0.05 m on a clip whose feet go back 1.1 m. Now with less than half its step free behind (`STEP_ROOM_SHARE`), the blow is taken in place.
- **Late dodges.** Six of the player's eight dodge presses were refused as too late. Four of them were late under the old 80 ms clearance as well (65, 70 ms before the blade and after it, twice); two (137 and 105 ms before) would have passed it. The refused press still plays the dodge clip, and the blade catches it mid-move. Not changed in this batch.

- **Follow-up linking, measured.** The greatsword clips all start from the pack's shared guard pose, so measured at frame 0 every candidate scored the same 1.70 m. The link is now measured at the swing's wind-up, 0.35 s before its strike (`LINK_LEAD_SECONDS`), and candidates score 0.70–2.38 m. In the duel, a heavy follow-up after an overhead picked the axe downward cut, whose wind-up starts 0.70 m from where the blade was. The quick slash's timing window now opens at 40% of its authored time (was 45%: `greatsword-slash-4`, striking at 317 ms, missed the 324 ms floor by 7 ms), and `greatsword-slash-1` joins the two-hand quick-slash pool. Limit, measured: at 0.83–0.91 m only `greatsword-slash-5`'s blade reaches the body (the others fall short), so a close-range follow-up after a slash-5 repeats it. A short-range swing for that family needs a clip we do not have.
- **The roll's speed.** Trimmed to its full 2.8 m, the dive roll's own travel curve peaks at 5.8 m/s at its 1.3 play rate, over the 5 m/s a defending body may move. It now plays slower, just enough to peak at 95% of that limit (`ROLL_SPEED_SHARE`), so its feet still match its travel: 1176–1180 ms where it took 1008.

### Owner's report (16 Dec): "dodge just plays a running animation"

**Root cause.** Two faults in 6d combined:
- In 6d the one-hand dodge pool gained running strafes (`sidesteps()`), and the bow family inherits that pool. In the owner's archer duel, every arrow dodge played `sword-shield-strafe`.
- A dodge with a partial grade (most arrow dodges) skipped the clip's own travel curve and fell back to a 270 ms push with no profile. The movement controller stretched that push to the body's limits (560–580 ms) but it carried only 0.09–0.25 m. The result: running legs while the body barely moved.

**Design (the owner's rule: a move clip must move, and a run suits a melee engagement, not an arrow).** An arrow, or a dodge graded partial, is now answered with a short dodge, never a random or running clip:
- **A shot at the head or neck is slipped.** The body leans out of the shot's line and comes back, on its feet (`dodge-left`/`dodge-right` from 0.1 s at rate 1.5, plus the body slip). Which part the shot will meet is read from the shot's path through the defender's body (`shotRegion`, `SHORT_DODGE.slipRegions`).
- **A shot below the head is stepped from.** It is a 320 ms side step on the stride of `longbow-dodge-left`/`-right`. The clip's own travel curve is trimmed to that time, so the feet match the ground covered. The step is clipped to the room the arena leaves. It is scaled by the fighter's dodge mobility, then the stride hands back to the guard as the body stops.
- **The side.** The side is the plan's way if that is left or right. Otherwise it is away from the blade's side, or toward the side with more room.
- **Missing clips.** If the clip is not loaded, the in-place short dodge is used. All four clips are preloaded.
- **Melee dodges with a full grade** keep the 6d evasion: the clip's travel curve, the run-out strafe and the roll intent.

**Hit reactions.** The player took `greatsword-impact-1` 16 times. The same reaction no longer plays twice in a row when another clip scores within 0.25 of it (at least 0.6) for the blow's direction (`REACTION_VARIETY`).

**Measured (archer vs archer, seed 2123684203):**
- Steps of 0.52–0.65 m in 320 ms, on `longbow-dodge-left` (3) and `-right` (4).
- No strafe or roll clip on an arrow dodge.
- The stride hands back to the guard 317–333 ms after each step.
- Arrows were evaded with the target 0.20–0.37 m out of the line.
- 0 errors.

**Unit test.** On the real clips, the step clips' first 320 ms cover 0.4–0.8 m; the slip clip travels under 0.3 m.

**Kept.**
- A dodge refused as too late still plays the in-place duck (11 Dec: "the body always answers").
- A partial dodge can still take the arrow: that is the rules, not the animation.

### Owner (16 Dec): stalk and commit, so the turns are respected without freezing anyone

**The owner's log** (seed 853448558, battle-axe tank against the hero archer):
- The tank charged a fresh, idle archer: "commits as the archer hesitates (bow lowered), chance 0.85".
- The archer moved once, a single make-room step at 4 m, and was caught standing.

**The design.** Both fighters move between commitments:
- **The archer.** With its bow lowered it keeps its range by instinct. Nocking is its commitment, and the blade's moment.
- **The melee fighter.** It stalks a fresh archer rather than chasing it. It commits when:
  - the nock gives it a race it can win; or
  - with the bow lowered, it can actually catch the archer, and the stamina gap and its nature push it.

**What changed:**
- **The commit model** (`STALK_COMMIT` and `loweredCommitChance` in `@trilok/combat-ai`).
  - **Bow lowered.** The chance is 0 unless the blade's run catches the archer's backpedal within 2 s. Both speeds are taken at their tired pace (`catchMs`). Otherwise the chance is:
    - 0.15;
    - plus (aggression − 0.5);
    - plus the stamina gap in the blade's favour;
    - plus 0.4 × (0.5 − composure).
  - **Reading the stamina.** The blade reads the archer's stamina off by up to 0.2 × (1 − insight).
  - **The resulting chances.**
    - Fresh against fresh, at aggression 0.6: about 0.25, so it stalks.
    - A fresh blade against an archer 60% down: over 0.75.
    - A fresh archer kept at 5.5 m from a 2.7 m reach is out of catch. Tired (×0.7 pace), it is not.
  - **Readying bow (the nock).** Unchanged: the race against the shot.
- **Idle stalking.** A blade stalking an idle archer reads it again every 1.2 s (stamina and the gap change). Before, it decided once per idle stretch.
- **Keeping range** (`keepRangeFrame`, both fighters).
  - The archer backs off or circles whenever a melee opponent is inside 4 m. This needs:
    - its bow lowered;
    - its body free;
    - stamina at 25% or more.
  - It repeats at most every 0.9 s after each move ends. Each move spends stamina as ground covered.
  - Under 25% the log says "too tired to keep its range" and the archer stands.
  - The opponent's archer does this in the player's turn. In its own turn its brain acts.
  - This replaces the player's single once-per-turn make-room step.
- **Aim-walk.** While nocking, drawing or holding a draw, an archer's top speed is 45% of its body's (`ARCHER_STANCE`).
- **Tiredness on the body** was already there (breathing, a stoop: `fatigue`). The blade reads the same stamina the player sees.

**Measured** (two duels on the owner's seed, 3 minutes each, 0 errors and 0 invariant breaches):
- The archer kept its range by instinct after its shots, opponent at 2.08–3.02 m.
- The tank chased the retreat only when it could catch it (catch in 0–244 ms; chance 0.27).
- On the draw the tank judged its race late and edged in, 30° off the arrow's line. A swing the archer backed out of missed out of reach.

**Not checked in a duel:**
- The stamina-gap commit: the low-endurance run's archer never fell below 95%. It is covered by unit tests.
- The repeated idle stalk: the duel driver's archer never idles; it shoots at once.
- The aim-walk's effect on shots fired on the move.

### Owner (16 Dec): a stance for the opponent's turn replaces "End turn"

**The idea.** Passing the turn now means choosing how to meet the opponent's turn. Before, the fighter stood waiting. It is offered by the situation, two at a time:
- the stance that fits (E);
- its opposite trade (F).

The player still dodges, parries and blocks live; the stance shifts the body and its odds.

**The rules are shared.** The opponent's brain takes a stance as the player's turn begins:
- the fitting one, about 80% of the time;
- an aggressive fighter leans to the forward stance (Stalk, Stay light).

A fighter that acted instead of passing keeps the stance that fits. Its own turn clears it. The rules live in `combat/TurnStance.ts`, as data.

| Matchup | Offers (fresh) | Tired (under 35% stamina) |
|---|---|---|
| Archer against a blade | Keep range / Catch breath | Catch breath / Keep range |
| Blade against an archer | Stalk / Brace | Catch breath / Brace |
| Melee, inside 3.5 m | Brace / Stay light | Catch breath / Brace |
| Melee, further | Stay light / Brace | Catch breath / Brace |
| Archer against an archer | Stay light / Catch breath | Catch breath / Stay light |

**What each changes** (no stance is only a label):

| Stance | Gives | Costs |
|---|---|---|
| Keep range | Backs off by instinct while a blade closes (the 16 Dec range-keeping) | Stamina for the ground covered |
| Catch breath | Stamina back at 2× while standing | Never presses; dodges 0.9×; steps under a blow at 0.9× |
| Stalk | Edges in and reads an idle archer; +0.15 to commit | Rests at 0.5× |
| Brace | Guard held up (the body's cue); takes a blow at 1.35× before stepping; −0.15 to commit | Top speed 0.75×; dodges 0.85× |
| Stay light | Dodges carry 1.15×; keeps range (an archer) | No rest at all; steps under a blow at 0.85× |

**Checks:**
- Unit tests (`turn-stance`):
  - the offers for every matchup;
  - a tired fighter is offered its breath first;
  - the two offers always differ;
  - every stance changes something and trades something;
  - the AI's pick by temper;
  - the rest rate on the stamina pool.
- In a duel (owner's seed, 0 errors):
  - The opponent took Stalk both times, at aggression 0.60 and 0.64.
  - Its commit chances rose by 0.15 (0.30 → 0.45 on the draw).
  - The archer kept its range three times.
- In the browser, the buttons read KEEP RANGE (E) and CATCH BREATH (F) for the archer against the tank.

**Not checked in a duel:**
- The player's pass with F: the duel driver always had a move. The e2e tests pass with E.
- Brace's raised guard and Stay light's dodges in a fight.

### Owner (16 Dec): blows swung from out of reach, and a counter shot loosed facing away

**Out of reach.** In the owner's log (seed 695193910), 5 of the opponent's 36 attacks missed out of reach, at 2.48–3.09 m. Two causes:
- **The run was planned at a speed the body can't reach from a standstill.** For example, 2.28 m was planned in 473 ms, and the body needed 1264 ms. The rules keep each hit no later than its authored time (`fairHitOffsets`), so the swing began while the body was still running.
- **The target moved during the attack.** The archer was keeping its range, and two paths never looked again:
  - an attack started straight after a closing run ended;
  - an opening (an exposed archer) was struck at from 2.46 m with no run at all.

**Changes (reactive rather than scripted; the same for both fighters):**
- **Where the target will be.** A blow is planned against where the target will be: as far as the end of its move when it is moving away (`predictedSeparation`).
- **The wind-up reach comes from the body** (`closableInWindup`). It is what this body covers before its strike, from the speed it already carries, at its own acceleration and top speed. A tired or braced body covers less. The old fixed jog was 4.5 m/s.
- **A chase is judged on each arrival.** The attacker runs, looks again, and runs again if it must. It lets the target go as soon as the stalk-and-commit catch rule says it can't gain on it in the time left (`outrunBy`). The opponent then ends its turn and stalks; the player's attack says "OUT OF REACH". A 3 s cap stays as a safety net.
- **An opening is taken only when its blow lands from where the attacker is.** Otherwise it is let pass, and the log gives the distances.

**Facing away.** In the owner's log (seed 695193912), at 34.81 s a counter shot left with the arrow 168° off the opponent and the bow hand 0.86 m behind the body. The perfect dodge before it was made with the intent to roll, so the body turned toward the roll's way. The player shot instead of rolling, and that turn was never cancelled. Two changes:
- Attacking gives the roll up: the roll's facing is dropped and the body turns back to its target (`fighterEvent`, "gives up its roll to attack").
- An arrow never leaves before the archer faces its target. The release waits for the body's turn beyond a 15° allowance that the spine's aim takes up (`shotPlan` `faceInMs`). The flight is kept after the later release.

**The roll's speed spike, found.** The escape roll started from inside the frame function with an early `return`. On the roll's first frame that skipped the rest of the frame:
- the invariant sample;
- presses, stamina and stances;
- the choreography.

The next frame then counted two frames' ground in one: the 7.0–7.5 m/s "breach" at 2–3% of the roll. Instrumented:
- the body moved 0.124 m in one sampled frame while the movement controller's own speed was 3.82 m/s;
- over the two frames it is about 3.7 m/s.

The frame now runs on.

**Checks:**
- **Owner-authorised 14 duels.** Seven seeds (695193910, 695193912, 853448558, 2123684203, 11, 13, 8), each with the player as the archer (defending) and as the sword fighter:
  - 0 of 24 melee attacks missed out of reach (the owner's log: 5 of 36);
  - every counter shot after a roll turned 163–173° to face its target first (about 250 ms);
  - the largest arrow error was 8.7° (the owner's log: 168°);
  - 0 errors, apart from the roll spike (5 of the 7 archer duels, each the one frame above).
- **After the frame fix.** Two duels, seeds 8 and 13 as the archer: 2 rolls, 0 breaches, 0 errors.
- **Not seen in these duels:** a chase given up (no target pulled away faster than the blade could gain), and an opening let pass for falling short.

### CI fix on 8a23b5e: the held-draw e2e check (16 Dec)

- Chromium targeted failed at "The archer must draw while the strike is held" (received mode "drawn", not "quiver"), and failed again on a re-run.
- Measured locally: after the hold the bow shows "quiver" for about 1.25 s, then the held overdraw aim (mode "drawn"). A first look later than that misses the quiver. With a few extra snapshot calls before the check, the local run failed the same way as CI.
- The check now accepts either the quiver draw or the held aim clip, and first asserts that the bow is not nocked before the hold, so the draw must be the hold's own. The game code is unchanged.
- Not checked: why CI's first look came later on this commit than on earlier ones (the CI artifacts cannot be fetched from here).

### A charge that stopped short of its own blow (owner log, 16 Dec)

- Owner's question: why didn't the melee attacker strike when it was near the drawing archer? Was it its nature?
- Not nature: it was aggressive (0.76-0.80), took Stalk, and committed with chance 1.00 at every draw. The cause was a disagreement between two measures. The charge stopped at the rules' opening reach less a margin (2.45 m). The reach check added in 8a23b5e measures what the blow closes from that stop at rest (2.42 m). So 4 of its committed charges ended with "lets the opening pass: its blow would fall short".
- Fix: a run into reach (`pressIn`) stops no farther than where the opening's own blow lands from at rest (`blowLandsFrom`: the swing's stop plus what its windup closes from 0 m/s, less `BLOW_STOP_MARGIN_METERS` 0.15). This is the same measure the reach check uses, so the two agree. `exposedReach` now also names its attack. A target backing away can still take itself out of reach, and then the opening is let pass, as before.
- Measured, 2 short duels (bow defend, seeds 1375649049 and 695193910): every run into reach ended 1.97 m from the archer (2.45 m before). In the first duel, one opening was let pass because the archer was backing to 3.09 m. Errors and invariant breaches: 0.
- Not seen: a committed charge reaching its blow. In both duels each charge was broken by an arrow or by defending first.

### Stamina, range and release batch (owner log, 16 Dec)

The owner's report: by the end of the fight the archer still had high stamina but barely kept its distance under attack. The melee fighter was spent and moved slowly. The release also seemed late after a full draw.

Measured in the owner's log (BOSS sword, 94 s): enemy spent 101 points (swings 66, runs 26, dodges 9) and ended at 8/81; the hero spent 3 (runs 3, held draw 0) over 20 shots and ended at 76/76. The causes:
- An arrow loosed was free.
- Backing away under 2.6 m/s was free (the range-keeping step ran at about 1.9 m/s).
- Range keeping never ran during the melee fighter's turn (the scheduled approach blocked it).
- Runs used 25% ramps, so a 4.4 m run took 1.65 s at a 9.4 m/s² body.
- A long hold played the overdraw clip past its start: 37° at the shoulder by 3.5 s from the full draw the release starts from.

Changes (the same rules for both fighters):
1. **Shots cost stamina:** `STAMINA.cost.shot` 2, a slash's price.
2. **Backing away costs stamina at any pace:** `backPerMeter` 1.2, or a run's price if that is higher. This covers range keeping, making room and spacing after a dodge (`backAwayTo`).
3. **The archer reacts during the blade's turn:** when the blade comes on in its own turn, the archer keeps its range once its reaction time has passed (`threatComingSince`). In its own turn the blade does not start a second chase; its attack's closing run follows the retreat.
4. **Pressing needs stamina:** a blade below `PRESS_MIN_SHARE` (0.2) presses no archer out of its turn ("too tired to press").
5. **Longer ramps for body-limited runs:** a run the body cannot make in its time ramps longer at the same acceleration (`runRamp`: up to 42% each end, capped at 0.9 of top speed). A 4.4 m run at 9.4 m/s² now fits in 1.45 s (1.65 s before); the archer's 2.4 m step takes 1103 ms (1257 ms before).
6. **The held aim stays near the release pose:** it plays back and forth within the overdraw clip's first second (`AIM_HOLD_SPAN`, within 10° of the release's start), so letting go releases from close to that pose. It no longer loops with a jump.
- **Fix found during the checks:** the reach check judged the windup by the authored hit time (+1450 ms for a quick slash, whose clip strikes at +751 ms). It counted 3 m of closing where about 0.6 m was possible, and the blow missed out of reach from 2.1 m. It now uses the performing clip's strike time (`strikeLandsInMs`), never later than authored.

Measured (2 short duels, bow defend, seed 458270384, plus one Lab hold-and-release):
- The archer backed off as the blade came on: 750 ms and 300 ms after it moved.
- The second duel had no out-of-reach miss.
- After a hold of more than 3.5 s, the held aim stayed at 0.13–0.58 s of the overdraw clip (2.3–2.7 s before).
- All 1312 unit tests pass; the type check passes; 0 errors or invariant breaches.
- Not measured: a whole fight's stamina totals (the duel tool's log covers about the first 15 s of game time), and the owner's exact follow-up case (the enemy's second blow of a turn swinging after the archer stepped away).

### Owner log after 8bb8648: "lethargic", the arrow not released (16 Dec)

Measured in the owner's log (tank with gada, 58 s): the hero ended at 0/76 (shots 22, held draw 29, backing away 38, dodge 18); the enemy ended at 50/86.
- **Held draw 29 was a bug.** When the blade's opening took the turn mid-draw, the hold was cancelled ("lowers the draw"), but the bow stayed drawn. It went on costing the held draw, the archer walked at its aiming share (top 3.5 m/s on its back-steps), and letting go afterwards did nothing.
  - Fix: a cut hold now lets the draw down in view (`BowReadiness.ease`: the arrow stays nocked, no held-draw cost, normal walk). The log says "its draw is cut short: the blade took its opening first", and the player sees DRAW BROKEN.
- **Backing away at 1.2 a metre drained the archer.** Now 0.6.
- **Late releases were Quick draw and Recovery shot, not Precision Arrow.**
  - Precision Arrow costs 2 Energy. When it is not affordable, the deck falls back to the first legal move, and those two commit on the press and release +404 / +715 ms after it, whatever the hold.
  - Every Precision Arrow in the log left 116–130 ms after the let-go.
  - Left for the owner to decide.
- **Not changed (15 Dec design, 6c):** the escape roll chains at 85% of the dodge's own travel. After a long strafe dodge (1.92 m) it started 585 ms after the press. One slow 45 ms frame at the dodge, plus the perfect dodge's slow motion, read as a skip.
- **Measured** (1 duel against the log's opponent, seed 1067585192): the hero kept range as the blade came on (500 ms after it moved), at its full top speed (7.8 m/s). The hero was at 62% at its lowest in the first 15 s of game time; a perfect dodge plus roll (1.92 + 2.58 m) cost about 22 points of that. Errors: 0.
- **Not seen in the duel:** a draw cut by an opening (the driver's holds did not meet one).

### Continuous, reactive spacing (16 Dec)

Owner: the archer keeps its range continuously while its stamina lasts, the blade closes the gap tactically, an athletic blade gains ground through arrows, and nothing starts or stops in step ("not entangled"), so the fight never reads as turn-based.
- **`SpacingBrain` (`apps/web/src/combat/SpacingBrain.ts`).** Pure rules, the same for both fighters, all values in `SPACING`:
  - each fighter looks at the spacing again after its own reaction time × 0.7–1.6 (random). When the opponent starts a move, it is seen only after that look, so the two never start together;
  - after a move it pauses 120–700 ms, shorter for an aggressive nature;
  - the archer (stamina ≥ 25%, inside 6.5 m) backs off 1–2.4 m (more and faster the closer the blade), on an arc (±40°) about half the time, scaled by its mobility. Below 25% it logs "too tired to keep its range" and stands;
  - the blade (stamina ≥ 30%), outside its reach + 0.5 m, closes 0.8–2 m, up to 25° off the line, at 2.2–3.6 m/s by aggression. It never steps inside its reach: committing stays the stalk-and-commit rule (`considerPress`).
- **`spacingFrame` (main.ts) replaces `keepRangeFrame`.** It runs in both turns, but never for a fighter that is acting, reeling, answering a blow, kneeling, rolling or in the opponent brain's own turn. The archer only moves with its bow lowered, since drawing plants its feet. The player's fighter moves while the player chooses, unless they are holding a draw or a strike. The stances still apply (Keep range, Stalk). An archer's retreat may still be run down (`considerPress`).
- **Forward dodge through arrows.** An athletic blade (the `jumpTier` "athletic" build at its current stamina, and stamina ≥ 40%) angles its side step out of a shot 15–35° toward the archer, more the more aggressive it is (`FORWARD_DODGE`). No melee forward-roll clip exists (the only travelling forward roll is the longbow's `longbow-dive-forward`), so a real roll through arrows would need a baked clip.
- **Measured** (2 duels, bow defend, seeds 1067585192 and 458270384, the first ~15 s of game time):
  - archer: 3 and 2 retreats, 2.0–2.4 m in about 1.0–1.1 s, at blade distances of 1.1–2.8 m;
  - blade: 2 "closes the gap" steps in each duel (1.4–1.6 m), plus its commits;
  - idle stretches over 0.8 s per fighter: 1.1 s (archer) and 1.4 s (blade) in duel 1; 1.1 s (archer) in duel 2;
  - 0 errors.
- **Not seen:** the forward dodge (both opponents were a tank, not athletic); a hero blade against an enemy archer; a whole fight's idle share.

### Dodging in stride; the automatic shots (16 Dec)

Owner: the dodge window already feels tight, so the melee dodge clearance stays at 180 ms. A fighter charging with intent to strike should dodge an arrow without halting: the dodge is blended and layered on the run. An arrow at the head: only the head and upper body slip. Quick draw stays automatic and quick. The recovery shot is automatic, costs no stamina or Energy, and needs range and a steady stance to land.
- **Stride dodge (`STRIDE_DODGE` in main.ts).** It applies when a fighter running at 1.5 m/s or more (a charge, a closing step) dodges an arrow. The same rule holds for both fighters.
  - **Head or neck:** the upper body slips 28 deg (`REFLEX_SLIP`) and the run goes on.
  - **Lower:** a 0.55 m side step (× its dodge distance) over 240 ms, fast out. Its ground is laid over the run, and the movement controller shifts the rest of the run's path with it. The body leans 12 deg into the step. No dodge clip plays: the run's clip stays.
  - An athletic blade's step is still angled toward the archer (`FORWARD_DODGE`).
  - The charge is not broken while that defence lasts, so it still strikes as it arrives.
  - For the speed invariant, a stride dodge counts as running (limit 7 m/s, not a standing dodge's 5): the step added to the run reached 5.5 m/s.
  - No melee forward-roll clip exists yet (the only travelling forward roll is the longbow's `longbow-dive-forward`), so a roll through arrows needs a baked clip.
- **Recovery shot (catalog).** New optional fields on an attack:
  - `staminaFree: true`: no stamina for the shot (`staminaFrame`). Its Energy cost was already 0, and it still gives 2 back.
  - `steadiness: 2`: its stray from a blade's pressure and from shooting on the move is doubled (`prepareShot`; the log says "needs a steady stance").
  - The deck's card says so.
- **Measured** (1 duel, bow defend, seed 1067585192, the same moment in three builds):
  - before: the arrow at 7.6 s broke the blade's charge ("its charge is broken (defending)");
  - after: "steps out of a shot at its torso in its stride: 0.55 m aside in 240 ms … the run goes on", and the blade struck as it arrived 617 ms later;
  - that arrow still hit (dodge partial or good, 8 damage). The dodge was pressed 29 ms before impact, when the step had covered only part of its 0.55 m;
  - 0 errors or invariant breaches.
- **Not seen in a duel:** a head-shot slip in stride; a recovery shot's stamina (the duel's choices took none in the final run; it is covered by a unit test); the recovery shot's doubled stray landing or missing.

### Owner logs after 4fe0044: the archer stood still, the roll jumped, slow blows (16 Dec)

Two logs: 280 s against a sword and shield, 88 s against a mace.
- **The archer stood still at the arena's edge.**
  - Measured: it stood 5.9 s (at 9.9 s) and 19 s (at 105.7 s) while the blade edged in and closed to 1.5 m. Both times it was at about 11 m from the centre: (-10.5, 3.26) and (-4.62, 9.72). Every way back had no room, so `spacingFrame` silently did nothing.
  - Fix: when cornered, it slips out along the edge or past the blade (`escapePlan`), logged "cornered at the edge, slips out along it".
  - Over a whole fight the archer stood idle for more than 1.5 s in 18 stretches (85 s) of the 280 s fight and 3 stretches (14 s) of the 88 s fight. The rest of the time was its choice or its turn.
- **The roll "jumps to a kneel, the wrong way".**
  - The roll is trimmed to fit its distance by starting the dive clip late: from 0.68 s (`LAB_ROLL_TRIM.maxStartSeconds` 0.7), where the body is already low and rolling. The dive never showed.
  - It also carried on straight back, a forward dive turning the body's back on the blade.
  - Fix:
    - the clip starts by 0.25 s, before the body leaves the ground;
    - the roll covers the clip's own travel from there (past the dodge's 4.5 m share if need be), or does not roll where there is no room (logged "no room to roll");
    - its way turns at most 110° from facing the blade (`ROLL_MAX_TURN_DEG`): back and across, its lean's side, or the side with more room.
- **Melee slow while attacking.**
  - Every close-in run into a blow in the logs moved at 0.59–0.70 m/s: a short gap spread over the whole windup, or over the fallback approach time when the swing starts at once (which also dropped the lunge).
  - Fix: `MIN_CLOSE_SPEED` 2.5 m/s (`planStrikeWarp`): it arrives sooner and stands set to swing, never faster than the 4.8 m/s average. The quick-swing case keeps its lunge.
- **Measured** (1 duel, bow defend, seed 1067585192, the first ~15 s of game time):
  - close-in runs of 0.44 m in 177 ms and 0.80 m in 166 ms;
  - a roll at 110° from facing the blade, 3.02 m in 1243 ms, its clip from 0.25 s;
  - the stride dodge as before;
  - 0 errors.
- **Not seen:** the cornered slip-out (the duel's archer never reached the edge); "no room to roll".
- **Separately:** the full unit suite passes (226 files, 1320 tests). Its 4 "unhandled errors" were vitest worker timeouts under load, not test failures.

### Owner log after cc2689a: the archer frozen in the blade's turn, the snail blade (16 Dec)

Log (60 s, greatsword; the player never shot, so it shows the archer's instinct alone).
- **The archer never backed off in the blade's turn.**
  - Its last back-step ended at about 12.5 s, as the blade's turn began. A fighter settles to "ready" only between turns, so it stayed "moving", and `spacingFrame` moved only a "ready" fighter.
  - It stood through the blade's whole approach (12.5–14.3 s) and was hit at 1.0 m.
  - Fix: a fighter that is "moving" in state but standing still is free to reposition.
- **The blade "like a snail".**
  - Its turn's chase is a chain of `closingRun` calls. Each planned its run from rest (`{start: 0}`) whatever the body's speed, so the body braked at every link. The last 0.86 m, asked for in 179 ms, took 655 ms.
  - The close-in carried speed only from a run-up handed over within 200 ms.
  - The stalk's cautious edge-in went at 0.35 of its run: 1.5 m/s.
  - Fix:
    - each closing run starts from the body's current pace;
    - the close-in carries the body's actual pace (above 0.8 m/s);
    - the edge-in goes at 0.5 + 0.25 × aggression of its run (`PURSUIT.edge.eagerShare`): about 2.6 m/s for this opponent.
- **Measured** (1 duel, bow defend, seed 1067585192, the first ~15 s of game time):
  - in the blade's turn (14.9 s) the archer backed off 2.19 m with the blade at 2.24 m;
  - the blade carried 1.9 m/s into its swing (12.8 s);
  - 0 errors.
- **Not seen:** the faster edge-in (no edge-in in the first 15 s); the player idling a whole fight as in the owner's log.
- A short close-in from standing (0.44 m) still takes about 0.5 s. That is its body's acceleration limit (7.6 m/s²), not a plan.

### Owner's Combo and Death packs; rare dual wield (16 Dec)

The owner uploaded 10 Mixamo FBX clips (4 combos, 6 deaths) and asked for them on the mace, gada and axe, plus a rare dual-wield fighter: "most of the time ... sword and shield ... or one handed sword attacks and use dual wield animation as main ... sword and axe combo, two sword combo and 2 axe, two mace ... Not heavy weapon".

- **Sources and bake.**
  - The zips (`Combo_Pack.zip`, `Death_Pack.zip`) live on the `tmp/mixamo-sources` branch, like the other packs.
  - Catalogued in `scripts/catalog-c66-mixamo-packs.py`: combos are attacks and deaths are reactions, all one-shot. Only the two new packs were appended to `mixamo-packs-v1.json`, so existing ids keep their numbers.
  - Baked into `mixamo-packs/combo/` and `mixamo-packs/death/` (retarget residual about 3e-6°). 272 clips in all then; 310 since 25 Dec, when the last 14 worth having came in (struck at a run in the back, side or head and staggering on 4–6 m, taking and leaving cover, sneaking). Library only: no fighter uses those 14 yet.
  - Studio chips "Combo" and "Death". The twin-weapon combo is labelled "Combo · twin weapons", because "dual" trips the vendor-name label filter.
- **Combo blows**, measured on the source: the weapon hand's speed peaks with the hand in front of the hips, 60 Hz.

  | Clip | Blows (s) | Played for |
  |---|---|---|
  | One-hand club | 0.65, 1.30, 2.22 (a fourth at 2.73 is cut: the clip plays to 2.5 s) | mace, hand axe (one-handed) |
  | Twin weapons | left 0.73, right 1.15, both 1.78 | dual wield (its main combination) |
  | Two-hand sword | 0.63, 1.27, 2.20 | greatsword |
  | Two-hand club | 1.45, 2.82, 3.90 | gada, battle axe, war hammer |

- **The combo move.**
  - `rakshasa_combo` is a three-hit flurry: each blow is its own contact, defendable at its own marker (damage 8 × .8/.9/1.3, 3 energy; it ends the turn).
  - The hits land as the clip's blows do, never later than the authored 1500/2850/3950 ms (`fairHitOffsets`).
  - A flurry now prefers a clip with exactly one blow per hit.
  - `LabMotionSource.props` keeps each combo to its weapons (`labMotionPool(family, motion, prop)`, `LabMoveStyle` keyed by prop).
- **Dual wield.**
  - `LabMeleeLook.offhand`: a second light weapon (sword, hand axe or mace) in the left hand, never with a shield.
  - A fighter rolled with a light one-handed weapon and no shield takes a second one at `LAB_DUAL_WIELD.chance` (.35). This uses its own random stream, so every other part of a seed's opponent is unchanged.
  - Measured over seeds 1–2000: 140 of 2000 opponents (7%), or 140 of the 1683 that carry a melee weapon (8%).
  - The new family "dual" uses the one-handed set for plain moves, and the twin-weapons combo leads its flurries.
  - The left weapon is fitted with `StudioMeleePropPreview(..., "left")`, its fist closed by the grip, and the right weapon is held one-handed. The HUD names both weapons ("Rakshasa Sword + Hand Axe").
- **Deaths by the killing blow** (`labDeathFor`, data in `LAB_DEATHS`):
  - from behind: `death-from-the-back`, or `death-from-back-headshot` for a blow to the head or neck;
  - from the front:
    - a heavy blow: `death-flying-back`;
    - torso: `death-falling-forward`, folding over the wound;
    - head or limbs: `death-falling-back`;
  - from the side, or with no blow given: the fighter's own death, as before.
  - The log names the death chosen.
  - `death-crouching-headshot-front` is baked but not used yet; it needs a kneel state to start from.
- **Checked:**
  - type check;
  - unit tests: `lab-combos-deaths` (new, 11), `lab-skinned-warrior` (157), `animation-catalog`, `animation-c66-mixamo-packs`, `preview-encounter`, `enemy-patterns`, `enemy-fighting-styles`;
  - a Lab load of seed 55 (sword + hand axe): both weapons in hand and gripped, the HUD naming both, no clip or fit errors;
  - 2 duels (seeds 55 and 52, the first ~15 s each): 0 errors.
- **Not checked:**
  - no combo and no killing blow fell inside either duel's logged window, so these were not seen in a fight: a combo's swings against its hits, the deaths' falls and their travel near the arena edge, and the cut at 2.5 s blending on;
  - the reach of the left-hand blows: contact is still measured on the right-hand weapon.

### Owner log: softlock, every button grey (16 Dec)

- **What happened** (log, seed 1716670947, battle-axe tank):
  - The player's third swing had a 1691 ms recovery.
  - The turn came back to the player's choice at 16.53 s while that swing still recovered; it was done at 17.37 s.
  - The HUD drawn at 16.53 s disabled the stance buttons (`isPlayerDecision` is false while recovering). Nothing redrew the HUD when the recovery ended.
  - The player had 0 energy, so no attack was legal either. Every button stayed grey.
  - The rules were not stuck: a press at 23.3 s passed the decision gate and was refused only for energy.
- **Fix:** `decisionFrame` redraws the HUD whenever the player's choice opens or closes. With no attack the player can afford, it says a stance ends the turn. Its flag resets with every encounter.
- **Checked:** type check; `fight-reset` test.
- **Not checked:** the exact sequence was not replayed in a duel.

### Owner log: the archer unplayable against a blade (16 Dec)

Owner: "ranged unit should be hyper active and reactive, moving more distance due to bow being light weight"; "animations end mid frame"; "the initial version of dodge roll with shooting close to end of the frame while in roll was better".

- **Measured in the log** (71 s, player archer against a mace-and-shield fighter):
  - The player's arrows hit 0 of 10:
    - 3 missed because the aim point was fixed at the press, up to a second before the release; the target had moved 0.45–1.18 m by then;
    - 7 were dodged.
  - The archer's dodges against the blade: 7 presses, 6 refused as too late, at 35–123 ms before the blow.
    - A dodge had to come at least 180 ms before the blow (`evade.meleeClearanceTicks`), whatever the body carried.
    - Each refused press still played a duck, which the hit cut 43–123 ms in: the "mid frame" ends.
  - No roll in the whole fight: a roll came only after a perfect dodge.
  - The retreat was 1.3–1.5 m steps, each from standing to standing in about 850 ms, then a pause.
- **Changes** (the same rules for any archer, the player's or the opponent's):
  - **Light bow.** `EquipmentSpec.evadeClearanceShare`: with a bow in hand (`bow`, `rakshasa_bow`: .5) a dodge needs 90 ms of clearance before the blow, not 180.
  - **Roll.** Any clean dodge of a blade, good or perfect (`ESCAPE_ROLL.rollGrades`), rolls the archer out. It comes up drawing (`exit: "rise"`, the first version), not into the kneel.
  - **Retreat.**
    - Moves of 1.8–3.5 m (were 1–2.4) at up to 3.8 m/s (was 3).
    - Under threat it looks again 70% through a step (`chainAtShare`) and goes on into the next from the pace it has (`stepTo` speeds), with no stop between.
    - At ease, it still pauses.
  - **Aim** (`ARROW_AIM`): the arrow is aimed at the body where it is at the release, leading its velocity over the flight, at most 2.5 m from the point chosen at the press. A dodge already made against the shot is not tracked.
  - **Late press:** a dodge pressed within 200 ms of its blow is not shown; the hit answers alone.
- **Measured** (1 duel, archer vs blade, seed 1067585192, the first ~15 s):
  - retreat moves of 2.64–3.14 m;
  - a move chained 850 ms into a 1219 ms step (70%);
  - the shot at 9.2 s tracked 1.44 m and hit (8);
  - the shot at 3.25 s tracked 0.70 m and still missed by 0.28 m, because the blade began a charge during the 83 ms flight;
  - 0 errors.
- **Not checked:** the roll on a good dodge, its rise with the draw, and the late-press rule were not reached in the duel's window.
- **Unit tests:** `encounter`, `melee-execution`, `preview-encounter` (now with the bow's 90 ms clearance) and `spacing-brain` (+2).

### Archer spacing test (16 Dec, after 32dd4c8)

CI failed the R0 check "settling toward the 7 m band": the archer, with its longer steps, ended at 7.98 m. The owner kept that range ("7.8 still low… keep as it is for now"). The archer's spacing is unchanged. The check now asserts that the archer keeps its range (the gap never closes below min(start, 6 m) − 0.3 m), not that it holds to a 7 m band.

CI on 2d78e37: R0 passed. The hero-sword check missed contact (closest 2.06 m; earlier 2.01 m on 014af01) within its 8 s real-time recording. The recording is now 12 s, because the run in is longer now that the archer keeps a wider range.

## Phase 6d — stages C and D: transitions and death (owner, 17 Dec)

### Stage C: transitions

- **Legs settle on a stop** (`LabLocomotion`, `LOCOMOTION_SETTLE`). Before, the walk faded to the idle the moment the body stopped, mid-stride, and both feet glided to the idle's stance. Now the step in progress finishes onto the next foot contact (the left foot's at phase 0, the right's at 0.5) while the walk eases out (at most 0.35 s; a step that would take longer at its pace is quickened, never past the rate cap). The foot lock holds the planted foot meanwhile (`travelling` includes the settle). Moving again mid-settle carries on walking.
- **A run's cadence may quicken further** (`LOCOMOTION_RATE.runMax` 1.75, was 1.45 for every gait). Measured: the archer backs off at up to 3.26 m/s on a back run authored at 2.03 m/s on its body, so the 1.45 cap showed 2.94 m/s and its planted feet skated. The cap goes from 1.45 to 1.75 with the blend's run share.
- **The idle foot slide** (`STANDING_FOOT_LOCK` in `LabFootLock`). While a fighter stands with no clip of its own on the legs (the idle, the guard, the standing draw), its planted feet are held too. Turning on the spot, a guard, a breath or a blend settling no longer drags them. A held foot the pose pulls more than 8 cm away takes a short step to where the pose has it (lifted 5 cm, 0.2 s, one foot at a time) instead of gliding. `?poseLayersOff=standlock` turns it off.
- **Legs into the idle** (`POSE_LAYER_CONFIG.inertia.legsIntoIdle`). Into the idle the legs settle over 0.18 s instead of 0.06 s (the short legs blend was there to limit glide; the standing lock now holds the feet).
- **Longbow aim walk** (`LAB_AIM_WALK`). Walking with a held draw, the longbow pack's four aim walks play on the whole body (legs, side-on hips and the drawn bow together), speed-matched and phase-synced like the locomotion (the same blend space and measurement, `measureSet`), in place of the overdraw layered over a walk. Faster than the aim walks can show (their fastest pace × 1.45, plus 0.5 m/s) the layered hold comes back. The bow keeps the overdraw's nocked draw (both are baked drawn, nock at 0). `?poseLayersOff=aimwalk`.
- **Longbow recoil** (`LAB_AIM_RECOIL`). A shot loosed out of a held aim plays the pack's own recoil (`longbow-aim-recoil`, release at 0.15 s) from the overdraw's pose, its first frame held until its marker lands on the release cue (`labHeldReleaseWarp`), instead of going back through the quiver draw's last frame into its release. `?poseLayersOff=recoil`.
- **The roll shot** (owner, 16 Dec: "the initial version of dodge roll with shooting close to end of the frame while in roll was better"). An archer whose opening waits for its roll starts drawing at the roll's lowest point (`LAB_ESCAPE_ROLL_DRAW_SECONDS`: 0.90 s into `longbow-dive-forward`), not once back on its feet (1.233 s). The draw comes in on the upper body while it tumbles and is full on the upper body by the rise. At the roll's 1.3 rate that readies the bow about 560 ms before the roll ends (was 306 ms), so with a 583 ms draw the shot can loose as the roll ends rather than about 0.4 s after it.

### Stage D: death

- **The grip opens and the weapons fall** (`LabPropPhysics`, `LAB_DEATH_PHYSICS`). At 30% of the death clip, or when the pelvis comes within 0.32 m of the floor or the chest within 0.34 m if sooner, the weapons in hand (the bow, the melee weapon, a second one) let go. The fingers stop closing on them. Each falls as a rigid body with its own mass (`BODY_IMPACT` weights, a bow 0.9 kg), a box inertia from its size and the hand's speed and spin at the moment it let go (capped: a frame hitch is not a throw). It touches the floor at its box's corners (impulses with restitution 0.22 and friction 0.6), and comes to rest once visibly still for 0.35 s. A strapped shield stays on the arm.
- **The weapon rests flat, never balanced on an edge.** It touches the floor at its own mesh's outermost points (`localPoints`: 26 directions, plus the widest points along its length every 8 cm; only visible meshes), not its box. Resting spin damping applies, and it may sleep, only while its centre of mass stands over its contacts (`standsOn`). Damping can therefore never hold a slow topple off an edge. It sleeps once visibly still (centre within 3 mm, turn within 1°) for 0.35 s; contact impulses flicker its speeds on a prop that stays put, so speeds are left out.
- **The death clip plays out whole; the ragdoll only settles its last pose** (owner, 17 Dec: "use ragdoll only for slight adjustment after death animation plays. I don't want unnatural deformity"; `LAB_DEATH_PHYSICS.ragdollAfterClip`, `LabRagdoll`). At the clip's end it hands over to a particle ragdoll (a particle per joint, the bones as distance constraints, the pelvis and chest as rigid blocks, fold limits, the floor with friction). The ragdoll holds the clip's last frame:
  - **Pose match.** Each bone is pulled, a share of the way per constraint pass (0.2), toward its direction in the clip's last frame, measured in the frame of the block it hangs from (pelvis or chest). The pull is shared by both ends of the bone, so it never pushes the body as a whole.
  - **Contacts as authored.** Every joint the last frame has within 0.35 m of the floor rests at exactly that height: on its skin, a quiver or a shield, as the clip lies. The body neither sinks nor fights the pose. Raised joints (a knee up) keep their radius and are held by the pose match.
  - **Fault fallback.** If the pelvis ever moves more than 0.35 m from where the clip left it, the body returns to the clip's last frame and stays there. A fault can never show as deformity.
  - Its first step lifts a body that starts partly in the floor out of it whole.
  - Limb bones turn by the least rotation toward their child particle; the pelvis and chest turn with their blocks; hands, feet, head and fingers keep their pose. It freezes once still for 0.6 s.
- **Guards, without a clip pose only.** When no last frame is given (tests, a missing clip), the chest's twist against the pelvis (±30° from the rest pose) and the knees (never more than 8° past straight; a reading 60° past in one step is a misread bend side, not held) are guarded. Corrections never add speed (`shift`). With a clip pose they are off, because guards measured from the bind pose fought authored poses: batch 1 below.
- **Every fight starts clean.** `resetFight` ends a death: the pelvis bone goes back, the pose blend forgets the limp body, and the props go back in hand.
- The death clips are still chosen by the blow's direction, force and region (`labDeathFor`).

### Measured (17 Dec, dev server, `lab-step=60`)

**Stage C (no input, 20–40 s runs).**
- Idle foot slide, seed 13: hero 3.6% → 0% (0.012 m), opponent 3.4% → 0% (0.010 m).
- Seed 11: 0.8% / 0.1%.
- Settles of 0.30–0.35 s; one to three standing steps per run.
- The aim walk plays with a held draw, and the recoil plays after held draws (release marker at clip 0.150–0.157 s).

**Roll shot, seed 13.** The roll began at 9.433 s and lasted 1243 ms; the draw began at 10.033 s, 600 ms in, at its lowest point.
- In that run the dive ended 1.00 m from the swordsman, so the counter was refused (`too_close`, "TOO CLOSE TO DRAW").
- The risen draw then held in overdraw through the enemy's turn and eased after 4.0 s.
- Cause (the log's own line: "rolls clear after the perfect dodge: 7 deg from facing the blade, 3.02 m … 1.14 m from the opponent"): the roll keeps the way its dodge chose at the dodge's start; the dodge carried the archer 1.97 m past the blade, so that way then pointed at the swordsman. The 6c cap only limited turning away (at most 110° from facing the threat), never toward it.
- **Fixed (owner, 17 Dec: "fix the roll too"):** `capRollTurn` turns the roll at least `ROLL_MIN_TURN_DEG` (90°, across) from facing its threat, on the dodge's side unless the other has more room. The 110° cap stays.
- Re-measured, seed 13, one 60 s run: 4 rolls at 110°, 110°, 90° (turned by the new floor) and 110° from facing the blade, ending 4.55, 4.24, 3.81 and 4.45 m from the swordsman (was 1.14 m); no counter refused. Not checked: the risen counter shot after a roll (the harness's tap did not land in that run).

**Stage D: the 14-duel test.** Seeds 11–17, each with the opponent dying and with the archer dying; five batches, each fixing what the last one found.

| Batch | Change | Result |
|---|---|---|
| 1 | Hand-over at the clip's end, pose match, rest-pose guards | 3 of 13 deaths blew up (pelvis thrown 5–57 m; guard fixes of 60–150°); 8 not asleep at the end |
| 2 | Guards off with a clip pose; the 0.35 m fault fallback | No blow-ups; 1 fault (fell back to the clip pose); pelvis drop 4–15 cm, creep up to 21 cm, 6 not asleep |
| 3 | Joint radii capped at their clip height | Unchanged (the joints were not in the floor: they sank onto it) |
| 4 | Joints within 0.35 m of the floor rest at their clip height | 13 of 13: drop ≤ 1 mm, creep ≤ 1 mm, all asleep, no faults, no errors; every dropped weapon flat (lowest point on the floor, tilt ≤ 4°); 4 of 7 swords still flagged awake while still |
| 5 | A prop sleeps on stillness alone | 13 of 13 as batch 4, and every dropped weapon asleep |

Seed 17's archer did not die within 22 s (batches 1–4) or 30 s (batch 5); the harness only lowers its health and waits. So 13 of the 14 duels ended in a death.

The archer's bow leaves the hand at 6.3–6.7 m/s and 8.3–9.3 rad/s when it falls back. That is the bow's tip end swinging with the fall, under the 6 m/s cap measured at the centre of mass, averaged over the last 0.1 s.

### 6d follow-up (18 Dec): the weapon drop and shadows

**Owner (18 Dec):** "during death animation the weapon prop doesn't fall off naturally, rather it kinda gets teleported or thrown away large distance … see how we lose grip naturally. Also our character model needs shadow." Then, on mobile: real-time light and shadow, no blob.

**The teleport, found and fixed.** A held prop's matrix is not in the root's frame when read mid-frame (`placeProps` brings it there at the frame's end). The drop read it as root-local, so the physics weapon began about 7 m from the hand (seed 11: the body at x 11.41, the hand at x 5.77) and showed there on its first frame. That frame, and the speed history, are now read from the prop's own world placement (`heldWorld`). Measured jump at the hand-over: 0 m (was 7.0 m).

**The loosening grip** (`LAB_DEATH_PHYSICS.drop`, `RigidProp.hold`/`release`). A dying hand's fingers go slack; they don't fling.
- From `gripOpensShare`, the weapon stays tied to the palm by a soft point joint (it catches up over `gripTau`, 0.03 s, times the grip's strength). Its turn follows the hand's at `twistRate` times the strength squared, so it pivots and hangs in the hand before it slips.
- The strength eases from 1 to 0 over `looseSeconds` (0.6 s).
- The fingers open when the hand comes within `handFloorMeters` (0.08 m) of the ground, when the weapon touches the ground, or when the grip has gone.
- Same rule for both fighters.

**Measured.**
- Unit test, a hand swinging at 4 m/s down to the ground: the weapon rests 0.77 m from the hand, against 1.82 m for the instant release at the swing's speed.
- Seed 11, the swordsman dying (one duel): the gada hung in the hand for 300 ms, was let go as it touched the ground at 0.32 m/s, and came to rest 0.45 m from the hand (0.42 m from where it was let go), flat (tilt 1°) and asleep.
- Not measured: the archer's bow drop. Only the opponent-death duel was run.

**Shadows** (`SHADOW_CONFIG` in `main.ts`).
- The fighters' bodies now cast shadows and take their own (they never did), and so do their weapons.
- Shadows are on in both settings: HIGH uses a 2048 map with soft filtering; MOBILE uses 1024 with plain filtering.
- The sun's shadow box follows the fight, 6 m either side of the fighters' midpoint plus 0.6 of their separation (at most 14 m), moved in whole texels so it doesn't shimmer. It used to cover the whole arena at 46 m.
- A device whose frames stay over 45 ms for 3 s in the fight, on either setting, drops to a 512 map with plain filtering, still with real shadows. Loading stalls don't count, and neither does a single stall over 250 ms.
- Why on either setting: CI's software renderer took 1.9 min over the Lab check with HIGH's soft 2048 map (1.5 min before shadows), and on the next run timed out at the first shot (59 s). Locally, on the same kind of renderer, the fallback fires 15 s in, once the fight is on screen. (It first fired at 4 s, during loading, before loading was excluded.)
- Checked by screenshots in both settings (software renderer). Not measured: frame rate on a phone.

### 7b.0 follow-up: the Lab quick check's bow shot (18 Dec)

CI's "Chromium targeted quick check" failed on 7f22d51, 1dad02b and 5afde09
in `e2e/lab-skinned-actors.spec.ts` ("C6.6 L1 and phase A"): the archer's
release was never seen. The Studio batch was not the cause. A local run
reproduced it, and the test held two outdated assumptions:

1. **The draw can be cut short.** The page log read "its draw is cut short:
   the blade took its opening first (the bow lowers, the arrow stays nocked)"
   about 1.8 s after the hold. That is the owner-approved 6c behaviour. The
   test's slow steps (the full-draw screenshot, the recorder) gave the
   stalking swordsman time to close in. Now, when the log shows a cut, the
   test waits for the hero's next chance and draws again (up to 3 draws).
2. **A long hold releases out of the held aim.** At about 4.5 fps the hold
   outlasted the quiver draw. The shot then played `longbow-aim-recoil`
   (6d stage C, `LAB_AIM_RECOIL`) in bow mode "drawn", never mode "release".
   The test now accepts either release path. Every other check is unchanged:
   the arrow is released, and the bow is held nocked at full draw until the
   release.

Why: per the dos and don'ts, a test that encodes an outdated design is
updated to the intended behaviour, not weakened. I made my first guess, the
idle charge, without measuring it, and it was wrong. I reverted it.

Measured: one local run of the test passed (2.1 min), after one failure that
showed the second point. CI is the next check.

### 7b.0: the Pose by hand action log (18 Dec)

Owner: "add logs which I can share with you if there are unintended results
... reset the log when we reset the whole pose."

What it records. There is one entry per action by hand:
- what was moved, and how: pointer, gizmo, viewport keys or panel;
- what was asked: the target point in metres, or the slider angle and the
  angle asked for when a limit held it;
- the solver's numbers: reach in mm, iterations, limits hit (the panel's
  sentence follows them);
- goals the action released;
- the hips, when they moved;
- every joint angle it changed, from → to, marked "(at min)" or
  "(at max)" at a limit.

Selections, gizmo mode and skin view changes are logged as one-line
entries. A copied or downloaded log starts with the page, browser and canvas
size. It ends with "Pose now": held goals and where, the hips, settings, skin
health, and every joint away from rest.

Decisions, with reasons:
- **One entry per continuous action.** Each drag or gizmo press is one entry.
  Repeated panel or key steps on the same thing within 1.5 s are one entry,
  showing the step count and the joints' change from start to end. Hundreds
  of per-frame lines would hide the one action that went wrong.
- **Joint changes per entry, largest first** (capped at 14, the rest
  counted). An unintended bend is traced by the action that caused it, not by
  diffing whole poses.
- **Plain text** to paste into a chat. Copy falls back to showing the log
  selected where the clipboard is blocked. Download saves a `.txt`.
- **Reset whole pose clears it** and starts a new log, as asked. "Reset joint"
  is logged as an action.
- **A bounded log.** It keeps the last 400 entries and says how many were
  dropped.
- **SRP.** `StudioPoseLog.ts` is pure data and text, with no DOM or three.js,
  and is unit-tested. The view records each command through one `act()`
  helper, so the panel hears once per action, after the log has it.

Measured (desktop Chromium, software GL, dev server):
- 6 hips nudges became one entry: feet 0.0 mm off; knees 52.8° and 51.8°.
- A hand drag became one entry (10 steps): 0.0 mm off, 22 iterations.
- 21 elbow slider steps became one entry, ending "140.0° (at max)".
- Copy, download and reset work; after the reset the log reads "Nothing
  done by hand yet", and the new log's header says why it started.
- No page errors. One nudge, logging included, took 12.0 ms (20-step average).

Tests: `tests/studio-pose-log.test.ts` has 6 tests: coalescing, new entries,
there-and-back changes, clear, the cap, and the text format.

Not checked: a screen reader on the log, the clipboard fallback in a real
insecure context, or phone layout.

### 7b.0 fix: the hips leave the planted feet, and the legs twist in (owner's log, 18 Dec)

The owner's log showed two moves: hips raised 35 cm by the gizmo (41
steps), then a 237-step drag. Afterwards both feet were 346 mm off the
floor, the knees were locked at their -4° limit, and hip rotation was -37°
(at its limit) and +35°, so the feet turned in. Two causes, both the
solver's:

1. **Nothing stopped the hips leaving held feet.** Hips Move clamped only
   to the ±35 cm box. Fix: each held ankle allows the hips a ball of its
   straight leg's reach (hip→knee + knee→ankle, × .998). The hips go to the
   point nearest the move where those balls meet (alternating projections),
   then back inside the box. This applies to drags, nudges and tilts. A
   standing body and HumanIK or Rigify hips behave the same way. The panel
   says "The hips stop where the planted legs are straight, N cm short...
   Release a foot to lift them further", and the log adds "hips held back
   N mm by the planted legs".
2. **A limb that can't reach crept its twist.** With the target out of
   reach, twisting the straight, slightly hyperextended leg really does bring
   the ankle a few mm closer. Each solve's "stay" pull anchored only to the
   last step, so the twist ratcheted toward its limit over repeated solves.
   Fixes:
   - an out-of-reach limb is pulled toward the shape it had when it last
     reached its target (kept per limb; cleared on reset and release);
   - the exact second pass is kept only if it reaches, or brings the target
     5 mm closer;
   - the exact pass has a light pull of its own (.002 per radian).

Measured. Real body in the browser (dev server, software GL), the owner's
path replayed through `moveHandle('hips')`:

| | hips | feet off | hip rotation L, R |
|---|---|---|---|
| old code | +35.0 cm | 347.2, 345.0 mm | -13.8°, 0.3° |
| new code | -0.3 cm (stopped) | 0.0, 0.0 mm | -0.4°, 0.0° |

Feet out of reach through the same path (the hips' limit set aside):
- the old code crept to -7.5°;
- the new code holds at -3.5°. That is a fixed compromise between reach
  and the anchor, and it does not grow with steps.

A gizmo drag up and back in the browser: the hips stopped, the feet stayed
at 0.0 mm, and the panel and log said so.

Unit tests:
- replay of the log: the hips stop (-0.1 cm), the feet stay planted, the
  twist stays under 5°, and the held-back amount is reported;
- the same path with the feet out of reach: twist 0.8°;
- the log's numbers for a held-back hips move.

I did not reproduce the full -37° the owner saw: my scripted path is not
their exact gizmo motion. Its cause (the ratchet) is fixed and measured.

Not built: rising onto the toes, so the hips cannot go up with both feet
planted. Not checked: a phone.

### 7b.0: the reverse foot, with roll and toe planting (owner, 18 Dec)

Owner: "build the reverse foot with roll and toe planting." This is the
industry's foot rig: Maya's and Rigify's reverse foot, and the roll in
Unity's and Unreal's foot IK.

**Shared module.** `characters/geometry/ReverseFoot.ts` is pure geometry
and has no Studio code, so the Lab's foot lock can use the same rules next
(the same rules for every fighter). A planted foot is a rigid sole with
three nested pivots: the heel (5 cm behind the ankle, on the ground), the
ball (the toe joint) and the toe tips (5 cm ahead of it). One Roll turns
it:
- below 0, on the heel: the toes lift;
- up to the ball limit, onto the ball: the heel lifts and the toes stay
  planted (toe planting);
- beyond that, up onto the toe tips.

The ball limit is min(35°, the toes' own backward bend: 26° here). The roll
range is -29° to +69°.

**In Pose by hand:**
- Feet start planted: position, sole and toes.
- The sole's orientation is a goal of the leg solve itself (weight .05 per
  radian against metres of reach). The hip's rotation keeps the foot's
  heading, and the ankle keeps the sole's pitch. This also fixes the foot
  twist from the owner's earlier log properly.
- The toes are then fitted to where the roll puts them.
- The foot rolls about the ankle's own flexion axis, laid level. First
  measured with a roll straight across the foot: the ball slid 11.2 mm and
  the toes turned 1.2° at a 25° roll. The real body's feet toe out 9.8°, so
  a roll across the foot asked the ankle for an inversion it doesn't have.
  Raising the sole's weight only traded reach for angle (at .4: 13 mm short).
  Rolled about the ankle's axis: ball 0.0 mm, toes 0.0°, reach 0.0 mm.
- Panel: a Foot section for a selected ankle, foot, toe, foot control or
  knee direction, with:
  - "Keep the sole and toes planted";
  - a Roll slider (heel → flat → toes), reading "25°, heel up, toes
    planted" and so on, with a matching aria-valuetext;
  - "Flat on the ground".

  The held list says each foot's state. The log records roll, flatten,
  plant sole and free sole.
- Turning the ankle or toes by hand frees that sole (released "foot_left
  sole"); its position stays held.
- Calf raise: the hips remember the height last asked for. Rolling up onto
  the toes lets held-back hips rise toward it (unit: hips -0.1 → 8.0 cm on
  the balls).

**Measured** on the real body in the browser (dev server, software GL):
- roll 25°: heel up, ankle up 72 mm, ball 0.0 mm, toes 0.0°, reach 0.0 mm;
- roll to 69°: on the tips, ball up 37 mm, reach 1.9 mm, ankle at its
  plantarflexion limit (the panel says so);
- Flat: back to 0.0°;
- hips down 10 cm: sole and toes held to 0.7°, ankles 26° (limit 30°);
- no page errors.

Unit (`tests/reverse-foot.test.ts`, 10 tests):
- the pivots' geometry;
- hips -8 cm: sole 0.0° (it pitched 23.8° with position-only feet);
- hips -15 cm: the ankle stops at its 30° limit and the foot tips 4.0°, as
  a body's would;
- the ball roll keeps the toes planted;
- tips and heel;
- calf raise;
- the ankle slider frees the sole;
- 7.3 ms per hips step with two planted feet.

**Found, not fixed (owner's call): the knee does not track over the foot.**
With the sole planted, the knee sits inside the foot's line: 10.3° on the
ball, 22.7° on the tips, 7.8° in a 10 cm squat. The cause is measured. The
FK's ankle flexion axis is square to the body, not the foot: it is 9.8° off
the foot's line, which is exactly the toe-out. A real ankle's axis turns out
with the foot, so the knee travels over the toes. A knee rule here would
fight the sole. The fix is to the FK's ankle calibration, which the Lab's
poses share, so it waits for the owner.

Not built: Bank (the ankle has no inversion or eversion), ground slopes,
and moving the Lab's foot lock onto this module (next).

### 7b.0: the full standard foot set (owner, 18 Dec: "all the standard applicable IK for foot, toe or feet")

The standard reverse-foot and foot-IK set, and where each stands:

| Standard control | Status | Where |
|---|---|---|
| Foot goal with position and orientation (sole held) | built (last batch) | leg solve |
| Roll: heel, ball, toe tips | built (last batch) | `poseFoot` |
| Toe planting (toes stay down as the heel lifts) | built (last batch) | toe fit |
| Bank onto the inner or outer edge | **built** | `poseFoot`, ankle inversion |
| Swivel on the heel, ball or toe tips | **built** | `poseFoot` |
| Toes on their own (lift, curl, tap) | **built** | `poseFoot`, toe fit |
| Floor: a planted foot never goes below the ground | **built** | `movePlantedFoot` |
| Knee direction (pole) | built earlier; soft with a planted sole | leg solve |
| Hips held by planted legs; rising with a roll (calf raise) | built | `withinLegs` |
| Foot locking while walking | built (R1, Lab); moves onto this module next | `LabFootLock` |
| Ground slope alignment, pelvis drop to the lower foot | not applicable yet: the Studio and the Lab are flat | — |
| Soft IK (easing near full reach) | not applicable to posing; a playback tool for the Lab | — |

**FK change (shared).** The ankle and toe hinges now follow the foot, not
the body. The real body's feet toe out 9.8°, and the hinge was exactly
that far off the foot. The ankle gains subtalar inversion (+26°) and
eversion (-15°) about the foot's long axis (AAOS, whole foot: 35° and 15°).
Signs keep the old body pitch, so every existing pose keeps its sense. The
spike's foot points along +Z, so its values are unchanged. Clip playback
(`applyRestDeltas`) does not use these freedoms. The leg solve now uses
ankle inversion too.

Checks:
- all 55 FK-dependent unit test files pass (271 tests);
- Bank's edges and Swivel's "out" are found from the body's midline, so
  positive Swivel is "toes out" on either foot.

**Measured** on the real body in the browser (dev server, software GL):
- Roll 25°: ball 0.0 mm, toes 0.0°, reach 0.0 mm. Roll 69°: on the tips,
  1.5 mm, ankle at its limit.
- Hips down 10 cm: sole and toes held to 0.0° (0.7° before inversion
  existed).
- Bank 12° onto the outer edge: reach 0.0 mm, ankle inversion 8.1°.
- Swivel 15° out on the ball: ball 0.0 mm, toe-out exactly 15.0°.
- Toes lifted 20°: ankle 0.0 mm.
- Foot pushed 10 cm into the floor: ankle 0.0 mm lower.
- A knee direction target 24 cm out with a planted sole: the knee moves
  27.8 mm and the sole gives 7.4° (86 mm with position-only feet).
- No page errors.

Unit tests: 15 in `tests/reverse-foot.test.ts`.

**Tried and reverted: "knee follows the foot".** The knee sits 6.6-8.5°
inside the foot's line (22° on the tips, where the knee's offset is small).
The new ankle hinge moved it only from 10.3° to 8.5°. A default knee
direction along the foot moved the knee nothing (8.8°) and cost the sole
2.3° and 10 mm at the ball. Reason: with the sole planted, the leg's six
freedoms (hip 3, knee 1, ankle 2) meet exactly six constraints, so the
knee's direction is set by where the hips are. The remaining offset equals
the 9.8° toe-out: knees forward over slightly toed-out feet, the ordinary
stance. A real knee tracks out over the toes in a deep squat through tibial
rotation, which exists only once the knee is bent and which our knee does
not model. That would be an FK addition (rotation range growing with
flexion); it is left for the owner to decide.

UI: the Foot section has Roll, Bank, Swivel (with a Heel / Ball / Toes
pivot) and Toes, all labelled. Each reads in words and has a matching
aria-valuetext. Each slider's zero label sits at its zero. "Flat on the
ground" resets all four. The log names each action.

Not checked: a phone, touch, or a screen reader on the new controls.

## 7b.0 batch: the deep squat's heel lift and the shin's twist (owner, 18 Dec)

**The owner's report.** In a deep squat (hips dragged to (6.4, −35.0, −5.4)
cm, both ankles at their 29.8° dorsiflexion limit) the toes went into the
floor.

**Cause.** An implementation gap, not a user error. The planted sole was a
soft goal. Once the ankle ran out of bend, the leg solver traded the sole
for the ankle's position, and the foot pitched about the ankle, forefoot
down. Replayed on the test body: the ball went 59.9 mm into the floor.

**Fix 1: automatic heel lift.** If the ankle's flexion is at its
dorsiflexion limit and the sole is still more than 0.005 rad off, the foot
rolls onto its ball by the missing angle, and the leg is solved again (up
to 5 passes). The lift is kept per foot as a warm start. It comes back down
by the ankle's spare bend as the hips rise, and plant, release and reset
clear it. It adds to the owner's own roll. This is what a body does: the
heels rise in a deep squat once the ankles are at full bend. The panel says
so in words ("heel lifted 19° on its own (the ankle is at full bend), toes
planted"), as do the hips' result sentence, the held list and the pose log
("heel lifted on its own: foot_left 18.7°").

**Fix 2: the shin's twist.** The knee gains a "rotation" freedom about the
shin. + turns the shin out on both sides. Its range is 0 straight, growing
linearly to 34° out and 26° in at 90° of bend (`KNEE_TWIST`,
`kneeTwistLimit`). The FK clamps it by the current bend, and the leg solver
stores it clamped.

**Retried with the twist: knee follows the foot.** A planted foot with no
knee target of its own now gets a soft knee direction along the foot, at a
quarter of a direction target's weight (`foot.kneeFollowScale` .25). At
full weight it cost the ball 2.6 mm in the squat; at a quarter, 0.6-0.9 mm.

**Measured** on the real body in the browser (the owner's squat replayed,
hips (6.4, −35.0, −5.4) cm):

| | knee off the foot, L / R | ball moved, L / R | heel lift, L / R |
|---|---|---|---|
| before (no heel lift) | n/a | toes into the floor (test body: −59.9 mm) | n/a |
| heel lift, no knee follow | −9.3° / 16.9° | 0.0 / 0.0 mm | 17.7° / 15.3° |
| heel lift + knee follow (kept) | 0.0° / 1.1° | 0.6 / 0.9 mm (0.4 / 0.8 mm down) | 18.7° / 19.4° |

The other foot controls on the real body (the foot script), with the
knee's offset from the foot before → after:
- roll 25° on the ball: −8.5° → −1.1° (ball 0.8 mm, toes 0.2°);
- 69° on the tips: −22.3° → −1.7°;
- hips 10 cm down: −6.6° → −1.4° (sole 0.2°).

Bank, swivel, toes and the floor clamp are unchanged (inversion 13.3°,
swivel 15.0° with ball 0.0 mm, toes 20.0°, floor 0.0 mm). No page errors.

Unit tests (`tests/reverse-foot.test.ts`, now 18):
- the squat replay: ball 0.0 mm, toes 0.0°, heel 17.4° on the test body;
  without the lift −59.9 mm;
- the lift coming down and being cleared;
- the twist's coupled limit and its outward sign on both sides.

Not checked: a phone, touch, or a screen reader on the new wording.

## 7b.0 audit: Pose by hand, optimised and cleaned (owner, 18 Dec)

The owner asked for a full audit of the new IK and FK posing: bloat,
workflow, SOLID and DRY.

**Speed.** Measured in the browser on the real body (software GL; the
Studio's corrective shapes included), per step, before → after:

| Step | Before | After |
|---|---|---|
| Hips | 35-43 ms | 7.5-7.7 ms |
| Deep squat | 48-65 ms | 5.2-7.2 ms |
| Hand | 30-41 ms | 15-20 ms |
| Foot roll | 23 ms | 2.6-3.4 ms |

Three causes:

1. **The fits ran to their iteration cap.** The "stay near" pull keeps a
   fit's cost above zero, so the solver's stop (cost < 1e-9 or 7 stalls)
   never came: every fit ran all 28 iterations for micrometre gains.
   - `fitConstrainedIK` takes an opt-in `minGain`: it stops once a step
     lowers the cost by less than that.
   - The default is 0 (off), so the grips and combat are unchanged: with
     `minGain` 0 the fit is identical (unit-tested).
   - Pose by hand uses 1e-9 (about 30 micrometres of reach). Full-body FK
     evaluations per hips step on the test body: 566 → 202, reach still
     0.0 mm.
2. **A solve that nothing had changed ran again.** Every action re-solved
   every held goal: a hand step re-solved both planted feet. Each solve now
   records its inputs (the values of the joints above it and of its own
   chain, the hips, its goal) and the values it left. If none of these
   changed, its result stands.
   - This is exact: a re-solve with nothing moved leaves the pose
     identical (unit-tested).
   - It costs 6-7 FK evaluations instead of 100-250.
3. **The hips and the foot controls solved twice.** `setBody` and `setFoot`
   ran the full-body pass, then the view ran it again for the result
   sentence. The pose now keeps its last pass (`lastSolve`, and the setters
   return it).

**Correctness.**
- The knee's twist range was shown and set as a fixed −26° to +34°, while
  the FK allows none with a straight knee: the slider moved and the leg did
  not. One `rangeOf` now gives every freedom's range as it is now. It is
  used by the panel's slider (0 to 0 straight, −26° to 34° at 90°: checked
  in the browser), by `set()`, by every fit's stored values, and by the
  "at a limit" reports.
- The leg solve recorded its unclamped values as the last shape that
  reached, and its limits from them; it now records the stored (clamped)
  ones.

**SOLID.**
- The skin views (weights, health, deformation; pure functions) moved out
  of the pose module into `StudioSkinCheck.ts`, with their config.
- The result types (`RigResult`, `RigFoot`, `RigSolveAll`) live in the
  model. The pose log (pure data) no longer imports from the view, which
  removes a view ↔ log dependency loop.

**DRY.** Copied code now has one home:
- pose module: the trial pose (×4 → `poseWith`), reading and storing a
  fit's values (×4 → `valuesOf` / `store`), a joint's freedoms as solver
  channels (×3 → `channels`), the rotation error (the gizmo had its own
  copy), the hips placement (`setBody` and `setFoot` → `placeHips`),
  forgetting a sole (×3 → `unplant`), the clavicle follow check (×2);
- "which limit is it at" (pose, view and panel → `limitSide` and
  `RigFreedomView.limit`);
- view: the handle kind (×5 → `handleKind` and `heldAt`), the screen
  projection (×2) and the pointer ray (×2);
- the foot's one-line description (view ×2 → the log's `poseFootText`);
- the feet list (×3 → `RIG_FEET`) and the pivot type (×2 → `RollPivot`);
- a duplicated vector in `plantFoot`.

**Cached.** `joint()` (it searched the graph on every call), the roles,
`limbFreedoms()` (it rebuilt channels and mirror signs on every solve and
every release check), and each joint's ancestors.

**Bloat removed.**
- The panel's `wasDragging` (written, never read, kept alive by
  `void wasDragging`).
- The skin health list, rebuilt on every render: now built once.
- An unused import.
- The heel lift's `max(roll,0)+lift+min(roll,0)`, which is `roll+lift`.

**Checked.**
- Type check clean.
- New unit tests: the twist range in the view and in `set()`; a settled
  re-solve exact at 7 FK evaluations; moving a hand leaves the feet's
  values untouched; the solver's early stop.
- Browser replays on the real body give the same results as before the
  audit:
  - the owner's −35 cm squat: ball 0.7 and 0.9 mm, knee 0.1° and 0.4° off
    the foot, heel 18.8° and 19.5°;
  - roll, tips, flat, bank, swivel, toes and the floor as before (bank
    inversion 12.8° against 13.3°: the soft sole term settles within 0.5°);
  - no page errors.

**Not changed, on purpose.**
- `RigCheckPose` is still one class (about 600 lines): it owns one pose
  and its goals. Splitting the foot or the solves into separate classes
  would make them share its private state through a wider interface
  without removing any code.
- Two unused imports in `StudioArchery` and `StudioBowContact` are outside
  this work and were left alone.

Not checked: a phone, touch, or a screen reader.

## 7b.0: the Lab's foot lock on the shared reverse foot (owner, 18 Dec)

The Lab's foot lock (`LabFootLock`) had its own foot.
- It held either the skeleton's "foot" joint, which it called the heel, or
  the toe joint.
- On the real body the "foot" joint is mid-sole: 8 cm below and 9 cm ahead
  of the ankle, 3 cm behind the toe joint. So the "heel strike" pivoted on
  the middle of the foot.
- It had no toe-tip stage.

Its pivot order was a heel-then-ball rule of its own, separate from the
Studio's reverse foot.

**Now one foot** (`ReverseFoot.ts`). The new clip-driven part:
- `footContacts`: a planted foot's heel, ball and toe-tip contacts, carried
  in the ankle's and toe's own bones. The Lab measures them once, from the
  body at rest.
- `contactsAt`: where the contacts are under the clip's pose.
- `carryingPivot`: the reverse foot's order by the foot's roll (the heel's
  rise against the ball, from rest):
  - rolled back: the heel;
  - rolled forward: the ball, then the tips once the ball has left the
    ground;
  - within 3° the foot is flat, and the contact already holding keeps it;
  - only contacts on the ground count.

The lock keeps what is the Lab's own:
- touchdown and lift-off (each contact near its recent lowest height and
  barely moving vertically, each with its own history now);
- the anchors, the easing, the release past reach, the standing steps;
- the two-bone leg solve: it works on clip-posed bones, where the Studio's
  works through the FK limits.

It reports which contact carries each foot (`legs.pivots`) in the Lab's
review state.

**Tried and changed: "the lowest contact carries the foot".** On the real
body it picked the toe tips for standing feet: hero 36 standing samples on
the tips against 9 on the heel. The tips are 23 cm ahead of the heel, so a
clip's 1° toes-down stance put them 4 mm lowest. The roll rule replaced it.

**Measured** (dev server, `lab-step=60`, no input, 25 s of game time per
run, the new code only; compared with the stage C numbers recorded above).

| Seed | Fighter | Idle slide now | Recorded |
|---|---|---|---|
| 13 | Hero | 0.012 m, 0.0% visible | 0% (0.012 m) |
| 13 | Opponent | 0.011 m, 0.0% visible | 0% (0.010 m) |
| 11 | Hero | 0.078 m over 14.4 s planted, 0.3% visible | 0.8% |
| 11 | Opponent | 0.037 m over 13.7 s planted, 0.0% visible | 0.1% |

- Seed 11: one standing step each (recorded: one to three per run).
- Which contact carries a walking foot, as sampled:

  | Seed | Fighter | Heel | Ball | Tips |
  |---|---|---|---|---|
  | 13 | Hero | 100 | 106 | 21 |
  | 13 | Opponent | 74 | 191 | 16 |

  The tips carry only briefly, at toe-off.
- Standing feet rest on the ball or the heel (seed 13 hero: 33 and 5;
  never the tips).
- No page errors.

Unit tests:
- the shared rule: rests where planted; flat holds; rolled back the heel,
  rolled forward the ball; a 1° toes-down standing foot stays on its heel;
  toe-off on the tips; only grounded contacts;
- the Lab: heel → ball as a clip lifts the heel while the body travels, the
  ball held within 0.6 mm;
- the three earlier Lab tests pass unchanged.

Not checked:
- walking foot slide: the Lab's slide probe does not measure moving feet
  (noted above);
- the long R0 feel runs (outside the check budget);
- a boss, or a tall or short body;
- the Studio's planted feet, which are unchanged (they roll by their own
  controls).

## 7b re-plan after the design audit (owner, 18 Dec)

The owner supplied two design documents, now kept in the repository as the reference for all later work:
- [Continuous-time tactical combat](reference/continuous-time-tactical-combat-design.md): first priority (gameplay mechanics).
- [Indian epic art, audio, VFX, UI/UX and optimization](reference/indian-epic-art-audio-vfx-ui-ux-optimization-design.md): second priority (visuals and presentation).

### What the audit found (code read at f057c7c; nothing run)

Already in line with the combat document: action phases from clip markers; swept blade-to-body contact with a logged reason for every miss; openings and counter windows; health, stamina and balance kept apart; blows as impulses against balance; defence graded by timing; the same rules for player and AI; perception, feints and nature; evasion checked against the swing's path; root-motion warping; layered poses and inertial blends.

Gaps, by priority:
1. **Turn ownership.** `@trilok/combat` still alternates turns: `maxActionsPerTurn: 3`, Energy regenerated per turn, free first actions once per turn, the "N / 3 ACTIONS" label, stances for the opponent's turn, `turnHeld`. The combat document (§3.1, §27) rejects alternating action ownership. It also blocks simultaneous attacks, clashes of two swings and fair trades.
2. **Move-list input.** `CombatCommandDeck` offers named moves. Both documents ask for a small intent vocabulary (attack, defend, evade, move, interact, one contextual special) that the game resolves from the situation.
3. **Binds** (combat document §12) were not in the 7b plan.
4. **Missing families and threats:** spear (long against short reach); armour and glancing hits; cover and suppression; area threats.
5. **Fixed combat step:** `?lab-step` is a test mode; normal play appears to run on the page clock. Not confirmed whether contact runs at a fixed rate; to be settled in Phase C, before 7b.2's blade-to-blade sweeps.
6. **Audio** is oscillator tones (`CombatAudio`); the material clang of 7b.5 needs a sample-based, event-and-material audio layer.
7. **Art:** weapons are mostly European; no clothing or armour; placeholder arena; no faction reference dossiers or per-asset intake manifest.
8. Not audited: pause, settings, rebinding, accessibility, subtitles.

### Owner decisions (18 Dec)
1. **Continuous action economy: yes.** No turn owner. Energy stays, as a continuous resource whose recovery depends on stamina and other states (below).
2. **Binds:** added as 7b.3b.
3. **Weapons:** a planned blend of Western and Indian families, for variety. No crossbow (its reload-commitment role is already covered by the bow's draw and nock).

### Energy, continuous (proposed with the decision; tuned in Phase C)
The risk is two pools that do the same job; the combat document keeps every resource distinct. So:
- **Stamina** is the body's reserve for the whole fight: can the fighter physically do it. Slow to recover; tiredness slows, shortens and lengthens recovery (6c B, unchanged).
- **Energy** is momentum, short-term tempo: has the fighter earned the initiative. It replaces the per-turn action budget as the brake on chains and committed moves.
  - **Earned** by good play: a perfect parry, a clean evade, a blow that lands; it also recovers slowly over time.
  - **Recovery rate** scales with stamina (a tired body regains momentum slower), balance (none while staggered or off balance) and later wounds (Phase 8). Taking a hit, being knocked aside, or long passivity bleeds some away.
  - **Spent** by chains, feints, heavy and committed moves, specials and the free quick openers (the quick draw, the rapid slash: no longer "once per turn", now an Energy cost with a short cooldown).
  - **Never gates basic play:** guard, evade, movement and a plain attack always remain (combat document §17.3: a resource shapes choices, it does not lock the player out).
  - **Shown by the body** (tempo, stance, guard height), with a temporary bar as stamina has; the turn stances (Keep range, Catch breath, Stalk, Brace, Stay light) become continuous behaviours chosen by intent and nature, not a pick at a turn hand-off.
- The same rules for both fighters.

### The order (one batch each, targeted checks only)

| Step | Work | Done when |
|---|---|---|
| F | The owner's battle-test findings on 6d stages 3–4 and the Lab foot lock (awaited); the moving-foot slide probe made to measure moving feet; one check of the risen counter shot after a roll | Findings fixed and re-checked; walking slide is measured |
| 7b.1 | Measurement only, no behaviour change. (a) `PropCollisionShapes`, one module for Studio and Lab, built from each prop's construction data (not fitted to the mesh): capsule chains guard to tip for blades, head and haft shapes for hafted weapons, a disc for round shields and a box for the heater (a box over a round shield adds about 27% area at the corners). (b) A contact report that names weapon A and weapon B, not an attacker and a defender: contact point, position along each blade, time, relative velocity, so it survives Phase C. (c) A debug overlay in the Studio and Lab review: shapes, sweeps between frames, contact point. (d) The inventory of parry and block clips per family and the directions each covers. (e) Offline (vitest, no duels): every attack clip against every opposing parry or block clip, aligned at the impact marker at the Lab's spacing: crosses or not, miss distance, and the guard displacement needed to meet the blade | Baseline and content gaps known; the needed displacement sizes 7b.2's IK reach |
| 7b.1a | The IK effector becomes the grip socket (wrist → grip → point on the blade); the other hand keeps its per-frame solve. Pose by hand with a weapon held. Measure the full-elbow-flexion edge stretch on high guards; fix only if real guards reach it | A blade point can be placed by IK, by hand and in code |
| C | Continuous action economy: retire turn ownership, the per-turn budget and the turn stances; continuous Energy (above); intents in place of the move list (attack, defend, evade, move, interact, one contextual special, resolved from weapon, range and opponent state); confirm or build the fixed combat step | Both fighters can act at once; no turn hand-off anywhere in rules or UI |
| 7b.2 | Predicted interception (unchanged), on the 7b.1a effector | Parries make visible contact, nothing clips through |
| 7b.3 | Contact resolution and the force contest (unchanged), now including two swings meeting and trades | A gada breaks a light sword's guard; a perfect parry turns the swing aside |
| 7b.3b | Binds: sustained contact when geometry and relative motion support it; pressure, disengage, bind counter, close strike; resolved by leverage, strength, timing and the weapons; never forced onto a clash that separates | A bind is distinct from a clash, and both fighters can act in it |
| 7b.4–7b.5 | Reactions; effects. 7b.5 first adds a sample-based audio layer with semantic events and material pairs (combat document §10.2) | As before |
| 7b.6a | [Fighter attributes and weapon physics audit](reference/weapon-physics-7b6.md) | Existing motion, force and feedback paths mapped before tuning |
| 7b.6b | [Fighter effort and weapon motion](reference/weapon-physics-7b6.md#7b6b--fighter-effort-in-the-lab) | Both fighters share intent, capability, stress, motion and recovery calculations |
| 7b.6c–f | [Measured swings](reference/weapon-physics-7b6.md#7b6cf--measured-swings-in-force-effects-sound-and-ai) in force, trails, sound and AI timing; tuning of the seven existing weapons | Done: one measured swing feeds all four |
| 7b.6 content | New families when their models and clips exist. Western and Indian in a planned blend: sword and shield, greatsword, gada, mace, axes, khanda or talwar, dhal, spear (bhala) | Each weapon fights like itself |

**Reasons for this order:**
- 7b.1 is independent of the turn model, so it goes first and its contact API is role-free.
- 7b.1a goes before 7b.2 because steering a guard places a point on the blade, which the wrist effector cannot do; 7b.1 needs neither, since the prop already rides the main hand's socket each frame (batches 3b, 4c).
- Phase C goes before 7b.2–7b.3, or interception and the force contest would be built for one attacker and one defender and rebuilt.
- The F batch stays separate from 7b.1 so that behaviour fixes don't move 7b.1's baseline.

**Content gaps already known:** no spear, khanda, talwar or dhal props or clips yet (the dhal can start from the round shield; the spear needs clips); no armour. These are reported by the 7b.1 inventory, not hidden.

**Parked:** the quiver strap off the chest (with the art work); #26; the arrow volley; the opponent's nature shown by body cues rather than a label (owner rule: body cues over UI).

## F batch: walking and strafing foot slide (owner, 18 Dec)

The owner saw a subtle slide in normal walking, strafing and idling; planting was fine. Slide is acceptable only on heavy impacts and pushes. We chose a hybrid over clip root motion: in-place clips with code-driven travel stay; the feet are made to keep up with the body.

### What was wrong (measured in game, seed 13, `lab-step=60`, per-frame traces)

1. **The probe.** It took the actor's height as the floor, but on Lab bodies the skeleton's feet sit 10–15 cm off the drawn sole, so every contact read as planted. It now reads the sole contacts (heel, ball, toe tip from the reverse foot). The floor is the lower of the frame's lowest contact and a floor learnt below the root while standing. The second term matters: during a catch-up step the other foot is often still in its swing, and the lifted foot read as planted.
2. **The gait trailed the body by about 4 frames.** The walk's cadence, direction and stance read the root velocity through an 80 ms filter, which lagged the root by 67 ms (about 0.5 m/s while speeding up or stopping). The gait now reads its own 20 ms filter (`LAB_GAIT_SMOOTH_SECONDS`); the procedural lean keeps the 80 ms one.
3. **The lock guessed touchdown from heights and eased in over 80 ms.** Stance now comes from the clips themselves (`clipStance`: per clip phase, which foot is down, blended like the poses), and a landing foot is held at full weight from its first frame.
4. **The lock let go mid-stance.** When the body carried a held foot past `MAX_REACH` (14 cm), the lock eased it back across the ground in 80 ms, about 1.75 m/s on the ground. That was the visible slide. Now a foot the clip still has down takes a quick lifted catch-up step (`TRAVEL_FOOT_STEP`, 0.14 s, 4 cm). The step lands where the pose's foot will be, so it touches down still. The whole sole clears the ground, not just the pivot. The foot is held where it lands.
5. **Steady travel dropped the clip's hip sway.** About 5 cm lateral, plus the surge. The cyclic root offset (`LocomotionSway`) is shown on the drawn body again.

### Measured

**Walking ("locomotion" in the probe), mean planted-contact speed, hero / enemy, ~20 s:**

| Build | Mean speed | Visible share |
|---|---|---|
| Lowest-contact floor, before the gait, step and floor fixes | 1.05 / 0.88 m/s | 58 / 62% |
| Gait filter and catch-up steps, old floor rule | 0.92 / 1.19 m/s | 56 / 54% |
| Final | 0.66 / 0.70 m/s | 49 / 40% |

The last row includes the probe's floor change, so part of that drop is the probe, not the feet.

**Other readings:**
- A held foot's pivot moves 0.06–0.08 m/s (p50) in game.
- Idle stays at 0.04 / 0.01 m/s.
- Catch-up steps: 34–41 per fighter in 16–18 s of this duel.
- Unit tests:
  - a landing foot is held from its first frame (under 4 mm; it was 1.13 cm before);
  - the stance hold under a 4 cm bob;
  - a carried foot steps lifted and never glides over 0.5 m/s on the ground.

### Still open (not fixed here)

- **Most of the remaining walking slide comes from the duel's movement.** The fighters pulse from 0 to 2 m/s and back in about 0.25 s, over and over, during the stand-off. No walk cycle can match those starts and stops, so the feet take catch-up steps. Touchdown frames of the swing foot also slide (1.6–2.0 m/s on the first held frame). The proper fix is in the movement controller and the AI: realistic acceleration, and start and stop steps. Proposed as a follow-up for the owner to decide.
- Stride and orientation warping were not built. The measurements pointed at the causes above first.
- Ground-adaptive feet (terrain foot IK) are logged with the environment work. The Lab floor is flat.
- Not checked:
  - the risen counter shot after a roll;
  - the run state's slide (1.56 / 1.34 m/s), which wasn't worked on;
  - mobile frame pacing with the shorter gait filter (only the fixed 60 Hz step was measured).

## Movement rework: AAA-style locomotion layer (owner, 18 Dec)

The owner asked for production-grade movement with no slide during normal locomotion and strafing, built the way shipped third-person action games do it. Slide under heavy hits and pushes is still allowed.

### Diagnosis

- The controller let walking fighters accelerate like sprinters (8 m/s², braking at 11). No walk cycle can follow that.
- The duel AI pulsed: it moved in steps of about 0.25 s, with pauses as short as 120 ms between them.
- The circling and stalking paths teleported the home point (`rehome`) instead of driving a velocity.
- The clips were in-place cycles. Their recorded root speed runs 10–14% below what their own planted feet cover, and the planted feet drift 2–14 cm per stance.
- Gait switches crossfaded at any phase, so the feet took catch-up steps at every walk/run change.

### What was built

1. **Gait-limited acceleration**, configured in `LOCOMOTION_PHYSICS` (`movement/LocomotionPhysics.ts`):
   - accel: walk 3 m/s², run 4.5;
   - brake: walk 3.5 m/s², run 5.5;
   - lateral: 5 m/s², and free turning below 0.6 m/s.

   These limits apply only to locomotion (approach, retreat, step). Dodges, lunges and knockbacks keep the athletic `BODY_PHYSICS`. The rules are the same for player and AI.
2. **Desired-velocity driving** (`movement.drive`) replaces `rehome` for circling and stalking. Plan stretching iterates against the speed-dependent limits, and the speed cap now slows at the gait brake rate instead of snapping.
3. **The AI's steps chain.** Blade steps chain at 70% of the step, on the same side of the line, and carry their speed. The minimum pause is now 400–900 ms (it was 120–700).
4. **Foot-derived root motion** (`actors/FootRootMotion.ts`). Each clip's true ground speed and its cyclic surge and sway are measured from its planted feet, not from its root.
5. **Stride warping.** A speed mismatch is split in log terms between cadence and stride length. Stride warping is IK about the hips.
6. **Gait switch.** The switch sits at the geometric mean of walk and run speed, in a narrow band, with hysteresis. The crossfade happens only near foot contacts.
7. **Start phase matching.** A start enters the cycle at the phase whose feet match the standing feet.
8. **Feet:**
   - the pelvis is grounded on the stance foot's soles;
   - swing-foot clearance IK holds the swing foot 2 cm over the planted sole;
   - walks never go airborne;
   - catch-up steps are lifted and led by velocity, with a reach of 0.22 m;
   - the swing release eases out over 0.22 s.
9. **Movement feel report** (`movementFeel` in the lab state): starts, stops, stutters and peak gait acceleration.

### Measured (seed 13, `lab-step=60`, about 16 s of duel)

| | before (F batch) | after |
|---|---|---|
| hero locomotion planted-foot speed, mean | 0.75 m/s | 0.14 m/s |
| hero locomotion visible-slide share | 43% | 8% |
| enemy locomotion mean | 0.52 m/s | 0.19 m/s |
| enemy locomotion visible share | 42% | 21% |
| idle mean (hero / enemy) | 0.01 / 0.05 | 0.006 / 0.07 |
| run mean (hero / enemy) | 1.56 / 1.34 | 0.06 / 0.24 (under 1 s of run each) |
| AI starts in the duel | about 2 per second | 4–5 in 16 s, 1 stutter each |
| catch-up steps | 34–41 per fighter in 16–18 s | 10–17 per fighter in about 11 s (sole trace) |

- **Sole trace (held feet only):** the held pivot moves at 0.06 m/s p50. That is the trace's 1 mm rounding floor, so it is effectively zero. p90 is 0.19–0.32 m/s.
- **Swing clearance:** the swing foot clears the planted sole by about 1.0–1.3 cm (p10).
- **Unit tests:** the full suite passed, 233 files and 1425 tests. Five movement tests that encoded the athletic limits were changed to the intended gait behaviour, each with a comment.

### Still open

- **The enemy (sword and shield) still reads 21% visible in the probe.** Its held pivots are at the rounding floor, so the remainder is mostly its low, shuffling swing foot passing near the floor, which the probe counts as planted.
- A one-frame pivot jump (about 10 cm) remains on the first step out of standing in one trace, at most once per start.
- Not checked:
  - sustained running (the duel runs for under 1 s);
  - the player under keyboard control (only AI duels were measured);
  - mobile frame pacing.

## Ground IK batch: feet on the ground, uneven ground; melee pressure (owner, 19 Dec)

The owner reported feet levitating in some states and asked for production-grade pelvis and foot IK that also takes uneven ground. Midway, the owner's battle test of the movement-rework preview found the melee fighter lethargic, plus a fatal "Combat stalled in enemy_pause".

### Measured first (new review probe: soles against the real floor, per state and clip)

Combat states floated, measured in a 35 s duel with combat:
- strikes, windups, hits and dodges: mean 5–12 cm above the floor, 90–100% of their frames;
- the archer's aim: 4.5 cm, with one foot "standing on nothing" 82% of the time.

Causes found:
1. **The fighters' roots sat at y = 0.15 and 0.12 m**, homes left from the proxy era, while the stone plinth's top is at 0.04 m. Grounding placed the soles at the root, so every fighter stood 8–11 cm above the stone in every state.
2. **Every clip with a recorded hip path (almost all Mixamo actions) skipped grounding.** Their hip height, retargeted to these bodies, sat 5–12 cm high.
3. **No foot was placed individually.** Only the lowest sole was put on the floor; the other foot hovered.
4. **The walking idea of a floor was the actor's height.** `terrainHeight` existed, but no fighter used it.

### What was built (GroundIK; the usual production foot placement)

- **The ground is a query** (`GroundQuery`). `ArenaInstance.groundHeight` returns the surface drawn: the plinth's top, or the terrain outside it. Each fighter's root follows it every frame, so the root is where the fighter stands. The homes now sit at the plinth's top.
- **Each clip's own lift**, measured once per clip on this body (30 Hz):
  - each foot's lowest sole, and the body's lowest surface (soles plus the bottoms of the hit spheres: a roll rests on its back), above the clip's floor;
  - the clip's floor is its body's lowest point on the first frame;
  - lift that never reaches 6 cm across the whole body is retarget drift and is shown on the ground (`GROUND_LIFT.minFlight`). Real hops and dives measured 15–50 cm.
- **Pelvis:**
  - clips: lowered for the planted foot that hangs most;
  - rolls and jumps (no foot planted): placed by the body's lowest surface, with a drop of up to the hip height;
  - walking: the planted foot;
  - standing: the lower foot.
- **Leg IK (`LabFootLock.placeFeet`):**
  - each foot goes to the ground under it plus its own lift;
  - the foot keeps the animation's world turn (only its position moves);
  - a foot goes only as far down as the leg reaches (`reachDown`), never stretched or swung;
  - a planted foot is turned to the slope (`slopeTurn`; pitch limit 30°, roll 20°);
  - walking or standing, swinging and stepping feet are only kept out of the floor and carried over the ground's rise, never pulled down.
- **Clip foot locking.** A clip's planted feet (own lift under 2 cm) are held by the foot lock, and the clip's steps release them.
- **Uneven test ground:** `?lab-ground=uneven` lays bumps and a slope (up to about 12°) over the arena as a fine mesh.

### Fixes found while measuring

- **Leg solve, first fault:** bending the knee turned the foot with the shin. A 1 cm lift moved the heel and toe 1–1.6 cm sideways and the lowest point the wrong way. Fixed by keeping the foot's world turn.
- **Leg solve, second fault:** an ankle asked past the leg's reach was swung toward the target, so the foot slid 2–3 m/s while standing. Fixed by `reachDown`.
- **Clip foot lift:** taking 2 cm off a clip foot's lift pinned low steps to the floor (hit reactions dragged at 3.7 m/s at p90). Feet now keep their whole lift.

### Measured after

Gap means the lower sole against the floor; p95 is of its size.

**Flat arena, 30–40 s duels with combat:**
- every grounded state is within 0–1.6 cm at p95, with float and sink under 2% in strikes, windups, hits, aims and dodges;
- with the leg IK off (same build), the same states float or sink in 10–40% of frames.

**Uneven ground (`?lab-ground=uneven`), 35 s duel with combat:**
- roots follow the ground (y ≈ 0.13 m where the fighters were);
- every grounded state is within 0–1.5 cm at p95, apart from the walk-and-draw layer (4 cm) and the blade's walk (2 cm).

**Airborne clips** keep their own height:
- the dodge hop `sword-shield-strafe-4`: drawn feet match the clip's 15–50 cm lift;
- the dive roll: the body follows the clip's own 20 cm flight and rests on the ground at both ends.

**Slide, clip foot lock on vs off (same build, same duel):**

| | off | on |
|---|---|---|
| blade, rapid slashes (visible share) | 73% | 34% |
| blade, windups | 61% | 14% |
| blade, heavy strikes | 71% | 29% |
| archer, dodges | 66% | 22% |
| archer, attacks | 78% | 51% |
| archer, slide per planted second | 0.75 m/s | 0.66 |
| blade, slide per planted second | 0.71 m/s | 0.49 |

**Walking (passive duel, seed 13, 18 s):** slide 0.10 / 0.19 m/s (archer / blade), the movement rework's level.

**Unit tests (`tests/ground-ik.test.ts`):**
- a foot reaches its target exactly with no sideways motion;
- no stretching past reach;
- the slope turn and its clamp;
- the pelvis picks the deciding foot;
- a roll's drop;
- shallow drift grounded, real hops kept.

### Melee pressure and the stall (owner's log, 19 Dec)

- **Cause of the lethargy:** the movement rework put the attack's closing run (`approach`) under the walking acceleration limits. The blade's 1.3 m charge took 1.9 s instead of 0.55, and an archer easing back kept out of reach for whole turns.
  - A closing run into an attack is athletic, like a lunge, so it is back on the body's own limits.
  - Ambient walking and the archer's backing-off keep the gait limits, so a backpedalling archer is slower than a charging blade (combat document §14).
- **Cause of the fatal stall:** the chase re-planned 3 ms before its 3 s give-up time and ran past the turn's 5 s watchdog.
  - The chase now always looks again at its give-up time, bounded by the guard's deadline (`ENEMY_PAUSE_DEADLINE_MS`) less 0.8 s.
  - A fighter still busy when its turn runs out gives the attack up; before, it swung from out of range.
- **Measured** (the owner's opponent, seed 1834015454, 40 s, scripted player): the blade attacked 13 times, with no give-ups, no errors and no invariant breaches. A second run on the final code (same seed, 40 s) gave 15 blade attacks, 0 give-ups, 0 errors and 0 invariant breaches. Every grounded combat state held p95 |gap| ≤ 2 cm (rapid_melee 0.5 cm, windup 0 cm), and locomotion held 4.5 cm (float 17%, sink 11%).

### Still open

- **Walking contact.** Walking still floats 2–5 cm in about a quarter of frames (p95 4–5 cm), as before this batch. The walk's pelvis rests on the stance's foot while the lock holds feet at their touchdown height. Anchoring feet on the ground and resting the pelvis on the held foot fixed sinking but raised walking slide from 0.10 to 0.35 m/s, so both were reverted. It needs its own batch.
- **Clip-to-idle switches** relocate the feet 15–20 cm over 2–3 frames (the legs blend between the two stances). The fix is foot locking through blends.
- **Lethargy is also structural.** The combat document (§2.2, §22.2) rejects turns. The blade still attacks only in its own turn, or as a counter, while the archer may act three times per turn. Phase C (continuous action economy) removes this; this batch restored the closing speed and removed the stall, not the turn model.
- **Not checked:**
  - the player on a keyboard (only scripted inputs);
  - mobile frame cost of the per-clip lift measurement (one-off per clip) and of the per-frame foot IK;
  - the uneven ground with every clip family.

## Animation continuity batch: snaps, flips and shaky legs (owner, 19 Dec)

The owner reported, from play on the preview of `e75fa43`:
- legs shaky;
- animations flip and change within a frame;
- cross-fades that don't happen (the pose snaps to the next clip).

### Measured first
The existing pose-pop probe counts one-frame spikes in local rotations. It gains:
- **Shake:** a joint's angular velocity reverses between frames, both faster than 2.5 rad/s. Runs of 3+ frames count as flapping.
- **Snap:** the velocity changes by more than 14 rad/s in one frame.
- **A world-space copy:** what is seen.
- **The blender's own one-frame jumps:** with their cause.

All runs: the owner's opponent (seed 326880561), 20 s duels, the scripted player, review on.

Findings:
- **The visible flip (world space):** as the archer took a greatsword hit, its whole upper body turned 3.6 rad (206°) in one frame. The clip itself is smooth (pelvis and spine ≤ 1.8 rad/s). The pose target jumped on two consecutive frames: the hit's clip switch (a transition was asked for), then the aim stance turn releasing a frame later (none was asked for). The inertializer only blends announced jumps.
- **Restarted blends:** a blend started inside another took on that blend's own speed, with no bound toward the target. Measured: the pelvis carried on at 30–60 rad/s.
- **Snap on every transition:** the legs and pelvis were held to a 0.06 s settle (about 4 frames).
- **Flips while walking:** the walk's blend-space direction was read raw from the velocity (a 20 ms filter). Reversals and near-stops swapped the leg clips between frames.
- **Not the ground IK:** IK off left the leg numbers within run-to-run spread.

### Fixed
- **Auto-inertialization (`POSE_LAYER_CONFIG.inertia.auto`):** a joint whose target leaves the path of its own motion by more than 0.35 rad in one frame starts a 0.16 s blend on that frame. A fast but steady swing stays on its path and is left alone.
- **Approach speed bounded:** a blend carries on toward its target at no more than 8 rad/s (`maxApproachSpeed`).
- **Legs blend over 0.18 s (`inertia.legs`):** they no longer settle in 0.06 s; hits keep their own shorter 0.1 s.
- **Blend-space direction eased (`LOCOMOTION_DIRECTION`):**
  - eased over 0.12 s;
  - held below 0.25 m/s;
  - a reversal of more than 120° below 0.7 m/s goes straight over;
  - speed, cadence and stride stay unsmoothed.

### Measured after (same seed, the committed code beside it on a second server, 20 s each)

| | Committed `e75fa43` | This batch |
|---|---|---|
| Hero pose pops (local) | 67 | 23 (17–20 in two more runs) |
| Hero fastest joint (local) | 197 rad/s | 68 rad/s |
| Hero fastest joint (world) | 212–220 rad/s (the 206° flip) | 115 rad/s; no one-frame turn above 1 rad |
| Enemy pose pops | 43 | 30 |
| Leg snaps, share of joint-frames | hero 2.2–2.7%, enemy 1.6–2.4% (three runs) | hero 1.4–1.5%, enemy 0.9% |
| Leg shake, share of joint-frames | hero 1.6–1.7%, enemy 1.0–1.5% | hero 1.4–1.5%, enemy 1.1% |

Foot slide, as mean speed (m/s) / visible share, committed → batch:

| Clip state | Committed | Batch | Change |
|---|---|---|---|
| Hero idle | 0.44 / 0.09 | 0.40 / 0.12 | visible share up |
| Hero aim | 0.50 / 0.24 | 0.40 / 0.24 | slower |
| Enemy idle | 0.58 / 0.16 | 0.60 / 0.24 | visible share up |
| Enemy walking | 0.44 / 0.27 | 0.44 / 0.32 | visible share up |

### Still open (not fixed here)
- **Foot slide at clip-to-idle and inside transitions:** the cost of the longer leg blend. The standard fix is to lock planted feet through every transition, not only within clips and in the idle.
- **Leg flapping:** runs of 3+ frames are still about 20 per 20 s for the hero, mostly in walking blends and sword clips. Not yet traced to its cause.
- **Not checked:** play on a real device at its own frame rate (the runs use the fixed 60 Hz test step); mobile cost of the review-only probes (off outside review).

## Leg flapping and snapping turns (owner, 19 Dec, second report)

The owner reported that legs still flap, transitions read as an immediate swap, and after a dodge the body snaps to face the opponent. This was general, not only for the dodge.

### What was measured

A review-only stage probe samples the leg joints at three points in the frame: straight after the blend (the inertializer), before the foot lock, and after the foot lock. The numbers below are the share of leg joint-frames whose angular speed changes by more than 14 rad/s in one frame (a snap). Each run is 20 s at `lab-step=60`, opponent 1095758135.

| Stage (hero, legs) | Snaps |
|---|---|
| Out of the blend | 0.00% |
| After the foot lock | 1.97% |
| As drawn, after ground IK | 2.57% |

The clips and the blend were smooth. The flapping came from the leg solvers that run after the blend. Their answers jumped when a decision changed.

### Causes found, and fixes

1. **Two-bone solve near a straight leg.** The knee angle moves without bound as the reach nears full length (acos at 1), and the bend axis taken from the leg's own bend swings or flips once the leg is nearly straight.
   - Fix: soft IK (`LEG_SOLVE.softShare` 0.95) and a held knee hinge under `straightSin` 0.15 (`LabFootLock.solveLeg`).
   - Measured: foot-lock snaps 2.11% → 1.22% on the same run; foot slide unchanged.
2. **Hold weight eased linearly over 80 ms.** The foot started and stopped at full speed. It is now a smoothstep over 0.12 s.
3. **Residual correction cut off at 14 cm.** It now fades out between 70% and 100% of its reach.
4. **A step's lift left the ground at infinite speed** (the square root of a sine). It now uses `stepLift`: a quick ease-out rise and a soft landing.
5. **Post-solver inertialization** (`SolverSmoother`, `SOLVER_SMOOTHING` minRad 0.15 rad, 0.12 s).
   - A leg joint that leaves its own constant-velocity path by more than 0.15 rad in a frame keeps that path, and the difference decays with the transition quintic.
   - A leg whose foot the lock holds is never smoothed. Smoothing held legs made planted feet slide (walking 0.20 → 0.57 m/s mean at 0.05 rad).
6. **Facing turned at a constant 540–560°/s from a standstill.** After the escape roll, 110° took 0.2 s with the feet left behind.
   - Turns now build up and brake: `BODY_PHYSICS.turnAccelDegPerSecond2` 1500, with `turnStep` and a settle rate of 30/s. Same rule for player and AI.
   - 110° now takes 667 ms, 30° takes 400 ms and 180° takes 817 ms.
   - The shot planner waits for exactly this turn (`turnTimeMs` runs `turnStep`).
7. **Three places set facing directly every frame:** the stalker's walk-in and the circling, for both fighters. They are removed, and `steerFacing` is the only thing that turns the body in play.

Tried and dropped, because measurement showed no gain:
- Easing the swing foot's clearance lift. Slide 0.18 → 0.28 m/s.
- A second accuracy pass at any weight, plus carrying the vertical correction across a pivot change. Snaps 1.22% → 1.43%.

### Result (20 s, same seed; the duels differ run to run, so the numbers are noisy)

| Measure | Before | After |
|---|---|---|
| Hero leg snaps as drawn | 2.55% | 0.44% |
| Enemy leg snaps as drawn | 1.27% | 0.10% |
| Hero walking slide, visible share | 12.4% | 15.7% |
| Hero walking slide, mean | 0.18 m/s | 0.31 m/s |
| Facing during a dodge | up to full speed in a frame | eased, at most ~1,800°/s² |

### Still open

- **Walking slide.** The mean rose with the smoother (the visible share is about the same). It needs a look per touchdown.
- **Enemy attack clips.** They slide at 1.7 m/s mean, 65% visible (`rapid_melee`), from their root-motion warp. This predates the batch.
- **Turn-in-place clips.** The catalogue's turn clips (`longbow-turn-90-*`, `sword-shield-turn-*`, `greatsword-180-turn-*`) are not loaded in the lab. Today a standing turn is the eased root turn plus the foot lock's steps, not a turn clip.
- **Combos.** A chained blow starts from its clip's start frame. Pose-matched entry (the industry's pose search) is not done.

## Leg flapping, third pass, and the shot fatal (owner, 19 Dec, third report)

The owner still saw leg flapping. The build `4a718437` fault log had a fatal `Invalid ballistic aim.` at the enemy's `rakshasa_quick_draw` after its escape roll.

### The fatal

- The eased turn (previous batch) made the turn before the shot longer: 143° took 733 ms.
- The fair impact time was 715 ms, so the earliest release came after the impact, and the ballistic solve had no valid flight time.
- Fixes:
  - `arrowReleaseMs` never releases later than `impact - minFlightMs`.
  - The planner clamps the release there too. A shot loosed before the body has finished turning gets wider (`SHOT_FACE_STRAY`, 0.01 m per degree still to turn), and the log says so.
- Test: `arrow-flight` reproduces the case (earliest release 733 ms against impact 715 ms).

### Where the flapping came from

Per-stage knee traces (blend, before the lock, after the lock, after ground IK, drawn) on the 20 s probe duel showed that the clips themselves are smooth. The hero's leg shake before the lock was 0.21%, and every flap was added by the foot lock. Three causes:

1. **The swing-clearance lift switched off in one frame.** It keeps a swinging foot 2 cm over the planted sole. When the foot was caught, the lift vanished and the knee straightened by up to 0.5 rad in one frame. This happened at one in two walking touchdowns.
   - Fix: the lift fades out over `SWING_CLEARANCE.fadeSeconds` (0.1 s), so the foot settles onto its hold.
2. **Catch-up steps were flicks.** A trailing foot was moved 20 cm in 0.14 s, with the knee at about 6 rad/s.
   - Fix: `TRAVEL_FOOT_STEP.seconds` is now 0.24.
   - The foot lifts before it travels and is over its landing before it comes down (`STEP_LIFT.hold` 0.15).
   - The landing spot is fixed once the foot is over it. Before, it followed the body to the end and the foot glided on touchdown at about 1 m/s.
   - The step's lead velocity is low-passed (`STEP_LEAD`).
3. **The blend-space direction easing dragged planted feet.** With the easing on, the blended feet swept a direction the body was not travelling. It is now off by default (`LOCOMOTION_DIRECTION.enabled`). Same duel:
   - walking slide 0.39 m/s (31% visible) eased, against 0.23 m/s (15%) raw;
   - leg snaps 0.33% eased, against 0.07% raw.

Also:
- A held leg's solver smoother no longer drops a correction still easing out. It finishes within 0.05 s.
- The knee hinge passes from the pose's axis to the held hinge by degrees. Measured with no effect on this duel, but it removes a threshold.

### Result (20 s, seed 1095758135, deterministic lab step; `a50fc21` defaults against this batch)

| Measure | Before | After |
|---|---|---|
| Hero leg shake as drawn (velocity reversals) | 1.07% | 0.75% |
| Hero leg snaps as drawn | 0.52% | 0.10% |
| Enemy leg shake / snaps as drawn | 0.49% / 0.10% | 0.36% / 0.06% |
| Hero walking slide (mean, visible share) | 0.41 m/s, 24% | 0.11 m/s, 13% |
| Hero idle slide | 0.10 m/s, 6.6% | 0.06 m/s, 3.4% |
| Hero knee direction flips over 0.03 rad a frame | 52 | 40 |

The hero's running slide reads 0.8 m/s, 71% visible, after. That is on 0.12 s of planted running in the whole duel, too little to judge.

### Not fixed here

- The hero's held feet still sit a median of about 7 cm from their pose while walking. The hero's walk set mixes three packs (generic strafes and forward walks, an axe back-walk). Swapping in a single-pack set (axe or shield) did not measure better.
- The Mixamo knockdown/get-up zip that was sent was empty: 144 bytes, one empty folder.

## RPG Character two-hand set: trialled and removed (19-20 Dec)

- **Trial.** Explosive's RPG Character Mecanim pack (unarmed and two-hand sword sets) was retargeted and replaced the Mixamo greatsword clips for every two-handed weapon (commits `bc69a59` to `5351fd1`).
- **Owner's verdict (20 Dec).** Too stylized for Trilok's look and gameplay.
- **Removal.** This commit reverts all six. Two-handed weapons are back on the Mixamo greatsword pack, until a better source is found (wanted: male, realistic, holding the weapon).
- **Kept.** One diagnostic: the Lab's heading report gives the head's facing against the opponent (`head`, degrees, from the head's rest forward).


## 7b.1 — Measuring weapon contact (20 Dec)

The Lab still resolves blows against the body. These probes only observe. The old attack clips, combat rules and actor dimensions are unchanged.

### How to inspect a contact

- Add `?prop-contacts` to the Studio with a full-body melee loadout, or `?lab-review&prop-contacts` to the skinned Lab. Cyan and gold outline the two sets of shapes. Pink lines trace endpoints since the previous frame. A red cross marks a sampled overlap.
- In the Lab, read `propContacts` in the canvas's `data-lab-actors` JSON. Each pair reports A and B, the closest parts, fractions along each sword blade (guard 0, point 1), world point, time in ms, signed gap in metres, translation of B to close a miss and A's frame-average velocity relative to B in m/s. Velocity is null without a consecutive sample. Sweeps interpolate rigid transforms and refine near the closest sample. They can miss very brief contacts. Time is the closest sample, not first impact.
- Shape parameters come from prop construction. Swords use tapered capsule chains. Hafted weapons use separate head and shaft capsules. The round shield uses a finite disc and the heater uses a box. These approximate the main surfaces. They exclude ornaments, sword handles and crossguards. Shield against shield is outside this probe.

### Offline baseline

Run `TRILOK_CONTACT_REPORT=guards pnpm exec vitest run tests/prop-contact-baseline.test.ts` after acquiring the pinned anatomical rig. Set the report to `pairs` to include the per-pair gap and correction vector. The test poses each clip once per sample on the neutral rig, facing straight ahead, and turns the opposing rig through 180 degrees. It uses the Lab's strike reach window, standard slash range cap, stop and fallback spacing. Live target-specific body volumes, footwork, blending and aim adjustments can change this spacing.

Each attack uses its strike marker. Parry input leads impact by 100 ms (the good window boundary) with the clip's normal trim. A block leads by 350 ms (midpoint of the early guard interval) without a trim. Shield guards use the round board. Dual wielding uses matching weapons, the forward grip for the attack and each defensive hand separately. The inventory covers armed melee, excluding kicks, projectiles and the archer hit reaction.

| Measurement | Result |
|---|---:|
| Distinct attack clips | 30 |
| Strike markers across loadouts | 246 |
| Guard samples across loadouts, modes and hands | 52 |
| Pairings | 12,792 |
| Overlaps at the marker | 682 |
| Median translation among misses | 30.8 cm |
| 90th percentile among misses | 67.3 cm |

Observed incoming lines per clip, pooled across weapons in each family. A line appears if at least one pairing touched.

| Family | Parry clips and observed lines | Block clip and observed lines |
|---|---|---|
| One hand | ual2-sword-block (sweep, overhead), axe-block-react-large (all three) | axe-block-react-large (sweep) |
| Dual | ual2-sword-block and axe-block-react-large (all three) | axe-block-react-large (sweep) |
| Shield | sword-shield-block-1 (sweep, overhead), sword-shield-block-2 (sweep) | sword-shield-block-2 (sweep, overhead) |
| Two hands | greatsword-blocking-1 and -3 (sweep), greatsword-blocking-2 (all three) | greatsword-blocking-2 (all three) |

These counts weight every pairing equally. They cannot predict a player's parry success. The translation closes the geometric gap with the guard orientation fixed. It does not measure anatomical wrist reach. For grip IK, test attainable blade placement first. A large miss may require an earlier response, another clip or footwork.

### Dependency audit

The rig editor targets the wrist. The grip socket and blade target still need 7b.1a. The paused continuous economy work at `9b12db6` allows either fighter to initiate, but its shared `exchangeFree()` rejects another ordinary strike while one is pending. Phase C needs independent readiness and overlapping threats before predicted interception.

## 7b.1a — Grip and weapon targets (20 Dec)

Studio → Inspect → Pose the body by hand → Weapon target. Choose a melee prop and lead hand. Move the grip or choose a point from guard to tip (hafted weapons use grip to primary head centre). Drag the lead control or use the panel arrows. A held target stays in world space. Change the fraction to release the previous goal and move the handle on the weapon. The manual prop belongs to Inspect and is disposed on exit.

RigCheckPose.setWeapon takes a RigWeapon backed by a fresh StudioMeleePropPreview. Call solve with the lead limb and a world target. Trial FK evaluates the palm socket and local target together. The support arm shares the bounded fit at the second slot, with roll about the handle free. The solver can freeze outward steps at active limits and refit the remaining channels. Reaching beyond both arms gives grip closure priority. Playback retains the existing per-frame grip solve.

On the neutral rig a (+2, +5, +4) cm world displacement left 0.75 mm at the greatsword midpoint and 1.03 mm at the gada head. Within 8 cm of the rest elbows, peak per-vertex mean edge stretch was 80.26% at forced right elbow flexion, 16.29% in the manual greatsword ready pose and 20.46% at worst across the quarter, half and three-quarter samples of greatsword-blocking-1, -2 and -3. No skin changes. These are sampled poses on one body.

Gameplay → DEV has separate switches for outlines, trails, markers and closest-pair diagnostics. Preferences use browser storage for this origin. The prop-contacts query still starts with all drawing layers on. With everything off the Lab disposes the overlay and skips prop collection. This is instrumentation only. Interception follows Phase C.

## 7b.1b — Self-contact during manual posing and melee playback

Inspect → Pose the body by hand and gameplay → DEV share Prevent self-clipping (on by default), Body collision volumes, Self-contact points, Penetration depth and Requested and achieved targets. The preferences persist per origin. The depth is the largest overlap of the tested shapes. Clear with path overlap means the final pose is clear and an attempted path intersected a volume.

Torso capsules are fitted once from the skin. Limb proxies follow the skeleton and weapon shapes follow the grip sockets. The solver filters intentional grip contact, rejects distant pairs and samples relative travel between poses. In manual posing a blocked request can adjust the arms and trunk or stop at a previously accepted pose. On the neutral right-handed gada, dragging the midpoint to (0, 1, 0.17) m gave 125.3 mm of overlap with prevention off and 0 mm with it on. Both grips remained closed with prevention on.

The Lab applies the same bounded shoulder turn to both melee arms after animation for either fighter. It preserves the relative grips and leaves foot placement and action timing alone. In a local Node test the idle pass averaged 0.021 ms per fighter over 200 calls after warmup. This excludes rendering, overlay drawing and device-specific costs. Starting playback directly in the unrestricted test pose left 123.8 mm after six frames. The bounded turn cannot recover every embedded pose. This pass excludes archery, dropped weapons and lower-body correction. Proxy clearance cannot guarantee detailed mesh or cloth clearance.

## Phase C, Slice 1 and Slice 2 - continuous combat and Energy

The Lab uses continuous encounters by default. The older turn rules remain available to
legacy domain callers. Each fighter can plan, approach and initiate independently.
The encounter keeps a focused strike and additional threats. The Lab preserves each
strike's sequence, aim, projectile and blade sweep while sampling both on a 60 Hz
simulation clock. The earlier impact runs first, with stable actor ordering for ties.
A damaging contact cancels a later windup. Contacts already due and released arrows
survive. A miss does not interrupt. There is no new locomotion input or animation source.

The combat design specifies commitment, timing and physical fatigue. The Phase C
section above defines the short-term Energy rules. The following starting values
are provisional. Capacity defaults to 8 per fighter. Recovery is 0.6/s multiplied
by 0.35 + 0.65 times the stamina fraction, paused during commitment, recovery and
loss of balance. Base recovery is 300 ms in addition to readiness checks on the
performing body. Basic arrows and sword cuts, guard and evade are free. Quick
openers cost 1 with a 2.5 s cooldown. Other charged moves use authored costs,
including 2 for projectile interception. A connected sequence and a perfect evade
earn 0.5 each. Damage costs the target 0.5. Committed attacks retain their cost
when interrupted. Stance controls change behaviour without handing over initiative.

Gameplay DEV > Continuous combat shows both fighters, commitments, recovery,
incoming actions, totals spent and regenerated, and move restrictions. It starts off.
The contact and body diagnostics remain independent.

Local verification on 21 December 2026 passed TypeScript and 408 targeted tests
across 32 files, including movement, collision, timing, interruption and trade order.
The Chromium proxy restart check passed. A second proxy check clicked after the
incoming strike had resolved under software WebGL. Its revised cue-synchronized
assertion was not rerun locally. No tablet performance or visual result was measured.
The presentation still targets two fighters. Predictive interception, weapon
clashes, binds, party AI and contextual intent remain future work.

### Phase C, Slice 1 and Slice 2 verification follow-up

The first Verify run reported one failure in the fight reset audit. Restart now
cancels both cue players, creates a fresh player and invalidates the Energy display
cache. The audit itself is unchanged. TypeScript and the 25 follow-up checks passed
locally. Those checks included the repository's seeded replay stress test.

The first Chromium run passed three checks and failed four. Autonomous decisions
changed the initial weapon, interrupted the held-draw and equip sequence and closed
the stationary spacing sample to 4.24 m against a minimum of 5.7 m. The skinned
capture fixtures now defer autonomous initiation while measuring the starting
loadout, unpressured spacing and player gestures. Movement, reactions and the clock
stay live. A one-shot review event releases the AI for its own attack measurements.
The separate overlap test uses an unstaged opponent and observes the incoming cue
directly to avoid software-renderer click latency.

### Phase C, Slice 1 and Slice 2 - reaction timing crash

The tablet log from d114dc01 showed a 600 ms arrow aimed at a shield bearer
at 5.95 m. Switching to a bow during that shot reproduced the missing timing
exception. The shared equipment query now defers switching for the target until
the final hit. This preserves the snapshotted defence timings and interception
geometry while allowing a return strike. Declined counter windows expire after
their inclusive closing tick so AI decisions and movement can resume.

The first instrumented Chromium check also reproduced invalid ballistic aim.
The proxy had a fixed 715 ms release even for shots landing earlier. All rigs
now use the same release calculation. The second check observed both strikes
and a return to idle without a runtime fault. For skinned captures the review
now watches each frame for windup, since an entire attack could fall between
remote polls. Local TypeScript and 74 targeted tests across nine files passed.
The original tablet session has not been replayed on hardware.

## Phase C, Slice 3 and Slice 4 - contextual controls and tactical AI

The strike deck shows goals with the current execution and Energy price. Attack
reads range, relative movement, facing, stance, fatigue and openings. Interrupt
favours early contact, Exploit looks for a vulnerable opponent or a guard to
draw out, and Conserve favours free actions. The bow keeps aim on hold and fire
on release. Switching weapons resets the goal. Existing stance, counter, dodge,
approach and escape systems handle movement and reactions. The guard control
offers evade when no weapon response is legal.

The resolver ranks only domain-approved moves. Recovery previews can look ahead
to readiness. Execution checks legality again, locks a drawn arrow to its move,
and discards stale follow-ups. Buffered defence respects the later of recovery
and the defence window, with the original hit identity and deadline.

The opponent uses the same resolver as a preference in its seeded utility
scores. Its read of an incoming hit requires perception. A planned defence can
replace an approach, while a committed attack remains governed by combat rules.
The AI weighs fatigue, late trades, openings, facing, style and temperament.
Physical exertion is recorded per fighter and strike start, independent of which
threat has focus. DEV > Continuous combat shows the goal and AI preference.

Provisional estimates use authored impact markers, 4 m/s approach and 360 degrees
per second turning, with 250 ms of relative motion. They do not change speed or
collision. The deck refresh interval is 150 ms and a follow-up can wait up to
180 ms after expected recovery. Weapon orientation, clip timing and swept contact
can still lead to misses. No cover navigation, predictive interception, binds
or new animation sources were added.

Local TypeScript passed. Vitest passed 90 tests across 12 files. Desktop Chromium
passed two short proxy checks (overlap 20.8 s, goal controls 36.6 s) before the
final stamina tracking and windup camera adjustments. No tablet frame rate or
battle balance measurements were made.

## Phase C, Slice 5 - real draw timing and presentation cost

Gameplay previously divided submitted frames by one fixed simulation tick per
draw. It could show 60 FPS while several ticks ran between draws. The counter
now counts successful draw intervals against browser timestamps. The fault
report counts these draws separately from simulation deadline checks. A hidden
tab, profile change or leaving loading starts a fresh measurement window.

DEV > Performance shows real draw FPS, combat ticks per real second, average
and peak ticks per draw, mean and p95/p99 frame times, frames over 50 ms and
estimated missed profile intervals. Windows last at least one second. Estimates
include intentional slow motion. CPU timings cover fixed updates (including
pose, aim, camera and review), presentation and render submission. GPU time
uses an optional asynchronous WebGL timer query. Draw timing cannot establish
which frames reached the physical display.

High targets 60 FPS and Mobile targets 30. Neither caps rendering. DEV >
Adaptive resolution and shadows is on by default except in fixed replay.
Sustained intervals over 45 ms can lower shadows to 512. Sustained intervals
over 125% of the profile frame budget can lower pixel ratio in 10% steps to
70% of its initial value. Each reduction requires three seconds of accumulated
pressure with individual contributions capped at 250 ms. Switching profiles
or toggling adaptation restores initial budgets. Tuning is provisional.

Pose, movement, aim, camera projection, both strikes and swept contacts stay
on the fixed clock. Effects, projectile visuals, feedback, shadow positioning
and review serialization run once per drawn frame. No animation sources,
movement speed limits or combat resource rules changed.

Local TypeScript passed and 92 targeted tests passed across 11 files. Two
staged Chromium proxy samples used software WebGL, an 800 x 450 viewport and
a 50 ms virtual frame. The first 37 draws included 109 effects updates before
and 37 after, with 109 and 111 hero pose updates respectively. Across 36 draw
intervals the elapsed times were 13.91 s and 22.88 s (2.59 and 1.57 FPS).
The HUD read 60 before and 3 after in the final reporting window. The second
run verified three simulation steps per draw in DEV. These measurements show
less repeated visual work. They do not demonstrate higher frame rate. Actual
tablet GPU cost, sustained performance and thermal effects remain unmeasured.

The [control and performance plan](reference/direct-control-and-performance-plan.md)
records direct movement, HUD simplification and multi-touch for Phase D.

## Phase C, Slice 5a - performance capture in combat logs

Enable DEV > Performance after loading. Use LOG or Shift+L before restarting
to download one text file. Turning off Performance retains captured evidence.
Restarting clears it. Nothing is transmitted automatically. The same summary
and latest 24 performance records accompany COPY DIAGNOSTICS.

Search for # PERF. The summary ranks average exclusive main-thread stage
times per draw, including catch-up ticks for both actors. Sample lines cover
roughly one real second each. Graphics lines identify the profile, target,
drawing buffer, shadow resolution and adaptive setting in use. Frame numbers
match the combat log. Its dt now measures real draw intervals, including when
multiple combat ticks share a draw. Battle time still follows the game clock.

For a gap of 100 ms or more, compare the previous draw's largest stages
with the current draw's catch-up work. At most 360 detailed records are kept,
with a separate aggregate across the entire enabled capture. A partial window
is available immediately. Hidden-tab gaps are excluded.

The pose bucket includes clip sampling, blending and procedural work. Weapon
and foot IK, self-collision, prop placement, contact sweeps and camera/aim
have separate boundaries. AI measures enemy decision dispatch. Tactics and
impacts include additional reaction logic. Submit measures the elapsed renderer
call, which can include waiting for the driver. GPU queries are asynchronous,
tagged by originating draw and unavailable on some devices. Avoid adding GPU
time to CPU time. Browser scheduling, other tasks and compositor delays can
leave gaps outside these timings. The largest measured stage identifies where
to investigate, without establishing the cause of every stall.

Local verification covered 39 tests in eight files. A staged proxy Chromium
check read the actual downloaded text and exercised the copy handler with
a local clipboard stub. It verified a summary, samples, graphics settings
and three fixed combat steps per draw. No hardware bottleneck was inferred.

## Phase C, Slice 5b - Batch 1 performance optimization

The [project performance checklist](reference/performance-engineering.md)
is linked from the repository working rules for future work. Runtime workers
remain a separate experiment after on-device measurement.

### Baseline and measurement

The owner's Windows Chrome capture (opponent 1364597035, High, 1920 x 911,
2048 shadows) measured 43.45 FPS overall. Normal combat frames 420 through
1621 averaged 43.95 FPS and 59.97 simulation ticks per second. That segment
averaged 17.23 ms measured CPU per draw, including 8.21 ms submission and
5.40 ms pose. The GPU sample mean was 10.34 ms. The capture included a stale
partial line from another encounter. Reset now discards that window.

Compare equivalent normal combat intervals, keeping slow motion and loading
separate. The old submit cost now splits across sceneMatrices, renderList,
shadowPass and submit. Shadow calls and triangles are recorded separately
before Three clears the counters. Pose now separates layers, skeleton and
ground from sampling and other actor work. Interpolation and restoration have
their own buckets. These are elapsed main-thread timings, not per-pass GPU
times. The GPU timer still measures the whole render.

### Changes and safeguards

- Index immutable rotation tracks per clip, binary-search sample times, reuse
  quaternion and FK scratch data and combine FK and corrective world updates.
  Leg contacts and hand queries update their own chains. Preserve final pose,
  physical reach, contact sampling, source clips and movement speed limits.
- Batch six columns by side, material and shadow behaviour. Batch 19 mountain
  meshes into five arcs. Those 43 source meshes become 11 static meshes.
  Freeze world matrices for the fixed arena. The grouped bounds can admit
  more triangles in some views. Existing foliage and rocks remain instanced.
- The wall-clock scheduler allows up to 60 draws per second, independently of
  time scaling. During cinematic slow motion, blend local bone, prop, actor and
  camera transforms across adjacent poses with at most one tick of visual lag.
  Restore transforms after rendering, including exceptional exits. Contact
  always reads the authoritative pose. Morph weights remain tick based.
- Bound elapsed time to 250 ms before the game clock advances. Every simulated
  tick sees its own timestamp. Ignore suspended time, keeping real intervals
  in the draw log. A long browser pause deliberately costs game time.
- Adapt after three consecutive one-second windows of sustained mean or tail
  pressure. Ignore isolated stalls of 250 ms or more. Avoid lowering resolution
  when simulation already consumes the budget on most frames. Reassess moderate
  load after each reduction and stop ineffective reductions. Recover detail
  after eight stable windows. While reduced, refresh dynamic shadows at up to
  30 Hz with the light and map aligned. DEV can turn adaptation off.

### Verification

Local TypeScript and 102 tests in 16 focused files passed. A final 12-test
subset included exact world matrix parity for semantic joints and skin-only
connectors. The synthetic 570 ms stall yielded 15 consecutive ticks at the
7 m/s test trajectory. A quarter-speed clock test produced 60 presentation
opportunities and 15 simulation ticks in one second. Two local proxy Chromium
checks passed (strike overlap and exported performance breakdown). These
are correctness checks. Desktop and tablet FPS gains, thermal behaviour and
the original loading stall on the owner's hardware remain unmeasured.

## Phase C, Slice 5b - Batch 2 movement and shadow stability

The owner's Windows High log showed 55.76 FPS over 963 draws, a 1344 x 637
buffer on a 1920 x 911 viewport, 30 Hz shadows and 12.19 ms CPU per draw.
Submission averaged 5.63 ms and pose 2.07 ms. The 500 ms gap at frame 198
predated detailed capture. The log cannot identify its cause.

- Live presentation now interpolates fighters, bones, equipment, camera and
  field of view at one shared time, one fixed tick behind the simulation.
  Restore simulation transforms after each draw. Keep exact-step reviews at
  their authored samples. A 2 ms early-refresh allowance and whole-slot
  deadlines reduce skips around 60 Hz. Combat, IK and contact retain their
  fixed ticks. Interpolation adds up to one tick of visual latency.
- Update shadows every draw even at reduced resolution. Snap the center in
  light space and use a quarter-step margin when shrinking the coverage.
  This increases work on reduced profiles. DEV adaptive resolution and
  shadows still controls pixel and shadow-map sizes. Recovery tolerates
  occasional misses when at least 80% of callbacks use under 85% of budget.
- Downloaded logs identify the build. A bounded pacing summary includes
  the worst interval, prior simulation and draw work and the callback gap.
  DEV Performance adds main-pass skinned, transparent and opaque submission
  timing. Remaining submit time includes renderer overhead. Compare the sum
  of those four buckets with the previous submit number. Timing hooks add
  overhead during capture. Driver waits can occur in any bucket.
- Matching joint orders blend directly. Reordered or sparse poses retain the
  keyed path. A Node microbenchmark after 100 warmups measured 1,000 sets
  of four synthetic 64-joint blends packed into a reused Float64Array.
  Synchronous mean 0.135 ms. One outstanding worker transfer with resident
  poses measured median 0.205 ms, p95 0.653 ms, maximum 9.685 ms with equal
  final output. Keep this work synchronous pending browser evidence of useful
  overlap. This benchmark excludes clip loading, IK and browser scheduling.

Local TypeScript, 25 focused tests and one proxy Chromium export check passed.
A synthetic five-minute 60 Hz sequence with 1.4 ms early callbacks and 180
omitted refreshes accepted 17,820 draws. At 7 m/s the maximum position error
was below 1e-9 m with zero relative camera drift. These tests cannot confirm
device FPS, visual flicker, long-session jitter or the startup stall. Compare
matched real-time logs with DEV Performance enabled from the start.

The first Batch 2 CI run passed the animation bake and 10 Chromium checks.
Verify passed 1,516 tests and flagged a separate shadow-pass variable in the
fight-reset audit. The correction reads the existing profiler stage directly
and tests that reset clears submission tracking. TypeScript and all six
focused reset and history tests passed locally.

## Phase C, Slice 5b - Collision placement and bow continuity

The supplied screenshot showed a detached cluster of torso capsules. In a
local audit the largest endpoint discrepancy after actor placement was
4.023672 m. Rotation alone produced 0.194614 m. The attached skin still
used the old inverse bind transform when the torso was first fitted. Update
the skeleton hierarchy and then call the skinned mesh's updateMatrixWorld
before reading CPU skin vertices for calibration or final surface checks.
The DEV body view reads the displayed bone matrices after interpolation,
using scratch endpoints separate from the solver and its sweep history.

At frame 888 the supplied log recorded 14 damage with a 0.605 m blade gap
during overlapping attacks. Only the focused strike had been sampled each
tick. A missing or mismatched sweep could fall back to reach alone. Sample
both after movement, keep each hit's own window, and treat missing contact
as a miss after the late window. Existing parry and proxy rules remain.
The log establishes the gap and the overlap. The exact fight was not replayed.

A held shot now survives changes in the action picker, enemy release and
miss reactions. Dodge preserves the input and bow draw progress. Releasing
during dodge queues one shot for recovery with the original release timing
and draw share. Check legality and Energy at execution. A damaging hit,
weapon change, intercept, cancellation or encounter end clears the hold.
The dodge clip may temporarily show a carried bow.

Local TypeScript and 55 tests across eight files passed. All 18 capsule
centres were inside posed skin at three samples each for slash, crouch,
lateral dodge and walking. Three parent transforms reproduced reference
endpoints and radii within one micrometre before and after the first draw.
Tests also cover reparenting, equipment, sweep history, display interpolation
and the 0.605 m miss. These samples do not establish full surface coverage
for all morphs or animation frames.

The first browser attempt displayed placeholders with missing local assets.
After running the repository asset preparation script, a skinned Chromium
check with bow opponent 11 showed aligned torso outlines in the sampled
frame (the HUD partially covered the hero). The incoming arrow missed
during a dodge for zero damage. A 1,500 ms hold released once 700 ms after
input and dealt 14 damage. This used a fixed review clock, not a device
performance benchmark. The permanent Chromium test covers that interaction.

The initial CI run passed 1,527 tests, the animation bake and the new
Chromium bow test. Two Chromium equipment checks caught a stale inverse
bind matrix during the temporary move back to the origin for weapon fitting.
Refresh the attached skin on both transitions between arena and fitting
space, including before any grip solve. Local TypeScript and 18 focused tests
passed with the correction, including fitting gada and mace hands on a
translated, rotated model and restoring its capsule endpoints.

## Phase C, Slice 5b - Batch 3 movement timing and rendering

The owner's Windows capture on a2a907d1 recorded 52.59 FPS overall. The
1,269 profiled draws averaged 15.11 ms CPU, 7.02 ms sampled GPU, 74.24
main calls and 61 shadow calls at 70% linear resolution. Submission stages
totalled 6.15 ms. The largest interval was 399.90 ms during introduction.
At frame 987 the hero reached 7.3 m/s after a pointer replan timestamped
ahead of the simulation. This is a plausible cause, not a confirmed replay.

- Lab plans retain input time. Only fixed updates advance bodies. Fit and
  bound ordinary physical travel using the existing moving limit (7 m/s)
  before displacement. Preserve clip motion, impulses and independent checks.
- Reuse tracking vectors, placement storage and final visible bone positions.
  Refresh the bone list on body replacement. Defence snapshots still own copies.
- Bake the five spare arrows in quiver space by shared material in gameplay.
  The expected reduction is 30 meshes to six per equipped quiver. Keep arrow
  zero, hand arrow, live string, shadows, collision and Studio fitting intact.
- Log both callback entry delays around the worst interval. The delay includes
  browser scheduling and earlier work on that frame. It cannot identify the
  cause of the intro stall alone.
- Provisional resolution recovery permits up to 8% slow draws and 1.08 times
  target mean when at least 80% of callbacks use under 85% of budget. Keep
  the eight-second recovery threshold, manual override and shadow sync.

Cloud checks cover ahead-of-tick input, travel limits, callback attribution,
resolution recovery, geometry bounds, index counts and independent arrow
visibility. Compare a fresh device capture at the same settings and loadout
before attributing FPS changes. No measured post-change device timings yet.

## Phase C, Slice 5b - Batch 4 rendering and pose costs

Owner capture 27a84138 on Windows Chrome, 1920 x 911 High, seed 378630597.
The 17 complete pre-victory windows covered 828 draws in 17.15 s at 48.28 FPS.
Average callback cost was 17.63 ms with 7.45 ms sampled GPU time. Main
submission took 6.64 ms, pose 2.96 ms and shadows 1.54 ms. The worst gap
followed 582.90 ms in the intro draw. CPU measurements can include driver waits.

- Keep the opaque cover while models load. Compile the complete scene with
  Three's asynchronous shader API and draw once before revealing the arena.
  On rejection or after five seconds, fall back to the covered draw. Restart
  invalidates old completions. The frame log separates wait and first draw.
  Full pacing now excludes covered callbacks. Compare active windows across builds.
- Combine compatible rigid shield fittings and quiver straps in socket space.
  Preserve per-material shading, shadow flags, active arrow, IK and grip geometry.
  Performance capture splits main setup, inter-draw submission, equipment,
  scene completion, equipment shadow counts and material transitions. The
  submission bucket alone is no longer comparable to previous captures.
- Cache matching rotation key times per clip. Sample sparse tracks separately.
  Refresh affected leg chains after smoothing, keeping the final world pass.
- Trial resolution reduction remains available when callback time includes
  driver waits. Undo an ineffective step after sustained busy callbacks and
  block further cuts until recovery or reset. Manual controls remain available.
- With Performance enabled and ?pose-worker-probe=1, compare live aligned
  blends every twelfth draw when available. One transferable buffer is in
  flight at a time, up to 120 samples. Export packing and dispatch, kernel
  time, round-trip percentiles and maximum component error. The first trip
  includes startup and delivery can include main-thread work. The comparison
  never feeds a pose back into gameplay. Reset terminates the worker.

Tests cover warm-up lifecycle, rigid bounds and flags, animation sampling,
packed quaternion parity, cost attribution and resolution rollback. Compare
matching device captures with and without the probe before enabling offload.
Shader waits, GPU uploads and device FPS still require device measurements.

## Phase D, slices 1–4 — direct controls playtest

The skinned Lab defaults to direct controls. Use `?controls=classic` for the
previous assisted controls. Review captures and automated browsers retain
the previous bindings unless explicitly started with `?controls=direct`.
The proxy and legacy motion modes retain their original input.

- **Movement and camera.** WASD moves relative to the camera. Shift sprints,
  Space jumps, Q locks onto the opponent, V cycles the camera mode and the
  mouse or arrow keys rotate the camera. The wheel selects the sole opponent.
  Escape opens pause, restart, key bindings and touch settings. Mouse capture
  is optional. Jump and dodge use the existing clips, stamina and body controller.
- **Combat and HUD.** Left mouse or J strikes, right mouse or K guards or
  aims, middle mouse or left Alt dodges. C cancels preparation. Use 1 for bow,
  2 for sword and Tab for the equipment wheel. This loadout has two slots.
  F kicks. R selects thrust or quick shot. E selects feint or recovery shot.
  The normal HUD retains vitals, weapon, camera mode and a brief action cue.
- **Touch.** Move on the left and look on the right. Push the stick beyond
  its rim to sprint. Tap the opponent to lock or use the lock button. Gear
  opens weapon and technique choices. The pause panel supports left-handed
  layout, sprint lock, button size and opacity. Settings last for the page.
- **Chains.** Tap for a light attack, hold at least 200 ms for heavy and
  over 650 ms for charged. H requests heavy directly. Sword chains use the
  existing slash and thrust clips. Charged crush uses the heavy impact marker,
  5 Energy, 31 base damage and 1 s stagger. These values need playtesting.
  One follow-up may wait through commitment or recovery. The scheduler checks
  legality again at execution. A late jump attack requests a heavy landing
  follow-up. Sprint and dodge attacks reuse thrust and slash. The melee
  opponent considers observed retreat when deciding how aggressively to close.

This is a playtest implementation. Check crowding, jump clearances, camera
obstruction, guard timing, moving shots, sustained pursuit and touch cancellation
on hardware. Camera collision covers terrain. The Lab still has one opponent,
no third equipped weapon and no supernatural powers. Predictive interception,
clashes and binds remain in the later contact work.

Local checks used Chromium with software WebGL and a fixed review clock.
Keyboard movement and pause worked, the jump played sword-shield-jump-2,
and a charged swing out of reach was refused. With mobile emulation, the
wheel switched from bow to sword, the stick initiated sprint, and a second
finger held a charged attack. The sweep contacted the left arm for 26 damage.
At 412 × 775 the pad occupied x 230–398 and y 651–761. Both captures recorded
the unsupported parallel shader compilation warning. Neither recorded a
combat invariant breach. These checks do not establish device performance
or Android acceptance.

## Phase D, slices 5–8 — Hybrid controls playtest

The Dec 22 direct-mode capture on build fc1c318b showed 59.80 FPS, two
missed arrows out of three and 22 speed warnings while the hero was
marked ready. The manual driver had used the average pace of a planned
move to check for rest. Stick travel has no planned move. Both direct
modes now use measured body velocity when settling after a run.

Hybrid is the default in normal skinned play. Select a mode in Pause to
restart with Hybrid, Manual (`?controls=direct`) or Classic
(`?controls=classic`). Classic has a mode selector in the toolbar. Use
`?controls=hybrid` for explicit Hybrid review and automated captures.

- **Camera.** Hybrid restores the cinematic director and its action cues.
  Drawing brings the view over the shoulder. Dragging the arena temporarily
  offsets the view. A held stick keeps its heading through camera changes.
  Tap the opponent for target-relative footwork and tap again to unlock.
- **Archery.** Tap Strike for a legal quick shot. Hold to track the torso.
  Drag the same finger up for head or down for legs. Release to shoot.
  Slide toward Cancel until the label changes, then release to lower the bow.
  Drag distance scales with screen size and the reticle follows projected
  body height. Shot geometry, stamina, travel time and enemy reactions still
  determine the result. A brief slowdown on precision drag is opt-in.
- **Movement.** The stick has an 8% dead zone. Speed ramps through 0.85,
  2.2 and 4 m/s at 30%, 60% and 90% throw, reaching 5.35 m/s when fresh.
  Body limits still apply. Hybrid increases input acceleration and braking
  within those limits and eases into the draw slowdown over 360 ms.
- **Layout.** Strike, Guard, Dodge and Jump form the thumb cluster. Gear
  holds weapon choices and techniques. Pause provides mirroring, size,
  opacity, inset, height and sprint lock. These settings last for the page.

A staged Chromium check used seed 957222268, a fixed review clock and
emulated touch. The reticle moved from torso to head. A slide cancelled
the first draw. The second shot while moving dealt 6 damage after a dodge.
The log recorded no speed violations and one unsupported shader extension
warning. The isolated button layout check found no overlap at 1163 × 632,
820 × 1180, 390 × 844, 740 × 360 and 320 × 568 with either handedness at
default offsets. Physical touch feel and performance still need device review.

## Phase D follow-up — short flights, steering, tactical aim and landscape

The build 44907131 diagnostic stopped on turn 15 as the opponent started
rakshasa_recover. Release at +254 ms and impact at +301 ms left 47 ms in
flight. The earliest clash was +272 ms and the latest +271 ms. The encounter
now omits the impossible interception while retaining the projectile and the
other legal defenses. Regression tests reproduced the exception at 38, 40
and 47 ms before the fix. The solver still rejects malformed requests.

Hybrid starts the reticle at the mean of the torso volumes. The first
volume sits near the neck. The stick and camera keep their earlier mappings.
Drag Strike around the projected body to refine the aim. Short outward
drags scale to the available screen space. A small cursor adjustment near
arms and legs leaves the final hit to the camera ray and swept projectile.

The diagnostic contained no movement invariant warning. Separate movement
checks cover running against another fighter and reaching the arena edge.
Hybrid now sheds blocked velocity, clears stale steering on commitment and
eases sprint lock as the thumb returns to neutral. These are targeted fixes.
The reported intermittent movement still needs confirmation on hardware.

In portrait touch mode, tap Landscape or choose Use landscape from Pause.
Hybrid and Manual request fullscreen and orientation lock on that gesture.
On browsers without rotation permission, turn the device manually. Exit
landscape in Pause releases the lock. Chromium layout checks covered both
handedness settings at five sizes and the denied-rotation fallback.

## 7b.2 — Predicted melee interception

During the last 200 ms of a melee hit, a timed weapon deflection can steer
the parry or block pose. The Lab projects the incoming prop's translation
and rotation up to 65 ms ahead, capped at the authored impact. A projected
crossing leaves the guard in place. Otherwise the closest pair supplies
the correction. Swords use the grip-to-blade effector. Shields and hafted
weapons use the nearest surface. Paired arm rotations preserve a two-hand grip.

Each blow sweeps the actual props after steering. The first measured touch
provides the effect position and a combat log entry beginning with "guard"
under "contact". A forecast alone never registers contact. Review both
directions, a shield block, a two-hand guard and a miss with the DEV prop
outlines and trails. Compare the logged time with the impact and inspect
the grips and follow-through.

The timing grade, damage and counters remain authoritative. An unreachable
guard can still receive a timed parry without a measured crossing. Kicks,
dodge and projectile interception keep their existing paths. Physical
separation, recoil from relative force and trades belong to 7b.3.

## 7b.3 — Weapon clashes and guard breaks

In the skinned Lab, a timed melee weapon defence needs a measured interception
before the incoming weapon reaches the body. An uncovered guard spends its
committed cost but earns no perfect reward. Kicks and projectiles retain
their own rules. Legacy encounters keep timing-only resolution.

WeaponContest compares the authored swing impulse with resistance from
muscle, stamina, condition, guard leverage, shield and timing. Condition
defaults to full until equipment wear is supplied. The multipliers and
recovery durations are initial tuning values. A held early block retains
the existing chip damage. A knocked-aside guard gives partial protection.
A breakthrough or stagger removes that protection, but still requires a
body hit for damage. A successful deflection turns the weapon away.

Two active melee swings use swept prop geometry. Comparable impulses stop
both swings. Above a 1.35 ratio the stronger swing can continue toward the
body. Earlier body contacts take priority and independent hits due together
can trade. Recoil steers the losing arm from the contact point for 180 ms.
Sustained binds are separate work for 7b.3b.

For gameplay review, compare the same gada swing against an early sword
block and a perfect parry. Then try two swords attacking together. Look
for the guard result and impulse values or a weapon clash in the combat
log. Inspect the hand grips and follow-through on PC and tablet.

## 7b.3a — Opposing bodies and weapon penetration

1. Skinned Lab fighters keep their existing ground radii. At close range,
   bone spheres cover both posed bodies through the fingers and toes.
   Corrections move the remaining movement path too. Crossed limbs can
   slide apart if that takes less travel than backing up. Ranged targeting
   still uses the original hit volumes.
2. During the active window, each blow tracks the moving opponent and the
   equipped prop. Sword edges and axe bits score cuts, sword points score
   thrusts and blunt heads score impacts. Hilts, guards, shafts and boards
   are solid. Kicks keep their own foot sweep. Guard and clash ordering
   uses the time of the first scoring contact.
3. A damaging hit on the measured region can admit the same edge by up
   to 35 mm or the same point by up to 60 mm. These initial tuning limits
   fade to zero over 120 ms. A new blow clears the previous allowance.
4. After sampling, use the hand and shoulder chain to move held props
   clear, including support grips. Recheck the bodies and yield space
   if the arm cannot withdraw the weapon. The Lab review data and combat
   log include opponent contact statistics. Body values measure spacing
   corrections. Prop values measure penetration of the collision volumes.
   Residual ticks count excess above 3 mm after correction. The worst
   residual identifies the weapon, part, region and simulation time.

These measurements approximate the animated skin. They cannot certify
mesh clearance between simulation samples. For PC and tablet review, check
a rush, idle crowding, a guarded swing, a successful thrust and recovery.
Watch for arm or foot sliding and compare any visible overlap with the
contact and outcome entries. Sustained weapon binds remain in 7b.3b.

## Real-time defense and counter contact after 7b.3a

The skinned Gameplay Lab checks the player and opponent by the same rules.
Timing selects an attempt. Each accepted opening or automatic riposte
gets a separate sweep from 80 ms before its cue to 60 ms after it.
Only the first damaging surface to meet an exposed region scores.
A miss spends the opening and completes recovery without a hit reaction.
The counter log records the struck part, timing and damage or a miss.

A guard must intercept the attack before body contact. A stopped block
or parry has no body damage, superseding the earlier chip rule for real-time
guards. A broken guard still requires body contact. Kicks use the kicking
foot. A sword or board answering an arrow checks the swept tip against the
moving guard. Arrow-on-arrow interception keeps its trajectory solver.

Dodge timing still starts movement immediately. For an evade reward, the
incoming path must threaten the pose at input and miss the moving fighter.
A touched dodge is at best a partial graze. Perfect feedback and energy
wait for the result. The pre-dodge pose is a stationary reference and does
not predict what the defender would otherwise have done. The abstract
legacy view has no posed contact checks.

## 7b.3b — Weapon binds in the skinned Gameplay Lab

A balanced clash or the final blow of a weapon block can start a bind.
Crossed weapons must stay in contact across at least three samples and
50 ms of live motion. Hit-stop adds no settling time. Fast crossings,
parallel weapons and shield blocks keep their usual responses. Losing
contact ends the contest. The arm solver steers both grips while body
clearance remains active.

The pressure bar shows the advantage. Each fighter braces by default.
Strength, remaining stamina, grip, weapon condition, mass and distance
from grip to contact determine how much force each can apply. The AI
responds after its perception delay. Tap a button or use the number row.

| Key | Action | Effect |
| --- | --- | --- |
| 1 | Push | Spend extra stamina to force the opponent's weapon aside. |
| 2 | Redirect | Turn a push into a counter 90–390 ms after it starts if you have at least half the opposing force. A failed attempt loses leverage. |
| 3 | Close strike | Attempt a counter within 1.65 m with at least 28% pressure advantage. |
| 4 | Break away | Release and step back as far as the arena allows. |

Winning through pressure or exhaustion opens a 700 ms counter window.
Redirect and close strike attempt the equipped counter immediately.
Every counter needs its own body contact to deal damage. An unresolved
bind times out after 2.6 seconds. The combat log records entry, lever
lengths, choices, force, pressure and exit. The Binds summary includes
candidate, entry and separation counts.

## War-hammer rapid slash and clearance audit

A staged rapid slash with opponent 1869204211 started 1.85 m from a
stationary hero. The old thrust animation planned a 0.69 m stop. Prop
clearance requested 42 mm of separation 87 ms before impact. Both prop
and body corrections followed. At the cue the fighters were 1.05 m apart
and the hammer face missed. The original player log has aggregate contact
counts, so the cause of each push in that fight cannot be reconstructed.

A blunt slash now prefers reachable sweeps or overheads before comparing
clip timing. The same staged attack used axe-downward, planned a 0.93 m
stop and reached 0.94 m at the cue. The hammer face touched the left arm
10 ms after impact and dealt 6 damage. This was one staged comparison.
The planner still allows a miss and preserves the original hit count.

Weapon sweeps interpolate both boundaries of the active interval, including
the last partial simulation step before a miss. The stationary dodge check
uses the same interval. Neither increased reach nor extra recovery time
contributes to damage. In the combat log, clearance entries during an attack
identify body or prop, surface, part and region for requests of at least
5 mm. They report requested separation, which can differ from travel near
the arena edge. A sweep touch and the corresponding outcome establish
whether a damaging surface connected and what damage it dealt.

## Attack footwork regression, 23 December

At 93.567 s in the war-hammer log the approach requested 388 ms for
0.97 m. Physics assigned 780 ms. The attack was already playing. The old
layer timer only covered attacks carrying a prior run and used the
requested duration. The R3 tests covered the plan and R1 covered foot
locking, but neither exercised that handoff.

For compact swings the controller now signals the actual approach, step
or braking motion, and gait speed controls the leg blend. The spine carries
the upper body's turn. The clip still supplies its own weapon motion.
Kicks, jumps, spins, long lunges and clips without a reviewed walking
blend retain their own leg animation. Contact and timing rules are unchanged.

In one staged rapid attack per version with opponent 1869204211 from
1.97 m, mean planted-foot speed went from 2.048 to 0.421 m/s. The share of
plant time over 0.15 m/s went from 94.2% to 45.7%. Residual slip remains.
Both swings missed. The initial placement of the actors in the harness
caused a teleport warning before the measured approach.

The root motion tests exercise both logged approach durations through
the physical controller and protect full-body clips. The Chromium feel
test checks each fighter's movingStrike samples when at least 0.35 s of
plant time is available. The initial regression limits are 1 m/s mean
or 80% visible slip. These catch severe skating and are not quality
targets. A run without enough eligible plant time skips that assertion.

## 7b.4 — Reactions on weapon contact

The skinned Gameplay Lab uses the measured surface normal and the relative
motion of the two contact points. When the normal is undefined, relative
velocity and then the line between the fighters supply a direction. A
deflection also carries the incoming blade along the guard. Both fighters
respond to the same contest. A sustained bind takes priority over rebound.

The stopped weapon returns toward its swept contact point, with a bounded
correction. The driving weapon yields slightly on its own path and still
needs a body contact to deal damage. Recoil travels from wrist to elbow to
shoulder. Paired pivots preserve the support grip. A directional reaction
clip adds spine, chest and neck rotation over the current action. A procedural
torso kick covers unavailable clips. The normal self-collision pass follows
the arm correction. Recoil never translates the fighter root.

The initial visual recovery ranges from 130 ms for the attacker driving
through a staggered guard to 600 ms for the staggered defender. Existing
combat timers still control the next legal action. A new attack, dodge,
hit, defeat or weapon change clears the old weapon correction.

For PC and tablet review, compare a heavy gada against a sword on a perfect
parry and an early guard. Look for different blade travel, a yielding guard
and stable planted feet. Check a two-handed clash, a sustained bind and a
quick counter for hand separation or a pull toward the previous contact.

## Footwork in attacks, movement on the run and visible injuries, 24 December

## Jump, dodge, pressing and either hand, 24 December

Reported: a jump floats and is cut by a run; a melee fighter with breath to
spare does not press a winded archer; a dual wielder strikes with one hand.

**Which action wins.** Hit and defeat, then an attack or the next defence,
then a dodge, jump or guard under way, then the idle and the walk. A tap is
enough. `LabActionStates.commit` holds a defence to its end; an idle asked for
meanwhile (a change of the fight's phase did) waits. A press while the body is
busy is kept 350 ms (`evadeWish`) and starts when the body is free, whatever
the phase. A jump or dodge follows the stick.

**The jump** (`actors/JumpArc.ts`). The clip gives the height; the body leaves
the ground at the speed that takes, with the run's velocity, and falls under
one gravity (12.5 m/s^2; the clips fell at 5 to 10). It lands where that path
meets `arena.groundHeight`, so a drop is a longer flight and a rise a shorter
one, and the clip plays at the rate that brings the feet down then. Vaults and
climbs are not in this: the arena has nothing to climb and scenery has no
collision shapes yet.

**Pressing** was a general fault, not one character's. The run aimed where the
target stood and braked there; it now steers at where a hand-moved target is
going, 20 times a second. An arrow it has no answer to no longer stops it. A
winded target (`CombatRead.targetWinded`) is a reason to attack: personality
sets how deep into its own reserve it goes.

**Either hand.** Dual swings have mirrored copies made on load; the blade that
strikes is the one measured for reach, contact and force. The feet change
places over 0.34 s (`legsSwitch`). Two blend faults made that a snap: the legs
could not settle longer than the rest, and a source change was read as a
second jump one frame later and cut its own blend.

Measured in short scripted runs: ground jumps on a tap ran 395 to 692 ms to
landing, none cut; on uneven ground two landed 7 cm up and 4 cm down, on it.
A winded archer walking away was reached and struck twice in 12 s. Peak foot
speed in left swings 5 and 17 m/s, right swings 9 to 18. Not checked: win rates,
other builds, mobile.

### Sliding in attacks

The owner's log showed feet sliding while attacking. Four causes were
found and changed:

- Body clearance moved fighters by up to 286 mm in one tick. Crossed arms
  no longer move the bodies, and a real overlap clears at 1.8 m/s at most.
- A fighter kept following its target after its own clip had planted its
  feet. A clip on its own footwork is no longer dragged. The planned
  approach ends once the two bodies touch.
- Two overlapping attacks shared one approach plan. Each strike keeps its
  own (`lastStrikePlan` in the strike context).
- A planted foot out of the leg's reach slid along. It now takes a step,
  with clearance under the swinging foot.

An opponent starting an attack also set the other fighter back to idle and
cut off its dodge or jump. That action now plays out.

### Movement

- `movement/Traversal.ts` holds the rules. A jump leaves the ground with the
  body's own velocity, changed by one push toward the stick, and lands at
  that speed. From 2.2 m/s it uses a running-jump clip.
- A dodge from 2.9 m/s is a dive, a tucked roll or a lunge, by weight,
  muscle and stamina. It covers the clip's own ground, or falls back to the
  short dodge when there is no room.
- The opponent in the way shortens a jump and never refuses it.
- A sprint turns the body the way it runs.
- An empty reserve leaves the fighter out of breath until 22% is back. The
  player can then only walk at 1.7 m/s, which recovers at half the standing
  rate. The opponent keeps its existing tired slowdown.

### Attacks at any distance

Manual melee attacks are never refused for distance. Out of reach, the
swing uses the clip's own lunge (limited to 0.7 m past reach) and the
body's momentum. It does not run to or turn after the target. The opponent
ignores such a swing unless the two close to within 0.9 m of its reach.
The dodge and parry window bar has been removed from the HUD.

### Injuries

`combat/BodyCondition.ts` adds up the damage each region has taken during
the fight. Both fighters use the same rules, and damage is unchanged.

| Condition | What it shows |
| --- | --- |
| Leg | The injured pack's walk and run, mirrored for the left leg; up to 35% slower; no sprint, dive or high jump once it limps |
| Arm | The torso sinks to that side |
| Torso | The torso curls, with an injured idle; an empty hand goes where that clip takes it |
| Head or neck | The head hangs |
| Low health | From 55% it hunches; badly hurt, it drags a leg |
| Tired | Heavy breathing, a stoop and an unsteady idle |

Strafing keeps the weapon's own clips, because the injured pack has none.
Add `?condition=limp-left` to the Lab address to review one condition
(`limp-right`, `tired`, `hurt`, `torso`, `head`, `arm-left`, `arm-right`).
Six hit reactions for ribs, stomach, kidneys and head joined the pools.

## Collide and slide, and ground with slopes, 24 December

Every way a fighter is moved (steering, planned runs, dodges, lunges, shoves,
body separation) ends in one kinematic controller,
`movement/CollideAndSlide.ts`, called once at the end of
`CombatMovementController.update`.

- **Sweep, not overlap test.** An upright cylinder is swept from where the
  body last stood clear, so a fast move does not pass through a thin thing.
  It stops a skin (5 mm) short, and the rest of the move goes along the
  surface, at most four surfaces a move; in a corner it stops.
- **Speed follows.** Speed into a surface is lost, speed along it is kept, and
  steering is turned along the surface while it is touched. Square on to a
  round surface, 30% of the speed takes the body round it.
- **Overlaps** (coming down beside a stone) are worked out at 2.5 m/s, not at
  once. A body held by a surface gives no ground: the other body is moved.
- **Height.** Rises up to 0.3 m are stepped onto, at 4 m/s. Ground rising more
  than that within 0.3 m is a wall. A drop of more than 0.2 m is a fall under
  gravity, with the speed kept and nothing to push on. A jump clears whatever
  its real height clears, and lands on what is under it.
- **Placing is not moving.** Only `rehome` places a body without a sweep.
- A wall, ledge or step can be added as one more `Solid` (a cylinder today; a
  box needs its own sweep in the same function).

The arena is 12 m in radius (was 9.5 m), with a mound (0.9 m), a flat-topped
terrace (0.7 m), a hollow (0.4 m) and two low stones (0.45 and 0.5 m). The
centre and one quarter are flat. Grade changes pace, acceleration, braking,
shove distance and stamina (`movement/Slope.ts`). `?lab-ground=flat` is the
level arena without stones.

Measured in the browser, one run: climbing the mound 1.8 m/s against 3.5 m/s
down it; a run square into a stone slid round it, never closer than the body's
radius; a running jump landed on top of the stone still at 3.25 m/s, then ran
off the far side and fell to the ground.

Known limits: an arrow aimed at a leg just behind the mound can pass through
its top; arrows do not hit the stones; the enemy does not plan a way round a
stone, it slides round. Whole fights on the new ground were not run.

## Feet, falls and arrows on slopes, 24 December

From the owner's play-test: bodies floating on slopes, falls that floated and
froze, and arrows that left in another direction than the bow pointed.

- **Feet.** A foot followed the slope only while the other was held. Between
  steps, the foot the body rests on is now the reference. A rolling body is
  grounded by the ground under its hips, not under its feet.
- **Falls.** A death clip is made for level ground and may carry the body 2 m
  from its actor. As the hips come down, the whole body is turned to the slope
  under it and set at that ground's height (`LAY_ON_GROUND`); the ragdoll then
  settles onto the real ground. Before, hips that had to drop further than
  the 0.35 m a settle allows were put back and stopped at once (the likely
  freeze; read from the code, not reproduced).
- **Rest.** Contact damping comes on from 0.8 s to 2.4 s
  (`RAGDOLL_CONFIG.calm`), so motion dies away before the ragdoll sleeps. A
  fault eases back over 0.5 s.
- **Arrows.** The arrow leaves along the drawn arrow, always. `aimBows` gives
  each archer the flight its shot wants on every tick (stray, lead and nerve
  included), and the spine turns the bow onto it, left and right and up and
  down, on the pose shown. The turn is limited: 240 deg/s, a fifth of that for
  0.45 s after a blow, down to 45% with a hurt arm or torso. What the bow does
  not reach in time is a miss.

Measured in the browser: settled shots left 0.1 to 1.1 deg off their aim (4 to
7 m, up and down the mound); one half-drawn at 1.3 m was 10 deg off and
missed. A fall on the mound's side came to rest with the head 12 cm and the
hips 20 cm over the ground (11 and 18 cm on the flat). Running across the
slope, the lower foot's median height was 4.6 cm (7.0 before, 4.6 on the
flat). How often a hurt archer now misses over whole fights was not measured.

## One line from marker to arrow, and arrows stopped by the ground, 24 December

The owner's rule: as a gun's sight, barrel and bullet are one line, so are
the marker, the bow and the arrow.

- **One aim point.** The point under the marker (`markerPoint`) is what the
  bow is turned onto from the draw to the release; before, a held draw pointed
  at the opponent's chest. The marker now stays until the arrow leaves and the
  view holds with it. The shot's lead, stray and nerve move that one point, so
  marker, bow and arrow move together. The bow points above the mark by what
  the arrow drops on the way.
- **Not there yet.** The marker is wide and faint while the bow is more than
  2 deg off it, and reads BLOCKED when the ground or a stone is in the way.
- **Steady.** A bow on its mark is held there through a change of clip
  (`AIM_SOLVE.steady`); a shaken or hurt archer still comes back slowly.
- **Ground and stones.** `firstGroundContact` sweeps a flight against the
  heights bodies stand on, stones included. The hit test and the arrow drawn
  both use it. Earth holds the arrow, a stone breaks it.

Measured in the browser, aiming off the body's middle, once drawn: the arrow
was at most 0.4 deg off its aim up to the release, and four shots left 0.2 to
0.5 deg off. A shot let go low met the ground where the log says. Stones and
the mound were checked in unit tests on the real arena, not in a live shot.
The opponent does not yet look for a clear line before it shoots.

## Feet that stay down, and a held bow that draws, 24 December

Owner: feet still slide; the bow shows "charged" with no draw or marker, then nocks and shoots on release.

**Why feet still slid.** The foot lock held feet well while it ran, but was switched off or let go in these cases:

- *Turning on the spot.* The general turn clip was faded in by the turn's speed, which made the body count as neither walking nor standing. A fighter keeps turning to face the other. Turning is now standing: held feet that step round.
- *Coming to a stand.* The touchdown guess had no history on the first standing frame, called both feet up and let both go. Planted feet now stay down, and a foot in the air is brought in with a step.
- *A catch-up step with the other foot in the air.* The carrying foot now waits (up to `waitReach`).
- *Sprint landings.* The clip called the foot down late. A foot pressing on the floor with the other in the air is now planted.
- The leg smoothing ran after the feet were placed and could carry a toe through the floor (6 of 1616 walking foot frames before, 0 of 1434 after). `keepAbove` puts it back on top.
- A foot is no longer held to a place more than 0.8 m away (after a rehome).

Measured, same scripted run on flat ground, before and after: standing frames with neither foot held, hero 146 of 332 to 9 of 314, opponent 523 of 1078 to 1 of 990; sprint frames with a foot on the floor that were held, 23 of 59 to 73 of 82. Feet resting on the floor but moving faster than 0.5 m/s: standing 8.6% to 3.0%, walking 24% to 18%, sprint 49% to 26%; running rose 12% to 22% (toes that were under the floor, and so not counted, now rest on it). In a scripted duel, standing: 12.7% to 1.1%. These are single runs.

**The bow.** A press while the hero was struck, recovering or defending started a hold but no draw, nothing tried again, and letting go fell back to the quick shot. Now a held press draws as soon as the body is free (also after a blow breaks the draw), the label reads "Wait" until then, and a hold of 200 ms or more that never drew looses nothing ("NOT DRAWN"). A tap is still the quick shot. Measured in a live fight, pressing as the hero is struck: 5 of 5 long holds drew, 6 of 6 short ones loosed nothing.

Open: pushing off into a sprint, the back foot reaches its limit and still slips (about 0.9 m/s for 0.12 s); the enemy's fast slashes still step with both feet close together; knee smoothness after these changes was not measured.

## Hits on the move, blows in a dodge, and feet fitted to the skin, 24 December

- **A blow taken on the move** plays on the upper body, over legs that keep walking, running or braking with the body. Hits were the one reaction never layered: their clips stand on planted feet and were dragged along for up to 2.3 m. The stepping reaction starts only from a stand (under 1 m/s).
- **A blow taken in a dodge or roll** no longer cuts it to a standing hurt pose. A light one is shown over the dodge, which keeps its travel. A heavy one taken off the feet staggers the body as it comes up; on its feet, at once. A dodge pressed too late for a blow that then misses is played after it instead of being dropped.
- **Ground contact comes from the drawn skin** (`BodySkin`). The contacts used to be placed on the lowest foot joint, about 3 cm inside the foot, with one fixed height taken off: right for a flat foot only. A tipped foot was drawn 2-3 cm up while every internal check read zero. The body's lowest surface in rolls and falls was its hit spheres, wider than the body.
- **A lift held longer than gravity allows is the recording's drift** (`GROUND_LIFT.longestFlight`): a death clip lay 8-9 cm over the floor for 1.7 s.
- **A stepping foot keeps its height** through the solver smoothing.
- **Shadows meet the feet**: their bias had moved them off the body.

Measured on the drawn skin, one 26 s run before and after: hero standing 1.9 -> 0.0 cm (median), enemy wind-up 2.6 -> 0.0, enemy quick attack 2.7 -> 0.2. A falling body lying down: 8-9 -> about 1 cm. In hits on a moving body the planted foot moved at 0.1-0.8 m/s while the body braked from up to 2.4 m/s. Known: the body dips up to 6 cm into the floor for about half a second as the ragdoll takes over.

## Knocked down and up again, 24 December

A heavy blow puts a body on the ground when it has no feet to stagger on (`combat/Knockdown`), the same for both fighters:

- **In a roll**: the roll breaks into a tumble, entered where the tumble's hips are turned most like the roll's.
- **At a run (from 2.6 m/s)**: a fall chosen by where it was struck and from which side (head, side, legs, a trip, flat on its face, thrown back), carrying the body's own speed; further down a slope than up one, and swept down on the spot with no room ahead.
- **A body blow it cannot step out of, standing**: to its knees and up again.
- Any other blow, standing or walking, staggers as before. A light one never knocks down.

While down or rising it cannot be struck, cannot act, and the opponent waits. It is not put down again for 8 s.

**On the ground.** The body lies along the slope (`layOnGround`) and its drawn skin rests on it (`restOnGround`). Each hand and foot the clip leans on is put on the ground under it, palm and sole turned to the slope (`leanOnGround`). What a hand holds is turned about the wrist to stay out of the ground (`keepOut`); it has the last word there, so the weapon-against-own-body correction is off until the body is up. A two-handed grip lets the second hand go to break the fall.

**The clips.** Most were already in the library, unused: `hit-hit-to-the-legs`, `hit-livershot-knockdown`, `hit-fall-flat`, `hit-sweep-fall`, `hit-shoulder-hit-and-fall`, and the get-up from the back `ual2-laytoidle` (1.53 s). New (pack `knockdown`, four clips): a run struck in the head and in the side, a trip, and a quick get-up from the front, which the library lacked (its others take 2.7-11 s). Six standing hits of the Hit pack that no fight used are in too: two to the body, one to the kidney, three heavy ones for the head only.

**More of the hits show.** The clip leaning best with a blow was always the one taken, so most of the library never appeared. Any clip that leans nearly as well may now answer it (`fittingReactions`). The same 14 heavy blows: 5 different clips before, 9 after.

Measured live on the drawn skin, one fall of each kind, on level ground and on the mound (up, down, across): the median body point on the ground within 1 cm, the worst 6 cm in for a few frames; hands leaned on within 2 cm of it; the weapon 2 cm over it, 1 cm in at worst. From blow to feet: 1.5-2.8 s.

## Eleven observations: falls, feet, bodies, limps, stamina, archers, shields, charges and ducks, 24 December

The same rules for both fighters throughout.

1. **Falls.** At most one full knockdown per fighter per fight (`KNOCKDOWN.perFight`). Clips play at 0.95-1.1 of their own speed (was 1.15-1.35). Falls and get-ups are drawn from several, mirrored ones included, never the last one again. Blow to feet: 2.6-2.9 s on level ground, four kinds of fall.
2. **Feet at rest.** The standing foot's reach is measured along the ground and is 12 cm (`STANDING_FOOT_LOCK`): with the height counted, a foot on a slope was nearly out of reach where it stood. Corrective steps over 15.6 s, left/right: tired 45/26 to 0/1, unhurt 2/15 to 0/1.
3. **A dead body stays a ragdoll** (`LabRagdoll`). It is handed over as it meets the ground, is never pulled to the clip's last frame, and loses its motion over about 2-3.5 s. Friction is Coulomb's; the distance limits add no energy.
4. **Limps** only with a hurt leg, mirrored to the worse one and blended in. The player's walk slows with it too (3.25 to 2.1 m/s on a fully hurt leg); only the opponent's did.
5. **Stamina** is the body's and its tier's, never the weapon's.
6. **Each effort has its own cost and recovery** (run, dodge, jump, swing, heavy, draw, guard). Recovery is quick at the start of a fight and slows as it goes on and with wounds.
7. **Archers.** The opponent nocks and draws by the player's rules (`bowPace`): skill, tier, tiredness and a hurt arm set the pace, and any hit breaks the draw (a heavy one loses the arrow). Nock and draw: enemy 977-1007 ms, player 965-975 ms.
8. **Shields** stop an arrow wherever it meets them, raised or not; it stays stuck in the shield. Raised, the shield arm goes between the chest and the archer (`coverFrame`).
9. **and 10. Charges** (`LAB_CHARGES`, `CHARGE`). A run goes on into a leap, a jump cut or a slide under the guard, ending in the blow: one clip, begun at the pace of the run. What the run has over the clip's first strides runs out in 0.4 s (`handOver`); added whole, it put the body in the target's face 0.8 s before the blow. The opponent decides as its run begins, by its temper; the player's is an attack at a sprint. Not when lame or under 35% stamina. Four of four landed as the blow did.
11. **Ducks and counters** (`DUCK`). A dodge with no direction goes under a blow that passes overhead; an opponent with a blade does so by its temper. The old duck bobbed 19 cm and was rising again after 0.3 s; this one takes the hips down 43 cm in 0.25 s. A blow no longer re-aims down at a body that ducks. A counter goes in as far as its own blade reaches.

**The blade's path.** `bladeAt` left out the hips' own rise and fall (up to 30 cm in a lunge), and `strikeAhead` the attacker's tilt toward a taller or shorter target. Every dodge was chosen against a blade 10-30 cm off, and every strike's stopping distance came from the same poses. `evasionBody` now also goes over from the pose the body has.

Measured in short duels only. Not seen live: an opponent ducking (same code as the player's). Known: the quiver's strap is rigid and stands off a bent body.

## Owner review, 25 Dec 2026: ragdoll, broken swings, blows that did not count

**Blows that touched and pushed but did not count.** The two-handed clips'
strike times were at the top of the wind-up, 20-200 ms before the real cut.
The scoring window closed before the blade came round, and the stop distance
was measured there too, so the fighter stood too close and its haft pushed the
body. Strike times are now the measured cut (`SkinnedWarriorMotions`), three
clips that never cut ahead left the pools, and `tests/strike-markers.test.ts`
poses every strike on a real body and weapon to hold it. A hilt, haft or flat
driven into the body counts as a knock at 0.4 of the damage
(`WeaponSurfaces.KNOCK`), and the window stays open 80 ms after the impact
(was 50). Measured with the hero standing still against greatsword, gada and
battle-axe: 27 of 28 blows hit, none pushed without counting.

**Ragdoll.** The skeleton is the same one, so nothing needed retargeting. The
skin helpers in the forearm and shoulder were frozen at the hand-over
(`StudioPosePreview.syncSkin` now carries them), and hips, shoulders, neck,
wrists and ankles had no range. `LabRagdoll` now holds every joint inside the
FK's own calibrated freedoms: knees and elbows are hinges and the thigh or
upper arm rolls to line them up. Limits turn both sides of a joint by leverage,
so they add no push. Limbs are capsules as thick as the body's own skin and
keep out of each other and the trunk. Dropped weapons still do not collide
with the body.

**Struck while attacking.** The swing was swapped for the hurt clip over 0.1 s.
`PoseLayers.breakOff`: the swing runs on with its momentum dying away, the blow
is added on the torso at once, and the body comes round into the stagger at a
limb's own pace (0.2-0.65 s, longer from a kneel). Peak speed of the weapon
hand after the blow, eight like-for-like hits: 9.9-22.4 m/s before, 3.9-14.3
after.

## Owner review, 25 Dec 2026 (second): the bow's pace, get-ups, black frames, 7c

**Nock and draw** took about 970 ms fresh and 1.5 s hurt and spent: the owner's
rules of 24 Dec counted both tiredness and a hurt arm twice. `BOW_PACE` now
sets one pace from skill, tiredness and the arm: 666 ms fresh for the player
(measured), about 1.1 s at worst (computed).

**Letting go looses at once.** A fairness rule gave the target 600 ms of
warning counted from the let-go, so an arrow left 0.36-0.54 s late at a shield.
A draw already seen is its own warning (`shownTicks`, `fairHitOffsets`): the
arrow leaves 34 ms after the release (measured against a shield bearer). A tap is a
shot at once; its arrow leaves the moment it is on the string.

**Black frames.** Adaptive quality resized the canvas after a frame was drawn,
which empties it. The change now waits for the next draw (`pendingDetail`), and
a window resize draws at once. Canvas left empty: 11 of 15 size changes before,
0 of 15 after. The camera is also kept out of columns, ground and fighters
(`ViewClearance`); unit tested only.

**The bow in the hand** eases to a new hold at a limb's pace instead of
snapping to it (`StudioLiveBow.turnInHand`), and hurt or tired archers keep it
in front of the body. Jumps while idling: hurt 10 and tired 12 before, 0 after.

**Get-ups** go by what is left in the body (`vigour`: stamina and wounds). It
sets how long the fighter lies there, the pace, and which clips it can use: a
fresh one may roll through the fall, a spent one gets up in stages. Struck in
the head: 2.5 s fresh, 3.5 s tired. Struck flat: 1.3 s fresh, 4.2 s tired.

**A shield is dropped at death** and falls as the other props do.

**7c: wear, breaking, arrows knocked aside.** `WeaponWear`: each contact costs
a weapon or shield some condition, by its force against what the item can take.
A worn item holds less in the force contest. It breaks only under one blow past
toughness x condition, so a sound one never does. The shield then falls and
takes its guard with it; a weapon snaps (`PropBreak`) and its stub does half
damage. Condition lives in `EncounterActor.weaponCondition`; carrying it from
one fight to the next is left to the story mode. `?wear=0.3` starts a review
fight worn. A guard is brought to the arrow's line in its last 45 ms
(`arrowLine`); where blade and arrow really meet, the arrow glances off,
tumbles and lies on the ground (`knockAside`). Live: 4 of 5 timed guards met it.

Known, and the same in the build before: a timed guard often misses a melee
blow (1 of 9 held in this build's short runs, 1 of 5 in the last one's), and a
leg can flick for a frame as a dying body goes over to the ragdoll.

## Falls by physics, a ledge, fall damage and impact effects, 25 Dec 2026

**Falls.** A blow gives the struck body real speed from its force and the
body's mass. A clip plays only while there is ground under the body. Over an
edge the ragdoll takes it with the speed it has, for as long as the drop lasts
(`Landing.ts`, `EDGE_FALL`). The speed at contact decides what follows:
stumble, roll, hard fall or death. A fighter gets up only once at rest, by a
clip that matches how it lies. A killing blow follows the same path. The
ragdoll used to fall at about 1 m/s because its joints cancelled the whole
body's motion; that motion is now kept apart (`drift`).

**The terrace** (`ARENA_TERRACE`, `terrace.ts`): a 3 m stone deck with a ramp.
Opponents walk round to the ramp (`Route.ts`).

**Fall damage** goes by landing speed, the same for both fighters
(`sufferHarm`). Live: an opponent knocked off landed at 7.4 m/s and took 13;
the hero running off landed at 8.7 m/s, rolled and took 12.

**Guard.** A timed guard now goes to where the blade passes nearest
(`GuardInterception`), not to where it will be at the horizon. Live, guards
80-130 ms ahead of a sword or greatsword: 8 of 8 held.

**Pace.** Knockdowns, stumbles and get-ups run slower.

**Effects.** `ImpactBursts` (flash, smoke, ground dust, one pooled light) and
a refracting shockwave in `AirWake`, scaled by the contact's force: parry,
block, clash, break, heavy hit, charge landing, a body hitting the ground.
Off for reduced motion as before. A broken shield falls as separate boards
(`splitShield`). The white flash on a struck body is about half what it was.

**A chase that never struck.** An opponent ran to where a retreating archer had
been, arrived short and gave the attack up, over and over (in the build before
too: two of four openings had no blow in 30 s, 10 give-ups each). It now runs
at where a moving target is going, as it did for one moved by hand
(`closingRun`). First attack in the same four openings: 4.6-8.5 s.

## Phase 8: wounds, blood, lodged arrows, a body that settles, 25 Dec 2026

**Wounds in the skin** (`SkinWounds`). A cut, chop, stab or bruise is kept
where it met the body at rest and drawn by the skin's own material, up to ten
a body, the slightest going first. No meshes, textures or extra draws; about
0.4 ms once per hit. Blood runs down from it and dries.

**What they cost** (`WOUND_COST`, both fighters alike): a hurt arm holds and
hits less, a hurt head costs composure and precision, hurt legs limp as before.
A fighter badly hurt holds a free hand to the wound. No meter shows it.

**The blade stops in the body** (`biteReaction`): an edge is caught where it
bit and drawn out along its cut, a head rebounds. Not on kicks, arrows or
killing blows, nor when the same swing's next blow is due.

**Blood** (`Blood`: two instanced draws). Thrown the way the blow went; each
drop falls and marks the ground. A grave wound spurts, then drips, and gathers
under a body at rest. Marks stay for the fight (128, then the oldest is used
again). Reduced motion keeps the marks and drops the spray.

**Arrows** share one geometry and material, one draw each. In a body or shield
they stay for the fight, 16 a fighter at most, then the oldest is used again; one
that grazes turns in (`digsIn`). In the ground they stay 12 s and fade, 14 in
all; a new attack no longer wipes them. A shaft shivers as it sticks. Pulling
one out (IK) is not built.

**A body meeting the ground** (`BodyImpacts`): torso and head are followed as
they come down, in a knockdown, roll, fall or death alike; each landing gives
dust, sound and jolt by its own speed, and a slide drags dust. Jumps, dodges
and rolls kick dust off where they push (`scuff`); every landing shows.

**Swings** (`WeaponTrails`): drawn-out threads with a bright edge, and the air
bends what is behind it, least for a sword, most for axes, greatswords and maces.

**The ragdoll shook** (owner's report). Bones turned back on themselves between
frames, and a hand could snap 38 degrees in one. A bent elbow or knee had no
stable twist (now turned on its hinge, `onHinge`); the fixed step was not
blended to the frame; nothing gave what is drawn any weight (`weightSeconds`).
Offline, 16 falls: reversals 478 to 86, snaps over 8 degrees 74 to 0. Live, the
same two kills: 141 to 7 and 208 to 54, what is left being one hand. It also
no longer hangs from a ledge by a leg (`hang`): what lies on the edge slips
off once the hips are over the drop.

## Taking the opening, wounds that build up, and one-frame jumps, 25 Dec 2026

**Falls off the ledge** (owner: "like a teleport"). The body fell smoothly; the
camera jumped 4.5-5.6 m in a frame as the edge came between them. It now rises
over the edge (`overGround`), 0.75 m a frame at most. Death off a ledge hands
over the same way for every limp body.

**The ragdoll shook in death.** Knees and elbows stopped dead at their limits
and threw the body (16 of 50 deaths, up to 20.7 m/s). The stops now give and
push thigh and trunk both: 0 of 80, 0.9 m/s at most.

**One-frame jumps in attacks.** Sampled at 60 Hz in four duels: 45-114 jumps a
duel, up to 0.8 m; now 17-62, up to 0.39 m. Three causes. An arm whose blade was
held off the other body came back in one frame, and a guard went to the blow in
one (`easeHeldOff`: stopped at once, let go by degrees). A clip's foot was held
while still blending in from a kick or roll, 0.6 m up (`shownBelow`). A kick cut
short by a hit brought the leg down in two frames (`legsRate`). What is left is
mostly a fast swing catching up after its blade was held.

**Taking the opening** (`takesAdvantage`). An opponent staggered, kneeling or on
the ground can be struck, by either fighter; it is out of reach only while it
is still being thrown. Each time the player is put off balance the opponent
decides once, by temper: go in or let it up, and go for the heaviest blow that
lands in time or the soonest. Kicks are not used on a body on the ground; blows
reach down to it. Struck there, it jolts and its get-up goes on; killed there, it
goes limp where it lies.

**Toughness and blood** (`DURABILITY`). Each part takes so much before it opens. A
light blow on a sound part spills nothing; the same blow on a part already hurt
spills more each time. Wound, spray and drips all follow that amount.

**Breath** (`BREATH_COST`). A hurt chest, gut, neck or head, and blood running,
slow the return of stamina, for both fighters; bleeding slackens over about 25 s,
the injury stays. The body shows it as tiredness; there is no meter.

## Weapons carried, two falls off a cliff, walls and feet, 25 Dec 2026

**Weapons are carried, not swapped** (`WeaponCarry`). What is not in hand is on
the body or on the ground: blades hang at the hip, long weapons, bow and shield
go on the back, set off the drawn skin. Each hand has its own line of work
(sheathe, draw), played on its arm over the legs' own motion; the hand is led onto
the grip and the weapon changes place only there. Bow to sword 0.72 s, sword to
bow 0.94 s, to the floor and on 0.19 s; a hurt arm is slower. No attack or guard
till it is in hand; a hit or a dodge stops it where it was. The rules follow
the hand (`rearm`, `lostIds`, and `fists`: kick and evade).

**Dropped, torn out, picked up.** `G` drops what is held, or fetches an own weapon
lying near; the other weapon's key pressed twice drops instead of sheathing. A
guard or a swing beaten by far more than the hand holds (`DISARM`), or a heavy
blow on a badly hurt weapon arm, tears it out. Either fighter walks to its weapon,
bends (`getup-lifting`, the only baked clip whose hand reaches the floor) and is
open to a blow for 1.3 s. The hand takes only what it has come within 0.3 m of.

**Two falls** (`meansToDrop`). Off an edge on its feet, in charge of them and
looking where it goes: legs under it (`longbow-fall-a-loop`), then a roll and up,
from a walk too. Backwards, sideways, out of a blow or a lunge: it flails, physics
has it for the rest, and it takes the harm of the whole drop. 3 m: 12 against 30.
A body propped on its limbs never counted as landed and never rose
(`LabRagdoll` `propped`).

**Walls** (`WallContact`). Only the body's middle was kept out of rock. Now every
part is: the body is moved off, an arm or blade is steered along it. About 1,280
frames beside the cliff: arm in the rock 416 frames to 0-14, deepest 0.40 to 0.18 m.

**Feet** (`gripFloor`, quicker catch-up steps, a pivot change that keeps its
place). Four duels: a foot on the ground slid 10-16 cm/s, now 4.4; two more at
the end of the batch: 2.8-3.7.

**Loading.** A change of weapon marked the clips unloaded, and the body stood
still until the new weapon's had come. Every weapon a fighter carries is loaded
before the fight opens; an attack held before the weapon is in hand waits for it
(`strikeWaits`).

## Pick-up on the move, the other hand, blunt blows, damage, the belt, 26 Dec 2026

**The pick-up that failed.** The bend clip fits an average body: a tall fighter's
palm stayed 0.36 m above its sword (owner's log: 13 bends, none got it). The
stand-off now goes by the body's height, the knees bend for what the arm is short
of (`stoop`) and the arm is solved onto the grip (`reachDown`).

**In a roll or a slide** (`SNATCH`). A roll towards a weapon bends its way to pass
it on the side of the hand that takes it; out of a run within reach the fighter
slides by it (UAL2 slide clips, 8 stamina). An opponent does the same when the
hero is within 4.5 m, and bends down only when it has the room.

**The other hand** (`EXCHANGE`, `HandedClips`). The arm that strikes, or draws the
string, hurt to half or worse and a quarter worse than the other: at the first free
moment the hands meet and the weapon goes over (0.62 s). Only to a free hand: not
with a shield or a second weapon in it, until that is lost or broken. Two hands on
one weapon stay on it and change places; the arm that does not lead counts half.
The scabbard and the quiver come round the back. Every
clip is mirrored on this body when first asked for (about 2 ms), side clips take
their twin's, and limps, falls and get-ups stay as they are. Gear is fitted to that
hand once the arm is hurt to a quarter; the bow pose is mirrored, not solved again
(860 ms to 4 ms). The weaker hand keeps 0.88 of a blow. Not with a
broken weapon. The same for both fighters.

**Blunt blows** (`isBlunt`). Mace, hammer, gada, kick: no blood, but for a head or
neck broken open or struck by a critical blow.

**Damage** (`BlowPower`). The move sets a sound sword's damage in an average fresh
hand. The weapon and its wear, the arm's strength, wounds and breath, the speed it
met the body with, and the build and state of whoever it strikes make it 0.3 to 1.9
of that; the rules then count part, armour and timing. The log gives each reason.

**The hand on the wound** goes to this body's own surface, not to a set distance
(5-10 cm inside a stomach before, within about 0.5 cm after).

**The belt** (`StudioWaistBelt`). Hip holders hang from a belt round the waist;
hafts hang head up from their loop. A sheath swings up rather than into the ground.

**Buttons** (touch): Switch and Pick up at the top right, `X` and `T` on keys.

## Straps and belt bend with the body, 26 Dec 2026

They were rigid on one bone (chest, pelvis) and cut into a body that bent. Each
point now moves as the skin it lies on (`StudioSoftGear`), evened out over 2 cm
each way. That takes more bones than the four a vertex has on the graphics card (a
strap broke or sank at the shoulder), so they are bent on the CPU: about 0.12 ms a
fighter, two straps and the belt. Scabbard, quiver and buckle stay rigid; a hanger
goes from the belt that bends to the scabbard that does not.

**The fit.** The loop was laid over the skin's vertices near it and left out what
belongs mostly to a thigh, an upper arm or no one bone: standing still a strap ran
4.5 cm inside the hip. It now wraps the skin's own cut in the strap's plane.

Deepest point in the skin, bent forward: straps 62 to 11 mm, belt 17 to 10; a knee
up: belt 32 to 19. In play (stance, an attack) no part of a strap was under it.

## Cliff, thumb stick, thrusts and the stuck weapon, 26 Dec 2026

**Weapons at a cliff.** The Lab's bow was placed in the world while it was drawn and
stayed there when its archer fell; it is kept relative to the hand now (0.12-0.14 m
from the wrist all the way down). A loose weapon that ends inside a cliff's face is
pushed out of it and slides down (`PROP_PHYSICS.wall`).

**Thumb stick** (`STICK_SPRINT`). Sprint begins at 0.75 of the stick's reach and lasts
until it is back under 0.62; the base follows a thumb that goes past the edge. On the
owner's tablet that is about 45 px of drag, not 85.

**Thrusts** (`LAB_THRUSTS`). A thrust played a slash. The sword has the one-handed
thrust, the greatsword the pole-arm's. Its reach is measured
to the trunk and not to the forward leg, which left it short, and it is tilted from
where its point comes in (0.87 m, out of a lunge), not from the attacker's own chest:
it met a thigh or went by. Axes, maces and hammers
have none.

**The stuck weapon** (`STUCK`, `SkinnedWarrior.catchWeapon`). A blow that takes a fifth
of a whole life and bleeds hard may stay in the trunk: chop or stab one in five, cut one
in ten. In the head or neck, only with 0.3 or less of the life left, 0.45, and that is
the end. Once a fight for each fighter; both have the same rules.

- The point stays in the wound and rides with that bone; the hilt comes with the hand
  that pulls, which is put on it by IK. The contact step that keeps blades out of
  bodies leaves this weapon alone.
- Hold, foot, pull (`pulling`): a first pull does not free it (300 ms); a foot goes
  against the trunk for support, clear of the wound (820 ms, on it by IK); it pushes
  while the arms draw the weapon out along itself, slowly and then all at once (360 ms).
  Blood, 3% of a life more, a step back; after a head wound, the fall. Until then
  neither can act.
- It uses up the follow-up its own blow opened (an axe or a greatsword has one for most).
- `?stuck=1`: every edge or point into the trunk sticks, to look at it.
