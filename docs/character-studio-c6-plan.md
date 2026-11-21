> **Owner-approved C6 boundary update (2026-11-22):** Do **not** connect the new canonical skinned animation system to Gameplay Lab in C6.3, C6.4 or C6.5. Finish and visually validate locomotion, weapon-aware layering and combat animations **inside Character Studio first**. Implement actual Gameplay Lab skinned-actor integration and authoritative movement/combat synchronization in **C6.6**, together with optimization and formal phase acceptance. C6.3 may define/verify a pure movement-snapshot contract and a standalone moving-root Studio test harness, but it must not modify the Gameplay Lab actor pipeline or claim gameplay integration. No new numbered subphases. Preserve combat simulation authority, legacy gameplay actor until real replacement parity, owner-approved 27 Kevin clips, and future-Unity portable data contracts. This decision supersedes older C6.3 prose requiring Gameplay Lab wiring in C6.3; later detailed work packages below reflect the new boundary.

> **Updated C6 implementation scope (2026-11-21):** Existing C6.1/C6.2 and merged Kevin library (PRs #118/#123) remain valid. Owner-approved 27 Kevin animations need no further clip-selection intake; continue C6.3 Steps 2–5. Three.js **remains** the active Character Studio and Gameplay Lab throughout C6–C9. The intended future Unity native port is deferred; preserve C#-portable data, seeds, semantic joints, source rig profiles, recipes and measured test oracles. Complete browser C6.4–C6.6 as needed for playable visual/gameplay validation rather than artificially halting them. See [browser-first migration ADR](architecture-browser-first-unity-portability.md) and [pre-C6.3 structural cleanup audit](migration-readiness-cleanup-audit-2026-11-21.md). Earlier PR #118 draft references below are historical.

# Trilok C6 — Hybrid Animation Production, Retargeting & Runtime Integration

**Status:** C6.1 and C6.2 foundations are merged; C6.3 remains under active implementation via PR #126 and child PR #129 (preview-only PR #130 must not be merged). C6.4–C6.6 and formal C6 acceptance are outstanding. Historical PR #118 references elsewhere are not an active implementation status. C6.1 contract/reference implementation merged in [PR #106](https://github.com/Tejasdmanjeshwar/Trilok/pull/106) with successful post-merge Verify on `aaab465120f214337ba69db438925faf9f7bce67` (see [C6.1 implementation audit](character-studio-c6-1-foundation.md)); C6.2 owner-approved calibrated four-clip foundation merged via [PR #112](https://github.com/Tejasdmanjeshwar/Trilok/pull/112) at `89130350df0c05f38afe85a3ed2194b2ac93ef97`; C6.3 implementation is incomplete on [draft PR #118](https://github.com/Tejasdmanjeshwar/Trilok/pull/118), and C6.4–C6.6 and overall phase acceptance remain unimplemented. Created 2026-11-18 after owner explicitly authorized optional Blender/external animation software for **internal workflows**.

**Parent roadmap:** [Character Studio C0–C9](character-studio-roadmap.md)  
**Tracking:** [C6 Issue #104](https://github.com/Tejasdmanjeshwar/Trilok/issues/104)  
**C5 predecessor:** [Issue #81](https://github.com/Tejasdmanjeshwar/Trilok/issues/81) (formal acceptance remains separately tracked)  
**Nonblocking browser automation follow-up:** [Issue #103](https://github.com/Tejasdmanjeshwar/Trilok/issues/103)

## 1. Objective and acceptance meaning

Produce high-quality, anatomically credible, reusable character animations by combining **scriptable external/offline production**, **reproducible animation baking**, **shared Three.js-compatible runtime clips**, and **lightweight runtime IK/procedural correction**. Gameplay and character Studio must preview/play the **same skeleton representation**, not merely similar copies.

AAA-aspirational quality is a target, not an assertion. A playable procedural proof-of-concept or a successfully exported GLB is *not* visual acceptance. Evaluate real captured animation at several morphologies and on low-power devices; report defects and evidence.

### Explicit developer tool policy

1. **Allowed internal development tools:** Blender (including headless Python scripting), authored animation tools, compatible mocap/retargeting tools, modeling helpers and other external software, if materially better for production efficiency or quality. Automated generation/ingest is preferred over manual work. Do not ask the owner to install Blender, animate by hand, or use third-party editors.
2. **Optional, not a runtime requirement:** No Blender executable, Python integration, proprietary service, external editing account, or user-side download may be required for the public Game/Studio to load, customize, animate or play. If a build-time tool is unavailable, fall back to checked-in, already validated distributable motion assets or a documented browser-native procedural reference; never silently invent tool output.
3. **Tool evaluation gate:** Verify whether the chosen tool is installed and executable in the actual agent/CI environment. Compare quality, scripting/headless support, source licensing, output redistribution rights, maintainability, platform constraints, worker cost, tool pinning and reproducibility with a browser-native Three.js alternative. Blender is authorized, not mandatory. Do not assume tools exist in a new session.
4. **Legal provenance:** Track source URL/creator, license version, attribution, commercial-use/redistribution permissions, download revision, SHA-256, derived clip lineage, exporter/solver versions and transformation scripts. Distinguish licenses of a tool's code from rights over its generated data. Never incorporate unverified animation packs, restrictive mocap datasets or AGPL source code into the proprietary runtime without specific review. Update `THIRD_PARTY_NOTICES.md` when real third-party assets/dependencies are added; don't assert new licenses without evidence.

## 2. Verified starting boundaries (re-audit HEAD before implementation)

When this plan was drafted, the latest checked `main` was `706207c942137a36c9d53df58e2d1666cce9ccff`; standard main Verify `#44287189170` succeeded. **These are a historical planning baseline, not a fixed future SHA.**

- `apps/web/src/studio/StudioPosePreview.ts` owns procedural anatomical FK, source rig joint constraints and C5 equipment pose/IK alignment. Avoid creating a second human rig or losing current bow, shield, sword and two-hand contact behavior.
- `apps/web/src/actors/AnimatedWarrior.ts` is the existing combat-facing presentation adapter with locally authored Three.js QuaternionKeyframeTracks for an older simplified actor. Preserve its public methods/commands as the adapter is incrementally migrated; don't replace combat data or break D14 timing.
- `packages/choreography/src/index.ts` provides elapsed-millisecond timelines and validated event ordering. Authoritative game events are supplied by combat; sampled animation and annotations must never independently award damage, create projectiles, alter legal dodge/parry windows or choose targets.
- `apps/web/src/characters/geometry/AnatomicalFK.ts`, `SkinningSpike.ts`, `AnatomicalPoseMatrix.ts`, `HumanPoseCorrectives.ts`, `apps/web/src/studio/StudioHumanModel.ts` and `packages/character-core/` establish anatomical transforms, skin and semantic metadata. Verify actual files, coordinate conventions and interfaces before coding.
- `apps/web/vite.config.mjs` currently compiles game and Studio as separate pages in **one output bundle**; `wrangler.jsonc` currently deploys that output as **one Cloudflare Worker**. Distinct app URLs/deployment cadences are *not* implemented just because routes have isolated bootstrap modules.
- `package.json` currently builds via Vite/pnpm; no Blender development dependency is declared. Do not impose a Blender install on normal PR Verify until a reproducible optional workflow is demonstrated.

## 3. Architecture: authored source vs baked motion vs runtime state

Use explicit, versioned data contracts rather than serialized anonymous Three.js scene graphs:

- **Authoring source:** optional `.blend`, authored scripts, generated motion parameters, mocap source and retarget rules stored/pinned with provenance where licensing and size permit. External software is a build-time producer only.
- **Canonical reference rig:** typed skeleton/joint identifiers, hierarchy, bind/rest transforms, orientations, units (meters), handedness, forward axis, scale, joint constraints, IK effectors, grip/socket identities and optional future extension joints. Determine mapping from existing Trilok semantic graph; do not re-root deform rigs arbitrarily.
- **AnimationClipV1 (proposed):** schema version, id, source asset provenance/hash, rig topology/bind compatibility ID, duration/sample rate, pose tracks (local quaternions with normalized continuity plus translations only where legal), masks, root trajectory policy, additive/base modes, contact metadata, optional labels, hashes and migration rules. Source clip sampling should be deterministic given the same toolchain/version and inputs. Reject NaN/infinite values, invalid channels, missing joints, path traversal, incorrect units, malformed time samples, discontinuous quaternion signs and invalid source licenses.
- **Offline bake/ingest:** deterministic sampling of rigs/motion into canonical motion tracks; optional thinning/compression with bounded tested error; origin normalization; explicit Blender/glTF import normalization; export canonical clips in a Three.js-compatible representation and sidecar validated metadata. Build-check assets and exact checksums. A binary export alone is not validated rig retargeting.
- **Runtime evaluator:** one canonical pose buffer and ordered stages: sample base/masked clips → layer/additive blending → morphology retarget → constrained torso/limb/foot/hand IK → pose correctives → apply skeleton and render. This order is *proposed*; profile/verify solver dependencies and contacts rather than assuming these passes commute. Cache allocations and dispose resource owners correctly.
- **Presentation vs authority:** simulation owns location/velocity, attack intents, reaction window, hit result, projectile origin/trajectory, limb status and damage. Animation/root motion is presentation-driven or explicitly requested through validated simulation commands. Rendering cannot generate gameplay events or stretch a defensive window.
- **Morphology strategy:** bake a curated **reference motion library** for stable skeleton families and retarget to valid proportions. Runtime solves contact/foot and socket alignment; optional cached morphology-specific derived clips only where measurements justify them. Preserve C5 bone/skin and weapon grip semantics.
- **Portability:** browser needs Three.js-compatible decoded clips or a versioned runtime-specific compact format; internal tooling output (e.g. source GLB) is not an unconditional dependency. Make GLB import/export possible as tooling, but C9 owns production-level full character GLB packaging.
- **Safety/ownership:** tooling that bakes animation has no ability to mutate combat authority; tests ensure no double damage, early hit, changed projectile coordinates or altered reaction grace.

## 4. Explicit work packages (implementation suggestions, not completed milestones)

### C6.1 — Audit, canonical rig/clip contracts and tool feasibility

- Re-read latest `main`, current files, roadmap, issue #104, C5 capabilities, tests and source rights.
- Measure existing actor/Studio skeletal compatibility and animation costs; list known coordinate axes, semantic bones, root/hip movement, current grip constraints and performance baselines.
- Define versioned clip schema/validators, skeleton ID/reference bind metadata, deterministic sampling API, root-motion and timeline synchronization policies and adapter interface for `AnimatedWarrior`.
- Spike headless Blender availability/scripting **without making it a normal runtime dependency**; assess alternate offline methods if tool unavailable or headless nondeterminism is high.
- Implement a tiny readable reference pose/clip and pure validation/sampling tests to prove the contracts; **do not yet attempt a new complete animation UI or game actor migration**.
- Exit: TypeScript tests + determinism/replay CI green, documented source/tool feasibility, single-clip round-trip and no C5 regression.

### C6.2 — Reproducible clip ingest, bake and Studio playback

- Add a narrowly scoped offline generator/importer (external Blender/GLB where viable; Three.js procedural fallback) with pinned versions, content hashes, asset provenance and safe inputs.
- Validate a few reference motions (idle, step, one weapon gesture), including rest-pose bind, quaternion continuity, sampling bounds, clip compression errors and export/import equivalence.
- Render them against the **existing Studio skinned human** with controllable speed, pause/seek, side/front/rear camera and frame stepping; no proxy rigs.
- Keep the baking UI minimal; persist content artifacts as development assets, not user-facing character Save/Load.
- Exit: deterministic source-to-clip rebuild evidence, render captures, and verified resource disposal.

### C6.3 — Studio-validated grounded locomotion (NO Gameplay Lab integration)

- Complete all approved Kevin forward/backward/strafe/diagonal/turn gait transitions, starts/stops, animation-phase validation and deterministic stance/swing contact metadata. Do not reopen the already owner-approved 27-clip selection.
- Diagnose persistent idle-foot jitter using FK-only versus previous reactive grounding versus animation-driven planting on identical full-loop samples. Correct source/retarget/solver defects rather than hiding them with thresholds. Replace reactive gait contact acquisition with stable authored-foot anchors, C5-constrained analytic leg IK and bounded pelvis adaptation. Flat-ground stable idle should not run unnecessary ground-seeking IK.
- Prove foot support, sole slip, heel/toe rollover, knee planes, pelvis, slopes, unreachable targets, turn/switch/airborne behavior and resource disposal on default, short, tall and muscular *real skinned Character Studio* characters. Compare fixed-rate deterministic measurements and variable-frame Chromium, desktop and touch.
- Expose a pure/versioned presentation input contract for simulation-owned position, velocity, heading and grounded state; use a self-contained translated-root **Studio test harness** where needed to verify world-space support without game integration. Never let presentation move the simulation-owned root.
- Preserve reduced-motion and mobile fallbacks. No Gameplay Lab actor migration, attack animations, combat blending or combat-state event synchronization in C6.3; those are later C6 work.
- Exit: green exact-head asset/typecheck/test/replay/build gates; measured temporal jitter, slip, penetration, IK/pelvis CPU and memory; real Chromium visual QA; fresh Netlify Studio preview and owner review. Do not claim owner acceptance until confirmed.

### C6.4 — Masked animation layers and weapon-aware full-body IK in Studio

- Build reusable lower-body locomotion + independently sampled/masked upper-body gesture/aim layer composition. Use C5 approved weapon poses and test reference gestures; full combat clip authoring belongs to C6.5.
- Calibrate spine/shoulder/forearm/twist freedoms, bimanual grips, hand/weapon/arrow contacts and foot-support priority on the single canonical rig, including locomotion while holding equipment and interruption/weight transitions.
- Keep source and procedural layers deterministic, composable and portable; do not attach the new skinned actor to Gameplay Lab.
- Exit: real-character morphological animation-layer/weapon-contact acceptance matrix; rendered multi-angle/motion previews; measured socket/foot error, CPU/memory, accessibility and lifecycle regression coverage.

### C6.5 — Canonical combat animation library, Studio preview and timing contracts

- Produce/ingest/validate, bake and retarget compelling normal/rapid/heavy melee, feints, parry/intercept, riposte, dodge, bow aim/draw/release, hit reactions, recovery and victory motion as data-defined canonical skinned-rig clips and optional overlays. Respect source provenance and rights.
- Preview and refine transitions, weapon grips, upper-body masks, feet and contacts for all supported human morphologies **inside Studio**, including moving/aiming/attacking sequences; do not confuse an older proxy-warrior clip with canonical production combat motion.
- Add versioned presentation event markers and deterministic choreography/timing sample fixtures that can later consume simulation-authoritative combat snapshots. Annotations never create damage, projectiles or defensive windows.
- Audit C6.5 clips and timeline fixtures against D14 domain invariants with pure tests; keep the Gameplay Lab `AnimatedWarrior` pipeline unchanged until C6.6.
- Exit: visually reviewed, licensed, reproducibly baked combat clip library on canonical skinned characters; usable contact/timing contracts; regression and profiling evidence.

### C6.6 — Gameplay Lab integration, optimization and one phase acceptance

- **Only now**, after C6.3 locomotion, C6.4 weapon-aware layers and C6.5 canonical combat clips are independently validated, adapt the Gameplay Lab presentation layer to the **same canonical skinned character** and shared animation pipeline used by Studio. Preserve stable gameplay actor APIs and legacy proxy fallback until demonstrated replacement parity.
- Connect gameplay-authoritative movement position/velocity/heading/grounded state to gait selection, world-space foot planting, turns, starts/stops and terrain correction. Root movement must remain simulation-owned; no treadmill-only proof may be used as evidence of translated gameplay.
- Connect combat-authoritative action/state/choreography timestamps to attack/defense/hit/bow presentation, animation layers, weapon grips, and animation contact/event markers. Never change combat damage, hit decisions, projectile origin/trajectory, AI legality, reaction windows, or wound/arrow history.
- Compare real skinned actor and existing legacy actor over deterministic combat/locomotion replays, transitions and actual browser encounters. Retain functional fallback until verified feature, quality and performance parity; remove duplicate/retired paths only when evidence justifies it.
- Retarget and optimize across supported human morphologies; preserve extensible C7 hooks without prematurely implementing nonhuman rigs. Measure clip sizes, decode/load, CPU/GPU, mobile, allocations and memory, including lifecycle and reduced-motion/accessibility.
- Complete mandatory C6 phase cleanup audit; verify animation source rights/provenance, all existing combat deterministic replays, CI, real desktop/touch Chromium functional and rendered visual regressions, final exact-`main` build identity and separate Cloudflare deployment identity.
- **One formal C6 Phase Acceptance** on the verified exact merged `main` only after required tests and owner visual signoff. C5 closure remains its own acceptance decision.

## 5. Acceptance matrix and non-goals

For each work package, require:
- Strict TS, unit and deterministic timing/replay tests, source hash verification, stable clip validation and build identity.
- Automated checks for quaternion normalization/sign continuity, clip bounds, root speed/contact drift, retargeted wrist/foot contacts, grip/socket error, and no out-of-range joint rotation. Calibrate numerical thresholds from the current rig and frame sampling; document them rather than inventing fixed numbers.
- Rendered side/front/back inspections for representative nominal and extreme morphology on desktop/touch; annotate actual failures. Validate playable game and Studio compatibility, contact correctness and shader/skin behavior.
- Profiler evidence: CPU sample, worst-frame time, WebGL draw/skin cost, memory allocations and device dimensions. Report observed numbers and disposal, not blanket AAA claims.
- Check all combat gameplay invariants are unaffected: damage, projectile origins, hit region, parry/dodge windows, AI action legality and replay determinism.
- All new third-party sources and license obligations remain traceable. Reduce-motion and keyboard-accessible controls are non-negotiable.

**Non-goals:** Shipping Blender in browser; requiring the owner to manually animate; building a full custom Blender competitor before clip playback works; complete C7 nonhuman rigs; C8 dismemberment and damage consequences; C9 persistent Save/Load and final character GLB bakes; new combat authority; photorealistic quality claims without real images and measurements.

## 6. Delivery and parallel app deployment

**Repository stays a monorepo initially.** Studio and Game already have different Vite HTML entrypoints but share packages and a single Cloudflare output. An independent infrastructure phase can produce `trilok-game` and `trilok-studio` deployables with independent build-info manifests, separate Cloudflare Workers/deploy pipelines and explicit channel promotion, while sharing the canonical character/animation packages. This is a **proposal**, not an existing capability. Do not claim new public URLs until deployed and verified. Neither C6 nor the next campaign should depend on duplicate repositories or duplicated runtime rigs.

For each C6 slice: audit latest main → scoped feature branch → implementation + tests/docs → Verify PR CI → review/merge only after green CI → verify main SHA and deploy when applicable. Keep manual full Phase Acceptance reserved for C6 completion. C5 residual browser test timing [#103](https://github.com/Tejasdmanjeshwar/Trilok/issues/103) is tracked without delaying unrelated C6 work.

## Major-phase hygiene requirement

At C6 closure, complete the [mandatory cleanup gate](phase-closeout-cleanup-policy.md), including tracked dead-code/legacy Lab retirement and CI workflow rationalization against the [November 2026 repo audit](repository-cleanup-audit-2026-11-18.md). Supply the committed `Phase: C6` cleanup report to manual Phase Acceptance. Preserve C5 contacts, active `SkinningSpike`, legacy-combat adapter until proven replaced, and unique MakeHuman/visual regression tests. Do not interpret subphase CI as formal C6 acceptance.

## 7. New-session handoff

**Current next task is C6.3 only** (not a restart of C6.1 or C6.2). Reinspect the latest PR #126, child #129 and preview-only #130. Finish source-validated gait contacts, analytic C5 IK, pelvis, deterministic transitions, idle-jitter root cause, morphologies, real rendered QA, exact-head CI and a fresh Netlify /studio/ preview. No Gameplay Lab or combat animation changes until C6.6. Resolve outstanding test failures and owner review before claiming completion, and keep C6.3 as one unnumbered work package.

### C6.2 owner-accepted clip selection (2026-11-19)

The previously experimental Quaternius UAL1 calibrated idle/walk/jog/sprint were accepted following real Netlify preview review. The C6.2 promotion retains all four clip samples unchanged, moves them into `assets/animations/studio-v1/`, removes the older inferior 3-clip reference files, and exposes exactly four approved Studio motion options plus Static pose. `source-anatomical` calibration uses the same versioned 49-joint, signed anatomical-frame retarget profile; `pnpm animation:bake` and `pnpm animation:verify` now target it. Later C6 subphases remain scoped separately; this is not acceptance of foot contact, motion blending, combat layers, nonhuman rigs or all C6 work. See [official C6.2 implementation record](character-studio-c6-2-baking-playback.md).
