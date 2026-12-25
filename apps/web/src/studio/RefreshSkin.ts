import type {StudioHumanModel} from "./StudioHumanModel";

/** Attached SkinnedMesh refreshes its inverse bind transform only in
 * updateMatrixWorld. Refresh ancestors and bones first, then the mesh,
 * before any CPU skin reads (including the first frame after reparenting). */
export function refreshSkin(model:StudioHumanModel):void {
  const root=model.human.spike.character.root;
  root.parent?.updateWorldMatrix(true,false);
  root.updateMatrixWorld(true);
}
