export const defaults = {
  up:"KeyW", down:"KeyS", left:"KeyA", right:"KeyD", sprint:"ShiftLeft", jump:"Space",
  lock:"KeyQ", dodge:"AltLeft", strike:"KeyJ", guard:"KeyK", kick:"KeyF", technique:"KeyR",
  special:"KeyE", bow:"Digit1", sword:"Digit2", hands:"KeyG", swap:"KeyX", pickup:"KeyT", wheel:"Tab", heavy:"KeyH",
  panLeft:"ArrowLeft", panRight:"ArrowRight", panUp:"ArrowUp", panDown:"ArrowDown",
  cancel:"KeyC", camera:"KeyV"
};
export type Action = keyof typeof defaults;
export type Intent = {action:Action; phase:"down"|"up"|"cancel"; time:number};
export type Branch = "light"|"heavy"|"charged"|"kick"|"technique"|"special"|"running"|"descending"|"evade";
export function branch(ms:number):Branch {
  return ms>650?"charged":ms>=200?"heavy":"light";
}
// Each edge still needs approval from the encounter's equipment and energy rules.
const attacks:Record<Branch,string[]> = {
  light:["rapid_slash","slash"], heavy:["heavy_crush"], charged:["charged_crush"],
  kick:["kick"], technique:["thrust"], special:["feint_slash"],
  running:["thrust"], descending:["heavy_crush"], evade:["slash"]
};
export function resolveBranch(kind:Branch, last:string, legal:readonly string[]) {
  const next = kind==="light" && last==="rapid_slash" ? ["slash"] :
    kind==="light" && last==="slash" ? ["thrust","slash"] : attacks[kind];
  return next.find(move=>legal.includes(move));
}

export class DirectIntent {
  readonly owners=new Map<string,Action>();
  readonly events:Intent[]=[];
  x=0;
  y=0;
  held(a:Action) { for(const value of this.owners.values()) if(value===a)return true; return false; }
  press(id:string,action:Action,time:number) {
    if(this.owners.has(id))return;
    if(!this.held(action))this.events.push({action,phase:"down",time});
    this.owners.set(id,action);
  }
  release(id:string,time:number,cancel=false) {
    const action=this.owners.get(id);
    if(!action)return;
    this.owners.delete(id);
    if(!this.held(action))this.events.push({action,phase:cancel?"cancel":"up",time});
  }
  clear(){
    this.owners.clear();
    this.events.length=0;
    this.x=this.y=0;
  }
  axis(){
    const x=this.x+Number(this.held("right"))-Number(this.held("left"));
    const y=this.y+Number(this.held("up"))-Number(this.held("down"));
    const length=Math.max(1,Math.hypot(x,y));
    return {x:x/length,y:y/length};
  }
}
