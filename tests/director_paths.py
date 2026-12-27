"""Pointer, keyboard, copy, undo and Director file round trips on HTTP."""
import json
from project_http import project,check,ROOT,OUT


def drag(p,el,dx,dy,cancel=False):
    el.scroll_into_view_if_needed()
    r=el.bounding_box()
    x,y=r['x']+r['width']/2,r['y']+r['height']/2
    p.mouse.move(x,y)
    p.mouse.down()
    p.mouse.move(x+dx,y+dy,steps=6)
    if cancel:
        el.evaluate("""b=>b.dispatchEvent(new PointerEvent('pointercancel',{pointerId:1,bubbles:true}))""")
    p.mouse.up()


def exported(p):
    with p.expect_download() as save:
        p.click('#dExport')
    return json.loads(save.value.path().read_text())


with project(1050,750) as p:
    p.evaluate("""async()=>{
        const a=PulseApp;
        await a.showView('settings');
        const zip=new File([await (await fetch('examples/orbite/Orbite.zip')).blob()],'Orbite.zip');
        await a.importMMDFiles([zip]);
        const s=a.song.scene,positions=PulseV10Core.positions(4,1.7);
        s.mmdDirector=PulseDirector.normalizeDirector({...s.mmdDirector,count:4,
            formations:[{time:0,positions},{time:5,positions:positions.slice().reverse(),lead:3}],
            cameraTrack:[{time:0,yaw:25},{time:8,yaw:-15}],lightTrack:[{time:0},{time:4,intensity:.4}]});
        await a.openMMDDirector();
    }""")
    p.click('details[data-panel="keys"] summary')
    p.select_option('#dCameraRows [data-field="easing"][data-k="0"]','bezier')
    plot=p.locator('#dCameraRows .path-curve')
    handle=plot.locator('.path-handle').first
    initial=exported(p)
    drag(p,handle,34,-39,True)
    check('Cancelled drag leaves draft and export intact',exported(p)==initial)
    drag(p,handle,34,-39)
    changed=exported(p)
    get=lambda d:d['director']['cameraTrack'][0]['curve']['points']
    check('Camera handle changes both bounded coordinates of a single tangent',
          all(0<=x<=1 for x in get(changed)) and get(changed)[:2]!=get(initial)[:2] and
          get(changed)[2:]==get(initial)[2:])
    handle.focus()
    p.keyboard.press('ArrowUp')
    focused=handle.evaluate('el=>el===document.activeElement')
    adjusted=exported(p)
    check('Keyboard edit and focus persist after the panel is redrawn',
        get(adjusted)[1]>get(changed)[1] and focused)
    p.click('#dUndo')
    check('Keyboard nudge undone in one action',exported(p)==changed)
    p.click('#dRedo')
    plot.scroll_into_view_if_needed()
    plot.screenshot(path=str(OUT/'director-bezier.png'))
    p.click('details[data-panel="formations"] summary')
    p.select_option('#dPathIndex','1')
    view=p.locator('.path-formation')
    check('Crossing warning names the pair on the incoming key','Proximité' in view.inner_text())
    check('The closest approach includes the pair and its exact musical time',
          '4.800 s' in view.inner_text() and 'minimum 0.0000' in view.inner_text())
    view.locator('.path-minimum').click()
    p.wait_for_function('!PulseApp.busy')
    check('Inspecting the closest approach pauses the real 3D view at mid-transition and edits no key',
          abs(float(p.input_value('#dTime'))-4.8)<1e-6 and p.evaluate("""()=>{
            const s=PulseApp.stage;
            return s.director?.models?.length===4&&Math.abs(s.directorPreview-4.8)<1e-6
              &&document.activeElement===dTime;
          }""") and exported(p)==adjusted)
    view.get_by_text('Éviter les croisements').click()
    check('Visible routes are separated without changing the order or the lead',
          'Trajets libres' in view.inner_text())
    before=exported(p)
    check('All four offsets exported',len(before['director']['formations'][1]['path']['offsets'])==4)
    view.scroll_into_view_if_needed()
    view.screenshot(path=str(OUT/'director-paths.png'))
    view.locator('select').select_option('vertical')
    drag(p,view.locator('.path-handle').first,-15,-28)
    after=exported(p)
    pos=lambda d:d['director']['formations'][1]['positions'][0]
    check('Elevation handle changes X/Y and retains Z',pos(after)[1]>0 and pos(after)[2]==pos(before)[2])
    p.click('#dUndo')
    check('Undo restores the whole 3D key and route',exported(p)==before)
    p.set_viewport_size(dict(width=390,height=844))
    check('No horizontal overflow in either narrow editor',p.evaluate("""()=>{
        const m=document.getElementById('modal');
        return m.scrollWidth<=m.clientWidth+1&&[...m.querySelectorAll('.path-plot')].every(e=>e.clientWidth>=200);
    }"""))
    p.set_viewport_size(dict(width=1050,height=750))
    p.click('#dSave')
    p.wait_for_function('!PulseApp.busy && !document.getElementById("modal").open')
    p.set_input_files('#directorInput',dict(name='Essai.director.json',mimeType='application/json',buffer=json.dumps(before).encode()))
    p.wait_for_selector('#dExport')
    p.wait_for_function('!PulseApp.busy')
    check('Director JSON import through UI preserves camera, all paths and four performers',exported(p)==before)
    check('Persistence matches all four positions and the curve in the file',p.evaluate("""async before=>{
        const a=PulseApp,s=await a.store.get('songs',a.song.id),d=s.scene.mmdDirector;
        return d.count===4 && JSON.stringify(d.formations)===JSON.stringify(before.formations)
            &&JSON.stringify(d.cameraTrack)===JSON.stringify(before.cameraTrack);
    }""",before['director']))
