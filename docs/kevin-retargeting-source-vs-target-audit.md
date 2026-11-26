# C6.4 — Original Source vs Retarget Audit Runner

**Status (2026-11-27):** executed. The rebake found and fixed a 90° FBX 7300 root-basis error in the Archer, Spellcasting and Throwing packs, plus a thumb-segment mapping gap; independent source-vs-retarget pose comparison now agrees within 1°. Results and fixes are recorded in the [C6.4 implementation review](character-studio-c6-4-implementation-review.md). The manual workflow now also publishes SVG overlays to the `ci/c64-rebake` branch (`compare/` folder).

## Purpose

Run the comparison from the original owner-supplied FBX archives checked into `assets/`, not from a re-upload or from already-baked clip JSON. The audit is scoped to all 23 C6.4 selected male clips across Melee, Archer, Spellcasting and Throwing.

## Reproducible workflow

Run **Actions → C6.4 Full Source vs Retarget Audit → Run workflow** on this branch. The workflow:

1. Checks out and records the exact commit SHA and verifies all four source ZIPs exist.
2. Fetches the pinned MakeHuman target skin.
3. Saves the checked-in C6.4 manifest as the comparison baseline.
4. Runs `scripts/bake-c64-kevin.mjs` against the four original ZIPs. The baker verifies archive SHA-256 and byte size, selected FBX source identity, FBX version, source hierarchy/rest consistency, source model skin bind, and the 56-to-49 mapping. It re-imports FBXs with Three.js FBXLoader r180 and retargets onto the actual MakeHuman/C1 runtime.
5. Regenerates the 23 canonical runtime clips in the runner workspace only; no generated assets are committed by the workflow.
6. Emits a per-clip ledger with archive/source hashes, source rest/profile identity, source key count, 49 rotation-track coverage, pelvis translation preservation, root policy, bind residual, MakeHuman skin sample measurements and checked-in-vs-regenerated clip hashes.
7. Runs focused TypeScript/unit regressions, builds the regenerated runtime assets, and runs the existing Chromium forensics matrix (default/short/tall/muscular when selected).
8. Uploads the JSON ledger, generated canonical clips, screenshots and metrics.

## Important evidence distinctions

- The original FBX archives are the source baseline. The checked-in C6.4 canonical clips are the target/runtime baseline.
- The baker's `skinEvidence.maxOffsetMeters` is a magnitude of target skin displacement from its rest position. It is **not** a source-surface-to-target-surface residual.
- The workflow's rendered contact measurements test the regenerated target runtime. They do not establish that the original source animation had the same weapon mesh, source skinned body surface or contact geometry.
- A successful bake, unit test, or build is not visual acceptance. Failed metrics and screenshots must be retained and reviewed.
- This runner currently covers the 23 C6.4 selected clips, not every one of the 257 male archive FBX paths or the female archive set. The wider 257/514-path inventory remains a separate follow-on audit.
- The workflow does not weaken contact thresholds or change gameplay authority. Pelvis translation is visual-only; actor/world motion remains authoritative in gameplay.

## Known limitations to close after first run

1. Add matched-time source-FK versus target-FK per-joint angular and endpoint residuals for every source key and interpolation midpoint.
2. Compare source and target skinned surfaces only where a matching original skinned model is present and its bind is verified; do not infer source skin from animation-only FBXs.
3. Capture source and target side-by-side rendered views for each clip, including hand/finger and prop close-ups.
4. Expand the same source inventory and measurement ledger from the 23 selected clips to the deduplicated 200 male and 199 female unique FBX identities.
5. Keep the four-morphology browser matrix as an independent acceptance gate.

## Current findings — 2026-11-25

### FBXLoader wrapper-scale defect identified and repaired

The first source rebake exposed a false 2.57 m pelvis displacement in `archer-bow-idle-01`. The source FBX's non-bone `Rig` node has an imported rest scale of `(0.01, 0.01, 0.01)`, while FBXLoader exposes a constant `Rig.scale` animation curve of `(1, 1, 1)`. Playing that curve overwrote the imported centimetre wrapper scale and inflated the source hierarchy during sampling. The B-root position and rotation checks alone did not detect this scale mutation.

The baker now strips only the exact `Rig.scale` curve when the target is a non-bone `Rig` with a 0.01 rest scale and every keyed value is exactly unit scale. Non-constant curves are rejected, and the sampled B-root world scale is now required to remain fixed. A focused Vitest suite covers the eligible, rejected, and unaffected cases. The 25 cm canonical pelvis limit was not changed.

### Studio runtime integration

The first Chromium run exposed a second, independent integration gap: `StudioPrivateC64Reference` still rejected every `visual_only` clip, even though the C1 animation schema and `AnatomicalFK.applyRestDeltas` already support a bounded presentation-only root offset. The runtime validator now accepts exactly one root-joint translation track only when `rootMotion: "visual_only"`, enforces the same 25 cm bound, and keeps locked clips translation-free. The root sample remains in the canonical base pose; it is never placed in a pose layer (pose layers explicitly forbid actor-root mutation). In Studio it is applied to the preview character's visual FK root only; gameplay actor movement remains simulation-owned. A focused Vitest suite covers locked clips, valid visual offsets, missing tracks and over-bound offsets.

### Fresh source rebake result

The runner successfully re-imported all **23 selected male C6.4 clips** from the four SHA-256-verified archives, regenerated 49 mapped rotation tracks per clip, and serialized visual-only pelvis translation where the authored B-hips motion is within the canonical bound.

- 23/23 clips freshly rebaked.
- 19/23 regenerated clip hashes differ from the checked-in baseline; 4 remain byte-identical.
- 18/23 clips carry source-derived pelvis translation; maximum sampled displacement is approximately 70.04 mm.
- All four separate male source display models passed their 52-cluster skin bind checks. Maximum bind residuals: Melee 1.10e-6; Archer, Spellcasting and Throwing 5.78e-4 (acceptance bound 1e-3).
- TypeScript check, focused Vitest regressions, and production build passed on run `45561793966`.

These results establish a successful source import, canonical retarget bake and build. They do **not** establish contact acceptance or source-to-target surface equivalence. The Chromium matrix is running separately; its final metrics and screenshots must be reviewed before visual acceptance. The skin sample `maxOffsetMeters` values in the ledger are displacement magnitudes from target rest, not source-vs-target residuals.

The wider 257 male / 257 female archive-path inventory and matched-time source-FK-to-target-FK endpoint/angular residuals remain outstanding.


## Repository operating rule — source assets and audit execution

- Before requesting any source archive from the owner, inspect the current `main` tree and the asset manifests. Do not infer that an archive is absent because it is not present on a feature branch.
- The four original C6.4 ZIPs are authoritative assets on `main`. The audit workflow checks out the C6.4 code branch and `main` separately, then reads the original archives from `source-archives/assets/`. This distinction is intentional: the C6.4 implementation branch does not need to carry duplicate binary archives.
- When a required workflow does not exist, create and commit it, add a push/PR trigger so it actually runs, open/update the PR, and inspect its run logs. Do not stop after describing a manual-dispatch limitation when a push/PR-triggered workflow can execute the task.
- Never claim an audit started until a GitHub Actions run ID exists. Never claim it passed until the relevant job and artifacts have been inspected.
- If the first run exposes an incorrect repository/branch assumption, fix the workflow and rerun it; do not ask the owner to upload assets already present on `main`.


## 2026-11-25 current-main integration sync

PR #145's audit branch has been synchronized with the exact current `main` commit `d2575f76167a0b0db68121b69ddc16f6888a6241` using a two-parent merge commit (`0d0e049cae2359c0c9cec672b870adea785d01ac`). The merge preserves the audit branch implementation while importing the 13 commits that had landed on main since the shared base, including all five original animation archives and the current Netlify preview workflow/scripts/tests. The `.gitignore` resolution retains main's tracked-archive policy and the branch's `.local/` private-input exclusion.

The PR now has no commits behind main. GitHub reports the branch as mergeable but blocked pending review/check requirements; it remains draft and unmerged. This synchronization is not a validation result. The Studio clip-switch correction is under Chromium verification on the exact pre-merge code commit `c0187f44f37deecc8133465d420885a1e54296ce` (workflow run [45569286516](https://github.com/Tejasdmanjeshwar/Trilok/actions/runs/45569286516)); that run's results are pending. The complete audit remains unaccepted until the exact synchronized PR head has passed its checks and its rendered evidence has been inspected.

## 2026-11-25 authored throwing determinism correction

The Studio throwing presentation now follows the retargeted Kevin clip without
secondary hand-pose authoring. Kevin throwing clips are sampled at their exact
source timestamp at full weight, with no history-dependent clip transition.
C5 wrist/palm/finger overrides, finger-contact reconstruction, and the
runtime grip-fitting search are bypassed for this path.

The prop is transformed directly from the animated wrist using the fixed
source-derived helper-local matrix. The previous palm-socket carrier,
per-character attachment offset and live actor-forward spearhead flip have
been removed. A regression test checks that revisiting an identical wrist
matrix and helper calibration reproduces the exact same world matrix.

The authored pelvis/root FK rotation and bounded visual-only translation are preserved separately from the upper-body layer; actor/world movement remains simulation-owned. This change does not alter gameplay simulation or release authority. It is not a claim that the rendered grip or spearhead appearance has passed review.
The exact-head CI and new Chromium side/three-quarter captures remain the
acceptance evidence required before visual approval.
