# C6.4 stable FK baseline — review-only Netlify preview request

**Do not merge this PR.** This file exists only to let the protected manual
Netlify preview workflow consume a separately verified PR build. The Studio
runtime source on this branch is unchanged from the already merged main commit
`b9e3bc34045a99c06a475942abfd473eb2c80463`.

- Grounding status: C6.3 closed with known limitations; unsafe IK intentionally disabled.
- Preview goal: inspect retained FK locomotion, existing character generation,
  morphs, Kevin animations and Studio selector/regression behavior.
- The C6.4 masked layer foundation is present but weapon-aware composition
  and rendered visual acceptance are not yet complete.
- Production Cloudflare must never deploy this PR.
- Deploy only through `.github/workflows/netlify-development-preview.yml`
  with the new PR number after its exact-head Verify succeeds.
- Do not treat a successful static upload as final C6.4 visual acceptance.
