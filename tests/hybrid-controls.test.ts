import {expect, it, vi} from "vitest";
import {Group, PerspectiveCamera, Vector3} from "three";
import {aimDrag,stickPace,thumbReach} from "../apps/web/src/input/Hybrid";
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
