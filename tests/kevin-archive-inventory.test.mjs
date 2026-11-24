import { describe, expect, it } from "vitest";
import {
  summarizeKevinArchiveInventory,
  validateKevinArchiveInventory,
} from "../scripts/audit-kevin-archive-inventory.mjs";

const hash = value => value.toString(16).padStart(64, "0").slice(-64);

function makeFixture() {
  const definitions = [
    { key: "archer", label: "Archer", male: 67, female: 67, other: 8, v7300: 136, models: "A" },
    { key: "basic", label: "Basic Motions", male: 58, female: 58, other: 4, v7300: 0, models: "B" },
    { key: "melee", label: "Melee", male: 40, female: 40, other: 22, v7300: 0, models: "B" },
    { key: "spellcasting", label: "Spellcasting", male: 42, female: 42, other: 18, v7300: 90, models: null },
    { key: "throwing", label: "Throwing", male: 50, female: 50, other: 10, v7300: 103, models: "A" },
  ];
  let maleIndex = 0, femaleIndex = 0, otherIndex = 0;
  return definitions.map((definition, packIndex) => {
    const files = [];
    const prefix = definition.key === "spellcasting"
      ? "Human Spellcasting Animations FREE/" : "";
    for (let i = 0; i < definition.male; i++) {
      const index = maleIndex++;
      files.push({ path: `${prefix}Animations/Male/Clip-${index}.fbx`,
        sha256: hash(1000 + index % 200), sizeBytes: 100, version: 7700 });
    }
    for (let i = 0; i < definition.female; i++) {
      const index = femaleIndex++;
      files.push({ path: `${prefix}Animations/Female/Clip-${index}.fbx`,
        sha256: hash(100000 + index % 199), sizeBytes: 100, version: 7700 });
    }
    const otherModelAssets = definition.key === "spellcasting" ? 12 : 0;
    for (let i = 0; i < definition.other - (definition.models ? 2 : 0) - otherModelAssets; i++) {
      const index = otherIndex++;
      files.push({ path: `${prefix}Animations/Other/Prop-${index}.fbx`,
        sha256: hash(200000 + index), sizeBytes: 100, version: 7700 });
    }
    if (otherModelAssets) {
      for (let i = 0; i < otherModelAssets; i++) {
        files.push({ path: `${prefix}Models/Spellcasting-Asset-${i}.fbx`,
          sha256: hash(450000 + i), sizeBytes: 100, version: 7700 });
      }
    }
    if (definition.models) {
      files.push({ path: "Models/HumanM_Model.fbx",
        sha256: hash(definition.models === "A" ? 300001 : 300002),
        sizeBytes: 100, version: 7700 });
      files.push({ path: "Models/HumanF_Model.fbx",
        sha256: hash(definition.models === "A" ? 400001 : 400002),
        sizeBytes: 100, version: 7700 });
    }
    files.forEach((file, index) => {
      file.version = index < definition.v7300 ? 7300 : 7700;
    });
    return { ...definition, archiveSha256: hash(500000 + packIndex), files };
  });
}

describe("Kevin five-pack source inventory", () => {
  it("validates all 514 sexed paths, FBX generations and both model variants", () => {
    const report = validateKevinArchiveInventory(
      summarizeKevinArchiveInventory(makeFixture()));
    expect(report.totals).toMatchObject({
      totalFbxPaths: 576,
      malePaths: 257,
      femalePaths: 257,
      otherFbxPaths: 62,
      maleUniqueByteHashes: 200,
      femaleUniqueByteHashes: 199,
      versionCounts: { 7300: 329, 7700: 247 },
      sourceModelVariantCounts: { male: 2, female: 2 },
    });
    expect(report.packs).toHaveLength(5);
    expect(report.duplicateByteGroups.length).toBeGreaterThan(0);
    expect(report.packs.find(pack => pack.key === "spellcasting").modelFiles).toHaveLength(12);
  });

  it("retains duplicate paths and their pack provenance", () => {
    const report = summarizeKevinArchiveInventory(makeFixture());
    const maleDuplicate = report.duplicateByteGroups.find(group =>
      group.paths.some(path => path.kind === "male"));
    expect(maleDuplicate.pathCount).toBeGreaterThan(1);
    expect(maleDuplicate.paths.every(path => path.pack && path.path)).toBe(true);
  });

  it("rejects changed source counts, FBX generations and model families", () => {
    const fixture = makeFixture();
    const wrongSexCount = summarizeKevinArchiveInventory(fixture.slice(0, 4));
    expect(() => validateKevinArchiveInventory(wrongSexCount)).toThrow(/totalFbxPaths/);
    const wrongGeneration = summarizeKevinArchiveInventory(fixture);
    wrongGeneration.totals.versionCounts[7300]--;
    expect(() => validateKevinArchiveInventory(wrongGeneration)).toThrow(/generation counts/);
    const wrongModels = summarizeKevinArchiveInventory(fixture);
    wrongModels.totals.sourceModelVariantCounts.female = 1;
    expect(() => validateKevinArchiveInventory(wrongModels)).toThrow(/model variants/);
  });
});
