// Stick travel is a fraction of the device-specific comfortable thumb reach.
// Adjacent bands share endpoints, including the run/sprint boundary.
export function stickPace(r:number):number {
  if(r<=.08)return 0;
  if(r<=.30)return .85*(r-.08)/.22;
  if(r<=.60)return .85+1.35*(r-.30)/.30;
  if(r<=.90)return 2.2+1.8*(r-.60)/.30;
  return 4+1.35*Math.min(1,(r-.90)/.10);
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
