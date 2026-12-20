# CI verification and phase acceptance

Trilok distinguishes **intermediate implementation slices** from **phase closure**.
This policy is for Character Studio C0–C9 and can be extended to later gameplay
milestones without changing deterministic combat authority.

## Cloud build-budget and release gating

The durable release/preview policy is documented in
[build-budget, deployment gating and free preview hosting](deployment-build-budget-and-free-hosting-plan.md).
Cloudflare and alternate hosting deployments are **not** automatic consequences
of passing Verify or merging a PR. Only exact-SHA approved deployments may
publish, and the hosted /build-info.json SHA must be independently checked.
Do not weaken existing Verify, deterministic replays or manual desktop/touch
Phase Acceptance to save hosting minutes.

## Automatic fast checks

`.github/workflows/ci.yml` runs on pull requests and pushes to `main`.
Its required job name remains `verify` (avoid breaking required-check rules).
It runs the existing dependency installation, `pnpm typecheck`, the **whole**
`pnpm test` suite (including the 1,000-seed deterministic combat replay),
`pnpm build`, and `node scripts/verify-build-identity.mjs`.

It does **not** install browsers, run Playwright, or upload pose screenshots.
It also does not replace independent Cloudflare deployment identity checking.
Intermediate C2.4/C2.5 PRs may merge after the fast checks and their relevant
code-level reviews pass, but they must not be called a completed C2 phase.

Repeated pushes to the same PR cancel superseded fast runs; after merging,
the `main` verification still runs. Feature-branch push and pull-request events
are no longer both scheduled for the same changes.

## Automatic targeted Chromium

`.github/workflows/chromium-targeted.yml` runs on pull requests into `main` that
touch Studio, character packages or animation assets. It renders only the clips listed in
`e2e/chromium-targets.json` (about 3 minutes) and force-pushes the images and
metrics to the `ci/chromium-evidence` branch under a single `latest/` folder,
replaced on every run. This is review evidence, not phase acceptance.

**When to run the full matrix (owner rule, 2026-11-28).** The full forensics
matrix (about 50 minutes) runs only at the end of a **major** phase (for example
C6 as a whole), never per commit, batch or sub-phase. Mid-phase, edit
`e2e/chromium-targets.json` to a short, targeted check of exactly what changed:

- `clips`, `morphologies`, `screenshotFractions` and `angles` narrow the run.
  Angles include the presets (`front`, `side`, `three-quarter`), the Studio
  shoulder close-ups (`left-shoulder`, `right-shoulder`) and `side-wide` (the
  side view pulled back to the camera limit, for thrown weapons in flight;
  the `throw-target=<metres>` query switches the throws from free to a target)
  `three-quarter-close` (the three-quarter view zoomed in), and `right-hand` and
  `left-hand` (the Studio's hand focus, for grips).
- Optional `variants` render the same targets with an extra Studio URL query
  and a file-name tag (for example `tall@source--…` with
  `shoulder-smoothing=off`) for before/after comparison in one run.
- Optional `archeryPositions` (list of `{state, draw?}`) pick each Archery
  position in the Pose tab with the bow in the left hand (Draw amount 0-100
  for Partial draw) and render every angle; a status such as "Adjusting" or
  "cannot" fails the target.
- Optional `fullBodyClips` (Animation list asset IDs) render C6.5 full-body
  clips: each is selected, paused and seeked on the timeline to every
  `screenshotFractions` value, with an optional `fullBodyEquipment` ("Weapon
  and grip" value such as `right` or `throwing-axe-left`, or a melee loadout
  `melee:<weapon>:<hand>:<shield>` such as `melee:battle-axe:right:none`, or a
  map from clip to value with a `default`). The metrics record the blade's penetration before and after the
  clearance solve on each seeked frame. With a melee loadout, a frame fails
  if the handle is more than 1 mm or 1° off the main hand's socket, or 3 mm
  or 2° off the other hand's socket while it holds the handle, or if the
  frame shown on load holds differently from the same frame after a seek.
  In draw and sheathe clips the main-socket check is skipped while the weapon
  rests in its holder or turns into it, and a holder fit more than 1 cm
  inside the body fails.
  `clips` may then be empty.
- Optional `playbackClips` (list of `{clip, equipment?, seconds}`) play each
  clip in real time with loop off and read the Studio metrics every animation
  frame (clip time, the carried bow's turn share, roll and penetration, the
  thrown weapon). A turn or string-side roll faster than its rate limit (a
  pop) fails the check; an image of the end is saved.

The targeted check runs only on pull requests. Commits pushed straight to
`main` get Verify but no Chromium images, so visual batches go through a PR.

At the end of a major phase, put `[chromium-full]` in the PR head **commit
subject** (not the body), or dispatch the workflow manually with "full matrix".

**Blank-capture guard (2026-11-28).** Every forensics and pose-workspace
screenshot goes through `e2e/rendered-canvas.ts`: it waits two animation
frames, decodes a PNG of the canvas box in the page and requires at least
0.5% lit pixels. If it fails once more after 400 ms, the image is still written
and the clip records a "blank Studio preview" issue, so the run fails. Before
this guard, 49 of 72 targeted images on `7a2c438` were empty while the run
reported no failures.

## Mandatory major-phase cleanup before acceptance

Starting with C6, `Phase Acceptance` requires a committed, phase-specific
`docs/*.md` cleanup report path in the `cleanup_report` workflow input.
The report must contain a standalone `Phase: C6` line (or the selected
later phase), and must be present in the exact checkout being tested.
The workflow validates this before expensive TypeScript/build/browser work.
Retrospective C0–C5 acceptance remains valid under the policy in
[phase closeout cleanup](phase-closeout-cleanup-policy.md) and the
[November 2026 cleanup audit](archive/repository-cleanup-audit-2026-11-18.md).
**Passing this check is not sufficient for acceptance:** all existing
deterministic, desktop/touch visual and owner review gates remain.

Production and manual Phase Acceptance both build the supported Game and
Studio entrypoints. The old C2 Character Lab and `TRILOK_INCLUDE_LAB` switch
were retired in the [test crosswalk and migration](archive/cleanup-2026-11-18-lab-retirement.md).
Numeric source/pose invariants stay in headless tests; browser checks use the
actual maintained Studio, rather than a superseded research-only route.
Normal `Verify` asserts the legacy HTML entrypoint is absent. Keep full
desktop/touch Chromium and inspect rendered screenshots as usual.

## C6.5 UAL bake

`.github/workflows/c65-ual-bake.yml` bakes the committed C6.5 UAL1+UAL2 source
into `library/actions/` and `library/locomotion/traversal/` and force-pushes
them to `ci/c65-ual-bake` for review (no browser, about 5 minutes). It runs
only when its inputs change in a PR (the selection or source JSON, the
extractor, the baker or the workflow itself) or by hand once it is on `main`.
It also re-verifies that the C6.2 UAL1 locomotion bake is byte-identical.

## C6.5 Kevin action bake

`.github/workflows/c65-kevin-bake.yml` bakes the seven C6.5 Kevin action
clips from the FREE pack zips in `assets/` (`bake-c64-kevin.mjs --stage C6.5`)
into `library/combat-actions/` and force-pushes the folder to
`ci/c65-kevin-bake` for review (no browser, about 5 minutes). It runs when the
Kevin baker, its libraries, the Kevin source catalog or the workflow change
in a PR, or by hand. The folder is committed to the branch after review.

## C6.5 motion-variety bake

The Kevin bake workflow also runs `--stage C6.5V` from
`kevin-free-variants-v1.json` into `library/variants/` (published as
`variants/` on `ci/c65-kevin-bake`).

## C6.5 archery source bake

`.github/workflows/c65-archery-bake.yml` bakes the owner-supplied archery
source FBX (`assets/animations/sources/mixamo/`) with
`scripts/bake-c65-archery-source.mjs` into `library/archery-actions/` and
force-pushes the folder to `ci/c65-archery-bake` for review (no browser). It
runs by hand only: the source FBX is not kept in the repository, so it has to
be supplied for a rebake. The folder is committed after review.

## C6.6 Mixamo pack bake

`.github/workflows/c66-mixamo-bake.yml` bakes the owner-supplied Mixamo
animation packs listed in `assets/animations/sources/mixamo-packs-v1.json`
with `scripts/bake-c66-mixamo-packs.mjs` into
`library/mixamo-packs/<pack>/` and force-pushes the folder to
`ci/c66-mixamo-bake` for review (no browser). The pack zips are read from a
temporary orphan branch (`tmp/mixamo-sources` by default), never from the
code history; that branch is deleted after the bake. It runs on PRs that
change its inputs, or by hand (`sources_ref`, optional `pack`). The folder is
committed after review.

## Netlify development preview

`.github/workflows/netlify-development-preview.yml` runs on trusted `main`.
After Verify succeeds for a same-repository PR from
`feat/c6-6-lab-integration` into `main`, it automatically deploys that run's
static artifact as a Netlify draft. The PR must still be open at the same
head. A fork, a stale event or an ambiguous branch cannot select another PR.
Only the checked-out main scripts run with access to deployment credentials.
The workflow summary records the draft URL, source SHA and build checkout SHA.

To pick up a Lab build verified before automation was enabled, a trusted
`main` commit can include `[preview-lab]`. After that main commit passes
Verify, the workflow looks up the open Lab PR and requires a passing Verify
for its current head as usual. Ordinary main pushes do not deploy.

Manual dispatch on `main` remains available. A PR number in `pull_request`
deploys that PR head's passing PR Verify build. Blank auto-selects the one unambiguous open PR targeting
`main`. `main` deploys the current main head's own passing push Verify build,
for changes merged straight to main without a PR. It stops if main or the PR
moved after its build was resolved.

## Manual browser acceptance

Use **Actions → Phase Acceptance → Run workflow** and choose:
1. The branch/ref that contains the **complete candidate phase**, usually
   `main` after all slices have merged.
2. The phase selector (C0–C9).
3. Optional notes identifying the tracking issue/acceptance scope.

`.github/workflows/phase-acceptance.yml` first runs the same strict TypeScript,
full deterministic unit and replay suite, production build and compiled
build-identity check. Only after those checks pass, **two independent browser
jobs** rebuild the same checkout and execute the **entire** Playwright suite
once each for desktop Chromium and touch Chromium. Each job keeps one worker,
preserving the existing serial WebGL tests within a viewport, but the two
viewports execute concurrently, with `fail-fast: false` so both report their
results even if one fails.

Each browser job uploads its own `phase-<phase>-<viewport>-evidence` artifact
containing `test-results/**/*.png` screenshots and JSON observations, and
records the selected phase, viewport, ref and **actual checked-out commit SHA**
in the Actions run summary. A green *overall* workflow requires deterministic
checks **and both** browser projects to pass; no desktop/touch tests are
removed, filtered by phase or moved into automatic PR checks.

The phase input is a label, **not** a filter that weakens the test matrix.
It does not publish, merge, or mark an issue as completed automatically.
GitHub's `workflow_dispatch` button becomes available after this workflow
file exists on the default branch.

**Acceptance requirements:**
- Full manual run succeeded on the intended candidate SHA.
- Actual rendered desktop/touch screenshots and relevant behavior were inspected;
  tests passing does not imply acceptable anatomy or deformation.
- Tracking issue and roadmap record the run URL, SHA, visual verdict, limitations
  and any unmet acceptance criteria.
- If code changes after that run, rerun acceptance on the new SHA; an older
  passing run does not certify newer revisions.
- Production Cloudflare build identity is checked **separately** when deployment
  verification is relevant. A successful CI build does not prove deployment.

Do not defer all visual inspection blindly: during intermediate slices, perform
focused browser/manual or exploratory checks when changes are graphics-heavy or
a visual defect is suspected. Those focused checks do not require triggering
the full, expensive automated browser matrix.

## Policy for C2

C2.3 is already complete (PRs #20 and #21); **C2.4** focuses on targeted skinning,
twist-influence and deformation improvements without extending into C3.
C2.5 is the stress-pose/integrity validation and readiness gate.
Run the manual **C2** browser acceptance when C2.4 and C2.5 are fully integrated,
and only then record C2 as accepted for transition to C3.

Keep the `e2e/` suite in the repository. Do not remove or skip assertions
merely to make acceptance faster. Future browser-test speedups (e.g., splitting
desktop/touch jobs or reducing redundant screenshot work) need separate review.

## Pinned MakeHuman acquisition reliability

Both full deterministic checks and browser acceptance require a reproducible
pinned MakeHuman CC0 mesh, official rig, facial atlas and original body targets.
The acquisition transport retries bounded transient connection resets, timeouts,
HTTP throttling and server failures with backoff. Missing/unlicensed/mismatched
content is never silently accepted: the original pinned Git blob, SHA-256,
byte-size, corpus-digest and license validations remain mandatory.

Automatic Verify and manually dispatched Phase Acceptance use a GitHub Actions
cache keyed by the source manifests and acquisition-script hashes. Its contents
are **untrusted until validated** by the normal build/test scripts, so a cache
hit never bypasses pinned-source verification. The acceptance deterministic
job saves the validated source cache before independent desktop/touch browser
jobs restore it; this avoids repeating hundreds of upstream downloads across
runner jobs. Only the normal manually dispatched phase workflow installs
Chromium or runs the entire browser matrix.
