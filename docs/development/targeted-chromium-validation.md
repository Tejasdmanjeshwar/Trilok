# Targeted Chromium validation

## Targeted Chromium validation

For a focused visual, interaction, or browser-runtime change, prefer a **small, assistant-executed Chromium/Playwright run** over asking the project owner to run browser tests or launching the entire phase matrix.

- Read the current branch's test and Playwright configuration first. Build the relevant app and use the repository's supported preview/dev-server setup.
- Run only the affected spec (or a narrowly selected test) in desktop Chromium, single-worker and without retries. Install the pinned Chromium browser only if it is not already available. Example: `pnpm exec playwright test e2e/<focused-spec>.spec.ts --project=desktop-chromium --workers=1 --retries=0`.
- Keep the scope explicit: affected route/component, relevant user path, and only the morphologies/viewports needed to cover the change. Add touch/mobile only when the change affects those surfaces. Do not silently broaden a targeted run into the full suite.
- Capture durable evidence: exact tested Git SHA, command/configuration, test output, browser errors, screenshots of relevant states/views, and traces or video when useful. Preserve numeric/contact/performance metrics where the feature has measurable acceptance criteria.
- Inspect the screenshots and metrics themselves. A green Playwright exit code proves only that the assertions passed; it does not establish visual quality or correct rendered geometry. Report visual acceptance only after reviewing the rendered evidence against the stated criteria.
- Keep the full desktop/touch phase-acceptance matrix as a separate, manually invoked milestone gate. A targeted run supplements rather than replaces unit tests, deterministic replay, full CI, or phase acceptance.

**Execution ownership:** the assistant should run the targeted Chromium check directly in its available repository/browser execution environment. Do not ask the owner to run Chromium or to inspect screenshots as a substitute for assistant validation. The owner may still run a separate preview workflow when that is part of the agreed handoff.

If direct local browser execution is unavailable, create or reuse a narrowly scoped, manually triggered GitHub Actions workflow that checks out the exact candidate SHA, runs only the focused spec, and uploads screenshots/metrics/traces. Trigger it and inspect its artifacts when the available integration supports dispatch. If the available tools cannot execute or dispatch it, state that limitation plainly; do not report the workflow as run or visual acceptance as complete merely because the workflow file exists.

Always report separately: **test execution result**, **rendered evidence reviewed**, **visual acceptance status**, and **broader CI/phase-gate status**.
