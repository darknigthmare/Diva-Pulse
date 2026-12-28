/* MAP-01,02,03,05,06. Independent decoding of the local authorized set.
 * Write the per-track results first, so a failed threshold is reproducible. */
'use strict';
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const C=require('../src/automap-core.js');
const M=require('../src/audio-match.js');
const Suite=require('../tools/music-set.cjs');
const O=require('../src/original-score.js');
const S=require('../src/album-synth.js');

const out=process.env.PULSE_QA_DIR||path.join(__dirname,'../qa/v37/project');
const supplied=process.env.PULSE_MUSIC_SET;
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pulse-music-'));
const scripts=['src/automap-core.js','src/audio-match.js','src/album-synth.js','src/original-score.js',
    'src/core.js','tools/music-set.cjs','tests/music_corpus.cjs'];
const sources=Object.fromEntries(scripts.map(file=>
    [file,Suite.hash(fs.readFileSync(path.join(__dirname,'..',file)))]));
const round=(v,n=4)=>Number(v.toFixed(n));
const samples=[],tracks=[],parts=new Map();
const ff=(args)=>execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-threads','1',...args],{maxBuffer:48*1024*1024});
function decode(file,rate,filter='anull'){
    const raw=ff(['-i',file,'-af',filter,'-ar',String(rate),'-ac','2','-f','f32le','pipe:1']);
    const frames=raw.length/8, l=new Float32Array(frames),r=new Float32Array(frames);
    for(let i=0;i<frames;i++){l[i]=raw.readFloatLE(i*8);r[i]=raw.readFloatLE(i*8+4);}
    return [l,r];
}
function source(track){
    const base=path.join(supplied||dir,track.id);
    let annotations;
    if(supplied){
        annotations=JSON.parse(fs.readFileSync(base+'.marks.json'));
        assert.equal(annotations.sha256,Suite.hash(fs.readFileSync(base+'.wav')));
    }else{
        const data=Suite.render(track);
        fs.writeFileSync(base+'.wav',data.wave);
        annotations=data.annotations;
    }
    return {file:base+'.wav',annotations};
}
function distribution(values){
    const v=values.map(ms=>Math.abs(ms)).sort((a,b)=>a-b);
    const q=n=>round(v[Math.ceil(n*v.length)-1],2);
    return {count:v.length,p50Ms:q(.5),p95Ms:q(.95),maxMs:q(1),within40Ms:v.filter(x=>x<=40).length};
}
function analyze({file,annotations:marks}){
    const audio=decode(file,22050);
    const a=C.analyzeMusicPCM(audio,22050);
    const map=C.estimateTempoMap(a);
    const detected=marks.beats.map(t=>Math.round(C.beatAtTime(map,t,a.phase)));
    const residuals=marks.beats.map((t,i)=>(t-C.timeAtBeat(map,detected[i],a.phase))*1000);
    const jumps=detected.filter((b,i)=>i>0&&b!==detected[i-1]+1).length;
    const matched=new Set(),offsets=[];
    // One prediction cannot explain two different attacks.
    for(const attack of marks.attacks){
        let near=-1,gap=.045;
        for(const [index,o] of a.onsets.entries()){
            const dt=Math.abs(o.time-attack.time);
            if(!matched.has(index)&&dt<=gap){near=index;gap=dt;}
        }
        if(near>=0){matched.add(near);offsets.push(gap*1000);}
    }
    const family=C.generateChartFamily(a,{seed:39,title:marks.title});
    const rests=family.charts.reduce((sum,c)=>sum+c.notes.filter(n=>
        marks.rests.some(r=>n.time>=r.from+.04&&n.time<r.to-.04)).length,0);
    const report={
        title:marks.title,id:marks.id,sha256:marks.sha256,firstTempo:marks.bpm,firstEstimate:a.bpm,
        method:a.tempoMethod,segments:map.length,tempoChanges:a.variableTempo,swing:a.swing,
        expressive:a.expressive,ambiguous:a.octaveAmbiguous,confidence:a.confidence,
        timing:{...distribution(residuals),repeatedOrSkippedBeats:jumps},
        onsets:{expected:marks.attacks.length,detected:a.onsets.length,precision:round(offsets.length/a.onsets.length),
                recall:round(offsets.length/marks.attacks.length),...distribution(offsets)},
        family:{ok:family.report.ok,shared:family.report.sharedAnchors,rests,
                notes:family.report.rows.map(r=>r.notes)}
    };
    console.log(report.id,report.firstEstimate,report.timing,report.family);
    tracks.push(report);
}
const formats=[
    ['mp3-128','.mp3',['-c:a','libmp3lame','-b:a','128k','-ar','44100'],0],
    ['mp3-mono','.mp3',['-c:a','libmp3lame','-b:a','64k','-ac','1','-ar','32000'],0],
    ['opus','.opus',['-c:a','libopus','-b:a','96k'],0],
    ['aac','.m4a',['-c:a','aac','-b:a','128k','-ar','48000'],0],
    ['flac','.flac',['-ar','44100'],0],
    ['gain','.wav',['-af','volume=-13dB'],0],
    ['delay-137','.wav',['-af','adelay=137:all=1'],.137],
    ['trim-251','.wav',['-af','atrim=start=0.251,asetpts=PTS-STARTPTS'],-.251],
    ['delay-opus','.opus',['-af','volume=-8dB,adelay=681:all=1,apad=pad_dur=0.36','-c:a','libopus','-b:a','96k'],.681],
    ['pad-aac','.m4a',['-af','adelay=920:all=1,apad=pad_dur=0.42','-c:a','aac','-ar','48000','-b:a','112k'],.92],
    ['faster','.wav',['-af','atempo=1.014'],null],
    ['slower','.wav',['-af','atempo=0.988'],null],
    ['delay-mp3','.mp3',['-af','adelay=1145:all=1','-c:a','libmp3lame','-b:a','96k'],1.145],
    ['trim-opus','.opus',['-af','atrim=start=0.427,asetpts=PTS-STARTPTS,volume=-3dB','-c:a','libopus','-b:a','80k'],-.427],
    ['drift','.wav',['-af','atempo=1.003'],null],
    ['pitch-down','.wav',['-af','aresample=44100,asetrate=39289,aresample=44100,atempo=1.12246'],null],
    ['pitch','.wav',['-af','aresample=44100,asetrate=46722,aresample=44100,atempo=0.94387'],null]
];

function probe(id,variant,expected,src,dst){
    const fit=M.compare(src,dst);
    const row={id,variant,positive:expected!==null,score:round(fit.score),rhythm:round(fit.rhythm||0),
        shape:round(fit.shape||0),fine:fit.timing?.rhythm,melody:fit.melody,accepted:fit.candidate,expected,offset:fit.offset,markers:fit.timing?.markers.length||0,
        spread:fit.timing?.spread??null,drift:fit.timing?.drift??null};
    assert.equal(fit.identityVerified,false);
    if(row.positive!==fit.candidate||row.positive&&Math.abs(expected-fit.offset)>.01)
        console.log('Inspect',JSON.stringify(row));
    samples.push(row);
}
function cases(track,file){
    const pcm=decode(file,M.RATE);
    const src=M.analyze(pcm);
    const slice=pcm.map(ch=>ch.slice(3*M.RATE,33*M.RATE));
    parts.set(track.id,M.analyze(slice));
    for(const [name,extension,settings,expected] of formats){
        const copy=path.join(dir,track.id+'-'+name+extension);
        ff(['-i',file,...settings,copy]);
        probe(track.id,name,expected,src,M.analyze(decode(copy,M.RATE)));
    }
    if(!O.album.includes(track))return;
    const score=O.compose(track.id);
    const lead=new Set(['vowel','glass','reed','lead','vibes']);
    for(const variant of ['melody','bridge']){
        // Same singer, drums, bass, arrangement and duration. Alter exclusively
        // the tune, once throughout and once in a single interior section.
        const events=score.events.map(e=>lead.has(e.part)&&(variant==='melody'||e.bar>=12&&e.bar<16)?
            {...e,key:e.key+(e.bar%2?-4:3)}:e);
        assert.ok(events.some((e,i)=>e.key!==score.events[i].key),'At least one pitch must differ');
        const copy=path.join(dir,track.id+'-'+variant+'.wav');
        fs.writeFileSync(copy,Buffer.from(S.wave(S.render({...score,events}))));
        probe(track.id,variant,null,src,M.analyze(decode(copy,M.RATE)));
    }
}
function curve(cut){
    const pos=samples.filter(r=>r.positive).length,neg=samples.length-pos;
    const chosen=samples.filter(r=>cut===null?r.accepted:r.score>=cut);
    const tp=chosen.filter(r=>r.positive).length,fp=chosen.length-tp;
    return {criterion:cut??'production',tp,fp,fn:pos-tp,tn:neg-fp,
            precision:chosen.length?round(tp/chosen.length):null,recall:round(tp/pos)};
}
function main(){
    for(const t of Suite.items){
        const data=source(t);
        analyze(data);
        cases(t,data.file);
    }
    for(const [a,source] of parts)for(const [b,target] of parts){
        if(a!==b)probe(a,'30s-'+b,null,source,target);
    }
    const pr=[.6,.7,.8,.85,.9,.925,.95,.975,.99,.995,null].map(curve);
    const offsets=samples.filter(r=>r.positive&&r.accepted).map(r=>1000*(r.offset-r.expected));
    const summary={node:process.version,ffmpeg:ff(['-version']).toString().split('\n')[0],
        version:1,sources,tracks,comparison:{curve:pr,offset:distribution(offsets),samples}};
    fs.mkdirSync(out,{recursive:true});
    fs.writeFileSync(path.join(out,'music-corpus.json'),JSON.stringify(summary,null,2)+'\n');
    console.log(pr.at(-1),summary.comparison.offset);
    assert.ok(tracks.every(r=>r.family.ok&&r.family.shared&&!r.family.rests));
    assert.ok(tracks.every(r=>r.timing.within40Ms>=r.timing.count*.95&&!r.timing.repeatedOrSkippedBeats));
    assert.ok(pr.at(-1).recall>=.95&&pr.at(-1).fp===0);
    assert.ok(samples.every(r=>!r.accepted||Math.abs(r.offset-r.expected)<=.01));
    assert.ok(summary.comparison.offset.p95Ms<=6);
}
try{main();}finally{fs.rmSync(dir,{recursive:true,force:true});}
