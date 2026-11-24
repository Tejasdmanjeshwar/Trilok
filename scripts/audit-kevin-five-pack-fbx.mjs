/**
 * Full private Kevin source FBX parse/family audit.
 *
 * node scripts/audit-kevin-five-pack-fbx.mjs \
 *   --archives-dir /private/kevin-zips --report /private/kevin-fbx-audit.json
 *
 * Parses each unique male/female animation payload once, retains every archive
 * path as provenance, and matches its bind/rest transforms to one of the two
 * independently supplied source-rig models for that sex. No animation assets
 * are written to the repository and no retargeting profile is generated.
 */
import * as THREE from "three";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import {
  normalizeKevinFBXScene,
  originalKevinBoneName,
  verifyKevinModelBind,
} from "./lib/kevin-fbx-source.mjs";
import { inspectKevinAnimationTracks } from "./lib/kevin-retarget-audit.mjs";
import { buildKevinSourceFamilyManifest } from "./lib/kevin-source-family-audit.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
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
  { name: "Human Melee Animations FREE.zip", sha256: "bcd47d323e40419d4dda188d51bd5d91021e6ca42d8dc0c30e1f5053401244f5", fbxCount: 102, maleCount: 40, femaleCount: 40, otherCount: 22, version7300: 0, version7700: 102 },
  { name: "Human Spellcasting Animations FREE.zip", sha256: "974918920b0276f94e0c750fde5aeb8ea2aca2e2051a77f553289f85d8770a95", fbxCount: 102, maleCount: 42, femaleCount: 42, otherCount: 18, version7300: 90, version7700: 12 },
  { name: "Human Throwing Animations FREE.zip", sha256: "0d04fca026bd870c0348566e8c3e17208ab0de1593e38c5bf337e2598857f1cf", fbxCount: 110, maleCount: 50, femaleCount: 50, otherCount: 10, version7300: 103, version7700: 7 },
];

const archives = [];
const payloads = new Map();
const modelPayloads = new Map();
const sourceBytesByKey = new Map();
const parseErrors = [];
const parseSummary = { attemptedUniqueClips: 0, parsedUniqueClips: 0, modelVariantsParsed: 0 };
const readArchiveMembers = async (archivePath, archiveName) => {
  const temporary = await mkdtemp(join(tmpdir(), "kevin-source-fbx-"));
  try {
    execFileSync("unzip", ["-tq", archivePath], { stdio: "pipe", maxBuffer: 1024 * 1024 });
    const script = [
      "import json,sys,zipfile,os",
      "archive,out=sys.argv[1],sys.argv[2]",
      "rows=[]",
      "with zipfile.ZipFile(archive) as z:",
      " for i,item in enumerate(z.infolist()):",
      "  if item.filename.lower().endswith('.fbx'):",
      "   name=str(i)+'.fbx'",
      "   with open(os.path.join(out,name),'wb') as f: f.write(z.read(item))",
      "   rows.append({'path':item.filename,'file':name})",
      "print(json.dumps(rows))",
    ].join("\n");
    const rows = JSON.parse(execFileSync("python3", ["-c", script, archivePath, temporary], {
      encoding: "utf8", maxBuffer: 4 * 1024 * 1024,
    }));
    const entries = [];
    for (const row of rows) {
      const bytes = await readFile(join(temporary, row.file));
      if (bytes.length < 27 || bytes.subarray(0, 18).toString("ascii") !== "Kaydara FBX Binary")
        throw new Error("Invalid binary FBX signature: " + archiveName + " " + row.path);
      const version = bytes.readUInt32LE(23);
      if (![7300, 7700].includes(version))
        throw new Error("Unsupported FBX version " + version + ": " + archiveName + " " + row.path);
      const digest = sha256(bytes);
      entries.push({ path: row.path, sha256: digest, fbxVersion: version });
      const normalized = normalizePath(row.path);
      const sex = normalized.startsWith("Animations/Male/") ? "Male"
        : normalized.startsWith("Animations/Female/") ? "Female" : null;
      const isModel = /^Models\/Human[MF]_Model\.fbx$/.test(normalized);
      if (sex) {
        const key = sex + ":" + digest;
        if (!payloads.has(key)) {
          payloads.set(key, { sex, sha256: digest, fbxVersion: version, paths: [] });
          sourceBytesByKey.set(key, bytes);
        }
        payloads.get(key).paths.push({ pack: archiveName, path: row.path, normalizedPath: normalized });
      } else if (isModel) {
        const modelSex = normalized.includes("HumanM_Model") ? "Male" : "Female";
        const key = modelSex + ":" + digest;
        if (!modelPayloads.has(key)) {
          modelPayloads.set(key, { sex: modelSex, sha256: digest, paths: [] });
          sourceBytesByKey.set("model:" + key, bytes);
        }
        modelPayloads.get(key).paths.push({ pack: archiveName, path: row.path, normalizedPath: normalized });
      }
    }
    return entries;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
};
function normalizePath(path) {
  if (path.startsWith("Animations/") || path.startsWith("Models/")) return path;
  for (const marker of ["/Animations/", "/Models/"]) {
    const index = path.indexOf(marker);
    if (index >= 0) return path.slice(index + 1);
  }
  return path;
}
function parseScene(bytes, label, expectedBoneCount) {
  const version = bytes.readUInt32LE(23);
  const parsed = new FBXLoader().parse(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "",
  );
  const byName = normalizeKevinFBXScene(parsed, { expectedBoneCount });
  const bones = [...byName.values()];
  const hierarchy = bones.map(bone => ({
    name: originalKevinBoneName(bone),
    parent: bone.parent?.isBone ? originalKevinBoneName(bone.parent) : null,
  })).sort((a, b) => a.name.localeCompare(b.name));
  const rest = bones.map(bone => ({
    name: originalKevinBoneName(bone),
    parent: bone.parent?.isBone ? originalKevinBoneName(bone.parent) : null,
    position: bone.getWorldPosition(new THREE.Vector3()).toArray(),
    rotation: bone.getWorldQuaternion(new THREE.Quaternion()).normalize().toArray(),
  })).sort((a, b) => a.name.localeCompare(b.name));
  return { parsed, byName, bones, hierarchy, rest, restSha256: sha256(Buffer.from(JSON.stringify(rest))), version, label };
}

const modelRigs = new Map();
for (const [key, item] of modelPayloads) {
  const bytes = sourceBytesByKey.get("model:" + key);
  const parsed = parseScene(bytes, key, 55);
  const meshes = [];
  parsed.parsed.traverse(object => { if (object.isSkinnedMesh) meshes.push(object); });
  if (meshes.length !== 1 || meshes[0].skeleton.bones.length !== 52 ||
      meshes[0].skeleton.boneInverses.length !== 52)
    throw new Error("Expected one 52-cluster source skin mesh: " + key);
  item.hierarchy = parsed.hierarchy;
  item.restSha256 = parsed.restSha256;
  item.boneCount = parsed.bones.length;
  item.skinClusterCount = meshes[0].skeleton.bones.length;
  item.meshCount = meshes.length;
  modelRigs.set(key, { ...parsed, item, scene: parsed.parsed });
  parseSummary.modelVariantsParsed++;
}

const manifest = buildKevinSourceFamilyManifest(archives, expected);
