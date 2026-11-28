/**
 * Kevin FBX 7300 compatibility shim for pinned Three.js r180 FBXLoader.
 * Several male combat FBXs contain scale/translation AnimationCurveNodes
 * connected only to an AnimationLayer but not to any model property.
 * r180's parser assumes each node in the layer has a model parent and crashes.
 * This shim detaches ONLY those unbound OO layer links, leaving bound motion
 * curves and rest/skin data untouched. Never publish sanitized FBX files.
 */
export function detachUnboundKevinFbx7300LayerCurves(buffer){
  const b=Buffer.from(buffer);
  const magic='Kaydara FBX Binary  \0\x1a\0';
  if(b.subarray(0,23).toString('binary')!==magic||b.readUInt32LE(23)!==7300)
    throw Error('Expected original Kevin FBX 7300 binary');
  const curveNodes=new Set(),layers=new Set(),links=[];
  const val=(tag,start,end)=>{
    if(tag==='L')return b.readBigInt64LE(start);
    if(tag==='I')return BigInt(b.readInt32LE(start));
    if(tag==='S')return b.toString('utf8',start,end);
    return undefined;
  };
  function node(at,parent=''){
    if(at+13>b.length)throw Error('Truncated FBX node');
    const end=b.readUInt32LE(at),n=b.readUInt32LE(at+4),
      propBytes=b.readUInt32LE(at+8),namelen=b.readUInt8(at+12);
    if(end===0)return {next:at+13};
    if(end<=at||end>b.length||n>100000||propBytes>end-at-13-namelen)
      throw Error('Invalid FBX 7300 node bounds');
    const name=b.toString('utf8',at+13,at+13+namelen);
    const fields=[];let p=at+13+namelen;
    for(let i=0;i<n;i++){
      if(p>=end)throw Error('Truncated FBX property');
      const tag=String.fromCharCode(b[p++]);let length=0;
      if(tag==='Y')length=2;
      else if(tag==='C')length=1;
      else if(tag==='I'||tag==='F')length=4;
      else if(tag==='D'||tag==='L')length=8;
      else if(tag==='S'||tag==='R'){length=b.readUInt32LE(p);p+=4;}
      else if('fdbilc'.includes(tag)){length=b.readUInt32LE(p+8);p+=12;}
      else throw Error('Unsupported FBX property tag '+tag);
      if(p+length>end)throw Error('Truncated FBX property');
      if(i<4)fields.push({tag,value:val(tag,p,p+length),offset:p});
      p+=length;
    }
    if(p!==at+13+namelen+propBytes)throw Error('FBX property size mismatch');
    if(parent==='Objects'&&(name==='AnimationCurveNode'||name==='AnimationLayer')){
      if(fields[0]?.tag!=='L')throw Error('Unexpected FBX animation ID');
      (name==='AnimationCurveNode'?curveNodes:layers).add(String(fields[0].value));
    }
    if(parent==='Connections'&&name==='C'){
      if(fields[0]?.tag!=='S'||fields[1]?.tag!=='L'||fields[2]?.tag!=='L')
        throw Error('Unexpected FBX connection encoding');
      links.push({kind:fields[0].value,child:String(fields[1].value),
        parent:String(fields[2].value),parentOffset:fields[2].offset});
    }
    if(parent===''&&(name==='Objects'||name==='Connections')){
      let child=p;while(child+13<=end-13){
        if(b.readUInt32LE(child)===0)break;
        const entry=node(child,name);
        if(entry.next<=child)throw Error('Malformed FBX child');
        child=entry.next;
      }
    }
    return {next:end};
  }
  let at=27;
  while(at+13<b.length){
    if(b.readUInt32LE(at)===0)break;
    const entry=node(at);if(entry.next<=at)throw Error('FBX top-level cycle');
    at=entry.next;
  }
  if(curveNodes.size<50||layers.size!==1)
    throw Error('Unexpected FBX 7300 animation topology');
  const bound=new Set(links.filter(l=>l.kind==='OP'&&curveNodes.has(l.child))
    .map(l=>l.child));
  const patched=Buffer.from(b);let detached=0;
  for(const edge of links){
    if(edge.kind!=='OO'||!curveNodes.has(edge.child)||
       !layers.has(edge.parent)||bound.has(edge.child))continue;
    if(links.some(l=>l.child===edge.child&&l.kind!=='OO'))
      throw Error('Unexpected unbound Kevin curve connection');
    // Change parent ID to FBX scene root (0), so Three.js skips this
    // unbound curve rather than dereferencing an absent model relationship.
    // No source key, model, bind, or valid curve is altered.
    patched.writeBigInt64LE(0n,edge.parentOffset);
    detached++;
  }
  if(detached===0||detached>=curveNodes.size)
    throw Error('Unexpected unbound FBX curves '+detached);
  return {bytes:patched,detachedUnboundCurveNodes:detached,
    totalCurveNodes:curveNodes.size};
}
