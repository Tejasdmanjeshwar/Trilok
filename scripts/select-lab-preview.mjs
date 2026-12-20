import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";

const branch = "feat/c6-6-lab-integration";

/** Automatic previews must never fall back to the most recently active PR. */
export function selectLabPreview(pages, run, repository, mainSha) {
  if (!repository || run?.name !== "Verify" || run.path !== ".github/workflows/ci.yml" ||
      run.status !== "completed" || run.conclusion !== "success" ||
      run.head_repository?.full_name !== repository || run.repository?.full_name !== repository ||
      !Number.isSafeInteger(run.id) || run.id <= 0) {
    throw Error("Expected a successful same-repository Verify event");
  }
  const matches = pages.flat().filter(pr =>
    pr.state === "open" && pr.head?.repo?.full_name === repository && pr.head.ref === branch &&
    pr.base?.repo?.full_name === repository && pr.base.ref === "main");
  const pr = matches[0];
  if (matches.length !== 1 || !Number.isSafeInteger(pr.number) || pr.number < 1 ||
      !/^[a-f0-9]{40}$/.test(pr.head.sha)) throw Error("Expected exactly one open Lab PR");

  if (run.event === "pull_request") {
    if (run.head_branch !== branch || run.head_sha !== pr.head.sha ||
        !run.pull_requests?.some(ref => ref.number === pr.number)) {
      throw Error("Verify event does not match the current Lab PR");
    }
  } else if (run.event !== "push" || run.head_branch !== "main" || run.head_sha !== mainSha ||
             !run.head_commit?.message?.includes("[preview-lab]")) {
    throw Error("Only an explicit verified main request can pick up an earlier Lab build");
  }
  return pr.number;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = path => JSON.parse(readFileSync(path, "utf8"));
  console.log(selectLabPreview(read(process.argv[2]), read(process.env.GITHUB_EVENT_PATH).workflow_run,
    process.env.GITHUB_REPOSITORY, process.env.GITHUB_SHA));
}
