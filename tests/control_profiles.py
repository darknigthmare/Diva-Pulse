"""MAP-04. Opt-in generations in the actual worker. No simulated players or devices."""
from project_http import project,check,OUT,READY,ROOT

with project(390,844,is_mobile=True,has_touch=True) as p:
    p.evaluate("window.a=PulseApp;a.settings.graphicsQuality=0;a.showView('settings')")
    check('Free layout remains the default',p.input_value('#autoMapDevice')=='original')
    p.select_option('#autoMapDevice','thumbs')
    p.wait_for_function("!a.busy && a.settings.autoMapDevice==='thumbs'")
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    check('The chosen grip survives closing the page',p.evaluate("window.a=PulseApp;a.settings.autoMapDevice==='thumbs'"))
    p.locator('#audioInput').set_input_files(ROOT/'examples'/'v26'/'ECHOS_ORIGINAL.wav')
    p.wait_for_function('!a.busy && a.songs.length===4')
    if p.locator('#modal').evaluate("e=>e.open"):
        p.locator('#closeModal').click()
    actual=p.evaluate("""()=>{
        window.owner=a.song;window.saved=JSON.stringify(owner.charts);
        return owner.charts.map(c=>{
            const h=PulseCore.auditChart(c).reach;
            return [c.generator.options.device,h.thumb,h.travel,h.rapid,h.overlaps];
        });
    }""")
    check('Every level passed the two-thumb constraints after a real WAV import',
          actual==[['thumbs',0,0,0,0]]*5)
    for device,label in [('pad','Manette'),('keyboard','Clavier')]:
        p.locator('#generateButton').click()
        check('Generation starts with saved defaults',p.input_value('#genDevice')=='thumbs')
        p.select_option('#genDevice',device)
        p.locator('#genMissing').uncheck()
        p.locator('#genStart').click()
        p.wait_for_function('!a.busy && a.pendingGeneration?.charts.length===5')
        p.locator('#mapPlayability summary').click()
        check('Five profile-specific rehearsal hints for '+device,
              label in p.inner_text('#mapPlayability') and
              p.locator('#mapPlayability tbody td.clear').all_text_contents()==['0']*5)
        check('Manual and generated charts remain untouched before confirmation',
              p.evaluate("JSON.stringify(owner.charts)===saved && owner===a.song"))
        if device=='pad':
            p.locator('#mapPlayability').scroll_into_view_if_needed()
            p.screenshot(path=OUT/'mapping-controls.png')
            p.locator('#mapPlayability tbody button').last.tap()
            p.wait_for_function('!a.busy && a.mappingListening && a.audio.playing')
            check('Listening starts from the highest density and the table fits the screen',
                  p.evaluate('''Number.isFinite(document.getElementById("mapListenFrom").valueAsNumber) &&
                    document.querySelector("#mapPlayability table").getBoundingClientRect().right<=innerWidth'''))
            p.locator('#mapPlayability > button').click()
            check('All scheduled clicks stop before leaving the preview',
                  p.evaluate('!a.mappingListening && !a.audio.playing && a.mappingOscillators.length===0'))
            p.locator('#genCancel').tap()
            check('Cancel publishes nothing',p.evaluate('!a.pendingGeneration&&JSON.stringify(owner.charts)===saved'))
        else:
            p.locator('#genConfirm').tap()
            p.wait_for_function('!a.busy && a.song.charts.length===10')
            check('New charts are separate and do not change the default',
                  p.evaluate("""JSON.stringify(a.song.charts.slice(0,5))===saved &&
                      a.song.charts.slice(5).every(c=>c.generator.options.device==='keyboard')
                      && a.settings.autoMapDevice==='thumbs'"""))
    p.locator('#difficultyTabs button').last.tap()
    check('Changing difficulty retains the chosen family and the label identifies the variant',
          p.evaluate("a.chart.generator.options.device==='keyboard'") and
          'Clavier' in p.locator('#chartVariant option:checked').inner_text())
    p.locator('#chartVariant').select_option(index=0)
    p.locator('#autoMapReport').click()
    check('Earlier variants retain their own control analysis',
          'Deux pouces' in p.locator('#mapPlayability summary').inner_text())
    p.locator('#mapClose').click()
    p.evaluate("""async()=>{
        await a.showView('editor');
        a.editor.load(PulseCore.validateChart({id:'help',notes:[
            {id:'head',time:1,lane:4,type:'slide',x:.3,y:.5,angle:90,distance:.6},
            {id:'b',time:1,lane:1,x:.7,y:.5,angle:-90,distance:.6},
            {id:'c',time:1.55,lane:3,x:.75,y:.55},
            {id:'link',time:2.1,lane:4,type:'chain',duration:.2}
        ]}));
    }""")
    p.locator('#editorAudit').tap()
    p.locator('#auditHands summary').tap()
    check('The audit links the held arrow and an actual crossing',
          p.evaluate("""a.lastAudit.reach.links===1&&a.lastAudit.reach.crossings>0&&a.lastAudit.reach.thumb>0"""))
    p.locator('#handHints button').filter(has_text='Deux pouces').first.tap()
    p.wait_for_function('a.view==="editor"&&!document.querySelector("#modal").open')
    check('Jump directly to the target without editing the notes',
          p.evaluate("a.editor.selected==='c' && a.editor.cursor===1.55 && !a.editor.dirty"))
