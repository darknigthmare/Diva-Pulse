"""Install the local PWA in a disposable Chromium profile. Stop its server, then launch it."""
from functools import partial
from http.server import ThreadingHTTPServer
import json
import os
from pathlib import Path
import tempfile
import threading
from playwright.sync_api import sync_playwright
from project_http import OUT, READY, ROOT, ARGS, check
from scene_http import Quiet


with tempfile.TemporaryDirectory(prefix='diva-pwa-') as tmp,sync_playwright() as pw:
    home=Path(tmp)/'home'
    home.mkdir()
    env={**os.environ,'HOME':str(home),'XDG_CONFIG_HOME':str(home/'config'),
         'XDG_CACHE_HOME':str(home/'cache'),'XDG_DATA_HOME':str(home/'data')}
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(ROOT))) as server:
        thread=threading.Thread(target=server.serve_forever,daemon=True)
        thread.start()
        url=f'http://127.0.0.1:{server.server_port}/'
        context=pw.chromium.launch_persistent_context(str(Path(tmp)/'profile'),
            executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=ARGS,
            no_viewport=True,env=env,headless=not bool(os.getenv('PULSE_PWA_VISIBLE')))
        errors=[]
        context.on('page',lambda p:p.on('pageerror',lambda e: errors.append(str(e))))
        p=context.pages[0]
        installed=False
        try:
            p.goto(url,wait_until='domcontentloaded')
            p.wait_for_function(READY)
            p.evaluate("""async()=>{
                PulseApp.showView('settings');
                await PulseApp.savePreferences({hudSkin:'copper',touchLayout:'split'});
            }""")
            p.locator('#enableOffline').click()
            p.wait_for_function('document.getElementById("offlineStatus").dataset.state==="ready"')
            cdp=context.new_cdp_session(p)
            check('Manifest ID matches the stable origin',cdp.send('Page.getAppId')['appId']==url)
            check('Chromium PWA has no installation errors',not cdp.send('Page.getInstallabilityErrors')['installabilityErrors'])
            shell=context.browser.new_browser_cdp_session()
            owner={'manifestId':url}
            shell.send('PWA.install',{**owner,'installUrlOrBundleUrl':url})
            installed=True
            # CDP installs default to a browser tab on Linux. Request an app window
            # for this origin inside the dedicated, temporary profile only.
            shell.send('PWA.changeAppUserSettings',{**owner,'displayMode':'standalone'})
            state=shell.send('PWA.getOsAppState',owner)
            check('Installed without file handlers or unsolicited badges',
                  state['badgeCount']==0 and state['fileHandlers']==[])
            context.new_page()  # Keep the temporary profile alive, outside the installed scope.
            p.close()
            server.shutdown()
            thread.join()
            server.server_close()
            with context.expect_page(timeout=30000) as opened:
                shell.send('PWA.launch',owner)
            app=opened.value
            app.wait_for_function(READY)
            print('Observed',app.url,app.evaluate("""()=>['standalone','minimal-ui','browser','window-controls-overlay']
                .filter(name=>matchMedia('(display-mode: '+name+')').matches)"""))
            check('Server stopped before the app was launched in a standalone window',
                app.url==url and app.evaluate("matchMedia('(display-mode: standalone)').matches"))
            check('Installed app can read saved settings and holds the exclusive writer lease',
                app.evaluate("""()=>{
                    const a=PulseApp;
                    return a.settings.hudSkin==='copper'&&a.settings.touchLayout==='split'&&
                        a.store.writerGuard==='locked'&&!a.store.readOnly;
                }"""))
            check('Practice starts in the installed app with no server',
                app.evaluate("""async()=>{
                    const a=PulseApp;a.settings.graphicsQuality=0;a.settings.hitSound=false;
                    await a.startGame('practice',{from:0,to:10,rate:1,loop:false,countClicks:false});
                    const ok=a.view==='game'&&a.mode==='practice'&&a.audio.playing&&a.engine.total>0;
                    a.pause();return ok;
                }"""))
            meta={'engine':shell.send('Browser.getVersion')['product'],'origin':'loopback',
                'standalone':True,'serverStopped':True,'profile':'temporary','os':state}
            app.close()
            assert not errors,errors
        finally:
            try:
                if installed:
                    shell.send('PWA.uninstall',owner)
                    print('PASS Uninstalled from the temporary Chromium profile')
            finally:
                context.close()
                if thread.is_alive():
                    server.shutdown()
                    thread.join()
    OUT.mkdir(exist_ok=True,parents=True)
    (OUT/'desktop-pwa.json').write_text(json.dumps({**meta,'removed':True},indent=2))
