/**
 * Compiled, game-integrated source prop geometry.
 * Source archive SHA-256: 0d04fca026bd870c0348566e8c3e17208ab0de1593e38c5bf337e2598857f1cf
 * Source Blender file SHA-256: 12016af03e89d510f9499ca8244fe7b5407f0f1bfd5b70d477bbae842e1136b4
 *
 * Only the javelin extraction is currently checked in. It is intentionally
 * not wired into StudioThrowHoldPreview until source FBX/Blend parity and
 * the source object-space transform are validated. Do not treat this module
 * as runtime integration or visual acceptance.
 */
import {C64_SOURCE_JAVELIN} from "./C64ThrowingSourceJavelin";
import type {C64SourcePropMesh} from "./C64ThrowingSourceTypes";
export type C64SourcePropKey="javelin";
export type {C64SourcePropMesh} from "./C64ThrowingSourceTypes";
export const C64_SOURCE_PROP_MESHES:Readonly<Record<C64SourcePropKey,C64SourcePropMesh>>=Object.freeze({javelin:C64_SOURCE_JAVELIN});
function decodeBytes(value:string):Uint8Array{const binary=atob(value);const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return bytes;}
export function decodeC64SourcePropGeometry(key:C64SourcePropKey):Readonly<{positions:Float32Array;indices:Uint16Array}>{
  const source=C64_SOURCE_PROP_MESHES[key];const packed=decodeBytes(source.positionsBase64);
  const quantized=new Int16Array(packed.buffer,packed.byteOffset,packed.byteLength/2);
  const positions=new Float32Array(quantized.length);for(let i=0;i<quantized.length;i++)positions[i]=quantized[i]!*source.positionScaleMeters;
  const indexBytes=decodeBytes(source.indicesBase64);const indices=new Uint16Array(indexBytes.buffer,indexBytes.byteOffset,indexBytes.byteLength/2);
  return Object.freeze({positions,indices});
}
