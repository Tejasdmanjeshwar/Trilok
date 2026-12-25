/** The movement stick: from which share of its travel it sprints, and the
 * lower one it stops at (a thumb resting on the line does not flicker). */
export const STICK_SPRINT={from:.75,until:.62};
/** Its pace (m/s) by its travel, as corners: a walk under the thumb, a run
 * at half way, all of it before the end. */
const PACES=[[.1,0],[.28,.85],[.5,2.4],[STICK_SPRINT.from,4],[.95,5.35]] as const;
export function stickPace(r:number):number {
  let [x,v]:readonly [number,number]=PACES[0];
  for(const [at,pace] of PACES){
    if(r<=at)return at===x?v:v+(pace-v)*(r-x)/(at-x);
    x=at;v=pace;
  }
  return v;
}
/** How far the thumb moves the stick to its end (px): a small roll of the
 * thumb, not a drag. */
export function stickReach(width:number,height:number){
  return Math.min(64,Math.max(52,Math.min(width,height)*.095));
}
export function thumbReach(width:number,height:number){
  return Math.min(104,Math.max(68,Math.min(width,height)*.15));
}

export function aimDrag(dx:number,dy:number,reach:number,mirrored:boolean,xRoom=Infinity,yRoom=Infinity){
  // Small adjustments near the torso, faster travel toward the extremities.
  const axis=(v:number,room:number)=>{
    const span=Math.min(reach,Math.max(28,room-8));
    const distance=Math.max(0,Math.abs(v)/span-.035);
    return Math.sign(v)*Math.min(3,distance*(.95+distance*.9));
  };
  return {x:axis(dx,xRoom),y:axis(-dy,yRoom),cancel:(mirrored?dx:-dx)>reach*1.6};
}

export function modeSelector(mode:string){
  const select=document.createElement("select");
  select.setAttribute("aria-label","Control mode · changing restarts the duel");
  select.title="Changing controls restarts the duel";
  for(const [id,label] of [["hybrid","Hybrid"],["classic","Classic"],["direct","Manual"]] as const){
    select.add(new Option(label,id,false,id===mode));
  }
  select.onchange=()=>{
    const url=new URL(location.href);
    url.searchParams.set("controls",select.value);
    location.assign(url.href);
  };
  return select;
}
