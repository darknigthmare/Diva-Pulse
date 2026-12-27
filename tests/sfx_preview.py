"""SFX-01 / SFX-02. Exercise the five preview choices through the actual audio graph."""
import os
from playwright.sync_api import sync_playwright
from scene_http import serve_build, v37_reference

with serve_build() as url, sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
        args=['--autoplay-policy=no-user-gesture-required', '--disable-webgl'])
    p = browser.new_page()
    errors = []
    p.on('pageerror', lambda error: errors.append(str(error)))
    p.goto(url)
    p.wait_for_function('window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy')
    p.evaluate('''async () => {
        const a=PulseApp;
        await a.showView('settings');
        a.settings.hitSound=true;
        a.settings.sfxVolume=.15;
        a.applySettings();
        await a.audio.init();
        const ctx=a.audio.ctx, create=ctx.createBufferSource.bind(ctx);
        window.voices=[];
        ctx.createBufferSource=()=>{const v=create();voices.push(v);return v;};
    }''')
    signatures = set()
    for i, example in enumerate(['tap','hold','slide','chain','combo']):
        p.locator('#soundPreview33').select_option(example)
        p.locator('#testFeedback33').click()
        p.wait_for_function('!PulseApp.busy')
        rendered = p.evaluate('''async () => {
            const voice = voices.at(-1), ctx=new OfflineAudioContext(1,12000,48000);
            const src=ctx.createBufferSource();
            src.buffer=voice.buffer;
            src.playbackRate.value=voice.playbackRate.value;
            src.connect(ctx.destination);
            src.start();
            const data=(await ctx.startRendering()).getChannelData(0);
            return {voices:voices.length,rate:src.playbackRate.value,peak:Math.max(...data.map(Math.abs)),
                tail:data.slice(-256).every(x=>x===0),finite:data.every(Number.isFinite),
                fingerprint:Array.from(new Uint32Array(await crypto.subtle.digest('SHA-256',data)))};
        }''')
        assert rendered['voices'] == i+1 and rendered['tail'] and rendered['finite'], rendered
        assert .05 < rendered['peak'] <= 1 and (rendered['rate']>1) == (example=='combo')
        signatures.add(tuple(rendered['fingerprint']))
    assert len(signatures) == 5
    p.evaluate('PulseApp.settings.hitSound=false; PulseApp.applySettings()')
    p.locator('#testFeedback33').click()
    p.wait_for_function('!PulseApp.busy')
    assert p.evaluate('voices.length===5 && PulseApp.feedback33.sounds.voices.size===0')
    assert not errors, errors
    print('PASS 5 distinct original previews, one voice each, finite peaks, silent tails, mute')
    reference = v37_reference()
    if reference:
        compared = p.evaluate('''html => {
            const current=PulseFeedback33;
            const scripts=new DOMParser().parseFromString(html,'text/html').scripts;
            const source=[...scripts].find(s=>s.textContent.includes('class SoundBank')).textContent;
            const script=document.createElement('script');script.textContent=source;document.head.append(script);
            const old=PulseFeedback33;
            if(old===current || old.MAX_SPARKS)throw Error('Missing V37 reference');
            let count=0;
            for(const type of ['tap','slide','hold','chain'])for(let lane=0;lane<6;lane++)
            for(const style of current.STYLES)for(const rating of ['COOL','FINE','SAFE','SAD','MISS','WRONG'])
            for(const rate of [44100,48000]){
                const event={rating,note:{type,lane}};
                const samples=(api,cue)=>new Uint32Array(api.pcm(api.soundSpec(cue,style),rate).buffer);
                const a=samples(current,current.referenceCue(event)), b=samples(old,event);
                if(event.note.type!==type)throw Error('The playback cue mutated the chart');
                if(a.length!==b.length || !a.every((sample,i)=>sample===b[i]))
                    throw Error([type,lane,style,rating,rate].join('/'));
                count++;
            }
            return count;
        }''', reference)
        assert compared == 864
        print('PASS 864 bit-identical V37 tap, slide, hold and chain PCM comparisons')
    browser.close()
