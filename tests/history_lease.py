"""One real writer across back-forward history, including a writer that came and went."""
import json
from project_http import project,check,READY


def leave(p,url):
    p.evaluate("""()=>{
        window.visits=[];
        addEventListener('pageshow',e=>visits.push(e.persisted),{once:true});
    }""")
    p.goto(url+'manifest.webmanifest')


def back(p):
    p.go_back(wait_until='commit')
    p.wait_for_function('window.visits?.[0]===true&&!PulseApp.store.renewing',timeout=15000)


def start(p,url):
    p.goto(url,wait_until='domcontentloaded')
    p.wait_for_function(READY)
    p.evaluate("window.a=PulseApp;a.showView('settings')")


def writer(p):
    return p.evaluate("""a.store.persistent&&a.store.writerGuard==='locked'&&
        !a.store.readOnly&&a.store.lease.writable&&!a.store.lease.released""")


def scenario(keep):
    with project(back_cache=True) as p:
        url=p.url
        p.evaluate("""async()=>{
            window.a=PulseApp;await a.showView('settings');
            await a.store.put('songs',a.song);
            window.ident=a.song.id;
            window.localTitle=a.song.title;
            await a.queuePhysicsRecovery(a.song,{enabled:true,gravity:8},1.25);
        }""")
        check('First editor holds the native Web Lock',writer(p))
        for _ in range(2):
            leave(p,url)
            back(p)
            check('An uninterrupted history round trip keeps the same song writable',
                  writer(p) and p.evaluate('ident===a.song.id'))
        leave(p,url)
        other=p.context.new_page()
        start(other,url)
        check('Another window can acquire the lock while the first is frozen',writer(other))
        title='Édition plus récente'
        other.evaluate("""async title=>{
            const next={...a.song,title};
            await a.store.put('songs',next);
        }""",title)
        if not keep:
            other.close()
        back(p)
        check('Stale editor is read-only even when the intervening writer has closed',
              p.evaluate("""a.store.readOnly&&a.store.writerGuard==='read-only'&&!a.store.lease.writable&&
                  saveStatus.innerText.includes('LECTURE SEULE')&&document.querySelectorAll('.readonly24').length===1"""))
        result=p.evaluate("""async()=>{
            let code;
            try{await a.store.put('songs',a.song);}catch(e){code=e.code;}
            await a.queuePhysicsRecovery(a.song,{enabled:true,gravity:16},1.75);
            return [code,(await a.store.get('songs',ident)).title,
                    (await a.store.get('settings','physics-draft:'+ident)).settings.gravity];
        }""")
        check('Stale writes are rejected and a fresh read still finds the current owner’s edit',
              result==['PULSE_READ_ONLY',title,8])
        with p.expect_download() as save:
            p.evaluate('a.exportBackup(a.song)')
        export=json.loads(save.value.path().read_text())
        check('Emergency copy retains the uncommitted settings and the correct local song',
              len(export['songs'])==1 and export['physicsDrafts'][0]['settings']['gravity']==16
              and export['physicsDrafts'][0]['cursor']==1.75 and
              export['songs'][0]['title']==p.evaluate('localTitle'))
        if keep:
            check('A live writer is never evicted',writer(other))
            other.close()
        leave(p,url)
        back(p)
        check('Another history traversal cannot promote a stale read-only instance',
              p.evaluate('a.store.readOnly&&!a.store.lease.writable'))
        p.reload(wait_until='domcontentloaded')
        p.wait_for_function(READY)
        p.evaluate("window.a=PulseApp;a.showView('settings')")
        check('Reload acquires a fresh lease and reads the new title',writer(p)
              and p.evaluate('a.song.title')==title)


for still_open in (True,False):
    print('Other writer remains open',still_open)
    scenario(still_open)
