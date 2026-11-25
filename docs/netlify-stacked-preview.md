# Netlify stacked pull-request previews

The manual Netlify development preview workflow can deploy the verified static
artifact from a stacked pull-request chain without merging the stack or
publishing to Cloudflare.

## Selection and validation

- Dispatch the workflow from `main`, because only the reviewed workflow on
  `main` receives the protected Netlify deployment environment.
- Enter the **top** PR number when the requested work is stacked. Blank input
  retains the unique-recently-active PR selector for ordinary PRs targeting
  `main`.
- Every PR in the chain must be open and belong to this repository. Each child
  PR's base branch must identify exactly one parent PR, and its base SHA must
  equal that parent's current head SHA. The chain must terminate at `main`.
- The selected top PR must have a successful `Verify` run for its exact current
  source head SHA and an unexpired immutable static artifact from that run.
- Immediately before publication, the workflow resolves the complete stack
  again and compares its fingerprint with the one approved during Verify.
  Changes to any parent/child head or base invalidate the deployment.
- Netlify deploy remains draft-only; the workflow never uses `--prod` and does
  not touch the Cloudflare production deployment.

A stack must not be force-rebased or otherwise rewritten between verification
and publication. If it changes, rerun Verify and dispatch a fresh preview.
Private Netlify previews are reported as API/readiness verified only; CI does
not claim to have visually inspected protected HTML. Animation quality,
weapon contact, grip and rendered deformation still require browser review.
