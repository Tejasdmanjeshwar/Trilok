import {describe,expect,it,vi} from "vitest";
import {type WebGLRenderer,PerspectiveCamera,PointLight,Mesh,PlaneGeometry,ShaderMaterial,Group,InstancedBufferAttribute,InstancedBufferGeometry,Scene,Vector3 as V} from "three";
import {ParticleSlots} from "../apps/web/src/effects/ParticleSlots";
import {WakeBudget} from "../apps/web/src/effects/WakeBudget";
import {airUniforms,AirWake} from "../apps/web/src/effects/AirWake";
import {BURSTS,CombatEffects,type Burst} from "../apps/web/src/effects/CombatEffects";
import {ImpactBursts} from "../apps/web/src/effects/ImpactBursts";
import {FootDust} from "../apps/web/src/effects/FootDust";
import {EncounterSession} from "../apps/web/src/combat/EncounterSession";
import {createMeleePropMesh} from "../apps/web/src/studio/StudioMeleeProps";
import {propFrame} from "../apps/web/src/studio/PropCollisionShapes";
import {strikeContact} from "../apps/web/src/combat/WeaponSurfaces";

describe("7b.5e bounded rendering",()=>{
  it("shares one copy, discards oversized buffers and reacquires after recovery",()=>{
    const scene=new Scene(),air=new AirWake(scene);
    const mesh=new Mesh(new PlaneGeometry(),new ShaderMaterial({uniforms:airUniforms()}));
    air.attach(mesh);
    const copy=vi.fn(),camera=new PerspectiveCamera(),group=new Group();
    const frame={frame:1},size={x:640,y:480};
    const renderer={info:{render:frame},capabilities:{maxTextureSize:2048},getRenderTarget:()=>null,
      getDrawingBufferSize:(v:{copy:(size:unknown)=>void})=>v.copy(size),copyFramebufferToTexture:copy} as unknown as WebGLRenderer;
    const draw=()=>mesh.onBeforeRender(renderer,scene,camera,mesh.geometry,mesh.material,group);
    draw();draw();expect(copy).toHaveBeenCalledTimes(1);
    expect(air.textureBytes).toBe(640*480*4);
    const released=vi.fn();
    copy.mock.calls[0]![0].addEventListener("dispose",released);
    frame.frame++;size.x=3000;draw();
    expect(released).toHaveBeenCalledOnce();
    expect(air.textureBytes).toBe(0);
    expect(mesh.material.uniforms.bend!.value).toBe(0);
    frame.frame++;size.x=800;air.setDetail(false);draw();
    expect(copy).toHaveBeenCalledTimes(1);
    air.setDetail(true);draw();expect(copy).toHaveBeenCalledTimes(2);
    expect(mesh.material.uniforms.bend!.value).toBe(1);
    air.dispose();mesh.geometry.dispose();mesh.material.dispose();
    expect(air.textureBytes).toBe(0);
  });
  it("compacts the same indices in all attributes and protects contact capacity",()=>{
    const g=new InstancedBufferGeometry();
    for(const id of ["point","velocity"])g.setAttribute(id,new InstancedBufferAttribute(new Float32Array(16),4));
    const pool=new ParticleSlots(g,["point","velocity"],2);
    expect(pool.take(0,90,true)).toBe(0);
    expect(pool.take(0,20,true)).toBe(1);
    expect(pool.take(0,90,true)).toBe(-1);
    const j=pool.take(0,80);
    g.getAttribute("point").setX(j,11);g.getAttribute("velocity").setW(j,13);
    pool.expire(21);
    expect(pool.active).toBe(2);
    expect(g.getAttribute("point").getX(1)).toBe(11);
    expect(g.getAttribute("velocity").getW(1)).toBe(13);
    pool.take(22,20);pool.take(22,30);
    expect(pool.take(23,50)).toBe(0);
    expect([pool.active,pool.dropped,pool.evicted]).toEqual([4,1,1]);
    pool.expire(200);expect(pool.active).toBe(0);
    pool.reset();expect([pool.evicted,pool.dropped]).toEqual([0,0]);
  });
  it.each([30,60])("backs off only on sustained wake pressure at %i Hz and restores with headroom",target=>{
    const budget=new WakeBudget(),slow=1500/target;
    for(let i=0;i<90;i++)budget.observe(slow,target,false,0);
    expect(budget.detail).toBe(true);
    for(let i=0;i<90;i++)budget.observe(slow,target,true,slow);
    expect(budget.detail).toBe(true);
    budget.reset();
    budget.observe(500,target,true,0);
    expect(budget.detail).toBe(true);
    for(let i=0;i<target;i++)budget.observe(slow,target,true,0);
    expect(budget.detail).toBe(false);
    for(let i=0;i<target*6;i++)budget.observe(1000/target,target,false,0);
    expect(budget.detail).toBe(false);
    for(let i=0;i<target*3;i++)budget.observe(1000/target,target,false,0);
    expect(budget.detail).toBe(true);
  });
  it("releases every slot on expiry and restores both fighters after an interrupted swing",()=>{
    const scene=new Scene(),air=new AirWake(scene),sound=vi.fn();
    const fx=new CombatEffects(scene,sound,false,air),dust=new FootDust(scene);
    const sword=propFrame(createMeleePropMesh("sword")),point=new V(),up=new V(0,1,0);
    for(let cycle=0;cycle<10;cycle++){
      for(const actor of ["hero","enemy"] as const){
        sword.matrix.identity();fx.pose(actor,null,"swing",sword,false,0);
        sword.matrix.makeRotationZ(.25);fx.pose(actor,null,"swing",sword,false,16);
        fx.pose(actor,null,null,null,false,32);
        dust.emit({point,normal:up,drift:new V(1,0,0),strength:1,surface:"soil",side:actor==="hero"?"left":"right"},20,false);
      }
      fx.update(40);dust.update(40);
      expect(scene.children.filter(m=>m.name==="Weapon sweep"&&m.visible)).toHaveLength(2);
      expect(dust.particles.active).toBe(6);
      for(let i=0;i<40;i++)fx.fragments("earth",point,up,1,42);
      expect(fx.particles.active).toBe(176);
      fx.impact("steel",point,up,1,43);
      expect(fx.particles.active).toBe(192);
      expect(fx.particles.evicted).toBe(0);
      fx.update(700);dust.update(700);
      expect(fx.particles.active+dust.particles.active).toBe(0);
      expect(scene.children.some(o=>o.visible)).toBe(false);
      fx.clear();dust.reset();air.clear();
    }
    expect(sound).toHaveBeenCalledTimes(10);
    fx.dispose();dust.dispose();air.dispose();
    expect(scene.children).toHaveLength(0);
  });
  it("keeps a burst of every kind inside its batch, lit once and gone in under two seconds",()=>{
    const scene=new Scene(),bursts=new ImpactBursts(scene,true),at=new V(0,1,0),up=new V(0,1,0);
    const lamp=scene.children.find(o=>o instanceof PointLight) as PointLight;
    expect(lamp.intensity).toBe(0);
    for(let i=0;i<20;i++){bursts.flash(at,1,1,0xffffff,10);bursts.smoke(at,up,5,.3,0x888888,.4,10);bursts.ground(at,up,1.4,7,0x888888,.4,10);}
    bursts.update(20);
    expect(bursts.active).toBeLessThanOrEqual(96);
    expect(lamp.intensity).toBeGreaterThan(5);
    bursts.update(200);expect(lamp.intensity).toBe(0);
    bursts.update(2000);expect(bursts.active).toBe(0);
    expect(scene.children.filter(o=>o.visible&&!(o instanceof PointLight))).toHaveLength(0);
    bursts.dispose();expect(scene.children).toHaveLength(0);
  });
  it("throws more for a parry than a block, and no fire off a struck body",()=>{
    const thrown=(id:"steel"|"cut"|"thud",kind:Burst)=>{
      const fx=new CombatEffects(new Scene(),()=>{});fx.impact(id,new V(0,1,0),new V(1,0,0),.7,10,false,kind);
      const n=fx.particles.active;fx.dispose();return n;
    };
    expect(thrown("steel","parry")).toBeGreaterThan(thrown("steel","block"));
    expect(thrown("steel","break")).toBeGreaterThan(thrown("steel","parry"));
    expect(thrown("thud","heavy")).toBeGreaterThan(thrown("thud","hit"));
    // (What an edge throws off a body is Blood's.)
    expect(thrown("cut","heavy")).toBe(0);
    expect(BURSTS.hit.flash+BURSTS.heavy.flash).toBe(0);
  });
  it.each(["deflected","broken_through","uncovered"] as const)("preserves the same timed %s verdict with full, scaled and disabled presentation",contest=>{
    const run=(mode:"on"|"scaled"|"off")=>{
      const scene=new Scene(),air=new AirWake(scene,mode==="off");
      air.setDetail(mode==="on");
      const fx=new CombatEffects(scene,()=>{},mode==="off",air);
      const d=new EncounterSession();
      d.equip("hero","sword");d.attack("hero","enemy","slash",1.2,100);
      const pending=d.state.pending!,tick=pending.impactTick;
      const window=d.legalReactions().find(r=>r.technique==="weapon_deflect")!;
      d.captureDefense("weapon_deflect",window.targetTick,"enemy");
      const prop=propFrame(createMeleePropMesh("sword"));
      const body=[{regionId:"torso",center:[0,.44,0] as const,radius:.05}];
      const before={prop:{...prop,matrix:prop.matrix.clone().makeTranslation(-.2,0,0)},body,tick:tick-30};
      prop.matrix.makeTranslation(.2,0,0);
      fx.pose("hero",null,"a",before.prop,false,tick-30);
      fx.pose("hero",null,"a",prop,false,tick);
      fx.update(tick);
      const hit=strikeContact(before,{prop,body,tick},false);
      expect(hit?.contact).toBe(true);
      const r=d.resolveIfReady(tick,1.2,undefined,{contact:true,actualRegionId:hit!.regionId,meleeContest:contest})!;
      fx.dispose();air.dispose();
      return {hit:hit!.tick,window,outcome:r.outcome,hp:r.state.actors.enemy!.hp};
    };
    const expected=run("off");
    expect(expected.outcome.grade).toBe(contest==="deflected"?"perfect":"miss");
    expect(expected.outcome.damage>0).toBe(contest!=="deflected");
    expect(run("on")).toEqual(expected);
    expect(run("scaled")).toEqual(expected);
  });
});
