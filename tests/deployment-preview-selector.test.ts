import {afterEach,describe,expect,it} from "vitest";
import { selectLabPreview } from "../scripts/select-lab-preview.mjs";
import { selectPreviewPr } from "../scripts/select-netlify-preview-pr.mjs";
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {spawnSync} from "node:child_process";

const script=resolve("scripts/resolve-netlify-preview.mjs");
const repository="Tejasdmanjeshwar/Trilok";
const sha="a".repeat(40);
const branch="feat/example-preview";
const dirs:string[]=[];
function runSelector(options:{
  head?:string,prNumber?:number,prState?:string,fork?:boolean,
  runs?:Record<string,unknown>[],branch?:string,trigger?:Record<string,unknown>,
}={}){
  const dir=mkdtempSync(join(tmpdir(),"trilok-preview-selector-")); dirs.push(dir);
  const number=options.prNumber??112;
  const head=options.head??sha;
  const ref=options.branch??branch;
  const pr={
    number,state:options.prState??"open",
    head:{sha:head,ref,repo:{full_name:options.fork?"another/repo":repository}},
    base:{ref:"main",sha:"c".repeat(40),repo:{full_name:repository}},
  };
  const valid={
    id:345,run_number:11,name:"Verify",workflow_id:777,
    status:"completed",conclusion:"success",event:"pull_request",
    repository:{full_name:repository},head_sha:head,head_branch:ref,
    pull_requests:[{number}],
  };
  const paths = [join(dir,"pr.json"),join(dir,"workflow.txt"),join(dir,"runs.json"),join(dir,"open-prs.json")] as const;
  writeFileSync(paths[0],JSON.stringify(pr));
  writeFileSync(paths[1],"777");
  writeFileSync(paths[2],JSON.stringify({workflow_runs:options.runs??[valid]}));
  writeFileSync(paths[3],JSON.stringify([pr]));
  const envPath=join(dir,"env"),eventPath=join(dir,"event.json");
  writeFileSync(eventPath,JSON.stringify({workflow_run:options.trigger}));
  const result=spawnSync(process.execPath,[script,...paths],{
    encoding:"utf8",timeout:5000,
    env:{...process.env,PREVIEW_PR_NUMBER:String(number),
      GITHUB_REPOSITORY:repository,GITHUB_ENV:envPath,
      GITHUB_EVENT_NAME:options.trigger?"workflow_run":"workflow_dispatch",GITHUB_EVENT_PATH:eventPath},
  });
  return {...result, output:result.status===0?readFileSync(envPath,"utf8"):""};
}
afterEach(()=>{for(const path of dirs.splice(0))rmSync(path,{recursive:true,force:true});});
describe("Netlify latest-verified PR auto-selection",()=>{
  it("resolves current PR SHA and successful Verify run without user hashes or run IDs",()=>{
    const result=runSelector();
    expect(result.status).toBe(0);
    expect(result.output).toContain("APPROVED_SOURCE_SHA="+sha+"\n");
    expect(result.output).toContain("APPROVED_VERIFY_RUN=345\n");
    expect(result.output).toContain("APPROVED_PR_NUMBER=112\n");
  });
  it("refuses a previous passing run after PR head moves",()=>{
    const old="b".repeat(40);
    const result=runSelector({runs:[{id:345,run_number:10,name:"Verify",workflow_id:777,
      status:"completed",conclusion:"success",event:"pull_request",
      repository:{full_name:repository},head_sha:old,head_branch:branch,
      pull_requests:[{number:112}]}]});
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("no successful exact-SHA Verify run");
  });
  it("refuses forked or closed PRs",()=>{
    expect(runSelector({fork:true}).status).not.toBe(0);
    expect(runSelector({prState:"closed"}).status).not.toBe(0);
  });
  it("rejects unrelated or unsuccessful Verify runs",()=>{
    expect(runSelector({runs:[{id:345,run_number:11,name:"Verify",workflow_id:778,
      status:"completed",conclusion:"success",event:"pull_request",
      repository:{full_name:repository},head_sha:sha,head_branch:branch,
      pull_requests:[{number:112}]}]}).status).not.toBe(0);
    expect(runSelector({runs:[]}).status).not.toBe(0);
  });
  it("selects the latest successful Verify for a matching current PR head",()=>{
    const matching=(id:number,sequence:number)=>({
      id,run_number:sequence,name:"Verify",workflow_id:777,
      status:"completed",conclusion:"success",event:"pull_request",
      repository:{full_name:repository},head_sha:sha,head_branch:branch,
      pull_requests:[{number:112}],
    });
    const result=runSelector({runs:[matching(201,7),matching(302,10),matching(102,5)]});
    expect(result.status).toBe(0);
    expect(result.output).toContain("APPROVED_VERIFY_RUN=302\n");
  });
});

describe("Netlify automatic preview PR discovery",()=>{
  const makePr=(number:number, updatedAt:string, overrides:Record<string,unknown>={})=>({
    number,state:"open",updated_at:updatedAt,
    base:{ref:"main",repo:{full_name:repository}},
    head:{sha:sha,ref:"feat/example-"+number,repo:{full_name:repository}},
    ...overrides,
  });
  const recent="2026-11-19T13:46:33Z";
  const older="2026-11-15T17:23:11Z";
  it("automatically selects C6.3 #118 over an old, inactive draft",()=>{
    expect(selectPreviewPr([[makePr(118,recent),makePr(85,older)]],{
      repository,
    })).toBe(118);
  });
  it("does not silently pick a PR when two were updated within a day",()=>{
    expect(()=>selectPreviewPr([makePr(118,recent),
      makePr(119,"2026-11-19T12:46:33Z")],{repository})).toThrow(/Multiple recently active PRs/);
  });
  it("accepts an explicit override, even when active candidates are ambiguous",()=>{
    expect(selectPreviewPr([], {repository,requested:"119"})).toBe(119);
    expect(selectPreviewPr([], {repository,requested:" 118 "})).toBe(118);
    expect(()=>selectPreviewPr([], {repository,requested:"0"})).toThrow(/positive integer/);
    expect(()=>selectPreviewPr([], {repository,requested:"1; rm -rf ."})).toThrow(/positive integer/);
  });
  it("filters closed, forked and non-main PRs, including across pages",()=>{
    expect(selectPreviewPr([
      [makePr(150,"2026-11-20T00:00:00Z",{state:"closed"})],
      [makePr(151,"2026-11-20T00:00:00Z",{
        head:{sha,ref:"foreign",repo:{full_name:"untrusted/repo"}},
      }),makePr(152,"2026-11-20T00:00:00Z",{
        base:{ref:"other",repo:{full_name:repository}},
      }),makePr(118,recent)],
    ],{repository})).toBe(118);
  });
  it("fails closed on zero valid PRs, duplicate listings or bad JSON shape",()=>{
    expect(()=>selectPreviewPr([], {repository})).toThrow(/No open/);
    expect(()=>selectPreviewPr([[makePr(118,recent)],[makePr(118,recent)]],{
      repository,
    })).toThrow(/Duplicate/);
    expect(()=>selectPreviewPr({items:[]}, {repository})).toThrow(/listing is missing/);
    expect(()=>selectPreviewPr([{}], {repository})).toThrow(/No open/);
  });
  // Automatic drafts use successful Verify completions. The manual selector
  // still supports stacked PRs and never receives an automatic fallback.
  it("keeps both preview paths on main and separates manual selection",()=>{
    const source=readFileSync(resolve(".github/workflows/netlify-development-preview.yml"),"utf8");
    expect(source).toContain('default: ""');
    expect(source).toContain('if [[ "$GITHUB_EVENT_NAME" == "workflow_run" ]]; then');
    expect(source).toContain('PREVIEW_PR_NUMBER="$(node scripts/select-lab-preview.mjs');
    expect(source).toContain('required: false');
    expect(source).toContain('scripts/select-netlify-preview-pr.mjs');
    expect(source).toContain('gh api --paginate --slurp');
    expect(source).toContain('PREVIEW_PR_NUMBER="$(node scripts/select-netlify-preview-pr.mjs');
    expect(source).toContain("if: github.ref == 'refs/heads/main'");
    expect(source).not.toMatch(/^  push:/m);
    expect(source).not.toMatch(/^  pull_request:/m);
  });
});

describe("automatic Lab draft after Verify",()=>{
  const lab="feat/c6-6-lab-integration";
  const repo={full_name:repository};
  const mainSha="b".repeat(40);
  const pr={number:163,state:"open",base:{ref:"main",repo,sha:mainSha},head:{ref:lab,repo,sha}};
  const run={name:"Verify",workflow_id:777,path:".github/workflows/ci.yml",event:"pull_request",
    repository:repo,head_repository:repo,head_branch:lab,head_sha:sha,pull_requests:[{number:163}],
    status:"completed",conclusion:"success",id:345};
  const select=(over:Record<string,unknown>={},pages=[[pr]])=>
    selectLabPreview(pages,{...run,...over},repository,mainSha);
  it("selects only the verified Lab PR across pages",()=>{
    expect(select({},[[{...pr,number:999,head:{...pr.head,ref:"unrelated"}}],[pr]])).toBe(163);
    expect(runSelector({prNumber:163,branch:lab,trigger:run}).output).toContain("APPROVED_VERIFY_RUN=345");
  });
  it("rejects failed, foreign, stale, unrelated or unlinked completions",()=>{
    for(const over of [{status:"in_progress"},{conclusion:"failure"},{conclusion:"cancelled"},
      {head_repository:{full_name:"fork/game"}},{repository:{full_name:"fork/game"}},
      {path:".github/workflows/unrelated.yml"},{name:"Build"},{head_branch:"unrelated"},
      {head_sha:mainSha},{pull_requests:[]},{pull_requests:[{number:7}]}]){
      expect(()=>select(over)).toThrow();
    }
  });
  it("rejects ambiguous, closed or forked PRs and never substitutes another branch",()=>{
    for(const pages of [[],[[pr,pr]],[[{...pr,state:"closed"}]],
      [[{...pr,head:{...pr.head,repo:{full_name:"fork/game"}}}]],
      [[{...pr,base:{...pr.base,ref:"other"}}]]]){
      expect(()=>select({},pages)).toThrow();
    }
  });
  it("only picks up an existing verified Lab build on an explicit current main request",()=>{
    const push={event:"push",head_branch:"main",head_sha:mainSha,head_commit:{message:"ci: enable [preview-lab]"}};
    expect(select(push)).toBe(163);
    expect(()=>select({...push,head_commit:{message:"ordinary change"}})).toThrow();
    expect(()=>select({...push,head_sha:sha})).toThrow();
    expect(()=>select({...push,head_branch:lab})).toThrow();
    expect(runSelector({prNumber:163,branch:lab,trigger:{...run,...push},runs:[]}).status).not.toBe(0);
  });
  it("fails if a different run, SHA or workflow is resolved after selection",()=>{
    for(const over of [{id:346},{head_sha:mainSha},{workflow_id:778}]){
      const result=runSelector({prNumber:163,branch:lab,trigger:{...run,...over}});
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("Verify event no longer matches");
      expect(result.output).toBe("");
    }
  });
});
