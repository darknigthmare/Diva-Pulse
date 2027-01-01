/* Supplied maps, explicit presets and non-destructive transactional PBR metadata. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../../src/mmd-materials.js');
const Project=require('../../src/mmd-project.js');
const Inspection=require('../../src/mmd-inspection.js');
const row=(values={})=>({index:0,preset:'skin',roughness:.54,metalness:0,normalScale:1,normalY:'opengl',
    normalTexture:'maps/normal.tga',roughnessTexture:'maps/rough.tga',...values});
const style=(values={})=>({version:1,materials:[row(values)]});
const files=()=>[{id:'model',name:'actor.pmx',role:'model',info:{}},{id:'normal',name:'maps/normal.tga',role:'texture'},
    {id:'rough',name:'maps/rough.tga',role:'texture'},{id:'motion',name:'dance.vmd',role:'motion'}];
function fixture(){
    const pack={id:'pack',files:files(),assetIds:['model','normal','rough','motion']};
    const model={name:'actor.pmx',pmx:{materials:[{name:'skin'},{name:'cloth'}]},parts:[{surface:{diffuse:[1,1,1,1]}},{surface:{diffuse:[1,0,0,1]}}]};
    const song={id:'song',scene:{mmd:pack}},stage={custom:model,contextGeneration:0};
    const app={song,stage,store:{async get(table,id){assert.equal(table,'assets');return {id,blob:new Blob([id])};},async atomic(){}}};
    return {pack,model,song,stage,app};
}
test('Explicit PBR schema validates map role, canonical names, convention, ranges and version',()=>{
    assert.deepEqual(P.normalize(undefined),{version:1,materials:[]});
    assert.deepEqual(Project.materialStyle(style(),files()),style());
    assert.equal(P.normalize(style({normalTexture:'MAPS/normal.tga'}),files()).materials[0].normalTexture,'maps/normal.tga');
    for(const input of [null,{version:2,materials:[]},{version:1,materials:[row(),row()]},...[
        {preset:'source'},{preset:'__proto__'},{index:4096},{roughness:NaN},{metalness:1.1},{normalScale:-1},
        {normalY:'guess'},{normalTexture:'https://example.org/normal.png'},{normalTexture:'../normal.tga'},
        {normalTexture:'dance.vmd'},{roughnessTexture:'missing.tga'}
    ].map(style)])assert.throws(()=>P.normalize(input,files()));
    assert.throws(()=>P.normalize(style(),[...files(),{id:'other',name:'MAPS/NORMAL.TGA',role:'texture'}]),/ambiguë/);
    assert.throws(()=>P.normalize(style({index:1}),files(),1),/invalide/);
});
test('Texture names survive archive ID remapping and source file metadata stays immutable',()=>{
    const {pack}=fixture(),before=JSON.stringify(pack);
    const changed=P.filesWithStyles(pack,[{id:'model',style:style()}]);
    assert.equal(JSON.stringify(pack),before);assert.equal(changed[1],pack.files[1]);
    const renamed=JSON.parse(JSON.stringify(changed)).map(f=>({...f,id:'copy-'+f.id}));
    assert.deepEqual(P.normalize(renamed[0].info.materialStyle,renamed),style());
    assert.throws(()=>P.filesWithStyles(pack,[{id:'normal',style:style()}]),/Modèle/);
    const reset=P.filesWithStyles({...pack,files:changed},[{id:'model',style:{version:1,materials:[]}}]);
    assert.equal(reset[0].info.materialStyle,undefined);
});
test('Draft binding attaches supplied blob sources once and restores the original presentation',async()=>{
    const {app,pack,model}=fixture(),before=structuredClone(model),draft={...pack,files:P.filesWithStyles(pack,[{id:'model',style:style({normalY:'directx'})}])};
    await P.bind(app,draft);
    const p=model.parts[0].materialPBR;
    assert.equal(p.preset,'skin');assert.equal(p.normalY,'directx');assert.equal(p.normalSource.tga,true);
    assert.equal(await p.normalSource.blob.text(),'normal');assert.equal(await p.roughnessSource.blob.text(),'rough');
    await P.bind(app,draft);assert.equal(model.parts[0].materialPBR.normalSource,p.normalSource);
    assert.deepEqual(model.pmx,before.pmx);assert.deepEqual(model.parts.map(p=>p.surface),before.parts.map(p=>p.surface));
    await P.bind(app);assert.equal(model.parts[0].materialPBR,undefined);assert.equal(model.parts[1].materialPBR,undefined);
});
test('Late map reads cannot bind into a lost context or a replaced pack',async()=>{
    const {app,pack,stage,model}=fixture();let release;
    app.store.get=()=>new Promise(resolve=>{release=resolve;});
    const draft={...pack,files:P.filesWithStyles(pack,[{id:'model',style:style({roughnessTexture:null})}])};
    const pending=P.bind(app,draft);stage.contextGeneration++;release({blob:new Blob(['map'])});
    assert.equal(await pending,false);assert.equal(model.parts[0].materialPBR,undefined);
    const pending2=P.bind(app,draft);app.song.scene={mmd:{...pack,id:'replacement'}};release({blob:new Blob(['map'])});
    assert.equal(await pending2,false);assert.equal(model.parts[0].materialPBR,undefined);
});
test('Missing source or rejected storage never publishes the PBR draft',async()=>{
    const {app,song}=fixture(),guard=JSON.stringify(song.scene),changes=[{id:'model',style:style()}];let writes=0;
    app.store.get=async()=>null;app.store.atomic=async()=>{writes++;};
    await assert.rejects(P.save(app,song,guard,changes),/stockage/);assert.equal(writes,0);assert.equal(JSON.stringify(song.scene),guard);
    app.store.get=async()=>({blob:new Blob(['map'])});app.store.atomic=async()=>{throw Error('QuotaExceeded');};
    await assert.rejects(P.save(app,song,guard,changes),/QuotaExceeded/);assert.equal(JSON.stringify(song.scene),guard);
});
test('Publication waits for the real transaction then binds saved maps without changing assets',async()=>{
    const {app,song,model}=fixture(),guard=JSON.stringify(song.scene);let release;
    app.store.atomic=()=>new Promise(resolve=>{release=resolve;});
    const pending=P.save(app,song,guard,[{id:'model',style:style()}]);
    while(!release)await new Promise(r=>setImmediate(r));
    assert.equal(JSON.stringify(song.scene),guard);assert.equal(model.parts[0].materialPBR,undefined);release();
    assert.equal(await pending,true);assert.deepEqual(song.scene.mmd.files[0].info.materialStyle,style());
    assert.equal(model.parts[0].materialPBR.roughness,.54);assert.deepEqual(song.scene.mmd.assetIds,['model','normal','rough','motion']);
});
test('Diagnostics distinguish saved physical presets from active physical maps',async()=>{
    const {app,pack,model,stage}=fixture();pack.files=P.filesWithStyles(pack,[{id:'model',style:style()}]);await P.bind(app);
    model.receipt={frame:7,surfaces:2,triangles:2,outlines:0};model.packId=pack.id;
    Object.assign(stage,{available:true,frame:7,threeActive:false,frameCinema:true});
    const classic=Inspection.describe(model,stage,1,false);
    assert.equal(classic.pbrConfigured,1);assert.equal(classic.pbrActive,0);assert.equal(classic.pbrNormalMaps,0);
    stage.threeActive=true;const physical=Inspection.describe(model,stage,1,false);
    assert.equal(physical.pbrActive,1);assert.equal(physical.pbrNormalMaps,1);assert.equal(physical.pbrRoughnessMaps,1);
});
test('Archive validation checks PBR ownership and local texture references before publication',()=>{
    const C=require('../../src/core.js'),B=require('../../src/bundle-core.js'),{pack}=fixture();
    pack.files=P.filesWithStyles(pack,[{id:'model',style:style()}]);
    const raw={format:'DIVA-PULSE-LIBRARY',version:5,songs:[{id:'song',title:'Materials',duration:3,
        charts:[C.validateChart({id:'chart',title:'QA',notes:[{time:1,lane:0}],source:'manual'})],scene:{mmd:pack}}],
        assets:pack.files.map(f=>({id:f.id,name:f.name,kind:'mmd-'+f.role,type:'application/octet-stream',data:btoa('fixture')}))};
    assert.doesNotThrow(()=>B.validateLibrary(raw));
    pack.files[0].info.materialStyle.materials[0].normalTexture='https://example.org/normal.png';
    assert.throws(()=>B.validateLibrary(raw),/materialStyle/);
    pack.files[0].info.materialStyle=style();pack.files[0].role='texture';
    assert.throws(()=>B.validateLibrary(raw),/materialStyle/);
});
