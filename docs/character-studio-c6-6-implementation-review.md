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
