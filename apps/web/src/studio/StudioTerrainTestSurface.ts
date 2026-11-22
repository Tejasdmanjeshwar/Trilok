import type {GroundContactSurface} from "./GroundedFootContacts";

/**
 * Reproducible, world-space Studio terrain QA surfaces. This is a presentation
 * fixture, not a collider and not a source of actor displacement.
 * Each analytic query is also used to generate the exact visible mesh.
 */
export type StudioTerrainMode = "flat"|"incline"|"split"|"step"|"irregular";
const modes:readonly StudioTerrainMode[]=["flat","incline","split","step","irregular"];
export function studioTerrainMode(value:string|null):StudioTerrainMode {
  return modes.includes(value as StudioTerrainMode)?value as StudioTerrainMode:"flat";
}
export function createStudioTerrainSurface(
  mode:StudioTerrainMode,
):GroundContactSurface {
  if(!modes.includes(mode))throw new Error("Invalid Studio terrain fixture");
  return {
    heightAt(x:number,z:number):number|undefined {
      if(!Number.isFinite(x)||!Number.isFinite(z))return undefined;
      switch(mode){
        case "flat":return 0;
        case "incline":return .11*x;
        // Unequal left/right support on a smoothly blended cross-slope;
        // continuous geometry prevents edge-dependent vertex ambiguity.
        case "split":return .052*Math.tanh(x*9);
        case "step":return z>.12?.072:0;
        case "irregular":return .027*Math.sin(x*6)*Math.cos(z*4)+
          .014*Math.sin(z*9);
      }
    },
  };
}
