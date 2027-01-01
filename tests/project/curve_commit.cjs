'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const C=require('../../src/core.js');
for(const name of ['creator','live-core','precision-core','automap-core','v10-core','director-core','hash-core'])require('../../src/'+name+'.js');
const A=require('../../src/autoshow-core.js'),M=require('../../src/mmd-core.js');
const Codec=require('../../src/motion-codec.js'),B=require('../../src/bundle-core.js');
const {Stage}=require('../../src/stage.js'),sampler=Object.create(Stage.prototype);
const song=()=>({id:'curve-study',title:'Curve study',duration:12,bpm:120,charts:[C.validateChart({id:'chart',notes:[{id:'one',time:1,lane:0}]})],scene:{cast:['one','two'],stage:'arena',camera:'auto',dance:'idol',spacing:1,lights:true}});

test('All six incoming camera curves preserve binary bytes and 601 actual renderer samples',()=>{
    const a={frame:0,pos:[0,1,2],rot:[0,0,0],distance:-8,fov:40,perspective:true};
    const b={frame:60,pos:[8,5,-4],rot:[.1,.2,.3],distance:-12,fov:80,perspective:true};
    for(let i=0;i<6;i++)Codec.setCurve(b,i,[10+i,110-i,80+i,125-i],true);
    const model={model:'Camera',cameras:[a,b]},bytes=Codec.writeVmd(model);
    const parsed=M.parseVmd(bytes,{full:true});
    assert.deepEqual(new Uint8Array(Codec.writeVmd(parsed)),new Uint8Array(bytes));
    for(let i=0;i<6;i++)assert.deepEqual(Codec.curve(parsed.cameras[1],i,true),Codec.curve(b,i,true));
    for(let i=0;i<=600;i++){
        const x=sampler._mmdSample(parsed.cameras,i/10,'camera'),y=sampler._mmdSample([a,b],i/10,'camera');
        const values=p=>[...p.pos,...p.rot,p.distance,p.fov];
        values(x).forEach((v,j)=>assert.ok(Math.abs(v-values(y)[j])<1e-6));
        assert.equal(x.perspective,y.perspective);
    }
});

test('Every combination of five locked tracks survives regeneration and a real binary archive',async()=>{
    const fields={stage:'stageTrack',choreography:'danceTracks',formations:'formations',camera:'cameraTrack',lighting:'lightTrack'};
    for(let mask=0;mask<32;mask++){
        const source=A.prepare(song()),plan=source.scene.autoShow;
        for(const [i,key] of A.TRACKS.entries())plan.locks[key]=!!(mask&(1<<i));
        plan.stageTrack[0].stage='cathedral';plan.danceTracks[0][0].style='wave';
        plan.formations[0].positions[0][0]=.123;
        Object.assign(plan.cameraTrack[0],{yaw:17.321,easing:'bezier',curve:{version:1,points:[.2,.8,.7,.9]}});
        plan.lightTrack[0].intensity=.347;
        const before=structuredClone(source),next=A.prepare(source,{regenerate:true,seed:37});
        assert.deepEqual(source,before);
        const raw={format:'DIVA-PULSE-LIBRARY',version:5,songs:[next],assets:[]};
        const restored=(await B.unpack(await B.pack(raw,[]))).raw.songs[0];
        assert.deepEqual(restored,next);
        const again=A.prepare(restored,{regenerate:true,seed:54});
        for(const key of A.TRACKS)if(plan.locks[key]){
            assert.deepEqual(next.scene.autoShow[fields[key]],plan[fields[key]],mask+' '+key);
            assert.deepEqual(again.scene.autoShow[fields[key]],plan[fields[key]],mask+' restored '+key);
        }
        assert.deepEqual(again.charts,before.charts);
    }
});

const code=fs.readFileSync(require.resolve('../../src/autoshow-app.js'),'utf8');
const guard=code.slice(code.indexOf('function unchanged('),code.indexOf('function install('));
const analyze=code.slice(code.indexOf(' app.analyzeAutoShow=async function(song,'),code.indexOf(" $('autoShowLibrary').onclick"));
function harness(){
    let release,entered;
    const gate=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{entered=resolve;});
    const owner=A.prepare(song()),writes=[],controls={cancelAnalysis:{}};
    const app={song:owner,buffers:new Map([[owner.id,{}]]),audio:{analyze:()=>{entered();return gate;}},store:{put:async(...args)=>writes.push(args)}};
    new Function('app','A','C','root','$',guard+analyze)(app,A,C,globalThis,id=>controls[id]);
    return {app,owner,writes,started,release:()=>release({version:6,duration:12,bpm:120,confidence:.8,phase:0,energy:[],onsets:[],tempoWindows:[]})};
}
test('A delayed analysis cannot overwrite a manual scene edit or a same-ID replacement',async()=>{
    for(const replacement of [false,true]){
        const h=harness(),pending=h.app.analyzeAutoShow(h.owner);await h.started;
        if(replacement)h.app.song=structuredClone(h.owner);
        h.app.song.scene.camera='close';h.app.song.scene.autoShow.locks.camera=true;
        const current=JSON.stringify(h.app.song);h.release();
        await assert.rejects(pending,/ont changé/);
        assert.equal(JSON.stringify(h.app.song),current);assert.equal(h.writes.length,0);
    }
});
test('A late commit result cannot publish over a changed working copy',async()=>{
    const h=harness();let release,entered;
    const started=new Promise(resolve=>{entered=resolve;});
    h.app.store.put=()=>{entered();return new Promise(resolve=>{release=resolve;});};
    const pending=h.app.analyzeAutoShow(h.owner);await h.started;h.release();await started;
    h.owner.scene.camera='front';const current=JSON.stringify(h.owner);release();
    await assert.rejects(pending,/ont changé/);assert.equal(JSON.stringify(h.owner),current);
});
test('Audio reanalysis preserves the displayed locks and pending authored phrase',async()=>{
    const h=harness(),old=structuredClone(h.owner.scene.autoShow);
    old.cameraTrack[0].yaw=47.123;
    const locks=Object.fromEntries(A.TRACKS.map(k=>[k,true]));
    const request={seed:37,mode:'auto',mood:'calm',locks,old};
    const pending=h.app.analyzeAutoShow(h.owner,request);await h.started;
    request.locks.camera=false;request.old.cameraTrack[0].yaw=-90;
    h.release();await pending;
    assert.equal(h.writes.length,1);
    assert.equal(h.owner.scene.autoShow.cameraTrack[0].yaw,47.123);
    assert.ok(A.TRACKS.every(k=>h.owner.scene.autoShow.locks[k]));
    assert.equal(h.owner.scene.autoShow.seed,37);
});
