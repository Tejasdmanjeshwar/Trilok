# Kevin Retargeting — Phase A Baseline Audit

**Status:** Phase A reconnaissance in progress; baseline findings recorded, not yet complete source-vs-target acceptance.  
**Audit branch:** `audit/kevin-retargeting-phase-a`  
**Base:** `main` at `4b4782f42ac9ee96f280cf2fb9ee6a836c0f9c8d` (2026-11-23)  
**Scope:** Kevin source intake, source-family identity, 56-to-49 anatomical mapping, FBX normalization, animation-channel fidelity, root/pelvis motion, hand/prop attachment, target skinning, morphology and rendered evidence.

This report distinguishes repository facts, code-confirmed behavior, and questions that require original source-asset measurements. It does not declare the retargeter accepted.

## 1. Repository and PR reconciliation

- Latest identified `main`: `4b4782f42ac9ee96f280cf2fb9ee6a836c0f9c8d`.
- PR [#137](https://github.com/Tejasdmanjeshwar/Trilok/pull/137) is open and unmerged.
- The live compare of `main` with `feat/c6-4-throwing-root-cause` reports **248 ahead / 0 behind**, with the current main SHA as the merge base. An older PR comment saying 189 commits behind is stale.
- The latest explicitly identified correction in the PR discussion is `0f728251a215fb6836b1ba8cce7881773bd1685b`. Its associated Verify run [#45203022426](https://github.com/Tejasdmanjeshwar/Trilok/actions/runs/45203022426) succeeded. This verifies that commit's CI, not the current rendered grip or full morphology acceptance.
- The PR branch contains useful 7300 import, C6.4 clip, prop-basis, contact-diagnostic and Chromium workflow work. It must be reviewed selectively; no blind merge or destructive rebase.
- The current main SHA has no reported combined status checks in the connector response. Do not infer a green current-main Verify from the older PR run.

## 2. Kevin inventory and coverage baseline

### 2.1 Kevin Basic Motions family on main

Source manifest: `assets/animations/sources/kevin-basic-motions-v1.json`.

| Property | Recorded value |
|---|---|
| Original archive SHA-256 | `063d5e1822f85549d14035ef342b1feae45bac37962499a8b478c7eb997200cd` |
| Verified source subset SHA-256 | `61a6fc0487048df0b83fe94200f34ce82177a125973ab2b512707c9d0cd8c2a9` |
| Male source-family inventory | 58 FBX clips |
| Animation skeleton | 56 nodes |
| Canonical C1 mapped joints | 49 |
| Integrated normal library | 3 clips: Idle, Walk, Run |
| Additional C6.3 directional review set | 24 clips |
| Current integrated/review coverage from this source family | 27 clip IDs |

The three normal clips are in `assets/animations/studio-v1/kevin/`; the 24 additional authored directions are in `assets/animations/studio-v1/kevin/c63/`. The latter include idle alternates/transitions, walk, run, sprint and turn families. The 58-file source inventory is not equivalent to 58 clips having been promoted, rendered and accepted.

### 2.2 C6.4 combat/holding candidates on PR #137

The PR branch's `kevin-free-combat-references-v1.json`, `c64/manifest.json` and implementation review record 23 selected male candidates:

| Pack | Selected C6.4 clips | FBX family |
|---|---:|---:|
| Melee | 7 | 7700 |
| Archer | 3 | 7300 |
| Spellcasting | 8 | 7300 |
| Throwing | 5 | 7300 |
| **Total** | **23** | **7700 / 7300** |

The branch records two source-family profiles: Melee 7700 and shared Archer/Spellcasting/Throwing 7300. The source-family profile maps 49 C1 rotation channels per clip. Original ZIPs/FBXs are private developer inputs and are not committed. These 23 candidates are not part of current main and are not evidence that all Kevin combat, attack, release, reaction or recovery clips are integrated.

The C6.4 baker writes a 49-track rotation-only canonical clip for each candidate and marks root motion locked. It unions timestamps from all FBX tracks, but the output builder only serializes mapped joint rotations. It does not emit a source-channel inventory proving that translation/scale channels are absent or immaterial. This is a material audit gap: source channels must be enumerated and measured before any are discarded. It may be harmless for a truly static hold; it must not be assumed harmless for every preparation or transition.

### 2.3 Inventory status

- **Integrated on main:** 3 normal Kevin clips plus 24 directional review clips.
- **C6.4 candidates on PR #137:** 23 clips, not merged.
- **Unrepresented part of the 58-file Basic Motion source family:** 31 clips not in the 27-ID set, subject to source-ID/hash deduplication.
- **Release/attack/reaction coverage:** not established by the current 23 holding/preparation candidates.
- **Rendered source-versus-target coverage:** not established for every clip and every required timestamp/morphology.
- **Authoritative complete count:** still requires regenerating a single deduplicated inventory from all current manifests and the original archive manifests. Do not add family totals blindly.


## 2.4 Recovered five-pack source archive structural audit (2026-11-24)

The five original owner-supplied ZIPs were recovered from the project Library,
materialized read-only for this audit, and SHA-256 verified against the C6.4
source catalog where that catalog contains the archive identity. The original
archives remain outside the repository and are not included in this report.

| Original male source pack | Archive SHA-256 | Male FBX files | FBX version |
|---|---|---:|---:|
| Human Basic Motions FREE | `063d5e1822f85549d14035ef342b1feae45bac37962499a8b478c7eb997200cd` | 58 | 7700 |
| Human Melee Animations FREE | `bcd47d323e40419d4dda188d51bd5d91021e6ca42d8dc0c30f1e5053401244f5` | 40 | 7700 |
| Human Archer Animations FREE | `87565026f3a3b0aa8aeaadbcc155533ee58d927f5c443a6b2a11f396a461c904` | 67 | 7300 |
| Human Spellcasting Animations FREE | `974918920b0276f94e0c750fde5aeb8ea2aca2e2051a77f553289f85d8770a95` | 42 | 7300 |
| Human Throwing Animations FREE | `0d04fca026bd870c0348566e8c3e17208ab0de1593e38c5bf337e2598857f1cf` | 50 | 7300 |
| **Total** | | **257** | **7700 / 7300** |

A binary FBX structural parser was run against every male animation entry in
all five ZIPs. It checked the FBX header/version, enumerated all model nodes
of type `LimbNode`, reconstructed the `OO` parent links, and inventoried
model-bound animation curve connections. Findings:

- All **257/257** files parsed as binary FBX and had the pack's expected version.
- All **257/257** animation files contained **56 named limb nodes**.
- Every clip within each pack had the same 56-node name set and identical
  parent hierarchy; no per-clip skeleton topology outlier was found.
- Within each pack, the local rest-property signatures were identical across
  every clip.
- Across 7300 packs (Archer, Spellcasting, Throwing), the sampled local rest
  properties matched exactly. Across 7700 packs (Basic Motions, Melee), the
  shared anatomical local-rest properties matched within 4.7e-13 in the raw
  serialized values; the one expected representation difference is the
  explicit `B-root` local X rotation in 7700, absent as a property (identity)
  in 7300.
- The 7300 versus 7700 root representation differs: the 7300 FBXLoader scene
  has a +90° X wrapper that the existing source adapter removes; its `Rig`
  model carries +90° X and `B-root` has identity local rotation. The 7700
  scene starts identity, is normalized by -90° X, and its `Rig` and `B-root`
  each carry +90° X. The resulting normalized world-root orientation is
  consistent across the two families. The existing C6.4 source adapter
  accounts for these distinct representations. This is a family-level
  transform contract, not permission to apply a per-clip rotation.
- The five archives contain **257 file paths but 200 unique FBX byte hashes**:
  41 SHA groups are duplicated across packs, accounting for 57 repeated
  archive entries. Future cross-pack inventories/bakes must deduplicate by
  source-file SHA, not by filename or pack count.

**Evidence boundary:** this is a binary-structure and source-identity audit,
not a Three.js FBXLoader evaluation, source-to-target retarget measurement,
or visual acceptance. It does not yet validate FBX pre/post-rotation
evaluation, interpolation behavior, all animated channel semantics, source
skin deformation, target surface correspondence, or the 49-joint residuals.
The 257 clips must not be described as retargeted or accepted on the basis of
this structural pass.

### Implication for the full retarget audit

The previously recorded 58-file Basic Motion audit is only one family. The
recovered five-pack source set is 257 files / 200 unique FBX assets. The
existing 23 C6.4 candidate list is a selected holding/preparation subset, not
a complete source library. The next source-vs-target harness must consume the
deduplicated 200-file identity set, retain each clip's source pack/version,
use the correct 7300 or 7700 scene normalization, and explicitly report
unmapped/helper nodes and every omitted TRS channel.

## 3. Skeleton and anatomical correspondence

### 3.1 Current mapping

`apps/web/src/characters/animation/KevinHumanoidSkeletonAdapter.ts` maps 49 semantic C1 joints using exact source names, anatomical roles and measured side convention:

- Pelvis, lower spine, chest, neck and head.
- Left/right clavicle, shoulder, elbow, wrist, hip, knee, ankle and toe.
- Individual thumb, index, middle, ring and little-finger joints.
- The source .R/.L labels are not copied directly into C1 side labels. The existing calibrated source .R to C1 anatomical-left correspondence is checked after coordinate normalization.

The source adapter requires exactly 56 unique source nodes. Seven source nodes are explicitly not mapped to C1 deform joints:

`B-root`, `B-spineProxy`, `B-jaw`, `B-handProp.L`, `B-handProp.R`, `B-thumb03.L`, `B-thumb03.R`.

These are not interchangeable omissions:
- `B-root` has separate actor/root semantics.
- `B-spineProxy` is an animation control/helper.
- `B-handProp.*` are attachment helpers, not deform joints.
- `B-thumb03.*` have no independent C1 thumb joint counterpart in the current 2-joint thumb chain.
- `B-jaw` has no source-to-C1 mapping in the current Kevin adapter.

The missing third thumb phalanx and jaw mapping must be treated as explicit compatibility deviations, not silently counted as fully mapped anatomy.

### 3.2 What the current profile does not record

`RetargetProfileV1` persists source/target rest world rotations, source/target anatomical frames and a frame-conversion quaternion. The source and target rig descriptors used during profile creation also contain parent IDs and rest world positions, but those details are not retained in the profile's per-joint calibration.

Consequently, the current profile alone cannot satisfy the requested audit ledger for every joint:
- source/target parent correspondence;
- source/target bind position and bone length;
- bone-length ratio;
- local frame and endpoint residual;
- mapping confidence;
- per-joint residual over sampled time.

`createRetargetProfile` validates each rig hierarchy and rejects duplicate mappings, but it does not produce an explicit parent-correspondence or bone-length compatibility report. World-space retargeting reconstructs local target rotations through the target hierarchy; this may accommodate hierarchy differences, but the differences must be measured and recorded rather than assumed equivalent.

## 4. Coordinate, bind and transform baseline

### 4.1 Verified conventions

- Kevin 7700 source animation: Z-up, centimetres; source scene is normalized to C1 Y-up/metres by a single -90° X scene conversion and 0.01 scale before rest/curve sampling.
- Kevin 7300 combat animation: FBXLoader's +90° X scene wrapper is checked and removed at the scene boundary; the animation family is then sampled in the normalized C1-compatible axis/unit convention.
- Separate 7300 display models do not carry the animation wrapper. Their normalization is handled separately in `verifyKevinCombatModelBind`.
- Three.js FBXLoader r180 owns FBX model transforms, animation curves and rotation-order interpretation. The 7300 sanitizer detaches invalid unbound layer-curve OO relationships without intentionally changing bound motion keys.
- The source .R/.L correspondence is validated from measured normalized rest landmarks, not a name-only swap.
- The profile uses measured anatomical shaft and secondary cues to establish a signed local frame; a single shaft direction is insufficient to determine axial twist.

### 4.2 Existing numeric bind evidence

The main Kevin manifest records 52 source skin clusters, maximum inverse-bind residual approximately `1.10e-6`, zero measured model/source rest translation residual and maximum rest rotation residual approximately `0.001208 rad` for the 7700 source model.

The C6.4 review reports source model bind residual maxima of approximately `1.11e-6` for Melee and `5.78e-4` for the 7300 family, within its recorded `1e-3` ceiling. These are bind consistency measurements, not animation fidelity, joint endpoint accuracy or visual acceptance.

### 4.3 Transform composition risk already demonstrated by the spear

The PR #137 source reconstruction identifies:
- `B-handProp.R` as a child of `B-hand.R`;
- the source helper's Euler order as FBX enum 0 / Three.js intrinsic ZYX, not guessed XYZ;
- the source javelin's mesh axis as local +Y and its Model node rotation as +90° X;
- a non-centred source pivot, longitudinal bounds -0.52246600 to +1.13614309 m.

The branch documents a real basis-composition defect: helper-local rotation is an operator and is conjugated by the source-to-target basis, while the prop geometry frame is converted by left multiplication. Treating both as the same operation left the shaft about 57.6° off the source-authored direction. The latest branch correction separates these transforms and records a 4.1° source shaft-to-palm-width residual.

This is strong evidence that transform-frame distinctions matter throughout the pipeline. It is not proof that all other joints, props or clips are correct.

## 5. Animation-channel and root-motion fidelity

### 5.1 Code-confirmed behavior on main

The C6.3 Kevin baker:
- samples the union of distinct source FBX key times;
- samples world-space rotations for the 49 mapped joints;
- reconstructs target-local rotation deltas through the target hierarchy;
- records source `B-hips` world-position deltas and hip orientation separately;
- preserves full XYZ trajectory metadata as a reference-only root trajectory for the expanded review inventory;
- uses a presentation root translation policy that deliberately does not consume forward Z travel as gameplay movement.

The canonical FK adapter accepts root-joint translation only, bounded to 0.25 m; it does not accept arbitrary per-joint translation channels. The current C6.3 source bake therefore does not constitute a generic full-TRS source-curve retargeter.

### 5.2 Code-confirmed behavior in C6.4 candidate baker

The C6.4 baker samples source world rotations at the union of all source key times, then writes 49 rotation tracks and `rootMotion: locked`. No per-joint translation or scale tracks are serialized. The source track inventory is not written into the manifest, so the report cannot currently distinguish “source had no meaningful translation/scale” from “source channels were omitted by policy.”

### 5.3 Required next measurement

For every source clip, report:
- source track names, target node, property/channel and interpolation;
- key count, time range, duplicate/quantized times and duration;
- whether translation/scale channels are present and their maximum displacement/scale variation;
- whether the source hips/root/helper has motion independent of mapped rotations;
- quaternion sign continuity and angular velocity/acceleration through the complete timeline;
- target track coverage and any intentionally omitted channel with a measured reason.

Do not add translations to the runtime until the authority boundary and canonical root/pelvis semantics are explicit. First measure and preserve the source evidence in the audit output.


### 2.4.1 Exact 56-to-49 source mapping difference

The 56 source `LimbNode` names minus the 49 mapped source IDs leave exactly
seven nodes:

| Source node | Current treatment | Remaining validation |
|---|---|---|
| `B-root` | Source hierarchy/root transform; not a C1 deform-joint mapping | Compose with B-hips for root/pelvis trajectory analysis |
| `B-spineProxy` | Source control/helper; not mapped to a C1 deform joint | Confirm no source skin weights or constraint-driven effect is lost |
| `B-handProp.L`, `B-handProp.R` | Separate prop attachment helpers, not deform joints | Preserve animated helper trajectories for release/catch clips |
| `B-jaw` | Not mapped to the C1 49-joint skeleton | Compare source jaw motion with the C1 facial corrective/morph system |
| `B-thumb03.L`, `B-thumb03.R` | No direct C1 joint mapping; C1 currently has two thumb phalange joints | Verify whether these source distal nodes carry skin weights or are tip/helpers; do not add bones blindly |

The animation-only source packs do not contain Kevin's skinned body mesh, so
the skin-weight status of `B-jaw`, `B-spineProxy`, and the distal thumb nodes
cannot be proven from these FBXs alone. The source-to-target mapping is
therefore structurally complete for the current 49-joint C1 graph, but not
yet proven visually lossless for facial/jaw and distal-thumb behavior.

### 2.4.2 Female source-set structural baseline

The same five ZIPs contain a matching **257 female FBX paths**. All 257 parse,
use the corresponding pack's 7300/7700 version, and have the same 56 bone
names and parent hierarchy as the male files. Female entries contain 199
unique byte hashes (58 repeated archive entries). Thus the combined male and
female source inventory is 514 file paths / 399 unique FBX byte hashes.

The female skeleton cannot reuse the male retarget calibration unchanged.
Representative male/female bind-local comparisons show anatomical differences:
maximum local translation delta **6.657 cm** at `B-chest`, with further
differences at `B-spine` (4.196 cm), upper arms (3.964 cm), and pelvis
(1.200 cm); mapped-joint local rotation differences reach **6.05°** at the
thigh. These are rest-pose/proportion differences, not merely Euler wrapping.
The 49-joint mapping topology is reusable, but the female source-rest
descriptor and calibration profile must be built and measured separately.

Within each female pack, every clip shares one rest signature except the
Throwing pack, which has two. The three outlier files are female CombatIdle,
CombatDamage, and CombatDeath; their only measured differences from the other
47 files are the source-only `B-handProp.L/R` helper rotations. The mapped
49-joint anatomical rest transforms remain consistent. Those no-prop clips
must not force a different anatomical retarget profile, but their helper
transform convention must be recorded if the helper is used.

**Scope boundary:** the current C6.4 baker and 49-joint profile remain male
only. Female source-to-target residuals, skinned deformation, and rendered
acceptance have not been run.

## 2.5 Cross-library translation, scale and prop-helper channel audit

A second binary-curve pass classified model-bound `Lcl Translation` and
`Lcl Scaling` channels across all 257 male FBXs. This is source-curve
inventory; FBXLoader interpolation and target deformation still require the
dedicated retarget harness.

- Every pack contains animated `B-hips` and `B-spineProxy` translation
  curves. The 7700 Basic/Melee and 7300 Archer/Spellcasting/Throwing families
  therefore cannot be treated as rotation-only source data.
- `B-root` translation is animated in **84/257** clips, with ranges up to
  520.83 cm in the Basic Motion source values. `B-root` is a parent control;
  its transform must be composed with `B-hips` to recover the deform-root
  trajectory. The existing C6.3 reference trajectory is sampled from the
  `B-hips` world position, so the full audit must separate parent-root and
  pelvis-local contributions before changing that policy. Do not apply the
  `B-root` channel directly to the target root.
- The throwing release FBXs animate the source-only `B-handProp.R` helper
  independently of the hand: source translation ranges reach 1,972.54 cm
  (spear), 1,165.66 cm (ball), 1,158.91 cm (weapon), and 212.36 cm
  (boomerang). Those curves describe the prop's release trajectory and cannot
  be reconstructed from the 49 deform-joint rotations alone. They need a
  separate prop-attachment trajectory in the release phase.
- In the 23 currently integrated C6.4 hold/preparation clips, the
  `B-handProp.L/R` helper translation/rotation curves are effectively static
  (sub-0.1 mm / sub-0.13° variation). Static attachment calibration is
  therefore appropriate for those holds; it is not sufficient for the
  release clips above.
- The 7700 Basic/Melee families contain small mapped finger-joint translation
  curves in 60 archive entries (32 Basic, 28 Melee), reaching about
  **1.10 mm** on a finger segment. The 7300 families show no non-pelvis mapped
  translation above 0.1 mm. The 23 integrated C6.4 clips likewise have no
  non-pelvis mapped translation above 0.1 mm. This is a residual for the
  broader 7700 library: the current canonical clip contract only allows
  translation on the root joint, so these small finger offsets are not yet
  representable.
- Meaningful scale variation is rare: only two Basic Motion files show
  `B-thumb01.L` scale variation, approximately 0.14%; no other pack crosses
  the 0.1% audit threshold. This still needs a bind-relative check before
  classifying it as authored squash versus exporter noise.

The female 257-file TRS pass shows the same broad root/prop pattern: animated
`B-hips` and `B-spineProxy` channels in every pack, `B-root` translation in
84/257 clips, and separate `B-handProp.R` trajectories in the four throwing
release clips. Unlike the male 7700 set, the female files show no mapped
non-pelvis translation above 0.1 mm and no scale variation above 0.1%. This
reinforces the need for sex-specific source-rest profiles and sex-specific
channel reports rather than assuming the two animation sets are interchangeable.


**Full-library implication:** a source-faithful pipeline needs distinct
channels for (1) gameplay-authoritative actor root trajectories, (2)
presentation-only pelvis offsets for locked-root combat/hold poses, (3)
mapped deform-joint local translations where measured and approved, and
(4) source-only prop-helper trajectories. Applying every source translation
as a target bone translation would be incorrect; dropping every translation
is also incorrect.

### 5.3 Latest rendered C6.4 throwing smoke — run #39

The automatic default-morphology desktop Chromium workflow completed on
2026-11-24 (tested commit `f6f870878e4f665d9bf711b4122637bb6b8fd981`).
The focused contact regression passed, but the rendered contact matrix failed.
The artifact screenshots and metrics were downloaded and inspected.

| Clip | Maximum rendered skin penetration | Contact finding |
|---|---:|---|
| Spear hold | 6.58 mm | Only 2 triangle-supported digits; required 3 |
| Weapon hold | 9.83 mm | Thumb has no three-vertex contact patch |
| Boomerang hold | 7.52 mm | 3 supported digits and thumb contact, but penetration exceeds 3 mm |
| Ball hold | 28.64 mm | Penetration substantially exceeds 3 mm |
| Combat idle | n/a | No prop-contact test |

Across prop samples, the shaft diagnostic measured approximately 81.08° to
the finger-longitudinal axis and 5.37° to the knuckle axis. This is consistent
with a shaft crossing the palm rather than running along the fingers; rotating
the shaft to align with the finger axis would be the wrong corrective action.
The remaining rendered failure is skin penetration and inadequate thumb/digit
contact, not evidence that the shaft should be aligned to the finger axis.

This run exercises the currently checked-in C6.4 clip JSON. The new
source-pelvis translation baker change in PR #137 has not yet been used to
regenerate those JSON assets, so this run does not validate that correction.
The run is a default-morphology smoke only, not four-morphology acceptance.
Artifact: https://github.com/Tejasdmanjeshwar/Trilok/actions/runs/45376814862

### 5.4 Confirmed C6.4 pelvis-translation channel loss

A raw binary-curve audit of all 23 selected C6.4 candidate clips found a
material omission in the current rotation-only baker:

- **18/23** candidates animate source `B-hips` local translation. Their
  maximum sampled displacement from the first source key ranges from
  **1.49 cm to 7.00 cm** after evaluating the source translation curves.
- The five static hold poses (two Melee weapon holds, two shoulder grips and
  the Spellcasting book hold) have no measurable `B-hips` translation.
- **All 23/23** selected files keep `B-root` translation and rotation curves
  constant. These selected C6.4 entries are locked-root combat/hold/preparation
  clips, so the C6.4 contract treats their `B-hips` motion as a visual pelvis
  pose offset. The baker separately fails closed if `B-root` itself moves.
- The previous C6.4 baker emitted only the 49 mapped rotation tracks and set
  `rootMotion: "locked"`. It consequently discarded the measured
  `B-hips` translation in those 18 clips. This is a confirmed source-channel
  loss, not a visual guess.

The canonical animation contract already distinguishes visual presentation
root translation from authoritative gameplay/world displacement:
`rootMotion: "visual_only"` permits a bounded root-joint translation track,
and `AnatomicalFK.applyRestDeltas` applies it only to the presentation rig.
The C6.4 baker has now been changed on PR #137's branch to:

1. Require the exact `B-hips` -> canonical pelvis/root mapping.
2. Verify the source `B-root` world transform remains static at every sampled
   time; fail closed if actor-root motion is present.
3. Sample source `B-hips` world positions at the union of authored source key
   times and preserve the full canonical XYZ delta from the first key.
4. Emit a root-joint translation track and `rootMotion: "visual_only"` only
   when displacement exceeds 0.1 mm; static holds remain `locked`.
5. Apply the same offset in the real MakeHuman skin-evidence samples and
   record maximum displacement in the private bake manifest.

A focused deterministic helper test and a CI syntax test for the C6.4 baker
have been added. **The updated private source bake and its CI results are
still pending**; no new canonical clip hashes or rendered acceptance are
claimed yet. This correction preserves the existing gameplay authority
boundary; it does not move the simulated actor.

## 6. Hand, finger, prop and target-skin findings

- The 49-joint mapping includes individual finger joints; it does not treat the hand as one rigid transform.
- The source's third thumb node has no independent target joint in the current C1 mapping.
- The source helper is distinct from the wrist/hand deform chain and requires its own source-world and target-local transform reconstruction.
- The current C6.4 prop contact path evaluates actual target MakeHuman hand vertices against rendered prop triangles, not only primitive collision proxies. Its acceptance target is 3 mm penetration, three supported vertices per digit and explicit thumb contact.
- Prior recorded C6.4 Chromium evidence failed: baseball signed penetration 26.624 mm across five samples; a prior spear run failed the 3 mm gate for all four morphologies (default 8.0 mm, short 8.8 mm, tall 10.3 mm, muscular 8.1 mm). Fresh captures after the latest model-node/basis correction are required.
- The source holding FBX itself does not necessarily include a skinned body mesh. A source skeleton-plus-prop preview is not equivalent to a source-skinned body comparison. The original source display model must be loaded where present and its skin/bind relationship verified.
- `HumanPoseCorrectives` currently adds target-side shoulder/hip surface correctives. They are part of the real target render path, but no complete per-frame source-skin versus target-skin deformation residual report is available from the inspected manifests.

## 7. Current evidence gaps

| Requirement | Current evidence | Status |
|---|---|---|
| 58-file Basic Motion source inventory | Source manifest and 58-family audit | Partial; deduplicated all-family inventory outstanding |
| 23 C6.4 candidates | PR manifest and two family profiles | Candidate only; not main |
| 56-to-49 mapping | Exact role/name adapter and laterality validation | Partial; parent/length/residual ledger missing |
| FBX axis/unit normalization | 7700 and 7300 family code | Code-backed; all transform edge cases still need fixtures |
| Source pre/post rotations and pivots | Delegated to pinned FBXLoader r180 | Needs explicit importer fixtures and per-node evidence |
| Full TRS channel preservation | Rotation-only outputs plus limited root trajectory | Not established |
| Per-joint temporal residuals | Quaternion seam and selected skin samples | Insufficient |
| Hand/finger source pose parity | Mapped tracks and target-side contact fitting | Not accepted |
| Weapon/prop source parity | Javelin hierarchy/axis reconstruction | Improved code; fresh rendered acceptance missing |
| Foot, spine, head and shoulder parity | Target FK and selected skin samples | Not accepted as full-body comparison |
| Four morphologies | Prior contact measurements and branch workflow | Prior spear failure; fresh complete matrix missing |
| Source/target rendered gallery | Some prior forensic screenshots/artifacts | Incomplete; no full all-clip gallery |
| Chromium acceptance | PR #137 Verify #45203022426 only | CI pass is not rendered acceptance |
| Full C6.4 acceptance | None | Open |

## 8. Root-cause hypotheses to test (not yet declared defects)

1. **Channel loss:** source non-rotation curves may be omitted by both the 49-rotation bake and the root-only translation contract. Inventory actual source channels before changing the schema.
2. **Mapping incompleteness:** the current 49-joint map does not provide the requested parent/length/confidence ledger and explicitly omits jaw and third thumb phalanx.
3. **Frame calibration coverage:** signed shaft/secondary cues must be checked for every mapped joint and every source family, especially axial forearm twist, palm orientation and foot/toe frames.
4. **Source helper/prop frame mixing:** the spear defect demonstrates a basis-conversion failure mode. Audit every helper and geometry frame using the same transform algebra, not clip-specific rotations.
5. **Target skin deformation:** successful quaternion baking does not prove shoulder, forearm, hip or hand skin fidelity on the MakeHuman target. Compare real skinned surfaces and joint endpoints throughout clips.
6. **Contact-layer interference:** C5 wrist/finger constraints and target correctives can change source-authored motion. Quantify the smallest permitted correction per frame and retain the uncorrected source pose for comparison.
7. **Temporal sampling:** sampling all authored key times is a good baseline, but the harness must also sample interpolation midpoints and high-angular-velocity intervals; endpoint-only or sparse skin checks are insufficient.

## 9. Phase A exit work

1. Build a single deduplicated inventory from all current Kevin source manifests and all four C6.4 pack manifests, preserving archive SHA, source file SHA, source family and promotion state.
2. Extend the private source audit/baker to enumerate every source node, parent, bind/rest matrix, track target, channel, interpolation, duration and sample rate without publishing private FBX bytes.
3. Emit a complete source-to-C1 joint ledger with source/target parent IDs, bind transforms, bone vectors/lengths, frame cues, correction transforms and confidence/reason for every mapped or omitted node.
4. Build source-space forward kinematics from the exact FBXLoader-normalized source hierarchy and independently compare it with the canonical target FK at matched timestamps.
5. Generate baseline per-joint angular, endpoint, bone-direction, root/pelvis, finger-chain and prop-axis residuals before changing retarget math.
6. Establish source-versus-target capture for front, side, back and three-quarter views, plus hands/feet, at 0%, 25%, 50%, 75% and 100% for every available clip.
7. Preserve failed metrics and screenshots. Calibrate acceptance thresholds from the observed rigs; do not loosen existing 3 mm contact gates to pass.

## 10. Implementation sequence after Phase A

- **Phase B:** correct only proven shared coordinate/bind/mapping defects; add importer and quaternion math regression fixtures.
- **Phase C:** implement measured full-channel/root/pelvis preservation where source data proves it is needed and where canonical authority semantics permit it.
- **Phase D:** validate hands/fingers, limbs, skin deformation and all props with bounded, source-evidence-based contact corrections.
- **Phase E:** run default/short/tall/muscular morphology coverage and runtime blending/disposal tests.
- **Phase F:** run all-clip Chromium captures, inspect the actual images and metrics, fix material failures, then request owner acceptance.

**No phase is accepted by TypeScript/unit tests alone. No production deployment or merge is authorized by this audit.**
