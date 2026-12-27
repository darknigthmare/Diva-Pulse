"""GAME-06. Earn and play tours, then transfer records to a clean browser."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from scene_http import serve_build


READY = 'window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy'


def career(p, values):
    p.locator('#careerButton').click()
    cards = p.locator('#careerMissions article')
    assert cards.count() == 4
    assert cards.evaluate_all('rows=>rows.map(r=>r.querySelector("progress").value)') == values
    expected = [n == goal for n,goal in zip(values,[1,2,3,5])]
    assert cards.evaluate_all('rows=>rows.map(r=>r.dataset.unlocked==="true")') == expected
    assert p.locator('#careerMissions .primary').count() == sum(expected)
    return cards


def check(browser, url):
    errors = []
    def page():
        p = browser.new_page()
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.goto(url)
        p.wait_for_function(READY)
        return p

    p = page()
    p.evaluate("""async()=>{
        const a=PulseApp;
        await a.audio.init();
        Object.assign(a.settings,{hitSound:false,useVideo:false,graphicsQuality:0});
        a.applySettings();
        for(const [i,song] of a.songs.entries()){
            song.title='<i>Scène</i> '+(i+1);
            song.charts=PulseCore.DIFFICULTIES.map((difficulty,j)=>PulseCore.validateChart({
                id:'fixture-'+j,title:'Tour',difficulty,
                notes:Array.from({length:5},(_,k)=>({id:String(k),time:2+k*.5,lane:0}))
            }));
            await a.store.put('songs',song);
            a.buffers.set(song.id,a.audio.ctx.createBuffer(1,6*a.audio.ctx.sampleRate,a.audio.ctx.sampleRate));
        }
        a.renderLibrary();
        window.perform=async(cools=5)=>{
            a.audio.pause();
            if(cools>=0)for(let k=0;k<5;k++){
                a.audio.pausedAt=2+k*.5+(k<cools?0:.05);
                a.pressSource('test',0);a.audio.pausedAt+=.01;a.releaseSource('test');
            }
            a.audio.pausedAt=4.5;
            const done=await a.finish();
            return done.result.score;
        };
        window.take=async(i,j,cools=5,assisted=false)=>{
            await a.showView('library');
            await a.selectSong(a.songs[i].id);
            a.difficulty=PulseCore.DIFFICULTIES[j];a.selectedChartId='fixture-'+j;
            a.settings.noFail=assisted;
            await a.startGame('play');
            const score=await perform(cools);
            a.settings.noFail=false;
            await a.showView('library');
            return score;
        };
    }""")
    assert p.evaluate('take(0,0,5,true)') == 5000
    cards = career(p,[0,0,0,0])
    assert cards.locator('i').count() == 0
    assert len(set(cards.locator('button').all_inner_texts())) == 4
    assert p.evaluate("document.activeElement===document.querySelector('#careerMissions button')")
    p.keyboard.press('Enter')
    p.wait_for_function("!PulseApp.busy && document.activeElement.id==='playButton'")
    assert p.evaluate("PulseApp.chart.difficulty==='EASY'")
    assert p.evaluate('take(0,0,0)') == 3750
    cards = career(p,[1,0,0,1])
    assert cards.first.locator('li').count() == 3
    p.keyboard.press('Escape')
    print('PASS No assisted unlock, keyboard target and first playable tour')

    assert p.evaluate('take(0,1,1)') == 4000
    assert p.evaluate('take(0,2)') == 5000
    cards = career(p,[1,1,1,3])
    cards.nth(1).locator('button').click()
    p.wait_for_function('!PulseApp.busy && PulseApp.song===PulseApp.songs[1]')
    assert p.evaluate('take(1,3,1)') == 4000
    cards = career(p,[1,2,1,4])
    assert cards.nth(1).locator('li').count() == 2
    p.evaluate("""()=>{
        const a=PulseApp;
        window.realStart=a.startGame;
        a.startGame=async()=>false;
    }""")
    cards.nth(1).locator('button').click()
    p.wait_for_function('!PulseApp.busy')
    assert p.evaluate("""()=>{
        const a=PulseApp;
        a.startGame=realStart;
        return !a.activeSetlist&&!a.queueLaunching&&a.song===a.songs[1]&&a.chart.id==='fixture-3';
    }""")
    cards = career(p,[1,2,1,4])
    cards.nth(1).locator('button').click()
    for i,level in enumerate(['HARD','EXTREME']):
        p.wait_for_function("!PulseApp.busy && PulseApp.view==='game'")
        assert p.evaluate('PulseApp.activeSetlist.index') == i
        assert p.evaluate('PulseApp.gameChart.difficulty') == level
        assert p.evaluate('PulseApp.mode==="play" && PulseApp.songs.indexOf(PulseApp.song)') == i
        assert p.evaluate('perform()') == 5000
        assert ('Manche 1/2' if i==0 else 'Tournée remportée') in p.locator('#tourResult').inner_text()
        assert p.locator('#setlistNext').is_visible() == (i==0)
        if i==0:
            p.locator('#watchReplay').click()
            p.wait_for_function("!PulseApp.busy && PulseApp.mode==='replay' && PulseApp.view==='game'")
            p.evaluate("""async()=>{
                const a=PulseApp;
                a.audio.pause();a.advanceReplay(4.5);a.audio.pausedAt=4.5;
                await a.finish();
            }""")
            assert p.locator('#tourResult').count() == 0
            assert p.evaluate('PulseApp.activeSetlist.clears') == [True]
            for refusal in ['throw','cancel']:
                p.evaluate("""refusal=>{
                    PulseApp.startGame=async()=>{
                        if(refusal==='throw')throw Error('QA audio indisponible');
                        return false;
                    };
                }""", refusal)
                p.locator('#setlistNext').click()
                p.wait_for_function('!PulseApp.busy')
                assert p.evaluate("""()=>{
                    const a=PulseApp;
                    return a.activeSetlist.index===0&&!a.queueLaunching&&a.view==='results'&&
                        a.song===a.songs[0]&&a.chart.id==='fixture-2';
                }""")
                assert p.locator('#setlistNext').is_visible()
            p.evaluate("""()=>{
                PulseApp.startGame=realStart;
                const next=document.getElementById('setlistNext');
                next.click();next.click();
            }""")
    p.evaluate("document.getElementById('setlistNext').click()")
    p.wait_for_function('!PulseApp.busy')
    assert p.evaluate("PulseApp.activeSetlist.index===1 && PulseApp.view==='results'")
    print('PASS Cancelled opener, rejected and cancelled advance, double activation and end of queue')
    p.locator('#retryButton').click()
    p.wait_for_function("!PulseApp.busy && PulseApp.view==='game'")
    assert p.evaluate('perform(-1)') == 0
    assert 'Tournée terminée · 1/2' in p.locator('#tourResult').inner_text()
    p.locator('#resultGoal').click()
    p.locator('#pathCareer').click()
    assert p.locator('#careerCounter').inner_text().startswith('2/4')
    p.keyboard.press('Escape')
    print('PASS Multiple variants count once, Double affiche plays two earned charts on request')

    assert p.evaluate('take(2,4)') == 5000
    cards = career(p,[1,2,3,5])
    assert cards.nth(2).locator('li').count() == 3
    assert cards.nth(3).locator('li').count() == 5
    assert cards.locator('i').count() == 0
    for w,h in [(1280,920),(390,844),(800,520),(320,568)]:
        p.set_viewport_size({'width':w,'height':h})
        assert p.locator('#modal').evaluate("m=>m.scrollWidth<=m.clientWidth+1&&m.offsetWidth<=innerWidth")
        if os.getenv('PULSE_QA_DIR'):
            p.screenshot(path=str(Path(os.environ['PULSE_QA_DIR'])/f'career-{w}.png'))
    p.keyboard.press('Escape')
    p.evaluate("PulseApp.settings.judgmentProfile='precision';PulseApp.renderLibrary()")
    career(p,[0,0,0,0])
    p.keyboard.press('Escape')
    p.evaluate("PulseApp.settings.judgmentProfile='standard';PulseApp.chart.offset=.1")
    career(p,[1,2,2,4])
    p.keyboard.press('Escape')
    p.evaluate("PulseApp.chart.offset=0;PulseApp.scores.find(r=>r.songId===PulseApp.song.id).score+=9999")
    career(p,[1,2,2,4])
    print('PASS Four tours, four viewport widths, signature, score consistency and profile isolation')

    p.reload()
    p.wait_for_function(READY)
    career(p,[1,2,3,5])
    with p.expect_download() as download:
        p.locator('#careerExport').click()
    archive = download.value
    file = {'name':archive.suggested_filename,'mimeType':'application/octet-stream',
            'buffer':archive.path().read_bytes()}
    p.close()
    q=page()
    for restore in [False,True,True]:
        q.locator('#backupInput').set_input_files(file)
        q.wait_for_function("document.getElementById('modal').open && !!document.getElementById('confirmRestore') && !PulseApp.busy")
        q.locator('#restoreScores').set_checked(restore)
        q.locator('#confirmRestore').click()
        q.wait_for_function("!document.getElementById('modal').open && !PulseApp.busy")
        career(q,[1,2,3,5] if restore else [0,0,0,0])
        assert ('3/3' if restore else '0/3') in q.locator('#modalContent .eyebrow').inner_text()
        q.keyboard.press('Escape')
    assert not errors, errors
    print('PASS IndexedDB, clean-context bundle import, optional records and duplicate demo protection')


if __name__ == '__main__':
    with serve_build() as url, sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
            args=['--disable-webgl','--autoplay-policy=no-user-gesture-required'])
        check(browser,url)
        browser.close()
