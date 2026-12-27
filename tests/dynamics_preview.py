"""PER-05. Silent physics workbench in a frozen page and after real WebGL loss."""
from project_http import project,check,OUT
from model_corpus import IMPORT
import json

with project(910,690,back_cache=True) as p:
    p.set_default_timeout(40000)
    p.evaluate("window.a=PulseApp;window.s=a.stage;a.showView('settings')")
    p.evaluate(IMPORT,'couture/Defile.zip')
    p.evaluate("""async()=>{
        await a.showView('wardrobe');
        await a.savePreferences({adaptiveRendering:false,graphicsQuality:1,cinematicLighting:false});
        window.source=JSON.stringify([a.song.scene,a.song.charts]);
        window.world=()=>s.director?.models[0]?.secondaryWorld;
        window.cursor=()=>+physicsCursor27.value;
        window.snapshot=()=>JSON.stringify([cursor(),s.frame,world().stats,world().frames,world().items.map(b=>[b.p,b.q,b.v,b.w]),
            world().cloths.map(c=>c.points.map(p=>[p.p,p.v])),physicsCanvas27.toDataURL()]);
        window.tick=n=>new Promise(resolve=>{
            const step=()=>{if(--n)requestAnimationFrame(step);else resolve(s.frame);};
            requestAnimationFrame(step);
        });
        window.historyEvents=[];
        for(const name of ['pagehide','visibilitychange','freeze','resume','pageshow']){
            addEventListener(name,event=>{
                historyEvents.push([name,document.hidden,cursor(),event.persisted]);
                if(name==='freeze')window.held=snapshot();
            },true);
        }
        a.openSecondaryPhysics();
        physicsEnabled27.click();
        physicsGravity27.value='7';
        physicsGravity27.dispatchEvent(new Event('change'));
        await a.physicsDraftWrite;
    }""")
    p.wait_for_function("world()?.cloths.length===2")
    check('Idle preview never submits extra frames, including a zero-time pose',
          p.evaluate('async()=>s.frame===await tick(9)&&!a.audio.playing&&world().stats.steps===0'))
    check('Fast counters leave the live region for explicit user actions only',
          p.evaluate("""!physicsLive27.closest('[role="status"],[aria-live="polite"]')&&
              physicsTime27.getAttribute('aria-live')==='off'&&physicsMessage27.getAttribute('role')==='status'"""))
    p.evaluate('physicsPlay27.click()')
    p.wait_for_function("cursor()>.05&&world()?.stats.steps>0")
    # Chromium actually freezes and restores the original JavaScript realm.
    # No synthetic DOM event, manual seek or fake clock is used here.
    client=p.context.new_cdp_session(p)
    client.send('Page.enable')
    client.on('Page.backForwardCacheNotUsed',lambda info:
              print('Cannot resume document',info.get('notRestoredExplanations')))
    p.goto(p.url+'manifest.webmanifest')
    p.go_back(wait_until='commit')
    p.wait_for_function('window.historyEvents?.some(e=>e[0]==="pageshow"&&e[3])',timeout=12000)
    events=p.evaluate('historyEvents')
    print('Chromium events',events)
    check('Native page freeze and resume occur at the same timestamp',
          [e[0] for e in events]==['pagehide','visibilitychange','freeze','resume','visibilitychange','pageshow']
          and events[2][1] and not events[-1][1] and len(set(e[2] for e in events))==1)
    check('User must opt in to resume. Backlog, cloth, hair, clock and pixels stay exact',
          p.evaluate("""async()=>{
              await tick(8);
              return held===snapshot()&&physicsMessage27.innerText.includes('suspendu')&&
                   physicsPlay27.getAttribute('aria-pressed')==='false'&&!a.audio.playing;
          }"""))
    p.evaluate('window.time=cursor();physicsPlay27.click()')
    p.wait_for_function('cursor()>time&&world()?.stats.steps>0')
    p.evaluate('physicsPause27.click();window.second=snapshot()')
    check('Explicit play advances the solver, pausing stops both the clock and the GPU',
          p.evaluate('async()=>{await tick(8);return snapshot()===second&&!a.audio.playing}'))
    p.evaluate("""()=>{
        window.drawn=s.frame;
        physicsCursor27.value=3.21;
        physicsCursor27.dispatchEvent(new Event('input'));
        physicsCursor27.dispatchEvent(new Event('change'));
    }""")
    p.wait_for_function('world()?.inputTime===3.21')
    check('One draw on seek and a fresh simulation with an explanation',
          p.evaluate("""async()=>await tick(7)===drawn+1&&world().stats.steps===0&&
              world().stats.backlogSeconds===0&&physicsLive27.innerText.includes('curseur')"""))
    p.evaluate("""async()=>{
        await a.physicsDraftWrite;
        const ext=s.gl.getExtension('WEBGL_lose_context');
        window.restore=()=>ext.restoreContext();
        window.canvasBefore=physicsCanvas27.toDataURL();
        return new Promise(resolve=>{
            s.canvas.addEventListener('webglcontextlost',()=>resolve(true),{once:true});
            ext.loseContext();
        });
    }""")
    check('The latest image, position and unsaved controls survive WebGL loss',
          p.evaluate("""!s.available&&cursor()===3.21&&+physicsGravity27.value===7&&physicsEnabled27.checked&&
            physicsMessage27.innerText.includes('interrompue')&&physicsCanvas27.toDataURL()===canvasBefore"""))
    p.evaluate('restore()')
    p.wait_for_function('s.available&&!a.sceneRestoring&&world()?.inputTime===3.21')
    info=p.evaluate("""[s.frame,world().stats.steps,world().settings.gravity,physicsCanvas27.toDataURL()===canvasBefore,
        physicsLive27.innerText,!!a.audio.playing,s.lights,s.quality,s.cameraMode]""")
    print('Restored',info)
    check('Same drawing and unpublished gravity after context restoration, no automatic restart',
          p.evaluate("""async()=>{
              const now=s.frame;
              return await tick(6)===now&&world().stats.steps===0&&world().settings.gravity===7&&
                  physicsCanvas27.toDataURL()===canvasBefore&&s.gl.getError()===0&&
                  physicsLive27.innerText.includes('retour de la 3D')&&!a.audio.playing;
          }"""))
    with p.expect_download() as save:
        p.locator('#physicsExport27').click()
    report=json.loads(save.value.path().read_text())
    check('The downloadable report describes the restored two-layer dress and solver reset',
          report['settings']['gravity']==7 and report['reports'][0]['clothLayers']==2
          and report['reports'][0]['stats']['reason']=='retour de la 3D')
    p.set_viewport_size(dict(width=390,height=844))
    p.locator('#physicsPlay27').scroll_into_view_if_needed()
    check('Portrait layout stays within the modal',p.evaluate('modalContent.scrollWidth<=modalContent.clientWidth+1'))
    p.screenshot(path=str(OUT/'dynamics-preview.png'))
    p.evaluate('physicsPlay27.click()')
    p.wait_for_function('cursor()>3.22')
    p.keyboard.press('Escape')
    p.wait_for_function('!modal.open&&!a.physicsPreview')
    check('Closing during playback releases the simulation and preserves the published scene',
          p.evaluate("""!world()&&!s.secondarySettings.enabled&&!a.audio.playing&&
             JSON.stringify([a.song.scene,a.song.charts])===source"""))
    p.evaluate("a.showView('settings');a.openSecondaryPhysics()")
    p.wait_for_selector('#physicsRecovery28',state='visible')
    check('Reopening keeps the stored draft separate',p.evaluate('!physicsEnabled27.checked&&cursor()===0'))
    p.locator('#physicsRecover28').click()
    p.wait_for_function('cursor()===3.21&&world()?.stats.reason==="reprise du brouillon"')
    check('Explicit recovery keeps the last edited cursor, including on a static background',
          p.evaluate("world().settings.gravity===7&&world().stats.steps===0"))
    p.locator('#physicsSave27').click()
    p.wait_for_function('!a.busy&&!modal.open&&!a.physicsPreview')
    check('One explicit save publishes the settings and retires only that draft',
          p.evaluate("""async()=>a.song.scene.secondaryPhysics27.gravity===7&&
               a.song.scene.secondaryPhysics27.enabled&&!(await a.getPhysicsRecovery(a.song))"""))
