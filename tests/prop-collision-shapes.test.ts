import {describe,expect,it} from "vitest";
import {Group,Matrix4,Scene,Vector3 as V} from "three";
import {MELEE_PROP_IDS,createMeleePropMesh,MELEE_PROPS} from "../apps/web/src/studio/StudioMeleeProps";
import {propFrame,measureProps,sweepProps,capsule,type PropFrame} from "../apps/web/src/studio/PropCollisionShapes";
import {PropContactOverlay} from "../apps/web/src/studio/PropContactOverlay";
import {buildLoadout,disposeLoadout} from "./studio-held-4c-harness";

const head=(x:number,y:number,z:number):PropFrame=>({id:"head",shapes:[capsule("head",.01,0,0,0,0)],
  matrix:new Matrix4().makeTranslation(x,y,z)});

describe("7b.1 prop contact measurements",()=>{
  it.each(MELEE_PROP_IDS)("registers %s in the actual prop frame",id=>{
    const group=new Group(),mesh=createMeleePropMesh(id);
    group.position.x=2;group.add(mesh);
    const f=propFrame(mesh);
    expect(f.id).toBe(id);
    expect(f.matrix.elements[12]).toBe(2);
    if(id==="sword"||id==="greatsword"){
      expect(f.shapes.length).toBeGreaterThan(1);
      expect(f.shapes.every(s=>s.kind==="blade")).toBe(true);
    }else{
      expect(f.shapes).toContainEqual(expect.objectContaining({kind:"haft",r:MELEE_PROPS[id].handleRadius}));
      expect(f.shapes.some(s=>s.kind==="head")).toBe(true);
    }
  });
  it("reports a crossing on both blade lengths independent of role",()=>{
    const a=propFrame(createMeleePropMesh("sword")),b=propFrame(createMeleePropMesh("greatsword"));
    b.matrix.makeRotationZ(Math.PI/2).setPosition(.7,.35,0);
    const ab=measureProps(a,b,350)!,ba=measureProps(b,a,350)!;
    expect(ab.touching).toBe(true);
    expect(ab.point.distanceTo(new V(0,.35,0))).toBeLessThan(1e-8);
    expect(ab.alongA).toBeCloseTo((.35-.072)/(.85-.072));
    expect(ab.alongB).toBeCloseTo((.7-.076)/(1.17-.076));
    expect(ba.alongA).toBeCloseTo(ab.alongB!);
    expect(ba.point.distanceTo(ab.point)).toBeLessThan(1e-8);
    expect(ba.timeMs).toBe(350);
  });
  it("measures parallel separation and a translation which closes it",()=>{
    const a=propFrame(createMeleePropMesh("sword")),b=propFrame(createMeleePropMesh("sword"));
    b.matrix.setPosition(.25,0,0);
    const gap=measureProps(a,b,0)!;
    expect(gap.gapMeters).toBeCloseTo(.25-.048);
    expect(gap.moveB.x).toBeCloseTo(-gap.gapMeters);
    b.matrix.premultiply(new Matrix4().makeTranslation(...gap.moveB.toArray()));
    expect(measureProps(a,b,0)!.touching).toBe(true);
  });
  it.each(["round","heater"] as const)("uses the %s board face and its actual corner profile",type=>{
    const l=buildLoadout("sword","right",type);
    try{
      const f=propFrame(l.shield!.object);f.matrix.identity();
      const board=f.shapes[0]!;
      if(!("half" in board))throw new Error("Expected a board");
      const p=head(.9*board.half.x,.9*board.half.y,board.z);
      expect(measureProps(p,f,0)!.touching).toBe(type==="heater");
      const front=head(0,0,board.z+board.half.z+.11);
      expect(measureProps(f,front,0)!.gapMeters).toBeCloseTo(.1);
      expect(measureProps(front,f,0)!.moveB.z).toBeCloseTo(.1);
    }finally{disposeLoadout(l);}
  });
  it("finds a moving crossing hidden between two misses and measures relative velocity",()=>{
    const a=head(-.2,0,0),b=head(.1,0,0);
    const x={...a,matrix:new Matrix4().makeTranslation(.2,0,0)},y={...b,matrix:new Matrix4().makeTranslation(-.1,0,0)};
    expect(measureProps(a,b,0)!.touching).toBe(false);
    expect(measureProps(x,y,100)!.touching).toBe(false);
    const hit=sweepProps(a,b,x,y,0,100)!;
    expect(hit.touching).toBe(true);
    expect(hit.timeMs).toBeCloseTo(50,0);
    expect(hit.relativeMps!.x).toBeCloseTo(6);
    expect(sweepProps(a,b,x,y,100,100)!.relativeMps).toBeNull();
  });
  it("clears stale overlay geometry on a swap and releases the review scene",()=>{
    const scene=new Scene(),overlay=new PropContactOverlay(scene);
    const a=createMeleePropMesh("sword"),b=createMeleePropMesh("gada");
    expect(overlay.update(0,[a],[b])).toHaveLength(1);
    b.visible=false;
    expect(overlay.update(20,[a],[b])).toHaveLength(0);
    b.visible=true;
    expect(overlay.update(40,[a],[b])[0]!.relativeMps).toBeNull();
    overlay.dispose();
    expect(scene.children).toHaveLength(0);
  });
});

it("toggles outlines, traces and markers independently of numeric diagnostics",()=>{
  const scene=new Scene(),layers={shapes:false,trails:false,markers:false};
  const overlay=new PropContactOverlay(scene,layers);
  const a=createMeleePropMesh("sword"),b=createMeleePropMesh("sword");
  const count=()=>(scene.children[0] as import("three").LineSegments).geometry.drawRange.count;
  expect(overlay.update(10,[a],[b])[0]!.touching).toBe(true);
  expect(count()).toBe(0);
  layers.markers=true;
  overlay.update(20,[a],[b]);
  expect(count()).toBe(6);
  layers.markers=false;layers.trails=true;
  a.position.x=.1;
  overlay.update(30,[a],[b]);
  const traces=count();
  expect(traces).toBeGreaterThan(6);
  layers.trails=false;layers.shapes=true;
  overlay.update(40,[a],[b]);
  expect(count()).toBeGreaterThan(traces);
  overlay.dispose();
});
