# C6 cleanup record

Phase: C6

**Inspected:** `e683778` (branch `feat/c6-6-lab-integration`, PR #163) with `main` at
`7093308` merged in, 25 December 2026. Required by the
[closeout policy](phase-closeout-cleanup-policy.md). This record is not the acceptance:
that is the Phase Acceptance run on the merged `main` and the owner's word.

## Size

| | `main` before | with #163 |
| --- | ---: | ---: |
| Tracked files | 907 | 1,316 |
| TypeScript in `apps/` and `packages/` (lines) | 36,956 | about 72,000 |
| Production build | not measured | 174 MB, nearly all of it separate clips fetched when a fight needs them |

## Removed

Each had no importer or caller left (symbol search over `apps`, `packages`, `scripts`,
`tests`, `e2e`, then type check and all tests).

- The package `packages/core`, and about 25 exported functions, types and constants.
- About 45 unused locals, parameters and imports. `tsconfig.json` now refuses them
  (`noUnusedLocals`, `noUnusedParameters`).
- The workflow `c64-animation-forensics.yml`: `chromium-targeted.yml` with
  `full_matrix` runs the same test.

## Kept, with reason

- `LegacyWarriorAdapter`, `GroundedFootContacts`, `AnatomicalGeometryAudit`,
  `ReactionBuffer`, `bvh.ts`: only tests use them. They hold regression evidence, and
  the last is named by a CI test. For the owner to retire.
- The bake workflows: they rebuild committed clips from their sources.

## Performance and memory

The unminified build, a sword duel at 1x, software rendering, 18 s profiles, three before and two after:

| | before | after |
| --- | ---: | ---: |
| Short-lived memory per drawn frame | 14.6, 14.8 and 19.9 MB | 7.6 and 8.2 MB |
| Script time per drawn frame, 40 largest functions | 24.9, 26.4 and 36.1 ms | 14.2 and 15.2 ms |

A drawn frame there covers about eight simulation ticks, so these are not frame times on
a real device. The clip bakes and the pinned shoulder atlas stay identical to the bit.

Seven fights in one page: geometries 121 to 160, textures 6 to 7, 63 listeners
throughout, heap 150 to 175 MB and then level (clips already loaded are kept). No leak found.
A page brought back from memory by the Back button showed its freed scene; it now loads anew.

## Security

- `pnpm audit`: six advisories (2 critical, 1 high, 3 moderate), all in development
  tools and none in the game. Now none: vitest 4.1.12, wrangler 4.177, ws 8.23.
- No secrets or e-mail addresses in tracked files, no `eval`; `innerHTML` only takes the
  project's own text.
- The one action not owned by GitHub is pinned to a commit, and a test keeps it so. Jobs that run
  project code and push with their own header no longer leave a token in the checkout.
- **Open:** the public branch `tmp/mixamo-sources` holds raw Mixamo packs, which may not be
  redistributed. It never enters `main`, and every clip worth having is baked (310). For the owner to remove.

## Checks

- Unit tests take 4 workers in place of 1: about 280 s here, against 1,114 s on CI before.
- On GitHub, Verify takes 6 to 11 minutes against about 20. Four tests side by side each run
  slower: one took 5.2 s and hit the default 5 s limit (1 of 5 runs), so the limit against
  hanging tests is 30 s now.
- The browser checks (pull request and Phase Acceptance) run in 4 parts, each on its own
  machine with one test at a time. Two at a time on one machine was tried on `895ba98`: 3 of 27
  ran out of time, 24 passed. In 4 parts (`68f718c`) all 27 passed, in 22 minutes against 90.
- The full browser suite last ran on 18 November and could not load any more: one file imported
  JSON without the attribute Node asks for. Verify now loads every file (`pnpm specs:load`).
  Of the tests the pull request check never ran, five had gone stale and none showed a fault in the
  game: three pressed a weapon key once, at a moment the enemy was acting; one listed the Studio's
  first 9 animations as all there are; one expected the stance and archery position from
  before C6.5 and C6.6.
  At the touch size three more needed a change: two picture sets ran out of time (seven times
  the pixels), and one photographed the preview after the controls had scrolled it away.

## Debt left

- `actors/SkinnedWarrior.ts` (about 5,000 lines) does too much. `apps/web/src/main.ts` did
  too; it was split after this audit (8,752 to about 2,290 lines): the fight is in
  `apps/web/src/fight/`, its page in `ui/GamePage.ts`. Three scripted fights on a fixed
  clock (sword, bow, old controls) gave the same combat log, line for line, before and
  after. Largest left in `main.ts`: `simulate`, the frame loop (about 410 lines).
- Five import cycles. Four are types only; `combat-ai` `index` and `decision-journal`
  import each other's code.
- Four small copied passages, 0.08% of the code.
- Issue #132 (feet on split terrain, 15 mm limit) was deferred from C6.3 and has not been
  measured again against that limit. #121, #103 and #108 are open too.

## Verdict

**C6 is accepted (26 December 2026).**

- Commit: `main` at `160885cc6d0c96d0ca74d11a6931c2de870a6ee6` (PRs #163, #164 and #165 merged).
- [Phase Acceptance](https://github.com/Tejasdmanjeshwar/Trilok/actions/runs/51911130552): 2,055 unit tests and all
  eight Chromium parts passed; 123 browser tests passed and 1 is skipped on purpose.
  An earlier run on `abe9c1b` failed twice, only because the shoulder close-up test ran
  out of its 8 minutes on a slower machine; it is now two tests with a quicker picture.
- Owner: asked for C6 to be merged and closed, and for #165 to be merged, on 26 December.
- The debt above stays open. Next: C7.
