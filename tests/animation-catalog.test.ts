import {describe,expect,it} from "vitest";
import {existsSync,readdirSync} from "node:fs";
import {ANIMATION_CATALOG,ANIMATION_ID_ALIASES,animationLabel,assetIdFor,productIdFor}
  from "../apps/web/src/studio/StudioAnimationCatalog";
import {COMBAT_HOLD_PRESETS} from "../apps/web/src/studio/StudioCombatClips";

// combat-actions is committed after its CI bake is reviewed; until then it is absent.
const clipIds=(dir:string)=>existsSync("assets/animations/library/"+dir)?
  readdirSync("assets/animations/library/"+dir)
    .filter(f=>f.endsWith(".clip.json")).map(f=>f.replace(/\.clip\.json$/,"")):[];

describe("animation product catalog",()=>{
  it("names every bundled clip exactly once",()=>{
    const bundled=[
      ...clipIds("locomotion/base"),...clipIds("locomotion/directional"),
      ...clipIds("combat"),...clipIds("combat-actions"),...clipIds("archery-actions"),...clipIds("variants"),...clipIds("actions"),
      ...clipIds("locomotion/traversal"),
      ...["greatsword","sword-shield","axe","dodge","locomotion","longbow","adventure","injured","hit","combo","death"].flatMap(pack=>clipIds("mixamo-packs/"+pack)),
      // The alternate jog file keeps its historical name; its asset ID is human-jog.
      ...clipIds("locomotion/alt").map(id=>id==="human-run"?"human-jog":id),
    ];
    const assets=new Set(ANIMATION_CATALOG.map(e=>e.assetId));
    for(const id of bundled)expect(assets.has(id),id).toBe(true);
    for(const [id] of COMBAT_HOLD_PRESETS)expect(assets.has(id),id).toBe(true);
    expect(new Set(ANIMATION_CATALOG.map(e=>e.productId)).size).toBe(ANIMATION_CATALOG.length);
  });
  it("uses product names without vendor or phase codes",()=>{
    for(const e of ANIMATION_CATALOG){
      expect(e.productId).toMatch(/^[a-z]+(\.[a-z0-9-]+)+$/);
      expect(e.productId.startsWith(e.category+".")).toBe(true);
      expect(e.label).not.toMatch(/kevin|ual|quaternius|kaykit|mixamo|c6\.?\d/i);
    }
  });
  it("resolves product IDs, asset IDs and aliases both ways",()=>{
    expect(assetIdFor("throw.spear.ready")).toBe("throwing-spear-hold");
    expect(productIdFor("throwing-spear-hold")).toBe("throw.spear.ready");
    expect(assetIdFor("move.walk.forward")).toBe("human-kevin-walk");
    expect(assetIdFor("move.sprint.forward")).toBe("human-kevin-sprint-forward");
    expect(assetIdFor("human-run")).toBe("human-jog");
    expect(animationLabel("archer-bow-shot-hold")).toBe("Bow · full draw hold");
    for(const target of Object.values(ANIMATION_ID_ALIASES))
      expect(ANIMATION_CATALOG.some(e=>e.productId===target)).toBe(true);
    expect(()=>animationLabel("not-a-clip")).toThrow(/catalog/);
  });
});
