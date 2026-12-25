import {AnatomicalFK,type JointTarget} from "../characters/geometry/AnatomicalFK";
import {canonicalBodyMask,type SampledJointV1} from "@trilok/character-core";
import {anatomicalPoseById,resolveAnatomicalPose} from "../characters/geometry/AnatomicalPoseMatrix";
import {HumanPoseCorrectives} from "../characters/geometry/HumanPoseCorrectives";
/** Studio enables the C6.4 shoulder-cap fill for raised-arm poses. */
const STUDIO_CORRECTIVES={elevationFill:{
  amplitudeMeters:HumanPoseCorrectives.STUDIO_ELEVATION_FILL_METERS}} as const;
import {coordinateFacialJawPose} from "../characters/geometry/MakeHumanFacialTargets";
import type {StudioHumanModel} from "./StudioHumanModel";
import {calibrateGripSpreads,swordGripTargets,type GripSpreads} from "./StudioWeaponGrip";
import {isTwoHandEquipment,primaryHand,twoHandKind,solveTwoHandIK,type EquipmentChoice,type HandSide,
  type TwoHandIKResult} from "./StudioTwoHandGrip";
import {STUDIO_POSES,type StudioPose} from "./StudioInspection";
import {solveArcheryPose,isBowEquipment,type ArcheryPoseResult,
  type ArcheryState,type ArcheryTransitionGuide} from "./StudioArchery";
import {twoHandGripContactWorld} from "./StudioTwoHandGrip";
import {isSwordShieldEquipment,shieldHand,solveShieldPose,type ShieldPoseResult,
  type ShieldStance} from "./StudioShieldGrip";

/** One FK evaluator per owned human. Same calibrated rig and target matrix as Lab.
 * Nothing is written into morphology recipes, history or combat simulation. */
export class StudioPosePreview {
  private readonly fk:AnatomicalFK;
  private readonly spreads:Readonly<Record<"left"|"right",GripSpreads>>;
  private correctives?:HumanPoseCorrectives;
  private current:StudioPose="neutral";
  private grip:EquipmentChoice="none";
  private result:TwoHandIKResult|undefined;
  private shieldResult:ShieldPoseResult|undefined;
  private shieldStance:ShieldStance="guard";
  private archeryState:ArcheryState="rest";
  private archeryDraw=1;
  private archeryResult?:ArcheryPoseResult;
  /** Per-generated-character solved source endpoints. Do not recompute
   * expensive source-skinned contact fits on every partial slider change. */
  private archeryGuide?:Readonly<{
    pose:StudioPose;hand:"left"|"right";value:ArcheryTransitionGuide;
  }>;
  /** A failed nock/aim endpoint must also be remembered for this unchanged
   * generated character and pose. Otherwise each partial-draw input repeats
   * both expensive rejected endpoint fits before its own constrained solve.
   * This is a single bounded status record, never a cached posed-skin sample. */
  private archeryEndpointsAttempted?:Readonly<{
    pose:StudioPose;hand:"left"|"right";
  }>;
  get bowPoseResult():ArcheryPoseResult|undefined{return this.archeryResult;}
  setArcheryState(state:ArcheryState):void{
    this.archeryState=state;
    this.setPose(this.current);
  }
  setArcheryDraw(value:number):void{
    if(!Number.isFinite(value)||value<0||value>1)
      throw new Error("Invalid archery draw");
    if(value===this.archeryDraw)return;
    this.archeryDraw=value;
    // The slider interpolates partial draw only. Retain its value for a
    // later partial state without re-solving settled rest/nock/aim/release.
    if(isBowEquipment(this.grip)&&this.archeryState==="partial")
      this.setPose(this.current);
  }
  get shieldPoseResult():ShieldPoseResult|undefined{return this.shieldResult;}
  setShieldStance(stance:ShieldStance):void{
    if(!["guard","attack-ready","parry"].includes(stance))throw new Error("Unknown shield stance");
    this.shieldStance=stance;this.refresh();
  }
  get twoHandResult():TwoHandIKResult|undefined{return this.result;}
  setGrip(hand:EquipmentChoice):void{
    const canonicalHand=hand==="throwing-right"?"right":hand;
    if(canonicalHand!==this.grip){
      this.archeryGuide=undefined;
      this.archeryEndpointsAttempted=undefined;
    }
    this.grip=canonicalHand;
    this.setPose(this.current);
  }
  constructor(private readonly model:StudioHumanModel,
    archery?:Readonly<{state:ArcheryState;draw:number}>){
    if(archery){
      this.archeryState=archery.state;
      this.archeryDraw=archery.draw;
    }
    const h=model.human;
    this.fk=new AnatomicalFK(h.spike.graph,h.spike.bones,{
      jawTipWorldRest:h.jawTipWorldRest,
      forearmSkinBones:h.spike.forearmSkinBones,
      shoulderSkinBones:h.spike.shoulderSkinBones,
    });
    this.spreads={
      left:calibrateGripSpreads(h.spike.graph,h.spike.bones,this.fk.frames,"left"),
      right:calibrateGripSpreads(h.spike.graph,h.spike.bones,this.fk.frames,"right"),
    };
  }
  /** Contact constraints use this exact calibrated FK, never a duplicate rig. */
  get animationFrames(){return this.fk.frames;}
  /** C6.6 7b.0: the shared FK, for the Studio's rig check (it poses
   * through these calibrated freedoms and limits, never a second rig). */
  get rigFK():AnatomicalFK{return this.fk;}
  /** C6.6 7b.0: shows a rig-check pose through the same path as the
   * Studio's own poses: the FK, then the pose correctives (the raised-arm
   * shoulder fill), then the world matrices. */
  applyRigTargets(targets:readonly JointTarget[]):void{
    if(!this.correctives)this.correctives=new HumanPoseCorrectives(this.model.human,STUDIO_CORRECTIVES);
    this.fk.apply(targets);
    this.correctives.apply(targets);
    this.model.human.spike.character.root.updateWorldMatrix(true,true);
  }
  /** Shared C2/C5 anatomical pose owner during C6 base-clip playback. */
  applyAnimationSamples(samples: readonly {
    readonly jointId: string;
    readonly rotation?: readonly [number, number, number, number];
    readonly translation?: readonly [number, number, number];
  }[]): void {
    if (!this.correctives) this.correctives = new HumanPoseCorrectives(this.model.human,STUDIO_CORRECTIVES);
    // One world pass covers FK and the corrective shoulder probes. The
    // correctives change morph weights only, so this is the completed pose.
    this.fk.applyRestDeltas(samples,false);
    this.model.human.spike.character.root.updateWorldMatrix(true, true);
    this.correctives.applyAnimationSamples(samples);
  }
  /** The skin helpers and correctives to bones something else has posed (the
   * ragdoll): the same pose through the same FK, the pelvis left where it is. */
  syncSkin():void{
    const {graph,bones}=this.model.human.spike,root=bones.get(graph.joints[0]!.id)!,at=root.position.clone();
    this.applyAnimationSamples(this.capturePose());
    root.position.copy(at);root.updateMatrixWorld(true);
  }
  /** The whole pose the bones have now, whatever put them there. */
  capturePose():SampledJointV1[]{
    const {graph,bones}=this.model.human.spike;
    return graph.joints.map(j=>{
      const q=this.fk.frames.get(j.id)!.rest.clone().invert().multiply(bones.get(j.id)!.quaternion).normalize();
      return {jointId:j.id,rotation:[q.x,q.y,q.z,q.w] as const};
    });
  }
  /** Capture the already C5-constrained pose as canonical local rest deltas.
   * Contact solvers run once per equipment/character change, not per frame.
   * Reuse the actual FK bones and the same skinned contact-calibrated sockets. */
  captureUpperBodyPose():readonly SampledJointV1[] {
    const graph=this.model.human.spike.graph;
    const allowed=new Set(canonicalBodyMask(graph,"upper-body"));
    return graph.joints.filter(j=>allowed.has(j.id)).map(j=>{
      const frame=this.fk.frames.get(j.id);
      const bone=this.model.human.spike.bones.get(j.id);
      if(!frame||!bone)throw new Error("Missing upper-body FK landmark "+j.id);
      const q=frame.rest.clone().invert().multiply(bone.quaternion).normalize();
      return {jointId:j.id,rotation:[q.x,q.y,q.z,q.w] as const};
    });
  }
  /** Rights-cleared internal procedural preparation reference, not a Kevin FBX.
   * All controls stay within existing calibrated C5 FK limits. */
  prepareCastingOrThrowing(kind:"cast-one"|"cast-two"|"throw-stone"|"throw-spear",
    hand:"left"|"right"="right"):readonly SampledJointV1[]{
    this.setGrip("none");
    this.setPose("neutral");
    const controls:JointTarget[]=[];
    const add=(side:"left"|"right",role:string,motion:JointTarget["motion"],angle:number)=>{
      const joint=this.model.human.spike.graph.joints.find(j=>j.role===role+"_"+side);
      const freedom=joint&&this.fk.frames.get(joint.id)?.freedoms.get(motion);
      if(!joint||!freedom)throw new Error("Missing preparation FK freedom "+role);
      controls.push({jointId:joint.id,motion,
        radians:Math.max(freedom.min,Math.min(freedom.max,angle))});
    };
    // Canonical left is +X (C1 faces +Z); the sign mirrors physical X.
    const mirrored=(side:"left"|"right")=>side==="left"?1:-1;
    const both=kind==="cast-two";
    const throwing=kind.startsWith("throw-");
    for(const side of ["left","right"] as const){
      const active=side===hand||both;
      if(!active)continue;
      const sign=mirrored(side);
      add(side,"clavicle","flexion",throwing?.12:.16);
      add(side,"shoulder","abduction",throwing?.47:.40);
      add(side,"shoulder","flexion",throwing?-.36:.75);
      add(side,"shoulder","rotation",sign*(throwing?.32:.22));
      add(side,"elbow","flexion",throwing?1.35:1.08);
      add(side,"wrist","flexion",throwing?-.12:.16);
    }
    this.fk.apply(controls);
    this.correctives?.apply(controls);
    this.model.human.spike.character.root.updateWorldMatrix(true,true);
    return this.captureUpperBodyPose();
  }
  setPose(id:StudioPose):void{
    if(!Object.hasOwn(STUDIO_POSES,id))throw new Error("Unknown preview pose");
    if(id!==this.current){
      this.archeryGuide=undefined;
      this.archeryEndpointsAttempted=undefined;
    }
    const human=this.model.human;
    const commands=resolveAnatomicalPose(anatomicalPoseById(id),
      human.spike.graph,this.fk);
    const dual=isSwordShieldEquipment(this.grip);
    const singleHand:HandSide=this.grip==="right"?"right":"left";
    const grip=this.grip==="none"||isTwoHandEquipment(this.grip)||isBowEquipment(this.grip)?[]:
      isSwordShieldEquipment(this.grip)?(()=>{
        const swordSide=this.grip.endsWith("right")?"right":"left";
        const offhand=shieldHand(swordSide);
        return [...swordGripTargets(human.spike.graph,swordSide,this.spreads[swordSide]),
          ...swordGripTargets(human.spike.graph,offhand,this.spreads[offhand])];
      })():swordGripTargets(human.spike.graph,singleHand,this.spreads[singleHand]);
    const covered=new Set(grip.map(c=>c.jointId+"/"+c.motion));
    const composed=[...commands.filter(c=>!covered.has(c.jointId+"/"+c.motion)),...grip];
    const jaw=human.spike.graph.joints.find(j=>j.role==="jaw")?.id;
    const effective=coordinateFacialJawPose(composed,jaw,this.model.sourceJawOpeningRadians);
    if(!this.correctives&&(isTwoHandEquipment(this.grip)||dual||isBowEquipment(this.grip)||
      id!=="neutral"&&commands.some(c=>human.spike.graph.joints.some(j=>
        j.id===c.jointId&&/^(shoulder|hip)_/.test(j.role))))){
      this.correctives=new HumanPoseCorrectives(human,STUDIO_CORRECTIVES);
    }
    // C3 presentation morphs must not change source geometry while C5
    // re-solves authoritative anatomical FK/contact. A preceding aim state
    // otherwise leaves shoulder-corrective influences active and makes the
    // next refresh depend on the previously viewed state.
    this.correctives?.apply([]);
    this.result=undefined;
    this.shieldResult=undefined;
    this.archeryResult=undefined;
    if(isBowEquipment(this.grip)){
      const hand=this.grip.endsWith("right")?"right":"left";
      if(this.archeryGuide?.pose!==id||this.archeryGuide.hand!==hand)
        this.archeryGuide=undefined;
      if(this.archeryEndpointsAttempted?.pose!==id||
        this.archeryEndpointsAttempted.hand!==hand)
        this.archeryEndpointsAttempted=undefined;
      if(this.archeryState==="partial"&&!this.archeryGuide&&
        !this.archeryEndpointsAttempted){
        // Endpoints are solved with the same legal FK and strict source-skin
        // contact gates as normal preview states. No manufactured hand pose.
        const nock=solveArcheryPose(this.model,this.fk,effective,hand,"nock",1);
        const nockGrip=nock.reachable?
          twoHandGripContactWorld(this.model,hand).clone():undefined;
        const aim=solveArcheryPose(this.model,this.fk,effective,hand,"aim",1);
        const aimGrip=aim.reachable?
          twoHandGripContactWorld(this.model,hand).clone():undefined;
        if(nockGrip&&aimGrip)
          this.archeryGuide={pose:id,hand,value:{
            nock:{commands:nock.commands,gripWorld:nockGrip},
            aim:{commands:aim.commands,gripWorld:aimGrip},
          }};
        // Remember even unreachable endpoints: the next distinct slider
        // amount still undergoes its own full IK/source-skin validation.
        this.archeryEndpointsAttempted={pose:id,hand};
      }
      this.archeryResult=solveArcheryPose(this.model,this.fk,effective,
        hand,this.archeryState,this.archeryDraw,this.archeryGuide?.value);
    }else if(dual){
      const swordSide=this.grip.endsWith("right")?"right":"left";
      this.shieldResult=solveShieldPose(this.model,this.fk,effective,
        shieldHand(swordSide),this.shieldStance);
    }else if(isTwoHandEquipment(this.grip)){
      this.result=solveTwoHandIK(this.model,this.fk,effective,primaryHand(this.grip)!,twoHandKind(this.grip));
      // No second arm snap on unreachable targets; the solver restores the
      // input pose and returns a descriptive status without changing the root.
    }else this.fk.apply(effective);
    this.correctives?.apply(this.result?.reachable?this.result.commands:
      this.shieldResult?.commands??this.archeryResult?.commands??effective);
    human.spike.character.root.updateWorldMatrix(true,true);
    this.current=id;
  }
  /** Invalidate calibrated source contacts after in-place face/source edits.
   * Regeneration creates a new preview and needs no explicit invalidation. */
  invalidateSourceContact():void{
    this.archeryGuide=undefined;
    this.archeryEndpointsAttempted=undefined;
  }
  /** Re-evaluate the same generated source without discarding valid endpoints.
   * Explicit source edits must call invalidateSourceContact() first. */
  refresh():void{this.setPose(this.current);}
  dispose():void{
    this.result=undefined;
    this.shieldResult=undefined;
    this.archeryResult=undefined;
    this.archeryGuide=undefined;
    this.archeryEndpointsAttempted=undefined;
    this.fk.apply([]);
    this.correctives?.dispose();
  }
}
