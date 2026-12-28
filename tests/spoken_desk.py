"""Voice suggestions, reversible audition and export, using an original non-musical guide."""
from pathlib import Path
import os
from project_http import project,check,OUT,READY
from voice_cues import guide


def load_guide(p, wav):
    p.set_input_files('#faceGuide25',{'name':'articulation.wav','mimeType':'audio/wav','buffer':wav})
    p.wait_for_function(READY)


with project(1040,750) as p:
    p.evaluate("""async()=>{
        const a=window.a=PulseApp;
        await a.showView('settings');
        const zip=await (await fetch('examples/lumi/Lumi.zip')).blob();
        await a.importMMDFiles([new File([zip],'Lumi.zip')]);
        await a.showView('settings');
        a.openFaceTrack();
    }""")
    p.locator('#visemePanel summary').click()
    p.select_option('#visemeVowel','MBP')
    p.click('#visemeAdd')
    workers=[]
    p.on('worker',lambda w:workers.append(w.url))
    load_guide(p,guide())
    choices=p.locator('#voiceList option')
    check('Default singing mode retains all free sustained vowels and uses a local worker',
          p.input_value('#voiceStyle')=='sustained' and p.locator('#voiceFilter').is_hidden() and
          [t.split(' · ')[-1] for t in choices.all_text_contents()]==list('EIOU') and
          len(workers)>0 and all(url.startswith('blob:') for url in workers))
    waveforms=os.environ.get('PULSE_SPEECH_CORPUS')
    if waveforms:
        load_guide(p,(Path(waveforms)/'0870.wav').read_bytes())
    count=len(workers)
    p.select_option('#voiceStyle','speech')
    speech=choices.all_text_contents()
    check('The spoken guide exposes the review filter',p.locator('#voiceFilter').is_visible())
    p.select_option('#voiceStyle','vowels')
    vowels=choices.all_text_contents()
    check('Switching filters does not decode again or overwrite a locked interval',
          len(workers)==count and len(vowels)>0 and
          vowels==[t for t in speech if t.split(' · ')[-1] in list('AEIOU')] and
          p.locator('#visemeList option').count()==1)
    if waveforms:
        check('Spoken guide contains separate consonant suggestions',len(speech)>len(vowels))
    p.select_option('#voiceStyle','speech')
    p.check('#voiceClear')
    check('Review filter leaves precisely the stronger suggestions',
          choices.all_text_contents()==[t for t in speech if not t.startswith('À revoir')])
    p.uncheck('#voiceClear')
    check('Disabling the filter restores the full list without re-analysis',
          choices.all_text_contents()==speech and len(workers)==count)
    p.select_option('#faceSpeed','.5')
    p.locator('#voiceCues').scroll_into_view_if_needed()
    p.locator('#modal').screenshot(path=OUT/'articulation.png')
    snapshot=p.evaluate("""async()=>{
        await a.faceDraftWrite;
        const saved=JSON.stringify(a.song.scene.faceTrack),draft=JSON.stringify(a.actingDesk.shown());
        const button=document.getElementById('voiceTry');
        const act=()=>button.getAttribute('aria-pressed');
        const track=()=>a.stage.faceTrack?.visemes||[];
        const initial=a.audio.playing;
        button.click();
        for(let i=0;i<200&&act()==='true'&&track().length<2;i++)
            await new Promise(resolve=>requestAnimationFrame(resolve));
        const active=track().length===2&&track()[0].vowel==='MBP'&&
            track()[1].from>=.2&&act()==='true'&&a.audio.playing===initial;
        button.click();
        return [active,act(),saved===JSON.stringify(a.song.scene.faceTrack),
                draft===JSON.stringify(a.actingDesk.shown()),draft===JSON.stringify(a.stage.faceTrack)];
    }""")
    check(f'Preview is temporary and stopping restores the guide and the previous facial plan {snapshot}',
          snapshot==[True,'false',True,True,True])
    check('A late decode cannot start after switching to another set of suggestions',p.evaluate("""async()=>{
        const audio=a.audio,decode=audio.decode;
        let release,entered;
        const ready=new Promise(r=>entered=r);
        const pending=new Promise(r=>release=r);
        audio.decode=async blob=>{const copy=await decode.call(audio,blob);entered();return pending.then(()=>copy);};
        try{
            document.getElementById('voiceTry').click();
            await Promise.race([ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('decode timeout')),8000))]);
            const style=document.getElementById('voiceStyle');
            style.value='vowels';style.dispatchEvent(new Event('change'));
            release();
            await new Promise(resolve=>requestAnimationFrame(resolve));
            return document.getElementById('voiceTry').getAttribute('aria-pressed')==='false'&&
                a.actingDesk.shown().visemes.length===1&&a.stage.faceTrack.visemes.length===1;
        }finally{audio.decode=decode;release();}
    }"""))
    chosen=choices.first.inner_text()
    p.click('#voiceAccept')
    p.select_option('#voiceStyle','speech')
    check('The accepted cue also leaves the list of consonants and vowels',
          chosen not in choices.all_text_contents() and p.locator('#visemeList option').count()==2)
    if len(speech)>1:
        p.click('#voiceAcceptAll')
    cues=p.evaluate('a.actingDesk.shown().visemes')
    check('All proposals fit the track without moving the first authored closure',
          len(cues)==1+len(speech) and cues[0]['vowel']=='MBP' and cues[0]['to']==.2 and
          all(x['to']<=y['from'] for x,y in zip(cues,cues[1:])))
    p.set_viewport_size({'width':360,'height':750})
    check('Options remain reachable at 360 px',p.evaluate("""()=>{
        const section=document.getElementById('voiceCues');
        const dialog=document.getElementById('modal');
        return [section,dialog].every(e=>e.scrollWidth<=e.clientWidth+1);
    }"""))
    p.set_viewport_size({'width':1040,'height':750})
    p.click('#faceSave25')
    p.wait_for_function("!PulseApp.busy&&!document.getElementById('modal').open")
    p.reload()
    p.wait_for_function(READY)
    check('Cold read contains only committed intervals and no estimates',p.evaluate("""cues=>{
        const track=PulseApp.song.scene.faceTrack;
        return !track.speech&&!track.candidates&&track.visemes.every(c=>!('clear' in c))&&
               JSON.stringify(track.visemes)===JSON.stringify(cues);
    }""",cues))
