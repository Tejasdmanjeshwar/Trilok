/** The browser's Back button can bring a page back from memory as it was
 * left: after `pagehide` freed its scene, so a dead picture. Load it anew. */
export function reloadWhenRestored(page:Window=window):void{
  page.addEventListener("pageshow",event=>{if(event.persisted)page.location.reload();});
}
