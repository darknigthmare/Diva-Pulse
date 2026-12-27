"""MMD-02 / MMD-08. Isolated PMX WebGL2 draws and physics buffer restoration."""
import json
import os
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
models = json.loads(subprocess.check_output(
    ['node', 'tests/mmd_materials.cjs', '--fixtures'], cwd=ROOT))
with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.getenv('CHROMIUM_PATH', '/usr/bin/chromium'),
        args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    page = browser.new_page()
    page.set_content('<canvas style="width:480px;height:270px"></canvas>')
    for name in ('core', 'skinning', 'skeleton', 'physics-data', 'segment-contact', 'secondary-physics', 'mmd-core',
                 'mmd-surface', 'mmd-compat', 'stage-path', 'scene-resources', 'stage-framing',
                   'rig-map', 'camera-bounds', 'director-core', 'stage'):
        page.add_script_tag(path=ROOT / 'src' / (name+'.js'))
    result = page.evaluate('''async models => {
        const s=new PulseStage.Stage(document.querySelector('canvas'));
        if(!s.available)throw Error(s.initError);
        const gl=s.gl;
        s.environment.hidden=true;
        s.cameraMode='front';
        s.lights=false;
        s.cinematicLighting=false;
        const load=async(name,alpha=128)=>{
            const tga=Uint8Array.of(0,0,2,0,0,0,0,0,0,0,0,0,1,0,1,0,32,40,255,255,255,alpha);
            const bytes=Uint8Array.from(atob(models[name]),c=>c.charCodeAt(0));
            await s.loadMMD(bytes.buffer,[],null,[{name:'film.tga',blob:new Blob([tga])}]);
        };
        const center=()=>{
            s.render(0);
            const px=new Uint8Array(4);
            gl.readPixels(240,135,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
            if(gl.getError()||!gl.getParameter(gl.DEPTH_WRITEMASK)||s.paletteUploads!==1||
                gl.getParameter(gl.BLEND_SRC_ALPHA)!==gl.SRC_ALPHA||px[3]!==255)
                throw Error('Invalid GL state or redundant bone palette upload');
            return [...px.slice(0,3)];
        };
        const out={};
        for(const name of ['flat','reverse','mixed']){
            await load(name);
            out[name]=center();
            s.modelRotation=180;
            out[name+'Back']=center();
            s.modelRotation=0;
        }
        await load('mixed',255);out.solid=center();
        if(s.drawCalls!==2)throw Error('Opaque TGA caused a redundant pass');
        await load('mixed',0);out.cutout=center();
        await load('mixed');s.lights=true;s.cinematicLighting=true;out.cinema=center();
        if(s.shadowDraws!==1)throw Error('Translucent material entered the depth pass');
        await load('cloth');s.secondarySettings={enabled:true,ground:true};
        const m=s.custom,read=(attribute)=>{
            const a=new Float32Array(12);
            gl.bindBuffer(gl.ARRAY_BUFFER,m.geos[0].attributes[attribute].buffer);
            gl.getBufferSubData(gl.ARRAY_BUFFER,0,a);
            if(gl.getError()||m.secondaryError||!a.every(Number.isFinite))
                throw Error(m.secondaryError||'Bad mesh buffer');
            return [...a];
        };
        s.render(0);out.initial=read(0);out.initialNormals=read(1);
        s.render(.2);out.moved=read(0);out.normals=read(1);
        s.render(.2);out.paused=read(0);
        s.secondarySettings={enabled:false};
        s.render(.2);out.restored=read(0);out.restoredNormals=read(1);
        return out;
    }''', models)
    browser.close()

for camera in ['', 'Back']:
    base = result['flat'+camera]
    assert base == result['reverse'+camera], result
    assert all(abs(a-b) <= 2 for a, b in zip(base, result['mixed'+camera])), result
assert result['flat'][0] > result['flat'][2] > 20, result
assert result['flatBack'][2] > result['flatBack'][0] > 5, result
assert result['solid'][2] < 10 and result['cutout'][0] < 10, result
assert result['cinema'][0] > result['cinema'][2] > 20, result
print('PASS material and texture alpha, reversed order, rotated actor, cutouts, depth and palette',
      result['flat'], result['flatBack'], result['mixed'])
assert result['initial'] == result['restored'] != result['moved'] == result['paused'], result
assert result['initialNormals'] == result['restoredNormals'] != result['normals']
assert result['moved'][:6] == result['initial'][:6]
assert result['moved'][7] < result['initial'][7]
print('PASS pinned cloth updates positions and normals on GPU, freezes on pause and restores when disabled')
