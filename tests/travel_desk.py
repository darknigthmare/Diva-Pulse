"""Edit, compare, publish and reopen a model-space route in the real VMD studio."""
import base64
import json
from project_http import project, check, READY, OUT


def download(p, button):
    with p.expect_download() as save:
        p.click(button)
    return save.value.path().read_bytes()


def pick(p, data):
    with p.expect_file_chooser() as picker:
        p.click('#mdRoutePick')
    picker.value.set_files(dict(name='trajet.pulsetrajectory.json', mimeType='application/json', buffer=data))


def export_path(p):
    return json.loads(download(p, '#mdRouteExport'))


with project(1170, 892) as p:
    p.set_default_timeout(12000)
    p.evaluate("""async()=>{
        const a=window.a=PulseApp;
        await a.showView('settings');
        const zip=new File([await (await fetch('examples/orbite/Orbite.zip')).blob()],'Orbite.zip');
        await a.importMMDFiles([zip]);
        const d=a.song.scene.mmdDirector;
        window.sourceId=d.slots[0].motionAssetId;
        window.oldSource=[...new Uint8Array(await (await a.store.get('assets',sourceId)).blob.arrayBuffer())];
        window.oldScore=JSON.stringify(a.song.charts);
        window.oldSecond=JSON.stringify(d.slots[1]);
        d.formations=[{time:0,lead:0,visible:[true,true],positions:[[-1,0,-.25],[1,0,.25]]},
                      {time:3,lead:1,visible:[true,true],positions:[[-1.5,0,.25],[0,0,0]]}];
        a.song.scene.mmdDirector=PulseDirector.normalizeDirector(d);
        await a.store.put('songs',a.song);
        window.oldFormation=JSON.stringify(a.song.scene.mmdDirector.formations);
        openMotionDesk.click();
    }""")
    p.wait_for_function('!a.busy && !mdWorkspace.hidden')
    p.click('#mdTravel summary')
    p.wait_for_function('!mdRouteMeasure.hidden')
    initial=export_path(p)
    check('An actual Orbite trajectory has one X/Z position per frame and loses no French or Japanese metadata',
          initial['frames']==240 and initial['fps']==30 and initial['anchor']=='センター'
          and len(initial['points'])==241 and initial['points'][0]==[0,0]
          and max(abs(x) for x,z in initial['points'])>.1)
    p.locator('#mdRouteSeek').press('End')
    p.locator('#mdRouteSeek').press('ArrowLeft')
    check('The accessible route control and VMD inspector share the same clock',
          p.input_value('#mdFrame')=='239' and '239' in p.inner_text('#mdRouteAt'))
    p.select_option('#mdRouteAnchor','全ての親')
    check('Changing the tracked joint only affects the measurement',
          export_path(p)['anchor']=='全ての親' and p.is_disabled('#mdSave'))
    p.select_option('#mdRouteAnchor',initial['anchor'])
    p.click('#mdStill')
    check('A stationary actor stays at the origin on all frames and the reference remains visible',
          all(pair==[0,0] for pair in export_path(p)['points']) and p.is_visible('#mdRouteRef'))
    p.click('#mdRouteClear')
    pick(p,b'<!DOCTYPE html>')
    p.wait_for_function('mdRouteMessage.textContent.includes("invalide")')
    check('Malformed JSON does not replace the draft or create an undo step',not p.is_visible('#mdRouteMatch'))
    pick(p,json.dumps({**initial,'anchor':'Root'}).encode())
    p.wait_for_function('mdRouteMessage.textContent.includes("Root")')
    check('Importing a foreign anchor leaves the original selection intact',
          not p.is_visible('#mdRouteMatch') and p.input_value('#mdRouteAnchor')==initial['anchor'])
    pick(p,json.dumps(initial).encode())
    p.wait_for_function('!mdRouteMatch.hidden')
    check('The comparison preview does not apply the imported route',all(pair==[0,0] for pair in export_path(p)['points']))
    p.click('#mdRouteApply')
    check('Reapplying the exported JSON restores the original path without a one-frame shift',export_path(p)==initial)
    p.click('#mdUndo')
    p.click('#mdUndo')
    check('Two operations, two undos and the exact initial state',p.is_disabled('#mdSave') and export_path(p)==initial)
    p.click('#mdRedo')
    p.click('#mdRouteClear')
    custom={**initial, 'points':[[round(t*.02,6),round(x+z+.003*t,6)] for t,(x,z) in enumerate(initial['points'])]}
    pick(p,json.dumps(custom).encode())
    p.wait_for_function('!mdRouteMatch.hidden')
    p.click('#mdRouteApply')
    check('Imported curves with a distinct end point replace the horizontal translation',export_path(p)==custom)
    p.click('#mdLoopAll')
    completed=export_path(p)
    check('The full loop closes the horizontal path and preserves its adjustable part',
          completed['points'][0]==completed['points'][-1] and any(x!=0 or z!=0 for x,z in completed['points']))
    p.locator('#mdRouteSeek').press('Home')
    for _ in range(3):
        p.locator('#mdRouteSeek').press('PageUp')
    p.locator('#mdTravel').evaluate("el=>el.scrollIntoView({block:'center'})")
    p.screenshot(path=str(OUT/'travel.png'))
    for width,height in [(390,844),(320,568)]:
        p.set_viewport_size(dict(width=width,height=height))
        check(str(width)+'px layout preserves the graph, controls and measurements',p.evaluate("""()=>{
            return [modal,mdTravel,mdRouteMeasure].every(el=>el.clientWidth+1>=el.scrollWidth)
               && mdRouteMap.getBoundingClientRect().width>180 && mdRouteSeek.offsetWidth>180;
        }"""))
        p.locator('#mdRouteMeasure').evaluate("el=>el.scrollIntoView({block:'center'})")
        p.screenshot(path=str(OUT/('travel-'+str(width)+'.png')))
    p.set_viewport_size(dict(width=1170,height=892))
    raw=download(p,'#mdExport')
    check('The actual VMD contains the same poses at both ends and preserves the IK switches',
          p.evaluate("""b=>{
            const m=PulseMMD.parseVmd(Uint8Array.from(atob(b),x=>x.charCodeAt(0)).buffer,{full:true});
            const tracks=PulseMMD.compileMotions([m]),s=Object.create(PulseStage.Stage.prototype);
            const same=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<1e-6);
            for(const keys of tracks.boneTracks.values()){
                const p=s._mmdSample(keys,0),q=s._mmdSample(keys,240);
                if(!same(p.pos,q.pos)||!same(p.rot,q.rot)&&!same(p.rot,q.rot.map(v=>-v)))return false;
            }
            const raw=PulseMMD.parseVmd(new Uint8Array(oldSource).buffer,{full:true});
            return JSON.stringify(raw.displays)===JSON.stringify(m.displays)&&!m.cameraCount;
        }""",base64.b64encode(raw).decode()))
    p.check('#mdActivate')
    p.click('#mdSave')
    p.wait_for_function('!modal.open||!mdSave.disabled')
    if p.evaluate('modal.open'):
        raise AssertionError(p.inner_text('#mdStatus'))
    check('The source, score, stage formation and second performer remain untouched',p.evaluate("""async()=>{
        const d=a.song.scene.mmdDirector;
        return d.slots[0].motionAssetId!==sourceId&&JSON.stringify(a.song.charts)===oldScore
          &&JSON.stringify(d.slots[1])===oldSecond&&d.formations.length===2&&JSON.stringify(d.formations)===oldFormation
          &&JSON.stringify([...new Uint8Array(await (await a.store.get('assets',sourceId)).blob.arrayBuffer())])===JSON.stringify(oldSource);
    }"""))
    active=p.evaluate('a.song.scene.mmdDirector.slots[0].motionAssetId')
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    p.evaluate("async()=>{await PulseApp.showView('settings');openMotionDesk.click();}")
    p.wait_for_function('!PulseApp.busy && !mdWorkspace.hidden')
    p.click('#mdTravel summary')
    p.wait_for_function('!mdRouteMeasure.hidden')
    after=export_path(p)
    check('The selected copy survives a restart and yields byte-identical native VMD data',
          p.input_value('#mdSource')==active and download(p,'#mdExport')==raw)
    check('The displayed trajectory after a VMD float32 round trip remains precise to one millionth',
          after['frames']==completed['frames'] and max(abs(x-y) for a,b in zip(after['points'],completed['points'])
          for x,y in zip(a,b))<1e-6)
