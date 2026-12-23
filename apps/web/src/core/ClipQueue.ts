/** Spread optional clip import, decoding and retargeting across browser tasks.
 * Required and on-demand clips bypass this queue. */
export async function loadOptionalClips(ids:Iterable<string>, current:()=>boolean,
  load:(id:string)=>Promise<void>, failed:(error:unknown)=>void):Promise<void> {
  const pending=ids[Symbol.iterator]();
  async function worker(){
    while(current()){
      const next=pending.next();
      if(next.done)return;
      await new Promise<void>(resolve=>setTimeout(resolve,0));
      if(!current())return;
      try { await load(next.value); } catch(error){ failed(error); }
    }
  }
  await Promise.all([worker(),worker()]);
}
