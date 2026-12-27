'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
require('../../src/core.js');
require('../../src/hash-core.js');
const B=require('../../src/bundle-core.js');

function destination(failure){
    const transactions=[];
    let closed=0,aborted=0;
    return {
        async createWritable(){
            return {
                async write(part){
                    assert.ok(part.size<=B.CHUNK);
                    if(failure==='write'&&transactions.length)throw Error('refus');
                    transactions.push(part);
                },
                async close(){
                    if(failure==='close')throw Error('quota');
                    closed++;
                },
                async abort(){aborted++;}
            };
        },
        report:()=>({closed,aborted,sizes:transactions.map(x=>x.size)})
    };
}

test('Small media never report bytes belonging to the next asset',async()=>{
    const seen=[];
    await B.hashes(new Blob(['abcd']),{base:12,total:853,onProgress:(n,t)=>seen.push([n,t])});
    assert.deepEqual(seen,[[16,853]]);
});

const size=2*B.CHUNK+199;
const blob=new Blob([new Uint8Array(size)]);

test('Bounded chunks, exact last length, close only after all writes',async()=>{
    const handle=destination(),seen=[];
    await B.writeFile(handle,blob,{onProgress:(n,t)=>seen.push([n,t]),onClosing:()=>seen.push('close')});
    assert.deepEqual(handle.report(),{closed:1,aborted:0,sizes:[B.CHUNK,B.CHUNK,199]});
    assert.deepEqual(seen,[[B.CHUNK,size],[2*B.CHUNK,size],[size,size],'close']);
});
for(const phase of ['write','close']){
    test('Destination failure during '+phase+' prevents publication',async()=>{
        const handle=destination(phase);
        await assert.rejects(B.writeFile(handle,blob),phase==='write'?/refus/:/quota/);
        const info=handle.report();
        assert.equal(info.aborted,1);
        assert.equal(info.closed,0);
    });
}
for(const at of [0,B.CHUNK,size]){
    test('Cancellation after '+at+' bytes cannot commit the destination',async()=>{
        const handle=destination(),job=new AbortController();
        if(!at)job.abort();
        await assert.rejects(B.writeFile(handle,blob,{
            signal:job.signal,onProgress:n=>{if(n===at)job.abort();}
        }),{name:'AbortError'});
        const info=handle.report();
        assert.equal(info.aborted,at?1:0);
        assert.equal(info.closed,0);
        assert.equal(info.sizes.reduce((a,b)=>a+b,0),at);
    });
}
