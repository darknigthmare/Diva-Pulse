"""DIR-09/ANI-09. Real curve controls, binary camera copy and protected revisions."""
import base64
from hashlib import sha256
import json

from project_http import OUT, READY, ROOT, check, project


def main():
    proof=dict(test='tests/curve_commit.py',checks=[])
    def verified(label,value):
        check(label,value);proof['checks'].append(label)
    with project(1120,830) as p:
        p.set_default_timeout(60_000)
        response=p.reload(wait_until='domcontentloaded');p.wait_for_function(READY)
        served=response.body()
        if not all((ROOT/('src/'+f)).read_bytes() in served for f in ['stage-handles.js','motion-desk.js','autoshow-app.js','director-app.js']):
            raise AssertionError('The HTTP build must include the current curve and Auto Show sources')
        proof.update(build=sha256(served).hexdigest(),browser=p.context.browser.version)
        p.evaluate('''async()=>{
            const a=PulseApp;await a.showView('settings');
            a.openModal('<h2>Courbe locale de contrôle</h2><div id="curveProbe"></div>');
            window.curveOutcome=false;window.curveApplied=0;
            window.curveControl=PulseHandles.curveEditor(document.getElementById('curveProbe'),[.2,.3,.8,.9],()=>{
                curveApplied++;if(curveOutcome==='throw')throw Error('QA refused');
                if(curveOutcome==='pending')return new Promise(resolve=>{window.curveRelease=resolve});
                return curveOutcome;
            });
        }''')
        field=p.locator('#curveProbe input').first
        field.fill('.6');field.press('Tab')
        verified('Explicit rejection restores the accepted tangent and leaves the controls usable',
                 field.input_value()=='0.2' and p.evaluate('curveControl.read()[0]===.2')
                 and not field.is_disabled() and 'refusée' in p.locator('#curveProbe .path-alert').inner_text())
        p.evaluate('curveOutcome="throw"');field.fill('.6');field.press('Tab')
        verified('A thrown curve edit is explained without an uncaught page error',
                 field.input_value()=='0.2' and 'QA refused' in p.locator('#curveProbe .path-alert').inner_text())
        p.evaluate('curveOutcome="pending"');field.fill('.6');field.press('Tab')
        verified('An asynchronous decision disables only its curve controls',
                 field.is_disabled() and not p.locator('#closeModal').is_disabled())
        p.evaluate('curveRelease(false)');p.wait_for_function('!document.querySelector("#curveProbe input").disabled')
        verified('Rejected asynchronous edits release the controls and retain the original value',field.input_value()=='0.2')
        field.fill('.6');field.press('Tab');p.evaluate('curveRelease(true)')
        p.wait_for_function('!document.querySelector("#curveProbe input").disabled')
        verified('Accepted asynchronous edits adopt the value and show actual curve samples',
                 field.input_value()=='0.6' and p.evaluate('JSON.parse(document.querySelector("#curveProbe output").dataset.samples).every((v,i)=>Math.abs(v-PulsePath.cubic(...curveControl.read(),[.25,.5,.75][i]))<1e-12)'))
        p.click('#closeModal')
        p.evaluate('''async()=>{
            const a=PulseApp;const zip=new File([await(await fetch('examples/orbite/Orbite.zip')).blob()],'Orbite.zip');
            await a.importMMDFiles([zip]);
            window.curveSourceScene=JSON.stringify(a.song.scene);window.curveCharts=JSON.stringify(a.song.charts);
            window.curveAssets=(await a.store.all('assets')).map(x=>x.id).sort();
            document.getElementById('openMotionDesk').click();
        }''')
        p.wait_for_function('!PulseApp.busy');p.locator('#mdFrame').wait_for()
        p.select_option('#mdKind','cameras');p.fill('#mdFrame','60');p.locator('#mdFrame').press('Tab')
        p.locator('#mdCurveBox summary').click()
        curves=[[20,111,90,120],[10,30,100,110],[15,80,85,100],[25,40,90,120],[30,100,110,110],[40,60,100,90]]
        for channel,values in enumerate(curves):
            p.select_option('#mdChannel',str(channel))
            for i,value in enumerate(values):
                f=p.locator('#mdCurve input').nth(i);f.fill(str((value+.2)/127));f.press('Tab')
            actual=[float(v) for v in p.locator('#mdCurve input').evaluate_all('rows=>rows.map(r=>r.value)')]
            if not all(abs(v*127-values[i])<1e-10 for i,v in enumerate(actual)):
                raise AssertionError('Displayed VMD points must equal the bytes written')
        verified('All six camera channels display the exact VMD quantization before key insertion',
                 p.locator('#mdCurve output').get_attribute('data-steps')=='127'
                 and '/ 127' in p.locator('#mdCurve output').inner_text())
        p.click('#mdSet')
        with p.expect_download() as save:p.click('#mdExport')
        payload=base64.b64encode(save.value.path().read_bytes()).decode()
        result=p.evaluate('''({payload,curves})=>{
            const bytes=Uint8Array.from(atob(payload),c=>c.charCodeAt(0)),m=PulseMMD.parseVmd(bytes.buffer,{full:true});
            const k=m.cameras.find(k=>k.frame===60),again=PulseMotionCodec.writeVmd(m);
            const s=Object.create(PulseStage.Stage.prototype),second=PulseMMD.parseVmd(again,{full:true});
            let error=0;
            for(let f=0;f<=240;f++){
                const a=s._mmdSample(m.cameras,f/3,'camera'),b=s._mmdSample(second.cameras,f/3,'camera');
                const values=k=>[...k.pos,...k.rot,k.distance,k.fov];
                values(a).forEach((v,j)=>error=Math.max(error,Math.abs(v-values(b)[j])));
            }
            return {curves:curves.every((v,i)=>JSON.stringify(PulseMotionCodec.curve(k,i,true))===JSON.stringify(v)),
                bytes:bytes.every((v,i)=>v===new Uint8Array(again)[i])&&bytes.length===again.byteLength,error};
        }''',dict(payload=payload,curves=curves))
        verified('The downloaded binary camera retains six curves, exact bytes and 241 renderer samples',
                 result['curves'] and result['bytes'] and result['error']==0)
        proof['cameraRoundTrip']=result
        p.click('#mdUndo');p.click('#mdRedo')
        with p.expect_download() as redo:p.click('#mdExport')
        verified('Undo and redo restore the exact binary camera edit',redo.value.path().read_bytes()==save.value.path().read_bytes())
        p.evaluate('''()=>{
            const a=PulseApp;window.curveAtomic=a.store.atomic;
            a.store.atomic=async()=>{throw Error('QA camera commit refused')};
        }''')
        p.check('#mdActivate');p.click('#mdSave')
        p.wait_for_function('document.getElementById("mdStatus").textContent.includes("QA camera commit refused")')
        verified('A refused commit preserves the owner, original assets and a retryable draft',
                 p.evaluate('async()=>JSON.stringify(PulseApp.song.scene)===curveSourceScene&&JSON.stringify(PulseApp.song.charts)===curveCharts&&JSON.stringify((await PulseApp.store.all("assets")).map(x=>x.id).sort())===JSON.stringify(curveAssets)')
                 and p.locator('#mdSave').is_enabled() and p.locator('#mdWorkspace').evaluate('el=>!el.inert'))
        p.evaluate('()=>{PulseApp.store.atomic=curveAtomic}')
        p.click('#mdSave');p.wait_for_function('!document.getElementById("modal").open')
        verified('Explicit retry commits a new camera copy without changing the note chart',
                 p.evaluate('JSON.stringify(PulseApp.song.charts)===curveCharts&&JSON.stringify(PulseApp.song.scene)!==curveSourceScene'))
        # An asynchronous analysis must not publish over either kind of newer working copy.
        races=p.evaluate('''async()=>{
            const a=PulseApp;await a.audio.init();const owner=a.song;
            const analyze=a.audio.analyze,put=a.store.put;let writes=0;
            a.store.put=async function(...args){writes++;return put.apply(this,args)};
            a.buffers.set(owner.id,a.audio.ctx.createBuffer(1,1,22050));
            const outcomes=[];
            try{for(const replace of [false,true]){
                a.song=owner;let release;
                a.audio.analyze=()=>new Promise(resolve=>{release=resolve});
                const pending=a.analyzeAutoShow(owner).then(()=>false,e=>/ont changé/.test(e.message));
                if(replace)a.song=structuredClone(owner);
                a.song.scene.camera='close';a.song.scene.autoShow.locks.camera=true;
                const before=JSON.stringify(a.song);release({version:6,duration:owner.duration,bpm:120,confidence:.8,phase:0,energy:[],onsets:[],tempoWindows:[]});
                outcomes.push(await pending&&JSON.stringify(a.song)===before);
            }}finally{a.song=owner;a.audio.analyze=analyze;a.store.put=put;}
            return {outcomes,writes};
        }''')
        verified('A delayed Auto Show analysis cannot overwrite manual locks or a same-ID replacement',
                 races['outcomes']==[True,True] and races['writes']==0)
        proof['analysisRaces']=races
        p.evaluate('''()=>{
            const a=PulseApp,p=a.song.scene.autoShow;
            window.curveAnalyze=a.audio.analyze;
            p.locks=Object.fromEntries(PulseAutoShow.TRACKS.map(k=>[k,false]));
            p.overrides=Object.fromEntries(PulseAutoShow.TRACKS.map(k=>[k,false]));
            p.snapshots=PulseAutoShow.snapshots(a.song.scene);p.cameraTrack[0].yaw=47.123;
            a.audio.analyze=async()=>({version:6,duration:a.song.duration,bpm:120,confidence:.8,phase:0,energy:[],onsets:[],tempoWindows:[]});
            a.openAutoShow();
        }''')
        for track in ('stage','choreography','formations','camera','lighting'):
            p.locator('#asLock-'+track).check()
        p.fill('#asSeed','37')
        p.evaluate('''()=>{
            document.getElementById('asAnalyze').click();
            document.getElementById('asLock-camera').checked=false;document.getElementById('asSeed').value='99';
        }''')
        p.wait_for_function('!PulseApp.busy&&document.getElementById("modal").open&&!!document.getElementById("asSeed")')
        verified('Reanalysis captures every visible lock and option before its first asynchronous wait',
                 p.evaluate('PulseAutoShow.TRACKS.every(k=>PulseApp.song.scene.autoShow.locks[k])&&PulseApp.song.scene.autoShow.seed===37&&PulseApp.song.scene.autoShow.cameraTrack[0].yaw===47.123'))
        p.evaluate('()=>{PulseApp.audio.analyze=curveAnalyze}')
        p.reload(wait_until='domcontentloaded');p.wait_for_function(READY)
        p.evaluate('async()=>{await PulseApp.showView("settings");document.getElementById("openMotionDesk").click()}')
        p.wait_for_function('!PulseApp.busy');p.select_option('#mdKind','cameras')
        p.fill('#mdFrame','60');p.locator('#mdFrame').press('Tab');p.locator('#mdCurveBox summary').click()
        p.select_option('#mdChannel','5')
        verified('A cold IndexedDB reload restores the saved camera tangent bytes',
                 [round(float(v)*127) for v in p.locator('#mdCurve input').evaluate_all('rows=>rows.map(r=>r.value)')]==curves[5])
        p.screenshot(path=OUT/'curve-camera-committed.png')
    (OUT/'curve-commit.json').write_text(json.dumps(proof,indent=2)+'\n')
    print('BUILD',proof['build'],flush=True)
    print('REPORT',OUT/'curve-commit.json',flush=True)


if __name__=='__main__':main()
