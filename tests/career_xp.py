"""GAME-06. Real normal takes with a controlled UTC date, including an archive transfer."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from scene_http import serve_build


READY = 'window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy'


def check(browser, url):
    errors = []

    def page():
        p = browser.new_page()
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.add_init_script('window.day=21000; Date.now=()=>window.day*86400000+1')
        p.goto(url)
        p.wait_for_function(READY)
        return p

    p = page()
    p.evaluate("""async()=>{
        const a=PulseApp;
        await a.audio.init();
        Object.assign(a.settings,{hitSound:false,useVideo:false,graphicsQuality:0});
        a.applySettings();
        const s=a.song;
        s.charts=['NORMAL','NORMAL','HARD'].map((difficulty,j)=>PulseCore.validateChart({
            id:'xp-'+j,title:'XP '+j,difficulty,
            notes:Array.from({length:5},(_,k)=>({id:String(k),time:1+k*.5,lane:0}))
        }));
        await a.store.put('songs',s);
        a.buffers.set(s.id,a.audio.ctx.createBuffer(1,6*a.audio.ctx.sampleRate,a.audio.ctx.sampleRate));
        a.renderLibrary();
        window.playXP=async(j,cools,assisted=false)=>{
            await a.showView('library');
            a.difficulty=s.charts[j].difficulty;
            a.selectedChartId=s.charts[j].id;
            a.settings.noFail=assisted;
            await a.startGame('play');
            a.audio.pause();
            for(let k=0;k<5;k++){
                a.audio.pausedAt=1+k*.5+(k<cools?0:.05);
                a.pressSource('test',0);a.audio.pausedAt+=.01;a.releaseSource('test');
            }
            a.audio.pausedAt=3.5;
            await a.finish();
            a.settings.noFail=false;
            return Number(document.getElementById('careerResult')?.dataset.xp??-1);
        };
    }""")
    assert p.locator('#careerButton').get_attribute('data-xp') == '0'
    assert p.evaluate('playXP(0,5,true)') == -1
    assert p.evaluate('playXP(0,0)') == 75
    assert '+25 XP' in p.locator('#careerResult').inner_text()
    assert p.evaluate('playXP(0,0)') == 75
    assert p.evaluate('playXP(0,1)') == 100
    assert p.evaluate('playXP(1,5)') == 125
    assert p.evaluate('playXP(0,5)') == 125
    print('PASS No assisted XP, bronze to gold, duplicate variants and one daily reward')

    p.locator('#careerResult').click()
    assert p.locator('#careerDaily').get_attribute('data-done') == 'true'
    p.locator('#careerCloset summary').click()
    assert p.locator('#careerLooks button:disabled').count() == 3
    aurora=p.locator('#careerLooks [data-look="Aurore"]')
    aurora.click()
    p.wait_for_function("!PulseApp.busy && document.querySelector('#careerButton').dataset.look==='Aurore'")
    assert aurora.get_attribute('aria-pressed') == 'true'
    assert p.locator('#careerResult').get_attribute('data-look') == 'Aurore'
    for w,h in [(1280,920),(390,844),(320,568)]:
        p.set_viewport_size({'width':w,'height':h})
        assert p.locator('#modal').evaluate("m=>m.scrollWidth<=m.clientWidth+1&&m.offsetWidth<=innerWidth")
        if os.getenv('PULSE_QA_DIR'):
            p.screenshot(path=str(Path(os.environ['PULSE_QA_DIR'])/f'career-xp-{w}.png'))
    p.keyboard.press('Escape')
    p.evaluate('window.day++')
    assert p.evaluate('playXP(0,0)') == 125
    assert p.evaluate('playXP(0,5)') == 150
    assert p.evaluate('playXP(0,5)') == 150
    assert p.evaluate('playXP(2,5)') == 250
    assert p.evaluate('PulseApp.settings.careerDays_standard.length') == 2
    print('PASS Equipped frame, three widths, UTC rollover and repeat success below or at the target')

    p.evaluate("PulseApp.settings.judgmentProfile='precision'")
    assert p.evaluate('playXP(0,0)') == 50
    assert p.locator('#careerResult').get_attribute('data-look') == 'Pulse'
    p.evaluate("PulseApp.settings.judgmentProfile='standard';window.day++")
    assert p.evaluate("""async()=>{
        const a=PulseApp,put=a.store.put;
        a.store.put=async function(store,row){
            if(store==='settings'&&row.id==='preferences')throw Error('QA refusal');
            return put.call(this,store,row);
        };
        try{return await playXP(0,5);}finally{a.store.put=put;}
    }""") == 250
    assert p.evaluate('playXP(0,5)') == 275
    assert p.evaluate("PulseApp.settings.careerDays_standard.length") == 3
    p.reload()
    p.wait_for_function(READY)
    assert p.locator('#careerButton').get_attribute('data-xp') == '225'
    p.evaluate("window.day=21002;PulseApp.renderLibrary()")
    assert p.locator('#careerButton').get_attribute('data-xp') == '275'
    assert p.locator('#careerButton').get_attribute('data-look') == 'Aurore'
    print('PASS Separate profiles, failed save and retry, persisted frame and future stamps ignored')

    p.locator('#careerButton').click()
    with p.expect_download() as download:
        p.locator('#careerExport').click()
    archive=download.value
    file={'name':archive.suggested_filename,'mimeType':'application/octet-stream',
          'buffer':archive.path().read_bytes()}
    p.close()
    q=page()
    q.evaluate('window.day=21002')
    for records,prefs,xp,look in [(True,False,200,'Pulse'),(True,True,275,'Aurore'),(True,True,275,'Aurore')]:
        q.locator('#backupInput').set_input_files(file)
        q.wait_for_function("document.getElementById('modal').open && !!document.getElementById('confirmRestore') && !PulseApp.busy")
        q.locator('#restoreScores').set_checked(records)
        q.locator('#restorePreferences').set_checked(prefs)
        q.locator('#confirmRestore').click()
        q.wait_for_function("!document.getElementById('modal').open && !PulseApp.busy")
        assert q.locator('#careerButton').get_attribute('data-xp') == str(xp)
        assert q.locator('#careerButton').get_attribute('data-look') == look
    q.evaluate("""()=>{
        const a=PulseApp;
        a.settings.careerDays_standard.push(a.settings.careerDays_standard[0],null,{day:20999,key:'foreign'});
        a.settings.careerLook_standard='Nova';
    }""")
    q.locator('#careerButton').click()
    assert q.locator('#careerIdentity').get_attribute('data-xp') == '275'
    assert q.locator('#careerIdentity').get_attribute('data-look') == 'Pulse'
    assert not errors, errors
    print('PASS Archive transfer with or without preferences, repeat import and invalid evidence')


if __name__ == '__main__':
    with serve_build() as url, sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
            args=['--disable-webgl','--autoplay-policy=no-user-gesture-required'])
        check(browser,url)
        browser.close()
