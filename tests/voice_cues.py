"""HTTP test using an original, non-musical synthetic guide."""
import io
import math
import os
import struct
import wave
from playwright.sync_api import sync_playwright
from scene_http import serve_build


def guide():
    out = io.BytesIO()
    with wave.open(out, 'wb') as audio:
        audio.setparams((1, 2, 16000, 0, 'NONE', 'not compressed'))
        for low, high in [(750, 1375), (500, 2000), (250, 2375), (500, 1000), (250, 750)]:
            for i in range(5120):
                t = 2*math.pi*i/16000
                sample = 800*math.sin(125*t)+7000*math.sin(low*t)+4500*math.sin(high*t)
                audio.writeframesraw(struct.pack('<h', int(sample)))
            audio.writeframesraw(bytes(2560))
    return out.getvalue()


def check(page, url):
    errors, workers = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('worker', lambda worker: workers.append(worker.url))
    page.goto(url)

    def start():
        page.wait_for_function('window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy')
        page.evaluate('async()=>{await PulseApp.showView("settings");PulseApp.openFaceTrack()}')

    start()
    page.locator('#visemePanel summary').click()
    page.locator('#visemeVowel').select_option('I')
    page.locator('#visemeAdd').click()
    page.locator('#faceEmotion').select_option('joy')
    before = len(workers)
    page.locator('#faceGuide25').set_input_files({'name':'resonances.wav','mimeType':'audio/wav','buffer':guide()})
    page.wait_for_function('!PulseApp.busy')
    assert len(workers) > before and workers[-1].startswith('blob:')
    choices = page.locator('#voiceList option')
    assert [s[-1] for s in choices.all_text_contents()] == list('EIOU')
    assert page.locator('#faceMode25').input_value() == 'viseme'
    assert page.locator('#visemeList option').count() == 1
    assert page.evaluate('!PulseApp.song.scene.faceTrack')
    assert page.locator('#modal').evaluate('d=>d.scrollWidth<=d.clientWidth+1')
    page.locator('#voiceAccept').click()
    assert choices.count() == 3
    page.locator('#visemeVowel').select_option('A')
    page.locator('#visemeReplace').click()
    page.locator('#faceCancel25').click()
    page.evaluate('PulseApp.faceDraftWrite')
    page.reload()
    start()
    page.locator('#faceRecover26').click()
    assert page.locator('#faceEmotion').input_value() == 'joy'
    assert page.locator('#visemeList option').count() == 2
    assert choices.count() == 0
    page.locator('#voiceScan').click()
    page.wait_for_function('!PulseApp.busy')
    assert [s[-1] for s in choices.all_text_contents()] == list('IOU')
    page.locator('#voiceAcceptAll').click()
    page.locator('#faceSave25').click()
    page.wait_for_function('!PulseApp.busy && !document.getElementById("modal").open')
    page.reload()
    start()
    assert page.evaluate("""async()=>{
        const a=PulseApp,f=a.song.scene.faceTrack;
        const guide=await a.store.get('assets',f.sourceAsset);
        return f.visemes.map(v=>v.vowel).join('')==='IAIOU' && f.emotion==='joy'
            && f.visemes[0].to===.2 && f.version===27 && guide.kind==='face-guide';
    }""")
    assert not errors, errors
    print('PASS Local Worker estimates, protected manual cue, individual review, correction, recovery, rescan, bulk review, commit, reload')


if __name__ == '__main__':
    with serve_build() as url, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
            args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        check(browser.new_page(device_scale_factor=1,viewport={'width':390,'height':844}), url)
        browser.close()
