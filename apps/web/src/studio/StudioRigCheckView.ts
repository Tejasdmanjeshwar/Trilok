import * as THREE from "three";
import type {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {TransformControls} from "three/addons/controls/TransformControls.js";
import type {AnatomicalHuman} from "../characters/geometry/AnatomicalTemplate";
import type {AnatomicalMotion} from "../characters/geometry/AnatomicalFK";
import type {StudioPosePreview} from "./StudioPosePreview";
import {RigCheckPose,RIG_AIMS,RIG_CHECK_CONFIG,RIG_LIMBS,deformationColors,posedPositions,skeletonIndex,skinHealth,weightColors,
  type RigAim,type RigAimSolve,type RigFreedomView,type RigLimb,type RigSolve} from "./StudioRigCheck";
import {REVERSE_FOOT_CONFIG,type FootControls} from "../characters/geometry/ReverseFoot";
import {PoseActionLog,poseDegrees,type PoseJointChange,type PoseLogInput,type PoseLogVia} from "./StudioPoseLog";

/**
 * C6.6 7b.0: posing by hand in the Studio's viewport (owner, 18 Dec: check
 * the rig by hand as in Blender; production-grade control, accessibility
 * and UX; then the standard control set and an easy gizmo).
 *
 * Controls (the industry's humanoid set: Unity's four IK goals with
 * look-at and hints, Rigify/HumanIK's body and chest controls):
 *  - hands and feet (held in place once moved; both feet start planted);
 *  - elbow and knee direction targets (pole / hint targets);
 *  - hips (centre of gravity) with pelvis tilt;
 *  - chest aim and head look-at;
 *  - automatic shoulder follow (scapulohumeral rhythm).
 * A gizmo moves the selected control (G) or rotates the selected joint (R)
 * along an axis; a control can also be dragged freely on the view plane.
 * Every value stays inside the calibrated limits. Presentation only.
 * Every action by hand goes into `log` (StudioPoseLog), with what it changed;
 * resetting the whole pose starts a new log.
 */
/** A heel lift smaller than this is not reported (degrees). */
export const HEEL_LIFT_SHOWN_DEGREES=.5;
export type RigView="skin"|"weights"|"deform";
export type RigPole=`pole_${RigLimb}`;
export type RigHandle=RigLimb|RigAim|RigPole|"hips";
export type RigGizmoMode="translate"|"rotate";
export interface RigFootState extends FootControls{
  readonly limb:RigLimb;readonly planted:boolean;
  readonly pivot:"heel"|"flat"|"ball"|"tip"|null;
  /** Each control's range (rad). */
  readonly limits:{readonly [K in "roll"|"bank"|"swivel"|"toes"]:{readonly min:number;readonly max:number}};
  /** Roll taken on the ball before the foot goes up onto its tips (rad). */
  readonly ballRadians:number;
  /** Roll the heel took on its own: the ankle out of bend (rad). */
  readonly heelLift:number;
}
export interface RigJointInfo{readonly jointId:string;readonly role:string;readonly label:string}
export interface RigHandleInfo{readonly id:RigHandle;readonly label:string;readonly group:string}
export type RigResult=
  |{readonly kind:"limb";readonly solve:RigSolve}
  |{readonly kind:"pole";readonly solve:RigSolve}
  |{readonly kind:"aim";readonly solve:RigAimSolve}
  |{readonly kind:"body";readonly feet:readonly RigSolve[];
    /** How far the planted legs held the hips short of the move (m). */
    readonly heldBackMeters:number;
    /** Feet whose heels lifted on their own, the ankle out of bend (rad). */
    readonly heelLifts?:readonly {readonly limb:RigLimb;readonly radians:number}[]}
  |{readonly kind:"rotate";readonly label:string;readonly offDegrees:number};
export interface RigCheckState{
  readonly joints:readonly RigJointInfo[];
  readonly handles:readonly RigHandleInfo[];
  /** The selected joint; `handle` is its control when it has one (a wrist
   * and its hand target, an elbow and its direction target, the pelvis and
   * the hips...): one selection. */
  readonly selected:(RigJointInfo&{readonly freedoms:readonly RigFreedomView[];readonly handle:RigHandle|null})|null;
  readonly view:RigView;
  readonly gizmo:{readonly mode:RigGizmoMode;readonly canMove:boolean;readonly canRotate:boolean};
  readonly held:{readonly limbs:readonly RigLimb[];readonly poles:readonly RigLimb[];readonly aims:readonly RigAim[]};
  readonly body:{readonly offsetMeters:readonly [number,number,number];readonly forward:number;readonly side:number;
    readonly forwardLimits:{readonly min:number;readonly max:number};readonly sideLimits:{readonly min:number;readonly max:number}};
  readonly autoClavicle:boolean;
  /** Each foot's sole (the reverse foot): planted or free, its roll (rad),
   * the pivot carrying it, and the roll's range. */
  readonly feet:readonly RigFootState[];
  readonly health:{readonly vertices:number;readonly unweighted:number;readonly badSum:number};
  readonly weights:{readonly bone:string;readonly influenced:number;readonly maxWeight:number}|null;
  readonly deform:{readonly maxStretch:number;readonly maxCompress:number;readonly over10:number}|null;
  /** The result of the last action, and goals it released. */
  readonly last:RigResult|null;
  readonly released:readonly string[];
  /** What a pointer is moving now: a control, a joint (rotate gizmo), or nothing. */
  readonly dragging:RigHandle|"joint"|null;
}
export const RIG_VIEW_CONFIG={
  /** Handle sizes (m). */
  jointRadius:.016,targetRadius:.034,poleRadius:.026,aimRadius:.03,hipsRadius:.15,
  /** Where direction targets and aims sit when not yet placed (m): ahead of
   * the knee, out from the elbow, ahead of the head and chest. */
  kneePoleMeters:.5,elbowPoleMeters:.35,headAimMeters:.8,chestAimMeters:.7,
  /** Keyboard nudge (m). */
  nudgeMeters:.02,
  /** Gizmo size (three.js units of its own scale). */
  gizmoSize:.75,
  /** The deformation view is measured at most this often while posing (ms). */
  deformEveryMs:120,
  /** Handles: deep blue joints and an orange selection (a colour-blind-safe
   * pair that stands out on skin); cyan hands, feet and hips; violet
   * direction targets; yellow aims. Shapes differ too: diamonds, pyramids,
   * balls and a ring. */
  colors:{joint:0x2952cc,selected:0xff7a1a,target:0x00c2d1,pole:0xb07cff,aim:0xf5c518,active:0xffffff},
};

const SIDE_LABEL=(role:string)=>role.endsWith("_left")?" (left)":role.endsWith("_right")?" (right)":"";
const ROLE_LABEL=(role:string)=>{
  const base=role.replace(/_(left|right)$/,"").replace(/_/g," ");
  return base.charAt(0).toUpperCase()+base.slice(1)+SIDE_LABEL(role);
};
const LIMB_LABEL:Record<RigLimb,string>={hand_left:"Left hand",hand_right:"Right hand",foot_left:"Left foot",foot_right:"Right foot"};
const POLE_LABEL:Record<RigLimb,string>={hand_left:"Left elbow direction",hand_right:"Right elbow direction",foot_left:"Left knee direction",foot_right:"Right knee direction"};
const AIM_LABEL:Record<RigAim,string>={chest:"Chest aim",head:"Head look-at"};
export const RIG_HANDLES:readonly RigHandleInfo[]=[
  {id:"hips",label:"Hips (centre of gravity)",group:"Body"},
  {id:"chest",label:AIM_LABEL.chest,group:"Body"},
  {id:"head",label:AIM_LABEL.head,group:"Body"},
  ...RIG_LIMBS.map(l=>({id:l,label:LIMB_LABEL[l],group:"Hands and feet"})),
  ...RIG_LIMBS.map(l=>({id:`pole_${l}` as RigPole,label:POLE_LABEL[l],group:"Elbow and knee direction"})),
];
export const rigGoalLabel=(goal:string)=>LIMB_LABEL[goal as RigLimb]??AIM_LABEL[goal as RigAim]??goal;
/** TransformControls' pointer methods take a normalised pointer (its own
 * DOM handlers build one); the published types say PointerEvent. */
type GizmoPointer={x:number;y:number;button:number};
type GizmoDriver={pointerHover(p:GizmoPointer):void;pointerDown(p:GizmoPointer):void;pointerMove(p:GizmoPointer):void;pointerUp(p:GizmoPointer):void};
const drive=(g:TransformControls)=>g as unknown as GizmoDriver;
const DEG=180/Math.PI;
const isPole=(h:RigHandle):h is RigPole=>h.startsWith("pole_");
const poleLimb=(h:RigPole)=>h.slice(5) as RigLimb;
/** Joints offered for selection: the body, not every finger segment (the
 * first knuckle of each finger is kept). */
const pickable=(role:string)=>!role.startsWith("finger_")||role.endsWith("_0");

export class StudioRigCheckView{
  readonly pose:RigCheckPose;
  /** What was done by hand since posing began or the pose was last reset. */
  readonly log=new PoseActionLog();
  private readonly group=new THREE.Group();
  private readonly jointMeshes=new Map<string,THREE.Mesh>();
  private readonly handleMeshes=new Map<RigHandle,THREE.Mesh>();
  private readonly materials:THREE.Material[]=[];
  private readonly geometries:THREE.BufferGeometry[]=[];
  private readonly lines:THREE.LineSegments;
  private readonly joints:RigJointInfo[];
  private readonly rest:Float32Array;
  private readonly originalMaterial:THREE.Material|THREE.Material[];
  private readonly gizmo:TransformControls;
  private readonly proxy=new THREE.Object3D();
  private gizmoMode:RigGizmoMode="rotate";
  private gizmoPointer:number|null=null;
  private viewMaterial:THREE.MeshLambertMaterial|null=null;
  private selected:string|null=null;
  private view:RigView="skin";
  private weightsInfo:RigCheckState["weights"]=null;
  private deformInfo:RigCheckState["deform"]=null;
  private last:RigResult|null=null;
  private released:string[]=[];
  private drag:{handle:RigHandle;plane:THREE.Plane;pointerId:number;offset:THREE.Vector3}|null=null;
  private pending:(()=>void)|null=null;
  private deformDirty=false;
  private deformAt=0;
  private readonly health:RigCheckState["health"];
  private readonly raycaster=new THREE.Raycaster();
  private disposed=false;
  /** How the current action came in, and which press it belongs to. */
  private via:PoseLogVia="panel";
  private gesture=0;
  private acting=false;
  private emitHeld=false;

  constructor(private readonly o:{
    scene:THREE.Scene;camera:()=>THREE.Camera;canvas:HTMLCanvasElement;controls:OrbitControls;
    human:AnatomicalHuman;preview:StudioPosePreview;onChange:(state:RigCheckState)=>void;
  }){
    const spike=o.human.spike;
    this.pose=new RigCheckPose(spike.graph,o.preview.rigFK,spike.bones,t=>o.preview.applyRigTargets(t));
    this.pose.reset();
    this.joints=spike.graph.joints.filter(j=>pickable(j.role)&&(o.preview.rigFK.frames.get(j.id)?.freedoms.size||j.parentId===null))
      .map(j=>({jointId:j.id,role:j.role,label:j.parentId===null?"Pelvis (hips)":ROLE_LABEL(j.role)}));
    this.originalMaterial=o.human.mesh.material;
    this.rest=this.measurePositions();
    const h=skinHealth(o.human.mesh.geometry);
    this.health={vertices:h.vertices,unweighted:h.unweighted,badSum:h.badSum};
    this.plant();
    // The gizmo is driven from this view's own pointer handlers (no DOM
    // listeners of its own), so a gizmo press never orbits or taps.
    // Built on the canvas, then disconnected at once (its own listeners would
    // orbit-fight this view's); its dispose() expects the element.
    this.gizmo=new TransformControls(o.camera(),o.canvas);
    this.gizmo.disconnect();
    this.gizmo.setSize(RIG_VIEW_CONFIG.gizmoSize);
    this.gizmo.addEventListener("objectChange",this.onGizmoChange);
    o.scene.add(this.proxy,this.gizmo.getHelper());
    const lineGeo=new THREE.BufferGeometry();
    lineGeo.setAttribute("position",new THREE.BufferAttribute(new Float32Array(6*6),3));
    const lineMat=new THREE.LineDashedMaterial({color:0xd7dde2,dashSize:.03,gapSize:.02,depthTest:false,transparent:true,opacity:.7});
    this.geometries.push(lineGeo);this.materials.push(lineMat);
    this.lines=new THREE.LineSegments(lineGeo,lineMat);this.lines.renderOrder=9;this.lines.frustumCulled=false;
    this.group.add(this.lines);
    this.buildHandles();
    o.scene.add(this.group);
    const c=o.canvas;
    c.addEventListener("pointerdown",this.onDown,{capture:true});
    c.addEventListener("pointermove",this.onMove,{capture:true});
    c.addEventListener("pointerup",this.onUp,{capture:true});
    c.addEventListener("pointercancel",this.onUp,{capture:true});
    c.addEventListener("keydown",this.onKey);
    this.emit();
  }
  // ---- Commands (the panel and keyboard use these) ----
  select(jointId:string|null):void{
    if(jointId!==null&&!this.joints.some(j=>j.jointId===jointId))return;
    if(jointId!==this.selected)this.act({action:"select",target:jointId?this.jointLabel(jointId):"nothing",key:"select:"+jointId},()=>{});
    this.selected=jointId;
    if(jointId&&!this.handleOf(jointId)&&this.gizmoMode==="translate")this.gizmoMode="rotate";
    if(jointId&&!this.canRotate(jointId)&&this.handleOf(jointId))this.gizmoMode="translate";
    this.refreshHandles();this.attachGizmo();
    if(this.view==="weights")this.showWeights();
    this.emit();
  }
  /** Selects a control: it and its joint are one selection; the gizmo moves it. */
  selectHandle(handle:RigHandle):void{
    const joint=this.jointOfHandle(handle);
    this.gizmoMode="translate";
    this.select(joint);
  }
  setGizmoMode(mode:RigGizmoMode):void{
    if(!this.selected)return;
    if(mode==="translate"&&!this.handleOf(this.selected))return;
    if(mode==="rotate"&&!this.canRotate(this.selected))return;
    if(mode!==this.gizmoMode)this.act({action:"gizmo",target:mode==="translate"?"Move":"Rotate",key:"gizmo"},()=>{});
    this.gizmoMode=mode;this.attachGizmo();this.emit();
  }
  /** Sets one freedom of the selected (or given) joint, clamped to its limit. */
  set(motion:AnatomicalMotion,radians:number,jointId=this.selected):void{
    if(!jointId)return;
    const label=`${this.jointLabel(jointId)} ${motion}`;
    this.act({action:"set",target:label,key:"set:"+jointId+"/"+motion},()=>{
      const r=this.pose.set(jointId,motion,radians);
      this.released=r.released;this.last=null;
      return `to ${poseDegrees(r.value)}°${Math.abs(r.value-radians)>1e-6?` (asked ${poseDegrees(radians)}°: held at its limit)`:""}`;
    });
  }
  resetJoint():void{
    const id=this.selected;if(!id)return;
    this.act({action:"reset joint",target:this.jointLabel(id),key:"reset:"+id},()=>{this.pose.reset(id);this.released=[];this.last=null;});
  }
  /** Back to rest with both feet planted; the log starts again. */
  resetAll():void{
    this.pose.reset();this.plant();this.last=null;this.released=[];
    this.log.clear("whole pose reset to rest, both feet planted");
    this.changed();
  }
  /** Holds both feet where they are now. */
  plantFeet():void{this.act({action:"plant",target:"both feet",key:"plant"},()=>{this.plant();this.last=null;});}
  release(goal:RigLimb|RigAim):void{
    this.act({action:"release",target:rigGoalLabel(goal),key:"release:"+goal},()=>{this.pose.release(goal);this.pose.solveAll();this.released=[];this.last=null;});
  }
  clearPole(limb:RigLimb):void{
    this.act({action:"clear direction",target:POLE_LABEL[limb],key:"clearPole:"+limb},()=>{this.pose.setPole(limb,null);this.pose.solveAll();this.last=null;});
  }
  /** Rolls a planted foot (rad): back onto the heel, forward onto the ball
   * with the toes planted, then onto the toe tips. */
  setFootRoll(limb:RigLimb,roll:number,action="roll"):void{this.setFoot(limb,{roll},action);}
  /** Sets a planted foot's controls: roll, bank, swivel (and its pivot),
   * the toes. `action` names it in the log ("roll", "bank", "reset foot"). */
  setFoot(limb:RigLimb,next:Partial<FootControls>,action=Object.keys(next).join(" and ")):void{
    this.act({action,target:rigGoalLabel(limb),key:action+":"+limb},()=>{
      this.pose.setFoot(limb,next);
      this.last={kind:"limb",solve:this.pose.solveAll().limbs.get(limb)!};
      const f=this.pose.footOf(limb);
      return `to roll ${poseDegrees(f.roll)}° (${f.pivot==="flat"?"flat":"on the "+f.pivot}), bank ${poseDegrees(f.bank)}°, swivel ${poseDegrees(f.swivel)}° on the ${f.swivelPivot}, toes ${poseDegrees(f.toes)}°`;
    });
  }
  /** Keeps a foot's sole and toes planted, or lets them go (the foot's
   * position stays held). */
  setFootPlanted(limb:RigLimb,on:boolean):void{
    this.act({action:on?"plant sole":"free sole",target:rigGoalLabel(limb),key:"sole:"+limb},()=>{this.pose.setFootPlanted(limb,on);this.last=null;});
  }
  setAutoClavicle(on:boolean):void{
    this.act({action:on?"turn on":"turn off",target:"shoulders follow the arms",key:"clavicle"},()=>{this.pose.autoClavicle=on;this.pose.solveAll();this.last=null;});
  }
  setBodyTilt(tilt:{forward?:number;side?:number}):void{
    const which=tilt.forward!==undefined?"forward":"side",v=tilt.forward??tilt.side??0;
    this.act({action:"tilt",target:`pelvis ${which==="forward"?"back to forward":"left to right"}`,key:"tilt:"+which},()=>{
      this.pose.setBody(tilt);this.last=this.bodyResult();return `to ${poseDegrees(v)}°`;
    });
  }
  centreBody():void{
    this.act({action:"centre",target:"Hips",key:"centre"},()=>{this.pose.setBody({offset:new THREE.Vector3(),forward:0,side:0});this.last=this.bodyResult();});
  }
  /** Moves a control by keyboard, in the camera's frame. */
  nudge(handle:RigHandle,right:number,up:number,toward:number):void{
    const cam=this.o.camera(),at=this.handlePosition(handle);
    const r=new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld,0);
    const u=new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld,1);
    const f=new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld,2);
    const s=RIG_VIEW_CONFIG.nudgeMeters;
    at.addScaledVector(r,right*s).addScaledVector(u,up*s).addScaledVector(f,toward*s);
    this.moveHandleAs(handle,at,"nudge");
  }
  /** Places a control at a world point (drags, the gizmo and review use this). */
  moveHandle(handle:RigHandle,at:THREE.Vector3):RigResult{return this.moveHandleAs(handle,at,"move");}
  private moveHandleAs(handle:RigHandle,at:THREE.Vector3,action:string):RigResult{
    return this.act({action,target:RIG_HANDLES.find(h=>h.id===handle)!.label,key:"move:"+handle},()=>{
      this.placeHandle(handle,at);return `to (${at.toArray().map(v=>v.toFixed(3)).join(", ")}) m`;
    })&&this.last!;
  }
  private placeHandle(handle:RigHandle,at:THREE.Vector3):void{
    const p=this.pose;
    if(handle==="hips"){p.setBody({offset:p.bodyOffsetFor(at)});this.last=this.bodyResult();}
    else if(isPole(handle)){
      const limb=poleLimb(handle);p.setPole(limb,at);
      this.last={kind:"pole",solve:p.solveAll().limbs.get(limb)!};
    }else if(RIG_AIMS.includes(handle as RigAim))this.last={kind:"aim",solve:p.aimAt(handle as RigAim,at)};
    else this.last={kind:"limb",solve:p.solve(handle as RigLimb,at)};
    this.released=[];
  }
  /** Places a hand or foot at a world point. */
  placeLimb(limb:RigLimb,at:THREE.Vector3):RigSolve{
    const r=this.moveHandle(limb,at);
    return (r as {solve:RigSolve}).solve;
  }
  /** Turns the selected joint to a world orientation (the rotate gizmo). */
  rotateJoint(jointId:string,world:THREE.Quaternion):void{
    this.act({action:"rotate",target:this.jointLabel(jointId),key:"rotate:"+jointId},()=>{
      const r=this.pose.rotateTo(jointId,world);
      this.released=r.released;
      this.last={kind:"rotate",label:this.jointLabel(jointId),offDegrees:r.offDegrees};
    });
  }
  setView(view:RigView):void{
    if(view!==this.view)this.act({action:"view",target:view,key:"view"},()=>{});
    this.view=view;
    if(view==="skin")this.restoreMaterial();
    else if(view==="weights")this.showWeights();
    else{this.deformDirty=true;this.showDeformation();}
    this.emit();
  }
  /** Each frame: run the latest drag step, place the handles, keep the gizmo
   * on its joint, keep the deformation view current. */
  update(now=performance.now()):void{
    if(this.disposed)return;
    if(this.pending){const p=this.pending;this.pending=null;p();}
    const v=new THREE.Vector3();
    for(const [id,mesh] of this.jointMeshes)mesh.position.copy(this.o.human.spike.bones.get(id)!.getWorldPosition(v));
    for(const [h,mesh] of this.handleMeshes)if(this.drag?.handle!==h)mesh.position.copy(this.handlePosition(h));
    this.updateLines();
    this.gizmo.camera=this.o.camera();
    if(!this.gizmo.dragging)this.syncProxy();
    if(this.view==="deform"&&this.deformDirty&&now-this.deformAt>=RIG_VIEW_CONFIG.deformEveryMs)this.showDeformation(now);
  }
  state():RigCheckState{
    const sel=this.selected?this.joints.find(j=>j.jointId===this.selected)!:null;
    const p=this.pose,b=p.body,cfg=RIG_CHECK_CONFIG.body;
    return {joints:this.joints,handles:RIG_HANDLES,
      selected:sel?{...sel,freedoms:p.freedoms(sel.jointId),handle:this.handleOf(sel.jointId)}:null,
      view:this.view,
      gizmo:{mode:this.gizmoMode,canMove:!!sel&&!!this.handleOf(sel.jointId),canRotate:!!sel&&this.canRotate(sel.jointId)},
      held:{limbs:[...p.held.keys()],poles:[...p.heldPoles.keys()],aims:[...p.heldAims.keys()]},
      body:{offsetMeters:b.offset.toArray() as [number,number,number],forward:b.forward,side:b.side,forwardLimits:cfg.forwardTilt,sideLimits:cfg.sideTilt},
      autoClavicle:p.autoClavicle,
      feet:(["foot_left","foot_right"] as RigLimb[]).map(limb=>{const f=p.footOf(limb),r=REVERSE_FOOT_CONFIG;
        return {limb,...f,limits:{roll:r.roll,bank:r.bank,swivel:r.swivel,toes:r.toes}};}),
      health:this.health,weights:this.view==="weights"?this.weightsInfo:null,deform:this.view==="deform"?this.deformInfo:null,
      last:this.last,released:this.released,dragging:this.drag?.handle??(this.gizmo.dragging&&sel?(this.gizmoMode==="translate"&&this.handleOf(sel.jointId))||"joint":null)};
  }
  /** Where a joint or control is on screen (client pixels); for scripted
   * review of the pointer path. */
  screenOf(handle:string):{x:number;y:number}|null{
    const mesh=this.handleMeshes.get(handle as RigHandle)??this.jointMeshes.get(handle);
    if(!mesh)return null;
    const p=mesh.position.clone().project(this.o.camera()),r=this.o.canvas.getBoundingClientRect();
    return {x:r.left+(p.x+1)/2*r.width,y:r.top+(1-p.y)/2*r.height};
  }
  /** Where the gizmo's centre plus `meters` along a world axis is on screen;
   * for scripted review. */
  gizmoScreen(axis:"x"|"y"|"z",meters:number):{x:number;y:number}{
    const at=this.proxy.position.clone();at[axis]+=meters;
    const p=at.project(this.o.camera()),r=this.o.canvas.getBoundingClientRect();
    return {x:r.left+(p.x+1)/2*r.width,y:r.top+(1-p.y)/2*r.height};
  }
  /** The pose as it is now, for the end of a shared log: held goals, the
   * hips, the settings, and every joint away from rest. */
  poseSummary():string[]{
    const p=this.pose,v=(x:THREE.Vector3)=>`(${x.toArray().map(n=>n.toFixed(3)).join(", ")}) m`;
    const held=[...p.held].map(([l,at])=>{const f=p.footOf(l);
      return `${l} at ${v(at)}${f.planted?`, sole planted: roll ${poseDegrees(f.roll)}° (${f.pivot}), bank ${poseDegrees(f.bank)}°, swivel ${poseDegrees(f.swivel)}° on the ${f.swivelPivot}, toes ${poseDegrees(f.toes)}°${f.heelLift*DEG>=HEEL_LIFT_SHOWN_DEGREES?`, heel lifted ${poseDegrees(f.heelLift)}° on its own (ankle out of bend)`:""}`:l.startsWith("foot")?", sole free":""}`;});
    const poles=[...p.heldPoles].map(([l,at])=>`${l} direction at ${v(at)}`);
    const aims=[...p.heldAims].map(([a,at])=>`${a} aim at ${v(at)}`);
    const angles=p.targets().filter(t=>Math.abs(t.radians)*DEG>=.05).map(t=>`${this.jointLabel(t.jointId)} ${t.motion} ${poseDegrees(t.radians)}°${this.limitOf(t.jointId,t.motion)?` (at ${this.limitOf(t.jointId,t.motion)})`:""}`);
    return ["Pose now:",
      `   held: ${[...held,...poles,...aims].join("; ")||"nothing"}`,
      `   hips: ${this.bodyText()}`,
      `   shoulders follow the arms: ${p.autoClavicle?"on":"off"}; view: ${this.view}; selected: ${this.selected?this.jointLabel(this.selected):"nothing"}`,
      `   skin: ${this.health.vertices} vertices, ${this.health.unweighted} unweighted, ${this.health.badSum} with weights not summing to 1`,
      `   joints away from rest (${angles.length}): ${angles.join("; ")||"none"}`];
  }
  dispose():void{
    if(this.disposed)return;
    this.disposed=true;
    const c=this.o.canvas;
    c.removeEventListener("pointerdown",this.onDown,{capture:true});
    c.removeEventListener("pointermove",this.onMove,{capture:true});
    c.removeEventListener("pointerup",this.onUp,{capture:true});
    c.removeEventListener("pointercancel",this.onUp,{capture:true});
    c.removeEventListener("keydown",this.onKey);
    c.style.cursor="";
    this.o.controls.enabled=true;
    this.gizmo.removeEventListener("objectChange",this.onGizmoChange);
    this.gizmo.detach();this.gizmo.getHelper().removeFromParent();this.gizmo.dispose();
    this.proxy.removeFromParent();
    this.restoreMaterial();
    this.group.removeFromParent();
    for(const m of this.materials)m.dispose();
    for(const g of this.geometries)g.dispose();
  }
  // ---- Internals ----
  private changed():void{this.deformDirty=true;this.refreshHandles();this.emit();}
  private emit():void{
    if(this.disposed)return;
    if(this.acting){this.emitHeld=true;return;}
    this.o.onChange(this.state());
  }
  /** Runs one action by hand and logs it with every joint angle it changed;
   * the panel hears of it once, after the log has it. `run` may return the
   * detail (what was asked, in words). */
  private act(a:Pick<PoseLogInput,"action"|"target"|"key">,run:()=>string|void):true{
    if(this.acting){run();return true;}
    const before=this.angles(),body=this.bodyText(),last=this.last;
    this.acting=true;
    let detail:string|void;
    try{detail=run();}
    finally{this.acting=false;}
    const gestured=this.via==="pointer"||this.via==="gizmo";
    const bodyNow=this.bodyText();
    this.log.record({...a,via:this.via,gesture:gestured?this.gesture:undefined,detail:detail||undefined,
      result:this.last!==last?this.last:null,released:this.released,changes:this.diff(before,this.angles()),
      body:bodyNow!==body?bodyNow:undefined});
    const pose=a.action!=="select"&&a.action!=="gizmo"&&a.action!=="view";
    if(pose)this.changed();
    if(this.emitHeld||pose){this.emitHeld=false;this.emit();}
    return true;
  }
  /** Runs a step that came from a pointer: a drag or a gizmo turn. */
  private by(via:PoseLogVia,run:()=>void):void{
    const was=this.via;this.via=via;
    try{run();}finally{this.via=was;}
  }
  private angles():Map<string,number>{return new Map(this.pose.targets().map(t=>[t.jointId+"\n"+t.motion,t.radians]));}
  private diff(a:Map<string,number>,b:Map<string,number>):PoseJointChange[]{
    const out:PoseJointChange[]=[];
    for(const k of new Set([...a.keys(),...b.keys()])){
      const from=a.get(k)??0,to=b.get(k)??0;
      if(Math.abs(to-from)<1e-7)continue;
      const [jointId,motion]=k.split("\n") as [string,string];
      out.push({joint:this.jointLabel(jointId),motion,from,to,limit:this.limitOf(jointId,motion)});
    }
    return out;
  }
  private limitOf(jointId:string,motion:string):"min"|"max"|null{
    const f=this.pose.freedoms(jointId).find(x=>x.motion===motion);
    if(!f?.pinned)return null;
    return Math.abs(f.radians-f.min)<Math.abs(f.radians-f.max)?"min":"max";
  }
  private jointLabel(jointId:string):string{
    return this.joints.find(j=>j.jointId===jointId)?.label??(jointId===this.pose.rootJoint?"Pelvis (hips)":ROLE_LABEL(this.pose.roleOf(jointId)));
  }
  private bodyText():string{
    const b=this.pose.body,[x,y,z]=b.offset.toArray().map(v=>(v*100).toFixed(1).replace(/^-0\.0$/,"0.0"));
    return `offset (${x}, ${y}, ${z}) cm (left, up, forward), tilt forward ${poseDegrees(b.forward)}°, side ${poseDegrees(b.side)}°`;
  }
  private plant():void{this.pose.plantFoot("foot_left");this.pose.plantFoot("foot_right");this.pose.solveAll();}
  private bodyResult():RigResult{
    const r=this.pose.solveAll();
    const feet=[...r.limbs.values()].filter(s=>s.limb.startsWith("foot"));
    const heelLifts=feet.map(s=>({limb:s.limb,radians:this.pose.footOf(s.limb).heelLift})).filter(l=>l.radians*DEG>=HEEL_LIFT_SHOWN_DEGREES);
    return {kind:"body",feet,heldBackMeters:this.pose.heldBackMeters,...(heelLifts.length?{heelLifts}:{})};
  }
  private joint(role:string):string{return this.pose.joint(role)!;}
  /** A joint's control, if it has one. */
  private handleOf(jointId:string):RigHandle|null{
    if(jointId===this.pose.rootJoint)return "hips";
    const role=this.pose.roleOf(jointId);
    if(role==="chest"||role==="head")return role;
    const limb=this.pose.limbOf(jointId);if(limb)return limb;
    const pole=this.pose.poleLimbOf(jointId);if(pole)return `pole_${pole}`;
    return null;
  }
  private jointOfHandle(handle:RigHandle):string{
    if(handle==="hips")return this.pose.rootJoint;
    if(handle==="chest"||handle==="head")return this.joint(handle);
    if(isPole(handle))return this.pose.poleJoint(poleLimb(handle));
    return this.pose.effectorJoint(handle)!;
  }
  private canRotate(jointId:string):boolean{
    return jointId===this.pose.rootJoint||!!this.o.preview.rigFK.frames.get(jointId)?.freedoms.size;
  }
  private forwardWorld():THREE.Vector3{
    const parent=this.o.human.spike.bones.get(this.pose.rootJoint)!.parent;
    return new THREE.Vector3(0,0,1).applyQuaternion(parent?.getWorldQuaternion(new THREE.Quaternion())??new THREE.Quaternion());
  }
  private boneAt(jointId:string):THREE.Vector3{return this.o.human.spike.bones.get(jointId)!.getWorldPosition(new THREE.Vector3());}
  /** A control's position: its goal when held, else where it rests on the body. */
  private handlePosition(h:RigHandle):THREE.Vector3{
    const p=this.pose,c=RIG_VIEW_CONFIG;
    if(h==="hips")return this.boneAt(p.rootJoint);
    if(h==="chest"||h==="head"){
      const held=p.heldAims.get(h);if(held)return held.clone();
      return this.boneAt(this.joint(h)).addScaledVector(p.facingOf(h),h==="head"?c.headAimMeters:c.chestAimMeters);
    }
    if(isPole(h)){
      const limb=poleLimb(h),held=p.heldPoles.get(limb);if(held)return held.clone();
      const mid=this.boneAt(p.poleJoint(limb));
      if(limb.startsWith("foot"))return mid.addScaledVector(this.forwardWorld(),c.kneePoleMeters);
      const side=limb.endsWith("_left")?"left":"right";
      const base=this.boneAt(this.joint("shoulder_"+side)),end=p.effector(limb).getWorldPosition(new THREE.Vector3());
      const out=mid.clone().sub(base.add(end).multiplyScalar(.5));
      if(out.lengthSq()<1e-6)out.copy(this.forwardWorld()).negate();
      return mid.addScaledVector(out.normalize(),c.elbowPoleMeters);
    }
    return p.held.get(h)?.clone()??p.effector(h).getWorldPosition(new THREE.Vector3());
  }
  private isHeld(h:RigHandle):boolean{
    const p=this.pose;
    if(h==="hips")return true;
    if(h==="chest"||h==="head")return p.heldAims.has(h);
    if(isPole(h))return p.heldPoles.has(poleLimb(h));
    return p.held.has(h);
  }
  private measurePositions():Float32Array{
    this.o.human.spike.character.root.updateWorldMatrix(true,true);
    this.o.human.mesh.skeleton.update();
    this.o.human.sourceSkinFidelity?.update();
    return posedPositions(this.o.human.mesh);
  }
  private buildHandles():void{
    const c=RIG_VIEW_CONFIG;
    const jointGeo=new THREE.SphereGeometry(c.jointRadius,12,8);
    const shapes={
      limb:new THREE.OctahedronGeometry(c.targetRadius),
      pole:new THREE.TetrahedronGeometry(c.poleRadius),
      aim:new THREE.IcosahedronGeometry(c.aimRadius,0),
      hips:new THREE.TorusGeometry(c.hipsRadius,.012,8,40).rotateX(Math.PI/2),
    };
    this.geometries.push(jointGeo,...Object.values(shapes));
    for(const j of this.joints){
      const m=new THREE.MeshBasicMaterial({color:c.colors.joint,depthTest:false,transparent:true,opacity:.9});
      this.materials.push(m);
      const mesh=new THREE.Mesh(jointGeo,m);
      mesh.renderOrder=10;mesh.userData.jointId=j.jointId;
      this.jointMeshes.set(j.jointId,mesh);this.group.add(mesh);
    }
    for(const info of RIG_HANDLES){
      const h=info.id;
      const kind=h==="hips"?"hips":isPole(h)?"pole":h==="chest"||h==="head"?"aim":"limb";
      const m=new THREE.MeshBasicMaterial({color:c.colors.target,depthTest:false,transparent:true,opacity:.8,wireframe:kind!=="hips"});
      this.materials.push(m);
      const mesh=new THREE.Mesh(shapes[kind],m);
      mesh.renderOrder=11;mesh.userData.handle=h;mesh.userData.kind=kind;
      this.handleMeshes.set(h,mesh);this.group.add(mesh);
    }
    this.refreshHandles();
    this.update();
  }
  private refreshHandles():void{
    const c=RIG_VIEW_CONFIG.colors,selHandle=this.selected?this.handleOf(this.selected):null;
    for(const [id,mesh] of this.jointMeshes){
      const on=id===this.selected;
      (mesh.material as THREE.MeshBasicMaterial).color.setHex(on?c.selected:c.joint);
      mesh.scale.setScalar(on?1.6:1);
    }
    for(const [h,mesh] of this.handleMeshes){
      const m=mesh.material as THREE.MeshBasicMaterial,kind=mesh.userData.kind as string;
      const base=kind==="pole"?c.pole:kind==="aim"?c.aim:c.target;
      m.color.setHex(this.drag?.handle===h?c.active:h===selHandle?c.selected:base);
      // Held controls are solid; free ones are faint.
      m.opacity=this.isHeld(h)||h===selHandle?.95:.45;
      mesh.scale.setScalar(h===selHandle?1.25:1);
    }
  }
  private updateLines():void{
    const attr=this.lines.geometry.getAttribute("position") as THREE.BufferAttribute;
    let i=0;
    const seg=(a:THREE.Vector3,b:THREE.Vector3)=>{attr.setXYZ(i++,a.x,a.y,a.z);attr.setXYZ(i++,b.x,b.y,b.z);};
    for(const limb of RIG_LIMBS)seg(this.handleMeshes.get(`pole_${limb}`)!.position,this.boneAt(this.pose.poleJoint(limb)));
    for(const aim of RIG_AIMS)seg(this.handleMeshes.get(aim)!.position,this.boneAt(this.joint(aim)));
    attr.needsUpdate=true;
    this.lines.computeLineDistances();
  }
  private attachGizmo():void{
    if(!this.selected){this.gizmo.detach();return;}
    this.gizmo.setMode(this.gizmoMode);
    this.gizmo.setSpace(this.gizmoMode==="rotate"?"local":"world");
    this.syncProxy();
    if(this.gizmo.object!==this.proxy)this.gizmo.attach(this.proxy);
  }
  /** The gizmo sits on the selected control (move) or joint (rotate). */
  private syncProxy():void{
    if(!this.selected)return;
    const h=this.handleOf(this.selected);
    if(this.gizmoMode==="translate"&&h){this.proxy.position.copy(this.handlePosition(h));this.proxy.quaternion.identity();}
    else{
      const bone=this.o.human.spike.bones.get(this.selected)!;
      bone.getWorldPosition(this.proxy.position);bone.getWorldQuaternion(this.proxy.quaternion);
    }
    this.proxy.updateMatrixWorld();
  }
  private readonly onGizmoChange=():void=>{
    const joint=this.selected;if(!joint)return;
    if(this.gizmoMode==="translate"){
      const h=this.handleOf(joint);if(!h)return;
      const at=this.proxy.position.clone();
      this.pending=()=>this.by("gizmo",()=>this.moveHandle(h,at));
    }else{
      const q=this.proxy.quaternion.clone();
      this.pending=()=>this.by("gizmo",()=>this.rotateJoint(joint,q));
    }
  };
  private useColors(colors:Float32Array):void{
    const g=this.o.human.mesh.geometry;
    // The ramps are sRGB: convert to the renderer's linear working space and
    // skip tone mapping, so the body shows the legend's colours.
    const c=new THREE.Color();
    for(let i=0;i<colors.length;i+=3){
      c.setRGB(colors[i]!,colors[i+1]!,colors[i+2]!,THREE.SRGBColorSpace);
      colors[i]=c.r;colors[i+1]=c.g;colors[i+2]=c.b;
    }
    g.setAttribute("color",new THREE.BufferAttribute(colors,3));
    if(!this.viewMaterial){
      this.viewMaterial=new THREE.MeshLambertMaterial({vertexColors:true,toneMapped:false});
      this.o.human.mesh.material=this.viewMaterial;
    }
  }
  private restoreMaterial():void{
    const mesh=this.o.human.mesh;
    mesh.material=this.originalMaterial;
    if(mesh.geometry.getAttribute("color"))mesh.geometry.deleteAttribute("color");
    this.viewMaterial?.dispose();this.viewMaterial=null;
  }
  private showWeights():void{
    const mesh=this.o.human.mesh,id=this.selected;
    const bone=id?this.o.human.spike.bones.get(id):undefined;
    const i=bone?skeletonIndex(mesh,bone):-1;
    const w=weightColors(mesh.geometry,i);
    this.weightsInfo={bone:id?this.joints.find(j=>j.jointId===id)!.label:"none (select a joint)",influenced:w.influenced,maxWeight:w.maxWeight};
    this.useColors(w.colors);
  }
  private showDeformation(now=performance.now()):void{
    const d=deformationColors(this.o.human.mesh.geometry,this.rest,this.measurePositions());
    this.deformInfo={maxStretch:d.maxStretch,maxCompress:d.maxCompress,over10:d.over10};
    this.useColors(d.colors);
    this.deformDirty=false;this.deformAt=now;
    this.emit();
  }
  private ndc(e:PointerEvent):{x:number;y:number;button:number}{
    const rect=this.o.canvas.getBoundingClientRect();
    return {x:(e.clientX-rect.left)/rect.width*2-1,y:-(e.clientY-rect.top)/rect.height*2+1,button:e.button};
  }
  private pick(e:PointerEvent):THREE.Intersection|undefined{
    const p=this.ndc(e);
    this.raycaster.setFromCamera(new THREE.Vector2(p.x,p.y),this.o.camera());
    const handles=this.raycaster.intersectObjects([...this.handleMeshes.values()].filter(m=>m.userData.kind!=="hips"),false);
    if(handles[0])return handles[0];
    const joints=this.raycaster.intersectObjects([...this.jointMeshes.values()],false);
    if(joints[0])return joints[0];
    return this.raycaster.intersectObject(this.handleMeshes.get("hips")!,false)[0];
  }
  private readonly onDown=(e:PointerEvent):void=>{
    if(this.disposed||e.button>0)return;
    const p=this.ndc(e);
    // The gizmo first: an axis or ring under the pointer takes the press.
    if(this.gizmo.object){
      this.gizmo.camera=this.o.camera();
      drive(this.gizmo).pointerHover(p);
      if(this.gizmo.axis!==null){
        drive(this.gizmo).pointerDown(p);
        if(this.gizmo.dragging){
          this.gesture++;
          e.stopImmediatePropagation();e.preventDefault();
          this.gizmoPointer=e.pointerId;this.o.controls.enabled=false;
          this.o.canvas.setPointerCapture?.(e.pointerId);
          this.emit();return;
        }
      }
    }
    const hit=this.pick(e);
    if(!hit)return;
    // Posing takes this press: no orbit, no focus tap.
    e.stopImmediatePropagation();e.preventDefault();
    const handle=hit.object.userData.handle as RigHandle|undefined;
    if(handle){
      this.gesture++;
      this.by("pointer",()=>this.selectHandle(handle));
      const normal=new THREE.Vector3();this.o.camera().getWorldDirection(normal);
      const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,hit.object.position);
      const grab=this.raycaster.ray.intersectPlane(plane,new THREE.Vector3())??hit.object.position.clone();
      this.drag={handle,plane,pointerId:e.pointerId,offset:hit.object.position.clone().sub(grab)};
      this.o.controls.enabled=false;
      this.o.canvas.setPointerCapture?.(e.pointerId);
      this.refreshHandles();this.emit();
    }else this.by("pointer",()=>this.select(hit.object.userData.jointId as string));
  };
  private readonly onMove=(e:PointerEvent):void=>{
    if(this.gizmoPointer===e.pointerId){
      e.stopImmediatePropagation();
      drive(this.gizmo).pointerMove(this.ndc(e));
      return;
    }
    if(this.drag&&e.pointerId===this.drag.pointerId){
      e.stopImmediatePropagation();
      const p=this.ndc(e);
      this.raycaster.setFromCamera(new THREE.Vector2(p.x,p.y),this.o.camera());
      const at=this.raycaster.ray.intersectPlane(this.drag.plane,new THREE.Vector3());
      if(at){
        at.add(this.drag.offset);
        const h=this.drag.handle;
        this.handleMeshes.get(h)!.position.copy(at);
        this.pending=()=>this.by("pointer",()=>this.moveHandle(h,at));
      }
      return;
    }
    // Hover: the gizmo lights the axis under the pointer; the cursor says
    // what a press would do.
    if(e.pointerType==="mouse"&&!this.disposed){
      const p=this.ndc(e);
      if(this.gizmo.object){this.gizmo.camera=this.o.camera();drive(this.gizmo).pointerHover(p);}
      const hit=this.gizmo.axis!==null?undefined:this.pick(e);
      this.o.canvas.style.cursor=this.gizmo.axis!==null?"move":hit?.object.userData.handle?"grab":hit?"pointer":"";
    }
  };
  private readonly onUp=(e:PointerEvent):void=>{
    if(this.gizmoPointer===e.pointerId){
      e.stopImmediatePropagation();
      drive(this.gizmo).pointerUp(this.ndc(e));
      this.gizmoPointer=null;this.o.controls.enabled=true;
      this.emit();
      return;
    }
    if(!this.drag||e.pointerId!==this.drag.pointerId)return;
    e.stopImmediatePropagation();
    this.drag=null;
    this.o.controls.enabled=true;
    this.refreshHandles();this.emit();
  };
  /** Blender's keys on the viewport: G moves, R rotates, Escape clears. */
  private readonly onKey=(e:KeyboardEvent):void=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    const k=e.key.toLowerCase();
    if(k==="g"){this.by("keys",()=>this.setGizmoMode("translate"));e.preventDefault();}
    else if(k==="r"){this.by("keys",()=>this.setGizmoMode("rotate"));e.preventDefault();}
    else if(e.key==="Escape"&&this.selected){this.by("keys",()=>this.select(null));e.preventDefault();}
  };
}
