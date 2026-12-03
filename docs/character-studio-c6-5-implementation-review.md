# C6.5 implementation review — combat motion and presentation timing

Branch: `feat/c6-5` (from `main` at `bbc5cd5`, the C6.4 merge). Batches 1–3 merged through PRs #148 and #149; batches 5–8b were pushed straight to `main` (`e74e2ae`..`15a5bb8`) without a targeted Chromium run; batch 9 is on `feat/c6-5`, recreated from `main` at `15a5bb8`. Plan: [C6 plan, C6.5](character-studio-c6-plan.md).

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

- **Picker and chips:** all 41 clips are base motions in the Animation list, in catalog order, with new Attack, Defend, Dodge, React, Spell and Throw chips. Product IDs and labels follow the [clip plan](character-studio-c6-5-clip-plan.md); no label names a vendor. Kevin's C6.5 clips were not in yet (see batch 10).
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


## Batch 7 — anatomical left and right (2026-12-01)

Owner decision (2026-11-30, option A): canonical sides were named from the viewer. The character faces +Z, so `arm[right,0]` at +0.34 m was the character's anatomical left. Every source map compensated (UAL `upperarm_l` → `arm[right]`, Kevin `upperArm.L` → `arm[right]`, MakeHuman `.L` → right), so motion was correct, but the Studio's "Right hand" put the weapon in the anatomical left hand.

- **Core:** canonical sides are now anatomical. Right is -X, left is +X (`presets.ts`; right is still built first, so joint order is unchanged). Source maps are direct: UAL `_l`, Kevin `.L` and MakeHuman `.L` map to left.
- **Method:** the side names were swapped throughout the skeleton plumbing (core, adapters, geometry, solvers, tests). On its own that swap changes no behaviour. The UI-state files (`studio/main.ts`, `StudioViewport`, `StudioPosePreview`, `StudioInspection`, `StudioSurfaceFocus`, `StudioCombatClips`, `StudioAnimationCatalog`) and the e2e specs kept their values. A UI "right" now reaches the solvers as the anatomical right. That's the intended change.
- **Kept as they were:** travel and turn directions (`strafe left`, `turn-left`), enemy attack ids (`crosscut_left`), "right-handed" in prose, and source-side fields (`physicalSide`, throw `holdingHands`/`throwingHand`, the Kevin throwing audit). Those already describe the anatomical source hand.
- **Hand-fixed spots that encoded the old mismatch:** the spear throw (`throwing-right`) now uses canonical right; the cast/throw preparation mirror sign; the shield close-up camera side.
- **Data:** all six clip folders were rebaked (UAL locomotion, actions, traversal; Kevin base, directional, combat). A script checked that all 113 clip, profile and manifest files equal the previous files with only the side names swapped (hashes aside). The locomotion map's measured foot phases swap keys (`leftPhase` ↔ `rightPhase`); travel directions are unchanged. The prop-attachment profile now maps `B-handProp.R` → canonical right (`targetCanonicalSide` = `physicalSide`). The bind-pose id changed (`fnv1a64:1dd16e5d2caa3db4`); the target calibration hash did not.
- **Equipment defaults, by measured grip** (finger curl in the baked clips): Kevin's archer holds the bow in the anatomical **left** hand, so the bow clips moved from "Bow right · draw left" to "Bow left · draw right". The shoulder carries, spell book and throws hold with the **right** hand. Their existing "right" defaults were on the empty hand before; now they match.
- **Bakers:** the Kevin bakers and the inventory audit read the zips in Node (`scripts/lib/zip-entry.mjs`) instead of `python3`.
- **Not yet reviewed in the browser:** every equipment choice against its default clip, and the shield, bow and spear placements.

### Batch 7b — authored stances for both hands (2026-12-01)

Owner decision: use the authored stance clip wherever one exists, with a mirrored copy for the other hand (accepting that it isn't 1:1). The procedural weapon-ready pose stays a separate alternative with its own left and right.

- **Mirror (`packages/character-core/src/animation-mirror.ts`):** playback poses each joint as `rest × delta`. The mirror reflects every joint's model-space orientation across the body's centre plane (`S·R·S`, S = diag(-1, 1, 1)) onto the opposite-side joint, then solves that joint's delta against its own rest. Any rest asymmetry of the body is absorbed into the deltas. The pelvis offset flips its X.
- **Baked mirrors (14):** one-hand, two-hand and polearm ready poses, two-hand and polearm holds, both shoulder carries, the three bow clips and the four throw holds. The combat baker writes `<id>-mirrored.clip.json` and lists them under `mirroredEntries` in the manifest, with SHA-256. The original 23 clips are byte-identical. Not mirrored yet: the one-sided spell clips (they have no hand equipment).
- **Studio defaults:** right → one-hand ready; left → its mirror; sword and shield, two-hand and polearm likewise (each left lead → mirror); bow left → archer idle; bow right → its mirror. The mirrored throws hold the prop in the left hand.
- **Tests (`tests/animation-mirror.test.ts`):** on the real MakeHuman body, every mirrored joint's model-space rotation matches the reflected original within 0.001°. Mirroring twice restores the authored deltas. The shipped mirrors are hash-pinned, and every hand choice has an authored default.
- **Chromium, front view:** right/left sword, bow left/right and two-hand right/left are mirror images, with the weapon seated in the hand and no page errors.

## Batch 8 — shields and a body-aware blade in full-body clips (2026-12-01)

Owner screenshots: in Jump · land the strapped shield cut through the forearm and thigh and its handle floated off the fist; in Slide · start the sword blade passed through the head. Full-body clips are mostly authored unarmed and the weapon is rigid in the hand, so nothing kept it off the body.

Owner decisions: weapon-specific clips are the real fix and lead the variant sweep. A center-grip round shield becomes the default, with the strapped shield kept as an alternative. A per-frame clearance pass acts as the safety net.

- **Round shield, center grip (`StudioRoundShieldPreview`, default):** a dhal-style board with an iron boss and four studs. The fist holds a rear handle fitted to the real knuckle line, and the forearm stays free. The board plane contains the handle; its face turns about the handle to point away from the body (forward and to the shield side), tilted so the face meets the forearm direction at ≤ 60°. That keeps the forearm behind the board. The shield is rigid in the palm socket, like the sword. Studio: Pose → equipment → Shield type.
- **Strapped shield:** during full-body clips the shield hand's wrist and palm keep their fitted angle to the forearm (`strappedShieldWristLock`), so the straps stay on the forearm and the handle stays in the fist. The clip still drives the shoulder, elbow and forearm twist.
- **Body-aware blade (`StudioWeaponClearance`):** capsules are fitted once to the body's own skin (head, neck, chest, abdomen, pelvis, both upper arms, the free forearm, thighs and shins). Each frame the blade segment is tested against them. On overlap, a bounded solve on the holding arm (wrist flexion and sideways bend ±0.9/±0.5 rad, forearm twist ±1.0, shoulder rotation ±0.7) moves the blade clear while staying close to the clip. It warm-starts from the previous frame and is rate-limited to 0.12 rad per frame after a snap on the first frame. One-hand swords only for now, including the sword in sword-and-shield. `?weapon-clearance=off` gives an A/B comparison.
- **Measured** (Chromium, right-hand sword, all 41 full-body clips played): 24 clips never touch the body. 10 are fully cleared (heavy combo, block, guard broken, death, throw, athletic jump take-off and land, crouch move, slide start and exit). 7 are reduced but not cleared: the four unarmed punches, get up, roll and climb, with 3–6 cm of real overlap left, down from 12–20 cm, because the arm sweeps beyond what wrist and shoulder limits allow. Cost: 0.28 ms per frame on average, 9.3 ms at the worst frame, and nothing when there's no contact.
- **Tests:** `tests/studio-weapon-clearance.test.ts`. Slide · start on the real body from a cold start: the blade enters the body by more than 5 cm without the pass and stays clear of the skin with it. The pass costs under 5 ms per frame, and the blade tip never jumps.
- **Not covered yet:** two-hand weapons and staffs (correcting one wrist would break the other hand's grip); shield boards against the body; bows.

### Batch 8b — neck fold in Slide · start (2026-12-01)

Owner screenshot: at the end of Slide · start the chin crushed into the front of the neck, and a piece of the jaw poked out under the ear.

- **Cause:** the same as the batch 6 rib fold, one level up. The source nods the head up to about 59° at the skull joint (Slide · start: 56° at 0.83 s), while the neck joint leans back and twists. A real neck spreads flexion through the cervical spine; the skull joint alone manages about 20–25°. At one pivot, linear-blend skinning drives the skin under the chin into the neck.
- **Fix:** `shareJointBend` generalises `StudioSpineShare`. For full-body clips the Studio now also moves half the head's rest-relative bend onto the neck, conjugated by the head's rest rotation, so the head's final orientation is exactly unchanged. Baked clips are unchanged. `?neck-share=off` gives an A/B comparison.
- **Checked in Chromium** (head close-up, front and rear, end and middle of the clip): the crushed chin and the jaw piece are gone, and the face points the same way.
- **Tests:** `tests/studio-neck-share.test.ts` (head orientation unchanged to 1e-9 with non-identity rests; a 56° nod becomes 28°).

## Batch 9 — CI fix, full-body Chromium check, feint, docs (2026-12-02)

Audit at `15a5bb8`: Verify failed at `pnpm typecheck`, so the batch 8b unit tests and build never ran in CI. `tests/studio-neck-share.test.ts` passed the read-only result of `shareNeckBend` to helpers typed for a mutable array. The last targeted Chromium run was `92eee5b` (2026-11-28): the check runs only on pull requests, so batches 5–8b were reviewed on the local dev server only.

- **Verify:** the test's helpers take `readonly SampledJointV1[]`. Test-only change.
- **Targeted Chromium for full-body clips:** `e2e/chromium-targets.json` gains `fullBodyClips` and `fullBodyEquipment`. The forensics spec selects each clip in the Animation list, pauses, seeks the timeline to each fraction (0.8 s settle for the blade clearance) and renders each angle; it fails on page errors, clip-load errors and blank previews. The stance-clip checks (locked root, pelvis residual) don't apply to clips that move the body. This run: slide start, athletic jump land, knockback, death, crouch, roll, heavy combo and the feint, right-hand sword, default and tall, 50% and end, front and three-quarter, with the batch 6–8b fixes on (`fixed`) and off (`fixes-off`: `spine-share=off&neck-share=off&weapon-clearance=off`).
- **Feint (`attack.sword.feint`, `StudioFeint`):** built when the Studio loads, from Sword · light 1's baked tracks and hip path. The authored keys play unchanged up to the commit point, 80% of the way from the wind-up to the strike marker (0.20 s of 0.43 s), then every joint and the hip path ease back to the first (ready) frame over 0.35 s (smoothstep, 8 keys). It is a locked one-shot with the same source provenance; its markers are wind-up at 0 and recover at 1. The plan said "to its strike marker"; stopping at 80% keeps it short of contact, so it reads as a feint rather than a hit pulled back. `FEINT_COMMIT` sets this. Presentation only: no attack, hit or reaction window.
- **Core:** `sampleAnimationTrack` and `slerpAnimationQuaternion` are exported, so derived clips use the same interpolation as the sampler.
- **Tests:** `tests/studio-feint.test.ts` (valid clip; matches the source to 0.001° up to the commit point; ends on the ready frame with the hips at the origin; listed, full-body and named without vendor codes). `tests/ci-phase-gating.test.ts` accepts stance clips, full-body clips or both.
- **Local checks:** no `node_modules` in this environment (package installs are blocked), so Verify runs in CI only. The feint module was typechecked with `tsc` against `character-core`, and the feint clip was built from the real baked clip and passed `validateAnimationClip`: 0.000004° from the source before the commit point, 0.000002° from the ready frame at the end.
- **Docs:** README links the C6.5 review, the roadmap banner is current (old banner moved to the roadmap history), the clip plan status and delivery list are updated, the glossary describes the feint, and the CI policy covers `fullBodyClips` and the PR-only targeted check.
- **Open:** owner confirmation of the hip-path bound (1.0 m, or 1.15 × hip height when larger).

### Batch 9 results (PR #150, `20c018f`)

- Verify passed (run 46718785210).
- Targeted Chromium (run 46718785228): all four full-body tests passed (default and tall, fixes on and off, 128 images, no page errors). The run failed on `e2e/studio-pose-workspace.spec.ts`, which still expected 5 throw stances; batch 7b made it 9. It had failed since batch 7b, unseen because pushes straight to `main` skip this check.
- Images: the feint works but ended on light 1's first frame, a relaxed stand with the blade along the forearm. With the fixes on, the Slide · start blade passes in front of the chest (with them off, it enters the neck). On the tall body the roll blade still crossed the face. Front views of Slide · start and Death cut off the legs, and the header read "Sword · ready" during full-body clips.

## Batch 10 — Kevin action clips, feint stance, clearance after seeks, camera follow (2026-12-02)

- **Kevin action clips:** the zips are in `assets/`, so they bake in CI, not on a private runner. `bake-c64-kevin.mjs --stage C6.5` bakes the seven action clips (sword strike, shield bash, bow draw and release, spear and axe throws, one-hand cast) as one-shot full-body clips: B-root travel is allowed, the pelvis tilt limit is 80° instead of 45°, no pelvis translation track, and the hip path (with root travel, first-frame offset from the rest hips and the rest hip height) is the reference-only `rootTrajectory`. Markers come from source hand speed relative to the hips (see the clip plan). `c65-kevin-bake.yml` publishes `library/combat-actions/` to `ci/c65-kevin-bake`; the folder is committed after review. The Studio globs the folder and its manifest (so it builds before the commit), accepts the Kevin action revision as a full-body source, lists the clips under Attack, Bow (new base chip), Throw and Spell, and skips spine/neck bend sharing for them (the Kevin rig maps spine and chest one to one).
- **Feint:** returns into the first frame of the authored Sword · ready stance instead of light 1's first frame. The ready stance bends the knees, which the hip path doesn't know, so the Studio grounds the feet by the return progress (`studioGroundingWeight`).
- **Blade clearance after a seek:** a paused clip only re-poses on a seek or step, and the solve eased from its previous correction at 0.12 rad per frame, so a scrubbed frame showed a partial correction. That under-reported clearance in the batch 9 images. Seeks, steps, reset and clip changes now let the next frame solve fully. The holding elbow's bend (±0.6 rad) joins the solve.
- **Camera follow:** during a full-body clip the camera and its orbit target follow the body's vertical hip offset (not sideways, so the user's orbit and zoom stay). Preset views include the current shift; body-area close-ups frame the moved anatomy directly and restore the shift on return.
- **Header:** names the full-body clip; a stance clip no longer wins while one plays.
- **Tests:** feint (ready-stance end, grounding weight), one-frame clearance after a seek, catalog (combat-actions once committed), CI policy for the new workflow, workspace throw count 9.
- **Local checks:** no `node_modules` here (installs blocked). `StudioFeint` typechecked with `tsc` against core; the feint built from the real clips validates and ends on the ready stance within 0.000003°. Everything else is checked by CI.

### Batch 10 results (`8eaa70c`) and fixes

- Verify (run 46727245830): one failure, a source-text check in `tests/character-animation-c6-4-private-source.test.ts` that still expected the old one-line root-motion rule; it now checks both the C6.4 rule and the C6.5 trajectory. Feint, clearance-after-seek, catalog and workflow tests passed.
- Kevin action bake (run 46727245688): all seven clips baked; world-orientation residual 0.000002°; hip travel up to 0.40–0.70 m for the strike, bash and spear throw (forward steps; forward travel isn't shown in the Studio). The first markers were poor: measured per key interval, uneven keys made recover land 0.01–0.06 of the clip after the strike. Markers are now measured over a 0.1 s window at 60 Hz, and recover must stay under 15% of peak for 0.15 s. The folder is committed after the rebake.
- Targeted Chromium (run 46727246062, passed): the feint ends in the Sword · ready stance with the header "Sword · feint"; the tall-body roll blade is clear of the face; the camera now keeps Slide · start, Death and Knockback in frame. Still wrong: at the end of Slide · start (default body) the blade tip reaches the face, and in Crouch at 50% the blade crosses the chest and thigh. The review run now records the blade's penetration before and after the solve on each seeked frame (`clearance` in the metrics), so this is measured rather than judged from images.

### Batch 10c — Kevin action clips committed

- Rebake (run 46729668819, from `bed0417`): the seven clips and the manifest are committed to `library/combat-actions/` unchanged; `tests/animation-c65-kevin-actions.test.ts` pins their hashes and checks they're locked one-shot full-body clips with ordered markers of the required kinds. Windowed markers: sword strike 0 / 0.242 / 0.318, shield bash 0 / 0.333 / 0.963, bow draw wind-up 0, bow release 0.812 / 1, spear throw 0 / 0.458 / 0.521, axe throw 0 / 0.394 / 0.489, one-hand cast 0 / 0.089 / 0.196. The bow release looks wrong: the string leaves at the start of that clip, but the windowed peak is the later arm movement. Left for the owner's tick review rather than tuned blind.
- Clearance metrics from the batch 10b run (seeked frames, before → after the solve): roll at 50% 6.9 cm → 0 (default) and 11.4 cm → 0 (tall); every other targeted frame 0 → 0. So the crouch and slide-start images that look like the blade crosses the body are clear of the fitted capsules by at least 2 cm; capsules are percentile fits, so a breast or chin surface can still sit outside them. Needs the owner's eye.
- Targeted Chromium now renders the seven Kevin clips with matching equipment (`fullBodyEquipment` can be a per-clip map): sword for the strike, sword and shield for the bash, bow for the draw and release, empty hands for the throws and cast.

## Batch 11 — the bow follows the clip's hands (2026-12-02)

Owner review (Netlify preview, Bow · draw): the string wasn't pulled and the bow didn't point where the hands aimed. Cause: the bow was built once from the static archery pose and stayed fixed to the bow hand at that angle with a straight string; full-body clips skip the C5 archery layers by design, so nothing re-aimed it or moved the string.

Owner decision: option A (the clip keeps the arms; the bow is fitted to them), with both tilt styles as options and a small wrist correction allowed.

Archery form applied (from coaching references): the bow-hand pivot is the base of the thumb in the grip; the bow arm points at the target; the draw comes straight back to the face with the elbow behind the arrow; the string may touch the nose or chin at the anchor; at release the fingers relax, the draw hand moves back and the bow arm jumps forward slightly. Of the three bow rotations, only cant (roll about the arrow) keeps the aim; torque (twist about the limbs) and fore-aft tilt break it.

- **Aim (`StudioLiveBow.aimBow`):** the grip stays where it was fitted in the bow hand. With the draw fingers on the string (within 60° of the bow forearm and between half the brace height and full draw plus 0.2 m), the bow's forward axis is the arrow line from the fingers through the arrow rest beside the grip; otherwise it follows the bow forearm (elbow → wrist). The limbs stay square to that line.
- **Cant:** the one free rotation. It follows the wrist's roll, limited to 35° (Traditional) or 10° (Target): Pose → equipment → "Bow tilt in actions", or `?bow-cant=target`. Rate-limited to 0.12 rad per frame; a seek may snap.
- **Live string and arrow:** each frame the string runs from both limb tips to the draw fingers; it is braced when the fingers are off it and from the clip's release marker on. The arrow sits on the string beside the grip while drawn and disappears at release.
- **Body-aware:** the limbs (from the grip to each tip) and the string are checked against the same body capsules as the sword. Cant is searched first (it keeps the aim); if that isn't enough, the same small bow-wrist solve as the sword runs. The string may touch the head, neck and the draw arm (anchor and fingers). `StudioWeaponClearance` now takes several segments with per-segment radius and allowed contacts.
- **Release marker:** measured from the fastest separation of the hands (the draw hand flying back) instead of overall hand speed, which picked the later arm movement (0.812). The manifest is rebaked by CI and committed after review.
- **Tests:** `tests/studio-live-bow.test.ts` (nock on the draw fingers, arrow beside the grip, cant keeps the aim, wrist roll read as cant, braced when off the string, full-draw cap).
- **Not changed:** the arms (the authored motion stays); C6.4 stance clips and the static archery positions still use the C5 solver.

### Batch 11 results (`857a67e`) and fix

- Targeted Chromium (run 46750039328, passed, no page errors): the bow now stands square to the bow arm and points along it in both tilt styles; when the bow is lowered at the end of Bow · release it follows the forearm with a braced string. But at full draw the string stayed braced: the static archery bow uses a short reference draw (string rest 0.07 m + 0.28 m), and the clip draws to the chin, about twice as far, so the fingers counted as off the string. A first fix let the string come back until the arrow tip was 5 cm past the rest; the next run still showed a braced string, so the hands are further apart than that. Now the string follows the fingers wherever the clip draws them (up to two limb lengths, beyond which the hands count as apart), and the live arrow is lengthened to stay 5 cm past the rest, since an archer's arrows match their draw length. The limbs stay rigid, as in the static poses. The review metrics now record, per frame, whether the bow is drawn, the draw, the grip-to-fingers distance and angle, and the cant.
- Kevin rebake (run 46750039395): clips byte-identical; only the manifest changed. Bow release is now at 0 (the clip starts at the moment of release; the string leaves at once) with recover at 1. Committed.

## Batch 12 — Kevin's own bow animation, take from / put on back, carried bow (2026-12-02)

Owner review (Netlify preview, with Kevin's archer pack images and the "Become the Arrow" cover): bow, arrow and hand must line up as in Kevin's animation, adjusted only for body size; the tilt meant is a cant like the cover's; the string snapped back and an arrow appeared mid Jump · take-off; sheathe/unsheathe were missing.

Audit:
- Every Kevin clip animates two prop bones, `B-handProp.L` (bow) and `B-handProp.R` (draw point). The retarget maps only the 49 body joints, so batch 11 had fitted the bow to the hands instead.
- The free archer pack has `SheatheBack01/02` and `UnsheatheBack01/02` (`_L`/`_R` = the hand that moves). Variant 01 reaches over the shoulder; variant 02 reaches to the lower back/hip (a quiver or belt item), so only 01 is used. No take-arrow-from-quiver clip in the free pack.
- Jump bug: batch 11 pulled the string in any full-body clip whenever the draw hand came within 60° of the bow forearm.

Changes (12a–12e):
- **Baker:** for the archer C6.5 clips, `B-handProp.L/R` are re-expressed relative to the target hand and chest after this rig's FK and written to `<id>.props.json` (pinned in the manifest). The retarget keeps world-orientation deltas, so target hand × relative rotation reproduces Kevin's prop rotation on any body; offsets are source metres. The manifest also records Kevin's bow rig and the prop-frame axis evidence. Sheathe clips get a `swap` marker (prop furthest behind the body): take from back 0.409, put on back 0.591 (left) / 0.545 (right).
- **Axis mapping, from evidence:** at full draw, in the bow prop's frame the arrow direction (bow hand minus draw point) is +X (1, 0.014, 0.016) and world up is +Y (−0.012, 1, 0). Our bow frame is Y = prop +Y, Z = prop +X, X = prop −Z. (12b first mapped from Kevin's bow-model axes; the 12c images showed the limbs along the arm, so the bow root is not attached unrotated in Kevin's prefab.)
- **Studio:** in Bow · draw, Bow · release and the back clips, the bow grip follows `B-handProp.L`. The string goes to `B-handProp.R` once it is behind the grip and within 15 cm of the arrow line, until the release marker; the arrow runs from that nock through the arrow rest, lengthened to match the draw. "Bow tilt in actions": As animated (default), Traditional (rolled 35° toward the draw side about the arrow line) or Upright; `?bow-tilt=` for A/B. The wrist correction keeps limbs and string off the body.
- **Take from back / Put on back** (`bow.unsheathe`, `bow.sheathe`, `.right-hand`): before (or after) the swap marker the bow rides on the chest at the pose Kevin's prop has at the swap.
- **Other full-body clips:** the bow is carried as fitted to the hand, string braced, no arrow; only the archery clips pull the string.

Results (`a4b7a18`, run 46817369178; Verify passed):
- Bow · draw: bow upright and square to the bow arm, string and arrow at the draw hand at the chin, on default and tall bodies; Traditional shows the 35° cant. Full draw is 0.81 m behind the braced string on the default body (Kevin's hands are 0.87 m apart), so the string makes a long V on the rigid limbs.
- Bow · release: string braced from the start (release marker 0), bow upright, then lowered.
- Carried bow (12a run): no pull or arrow in jumps, roll or run; the bow still passes close in front of the chest in Jump · take-off and along the thigh in the roll.
- Open: on the back the bow sits where the hand grabs it, so it sticks up above the shoulder instead of lying across the back; after Take from back the bow is held horizontally at the hip, as Kevin's prop has it.

## Batch 13 — bow above the floor, release starts drawn, tilt moves the body (2026-12-02)

Owner review (Netlify preview at `a4b7a18`):
1. In Slide · start the carried bow went deep into the floor. Cause: the body-aware check covered only the body capsules, not the floor.
2. Bow · release began with the string already straight. Cause: the release marker came from the fastest hand separation over a 0.1 s window; clamped at the clip start, that window put the release at frame 0, though the clip starts at full draw with the draw hand at the anchor.
3. Traditional tilt rolled only the bow: the hands, head and grip stayed as animated, so the fist no longer held the rolled grip and the arrow didn't line up.

Fixes:
- **Floor:** the clearance solve also keeps held segments 2 cm above the floor (y = 0) in carried-bow and archer clips. If the wrist correction can't clear a carried bow (floor or body, 1 cm tolerance), the bow turns about the grip toward lying along the body's travel, only as far as needed (10 steps).
- **Release:** the marker is now the moment the draw hand starts leaving the anchor (2.5 cm relative to the head). Until then the string stays drawn to the draw point and the arrow is on it. Recover is measured after the fastest movement, as for the other clips. Rebaked by CI; committed after review.
- **Tilt as a body adjustment:** Traditional and Upright roll the bow forearm about its long axis (the bow arm points along the arrow), up to 50°, so the bow hand carries the bow and keeps its grip; the head leans a third of the tilt about the arrow line to stay over it. The arrow still runs from the draw point through the arrow rest.

Batch 13 results (`af678e2`, run 46829685205, Verify passed):
- Slide · start, roll and death: the bow stays above the floor, turned toward the travel. At the end of Slide · start the string still crossed the torso.
- Traditional: the bow canted 35° in the bow hand with the grip held, but the string went straight. Rolling the draw forearm too had moved the draw fingers off the arrow line, so they no longer counted as on the string.
- Rebake (run 46829685223): only the manifest changed. Bow · release now releases at 0.042 (0.03 s in): Kevin's release clip begins a frame before the string leaves; the long full-draw hold is the end of Bow · draw. Recover stays at 1.

Batch 13b: the draw forearm no longer rolls (the draw hand stays at the anchor); the carried-bow turn also tries the string on each side of the limbs; review metrics report the bow's own solve (floor and body); the rebaked manifest is committed.

## Batch 14 — tilt keeps the arrow on the fingers, bow clear of the leg after a shot (2026-12-02)

Owner review (Netlify preview at `28767b3`):
1. Traditional, Bow · draw: string and arrow dropped out for a few frames (about 0.17–0.28 s). Cause: the tilt rolled the bow forearm about its own axis. Early in the draw the forearm isn't parallel to the arrow, so that roll also swung the bow sideways; the arrow line moved 15 cm or more off the draw fingers and the string stopped following them.
2. Bow · release, end: the bow lay across the thigh. Cause: Kevin keeps the bow fixed in the hand and lowers the arm; on our body the lower limb crosses the leg, and archer clips only had the small wrist correction.

Fixes:
- **Tilt about the arrow line:** the bow rolls about the line from the grip to the draw fingers (the bow's own arrow axis when the fingers aren't behind it, and after the release), so the fingers keep the same place on the string at any tilt. The hand carries it: the forearm rolls by the part of that roll about its own axis (swing-twist split, up to 50°), the wrist adds the rest (up to 35°). Head lean unchanged.
- **After the shot:** once released, if the bow still touches the body or floor after the wrist correction, it turns about the grip toward the travel, as a carried bow does. The turn now eases in and out (15% of the full turn per frame; a seek snaps), for carried bows too.

Batch 14 results (`f3b8aca`, run 46839320004, Verify passed): Traditional keeps the string and arrow on the fingers from 0.05 s to the end of Bow · draw at 35° (only frame 0 is braced, with the draw hand still in front of the bow). At the end of Bow · release the bow lies in front of the thighs with no contact, in both Straight and Traditional. Merged to main as `41c912c` (PR #150, batches 9–14).

## Batch 15 — grip at the handle centre, bow hung on the back, quiver, arrow from quiver (2026-12-02)

Owner asks: the bow grip wasn't at the centre of the handle; the bow should hang over the shoulder; add a quiver with arrows, and the draw should pull an arrow from it. Reference: the owner's transcript of Shadiversity's "nail catch" video (`assets/reference/Transcripts`). A longbow strung across the chest presses on the chest and snags, and games float it on the back with the string through the body. His fix is a peg tied to the bow just above the arrow rest that slips into a loop on a shoulder strap: the bow hangs at an angle from that one point, string to one side, and the hand reaches back, grabs it by the grip and lifts it off. His ready-to-shoot order is: take out the bow, grab an arrow, put it on the string, shoot.

- **Grip at the handle centre.** Kevin's bow model is symmetric about its handle centre (limbs ±100 cm), and his clips put it on the hand through a prop offset measured on his hand, which differs between the shot clips and the back clips. On our hand that put the handle centre 6–7 cm above the fist in Bow · draw and release, and 2–5 cm off in the back clips (default and tall bodies). The bow now keeps Kevin's angle but its handle centre sits where our fitted grip closes (`StudioViewport` `kevinBow`). Kevin's limb axis agrees with the fitted grip within 9°.
- **Arrow on the bow hand.** The live arrow used to cross the handle at its centre height, 2–3.6 mm into the fingers. It now rests on top of the bow hand: the index knuckle measured once in the fitted grip, plus the shaft radius and support gap (4.8 cm above the handle centre on the default body, 5.6–5.8 cm on the tall), beside the handle away from the thumb. That point is carried through the hand into whatever frame Kevin aims with (`StudioLiveBow.restIn`). The nock, the string-on-fingers test and the tilt axis all use it.
- **Bow hung on the back** (`StudioArcheryGear`). Fitted once per equipped bow from this body's torso skin, in the chest's frame (clavicles and neck fix it whatever the pose), then it rides on the chest bone. A strap over the bow-hand shoulder to the opposite hip follows the torso (the convex outline of the skin in the strap's plane). The bow hangs flat on the back from a loop on it behind the bow-side shoulder blade, from a peg just above the grip. The upper limb points up toward that shoulder at 42°, the string falls low on the same side, and nothing crosses the chest except the strap. The upper tip stays below the top of the head. Mirrored for a right-hand bow.
- **Quiver.** On a strap over the draw-hand shoulder to the opposite hip, its mouth at the top of the shoulder blade, leaning 22° toward the spine, six arrows with the nocks above the shoulder line. Where the two straps cross at the spine the bow lies over the quiver (about 12 cm off the back on the default body, 15 cm on the tall), as close as the body and quiver allow; a short tab joins the loop on the bow's peg to the strap. Fitting takes 14–20 ms.
- **Take from back / put on back.** Before the swap (after it, putting it away) the bow hangs from the loop. It eases between the loop and the hand over 0.15 s at the swap marker, and between Kevin's hold and our carried hold (the hand-fitted bow, as every other clip carries it) over the half of the clip away from the swap. So Bow · take from back now ends with the bow carried as in idle, not horizontal at the hip.
- **Bow · arrow from quiver** (`bow.nock.quiver`, new, built at runtime in `StudioNockFromQuiver`, like the feint; no new bake). The free pack has no take-arrow clip. See **Batch 15b** for how it moves. *Replaced in batch 16 by a retargeted source clip.*

### Batch 15b — arrow from quiver reworked (2026-12-02)

Owner review of the first version (screenshots at 0.18, 0.27, 0.56 and 0.63 s) found: a double arrow (the one in the hand plus the bow's own, because Kevin's draw point drew the string during the clip); a deformed arm and wrist (the elbow folded to 7° passing the shoulder, the wrist bent with Kevin's grab); the arrow cutting through the body as it turned from the quiver to the bow; the string snapping to about 30 cm drawn mid-frame; and a rigid action. Bow · draw itself snapped too: Kevin's first frame has the draw hand 21 cm beside the arrow line and 38 cm behind the grip, so one frame later the string jumped to it.

The clip now runs in phases (`StudioNockSteer` is the per-frame solver, `StudioNockMotion` the path):
- **Reach** (0.72 s): take from back's over-the-shoulder reach, 2.4 times slower and retimed to an even pace (speeding up over the first quarter, steady, slowing over the last). The hand is steered onto the arrow nocks over the whole reach. Spine, neck and head take half of the reach's own lean and turn, easing back as the arrow comes out.
- **Grip** (0.08 s), then **lift** (0.32 s): up the quiver's line and a little out. The arrow points from the fingers through the point where it crosses the quiver mouth, so it slides out of the quiver instead of cutting its wall or the back.
- **Swing** (0.72 s): high over the draw-side shoulder (an arm's bend from it, elbow out and up), then down onto the braced string from above and behind, at an even speed along the curve. Once clear of the quiver the tip turns out to the draw side, then onto the arrow line.
- **Settle** (0.14 s): the nock on the braced string, the arrow through the rest. While nocking, the bow arm draws the bow in by 30% of its reach, so the draw hand reaches the string on both bodies.
- The draw arm eases from the grab pose into Bow · draw's first frame through the lift, swing and settle. Steering sets where the hand goes, and the authored arm sets which way the elbow and shoulder bend. The wrist eases toward straight, and the elbow points out to the draw side and a little up.
- **The string stays braced** through the whole clip. The only arrow shown is the one in the hand; the bow's arrow appears when Bow · draw starts, in the same place.
- **Bow · draw's lead-in** (0.3 s), whatever clip came before: the hand starts on the braced string and eases into the authored draw. The point the string is drawn to moves from the braced string to Kevin's draw point in the bow's own frame, and the bow arm pushes back out. The string never jumps.

Measured (`tests/studio-nock-from-quiver.test.ts`, 60 fps, default / tall):
- Fingers on the nocks at the grab: 0 cm on both.
- Fingers on the braced string at the end: 0.8 / 0 cm.
- Hand speed: at most 2.7 / 4.2 m/s (4.5 / 7 cm a frame; the tall arm is 1.6 times longer).
- The arrow turns at most 7.8° a frame.
- Elbow 39–174° / 38–147° (was 7°). Wrist at most 22° / 26°.
- Arrow out of the quiver clears the body by at least 8.3 / 10.9 cm.
- In the lead-in, the string moves at most 0.4 / 0.9 cm a frame faster than Kevin's draw; after it, Kevin's own quick draw (about 9 cm a frame) plays as authored.

Checks: `tests/studio-live-bow-grip.test.ts` (handle centre in the fist; arrow over the bow hand at Kevin's shot and back angles and at other rolls, default and tall), `tests/studio-archery-gear.test.ts` (bow flat on the back, clear of skin, head, arms and quiver; upper tip below the head; quiver behind the shoulder; rides on the chest; mirrored for the right hand), `tests/studio-nock-from-quiver.test.ts` (catalog row and markers; only the draw arm and spine, neck and head move; ends on Bow · draw's first frame; the measured motion above, through the clip and Bow · draw's lead-in, on both bodies). Targeted Chromium: arrow from quiver, Bow · draw, take from back and put on back on the default and tall bodies, three-quarter and rear views (the forensics spec now accepts the Rear view).

Known limits: the hung bow is rigid on the chest (no swing). The right-hand take-from-back and put-on-back clips reach over the draw-hand shoulder, so their swap no longer meets the hung bow; they are candidates to drop in the keep/drop review. Between the swap and the hand the bow slides over 0.15 s because Kevin's hand grabs where his bow hangs, not ours. The arrow-from-quiver steering is a per-frame correction on top of authored motion. Kevin's draw in Bow · draw stays quick as authored (about 0.1 s from the lead-in to full draw).

## Batch 16 — Bow · arrow from quiver from a retargeted source clip (2026-12-03)

Owner review of 15b (preview at `43c24bc`, 0.28–1.98 s): the draw arm and wrist deformed like elastic. Cause: the clip was steered every frame. A two-bone reach pulled the hand onto a computed path while the wrist was forced toward straight, so the forearm kept the reach's twist and the skin between forearm and hand twisted and thinned. The FREE archer pack has no take-arrow clip (its Load starts nocked; the hand never goes near the quiver); the over-the-shoulder reach in the owner's reference stills is from the paid pack.

The owner supplied "Standing Draw Arrow" (Mixamo, 65-bone rig, 1.03 s at 30 fps), which is the whole action: the right hand reaches behind the shoulder to the quiver (about 0.27 s), pulls the arrow up overhead (0.37 s), brings it forward over the head and down onto the string (about 0.57 s), and draws to the anchor while the bow arm rises, ending at full draw. Owner decisions: it replaces the steered clip, and Bow · release follows it from full draw.

- **Removed:** the runtime-built clip and its per-frame steering (`StudioNockFromQuiver`, `StudioNockSteer`, `StudioNockMotion`, `StudioReachIK`), Bow · draw's steered lead-in, and their test. Bow · draw now plays exactly as authored.
- **Bake** (`scripts/bake-c65-archery-source.mjs`, CI `c65-archery-bake` → `ci/c65-archery-bake`): the same world-delta retarget, profile calibration, residual check (≤ 0.01°) and MakeHuman FK as the Kevin bakes, with a source mapping in `MixamoHumanoidSkeletonAdapter` (Spine → lower spine, Spine2 → chest; Spine1, finger ends, head top and toe ends have no C1 joint; the third thumb phalanx is blended into the distal C1 thumb). Hip path as the reference-only trajectory. The source FBX is committed under `assets/animations/sources/mixamo/` with its hash in `mixamo-archery-references-v1.json`; credit in `THIRD_PARTY_NOTICES.md`.
- **Markers** from the source draw hand: `grab` where it is furthest behind the chest before rising overhead, `nock` where it is nearest the bow hand afterwards.
- **Arrow and bow in the Studio:** before the nock the bow is carried (hand-fitted, string braced, clear of the body and floor). From the grab the quiver is one arrow short and the arrow rides in the draw fingers, held as the clip's hand holds it (a fixed direction in the draw wrist's frame, measured at the nock by the bake), turning onto the arrow line over the last 0.12 s before the nock. From the nock the bow is aimed and drawn by the hands (as Bow · draw outside Kevin's props), the string following the fingers; the bow's own arrow replaces the hand arrow once drawn.
- Product ID and label unchanged (`bow.nock.quiver`, Bow · arrow from quiver); asset `archer-draw-arrow-from-quiver`.

## Batch 17 — Bow · release follows Bow · arrow from quiver; Bow · draw removed (2026-12-03)

Owner decisions after reviewing batch 16: Bow · arrow from quiver already draws the arrow, so the shot is arrow from quiver → release, and Kevin's Bow · draw is removed. Mixamo has no matching release, so Kevin's release is pose-matched to the end of arrow from quiver (option 2 of three offered: same-source release, pose-matched release, crossfade).

- **Bow · draw removed:** dropped from the Kevin source selection, catalog and bake (`archer-bow-shot-load` clip and props sidecar deleted; manifest rebaked; the Kevin action set is now 10 clips).
- **Pose-matched release** (`StudioPoseMatch`, built when the library loads): every joint starts at the last frame of arrow from quiver and eases into Kevin's authored release over 0.25 s (smoothstep). Only a per-joint offset fades; the authored motion, including the release snap at 0.03 s, plays throughout. The hip path is matched the same way (its gap goes into the rest offset and fades out of the positions). From 0.25 s the clip is exactly Kevin's.
- **The bow** starts aimed at the draw fingers, as arrow from quiver leaves it, and eases into Kevin's prop over the same 0.25 s; the string point eases from the fingers to Kevin's draw point.
- Checks: `tests/studio-pose-match.test.ts` (start equals the end pose within 0.01° per joint; Kevin's release from 0.25 s; no step jump at 60 Hz beyond the authored motion; hips continuous on two body heights).

## Batch 18 — Archery positions from the shot clips (2026-12-03)

Owner request: the Archery position menu (Prop · held item) should show the clip poses; the old positions were procedural, outdated and slow (Partial draw ran a full background solve on every slider move).

| Position | Frame shown |
|---|---|
| Bow held | Bow · arrow from quiver, first frame (bow held low) |
| Nocking arrow | Bow · arrow from quiver at its nock marker |
| Partial draw | Bow · arrow from quiver between the nock and full draw; Draw amount picks the point (0 % nocked, 100 % full draw), instantly |
| Full draw / aim | Bow · arrow from quiver, last frame (where Bow · release starts) |
| Release / follow-through | Bow · release at 0.25 s (pose match complete) |

- Choosing a position (or equipping a bow with no animation playing) enters that clip paused at the frame; Play continues from it. The bow, string and arrow come from the clip code, so positions match the animations. Positions are whole-body frames, so the Position menu (body pose) doesn't apply while one is shown. Choosing another animation or putting the bow away leaves the frame.
- **Removed:** the background bow worker (`StudioArcherySolver.worker`, its client and protocol), the pose preview's worker-only partial-draw path, and their tests (`character-studio-bow-worker-queue`, `character-studio-bow-deferred-pose`). The c5.5 audit spec now times the slider without waiting for a worker.
- **Kept:** the procedural bow fit at rest (it builds the bow and its grip), and the procedural stage for the bow stances (Bow · ready, Bow · full draw hold), which layer an upper-body clip and still need it. Moving the stances to the clip-driven bow is a follow-up.
- Targeted Chromium check: new `archeryPositions` targets in the forensics spec (all five positions, Partial draw at 0/50/100).

## Batch 19 — Motion variety; keep/drop decided; source FBX removed (2026-12-03)

**Keep/drop:** the owner keeps all 53 clips under review (table below), and wants more variety so characters don't all share one idle, walk or run.

**Audit of the free packs** (576 FBX): most files are the same motion in 8 directions, with and without root motion, re-exported per pack, or the female set. The walk and run files in the archer, melee, spell and throwing packs are the basic walk and run (hand paths identical to the centimetre), so there is no weapon-holding locomotion in the free packs. Distinct and unused: male Idle 3, Idle 4 and their four transitions, strafe run (six directions; different footwork from the sideways run), talk and fall; and the female set, a separate animation of every motion (for example, the female walk swings the arms about 60 % more).

- **New bake stage** `--stage C6.5V` in the Kevin baker (same retarget, FK and checks; one calibration per pack and rig, the female rig calibrated on its own model), catalog `kevin-free-variants-v1.json`, output `library/variants/` (46 clips), run by the Kevin bake workflow next to the action clips.
- **In the Studio:** male Idle 3/4 and transitions, strafe runs, Talk, Fall; and "style 2" (the female set, usable on any body): idles and transitions, talk, fall, jump (take-off, air, land), turns, walk and run in eight directions, sprint in five. Labels never say male or female. All are full-body, looping where the source loops.
- **Mixamo source FBX removed** from the repository (owner): only the baked clip and the source hash are kept; `assets/animations/sources/mixamo/*.fbx` is ignored and the archery bake is manual. The file stays in git history (removing it there needs a history rewrite).
- **Later:** the female combat clips (attacks, bow, spells, throws), unused male extras (death, damage, ball and boomerang throws, hip sheathe), variant pools per state for game characters (C6.6).

## Batch 20 — Throwing axe grip, held throwing weapons, throws that fly to a target (2026-12-04)

**Axe grip (owner: the axe sat wrong in the hand).** Cause: every prop used one mesh-to-hand rotation fitted to Kevin's throw flights, and a flight fixes only the spin axis, not which end is the head. Kevin's own scene (the pack's `HumanM_ThrowingAnimationsFREE_2.0.blend`, read with a small parser; Blender isn't needed) has each prop bone-parented to HandProp.R, whose rest frame equals the FBX B-handProp.R frame (B-hand.R → B-handProp.R matches the FBX helper's Euler to 1e-4). With its own rotation per prop:
- **Javelin and ball:** tip along B-handProp −Y, as before (only the roll about the shaft changes).
- **Axe:** the head now points the other way (up out of the thumb side, not out of the little-finger side). The blade edge is flipped to match. The spin axis is unchanged.
- **Left hand:** the reflection of the right, as Kevin's `_L` props are. Before, the left-hand stances reused the right-hand helper unreflected.

**Held throwing weapons.** "Weapon and grip" gains Javelin and Throwing axe, each for the right or left hand. The weapon rides Kevin's hand helper in any clip, with no C5 grip solve. Spear · throw and Axe · throw (and the new left-hand copies) show their own weapon in their own hand.

**Left-hand throws.** Spear · throw · left hand and Axe · throw · left hand are baked mirrors of the throws (Kevin baker, C6.5 stage), with the source markers. They are listed in the manifest's `mirroredEntries`.

**Flight** (`StudioThrowFlight.ts`, engine-neutral maths so the game and a later engine port use the same launch). Rule (owner, batch 20b): each weapon has a believable speed band and a preferred release angle.
- **Bands and angles:** javelin 15–30 m/s at 35°; axe 9–18 m/s at 30°.
- **At a target:** use the preferred angle when the speed it needs is inside the band. Closer targets use the minimum speed on a flatter arc (short throws are flat). Farther targets raise the angle toward the longest reach at up to the maximum speed; past that the target is out of range and the weapon stays in the hand. Every reachable target has a low and a high arc at a given speed; the high arc (for lobbing over cover) is an option.
- **Free throw (Studio default, "Throws: Free"):** preferred angle at the middle of the band, landing wherever that goes (javelin about 51 m, axe about 19 m). "At a target" (3–40 m, red ring) aims at a floor point.
- **Javelin:** points along its path from the release on (batch 20 eased it over 0.12 s, so it flew sideways at first). It leaves the hand at the frame, within 0.15 s before to 0.05 s after Kevin's marker, where its shaft is nearest the launch direction (60° of shaft error per second from the marker as a tie-break). Kevin's marker is the hand's peak speed, by which time the shaft has pitched down. The tip ends the arc and sinks 25 cm.
- **Axe:** leaves at the marker and spins end over end at about 2.5 turns a second, timed so the cutting edge leads into the landing (whole turns plus the turn that brings the edge round).
- **Timing:** the release frame is found once by posing the clip. The flight is a function of clip time, so seeking, stepping and looping show the right frame, and the weapon is back in the hand before the release. The Studio metrics report the release time, marker, speed, angle, flight time, landing and shaft error.
- **Limit:** a free javelin is still in the air when the clip ends (2.8 s flight, 1.3 s of clip left), and it stops there.
- **Scope:** Studio presentation only; no hits.

**Chromium check (20b):** the four throws at 44/47/50/60/80 %, `side-wide` and three-quarter, free and with an 8 m target.

**C6.6 (added to the C6 plan):** an aim layer (spine, head and arms toward a target over the clips; IK only to keep hands on weapons and strings) and visible arrows and thrown weapons that follow the combat code's own projectile path from the release marker.

## Batch 21 — Carry hold, flights that finish, carried bow without pops (2026-12-04)

Owner: the last C6.5 fixes; more content (female combat clips, unused male extras, Mixamo locomotion) and the remaining bow polish move to C6.6.

- **Carry hold** (a held javelin or axe outside the throwing clips). Batch 20 left the weapon in the clip's open hand, so it swept through the thigh and legs. Now:
  - **Javelin:** the holding arm takes the javelin's ready-to-throw stance: shaft over the shoulder, tip forward, as in a javelin approach run.
  - **Axe:** the fingers close as in the axe stance, and the arm is held 12° away from the body so the head clears the thigh.
- **Flights that finish:** a flight longer than the rest of the clip (a free javelin: 2.7 s against 1.3 s) carries on in real time once playback reaches the end, then lands. A clip seeked to its end shows the weapon landed.
- **Carried bow turn-clear** (after a shot, slides, falls). Real-time playback showed two pops:
  - **The string side could change in one frame** (a quarter or half roll). It now changes only when another side clears 2 cm more, and the bow rolls there at a quarter turn per 0.25 s.
  - **The turn ran per frame**, so its speed depended on the frame rate. It is now 5 shares a second at any frame rate, and a small turn takes only part of the roll.
- **Measured clearance** (seeked frames): Jump · take-off and Roll · forward end clear of the body. Slide · start ends 1–2 cm into the torso capsule, the closest the turn search finds.
- **Chromium:** a new `playbackClips` option plays clips in real time (loop off) and reads the Studio metrics every frame. The metrics now report the bow's turn (share, roll, penetration) and the clip time. Turning or rolling faster than the rate limits fails the check.

## Handover — open items (2026-12-02)

State: batches 1–19 on main (batch 19 merged as `dc353be`); batch 20 on `feat/c6-5`.

Bow:
1. **Bow on the back** sticks up above the shoulder: addressed in batch 15 (hung from a strap loop); owner review pending.
2. **After Bow · take from back** the bow is held horizontally at the hip: addressed in batch 15 (eases into the carried hold); owner review pending.
3. **Limbs don't bend with the draw**: the string makes a V on rigid limbs, very long on the tall body (1.17 m draw).
4. **Slide · start, end:** the string still seems to cross the torso. Before the turn, the clearance solve measures up to 0.63 m into the body at 36%. After the wrist correction it is 1–3 cm at the end of the clip.
5. **Carried bow** passes close to the chest at the Jump take-off and to the thigh in the roll.
6. **Easing after the release:** batch 14 turns the lowered bow clear, easing at 15% per frame. Check in playback (the Chromium images are paused seeks, which snap) that it eases in and doesn't pop.

Owner decisions:
7. **Hip-path bound:** confirm 1.0 m, or 1.15 × hip height when larger (batch 9).
8. **Keep/drop review** of the catalog rows below (all still pending).

Process reminders: one batch per approved plan on `feat/c6-5`, push once per batch, and merge only on approval. Run the targeted Chromium check by editing `e2e/chromium-targets.json` (currently batch 21: carry hold in a walk and a run, the bow in Jump · take-off, Roll and Slide · start, and real-time playback of the bow and a free javelin). Run the full `[chromium-full]` matrix only at the end of C6. Previews come from the manual Netlify workflow on main (inputs `pull_request`, `reason`).

## Keep/drop review

Owner verdicts after the targeted images, the Netlify preview or the local dev server (default and tall bodies). Dropped clips leave the catalog and chips; their source entries stay for traceability.

| Product ID | Label | Verdict | Notes |
|---|---|---|---|
| `attack.sword.slash` | Sword · slash | keep |  |
| `attack.sword.light-a` | Sword · light 1 | keep |  |
| `attack.sword.light-a.recover` | Sword · light 1 recover | keep |  |
| `attack.sword.light-b` | Sword · light 2 | keep |  |
| `attack.sword.light-b.recover` | Sword · light 2 recover | keep |  |
| `attack.sword.light-c` | Sword · light 3 | keep |  |
| `attack.sword.rapid` | Sword · rapid combo | keep |  |
| `attack.sword.heavy` | Sword · heavy combo | keep |  |
| `attack.sword.feint` | Sword · feint | keep | Runtime-built (batch 9); returns to the Sword · ready stance from batch 10. |
| `attack.shield.strike` | Shield · strike | keep |  |
| `attack.unarmed.jab` | Unarmed · jab | keep | Sword blade still overlaps 3–6 cm (batch 8); unarmed clip. |
| `attack.unarmed.cross` | Unarmed · cross | keep | Sword blade still overlaps 3–6 cm (batch 8); unarmed clip. |
| `attack.unarmed.hook` | Unarmed · hook | keep | Sword blade still overlaps 3–6 cm (batch 8); unarmed clip. |
| `attack.unarmed.hook.recover` | Unarmed · hook recover | keep | Sword blade still overlaps 3–6 cm (batch 8); unarmed clip. |
| `defend.sword.block` | Sword · block | keep |  |
| `defend.shield.guard` | Shield · guard | keep |  |
| `defend.shield.break` | Shield · guard broken | keep |  |
| `react.hit.chest` | Hit · chest | keep |  |
| `react.hit.head` | Hit · head | keep | Small neck shear (batch 4); recheck after batch 8b neck share. |
| `react.hit.knockback` | Hit · knockback | keep | Smaller rib fold remains (36 → 22 folded pairs, batch 6). |
| `react.recover.get-up` | Get up | keep | Sword blade still overlaps 3–6 cm (batch 8). |
| `react.death` | Death | keep | Lower legs dip slightly below the floor ring (batch 4). |
| `throw.overhand` | Throw · overhand | keep |  |
| `spell.simple.enter` | Simple spell · raise | keep |  |
| `spell.simple.hold` | Simple spell · hold | keep |  |
| `spell.simple.cast` | Simple spell · cast | keep |  |
| `spell.simple.exit` | Simple spell · lower | keep |  |
| `dodge.roll.forward` | Roll · forward | keep | Batch 9 image: blade through the face on the tall body; batch 10 solves fully after a seek and adds elbow bend. |
| `dodge.dash.sword` | Dash · sword | keep |  |
| `dodge.dash.shield` | Dash · shield | keep |  |
| `move.jump.start` | Jump · take-off | keep |  |
| `move.jump.air` | Jump · in air | keep |  |
| `move.jump.land` | Jump · land | keep |  |
| `move.jump.athletic.start` | Athletic jump · take-off | keep |  |
| `move.jump.athletic.air` | Athletic jump · in air | keep |  |
| `move.jump.athletic.land` | Athletic jump · land | keep |  |
| `move.slide.start` | Slide · start | keep |  |
| `move.slide.loop` | Slide | keep |  |
| `move.slide.exit` | Slide · exit | keep | Smaller rib fold remains (14 → 10, batch 6). |
| `move.crouch.idle` | Crouch | keep | Deliberately hunched, as in the source (batch 4). |
| `move.crouch.forward` | Crouch · move | keep |  |
| `move.climb.ledge` | Climb · 1 m ledge | keep | Sword blade still overlaps 3–6 cm (batch 8). |
| `attack.sword.strike` | Sword · strike | keep | Markers 0 / 0.242 / 0.318. |
| `attack.shield.bash` | Shield · bash | keep | Markers 0 / 0.333 / 0.963. |
| `bow.nock.quiver` | Bow · arrow from quiver | keep | Batch 16: retargeted source clip (reach to the quiver, arrow out overhead, nock, draw to full draw); Bow · release follows. Replaces the steered 15/15b clip. |
| `bow.draw.load` | Bow · draw | dropped | Removed in batch 17 (owner): Bow · arrow from quiver draws the arrow itself; Bow · release follows it. |
| `bow.release` | Bow · release | keep | Release marker at 0.812 looks late (the string leaves at the start); check the tick. |
| `throw.spear.release` | Spear · throw | keep | Batch 20: the javelin leaves the hand at release and flies to the target. Left-hand copy `throw.spear.release.left`. |
| `throw.axe.release` | Axe · throw | keep | Batch 20: grip from Kevin's scene; the axe spins to the target, edge first. Left-hand copy `throw.axe.release.left`. |
| `spell.cast.one-hand` | Spell · one-hand cast | keep | Markers 0 / 0.089 / 0.196. |
| `bow.unsheathe` | Bow · take from back | keep | Swap at 0.409. |
| `bow.unsheathe.right-hand` | Bow · take from back (right hand) | keep | Swap at 0.409. |
| `bow.sheathe` | Bow · put on back | keep | Swap at 0.591. |
| `bow.sheathe.right-hand` | Bow · put on back (right hand) | keep | Swap at 0.545. |
