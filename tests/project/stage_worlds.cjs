/* Original stage meshes: geometry integrity, bounded reuse, deterministic layout and sightlines. */
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
require('../../src/core.js');
const S=require('../../src/stage.js');
const W=require('../../src/stage-worlds.js');
const Layout=require('../../src/stage-layout.js');
const node=(name='',p=[0,0,0],s=[1,1,1])=>({name,p:[...p],s:[...s],q:[0,0,0,1],children:[]});
const add=(parent,child)=>{parent.children.push(child);return child;};
const api={node,add,quatEuler:S.math.quatEuler,rng:global.PulseCore.rng};
function fixture(){
    const stage={geos:new Map(),uploads:0,prepared:0};
    stage.upload=data=>{stage.uploads++;return {...data,count:data.indices.length};};
    stage.geo=kind=>{
        if(!stage.geos.has(kind))stage.geos.set(kind,stage.upload(S.geometry(kind)));
        return stage.geos.get(kind);
    };
    stage.mesh=(parent,kind,color,p,s,glow=0,alpha=1)=>{
        const mesh=add(parent,node(kind,p,s));
        mesh.geo=typeof kind==='string'?stage.geo(kind):kind;
        mesh.color=[...[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255),alpha];mesh.glow=glow;
        return mesh;
    };
    stage.prepareInstances=environment=>{stage.prepared++;assert.equal(environment,stage.environment);};
    return stage;
}
function meshes(root){
    const out=[];
    const visit=n=>{if(n.geo)out.push(n);n.children.forEach(visit);};visit(root);return out;
}
function signature(stage){
    return crypto.createHash('sha256').update(JSON.stringify(meshes(stage.environment).map(n=>
        [n.name,n.p,n.q,n.s,n.color,n.glow,n.geo.worldShape||'box']))).digest('hex');
}
test('Four opt-in worlds reset scenery state and leave all existing stages to their original renderer',()=>{
    assert.deepEqual(W.PRESETS.map(p=>p.id),['foundry','cathedral','abyss','greenhouse']);
    const stage=fixture(),original={name:'unchanged'};stage.environment=original;
    for(const id of ['arena','rooftop','sakura','orbital','unknown']){
        assert.equal(W.mount(stage,id,{},api),false);assert.equal(stage.environment,original);
    }
    assert.equal(stage.uploads,0);
    for(const preset of W.PRESETS){
        stage.house={old:true};stage.houseReport={old:true};stage.classicAudience=[1];
        stage.bars=stage.particles=stage.beams=stage.lightsticks=[1];
        assert.equal(W.mount(stage,preset.id,preset,api),true);
        assert.equal(stage.house,null);assert.equal(stage.houseReport,null);
        for(const field of ['bars','particles','classicAudience','beams','lightsticks'])assert.deepEqual(stage[field],[]);
        assert.equal(stage.screenedSets,0);assert.equal(stage.concertFX.name,'concert-fx');
        assert.ok(stage.environment.children.includes(stage.concertFX));
        assert.ok(stage.obstacles.length>0);
        for(const obstacle of stage.obstacles){
            assert.ok(obstacle.bounds.every(Number.isFinite));
            for(let k=0;k<3;k++)assert.ok(obstacle.bounds[k]<obstacle.bounds[k+3]);
            assert.equal(obstacle.parts.length,1);assert.ok(obstacle.parts[0].children.length);
        }
    }
    assert.equal(stage.prepared,4);
});
test('Curved meshes retain normals, UVs, winding and authored material lobes at all three LODs',()=>{
    const stage=fixture();
    for(const preset of W.PRESETS)W.mount(stage,preset.id,preset,api);
    const high=[...stage.geos.entries()].filter(([name])=>name.startsWith('world/')&&name.endsWith('/0'));
    assert.ok(high.length>=12,'Worlds must use actual curved surfaces');
    for(const [name,base] of high){
        let previous=Infinity;
        for(const [tier,mesh] of [base,...base.variants.slice(1)].entries()){
            assert.equal(mesh.sceneryMaterial,['pipe','elbow','ring','tank'].includes(base.worldShape)?10:9,name+' material LOD '+tier);
            const {positions:p,normals:n,uv,indices:f}=mesh;
            assert.equal(p.length,n.length,name);assert.equal(uv.length,p.length/3*2,name);
            assert.ok(p.every(Number.isFinite),name);assert.ok(n.every(Number.isFinite),name);
            assert.ok(uv.every(x=>Number.isFinite(x)&&x>=0&&x<=1),name);
            assert.ok(f.length>0&&f.length<previous,name+' LOD '+tier);previous=f.length;
            for(let i=0;i<n.length;i+=3)assert.ok(Math.abs(Math.hypot(n[i],n[i+1],n[i+2])-1)<2e-6,name);
            for(let i=0;i<f.length;i+=3){
                assert.ok(f[i]<p.length/3&&f[i+1]<p.length/3&&f[i+2]<p.length/3,name);
                const a=f[i]*3,b=f[i+1]*3,c=f[i+2]*3;
                const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
                const l=p[c]-p[a],m=p[c+1]-p[a+1],o=p[c+2]-p[a+2];
                const cross=[y*o-z*m,z*l-x*o,x*m-y*l];
                assert.ok(Math.hypot(...cross)>1e-10,name+' degenerate triangle '+i/3+' LOD '+tier);
                assert.ok(cross.reduce((sum,v,k)=>sum+v*(n[a+k]+n[b+k]+n[c+k]),0)>0,
                    name+' inverted triangle '+i/3+' LOD '+tier);
            }
        }
    }
    for(const [name,mesh] of stage.geos)if(!name.startsWith('world/'))assert.equal(mesh.sceneryMaterial,undefined,name);
});
test('Worlds retain distinct silhouettes, bounded geometry caches and a lower-triangle fallback',()=>{
    const stage=fixture(),signatures=new Set(),counts=[];
    for(const preset of W.PRESETS){
        W.mount(stage,preset.id,preset,api);signatures.add(signature(stage));
        const actors=meshes(stage.environment);
        const countsByTier=[0,1,2].map(tier=>actors.reduce((sum,n)=>sum+S.Stage.prototype.lodMesh.call(stage,n,tier).count/3,0));
        assert.ok(actors.length<240,preset.id+' object budget');
        assert.ok(countsByTier[0]<120000,preset.id+' triangle budget');
        assert.ok(countsByTier[2]<countsByTier[0]*.35,preset.id+' low-detail reduction');
        assert.ok(actors.some(n=>n.geo.worldShape),preset.id+' curved architecture');
        counts.push({id:preset.id,meshes:actors.length,triangles:countsByTier});
    }
    assert.equal(signatures.size,4);
    const uploads=stage.uploads,cache=stage.geos.size;
    for(let i=0;i<6;i++)for(const preset of W.PRESETS){
        W.mount(stage,preset.id,preset,api);assert.ok(signatures.has(signature(stage)));
    }
    assert.equal(stage.uploads,uploads);assert.equal(stage.geos.size,cache);
    console.log('World budgets',JSON.stringify(counts));
});
test('Complete architecture groups withdraw across a sightline and restore without mutating their geometry',()=>{
    const stage=fixture();
    for(const preset of W.PRESETS){
        W.mount(stage,preset.id,preset,api);
        const before=signature(stage),obstacle=stage.obstacles[0],b=obstacle.bounds;
        const middle=[0,1,2].map(k=>(b[k]+b[k+3])*.5);
        stage.eye=[middle[0],middle[1],b[5]+2];
        Layout.protect(stage,[[middle[0],middle[1],b[2]-2]]);
        assert.equal(obstacle.hidden,true,preset.id);
        assert.ok(obstacle.parts.every(n=>n.screened));
        Layout.protect(stage,null);
        assert.equal(stage.screenedSets,0);assert.ok(obstacle.parts.every(n=>!n.screened));
        assert.equal(signature(stage),before);
    }
});
