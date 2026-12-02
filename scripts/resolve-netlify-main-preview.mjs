#!/usr/bin/env node
// Preview the current main head (input pull_request = "main"): use the
// successful push-event Verify run of exactly that main commit. For changes
// merged straight to main, which have no PR Verify run to deploy.
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function resolveMainPreview(response, workflowId, mainSha, repository) {
  if (!/^[^/\s]+\/[^/\s]+$/.test(repository ?? "")) throw Error("A valid repository is required");
  if (!/^[0-9a-f]{40}$/.test(mainSha ?? "")) throw Error("Main has no valid head SHA");
  if (!Number.isSafeInteger(workflowId) || workflowId < 1 || !Array.isArray(response?.workflow_runs))
    throw Error("Invalid Verify workflow listing");
  const matching = response.workflow_runs.filter(run =>
    run.workflow_id === workflowId && run.name === "Verify" && run.status === "completed" &&
    run.conclusion === "success" && run.event === "push" && run.head_branch === "main" &&
    run.repository?.full_name === repository && run.head_sha === mainSha);
  matching.sort((a, b) => Number(b.run_number) - Number(a.run_number));
  const chosen = matching[0];
  if (!chosen || !Number.isSafeInteger(chosen.id) || chosen.id < 1)
    throw Error("Main head has no successful exact-SHA Verify run; do not deploy a stale artifact");
  return { APPROVED_PR_NUMBER: "main", APPROVED_SOURCE_SHA: mainSha, APPROVED_VERIFY_RUN: String(chosen.id) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [workflowIdPath, runsPath, mainShaPath] = process.argv.slice(2);
  if (!workflowIdPath || !runsPath || !mainShaPath) throw Error("Expected Verify workflow ID, run-list and main SHA paths");
  const variables = resolveMainPreview(
    JSON.parse(readFileSync(runsPath, "utf8")),
    Number(readFileSync(workflowIdPath, "utf8").trim()),
    readFileSync(mainShaPath, "utf8").trim(),
    process.env.GITHUB_REPOSITORY);
  if (process.env.GITHUB_ENV)
    appendFileSync(process.env.GITHUB_ENV, Object.entries(variables).map(([k, v]) => k + "=" + v + "\n").join(""));
  console.log(JSON.stringify(variables));
}
