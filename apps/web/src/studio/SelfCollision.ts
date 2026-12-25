import {Quaternion,Matrix4,Vector3 as V,type Bone} from "three";
import {StudioBodyCollision} from "./StudioBodyCollision";
import {segmentDistance} from "./StudioWeaponClearance";
import {isCapsule,propFrame} from "./PropCollisionShapes";
import type {StudioHumanModel} from "./StudioHumanModel";
import type {StudioMeleePropPreview} from "./StudioMeleeProps";

export const CLEARANCE={margin:.003,epsilon:.0001,sweepStep:.012,maxSweepSteps:32,
  maxTurn:.24,turnRate:3,fitIterations:14,penalty:6};
type Side="left"|"right";
type Part={name:string;travel:number;side?:Side;a:V;b:V;r:number;oldA:V;oldB:V;endpoints:(start:V,end:V)=>void};
const part=(name:string,r:number,side?:Side):Part=>({name,r,travel:0,side,a:new V(),b:new V(),oldA:new V(),oldB:new V(),endpoints:()=>{}});
const max=Math.max,min=Math.min;

/** Frame-local broad phase. Test only the pairs that can interfere. No
 * vertex reads or newly allocated geometry inside the numerical solver. */
export class SelfCollision{
  readonly body:Part[]=[];
  readonly arms:Part[]=[];
  readonly weapons:Part[]=[];
  private pairs:[Part,Part][]=[];
  private readonly depths=new Float64Array(3);
  penalties(){
    this.sample(false,CLEARANCE.margin);
    return [this.depths[0]!*CLEARANCE.penalty,this.depths[1]!*CLEARANCE.penalty,this.depths[2]!*CLEARANCE.penalty];
  }
  private main?:StudioMeleePropPreview;
  private other?:StudioMeleePropPreview;
  private readonly bones=new Map<string,Bone>();
  private readonly d=new V();
  private readonly e=new V();
  private readonly diff=new V();
  private readonly closest=new V();
  private readonly mainEnd=new V();
  private readonly scratch=[new V(),new V(),new V(),new V()] as const;
  private previous=false;
  private tracking=false;
  private turn=0;
  private readonly axis=new V();
  private readonly delta=new Quaternion();
  private readonly leftQ=new Quaternion();
  private readonly rightQ=new Quaternion();
  private readonly leftAxis=new V();
  private readonly rightAxis=new V();
  readonly contact=new V();
  readonly requested=new V();
  readonly achieved=new V();
  hasTarget=false;
  enabled=true;
  inspect=false;
  blocked=false;
  readonly obstruction=new V();
  blockedDepth=0;
  block(){
    this.blocked=true;
    this.blockedDepth=this.depth;
    this.obstruction.copy(this.contact);
  }
  private endpointDepth=0;
  depth=0;
  pair="";
  tests=0;
  private readonly torso:StudioBodyCollision;
  /** How far a point is off the trunk's own surface (m; negative: in it). */
  offTrunk(point:V):number{return this.torso.clearance(point);}
  constructor(model:StudioHumanModel){
    const {graph,bones}=model.human.spike;
    for(const j of graph.joints)if(!this.bones.has(j.role))this.bones.set(j.role,bones.get(j.id)!);
    const bone=(name:string)=>this.bones.get(name)!;
    this.torso=new StudioBodyCollision(model);
    for(const s of this.torso.torsoCapsules()){
      const p=part("torso",s.radius);
      p.endpoints=(start,end)=>{start.copy(s.a).applyMatrix4(s.bone.matrixWorld);end.copy(s.b).applyMatrix4(s.bone.matrixWorld);};
      this.body.push(p);
    }
    const span=(a:Bone,b:Bone)=>new V().setFromMatrixPosition(a.matrixWorld).distanceTo(new V().setFromMatrixPosition(b.matrixWorld));
    const width=span(bone("shoulder_left"),bone("shoulder_right"));
    const link=(name:string,a:Bone,b:Bone,r:number,side?:Side,from=0,to=1)=>{
      const p=part(name,r,side);
      p.endpoints=(start,end)=>{
        start.setFromMatrixPosition(a.matrixWorld);end.setFromMatrixPosition(b.matrixWorld);
        this.d.subVectors(end,start);start.addScaledVector(this.d,from);end.addScaledVector(this.d,to-1);
      };
      (side?this.arms:this.body).push(p);
    };
    link("neck",bone("neck"),bone("head"),width*.16);
    const head=bone("head"),skull=part("head",width*.29);
    const up=new V(0,width*.22,0).transformDirection(model.human.spike.character.root.matrixWorld)
      .transformDirection(head.matrixWorld.clone().invert()).multiplyScalar(width*.22);
    skull.endpoints=(start,end)=>{start.copy(up).applyMatrix4(head.matrixWorld);end.copy(start);};
    this.body.push(skull);
    for(const side of ["left","right"] as const){
      const at=(id:string)=>bone(id+"_"+side);
      const limb=(name:string,a:string,b:string,k:number,arm=false,from=0,to=1)=>
        link(name,at(a),at(b),span(at(a),at(b))*k,arm?side:undefined,from,to);
      limb("thigh","hip","knee",.18,false,.06,.96);
      limb("shin","knee","ankle",.13);
      for(const leg of this.body.slice(-2))leg.side=side;
      limb("upper arm","shoulder","elbow",.145,true,.32,.94);
      limb("forearm","elbow","wrist",.135,true,.03,.90);
      link("hand",at("wrist"),at("palm"),width*.115,side,.45,1.3);
    }
    this.rebuild();
  }
  bind(main?:StudioMeleePropPreview,other?:StudioMeleePropPreview){
    if(main===this.main&&other===this.other)return;
    this.main=main;this.other=other;this.forget();
    this.weapons.length=0;
    for(const prop of [main,other]){
      if(!prop)continue;
      const s=prop.mainSocket,m=new Matrix4();
      const shapes=propFrame(prop.object).shapes;
      const head=shapes.find(x=>x.kind==="head");
      const tip=shapes.at(-1);
      if(prop===main){
        if(head?.kind==="head")this.mainEnd.lerpVectors(head.a,head.b,.5);
        else if(tip?.kind==="blade")this.mainEnd.copy(tip.b).y+=tip.r;
      }
      for(const shape of shapes){
        if(!isCapsule(shape))continue;
        const p=part(shape.kind,shape.r,prop.hand);
        p.endpoints=(start,end)=>{
          m.multiplyMatrices(s.palm.matrixWorld,s.local);
          start.copy(shape.a).applyMatrix4(m);end.copy(shape.b).applyMatrix4(m);
        };
        this.weapons.push(p);
      }
    }
    this.rebuild();
  }
  private rebuild(){
    this.pairs=[];
    for(const a of this.body)if(a.side==="left"){
      for(const b of this.body)if(b.side==="right")this.pairs.push([a,b]);
    }
    for(const a of this.arms){
      for(const b of this.body)this.pairs.push([a,b]);
      for(const b of this.arms)if(a.side==="left"&&b.side==="right")this.pairs.push([a,b]);
    }
    for(const p of this.weapons){
      for(const b of this.body)this.pairs.push([p,b]);
      for(const a of this.arms){
        // Allow only the hands gripping this handle to touch its haft.
        if(p.name==="haft"&&a.name==="hand"&&(a.side===p.side||this.main?.otherSocket))continue;
        this.pairs.push([p,a]);
      }
    }
  }
  private each(fn:(p:Part)=>void){
    this.body.forEach(fn);this.arms.forEach(fn);this.weapons.forEach(fn);
  }
  remember(){
    this.each(p=>{p.oldA.copy(p.a);p.oldB.copy(p.b);});
    this.previous=true;
  }
  forget(){this.turn=0;this.previous=false;this.blocked=false;this.hasTarget=false;}
  /** Gameplay receives a fresh authored skeleton every frame. A small
   * rigid rotation about the line through the shoulder centres preserves
   * both grips exactly. Trial rotations only update the chains to the palms.
   * Clips own the chest, foot locks, strike timing and root motion. */
  playback(seconds:number,main?:StudioMeleePropPreview,other?:StudioMeleePropPreview){
    this.bind(main,other);
    if(!this.enabled&&!this.inspect){this.forget();return;}
    this.tracking=true;
    if(seconds>.15)this.forget();
    this.blocked=false;
    const before=this.sample(true);
    if(before>CLEARANCE.epsilon&&this.enabled)this.block();
    this.hasTarget=!!main;
    if(main){
      this.requested.copy(this.mainEnd).applyMatrix4(main.mainSocket.local).applyMatrix4(main.mainSocket.palm.matrixWorld);
      this.achieved.copy(this.requested);
    }
    if(this.enabled&&(before>CLEARANCE.epsilon||this.turn!==0)){
      const L=this.bones.get("shoulder_left")!,R=this.bones.get("shoulder_right")!;
      const l=this.bones.get("palm_left")!,r=this.bones.get("palm_right")!;
      this.axis.setFromMatrixPosition(L.matrixWorld).sub(this.d.setFromMatrixPosition(R.matrixWorld)).normalize();
      this.leftQ.copy(L.quaternion);this.rightQ.copy(R.quaternion);
      this.leftAxis.copy(this.axis).applyQuaternion(L.parent!.getWorldQuaternion(this.delta).invert());
      this.rightAxis.copy(this.axis).applyQuaternion(R.parent!.getWorldQuaternion(this.delta).invert());
      const rotate=(angle:number)=>{
        L.quaternion.copy(this.leftQ).premultiply(this.delta.setFromAxisAngle(this.leftAxis,angle));
        R.quaternion.copy(this.rightQ).premultiply(this.delta.setFromAxisAngle(this.rightAxis,angle));
        l.updateWorldMatrix(true,false);r.updateWorldMatrix(true,false);
      };
      const change=CLEARANCE.turnRate*Math.max(0,seconds);
      const low=max(-CLEARANCE.maxTurn,this.turn-change),high=min(CLEARANCE.maxTurn,this.turn+change);
      let best=0,score=Infinity;
      const tryTurn=(angle:number)=>{
        rotate(angle);
        // When a clip starts inside a volume the previous frame can
        // dominate the sweep. Reward progress out of the overlap too.
        const cost=this.sample(true)+this.endpointDepth+Math.abs(angle)*.002;
        if(cost<score){best=angle;score=cost;}
      };
      const centre=Math.max(low,Math.min(high,0));
      tryTurn(centre);
      if(this.turn!==centre)tryTurn(this.turn);
      if(score>CLEARANCE.epsilon){
        if(low!==centre)tryTurn(low);
        if(high!==centre)tryTurn(high);
        if(score>CLEARANCE.epsilon){
          // A hand and the back of a long haft can favour opposite
          // corrections. Check the two half steps before giving up.
          tryTurn((low+centre)*.5);tryTurn((high+centre)*.5);
        }
      }
      this.turn=best;rotate(best);
      L.updateWorldMatrix(false,true);R.updateWorldMatrix(false,true);
      this.blocked=before>CLEARANCE.epsilon;
      this.sample();
      if(main)this.achieved.copy(this.mainEnd).applyMatrix4(main.mainSocket.local).applyMatrix4(main.mainSocket.palm.matrixWorld);
    }else{
      this.turn=0;
      if(before>0)this.sample();
    }
    this.remember();
    this.tracking=false;
  }
  /** Positive depth is intrusion inside the safety margin. Relative
   * endpoint travel bounds how far two segments can close during a step. */
  sample(sweep=false,margin=0):number{
    const moving=this.previous&&sweep;
    this.each(p=>{
      p.endpoints(p.a,p.b);
      p.travel=moving?Math.sqrt(max(p.a.distanceToSquared(p.oldA),p.b.distanceToSquared(p.oldB))):0;
    });
    this.endpointDepth=0;this.depth=0;this.pair="";this.tests=0;this.depths.fill(0);
    for(const [p,q] of this.pairs){
      // A shoulder adjustment cannot fix lower-body interference.
      if(this.tracking&&(p.name==="thigh"||p.name==="shin"))continue;
      const radius=p.r+q.r+margin;
      const a=p.a,b=p.b,c=q.a,d=q.b;
      const old=p.travel+q.travel;
      const pad=radius+old;
      if(min(a.x,b.x)>max(c.x,d.x)+pad||min(c.x,d.x)>max(a.x,b.x)+pad||
         min(a.y,b.y)>max(c.y,d.y)+pad||min(c.y,d.y)>max(a.y,b.y)+pad||
         min(a.z,b.z)>max(c.z,d.z)+pad||min(c.z,d.z)>max(a.z,b.z)+pad)continue;
      this.tests++;
      const distance=segmentDistance(a,b,c,d,this.d,this.e,this.diff,this.closest);
      let depth=radius-distance;
      this.endpointDepth=max(this.endpointDepth,depth);
      if(depth>this.depth)this.contact.copy(this.closest);
      if(moving&&old>CLEARANCE.sweepStep&&distance<radius+old){
        const [u,v,w,x]=this.scratch;
        const n=min(CLEARANCE.maxSweepSteps,Math.ceil(old/CLEARANCE.sweepStep));
        for(let i=1;i<n;i++){
          const t=i/n;
          const z=radius-segmentDistance(u.lerpVectors(p.oldA,a,t),v.lerpVectors(p.oldB,b,t),
            w.lerpVectors(q.oldA,c,t),x.lerpVectors(q.oldB,d,t),this.d,this.e,this.diff,this.closest);
          if(z>max(depth,this.depth))this.contact.copy(this.closest);
          depth=max(depth,z);
        }
      }
      if(depth>0){
        const index=p.name==="hand"||p.name==="upper arm"||p.name==="forearm"?p.side==="left"?0:1:2;
        this.depths[index]=max(depth,this.depths[index]!);
      }
      if(depth>this.depth){this.depth=depth;this.pair=p.name+" / "+q.name;}
    }
    return this.depth;
  }
}
