"""Exercise catalogue-only actors and variants through the real wardrobe and archive UI.

Two CC0 Lumi copies stand in for catalogue identities. They are labeled as fixtures,
never as GUMI models. A standard build then opens the same native IndexedDB origin.
Service workers and the HTTP cache are disabled in this disposable context so that
the build transition reads the actual served shell. IndexedDB stays native.
"""
import base64
from hashlib import sha256
from io import BytesIO
import json
import os
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
import wave
from zipfile import ZipFile

from playwright.sync_api import sync_playwright
from project_http import ARGS, OUT, ROOT, READY, check
from scene_http import serve_build

sys.path.insert(0, str(ROOT))
from build import assemble
from tools.build_studio_pack import catalogue


TITLE = 'Catalogue auteur fixture'
NAMES = {'gumi': 'Lumi fixture GUMI', 'gumi-stage': 'Lumi fixture GUMI scène'}


def fixture(folder):
    with ZipFile(ROOT/'examples/lumi/Lumi.zip') as archive:
        for identity, label in NAMES.items():
            target = folder/identity
            target.mkdir(parents=True)
            for name in archive.namelist():
                if Path(name).suffix.lower() not in {'.pmx', '.png', '.bmp', '.spa', '.sph', '.tga'}:
                    continue
                path = target/name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(archive.read(name))
            (target/'NOTICE.txt').write_text(
                'Lumi, original Diva-Pulse model. CC0-1.0. Catalogue test fixture, not a GUMI model.'
            )
            rows = [dict(name=f.relative_to(target).as_posix(), bytes=f.stat().st_size,
                         sha256=sha256(f.read_bytes()).hexdigest())
                    for f in target.rglob('*') if f.is_file()]
            (target/'SOURCE.json').write_text(json.dumps(dict(
                id=identity, character='gumi', name=label, author='Diva-Pulse',
                notice='NOTICE.txt', terms='CC0-1.0 original Lumi fixture',
                source='https://github.com/darknigthmare/Diva-Pulse', revision='local-fixture',
                variant='Lumi fixture for '+identity, files=rows,
            ), ensure_ascii=False))


def write_shell(folder, files):
    for name, data in files.items():
        path = folder/name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)


# A silent local transport fixture needs no supplied or generated musical work.
pcm = BytesIO()
with wave.open(pcm, 'wb') as audio:
    audio.setparams((1, 2, 16000, 0, 'NONE', ''))
    audio.writeframes(bytes(12*16000*2))

with TemporaryDirectory(prefix='diva-author-catalogue-') as temporary:
    temp = Path(temporary)
    models = temp/'models'
    fixture(models)
    catalogue_revision = catalogue(models)['revision']
    packed = assemble(studio_models=models)
    standard = assemble()
    web = temp/'web'
    write_shell(web, packed)
    OUT.mkdir(parents=True, exist_ok=True)
    observations = []
    with serve_build(web) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.getenv('CHROMIUM_PATH', '/usr/bin/chromium'), args=ARGS,
        )
        context = browser.new_context(viewport=dict(width=1000, height=800), service_workers='block')
        p = context.new_page()
        session = context.new_cdp_session(p)
        session.send('Network.setCacheDisabled', dict(cacheDisabled=True))
        p.set_default_timeout(120_000)
        errors, external = [], []
        p.on('pageerror', lambda error: errors.append(str(error)))
        p.on('request', lambda request: external.append(request.url)
             if request.url.startswith(('http:', 'https:')) and not request.url.startswith(url) else None)
        try:
            p.goto(url, wait_until='domcontentloaded')
            p.wait_for_function(READY)
            p.evaluate('''async()=>{
                await PulseApp.showView('settings');
                Object.assign(PulseApp.settings,{autoMapImport:false,autoFaceImport:false,autoShowImport:false});
            }''')
            p.locator('#audioInput').set_input_files(dict(
                name=TITLE+'.wav', mimeType='audio/wav', buffer=pcm.getvalue(),
            ))
            p.wait_for_function('title=>!PulseApp.busy&&PulseApp.song.title===title', arg=TITLE)
            original = p.evaluate('''async()=>{
                const a=PulseApp;
                a.closeModal();
                await a.showView('editor');
                a.editor.load(PulseCore.validateChart({
                    id:'catalogue-probe',source:'manual',difficulty:'NORMAL',notes:[
                        {id:'tap',time:1,lane:0},
                        {id:'hold',time:2,lane:1,type:'hold',duration:1},
                        {id:'slide',time:4,lane:4,type:'slide'}
                    ]
                }));
                await a.editor.save();
                await a.showView('wardrobe');
                return {id:a.song.id,signature:PulseCore.chartSignature(a.chart)};
            }''')
            first = p.locator('#avatarGrid button').filter(has=p.locator(
                'strong', has_text=re.compile('^'+re.escape(NAMES['gumi'])+'$'),
            ))
            check('An explicitly labeled Lumi fixture appears as a new catalogue actor', first.count()==1)
            first.click()
            p.wait_for_function('''()=>!PulseApp.busy&&PulseApp.song.scene.cast[0]==='author:gumi'&&
                PulseApp.stage.director?.models?.length===1''')
            p.locator('#castSlot').select_option('1')
            solea = p.locator('#avatarGrid button').filter(has=p.locator(
                'strong', has_text=re.compile('^SOLÉA$'),
            ))
            check('An incompatible procedural partner is disabled before changing the cast',
                  solea.count()==1 and solea.is_disabled()
                  and 'distributions séparées' in solea.get_attribute('title')
                  and p.evaluate("PulseApp.song.scene.cast.join(',')==='author:gumi'"))
            p.locator('#castSlot').select_option('2')
            check('Skipping a partner cannot insert an incompatible default actor in the middle',
                  first.is_disabled() and 'distributions séparées' in first.get_attribute('title')
                  and p.evaluate("PulseApp.song.scene.cast.join(',')==='author:gumi'"))
            p.locator('#castSlot').select_option('0')
            p.evaluate('''()=>{
                const a=PulseApp;
                window.catalogueManualProbe={previous:a.song.scene.modelAsset,cast:[...a.song.scene.cast]};
                // Only the wardrobe state is simulated, without loading or storing a fake asset.
                a.song.scene.modelAsset='catalogue-test-manual-model';
                a.renderWardrobe();
            }''')
            manual = p.evaluate('''()=>{
                const variants=[...document.querySelectorAll('#costumeGrid button')];
                const cards=[...document.querySelectorAll('#avatarGrid button')]
                    .filter(b=>b.querySelector('strong')?.textContent.startsWith('Lumi fixture'));
                variants.find(b=>!b.classList.contains('active')).click(); // Native disabled-button behaviour.
                return {variantsBlocked:variants.length===2&&variants.every(b=>b.disabled),
                    cardsBlocked:cards.length===2&&cards.every(b=>b.disabled),
                    unchanged:PulseApp.song.scene.modelAsset==='catalogue-test-manual-model'&&
                        JSON.stringify(PulseApp.song.scene.cast)===JSON.stringify(catalogueManualProbe.cast),
                    warning:document.getElementById('castSubstitution').textContent,
                    busy:PulseApp.busy};
            }''')
            observations.append(dict(manualModelGuard=manual))
            check('An imported model takes precedence and disables catalogue cards and variants',
                  manual['variantsBlocked'] and manual['cardsBlocked']
                  and 'Le modèle importé a priorité' in manual['warning'])
            check('An attempted disabled variant click changes neither the cast nor the imported model',
                  manual['unchanged'] and not manual['busy'])
            p.evaluate('''()=>{
                PulseApp.song.scene.modelAsset=catalogueManualProbe.previous;
                delete window.catalogueManualProbe;
                PulseApp.renderWardrobe();
            }''')
            variant = p.locator('#costumeGrid button').filter(has_text=NAMES['gumi-stage'])
            check('The wardrobe offers the second variant of the same catalogue character', variant.count()==1)
            variant.click()
            p.wait_for_function('''()=>!PulseApp.busy&&PulseApp.song.scene.cast[0]==='author:gumi-stage'&&
                PulseApp.stage.director?.models?.length===1''')
            stage_index = p.evaluate("PulseStage.STAGES.findIndex(stage=>stage.id==='cathedral')")
            check('The new cathedral scene is selectable in the real wardrobe', stage_index>=0)
            p.locator('#stageGrid button').nth(stage_index).click()
            p.wait_for_function("!PulseApp.busy&&PulseApp.song.scene.stage==='cathedral'")
            rendered = p.evaluate('''()=>{
                const a=PulseApp,s=a.stage;
                Object.assign(s,{quality:1.5,adaptiveRendering:false,cameraMode:'front'});
                s.render(0,120,{preview:true});
                const m=s.director.models[0],before=m.bones.map(b=>Array.from(b.world));
                s.render(.75,120,{preview:true});
                return {cast:a.song.scene.cast,stage:s.stageId,signature:PulseCore.chartSignature(a.chart),
                    vertices:m.pmx.vertexCount,bones:m.bones.length,morphs:m.pmx.morphs.length,
                    animated:m.bones.some((b,i)=>b.world.some((v,j)=>Math.abs(v-before[i][j])>1e-5)),
                    variant:s.director.config.slots[0].modelAssetId.includes('/gumi-stage/'),
                    glError:s.gl.getError(),image:s.screenshot()};
            }''')
            (OUT/'catalogue-gumi-stage.png').write_bytes(base64.b64decode(rendered.pop('image').split(',')[1]))
            observations.append(rendered)
            check('The selected variant is weighted, animated and rendered in the new scene without changing notes',
                  rendered['cast']==['author:gumi-stage'] and rendered['stage']=='cathedral'
                  and rendered['signature']==original['signature'] and rendered['vertices']>1000
                  and rendered['bones']>20 and rendered['morphs']>0 and rendered['animated']
                  and rendered['variant'] and rendered['glError']==0)
            p.reload(wait_until='domcontentloaded')
            p.wait_for_function(READY)
            p.evaluate('id=>PulseApp.selectSong(id)', original['id'])
            p.evaluate("PulseApp.showView('wardrobe')")
            check('A full reload retains the catalogue variant, stage and chart in native IndexedDB',
                  p.evaluate('''async old=>{
                    const a=PulseApp,saved=await a.store.get('songs',old.id);
                    return saved.scene.cast[0]==='author:gumi-stage'&&saved.scene.stage==='cathedral'&&
                        PulseCore.chartSignature(saved.charts[0])===old.signature&&
                        a.song.scene.cast[0]==='author:gumi-stage'&&a.stage.director?.models?.length===1;
                  }''', original))
            p.evaluate("PulseApp.showView('settings')")
            with p.expect_download() as download:
                p.evaluate('async()=>await PulseApp.exportBundle(PulseApp.song)')
            check('The real exporter produces a binary pulsebundle',
                  download.value.suggested_filename.endswith('.pulsebundle'))
            bundle = temp/'catalogue.pulsebundle'
            download.value.save_as(bundle)
            p.locator('#backupInput').set_input_files(bundle)
            p.wait_for_selector('#confirmRestore')
            p.locator('#confirmRestore').click()
            p.wait_for_function("!PulseApp.busy&&!document.getElementById('modal').open")
            copies = p.evaluate('''old=>PulseApp.songs.filter(s=>s.title===old.title&&s.id!==old.id)
                .map(s=>({id:s.id,cast:s.scene.cast,stage:s.scene.stage,signature:PulseCore.chartSignature(s.charts[0])}))''',
                dict(title=TITLE, id=original['id']))
            check('The native archive importer preserves the variant and stage in its independent copy',
                  len(copies)==1 and copies[0]['cast']==['author:gumi-stage']
                  and copies[0]['stage']=='cathedral' and copies[0]['signature']==original['signature'])
            restored_id = copies[0]['id']
            # Replace the actual served build, keeping the browser and its storage origin.
            write_shell(web, standard)
            p.reload(wait_until='domcontentloaded')
            p.wait_for_function(READY)
            p.evaluate('id=>PulseApp.selectSong(id)', restored_id)
            p.evaluate("PulseApp.showView('wardrobe')")
            missing = p.evaluate('''async id=>{
                const a=PulseApp,stored=await a.store.get('songs',id),actor=PulseStage.avatar(stored.scene.cast[0]);
                return {cast:a.song.scene.cast,storedCast:stored.scene.cast,
                    clean:a.cleanSceneV3(stored.scene).cast,stage:stored.scene.stage,
                    signature:PulseCore.chartSignature(stored.charts[0]),unavailable:actor?.unavailable,
                    noDirector:!a.stage.director&&!a.stage.custom,
                    empty:a.stage.rigs.every(r=>r.pendingAuthorModel&&r.children.length===0),
                    warning:document.getElementById('castSubstitution').textContent,
                    blockedChoice:[...document.querySelectorAll('#costumeGrid button')]
                        .some(b=>b.disabled&&b.textContent==='Catalogue requis'),
                    catalogueAbsent:PulseStudioModelData===null};
            }''', restored_id)
            observations.append(missing)
            check('A standard build preserves the absent catalogue reference without drawing a substitute',
                  missing['catalogueAbsent'] and missing['cast']==['author:gumi-stage']
                  and missing['storedCast']==missing['cast'] and missing['clean']==missing['cast']
                  and missing['stage']=='cathedral' and missing['signature']==original['signature']
                  and missing['unavailable'] and missing['noDirector'] and missing['empty']
                  and missing['blockedChoice'] and 'Catalogue absent' in missing['warning'])
            # Saving an unrelated preference or scene must not erase the missing identity.
            p.evaluate('async()=>await PulseApp.saveSong()')
            write_shell(web, packed)
            p.reload(wait_until='domcontentloaded')
            p.wait_for_function(READY)
            p.evaluate('id=>PulseApp.selectSong(id)', restored_id)
            check('Returning to its catalogue edition restores the real articulated model', p.evaluate('''()=>
                PulseApp.song.scene.cast[0]==='author:gumi-stage'&&
                PulseApp.song.scene.stage==='cathedral'&&PulseApp.stage.director?.models?.length===1'''))
            check('The catalogue round trip uses no external asset requests or application exceptions',
                  not errors and not external)
        finally:
            browser.close()
    check('The CC0 fixture files and manifest remain unchanged', catalogue(models)['revision']==catalogue_revision)
    (OUT/'author-catalogue.json').write_text(json.dumps(dict(
        build=sha256(packed['index.html']).hexdigest(),standardBuild=sha256(standard['index.html']).hexdigest(),
        catalogue=catalogue_revision,source='offline-cc0-lumi-fixture',observations=observations,
    ), ensure_ascii=False, indent=2)+'\n')
