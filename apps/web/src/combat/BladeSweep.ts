import {sweepContact,type SweepSample} from "@trilok/combat";

/** A parked strike or a new hit in a chain may not have samples yet.
 * Never substitute a reach-only hit or reuse another blow's contact. */
export function resolveBladeSweep(sweep:{key:string;samples:readonly SweepSample[]},
  key:string,now:number,deadline:number){
  const hit=sweepContact(sweep.key===key?sweep.samples:[]);
  if(!hit.contact && now<deadline)return "wait";
  return hit;
}
