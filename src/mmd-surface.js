/* PMX material and UV animation, edge masks and depth order for transparent layers. */
(function(root){'use strict';
const finite=(a,n,label)=>{if(!Array.isArray(a)||a.length!==n||a.some(v=>!Number.isFinite(v)))throw Error(label+' non fini ou incomplet.');};
function validate(model){
 const morphs=model.morphs||[];let items=0;
 if(model.edgeScales && model.edgeScales.length!==model.vertexCount)throw Error('Masque de contour incomplet.');
 for(const m of model.materials||[]){
  if(m.specular)finite(m.specular,3,'Reflet');
  if(m.ambient)finite(m.ambient,3,'Ambiance');
  if(m.specPower!==undefined&&!Number.isFinite(m.specPower))throw Error('Exposant spéculaire non fini.');
  if(!(m.flags&0x10))continue;
  finite(m.edgeColor,4,'Couleur de contour');
  if(!Number.isFinite(m.edgeSize))throw Error('Épaisseur de contour non finie.');
 }
 for(const m of morphs){
  if(!Array.isArray(m.items))throw Error('Éléments de morph absents.');
  items+=m.items.length;if(items>2000000)throw Error('Trop d’éléments de morph pour ce runtime.');
  for(const it of m.items){
   const max=m.type===0?morphs.length:m.type===2?model.bones.length:m.type===8?model.materials.length:model.vertexCount;
   if([0,1,2,3,4,5,6,7,8].includes(m.type)&&(!Number.isInteger(it.index)||it.index<(m.type===8?-1:0)||it.index>=max))throw Error('Référence de morph hors modèle.');
   if(m.type===0&&!Number.isFinite(it.weight))throw Error('Poids de groupe non fini.');
   if(m.type===1)finite(it.offset,3,'Sommet de morph');
   if(m.type===2){finite(it.translation,3,'Translation de morph');finite(it.rotation,4,'Rotation de morph');}
   if(m.type>=3&&m.type<=7)finite(it.offset,4,'UV de morph');
   if(m.type===8){
    if(![0,1].includes(it.operation))throw Error('Opération de matériau inconnue.');
    for(const [k,n] of [['diffuse',4],['specular',3],['ambient',3],['edgeColor',4],['textureTint',4],['sphereTint',4],['toonTint',4]])finite(it[k],n,k);
    if(!Number.isFinite(it.specPower)||!Number.isFinite(it.edgeSize))throw Error('Paramètre de matériau non fini.');
   }
  }
 }
 groupOrder(morphs);
 return true;
}
// A group can share entire subtrees with other groups. Propagate each
// contribution only when all parents have been evaluated, in O(keys + links).
function groupOrder(morphs){
 const indegree=new Uint32Array(morphs.length),order=[];
 const amplitude=new Float64Array(morphs.length).fill(1);
 for(const m of morphs)if(m.type===0)for(const it of m.items)indegree[it.index]++;
 for(let i=0;i<morphs.length;i++)if(!indegree[i])order.push(i);
 for(const i of order){
  const m=morphs[i];
  if(m.type!==0)continue;
  for(const item of m.items){
   const j=item.index;
   amplitude[j]+=amplitude[i]*Math.abs(item.weight);
   if(amplitude[j]>65536)throw Error('Amplification excessive dans un groupe de morphs.');
   if(!--indegree[j])order.push(j);
  }
 }
 if(order.length!==morphs.length)throw Error('Cycle de groupes de morphs.');
 return order.filter(i=>morphs[i].type===0).map(i=>morphs[i]);
}
function expand(model,commands){
 const weights=new Map();
 let grouped=false;
 for(const [name,value] of commands){
  const m=model.morphByName.get(name);
  if(!m||!Number.isFinite(value)||!value)continue;
  weights.set(m,value);
  if(m.type===0)grouped=true;
 }
 if(grouped){
  const morphs=model.pmx.morphs;
  for(const m of (model.groupOrder??=groupOrder(morphs))){
   const weight=weights.get(m);
   weights.delete(m);
   if(!weight)continue;
   for(const it of m.items){
    const leaf=morphs[it.index];
    weights.set(leaf,(weights.get(leaf)||0)+it.weight*weight);
   }
  }
 }
 for(const [m,w] of weights)if(Math.abs(w)<.00001)weights.delete(m);
 return weights;
}
// Coefficients in PMX material-record order. Combine global (-1) and local
// morphs once per material, never once per (global item, material) pair.
const groups=[
 ['diffuse',0],['specular',4],['specPower',7],['ambient',8],['edgeColor',11],
 ['edgeSize',15],['textureTint',16],['sphereTint',20],['toonTint',24]
];
const bound=(v,limit)=>Number.isFinite(v)?Math.min(limit,Math.max(0,v)):0;
function coefficients(){
 return {mul:new Float64Array(28).fill(1),add:new Float64Array(28)};
}
function contribute(target,item,w){
 const mul=item.operation===0,values=mul?target.mul:target.add;
 for(const [name,first] of groups){
  const vector=item[name];
  const n=typeof vector==='number'?1:vector.length;
  for(let k=0;k<n;k++){
   const i=first+k,x=n===1?vector:vector[k];
   const v=mul?values[i]*(1+(x-1)*w):values[i]+x*w;
   values[i]=Math.max(-65536,Math.min(65536,v));
  }
 }
}
function baseMaterial(m,all=null,local=null){
 const factor=i=>(all?.mul[i]??1)*(local?.mul[i]??1);
 const delta=i=>(all?.add[i]??0)+(local?.add[i]??0);
 const value=(n,i,max)=>bound(n*factor(i)+delta(i),max);
 const rgb=(vec,i,max=16)=>vec.map((n,k)=>value(n,i+k,max));
 const tint=(i,f)=>[f(i),f(i+1),f(i+2),f(i+3)];
 let edge=null;
 if((m.flags&0x10)&&!(m.flags&0xc0)){
  const size=value(m.edgeSize,15,8),color=rgb(m.edgeColor,11,1);
  if(size&&color[3])edge={size,color};
 }
 const diffuse=rgb(m.diffuse,0);
 diffuse[3]=Math.min(1,diffuse[3]);
 return {edge,diffuse,specular:rgb(m.specular||[0,0,0],4),specPower:value(m.specPower||0,7,256),
  ambient:rgb(m.ambient||[0,0,0],8),textureMul:tint(16,factor),textureAdd:tint(16,delta),
  sphereMul:tint(20,factor),sphereAdd:tint(20,delta),toonMul:tint(24,factor),toonAdd:tint(24,delta)};
}
function evaluate(model,weights){
 let uv=null,subUV=null,materials=null,batches=null;
 for(const [m,w] of weights){
  if(!Number.isFinite(w)||Math.abs(w)<1e-7)continue;
  if(m.type===3||(m.type===4&&model.subUV)){
   const data=m.type===3?(uv??=new Float32Array(model.uv)):(subUV??=new Float32Array(model.subUV));
   for(const it of m.items){
    data[it.index*2]+=it.offset[0]*w;
    data[it.index*2+1]-=it.offset[1]*w;
   }
  }
  if(m.type===8){
   batches??=new Map();
   for(const item of m.items){
    if(!batches.has(item.index))batches.set(item.index,coefficients());
    contribute(batches.get(item.index),item,w);
   }
  }
 }
 if(batches)materials=model.materials.map((m,i)=>baseMaterial(m,batches.get(-1),batches.get(i)));
 return subUV?{uv,subUV,materials}:{uv,materials};
}
function options(model){
 const modes=model.materials;
 const flags=model.kind==='pmx'&&modes.some(m=>m.flags&12);
 const warnings=[];
 if(model.kind==='pmx'&&!flags)warnings.push('Aucun drapeau d’ombre PMX actif. Ombres de scène appliquées par défaut.');
 if(modes.some(m=>m.flags&0xc0))warnings.push('Modes point et ligne ignorés, triangles conservés sans contour.');
 if(modes.some(m=>m.flags&32))warnings.push('Couleur par sommet PMX ignorée.');
 if(modes.some(m=>m.sphereMode===3)&&!model.subUV)warnings.push('Sous-texture sphérique désactivée car UV1 est absent.');
 if(modes.some(m=>m.sphereMode>3))warnings.push('Mode de sphère inconnu, réflexion ignorée.');
 if(modes.some(m=>m.toonFlag===1&&m.toon>=0&&m.toon<10))
  warnings.push('Dégradés toon partagés adaptés à la scène. Les rampes locales remplacent ces dégradés.');
 if(modes.some(m=>m.toonFlag>1||(m.toonFlag===1&&m.toon>9&&m.toon!==255)))
  warnings.push('Numéro de dégradé toon inconnu, éclairage standard retenu.');
 if(modes.some(m=>m.texture>=0||m.diffuse[3]<.98))
  warnings.push('Transparence triée par centre de matériau animé. Des triangles entrecroisés peuvent encore se masquer.');
 if(modes.some(m=>m.flags&16))
  warnings.push('Contours de silhouette en éclairage cinéma sur les triangles opaques uniquement. Épaisseur limitée à 5 pixels CSS.');
 if(modes.some(m=>m.toonFlag===0&&m.toon>=0||m.specular?.some(x=>x>0)||m.ambient?.some(x=>x>0)))
  warnings.push('Reflets, lumière ambiante et dégradés toon du modèle actifs en éclairage cinéma.');
 if(modes.some(m=>m.sphereMode&&m.sphere<0))
  warnings.push('Sphère sans texture associée, réflexion ignorée.');
 const invalid=new Set();
 for(const m of modes){
  if(m.texture>=model.textures.length||m.texture< -1)invalid.add('diffuse');
  if(m.sphereMode&&(m.sphere>=model.textures.length||m.sphere< -1))invalid.add('sphère');
  if(m.toonFlag===0&&(m.toon>=model.textures.length||m.toon< -1))invalid.add('toon');
 }
 for(const channel of invalid)warnings.push('Indice de texture '+channel+' hors table. Canal ignoré.');
 return {flags,warnings};
}
// Approximate the material centre with at most eight sampled triangles.
// Accumulate once in bone space so animated layers sort without CPU skinning.
function depthSamples(model,indices){
 const samples=new Map(),count=Math.min(8,indices.length/3);
 for(let t=0;t<count;t++){
  const start=Math.floor((t+.5)*(indices.length/3)/count)*3;
  for(let corner=0;corner<3;corner++){
   const vertex=indices[start+corner];
   for(let j=vertex*4;j<vertex*4+4;j++){
    const weight=model.weights[j]/(count*3);
    if(!weight)continue;
    const bone=model.joints[j],bind=model.bones[bone].pos;
    if(!samples.has(bone))samples.set(bone,[0,0,0,0]);
    const point=samples.get(bone);
    for(let k=0;k<3;k++)point[k]+=weight*(model.positions[3*vertex+k]-bind[k]);
    point[3]+=weight;
   }
  }
 }
 return [...samples];
}
function viewDepth(part,view){
 let z=0;
 for(const [bone,p] of part.depthSamples){
  const m=part.skin.joints[bone].world;
  for(let k=0;k<16;k+=4)z+=p[k/4]*(view[2]*m[k]+view[6]*m[k+1]+view[10]*m[k+2]+view[14]*m[k+3]);
 }
 return z;
}
function outlineStyle(value){
 if(value===undefined)return {version:1,materials:[]};
 if(!value||typeof value!=='object'||Array.isArray(value)||value.version!==1||
    !Array.isArray(value.materials)||value.materials.length>4096)throw Error('Réglages de contours inconnus ou trop nombreux.');
 const seen=new Set(),materials=value.materials.map(row=>{
  if(!row||typeof row!=='object'||Array.isArray(row)||!Number.isInteger(row.index)||row.index<0||row.index>=4096||seen.has(row.index)||
     typeof row.enabled!=='boolean'||!Number.isFinite(row.width)||row.width<0||row.width>4||
     !Number.isFinite(row.opacity)||row.opacity<0||row.opacity>1||row.color!==null&&!/^#[0-9a-f]{6}$/i.test(row.color))
   throw Error('Réglage de contour invalide. Largeur 0–4, opacité 0–1 et couleur hexadécimale attendues.');
  seen.add(row.index);
  return {index:row.index,enabled:row.enabled,width:row.width,opacity:row.opacity,color:row.color?.toLowerCase()??null};
 });
 return {version:1,materials:materials.sort((a,b)=>a.index-b.index)};
}
function outlineEdge(edge,style){
 if(!edge||style?.enabled===false)return null;
 const size=edge.size*(style?.width??1),alpha=edge.color[3]*(style?.opacity??1);
 if(size<=0||alpha<=0)return null;
 const color=style?.color?[1,3,5].map(i=>parseInt(style.color.slice(i,i+2),16)/255):edge.color.slice(0,3);
 return {size,color:[...color,alpha]};
}
function applyOutlines(model,value){
 if(!model?.pmx||!model.parts)return;
 if(value===undefined&&!model.outlinesApplied)return;
 const styles=new Map(outlineStyle(value).materials.map(row=>[row.index,row]));
 if(!styles.size&&!model.outlinesApplied)return;
 model.parts.forEach((part,index)=>{
  // Start with this frame's authored morph result, never last frame's override.
  const source=model.renderSurface?.materials?.[index]||baseMaterial(model.pmx.materials[index]);
  part.surface={...part.surface,edge:outlineEdge(source.edge,styles.get(index))};
 });
 model.outlinesApplied=styles.size>0;
}
root.PulseMMDSurface={validate,expand,evaluate,baseMaterial,options,depthSamples,viewDepth,outlineStyle,outlineEdge,applyOutlines};if(typeof module!=='undefined')module.exports=root.PulseMMDSurface;
})(typeof window!=='undefined'?window:globalThis);
