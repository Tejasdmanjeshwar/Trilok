import {catalogEntry} from "./StudioAnimationCatalog";

/**
 * Pose workspace behaviour: mode switch (Pose / Animate / Transition),
 * category chips, the movement direction pad and the stance A→B tester.
 * Every control it drives is an existing Studio control, so the viewport API
 * and the e2e selectors stay the same.
 */
export type PoseWorkspaceMode="pose"|"animate"|"transition";
const MODES:readonly PoseWorkspaceMode[]=["pose","animate","transition"];
const HINTS:Readonly<Record<PoseWorkspaceMode,string>>={
  pose:"Hold one frame and inspect it. Pick a body pose, a stance, a prop and an expression.",
  animate:"Stack layers from the body up. Playback controls sit under the preview.",
  transition:"Check how one stance blends into another, or steer movement with the direction pad.",
};

export interface PoseWorkspaceViewport {
  playAnimation(playing:boolean):void;
  setStanceTransitionSeconds(seconds:number):void;
}
export interface PoseWorkspace {
  readonly mode:PoseWorkspaceMode;
  /** Called when the Pose section opens or closes. */
  setSectionVisible(visible:boolean):void;
  /** Call after an option list is rebuilt so chip filtering stays applied. */
  refreshChips():void;
  dispose():void;
}

/** Product category for an option value; used by the chips. */
export function optionCategory(value:string):string|undefined {
  const found=catalogEntry(value);
  if(!found)return undefined;
  // The alt set and each animation pack have their own chip.
  return found.library!=="primary"?found.library:found.category==="turn"?"move":found.category;
}
export function tagOptionCategories(select:HTMLSelectElement):void {
  for(const option of select.options){
    const category=optionCategory(option.value);
    if(category)option.dataset.category=category;
  }
}

export function installPoseWorkspace(root:ParentNode,viewport:PoseWorkspaceViewport,
  playing:()=>boolean):PoseWorkspace {
  const q=<T extends Element>(selector:string):T=>{
    const found=root.querySelector<T>(selector);
    if(!found)throw new Error("Pose workspace control missing: "+selector);
    return found;
  };
  const panel=q<HTMLElement>("#studio-pose-panel");
  const transport=q<HTMLElement>("#studio-transport");
  const hint=q<HTMLElement>("#studio-pose-mode-hint");
  const stance=q<HTMLSelectElement>("#studio-private-upper-clip");
  const direction=q<HTMLSelectElement>("#studio-movement-direction");
  const speed=q<HTMLInputElement>("#studio-movement-speed");
  let mode:PoseWorkspaceMode="animate";
  let sectionVisible=false;
  const cleanups:(()=>void)[]=[];
  const on=<K extends keyof HTMLElementEventMap>(target:HTMLElement,type:K,
    handler:(event:HTMLElementEventMap[K])=>void):void=>{
    target.addEventListener(type,handler);
    cleanups.push(()=>target.removeEventListener(type,handler));
  };

  // Transport sits under the viewport; shrink the canvas so it never covers the feet.
  const stage=transport.closest<HTMLElement>(".studio-stage");
  const measure=():void=>{
    stage?.style.setProperty("--studio-transport-height",
      transport.hidden?"0px":transport.offsetHeight+"px");
  };
  const resize=typeof ResizeObserver==="undefined"?undefined:new ResizeObserver(measure);
  resize?.observe(transport);
  cleanups.push(()=>resize?.disconnect());
  const syncTransport=():void=>{
    transport.hidden=!sectionVisible||mode==="pose";
    measure();
  };

  function setMode(next:PoseWorkspaceMode):void {
    mode=next;
    panel.dataset.poseMode=next;
    for(const button of panel.querySelectorAll<HTMLButtonElement>("[data-pose-mode-button]"))
      button.setAttribute("aria-pressed",String(button.dataset.poseModeButton===next));
    for(const layer of panel.querySelectorAll<HTMLElement>(".studio-layer[data-modes]"))
      layer.hidden=!(layer.dataset.modes??"").split(" ").includes(next);
    hint.textContent=HINTS[next];
    if(next==="pose"&&playing())viewport.playAnimation(false);
    if(next!=="transition")stopTransition();
    syncTransport();
  }
  for(const button of panel.querySelectorAll<HTMLButtonElement>("[data-pose-mode-button]"))
    on(button,"click",()=>{
      const next=button.dataset.poseModeButton as PoseWorkspaceMode;
      if(MODES.includes(next))setMode(next);
    });

  // Category chips filter the option list of their target select.
  const chipGroups=[...panel.querySelectorAll<HTMLElement>(".studio-chips[data-chip-target]")];
  function applyChips(group:HTMLElement):void {
    const target=root.querySelector<HTMLSelectElement>("#"+group.dataset.chipTarget);
    if(!target)return;
    const active=group.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.dataset.chip??"all";
    tagOptionCategories(target);
    for(const option of target.options){
      const category=option.dataset.category;
      // Untagged entries (Static pose, Movement transitions, "none") always stay.
      option.hidden=active!=="all"&&!!category&&category!==active;
    }
  }
  for(const group of chipGroups){
    for(const chip of group.querySelectorAll<HTMLButtonElement>("[data-chip]"))
      on(chip,"click",()=>{
        for(const other of group.querySelectorAll<HTMLButtonElement>("[data-chip]"))
          other.setAttribute("aria-pressed",String(other===chip));
        applyChips(group);
      });
    applyChips(group);
  }

  // Direction pad drives the existing direction select and pace slider.
  const pad=[...panel.querySelectorAll<HTMLButtonElement>(".studio-dpad [data-direction]")];
  const syncPad=():void=>{
    const standing=Number(speed.value)<.05&&!direction.value.startsWith("turn-");
    for(const button of pad)button.setAttribute("aria-pressed",String(
      button.dataset.direction==="stop"?standing:
        !standing&&button.dataset.direction===direction.value));
  };
  for(const button of pad)on(button,"click",()=>{
    const wanted=button.dataset.direction!;
    if(wanted==="stop"){
      speed.value="0";
      speed.dispatchEvent(new Event("input",{bubbles:true}));
    }else{
      direction.value=wanted;
      direction.dispatchEvent(new Event("change",{bubbles:true}));
      if(!wanted.startsWith("turn-")&&Number(speed.value)<.05){
        speed.value=".3";
        speed.dispatchEvent(new Event("input",{bubbles:true}));
      }
    }
    syncPad();
  });
  on(direction,"change",syncPad);
  on(speed,"input",syncPad);
  syncPad();

  // Stance transition tester: A, hold, blend into B; optionally ping-pong.
  const from=q<HTMLSelectElement>("#studio-transition-from");
  const to=q<HTMLSelectElement>("#studio-transition-to");
  const hold=q<HTMLInputElement>("#studio-transition-hold");
  const holdValue=q<HTMLOutputElement>("#studio-transition-hold-value");
  const blend=q<HTMLInputElement>("#studio-transition-blend");
  const blendValue=q<HTMLOutputElement>("#studio-transition-blend-value");
  const repeat=q<HTMLInputElement>("#studio-transition-repeat");
  const run=q<HTMLButtonElement>("#studio-transition-run");
  const stop=q<HTMLButtonElement>("#studio-transition-stop");
  let timer:number|undefined;
  function fillTransitionChoices():void {
    const choices=[...stance.options].filter(o=>o.value);
    for(const [select,index] of [[from,0],[to,1]] as const){
      const prior=select.value;
      select.replaceChildren(...choices.map(o=>new Option(o.textContent??o.value,o.value)));
      select.value=choices.some(o=>o.value===prior)?prior:(choices[index]?.value??"");
    }
    run.disabled=choices.length<2;
  }
  function chooseStance(id:string):void {
    stance.value=id;
    stance.dispatchEvent(new Event("change",{bubbles:true}));
  }
  function stopTransition():void {
    if(timer!==undefined)window.clearTimeout(timer);
    timer=undefined;
    stop.disabled=true;
  }
  function playTransition():void {
    stopTransition();
    if(!from.value||!to.value)return;
    viewport.setStanceTransitionSeconds(Number(blend.value));
    stop.disabled=false;
    const holdMs=Number(hold.value)*1000;
    let atA=true;
    chooseStance(from.value);
    const step=():void=>{
      atA=!atA;
      chooseStance(atA?from.value:to.value);
      if(repeat.checked)timer=window.setTimeout(step,holdMs+Number(blend.value)*1000);
      else{timer=undefined;stop.disabled=true;}
    };
    timer=window.setTimeout(step,holdMs);
  }
  on(hold,"input",()=>{holdValue.textContent=Number(hold.value).toFixed(2)+" s";});
  on(blend,"input",()=>{
    blendValue.textContent=Number(blend.value).toFixed(2)+" s";
    viewport.setStanceTransitionSeconds(Number(blend.value));
  });
  on(run,"click",playTransition);
  on(stop,"click",stopTransition);
  fillTransitionChoices();

  // Developer drawer toggles the hidden reference options in place.
  const devShow=q<HTMLInputElement>("#studio-dev-show");
  devShow.checked=new URLSearchParams(location.search).has("dev");
  on(devShow,"change",()=>{
    for(const node of root.querySelectorAll<HTMLElement>("[data-dev-tool]"))
      node.hidden=!devShow.checked;
  });

  setMode("animate");
  return {
    get mode(){return mode;},
    setSectionVisible(visible:boolean){
      sectionVisible=visible;
      if(!visible)stopTransition();
      syncTransport();
    },
    refreshChips(){
      for(const group of chipGroups)applyChips(group);
      fillTransitionChoices();
    },
    dispose(){stopTransition();for(const cleanup of cleanups.splice(0))cleanup();},
  };
}
