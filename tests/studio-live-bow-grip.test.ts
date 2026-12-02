import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {make} from "./helpers/studio-two-hand-fixtures";
import {StudioPosePreview} from "../apps/web/src/studio/StudioPosePreview";
import {StudioBowPreview} from "../apps/web/src/studio/StudioArchery";
import {KEVIN_BOW_TO_STUDIO_BOW,StudioLiveBow,propWorld} from "../apps/web/src/studio/StudioLiveBow";
import {HAND_SURFACE_REGIONS,sourceHandSamples} from "../apps/web/src/studio/StudioSourceContact";

/**
 * Kevin's archer clips aim the bow with his own wrist, but the handle centre
 * sits in our fitted fist and the arrow rests on top of the bow hand (the
 * index knuckle), beside the handle on the side away from the thumb.
 */
const BODIES=[["default",{}],["tall",{"macro/height":1,"macro/weight":1,"macro/muscle":1}]] as const;
const deg=THREE.MathUtils.degToRad;
/** Kevin's bow prop on the left wrist (B-handProp.L): shot clips and back clips. */
const KEVIN_ROWS={
  shot:[-0.017291,-0.056606,0.129859,0.494887,-0.560232,-0.101359,0.65647],
  back:[0.013247,-0.092084,0.074547,0.494889,-0.560232,-0.101357,0.656469],
} as const;

describe.each(BODIES)("arrow rest on the bow hand (%s body)",(name,body)=>{
  it("keeps the handle centre in the fist and passes the arrow over the bow hand",()=>{
    const {human,model}=make(body as Record<string,number>);
    try{
      const pose=new StudioPosePreview(model);
      pose.setGrip("bow-left");
      const bow=new StudioBowPreview(model,pose.bowPoseResult!);
      const live=new StudioLiveBow(model,bow,pose.animationFrames);
      const d=bow.descriptor;
      const fitted=bow.handFittedWorld();
      const centre=new THREE.Vector3().setFromMatrixPosition(fitted);
      const samples=sourceHandSamples(model,"left");
      const mesh=model.human.mesh;
      mesh.updateWorldMatrix(true,false);
      const skin:THREE.Vector3[]=[];
      for(const region of HAND_SURFACE_REGIONS)for(const id of samples.get(region)??[])
        skin.push(mesh.getVertexPosition(id,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld));
      /** Least skin clearance of the arrow shaft, from a 60 cm draw to 10 cm past the rest. */
      const clearance=(world:THREE.Matrix4,rest:THREE.Vector3)=>{
        const nock=new THREE.Vector3(rest.x,rest.y,-.6).applyMatrix4(world);
        const at=rest.clone().applyMatrix4(world);
        const tip=at.clone().addScaledVector(at.clone().sub(nock).normalize(),.1);
        const line=new THREE.Line3(nock,tip),closest=new THREE.Vector3();
        let least=Infinity;
        for(const v of skin){line.closestPointToPoint(v,true,closest);least=Math.min(least,v.distanceTo(closest));}
        return least-d.arrowRest.shaftRadiusMeters;
      };
      const old=new THREE.Vector3(d.arrowRest.lateralOffsetMeters,0,0);
      const wrist=human.spike.bones.get("root/humanoid[0]/arm[left,0]/wrist/joint")!;
      const worlds:[string,THREE.Matrix4][]=[
        ...[0,50,-60].map(r=>["roll "+r,
          fitted.clone().multiply(new THREE.Matrix4().makeRotationY(deg(r)))] as [string,THREE.Matrix4]),
        ...Object.entries(KEVIN_ROWS).map(([k,r])=>{
          const kevin=propWorld(wrist.matrixWorld,{position:new THREE.Vector3(r[0],r[1],r[2]),
            rotation:new THREE.Quaternion(r[3],r[4],r[5],r[6])})
            .multiply(new THREE.Matrix4().makeRotationFromQuaternion(KEVIN_BOW_TO_STUDIO_BOW));
          // Kevin's own offset puts the handle centre off our fist.
          expect(new THREE.Vector3().setFromMatrixPosition(kevin).distanceTo(centre)).toBeGreaterThan(.02);
          return ["Kevin "+k,kevin.setPosition(centre)] as [string,THREE.Matrix4];
        }),
      ];
      for(const [label,world] of worlds){
        const rest=live.restIn(world);
        console.log("arrow rest",name,label,"cm",rest.toArray().map(v=>(v*100).toFixed(1)).join(" "),
          "clearance mm",(clearance(world,rest)*1000).toFixed(1),"old mm",(clearance(world,old)*1000).toFixed(1));
        // Up on the hand: above the handle centre, within the handle's reach.
        expect(rest.y).toBeGreaterThan(.02);
        expect(rest.y).toBeLessThan(d.handleLengthMeters/2+.03);
        expect(Math.abs(rest.x)).toBeCloseTo(Math.abs(d.arrowRest.lateralOffsetMeters),9);
        // Skin is sampled at vertices: a shaft lying on the knuckle reads a
        // few millimetres either side of zero.
        expect(clearance(world,rest),"arrow through the bow hand, "+label).toBeGreaterThan(-.0025);
        if(label==="roll 0")expect(clearance(world,old),
          "the old rest at the handle centre ran into the fingers").toBeLessThan(-.0015);
      }
    }finally{human.dispose();}
  },120000);
});
