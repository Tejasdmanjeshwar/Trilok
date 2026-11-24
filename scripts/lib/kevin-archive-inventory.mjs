const SEXES = ["Male", "Female"];

/**
 * Build a reproducible inventory from already integrity-checked FBX entries.
 * Byte hashes are retained per path so duplicate source files remain traceable.
 */
export function buildKevinArchiveInventory(archives, expected) {
  if (!Array.isArray(archives) || archives.length !== expected.length || !archives.length)
    throw new Error("Kevin archive inventory requires the complete expected archive set");
  const archiveNames = new Set();
  const allSexed = [];
  const summaries = [];
  const modelVariants = { Male: new Set(), Female: new Set() };

  for (const spec of expected) {
    const archive = archives.find(value => value.name === spec.name);
    if (!archive || archiveNames.has(spec.name))
      throw new Error("Missing or duplicate Kevin archive " + spec.name);
    archiveNames.add(spec.name);
    if (archive.sha256 !== spec.sha256)
      throw new Error("Kevin archive SHA-256 mismatch: " + spec.name);
    if (!Array.isArray(archive.entries))
      throw new Error("Missing FBX entry inventory: " + spec.name);

    const paths = new Set();
    const versions = { "7300": 0, "7700": 0 };
    const sexCounts = { Male: 0, Female: 0, other: 0 };
    const sexed = [];
    const modelHashes = {};
    for (const entry of archive.entries) {
      if (!entry.path || paths.has(entry.path) || !/^[a-f0-9]{64}$/.test(entry.sha256))
        throw new Error("Invalid or duplicate FBX entry in " + spec.name);
      paths.add(entry.path);
      if (!Number.isInteger(entry.fbxVersion) || ![7300, 7700].includes(entry.fbxVersion))
        throw new Error("Unsupported FBX version in " + spec.name + ": " + entry.path);
      versions[String(entry.fbxVersion)]++;
      const sex = SEXES.find(value => entry.path.startsWith("Animations/" + value + "/"));
      if (sex) {
        sexCounts[sex]++;
        sexed.push({ ...entry, sex, pack: spec.name });
      } else {
        sexCounts.other++;
      }
      if (/^Models\/Human[MF]_Model\.fbx$/.test(entry.path))
        modelHashes[entry.path] = entry.sha256;
    }
    if (paths.size !== spec.fbxCount ||
        versions["7300"] !== spec.version7300 ||
        versions["7700"] !== spec.version7700 ||
        sexCounts.Male !== spec.maleCount ||
        sexCounts.Female !== spec.femaleCount ||
        sexCounts.other !== spec.otherCount)
      throw new Error("Kevin archive inventory counts differ from the pinned manifest: " + spec.name);
    if (modelHashes["Models/HumanM_Model.fbx"])
      modelVariants.Male.add(modelHashes["Models/HumanM_Model.fbx"]);
    if (modelHashes["Models/HumanF_Model.fbx"])
      modelVariants.Female.add(modelHashes["Models/HumanF_Model.fbx"]);
    summaries.push({
      name: spec.name, fbxCount: paths.size, ...sexCounts,
      versions, modelHashes,
    });
    allSexed.push(...sexed);
  }

  const bySex = {};
  for (const sex of SEXES) {
    const rows = allSexed.filter(entry => entry.sex === sex);
    const uniqueHashes = new Set(rows.map(entry => entry.sha256));
    bySex[sex] = {
      pathCount: rows.length,
      uniqueByteHashCount: uniqueHashes.size,
      duplicatePathCount: rows.length - uniqueHashes.size,
      fbxVersions: {
        "7300": rows.filter(entry => entry.fbxVersion === 7300).length,
        "7700": rows.filter(entry => entry.fbxVersion === 7700).length,
      },
    };
  }
  if (bySex.Male.pathCount !== bySex.Female.pathCount)
    throw new Error("Kevin male/female source inventory is unbalanced");
  if (modelVariants.Male.size !== 2 || modelVariants.Female.size !== 2)
    throw new Error("Expected exactly two distinct source model variants per sex");

  // Preserve every path and its hash; duplicate clips are evidence, not noise.
  const duplicateGroups = new Map();
  for (const entry of allSexed) {
    const key = entry.sex + ":" + entry.sha256;
    const group = duplicateGroups.get(key) ?? [];
    group.push({ pack: entry.pack, path: entry.path });
    duplicateGroups.set(key, group);
  }
  return {
    schemaVersion: 1,
    kind: "kevin-five-pack-source-inventory",
    archiveCount: summaries.length,
    totalFbxPathCount: summaries.reduce((sum, item) => sum + item.fbxCount, 0),
    totalSexedAnimationPathCount: allSexed.length,
    bySex,
    sourceModelVariantCounts: {
      Male: modelVariants.Male.size,
      Female: modelVariants.Female.size,
    },
    archives: summaries,
    duplicateByteGroups: [...duplicateGroups.entries()]
      .filter(([, paths]) => paths.length > 1)
      .map(([key, paths]) => {
        const separator = key.indexOf(":");
        return { sex: key.slice(0, separator), sha256: key.slice(separator + 1), paths };
      })
      .sort((a, b) => a.sex.localeCompare(b.sex) || a.sha256.localeCompare(b.sha256)),
  };
}
