import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { resolve, dirname } from "node:path";
import { readFile } from "node:fs/promises";
import { patchThreeFBXLoaderSource } from "../scripts/lib/patch-three-fbx-loader.mjs";
import {
  buildKevinSourceFamilyManifest,
  normalizeKevinArchivePath,
} from "../scripts/lib/kevin-source-family-audit.mjs";

const require = createRequire(import.meta.url);
const hash = n => n.toString(16).padStart(64, "0").slice(-64);
const specs = [
  { name: "Human Archer Animations FREE.zip", sha256: hash(1), fbxCount: 142, maleCount: 67, femaleCount: 67, otherCount: 8, version7300: 136, version7700: 6, variant: "A" },
  { name: "Human Basic Motions FREE.zip", sha256: hash(2), fbxCount: 120, maleCount: 58, femaleCount: 58, otherCount: 4, version7300: 0, version7700: 120, variant: "B" },
  { name: "Human Melee Animations FREE.zip", sha256: hash(3), fbxCount: 102, maleCount: 40, femaleCount: 40, otherCount: 22, version7300: 0, version7700: 102, variant: "B" },
  { name: "Human Spellcasting Animations FREE.zip", sha256: hash(4), fbxCount: 102, maleCount: 42, femaleCount: 42, otherCount: 18, version7300: 90, version7700: 12, variant: "A", nested: true },
  { name: "Human Throwing Animations FREE.zip", sha256: hash(5), fbxCount: 110, maleCount: 50, femaleCount: 50, otherCount: 10, version7300: 103, version7700: 7, variant: "A" },
];

function fixture() {
  let male = 0, female = 0;
  return specs.map((spec, packIndex) => {
    const prefix = spec.nested ? "Human Spellcasting Animations FREE/" : "";
    const entries = [];
    for (let i = 0; i < spec.maleCount; i++, male++) entries.push({
      path: `${prefix}Animations/Male/Clip-${male}.fbx`,
      sha256: hash(1000 + male % 200), fbxVersion: 7700,
    });
    for (let i = 0; i < spec.femaleCount; i++, female++) entries.push({
      path: `${prefix}Animations/Female/Clip-${female}.fbx`,
      sha256: hash(2000 + female % 199), fbxVersion: 7700,
    });
    const modelRoot = prefix + "Models/";
    entries.push(
      { path: modelRoot + "HumanM_Model.fbx", sha256: hash(spec.variant === "A" ? 3001 : 3002), fbxVersion: 7700 },
      { path: modelRoot + "HumanF_Model.fbx", sha256: hash(spec.variant === "A" ? 4001 : 4002), fbxVersion: 7700 },
    );
    for (let i = 0; i < spec.otherCount - 2; i++) entries.push({
      path: `${prefix}Animations/Masked Poses/Grip-${packIndex}-${i}.fbx`,
      sha256: hash(5000 + packIndex * 100 + i), fbxVersion: 7700,
    });
    const nonModels = entries.filter(entry => !entry.path.includes("HumanM_Model") &&
      !entry.path.includes("HumanF_Model"));
    nonModels.forEach((entry, index) => {
      entry.fbxVersion = index < spec.version7300 ? 7300 : 7700;
    });
    return { name: spec.name, sha256: spec.sha256, entries };
  });
}

describe("pinned Three.js FBXLoader compatibility", () => {
  it("skips only unbound curve nodes instead of dereferencing a missing parent", async () => {
    const loaderPath = require.resolve("three/addons/loaders/FBXLoader.js");
    const source = await readFile(loaderPath, "utf8");
    const patched = patchThreeFBXLoaderSource(source);
    expect(patched).toContain("modelConnection?.parents.find");
    expect(patched).toContain("Ignoring unbound animation curve node.");
    expect(patched).not.toContain(`const modelID = connections.get( child.ID ).parents.filter( function ( parent ) {

									return parent.relationship !== undefined;

								} )[ 0 ].ID;`);
    expect(patchThreeFBXLoaderSource(patched)).toBe(patched);
  });
});

describe("Kevin source-family archive manifest", () => {
  it("keeps the private FBX audit entrypoint syntactically valid", () => {
    const testDir = dirname(fileURLToPath(import.meta.url));
    execFileSync(process.execPath, ["--check",
      resolve(testDir, "../scripts/audit-kevin-five-pack-retarget.mjs")]);
  });

  it("deduplicates 514 sexed paths into 399 unique clips and four model families", () => {
    const report = buildKevinSourceFamilyManifest(fixture(), specs);
    expect(report.totals).toEqual({
      fbxPaths: 576, animationPaths: 514, malePaths: 257, femalePaths: 257,
      otherPaths: 62, maleUniqueHashes: 200, femaleUniqueHashes: 199,
      versionCounts: { "7300": 329, "7700": 247 },
    });
    expect(report.uniqueClips).toHaveLength(399);
    expect(report.bySex.Male).toMatchObject({
      pathCount: 257, uniqueClipCount: 200, sourceModelVariantCount: 2,
      versionCounts: { "7300": 159, "7700": 98 },
    });
    expect(report.bySex.Female).toMatchObject({
      pathCount: 257, uniqueClipCount: 199, sourceModelVariantCount: 2,
      versionCounts: { "7300": 159, "7700": 98 },
    });
    expect(report.modelSources).toHaveLength(10);
  });

  it("normalizes the nested Spellcasting archive root without losing provenance", () => {
    expect(normalizeKevinArchivePath(
      "Human Spellcasting Animations FREE/Animations/Female/Cast.fbx"))
      .toBe("Animations/Female/Cast.fbx");
    const report = buildKevinSourceFamilyManifest(fixture(), specs);
    const spell = report.packs.find(pack => pack.name.includes("Spellcasting"));
    expect(spell).toMatchObject({ fbxPaths: 102, Male: 42, Female: 42, Other: 18 });
    expect(report.uniqueClips.some(clip =>
      clip.paths.some(path => path.pack.includes("Spellcasting")))).toBe(true);
  });

  it("rejects archive tampering, missing packs, count drift and unsupported FBX versions", () => {
    expect(() => buildKevinSourceFamilyManifest(fixture().slice(0, 4), specs))
      .toThrow(/complete five-pack/);
    const tampered = fixture();
    tampered[0].sha256 = hash(99);
    expect(() => buildKevinSourceFamilyManifest(tampered, specs)).toThrow(/SHA-256 mismatch/);
    const wrongVersion = fixture();
    wrongVersion[0].entries[0].fbxVersion = 7400;
    expect(() => buildKevinSourceFamilyManifest(wrongVersion, specs)).toThrow(/Invalid or duplicate/);
    const wrongCount = fixture();
    wrongCount[0].entries.pop();
    expect(() => buildKevinSourceFamilyManifest(wrongCount, specs)).toThrow(/path\/sex\/version counts/);
    const missingRig = fixture();
    missingRig[0].entries = missingRig[0].entries.filter(entry =>
      !entry.path.endsWith("Models/HumanF_Model.fbx"));
    missingRig[0].entries.push({
      path: "Animations/Masked Poses/ReplacementAsset.fbx",
      sha256: hash(987654), fbxVersion: 7700,
    });
    expect(() => buildKevinSourceFamilyManifest(missingRig, specs)).toThrow(/source-rig pair/);
  });
});
