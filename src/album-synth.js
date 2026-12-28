/* Self-contained stereo studio for the original scores. Render in the import
 * worker, or call the same pure functions in a command-line audio test. */
(function(root){
    'use strict';
    const TABLE=4096, sine=new Float64Array(TABLE+1);
    for(let i=0;i<=TABLE;i++)sine[i]=Math.sin(i*2*Math.PI/TABLE);
    function sin(cycles){
        const p=(cycles-Math.floor(cycles))*TABLE;
        const i=p|0;
        return sine[i]+(sine[i+1]-sine[i])*(p-i);
    }

    // A pitched source through three broad resonances. Each vowel has its
    // own harmonic balance, with no samples or recordings in the instrument.
    const vowels=[[730,1090,2440],[530,1840,2480],[330,2180,2890],[480,840,2410],[320,760,2180]];
    function formant(hz,index){
        const [a,b,c]=vowels[index];
        const peaks=[[a,125,1.08],[b,177,.68],[c,244,.34]];
        const partials=[];
        for(let i=1;i<=26&&i*hz<=6600;i++){
            const freq=i*hz;
            let gain=i===1?.36:.027/i;
            for(const [center,spread,intensity] of peaks)
                gain+=intensity*Math.exp(-.5*((freq-center)/spread)**2)/Math.sqrt(i);
            if(gain>.006)partials.push([i,gain]);
        }
        const norm=1/Math.sqrt(partials.reduce((sum,[,g])=>sum+g*g,0));
        return partials.map(([i,g])=>[i,g*norm]);
    }
    function vowel(e){
        return [0,3,1,2,0,4][(e.bar*3+Math.floor(e.tick/6))%6];
    }
    const timbre={
        // attack, release, decay rate inside the note
        kick:[.0008,.042,11], snare:[.001,.083,12], brush:[.011,.092,8],
        hat:[.001,.025,33], ride:[.002,.097,8], air:[.009,.231,2.7], rim:[.0008,.044,32],
        bass:[.004,.072,3.8], sub:[.003,.022,2.2], tines:[.003,.112,2.4],
        vibes:[.003,.19,2.92], glass:[.004,.24,2.75], pluck:[.002,.094,6.7],
        pulse:[.003,.041,7.2], lead:[.007,.048,1.65], vowel:[.019,.075,.82],
        reed:[.019,.09,.69], wash:[.125,.28,.19], bow:[.062,.193,.48]
    };
    function voice(e,start,rate,left,right,seed){
        const {part,pan,length:hold,level}=e;
        const cfg=timbre[part];
        if(!cfg)throw Error('Instrument inconnu.');
        const [attack,release,decay]=cfg;
        const sustain=part==='kick'?Math.min(.29,hold+.12):hold;
        const ampL=level*Math.sqrt((1-pan)*.5),ampR=level*Math.sqrt((1+pan)*.5);
        const num=Math.min(Math.ceil((sustain+release)*rate),left.length-start);
        const frequency=440*2**((e.key-69)/12)*(part==='vowel'?.5:1);
        const dt=1/rate, inc=frequency*dt;
        const speed=Math.exp(-decay/rate), drift=(e.key%13)*.017;
        let env=1, phase=0, lp=0, hiss=0, rand=seed|0;
        const voiced=part==='vowel'?formant(frequency,vowel(e)):null;
        const noisy=['kick','snare','brush','air','hat','ride','rim','bass','reed','vowel'].includes(part);
        for(let k=0;k<num;k++){
            const i=start+k,t=k*dt;
            const envelope=env*Math.min(1,t/attack)*Math.min(1,(sustain+release-t)/release);
            env*=speed;
            if(noisy){
                rand^=rand<<13;rand^=rand>>>17;rand^=rand<<5;
                const z=rand/2147483648;
                lp+=.38*(z-lp);
                hiss=z-lp;
            }
            const p=phase;
            phase+=inc;
            let value;
            switch(part){
                case 'kick':
                    value=sin(49*t+4.38*(1-Math.exp(-45*t)))+.24*hiss*Math.exp(-310*t);
                    break;
                case 'snare':
                    value=.78*hiss+.27*lp+.58*sin(175*t+.75*(1-Math.exp(-60*t)))*env+.18*sin(336*t);
                    break;
                case 'brush':
                    value=.95*hiss+.44*lp+.18*sin(192*t)*env;
                    break;
                case 'hat': case 'ride': case 'air':
                    value=.82*hiss+.16*sin(3752*t+.45*sin(6231*t))+.20*sin(7269*t+.9*sin(2322*t));
                    if(part==='ride')value+=.26*sin(2573*t);
                    break;
                case 'rim':
                    value=.42*hiss+.72*sin(1025*t)+.18*sin(2142*t);
                    break;
                case 'bass':
                    value=sin(p)+.41*sin(p*2.002)*env+.22*sin(p*3.007)*env+
                        .09*sin(p*4.014)*env+.17*lp*Math.exp(-81*t);
                    break;
                case 'sub':
                    value=sin(p)+.34*sin(p*2)+.18*sin(p*3)+.089*sin(p*4)*env;
                    break;
                case 'tines':
                    value=sin(p+.39*env*sin(2.001*p))+.19*env*sin(3.017*p)+.093*env*env*sin(5.1*p);
                    break;
                case 'vibes':
                    value=(sin(p)+.27*sin(4.012*p)*env+.093*sin(8.83*p)*env*env)*
                        (.88+.12*sin(5.6*t+.19));
                    break;
                case 'glass':
                    value=sin(p)+.32*sin(p*2.754)*env+.22*sin(p*4.09)+.09*sin(p*5.45)*env*env;
                    break;
                case 'pluck':
                    value=sin(p)+.51*sin(2.002*p)*env+.32*sin(3.03*p)*env*env+.16*sin(4.08*p)*env;
                    break;
                case 'pulse':
                    value=sin(p+.31*sin(3*p)*env)+.24*sin(2*p);
                    break;
                case 'lead':
                    value=.67*sin(p+.33*sin(2*p))+.38*sin(p*1.0043)+.26*sin(2*p)+.119*sin(4*p);
                    break;
                case 'reed':{
                    const q=p+.036*sin(5.6*t)*Math.min(1,t*5);
                    value=sin(q)+.14*sin(q*2)+.33*sin(q*3)+.09*sin(q*5)+.113*lp;
                    break;
                }
                case 'vowel':{
                    const q=p+.043*sin(5.4*t)*Math.min(1,t*6)-.08*(1-Math.exp(-24*t));
                    value=.102*hiss*Math.exp(-26*t);
                    for(let h=0;h<voiced.length;h++)value+=sin(q*voiced[h][0])*voiced[h][1];
                    break;
                }
                case 'wash':case 'bow':{
                    const q=p+.026*sin(4.96*t+drift);
                    value=.5*sin(q*.996)+.48*sin(q*1.0045)+.21*sin(q*2.002)+.12*sin(q*3);
                    if(part==='bow')value+=.24*sin(q*2)+.18*sin(q*3.007)+.173*sin(q*4.011);
                    break;
                }
            }
            if(i>=0){
                left[i]+=ampL*envelope*value;
                right[i]+=ampR*envelope*value;
            }
        }
    }

    // Four diffuse returns, mixed with an orthonormal transform. Silence
    // markers clear the delay lines so their tails never cross a scored rest.
    function master(left,right,rate,score,offset,preview){
        const {track,rests}=score;
        const feedback=track.id==='verre'?.79:.67, send=track.id==='parhelie'?.26:.32;
        const delays=[.0317,.0371,.0413,.0437].map(s=>new Float32Array(Math.round(s*rate)));
        const [u,v,w,x]=delays;
        const damp=1-Math.exp(-2*Math.PI*3900/rate);
        const hp=Math.exp(-2*Math.PI*29/rate);
        let a=0,b=0,c=0,d=0,l0=0,r0=0,l1=0,r1=0,rest=0,muted=false;
        let size=0,power=0,peak=0;
        for(let i=0;i<left.length;i++){
            const t=(i+offset)/rate;
            if(rest<rests.length&&t>=rests[rest].to)rest++;
            const gap=rests[rest], pause=gap&&t>=gap.from;
            if(pause){
                if(!muted){
                    for(const buffer of delays)buffer.fill(0);
                    a=b=c=d=l0=r0=l1=r1=0;
                    muted=true;
                }
                left[i]=right[i]=0;
                continue;
            }
            muted=false;
            const l=left[i],r=right[i];
            const f=feedback*.5;
            const j=i%u.length,k=i%v.length,m=i%w.length,n=i%x.length;
            a+=(u[j]-a)*damp;b+=(v[k]-b)*damp;
            c+=(w[m]-c)*damp;d+=(x[n]-d)*damp;
            u[j]=.5*l+f*(a+b+c+d);
            v[k]=.5*r+f*(a-b+c-d);
            w[m]=-.5*r+f*(a+b-c-d);
            x[n]=.5*l+f*(a-b-c+d);
            const dryL=l+send*(a+c),dryR=r+send*(b-d);
            l1=hp*l1+dryL-l0;r1=hp*r1+dryR-r0;
            l0=dryL;r0=dryR;
            const gate=Math.max(0,Math.min(1,gap?(gap.from-t)*44:1,
                (left.length-1-i)/rate*(preview?1.5:2.4),preview?i/rate*16:1));
            const L=left[i]=l1*gate,R=right[i]=r1*gate;
            power+=L*L+R*R;
            size++;
            peak=Math.max(peak,Math.abs(L),Math.abs(R));
        }
        if(!(size>0&&power>0&&Number.isFinite(peak)))throw Error('Mixage vide ou incomplet.');
        const gain=Math.min(3,.156/Math.sqrt(power/(2*size)));
        for(let i=0;i<left.length;i++){
            left[i]=.89*Math.tanh(gain*left[i]);
            right[i]=.89*Math.tanh(gain*right[i]);
        }
    }

    function render(score,{rate=32000,preview=false,onProgress=()=>{}}={}){
        if(![32000,44100,48000].includes(rate))throw Error('Fréquence de sortie inconnue.');
        const {track,duration,events,measures}=score;
        const start=preview?measures[track.previewBar].time:0;
        const frames=Math.ceil((preview?12:duration)*rate),offset=Math.round(start*rate);
        const left=new Float32Array(frames),right=new Float32Array(frames);
        for(let i=0;i<events.length;i++){
            const e=events[i],first=Math.round(e.time*rate)-offset;
            if(first>=frames)break;
            if(first+(e.length+.5)*rate<0)continue;
            voice(e,first,rate,left,right,Math.imul(i+1,0x510c4617)^track.seed);
            if(!(i%16))onProgress(Math.max(0,Math.min(.84,first/frames*.84)));
        }
        onProgress(.85);
        master(left,right,rate,score,offset,preview);
        onProgress(.97);
        return {channels:[left,right],rate,frames};
    }

    function wave({channels:[left,right],rate,frames}){
        const buffer=new ArrayBuffer(44+frames*4), view=new DataView(buffer);
        const fourcc=(i,key)=>{for(const c of key)view.setUint8(i++,c.charCodeAt(0));};
        const word=(i,v)=>view.setUint16(i,v,true),value=(i,v)=>view.setUint32(i,v,true);
        fourcc(0,'RIFF');value(4,buffer.byteLength-8);fourcc(8,'WAVE');
        fourcc(12,'fmt ');value(16,16);word(20,1);word(22,2);
        value(24,rate);value(28,rate*4);word(32,4);word(34,16);
        fourcc(36,'data');value(40,frames*4);
        for(let i=0;i<frames;i++){
            view.setInt16(44+4*i,Math.round(left[i]*32767),true);
            view.setInt16(46+4*i,Math.round(right[i]*32767),true);
        }
        return buffer;
    }
    const api={render,wave,vowel};
    root.PulseAlbumSynth=api;
    if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
