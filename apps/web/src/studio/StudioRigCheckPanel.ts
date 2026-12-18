import type {AnatomicalMotion} from "../characters/geometry/AnatomicalFK";
import {RIG_LIMBS,type RigLimb} from "./StudioRigCheck";
import type {RigCheckState,RigJointInfo,RigView,StudioRigCheckView} from "./StudioRigCheckView";

/**
 * C6.6 7b.0: the rig check's panel (owner, 18 Dec: production-grade
 * control, accessibility, UI and UX). Native controls only (switch, radio
 * group, grouped select, ranges, buttons), so keyboards, screen readers and
 * touch work as the platform intends:
 *  - every slider is labelled, reads in degrees with its limits, and says
 *    when it is held at a limit;
 *  - hand and foot targets move by buttons or arrow keys as well as by drag;
 *  - results are announced once per action through one polite live region,
 *    never per frame;
 *  - colour views carry a text legend and use colour-blind-safe ramps.
 * The panel updates in place: a control being used keeps its focus.
 */
export interface RigPanelHost{
  setRigCheck(on:boolean,listener?:(state:RigCheckState|null)=>void):StudioRigCheckView|undefined;
}

const DEG=180/Math.PI;
const MOTION_LABEL:Record<string,string>={flexion:"Flexion",abduction:"Abduction",rotation:"Rotation",opposition:"Opposition"};
const LIMB_LABEL:Record<RigLimb,string>={hand_left:"Left hand",hand_right:"Right hand",foot_left:"Left foot",foot_right:"Right foot"};
const VIEW_LABEL:Record<RigView,string>={skin:"Skin",weights:"Bone weights",deform:"Deformation"};
const GROUPS:readonly (readonly [string,(role:string)=>boolean])[]=[
  ["Spine, neck and head",r=>!/_(left|right)$/.test(r)],
  ["Left arm",r=>r.endsWith("_left")&&/clavicle|shoulder|elbow|wrist|arm/.test(r)],
  ["Right arm",r=>r.endsWith("_right")&&/clavicle|shoulder|elbow|wrist|arm/.test(r)],
  ["Left leg",r=>r.endsWith("_left")&&/hip|knee|ankle|toe|foot|leg/.test(r)],
  ["Right leg",r=>r.endsWith("_right")&&/hip|knee|ankle|toe|foot|leg/.test(r)],
  ["Hands",()=>true],
];
const deg=(rad:number)=>Math.round(rad*DEG);
const mm=(m:number)=>(m*1000).toFixed(m<.01?1:0)+" mm";
const pct=(ratio:number)=>((ratio-1)*100).toFixed(1).replace(/^(?!-)/,"+")+"%";

export const RIG_PANEL_HTML=`
<section class="studio-posing" aria-labelledby="studio-posing-title">
  <h3 id="studio-posing-title" class="studio-posing-title">Pose by hand</h3>
  <p>Move any joint, hand or foot yourself to see how the body bends, where each joint stops and how the skin follows. Weapons are hidden while posing.</p>
  <label class="studio-switch"><input type="checkbox" id="studio-posing-on" aria-describedby="studio-posing-help"/> Pose the body by hand</label>
  <p id="studio-posing-help" class="studio-posing-help">Click a joint on the body to select it. Drag a cyan diamond to place a hand or foot. Every control also works from the keyboard.</p>
  <div id="studio-posing-body" class="studio-posing-body" hidden>
    <fieldset class="studio-posing-group">
      <legend>Skin view</legend>
      <div class="studio-posing-segmented" role="presentation">
        ${(Object.keys(VIEW_LABEL) as RigView[]).map(v=>`<label><input type="radio" name="studio-posing-view" value="${v}"${v==="skin"?" checked":""}/><span>${VIEW_LABEL[v]}</span></label>`).join("")}
      </div>
      <div id="studio-posing-legend" class="studio-posing-legend" hidden>
        <div class="studio-posing-ramp" aria-hidden="true"></div>
        <div class="studio-posing-ramp-labels"><span></span><span></span><span></span></div>
        <p class="studio-posing-legend-text"></p>
      </div>
    </fieldset>
    <fieldset class="studio-posing-group">
      <legend>Joint (forward kinematics)</legend>
      <label for="studio-posing-joint" class="studio-posing-label">Selected joint</label>
      <select id="studio-posing-joint"></select>
      <div id="studio-posing-freedoms" class="studio-posing-freedoms" role="group" aria-label="Joint rotations"></div>
      <div class="studio-action-pair">
        <button type="button" id="studio-posing-reset-joint">Reset joint</button>
        <button type="button" id="studio-posing-reset-all">Reset whole pose</button>
      </div>
    </fieldset>
    <fieldset class="studio-posing-group">
      <legend>Hand or foot target (inverse kinematics)</legend>
      <label for="studio-posing-limb" class="studio-posing-label">Limb</label>
      <select id="studio-posing-limb">${RIG_LIMBS.map(l=>`<option value="${l}">${LIMB_LABEL[l]}</option>`).join("")}</select>
      <div id="studio-posing-nudge" class="studio-posing-nudge" role="group" tabindex="0"
        aria-label="Move the target. Arrow keys move it on screen; Page Up and Page Down move it toward or away from you."
        aria-describedby="studio-posing-solve">
        <button type="button" data-nudge="0,1,0" aria-label="Move up">↑</button>
        <button type="button" data-nudge="-1,0,0" aria-label="Move left">←</button>
        <button type="button" data-nudge="1,0,0" aria-label="Move right">→</button>
        <button type="button" data-nudge="0,-1,0" aria-label="Move down">↓</button>
        <button type="button" data-nudge="0,0,-1" aria-label="Move toward you">Nearer</button>
        <button type="button" data-nudge="0,0,1" aria-label="Move away from you">Farther</button>
      </div>
      <p id="studio-posing-solve" class="studio-posing-solve">Move a target to see whether the limb reaches it.</p>
    </fieldset>
    <dl id="studio-posing-health" class="studio-posing-health" aria-label="Skin check"></dl>
  </div>
  <p id="studio-posing-live" class="studio-visually-hidden" aria-live="polite" aria-atomic="true"></p>
</section>`;

export function mountRigCheckPanel(root:HTMLElement,host:RigPanelHost):{close():void}{
  const q=<T extends HTMLElement>(s:string)=>root.querySelector<T>(s)!;
  const on=q<HTMLInputElement>("#studio-posing-on"),body=q("#studio-posing-body");
  const jointSelect=q<HTMLSelectElement>("#studio-posing-joint"),freedoms=q("#studio-posing-freedoms");
  const limbSelect=q<HTMLSelectElement>("#studio-posing-limb"),nudge=q("#studio-posing-nudge");
  const solveText=q("#studio-posing-solve"),health=q("#studio-posing-health"),live=q("#studio-posing-live");
  const legend=q("#studio-posing-legend"),legendText=legend.querySelector<HTMLElement>(".studio-posing-legend-text")!;
  let rig:StudioRigCheckView|undefined;
  let builtFor:string|null|undefined;
  let jointsBuilt=false;
  let announceSolve=false;
  let lastView:RigView="skin";
  const say=(text:string)=>{live.textContent="";requestAnimationFrame(()=>{live.textContent=text;});};

  function buildJoints(joints:readonly RigJointInfo[]):void{
    jointSelect.replaceChildren(new Option("None selected",""));
    const left=[...joints];
    for(const [name,test] of GROUPS){
      const mine=left.filter(j=>test(j.role));
      if(!mine.length)continue;
      const g=document.createElement("optgroup");g.label=name;
      for(const j of mine){g.append(new Option(j.label,j.jointId));left.splice(left.indexOf(j),1);}
      jointSelect.append(g);
    }
    jointsBuilt=true;
  }
  function buildFreedoms(state:RigCheckState):void{
    freedoms.replaceChildren();
    const sel=state.selected;
    builtFor=sel?.jointId??null;
    if(!sel){
      const p=document.createElement("p");p.className="studio-posing-empty";
      p.textContent="Select a joint to rotate it within its anatomical limits.";
      freedoms.append(p);return;
    }
    for(const f of sel.freedoms){
      const id=`studio-posing-${sel.jointId}-${f.motion}`.replace(/[^\w-]/g,"_");
      const row=document.createElement("div");row.className="studio-posing-freedom";row.dataset.motion=f.motion;
      row.innerHTML=`<div class="studio-posing-freedom-head"><label for="${id}">${MOTION_LABEL[f.motion]??f.motion}</label>
        <output for="${id}"></output></div>
        <input type="range" id="${id}" step="1" min="${deg(f.min)}" max="${deg(f.max)}"/>
        <div class="studio-posing-limits" aria-hidden="true"><span>${deg(f.min)}°</span><span class="studio-posing-pin"></span><span>${deg(f.max)}°</span></div>`;
      const input=row.querySelector("input")!;
      input.addEventListener("input",()=>rig?.set(f.motion as AnatomicalMotion,Number(input.value)/DEG,sel.jointId));
      freedoms.append(row);
    }
  }
  function syncFreedoms(state:RigCheckState):void{
    for(const f of state.selected?.freedoms??[]){
      const row=freedoms.querySelector<HTMLElement>(`[data-motion="${f.motion}"]`);
      if(!row)continue;
      const input=row.querySelector("input")!,out=row.querySelector("output")!,pin=row.querySelector<HTMLElement>(".studio-posing-pin")!;
      const d=deg(f.radians),atMin=f.pinned&&Math.abs(f.radians-f.min)<Math.abs(f.radians-f.max);
      if(document.activeElement!==input)input.value=String(d);
      out.textContent=d+"°";
      pin.textContent=f.pinned?(atMin?"at lower limit":"at upper limit"):"";
      row.classList.toggle("is-pinned",f.pinned);
      input.setAttribute("aria-valuetext",`${d} degrees${f.pinned?", at "+(atMin?"lower":"upper")+" limit":""}. Range ${deg(f.min)} to ${deg(f.max)}.`);
    }
  }
  function syncLegend(state:RigCheckState):void{
    legend.hidden=state.view==="skin";
    legend.dataset.view=state.view;
    const [a,b,c]=[...legend.querySelectorAll<HTMLElement>(".studio-posing-ramp-labels span")];
    if(state.view==="weights"){
      a!.textContent="0";b!.textContent="0.5";c!.textContent="1";
      const w=state.weights;
      legendText.textContent=w?`Weight of ${w.bone}: ${w.influenced.toLocaleString()} vertices influenced, strongest ${w.maxWeight.toFixed(2)}. Dark grey is not moved by this bone; purple to yellow is weight 0 to 1.`:"";
    }else if(state.view==="deform"){
      a!.textContent="−25%";b!.textContent="0";c!.textContent="+25%";
      const d=state.deform;
      legendText.textContent=d?`Edge length against the rest pose: most stretched ${pct(d.maxStretch)}, most compressed ${pct(d.maxCompress)}; ${d.over10.toLocaleString()} edges change by more than 10%. Blue is compressed, grey unchanged, orange stretched.`:"";
    }
  }
  function syncSolve(state:RigCheckState):void{
    const s=state.lastSolve;
    if(!s)return;
    const pinned=s.pinned.length?` Held at a limit: ${s.pinned.map(p=>p.replace(/_/g," ")).join(", ")}.`:"";
    const text=s.reached?`${LIMB_LABEL[s.limb]} reached the target (${mm(s.reachMeters)} off, ${s.iterations} iterations).${pinned}`
      :`${LIMB_LABEL[s.limb]} cannot reach: ${mm(s.reachMeters)} short. The joints stop at their limits rather than bend unnaturally.${pinned}`;
    solveText.textContent=text;
    solveText.classList.toggle("is-short",!s.reached);
    if(announceSolve&&!state.dragging){announceSolve=false;say(text);}
  }
  function render(state:RigCheckState|null):void{
    if(!state){
      rig=undefined;on.checked=false;body.hidden=true;builtFor=undefined;jointsBuilt=false;return;
    }
    if(!jointsBuilt)buildJoints(state.joints);
    const selId=state.selected?.jointId??null;
    if(document.activeElement!==jointSelect)jointSelect.value=selId??"";
    if(builtFor!==selId){
      buildFreedoms(state);
      // A wrist or ankle is also its limb's target.
      if(state.selected?.limb)limbSelect.value=state.selected.limb;
    }
    syncFreedoms(state);
    syncLegend(state);
    if(state.dragging){announceSolve=true;limbSelect.value=state.dragging;}
    syncSolve(state);
    health.innerHTML=`<div><dt>Vertices</dt><dd>${state.health.vertices.toLocaleString()}</dd></div>
      <div class="${state.health.unweighted?"is-bad":""}"><dt>Unweighted</dt><dd>${state.health.unweighted}</dd></div>
      <div class="${state.health.badSum?"is-bad":""}"><dt>Weights not summing to 1</dt><dd>${state.health.badSum}</dd></div>`;
    if(state.view!==lastView){lastView=state.view;say(`${VIEW_LABEL[state.view]} view.`);}
  }

  on.addEventListener("change",()=>{
    if(on.checked){
      rig=host.setRigCheck(true,render);
      if(!rig){on.checked=false;say("Posing by hand is available once the character has loaded.");return;}
      body.hidden=false;render(rig.state());say("Posing by hand on. The character is in its rest pose.");
    }else{host.setRigCheck(false);render(null);say("Posing by hand off.");}
  });
  root.querySelectorAll<HTMLInputElement>('input[name="studio-posing-view"]').forEach(r=>
    r.addEventListener("change",()=>{if(r.checked)rig?.setView(r.value as RigView);}));
  jointSelect.addEventListener("change",()=>{
    rig?.select(jointSelect.value||null);
    const label=jointSelect.selectedOptions[0]?.textContent;
    if(jointSelect.value&&label)say(`${label} selected.`);
  });
  q("#studio-posing-reset-joint").addEventListener("click",()=>{rig?.resetJoint();say("Joint reset.");});
  q("#studio-posing-reset-all").addEventListener("click",()=>{
    rig?.resetAll();solveText.textContent="Move a target to see whether the limb reaches it.";solveText.classList.remove("is-short");
    say("Whole pose reset to rest.");
  });
  const move=(r:number,u:number,t:number)=>{if(!rig)return;announceSolve=true;rig.nudge(limbSelect.value as RigLimb,r,u,t);};
  nudge.querySelectorAll<HTMLButtonElement>("[data-nudge]").forEach(b=>b.addEventListener("click",()=>{
    const [r,u,t]=b.dataset.nudge!.split(",").map(Number);move(r!,u!,t!);
  }));
  limbSelect.addEventListener("change",()=>{
    rig?.selectLimb(limbSelect.value as RigLimb);
    const label=limbSelect.selectedOptions[0]?.textContent;
    if(label)say(`${label} selected.`);
  });
  const KEYS:Record<string,readonly [number,number,number]>={
    ArrowLeft:[-1,0,0],ArrowRight:[1,0,0],ArrowUp:[0,1,0],ArrowDown:[0,-1,0],PageUp:[0,0,-1],PageDown:[0,0,1]};
  nudge.addEventListener("keydown",e=>{
    const k=KEYS[e.key];if(!k)return;
    e.preventDefault();move(...k);
  });
  return {close(){if(on.checked){host.setRigCheck(false);render(null);}}};
}
