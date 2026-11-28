/**
 * Guard the pinned Three.js r180 FBXLoader against unbound animation curve
 * nodes in archived Kevin FBXs. Three's parser dereferences parents[0] without
 * checking; an unbound node is not a valid bone track and must be ignored.
 * The retarget audit separately checks mapped track coverage and reports gaps.
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const NEEDLE = `\t\t\t\t\t\t\t\tconst modelID = connections.get( child.ID ).parents.filter( function ( parent ) {

\t\t\t\t\t\t\t\t\treturn parent.relationship !== undefined;

\t\t\t\t\t\t\t\t} )[ 0 ].ID;`;

const REPLACEMENT = `\t\t\t\t\t\t\t\tconst modelConnection = connections.get( child.ID );
\t\t\t\t\t\t\t\tconst modelParent = modelConnection?.parents.find( function ( parent ) {
\t\t\t\t\t\t\t\t\treturn parent.relationship !== undefined;
\t\t\t\t\t\t\t\t} );
\t\t\t\t\t\t\t\tif ( modelParent === undefined ) {
\t\t\t\t\t\t\t\t\tconsole.warn( 'THREE.FBXLoader: Ignoring unbound animation curve node.', child );
\t\t\t\t\t\t\t\t\treturn;
\t\t\t\t\t\t\t\t}
\t\t\t\t\t\t\t\tconst modelID = modelParent.ID;`;

const MARKER = "Ignoring unbound animation curve node.";

export function patchThreeFBXLoaderSource(source) {
  if (source.includes(MARKER)) return source;
  const count = source.split(NEEDLE).length - 1;
  if (count !== 1)
    throw new Error("Pinned Three.js FBXLoader source does not match the expected r180 patch anchor");
  return source.replace(NEEDLE, REPLACEMENT);
}

export async function patchThreeFBXLoader() {
  const path = fileURLToPath(import.meta.resolve("three/addons/loaders/FBXLoader.js"));
  const source = await readFile(path, "utf8");
  const patched = patchThreeFBXLoaderSource(source);
  if (patched !== source) await writeFile(path, patched);
  return { path, changed: patched !== source };
}
