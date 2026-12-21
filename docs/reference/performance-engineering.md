# Performance engineering across Trilok

Applies to gameplay, Studio, tooling, new platforms and future features.
[Combat design](continuous-time-tactical-combat-design.md) and the
[control plan](direct-control-and-performance-plan.md) define the experience.
A performance change preserves gameplay semantics, character proportions,
contact, animation quality and responsiveness.

## Review checklist

- Establish a representative baseline. Record device, viewport, quality,
  scene, equipment, motion, capture duration and build. Compare equivalent
  conditions, separating loading, normal combat and slow motion. Report
  measured numbers, sample counts, frame-time tails and missing evidence.
- Identify the expensive stage before adding concurrency. Measure allocations,
  matrix traversals, animation sampling, blending, IK, collision, render-list
  preparation, shadows, material changes and draw submission where applicable.
  CPU timings include possible driver waits. GPU timers overlap CPU work.
  Keep diagnostics optional, bounded and tagged to the corresponding draw.
- Budget 16.67 ms for 60 FPS and 33.33 ms for 30 FPS. For desktop gameplay
  prototype targets include 11 ms total CPU, 4.5 ms renderer CPU and 3 ms pose
  CPU per draw. Validate targets on device. Never enforce them by dropping
  authoritative ticks, hits or input. Keep fixed simulation and real display
  clocks separate. Bound catch-up without jumping movement trajectories.
  Interpolate presentation only and restore authoritative transforms before
  any simulation or input queries.
- Keep hot loops allocation-light. Reuse per-instance scratch buffers,
  pre-index immutable tracks and cache compatible calculations with explicit
  lifetime and invalidation. Refresh only affected transform chains when safe.
  Preserve world-space correctness at pose, grip, ground, contact and draw
  boundaries. Test reset, interruption, equipment changes and disposal.
- Batch compatible static geometry spatially. Preserve bounds, visibility,
  material semantics, shadow flags and disposal. Measure overdraw and extra
  triangles as well as draw calls. Keep dynamic shadows and near-fighter detail.
  Adapt presentation using sustained performance, frame-time tails, recovery
  headroom and hysteresis. Avoid repeated quality losses when reductions do
  not help. Keep a manual override.
- Design numerical work around compact, reusable buffers with clear ownership.
  Keep simulation deterministic across scheduling differences. Check parity
  with focused tests and the project's verification budget. Document tradeoffs
  and rollback controls in the implementation review.

## Optimization sequence

1. Phase C, Slice 5b, Batch 1 covers measurement, transform and allocation
   reductions, static batching, shadows, clock integrity, interpolation and
   adaptive graphics. Compare the next device log against the recorded baseline.
2. Batch 2 may prototype animation workers for pure clip sampling, retargeting
   and blending. Use pooled transferable buffers and double buffering. Tag
   each result by actor, tick, action sequence, clip and revision. Discard
   stale work, bound queues and fall back synchronously on a missed deadline.
   Validate numerical parity, latency, transfer cost and device capacity before
   enabling. Keep final pose, weapon geometry and collision on the authoritative
   tick. AI workers are a later option for measured multi-actor planning costs.
3. Batch 3 only if justified by profiles. Evaluate distant LOD, static shadow
   caching, WebAssembly kernels and OffscreenCanvas separately. Check browser
   compatibility, lifecycle and UI integration. Shared memory would require
   deployment isolation review. Preserve a tested fallback on each platform.
