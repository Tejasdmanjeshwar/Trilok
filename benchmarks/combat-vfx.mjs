import * as T from "three";
import {AirWake} from "../apps/web/src/effects/AirWake";
import {CombatEffects} from "../apps/web/src/effects/CombatEffects";
import {FootDust} from "../apps/web/src/effects/FootDust";
import {ProjectileClashEffects} from "../apps/web/src/effects/ProjectileClashEffects";
import {createMeleePropMesh} from "../apps/web/src/studio/StudioMeleeProps";
import {propFrame} from "../apps/web/src/studio/PropCollisionShapes";

const percentile=(values,p)=>values.length?+values.slice().sort((a,b)=>a-b)[Math.ceil(p*values.length)-1].toFixed(3):null;
const stats=values=>({n:values.length,median:percentile(values,.5),p95:percentile(values,.95)});
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));

// Replay one untimed frame using the original vertex shaders and constant
// additive fragments. Counts transparent quad coverage before alpha masking.
function coverage(scene,camera,r,gl){
  const saved=[];
  scene.traverseVisible(o=>{
    if(!o.isMesh)return;
    const m=o.material;
    saved.push([o,m]);
    if(!m.isShaderMaterial||!m.transparent){o.visible=false;return;}
    o.material=new T.ShaderMaterial({uniforms:m.uniforms,vertexShader:m.vertexShader,
      fragmentShader:"void main(){gl_FragColor=vec4(vec3(1./32.),1.);}",
      side:m.side,forceSinglePass:true,depthWrite:false,transparent:true,blending:T.AdditiveBlending});
  });
  r.render(scene,camera);
  const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
  gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  let covered=0,total=0,peak=0;
  for(let i=0;i<pixels.length;i+=4){
    const n=Math.round(pixels[i]/8);
    if(n){covered++;total+=n;peak=Math.max(n,peak);}
  }
  for(const [o,m] of saved){
    if(o.material!==m)o.material.dispose();
    o.visible=true;o.material=m;
  }
  return {screenPercent:+(covered*400/pixels.length).toFixed(2),layers:covered?+(total/covered).toFixed(2):0,peak};
}

window.measure=async low=>{
  const r=new T.WebGLRenderer({antialias:!low});
  r.setSize(innerWidth,innerHeight);
  document.body.replaceChildren(r.domElement);
  const gl=r.getContext(),timer=gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const debug=gl.getExtension("WEBGL_debug_renderer_info");
  const result={width:innerWidth,height:innerHeight,low,ratio:r.getPixelRatio(),
    renderer:debug&&gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)};
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(52,innerWidth/innerHeight,.1,15);
  camera.position.z=2.5;
  let buffers=0,textures=0;
  const makeBuffer=gl.createBuffer.bind(gl),makeTexture=gl.createTexture.bind(gl);
  gl.createBuffer=()=>{buffers++;return makeBuffer();};
  gl.createTexture=()=>{textures++;return makeTexture();};
  const board=new T.Mesh(new T.PlaneGeometry(12,8),new T.MeshNormalMaterial());
  board.position.z=-1;scene.add(board);
  const a=propFrame(createMeleePropMesh("sword")),b=propFrame(createMeleePropMesh("greatsword"));
  const start=new T.Vector3(-1,.1,0),end=new T.Vector3(1,.1,0);
  const step={point:new T.Vector3(0,-.6,0),normal:new T.Vector3(0,1,0),drift:new T.Vector3(1,0,0),
    strength:.95,side:"left",surface:"soil"};
  let copies=0,bytes=0;
  const copy=r.copyFramebufferToTexture.bind(r);
  r.copyFramebufferToTexture=t=>{copies++;bytes=t.image.width*t.image.height*4;copy(t);};
  const memory=()=>({...r.info.memory,programs:r.info.programs.length});
  r.render(scene,camera);
  const baseline=memory();
  for(const mode of ["off","on","scaled"]){
    const air=new AirWake(scene),dust=new FootDust(scene),shots=new ProjectileClashEffects(scene,air);
    const fx=new CombatEffects(scene,()=>{},false,air);
    air.setDetail(mode!=="scaled");
    const times=[],submit=[],gpu=[],calls=[],queries=[];
    let last=0,peakFragments=0,peakDust=0;
    const count=36;
    // Repeat the same path with and without secondary effects. Keep the solid arrow.
    const draw=i=>{
      const n=i%18,t=i*16;
      if(!n)shots.launch("shot",start,end,t,300);
      shots.update(t);
      if(mode==="off"){
        scene.traverse(o=>{if(o.name==="Arrow air wake")o.visible=false;});
      }else{
        a.matrix.makeRotationZ(.9-n*.11).setPosition(-.25,-.4,0);
        b.matrix.makeRotationZ(-.9+n*.11).setPosition(.25,-.4,0);
        fx.pose("hero",null,String(i-n),a,false,t);
        fx.pose("enemy",null,String(i-n),b,false,t);
        if(n===4||n===10){
          fx.impact("steel",start,end,.9,t,low);dust.emit(step,t,low);
          air.pulse(step.point,end,t,"head");
        }
        fx.update(t);dust.update(t);air.update(t);
      }
      r.render(scene,camera);
    };
    // Warm every ring slot. A first use midway through a timed sample
    // would otherwise count its first GPU upload as a recurring allocation.
    if(mode!=="off"){
      for(let i=0;i<6;i++)air.pulse(step.point,end,0,"head");
      air.update(10);r.render(scene,camera);air.clear();
    }
    for(let i=0;i<18+count;i++){
      await frame();
      if(i===18){copies=bytes=buffers=textures=0;}
      const query=timer&&i>=18?gl.createQuery():null;
      if(query)gl.beginQuery(timer.TIME_ELAPSED_EXT,query);
      const t=performance.now();
      draw(i);
      if(i>=18){
        submit.push(performance.now()-t);times.push(t-last);calls.push(r.info.render.calls);
        peakFragments=Math.max(peakFragments,fx.particles.active);
        peakDust=Math.max(peakDust,dust.particles.active);
      }
      if(query){gl.endQuery(timer.TIME_ELAPSED_EXT);queries.push(query);}
      last=t;
    }
    // Fence after timing. GPU measurements are reported only for available queries.
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
    await frame();
    const valid=timer&&!gl.getParameter(timer.GPU_DISJOINT_EXT);
    for(const q of queries){
      if(valid&&gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);
      gl.deleteQuery(q);
    }
    const report=result[mode]={frameMs:stats(times),submitMs:stats(submit),gpuMs:stats(gpu),calls:stats(calls),copies,bytes,buffers,textures,peakFragments,peakDust,
      evicted:fx.particles.evicted+dust.particles.evicted,dropped:fx.particles.dropped+dust.particles.dropped,memory:memory()};
    report.coverage=coverage(scene,camera,r,gl);
    if((mode==="on"&&report.copies!==count)||(mode!=="on"&&report.copies!==0))throw Error("Unexpected framebuffer copies");
    for(let i=0;i<8;i++){
      fx.clear();dust.reset();air.clear();shots.clear();
      draw(54+18*i);draw(55+18*i);
    }
    report.afterReset=memory();
    if(JSON.stringify(report.memory)!==JSON.stringify(report.afterReset))throw Error("Resources changed on restart "+mode+JSON.stringify(report));
    fx.dispose();dust.dispose();shots.dispose();air.dispose();
    r.render(scene,camera);report.disposed=memory();
    if(gl.getError()||JSON.stringify(baseline)!==JSON.stringify(report.disposed))throw Error("WebGL resource mismatch "+JSON.stringify(report));
  }
  board.geometry.dispose();board.material.dispose();r.dispose();r.forceContextLoss();
  return result;
};
