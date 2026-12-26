import {describe,expect,it} from "vitest";
import {readdirSync,readFileSync} from "node:fs";
import {freshFight} from "../apps/web/src/fight/Fight";

/**
 * Owner (15 Dec): every fight cleans up its state before it starts; only
 * safe reusable assets carry over. The fight's own state (fight/Fight) is
 * all made new by freshFight(), except what reset() names to carry over; the
 * rest of the Lab's module state (main.ts) is reset for each encounter, or
 * listed here with why it is kept. New state must take one side or the other.
 */
const KEPT:Readonly<Record<string,string>>={
  previous:"last frame time of the page",
  quality:"render quality setting",
  pendingDetail:"a resolution change waiting for the next draw",
  battleOpenedAfterMs:"set each time a battle opens (load timing)",
  heroFraming:"set from each body when it is built",
  enemyFraming:"set from each body when it is built",
  reviewCamera:"review harness control, not fight state",
  shadowHalf:"the sun's shadow box over the fighters (SHADOW_CONFIG), set every frame, not fight state",
  arena:"the arena scene, a reusable asset (rebuilt only on a quality change)",
  decisionJournal:"replaced by newEnemyBrain() in reset()",
};
/** Of the fight's state, what a new one does not begin with. */
const CARRIED:Readonly<Record<string,string>>={
  controls:"page-level browser bindings; reset clears encounter inputs and camera state",
  presentation:"set by setPhase() in reset()",
  phaseAt:"set by setPhase() in reset()",
  sweepStats:"the reviews' counts over all fights of the page",
  intentStats:"the reviews' counts over all fights of the page",
  reflexStats:"the reviews' counts over all fights of the page",
  metricsCost:"cost of the review readout",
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
    expect(names.length).toBeGreaterThan(15);
    const unhandled=names.filter(n=>!KEPT[n]&&!new RegExp("\\b"+n+"(\\s*=[^=]|\\+\\+)").test(body));
    expect(unhandled).toEqual([]);
    // Nothing kept that is not there any more.
    expect(Object.keys(KEPT).filter(n=>!names.includes(n))).toEqual([]);
  });
  it("makes the fight's own state new, all but what it names",()=>{
    const named=resetBody().match(/const \{([\w,]+)\}=duel;\s*Object\.assign\(duel,freshFight\(\),\{([\w,]+)\}\);/);
    expect(named?.[1]).toBe(named?.[2]);
    expect(named?.[1]?.split(",").sort()).toEqual(Object.keys(CARRIED).sort());
  });
  it("gives each fight records of its own",()=>{
    const [one,other]=[freshFight(),freshFight()] as unknown as Record<string,unknown>[];
    for(const [name,value] of Object.entries(one!))if(value&&typeof value==="object")expect(value,name).not.toBe(other![name]);
  });
  it("keeps the fight's state out of its modules",()=>{
    const folder="apps/web/src/fight/";
    for(const file of readdirSync(folder))
      expect(readFileSync(folder+file,"utf8").match(/^(export )?let .*$/gm),file).toBeNull();
  });
});
