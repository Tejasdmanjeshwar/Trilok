import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import type {StudioAnimal,StudioAnimalClip} from "./StudioAnimalCatalog";
import {STUDIO_LIGHTS,type StudioLight,type StudioView} from "./StudioPresentation";

export interface AnimalPlayback {
  readonly timeSeconds:number;
  readonly durationSeconds:number;
  readonly playing:boolean;
}
export interface StudioAnimalStage {
  /** Load (once) and show an animal. False when a newer request replaced it. */
  show(animal:StudioAnimal):Promise<boolean>;
  playClip(clip:StudioAnimalClip,playing:boolean):void;
  setPlaying(playing:boolean):void;
  seek(seconds:number):void;
  setLoop(loop:boolean):void;
  setSpeed(speed:number):void;
  setView(view:StudioView):void;
  setLight(light:StudioLight):void;
  /** Rendering stops while the Animals section is closed. */
  setActive(active:boolean):void;
  dispose():void;
}
interface LoadedAnimal {
  readonly root:THREE.Object3D;
  readonly mixer:THREE.AnimationMixer;
  readonly clips:ReadonlyMap<string,THREE.AnimationClip>;
  readonly sphere:THREE.Sphere;
  /** Root bone and its rest height: leaps lift it, and the camera follows. */
  readonly hips:THREE.Object3D|undefined;
  readonly hipsRestY:number;
}
const VIEW_DIRECTIONS:Readonly<Record<StudioView,readonly [number,number,number]>>={
  "three-quarter":[.72,.22,.72],front:[0,.12,1],side:[1,.12,0],rear:[0,.12,-1],
};
const FADE_SECONDS=.25;

function disposeModel(root:THREE.Object3D):void {
  root.traverse(node=>{
    if(!(node instanceof THREE.Mesh))return;
    node.geometry.dispose();
    if(node instanceof THREE.SkinnedMesh)node.skeleton.dispose();
    for(const material of Array.isArray(node.material)?node.material:[node.material]){
      for(const value of Object.values(material))
        if(value instanceof THREE.Texture)value.dispose();
      material.dispose();
    }
  });
}

/** Preview stage for rigged animals. Separate from the character viewport:
 * animals have their own skeletons and none of the human grip or IK rules. */
export function createStudioAnimalStage(element:HTMLElement,
  onPlayback:(state:AnimalPlayback)=>void):StudioAnimalStage {
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(40,1,.05,120);
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:"high-performance"});
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.1;
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));
  renderer.domElement.setAttribute("role","img");
  renderer.domElement.setAttribute("aria-label","Interactive animal preview: drag to turn, scroll or pinch to zoom");
  element.append(renderer.domElement);
  const controls=new OrbitControls(camera,renderer.domElement);
  controls.enableDamping=true;controls.minDistance=1;controls.maxDistance=40;
  controls.maxPolarAngle=Math.PI/2;

  const ambient=new THREE.HemisphereLight(0xffffff,0x57505a);
  const key=new THREE.DirectionalLight(),fill=new THREE.DirectionalLight(),rim=new THREE.DirectionalLight();
  key.position.set(3,5,4);fill.position.set(-3,2,2);rim.position.set(-2,4,-3);
  const ground=new THREE.Mesh(new THREE.CircleGeometry(3.2,96),
    new THREE.MeshBasicMaterial({color:0x0b1119,transparent:true,opacity:.23,depthWrite:false}));
  ground.rotation.x=-Math.PI/2;ground.position.y=-.012;
  const grid=new THREE.GridHelper(8,32,0x53616a,0x44515a);
  grid.position.y=-.015;grid.material.transparent=true;grid.material.opacity=.16;
  scene.add(ambient,key,fill,rim,ground,grid);

  const loads=new Map<string,Promise<LoadedAnimal>>();
  let active:LoadedAnimal|undefined;
  let action:THREE.AnimationAction|undefined;
  let playing=false,loop=true,speed=1,view:StudioView="three-quarter";
  let liftY=0;
  let ticket=0,raf=0,lastMs=0,running=false,disposed=false;

  function emit():void {
    onPlayback({timeSeconds:action?.time??0,durationSeconds:action?.getClip().duration??0,playing});
  }
  function load(animal:StudioAnimal):Promise<LoadedAnimal> {
    const existing=loads.get(animal.id);
    if(existing)return existing;
    const pending=new GLTFLoader().loadAsync(animal.modelUrl()).then(gltf=>{
      const root=gltf.scene;
      if(disposed){disposeModel(root);throw new Error("Animal preview closed");}
      // Bones move the skin well outside the rest bounds (jump, fall).
      root.traverse(node=>{node.frustumCulled=false;});
      const clips=new Map(gltf.animations.map(clip=>[clip.name,clip]));
      for(const clip of animal.clips)
        if(!clips.has(clip.name))throw new Error(animal.id+" has no clip "+clip.name);
      const sphere=new THREE.Box3().setFromObject(root).getBoundingSphere(new THREE.Sphere());
      const hips=root.getObjectByProperty("isBone",true);
      return {root,mixer:new THREE.AnimationMixer(root),clips,sphere,hips,
        hipsRestY:hips?.position.y??0};
    });
    loads.set(animal.id,pending);
    // A failed download must be retryable.
    pending.catch(()=>loads.delete(animal.id));
    return pending;
  }
  function frame():void {
    if(!active)return;
    const {center,radius}=active.sphere;
    const vertical=THREE.MathUtils.degToRad(camera.fov)/2;
    const horizontal=Math.atan(Math.tan(vertical)*camera.aspect);
    const distance=radius*1.02/Math.sin(Math.min(vertical,horizontal));
    liftY=0;
    controls.target.copy(center);
    camera.position.set(...VIEW_DIRECTIONS[view]).normalize().multiplyScalar(distance).add(center);
    controls.update();
  }
  /** Keep a leap in frame, whatever angle and zoom the user chose. */
  function followLift():void {
    if(!active?.hips)return;
    const next=Math.max(0,active.hips.position.y-active.hipsRestY)*.8;
    camera.position.y+=next-liftY;controls.target.y+=next-liftY;
    liftY=next;
  }
  function applyLoop():void {
    if(!action)return;
    action.setLoop(loop?THREE.LoopRepeat:THREE.LoopOnce,loop?Infinity:1);
    action.clampWhenFinished=true;
  }
  /** Drop any cross-fade so the pose shown is exactly the clip at one time. */
  function hold(seconds:number):void {
    if(!active||!action)return;
    active.mixer.stopAllAction();
    action.reset().setEffectiveWeight(1).play();
    applyLoop();
    action.time=THREE.MathUtils.clamp(seconds,0,action.getClip().duration);
    active.mixer.update(0);
  }
  function draw(now:number):void {
    raf=requestAnimationFrame(draw);
    const delta=Math.min(.1,Math.max(0,(now-lastMs)/1000));
    lastMs=now;
    if(playing&&active&&action){
      active.mixer.update(delta*speed);
      // A finished one-shot clip is paused by the mixer on its last frame.
      if(!loop&&action.paused)playing=false;
      emit();
    }
    followLift();
    controls.update();
    renderer.render(scene,camera);
  }
  const resize=new ResizeObserver(()=>{
    const width=element.clientWidth,height=element.clientHeight;
    if(!width||!height)return;
    const first=renderer.domElement.dataset.sized!=="true";
    renderer.setSize(width,height,false);
    camera.aspect=width/height;camera.updateProjectionMatrix();
    if(first){renderer.domElement.dataset.sized="true";frame();}
    renderer.render(scene,camera);
  });
  resize.observe(element);

  return {
    async show(animal){
      const request=++ticket;
      const loaded=await load(animal);
      if(disposed||request!==ticket)return false;
      if(active!==loaded){
        active?.mixer.stopAllAction();
        active?.root.removeFromParent();
        active=loaded;action=undefined;playing=false;
        scene.add(loaded.root);
        frame();
      }
      return true;
    },
    playClip(clip,play){
      const source=active?.clips.get(clip.name);
      if(!active||!source)return;
      const previous=action;
      action=active.mixer.clipAction(source);
      loop=clip.loop;playing=play;
      if(play&&previous&&previous!==action){
        action.reset().setEffectiveWeight(1).play();
        applyLoop();
        previous.crossFadeTo(action,FADE_SECONDS,false);
      }else hold(0);
      emit();
    },
    setPlaying(next){
      if(next&&action&&!loop&&action.time>=action.getClip().duration-1e-4)hold(0);
      playing=next&&!!action;emit();
    },
    seek(seconds){playing=false;hold(seconds);emit();},
    setLoop(next){
      loop=next;applyLoop();emit();
    },
    setSpeed(next){speed=next;},
    setView(next){view=next;frame();},
    setLight(light){
      const preset=STUDIO_LIGHTS[light];
      scene.background=new THREE.Color(preset.background);
      ambient.intensity=preset.hemisphere;
      key.color.set(preset.keyColor);key.intensity=preset.key;
      fill.color.set(preset.fillColor);fill.intensity=preset.fill;
      rim.color.set(preset.rimColor);rim.intensity=preset.rim;
    },
    setActive(next){
      if(next===running||disposed)return;
      running=next;
      if(next){lastMs=performance.now();raf=requestAnimationFrame(draw);}
      else cancelAnimationFrame(raf);
    },
    dispose(){
      if(disposed)return;
      disposed=true;running=false;cancelAnimationFrame(raf);
      resize.disconnect();controls.dispose();
      for(const pending of loads.values())
        void pending.then(loaded=>disposeModel(loaded.root),()=>undefined);
      ground.geometry.dispose();ground.material.dispose();grid.dispose();
      renderer.dispose();renderer.domElement.remove();
    },
  };
}
