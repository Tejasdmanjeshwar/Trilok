# C6.5 implementation review — combat motion and presentation timing

Branch: `feat/c6-5` (from `main` at `bbc5cd5`, the C6.4 merge). Plan: [C6 plan, C6.5](character-studio-c6-plan.md).

## Scope decisions (owner, 2026-11-28)

- **Sources:** Kevin Iglesias FREE packs (Melee, Archer, Spellcasting, Throwing, Basic Motions) and Quaternius UAL1/UAL2. No paid packs.
- **In scope:** one-handed attacks (Kevin `Attack1H01_R`; UAL1 `Sword_Attack`; UAL2 `Sword_Regular_A/B/C` with recoveries, `Sword_Regular_Combo`, `Sword_Heavy_Combo`, `Sword_Dash`), shield strike, sword block and shield guard/break, roll and dash dodges, hit reactions (`Hit_Chest`, `Hit_Head`, `Hit_Knockback`) and recovery (`*_Rec`, `LayToIdle`), the bow load/hold/release, spear and small-weapon throws, and spell casts.
- **Built from existing clips:** feints (attack wind-up blended back to idle).
- **Deferred past C6.5:** dual wielding (planned design: a masked, mirrored off-hand arm layer with one lead arm at a time, guard on the other, and blade/body clearance checks), two-handed and polearm attacks and parries, directional dodges and hit reactions.
- Timing markers are presentation hints only; combat authority, AI, projectiles and reaction windows are unchanged (C6.6 integrates Gameplay Lab).

## Carried over from C6.4

- Tall body: full draw rejected by the C5 solver (`bow-unreachable`); the bow steps down to nocked.
- Drawn-bow hold: Kevin's draw hand misses the nock by more than 8 mm on every frame, so C5 whole-arm fallback arms are shown. Bow release timing in C6.5 must account for this.
- Shoulder notch (issue #121): addressed below.

## Batch 1 — 2026-11-28

### Body-fitted camera views

The four presets were fixed positions looking at 0.95 m, tuned for the default body, so the tall body was cropped (head and raised arms) in every evidence image. `fitStudioView` now scales a preset uniformly about the floor by `max(1, stature / 1.8 m)`, keeping each view angle. Bodies up to 1.8 m keep the exact preset. Stature is measured from the rest mesh bounds when a body is committed; the view refits on a change above 2% and on Reset view, and otherwise keeps the user's camera. The forensics snapshot records `statureMeters`, `framingScale` and `framingWorstNdc` (crown, wrists and feet projected through all four fitted views), and forensics fails when any point leaves the frame.

### Shoulder-cap source-weight smoothing

Audit: the notch is MakeHuman's own linear-blend collapse. `SourceSkinningFidelity` re-solves overloaded shoulder vertices every frame to reproduce the **source** weights, so smoothing only the GPU weights would have been undone for exactly those vertices. The smoothing therefore runs on the imported source weights, once at load, before GPU influence fitting and before the fidelity correction captures its targets.

- Patch: source vertices weighted over 1% by `shoulder01` or `clavicle` (per side).
- Group: clavicle, upper arm, shoulder connector and chest. Only how a vertex shares its group weight changes; its group total and all other influences (neck, spine, arm) are kept, so weights still sum to 1. Vertices outside the patch are fixed boundary values, so there is no seam. Shares under 1% are dropped.
- Settings: 6 Jacobi passes, strength 0.5 (`STUDIO_SHOULDER_WEIGHT_SMOOTHING`). On in the Studio; `?shoulder-smoothing=off` disables it. Gameplay does not load this path.
- Deliberate trade-off: inside the patch the mesh no longer matches the MakeHuman source result; outside it, GPU weights are byte-identical.
- Gate (`tests/character-c65-shoulder-weight-smoothing.test.ts`): unchanged weights outside the patch, normalised weights, identical rest pose, and with both arms raised (clavicle 0.22 rad, shoulder abduction 2.35 rad) no more collapsed triangles (area ratio under 0.2), a p10 area ratio at least as high, and a minimum no more than 2% lower than unsmoothed, with left and right within 0.05. Measurements are logged as `TRILOK_C65_SHOULDER`.

### Batch 1 results (`b05bff3`)

- Verify failed only the shoulder p10 gate. Both arms raised, left and right identical: collapsed triangles 8 → 3, worst area ratio 0.115 → 0.153, 10th percentile 0.753 → 0.729 (−3%). Smoothing removes the sharp pinch and spreads a little compression to neighbours.
- Full Chromium (run 46128768342, the last full run until C6 closes): 17/18. The tall body (2.688 m) is now framed except overhead hands in the two-hand spell charge (|ndc| 1.038). The default body measured 1.88 m, not under 1.8 m, so it was already zoomed out about 4%, and its full-draw bow tip was clipped.

## Batch 2 — 2026-11-28

- **Owner rule:** the full Chromium matrix runs only at the end of a major phase; mid-phase checks are targeted (see the CI policy). The targeted spec gains shoulder close-up angles and A/B `variants`.
- **Framing:** reference stature is now the default body (1.88 m) with 12% headroom for every body (`STUDIO_FRAMING_HEADROOM`). 8% was agreed, but the tall body's arms are longer relative to its height and would still reach about 1.004 of the frame at 8%; 12% fits all four bodies with margin.
- **Shoulder (owner decision: keep, relax gate):** collapsed triangles and the worst area ratio must not get worse; the 10th-percentile area may drop by at most 5%.
- **Targeted check:** default and tall, spear hold, full-draw bow and two-hand spell charge at 50%, three-quarter view plus both shoulder close-ups, smoothed versus `shoulder-smoothing=off`.

### Batch 2 results (`1daa266`) and fix

- Verify passed (shoulder gate included). Targeted run 46152021355: default passed in both variants. On the tall body the full-draw bow failed to load: "Invalid presentation pelvis offset". `AnatomicalFK.applyRestDeltas` still enforced its own 0.25 m pelvis-offset cap, so the owner-approved 0.35 m Studio bound was only half applied. It surfaced here because the targeted run loads the bow clip after the spear hold on one page, while full runs start archery fresh. Fix: one constant, `MAX_PRESENTATION_PELVIS_OFFSET_METERS` (0.35 m), in the FK layer, reused by the Studio. Gameplay FK uses the same looser limit.
- Shoulder close-ups (default, two-hand spell charge): with smoothing the raised-arm junction and the shoulder outline are slightly rounder; the difference is subtle from the frontal focus camera.

## Batch 3 — clip library inputs and baker (2026-11-28)

Scope approved by the owner: include every available clip; quality review decides what ships ([clip plan](character-studio-c6-5-clip-plan.md)).

- **Sources verified:** the uploaded UAL1 and UAL2 Standard archives match the pinned hashes; UAL2's GLB hash is now recorded. Both packs have byte-identical rest nodes and inverse-bind matrices, so one source rig and profile serve both, with per-clip pack provenance.
- **Two-handed check:** `Sword_Heavy_Combo` keeps the hands at least 0.32 m apart, so it is one-handed; two-handed and polearm attacks stay deferred.
- **Selection and source:** 41 UAL clips (26 actions, 15 traversal) in `ual-c65-selection-v1.json`, extracted offline by `scripts/extract-quaternius-ual.mjs` into `ual-c65-actions-v1.json`. Values are written at 9 significant digits, which round-trips float32 exactly (16.2 → 10.7 MB). The C6.2 UAL1 extractor is unchanged.
- **Baker:** `--folder` bakes one library folder from the combined source. `playback: "once"` skips the closed-loop check and keeps the authored last frame. `root: "trajectory"` writes no pelvis offset and stores the full hip path in the reference-only `rootTrajectory`, converted with the pelvis frame conversion; a 5 m sanity bound replaces the 0.25 m offset limit for these clips. The C6.2 UAL1 locomotion bake is unchanged and re-verified by CI and by the new workflow.
- **Workflow:** `c65-ual-bake.yml` (see the CI policy) publishes the baked folders to `ci/c65-ual-bake`; they are committed to the branch after review.
- **Next:** commit the baked folders with `animation:verify` coverage, then Studio playback of trajectory clips (visual whole-body offset up to 1.0 m, foot grounding off), catalog entries and chips.

### Batch 3 bake (2026-11-29)

- Baked locally from the committed source: `library/actions/` (26 clips) and `library/locomotion/traversal/` (15 clips), profile `b82c12d1…`, source `73cae8e7…`. A second bake matches byte for byte; the C6.2 UAL1 locomotion bake is unchanged.
- **Line endings:** a Windows checkout with `core.autocrlf` turned the LF files into CRLF, so the bake hashed different source bytes and reported false drift, and text-matching CI tests failed. `.gitattributes` now keeps every text file LF on every OS.
- `fetch-makehuman-body.mjs` now uses `fileURLToPath`, because the `URL.pathname` it used gave `D:\D:\…` on Windows.
- Unit suite on Windows: the only failures are environment-dependent (the Netlify scripts need POSIX paths and symlink creation needs admin rights); none touch animation. The javelin geometry test now reads its zip in Node instead of calling `python3`.
- `animation:verify` (run by CI Verify) now re-bakes and checks both C6.5 folders as well as C6.2.

## Batch 4 — Studio playback of full-body clips (2026-11-29)

- **Picker and chips:** all 41 clips are base motions in the Animation list, in catalog order, with new Attack, Defend, Dodge, React, Spell and Throw chips. Product IDs and labels follow the [clip plan](character-studio-c6-5-clip-plan.md); no label names a vendor. Kevin's C6.5 clips are not in yet (they bake on the private runner).
- **Full-body ownership:** while one of these clips plays, no stance or C5 arm layer is applied and foot grounding is off. Picking a stance switches the base back to idle.
- **Hip path from the rest pose:** the batch 3 trajectory started at each clip's first frame, so clips that begin crouched, lying or sliding showed at standing height (crouch 0.01 m instead of about 0.5 m). Each trajectory now also stores `restOffsetMeters` (first-frame hips relative to the source's standing rest pose) and `sourceHipHeightMeters` (0.876 m). Both are optional, validated fields in `character-core`, so the C6.3 contract is unchanged; both folders were rebaked.
- **Visual offset:** `StudioRootTrajectory` moves the rendered character (not the FK pelvis, so the 0.35 m stance limit is untouched) by the vertical and sideways hip path, scaled by the body's rest hip height over the source's. Forward travel is dropped. **Bound (needs owner confirmation):** 1.0 m, or 1.15 × the body's hip height when larger. A flat 1.0 m left the tall body hovering in the death and slide poses, which reach 0.97 m on the 0.876 m source. `?trajectory-offset=off` shows the clips at standing height for A/B review. Forensics snapshots record `fullBodyClip`, `trajectoryOffsetMeters` and `trajectoryOffsetClamped`.
- **Skinning fix (head sheet):** moving the character root left a sheet of head and neck skin at standing height. `SourceSkinningFidelity` mapped its CPU-corrected vertices back with `mesh.bindMatrixInverse`, which three.js recomputes from the mesh's current world matrix in "attached" mode, instead of the inverse of the fixed `bindMatrix` the GPU uses. The two only agree while the root is at its bind transform, so no earlier Studio view was affected. `tests/source-skinning-fidelity-root-motion.test.ts` fails without the fix (0.47 m error) and passes with it.
- **Local render check (dev server, SwiftShader):** default and tall bodies, crouch, roll, slide, death, sword light 1 and knockback. Heads are clean after the fix. The crouch matches its source, which is deliberately hunched (upper back 78° from vertical in the UAL source). In the death pose the lower legs dip slightly below the floor ring. A small neck shear shows in `react.hit.head`. Both go to the keep/drop review.
- **Owner review (2026-11-29, local dev server):** overall good and well placed. Minor issue, not blocking: shield, and sometimes sword and other weapon grips, slip during some full-body clips (for example dodges). Full-body clips skip the C5 contact layers by design, so held props follow the hand bones without grip correction.
- **Next:** timing markers, then the targeted Chromium check and the owner's keep/drop review. Look at prop grips during full-body clips (minor).

## Batch 5 — timing markers (2026-11-30)

- **Authored input:** `assets/animations/sources/c65-clip-events-v1.json` lists every C6.5 clip's markers (`{kind, at}`, `at` = 0..1 of the clip). They were placed from the source keys by forward kinematics over the UAL rig: hand speed relative to the hips (wind-up when the hands pass 10% of peak speed, strike/release at the middle of each fastest interval, recover once under 15% after the last strike), foot height (take-off/land), hip height (land when the hips reach the floor, recover at 95% of standing height) and hip speed (dash bursts). Combos carry one strike per swing (rapid 3, heavy 4); the sword dash also has a strike.
- **No markers:** the six loops (shield guard, spell hold, jump and athletic-jump air, slide, crouch idle and move) and the spell raise/lower transitions.
- **Kinds beyond the clip plan table:** `recover` also marks getting up and the slide exit (back on the feet); `impact` + `guard-off` mark the broken shield guard; `impact` + `land` mark knockback and death.
- **Baker:** for the combined UAL source it validates the markers (known kinds, inside 0..1, in time order, kind order such as wind-up before strike and take-off before land) and copies them onto each manifest entry, with the input's hash as `eventsInputSha256`. Clip files are byte-identical; only the two manifests changed. `animation:verify` covers them, and the bake workflow now runs when the markers file changes.
- **Studio:** ticks under the animation timeline (strike, release and impact orange; guard blue; take-off and land green; wind-up and recover grey). Each tick names its marker and time and seeks to it when clicked. Checked in Chromium at 1280 px and 390 px wide: ticks line up with the thumb, no page errors.
- **Tests:** `tests/animation-c65-timing-markers.test.ts` checks coverage, that the manifests match the input, range and order, the required kinds per category, and no markers on loops.
- Markers are presentation hints only: combat authority, AI, projectiles and replays are unchanged.
- **Next:** owner review of marker placement in the Studio, the targeted Chromium check of the new clips on the default and tall bodies, the keep/drop review, prop grips during full-body clips (minor).

## Batch 6 — owner review fixes: grips and the rib fold (2026-11-30)

Owner screenshots (local dev server): weapons not gripped in crouch, slide and jumps; a skin tear at the side of the ribs in the athletic jump.

- **Held grip:** a prop is fitted once to the palm socket against the static C5 grip, but full-body clips also drove the fingers, which are posed for empty or differently shaped hands, so the hilt floated outside the hand. While a sword, shield, two-hand weapon, bow or thrown prop is held, the holding hand's finger joints now keep the captured fitted grip (`StudioFullBodyGrip`); the wrist, palm and everything else still follow the clip. One sword: its own hand; every other choice: both hands.
- **Rib fold, cause:** the source rig bends through three spine bones (`spine_01..03`) and the canonical body has two. The retarget maps `spine_01` to the lower spine and `spine_03` to the chest and leaves `spine_02` unmapped, so the whole bend lands on the chest joint. The lower spine sits at a constant 6.8° in every clip, while the chest reaches about 80° (athletic jump air, start and land; knockback; sword slash) and the lateral torso skin between the lower spine and chest weights folds over.
- **Rib fold, fix:** for full-body clips the Studio moves half the chest's rest-relative bend onto the lower spine, conjugated by the chest's rest rotation, so the chest's final orientation (and the head and arms) is exactly unchanged; only the chest joint's position moves, the way a real spine bends lower down (`StudioSpineShare`). Baked clips are unchanged. `?spine-share=off` shows the old result for A/B.
- **Measured** (CPU skin, MakeHuman body, folded triangle pairs on the lateral torso, back half): athletic jump land 22 → 0, athletic jump air 22 → 0, crouch 6 → 0. Knockback (36 → 22) and slide exit (14 → 10) improve but keep a smaller fold with a different cause; not fixed in this batch.
- **Checked in Chromium** (dev server, right-hand sword): crouch, slide start and athletic jump land close the fist around the hilt with guard and pommel either side; the athletic jump torso is smooth with the fix and torn with `?spine-share=off`.
- **Tests:** `tests/studio-c65-full-body-fixes.test.ts` (chest and head orientation unchanged, chest rotation about 79° → under 45°, side folds removed on the real body, finger-only grip override).
- **Not yet checked:** sword-and-shield, two-hand, bow and thrown props in full-body clips (same code path, not visually reviewed).
- **Owner re-review:** the athletic-jump rib fold is resolved. Grips still sat off the palm across many generic clips (jump take-off, jump in air, athletic jump).

### Batch 6b — weapons fitted off the hand after a clip moved the body

- **Cause:** the hip-path offset moves the character root. The Studio refreshed it with `updateWorldMatrix`, which in three.js 0.180 does not refresh a skinned mesh's attached-mode `bindMatrixInverse` (only `updateMatrixWorld` does). Rendering was correct, but CPU skin reads made right after a clip change still saw the body at the previous clip's offset (about 0.5 m after a crouch). The weapon handle was then fitted to finger skin that wasn't where it was drawn, so the hilt landed on the back of the wrist or across the fist depending on the previous clip. The same stale read broke the two-hand, staff, sword-and-shield and bow setups ("Incomplete anatomical torso envelope", "bow cannot reach") and dropped the Studio back to the static pose. Reviews that started from idle (no offset) never showed it.
- **Fix:** the Studio moves the character root only through `placeCharacterRoot`, which calls `updateMatrixWorld(true)`.
- **Tests:** `tests/studio-c65-root-offset-skin.test.ts`: the old path reads the skin over 0.4 m off after leaving a crouch offset, the new path agrees to under a micron, and nothing else in the viewport sets the root position.
- **Chromium contact sheet** (6 equipment choices × jump in air, crouch, slide start, roll, switching clip to clip): before the fix 7 of 24 cells failed to set up; after it all 24 load with no console errors and the weapon in the hand.

