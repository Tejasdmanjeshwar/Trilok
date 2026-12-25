import {SelfCollisionView,bodyDefaults,bodySwitches,depthText} from "./studio/SelfCollisionView";
import type {SelfCollision} from "./studio/SelfCollision";
import type {Scene,Object3D} from "three";
import {PropContactOverlay} from "./studio/PropContactOverlay";

const options={shapes:"Weapon collision shapes",trails:"Weapon movement trails",
  markers:"Contact point markers",details:"Contact distance and diagnostics"};
const key="trilok.contactTools.v1";
export function contactTools(scene:Scene,review:boolean){
  const panel=document.createElement("details"),readout=document.createElement("output");
  panel.id="contact-tools";
  panel.innerHTML='<summary aria-label="Developer tools">DEV</summary><div><strong>Weapon contacts</strong></div>';
  document.querySelector(".tools")!.append(panel);
  readout.id="contact-distance";
  document.body.append(readout);
  panel.addEventListener("keydown",e=>e.stopPropagation());
  const flags={shapes:review,trails:review,markers:review,details:false};
  let overlay:PropContactOverlay|undefined;
  function sync(){
    if(Object.values(flags).some(Boolean))overlay??=new PropContactOverlay(scene,flags);
    else{overlay?.dispose();overlay=undefined;}
    readout.hidden=!flags.details;
  }
  for(const k of Object.keys(options) as (keyof typeof options)[]){
    const label=document.createElement("label"),input=document.createElement("input");
    input.type="checkbox";input.name=k;
    try{if(!review)flags[k]=localStorage.getItem(key+"."+k)==="true";}catch{/* Private browsing */}
    input.checked=flags[k];
    input.onchange=()=>{
      flags[k]=input.checked;sync();
      try{localStorage.setItem(key+"."+k,String(input.checked));}catch{/* Session only */}
    };
    label.append(input,options[k]);panel.querySelector("div")!.append(label);
  }
  const f=bodyDefaults(),view=new SelfCollisionView(scene,f);
  const status=document.createElement("output");
  status.id="body-distance";document.body.append(status);
  const box=panel.querySelector("div")!;
  box.insertAdjacentHTML("beforeend","<strong>Body clearance</strong>");
  bodySwitches(box,f,()=>{});
  sync();
  return {body(hero?:SelfCollision,enemy?:SelfCollision){
    const inspect=f.volumes||f.contacts||f.depth||f.targets;
    for(const actor of [hero,enemy])if(actor){
      actor.enabled=f.enabled;
      actor.inspect=inspect;
    }
    status.hidden=!f.depth;
    if(f.depth)status.textContent=[hero?"You · "+depthText(hero):"",enemy?"Opponent · "+depthText(enemy):""].join(" | ");
  },drawBody(hero?:SelfCollision,enemy?:SelfCollision){
    view.draw(hero,enemy);
  },get active(){return !!overlay;},update(ms:number,a:readonly Object3D[],b:readonly Object3D[]){
    const hits=overlay?.update(ms,a,b);
    if(flags.details){
      const h=hits?.sort((a,b)=>a.gapMeters-b.gapMeters)[0];
      readout.textContent=h?[h.a+" "+h.partA+" / "+h.b+" "+h.partB,
        (h.touching?"Overlap ":"Gap ")+(Math.abs(h.gapMeters)*100).toFixed(1)+" cm",
        h.relativeMps?h.relativeMps.length().toFixed(2)+" m/s":""].join(" · "):"Waiting for opposing melee weapons";
    }
    return hits;
  }};
}
