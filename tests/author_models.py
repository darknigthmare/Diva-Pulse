"""Author models rendered in the actual game. Offline fixture by default, verified local catalogue optionally."""
import base64
import hashlib
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
import json
import os
from pathlib import Path
import sys
import tempfile
from threading import Thread
from zipfile import ZipFile
from playwright.sync_api import sync_playwright
from project_http import OUT,ROOT,check,READY
sys.path.insert(0,str(ROOT))
from build import assemble


def fixture(folder):
    p=folder/'miku';p.mkdir()
    with ZipFile(ROOT/'examples/lumi/Lumi.zip') as archive:
        for name in archive.namelist():
            if Path(name).suffix.lower() not in {'.pmx','.png','.bmp','.spa','.sph','.tga'}:continue
            target=p/name;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(archive.read(name))
    (p/'NOTICE.txt').write_text('Lumi, original Diva-Pulse test model. CC0-1.0. Mapping fixture only.')
    rows=[dict(name=f.relative_to(p).as_posix(),bytes=f.stat().st_size,sha256=hashlib.sha256(f.read_bytes()).hexdigest())
          for f in p.rglob('*') if f.is_file()]
    (p/'SOURCE.json').write_text(json.dumps(dict(id='miku',name='Lumi mapping fixture',author='Diva-Pulse',
        notice='NOTICE.txt',terms='CC0-1.0 fixture',source='https://github.com/darknigthmare/Diva-Pulse',
        revision='local-fixture',variant='Test fixture </SCRIPT><script>window.packedInjection=true</script>',files=rows)))

with tempfile.TemporaryDirectory(prefix='diva-author-') as temporary:
    temp=Path(temporary);local=os.environ.get('PULSE_AUTHOR_MODELS')
    modeldir=Path(local) if local else temp/'models'
    if not local:modeldir.mkdir();fixture(modeldir)
    files=assemble(studio_models=modeldir);web=temp/'web';web.mkdir()
    for name,value in files.items():
        p=web/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(value)
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(web)))
    Thread(target=server.serve_forever,daemon=True).start()
    reports=[]
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=[
                '--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
            page=browser.new_page(viewport=dict(width=1000,height=800));page.set_default_timeout(120000)
            errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            page.goto(f'http://127.0.0.1:{server.server_port}/',wait_until='domcontentloaded',timeout=120000)
            page.wait_for_function(READY)
            page.evaluate("PulseApp.showView('settings')")
            check('Credits and original notice are available without network',page.locator('#authorModels').count()==1)
            check('Catalogue text cannot inject an HTML script',page.evaluate('window.packedInjection===undefined'))
            ids=page.evaluate("PulseStudioModelData.models.map(m=>({id:m.id,cast:PulseStudioModels.cast().find(a=>a.id==='author:'+m.id)?.id||m.id}))")
            for identity in ids:
                value=page.evaluate('''async entry=>{
                    const id=entry.id;
                    const a=PulseApp;
                    a.song={...a.song,scene:{...a.song.scene,cast:[entry.cast]}};
                    // The wardrobe commits the new cast and its generated plan before display.
                    // Measure renderer side effects after that ordinary authoring operation.
                    await a.ensureAutoShow();
                    const saved=(await a.store.all('songs')).map(s=>[s.id,JSON.stringify(s.scene)]);
                    const original=PulseCore.chartSignature(a.chart); // Auto Show may prepare a new in-memory plan for the selected cast.
                    await a.applyScene();
                    const s=a.stage;s.adaptiveRendering=false;s.quality=1.5;s.cameraMode='front';
                    if(!s.director)throw Error('Missing author model '+id+' '+JSON.stringify(a.lastMMDDiagnostic));
                    s.render(0,120,{preview:true});const first=s.screenshot();
                    const firstBones=s.director.models[0].bones.flatMap(b=>Array.from(b.world));
                    s.render(.75,120,{preview:true});const second=s.screenshot();
                    const m=s.director.models[0];
                    if(s.gl.getError())throw Error('GPU error '+id);
                    return {id,name:m.name,vertices:m.pmx.vertexCount,bones:m.bones.length,morphs:m.pmx.morphs.length,
                        warnings:a.lastMMDDiagnostic,triangles:s.trianglesSubmitted,draws:s.drawCalls,
                        preserved:!a.song.scene.mmd&&!a.song.scene.modelAsset&&PulseCore.chartSignature(a.chart)===original&&JSON.stringify(saved)===JSON.stringify((await a.store.all('songs')).map(s=>[s.id,JSON.stringify(s.scene)])),
                        animated:first!==second&&firstBones.some((v,i)=>Math.abs(v-m.bones[Math.floor(i/16)].world[i%16])>1e-5),first,second};
                }''',identity)
                for key in ['first','second']:
                    image=base64.b64decode(value.pop(key).split(',')[1])
                    OUT.mkdir(parents=True,exist_ok=True);(OUT/('author-'+identity['id']+'-'+key+'.png')).write_bytes(image)
                print('OBSERVED',json.dumps(value,ensure_ascii=False),flush=True)
                check(identity['id']+' is a real weighted actor with preserved library data',
                      value['vertices']>1000 and value['bones']>20 and value['morphs']>0 and value['preserved'] and value['animated'])
                print(json.dumps(value,ensure_ascii=False),flush=True);reports.append(value)
            check('All author actors were rendered without application errors',not errors)
            OUT.mkdir(parents=True,exist_ok=True)
            (OUT/'author-models.json').write_text(json.dumps(dict(build=hashlib.sha256(files['index.html']).hexdigest(),models=reports),ensure_ascii=False,indent=2))
            browser.close()
    finally:server.shutdown()
