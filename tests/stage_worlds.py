"""ART-02/05: four HTTP-rendered worlds, native instancing parity, LODs and bounded GPU caches.

CPU submission samples use Chromium/SwiftShader; they do not measure a physical GPU.
"""
import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from playwright.sync_api import sync_playwright
from project_http import ARGS, OUT, ROOT, READY, check
from scene_http import serve_build

sys.path.insert(0,str(ROOT))
from build import assemble


files=assemble()
reports=[]
with tempfile.TemporaryDirectory(prefix='diva-worlds-') as temporary:
    web=Path(temporary)
    for name,value in files.items():
        path=web/name;path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(value)
    with serve_build(web) as url,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
            args=['--no-sandbox','--disable-dev-shm-usage',*ARGS])
        try:
            page=browser.new_page(viewport=dict(width=1100,height=760));page.set_default_timeout(120000)
            errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            page.goto(url,wait_until='domcontentloaded');page.wait_for_function(READY)
            setup=page.evaluate('''async()=>{
                PulseApp.showView('settings');
                const canvas=document.createElement('canvas');
                canvas.style='width:960px;height:540px;position:fixed;left:-2000px';document.body.append(canvas);
                const s=window.worldStage=new PulseStage.Stage(canvas);
                if(!s.available||!s.instancing)throw Error(s.initError||'WebGL2 instancing unavailable');
                s.setCast([]);s.autoShowPlan=null;s.events=[];s.cameraMode='wide';s.dance='pose';
                s.quality=1.5;s.cinematicLighting=true;s.concertDetails=false;s.adaptiveRendering=true;
                s.touchDisplay=false;s.reduceMotion=false;s.reducedEffects=false;
                s.venue={look:'local',crowd:'off',props:false,seed:37};
                window.worldIds=PulseStageWorlds.PRESETS.map(p=>p.id);
                if(worldIds.some(id=>!PulseStage.STAGES.some(p=>p.id===id)))throw Error('World preset is not registered');
                // Warm every shared mesh, LOD and instance stream before checking reuse or timing.
                for(const id of worldIds){
                    s.setStage(id);
                    for(let tier=0;tier<3;tier++){
                        s.prepareInstances(s.environment,tier);
                        s.render(2.75,120,{preview:true,opening:{width:640,height:360,tier}});s.gl.finish();
                    }
                }
                const gl=s.gl,calls=window.worldCalls={drawElements:0,drawElementsInstanced:0,instances:0,
                    createBuffer:0,createVertexArray:0,materials:{},flattenMaterials:false};
                let material=gl.getUniform(s.program,s.u.Material),depth=false;
                const uniform=gl.uniform1i.bind(gl);
                gl.uniform1i=(location,value)=>{
                    if(location===s.u.Material){
                        if(calls.flattenMaterials&&(value===9||value===10))value=0;
                        material=value;
                    }
                    if(location===s.u.DepthPass)depth=!!value;
                    return uniform(location,value);
                };
                for(const key of ['drawElements','drawElementsInstanced','createBuffer','createVertexArray']){
                    const fn=gl[key].bind(gl);gl[key]=(...args)=>{
                        calls[key]++;if(key==='drawElementsInstanced')calls.instances+=args[4];
                        if(!depth&&(key==='drawElements'||key==='drawElementsInstanced'))
                            calls.materials[material]=(calls.materials[material]||0)+1;
                        return fn(...args);
                    };
                }
                window.worldSource={song:JSON.stringify(PulseApp.song),
                    chart:PulseCore.chartSignature(PulseApp.chart),songs:JSON.stringify(await PulseApp.store.all('songs'))};
                window.worldGeos=s.geos.size;
                return {ids:worldIds,geos:s.geos.size,glError:gl.getError()};
            }''')
            check('All four integrated world presets warm without WebGL errors',len(setup['ids'])==4 and setup['glError']==0)
            for identity in setup['ids']:
                value=page.evaluate('''id=>{
                    const s=worldStage,g=s.gl,calls=worldCalls;s.setCast([]);s.setStage(id);
                    const rows=[];let materialReference;
                    function capture(enabled,tier){
                        s.instancing=enabled;s.prepareInstances(s.environment,tier);
                        s.render(2.75,120,{preview:true,opening:{width:640,height:360,tier}});g.finish();
                        const samples=[];
                        for(let i=0;i<3;i++){
                            g.finish();calls.drawElements=calls.drawElementsInstanced=calls.instances=0;calls.materials={};
                            const start=performance.now();
                            s.render(2.75,120,{preview:true,opening:{width:640,height:360,tier}});
                            samples.push(performance.now()-start);g.finish();
                        }
                        const {width,height}=s.canvas,pixels=new Uint8Array(width*height*4);
                        g.readPixels(0,0,width,height,g.RGBA,g.UNSIGNED_BYTE,pixels);
                        if(g.getError())throw Error('World WebGL error '+id);
                        if(g.getUniform(s.program,s.u.Instanced))throw Error('Instanced uniform leaked');
                        const sorted=samples.slice().sort((a,b)=>a-b);
                        return {pixels,draws:calls.drawElements+calls.drawElementsInstanced,
                            batches:calls.drawElementsInstanced,instances:calls.instances,triangles:s.trianglesSubmitted,
                            shadowDraws:s.shadowDraws,instanceDraws:s.instanceDraws,drawCalls:s.drawCalls,
                            materials:{...calls.materials},
                            sceneryLOD:s.sceneryLOD,cinematicLighting:s.cinematicLighting,quality:s.quality,
                            width,height,lod:s.lod,cpuSubmissionMs:{samples,p50:sorted[1],p95:sorted[2]}};
                    }
                    for(let tier=0;tier<3;tier++){
                        const off=capture(false,tier),on=capture(true,tier);
                        let difference=0,bright=0;
                        for(let i=0;i<off.pixels.length;i++)if(i%4!==3){
                            difference+=Math.abs(off.pixels[i]-on.pixels[i]);if(off.pixels[i]>45)bright++;
                        }
                        if(tier===0)materialReference=on.pixels;
                        delete off.pixels;delete on.pixels;
                        rows.push({tier,off,on,bright,pixelMAE:difference/(off.width*off.height*3)});
                    }
                    // Negative control: feed material 0 to the existing shader without changing meshes or light.
                    calls.flattenMaterials=true;
                    const flat=capture(true,0);calls.flattenMaterials=false;
                    let materialDelta=0,materialPixels=0;
                    for(let i=0;i<flat.pixels.length;i+=4){
                        let delta=0;for(let k=0;k<3;k++)delta+=Math.abs(flat.pixels[i+k]-materialReference[i+k]);
                        materialDelta+=delta;if(delta)materialPixels++;
                    }
                    const materialControl={flatMaterials:flat.materials,changedPixels:materialPixels,
                        pixelMAE:materialDelta/(flat.width*flat.height*3)};
                    s.instancing=true;s.prepareInstances(s.environment,0);s.adaptiveRendering=false;
                    s.setCast(['miku']);s.render(2.75,120,{preview:true});
                    const image=s.screenshot(),presentation={shadowDraws:s.shadowDraws,instanceDraws:s.instanceDraws,
                        trianglesSubmitted:s.trianglesSubmitted,drawCalls:s.drawCalls,sceneryLOD:s.sceneryLOD,
                        cinematicLighting:s.cinematicLighting,quality:s.quality};
                    s.setCast([]);s.adaptiveRendering=true;
                    return {id,rows,image,presentation,materialControl,geos:s.geos.size,newBuffers:calls.createBuffer,newVaos:calls.createVertexArray,
                        glError:g.getError()};
                }''',identity)
                OUT.mkdir(parents=True,exist_ok=True)
                (OUT/('world-'+identity+'.png')).write_bytes(base64.b64decode(value.pop('image').split(',')[1]))
                print('OBSERVED',json.dumps(value),flush=True)
                check(identity+' keeps instancing pixels and geometry while reducing native draw calls',all(
                    row['on']['draws']<row['off']['draws'] and row['on']['batches']>0 and
                    row['on']['instances']>row['on']['batches'] and row['bright']>1000 and row['pixelMAE']<.25 and
                    row['on']['triangles']==row['off']['triangles'] and row['on']['lod']==row['tier']
                    for row in value['rows']))
                check(identity+' activates three cheaper LODs without buffer or VAO growth',
                    value['rows'][2]['on']['triangles']<value['rows'][1]['on']['triangles']<value['rows'][0]['on']['triangles'] and
                    value['geos']==setup['geos'] and value['newBuffers']==value['newVaos']==value['glError']==0)
                expected=['9'] if identity=='abyss' else ['9','10']
                check(identity+' activates its material lobes in both draw paths and differs from material 0',
                    all(all(row[path]['materials'].get(material,0)>0 for material in expected)
                        for row in value['rows'] for path in ['off','on']) and
                    not any(value['materialControl']['flatMaterials'].get(material,0) for material in ['9','10']) and
                    value['materialControl']['changedPixels']>1000 and value['materialControl']['pixelMAE']>.01)
                reports.append(value)
            final=page.evaluate('''async()=>{
                const s=worldStage;for(let i=0;i<3;i++)for(const id of worldIds)s.setStage(id);
                return {geos:s.geos.size,buffers:worldCalls.createBuffer,vaos:worldCalls.createVertexArray,
                    glError:s.gl.getError(),preserved:worldSource.song===JSON.stringify(PulseApp.song)&&
                    worldSource.chart===PulseCore.chartSignature(PulseApp.chart)&&
                    worldSource.songs===JSON.stringify(await PulseApp.store.all('songs'))};
            }''')
            check('Repeated world changes keep caches bounded and leave the song, library and chart intact',
                final['geos']==setup['geos'] and final['buffers']==final['vaos']==final['glError']==0 and final['preserved'])
            check('Four worlds run without application errors',not errors)
        finally:
            browser.close()
OUT.mkdir(parents=True,exist_ok=True)
(OUT/'stage-worlds.json').write_text(json.dumps(dict(build=hashlib.sha256(files['index.html']).hexdigest(),
    codeSha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),
    dirty=bool(subprocess.check_output(['git','status','--porcelain'],cwd=ROOT,text=True).strip()),
    module=hashlib.sha256((ROOT/'src/stage-worlds.js').read_bytes()).hexdigest(),
    renderer='Chromium WebGL2 ANGLE SwiftShader',timing='CPU wall time of command submission; no physical GPU timing',
    samples=3,time=2.75,bpm=120,camera='wide',seed=37,worlds=reports),indent=2))
