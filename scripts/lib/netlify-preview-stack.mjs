import { createHash } from "node:crypto";

const SHA = /^[0-9a-f]{40}$/;
const MAX_STACK_DEPTH = 20;

function flattenPages(input) {
  if (!Array.isArray(input)) throw Error("Open PR listing is missing or malformed");
  const pages = input.every(Array.isArray) ? input : [input];
  if (!pages.every(Array.isArray)) throw Error("Open PR listing pages are malformed");
  return pages.flat();
}

function assertRepositoryPr(pr, repository) {
  if (!pr || pr.state !== "open" ||
      !Number.isSafeInteger(pr.number) || pr.number < 1 ||
      pr.head?.repo?.full_name !== repository ||
      pr.base?.repo?.full_name !== repository ||
      typeof pr.head?.ref !== "string" || !pr.head.ref ||
      typeof pr.base?.ref !== "string" || !pr.base.ref ||
      !SHA.test(pr.head?.sha ?? "") || !SHA.test(pr.base?.sha ?? "")) {
    throw Error("Every preview stack PR must be open, same-repository, and have exact head/base SHAs");
  }
}

export function resolvePreviewStack(selectedPr, openPrPages, repository) {
  if (typeof repository !== "string" || !/^[^/\s]+\/[^/\s]+$/.test(repository)) {
    throw Error("Expected a valid owner/repository name");
  }
  const all = flattenPages(openPrPages);
  const seenNumbers = new Set();
  for (const pr of all) {
    if (!pr || !Number.isSafeInteger(pr.number)) continue;
    if (seenNumbers.has(pr.number)) throw Error("Duplicate PR records in paginated GitHub response");
    seenNumbers.add(pr.number);
  }
  const selectedListed = all.find(pr => pr?.number === selectedPr?.number);
  if (!selectedListed || selectedListed.head?.sha !== selectedPr.head?.sha ||
      selectedListed.head?.ref !== selectedPr.head?.ref ||
      selectedListed.base?.ref !== selectedPr.base?.ref ||
      selectedListed.base?.sha !== selectedPr.base?.sha) {
    throw Error("Selected PR is missing or changed in the open-PR snapshot");
  }

  const chain = [];
  const visited = new Set();
  let current = selectedPr;
  while (true) {
    assertRepositoryPr(current, repository);
    if (visited.has(current.number)) throw Error("Cycle detected in stacked preview PR chain");
    visited.add(current.number);
    chain.push(current);
    if (chain.length > MAX_STACK_DEPTH) throw Error("Preview PR stack exceeds the safe depth limit");
    if (current.base.ref === "main") break;

    const parents = all.filter(candidate =>
      candidate?.state === "open" &&
      candidate.head?.ref === current.base.ref &&
      candidate.head?.repo?.full_name === repository &&
      candidate.base?.repo?.full_name === repository);
    if (parents.length !== 1) {
      throw Error("Expected exactly one open same-repository parent PR for branch " + current.base.ref);
    }
    const parent = parents[0];
    assertRepositoryPr(parent, repository);
    if (parent.head.sha !== current.base.sha) {
      throw Error("Stack is stale: PR #" + current.number + " base SHA does not match parent PR #" + parent.number);
    }
    current = parent;
  }

  const fingerprintPayload = chain.map(pr => ({
    number: pr.number, headRef: pr.head.ref, headSha: pr.head.sha,
    baseRef: pr.base.ref, baseSha: pr.base.sha,
  }));
  const fingerprint = createHash("sha256").update(JSON.stringify(fingerprintPayload)).digest("hex");
  return { chain, fingerprint, rootPrNumber: chain.at(-1).number };
}
