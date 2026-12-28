"""Impulse response, audible direction, latency, UI and resource tests in real Web Audio."""
import json
from project_http import project,check,OUT,READY

with project(880,650) as p:
    p.evaluate("PulseApp.showView('settings')")
    print('Rendering 13 independent stereo paths in one context',flush=True)
    data=p.evaluate("""async()=>{
        const {Room}=PulseRoomAudio;
        const rate=48000,offset=2400;
        // A single offline graph isolates each test signal in its own stereo
        // pair. Chromium only needs to load its HRTF tables for one context.
        const ctx=new OfflineAudioContext(26,rate*2,rate);
        const channels=ctx.createChannelMerger(26);
        channels.connect(ctx.destination);
        const signal=ctx.createBuffer(1,1,rate);
        signal.getChannelData(0)[0]=.5;
        const pairs=[];
        function route(space,x,hallPreset='arena',hallWet=0,spread=1){
            const room=new Room(()=>({stage:'orbital'}));
            const input=ctx.createBufferSource(),stereo=ctx.createGain(),split=ctx.createChannelSplitter(2);
            const first=pairs.length*2;
            stereo.channelCount=2;stereo.channelCountMode='explicit';
            stereo.connect(split);
            split.connect(channels,0,first);split.connect(channels,1,first+1);
            input.buffer=signal;
            const disconnect=room.route(ctx,input,stereo,{rating:'COOL',note:{lane:2,x,y:.5}},
                {soundSpace:space,hallPreset,hallWet,stageSpread:spread});
            input.start(offset/rate);
            const report={status:room.last};
            pairs.push({room,report,disconnect,first});
            return report;
        }
        const flat=route('flat',.15,'orbital',.6);
        const tracks={};
        for(const mode of ['speakers','headphones'])tracks[mode]=[route(mode,0),route(mode,1),route(mode,.5)];
        const halls={};
        for(const id of ['arena','rooftop','sakura','orbital','stage'])halls[id]=route('speakers',.5,id,.5);
        const mono=route('speakers',1,'stage',0,0);
        let timer;
        const timeout=new Promise((_,fail)=>{
            timer=setTimeout(()=>fail(Error('Web Audio did not render the 13 stereo paths in 30 s')),30000);
        });
        const audio=await Promise.race([ctx.startRendering(),timeout]).finally(()=>clearTimeout(timer));
        if(audio.numberOfChannels!==pairs.length*2||audio.length!==rate*2)throw Error('Incomplete impulse matrix');
        for(const {room,report,disconnect,first:base} of pairs){
            report.channels=[0,1].map(i=>{
                const data=audio.getChannelData(base+i);
                let peak=0,power=0,late=0,last=0,first=-1,delay=-1;
                for(let j=0;j<data.length;j++){
                    const f=Math.abs(data[j]);
                    if(!Number.isFinite(f)||f>1)throw Error('Non finite or clipped');
                    if(f>1e-6&&first===-1)first=j-offset;
                    if(j>offset+8&&f>1e-5&&delay===-1)delay=j-offset;
                    if(f>.00001)last=j-offset;
                    peak=Math.max(peak,f);
                    power+=f*f;
                    if(j>offset+480)late+=f*f;
                }
                return {peak,power,late,last,first,delay};
            });
            disconnect?.();room.stop();
            if(room.buses.size)throw Error('Bus leak');
        }
        return {flat,tracks,halls,mono};
    }""")
    (OUT/'room.json').write_text(json.dumps(data,indent=2))
    check('Direct path stays bit exact with zero tail',all(c['first']==c['last']==0 and c['peak']==.5
          and c['power']==.25 for c in data['flat']['channels']))
    for mode,model in [('speakers','equalpower'),('headphones','HRTF')]:
        left,right,center=data['tracks'][mode]
        print(mode,'energy L/R',[(round(a['channels'][0]['power'],5),round(a['channels'][1]['power'],5))
                                 for a in (left,right,center)])
        check(mode+' uses the requested Web Audio panner',all(r['status']['mode']==model for r in (left,right,center)))
        check(mode+' preserves attack and correctly resolves both sides',
            all(c['first']==0 for r in (left,right,center) for c in r['channels']) and
            left['channels'][0]['power']>left['channels'][1]['power']*1.1 and
            right['channels'][1]['power']>right['channels'][0]['power']*1.1)
    check('Zero width centers a target',abs(data['mono']['channels'][0]['power']-data['mono']['channels'][1]['power'])<.00001)
    halls=data['halls']
    check('Automatic acoustic follows the current scene',halls['stage']==halls['orbital'])
    taps={'arena':19,'rooftop':34,'sakura':12,'orbital':27}
    for id,ms in taps.items():
        a,b=halls[id]['channels']
        check(id+' first wall at '+str(ms)+' ms with bounded stereo tail',
              a['first']==0 and abs(a['delay']-ms*48)<=2 and a['delay']<b['delay']
              and 0<a['late']<a['power']*.5 and 0<b['late']<b['power']*.5)
    check('Four distinct room tails',len({halls[k]['channels'][0]['last'] for k in taps})==4)
    p.locator('#roomPanel summary').click()
    for name,value in [('soundSpace','headphones'),('hallPreset','sakura')]:
        p.locator('#'+name).select_option(value)
        p.wait_for_function('([k,v])=>!PulseApp.busy && PulseApp.settings[k]===v',arg=[name,value])
    for name,value in [('hallWet','0.35'),('stageSpread','0.65')]:
        p.locator('#'+name).fill(value)
        p.wait_for_function('([k,v])=>!PulseApp.busy && PulseApp.settings[k]===v',arg=[name,float(value)])
    p.reload();p.wait_for_function(READY)
    p.evaluate("""()=>{const a=PulseApp;a.showView('settings');a.settings.hitSound=true;
        a.settings.sfxVolume=.25;a.applySettings()}""")
    p.locator('#roomPanel summary').click()
    p.locator('#roomSide').select_option('right')
    p.locator('#auditionRoom').click()
    p.wait_for_function('!PulseApp.busy')
    check('Room, width, wetness and headphones survive reload',p.evaluate("""()=>{
        const last=PulseApp.feedback33.sounds.room.last;
        return last.mode==='HRTF'&&last.hall==='sakura'&&last.wet===.35&&
            Math.abs(last.positions[0][0]-1.78*.65)<1e-5
    }"""))
    p.locator('#roomPanel').screenshot(path=str(OUT/'room-controls.png'))
    check('Voices, crowd returns and context changes stay bounded',p.evaluate("""async()=>{
        const a=PulseApp,b=a.feedback33.sounds,room=b.room,ctx=a.audio.ctx,settings={...a.settings,crowdSound:true};
        b.stop();if(room.buses.size)return false;
        b.play({crowd:'crowd'},settings);
        const tap={rating:'COOL',note:{lane:0,type:'tap',x:.1,y:.3}};
        b.play(tap,settings);
        if(b.voices.size!==2||room.buses.size!==2)return false;
        b.stop(true);
        if(b.voices.size!==1||room.buses.size!==1||!room.buses.has('hits'))return false;
        for(let i=0;i<24;i++)b.play(tap,{...settings,hallPreset:['arena','sakura','rooftop','orbital'][i%4]});
        if(b.voices.size!==12||room.responses.size>2||room.buses.size!==1)return false;
        const old=ctx;
        await old.close();await a.audio.init();
        b.prewarm(settings);
        if(b.voices.size||room.buses.size||room.context!==a.audio.ctx||a.audio.ctx===old)return false;
        b.play(tap,settings);
        a.settings.sfxVolume=0;a.applySettings();
        return !b.voices.size&&!room.buses.size;
    }"""))
