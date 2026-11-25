export type ThrowingGripContactMetrics = Readonly<{
  nearestByRegionMeters: Readonly<Record<string, number>>;
  maximumPenetrationMeters: number;
  supportedDigits: number;
  thumbContact: boolean;
}>;

export function scoreThrowingGripContact(
  contact: ThrowingGripContactMetrics, flexionFactor: number,
  attachmentOffsetMeters=0,
): number {
  if (!Number.isFinite(flexionFactor) || flexionFactor < 0 || flexionFactor > 1 ||
      !Number.isFinite(attachmentOffsetMeters)||Math.abs(attachmentOffsetMeters)>.025+1e-8 ||
      !Number.isFinite(contact.maximumPenetrationMeters) ||
      !Number.isFinite(contact.supportedDigits) ||
      !Object.values(contact.nearestByRegionMeters).every(Number.isFinite))
    return Number.POSITIVE_INFINITY;
  const penetrationExcess=Math.max(0,contact.maximumPenetrationMeters-0.003);
  const supportDeficit=Math.max(0,3-contact.supportedDigits);
  const thumbDeficit=contact.thumbContact?0:1;
  const digitGapCost=Object.entries(contact.nearestByRegionMeters)
    .filter(([region])=>region!=="palm")
    .reduce((sum,[,gap])=>sum+Math.min(Math.max(0,gap),0.03),0);
  // Lexicographic priority: any candidate satisfying every hard acceptance
  // threshold outranks every candidate that violates even one threshold.
  const acceptancePenalty=isThrowingGripContactAccepted(contact)?0:1;
  return acceptancePenalty+penetrationExcess*100+supportDeficit*0.25+
    thumbDeficit*0.25+digitGapCost*0.01+(1-flexionFactor)*0.00001+
    Math.abs(attachmentOffsetMeters)*0.01;
}

export function isThrowingGripContactAccepted(
  contact: ThrowingGripContactMetrics,
): boolean {
  return Number.isFinite(contact.maximumPenetrationMeters) &&
    contact.maximumPenetrationMeters<=0.003 && contact.supportedDigits>=3 &&
    contact.thumbContact &&
    Object.values(contact.nearestByRegionMeters).every(Number.isFinite);
}

export type ThrowingGripFitCandidate = Readonly<{
  source: "authored" | "c5";
  flexionFactor: number;
  attachmentOffsetMeters:number;
  contact: ThrowingGripContactMetrics;
}>;

export type SelectedThrowingGripFitCandidate = ThrowingGripFitCandidate &
  Readonly<{ accepted: boolean; cost: number }>;

/** Select the best measured grip without discarding Kevin's authored fingers.
 * The source-authored pose is supplied first and wins exact ties; a C5
 * finger-only correction is selected only when its measured contact is better.
 */
export function chooseBestThrowingGripFitCandidate(
  candidates: readonly ThrowingGripFitCandidate[],
): SelectedThrowingGripFitCandidate | undefined {
  let best: SelectedThrowingGripFitCandidate | undefined;
  for (const candidate of candidates) {
    const accepted = isThrowingGripContactAccepted(candidate.contact);
    const cost = scoreThrowingGripContact(candidate.contact,
      candidate.flexionFactor,candidate.attachmentOffsetMeters);
    if (!Number.isFinite(cost)) continue;
    if (!best || (accepted && !best.accepted) ||
        (accepted === best.accepted && cost < best.cost)) {
      best = Object.freeze({ ...candidate, accepted, cost });
    }
  }
  return best;
}
