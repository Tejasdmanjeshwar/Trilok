import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";

/**
 * Owner (15 Dec): every fight cleans up its state before it starts; only
 * safe reusable assets carry over. The Lab's module state (apps/web/src/main.ts)
 * is either reset for each encounter (reset()) or listed here with why it
 * is kept. A new `let` must take one side or the other.
 */
const KEPT:Readonly<Record<string,string>>={
  frames:"frame counter of the page",
  frameSeconds:"frame clock of the page",
  previous:"last frame time of the page",
  quality:"render quality setting",
  metricsCost:"cost of the review readout",
  sceneObjects:"scene object count (scene is reused)",
  sceneCountedAt:"when the scene was counted",
  battleOpenedAfterMs:"set each time a battle opens (load timing)",
  heroFraming:"set from each body when it is built",
  enemyFraming:"set from each body when it is built",
  reviewCamera:"review harness control, not fight state",
  shadowHalf:"the sun's shadow box over the fighters (SHADOW_CONFIG), set every frame, not fight state",
  shadowFallback:"the device's shadow map size, kept for the session (a slow device stays on the smaller map)",
  slowFrames:"the device's frame-time measure for the shadow fallback, kept for the session",
  arena:"the arena scene, a reusable asset (rebuilt only on a quality change)",
  decisionJournal:"replaced by newEnemyBrain() in reset()",
  presentation:"set by setPhase() in reset()",
  phaseAt:"set by setPhase() in reset()",
};
const source=readFileSync("apps/web/src/main.ts","utf8");
function topLevelLets():string[]{
  const names=new Set<string>();
  for(const line of source.match(/^let\s+.*$/gm)??[]){
    const decl=line.replace(/^let\s+/,"");
    // Names declared on the line (`a=1,b:T=2`), skipping type and value text.
    let depth=0,start=0;
    for(let i=0;i<=decl.length;i++){
      const c=decl[i];
      if(c==="("||c==="{"||c==="["||c==="<")depth++;
      else if(c===")"||c==="}"||c==="]"||c===">")depth--;
      else if((c===","&&depth===0)||i===decl.length){
        const m=decl.slice(start,i).match(/^\s*([A-Za-z_]\w*)\s*[:=;]/);
        if(m)names.add(m[1]!);
        start=i+1;
      }
    }
  }
  return [...names];
}
function resetBody():string{
  const at=source.indexOf("function reset(): void {");
  expect(at).toBeGreaterThan(0);
  return source.slice(at,source.indexOf("\n}\n",at));
}

describe("each encounter starts clean",()=>{
  it("resets every piece of the Lab's fight state, or says why it is kept",()=>{
    const body=resetBody();
    const names=topLevelLets();
    expect(names.length).toBeGreaterThan(50);
    const unhandled=names.filter(n=>!KEPT[n]&&!new RegExp("\\b"+n+"(\\s*=[^=]|\\+\\+)").test(body));
    expect(unhandled).toEqual([]);
    // Nothing kept that is not there any more.
    expect(Object.keys(KEPT).filter(n=>!names.includes(n))).toEqual([]);
  });
});
