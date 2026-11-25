const SEXES = ["Male", "Female"];
const EXPECTED_TOTALS = Object.freeze({
  fbxPaths: 576,
  animationPaths: 514,
  malePaths: 257,
  femalePaths: 257,
  otherPaths: 62,
  maleUniqueHashes: 200,
  femaleUniqueHashes: 199,
  versionCounts: { "7300": 329, "7700": 247 },
});

export function normalizeKevinArchivePath(path) {
  if (typeof path !== "string" || !path) throw new Error("Invalid Kevin archive path");
  if (path.startsWith("Animations/") || path.startsWith("Models/")) return path;
  for (const marker of ["/Animations/", "/Models/"]) {
    const index = path.indexOf(marker);
    if (index >= 0) return path.slice(index + 1);
  }
  return path;
}

export function classifyKevinArchivePath(path) {
  const normalized = normalizeKevinArchivePath(path);
  if (normalized.startsWith("Animations/Male/") && normalized.endsWith(".fbx"))
    return "Male";
  if (normalized.startsWith("Animations/Female/") && normalized.endsWith(".fbx"))
    return "Female";
  return "Other";
}

function addGroup(groups, key, entry) {
  const group = groups.get(key) ?? [];
  group.push(entry);
  groups.set(key, group);
}

/**
 * Validate the complete pinned five-pack manifest and preserve exact
 * path/provenance while deduplicating only byte-identical sexed clips.
 * FBX parsing and model-to-animation bind matching are performed by the
 * separate Three.js-backed audit command.
 */
export function buildKevinSourceFamilyManifest(archives, expected) {
  if (!Array.isArray(archives) || !Array.isArray(expected) ||
      archives.length !== expected.length || expected.length !== 5)
    throw new Error("Kevin source audit requires the complete five-pack set");

  const seenArchives = new Set();
  if (new Set(archives.map(item => item.name)).size !== archives.length ||
      expected.some(spec => !archives.some(item => item.name === spec.name)))
    throw new Error("Kevin archive set contains duplicate or unexpected names");
  const allEntries = [];
  const packs = [];
  for (const spec of expected) {
    if (seenArchives.has(spec.name)) throw new Error("Duplicate Kevin archive " + spec.name);
    seenArchives.add(spec.name);
    const archive = archives.find(item => item.name === spec.name);
    if (!archive) throw new Error("Missing Kevin archive " + spec.name);
    if (archive.sha256 !== spec.sha256) throw new Error("Kevin archive SHA-256 mismatch " + spec.name);
    if (!Array.isArray(archive.entries)) throw new Error("Missing FBX entries " + spec.name);
    const paths = new Set();
    const modelHashes = { Male: [], Female: [] };
    const versions = { "7300": 0, "7700": 0 };
    const counts = { Male: 0, Female: 0, Other: 0 };
    for (const entry of archive.entries) {
      if (typeof entry.path !== "string" || paths.has(entry.path) ||
          !/^[a-f0-9]{64}$/.test(entry.sha256) ||
          ![7300, 7700].includes(entry.fbxVersion))
        throw new Error("Invalid or duplicate FBX entry in " + spec.name);
      paths.add(entry.path);
      versions[String(entry.fbxVersion)]++;
      const normalizedPath = normalizeKevinArchivePath(entry.path);
      if (normalizedPath === "Models/HumanM_Model.fbx") modelHashes.Male.push(entry.sha256);
      if (normalizedPath === "Models/HumanF_Model.fbx") modelHashes.Female.push(entry.sha256);
      const sex = classifyKevinArchivePath(entry.path);
      counts[sex]++;
      allEntries.push({ ...entry, pack: spec.name, normalizedPath, sex });
    }
    if (paths.size !== spec.fbxCount || counts.Male !== spec.maleCount ||
        counts.Female !== spec.femaleCount || counts.Other !== spec.otherCount ||
        versions["7300"] !== spec.version7300 || versions["7700"] !== spec.version7700)
      throw new Error("Kevin archive path/sex/version counts differ: " + spec.name);
    if (modelHashes.Male.length !== 1 || modelHashes.Female.length !== 1)
      throw new Error("Kevin archive is missing its male/female source-rig pair: " + spec.name);
    packs.push({ name: spec.name, fbxPaths: paths.size, ...counts, versionCounts: versions });
  }

  const animationEntries = allEntries.filter(entry => SEXES.includes(entry.sex));
  const modelEntries = allEntries.filter(entry =>
    /^Models\/Human[MF]_Model\.fbx$/.test(entry.normalizedPath));
  const animationGroups = new Map();
  const modelGroups = new Map();
  for (const entry of animationEntries)
    addGroup(animationGroups, entry.sex + ":" + entry.sha256, entry);
  for (const entry of modelEntries) {
    const sex = entry.normalizedPath.includes("HumanM_Model") ? "Male" : "Female";
    addGroup(modelGroups, sex + ":" + entry.sha256, { ...entry, sex });
  }

  const bySex = {};
  const uniqueClips = [];
  for (const sex of SEXES) {
    const entries = animationEntries.filter(entry => entry.sex === sex);
    const groups = [...animationGroups.entries()].filter(([key]) => key.startsWith(sex + ":"));
    const modelVariants = [...modelGroups.entries()].filter(([key]) => key.startsWith(sex + ":"));
    const expectedUnique = sex === "Male" ? EXPECTED_TOTALS.maleUniqueHashes : EXPECTED_TOTALS.femaleUniqueHashes;
    if (entries.length !== EXPECTED_TOTALS[sex.toLowerCase() + "Paths"] ||
        groups.length !== expectedUnique || modelVariants.length !== 2)
      throw new Error("Unexpected Kevin " + sex + " animation/model family counts");
    bySex[sex] = {
      pathCount: entries.length,
      uniqueClipCount: groups.length,
      duplicatePathCount: entries.length - groups.length,
      sourceModelVariantCount: modelVariants.length,
      versionCounts: {
        "7300": entries.filter(entry => entry.fbxVersion === 7300).length,
        "7700": entries.filter(entry => entry.fbxVersion === 7700).length,
      },
    };
    for (const [key, paths] of groups) {
      uniqueClips.push({
        sex,
        sha256: key.slice(sex.length + 1),
        fbxVersion: paths[0].fbxVersion,
        paths: paths.map(({ pack, path, normalizedPath }) => ({ pack, path, normalizedPath })),
      });
    }
  }
  const totals = {
    fbxPaths: allEntries.length,
    animationPaths: animationEntries.length,
    malePaths: bySex.Male.pathCount,
    femalePaths: bySex.Female.pathCount,
    otherPaths: allEntries.length - animationEntries.length,
    maleUniqueHashes: bySex.Male.uniqueClipCount,
    femaleUniqueHashes: bySex.Female.uniqueClipCount,
    versionCounts: {
      "7300": allEntries.filter(entry => entry.fbxVersion === 7300).length,
      "7700": allEntries.filter(entry => entry.fbxVersion === 7700).length,
    },
  };
  if (JSON.stringify(totals) !== JSON.stringify(EXPECTED_TOTALS))
    throw new Error("Kevin five-pack global inventory totals changed");
  return {
    schemaVersion: 1,
    kind: "kevin-five-pack-fbx-family-audit",
    totals,
    bySex,
    packs,
    modelSources: modelEntries.map(entry => ({
      sex: entry.normalizedPath.includes("HumanM_Model") ? "Male" : "Female",
      sha256: entry.sha256, pack: entry.pack, path: entry.path,
    })),
    uniqueClips: uniqueClips.sort((a, b) =>
      a.sex.localeCompare(b.sex) || a.sha256.localeCompare(b.sha256)),
  };
}
