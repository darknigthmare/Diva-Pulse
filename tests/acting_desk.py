"""Isolated guide audition, alignment editing, per-channel binding and persistence."""
from project_http import project,check,OUT,READY
import json
from voice_cues import guide


def seek(page,t):
    page.locator('#faceCursor25').fill(str(t))
    page.locator('#faceCursor25').dispatch_event('input')


def setup(page,load=False):
    page.evaluate("""async load=>{
        const a=PulseApp;
        await a.showView('settings');
        if(load){
            const zip=await (await fetch('examples/couture/Defile.zip')).blob();
            await a.importMMDFiles([new File([zip],'Defile.zip')]);
            await a.showView('settings');
        }
        a.openFaceTrack();
    }""",load)
    page.wait_for_function("""()=>{
        const el=document.querySelector('#faceStage25');
        return el?.getContext('2d').getImageData(320,135,1,1).data[3]===255;
    }""")


def upload(page,name,text):
    page.set_input_files('#phoneFile',{'name':name,'mimeType':'text/plain','buffer':text.encode()})


def capture(page,name):
    page.evaluate("""()=>{document.querySelector('.acting-split').scrollIntoView({block:'start'});}""")
    page.screenshot(path=OUT/name)


with project(1230,850) as p:
    setup(p,True)
    check('Face camera renders a detailed, isolated shot while the background stage is idle in Settings',
        p.evaluate("""()=>{
            const s=PulseApp.stage;
            return s.director.models[0].faceFrame?.index>=0&&s.eye[2]-s.target[2]<2.1&&s.gl.getError()===0;
        }"""))
    p.set_input_files('#faceGuide25',{'name':'isolated.wav','mimeType':'audio/wav','buffer':guide()})
    p.wait_for_function('!PulseApp.busy')
    p.select_option('#faceSpeed','.5')
    p.click('#faceListen')
    p.wait_for_function('PulseApp.facePreviewTime>.05')
    check('Half-speed isolated playback advances only the face preview clock',
        p.evaluate("""()=>document.querySelector('#faceListen').innerText.includes('Arrêter')&&
            !PulseApp.audio.playing&&!PulseApp.song.scene.faceTrack"""))
    p.click('#faceListen')
    p.click('#phoneticPanel summary')
    upload(p,'phrase.lab','0 1200000 M\n1200000 3400000 AY1\n3400000 6000000 F\n6000000 7900000 EH\n')
    p.wait_for_function('!document.querySelector("#phoneAccept").disabled')
    p.click('#phoneAccept')
    check('HTK closures, vowels and labiodentals imported to a private draft',
        p.evaluate("PulseApp.stage.faceTrack.visemes.map(v=>v.vowel).join(' ')==='MBP A FV E'&&!PulseApp.song.scene.faceTrack"))
    upload(p,'conflict.txt','0 .45 A\n.88 1.03 L\n')
    p.wait_for_function('document.querySelector("#phoneSummary").innerText.includes("1 sur 2")')
    p.click('#phoneAccept')
    upload(p,'bad.txt','0 .8 A\n.1 .2 F\n')
    p.wait_for_function('document.querySelector("#phoneSummary").innerText.includes("superposés")')
    check('One free interval accepted, conflicts skipped and malformed input isolated',
        p.locator('#phoneAccept').is_disabled() and p.locator('#visemeList option').count()==5)
    p.select_option('#visemeList',index=1)
    p.select_option('#phoneBoundary','to')
    p.click('#phoneLater')
    check('Protected neighbour stays intact on overlap',
        'chevauch' in p.inner_text('#visemeStatus') and p.evaluate('PulseApp.stage.faceTrack.visemes[1].to===.34'))
    p.check('#phoneLink')
    p.click('#phoneLater')
    check('Linked boundaries advance by exactly one VMD frame',
        p.evaluate("""()=>{const v=PulseApp.stage.faceTrack.visemes;
        return Math.abs(v[1].to-.34-1/30)<1e-10&&v[1].to===v[2].from;}"""))
    p.click('#actingPanel summary')
    p.check('#actingAuto')
    p.check('#faceBlink25')
    for t,mood,direction in [(.5,'focus','-0.8'),(1.5,'joy','0.7')]:
        seek(p,t)
        p.select_option('#actingEmotion',mood)
        p.fill('#actingHorizontal',direction)
        p.click('#actingSet')
    p.click('#mappingPanel summary')
    p.select_option('#actingChannel','FV')
    p.select_option('#actingMorph','い')
    p.select_option('#actingChannel','focus')
    p.select_option('#actingMorph','笑い')
    seek(p,.43)
    p.wait_for_function("""PulseApp.stage.director.models[0].faceDiagnostic?.mouth==='い'""")
    check('Japanese PMX channel visible, action keys and shutter rate retained',
        p.evaluate("""()=>{
            const f=PulseApp.stage.faceTrack;
            return f.version===28&&f.blink&&f.acting.keys.length===2&&f.acting.auto&&f.channels.focus==='笑い';
        }"""))
    with p.expect_download() as downloaded:
        p.click('#faceExport25')
    data=json.loads(downloaded.value.path().read_bytes())
    check('Portable JSON carries facial acting without the private audio reference',
        data['version']==28 and data['track']['sourceAsset'] is None and data['track']['channels']['FV']=='い')
    p.click('#faceCancel25')
    p.evaluate('PulseApp.faceDraftWrite')
    check('Closing releases portrait, audition and clock',
        p.evaluate('!PulseApp.actingDesk&&PulseApp.facePreviewTime===null&&!PulseApp.song.scene.faceTrack'))
    p.reload();p.wait_for_function(READY);setup(p)
    p.click('#faceRecover26')
    p.click('#faceSave25')
    p.wait_for_function('!PulseApp.busy&&!document.querySelector("#modal").open')
    p.reload();p.wait_for_function(READY);setup(p)
    check('Restored draft commits the exact track and real guide blob',
        p.evaluate("""async expected=>{
            const f=PulseApp.song.scene.faceTrack,a=await PulseApp.store.get('assets',f.sourceAsset);
            return a.kind==='face-guide'&&a.blob.size>1000&&JSON.stringify({...f,sourceAsset:null})===JSON.stringify(expected);
        }""",data['track']))
    p.click('#actingPanel summary')
    p.select_option('#actingKeys',index=1)
    p.click('#actingRemove')
    p.set_input_files('#faceImport25',{'name':'sample.pulseface.json','mimeType':'application/json',
        'buffer':json.dumps(data).encode()})
    p.wait_for_function('!PulseApp.busy&&document.querySelector("#actingKeys").options.length===2')
    check('Reimport restores expressions, drops guide playback and leaves saved scene intact',
        p.locator('#faceListen').is_disabled() and p.evaluate('!!PulseApp.song.scene.faceTrack.sourceAsset'))
    seek(p,.2)
    capture(p,'visage-studio.png')
    for width in [390,320]:
        p.set_viewport_size(dict(width=width,height=820))
        check(str(width)+'px phone controls stay inside the dialog',p.evaluate("""()=>{
            const d=document.querySelector('#modal');
            return d.scrollWidth<=d.clientWidth+1&&[...d.querySelectorAll('button,select,input')].filter(
                el=>el.getClientRects().length).every(el=>el.getBoundingClientRect().right<=d.getBoundingClientRect().right+1);
        }"""))
    capture(p,'visage-mobile.png')
