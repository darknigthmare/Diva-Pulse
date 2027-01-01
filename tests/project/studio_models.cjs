const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../../src/studio-models.js');
const frame={cast:['miku','miku'],dance:'wave',venue:{look:'lagune'}};
const original=JSON.stringify(frame);
const item={id:'miku',name:'Author',author:'Creator',notice:'readme.txt',source:'https://example.org/model',
    model:'actor.pmx',ignoreBoundsMaterials:['Glasses'],files:[
      {name:'actor.pmx',data:Buffer.from('PMX bytes').toString('base64')},
      {name:'texture.png',data:Buffer.from('texture bytes').toString('base64')},
      {name:'readme.txt',data:Buffer.from('Creator conditions').toString('base64')}]};
test('The optional catalogue leaves the default scene and explicit user assets intact',()=>{
    global.PulseStudioModelData=null;
    assert.equal(M.selection(frame,180),null);
    global.PulseStudioModelData={version:1,revision:'fixture',models:[item]};
    assert.equal(M.selection({...frame,modelAsset:'user-glb'},180),null);
    assert.equal(M.selection({...frame,mmd:{id:'user-pmx'}},180),null);
    assert.equal(M.selection({...frame,cast:['unknown']},180),null);
});
test('Author variants have stable archive identities and missing catalogues stay explicit',()=>{
    const base={...item,id:'gumi',character:'gumi',name:'Megpoid GUMI',variant:'Original'};
    const variant={...base,id:'gumi-stage',name:'GUMI stage'};
    global.PulseStudioModelData={version:1,revision:'variants',models:[base,variant]};
    assert.deepEqual(M.cast().map(x=>x.id),['author:gumi','author:gumi-stage']);
    assert.equal(M.avatar('author:gumi').name,'Megpoid GUMI');
    assert.equal(M.variants('author:gumi').length,2);
    assert.match(M.issue({cast:['author:gumi','solea']}),/distributions séparées/);
    assert.equal(M.issue({cast:['author:gumi','author:gumi-stage']}),'');
    assert.equal(M.issue({cast:['author:gumi','solea'],modelAsset:'manual'}),'');
    const scene={cast:['author:gumi-stage'],dance:'wave'};
    const snapshot=JSON.stringify(scene),selected=M.selection(scene,60);
    assert.match(selected.mmdDirector.slots[0].modelAssetId,/gumi-stage\/actor.pmx$/);
    assert.equal(JSON.stringify(scene),snapshot);
    global.PulseStudioModelData=null;
    assert.equal(M.avatar('author:gumi-stage').id,'author:gumi-stage');
    assert.equal(M.avatar('author:gumi-stage').unavailable,true);
    assert.deepEqual(M.missing(scene),['author:gumi-stage']);
    assert.equal(M.avatar('invalid'),null);
    assert.equal(M.avatar('author:../gumi'),null);
    assert.equal(M.selection(scene,60),null);
});
test('Repeated dancers share immutable model bytes but get independent slots',async()=>{
    global.PulseStudioModelData={version:1,revision:'fixture',models:[item]};
    const selected=M.selection(frame,36);
    assert.equal(JSON.stringify(frame),original);
    selected.venue.look='braise';
    assert.equal(frame.venue.look,'lagune');
    assert.equal(selected.mmdDirector.count,2);
    assert.equal(selected.mmd.assetIds.length,3);
    assert.notEqual(selected.mmdDirector.slots[0],selected.mmdDirector.slots[1]);
    assert.deepEqual(selected.mmd.files[0].info.ignoreBoundsMaterials,['Glasses']);
    const a=M.asset(selected.mmd.assetIds[0]);
    assert.equal(a,M.asset(selected.mmd.assetIds[0]));
    assert.equal(await a.blob.text(),'PMX bytes');
    assert.equal(M.asset('missing'),null);
    assert.equal(M.credits()[0].author,'Creator');
});
const B=require('../../src/camera-bounds.js');
test('Unreferenced export vertices do not change normalization or animated camera bounds',()=>{
    const body={positions:Float32Array.from([0,0,0, 1,2,1, -1,2,-1]),
        joints:new Float32Array(12),weights:Float32Array.from(Array(3).fill([1,0,0,0]).flat()),
        bones:[{pos:[0,0,0]},{pos:[0,1,0]}],indices:[0,1,2],materials:[]};
    const withOrphan={...body,positions:Float32Array.from([...body.positions,0,48,12]),
        joints:Float32Array.from([...body.joints,1,0,0,0]),
        weights:Float32Array.from([...body.weights,1,0,0,0])};
    assert.deepEqual(B.bind(withOrphan),B.bind(body));
    assert.equal(B.bind(withOrphan).used.length,1);
    assert.equal(withOrphan.positions[10],48);
});
test('A named optional accessory outside the actor does not shrink the entire body',()=>{
    const mesh={positions:Float32Array.from([0,0,0, 1,2,1, -1,2,-1, 0,-983,0, 1,-982,0, -1,-982,1]),
        joints:new Float32Array(24),weights:Float32Array.from(Array(6).fill([1,0,0,0]).flat()),
        bones:[{pos:[0,0,0]}],indices:[0,1,2,3,4,5],materials:[{name:'Body',indexStart:0,indexCount:3},{name:'Glasses',indexStart:3,indexCount:3}]};
    assert.equal(B.bind(mesh).rest.lo[1],-983);
    const bounded=B.bind(mesh,{ignoreMaterials:['Glasses']});
    assert.equal(bounded.rest.lo[1],0);
    assert.equal(bounded.rest.hi[1],2);
    assert.deepEqual(mesh.positions.slice(9,12),Float32Array.from([0,-983,0]));
    assert.throws(()=>B.bind(mesh,{ignoreMaterials:['Body','Glasses']}),/Aucune surface/);
});
const fs=require('node:fs');
const PMX=require('../../src/mmd-core.js');
const {removePhysics}=require('../../tools/remove_mmd_physics.cjs');
test('Explicit offline physics removal preserves the original mesh, weights and face data',()=>{
    const original=fs.readFileSync(require.resolve('../../examples/v27/PENDULE.pmx'));
    const snapshot=Buffer.from(original);
    const read=data=>PMX.parsePmx(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),{full:true});
    const before=read(original),converted=removePhysics(original),after=read(converted.bytes);
    assert.deepEqual(original,snapshot);
    assert.ok(before.physics.bodies.length>0);
    assert.deepEqual(B.bind(before,{ignoreMaterials:['optional-missing']}),B.bind(before));
    assert.equal(after.physics.bodies.length,0);
    for(const key of ['positions','normals','uv','weights','joints','indices'])assert.deepEqual(after[key],before[key]);
    assert.deepEqual(after.bones,before.bones);
    assert.deepEqual(after.morphs,before.morphs);
    assert.deepEqual(converted.bytes.subarray(0,converted.preservedBytes),original.subarray(0,converted.preservedBytes));
});
