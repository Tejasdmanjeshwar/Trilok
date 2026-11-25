
> **C6.4 final audit update (2026-11-23):** Exact-head Chromium audit #45134179642 passed all 16 per-morphology/group matrix tests (four morphologies × four animation groups; 480 clip samples, 865 PNGs) but its separate transition harness timed out because it tried to start playback before loading an authored clip. The test setup was corrected at feature commit `198cd54195d3e6baca608fb4321ca3a97655e24c`; fresh exact-head Verify and transition evidence remain required. Matrix JSON has zero recorded issues, but measured two-hand contact/orientation residuals and screenshot presentation still require owner visual review; this is not C6.4 acceptance. See [C6.4 implementation review](character-studio-c6-4-implementation-review.md).

> **Final C6.3 disposition (2026-11-22): C6.3 — CLOSED WITH KNOWN LIMITATIONS; GROUNDING NOT ACCEPTED.** Owner-authorized Outcome B after [failed rendered Chromium #44999846355](https://github.com/Tejasdmanjeshwar/Trilok/actions/runs/44999846355) and [failed Verify #44999850691](https://github.com/Tejasdmanjeshwar/Trilok/actions/runs/44999850691). The unaccepted experimental IK chain in PRs #126/#129 is not promoted; preview-only PR #130 must never merge. Normal Studio locomotion uses **authored FK only**, with the previously merged approved Kevin motions, C1/C5 rig, retargeting, eight-way locomotion, turn clips and existing customization intact. No compliant end-to-end browser pass or owner acceptance was obtained for the final attempted static-support correction. See [closure record](character-studio-c6-3-closure.md), [deferred grounding issue #132](https://github.com/Tejasdmanjeshwar/Trilok/issues/132). **C6.4 begins now without terrain grounding as a prerequisite.**

> **Owner-approved strategic direction (2026-11-21):** Continue browser-native C6.3–C9, using Three.js for an accessible Gameplay Lab and specialized procedural **mini-Blender** Character Studio. Character generation must work in interactive/runtime and baked modes; portable versions, source assets, semantic anatomy IDs and data round trips are required for a **future**, not currently scheduled, Unity/C# port. Do **not** drop browser C7–C9 implementation or start Unity tooling now. Retire browser Studio only after verified Unity parity. [Decision ADR](architecture-browser-first-unity-portability.md) · [Pre-C6.3 cleanup audit](archive/migration-readiness-cleanup-audit-2026-11-21.md).

> **Latest checked implementation (2026-11-21):** PR #118 (Kevin base), PR #122 (shoulder repair), and PR #123 (24 additional Kevin directional clips) are merged. The owner has approved all 27 Kevin clips for further C6.3 integration. C6.3 has since been closed with known grounding limitations; C6.4 proceeds on the safe FK foundation. Do not read this 2026-11-21 snapshot as active work. Historical status lines below refer to their dates, not active branches.

> **C6.3 update (2026-11-19):** C6.2's four owner-approved UAL1 clips merged through [PR #112](https://github.com/Tejasdmanjeshwar/Trilok/pull/112), main SHA `89130350df0c05f38afe85a3ed2194b2ac93ef97`. C6.3 is being implemented in **one** [draft PR #118](https://github.com/Tejasdmanjeshwar/Trilok/pull/118); preliminary canonical gait blending and foot contact are not final acceptance. Directional authored motion, anatomical bounds, measurements and rendered validation remain open. See [C6.3 record](archive/character-studio-c6-3-locomotion.md).

# Trilok Character Studio — Browser-Native Character System Roadmap (C0–C9)

**Mandatory phase closeout hygiene (2026-11-18):** At the end of each major C0–C9 phase and subsequent engine milestone, audit and remove genuinely retired code, routes, duplicate implementations, workflows and dependencies **without weakening regression coverage**. Retroactive C0–C5 debt is tracked in the [repository audit](archive/repository-cleanup-audit-2026-11-18.md); C6 closure is gated on a committed phase cleanup report under the [phase-closeout policy](phase-closeout-cleanup-policy.md). This is separate from formal browser Phase Acceptance. C6.1 and C6.2 are merged, with C6 full phase acceptance still open; C6.3 is formally closed with known grounding limitations; C6.4 has started in PR #133, with C6.5–C6.6 planned.

**C6 planning update (2026-11-18):** Blender and other external tools are explicitly allowed for optional **internal, automated animation production**. No user-side Blender dependency; runtime keeps the shared canonical rig, procedural corrections and authoritative combat timing. See [replanned C6 implementation](character-studio-c6-plan.md) / [Issue #104](https://github.com/Tejasdmanjeshwar/Trilok/issues/104). This policy supersedes any older language that forbids Blender in the development pipeline; the rule against *requiring the user to use Blender* remains intact.

**C5.5 audit status (2026-11-17):** C5.1–C5.4 have merged through PRs #83, #84, #86, #87, #88 and #89; this is **implementation progress, not C5 phase acceptance**. Verified starting `main` is `64ac634c91198eea30e83c583b08c70e0868d43f` with successful [Verify #44088605750](https://github.com/Tejasdmanjeshwar/Trilok/actions/runs/44088605750). C5.5 remains in progress: [slider isolation PR #90](https://github.com/Tejasdmanjeshwar/Trilok/pull/90) passed CI and merged as `5114afedc6a2e4ba6473404f2274752e44a184c4`; [browser evidence PR #91](https://github.com/Tejasdmanjeshwar/Trilok/pull/91) passed CI and merged as `83fe948ec947f87529e83a8e60074a00118a358f`; [controlled benchmark PR #93](https://github.com/Tejasdmanjeshwar/Trilok/pull/93) also merged; [endpoint-cache optimization PR #94](https://github.com/Tejasdmanjeshwar/Trilok/pull/94) is being validated. Full browser visual audit, end-to-end latency/resource profiling, verified Cloudflare production SHA, exact-main C5 Phase Acceptance and owner approval remain outstanding. See [C5.5 evidence ledger](archive/character-studio-c5-5-acceptance-audit.md). The following older phase snapshots are historical and should not be interpreted as the current branch state.

**C5 implementation progress (2026-11-15):** C5.1 single-hand source-rig grips merged via [PR #83](https://github.com/Tejasdmanjeshwar/Trilok/pull/83), owner visually accepted, with guarded source-surface contact tests. C5.2 two-hand reference longsword/staff, constrained bilateral arm IK, semantic secondary sockets and Studio preview are under review in [PR #84](https://github.com/Tejasdmanjeshwar/Trilok/pull/84). C5.2 sword/staff and body-clearance preview has owner visual sign-off, with green PR CI and Cloudflare feature-preview deployment at `0898994`. C5.2 can merge through normal PR checks; full desktop/touch Phase Acceptance is reserved for closure of C5 as a whole. C5.3–C5.5 remain planned. This supersedes historical snapshot lines below that describe C5 as not yet started.

**Status (2026-11-14):** C0/C1/C2 foundations accepted; C3 human morphology and integration changes through PR #64 merged. Final exact-`main` C3 Phase Acceptance [#43596286416](https://github.com/Tejasdmanjeshwar/Trilok/actions/runs/43596286416) passed on `19fbef9ec931c42e7545c30ca9f44ba495bfac67` (307 unit/replay tests, 48 browser tests); owner accepted the infant mesh fix. C3 tracking [Issue #41](https://github.com/Tejasdmanjeshwar/Trilok/issues/41) remains open for its final record/signoff and independently verified deployment identity. C4.1 Studio foundation has merged via [PR #67](https://github.com/Tejasdmanjeshwar/Trilok/pull/67) ([implementation record](archive/character-studio-c4-1-foundation.md)); C4.2 human body/facial customization has merged via [PR #69](https://github.com/Tejasdmanjeshwar/Trilok/pull/69) ([implementation record](archive/character-studio-c4-2-customization.md)); C4.3 immutable memory-only editing and history are implemented in [PR #71](https://github.com/Tejasdmanjeshwar/Trilok/pull/71) ([implementation record](archive/character-studio-c4-3-history.md)); C4.4 functional human appearance and modular capability descriptors have merged in [PR #72](https://github.com/Tejasdmanjeshwar/Trilok/pull/72) ([implementation record](archive/character-studio-c4-4-appearance.md)); C4.5 camera, pose and inspection merged via [PR #74](https://github.com/Tejasdmanjeshwar/Trilok/pull/74) ([implementation record](archive/character-studio-c4-5-inspection.md)); C4.6 UX/accessibility/performance implementation is tracked via [PR #78](https://github.com/Tejasdmanjeshwar/Trilok/pull/78) ([implementation record](archive/character-studio-c4-6-polish.md)); C4.7 seeded human generator delivered in [PR #79](https://github.com/Tejasdmanjeshwar/Trilok/pull/79) ([implementation record](archive/character-studio-c4-7-generator.md)); rendered screenshots, owner sign-off and final C4 acceptance remain outstanding in the [approved C4 plan](archive/character-studio-c4-plan.md) / [Issue #65](https://github.com/Tejasdmanjeshwar/Trilok/issues/65). C5–C9 and combat migration have not begun.
**C4 acceptance update (2026-11-15):** Exact-main [Phase Acceptance #43630233758](https://github.com/Tejasdmanjeshwar/Trilok/actions/runs/43630233758) passed on `67976101c887a79c5b833cac63eda18bafe8500c` (349 unit/replay tests, 74 desktop/touch Chromium tests, 208 screenshot captures). Owner confirmed Cloudflare serves the tested build and approved the Studio/random generator; [Issue #65](https://github.com/Tejasdmanjeshwar/Trilok/issues/65) is closed. **Next:** [C5 detailed plan](archive/character-studio-c5-plan.md), [Issue #81](https://github.com/Tejasdmanjeshwar/Trilok/issues/81). This current status supersedes the older historical C4 status lines below.

**Repository baseline at planning time:** main @ db8348bd296a412262781d20a9f444fea474c692; playable 0.4.0-preview.19; combat 0.4-D14.  
**Scope:** shared, reusable character technology for Ramayana and subsequent campaigns.  
**First implementation phase:** C0 architecture audit/specification. Review the [C0 ADR](archive/character-studio-c0-architecture.md) and its verification before starting C1.  
**Hard constraint:** authoring, customization, preview, rigging, validation, and game-ready baking/export must run within Trilok's own Three.js/TypeScript browser application. No Blender, Maya, separate character-creation service, or manual sculpting is required of the user.

## 1. Product intent and non-goals

Build a standalone lazy-loaded **/studio** experience, reachable from a separate tab/navigation entry in the existing Trilok website. Character Studio, the combat renderer, and future gameplay must instantiate the **same versioned character runtime representation**. Across the planned phases, the Studio should create, customize, validate, preview, and eventually (in C9 only) save, load and bake playable characters directly in the browser, including human, Rakshasa/orc-like, Vanara, winged avian-headed **humanoid** (Jatayu-like), and custom animal-headed humanoid archetypes. Later support multiple arms, legs, heads, tails and other anatomy extensions without assuming a fixed humanoid bone count.

The target is high-quality **stylized** RPG characters with convincing anatomy and credible motion. Compilation or numerical topology validity is not evidence of AAA visual quality. Visual acceptance needs rendered deformation review and realistic weapon/armor contact. Do not describe an asset as production-quality before those checks.

**Not included in C0/C1:** a completed character sculpt, detailed facial animation, procedural combat animation, full dismemberment simulation, a new combat/damage model, or a Cloudflare production deployment. These belong to later independently tested phases.

## 2. Immutable compatibility boundaries

- The pure combat domain and its hit/damage/reaction logic remain authoritative; presentation animations must never invent damage or widen legal defensive windows.
- Preserve D1–D14 systems: deterministic ballistic arrows and interception, selected anatomical hit regions, embedded projectile identity, accumulated wound marks, adaptive AI, timed rapid/normal/heavy attacks, offensive timing, multi-hit/feints, and Rakshasa boss phases.
- Preserve the public actor-facing behavior of **apps/web/src/actors/AnimatedWarrior.ts** through a compatibility adapter until the renderer migrates.
- Existing **apps/web/src/combat/CombatHitVolumes.ts** currently derives visual proxy anchors from named groups/offsets. Replace this incrementally with live rig-following anatomical proxies mapped to stable combat region IDs; do not silently change hit legality or damage outcomes.
- Existing **apps/web/src/effects/ProjectileClashEffects.ts** transfers the original projectile mesh into a persistent rig attachment; preserve that original identity and lifetime policy when reparenting effects or detaching limbs.
- **apps/web/src/effects/SurfaceMarks.ts** needs deformation-following anchors in later phases; a bone-local position alone is not sufficient for accurate skinned-surface tracking.
- Keep domain code independent of Three.js and DOM. No large character-generation module in **apps/web/src/main.ts**.
- Changes to rig proportions must update skin bind transforms, socket positions, IK lengths, anatomical hit proxies and valid equipment contact, not apply arbitrary world-root scaling.

## 3. Proposed architecture (to be validated in C0)

Favor small packages/interfaces and data-defined archetypes. Names below are proposals, not implemented modules.

| Boundary | Responsibility | Suggested location |
| --- | --- | --- |
| Character schema | Pure TypeScript versioned archetype IDs, recipe parameters, topology family, anatomical capabilities, serialization/migration, deterministic seed | packages/character-core |
| Anatomy graph | Semantic region IDs, parent/child segment ownership, required/optional anatomy extensions, detachable regions and joint semantics | packages/character-core |
| Geometry generator | Stable-topology template loading, indexed mesh modification, UV/normals, landmarks, morphs, skin-weight evaluation, optional segmentation, worker pipeline | packages/character-geometry |
| Rig and sockets | Canonical humanoid roles, additional limb/wing/head chains, bind-pose contracts, validators, grip/socket metadata | packages/character-rig or cohesive character-runtime package |
| Runtime assembler | Three.js Skeleton/SkinnedMesh/morphs/materials; bone lookup; camera preview; disposal/LOD | apps/web/src/characters/runtime |
| Animation/IK | Layered pose evaluation, retargeting, constraints and calibrated weapon/foot/hand contacts | dedicated character animation module |
| Studio | Lazy-loaded /studio route; player-facing responsive editor, shared human preview, in-memory recipes/history, advanced inspection, seeded character generation (no C9 baking or Save/Load) | apps/web/src/studio |
| Combat bridge | Adapter maintaining AnimatedWarrior-facing API, anatomical proxy mapping, wound anchors and event integration | apps/web/src/characters/combat |
| Browser asset baker | Deterministic recipe freeze, geometry/rig validation, optional optimization/LOD, GLB + Trilok metadata export, round trip | apps/web/src/characters/baking |

C0 must decide exact package cuts based on repository reality; do not create empty speculative packages.

### Canonical rig design

Use a **standard humanoid foundation**, plus validated **anatomical extensions**, not a single hardcoded two-arm/two-leg skeleton. Stable semantic identifiers must distinguish anatomical regions, rig joints, IK targets, equipment sockets, and detachable segments. An extra arm needs a unique segment namespace rather than reusing LeftArm/RightArm names.

C0 should ratify:
- Three.js/world conventions: meters, right-handed space, Y-up, unambiguous local character forward/right, neutral A/T pose, bone local axes and quaternion rotation standards.
- Root motion versus pelvis motion; bind-pose and inverse-bind-matrix rules.
- Spine, head/jaw/eyes, clavicle/arm/forearm twist/wrist/finger chains, pelvis/leg/foot/toe chains; optional facial controls.
- Wings as **independent articulated extensions** to a humanoid torso (not a replacement avian body), tails and horns as appropriate, and extra head/limb attachment semantics.
- Deformation joints versus non-exported authoring controls; joint limits and calibrated rest poses.
- Semantic socket contracts: primary/secondary grip, shield, back/hip attachments, arrow nock, bow-string release, projectile origin and severed-limb equipment transfer.

All structural additions must have an explicit capability model. A missing hand invalidates that hand's equipment capability; a wing loss can invalidate wing-dependent locomotion only when gameplay rules implement it.

### Anatomy/topology strategy

Do **not** replace primitive characters with more decorated primitive assemblies. Prefer continuous, indexed, deformation-friendly anatomical mesh topology with meaningful loops near shoulders, elbows, hips, knees, neck, face and hands.

1. Evaluate importing **appropriately licensed, bundled anatomical template data** (e.g. CC0 human base with morph data), with no external editor or hosted dependency. Legal provenance, redistribution, formats, repo size and compatibility must be verified **before** inclusion.
2. Evaluate browser/Three.js-compatible candidates such as Three.js SkinnedMesh/morph targets, humanoid-kit, three-mesh-bvh, glTF-Transform, Manifold WASM and glTF Validator. These are **research candidates, not approved dependencies**. Inspect maintenance, licenses, CPU/GPU cost, API maturity, build size and whether each actually addresses a requirement.
3. Partition topology **families**: conventional two-arm humanoid, multi-shoulder/multi-arm torso, alternative animal/avian head families, and optional wing attachments. Only allow compatible morph targets within a single stable-index topology family.
4. Parameter adjustment coordinates bone placements, morph targets, attachment sites, clothing fit and collision proxies. Supported ranges, coupled constraints and pose-space corrective targets prevent broken extreme combinations.
5. Evaluate anatomy under high-stress test poses from C2 onward; visual quality is not postponed until C6.

C0 must document how to produce or adopt the **first continuous human template with no manual sculpting**, including an honest fallback if candidate assets are unsuitable. The user must not be asked to install Blender or sculpt.

## 4. Injury, disfigurement and dismemberment — first-class design constraints

Represent **character recipe**, **baked base asset**, and **runtime injury state** separately. Injury events originate in the authoritative combat model; visuals do not create combat results.

- **Surface injuries:** wound marks, scars, burns, lodged arrows, retained via anatomical region plus skinned triangle/barycentric or equivalent stable surface coordinate anchor; cleanup must be bounded.
- **Disfigurement:** persistent asymmetrical morphs, scars, and limited joint/posture modifications with validated deformations; do not permanently mutate the pristine recipe.
- **Dismemberment:** a versioned anatomy graph of segment ownership and allowed sever points/bands (neck, limb joints, wrists, wings, tails, and optional anatomy), plus cut-ready topology/edge loops, caps/interior materials, and detached-component metadata.
- **Detached objects:** must inherit posed world-space transforms and keep relevant embedded projectiles, surface marks, socket-bound equipment and stable identity. No duplication, phantom limb collision or memory leaks.
- **Combat consequences:** missing limb/head/wing capability must map to explicit domain rules at a separately reviewed combat phase; never quietly change combat semantics in C0/C1.
- **Implementation approach:** prevalidated, bake-time severable boundaries and detachable sections first. Arbitrary slicing of dynamically skinned/morphed surfaces is a future research feature, not an assumption. Generic Boolean geometry libraries do **not** automatically preserve bone weights, morphs, UVs and animation semantics.

C1 establishes metadata and validation contracts; C2/C3 must reserve/validate topology for severable sections; C8 performs actual combat injury and severing integration.

## 5. Browser-native Studio and baking contract

**Studio sections:** the C4 player-facing UI provides functional human selection/presets, existing body/face morphs, available appearance/material controls, pose/expression previews, camera/lighting tools, optional advanced rig/IK diagnostics, non-destructive editing, undo/redo and meaningful deterministic human generation. Future anatomical modules, fitted clothing/armor/hair, weapons/grips, wounds and dismemberment are exposed **only after their respective C5–C8 functionality exists**, never as fake controls. Save/Load and baking are reserved for C9. Support orbit and orthographic cameras, visibility controls, keyboard-accessible editing, reduced motion, failure recovery and section resets. See the [C4 product/UX plan](archive/character-studio-c4-plan.md).

**Live edit:** mutate immutable recipe state; validate/canonicalize parameters; debounce heavy recomputation; generate in worker where viable; cancel/ignore stale generations; update preview with latest valid version; dispose replaced GPU/CPU resources.

**C9 deferred — Save/Load editable:** only after C4's Studio UI and C5–C8's weapon, animation, archetype and anatomy integrations are complete, add user-facing persistent Save/Load for versioned recipes, topology-family ID, dependency identifiers/versions, seed, archetype schema, and optional separate injury state. Internal in-memory recipe structures, stable hashes, deterministic regeneration and validation may exist earlier; they are **not** a persistent save feature.

**Bake game-ready:** freeze recipe; regenerate deterministically; validate mesh topology/normals/UVs/weights/joints/morphs/sockets/cut boundaries; produce optimized usable SkinnedMesh, materials and LODs; export GLB via Three.js GLTFExporter and sidecar Trilok metadata; **re-import** and verify rig, bounds, region metadata and socket transforms. Retain skeleton/morphs needed at runtime; do not bake an unanimated static mesh. GLB alone does not encode Trilok-specific combat/injury semantics.

Texture/normal baking and automatic appearance refinement may be implemented with procedural maps, authored bundled assets, or GPU/CPU passes under explicit quality assessment; a glTF exporter by itself is **not** a high-to-low normal-map baker. Avoid promising automatic photorealistic sculpt detail.

## 6. Phases and acceptance gates

### C0 — Audit, standards and feasibility (FIRST; own branch/PR)

**Inspect actual main** and these files before modifying runtime code:
- apps/web/src/actors/warrior.ts
- apps/web/src/actors/AnimatedWarrior.ts
- apps/web/src/combat/CombatHitVolumes.ts
- apps/web/src/effects/ProjectileClashEffects.ts
- apps/web/src/effects/SurfaceMarks.ts
- apps/web/src/main.ts
- apps/web/src/combat/sequences.ts
- packages/choreography/src/index.ts
- package.json, CI, build identity, tests, and any existing asset conventions

**Deliverables:** an ADR/spec with precise axes and units, canonical semantic bone/region/socket naming, archetype-capability graph, injury-segment contract, topology/morph/corrective strategy, asset license/provenance evaluation, candidate-library evaluation, browser Studio architecture, bake artifact schema, migration map, initial performance and asset-size budgets, quality gates, test matrix, risks and no-sculpt human-template feasibility decision. Mark unresolved risks honestly. Optionally add small pure contract/schema prototypes only if covered by tests and within C0 scope.

**Acceptance:** D14 logic untouched, TypeScript/tests/build/replays/e2e baseline confirmed if executable, docs internally consistent, no unlicensed assets or unjustified dependencies, no claimed visual quality without inspection, PR reviewed and CI verified before merge.

### C1 — Canonical skeleton and runtime contracts

Implement tested, strict-TS versioned rig/anatomy/socket schemas; canonical humanoid bone semantics; optional extra limbs, wing/head/animal-head capabilities; validation of unique IDs, hierarchy, bind transforms, influence metadata, ownership and coordinate conventions; combat-compatible AnimatedWarrior adapter with no D14 change. Include deterministic rig regeneration tests, transform/socket tests, malformed graph rejection, disposable resources and skeleton visualization in a test harness where practical.

**Gate:** existing combat tests/replays and browser behavior preserved; human and representative Rakshasa/wing-extension rigs validate. Do not claim visual deform quality yet.

**C1 implementation note:** the pure character-core, semantic runtime and test-only legacy bridge are in [C1 contract notes](archive/character-studio-c1-contracts.md). C1 has not implemented skinning, a renderable model or a Studio page.\n\n### C2 — Continuous procedural skinned human

**C2 research slice:** [feasibility notes](archive/character-studio-c2-feasibility.md) describe the experimental unified SkinnedMesh, standalone rendered pose lab and open anatomical quality gates. The prototype is not a production-quality finished human; definitive C2 topology/skin weighting/seam approval remains pending.


Adopt or generate first deformation-friendly human topology, UVs, normals, normalized skin weights and calibrated bind pose. Evaluate Rakshasa proportions. Add pose stress-test harness now (shoulder raise, bow draw, elbow/forearm twist, crouch, torso rotation) and inspect renders. Reserve sever-compatible topology.

### C2 scope refinement (C2.3–C2.5)

C2 is limited to the reliable anatomical human mesh/rig foundation. Distinct reviewable milestones:

- **C2.3 Anatomical joint orientations and FK:** rest-relative frames for the C1 semantic skeleton; bounded anatomical controls and proximal forearm articulation. PR #19 initially merged with incorrect mirrored palm directions; PR #20 corrected the underlying frame orientation. **C2.3 accepted:** signed joint direction tests on the actual imported CC0 rig and desktop/touch Chromium visual inspection confirm inward finger curl, thumb opposition and recognizable fists (GitHub Verify run 43209802945). A subsequent jaw-open regression was traced to a generic pitch axis that moved the chin upward; the focused C2.3 correction in PR #21 adds a calibrated opening hinge, signed chin-descent checks and imported-CC0 Chromium close-up tests; the pull request records the acceptance evidence. Distributed twist, skin-volume/contact polish and stress-pose validation remain C2.4/C2.5.
- **C2.4 Skinning/deformation:** audit lost source twist/helper influences and improve shoulder, elbow, forearm, wrist, fingers, hip, knee and crouch using targeted weighting, meaningful twist support, or small correctives; preserve original vertex identity, four normalized weights and UV seams. Begin only after C2.3 has passed review and merged.
- **C2.4 focused ownership repair (PR pending):** the CC0 source hierarchy confirms that shoulder01 is a clavicle/shoulder-girdle connector rather than the mobile upper arm, that lowerleg02 remains part of the shin, and that foot begins at the ankle. Retarget these skin weights to clavicle, knee and ankle respectively, and make source toe1-* weights follow the C1 forefoot rather than the distal toe hinge. These are segment-ownership repairs, **not** new FK joints, corrective shapes or proof of quality. Documented unit and actual-render checks remain required before C2.4 is accepted.
- **C2.4 proximal forearm twist slice (PR pending):** introduce two optional **presentation-only** proximal forearm skin references (one per side) for the imported CC0 mesh, separate from C1 semantic IDs. Original source lowerarm01 weights use the flexion-following reference, lowerarm02 uses the fully rotating C1 elbow. This reduces uniform full-length pronation and leaves C2.3 elbow, wrist and finger FK untouched. Verify source-vertex/UV continuity, four-influence normalization, rest recovery and focused rendered pronation before accepting visual quality; substantial shoulder/hand/hip/jaw deformation work remains.
- **C2.4 shoulder-girdle skin distribution (focused PR):** The pinned CC0 default skeleton places shoulder01 between clavicle and upperarm01. It owns 569 weighted source vertices per side and overlaps clavicle (396 vertices), upperarm01 (514) and chest (491), but was previously collapsed onto the clavicle alone. A new optional render-only bilateral skin connector is calibrated to the source shoulder01 landmark and receives half of the original shoulder rest-relative quaternion delta, allowing source-provided skin weights to blend between chest/clavicle, connector and fully mobile upperarm. No C1 joints, FK limits, combat authority or source vertex correspondence change. **Not visually signed off**: potential skin-volume loss, scapular sliding and self-intersections require focused shoulder/armpit render checks; full matrix remains C2.5.
- **C2.4 elbow/wrist skin blend (focused slice):** Source lowerarm01→lowerarm02 and wrist→metacarpal blend regions are distinct (on each CC0 side: 288 and 176 shared source vertices respectively). The source lowerarm01 proximal skin reference now follows half the elbow flexion while full semantic elbow motion and distal lowerarm02 weights remain untouched, softening elbow skin-fold transition. A calibrated skin-only wrist bridge now preserves original source wrist weights and follows half of the semantic wrist rest-relative motion; metacarpals/palm receive complete wrist movement. No C1 joints, topology, source IDs, UVs or D14 mechanics change. This is a narrow LBS approximation, not proven volume preservation. Rendered close-up comparison and severe combined pose checks remain outstanding.
- **C2.4 wrist geometry regression repair (focused PR):** PR #26 introduced a 50%-rotating wrist skin reference for `wrist.L/R` source weights, which could visually detach the wrist surface from the complete C1 wrist motion. Revert only that wrist skin bridge; keep the earlier shoulder/forearm corrections, original CC0 wrist weights and existing C1 FK. Introduce a **headless real-asset geometry gate**: load the hash-pinned CC0 body OBJ, skeleton and weights; CPU-skin actual selected wrist/metacarpal-only source vertices using `SkinnedMesh.getVertexPosition`; check both hands against an independent rigid semantic wrist transform under flexion, deviation, pronation+flexion and elbow+wrist combinations; verify rest recovery. Confirm test sensitivity by deliberately corrupting wrist influences while retaining normalized weights. The `pnpm test` prerequisite now verifies/downloads pinned CC0 assets. This checks a measurable skin-to-bone invariant, **not** complete visual/anatomical quality; Phase Acceptance stays C2.5.
- **C2.5 Validation and C3 readiness:** examine complete pose matrix, topology, deterministic FK and skin correspondence, actual desktop/mobile renders, performance and repeated disposal; document C3 shape-ready bind and landmark APIs. Record remaining caveats without declaring AAA quality.

**Deliberately deferred:** C3 anatomical body/face shaping and male/female morphology presets (gender identity must remain independent of morphology); C4 full studio UI; C5 calibrated grips/hand IK; C6 full-body IK, animation layers and retargeting; C7 additional archetype appearance; C8 actual disfigurement, severing and wound integration; C9 baking/export/reimport. Track all in Issue #15 without reclassifying them as C2 failures. No swap of the D14 combat actor or combat-domain changes in C2.

### C3 — Parametric shaping and head families

Create bounded body/face parameters, topology families, corrective morphs, bone/IK/socket/refit calculations, stable hashes and extreme-combination tests. C3 validates internal recipe consistency and deterministic reconstruction, but **does not deliver a user-facing Save/Load feature**. Provide custom humanoid heads including primate, avian and bear-like profiles through compatible template families. Dismemberment/disfigurement state remains separate.

**C3 implementation record (human morphology):** C3.1 [morphology base](archive/character-studio-c3-1-morphology.md), C3.2 [localized shaping](archive/character-studio-c3-2-local-morphology.md), C3.3 [pose correctives](archive/character-studio-c3-3-correctives.md), and C3.4 [human head morphology](archive/character-studio-c3-4-human-head.md) retain the shared C1/C2 anatomical mesh. C3.5 [pinned MakeHuman human facial morphology](archive/character-studio-c3-5-makehuman-facial.md) merged in [PR #54](https://github.com/Tejasdmanjeshwar/Trilok/pull/54). C3.6 [native MakeHuman human body controls](archive/character-studio-c3-6-makehuman-body.md) are the current [PR #56](https://github.com/Tejasdmanjeshwar/Trilok/pull/56) candidate. C3.7 remains combined morphology integration and **manual C3 Phase Acceptance**. Old Primate/Bear procedural previews and unaccepted 3D model reconstruction experiments are retired from C3. Species-specific head reconstruction is deferred to C7; Save/Load is deferred to C9. [Issue #41](https://github.com/Tejasdmanjeshwar/Trilok/issues/41) remains open for C3 closure.

### C4 — Standalone Character Studio

**Approved detailed implementation specification:** [C4 Product, UX and Implementation Plan](archive/character-studio-c4-plan.md); **tracking:** [Issue #65](https://github.com/Tejasdmanjeshwar/Trilok/issues/65). Build one incremental, reviewable slice at a time:

1. **C4.1 — Studio Foundation & Design System:** lazy-loaded /studio (deep link, desktop/touch), premium minimal responsive layout and accessible design tokens, centered 3D human viewport, orbit/view/lighting and proper loading/error/retry; existing shared runtime only.
2. **C4.2 — Character Customization:** complete original human MakeHuman body and facial controls, source fidelity, search, progressive basic/advanced groups, numeric precision, presets and resets, no forced camera focus.
3. **C4.3 — Editing Workflow:** immutable versioned **in-memory** recipe, undo/redo, grouping, selective reset, safe cancellation, staged validated regeneration and rollback.
4. **C4.4 — Functional Appearance & Extensibility:** actual available material/skin appearance controls, modular authoring capability contracts; defer unsupported hair, armor, equipment or anatomy without fake buttons.
5. **C4.5 — Preview & Inspection:** explicit cameras/orthographic views, pose/expression previews, optional advanced wireframe, skeleton and rig diagnostics, camera stability and responsive viewport.
6. **C4.6 — UX/Accessibility/Performance:** designer task testing, desktop/touch/keyboard/reduced-motion behavior, visual consistency, lifecycle and error recovery, device-measured performance.
7. **C4.7 — Final Meaningful Seeded Human Generator:** correlated profile-driven variations, deterministic/versioned seed, subtle-to-distinctive control, feature and section locks, regenerate unlocked groups, preserve validation, full editable output and history; new archetypes are C7.

**Player-facing hard requirement:** Studio UI and accessibility text must contain **no C0/C1/C2/C3/C4 (or later) phase labels, issue/PR numbers, source asset identifiers, engineering diagnostics or Git build details**. The only permitted technical metadata in the product interface is an unobtrusive **public app version** (About). Internal docs, issue tracking and test selectors may use phase codes. The UI must be an uncluttered, polished, mobile-responsive RPG character creator, not a replication of Character Lab.

C4 uses the same runtime character builder as Lab and game; it must not duplicate mesh logic or alter gameplay authority. The final exact-`main` C4 Phase Acceptance requires desktop/touch Chromium, rendered screenshot inspection, performance and owner signoff, independent Cloudflare build identity and full source/determinism tests.

**Do not implement user-facing persistent Save/Load, recipe-file import/export, or baking in C4**; C9 owns these after C5–C8. C5–C8 own real weapon handling, animation, additional archetypes and injury integration.

### C5 — Weapon handling and IK

**Approved implementation breakdown:** [C5 Weapon Handling, Anatomical Grips & IK Plan](archive/character-studio-c5-plan.md); **tracking:** [Issue #81](https://github.com/Tejasdmanjeshwar/Trilok/issues/81). C4 was owner-accepted following exact-main [Phase Acceptance #43630233758](https://github.com/Tejasdmanjeshwar/Trilok/actions/runs/43630233758); C5 is not yet implemented.

Implement calibrated hand grips, finger pose profiles, secondary-hand IK, sword/shield, bow/string nock/draw/release alignment and grip testing across parameter ranges. Ensure world-space weapon/arrow origins agree with authoritative projectile data **without changing the combat authority, projectile physics, or combat timing**. Work in focused independently reviewed phases:

1. **C5.1 — Anatomical weapon grip foundation:** validated data-driven grip/socket metadata and source-derived finger articulation, one replaceable procedural sword (blade, guard, handle and pommel), functional accessible Studio preview with hand Focus, morphology/pose/contact tests and visual screenshots.
2. **C5.2 — Two-handed coordination:** constrained secondary-hand targets and arm/wrist IK on a two-handed sword or staff with reachability and solver tests.
3. **C5.3 — Sword and shield:** independent hand/forearm contacts, equipment previews and morphology/pose validation.
4. **C5.4 — Bow and arrow alignment:** bow hand, string/nock/draw/release preview and measured agreement with authoritative arrow-origin rules, with no invented gameplay events.
5. **C5.5 — Integration and acceptance:** comprehensive contact, lifecycle, accessibility, performance, desktop/touch Chromium and deterministic regression tests; exact-main C5 Phase Acceptance, screenshot review, deployment identity and owner sign-off.

The existing continuous MakeHuman human rig and `AnatomicalFK` supply hand and finger DOF; the legacy `AnimatedWarrior` and its approximate weapon origins remain intact until explicitly parity-validated. Procedural reference weapons are for visual/contact testing, not production-ready art. Evaluate official MakeHuman/MPFB references and individual asset licenses; do not require Blender or add unverified community models.

### C6 — Hybrid full-body animation, reproducible clip baking and procedural controls

**Updated owner workflow (2026-11-18):** The developer/automation pipeline **may use Blender or other appropriately licensed external animation, rigging, retargeting, mocap or asset-generation software** whenever this improves animation quality, implementation time or reproducibility. The user does **not** need to install, operate, sculpt or manually animate in those tools. The deployed browser Game and Character Studio must function without them. Prefer scripted/headless external-tool generation with pinned tool versions and repeatable export/validation; availability, automation and licensing must be audited rather than assumed.

**C6 implementation plan:** [C6 Hybrid Animation Production Plan](character-studio-c6-plan.md); **tracking:** [Issue #104](https://github.com/Tejasdmanjeshwar/Trilok/issues/104). Use one canonical Trilok runtime skeleton shared by Studio and combat. Implement versioned semantic clip and retargeting contracts, a traceable asset-ingest/bake pipeline, layered and motion-masked animation, full-body torso/shoulder/foot IK, grounded locomotion, joint/twist/corrective constraints, weapon-aware attacks and defense presentation, validated root-motion policy, and a browser preview/iteration workflow. Preserve C5 grip alignment and deterministic D14 combat authority, reactions, hit windows and projectile events. Bake reusable clips rather than recalculating all motion each frame; retain runtime IK, procedural reactions and morphology correction. Avoid baking a separate complete library for every body morph.

**Boundary with C9:** C6 may precompute, version, export, import, test and cache **animation clips and their metadata**, including offline Blender-produced assets, as part of the development content pipeline. C9 still owns final **character asset baking**, persistent user-facing recipe Save/Load, full production GLB/asset packaging, optimized LODs and end-to-end round trips. Do not scope-creep C6 into C9.

**Execution:** C6.1 rig/clip contracts and tooling feasibility; C6.2 verified minimal bake/import and playback; C6.3 locomotion/feet and root-motion policy; C6.4 layers, torso/shoulder/weapon contact; C6.5 combat motion and deterministic event synchronization; C6.6 retargeting, optimization, broad visual/functional integration and **single phase-level acceptance**. These work packages are an updated implementation proposal pending individual slice audits, **not** assertions of implementation. An ambitious browser animation authoring UI may be developed incrementally once the pipeline works; do not reinvent Blender before verifying external-tool production.

**Parallel game/Studio delivery:** Keep the monorepo and shared character packages. Separate deployment artifacts, release identities and URLs for Game and Studio through an independently reviewed infrastructure change before claiming that their deployments are isolated; the current Vite multi-page build and one Cloudflare Worker still share a deployment.

### C7 — Archetypes and modular appearance

Implement Rakshasa/orc-like and Vanara proportions, optional multi-arm/multi-head variations, Jatayu-like **winged humanoid** with independent wing rig, interchangeable custom animal heads, garments, armor, horns, hair and accessories. Validate fitted clothing and LODs per supported archetype.

### C8 — Combat injury and anatomy integration

Migrate hit proxies, precision contacts, melee reach, equipment capabilities, parry/intercept origins, wounds, embedded arrows, surface anchors, disfigurement and **prevalidated anatomical dismemberment**. Preserve deterministic domain authority; add explicit reviewed rules for actual functional consequences.

### C9 — Production hardening and baking

After the Lab, C4 Studio UI and C5–C8 character-related systems are complete, implement **user-facing Save/Load** of editable characters (versioned recipe data, dependency identity, anatomy topology family, deterministic seeds and migrations), restoring the same appearance and compatible pose/rig state in a fresh Studio session. Then optimize skinning/LOD/texture/meshes and workers; bake and export/import presets and assets; validate GLB and round trips; run mobile/desktop profiling, seeded regeneration/replay regression, device browser tests, screenshot/pose review, resource-lifecycle and failure-recovery checks. No incomplete save UI or premature on-disk format should be required in C3/C4. Asset production claims need rendered inspection and measurements.

## 7. Quality and performance requirements

**Proposed budgets, not measurements:** standard human deform rig ~80–140 joints on desktop and ~60–100 on mobile after LOD decisions; visible hero ~30k–60k tris desktop and ~10k–25k mobile; texture assets appropriate to 1K–2K mobile/2K desktop; target 30–60 FPS depending on device and encounter. Winged/multi-limbed variants require independent budgets. Confirm actual feasibility on representative devices before ratifying limits.

Test invariants:
- No invalid finite values, zero-weight vertices, bad joint indices, unnormalized weights or broken bind matrices.
- Stable topology/UV/landmarks and deterministic recipe regeneration for identical input + generator version; no unintended global scale.
- Representative extreme morph and pose combinations do not show unacceptable mesh collapse, self-intersection, clothing clipping or grip drift; automated checks supplemented by human visual review.
- Anatomy ID and combat region ID mappings stable across archetypes, save/load and injury state.
- All generated geometry, materials, GPU buffers, morph arrays, mixers, worker tasks, detached segments and effects are disposed or reused safely.
- Reduced motion, keyboard navigation, readable viewport controls, touch behavior and graceful worker/bake failure.
- All existing CI: TypeScript, Vitest, 1,000 seeded combat replays, Chromium desktop/touch smoke tests, build manifest verification. No weakening/suppressing tests.

**Release gates:** implementation correctness, browser integration, rendered inspection, equipment alignment, combat regression, deterministic baking, memory/performance profiling, versioned metadata and documented limitations. Do not equate green CI with AAA asset quality.

## 8. One-phase-at-a-time delivery protocol

For **each implementation slice**: inspect live repo state and relevant source; document scope and risks; create a feature branch; implement tested, focused changes and docs; run fast CI (`pnpm typecheck`, the full `pnpm test` including deterministic replays, `pnpm build`, build identity); open a PR and merge only after required fast CI passes. Focused manual/browser checks remain appropriate for visual issues even before phase completion. **Do not run the full automated Playwright matrix on every intermediate slice.** At **phase completion**, manually dispatch the `Phase Acceptance` GitHub Actions workflow for the exact candidate ref/SHA, require its full Chromium desktop/touch test matrix and inspect actual renders; record run, SHA, verdict and limitations in the phase issue and roadmap. A changed SHA invalidates previous acceptance. See [CI phase-acceptance policy](ci-phase-acceptance.md). Verify Cloudflare deployment separately when relevant; a GitHub merge does not prove production is updated.

Start the next session with **C0 only**, using [C0 handoff](archive/character-studio-c0-handoff.md). C1 begins after C0 acceptance, not in the same unreviewable PR.

## 9. Source anchors at roadmap adoption

- apps/web/src/actors/warrior.ts — primitive mesh warrior and existing WarriorRig API.
- apps/web/src/actors/AnimatedWarrior.ts — limited named-group keyframe animation wrapper.
- apps/web/src/combat/CombatHitVolumes.ts — coarse volume proxies and presentation-to-domain region mapping.
- apps/web/src/effects/ProjectileClashEffects.ts — deterministic projectile visuals and bounded persistent embedded arrow identity.
- apps/web/src/effects/SurfaceMarks.ts — rig-attached wound and material mark lifecycle.
- apps/web/src/main.ts — web combat bootstrap; keep geometry generation out of it.
- packages/choreography/src/index.ts — pure deterministic presentation cues and timelines.
- docs/combat-v0.4D14-boss-phases.md — latest authored boss mechanics to preserve.
- docs/build-verification.md — how to compare GitHub and Cloudflare deployed build identities.

**Planning note:** this document records design decisions and required future work. It does not claim C0 or C1 implementation, CI, rendered quality, or deployment.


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
to about 5.2mm. See [C2 anatomical import notes](archive/character-studio-c2-anatomical-import.md)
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


**C4.7 owner-directed revision:** The approved UI is one-click Random character, replacing the previously merged style/lock/seed panel. Broad source-supported body/facial randomization is implemented in the focused follow-up; final visual inspection is still required. See [generator record](archive/character-studio-c4-7-generator.md).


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
