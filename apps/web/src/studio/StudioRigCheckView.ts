import * as THREE from "three";
import type {OrbitControls} from "three/addons/controls/OrbitControls.js";
import type {AnatomicalHuman} from "../characters/geometry/AnatomicalTemplate";
import type {AnatomicalMotion} from "../characters/geometry/AnatomicalFK";
import type {StudioPosePreview} from "./StudioPosePreview";
import {RigCheckPose,RIG_LIMBS,deformationColors,posedPositions,skeletonIndex,skinHealth,weightColors,
  type RigFreedomView,type RigLimb,type RigSolve} from "./StudioRigCheck";

/**
 * C6.6 7b.0: the Studio's rig check in the viewport (owner, 18 Dec: check
 * the rig by hand as in Blender; production-grade controls, accessibility
 * and UX). Joint handles to select, hand and foot targets to drag (or move
 * by keyboard), and the skin shown plain, as one bone's weights, or as
 * stretch and compression against the rest pose. Presentation only.
 */
export type RigView="skin"|"weights"|"deform";
export interface RigJointInfo{readonly jointId:string;readonly role:string;readonly label:string}
export interface RigCheckState{
  readonly joints:readonly RigJointInfo[];
  /** The selected joint; `limb` when it is a wrist or ankle, whose target
   * (IK) and rotations (FK) are the same selection. */
  readonly selected:(RigJointInfo&{readonly freedoms:readonly RigFreedomView[];readonly limb:RigLimb|null})|null;
  readonly view:RigView;
  readonly health:{readonly vertices:number;readonly unweighted:number;readonly badSum:number};
  readonly weights:{readonly bone:string;readonly influenced:number;readonly maxWeight:number}|null;
  readonly deform:{readonly maxStretch:number;readonly maxCompress:number;readonly over10:number}|null;
  readonly lastSolve:RigSolve|null;
  readonly dragging:RigLimb|null;
}
export const RIG_VIEW_CONFIG={
  /** Joint handle and target sizes (m). */
  jointRadius:.016,targetRadius:.034,
  /** Keyboard nudge of a target (m). */
  nudgeMeters:.02,
  /** The deformation view is measured at most this often while posing (ms). */
  deformEveryMs:120,
  /** Handles: deep blue joints and an orange selection (a colour-blind-safe
   * pair that stands out on skin), cyan hand and foot targets. */
  colors:{joint:0x2952cc,selected:0xff7a1a,target:0x00c2d1,targetActive:0xffffff},
};

const SIDE_LABEL=(role:string)=>role.endsWith("_left")?" (left)":role.endsWith("_right")?" (right)":"";
const ROLE_LABEL=(role:string)=>{
  const base=role.replace(/_(left|right)$/,"").replace(/_/g," ");
  return base.charAt(0).toUpperCase()+base.slice(1)+SIDE_LABEL(role);
};
/** Joints offered for selection: the body, not every finger segment (the
 * first knuckle of each finger is kept). */
const pickable=(role:string)=>!role.startsWith("finger_")||role.endsWith("_0");

export class StudioRigCheckView{
  readonly pose:RigCheckPose;
  private readonly group=new THREE.Group();
  private readonly jointMeshes=new Map<string,THREE.Mesh>();
  private readonly targetMeshes=new Map<RigLimb,THREE.Mesh>();
  private readonly materials:THREE.Material[]=[];
  private readonly geometries:THREE.BufferGeometry[]=[];
  private readonly joints:RigJointInfo[];
  private readonly rest:Float32Array;
  private readonly originalMaterial:THREE.Material|THREE.Material[];
  private viewMaterial:THREE.MeshLambertMaterial|null=null;
  private selected:string|null=null;
  private view:RigView="skin";
  private weightsInfo:RigCheckState["weights"]=null;
  private deformInfo:RigCheckState["deform"]=null;
  private lastSolve:RigSolve|null=null;
  private drag:{limb:RigLimb;plane:THREE.Plane;pointerId:number}|null=null;
  private pending:{limb:RigLimb;at:THREE.Vector3}|null=null;
  private deformDirty=false;
  private deformAt=0;
  private readonly health:RigCheckState["health"];
  private readonly raycaster=new THREE.Raycaster();
  private disposed=false;

  constructor(private readonly o:{
    scene:THREE.Scene;camera:()=>THREE.Camera;canvas:HTMLCanvasElement;controls:OrbitControls;
    human:AnatomicalHuman;preview:StudioPosePreview;onChange:(state:RigCheckState)=>void;
  }){
    const spike=o.human.spike;
    this.pose=new RigCheckPose(spike.graph,o.preview.rigFK,spike.bones,t=>o.preview.applyRigTargets(t));
    this.pose.reset();
    this.joints=spike.graph.joints.filter(j=>pickable(j.role)&&o.preview.rigFK.frames.get(j.id)?.freedoms.size)
      .map(j=>({jointId:j.id,role:j.role,label:ROLE_LABEL(j.role)}));
    this.originalMaterial=o.human.mesh.material;
    this.rest=this.measurePositions();
    const h=skinHealth(o.human.mesh.geometry);
    this.health={vertices:h.vertices,unweighted:h.unweighted,badSum:h.badSum};
    this.buildHandles();
    o.scene.add(this.group);
    o.canvas.addEventListener("pointerdown",this.onDown,{capture:true});
    o.canvas.addEventListener("pointermove",this.onMove,{capture:true});
    o.canvas.addEventListener("pointerup",this.onUp,{capture:true});
    o.canvas.addEventListener("pointercancel",this.onUp,{capture:true});
    this.emit();
  }
  // ---- Commands (the panel and keyboard use these) ----
  select(jointId:string|null):void{
    if(jointId!==null&&!this.joints.some(j=>j.jointId===jointId))return;
    this.selected=jointId;
    this.refreshHandles();
    if(this.view==="weights")this.showWeights();
    this.emit();
  }
  /** Selects a hand or foot: its target and its wrist or ankle joint are
   * one selection (a target covers its joint on screen). */
  selectLimb(limb:RigLimb):void{const id=this.pose.effectorJoint(limb);if(id)this.select(id);}
  /** Sets one freedom of the selected (or given) joint, clamped to its limit. */
  set(motion:AnatomicalMotion,radians:number,jointId=this.selected):void{
    if(!jointId)return;
    this.pose.set(jointId,motion,radians);
    this.changed();
  }
  resetJoint():void{if(this.selected){this.pose.reset(this.selected);this.changed();}}
  resetAll():void{this.pose.reset();this.lastSolve=null;this.changed();}
  /** Moves a hand or foot target by keyboard, in the camera's frame. */
  nudge(limb:RigLimb,right:number,up:number,toward:number):void{
    const cam=this.o.camera(),at=this.pose.effector(limb).getWorldPosition(new THREE.Vector3());
    const r=new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld,0);
    const u=new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld,1);
    const f=new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld,2);
    const s=RIG_VIEW_CONFIG.nudgeMeters;
    at.addScaledVector(r,right*s).addScaledVector(u,up*s).addScaledVector(f,toward*s);
    this.placeLimb(limb,at);
  }
  /** Places a hand or foot at a world point (the drag and review use this). */
  placeLimb(limb:RigLimb,at:THREE.Vector3):RigSolve{
    const r=this.pose.solve(limb,at);
    this.lastSolve=r;
    this.changed();
    return r;
  }
  setView(view:RigView):void{
    this.view=view;
    if(view==="skin")this.restoreMaterial();
    else if(view==="weights")this.showWeights();
    else{this.deformDirty=true;this.showDeformation();}
    this.emit();
  }
  /** Each frame: handles follow the bones; the deformation view keeps up. */
  update(now=performance.now()):void{
    if(this.disposed)return;
    if(this.pending){const p=this.pending;this.pending=null;this.placeLimb(p.limb,p.at);}
    const v=new THREE.Vector3();
    for(const [id,mesh] of this.jointMeshes)mesh.position.copy(this.o.human.spike.bones.get(id)!.getWorldPosition(v));
    for(const [limb,mesh] of this.targetMeshes)if(this.drag?.limb!==limb)mesh.position.copy(this.pose.effector(limb).getWorldPosition(v));
    if(this.view==="deform"&&this.deformDirty&&now-this.deformAt>=RIG_VIEW_CONFIG.deformEveryMs)this.showDeformation(now);
  }
  /** Where a joint handle or limb target is on screen (client pixels); for
   * scripted review of the pointer path. */
  screenOf(handle:string):{x:number;y:number}|null{
    const mesh=this.targetMeshes.get(handle as RigLimb)??this.jointMeshes.get(handle);
    if(!mesh)return null;
    const p=mesh.position.clone().project(this.o.camera()),r=this.o.canvas.getBoundingClientRect();
    return {x:r.left+(p.x+1)/2*r.width,y:r.top+(1-p.y)/2*r.height};
  }
  state():RigCheckState{
    const sel=this.selected?this.joints.find(j=>j.jointId===this.selected)!:null;
    return {joints:this.joints,selected:sel?{...sel,freedoms:this.pose.freedoms(sel.jointId),limb:this.pose.limbOf(sel.jointId)??null}:null,view:this.view,
      health:this.health,weights:this.view==="weights"?this.weightsInfo:null,deform:this.view==="deform"?this.deformInfo:null,
      lastSolve:this.lastSolve,dragging:this.drag?.limb??null};
  }
  dispose():void{
    if(this.disposed)return;
    this.disposed=true;
    const c=this.o.canvas;
    c.removeEventListener("pointerdown",this.onDown,{capture:true});
    c.removeEventListener("pointermove",this.onMove,{capture:true});
    c.removeEventListener("pointerup",this.onUp,{capture:true});
    c.removeEventListener("pointercancel",this.onUp,{capture:true});
    this.o.controls.enabled=true;
    this.restoreMaterial();
    this.group.removeFromParent();
    for(const m of this.materials)m.dispose();
    for(const g of this.geometries)g.dispose();
  }
  // ---- Internals ----
  private changed():void{this.deformDirty=true;if(this.view==="weights")this.refreshHandles();this.emit();}
  private emit():void{if(!this.disposed)this.o.onChange(this.state());}
  private measurePositions():Float32Array{
    this.o.human.spike.character.root.updateWorldMatrix(true,true);
    this.o.human.mesh.skeleton.update();
    this.o.human.sourceSkinFidelity?.update();
    return posedPositions(this.o.human.mesh);
  }
  private buildHandles():void{
    const c=RIG_VIEW_CONFIG;
    const jointGeo=new THREE.SphereGeometry(c.jointRadius,12,8),targetGeo=new THREE.OctahedronGeometry(c.targetRadius);
    this.geometries.push(jointGeo,targetGeo);
    for(const j of this.joints){
      const m=new THREE.MeshBasicMaterial({color:c.colors.joint,depthTest:false,transparent:true,opacity:.9});
      this.materials.push(m);
      const mesh=new THREE.Mesh(jointGeo,m);
      mesh.renderOrder=10;mesh.userData.jointId=j.jointId;
      this.jointMeshes.set(j.jointId,mesh);this.group.add(mesh);
    }
    for(const limb of RIG_LIMBS){
      const m=new THREE.MeshBasicMaterial({color:c.colors.target,depthTest:false,transparent:true,opacity:.75,wireframe:true});
      this.materials.push(m);
      const mesh=new THREE.Mesh(targetGeo,m);
      mesh.renderOrder=11;mesh.userData.limb=limb;
      this.targetMeshes.set(limb,mesh);this.group.add(mesh);
    }
    this.update();
  }
  private refreshHandles():void{
    const c=RIG_VIEW_CONFIG.colors;
    for(const [id,mesh] of this.jointMeshes){
      const on=id===this.selected;
      (mesh.material as THREE.MeshBasicMaterial).color.setHex(on?c.selected:c.joint);
      mesh.scale.setScalar(on?1.6:1);
    }
    for(const [limb,mesh] of this.targetMeshes)
      (mesh.material as THREE.MeshBasicMaterial).color.setHex(this.drag?.limb===limb?c.targetActive:c.target);
  }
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
  private ray(e:PointerEvent):void{
    const rect=this.o.canvas.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),this.o.camera());
  }
  private readonly onDown=(e:PointerEvent):void=>{
    if(this.disposed||e.button>0)return;
    this.ray(e);
    const targets=this.raycaster.intersectObjects([...this.targetMeshes.values()],false);
    const joints=targets.length?[]:this.raycaster.intersectObjects([...this.jointMeshes.values()],false);
    const hit=targets[0]??joints[0];
    if(!hit)return;
    // The rig check takes this press: no orbit, no focus tap.
    e.stopImmediatePropagation();e.preventDefault();
    if(hit.object.userData.limb){
      const limb=hit.object.userData.limb as RigLimb;
      const normal=new THREE.Vector3();this.o.camera().getWorldDirection(normal);
      // Pressing a target selects its wrist or ankle too, so the joint the
      // diamond covers can be rotated (owner, 18 Dec).
      const joint=this.pose.effectorJoint(limb);
      if(joint&&this.joints.some(j=>j.jointId===joint))this.selected=joint;
      this.drag={limb,plane:new THREE.Plane().setFromNormalAndCoplanarPoint(normal,hit.object.position),pointerId:e.pointerId};
      this.o.controls.enabled=false;
      this.o.canvas.setPointerCapture?.(e.pointerId);
      this.refreshHandles();this.emit();
    }else this.select(hit.object.userData.jointId as string);
  };
  private readonly onMove=(e:PointerEvent):void=>{
    if(!this.drag||e.pointerId!==this.drag.pointerId)return;
    e.stopImmediatePropagation();
    this.ray(e);
    const at=this.raycaster.ray.intersectPlane(this.drag.plane,new THREE.Vector3());
    if(at){this.targetMeshes.get(this.drag.limb)!.position.copy(at);this.pending={limb:this.drag.limb,at};}
  };
  private readonly onUp=(e:PointerEvent):void=>{
    if(!this.drag||e.pointerId!==this.drag.pointerId)return;
    e.stopImmediatePropagation();
    this.drag=null;
    this.o.controls.enabled=true;
    this.refreshHandles();this.emit();
  };
}
