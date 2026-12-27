"""Edit an actual Japanese VMD and publish its copy without changing the source."""
from project_http import project,check,ROOT,OUT,READY
import base64

with project(1120,830) as p:
    p.set_default_timeout(12000)
    p.evaluate("""async()=>{
        const a=PulseApp;
        await a.showView('settings');
        const zip=new File([await (await fetch('examples/orbite/Orbite.zip')).blob()],'Orbite.zip');
        await a.importMMDFiles([zip]);
        const s=a.song.scene,slot=s.mmdDirector.slots[0],source=slot.motionAssetId;
        window.sourceId=source;
        window.oldSource=[...new Uint8Array(await (await a.store.get('assets',source)).blob.arrayBuffer())];
        window.oldScoreData=JSON.stringify(a.song.charts);
        window.oldSlot=JSON.stringify(s.mmdDirector.slots[1]);
        document.getElementById('openMotionDesk').click();
    }""")
    p.wait_for_function('!PulseApp.busy')
    check('Six tracks, correct local model and active source preselected',p.evaluate("""()=>{
        return document.querySelectorAll('#mdKind option').length===6 &&
          document.getElementById('mdSource').value===sourceId &&
          document.getElementById('mdModel').selectedOptions[0].text.includes('Vela') &&
          document.querySelector('#mdPreviewStatus').textContent==='';
    }"""))
    if not p.is_visible('#mdFrame'):
        raise AssertionError(p.inner_text('#mdStatus'))
    p.evaluate('document.getElementById("toast").hidden=true')
    p.screenshot(path=str(OUT/'motion-workspace.png'))
    p.select_option('#mdName','左腕')
    p.locator('#mdFrame').fill('37')
    p.locator('#mdFrame').press('Tab')
    p.fill('#md_pos1','1.25')
    p.fill('#md_rot2','24')
    p.click('#mdCurveBox summary')
    p.select_option('#mdChannel','3')
    p.locator('#mdCurve .path-fields input').first.fill('0.157')
    p.locator('#mdCurve .path-fields input').first.press('Tab')
    p.locator('#mdCurve .path-fields input').nth(1).fill('0.874')
    check('Resizing the curve cannot replace an uncommitted numeric edit',p.evaluate("""async()=>{
        const plot=document.querySelector('#mdCurve .path-plot');
        const field=document.querySelectorAll('#mdCurve .path-fields input')[1];
        const changed=new Promise(resolve=>{
            const watcher=new ResizeObserver(()=>{watcher.disconnect();requestAnimationFrame(resolve);});
            watcher.observe(plot);
        });
        const start=plot.clientWidth;
        plot.style.width=Math.floor(start*.6)+'px';
        await changed;
        return plot.clientWidth<start && field===document.activeElement && field.value==='0.874';
    }"""))
    p.click('#mdSet')
    check('Rotation and position were written to the selected bone key',
        p.input_value('#md_rot2')=='24' and p.input_value('#md_pos1')=='1.25' and p.is_enabled('#mdDelete'))
    p.click('#mdCopy')
    p.fill('#mdTo','45')
    p.click('#mdMove')
    check('Moving on an occupied frame is refused and remains undoable',
          'déjà' in p.inner_text('#mdStatus') and p.input_value('#mdFrame')=='37')
    p.fill('#mdTo','38')
    p.click('#mdMove')
    p.click('#mdUndo')
    p.click('#mdRedo')
    check('Undo/redo restores the precise frame and pose',p.input_value('#mdFrame')=='38' and p.input_value('#md_pos1')=='1.25')
    p.click('#mdDelete')
    p.click('#mdPaste')
    with p.expect_download() as save:
        p.click('#mdExport')
    payload=base64.b64encode(save.value.path().read_bytes()).decode()
    check('Actual downloaded VMD reopens with the same Bezier bytes and rotation',p.evaluate("""b=>{
        const m=PulseMMD.parseVmd(Uint8Array.from(atob(b),x=>x.charCodeAt(0)).buffer,{full:true});
        const k=m.bones.find(k=>k.name==='左腕'&&k.frame===38);
        const c=PulseMotionCodec.curve(k,3);
        return c[0]===20 && c[1]===111 && Math.abs(k.pos[1]-1.25)<1e-5 &&
            Math.abs(PulseSkeleton.toEuler(k.rot)[2]*180/Math.PI-24)<1e-4&&!m.cameraCount;
    }""",payload))
    p.click('#mdCurveBox summary')
    p.select_option('#mdKind','morphs')
    p.select_option('#mdName','あ')
    p.fill('#md_weight','.75')
    p.click('#mdSet')
    p.select_option('#mdKind','cameras')
    p.fill('#md_fov','44')
    p.click('#mdSet')
    p.select_option('#mdKind','lights')
    p.fill('#md_color1','.5')
    p.click('#mdSet')
    p.select_option('#mdKind','displays')
    p.uncheck('#md_ik1')
    p.click('#mdSet')
    p.check('#mdUseCamera')
    p.click('#mdRest')
    check('Neutral pose switch works independently of the timeline',p.get_attribute('#mdRest','aria-pressed')=='true')
    p.click('#mdRest')
    p.click('#mdRig summary')
    p.select_option('#mdFrom','頭')
    p.fill('#mdAngle2','5')
    p.click('#mdTestRig')
    check('Pose retarget preview is available without updating the owner',
          'Aperçu' in p.inner_text('#mdStatus') and p.evaluate('PulseApp.song.scene.mmdDirector.slots[0].motionAssetId===sourceId'))
    p.click('#mdAuto')
    p.click('#mdRig summary')
    p.click('#mdFeet summary')
    check('Foot IK contact candidates found on the animated PMM source',p.locator('#mdDetected option').count()>1)
    def stance_rows():
        return p.evaluate("""()=>[...document.querySelectorAll('#mdName option')]
          .filter(o=>['右足ＩＫ','左足ＩＫ','右足首','左足首','センター'].includes(o.value))
          .map(o=>o.text).sort()""")
    p.select_option('#mdKind','bones')
    original_rows=stance_rows()
    p.select_option('#mdDetected','0')
    p.check('#mdTwin')
    p.click('#mdPlant')
    check('A disabled IK key is preserved and blocks a conflicting double stance',
          'IK désactivée à l’image 38' in p.inner_text('#mdReading') and p.is_hidden('#mdPlantReset'))
    p.fill('#mdB','37')
    p.click('#mdPlantTest')
    check('The preview shows measured drift without writing the stance',
          p.is_visible('#mdPlantReset') and '38/38' in p.inner_text('#mdReading') and
          p.evaluate('PulseApp.song.scene.mmdDirector.slots[0].motionAssetId===sourceId'))
    p.click('#mdPlantReset')
    check('Return restores the draft',p.is_hidden('#mdReading') and 'Retour' in p.inner_text('#mdStatus'))
    p.click('#mdPlant')
    check('Baked contact is still a draft','stabilisé' in p.inner_text('#mdStatus') and
          '38/38' in p.inner_text('#mdReading') and p.is_hidden('#mdPlantReset'))
    p.focus('#mdMeasureFrame')
    p.keyboard.press('End')
    check('Keyboard measurement and preview use the same end frame',p.input_value('#mdFrame')=='37' and
          p.get_attribute('#mdMeasureFrame','aria-valuetext').startswith('Image 37') and
          p.get_attribute('#mdBeforeLine','d').count('L')==37)
    p.keyboard.press('ArrowLeft')
    p.click('#mdShowPose')
    check('Go to the pose returns focus to the keyboard timeline',p.input_value('#mdFrame')=='36'
          and p.evaluate("document.activeElement.id==='mdTracks'"))
    p.set_viewport_size(dict(width=390,height=844))
    p.locator('#mdMeasure').evaluate("el=>el.scrollIntoView({block:'center'})")
    check('The stance graph fits a portrait phone',p.evaluate("""()=>{
        return ['modal','mdFeet','mdMeasure'].every(id=>{
            const n=document.getElementById(id);
            return n.scrollWidth<=n.clientWidth+1;
        });
    }"""))
    p.screenshot(path=str(OUT/'motion-feet-phone.png'))
    p.set_viewport_size(dict(width=1120,height=830))
    p.locator('#mdFeet').evaluate("el=>el.scrollIntoView({block:'center'})")
    p.screenshot(path=str(OUT/'motion-feet.png'))
    baked_rows=stance_rows()
    p.click('#mdUndo')
    check('One undo removes the whole stance and its readout',p.is_hidden('#mdReading')
          and len(original_rows)==5 and original_rows==stance_rows() and original_rows!=baked_rows)
    p.click('#mdRedo')
    check('One redo restores both feet, both ankles and the centre',stance_rows()==baked_rows)
    p.click('#mdFeet summary')
    p.click('#mdProps summary')
    p.fill('#mdFrame','32')
    p.locator('#mdFrame').press('Tab')
    p.select_option('#mdAnchor','左手首')
    p.fill('#mdDelta2','1.75')
    p.click('#mdPin')
    check('Hand prop key is editable and remains a draft',p.input_value('#mdAnchor')=='左手首' and
        p.evaluate("PulseApp.song.scene.mmd.files.find(f=>f.role==='accessory').info.attachment.animation.length===3"))
    p.keyboard.press('Escape')
    check('Escape does not silently lose unpublished changes',p.evaluate('document.getElementById("modal").open') and
          'brouillon' in p.inner_text('#mdStatus'))
    p.click('#mdProps summary')
    p.set_viewport_size(dict(width=390,height=844))
    check('Narrow inspector does not overflow',p.evaluate("""()=>{
        const m=document.getElementById('modal');
        return m.scrollWidth<=m.clientWidth+1;
    }"""))
    p.set_viewport_size(dict(width=1120,height=830))
    p.check('#mdActivate')
    p.click('#mdSave')
    p.wait_for_function('!document.getElementById("modal").open || !document.getElementById("mdSave").disabled')
    if p.evaluate('document.getElementById("modal").open'):
        raise AssertionError(p.inner_text('#mdStatus'))
    check('Original VMD, notes and second slot unchanged after commit',p.evaluate("""async()=>{
        const a=PulseApp,s=a.song.scene,old=await a.store.get('assets',sourceId);
        const saved=await a.store.get('songs',a.song.id),current=saved.scene.mmdDirector.slots[0];
        return JSON.stringify([...new Uint8Array(await old.blob.arrayBuffer())])===JSON.stringify(oldSource)
          &&JSON.stringify(a.song.charts)===oldScoreData&&JSON.stringify(s.mmdDirector.slots[1])===oldSlot
          &&current.motionAssetId!==sourceId&&current.clips[0].motionAssetId===current.motionAssetId;
    }"""))
    p.reload()
    p.wait_for_function(READY)
    p.evaluate("PulseApp.showView('settings')")
    check('Persisted clip, morph, IK and camera use the two new files after reload',p.evaluate("""async()=>{
        const a=PulseApp,s=a.song.scene,clip=s.mmdDirector.slots[0].clips[0];
        const read=async id=>PulseMMD.parseVmd(await (await a.store.get('assets',id)).blob.arrayBuffer(),{full:true});
        const actor=await read(clip.motionAssetId),camera=await read(s.mmd.files.find(f=>f.role==='camera').id);
        const prop=s.mmd.files.find(f=>f.role==='accessory').info.attachment;
        const planted=['右足ＩＫ','左足ＩＫ','右足首','左足首','センター'].every(n=>
            actor.bones.filter(k=>k.name===n&&k.frame<=37).length===38);
        return planted&&prop.animation.some(k=>k.frame===32&&k.bone==='左手首'&&k.pos[2]===1.75)&&actor.morphs.some(m=>m.name==='あ'&&m.frame===38&&m.weight===.75)&&
            actor.displays.some(k=>k.frame===38&&!k.ik[1].enabled)&&actor.bones.some(k=>k.name==='左腕'&&k.frame===38)&&
            camera.cameras.some(c=>c.frame===38&&c.fov===44)&&camera.lights.some(k=>k.frame===38&&k.color[1]===.5);
    }"""))
