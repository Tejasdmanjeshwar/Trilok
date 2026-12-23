import {describe,expect,it} from "vitest";
import {Scene,Vector3 as V} from "three";
import {Footfalls,type Footfall} from "../apps/web/src/effects/Footfalls";
import {dustCount,FootDust} from "../apps/web/src/effects/FootDust";

function walk(){
  const tracker=new Footfalls(),events:Footfall[]=[];
  const ground={height:(x:number,z:number)=>.04+.1*x+.05*z};
  function frame(ms:number,x:number,height:number,roll=false){
    const contacts:Record<string,V>={};
    for(const side of ["left","right"]){
      for(const [k,z] of [["heel",0],["ball",.2],["tip",.25]] as const){
        const gap=side==="right"?0:height+(roll?(k==="heel" ? .07 : 0):z*.1);
        contacts[side+":"+k]=new V(x,ground.height(x,z)+.09+gap,z);
      }
    }
    tracker.sample(ms,new V(x,0,0),{contacts,offset:.09,held:{left:height<.015,right:true}},
      ground,11.3,e=>events.push(e));
  }
  return {frame,events,tracker};
}
describe("7b.5a grounded footsteps",()=>{
  it("emits once at heel contact on the incline and ignores roll, repeated ticks and shuffles",()=>{
    const {frame,events}=walk();
    frame(0,0,0);frame(20,.06,.06);frame(40,.12,0);frame(40,.12,0);
    frame(60,.18,0,true);frame(80,.24,.02);frame(100,.3,0);
    expect(events).toHaveLength(1);
    const e=events[0]!;
    expect(e.side).toBe("left");
    expect(e.surface).toBe("sandstone");
    expect(e.normal.distanceTo(new V(-.1,1,-.05).normalize())).toBeLessThan(1e-6);
    expect(e.point.clone().addScaledVector(e.normal,-.004).distanceTo(new V(.12,.052,0))).toBeLessThan(.0001);
    expect(e.drift.dot(e.normal)).toBeCloseTo(0);
    expect(e.drift.x).toBeLessThan(0);
  });
  it("rearms after lift and sends grit forward when braking on soil",()=>{
    const {frame,events}=walk();
    for(let i=0;i<15;i++)frame(i*20,12+i*.08,i===4||i===14?0:.06);
    frame(300,13.2,.06);frame(320,13.28,.06);
    for(let i=17;i<25;i++)frame(i*20,12+i*.08,.06);
    frame(500,13.93,0,true);
    expect(events).toHaveLength(3);
    expect(events[2]!.surface).toBe("soil");
    expect(events[2]!.drift.x).toBeGreaterThan(0);
    expect(events[2]!.point.z).toBeCloseTo(.2,2);
    expect(dustCount(events[2]!,false)).toBe(3);
    expect(dustCount(events[2]!,true)).toBe(1);
  });
  it("suppresses stationary lifts, air, jumps in the clock, resets and teleports",()=>{
    const {frame,events,tracker}=walk();
    frame(0,0,0);frame(20,0,.1);frame(40,0,0);
    frame(60,.05,.1);frame(80,.1,.05);frame(500,.16,0);
    frame(520,.22,.1);frame(540,4,0);
    frame(560,4.04,.1);tracker.reset();frame(580,4.1,0);
    expect(events).toHaveLength(0);
  });
  it("keeps ordinary stone steps clear, caps instances and releases the dust separately",()=>{
    const scene=new Scene(),dust=new FootDust(scene);
    const step:Footfall={point:new V(),normal:new V(0,1,0),drift:new V(0,0,1),strength:0,side:"left",surface:"sandstone"};
    dust.emit(step,10,false);dust.update(30);
    expect(scene.children[0]!.visible).toBe(false);
    for(let i=0;i<20;i++)dust.emit({...step,strength:1},100+i,false);
    dust.update(150);
    expect(scene.children[0]).toMatchObject({visible:true,geometry:{instanceCount:20},material:{depthWrite:false,premultipliedAlpha:true}});
    dust.update(500);
    expect(scene.children[0]!.visible).toBe(false);
    dust.emit({...step,strength:1},510,true);
    dust.reset();dust.update(520);
    expect(scene.children[0]!.visible).toBe(false);
    dust.dispose();expect(scene.children).toHaveLength(0);
  });
});
