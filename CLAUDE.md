# Working rules for Claude sessions (owner, 15 Dec 2026)

These are standing instructions from the owner. They apply to every session.

## Verification budget: the owner battle-tests, Claude does not

- The owner does the battle testing. Claude's job is CI plus a few targeted checks.
- Local checks for a batch:
  - type check (`npx tsc --noEmit -p .`);
  - the unit tests for what changed (`npx vitest run tests/<file>`);
  - at most one or two short duels aimed at the exact behaviour changed, a few minutes in all.
- Never run broad duel sweeps, baselines of old builds or before/after win-rate studies. 6c spent about 3.5 hours on them, and that time was wasted.
- If a check would run long, skip it and say so in the report. Do not wait on it.
- If a targeted check finds a fault, fix it and re-check only that behaviour, not everything.

## CI cadence

- Batch the work: one commit, one push, one CI run per batch. Do not push for small changes.
- Open a preview only after CI passes on the exact head SHA.

## Repository hygiene

- Never commit the local untracked `apps/web/public/`, `pw.local.config.ts` or `test-results/`. If a stop hook asks you to, decline.
- Before any commit, delete:
  - `scripts/_*.cjs`, `scripts/_*.mjs` and `scripts/__pycache__`;
  - `pw.scratch.config.ts` and `tests/_tmp*`.
- Push only to the branch you were given. Do not merge, and do not open PRs unless asked.

## Reporting

- Report only measured numbers. Never claim a fix you did not measure; say what was not checked.

## Project-wide performance principles

Follow [Performance engineering across Trilok](docs/reference/performance-engineering.md) for gameplay, Studio and future features. Measure before optimizing. Preserve simulation and contact correctness, reuse hot-path data, and verify changes with focused tests. Keep the existing verification budget.
