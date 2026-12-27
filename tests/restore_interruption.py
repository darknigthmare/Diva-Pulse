"""SAV-05. End a disposable renderer after native writes and before their commit."""
from project_http import check
from resource_probe import isolated_browser

PREPARE = """async()=>{
    const store=a.store;
    await store.atomic([
        ['assets',{id:'sentinel-asset',name:'sentinel',blob:new Blob(['original'])}],
        ['settings',{id:'sentinel',text:'original'}]
    ]);
    await a.restoreBackup(new File([await (await fetch('tests/fixtures/versions/mire-29.pulsepack')).blob()],
                                    'mire-29.pulsepack'));
    return document.getElementById('confirmRestore')?.isConnected;
}"""

INTERRUPT = """()=>{
    const create=a.store.db.transaction.bind(a.store.db);
    window.cutoff={reads:0,successful:0,committed:false,aborted:false};
    a.store.db.transaction=(names,mode,...args)=>{
        const tx=create(names,mode,...args);
        if(mode!=='readwrite'||!tx.objectStoreNames.contains('assets')||
            !tx.objectStoreNames.contains('songs'))return tx;
        a.store.db.transaction=create;
        tx.addEventListener('complete',()=>cutoff.committed=true);
        tx.addEventListener('abort',()=>cutoff.aborted=true);
        const assets=tx.objectStore('assets'),settings=tx.objectStore('settings');
        // Include both a replacement and a deletion in the same import.
        assets.delete('sentinel-asset').onsuccess=()=>cutoff.successful++;
        settings.put({id:'sentinel',text:'modified'}).onsuccess=()=>cutoff.successful++;
        const put=tx.objectStore.bind(tx);
        const seen=new Set();
        tx.objectStore=name=>{
            const store=put(name);
            if(seen.has(store))return store;
            seen.add(store);
            const write=store.put.bind(store);
            store.put=(...args)=>{
                const r=write(...args);
                r.addEventListener('success',()=>cutoff.successful++);
                return r;
            };
            return store;
        };
        // One request remains queued while the host stops this renderer. The
        // second pass follows the app's entire synchronous batch of writes.
        function hold(){
            settings.get('sentinel').onsuccess=e=>{
                if(e.target.result?.text!=='modified')throw Error('Isolation');
                if(++cutoff.reads>50000)throw Error('Renderer did not stop in time');
                hold();
            };
        }
        hold();
        return tx;
    };
    document.getElementById('confirmRestore').click();
}"""

SNAPSHOT = """async()=>{
    const store=a.store,marker=await store.get('settings','sentinel');
    const blob=(await store.get('assets','sentinel-asset'))?.blob;
    const keys=async name=>(await store.all(name)).map(row=>row.id).sort();
    return {text:marker?.text,body:blob&&await blob.text(),songs:await keys('songs'),assets:await keys('assets'),
            drafts:(await keys('settings')).filter(id=>id.includes('draft:')),scores:await keys('scores')};
}"""

with isolated_browser() as launch:
    p=launch()
    check('Review V29 in a persistent test profile',p.evaluate(PREPARE))
    before=p.evaluate(SNAPSHOT)
    check('Known state',before['text']==before['body']=='original')
    p.evaluate(INTERRUPT)
    p.wait_for_function('cutoff.reads>2&&cutoff.successful>=7')
    status=p.evaluate('cutoff')
    print(status)
    check('Native requests succeeded and transaction is still open',
          not status['committed'] and not status['aborted'])
    # Send the crash through a child target. Page.crash itself never returns
    # because the process that would send the response is gone.
    child=p.context.new_cdp_session(p)
    page_id=child.send('Target.getTargetInfo')['targetInfo']['targetId']
    child.detach()
    host=p.context.browser.new_browser_cdp_session()
    target=host.send('Target.attachToTarget',{'targetId':page_id,'flatten':False})
    with p.expect_event('crash',timeout=15000) as event:
        host.send('Target.sendMessageToTarget',{**target,'message':'{"id":1,"method":"Page.crash"}'})
    check('Renderer crash observed',event.value==p)
    host.detach()
    p.context.close()
    p=launch()
    check('Reopening the full browser finds neither replacement, deletion nor partial import',
          p.evaluate(SNAPSHOT)==before)
    check('Review the exact same archive again',p.evaluate(PREPARE))
    p.click('#confirmRestore')
    p.wait_for_function('!a.busy')
    after=p.evaluate(SNAPSHOT)
    check('Retry commits the song, both assets and both drafts',
          all(len(after[k])-len(before[k])==n for k,n in [('songs',1),('assets',2),('drafts',2)])
          and after['text']==after['body']=='original')
    p.context.close()
    p=launch()
    check('Committed copies survive a full restart',p.evaluate(SNAPSHOT)==after)
    p.context.close()
