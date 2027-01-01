/* Non-destructive material outlines, authored morphs and transactional publication. */
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Surface=require('../../src/mmd-surface.js');
const Inspection=require('../../src/mmd-inspection.js');
const Project=require('../../src/mmd-project.js');
const M=require('../../src/mmd-core.js');
const F=require('../v22-fixtures.cjs');
const row=(values={})=>({index:0,enabled:true,width:2,opacity:.75,color:'#ff2244',...values});
const style=(values={})=>({version:1,materials:[row(values)]});
function model(){
    const bytes=F.pmx(),pmx=M.parsePmx(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),{full:true});
    for(const material of pmx.materials){material.flags|=16;material.edgeSize=2;material.edgeColor=[.2,.3,.4,.8];}
    return {name:'fixture.pmx',pmx,parts:pmx.materials.map(m=>({surface:Surface.baseMaterial(m)}))};
}
function state(){
    const m=model(),song={id:'outline-owner',scene:{mmd:{id:'pack',assetIds:['model','texture'],
        files:[{id:'model',name:m.name,role:'model',info:{name:'Original fixture'}},{id:'texture',name:'original.tga',role:'texture'}]}}};
    const app={song,stage:{custom:m},store:{async atomic(){}}};
    return {app,song,m,guard:JSON.stringify(song.scene)};
}
test('Versioned styles reject malformed, excessive, duplicated and non-finite data',()=>{
    assert.deepEqual(Project.outlineStyle(undefined),{version:1,materials:[]});
    const input=style({color:'#FF2244'}),copy=structuredClone(input);
    assert.equal(Project.outlineStyle(input).materials[0].color,'#ff2244');assert.deepEqual(input,copy);
    for(const value of [null,[],{version:2,materials:[]},{version:1,materials:Array(4097).fill(row())},
        {version:1,materials:[row(),row()]},...[
            {index:-1},{index:4096},{width:NaN},{width:4.01},{width:-.1},{opacity:Infinity},{opacity:1.01},
            {enabled:1},{color:'red'},{color:'#fff'},{color:undefined}
        ].map(v=>style(v))])assert.throws(()=>Project.outlineStyle(value));
    assert.deepEqual(Project.outlineStyle(style({width:0,opacity:0})),style({width:0,opacity:0}));
});
test('Overrides start from each authored material morph and never accumulate or change vertex masks',()=>{
    const m=model(),original=structuredClone(m.pmx);
    const morph={type:8,items:[{...F.materialItem({index:0,operation:1}),edgeSize:1,edgeColor:[.1,.2,.3,.1]}]};
    m.renderSurface=Surface.evaluate(m.pmx,new Map([[morph,.5]]));
    const authored=m.renderSurface.materials[0].edge;
    Surface.applyOutlines(m,style());
    assert.equal(m.parts[0].surface.edge.size,authored.size*2);
    assert.equal(m.parts[0].surface.edge.color[3],authored.color[3]*.75);
    assert.deepEqual(m.parts[0].surface.edge.color.slice(0,3),[1,34/255,68/255]);
    const first=structuredClone(m.parts.map(p=>p.surface));
    Surface.applyOutlines(m,style());assert.deepEqual(m.parts.map(p=>p.surface),first);
    assert.deepEqual(m.pmx,original);
    Surface.applyOutlines(m,style({enabled:false}));assert.equal(m.parts[0].surface.edge,null);
    Surface.applyOutlines(m,undefined);assert.deepEqual(m.parts[0].surface.edge,authored);
    m.renderSurface={};Surface.applyOutlines(m,style({color:null,width:1,opacity:1}));
    assert.deepEqual(m.parts[0].surface.edge,Surface.baseMaterial(m.pmx.materials[0]).edge);
    assert.equal(Surface.outlineEdge(null,row()),null);
    assert.equal(Surface.outlineEdge(authored,row({width:0})),null);
    assert.equal(Surface.outlineEdge(authored,row({opacity:0})),null);
});
test('Only model metadata is changed, JSON roundtrips and defaults remove the override',()=>{
    const {song}=state(),before=JSON.stringify(song.scene.mmd);
    const files=Inspection.outlineFiles(song.scene.mmd,[{id:'model',style:style()}]);
    assert.equal(JSON.stringify(song.scene.mmd),before);assert.equal(files[1],song.scene.mmd.files[1]);
    assert.deepEqual(files.map(f=>f.id),['model','texture']);assert.equal(files[0].info.name,'Original fixture');
    const restored=JSON.parse(JSON.stringify(files));assert.deepEqual(restored[0].info.outlineStyle,style());
    assert.throws(()=>Inspection.outlineFiles(song.scene.mmd,[{id:'texture',style:style()}]),/Modèle/);
    assert.throws(()=>Inspection.outlineFiles(song.scene.mmd,[{id:'model',style:style()},{id:'model',style:style()}]),/dupliqué/);
    const reset=Inspection.outlineFiles({...song.scene.mmd,files},[{id:'model',style:{version:1,materials:[]}}]);
    assert.equal(reset[0].info.outlineStyle,undefined);
});
test('A failed transaction publishes neither song metadata nor runtime style',async()=>{
    const {app,song,m,guard}=state(),source=JSON.stringify(song),surface=structuredClone(m.parts[0].surface);
    app.store.atomic=async()=>{throw Error('QuotaExceeded');};
    await assert.rejects(Inspection.saveOutlines(app,song,guard,[{id:'model',style:style()}]),/QuotaExceeded/);
    assert.equal(JSON.stringify(song),source);assert.deepEqual(m.parts[0].surface,surface);assert.equal(m.outlineStyle,undefined);
});
test('Commit completion publishes the saved style, with no mutation during pending storage',async()=>{
    const {app,song,m,guard}=state();let release,stored;
    app.store.atomic=ops=>new Promise(resolve=>{stored=structuredClone(ops[0][1]);release=resolve;});
    const save=Inspection.saveOutlines(app,song,guard,[{id:'model',style:style()}]);
    assert.equal(JSON.stringify(song.scene),guard);assert.equal(m.outlineStyle,undefined);release();
    assert.equal(await save,true);assert.deepEqual(song.scene,stored.scene);assert.deepEqual(m.outlineStyle,style());
    assert.equal(m.parts[0].surface.edge.size,4);
});
test('Scene changes reject before storage, and a late completion preserves a newer scene',async()=>{
    const {app,song,guard}=state();let writes=0,release;
    app.store.atomic=()=>{writes++;return new Promise(resolve=>{release=resolve;});};
    song.scene.stage='new';await assert.rejects(Inspection.saveOutlines(app,song,guard,[]),/scène a changé/);assert.equal(writes,0);
    delete song.scene.stage;
    const pending=Inspection.saveOutlines(app,song,guard,[{id:'model',style:style()}]);
    song.scene={...song.scene,stage:'newer'};release();assert.equal(await pending,false);
    assert.equal(song.scene.stage,'newer');assert.equal(song.scene.mmd.files[0].info.outlineStyle,undefined);
});
test('Archive validation accepts model styles and refuses malformed data or texture ownership',()=>{
    const C=require('../../src/core.js'),B=require('../../src/bundle-core.js');
    const chart=C.validateChart({id:'chart',title:'Original',notes:[{time:1,lane:0}],source:'manual'});
    const raw={format:'DIVA-PULSE-LIBRARY',version:5,songs:[{id:'song',title:'Original',duration:3,charts:[chart],
        scene:{mmd:{assetIds:['model'],files:[{id:'model',role:'model',info:{outlineStyle:style()}}]}}}],
        assets:[{id:'model',name:'fixture.pmx',kind:'mmd-model',type:'application/octet-stream',data:btoa('fixture')} ]};
    assert.doesNotThrow(()=>B.validateLibrary(raw));
    raw.songs[0].scene.mmd.files[0].info.outlineStyle.materials[0].width=Infinity;
    assert.throws(()=>B.validateLibrary(raw),/outlineStyle.*contour/);
    raw.songs[0].scene.mmd.files[0].info.outlineStyle=style();raw.songs[0].scene.mmd.files[0].role='texture';
    assert.throws(()=>B.validateLibrary(raw),/outlineStyle/);
});
test('Three.js observations cannot inherit active native MME flags from the preceding backend',()=>{
    const {song,m}=state();m.packId='pack';m.receipt={frame:7,surfaces:2,triangles:2,litSurfaces:1,outlines:0};
    const effects=['toon','autoluminous','bloom','ssao','shadow','diffusion'];
    Object.assign(song.scene.mmd,{nativeEffects:effects,compatibilityReport:{project:{effects}}});
    const stage={available:true,gl:{isContextLost:()=>false},custom:m,frame:7,threeActive:true,
        frameCinema:true,framePost:true,frameEffects:new Set(effects),postWeights:[1,1],shadow:{},contactShadows:true,contactGain:2};
    const snapshot=Inspection.snapshot(song.scene.mmd,stage);
    assert.equal(snapshot.renderer,'three');assert.equal(snapshot.cinema,true);assert.equal(snapshot.post,false);
    assert.equal(snapshot.drawn,1);assert.ok(snapshot.effects.every(e=>e.state==='unavailable'));
    assert.ok(snapshot.models[0].slots[0].warnings.some(w=>w.includes('Three.js')));
    stage.threeActive=false;
    assert.ok(Inspection.snapshot(song.scene.mmd,stage).effects.every(e=>e.state==='active'));
});
