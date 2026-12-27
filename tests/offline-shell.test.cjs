/* Service-worker contracts in a VM. tests/offline_install.py exercises the actual browser. */
'use strict';
const test=require('node:test');
const A=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto').webcrypto;
const root=path.resolve(__dirname,'..');
const script=fs.readFileSync(path.resolve(root,'sw.js'),'utf8');
const scope='https://example.test/app/';
const html=fs.readFileSync(path.resolve(root,'index.html'),'utf8');
const shell=['./','./index.html','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png'];

function env(){
    const handlers={},rows=new Map(),deletions=[],cachedLists=[];
    let offline=false,quota=false;
    const cache={
        async addAll(files){
            cachedLists.push([...files]);
            for(const f of files){
                A.ok(shell.includes(f));
                const data=f==='./'?html:fs.readFileSync(path.join(root,f));
                rows.set(new URL(f,scope).href,data);
            }
        },
        async put(k,v){
            if(quota)throw Error('quota');
            rows.set(k,await v.arrayBuffer());
        },
        async match(k){return rows.has(k)?new Response(rows.get(k)):null}
    };
    const context={
        URL,Response,Request,Promise,Set,console,
        self:{registration:{scope},crypto,location:{origin:'https://example.test'},
            clients:{claim:async()=>{}},addEventListener:(k,fn)=>handlers[k]=fn},
        caches:{open:async()=>cache,keys:async()=>['DIVA-PULSE-ENCORE-3.0.0','DIVA-PULSE-ENCORE-4.0.0',
            'DIVA-PULSE-MMD-DIRECTOR-v2/https://example.test/other/|abc','OTHER-APP'],
            delete:async k=>deletions.push(k)},
        fetch:async()=>{if(offline)throw Error('offline');return new Response(html)}
    };
    vm.runInNewContext(script,context);
    const get=async(url,method='GET')=>{
        let result;
        handlers.fetch({request:new Request(url,{method}),respondWith:p=>result=p});
        return result?await result:undefined;
    };
    return {handlers,rows,deletions,cachedLists,get,offline:()=>offline=true,quota:()=>quota=true};
}
test('Offline shell install requests only static application shell files',async()=>{
    const e=env();let p;e.handlers.install({waitUntil:x=>p=x});await p;
    A.deepEqual(e.cachedLists,[shell]);
    A.equal(e.rows.size,5);
    e.offline();
    A.equal(await(await e.get(scope+'DIVA_PULSE_JOUER.html')).text(),html);
});
test('Offline shell activate deletes only old DIVA caches',async()=>{
    const e=env();let p;e.handlers.activate({waitUntil:x=>p=x});await p;
    A.deepEqual(e.deletions,['DIVA-PULSE-ENCORE-3.0.0','DIVA-PULSE-ENCORE-4.0.0']);
});
test('Offline shell ignores user audio, foreign origins and non-GET requests',async()=>{
    const e=env();
    for(const [u,m] of [['https://elsewhere.test/app/index.html','GET'],[scope+'song.wav','GET'],
        [scope+'pack.pulsebundle','GET'],['https://example.test/other/index.html','GET'],[scope+'index.html','POST']])
        A.equal(await e.get(u,m),undefined);
});
test('Offline shell caches HTML and returns cached content on failed network',async()=>{
    const e=env();
    A.equal(await(await e.get(scope+'index.html?x=1')).text(),html);
    e.offline();
    A.equal(await(await e.get(scope+'index.html')).text(),html);
});
test('A failed cache write does not break valid online content',async()=>{
    const e=env();e.quota();
    A.equal(await(await e.get(scope+'index.html')).text(),html);
    A.equal(e.rows.size,0);
});
test('Offline without cached shell rejects rather than fabricating content',async()=>{
    const e=env();e.offline();
    await A.rejects(e.get(scope+'index.html'));
});
