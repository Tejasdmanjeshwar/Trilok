/**
 * Compiled, game-integrated prop geometry from the owner-provided Kevin
 * Blender reference project. Original FBX and Blend files are not bundled.
 * Source archive SHA-256: 0d04fca026bd870c0348566e8c3e17208ab0de1593e38c5bf337e2598857f1cf
 * Source Blender file SHA-256: 12016af03e89d510f9499ca8244fe7b5407f0f1bfd5b70d477bbae842e1136b4
 */
import {C64_SOURCE_BALL} from "./C64ThrowingSourceBall";
import {C64_SOURCE_JAVELIN} from "./C64ThrowingSourceJavelin";
import {C64_SOURCE_AXE} from "./C64ThrowingSourceAxe";
import type {C64SourcePropMesh} from "./C64ThrowingSourceTypes";
export type C64SourcePropKey="ball"|"javelin"|"axe";
export type {C64SourcePropMesh} from "./C64ThrowingSourceTypes";
export const C64_SOURCE_PROP_MESHES:Readonly<Record<C64SourcePropKey,C64SourcePropMesh>>=Object.freeze({ball:C64_SOURCE_BALL,javelin:C64_SOURCE_JAVELIN,axe:C64_SOURCE_AXE});
function decodeBytes(value:string):Uint8Array{const binary=atob(value);const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return bytes;}
export function decodeC64SourcePropGeometry(key:C64SourcePropKey):Readonly<{positions:Float32Array;indices:Uint16Array}>{
  const source=C64_SOURCE_PROP_MESHES[key];const packed=decodeBytes(source.positionsBase64);
  const quantized=new Int16Array(packed.buffer,packed.byteOffset,packed.byteLength/2);
  const positions=new Float32Array(quantized.length);for(let i=0;i<quantized.length;i++)positions[i]=quantized[i]!*source.positionScaleMeters;
  const indexBytes=decodeBytes(source.indicesBase64);const indices=new Uint16Array(indexBytes.buffer,indexBytes.byteOffset,indexBytes.byteLength/2);
  return Object.freeze({positions,indices});
}
