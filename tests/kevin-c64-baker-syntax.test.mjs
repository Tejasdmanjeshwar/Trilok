import {execFileSync} from "node:child_process";
import {dirname,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {it,expect} from "vitest";

it("parses the C6.4 Kevin source baker as valid JavaScript",()=>{
  const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
  expect(()=>execFileSync(process.execPath,[
    "--check",resolve(root,"scripts/bake-c64-kevin.mjs"),
  ],{stdio:"pipe"})).not.toThrow();
});
