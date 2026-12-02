import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {resolveMainPreview} from "../scripts/resolve-netlify-main-preview.mjs";

const repository="Tejasdmanjeshwar/Trilok";
const sha="b".repeat(40);
const run=(over:Record<string,unknown>={})=>({id:7,run_number:3,workflow_id:11,name:"Verify",status:"completed",
  conclusion:"success",event:"push",head_branch:"main",head_sha:sha,repository:{full_name:repository},...over});

describe("Netlify preview of the main head",()=>{
  it("picks the latest successful push Verify run of exactly the main head",()=>{
    const got=resolveMainPreview({workflow_runs:[run(),run({id:9,run_number:4})]},11,sha,repository);
    expect(got).toEqual({APPROVED_PR_NUMBER:"main",APPROVED_SOURCE_SHA:sha,APPROVED_VERIFY_RUN:"9"});
  });
  it("refuses runs that aren't a passing main push Verify of that exact commit",()=>{
    for(const over of [{conclusion:"failure"},{status:"in_progress"},{event:"pull_request"},{head_branch:"feat/x"},
      {head_sha:"c".repeat(40)},{workflow_id:12},{name:"Other"},{repository:{full_name:"someone/fork"}}])
      expect(()=>resolveMainPreview({workflow_runs:[run(over)]},11,sha,repository)).toThrow(/no successful exact-SHA/);
    expect(()=>resolveMainPreview({workflow_runs:[run()]},11,"main",repository)).toThrow(/valid head SHA/);
    expect(()=>resolveMainPreview({},11,sha,repository)).toThrow(/Invalid/);
  });
  it("is wired into the manual workflow behind an explicit main input, with a moved-main check",()=>{
    const source=readFileSync(resolve(".github/workflows/netlify-development-preview.yml"),"utf8");
    expect(source).toContain('if [[ "$PREVIEW_PR_NUMBER" == "main" ]]; then');
    expect(source).toContain("scripts/resolve-netlify-main-preview.mjs");
    expect(source).toContain("runs?event=push&branch=main&head_sha=");
    expect(source).toContain("main moved since Verify resolution");
  });
});
