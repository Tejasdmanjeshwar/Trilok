/**
 * Full private Kevin five-pack source-family parser and retarget-profile audit.
 *
 * node scripts/audit-kevin-five-pack-retarget.mjs \
 *   --archives-dir /private/kevin-archives --report /private/kevin-five-pack-retarget.json
 *
 * Original ZIPs and the report stay outside the repository. This command
 * parses each unique male/female clip once, validates both FBX generations,
 * calibrates four independent sex/model source profiles, and evaluates
 * deterministic source-to-target rotations at every authored key/midpoint.
 * It is not a rendered source-vs-target acceptance test.
 */
import * as THREE from "three";
import { createServer } from "vite";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFile, writeFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildKevinSourceFamilyManifest,
  normalizeKevinArchivePath,
} from "./lib/kevin-source-family-audit.mjs";
import { patchThreeFBXLoader } from "./lib/patch-three-fbx-loader.mjs";
import {
  measureKevinIndependentFidelity,
  summarizeKevinIndependentFidelity,
} from "./lib/kevin-independent-fidelity.mjs";
import {
  normalizeKevinFBXScene,
  originalKevinBoneName,
  verifyKevinModelBind,
} from "./lib/kevin-fbx-source-family.mjs";
import {
  inspectKevinAnimationTracks,
  measureKevinHandPropSample,
  summarizeKevinHandPropSamples,
  measureKevinRestMotionDecomposition,
  summarizeKevinRestMotionDecomposition,
} from "./lib/kevin-retarget-audit.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
await patchThreeFBXLoader();
const { FBXLoader } = await import("three/addons/loaders/FBXLoader.js");
function flag(name) {
  const index = process.argv.indexOf(name);
  if (index < 0 || !process.argv[index + 1] || process.argv[index + 1].startsWith("--"))
    throw new Error("Requires " + name);
  return resolve(process.argv[index + 1]);
}
const archivesDir = flag("--archives-dir");
const reportPath = flag("--report");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
function normalizeSourceTrackKeyOrder(clip, label) {
  let reorderedKeys = 0;
  let coalescedDuplicateKeys = 0;
  for (const track of clip.tracks) {
    const times = Array.from(track.times);
    const values = Array.from(track.values);
    const valueSize = track.getValueSize();
    if (times.some(time => !Number.isFinite(time)) ||
        values.some(value => !Number.isFinite(value)))
      throw new Error("Kevin source track contains non-finite keys: " + label + " " + track.name);
    const entries = times.map((time, index) => ({
      time, index, value: values.slice(index * valueSize, (index + 1) * valueSize),
    }));
    const sorted = [...entries].sort((a, b) => a.time - b.time || a.index - b.index);
    for (let index = 0; index < sorted.length; index++)
      if (sorted[index].index !== index) reorderedKeys++;

    const nextTimes = [];
    const nextValues = [];
    let trackChanged = false;
    for (const entry of sorted) {
      if (nextTimes.length && entry.time === nextTimes[nextTimes.length - 1]) {
        const previous = nextValues.slice(-valueSize);
        let valueDelta;
        if (track.name.endsWith(".quaternion") && valueSize === 4) {
          const dot = Math.abs(previous.reduce((sum, component, i) =>
            sum + component * entry.value[i], 0));
          const previousLength = Math.hypot(...previous);
          const currentLength = Math.hypot(...entry.value);
          const cosine = previousLength > 0 && currentLength > 0
            ? Math.min(1, dot / (previousLength * currentLength)) : 0;
          valueDelta = 2 * Math.acos(cosine);
        } else {
          valueDelta = Math.max(0, ...entry.value.map((component, i) =>
            Math.abs(component - previous[i])));
        }
        if (valueDelta > 1e-7)
          throw new Error("Kevin source has non-identical values at duplicate key time: " +
            label + " " + track.name + " t=" + entry.time +
            " valueDelta=" + valueDelta);
        coalescedDuplicateKeys++;
        trackChanged = true;
        continue;
      }
      nextTimes.push(entry.time);
      nextValues.push(...entry.value);
    }
    if (trackChanged || sorted.some((entry, index) => entry.index !== index)) {
      track.times = new Float32Array(nextTimes);
      track.values = new Float32Array(nextValues);
    }
  }
  return { reorderedKeys, coalescedDuplicateKeys };
}

const expected = [
  { name: "Human Archer Animations FREE.zip", sha256: "87565026f3a3b0aa8aeaadbcc155533ee58d927f5c443a6b2a11f396a461c904", fbxCount: 142, maleCount: 67, femaleCount: 67, otherCount: 8, version7300: 136, version7700: 6 },
  { name: "Human Basic Motions FREE.zip", sha256: "063d5e1822f85549d14035ef342b1feae45bac37962499a8b478c7eb997200cd", fbxCount: 120, maleCount: 58, femaleCount: 58, otherCount: 4, version7300: 0, version7700: 120 },
  { name: "Human Melee Animations FREE.zip", sha256: "bcd47d323e40419d4dda188d51bd5d91021e6ca42d8dc0c30f1e5053401244f5", fbxCount: 102, maleCount: 40, femaleCount: 40, otherCount: 22, version7300: 0, version7700: 102 },
  { name: "Human Spellcasting Animations FREE.zip", sha256: "974918920b0276f94e0c750fde5aeb8ea2aca2e2051a77f553289f85d8770a95", fbxCount: 102, maleCount: 42, femaleCount: 42, otherCount: 18, version7300: 90, version7700: 12 },
  { name: "Human Throwing Animations FREE.zip", sha256: "0d04fca026bd870c0348566e8c3e17208ab0de1593e38c5bf337e2598857f1cf", fbxCount: 110, maleCount: 50, femaleCount: 50, otherCount: 10, version7300: 103, version7700: 7 },
];
const packVariant = new Map(expected.map(spec => [
  spec.name,
  ["Human Basic Motions FREE.zip", "Human Melee Animations FREE.zip"].includes(spec.name)
    ? "B" : "A",
]));
const tempRoot = await mkdtemp(join(tmpdir(), "trilok-kevin-five-pack-"));
const extracted = new Map();
let server;
try {
  const archives = [];
  for (const spec of expected) {
    const archivePath = join(archivesDir, spec.name);
    const archiveBytes = await readFile(archivePath);
    const archiveHash = sha256(archiveBytes);
    if (archiveHash !== spec.sha256)
      throw new Error("Kevin source archive SHA-256 mismatch: " + spec.name);
    execFileSync("unzip", ["-tq", archivePath], { stdio: "pipe" });
    const names = execFileSync("unzip", ["-Z1", archivePath], {
      encoding: "utf8", maxBuffer: 4 * 1024 * 1024,
    }).split("\n").filter(name => name.toLowerCase().endsWith(".fbx"));
    const destination = join(tempRoot, String(archives.length));
    await mkdir(destination, { recursive: true });
    // Safe exact-name extraction; never treat literal [RM] as a wildcard.
    const extractor = [
      "import pathlib,sys,zipfile",
      "archive=zipfile.ZipFile(sys.argv[1]); root=pathlib.Path(sys.argv[2]).resolve()",
      "for info in archive.infolist():",
      " p=pathlib.PurePosixPath(info.filename)",
      " if info.is_dir() or p.suffix.lower()!='.fbx': continue",
      " if p.is_absolute() or '..' in p.parts: raise SystemExit('unsafe ZIP path: '+info.filename)",
      " out=(root / pathlib.Path(*p.parts)).resolve()",
      " if root not in out.parents: raise SystemExit('ZIP traversal: '+info.filename)",
      " out.parent.mkdir(parents=True,exist_ok=True); out.write_bytes(archive.read(info))",
    ].join("\n");
    execFileSync("python3", ["-c", extractor, archivePath, destination], { stdio: "pipe" });
    const entries = [];
    for (const path of names) {
      const bytes = await readFile(join(destination, ...path.split("/")));
      if (bytes.length < 27 || bytes.subarray(0, 18).toString("ascii") !== "Kaydara FBX Binary")
        throw new Error("Invalid binary FBX signature: " + spec.name + " " + path);
      entries.push({ path, sha256: sha256(bytes), fbxVersion: bytes.readUInt32LE(23) });
    }
    archives.push({ name: spec.name, sha256: archiveHash, entries });
    extracted.set(spec.name, destination);
  }

  const manifest = buildKevinSourceFamilyManifest(archives, expected);
  const entryByPackPath = new Map();
  for (const archive of archives) {
    for (const entry of archive.entries) {
      entryByPackPath.set(archive.name + "\n" + entry.path, {
        ...entry, pack: archive.name, variant: packVariant.get(archive.name),
        normalizedPath: normalizeKevinArchivePath(entry.path),
      });
    }
  }
  const packModelHash = new Map();
  for (const model of manifest.modelSources) {
    const key = model.pack + ":" + model.sex;
    const previous = packModelHash.get(key);
    if (previous && previous !== model.sha256)
      throw new Error("A source pack contains conflicting model variants: " + key);
    packModelHash.set(key, model.sha256);
  }

  const clipRecords = manifest.uniqueClips.map(clip => {
    const variants = new Set(clip.paths.map(path => {
      const entry = entryByPackPath.get(path.pack + "\n" + path.path);
      return packModelHash.get(path.pack + ":" + clip.sex);
    }));
    if (variants.size !== 1 || variants.has(undefined))
      throw new Error("Byte-identical clip crosses incompatible source model families: " + clip.sha256);
    const variant = [...variants][0];
    const path = clip.paths[0];
    return {
      ...clip,
      variant,
      familyId: clip.sex.toLowerCase() + "-" +
        (packVariant.get(path.pack) ?? "unknown") + "-" + variant.slice(0, 12),
      archivePath: join(extracted.get(path.pack), ...path.path.split("/")),
    };
  });

  server = await createServer({
    root, server: { middlewareMode: true }, appType: "custom",
    logLevel: "error", configFile: false,
  });
  const { createAnatomyPreset } = await server.ssrLoadModule("/packages/character-core/src/presets.ts");
  const { createHumanRestDescriptor } = await server.ssrLoadModule("/packages/character-core/src/retarget-human-frames.ts");
  const { createRetargetProfile, retargetWorldPose } = await server.ssrLoadModule("/packages/character-core/src/retargeting.ts");
  const { mapKevinHumanoidJoints, validateKevinRestLaterality } = await server.ssrLoadModule("/apps/web/src/characters/animation/KevinHumanoidSkeletonAdapter.ts");
  const { parseAnatomicalOBJ, bindTemplateToSemanticRig } = await server.ssrLoadModule("/apps/web/src/characters/geometry/AnatomicalTemplate.ts");

  const graph = createAnatomyPreset({ archetype: "human" });
  const { obj, skeleton, weights } = await (async () => {
    const [obj, skeleton, weights] = await Promise.all([
      readFile(resolve(root, "apps/web/public/anatomy/makehuman-base.obj")),
      readFile(resolve(root, "apps/web/public/anatomy/makehuman-default.mhskel")),
      readFile(resolve(root, "apps/web/public/anatomy/makehuman-default_weights.mhw")),
    ]);
    return { obj, skeleton, weights };
  })();
  const template = parseAnatomicalOBJ(obj.toString("utf8"), { includeGroups: ["body"] });
  const human = bindTemplateToSemanticRig(template, {
    rig: JSON.parse(skeleton.toString("utf8")),
    weights: JSON.parse(weights.toString("utf8")),
  });
  const spike = human.spike;
  spike.character.root.updateMatrixWorld(true);
  const targetRigHash = sha256(Buffer.concat([obj, skeleton, weights]));
  const targetRig = createHumanRestDescriptor(graph, targetRigHash,
    graph.joints.map(joint => ({
      targetJointId: joint.id, nodeId: joint.id,
      worldPosition: (() => {
        const p = spike.bones.get(joint.id).getWorldPosition(new THREE.Vector3());
        return [p.x, p.y, p.z];
      })(),
      worldRotation: (() => {
        const q = spike.bones.get(joint.id).getWorldQuaternion(new THREE.Quaternion()).normalize();
        return [q.x, q.y, q.z, q.w];
      })(),
    })));
  const { AnatomicalFK } = await server.ssrLoadModule(
    "/apps/web/src/characters/geometry/AnatomicalFK.ts");
  const { HumanPoseCorrectives } = await server.ssrLoadModule(
    "/apps/web/src/characters/geometry/HumanPoseCorrectives.ts");
  const fk = new AnatomicalFK(graph, spike.bones, {
    jawTipWorldRest: human.jawTipWorldRest,
    forearmSkinBones: spike.forearmSkinBones,
    shoulderSkinBones: spike.shoulderSkinBones,
  });
  const correctives = new HumanPoseCorrectives(human);
  const targetRestSamples = targetRig.joints;

  const loader = new FBXLoader();
  const parsedModels = new Map();
  for (const model of manifest.modelSources) {
    if (parsedModels.has(model.sha256)) continue;
    const modelPath = join(extracted.get(model.pack), ...model.path.split("/"));
    const bytes = await readFile(modelPath);
    const parsed = loader.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
    const bones = normalizeKevinFBXScene(parsed, { expectedBoneCount: [52, 55, 56], validateLandmarks: false });
    const meshes = [];
    parsed.traverse(object => { if (object.isSkinnedMesh) meshes.push(object); });
    if (meshes.length !== 1)
      throw new Error("Expected exactly one skinned source mesh for " + model.sex + " model " + model.sha256);
    parsedModels.set(model.sha256, { parsed, bones, mesh: meshes[0] });
  }

  const parsedClips = new Map();
  const familyGroups = new Map();
  for (const record of clipRecords) {
    const bytes = await readFile(record.archivePath);
    if (sha256(bytes) !== record.sha256)
      throw new Error("Extracted clip content hash changed: " + record.sha256);
    if (bytes.readUInt32LE(23) !== record.fbxVersion)
      throw new Error("FBX version changed after extraction: " + record.sha256);
    let parsed;
    try {
      parsed = loader.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
    } catch (error) {
      throw new Error("Kevin FBXLoader failed for " + record.sex + " clip " + record.sha256 +
        " from " + record.paths.map(path => path.pack + ":" + path.path).join(" | ") +
        ": " + (error instanceof Error ? error.message : String(error)), { cause: error });
    }
    let byName;
    try { byName = normalizeKevinFBXScene(parsed, { expectedBoneCount: 56 }); }
    catch (error) { throw new Error("Kevin source clip normalization failed for "+record.paths[0].path+": "+(error instanceof Error?error.message:String(error)),{cause:error}); }
    const clip = parsed.animations[0];
    if (parsed.animations.length !== 1 || !clip || !(clip.duration > 0) || !Number.isFinite(clip.duration))
      throw new Error("Expected one valid animation clip: " + record.paths[0].path);
    const trackNormalization = normalizeSourceTrackKeyOrder(
      clip, record.paths[0].path,
    );
    const topology = [...byName.values()].map(bone => ({
      name: originalKevinBoneName(bone),
      parent: bone.parent?.isBone ? originalKevinBoneName(bone.parent) : null,
    })).sort((a, b) => a.name.localeCompare(b.name));
    const rest = [...byName.values()].map(bone => ({
      name: originalKevinBoneName(bone),
      parent: bone.parent?.isBone ? originalKevinBoneName(bone.parent) : null,
      position: (() => { const p = bone.getWorldPosition(new THREE.Vector3()); return [p.x,p.y,p.z]; })(),
      rotation: (() => { const q = bone.getWorldQuaternion(new THREE.Quaternion()).normalize(); return [q.x,q.y,q.z,q.w]; })(),
    })).sort((a, b) => a.name.localeCompare(b.name));
    const restByName = new Map(rest.map(joint => [joint.name, joint]));
    const topologyHash = sha256(Buffer.from(JSON.stringify(topology)));
    const familyKey = record.sex + ":" + record.variant;
    const family = familyGroups.get(familyKey) ?? [];
    family.push({ record, parsed, byName, clip, rest, restByName, topologyHash });
    familyGroups.set(familyKey, family);
    parsedClips.set(record.sha256, {
      record, parsed, byName, clip, rest, restByName, topologyHash,
      trackAudit: inspectKevinAnimationTracks(clip),
      trackNormalization,
    });
  }

  const familyProfiles = {};
  const sourceModelEvidence = {};
  const mappedSourceNames = [];
  for (const [familyKey, records] of familyGroups) {
    const [sex, variant] = familyKey.split(":");
    const first = records[0];
    if (records.some(value => value.topologyHash !== first.topologyHash))
      throw new Error("Source skeleton topology differs within " + familyKey);
    const mappings = mapKevinHumanoidJoints(graph, [...first.byName.keys()]);
    if (mappings.length !== 49) throw new Error("Expected 49 semantic mappings in " + familyKey);
    const modelHash = first.record.variant;
    const model = parsedModels.get(modelHash);
    if (!model) throw new Error("Missing matching source model variant for " + familyKey);

    // Calibrate ONE rigid root-space alignment per sex/model family from the
    // supplied skinned model's B-hips bind to the representative animation
    // rig's B-hips rest. Apply the same matrix to every clip in that family;
    // reject clips that need their own correction. This handles exporter-level
    // root transforms without fitting per-clip offsets or altering joint motion.
    model.parsed.updateMatrixWorld(true);
    const modelRoot = model.bones.get("B-hips");
    if (!modelRoot) throw new Error("Source model has no B-hips: " + familyKey);
    const rootAlignmentFor = item => {
      item.parsed.updateMatrixWorld(true);
      const animationRoot = item.byName.get("B-hips");
      if (!animationRoot) throw new Error("Source animation has no B-hips: " + item.record.paths[0].path);
      return modelRoot.matrixWorld.clone().multiply(
        animationRoot.matrixWorld.clone().invert(),
      );
    };
    const rootAlignment = rootAlignmentFor(first);
    const alignmentPosition = new THREE.Vector3();
    const alignmentRotation = new THREE.Quaternion();
    const alignmentScale = new THREE.Vector3();
    rootAlignment.decompose(alignmentPosition, alignmentRotation, alignmentScale);
    if (Math.max(Math.abs(alignmentScale.x - 1), Math.abs(alignmentScale.y - 1),
      Math.abs(alignmentScale.z - 1)) > 1e-4)
      throw new Error("Kevin family root alignment is not rigid: " + familyKey);

    const maxMatrixDifference = (a, b) =>
      Math.max(...a.elements.map((value, index) => Math.abs(value - b.elements[index])));
    let maximumAcrossFamilyMatrixResidual = 0;
    for (const item of records) {
      const itemAlignment = rootAlignmentFor(item);
      const alignmentResidual = maxMatrixDifference(rootAlignment, itemAlignment);
      maximumAcrossFamilyMatrixResidual = Math.max(maximumAcrossFamilyMatrixResidual, alignmentResidual);
      if (alignmentResidual > 1e-4)
        throw new Error("Kevin clip requires a different root correction within " + familyKey +
          ": " + item.record.paths[0].path + " (matrix residual " + alignmentResidual + ")");
      const sourceFrame = item.parsed.parent;
      if (!sourceFrame || sourceFrame.name !== "__KevinSourceToEngine")
        throw new Error("Kevin source coordinate wrapper is missing: " + item.record.paths[0].path);
      sourceFrame.applyMatrix4(rootAlignment);
      sourceFrame.updateMatrixWorld(true);
      item.parsed.updateMatrixWorld(true);
      item.rest = [...item.byName.values()].map(bone => ({
        name: originalKevinBoneName(bone),
        parent: bone.parent?.isBone ? originalKevinBoneName(bone.parent) : null,
        position: (() => { const p = bone.getWorldPosition(new THREE.Vector3()); return [p.x,p.y,p.z]; })(),
        rotation: (() => { const q = bone.getWorldQuaternion(new THREE.Quaternion()).normalize(); return [q.x,q.y,q.z,q.w]; })(),
      })).sort((a, b) => a.name.localeCompare(b.name));
      item.restByName = new Map(item.rest.map(joint => [joint.name, joint]));
      const parsedItem = parsedClips.get(item.record.sha256);
      if (parsedItem) {
        parsedItem.rest = item.rest;
        parsedItem.restByName = item.restByName;
      }
    }

    validateKevinRestLaterality(first.rest.map(joint => ({
      id: joint.name, worldPosition: joint.position,
    })));
    const bindEvidence = verifyKevinModelBind(
      model.parsed, model.bones, first.byName,
      { compareNames: mappings.map(mapping => mapping.sourceId) },
    );
    const rootAlignmentEvidence = {
      translationMeters: [alignmentPosition.x, alignmentPosition.y, alignmentPosition.z],
      rotationQuaternion: [alignmentRotation.x, alignmentRotation.y, alignmentRotation.z, alignmentRotation.w],
      scale: [alignmentScale.x, alignmentScale.y, alignmentScale.z],
      maximumAcrossFamilyMatrixResidual,
    };
    const skinClusterBoneNames = new Set(
      model.mesh.skeleton.bones.map(bone => originalKevinBoneName(bone)),
    );
    const modelJointHierarchy = [...model.bones.values()].map(bone => {
      const name = originalKevinBoneName(bone);
      return {
        name,
        parent: bone.parent?.isBone ? originalKevinBoneName(bone.parent) : null,
        skinClusterMember: skinClusterBoneNames.has(name),
      };
    }).sort((a, b) => a.name.localeCompare(b.name));
    const modelJointNames = modelJointHierarchy.map(joint => joint.name);
    const animationJointNames = [...first.byName.keys()].sort();
    const omittedAnimationJoints = animationJointNames.filter(name => !model.bones.has(name));
    const omittedAnimationJointEvidence = omittedAnimationJoints.map(name => {
      const bone = first.byName.get(name);
      const trackUses = records.flatMap(value =>
        parsedClips.get(value.record.sha256).trackAudit.tracks
          .filter(track => track.nodeName === name)
          .map(track => ({ clipSha256: value.record.sha256, channel: track.channel })),
      );
      return {
        name,
        parent: bone?.parent?.isBone ? originalKevinBoneName(bone.parent) : null,
        modelSkinClusterMember: skinClusterBoneNames.has(name),
        mappedAnatomicalJoint: mappings.some(mapping => mapping.sourceId === name),
        animationTrackCount: trackUses.length,
        animationClipCount: new Set(trackUses.map(track => track.clipSha256)).size,
        animatedChannels: Object.fromEntries(
          [...new Set(trackUses.map(track => track.channel))].sort().map(channel => [
            channel, trackUses.filter(track => track.channel === channel).length,
          ]),
        ),
      };
    });
    const omittedMappedJoints = mappings
      .map(mapping => mapping.sourceId)
      .filter(name => !model.bones.has(name));
    if (omittedMappedJoints.length !== 0)
      throw new Error("Kevin source model omits mapped anatomical joints: " +
        familyKey + " " + omittedMappedJoints.join(", "));
    sourceModelEvidence[familyKey] = {
      modelSha256: modelHash,
      modelHierarchy: {
        modelJointCount: modelJointNames.length,
        animationJointCount: animationJointNames.length,
        modelJointNames,
        modelJointHierarchy,
        skinClusterBoneNames: [...skinClusterBoneNames].sort(),
        animationJointNames,
        omittedAnimationJoints,
        omittedAnimationJointEvidence,
        omittedMappedJoints,
      },
      sourceMeshVertexCount: model.mesh.geometry.getAttribute("position").count,
      sourceSkinClusterCount: bindEvidence.skinClusterCount,
      maximumBindResidual: bindEvidence.maximumBindResidual,
      maximumMappedRestTranslationMeters: bindEvidence.maximumRestTranslationMeters,
      maximumMappedRestAngleRadians: bindEvidence.maximumRestAngleRadians,
      familyRootAlignment: rootAlignmentEvidence,
    };
    const sourceRig = createHumanRestDescriptor(graph,
      sha256(Buffer.from(JSON.stringify(first.rest.filter(joint =>
        mappings.some(mapping => mapping.sourceId === joint.name))))),
      mappings.map(mapping => {
        const sourceJoint = first.restByName.get(mapping.sourceId);
        return {
          targetJointId: mapping.targetId, nodeId: mapping.sourceId,
          worldPosition: sourceJoint.position, worldRotation: sourceJoint.rotation,
        };
      }), { sourceMapping: mappings });
    const profile = createRetargetProfile(sourceRig, targetRig, mappings);
    if (profile.calibrations.length !== 49)
      throw new Error("Incomplete source anatomical profile for " + familyKey);
    familyProfiles[familyKey] = {
      profile, sourceRig, mappings, representative: first,
      calibrationCount: profile.calibrations.length,
      sourceRestSha256: sourceRig.identitySha256,
      targetRestSha256: targetRig.identitySha256,
      rootAlignment: rootAlignmentEvidence,
    };
    mappedSourceNames.push(...mappings.map(mapping => mapping.sourceId));

    // Compare every unique clip's mapped rest to its independent family rig.
    for (const item of records) {
      for (const mapping of mappings) {
        const expectedRest = first.restByName.get(mapping.sourceId);
        const actualRest = item.restByName.get(mapping.sourceId);
        const positionError = Math.hypot(...expectedRest.position.map((v, i) => v - actualRest.position[i]));
        const qa = expectedRest.rotation, qb = actualRest.rotation;
        const dot = Math.min(1, Math.abs(qa.reduce((sum, v, i) => sum + v * qb[i], 0)));
        const angle = 2 * Math.acos(dot);
        if (positionError > 1e-4 || angle > 2e-3)
          throw new Error("Mapped source rest differs within " + familyKey + ": " +
            item.record.paths[0].path + " -> " + mapping.sourceId +
            " (" + positionError + "m, " + angle + "rad)");
      }
    }
  }

  const clipReports = [];
  const independentFidelitySamples = [];
  const independentFidelityByFamily = new Map();
  for (const [hash, item] of parsedClips) {
    const { record, parsed, byName, clip, rest, trackAudit } = item;
    const invalidTracks = trackAudit.tracks.filter(track => !track.finiteValues ||
      track.duplicateTimeCount > 0 || track.nonMonotonicTimeCount > 0);
    if (trackAudit.trackCount === 0 || invalidTracks.length > 0)
      throw new Error("Invalid or non-monotonic animation tracks: " + record.paths[0].path +
        " " + JSON.stringify({ trackCount: trackAudit.trackCount,
          invalidTracks: invalidTracks.slice(0, 24).map(track => ({
            trackName: track.trackName, channel: track.channel, keyCount: track.keyCount,
            duplicateTimeCount: track.duplicateTimeCount,
            duplicateKeySamples: track.duplicateKeySamples,
            nonMonotonicTimeCount: track.nonMonotonicTimeCount,
            nonMonotonicKeySamples: track.nonMonotonicKeySamples,
            finiteValues: track.finiteValues,
            startTimeSeconds: track.startTimeSeconds, endTimeSeconds: track.endTimeSeconds,
          })) }));
    const familyKey = record.sex + ":" + record.variant;
    const family = familyProfiles[familyKey];
    if (!family) throw new Error("No calibrated source family " + familyKey);
    const nativeTimes = clip.tracks.flatMap(track => Array.from(track.times))
      .filter(time => Number.isFinite(time) && time >= 0 && time <= clip.duration)
      .map(time => Math.round(time * 1e7) / 1e7);
    const distinctTimes = [...new Set(nativeTimes)].sort((a, b) => a - b);
    const midpoints = distinctTimes.slice(1).map((time, index) =>
      (distinctTimes[index] + time) / 2);
    const sampleTimes = [...new Set([0, clip.duration, ...distinctTimes, ...midpoints])]
      .sort((a, b) => a - b);
    if (sampleTimes.length > 4096)
      throw new Error("Source key/midpoint sample budget exceeded: " + record.paths[0].path);
    const mixer = new THREE.AnimationMixer(parsed);
    const action = mixer.clipAction(clip);
    action.play(); action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true;
    const propSamples = [];
    const motionSamples = [];
    const clipIndependentFidelitySamples = [];
    let evaluatedSamples = 0;
    for (const timeSeconds of sampleTimes) {
      mixer.setTime(timeSeconds);
      parsed.updateMatrixWorld(true);
      const sourceRotations = new Map(family.mappings.map(mapping => {
        const q = byName.get(mapping.sourceId).getWorldQuaternion(new THREE.Quaternion()).normalize();
        return [mapping.sourceId, [q.x, q.y, q.z, q.w]];
      }));
      const pose = retargetWorldPose(
        family.profile, targetRig, sourceRotations,
        family.sourceRig.identitySha256, "source-anatomical",
      );
      if (pose.length !== 49 || pose.some(joint =>
        !joint.rotation || joint.rotation.length !== 4 ||
        joint.rotation.some(value => !Number.isFinite(value))))
        throw new Error("Non-finite retargeted pose: " + record.paths[0].path);
      const sourceBones = [...byName.values()].map(bone => {
        const p = bone.getWorldPosition(new THREE.Vector3());
        const q = bone.getWorldQuaternion(new THREE.Quaternion()).normalize();
        return {
          id: originalKevinBoneName(bone),
          parentId: bone.parent?.isBone ? originalKevinBoneName(bone.parent) : null,
          position: [p.x, p.y, p.z],
          rotation: [q.x, q.y, q.z, q.w],
        };
      });
      propSamples.push(measureKevinHandPropSample({ timeSeconds, sourceBones }));
      // Run the exact production Studio FK + pose-corrective path before
      // comparing pelvis-relative animated motion against source transforms.
      fk.applyRestDeltas(pose);
      correctives.applyAnimationSamples(pose);
      spike.character.root.updateMatrixWorld(true);
      const targetCurrent = graph.joints.map(joint => {
        const bone = spike.bones.get(joint.id);
        const p = bone.getWorldPosition(new THREE.Vector3());
        const q = bone.getWorldQuaternion(new THREE.Quaternion()).normalize();
        return {
          id: joint.id, parentId: joint.parentId,
          position: [p.x, p.y, p.z], rotation: [q.x, q.y, q.z, q.w],
        };
      });
      // This evaluator uses only sampled world transforms and immutable rest
      // data. It does not receive the profile, calibration or retarget outputs.
      const independentSample = measureKevinIndependentFidelity({
        timeSeconds,
        sourceCurrent: sourceBones,
        targetCurrent,
        sourceRest: rest,
        targetRest: targetRestSamples.map(joint => ({
          targetJointId: joint.id,
          worldPosition: joint.restWorldPosition,
          worldRotation: joint.restWorldRotation,
          shaftWorld: joint.shaftWorld,
          secondaryWorld: joint.secondaryWorld,
        })),
        sourceRestFrames: family.sourceRig.joints.map(joint => ({
          sourceId: joint.id,
          shaftWorld: joint.shaftWorld,
          secondaryWorld: joint.secondaryWorld,
        })),
        mappings: family.mappings,
        targetHierarchy: graph.joints,
        targetPelvisId: graph.joints.find(joint => joint.role === "pelvis")?.id,
        targetNeckId: graph.joints.find(joint => joint.role === "neck")?.id,
      });
      independentFidelitySamples.push(independentSample);
      clipIndependentFidelitySamples.push(independentSample);
      const familySamples = independentFidelityByFamily.get(familyKey) ?? [];
      familySamples.push(independentSample);
      independentFidelityByFamily.set(familyKey, familySamples);
      const motionSample = measureKevinRestMotionDecomposition({
        timeSeconds,
        sourceCurrent: sourceBones,
        targetCurrent,
        sourceRest: rest,
        targetRest: targetRestSamples,
        mappings: family.mappings,
        profile: family.profile,
      });
      if (!Number.isFinite(motionSample.pelvisRootTranslationMotionResidualMeters) ||
          motionSample.joints.some(joint =>
            !Number.isFinite(joint.animatedAngularMotionResidualDegrees) ||
            !Number.isFinite(joint.animatedPositionMotionResidualMeters) ||
            !Number.isFinite(joint.restPositionResidualMeters)))
        throw new Error("Non-finite source/target motion decomposition: " + record.paths[0].path);
      motionSamples.push(motionSample);
      evaluatedSamples++;
    }
    mixer.stopAllAction();
    mixer.uncacheClip(clip);
    mixer.uncacheRoot(parsed);
    clipReports.push({
      sha256: hash,
      sex: record.sex,
      modelVariantSha256: record.variant,
      familyKey,
      paths: record.paths,
      fbxVersion: record.fbxVersion,
      durationSeconds: clip.duration,
      sampleCount: sampleTimes.length,
      evaluatedRetargetPoseSamples: evaluatedSamples,
      trackAudit,
      sourceTrackKeyNormalization: item.trackNormalization,
      sourceHandPropTrajectory: summarizeKevinHandPropSamples(propSamples),
      productionTransferMotionConsistency: summarizeKevinRestMotionDecomposition(motionSamples),
      independentSourceTargetFidelity: summarizeKevinIndependentFidelity(clipIndependentFidelitySamples),
      restSignatureSha256: sha256(Buffer.from(JSON.stringify(rest.filter(joint =>
        family.mappings.some(mapping => mapping.sourceId === joint.name))))),
    });
  }

  const restProportionEvidenceByFamily = Object.fromEntries(
    Object.keys(familyProfiles).map(familyKey => {
      const representative = clipReports.find(clip => clip.familyKey === familyKey);
      if (!representative)
        throw new Error("Missing representative clip for rest proportion evidence " + familyKey);
      const evidence = Object.fromEntries(
        Object.entries(representative.productionTransferMotionConsistency.byJoint).map(([key, joint]) => [
          key,
          {
            sourceId: joint.sourceId,
            targetId: joint.targetId,
            sourceSegmentLengthMeters: joint.sourceSegmentLengthMeters.mean,
            targetSegmentLengthMeters: joint.targetSegmentLengthMeters.mean,
            targetToSourceSegmentLengthRatio: joint.segmentLengthRatio.mean,
            restPositionResidualMeters: joint.restPositionResidualMeters.mean,
            restWorldRotationResidualDegrees: joint.restWorldRotationResidualDegrees.mean,
          },
        ]),
      );
      return [familyKey, evidence];
    }),
  );
  const report = {
    schemaVersion: 1,
    kind: "kevin-five-pack-source-retarget-audit",
    generatedAt: new Date().toISOString(),
    source: {
      archiveCount: archives.length,
      archiveSha256: archives.map(archive => ({ name: archive.name, sha256: archive.sha256 })),
      ...manifest,
    },
    sourceModelEvidence,
    familyProfiles: Object.fromEntries(Object.entries(familyProfiles).map(([key, value]) => [
      key, {
        calibrationCount: value.calibrationCount,
        sourceRestSha256: value.sourceRestSha256,
        targetRestSha256: value.targetRestSha256,
        modelEvidence: sourceModelEvidence[key],
      },
    ])),
    totals: {
      uniqueAnimationClipsParsed: clipReports.length,
      parsedMaleUniqueClips: clipReports.filter(clip => clip.sex === "Male").length,
      parsedFemaleUniqueClips: clipReports.filter(clip => clip.sex === "Female").length,
      sourceModelVariantsParsed: parsedModels.size,
      calibratedSourceFamilies: Object.keys(familyProfiles).length,
      synchronizedSourceRetargetSamples: clipReports.reduce((sum, clip) => sum + clip.sampleCount, 0),
      evaluatedRetargetPoseSamples: clipReports.reduce((sum, clip) => sum + clip.evaluatedRetargetPoseSamples, 0),
    },
    clips: clipReports,
    restProportionEvidenceByFamily,
    independentSourceTargetFidelity: summarizeKevinIndependentFidelity(independentFidelitySamples),
    independentSourceTargetFidelityByFamily: Object.fromEntries(
      [...independentFidelityByFamily].map(([key, samples]) =>
        [key, summarizeKevinIndependentFidelity(samples)],
      ),
    ),
    acceptance: {
      archiveIntegrity: true,
      binaryFbxAndVersionValidation: true,
      skeletonTopologyAndMappedRestValidation: true,
      fourIndependentSexAndModelProfiles: Object.keys(familyProfiles).length === 4,
      allUniqueClipsParsedAndRetargetEvaluated: clipReports.length === 399,
      independentWorldTransformFidelity: "MEASURED_FROM_SOURCE_AND_TARGET_WORLD_TRANSFORMS_WITHOUT_RETARGET_PROFILE_INPUT",
      sourceRootTrajectory: "SOURCE_B-ROOT_TRAJECTORY_MEASURED; TARGET_ACTOR_ROOT_TRAJECTORY_NOT_EVALUATED",
      sourceVsTargetRenderedFidelity: "NOT_EVALUATED",
      productionTransferMotionConsistency: "MEASURED_WITH_PRODUCTION_RETARGET_AND_STUDIO_FK; NOT_INDEPENDENT_FIDELITY_PROOF",
      independentEndEffectorAndSkinSurfaceFidelity: "NOT_EVALUATED",
      weaponContactAndReleaseAcceptance: "NOT_EVALUATED",
    },
  };
  await mkdir(dirname(reportPath), { recursive: true });
  await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({
    reportPath,
    archives: archives.length,
    fbxPaths: manifest.totals.fbxPaths,
    uniqueMaleClips: report.totals.parsedMaleUniqueClips,
    uniqueFemaleClips: report.totals.parsedFemaleUniqueClips,
    sourceModelVariantsParsed: report.totals.sourceModelVariantsParsed,
    calibratedSourceFamilies: report.totals.calibratedSourceFamilies,
    evaluatedRetargetPoseSamples: report.totals.evaluatedRetargetPoseSamples,
    acceptance: report.acceptance,
  }, null, 2));
} finally {
  if (server) await server.close();
  await rm(tempRoot, { recursive: true, force: true });
}
