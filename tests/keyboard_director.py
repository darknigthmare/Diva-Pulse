"""Native key commands for concert queues and a Director project over HTTP."""
from project_http import project,check,OUT
import json

with project(390,844,has_touch=True,is_mobile=True,reduced_motion='reduce') as p:
    p.set_default_timeout(16000)
    p.evaluate("""()=>{
        const a=window.a=PulseApp;
        a.settings.graphicsQuality=0;
        a.setlistDialog();
    }""")
    p.locator('#queueAdd').focus()
    p.keyboard.press('Space')
    check('Ajout clavier sans retour au champ de titre',
          p.evaluate("a.queueDraft.length===1 && document.activeElement.id==='queueAdd'"))
    p.keyboard.press('Escape')
    p.evaluate("""async()=>{
        await a.selectSong(a.songs[1].id);
        a.setlistDialog();
    }""")
    p.locator('#queueAdd').press('Enter')
    p.locator('#queueList [data-move="1"]').first.press('Space')
    check('Le morceau suit le déplacement et le focus reste sur sa ligne',
          p.evaluate("""()=>a.queueDraft[0].songId===a.song.id&&
              document.activeElement.closest('.event-row')===document.getElementById('queueList').lastElementChild"""))
    check('Les actions sur les morceaux sont nommées pour le lecteur',
          all(word in p.locator('#queueList').aria_snapshot() for word in ('Monter','Retirer','Descendre')))
    p.evaluate("""()=>{
        window.put=a.store.put.bind(a.store);
        a.store.put=async()=>{throw Error('refus contrôlé')};
    }""")
    p.locator('#queueSave').press('Enter')
    p.wait_for_function("!a.busy && document.getElementById('queueStatus').textContent.includes('refus contrôlé')")
    check('Aucune liste fantôme, reprise possible après refus',p.evaluate(
        "a.queueDraft.length===2 && !a.v3State.setlists.length && !document.getElementById('queueSave').disabled"))
    p.evaluate("()=>{a.store.put=put}")
    p.locator('#queueSave').press('Space')
    p.wait_for_function("!a.busy && a.v3State.setlists.length===1")
    check('Écriture atomique relue après réessai',p.evaluate("""async()=>{
        const s=await a.store.get('settings','v3-state');
        return s.setlists.length===1&&JSON.stringify(s.setlists[0].entries)===JSON.stringify(a.queueDraft);
    }"""))
    p.keyboard.press('Escape')
    p.evaluate("""async()=>{
        await a.showView('settings');
        const zip=new File([await (await fetch('examples/orbite/Orbite.zip')).blob()],'Orbite.zip');
        await a.importMMDFiles([zip]);
        const s=a.song.scene;
        const positions=Array.from({length:4},()=>[0,0,0]);
        s.mmdDirector=PulseDirector.normalizeDirector({...s.mmdDirector,count:4,formations:[{time:0,positions}]});
        await a.openMMDDirector();
    }""")
    check('Titre du Director au premier plan',p.evaluate("document.activeElement.matches('#modal h2')"))
    p.locator('#dSelectAll').focus()
    p.keyboard.press('Space')
    check('Espace sélectionne les clés sans lancer la lecture',
          p.locator('#dSelected').inner_text()[0]!='0' and
          p.locator('#dPlay').get_attribute('aria-pressed')=='false' and p.evaluate('!a.busy'))
    p.keyboard.press('Tab')
    p.keyboard.press('Space')
    check('La touche Tab atteint directement Désélectionner',p.locator('#dSelected').inner_text()[0]=='0')
    p.locator('#dCamera').focus()
    old=p.locator('#dCamera').is_checked()
    p.keyboard.press('Space')
    check('Le contrôle garde le focus après reconstruction',
          p.locator('#dCamera').is_checked()!=old and p.evaluate("document.activeElement.id==='dCamera'"))
    p.locator('[data-panel="formations"] summary').press('Space')
    handles=p.locator('.path-formation .path-handle')
    for w,h in [(390,844),(800,520),(320,568),(1280,800)]:
        p.set_viewport_size(dict(width=w,height=h))
        handles.first.evaluate("b=>b.parentElement.scrollIntoView({block:'center',behavior:'instant'})")
        p.evaluate("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))")
        check(f'Quatre repères superposés restent accessibles à {w} × {h}',p.evaluate("""()=>{
            const nodes=[...document.querySelectorAll('.path-formation .path-handle')];
            const points=nodes.map(b=>b.getBoundingClientRect());
            return points.length===4 && points.every((r,i)=>document.elementFromPoint(
                r.left+r.width/2,r.top+r.height/2)===nodes[i]&&points.every((s,j)=>
                i===j||Math.hypot(s.left-r.left,s.top-r.top)>43));
        }"""))
    handles.nth(1).focus()
    p.keyboard.press('ArrowRight')
    check('La flèche horizontale déplace la poignée et non le curseur de lecture',
          '0.05, 0, 0' in handles.nth(1).get_attribute('aria-label') and
          handles.nth(1).evaluate('b=>document.activeElement===b') and float(p.locator('#dTime').input_value())==0)
    p.keyboard.press('Shift+ArrowLeft')
    check('Le grand pas de 0,25 reste borné et réversible',
          '-0.2, 0, 0' in handles.nth(1).get_attribute('aria-label'))
    p.keyboard.press('Control+z')
    check('Annuler retrouve le déplacement précédent et la même poignée',
          '0.05, 0, 0' in handles.nth(1).get_attribute('aria-label') and
          handles.nth(1).evaluate('b=>document.activeElement===b'))
    # A separated tag is visually offset from the world-space point. Starting
    # a drag there must not add the displacement of the label to the actual move.
    handles.nth(3).evaluate("b=>b.scrollIntoView({block:'center',behavior:'instant'})")
    b=handles.nth(3).bounding_box()
    x,y=b['x']+b['width']/2,b['y']+b['height']/2
    p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+6,y,steps=4);p.mouse.up()
    with p.expect_download() as save:
        p.locator('#dExport').press('Enter')
    saved=json.loads(save.value.path().read_bytes())['director']['formations'][0]['positions']
    check(f'Les étiquettes séparées ne changent aucune position du fichier {saved}',
          saved[:3]==[[0,0,0],[.05,0,0],[0,0,0]] and 0<saved[3][0]<.25 and saved[3][1:]==[0,0])
