'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const C=require('../../src/automap-core.js');
const O=require('../../src/original-score.js');
const A=require('../../src/album-charts.js');
const S=require('../../src/album-synth.js');

function play(chart,judge,hz,seed){
    const engine=new C.JudgeEngine(chart,{judgmentProfile:judge});
    const random=C.rng(seed),inputs=[],linked=new Set();
    const held=new Set();
    for(const [i,n] of chart.notes.entries()){
        if(n.type==='chain'){
            assert.ok(linked.has(n.id),'Orphan link '+n.id);
            continue;
        }
        let release=n.time+.046;
        if(n.type==='hold')release=n.time+n.duration+.018;
        if(n.type==='slide'){
            const link=chart.notes.slice(i+1).find(m=>m.lane===n.lane);
            assert.equal(link?.type,'chain');
            release=link.time+link.duration+.015;
            linked.add(link.id);
        }
        inputs.push({at:n.time+(random()-.5)*.026,down:true,lane:n.lane});
        inputs.push({at:release,down:false,lane:n.lane});
    }
    inputs.sort((a,b)=>a.at-b.at);
    let frame=0,peak=0;
    for(const e of inputs){
        while(frame/hz<e.at)engine.update(frame++/hz);
        if(e.down){
            const side=e.lane<3?'L':'R';
            assert.ok(!held.has(side),chart.id+' '+e.at+' thumb conflict '+side);
            assert.ok(!engine.held.has(e.lane));
            held.add(side);
            peak=Math.max(peak,held.size);
            engine.press(e.lane,e.at);
        }else{
            engine.release(e.lane,e.at);
            held.delete(e.lane<3?'L':'R');
        }
    }
    const result=engine.finish();
    assert.equal(result.counts.COOL,chart.notes.length,chart.id+' '+JSON.stringify(result.counts));
    assert.equal(result.accuracy,100);
    assert.ok(peak<=2&&!held.size);
    return result;
}

for(const track of O.album){
    const score=O.compose(track.id),charts=A.arrange(score);
    test(track.title+' · all five levels and controls trace back to the score',()=>{
        const audit=C.measureFamily(charts,{duration:score.duration});
        assert.deepEqual(audit.errors,[]);
        assert.deepEqual(charts,A.arrange(O.compose(track.id)));
        assert.deepEqual(charts.map(c=>c.difficulty),C.DIFFICULTIES);
        let previous=[];
        for(const c of charts){
            const check=C.auditChart(c,score.duration);
            assert.deepEqual(check.issues,[]);
            assert.deepEqual(check.reach.hints,[]);
            assert.ok(c.notes.length>previous.length);
            for(const until of previous){
                const fresh=c.notes.find(v=>v.id===until.id);
                assert.deepEqual({...fresh,approach:until.approach},until);
            }
            previous=c.notes;
            for(const [i,n] of c.notes.entries()){
                assert.ok(score.events.some(e=>Math.abs(n.time-e.time)<1e-6&&e.part===n.part));
                assert.ok(score.rests.every(gap=>n.time>=gap.to-1e-6||n.time+n.duration<=gap.from+1e-6));
                for(let j=i-1;j>=0;j--){
                    const p=c.notes[j], dt=n.time-p.time;
                    if(dt>=n.approach+.18)break;
                    const d=Math.hypot(n.x-p.x,(n.y-p.y)*.5625);
                    assert.ok(d>.112,'Targets touch at 320 pixels');
                    if(j===i-1&&dt<.25)assert.ok(d<.4,'Large jump within 250 ms');
                }
            }
        }
    });
    test(track.title+' · staggered presses, exact releases and sustained arrows at three cadences',()=>{
        for(const c of charts){
            for(const profile of Object.keys(C.JUDGMENT_PROFILES)){
                const ref=play(c,profile,24,track.seed);
                for(const hz of [60,144]){
                    const result=play(c,profile,hz,track.seed);
                    assert.equal(result.score,ref.score);
                    assert.equal(result.holdBonus,ref.holdBonus);
                }
            }
        }
    });
    test(track.title+' · bounded stereo, rests and PCM file size',()=>{
        const mix=S.render(score);
        const [left,right]=mix.channels;
        let diff=0,power=0,peak=0;
        for(let i=0;i<left.length;i++){
            peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));
            diff+=Math.abs(left[i]-right[i]);
            power+=left[i]*left[i]+right[i]*right[i];
        }
        assert.ok(peak>.5&&peak<.90&&diff>left.length*.009);
        assert.ok(power/left.length>.02);
        for(const gap of score.rests)for(const ch of mix.channels){
            assert.ok(ch.subarray(Math.ceil(gap.from*mix.rate),Math.floor(gap.to*mix.rate)).every(v=>v===0));
        }
        const wav=new DataView(S.wave(mix));
        assert.equal(wav.getUint32(24,true),mix.rate);
        assert.equal(wav.getUint16(22,true),2);
        assert.equal(wav.getUint32(40,true),4*left.length);
        assert.equal(wav.byteLength,44+4*left.length);
        assert.equal(S.render(score,{preview:true}).frames,mix.rate*12);
    });
}
