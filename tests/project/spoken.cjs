/* No external recording. Compare the game and its self-contained worker
   with a synthetic articulation exercise, not a speech accuracy benchmark. */
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const F=require('../../src/face-core.js');

function exercise(rate){
    const pairs=[[750,1375],[500,2000],[250,2375],[500,1000],[250,750]];
    const data=new Float32Array(Math.round(rate*.4*pairs.length));
    for(const [i,[low,high]] of pairs.entries()){
        for(let j=0;j<.3*rate;j++){
            const t=2*Math.PI*j/rate;
            data[Math.round(.4*i*rate)+j]=.03*Math.sin(125*t)+.21*Math.sin(low*t)+.14*Math.sin(high*t);
        }
    }
    return data;
}

test('Mix and guide keep the same envelope. Two independent suggestion sets exist only on request',()=>{
    for(const rate of [8000,16000,44100,48000]){
        const x=exercise(rate),copy=x.slice(),inverse=Float32Array.from(x,v=>-v);
        const mix=F.analyze([x],rate);
        assert.equal(mix.speech,undefined);
        const guide=F.analyze([x,inverse],rate,true);
        assert.deepEqual(guide.envelope,mix.envelope);
        assert.deepEqual(guide.speech,F.analyze([x],rate,true).speech);
        assert.deepEqual(x,copy);
        assert.deepEqual(guide.candidates.map(c=>c.vowel),Array.from('AEIOU'));
        assert.ok(guide.speech.length>0);
        const track=F.validate({mode:'viseme',duration:guide.envelope.duration,visemes:guide.speech});
        assert.deepEqual(track.visemes,guide.speech.map(({clear,...cue})=>cue));
        assert.ok(guide.speech.every(c=>typeof c.clear==='boolean'));
        for(const c of guide.speech){
            assert.ok(c.weight>0&&c.weight<=1&&c.to-c.from>.02999);
            assert.ok(F.visemeAt(track,(c.from+c.to)/2).weights[c.vowel]>0);
        }
    }
});

test('The generated worker needs no module loader or network and agrees with direct analysis',()=>{
    const x=exercise(16000);
    let response;
    const sandbox=vm.createContext({Float32Array,atob,postMessage:x=>{response=x;}});
    vm.runInContext(F.workerSource(),sandbox);
    sandbox.onmessage({data:{channels:[x],sampleRate:16000,voiceGuide:true}});
    assert.equal(response.ok,true,response.error);
    assert.deepEqual(JSON.parse(JSON.stringify(response.result)),F.analyze([x],16000,true));
    sandbox.onmessage({data:{channels:[new Float32Array([NaN])],sampleRate:8000,voiceGuide:true}});
    assert.equal(response.ok,false);
});

test('No isolated gesture for silence, DC, a short impulse or an isolated sinusoid',()=>{
    const n=16000;
    for(const x of [new Float32Array(n),new Float32Array(n).fill(.25),
          Float32Array.from({length:n},(_,i)=>i===1013?.9:0),
          Float32Array.from({length:n},(_,i)=>.3*Math.sin(i*Math.PI/16))]){
        assert.deepEqual(F.analyze([x],8000,true).speech,[]);
    }
});

test('Switching estimators cannot split an authored interval or retain a cue past the end',()=>{
    const {speech}=F.analyze([exercise(16000)],16000,true);
    const c=speech[0], end=c.to+.001;
    const manual={from:c.from+.005,to:c.to-.005,vowel:'MBP',weight:1};
    const plan=F.validate({mode:'viseme',duration:end,visemes:[manual]});
    const snapshot=structuredClone(plan);
    assert.deepEqual(F.availableCues(plan,speech),[]);
    assert.deepEqual(plan,snapshot);
});

test('The speech guide rejects noise, interference, a sweep and stationary hum',()=>{
    for(const kind of ['white','burst','brown','chirp','single','pairs','hum']){
        let seed=7777,brown=0;
        const x=Float32Array.from({length:32000},(_,i)=>{
            const t=i/8000,a=2*Math.PI*t;
            seed=(seed*16807)%2147483647;
            const noise=(seed/2147483647-.5)*.1;
            brown=(brown+noise)*.97;
            if(kind==='white')return noise;
            if(kind==='burst')return i%1600<800?noise:0;
            if(kind==='brown')return brown;
            if(kind==='chirp')return .4*Math.sin(a*(300+130*t));
            if(kind==='single')return .4*Math.sin(a*270);
            if(kind==='pairs')return .3*Math.sin(a*800)+.21*Math.sin(a*1100);
            return .14*Math.sin(a*50)+.3*Math.sin(a*100)+.45*Math.sin(a*150);
        });
        assert.deepEqual(F.analyze([x],8000,true).speech,[],kind);
    }
});

test('The offline coefficients match the measured speech engine and reports retain every annotated phone',()=>{
    const report=require('../../docs/validation/parole.json');
    const {createHash}=require('node:crypto'),{readFileSync}=require('node:fs');
    for(const name of ['voice-weights.js','spoken-shapes.js','face-core.js']){
        const raw=readFileSync(require.resolve('../../src/'+name));
        assert.equal(createHash('sha256').update(raw).digest('hex'),report.sources[name]);
    }
    const test=report.results.find(r=>r.split==='test');
    assert.equal(test.speakers,10);
    assert.equal(test.recordings+test.exclusions,130);
    for(const sample of report.results){
        for(const scan of [sample.sustained,sample.speech,sample.filtered]){
            const counts=Object.values(scan.distribution).flatMap(v=>Object.values(v));
            assert.equal(counts.reduce((sum,n)=>sum+n,0),scan.phonemes);
            assert.equal(scan.vowels.expected,sample.sustained.vowels.expected);
            assert.equal(scan.consonants.expected,sample.sustained.consonants.expected);
            for(const tally of [scan.vowels,scan.consonants,scan.closures]){
                assert.ok(tally.exact<=tally.proposed&&tally.proposed<=tally.expected);
            }
        }
        assert.ok(sample.speech.vowels.exact>sample.sustained.vowels.exact);
        assert.ok(sample.filtered.vowels.proposed<sample.speech.vowels.proposed);
    }
});
