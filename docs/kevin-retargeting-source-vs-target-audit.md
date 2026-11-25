# C6.4 — Original Source vs Retarget Audit Runner

**Status:** runner added; execution and evidence pending. This document does not claim the audit has passed.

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

## Current finding carried forward

The source-channel audit recorded authored B-hips translation in 18/23 selected clips, while the previous rotation-only bake omitted it. The current branch's baker contains the visual-only pelvis-offset path. This workflow exists to freshly regenerate those clips from the original ZIPs and measure the resulting runtime, rather than assuming the existing JSON has been updated.


## Repository operating rule — source assets and audit execution

- Before requesting any source archive from the owner, inspect the current `main` tree and the asset manifests. Do not infer that an archive is absent because it is not present on a feature branch.
- The four original C6.4 ZIPs are authoritative assets on `main`. The audit workflow checks out the C6.4 code branch and `main` separately, then reads the original archives from `source-archives/assets/`. This distinction is intentional: the C6.4 implementation branch does not need to carry duplicate binary archives.
- When a required workflow does not exist, create and commit it, add a push/PR trigger so it actually runs, open/update the PR, and inspect its run logs. Do not stop after describing a manual-dispatch limitation when a push/PR-triggered workflow can execute the task.
- Never claim an audit started until a GitHub Actions run ID exists. Never claim it passed until the relevant job and artifacts have been inspected.
- If the first run exposes an incorrect repository/branch assumption, fix the workflow and rerun it; do not ask the owner to upload assets already present on `main`.
