/* Web Audio spatial cues. No listener or music graph is modified. */
(function(root){
    'use strict';
    // Tap times in milliseconds, T60 in seconds. Different wall materials and
    // left/right delays model compact impulse responses, without samples.
    const halls={
        arena:{label:'Arène',delays:[19,31,43,59,86],decay:1.26,damp:.47,seed:0x18631},
        rooftop:{label:'Toits',delays:[34,61,97],decay:.54,damp:.28,seed:0xab217},
        sakura:{label:'Jardin',delays:[12,23,41,53],decay:.72,damp:.18,seed:0x821f7},
        orbital:{label:'Observatoire',delays:[27,46,74,112,159],decay:1.68,damp:.69,seed:0xfe751},
        foundry:{label:'Fonderie',delays:[13,37,56,92,141],decay:1.46,damp:.38,seed:0x719b1},
        cathedral:{label:'Cathédrale',delays:[39,71,109,173,237],decay:2.82,damp:.41,seed:0x3c191},
        abyss:{label:'Abysse',delays:[28,54,93,154],decay:1.18,damp:.86,seed:0x4ab21},
        greenhouse:{label:'Serre',delays:[17,29,47,83],decay:.94,damp:.62,seed:0x451b2}
    };
    const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
    const value=(n,defaultValue,max=1)=>Number.isFinite(n)?clamp(n,0,max):defaultValue;
    const validRoom=id=>typeof id==='string'&&Object.hasOwn(halls,id);
    function options(raw={}){
        raw=raw||{};
        return {soundSpace:['speakers','headphones'].includes(raw.soundSpace)?raw.soundSpace:'flat',
            hallPreset:validRoom(raw.hallPreset)?raw.hallPreset:'stage',
            hallWet:value(raw.hallWet,.25,.6),stageSpread:value(raw.stageSpread,.82)};
    }
    function impulse(id,rate,channel){
        if(!validRoom(id)||!Number.isInteger(rate)||rate<8000||rate>192000||![0,1].includes(channel))
            throw Error('Paramètres de salle invalides.');
        const {delays,decay,damp,seed}=halls[id],out=new Float32Array(Math.ceil(decay*rate));
        let state=seed+channel*0x24179;
        function rand(){
            state^=state<<13;state^=state>>>17;state^=state<<5;
            return (state>>>0)/2147483648-1;
        }
        // No sample before the first wall reflection, so the dry attack stays clear.
        const first=Math.round(rate*delays[0]/1000);
        let low=0,energy=0;
        for(let i=first;i<out.length;i++){
            const t=(i-first)/rate;
            low+=damp*(rand()-low);
            const release=clamp((out.length-i-1)/(.07*rate),0,1);
            const tail=low*Math.min(1,t/.037)*Math.exp(-6.908*t/decay)*release*release;
            out[i]=tail;energy+=tail*tail;
        }
        const scale=.43/Math.sqrt(Math.max(energy,1e-8));
        for(let i=first;i<out.length;i++)out[i]*=scale;
        delays.forEach((delay,i)=>{
            const k=Math.round(rate*(delay+channel*(1.35+.43*i))/1000);
            out[k]+=((i+channel)%3===1?-.82:1)*.44/(1+.53*i);
        });
        return out;
    }
    const vector=a=>a?.length===3&&a.every(Number.isFinite);
    const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
    function unit(a,fallback){
        const d=Math.hypot(...a);
        return d>.0001?a.map(x=>x/d):fallback;
    }
    function location(event,spread,snapshot={},channel=0){
        const note=event?.note,lane=note?.lane;
        if(note&&Number.isInteger(lane)&&lane>=0&&lane<6){
            const x=Number.isFinite(note.x)?clamp(note.x,0,1):[.18,.4,.6,.82,.03,.97][lane];
            const y=Number.isFinite(note.y)?clamp(note.y,0,1):.5;
            return [(2*x-1)*1.78*spread,(.5-y)*1.05*spread,-1];
        }
        if(event?.crowd==='applause'||event?.crowd==='crowd')
            return [(channel?1:-1)*1.38*spread,-.2,.65];
        const {eye,target,lead,up}=snapshot;
        if(!snapshot.calm&&vector(eye)&&vector(target)&&vector(lead)){
            const forward=unit(sub(target,eye),[0,0,-1]);
            const right=unit(cross(forward,vector(up)?up:[0,1,0]),[1,0,0]);
            const top=unit(cross(right,forward),[0,1,0]);
            const d=unit(sub(lead,eye),forward);
            return [dot(right,d)*1.35*spread,dot(top,d)*spread,-dot(forward,d)];
        }
        return [0,0,-1];
    }
    function scene(stage){
        const slot=stage.faceLead||0;
        const actor=stage.director?.models?.[slot]||stage.custom;
        const matrix=(actor?.bones?.find(b=>/^(頭|Head)$/i.test(b.name))||actor?.root||
            stage.rigs?.[slot]?.parts?.head)?.world;
        return {stage:stage.stageId,eye:stage.eye,target:stage.target,calm:stage.reduceMotion,
            up:stage.director?.activeCamera?.up||actor?.activeCamera?.up,
            lead:matrix?[matrix[12],matrix[13],matrix[14]]:null};
    }
    function disconnect(nodes){
        for(const n of nodes)try{n.disconnect()}catch{}
    }
    class Room{
        constructor(snapshot=()=>({})){
            this.snapshot=snapshot;
            this.buses=new Map();this.responses=new Map();
            this.last=null;
        }
        buffer(ctx,id){
            if(this.responses.has(id))return this.responses.get(id);
            const left=impulse(id,ctx.sampleRate,0),buffer=ctx.createBuffer(2,left.length,ctx.sampleRate);
            buffer.copyToChannel(left,0);buffer.copyToChannel(impulse(id,ctx.sampleRate,1),1);
            // At 192 kHz the two longest stereo responses together need under 4.4 MiB.
            if(this.responses.size>=2)this.responses.delete(this.responses.keys().next().value);
            this.responses.set(id,buffer);
            return buffer;
        }
        stop(crowdOnly=false){
            for(const [key,b] of this.buses){
                if(crowdOnly&&key!=='crowd')continue;
                disconnect(b.nodes);this.buses.delete(key);
            }
        }
        reset(){
            this.stop();this.responses.clear();
            this.context=null;this.last=null;
        }
        prepare(ctx,settings){
            if(ctx!==this.context){this.reset();this.context=ctx}
            const prefs=options(settings);
            if(prefs.soundSpace==='flat'||!prefs.hallWet||!ctx.createConvolver)return;
            const id=prefs.hallPreset==='stage'?this.snapshot()?.stage:prefs.hallPreset;
            this.buffer(ctx,validRoom(id)?id:'arena');
        }
        send(ctx,destination,key,id,wet){
            const old=this.buses.get(key);
            if(old?.id===id&&old.wet===wet&&old.destination===destination)return old.input;
            if(old){disconnect(old.nodes);this.buses.delete(key)}
            if(!ctx.createConvolver||!wet)return null;
            const nodes=[];
            try{
                const input=ctx.createConvolver();nodes.push(input);
                input.normalize=false;
                input.buffer=this.buffer(ctx,id);
                const gain=ctx.createGain();nodes.push(gain);
                gain.gain.value=wet*(key==='crowd'?.8:1);
                input.connect(gain);gain.connect(destination);
                this.buses.set(key,{input,nodes,wet,id,destination});
                return input;
            }catch{disconnect(nodes);return null}
        }
        route(ctx,source,destination,event,settings={}){
            const prefs=options(settings);
            if(ctx!==this.context){this.reset();this.context=ctx}
            if(prefs.soundSpace==='flat'){
                source.connect(destination);this.last={mode:'flat'};return null;
            }
            const nodes=[];
            const makeGain=gain=>{
                const n=ctx.createGain();nodes.push(n);n.gain.value=gain;return n;
            };
            try{
                const snapshot=this.snapshot()||{};
                const selected=prefs.hallPreset==='stage'?snapshot.stage:prefs.hallPreset;
                const id=validRoom(selected)?selected:'arena';
                const split=!!(event.crowd&&event.crowd!=='impact'&&ctx.createChannelSplitter);
                const inlet=split?ctx.createChannelSplitter(2):source;
                if(split)nodes.push(inlet);
                const mode=prefs.soundSpace==='headphones'?'HRTF':'equalpower';
                const spatial=makeGain(split?.61:.82);
                const positions=[];
                let used=mode;
                for(let i=0;i<(split?2:1);i++){
                    const xyz=location(event,prefs.stageSpread,snapshot,i);
                    let pan;
                    if(ctx.createPanner){
                        pan=ctx.createPanner();nodes.push(pan);
                        try{pan.panningModel=mode}catch{pan.panningModel='equalpower'}
                        used=pan.panningModel;
                        pan.distanceModel='inverse';pan.refDistance=1.5;pan.maxDistance=8;pan.rolloffFactor=.18;
                        if(pan.positionX&&pan.positionY&&pan.positionZ){
                            pan.positionX.value=xyz[0];pan.positionY.value=xyz[1];pan.positionZ.value=xyz[2];
                        }else pan.setPosition(...xyz);
                    }else{
                        pan=ctx.createStereoPanner();nodes.push(pan);used='stereo';
                        pan.pan.value=clamp(xyz[0]/Math.max(1,Math.hypot(...xyz)),-1,1);
                    }
                    positions.push(xyz);
                    inlet.connect(pan,i);pan.connect(spatial);
                }
                if(split)source.connect(inlet);
                // Keep a direct attack independent of the HRTF processing latency.
                const direct=makeGain(split?.27:.22);
                source.connect(direct);direct.connect(destination);
                spatial.connect(destination);
                const wet=this.send(ctx,destination,event.crowd?'crowd':'hits',id,prefs.hallWet);
                if(wet)spatial.connect(wet);
                this.last={mode:used,hall:id,wet:wet?prefs.hallWet:0,positions};
                return ()=>disconnect(nodes);
            }catch{
                disconnect([source,...nodes]);
                source.connect(destination);
                this.last={mode:'flat',fallback:true};
                return null;
            }
        }
    }
    function controls(app,room,sounds){
        const $=id=>root.document.getElementById(id);
        const box=root.document.createElement('details');
        box.id='roomPanel';
        box.innerHTML='<summary>Acoustique et son 3D</summary>'+
            '<p>La musique et le métronome gardent leur position. Les frappes suivent les cibles et le public entoure la scène.</p>'+
            '<label>Écoute<select id="soundSpace"><option value="flat">Classique V37</option>'+
            '<option value="speakers">Enceintes · stéréo</option><option value="headphones">Casque · HRTF</option></select></label>'+
            '<label>Salle<select id="hallPreset"><option value="stage">Suivre le décor</option>'+
            Object.entries(halls).map(([id,h])=>'<option value="'+id+'">'+h.label+'</option>').join('')+
            '</select></label>'+
            '<label>Largeur <output id="stageSpreadOut" for="stageSpread"></output>'+
            '<input type="range" min="0" max="1" step=".01" id="stageSpread"></label>'+
            '<label>Réverbération <output id="hallWetOut" for="hallWet"></output>'+
            '<input type="range" min="0" max=".6" step=".01" id="hallWet"></label>'+
            '<label>Position d’essai<select id="roomSide"><option value="left">Gauche</option>'+
            '<option value="center">Centre</option><option value="right">Droite</option></select></label>'+
            '<button id="auditionRoom" type="button">Tester la position</button><p id="roomStatus" role="status"></p>';
        $('testFeedback33').after(box);
        let last='';
        const sync=()=>{
            const prefs=options(app.settings),key=JSON.stringify(prefs);
            if(last&&key!==last)sounds.stop();
            last=key;
            for(const [k,v] of Object.entries(prefs)){
                $(k).value=v;
                $(k).disabled=k!=='soundSpace'&&prefs.soundSpace==='flat';
                if($(k+'Out'))$(k+'Out').textContent=Math.round(100*v)+' %';
            }
            $('roomSide').disabled=prefs.soundSpace==='flat';
            $('roomStatus').textContent=prefs.soundSpace==='flat'?'Trajet audio V37 direct.':
                'Essai avec une frappe isolée. Les voix et la réverbération se coupent à la pause.';
        };
        for(const id of ['stageSpread','hallWet']){
            $(id).oninput=()=>{$(id+'Out').textContent=Math.round(100*$(id).valueAsNumber)+' %'};
        }
        for(const id of Object.keys(options())){
            $(id).onchange=()=>{
                const input=$(id),value=input.type==='range'?input.valueAsNumber:input.value;
                app.run(async()=>{
                    try{await app.savePreferences({[id]:value});app.applySettings()}
                    finally{sync()}
                },'Réglage de la salle…');
            };
        }
        $('auditionRoom').onclick=()=>app.run(async()=>{
            await app.audio.init();
            if(app.view!=='settings'||root.document.hidden)return;
            sounds.stop();
            const x={left:0,center:.5,right:1}[$('roomSide').value];
            const ok=sounds.play({rating:'COOL',note:{type:'tap',lane:1,x,y:.5}},app.settings);
            const status=room.last;
            $('roomStatus').textContent=!ok?'Activer les sons de frappe et leur volume pour cet essai.':
                status?.fallback?'Spatialisation indisponible. Trajet direct actif.':
                status?.mode==='flat'?'Trajet audio V37 direct.':
                (status.mode==='HRTF'?'Casque HRTF':'Stéréo')+' · '+halls[status.hall].label+
                    ' · réverbération '+Math.round(status.wet*100)+' %.';
        },'Essai acoustique…');
        sync();
        return sync;
    }
    const api={halls,options,impulse,location,scene,Room,controls};
    root.PulseRoomAudio=api;
    if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof globalThis==='undefined'?window:globalThis);
