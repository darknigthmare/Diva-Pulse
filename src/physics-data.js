/* V27: bounded PMX/PMD physics-tail reader. The renderer never executes unknown records. */
(function (root) {
'use strict';
const MAX_BODIES=4096, MAX_JOINTS=8192;
function reader(buffer, offset, encoding) {
 const view=new DataView(buffer), bytes=new Uint8Array(buffer);let at=offset;
 const need=n=>{if(!Number.isSafeInteger(n)||n<0||at+n>bytes.length)throw Error('Bloc physique MMD tronqué.');};
 const api={get at(){return at},get left(){return bytes.length-at},need,skip:n=>{need(n);at+=n},u:()=>{need(1);return view.getUint8(at++)},u16:()=>{need(2);const n=view.getUint16(at,true);at+=2;return n},i:()=>{need(4);const n=view.getInt32(at,true);at+=4;return n},u32:()=>{need(4);const n=view.getUint32(at,true);at+=4;return n},f:()=>{need(4);const x=view.getFloat32(at,true);at+=4;if(!Number.isFinite(x))throw Error('Paramètre physique MMD non fini.');return x}};
 api.index=(size)=>{need(size);const n=size===1?view.getInt8(at):size===2?view.getInt16(at,true):view.getInt32(at,true);at+=size;return n};
 api.fixed=n=>{need(n);const value=new TextDecoder('shift-jis').decode(bytes.subarray(at,at+n)).replace(/\0.*$/s,'').trim();at+=n;return value};
 api.string=()=>{const n=api.i();if(n<0||n>1048576)throw Error('Nom physique MMD hors limite.');need(n);const s=new TextDecoder(encoding).decode(bytes.subarray(at,at+n));at+=n;return s};
 api.vec=()=>[api.f(),api.f(),api.f()];
 api.count=(max,minBytes=0)=>{const n=api.i();if(n<0||n>max||(minBytes&&n>api.left/minBytes))throw Error('Nombre de données physiques MMD hors limite.');return n};
 return api;
}
const position=v=>[v[0],v[1],-v[2]], rotation=v=>[-v[0],-v[1],v[2]];
function range(lo,hi,angular){if(lo.some((x,i)=>x>hi[i]))throw Error('Bornes d’articulation MMD inversées.');return angular?{min:[-hi[0],-hi[1],lo[2]],max:[-lo[0],-lo[1],hi[2]]}:{min:[lo[0],lo[1],-hi[2]],max:[hi[0],hi[1],-lo[2]]};}
function validateBody(b,bones){
 if(b.bone< -1||b.bone>=bones.length||!Number.isInteger(b.bone))throw Error('Corps physique lié à un os absent.');
 if(b.group>15||b.shape>2||b.mode>2)throw Error('Type ou groupe de corps physique inconnu.');
 if(b.size.some(x=>x<0||x>100000)||b.size[0]<=0||(b.shape===1&&b.size.some(x=>x<=0)))throw Error('Dimensions de collision invalides.');
 if(b.mass<0||b.mass>1000000||b.linearDamping<0||b.linearDamping>1||b.angularDamping<0||b.angularDamping>1||b.restitution<0||b.restitution>1||b.friction<0||b.friction>10000)throw Error('Masse, amortissement ou friction hors limite.');
 if([...b.position,...b.rotation].some(x=>Math.abs(x)>1000000))throw Error('Transformation physique hors limite.');return b;
}
function readBody(r,{pmd=false,boneSize=2,bones=[]}={}){
 const name=pmd?r.fixed(20):r.string(), nameEn=pmd?'':r.string();
 let bone=pmd?r.u16():r.index(boneSize);if(pmd&&bone===65535)bone=-1;
 const group=r.u(),mask=r.u16(),shape=r.u(),size=r.vec(),p=position(r.vec()),rot=rotation(r.vec());
 if(pmd&&bones[bone])for(let k=0;k<3;k++)p[k]+=bones[bone].pos[k];
 return validateBody({name,nameEn,bone,group,mask,shape,size,position:p,rotation:rot,mass:r.f(),linearDamping:r.f(),angularDamping:r.f(),restitution:r.f(),friction:r.f(),mode:r.u()},bones);
}
function readJoint(r,{pmd=false,rigidSize=2,bodies=[]}={}){
 const name=pmd?r.fixed(20):r.string(),nameEn=pmd?'':r.string(),type=pmd?0:r.u();
 if(type>5)throw Error('Type d’articulation MMD inconnu.');
 const a=pmd?r.u32():r.index(rigidSize),b=pmd?r.u32():r.index(rigidSize);
 if([a,b].some(n=>n< -1||n>=bodies.length))throw Error('Articulation liée à un corps absent.');
 const p=position(r.vec()),rot=rotation(r.vec()),linear=range(r.vec(),r.vec(),false),angular=range(r.vec(),r.vec(),true),springPosition=r.vec(),springRotation=r.vec();
 if([...springPosition,...springRotation].some(x=>x<0||x>10000000))throw Error('Raideur d’articulation hors limite.');
 return {name,nameEn,type,a,b,position:p,rotation:rot,linear,angular,springPosition,springRotation};
}
// PMX 2.1 shape 0, pinned triangle sheet. Leave other meshes on the original skin.
function readCloth(r,info,out){
 const {materialIndexSize,vertexIndexSize,rigidSize,materials,positions,indices,joints,weightTypes,weights}=info;
 const vertex=()=>vertexIndexSize===1?r.u():vertexIndexSize===2?r.u16():r.u32();
 const name=r.string();r.string();
 const shape=r.u(),material=r.index(materialIndexSize),group=r.u(),mask=r.u16();
 const flags=r.u(),linkDistance=r.i();r.i(); // clusters
 const mass=r.f(),margin=r.f();r.i();
 const config=Array.from({length:18},()=>r.f());
 for(let i=0;i<4;i++)r.i();
 const stiffness=r.f(),angularStiffness=r.f();r.f();
 const count=r.count(350000,rigidSize+vertexIndexSize+1),anchors=new Map();
 let unsupported=count>96;
 if(unsupported)r.skip(count*(rigidSize+vertexIndexSize+1));
 else for(let i=0;i<count;i++){
  const body=r.index(rigidSize),index=vertex(),near=r.u();
  if(!out.bodies[body]||index>=positions.length/3||near>1)throw Error('Ancre rigide PMX invalide.');
  if(anchors.has(index)||near)unsupported=true;
  anchors.set(index,body);
 }
 const pinCount=r.count(350000,vertexIndexSize),mat=materials[material];
 if(!mat||shape>1||group>15||mass<0||margin<0)throw Error('Paramètres du corps souple PMX invalides.');
 if(mat.indexStart<0||mat.indexCount<0||mat.indexCount%3||mat.indexStart+mat.indexCount>indices.length)
  throw Error('Indices du tissu PMX hors limite.');
 if(out.cloths.length>=4||shape!==0||unsupported||!pinCount&&!count||pinCount+count>96||
    mass<1e-5||mass>1e5||margin>10||mat.indexCount>576||out.bodies.length>32){
  r.skip(pinCount*vertexIndexSize);return;
 }
 const pins=new Set();
 for(let i=0;i<pinCount;i++){
  const index=vertex();
  if(index>=positions.length/3)throw Error('Épingle PMX liée à un sommet absent.');
  pins.add(index);
 }
 const triangles=indices.slice(mat.indexStart,mat.indexStart+mat.indexCount);
 const vertices=new Set(triangles);
 if(vertices.size>96||vertices.size<=pins.size+count||[...pins].some(i=>!vertices.has(i)||anchors.has(i))||
    [...anchors.keys()].some(i=>!vertices.has(i)))return;
 let total=vertices.size,faces=triangles.length;
 for(const layer of out.cloths){
  if(layer.points.some(p=>vertices.has(p.index)))return;
  total+=layer.points.length;faces+=layer.triangles.length;
 }
 if(total>192||faces>384*3)return;
 const first=Math.min(...vertices)*3,end=(Math.max(...vertices)+1)*3;
 if(end-first>3072)return;
 const points=[],runs=[],bones=new Set();
 for(const index of [...vertices].sort((a,b)=>a-b)){
  const type=weightTypes[index];
  if(type>2||type!==0&&!weights)return;
  const initial=Array.from(positions.subarray(index*3,index*3+3));
  if(initial.some(x=>!Number.isFinite(x)||Math.abs(x)>1e6))return;
  // Match the BDEF shader exactly. A zero-weight padding slot can have no bone.
  const influences=[];
  let totalWeight=0;
  for(let k=0;k<(1<<type);k++){
   const slot=index*4+k,bone=joints[slot],factor=type===0?1:weights[slot];
   if(factor===0)continue;
   if(!Number.isFinite(factor)||factor<0||factor>1||!info.bones[bone]||bones.add(bone).size>16)return;
   const bind=initial.map((v,k)=>v-info.bones[bone].pos[k]);
   if(bind.some(x=>!Number.isFinite(x)||Math.abs(x)>2e6))return;
   influences.push({bone,factor,bind});
   totalWeight+=factor;
  }
  if(Math.abs(totalWeight-1)>1e-4)return;
  const {bone,bind}=influences[0];
  points.push({index,bone,bind,initial,type,influences,pinned:pins.has(index)||anchors.has(index),anchor:anchors.get(index)});
  if(runs.at(-1)?.[1]===index*3)runs.at(-1)[1]+=3;
  else runs.push([index*3,index*3+3]);
 }
 const bend=flags&1&&linkDistance>=2&&linkDistance<=4?linkDistance:0;
 if((flags&1)&&!bend)out.warnings.push('Distance de flexion ignorée pour '+name+' · 2 à 4 arêtes attendues.');
 out.cloths.push({name,bone:points[0].bone,points,runs,triangles,group,mask,mass,margin,damping:config[1],
  stiffness,bend,angularStiffness,first,end});
 out.cloth=out.cloths[0];
}
function readPmx(buffer,offset,info){
 const r=reader(buffer,offset,info.enc),out={bodies:[],joints:[],softBodies:0,trailingBytes:0,warnings:[],format:'pmx'};
 // Old diagnostic models were permitted to end directly after morphs. Keep that compatibility.
 if(!r.left)return out;
 const frames=r.count(10000,13);for(let i=0;i<frames;i++){r.string();r.string();r.u();const n=r.count(100000,2);for(let k=0;k<n;k++){const tag=r.u();if(tag>1)throw Error('Groupe d’affichage PMX invalide.');r.index(tag?info.morphSize:info.boneSize);}}
 if(!r.left)return out;
 const nb=r.count(MAX_BODIES,62);for(let i=0;i<nb;i++)out.bodies.push(readBody(r,{boneSize:info.boneSize,bones:info.bones}));
 if(!r.left){if(nb)out.warnings.push('Table d’articulations absente.');return out;}
 const nj=r.count(MAX_JOINTS,107);for(let i=0;i<nj;i++)out.joints.push(readJoint(r,{rigidSize:info.rigidSize,bodies:out.bodies}));
 if(info.version>2.05&&r.left){
  out.softBodies=r.count(4096,120);
  out.cloths=[];
  for(let i=0;i<out.softBodies;i++)readCloth(r,info,out);
  if(out.cloth)out.warnings.push('Tissus expérimentaux, contacts sommet-face et arête-arête entre couches et dans les plis. Balayage borné des sommets et arêtes. Clusters et aérodynamique ignorés.');
  if(out.softBodies>out.cloths.length)out.warnings.push('Corps souple hors périmètre conservé sans simulation. Maximum 4 nappes disjointes épinglées ou ancrées directement, 192 sommets et 384 triangles au total, 32 corps rigides. Par nappe, 96 sommets dans une plage de 1 024, 192 triangles et 16 os BDEF1, BDEF2 ou BDEF4 à poids unitaires au total.');
 }
 out.trailingBytes=r.left;
 if(out.joints.some(j=>j.type!==0))out.warnings.push('Seules les articulations ressort 6 axes (type 0) sont utilisées par la dynamique secondaire.');
 return out;
}
function readPmd(buffer,offset,info){
 const r=reader(buffer,offset,'shift-jis'),out={bodies:[],joints:[],softBodies:0,trailingBytes:0,warnings:[],format:'pmd'};
 if(!r.left)return out;
 const morphDisplays=r.u();r.skip(morphDisplays*2);const frames=r.u();r.skip(frames*50);const displayCount=r.count(100000,3);r.skip(displayCount*3);
 if(!r.left)return out;
 const english=r.u();if(english>1)throw Error('En-tête anglais PMD invalide.');if(english)r.skip(20+256+info.bones.length*20+Math.max(0,info.rawMorphCount-1)*20+frames*50);
 if(!r.left)return out;
 info.toonNames=Array.from({length:10},()=>r.fixed(100));if(!r.left)return out;
 const nb=r.count(MAX_BODIES,83);for(let i=0;i<nb;i++)out.bodies.push(readBody(r,{pmd:true,bones:info.bones}));
 if(!r.left){if(nb)out.warnings.push('Table d’articulations absente.');return out;}
 const nj=r.count(MAX_JOINTS,124);for(let i=0;i<nj;i++)out.joints.push(readJoint(r,{pmd:true,bodies:out.bodies}));out.trailingBytes=r.left;return out;
}
root.PulsePhysicsData={readPmx,readPmd,range,validateBody,MAX_BODIES,MAX_JOINTS};
if(typeof module!=='undefined')module.exports=root.PulsePhysicsData;
})(typeof window!=='undefined'?window:globalThis);
