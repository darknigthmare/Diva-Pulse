"""One shared native motion on rigs with rotated axes and different proportions."""
import base64
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile
from project_http import OUT, ROOT, READY, check, project


sys.path.insert(0,str(ROOT/'tools'))
import relay

example=ROOT/'examples/relais/Relais.zip'
with tempfile.TemporaryDirectory() as folder:
    relay.build(Path(folder))
    with ZipFile(example) as offered, ZipFile(Path(folder)/example.name) as fresh:
        check('The complete cast, texture, choreography and license can be rebuilt',
              offered.namelist()==fresh.namelist() and all(offered.read(n)==fresh.read(n) for n in offered.namelist())
              and offered.read('Relais/Vela.pmx')==(ROOT/'examples/orbite/Vela.pmx').read_bytes())


def snap(page,frame,tag):
    result=page.evaluate("""frame=>{
        const s=PulseApp.stage;
        s.directorPreview=frame/30;
        try{s.render(frame/30,120,{preview:true})}finally{delete s.directorPreview;}
        const d=s.director,gl=s.gl;
        const members=d.models.map((m,i)=>{
            const pose=PulseMMDInspection.describe(m,s,i+1,false);
            const bone=m.bones.find(t=>PulseRigMap.role(t.name)==='left.wrist');
            return {name:m.pmx.name,hand:[...bone.world].slice(12,15),ik:pose.anim.ik.converged,
                ...pose.anim.bones,frame:pose.anim.frame,state:pose.state,
                tracks:m.sampledMotion.retargeted||0,commands:[...m.sampledMotion.ikTracks.keys()]};
        });
        return {members,err:gl.getError(),png:s.canvas.toDataURL()};
    }""",frame)
    image=base64.b64decode(result.pop('png').split(',')[1])
    (OUT/('relays-'+tag+'.png')).write_bytes(image)
    print(tag,result,flush=True)
    return result,image


with project(990,680) as p:
    p.evaluate("""async()=>{
        const a=window.a=PulseApp;
        await a.showView('settings');
        window.start=JSON.stringify(a.song);
        window.files=(await a.store.all('assets')).length;
    }""")
    p.set_input_files('#mmdZipInput',str(example))
    p.wait_for_function('!a.busy && document.getElementById("miTogether")')
    check('An ensemble is optional and its extra controls are initially hidden',
          not p.is_checked('#miTogether') and not p.is_visible('#miBody') and p.is_disabled('#miPreview'))
    p.check('#miTogether')
    details=p.inner_text('#miMatches')
    print(details)
    check('The VMD names Vela and all twelve Aube aliases are matched',
          '12 alias' in details and '-28°' in details and p.is_enabled('#miPreview') and
          p.locator('#miBody option:checked').inner_text().endswith('Vela.pmx'))
    p.uncheck('#miTurn')
    check('Stage rotation is optional and separate from bone mapping',
          '-28°' not in p.inner_text('#miMatches') and '12 alias' in p.inner_text('#miMatches'))
    p.check('#miTurn')
    p.locator('[data-import-model]').last.uncheck()
    check('No one-person ensemble slips through preflight',p.is_disabled('#miCommit') and p.is_disabled('#miPreview'))
    p.locator('[data-import-model]').last.check()
    p.set_viewport_size(dict(width=320,height=660))
    p.locator('#miShare').evaluate("n=>n.scrollIntoView({block:'center'})")
    check('Small viewport remains usable',p.evaluate("""()=>{
        return [modal,miShare,miMatches,miBody.parentNode].every(el=>el.scrollWidth<=el.clientWidth+1);
    }"""))
    p.screenshot(path=str(OUT/'relays-panel.png'))
    p.set_viewport_size(dict(width=990,height=680))
    p.click('#miPreview')
    p.wait_for_function('!a.busy')
    print(p.inner_text('#miMessage'))
    check('A dual preview draws both actors and has no storage side effects',
          p.evaluate("""async()=>{
            const shot=a.lastMMDPreview;
            return shot?.rendered&&shot.members.length===2&&!shot.glError&&shot.members.every(
                m=>m.anim.bones.matched===12&&m.anim.expressions.matched===2)&&
                JSON.stringify(a.song)===start&&files===(await a.store.all('assets')).length;
          }"""))
    p.click('#miCommit')
    p.wait_for_function('!a.busy && !modal.open')
    check('Two Director slots refer to the same VMD and the original source file',
          p.evaluate("""()=>{
            const scene=a.song.scene,slots=scene.mmdDirector.slots;
            const source=scene.mmd.files.find(m=>m.role==='model'&&m.info.name==='Vela');
            return slots.length===2&&Math.abs(slots[1].rotationY+28)<.00001&&new Set(slots.map(s=>s.modelAssetId)).size===2&&
                new Set(slots.map(s=>s.clips[0].motionAssetId)).size===1&&slots.every(
                    s=>s.clips[0].rigSource===source.name&&s.clips[0].loop)&&
                scene.mmd.files.filter(f=>f.role==='motion').length===1;
          }"""))
    first,x=snap(p,15,'high')
    second,y=snap(p,45,'low')
    actors=first['members']
    check('Visible geometry, matched hands, knees and retargeted IK commands',
          first['err']==second['err']==0 and all(m['matched']==m['total']==m['moving']==12 and m['ik']==2
          and m['state']=='drawn' for m in actors) and actors[1]['tracks']==12
          and sorted(actors[1]['commands'])==['LeftFootIK','RightFootIK'])
    check('The same gesture moves each wrist through a visible arc',
          x!=y and all(abs(m['hand'][1]-n['hand'][1])>.1 for m,n in zip(actors,second['members'])))
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    p.evaluate("PulseApp.showView('settings')")
    p.wait_for_function("PulseApp.stage.director?.models.length===2")
    again,z=snap(p,15,'restored')
    check('Identical paused pose and pixels after reload',first==again and x==z)

    # Cut the connection before opening the embedded demo. The archive is
    # already in the HTML and preflight must not replace the active cast.
    p.evaluate("window.before=JSON.stringify(PulseApp.song.scene)")
    p.context.set_offline(True)
    with p.expect_download() as save:
        p.evaluate("document.getElementById('miSaveRelay').click()")
    check('Offline example download matches the original ZIP',
          save.value.suggested_filename=='Relais.zip' and save.value.path().read_bytes()==example.read_bytes())
    p.evaluate("document.getElementById('miRelay').click()")
    p.wait_for_function('!PulseApp.busy&&document.getElementById("miTogether")')
    check('Standalone duo starts from the embedded example without any connection',
          p.is_checked('#miTogether') and p.is_visible('#miCanvas') and '2 danseurs' in p.inner_text('#miMessage'))
    p.click('#miCancel')
    check('Cancelling the offline preview preserves the active timeline',
          p.evaluate('JSON.stringify(PulseApp.song.scene)===before&&PulseApp.stage.director?.models?.length===2'))

    # New origin, no storage, no SW, no example folder. Only the exact
    # bytes of the downloadable HTML are allowed through. The native
    # file: launch is also exercised by tests/engine_driver.cjs.
    p=p.context.browser.new_page(viewport=dict(width=1050,height=740),service_workers="block")
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    url="http://127.0.0.1/DIVA_PULSE_JOUER.html"
    def only_page(route):
        if route.request.url==url:
            route.fulfill(path=ROOT/'DIVA_PULSE_JOUER.html',content_type='text/html; charset=utf-8')
        else:
            route.abort()
    p.route('**/*',only_page)
    p.goto(url,wait_until='domcontentloaded')
    p.context.set_offline(True)
    xpaths=[]
    p.on('request',lambda r:xpaths.append(r.url) if r.url.startswith(('http://','https://')) else None)
    p.wait_for_function(READY)
    if p.locator('#modal').evaluate('el=>el.open'):
        p.keyboard.press('Escape')
    p.click('.nav[data-view="wardrobe"]')
    p.click('#mmdPanel > summary')
    p.click('#miRelay')
    p.wait_for_function('!PulseApp.busy&&document.getElementById("miTogether")')
    check('Standalone file boots and previews with no extra network request',
          p.is_visible('#miCanvas') and p.evaluate('PulseApp.lastMMDPreview?.members.length===2') and not xpaths)
    p.click('#miCancel')
    check('No song asset created on explicit cancellation from the file build',
          p.evaluate('!PulseApp.song.scene.mmd'))
    check("Standalone file has no script errors",not errors)
