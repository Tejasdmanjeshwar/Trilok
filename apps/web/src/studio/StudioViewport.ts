import {PropContactOverlay} from "./PropContactOverlay";
import * as THREE from "three";
import {getBuildIdentity} from "../build-info";
import {initialStudioRecipe} from "./StudioRecipe";
import {createStudioGripFailureReport,createStudioBowFailureReport,
  type StudioGripFailureReport} from "./StudioGripDiagnostics";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {buildStudioHuman,type StudioHumanModel} from "./StudioHumanModel";
import {loadBodyAtlas} from "../characters/geometry/MakeHumanBodyTargets";
import {loadFacialAtlas} from "../characters/geometry/MakeHumanFacialTargets";
import {defaultStudioMorphState,type StudioMorphState} from "./StudioMorphCatalog";
import {DEFAULT_STUDIO_APPEARANCE,validateStudioAppearance,type StudioAppearanceV1} from "./StudioAppearance";
import {applyStudioSkinMaterial} from "./StudioSkinMaterial";
import type {StudioRecipeV1} from "./StudioRecipe";
import { STUDIO_LIGHTS, STUDIO_VIEWS, fitStudioView, type StudioLight, type StudioView } from "./StudioPresentation";
import {STUDIO_FOCUS,DEFAULT_INSPECTION,previewExpression,focusPosition,
  type StudioFocus,type StudioExpression,type StudioPose,type StudioInspectionOptions}
  from "./StudioInspection";
import {StudioPosePreview} from "./StudioPosePreview";
import {StudioArcheryGear} from "./StudioArcheryGear";
import {KEVIN_BOW_TO_STUDIO_BOW,StudioLiveBow,propWorld,samplePropRow,studioBowCantStyle,
  studioBowTiltStyle,type BowCantStyle,type BowTiltStyle} from "./StudioLiveBow";
import {StudioSwordPreview} from "./StudioWeaponGrip";
import {StudioThrowHoldPreview,type ThrowHoldKind} from "./StudioThrowHoldPreview";
import {MELEE_PROP_IDS,StudioMeleePropPreview,type MeleePropId} from "./StudioMeleeProps";
import {bodySkin,clearanceKeyTimes,createMeleeHolderMesh,fitClearanceSteps,fitClearanceTrack,fitMeleeHolder,holderFitTimes,
  holderGrab,holderPhase,holderIsSheath,holderSamplePoints,objectSamplePoints,correctionShift,correctionTurn,
  sampleClearance,type ClearanceKey,type HolderFrame} from "./StudioMeleeHolder";
import {resolveHeld} from "./StudioHeldResolution";
import {THROW_FLIGHT,solveThrowLaunchForPoint,throwFlightAt,throwSpinRadians,
  type ThrowLaunch,type Vec3} from "./StudioThrowFlight";
import {getThrowingHandAssignment,getThrowingPrimaryHand,
  type ThrowingHandAssignment} from "./StudioThrowingHand";
import {StudioPropAttachmentPreview,createThrowingSpearDiagnosticProxy} from "./StudioPropAttachmentPreview";
import throwingAttachmentProfile from "../../../../assets/animations/library/props/prop-attachments.v1.json";
import {StudioBowPreview,isBowEquipment,type ArcheryPoseResult,
  drawingFingerContactWorld,type ArcheryState} from "./StudioArchery";
import {type BowProfile} from "./StudioBowGeometry";
import {StudioShieldPreview,StudioRoundShieldPreview,isSwordShieldEquipment,shieldHand,
  type ShieldStance,type ShieldType}
  from "./StudioShieldGrip";
import {StudioTwoHandPreview,isTwoHandEquipment,twoHandKind,primaryHand,
  type EquipmentChoice,type TwoHandIKResult} from "./StudioTwoHandGrip";
import {StudioPerformance} from "./StudioPerformance";
import {assetIdFor} from "./StudioAnimationCatalog";
import {STUDIO_ANIMATIONS,isFullBodyStudioAnimation,loadBakedStudioAnimation,loadStudioLocomotionLibrary,resolveStudioAnimationId,studioClipEvents,studioClipProps,studioClipSourceGrip,studioClipHolder,studioGroundingWeight,studioArrowInDrawHand,RELEASE_ID,RELEASE_AFTER_ID,RELEASE_MATCH_SECONDS} from "./StudioAnimationLibrary";
import {poseMatchWeight} from "./StudioPoseMatch";
import {hasStudioTrajectory,studioTrajectoryOffset} from "./StudioRootTrajectory";
import {fullBodyGripHands,gripFingerJoints,withHeldGrip} from "./StudioFullBodyGrip";
import {StudioWeaponClearance} from "./StudioWeaponClearance";
import {shareNeckBend,shareSpineBend,studioNeckShare,studioSpineShare} from "./StudioSpineShare";
const STUDIO_SPINE_SHARE_VALUE=studioSpineShare();
const STUDIO_NECK_SHARE_VALUE=studioNeckShare();
import {StudioLocomotionPlayback} from "./StudioLocomotionPlayback";
import {canonicalBodyMask,createAnimationSampler,
  composeCanonicalPoseLayers,
  type CanonicalPoseLayerV1,type SampledJointV1,type AnimationClipV1,
  type AnimationSampler,type AnatomicalGraphV1} from "@trilok/character-core";
import {availableCombatHoldPresets,loadCombatHoldClip}
  from "./StudioCombatClips";
import {validatePropAttachmentProfile,type TravelDirection} from "@trilok/character-core";
import {StudioAnimationPlayback} from "./StudioAnimationPlayback";
import {blendStudioVisualRootPose,withStudioVisualRootOffset,withStudioVisualRootPose,STUDIO_VISUAL_ROOT_BOUND_METERS} from "./StudioVisualRootPose";
import {footGroundingShiftMeters,restHipHeightMeters} from "./StudioFootGrounding";
import {compensateUpperBodyForBasePelvis} from "./StudioUpperBodyPelvisCompensation";
import {StudioRigCheckView,type RigCheckState} from "./StudioRigCheckView";
import {isShortTap,isDoubleTap,isTrustedMouseDoubleClick,focusAreaForSkinTriangle,positionForFocusedAngle,
  type StudioTap} from "./StudioSurfaceFocus";

/** A melee loadout for any full-body clip (C6.6): any melee prop in either
 * hand, or none, with an optional shield on the other arm. */
export interface StudioMeleeLoadout {
  readonly weapon:MeleePropId|"none";
  readonly hand:"right"|"left";
  readonly shield:"none"|"heater"|"round";
}
export type StudioThrowingItem="javelin-right"|"javelin-left"|"throwing-axe-right"|"throwing-axe-left";
export const STUDIO_THROWING_ITEMS:readonly StudioThrowingItem[]=
  ["javelin-right","javelin-left","throwing-axe-right","throwing-axe-left"];
export interface StudioViewport {
  load():Promise<void>;
  applyMorphology(state:StudioMorphState):Promise<boolean>;
  applyRecipe(recipe:StudioRecipeV1):Promise<boolean>;
  setView(view:StudioView):void;
  setLight(light:StudioLight):void;
  setOrthographic(enabled:boolean):void;
  focus(area:StudioFocus):boolean;
  returnFromFocus():void;
  setPose(pose:StudioPose):void;
  setEquipment(hand:EquipmentChoice):void;
  /** Held throwing weapon (javelin or throwing axe, either hand); clears the
   * C5 weapon. Undefined puts it away. */
  setThrowingItem(item:StudioThrowingItem|undefined):void;
  /** Melee loadout for any clip; clears the C5 weapon and throwing items.
   * Undefined puts it away. */
  setMeleeLoadout(loadout:StudioMeleeLoadout|undefined):void;
  /** Floor target (m ahead) the throw clips aim at; null = free throw at
   * the weapon's preferred angle. */
  setThrowTarget(meters:number|null):void;
  setShieldStance(stance:ShieldStance):void;
  setArcheryState(state:ArcheryState):void;
  /** Sets the bow stage an authored bow clip needs, stepping down
   * (aim → nock → rest) when the body cannot reach it. Returns the stage used. */
  setAuthoredBowStage(preferred:ArcheryState):ArcheryState;
  setArcheryDraw(value:number):void;
  setBowProfile(profile:BowProfile):void;
  /** Bow cant in full-body clips: traditional (up to 35°) or target (10°). */
  setBowCantStyle(style:BowCantStyle):void;
  /** Bow tilt in the archer clips: as animated (default), traditional, upright. */
  setBowTiltStyle(style:BowTiltStyle):void;
  /** Center-grip round shield (default) or strapped forearm shield. */
  setShieldType(type:ShieldType):void;
  setExpression(expression:StudioExpression):Promise<boolean>;
  setInspection(options:StudioInspectionOptions):void;
  /** C6.6 7b.0: the rig check (pose by hand, weights, deformation). On:
   * the controller; `listener` hears its state, and null when it ends (off,
   * or the body was rebuilt). Off: undefined. */
  setRigCheck(on:boolean,listener?:(state:RigCheckState|null)=>void):StudioRigCheckView|undefined;
  resetView():void;
  selectAnimation(id:string|null):void;
  playAnimation(playing:boolean):void;
  seekAnimation(seconds:number):void;
  setAnimationSpeed(speed:number):void;
  setAnimationLoop(loop:boolean):void;
  setUpperBodyMode(mode:StudioUpperBodyMode):void;
  setPrivateUpperClip(id:string|null):void;
  setStanceTransitionSeconds(seconds:number):void;
  setUpperBodyWeight(weight:number):void;
  setMovementPreviewSpeed(speed:number):void;
  setMovementPreviewDirection(direction:TravelDirection|"turn-left"|"turn-right"):void;
  stepAnimation(direction:-1|1):void;
  resetAnimation():void;
  dispose():void;
}
export type StudioUpperBodyMode="off"|"equipment"|"authored"|"cast-one"|"cast-two"|"throw-stone"|"throw-spear";
export interface StudioAnimationState {
  readonly clipId:string;
  readonly timeSeconds:number;
  readonly durationSeconds:number;
  readonly playing:boolean;
  readonly loop:boolean;
  readonly speed:number;
}

/** The same CC0 human assembler and semantic skinned rig used by Character Lab.
 * View state is presentation-only, separate from future character recipes. */
export function createStudioViewport(
  element:HTMLElement,onReady:()=>void,onFailure:(message:string)=>void,
  onEditError:(message:string)=>void,
  onSurfaceFocus?:(area:StudioFocus)=>void,
  onGripFailure?:(report:StudioGripFailureReport|undefined)=>void,
  onAnimationState?:(state:StudioAnimationState|undefined)=>void,
):StudioViewport {
  const scene=new THREE.Scene();
  const contactOverlay=new URLSearchParams(location.search).has("prop-contacts")?new PropContactOverlay(scene):undefined;
  const perspective=new THREE.PerspectiveCamera(40,1,.05,90);
  const orthographic=new THREE.OrthographicCamera(-1,1,1,-1,.05,90);
  let camera:THREE.PerspectiveCamera|THREE.OrthographicCamera=perspective;
  let orthographicMode=false;
  let transition:{from:THREE.Vector3;to:THREE.Vector3;
    fromTarget:THREE.Vector3;toTarget:THREE.Vector3;start:number}|undefined;
  let priorFocus:{position:THREE.Vector3;target:THREE.Vector3;followY:number}|undefined;
  /** Vertical camera shift that follows a full-body clip's lowered body
   * (crouch, slide, falls); 0 otherwise. Preset views add it so the shift
   * survives a view change; body-area close-ups frame the anatomy directly. */
  let cameraFollowY=0;
  let focusedArea:StudioFocus|undefined;
  const raycaster=new THREE.Raycaster();
  const pointerNDC=new THREE.Vector2();
  let pointerStart:StudioTap|undefined;
  let previousTap:StudioTap|undefined;
  let pendingNativeDoubleClick:{first:StudioTap;second:StudioTap}|undefined;
  const pointers=new Set<number>();
  // Opt-in browser diagnostic events distinguish gesture, skin hit, anatomy and UI
  // transitions without logging in normal production sessions.
  const focusDiagnostics=new URLSearchParams(location.search).has("studio-focus-diagnostics");
  const reportFocus=(stage:string,detail:Record<string,unknown>={}):void=>{
    if(!focusDiagnostics)return;
    window.dispatchEvent(new CustomEvent("trilok:studio:surface-focus-diagnostic",{
      detail:{stage,...detail},
    }));
  };

  const makeTap=(event:PointerEvent):StudioTap=>({
    // Preserve the physical event time when a busy render frame queues input.
    x:event.clientX,y:event.clientY,time:event.timeStamp,pointerType:event.pointerType,
  });
  const clearTap=():void=>{
    pointerStart=undefined;previousTap=undefined;pendingNativeDoubleClick=undefined;
  };
  const onPointerDown=(event:PointerEvent):void=>{
    if(disposed||contextLost||event.button!==0)return;
    reportFocus("pointerdown",{pointerType:event.pointerType,pointerId:event.pointerId,time:event.timeStamp,x:event.clientX,y:event.clientY});
    pointers.add(event.pointerId);
    if(pointers.size!==1){reportFocus("multi-pointer-rejected",{count:pointers.size});clearTap();return;}
    pointerStart=makeTap(event);
  };
  const onPointerCancel=(event:PointerEvent):void=>{
    reportFocus("pointercancel",{pointerId:event.pointerId});
    pointers.delete(event.pointerId);clearTap();
  };
  /** Always intersect the real posed skin at the triggering canvas coordinate. */
  const focusRenderedSurface=(x:number,y:number):void=>{
    const rect=renderer?.domElement.getBoundingClientRect();
    if(!rect||rect.width<=0||rect.height<=0||!active){
      reportFocus("scene-unavailable",{canvasWidth:rect?.width,canvasHeight:rect?.height,active:!!active});
      return;
    }
    pointerNDC.set((x-rect.left)/rect.width*2-1,
      1-(y-rect.top)/rect.height*2);
    camera.updateMatrixWorld();
    active.human.spike.character.root.updateWorldMatrix(true,true);
    raycaster.setFromCamera(pointerNDC,camera);
    const hit=raycaster.intersectObject(active.human.mesh,false)[0];
    const area=hit?.face?focusAreaForSkinTriangle(active.human,hit.face):undefined;
    reportFocus(!hit?"skin-miss":!area?"anatomy-miss":"skin-hit",{
      ndcX:pointerNDC.x,ndcY:pointerNDC.y,canvasWidth:rect.width,canvasHeight:rect.height,
      area:area??null,faceIndex:hit?.faceIndex??null,
    });
    if(area&&hit){
      if(focusAt(area,hit.point)){
        onSurfaceFocus?.(area);
        reportFocus("focus-committed",{area});
      }else reportFocus("focus-rejected",{area});
    }
  };
  const onPointerUp=(event:PointerEvent):void=>{
    const wasSingle=pointers.size===1&&pointers.has(event.pointerId);
    pointers.delete(event.pointerId);
    if(!wasSingle||!pointerStart){
      reportFocus("pointer-sequence-rejected",{pointerId:event.pointerId,wasSingle});
      clearTap();return;
    }
    const end=makeTap(event),start=pointerStart;
    pointerStart=undefined;
    if(!isShortTap(start,end)){
      reportFocus("tap-rejected",{duration:end.time-start.time,distance:Math.hypot(end.x-start.x,end.y-start.y)});
      previousTap=undefined;pendingNativeDoubleClick=undefined;return;
    }
    reportFocus("tap-accepted",{pointerType:end.pointerType,time:end.time,elapsedSincePrior:previousTap?end.time-previousTap.time:null});
    if(previousTap&&isDoubleTap(previousTap,end)){
      reportFocus("double-tap-recognized",{pointerType:end.pointerType});
      previousTap=undefined;pendingNativeDoubleClick=undefined;
      focusRenderedSurface(event.clientX,event.clientY);
    }else{
      // The native dblclick event follows the second pointerup and is only
      // used when browser mouse scheduling exceeded the strict pointer window.
      const first=previousTap;
      pendingNativeDoubleClick=first&&first.pointerType==="mouse"&&end.pointerType==="mouse"&&
        Math.hypot(end.x-first.x,end.y-first.y)<=26?{first,second:end}:undefined;
      if(first)reportFocus("double-tap-rejected",{
        delta:end.time-first.time,distance:Math.hypot(end.x-first.x,end.y-first.y),
        priorType:first.pointerType,currentType:end.pointerType,
      });
      previousTap=end;
    }
  };
  const onNativeDoubleClick=(event:MouseEvent):void=>{
    const candidate=pendingNativeDoubleClick;
    pendingNativeDoubleClick=undefined;
    if(disposed||contextLost||pointers.size>0||!candidate)return;
    if(isTrustedMouseDoubleClick(candidate.first,candidate.second,event)){
      reportFocus("native-double-click-recognized",{
        delta:candidate.second.time-candidate.first.time,
      });
      previousTap=undefined;
      focusRenderedSurface(event.clientX,event.clientY);
    }else reportFocus("native-double-click-rejected",{
      trusted:event.isTrusted,detail:event.detail,pointerType:candidate.second.pointerType,
    });
  };
  let pose:StudioPose="neutral";
  let expression:StudioExpression="neutral";
  let posePreview:StudioPosePreview|undefined;
  let animation:StudioAnimationPlayback|StudioLocomotionPlayback|undefined;
  let previewMovementSpeed=0;
  let previewMovementDirection:TravelDirection|"turn-left"|"turn-right"="forward";
  function currentMovementComponents():readonly [number,number,number]{
    const speed=previewMovementSpeed;
    switch(previewMovementDirection){
      case "forward":return [speed,0,0];
      case "forward-right":return [speed*Math.SQRT1_2,speed*Math.SQRT1_2,0];
      case "right":return [0,speed,0];
      case "backward-right":return [-speed*Math.SQRT1_2,speed*Math.SQRT1_2,0];
      case "backward":return [-speed,0,0];
      case "backward-left":return [-speed*Math.SQRT1_2,-speed*Math.SQRT1_2,0];
      case "left":return [0,-speed,0];
      case "forward-left":return [speed*Math.SQRT1_2,-speed*Math.SQRT1_2,0];
      case "turn-left":return [0,0,-1];
      case "turn-right":return [0,0,1];
    }
  }
  let animationId:string|null=null;
  let equipment:EquipmentChoice="none";
  let upperMode:StudioUpperBodyMode="equipment";
  let upperWeight=1;
  let privateUpperClipId:string|null=null;
  let privateUpperSampler:AnimationSampler|undefined;
  let privateUpperDuration=1;
  let privateUpperSeconds=0;
  let privateUpperVisualRootPose:SampledJointV1|undefined;
  let lastPrivateFrameMs:number|undefined;
  // Blend source-local C1 rotations rather than snapping on authored clip
  // changes. Never blend corrected C5 skin poses from a previous frame.
  let upperClipTransition:{from:readonly SampledJointV1[];startedMs:number}|undefined;
  /** Stance A→B blend length; the transition tester can change it. */
  let stanceTransitionMs=250;
  let visibleUpperWeight=1;
  let upperFade:{startMs:number;from:number;to:number}|undefined;
  let capturedUpper:readonly SampledJointV1[]=[];
  let bowProfile:BowProfile="recurve";
  let archeryState:ArcheryState="rest";
  let archeryDraw=1;
  /** True while an archery position frame (a paused shot clip) is shown. */
  let archeryFrame=false;
  /** The procedural stage the pose preview's bow grip was last fitted for. */
  let posePreviewArcheryState:ArcheryState="rest";
  let currentRecipe:StudioRecipeV1=initialStudioRecipe();
  let sword:StudioSwordPreview|StudioTwoHandPreview|StudioBowPreview|StudioPropAttachmentPreview|undefined;
  /** Quiver, straps and the bow's place on the back while a bow is equipped. */
  let bowGear:StudioArcheryGear|undefined;
  let shield:StudioShieldPreview|StudioRoundShieldPreview|undefined;
  let shieldType:ShieldType="round";
  /** Body-aware blade during full-body clips; `?weapon-clearance=off` for A/B. */
  const weaponClearanceEnabled=new URLSearchParams(location.search).get("weapon-clearance")!=="off";
  let weaponClearance:StudioWeaponClearance|undefined;
  let weaponClearanceFor:object|undefined;
  function bodyAwareBlade():void{
    if(!weaponClearanceEnabled||!active||!posePreview||!(sword instanceof StudioSwordPreview))return;
    if(weaponClearanceFor!==sword||!weaponClearance){
      weaponClearance=new StudioWeaponClearance(active,sword.descriptor.hand,posePreview.animationFrames);
      weaponClearanceFor=sword;
    }
    const blade=sword;
    weaponClearance.apply(()=>blade.bladeWorld());
  }
  const BOW_DRAWING_CLIPS=new Set(["archer-bow-shot-release"]);
  /** Feet stand at y = 0; a held bow stays above it. */
  const STUDIO_FLOOR_Y=0;
  /** Bow aimed and drawn by the clip's own hands during full-body clips. */
  let bowCantStyle:BowCantStyle=studioBowCantStyle();
  let bowTiltStyle:BowTiltStyle=studioBowTiltStyle();
  const KEVIN_BOW=new THREE.Matrix4().makeRotationFromQuaternion(KEVIN_BOW_TO_STUDIO_BOW);
  /** Archer clips with Kevin's prop bones: the bow goes where they put it. */
  function kevinBow(bow:StudioBowPreview):boolean{
    const props=studioClipProps(animationId);
    const state=animation?.state;
    if(!props||!state||!active||!liveBow)return false;
    const bones=active.human.spike.bones;
    const holder=(id:string)=>{
      const bone=bones.get(id);
      if(!bone)throw new Error("Missing prop holder "+id);
      return bone.matrixWorld.clone();
    };
    const t=state.timeSeconds,id=props.clipId;
    const swap=/sheathe-back/.test(id);
    // Shots: the bow is in the equipped bow hand; swaps: the hand that moves.
    const bowKey=swap?props.propHand:bow.descriptor.hand==="left"?"L":"R";
    const drawKey=bowKey==="L"?"R":"L";
    const handTrack=bowKey==="L"?props.tracks.handL:props.tracks.handR;
    // Kevin's angle, our hand: his prop offset was measured on his hand (and
    // differs between clips), so it puts the handle 2-7 cm off our fist.
    // The handle centre goes where our fitted grip closes.
    const fittedHand=(bow.descriptor.hand==="left"?"L":"R")===bowKey;
    const world=()=>{
      const kevin=propWorld(holder(bowKey==="L"?props.holders.handL:props.holders.handR),
        samplePropRow(props.timesSeconds,handTrack,t)).multiply(KEVIN_BOW);
      return fittedHand?kevin.setPosition(new THREE.Vector3().setFromMatrixPosition(bow.handFittedWorld())):kevin;
    };
    let draw:()=>THREE.Vector3|null=swap?()=>null:()=>new THREE.Vector3().setFromMatrixPosition(
      propWorld(holder(drawKey==="L"?props.holders.handL:props.holders.handR),
        samplePropRow(props.timesSeconds,drawKey==="L"?props.tracks.handL:props.tracks.handR,t)));
    const events=studioClipEvents(id);
    const at=(kind:string)=>{const e=events.find(x=>x.kind===kind);return e?e.at*state.durationSeconds:undefined;};
    const swapAt=at("swap"),releaseAt=at("release");
    // Back swaps: the bow hangs from its strap loop (StudioArcheryGear) until
    // the hand takes it at the swap marker (or from the swap on, putting it
    // away). It eases between the back and the hand over BACK_SWAP_SECONDS,
    // and between Kevin's hold and our carried hold (the hand-fitted bow,
    // as in every other clip) over the half of the clip away from the swap.
    let w=world,onBack=false;
    const gear=bowGear;
    if(swap&&swapAt!==undefined){
      const taking=/^archer-unsheathe/.test(id);
      const dur=state.durationSeconds;
      const back=gear?()=>gear.bowBackWorld():world;
      const carried=()=>bow.handFittedWorld();
      if(taking){
        if(t<swapAt){w=back;onBack=true;}
        else{
          const fromBack=smooth((t-swapAt)/BACK_SWAP_SECONDS);
          const toCarry=smooth((t-(swapAt+dur)/2)/((dur-swapAt)/2));
          w=()=>blendFrames(blendFrames(back(),world(),fromBack),carried(),fittedHand?toCarry:0);
          onBack=fromBack===0;
        }
      }else{
        if(t>=swapAt){w=back;onBack=true;}
        else{
          const toBack=smooth((t-(swapAt-BACK_SWAP_SECONDS))/BACK_SWAP_SECONDS);
          const fromCarry=1-smooth(t/(swapAt/2));
          w=()=>blendFrames(blendFrames(world(),carried(),fittedHand?fromCarry:0),back(),toBack);
          onBack=toBack===1;
        }
      }
    }
    // Bow · release starts where Bow · arrow from quiver ends (its pose is
    // matched in the library): the bow too starts aimed at the draw fingers
    // as that clip leaves it, and eases into Kevin's prop over the match.
    if(id===RELEASE_ID){
      const k=poseMatchWeight(t,RELEASE_MATCH_SECONDS),model=active!;
      if(k<1){
        const drawSide=bow.descriptor.hand==="left"?"right":"left";
        const fingers=()=>drawingFingerContactWorld(model,drawSide);
        const kevinWorld=w,kevinDraw=draw;
        w=()=>blendFrames(aimedAtFingers(bow.handFittedWorld(),fingers(),bow.arrowRestLocal),kevinWorld(),k);
        draw=()=>{const p=kevinDraw();return p?fingers().lerp(p,k):null;};
      }
    }
    liveBow.kevin({world:w,draw,tilt:bowTiltStyle,
      released:releaseAt!==undefined&&t>=releaseAt,onBack,floorY:STUDIO_FLOOR_Y});
    return true;
  }
  /** Back ⇄ hand ease at a bow swap marker. */
  const BACK_SWAP_SECONDS=.15;
  const smooth=(x:number)=>{const c=THREE.MathUtils.clamp(x,0,1);return c*c*(3-2*c);};
  /** Rigid frame between a (w=0) and b (w=1): position lerp, rotation slerp. */
  function blendFrames(a:THREE.Matrix4,b:THREE.Matrix4,w:number):THREE.Matrix4{
    if(w<=0)return a;if(w>=1)return b;
    const pa=new THREE.Vector3(),qa=new THREE.Quaternion(),pb=new THREE.Vector3(),qb=new THREE.Quaternion(),s=new THREE.Vector3();
    a.decompose(pa,qa,s);b.decompose(pb,qb,s);
    return new THREE.Matrix4().compose(pa.lerp(pb,w),qa.slerp(qb,w),new THREE.Vector3(1,1,1));
  }
  let liveBow:StudioLiveBow|undefined;
  let liveBowFor:object|undefined;
  function fullBodyBow():void{
    if(!active||!posePreview||!(sword instanceof StudioBowPreview))return;
    if(liveBowFor!==sword||!liveBow){
      liveBow=new StudioLiveBow(active,sword,posePreview.animationFrames);
      liveBowFor=sword;
    }
    if(kevinBow(sword)){handArrow=null;quiverArrow();return;}
    if(quiverDraw(sword,liveBow)){quiverArrow();return;}
    handArrow=null;
    quiverArrow();
    // Only the archery clips draw the string; anything else carries the bow.
    if(!BOW_DRAWING_CLIPS.has(animationId??"")){liveBow.carry(STUDIO_FLOOR_Y);return;}
    const release=studioClipEvents(animationId??"").find(e=>e.kind==="release");
    const state=animation?.state;
    const released=!!release&&!!state&&state.timeSeconds>=release.at*state.durationSeconds;
    liveBow.apply(bowCantStyle,released);
  }
  /** Bow · arrow from quiver (the archery source clip): from the grab the
   * quiver is one arrow short and the arrow rides in the draw fingers, held
   * as the clip's hand holds it (a fixed direction in the draw wrist's
   * frame), turning onto the arrow line over the last NOCK_ALIGN_SECONDS
   * before the nock. From the nock the bow's own arrow is on the string at
   * the fingers. Hidden otherwise. */
  const NOCK_ALIGN_SECONDS=.12;
  let handArrow:{nock:THREE.Vector3;tip:THREE.Vector3}|null=null;
  function quiverArrow():void{
    const gear=bowGear;
    if(!gear)return;
    gear.setArrowTaken(handArrow!==null||arrowTaken());
    gear.update();
    gear.holdArrow(handArrow?handArrow.nock:null,handArrow?.tip);
  }
  /** The arrow is out of the quiver for the rest of the clip from the grab. */
  function arrowTaken():boolean{
    const local=studioArrowInDrawHand(animationId),state=animation?.state;
    if(!local||!state)return false;
    const grab=studioClipEvents(animationId??"").find(e=>e.kind==="grab");
    return !!grab&&state.timeSeconds>=grab.at*state.durationSeconds;
  }
  /** Bow · nocked draw: any clip whose bake measured a nock marker (the
   * archery source clip from the quiver, the longbow pack's aim clips). The
   * bow is carried until the nock, then drawn by the clip's hands; from a
   * release marker the string is braced and the bow eases back to its fitted
   * grip. The grab (arrow out of the quiver) is optional. Returns false for
   * any clip without a nock. */
  const UNAIM_SECONDS=.25;
  function quiverDraw(bow:StudioBowPreview,live:StudioLiveBow):boolean{
    handArrow=null;
    const local=studioArrowInDrawHand(animationId),state=animation?.state,model=active;
    if(!state||!model)return false;
    const events=studioClipEvents(animationId??"");
    const at=(kind:string)=>{const e=events.find(x=>x.kind===kind);return e?e.at*state.durationSeconds:undefined;};
    const grab=at("grab"),nock=at("nock"),release=at("release"),t=state.timeSeconds;
    if(nock===undefined)return false;
    const released=release!==undefined&&t>=release;
    // Until the arrow nears the string the bow is carried as fitted to the
    // hand. Then it turns, over NOCK_ALIGN_SECONDS, to point its arrow line
    // at the draw fingers (keeping the hand's roll), and from the nock the
    // string is on the fingers: the arrow is nocked until the release (or the
    // clip's end), whatever the bow arm is doing. The tilt options apply as
    // in Bow · draw.
    const drawHand=bow.descriptor.hand==="left"?"right":"left";
    const fingers=()=>drawingFingerContactWorld(model,drawHand);
    const turning=released?1-smooth((t-release)/UNAIM_SECONDS)
      :smooth((t-(nock-NOCK_ALIGN_SECONDS))/NOCK_ALIGN_SECONDS);
    if(turning<=0)live.carry(STUDIO_FLOOR_Y);
    else live.kevin({world:()=>blendFrames(bow.handFittedWorld(),
        aimedAtFingers(bow.handFittedWorld(),fingers(),bow.arrowRestLocal),turning),
      draw:()=>t>=nock&&!released?fingers():null,tilt:bowTiltStyle,released,onBack:false,floorY:STUDIO_FLOOR_Y});
    if(local&&grab!==undefined&&t>=grab&&t<nock){
      const {graph,bones}=model.human.spike;
      const wristId=graph.joints.find(j=>j.role==="wrist_"+drawHand&&j.id.includes("arm["+drawHand+",0]"))?.id;
      const wrist=wristId?bones.get(wristId):undefined;
      if(wrist){
        const nockAt=fingers();
        const held=new THREE.Vector3(...local).applyQuaternion(wrist.getWorldQuaternion(new THREE.Quaternion())).normalize();
        const rest=bow.arrowRestLocal.clone().applyMatrix4(bow.handFittedWorld());
        const tip=held.lerp(rest.sub(nockAt).normalize(),turning).normalize();
        handArrow={nock:nockAt,tip};
      }
    }
    return true;
  }
  /** The bow frame carried by the hand, turned so its arrow line (through
   * the rest) runs from the draw fingers, keeping the hand's roll. */
  function aimedAtFingers(fitted:THREE.Matrix4,fingers:THREE.Vector3,restLocal:THREE.Vector3):THREE.Matrix4{
    const origin=new THREE.Vector3(),hand=new THREE.Quaternion(),scale=new THREE.Vector3();
    fitted.decompose(origin,hand,scale);
    const handY=new THREE.Vector3(0,1,0).applyQuaternion(hand);
    const toBow=origin.clone().sub(fingers);
    if(toBow.lengthSq()<1e-6)return fitted;
    let z=toBow.clone().normalize(),x=new THREE.Vector3(),y=new THREE.Vector3();
    for(let i=0;i<5;i++){
      y.copy(handY).addScaledVector(z,-handY.dot(z));
      if(y.lengthSq()<1e-6)y.set(0,1,0).addScaledVector(z,-z.y);
      y.normalize();x.copy(y).cross(z).normalize();y.copy(z).cross(x).normalize();
      z=toBow.clone().addScaledVector(x,restLocal.x).addScaledVector(y,restLocal.y).normalize();
    }
    y.copy(handY).addScaledVector(z,-handY.dot(z)).normalize();x.copy(y).cross(z).normalize();y.copy(z).cross(x).normalize();
    return new THREE.Matrix4().makeBasis(x,y,z).setPosition(origin);
  }
  function resetLiveSolves():void{weaponClearance?.reset();liveBow?.reset();}
  let throwingProp:StudioThrowHoldPreview|undefined;
  let meleeLoadout:StudioMeleeLoadout|undefined;
  /** True while a frame is being posed (no prop rebuild re-poses it). */
  let posingFrame=false;
  /** Melee loadout shield hand (wrist, palm, fingers) from the C5 guard. */
  let meleeShieldGrip:readonly SampledJointV1[]=[];
  /** The whole shield arm in the C5 guard (base motions and poses). */
  let meleeShieldArm:readonly SampledJointV1[]=[];
  /** What the user chose: a "Weapon and grip" choice or a melee loadout.
   * `equipment` and `meleeLoadout` are what is held for the motion shown
   * (StudioHeldResolution): melee in full-body clips, C5 elsewhere. */
  let pickedEquipment:EquipmentChoice="none";
  let pickedLoadout:StudioMeleeLoadout|undefined;
  /** C5 sword and shield type in use (a loadout's shield, or shieldType). */
  let heldShieldType:ShieldType="round";
  function resolveHeldFor(fullBodyClip:boolean):void{
    const r=resolveHeld({equipment:pickedEquipment,loadout:pickedLoadout,shieldType},fullBodyClip);
    equipment=r.equipment;meleeLoadout=r.loadout;heldShieldType=r.shieldType;
  }
  /** Shield arm turns at the shoulder (full-body clips): the shield, its
   * straps and rim kept SKIN_MARGIN off the body. */
  let shieldTrack:readonly ClearanceKey[]=[];
  let fittingShield=false;
  let lastShieldFit:{depthBeforeMeters:number;depthAfterMeters:number}|null=null;
  const shieldFits=new Map<string,{track:readonly ClearanceKey[];report:{depthBeforeMeters:number;depthAfterMeters:number}}>();
  /** Weapon clearance outside draw and sheathe clips: turns of the weapon
   * wrist (the fist and weapon turn together; the arm stays the clip's). */
  let wristTrack:readonly ClearanceKey[]=[];
  /** Weapon and shield fits run a few milliseconds per animation frame
   * (runFitJobs), so choosing a clip never stalls the page; the clip plays
   * meanwhile and the turns apply once fitted. */
  interface FitJob {readonly steps:Generator<void,ClearanceKey[],void>;readonly done:(track:readonly ClearanceKey[])=>void}
  let fitJobs:FitJob[]=[];
  const FIT_BUDGET_MS=8;
  function runFitJobs():void{
    if(!fitJobs.length||!animation||posingFrame)return;
    const keep=animation.state.timeSeconds,start=performance.now();
    posingFrame=true;
    try{
      while(fitJobs.length&&performance.now()-start<FIT_BUDGET_MS){
        const job=fitJobs[0]!;
        const r=job.steps.next();
        if(r.done){fitJobs.shift();job.done(r.value);}
      }
      // The shown frame again, with whatever is fitted so far.
      animation.seek(keep);
    }catch(error){
      fitJobs=[];
      console.error("Studio clearance fit failed",error);
    }finally{posingFrame=false;fittingHolder=false;fittingShield=false;}
  }
  /** Weapon clearance in the hand outside draw and sheathe clips. */
  const weaponFits=new Map<string,{track:readonly ClearanceKey[];report:{depthBeforeMeters:number;depthAfterMeters:number}}>();
  let lastWeaponFit:{depthBeforeMeters:number;depthAfterMeters:number}|null=null;
  /** True while fitting a draw or sheathe clip's holder (weapon in hand). */
  let fittingHolder=false;
  let lastHolderFit:{depthBeforeMeters:number;depthAfterMeters:number}|null=null;
  const holderFits=new Map<string,{local:THREE.Matrix4;correction:THREE.Matrix4;
    track:readonly ClearanceKey[];report:{depthBeforeMeters:number;depthAfterMeters:number}}>();
  /** Clearance turns in the hand for the shown draw or sheathe clip. */
  let holderTrack:readonly ClearanceKey[]=[];
  let meleeProp:StudioMeleePropPreview|undefined;
  let throwingHandAssignment:ThrowingHandAssignment|undefined;
  /** Held throwing weapon chosen in Weapon and grip (not a C5 grip: the
   * weapon rides Kevin's hand helper). Throw clips use their own hand. */
  let heldThrowing:StudioThrowingItem|undefined;
  /** Throw clips: the weapon they throw and the hand that throws it. */
  const THROW_CLIPS:Readonly<Record<string,{kind:ThrowHoldKind;hand:"left"|"right"}>>={
    "throwing-spear-release":{kind:"spear",hand:"right"},
    "throwing-weapon-release":{kind:"weapon",hand:"right"},
    "throwing-spear-release-mirrored":{kind:"spear",hand:"left"},
    "throwing-weapon-release-mirrored":{kind:"weapon",hand:"left"},
  };
  /** Floor target the throws aim at (metres ahead), or null for a free
   * throw at the weapon's preferred angle and mid-band speed (default). */
  let throwTargetMeters:number|null=(()=>{
    const v=Number(new URLSearchParams(location.search).get("throw-target"));
    return v>=2&&v<=40?v:null;
  })();
  /** Kevin mesh-local points the flight aims with: the javelin tip and the
   * middle of the axe's cutting edge (mesh +Y head, +Z edge). */
  const JAVELIN_TIP_MESH=new THREE.Vector3(0,1.136,0);
  const AXE_EDGE_MESH=new THREE.Vector3(0,.224,.175);
  /** How far the landed weapon sinks into the ground. */
  const JAVELIN_EMBED_METERS=.25,AXE_EMBED_METERS=.04;
  /** The javelin leaves the hand where its shaft is nearest its launch
   * direction, searched this far before and after Kevin's release marker
   * (the marker is the hand's peak speed, by which time the arm has begun
   * to follow through and the shaft has pitched down). */
  const JAVELIN_RELEASE_SEARCH_BEFORE=.15,JAVELIN_RELEASE_SEARCH_AFTER=.05;
  /** Each second away from the marker costs this many degrees of shaft
   * error, so the release stays near the hand's fastest moment. */
  const JAVELIN_RELEASE_DEGREES_PER_SECOND=60;
  const throwTarget=(()=>{
    const ring=new THREE.Mesh(new THREE.RingGeometry(.22,.3,40),
      new THREE.MeshBasicMaterial({color:0xd8492f,side:THREE.DoubleSide,transparent:true,opacity:.85}));
    ring.rotation.x=-Math.PI/2;ring.visible=false;ring.name="studio-throw-target";
    return ring;
  })();
  scene.add(throwTarget);
  type BuiltThrow={launch:ThrowLaunch;at:(t:number)=>THREE.Matrix4;
    /** Javelin: angle between the shaft and the launch direction (deg). */
    alignErrorDegrees:number};
  let throwFlight:(BuiltThrow&{clipId:string;releaseSeconds:number;markerSeconds:number})|undefined;
  let preparingThrow=false;
  /** The thrown weapon's world matrix `t` seconds after release. The javelin
   * points along its path from the release on; the axe spins end over end
   * so its edge leads into the target (or the ground on a free throw). */
  function buildThrowFlight(prop:StudioThrowHoldPreview,release:THREE.Matrix4,
    kind:ThrowHoldKind):BuiltThrow|undefined{
    const p0=new THREE.Vector3(),r0=new THREE.Quaternion(),scale=new THREE.Vector3();
    release.decompose(p0,r0,scale);
    const meshToWorld=r0.clone().multiply(prop.geometryRotation());
    const start:Vec3=[p0.x,p0.y,p0.z];
    const target:Vec3|undefined=throwTargetMeters===null?undefined:
      [p0.x,STUDIO_FLOOR_Y,throwTargetMeters];
    const options={forward:[0,1] as const,groundY:STUDIO_FLOOR_Y};
    const up=new THREE.Vector3(0,1,0);
    const dirOf=(v:Vec3)=>new THREE.Vector3(...v).normalize();
    if(kind==="spear"){
      const tip0=JAVELIN_TIP_MESH.clone().applyQuaternion(meshToWorld).normalize();
      const length=JAVELIN_TIP_MESH.length()-JAVELIN_EMBED_METERS;
      const launch=solveThrowLaunchForPoint(start,target,THROW_FLIGHT.javelin,l=>{
        const d=dirOf(throwFlightAt(l,l.flightSeconds).velocity).multiplyScalar(length);
        return [d.x,d.y,d.z];
      },options);
      if(!launch)return undefined;
      const along=(t:number)=>new THREE.Quaternion()
        .setFromUnitVectors(tip0,dirOf(throwFlightAt(launch,t).velocity)).multiply(r0);
      return {launch,alignErrorDegrees:THREE.MathUtils.radToDeg(tip0.angleTo(dirOf(launch.velocity))),
        at:t=>new THREE.Matrix4().compose(new THREE.Vector3(...throwFlightAt(launch,t).position),
          along(t),scale)};
    }
    // Axe: spin about the horizontal axis across the path (top goes forward).
    const edge0=AXE_EDGE_MESH.clone().applyQuaternion(meshToWorld);
    const spinFor=(l:ThrowLaunch)=>{
      const forward=new THREE.Vector3(l.velocity[0],0,l.velocity[2]).normalize();
      const axis=up.clone().cross(forward).normalize();
      const landing=dirOf(throwFlightAt(l,l.flightSeconds).velocity);
      const e=edge0.clone().addScaledVector(axis,-edge0.dot(axis)).normalize();
      const needed=Math.atan2(axis.dot(e.clone().cross(landing)),e.dot(landing));
      return {axis,landing,total:throwSpinRadians(needed,l.flightSeconds,
        THROW_FLIGHT.axe.spinRevPerSecond)};
    };
    const launch=solveThrowLaunchForPoint(start,target,THROW_FLIGHT.axe,l=>{
      const {axis,landing,total}=spinFor(l);
      const o=edge0.clone().applyAxisAngle(axis,total).addScaledVector(landing,-AXE_EMBED_METERS);
      return [o.x,o.y,o.z];
    },options);
    if(!launch)return undefined;
    const {axis,total}=spinFor(launch);
    return {launch,alignErrorDegrees:0,at:t=>{
      const f=throwFlightAt(launch,t);
      const s=Math.max(0,Math.min(1,t/launch.flightSeconds));
      const q=new THREE.Quaternion().setFromAxisAngle(axis,total*s).multiply(r0);
      return new THREE.Matrix4().compose(new THREE.Vector3(...f.position),q,scale);
    }};
  }
  /** For a throw clip: pose the body at the release once, take the weapon's
   * frame there and solve its flight. The axe leaves at Kevin's release
   * marker; the javelin at the nearby frame where its shaft is nearest the
   * launch direction, so it doesn't turn visibly as it leaves the hand.
   * Deterministic: seeking, stepping or looping evaluates the flight at
   * clip time. */
  function prepareThrowFlight(prop:StudioThrowHoldPreview,clipId:string,kind:ThrowHoldKind):void{
    throwFlight=undefined;throwTarget.visible=false;
    const state=animation?.state;
    const release=studioClipEvents(clipId).find(e=>e.kind==="release");
    if(!animation||!state||!release)return;
    const markerSeconds=release.at*state.durationSeconds;
    const candidates=kind==="spear"?Array.from({length:Math.round(
      (JAVELIN_RELEASE_SEARCH_BEFORE+JAVELIN_RELEASE_SEARCH_AFTER)*60)+1},(_,i)=>
      markerSeconds-JAVELIN_RELEASE_SEARCH_BEFORE+i/60)
      .filter(t=>t>=0&&t<=state.durationSeconds):[markerSeconds];
    const now=state.timeSeconds;
    let best:(BuiltThrow&{releaseSeconds:number;score:number})|undefined;
    preparingThrow=true;
    try{
      for(const t of candidates){
        animation.seek(t);
        prop.update();
        const built=buildThrowFlight(prop,prop.object.matrix.clone(),kind);
        const score=built&&built.alignErrorDegrees+
          JAVELIN_RELEASE_DEGREES_PER_SECOND*Math.abs(t-markerSeconds);
        if(built&&score!==undefined&&(!best||score<best.score))
          best={...built,releaseSeconds:t,score};
      }
    }finally{
      animation.seek(now);
      preparingThrow=false;
    }
    if(!best){console.warn("Throw target out of range",throwTargetMeters);return;}
    throwFlight={launch:best.launch,at:best.at,alignErrorDegrees:best.alignErrorDegrees,
      releaseSeconds:best.releaseSeconds,clipId,markerSeconds};
    if(throwTargetMeters!==null){
      throwTarget.position.set(best.launch.target[0],STUDIO_FLOOR_Y+.003,best.launch.target[2]);
      throwTarget.visible=true;
    }
    prop.update();
  }
  /** Flight override for the held weapon: from the release on, the weapon
   * is on its path (landed at the end); before it, in the hand. */
  function throwFlightMatrix():THREE.Matrix4|null{
    if(preparingThrow||!throwFlight||animationId!==throwFlight.clipId)return null;
    const state=animation?.state;
    if(!state)return null;
    const t=state.timeSeconds;
    // A flight longer than the rest of the clip carries on in real time
    // once playback reaches the end; a clip seeked to its end shows the
    // weapon landed.
    const ended=!state.loop&&t>=state.durationSeconds-1e-6;
    if(!ended)throwTail=undefined;
    else if(!throwTail&&throwWasPlaying)throwTail={startMs:performance.now()};
    throwWasPlaying=state.playing;
    if(t<throwFlight.releaseSeconds)return null;
    const flown=t-throwFlight.releaseSeconds;
    return throwFlight.at(!ended?flown:throwTail?
      flown+(performance.now()-throwTail.startMs)/1000*state.speed:throwFlight.launch.flightSeconds);
  }
  let throwTail:{startMs:number}|undefined;
  let throwWasPlaying=false;
  /** Carry hold for a held throwing weapon outside the throwing clips.
   * Javelin: the holding arm takes its ready-to-throw stance (shaft over the
   * shoulder, tip forward, as in a javelin approach run); following a
   * swinging hand it swept through the legs. Axe: the fingers close as in
   * its stance and the arm is held a little away from the body so the head
   * clears the thigh. */
  const CARRY_ABDUCTION_RADIANS=THREE.MathUtils.degToRad(12);
  let carryFingers:{hold:string;graph:AnatomicalGraphV1;ids:readonly string[];
    pose:readonly SampledJointV1[]}|undefined;
  /** Melee loadout: the weapon hand closes on the handle as its socket was
   * fitted (StudioMeleeGrip); a two-handed prop's other hand closes in the
   * grip solve as it takes hold. A shield hand keeps the clip's fingers. */
  function withMeleeGrip(samples:readonly SampledJointV1[]):readonly SampledJointV1[]{
    if(!meleeLoadout||meleeLoadout.weapon==="none"||!active||!meleeProp)return samples;
    // On the body (draw and sheathe clips) the hand doesn't hold it.
    if(meleeProp.phase.body)return samples;
    const fingers=meleeProp.mainFingers;
    return withHeldGrip(active.human.spike.graph,samples,fingers,fingers.map(f=>f.jointId));
  }
  /** Melee shield outside full-body clips: the shield arm in the C5 guard,
   * as Sword and shield holds it (a hanging arm swings it into the leg). */
  function withMeleeShieldArm(samples:readonly SampledJointV1[]):readonly SampledJointV1[]{
    if(!meleeShieldArm.length||!active)return samples;
    return withHeldGrip(active.human.spike.graph,samples,meleeShieldArm,meleeShieldArm.map(s=>s.jointId));
  }
  function withThrowingCarry(samples:readonly SampledJointV1[]):readonly SampledJointV1[]{
    if(!heldThrowing||!active||(animationId&&fullBodyAnimation&&THROW_CLIPS[animationId])||
      isAuthoredThrowingClip())return samples;
    const graph=active.human.spike.graph;
    const hand=heldThrowing.endsWith("left")?"left":"right";
    const hold=(heldThrowing.startsWith("javelin")?"throwing-spear-hold":"throwing-weapon-hold")+
      (hand==="left"?"-mirrored":"");
    const javelin=heldThrowing.startsWith("javelin");
    if(carryFingers?.hold!==hold||carryFingers.graph!==graph){
      const ids=javelin?canonicalBodyMask(graph,hand==="left"?"left-arm":"right-arm"):
        gripFingerJoints(graph,[hand]);
      const wanted=new Set(ids);
      carryFingers={hold,graph,ids,pose:createAnimationSampler(loadCombatHoldClip(hold,graph),graph)
        .sample(0).filter(j=>wanted.has(j.jointId))};
    }
    const gripped=withHeldGrip(graph,samples,carryFingers.pose,carryFingers.ids);
    const shoulder=graph.joints.find(j=>j.role==="shoulder_"+hand)?.id;
    if(javelin||!shoulder)return gripped;
    // The character faces +Z with its left at +X: about +Z a hanging arm
    // swings toward its left, so the right arm turns the other way.
    const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),
      hand==="right"?-CARRY_ABDUCTION_RADIANS:CARRY_ABDUCTION_RADIANS);
    return composeCanonicalPoseLayers(graph,gripped,[{mode:"additive",weight:1,joints:[shoulder],
      pose:[{jointId:shoulder,rotation:[q.x,q.y,q.z,q.w]}],priority:110}]);
  }
  /** What the free hand holds: a throw clip's weapon, an authored throwing
   * stance's prop, or the chosen held throwing weapon. */
  function throwingHeld():{kind:ThrowHoldKind;hand:"left"|"right";clip?:string}|undefined{
    const clip=animationId&&fullBodyAnimation?THROW_CLIPS[animationId]:undefined;
    if(clip)return {...clip,clip:animationId!};
    if(upperMode==="authored"&&privateUpperClipId){
      const props:Readonly<Record<string,ThrowHoldKind>>={
        "throwing-spear-hold":"spear",
        "throwing-ball-hold":"stone",
        "throwing-boomerang-hold":"boomerang",
        "throwing-weapon-hold":"weapon",
        "throwing-spear-hold-mirrored":"spear",
        "throwing-ball-hold-mirrored":"stone",
        "throwing-boomerang-hold-mirrored":"boomerang",
        "throwing-weapon-hold-mirrored":"weapon",
      };
      const kind=props[privateUpperClipId];
      if(kind){
        const hand=throwingHandAssignment&&getThrowingPrimaryHand(throwingHandAssignment);
        if(!hand)throw new Error("Throwing prop clip has no validated primary hand assignment.");
        return {kind,hand};
      }
    }
    if(heldThrowing)return {kind:heldThrowing.startsWith("javelin")?"spear":"weapon",
      hand:heldThrowing.endsWith("left")?"left":"right"};
    return undefined;
  }
  let combatFallbackLastFrame=false;
  let combatFallbackFrames=0;
  const reportGripFailure=(error?:unknown,
    attemptedRecipe:StudioRecipeV1=currentRecipe,
    result?:TwoHandIKResult|ArcheryPoseResult):void=>{
    if(isTwoHandEquipment(equipment)){
      onGripFailure?.(createStudioGripFailureReport(attemptedRecipe,pose,equipment,
        getBuildIdentity(),result&&"primaryErrorMeters" in result?result:undefined,error));
    }else if(isBowEquipment(equipment)){
      onGripFailure?.(createStudioBowFailureReport(attemptedRecipe,pose,equipment,
        getBuildIdentity(),archeryState,archeryDraw,bowProfile,
        result&&"bowSkinContact" in result?result:undefined,error));
    }
  };
  function emitAnimation():void {onAnimationState?.(animation?.state);}
  // C6.5 full-body clip state: the clip whose hip path offsets the rendered
  // character, and whether stance/C5 layers are suspended while it plays.
  /** `?trajectory-offset=off` keeps full-body clips at standing height (A/B review). */
  const STUDIO_TRAJECTORY_OFFSET_OFF=typeof location!=="undefined"&&
    new URLSearchParams(location.search).get("trajectory-offset")==="off";
  let trajectoryClip:AnimationClipV1|undefined;
  let fullBodyAnimation=false;
  /** Spine/neck bend sharing is for the three-bone-spine source only; the
   * Kevin rig maps its spine and chest one to one. */
  let fullBodyBendShare=false;
  let fullBodyGripFingers:readonly string[]=[];
  let lastTrajectoryOffset:readonly [number,number,number]=[0,0,0];
  let lastTrajectoryClamped=false;
  /** Moves the rendered character root. `updateMatrixWorld` (not
   * `updateWorldMatrix`) is required: only it refreshes the skinned mesh's
   * attached-mode bindMatrixInverse. A stale one made CPU skin reads (weapon
   * handle fitting, two-hand/shield/bow collision envelopes) see the body at
   * the previous clip's hip offset, so grips were fitted off the hand. */
  function placeCharacterRoot(offset:readonly [number,number,number]):void {
    const root=active?.human.spike.character.root;
    if(!root)return;
    root.position.set(...offset);
    root.updateMatrixWorld(true);
  }
  function clearTrajectory():void {
    trajectoryClip=undefined;fullBodyAnimation=false;fullBodyBendShare=false;
    lastTrajectoryOffset=[0,0,0];lastTrajectoryClamped=false;
    placeCharacterRoot([0,0,0]);
  }
  /** Moves only the rendered character; actor, combat and FK are untouched. */
  function applyTrajectoryOffset():void {
    if(!trajectoryClip||!active||STUDIO_TRAJECTORY_OFFSET_OFF)return;
    const result=studioTrajectoryOffset(trajectoryClip,animation?.state.timeSeconds??0,
      restHipHeightMeters(active.human.spike));
    lastTrajectoryOffset=result.offset;lastTrajectoryClamped=result.clamped;
    placeCharacterRoot(result.offset);
  }
  function stopAnimation():void {
    archeryFrame=false;
    if(!animation&&!animationId)return;
    clearTrajectory();
    animation?.dispose();animation=undefined;animationId=null;
    capturedUpper=[];
    resolveHeldFor(false);
    posePreview?.setGrip(equipment);
    posePreview?.setPose(pose);
    refreshSword();
    emitAnimation();
  }
  function enterAnimation(id:string):void {
    const source=STUDIO_ANIMATIONS.find(entry=>entry.id===id);
    if(!source)throw new Error("Unknown reference animation");
    if(!active||!posePreview)throw new Error("Character is not ready for animation");
    animation?.dispose();animation=undefined;
    clearTrajectory();
    resetLiveSolves();
    clearSword();
    // The same weapon choice is the melee pipeline in full-body clips and the
    // C5 grips elsewhere (StudioHeldResolution).
    resolveHeldFor(id!=="locomotion-preview"&&isFullBodyStudioAnimation(id));
    // Every upper body frame derives from the SAME calibrated C5 FK skeleton.
    // Resolve contact once on the actual morphed skin, then sample locomotion
    // from rest every frame. C5 contacts take priority over animated arms.
    if(upperMode==="off"){
      posePreview.setGrip("none");
      posePreview.setPose("neutral");
      capturedUpper=[];
    }else if(upperMode==="authored"){
      // Same calibrated character as locomotion and C5 contact constraints.
      posePreview.setGrip(equipment);
      posePreview.setPose("neutral");
      capturedUpper=equipment==="none"?[]:posePreview.captureUpperBodyPose();
    }else if(upperMode==="equipment"){
      posePreview.setGrip(equipment);
      posePreview.setPose("neutral");
      capturedUpper=equipment==="none"?[]:posePreview.captureUpperBodyPose();
    }else{
      capturedUpper=posePreview.prepareCastingOrThrowing(upperMode);
    }
    if(equipment!=="none"&&(upperMode==="equipment"||upperMode==="authored"))refreshSword();
    if(id==="locomotion-preview"){
      animation=new StudioLocomotionPlayback(active.human.spike.character,
        loadStudioLocomotionLibrary(active.human.spike.graph),
        samples=>applyAuthoritativeC5Contact(samples),
        posePreview.animationFrames);
      animation.setMovement(...currentMovementComponents());
    }else{
      const clip=loadBakedStudioAnimation(source.id,active.human.spike.graph);
      // Set before the playback samples frame 0 so its first pose is offset.
      fullBodyAnimation=isFullBodyStudioAnimation(source.id);
      fullBodyBendShare=fullBodyAnimation&&clip.source.creator==="quaternius";
      fullBodyGripFingers=fullBodyAnimation?gripFingerJoints(active.human.spike.graph,
        fullBodyGripHands(equipment)):[];
      trajectoryClip=hasStudioTrajectory(clip)?clip:undefined;
      animation=new StudioAnimationPlayback(active.human.spike.character,clip,
        samples=>applyAuthoritativeC5Contact(samples));
    }
    animationId=id;
    applyUpperBodyLayers();
    if(equipment==="none"&&(upperMode==="authored"||heldThrowing||meleeLoadout||
      THROW_CLIPS[id]||throwingProp))refreshSword();
    updateMarkers();emitAnimation();
  }
  /** Kevin-authored throwing clips own every sampled upper-body joint.
   * C5 contact solvers remain available to unrelated equipment previews only. */
  /** Base clips with no travel: an authored Kevin hold owns the whole body
   * (legs and stance included) instead of riding on the idle legs. */
  let lastFootGroundingShift=0;
  let lastFootGroundingClamped=false;
  function isStationaryAuthoredHold():boolean {
    return upperMode==="authored"&&privateUpperSampler!==undefined&&
      (animationId==="human-idle"||animationId==="human-kevin-idle");
  }
  function isAuthoredThrowingClip():boolean {
    return upperMode==="authored"&&privateUpperSampler!==undefined&&
      privateUpperClipId?.startsWith("throwing-")===true;
  }
  function applyAuthoritativeC5Contact(samples:readonly SampledJointV1[]):void {
    if(posingFrame){applyFrame(samples);return;}
    posingFrame=true;
    try{applyFrame(samples);}finally{posingFrame=false;}
  }
  function applyFrame(samples:readonly SampledJointV1[]):void {
    if(!posePreview||!active)return;
    if(fullBodyAnimation){
      // The clip owns every joint except the fingers holding a prop, which
      // keep the grip the prop was fitted to; only its hip path moves the body.
      // The chest's bend is shared with the lower spine (StudioSpineShare).
      applyTrajectoryOffset();
      const graph=active.human.spike.graph,frames=posePreview.animationFrames;
      const restOf=(id:string)=>frames.get(id)?.rest;
      const state=animation?.state;
      const time=state?.timeSeconds??0;
      if(meleeProp){
        const holder=meleeProp.rest&&!fittingHolder?studioClipHolder(animationId):undefined;
        // Clearance turn about the grip into and out of the holder (draw and
        // sheathe; other clips turn the wrist instead, below).
        const turn=!fittingHolder&&holderTrack.length?sampleClearance(holderTrack,time):undefined;
        meleeProp.phase=holder&&state?{...holderPhase(holder,time,state.durationSeconds),
          grab:holderGrab(holder,time,state.durationSeconds),turn}:{body:false,correction:0,turn};
      }
      const spread=withMeleeGrip(withThrowingCarry(fullBodyBendShare?shareNeckBend(graph,restOf,
        shareSpineBend(graph,restOf,samples,STUDIO_SPINE_SHARE_VALUE),STUDIO_NECK_SHARE_VALUE):samples));
      const c5Held=sword||shield||throwingProp?
        withHeldGrip(graph,spread,capturedUpper,
          [...fullBodyGripFingers,...strappedShieldWristLock()]):spread;
      // Melee loadout shield: the shield hand as Sword and shield holds it,
      // and the arm turned at the shoulder where the clip takes the shield
      // into the body (the fitted shield track).
      let held=meleeShieldGrip.length?withHeldGrip(graph,c5Held,meleeShieldGrip,
        meleeShieldGrip.map(s=>s.jointId)):c5Held;
      if(meleeProp&&wristTrack.length&&!fittingHolder)
        held=withJointTurn(held,"wrist_"+meleeProp.hand,sampleClearance(wristTrack,time));
      posePreview.applyAnimationSamples(held);
      if(meleeProp){
        meleeProp.sourceGrip=studioClipSourceGrip(animationId);
        // The main fist holds the weapon where the holder shift and the
        // clearance turn put it (the arm moves, not the weapon off the fist).
        // Fits pose the clip's own fist (no follow).
        if(fittingHolder)meleeProp.unfollow();
        else{
          const followed=meleeProp.follow(held);
          if(followed){posePreview.applyAnimationSamples(followed);held=followed;}
        }
        // Grip solver: the other fist onto a two-handed handle (C6.6).
        const solved=meleeProp.solve(held);
        if(solved)posePreview.applyAnimationSamples(solved);
      }
      // The shield arm turned at the shoulder where the clip takes the
      // shield into the body (fitted track), after the pose and its
      // correctives are set: only the arm and the shield move.
      if(meleeShieldGrip.length&&shieldTrack.length&&!fittingShield)
        turnShieldArm(sampleClearance(shieldTrack,time));
      // The feint returns into a knee-bent stance its hip path doesn't know
      // about: ground the feet by the return progress (mesh-local, so the
      // hip offset applied above doesn't affect the measurement).
      const grounding=studioGroundingWeight(animationId,animation?.state.timeSeconds??0);
      if(grounding>0&&!STUDIO_TRAJECTORY_OFFSET_OFF){
        const shift=footGroundingShiftMeters(active.human.spike)*grounding;
        lastTrajectoryOffset=[lastTrajectoryOffset[0],lastTrajectoryOffset[1]-shift,lastTrajectoryOffset[2]];
        placeCharacterRoot(lastTrajectoryOffset);
      }
      bodyAwareBlade();
      fullBodyBow();
      lastFootGroundingShift=0;lastFootGroundingClamped=false;
      combatFallbackLastFrame=false;
      sword?.update();bowGear?.update();shield?.update();throwingProp?.update();meleeProp?.update();
      return;
    }
    // Kevin's upper-body locals are relative to Kevin's own pelvis. On a
    // stationary base Kevin owns the whole body, pelvis included. Over
    // locomotion the gait keeps its pelvis (it parents the legs and travel
    // direction) and Kevin's pelvis turn/tilt is folded into the lower spine.
    const poseSamples=!(upperMode==="authored"&&privateUpperSampler)?withMeleeShieldArm(withMeleeGrip(withThrowingCarry(samples))):
      isStationaryAuthoredHold()
        ?withStudioVisualRootPose(active.human.spike.graph,samples,
          privateUpperVisualRootPose)
        :compensateUpperBodyForBasePelvis(active.human.spike.graph,
          posePreview.animationFrames,samples,privateUpperVisualRootPose,
          isAuthoredThrowingClip()?1:visibleUpperWeight);
    posePreview.applyAnimationSamples(poseSamples);
    // The pose actually shown after foot grounding. A C5 fallback below must
    // start from this, or it lifts the feet off the floor for that frame.
    let shownSamples=poseSamples;
    lastFootGroundingShift=0;
    lastFootGroundingClamped=false;
    if(isStationaryAuthoredHold()){
      // Kevin's legs bend into the stance; keep the lowest foot on the floor.
      // Use whatever room the canonical visual-root bound leaves after
      // Kevin's own pelvis offset, and report when that bound limits it.
      const graph=active.human.spike.graph;
      const rootId=graph.joints.find(j=>j.parentId===null)?.id;
      const baseY=poseSamples.find(j=>j.jointId===rootId)?.translation?.[1]??0;
      const wanted=footGroundingShiftMeters(active.human.spike);
      const limit=STUDIO_VISUAL_ROOT_BOUND_METERS-1e-4;
      const shift=Math.max(baseY-limit,Math.min(baseY+limit,wanted));
      lastFootGroundingClamped=Math.abs(shift-wanted)>1e-4;
      if(Math.abs(shift)>1e-4){
        try{
          shownSamples=withStudioVisualRootOffset(graph,poseSamples,[0,-shift,0]);
          posePreview.applyAnimationSamples(shownSamples);
          lastFootGroundingShift=shift;
        }catch{posePreview.applyAnimationSamples(poseSamples);}
      }
    }
    combatFallbackLastFrame=false;
    if(isAuthoredThrowingClip()){
      // The weapon is a read-only child of the animated wrist. Updating it
      // cannot write back to the wrist, palm, fingers, or authored clip.
      throwingProp?.update();meleeProp?.update();
      return;
    }
    // A held throwing weapon rides the wrist whatever plays underneath.
    throwingProp?.update();meleeProp?.update();
    if(upperMode!=="authored"||!privateUpperSampler||
      equipment==="none"||capturedUpper.length===0)return;
    let fallback=false;
    if(isTwoHandEquipment(equipment)){
      if(sword instanceof StudioTwoHandPreview)
        fallback=!sword.trySourceAuthoredContact();
      else fallback=true;
    }else if(isBowEquipment(equipment)){
      if(sword instanceof StudioBowPreview){
        const gap=sword.authoredNockGapMeters();
        fallback=!Number.isFinite(gap)||gap>.008;
      }else fallback=true;
    }
    if(!fallback)return;
    combatFallbackLastFrame=true;
    combatFallbackFrames++;
    const arms=canonicalBodyMask(active.human.spike.graph,"both-arms");
    const corrected=composeCanonicalPoseLayers(active.human.spike.graph,
      shownSamples,[{mode:"override",priority:100,weight:1,joints:arms,
        pose:capturedUpper.filter(j=>arms.includes(j.jointId))}]);
    posePreview.applyAnimationSamples(corrected);
    if(sword instanceof StudioTwoHandPreview)sword.useC5Fallback();
  }
  function applyUpperBodyLayers():void{
    if(!animation)return;
    const graph=active?.human.spike.graph;
    if(!graph)return;
    const enabled=upperMode!=="off"&&capturedUpper.length>0;
    const layers:CanonicalPoseLayerV1[]=[];
    if(fullBodyAnimation){
      // No stance or C5 arm override on a full-body action clip.
    }else if(upperMode==="authored"&&privateUpperSampler){
      const mask=canonicalBodyMask(graph,
        isStationaryAuthoredHold()?"full-body":"upper-body");
      let source=privateUpperSampler.sample(
        Math.max(0,Math.min(privateUpperDuration,privateUpperSeconds)));
      if(upperClipTransition&&!isAuthoredThrowingClip()){
        const progress=Math.min(1,Math.max(0,
          stanceTransitionMs<=0?1:
          (performance.now()-upperClipTransition.startedMs)/stanceTransitionMs));
        const eased=progress*progress*(3-2*progress);
        source=blendStudioVisualRootPose(graph,upperClipTransition.from,
          source,eased);
        if(progress===1)upperClipTransition=undefined;
      }
      const rootId=graph.joints.find(j=>j.parentId===null)?.id;
      privateUpperVisualRootPose=rootId?source.find(j=>j.jointId===rootId):undefined;
      layers.push({mode:"override",priority:10,weight:isAuthoredThrowingClip()?1:visibleUpperWeight,
        joints:mask,pose:source.filter(p=>mask.includes(p.jointId))});
      if(!isAuthoredThrowingClip()&&equipment!=="none"&&capturedUpper.length){
        // The Kevin shoulder/elbow/forearm stays the primary authored source.
        // Contact-bearing wrist, palm and digits retain their C5 calibration.
        // A measurable failed multi-hand/bow contact invokes C5 whole-arm
        // fallback only for that frame in applyAuthoritativeC5Contact().
        const contact=graph.joints.filter(j=>
          // Two-hand Kevin authored wrists carry the grip-axis orientation.
          // Forcing C5's unrelated procedural wrist pose on those authored
          // shoulders/elbows creates a false antiparallel contact rejection.
          (!isTwoHandEquipment(equipment)&&/^wrist_(left|right)$/.test(j.role))||
          j.role.startsWith("finger_")||j.role.startsWith("palm_")).map(j=>j.id);
        layers.push({mode:"override",priority:30,weight:1,joints:contact,
          pose:capturedUpper.filter(p=>contact.includes(p.jointId))});
        if(isSwordShieldEquipment(equipment)){
          // Kevin 1H authentic source provides the sword hand's artistic
          // motion, not a separately authored shield guard. Keep that
          // primary shoulder/elbow untouched while C5 positions ONLY the
          // offhand's full calibrated guard behind its actual forearm shield.
          // Without this distinct offhand layer the shield could dangle
          // with the unarmed Kevin free arm despite valid grip sockets.
          const shieldArm=canonicalBodyMask(graph,
            equipment==="sword-shield-right"?"left-arm":"right-arm");
          layers.push({mode:"override",priority:35,weight:1,
            joints:shieldArm,
            pose:capturedUpper.filter(p=>shieldArm.includes(p.jointId))});
        }
        if(isBowEquipment(equipment)){
          const gaze=canonicalBodyMask(graph,"neck-head");
          layers.push({mode:"override",priority:40,weight:1,joints:gaze,
            pose:capturedUpper.filter(p=>gaze.includes(p.jointId))});
        }
      }
    }else if(enabled){
      privateUpperVisualRootPose=undefined;
      if(upperMode==="equipment"&&equipment!=="none"){
        const torso=canonicalBodyMask(graph,"torso");
        const arms=canonicalBodyMask(graph,"both-arms");
        // All C5 contact-bearing arm joints remain authoritative at full weight
        // regardless of torso blend; partial arm blending would detach grips.
        layers.push({mode:"override",weight:visibleUpperWeight,priority:10,joints:torso,
          pose:capturedUpper.filter(p=>torso.includes(p.jointId))});
        layers.push({mode:"override",weight:1,priority:20,joints:arms,
          pose:capturedUpper.filter(p=>arms.includes(p.jointId))});
        // The C5 bow solver counter-rotates neck/head against its aiming
        // torso. Preserve that authored gaze along with its two grips.
        if(isBowEquipment(equipment)){
          const gaze=canonicalBodyMask(graph,"neck-head");
          layers.push({mode:"override",weight:1,priority:30,joints:gaze,
            pose:capturedUpper.filter(p=>gaze.includes(p.jointId))});
        }
      }else{
        const mask=canonicalBodyMask(graph,"upper-body");
        layers.push({mode:"override",weight:visibleUpperWeight,priority:10,joints:mask,
          pose:capturedUpper});
      }
    }
    animation.setPoseLayers(layers);
    sword?.update();bowGear?.update();shield?.update();throwingProp?.update();meleeProp?.update();
  }
  /** Rebuild from the current source-owned C5 pose; never keep a previously
   * corrected rendering pose or drop the user's animation clock on edit. */
  function rebuildActiveAnimation():boolean {
    const selected=animationId;
    if(!selected)return false;
    const state=animation?.state;
    enterAnimation(selected);
    if(state){
      animation?.setSpeed(state.speed);
      animation?.setLoop(state.loop);
      animation?.seek(state.timeSeconds);
      animation?.setPlaying(state.playing);
    }
    emitAnimation();
    return true;
  }
  function setUpperBodyMode(mode:StudioUpperBodyMode):void {
    if(!["off","equipment","authored","cast-one","cast-two","throw-stone","throw-spear"].includes(mode))
      throw new Error("Unknown Studio upper-body mode");
    if(!["equipment","off","authored"].includes(mode)&&equipment!=="none")
      throw new Error("Remove equipped weapon before choosing free-hand preparation");
    if(mode==="authored"&&!privateUpperSampler)
      throw new Error("Select a bundled combat animation first");
    const previous=upperMode;
    upperMode=mode;
    try{rebuildActiveAnimation();}
    catch(error){upperMode=previous;throw error;}
  }
  function setStanceTransitionSeconds(seconds:number):void {
    if(!Number.isFinite(seconds)||seconds<0||seconds>2)
      throw new Error("Stance transition must be 0-2 seconds");
    stanceTransitionMs=seconds*1000;
  }
  function setPrivateUpperClip(requested:string|null):void {
    // Accept product IDs (throw.spear.ready) as well as baked asset IDs.
    const id=requested===null?null:assetIdFor(requested);
    if(id===null){
      privateUpperClipId=null;privateUpperSampler=undefined;
      throwingHandAssignment=undefined;
      upperClipTransition=undefined;
      privateUpperSeconds=0;lastPrivateFrameMs=undefined;
      privateUpperVisualRootPose=undefined;
      if(upperMode==="authored")setUpperBodyMode("equipment");
      if(equipment==="none")refreshSword();
      return;
    }
    const preset=availableCombatHoldPresets.find(p=>p[0]===id);
    if(!preset||!active)throw new Error("Bundled combat animation is unavailable");
    if(privateUpperClipId===id&&privateUpperSampler){
      // Equipment changes can deliberately select the contact-safe C5 mode
      // without replacing the retained Kevin sampler. Restore the authored
      // layer in-place: rebuilding the base animation here needlessly resets
      // its clock and can re-enter unrelated equipment/pose setup.
      const previousMode=upperMode;
      upperMode="authored";
      try{applyUpperBodyLayers();}
      catch(error){upperMode=previousMode;throw error;}
      if(equipment==="none")refreshSword();
      throwingProp?.update();meleeProp?.update();
      return;
    }
    const previous=privateUpperSampler?.sample(Math.max(0,
      Math.min(privateUpperDuration,privateUpperSeconds)));
    const clip=loadCombatHoldClip(id,active.human.spike.graph);
    const handAssignment=id.startsWith("throwing-")?
      getThrowingHandAssignment(id):undefined;
    if(handAssignment?.kind==="two-handed")
      throw new Error("Two-handed throwing props require validated dual-socket calibration.");
    privateUpperClipId=id;
    throwingHandAssignment=handAssignment;
    privateUpperSampler=createAnimationSampler(clip,active.human.spike.graph);
    upperClipTransition=handAssignment?undefined:(previous?{from:previous,startedMs:performance.now()}:undefined);
    privateUpperDuration=clip.durationSeconds;
    privateUpperSeconds=0;
    lastPrivateFrameMs=undefined;
    // Install the Kevin source as a presentation layer on the existing
    // playback instance. Do not call setUpperBodyMode(): that rebuilds the
    // base clip and resets playback while this sampler is being switched.
    const previousMode=upperMode;
    upperMode="authored";
    try{applyUpperBodyLayers();}
    catch(error){upperMode=previousMode;throw error;}
    if(sword instanceof StudioTwoHandPreview&&posePreview&&active&&capturedUpper.length){
      // The C5 reference weapon was built before Kevin was sampled. Calibrate
      // the ONE physical weapon once using current Kevin shoulders/elbows and
      // the same distal C5 contact rotations the live layer will apply.
      // A subsequent authored frame is not allowed to move the shaft to fit.
      const graph=active.human.spike.graph;
      const source=privateUpperSampler.sample(0);
      const distal=graph.joints.filter(j=>
        (!isTwoHandEquipment(equipment)&&/^wrist_(left|right)$/.test(j.role))||
        j.role.startsWith("finger_")||j.role.startsWith("palm_"))
        .map(j=>j.id);
      const calibrated=composeCanonicalPoseLayers(graph,source,[{
        mode:"override",priority:30,weight:1,joints:distal,
        pose:capturedUpper.filter(j=>distal.includes(j.jointId)),
      }]);
      posePreview.applyAnimationSamples(calibrated);
      sword.calibrateSourceAuthoredContact();
      applyUpperBodyLayers();
    }
    if(equipment==="none")refreshSword();
    throwingProp?.update();meleeProp?.update();
  }
  function setUpperBodyWeight(weight:number):void {
    if(!Number.isFinite(weight)||weight<0||weight>1)
      throw new Error("Invalid upper-body layer weight");
    upperWeight=weight;
    upperFade={startMs:performance.now(),from:visibleUpperWeight,to:weight};
    if(!animation){visibleUpperWeight=weight;upperFade=undefined;}
    applyUpperBodyLayers();
  }
  function selectAnimation(id:string|null):void {
    if(id===null){stopAnimation();return;}
    const resolved=resolveStudioAnimationId(id);
    if(animationId===resolved&&!archeryFrame)return;
    archeryFrame=false;
    enterAnimation(resolved);
  }
  function playAnimation(playing:boolean):void{animation?.setPlaying(playing);emitAnimation();}
  function seekAnimation(seconds:number):void{
    resetLiveSolves();
    animation?.seek(seconds);
    if(privateUpperSampler){
      privateUpperSeconds=Math.max(0,Math.min(privateUpperDuration,seconds));
      upperClipTransition=undefined;
      lastPrivateFrameMs=undefined;applyUpperBodyLayers();
    }
    updateMarkers();emitAnimation();
  }
  function setAnimationSpeed(speed:number):void{animation?.setSpeed(speed);emitAnimation();}
  function setAnimationLoop(loop:boolean):void{animation?.setLoop(loop);emitAnimation();}
  function setMovementPreviewDirection(direction:TravelDirection|"turn-left"|"turn-right"):void{
    const valid=["forward","forward-right","right","backward-right",
      "backward","backward-left","left","forward-left","turn-left","turn-right"];
    if(!valid.includes(direction))throw Error("Unsupported movement preview direction");
    // Validate against available authored gait coverage before updating preview selection.
    // Unsupported backward sprint is rejected; no fake reversed forward clip.
    const previous=previewMovementDirection;
    previewMovementDirection=direction;
    try{
      if(animation instanceof StudioLocomotionPlayback)
        animation.setMovement(...currentMovementComponents());
    }catch(error){
      previewMovementDirection=previous;
      throw error;
    }
    updateMarkers();emitAnimation();
  }
  function setMovementPreviewSpeed(speed:number):void{
    if(!Number.isFinite(speed)||speed<0||speed>1)throw Error("Invalid movement preview speed");
    const previous=previewMovementSpeed;
    previewMovementSpeed=speed;
    try{
      if(animation instanceof StudioLocomotionPlayback)
        animation.setMovement(...currentMovementComponents());
    }catch(error){
      previewMovementSpeed=previous;
      throw error;
    }
    updateMarkers();emitAnimation();
  }
  function stepAnimation(direction:-1|1):void{
    resetLiveSolves();
    animation?.step(direction);
    if(privateUpperSampler&&animation){
      privateUpperSeconds=Math.max(0,Math.min(privateUpperDuration,animation.state.timeSeconds));
      upperClipTransition=undefined;
      lastPrivateFrameMs=undefined;applyUpperBodyLayers();
    }
    updateMarkers();emitAnimation();
  }
  function resetAnimation():void{
    resetLiveSolves();
    animation?.reset();privateUpperSeconds=0;lastPrivateFrameMs=undefined;
    upperClipTransition=undefined;
    applyUpperBodyLayers();updateMarkers();emitAnimation();
  }
  function clearSword():void{
    lastHolderFit=null;holderTrack=[];meleeShieldGrip=[];meleeShieldArm=[];
    shieldTrack=[];lastShieldFit=null;lastWeaponFit=null;wristTrack=[];fitJobs=[];
    sword?.dispose();sword=undefined;
    bowGear?.dispose();bowGear=undefined;
    shield?.dispose();shield=undefined;
    throwingProp?.dispose();throwingProp=undefined;
    meleeProp?.dispose();meleeProp=undefined;
  }
  /** Held props rebuilt, then the shown frame posed again so its grip,
   * bow, throw and clearance solves run with the new props. Without this a
   * paused clip kept a frame sampled before its props existed (C6.6). */
  function refreshSword():void{
    buildHeldProps();
    if(animation&&!posingFrame){
      posingFrame=true;
      try{fitClipSolves();animation.seek(animation.state.timeSeconds);}finally{posingFrame=false;}
    }
  }
  /**
   * Draw and sheathe clips (C6.6 batch 4): where the weapon rests on the
   * body. Poses the clip at its swap marker (the hand is at the holder) and
   * reads the weapon there in the holder bone's frame, then fits it clear of
   * the body over the frames it rests there (StudioMeleeHolder). Once per
   * clip and weapon; the caller poses the shown frame again afterwards.
   */
  /** Per clip, once (cached): the holder (draw and sheathe), the weapon's
   * clearance in the hand (other full-body clips) and the shield arm's. */
  function fitClipSolves():void{
    meleeProp?.unfollow();
    if(studioClipHolder(animationId))fitHolder();
    else fitWeaponClearance();
    fitShieldClearance();
  }
  /** Shape key for per-body caches (morph edits bump the position version). */
  function bodyShapeKey():number{
    return (active!.human.mesh.geometry.getAttribute("position") as THREE.BufferAttribute).version;
  }
  function wristAt(side:"right"|"left"):THREE.Vector3{
    const spike=active!.human.spike;
    const j=spike.graph.joints.find(x=>x.role==="wrist_"+side);
    return spike.bones.get(j!.id)!.getWorldPosition(new THREE.Vector3());
  }
  /**
   * Full-body clips other than draw and sheathe (batch 4c): the clip's hand
   * moves a weapon made for another rig, so it can pass into the body. A
   * turn of the weapon wrist is fitted across the clip (StudioMeleeHolder
   * fitClearanceTrack, keys every 1/30 s, checked at 1/60 s): the fist
   * turns with the handle in it and the arm stays as the clip moves it.
   */
  const WEAPON_KEY_SECONDS=1/30;
  /** A weapon held into the body (arms folded, hand on the hip) may need to
   * turn well over the draw and sheathe limit to point clear. */
  const WEAPON_MAX_TURN=THREE.MathUtils.degToRad(90);
/** Weapon kept this far off the skin at the keys (the motion between keys
 * is fast in attacks). */
const WEAPON_MARGIN=.015;
  function fitWeaponClearance():void{
    if(!meleeProp||!animation||!active||!fullBodyAnimation)return;
    const duration=animation.state.durationSeconds;
    const key=[animationId,meleeProp.spec.id,meleeProp.hand,meleeLoadout?.shield??"",bodyShapeKey()].join("|");
    const known=weaponFits.get(key);
    if(known){wristTrack=known.track;lastWeaponFit=known.report;return;}
    const spike=active.human.spike;
    const prop=meleeProp,clip=animation;
    const wristJoint=spike.graph.joints.find(j=>j.role==="wrist_"+prop.hand);
    const wristBone=wristJoint&&spike.bones.get(wristJoint.id);
    if(!wristBone)return;
    const local=objectSamplePoints(createMeleePropMeshFor(prop),72);
    const other=prop.hand==="right"?"left":"right";
    const n=Math.max(1,Math.ceil(duration/WEAPON_KEY_SECONDS));
    const times=Array.from({length:n+1},(_,i)=>duration*i/n);
    const report={before:0,after:0};
    fitJobs.push({steps:fitClearanceSteps(local,times,t=>{
      // The clip's own wrist: no fitted turn, no follow solve.
      fittingHolder=true;
      try{clip.seek(t);}finally{fittingHolder=false;}
      wristBone.updateWorldMatrix(true,false);
      const pose=wristBone.matrixWorld.clone();
      // The weapon's points this frame in the wrist's frame (it turns
      // with the wrist); the fist's own grip left out about the wrist.
      const toWrist=pose.clone().invert().multiply(prop.object.matrix);
      return {t,pose,skin:bodySkin(active!),margin:WEAPON_MARGIN,hands:[wristAt(other),wristAt(prop.hand)],
        points:local.map(p=>p.clone().applyMatrix4(toWrist))};
    },undefined,{fitFirst:true,checks:1,contactChecks:3,levels:5,maxTurn:WEAPON_MAX_TURN,report}),
    done:track=>{
      // A clip that never turns the weapon keeps no track.
      wristTrack=track.some(k=>Math.abs(k.turn.w)<.99999)?track:[];
      lastWeaponFit={depthBeforeMeters:report.before,depthAfterMeters:report.after};
      weaponFits.set(key,{track:wristTrack,report:lastWeaponFit});
    }});
  }
  /**
   * The melee shield in full-body clips (batch 4c): the clip's arm was not
   * animated for this shield, so it can take it into the hip, thigh or
   * chest. A turn of the shield arm at the shoulder is fitted across the
   * clip so the board, rim and straps keep SKIN_MARGIN off the body (the
   * shield arm itself left out of the skin: the shield is strapped to it).
   */
  function fitShieldClearance():void{
    const side=meleeShieldSide();
    if(!side||!shield||!animation||!active||!fullBodyAnimation)return;
    const spike=active.human.spike;
    const joint=spike.graph.joints.find(j=>j.role==="shoulder_"+side);
    const shoulder=joint&&spike.bones.get(joint.id);
    if(!shoulder)return;
    const duration=animation.state.durationSeconds;
    const key=[animationId,meleeLoadout!.shield,side,meleeProp?.spec.id??"",bodyShapeKey()].join("|");
    const known=shieldFits.get(key);
    if(known){shieldTrack=known.track;lastShieldFit=known.report;return;}
    const board=shield,clip=animation;
    const local=objectSamplePoints(board.object,96);
    const n=Math.max(1,Math.ceil(duration/WEAPON_KEY_SECONDS));
    const times=Array.from({length:n+1},(_,i)=>duration*i/n);
    const report={before:0,after:0};
    fitJobs.push({steps:fitClearanceSteps(local,times,t=>{
      // The weapon arm as it plays (its fit and follow solve on): the
      // shield is kept off that arm as it is shown; no shield turn yet.
      fittingShield=true;
      try{clip.seek(t);}finally{fittingShield=false;}
      board.update();
      board.object.updateMatrixWorld(true);
      shoulder.updateWorldMatrix(true,false);
      const pose=shoulder.matrixWorld.clone();
      // The shield's points this frame, in the shoulder's frame; its own
      // hand turns with it (the points near the fist are its grip).
      const toShoulder=pose.clone().invert().multiply(board.object.matrixWorld);
      const inv=pose.clone().invert();
      return {t,pose,skin:bodySkin(active!,{excludeArm:side}),margin:WEAPON_MARGIN,hands:[],
        turningHands:[wristAt(side).applyMatrix4(inv)],points:local.map(p=>p.clone().applyMatrix4(toShoulder))};
    },undefined,{fitFirst:true,checks:1,contactChecks:3,levels:5,report}),
    done:track=>{
      shieldTrack=track.some(k=>Math.abs(k.turn.w)<.99999)?track:[];
      lastShieldFit={depthBeforeMeters:report.before,depthAfterMeters:report.after};
      shieldFits.set(key,{track:shieldTrack,report:lastShieldFit});
    }});
  }
  function fitHolder():void{
    const info=studioClipHolder(animationId);
    if(!info||!meleeProp||!animation||!active||!fullBodyAnimation)return;
    const spike=active.human.spike;
    const role=info.bone;
    const joint=spike.graph.joints.find(j=>j.role===role);
    const bone=joint&&spike.bones.get(joint.id);
    if(!bone)throw new Error("Missing holder bone "+role);
    const wrist=(side:"right"|"left")=>{
      const j=spike.graph.joints.find(x=>x.role==="wrist_"+side);
      return spike.bones.get(j!.id)!.getWorldPosition(new THREE.Vector3());
    };
    const duration=animation.state.durationSeconds;
    const mesh=createMeleeHolderMesh(meleeProp.spec.id);
    mesh.matrixAutoUpdate=false;
    // Once per clip, weapon, hand and body shape.
    const shape=(active.human.mesh.geometry.getAttribute("position") as THREE.BufferAttribute).version;
    const key=[animationId,meleeProp.spec.id,meleeProp.hand,shape].join("|");
    const known=holderFits.get(key);
    if(known){
      scene.add(mesh);
      meleeProp.rest={bone,local:known.local,mesh,correction:known.correction};
      holderTrack=known.track;
      lastHolderFit=known.report;
      return;
    }
    fittingHolder=true;
    try{
      animation.seek(info.swapAt*duration);
      const start=bone.matrixWorld.clone().invert().multiply(meleeProp.object.matrix);
      // Scored on resting frames and on the hand's turn into the holder.
      const frames:HolderFrame[]=holderFitTimes(info,duration).map(({t,phase})=>{
        animation!.seek(t);
        return {bone:bone.matrixWorld.clone(),skin:bodySkin(active!),hands:[wrist("right"),wrist("left")],
          hand:phase.body?undefined:{pose:meleeProp!.object.matrix.clone(),correction:phase.correction},
          back:new THREE.Vector3(0,0,-1).applyQuaternion(spike.character.root.getWorldQuaternion(new THREE.Quaternion()))};
      });
      const fit=fitMeleeHolder(start,holderSamplePoints(createMeleePropMeshFor(meleeProp),mesh),frames,
        {mode:role==="chest"?"back":"hip",sheath:holderIsSheath(meleeProp.spec.id)});
      const correction=start.clone().invert().multiply(fit.local);
      // Clearance in the hand: from the swap outward, the weapon as the
      // hand holds it (with its turn into the holder), cleared by a turn
      // about the grip where the clip's hand takes it into the body.
      const points=holderSamplePoints(createMeleePropMeshFor(meleeProp),mesh);
      const track=fitClearanceTrack(points.weapon,clearanceKeyTimes(info,duration),t=>{
        animation!.seek(t);
        const k=holderPhase(info,t,duration).correction;
        return {t,pose:meleeProp!.object.matrix.clone().multiply(correctionShift(correction,k)),
          skin:bodySkin(active!),hands:[wrist("right"),wrist("left")]};
      },correctionTurn(correction));
      scene.add(mesh);
      meleeProp.rest={bone,local:fit.local,mesh,correction};
      holderTrack=track;
      lastHolderFit={depthBeforeMeters:fit.depthBefore,depthAfterMeters:fit.depthAfter};
      holderFits.set(key,{local:fit.local,correction,track,report:lastHolderFit});
    }finally{fittingHolder=false;}
  }
  /** The weapon's own mesh in its frame (sample points for the holder fit). */
  function createMeleePropMeshFor(prop:StudioMeleePropPreview):THREE.Object3D{
    const copy=prop.object.clone();copy.matrix.identity();copy.matrixAutoUpdate=false;
    return copy;
  }
  function buildHeldProps():void{
    clearSword();
    if(equipment==="none"){
      throwFlight=undefined;throwTarget.visible=false;
      if(active){
        try{
          if(meleeLoadout){
            const offHand=meleeLoadout.hand==="right"?"left":"right";
            if(meleeLoadout.weapon!=="none"){
              if(!posePreview)throw new Error("Pose preview missing for the melee grip");
              meleeProp=new StudioMeleePropPreview(active,meleeLoadout.weapon,meleeLoadout.hand,
                posePreview.animationFrames,{twoHands:meleeLoadout.shield==="none"});
              scene.add(meleeProp.object);
            }
            if(meleeLoadout.shield!=="none"){
              // Same as Sword and shield: fitted in the C5 shield guard pose,
              // with the shield hand's wrist, palm and fingers kept as that
              // pose holds them in every clip (the shield is strapped on).
              if(!posePreview)throw new Error("Pose preview missing for the shield");
              const guardGrip=offHand==="left"?"sword-shield-right":"sword-shield-left";
              posePreview.setGrip(guardGrip);
              posePreview.setPose("neutral");
              try{
                if(meleeLoadout.shield==="heater"&&!posePreview.shieldPoseResult?.reachable)
                  throw new Error("Shield arm cannot safely reach its guard");
                const graph=active.human.spike.graph;
                const kept=new Set(graph.joints.filter(j=>j.id.includes("arm["+offHand+",0]")&&
                  (j.role.startsWith("finger_")||j.role==="wrist_"+offHand||j.role==="palm_"+offHand)).map(j=>j.id));
                const guard=posePreview.captureUpperBodyPose();
                meleeShieldGrip=guard.filter(s=>kept.has(s.jointId));
                // Outside full-body clips the shield arm holds the guard, as
                // Sword and shield does (a hanging arm swings it into the leg).
                const arm=new Set(canonicalBodyMask(graph,offHand==="left"?"left-arm":"right-arm"));
                meleeShieldArm=fullBodyAnimation?[]:guard.filter(s=>arm.has(s.jointId));
                shield=meleeLoadout.shield==="round"?new StudioRoundShieldPreview(active,offHand):
                  new StudioShieldPreview(active,offHand);
                scene.add(shield.object);
              }finally{
                // A static pose keeps the guard (arms as Sword and shield
                // holds them, the weapon in the main fist); clips pose their
                // own arms from neutral.
                const still=!animation;
                posePreview.setGrip(still?guardGrip:"none");
                posePreview.setPose(still?pose:"neutral");
              }
              if(!animation){meleeProp?.update();shield?.update();}
            }
          }
          const held=throwingHeld();
          if(held){
            const next=new StudioThrowHoldPreview(active,held.kind,held.hand,throwFlightMatrix);
            scene.add(next.object);
            throwingProp=next;
            if(held.clip)prepareThrowFlight(next,held.clip,held.kind);
          }
        }catch(error){
          reportGripFailure(error);
          onEditError("The held object could not be fitted to this hand.");
          return;
        }
      }
      onGripFailure?.(undefined);
      onEditError("");return;
    }
    if(!active)return;
    try{
      if(isBowEquipment(equipment)){
        const result=posePreview?.bowPoseResult;
        if(!result?.reachable){
          reportGripFailure(undefined,currentRecipe,result);
          onEditError("The bow cannot reach this archery position for the current character.");
          return;
        }
        const next=new StudioBowPreview(active,result,bowProfile);
        scene.add(next.object);sword=next;
        // Fitted in the equipped (neutral) pose; a body that can't take it
        // keeps the bow without the back gear.
        try{bowGear=new StudioArcheryGear(active,next.descriptor);scene.add(bowGear.object);}
        catch(error){console.warn("Archery gear not fitted",error);bowGear=undefined;}
      }else if(isTwoHandEquipment(equipment)){
        const solved=posePreview?.twoHandResult;
        if(!solved?.reachable){
          reportGripFailure(undefined,currentRecipe,solved);
          onEditError("Both hands cannot comfortably reach this weapon in the selected pose.");
          return;
        }
        const next=new StudioTwoHandPreview(active,twoHandKind(equipment),
          primaryHand(equipment)!,solved);
        scene.add(next.object);sword=next;
      }else if(equipment==="throwing-right"){
        validatePropAttachmentProfile(throwingAttachmentProfile,
          active.human.spike.graph,throwingAttachmentProfile.targetRigSha256);
        const next=new StudioPropAttachmentPreview(active,
          throwingAttachmentProfile,
          "kevin-throw-spear-right",createThrowingSpearDiagnosticProxy(),
          {disposePropObject:true});
        sword=next;
      }else if(isSwordShieldEquipment(equipment)){
        const swordHand=equipment.endsWith("right")?"right":"left";
        if(!posePreview?.shieldPoseResult?.reachable)
          throw new Error("Shield arm cannot safely reach its guard");
        const blade=new StudioSwordPreview(active,swordHand);
        try{
          const guard=heldShieldType==="round"?
            new StudioRoundShieldPreview(active,shieldHand(swordHand)):
            new StudioShieldPreview(active,shieldHand(swordHand));
          scene.add(blade.object,guard.object);
          sword=blade;shield=guard;
        }catch(error){blade.dispose();throw error;}
      }else{
        const next=new StudioSwordPreview(active,equipment);
        scene.add(next.object);sword=next;
      }
      onGripFailure?.(undefined);
      onEditError("");
    }catch(error){
      reportGripFailure(error);
      onEditError("The selected weapon cannot be held comfortably in this pose.");
    }
  }
  function setMeleeLoadout(loadout:StudioMeleeLoadout|undefined):void{
    if(loadout&&(!(loadout.weapon==="none"||MELEE_PROP_IDS.includes(loadout.weapon))||
      !["right","left"].includes(loadout.hand)||!["none","heater","round"].includes(loadout.shield)))
      throw new Error("Unknown melee loadout");
    if(!loadout&&!pickedLoadout)return;
    pickedLoadout=loadout;
    if(loadout){heldThrowing=undefined;pickedEquipment="none";}
    // Re-enter the shown motion with the loadout resolved for it (a sword,
    // greatsword or sword and shield is the C5 grip outside full-body clips,
    // which shows its guard: the upper body takes the equipment layer).
    if(loadout&&upperMode!=="authored")upperMode="equipment";
    applyHeldChoice();
  }
  function setThrowingItem(item:StudioThrowingItem|undefined):void{
    if(item!==undefined&&!STUDIO_THROWING_ITEMS.includes(item))
      throw new Error("Unknown throwing item");
    if(item){meleeLoadout=undefined;pickedLoadout=undefined;}
    if(equipment!=="none"){heldThrowing=item;setEquipment("none");return;}
    heldThrowing=item;
    refreshSword();updateMarkers();emitAnimation();
  }
  function setThrowTarget(meters:number|null):void{
    if(meters!==null&&!(meters>=2&&meters<=40))throw new Error("Throw target must be 2-40 m");
    throwTargetMeters=meters;
    if(throwFlight&&throwingProp)refreshSword();
  }
  function setEquipment(hand:EquipmentChoice):void{
    if(!["none","left","right","longsword-left","longsword-right",
      "staff-left","staff-right","sword-shield-left","sword-shield-right",
      "bow-left","bow-right","throwing-right"].includes(hand))throw new Error("Unknown equipment choice");
    // A C5 weapon replaces any held throwing weapon or melee loadout.
    if(hand!=="none"){heldThrowing=undefined;meleeLoadout=undefined;pickedLoadout=undefined;}
    pickedEquipment=hand;
    // Explicit equipment selection must reveal the actual C5 grip, even
    // if a previous free-hand or locomotion-only layer mode was active.
    if(hand!=="none"&&upperMode!=="authored")upperMode="equipment";
    applyHeldChoice();
  }
  /** Shows the picked weapon: re-enters the shown motion (keeping its clock)
   * with the choice resolved for it, or poses it statically. */
  function applyHeldChoice():void{
    // An archery position frame belongs to the bow: re-pick it for the new
    // bow hand, or leave it when the bow is put away.
    const wasFrame=archeryFrame;
    if(wasFrame)stopAnimation();
    const currentAnimation=animationId;
    const playbackState=animation?.state;
    if(currentAnimation){animation?.dispose();animation=undefined;}
    else stopAnimation();
    resolveHeldFor(currentAnimation!==null&&currentAnimation!=="locomotion-preview"&&
      isFullBodyStudioAnimation(currentAnimation));
    const hand=equipment;
    try{
      if(currentAnimation){
        enterAnimation(currentAnimation);
        if(playbackState){
          animation?.setSpeed(playbackState.speed);
          animation?.setLoop(playbackState.loop);
          animation?.seek(playbackState.timeSeconds);
          animation?.setPlaying(playbackState.playing);
        }
      }else posePreview?.setGrip(hand);
      if(!currentAnimation)refreshSword();
      if(!currentAnimation&&isBowEquipment(hand))showArcheryFrame();
    }catch(error){
      clearSword();
      reportGripFailure(error);
      onEditError("The selected weapon cannot be held comfortably in this pose.");
    }
    updateMarkers();emitAnimation();
  }
  function setShieldStance(stance:ShieldStance):void{
    posePreview?.setShieldStance(stance);
    if(!rebuildActiveAnimation()&&isSwordShieldEquipment(equipment))refreshSword();
    updateMarkers();
  }
  /** Archery position (Prop · held item): a frame of the shot clips, so the
   * positions match the animations and change instantly. Bow held is the
   * start of Bow · arrow from quiver, Nocking arrow its nock marker, Partial
   * draw a point between the nock and full draw (Draw amount), Full draw /
   * aim its last frame (where Bow · release starts) and Release /
   * follow-through Bow · release once it is fully the authored motion. The
   * clip is entered paused at that frame; Play continues from it. */
  function archeryFrameTarget():{id:string;seconds:number}{
    const graph=active!.human.spike.graph;
    if(archeryState==="release")return {id:RELEASE_ID,seconds:RELEASE_MATCH_SECONDS};
    const duration=loadBakedStudioAnimation(RELEASE_AFTER_ID,graph).durationSeconds;
    const nock=(studioClipEvents(RELEASE_AFTER_ID).find(e=>e.kind==="nock")?.at??.55)*duration;
    const seconds=archeryState==="rest"?0:archeryState==="nock"?nock:
      archeryState==="aim"?duration:nock+(duration-nock)*archeryDraw;
    return {id:RELEASE_AFTER_ID,seconds};
  }
  function showArcheryFrame():boolean{
    if(!isBowEquipment(equipment)||!active||!posePreview)return false;
    const target=archeryFrameTarget();
    // The bow is built from the procedural resting grip; the clip frame
    // then places it from the clip's own hands.
    if(posePreviewArcheryState!=="rest"){posePreview.setArcheryState("rest");posePreviewArcheryState="rest";}
    if(animationId!==target.id||!archeryFrame)enterAnimation(target.id);
    archeryFrame=true;
    animation?.setLoop(false);
    animation?.setPlaying(false);
    seekAnimation(Math.min(target.seconds,animation?.state.durationSeconds??target.seconds));
    return true;
  }
  function setArcheryState(state:ArcheryState):void{
    archeryState=state;
    try{
      if(showArcheryFrame()){onEditError("");return;}
    }catch(error){
      reportGripFailure(error);
      onEditError("The bow cannot reach this archery position for the current character.");
    }
    updateMarkers();
  }
  /** Bow stances (Bow · ready, full draw hold) still fit the bow to the
   * upper body procedurally for their stage. */
  function setProceduralArcheryState(state:ArcheryState):void{
    archeryState=state;
    try{
      posePreview?.setArcheryState(state);
      posePreviewArcheryState=state;
      if(!rebuildActiveAnimation()&&isBowEquipment(equipment))refreshSword();
    }catch(error){
      clearSword();
      reportGripFailure(error);
      onEditError("The bow cannot reach this archery position for the current character.");
    }
    updateMarkers();
  }
  let authoredBowStageFallback:string|null=null;
  function setAuthoredBowStage(preferred:ArcheryState):ArcheryState{
    const chain:ArcheryState[]=preferred==="aim"?["aim","nock","rest"]:[preferred];
    const rejected:string[]=[];
    let chosen=chain[chain.length-1]!;
    if(isBowEquipment(equipment)&&posePreview){
      for(const state of chain){
        let reason="unknown";
        try{
          posePreview.setArcheryState(state);
          posePreviewArcheryState=state;
          const result=posePreview.bowPoseResult;
          if(result?.reachable){chosen=state;break;}
          reason=result?.reason??"no-result";
        }catch(error){reason=error instanceof Error?error.message:String(error);}
        rejected.push(state+": "+reason);
      }
    }else chosen=preferred;
    authoredBowStageFallback=chosen===preferred?null:rejected.join("; ");
    setProceduralArcheryState(chosen);
    return chosen;
  }
  function setArcheryDraw(value:number):void{
    if(!Number.isFinite(value)||value<0||value>1)
      throw new Error("Invalid archery draw");
    if(archeryDraw===value)return;
    archeryDraw=value;
    if(archeryFrame&&archeryState==="partial")showArcheryFrame();
  }

  /** The melee shield's side (the arm opposite the weapon hand). */
  function meleeShieldSide():"right"|"left"|undefined{
    if(!meleeLoadout||meleeLoadout.shield==="none")return undefined;
    return meleeLoadout.hand==="right"?"left":"right";
  }
  /** The shield arm's shoulder (upper arm) turned by `q` in its own frame:
   * the whole arm and its shield rotate about the shoulder joint. */
  function turnShieldArm(q:THREE.Quaternion):void{
    const side=meleeShieldSide();
    if(!active||!side||Math.abs(q.w)>.99999)return;
    const spike=active.human.spike;
    const bone=spike.bones.get(spike.graph.joints.find(j=>j.role==="shoulder_"+side)?.id??"");
    if(!bone)return;
    bone.quaternion.multiply(q);
    bone.updateWorldMatrix(false,true);
  }
  /** A joint (by role) turned by `q` in its own frame: everything below it
   * rotates about the joint. */
  function withJointTurn(samples:readonly SampledJointV1[],role:string,q:THREE.Quaternion):readonly SampledJointV1[]{
    if(!active||Math.abs(q.w)>.99999)return samples;
    const id=active.human.spike.graph.joints.find(j=>j.role===role)?.id;
    if(!id)return samples;
    let found=false;
    const out=samples.map(sample=>{
      if(sample.jointId!==id)return sample;
      found=true;
      const d=new THREE.Quaternion(...(sample.rotation??[0,0,0,1])).multiply(q).normalize();
      return {...sample,rotation:[d.x,d.y,d.z,d.w] as [number,number,number,number]};
    });
    if(!found)out.push({jointId:id,rotation:[q.x,q.y,q.z,q.w]});
    return out;
  }
  /** A strapped shield is part of the forearm: its wrist and palm keep the
   * fitted angle to the forearm during full-body clips, so the straps stay on
   * the forearm and the handle in the fist. The clip still drives the
   * shoulder, elbow and forearm twist. A round shield needs no lock. */
  function strappedShieldWristLock():readonly string[]{
    if(!active||!(shield instanceof StudioShieldPreview)||!isSwordShieldEquipment(equipment))
      return [];
    const hand=shieldHand(equipment.endsWith("right")?"right":"left");
    return active.human.spike.graph.joints.filter(j=>
      (j.role==="wrist_"+hand||j.role==="palm_"+hand)&&
      j.id.includes("arm["+hand+",0]")).map(j=>j.id);
  }
  function setShieldType(type:ShieldType):void{
    if(type!=="round"&&type!=="strapped")throw new Error("Unknown shield type");
    if(shieldType===type)return;
    shieldType=type;
    if(isSwordShieldEquipment(equipment))refreshSword();
  }
  function setBowTiltStyle(style:BowTiltStyle):void{
    if(style!=="animated"&&style!=="traditional"&&style!=="upright")throw new Error("Unknown bow tilt");
    bowTiltStyle=style;liveBow?.reset();
    if(animation&&fullBodyAnimation)seekAnimation(animation.state.timeSeconds);
  }
  function setBowCantStyle(style:BowCantStyle):void{
    if(style!=="traditional"&&style!=="target")throw new Error("Unknown bow cant style");
    bowCantStyle=style;liveBow?.reset();
    if(animation&&fullBodyAnimation)seekAnimation(animation.state.timeSeconds);
  }
  function setBowProfile(profile:BowProfile):void{
    if(profile!=="simple"&&profile!=="recurve")throw new Error("Unknown bow profile");
    bowProfile=profile;
    if(isBowEquipment(equipment))refreshSword();
  }
  let inspection:StudioInspectionOptions=DEFAULT_INSPECTION;
  let skeleton:THREE.SkeletonHelper|undefined;
  let markers:THREE.Group|undefined;
  let markerGeometry:THREE.SphereGeometry|undefined;
  let markerMaterial:THREE.MeshBasicMaterial|undefined;
  const isReduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
  let renderer:THREE.WebGLRenderer|undefined;
  let controls:OrbitControls|undefined;
  let active:StudioHumanModel|undefined;
  let currentMorphology=defaultStudioMorphState();
  let currentAppearance:StudioAppearanceV1=DEFAULT_STUDIO_APPEARANCE;
  let disposed=false;
  let loading=false;
  let ticket=0;
  let rebuilding=0;
  let requestAbort:AbortController|undefined;
  let light:StudioLight="daylight";
  let contextLost=false;
  let raf=0;
  let resize:ResizeObserver|undefined;
  let idlePreparation:number|undefined;
  let idleTimeout:ReturnType<typeof setTimeout>|undefined;
  // After the neutral human becomes interactive, warm the exact same atlas
  // promises used by generation. A rejected load remains retryable.
  function prepareRandomResources():void {
    if(disposed||document.hidden)return;
    const prepare=():void=>{
      if(disposed||document.hidden)return;
      void Promise.all([loadBodyAtlas(),loadFacialAtlas()]).catch(()=>{});
    };
    if(typeof window.requestIdleCallback==="function")
      idlePreparation=window.requestIdleCallback(prepare,{timeout:6000});
    else idleTimeout=setTimeout(prepare,1500);
  }
  const performanceMonitor=new StudioPerformance();
  const requestMetrics=():void=>{
    // Respond only to explicit diagnostics requests; no player-facing panel.
    window.dispatchEvent(new CustomEvent("trilok:studio:metrics",{
      detail:{...performanceMonitor.snapshot(renderer?.info.memory),
        // A bow reports its own solve (limbs, string, floor).
        weaponClearance:sword instanceof StudioBowPreview&&liveBow?{...liveBow.stats,capsules:[]}:
          weaponClearance?{...weaponClearance.stats,capsules:weaponClearance.capsuleSummary}:null,
        liveBow:liveBow?.last??null,
        liveBowTurn:liveBow?{...liveBow.turnState}:null,
        animationSeconds:animation?.state.timeSeconds??null,
        melee:meleeProp?{weapon:meleeProp.spec.id,hand:meleeProp.hand,
          sourceGrip:!!meleeProp.sourceGrip,twoHandShare:meleeProp.twoHandShare,
          offHandGapMeters:meleeProp.offHandGapMeters,
          residual:meleeProp.residual,
          offHandResidualMeters:meleeProp.residual.off.meters,
          holder:meleeProp.rest?{...meleeProp.phase,...lastHolderFit}:null,
          clearance:{weapon:lastWeaponFit,shield:lastShieldFit,fitting:fitJobs.length>0}}:
          shield&&meleeLoadout?{weapon:"none",hand:meleeLoadout.hand,sourceGrip:false,twoHandShare:0,
            offHandGapMeters:0,residual:{main:{meters:0,degrees:0},off:{meters:0,degrees:0}},
            offHandResidualMeters:0,holder:null,clearance:{weapon:null,shield:lastShieldFit,fitting:fitJobs.length>0}}:null,
        held:{picked:pickedLoadout?"melee:"+pickedLoadout.weapon+":"+pickedLoadout.hand+":"+pickedLoadout.shield:pickedEquipment,
          equipment,loadout:meleeLoadout??null},
        throwFlight:throwFlight?{clip:throwFlight.clipId,
          releaseSeconds:throwFlight.releaseSeconds,markerSeconds:throwFlight.markerSeconds,
          speed:throwFlight.launch.speed,
          angleDegrees:THREE.MathUtils.radToDeg(throwFlight.launch.angle),
          flightSeconds:throwFlight.launch.flightSeconds,
          landing:throwFlight.launch.target,
          alignErrorDegrees:throwFlight.alignErrorDegrees}:null},
    }));
  };
  window.addEventListener("trilok:studio:request-metrics",requestMetrics);
  // Developer opt-in only: deterministic source-time snapshots from the REAL
  // MakeHuman skinned C1 scene. No extra mixer/skeleton or gameplay authority.
  // Hand-to-prop distances below are joint-origin PROXIES, not skin contact.
  const poseForensicsEnabled=new URLSearchParams(location.search).has("pose-forensics");
  const poseForensics=(event:Event):void=>{
    if(!poseForensicsEnabled||!active||!posePreview||!animation||!privateUpperSampler)return;
    const requested=(event as CustomEvent<{seconds?:number}>).detail?.seconds;
    if(requested!==undefined){
      if(!Number.isFinite(requested)||requested<0||requested>privateUpperDuration)
        throw Error("Invalid C6.4 forensic source timestamp");
      animation.setPlaying(false);
      privateUpperSeconds=requested;
      upperClipTransition=undefined;
      lastPrivateFrameMs=undefined;
      applyUpperBodyLayers();
    }
    const spike=active.human.spike;
    spike.character.root.updateWorldMatrix(true,true);
    sword?.update();bowGear?.update();shield?.update();throwingProp?.update();meleeProp?.update();
    const joint=(role:string):THREE.Bone|undefined=>{
      const id=spike.graph.joints.find(j=>j.role===role)?.id;
      return id?spike.bones.get(id):undefined;
    };
    const at=(role:string):THREE.Vector3|undefined=>
      joint(role)?.getWorldPosition(new THREE.Vector3());
    const landmarks:Record<string,readonly number[]|null>={};
    const orientations:Record<string,readonly number[]|null>={};
    for(const side of ["left","right"] as const){
      for(const name of ["shoulder","elbow","wrist","palm"]){
        const role=name+"_"+side;
        landmarks[role]=at(role)?.toArray()??null;
        orientations[role]=joint(role)?.getWorldQuaternion(new THREE.Quaternion()).toArray()??null;
      }
      for(const digit of ["index","middle","little"]){
        const role="finger_"+digit+"_0";
        const id=spike.graph.joints.find(j=>j.role===role&&
          j.id.includes("arm["+side+",0]"))?.id;
        landmarks[role+"_"+side]=id?spike.bones.get(id)?.getWorldPosition(new THREE.Vector3()).toArray()??null:null;
      }
    }
    // Worst projected extent of crown, wrists and feet over the four fitted
    // views at the live aspect: |ndc| <= 1 means the point is in frame.
    const head=at("head");
    const crown=head?head.clone().add(new THREE.Vector3(0,.16*fitStudioView("front",statureMeters).scale,0)):undefined;
    const framingPoints=[crown,at("wrist_left"),at("wrist_right"),
      at("foot_left")??at("ankle_left"),at("foot_right")??at("ankle_right")]
      .filter((p):p is THREE.Vector3=>!!p);
    const probe=perspective.clone();
    let framingWorstNdc=0;
    for(const view of Object.keys(STUDIO_VIEWS) as StudioView[]){
      const fitted=fitStudioView(view,statureMeters);
      probe.position.fromArray(fitted.position);
      probe.lookAt(new THREE.Vector3(...fitted.target));
      probe.updateMatrixWorld(true);probe.updateProjectionMatrix();
      for(const point of framingPoints){
        const ndc=point.clone().project(probe);
        framingWorstNdc=Math.max(framingWorstNdc,Math.abs(ndc.x),Math.abs(ndc.y));
      }
    }
    const equipmentObject=throwingProp?.object??sword?.object;
    equipmentObject?.updateWorldMatrix(true,true);
    const origin=equipmentObject?.getWorldPosition(new THREE.Vector3());
    const propAxis=throwingProp?.getLongitudinalAxisWorld().normalize();
    const pelvis=at("pelvis");
    const details={clipId:privateUpperClipId,sourceTimeSeconds:privateUpperSeconds,
      sourceDurationSeconds:privateUpperDuration,actorRootPosition:
        spike.character.root.getWorldPosition(new THREE.Vector3()).toArray(),
      pelvisWorldPosition:pelvis?.toArray()??null,
      actorRootQuaternion:spike.character.root.getWorldQuaternion(new THREE.Quaternion()).toArray(),
      actorRootScale:spike.character.root.getWorldScale(new THREE.Vector3()).toArray(),
      sourcePelvisOffsetMeters:privateUpperVisualRootPose?.translation??[0,0,0],
      footGroundingShiftMeters:lastFootGroundingShift,
      footGroundingClamped:lastFootGroundingClamped,
      // C6.5 full-body clips: the visual hip-path offset of the rendered body.
      fullBodyClip:fullBodyAnimation?animationId:null,
      trajectoryOffsetMeters:lastTrajectoryOffset,
      trajectoryOffsetClamped:lastTrajectoryClamped,
      landmarks,orientations,c5WholeArmFallback:combatFallbackLastFrame,
      c5WholeArmFallbackCount:combatFallbackFrames,
      statureMeters,framingScale:fitStudioView("front",statureMeters).scale,framingWorstNdc,
      bowVisible:sword instanceof StudioBowPreview,
      archeryState,authoredBowStageFallback,
      throwingHandAssignment:throwingHandAssignment??null,
      throwingProp:throwingProp?{
        hand:throwingProp.hand,
        thrown:throwingProp.thrown,
        attachmentOffsetMeters:0,
        originWorldMeters:origin?.toArray()??null,
        localLongitudinalAxisWorld:propAxis?.toArray()??null,
      }:null,
      twoHandCalibration:sword instanceof StudioTwoHandPreview?
        sword.sourceCalibration??null:null,
      twoHandSourceGapMeters:sword instanceof StudioTwoHandPreview?
        sword.sourceGripGapMeters:null,
      twoHandContactErrorMeters:sword instanceof StudioTwoHandPreview?
        sword.sourceContactErrorMeters:null,
      twoHandOrientationErrorDegrees:sword instanceof StudioTwoHandPreview?
        sword.sourceOrientationErrorDegrees:null,
      // The sword's +Y is its blade, not an interchangeable shaft endpoint.
      // Inspect the actual rendered weapon rather than inferring orientation
      // from wrist/hand distance alone (which missed an inverted sword).
      twoHandBladeUpDot:sword instanceof StudioTwoHandPreview&&
        sword.descriptor.kind==="longsword"?
        new THREE.Vector3(0,1,0).transformDirection(sword.object.matrixWorld)
          .dot(new THREE.Vector3(0,1,0).applyQuaternion(
            spike.character.root.getWorldQuaternion(new THREE.Quaternion()))):null,
    };
    window.dispatchEvent(new CustomEvent("trilok:studio:pose-forensic-result",{detail:details}));
  };
  if(poseForensicsEnabled)
    window.addEventListener("trilok:studio:pose-forensic-capture",poseForensics);
  const visibilityChanged=():void=>{
    performanceMonitor.setSuspended(document.hidden);
    if(document.hidden){
      animation?.suspend();
      cancelAnimationFrame(raf);raf=0;
    }else {
      if(renderer&&!contextLost&&!disposed&&raf===0)draw();
    }
  };
  document.addEventListener("visibilitychange",visibilityChanged);
  performanceMonitor.setSuspended(document.hidden);
  const ambient=new THREE.HemisphereLight();
  const key=new THREE.DirectionalLight();
  const fill=new THREE.DirectionalLight();
  const rim=new THREE.DirectionalLight();
  key.position.set(3,5,4);fill.position.set(-3,2,2);rim.position.set(-2,4,-3);
  scene.add(ambient,key,fill,rim);
  const ground=new THREE.Mesh(
    new THREE.CircleGeometry(1.55,96),
    new THREE.MeshBasicMaterial({color:0x0b1119,transparent:true,opacity:.23,depthWrite:false}));
  ground.rotation.x=-Math.PI/2;ground.position.y=-.012;
  scene.add(ground);
  const orientation=new THREE.GridHelper(3.5,28,0x53616a,0x44515a);
  orientation.position.y=-.015;
  (orientation.material as THREE.Material).transparent=true;
  (orientation.material as THREE.Material).opacity=.16;
  scene.add(orientation);
  const target=()=>controls?.target.clone()??new THREE.Vector3(0,.95,0);
  const endMotion=()=>{transition=undefined;};
  function moveTo(position:THREE.Vector3,look:THREE.Vector3):void {
    endMotion();
    if(!controls){camera.position.copy(position);camera.lookAt(look);return;}
    if(isReduced){
      camera.position.copy(position);controls.target.copy(look);controls.update();
    }else{
      transition={from:camera.position.clone(),to:position,
        fromTarget:target(),toTarget:look,start:performance.now()};
    }
  }
  /** Rest stature (floor to crown) of the shown body; drives view framing. */
  let statureMeters=0;
  let framedScale=1;
  function measureStature(model:{human:{mesh:THREE.SkinnedMesh}}):number{
    const geometry=model.human.mesh.geometry;
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    const box=geometry.boundingBox?.clone();
    if(!box||box.isEmpty())return 0;
    model.human.mesh.updateWorldMatrix(true,false);
    box.applyMatrix4(model.human.mesh.matrixWorld);
    return Math.max(0,box.max.y-Math.min(0,box.min.y));
  }
  function setView(view:StudioView):void {
    const selected=STUDIO_VIEWS[view];
    if(focusedArea){
      // A camera preset rotates around the selected anatomy without changing
      // its focus, close-up zoom, or the saved return-to-previous view.
      const anchor=transition?.toTarget.clone()??target();
      const distance=transition?
        transition.to.distanceTo(anchor):camera.position.distanceTo(anchor);
      moveTo(positionForFocusedAngle(selected,anchor,distance),anchor);
      return;
    }
    const fitted=fitStudioView(view,statureMeters);
    moveTo(new THREE.Vector3(...fitted.position).setY(fitted.position[1]+cameraFollowY),
      new THREE.Vector3(...fitted.target).setY(fitted.target[1]+cameraFollowY));
  }
  function resetView():void {
    focusedArea=undefined;priorFocus=undefined;
    const fitted=fitStudioView("three-quarter",statureMeters);
    moveTo(new THREE.Vector3(...fitted.position).setY(fitted.position[1]+cameraFollowY),
      new THREE.Vector3(...fitted.target).setY(fitted.target[1]+cameraFollowY));
  }
  /** Keep a full-body clip's lowered body in frame: shift the camera and its
   * orbit target by the clip's vertical hip offset (no sideways follow, so
   * the user's own orbit and zoom are kept). Skipped while a body area is
   * focused; that close-up already frames the moved anatomy. */
  function followFullBodyClip():void {
    if(!controls||focusedArea)return;
    const want=fullBodyAnimation&&trajectoryClip?lastTrajectoryOffset[1]:0;
    const delta=want-cameraFollowY;
    if(Math.abs(delta)<1e-5)return;
    camera.position.y+=delta;controls.target.y+=delta;
    if(transition){
      transition.from.y+=delta;transition.to.y+=delta;
      transition.fromTarget.y+=delta;transition.toTarget.y+=delta;
    }
    cameraFollowY=want;
  }
  function setOrthographic(enabled:boolean):void {
    if(orthographicMode===enabled)return;
    endMotion();
    const from=camera;
    const oldTarget=target();
    // Both cameras use the same world framing at the current distance.
    const distance=Math.max(.05,from.position.distanceTo(oldTarget));
    orthographicMode=enabled;
    camera=enabled?orthographic:perspective;
    camera.position.copy(from.position);camera.quaternion.copy(from.quaternion);
    if(enabled) {
      const half=distance*Math.tan(THREE.MathUtils.degToRad(perspective.fov)/2);
      orthographic.top=half;orthographic.bottom=-half;
      orthographic.left=-half*perspective.aspect;orthographic.right=half*perspective.aspect;
      orthographic.zoom=1;orthographic.updateProjectionMatrix();
    }
    // OrbitControls binds its camera at construction. Rebind without touching the scene.
    controls?.dispose();
    if(renderer) {
      controls=new OrbitControls(camera,renderer.domElement);
      configureControls(controls);
      controls.target.copy(oldTarget);controls.update();
    }
    measure();
  }
  function focusAt(area:StudioFocus,hitPoint?:THREE.Vector3):boolean {
    if(!active||!Object.hasOwn(STUDIO_FOCUS,area))return false;
    const point=focusPosition(active.human,area);
    if(!point)return false;
    // Tapping a visible surface should frame exactly that spot. The menu's
    // explicit Focus continues to use its anatomical reference joint.
    const anchor=hitPoint?.clone()??point.target;
    if(!priorFocus)priorFocus={
      position:camera.position.clone(),target:target(),followY:cameraFollowY,
    };
    const from=transition?.to.clone()??camera.position.clone();
    const fromTarget=transition?.toTarget.clone()??target();
    const direction=from.sub(fromTarget).normalize();
    if(direction.lengthSq()<1e-8)direction.set(0,.08,1).normalize();
    if(shield&&isSwordShieldEquipment(equipment)&&
      area===shieldHand(equipment.endsWith("right")?"right":"left")+"-hand"){
      // The shield plate occludes a generic wrist close-up. Aim at the
      // source-fitted rear handle from the wielder's side instead, with
      // a lateral component so the forearm and both strap contacts stay visible.
      shield.object.updateWorldMatrix(true,true);
      const rear=new THREE.Vector3(0,0,-1)
        .transformDirection(shield.object.matrixWorld);
      const lateral=new THREE.Vector3(equipment.endsWith("right")?1:-1,.12,0)
        .applyQuaternion(active!.human.spike.character.root
          .getWorldQuaternion(new THREE.Quaternion()));
      direction.copy(rear.multiplyScalar(.78)
        .add(lateral.multiplyScalar(.56)).normalize());
    }
    focusedArea=area;
    moveTo(anchor.clone().addScaledVector(direction,point.distance),anchor);
    return true;
  }
  function focus(area:StudioFocus):boolean{return focusAt(area);}
  function returnFromFocus():void {
    if(!priorFocus)return;
    const previous=priorFocus;
    priorFocus=undefined;focusedArea=undefined;
    cameraFollowY=previous.followY;
    moveTo(previous.position,previous.target);
  }
  function setPose(next:StudioPose):void {
    stopAnimation();
    pose=next;
    try{
      posePreview?.setPose(next);
      if(isTwoHandEquipment(equipment)||isSwordShieldEquipment(equipment)||isBowEquipment(equipment))
        refreshSword();
      else sword?.update();
    }catch(error){
      clearSword();
      reportGripFailure(error);
      onEditError("The selected weapon cannot be held comfortably in this pose.");
    }
    // The existing overlays follow posed bones without reallocating GPU buffers.
    updateMarkers();
  }
  async function setExpression(next:StudioExpression):Promise<boolean> {
    stopAnimation();
    if(!active)return false;
    const current=++ticket;
    requestAbort?.abort();
    const abort=new AbortController();requestAbort=abort;
    const previous=expression;
    try{
      const ok=await active.setFace(previewExpression(currentMorphology.face,next),
        ()=>!disposed&&!abort.signal.aborted&&current===ticket);
      if(!ok)return false;
      expression=next;
      // Source face/jaw geometry changed in place; discard any prior
      // source-skinned IK endpoint calibration before re-solving.
      posePreview?.invalidateSourceContact();
      posePreview?.refresh();
      if(isTwoHandEquipment(equipment)||isSwordShieldEquipment(equipment)||isBowEquipment(equipment))refreshSword();
      return true;
    }catch(error){
      if(current===ticket){expression=previous;
        if(isBowEquipment(equipment))reportGripFailure(error);
        onEditError("The expression could not be previewed.");}
      return false;
    }finally{if(requestAbort===abort)requestAbort=undefined;}
  }
  function disposeInspection():void {
    if(skeleton){
      skeleton.removeFromParent();skeleton.geometry.dispose();
      if(skeleton.material instanceof THREE.Material)skeleton.material.dispose();
      skeleton=undefined;
    }
    if(markers){
      markers.removeFromParent();
      markers.clear();
      markerGeometry?.dispose();markerMaterial?.dispose();
      markerGeometry=undefined;markerMaterial=undefined;
      markers=undefined;
    }
    if(active){
      const material=active.human.mesh.material;
      if(material instanceof THREE.MeshStandardMaterial)material.wireframe=false;
    }
  }
  function refreshInspection():void {
    disposeInspection();
    if(!active)return;
    const human=active.human;
    const material=human.mesh.material;
    if(material instanceof THREE.MeshStandardMaterial)material.wireframe=inspection.wireframe;
    if(inspection.skeleton){
      skeleton=new THREE.SkeletonHelper(human.spike.character.root);
      const lines=skeleton.material;
      if(lines instanceof THREE.LineBasicMaterial){
        lines.depthTest=false;lines.transparent=true;lines.opacity=.8;
      }
      scene.add(skeleton);
    }
    if(inspection.joints){
      markers=new THREE.Group();
      markerGeometry=new THREE.SphereGeometry(.009,8,6);
      markerMaterial=new THREE.MeshBasicMaterial({color:0xffd58f,depthTest:false});
      for(const joint of human.spike.graph.joints){
        if(joint.role.startsWith("finger_")&&!joint.role.endsWith("_0"))continue;
        const bone=human.spike.bones.get(joint.id);
        if(!bone)continue;
        // Share GPU resources between joint markers; dispose once on teardown.
        const marker=new THREE.Mesh(markerGeometry,markerMaterial);
        marker.userData.jointId=joint.id;
        markers.add(marker);
      }
      scene.add(markers);
    }
  }
  let rigCheck:StudioRigCheckView|undefined;
  let rigListener:((state:RigCheckState|null)=>void)|undefined;
  /** Props are hidden while the body is posed by hand (their grips would
   * pull the hands back); shown again when the rig check ends. */
  function heldObjects():THREE.Object3D[]{
    const all:(THREE.Object3D|undefined)[]=
      [sword?.object,bowGear?.object,shield?.object,throwingProp?.object,meleeProp?.object];
    return all
      .filter((o):o is THREE.Object3D=>!!o);
  }
  function endRigCheck():void{
    if(!rigCheck)return;
    rigCheck.dispose();rigCheck=undefined;
    const listener=rigListener;rigListener=undefined;
    listener?.(null);
  }
  function setRigCheck(on:boolean,listener?:(state:RigCheckState|null)=>void):StudioRigCheckView|undefined{
    if(!on){
      if(!rigCheck)return undefined;
      endRigCheck();
      for(const o of heldObjects())o.visible=true;
      posePreview?.setPose(pose);refreshSword();updateMarkers();
      return undefined;
    }
    if(rigCheck){rigListener=listener??rigListener;return rigCheck;}
    if(!active||!posePreview||!renderer||!controls)return undefined;
    stopAnimation();
    for(const o of heldObjects())o.visible=false;
    rigListener=listener;
    rigCheck=new StudioRigCheckView({scene,camera:()=>camera,canvas:renderer.domElement,controls,
      model:active,human:active.human,preview:posePreview,onChange:state=>rigListener?.(state)});
    return rigCheck;
  }
  function setInspection(next:StudioInspectionOptions):void {
    inspection={...next};refreshInspection();
  }
  function updateMarkers():void{
    if(!markers||!active)return;
    active.human.spike.character.root.updateWorldMatrix(true,true);
    for(const marker of markers.children){
      const bone=active.human.spike.bones.get(marker.userData.jointId as string);
      if(bone)marker.position.copy(bone.getWorldPosition(new THREE.Vector3()));
    }
  }
  function configureControls(instance:OrbitControls):void {
    instance.enableDamping=!isReduced;
    instance.enablePan=true;instance.enableZoom=true;
    instance.minDistance=.25;instance.maxDistance=9;
    instance.minZoom=.25;instance.maxZoom=8;
    instance.minPolarAngle=.08;instance.maxPolarAngle=Math.PI-.08;
    instance.touches={ONE:THREE.TOUCH.ROTATE,TWO:THREE.TOUCH.DOLLY_PAN};
    instance.addEventListener("start",endMotion);
  }
  function setLight(mode:StudioLight):void {
    light=mode;
    const preset=STUDIO_LIGHTS[mode];
    scene.background=new THREE.Color(preset.background);
    ambient.intensity=preset.hemisphere;
    ambient.color.set(0xffffff);ambient.groundColor.set(0x57505a);
    key.color.set(preset.keyColor);key.intensity=preset.key;
    fill.color.set(preset.fillColor);fill.intensity=preset.fill;
    rim.color.set(preset.rimColor);rim.intensity=preset.rim;
  }
  function draw():void {
    if(disposed||contextLost||document.hidden||!renderer||!controls){
      raf=0;return;
    }
    raf=requestAnimationFrame(draw);
    if(transition&&controls) {
      const t=Math.min(1,(performance.now()-transition.start)/430);
      const ease=t*t*(3-2*t);
      camera.position.lerpVectors(transition.from,transition.to,ease);
      controls.target.lerpVectors(transition.fromTarget,transition.toTarget,ease);
      if(t>=1)transition=undefined;
    }
    // Uses the previous frame's hip offset: one frame of lag, no double update.
    followFullBodyClip();
    controls.update();
    if(animation){
      runFitJobs();
      const now=performance.now();
      animation.update(now);
      if(upperMode==="authored"&&privateUpperSampler){
        const status=animation.state;
        if(status.playing&&lastPrivateFrameMs!==undefined){
          const next=privateUpperSeconds+
            Math.min(.10,Math.max(0,(now-lastPrivateFrameMs)/1000))*status.speed;
          privateUpperSeconds=status.loop?next%privateUpperDuration:
            Math.min(next,privateUpperDuration);
        }
        lastPrivateFrameMs=status.playing?now:undefined;
      }
      if(upperFade){
        const alpha=Math.min(1,Math.max(0,(now-upperFade.startMs)/250));
        const smooth=alpha*alpha*(3-2*alpha);
        visibleUpperWeight=upperFade.from+(upperFade.to-upperFade.from)*smooth;
        if(alpha===1)upperFade=undefined;
        applyUpperBodyLayers();
      }
      if(upperMode==="authored"&&privateUpperSampler)applyUpperBodyLayers();
      sword?.update();bowGear?.update();shield?.update();throwingProp?.update();meleeProp?.update();
      emitAnimation();
    }
    rigCheck?.update();
    if(rigCheck)contactOverlay?.update(performance.now(),rigCheck.pose.weapon?[rigCheck.pose.weapon.prop.object]:[]);
    else contactOverlay?.update(performance.now(),meleeProp?[meleeProp.object]:[],shield?[shield.object]:[]);
    updateMarkers();
    if(element.clientWidth>0 && element.clientHeight>0) {
      renderer.render(scene,camera);
      performanceMonitor.recordFrame(performance.now());
    }
  }
  function measure():void {
    if(!renderer||disposed)return;
    const width=Math.max(1,element.clientWidth),height=Math.max(1,element.clientHeight);
    renderer.setSize(width,height,false);
    // Leave room for the viewport help bar on short touch displays.
    perspective.fov=height<500?50:40;
    perspective.aspect=width/height;perspective.updateProjectionMatrix();
    if(orthographicMode){
      const half=(orthographic.top-orthographic.bottom)/2;
      orthographic.left=-half*width/height;
      orthographic.right=half*width/height;
      orthographic.updateProjectionMatrix();
    }
    // setSize clears the WebGL drawing buffer. ResizeObserver runs after this
    // frame's draw(), so without an immediate redraw the browser composites an
    // empty canvas for one frame (seen when the playback bar shows or hides).
    if(element.clientWidth>0&&element.clientHeight>0)renderer.render(scene,camera);
  }
  function onLost(event:Event):void {
    event.preventDefault();
    contextLost=true;
    performanceMonitor.setSuspended(true);
    cancelAnimationFrame(raf);raf=0;
    onFailure("Your graphics session was interrupted. Restore the preview to continue.");
  }
  function onRestored():void {
    contextLost=false;
    if(disposed)return;
    measure();
    cancelAnimationFrame(raf);raf=0;
    performanceMonitor.setSuspended(document.hidden);
    if(!document.hidden)draw();
    if(active){
      onReady();
    }else void load();
  }
  function onCanvasKey(event:KeyboardEvent):void {
    if(disposed||!controls||contextLost)return;
    const key=event.key;
    if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","+","=","-","_"].includes(key))return;
    event.preventDefault();
    endMotion();
    const anchor=controls.target;
    const spherical=new THREE.Spherical().setFromVector3(camera.position.clone().sub(anchor));
    const angle=THREE.MathUtils.degToRad(12);
    if(key==="ArrowLeft")spherical.theta-=angle;
    if(key==="ArrowRight")spherical.theta+=angle;
    if(key==="ArrowUp")spherical.phi=Math.max(.08,spherical.phi-angle);
    if(key==="ArrowDown")spherical.phi=Math.min(Math.PI-.08,spherical.phi+angle);
    if(["+","=","-","_"].includes(key)){
      const factor=key==="+"||key==="="?1.2:1/1.2;
      if(camera instanceof THREE.OrthographicCamera){
        camera.zoom=THREE.MathUtils.clamp(camera.zoom*factor,controls.minZoom,controls.maxZoom);
        camera.updateProjectionMatrix();
      }else spherical.radius=THREE.MathUtils.clamp(spherical.radius/factor,
        controls.minDistance,controls.maxDistance);
    }
    camera.position.copy(anchor).add(new THREE.Vector3().setFromSpherical(spherical));
    camera.lookAt(anchor);controls.update();
  }
  function initialize():void {
    if(renderer)return;
    renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:"high-performance",
      alpha:false});
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.1;
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));
    renderer.domElement.setAttribute("aria-label","Interactive character preview: arrow keys turn, plus and minus zoom; double-tap a body part to focus");
    renderer.domElement.tabIndex=0;
    renderer.domElement.addEventListener("keydown",onCanvasKey);
    renderer.domElement.setAttribute("role","img");
    renderer.domElement.addEventListener("webglcontextlost",onLost);
    renderer.domElement.addEventListener("webglcontextrestored",onRestored);
    renderer.domElement.addEventListener("pointerdown",onPointerDown);
    renderer.domElement.addEventListener("pointerup",onPointerUp);
    renderer.domElement.addEventListener("pointercancel",onPointerCancel);
    renderer.domElement.addEventListener("dblclick",onNativeDoubleClick);
    // Native gestures and double-click focus are handled by the same pointer
    // recognizer, so touch devices do not depend on a synthetic dblclick event.
    element.append(renderer.domElement);
    controls=new OrbitControls(camera,renderer.domElement);
    configureControls(controls);
    // Startup has no meaningful previous view. A 430ms animated flight from
    // the camera origin could be interrupted by the user's first pointerdown,
    // leaving the first double-tap ray outside the displayed human.
    // Initialize the real framing synchronously; retain animated Reset View
    // and angle transitions after the Studio is interactive.
    const startingView=STUDIO_VIEWS["three-quarter"];
    camera.position.fromArray(startingView.position);
    controls.target.fromArray(startingView.target);
    controls.update();
    setLight(light);
    resize=new ResizeObserver(measure);
    resize.observe(element);
    measure();
    draw();
  }
  // Only a facial change can reuse the same neutral-rest mesh without
  // recalibrating joints. Body and head edits rebuild a complete owned model;
  // the previous good character remains visible until the candidate succeeds.
  async function applyMorphology(state:StudioMorphState):Promise<boolean> {
    return applyState(state,currentAppearance);
  }
  async function applyRecipe(recipe:StudioRecipeV1):Promise<boolean>{
    return applyState(recipe.morphology,recipe.appearance,recipe);
  }
  async function applyState(state:StudioMorphState,appearance:StudioAppearanceV1,
    recipe?:StudioRecipeV1):Promise<boolean>{
    const started=performance.now();
    const hadActive=!!active;
    validateStudioAppearance(appearance);
    if(disposed)return false;
    const current=++ticket;
    requestAbort?.abort();
    const abort=new AbortController();
    requestAbort=abort;
    const valid=()=>!disposed&&current===ticket&&!abort.signal.aborted;
    const faceOnly=!!active && rebuilding===0 &&
      JSON.stringify(state.body)===JSON.stringify(currentMorphology.body) &&
      JSON.stringify(state.shape)===JSON.stringify(currentMorphology.shape);
    if(faceOnly){
      try{
        const sameFace=JSON.stringify(state.face)===JSON.stringify(currentMorphology.face);
        const changed=sameFace||await active!.setFace(previewExpression(state.face,expression),valid);
        if(!changed||!valid())return false;
        applyStudioSkinMaterial(active!.human.mesh,appearance);
        currentAppearance=appearance;
        currentMorphology=state;
        currentRecipe=recipe??{...currentRecipe,morphology:state,appearance};
        if(!sameFace)posePreview?.invalidateSourceContact();
        if(!animation)posePreview?.refresh();
        if(!animation&&(isTwoHandEquipment(equipment)||isSwordShieldEquipment(equipment)||
          isBowEquipment(equipment)))refreshSword();
        if(hadActive)performanceMonitor.recordEdit(performance.now()-started);
        if(equipment==="none"||sword)onEditError("");
        return true;
      }catch(error){
        if(valid()){
          reportGripFailure(error);
          onEditError("This adjustment could not be applied. Your previous character remains available.");
        }
        return false;
      }
    }
    let incoming:StudioHumanModel|undefined;
    rebuilding++;
    try{
      initialize();
      const stages:Record<string,number>={};
      const reportStage=(stage:string,phase:"start"|"end",ms?:number):void=>{
        if(recipe&&valid())window.dispatchEvent(new CustomEvent(
          "trilok:studio:generation-stage",{
            detail:{stage,phase,durationMs:ms},
          }));
      };
      incoming=await buildStudioHuman(state,abort.signal,
        (stage,ms)=>{
          stages[stage]=(stages[stage]??0)+ms;
          reportStage(stage,"end",ms);
        },
        (stage,ms)=>{
          stages["source:"+stage]=(stages["source:"+stage]??0)+ms;
          reportStage("source:"+stage,"end",ms);
        },
        stage=>reportStage(stage,"start"));
      if(recipe)performanceMonitor.recordGeneration({
        elapsedMs:performance.now()-started,stages,
      });
      if(!valid()){incoming.dispose();return false;}
      const finalizeStarted=performance.now();
      reportStage("finalize","start");
      applyStudioSkinMaterial(incoming.human.mesh,appearance);
      if(expression!=="neutral") {
        const ok=await incoming.setFace(previewExpression(state.face,expression),valid);
        if(!ok||!valid()){incoming.dispose();return false;}
      }
      // New generated bodies must retain the selected archery state/draw;
      // otherwise failures are reported for a hidden reset-to-rest pose.
      const preview=new StudioPosePreview(incoming,{
        state:archeryFrame?"rest":archeryState,draw:archeryDraw,
      });
      try{preview.setGrip(equipment);preview.setPose(pose);}
      catch(error){preview.dispose();throw error;}
      if(!valid()){preview.dispose();incoming.dispose();return false;}
      const previous=active;
      const previousPose=posePreview;
      const selectedAnimation=animationId;
      animation?.dispose();animation=undefined;
      endRigCheck();
      disposeInspection();
      clearSword();
      scene.add(incoming.human.spike.character.root);
      active=incoming;
      statureMeters=measureStature(incoming);
      // Refit only when the framing changes noticeably (over 2%); small
      // height edits keep the user's own camera.
      const fittedScale=fitStudioView("three-quarter",statureMeters).scale;
      if(Math.abs(fittedScale-framedScale)>.02*framedScale&&!focusedArea){
        framedScale=fittedScale;
        resetView();
      }
      posePreview=preview;
      currentRecipe=recipe??{...currentRecipe,morphology:state,appearance};
      posePreviewArcheryState=archeryFrame?"rest":archeryState;
      if(selectedAnimation&&archeryFrame){
        try{animationId=null;showArcheryFrame();}
        catch(error){
          archeryFrame=false;animationId=null;
          preview.setGrip(equipment);preview.setPose(pose);
          refreshSword();
          onEditError("This body cannot use the current reference animation.");
        }
      }else if(selectedAnimation) {
        try{enterAnimation(selectedAnimation);}
        catch(error){
          animationId=null;
          preview.setGrip(equipment);preview.setPose(pose);
          refreshSword();
          onEditError("This body cannot use the current reference animation.");
        }
      }else refreshSword();
      currentMorphology=state;
      currentAppearance=appearance;
      previousPose?.dispose();
      previous?.dispose();
      refreshInspection();
      onReady();
      if(!hadActive)prepareRandomResources();
      if(hadActive)performanceMonitor.recordEdit(performance.now()-started);
      if(equipment==="none"||sword)onEditError("");
      reportStage("finalize","end",performance.now()-finalizeStarted);
      return true;
    }catch(error){
      incoming?.dispose();
      if(valid()){
        if(isTwoHandEquipment(equipment)||isBowEquipment(equipment)){
          const attempted=recipe??{...currentRecipe,morphology:state,appearance};
          reportGripFailure(error,attempted);
        }
        if(active)onEditError("This change could not be applied. The previous character has been preserved.");
        else onFailure("The character could not be opened. Check your connection and try again.");
      }
      return false;
    }finally{
      rebuilding--;
      if(requestAbort===abort)requestAbort=undefined;
    }
  }
  async function load():Promise<void> {
    if(disposed||loading)return;
    loading=true;
    const started=performance.now();
    try{
      if(await applyMorphology(currentMorphology))
        performanceMonitor.recordInitialLoad(performance.now()-started);
    }finally{loading=false;}
  }
  function dispose():void {
    contactOverlay?.dispose();
    if(disposed)return;
    disposed=true;ticket++;
    animation?.dispose();animation=undefined;
    clearSword();
    requestAbort?.abort();
    requestAbort=undefined;
    cancelAnimationFrame(raf);
    if(idlePreparation!==undefined)window.cancelIdleCallback(idlePreparation);
    if(idleTimeout!==undefined)clearTimeout(idleTimeout);
    resize?.disconnect();
    document.removeEventListener("visibilitychange",visibilityChanged);
    window.removeEventListener("trilok:studio:request-metrics",requestMetrics);
    if(poseForensicsEnabled)
      window.removeEventListener("trilok:studio:pose-forensic-capture",poseForensics);
    controls?.dispose();
    clearTap();pointers.clear();
    disposeInspection();
    posePreview?.dispose();
    active?.dispose();
    ground.geometry.dispose();
    (ground.material as THREE.Material).dispose();
    orientation.geometry.dispose();
    (orientation.material as THREE.Material).dispose();
    if(renderer){
      renderer.domElement.removeEventListener("keydown",onCanvasKey);
      renderer.domElement.removeEventListener("webglcontextlost",onLost);
      renderer.domElement.removeEventListener("webglcontextrestored",onRestored);
      renderer.domElement.removeEventListener("pointerdown",onPointerDown);
      renderer.domElement.removeEventListener("pointerup",onPointerUp);
      renderer.domElement.removeEventListener("pointercancel",onPointerCancel);
      renderer.domElement.removeEventListener("dblclick",onNativeDoubleClick);
      renderer.dispose();
      renderer.domElement.remove();
    }
  }
  return {load,applyMorphology,applyRecipe,setView,setLight,setOrthographic,
    focus,returnFromFocus,setPose,selectAnimation,playAnimation,seekAnimation,setAnimationSpeed,setAnimationLoop,setMovementPreviewSpeed,
    setMovementPreviewDirection,stepAnimation,resetAnimation,setEquipment,setThrowingItem,setMeleeLoadout,setThrowTarget,setUpperBodyMode,setPrivateUpperClip,
    setUpperBodyWeight,setStanceTransitionSeconds,setShieldStance,setArcheryState,setAuthoredBowStage,setArcheryDraw,setShieldType,setBowProfile,setBowCantStyle,setBowTiltStyle,setExpression,setInspection,setRigCheck,resetView,dispose};
}
