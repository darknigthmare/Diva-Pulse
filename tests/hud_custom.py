"""HTTP test of optional HUD palettes, thumb layouts and per-lane results."""
import os
from playwright.sync_api import sync_playwright
from scene_http import serve_build


def check(page, url):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url)

    def preferences():
        page.wait_for_function('window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy')
        page.evaluate('PulseApp.showView("settings")')
        page.get_by_role('button', name='HUD', exact=True).click()

    def saved():
        page.wait_for_function('!PulseApp.preferenceWrite && !document.getElementById("hudSkin").disabled')

    preferences()
    assert page.locator('#hudSkin').input_value() == page.locator('#touchLayout').input_value() == 'classic'
    assert not page.locator('#hudDetails').is_checked()
    assert page.evaluate("""()=>{
        const invalid={hudSkin:'unknown',touchLayout:'bad',hudDetails:'yes'};
        const {value,warnings}=PulseQuality.preferences(invalid);
        let refused=false;
        try{PulseQuality.preferences(invalid,{strict:true})}catch{refused=true}
        return refused && warnings.length===3 && value.hudSkin==='classic' && !value.hudDetails && value.touchLayout==='classic';
    }""")
    page.evaluate("""()=>{
        const a=PulseApp,put=a.store.put;
        a.store.put=async function(...args){
            if(args[1]?.hudSkin==='dusk'){a.store.put=put;throw Error('Storage unavailable')}
            return put.apply(this,args);
        };
    }""")
    page.locator('#hudSkin').select_option('dusk')
    saved()
    assert page.locator('#hudSkin').input_value() == 'classic'
    page.locator('#hudSkin').select_option('contrast')
    saved()
    page.locator('#touchLayout').select_option('split')
    saved()
    page.locator('#hudDetails').check()
    saved()
    page.reload()
    preferences()
    assert page.locator('#hudSkin').input_value() == 'contrast'
    assert page.locator('#touchLayout').input_value() == 'split'
    assert page.locator('#hudDetails').is_checked()
    print('PASS Classic defaults, preference validation, failed write rollback and reload')
    snapshot = page.evaluate("""async()=>{
        const a=PulseApp;
        Object.assign(a.settings,{showTouch:true,hitSound:false,earlyLate:true,reduceMotion:true,
            reducedEffects:true,graphicsQuality:0,inputOffset:0,useVideo:false});
        a.applySettings();
        await a.showView('library');
        const chart=PulseCore.validateChart({id:'hud-custom',difficulty:'NORMAL',notes:[
            {id:'a',lane:0,time:1},{id:'b',lane:0,time:1.5},
            {id:'c',lane:4,time:2,type:'slide'},{id:'d',lane:4,time:2.4,type:'chain',duration:.25},
            {id:'e',lane:1,time:3}
        ]});
        a.song.charts=[chart];a.selectedChartId=chart.id;a.difficulty=chart.difficulty;
        await a.startGame('play');
        a.audio.pause();
        for(const [lane,start,end] of [[1,.93,.95],[0,.96,.98],[0,1.52,1.54],[4,2.03,2.7]]){
            a.audio.pausedAt=start;a.pressSource('test',lane);
            a.audio.pausedAt=end;a.releaseSource('test');
        }
        a.audio.pausedAt=3.5;a.engine.update(3.5);
        a.drawLiveHud(performance.now());
        return JSON.stringify([a.engine.result(),a.gameChart,a.replayInputs]);
    }""")
    assert page.locator('#hudCount').inner_text() == '5/5 notes'
    for width,height in [(320,568),(390,844),(568,320),(800,520),(1280,720)]:
        page.set_viewport_size({'width':width,'height':height})
        for skin,layout in [('dusk','large'),('contrast','split')]:
            info = page.evaluate("""([skin,layout])=>{
                const a=PulseApp;
                Object.assign(a.settings,{hudSkin:skin,touchLayout:layout});a.applySettings();
                const pads=[...document.querySelectorAll('#touchControls button')].map(e=>e.getBoundingClientRect());
                const bottom=document.querySelector('.game-bottom').getBoundingClientRect();
                const readouts=document.querySelector('#gameReadouts').getBoundingClientRect();
                return {accent:getComputedStyle(document.getElementById('gameAccuracy')).color,
                    gap:pads[3].left-pads[2].right,side:pads[1].left-pads[0].right,
                    fits:pads.length===6&&pads.every((b,i)=>b.width>=44&&b.height>=48&&b.right<=innerWidth&&b.left>=0
                        &&b.bottom<bottom.top&&b.top>readouts.bottom&&(!i||b.left>pads[i-1].right))};
            }""",[skin,layout])
            assert info['fits'], (width,height,layout,info)
            assert info['accent'] == ('rgb(255, 189, 222)' if skin=='dusk' else 'rgb(255, 228, 119)')
            if layout == 'split':
                assert info['gap'] > info['side'] + 6
    assert page.evaluate('JSON.stringify([PulseApp.engine.result(),PulseApp.gameChart,PulseApp.replayInputs])') == snapshot
    print('PASS Two palettes, both touch layouts on five simulated viewports, stable chart, judgments and input log')
    await_result = page.evaluate("""async()=>{
        const a=PulseApp,done=await a.finish();
        return JSON.stringify(PulseCore.simulateReplay(a.lastReplay))===JSON.stringify(done.result);
    }""")
    assert await_result
    rows = page.locator('#laneReport tbody tr').evaluate_all('rows=>rows.map(r=>Array.from(r.cells,c=>c.textContent).slice(1))')
    assert rows == [['2','2','0','-10,0'],['1','0','1','—'],['2','2','0','+30,0']], rows
    page.set_viewport_size({'width':320,'height':568})
    assert page.locator('#laneReport').evaluate('el=>el.scrollWidth<=el.clientWidth+1')
    page.evaluate('PulseApp.showView("settings")')
    page.locator('#hudReset').click()
    saved()
    assert not page.locator('#hudDetails').is_checked()
    assert page.locator('#game').get_attribute('data-hud-skin') == 'classic'
    assert page.locator('#game').get_attribute('data-touch-layout') == 'classic'
    assert not errors, errors
    print('PASS Signed medians, automatic chain, WRONG, MISS, replay equivalence and reset')


if __name__ == '__main__':
    with serve_build() as url, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
            args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
                  '--autoplay-policy=no-user-gesture-required'])
        check(browser.new_page(reduced_motion='reduce',viewport={'width':720,'height':520}),url)
        browser.close()
