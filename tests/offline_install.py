"""PUB-04. Real service worker, two builds, one failed installation, surviving local asset."""
from functools import partial
from hashlib import sha256
from http.server import ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
from playwright.sync_api import sync_playwright
from project_http import ROOT, OUT, ARGS, READY, check
from scene_http import Quiet


class NoCache(Quiet):
    def end_headers(self):
        self.send_header('Cache-Control','no-store')
        super().end_headers()


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def boot(page,url):
    page.goto(url,wait_until='domcontentloaded')
    page.wait_for_function(READY)
    page.evaluate("PulseApp.showView('settings')")


def expect(page,states):
    page.wait_for_function("""states=>states.includes(document.getElementById('offlineStatus').dataset.state)""",
                           arg=[*states,'error'])
    state=page.locator('#offlineStatus').get_attribute('data-state')
    assert state in states,page.locator('#offlineStatus').inner_text()


def releases(page):
    return page.evaluate("""async()=>{
        const r=await navigator.serviceWorker.getRegistration();
        const keys=await caches.keys();
        const files=await Promise.all(keys.map(async key=>
            (await (await caches.open(key)).keys()).map(file=>new URL(file.url).pathname).sort()));
        return {waiting:!!r?.waiting,keys,files};
    }""")


def update(page):
    return page.evaluate("""async()=>{
        const r=await navigator.serviceWorker.getRegistration();
        return new Promise((resolve,reject)=>{
            const timeout=setTimeout(()=>reject(Error('new service worker not found '+
                [r.active?.state,r.waiting?.state,r.installing?.state])),30000);
            function observe(worker){
                if(!worker)return;
                function changed(){
                    if(['installed','redundant','activated'].includes(worker.state)){
                        clearTimeout(timeout);
                        worker.removeEventListener('statechange',changed);
                        resolve(worker.state);
                    }
                }
                worker.addEventListener('statechange',changed);
                changed();
            }
            // An automatic browser check can start before the manual request.
            if(r.waiting||r.installing)observe(r.waiting||r.installing);
            else{
                r.addEventListener('updatefound',()=>observe(r.installing||r.waiting),{once:true});
                r.update().then(()=>observe(r.installing||r.waiting)).catch(reject);
            }
        });
    }""")


with tempfile.TemporaryDirectory(prefix='diva-install-') as tmp,sync_playwright() as pw:
    dist=Path(tmp)/'www'
    live,stage=dist/'concert',Path(tmp)/'build-b'
    live.mkdir(parents=True)
    stage.mkdir()
    for path in ('icons','src','vendor'):
        shutil.copytree(ROOT/path,stage/path)
    shutil.copytree(ROOT/'icons',live/'icons')
    (stage/'examples/relais').mkdir(parents=True)
    shutil.copyfile(ROOT/'examples/relais/Relais.zip',stage/'examples/relais/Relais.zip')
    for item in ('VERSION.txt','build.py','manifest.webmanifest'):
        shutil.copyfile(ROOT/item,stage/item)
    for item in ('index.html','DIVA_PULSE_JOUER.html','sw.js','manifest.webmanifest'):
        shutil.copyfile(ROOT/item,live/item)
    (dist/'watch.html').write_text('<!doctype html><title>Observer</title>')
    template=stage/'src/template.html'
    template.write_text(template.read_text().replace('<head>','<head><meta name="test-release" content="second">',1))
    subprocess.run([sys.executable,'build.py'],cwd=stage,check=True)
    first=digest(live/'index.html')
    second=digest(stage/'index.html')
    assert first!=second
    with ThreadingHTTPServer(('127.0.0.1',0),partial(NoCache,directory=str(dist))) as server:
        thread=threading.Thread(target=server.serve_forever,daemon=True)
        thread.start()
        origin=f'http://127.0.0.1:{server.server_port}'
        url=origin+'/concert/'
        profile=Path(tmp)/'profile'
        home=Path(tmp)/'home'
        home.mkdir()
        isolated={**os.environ,'HOME':str(home),'XDG_CONFIG_HOME':str(home/'config'),
                  'XDG_CACHE_HOME':str(home/'cache'),'XDG_DATA_HOME':str(home/'data')}
        context=pw.chromium.launch_persistent_context(str(profile),
            executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),
            args=ARGS,viewport={'width':960,'height':650},env=isolated)
        errors=[]
        context.on('page',lambda p:p.on('pageerror',lambda e: errors.append(str(e))))
        OUT.mkdir(exist_ok=True,parents=True)
        try:
            watcher=context.pages[0]
            watcher.goto(origin+'/watch.html')
            p=context.new_page()
            boot(p,url)
            check('An online visit does not opt in to an offline cache',
                not p.evaluate('async()=>!!await navigator.serviceWorker.getRegistration()'))
            p.locator('#enableOffline').click()
            expect(p,['ready'])
            p.wait_for_function('!!navigator.serviceWorker.controller')
            a=releases(p)
            wanted=sorted('/concert/'+name for name in ('','index.html','manifest.webmanifest',
                                                         'icons/icon-192.png','icons/icon-512.png'))
            check('Installed five scoped assets, UI reports the exact full build digest',
                  a['files']==[wanted] and p.locator('#offlineBuild').get_attribute('data-hash')==first)
            cdp=context.new_cdp_session(p)
            manifest=cdp.send('Page.getAppManifest')
            engine=cdp.send('Browser.getVersion')['product']
            faults=cdp.send('Page.getInstallabilityErrors')['installabilityErrors']
            check('No Chromium installation eligibility errors in a fresh persistent profile',not faults)
            check('Chromium reads the local manifest, scope and both icons',
                not manifest['errors'] and manifest['url']==url+'manifest.webmanifest' and
                len(json.loads(manifest['data'])['icons'])>=2)
            p.locator('#shellDetails').screenshot(path=str(OUT/'offline-settings.png'))
            pack=ROOT/'examples/orbite/Orbite.zip'
            p.evaluate("""()=>{
                const input=document.createElement('input');input.type='file';input.id='probePack';
                document.body.append(input)
            }""")
            p.locator('#probePack').set_input_files(pack)
            p.evaluate("""async()=>{
                const f=document.getElementById('probePack').files[0];
                await PulseApp.store.put('assets',{id:'private-pack',kind:'mmd',name:f.name,blob:f});
            }""")
            check('App cache stays independent from user assets',releases(p)==a)
            p.evaluate("""async()=>{
                const cache=await caches.open((await caches.keys())[0]);
                await cache.delete(new URL('./icons/icon-192.png',location).href);
            }""")
            p.locator('#offlineAudit').click()
            expect(p,['incomplete'])
            check('Missing icon visible in the integrity report','4/5' in p.locator('#offlineBuild').inner_text())
            p.locator('#offlineRepair').click()
            expect(p,['ready'])
            check('Verified repair without changes to the game data',releases(p)==a)
            context.set_offline(True)
            for path in ('','index.html?launch=1','DIVA_PULSE_JOUER.html'):
                boot(p,url+path)
                expect(p,['ready'])
                check('Offline start at '+(path or 'scope root'),not p.evaluate('navigator.onLine') and
                      p.locator('#offlineBuild').get_attribute('data-hash')==first)
            p.evaluate("""async()=>{
                const cache=await caches.open((await caches.keys())[0]);
                await cache.put(new URL('./index.html',location).href,new Response('damaged page'));
            }""")
            boot(p,url+'index.html')
            expect(p,['incomplete'])
            p.locator('#offlineRepair').click()
            expect(p,['ready'])
            check('Offline recovery uses the second verified HTML copy if one entry is corrupt',
                  p.locator('#offlineBuild').get_attribute('data-hash')==first and releases(p)==a)
            context.set_offline(False)
            # Present the new worker before the new HTML. A split deployment
            # must leave the entire old cache intact and the active app usable.
            shutil.copyfile(stage/'sw.js',live/'sw.js')
            status=update(p)
            check('Incoherent deployment is rejected with the complete old shell intact',
                  status=='redundant' and releases(p)==a)
            shutil.copyfile(ROOT/'sw.js',live/'sw.js')
            p.evaluate("""async()=>{
                const a=PulseApp;
                Object.assign(a.settings,{noFail:true,graphicsQuality:0,reduceMotion:true,hitSound:false});
                a.applySettings();await a.showView('library');await a.startGame('play');
                window.testTake=a.engine;
                window.testWorker=navigator.serviceWorker.controller;
            }""")
            check('No second shell pending when the player starts',releases(p)==a)
            for name in ['index.html','DIVA_PULSE_JOUER.html','sw.js']:
                shutil.copyfile(stage/name,live/name)
            check('A complete update remains waiting mid-play',update(p)=='installed')
            state=releases(p)
            check('Each release has an isolated cache and the original take keeps running',
                state['waiting'] and state['files']==[wanted,wanted] and p.evaluate("""()=>{
                    const a=PulseApp;
                    return a.view==='game'&&!a.paused&&a.engine===testTake&&a.audio.playing&&
                      testWorker===navigator.serviceWorker.controller&&!document.querySelector('[name=test-release]');
                }"""))
            check('Another navigation before closing would still get the first release',
                not p.evaluate("""async()=>(await(await fetch('./index.html')).text()).includes('name="test-release"')"""))
            p.close()
            watcher.wait_for_function("""async url=>{
                const r=await navigator.serviceWorker.getRegistration(url);
                return !r.waiting&&r.active?.state==='activated'&&(await caches.keys()).length===1
            }""",arg=url)
            context.set_offline(True)
            p=context.new_page()
            boot(p,url)
            expect(p,['ready'])
            final=releases(p)
            check('Offline reopening activates exactly the verified second shell',
                  p.locator('meta[name=test-release]').count()==1 and final['keys']!=a['keys'] and
                  final['files']==[wanted] and p.locator('#offlineBuild').get_attribute('data-hash')==second)
            stored=p.evaluate("""async()=>{
                const f=await PulseApp.store.get('assets','private-pack');
                const sum=await crypto.subtle.digest('SHA-256',await f.blob.arrayBuffer());
                return Array.from(new Uint8Array(sum),n=>n.toString(16).padStart(2,'0')).join('');
            }""")
            check('MMD bytes preserved through offline launches, repair and update',stored==digest(pack))
            assert not errors,errors
            (OUT/'offline.json').write_text(json.dumps({'engine':engine,'before':first,'after':second,
                'assets':wanted,'sourceSHA256':stored,'installability':faults,'errors':errors},indent=2))
        finally:
            context.close()
            server.shutdown()
            thread.join()
