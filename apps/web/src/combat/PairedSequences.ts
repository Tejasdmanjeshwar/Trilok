import {validatePaired,type PairedSequence} from "./PairedSequence";

const TRUNK=["torso","abdomen"] as const;
const ON_MS=820,OUT_MS=ON_MS+360,AFTER_MS=560;

/**
 * Owner (26 Dec): now and then a blade that cuts deep stays in the wound. The
 * hands keep hold of it, a foot goes against the body for support, and it is
 * pulled out by force.
 */
const PULL_FREE:PairedSequence={
  id:"pull-free",kind:"stuck-weapon",perFight:1,
  // Deep: this share of a whole life in one blow. (A body blow that kills lets
  // go: the body falls off it.)
  start:{regions:TRUNK,minShare:.2,minSpill:.75,left:{above:0},chance:{chop:.2,stab:.2,cut:.1}},
  grip:{depth:{chop:.05,stab:.13,cut:.035},shift:.3,clear:.1,fromMs:ON_MS,outMs:OUT_MS,pace:.12},
  durationMs:OUT_MS,
  cues:[
    {id:"kick",atMs:0,type:"strike",motion:"rapid_melee",move:{hero:"kick",enemy:"rakshasa_kick"},
      reachMeters:1.4,landsMs:ON_MS,stepMs:180,restMs:AFTER_MS},
    // The pull that does not free it.
    {id:"tug",atMs:300,type:"jolt",who:"by",way:"back",deg:9},
    {id:"tugged",atMs:300,type:"jolt",who:"foe",way:"back",deg:7},
    // The foot is on it: it pushes, the arms and the back pull.
    {id:"push",atMs:ON_MS,type:"jolt",who:"foe",way:"on",deg:6},
    {id:"pull",atMs:ON_MS,type:"jolt",who:"by",way:"back",deg:8},
    {id:"foot",atMs:ON_MS,type:"contact",power:.35},
    {id:"said",atMs:ON_MS,type:"note",text:"puts a foot against the {foe} and pulls"},
  ],
  brace:{onto:TRUNK,fromMs:ON_MS-200,onMs:ON_MS},
  ends:[
    {type:"let_go"},
    {type:"jolt",who:"by",way:"back",deg:7},
    {type:"bleed",spill:.8},
    {type:"shake",shake:.16,kick:.2},
    {type:"harm",share:.03},
    {type:"reel",sendsMps:1.5,how:"as the weapon comes out"},
  ],
  afterMs:AFTER_MS,
  says:{by:"WEAPON STUCK · PULLING IT OUT",foe:"ITS WEAPON IS STUCK IN YOU",label:"Weapon stuck",why:"a weapon is stuck",
    starts:"its {weapon} stays in the {foe}'s {region} ({edge})",
    done:"pulls its weapon out of the {foe}",broken:"its weapon is torn loose from the {foe}"},
};
/** In the head it is the last blow, near the end of a life. */
const PULL_FREE_HEAD:PairedSequence={...PULL_FREE,id:"pull-free-head",
  start:{...PULL_FREE.start,regions:["head","neck"],left:{atMost:.3},chance:{chop:.45,stab:.45,cut:.45}},
  ends:PULL_FREE.ends.map(act=>act.type==="harm"?{...act,share:"all"}:act),
  says:{...PULL_FREE.says,starts:"its {weapon} stays in the {foe}'s {region} ({edge}, the last blow)"}};

/** Every sequence two fighters can play together; the first that a blow fits is the one. */
export const PAIRED_SEQUENCES:readonly PairedSequence[]=[PULL_FREE,PULL_FREE_HEAD];
PAIRED_SEQUENCES.forEach(validatePaired);
