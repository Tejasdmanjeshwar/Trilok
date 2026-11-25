import {describe,expect,it} from "vitest";
import {resolvePreviewStack} from "../scripts/lib/netlify-preview-stack.mjs";

const repo="owner/game";
const sha=n=>String(n).padStart(40,"0");
const pr=(number,head,headSha,base,baseSha)=>({
  number,state:"open",head:{ref:head,sha:headSha,repo:{full_name:repo}},
  base:{ref:base,sha:baseSha,repo:{full_name:repo}},
});
const p139=pr(139,"feature-a",sha(139),"main",sha(1));
const p140=pr(140,"feature-b",sha(140),"feature-a",sha(139));
const p141=pr(141,"feature-c",sha(141),"feature-b",sha(140));

describe("Netlify stacked PR preview resolver",()=>{
  it("accepts a fresh same-repository stack terminating at main",()=>{
    const result=resolvePreviewStack(p141,[[p139,p140,p141]],repo);
    expect(result.chain.map(item=>item.number)).toEqual([141,140,139]);
    expect(result.rootPrNumber).toBe(139);
    expect(result.fingerprint).toMatch(/^[a-f0-9]{64}$/);
  });
  it("rejects a stale child base SHA",()=>{
    const stale={...p141,base:{...p141.base,sha:sha(999)}};
    expect(()=>resolvePreviewStack(stale,[[p139,p140,p141]],repo)).toThrow(/snapshot|stale/i);
  });
  it("rejects a forked parent",()=>{
    const forked={...p140,head:{...p140.head,repo:{full_name:"someone/fork"}}};
    expect(()=>resolvePreviewStack(p141,[[p139,forked,p141]],repo)).toThrow(/exactly one|same-repository/i);
  });
  it("rejects ambiguous parent branches",()=>{
    const duplicate=pr(142,"feature-b",sha(142),"main",sha(1));
    expect(()=>resolvePreviewStack(p141,[[p139,p140,p141,duplicate]],repo)).toThrow(/exactly one/i);
  });
  it("rejects a chain without an open parent",()=>{
    const child={...p141,base:{...p141.base,ref:"missing-parent",sha:sha(140)}};
    expect(()=>resolvePreviewStack(child,[[p139,p140,child]],repo)).toThrow(/exactly one/i);
  });
  it("rejects duplicate paginated PR records",()=>{
    expect(()=>resolvePreviewStack(p141,[[p139,p140,p141],[p141]],repo)).toThrow(/duplicate/i);
  });
});
