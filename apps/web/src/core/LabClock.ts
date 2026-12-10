/**
 * The Gameplay Lab's clock (C6.6 rework R0). Normally the page clock. With
 * `?lab-step=<fps>` every rendered frame advances the game by exactly one
 * step of 1/fps s, whatever the real frame time: a slow (software-rendered)
 * test machine then plays the same frames a fast one would, so the feel
 * measurements (foot slide, defence timing, contact) are comparable.
 * Every game-time read in the Lab goes through labNow().
 */
let stepMs:number|null=null;
let virtual=0;
export function configureLabClock(search:string):void{
  const fps=Number(new URLSearchParams(search).get("lab-step"));
  stepMs=Number.isFinite(fps)&&fps>=10&&fps<=240?1000/fps:null;
  virtual=performance.now();
}
/** Game time now (ms). */
export function labNow():number{return stepMs===null?performance.now():virtual;}
/** A rendered frame: the game time it shows. */
export function labFrame(realNow:number):number{
  if(stepMs===null)return realNow;
  virtual+=stepMs;
  return virtual;
}
export const labFixedStepMs=():number|null=>stepMs;
