import {batchQuiver} from "./BatchQuiver";
import * as THREE from "three";
import type {StudioHumanModel} from "../studio/StudioHumanModel";
import type {StudioBowPreview} from "../studio/StudioArchery";
import {drawingFingerContactWorld} from "../studio/StudioArchery";
import {StudioArcheryGear} from "../studio/StudioArcheryGear";
import {KEVIN_BOW_TO_STUDIO_BOW,StudioLiveBow,propWorld,samplePropRow,
  type BowCantStyle,type BowTiltStyle} from "../studio/StudioLiveBow";
import {RELEASE_ID,RELEASE_MATCH_SECONDS,studioArrowInDrawHand,studioClipEvents,
  studioClipProps} from "../studio/StudioAnimationLibrary";
import {poseMatchWeight} from "../studio/StudioPoseMatch";
import type {JointFrame} from "../characters/geometry/AnatomicalFK";

/**
 * C6.6 Lab: the Studio's bow presentation for a Lab archer, the same as the
 * Studio's full-body bow (StudioViewport fullBodyBow / quiverDraw /
 * kevinBow), so a shot in the Lab looks as it does in the Studio:
 * - Bow · arrow from quiver: the arrow is taken from the quiver on the back
 *   at the grab, rides in the draw fingers, turns onto the arrow line and is
 *   nocked at the nock; from then the string is on the draw fingers (full
 *   draw at the clip's end).
 * - Bow · release: the bow goes where the clip's own bow prop track puts it
 *   (eased in from the full draw), the string follows the draw hand, and at
 *   the release marker the string is braced and the arrow leaves.
 * - Every other clip (idles, hits, dodges): the bow is carried as fitted to
 *   the hand, string braced, kept off the body.
 */
const NOCK_ALIGN_SECONDS=.12;
const QUIVER_ID="archer-draw-arrow-from-quiver";
const smooth=(x:number)=>{const c=THREE.MathUtils.clamp(x,0,1);return c*c*(3-2*c);};
function blendFrames(a:THREE.Matrix4,b:THREE.Matrix4,w:number):THREE.Matrix4{
  if(w<=0)return a;if(w>=1)return b;
  const pa=new THREE.Vector3(),qa=new THREE.Quaternion(),pb=new THREE.Vector3(),qb=new THREE.Quaternion(),s=new THREE.Vector3();
  a.decompose(pa,qa,s);b.decompose(pb,qb,s);
  return new THREE.Matrix4().compose(pa.lerp(pb,w),qa.slerp(qb,w),new THREE.Vector3(1,1,1));
}
/** The fitted bow frame turned so its arrow line runs from the draw fingers
 * through the rest, keeping the hand's roll (as the Studio does). */
function aimedAtFingers(fitted:THREE.Matrix4,fingers:THREE.Vector3,restLocal:THREE.Vector3):THREE.Matrix4{
  const origin=new THREE.Vector3(),hand=new THREE.Quaternion(),scale=new THREE.Vector3();
  fitted.decompose(origin,hand,scale);
  const handY=new THREE.Vector3(0,1,0).applyQuaternion(hand);
  const toBow=origin.clone().sub(fingers);
  if(toBow.lengthSq()<1e-6)return fitted;
  let z=toBow.clone().normalize();
  const x=new THREE.Vector3(),y=new THREE.Vector3();
  for(let i=0;i<5;i++){
    y.copy(handY).addScaledVector(z,-handY.dot(z));
    if(y.lengthSq()<1e-6)y.set(0,1,0).addScaledVector(z,-z.y);
    y.normalize();x.copy(y).cross(z).normalize();y.copy(z).cross(x).normalize();
    z=toBow.clone().addScaledVector(x,restLocal.x).addScaledVector(y,restLocal.y).normalize();
  }
  y.copy(handY).addScaledVector(z,-handY.dot(z)).normalize();x.copy(y).cross(z).normalize();y.copy(z).cross(x).normalize();
  return new THREE.Matrix4().makeBasis(x,y,z).setPosition(origin);
}
/** A frame seen in the body's own mirror (left and right change places). */
const reflected=(m:THREE.Matrix4)=>{const s=new THREE.Matrix4().makeScale(-1,1,1);return s.clone().multiply(m).multiply(s);};
const KEVIN_BOW=new THREE.Matrix4().makeRotationFromQuaternion(KEVIN_BOW_TO_STUDIO_BOW);

export type BowAlignment={bowTurnDeg:number;drawGapM:number;forearmOffLineDeg:number|null};
export class LabBow {
  readonly gear:StudioArcheryGear;
  private readonly live:StudioLiveBow;
  private readonly tilt:BowTiltStyle="animated";
  private readonly cant:BowCantStyle="traditional";
  /** What the last frame showed (review metrics). */
  state:{clip:string|null;mode:"carry"|"quiver"|"release"|"drawn";nocked:boolean;released:boolean;arrowInHand:boolean;
    align?:BowAlignment}=
    {clip:null,mode:"carry",nocked:false,released:false,arrowInHand:false};
  /** Physics stage 2 (aim solve): the nocked arrow's line this frame, nock
   * to arrow rest (world); null when no arrow is on the string. */
  arrowLine:{readonly nock:THREE.Vector3;readonly rest:THREE.Vector3}|null=null;
  /** How far the draw is toward full (0 at the nock, 1 at full draw and
   * while held or loosed from it). */
  drawShare=0;
  /** While drawn: how the bow, string and draw arm line up (review). */
  private measure(world:THREE.Matrix4,draw:THREE.Vector3):BowAlignment{
    const q=new THREE.Quaternion(),fq=new THREE.Quaternion(),p=new THREE.Vector3(),sc=new THREE.Vector3();
    world.decompose(p,q,sc);this.bow.handFittedWorld().decompose(new THREE.Vector3(),fq,sc);
    const rest=this.bow.arrowRestLocal.clone().applyMatrix4(world);
    const line=rest.clone().sub(draw).normalize();
    this.arrowLine={nock:draw.clone(),rest};
    const {graph,bones}=this.model.human.spike;
    const side=this.drawHand;
    const bone=(role:string)=>{const id=graph.joints.find(j=>j.role===role+"_"+side&&j.id.includes("arm["+side+",0]"))?.id;
      return id?bones.get(id)?.getWorldPosition(new THREE.Vector3()):undefined;};
    const elbow=bone("elbow"),wrist=bone("wrist");
    // The draw forearm points back along the arrow line (elbow behind it).
    const forearm=elbow&&wrist?wrist.clone().sub(elbow).normalize():null;
    return {bowTurnDeg:THREE.MathUtils.radToDeg(q.angleTo(fq)),
      drawGapM:draw.distanceTo(this.fingers()),
      forearmOffLineDeg:forearm?THREE.MathUtils.radToDeg(forearm.angleTo(line)):null};
  }
  constructor(private readonly model:StudioHumanModel,private readonly bow:StudioBowPreview,
    frames:ReadonlyMap<string,JointFrame>){
    this.live=new StudioLiveBow(model,bow,frames);
    this.gear=new StudioArcheryGear(model,bow.descriptor);
    batchQuiver(this.gear.object);
  }
  private get drawHand():"left"|"right"{return this.bow.descriptor.hand==="left"?"right":"left";}
  private fingers():THREE.Vector3{return drawingFingerContactWorld(this.model,this.drawHand);}
  /** After the clip pose is applied (and before the props are placed).
   * `again`: the same frame, its upper body since turned whole (the aim). */
  update(clip:string|null,seconds:number,floorY:number,dt:number,again=false):void{
    this.live.frameSeconds=again?0:dt;
    this.live.cleared=again;
    this.arrowLine=null;this.drawShare=0;
    let handArrow:{nock:THREE.Vector3;tip:THREE.Vector3}|null=null;
    let taken=false;
    if(clip===QUIVER_ID)({handArrow,taken}=this.quiver(seconds,floorY));
    else if(clip===RELEASE_ID)this.release(seconds,floorY);
    // 6c close-out: any other clip baked drawn (a nock marker: the longbow
    // aim clips, checked in the Studio) holds the nocked draw, braced after
    // its release marker if it has one.
    else if(clip&&studioClipEvents(clip).some(e=>e.kind==="nock"))taken=this.drawn(clip,seconds,floorY);
    else{this.live.carry(floorY);this.state={clip,mode:"carry",nocked:false,released:false,arrowInHand:false};}
    this.gear.setArrowTaken(taken||handArrow!==null);
    this.gear.update();
    this.gear.holdArrow(handArrow?handArrow.nock:null,handArrow?.tip);
  }
  private quiver(t:number,floorY:number):{handArrow:{nock:THREE.Vector3;tip:THREE.Vector3}|null;taken:boolean}{
    const events=studioClipEvents(QUIVER_ID);
    const clipLength=this.quiverSeconds;
    const at=(kind:string)=>{const e=events.find(x=>x.kind===kind);return e?e.at*clipLength:undefined;};
    const grab=at("grab")??0,nock=at("nock")??0;
    const turning=smooth((t-(nock-NOCK_ALIGN_SECONDS))/NOCK_ALIGN_SECONDS);
    const fitted=()=>this.bow.handFittedWorld();
    if(turning<=0)this.live.carry(floorY);
    else this.live.kevin({world:()=>blendFrames(fitted(),aimedAtFingers(fitted(),this.fingers(),this.bow.arrowRestLocal),turning),
      draw:()=>t>=nock?this.fingers():null,tilt:this.tilt,released:false,onBack:false,floorY});
    let handArrow:{nock:THREE.Vector3;tip:THREE.Vector3}|null=null;
    const local=studioArrowInDrawHand(QUIVER_ID);
    if(local&&t>=grab&&t<nock){
      const {graph,bones}=this.model.human.spike;
      const side=this.drawHand;
      const wristId=graph.joints.find(j=>j.role==="wrist_"+side&&j.id.includes("arm["+side+",0]"))?.id;
      const inHand=side==="right"?local:[-local[0],local[1],local[2]] as const;
      const wrist=wristId?bones.get(wristId):undefined;
      if(wrist){
        const nockAt=this.fingers();
        const held=new THREE.Vector3(...inHand).applyQuaternion(wrist.getWorldQuaternion(new THREE.Quaternion())).normalize();
        const rest=this.bow.arrowRestLocal.clone().applyMatrix4(fitted());
        handArrow={nock:nockAt,tip:held.lerp(rest.sub(nockAt).normalize(),turning).normalize()};
      }
    }
    this.drawShare=t>=nock?smooth((t-nock)/Math.max(1e-3,clipLength-nock)):0;
    this.state={clip:QUIVER_ID,mode:"quiver",nocked:t>=nock,released:false,arrowInHand:handArrow!==null,
      align:t>=nock?this.measure(blendFrames(fitted(),aimedAtFingers(fitted(),this.fingers(),this.bow.arrowRestLocal),turning),this.fingers()):undefined};
    return {handArrow,taken:t>=grab};
  }
  /** A clip's length (s), for clips other than the quiver and the release. */
  lengthOf:(id:string)=>number=()=>1;
  private drawn(clip:string,t:number,floorY:number):boolean{
    const events=studioClipEvents(clip),length=this.lengthOf(clip);
    const at=(kind:string)=>{const e=events.find(x=>x.kind===kind);return e?e.at*length:undefined;};
    const released=t>=(at("release")??Infinity);
    const world=()=>aimedAtFingers(this.bow.handFittedWorld(),this.fingers(),this.bow.arrowRestLocal);
    this.live.kevin({world,draw:()=>released?null:this.fingers(),tilt:this.tilt,released,onBack:false,floorY});
    this.drawShare=1;
    this.state={clip,mode:"drawn",nocked:!released,released,arrowInHand:false,
      align:released?undefined:this.measure(world(),this.fingers())};
    return !released;
  }
  /** The quiver clip's length (s), set by the caller from the loaded clip. */
  quiverSeconds=1.0333;
  releaseSeconds=.8;
  private release(t:number,floorY:number):void{
    const props=studioClipProps(RELEASE_ID);
    const bones=this.model.human.spike.bones;
    const holder=(id:string)=>{const b=bones.get(id);if(!b)throw new Error("Missing prop holder "+id);return b.matrixWorld.clone();};
    const events=studioClipEvents(RELEASE_ID);
    const releaseAt=(events.find(e=>e.kind==="release")?.at??0)*this.releaseSeconds;
    const released=t>=releaseAt;
    if(!props){this.live.apply(this.cant,released);
      this.state={clip:RELEASE_ID,mode:"release",nocked:!released,released,arrowInHand:false};return;}
    // (The clip is a left-hand bow's: in the other hand its props are mirrored.)
    const mirror=this.bow.descriptor.hand==="right",{holders,tracks}=props,I=new THREE.Matrix4();
    const own=(id:string,row:Parameters<typeof samplePropRow>[1],then:THREE.Matrix4)=>{
      const at=propWorld(I,samplePropRow(props.timesSeconds,row,t)).multiply(then);
      return holder(id).multiply(mirror?reflected(at):at);
    };
    const kevin=()=>own(mirror?holders.handR:holders.handL,tracks.handL,KEVIN_BOW)
      .setPosition(new THREE.Vector3().setFromMatrixPosition(this.bow.handFittedWorld()));
    const kevinDraw=()=>new THREE.Vector3().setFromMatrixPosition(own(mirror?holders.handL:holders.handR,tracks.handR,I));
    // The release starts where the quiver clip ends (full draw): ease from
    // the bow aimed at the fingers into the clip's prop over the match.
    const k=poseMatchWeight(t,RELEASE_MATCH_SECONDS);
    const world=k<1?()=>blendFrames(aimedAtFingers(this.bow.handFittedWorld(),this.fingers(),this.bow.arrowRestLocal),kevin(),k):kevin;
    const draw=k<1?()=>this.fingers().lerp(kevinDraw(),k):kevinDraw;
    this.live.kevin({world,draw,tilt:this.tilt,released,onBack:false,floorY});
    this.drawShare=1;
    this.state={clip:RELEASE_ID,mode:"release",nocked:!released,released,arrowInHand:false,
      align:released?undefined:this.measure(world(),draw())};
  }
  dispose():void{this.live.dispose();this.gear.dispose();}
}
