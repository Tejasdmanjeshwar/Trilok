type OrientationControl={
  lock?:(orientation:"landscape")=>Promise<void>;
  unlock?:()=>void;
};

// Rotation locks require a user gesture and, on many phones, fullscreen.
// Keep the existing view usable when an embedded browser denies either request.
export async function requestLandscape(doc:Document,orientation:OrientationControl|undefined){
  const alreadyFull=!!doc.fullscreenElement;
  if(!alreadyFull&&doc.documentElement.requestFullscreen){
    try{await doc.documentElement.requestFullscreen()}catch{/* Try the installed-app orientation API. */}
  }
  if(orientation?.lock){
    try{
      await orientation.lock("landscape");
      return {locked:true,entered:!alreadyFull&&!!doc.fullscreenElement};
    }catch{/* Manual rotation remains available. */}
  }
  return {locked:false,entered:!alreadyFull&&!!doc.fullscreenElement};
}

export function landscapeControls(panel:HTMLElement,menu:HTMLDialogElement,signal:AbortSignal){
  const orientation=screen.orientation as OrientationControl|undefined;
  const shortcut=document.createElement("button");
  shortcut.className="rotate-phone";
  shortcut.textContent="Landscape";
  const toggle=document.createElement("button");
  const note=document.createElement("span");
  note.setAttribute("role","status");
  const row=document.createElement("div");
  row.className="rotation";
  row.append(toggle,note);
  menu.querySelector("h2")!.after(row);
  panel.append(shortcut);
  let locked=false,entered=false;
  const refresh=()=>{
    toggle.textContent=entered||locked?"Exit landscape":"Use landscape";
    shortcut.hidden=entered||locked;
  };
  const release=()=>{
    if(locked)orientation?.unlock?.();
    locked=entered=false;
    note.textContent="";
    refresh();
  };
  const change=async()=>{
    if(entered||locked){
      const leave=entered&&doc.fullscreenElement;
      release();
      if(leave)await doc.exitFullscreen().catch(()=>{});
      return;
    }
    shortcut.disabled=toggle.disabled=true;
    try{
      const result=await requestLandscape(doc,orientation);
      locked=result.locked;entered=result.entered;
      refresh();
      if(!locked){
        note.textContent="Turn your device sideways. Enable auto-rotate if needed.";
        if(!menu.open)panel.querySelector<HTMLButtonElement>(".pause")!.click();
      }
    }finally{shortcut.disabled=toggle.disabled=false}
  };
  const doc=panel.ownerDocument;
  doc.addEventListener("fullscreenchange",()=>{if(entered&&!doc.fullscreenElement)release()},{signal});
  signal.addEventListener("abort",release,{once:true});
  shortcut.onclick=toggle.onclick=change;
  refresh();
}
