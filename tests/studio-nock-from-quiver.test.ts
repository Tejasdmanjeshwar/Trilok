import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {make} from "./helpers/studio-two-hand-fixtures";
import {StudioPosePreview} from "../apps/web/src/studio/StudioPosePreview";
import {StudioBowPreview,drawingFingerContactWorld} from "../apps/web/src/studio/StudioArchery";
import {StudioArcheryGear} from "../apps/web/src/studio/StudioArcheryGear";
import {StudioAnimationPlayback} from "../apps/web/src/studio/StudioAnimationPlayback";
import {loadBakedStudioAnimation,studioClipEvents,studioClipProps,studioNockTiming,
  isFullBodyStudioAnimation} from "../apps/web/src/studio/StudioAnimationLibrary";
import {NOCK_ID,NOCK_READY_ID,isDrawArmJoint,isNockBodyJoint}
  from "../apps/web/src/studio/StudioNockFromQuiver";
import {steerNock} from "../apps/web/src/studio/StudioNockSteer";
import {KEVIN_BOW_TO_STUDIO_BOW,nockOnString,propWorld,samplePropRow} from "../apps/web/src/studio/StudioLiveBow";
import {ANIMATION_CATALOG} from "../apps/web/src/studio/StudioAnimationCatalog";

/**
 * Bow · arrow from quiver: the draw hand reaches over its shoulder to the
 * arrows, draws one up the quiver's line, swings it over and outside the
 * shoulder, and brings it to the string at Bow · draw's start.
 */
const BODIES=[["default",{}],["tall",{"macro/height":1,"macro/weight":1,"macro/muscle":1}]] as const;
const deg=THREE.MathUtils.radToDeg;

describe("arrow-from-quiver clip",()=>{
  it("is a full-body bow clip with grab and nock markers, ending on Bow · draw's first frame",()=>{
    expect(isFullBodyStudioAnimation(NOCK_ID)).toBe(true);
    expect(ANIMATION_CATALOG.find(e=>e.assetId===NOCK_ID)?.label).toBe("Bow · arrow from quiver");
    const events=studioClipEvents(NOCK_ID);
    expect(events.map(e=>e.kind)).toEqual(["grab","nock"]);
    const m=studioNockTiming(NOCK_ID)!;
    expect(m.grab<m.lift&&m.lift<m.swing&&m.swing<m.settle&&m.settle<m.duration).toBe(true);
    const {human}=make();
    try{
      const graph=human.spike.graph;
      const clip=loadBakedStudioAnimation(NOCK_ID,graph);
      const ready=loadBakedStudioAnimation(NOCK_READY_ID,graph);
      expect(clip.durationSeconds).toBeCloseTo(m.duration,6);
      expect(events[0]!.at*m.duration).toBeCloseTo(m.grab,6);
      expect(events[1]!.at*m.duration).toBeCloseTo(m.settle,6);
      for(const t of clip.tracks){
        const r=ready.tracks.find(x=>x.jointId===t.jointId&&x.channel===t.channel)!;
        const a=t.values.at(-1)!,b=r.values[0]!;
        expect(Math.abs(a.reduce((s,v,i)=>s+v*b[i]!,0)),t.jointId).toBeCloseTo(1,6);
      }
      const moving=clip.tracks.filter(t=>t.values.some(v=>v.some((x,i)=>Math.abs(x-t.values[0]![i]!)>1e-6)));
      expect(moving.some(t=>isDrawArmJoint(t.jointId))).toBe(true);
      expect(moving.some(t=>isNockBodyJoint(t.jointId))).toBe(true);
      expect(moving.every(t=>isDrawArmJoint(t.jointId)||isNockBodyJoint(t.jointId))).toBe(true);
    }finally{human.dispose();}
  },120000);

  it.each(BODIES)("draws the arrow smoothly, clear of the body, with a natural arm, into Bow · draw (%s body)",(name,body)=>{
    const {human,model}=make(body as Record<string,number>);
    try{
      const pose=new StudioPosePreview(model);
      pose.setGrip("bow-left");pose.setPose("neutral");
      const bow=new StudioBowPreview(model,pose.bowPoseResult!);
      const gear=new StudioArcheryGear(model,bow.descriptor);
      const graph=human.spike.graph,bones=human.spike.bones;
      const m=studioNockTiming(NOCK_ID)!;
      const K=new THREE.Matrix4().makeRotationFromQuaternion(KEVIN_BOW_TO_STUDIO_BOW);
      const joint=(role:string,side="right")=>bones.get(graph.joints.find(x=>
        x.role===role+"_"+side&&x.id.includes("arm["+side+",0]"))!.id)!;
      const at=(b:THREE.Object3D)=>b.getWorldPosition(new THREE.Vector3());
      // Skin the arrow must clear: everything but the draw arm and hand.
      const mesh=human.mesh,idx=mesh.geometry.getAttribute("skinIndex"),wt=mesh.geometry.getAttribute("skinWeight");
      // (and the bow hand and forearm: the arrow rests on the bow hand).
      const drawArm=new Set(graph.joints.filter(j=>j.id.includes("arm[right,0]")||j.role==="clavicle_right"||
        (j.id.includes("arm[left,0]")&&!/shoulder|elbow/.test(j.role)))
        .map(j=>human.spike.skeleton.bones.indexOf(bones.get(j.id)!)));
      const bodyVertices:number[]=[];
      for(let i=0;i<idx.count;i+=2){
        let best=-1,w=0;
        for(let k=0;k<4;k++)if(wt.getComponent(i,k)>w){w=wt.getComponent(i,k);best=idx.getComponent(i,k);}
        const bone=human.spike.skeleton.bones[best]!.name;
        // Skin helper bones of the same arm parts.
        if(drawArm.has(best)||/(ARM|HAND|WRIST|ELBOW|FINGER|THUMB|CLAVICLE)_RIGHT/.test(bone)||
          /(FOREARM|HAND|WRIST|FINGER|THUMB)_LEFT/.test(bone))continue;
        bodyVertices.push(i);
      }
      const armLength=at(joint("shoulder")).distanceTo(at(joint("elbow")))+at(joint("elbow")).distanceTo(at(joint("wrist")));
      const fps=60;
      let previous:THREE.Vector3|undefined,previousTip:THREE.Vector3|undefined,lastDraw:THREE.Vector3|undefined,lastAuthored:THREE.Vector3|undefined;
      let maxStep=0,maxStepAt="",maxTurn=0,maxTurnAt="",minElbow=180,maxElbow=0,maxWrist=0;
      let leastArrow=Infinity,leastArrowAt=0,atGrab=Infinity,stringGap=Infinity,drawStep=0,drawStepAt="";
      const run=(id:string,until:number)=>{
        const clip=loadBakedStudioAnimation(id,graph),props=studioClipProps(id)!;
        const player=new StudioAnimationPlayback(human.spike.character,clip,samples=>pose.applyAnimationSamples(samples));
        const end=Math.min(until,clip.durationSeconds);
        for(let f=0;f<=Math.round(end*fps);f++){
          const t=Math.min(end,f/fps);
          player.seek(t);human.spike.character.root.updateMatrixWorld(true);
          const row=(left:boolean)=>samplePropRow(props.timesSeconds,left?props.tracks.handL:props.tracks.handR,t);
          const bowWorld=()=>propWorld(bones.get(props.holders.handL)!.matrixWorld.clone(),row(true)).multiply(K)
            .setPosition(new THREE.Vector3().setFromMatrixPosition(bow.handFittedWorld()));
          const clipDraw=()=>new THREE.Vector3().setFromMatrixPosition(
            propWorld(bones.get(props.holders.handR)!.matrixWorld.clone(),row(false)));
          const rig={model,frames:pose.animationFrames,gear,bowHand:"left" as const,bowWorld,
            braceLocal:bow.braceNockLocal,restLocal:bow.arrowRestLocal.clone(),arrowLength:bow.descriptor.arrowLengthMeters};
          const r=id===NOCK_ID?steerNock(rig,{kind:"nock",t,timing:m}):steerNock(rig,{kind:"lead",t,clipDraw});
          const label=id.slice(11)+"@"+t.toFixed(2);
          const hand=drawingFingerContactWorld(model,"right");
          if(id===NOCK_ID&&Math.abs(t-m.grab)<.5/fps)atGrab=hand.distanceTo(gear.arrowNockWorld());
          if(previous&&id===NOCK_ID){const step=hand.distanceTo(previous);if(step>maxStep){maxStep=step;maxStepAt=label;}}
          previous=hand;
          const S=at(joint("shoulder")),E=at(joint("elbow")),W=at(joint("wrist"));
          const elbow=deg(S.clone().sub(E).angleTo(W.clone().sub(E)));
          minElbow=Math.min(minElbow,elbow);maxElbow=Math.max(maxElbow,elbow);
          const middle=bones.get(graph.joints.find(j=>j.role==="finger_middle_0"&&j.id.includes("arm[right,0]"))!.id)!;
          maxWrist=Math.max(maxWrist,deg(W.clone().sub(E).angleTo(at(middle).sub(W))));
          // The hand meets the braced string, and the string is drawn without a jump.
          const world=bowWorld();
          if(id===NOCK_ID&&t>=m.settle)stringGap=Math.min(stringGap,hand.distanceTo(bow.braceNockLocal.applyMatrix4(world)));
          // Bow · draw: the lead-in draws the string no faster than the
          // authored draw does (plus 3 cm a frame), with no jump at the clip change.
          const restAt=new THREE.Vector3(bow.descriptor.arrowRest.lateralOffsetMeters,.05,0);
          const onString=(p:THREE.Vector3)=>nockOnString(world,p,bow.descriptor,restAt)??bow.braceNockLocal;
          const nock=id===NOCK_ID?bow.braceNockLocal:onString(r.draw??clipDraw());
          const authored=id===NOCK_ID?bow.braceNockLocal:onString(clipDraw());
          if(lastDraw&&lastAuthored){
            const step=nock.distanceTo(lastDraw)-(id===NOCK_ID?0:authored.distanceTo(lastAuthored));
            if(step>drawStep){drawStep=step;drawStepAt=label;}
          }
          lastDraw=nock;lastAuthored=authored;
          if(!r.arrow){previousTip=undefined;continue;}
          if(previousTip){const turn=deg(previousTip.angleTo(r.arrow.tip));if(turn>maxTurn){maxTurn=turn;maxTurnAt=label;}}
          previousTip=r.arrow.tip.clone();
          // Shaft out of the quiver clears the body (the part below the rim
          // is inside the quiver tube).
          const inside=Math.max(0,bow.descriptor.arrowLengthMeters-r.arrow.nock.distanceTo(gear.arrowRimWorld()));
          const out=bow.descriptor.arrowLengthMeters-inside;
          // Until it lies on the bow (from there it is the drawn arrow, which
          // the live-bow tests cover).
          if(out<.08||t>=m.settle)continue;
          const tip=r.arrow.nock.clone().addScaledVector(r.arrow.tip,out);
          const line=new THREE.Line3(r.arrow.nock,tip),c=new THREE.Vector3(),v=new THREE.Vector3();
          mesh.updateWorldMatrix(true,false);
          for(const i of bodyVertices){
            mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
            line.closestPointToPoint(v,true,c);
            if(c.distanceTo(r.arrow.nock)<.05)continue;
            const d=v.distanceTo(c);
            if(d<leastArrow){leastArrow=d;leastArrowAt=t;}
          }
        }
        player.dispose();
      };
      run(NOCK_ID,Infinity);
      run(NOCK_READY_ID,.5);
      console.log("nock motion",name,JSON.stringify({armLength:+armLength.toFixed(3),grabCm:+(atGrab*100).toFixed(1),stringGapCm:+(stringGap*100).toFixed(1),
        maxStepCmPerFrame:+(maxStep*100).toFixed(1),maxStepAt,maxArrowTurnDegPerFrame:+maxTurn.toFixed(1),maxTurnAt,
        drawStepCmPerFrame:+(drawStep*100).toFixed(1),drawStepAt,
        elbowDeg:[+minElbow.toFixed(0),+maxElbow.toFixed(0)],maxWristDeg:+maxWrist.toFixed(0),
        arrowClearCm:+(leastArrow*100).toFixed(1),arrowClearAt:+leastArrowAt.toFixed(2)}));
      expect(atGrab).toBeLessThan(.02);
      expect(stringGap).toBeLessThan(.02);
      // Smooth at 60 fps: the hand moves at most 5.5 arm lengths a second
      // (2.8 m/s on the default body),
      // the arrow turns at most 8° a frame; the string jumps at most 3 cm a
      // frame beyond the authored draw.
      expect(maxStep).toBeLessThan(5.5*armLength/fps);
      expect(maxTurn).toBeLessThan(8);
      expect(drawStep).toBeLessThan(.03);
      expect(minElbow).toBeGreaterThan(30);expect(maxElbow).toBeLessThan(178);
      expect(maxWrist).toBeLessThan(60);
      expect(leastArrow).toBeGreaterThan(.01);
      gear.dispose();
    }finally{human.dispose();}
  },300000);
});
