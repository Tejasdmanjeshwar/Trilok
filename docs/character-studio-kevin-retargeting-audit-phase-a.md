# Kevin animation retargeting — Phase A baseline audit

**Audit date:** 2026-11-24  
**Base:** `main` at `4b4782f42ac9ee96f280cf2fb9ee6a836c0f9c8d`  
**Audit branch:** `audit/kevin-retargeting-phase-a`  
**Status:** Baseline reconnaissance recorded; no retargeting code changed and no visual acceptance claimed.

## 1. Repository and branch identity

- The current `main` tip was independently identified as `4b4782f42ac9ee96f280cf2fb9ee6a836c0f9c8d`.
- PR #137 is open and targets the C6.4 throwing/prop correction work.
- A live GitHub compare of `main@4b4782f` against `feat/c6-4-throwing-root-cause` reports the feature branch **248 commits ahead and zero behind**, with the merge base equal to current `main`. The earlier PR comment saying it was 189 commits behind is stale.
- PR #137's latest documented workflow correction is `0f728251a215fb6836b1ba8cce7881773bd1685b`; Verify run #45203022426 completed successfully. This is a workflow correction result, not proof that retargeting or visual contact passes.
- PR #137 explicitly records a prior rendered spear penetration failure across four morphologies: default 8.0 mm, short 8.8 mm, tall 10.3 mm, muscular 8.1 mm, against a 3 mm threshold. Fresh rendered acceptance remains required.
- The feature branch has substantial work and is not safe to discard. Its history is already based on current main; reconciliation should preserve the useful C6.4 changes while treating them as unaccepted until their evidence is rerun and reviewed.

## 2. Current architecture found on main

The repository's current C6 architecture is layered, not a single generic animation player:

1. `packages/character-core/src/retargeting.ts` supplies the portable C6.2 retarget profile and world-pose-to-canonical-local quaternion reconstruction.
2. `apps/web/src/characters/animation/KevinHumanoidSkeletonAdapter.ts` maps Kevin's 56 source nodes onto 49 C1 semantic joints, including side-qualified fingers.
3. `scripts/lib/kevin-fbx-source.mjs` normalizes/imports Kevin FBX sources and validates source display-model bind evidence.
4. `scripts/bake-c63-kevin.mjs` is the shared Kevin Basic Motion source baker; it samples FBXLoader's evaluated source pose and uses the existing 49-joint profile.
5. `apps/web/src/characters/geometry/AnatomicalFK.ts`, `HumanPoseCorrectives.ts`, and `StudioPosePreview.ts` own the canonical C1/C5 skinned pose path. This must remain the only target human rig.
6. `StudioAnimationPlayback.ts` and `CanonicalAnimationPose` apply canonical samples to the existing semantic character.
7. C6.4's portable layer compositor is an additive/override composition layer; it is not a replacement for the retargeter or C1 rig.

The C6.1 implementation record explicitly says identity-rest binding was the initial contract and that different bind poses/proportions require calibrated correction. C6.2 documents a 49-joint signed anatomical-frame profile. C6.3 was formally closed with grounding not accepted; normal Studio locomotion remains authored FK without reactive terrain grounding. This limitation must not be mistaken for a retargeting regression.

## 3. Source-family conventions and skeleton coverage

### Kevin Basic Motions FBX 7700

Repository metadata records:
- Source archive SHA-256: `063d5e1822f85549d14035ef342b1feae45bac37962499a8b478c7eb997200cd`
- 58 male source FBXs in the verified source family.
- 56 animation/source nodes.
- 49 mapped C1 semantic joints.
- Source convention: Z-up, centimetres; C1 convention: right-handed Y-up, metres, +Z forward.
- The current importer applies the source Z-up to target Y-up scene rotation and centimetre-to-metre scale before rest/bind measurement.

The committed Basic Motion library contains three normal-playback Kevin clips (Idle, Walk, Run) plus 24 directional/turn review clips under the C6.3 manifest. Together these are 27 canonical Kevin Basic Motion resources; review-only status and gameplay selection policy remain distinct.

### Kevin FREE combat packs on the C6.4 branch

The C6.4 review records 23 selected C6.4 male holding/preparation FBXs across four owner-supplied packs:
- Melee: 7 selections, FBX 7700.
- Archer: 3 selections, FBX 7300.
- Spellcasting: 8 selections, FBX 7300.
- Throwing: 5 selections, FBX 7300.

The 7300 animation family uses a distinct +90-degree X FBXLoader wrapper; its importer branch removes that wrapper instead of applying the 7700 Z-up rotation. The C6.4 bake records two profiles: Melee 7700 and the shared Archer/Spellcasting/Throwing 7300 family. Its manifest reports 23 clips with 49 canonical rotation tracks each, root locked, plus source and output SHA-256 values.

The C6.4 source archives remain private developer inputs; original ZIP/FBX bytes are not committed. The C6.4 branch documentation records a private deterministic 23/23 bake and byte-identical verification. That historical report is useful provenance but does not replace fresh exact-head validation.

**Current inventory baseline:** 27 Kevin Basic Motion resources + 23 C6.4 combat/preparation resources = 50 canonical Kevin resources represented by the inspected manifests. This is a manifest-level count, not a claim that all 50 have source/target Chromium comparison or owner visual acceptance. The full audit must reconcile IDs and source hashes to detect any duplicates/overlap and must inventory any additional manifests before finalizing the authoritative count.

## 4. Measured findings already present in repository evidence

### 4.1 Bind compatibility

- The Basic Motion source-family record reports 52 source skin clusters and a maximum inverse-bind residual of approximately 1.105e-6 in the recorded source-model validation.
- Its maximum local-rest angular difference between animation and display model is approximately 0.001208 rad.
- C6.4 reports 52 source skin clusters for the 7300 combat display model, maximum bind residual approximately 5.776e-4, and maximum local-rest angle approximately 7.43e-4 rad.
- C6.4's Melee model is a distinct 55-bone display model variant; 7300 combat display models omit four source-only controls. These are different source display-model variants, not evidence that the animation hierarchy itself has fewer joints.

These values validate selected bind relationships; they do not prove animated orientation, skin deformation, or grip quality over time.

### 4.2 Throwing helper and spear

The C6.4 source evidence identifies:
- `B-handProp.R` parented to `B-hand.R`.
- Source hand helper local translation approximately (-0.003649, 0.116456, 0.025237) metres.
- Helper rotation channels approximately (-0.1819°, -2.1184°, -85.0914°).
- FBX RotationOrder enum 0 is evaluated by Three.js FBXLoader as intrinsic ZYX; interpreting it as XYZ changes the helper orientation by about 2.88°.
- `Human_Javelin.fbx` geometry is authored along source-local +Y; its model node has +90° X rotation, and its longitudinal pivot is non-centred from -0.522466 m to +1.136143 m.
- The C6.4 review records a source-to-target geometry-frame error of about 57.6° in the previous implementation. The latest branch correction converts the prop geometry frame once and uses the actual transformed source +Y shaft axis for diagnostics.
- The source spear's helper-driven shaft axis is reported as 4.1° from the source hand's index-to-pinky palm-width axis.

This establishes concrete source/prop transform defects and their candidate corrections. It does not establish correct rendered finger contact. The last reported full morphology penetration failure still blocks acceptance.

## 5. Shared retargeter audit — current limitations / questions

The current `retargetWorldPose` implementation:
- Builds a once-per-rig profile from explicit source/target joint correspondences.
- Derives a source and target anatomical frame from a shaft and a non-collinear signed secondary cue.
- Transfers sampled source world orientation and reconstructs canonical target-local rotations using the target animated parent.
- Rejects invalid rig identity, duplicate mappings, missing animated mapped joints, non-unit quaternions and malformed hierarchies within each descriptor.

The inspected implementation and current manifests do **not yet provide a complete audit deliverable** for the user's requested fidelity metrics. The following must be explicitly added or proven in Phase A/B rather than inferred from current passing bake tests:

1. **Cross-rig hierarchy correspondence:** each mapped source joint's actual parent/semantic role must be compared with its mapped target parent. The retargeter validates each rig's internal hierarchy, but the inspected profile contract does not itself expose a complete per-mapping parent-pair residual report.
2. **Full transform channels:** the Kevin bakers sample evaluated world rotations for the 49 mapped joints. They do not serialize arbitrary per-joint scale channels, and the C6.4 clip output is rotation-only. Inventory actual FBX channel types and identify every non-root translation/scale track before deciding whether omission is harmless or a fidelity defect.
3. **Root/pelvis semantics:** C6.3 intentionally isolates root/pelvis travel from FK and keeps some root trajectories reference-only to protect gameplay authority. The 2D presentation offset is not equivalent to full XYZ source actor motion. Record this as an explicit policy/deviation, not as a source-identical result.
4. **Helper controls:** source-only `B-root`, `B-spineProxy`, `B-handProp.L/R`, and `B-thumb03.L/R` are not all canonical deform joints. Their hierarchy, animated channels and attachment semantics need separate mappings/consumers or measured documented exclusion.
5. **Rest and bone geometry:** existing manifests give fingerprints and bind residuals, but no complete per-joint source/target bone length, local frame, endpoint and temporal residual table.
6. **Source interpolation:** the baker uses FBXLoader/AnimationMixer evaluation at the union of authored key times. Tests must establish that FBX pre/post rotations, pivots, rotation order, curve interpolation, layer blending and any unkeyed channels are preserved by this evaluated sampling path.
7. **Skin validation:** current baker samples a sparse subset of MakeHuman vertices and records max deformation/non-finite checks. That is not a source-versus-target surface correspondence metric, nor a rendered acceptance result.
8. **Morphology:** default/short/tall/muscular C6.4 rendered contact results have a documented failure. Full-body motion equivalence across morphology variants has not been established.
9. **Source/target paired renderer:** current C6.4 forensics render the target canonical skin and props. A reproducible side-by-side original source rig plus target rig viewer at identical timestamps and camera framing is still required.
10. **Clip coverage:** current manifests do not establish source/target rendered comparison for every clip at 0/25/50/75/100 percent.

These are audit gaps, not proof that each item is currently broken. The next work must produce measured evidence before changing shared math.

## 6. Phase A next steps

1. Extract all source inventory metadata from the 58-clip Basic Motion catalog, 24-clip C6.3 manifest and 23-clip C6.4 manifest; reconcile source hashes and clip IDs.
2. Generate source skeleton hierarchy tables for FBX 7700 and FBX 7300, including every helper/control node and parent chain.
3. Generate C1 canonical joint table with semantic role, parent, bind position/orientation, anatomical axes, lengths and skin-only helper relationships.
4. Instrument FBX channel inventory: source curve nodes, properties, interpolation modes, key times, pre/post rotations, pivots, scale and translation channels.
5. Derive source-to-target parent correspondence and endpoint residuals for all 49 mappings.
6. Capture a baseline source-versus-target viewer at equal timestamps for representative clips, then expand to every manifest entry. Do not claim this has been done until actual screenshots and reports exist.
7. Preserve current source hashes, profile hashes and accepted C6.2 UAL1 assets. No per-clip Euler patch or global prop scaling is permitted.

## 7. Execution constraints and current status

- The connected GitHub capability can inspect and modify repository files and read Actions runs, but in this session it does not expose workflow dispatch. The C6.4 full morphology Chromium workflow is manual-dispatch only. No manual full-morphology run has been initiated or claimed here.
- No new Chromium source-versus-target screenshot set was produced during this audit.
- No TypeScript/test/build run was executed by this audit record. The only cited successful run is Verify #45203022426 for the separate workflow correction commit.
- No retargeting implementation was changed. This commit is documentation-only Phase A reconnaissance.
- Do not merge or deploy this audit branch as a substitute for retargeting implementation or rendered acceptance.
