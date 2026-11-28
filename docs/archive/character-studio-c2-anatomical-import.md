# C2 anatomical source import — first implementation slice

**Status:** Experimental, does not satisfy C2 anatomy/animation acceptance. Builds import a pinned **MakeHuman bundled core** source asset, and the isolated C2 lab renders it using the existing C1 skeleton with provisional semantic skin transfer. No combat, editor, baking or C8 cutting changes.

## Pin, licensing and provenance

- Original upstream: [makehumancommunity/makehuman](https://github.com/makehumancommunity/makehuman)
- Immutable upstream commit: `a8bc2d54ff0ac92e78ff71431b1023eda42bf482`
- Exact file: `makehuman/data/3dobjs/base.obj` (1,749,303 bytes)
- Full original asset SHA-256 (verified from GitHub Actions workflow run 43180257937): `8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c`; enforced on every web build.
- Git object blob SHA-1 from upstream GitHub contents: `d26635e9326e3cca30778fd7b9c00062b03cce09` (checks over canonical `blob <length>\\0<bytes>` object)
- Human-readable manifest: [assets/makehuman-core.json](../../assets/makehuman-core.json)
- Rights: original MakeHuman bundled core geometry is explicitly CC0 under upstream [LICENSE.md](https://github.com/makehumancommunity/makehuman/blob/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/LICENSE.md); the bundled `base.mhclo` independently includes a CC0 attribution notice listing Data Collection AB, Joel Palmius and Jonas Hauquier. This approval applies only to core bundled graphical assets, **not** AGPL MakeHuman application logic nor third-party contributed libraries or asset repositories. No MakeHuman code is imported.
- Immutable URL: `https://raw.githubusercontent.com/makehumancommunity/makehuman/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data/3dobjs/base.obj`
- **Integrity:** `node scripts/fetch-makehuman-core.mjs` verifies byte count and Git blob SHA-1 **before** publishing the asset into `apps/web/public/anatomy/`; it verifies the recorded SHA-256 in `assets/makehuman-core.json` (in addition to the Git blob hash) and logs the measured digest. Failing any checksum blocks the production build. Development environments without network may use a previously verified cache. The downloaded 1.75 MB asset is ignored in Git and copied into Vite output.
- License obligations: CC0 permits commercial use, modification and redistribution; attribution is retained voluntarily here, with the raw file unmodified and the runtime geometry derived in-memory. A separate policy/legal review is still advised before release.

## What the importer actually does

`AnatomicalTemplate.ts` reads bounded OBJ `v`, `vt`, `g` and `f` records, imports **only the `body` group** from official MakeHuman core (excludes its visually overlapping helper/collision mesh and facial accessory groups), triangulates polygon faces, preserves every original `v` index via the `sourceVertexIds` mapping, duplicates render vertices **only** for UV-corner differences, computes smooth seam-consistent vertex normals from the original source indices, and reports connected components, boundary and non-manifold edges from *source topology* (not from UV duplicates). This provides stable correspondence for future MakeHuman morph delta targets and cut-zone analysis.

Coordinates: importer assumes upstream Y-up/+Z-forward; converts source units explicitly into an approximately 1.88 m baseline using **included body-group** Y bounds (not helper bounds). Center X/Z and ground Y are baked into CPU geometry, **without scaling the scene root or skeleton**. This is a *provisional* head-to-ground alignment, not calibrated anthropometry: landmark localization and source orientation need visual validation. The exact source dimensions and polygon/UV counts are reported by parser/lab on real source input after build. No source vertex IDs are dropped or renumbered; source faces may produce multiple disconnected shells (eyes/teeth), and diagnostic component counts must not be misrepresented as a single watertight body.

Skinning uses actual Three.js `SkinnedMesh` and C1 `SemanticCharacter` joint/bone lookup. A reproducible distance-to-semantic-limb projection assigns at most four finite normalized weights per vertex. **This is not validated anatomical weighting**, and especially does not solve finger identity, axilla deformation, correctives, or head/jaw deformation. The C1 human descriptor's coincident/underspecified finger chains must be calibrated rather than masked by mesh cosmetics.

The original implicit surface remains selectable to compare failures. The lab adds overhead, T-pose, hip abduction and neck poses, an explicit source indicator, skeleton overlay, wireframe, and source topology statistics. Existing animation gameplay/collision remains unmodified.

## Resource and performance boundaries

- Import is bounded at 4 MB OBJ input / 100,000 source vertices, avoids dependencies, caches the downloaded immutable source at build time, and uses a single parsed GPU geometry per loaded lab character. Replacing the active lab surface disposes its geometry, material and Skeleton through the existing owned-resource lifecycle; UV/source ID mapping is retained for future morph/face correspondence.
- Temporary parsing creates full source text plus vertex/face arrays and several topology maps. The initial parser/weight transfer runs on the main thread and is a **feasibility implementation only**. Later worker/cancellation, compact indexed pre-baked representations, LOD, profiling, and mobile memory budgets are required before Studio interaction.
- Unit tests cover deterministic face order, UV seam remapping, topology diagnostics, weights, bounds, disposal, and malformed input. Chromium checks require **imported** geometry rather than silently passing on the fallback; screenshots collect neutral, overhead, shoulder, crouch and wireframe desktop/touch views. These screenshots require explicit human review.
- First workflow run [43180257937](https://github.com/Tejasdmanjeshwar/Trilok/actions/runs/43180257937) completed successfully: TypeScript, 37 Vitest files / 216 tests, build-time asset hash, 12 desktop+touch Chromium checks, and build identity. A 10-image screenshot artifact was downloaded for inspection. **Initial page-level screenshots were inadequate:** desktop clipped the character's lower legs below the browser fold and mobile screenshots showed only the long header/controls and no character. The e2e suite was corrected to capture the **actual WebGL viewport** and the camera was moved closer. The first screenshot set does not constitute anatomical quality signoff; the revised viewport screenshots require a second actual review. All acceptance claims remain provisional pending that review.

## Gates remaining before calling C2 complete

1. Verify full source geometry statistics, source forward orientation, polygon groups, actual source SHA-256 and selected source topology (especially lips, eyelids, palms, 5 individual fingers, groin, axillae).
2. Calibrate actual bind-pose anatomical landmarks against C1 bone positions and separate digit joints. Import/retarget correctly weighted MakeHuman rig data or design anatomy-aware smooth weight painting with twist chains and pose corrective shapes. Current heuristic weighting is for preview, **not production**.
3. Review full deformation images with face/hand and underarm closeups and objective unacceptable artifact descriptions, resolve bind-pose errors, and add pose-space correctives/UV tangent validation.
4. Author **metadata-only** candidate sever boundaries from validated source edge loops, source segment ownership and injury anchors. Do **not** slice or dismember runtime meshes yet.
5. Profile parsing/rendering and regeneration/cleanup on low-end touch and desktop; evaluate compact asset conversion and future morph targets. Verify 1,000-seed combat regression plus normal D14 e2e tests.
6. Do not unlock C3 parameter customization, C4 Studio, or replacement of `AnimatedWarrior` based on a recognizable neutral face alone.

## Body-only topology and visual review (2026-11-12)

[GitHub Verify run 43182529817](https://github.com/Tejasdmanjeshwar/Trilok/actions/runs/43182529817) passed TypeScript, **37 Vitest files / 217 tests**, pinned SHA-256 production build, **12 desktop and mobile Chromium tests**, and built-identity verification. Browser logs reported for the **body group alone**:

| Metric | Incorrect all-group import | Corrected body-only import |
| --- | ---: | ---: |
| Rendered vertices (UV seam split) | 21,833 | 14,517 |
| Triangles | 36,972 | 26,756 |
| Source `v` records retained (for morph indexing) | 19,158 | 19,158 |
| Connected source-face components | 154 | **1** |
| Topological boundary edges | 784 | **0** |
| Non-manifold edges (>2 incident triangles) | 0 | **0** |
| Source topology height (Y units, before metric conversion) | 16.946 (includes helpers) | **16.659 (body only)** |

The body-only surface is a single connected closed manifold by the tested *edge-incidence* definition, not yet by a complete self-intersection/solid-winding test. Measured render geometry is materially better than the earlier capsule/implicit mannequin. **Excluding helper surfaces** fixed an observed floor-length skirt artifact. The additional e2e checks now reject helper import regressions by asserting the real source has one topology component and zero open/non-manifold edges on both device projects.

**Actually inspected, not just collected:** WebGL viewport screenshots (desktop and simulated mobile touch) for neutral A-like pose, shoulder raise, arms overhead, deep crouch and wireframe/skeleton overlays. Neutral now has distinct feet, individual fingers, recognizable facial features and visible hip/leg anatomy. The skirt artifact is absent. The shoulders/elbows and crouch are visibly deforming without an obvious detached shell in these views. These images are *engineering review evidence*, not professional deformation signoff: shoulder elevation/wrist twist silhouette and groin folding still need close frontal/side/back inspection; hand grip poses do not prove finger articulation; full materials/face/eye topology, corrective shapes, robust weight painting, severing loops and performance baselines are **not** validated. Keep issue #15 open and do not enable C3/C4 or swap D14 actors.

**Repeatable screenshot review:** The CI workflow uploads the `c2-pose-screenshots` artifact for 14 days. This review used the viewport-only screenshots from run 43182529817, not the earlier unusably cropped full-page captures. Future releases need more complete pose/device/budget gates.

## C2.4 targeted skin-weight ownership audit (in progress)

The pinned 163-bone MakeHuman source rig contains intermediate articulated segments absent from the C1 semantic graph. An explicit cross-check of the source hierarchy and skin-weight tables found three segment-boundary assignment errors: `shoulder01` weights were driving upper-arm elevation despite the source being parented directly to `clavicle`; `lowerleg02` weighted shin vertices to the C1 ankle; `foot` weighted foot surface to the C1 forefoot. The source `toe*-1` metatarsal/forefoot segment was also assigned to the distal toe joint. For C2.4, retarget these to C1 clavicle, knee, ankle and foot respectively, while retaining both sides, the original source vertices, UV splits, four normalized influences and the existing calibrated FK frames.

This is a targeted semantic skin-ownership correction, not independent twist-bone implementation or full corrective deformation. `upperarm01/02` and `lowerarm01/02` still collapse to shoulder and elbow joints respectively. The shoulder, hip/groin, wrist/palm, forearm twist and facial/jaw silhouettes still need focused actual WebGL visual assessment before any C2.4 completion claim; the full combined stress-pose matrix is reserved for C2.5.

## C2.4 forearm skin twist distribution — incremental slice

The imported source has distinct `lowerarm01.L/R` and `lowerarm02.L/R` weighted regions. Previously both became a single C1 elbow skin transform, so full pronation rotated the entire forearm abruptly from the elbow. The C2.4 lab adapter now optionally installs **two skin-only sibling references** at the calibrated elbow (one per side). The proximal `lowerarm01` vertices follow elbow flexion and parent shoulder movement without forearm-axis rotation; distal `lowerarm02` vertices follow the full semantic elbow transform, with existing source blend weights interpolating across the seam. Wrist and hand remain children of the original C1 elbow and receive full rotation. The original source vertex IDs, UVs, C1 bone mapping, four normalized GPU weights, bind matrices and deterministic FK remain intact. The synthetic C1 prototype does not add helpers.

This is a *two-reference linear blend skinning compromise*, not independently simulated radius/ulna bones, validated muscle bulging, dual-quaternion skinning, or proof of visual volume quality. Possible candy-wrapper collapse, wrist creasing and hand intersection require close actual CC0 browser-render review before final C2.4 acceptance. C2.5 retains the complete combined-pose stress matrix.

## C2.4 shoulder / axilla skin connector (incremental)

The verified CC0 source hierarchy is `clavicle -> shoulder01 -> upperarm01`. Per side, `shoulder01` has 569 weighted vertices (sum of weights 43.98), with 396 overlapping `clavicle`, 514 `upperarm01`, and 491 `spine01`. Collapsing all `shoulder01` weights onto the C1 clavicle prevented the intermediate shoulder/axilla skin from following humeral elevation. This slice creates two additional skin-only connectors with their original shoulder01 head landmarks, preserving the calibrated semantic shoulder's position and parent. The connector's rest-local quaternion follows half the current semantic shoulder rest-relative orientation, so original source weights provide the blend. The exact 0.5 split is a limited engineering approximation, **not** an anatomically calibrated scapulohumeral rhythm. The connector is not a C1 semantic bone and cannot alter authoritative gameplay; neutral transforms and inverse binds remain preserved. Synthetic diagnostic meshes do not add these helpers.

Regression gates cover source bone ordering, source-index weight ownership, four normalized weights, original geometry/UV/index/vertex ID invariance, helper placement, finite inverse binds, deterministic FK, bilateral rest recovery and independence from earlier C2.3 hand/jaw mechanics. Re-check actual 3D poses after deployment (front/back overhead, 1.5-radian shoulder elevation and forward-flexion, underarm close-ups): it is not yet proven that the shoulder avoids collapse, pinching or self-intersection. Reassess the partial motion fraction using measured rendered outcomes rather than claiming AAA-quality volume preservation. The complete Phase Acceptance run remains reserved for C2.5.

## C2.4 elbow bend and wrist skin-band blending (incremental)

The pinned CC0 source independently weights `upperarm02`, `lowerarm01`, `lowerarm02`, `wrist`, and metacarpals. Each side has 207 source vertices shared between upperarm02/lowerarm01, 288 shared between lowerarm01/lowerarm02, and 176 shared between lowerarm02/wrist. Previously, proximal lowerarm01 skin followed full elbow flexion while the upper arm was unbent, concentrating the skin fold at the elbow. The existing *render-only* proximal forearm reference now receives 50% of elbow flexion (and no axial pronation); the original semantic elbow still receives the complete bend and twist. Original source weights determine skin interpolation over the region. There is no extra authoritative gameplay joint.

The CC0 `wrist.L/R` source region (248 vertices per side) previously mapped directly to the full C1 wrist transform alongside the metacarpals. Two additional presentation-only wrist skin bridges are placed at the calibrated wrist bind centers, parented as wrist siblings so existing hand/finger FK remains unchanged. Official `wrist` weights now follow half of the rest-relative semantic wrist quaternion; the metacarpal/palm and finger chains retain full wrist flexion/deviation. All original source vertex IDs, indexed triangles, UV seams and normalized four-influence skin weights are retained. Bind inverses are calculated after calibration and deterministic rest-pose commands restore each helper.

The 50% blend in each region is a **provisional limited linear-blend skinning approximation**, not anatomically measured muscle-volume correction or proof of improved real renders. Potential elbow fold collapse, candy-wrapper twist, wrist narrowing and finger-palm intersections require actual front/side/close-up WebGL review. Do not equate unit-test success with visual signoff; the complete Phase Acceptance Chromium matrix belongs to C2.5.

## C2.4 corrective wrist regression and headless geometry guard

PR #26 tried to soften wrist deformation by mapping the official source `wrist.L/R` skin weights to a 50%-rotating sibling of the C1 wrist, while the metacarpals followed the full C1 wrist. This independently rotating skin band can produce a visible separation from the actual wrist bone/hand. The corrective slice removes the wrist skin helper and assigns the original `wrist.L/R` source weights directly back to the full semantic C1 wrist, without modifying finger, thumb, jaw, source topology, UV seams, source IDs, or earlier C2.4 shoulder/forearm helpers. No arbitrary replacement percentage is introduced.

The new **headless real-asset regression** uses the pinned CC0 OBJ, `default.mhskel` and `default_weights.mhw`. It selects source wrist vertices influenced solely by wrist/metacarpal segments, then computes actual CPU-skinned positions from `SkinnedMesh.getVertexPosition` under rest, bilateral flexion/deviation, elbow pronation plus wrist movement, and combined elbow flexion/wrist movement. For those vertices, independently calculate the full wrist rigid transformation using the original neutral vertices and measured wrist world matrices. Any skin bridge that follows only part of wrist motion fails the distance-to-expected constraint, even when skin weights are normalized and bone matrices finite. A controlled mis-weight mutation proves the geometric check detects erroneous bone attachment. A pinned asset integrity check now runs before the normal Vitest suite via `pnpm test`; existing fast CI automatically exercises the new gate and still includes the 1,000-seed combat replay. These tests verify *one measurable geometric invariant*; other wrist volume/creases, anatomical plausibility and full-pose visual review remain open until C2.5.

## C2.2 experimental official CC0 rig/weight retarget

The follow-up branch `feat/c2-2-official-rig-weights` adopts two additional data-only
files from the **same immutable upstream MakeHuman core revision**
`a8bc2d54ff0ac92e78ff71431b1023eda42bf482` as the imported body mesh:

| Source path | Upstream Git blob SHA-1 | Raw bytes | Upstream license field |
| --- | --- | ---: | --- |
| `makehuman/data/rigs/default.mhskel` | `b02cbecae00143856410d7561adf006d83bf9b3e` | 117,790 | CC0 |
| `makehuman/data/rigs/default_weights.mhw` | `66185806afacf87749be8e5cf6dbf66496b2a6b0` | 897,521 | CC0 |

Source copyright: Data Collection AB, Joel Palmius, Jonas Hauquier.
The fetch script validates immutable Git blob hashes, exact file sizes and CC0
metadata before serving the data. This is **licensed data**, not MakeHuman
AGPL application logic. It is fetched at build time without modeling tools.

`OfficialHumanRig.ts` performs anatomical source vertex-ID weight transfer onto
UV-split imported render vertices, collapses source twist chains onto existing
C1 semantic roles, resolves hand finger IDs by explicit left/right module path,
normalizes and truncates to four influences, and calibrates joint positions from
source vertex-index landmark averages in the same meter-space conversion as
the imported mesh. Skeleton inverse bind matrices are recalculated after
calibration. No C1 IDs, rig schema, gameplay authority or D14 actors change.

**Known quality limitations:** This is an engineering retarget, not complete
production-grade weight painting. MakeHuman's detailed 163-bone default rig
does not map 1:1 to C1's simplified source-neutral skeleton. Source twist
chains, facial controls, metacarpals and toe chains are reduced to fewer
degrees of freedom; finger rotations need measured local-axis calibration.
Incomplete source coverage is reported and currently guarded by the loader,
which falls back to an explicitly labeled diagnostic prototype if necessary.
Deep crotch, elbows, shoulders, jaw and grip silhouettes require screenshot
review. The template must not be promoted to the live arena.

Browser stress-pose coverage is extended with fist, approximate two-handed
grip, wrist and jaw poses, front/side/rear camera views, and screenshot
capture. E2E screenshot existence is **not** proof of acceptable deformation.
The issue #15 anatomical quality gate stays open until measured source coverage,
visual signoff, performance baselines, and all CI checks are verified.


## C2.4 continued wrist overlap diagnosis and headless guard

The fixed PR #27 rigid-wrist test selects only original source vertices whose
entire ownership is wrist/metacarpal. That is a useful anti-wrist-bridge guard
but **does not exercise the overlapping source lowerarm01 skin**. Inspection of
the pinned CC0 weights shows 162/248 wrist-weighted vertices per side share
`lowerarm01`; 176/248 share `lowerarm02`. Even some wrist vertices have a
larger lowerarm01 influence than wrist influence. Source `lowerarm01` is
parented before `lowerarm02` and the real wrist, and C1 collapses the two
distal forearm segments to a common elbow joint.

The residual mismatch is explained by PR #26's half-flexion render-only
`lowerarm01` helper: under elbow bending it does not follow the semantic
elbow-to-hand transform even at source vertices shared with wrist/mitt skin.
Restore **full elbow flexion** for that helper, preserving its deliberate
exclusion of pronation, the authoritative C1 joint, all FK controls and the
original UV/topology/weights. No new skin bones or percentages.

A headless test loads the real pinned CC0 OBJ, skeleton and weights, isolates
original source vertices with overlapping wrist/lowerarm01 ownership and no
upper-arm owner, samples actual Three.js CPU-skinned positions, and checks that
adding a pure elbow bend rigidly transports those same vertices even after
wrist flexion/deviation/fist/thumb commands. It explicitly mutates the
proximal helper to half flexion and demands measurable wrist-skin separation.
Additional tests cover bilateral pronation, deterministic command ordering,
finite deformation and neutral recovery. These tests are part of ordinary
`pnpm test`, not Chromium.

The separate Character Lab Bone Inspector shows posed semantic joint markers,
left/right colors, selectable parent segments, label overlays, filtered/searchable
legend, full canonical IDs, parent names and copyable diagnostic text. Its
browser e2e assertions are retained for later Phase Acceptance but are not run
in intermediate Fast CI. Browser screenshots and anatomical visual judgment
remain separate from numeric acceptance.


## C2.4 focused palm/thumb-web influence compaction (PR #29)

The pinned CC0 MakeHuman weights can have more than four mapped bone influences
at the radial wrist/thumb-web transition. The previous four-largest-influence
policy dropped a small but *moving* thumb-base (`finger1-1.L/R`) contribution
while reserving separate slots for `wrist.L/R` and its C1 palm child. The
existing source maps the four metacarpals onto the single passive C1 palm;
C2.3 has **no independent palm articulation**, so wrist and palm have the
same rest-relative world skin matrix in every currently supported pose.
That kinematic equivalence was confirmed using actual Three.js skin matrices,
rather than inferred from bone names.

For a vertex with more than four mapped influences **and** both wrist and
palm weights on the same side, consolidate their *total weight* into the
palm skin slot before deterministic four-weight ranking. This is an exact
rest/pose-equivalent transformation under the present canonical C1 FK, not
an arbitrary fractional rotation, new skin bone, or source-weight painting.
For all other vertices the existing ownership and four-weight algorithm
remain untouched. Source vertex numbering, indexed topology, normals, UVs,
four normalized skin slots, bind pose, and C2.3 thumb/finger motion stay intact.
If future C1 work gives the palm its own DOF, this optimization must be
revalidated and revised rather than silently assumed equivalent.

**Measured evidence (pinned asset, 1,606 unique source hand vertices/side):**
The original top-four projection differed from the unpruned source-weight
linear blend by up to **1.116 mm** under combined elbow/wrist/thumb/finger
poses. With passive wrist/palm compaction, the maximum measured error is
**0.347 mm** across the same diagnostic pose set, and **0.026 mm** in the
isolated thumb pose. Headless tests compare actual
`SkinnedMesh.getVertexPosition` results with an independently accumulated
*unpruned* source-weight/posed-bone oracle; the thumb-web sources 3683 and
10351 specifically fail when the original top-four truncation is restored.
The full finite/deterministic and index/UV tests continue to run in
`pnpm test` alongside the 1,000-seed combat replay.

Character Lab adds `Thumb + wrist` and `Hand combined stress` pose commands,
plus independent **Left/Right thumb web** close-up camera views. These controls
use original semantic C1 joints and do not implement C4. Browser e2e
assertions exercise the controls at later Phase Acceptance; this incremental
slice does **not** run the full Chromium matrix. Numeric reduction of LBS
truncation error is not proof of artist-quality skin-volume, convincing
webbing, no self-intersections, or a physically accurate thumb base. Actual
WebGL close-up inspection remains outstanding.


## C2.4 shoulder / axilla calibrated-pivot correction (PR #30, in review)

The previous bilateral `shoulder01.L/R` presentation-only skin connector was
bound at the **source shoulder01 head** (clavicle child) but given a fraction
of the **semantic shoulder/upperarm01 rotation** around its *different head*.
Because it is a sibling, that rotation happened around the connector's own
origin. This produced different rotation centers for the overlapping CC0
`shoulder01`, `upperarm01`, `clavicle` and `spine01` influences; the
armpit/upper-arm boundary could stretch even though all bones and influences
looked valid in neutral pose.

We preserve the verified CC0 source hierarchy, source joint landmarks, all
source skin weights, C1 graph, GPU four-weight reduction, and the earlier
half-rotation **pending actual visual assessment**. We change only the posed
connector translation so its partial rotation is centered at the calibrated
canonical humeral pivot, without moving the semantic shoulder, modifying the
inverse bind, or adding a new skin helper. The original connector rest
translation is explicitly restored on every FK application.

A pinned real-asset, headless CPU skin regression selects the original
`shoulder01`-weighted body patch using source vertex correspondence and
indexed triangle edges, then calculates per-edge stretch on the actual
`SkinnedMesh.getVertexPosition()` result under neutral, T-pose, raised,
overhead, forward, adduction, elbow and torso combinations. To prove
sensitivity, a deliberate mutation restores the connector's previous
self-centered pivot **without modifying any skin weights or quaternions**.
Both sides and rest/deterministic replay are covered in `pnpm test`.

Initial exploratory benchmark (716 unique region edges per side; percentages
are *peak per-edge length change*, **not** mm or an anatomical quality score):

| CC0 pose | Old connector self-pivot | Calibrated humeral pivot |
|---|---:|---:|
| Shoulder raise (clavicle + arm) | 554.885% | 547.361% |
| Arms overhead | 553.308% | 541.121% |
| Forward shoulder flexion | 363.404% | 360.929% |
| Combined shoulder/elbow/forearm/wrist | 508.707% | 505.638% |

These extreme local edge-stretch values reveal **significant remaining
deformation artifacts**. Some RMS/p95 scores worsen slightly under the
pivot correction; the change is a local pivot-consistency fix, not a universal
skinning improvement. The `0.5` connector motion fraction remains a
non-anatomical approximation and is **not** validated as optimal. Large
outliers may also reflect four-influence pruning and linear blend collapse;
a further targeted analysis, actual rendered views and anatomical assessments
are required. The dedicated lab now provides front/angled bilateral
shoulder and axilla cameras and combined stress poses, reusing the existing
Bone Inspector. This intermediate slice does **not** trigger Chromium Phase
Acceptance or unlock C2.5/C3.

## C2.4 measured full-body skin quality and shoulder source-fidelity improvement (PR #31)

A pinned-asset CPU skin audit measures genuine indexed body edges on the imported
CC0 OBJ for shoulder/axilla, elbow, hip/groin, knee, ankle, neck and jaw under
independent and combined FK poses. The test uses `SkinnedMesh.getVertexPosition`
and the original source vertex IDs, avoiding UV-seam duplication. It also
checks finite matrices/positions, bilateral near-symmetry for mirrored poses,
strict rest restoration, and original-source-only rigid ownership where the
rendered body actually contains exclusively weighted vertices. The neck and
jaw have no fully isolated source-weight patch **inside the rendered body**
(although such vertices exist in excluded source groups); their visible,
mixed-weight surfaces are still included in the edge-strain and full-weight
reference audits. An ankle-to-knee misownership mutation is rejected by
actual posed skin displacement. Additional synthetic motion-compaction and
real-asset top-four truncation mutations gate shoulder weight fidelity.

### Measured baseline and interpretation

The following **peak local edge-length changes** are percentages of rest
edge length, not vertex displacement, and represent worst individual edges
over representative stress poses. These extreme outliers are not acceptable
production deformations.

| Region / isolated stress | Maximum relative edge change | Maximum absolute edge-length change |
|---|---:|---:|
| Shoulder raise | 531.90% | 41.40 mm |
| Elbow bend/twist | 181.44% | 17.91 mm |
| Hip flexion + abduction | 496.03% | 38.62 mm |
| Knee flexion | 101.50% | 33.60 mm |
| Ankle flexion | 37.29% | 7.61 mm |
| Neck/head movement | 65.88% | 11.58 mm |
| Jaw open | 138.79% | 13.63 mm |

These diagnostics are run by ordinary `pnpm test` without Chromium, with
per-region *regression* ceilings based on the pinned source. Such ceilings
prevent silent worsening; they do **not** establish anatomical acceptance.

An independent reference accumulates every official CC0 source influence
without GPU four-weight truncation, using the very same posed skin matrices.
For the tested isolated movements, maximum positional errors between the
unpruned reference and the existing GPU-equivalent source-weight transfer:

| Region | Previous top-four peak error |
|---|---:|
| Shoulder (raised-arm stress) | 15.6845 mm |
| Elbow (isolated bend and pronation) | 0.2345 mm |
| Hip (flexion + abduction) | 0.9548 mm |
| Knee (isolated flexion) | effectively zero |
| Ankle (isolated flexion) | effectively zero |
| Neck (rotation + head flexion) | 9.5862 mm |
| Jaw (isolated opening) | 2.6987 mm |

This demonstrates that **pruning is a substantial shoulder contributor** but
cannot explain the much larger hip/knee/ankle fold stretching. That remaining
distortion reflects blended skin transforms and joint/topology deformation,
not merely source ownership. Altering leg weights speculatively is not
justified by these measurements.

### Shoulder-only deterministic source-mass fitting

The CC0 shoulder01 source patch contains vertices with more than four mapped
influences. Import now evaluates a finite, deterministic set of real C1 FK
stress matrices **once** after calibrating bone origins and inverse binds,
then restores neutral pose. For only overloaded original shoulder01 vertices,
a greedy constrained compactor merges low-mass source owners into existing
owners, preserving all source mass and at most four GPU influences. Every
candidate is compared against the original complete-source linear blend
target and rejected unless it improves squared positional error over the
ordinary top-four reduction **across the sampled pose envelope**. Unlike a
global heuristic, it never changes the unrelated hip, knee, ankle or the
previously repaired wrist/thumb-web transfer. UV splits reuse the exact
same source-index result. No new C1 joints, helpers, GPU shader technology,
source topology or combat mechanics are introduced.

The measured shoulder raise peak **four-influence transfer error** improves
from **15.6845 mm to 5.1744 mm**; combined articulation improves from
**15.0179 mm to 5.4193 mm**. Remaining positional loss and severe local
edge compression/stretching are not concealed. The sample-fit objective is
not a full skin-volume/occlusion guarantee; fit quality outside the sampled
pose envelope, mobile import cost and actual browser renders still need
evaluation.

The Character Lab now provides bilateral close-ups and combined stress
poses for shoulder/armpit, elbow, hip/groin, knee, ankle and neck/jaw,
reusing the C1 Bone Inspector rather than creating a separate inspector.
The later Chromium test spec asserts these controls, but full Phase
Acceptance remains reserved for C2.5. **C2.4 is still open** until the
observed LBS volume/pinch/self-intersection defects are actually corrected
and relevant rendered deformation is inspected.


## C2.4 focused closure review — acceptance with explicit limitations (PR #32)

Following PRs #23–#31, the project owner has directly inspected the current
Character Lab and considers the visible deformation good with no major
problems. Record this as **owner visual acceptance for C2.4**, not as
independent browser-render artifact review, a quantitative silhouette test,
or evidence of high-quality deformations in every C2.5 stress pose.

The final C2.4 acceptance tests load the exact pinned MakeHuman CC0 OBJ,
skeleton and weights, apply a combined bilateral shoulder/elbow/forearm,
wrist/index, hip/knee/ankle, chest/neck/jaw FK pose and assert:
- CPU-skinned positions at identical original source vertices coincide
  through all actual UV-split render vertices, with the exact same four
  bone indices/weights and neutral geometry.
- FK target order does not change posed positions, neutral rest restores
  within 0.003 mm, and original inverse binds and C1 IDs stay unchanged.
- Two imported rig instances have identical source geometry but independent
  pose state; geometry/material resources dispose exactly once.
- Existing geometry, source-weight fidelity, wrist/thumb/shoulder, mutation
  and deterministic combat replay suites remain mandatory Fast CI tests.

This is a **targeted deforming-skin foundation** signoff, not an assertion
that the extreme per-edge strain outliers recorded above disappear. In
particular, linear-blend volume loss, self-intersections, anatomical muscle
folds, shoulder articulation fraction calibration, and residual source
truncation errors are known limitations for exhaustive **C2.5** validation.
C2.5 must include actual desktop/mobile rendered pose-matrix inspection,
performance and lifecycle measurement, C3-ready stable geometry and bind
contracts, and a manual full Chromium acceptance run on its exact candidate
SHA. C2.4's visual signoff does not complete C2 or unlock C3.
