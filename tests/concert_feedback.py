"""SFX-01/02 and FX-01. Real Web Audio, scored play, and a simulated mobile clock."""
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
    audio=p.evaluate("""async()=>{
        const a=PulseApp;
        await a.showView('settings');
        await a.audio.init();
        Object.assign(a.settings,{hitSound:true,sfxVolume:.2,reduceMotion:true,noFail:false});
        a.applySettings();
        const bank=a.feedback33.sounds;
        const samples=['clear','record','perfect'].map(resultCue=>{
            const b=bank.bufferFor(a.audio.ctx,{resultCue},'pulse');
            const data=b.getChannelData(0);
            if(!data.every(Number.isFinite)||data[0]||data.at(-1))throw Error('Invalid buffer');
            return [b.duration,Math.max(...data.map(Math.abs))];
        });
        const rates=[];
        for(const milestone of [25,50,100]){
            bank.stop();
            if(!bank.play({rating:'COOL',note:{type:'tap',lane:0},milestone},a.settings))throw Error('Silent combo');
            rates.push([...bank.voices][0].source.playbackRate.value);
        }
        bank.stop();
        return {samples,rates,diagnosis:(await a.auditLibraryQuality()).audio};
    }""")
    assert len(set(d for d,_ in audio['samples']))==3 and all(.05<x<=1 for _,x in audio['samples']),audio
    x,y,z=audio['rates']
    assert 1<x<y<z<1.6 and audio['diagnosis']['sampleRate']>0,audio
    print('PASS Three bounded result sounds, three increasing combo accents and audio diagnostics',audio)
    p.evaluate("""async()=>{
        const a=PulseApp;
        const chart=PulseCore.validateChart({id:'encore',title:'Encore',difficulty:'NORMAL',
            notes:Array.from({length:100},(_,k)=>({id:String(k),time:1+k*.1,lane:0}))});
        const s={...structuredClone(a.song),id:'encore',title:'Encore',charts:[chart],duration:14};
        await a.store.put('songs',s);a.songs.push(s);await a.selectSong(s.id);
        a.buffers.set(s.id,a.audio.ctx.createBuffer(1,14*a.audio.ctx.sampleRate,a.audio.ctx.sampleRate));
        window.playTake=async(enabled,assist=false)=>{
            await a.showView('library');
            Object.assign(a.settings,{resultSound:enabled,noFail:assist,hitSound:true});
            a.applySettings();
            await a.startGame('play');
            a.audio.pause();
            for(let k=0;k<100;k++){
                a.audio.pausedAt=1+k*.1;
                a.pressSource('check',0);a.audio.pausedAt+=.01;a.releaseSource('check');
            }
            a.drawLiveHud(performance.now());
            const combo=document.getElementById('comboBox');
            if(combo.dataset.band!=='100'||combo.style.getPropertyValue('--combo-progress')!=='100%')
                throw Error('Missing 100 combo');
            a.audio.pausedAt=12;
            const played=a.feedback33.sounds.stats.played;
            const done=await a.finish();
            return [done.result.score,done.result.fullCombo,a.feedback33.sounds.stats.played-played];
        };
    }""")
    assert p.evaluate("playTake(true)")==[100000,True,1]
    assert p.locator('#resultRank').get_attribute('data-reward')=='perfect'
    assert p.evaluate("""()=>!document.querySelector('#resultRank').getAnimations().length &&
        document.querySelector('#resultCounts [data-judgment=COOL]').style.getPropertyValue('--share')==='100%'""")
    if os.getenv('PULSE_QA_DIR'):
        p.screenshot(path=str(Path(os.environ['PULSE_QA_DIR'])/'concert-result.png'))
    assert p.evaluate("playTake(false)")==[100000,True,0]
    assert p.evaluate("playTake(true,true)")==[100000,True,0]
    print('PASS 100-hit full combo, result distribution, reduced motion, victory opt-out and no-fail exclusion')
    assert p.evaluate("""async()=>{
        const a=PulseApp;
        await a.showView('settings');
        a.settings.hitSound=false;a.applySettings();
        return !a.feedback33.sounds.play({resultCue:'clear'},a.settings) && !a.feedback33.sounds.voices.size;
    }""")
    assert not errors,errors
    print('PASS Muted result cannot play')


if __name__=='__main__':
    with serve_build() as url,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
            args=['--disable-webgl','--autoplay-policy=no-user-gesture-required'])
        check(browser.new_page(),url)
        browser.close()
