"""ART-01 / PUB-05. A separate original cast with nondestructive V37 aliases."""
from base64 import b64encode
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from project_http import ARGS, OUT, READY, ROOT, check, project
from playwright.sync_api import sync_playwright
from scene_http import serve_build

sys.path.insert(0,str(ROOT))
from build import assemble, SHELL

def digest(data):
    return sha256(data).hexdigest()


studio = assemble()
creations = assemble(creations=True)
check('The independent edition cannot change the published studio build',
      all((ROOT/name).read_bytes() == data for name, data in studio.items()))
with tempfile.TemporaryDirectory() as tmp:
    target = Path(tmp)/'Créations'
    subprocess.run([sys.executable,'build.py','--creations',target],cwd=ROOT,check=True)
    check('Standalone, reproducible, separate PWA and byte-accurate offline cache',
          all((target/name).read_bytes()==data for name,data in creations.items())
          and creations['DIVA_PULSE_JOUER.html']==creations['index.html']
          and creations['manifest.webmanifest']!=studio['manifest.webmanifest']
          and all(digest(creations[name]).encode() in creations['sw.js'] for name in SHELL)
          and digest(studio['index.html']).encode() not in creations['sw.js'])
    manifest=json.loads(creations['manifest.webmanifest'])
    check('Maskable icons, HTML and offline cache use only the selected emblem',
          len(manifest['icons'])==2 and all(
             icon['purpose']=='any maskable' and creations[icon['src']]!=studio[icon['src']] and
             creations[icon['src']]==(ROOT/'icons/creations'/Path(icon['src']).name).read_bytes() and
             digest(studio[icon['src']]).encode() not in creations['sw.js']
             for icon in manifest['icons'])
          and all(data['index.html'].count(b64encode(data['icons/icon-192.png']))==1
                  for data in (creations,studio))
          and b64encode(studio['icons/icon-192.png']) not in creations['index.html'])
    hold=target/'capture.png'
    hold.write_bytes(b'personal')
    retry=subprocess.run([sys.executable,'build.py','--creations',target],cwd=ROOT,capture_output=True)
    check('A populated directory remains unchanged on a second invocation',
          retry.returncode!=0 and hold.read_bytes()==b'personal')
    with serve_build(target) as url,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=ARGS)
        try:
            page=browser.new_page(viewport=dict(width=960,height=650))
            errors=[]
            page.on('pageerror',lambda e: errors.append(str(e)))
            page.goto(url,wait_until='domcontentloaded')
            page.wait_for_function(READY)
            check('Fresh install offers only the six original actors and starts with Soléa',page.evaluate("""()=>{
                const a=window.a=PulseApp;
                return document.documentElement.dataset.edition==='creations'&&
                    PulseStage.AVATARS.map(c=>c.id).join(',')==='solea,onde,corail,ambra,prisme,silex'&&
                    !window.PulseStudioRoster&&a.stage.rigs[0].avatar.id==='solea'&&
                    a.cleanSceneV3({cast:['invalid']}).cast.join(',')==='solea';
            }"""))
            labels = page.evaluate("""async()=>{
                await a.showView('wardrobe');
                return [...document.querySelectorAll('#avatarGrid button')].map(b=>b.textContent);
            }""")
            check('One labeled portrait for each original performer',
                  len(set(labels))==6 and page.locator('#avatarGrid canvas').count()==6)
            page.wait_for_function("a.stage.frame>1")
            page.screenshot(path=str(OUT/'creations-wardrobe.png'))
            check('The independent standalone works with its own local server and no errors',not errors)
        finally:
            browser.close()

html=creations['index.html'].decode()
check('Historical geometry, styles and full names are absent',
      not any(term in html for term in ('hair-tail','twintails','Kagamine','Megurine','Hatsune','MIKU','RIN •')))
legacy=['miku','rin','len','luka','kaito','meiko']
modern=['solea','ambra','prisme','corail','onde','silex']

with project(910,680) as p:
    # Serve both releases at the same origin. Only the HTML changes, so
    # every transition crosses the actual persistent store and app boot.
    p.evaluate("""async ids=>{
        const a=PulseApp;
        a.song.scene.cast=ids;
        await a.saveSong();
    }""",legacy[:3])
    original=p.url
    p.route(original,lambda r:r.fulfill(status=200,content_type='text/html; charset=utf-8',body=creations['index.html']))
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    check('Stored studio scene and all six persistent aliases survive boot',
          p.evaluate("""([before,after])=>{
            const a=window.a=PulseApp;
            const batch=ids=>a.cleanSceneV3({cast:ids}).cast.join(',');
            return a.stage.rigs.map(r=>r.avatar.id).join(',')===after.slice(0,3).join(',')&&
                a.song.scene.cast.join(',')===before.slice(0,3).join(',')&&
                batch(before.slice(0,3))===before.slice(0,3).join(',')&&
                batch(before.slice(3))===before.slice(3).join(',')&&
                before.map(id=>PulseStage.avatar(id).id).join(',')===after.join(',');
          }""",[legacy,modern]))
    p.evaluate("a.showView('wardrobe')")
    check('A substitution is visible before a choice is made',
          p.locator('#castSubstitution').is_visible() and
          'SOLÉA' in p.locator('#castSubstitution').text_content())
    p.locator('#costumeGrid button').nth(1).click()
    p.wait_for_function("!a.busy && a.song.scene.costumes[0]==='neon'")
    check('Saving a costume does not rewrite the cast in IndexedDB',p.evaluate("""async before=>{
        return (await a.store.get('songs',a.song.id)).scene.cast.join(',')===before.join(',');
    }""",legacy[:3]))
    p.unroute(original)
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    check('Returning to Studio restores the same identities with the new costume',p.evaluate("""ids=>{
        const a=PulseApp;
        return document.documentElement.dataset.edition==='studio'&&
            a.stage.rigs.map(r=>r.avatar.id).join(',')===ids.join(',')&&
            a.song.scene.costumes[0]==='neon'&&PulseStage.AVATARS.length===12;
    }""",legacy[:3]))
    p.add_init_script("""{
        const get=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(name,...args){
            return name==='webgl2'?null:get.call(this,name,...args);
        };
    }""")
    p.route(original,lambda r:r.fulfill(status=200,content_type='text/html; charset=utf-8',body=creations['index.html']))
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    p.evaluate("PulseApp.showView('wardrobe')")
    p.wait_for_function("PulseApp.stage.flatPortraits?.[0]?.actor.id==='solea'")
    p.locator('#avatarGrid button').filter(has_text='ONDE').first.click()
    p.wait_for_function("!PulseApp.busy && PulseApp.song.scene.cast[0]==='onde'")
    check('Deliberate replacement in 2D affects only the selected slot',p.evaluate("""async()=>{
        const a=PulseApp;
        return (await a.store.get('songs',a.song.id)).scene.cast.join(',')==='onde,rin,len'&&
            document.querySelector('#castSubstitution').hidden&&!a.stage.available;
    }"""))

print(json.dumps({key:digest(build['index.html']) for key,build in [('studio',studio),('creations',creations)]}))
