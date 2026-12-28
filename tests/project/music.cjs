const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const C=require('../../src/automap-core.js'),A=require('../../src/audio-match.js');
const src=require('../../src/chart-source.js'),jobs=require('../../src/import-audio.js');
const pulses=require('../v24-audio-corpus.cjs');

test('Short tempo transition, swing and pause are distinct',()=>{
    for(const name of ['tempo-change','binary','ternary','swing','silence-break']){
        const x=pulses.make(name),a=C.analyzeMusicPCM(x.pcm,x.sr);
        assert.equal(a.variableTempo,name==='tempo-change',name);
        assert.equal(a.swing,name==='swing',name);
        const map=C.estimateTempoMap(a);
        assert.ok(Math.abs(map[0].bpm-120)<.1);
        assert.equal(map.length,name==='tempo-change'?2:1);
        if(map.length===2){
            assert.ok(Math.abs(map[1].time-8)<.03);
            assert.ok(Math.abs(map[1].bpm-150)<.1);
        }
        const family=C.generateChartFamily(a,{seed:7});
        assert.ok(family.report.ok && family.report.sharedAnchors);
        assert.equal(family.charts.length,5);
    }
    const invalid={duration:20,bpm:120,variableTempo:true,tempoWindows:[{from:2,bpm:0,correlation:1}]};
    assert.equal(C.estimateTempoMap(invalid).length,1);
});

const chart=C.validateChart({id:'c',notes:[{id:'a',lane:0,time:1,locked:true},
    {id:'b',lane:1,time:1},{id:'c',lane:2,time:1},{id:'d',lane:3,time:1}]});
test('Lock preserves one note and rejects a mixed destructive selection atomically',()=>{
    for(const op of ['shift','quantize','delete','layout','mirror','lanes'])
        assert.throws(()=>C.editSelection(chart,['a','b'],op,{seconds:.25}),/protégée/);
    const next=C.editSelection(chart,['b'],'shift',{seconds:.25});
    C.preserveLockedNotes(chart,next);
    next.notes[0].x=.99;
    assert.throws(()=>C.preserveLockedNotes(chart,next),/protégée/);
    assert.equal(chart.notes[0].locked,true);
    const hand=C.auditChart(chart).reach;
    assert.deepEqual([hand.peak,hand.thumb,hand.pad,hand.keyboard],[4,1,1,1]);
});

const bytes=fs.readFileSync(path.join(__dirname,'../../examples/v26/ECHOS_ORIGINAL.wav'));
const pcm=Float32Array.from({length:(bytes.length-44)/2},(_,i)=>bytes.readInt16LE(44+2*i)/32768);
const a=A.analyze([pcm]);
function shifted(k){
    const shift=Math.round(k*A.RATE);
    return A.analyze([Float32Array.from({length:pcm.length+shift},(_,i)=>(pcm[i-shift]||0)*.81)]);
}
test('Sub-frame delay is signed and supported across several independent passages',()=>{
    for(const k of [.005,.017,.024,.038,.073,.102,.136,.347,-.016,-.025,-.11,-.378]){
        const b=shifted(k);
        const fit=A.compare(a,b);
        assert.ok(fit.candidate && !fit.identityVerified && fit.timing.markers.length>=5,String(k));
        assert.ok(Math.abs(fit.offset-k)<.0051,String(k));
    }
    const copy=A.copyCharts({id:'a',acoustic26:a,charts:[chart]}, {id:'b',acoustic26:shifted(.017),duration:19,charts:[]},['c'],.018);
    assert.equal(copy.charts[0].provenance.acceptedOffset,.018);
    assert.ok(Math.abs(copy.charts[0].provenance.measuredOffset-.017)<.006);
    const old={...a};delete old.detail;
    assert.equal(A.compare(old,a).offset,0);
    assert.throws(()=>A.validate({...a,detail:{...a.detail,version:4}}));
});
test('Changing delay, an overlong hold and unrelated audio cannot be transferred',()=>{
    const b=A.analyze([Float32Array.from(pcm,(_,i)=>pcm[Math.floor(i*.997)])]);
    const fit=A.compare(a,b);
    assert.ok(!fit.candidate && fit.timing.spread>30);
    assert.throws(()=>A.copyCharts({id:'a',acoustic26:a,charts:[chart]}, {id:'b',acoustic26:b,duration:19,charts:[]},['c'],0),/variable/);
    const hold=C.validateChart({id:'h',notes:[{time:18,lane:1,type:'hold',duration:2}]});
    assert.throws(()=>A.copyCharts({id:'a',charts:[hold]}, {id:'b',duration:19,charts:[]},['h'],0),/sortirait/);
    assert.throws(()=>A.copyCharts({id:'a',duration:10,charts:[chart]}, {id:'b',duration:19,charts:[]},['c'],0),/durées/);
});
test('Public timing catalog is data-only, licensed and excluded from automatic matching',async()=>{
    const url='https://catalog.example/concert.pulsecharts';
    for(const bad of ['http://example.org/a.pulsecharts','https://a:b@example.org/a.pulsecharts','file:///a.pulsecharts',
        'https://example.org/test.pulsecharts?secret','https://example.org/music.mp3'])
        assert.throws(()=>src.endpoint(bad));
    const song={id:'a',audioHash:'sha256:'+'1'.repeat(64),charts:[]};
    const entry={title:'Studio',author:'Test',edition:'V1',audioHash:song.audioHash,charts:[chart]};
    const doc={format:'DIVA-PULSE-CHART-CATALOG',version:1,entries:[entry]};
    assert.throws(()=>src.parse(doc,url),/licence/);
    entry.license='CC0-1.0';
    const pack=src.parse(await src.read(Response.json(doc)),url);
    assert.equal(C.exactCatalogCharts(song,pack.entries).added,0);
    const attached=C.attachCatalog(song,pack.entries[0]);
    assert.equal(attached.song.charts[0].provenance.sourceUrl,url);
    assert.equal(attached.song.charts[0].provenance.license,'CC0-1.0');
    entry.charts[0]={...chart,scene:{modelAsset:'bad'}};
    assert.throws(()=>src.parse(doc,url),/médias/);
    await assert.rejects(src.read(new Response('x'.repeat(4194305))),/4 Mio/);
    assert.throws(()=>jobs.estimate([{size:101*1048576}]));
    assert.equal(jobs.estimate([{size:25*1048576}]).review,true);
});

function overtone(frequency,delay=0){
    // Diagnostic partial in one broad Fourier band. Both files keep the same
    // WAV recording, envelope and rhythm, and differ only during seconds 7–11.
    const shift=Math.round(delay*A.RATE);
    const signal=Float32Array.from({length:pcm.length+shift},(_,i)=>{
        const t=(i-shift)/A.RATE,f=t>7&&t<11?frequency:410;
        const gain=Math.min(1,Math.max(0,Math.sin(Math.PI*((t*2)%1))*4));
        return (pcm[i-shift]||0)+(t<0?0:gain*.08*Math.sin(2*Math.PI*f*t));
    });
    return A.analyze([signal]);
}
test('A short harmonic substitution with identical drums never transfers a chart',()=>{
    const source=overtone(410),target=overtone(516);
    const fit=A.compare(source,target);
    assert.ok(!fit.candidate && !fit.identityVerified && fit.score>.99);
    assert.ok(fit.melody.at>=6.8 && fit.melody.at<=9.1);
    assert.throws(()=>A.copyCharts({id:'s',duration:19,charts:[chart],acoustic26:source},
        {id:'t',duration:19,charts:[],acoustic26:target},['c'],0),/mélodie/);
    const delayed=A.compare(source,overtone(410,.729));
    assert.ok(delayed.candidate && Math.abs(delayed.offset-.729)<.005);
    const old={...target};delete old.chroma;
    const legacy=A.compare(source,old);
    assert.equal(legacy.melody,undefined);
    assert.ok(legacy.candidate&&!legacy.identityVerified);
});
test('Malformed additional acoustic data never bypasses the index reader',()=>{
    assert.ok(a.chroma.levels.length===a.energy.length*12);
    for(const bad of [{version:2},{rate:4},{levels:a.chroma.levels.slice(1)},
            {levels:' '.repeat(a.chroma.levels.length)},{levels:null}]){
        const corrupted={...a,chroma:{...a.chroma,...bad}};
        assert.throws(()=>A.validate(corrupted),/mélodique/);
        assert.throws(()=>A.compare(a,corrupted));
    }
});
