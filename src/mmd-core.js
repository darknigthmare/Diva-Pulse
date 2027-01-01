(function(root){'use strict';
const PhysicsData=root.PulsePhysicsData||(typeof require==='function'?require('./physics-data.js'):null);
const textDecoder=(enc='utf-8')=>{try{return new TextDecoder(enc)}catch{return new TextDecoder()}};
const decSJIS=()=>textDecoder('shift-jis');
function ext(name=''){return (name.split('.').pop()||'').toLowerCase()}
function readAscii(v,o,n){return String.fromCharCode(...v.slice(o,o+n)).replace(/\0.*$/,'').trim()}
function fixed(v,o,n,dec=decSJIS()){return dec.decode(v.slice(o,o+n)).replace(/\0.*$/,'').trim()}
function readIndex(dv,o,size,signed=true){let v;if(size===1)v=signed?dv.getInt8(o):dv.getUint8(o);else if(size===2)v=signed?dv.getInt16(o,true):dv.getUint16(o,true);else v=signed?dv.getInt32(o,true):dv.getUint32(o,true);return v}
function parseVmd(buf,{full=false}={}){
 const v=new Uint8Array(buf),header=readAscii(v,0,30);
 const version=header==='Vocaloid Motion Data file'||header==='Vocaloid Motion Data 0001'?1:header==='Vocaloid Motion Data 0002'?2:0;
 let o=version===1?40:50,maxFrame=0;
 if(!version)throw Error('VMD invalide. En-tête ou version inconnue, utiliser un mouvement VMD 1 ou 2.');
 if(v.length<o+4)throw Error('VMD invalide. En-tête tronqué.');
 const dv=new DataView(buf),dec=decSJIS(),model=fixed(v,30,o-30,dec);
 const u32=at=>dv.getUint32(at,true),f=at=>dv.getFloat32(at,true);
 const vector=at=>[f(at),f(at+4),-f(at+8)];
 function count(bytes,max,label){
  if(o===v.length)return 0; // Older writers stop after the last populated section.
  if(o+4>v.length)throw Error('VMD tronqué ('+label+').');
  const n=u32(o);o+=4;
  if(n>max||n>(v.length-o)/bytes)throw Error('Nombre de '+label+' VMD invalide ou hors limite.');
  return n;
 }
 function time(at){const frame=u32(at);maxFrame=Math.max(maxFrame,frame);return frame;}
 const bones=[],morphs=[],cameras=[],lights=[],shadows=[],displays=[];
 const motionCount=count(111,250000,'clés');
 for(let i=0;i<motionCount;i++,o+=111){
  const frame=time(o+15),pos=vector(o+19),rot=[-f(o+31),-f(o+35),f(o+39),f(o+43)];
  if([...pos,...rot].some(x=>!Number.isFinite(x))||Math.hypot(...rot)<1e-8)throw Error('Transformation VMD non finie ou rotation nulle.');
  if(full){
   // Non-unit exporter quaternions would stretch the pose at exact keys and
   // change the arc length between them. The file itself stays untouched.
   const length=Math.hypot(...rot);
   bones.push({name:fixed(v,o,15,dec),frame,pos,rot:rot.map(v=>v/length),interp:v.slice(o+47,o+111)});
  }
 }
 const morphCount=count(23,250000,'morphs');
 for(let i=0;i<morphCount;i++,o+=23){
  const frame=time(o+15),weight=f(o+19);
  if(!Number.isFinite(weight))throw Error('Poids de morph VMD non fini.');
  if(full)morphs.push({name:fixed(v,o,15,dec),frame,weight});
 }
 const cameraCount=count(61,100000,'caméras');
 for(let i=0;i<cameraCount;i++,o+=61){
  const frame=time(o),distance=f(o+4),pos=vector(o+8),rot=vector(o+20).map(x=>-x),fov=u32(o+56);
  if([...pos,...rot,distance].some(x=>!Number.isFinite(x)))throw Error('Caméra VMD non finie.');
  if(full)cameras.push({frame,distance,pos,rot,fov,perspective:v[o+60]===0,interp:v.slice(o+32,o+56)});
 }
 const lightCount=count(28,100000,'lumières');
 for(let i=0;i<lightCount;i++,o+=28){
  const frame=time(o),color=[f(o+4),f(o+8),f(o+12)],direction=vector(o+16);
  if([...color,...direction].some(x=>!Number.isFinite(x)))throw Error('Lumière VMD non finie.');
  if(full)lights.push({frame,color,direction});
 }
 const shadowCount=count(9,100000,'ombres');
 for(let i=0;i<shadowCount;i++,o+=9){
  const frame=time(o),mode=v[o+4],distance=f(o+5);
  if(mode>2||!Number.isFinite(distance))throw Error('Ombre VMD invalide.');
  if(full)shadows.push({frame,mode,distance});
 }
 const displayCount=count(9,100000,'clés de visibilité');
 let ikCount=0;
 for(let i=0;i<displayCount;i++){
  if(o+9>v.length)throw Error('Visibilité VMD tronquée.');
  const frame=time(o),visible=!!v[o+4],ik=[];o+=5;
  const n=count(21,4096,'commandes IK');
  if((ikCount+=n)>250000)throw Error('Commandes IK VMD hors limite.');
  for(let j=0;j<n;j++,o+=21)if(full)ik.push({name:fixed(v,o,20,dec),enabled:!!v[o+20]});
  if(full)displays.push({frame,visible,ik});
 }
 return {kind:'vmd',version,model,motionCount,morphCount,cameraCount,lightCount,shadowCount,displayCount,ikCount,maxFrame,duration:maxFrame/30,bones,morphs,cameras,lights,shadows,displays};
}
// Pick each scene channel independently. A light-only file must not displace
// a camera already in the pack. Earlier packs only recorded cameraCount.
function sceneFiles(assets,meta){
 const list=assets.filter(a=>meta.get(a.id)?.role==='camera');
 const selected=new Set();
 for(const key of ['cameraCount','lightCount','shadowCount']){
  const file=list.find(a=>meta.get(a.id)?.info?.[key]>0);
  if(file)selected.add(file);
 }
 if(list.length&&!selected.size)selected.add(list[0]);
 return list.filter(a=>selected.has(a));
}
function withRig(motion,rigs){
 const result={...motion};
 for(const k of ['cameraTracks','lightTracks','shadowTracks']){
  const source=rigs.find(r=>r[k]?.length);
  if(source)result[k]=source[k];
 }
 // An independent camera must neither lengthen a dance nor restart on
 // every clip cut. Combined older VMD files still have a single timeline.
 if(motion.boneTracks&&result.cameraTracks&&rigs.some(r=>r.cameraTracks?.length||r.lightTracks?.length||r.shadowTracks?.length)){
  const end=tracks=>tracks.reduce((n,list)=>Math.max(n,list?.at(-1)?.frame||0),0);
  result.sceneFrames=end([result.cameraTracks,result.lightTracks,result.shadowTracks]);
  result.actorFrames=end([...motion.boneTracks.values(),...motion.morphTracks.values(),motion.displayTracks]);
 }
 delete result._maxFrame;
 return result;
}
function compileMotions(motions){
 if(motions.length>1){
  const files=motions.filter(m=>role(m)==='camera');
  if(files.length){
   const actors=motions.filter(m=>role(m)!=='camera');
   return withRig(compileMotions(actors),files.map(m=>compileMotions([m])));
  }
 }
 const boneTracks=new Map(),morphTracks=new Map(),ikTracks=new Map();
 const cameraTracks=[],lightTracks=[],shadowTracks=[],displayTracks=[];
 function append(map,k){if(!map.has(k.name))map.set(k.name,[]);map.get(k.name).push(k);}
 for(const m of motions){
  for(const k of m.bones)append(boneTracks,k);
  for(const k of m.morphs)append(morphTracks,k);
  for(const k of m.cameras)cameraTracks.push(k);
  for(const k of m.lights)lightTracks.push(k);
  for(const k of m.shadows)shadowTracks.push(k);
  for(const k of m.displays){
   displayTracks.push(k);
   for(const cmd of k.ik)append(ikTracks,{...cmd,frame:k.frame});
  }
 }
 for(const track of [...boneTracks.values(),...morphTracks.values(),...ikTracks.values(),cameraTracks,lightTracks,shadowTracks,displayTracks]){
  // Stable sort and keep the last row, including at the first key. IK switches
  // have already been separated by name, so sparse commands do not collide.
  track.sort((a,b)=>a.frame-b.frame);
  let length=0;
  for(const key of track){
   if(length&&track[length-1].frame===key.frame)length--;
   track[length++]=key;
  }
  track.length=length;
 }
 return {boneTracks,morphTracks,ikTracks,cameraTracks,lightTracks,shadowTracks,displayTracks};
}
// Sparse switches are held from their key onwards, including after a backward seek.
function keyAt(track,frame,blend=false){
 if(!track?.length)return null;
 let lo=0,hi=track.length;
 while(lo<hi){const mid=(lo+hi)>>1;if(track[mid].frame<=frame)lo=mid+1;else hi=mid;}
 const a=track[lo-1],b=track[lo];
 if(!blend||!b)return a||null;
 if(!a)return b;
 const t=(frame-a.frame)/(b.frame-a.frame);
 if(a.mode!==undefined)return {mode:a.mode,distance:a.distance+(b.distance-a.distance)*t};
 const mix=k=>a[k].map((x,i)=>x+(b[k][i]-x)*t);
 return {color:mix('color'),direction:mix('direction')};
}
function parsePmx(buf,{full=false}={}){const v=new Uint8Array(buf);if(v.length<17||String.fromCharCode(...v.slice(0,4))!=='PMX ')throw Error('PMX invalide.');const dv=new DataView(buf),version=dv.getFloat32(4,true),headerSize=v[8];if(version!==2&&version!==Math.fround(2.1))throw Error('Version PMX non prise en charge. Versions acceptées 2.0 et 2.1.');
if(headerSize<8||9+headerSize>v.length)throw Error('Taille de l’en-tête PMX invalide.');const globals=Array.from(v.slice(9,9+headerSize)),enc=globals[0]===0?'utf-16le':'utf-8',dec=textDecoder(enc),addUV=globals[1],vertexIndexSize=globals[2],textureIndexSize=globals[3],materialIndexSize=globals[4],boneIndexSize=globals[5],morphIndexSize=globals[6],rigidIndexSize=globals[7];if(globals[0]>1||addUV>4||![vertexIndexSize,textureIndexSize,materialIndexSize,boneIndexSize,morphIndexSize,rigidIndexSize].every(s=>[1,2,4].includes(s)))throw Error('Paramètres d’en-tête PMX invalides.');let o=9+headerSize;function need(n){if(!Number.isSafeInteger(n)||n<0||o+n>v.length)throw Error('PMX tronqué.')}function str(){need(4);let n=dv.getInt32(o,true);o+=4;if(n<0||o+n>v.length)throw Error('Chaîne PMX invalide.');let s=dec.decode(v.slice(o,o+n));o+=n;return s}function f(){need(4);let x=dv.getFloat32(o,true);o+=4;if(!Number.isFinite(x))throw Error('Valeur PMX non finie.');return x}function idx(size,signed=true){need(size);let x=readIndex(dv,o,size,signed);o+=size;return x}const name=str(),nameEn=str(),comment=str(),commentEn=str();if(!full)return {kind:'pmx',version,name,nameEn,comment,commentEn};need(4);const vertexCount=dv.getInt32(o,true);o+=4;if(vertexCount<0||vertexCount>350000||vertexCount>Math.floor((v.length-o)/37))throw Error('PMX trop complexe ou tronqué.');const positions=new Float32Array(vertexCount*3),normals=new Float32Array(vertexCount*3),uv=new Float32Array(vertexCount*2),joints=new Float32Array(vertexCount*4),weights=new Float32Array(vertexCount*4),weightTypes=new Uint8Array(vertexCount),edgeScales=new Float32Array(vertexCount),subUV=addUV?new Float32Array(vertexCount*2):null,sdefC=new Float32Array(vertexCount*3),sdefR0=new Float32Array(vertexCount*3),sdefR1=new Float32Array(vertexCount*3);for(let i=0;i<vertexCount;i++){positions.set([f(),f(),-f()],i*3);normals.set([f(),f(),-f()],i*3);uv.set([f(),1-f()],i*2);if(subUV){subUV[i*2]=f();subUV[i*2+1]=1-f();for(let k=2;k<addUV*4;k++)f();}need(1);const type=v[o++];weightTypes[i]=type;let js=[0,0,0,0],ws=[0,0,0,0];if(type===0){js[0]=idx(boneIndexSize);ws[0]=1}else if(type===1||type===3){js[0]=idx(boneIndexSize);js[1]=idx(boneIndexSize);ws[0]=f();ws[1]=1-ws[0];if(type===3){sdefC.set([f(),f(),-f()],i*3);sdefR0.set([f(),f(),-f()],i*3);sdefR1.set([f(),f(),-f()],i*3)}}else if(type===2||type===4){for(let k=0;k<4;k++)js[k]=idx(boneIndexSize);for(let k=0;k<4;k++)ws[k]=f()}else throw Error('Type de poids PMX inconnu : '+type);for(let k=0;k<4;k++){joints[i*4+k]=Math.max(0,js[k]);weights[i*4+k]=Math.max(0,ws[k])}edgeScales[i]=f()}need(4);const indexCount=dv.getInt32(o,true);o+=4;if(indexCount<0||indexCount>1500000||indexCount%3||indexCount>(v.length-o)/vertexIndexSize)throw Error('Indices PMX invalides.');const indices=new Uint32Array(indexCount);for(let i=0;i<indexCount;i++)indices[i]=idx(vertexIndexSize,false);need(4);const textureCount=dv.getInt32(o,true);o+=4;if(textureCount<0||textureCount>10000)throw Error('Textures PMX invalides.');const textures=[];for(let i=0;i<textureCount;i++)textures.push(str().replace(/\\/g,'/'));need(4);const materialCount=dv.getInt32(o,true);o+=4;if(materialCount<0||materialCount>4096||materialCount>(v.length-o)/70)throw Error('Nombre de matériaux PMX invalide.');const materials=[];let indexStart=0;for(let i=0;i<materialCount;i++){const mn=str(),mnEn=str(),diffuse=[f(),f(),f(),f()],specular=[f(),f(),f()],specPower=f(),ambient=[f(),f(),f()];need(1);const flags=v[o++],edgeColor=[f(),f(),f(),f()],edgeSize=f(),texture=idx(textureIndexSize),sphere=idx(textureIndexSize);need(1);const sphereMode=v[o++];need(1);const toonFlag=v[o++];
        let toon;
        if(toonFlag===0) toon=idx(textureIndexSize);
        else {need(1);toon=v[o++];}
        const memo=str();need(4);const count=dv.getInt32(o,true);o+=4;materials.push({name:mn,nameEn:mnEn,diffuse,specular,specPower,ambient,flags,edgeColor,edgeSize,texture,sphere,sphereMode,toonFlag,toon,memo,indexStart,indexCount:count});indexStart+=count}need(4);const boneCount=dv.getInt32(o,true);o+=4;if(boneCount<0||boneCount>4096)throw Error('Trop d’os PMX.');const bones=[];for(let i=0;i<boneCount;i++){const bn=str(),bnEn=str(),pos=[f(),f(),-f()],parent=idx(boneIndexSize);need(4);const layer=dv.getInt32(o,true);o+=4;need(2);const flags=dv.getUint16(o,true);o+=2;let connection;if(flags&1)connection=idx(boneIndexSize);else connection=[f(),f(),-f()];let grant=null;if(flags&(0x100|0x200))grant={parent:idx(boneIndexSize),ratio:f(),rotation:!!(flags&0x100),translation:!!(flags&0x200)};
 // Reflect Z in model and local space. The third column of an orientation
 // changes sign a second time, so cross(Z,X) still yields the local Y axis.
 const fixedAxis=flags&0x400?[f(),f(),-f()]:null;
 const localAxes=flags&0x800?{x:[f(),f(),-f()],z:[-f(),-f(),f()]}:null;
 const externalParentKey=flags&0x2000?idx(4):null;
 let ik=null;if(flags&0x20){const target=idx(boneIndexSize);need(8);const loops=dv.getInt32(o,true);o+=4;const limit=f();need(4);const links=dv.getInt32(o,true);o+=4;if(links<0||links>4096||links>(v.length-o)/(boneIndexSize+1))throw Error('Chaîne IK PMX invalide.');ik={target,loops,limit,links:[]};for(let k=0;k<links;k++){const bone=idx(boneIndexSize);need(1);const limited=!!v[o++];let min=null,max=null;if(limited){const lo=[f(),f(),f()],hi=[f(),f(),f()];if([...lo,...hi].some(v=>!Number.isFinite(v))||lo.some((v,k)=>v>hi[k]))throw Error("Limites IK PMX invalides.");min=[-hi[0],-hi[1],lo[2]];max=[-lo[0],-lo[1],hi[2]]}ik.links.push({bone,limited,min,max})}}bones.push({name:bn,nameEn:bnEn,pos,parent,layer,flags,connection,grant,ik,
  ...(fixedAxis?{fixedAxis}:{}),...(localAxes?{localAxes}:{}),...(externalParentKey!==null?{externalParentKey}:{})})}let morphCount=0,morphs=[],morphItems=0;if(o+4<=v.length){morphCount=dv.getInt32(o,true);o+=4;if(morphCount<0||morphCount>10000)throw Error('Morphs PMX invalides.');for(let i=0;i<morphCount;i++){const mn=str(),mnEn=str();need(2);const panel=v[o++],type=v[o++];need(4);const count=dv.getInt32(o,true);o+=4;if(count<0||count>1000000||count>(v.length-o)/4||(morphItems+=count)>2000000)throw Error('Nombre d’éléments de morph PMX invalide.');const items=[];for(let k=0;k<count;k++){if(type===0){const mi=idx(morphIndexSize),weight=f();if(full)items.push({index:mi,weight})}else if(type===1){const vi=idx(vertexIndexSize,false),offset=[f(),f(),-f()];if(full)items.push({index:vi,offset})}else if(type===2){const bi=idx(boneIndexSize),translation=[f(),f(),-f()],rotation=[-f(),-f(),f(),f()];if(full)items.push({index:bi,translation,rotation})}else if(type>=3&&type<=7){const vi=idx(vertexIndexSize,false),offset=[f(),f(),f(),f()];items.push({index:vi,offset});}else if(type===8){const mi=idx(materialIndexSize);need(1);const operation=v[o++],diffuse=[f(),f(),f(),f()],specular=[f(),f(),f()],specPower=f(),ambient=[f(),f(),f()],edgeColor=[f(),f(),f(),f()],edgeSize=f(),textureTint=[f(),f(),f(),f()],sphereTint=[f(),f(),f(),f()],toonTint=[f(),f(),f(),f()];items.push({index:mi,operation,diffuse,specular,specPower,ambient,edgeColor,edgeSize,textureTint,sphereTint,toonTint});}else if(type===9){idx(morphIndexSize);f()}else if(type===10){idx(rigidIndexSize);need(1);o++;for(let q=0;q<6;q++)f()}else throw Error('Morph PMX non reconnu : '+type)}morphs.push({name:mn,nameEn:mnEn,panel,type,items})}}
const physics=PhysicsData?.readPmx(buf,o,{enc,boneSize:boneIndexSize,morphSize:morphIndexSize,rigidSize:rigidIndexSize,bones,version,materialIndexSize,vertexIndexSize,positions,joints,weights,weightTypes,materials,indices})||null;return {kind:'pmx',version,name,nameEn,comment,commentEn,physics,trailingBytes:v.length-o,globals:{enc,addUV,vertexIndexSize,textureIndexSize,materialIndexSize,boneIndexSize,morphIndexSize,rigidIndexSize},vertexCount,positions,normals,uv,joints,weights,weightTypes,edgeScales,subUV,sdefC,sdefR0,sdefR1,indices,textures,materials,bones,morphs,morphCount};}
function parsePmd(buf,{full=false}={}){const v=new Uint8Array(buf);if(v.length<283||readAscii(v,0,3)!=='Pmd')throw Error('PMD invalide.');const dv=new DataView(buf),version=dv.getFloat32(3,true);
if(version!==1)throw Error('Version PMD non prise en charge. Utiliser un modèle PMD 1.0.');
const dec=decSJIS(),name=fixed(v,7,20,dec),comment=fixed(v,27,256,dec);if(!full)return {kind:'pmd',version,name,comment};let o=283;const need=n=>{if(!Number.isSafeInteger(n)||n<0||o+n>v.length)throw Error('PMD tronqué.')};need(4);const vertexCount=dv.getUint32(o,true);o+=4;if(vertexCount>350000||vertexCount>Math.floor((v.length-o)/38))throw Error('PMD trop complexe ou tronqué.');const positions=new Float32Array(vertexCount*3),normals=new Float32Array(vertexCount*3),uv=new Float32Array(vertexCount*2),joints=new Float32Array(vertexCount*4),weights=new Float32Array(vertexCount*4),weightTypes=new Uint8Array(vertexCount),edgeScales=new Float32Array(vertexCount);for(let i=0;i<vertexCount;i++){need(38);positions.set([dv.getFloat32(o,true),dv.getFloat32(o+4,true),-dv.getFloat32(o+8,true)],i*3);normals.set([dv.getFloat32(o+12,true),dv.getFloat32(o+16,true),-dv.getFloat32(o+20,true)],i*3);uv.set([dv.getFloat32(o+24,true),1-dv.getFloat32(o+28,true)],i*2);const b0=dv.getUint16(o+32,true),b1=dv.getUint16(o+34,true),w=dv.getUint8(o+36)/100;joints.set([b0,b1,0,0],i*4);weights.set([w,1-w,0,0],i*4);weightTypes[i]=1;edgeScales[i]=v[o+37]?0:1;o+=38}need(4);const indexCount=dv.getUint32(o,true);o+=4;if(indexCount>1500000||indexCount%3||indexCount>(v.length-o)/2)throw Error('Indices PMD invalides.');const indices=new Uint32Array(indexCount);for(let i=0;i<indexCount;i++){need(2);indices[i]=dv.getUint16(o,true);o+=2}need(4);const materialCount=dv.getUint32(o,true);o+=4;if(materialCount>4096||materialCount>(v.length-o)/70)throw Error('Matériaux PMD invalides.');const materials=[],textures=[];let indexStart=0;for(let i=0;i<materialCount;i++){need(70);const diffuse=[dv.getFloat32(o,true),dv.getFloat32(o+4,true),dv.getFloat32(o+8,true),dv.getFloat32(o+12,true)],specPower=dv.getFloat32(o+16,true),specular=[dv.getFloat32(o+20,true),dv.getFloat32(o+24,true),dv.getFloat32(o+28,true)],ambient=[dv.getFloat32(o+32,true),dv.getFloat32(o+36,true),dv.getFloat32(o+40,true)],toon=v[o+44],edge=v[o+45],count=dv.getUint32(o+46,true),raw=fixed(v,o+50,20,dec);o+=70;let texture=-1,sphere=-1,sphereMode=0;for(const part of raw.split('*').filter(Boolean)){let idx=textures.indexOf(part);if(idx<0){idx=textures.length;textures.push(part)}if(/\.sph$/i.test(part)){sphere=idx;sphereMode=1}else if(/\.spa$/i.test(part)){sphere=idx;sphereMode=2}else texture=idx}materials.push({name:'material-'+i,diffuse,specular,specPower,ambient,flags:edge?0x10:0,edgeColor:[0,0,0,1],edgeSize:edge?1:0,texture,sphere,sphereMode,toonFlag:1,toon,indexStart,indexCount:count});indexStart+=count}need(2);const boneCount=dv.getUint16(o,true);o+=2;const bones=[];for(let i=0;i<boneCount;i++){need(39);const bn=fixed(v,o,20,dec),parent=dv.getUint16(o+20,true),tail=dv.getUint16(o+22,true),type=v[o+24],ikParent=dv.getUint16(o+25,true),pos=[dv.getFloat32(o+27,true),dv.getFloat32(o+31,true),-dv.getFloat32(o+35,true)];bones.push({name:bn,nameEn:'',pos,parent:parent===0xffff?-1:parent,layer:0,flags:0,connection:tail===0xffff?-1:tail,grant:null,ik:null,pmdType:type,ikParent});o+=39}need(2);const ikCount=dv.getUint16(o,true);o+=2;for(let i=0;i<ikCount;i++){need(11);const bone=dv.getUint16(o,true),target=dv.getUint16(o+2,true),links=v[o+4],loops=dv.getUint16(o+5,true),limit=dv.getFloat32(o+7,true);o+=11;const arr=[];for(let k=0;k<links;k++){need(2);arr.push({bone:dv.getUint16(o,true),limited:false,min:null,max:null});o+=2}if(bones[bone])bones[bone].ik={target,loops,limit,links:arr}}const morphs=[],pmmMorphNames=[];let rawMorphCount=0,morphItems=0;
// PMD facial morph indices reference the base morph, not the vertex array.
if(o<v.length){need(2);const mc=dv.getUint16(o,true);rawMorphCount=mc;o+=2;if(mc>10000)throw Error('Trop de morphs PMD.');const raw=[];for(let i=0;i<mc;i++){need(25);const mn=fixed(v,o,20,dec),n=dv.getUint32(o+20,true),type=v[o+24];o+=25;if(n>1000000||n>(v.length-o)/16||(morphItems+=n)>2000000)throw Error('Morph PMD trop complexe.');const items=[];for(let k=0;k<n;k++){need(16);const index=dv.getUint32(o,true),offset=[dv.getFloat32(o+4,true),dv.getFloat32(o+8,true),-dv.getFloat32(o+12,true)];o+=16;items.push({index,offset});}raw.push({name:mn,type,items});pmmMorphNames.push(mn);}const base=raw.find(m=>m.type===0);for(const m of raw){if(m.type===0)continue;const items=m.items.map(it=>{const index=base?.items[it.index]?.index;if(index===undefined||index>=vertexCount)throw Error('Index de morph PMD invalide.');return {...it,index};});morphs.push({name:m.name,nameEn:'',type:1,panel:m.type,items});}}
const tail={bones,rawMorphCount},physics=PhysicsData?.readPmd(buf,o,tail)||null;
for(const mat of materials){
 const path=tail.toonNames?.[mat.toon];
 if(!path)continue;
 const builtIn=/^toon(0[1-9]|10)\.bmp$/i.exec(path);
 if(builtIn){mat.toon=Number(builtIn[1])-1;continue;}
 if(!textures.includes(path))textures.push(path);
 mat.toonFlag=0;mat.toon=textures.indexOf(path);
}
return {kind:'pmd',version,name,nameEn:'',comment,commentEn:'',pmmMorphNames,physics,trailingBytes:v.length-o,vertexCount,positions,normals,uv,joints,weights,weightTypes,edgeScales,indices,textures,materials,bones,morphs,morphCount:morphs.length};}
function decodeVpdBytes(input){const b=new Uint8Array(input);if(b[0]===255&&b[1]===254)return new TextDecoder('utf-16le').decode(b);if(b[0]===254&&b[1]===255)return new TextDecoder('utf-16be').decode(b);try{return new TextDecoder('utf-8',{fatal:true}).decode(b);}catch{return decSJIS().decode(b);}}
function parseVpd(text,{full=false}={}){
 if(!/^\s*Vocaloid Pose Data file[ \t]*(?:\/\/[^\r\n]*)?(?:[\r\n]|$)/i.test(text))
  throw Error('VPD invalide. En-tête « Vocaloid Pose Data file » attendu.');
 const clean=text.replace(/\/\/[^\r\n]*/g,'').replace(/\r\n?/g,'\n');
 const bones=(clean.match(/Bone\d+\s*\{/gi)||[]).length,entries=[],morphs=[];
 const blocks=/(Bone|Morph)\d+\s*\{([^{}]*)\}/gi;
 function numeric(row,n){
  const parts=row?.split(',')||[];
  if(parts.length!==n||parts.some(s=>!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(s.trim())||!Number.isFinite(+s)))throw Error('Coordonnées VPD invalides.');
  return parts.map(Number);
 }
 for(const block of clean.matchAll(blocks)){
  const body=block[2].trim();
  if(!body&&!full)continue;
  const end=body.indexOf('\n'),name=body.slice(0,end).trim(),rows=body.slice(end+1).split(';');
  if(!name||end<0||morphs.length+entries.length>=65536)throw Error('Bloc VPD invalide ou hors limite.');
  if(block[1].toLowerCase()==='morph'){morphs.push({name,weight:numeric(rows[0],1)[0]});continue;}
  const [x,y,z]=numeric(rows[0],3),[a,b,c,d]=numeric(rows[1],4);
  if(Math.hypot(a,b,c,d)<1e-8)throw Error('Rotation VPD nulle.');
  entries.push({name,pos:[x,y,-z],rot:[-a,-b,c,d]});
 }
 if(full&&(entries.length!==bones||morphs.length!==(clean.match(/Morph\d+\s*\{/gi)||[]).length||!(entries.length+morphs.length)))throw Error('Pose VPD vide ou tronquée.');
 return {kind:'vpd',bones,morphCount:morphs.length,entries:full?entries:undefined,morphs:full?morphs:undefined};
}
async function inspect(file){const e=ext(file.name);if(e==='pmx')return {...parsePmx(await file.arrayBuffer()),fileName:file.name,size:file.size};if(e==='pmd')return {...parsePmd(await file.arrayBuffer()),fileName:file.name,size:file.size};if(e==='vmd')return {...parseVmd(await file.arrayBuffer()),fileName:file.name,size:file.size};if(e==='vpd')return {...parseVpd(decodeVpdBytes(await file.arrayBuffer()),{full:true}),fileName:file.name,size:file.size};if(['png','jpg','jpeg','bmp','tga','sph','spa','webp'].includes(e))return {kind:'texture',fileName:file.name,size:file.size};throw Error('Format MMD non reconnu : '+e)}
function role(info){if(info.kind==='pmx'||info.kind==='pmd')return'model';if(info.kind==='vpd')return'pose';if(info.kind==='vmd')return (info.cameraCount||info.lightCount||info.shadowCount)&&!info.motionCount&&!info.morphCount&&!info.displayCount?'camera':'motion';return'texture'}
function validateProject(p){const warnings=[];if(!p.model)warnings.push('Aucun modèle PMX/PMD.');if(!p.motion)warnings.push('Aucune motion VMD : le modèle restera en pose.');if(p.motion?.cameraCount)warnings.push('Le VMD contient aussi une caméra : elle peut être activée séparément.');if(p.motion?.duration&&p.songDuration&&Math.abs(p.motion.duration-p.songDuration)>3)warnings.push(`Motion ${p.motion.duration.toFixed(1)} s / morceau ${p.songDuration.toFixed(1)} s : vérifie l’offset ou la vitesse.`);return warnings}
root.PulseMMD={ext,inspect,role,validateProject,parseVmd,sceneFiles,withRig,compileMotions,keyAt,parsePmx,parsePmd,parseVpd,decodeVpdBytes};if(typeof module!=='undefined')module.exports=root.PulseMMD;
})(typeof window!=='undefined'?window:globalThis);
