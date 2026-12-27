/* Material morphs. Weighted PMX channels, bounded expansion and texture slots. */
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../../src/mmd-core.js');
const Surface=require('../../src/mmd-surface.js');
const Compat=require('../../src/mmd-compat.js');
const F=require('../v22-fixtures.cjs');
const model=()=>M.parsePmx(Uint8Array.from(F.pmx()).buffer,{full:true});
const close=(v,n)=>assert.ok(Math.abs(v-n)<1e-6,`${v} expected ${n}`);

test('A local additive and global multiplicative channel coexist on all 28 coefficients',()=>{
    const pmx=model();
    for(const m of pmx.materials){
        m.flags=0x1d;m.specular=[.2,.3,.5];m.specPower=12;
        m.ambient=[.3,.4,.5];m.edgeSize=2;m.edgeColor=[.8,.7,.5,1];
    }
    const morph=(index,operation,value)=>{
        const item=F.materialItem({index,operation});
        for(const [k,v] of Object.entries(item)){
            if(!['index','operation'].includes(k))item[k]=Array.isArray(v)?v.map(()=>value):value;
        }
        return {type:8,items:[item]};
    };
    const slots=[[morph(1,1,.2),.5],[morph(-1,0,.4),.75]];
    const {materials:[a,b]}=Surface.evaluate(pmx,new Map(slots));
    assert.deepEqual(Surface.evaluate(pmx,new Map(slots.reverse())).materials,[a,b]);
    close(a.specPower,6.6);close(b.specPower,6.7);close(a.ambient[0],.165);
    close(b.specular[2],.375);close(b.diffuse[3],.65);
    close(a.edge.size,1.1);close(b.edge.color[3],.65);
    for(const k of ['toon','texture','sphere']){
        close(b[k+'Mul'][1],.55);close(b[k+'Add'][2],.1);
        assert.equal(a[k+'Add'][0],0);
    }
    assert.equal(pmx.materials[0].specPower,12);
});

test('Thousands of global material items are evaluated once each across the parts',()=>{
    const pmx=model();
    pmx.materials=Array.from({length:4096},()=>pmx.materials[0]);
    let reads=0;
    const m=F.materialItem({index:-1,alpha:1});
    Object.defineProperty(m,'specPower',{get(){reads++;return 1;}});
    const morph={type:8,items:Array(4000).fill(m)};
    const {materials}=Surface.evaluate(pmx,new Map([[morph,1]]));
    assert.equal(reads,4000);
    assert.equal(materials.length,4096);
    assert.equal(materials.at(-1).diffuse[3],1);
});

test('Each unresolved texture channel and malformed PMD highlight is reported',()=>{
    const pmx=model();
    Object.assign(pmx.materials[0],{texture:7,sphere:9,sphereMode:2,toon:8,toonFlag:0});
    const warning=Compat.validateModel(pmx).join(' ');
    for(const name of ['diffuse','sphère','toon'])assert.ok(warning.includes(name+' hors table'));
    pmx.materials[0].specPower=NaN;
    assert.throws(()=>Compat.validateModel(pmx),/spéculaire/);
    pmx.materials[0].specPower=4;pmx.materials[0].ambient[2]=Infinity;
    assert.throws(()=>Compat.validateModel(pmx),/Ambiance/);
});
