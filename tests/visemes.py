"""HTTP test of explicit vowel cues, recovery and local commits."""
import json
import os
from playwright.sync_api import sync_playwright
from scene_http import serve_build


def check(page, url):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url)
    boot = 'window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy'
    page.wait_for_function(boot)
    charts = page.evaluate("""async()=>{
        await PulseApp.showView("settings");
        PulseApp.openFaceTrack();
        return JSON.stringify(PulseApp.song.charts);
    }""")
    page.locator('#visemePanel summary').click()
    page.locator('#visemeAdd').click()
    assert page.locator('#faceMode25').input_value() == 'viseme'
    page.locator('#visemeVowel').select_option('I')
    page.locator('#visemeAdd').click()
    assert 'chevauchent' in page.locator('#visemeStatus').inner_text()
    page.locator('#visemeFrom').fill('0.2')
    page.locator('#visemeTo').fill('0.4')
    page.locator('#visemeAdd').click()
    page.locator('#visemeVowel').select_option('U')
    page.locator('#visemeReplace').click()
    assert page.locator('#visemeList option').count() == 2
    assert page.evaluate('PulseApp.stage.faceTrack.visemes[1].vowel === "U"')
    page.locator('#faceCancel25').click()
    page.evaluate('PulseApp.faceDraftWrite')
    assert page.evaluate('!PulseApp.song.scene.faceTrack?.visemes')
    page.reload()
    page.wait_for_function(boot)
    page.evaluate('async()=>{await PulseApp.showView("settings");PulseApp.openFaceTrack()}')
    page.locator('#faceRecover26').click()
    assert page.locator('#visemeList option').count() == 2
    with page.expect_download() as downloaded:
        page.locator('#faceExport25').click()
    saved = downloaded.value.path()
    data = json.loads(saved.read_text())
    assert data['version'] == 26 and data['track']['visemes'][1]['vowel'] == 'U'
    page.locator('#visemeRemove').click()
    assert page.locator('#visemeList option').count() == 1
    page.locator('#faceImport25').set_input_files({
        'name':'sample.pulseface.json', 'mimeType':'application/json', 'buffer':saved.read_bytes()})
    page.wait_for_function('!PulseApp.busy && document.getElementById("visemeList").length===2')
    page.locator('#faceSave25').click()
    page.wait_for_function('!PulseApp.busy && !document.getElementById("modal").open')
    assert page.evaluate("""async expected=>{
        const app=PulseApp;
        const s=await app.store.get('songs',app.song.id);
        const d=await app.store.get('settings','face-draft:'+s.id);
        return d.discarded && JSON.stringify(s.scene.faceTrack)===JSON.stringify(expected);
    }""", data['track'])
    page.reload()
    page.wait_for_function(boot)
    assert page.evaluate('PulseApp.stage.faceTrack.visemes.map(v=>v.vowel).join("")==="AU"')
    assert page.evaluate('JSON.stringify(PulseApp.song.charts)') == charts
    assert not errors, errors
    print('PASS Vowel creation, overlap rejection, edit, recovery, removal, JSON roundtrip, commit and reload')
    assert page.evaluate("""async()=>{
        await PulseApp.showView("settings");
        const c=document.createElement('canvas');
        c.style='width:640px;height:360px;position:fixed;left:-2000px';
        document.body.append(c);
        const stage=new PulseStage.Stage(c);
        if(!stage.available)throw Error('WebGL2 required');
        stage.cinematicLighting=false;
        stage.cameraMode='close';
        const frames=[];
        for(const vowel of PulseFace.VOWELS){
            stage.faceTrack=PulseFace.validate({mode:'viseme',duration:2,visemes:[{from:0,to:1,vowel}]});
            stage.render(.5,120,{preview:true});
            const gl=stage.gl,bytes=new Uint8Array(c.width*c.height*4);
            gl.readPixels(0,0,c.width,c.height,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
            if(gl.getError()||frames.some(frame=>frame.every((v,i)=>v===bytes[i])))return false;
            frames.push(bytes);
        }
        return frames.length===5;
    }""")
    print('PASS A E I O U produce five distinct WebGL images at the same instant')


if __name__ == '__main__':
    with serve_build() as url, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH', '/usr/bin/chromium'),
            args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        check(browser.new_page(device_scale_factor=1, viewport={'width':720,'height':520}), url)
        browser.close()
