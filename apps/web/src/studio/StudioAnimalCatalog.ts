/** Animals shown in the Studio. Data only: no Three.js and no model bytes, so
 * the game can read the same clip names and uses later. Adding an animal is
 * one entry here plus its GLB in assets/animals. */
export const ANIMAL_USES={ride:"Ride",battle:"Battle",war:"War"} as const;
export type AnimalUse=keyof typeof ANIMAL_USES;

export interface StudioAnimalClip {
  /** Animation name inside the GLB. */
  readonly name:string;
  readonly label:string;
  /** Cyclic clips loop by default; the others play once and hold. */
  readonly loop:boolean;
  /** Where the clip is meant to be used; empty for calm, off-duty clips. */
  readonly uses:readonly AnimalUse[];
}
export interface StudioAnimal {
  readonly id:string;
  readonly label:string;
  /** Rest height in metres as authored; the model is shown at real scale. */
  readonly heightMeters:number;
  /** Resolves the bundled model address. */
  readonly modelUrl:()=>string;
  readonly clips:readonly StudioAnimalClip[];
}

export const STUDIO_ANIMALS:readonly StudioAnimal[]=[{
  id:"asian-elephant",label:"Asian elephant",heightMeters:2.88,
  modelUrl:()=>new URL("../../../../assets/animals/asian-elephant.glb",import.meta.url).href,
  clips:[
    {name:"Idle",label:"Idle",loop:true,uses:["ride","battle","war"]},
    {name:"LookAround",label:"Look around",loop:true,uses:["ride"]},
    {name:"Walk",label:"Walk",loop:true,uses:["ride","war"]},
    {name:"Trot",label:"Trot",loop:true,uses:["ride","war"]},
    {name:"Run",label:"Run · charge",loop:true,uses:["ride","battle","war"]},
    {name:"Jump",label:"Jump",loop:false,uses:["ride"]},
    {name:"Attack",label:"Attack",loop:false,uses:["battle","war"]},
    {name:"Hit",label:"Take a hit",loop:false,uses:["battle","war"]},
    {name:"Call",label:"Trumpet call",loop:false,uses:["battle","war"]},
    {name:"Die",label:"Fall",loop:false,uses:["battle","war"]},
    {name:"Eat",label:"Eat",loop:true,uses:[]},
  ],
}];

export function clipsForUse(animal:StudioAnimal,use:AnimalUse|"all"):readonly StudioAnimalClip[] {
  return use==="all"?animal.clips:animal.clips.filter(clip=>clip.uses.includes(use));
}
