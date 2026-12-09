import * as THREE from "three";
import type {
  CanonicalLocomotionMixer,AnimationClipV1,LocomotionIntent,SampledJointV1,
} from "@trilok/character-core";
import type {WeaponId} from "@trilok/combat";
import {createAnimatedWarrior,type AnimatedWarrior,type Motion} from "./AnimatedWarrior";
import type {WarriorRole} from "./warrior";
import {chainAt,LAB_CLIPS,LAB_DEFAULT_TIMING,LAB_MOTIONS,labMotionSource,labWarp,sampleWarp,
  type LabMotionSource,type LabMotionTiming,type LabWeapon,type WarpAnchor} from "./SkinnedWarriorMotions";
import type {StudioHumanModel} from "../studio/StudioHumanModel";
import type {StudioPosePreview} from "../studio/StudioPosePreview";

/** The Studio character code, loaded only when a skinned actor is made (it
 * is large; the default Lab never downloads it). */
async function studioModules(){
  const [human,morph,posing,melee,archery,directional,library,core]=await Promise.all([
    import("../studio/StudioHumanModel"),import("../studio/StudioMorphCatalog"),
    import("../studio/StudioPosePreview"),import("../studio/StudioMeleeProps"),
    import("../studio/StudioArchery"),import("../studio/StudioDirectionalLocomotion"),
    import("../studio/StudioAnimationLibrary"),import("@trilok/character-core"),
  ]);
  return {buildStudioHuman:human.buildStudioHuman,defaultStudioMorphState:morph.defaultStudioMorphState,
    StudioPosePreview:posing.StudioPosePreview,StudioMeleePropPreview:melee.StudioMeleePropPreview,
    StudioBowPreview:archery.StudioBowPreview,installDirectionalLocomotion:directional.installDirectionalLocomotion,
    loadStudioLocomotionLibrary:library.loadStudioLocomotionLibrary,
    CanonicalLocomotionMixer:core.CanonicalLocomotionMixer};
}
type StudioModules=Awaited<ReturnType<typeof studioModules>>;

/**
 * C6.6 Lab integration, batch L1: the Studio's skinned MakeHuman character
 * presents a Gameplay Lab combatant.
 *
 * Presentation only. The legacy combat proxy (createAnimatedWarrior) stays
 * the authority-facing rig: its root is moved by the movement controller,
 * its parts carry the hit volumes, its socket gives projectile origins, and
 * it keeps animating exactly as before; it is only no longer drawn. The
 * skinned character rides the same root (same position, facing and scale),
 * plays the Studio's locomotion mixer from the movement intent, and plays
 * source clips for combat motions, timed so their strikes land on the
 * combat's own impact ticks (SkinnedWarriorMotions).
 */
const clipFiles=import.meta.glob<AnimationClipV1>([
  "../../../../assets/animations/library/actions/*.clip.json",
  "../../../../assets/animations/library/locomotion/traversal/*.clip.json",
  "../../../../assets/animations/library/combat-actions/*.clip.json",
  "../../../../assets/animations/library/archery-actions/*.clip.json",
  "../../../../assets/animations/library/mixamo-packs/sword-shield/*.clip.json",
],{import:"default"});
const clipCache=new Map<string,Promise<AnimationClipV1>>();
function loadClip(id:string):Promise<AnimationClipV1>{
  const known=clipCache.get(id);
  if(known)return known;
  const file=LAB_CLIPS[id]?.file;
  const loader=file&&clipFiles["../../../../assets/animations/library/"+file+".clip.json"];
  if(!loader)return Promise.reject(new Error("Unknown Lab clip "+id));
  const loading=loader();
  clipCache.set(id,loading);
  return loading;
}
/** Rotation samples of a clip at t (s), clamped; the root trajectory is
 * not used (the combat moves the actor). */
function clipPose(clip:AnimationClipV1,t:number):SampledJointV1[]{
  const s=Math.max(0,Math.min(clip.durationSeconds,t));
  return clip.tracks.filter(track=>track.channel==="rotation").map(track=>{
    const times=track.timesSeconds,values=track.values;
    let i=0;
    while(i<times.length-1&&times[i+1]!<s)i++;
    const j=Math.min(times.length-1,i+1);
    const a=new THREE.Quaternion(...values[i]!);
    if(j!==i){
      const span=times[j]!-times[i]!;
      const k=span>0?Math.max(0,Math.min(1,(s-times[i]!)/span)):0;
      a.slerp(new THREE.Quaternion(...values[j]!),k);
    }
    return {jointId:track.jointId,rotation:[a.x,a.y,a.z,a.w] as [number,number,number,number]};
  });
}
/** Per-joint blend of two poses (missing joints count as rest). */
function blendPoses(from:readonly SampledJointV1[],to:readonly SampledJointV1[],k:number):SampledJointV1[]{
  if(k>=1)return [...to];
  type Q=readonly [number,number,number,number];
  const rest:Q=[0,0,0,1];
  const a=new Map<string,Q>(from.map(s=>[s.jointId,s.rotation??rest]));
  const b=new Map<string,Q>(to.map(s=>[s.jointId,s.rotation??rest]));
  const ids=new Set([...a.keys(),...b.keys()]);
  const q=new THREE.Quaternion(),r=new THREE.Quaternion();
  return [...ids].map(id=>{
    q.set(...(a.get(id)??rest));r.set(...(b.get(id)??rest));
    q.slerp(r,k);
    return {jointId:id,rotation:[q.x,q.y,q.z,q.w] as [number,number,number,number]};
  });
}
const BLEND_SECONDS=.15,HIT_BLEND_SECONDS=.05;

export interface SkinnedWarrior extends AnimatedWarrior {
  /** The skinned character is loaded and drawn (the proxy until then). */
  readonly skinnedReady:boolean;
  /** What the skinned character shows now, for the Lab review metrics. */
  readonly presentation:{motion:Motion;clip:string|null;clipSeconds:number;weapon:LabWeapon;
    clipsReady:boolean;fault:string|null};
}

export function createSkinnedWarrior(role:WarriorRole):SkinnedWarrior{
  const proxy=createAnimatedWarrior(role);
  const root=proxy.root;
  let weapon:LabWeapon=role==="archer"?"bow":"sword";
  let motion:Motion="idle";
  let source:LabMotionSource={clips:[]};
  let warp:readonly WarpAnchor[]=[{ms:0,s:0}];
  let ownMs=0;
  let intent:LocomotionIntent={forward:0,lateral:0,turn:0,grounded:true};
  let model:StudioHumanModel|undefined,pose:StudioPosePreview|undefined;
  let mixer:CanonicalLocomotionMixer|undefined;
  let prop:{object:THREE.Object3D;update():void;dispose():void}|undefined;
  let lastPose:readonly SampledJointV1[]=[];
  let blendFrom:readonly SampledJointV1[]|undefined,blendSeconds=0,blendLength=BLEND_SECONDS;
  let shown={clip:null as string|null,clipSeconds:0};
  let disposed=false,ready=false;
  let presentationFault:string|undefined;
  const loadedClips=new Map<string,AnimationClipV1>();
  const proxyMaterials:THREE.Material[]=[];
  let studio:StudioModules|undefined;

  const buildProp=():void=>{
    prop?.dispose();prop=undefined;
    if(!model||!pose||!studio)return;
    const {StudioBowPreview,StudioMeleePropPreview}=studio;
    try{
      if(weapon==="bow"){
        pose.setGrip("bow-left");pose.setPose("neutral");
        const result=pose.bowPoseResult;
        if(result?.reachable){const bow=new StudioBowPreview(model,result);prop=bow;}
      }else{
        prop=new StudioMeleePropPreview(model,"sword","right",pose.animationFrames,{twoHands:false});
      }
    }catch(error){console.warn("Lab weapon not fitted",error);prop=undefined;}
    finally{pose.setGrip("none");pose.setPose("neutral");}
    if(prop)root.add(prop.object);
  };
  /** Every clip this weapon's motions use, fetched up front so the first
   * attack never waits on a download. */
  let clipsReady=false;
  const preload=():void=>{
    clipsReady=false;
    const ids=new Set(LAB_MOTIONS.flatMap(m=>labMotionSource(weapon,m).clips.map(c=>c.id)));
    const forWeapon=weapon;
    Promise.all([...ids].map(id=>loadClip(id).then(clip=>{loadedClips.set(id,clip);})))
      .then(()=>{if(weapon===forWeapon)clipsReady=true;})
      .catch(error=>console.warn("Lab clips unavailable",error));
  };
  const startMotion=(name:Motion,timing:LabMotionTiming|undefined):void=>{
    motion=name;ownMs=0;
    source=labMotionSource(weapon,name);
    warp=labWarp(source,timing??LAB_DEFAULT_TIMING[name]);
    for(const c of source.clips)if(!loadedClips.has(c.id))
      loadClip(c.id).then(clip=>{loadedClips.set(c.id,clip);}).catch(error=>console.warn(error));
    blendFrom=lastPose;blendSeconds=0;
    blendLength=name.startsWith("hit")?HIT_BLEND_SECONDS:BLEND_SECONDS;
  };

  (async()=>{
    try{
      studio=await studioModules();
      if(disposed)return;
      studio.installDirectionalLocomotion();
      const built=await studio.buildStudioHuman(studio.defaultStudioMorphState());
      if(disposed){built.dispose();return;}
      model=built;
      pose=new studio.StudioPosePreview(built);
      mixer=new studio.CanonicalLocomotionMixer(built.human.spike.graph,
        studio.loadStudioLocomotionLibrary(built.human.spike.graph));
      const character=built.human.spike.character.root;
      // Same size as the proxy it presents (the rakshasa proxy is larger).
      character.scale.setScalar(role==="archer"?1:1.21);
      root.add(character);
      buildProp();
      // The proxy keeps its hit volumes, sockets and attachments; only its
      // own surfaces stop drawing (material, not visibility, so whatever is
      // attached to it, like embedded arrows, still draws).
      root.traverse(o=>{
        if(!(o instanceof THREE.Mesh)||o.userData.regionId!==undefined)return;
        if(character===o||isUnder(o,character)||prop&&isUnder(o,prop.object))return;
        const hidden=(m:THREE.Material)=>{const c=m.clone();c.visible=false;proxyMaterials.push(c);return c;};
        o.material=Array.isArray(o.material)?o.material.map(hidden):hidden(o.material);
      });
      preload();
      ready=true;
    }catch(error){
      // The proxy stays drawn: combat never depends on this download.
      console.warn("Skinned Lab character unavailable",error);
    }
  })();

  const frame=(deltaSeconds:number,actionMs:number|undefined):void=>{
    if(!ready||!pose||!mixer||!model)return;
    if(actionMs!==undefined&&Number.isFinite(actionMs))ownMs=actionMs;
    else ownMs+=deltaSeconds*1000;
    mixer.setIntent(limitBackward(intent));
    const moving=mixer.advance(deltaSeconds);
    let target:readonly SampledJointV1[]=moving;
    shown={clip:null,clipSeconds:0};
    if(motion!=="idle"&&source.clips.length){
      const s=sampleWarp(warp,ownMs);
      const at=chainAt(source,s);
      const ref=source.clips[at.index]!;
      const clip=loadedClips.get(ref.id);
      // Before the clip starts (an attacker closing in) the body keeps
      // its locomotion; an unloaded clip shows locomotion too.
      if(clip&&!(warp[0]!.ms>0&&ownMs<warp[0]!.ms)){
        target=clipPose(clip,at.seconds);
        shown={clip:ref.id,clipSeconds:at.seconds};
      }
    }
    if(blendFrom&&blendSeconds<blendLength){
      blendSeconds+=deltaSeconds;
      target=blendPoses(blendFrom,target,Math.min(1,blendSeconds/blendLength));
    }else blendFrom=undefined;
    pose.applyAnimationSamples(target);
    lastPose=target;
    if(prop){
      // The props place themselves in world space from the hand sockets;
      // they ride the actor root, so take its transform back out.
      prop.update();
      root.updateWorldMatrix(true,false);
      prop.object.matrix.premultiply(root.matrixWorld.clone().invert());
      prop.object.matrixWorldNeedsUpdate=true;
    }
  };

  return {
    root,
    get locomotionSource(){return proxy.locomotionSource;},
    get skinnedReady(){return ready;},
    get presentation(){return {motion,...shown,weapon,clipsReady,fault:presentationFault??null};},
    face:target=>proxy.face(target),
    socketWorld:target=>proxy.socketWorld(target),
    equip(id:WeaponId){
      proxy.equip(id);
      const next:LabWeapon=id==="bow"?"bow":"sword";
      if(next!==weapon){weapon=next;buildProp();preload();startMotion(motion,undefined);}
    },
    setLocomotion:moving=>proxy.setLocomotion(moving),
    setLocomotionIntent(value){
      proxy.setLocomotionIntent(value);
      intent={...value};
    },
    play(name,timing){
      const same=name===motion;
      proxy.play(name);
      if(same&&name==="idle")return;
      startMotion(name,timing);
    },
    update(delta,elapsedMs){
      proxy.update(delta,elapsedMs);
      // Presentation must never stop the fight: a failing frame keeps the
      // last pose and is reported once.
      try{frame(Math.max(0,Math.min(.05,delta)),elapsedMs);}
      catch(error){
        if(!presentationFault){presentationFault=String((error as Error)?.message??error);
          console.warn("Skinned Lab presentation frame failed",error);}
      }
    },
    dispose(){
      disposed=true;
      prop?.dispose();
      pose=undefined;
      if(model){root.remove(model.human.spike.character.root);model.dispose();}
      for(const m of proxyMaterials)m.dispose();
      proxy.dispose();
    },
  };
}
/** The locomotion library has no backward sprint: backward travel is capped
 * at a jog, as the proxy's leg projection does (no reverse playback). */
function limitBackward(input:LocomotionIntent):LocomotionIntent{
  const magnitude=Math.hypot(input.forward,input.lateral);
  if(input.forward>=0||magnitude<=.65)return input;
  const k=.65/magnitude;
  return {...input,forward:input.forward*k,lateral:input.lateral*k};
}
function isUnder(o:THREE.Object3D,ancestor:THREE.Object3D):boolean{
  for(let p:THREE.Object3D|null=o;p;p=p.parent)if(p===ancestor)return true;
  return false;
}
