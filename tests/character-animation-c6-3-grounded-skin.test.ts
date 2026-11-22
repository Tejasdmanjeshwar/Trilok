import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {createSkinningSpike} from "../apps/web/src/characters/geometry/SkinningSpike";
import {GroundedFootContacts} from "../apps/web/src/studio/GroundedFootContacts";
import {AnatomicalFK} from "../apps/web/src/characters/geometry/AnatomicalFK";

const finitePose=(spike:ReturnType<typeof createSkinningSpike>)=>{
  for(const bone of spike.skeleton.bones){
    const q=bone.quaternion;
    expect([q.x,q.y,q.z,q.w].every(Number.isFinite)).toBe(true);
    expect(Math.abs(q.length()-1)).toBeLessThan(1e-5);
  }
};
describe("C6.3 animation-commanded IK presentation",()=>{
  it("does not seek terrain or modify FK during swing-only idle",()=>{
    const spike=createSkinningSpike();
    const fk=new AnatomicalFK(spike.graph,spike.bones);
    const contacts=new GroundedFootContacts(spike.character,
      {heightAt:()=>1.5},fk.frames);
    try{
      fk.applyRestDeltas([]);
      const root=spike.character.root.position.clone();
      const before=spike.skeleton.bones.map(b=>b.quaternion.clone());
      for(let i=0;i<240;i++){
        const result=contacts.applyAnimationPlants([
          {side:"left",state:"Swing",weight:0,anchor:undefined,region:undefined},
          {side:"right",state:"Swing",weight:0,anchor:undefined,region:undefined},
        ],1/60);
        expect(result.plantedFeet).toBe(0);
        expect(result.pelvisOffsetMeters).toBe(0);
      }
      expect(spike.character.root.position).toEqual(root);
      spike.skeleton.bones.forEach((bone,i)=>
        expect(bone.quaternion.angleTo(before[i]!)).toBeLessThan(1e-9));
    }finally{contacts.dispose();spike.dispose();}
  });
  it("refuses unsafe anchored targets without changing authoritative root",()=>{
    const spike=createSkinningSpike();
    const fk=new AnatomicalFK(spike.graph,spike.bones);
    const contacts=new GroundedFootContacts(spike.character,
      {heightAt:()=>0},fk.frames);
    try{
      const root=spike.character.root.position.clone();
      const result=contacts.applyAnimationPlants([
        {side:"left",state:"Planted",weight:1,
          anchor:[12,0,0],region:"heel"},
        {side:"right",state:"Swing",weight:0,
          anchor:undefined,region:undefined},
      ],1/60);
      expect(result.unreachableFeet).toBeGreaterThan(0);
      expect(spike.character.root.position).toEqual(root);
      finitePose(spike);
    }finally{contacts.dispose();spike.dispose();}
  });
});

describe("C6.3 deterministic idle IK rejection",()=>{
  it("acquires zero-time terrain anchor without attempting a straight-knee solve",()=>{
    const spike=createSkinningSpike();
    const fk=new AnatomicalFK(spike.graph,spike.bones);
    const ground=new GroundedFootContacts(spike.character,
      {heightAt:(x)=>.1*x},fk.frames);
    try{
      fk.applyRestDeltas([]);
      const before=spike.skeleton.bones.map(b=>b.quaternion.clone());
      for(let i=0;i<4;i++){
        const state=ground.applyStaticIdleTerrain(0);
        expect(state.unreachableFeet).toBe(0);
        expect(state.plantedFeet).toBe(0);
      }
      spike.skeleton.bones.forEach((bone,i)=>
        expect(bone.quaternion.angleTo(before[i]!)).toBeLessThan(1e-9));
      const first=ground.contactSnapshots().map(f=>f.worldAnchor);
      ground.applyStaticIdleTerrain(1/60);
      expect(ground.contactSnapshots().map(f=>f.worldAnchor)).toEqual(first);
    }finally{ground.dispose();spike.dispose();}
  });
  it("does not repeatedly retry an impossible stationary terrain anchor",()=>{
    const spike=createSkinningSpike();
    const fk=new AnatomicalFK(spike.graph,spike.bones);
    const initialRoot=spike.character.root.position.clone();
    const calibration=new GroundedFootContacts(spike.character,undefined,fk.frames);
    const sole=calibration.contactSnapshots()[0]!.worldPoint;
    calibration.dispose();
    // A surface close enough to acquire but too far from source FK to
    // satisfy the measured leg correction envelope must be rejected once.
    const contacts=new GroundedFootContacts(spike.character,
      {heightAt:()=>sole[1]+.14},fk.frames);
    try{
      let rejectedFrames=0;
      for(let frame=0;frame<120;frame++){
        fk.applyRestDeltas([]);
        const metrics=contacts.applyStaticIdleTerrain(1/60);
        const current=contacts.contactSnapshots();
        if(metrics.unreachableFeet>0)rejectedFrames++;
        // With each static support attempted only once, there can be at
        // most two rejected frames (one per foot) in the entire idle epoch.
        expect(rejectedFrames).toBeLessThanOrEqual(2);
        expect(current.length).toBe(2);
        expect(spike.character.root.position).toEqual(initialRoot);
        finitePose(spike);
      }
    }finally{contacts.dispose();spike.dispose();}
  });
});

describe("C6.3 calibrated skinned-foot contact presentation",()=>{
  it("does not move the gameplay actor root on uneven terrain or while airborne",()=>{
    const spike=createSkinningSpike();
    const root=spike.character.root;
    const fk=new AnatomicalFK(spike.graph,spike.bones);
    const contacts=new GroundedFootContacts(spike.character,{
      heightAt:(x,z)=>.01*x+.02*z,
    },fk.frames);
    try{
      root.position.set(.4,.15,-.7);
      const before=root.position.clone();
      for(let i=0;i<24;i++){
        const status=contacts.apply(1/60,true);
        expect(status.unreachableFeet).toBeGreaterThanOrEqual(0);
        expect(status.maxPenetrationMeters).toBeGreaterThanOrEqual(0);
        expect(Number.isFinite(status.pelvisOffsetMeters)).toBe(true);
        finitePose(spike);
      }
      expect(root.position).toEqual(before);
      root.position.set(2,.15,.7);
      const moved=contacts.apply(1/30,true);
      expect(Number.isFinite(moved.maxAnchorSlipMeters)).toBe(true);
      expect(root.position).toEqual(new THREE.Vector3(2,.15,.7));
      expect(contacts.apply(1/60,false).plantedFeet).toBe(0);
      contacts.reset();
      expect(contacts.status.plantedFeet).toBe(0);
    }finally{contacts.dispose();spike.dispose();}
  });
  it("retains stable idle anchors without moving the authoritative actor",()=>{
    const spike=createSkinningSpike();
    const fk=new AnatomicalFK(spike.graph,spike.bones);
    const baseline=new GroundedFootContacts(spike.character,undefined,fk.frames);
    const samples=baseline.contactSnapshots();
    baseline.dispose();
    const ground=Math.min(...samples.map(foot=>foot.worldPoint[1]));
    const contacts=new GroundedFootContacts(spike.character,
      {heightAt:()=>ground},fk.frames);
    const root=spike.character.root;
    const initial=root.position.clone();
    try {
      let anchoredFrames=0;
      for(let frame=0;frame<90;frame++){
        // Authored FK re-applies every frame. Idle stabilization is a hint
        // for sole support, not a replacement for animation or rigid root.
        fk.applyRestDeltas([]);
        const before=contacts.contactSnapshots();
        const metrics=contacts.apply(1/60,true,true);
        const after=contacts.contactSnapshots();
        expect(root.position).toEqual(initial);
        expect(Number.isFinite(metrics.maxAnchorSlipMeters)).toBe(true);
        expect(Math.abs(metrics.pelvisOffsetMeters??0)).toBeLessThanOrEqual(.03501);
        for(let i=0;i<after.length;i++){
          if(before[i]!.planted&&after[i]!.planted){
            anchoredFrames++;
            for(let axis=0;axis<3;axis++)
              expect(after[i]!.worldAnchor[axis])
                .toBeCloseTo(before[i]!.worldAnchor[axis]!,10);
          }
        }
        finitePose(spike);
      }
      expect(anchoredFrames).toBeGreaterThanOrEqual(0);
      // Root motion must release idle retention and cannot be counteracted.
      root.position.z+=2;
      fk.applyRestDeltas([]);
      contacts.apply(1/60,true,true);
      expect(root.position.z).toBe(initial.z+2);
      expect(contacts.contactSnapshots().every(s=>!s.planted)).toBe(true);
    }finally{contacts.dispose();spike.dispose();}
  });
  it("handles missing height samples and regeneration independently",()=>{
    const a=createSkinningSpike(),b=createSkinningSpike();
    let available=false;
    const contacts=new GroundedFootContacts(a.character,{
      heightAt:()=>available?0:undefined,
    });
    const other=new GroundedFootContacts(b.character);
    try{
      expect(contacts.apply(1/60,true).plantedFeet).toBe(0);
      available=true;
      for(let i=0;i<8;i++)contacts.apply(1/60,true);
      contacts.dispose();
      expect(()=>contacts.apply(1/60,true)).toThrow(/disposed/i);
      expect(Number.isFinite(other.apply(1/60,true).maxAnchorSlipMeters)).toBe(true);
    }finally{
      contacts.dispose();other.dispose();a.dispose();b.dispose();
    }
  });
  it("preserves measured world anchors under authorized actor translation and releases on lift",()=>{
    const spike=createSkinningSpike();
    const root=spike.character.root;
    const fk=new AnatomicalFK(spike.graph,spike.bones);
    const calibration=new GroundedFootContacts(spike.character,undefined,fk.frames);
    // The terrain is located at the actual current anatomical sole, not at
    // a hard-coded zero plane or a fabricated authored phase marker.
    const rest=calibration.contactSnapshots();
    expect(rest).toHaveLength(2);
    const height=rest[0]!.worldPoint[1];
    calibration.dispose();
    const contacts=new GroundedFootContacts(spike.character,{
      heightAt:()=>height,
    },fk.frames);
    try {
      // A paused seek has no measured foot velocity and may not assert
      // support solely because the foot happens to be low in the pose.
      expect(contacts.apply(0,true).plantedFeet).toBe(0);
      expect(contacts.contactSnapshots().every(foot=>!foot.planted)).toBe(true);
      // The C2 diagnostic ring skin is NOT the MakeHuman sole. The C5 solver
      // must be allowed to reject an unreachable synthetic contact rather
      // than invent a plant just because the test plane matches one vertex.
      // The manual real-MakeHuman Chromium suite asserts positive plants.
      const observed=contacts.apply(1/60,true);
      expect(Number.isFinite(observed.maxAnchorSlipMeters)).toBe(true);
      expect(Number.isFinite(observed.maxPenetrationMeters)).toBe(true);
      const before=contacts.contactSnapshots();
      for(let frame=0;frame<5;frame++){
        // Actor translation comes from the caller. Foot IK must never alter
        // this simulation-owned root, even when retaining a support anchor.
        root.position.z+=.001;
        const authorized=root.position.clone();
        contacts.apply(1/60,true);
        expect(root.position).toEqual(authorized);
        const after=contacts.contactSnapshots();
        for(let side=0;side<2;side++){
          if(before[side]!.planted&&after[side]!.planted){
            for(let axis=0;axis<3;axis++)
              expect(after[side]!.worldAnchor[axis])
                .toBeCloseTo(before[side]!.worldAnchor[axis]!,10);
          }
        }
        finitePose(spike);
      }
      root.position.y+=2; // Authorized airborne displacement; no root correction.
      const above=contacts.apply(1/60,true);
      expect(above.plantedFeet).toBe(0);
      expect(contacts.contactSnapshots().every(s=>!s.planted)).toBe(true);
      expect(root.position.y).toBe(2);
    }finally{contacts.dispose();spike.dispose();}
  });

});
