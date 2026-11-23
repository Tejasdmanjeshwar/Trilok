/** Internal types for source-authored throwing prop geometry. */
export type C64SourcePropMesh=Readonly<{
  sourceObject:string;sourceMesh:string;helperBone:string;
  gripAnchorLocalMeters:readonly [number,number,number];
  helperToPropTranslationMeters:readonly [number,number,number];
  helperToPropRotation:readonly [number,number,number,number];
  sourceMeshUnitScale:number;sourceObjectScaleBaked:boolean;
  longitudinalAxisLocal:readonly [number,number,number]|null;
  positionScaleMeters:number;positionsBase64:string;indicesBase64:string;
  vertexCount:number;triangleCount:number;
  meshLocalBoundsMeters:Readonly<{min:readonly [number,number,number];max:readonly [number,number,number]}>;
}>;
