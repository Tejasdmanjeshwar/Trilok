import {refreshSkin} from "../apps/web/src/studio/RefreshSkin";
import {expect,it} from "vitest";
import {Group,LineSegments,Ray,Scene,Vector3} from "three";
import {DrawPose} from "../apps/web/src/core/DrawPose";
import {SelfCollision} from "../apps/web/src/studio/SelfCollision";
import {SelfCollisionView,bodyDefaults} from "../apps/web/src/studio/SelfCollisionView";
import {buildLoadout,disposeLoadout,clipSamples,human,loadClip,model,pose,spike} from "./studio-held-4c-harness";

const root=spike.character.root;
const parts=(c:SelfCollision)=>[...c.body,...c.arms];
function snapshot(c:SelfCollision){
  c.sample();
  return parts(c).map(p=>({a:p.a.clone(),b:p.b.clone(),r:p.r}));
}

it("calibrates every capsule before first draw and after replacing the actor parent",()=>{
  pose.applyAnimationSamples([]);
  root.updateMatrixWorld(true);
  const reference=snapshot(new SelfCollision(model));
  expect(reference).toHaveLength(18);
  try {
    for(const [x,z,yaw] of [[-2.98,1.95,2.35],[2.48,-3.05,-.75],[0,0,1.57]] as const){
      const actor=new Group();
      actor.add(root);
      actor.position.set(x,0,z);
      actor.rotation.y=yaw;
      actor.updateWorldMatrix(true,true);
      const fitted=new SelfCollision(model);
      const check=()=>snapshot(fitted).forEach(({a,b,r},i)=>{
        const rest=reference[i]!;
        expect(actor.worldToLocal(a).distanceTo(rest.a)).toBeLessThan(1e-6);
        expect(actor.worldToLocal(b).distanceTo(rest.b)).toBeLessThan(1e-6);
        // Use the same one-micrometre tolerance for skin-derived radii and endpoints.
        expect(Math.abs(r-rest.r)).toBeLessThan(1e-6);
      });
      check();
      actor.updateMatrixWorld(true);
      check();
    }
  } finally { root.removeFromParent(); root.updateMatrixWorld(true); }
});

it("fits gada and mace palms at the origin between arena calibration and reattachment",()=>{
  const actor=new Group();
  actor.position.set(2.48,0,-3.05);
  actor.rotation.y=-.75;
  actor.add(root);
  try {
    pose.applyAnimationSamples([]);
    const c=new SelfCollision(model);
    const reference=snapshot(c);
    actor.remove(root);
    refreshSkin(model);
    for(const id of ["gada","mace"] as const){
      const gear=buildLoadout(id,"right","none");
      try { expect(gear.weapon?.mainSocket.palm).toBeDefined(); }
      finally {disposeLoadout(gear);}
    }
    actor.add(root);
    pose.applyAnimationSamples([]);
    refreshSkin(model);
    expect(snapshot(c)).toEqual(reference);
    expect(human.mesh.bindMatrixInverse.equals(human.mesh.matrixWorld.clone().invert())).toBe(true);
  } finally { root.removeFromParent();refreshSkin(model); }
});

it("keeps the calibrated body when changing equipment and clearing sweep history",()=>{
  pose.applyAnimationSamples([]);
  const c=new SelfCollision(model);
  const reference=snapshot(c);
  for(const id of ["sword","gada"] as const){
    const gear=buildLoadout(id,"right","none");
    try{
      c.bind(gear.weapon);
      expect(c.weapons.length).toBeGreaterThan(0);
      c.sample();
      c.remember();
      c.bind();
      c.forget();
      expect(c.weapons).toHaveLength(0);
      pose.applyAnimationSamples([]);
      expect(snapshot(c)).toEqual(reference);
    } finally {disposeLoadout(gear);}
  }
});

it("draws the interpolated skeleton without moving authoritative endpoints or sweep history",()=>{
  const scene=new Scene(),actor=new Group(),view=new SelfCollisionView(scene,{...bodyDefaults(),volumes:true});
  actor.add(root);
  const draw=new DrawPose([actor]);
  try{
    const c=new SelfCollision(model);
    draw.capture();
    actor.position.x=.4;
    actor.updateMatrixWorld(true);
    const current=snapshot(c);
    c.remember();
    draw.apply(.5);
    actor.updateMatrixWorld(true);
    view.draw(c);
    const lines=scene.children[0] as LineSegments;
    const positions=lines.geometry.getAttribute("position");
    // Opposite longitudinal lines are separated by eight cap segments.
    current.forEach(({a,b},i)=>{
      for(const [j,p] of [a,b].entries()){
        const index=i*72+j;
        const centre=new Vector3().fromBufferAttribute(positions,index)
          .lerp(new Vector3().fromBufferAttribute(positions,index+18),.5);
        expect(centre.distanceTo(p.clone().setX(p.x-.2))).toBeLessThan(1e-6);
      }
      const part=parts(c)[i]!;
      expect([part.a,part.b,part.oldA,part.oldB]).toEqual([a,b,a,b]);
    });
  } finally { draw.restore();view.dispose();root.removeFromParent();root.updateMatrixWorld(true); }
});

// Independent containment check against posed skin triangles. Cast a slightly
// oblique ray so a centre on the symmetry plane avoids shared triangle edges.
function insideSkin(){
  const mesh=human.mesh,index=mesh.geometry.index!;
  root.updateMatrixWorld(true);
  const vertices=Array.from({length:mesh.geometry.attributes.position!.count},(_,i)=>
    mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld));
  const ray=new Ray(new Vector3(),new Vector3(.17,.013,1).normalize()),hit=new Vector3();
  return (centre:Vector3)=>{
    ray.origin.copy(centre);
    let count=0;
    for(let i=0;i<index.count;i+=3){
      if(ray.intersectTriangle(vertices[index.getX(i)]!,vertices[index.getX(i+1)]!,
        vertices[index.getX(i+2)]!,false,hit))count++;
    }
    return count%2===1;
  };
}

it.each(["sword-shield/sword-shield-slash-1","sword-shield/sword-shield-crouch-idle",
  "dodge/dodge-right","locomotion/locomotion-walking"])("checks capsule centres against animated skin in %s",name=>{
  pose.applyAnimationSamples([]);
  const c=new SelfCollision(model);
  const clip=loadClip("assets/animations/library/mixamo-packs/"+name+".clip.json");
  try {
    const mid=name.endsWith("slash-1") ? .584 : clip.durationSeconds*.5;
    for(const t of [clip.durationSeconds*.2,mid,clip.durationSeconds*.8]){
      pose.applyAnimationSamples(clipSamples(clip,t));
      const contains=insideSkin();
      c.sample();
      const outside=parts(c).filter(p=>!contains(p.a.clone().lerp(p.b,.5)));
      expect(outside.map(p=>[p.name,p.side]),"at "+t+" s").toEqual([]);
    }
  } finally { pose.applyAnimationSamples([]); }
});
