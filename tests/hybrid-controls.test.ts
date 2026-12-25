import {requestLandscape} from "../apps/web/src/input/Landscape";
import {expect, it, vi} from "vitest";
import {Group, PerspectiveCamera, Vector3} from "three";
import {aimDrag,STICK_SPRINT,stickPace,stickReach,thumbReach} from "../apps/web/src/input/Hybrid";
import {CombatCameraDirector} from "../apps/web/src/camera/CombatCameraDirector";
import {CombatMovementController} from "../apps/web/src/movement/CombatMovementController";

it("ramps continuously through walk, run and sprint with a quiet centre",()=>{
  expect(stickPace(.08)).toBe(0);
  for(let i=1;i<=1000;i++){
    const delta=stickPace(i/1000)-stickPace((i-1)/1000);
    expect(delta).toBeGreaterThanOrEqual(0);
    expect(delta).toBeLessThan(.014);
  }
  expect(stickPace(1)).toBeCloseTo(5.35);
  expect(stickPace(2)).toBe(stickPace(1));
});
it("sprints on a short roll of the thumb",()=>{
  // (Owner, 25 Dec: it took 85 px of drag on this tablet.)
  for(const [w,h] of [[1163,632],[844,390]] as const){
    expect(stickReach(w,h)*STICK_SPRINT.from).toBeLessThan(50);
    expect(stickReach(w,h)*STICK_SPRINT.from).toBeGreaterThan(35);
  }
  expect(stickPace(.5)).toBeGreaterThan(2);
  expect(stickPace(STICK_SPRINT.from)).toBeCloseTo(4);
  // Once sprinting it holds on through a tremor of the thumb.
  expect(STICK_SPRINT.until).toBeLessThan(STICK_SPRINT.from-.1);
});
it("ignores thumb tremor and scales precision and cancel for either hand",()=>{
  for(const mirrored of [true,false]){
    for(const r of [thumbReach(390,844),thumbReach(1163,632)]){
      expect(aimDrag(1,-1,r,mirrored).x).toBe(0);
      expect(aimDrag(0,-r*.65,r,mirrored).y).toBeCloseTo(.93,1);
      expect(aimDrag(0,r,r,mirrored).y).toBeLessThan(0);
      expect(aimDrag((mirrored?2:-2)*r,0,r,mirrored).cancel).toBe(true);
      expect(aimDrag((mirrored?-2:2)*r,0,r,mirrored).cancel).toBe(false);
    }
  }
});
it("returns to the current cinematic shot after a draw",()=>{
  vi.stubGlobal("window",{matchMedia:()=>({matches:false})});
  try {
    const hero=new Group(),enemy=new Group();
    enemy.position.z=-4;
    const camera=new PerspectiveCamera(50,1.7,.1,150);
    const director=new CombatCameraDirector(camera,hero,enemy);
    director.setShot("decision");
    director.setIdleStance(true);
    expect(director.framedShot).toBe("stance");
    director.drawing=true;
    director.update(.016,true);
    director.setShot("enemy_attack");
    expect(director.framedShot).toBe("aim");
    director.drawing=false;
    expect(director.framedShot).toBe("enemy_attack");
  }finally{vi.unstubAllGlobals()}
});
it("brakes a hand-driven body without stopping instantly or reversing",()=>{
  const body=new Group(),controller=new CombatMovementController("fixed",7);
  controller.register(body);
  controller.physicsBody=true;
  controller.update(0);
  const wish=new Vector3(5.35,0,0);
  for(let tick=1;tick<=100;tick++){
    controller.drive(body,wish,tick*1000/60,true);
    controller.update(tick*1000/60);
  }
  let prior=controller.speedOf(body,100*1000/60);
  expect(prior).toBeGreaterThan(4);
  wish.setScalar(0);
  for(let tick=101;tick<=170;tick++){
    const now=tick*1000/60;
    controller.drive(body,wish,now,true);
    controller.update(now);
    const speed=controller.speedOf(body,now);
    expect(speed).toBeLessThanOrEqual(prior+.00001);
    if(tick===101)expect(speed).toBeGreaterThan(3);
    expect(controller.velocityOf(body).x).toBeGreaterThanOrEqual(-.0001);
    prior=speed;
  }
  expect(prior).toBeCloseTo(0);
});

it("reaches both arms and legs with limited thumb room without cancelling",()=>{
  for(const mirror of [true,false]){
    const drag=aimDrag(mirror?-25:25,46,94,mirror,40,55);
    expect(drag.cancel).toBe(false);
    expect(drag.y).toBeLessThan(-1.4);
    expect(Math.abs(drag.x)).toBeGreaterThan(.8);
  }
});

it("slides along the arena edge without storing outward speed",()=>{
  const body=new Group(),controller=new CombatMovementController("fixed",7);
  controller.physicsBody=true;
  controller.bounds={center:new Vector3(1,0,0),radius:2};
  controller.register(body);
  controller.update(0);
  for(let tick=1;tick<=120;tick++){
    const now=tick*1000/60;
    controller.drive(body,new Vector3(5.35,0,0),now,true);
    controller.update(now);
    expect(body.position.x).toBeLessThanOrEqual(3.00001);
  }
  expect(body.position.x).toBeCloseTo(3);
  expect(controller.velocityOf(body).x).toBeCloseTo(0);
});

it("does not build up speed against a stationary opponent",()=>{
  const hero=new Group(),foe=new Group(),controller=new CombatMovementController("fixed",7);
  foe.position.x=2;
  controller.physicsBody=true;
  for(const actor of [hero,foe]){
    controller.register(actor);controller.setBodyRadius(actor,.4);
  }
  controller.update(0);
  for(let tick=1;tick<=90;tick++){
    const now=tick*1000/60;
    controller.drive(hero,new Vector3(5,0,0),now,true);
    controller.update(now);
  }
  expect(hero.position.x).toBeCloseTo(2-controller.bodyGap(hero,foe));
  expect(controller.speedOf(hero,1500)).toBeCloseTo(0);
  controller.clearDrive(hero);
  expect(controller.driveOf(hero,1500)).toBeNull();
});

it("requests fullscreen before locking and tolerates denied browser permissions",async()=>{
  const doc={fullscreenElement:null as null|object,documentElement:{
    async requestFullscreen(){doc.fullscreenElement={}}
  }};
  const lock=vi.fn(async()=>{expect(doc.fullscreenElement).toBeTruthy()});
  expect(await requestLandscape(doc as unknown as Document,{lock})).toEqual({entered:true,locked:true});
  expect(lock).toHaveBeenCalledWith("landscape");
  doc.fullscreenElement=null;
  doc.documentElement.requestFullscreen=async()=>{throw Error("denied")};
  expect(await requestLandscape(doc as unknown as Document,undefined)).toEqual({entered:false,locked:false});
});
