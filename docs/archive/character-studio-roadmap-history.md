# Character Studio roadmap — history

Dated status banners and per-slice implementation logs moved out of the [roadmap](../character-studio-roadmap.md) on 2026-11-27. They describe past states and are not current guidance.

## Former status banners

> **Current status (2026-11-28): C6.4 merged (PR #147, `bbc5cd5`); C6.5 started on `feat/c6-5`.** First C6.5 batch: Studio camera views fit the body height, and the shoulder-cap source weights are smoothed in the Studio (issue #121; `?shoulder-smoothing=off` compares). C6.5 scope is one-handed combat from the Kevin FREE packs plus Quaternius UAL1/UAL2: attacks (normal, rapid, heavy), feints built from attack wind-ups, sword block and shield guard, roll and dash dodges, hit reactions and recovery, and the bow, throw and spell release sequences, each with presentation timing markers. Deferred past C6.5: dual wielding, two-handed and polearm attacks and parries, directional dodge and hit variety. Carried over from C6.4: the tall body reaches only a nocked bow (full draw rejected as `bow-unreachable`), the drawn-bow hold uses C5 whole-arm fallback arms, and the shoulder notch (being addressed now). See the [C6.5 review](character-studio-c6-5-implementation-review.md); C6.4 history is in the [C6.4 review](character-studio-c6-4-implementation-review.md). Earlier dated status banners are in the [roadmap history](archive/character-studio-roadmap-history.md).

> **C6.4 final audit update (2026-11-23):** Exact-head Chromium audit #45134179642 passed all 16 per-morphology/group matrix tests (four morphologies × four animation groups; 480 clip samples, 865 PNGs) but its separate transition harness timed out because it tried to start playback before loading an authored clip. The test setup was corrected at feature commit `198cd54195d3e6baca608fb4321ca3a97655e24c`; fresh exact-head Verify and transition evidence remain required. Matrix JSON has zero recorded issues, but measured two-hand contact/orientation residuals and screenshot presentation still require owner visual review; this is not C6.4 acceptance. See [C6.4 implementation review](../character-studio-c6-4-implementation-review.md).

> **Final C6.3 disposition (2026-11-22): C6.3 — CLOSED WITH KNOWN LIMITATIONS; GROUNDING NOT ACCEPTED.** Owner-authorized Outcome B after [failed rendered Chromium #44999846355](https://github.com/Tejasdmanjeshwar/Trilok/actions/runs/44999846355) and [failed Verify #44999850691](https://github.com/Tejasdmanjeshwar/Trilok/actions/runs/44999850691). The unaccepted experimental IK chain in PRs #126/#129 is not promoted; preview-only PR #130 must never merge. Normal Studio locomotion uses **authored FK only**, with the previously merged approved Kevin motions, C1/C5 rig, retargeting, eight-way locomotion, turn clips and existing customization intact. No compliant end-to-end browser pass or owner acceptance was obtained for the final attempted static-support correction. See [closure record](character-studio-c6-3-closure.md), [deferred grounding issue #132](https://github.com/Tejasdmanjeshwar/Trilok/issues/132). **C6.4 begins now without terrain grounding as a prerequisite.**

> **Owner-approved strategic direction (2026-11-21):** Continue browser-native C6.3–C9, using Three.js for an accessible Gameplay Lab and specialized procedural **mini-Blender** Character Studio. Character generation must work in interactive/runtime and baked modes; portable versions, source assets, semantic anatomy IDs and data round trips are required for a **future**, not currently scheduled, Unity/C# port. Do **not** drop browser C7–C9 implementation or start Unity tooling now. Retire browser Studio only after verified Unity parity. [Decision ADR](../architecture-browser-first-unity-portability.md) · [Pre-C6.3 cleanup audit](migration-readiness-cleanup-audit-2026-11-21.md).

> **Latest checked implementation (2026-11-21):** PR #118 (Kevin base), PR #122 (shoulder repair), and PR #123 (24 additional Kevin directional clips) are merged. The owner has approved all 27 Kevin clips for further C6.3 integration. C6.3 has since been closed with known grounding limitations; C6.4 proceeds on the safe FK foundation. Do not read this 2026-11-21 snapshot as active work. Historical status lines below refer to their dates, not active branches.

> **C6.3 update (2026-11-19):** C6.2's four owner-approved UAL1 clips merged through [PR #112](https://github.com/Tejasdmanjeshwar/Trilok/pull/112), main SHA `89130350df0c05f38afe85a3ed2194b2ac93ef97`. C6.3 is being implemented in **one** [draft PR #118](https://github.com/Tejasdmanjeshwar/Trilok/pull/118); preliminary canonical gait blending and foot contact are not final acceptance. Directional authored motion, anatomical bounds, measurements and rendered validation remain open. See [C6.3 record](character-studio-c6-3-locomotion.md).

## C2.4 wrist transition regression / inspector diagnostic slice

The continuing wrist misalignment was outside PR #27's exclusively wrist/metacarpal
vertex sample. The pinned MakeHuman source has 248 weighted wrist vertices per
side; **162 also carry lowerarm01 weights**, 176 also carry lowerarm02. The
previous half-elbow-flexion helper (PR #26) therefore moves visible forearm/wrist
skin differently from the semantic elbow/wrist chain. The focused repair restores
full elbow flexion on the proximal forearm skin reference while continuing to
omit its axial pronation. A CPU-skinned mixed-ownership patch oracle checks
rigid elbow transportation under wrist flexion, deviation, fist and thumb pose;
a half-flexion mutation must fail. C2.4 visual acceptance remains pending a
focused rendered wrist inspection; remaining regions and C2.5 are not signed off.

The lab Bone Inspector exposes live canonical C1 markers, parent links, regional
search, a selected joint, full canonical ID, side, parent and copyable report,
using the same posed skeleton. It does not expose skin-only helper bones as
semantic joints or implement C4 editing.


## C2.4 hand deformation follow-up — thumb-web source transfer

Following the wrist regression correction, the next incremental C2.4 task
audited the imported **palm, thumb and finger-base** geometry against original
MakeHuman weight ownership. The real pinned CC0 source contains 1,606 distinct
rendered source hand vertices per side influenced by the metacarpal/finger
segments. The previous top-four mapping lost the small moving thumb MCP
influence at a five-owner wrist/thumb-web patch, producing a measured maximum
1.116mm difference from the unpruned, same-pose source-weight LBS oracle.

The repair consolidates the passive C1 wrist/palm skin matrices **only when a
vertex has more than four influences and both are present**, conserving
weight and preserving the thumb influence. The C1 palm is an unarticulated
child of wrist today; tests verify their equivalent skin transforms under
finger/thumb, fist, wrist and combined elbow pose combinations. Worst sampled
four-weight-to-unpruned error falls to 0.347mm across combined hand stress
poses (0.026mm under isolated thumb). A mutation restoring the old truncation
must fail the geometric regression. Existing original source-vertex/UV seams,
four normalized influences, FK, rig identity and combat remain unchanged.

The isolated Character Lab now has thumb+wrist and combined hand stress poses,
plus left/right thumb-web close-up views for future render review. **No actual
browser visual acceptance has been established by those CPU tests.**
Remaining C2.4 work includes close-up material/crease/volume review and
shoulder/axilla, forearm, lower-body, neck and jaw deformation. C2.5 and C3
remain deferred.

## C2.4 full-body source-fidelity audit — follow-up to PR #30

PR #31 establishes headless CC0 original-source weighted surface metrics for
shoulder, elbow, hips, knees, ankles, neck, jaw and combined poses. The new
motion-compatible shoulder weight compaction addresses a measured up-to-15.7mm
four-weight truncation defect, reducing the raised-arm source-reference error
to about 5.2mm. See [C2 anatomical import notes](character-studio-c2-anatomical-import.md)
for source selection, edge-strain measurements and mutation tests. This is
**not C2.4 quality completion**: high local edge distortion in axilla,
groin, knee fold and jaw remains, the shoulder's approximate distributed
motion is not anatomically calibrated, no volume/intersection acceptance
has passed and actual rendered visual inspection remains outstanding.
Continue geometric correction incrementally before C2.5; retain the
manual Phase Acceptance Chromium gate for C2.5 and do not start C3.


## C2.4 targeted deformation acceptance — closure decision (PR #32)

**Decision scope: C2.4 only.** The project owner reviewed the Character Lab
visually on the live website and reports no major visible deformation problems.
This is **user-provided visual signoff**, not a claimed independent screenshot
review or acceptance of every possible pose. In conjunction with the measured
source-weight repairs in PRs #23–#31, bilateral CC0 CPU-skinned regression
tests, stable semantic FK, and a green Fast CI run on the closure PR, the
current **C2.4 targeted skinning/deformation implementation** may be accepted
for the next C2.5 verification gate.

The closure adds a final combined headless real-asset regression that compares
actual skinned surface positions across UV-seam duplicates, verifies stable
original source IDs, normalized four-influence ownership, order-independent
FK replay, exact neutral recovery, separate concurrent rig instances, and
exactly-once geometry/material disposal. It does not alter C1 semantics, C2
skin algorithms, D14 combat or any body geometry.

**Explicit non-acceptance / technical debt:** Existing extreme local edge-strain
outliers, small remaining differences from the complete unpruned CC0 source
skinning, approximate shoulder/forearm helpers, and unconstrained muscle
volume/self-intersection evidence remain documented in the C2 import notes.
The user considers the visible result acceptable for **this intermediate
slice**; these numerical imperfections are not proof of zero artifacts or
production-ready anatomy. C2.5 must determine if they represent blockers
under a comprehensive pose matrix, physically plausible joint silhouettes,
desktop/touch render inspection, browser import-time and runtime performance,
memory/resource lifecycle and stable C3 contracts. Any failures reopen
targeted C2.4 corrections before C2 is declared accepted.

**C2.5 is not complete; C3 must not start before C2.5 acceptance.** The
repository's manual full Chromium Phase Acceptance workflow remains reserved
for C2.5 and is not silently substituted with Fast CI or the user visual
review of this intermediate slice.

### C2.5 implementation in progress — PR #33 (not a completion verdict)

The first C2.5 slice adds a versioned, reusable full-body FK diagnostic pose matrix,
replaces Character Lab's duplicate hardcoded switch, and adds full pinned-CC0
CPU-skin regression verification of supported poses, neutral recovery, UV
correspondence, semantic identities and inverse binds. A read-only versioned
morphology baseline auditor checks source identity, topology, skin normalization,
seam ownership, canonical joints and metric conventions without introducing C3
shaping or new combat actors. Expanded desktop/touch captures are defined for
the C2 Phase Acceptance run. Full runtime performance instrumentation,
geometry-strain adjudication, inspected mobile/desktop screenshots and the
manual exact-SHA C2 acceptance workflow remain outstanding. C2 remains open.


**C4.7 owner-directed revision:** The approved UI is one-click Random character, replacing the previously merged style/lock/seed panel. Broad source-supported body/facial randomization is implemented in the focused follow-up; final visual inspection is still required. See [generator record](character-studio-c4-7-generator.md).


## C6.3 Kevin source-retarget audit — Phase A/B instrumentation follow-up (PR #139)

The Kevin audit instrumentation now separates the target's source-rest-aligned baseline from animated deltas rather than comparing only the production retarget equation with itself. Per mapped joint it reports rest-position and rest-world-rotation residuals, retarget-rest alignment correction, animated angular and pelvis-relative position motion residuals, normalized translation motion, segment lengths/ratios, and hierarchy correspondence. A compact summary preserves distributions and worst joint/time evidence; raw per-sample transform objects are not serialized into the private report.

A further source-only hand-prop audit samples B-handProp.L/R world transforms and expresses them relative to the corresponding deforming hand. It reports per-side local position ranges, orientation drift, and source parent identity. This establishes the source attachment trajectory evidence needed to map weapon grips to target equipment anchors; it does not yet assert target grip-axis equivalence, finger contact, weapon contact, or visual acceptance.

Regression fixtures cover intentionally defective shoulder, wrist, hand, thumb/finger, foot and pelvis motion, plus left/right hand-prop relative transforms. The numerical source audit still targets the SHA-pinned 58 male Basic Motions FBX 7700 subset. All-pack male/female 7300/7700 normalization, target attachment comparison, and synchronized source-versus-target Chromium acceptance remain outstanding.

The first integrated decomposition run exposed report serialization overflow (RangeError: Invalid string length) because raw sample objects were included in the report. The report now stores compact distributions/worst cases instead. Fresh Verify, source audit and Chromium runs are required for the latest commits; no acceptance is claimed until those runs complete and the new artifact is inspected.


### Target grip-frame correspondence added

The audit now compares each source B-handProp helper's hand-local transform with the target's actual semantic primary_grip socket, composed from the current target palm transform and expressed in the mapped wrist-local frame. The source suffix mapping is explicit: Kevin .R corresponds to Trilok left and .L to right. Per-side distributions retain position and orientation residuals and worst sample/time records. This is a geometric attachment-frame comparison only; it does not yet measure source/target skinned finger contact, handle penetration, grip pressure, or rendered weapon appearance. No production socket offset or retarget transform has been changed.


The first target-socket comparison exposed an important coordinate-frame issue: source and target wrist-local axes are not directly comparable. The comparator was corrected to transform the source hand-local prop position/orientation through the per-sample source-to-target wrist world-frame rotation before computing residuals. Any residuals from the earlier raw-local comparison are invalid and must not be used as acceptance evidence. The corrected comparator is awaiting a fresh full CI/source-audit/Chromium run.


### First corrected source-to-target grip-frame measurements (58 male Basic Motions clips)

Workflow artifact from head `0fea1074c3dd744683691d410e9608b9879e6392` contains 58/58 clips and 4,951 synchronized sample times per hand. After converting source prop frames through the per-sample source/target wrist world-frame basis, the source `B-handProp` frame and target `primary_grip` socket remain consistently separated by about 32.7 mm on semantic left and 33.1 mm on semantic right. Mean orientation residual is about 85.12 degrees on both sides; per-clip maxima are 32.79/33.35 mm and 85.14/85.22 degrees respectively. These values are stable across the 58 clips, indicating a predominantly static attachment-frame calibration discrepancy rather than a clip-specific retargeting fluctuation.

This is a **diagnostic finding, not yet a production correction**. The source prop helper's asset-axis convention and the intended weapon-local grip origin must be confirmed against the actual Throwing pack clips/props before changing the target socket or weapon offset. The 58 Basic Motions clips do not constitute the Throwing pack acceptance set. No hand-contact, weapon-surface penetration, release-frame or rendered throwing acceptance is claimed.


## C6.4 throwing prop attachment — source evidence and first target profile

The owner-provided Human Throwing Animations FREE archive was inspected independently of the 7700 Basic Motions audit. It contains 100 FBX animation files (50 male, 50 female). Eight throw actions animate the non-deforming B-handProp helper (four male and four female counterparts); the male right-hand actions are:

- ThrowWeapon01_R: 1.5667 s clip; prop helper begins departing the hand at 0.6333 s; maximum source-local displacement 10.99 m.
- ThrowBall01_R: 1.5000 s clip; departure 0.7667 s; maximum displacement 11.79 m.
- ThrowBoomerang01_R: 2.8333 s clip; departure 0.8667 s; maximum displacement 2.46 m.
- ThrowSpear01_R: 2.4000 s clip; departure 1.1000 s; maximum displacement 16.55 m.

The helper is parented to B-hand.R and carries the actual prop transform. It is not a deform joint and is absent from the current 49-joint C1 mapping. Every throw clip also resets the helper to its bind transform on its final FBX key. Therefore the helper must not be treated as an ordinary hand joint or looped as a projectile trajectory. The presentation must detach/handoff at the measured release cue; gameplay remains authoritative for projectile spawn, trajectory and hit resolution.

The FBX 7300 source rest hand frame matches the accepted 7700 source rig calibration within 0.000003 degrees. After the same source-anatomical wrist mapping, the held prop frame is stable before release across the four male actions (maximum position drift below 1.9 micrometres and orientation drift below 0.00023 degrees). Its common target-wrist-local transform is position [-0.01324588, -0.09208599, 0.07454678] m and quaternion [0.49489081, 0.56023213, 0.10135560, 0.65646789]. Source B-handProp.R maps to the negative-X C1 wrist whose canonical graph ID currently says left; B-handProp.L maps to the positive-X wrist whose canonical ID says right. In the rendered +Z-forward front view, negative X is the character's physical right and positive X is physical left. Thus the source right-hand throw is physically attached to the right hand even though its current canonical joint label is left. The profile records both targetCanonicalSide and physicalSide explicitly. This exposes a separate canonical laterality-label inconsistency; this grip correction does not silently rename joints or change the global rig identity.

The generic target primary_grip socket is not the source prop attachment frame: its wrist-local transform is approximately [0.002336, -0.065455, 0.063930] m with identity rotation. The measured source prop frame differs by 32.63 mm and 97.94 degrees. The generic C1 socket is deliberately left unchanged; a separate hash-pinned source-family attachment profile is added at `assets/animations/studio-v1/kevin/throwing/prop-attachments.v1.json`. The reusable PropAttachmentProfileV1 contract validates target rig identity and exposes the held transform only before release, returning null at the handoff boundary. It cannot launch or simulate projectiles.

This is the first data/contract correction, not visual acceptance. Runtime weapon-object integration, actual source prop mesh-origin verification, female target calibration, and desktop/touch Chromium inspection of the rendered throwing sequence remain outstanding. Only derived transform data, source hashes and timing evidence are committed; original FBX and Blender source bytes are not.


The Studio now exposes a diagnostic-only **Right-hand spear (source attachment frame proxy)** equipment choice. It uses `StudioPropAttachmentPreview` to parent a proxy prop beneath the hash-pinned wrist helper frame while preserving the prop asset's own local transform. The preview hides at the measured release cue and never creates a projectile. Its desktop Chromium screenshot is a required C6.3 review artifact; this is a rendered attachment-frame check, not acceptance of the complete throwing animation or a production weapon mesh.

## Kevin five-pack source inventory — 2026-11-24

The five owner-supplied animation ZIPs are tracked under `assets/` as game assets. Their pinned SHA-256 values and ZIP integrity are verified by the read-only inventory command at `scripts/audit-kevin-archive-inventory.mjs`; it verifies each archive against its pinned SHA, reads exact ZIP member names (including literal bracket characters), checks binary FBX signatures and version headers, and emits a private JSON inventory without copying licensed source bytes into the repository.

Verified archive-level inventory:

| Pack | FBX paths | Male | Female | Other | FBX 7300 | FBX 7700 |
|---|---:|---:|---:|---:|---:|---:|
| Archer | 142 | 67 | 67 | 8 | 136 | 6 |
| Basic Motions | 120 | 58 | 58 | 4 | 0 | 120 |
| Melee | 102 | 40 | 40 | 22 | 0 | 102 |
| Spellcasting | 102 | 42 | 42 | 18 | 90 | 12 |
| Throwing | 110 | 50 | 50 | 10 | 103 | 7 |
| **Total** | **576** | **257** | **257** | **62** | **329** | **247** |

The audit preserves every FBX source path and SHA-256, groups byte-identical files with their pack provenance, and validates exactly two distinct male and two distinct female source model variants across the archive family. The Spellcasting archive includes its `HumanM_Model.fbx` / `HumanF_Model.fbx` source-rig pair plus 10 other model/prop FBX entries under its nested `Models/` folder. The “Other” count includes non-sexed FBX assets such as masked poses, source models, props, and weapons.

**Important scope boundary:** this work validates archive identity, ZIP integrity, FBX binary signatures/version headers, path counts, and duplicate bytes. It does not parse or retarget all 514 sexed clips, validate either source model's skeleton/bind matrices, or prove rendered animation fidelity. The executable source-to-target audit remains the 58-clip male Basic Motions 7700 subset. Next work must extend the parser/rig adapter across both FBX generations, both model variants, and male/female rest calibrations before any source-faithful acceptance claim.

## Kevin five-pack FBX source-family audit implementation — 2026-11-24

The next audit implementation is isolated in [PR #141](https://github.com/Tejasdmanjeshwar/Trilok/pull/141), stacked on the inventory and retarget instrumentation PRs #140 and #139.

- `scripts/lib/kevin-source-family-audit.mjs` validates the five pinned archives, exact 576 FBX paths, 514 sexed animation paths, duplicate-byte provenance, 200 male / 199 female unique animation payloads, both FBX generations, and two distinct model variants per sex.
- `scripts/audit-kevin-five-pack-retarget.mjs` is the private-source execution entrypoint. It extracts only to a temporary directory, parses every unique clip with Three.js FBXLoader, validates skeleton topology and mapped rest transforms, verifies four source model variants against their matching animation family, builds four independent source-anatomical profiles (male/female × model A/B), and evaluates retargeted rotations at every authored key and adjacent-key midpoint.
- `scripts/lib/kevin-fbx-source-family.mjs` retains the existing male path and generalizes bind validation to all four source model variants, measuring skin cluster counts instead of assuming 52 for every source model.
- The source adapter now exposes sex-neutral aliases for the shared male/female 56-bone naming and laterality mapping; the existing production male exports remain unchanged.

**Execution requirements:** run `node scripts/audit-kevin-five-pack-retarget.mjs --archives-dir assets --report /tmp/kevin-five-pack-retarget.json` with the repository's pinned dependencies and pinned MakeHuman rig files. The five archives are already tracked game assets; the generated numerical report remains a CI artifact and is not committed.

**Acceptance boundary:** a valid profile and finite retargeted rotations are necessary parser/retarget execution checks, not independent proof of source-to-target motion fidelity. Source skin surface comparison, independent end-effector/contact/weapon-axis residuals, full finger articulation and synchronized source-vs-target Chromium renders remain separate acceptance gates. Do not merge this phase or claim retarget completion until those reports and rendered evidence exist.

## 2026-11-24 Kevin five-pack hosted parser/profile execution

The hosted `kevin-five-pack-source-audit` job passed on workflow run #2400 (commit `03cd7be6391733fb38e6aca6393322372a5bc67e`). It reads the five tracked game archives from `main`, independently verifies each pinned SHA-256 and ZIP integrity, and produced the following verified result:

- 5/5 archives verified; 576/576 FBX paths inventoried.
- 200 unique male + 199 unique female animation payloads parsed.
- All four source model variants parsed and bind-checked.
- Four independent sex/model source-anatomical profiles calibrated.
- 32,744 retarget pose samples evaluated across authored keys and adjacent-key midpoints.
- All 49 mapped anatomical joints validated against each matching source model.
- Maximum skin-bind matrix residual: 0.000578; maximum mapped rest translation residual: 0.0000019 m.
- One male source family uses a fixed -90° X bind-frame alignment derived from the matched model's B-hips anchor; the same matrix is applied to every clip in that family, with zero across-family alignment residual. Other source families use identity alignment.
- Source track normalization deterministically reordered 1,140 out-of-order keys and coalesced 3,812 identical duplicate-time keys. Non-identical duplicate values remain fatal.

The source coordinate conversion is now held by a non-animated parent wrapper, so FBX animation tracks cannot overwrite the unit/axis conversion. Family bind alignment is composed onto that wrapper, and the report uses the post-alignment rest pose for all motion comparisons.

**Motion measurement boundary:** the production retarget + Studio FK consistency measurement has a weighted mean angular motion residual of approximately 0.00000057° and mean pelvis-relative animated position residual of 0.063 m across 1,604,456 joint samples. The target/source segment-length ratio median is 0.846, showing a material default target morphology difference from the Kevin source. These are diagnostic consistency measurements, not independent fidelity proof.

**Still required before retarget acceptance:** independent end-effector and finger/grip-axis comparison; source-vs-target skinned surface/deformation comparison; target morphology calibration against Kevin proportions; weapon contact and release-frame acceptance; and synchronized Chromium source-vs-target previews with captured visual evidence for locomotion, melee, bow, throwing and spellcasting.

The original ZIPs are already tracked game assets under `assets/`; hosted CI reads them from `main`. No private runner, additional archive transfer, merge, or deployment is required for this parser phase. Do not claim final retarget acceptance until the remaining rendered/contact gates pass.


## Kevin independent world-transform fidelity oracle — 2026-11-24

PR #141 now includes `scripts/lib/kevin-independent-fidelity.mjs`, an independent evaluator that does not import, receive, or call the production retarget profile. For every synchronized authored-key and midpoint sample, it consumes only the source and target world transforms, immutable rest transforms, explicit joint correspondences, and target hierarchy.

It reports per-joint and aggregate distributions for:
- pelvis/root translation residual normalized by each rig's measured pelvis-to-neck height;
- pelvis-relative endpoint displacement residual, normalized for differing torso scale and also expressed in target-scale metres;
- world-space rest-relative quaternion angular residual;
- segment length-ratio change relative to each rig's own rest length;
- segment direction-change magnitude residual relative to each rig's own rest direction.

The independent evaluator reconstructs the target's source-anatomical reference pose from the immutable source/target shaft and signed secondary cues using its own frame construction and forward-kinematics implementation. It does not receive the production profile, calibration matrices, or retargeted output. It then compares source and target world-space animation deltas against their respective source-anatomical rest poses, rather than incorrectly comparing the Kevin T-pose directly with the MakeHuman graph A-pose. It retains p95, maximum, per-joint distributions, and worst sample times. A separate synthetic test verifies zero error for matching motion, detects injected endpoint/orientation/segment distortion, and rejects missing mappings/duplicate transforms.

The parser report now includes `independentSourceTargetFidelity`; the existing production transfer consistency metrics remain separate and are not used as the independent oracle. Rendered source-vs-target fidelity, actual source/target skin-surface deformation, finger/weapon contact, and Chromium visual acceptance remain open gates.

The audit also records exact source-model and animation hierarchy names and the animation-only joints omitted by each source model. The 52-bone variants are accepted only when every mapped anatomical joint is present; the report's omitted-joint inventory must be reviewed before declaring hierarchy acceptance.


### Source hierarchy and morphology findings

The first complete hierarchy inventory found no omitted mapped anatomical joints in any of the four source-model variants. Animation-only joints are:
- Female 55-joint family: `B-spineProxy`
- Female 56-joint family: none
- Male 52-joint family: `B-handProp.L`, `B-handProp.R`, `B-root`, `B-spineProxy`
- Male 55-joint family: `B-spineProxy`

The report now adds each model joint's parent and skin-cluster membership, plus per-omission animation-track counts/channels and clip counts. The names alone are not treated as proof that omitted nodes are harmless. In particular, `B-root` and `B-spineProxy` are animated control/helper nodes and require hierarchy/trajectory interpretation even though neither is a mapped anatomical skin joint.

The independent report also separates the authored `B-root` trajectory from skeletal FK pelvis motion. The target actor root trajectory is not present in this FK-only audit and remains a separate integration gate; its absence must not be misreported as a skeletal joint retarget error.

The measured source-to-target rest segment ratios show substantial morphology differences in the default MakeHuman target. The current report includes all 49 mapped joint segment lengths/ratios per family, so these are visible rather than hidden by global scale or per-clip corrections. The current source-faithful angular motion residual is near floating-point tolerance, while endpoint displacement differs where the target anatomy has different segment lengths. Grip/contact acceptance therefore requires actual target morphology/contact IK and rendered hand/prop evidence, not rotation metrics alone.


The pinned FBXLoader compatibility regression test resolves the installed Three.js loader through Node's `createRequire().resolve()`, which is supported by Vitest's transformed ESM environment. Its assertion now checks that the exact unsafe unbound-parent dereference is removed, rather than rejecting unrelated occurrences of the same token elsewhere in Three.js source.

