/* A late pagehide may not create a second writer, including on slow reloads. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function realm(availableAfter,navigation='reload',hideDuringRetry=false){
    const hooks={},gaps=[],calls=[];
    const sandbox={
        structuredClone,Map,Set,Promise,Error,Object,Array,document:{},queueMicrotask,
        performance:{getEntriesByType:()=>[{type:navigation}]},
        navigator:{locks:{async request(name,options,callback){
            calls.push([name,options.ifAvailable,!!options.steal]);
            return callback(calls.length>availableAfter?{name}:null);
        }}},
        setTimeout(fn,ms){
            gaps.push(ms);
            queueMicrotask(hideDuringRetry?hooks.pagehide:fn);
            return gaps.length;
        },
        clearTimeout(){},
        addEventListener(name,fn){hooks[name]=fn},
        indexedDB:{open(){
            const req={result:{objectStoreNames:{contains:()=>true},close(){}}};
            queueMicrotask(()=>req.onsuccess());return req;
        }}
    };
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(require.resolve('../../src/services.js'),'utf8'),sandbox);
    return {store:new sandbox.PulseServices.Store(),hooks,gaps,calls};
}
test('An ordinary second tab is immediately read-only and never requests a forced lease',async()=>{
    const r=realm(Infinity,'navigate');await r.store.open();
    assert.equal(r.store.readOnly,true);assert.equal(r.store.writerGuard,'read-only');
    assert.deepEqual(r.gaps,[]);assert.deepEqual(r.calls,[['DIVA-PULSE-V24-WRITER',true,false]]);
});
test('A reload can take over a late release and loses all writing rights at pagehide',async()=>{
    const r=realm(4);await r.store.open();
    assert.equal(r.store.writerGuard,'locked');
    assert.deepEqual(r.gaps,[80,160,320,640]);
    assert.ok(r.calls.every(([,onlyIfFree,steal])=>onlyIfFree&&!steal));
    r.store.assertWritable();
    r.hooks.pagehide();
    assert.throws(()=>r.store.assertWritable());
});
test('A writer that stays open cannot block boot indefinitely, hidden reloads never grab its lease',async()=>{
    const r=realm(Infinity);await r.store.open();
    assert.equal(r.gaps.reduce((s,n)=>s+n,0),2000);
    assert.equal(r.store.writerGuard,'read-only');
    assert.throws(()=>r.store.assertWritable());
    const closed=realm(1,'reload',true);await closed.store.open();
    assert.equal(closed.calls.length,1);assert.equal(closed.store.lease.released,true);
    assert.equal(closed.store.readOnly,true);
});
