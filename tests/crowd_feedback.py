"""SFX-02 / FX-02. Optional crowd audio, note impacts and rank celebration."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from scene_http import serve_build


def check(p,url):
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.goto(url)
    boot='window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy'
    p.wait_for_function(boot)
    p.evaluate("""async()=>{
        const a=PulseApp;
        await a.showView('settings');await a.audio.init();
        Object.assign(a.settings,{hitSound:true,sfxVolume:.2,reduceMotion:false,resultSound:true,
            graphicsQuality:1.5,vfxIntensity:.8,reducedEffects:false});
        a.applySettings();
        window.bank=a.feedback33.sounds;
        window.crowd=name=>bank.play({crowd:name},a.settings);
        window.active=()=>[...bank.voices].map(v=>v.crowd).filter(Boolean);
    }""")
    assert not p.evaluate("crowd('crowd')")
    for key in ['crowdSound','concertBursts']:
        assert not p.locator('#'+key).is_checked()
        p.locator('#'+key).check()
        p.wait_for_function('!PulseApp.busy')
    assert p.evaluate("""async()=>{
        const saved=await PulseApp.store.get('settings','preferences');
        return saved.crowdSound===true&&saved.concertBursts===true;
    }""")
    assert p.evaluate("""()=>{
        for(const name of ['crowd','applause','impact'])for(const rate of [8000,44100,48000,192000]){
            const left=PulseFeedback33.audiencePCM(name,rate),right=PulseFeedback33.audiencePCM(name,rate,1);
            if(left.at(-1)!==0||left[0]!==0||!left.every(x=>Number.isFinite(x)&&Math.abs(x)<=.901))return false;
            if(!left.some(x=>Math.abs(x)>.02)||!left.some((x,i)=>x!==right[i]))return false;
            const again=PulseFeedback33.audiencePCM(name,rate);
            if(!left.every((x,i)=>x===again[i]))return false;
        }
        return true;
    }""")
    for cue in ['crowd','applause','impact']:
        p.locator('#soundPreview33').select_option(cue)
        p.evaluate('bank.stop();window.before=bank.stats.played')
        p.locator('#testFeedback33').click()
        p.wait_for_function('!PulseApp.busy')
        assert p.evaluate("bank.stats.played===before+1")
        rendered=p.evaluate("""async cue=>{
            const sample=bank.bufferFor(PulseApp.audio.ctx,{crowd:cue});
            const render=async volume=>{
                const ctx=new OfflineAudioContext(2,120000,48000);
                const source=ctx.createBufferSource(),gain=ctx.createGain();
                source.buffer=sample;gain.gain.value=volume;
                source.connect(gain);gain.connect(ctx.destination);source.start();
                const data=(await ctx.startRendering()).getChannelData(0);
                if(!data.every(Number.isFinite)||!data.slice(-1000).every(x=>x===0))throw Error('Tail');
                return data.reduce((peak,x)=>Math.max(peak,Math.abs(x)),0);
            };
            return [sample.numberOfChannels,await render(.25),await render(.5)];
        }""",cue)
        assert rendered[0]==2 and 0<rendered[1]<.3 and abs(rendered[1]*2-rendered[2])<1e-5,rendered
    print('PASS Opt-in, 3 stereo previews, deterministic PCM at four rates and offline gain scaling')

    assert p.evaluate("""()=>{
        const a=PulseApp;
        bank.stop();
        if(!crowd('crowd')||crowd('crowd')||!crowd('impact')||crowd('applause'))return false;
        for(let i=0;i<12;i++)
            if(!bank.play({rating:'COOL',note:{lane:0}},a.settings))return false;
        if(bank.voices.size!==12||active().length||crowd('crowd'))return false;
        bank.stop();
        if(!crowd('crowd'))return false;
        a.settings.hitSound=false;a.applySettings();
        if(active().length||crowd('crowd'))return false;
        a.settings.hitSound=true;a.settings.sfxVolume=0;a.applySettings();
        if(crowd('impact'))return false;
        a.settings.sfxVolume=.25;a.settings.resultSound=false;a.applySettings();
        if(crowd('applause'))return false;
        a.settings.resultSound=true;a.applySettings();
        return crowd('crowd');
    }""")
    p.evaluate('PulseApp.audio.ctx.suspend()')
    p.wait_for_function('!bank.voices.size')
    assert not p.evaluate("crowd('crowd')")
    p.evaluate('PulseApp.audio.ctx.resume()')
    assert p.evaluate('!active().length')
    print('PASS Two crowd voices within twelve total, priority for notes, mute, suspend and silent resume')

    counts=p.evaluate("""()=>{
        const a=PulseApp,fx=a.feedback33.effects;
        const e={rating:'COOL',note:{type:'tap',x:.5,y:.5,lane:1}};
        fx.clear();fx.push(e,0);
        function arcs(bursts,reduce,off){
            Object.assign(a.settings,{concertBursts:bursts,reduceMotion:reduce,reducedEffects:off});
            let count=0;
            const ctx={arc(){count++},beginPath(){},save(){},restore(){},stroke(){},moveTo(){},lineTo(){}};
            a.drawFeedback33(ctx,{x:0,y:0,width:400,height:300},20,100,1);
            return count;
        }
        return [arcs(false,false,false),arcs(true,false,false),arcs(true,true,false),arcs(true,false,true)];
    }""")
    assert counts==[1,3,1,0],counts
    print('PASS Optional two shock arcs, reduced motion and effects-off fallback')

    p.evaluate("""async()=>{
        const a=PulseApp;
        const chart=PulseCore.validateChart({id:'reactions',title:'Test',difficulty:'NORMAL',
            notes:Array.from({length:5},(_,k)=>({id:String(k),time:1+k*.5,lane:0}))});
        const song={...structuredClone(a.song),id:'audience',title:'Encore',charts:[chart],duration:6};
        a.songs.push(song);await a.selectSong(song.id);
        a.buffers.set(song.id,a.audio.ctx.createBuffer(1,6*a.audio.ctx.sampleRate,a.audio.ctx.sampleRate));
        window.playAudience=async(enabled,assist=false)=>{
            await a.showView('library');
            Object.assign(a.settings,{noFail:assist,crowdSound:enabled,concertBursts:enabled,reducedEffects:false});
            a.applySettings();
            await a.startGame('play');
            a.audio.pause();
            const opening=active().join();
            bank.stop();
            const fx=a.feedback33.effects,e={rating:'COOL',note:{lane:0,x:.5,y:.5}};
            for(let i=0;i<24;i++)fx.push(e,i);
            a.consumeFeedback33(e,25);
            const impact=active().join();
            for(let i=0;i<5;i++){
                a.audio.pausedAt=1+i*.5;
                a.pressSource('check',0);a.audio.pausedAt+=.01;a.releaseSource('check');
            }
            a.audio.pausedAt=3.5;
            const done=await a.finish();
            const box=document.querySelector('.celebration33');
            return {opening,impact,end:active().join(),chips:box?.childElementCount||0,
                result:done.result,inputs:done.inputs};
        };
    }""")
    live=p.evaluate('playAudience(true)')
    assert [live[k] for k in ['opening','impact','end','chips']]==['crowd','impact','applause',20],live
    if os.getenv('PULSE_QA_DIR'):
        p.evaluate("""()=>{
            for(const animation of document.querySelector('#resultRank').getAnimations({subtree:true})){
                animation.pause();animation.currentTime=380;
            }
        }""")
        p.screenshot(path=str(Path(os.environ['PULSE_QA_DIR'])/'crowd-result.png'))
    p.emulate_media(reduced_motion='reduce')
    p.wait_for_function("!document.querySelector('.celebration33')")
    assert p.evaluate("playAudience(true)")['chips']==0
    p.emulate_media(reduced_motion='no-preference')
    base=p.evaluate('playAudience(false)')
    assert base['result']==live['result'] and base['inputs']==live['inputs']
    assert not any(base[k] for k in ['opening','impact','end','chips'])
    assisted=p.evaluate("playAudience(true,true)")
    assert not assisted['end'] and not assisted['chips']
    p.reload()
    p.wait_for_function(boot)
    assert p.evaluate('PulseApp.settings.concertBursts===true&&PulseApp.settings.crowdSound===true')
    assert not errors,errors
    print('PASS Live opener, combo impact, applause, opt-in confetti, persistence and identical judgments and inputs')


if __name__=='__main__':
    with serve_build() as url,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
            args=['--disable-webgl','--autoplay-policy=no-user-gesture-required'])
        check(browser.new_page(),url)
        browser.close()
