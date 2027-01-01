"""MMD-09 workshop on the original CC0 Lumi model. No audio or motion playback."""
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from project_http import OUT, READY, ROOT, check, project


TITLE = 'Lumi · atelier contours QA'


def open_workshop(page):
    page.evaluate("PulseApp.showView('wardrobe')")
    page.locator('#mmdPanel').evaluate('(e)=>e.open=true')
    page.locator('#showMmdAudit').click()
    page.locator('#inspectContours').click()
    page.wait_for_selector('#outlineWidth')


def edit(page, width='2.5'):
    page.locator('#outlineWidth').fill(width)
    page.locator('#outlineOwnColor').check()
    if page.locator('#outlineColor').is_disabled():
        raise AssertionError(page.locator('#outlineStatus').inner_text())
    page.locator('#outlineColor').fill('#ff0000')
    page.locator('#outlineOpacity').fill('0.8')
    page.locator('#outlineWidth').focus()


def capture(page, shot='front', width=640, height=360):
    return page.evaluate('''([shot,w,h])=>{
      const s=PulseApp.stage,m=s.director?.models?.[0]||s.custom;
      s.cameraMode=shot;s.canvas.style.width=w+'px';s.canvas.style.height=h+'px';
      s.directorPreview=0;s.render(0,120,{preview:true});
      const gl=s.gl,pixels=new Uint8Array(s.canvas.width*s.canvas.height*4);
      gl.readPixels(0,0,s.canvas.width,s.canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      let red=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]>pixels[i+1]+60&&pixels[i]>pixels[i+2]+60)red++;
      return {red,error:gl.getError(),edges:s.edgeDraws,edge:m.parts[0].surface.edge,
        style:m.outlineStyle||null,signature:PulseCore.chartSignature(PulseApp.chart)};
    }''', [shot, width, height])


with TemporaryDirectory(prefix='pulse-outlines-') as folder:
    temp = Path(folder)
    with ZipFile(ROOT/'examples/lumi/Lumi.zip') as archive:
        payload = [dict(name=Path(name).name, mimeType='application/octet-stream', buffer=archive.read(name))
                   for name in archive.namelist() if Path(name).suffix.lower() in {'.pmx', '.tga'}]
        provenance = json.loads(archive.read('Lumi/ORIGINE.json'))
    with project(1060, 800) as page:
        original = page.evaluate('''async title=>{
          const a=PulseApp,s={...structuredClone(a.song),id:PulseCore.uid(),title,builtin:false,
            audioAsset:null,videoAsset:null,charts:[PulseCore.validateChart({id:'outline-chart',title:'Contours QA',
              notes:[{time:1,lane:0}],source:'manual'})],scene:a.cleanSceneV3({stage:'arena',camera:'front',dance:'pose'})};
          await a.store.put('songs',s);a.songs.push(s);await a.selectSong(s.id);await a.showView('settings');
          return {id:s.id,signature:PulseCore.chartSignature(a.chart)};
        }''', TITLE)
        page.locator('#mmdInput').set_input_files(payload)
        page.wait_for_selector('#miCommit')
        page.locator('#miCommit').click()
        page.wait_for_function("!PulseApp.busy&&!document.getElementById('modal').open")
        page.evaluate('''()=>{
          const a=PulseApp,s=a.stage;
          s.setRenderEngine('webgl2');Object.assign(s,{quality:2,cinematicLighting:true,reducedEffects:false,
            adaptiveRendering:false,concertDetails:false,lights:false,reduceMotion:true});
          s.environment.hidden=true;
          window.outlineOriginal=JSON.stringify(a.song.scene);
        }''')
        baseline = capture(page)
        check('Original CC0 Lumi renders authored outlines without GL errors',
              baseline['error'] == 0 and baseline['edges'] > 0 and baseline['edge']['size'] > 0)
        open_workshop(page)
        edit(page)
        page.locator('#outlinePreview').click()
        page.wait_for_selector('#outlineImage:not([hidden])')
        preview = capture(page)
        check('Material controls change visible contours without publishing the draft',
              preview['red'] > baseline['red'] + 10 and preview['error'] == 0
              and preview['edge']['color'] == [1, 0, 0, 0.8]
              and abs(preview['edge']['size'] / baseline['edge']['size'] - 2.5) < 1e-5
              and page.evaluate('JSON.stringify(PulseApp.song.scene)===outlineOriginal'))
        for shot, w, h in [('close', 640, 360), ('wide', 640, 360), ('front', 960, 540)]:
            sample = capture(page, shot, w, h)
            check(f'Contours remain present for {shot} at {w}×{h}',
                  sample['error'] == 0 and sample['edges'] > 0 and sample['red'] > 0
                  and sample['edge'] == preview['edge'])
        page.locator('#outlineCancel').click()
        check('Cancel restores authored contours and leaves the stored song intact',
              capture(page)['edge'] == baseline['edge'] and page.evaluate('''async()=>
                JSON.stringify((await PulseApp.store.get('songs',PulseApp.song.id)).scene)===outlineOriginal'''))
        open_workshop(page)
        edit(page)
        page.evaluate('''()=>{
          const store=PulseApp.store;window.outlineAtomic=store.atomic;
          store.atomic=async()=>{throw Error('QuotaExceeded · test contours');};
        }''')
        page.locator('#outlineSave').click()
        page.wait_for_function("document.getElementById('outlineStatus').textContent.includes('QuotaExceeded')")
        check('A rejected transaction keeps the dialog and original metadata',
              page.locator('#outlineSave').is_enabled()
              and page.evaluate('JSON.stringify(PulseApp.song.scene)===outlineOriginal'))
        page.evaluate('()=>{PulseApp.store.atomic=outlineAtomic;}')
        with page.expect_download() as exported:
            page.locator('#outlineExport').click()
        settings_file = temp/'contours.json'
        exported.value.save_as(settings_file)
        settings = json.loads(settings_file.read_text())
        check('JSON export contains only versioned settings and model identity',
              settings['format'] == 'diva-pulse-outline-style' and settings['model'] == 'Lumi.pmx'
              and settings['style']['materials'][0]['color'] == '#ff0000')
        page.locator('#outlineReset').click()
        page.locator('#outlineFile').set_input_files(settings_file)
        page.wait_for_function("document.getElementById('outlineWidth').value==='2.5'")
        page.locator('#outlineSave').click()
        page.wait_for_function("!document.getElementById('modal').open")
        saved = page.evaluate('''async()=>{
          const a=PulseApp,s=await a.store.get('songs',a.song.id),f=s.scene.mmd.files.find(f=>f.role==='model');
          return {style:f.info.outlineStyle,signature:PulseCore.chartSignature(s.charts[0]),id:s.id};
        }''')
        check('Commit stores the style while preserving the chart signature',
              saved['style'] == settings['style'] and saved['signature'] == original['signature'])
        page.reload(wait_until='domcontentloaded')
        page.wait_for_function(READY)
        check('Reload restores the exact contour metadata', page.evaluate('''async old=>{
          const a=PulseApp;await a.selectSong(old.id);await a.applyScene();
          return JSON.stringify(a.song.scene.mmd.files.find(f=>f.role==='model').info.outlineStyle)===JSON.stringify(old.style)
            &&JSON.stringify((a.stage.director?.models?.[0]||a.stage.custom).outlineStyle)===JSON.stringify(old.style);
        }''', saved))
        page.evaluate("PulseApp.showView('settings')")
        with page.expect_download() as exported:
            page.evaluate('async()=>await PulseApp.exportBundle(PulseApp.song)')
        bundle = temp/'contours.pulsebundle'
        exported.value.save_as(bundle)
        page.locator('#backupInput').set_input_files(bundle)
        page.wait_for_selector('#confirmRestore')
        page.locator('#confirmRestore').click()
        page.wait_for_function("!PulseApp.busy&&!document.getElementById('modal').open")
        check('Real pulsebundle export/import preserves contours and partition in an independent copy',
              page.evaluate('''old=>{
                const copies=PulseApp.songs.filter(s=>s.title===old.title&&s.id!==old.id);
                return copies.length===1&&JSON.stringify(copies[0].scene.mmd.files.find(f=>f.role==='model').info.outlineStyle)===JSON.stringify(old.style)
                  &&PulseCore.chartSignature(copies[0].charts[0])===old.signature;
              }''', dict(title=TITLE, **saved)))
        page.evaluate('''async old=>{await PulseApp.selectSong(old.id);await PulseApp.showView('wardrobe');}''', saved)
        page.set_viewport_size(dict(width=390, height=844))
        open_workshop(page)
        check('Phone viewport keeps the editable fields and actions within the dialog', page.evaluate('''()=>{
          const d=document.getElementById('modal');return d.scrollWidth<=d.clientWidth+2&&
            document.getElementById('outlineWidth').getBoundingClientRect().right<=innerWidth;
        }'''))
        page.screenshot(path=str(OUT/'mmd-outlines-workshop.png'), full_page=True)
        page.locator('#outlineCancel').click()
        page.evaluate("PulseApp.showView('settings')")
        page.locator('#renderEngine').select_option('three')
        page.wait_for_function("PulseApp.stage.renderEngine==='three'")
        three = page.evaluate('''async()=>{
          const a=PulseApp,s=a.stage;
          for(let i=0;i<30;i++){s.render(0,120,{preview:true,opening:{width:640,height:360,tier:0}});if(s.threeActive)break;await new Promise(r=>setTimeout(r,20));}
          if(!s.threeActive)throw Error(s.threeError||'Three.js non observé');
          // Synthetic effect requests test a backend transition, without any executable effect file.
          const effects=['toon','autoluminous','bloom','ssao','shadow','diffusion'],pack=a.song.scene.mmd;
          pack.nativeEffects=effects;pack.compatibilityReport.project={...pack.compatibilityReport.project,effects};
          s.frameCinema=true;s.framePost=true;s.frameEffects=new Set(effects);
          const observation=PulseMMDInspection.snapshot(pack,s);
          PulseMMDInspection.open(a);
          return {renderer:observation.renderer,drawn:observation.drawn,post:observation.post,
            effects:observation.effects,glError:s.gl.getError(),backend:s.threeRenderer.diagnostics()};
        }''')
        check('Actual Three.js rendering reports native MME effects unavailable despite stale native flags',
              three['renderer'] == 'three' and three['drawn'] > 0 and not three['post']
              and three['glError'] == 0 and three['backend']['gpuSkinnedMeshes'] > 0
              and all(effect['state'] == 'unavailable' for effect in three['effects'])
              and 'Three.js · éclairage physique' in page.locator('#inspectModels').inner_text()
              and 'Indisponible avec Three.js' in page.locator('#inspectModels').inner_text())
        with page.expect_download() as exported:
            page.locator('#inspectExport').click()
        diagnostic = temp/'inspection.json'
        exported.value.save_as(diagnostic)
        check('Exported observation identifies Three.js and its unavailable native effects',
              json.loads(diagnostic.read_text())['observation']['renderer'] == 'three')
        (OUT/'mmd-outlines-result.json').write_text(json.dumps(dict(
            buildSha256=sha256((ROOT/'index.html').read_bytes()).hexdigest(),
            fixture='examples/lumi/Lumi.zip', provenance=provenance,
            baseline=baseline, preview=preview, saved=saved, three=three), ensure_ascii=False, indent=2)+'\n')
