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

**Pending:** a clean `[chromium-full]` run with visual review of raised-arm and tall-body images.
