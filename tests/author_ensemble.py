"""HTTP author ensemble check; offline Lumi fixture unless PULSE_AUTHOR_MODELS is set.

Real local catalogue: PULSE_AUTHOR_MODELS=/path/to/models python3 tests/author_ensemble.py
No model downloads or persistent browser profile are used.
"""
import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from zipfile import ZipFile

from playwright.sync_api import sync_playwright
from project_http import ARGS, OUT, ROOT, READY, check
from scene_http import serve_build

sys.path.insert(0, str(ROOT))
from build import assemble
from tools.build_studio_pack import catalogue


def fixture(folder):
    for identity in ('miku', 'len'):
        target = folder/identity
        target.mkdir(parents=True)
        with ZipFile(ROOT/'examples/lumi/Lumi.zip') as archive:
            for name in archive.namelist():
                if Path(name).suffix.lower() not in {'.pmx', '.png', '.bmp', '.spa', '.sph', '.tga'}:
                    continue
                path = target/name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(archive.read(name))
        (target/'NOTICE.txt').write_text('Lumi, original Diva-Pulse test model. CC0-1.0. Mapping fixture only.')
        rows = [dict(name=f.relative_to(target).as_posix(), bytes=f.stat().st_size,
                     sha256=hashlib.sha256(f.read_bytes()).hexdigest())
                for f in target.rglob('*') if f.is_file()]
        (target/'SOURCE.json').write_text(json.dumps(dict(id=identity, name='Lumi mapping fixture',
            author='Diva-Pulse', notice='NOTICE.txt', terms='CC0-1.0 fixture',
            source='https://github.com/darknigthmare/Diva-Pulse', revision='local-fixture',
            variant='Offline ensemble fixture', files=rows)))


with tempfile.TemporaryDirectory(prefix='diva-author-ensemble-') as temporary:
    temp = Path(temporary)
    local = os.environ.get('PULSE_AUTHOR_MODELS')
    modeldir = Path(local) if local else temp/'models'
    if not local:
        fixture(modeldir)
    source_revision = catalogue(modeldir)['revision']
    files = assemble(studio_models=modeldir)
    web = temp/'web'
    web.mkdir()
    for name, value in files.items():
        path = web/name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(value)
    reports = []
    OUT.mkdir(parents=True, exist_ok=True)
    with serve_build(web) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH', '/usr/bin/chromium'),
            args=['--no-sandbox', '--disable-dev-shm-usage', *ARGS])
        try:
            page = browser.new_page(viewport=dict(width=1200, height=800))
            page.set_default_timeout(120000)
            errors, external = [], []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('request', lambda r: external.append(r.url) if not r.url.startswith((url, 'data:', 'blob:')) else None)
            page.goto(url, wait_until='domcontentloaded', timeout=120000)
            page.wait_for_function(READY)
            for label, cast in [('miku-len', ['miku', 'len']), ('miku-miku', ['miku', 'miku'])]:
                value = page.evaluate('''async cast=>{
                    const a=PulseApp;
                    a.song={...a.song,scene:{...a.song.scene,cast}};
                    // Finish the ordinary wardrobe/Auto Show commit before measuring display side effects.
                    await a.ensureAutoShow();
                    const before={song:JSON.stringify(a.song),scene:JSON.stringify(a.song.scene),
                        chart:PulseCore.chartSignature(a.chart),songs:JSON.stringify(await a.store.all('songs')),
                        assets:JSON.stringify((await a.store.all('assets')).map(x=>[x.id,x.kind,x.blob?.size]))};
                    await a.applyScene();
                    const s=a.stage,models=s.director?.models||[];
                    if(models.length!==2)throw Error('Expected two author models: '+JSON.stringify(a.lastMMDDiagnostic));
                    s.adaptiveRendering=false;s.quality=1;s.cameraMode='front';
                    s.render(0,120,{preview:true});
                    const first=models.map(m=>m.bones.flatMap(b=>Array.from(b.world)));
                    s.render(.75,120,{preview:true});
                    const matrixDifferent=models[0].root.world.some((v,i)=>Math.abs(v-models[1].root.world[i])>1e-5);
                    const p=models[0].bones[0].p,other=models[1].bones[0].p,old=p[0],otherOld=other[0];
                    p[0]=old+1;
                    const independent=models[0]!==models[1]&&models[0].root!==models[1].root&&
                        models[0].bones!==models[1].bones&&models[0].bones.every((b,i)=>b!==models[1].bones[i])&&
                        p!==other&&other[0]===otherOld;
                    p[0]=old;
                    const stats=models.map((m,slot)=>({slot,name:m.name,vertices:m.pmx.vertexCount,bones:m.bones.length,
                        textures:m.textures.length,textureBytes:m.textureBytes,
                        liveTextures:m.textures.length>0&&m.textures.every(t=>s.gl.isTexture(t)),
                        diffuseReferences:m.pmx.materials.filter(mat=>mat.texture>=0).length,
                        missingDiffuse:m.pmx.materials.filter((mat,i)=>mat.texture>=0&&!m.parts[i].texture).length,
                        visible:!m.root.hidden,receipt:{...m.receipt},rootMatrix:Array.from(m.root.world),
                        phase:m.directorClips[0]?.danceCycle?.phase,
                        animated:first[slot].some((v,i)=>Math.abs(v-m.bones[Math.floor(i/16)].world[i%16])>1e-5)}));
                    const preserved={song:before.song===JSON.stringify(a.song),scene:before.scene===JSON.stringify(a.song.scene),
                        chart:before.chart===PulseCore.chartSignature(a.chart),
                        songs:before.songs===JSON.stringify(await a.store.all('songs')),
                        assets:before.assets===JSON.stringify((await a.store.all('assets')).map(x=>[x.id,x.kind,x.blob?.size]))};
                    return {cast,count:models.length,matrixDifferent,independent,preserved,models:stats,
                        glError:s.gl.getError(),triangles:s.trianglesSubmitted,draws:s.drawCalls,
                        warnings:a.lastMMDDiagnostic,image:s.screenshot()};
                }''', cast)
                (OUT/('author-ensemble-'+label+'.png')).write_bytes(base64.b64decode(value.pop('image').split(',')[1]))
                print('OBSERVED', json.dumps(value, ensure_ascii=False), flush=True)
                check(label+' has two independent, separated author actors',
                      value['count']==2 and value['independent'] and value['matrixDifferent'] and
                      all(m['name'].startswith(cast[i]+'/') for i,m in enumerate(value['models'])) and
                      value['models'][0]['phase']!=value['models'][1]['phase'])
                check(label+' resolves textures and submits both animated actors without GPU errors',
                      value['glError']==0 and value['triangles']>0 and value['draws']>0 and all(
                          m['vertices']>0 and m['bones']>0 and m['liveTextures'] and m['textureBytes']>0 and
                          m['diffuseReferences']>0 and m['missingDiffuse']==0 and m['visible'] and
                          m['receipt']['surfaces']>0 and m['receipt']['triangles']>0 and m['animated']
                          for m in value['models']))
                check(label+' preserves the source scene, library and chart', all(value['preserved'].values()))
                reports.append(value)
            check('Both ensembles run without application errors or external requests', not errors and not external)
        finally:
            browser.close()
    check('Original model files and metadata remain unchanged', catalogue(modeldir)['revision']==source_revision)
    (OUT/'author-ensemble.json').write_text(json.dumps(dict(
        build=hashlib.sha256(files['index.html']).hexdigest(),
        codeSha=subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip(),
        dirty=bool(subprocess.check_output(['git', 'status', '--porcelain'], cwd=ROOT, text=True).strip()),
        catalogue=source_revision,source='local-author-catalogue' if local else 'offline-lumi-fixture',
        renderer='Chromium WebGL2 ANGLE SwiftShader',models=reports),ensure_ascii=False,indent=2))
