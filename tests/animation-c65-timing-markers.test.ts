import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {describe,expect,it} from "vitest";
import actions from "../assets/animations/library/actions/manifest.json";
import traversal from "../assets/animations/library/locomotion/traversal/manifest.json";
import {catalogEntry} from "../apps/web/src/studio/StudioAnimationCatalog";
import {studioClipEvents} from "../apps/web/src/studio/StudioAnimationLibrary";

/** C6.5 presentation timing markers: authored input, copied by the baker
 * into each manifest entry, read by the Studio timeline. */
const eventsBytes=readFileSync("assets/animations/sources/c65-clip-events-v1.json");
const authored=JSON.parse(eventsBytes.toString("utf8")) as
  {kinds:string[];clips:Record<string,{kind:string;at:number}[]>};
const entries=[...actions.entries,...traversal.entries];

/** Required kinds per product ID (exact or prefix); loops and stance
 * transitions need none. Extra kinds are allowed (the sword dash also cuts). */
const REQUIRED:[RegExp,string[]][]=[
  [/^attack\..*\.recover$/,["recover"]],
  [/^attack\./,["windup","strike","recover"]],
  [/^defend\.sword\.block$/,["guard-on","guard-off"]],
  [/^defend\.shield\.break$/,["impact","guard-off"]],
  [/^react\.hit\.knockback$/,["impact","land"]],
  [/^react\.hit\./,["impact"]],
  [/^react\.death$/,["impact","land"]],
  [/^react\.recover\./,["recover"]],
  [/^throw\.overhand$/,["windup","release","recover"]],
  [/^spell\.simple\.cast$/,["release","recover"]],
  [/^dodge\./,["takeoff","land"]],
  [/^move\.jump(\.athletic)?\.start$/,["takeoff"]],
  [/^move\.jump(\.athletic)?\.land$/,["land"]],
  [/^move\.slide\.start$/,["takeoff","land"]],
  [/^move\.slide\.exit$/,["recover"]],
  [/^move\.climb\./,["takeoff","land"]],
];
const ORDER:[string,string][]=[["windup","strike"],["windup","release"],["strike","recover"],
  ["release","recover"],["guard-on","guard-off"],["takeoff","land"],["impact","land"],
  ["impact","guard-off"]];

describe("C6.5 timing markers",()=>{
  it("cover every C6.5 clip, and the manifests carry exactly the authored markers",()=>{
    expect(entries).toHaveLength(41);
    expect(Object.keys(authored.clips).sort()).toEqual(entries.map(e=>e.id).sort());
    const sha=createHash("sha256").update(eventsBytes).digest("hex");
    expect(actions.eventsInputSha256).toBe(sha);
    expect(traversal.eventsInputSha256).toBe(sha);
    for(const entry of entries){
      expect(entry.events,entry.id).toEqual(authored.clips[entry.id]);
      expect(studioClipEvents(entry.id),entry.id).toEqual(authored.clips[entry.id]);
    }
  });
  it("stay inside 0..1, in time order, with known kinds in kind order",()=>{
    for(const [id,events] of Object.entries(authored.clips)){
      events.forEach((e,i)=>{
        expect(authored.kinds,id).toContain(e.kind);
        expect(e.at,id).toBeGreaterThanOrEqual(0);
        expect(e.at,id).toBeLessThanOrEqual(1);
        if(i)expect(e.at,id).toBeGreaterThanOrEqual(events[i-1]!.at);
      });
      for(const [a,b] of ORDER){
        const as=events.filter(e=>e.kind===a).map(e=>e.at);
        const bs=events.filter(e=>e.kind===b).map(e=>e.at);
        if(as.length&&bs.length)expect(Math.max(...as),id+" "+a+"<"+b).toBeLessThanOrEqual(Math.min(...bs));
      }
    }
  });
  it("have the required kinds per category, and none on loops",()=>{
    for(const entry of entries){
      const productId=catalogEntry(entry.id)!.productId;
      const kinds=new Set(entry.events.map(e=>e.kind));
      const rule=REQUIRED.find(([pattern])=>pattern.test(productId));
      if(entry.playback==="loop"){
        expect(kinds.size,productId).toBe(0);
        continue;
      }
      for(const kind of rule?.[1]??[])expect(kinds.has(kind),productId+" "+kind).toBe(true);
    }
    // Only the spell stance clips are one-shots with no markers.
    const unmarked=entries.filter(e=>e.playback==="once"&&!e.events.length)
      .map(e=>catalogEntry(e.id)!.productId).sort();
    expect(unmarked).toEqual(["spell.simple.enter","spell.simple.exit"]);
  });
  it("puts each combo strike in its own swing",()=>{
    const strikes=(id:string)=>studioClipEvents(id).filter(e=>e.kind==="strike").length;
    expect(strikes("attack.sword.rapid")).toBe(3);
    expect(strikes("attack.sword.heavy")).toBe(4);
    expect(strikes("attack.sword.light-a")).toBe(1);
    expect(studioClipEvents("idle.stand")).toEqual([]);
  });
});
