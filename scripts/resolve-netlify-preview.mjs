#!/usr/bin/env node
import { appendFileSync, readFileSync } from "node:fs";
import { resolvePreviewStack } from "./lib/netlify-preview-stack.mjs";

const [prPath, workflowIdPath, runsPath, openPrsPath] = process.argv.slice(2);
if (!prPath || !workflowIdPath || !runsPath || !openPrsPath) throw Error("Expected PR, Verify workflow ID, run-list and open-PR JSON paths");
const repo = process.env.GITHUB_REPOSITORY ?? "";
const requested = Number(process.env.PREVIEW_PR_NUMBER);
if (!/^[^/\s]+\/[^/\s]+$/.test(repo) || !Number.isSafeInteger(requested) || requested < 1 || String(requested) !== process.env.PREVIEW_PR_NUMBER) throw Error("A valid repository and positive PR number are required");
const pr = JSON.parse(readFileSync(prPath, "utf8"));
const workflowId = Number(readFileSync(workflowIdPath, "utf8").trim());
const response = JSON.parse(readFileSync(runsPath, "utf8"));
const stack = resolvePreviewStack(pr, JSON.parse(readFileSync(openPrsPath, "utf8")), repo);
if (pr.number !== requested || !Number.isSafeInteger(workflowId) || workflowId < 1 || !Array.isArray(response.workflow_runs)) throw Error("Invalid selected PR or Verify workflow listing");
const matching = response.workflow_runs.filter(run =>
  run.workflow_id === workflowId && run.name === "Verify" && run.status === "completed" &&
  run.conclusion === "success" && run.event === "pull_request" && run.repository?.full_name === repo &&
  run.head_sha === pr.head.sha && run.head_branch === pr.head.ref &&
  Array.isArray(run.pull_requests) && run.pull_requests.some(ref => ref.number === requested));
matching.sort((a,b) => Number(b.run_number) - Number(a.run_number));
const chosen = matching[0];
if (!chosen || !Number.isSafeInteger(chosen.id) || chosen.id < 1) throw Error("Latest PR head has no successful exact-SHA Verify run; do not deploy a stale artifact");
// Re-check after selection. A newer run or a PR update cannot silently
// substitute another artifact for the one which triggered this deployment.
if (process.env.GITHUB_EVENT_NAME === "workflow_run") {
  const {workflow_run: trigger} = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  if (trigger.workflow_id !== workflowId ||
      (trigger.event === "pull_request" && (trigger.id !== chosen.id || trigger.head_sha !== pr.head.sha))) {
    throw Error("Verify event no longer matches the selected run");
  }
}
const variables = {APPROVED_PR_NUMBER:String(requested),APPROVED_SOURCE_SHA:pr.head.sha,APPROVED_VERIFY_RUN:String(chosen.id),APPROVED_STACK_FINGERPRINT:stack.fingerprint};
if (process.env.GITHUB_ENV) appendFileSync(process.env.GITHUB_ENV,Object.entries(variables).map(([key,value])=>key+"="+value+"\n").join(""));
console.log(JSON.stringify({pr:requested,sourceSha:pr.head.sha,verifyRun:chosen.id,stack:stack.chain.map(item=>item.number),stackFingerprint:stack.fingerprint}));
