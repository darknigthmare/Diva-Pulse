"""Missing results, errors over a live dialog, local copy, no implicit writes and retry."""
from project_http import project, check, OUT, READY


with project(390,844) as p:
    p.set_default_timeout(12000)
    p.context.grant_permissions(['clipboard-read','clipboard-write'])
    p.evaluate("window.a=PulseApp;a.settings.graphicsQuality=0;a.applySettings()")
    p.click('#filterFavorite')
    p.fill('#searchSongs','Aucun résultat garanti 017362')
    check('Empty selection explains the filters',p.locator('#clearSongFilters').count()==1)
    p.focus('#clearSongFilters')
    p.keyboard.press('Enter')
    check('Keyboard restores songs, favourite state and search focus',p.evaluate("""()=>{
        return document.activeElement.id==='searchSongs' && document.activeElement.value==='' &&
            !a.favoriteFilter && document.getElementById('filterFavorite').ariaPressed==='false' &&
            document.querySelectorAll('#songList .song-card').length===a.songs.length;
    }"""))
    p.set_input_files('#chartInput',dict(name='corrupt.json',mimeType='application/json',buffer=b'{broken'))
    p.wait_for_function("!a.busy && !document.getElementById('issueOpen').hidden")
    p.click('#issueOpen')
    check('File error keeps the selected song and offers a new file without reusing the failed input',
          p.locator('#issueRetry').is_visible() and 'partition' in p.inner_text('#issueTitle').lower())
    with p.expect_file_chooser() as picker:
        p.click('#issueRetry')
    check('Explicit retry goes back to the original picker',picker.value.element.get_attribute('id')=='chartInput')
    picker.value.set_files([])
    p.evaluate("""async()=>{
        await a.showView('settings');
        a.openModal('<h2>Vérifier le décor</h2><label>Valeur<input id="draftIssue" value="250"></label>');
        document.getElementById('draftIssue').focus();
        return a.run(()=>{throw new TypeError('<img src=x onerror=alert(1)> modèle hors limites')},'Édition du décor');
    }""")
    check('The error is reachable above the modal without moving the caret',p.evaluate("""()=>{
        const b=document.getElementById('issueOpen'),r=b.getBoundingClientRect();
        return document.activeElement.id==='draftIssue' && document.getElementById('modal').contains(b) &&
            b===document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    }"""))
    p.click('#issueOpen')
    p.click('#issueCopy')
    desc=p.locator('#issueDetail').input_value()
    check('Only plain text and the selected local diagnostic reach the clipboard',
          'TypeError' in desc and 'modèle hors limites' in desc and 'blob:' not in desc
          and not p.locator('#issueDialog img').count() and p.evaluate('navigator.clipboard.readText()')==desc)
    check('No replay of an arbitrary mutation',p.locator('#issueRetry').is_hidden())
    p.evaluate("Object.defineProperty(navigator,'clipboard',{value:null,configurable:true})")
    p.click('#issueCopy')
    check('Manual copy remains possible on insecure origins',p.evaluate("""()=>{
        const e=document.getElementById('issueDetail');
        return e===document.activeElement && !e.selectionStart && e.selectionEnd===e.value.length;
    }"""))
    p.evaluate("""()=>{
        // Reproduce a browser restoring an alternate button in the parent
        // after the opener went away. The queued native close arrives later.
        const dialog=document.getElementById('issueDialog'),native=dialog.close.bind(dialog);
        dialog.close=()=>{native();document.getElementById('closeModal').focus()};
    }""")
    p.keyboard.press('Escape')
    check('Escape closes only the detail dialog',p.locator('#modal').is_visible()
          and p.locator('#draftIssue').input_value()=='250' and not p.locator('#issueDialog').is_visible())
    p.wait_for_function("document.activeElement.id==='draftIssue'")
    check('The previous editing field gets focus back',p.evaluate("document.activeElement.id==='draftIssue'"))
    p.evaluate("""async()=>{
        delete document.getElementById('issueDialog').close;
        await a.run(()=>{throw Error('Second essai')});
        document.getElementById('issueOpen').click();
        document.getElementById('issueBack').click();
        if(document.activeElement.id!=='draftIssue')throw Error('Missing synchronous return');
        document.getElementById('closeModal').focus();
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    }""")
    check('A queued close cannot steal focus after the next user action',
          p.evaluate("document.activeElement.id==='closeModal'"))
    p.click('#closeModal')
    p.evaluate("""()=>{
        window.initial=a.settings.reduceMotion;
        const put=a.store.put.bind(a.store);
        window.attempts=0;a.store.put=async(store,row)=>{
            if(store==='settings' && row.id==='preferences' && ++attempts===1)
                throw new DOMException('Écriture refusée','QuotaExceededError');
            return put(store,row);
        };
    }""")
    p.locator('#reduceMotion').click()
    p.wait_for_function("attempts===1 && !document.getElementById('reduceMotion').disabled")
    check('A failed preference never advertises a save',p.evaluate("""()=>{
        return a.settings.reduceMotion===initial && !/SAUVÉ/.test(document.getElementById('saveStatus').textContent) &&
            document.getElementById('reduceMotion').checked===initial;
    }"""))
    p.click('#issueOpen')
    check('Quota advice, current action and export are available',p.locator('#issueBackup').is_visible()
          and p.locator('#issueRetry').is_visible() and 'espace' in p.inner_text('#issueAdvice'))
    p.screenshot(path=str(OUT/'issue-390.png'))
    with p.expect_download() as download:
        p.click('#issueBackup')
    check('Rescue action provides a new full archive without retrying the preference',
          download.value.suggested_filename.endswith('.pulsebundle') and download.value.path().stat().st_size>500 and
          p.evaluate('attempts===1 && a.settings.reduceMotion===initial'))
    p.click('#issueRetry')
    p.wait_for_function("!document.getElementById('issueDialog').open && attempts===2")
    check('Single explicit retry persists before updating the display',p.evaluate("""async()=>{
        return a.settings.reduceMotion!==initial &&
            (await a.store.get('settings','preferences')).reduceMotion===a.settings.reduceMotion &&
            document.getElementById('reduceMotion').checked===a.settings.reduceMotion;
    }"""))
    p.evaluate('attempts=0')
    p.locator('#reduceMotion').click()
    p.wait_for_function("attempts===1 && !document.getElementById('reduceMotion').disabled")
    p.evaluate("a.savePreferences({reduceMotion:initial})")
    p.click('#lastIssue')
    check('A new setting makes the earlier retry obsolete',p.locator('#issueRetry').is_hidden())
    p.click('#issueDismiss')
    check('Dismissing the local notice clears the stored message', p.locator('#lastIssue').is_hidden()
          and not p.locator('#issueDetail').input_value())

    p.add_init_script("""(()=>{
        if(sessionStorage.failedRead)return;
        const get=IDBObjectStore.prototype.get;
        IDBObjectStore.prototype.get=function(key){
            if(this.name==='settings' && key==='preferences'){
                sessionStorage.failedRead='1';
                throw new DOMException('Échec de lecture <svg>','UnknownError');
            }
            return get.call(this,key);
        };
    })()""")
    p.reload(wait_until='domcontentloaded')
    p.wait_for_selector('#startupHelp')
    p.click('#startupDetail')
    check('Boot failure has a copyable diagnostic and no access to incomplete state',
          'UnknownError' in p.locator('#issueDetail').input_value() and p.locator('#issueBackup').is_hidden()
          and not p.locator('#startupMessage svg').count())
    p.click('#issueBack')
    p.click('#startupRetry')
    p.wait_for_function(READY)
    check('A new read recovers the saved preference without clearing data',p.evaluate(
        "async()=>!!(await PulseApp.store.get('settings','preferences')) && document.getElementById('startupHelp').hidden"))
