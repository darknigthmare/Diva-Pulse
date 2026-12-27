"""Input injection through Chromium's native pointer processing, no physical hardware."""
from project_http import project,check,OUT

with project(390,844,has_touch=True,is_mobile=True) as p:
    p.evaluate("""async()=>{
        const a=PulseApp;
        await a.showView('settings');
        await a.importMMDFiles([new File([await (await fetch('examples/orbite/Orbite.zip')).blob()],'Orbite.zip')]);
        const d=a.song.scene.mmdDirector;
        d.slots[0].clips[0].start=3;
        d.slots[0].clips[0].end=16;
        d.cameraTrack=[{time:4,yaw:25},{time:19,yaw:-15}];
        window.stored=JSON.stringify(a.song.scene);
        window.events=[];
        for(const name of ['pointerdown','pointercancel','lostpointercapture','pointerup'])
            window.addEventListener(name,e=>{
                if(e.target.closest?.('.director-block')||!e.isPrimary)events.push([name,e.pointerType,e.isPrimary,e.pointerId]);
            },true);
        await a.openMMDDirector();
    }""")
    p.select_option('#dSnap','0')
    cdp=p.context.new_cdp_session(p)
    block=p.locator('[data-event-key="clip:0:0"]')
    def coords():
        block.evaluate("b=>b.scrollIntoView({block:'center',inline:'center',behavior:'instant'})")
        box=block.bounding_box()
        x=box['x']+box['width']/2
        y=box['y']+box['height']/2
        assert p.evaluate("([x,y])=>document.elementFromPoint(x,y).dataset.eventKey==='clip:0:0'",[x,y])
        return (round(x),round(y))
    def touch(kind,points):
        cdp.send('Input.dispatchTouchEvent',dict(type='touch'+kind,touchPoints=[
            dict(x=x,y=y,id=i+1,radiusX=3,radiusY=3) for i,(x,y) in enumerate(points)]))
    def pen(kind,x,y):
        cdp.send('Input.dispatchMouseEvent',dict(type='mouse'+kind,x=x,y=y,pointerType='pen',
            button='left',buttons=0 if kind=='Released' else 1,clickCount=1,force=.55))
    def left():
        return block.evaluate('b=>parseFloat(b.style.left)')
    def intact():
        return p.evaluate("""()=>{
            const a=PulseApp;
            return !a.directorRecoveries.get(a.song.id)?.director&&stored===JSON.stringify(a.song.scene)
                &&document.getElementById('dUndo').disabled;
        }""")
    start=left()
    block.focus()
    block.press('Enter')
    check('Keyboard exposes a selected button with human-readable name at phone width',
          block.get_attribute('aria-pressed')=='true' and
          p.get_by_role('button',name='Danseur 1, clip 1',exact=False,pressed=True).count()==1)
    block.press('Space')
    x,y=coords()
    touch('Start',[(x,y)])
    touch('Move',[(x+24,y)])
    check('Touch drag changes the preview',left()>start)
    touch('Cancel',[])
    check('Native touch cancellation restores selection and geometry without publishing',
          intact() and left()==start and block.get_attribute('aria-pressed')=='false')
    touch('Start',[(x,y)])
    touch('Move',[(x+27,y)])
    touch('Start',[(x+27,y),(x+40,y+14)])
    touch('Move',[(x+38,y),(x+40,y+16)])
    touch('End',[])
    check('Second contact aborts the whole preview',intact() and left()==start)
    for reason in ['escape','blur','release']:
        x,y=coords()
        pen('Pressed',x,y)
        pen('Moved',x+31,y)
        check('Pen preview before '+reason,left()>start)
        if reason=='escape':
            p.keyboard.press('Escape')
        elif reason=='blur':
            p.evaluate("window.dispatchEvent(new Event('blur'))")
        else:
            block.evaluate("""b=>b.releasePointerCapture(events.at(-1)[3])""")
            pen('Moved',x+36,y)
        pen('Released',x+39,y)
        check(reason+' leaves the draft unchanged and the dialog open',
              left()==start and intact() and p.locator('#modal').is_visible())
    x,y=coords()
    touch('Start',[(x,y)])
    touch('Move',[(x+29,y)])
    touch('End',[])
    check('Fresh touch after interruptions commits one edit',left()>start and not p.is_disabled('#dUndo'))
    p.click('#dUndo')
    check('One undo restores the entire drag',left()==start)
    x,y=coords()
    pen('Pressed',x,y)
    pen('Moved',x+33,y)
    pen('Released',x+33,y)
    check('Subsequent pen drag works and the saved scene remains unmodified',
          left()>start and p.evaluate('JSON.stringify(PulseApp.song.scene)===stored'))
    coords()
    p.screenshot(path=OUT/'director-touch.png')
    events=p.evaluate('events')
    check('Browser produced touch, multiple primary states, pen and lost capture',
          {'pen','touch'}<={e[1] for e in events} and any(e[0]=='pointercancel' for e in events)
          and any(e[0]=='lostpointercapture' for e in events) and any(not e[2] for e in events))
