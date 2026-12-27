"""ART-01. Six authored performers on machines without WebGL2."""
import base64
import hashlib
from project_http import OUT, READY, check, project


def save(name, url):
    data = base64.b64decode(url.split(',', 1)[1])
    (OUT/('flat-'+name+'.png')).write_bytes(data)
    return hashlib.sha256(data).hexdigest()


with project(1120, 750) as p:
    p.add_init_script("""{
        const original=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(kind,...args){
            return kind==='webgl2'?null:original.call(this,kind,...args);
        };
    }""")
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    check('Labeled two-dimensional stage is active',
          p.evaluate("!PulseApp.stage.available&&!!document.querySelector('#fallbackStage')"))
    p.evaluate("""async()=>{
        const a=window.a=PulseApp;
        a.settings.graphicsQuality=1;
        a.settings.reduceMotion=false;
        a.applySettings();
        await a.showView('wardrobe');
    }""")
    for slot, name in enumerate(('SOLÉA', 'ONDE', 'CORAIL')):
        p.select_option('#castSlot', str(slot))
        choice = p.locator('#avatarGrid button').filter(has_text=name).first
        choice.focus()
        choice.press('Enter')
        p.wait_for_function('!a.busy')
        check(name+' remains selected and focused after keyboard activation',
              choice.evaluate("b=>b===document.activeElement&&b.getAttribute('aria-pressed')==='true'"))
    check('Three new choices persist under separate cast slots',
          p.evaluate("a.song.scene.cast.join(',')==='solea,onde,corail'"))
    p.screenshot(path=str(OUT/'flat-wardrobe.png'))
    p.set_viewport_size(dict(width=390, height=844))
    p.wait_for_function("document.querySelector('.stage-window').getBoundingClientRect().left===0 && fallbackStage.width===390")
    p.screenshot(path=str(OUT/'flat-mobile.png'))
    with p.expect_download() as taken:
        p.locator('#captureModel').click()
    snap = taken.value.path().read_bytes()
    check('Mobile capture is a real PNG with the expected stage size',
          snap.startswith(b'\x89PNG\r\n\x1a\n') and
          [int.from_bytes(snap[i:i+4], 'big') for i in [16,20]] ==
          p.evaluate("[fallbackStage.width,fallbackStage.height]") and len(snap)>5000)
    check('All choices fit even at phone width',p.evaluate("""()=>{
        const grid=document.querySelector('#avatarGrid');
        return grid.scrollWidth<=grid.clientWidth+1&&
            [...grid.querySelectorAll('button')].every(b=>b.scrollWidth<=b.clientWidth+1);
    }"""))
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    check('All slots survive an actual reload without WebGL',
          p.evaluate("PulseApp.song.scene.cast.join(',')==='solea,onde,corail'"))
    p.set_viewport_size(dict(width=960, height=620))
    p.evaluate("""async()=>{
        const a=window.a=PulseApp;
        await a.showView('settings');
        a.settings.graphicsQuality=1;
        a.settings.reduceMotion=false;
        a.applySettings();
        const c=document.createElement('canvas');
        c.style='width:960px;height:560px;position:fixed;left:-2000px';
        document.body.append(c);
        window.flat=(cast,costume='classic',time=2.2,style='wave',still=false)=>{
            Object.assign(a.song.scene,{cast,autoShow:null,dance:style,costumes:cast.map(()=>costume)});
            a.settings.reduceMotion=still;
            a.drawFallback(c,1000*time);
            return c.toDataURL();
        };
    }""")
    for family, ids in [('singers',['solea','onde','corail']), ('robots',['ambra','prisme','silex'])]:
        print(family)
        shots = p.evaluate("""ids=>{
            const solo=ids.map(id=>flat([id]));
            const trio=['classic','snow','neon','noir'].map(c=>flat(ids,c));
            const dance=flat(ids,'classic',2.92);
            const frozen=flat(ids,'classic',2.92,'wave',true);
            const restart=flat(ids,'classic',1.72,'wave',true);
            const loop=flat(ids);
            return {solo,trio,animated:dance!==trio[0],stable:frozen===restart&&loop===trio[0]};
        }""", ids)
        save(family, shots['trio'][0])
        check('Three identities and four distinct outfits',
              len(set(shots['solo']+shots['trio'])) == 7)
        check('Synchronized movement, reduced motion and deterministic seeks',
              shots['animated'] and shots['stable'])
    check('Distinctive local backdrops and lighting presets',p.evaluate("""()=>{
        const shots=new Set(),scene=a.song.scene,cast=['solea','onde','corail'];
        for(const stage of PulseStage.STAGES){
            scene.stage=stage.id;
            for(const look of ['local','lagune','aurore','braise']){
                scene.venue={look};
                shots.add(flat(cast));
            }
        }
        return shots.size===16;
    }"""))
    check('No more than one portrait per slot',p.evaluate("a.stage.flatPortraits.length===3"))
