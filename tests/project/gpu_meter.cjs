const test=require('node:test');
const assert=require('node:assert/strict');
const {GpuSamples,hardwareInfo}=require('../../src/session-meter.js');
function context(){
    let active=null,index=0;
    const records=new Map(),e={TIME_ELAPSED_EXT:1,GPU_DISJOINT_EXT:2};
    const g={QUERY_RESULT_AVAILABLE:3,QUERY_RESULT:4,CURRENT_QUERY:5,disjoint:false,lost:false,resultReads:0,
        isContextLost:()=>g.lost,getExtension:n=>n==='EXT_disjoint_timer_query_webgl2'?e:null,
        getParameter:()=>g.disjoint,getQuery:()=>active,createQuery:()=>{const q={id:++index};records.set(q,{ready:false,ns:2500000});return q},
        beginQuery:(_,q)=>{assert.equal(active,null);active=q},endQuery:()=>{active=null},
        getQueryParameter:(q,k)=>{if(k===g.QUERY_RESULT_AVAILABLE)return records.get(q).ready;g.resultReads++;return records.get(q).ns},
        isQuery:q=>records.has(q),deleteQuery:q=>records.delete(q)};
    return {g,records,setActive:q=>{active=q}};
}
test('GPU meter never reads unfinished results, bounds its queue and converts real nanoseconds',()=>{
    const {g,records}=context(),m=new GpuSamples(g);
    for(let i=0;i<8;i++){const q=m.begin();assert.ok(q);m.end(q)}
    assert.equal(m.begin(),null);assert.equal(g.resultReads,0);assert.equal(m.pending.length,8);
    for(const r of records.values())r.ready=true;
    const stats=m.summary();assert.equal(stats.milliseconds.p95,2.5);assert.equal(stats.milliseconds.total,8);
    assert.equal(records.size,0);assert.equal(stats.pending,0);
    m.dispose();
});
test('GPU meter respects foreign queries and invalidates disjoint or lost-context results',()=>{
    const {g,records,setActive}=context(),m=new GpuSamples(g),foreign={};
    setActive(foreign);assert.equal(m.begin(),null);assert.equal(g.getQuery(),foreign);setActive(null);
    const q=m.begin();m.end(q);records.get(q).ready=true;m.poll();assert.equal(m.summary().milliseconds.total,1);
    const pending=m.begin();m.end(pending);g.disjoint=true;
    assert.equal(m.summary().milliseconds.total,0);assert.equal(m.summary().disjointEvents,1);assert.equal(records.size,0);
    g.disjoint=false;const lost=m.begin();g.lost=true;m.end(lost);
    assert.equal(m.summary().reason,'context-lost');assert.equal(m.summary().milliseconds.p50,null);
    m.dispose();
});
test('Unsupported timers and hidden driver information remain unknown instead of successful zeroes',()=>{
    const m=new GpuSamples({getExtension:()=>null});
    assert.equal(m.begin(),null);assert.equal(m.summary().supported,false);assert.equal(m.summary().milliseconds.p95,null);
    assert.equal(m.summary().reason,'timer-extension-unavailable');m.dispose();
    assert.equal(hardwareInfo(null).hardwareVerified,false);assert.equal(hardwareInfo(null).softwareRenderer,null);
});
test('A loss notification invalidates old handles even when restoration precedes the next poll',()=>{
    const {g,records}=context(),m=new GpuSamples(g);
    const q=m.begin();m.end(q);m.begin();
    g.lost=true;m.lose();records.clear();g.lost=false;
    g.getQueryParameter=()=>assert.fail('Invalidated query read after restoration');
    g.isQuery=()=>assert.fail('Old query reused after restoration');
    assert.equal(m.begin(),null);assert.equal(m.summary().reason,'context-lost');
    assert.equal(m.summary().milliseconds.total,0);assert.equal(m.summary().discarded,2);
    m.dispose();
});
