import * as THREE from "three";
import {solveTwoBoneKnee,type FootPlantCommand,type FootPlantObservation, type FootSupportRegion, type AnatomicalGraphV1} from "@trilok/character-core";
import type {SemanticCharacter} from "../characters/runtime/SemanticCharacter";
import type {JointFrame,JointFreedom} from "../characters/geometry/AnatomicalFK";

/**
 * Reusable presentation-only foot contact pass. An explicit ground-height
 * callback permits a future simulation-provided terrain sampler. It cannot
 * set actor world position or decide collisions.
 */
export interface GroundContactSurface {
  /** Simulation/collision-owned height query in world metres; undefined is unknown. */
  heightAt(x:number,z:number): number | undefined;
}
export interface GroundContactMetrics {
  readonly plantedFeet:number;
  readonly maxAnchorSlipMeters:number;
  readonly maxPenetrationMeters:number;
  readonly unreachableFeet:number;
  /** Actual deformed skin was available for this many feet (0–2). */
  readonly sampledSoleFeet?:number;
  /** Pose-only vertical pelvis correction, never actor/root translation. */
  readonly pelvisOffsetMeters?:number;
  /** Contact-eligibility diagnostics; these are observations, not plant markers. */
  readonly nearestSoleGapMeters?:number;
  readonly nearestSoleSpeedMetersPerSecond?:number;
  readonly nearGroundFeet?:number;
  /** Measured minimum world-space sole speed while physically near terrain.
   * Undefined means no foot reached the near-ground region on this sample. */
  readonly minimumNearGroundSpeedMetersPerSecond?:number;
  /** Source/contact-eligible feet before anatomical safety rejection. */
  readonly eligibleStanceFeet?:number;
  readonly rawSolePenetrationMeters?:number;
  /** Explicit rejected-anchor residual, retained so safety fallback cannot
   * make invalid IK contacts disappear from performance/quality evidence. */
  readonly rejectedAnchorSlipMeters?:number;
  /** Per-frame C5 stationary-contact refusal causes, for rendered QA. */
  readonly staticRejections?:Readonly<{
    sourceDelta:number;analyticReach:number;rawSolve:number;filteredSolve:number;
    latched:number;pelvisSettling:number;
  }>;
  readonly staticSolve?:readonly {
    side:"left"|"right";
    sourcePenetrationMeters:number;
    finalPenetrationMeters:number;
    hipCorrectionRadians:number;
    kneeCorrectionRadians:number;
    anchorSlipMeters:number;
  }[];
}
/** Immutable, diagnostic-only view of the actual posed contact region. */
export interface FootContactSnapshot {
  readonly side:"left"|"right";
  readonly worldPoint:readonly [number,number,number];
  readonly worldAnchor:readonly [number,number,number];
  readonly planted:boolean;
  readonly blend:number;
  readonly skinned:boolean;
}
interface FootChain {
  hip:THREE.Object3D;
  knee:THREE.Object3D;
  /** Per-morphology calibrated C5 joints, not arbitrary CCD axes. */
  hipFlex?:JointFreedom;
  hipAbduct?:JointFreedom;
  kneeFlex?:JointFreedom;
  ankleFlex?:JointFreedom;
  ankle:THREE.Object3D;
  toe:THREE.Object3D;
  anchor:THREE.Vector3;
  previous:THREE.Vector3;
  readonly beforeHip:THREE.Quaternion;
  readonly beforeKnee:THREE.Quaternion;
  readonly beforeAnkle:THREE.Quaternion;
  soleOffset:number;
  /** Two measured skin vertices, calibrated once per regenerated morphology. */
  samples:readonly {mesh:THREE.SkinnedMesh;index:number}[];
  planted:boolean;
  /** The real skinned heel or forefoot vertex bearing contact. */
  region:"heel"|"toe";
  blend:number;
  /** Smoothed FK-relative presentation offsets; no pose feedback across frames. */
  readonly hipResidual:THREE.Quaternion;
  readonly kneeResidual:THREE.Quaternion;
  readonly ankleResidual:THREE.Quaternion;
  readonly sourceHip:THREE.Quaternion;
  readonly sourceKnee:THREE.Quaternion;
  readonly sourceAnkle:THREE.Quaternion;
  readonly presentedHip:THREE.Quaternion;
  readonly presentedKnee:THREE.Quaternion;
  readonly presentedAnkle:THREE.Quaternion;
  hasPresentedResidual:boolean;
  staticBlend:number;
}
const minReach=.03;
/** No root shift, no unbounded iteration, no terrain/physics dependency. */
export class GroundedFootContacts {
  private readonly chains:FootChain[];
  private staticIdleAnchors:FootPlantCommand[]|undefined;
  private staticIdlePelvisTarget:number|undefined;
  private staticIdleReady=false;
  /** Unsafe static supports are not retried until a new stationary hold. */
  private readonly staticIdleRejected=new Set<"left"|"right">();
  private readonly staticIdleRoot=new THREE.Vector3();
  private readonly surface:GroundContactSurface;
  private readonly frames?:ReadonlyMap<string,JointFrame>;
  private disposed=false;
  private readonly scratch=new THREE.Vector3();
  private readonly bend=new THREE.Vector3();
  private readonly sourceQ=new THREE.Quaternion();
  private readonly worldAxis=new THREE.Vector3();
  private readonly localAxis=new THREE.Vector3();
  private readonly neutral=new THREE.Quaternion();
  private readonly correction=new Map<string,number>();
  private readonly delta=new THREE.Vector3();
  private readonly a=new THREE.Vector3();
  private readonly b=new THREE.Vector3();
  private readonly c=new THREE.Vector3();
  private readonly rotation=new THREE.Quaternion();
  private readonly after=new THREE.Vector3();
  private readonly ankleRaw=new THREE.Vector3();
  private readonly sole=new THREE.Vector3();
  private readonly heel=new THREE.Vector3();
  private readonly toeSample=new THREE.Vector3();
  private readonly previousRoot=new THREE.Vector3();
  private readonly rootMovement=new THREE.Vector3();
  private readonly worldRoot=new THREE.Vector3();
  private readonly worldFootMovement=new THREE.Vector3();
  private readonly localShift=new THREE.Vector3();
  private readonly pelvisRotation=new THREE.Quaternion();
  private readonly up=new THREE.Vector3(0,1,0);
  private readonly pelvis?:THREE.Object3D;
  private readonly footSamples:number;
  private readonly root:THREE.Object3D;
  private rootObserved=false;
  private pelvisHeight=0;
  private pelvisLateral=0;
  private pelvisLean=0;
  private readonly lastCorrectedPosition=new THREE.Vector3();
  private readonly lastCorrectedOrientation=new THREE.Quaternion();
  private readonly sourcePelvisPosition=new THREE.Vector3();
  private readonly sourcePelvisOrientation=new THREE.Quaternion();
  private hasLastCorrection=false;
  private metrics:GroundContactMetrics={
    plantedFeet:0,maxAnchorSlipMeters:0,maxPenetrationMeters:0,unreachableFeet:0,
  };
  constructor(character:SemanticCharacter,ground:GroundContactSurface={heightAt:()=>0},
    frames?:ReadonlyMap<string,JointFrame>) {
    this.surface=ground;
    this.frames=frames;
    this.root=character.root;
    const graph:AnatomicalGraphV1=character.graph;
    const pelvisId=graph.joints.find(j=>j.role==="pelvis")?.id;
    this.pelvis=pelvisId?character.joint(pelvisId):undefined;
    const role=(name:string)=>{
      const candidates=graph.joints.filter(j=>j.role===name);
      if(candidates.length!==1)throw new Error("Ground contact joint not unique: "+name);
      return character.joint(candidates[0]!.id);
    };
    character.root.updateWorldMatrix(true,true);
    this.chains=(["left","right"] as const).map(side=>{
      const hip=role("hip_"+side);
      const knee=role("knee_"+side);
      const ankle=role("ankle_"+side);
      const toe=role("toe_"+side);
      const ankleAt=ankle.getWorldPosition(new THREE.Vector3());
      const toeAt=toe.getWorldPosition(new THREE.Vector3());
      // Estimate sole from the lower of toe and ankle at this morphology.
      const soleOffset=Math.max(0,ankleAt.y-Math.min(toeAt.y,ankleAt.y));
      const calibrated=(roleName:string,motion:"flexion"|"abduction")=>{
        const id=graph.joints.find(j=>j.role===roleName)?.id;
        return id?frames?.get(id)?.freedoms.get(motion):undefined;
      };
      const samples=this.calibrateSole(character.root,ankle,toe);
      const previous=ankleAt.clone().addScaledVector(this.up,-soleOffset);
      let region:"heel"|"toe"="heel";
      if(samples.length===2){
        this.skinWorld(samples[0]!,this.heel);
        this.skinWorld(samples[1]!,this.toeSample);
        region=this.heel.y<=this.toeSample.y?"heel":"toe";
        previous.copy(region==="heel"?this.heel:this.toeSample);
      }
      return {hip,knee,ankle,toe,samples,
        hipFlex:calibrated("hip_"+side,"flexion"),
        hipAbduct:calibrated("hip_"+side,"abduction"),
        kneeFlex:calibrated("knee_"+side,"flexion"),
        ankleFlex:calibrated("ankle_"+side,"flexion"),
        anchor:previous.clone(),previous,
        beforeHip:hip.quaternion.clone(),beforeKnee:knee.quaternion.clone(),
        beforeAnkle:ankle.quaternion.clone(),
        soleOffset,planted:false,region,blend:0,
        hipResidual:new THREE.Quaternion(),kneeResidual:new THREE.Quaternion(),
        ankleResidual:new THREE.Quaternion(),
        sourceHip:hip.quaternion.clone(),sourceKnee:knee.quaternion.clone(),
        sourceAnkle:ankle.quaternion.clone(),
        presentedHip:hip.quaternion.clone(),presentedKnee:knee.quaternion.clone(),
        presentedAnkle:ankle.quaternion.clone(),
        hasPresentedResidual:false,staticBlend:0};
    });
    this.footSamples=this.chains.filter(c=>c.samples.length===2).length;
  }
  /**
   * Determine heel/toe support from actual bound, currently skinned vertices.
   * Calibrated once per character: mesh and bone identities are not shared
   * across regeneration. Never uses a fixed footwear thickness.
   */
  private calibrateSole(root:THREE.Object3D,ankle:THREE.Object3D,
    toe:THREE.Object3D):readonly {mesh:THREE.SkinnedMesh;index:number}[]{
    const at=ankle.getWorldPosition(new THREE.Vector3());
    const front=toe.getWorldPosition(new THREE.Vector3());
    const direction=front.clone().sub(at);direction.y=0;
    const length=direction.length();
    if(length<.015)return [];
    direction.normalize();
    let heel:{mesh:THREE.SkinnedMesh;index:number;score:number}|undefined;
    let tip:typeof heel;
    root.traverse(object=>{
      if(!(object instanceof THREE.SkinnedMesh))return;
      const mesh=object;
      const ankleIndex=mesh.skeleton.bones.indexOf(ankle as THREE.Bone);
      const toeIndex=mesh.skeleton.bones.indexOf(toe as THREE.Bone);
      if(ankleIndex<0||toeIndex<0)return;
      const positions=mesh.geometry.getAttribute("position");
      const indices=mesh.geometry.getAttribute("skinIndex");
      const weights=mesh.geometry.getAttribute("skinWeight");
      if(!positions||!indices||!weights)return;
      mesh.updateWorldMatrix(true,false);
      const v=new THREE.Vector3(),offset=new THREE.Vector3();
      for(let i=0;i<positions.count;i++){
        let footWeight=0;
        for(let k=0;k<4;k++){
          const bone=indices.getComponent(i,k);
          if(bone===ankleIndex||bone===toeIndex)
            footWeight+=weights.getComponent(i,k);
        }
        if(footWeight<.25)continue;
        v.fromBufferAttribute(positions,i);
        mesh.applyBoneTransform(i,v).applyMatrix4(mesh.matrixWorld);
        offset.copy(v).sub(at);
        const along=offset.dot(direction);
        const transverse=offset.clone().addScaledVector(direction,-along).length();
        if(along<-.12||along>length+.12||transverse>.16||
          Math.abs(v.y-at.y)>.25)continue;
        // Height decides sole contact; a small proximity penalty excludes
        // off-foot vertices when weights spill across nearby regions.
        const score=v.y+.03*transverse;
        const candidate={mesh,index:i,score};
        if(along<=length*.55&&(!heel||score<heel.score))heel=candidate;
        if(along>=length*.3&&(!tip||score<tip.score))tip=candidate;
      }
    });
    if(!heel||!tip||heel.mesh===tip.mesh&&heel.index===tip.index)return [];
    return [heel,tip];
  }
  private skinWorld(sample:{mesh:THREE.SkinnedMesh;index:number},
    out:THREE.Vector3):THREE.Vector3{
    const mesh=sample.mesh;
    out.fromBufferAttribute(mesh.geometry.getAttribute("position"),sample.index);
    mesh.applyBoneTransform(sample.index,out);
    return out.applyMatrix4(mesh.matrixWorld);
  }
  private measureSole(chain:FootChain,ankle:THREE.Vector3,
    out:THREE.Vector3,selectRegion=false):THREE.Vector3 {
    if(chain.samples.length===2){
      this.skinWorld(chain.samples[0]!,this.heel);
      this.skinWorld(chain.samples[1]!,this.toeSample);
      if(selectRegion){
        // Contact lives on an ACTUAL sole vertex, never at a fictional
        // mid-heel/toe XZ location whose height came from another vertex.
        // Use morphology-scaled height hysteresis to prevent contact-point
        // switches on a noisy nearly level sole.
        const hysteresis=this.heel.distanceTo(this.toeSample)*.035;
        if(chain.region==="heel"&&this.toeSample.y<this.heel.y-hysteresis)
          chain.region="toe";
        else if(chain.region==="toe"&&this.heel.y<this.toeSample.y-hysteresis)
          chain.region="heel";
      }
      out.copy(chain.region==="heel"?this.heel:this.toeSample);
    }else out.copy(ankle).addScaledVector(this.up,-chain.soleOffset);
    return out;
  }
  get status():GroundContactMetrics {return {...this.metrics};}
  /** Read-only rendered-sole evidence for QA and terrain-adapter tests.
   * Never returns mutable skeleton positions or changes stance state. */
  contactSnapshots():readonly FootContactSnapshot[]{
    this.live();
    this.root.updateWorldMatrix(true,true);
    return this.chains.map((chain,index)=>{
      const ankle=chain.ankle.getWorldPosition(this.ankleRaw);
      const point=this.measureSole(chain,ankle,this.sole);
      return {side:index===0?"left" as const:"right" as const,
        worldPoint:[point.x,point.y,point.z] as const,
        worldAnchor:[chain.anchor.x,chain.anchor.y,chain.anchor.z] as const,
        planted:chain.planted,blend:chain.blend,
        skinned:chain.samples.length===2};
    });
  }
  /**
   * FK-only ground evidence for the animation phase controller. Select the
   * source-validated support region, never the dynamically lowest point.
   * The same calibrated skinned vertices are used by legacy diagnostics.
   */
  authoredFootObservations(
    regions:Partial<Record<"left"|"right",FootSupportRegion>>={},
  ):readonly FootPlantObservation[]{
    this.live();
    this.root.updateWorldMatrix(true,true);
    return this.chains.map((chain,index)=>{
      const side=index===0?"left" as const:"right" as const;
      chain.ankle.getWorldPosition(this.ankleRaw);
      if(chain.samples.length===2){
        this.skinWorld(chain.samples[0]!,this.heel);
        this.skinWorld(chain.samples[1]!,this.toeSample);
      }else{
        this.heel.copy(this.ankleRaw).addScaledVector(this.up,-chain.soleOffset);
        this.toeSample.copy(this.heel);
      }
      const region=regions[side]??chain.region;
      const point=region==="heel"?this.heel:this.toeSample;
      const hip=chain.hip.getWorldPosition(this.b);
      const knee=chain.knee.getWorldPosition(this.c);
      const reachMeters=hip.distanceTo(knee)+knee.distanceTo(this.ankleRaw);
      const terrainY=this.surface.heightAt(point.x,point.z);
      return {side,point:[point.x,point.y,point.z] as const,region,
        skinned:chain.samples.length===2,terrainY,
        reachMeters};
    });
  }

  /**
   * Animation-driven contact presentation. Only consumes already
   * established, world-fixed anchors; never acquires a contact or alters
   * actor/root position. One bounded analytic knee solve per foot, no
   * gradient-descent remeasurement loop or per-frame heel/toe switching.
   * FK/retargeting must be applied before each call.
   */
  applyAnimationPlants(
    commands:readonly FootPlantCommand[],deltaSeconds:number,
  ):GroundContactMetrics {
    this.live();
    if(!Number.isFinite(deltaSeconds)||deltaSeconds<0||deltaSeconds>1)
      throw new Error("Invalid animation-driven IK delta");
    if(this.pelvis&&this.hasLastCorrection&&
      this.pelvis.position.distanceToSquared(this.lastCorrectedPosition)<1e-14&&
      1-Math.abs(this.pelvis.quaternion.dot(this.lastCorrectedOrientation))<1e-12){
      this.pelvis.position.copy(this.sourcePelvisPosition);
      this.pelvis.quaternion.copy(this.sourcePelvisOrientation);
      this.pelvis.updateWorldMatrix(true,true);
    }
    if(this.pelvis){
      this.sourcePelvisPosition.copy(this.pelvis.position);
      this.sourcePelvisOrientation.copy(this.pelvis.quaternion);
    }
    const dt=deltaSeconds;
    const staticIdlePass=this.staticIdleAnchors===commands;
    const reject={sourceDelta:0,analyticReach:0,rawSolve:0,
      filteredSolve:0,latched:0,pelvisSettling:0};
    const staticSolve:NonNullable<GroundContactMetrics["staticSolve"]>[number][]=[];
    // A repeated draw or animation seek can call us without refreshed FK.
    // Restore the source pose before applying new residuals, preventing feedback.
    for(const chain of this.chains){
      if(chain.hasPresentedResidual&&
        1-Math.abs(chain.hip.quaternion.dot(chain.presentedHip))<1e-12&&
        1-Math.abs(chain.knee.quaternion.dot(chain.presentedKnee))<1e-12&&
        1-Math.abs(chain.ankle.quaternion.dot(chain.presentedAnkle))<1e-12){
        chain.hip.quaternion.copy(chain.sourceHip);
        chain.knee.quaternion.copy(chain.sourceKnee);
        chain.ankle.quaternion.copy(chain.sourceAnkle);
      }
      chain.hasPresentedResidual=false;
    }
    const bySide=new Map(commands.map(command=>[command.side,command]));
    if(bySide.size!==commands.length || commands.length>2)
      throw new Error("Duplicate or invalid foot commands");
    let plantedFeet=0,maxAnchorSlipMeters=0,maxPenetrationMeters=0,unreachableFeet=0;
    const supports:{chain:FootChain;desired:THREE.Vector3;weight:number;
      ground:number;before:THREE.Vector3}[]=[];
    this.root.updateWorldMatrix(true,true);
    for(let index=0;index<this.chains.length;index++){
      const side=index===0?"left" as const:"right" as const;
      const chain=this.chains[index]!;
      const command=bySide.get(side);
      if(staticIdlePass&&this.staticIdleRejected.has(side))reject.latched++;
      chain.planted=Boolean(command?.anchor&&command.weight>1e-5 &&
        (!staticIdlePass||!this.staticIdleRejected.has(side)));
      if(staticIdlePass){
        // A support must ease in from its source FK; never snap to weight 1
        // on the first terrain sample or when a paused preview is selected.
        chain.staticBlend+= (1-Math.exp(-dt/.16))*(1-chain.staticBlend);
      }else chain.staticBlend=0;
      chain.blend=(command?.weight??0)*(staticIdlePass?chain.staticBlend:1);
      // A zero-weight static acquisition only captures the world anchor;
      // never fail a near-extended anatomical knee at a zero-time seek.
      if(!chain.planted||chain.blend<1e-5){
        continue;
      }
      const anchor=command!.anchor!;
      const region=command!.region;
      if(region!=="heel"&&region!=="toe"){unreachableFeet++;chain.planted=false;continue;}
      chain.region=region;chain.anchor.set(anchor[0],anchor[1],anchor[2]);
      chain.ankle.getWorldPosition(this.ankleRaw);
      const original=this.measureSole(chain,this.ankleRaw,this.sole).clone();
      const hip=chain.hip.getWorldPosition(this.b);
      const knee=chain.knee.getWorldPosition(this.c);
      const upper=hip.distanceTo(knee),lower=knee.distanceTo(this.ankleRaw);
      const reach=upper+lower;
      const desiredDelta=new THREE.Vector3(...anchor).sub(original);
      // Reject impossible supports instead of teleporting a knee/ankle.
      if(upper<minReach||lower<minReach||
        desiredDelta.length()>Math.min(.16,reach*.22)){
        unreachableFeet++;chain.planted=false;
        reject.sourceDelta++;
        if(staticIdlePass)this.staticIdleRejected.add(side);
        continue;
      }
      supports.push({chain,desired:desiredDelta,weight:chain.blend,
        ground:anchor[1],before:original});
    }
    // Bounded pelvis-only presentation compensation, derived from support
    // deficits, not repeated readback from last frame's corrected skeleton.
    // The downhill supporting leg defines minimum pelvis clearance.
    // Averaging opposing support heights leaves the lower leg fully
    // extended and forces unreachable IK while raising the uphill foot.
    // The stationary foot ANCHORS stay fixed, but an authored breathing
    // pose changes the required leg reach across an idle loop. A pelvis
    // target captured once at touchdown leaves the downhill sole floating
    // when source FK raises that leg. Follow only the stable support deficits,
    // not a changing heel/toe choice or last frame's already-corrected skin.
    const pelvisTarget=staticIdlePass?
      THREE.MathUtils.clamp(
        supports.length?
          Math.min(0,...supports.map(s=>s.desired.y))*.88:
          this.staticIdlePelvisTarget??0,
        -.05,.025):supports.length?
      THREE.MathUtils.clamp(
        Math.min(0,...supports.map(s=>s.desired.y))*.85,
        -.025,.025):0;
    this.pelvisHeight+=(pelvisTarget-this.pelvisHeight)*
      (1-Math.exp(-dt/.18));
    if(this.pelvis&&Math.abs(this.pelvisHeight)>1e-7){
      this.localShift.set(0,this.pelvisHeight,0);
      const parent=this.pelvis.parent;
      if(parent){
        parent.getWorldQuaternion(this.sourceQ).invert();
        this.localShift.applyQuaternion(this.sourceQ);
      }
      this.pelvis.position.add(this.localShift);
      this.pelvis.updateWorldMatrix(true,true);
    }
    if(this.pelvis){
      this.lastCorrectedPosition.copy(this.pelvis.position);
      this.lastCorrectedOrientation.copy(this.pelvis.quaternion);
      this.hasLastCorrection=true;
    }
    // Settling the pelvis before leg IK avoids alternating FK/IK solutions
    // while the downhill foot is still beyond leg reach. This is bounded
    // presentation motion, not displacement of the authoritative root.
    if(staticIdlePass&&!this.staticIdleReady&&
      Math.abs(this.pelvisHeight-pelvisTarget)>.003){
      reject.pelvisSettling++;
      for(const chain of this.chains){
        chain.planted=false;chain.blend=0;chain.staticBlend=0;
      }
      this.metrics={plantedFeet:0,maxAnchorSlipMeters:0,
        maxPenetrationMeters:0,unreachableFeet:0,
        pelvisOffsetMeters:this.pelvisHeight,sampledSoleFeet:this.footSamples,
        staticRejections:reject};
      return this.status;
    }
    if(staticIdlePass)this.staticIdleReady=true;
    for(const support of supports){
      const {chain,desired,weight,ground,before}=support;
      // Pelvis correction has ALREADY translated the skinned foot.
      // Measure the residual again in the post-pelvis source pose; otherwise
      // the same ground error is applied twice and oscillates/rejects.
      chain.ankle.getWorldPosition(this.ankleRaw);
      before.copy(this.measureSole(chain,this.ankleRaw,this.sole));
      desired.copy(chain.anchor).sub(before);
      chain.beforeHip.copy(chain.hip.quaternion);
      chain.beforeKnee.copy(chain.knee.quaternion);
      chain.beforeAnkle.copy(chain.ankle.quaternion);
      const hip=chain.hip.getWorldPosition(this.a).clone();
      const knee=chain.knee.getWorldPosition(this.b).clone();
      const ankle=chain.ankle.getWorldPosition(this.c).clone();
      const upper=hip.distanceTo(knee),lower=knee.distanceTo(ankle);
      // The previous solver rotated the HIP toward an analytic knee point
      // before aiming the ankle. On the actual MakeHuman skin this can drive
      // the sole FURTHER below the support (Chromium run #44996563601).
      // Instead, use the C5 hinge-constrained chain to aim its ankle at the
      // immutable, skinned-sole-derived support target, knee first, hip next.
      // Each iteration measures the same calibrated heel/toe vertex, never
      // selects a new contact region or searches terrain for another anchor.
      this.correction.clear();
      let kneeReachable=true;
      for(let iter=0;iter<8;iter++){
        chain.ankle.getWorldPosition(this.ankleRaw);
        const currentSole=this.measureSole(chain,this.ankleRaw,this.sole);
        const target=this.ankleRaw.clone().addScaledVector(
          this.delta.copy(chain.anchor).sub(currentSole),weight);
        const currentHip=chain.hip.getWorldPosition(this.a).clone();
        const currentKnee=chain.knee.getWorldPosition(this.b).clone();
        const toTarget=target.clone().sub(currentHip);
        const distance=toTarget.length();
        // A strictly unreachable ankle goal is not an excuse to invert a
        // nearly straight knee; find the closest safe C5 configuration.
        const maxReach=upper+lower-.002;
        const minDistance=Math.abs(upper-lower)+.002;
        if(distance<1e-8){kneeReachable=false;break;}
        if(distance>maxReach||distance<minDistance)
          target.copy(currentHip).addScaledVector(toTarget,
            THREE.MathUtils.clamp(distance,minDistance,maxReach)/distance);
        // A near-extended leg has almost zero vertical ankle gradient:
        // CCD alone stalls before the knee bends enough to lift the foot.
        // Seed it with a C5 knee-hinge-derived bend-plane target, not a
        // potentially vanishing instantaneous FK knee pole.
        const hipToGoal=target.clone().sub(currentHip).normalize();
        const kneeAxis=chain.kneeFlex?
          chain.kneeFlex.axis.clone().transformDirection(chain.knee.matrixWorld):
          new THREE.Vector3(1,0,0);
        const anatomyPole=new THREE.Vector3().crossVectors(hipToGoal,kneeAxis);
        if(anatomyPole.lengthSq()<1e-9){kneeReachable=false;break;}
        anatomyPole.normalize();
        // Preserve the source's knee hemisphere when it has a reliable
        // projected bend, while retaining a fixed anatomical fallback
        // through the straight-knee singularity.
        const sourcePole=currentKnee.clone().sub(currentHip);
        sourcePole.addScaledVector(hipToGoal,-sourcePole.dot(hipToGoal));
        if(sourcePole.lengthSq()>.0004&&sourcePole.dot(anatomyPole)<0)
          anatomyPole.negate();
        const analytic=solveTwoBoneKnee(
          [currentHip.x,currentHip.y,currentHip.z],
          [target.x,target.y,target.z],upper,lower,
          [anatomyPole.x,anatomyPole.y,anatomyPole.z]);
        if(!analytic?.reachable){kneeReachable=false;break;}
        const kneeTarget=new THREE.Vector3(...analytic.knee);
        // A straight knee has zero first-order upward ankle gradient.
        // Use its existing calibrated C5 hinge to reach the analytic bend
        // angle directly, then let the constrained hip and ankle-target CCD
        // refine the actual skinned contact without an alternate rig.
        if(iter===0)this.bendC5KneeTowardDistance(chain,upper,lower,
          currentHip.distanceTo(target),.9*weight);
        // Geometry-driven warm start, bounded by ORIGINAL C5 joint freedoms.
        // The higher correction budget allows a naturally bending knee,
        // not hyperextension; the rest-relative hinge clamp still wins.
        this.rotateBounded(chain.hip,chain.knee,kneeTarget,
          chain.hipFlex,"hip-flex",.48*weight);
        this.rotateBounded(chain.hip,chain.knee,kneeTarget,
          chain.hipAbduct,"hip-abduct",.16*weight);
        this.rotateBounded(chain.knee,chain.ankle,target,
          chain.kneeFlex,"knee",.9*weight);
        // Follow with skinned-end-effector refinement to correct residual
        // heel/toe geometry under this morphology's actual skin weights.
        this.rotateBounded(chain.hip,chain.ankle,target,
          chain.hipFlex,"hip-flex",.48*weight);
        this.rotateBounded(chain.hip,chain.ankle,target,
          chain.hipAbduct,"hip-abduct",.16*weight);
      }
      if(!kneeReachable){
        chain.hip.quaternion.copy(chain.beforeHip);
        chain.knee.quaternion.copy(chain.beforeKnee);
        chain.hip.updateWorldMatrix(true,true);
        unreachableFeet++;chain.planted=false;reject.analyticReach++;
        if(staticIdlePass)this.staticIdleRejected.add(
          this.chains[0]===chain?"left":"right");
        continue;
      }
      chain.hip.updateWorldMatrix(true,true);
      chain.ankle.getWorldPosition(this.ankleRaw);
      const actual=this.measureSole(chain,this.ankleRaw,this.sole);
      const penetration=Math.max(0,ground-actual.y);
      const rawPenetration=Math.max(0,ground-before.y);
      const slip=actual.distanceTo(chain.anchor);
      const rawSlip=before.distanceTo(chain.anchor);
      if(penetration>rawPenetration+.001 || slip>rawSlip+.005){
        // A rejected static IK target must not be retried on every frame.
        // Keep the stable FK pose rather than alternating two leg positions.
        // Acquisition is a RAMP, not a binary IK constraint. On its first
        // few small-weight frames the FK-to-IK residual can worsen by a
        // millimetre without implying an anatomically impossible stance.
        // Refuse that individual pose, but only latch permanently once the
        // intended support has settled and still produces unsafe geometry.
        if(staticIdlePass&&chain.staticBlend>.9)this.staticIdleRejected.add(
          this.chains[0]===chain?"left":"right");
        chain.hip.quaternion.copy(chain.beforeHip);
        chain.knee.quaternion.copy(chain.beforeKnee);
        chain.ankle.quaternion.copy(chain.beforeAnkle);
        chain.hip.updateWorldMatrix(true,true);
        chain.planted=false;unreachableFeet++;reject.rawSolve++;
        continue;
      }
      // Filter target leg rotations relative to this frame's authored FK.
      // Raw IK can switch sides of a numerical tolerance or react to tiny
      // pelvis sway; frame-rate independent residual damping prevents chatter.
      // Stationary world anchors are holonomic constraints: low-pass filtering
      // the FK-relative joint deltas adds a persistent foot-position lag when
      // the authored breathing FK pose changes. The staticBlend acquisition
      // already controls the transition into this constraint. After solving
      // against the actual skinned support vertex, present the validated
      // constraint pose without another temporal filter. Moving contacts
      // retain their independently timed residual smoothing.
      const response=staticIdlePass?1:1-Math.exp(-dt/.10);
      this.sourceQ.copy(chain.beforeHip).invert()
        .multiply(chain.hip.quaternion);
      chain.hipResidual.slerp(this.sourceQ,response);
      this.sourceQ.copy(chain.beforeKnee).invert()
        .multiply(chain.knee.quaternion);
      chain.kneeResidual.slerp(this.sourceQ,response);
      this.sourceQ.copy(chain.beforeAnkle).invert()
        .multiply(chain.ankle.quaternion);
      chain.ankleResidual.slerp(this.sourceQ,response);
      chain.sourceHip.copy(chain.beforeHip);
      chain.sourceKnee.copy(chain.beforeKnee);
      chain.sourceAnkle.copy(chain.beforeAnkle);
      chain.hip.quaternion.copy(chain.beforeHip).multiply(chain.hipResidual).normalize();
      chain.knee.quaternion.copy(chain.beforeKnee).multiply(chain.kneeResidual).normalize();
      chain.ankle.quaternion.copy(chain.beforeAnkle).multiply(chain.ankleResidual).normalize();
      chain.hip.updateWorldMatrix(true,true);
      chain.ankle.getWorldPosition(this.ankleRaw);
      const presented=this.measureSole(chain,this.ankleRaw,this.sole);
      const presentedPenetration=Math.max(0,ground-presented.y);
      const presentedSlip=presented.distanceTo(chain.anchor);
      // The filtered result also must not worsen the source pose. Never
      // force a leg outside C5 reach simply to preserve the visual anchor.
      if(presentedPenetration>rawPenetration+.001 ||
        presentedSlip>rawSlip+.005){
        chain.hip.quaternion.copy(chain.beforeHip);
        chain.knee.quaternion.copy(chain.beforeKnee);
        chain.ankle.quaternion.copy(chain.beforeAnkle);
        chain.hipResidual.identity();
        chain.kneeResidual.identity();
        chain.ankleResidual.identity();
        chain.hip.updateWorldMatrix(true,true);
        chain.planted=false;unreachableFeet++;reject.filteredSolve++;
        if(staticIdlePass&&chain.staticBlend>.9)this.staticIdleRejected.add(
          this.chains[0]===chain?"left":"right");
        continue;
      }
      if(staticIdlePass)staticSolve.push({
        side:this.chains[0]===chain?"left":"right",
        sourcePenetrationMeters:Math.max(0,ground-before.y),
        finalPenetrationMeters:presentedPenetration,
        hipCorrectionRadians:chain.hip.quaternion.angleTo(chain.beforeHip),
        kneeCorrectionRadians:chain.knee.quaternion.angleTo(chain.beforeKnee),
        anchorSlipMeters:presentedSlip,
      });
      chain.presentedHip.copy(chain.hip.quaternion);
      chain.presentedKnee.copy(chain.knee.quaternion);
      chain.presentedAnkle.copy(chain.ankle.quaternion);
      chain.hasPresentedResidual=true;
      plantedFeet++;
      maxAnchorSlipMeters=Math.max(maxAnchorSlipMeters,presentedSlip);
      maxPenetrationMeters=Math.max(maxPenetrationMeters,presentedPenetration);
    }
    this.metrics={plantedFeet,maxAnchorSlipMeters,maxPenetrationMeters,
      unreachableFeet,pelvisOffsetMeters:this.pelvisHeight,
      sampledSoleFeet:this.footSamples,
      staticRejections:staticIdlePass?reject:undefined,
      staticSolve:staticIdlePass?staticSolve:undefined};
    return this.status;
  }
  /**
   * Explicit stationary-support terrain review, independent of gait markers.
   * Only the first valid FK frame selects an idle support vertex. Subsequent
   * frames preserve that region and its world anchor; never search again on
   * every render frame. This is not used for walking or flat authored idle.
   */
  applyStaticIdleTerrain(deltaSeconds:number):GroundContactMetrics {
    this.live();
    if(!this.staticIdleAnchors){
      this.root.getWorldPosition(this.staticIdleRoot);
      this.staticIdleRejected.clear();
      this.staticIdleReady=false;
      for(const chain of this.chains)chain.staticBlend=0;
      const samples=this.authoredFootObservations();
      const qualified=samples.filter(sample=>
        sample.skinned&&sample.terrainY!==undefined&&
        Math.abs(sample.point[1]-sample.terrainY)<=.16);
      this.staticIdlePelvisTarget=qualified.length?
        THREE.MathUtils.clamp(
          Math.min(0,...qualified.map(sample=>
            sample.terrainY!-sample.point[1]))*.85,-.035,.025):0;
      this.staticIdleAnchors=qualified.map(sample=>({
        side:sample.side,state:"Planted" as const,weight:1,
        region:sample.region,
        anchor:[sample.point[0],sample.terrainY!,sample.point[2]] as const,
      }));
      // The support's immutable world position is authoritative from the
      // moment of acquisition, including a paused zero-time seek. Do not
      // leave diagnostics pointing at the constructor's old rest-sole point.
      for(const contact of this.staticIdleAnchors){
        const chain=this.chains[contact.side==="left"?0:1]!;
        chain.region=contact.region!;
        chain.anchor.set(...contact.anchor!);
        chain.planted=false;chain.blend=0;
      }
    }
    this.root.getWorldPosition(this.worldRoot);
    if(this.worldRoot.distanceToSquared(this.staticIdleRoot)>.0025){
      // Changing an externally owned root is a new support epoch, never a
      // reason to drag the old idle anchors across terrain.
      this.releaseStaticIdleTerrain();
      return this.applyAnimationPlants([],deltaSeconds);
    }
    // The seek/selection frame has no elapsed time. Latch the stable support
    // locations but do not run IK or mark a support as anatomically invalid.
    if(deltaSeconds===0)return this.status;
    return this.applyAnimationPlants(this.staticIdleAnchors,deltaSeconds);
  }
  releaseStaticIdleTerrain():void {
    if(!this.staticIdleAnchors)return;
    this.staticIdleAnchors=undefined;
    this.staticIdlePelvisTarget=undefined;
    this.staticIdleReady=false;
    this.staticIdleRejected.clear();
    for(const chain of this.chains)chain.staticBlend=0;
  }
  reset():void {
    this.live();
    if(this.pelvis&&this.hasLastCorrection &&
      this.pelvis.position.distanceToSquared(this.lastCorrectedPosition)<1e-14 &&
      1-Math.abs(this.pelvis.quaternion.dot(this.lastCorrectedOrientation))<1e-12){
      this.pelvis.position.copy(this.sourcePelvisPosition);
      this.pelvis.quaternion.copy(this.sourcePelvisOrientation);
      this.pelvis.updateWorldMatrix(true,true);
    }
    for(const chain of this.chains){chain.planted=false;chain.blend=0;
      chain.ankle.getWorldPosition(this.ankleRaw);
      this.measureSole(chain,this.ankleRaw,chain.previous);
    }
    this.staticIdleAnchors=undefined;
    this.staticIdlePelvisTarget=undefined;
    this.staticIdleReady=false;
    this.staticIdleRejected.clear();
    for(const chain of this.chains){
      chain.hipResidual.identity();chain.kneeResidual.identity();
      chain.ankleResidual.identity();chain.hasPresentedResidual=false;
      chain.staticBlend=0;
    }
    this.rootObserved=false;
    this.hasLastCorrection=false;
    this.pelvisHeight=0;this.pelvisLateral=0;this.pelvisLean=0;
    this.metrics={plantedFeet:0,maxAnchorSlipMeters:0,
      maxPenetrationMeters:0,unreachableFeet:0,pelvisOffsetMeters:0,
      sampledSoleFeet:this.footSamples};
  }
  private live():void {if(this.disposed)throw new Error("Ground contacts disposed");}
  /**
   * Run after the authored FK pose and the skin correctives have been applied.
   * threshold/velocity depend on anatomy and actual elapsed time, not named
   * clips. The optional world actor transform is never mutated.
   * stabilizeIdle retains the observed supporting sole region and anchor
   * while the actor is stationary. It does NOT pin the gameplay actor root;
   * root translation still follows the ordinary moving-contact rules.
   * It is a presentation hint, NOT a gameplay collision/grounded decision.
   */
  apply(deltaSeconds:number,grounded:boolean,stabilizeIdle=false):GroundContactMetrics {
    this.live();
    if(!Number.isFinite(deltaSeconds)||deltaSeconds<0||deltaSeconds>1)
      throw new Error("Invalid foot contact delta");
    const dt=Math.max(deltaSeconds,1/120);
    // If a caller advances contact-only (without a new FK pose), undo the
    // preceding presentation residual before solving. New mixer/FK poses
    // are left untouched; successive contact passes must not accumulate.
    if(this.pelvis&&this.hasLastCorrection &&
      this.pelvis.position.distanceToSquared(this.lastCorrectedPosition)<1e-14 &&
      1-Math.abs(this.pelvis.quaternion.dot(this.lastCorrectedOrientation))<1e-12){
      this.pelvis.position.copy(this.sourcePelvisPosition);
      this.pelvis.quaternion.copy(this.sourcePelvisOrientation);
      this.pelvis.updateWorldMatrix(true,true);
    }
    if(this.pelvis){
      this.sourcePelvisPosition.copy(this.pelvis.position);
      this.sourcePelvisOrientation.copy(this.pelvis.quaternion);
    }
    let plantedFeet=0,maxAnchorSlipMeters=0,maxPenetrationMeters=0,unreachableFeet=0;
    let nearestSoleGapMeters=Infinity,nearestSoleSpeedMetersPerSecond=Infinity;
    let nearGroundFeet=0,rawSolePenetrationMeters=0;
    let eligibleStanceFeet=0;
    let minimumNearGroundSpeedMetersPerSecond=Infinity;
    let rejectedAnchorSlipMeters=0;
    this.root.updateWorldMatrix(true,true);
    this.root.getWorldPosition(this.worldRoot);
    this.rootMovement.set(0,0,0);
    if(this.rootObserved)this.rootMovement.copy(this.worldRoot).sub(this.previousRoot);
    this.previousRoot.copy(this.worldRoot);this.rootObserved=true;
    // An idle breathing pose may move the pelvis and both skinned feet, but
    // should NOT make a valid stance keep acquiring different heel/toe points.
    // Invalidate the sticky-idle hint when gameplay moves the actor root.
    const idleSupport=stabilizeIdle&&grounded&&
      this.rootMovement.lengthSq()<=(dt*.15)**2;
    const evidence=this.chains.map(chain=>{
      chain.hip.updateWorldMatrix(true,true);
      const ankle=chain.ankle.getWorldPosition(this.ankleRaw);
      const regionBefore=chain.region;
      // After actual touchdown, preserve the same skinned sole region during
      // stationary idle instead of switching heel/toe on tiny sway changes.
      // When not planted, the lowest region is still selected normally.
      const contact=this.measureSole(chain,ankle,this.sole,
        !idleSupport||!chain.planted);
      if(chain.region!==regionBefore){
        // A heel-to-toe roll is a new support region, NOT 20+ cm of
        // sliding at a single world anchor. Release the old anchor before
        // establishing a new one at the measured forefoot.
        chain.planted=false;
        chain.blend=0;
      }
      // Both measured ends must have valid terrain support: missing terrain
      // information is not evidence for an invented flat surface.
      const heelHeight=chain.samples.length===2?
        this.surface.heightAt(this.heel.x,this.heel.z):undefined;
      const toeHeight=chain.samples.length===2?
        this.surface.heightAt(this.toeSample.x,this.toeSample.z):undefined;
      // Resolve the support elevation at the SAME skinned heel/forefoot
      // vertex used for the anchor. Taking max(heelHeight,toeHeight)
      // incorrectly elevates a lower foot region on slopes and makes
      // world-anchor slip and penetration appear even with stable contact.
      // Require both region samples so missing terrain never becomes flat.
      const ground=chain.samples.length===2?
        (heelHeight!==undefined&&toeHeight!==undefined&&
          Number.isFinite(heelHeight)&&Number.isFinite(toeHeight)?
          chain.region==="heel"?heelHeight:toeHeight:undefined):
        this.surface.heightAt(contact.x,contact.z);
      // A seek or initial pose evaluation has no elapsed world time:
      // it cannot provide measured foot velocity or verify a touchdown.
      // Never fabricate a stance event from a single static low-foot pose.
      const available=deltaSeconds>0&&ground!==undefined&&
        Number.isFinite(ground)&&grounded;
      // Ground contact is defined in the WORLD frame: subtracting actor
      // translation would incorrectly release a truly stationary planted
      // sole while the character walks past it.
      const speed=this.worldFootMovement.copy(contact).sub(chain.previous).length()/dt;
      const rise=Math.abs(contact.y-chain.previous.y)/dt;
      if(!available){
        chain.planted=false;chain.blend=0;chain.previous.copy(contact);
        return {chain,valid:false,ground:0,contact:contact.clone()};
      }
      const leg=chain.hip.getWorldPosition(this.b)
        .distanceTo(chain.knee.getWorldPosition(this.c))+
        chain.knee.getWorldPosition(this.c).distanceTo(ankle);
      // Scale by measured anatomy; phases are advisory, not contact markers.
      const enterHeight=Math.max(.025,leg*.065);
      const leaveHeight=Math.max(.045,leg*.12);
      const proximity=Math.abs(contact.y-ground);
      nearestSoleGapMeters=Math.min(nearestSoleGapMeters,proximity);
      nearestSoleSpeedMetersPerSecond=Math.min(nearestSoleSpeedMetersPerSecond,speed);
      if(proximity<=enterHeight){
        nearGroundFeet++;
        minimumNearGroundSpeedMetersPerSecond=Math.min(
          minimumNearGroundSpeedMetersPerSecond,speed);
      }
      rawSolePenetrationMeters=Math.max(rawSolePenetrationMeters,Math.max(0,ground-contact.y));
      const enter=proximity<=enterHeight&&speed<1.1&&rise<.9;
      if(enter)eligibleStanceFeet++;
      // Stationary idle should retain an acquired support despite source
      // breathing sway. It still releases for insufficient clearance, being
      // airborne, a moving root or an unsafe / unreachable correction.
      const keep=proximity<=leaveHeight&&
        (idleSupport||(speed<2&&rise<1.6));
      if(!chain.planted&&enter){
        chain.anchor.copy(contact);chain.anchor.y=ground;
        chain.planted=true;
      }else if(chain.planted&&!keep)chain.planted=false;
      chain.previous.copy(contact);
      const desired=chain.planted?1:0;
      chain.blend+=(1-Math.exp(-dt/(desired?.09:.11)))*(desired-chain.blend);
      if(chain.blend<1e-5)chain.blend=0;
      return {chain,valid:true,ground,contact:contact.clone()};
    });
    // Pose-only pelvis adjustment, after source FK and before residual leg IK.
    // Up/down follows observed contact residual; lateral shift and roll
    // favor the single support leg without modifying the gameplay actor.
    const support=evidence.filter(e=>e.valid&&e.chain.planted);
    if(this.pelvis&&this.chains.every(c=>c.hipFlex&&c.kneeFlex)){
      const heightTarget=grounded&&support.length?
        THREE.MathUtils.clamp(support.reduce((sum,e)=>
          sum+e.ground-e.contact.y,0)/support.length,-.035,.035):0;
      const parent=this.pelvis.parent;
      const pelvisWorld=this.pelvis.getWorldPosition(this.b);
      // Weight transfer is lateral in the CHARACTER frame, not world X:
      // the same pose must work when the actor turns toward any heading.
      const toward=support.length===1?
        this.localShift.copy(support[0]!.contact).sub(pelvisWorld)
          .dot(this.worldAxis.set(1,0,0)
            .transformDirection(this.root.matrixWorld)):0;
      const lateralTarget=grounded?
        THREE.MathUtils.clamp(toward*.12,-.024,.024):0;
      const response=1-Math.exp(-dt/.13);
      this.pelvisHeight+=(heightTarget-this.pelvisHeight)*response;
      this.pelvisLateral+=(lateralTarget-this.pelvisLateral)*response;
      this.pelvisLean+=(THREE.MathUtils.clamp(-this.pelvisLateral*.85,-.03,.03)-
        this.pelvisLean)*response;
      this.localShift.set(this.pelvisLateral,this.pelvisHeight,0);
      if(parent) {
        parent.getWorldQuaternion(this.sourceQ).invert();
        this.localShift.applyQuaternion(this.sourceQ);
      }
      // FK supplies the untouched authored pose each frame; no pelvis/root
      // drift is stored in game state or injected into animation assets.
      this.pelvis.position.add(this.localShift);
      this.pelvisRotation.setFromAxisAngle(this.worldAxis.set(0,0,1),this.pelvisLean);
      this.pelvis.quaternion.multiply(this.pelvisRotation).normalize();
      this.pelvis.updateWorldMatrix(true,true);
    }
    if(this.pelvis){
      this.lastCorrectedPosition.copy(this.pelvis.position);
      this.lastCorrectedOrientation.copy(this.pelvis.quaternion);
      this.hasLastCorrection=true;
    }
    for(const item of evidence){
      const {chain,valid,ground,contact}=item;
      if(!valid||chain.blend<1e-5)continue;
      chain.ankle.getWorldPosition(this.a);
      // Anchor is a WORLD sole surface point. The ankle IK target is the
      // measured difference from that point to its current deformed skin.
      this.scratch.copy(this.a).addScaledVector(
        this.delta.copy(chain.anchor).sub(contact),chain.blend);
      const hip=chain.hip.getWorldPosition(this.b);
      const knee=chain.knee.getWorldPosition(this.c);
      const upper=hip.distanceTo(knee),lower=knee.distanceTo(this.a);
      if(upper<minReach||lower<minReach){
        unreachableFeet++;
        // The existing C5 bones are degenerate: do not force a fallback
        // rotation. Release support smoothly rather than retaining an anchor.
        chain.planted=false;
        chain.blend*=Math.exp(-dt/.11);
        continue;
      }
      const distance=hip.distanceTo(this.scratch);
      const maxReach=(upper+lower)*.985;
      const minDistance=Math.abs(upper-lower)+.012;
      if(distance>maxReach||distance<minDistance){
        unreachableFeet++;
        // No authored foot can remain planted beyond the measured reach.
        // Fade out support; clamp only the residual correction target, NOT
        // the gameplay root or the original world-space foot anchor.
        chain.planted=false;
        chain.blend*=Math.exp(-dt/.11);
        if(distance<1e-8)continue;
        this.scratch.sub(hip).setLength(
          THREE.MathUtils.clamp(distance,minDistance,maxReach)).add(hip);
      }
      // Rollback targets belong to the existing semantic bones; there is
      // no extra IK skeleton or mutable gameplay root.
      chain.beforeHip.copy(chain.hip.quaternion);
      chain.beforeKnee.copy(chain.knee.quaternion);
      chain.beforeAnkle.copy(chain.ankle.quaternion);
      this.correction.clear();
      for(let iter=0;iter<4;iter++){
        // The deformed heel/toe moves when hip and knee rotate. Re-evaluate
        // the REAL skinned end effector every bounded iteration, instead of
        // chasing a stale ankle target derived from the original source pose.
        chain.ankle.getWorldPosition(this.a);
        this.measureSole(chain,this.a,this.sole);
        this.scratch.copy(this.a).addScaledVector(
          this.delta.copy(chain.anchor).sub(this.sole),chain.blend);
        const pivot=chain.hip.getWorldPosition(this.b);
        const reach=pivot.distanceTo(this.scratch);
        if(reach>maxReach||reach<minDistance){
          if(reach<1e-8)break;
          this.scratch.sub(pivot).setLength(
            THREE.MathUtils.clamp(reach,minDistance,maxReach)).add(pivot);
        }
        this.rotateBounded(chain.knee,chain.ankle,this.scratch,chain.kneeFlex,"knee",.14);
        this.rotateBounded(chain.hip,chain.ankle,this.scratch,chain.hipFlex,"hip-flex",.12);
        this.rotateBounded(chain.hip,chain.ankle,this.scratch,chain.hipAbduct,"hip-abduct",.075);
      }
      chain.hip.updateWorldMatrix(true,true);
      chain.ankle.getWorldPosition(this.after);
      let sole=this.measureSole(chain,this.after,this.sole);
      // On a verified support, use the two REAL skinned-foot sample points
      // and the caller's local terrain height to align ankle pitch to the
      // measured longitudinal slope. No new ankle freedom or tilt marker.
      if(chain.planted&&chain.samples.length===2&&chain.ankleFlex){
        const heelGround=this.surface.heightAt(this.heel.x,this.heel.z);
        const toeGround=this.surface.heightAt(this.toeSample.x,this.toeSample.z);
        if(heelGround!==undefined&&toeGround!==undefined&&
          Number.isFinite(heelGround)&&Number.isFinite(toeGround)){
          const groundRise=toeGround-heelGround;
          // Add the TERRAIN slope as a bounded residual. Preserve the
          // authored Kevin ankle/toe pitch on a flat surface; normal source
          // toe-off is not evidence of a sloped ground plane.
          const error=groundRise;
          if(Number.isFinite(error)&&Math.abs(error)>1e-5){
            chain.toe.getWorldPosition(this.after);
            this.scratch.copy(this.after);
            // A residual only, not a source-clip overwrite: constrain the
            // toe target by measured foot length and a gentle pitch budget.
            const along=this.toeSample.distanceTo(this.heel);
            this.scratch.y+=THREE.MathUtils.clamp(error,
              -along*.18,along*.18);
            this.rotateBounded(chain.ankle,chain.toe,this.scratch,
              chain.ankleFlex,"ankle-flex",.065);
            chain.ankle.getWorldPosition(this.after);
            sole=this.measureSole(chain,this.after,this.sole);
          }
        }
      }
      const finalPenetration=Math.max(0,ground-sole.y);
      const sourcePenetration=Math.max(0,ground-contact.y);
      const finalSlip=sole.distanceTo(chain.anchor);
      // A fixed heel or forefoot vertex cannot remain the supporting point
      // after moving farther than halfway to the opposite measured region.
      // This bound derives from THIS morphology's skinned foot length, not
      // clip names, trial-specific markers or an arbitrary world distance.
      const supportRadius=chain.samples.length===2?
        this.heel.distanceTo(this.toeSample)*.5:Infinity;
      const unsafe=finalPenetration>sourcePenetration+1e-4 ||
        finalSlip>supportRadius;
      if(unsafe){
        rejectedAnchorSlipMeters=Math.max(rejectedAnchorSlipMeters,finalSlip);
        unreachableFeet++;
        // Do not retain a locked anchor when bounded C5 IK makes penetration
        // worse or the measured foot has rolled beyond this contact patch.
        chain.hip.quaternion.copy(chain.beforeHip);
        chain.knee.quaternion.copy(chain.beforeKnee);
        chain.ankle.quaternion.copy(chain.beforeAnkle);
        chain.hip.updateWorldMatrix(true,true);
        chain.planted=false;chain.blend=0;
        chain.ankle.getWorldPosition(this.after);
        sole=this.measureSole(chain,this.after,this.sole);
      }
      if(chain.planted){
        plantedFeet++;
        maxAnchorSlipMeters=Math.max(maxAnchorSlipMeters,
          sole.distanceTo(chain.anchor));
      }
      maxPenetrationMeters=Math.max(maxPenetrationMeters,Math.max(0,ground-sole.y));
    }
    this.metrics={plantedFeet,maxAnchorSlipMeters,maxPenetrationMeters,unreachableFeet,
      sampledSoleFeet:this.footSamples,
      pelvisOffsetMeters:this.pelvisHeight,
      nearestSoleGapMeters:Number.isFinite(nearestSoleGapMeters)?nearestSoleGapMeters:0,
      nearestSoleSpeedMetersPerSecond:Number.isFinite(nearestSoleSpeedMetersPerSecond)?
        nearestSoleSpeedMetersPerSecond:0,
      nearGroundFeet,eligibleStanceFeet,
      minimumNearGroundSpeedMetersPerSecond:Number.isFinite(
        minimumNearGroundSpeedMetersPerSecond)?
        minimumNearGroundSpeedMetersPerSecond:undefined,
      rawSolePenetrationMeters,rejectedAnchorSlipMeters};
    return this.status;
  }
  /**
   * Joint-local axis-constrained gradient descent. Every frame starts from
   * authored FK and is corrected only within a small residual envelope;
   * C5 calibrated limits are enforced against the source frame's existing
   * flexion component. No second representation of the skeleton is created.
   */
  /** Solve the analytic law-of-cosines knee flexion using the *existing*
   * C5 rest-local hinge. A fully extended leg cannot acquire this bend from
   * an ankle-position gradient alone: its vertical derivative is zero. */
  private bendC5KneeTowardDistance(chain:FootChain,upper:number,lower:number,
    targetDistance:number,maxCorrection:number):void {
    const freedom=chain.kneeFlex;
    const rest=this.frames?.get(chain.knee.name)?.rest;
    if(!freedom||!rest||upper<=minReach||lower<=minReach)return;
    const distance=THREE.MathUtils.clamp(targetDistance,
      Math.abs(upper-lower)+.002,upper+lower-.002);
    const cosine=THREE.MathUtils.clamp(
      (upper*upper+lower*lower-distance*distance)/(2*upper*lower),-1,1);
    const bend=Math.PI-Math.acos(cosine);
    this.neutral.copy(rest).invert().multiply(chain.knee.quaternion).normalize();
    const projection=freedom.axis.x*this.neutral.x+
      freedom.axis.y*this.neutral.y+freedom.axis.z*this.neutral.z;
    let angle=2*Math.atan2(projection,this.neutral.w);
    if(angle>Math.PI)angle-=2*Math.PI;
    if(angle<-Math.PI)angle+=2*Math.PI;
    const desired=THREE.MathUtils.clamp(bend,freedom.min,freedom.max);
    const step=THREE.MathUtils.clamp(
      THREE.MathUtils.clamp(desired-angle,-maxCorrection,maxCorrection),
      freedom.min-angle,freedom.max-angle);
    if(Math.abs(step)<1e-7)return;
    this.rotation.setFromAxisAngle(freedom.axis,step);
    chain.knee.quaternion.multiply(this.rotation).normalize();
    chain.knee.updateWorldMatrix(true,true);
    this.correction.set(chain.knee.uuid+"/knee",step);
  }
  private rotateBounded(joint:THREE.Object3D,end:THREE.Object3D,
    target:THREE.Vector3,freedom:JointFreedom|undefined,
    channel:string,maxCorrection:number):void {
    if(!freedom)return;
    joint.updateWorldMatrix(true,true);
    const pivot=joint.getWorldPosition(this.a);
    const endAt=end.getWorldPosition(this.b);
    const radius=this.delta.copy(endAt).sub(pivot);
    if(radius.lengthSq()<1e-8)return;
    // C5 freedom axes are stored in rest-local coordinates. Rotate with
    // current world orientation for a physical world-space response.
    this.worldAxis.copy(freedom.axis).transformDirection(joint.matrixWorld);
    const gradient=this.bend.crossVectors(this.worldAxis,radius);
    const denom=gradient.lengthSq();
    if(denom<1e-10)return;
    const desired=this.sourceQ; // scratch is a quaternion, not an extra pose.
    // Use a local-axis projection of the authored orientation for conservative
    // joint limits. Multi-DOF hip bounds still restrict residual magnitude.
    this.localAxis.copy(freedom.axis);
    const key=joint.uuid+"/"+channel;
    const applied=this.correction.get(key)??0;
    let step=THREE.MathUtils.clamp(
      gradient.dot(this.delta.copy(target).sub(endAt))/(denom+1e-8),-.07,.07);
    step=THREE.MathUtils.clamp(applied+step,-maxCorrection,maxCorrection)-applied;
    if(Math.abs(step)<1e-7)return;
    // Knee and ankle pitch are single C5 hinges. Extract their signed
    // twist to prohibit hyperextension and out-of-range foot dorsiflexion.
    if(channel==="knee"||channel==="ankle-flex"){
      // C5 constraints describe REST-RELATIVE joint motion. Projecting the
      // absolute local bone quaternion would misclassify source poses whose
      // calibrated bind orientation is not the identity, especially across
      // the asymmetric and regenerated skeletons.
      const rest=this.frames?.get(joint.name)?.rest;
      if(!rest)return; // No calibrated frame -> never invent a legal hinge.
      this.neutral.copy(rest).invert().multiply(joint.quaternion).normalize();
      const projection=this.localAxis.x*this.neutral.x+
        this.localAxis.y*this.neutral.y+this.localAxis.z*this.neutral.z;
      desired.set(projection,0,0,this.neutral.w);
      let angle=2*Math.atan2(desired.x,desired.w);
      if(angle>Math.PI)angle-=2*Math.PI;
      if(angle<-Math.PI)angle+=2*Math.PI;
      const allowable=THREE.MathUtils.clamp(angle+step,
        freedom.min,freedom.max)-angle;
      // A source FK pose can already exceed its nominal C5 residual range.
      // Never jump it all the way back to a bound (which would snap the skin);
      // simply refuse residual correction that cannot move safely.
      step=Math.abs(allowable)>Math.abs(step)?0:allowable;
    }
    if(Math.abs(step)<1e-7)return;
    this.correction.set(key,applied+step);
    // Physical local hinge rotation; bone parent and skin constraints remain
    // owned by the original semantic FK runtime.
    this.rotation.setFromAxisAngle(this.localAxis,step);
    joint.quaternion.multiply(this.rotation).normalize();
    joint.updateWorldMatrix(true,true);
  }
  dispose():void {
    if(this.disposed)return;
    this.chains.length=0;this.disposed=true;
  }
}
