/* V21 model diagnostics. Importability is not a claim of pixel-perfect fidelity. */
(function(root){'use strict';
const K=root.PulseMMDCompat;
function auditModel(m,name,files=[]){
 const blockers=[],warnings=[];try{K.validateModel(m);}catch(e){blockers.push(e.message);}
 const types=Array.from({length:5},(_,type)=>Array.from(m.weightTypes||[]).filter(t=>t===type).length);
 if(types[3])warnings.push(types[3]+' sommets SDEF : déformation sphérique active, à contrôler sur ce modèle.');if(types[4])warnings.push(types[4]+' sommets QDEF : quaternions duaux actifs, à contrôler sur ce modèle.');
 const grants=m.bones.filter(b=>b.grant).length,limited=m.bones.filter(b=>b.ik?.links?.some(l=>l.limited)).length;
 const axes=m.bones.filter(b=>b.localAxes).length,fixed=m.bones.filter(b=>b.fixedAxis).length;
 const late=m.bones.filter(b=>b.flags&0x1000).length,local=m.bones.filter(b=>b.grant&&(b.flags&0x80)).length;
 const plan=blockers.length?null:root.PulseSkeleton?.compile(m.bones);
 if(plan?.warnings.length)warnings.push(...plan.warnings);
 if(limited)warnings.push(limited+' chaînes IK à limites actives. Maximum 64 passes par chaîne et 4 096 corrections par pose.');
 const unsupported=[...new Set(m.morphs.filter(x=>![0,1,2,3,8].includes(x.type)).map(x=>x.type))];if(unsupported.length)warnings.push('Morphs UV supplémentaires/flip/impulsions non appliqués (types '+unsupported.join(', ')+').');
 const physics=root.PulseSecondaryPhysics?.inspect(m.physics);if(physics?.bodies||physics?.softBodies)warnings.push(physics.bodies+' corps rigides, '+physics.clothLayers+'/'+physics.softBodies+' nappes, '+physics.clothVertices+' sommets de tissu et '+physics.clothAnchors+' ancres, dynamique secondaire optionnelle. '+physics.warnings.join(' '));if(m.physics?.trailingBytes)warnings.push('Données finales non interprétées : '+m.physics.trailingBytes+' octets.');
 const tex=m.textures.map(path=>{const r=K.resolveTexture(files,name,path);return {path,resolved:r.file?.name||null,warning:r.warning||null,decodeError:r.file?.decodeError||null};});
 for(const t of tex)if(t.warning)warnings.push(t.warning);else if(t.decodeError)warnings.push('Texture illisible : '+t.path+' — '+t.decodeError);
 if(m.morphs.some(x=>x.type===8))warnings.push('Morphs matériau partiels. Diffuse RGBA, texture, sphère et contours actifs. Reflets spéculaires, ambiance et toon ignorés.');
 if(m.materials.some(x=>x.texture>=0||x.diffuse[3]<.98))warnings.push('Transparence triée par centre de matériau animé. Des triangles entrecroisés peuvent encore se masquer.');
 if(m.materials.some(x=>x.sphereMode===3))warnings.push('Sous-texture sphérique UV additionnelle ignorée.');
 const boneNames=m.bones.map(b=>b.name),morphNames=m.morphs.filter(x=>[0,1,2,3,8].includes(x.type)).map(b=>b.name);
 const procedural=root.PulseAutoShow?.proceduralMotion(m.bones,'wave',.5).matchedBones||0;
 if(!procedural)warnings.push('Squelette non reconnu pour la danse automatique : pose statique sans VMD adapté.');
 const rig=root.PulseRigMap&&!blockers.length?root.PulseRigMap.describe(root.PulseRigMap.profile(m)):null;
 const exact=new Set(boneNames),facialNames=new Set(morphNames);
 const compatibleMotions=files.filter(f=>f.kind==='vmd'&&f.role!=='camera'&&f.info?.motionFeatures).map(f=>{
  const names=f.info.motionFeatures.boneNames||[],facial=f.info.motionFeatures.morphNames||[];
  const matched=names.filter(n=>exact.has(n)).length;
  const targets=rig?names.map(n=>rig.resolve(n)?.name).filter(Boolean):[];
  const collision=new Set(targets).size<targets.length;
  const aliases=collision?0:Math.max(0,targets.length-matched);
  if(collision)warnings.push(f.name+' · plusieurs pistes visent le même os. Corrige les associations dans l’atelier avant de les appliquer.');
  return {name:f.name,matched,aliases,collision,total:names.length,matchedMorphs:facial.filter(n=>facialNames.has(n)).length,
   totalMorphs:facial.length,ratio:names.length?matched/names.length:0};
 });
 if(compatibleMotions.length&&!compatibleMotions.some(x=>x.matched||x.aliases||x.matchedMorphs))
  warnings.push('Aucun os ou morph compatible reconnu dans les VMD. Ouvre l’atelier pour associer les os manuellement.');
 const missingTextures=tex.filter(t=>!t.resolved||t.decodeError).length;
 return {name,physics,format:m.kind.toUpperCase(),status:blockers.length?'blocked':warnings.length?'partial':'importable',blockers,warnings,textures:tex,missingTextures,compatibleMotions,stats:{grants,local,fixed,axes,late,limited,vertices:m.vertexCount,triangles:m.indices.length/3,bones:m.bones.length,materials:m.materials.length,morphs:m.morphs.length,skinTypes:types,proceduralBones:procedural,estimatedGeometryBytes:m.vertexCount*64+m.indices.length*4},boneNames,morphNames};
}
function selectedReport(report,chosen){const names=new Set(chosen),models=report.models.filter(m=>names.has(m.name));if(!models.length)throw Error('Choisir au moins un modèle importable.');if(models.length>4)throw Error('Choisir quatre modèles maximum pour la troupe.');for(const m of models)if(m.blockers.length)throw Error(m.name+' : '+m.blockers.join(' '));return models;}
function attachDefault(song,source){
 if(!source?.scene?.mmd?.assetIds?.length||song.builtin||song.scene?.mmd||song.scene?.mmdDirector||song.scene?.modelAsset||song.scene?.events?.length)return song;
 const s=structuredClone(song);s.scene||={};s.scene.mmd=structuredClone(source.scene.mmd);s.scene.mmdInheritedFrom={songId:source.id,title:source.title,packId:source.scene.mmd.id};return s;
}
root.PulseMMDAudit={auditModel,selectedReport,attachDefault};if(typeof module!=='undefined')module.exports=root.PulseMMDAudit;
})(globalThis);
