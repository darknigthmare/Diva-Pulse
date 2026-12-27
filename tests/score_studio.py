"""Portable locks and opt-in timing catalog. The catalog exists on the test origin only."""
from project_http import project,check,READY,OUT

with project(880,620) as p:
    requests=[]
    def catalog(route):
        req=route.request
        requests.append([req.url,req.method,req.headers.get('referer'),req.headers.get('cookie'),req.post_data])
        route.fulfill(json=dict(format='DIVA-PULSE-CHART-CATALOG',version=1,title='Édition locale',
            entries=[dict(title='Édition test',license='CC0-1.0',author='QA',edition='Essai 1',
                charts=[dict(id='new',difficulty='NORMAL',notes=[dict(time=1,lane=1),dict(time=2,lane=2)])])]))
    p.route('**/author.pulsecharts',catalog)
    url=p.url+'author.pulsecharts'
    p.context.add_cookies([{'url':p.url,'name':'ui','value':'local'}])
    p.evaluate("async()=>{await PulseApp.showView('settings');PulseApp.catalogDialog()}")
    p.locator('.catalog-source summary').click()
    p.fill('#catalogURL',url)
    p.click('#catalogFetch')
    check('No request without user action and source authorization',
          len(requests)==0 and 'droits' in p.inner_text('#catalogSourceStatus'))
    p.check('#catalogPermission')
    p.click('#catalogFetch')
    p.wait_for_selector('#catalogRemote input')
    p.fill('#catalogRemote input','absent')
    check('Search filters on device and sends no cookie, audio, query or HTTP referrer',
          'Aucun résultat' in p.inner_text('#catalogRemote') and requests==[[url,'GET',None,None,None]])
    p.fill('#catalogRemote input','édition')
    p.click('#catalogRemote button')
    p.wait_for_selector('#catalogEntries article')
    p.wait_for_function("!PulseApp.busy && PulseApp.catalogState.entries.length===1")
    p.reload()
    p.wait_for_function(READY)
    p.wait_for_function("PulseApp.catalogState.entries.length===1")
    p.evaluate("async()=>{await PulseApp.showView('settings');PulseApp.catalogDialog()}")
    p.locator('#catalogEntries button').first.click()
    before=p.evaluate('PulseApp.song.charts.length')
    p.click('#catalogAttach')
    p.wait_for_function('!PulseApp.busy')
    check('Unverified timing cannot be applied automatically or without confirmation',
          p.evaluate('PulseApp.song.charts.length')==before and len(requests)==1)
    p.check('#catalogAllow')
    p.click('#catalogAttach')
    p.wait_for_function("!PulseApp.busy && !document.getElementById('modal').open")
    check('Explicit copy preserves credit, origin and licensing after a reload of the cache',
          p.evaluate("""url=>{const c=PulseApp.chart;
              return c.source==='catalogue' && c.provenance.sourceUrl===url &&
                c.provenance.license==='CC0-1.0' && c.provenance.author==='QA';
          }""",url))
    p.evaluate("PulseApp.showView('editor')")
    p.locator('#keyboardNotes summary').click()
    p.locator('#entryNext').click()
    p.locator('#lockNotes').click()
    p.wait_for_selector('#lockNotes[aria-pressed=true]')
    check('Selected lock blocks shifts, deletion and property edits as one transaction',p.evaluate("""()=>{
        const e=PulseApp.editor;
        const snap=JSON.stringify(e.chart);
        e.select(e.chart.notes);
        e.transform('shift',{seconds:.06});e.transform('delete');
        const b=structuredClone(e.chart);
        e.chart.notes[0].lane=3;
        return !e.commit(b)&&JSON.stringify(e.chart)===snap && e.chart.notes[0].locked;
    }"""))
    p.click('#editorSave')
    p.wait_for_function('!PulseApp.busy && !PulseApp.editor.dirty')
    check('Derived chart keeps locks through export while the source stays intact', p.evaluate("""async()=>{
        const a=PulseApp;
        const parsed=await PulseBundle.unpack(await a.exportBundle(a.song));
        const charts=parsed.raw.songs[0].charts;
        a.editor.select([a.editor.chart.notes[0]]);
        return charts.at(-1).notes[0].locked===true && !charts.at(-2).notes[0].locked;
    }"""))
    p.click('#lockNotes')
    p.click('#undoButton')
    check('Unlock is explicit and can be undone',p.evaluate("PulseApp.editor.chart.notes[0].locked===true"))
    p.evaluate('document.getElementById("toast").hidden=true')
    p.screenshot(path=str(OUT/'notes-lock.png'))
