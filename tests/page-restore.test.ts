import {describe,expect,it,vi} from "vitest";
import {reloadWhenRestored} from "../apps/web/src/core/PageRestore";

describe("a page brought back by the Back button",()=>{
  it("loads anew when it comes from memory, and only then",()=>{
    const page=new EventTarget() as unknown as Window,reload=vi.fn();
    Object.assign(page,{location:{reload}});
    reloadWhenRestored(page);
    const show=(persisted:boolean)=>page.dispatchEvent(Object.assign(new Event("pageshow"),{persisted}));
    show(false);
    expect(reload).not.toHaveBeenCalled();
    show(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
