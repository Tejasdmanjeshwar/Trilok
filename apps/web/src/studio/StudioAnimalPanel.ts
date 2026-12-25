import {ANIMAL_USES,STUDIO_ANIMALS,clipsForUse,type AnimalUse,type StudioAnimal,
  type StudioAnimalClip} from "./StudioAnimalCatalog";
import {createStudioAnimalStage,type StudioAnimalStage} from "./StudioAnimalStage";
import {STUDIO_VIEWS,type StudioLight,type StudioView} from "./StudioPresentation";

export interface StudioAnimalPanel {
  open(light:StudioLight):void;
  close():void;
  dispose():void;
}

/** The Animals section: picker and clips in the inspector, preview and
 * playback on the stage. Imported on first use only. */
export function createStudioAnimalPanel(panel:HTMLElement,stageHost:HTMLElement,
  onLabel:(label:string)=>void):StudioAnimalPanel {
  panel.innerHTML=String.raw`
    <fieldset class="studio-fieldset">
      <legend>Animal</legend>
      <div class="studio-chips" role="group" aria-label="Animal" id="studio-animal-list"></div>
    </fieldset>
    <fieldset class="studio-fieldset">
      <legend>Movement</legend>
      <div class="studio-chips" role="group" aria-label="Filter animal movements by use" id="studio-animal-uses"></div>
      <div class="studio-animal-clips" role="group" aria-label="Animal movement" id="studio-animal-clips"></div>
    </fieldset>
    <fieldset class="studio-fieldset">
      <legend>Camera angle</legend>
      <div class="studio-chips" role="group" aria-label="Animal camera angle" id="studio-animal-views"></div>
    </fieldset>`;
  stageHost.innerHTML=String.raw`
    <div class="studio-animal-viewport" id="studio-animal-viewport" aria-label="Three-dimensional animal stage"></div>
    <p class="studio-animal-status" id="studio-animal-status" role="status"></p>
    <button type="button" class="studio-animal-retry" id="studio-animal-retry" hidden>Try again</button>
    <div class="studio-transport" role="group" aria-label="Animal playback">
      <button type="button" id="studio-animal-play" disabled>Play</button>
      <div class="studio-timeline">
        <input id="studio-animal-time" type="range" min="0" max="1" step=".001" value="0" aria-label="Animal timeline in seconds" disabled />
      </div>
      <output id="studio-animal-clock" for="studio-animal-time">0.00 / 0.00 s</output>
      <select id="studio-animal-speed" aria-label="Animal playback speed">
        <option value=".5">0.5×</option><option value="1" selected>1×</option>
        <option value="1.5">1.5×</option><option value="2">2×</option>
      </select>
      <label class="studio-switch studio-transport-loop"><input type="checkbox" id="studio-animal-loop" checked /> Loop</label>
    </div>`;
  const q=<T extends HTMLElement>(root:HTMLElement,id:string):T=>{
    const found=root.querySelector<T>("#"+id);
    if(!found)throw new Error("Animal control missing: "+id);
    return found;
  };
  const status=q<HTMLElement>(stageHost,"studio-animal-status");
  const retry=q<HTMLButtonElement>(stageHost,"studio-animal-retry");
  const play=q<HTMLButtonElement>(stageHost,"studio-animal-play");
  const time=q<HTMLInputElement>(stageHost,"studio-animal-time");
  const clock=q<HTMLOutputElement>(stageHost,"studio-animal-clock");
  const speed=q<HTMLSelectElement>(stageHost,"studio-animal-speed");
  const loop=q<HTMLInputElement>(stageHost,"studio-animal-loop");
  const clipList=q<HTMLElement>(panel,"studio-animal-clips");

  let animal:StudioAnimal=STUDIO_ANIMALS[0]!;
  let clip:StudioAnimalClip=animal.clips[0]!;
  let use:AnimalUse|"all"="all";
  let ready=false,opened=false,playing=false;
  let light:StudioLight="daylight";
  let stage:StudioAnimalStage|undefined;

  function choices<T extends string>(host:HTMLElement,items:readonly (readonly [T,string])[],
    selected:T,choose:(id:T)=>void):void {
    host.replaceChildren(...items.map(([id,label])=>{
      const button=document.createElement("button");
      button.type="button";button.textContent=label;button.dataset.choice=id;
      button.setAttribute("aria-pressed",String(id===selected));
      button.addEventListener("click",()=>{
        for(const other of host.querySelectorAll("button"))
          other.setAttribute("aria-pressed",String(other===button));
        choose(id);
      });
      return button;
    }));
  }
  const label=():void=>{if(opened)onLabel(animal.label+" · "+clip.label);};
  function renderClips():void {
    choices(clipList,clipsForUse(animal,use).map(c=>[c.name,c.label] as const),clip.name,name=>{
      clip=animal.clips.find(c=>c.name===name)??clip;
      startClip(true);
    });
  }
  function startClip(playNow:boolean):void {
    label();
    loop.checked=clip.loop;
    if(ready)stage?.playClip(clip,playNow);
  }
  async function showAnimal():Promise<void> {
    ready=false;play.disabled=time.disabled=true;
    retry.hidden=true;
    status.textContent="Bringing in the "+animal.label.toLowerCase()+"…";
    label();
    try{
      stage??=createStudioAnimalStage(q(stageHost,"studio-animal-viewport"),state=>{
        playing=state.playing;
        play.textContent=playing?"Pause":"Play";
        play.setAttribute("aria-label",playing?"Pause animal animation":"Play animal animation");
        time.max=String(state.durationSeconds);
        time.value=String(state.timeSeconds);
        clock.textContent=state.timeSeconds.toFixed(2)+" / "+state.durationSeconds.toFixed(2)+" s";
      });
      stage.setLight(light);
      stage.setSpeed(Number(speed.value));
      stage.setActive(opened);
      if(!await stage.show(animal))return;
      ready=true;play.disabled=time.disabled=false;
      status.textContent="";
      startClip(!matchMedia("(prefers-reduced-motion:reduce)").matches);
    }catch(error){
      console.error("Studio animal unavailable",error);
      status.textContent="The animal could not be opened. Check your connection and try again.";
      retry.hidden=false;
    }
  }
  choices(q(panel,"studio-animal-list"),STUDIO_ANIMALS.map(a=>[a.id,a.label] as const),animal.id,id=>{
    animal=STUDIO_ANIMALS.find(a=>a.id===id)??animal;
    clip=animal.clips.find(c=>c.name===clip.name)??animal.clips[0]!;
    renderClips();
    void showAnimal();
  });
  choices(q(panel,"studio-animal-uses"),[["all","All"] as const,
    ...(Object.entries(ANIMAL_USES) as [AnimalUse,string][])],use,id=>{use=id;renderClips();});
  choices(q(panel,"studio-animal-views"),(Object.keys(STUDIO_VIEWS) as StudioView[])
    .map(id=>[id,STUDIO_VIEWS[id].label] as const),"three-quarter",id=>stage?.setView(id));
  renderClips();
  retry.addEventListener("click",()=>void showAnimal());
  play.addEventListener("click",()=>stage?.setPlaying(!playing));
  time.addEventListener("input",()=>stage?.seek(Number(time.value)));
  speed.addEventListener("change",()=>stage?.setSpeed(Number(speed.value)));
  loop.addEventListener("change",()=>stage?.setLoop(loop.checked));

  return {
    open(next){
      opened=true;light=next;label();
      stage?.setLight(next);stage?.setActive(true);
      if(!stage)void showAnimal();
    },
    close(){opened=false;stage?.setActive(false);},
    dispose(){stage?.dispose();stage=undefined;},
  };
}
