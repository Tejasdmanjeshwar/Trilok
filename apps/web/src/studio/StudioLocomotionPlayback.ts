import {
  CanonicalLocomotionMixer,type LocomotionIntent,type LocomotionLibrary,
  type SampledJointV1,AnimationFootPlantController,
  type MovementSnapshotV1,locomotionIntentFromSnapshot,
} from "@trilok/character-core";
import type {SemanticCharacter} from "../characters/runtime/SemanticCharacter";
import type {JointFrame} from "../characters/geometry/AnatomicalFK";
import {GroundedFootContacts,type GroundContactMetrics,type FootContactSnapshot,type GroundContactSurface} from "./GroundedFootContacts";

/** Studio-only presentation adapter; same canonical sampled-pose/FK path as C6.2. */
export class StudioLocomotionPlayback {
  readonly clipId="locomotion-preview";
  readonly durationSeconds=1;
  private readonly mixer:CanonicalLocomotionMixer;
  private readonly actorRoot:SemanticCharacter["root"];
  private readonly initialPosition:SemanticCharacter["root"]["position"];
  private readonly initialOrientation:SemanticCharacter["root"]["quaternion"];
  private lastSnapshot:MovementSnapshotV1|undefined;
  private readonly actorRootRig:string;
  private readonly contacts:GroundedFootContacts;
  private readonly contactController=new AnimationFootPlantController();
  /** Exposes an explicit temporary comparison while validated gait markers are absent. */
  private readonly comparisonMode:"authored"|"legacy"|"animation-driven";
  private playing=false;
  private looping=true;
  private speed=1;
  private seconds=0;
  private anchorMs:number|undefined;
  private disposed=false;
  private input:LocomotionIntent={forward:0,lateral:0,turn:0,grounded:true};
  private profiling={
    samples:0,plantSamples:0,nearGroundSamples:0,eligibleStanceSamples:0,
    minimumNearGroundSpeedMetersPerSecond:Infinity,
    poseTotalMs:0,contactTotalMs:0,mixerTotalMs:0,
    poseMaxMs:0,contactMaxMs:0,mixerMaxMs:0,
    maxSupportSlipMeters:0,maxSolePenetrationMeters:0,maxRawPenetrationMeters:0,
    maxRejectedSlipMeters:0,
    unreachableFrameSamples:0,
  };
  private contactMetrics:GroundContactMetrics={
    plantedFeet:0,maxAnchorSlipMeters:0,maxPenetrationMeters:0,unreachableFeet:0,
  };
  constructor(character:SemanticCharacter,library:LocomotionLibrary,
    private readonly applyPose:(samples:readonly SampledJointV1[])=>void,
    frames?:ReadonlyMap<string,JointFrame>,
    comparisonMode:"authored"|"legacy"|"animation-driven"="animation-driven",
    groundSurface?:GroundContactSurface,
    private readonly terrainReview=false){
    this.comparisonMode=comparisonMode;
    this.actorRoot=character.root;
    this.initialPosition=this.actorRoot.position.clone();
    this.initialOrientation=this.actorRoot.quaternion.clone();
    this.actorRootRig=character.graph.topologyFamilyId;
    this.mixer=new CanonicalLocomotionMixer(character.graph,library);
    this.contacts=new GroundedFootContacts(character,groundSurface,frames);
    this.paint(this.mixer.seek(0),0);
  }
  private live():void{if(this.disposed)throw new Error("Locomotion playback disposed");}
  get state(){
    return {clipId:this.clipId,timeSeconds:this.seconds,
      durationSeconds:this.durationSeconds,playing:this.playing,
      loop:this.looping,speed:this.speed};
  }
  get contactStatus():GroundContactMetrics{return this.contactMetrics;}
  /** Read-only real skinned sole sample for time-series rendered QA. */
  get footSnapshots():readonly FootContactSnapshot[]{return this.contacts.contactSnapshots();}
  /** On-demand measurements; never used as gameplay simulation time. */
  get profile(){
    const p=this.profiling,n=Math.max(1,p.samples);
    return {samples:p.samples,plantSamples:p.plantSamples,
      nearGroundSamples:p.nearGroundSamples,
      eligibleStanceSamples:p.eligibleStanceSamples,
      minimumNearGroundSpeedMetersPerSecond:Number.isFinite(
        p.minimumNearGroundSpeedMetersPerSecond)?
        p.minimumNearGroundSpeedMetersPerSecond:0,
      poseMeanMs:p.poseTotalMs/n,
      contactMeanMs:p.contactTotalMs/n,mixerMeanMs:p.mixerTotalMs/n,
      poseMaxMs:p.poseMaxMs,contactMaxMs:p.contactMaxMs,
      mixerMaxMs:p.mixerMaxMs,maxSupportSlipMeters:p.maxSupportSlipMeters,
      maxSolePenetrationMeters:p.maxSolePenetrationMeters,
      maxRawPenetrationMeters:p.maxRawPenetrationMeters,
      maxRejectedSlipMeters:p.maxRejectedSlipMeters,
      unreachableFrameSamples:p.unreachableFrameSamples};
  }
  get availableDirections(){return this.mixer.availableDirections;}
  /**
   * Deterministic, externally translated Character Studio harness. No root
   * motion is synthesized from clip displacement, and no Gameplay Lab API is
   * invoked. Snapshots are ordered by authoritative tick and simulation time.
   */
  applyMovementSnapshot(snapshot:MovementSnapshotV1,
    maxSpeedMetersPerSecond=6,maxYawRateRadiansPerSecond=Math.PI):void{
    this.live();
    const intent=locomotionIntentFromSnapshot(snapshot,
      maxSpeedMetersPerSecond,maxYawRateRadiansPerSecond);
    const previous=this.lastSnapshot;
    if(previous&&(snapshot.tick<=previous.tick ||
      snapshot.timeSeconds<=previous.timeSeconds))
      throw new Error("Movement snapshots must advance strictly in simulation time");
    const dt=previous?snapshot.timeSeconds-previous.timeSeconds:0;
    if(dt>1)throw new Error("Movement snapshot interval exceeds one second");
    // Reject unsupported authored categories before touching the root.
    this.mixer.setIntent(intent);
    if(previous){
      const displacement=Math.hypot(...snapshot.position.map((value,i)=>
        value-previous.position[i]!));
      const maxExpected=(Math.hypot(...previous.velocity)+
        Math.hypot(...snapshot.velocity))*dt*.5+.1;
      const qdot=Math.abs(snapshot.orientation.reduce((sum,v,i)=>
        sum+v*previous.orientation[i]!,0));
      if(displacement>maxExpected||qdot<Math.cos(Math.PI/6)){
        // Teleports and discontinuous turns cannot drag old world anchors.
        this.contacts.reset();this.contactController.reset();
      }
    }
    this.lastSnapshot=snapshot;
    this.playing=false;
    this.anchorMs=undefined;
    this.input=intent;
    this.actorRoot.position.set(...snapshot.position);
    this.actorRoot.quaternion.set(...snapshot.orientation);
    this.actorRoot.updateWorldMatrix(true,true);
    const pose=this.mixer.advance(dt);
    this.seconds=this.mixer.gaitPhase;
    this.paint(pose,dt);
  }
  setMovement(forward:number,lateral=0,turn=0,grounded=true):void {
    this.live();
    this.lastSnapshot=undefined;
    this.input={forward,lateral,turn,grounded};
    this.mixer.setIntent(this.input);
    // Do not discard world-space stance anchors on velocity transitions.
    // Advance one deterministic preview tick for an immediately visible slider response.
    this.paint(this.mixer.advance(1/60),1/60);
  }
  private paint(samples:readonly SampledJointV1[],dt:number):void {
    const before=performance.now();
    this.applyPose(samples);
    const posed=performance.now();
    // An authored idle on level terrain should NEVER enter the reactive
    // heel/toe/pelvis solver. Source FK is recomputed by applyPose each frame.
    // This is not permission to suppress source-animation artifacts: compare
    // raw sampled soles in the opt-in rendered diagnostic before acceptance.
    const weights=this.mixer.blendWeights;
    const hasMovingBlend=Object.entries(weights).some(([key,weight])=>
      key!=="idle"&&weight>1e-3);
    const movingIntent=Math.hypot(this.input.forward,this.input.lateral)>1e-3 ||
      Math.abs(this.input.turn)>1e-3;
    const stableIdle=this.input.grounded&&!movingIntent&&!hasMovingBlend;
    const activeContact=this.mixer.activeFootContact;
    const observations=activeContact?
      this.contacts.authoredFootObservations({
        left:activeContact.metadata.left.region,
        right:activeContact.metadata.right.region,
      }):[];
    const commands=this.contactController.update({
      dtSeconds:dt,phase:activeContact?.phase??this.mixer.gaitPhase,
      clipId:activeContact?.clipId,rigId:this.actorRootRig,
      grounded:this.input.grounded,idle:stableIdle,
      rootPosition:[
        this.actorRoot.position.x,this.actorRoot.position.y,this.actorRoot.position.z,
      ],
      metadata:activeContact?.metadata,samples:observations,
    });
    const planted=commands.some(command=>command.anchor&&command.weight>1e-5);
    if(this.comparisonMode==="animation-driven"&&stableIdle&&this.terrainReview){
      this.contactMetrics=this.contacts.applyStaticIdleTerrain(dt);
    }else if(this.comparisonMode==="authored"||
      (this.comparisonMode==="animation-driven"&&stableIdle)){
      // No grounding pass may alter valid flat-terrain authored idle.
      this.contacts.reset();
      this.contactMetrics={
        plantedFeet:0,maxAnchorSlipMeters:0,maxPenetrationMeters:0,
        unreachableFeet:0,pelvisOffsetMeters:0,
        sampledSoleFeet:this.contacts.status.sampledSoleFeet??0,
      };
    }else if(this.comparisonMode==="animation-driven"&&planted){
      this.contacts.releaseStaticIdleTerrain();
      // Only independently validated source contacts may drive the new C5
      // presentation IK. The simulation root is never modified.
      this.contactMetrics=this.contacts.applyAnimationPlants(commands,dt);
    }else if(this.comparisonMode==="animation-driven"&&activeContact){
      this.contacts.releaseStaticIdleTerrain();
      // Known phase but no supporting contact: genuine authored swing.
      this.contacts.reset();
      this.contactMetrics={
        plantedFeet:0,maxAnchorSlipMeters:0,maxPenetrationMeters:0,
        unreachableFeet:0,pelvisOffsetMeters:0,
        sampledSoleFeet:this.contacts.status.sampledSoleFeet??0,
      };
    }else if(this.comparisonMode==="legacy"){
      // Opt-in diagnostic only. This is the unstable reactive baseline,
      // never a normal moving-gait or idle presentation fallback.
      this.contactMetrics=this.contacts.apply(dt,this.input.grounded,stableIdle);
    }else{
      this.contacts.releaseStaticIdleTerrain();
      // Unknown contact evidence means authored FK, not perpetual reactive
      // hunting. Every source clip without trusted touchdown/toe-off data
      // must remain in its unmodified, explicitly documented fallback path.
      this.contacts.reset();
      this.contactMetrics={plantedFeet:0,maxAnchorSlipMeters:0,
        maxPenetrationMeters:0,unreachableFeet:0,pelvisOffsetMeters:0,
        sampledSoleFeet:this.contacts.status.sampledSoleFeet??0};
    }
    const end=performance.now();
    const p=this.profiling;
    const poseMs=posed-before,contactMs=end-posed;
    p.samples++;
    if(this.contactMetrics.plantedFeet>0)p.plantSamples++;
    if((this.contactMetrics.nearGroundFeet??0)>0)p.nearGroundSamples++;
    if((this.contactMetrics.eligibleStanceFeet??0)>0)p.eligibleStanceSamples++;
    if(this.contactMetrics.minimumNearGroundSpeedMetersPerSecond!==undefined)
      p.minimumNearGroundSpeedMetersPerSecond=Math.min(
        p.minimumNearGroundSpeedMetersPerSecond,
        this.contactMetrics.minimumNearGroundSpeedMetersPerSecond);
    if(this.contactMetrics.unreachableFeet>0)p.unreachableFrameSamples++;
    p.maxSupportSlipMeters=Math.max(p.maxSupportSlipMeters,
      this.contactMetrics.maxAnchorSlipMeters);
    p.maxSolePenetrationMeters=Math.max(p.maxSolePenetrationMeters,
      this.contactMetrics.maxPenetrationMeters);
    p.maxRawPenetrationMeters=Math.max(p.maxRawPenetrationMeters,
      this.contactMetrics.rawSolePenetrationMeters??0);
    p.maxRejectedSlipMeters=Math.max(p.maxRejectedSlipMeters,
      this.contactMetrics.rejectedAnchorSlipMeters??0);
    p.poseTotalMs+=poseMs;
    p.contactTotalMs+=contactMs;
    p.poseMaxMs=Math.max(p.poseMaxMs,poseMs);
    p.contactMaxMs=Math.max(p.contactMaxMs,contactMs);
  }
  update(nowMs:number):void {
    this.live();
    if(!Number.isFinite(nowMs))throw new Error("Invalid animation timestamp");
    if(!this.playing)return;
    if(this.anchorMs===undefined){this.anchorMs=nowMs;return;}
    const dt=Math.max(0,Math.min(1,(nowMs-this.anchorMs)/1000))*this.speed;
    this.anchorMs=nowMs;
    const started=performance.now();
    const phase=this.mixer.advance(dt);
    const mixerMs=performance.now()-started;
    this.profiling.mixerTotalMs+=mixerMs;
    this.profiling.mixerMaxMs=Math.max(this.profiling.mixerMaxMs,mixerMs);
    this.seconds=this.mixer.gaitPhase;
    this.paint(phase,dt);
  }
  seek(seconds:number):void{
    this.live();
    if(!Number.isFinite(seconds))throw new Error("Invalid animation seek");
    this.seconds=Math.max(0,Math.min(1,seconds));
    this.anchorMs=undefined;
    this.contacts.reset();
    this.contactController.reset();
    this.paint(this.mixer.seek(this.seconds),0);
  }
  setPlaying(playing:boolean):void{
    this.live();this.playing=playing;this.anchorMs=undefined;
  }
  setSpeed(speed:number):void{
    this.live();
    if(![.25,.5,1,1.5,2].includes(speed))
      throw new Error("Unsupported animation speed");
    this.speed=speed;this.anchorMs=undefined;
  }
  setLoop(loop:boolean):void{this.live();this.looping=loop;}
  step(direction:-1|1,frameRate=30):void{
    this.live();
    if(!Number.isFinite(frameRate)||frameRate<=0)
      throw new Error("Invalid frame rate");
    this.setPlaying(false);
    this.seek(Math.max(0,Math.min(1,this.seconds+direction/frameRate)));
  }
  reset():void{
    this.live();this.setPlaying(false);
    this.mixer.reset();
    if(this.lastSnapshot){
      this.actorRoot.position.copy(this.initialPosition);
      this.actorRoot.quaternion.copy(this.initialOrientation);
      this.actorRoot.updateWorldMatrix(true,true);
      this.lastSnapshot=undefined;
    }
    this.input={forward:0,lateral:0,turn:0,grounded:true};
    this.contacts.reset();this.contactController.reset();this.seek(0);
  }
  suspend():void{if(!this.disposed)this.anchorMs=undefined;}
  dispose():void {
    if(this.disposed)return;
    this.disposed=true;
    if(this.lastSnapshot){
      this.actorRoot.position.copy(this.initialPosition);
      this.actorRoot.quaternion.copy(this.initialOrientation);
      this.actorRoot.updateWorldMatrix(true,true);
    }
    this.contacts.dispose();
    this.contactController.dispose();
    this.mixer.dispose();
  }
}
