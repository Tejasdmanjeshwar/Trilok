/**
 * Independent source-versus-target pose comparison for Kevin retargeting.
 *
 * Unlike the matched-time residual ledger (which re-evaluates the retarget
 * formula), this compares GEOMETRY: Kevin's original joint positions after
 * axis normalization versus the positions of the real runtime MakeHuman
 * bones after the production FK path. Proportions differ, so it reports
 * directions from the chest to each landmark (angle between source and
 * target) rather than raw distances, and draws both skeletons overlaid.
 */
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const len=v=>Math.hypot(v[0],v[1],v[2]);
const angleDegrees=(a,b)=>{
  const la=len(a),lb=len(b);
  if(la<1e-9||lb<1e-9)return null;
  const c=Math.max(-1,Math.min(1,(a[0]*b[0]+a[1]*b[1]+a[2]*b[2])/(la*lb)));
  return Math.acos(c)*180/Math.PI;
};

/** Landmarks compared, by C1 role (side suffix resolved from the graph). */
const LANDMARK_ROLES=["neck","head","shoulder_left","elbow_left","wrist_left",
  "shoulder_right","elbow_right","wrist_right","knee_left","ankle_left",
  "knee_right","ankle_right"];

export function compareKevinPose({graph,mappings,sourceJoints,targetPositions}) {
  const byTarget=new Map(mappings.map(m=>[m.targetId,m.sourceId]));
  const roleId=role=>graph.joints.find(j=>j.role===role)?.id;
  const chestId=roleId("chest");
  const chestSource=sourceJoints.get(byTarget.get(chestId))?.position;
  const chestTarget=targetPositions.get(chestId);
  if(!chestSource||!chestTarget)throw Error("Pose comparison needs the chest landmark");
  const rows=[];
  for(const role of LANDMARK_ROLES){
    const id=roleId(role);
    const sourceId=id&&byTarget.get(id);
    const s=sourceId&&sourceJoints.get(sourceId)?.position;
    const t=id&&targetPositions.get(id);
    if(!s||!t)continue;
    const sv=sub(s,chestSource),tv=sub(t,chestTarget);
    rows.push({role,sourceId,
      directionAngleDegrees:angleDegrees(sv,tv),
      sourceDistanceMeters:len(sv),targetDistanceMeters:len(tv)});
  }
  const angles=rows.map(r=>r.directionAngleDegrees).filter(Number.isFinite);
  return {maxDirectionAngleDegrees:angles.length?Math.max(...angles):null,landmarks:rows};
}

/** Two overlaid views (front: X/Y, side: -Z/Y), both pelvis-aligned, same scale. */
export function renderKevinPoseSvg({title,graph,mappings,sourceJoints,sourceParents,
  targetPositions,metrics}) {
  const pelvisTargetId=graph.joints.find(j=>j.parentId===null).id;
  const pelvisSourceId=mappings.find(m=>m.targetId===pelvisTargetId).sourceId;
  const s0=sourceJoints.get(pelvisSourceId).position;
  const t0=targetPositions.get(pelvisTargetId);
  const mapped=new Set(mappings.map(m=>m.sourceId));
  const segments=[];
  for(const [name,joint] of sourceJoints){
    const parent=sourceParents.get(name);
    if(!parent||!mapped.has(name)||!sourceJoints.has(parent))continue;
    segments.push({who:"source",a:sub(sourceJoints.get(parent).position,s0),b:sub(joint.position,s0)});
  }
  for(const joint of graph.joints){
    if(!joint.parentId||!targetPositions.has(joint.id)||!targetPositions.has(joint.parentId))continue;
    if(/palm|foot\/joint|jaw/.test(joint.id))continue;
    segments.push({who:"target",a:sub(targetPositions.get(joint.parentId),t0),
      b:sub(targetPositions.get(joint.id),t0)});
  }
  const W=420,H=520,scale=210,cx=W/2,cy=H*.62;
  const views=[{name:"front",x:p=>p[0],y:p=>p[1]},{name:"side",x:p=>-p[2],y:p=>p[1]}];
  const color={source:"#e8873a",target:"#3a8fe8"};
  let body="";
  views.forEach((view,i)=>{
    const ox=i*W;
    body+=`<rect x="${ox}" y="0" width="${W}" height="${H}" fill="#1b2027"/>`;
    body+=`<text x="${ox+12}" y="22" fill="#cfd6de" font-size="15" font-family="sans-serif">${view.name}</text>`;
    for(const who of ["source","target"])for(const seg of segments.filter(s=>s.who===who)){
      const x1=ox+cx+view.x(seg.a)*scale,y1=cy-view.y(seg.a)*scale;
      const x2=ox+cx+view.x(seg.b)*scale,y2=cy-view.y(seg.b)*scale;
      body+=`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${color[who]}" stroke-width="${who==="source"?4:2}" stroke-linecap="round" opacity="${who==="source"?.75:1}"/>`;
    }
  });
  const worst=metrics.landmarks.filter(r=>Number.isFinite(r.directionAngleDegrees)).sort((a,b)=>b.directionAngleDegrees-a.directionAngleDegrees)
    .slice(0,4).map(r=>r.role+" "+r.directionAngleDegrees.toFixed(1)+"°").join("   ");
  body+=`<text x="12" y="${H+24}" fill="#e8e8e8" font-size="15" font-family="sans-serif">${title}</text>`;
  body+=`<text x="12" y="${H+46}" font-size="13" font-family="sans-serif"><tspan fill="${color.source}">■ Kevin source</tspan><tspan fill="${color.target}" dx="14">■ Trilok runtime</tspan><tspan fill="#cfd6de" dx="14">worst chest→landmark direction: ${worst}</tspan></text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${2*W}" height="${H+60}" viewBox="0 0 ${2*W} ${H+60}"><rect width="100%" height="100%" fill="#11151a"/>${body}</svg>\n`;
}
