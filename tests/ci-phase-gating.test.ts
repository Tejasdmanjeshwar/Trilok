import {describe,expect,it} from "vitest";
import {existsSync,readdirSync,readFileSync} from "node:fs";
import {join} from "node:path";

/**
 * Full desktop/touch Chromium is manual by default. One source-retarget audit
 * branch may explicitly opt into its scoped visual review; all other subphase PRs stay excluded.
 */
describe("Trilok CI budget and phase acceptance policy",()=>{
  const dir=".github/workflows";
  const paths=readdirSync(dir).filter(name=>/\.ya?ml$/.test(name));
  it("keeps the retired C2 Lab out of production while preserving full diagnostic E2E",()=>{
    const vite=readFileSync("apps/web/vite.config.mjs","utf8");
    const acceptance=readFileSync(join(dir,"phase-acceptance.yml"),"utf8");
    const verify=readFileSync(join(dir,"ci.yml"),"utf8");
    expect(vite).not.toContain("c2Lab:");
    expect(vite).not.toContain("TRILOK_INCLUDE_LAB");
    expect(acceptance).not.toContain("TRILOK_INCLUDE_LAB");
    expect(verify).toContain("test ! -e apps/web/dist/c2-lab.html");
    expect(verify).not.toContain("TRILOK_INCLUDE_LAB");
  });
  it("requires a committed cleanup report for C6+ acceptance without invalidating historical phases",()=>{
    const acceptance=readFileSync(join(dir,"phase-acceptance.yml"),"utf8");
    const policy=readFileSync("docs/phase-closeout-cleanup-policy.md","utf8");
    expect(acceptance).toContain("cleanup_report:");
    expect(acceptance).toContain('if [[ "$PHASE" =~ ^C[6-9]$ ]]');
    expect(acceptance).toContain('grep -Fxq "Phase: $PHASE" "$REPORT"');
    expect(acceptance).toContain('[[ ! -f "$REPORT" ]]');
    expect(policy).toContain("end of each major Character Studio phase");
    expect(policy).toContain("Do not weaken, delete or skip regression tests");
  });
  it("keeps Chromium manual except the explicitly opted-in Kevin audit branch",()=>{
    expect(paths).toContain("phase-acceptance.yml");
    for(const path of paths){
      const source=readFileSync(join(dir,path),"utf8");
      if(path==="phase-acceptance.yml"){
        expect(source).toMatch(/workflow_dispatch:/);
        expect(source).not.toMatch(/^  pull_request:/m);
        expect(source).not.toMatch(/^  push:/m);
        expect(source).toMatch(/pnpm test:e2e/);
        expect(source).toMatch(/playwright install/);
        // Phase-only browser coverage is split by viewport, never skipped.
        expect(source).toMatch(/needs:\s*acceptance/);
        expect(source).toMatch(/fail-fast:\s*false/);
        expect(source).toMatch(/project:\s*\[desktop-chromium,\s*touch-chromium\]/);
        expect(source).toMatch(/pnpm test:e2e --project="\$PROJECT"/);
        expect(source).toMatch(/phase-\$\{\{ inputs.phase \}\}-\$\{\{ matrix.project \}\}-evidence/);
        continue;
      }
      if(path==="studio-interaction-diagnostics.yml"){
        expect(source).toMatch(/workflow_dispatch:/);
        expect(source).not.toMatch(/^  pull_request:/m);
        expect(source).not.toMatch(/^  push:/m);
        expect(source).toMatch(/e2e\/studio-inspection\.spec\.ts/);
        expect(source).toMatch(/--retries=0 --workers=1/);
        expect(source).toMatch(/--repeat-each/);
        expect(source).toMatch(/project:\s*\[desktop-chromium,\s*touch-chromium\]/);
        expect(source).not.toMatch(/pnpm test:e2e/);
        continue;
      }
      if(path==="c64-source-vs-retarget-audit.yml"){
        // The integrated 23-clip source re-import is expensive and therefore
        // runs only on explicit manual dispatch, not on subphase PR/push commits.
        expect(source).toMatch(/^on:\s*\n  workflow_dispatch:/m);
        expect(source).not.toMatch(/^  push:/m);
        expect(source).not.toMatch(/^  pull_request:/m);
        expect(source).toContain("source-archives/assets/Human Throwing Animations FREE.zip");
        expect(source).toContain("node scripts/bake-c64-kevin.mjs");
        expect(source).toContain("pnpm typecheck");
        expect(source).toContain("pnpm exec playwright install --with-deps chromium");
        expect(source).toContain("pnpm exec playwright test e2e/studio-pose-forensics.spec.ts");
        expect(source).toContain("actions/upload-artifact@v4");
        expect(source).toContain("test \"$(git rev-parse HEAD)\" = \"$GITHUB_SHA\"");
        continue;
      }
      if(path==="chromium-targeted.yml"){
        // Fast targeted review evidence runs automatically on scoped PRs; the
        // full matrix needs manual dispatch or an explicit [chromium-full] marker.
        expect(source).toMatch(/workflow_dispatch:/);
        expect(source).not.toMatch(/^  push:/m);
        expect(source).toMatch(/^  pull_request:/m);
        expect(source).toContain("inputs.full_matrix");
        expect(source).toContain("[chromium-full]");
        expect(source).toContain("POSE_FORENSICS_TARGETS=e2e/chromium-targets.json");
        expect(source).toContain("e2e/studio-pose-forensics.spec.ts");
        expect(source).toContain("actions/upload-artifact@v4");
        expect(source).toContain("test-results/studio-pose-forensics/**/*.jpg");
        const browserSpec=readFileSync(join(dir,"../../e2e/studio-pose-forensics.spec.ts"),"utf8");
        // Compressed JPEG evidence, taken through the blank-stage guard.
        expect(browserSpec).toContain("renderedScreenshot");
        const guard=readFileSync(join(dir,"../../e2e/rendered-canvas.ts"),"utf8");
        expect(guard).toContain('type:"jpeg",quality:options.quality??76');
        expect(browserSpec).toContain("POSE_FORENSICS_TARGETS");
        const targets=JSON.parse(readFileSync(join(dir,"../../e2e/chromium-targets.json"),"utf8"));
        // Stance clips, full-body clips, archery positions or a mix; never empty.
        expect(Array.isArray(targets.clips)).toBe(true);
        expect(targets.clips.length+(targets.fullBodyClips?.length??0)+
          (targets.archeryPositions?.length??0)).toBeGreaterThan(0);
        // Evidence is force-pushed as one replaced latest/ folder, never merged.
        expect(source).toContain("refs/heads/ci/chromium-evidence");
        expect(source).toContain("push -f");
        expect(source).toContain("head.repo.full_name == github.repository");
        expect(source).toContain("test \"$(git rev-parse HEAD)\" = \"$GITHUB_SHA\"");
        continue;
      }
      if(path==="c65-ual-bake.yml"){
        // C6.5 UAL bake: runs only when its inputs change (or by hand), on
        // the exact PR head, publishes to a replaced review branch, and never
        // starts a browser.
        expect(source).toMatch(/workflow_dispatch:/);
        expect(source).not.toMatch(/^  push:/m);
        expect(source).toContain("assets/animations/sources/ual-c65-*.json");
        expect(source).toContain("node scripts/bake-studio-animations.mjs\n");
        expect(source).toContain("--source assets/animations/sources/ual-c65-actions-v1.json");
        expect(source).toContain("refs/heads/ci/c65-ual-bake");
        expect(source).toContain("head.repo.full_name == github.repository");
        expect(source).toContain('test "$(git rev-parse HEAD)" = "$EXPECTED_SHA"');
        expect(source).not.toMatch(/playwright|chromium/i);
        continue;
      }
      if(path==="c65-kevin-bake.yml"){
        // C6.5 Kevin action bake: same shape as the UAL bake, from the FREE
        // pack zips in assets/, to a replaced review branch, never a browser.
        expect(source).toMatch(/workflow_dispatch:/);
        expect(source).not.toMatch(/^  push:/m);
        expect(source).toContain("scripts/bake-c64-kevin.mjs");
        expect(source).toContain("--stage C6.5");
        expect(source).toContain("refs/heads/ci/c65-kevin-bake");
        expect(source).toContain("head.repo.full_name == github.repository");
        expect(source).toContain('test "$(git rev-parse HEAD)" = "$EXPECTED_SHA"');
        expect(source).not.toMatch(/playwright|chromium/i);
        continue;
      }
      if(path==="c65-archery-bake.yml"){
        // C6.5 archery source bake: same shape as the Kevin bake, from the
        // committed source FBX, to a replaced review branch, never a browser.
        expect(source).toMatch(/workflow_dispatch:/);
        expect(source).not.toMatch(/^  push:/m);
        expect(source).toContain("node scripts/bake-c65-archery-source.mjs --write");
        expect(source).toContain("refs/heads/ci/c65-archery-bake");
        expect(source).toContain("head.repo.full_name == github.repository");
        expect(source).toContain('test "$(git rev-parse HEAD)" = "$EXPECTED_SHA"');
        expect(source).not.toMatch(/playwright|chromium/i);
        continue;
      }
      if(path==="c66-mixamo-bake.yml"){
        // C6.6 Mixamo pack bake: same shape as the Kevin bake; the pack zips
        // come from a temporary orphan branch, never the code history.
        expect(source).toMatch(/workflow_dispatch:/);
        expect(source).not.toMatch(/^  push:/m);
        expect(source).toContain("node scripts/bake-c66-mixamo-packs.mjs");
        expect(source).toContain("tmp/mixamo-sources");
        expect(source).toContain("refs/heads/ci/c66-mixamo-bake");
        expect(source).toContain("head.repo.full_name == github.repository");
        expect(source).toContain('test "$(git rev-parse HEAD)" = "$EXPECTED_SHA"');
        expect(source).not.toMatch(/playwright|chromium/i);
        continue;
      }
      if(path==="c64-animation-forensics.yml"){
        // The expensive 23-clip source-skinned review is a manual-only
        // diagnostic, exactly like C6.3 source-backed owner acceptance.
        // Never allow it to run automatically for every PR push.
        expect(source).toMatch(/workflow_dispatch:/);
        expect(source).not.toMatch(/^  pull_request:/m);
        expect(source).not.toMatch(/^  push:/m);
        expect(source).toContain("e2e/studio-pose-forensics.spec.ts");
        expect(source).toContain("actions/upload-artifact@v4");
        expect(source).toContain("test \"$(git rev-parse HEAD)\" = \"$GITHUB_SHA\"");
        continue;
      }
      expect(source, `${path} must not install or execute browsers during subphases`)
        .not.toMatch(/playwright\s+(install|test)|pnpm\s+(test:e2e|exec\s+playwright)|chromium/i);
    }
  });
  it("retires completed C5.5 and C6.3 one-off workflows",()=>{
    for(const retired of ["c64-throwing-grip-chromium.yml","c55-controlled-solver-comparison.yml",
      "c63-kevin-chromium-review.yml","c63-kevin-owner-bake.yml","c63-turn-source-probe.yml"])
      expect(paths,retired).not.toContain(retired);
    // Reusable C6.3 sources remain available through package scripts.
    expect(readFileSync("package.json","utf8")).toContain("animation:bake:kevin");
    expect(existsSync("e2e/studio-animation-c6-3-integrated.spec.ts")).toBe(true);
  });
  it("enforces engine-independent imports without a Unity editor dependency",()=>{
    const command=readFileSync("package.json","utf8");
    const guard=readFileSync("scripts/verify-portable-boundaries.mjs","utf8");
    const verify=readFileSync(join(dir,"ci.yml"),"utf8");
    const acceptance=readFileSync(join(dir,"phase-acceptance.yml"),"utf8");
    expect(command).toContain('"portability:verify"');
    expect(verify).toContain("pnpm portability:verify");
    expect(acceptance).toContain("pnpm portability:verify");
    expect(guard).toContain("packages/combat/src");
    expect(guard).toContain("packages/character-core/src");
    expect(guard).toContain("packages/combat-ai/src");
    expect(guard).toContain("disallowed presentation/editor import");
    expect(command).not.toContain("unity-editor");
  });
  it("retires failed 100STYLE paths without weakening exact-SHA manual Studio review",()=>{
    const abandoned=[
      ".github/workflows/c63-100style-source-acquisition.yml",
      "assets/animations/studio-v1/100style-neutral-manifest.json",
      "assets/animations/studio-v1/100style-neutral-profile.json",
      ...["idle","walk","run"].map(name=>
        "assets/animations/studio-v1/human-100style-neutral-"+name+".clip.json"),
      "scripts/probe-c63-100style.py",
      "scripts/inspect-c63-100style.mjs",
      "scripts/calibrate-c63-100style.mjs",
      "scripts/c63-skinned-pose-evidence.mjs",
      "scripts/c63-skinned-foot-evidence.mjs",
      "tests/character-animation-c6-3-100style.test.ts",
      "e2e/studio-animation-c6-3-100style.spec.ts",
    ];
    for(const path of abandoned)expect(existsSync(path),path).toBe(false);
    const library=readFileSync("apps/web/src/studio/StudioAnimationLibrary.ts","utf8");
    const diagnostic=readFileSync(join(dir,"studio-interaction-diagnostics.yml"),"utf8");
    expect(library).not.toMatch(/100style|EXPERIMENTAL_100STYLE_REVIEW/i);
    expect(diagnostic).not.toMatch(/100style/i);
    expect(diagnostic).toContain("e2e/studio-animation-c6-2.spec.ts");
    expect(diagnostic).toContain("ref: ${{ github.sha }}");
    expect(diagnostic).toContain("--retries=0 --workers=1");
    // Generic BVH and full-orientation math are reusable, not retired.
    expect(existsSync("packages/character-core/src/bvh.ts")).toBe(true);
    expect(existsSync("packages/character-core/src/retargeting.ts")).toBe(true);
  });
  it("reuses only pinned MakeHuman assets across gated acceptance jobs",()=>{
    const verify=readFileSync(join(dir,"ci.yml"),"utf8");
    const acceptance=readFileSync(join(dir,"phase-acceptance.yml"),"utf8");
    expect(verify.split("uses: actions/cache@v4")).toHaveLength(2);
    expect(acceptance.split("uses: actions/cache@v4")).toHaveLength(3);
    for(const source of [verify,acceptance]){
      expect(source).toContain("assets/cache/makehuman-body-v1.json");
      expect(source).toContain("scripts/fetch-pinned-source.mjs");
      expect(source).toMatch(/pnpm test/);
      expect(source).toMatch(/pnpm build/);
    }
  });
  it("does not schedule retired historical branch pruning or redundant source benchmarks",()=>{
    expect(paths).not.toContain("retire-verified-branches.yml");
    expect(paths).not.toContain("studio-source-classification-compare.yml");
    // Source-study one-shot runners are retired; reusable scripts and evidence remain.
    expect(paths).not.toContain("c52-blender-reference.yml");
    expect(paths).not.toContain("c54-makehuman-source.yml");
    // Source contact benchmarks are preserved and can run via the existing
    // bench:studio script without duplicate PR-triggered baseline checkouts.
    const manifest=readFileSync("package.json","utf8");
    expect(manifest).toContain("bench:studio");
    expect(readFileSync(join(dir,"studio-solver-benchmark.yml"),"utf8"))
      .toMatch(/workflow_dispatch:/);
  });
  it("uses committed and frozen pnpm dependency resolutions in all workflows",()=>{
    const manifest=readFileSync("package.json","utf8");
    const lock=readFileSync("pnpm-lock.yaml","utf8");
    expect(manifest).toContain('"packageManager": "pnpm@10.20.0"');
    expect(lock).toMatch(/^lockfileVersion: '9\.0'/);
    expect(lock).toContain("importers:");
    expect(lock).toContain("packages:");
    for(const path of paths){
      const source=readFileSync(join(dir,path),"utf8");
      if(source.includes("pnpm install")){
        expect(source,`${path} must use committed resolutions`).toContain("pnpm install --frozen-lockfile");
        expect(source).not.toContain("pnpm install --no-frozen-lockfile");
      }
    }
  });
  // The owner enabled verified Lab drafts. Direct pushes and PR events must
  // still never run the privileged deployment workflow.
  it("deploys a verified draft on trusted Verify completion or manual dispatch",()=>{
    const ci=readFileSync(join(dir,"ci.yml"),"utf8");
    const preview=readFileSync(join(dir,"netlify-development-preview.yml"),"utf8");
    expect(ci).toContain("pnpm build");
    expect(ci).toContain("node scripts/verify-build-identity.mjs");
    expect(ci).toContain("verify-static-release.mjs");
    expect(ci).toContain("trilok-static-");
    expect(ci).toContain("actions/upload-artifact@v4");
    expect(preview).toMatch(/^  workflow_dispatch:/m);
    expect(preview).toMatch(/^  workflow_run:\s+workflows: \[Verify\]\s+types: \[completed\]/m);
    expect(preview).toContain("branches: [feat/c6-6-lab-integration, main]");
    expect(preview).toContain("github.event.workflow_run.conclusion == 'success'");
    expect(preview).toContain("github.event.workflow_run.head_repository.full_name == github.repository");
    expect(preview).toContain("github.event.workflow_run.path == '.github/workflows/ci.yml'");
    expect(preview).toContain("github.event.workflow_run.head_sha == github.sha");
    expect(preview).toContain("ref: ${{ github.sha }}");
    expect(preview).not.toContain("ref: ${{ github.event.workflow_run.head_sha }}");
    expect(preview).not.toMatch(/^  push:/m);
    expect(preview).not.toMatch(/^  pull_request:/m);
    expect(preview).toContain("if: github.ref == 'refs/heads/main'");
    expect(preview).toContain("environment: trilok-netlify-preview");
    expect(preview).toContain("PREVIEW_PR_NUMBER: ${{ inputs.pull_request }}");
    expect(preview).toContain("scripts/resolve-netlify-preview.mjs");
    expect(preview).toContain("actions/workflows/ci.yml/runs?event=pull_request");
    expect(preview).toContain("APPROVED_PR_NUMBER");
    expect(preview).toContain('latest" != "$APPROVED_SOURCE_SHA"');
    expect(preview).not.toContain("inputs.source_sha");
    expect(preview).not.toContain("inputs.verify_run_id");
    expect(preview).toContain("trilok-static-$APPROVED_CHECKOUT_SHA");
    expect(preview).toContain("APPROVED_SOURCE_SHA");
    expect(preview).toContain("APPROVED_CHECKOUT_SHA");
    const uploader=readFileSync("scripts/deploy-netlify-static.sh","utf8");
    expect(preview).toContain("scripts/deploy-netlify-static.sh");
    expect(uploader).toContain("--no-build");
    expect(uploader).toContain("netlify-cli@27.10.1");
    expect(uploader).toContain("cd \"$cli_workdir\"");
    expect(uploader).toContain("--timeout 180 --json");
    expect(uploader).toContain("timeout --signal=TERM --kill-after=10s 300s");
    expect(uploader).not.toContain("--filter");
    expect(uploader).not.toContain("--prod");
    expect(preview).toContain("verify-static-release.mjs");
    expect(preview).toContain("scripts/verify-netlify-preview.mjs");
    const verifier=readFileSync("scripts/verify-netlify-preview.mjs","utf8");
    expect(verifier).toContain("https://api.netlify.com/api/v1/deploys/");
    expect(verifier).toContain("deploy.site_id !== siteId");
    expect(verifier).toContain("deploy.state !== \"ready\"");
    expect(verifier).toContain("identity.commitSha !== expectedSha");
    expect(verifier).toContain("private-api-ready");
    expect(verifier).not.toContain("NETLIFY_SITE_PROTECTION_BYPASS");
    expect(preview).not.toMatch(/--prod(?:\\s|$)/m);
    expect(preview).not.toContain("wrangler deploy");
    expect(preview).not.toContain("pnpm build");
  });
  it("keeps fast Verify on PRs and main without browser setup",()=>{
    const ci=readFileSync(join(dir,"ci.yml"),"utf8");
    expect(ci).toMatch(/pull_request:/);
    expect(ci).toMatch(/branches:\s*\[main\]/);
    expect(ci).toMatch(/pnpm typecheck/);
    expect(ci).toMatch(/pnpm test/);
    expect(ci).toMatch(/pnpm build/);
    expect(ci).not.toMatch(/playwright|chromium/i);
  });
});
