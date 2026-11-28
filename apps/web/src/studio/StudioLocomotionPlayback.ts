import {
  CanonicalLocomotionMixer,composeCanonicalPoseLayers,
  type CanonicalPoseLayerV1,type LocomotionIntent,type LocomotionLibrary,
  type SampledJointV1,
} from "@trilok/character-core";
import type {SemanticCharacter} from "../characters/runtime/SemanticCharacter";
import type {GroundContactMetrics} from "./GroundedFootContacts";

/** Studio-only presentation adapter; same canonical sampled-pose/FK path as C6.2. */
export class StudioLocomotionPlayback {
  readonly clipId="locomotion-preview";
  readonly durationSeconds=1;
  private readonly mixer:CanonicalLocomotionMixer;
  private layers:readonly CanonicalPoseLayerV1[]=[];
  private playing=false;
  private looping=true;
  private speed=1;
  private seconds=0;
  private anchorMs:number|undefined;
  private disposed=false;
  private input:LocomotionIntent={forward:0,lateral:0,turn:0,grounded:true};
  private contactMetrics:GroundContactMetrics={
    plantedFeet:0,maxAnchorSlipMeters:0,maxPenetrationMeters:0,unreachableFeet:0,
  };
  constructor(private readonly character:SemanticCharacter,library:LocomotionLibrary,
    private readonly applyPose:(samples:readonly SampledJointV1[])=>void,
    _frames?:unknown){
    this.mixer=new CanonicalLocomotionMixer(character.graph,library);
    this.paint(this.mixer.seek(0),0);
  }
  private live():void{if(this.disposed)throw new Error("Locomotion playback disposed");}
  get state(){
    return {clipId:this.clipId,timeSeconds:this.seconds,
      durationSeconds:this.durationSeconds,playing:this.playing,
      loop:this.looping,speed:this.speed};
  }
  get contactStatus():GroundContactMetrics{return this.contactMetrics;}
  /** C6.4 Studio composition hook. Existing C5 constraints are captured in
   * the upper-body source pose; never move the actor root. */
  setPoseLayers(layers:readonly CanonicalPoseLayerV1[]):void {
    this.live();
    const candidates=layers.map(layer=>({...layer,joints:[...layer.joints],
      pose:layer.pose.map(joint=>({...joint})),
      referencePose:layer.referencePose?.map(joint=>({...joint}))}));
    const sampled=this.mixer.seek(this.seconds);
    const composed=composeCanonicalPoseLayers(this.character.graph,sampled,candidates);
    this.layers=candidates;
    this.applyPose(composed);
  }
  get availableDirections(){return this.mixer.availableDirections;}
  setMovement(forward:number,lateral=0,turn=0,grounded=true):void {
    this.live();
    this.input={forward,lateral,turn,grounded};
    this.mixer.setIntent(this.input);
    // Do not discard world-space stance anchors on velocity transitions.
    // Advance one deterministic preview tick for an immediately visible slider response.
    this.paint(this.mixer.advance(1/60),1/60);
  }
  private paint(samples:readonly SampledJointV1[],_dt:number):void {
    this.applyPose(composeCanonicalPoseLayers(this.character.graph,samples,this.layers));
    // C6.3 grounding was not accepted. Keep the source-authored FK pose
    // intact for Studio layering; never run reactive foot IK in normal playback.
    this.contactMetrics={plantedFeet:0,maxAnchorSlipMeters:0,
      maxPenetrationMeters:0,unreachableFeet:0};
  }
  update(nowMs:number):void {
    this.live();
    if(!Number.isFinite(nowMs))throw new Error("Invalid animation timestamp");
    if(!this.playing)return;
    if(this.anchorMs===undefined){this.anchorMs=nowMs;return;}
    const dt=Math.max(0,Math.min(1,(nowMs-this.anchorMs)/1000))*this.speed;
    this.anchorMs=nowMs;
    const phase=this.mixer.advance(dt);
    this.seconds=this.mixer.gaitPhase;
    this.paint(phase,dt);
  }
  seek(seconds:number):void{
    this.live();
    if(!Number.isFinite(seconds))throw new Error("Invalid animation seek");
    this.seconds=Math.max(0,Math.min(1,seconds));
    this.anchorMs=undefined;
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
    // A timeline reset must not silently discard equipment contact layers.
    // Only disposal or an explicit user layer change removes these masks.
    this.input={forward:0,lateral:0,turn:0,grounded:true};
    this.seek(0);
  }
  suspend():void{if(!this.disposed)this.anchorMs=undefined;}
  dispose():void {
    if(this.disposed)return;
    this.disposed=true;
    this.mixer.dispose();
  }
}
