export type ThrowingHandSide = "left" | "right";

/** Source-authoritative grip classification for bundled C6.4 throwing clips.
 * The empty/neutral case is explicit; missing IDs never inherit "right". */
export type C64ThrowingHandAssignment =
  | Readonly<{ kind: "neutral"; holdingHands: readonly []; throwingHand: null }>
  | Readonly<{ kind: "single"; holdingHands: readonly [ThrowingHandSide]; throwingHand: ThrowingHandSide }>
  | Readonly<{ kind: "two-handed"; holdingHands: readonly [ThrowingHandSide, ThrowingHandSide];
      primaryHand: ThrowingHandSide; throwingHand: ThrowingHandSide }>;

const assignments: Readonly<Record<string, C64ThrowingHandAssignment>> = Object.freeze({
  "throwing-combat-idle": Object.freeze({
    kind: "neutral", holdingHands: Object.freeze([] as const), throwingHand: null,
  }),
  "throwing-spear-hold": Object.freeze({
    kind: "single", holdingHands: Object.freeze(["right"] as const), throwingHand: "right",
  }),
  "throwing-weapon-hold": Object.freeze({
    kind: "single", holdingHands: Object.freeze(["right"] as const), throwingHand: "right",
  }),
  "throwing-boomerang-hold": Object.freeze({
    kind: "single", holdingHands: Object.freeze(["right"] as const), throwingHand: "right",
  }),
  "throwing-ball-hold": Object.freeze({
    kind: "single", holdingHands: Object.freeze(["right"] as const), throwingHand: "right",
  }),
});

function validSide(value: unknown): value is ThrowingHandSide {
  return value === "left" || value === "right";
}

/** Resolve and validate one exact bundled clip assignment. No default hand. */
export function getC64ThrowingHandAssignment(clipId: string): C64ThrowingHandAssignment {
  const assignment = assignments[clipId];
  if (!assignment) throw new Error("Missing C6.4 throwing hand metadata: " + clipId);
  if (assignment.kind === "neutral") {
    if (assignment.holdingHands.length !== 0 || assignment.throwingHand !== null)
      throw new Error("Invalid neutral throwing hand metadata: " + clipId);
  } else if (assignment.kind === "single") {
    if (assignment.holdingHands.length !== 1 ||
        !validSide(assignment.holdingHands[0]) || !validSide(assignment.throwingHand))
      throw new Error("Invalid single-hand throwing metadata: " + clipId);
  } else if (assignment.kind === "two-handed") {
    const [first, second] = assignment.holdingHands;
    if (assignment.holdingHands.length !== 2 || !validSide(first) ||
        !validSide(second) || first === second || !validSide(assignment.primaryHand) ||
        !assignment.holdingHands.includes(assignment.primaryHand) ||
        !validSide(assignment.throwingHand))
      throw new Error("Invalid two-hand throwing metadata: " + clipId);
  } else {
    throw new Error("Unknown C6.4 throwing hand mode: " + clipId);
  }
  return assignment;
}

/** All actual contact hands, in stable primary-then-secondary order. */
export function getC64ThrowingContactHands(
  assignment: C64ThrowingHandAssignment,
): readonly ThrowingHandSide[] {
  return assignment.kind === "neutral" ? [] : assignment.holdingHands;
}

/** Hand owning the rigid prop socket; neutral clips have no prop socket. */
export function getC64ThrowingPrimaryHand(
  assignment: C64ThrowingHandAssignment,
): ThrowingHandSide | undefined {
  if (assignment.kind === "neutral") return undefined;
  return assignment.kind === "single" ? assignment.holdingHands[0] : assignment.primaryHand;
}
