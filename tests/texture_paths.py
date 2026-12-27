"""MMD-11 and MMD-12. Whole zip, actual browser decoders and IndexedDB."""
import io
import sys
import zipfile
from project_http import READY, ROOT, check, project
sys.path.insert(0, str(ROOT))
from tools.orbit_pack import Robot  # noqa: E402


def actor(path):
    robot = Robot(segments=6)
    robot.texture = path
    return bytes(robot.model())


def package(items):
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_DEFLATED) as z:
        for path, data in items:
            z.writestr(path, data)
    return dict(name='Étoile.zip', mimeType='application/zip', buffer=archive.getvalue())


icon = (ROOT/'icons/icon-192.png').read_bytes()
asset = actor('..\\衣装\\ÉTOILE 右.PNG')
model = '夜の街/人物/星の人.pmx'
fabric = '夜の街/衣装/e\u0301toile 右.png'
valid = package([(model, asset), (fabric, icon), ('別/étoile 右.png', icon)])
oversize = bytearray(icon)
oversize[16:20] = (12000).to_bytes(4, 'big')
invalid = package([(model, asset), (fabric, oversize)])
ambiguous = package([(model, actor('Étoile 右.png')), (fabric, icon), ('別/étoile 右.png', icon)])
broken = package([(model, asset[:245])])
bulk = package([(model, asset), (fabric, icon)]+[(f'images/{i}.png', icon) for i in range(165)])

with project(880, 670) as p:
    p.evaluate("""async()=>{
        const a=window.a=PulseApp;
        a.showView('settings');
        window.snapshot=async()=>JSON.stringify([a.song.scene,(await a.store.get('songs',a.song.id))?.scene,
            (await a.store.all('assets')).map(x=>x.id).sort()]);
        window.initial=await snapshot();
        const original=globalThis.createImageBitmap;
        window.decodeCalls=0;
        globalThis.createImageBitmap=(...args)=>{decodeCalls++;return original(...args)};
    }""")

    def preflight(source):
        p.set_input_files('#mmdZipInput', source)
        p.wait_for_function("!PulseApp.busy && modal.open && document.getElementById('miCommit')")

    def dismiss():
        p.click('#miCancel')
        p.wait_for_function("!modal.open")
        check('No activated or stored change on cancellation', p.evaluate('async()=>initial===await snapshot()'))

    preflight(invalid)
    check('Invalid dimensions detected before native bitmap allocation', p.evaluate('decodeCalls===0'))
    check('Missing texture blocks commit and explains the size limit',
          p.locator('#miCommit').is_disabled() and '8 192' in p.locator('#modal').text_content())
    dismiss()
    preflight(ambiguous)
    check('The UI does not guess between two same-name textures',
          p.locator('#miCommit').is_disabled() and 'ambiguë' in p.locator('#modal').text_content())
    dismiss()
    preflight(broken)
    check('Truncated PMX is refused, even after enabling incomplete textures', p.locator('#miCommit').is_disabled())
    if p.locator('#miMissing').is_visible():
        p.locator('#miMissing').check()
        assert p.locator('#miCommit').is_disabled()
    dismiss()

    # Delay only the fourth compressed stream. A fast machine could previously
    # finish all 167 members between observing progress and a native click.
    p.evaluate("""()=>{
        const stream=Blob.prototype.stream;
        let count=0;
        Blob.prototype.stream=function(...args){
            const source=stream.apply(this,args);
            if(++count!==4)return source;
            Blob.prototype.stream=stream;
            const signal=a.analysisAbort.signal;
            return source.pipeThrough(new TransformStream({
                async transform(bytes,controller){
                    if(!signal.aborted)await new Promise(resolve=>{
                        signal.addEventListener('abort',resolve,{once:true});
                        window.fourthMemberPending=true;
                    });
                    controller.enqueue(bytes);
                }
            }));
        };
    }""")
    p.set_input_files('#mmdZipInput', bulk)
    p.wait_for_function("window.fourthMemberPending && !cancelAnalysis.hidden && "
                        "busyText.textContent.endsWith('3 / 167')")
    check('Preflight offers cancellation during local extraction',
          'Annuler le contrôle' in p.inner_text('#cancelAnalysis'))
    p.click('#cancelAnalysis')
    p.wait_for_function("!a.busy && !modal.open")
    check('Cancelled browser operation leaves the original and the asset store untouched',
          p.evaluate("async()=>initial===await snapshot()&&!a.analysisAbort&&cancelAnalysis.hidden&&"
                     "cancelAnalysis.textContent==='Annuler l’analyse'"))
    preflight(valid)
    check('Relative path wins against another basename after NFC and case normalisation',
          p.locator('#miCommit').is_enabled() and not p.locator('#miMissing').is_checked())
    p.click('#miCommit')
    p.wait_for_function("!a.busy && !!a.song.scene.mmd")
    p.evaluate('a.showView("settings")')
    read = """async()=>{
        const s=PulseApp.stage,a=PulseApp,pack=a.song.scene.mmd;
        const performer=s.director?.models?.[0]||s.custom;
        s.render(.25,120,{preview:true});
        const data=(await a.store.get('songs',a.song.id)).scene.mmd;
        const t=pack.compatibilityReport.models[0].textures[0];
        return {file:t.resolved,linked:!!performer.parts.find(p=>p.texture),errors:s.gl.getError(),
            size:performer.textureBytes,source:t.path,stored:data.id===pack.id&&
                data.files.some(f=>f.role==='texture'&&f.name===t.resolved)};
    }"""
    p.wait_for_function('!!(a.stage.director?.models?.length||a.stage.custom?.pmx)')
    first = p.evaluate(read)
    check('Japanese model and spaces map to the actual GPU texture and stored local file',
          first['file'] == '夜の街/衣装/étoile 右.png' and first['stored'] and first['linked'] and
          first['size'] >= 192*192*4 and not first['errors'])
    p.reload()
    p.wait_for_function(READY)
    p.evaluate('PulseApp.showView("settings")')
    p.wait_for_function('!!(PulseApp.stage.director?.models?.length||PulseApp.stage.custom?.pmx)')
    check('Texture remains available after browser reload', first == p.evaluate(read))
    check('PNG, JPEG and WebP native decoders accept genuine 3 × 5 local textures',p.evaluate("""async()=>{
        const canvas=document.createElement('canvas');
        canvas.width=3;canvas.height=5;
        canvas.getContext('2d').fillRect(0,0,3,5);
        for(const format of ['image/png','image/jpeg','image/webp']){
            const image=await new Promise(r=>canvas.toBlob(r,format));
            if(image.type!==format)return false;
            const decoded=await PulseResources.bitmap(image);
            if(decoded.width!==3||decoded.height!==5)return false;
            decoded.close();
        }
        return true;
    }"""))
