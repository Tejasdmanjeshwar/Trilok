/** Source B-hips motion expressed as a presentation-only C1 root/pelvis offset.
 * The caller must first prove that the source B-root world transform is static;
 * otherwise actor travel and pelvis pose cannot safely be conflated.
 */
export const KEVIN_VISUAL_PELVIS_OFFSET_EPSILON_METERS = 1e-4;
export const KEVIN_MAX_VISUAL_PELVIS_OFFSET_METERS = 0.25;

export function deriveVisualPelvisOffsets(
  sourceWorldPositions,
  {
    motionEpsilonMeters = KEVIN_VISUAL_PELVIS_OFFSET_EPSILON_METERS,
    maxComponentMeters = KEVIN_MAX_VISUAL_PELVIS_OFFSET_METERS,
  } = {},
) {
  if (!Array.isArray(sourceWorldPositions) || sourceWorldPositions.length < 2 ||
      !Number.isFinite(motionEpsilonMeters) || motionEpsilonMeters < 0 ||
      !Number.isFinite(maxComponentMeters) || maxComponentMeters <= 0) {
    throw new Error("Invalid Kevin source pelvis position series");
  }
  const origin = sourceWorldPositions[0];
  if (!Array.isArray(origin) || origin.length !== 3 ||
      !origin.every(Number.isFinite)) {
    throw new Error("Invalid Kevin source pelvis origin");
  }
  let maxDisplacementMeters = 0;
  let maxAbsComponentMeters = 0;
  const offsets = sourceWorldPositions.map((position) => {
    if (!Array.isArray(position) || position.length !== 3 ||
        !position.every(Number.isFinite)) {
      throw new Error("Invalid Kevin source pelvis position");
    }
    const offset = position.map((value, axis) => value - origin[axis]);
    const distance = Math.hypot(...offset);
    maxDisplacementMeters = Math.max(maxDisplacementMeters, distance);
    maxAbsComponentMeters = Math.max(
      maxAbsComponentMeters, ...offset.map(Math.abs),
    );
    return offset;
  });
  if (maxAbsComponentMeters > maxComponentMeters) {
    throw new Error("Kevin visual pelvis offset exceeds the canonical FK limit");
  }
  const hasMotion = maxDisplacementMeters > motionEpsilonMeters;
  return {
    offsets: hasMotion ? offsets : offsets.map(() => [0, 0, 0]),
    hasMotion,
    maxDisplacementMeters,
    maxAbsComponentMeters,
  };
}
