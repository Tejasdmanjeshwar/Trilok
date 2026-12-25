import {bodyDefaults,bodySwitches,depthText} from "./SelfCollisionView";
import {MELEE_PROP_IDS,MELEE_PROP_LABELS,type MeleePropId} from "./StudioMeleeProps";
import type {AnatomicalMotion} from "../characters/geometry/AnatomicalFK";
import {limitSide,type RigLimb,type RigAim} from "./StudioRigCheck";
import {rigGoalLabel,type RigCheckState,type RigFootState,type RigGizmoMode,type RigHandle,type RigResult,type RigView,type StudioRigCheckView} from "./StudioRigCheckView";

/**
 * C6.6 7b.0: the posing panel (owner, 18 Dec: production-grade control,
 * accessibility, UI and UX; the standard control set; an easy gizmo).
 * Native controls only (switches, radio groups, a grouped select, ranges,
 * buttons), so keyboards, screen readers and touch work as the platform
 * intends:
 *  - one selection: a joint, or a control (hips, chest aim, head look-at,
 *    hands, feet, elbow and knee directions) and its joint together;
 *  - the gizmo's mode (Move, G; Rotate, R) is a radio group too;
 *  - every slider is labelled, reads in degrees with its limits, and says
 *    when it is held at a limit;
 *  - a control moves by buttons or arrow keys as well as by drag;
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
const VIEW_LABEL:Record<RigView,string>={skin:"Skin",weights:"Bone weights",deform:"Deformation"};
const MODE_LABEL:Record<RigGizmoMode,string>={translate:"Move",rotate:"Rotate"};
const MODE_KEY:Record<RigGizmoMode,string>={translate:"G",rotate:"R"};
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
const cm=(m:number)=>Math.round(Math.abs(m)*100);
const pct=(ratio:number)=>((ratio-1)*100).toFixed(1).replace(/^(?!-)/,"+")+"%";
const pinnedText=(p:readonly string[])=>p.length?` Held at a limit: ${p.map(x=>x.replace(/_/g," ")).join(", ")}.`:"";
const CONTROL_PREFIX="control:";
const LIMIT_WORDS={min:"at lower limit",max:"at upper limit"} as const;

/** One sentence for the last action's result. */
export function rigResultText(r:RigResult):{text:string;short:boolean}{
  switch(r.kind){
  case "limb":{
    const s=r.solve,name=rigGoalLabel(s.limb);
    return s.reached?{text:`${name} reached the target (${mm(s.reachMeters)} off).${pinnedText(s.pinned)}`,short:false}
      :{text:`${name} cannot reach: ${mm(s.reachMeters)} short. The joints stop at their limits rather than bend unnaturally.${pinnedText(s.pinned)}`,short:true};
  }
  case "pole":{
    const s=r.solve,joint=s.limb.startsWith("hand")?"elbow":"knee";
    return {text:`The ${joint} turns toward its direction target; ${rigGoalLabel(s.limb).toLowerCase()} ${s.reached?"stays on its target":"is "+mm(s.reachMeters)+" off its target"}.${pinnedText(s.pinned)}`,short:!s.reached};
  }
  case "aim":{
    const s=r.solve,name=s.aim==="head"?"The head":"The chest",off=Math.round(s.offDegrees);
    return off<=2?{text:`${name} faces the target.${pinnedText(s.pinned)}`,short:false}
      :{text:`${name} turns as far as its joints allow: ${off}° short of the target.${pinnedText(s.pinned)}`,short:true};
  }
  case "body":{
    const off=r.feet.filter(f=>!f.reached);
    if(r.heldBackMeters>=.005&&!off.length)
      return {text:`The hips stop where the planted legs are straight, ${cm(r.heldBackMeters)} cm short of where you moved them. Release a foot to lift them further.`,short:true};
    return off.length?{text:`The hips moved; ${off.map(f=>`${rigGoalLabel(f.limb).toLowerCase()} can't stay planted (${mm(f.reachMeters)} off)`).join(" and ")}.`,short:true}
      :{text:`The hips moved${r.feet.length?"; the planted feet stay put":""}.${heelLiftText(r.heelLifts)}`,short:false};
  }
  case "rotate":{
    const off=Math.round(r.offDegrees);
    return off<=1?{text:`${r.label} turned to the gizmo.`,short:false}
      :{text:`${r.label} stops at its limits, ${off}° short of the gizmo.`,short:true};
  }
  }
}

/** A foot control's value, in words. */
function footWords(k:"roll"|"bank"|"swivel"|"toes",f:RigFootState):string{
  const d=deg(f[k]),a=Math.abs(d);
  if(k==="roll")return deg(f.heelLift)?`${d}°, heel lifted ${deg(f.heelLift)}° on its own (the ankle is at full bend), toes planted`:`${d}°, ${footWhere(f.pivot)}`;
  if(!d)return k==="swivel"?"straight":"flat";
  if(k==="bank")return `${a}° onto the ${d>0?"outer":"inner"} edge`;
  if(k==="swivel")return `${a}° ${d>0?"out":"in"} on the ${f.swivelPivot==="tip"?"toes":f.swivelPivot}`;
  return `toes ${d>0?"lifted":"curled"} ${a}°`;
}
/** A deep squat: the ankles at full bend, the heels lift on their own. */
function heelLiftText(lifts:Extract<RigResult,{kind:"body"}>["heelLifts"]):string{
  if(!lifts?.length)return "";
  const both=lifts.length>1,which=both?"":(lifts[0]!.limb==="foot_left"?"left ":"right ");
  return ` The ${which}${both?"ankles are":"ankle is"} at full bend, so the ${which}${both?"heels lift":"heel lifts"} to keep the toes planted.`;
}
/** Where a rolled foot stands, in words. */
const footWhere=(pivot:RigFootState["pivot"])=>
  pivot==="heel"?"on the heel, toes up":pivot==="ball"?"heel up, toes planted":pivot==="tip"?"on the toe tips":"flat";

export const RIG_PANEL_HTML=`
<section class="studio-posing" aria-labelledby="studio-posing-title">
  <h3 id="studio-posing-title" class="studio-posing-title">Pose by hand</h3>
  <p>Move any joint, hand or foot yourself to see how the body bends, where each joint stops and how the skin follows. Choose a melee weapon below to move its grip or striking point.</p>
  <label class="studio-switch"><input type="checkbox" id="studio-posing-on" aria-describedby="studio-posing-help"/> Pose the body by hand</label>
  <p id="studio-posing-help" class="studio-posing-help">Click a joint or a control on the body, then drag it or use the gizmo's arrows (Move, G) and rings (Rotate, R). Escape clears the selection. Every control also works from this panel and the keyboard.</p>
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
      <legend>Weapon target</legend>
      <label>Weapon<select id="studio-posing-weapon"><option value="none">None</option>
        ${MELEE_PROP_IDS.map(id=>`<option value="${id}">${MELEE_PROP_LABELS[id]}</option>`).join("")}
      </select></label>
      <div id="studio-posing-target" hidden>
        <label>Lead hand<select id="studio-posing-hand"><option value="right">Right</option><option value="left">Left</option></select></label>
        <label>Move<select id="studio-posing-point"><option value="point">Weapon point</option><option value="grip">Grip</option></select></label>
        <label id="studio-posing-fraction"><span></span><input type="range" min="0" max="100" value="50" step="1" aria-label="Position along weapon"/></label>
        <p>Drag the selected diamond or use the arrows below. The second hand follows a two-handed weapon.</p>
      </div>
    </fieldset>
    <fieldset class="studio-posing-group">
      <legend>Body clearance</legend>
      <div id="studio-posing-clearance"></div>
      <output id="studio-posing-depth"></output>
      <p>Orange marks the requested point. Cyan marks the result. Red marks a contact or blocked path.</p>
    </fieldset>
    <fieldset class="studio-posing-group">
      <legend>Selection</legend>
      <label for="studio-posing-select" class="studio-posing-label">Joint or control</label>
      <select id="studio-posing-select"></select>
      <div class="studio-posing-mode" role="radiogroup" aria-label="Gizmo">
        <div class="studio-posing-segmented studio-posing-segmented-2">
          ${(Object.keys(MODE_LABEL) as RigGizmoMode[]).map(m=>`<label><input type="radio" name="studio-posing-mode" value="${m}"/><span>${MODE_LABEL[m]} <kbd>${MODE_KEY[m]}</kbd></span></label>`).join("")}
        </div>
      </div>
      <div id="studio-posing-move" class="studio-posing-move">
        <div id="studio-posing-nudge" class="studio-posing-nudge" role="group" tabindex="0"
          aria-label="Move the selected control. Arrow keys move it on screen; Page Up and Page Down move it toward or away from you."
          aria-describedby="studio-posing-solve">
          <button type="button" data-nudge="0,1,0" aria-label="Move up">↑</button>
          <button type="button" data-nudge="-1,0,0" aria-label="Move left">←</button>
          <button type="button" data-nudge="1,0,0" aria-label="Move right">→</button>
          <button type="button" data-nudge="0,-1,0" aria-label="Move down">↓</button>
          <button type="button" data-nudge="0,0,-1" aria-label="Move toward you">Nearer</button>
          <button type="button" data-nudge="0,0,1" aria-label="Move away from you">Farther</button>
        </div>
      </div>
      <div id="studio-posing-hips" class="studio-posing-hips" hidden>
        <p id="studio-posing-hips-offset" class="studio-posing-readout"></p>
        <div class="studio-posing-freedom" data-tilt="forward">
          <div class="studio-posing-freedom-head"><label for="studio-posing-tilt-forward">Pelvis tilt, back to forward</label><output for="studio-posing-tilt-forward"></output></div>
          <input type="range" id="studio-posing-tilt-forward" step="1"/>
        </div>
        <div class="studio-posing-freedom" data-tilt="side">
          <div class="studio-posing-freedom-head"><label for="studio-posing-tilt-side">Pelvis tilt, left to right</label><output for="studio-posing-tilt-side"></output></div>
          <input type="range" id="studio-posing-tilt-side" step="1"/>
        </div>
        <button type="button" id="studio-posing-centre" class="studio-posing-small">Centre the hips</button>
      </div>
      <div id="studio-posing-foot" class="studio-posing-hips" hidden>
        <h4 class="studio-posing-subhead" id="studio-posing-foot-title">Foot</h4>
        <label class="studio-switch"><input type="checkbox" id="studio-posing-foot-planted"/> Keep the sole and toes planted</label>
        <div class="studio-posing-freedom" data-foot="roll">
          <div class="studio-posing-freedom-head"><label for="studio-posing-foot-roll">Roll, heel to toes</label><output for="studio-posing-foot-roll"></output></div>
          <input type="range" id="studio-posing-foot-roll" step="1" aria-describedby="studio-posing-foot-roll-help"/>
          <div class="studio-posing-limits" aria-hidden="true"><span>Heel</span><span>Flat</span><span>Toes</span></div>
          <p id="studio-posing-foot-roll-help" class="studio-posing-help">Back rocks onto the heel and lifts the toes. Forward lifts the heel onto the ball while the toes stay planted, then rises onto the toe tips.</p>
        </div>
        <div class="studio-posing-freedom" data-foot="bank">
          <div class="studio-posing-freedom-head"><label for="studio-posing-foot-bank">Bank, inner to outer edge</label><output for="studio-posing-foot-bank"></output></div>
          <input type="range" id="studio-posing-foot-bank" step="1" aria-describedby="studio-posing-foot-bank-help"/>
          <div class="studio-posing-limits" aria-hidden="true"><span>Inner</span><span>Flat</span><span>Outer</span></div>
          <p id="studio-posing-foot-bank-help" class="studio-posing-help">Rocks the foot onto the inner edge of the sole or onto the outer edge.</p>
        </div>
        <div class="studio-posing-freedom" data-foot="swivel">
          <div class="studio-posing-freedom-head"><label for="studio-posing-foot-swivel">Swivel</label><output for="studio-posing-foot-swivel"></output></div>
          <input type="range" id="studio-posing-foot-swivel" step="1" aria-describedby="studio-posing-foot-swivel-help"/>
          <div class="studio-posing-limits" aria-hidden="true"><span>In</span><span>Straight</span><span>Out</span></div>
          <p id="studio-posing-foot-swivel-help" class="studio-posing-help">Turns the foot flat on the ground about the pivot below.</p>
        </div>
        <div class="studio-posing-segmented studio-posing-segmented-3" role="radiogroup" aria-label="Swivel pivot">
          <label><input type="radio" name="studio-posing-foot-pivot" value="heel"/><span>Heel</span></label>
          <label><input type="radio" name="studio-posing-foot-pivot" value="ball" checked/><span>Ball</span></label>
          <label><input type="radio" name="studio-posing-foot-pivot" value="tip"/><span>Toes</span></label>
        </div>
        <div class="studio-posing-freedom" data-foot="toes">
          <div class="studio-posing-freedom-head"><label for="studio-posing-foot-toes">Toes, curl to lift</label><output for="studio-posing-foot-toes"></output></div>
          <input type="range" id="studio-posing-foot-toes" step="1" aria-describedby="studio-posing-foot-toes-help"/>
          <div class="studio-posing-limits" aria-hidden="true"><span>Curl</span><span>Flat</span><span>Lift</span></div>
          <p id="studio-posing-foot-toes-help" class="studio-posing-help">Curls or lifts the toes on their own; the foot stays where it is.</p>
        </div>
        <button type="button" id="studio-posing-foot-flat" class="studio-posing-small">Flat on the ground</button>
      </div>
      <button type="button" id="studio-posing-clear-pole" class="studio-posing-small" hidden>Let the solver choose the bend</button>
      <p id="studio-posing-solve" class="studio-posing-solve" aria-live="off">Select a joint or a control to begin.</p>
      <h4 class="studio-posing-subhead" id="studio-posing-freedoms-title">Joint rotation</h4>
      <div id="studio-posing-freedoms" class="studio-posing-freedoms" role="group" aria-labelledby="studio-posing-freedoms-title"></div>
      <div class="studio-action-pair">
        <button type="button" id="studio-posing-reset-joint">Reset joint</button>
        <button type="button" id="studio-posing-reset-all">Reset whole pose</button>
      </div>
    </fieldset>
    <fieldset class="studio-posing-group">
      <legend>Held in place</legend>
      <ul id="studio-posing-held" class="studio-posing-held" aria-label="Controls held in place"></ul>
      <button type="button" id="studio-posing-plant" class="studio-posing-small">Plant both feet where they are</button>
      <label class="studio-switch"><input type="checkbox" id="studio-posing-clavicle" checked/> Shoulders follow the arms</label>
    </fieldset>
    <fieldset class="studio-posing-group">
      <legend>Action log</legend>
      <p id="studio-posing-log-count" class="studio-posing-help">Nothing done by hand yet.</p>
      <p class="studio-posing-help">Everything you do by hand is logged with what it changed: copy or download it to share when a pose turns out wrong. Resetting the whole pose starts a new log.</p>
      <div class="studio-action-pair">
        <button type="button" id="studio-posing-log-copy">Copy log</button>
        <button type="button" id="studio-posing-log-download">Download log</button>
      </div>
      <details id="studio-posing-log-details" class="studio-posing-log">
        <summary>Show the log</summary>
        <pre id="studio-posing-log-text" class="studio-posing-log-text" tabindex="0" aria-label="Action log"></pre>
      </details>
    </fieldset>
    <dl id="studio-posing-health" class="studio-posing-health" aria-label="Skin check"></dl>
  </div>
  <p id="studio-posing-live" class="studio-visually-hidden" aria-live="polite" aria-atomic="true"></p>
</section>`;

export function mountRigCheckPanel(root:HTMLElement,host:RigPanelHost):{close():void}{
  const q=<T extends HTMLElement>(s:string)=>root.querySelector<T>(s)!;
  const on=q<HTMLInputElement>("#studio-posing-on"),body=q("#studio-posing-body");
  const select=q<HTMLSelectElement>("#studio-posing-select"),freedoms=q("#studio-posing-freedoms");
  const nudge=q("#studio-posing-nudge"),move=q("#studio-posing-move");
  const hips=q("#studio-posing-hips"),hipsOffset=q("#studio-posing-hips-offset");
  const tiltForward=q<HTMLInputElement>("#studio-posing-tilt-forward"),tiltSide=q<HTMLInputElement>("#studio-posing-tilt-side");
  const clearPole=q<HTMLButtonElement>("#studio-posing-clear-pole");
  const footBox=q("#studio-posing-foot"),footTitle=q("#studio-posing-foot-title"),footPlanted=q<HTMLInputElement>("#studio-posing-foot-planted");
  const footFlat=q<HTMLButtonElement>("#studio-posing-foot-flat");
  const FOOT_CONTROLS=["roll","bank","swivel","toes"] as const;
  const footInputs=Object.fromEntries(FOOT_CONTROLS.map(k=>[k,q<HTMLInputElement>("#studio-posing-foot-"+k)])) as Record<typeof FOOT_CONTROLS[number],HTMLInputElement>;
  const footPivots=[...root.querySelectorAll<HTMLInputElement>('input[name="studio-posing-foot-pivot"]')];
  let footLimb:RigLimb|null=null;
  const solveText=q("#studio-posing-solve"),health=q("#studio-posing-health"),live=q("#studio-posing-live");
  const held=q("#studio-posing-held"),plant=q<HTMLButtonElement>("#studio-posing-plant"),clavicle=q<HTMLInputElement>("#studio-posing-clavicle");
  const legend=q("#studio-posing-legend"),legendText=legend.querySelector<HTMLElement>(".studio-posing-legend-text")!;
  const logCount=q("#studio-posing-log-count"),logDetails=q<HTMLDetailsElement>("#studio-posing-log-details"),logText=q("#studio-posing-log-text");
  let logVersion=-1;
  const modes=[...root.querySelectorAll<HTMLInputElement>('input[name="studio-posing-mode"]')];
  let rig:StudioRigCheckView|undefined;
  const options=bodyDefaults(),depth=q("#studio-posing-depth");
  bodySwitches(q("#studio-posing-clearance"),options,()=>rig?.bodyOptions(options));
  let state:RigCheckState|null=null;
  let builtFor:string|null|undefined;
  let built=false;
  let announce=false;
  let lastView:RigView="skin";
  let heldKey="";
  const say=(text:string)=>{live.textContent="";requestAnimationFrame(()=>{live.textContent=text;});};

  function buildSelect(s:RigCheckState):void{
    select.replaceChildren(new Option("Nothing selected",""));
    const controls=new Map<string,HTMLOptGroupElement>();
    for(const h of s.handles){
      let g=controls.get(h.group);
      if(!g){g=document.createElement("optgroup");g.label="Controls: "+h.group.toLowerCase();controls.set(h.group,g);select.append(g);}
      g.append(new Option(h.label,CONTROL_PREFIX+h.id));
    }
    const left=[...s.joints];
    for(const [name,test] of GROUPS){
      const mine=left.filter(j=>test(j.role));
      if(!mine.length)continue;
      const g=document.createElement("optgroup");g.label="Joints: "+name.toLowerCase();
      for(const j of mine){g.append(new Option(j.label,j.jointId));left.splice(left.indexOf(j),1);}
      select.append(g);
    }
    built=true;
  }
  function buildFreedoms(s:RigCheckState):void{
    freedoms.replaceChildren();
    const sel=s.selected;
    builtFor=sel?.jointId??null;
    if(!sel||!sel.freedoms.length){
      const p=document.createElement("p");p.className="studio-posing-empty";
      p.textContent=sel?`${sel.label} has no rotation of its own here; use its control.`:"Select a joint to rotate it within its anatomical limits.";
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
      input.addEventListener("change",()=>{
        const r=state?.released??[];
        if(r.length)say(`Released ${r.map(rigGoalLabel).join(" and ").toLowerCase()}: this joint moves its chain.`);
      });
      freedoms.append(row);
    }
  }
  /** A degree slider's value, its readout and what a screen reader hears. */
  function syncRange(input:HTMLInputElement,out:HTMLOutputElement|null,radians:number,min:number,max:number,limit:"min"|"max"|null):void{
    const d=deg(radians);
    if(document.activeElement!==input)input.value=String(d);
    if(out)out.textContent=d+"°";
    input.setAttribute("aria-valuetext",`${d} degrees${limit?`, ${LIMIT_WORDS[limit]}`:""}. Range ${deg(min)} to ${deg(max)}.`);
  }
  function syncFreedoms(s:RigCheckState):void{
    for(const f of s.selected?.freedoms??[]){
      const row=freedoms.querySelector<HTMLElement>(`[data-motion="${f.motion}"]`);
      if(!row)continue;
      const input=row.querySelector("input")!,pin=row.querySelector<HTMLElement>(".studio-posing-pin")!;
      // The slider's own range follows the limit now (the knee's twist opens
      // with its bend).
      input.min=String(deg(f.min));input.max=String(deg(f.max));
      const [lo,,hi]=row.querySelectorAll<HTMLElement>(".studio-posing-limits span");
      lo!.textContent=deg(f.min)+"°";hi!.textContent=deg(f.max)+"°";
      syncRange(input,row.querySelector("output"),f.radians,f.min,f.max,f.limit);
      pin.textContent=f.limit?LIMIT_WORDS[f.limit]:"";
      row.classList.toggle("is-pinned",f.pinned);
    }
  }
  function syncSelection(s:RigCheckState):void{
    const sel=s.selected,handle=sel?.handle??null;
    const value=!sel?"":s.gizmo.mode==="translate"&&handle?CONTROL_PREFIX+handle:sel.jointId;
    if(document.activeElement!==select)select.value=value;
    for(const m of modes){
      const mode=m.value as RigGizmoMode;
      m.disabled=!sel||(mode==="translate"?!s.gizmo.canMove:!s.gizmo.canRotate);
      m.checked=!!sel&&s.gizmo.mode===mode;
    }
    // The pad moves the selected control: shown in Move mode only.
    const canMove=!!handle&&s.gizmo.mode==="translate";
    move.hidden=!canMove;
    nudge.setAttribute("aria-label",canMove?`Move ${s.handles.find(h=>h.id===handle)?.label.toLowerCase()}. Arrow keys move it on screen; Page Up and Page Down move it toward or away from you.`:"No control selected.");
    hips.hidden=handle!=="hips";
    if(handle==="hips"){
      const b=s.body,[x,y,z]=b.offsetMeters;
      const parts=[y?`${cm(y)} cm ${y<0?"down":"up"}`:"",z?`${cm(z)} cm ${z>0?"forward":"back"}`:"",x?`${cm(x)} cm to the ${x<0?"right":"left"}`:""].filter(t=>t&&!t.startsWith("0 "));
      hipsOffset.textContent=parts.length?`Hips ${parts.join(", ")} from rest.`:"Hips at rest.";
      for(const [input,v,lim] of [[tiltForward,b.forward,b.forwardLimits],[tiltSide,b.side,b.sideLimits]] as const){
        input.min=String(deg(lim.min));input.max=String(deg(lim.max));
        syncRange(input,input.closest(".studio-posing-freedom")!.querySelector("output"),v,lim.min,lim.max,limitSide(v,lim));
      }
    }
    syncFoot(s);
    const pole=handle?.startsWith("pole_")?handle.slice(5) as RigLimb:null;
    clearPole.hidden=!pole||!s.held.poles.includes(pole);
  }
  /** The foot section: for a selected ankle, foot, toe, foot control or
   * knee direction. */
  function syncFoot(s:RigCheckState):void{
    const sel=s.selected,role=sel?.role??"",handle=sel?.handle??"";
    const side=/_(left|right)$/.exec(role)?.[1];
    footLimb=side&&(/^(ankle|foot|toe)_/.test(role)||handle==="foot_"+side||handle==="pole_foot_"+side)?("foot_"+side) as RigLimb:null;
    footBox.hidden=!footLimb;
    if(!footLimb)return;
    const f=s.feet.find(x=>x.limb===footLimb)!;
    footTitle.textContent=rigGoalLabel(f.limb);
    if(document.activeElement!==footPlanted)footPlanted.checked=f.planted;
    footFlat.disabled=!f.planted||FOOT_CONTROLS.every(k=>f[k]===0);
    for(const k of FOOT_CONTROLS){
      const input=footInputs[k],lim=f.limits[k],d=deg(f[k]);
      input.min=String(deg(lim.min));input.max=String(deg(lim.max));input.disabled=!f.planted;
      if(document.activeElement!==input)input.value=String(d);
      // The middle label marks zero, which is off-centre on an uneven range.
      const zero=input.closest(".studio-posing-freedom")!.querySelector<HTMLElement>(".studio-posing-limits span:nth-child(2)");
      if(zero)zero.style.left=`${(-lim.min/(lim.max-lim.min))*100}%`;
      const words=footWords(k,f);
      input.closest(".studio-posing-freedom")!.querySelector("output")!.textContent=f.planted?words:"sole free";
      input.setAttribute("aria-valuetext",f.planted?`${words}. Range ${deg(lim.min)} to ${deg(lim.max)} degrees${k==="roll"?`; the toes stay planted up to ${deg(f.ballRadians)}`:""}.`:"The sole is free; plant it to use this.");
    }
    for(const r of footPivots){r.disabled=!f.planted;if(document.activeElement!==r)r.checked=r.value===f.swivelPivot;}
  }
  function syncHeld(s:RigCheckState):void{
    const items:[string,string,string][]=[
      ...s.held.limbs.map(l=>{
        const f=s.feet.find(x=>x.limb===l),sole=!f?"":f.planted?(deg(f.heelLift)?", heel lifted on its own, toes planted":f.roll?`, ${footWhere(f.pivot)}`:", sole planted"):", sole free";
        return [l,rigGoalLabel(l)+sole+(s.held.poles.includes(l)?(l.startsWith("hand")?", elbow directed":", knee directed"):""),"limb"] as [string,string,string];
      }),
      ...s.held.aims.map(a=>[a,rigGoalLabel(a),"aim"] as [string,string,string]),
    ];
    const key=items.map(i=>i[1]).join("|");
    if(key!==heldKey){
      heldKey=key;
      held.replaceChildren(...(items.length?items.map(([id,label])=>{
        const li=document.createElement("li");
        const span=document.createElement("span");span.textContent=label;
        const b=document.createElement("button");b.type="button";b.className="studio-posing-small";b.textContent="Release";
        b.setAttribute("aria-label","Release "+label.toLowerCase());
        b.addEventListener("click",()=>{rig?.release(id as RigLimb|RigAim);say(label+" released.");});
        li.append(span,b);return li;
      }):[Object.assign(document.createElement("li"),{className:"studio-posing-empty",textContent:"Nothing is held. Move a hand, foot or aim to hold it."})]));
    }
    plant.hidden=s.held.limbs.includes("foot_left")&&s.held.limbs.includes("foot_right");
    if(document.activeElement!==clavicle)clavicle.checked=s.autoClavicle;
  }
  function syncLegend(s:RigCheckState):void{
    legend.hidden=s.view==="skin";
    legend.dataset.view=s.view;
    const [a,b,c]=[...legend.querySelectorAll<HTMLElement>(".studio-posing-ramp-labels span")];
    if(s.view==="weights"){
      a!.textContent="0";b!.textContent="0.5";c!.textContent="1";
      const w=s.weights;
      legendText.textContent=w?`Weight of ${w.bone}: ${w.influenced.toLocaleString()} vertices influenced, strongest ${w.maxWeight.toFixed(2)}. Dark grey is not moved by this bone; purple to yellow is weight 0 to 1.`:"";
    }else if(s.view==="deform"){
      a!.textContent="−25%";b!.textContent="0";c!.textContent="+25%";
      const d=s.deform;
      legendText.textContent=d?`Edge length against the rest pose: most stretched ${pct(d.maxStretch)}, most compressed ${pct(d.maxCompress)}; ${d.over10.toLocaleString()} edges change by more than 10%. Blue is compressed, grey unchanged, orange stretched.`:"";
    }
  }
  function syncResult(s:RigCheckState):void{
    if(!s.last)return;
    const r=rigResultText(s.last);
    const weapon=rig?.pose.weapon;
    const placing=weapon&&s.last.kind==="limb"&&s.last.solve.limb===weapon.lead;
    solveText.textContent=placing&&rig?.pose.collision?.blocked&&s.last.kind==="limb"&&!s.last.solve.reached?
      "Body clearance limited the move. The target is "+mm(s.last.solve.reachMeters)+" away.":
      placing&&!weapon.closed()?"Support hand cannot close on the handle in this pose.":
      placing?r.text.replace(rigGoalLabel(weapon.lead),weapon.fraction===null?"Grip":"Weapon point"):r.text;
    solveText.classList.toggle("is-short",r.short);
    const dragging=!!s.dragging;
    if(dragging)announce=true;
    if(announce&&!dragging){announce=false;say(solveText.textContent);}
  }
  /** The log to share: the actions, then the page and the pose as it is now. */
  function logReport():string{
    if(!rig)return "";
    const c=document.querySelector("canvas");
    return rig.log.text({describe:r=>rigResultText(r).text,
      header:[`Page: ${location.pathname}${location.search}`,`Browser: ${navigator.userAgent}`,
        `Window ${innerWidth}×${innerHeight} at ${devicePixelRatio}x${c?`; canvas ${c.clientWidth}×${c.clientHeight}`:""}`],
      footer:rig.poseSummary()});
  }
  function syncLog():void{
    if(!rig||rig.log.version===logVersion)return;
    logVersion=rig.log.version;
    const n=rig.log.entries.length?rig.log.entries[rig.log.entries.length-1]!.n:0;
    logCount.textContent=n?`${n} action${n===1?"":"s"} logged.`:"Nothing done by hand yet.";
    if(logDetails.open)showLog();
  }
  /** Shows the log, kept at its end when it was there; never while text in
   * it is selected (someone copying by hand). */
  function showLog():void{
    const sel=getSelection();
    if(sel&&!sel.isCollapsed&&logText.contains(sel.anchorNode))return;
    const atEnd=logText.scrollTop+logText.clientHeight>=logText.scrollHeight-4;
    logText.textContent=logReport();
    if(atEnd)logText.scrollTop=logText.scrollHeight;
  }
  function render(next:RigCheckState|null):void{
    state=next;
    if(!next){
      rig=undefined;on.checked=false;body.hidden=true;builtFor=undefined;built=false;heldKey="";logVersion=-1;return;
    }
    if(!built)buildSelect(next);
    const selId=next.selected?.jointId??null;
    if(builtFor!==selId)buildFreedoms(next);
    syncSelection(next);
    syncFreedoms(next);
    syncHeld(next);
    syncLegend(next);
    syncResult(next);
    depth.hidden=!options.depth;
    if(options.depth&&rig?.pose.collision)depth.textContent=depthText(rig.pose.collision);
    syncLog();
    // The skin's health is measured once, when posing starts.
    if(!health.childElementCount)health.innerHTML=`<div><dt>Vertices</dt><dd>${next.health.vertices.toLocaleString()}</dd></div>
      <div class="${next.health.unweighted?"is-bad":""}"><dt>Unweighted</dt><dd>${next.health.unweighted}</dd></div>
      <div class="${next.health.badSum?"is-bad":""}"><dt>Weights not summing to 1</dt><dd>${next.health.badSum}</dd></div>`;
    if(next.view!==lastView){lastView=next.view;say(`${VIEW_LABEL[next.view]} view.`);}
  }

  const weapon=q<HTMLSelectElement>("#studio-posing-weapon"),hand=q<HTMLSelectElement>("#studio-posing-hand");
  const point=q<HTMLSelectElement>("#studio-posing-point"),fraction=q<HTMLInputElement>("#studio-posing-fraction input");
  function equip(){
    const blade=weapon.value.endsWith("sword");
    q("#studio-posing-target").hidden=weapon.value==="none";
    q("#studio-posing-fraction").hidden=point.value==="grip";
    q("#studio-posing-fraction span").textContent=(blade?"Guard to tip":"Grip to head")+" · "+fraction.value+"%";
    built=false;
    rig?.equip(weapon.value as MeleePropId|"none",hand.value as "left"|"right",point.value==="grip"?null:Number(fraction.value)/100);
    solveText.textContent="Move the selected control to measure reach.";
  }
  for(const input of [weapon,hand,point,fraction])input.addEventListener("input",equip);
  on.addEventListener("change",()=>{
    if(on.checked){
      rig=host.setRigCheck(true,render);
      if(!rig){on.checked=false;say("Posing by hand is available once the character has loaded.");return;}
      rig.bodyOptions(options);
      weapon.value="none";q("#studio-posing-target").hidden=true;body.hidden=false;render(rig.state());say("Posing by hand on. The character is at rest with both feet planted.");
    }else{host.setRigCheck(false);render(null);say("Posing by hand off.");}
  });
  root.querySelectorAll<HTMLInputElement>('input[name="studio-posing-view"]').forEach(r=>
    r.addEventListener("change",()=>{if(r.checked)rig?.setView(r.value as RigView);}));
  for(const m of modes)m.addEventListener("change",()=>{
    if(!m.checked)return;
    rig?.setGizmoMode(m.value as RigGizmoMode);
    say(`${MODE_LABEL[m.value as RigGizmoMode]} gizmo.`);
  });
  select.addEventListener("change",()=>{
    const v=select.value;
    if(v.startsWith(CONTROL_PREFIX))rig?.selectHandle(v.slice(CONTROL_PREFIX.length) as RigHandle);
    else rig?.select(v||null);
    const label=select.selectedOptions[0]?.textContent;
    if(v&&label)say(`${label} selected.`);
  });
  q("#studio-posing-reset-joint").addEventListener("click",()=>{rig?.resetJoint();say("Joint reset.");});
  q("#studio-posing-reset-all").addEventListener("click",()=>{
    rig?.resetAll();solveText.textContent="Select a joint or a control to begin.";solveText.classList.remove("is-short");
    say("Whole pose reset to rest, both feet planted. The action log starts again.");
  });
  const nudgeBy=(r:number,u:number,t:number)=>{
    const h=state?.selected?.handle;if(!rig||!h)return;
    announce=true;rig.nudge(h,r,u,t);
  };
  nudge.querySelectorAll<HTMLButtonElement>("[data-nudge]").forEach(b=>b.addEventListener("click",()=>{
    const [r,u,t]=b.dataset.nudge!.split(",").map(Number);nudgeBy(r!,u!,t!);
  }));
  const KEYS:Record<string,readonly [number,number,number]>={
    ArrowLeft:[-1,0,0],ArrowRight:[1,0,0],ArrowUp:[0,1,0],ArrowDown:[0,-1,0],PageUp:[0,0,-1],PageDown:[0,0,1]};
  nudge.addEventListener("keydown",e=>{
    const k=KEYS[e.key];if(!k)return;
    e.preventDefault();nudgeBy(...k);
  });
  tiltForward.addEventListener("input",()=>rig?.setBodyTilt({forward:Number(tiltForward.value)/DEG}));
  tiltSide.addEventListener("input",()=>rig?.setBodyTilt({side:Number(tiltSide.value)/DEG}));
  /** A slider let go: say what came of it, once. */
  const sayResult=()=>{if(state?.last)say(rigResultText(state.last).text);};
  for(const t of [tiltForward,tiltSide])t.addEventListener("change",sayResult);
  q("#studio-posing-centre").addEventListener("click",()=>{rig?.centreBody();say("Hips centred.");});
  clearPole.addEventListener("click",()=>{
    const h=state?.selected?.handle;if(!h?.startsWith("pole_"))return;
    rig?.clearPole(h.slice(5) as RigLimb);say("Direction cleared; the solver chooses the bend.");
  });
  footPlanted.addEventListener("change",()=>{
    if(!footLimb)return;
    rig?.setFootPlanted(footLimb,footPlanted.checked);
    say(footPlanted.checked?"Sole and toes planted where they are.":"Sole free: the foot keeps its place but not its angle.");
  });
  for(const k of FOOT_CONTROLS){
    const input=footInputs[k];
    input.addEventListener("input",()=>{if(footLimb)rig?.setFoot(footLimb,{[k]:Number(input.value)/DEG},k);});
    input.addEventListener("change",sayResult);
  }
  for(const r of footPivots)r.addEventListener("change",()=>{
    if(!r.checked||!footLimb)return;
    rig?.setFoot(footLimb,{swivelPivot:r.value as "heel"|"ball"|"tip"},"swivel pivot");
    say(`Swivel about the ${r.value==="tip"?"toes":r.value}.`);
  });
  footFlat.addEventListener("click",()=>{if(!footLimb)return;rig?.setFoot(footLimb,{roll:0,bank:0,swivel:0,toes:0},"flatten");say("Foot flat on the ground.");});
  plant.addEventListener("click",()=>{rig?.plantFeet();say("Both feet planted.");});
  clavicle.addEventListener("change",()=>{rig?.setAutoClavicle(clavicle.checked);say(clavicle.checked?"Shoulders follow the arms.":"Shoulders move only when you move them.");});
  logDetails.addEventListener("toggle",()=>{if(logDetails.open){logText.textContent=logReport();logText.scrollTop=logText.scrollHeight;}});
  q("#studio-posing-log-copy").addEventListener("click",async()=>{
    const text=logReport();
    try{await navigator.clipboard.writeText(text);say("Log copied.");}
    catch{
      // No clipboard (an insecure page or a refused permission): show the
      // log selected, ready to copy by hand.
      logDetails.open=true;logText.textContent=text;
      const range=document.createRange();range.selectNodeContents(logText);
      const sel=getSelection();sel?.removeAllRanges();sel?.addRange(range);logText.focus();
      say("Copying is blocked here; the log is shown and selected. Press Control or Command and C to copy it.");
    }
  });
  q("#studio-posing-log-download").addEventListener("click",()=>{
    const url=URL.createObjectURL(new Blob([logReport()],{type:"text/plain"}));
    const a=Object.assign(document.createElement("a"),{href:url,download:`trilok-pose-log-${new Date().toISOString().replace(/[:.]/g,"-")}.txt`});
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),0);
    say("Log downloaded.");
  });
  return {close(){if(on.checked){host.setRigCheck(false);render(null);}}};
}
