import { describe, expect, it } from "vitest";
import { buildKevinArchiveInventory } from "../scripts/lib/kevin-archive-inventory.mjs";

const digest = character => character.repeat(64);
const expected = [
  { name: "Pack A.zip", sha256: digest("a"), fbxCount: 4,
    maleCount: 1, femaleCount: 1, otherCount: 2, version7300: 2, version7700: 2 },
  { name: "Pack B.zip", sha256: digest("b"), fbxCount: 4,
    maleCount: 1, femaleCount: 1, otherCount: 2, version7300: 0, version7700: 4 },
];
const archives = [
  { name: "Pack A.zip", sha256: digest("a"), entries: [
    { path: "Animations/Male/Walk.fbx", sha256: digest("c"), fbxVersion: 7300 },
    { path: "Animations/Female/Walk.fbx", sha256: digest("d"), fbxVersion: 7300 },
    { path: "Models/HumanM_Model.fbx", sha256: digest("e"), fbxVersion: 7700 },
    { path: "Models/HumanF_Model.fbx", sha256: digest("f"), fbxVersion: 7700 },
  ] },
  { name: "Pack B.zip", sha256: digest("b"), entries: [
    { path: "Animations/Male/Walk.fbx", sha256: digest("c"), fbxVersion: 7700 },
    { path: "Animations/Female/Walk.fbx", sha256: digest("d"), fbxVersion: 7700 },
    { path: "Models/HumanM_Model.fbx", sha256: digest("1"), fbxVersion: 7700 },
    { path: "Models/HumanF_Model.fbx", sha256: digest("2"), fbxVersion: 7700 },
  ] },
];

describe("Kevin five-pack archive inventory", () => {
  it("preserves paths while grouping duplicate animation bytes by sex", () => {
    const result = buildKevinArchiveInventory(archives, expected);
    expect(result.totalFbxPathCount).toBe(8);
    expect(result.totalSexedAnimationPathCount).toBe(4);
    expect(result.bySex.Male).toMatchObject({
      pathCount: 2, uniqueByteHashCount: 1, duplicatePathCount: 1,
      fbxVersions: { "7300": 1, "7700": 1 },
    });
    expect(result.bySex.Female).toMatchObject({
      pathCount: 2, uniqueByteHashCount: 1, duplicatePathCount: 1,
    });
    expect(result.duplicateByteGroups).toHaveLength(2);
    expect(result.duplicateByteGroups[0].paths).toHaveLength(2);
  });

  it("rejects incomplete, mismatched and duplicate archive sets", () => {
    expect(() => buildKevinArchiveInventory(archives.slice(0, 1), expected))
      .toThrow(/complete expected archive set/);
    expect(() => buildKevinArchiveInventory(
      archives.map((archive, index) => index ? archive : { ...archive, sha256: digest("9") }),
      expected,
    )).toThrow(/SHA-256 mismatch/);
    expect(() => buildKevinArchiveInventory([archives[0], archives[0]], expected))
      .toThrow(/Missing or duplicate/);
  });

  it("rejects wrong counts, unsupported FBX generations and missing source models", () => {
    const wrongVersion = archives.map((archive, index) => index ? archive : ({
      ...archive, entries: archive.entries.map(entry => entry.path.includes("Walk")
        ? { ...entry, fbxVersion: 7400 } : entry),
    }));
    expect(() => buildKevinArchiveInventory(wrongVersion, expected))
      .toThrow(/Unsupported FBX version/);
    const missingModel = archives.map((archive, index) => index ? archive : ({
      ...archive, entries: archive.entries.filter(entry =>
        entry.path !== "Models/HumanF_Model.fbx"),
    }));
    expect(() => buildKevinArchiveInventory(missingModel, expected))
      .toThrow(/counts differ/);
  });
});
