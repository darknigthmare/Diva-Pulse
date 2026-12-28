"""GAME-06. Live goals follow committed records and survive bundle imports."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from scene_http import serve_build


def check(p, url):
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(url)
    boot = 'window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy'
    p.wait_for_function(boot)
    p.evaluate("""async()=>{
        const a=PulseApp;
        await a.audio.init();
        const charts=['HARD','NORMAL','NORMAL'].map((difficulty,i)=>PulseCore.validateChart({
            id:'track-'+i,title:'<i>Variante</i> '+i,difficulty,
            notes:Array.from({length:5},(_,k)=>({id:String(k),time:1+k*.5,lane:0}))
        }));
        const song={...structuredClone(a.song),id:'goals',title:'Parcours QA',duration:5,charts};
        await a.store.put('songs',song);
        a.songs.push(song);await a.selectSong(song.id);
        Object.assign(a.settings,{hitSound:false,useVideo:false,graphicsQuality:0});
        a.applySettings();
        a.buffers.set(song.id,a.audio.ctx.createBuffer(1,5*a.audio.ctx.sampleRate,a.audio.ctx.sampleRate));
        window.take=async(cools,mode='play',noFail=false)=>{
            await a.showView('library');
            a.settings.noFail=noFail;
            if(mode==='replay')a.pendingReplay=structuredClone(a.lastReplay);
            await a.startGame(mode,mode==='practice'?{from:0,to:4,rate:1,loop:false,countClicks:false}:null);
            a.audio.pause();
            if(mode==='replay')a.advanceReplay(3.5);
            else if(mode==='autoplay')a.engine.update(3.5,true);
            else if(cools>=0)for(let k=0;k<5;k++){
                a.audio.pausedAt=1+k*.5+(k<cools?0:.05);
                a.pressSource('test',0);a.audio.pausedAt+=.01;a.releaseSource('test');
            }
            a.audio.pausedAt=3.5;
            const done=await a.finish();
            return [done.result.score,done.newRecord];
        };
    }""")
    entry = p.locator('#liveGoal')
    result = p.locator('#resultGoal')
    title = p.locator('#modalContent h2')
    assert entry.get_attribute('data-tier') == '0'
    entry.click()
    assert title.inner_text() == 'PREMIÈRE SCÈNE'
    p.keyboard.press('Escape')
    assert p.evaluate('take(-1)') == [0, False]
    assert result.get_attribute('data-tier') == '0'
    assert p.evaluate('take(0)') == [3750, True]
    assert result.get_attribute('data-tier') == '1' and '250 pts' in result.inner_text()
    result.click()
    assert title.inner_text() == 'ARTISTE LIVE'
    p.keyboard.press('Escape')
    assert p.evaluate('take(1)') == [4000, True]
    assert result.get_attribute('data-tier') == '2' and '750 pts' in result.inner_text()
    print('PASS First clear, bronze and exact silver threshold from actual judgments')

    for args in ["5,'replay'", "5,'play',true", "5,'practice'", "5,'autoplay'"]:
        assert not p.evaluate('take('+args+')')[1]
        assert result.count() == 0
    assert p.evaluate('''async()=>PulseApp.scores.length===1 && PulseApp.scores[0].score===4000 &&
        (await PulseApp.store.all('scores'))[0].score===4000''')
    assert p.evaluate("""async()=>{
        const a=PulseApp,put=a.store.put;
        a.store.put=async function(store,...args){
            if(store==='scores')throw Error('QA refusal');
            return put.call(this,store,...args);
        };
        try{return await take(5);}finally{a.store.put=put;}
    }""") == [5000, False]
    assert result.get_attribute('data-tier') == '2' and 'non enregistré' in result.inner_text()
    assert p.evaluate('take(4)') == [4750, True]
    assert result.get_attribute('data-tier') == '3'
    assert p.evaluate('take(0)') == [3750, False]
    assert result.get_attribute('data-tier') == '3' and 'conservé' in result.inner_text()
    print('PASS No assisted rewards or false promotion after refusal, gold survives a weaker take')

    result.focus()
    p.keyboard.press('Enter')
    assert title.inner_text() == 'TÊTE D’AFFICHE'
    rows = p.locator('#pathCharts button')
    assert rows.count() == 3 and p.locator('#pathCharts i').count() == 0
    assert p.evaluate("document.activeElement.getAttribute('aria-current')==='true'")
    assert [row.get_attribute('data-tier') for row in rows.all()] == ['3','0','0']
    for w,h in [(1280,900),(390,844),(800,520),(320,568)]:
        p.set_viewport_size({'width':w,'height':h})
        assert p.locator('#modal').evaluate("m=>m.scrollWidth<=m.clientWidth+1&&m.offsetWidth<=innerWidth")
        if os.getenv('PULSE_QA_DIR'):
            p.screenshot(path=str(Path(os.environ['PULSE_QA_DIR'])/f'goals-{w}.png'))
    p.keyboard.press('Tab')
    p.keyboard.press('Enter')
    p.wait_for_function("!PulseApp.busy && PulseApp.view==='library' && PulseApp.chart.id==='track-2'")
    assert p.evaluate("document.activeElement.id==='playButton'")
    assert entry.get_attribute('data-tier') == '0'
    p.evaluate("PulseApp.selectedChartId='track-1';PulseApp.renderLibrary()")
    assert entry.get_attribute('data-tier') == '3'
    p.evaluate("PulseApp.settings.judgmentProfile='precision';PulseApp.renderLibrary()")
    assert entry.get_attribute('data-tier') == '0'
    p.evaluate("PulseApp.settings.judgmentProfile='standard';PulseApp.chart.offset=.1;PulseApp.renderLibrary()")
    assert entry.get_attribute('data-tier') == '0'
    print('PASS Keyboard route, four viewport widths, variant, signature and profile isolation')

    assert p.evaluate("""async()=>{
        const a=PulseApp;
        a.selectedChartId='track-2';
        a.chart.offset=-1.1;
        await a.startGame('play');
        a.audio.pause();
        for(let i=1;i<5;i++){
            a.audio.pausedAt=1+i*.5-1.1;
            a.pressSource('test',0);a.audio.pausedAt+=.01;a.releaseSource('test');
        }
        a.audio.pausedAt=3.5;
        const done=await a.finish();
        return [done.result.total,done.result.score];
    }""") == [4,4000]
    assert result.get_attribute('data-tier') == '3'
    print('PASS A negative offset counts the four playable notes, excluding the skipped note')

    p.evaluate("""()=>{
        const a=PulseApp;
        a.song.charts.find(c=>c.id==='track-1').offset=0;
        a.difficulty='HARD';
        a.selectedChartId='track-0';
    }""")
    assert p.evaluate('take(5)') == [5000, True]
    result.click()
    assert title.inner_text() == 'TOUT EN OR'
    assert p.locator('#pathCharts [data-tier="3"]').count() == 3
    print('PASS All four titles unlock across difficulties and chart variants')

    p.reload()
    p.wait_for_function(boot)
    p.evaluate("PulseApp.selectSong('goals')")
    assert entry.get_attribute('data-tier') == '3'
    entry.click()
    with p.expect_download() as download:
        p.locator('#pathExport').click()
    archive = download.value
    assert archive.suggested_filename.endswith('.pulsebundle')
    file = {'name':archive.suggested_filename,'mimeType':'application/octet-stream',
            'buffer':archive.path().read_bytes()}
    for restore in [True,False]:
        p.wait_for_function('!PulseApp.busy')
        p.locator('#backupInput').set_input_files(file)
        p.wait_for_function("!!document.getElementById('confirmRestore') && !PulseApp.busy")
        p.locator('#restoreScores').set_checked(restore)
        p.locator('#confirmRestore').click()
        p.wait_for_function("!document.getElementById('modal').open && !PulseApp.busy")
        restored = p.evaluate("""async()=>{
            const a=PulseApp,s=a.songs.filter(s=>s.title==='Parcours QA').at(-1);
            await a.selectSong(s.id);
            return s.id;
        }""")
        assert restored!='goals'
        assert entry.get_attribute('data-tier') == ('3' if restore else '0')
    assert not errors, errors
    print('PASS IndexedDB reload and exported .pulsebundle copies with and without records')


if __name__ == '__main__':
    with serve_build() as url, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
            args=['--disable-webgl','--autoplay-policy=no-user-gesture-required'])
        check(browser.new_page(), url)
        browser.close()
