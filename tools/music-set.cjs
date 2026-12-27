/* Compile only the game's original compositions to PCM and annotated beats.
 * No recording fetched, no microphone, no automated musical ground truth. */
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const C=require('../src/automap-core.js');
const O=require('../src/original-score.js');
const S=require('../src/album-synth.js');

const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const round=v=>Math.round(v*1e6)/1e6;
const items=[...O.album,...C.DEMOS];
function original(track){
    const score=O.compose(track.id);
    // Simultaneous instruments share one onset in the scoring reference.
    const marks=new Map();
    for(const event of score.events){
        if(!marks.has(event.time))marks.set(event.time,[]);
        marks.get(event.time).push(event.part);
    }
    const mix=S.render(score);
    const annotations={
        bpm:track.bpm,meter:track.meter,first:score.measures[0].time,swing:track.swing,
        tempoMap:score.tempoMap,rests:score.rests,
        beats:score.beats.map(b=>round(b.time)),
        attacks:[...marks].map(([time,parts])=>({time:round(time),parts:[...new Set(parts)]}))
    };
    return {mix,annotations};
}
function classic(track){
    const rendered=C.synthDemo(track,22050);
    const mix={channels:[rendered.samples,rendered.samples],frames:rendered.samples.length,rate:rendered.sampleRate};
    const quarter=60/track.bpm;
    const beats=Array.from({length:track.bars*4},(_,i)=>round(2+i*quarter));
    const attacks=[];
    for(let i=0;i<beats.length;i++){
        const bar=Math.floor(i/4),part=i%4,breakBar=bar%16===15;
        const steps=track.style===2?4:2;
        for(let k=0;k<steps;k++){
            if(k>0&&(bar===0&&k!==steps/2||breakBar&&part>1))continue;
            const parts=[];
            if(!k)parts.push('bass');
            if(!breakBar&&k%(steps/2)===0)parts.push('drums');
            if(bar>0&&(!breakBar||part<=1))parts.push('lead');
            attacks.push({time:round(2+(i+k/steps)*quarter),parts});
        }
    }
    return {mix,annotations:{
        bpm:track.bpm,meter:4,first:2,swing:.5,tempoMap:[{time:0,bpm:track.bpm}],rests:[],beats,attacks
    }};
}
function render(track){
    if(!items.includes(track))throw Error('Use an existing local score');
    const {mix,annotations}=O.album.includes(track)?original(track):classic(track);
    const wave=Buffer.from(S.wave(mix));
    return {wave,annotations:{
        id:track.id,title:track.title,source:O.album.includes(track)?'src/original-score.js':'src/core.js',
        units:'seconds',rate:mix.rate,frames:mix.frames,sha256:hash(wave),...annotations
    }};
}
if(require.main===module){
    const dest=process.argv[2];
    if(!dest)throw Error('Specify a new output directory for six wave and annotation files');
    fs.mkdirSync(dest,{recursive:true});
    for(const track of items){
        const {wave,annotations}=render(track);
        const write=(ext,bytes)=>fs.writeFileSync(path.join(dest,track.id+ext),bytes,{flag:'wx'});
        write('.wav',wave);
        write('.marks.json',JSON.stringify(annotations,null,2)+'\n');
        console.log(track.id,annotations.beats.length,annotations.attacks.length,annotations.sha256);
    }
}
module.exports={hash,render,items};
