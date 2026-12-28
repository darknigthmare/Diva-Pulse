/* WebKit profiles which cannot persist File values in IndexedDB. */
const test=require('node:test');
const assert=require('node:assert/strict');
require('../../src/core.js');require('../../src/services.js');
const {Store}=globalThis.PulseServices;
function storeWith(failures=[]){
    const s=new Store(),calls=[];
    s.db={transaction(keys,mode){
        const staged={keys,mode,writes:[],deletes:[]};
        calls.push(staged);
        const tx={objectStore(name){
            return {put:r=>staged.writes.push([name,r]),delete:id=>staged.deletes.push([name,id])};
        }};
        const failure=failures.shift();
        queueMicrotask(()=>{
            if(failure){
                tx.error=failure;tx.onerror({target:tx});tx.onabort();
            }else tx.oncomplete();
        });
        return tx;
    }};
    return {s,calls};
}
const blobError=()=>new DOMException('Error preparing Blob/File data to be stored in object store','UnknownError');
const fixture=()=>['assets',{id:'demo',kind:'mmd-model',blob:new Blob([Uint8Array.of(0,255,1,128)],{type:'application/pmx'})}];

test('The binary representation stays private to storage, with one public commit',async()=>{
    const {s,calls}=storeWith([blobError()]);
    const events=[];s.watch(e=>events.push(e));
    const input=fixture();
    await s.atomic([input,['songs',{id:'orbite',modelAsset:'demo'}]],{deletes:[['settings','draft']]});
    assert.equal(calls.length,2);
    assert.deepEqual(calls.map(c=>c.deletes),[[['settings','draft']],[['settings','draft']]]);
    assert.deepEqual(calls[0].keys,calls[1].keys);
    const raw=calls[1].writes[0][1],restored=s.decodeAsset(raw);
    assert.equal(raw.blob.pulseStorage,'buffer-v1');
    assert.equal(restored.blob.type,'application/pmx');
    assert.deepEqual([...new Uint8Array(await restored.blob.arrayBuffer())],[0,255,1,128]);
    assert.equal(events.filter(e=>e.type==='commit').length,1);
    assert.ok(events[0].rows[0][1].blob instanceof Blob);
    assert.equal(s.committed('songs','orbite').modelAsset,'demo');
    assert.equal(s.decodeAsset(input[1]),input[1]);
    raw.blob.length=42;
    assert.throws(()=>s.decodeAsset(raw),/incomplet/);
});
test('Subsequent writes follow the conversion and cannot overwrite a newer draft',async()=>{
    const {s,calls}=storeWith([blobError()]);
    const first=s.atomic([fixture(),['songs',{id:'song',version:1}]]);
    const second=s.put('songs',{id:'song',version:2});
    const third=s.put('assets',fixture()[1]);
    await Promise.all([third,first,second]);
    assert.equal(s.committed('songs','song').version,2);
    assert.equal(calls.length,4);
    assert.equal(calls[2].writes[0][1].version,2);
    assert.equal(calls[3].writes[0][1].blob.pulseStorage,'buffer-v1');
    assert.equal(s.mediaBarrier,null);
});
test('Generic aborts, quota, writer loss and malformed media do not trigger a retry',async()=>{
    for(const name of ['UnknownError','AbortError','QuotaExceededError','DataCloneError']){
        const {s,calls}=storeWith([new DOMException('Independent error',name)]);
        const events=[];s.watch(e=>events.push(e));
        await assert.rejects(s.atomic([fixture(),['songs',{id:'s'}]]),e=>e.name===name);
        assert.equal(calls.length,1);
        assert.equal(s.committed('songs','s'),undefined);
        assert.deepEqual(events.map(e=>e.type),['write-error']);
        assert.ok(!s.binaryMedia);
    }
    const {s,calls}=storeWith([blobError()]);
    s.persistent=true;
    const writing=s.atomic([fixture()]);
    s.readOnly=true;
    await assert.rejects(writing,/Lecture seule/);
    assert.equal(calls.length,1);
    const normal=storeWith([blobError()]);
    await assert.rejects(normal.s.put('songs',{id:'song'}),e=>e.name==='UnknownError');
    assert.equal(normal.calls.length,1);
});
test('Failure of the second transaction publishes no asset, deletion or success',async()=>{
    const {s,calls}=storeWith([blobError(),new DOMException('Full','QuotaExceededError')]);
    const log=[];s.watch(e=>log.push(e.type));
    s.remember('settings',{id:'before',v:3});
    await assert.rejects(s.atomic([fixture()],{deletes:[['settings','before']]}),/Stockage plein/);
    assert.deepEqual(log,['write-error']);
    assert.equal(s.committed('settings','before').v,3);
    await s.put('settings',{id:'before',v:4});
    assert.equal(s.committed('settings','before').v,4);
    assert.equal(calls.length,3);
});
