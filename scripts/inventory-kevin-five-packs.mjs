/**
 * Read-only inventory of the five owner-supplied Kevin FBX ZIP archives.
 * Source archives and generated reports remain outside the repository.
 *
 * node scripts/inventory-kevin-five-packs.mjs --archives-dir /private/kevin --report /private/report.json
 */
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildKevinArchiveInventory } from "./lib/kevin-archive-inventory.mjs";

function flag(name) {
  const index = process.argv.indexOf(name);
  if (index < 0 || !process.argv[index + 1] || process.argv[index + 1].startsWith("--"))
    throw new Error("Requires " + name);
  return process.argv[index + 1];
}
const archivesDir = resolve(flag("--archives-dir"));
const reportPath = resolve(flag("--report"));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

const expected = [
  { name: "Human Archer Animations FREE.zip", sha256: "87565026f3a3b0aa8aeaadbcc155533ee58d927f5c443a6b2a11f396a461c904", fbxCount: 142, maleCount: 67, femaleCount: 67, otherCount: 8, version7300: 136, version7700: 6 },
  { name: "Human Basic Motions FREE(1).zip", sha256: "063d5e1822f85549d14035ef342b1feae45bac37962499a8b478c7eb997200cd", fbxCount: 120, maleCount: 58, femaleCount: 58, otherCount: 4, version7300: 0, version7700: 120 },
  { name: "Human Melee Animations FREE.zip", sha256: "bcd47d323e40419d4dda188d51bd5d91021e6ca42d8dc0c30f1e5053401244f5", fbxCount: 102, maleCount: 40, femaleCount: 40, otherCount: 22, version7300: 0, version7700: 102 },
  { name: "Human Spellcasting Animations FREE.zip", sha256: "974918920b0276f94e0c750fde5aeb8ea2aca2e2051a77f553289f85d8770a95", fbxCount: 102, maleCount: 42, femaleCount: 42, otherCount: 18, version7300: 90, version7700: 12 },
  { name: "Human Throwing Animations FREE.zip", sha256: "0d04fca026bd870c0348566e8c3e17208ab0de1593e38c5bf337e2598857f1cf", fbxCount: 110, maleCount: 50, femaleCount: 50, otherCount: 10, version7300: 103, version7700: 7 },
];

const archives = [];
for (const spec of expected) {
  const path = resolve(archivesDir, spec.name);
  const bytes = await readFile(path);
  const archiveSha = sha256(bytes);
  if (archiveSha !== spec.sha256)
    throw new Error("Unexpected source archive SHA-256: " + spec.name + " " + archiveSha);
  execFileSync("unzip", ["-tq", path], { stdio: "pipe", maxBuffer: 1024 * 1024 });
  const names = execFileSync("unzip", ["-Z1", path], {
    encoding: "utf8", maxBuffer: 4 * 1024 * 1024,
  }).split("\n").filter(name => name.toLowerCase().endsWith(".fbx"));
  const entries = [];
  for (const entryPath of names) {
    // ZIP paths may contain literal brackets (e.g. [RM]); unzip -p treats
    // these as glob syntax. Python zipfile reads the exact archive member.
    const fbx = execFileSync("python3", ["-c",
      "import sys,zipfile;sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]))",
      path, entryPath], { maxBuffer: 64 * 1024 * 1024 });
    if (fbx.length < 27 || fbx.subarray(0, 18).toString("ascii") !== "Kaydara FBX Binary")
      throw new Error("Invalid binary FBX signature: " + spec.name + " " + entryPath);
    entries.push({
      path: entryPath,
      sha256: sha256(fbx),
      fbxVersion: fbx.readUInt32LE(23),
    });
  }
  archives.push({ name: spec.name, sha256: archiveSha, entries });
}

const inventory = buildKevinArchiveInventory(archives, expected);
inventory.generatedAt = new Date().toISOString();
inventory.sourceFiles = expected.map(spec => ({
  name: spec.name, sha256: spec.sha256,
}));
await mkdir(dirname(reportPath), { recursive: true });
await writeFile(reportPath, JSON.stringify(inventory, null, 2) + "\n");
console.log(JSON.stringify({
  reportPath,
  archiveCount: inventory.archiveCount,
  totalFbxPathCount: inventory.totalFbxPathCount,
  male: inventory.bySex.Male,
  female: inventory.bySex.Female,
  duplicateByteGroupCount: inventory.duplicateByteGroups.length,
}));
