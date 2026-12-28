"""ART-02/05. Compare three previews and verify the saved camera via a real reload."""
from hashlib import sha256
from pathlib import Path
from project_http import OUT, READY, check, project


def ready():
    p.wait_for_function("""()=>{
        const el=document.getElementById('venuePNG');
        return PulseApp.venuePreview&&el&&!el.disabled;
    }""")


with project(1120,920) as p:
    p.set_default_timeout(60000)
    p.evaluate("""async()=>{
        const a=window.a=PulseApp;
        a.song.scene.cast=['solea','onde','corail'];
        await a.saveSong();
        await a.applyScene();
        await a.showView('wardrobe');
        window.start=JSON.stringify(a.song);
        window.originalStage=a.stage;
    }""")
    p.locator('#venuePanel').evaluate('d=>d.open=true')
    p.locator('#venueTry').click()
    ready()
    p.screenshot(path=str(OUT/'venue-desk.png'))
    check('Separate preview, no movement of the song clock or writes',
          p.evaluate("""()=>a.venuePreview&&a.stage===originalStage&&!a.audio.playing&&
              JSON.stringify(a.song)===start&&document.getElementById('venueAngle').value==='180'"""))
    seen = set()
    for look, length in [('lagune',32),('braise',16),('aurore',48)]:
        p.locator('[data-look="'+look+'"]').click()
        ready()
        with p.expect_download() as downloading:
            p.locator('#venuePNG').click()
        file=downloading.value
        data=Path(file.path()).read_bytes()
        seen.add(sha256(data).hexdigest())
        check('Independent PNG with a complete panorama for '+look,
              data.startswith(b'\x89PNG') and len(data)>20000 and
              file.suggested_filename=='Diva-Pulse-'+look+'-180deg.png' and
              p.locator('#venueBeat').get_attribute('max')==str(length) and
              'interrompu' not in p.locator('#venueMessage').inner_text() and
              'indisponible' not in p.locator('#venueMessage').inner_text())
    check('All three PNGs differ',len(seen)==3)
    p.locator('#venueAuto').check()
    p.locator('#venueBeat').focus()
    p.keyboard.press('End')
    ready()
    check('Author framing locks the independent angle and keeps the original song',
          p.locator('#venueAngle').is_disabled() and p.locator('#venueBeat').input_value()=='48'
          and p.evaluate('JSON.stringify(a.song)===start'))
    p.keyboard.press('Escape')
    p.wait_for_function('!a.venuePreview')
    check('Closing the preview releases its context and leaves the selected look intact',
          p.evaluate("""()=>a.stage.available&&!a.stage.gl.isContextLost()&&
              document.getElementById('venueShot').getContext('webgl2').isContextLost()&&
              JSON.stringify(a.song)===start""") and p.locator('#venueLook').input_value()=='local')
    p.set_viewport_size(dict(width=390,height=844))
    p.locator('#venueTry').click()
    ready()
    p.locator('[data-look="aurore"]').click()
    p.locator('#venueAngle').focus()
    p.keyboard.press('Home')
    p.keyboard.press('ArrowRight')
    ready()
    p.screenshot(path=str(OUT/'venue-phone.png'))
    check('Keyboard angle, legible controls and no horizontal scrolling at 390 px',
          p.evaluate("""()=>{
            const v=a.venuePreview;
            return v.querySelector('#venueAngle').value==='1'&&v.scrollWidth<=v.clientWidth+1&&
              [...v.querySelectorAll('button')].every(b=>b.getBoundingClientRect().height>=44);
          }"""))
    for width,height in [(320,568),(390,844),(844,390)]:
        p.set_viewport_size(dict(width=width,height=height))
        p.locator('#modal').evaluate("d=>d.scrollTop=0")
        check(f'Title clears the close control at {width} px',
              p.evaluate("""()=>{
                const title=a.venuePreview.querySelector('h2').getBoundingClientRect();
                const close=document.getElementById('closeModal').getBoundingClientRect();
                const panel=a.venuePreview;
                return (title.right<=close.left||title.top>=close.bottom)&&panel.scrollWidth<=panel.clientWidth+1;
              }"""))
    p.set_viewport_size(dict(width=390,height=844))
    p.locator('#venueKeep').click()
    check('Selecting the look is still a draft',p.locator('#venueLook').input_value()=='aurore'
          and p.evaluate('JSON.stringify(a.song)===start'))
    p.locator('#venueSave').click()
    p.wait_for_function('!a.busy&&a.song.scene.venue?.look==="aurore"')
    p.locator('#sceneCamera').select_option('tour')
    p.wait_for_function('!a.busy&&a.stage.cameraMode==="tour"')
    check('Both settings reach the actual exported scene',p.evaluate("""async()=>{
        const pack=await PulseBundle.unpack(await a.exportBundle(a.song));
        const s=pack.raw.songs[0].scene;
        return s.camera==='tour'&&s.venue.look==='aurore';
    }"""))
    p.reload()
    p.wait_for_function(READY)
    p.evaluate("PulseApp.showView('wardrobe')")
    check('The selected ambience and full turn survive a reload',
          p.locator('#sceneCamera').input_value()=='tour' and p.locator('#venueLook').input_value()=='aurore')
    p.evaluate("""async()=>{
        await PulseApp.savePreferences({reduceMotion:true});
        document.getElementById('venuePanel').open=true;
    }""")
    p.locator('#venueTry').click()
    ready()
    check('Reduced motion offers explicit still choices without starting a moving shot',
          p.locator('#venueAuto').is_disabled() and p.locator('#venueBeat').is_disabled()
          and p.locator('#venueAngle').is_enabled())
    p.locator('#venueBack').click()
    p.wait_for_function('!PulseApp.venuePreview')
