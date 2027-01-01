"""GAME-08/UX-06: contextual pause help, course completion and a refused medal retry.

Use the existing Academy audio and lesson charts with a controlled transport.
No new music is composed and no physical input latency is claimed.
"""
from hashlib import sha256
import json

from project_http import OUT, READY, ROOT, check, project


SETUP = r"""async () => {
    const a=PulseApp;await a.audio.init();
    window.academyTransportStarts=[];
    // Pause the real transport in the same call as play, before any RAF can
    // expire a note while Playwright waits for the lesson UI on a busy runner.
    PulseExtensions.forTarget(a.audio)('play',function(play){
        const result=play();
        if(a.mode==='practice'&&a.practice?.academy){
            a.audio.pause();
            const start={lesson:a.practice.academy,cursor:a.audio.time,from:a.practice.from,
                playing:a.audio.playing,processed:a.engine.processed,misses:a.engine.counts.MISS};
            academyTransportStarts.push(start);
            if(start.playing||!Number.isFinite(start.cursor)||start.cursor>=start.from||start.processed||start.misses)
                throw Error('Academy test transport must stop inside the initial count-in before any judgment');
        }
        return result;
    });
    Object.assign(a.settings,{hitSound:false,useVideo:false,graphicsQuality:0,judgmentProfile:'precision'});
    a.settings.keys[2]='KeyB';a.applySettings();
    const chart=PulseCore.validateChart({id:'academy-pause-test',title:'Techniques',notes:[
        {id:'hold',time:2,lane:0,type:'hold',duration:1.5},{id:'chord',time:2,lane:1},
        {id:'slide',time:3,lane:4,type:'slide'},{id:'link',time:3.25,lane:4,type:'chain',duration:.25},
        {id:'tap',time:4,lane:2}]});
    a.song.charts=[chart];a.selectedChartId=chart.id;a.difficulty=chart.difficulty;
    window.academyScores=async()=>JSON.stringify([a.scores,await a.store.all('scores'),a.v3State.sessions]);
    window.academyFinish=async()=>{
        a.audio.pause();a.engine.update(a.practice.to,true);a.audio.pausedAt=a.practice.to;
        await a.finish();
    };
    window.academyPut=a.store.put;
    window.academyRefuse=()=>{
        a.store.put=async function(store,row){
            if(store==='settings'&&row.id==='v5-state')throw Error('QA medal transaction refused');
            return academyPut.call(this,store,row);
        };
    };
    window.academyGate=()=>{
        window.academyWriteCount=0;window.academyWriteEntered=false;
        a.store.put=async function(store,row){
            if(store==='settings'&&row.id==='v5-state'){
                academyWriteCount++;academyWriteEntered=true;
                await new Promise(resolve=>{window.academyReleaseWrite=resolve;});
            }
            return academyPut.call(this,store,row);
        };
    };
    await a.startGame('play');a.audio.pause();a.audio.pausedAt=1.5;a.pause();
    window.academyOriginalEngine=a.engine;
    window.academyPaused=()=>JSON.stringify({time:a.audio.time,processed:a.engine.processed,
        score:a.engine.score,log:a.engine.log,chart:PulseCore.chartSignature(a.gameChart),
        song:a.song.id,paused:a.paused,view:a.view,mode:a.mode});
    return {paused:academyPaused(),scores:await academyScores()};
}"""


def main():
    proof = dict(test='tests/academy_path.py', checks=[])

    def verified(label, result):
        check(label, result)
        proof['checks'].append(label)

    with project(1100, 780) as page:
        page.set_default_timeout(60_000)
        response = page.reload(wait_until='domcontentloaded')
        page.wait_for_function(READY)
        page.wait_for_function('document.documentElement.dataset.academyReady==="true"')
        served = response.body()
        if (ROOT/'src/academy.js').read_bytes() not in served:
            raise AssertionError('The HTTP build must include the current Academy module')
        proof.update(build=sha256(served).hexdigest(), browser=page.context.browser.version)
        source = page.evaluate(SETUP)
        page.locator('#academyPauseGuide summary').click()
        verified('Pause help follows the chart, remapped controls and captured judgment profile',
                 page.locator('#academyPauseSkills section').evaluate_all('rows=>rows.map(r=>r.dataset.skill)')
                 == ['pulse', 'alternation', 'chords', 'holds', 'slides']
                 and '× · B' in page.locator('#academyPauseKeys').inner_text()
                 and '±25 ms' in page.locator('#academyPauseTiming').inner_text())
        for width, height in [(320, 568), (390, 844), (1100, 780)]:
            page.set_viewport_size(dict(width=width, height=height))
            if not page.locator('#modal').evaluate('m=>m.scrollWidth<=m.clientWidth+1&&m.offsetWidth<=innerWidth'):
                raise AssertionError('Pause guide overflows at '+str(width))
        verified('Reading help neither finishes the take nor changes its clock, score or records',
                 page.evaluate('academyPaused()') == source['paused']
                 and page.evaluate('academyScores()') == source['scores']
                 and page.evaluate('PulseApp.engine===academyOriginalEngine'))
        page.locator('#resumeGame').click()
        page.wait_for_function('!PulseApp.paused&&!document.getElementById("modal").open')
        verified('The existing resume action returns to the same live engine',
                 page.evaluate('PulseApp.view==="game"&&PulseApp.engine===academyOriginalEngine&&PulseApp.mode==="play"'))
        page.evaluate('PulseApp.pause()')
        page.locator('#academyPauseGuide summary').click()
        page.locator('[data-pause-lesson="slides"]').click()
        page.wait_for_function('!PulseApp.busy&&PulseApp.view==="game"&&PulseApp.practice?.academy==="slides"')
        verified('Only the explicit quit-and-try action starts a separate 75 percent drill',
                 page.evaluate('PulseApp.mode==="practice"&&PulseApp.practice.academyDrill&&PulseApp.practice.rate===.75')
                 and page.evaluate('academyScores()') == source['scores'])
        page.evaluate('academyFinish()')
        page.locator('#academyAdvice').wait_for()
        verified('The short drill cannot earn a medal', page.evaluate('!PulseApp.v5State.academy.slides'))
        page.locator('#academyContinue').click()
        page.wait_for_function('!PulseApp.busy&&PulseApp.view==="game"&&PulseApp.practice?.rate===1')
        page.evaluate('academyRefuse();academyFinish()')
        page.locator('#academySaveRetry').wait_for()
        verified('A refused commit preserves old progress and provides an honest retry with technical detail',
                 'À ENREGISTRER' in page.locator('#academyResultTitle').inner_text()
                 and 'non sauvegardée' in page.locator('#academySaveStatus').inner_text()
                 and 'QA medal transaction refused' in page.locator('#academySaveDetail').input_value()
                 and page.locator('#academySaveDetail').get_attribute('readonly') is not None
                 and page.evaluate('async()=>!PulseApp.v5State.academy.slides&&!(await PulseApp.store.get("settings","v5-state"))?.academy?.slides'))
        page.locator('#academySaveRetry').click()
        page.wait_for_function('!PulseApp.busy')
        verified('A second refusal remains retryable without granting the medal',
                 not page.locator('#academySaveRetry').is_disabled()
                 and 'toujours non sauvegardée' in page.locator('#academySaveStatus').inner_text()
                 and page.evaluate('!PulseApp.v5State.academy.slides'))
        page.evaluate('academyGate()')
        page.locator('#academySaveRetry').evaluate('b=>{b.click();b.click()}')
        page.wait_for_function('academyWriteEntered')
        page.evaluate('academyReleaseWrite()')
        page.wait_for_function('!PulseApp.busy&&document.getElementById("academySaveRecovery").hidden')
        verified('Retry commits the same attempt once and restores the next lesson action',
                 page.evaluate('async()=>academyWriteCount===1&&PulseApp.v5State.academy.slides.completed&&PulseApp.v5State.academy.slides.attempts===1&&(await PulseApp.store.get("settings","v5-state")).academy.slides.attempts===1')
                 and 'Suite · 01' in page.locator('#academyContinue').inner_text()
                 and page.evaluate('academyScores()') == source['scores'])
        page.evaluate('()=>{PulseApp.store.put=academyPut}')
        page.locator('#backAcademy').click()
        page.locator('#academyNext').wait_for()
        verified('The learning path recommends the first missing medal and leaves every lesson open',
                 '01 · Trouver' in page.locator('#academyNext').inner_text()
                 and page.locator('[data-lesson]').count() == 6 and page.locator('[data-drill]').count() == 6)

        # A retry may commit its original result after the learner leaves it.
        page.locator('[data-lesson="pulse"]').click()
        page.wait_for_function('!PulseApp.busy&&PulseApp.view==="game"')
        page.evaluate('academyRefuse();academyFinish()')
        page.locator('#academySaveRetry').wait_for()
        page.evaluate('academyGate()')
        page.locator('#academySaveRetry').click()
        page.wait_for_function('academyWriteEntered')
        page.evaluate('async()=>{await PulseApp.showView("library");await PulseApp.startGame("play");PulseApp.audio.pause();window.academyNewEngine=PulseApp.engine;academyReleaseWrite()}')
        page.wait_for_function('!PulseApp.busy')
        verified('A late retry cannot reopen results or replace a newer live engine',
                 page.evaluate('PulseApp.view==="game"&&PulseApp.engine===academyNewEngine&&!document.getElementById("modal").open&&academyWriteCount===1&&PulseApp.v5State.academy.pulse.attempts===1&&PulseApp.v5State.academy.pulse.completed===true'))
        page.evaluate('''async()=>{
            const a=PulseApp;a.store.put=academyPut;await a.showView('library');
            for(const l of PulseCore.LESSONS)if(l.id!=='finale'&&!a.v5State.academy[l.id])
                a.v5State.academy[l.id]={accuracy:100,attempts:1,completed:true};
            await a.store.put('settings',structuredClone(a.v5State));a.academyDialog();
        }''')
        verified('The final lesson starts only after all five prerequisite medals are complete',
                 page.evaluate("""()=>{const progress=PulseApp.v5State.academy,path=PulseCore.academyPath(progress);
                     return path.completed===5&&path.next?.id==='finale'&&
                         PulseCore.LESSONS.filter(l=>l.id!=='finale').every(l=>progress[l.id]?.completed===true);
                 }"""))
        page.locator('[data-lesson="finale"]').click()
        page.wait_for_function('!PulseApp.busy&&PulseApp.view==="game"')
        page.evaluate('academyFinish()')
        page.locator('#academyContinue').wait_for()
        verified('Finishing the last missing lesson gives an explicit return to live play',
                 'Six leçons terminées' in page.locator('#academyContinue').inner_text())
        page.locator('#academyContinue').click()
        page.wait_for_function('!PulseApp.busy&&PulseApp.view==="library"')
        verified('Course completion preserves keyboard focus and survives a real IndexedDB reload',
                 page.evaluate('document.activeElement.id==="playButton"'))
        proof['transportStarts']=page.evaluate('academyTransportStarts')
        verified('All four real Academy starts stop in the initial count-in before any judgment',
                 len(proof['transportStarts'])==4 and all(not row['playing'] and row['cursor']<row['from']
                     and row['processed']==row['misses']==0 for row in proof['transportStarts']))
        page.reload(wait_until='domcontentloaded')
        page.wait_for_function(READY)
        page.wait_for_function('document.documentElement.dataset.academyReady==="true"')
        page.locator('#academyButton').click()
        verified('All six persisted medals show a completed course while keeping replayable lessons',
                 '6 / 6' in page.locator('#academyMedals').inner_text()
                 and 'SIX LEÇONS SONT TERMINÉES' in page.locator('#academyPathTitle').inner_text()
                 and page.locator('#academyNext').inner_text() == 'Choisir un morceau'
                 and page.locator('[data-lesson]').count() == 6)
        page.screenshot(path=OUT/'academy-path-complete.png')
        page.locator('.academy-help summary').click()
        with page.expect_download() as save:
            page.locator('#academyExport').click()
        archive = save.value.path().read_bytes()
        length = int.from_bytes(archive[8:12], 'little')
        progress = json.loads(archive[44:44+length])['library']['v5State']['academy']
        verified('The completed course and single saved attempts remain exportable',
                 len(progress) == 6 and all(item['completed'] for item in progress.values())
                 and progress['slides']['attempts'] == progress['pulse']['attempts'] == 1)
        proof['progress'] = progress
        proof['archiveSHA256'] = sha256(archive).hexdigest()
    (OUT/'academy-path.json').write_text(json.dumps(proof, indent=2)+'\n')
    print('BUILD', proof['build'], flush=True)
    print('REPORT', OUT/'academy-path.json', flush=True)


if __name__ == '__main__':
    main()
