export type ThrowingGripContactMetrics = Readonly<{
  nearestByRegionMeters: Readonly<Record<string, number>>;
  maximumPenetrationMeters: number;
  supportedDigits: number;
  thumbContact: boolean;
}>;

export function scoreThrowingGripContact(
  contact: ThrowingGripContactMetrics, flexionFactor: number,
): number {
  if (!Number.isFinite(flexionFactor) || flexionFactor < 0.3 || flexionFactor > 1 ||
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
    thumbDeficit*0.25+digitGapCost*0.01+(1-flexionFactor)*0.00001;
}

export function isThrowingGripContactAccepted(
  contact: ThrowingGripContactMetrics,
): boolean {
  return Number.isFinite(contact.maximumPenetrationMeters) &&
    contact.maximumPenetrationMeters<=0.003 && contact.supportedDigits>=3 &&
    contact.thumbContact &&
    Object.values(contact.nearestByRegionMeters).every(Number.isFinite);
}
