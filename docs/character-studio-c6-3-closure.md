# C6.3 closure — 2026-11-22

**C6.3 — CLOSED WITH KNOWN LIMITATIONS; GROUNDING NOT ACCEPTED.**

This is an owner-authorized process closure, **not** a claim that all technical C6.3 acceptance criteria passed. No more C6.3 recovery attempts during this development cycle.

## Preserved and verified baseline

The merged Kevin/UAL1 motions, approved canonical retargeting, directional locomotion/blend and turn data, C1/C5 anatomical rig and skin, character regeneration/customization, original pose editing, and pure movement intent adapter are preserved. The separate engine-independent `MovementSnapshotV1` is retained with strict validation and world-to-local intent mapping for later C6.6 consumption; this is a contract, not Gameplay Lab integration. The Studio locomotion playback invokes the canonical sampler, applies the authored FK each frame, and **does not run reactive IK grounding**. This avoids the unsafe planted/FK switching and retains flat authored idle. The experimental grounding PR branches remain historical evidence and **must not** be promoted into `main` as accepted code. Current Gameplay Lab integration is unchanged; new skinned locomotion/combat integration belongs to C6.6.

## Source evidence and unresolved limitations

- [Chromium #44999846355](https://github.com/Tejasdmanjeshwar/Trilok/actions/runs/44999846355) at `a264466e40265a59ef22a592b8356c55143ef142`: actual rendered skinned point drifted **19.1058589 mm** on split heights (retry **19.1814714 mm**), above the unchanged **15 mm** limit. Focused incline success (~2.8 mm measured slip, zero penetration) does not prove continuous multi-terrain support.
- [Verify #44999850691](https://github.com/Tejasdmanjeshwar/Trilok/actions/runs/44999850691): stationary invalid-anchor test recorded **three** rejection frames against **two** allowed. A branch-triggered Chromium experiment also violated the explicit manual-only CI policy.
- A final focused correction to the experimental PR branch replaced static FK-relative post-IK temporal filtering with direct bounded solved poses and removed the unauthorized workflow. It has **no accepted Chromium verification**; this patch does not justify promoting the experimental PR.
- Root concerns: near-extended knee singularity, C5 hinge/rest-coordinate limits, moving FK sole geometry and pelvis reach, temporal residual lag, unsafe fallback and permanent reject latches. Rejection is not proof terrain is geometrically unreachable. Stable world-space anchors, root immutability, joint limits and real skinned sole constraints need **joint** validation.
- Current FK-only Studio presentation **does not plant feet on incline, split, step or irregular ground**. It does not promise motion-matched treadmill foot lock or moving actor terrain support. Approved Kevin low-foot phase extrema remain **unvalidated as toe-off/plant contacts**.
- Native-device performance, full short/tall/default/muscular Chromium matrix, moving-root/skinned gameplay parity, owner visual acceptance and any final C6 acceptance that requires grounded contacts are still outstanding.

## C6.4–C6.6 execution

**C6.4**: layered animation, semantic masks, additive/override blending, upper/lower body composition, weapon-aware animation and C5 grip constraints, Studio rendered acceptance. A portable pure semantic pose compositor and Studio hook are the first implementation slice; full weapon-awareness and visual acceptance remain outstanding.

**C6.5**: canonical skinned combat clips and Studio presentation timing contracts, no gameplay damage authority changes.

**C6.6**: canonical Gameplay Lab integration, testing, optimization and formal C6 acceptance. Resolve [deferred grounding #132](https://github.com/Tejasdmanjeshwar/Trilok/issues/132) **before** final C6 acceptance if the original terrain grounding requirement remains mandatory. Do not silently mark grounding passed or remove the requirement. Merge only when individual PR checks and human acceptance gates are met.

Retain the standard manual-only Chromium policy and exact-SHA Netlify preview gate. PR #130 was **never a merge candidate**. No Cloudflare production promotion is authorized by this closure.
