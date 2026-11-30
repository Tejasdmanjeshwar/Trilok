import {composeCanonicalPoseLayers,type AnatomicalGraphV1,type SampledJointV1}
  from "@trilok/character-core";
import type {EquipmentChoice} from "./StudioTwoHandGrip";

/** Hands that hold something for an equipment choice. A single sword uses
 * its own hand; shields, two-hand weapons, bows and thrown props use both. */
export function fullBodyGripHands(equipment:EquipmentChoice):readonly ("left"|"right")[] {
  if(equipment==="none")return [];
  if(equipment==="left"||equipment==="right")return [equipment];
  return ["left","right"];
}

/** Finger joints of the given hands (the palm and wrist stay with the clip). */
export function gripFingerJoints(graph:AnatomicalGraphV1,
  hands:readonly ("left"|"right")[]):readonly string[] {
  return graph.joints.filter(j=>j.role.startsWith("finger_")&&
    hands.some(hand=>j.id.includes("arm["+hand+","))).map(j=>j.id);
}

/**
 * C6.5 full-body clips own every joint, but their fingers are posed for
 * empty or differently shaped hands. A held prop is fitted once, against the
 * static grip, to the palm socket, so the holding fingers keep that fitted
 * grip while the clip moves the rest of the body. Nothing else changes.
 */
export function withHeldGrip(graph:AnatomicalGraphV1,samples:readonly SampledJointV1[],
  captured:readonly SampledJointV1[],fingers:readonly string[]):readonly SampledJointV1[] {
  if(!fingers.length||!captured.length)return samples;
  const wanted=new Set(fingers);
  const pose=captured.filter(j=>wanted.has(j.jointId));
  if(!pose.length)return samples;
  return composeCanonicalPoseLayers(graph,samples,[{mode:"override",priority:100,
    weight:1,joints:pose.map(j=>j.jointId),pose}]);
}
