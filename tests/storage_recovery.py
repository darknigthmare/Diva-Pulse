"""SAV-06. Refuse persistence, hit Chromium's own quota, recover after losing the test origin."""
from pathlib import Path
from tempfile import TemporaryDirectory
from project_http import project, check, READY

DRAFT = """async()=>{
    const e=a.editor;
    a.settings.graphicsQuality=0;
    await a.showView('editor');
    window.pristine=JSON.stringify(await a.store.get('songs',a.song.id));
    window.failures=[];
    a.store.watch(r=>{if(r.type==='write-error')failures.push([r.error.name,r.error.message])});
    const chart=PulseCore.validateChart({id:'oversize',title:'Secours du quota',source:'manual',
        difficulty:'HARD',bpm:140,notes:Array.from({length:26000},(_,i)=>({
            id:crypto.randomUUID(),time:i*.215,lane:i%4,x:.17+(i%4)*.22,y:.21+(i%3)*.25
        }))});
    e.load(chart);
    e.cursor=3.12;
    e.dirty=true;
    return PulseCore.chartSignature(e.chart);
}"""

with TemporaryDirectory() as temp,project(quota=2*1024*1024) as p:
    p.set_default_timeout(40000)
    p.evaluate("window.a=PulseApp;a.showView('settings')")
    p.click('#storage24Persist')
    p.wait_for_function('!a.busy')
    check('Temporary Chromium profile denies persistent storage and the game recommends export',
          not p.evaluate('navigator.storage.persisted()') and
          'pas accordé' in p.inner_text('#toast') and 'Exporte' in p.inner_text('#toast'))
    expected=p.evaluate(DRAFT)
    p.click('#editorSave')
    p.wait_for_function('!a.busy && failures.length>0')
    print(p.evaluate('failures'))
    check('Browser rejected the transaction without changing either chart',p.evaluate("""async()=>{
        return failures.some(([type,m])=>type==='QuotaExceededError'&&m.startsWith('Stockage plein.'))&&
               a.editor.dirty&&a.editor.chart.notes.length===26000&&
               !a.song.charts.some(c=>c.id==='oversize')&&
               JSON.stringify(await a.store.get('songs',a.song.id))===pristine;
    }"""))
    p.click('#issueOpen')
    check('The latest issue points to the quota and proposes an external copy',
          'Stockage plein' in p.inner_text('#issueMessage') and p.locator('#issueBackup').is_visible())
    with p.expect_download() as save:
        p.click('#issueBackup')
    path=Path(temp)/'recovered.pulsebundle'
    save.value.save_as(path)
    check('The rescue file is outside the profile',path.stat().st_size>2097152)
    session=p.context.new_cdp_session(p)
    origin=p.evaluate('location.origin')
    # Explicit, deterministic loss of this ephemeral test database. Chromium
    # decides the quota but no assertion is made about its eviction scheduler.
    p.goto('about:blank')
    session.send('Storage.clearDataForOrigin',dict(origin=origin,storageTypes='indexeddb'))
    session.send('Storage.overrideQuotaForOrigin',dict(origin=origin))
    p.goto(origin)
    p.wait_for_function(READY)
    p.evaluate("window.a=PulseApp;a.showView('settings')")
    check('The empty test library has no draft',
          p.evaluate("async()=>!(await a.store.all('settings')).some(r=>r.id.startsWith('draft:'))"))
    p.set_input_files('#backupFile',path)
    p.wait_for_function("!a.busy && /intègre|interrompu/.test(document.querySelector('#backupLog').textContent)")
    check('Integrity is checked independently of the lost local export history',
          'Archive intègre' in p.inner_text('#backupLog') and 'Aucun export complet' in p.inner_text('#backupLog'))
    p.set_input_files('#backupInput',path)
    p.click('#confirmRestore')
    p.wait_for_function('!a.busy')
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    check('All 26,000 notes and the cursor survive restoration and restart',p.evaluate("""async expected=>{
        const a=PulseApp;
        const drafts=(await a.store.all('settings')).filter(d=>d.id.startsWith('draft:')&&d.originalId==='oversize');
        const d=drafts[0];
        return drafts.length===1 && d.chart.notes.length===26000 && d.cursor===3.12 &&
          PulseCore.chartSignature(d.chart)===expected && a.songs.some(s=>s.id===d.songId);
    }""",expected))
