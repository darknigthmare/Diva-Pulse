/* Visual articulation for isolated speech, no transcription. The calibrated
   word-free model is only used for local voice guides. Numerical features and
   the 10 ms frame convention are shared with tools/voice_lab/model.py. */
(function(root, factory) {
    'use strict';
    const weights = root.PulseVoiceWeights ||
        (typeof require === 'function' ? require('./voice-weights.js') : null);
    const api = factory(weights);
    root.PulseSpeech = api;
    if (typeof module !== 'undefined') module.exports = api;
})(globalThis, function speech(weights) {
    'use strict';
    const WIDTH = 26, BANDS = 24, STEP = 80, SIZE = 256;
    // Visual priorities for silence, five vowels, five consonants and
    // other sounds. Favor short closures over an uncertain rounded vowel.
    const priorities = [1,1.35,1,1,.8,.55,2,1.15,1,1,1,1];
    const clip = (n,lo,hi) => Math.max(lo,Math.min(hi,n));
    const reverse = new Uint8Array(SIZE);
    const cosine = new Float64Array(128), sine = new Float64Array(128);
    const window = new Float64Array(SIZE);
    for (let i=0; i<SIZE; i++) {
        reverse[i] = (reverse[i>>1]>>1)|((i&1)<<7);
        window[i] = .54-.46*Math.cos(2*Math.PI*i/(SIZE-1));
        if (i<128) {
            cosine[i] = Math.cos(2*Math.PI*i/SIZE);
            sine[i] = -Math.sin(2*Math.PI*i/SIZE);
        }
    }
    const filters = Array.from({length:BANDS}, (_,j) => {
        const edge = k => 760*(4575/760)**(k/(BANDS+1))-700;
        const a=edge(j), b=edge(j+1), c=edge(j+2);
        const first=Math.ceil(a*SIZE/8000), last=Math.floor(c*SIZE/8000);
        const coeff=new Float64Array(last-first+1);
        let sum=0;
        for (let i=first; i<=last; i++) {
            const hz=i*8000/SIZE;
            sum+=coeff[i-first]=Math.max(0,Math.min((hz-a)/(b-a),(c-hz)/(c-b)));
        }
        for (let i=0; i<coeff.length; i++) coeff[i]/=sum;
        return {first,coeff};
    });

    // In-place radix-2 FFT. The window is already in bit-reversed order.
    function transform(real, imag) {
        for (let span=2; span<=SIZE; span*=2) {
            const half=span/2, step=SIZE/span;
            for (let start=0; start<SIZE; start+=span) {
                for (let j=0; j<half; j++) {
                    const i=start+j, k=i+half, t=j*step;
                    const x=real[k]*cosine[t]-imag[k]*sine[t];
                    const y=real[k]*sine[t]+imag[k]*cosine[t];
                    real[k]=real[i]-x;
                    imag[k]=imag[i]-y;
                    real[i]+=x;
                    imag[i]+=y;
                }
            }
        }
    }

    // Require periodic energy somewhere in a proposed vowel. This gate
    // uses a pre-emphasized signal so rumble and broadband noise
    // cannot open the mouth or provide anchors for nearby consonants.
    function periodic(x) {
        for (let lag=16; lag<=124; lag++) {
            let match=0, energy=0;
            for (let i=lag; i<x.length; i++) {
                const a=x[i], b=x[i-lag];
                match+=a*b;
                energy+=a*a+b*b;
            }
            if (energy>0 && 2*match>.39*energy) return true;
        }
        return false;
    }

    function features(pcm) {
        const count=Math.floor(pcm.length/STEP);
        const real=new Float64Array(SIZE), imag=new Float64Array(SIZE), power=new Float64Array(129);
        const rms=new Float64Array(count), level=new Float32Array(count);
        const voiced=new Uint8Array(count), signal=new Float64Array(SIZE);
        const raw=new Float64Array(count*WIDTH), tonal=new Uint8Array(count);
        for (let j=0; j<count; j++) {
            const t=j*STEP-88, pos=j*WIDTH;
            let previous=pcm[t-1]||0, sum=0, energy=0, zero=0;
            imag.fill(0);
            for (let i=0; i<SIZE; i++) {
                const x=pcm[t+i]||0, square=x*x;
                if (i && x*previous<0) zero++;
                if (i>=88 && i<168) energy+=square;
                sum+=square;
                signal[i]=x-.96*previous;
                real[reverse[i]]=(x-.93*previous)*window[i];
                previous=x;
            }
            level[j]=Math.sqrt(energy/STEP);
            rms[j]=Math.sqrt(sum/SIZE);
            raw[pos+BANDS+1]=zero/255;
            transform(real,imag);
            let peak=0,total=0;
            for (let i=0; i<=128; i++) {
                total+=power[i]=real[i]**2+imag[i]**2;
                if (power[i]>power[peak]) peak=i;
            }
            // Reject isolated sinusoids and low-frequency mains hum.
            let narrow=0, rumble=0;
            for (let i=0; i<=7; i++) rumble+=power[i];
            for (let i=Math.max(0,peak-2); i<=Math.min(128,peak+2); i++) narrow+=power[i];
            tonal[j]=narrow>.985*total || rumble>.98*total;
            if (rms[j]>.002&&!tonal[j]) voiced[j]=periodic(signal);
            let avg=0;
            for (let i=0; i<BANDS; i++) {
                const {first,coeff}=filters[i];
                let v=0;
                for (let k=0; k<coeff.length; k++) v+=power[first+k]*coeff[k];
                avg+=raw[pos+i]=Math.log(1e-10+v);
            }
            for (let i=0; i<BANDS; i++) raw[pos+i]-=avg/BANDS;
        }
        // A constant test tone can have several peaks. Look for an
        // unchanged spectral envelope over half a second on the speech path.
        for (let start=1,j=2; j<=count; j++) {
            let delta=0;
            if (j<count) {
                for (let i=0; i<BANDS; i++) delta+=Math.abs(raw[j*WIDTH+i]-raw[(j-1)*WIDTH+i]);
            }
            if (j<count && delta<BANDS*.24 && Math.abs(rms[j]-rms[j-1])<=rms[j]*.02) continue;
            if (j-start>=50) tonal.fill(1,start,j);
            start=j;
        }
        const ref=Math.max(.001,rms.slice().sort()[Math.floor(.95*(count-1))]);
        const center=new Float64Array(BANDS);
        let active=0;
        for (let j=0; j<count; j++) {
            raw[j*WIDTH+BANDS]=Math.max(-6,Math.log((rms[j]+1e-6)/ref));
            if (rms[j]<=Math.max(.001,ref*.06)) continue;
            active++;
            for (let k=0; k<BANDS; k++) center[k]+=raw[j*WIDTH+k];
        }
        if (active) {
            for (let j=0; j<count; j++) {
                for (let k=0; k<BANDS; k++) raw[j*WIDTH+k]-=.6*center[k]/active;
            }
        }
        return {raw:Float32Array.from(raw), count, ref, rms, level, tonal, voiced};
    }

    function bytes(s) { return Uint8Array.from(atob(s),x=>x.charCodeAt(0)); }
    function floats(s) {
        const data = new DataView(bytes(s).buffer);
        return Float32Array.from({length:data.byteLength/4},(_,i)=>data.getFloat32(i*4,true));
    }

    let network;
    function decode() {
        function unpack(layer) {
            const {outputs}=layer, scale=floats(layer.scale), bias=floats(layer.bias);
            const q=new Int8Array(bytes(layer.weights).buffer);
            const inputs=q.length/outputs;
            const matrix=Float32Array.from(q,(v,i)=>v*scale[Math.floor(i/inputs)]);
            return {matrix,bias,inputs,outputs};
        }
        const models=weights.models.map(({layers,offsets})=>{
            const decoded=layers.map(unpack);
            let width=offsets.length*WIDTH;
            for (const layer of decoded) {
                if (width!==layer.inputs) throw Error('Coefficients de parole incompatibles.');
                width=layer.outputs;
            }
            if (width!==weights.labels.length) throw Error('Formes de parole incompatibles.');
            return {layers:decoded,offsets};
        });
        return {models,mean:floats(weights.mean),scale:floats(weights.scale)};
    }

    function accumulate(raw,count,{layers,offsets},scores) {
        const labels=weights.labels.length;
        const x=new Float32Array(WIDTH*offsets.length);
        const work=layers.map(layer=>new Float32Array(layer.outputs));
        for (let i=0; i<count; i++) {
            let at=0;
            for (const delta of offsets) {
                const start=clip(i+delta,0,count-1)*WIDTH;
                for (let j=0; j<WIDTH; j++) x[at++]=raw[start+j];
            }
            let input=x;
            for (let l=0; l<layers.length; l++) {
                const {matrix,bias,inputs,outputs}=layers[l], out=work[l];
                let k=0;
                for (let j=0; j<outputs; j++) {
                    let sum=bias[j];
                    for (let u=0; u<inputs; u++) sum+=matrix[k++]*input[u];
                    out[j]=l===layers.length-1 ? sum : Math.max(0,sum);
                }
                input=out;
            }
            let top=-Infinity,total=0;
            for (let j=0; j<labels; j++) top=Math.max(top,input[j]);
            for (let j=0; j<labels; j++) total+=input[j]=Math.exp(input[j]-top);
            for (let j=0; j<labels; j++) scores[i*labels+j]+=input[j]/total;
        }
    }

    function infer(raw,count) {
        const {models,mean,scale}=network||=decode();
        const scores=new Float32Array(count*weights.labels.length);
        for (let i=0; i<raw.length; i++) raw[i]=(raw[i]-mean[i%WIDTH])*scale[i%WIDTH];
        for (const model of models) accumulate(raw,count,model,scores);
        for (let i=0; i<scores.length; i++) scores[i]/=models.length;
        return scores;
    }

    function segments(data,scores) {
        const {count,ref,level,tonal,voiced}=data, num=weights.labels.length;
        const tags=new Uint8Array(count), energy=new Float32Array(count);
        const threshold=Math.max(.002,ref*.045);
        const normalized=new Float32Array(scores.length);
        for (let i=0; i<scores.length; i+=num) {
            let sum=0;
            for (let j=0; j<num; j++) sum+=normalized[i+j]=scores[i+j]*priorities[j];
            for (let j=0; j<num; j++) normalized[i+j]/=sum;
        }
        for (let i=0; i<count; i++) {
            if (level[i]<threshold||tonal[i]) continue;
            let best=0, probability=0;
            for (let j=0; j<num; j++) {
                let v=0;
                for (let k=-2; k<=2; k++) {
                    if (i+k>=0&&i+k<count) v+=(3-Math.abs(k))*normalized[(i+k)*num+j];
                }
                if (v>probability) { best=j; probability=v; }
            }
            // Keep the leading edge of weak closures but avoid opening
            // on the noise floor ahead of a voiced syllable.
            if (best<=5 && level[i]<ref*.08) continue;
            if (best>=1&&best<=10&&probability>=9*(best<=5?.29:.35)) {
                tags[i]=best;
                energy[i]=level[i];
            }
        }

        // Join a single low-confidence frame inside the same articulation.
        for (let i=1;i<count-1;i++) {
            if (!tags[i]&&tags[i-1]===tags[i+1]&&level[i]>=threshold&&!tonal[i]) tags[i]=tags[i-1];
        }
        const output=[];
        for (let i=0; i<count && output.length<10000;) {
            const value=tags[i];
            if (!value) { i++;continue; }
            let end=i,power=0,active=0;
            while (end<count&&tags[end]===value) power+=energy[end++];
            for (let j=Math.max(0,i-2); j<Math.min(end+2,count); j++) if (level[j]>=threshold) active++;
            if (end-i>=3 && active>=5 && (value>5||voiced.subarray(i,end).includes(1))) {
                // The filter uses the unadjusted mean support. Its flag
                // belongs to the suggestion only and is never exported.
                let support=0;
                for (let k=i; k<end; k++) support+=scores[k*num+value];
                output.push({from:i/100,to:end/100,vowel:weights.labels[value],
                    clear:support/(end-i)>=.7,
                    weight:Math.round(100*Math.min(1,.35+.65*power/(end-i)/ref))/100});
            }
            i=end;
        }
        // Unvoiced gestures are useful next to a vowel. Ignore isolated noise.
        let last=-Infinity, next=0;
        const vowels=output.filter(x=>x.vowel.length===1 && 'AEIOU'.includes(x.vowel));
        return output.filter(x=>{
            while (next<vowels.length && vowels[next].to<=x.from) last=vowels[next++].to;
            return x.from-last<=.16 || (next<vowels.length && vowels[next].from-x.to<=.16);
        });
    }

    function analyze(pcm) {
        if (!weights || pcm.length<400) return [];
        const data=features(pcm);
        if (data.ref<=.001) return [];
        return segments(data,infer(data.raw,data.count));
    }

    function workerSource() { return '('+speech.toString()+')('+JSON.stringify(weights)+')'; }
    return {analyze,workerSource,features,infer,segments};
});
