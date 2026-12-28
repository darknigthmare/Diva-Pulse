/* Independent playback of device-specific families. Only original, local audio. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const C=require('../src/automap-core.js');
const P=require('../src/pattern-controls.js');
const O=require('../src/original-score.js');
const A=require('../src/album-charts.js');
const Suite=require('../tools/music-set.cjs');
const out=process.env.PULSE_QA_DIR||path.join(__dirname,'../qa/v37/project');
const sourceHash=file=>Suite.hash(fs.readFileSync(path.join(__dirname,'..',file)));
const profiles=['thumbs','pad','keyboard'],cadences=[30,60,144];

function simulate(c,device,hz){
    const engine=new C.JudgeEngine(c,{judgmentProfile:'precision'});
    const jitter=C.rng(hz+17),events=[];
    const lastPress=new Map(),held=new Set();
    for(const [i,n] of c.notes.entries()){
        if(n.type==='chain')continue;
        let release=n.time+.049;
        if(n.type==='hold')release=n.time+n.duration+.018;
        if(n.type==='slide'){
            for(let j=i+1;j<c.notes.length;j++){
                const m=c.notes[j];if(m.lane!==n.lane)continue;
                if(m.type!=='chain')break;
                release=m.time+(m.duration||.3)+.011;
            }
        }
        events.push({at:n.time+(jitter()-.5)*.032,press:true,lane:n.lane});
        events.push({at:release,press:false,lane:n.lane});
    }
    events.sort((a,b)=>a.at-b.at);
    let frame=0;
    for(const {at,press,lane} of events){
        while(frame/hz<at)engine.update(frame++/hz);
        if(!press){
            assert.ok(held.delete(lane));
            engine.release(lane,at);
            continue;
        }
        assert.ok(!held.has(lane));
        if(device==='thumbs'){
            const hand=lane<3;
            assert.ok(![...held].some(l=>hand===(l<3)));
            assert.ok(!lastPress.has(hand)||at-lastPress.get(hand)>=.108);
            lastPress.set(hand,at);
        }
        held.add(lane);
        if(device==='pad')assert.ok([...held].filter(l=>l<4).length<=2);
        if(device==='keyboard')assert.ok(held.size<=3);
        engine.press(lane,at);
    }
    const result=engine.finish();
    assert.equal(result.counts.COOL,c.notes.length);
    assert.equal(held.size,0);
    return result.counts.COOL;
}

function checkLevel(c,device){
    const h=P.audit(c.notes);
    const gaps=c.notes.slice(1).map((n,i)=>n.time-c.notes[i].time).filter(v=>v>1e-6);
    const stats=C.chartStats(c);
    const data={level:c.difficulty,notes:c.notes.length,peak:stats.peakNps,shortestMs:Math.round(Math.min(...gaps)*1000),
        chords:stats.chords,holds:stats.holds,arrows:h.arrows,links:h.links,
        hands:h.thumb,pad:h.pad,keyboard:h.keyboard,held:h.overlaps,quick:h.rapid,travel:h.travel,
        closeFlights:h.crossings,closeTargets:h.obscured,shortRead:h.shortRead};
    if(device==='original')return data;
    assert.equal(h[device==='thumbs'?'thumb':device],0);
    if(device==='thumbs')assert.equal(h.travel,0);
    assert.ok(!h.overlaps&&!h.rapid&&!h.obscured&&!h.shortRead&&!h.crossings,
        device+' '+c.title+' '+c.difficulty+' '+JSON.stringify(data));
    data.cool=cadences.map(hz=>simulate(c,device,hz));
    return data;
}

function examine(track){
    const folder=process.env.PULSE_MUSIC_SET;
    const wave=folder?fs.readFileSync(path.join(folder,track.id+'.wav')):Suite.render(track).wave;
    const stream=execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-i','pipe:0',
        '-ar','22050','-ac','2','-f','f32le','pipe:1'],{input:wave,maxBuffer:40e6});
    const left=new Float32Array(stream.length/8),right=new Float32Array(stream.length/8);
    for(let i=0;i<left.length;i++){left[i]=stream.readFloatLE(i*8);right[i]=stream.readFloatLE(i*8+4);}
    const analysis=C.analyzeMusicPCM([left,right],22050);
    const song={id:track.id,sha256:Suite.hash(wave)};
    if(O.album.includes(track)){
        const arranged=A.arrange(O.compose(track.id));
        song.arranged=arranged.map(c=>checkLevel(c,'thumbs'));
    }
    for(const device of ['original',...profiles]){
        const family=C.generateChartFamily(analysis,{device,seed:39,title:track.title});
        assert.ok(family.report.ok&&family.report.sharedAnchors);
        for(let i=1;i<5;i++){
            const lower=family.charts[i-1],higher=family.charts[i];
            assert.ok(higher.notes.length>lower.notes.length);
            const lookup=new Map(higher.notes.map(n=>[n.id,n]));
            for(const n of lower.notes)assert.deepEqual({...lookup.get(n.id),approach:n.approach},n);
        }
        song[device]=family.charts.map(c=>checkLevel(c,device));
    }
    console.log(track.id,profiles.map(name=>name+' '+song[name].map(r=>r.notes).join('/')).join(' · '));
    return song;
}
const sources=Object.fromEntries(['src/core.js','src/pattern-controls.js','src/automap-core.js','src/album-charts.js',
    'tests/control_matrix.cjs'].map(file=>[file,sourceHash(file)]));
const report={sources,engine:process.version,seed:39,profiles,cadences,judgment:'precision',
    jitterMs:16,tracks:Suite.items.map(examine)};
const charts=report.tracks.flatMap(t=>profiles.flatMap(name=>t[name]).concat(t.arranged||[]));
report.summary={charts:charts.length,plays:charts.length*cadences.length,
    notes:charts.reduce((sum,c)=>sum+c.notes,0),cool:charts.reduce((sum,c)=>sum+c.cool.reduce((s,n)=>s+n,0),0)};
console.log(report.summary);
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'control-matrix.json'),JSON.stringify(report,null,2)+'\n');
