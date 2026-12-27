/* V22: bounded PMX surface morphs; UV0, diffuse RGBA and texture/sphere tints.
 * Edge colour and width follow material morphs. No specular/ambient/toon or extra UV rendering. */
(function(root){'use strict';
const finite=(a,n,label)=>{if(!Array.isArray(a)||a.length!==n||a.some(v=>!Number.isFinite(v)))throw Error(label+' non fini ou incomplet.');};
function validate(model){
 const morphs=model.morphs||[];let items=0;
 if(model.edgeScales && model.edgeScales.length!==model.vertexCount)throw Error('Masque de contour incomplet.');
 for(const m of model.materials||[])if(m.flags&0x10){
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
 const state=new Uint8Array(morphs.length);
 for(let i=0;i<morphs.length;i++){
  const stack=[[i,0]];
  while(stack.length){const [j,exit]=stack.pop();if(exit){state[j]=2;continue;}if(state[j]===2)continue;if(state[j]===1)throw Error('Cycle de groupes de morphs.');state[j]=1;stack.push([j,1]);if(morphs[j].type===0)for(const it of morphs[j].items)stack.push([it.index,0]);}
 }
 return true;
}
function edge(m,a){
 // PMX 0x10 enables edges. Point and line materials have no triangle silhouette.
 if(!(m.flags&0x10)||(m.flags&0xc0))return null;
 const bound=(v,limit)=>Number.isFinite(v)?Math.min(limit,Math.max(0,v)):0;
 const size=bound(a?m.edgeSize*a.widthMul+a.widthAdd:m.edgeSize,8);
 const color=m.edgeColor.map((v,k)=>bound(a?v*a.em[k]+a.ea[k]:v,1));
 return size&&color[3]?{size,color}:null;
}
function baseMaterial(m){return {edge:edge(m),diffuse:[...m.diffuse],textureMul:[1,1,1,1],textureAdd:[0,0,0,0],sphereMul:[1,1,1,1],sphereAdd:[0,0,0,0]};}
function evaluate(model,weights){
 let uv=null,materials=null,accum=null;
 for(const [m,w] of weights){
  if(!Number.isFinite(w)||Math.abs(w)<1e-7)continue;
  if(m.type===3){uv||=new Float32Array(model.uv);for(const it of m.items){uv[it.index*2]+=it.offset[0]*w;uv[it.index*2+1]-=it.offset[1]*w;}}
  if(m.type===8){
   accum||=model.materials.map(()=>({dm:[1,1,1,1],da:[0,0,0,0],tm:[1,1,1,1],ta:[0,0,0,0],sm:[1,1,1,1],sa:[0,0,0,0],em:[1,1,1,1],ea:[0,0,0,0],widthMul:1,widthAdd:0}));
   for(const it of m.items){const targets=it.index===-1?accum:[accum[it.index]];
    for(const a of targets){
     for(const [field,prefix] of [['diffuse','d'],['textureTint','t'],['sphereTint','s'],['edgeColor','e']])for(let k=0;k<4;k++){
      if(it.operation===0)a[prefix+'m'][k]*=1+(it[field][k]-1)*w;
      else a[prefix+'a'][k]+=it[field][k]*w;
     }
     if(it.operation===0)a.widthMul*=1+(it.edgeSize-1)*w;
     else a.widthAdd+=it.edgeSize*w;
    }
   }
  }
 }
 if(accum)materials=accum.map((a,i)=>({edge:edge(model.materials[i],a),diffuse:model.materials[i].diffuse.map((v,k)=>v*a.dm[k]+a.da[k]),textureMul:a.tm,textureAdd:a.ta,sphereMul:a.sm,sphereAdd:a.sa}));
 return {uv,materials};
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
root.PulseMMDSurface={validate,evaluate,baseMaterial,depthSamples,viewDepth};if(typeof module!=='undefined')module.exports=root.PulseMMDSurface;
})(typeof window!=='undefined'?window:globalThis);
