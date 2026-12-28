/* Optional, offline MAP-01 stress. Add five annotated spoken passages to
 * each local PCM score. Do not fetch or distribute the source recordings. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const C=require('../src/automap-core.js');
const anchors=require('../docs/validation/voix.json');
const {items,hash}=require('../tools/music-set.cjs');
const music=process.env.PULSE_MUSIC_SET,voice=process.env.PULSE_SPEECH_CORPUS;
if(!music||!voice)throw Error('Provide PULSE_MUSIC_SET and PULSE_SPEECH_CORPUS');
const out=process.env.PULSE_QA_DIR||path.join(__dirname,'../qa/v37/project');
const rate=22050;
function decode(file,signature){
    assert.equal(hash(fs.readFileSync(file)),signature,'The audio does not match the annotation');
    const data=execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-i',file,
        '-ac','1','-ar',String(rate),'-f','f32le','pipe:1'],{maxBuffer:24e6});
    return new Float32Array(data.buffer,data.byteOffset,data.length/4);
}
const speech=anchors.clips.map(clip=>{
    const id=clip.name.match(/-(\d+)\.wav$/)[1];
    const samples=decode(path.join(voice,id+'.wav'),clip.sha256);
    return {id,samples};
});
function rms(data){
    return Math.sqrt(data.reduce((s,n)=>s+n*n,0)/data.length);
}
function examine(id){
    const labels=JSON.parse(fs.readFileSync(path.join(music,id+'.marks.json')));
    const instrumental=decode(path.join(music,id+'.wav'),labels.sha256);
    const mix=instrumental.slice();
    const positions=speech.map(({id,samples},i)=>{
        const start=Math.round((.09+.18*i)*mix.length);
        const end=start+samples.length;
        assert.ok(end<mix.length);
        const db=[-10,-6,-3,-9,-5][i];
        const gain=rms(instrumental.subarray(start,end))/rms(samples)*Math.pow(10,db/20);
        for(let j=0;j<samples.length;j++)mix[j+start]+=gain*samples[j];
        return {id,start,end,db};
    });
    const align=mix.reduce((v,n)=>Math.max(v,Math.abs(n)),1);
    for(let i=0;i<mix.length;i++)mix[i]/=align;
    const analysis=C.analyzeMusicPCM(mix,rate),grid=C.estimateTempoMap(analysis);
    const first=Math.round(C.beatAtTime(grid,labels.beats[0],analysis.phase));
    const gaps=labels.beats.map((time,i)=>Math.abs(time-C.timeAtBeat(grid,first+i,analysis.phase))*1000);
    const sorted=gaps.slice().sort((a,b)=>a-b);
    const within40=gaps.filter(n=>n<=40).length;
    const active=gaps.filter((_,k)=>positions.some(p=>labels.beats[k]*rate>=p.start&&labels.beats[k]*rate<p.end));
    const family=C.generateChartFamily(analysis,{seed:39,title:labels.title});
    const result={id,source:labels.sha256,positions,peakReduction:align,bpm:analysis.bpm,first:labels.bpm,
        segments:grid.length,confidence:analysis.confidence,total:gaps.length,within40,
        underVoice:active.length,within40UnderVoice:active.filter(n=>n<=40).length,
        p95Ms:+sorted[Math.ceil(.95*sorted.length)-1].toFixed(2),maxMs:+sorted.at(-1).toFixed(2),
        shared:family.report.sharedAnchors,ok:family.report.ok,
        warnings:analysis.warnings};
    console.log(id,analysis.bpm,within40+'/'+gaps.length,'voice',result.within40UnderVoice+'/'+active.length,
        result.p95Ms,result.segments);
    return result;
}
const tracks=items.map(t=>examine(t.id));
const scripts=['src/automap-core.js','tests/spoken_mix.cjs'];
const sources=Object.fromEntries(scripts.map(file=>[file,hash(fs.readFileSync(path.join(__dirname,'..',file)))]));
const report={speech:'voix.json',rate,sources,method:'Positions in mono samples. Speech gain relative to local music RMS, in dB.',tracks};
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'spoken-mix.json'),JSON.stringify(report,null,2)+'\n');
assert.ok(tracks.every(t=>t.shared&&t.ok&&t.within40>=.95*t.total&&t.within40UnderVoice>=.95*t.underVoice));
