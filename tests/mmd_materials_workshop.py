"""PBR workshop on Lumi CC0 with two original 2×2 calibration maps, never production assets."""
from hashlib import sha256
import json
from pathlib import Path
from struct import pack
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from project_http import OUT, READY, ROOT, check, project

TITLE = 'Lumi · matériaux QA'


def tga(rgb):
    header = pack('<BBBHHBHHHHBB', 0, 0, 2, 0, 0, 0, 0, 0, 2, 2, 24, 32)
    return header + bytes(component for r, g, b in rgb for component in (b, g, r))


def workshop(page):
    page.evaluate("PulseApp.showView('wardrobe')")
    page.locator('#mmdPanel').evaluate('(e)=>e.open=true')
    page.locator('#showMmdAudit').click()
    page.locator('#inspectMaterials').click()
    page.wait_for_selector('#materialPreset')


def edit(page):
    page.locator('#materialPreset').select_option('metal')
    page.wait_for_function("!document.getElementById('materialRoughness').disabled")
    page.locator('#materialRoughness').fill('0.3')
    page.locator('#materialMetalness').fill('0.8')
    page.locator('#materialNormal').select_option('QA_NORMAL.tga')
    page.locator('#materialRoughnessMap').select_option('QA_ROUGH.tga')
    page.locator('#materialNormalY').select_option('directx')
    page.locator('#materialNormalScale').fill('1.5')
    page.locator('#materialPreset').focus()


CAPTURE = '''async()=>{
 const a=PulseApp,s=a.stage;
 let observed=false;
 for(let i=0;i<30;i++){
   Object.assign(s,{quality:2,cinematicLighting:true,reducedEffects:false,adaptiveRendering:false,
     concertDetails:false,lights:false,reduceMotion:true,directorPreview:0,cameraMode:'front'});
   s.environment.hidden=true;const before=s.frame;
   s.render(0,120,{preview:true,opening:{width:640,height:360,tier:0}});
   if(s.threeActive&&s.frame>before){observed=true;break;}await new Promise(r=>setTimeout(r,20));}
 if(!observed)throw Error(s.threeError||'Nouvelle image Three.js non observée');
 const m=s.director?.models?.[0]||s.custom,n=m.parts[0],r=s.threeRenderer.meshes.get(n),mat=r.material;
 const gl=s.gl,b=new Uint8Array(s.canvas.width*s.canvas.height*4);gl.readPixels(0,0,s.canvas.width,s.canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,b);
 let hash=2166136261;for(const byte of b)hash=Math.imul(hash^byte,16777619)>>>0;
 return {hash,error:gl.getError(),roughness:mat.roughness,metalness:mat.metalness,
   normal:!!mat.normalMap,roughnessMap:!!mat.roughnessMap,normalScale:mat.normalScale.toArray(),
   normalSpace:mat.normalMap?.colorSpace,roughnessSpace:mat.roughnessMap?.colorSpace,
   normalPixels:mat.normalMap?.image?.data?[...mat.normalMap.image.data]:null,
   roughnessPixels:mat.roughnessMap?.image?.data?[...mat.roughnessMap.image.data]:null,
   world:[...n.world],bones:m.bones.map(b=>({name:b.name,p:[...b.p],q:[...b.q]})),
   camera:s.threeRenderer.camera.matrixWorld.toArray(),projection:s.threeRenderer.camera.projectionMatrix.toArray(),
   light:s.threeRenderer.key.position.toArray(),color:[...n.color],
   style:m.materialStyle,three:s.threeRenderer.diagnostics(),signature:PulseCore.chartSignature(a.chart)};
}'''


with TemporaryDirectory(prefix='pulse-materials-') as folder:
    temp = Path(folder)
    with ZipFile(ROOT/'examples/lumi/Lumi.zip') as archive:
        payload = [dict(name=Path(name).name, mimeType='application/octet-stream', buffer=archive.read(name))
                   for name in archive.namelist() if Path(name).suffix.lower() in {'.pmx', '.tga'}]
    payload += [dict(name='QA_NORMAL.tga', mimeType='application/octet-stream',
                     buffer=tga([(190,190,230), (70,190,230), (190,70,230), (70,70,230)])),
                dict(name='QA_ROUGH.tga', mimeType='application/octet-stream',
                     buffer=tga([(40,40,40), (210,210,210), (210,210,210), (40,40,40)]))]
    with project(1060, 800) as page:
        original = page.evaluate('''async title=>{
          const a=PulseApp,s={...structuredClone(a.song),id:PulseCore.uid(),title,builtin:false,audioAsset:null,videoAsset:null,
            charts:[PulseCore.validateChart({id:'materials-chart',title:'Matériaux QA',notes:[{time:1,lane:0}],source:'manual'})],
            scene:a.cleanSceneV3({stage:'arena',camera:'front',dance:'pose'})};
          await a.store.put('songs',s);a.songs.push(s);await a.selectSong(s.id);await a.showView('settings');
          return {id:s.id,signature:PulseCore.chartSignature(a.chart)};
        }''', TITLE)
        page.locator('#mmdInput').set_input_files(payload)
        page.wait_for_selector('#miCommit')
        page.locator('#miCommit').click()
        page.wait_for_function("!PulseApp.busy&&!document.getElementById('modal').open")
        workshop(page)
        check('Classic mode explicitly disables the PBR preview',
              page.locator('#materialPreview').is_disabled() and 'classique ignore' in page.locator('#materialStatus').inner_text())
        page.locator('#materialCancel').click()
        page.evaluate("PulseApp.showView('settings')")
        page.locator('#renderEngine').select_option('three')
        page.wait_for_function("PulseApp.stage.renderEngine==='three'")
        baseline = page.evaluate(CAPTURE)
        check('Lumi renders with its original material before any preset is chosen',
              baseline['error'] == 0 and not baseline['normal'] and not baseline['roughnessMap'])
        page.evaluate('window.materialOriginal=JSON.stringify(PulseApp.song.scene)')
        workshop(page)
        edit(page)
        page.locator('#materialPreview').click()
        page.wait_for_selector('#materialImage:not([hidden])')
        preview = page.evaluate(CAPTURE)
        check('Provided normal and roughness maps affect actual Three.js pixels without publishing metadata',
              preview['error'] == 0 and preview['hash'] != baseline['hash'] and preview['normal'] and preview['roughnessMap']
              and preview['roughness'] == 0.3 and preview['metalness'] == 0.8
              and preview['normalScale'] == [1.5, -1.5] and preview['normalSpace'] == preview['roughnessSpace'] == ''
              and preview['three']['textureBytes'] > baseline['three']['textureBytes']
              and page.evaluate('JSON.stringify(PulseApp.song.scene)===materialOriginal'))
        previous_image = page.locator('#materialImage').get_attribute('src')
        previous_frame = page.evaluate('PulseApp.stage.frame')
        page.locator('#materialRoughness').fill('0.4')
        page.locator('#materialPreset').focus()
        page.locator('#materialPreview').click()
        page.wait_for_function("old=>document.getElementById('materialImage').src!==old", arg=previous_image)
        check('A second preview with cached maps submits a fresh frame and the changed parameter',
              page.evaluate('''before=>{const s=PulseApp.stage,m=s.director?.models?.[0]||s.custom;
                return s.frame>before&&s.threeRenderer.meshes.get(m.parts[0]).material.roughness===.4;}''', previous_frame))
        previous_image = page.locator('#materialImage').get_attribute('src')
        page.locator('#materialRoughness').fill('0.3')
        page.locator('#materialPreset').focus()
        page.locator('#materialPreview').click()
        page.wait_for_function("old=>document.getElementById('materialImage').src!==old", arg=previous_image)
        page.locator('#materialCancel').click()
        page.wait_for_function("!(PulseApp.stage.director?.models?.[0]||PulseApp.stage.custom).parts[0].materialPBR")
        restored = page.evaluate(CAPTURE)
        check('Cancel removes draft maps and restores the exact source rendering',
              restored['hash'] == baseline['hash'] and not restored['normal'] and not restored['roughnessMap']
              and restored['three']['textureBytes'] == baseline['three']['textureBytes'])
        workshop(page)
        edit(page)
        page.evaluate('''()=>{const store=PulseApp.store;window.materialAtomic=store.atomic;
          store.atomic=async()=>{throw Error('QuotaExceeded · test PBR');};}''')
        page.locator('#materialSave').click()
        page.wait_for_function("document.getElementById('materialStatus').textContent.includes('QuotaExceeded')")
        check('Rejected transaction keeps the original song and an editable draft',
              page.locator('#materialSave').is_enabled() and page.evaluate('JSON.stringify(PulseApp.song.scene)===materialOriginal'))
        page.evaluate('()=>{PulseApp.store.atomic=materialAtomic;}')
        with page.expect_download() as downloaded:
            page.locator('#materialExport').click()
        settings_file = temp/'materials.json'
        downloaded.value.save_as(settings_file)
        settings = json.loads(settings_file.read_text())
        check('JSON export contains explicit presets, linear map references and convention',
              settings['format'] == 'diva-pulse-material-style'
              and settings['style']['materials'][0]['normalTexture'] == 'QA_NORMAL.tga'
              and settings['style']['materials'][0]['normalY'] == 'directx')
        page.locator('#materialReset').click()
        page.locator('#materialFile').set_input_files(settings_file)
        page.wait_for_function("document.getElementById('materialPreset').value==='metal'")
        page.locator('#materialSave').click()
        page.wait_for_function("!document.getElementById('modal').open")
        saved = page.evaluate('''async()=>{
          const a=PulseApp,s=await a.store.get('songs',a.song.id);
          return {id:s.id,style:s.scene.mmd.files.find(f=>f.role==='model').info.materialStyle,
            signature:PulseCore.chartSignature(s.charts[0])};
        }''')
        check('Commit stores the style without changing partition identity',
              saved['style'] == settings['style'] and saved['signature'] == original['signature'])
        page.reload(wait_until='domcontentloaded')
        page.wait_for_function(READY)
        check('Reload resolves supplemental map names to stored blobs', page.evaluate('''async old=>{
          const a=PulseApp;await a.selectSong(old.id);await a.applyScene();
          const m=a.stage.director?.models?.[0]||a.stage.custom;
          return JSON.stringify(m.materialStyle)===JSON.stringify(old.style)&&m.parts[0].materialPBR.normalSource.blob.size>0;
        }''', saved))
        reloaded = page.evaluate(CAPTURE)
        check('Reloaded materials preserve parameters, maps and rendered pixels',
              reloaded['hash'] == preview['hash'] and reloaded['normalScale'] == preview['normalScale'] and reloaded['error'] == 0)
        page.evaluate("PulseApp.showView('settings')")
        with page.expect_download() as downloaded:
            page.evaluate('async()=>await PulseApp.exportBundle(PulseApp.song)')
        bundle = temp/'materials.pulsebundle'
        downloaded.value.save_as(bundle)
        page.locator('#backupInput').set_input_files(bundle)
        page.wait_for_selector('#confirmRestore')
        page.locator('#confirmRestore').click()
        page.wait_for_function("!PulseApp.busy&&!document.getElementById('modal').open")
        copy_id = page.evaluate('''old=>{
          const copies=PulseApp.songs.filter(s=>s.title===old.title&&s.id!==old.id);
          if(copies.length!==1)throw Error('Copie absente');const s=copies[0];
          if(JSON.stringify(s.scene.mmd.files.find(f=>f.role==='model').info.materialStyle)!==JSON.stringify(old.style)
            ||PulseCore.chartSignature(s.charts[0])!==old.signature)throw Error('Réglages ou partition modifiés');return s.id;
        }''', dict(title=TITLE, **saved))
        check('Real pulsebundle keeps map names after independent asset-ID remapping', bool(copy_id))
        page.evaluate('''async id=>{await PulseApp.selectSong(id);await PulseApp.applyScene();}''', copy_id)
        copy_frame = page.evaluate(CAPTURE)
        if copy_frame['hash'] != preview['hash'] or copy_frame['error']:
            print('COPY_DIAGNOSTIC', json.dumps(dict(preview=preview, copy=copy_frame), ensure_ascii=False), flush=True)
        check('Restored bundle resolves maps and renders the same material', copy_frame['hash'] == preview['hash'] and copy_frame['error'] == 0)
        page.set_viewport_size(dict(width=390, height=844))
        workshop(page)
        check('Phone viewport keeps fields within the modal', page.evaluate('''()=>{
          const d=document.getElementById('modal');return d.scrollWidth<=d.clientWidth+2&&document.getElementById('materialRoughness').getBoundingClientRect().right<=innerWidth;
        }'''))
        page.screenshot(path=str(OUT/'mmd-materials-workshop.png'), full_page=True)
        page.locator('#materialCancel').click()
        (OUT/'mmd-materials-result.json').write_text(json.dumps(dict(
            buildSha256=sha256((ROOT/'index.html').read_bytes()).hexdigest(),fixture='Lumi CC0 + original 2×2 QA calibration maps',
            sourceSha256={name:sha256((ROOT/name).read_bytes()).hexdigest() for name in ['src/mmd-materials.js','src/three-stage.js',
                'src/mmd-import-app.js','src/mmd-inspection.js','src/mmd-project.js']},
            baseline=baseline,preview=preview,saved=saved,reloaded=reloaded),ensure_ascii=False,indent=2)+'\n')
