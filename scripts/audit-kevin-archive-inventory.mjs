#!/usr/bin/env node
/**
 * Phase A: integrity-pinned inventory of the five private Kevin animation ZIPs.
 *
 * This deliberately does NOT claim retarget or visual fidelity. It validates
 * archive identity, ZIP CRCs, FBX headers, path/sex/version coverage, model
 * variants and byte-identical duplicate groups before the full source evaluator
 * consumes the private inputs.
 *
 * node scripts/audit-kevin-archive-inventory.mjs \
 *   --archer /private/Human-Archer.zip --basic /private/Human-Basic.zip \
 *   --melee /private/Human-Melee.zip --spellcasting /private/Human-Spellcasting.zip \
 *   --throwing /private/Human-Throwing.zip --report /private/inventory.json
 */
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PACKS = Object.freeze({
  archer: {
    label: "Archer",
    archiveSha256: "87565026f3a3b0aa8aeaadbcc155533ee58d927f5c443a6b2a11f396a461c904",
    animationPaths: 134,
    male: 67, female: 67, other: 8,
    versions: { "7300": 136, "7700": 6 },
  },
  basic: {
    label: "Basic Motions",
    archiveSha256: "063d5e1822f85549d14035ef342b1feae45bac37962499a8b478c7eb997200cd",
    animationPaths: 116,
    male: 58, female: 58, other: 4,
    versions: { "7300": 0, "7700": 120 },
  },
  melee: {
    label: "Melee",
    archiveSha256: "bcd47d323e40419d4dda188d51bd5d91021e6ca42d8dc0c30f1e5053401244f5",
    animationPaths: 80,
    male: 40, female: 40, other: 22,
    versions: { "7300": 0, "7700": 102 },
  },
  spellcasting: {
    label: "Spellcasting",
    archiveSha256: "974918920b0276f94e0c750fde5aeb8ea2aca2e2051a77f553289f85d8770a95",
    animationPaths: 84,
    male: 42, female: 42, other: 18,
    versions: { "7300": 90, "7700": 12 },
  },
  throwing: {
    label: "Throwing",
    archiveSha256: "0d04fca026bd870c0348566e8c3e17208ab0de1593e38c5bf337e2598857f1cf",
    animationPaths: 100,
    male: 50, female: 50, other: 10,
    versions: { "7300": 103, "7700": 7 },
  },
});

const PYTHON_INVENTORY = String.raw`
import hashlib, json, sys, zipfile
archive = sys.argv[1]
with zipfile.ZipFile(archive) as z:
    corrupt = z.testzip()
    if corrupt:
        raise SystemExit("ZIP CRC failure: " + corrupt)
    rows = []
    for name in sorted(z.namelist()):
        if not name.lower().endswith(".fbx"):
            continue
        data = z.read(name)
        if len(data) < 27 or data[:18] != b"Kaydara FBX Binary":
            raise SystemExit("Not a binary FBX: " + name)
        version = int.from_bytes(data[23:27], "little")
        rows.append({
            "path": name,
            "sha256": hashlib.sha256(data).hexdigest(),
            "version": version,
            "sizeBytes": len(data),
        })
print(json.dumps(rows, separators=(",", ":")))
`;

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function parseFlags(argv) {
  const values = new Map();
  for (let i = 2; i < argv.length; i++) {
    const key = argv[i];
    if (!key.startsWith("--") || !argv[i + 1] || argv[i + 1].startsWith("--"))
      throw new Error("Expected --flag value; invalid argument " + key);
    if (values.has(key)) throw new Error("Duplicate argument " + key);
    values.set(key, argv[++i]);
  }
  return values;
}

function normalizeArchivePath(path) {
  if (path.startsWith("Animations/") || path.startsWith("Models/")) return path;
  for (const marker of ["/Animations/", "/Models/"]) {
    const index = path.indexOf(marker);
    if (index >= 0) return path.slice(index + 1);
  }
  return path;
}

function classifyPath(path) {
  const normalized = normalizeArchivePath(path);
  if (normalized.startsWith("Animations/Male/")) return "male";
  if (normalized.startsWith("Animations/Female/")) return "female";
  if (normalized.startsWith("Animations/")) return "other";
  if (normalized.startsWith("Models/")) return "model-or-prop";
  return "other";
}

/** Pure summarizer exported for regression tests. Keeps every source path. */
export function summarizeKevinArchiveInventory(packRecords) {
  const files = [];
  for (const pack of packRecords) {
    for (const file of pack.files) {
      files.push({
        pack: pack.key,
        path: file.path,
        sha256: file.sha256,
        version: file.version,
        sizeBytes: file.sizeBytes,
        kind: classifyPath(file.path),
      });
    }
  }
  // Every FBX path participates in generation/path accounting, including
  // source models and prop/weapon meshes. Male/female uniqueness remains
  // scoped to the corresponding animation directories.
  const byHash = new Map();
  for (const file of files) {
    const group = byHash.get(file.sha256) ?? [];
    group.push({ pack: file.pack, path: file.path, kind: file.kind });
    byHash.set(file.sha256, group);
  }
  const duplicates = [...byHash.entries()]
    .filter(([, paths]) => paths.length > 1)
    .map(([sha256, paths]) => ({ sha256, pathCount: paths.length, paths }))
    .sort((a, b) => a.sha256.localeCompare(b.sha256));
  const count = predicate => files.filter(predicate).length;
  const unique = kind => new Set(files
    .filter(file => file.kind === kind).map(file => file.sha256)).size;
  const versionCounts = {};
  for (const version of [7300, 7700])
    versionCounts[version] = count(file => file.version === version);
  const sourceModelHashes = { male: new Set(), female: new Set() };
  for (const file of files) {
    const path = normalizeArchivePath(file.path);
    if (path === "Models/HumanM_Model.fbx")
      sourceModelHashes.male.add(file.sha256);
    if (path === "Models/HumanF_Model.fbx")
      sourceModelHashes.female.add(file.sha256);
  }
  return {
    schemaVersion: 1,
    kind: "kevin-five-pack-source-inventory",
    scope: "archive-and-FBX-integrity-only; not-retarget-or-visual-acceptance",
    totals: {
      totalFbxPaths: files.length,
      malePaths: count(file => file.kind === "male"),
      femalePaths: count(file => file.kind === "female"),
      otherFbxPaths: count(file => file.kind !== "male" && file.kind !== "female"),
      maleUniqueByteHashes: unique("male"),
      femaleUniqueByteHashes: unique("female"),
      versionCounts,
      duplicateByteGroups: duplicates.length,
      sourceModelVariantCounts: {
        male: sourceModelHashes.male.size,
        female: sourceModelHashes.female.size,
      },
    },
    packs: packRecords.map(pack => ({
      key: pack.key,
      label: pack.label,
      archiveSha256: pack.archiveSha256,
      fbxPathCount: pack.files.length,
      sexAndVersionCounts: {
        male: pack.files.filter(file => classifyPath(file.path) === "male").length,
        female: pack.files.filter(file => classifyPath(file.path) === "female").length,
        other: pack.files.filter(file => ["other", "model-or-prop"].includes(classifyPath(file.path))).length,
        "7300": pack.files.filter(file => file.version === 7300).length,
        "7700": pack.files.filter(file => file.version === 7700).length,
      },
      modelFiles: pack.files.filter(file => normalizeArchivePath(file.path).startsWith("Models/"))
        .map(file => ({ path: file.path, sha256: file.sha256, version: file.version })),
    })),
    duplicateByteGroups: duplicates,
    // Hashes and paths are useful for reproducibility; FBX curve values and
    // original source bytes are intentionally never serialized.
    files: files.map(({ pack, path, sha256, version, sizeBytes, kind }) =>
      ({ pack, path, sha256, version, sizeBytes, kind })),
  };
}

export function validateKevinArchiveInventory(report) {
  const expectedTotals = {
    totalFbxPaths: 576,
    malePaths: 257,
    femalePaths: 257,
    otherFbxPaths: 62,
    maleUniqueByteHashes: 200,
    femaleUniqueByteHashes: 199,
  };
  for (const [key, expected] of Object.entries(expectedTotals)) {
    if (report.totals[key] !== expected)
      throw new Error("Kevin inventory " + key + " expected " + expected +
        ", received " + report.totals[key]);
  }
  if (report.totals.versionCounts[7300] !== 329 ||
      report.totals.versionCounts[7700] !== 247)
    throw new Error("Kevin inventory FBX generation counts changed");
  if (report.totals.sourceModelVariantCounts?.male !== 2 ||
      report.totals.sourceModelVariantCounts?.female !== 2)
    throw new Error("Kevin inventory must contain two distinct model variants per sex");
  for (const key of Object.keys(PACKS)) {
    const pack = report.packs.find(item => item.key === key);
    const expected = PACKS[key];
    if (!pack || pack.fbxPathCount !== expected.animationPaths + expected.other)
      throw new Error("Kevin inventory pack path count changed: " + key);
    for (const field of ["male", "female", "other", "7300", "7700"]) {
      const expectedCount = field === "7300" || field === "7700"
        ? expected.versions[field] : expected[field];
      if (pack.sexAndVersionCounts[field] !== expectedCount)
        throw new Error("Kevin inventory " + key + " " + field +
          " expected " + expectedCount + ", received " + pack.sexAndVersionCounts[field]);
    }
  }
  return report;
}

async function main() {
  const flags = parseFlags(process.argv);
  const records = [];
  for (const key of Object.keys(PACKS)) {
    const archivePath = flags.get("--" + key);
    if (!archivePath) throw new Error("Missing --" + key + " archive path");
    const bytes = await readFile(resolve(archivePath));
    const archiveSha256 = sha256(bytes);
    const expected = PACKS[key];
    if (archiveSha256 !== expected.archiveSha256)
      throw new Error(key + " archive SHA-256 mismatch: " + archiveSha256);
    const output = execFileSync("python3", ["-c", PYTHON_INVENTORY,
      resolve(archivePath)], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
    const files = JSON.parse(output);
    const sexedAnimationFiles = files.filter(file =>
      ["male", "female"].includes(classifyPath(file.path)));
    const versionCounts = Object.fromEntries([7300, 7700].map(version =>
      [String(version), files.filter(file => file.version === version).length]));
    if (sexedAnimationFiles.length !== expected.animationPaths ||
        files.length !== expected.animationPaths + expected.other ||
        versionCounts["7300"] !== expected.versions["7300"] ||
        versionCounts["7700"] !== expected.versions["7700"])
      throw new Error(key + " archive inventory mismatch");
    records.push({ key, label: expected.label, archiveSha256, files });
  }
  const report = validateKevinArchiveInventory(
    summarizeKevinArchiveInventory(records));
  const reportPath = flags.get("--report");
  if (!reportPath) throw new Error("Missing --report output path");
  await mkdir(dirname(resolve(reportPath)), { recursive: true });
  await writeFile(resolve(reportPath), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({
    report: resolve(reportPath),
    totals: report.totals,
    packCounts: report.packs.map(pack => ({
      pack: pack.key, fbxPathCount: pack.fbxPathCount,
      sexAndVersionCounts: pack.sexAndVersionCounts,
    })),
  }));
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedPath && import.meta.url === pathToFileURL(invokedPath).href)
  await main();
