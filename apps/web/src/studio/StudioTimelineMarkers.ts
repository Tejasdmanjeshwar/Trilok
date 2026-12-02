import type {StudioClipEvent,StudioClipEventKind} from "./StudioAnimationLibrary";

export const TIMING_MARKER_LABELS:Readonly<Record<StudioClipEventKind,string>>=Object.freeze({
  "windup":"Wind-up","strike":"Strike","release":"Release","recover":"Recover",
  "guard-on":"Guard up","guard-off":"Guard down","takeoff":"Take-off","land":"Land","swap":"Bow to/from back",
  "impact":"Impact","grab":"Arrow from quiver","nock":"Arrow on string",
});

/**
 * Draws a clip's timing markers as ticks under the Studio timeline; each tick
 * seeks to its marker. Called on every playback update, so it only rebuilds
 * when the clip's markers or length change.
 */
export function renderTimelineMarkers(container:HTMLElement,events:readonly StudioClipEvent[],
  durationSeconds:number,seek:(seconds:number)=>void):void {
  const key=durationSeconds.toFixed(4)+"|"+events.map(e=>e.kind+"@"+e.at).join(",");
  if(container.dataset.markers===key)return;
  container.dataset.markers=key;
  container.replaceChildren();
  container.hidden=!events.length||!(durationSeconds>0);
  if(container.hidden)return;
  for(const event of events){
    const seconds=event.at*durationSeconds;
    const label=TIMING_MARKER_LABELS[event.kind]+" · "+seconds.toFixed(2)+" s";
    const tick=document.createElement("button");
    tick.type="button";
    tick.className="studio-timeline-marker";
    tick.dataset.kind=event.kind;
    tick.style.setProperty("--at",String(event.at));
    tick.title=label;
    tick.setAttribute("aria-label",label);
    tick.addEventListener("click",()=>seek(seconds));
    container.append(tick);
  }
}
