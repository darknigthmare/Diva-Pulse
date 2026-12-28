"""MMD-16 / PER-01/02. Four original dense PMX processed and rendered together.
The local CPU rasterizer is deliberately measured separately from animation work.
"""
import base64
import json
import math
import os
from pathlib import Path
import sys
import tempfile
from zipfile import ZipFile, ZIP_DEFLATED
from project_http import project, ROOT, OUT, check

sys.path.insert(0,str(ROOT/'tools'))
import couture
import orbit_pack


def pack(dest):
    actors=[]
    # Distinct project slots and files, sharing the costume design and fabric.
    with ZipFile(dest,'w',ZIP_DEFLATED,compresslevel=2) as z:
        for i in range(4):
            actor=couture.Costume(segments=48)
            actor.name=f'Quatuor {i+1}'
            actor.filename=f'Quatuor{i+1}.pmx'
            actor.palette['cloth']=('7754FF','FE924B','E25288','119A97')[i]
            z.writestr(actor.filename,actor.model())
            actors.append(actor)
        z.writestr('TISSU.tga',orbit_pack.fabric())
        z.writestr('Quatuor.pmm',orbit_pack.project(actors,with_prop=False))


def percentiles(values):
    ordered=sorted(values)
    return [round(ordered[math.ceil(p*len(ordered)/100)-1],2) for p in (50,95,99)]


def memory(cdp):
    heap=cdp.send('Runtime.getHeapUsage')
    return {k:round(v/1048576,2) for k,v in heap.items() if isinstance(v,(int,float))}


def run(p,path):
    cdp=p.context.new_cdp_session(p)
    p.evaluate("PulseApp.showView('settings')")
    cdp.send('HeapProfiler.collectGarbage')
    start=memory(cdp)
    p.set_input_files('#mmdZipInput',str(path))
    p.wait_for_function('!PulseApp.busy',timeout=90000)
    if not p.locator('#miCommit').count():
        raise AssertionError(p.inner_text('#toast'))
    warning=p.inner_text('#miBudget')
    print(warning)
    check('Four local PMX models and their resource warning precede any asset commit',
          p.locator('[data-import-model]:checked').count()==4 and 'triangles' in warning and
          'Palier' in warning and p.evaluate('!PulseApp.song.scene.mmd'))
    p.locator('#miCommit').click()
    p.wait_for_function('!PulseApp.busy',timeout=120000)
    if not p.evaluate('PulseApp.stage.director?.models?.length===4'):
        raise AssertionError(p.evaluate('[PulseApp.lastMMDDiagnostic,document.getElementById("toast").innerText]'))
    cdp.send('HeapProfiler.collectGarbage')
    loaded=memory(cdp)
    p.evaluate("""()=>{
        const s=PulseApp.stage;
        s.autoShowPlan=null;s.previewLimit=[448,252];s.quality=2;
        s.canvas.style='position:fixed;left:-2000px;width:896px;height:504px';
        s.director.config.useCamera=false;
        s.director.config.cameraTrack=[];
        s.cameraMode='wide';s.events=[];
        s.concertDetails=true;s.cinematicLighting=true;s.lights=true;
        s.secondarySettings=PulseSecondaryPhysics.normalize({enabled:true});
        window.bench=function(profile,t){
            s.touchDisplay=profile==='compact';s.adaptiveRendering=profile!=='full';
            s.budget.reset();
            const before=performance.now();
            s.render(t,120,{preview:true});
            const g=s.gl,d=s.diagnostics(),actors=s.director.models;
            const pixel=new Uint8Array(4);
            g.readPixels(s.canvas.width>>1,s.canvas.height>>1,1,1,g.RGBA,g.UNSIGNED_BYTE,pixel);
            const end=performance.now();
            if(g.getError())throw Error('GPU readback failed');
            for(const m of actors){
                if(!m.secondaryWorld)throw Error(m.secondaryError||'Dynamics missing');
                if(m.bones.some(b=>!b.world.every(Number.isFinite)))throw Error('Nonfinite pose');
            }
            const triangles=actors.map(m=>m.parts.reduce((sum,n)=>sum+(n.renderGeo||n.geo).count/3,0));
            return {frame:end-before,animate:d.animationMs,submit:d.submissionMs,level:d.level,
                width:d.width,height:d.height,draws:d.draws,physics:actors.map(m=>m.secondaryWorld.items.length),
                active:triangles,report:d.resources,effects:d.effectBytes,shadows:d.shadowSize};
        };
    }""")
    cases={}
    repetitions=max(5,min(120,int(os.environ.get('PULSE_PERF_FRAMES','12'))))
    for mode in ('full','desktop','compact'):
        items=[]
        for i in range(repetitions+1):
            d=p.evaluate('([mode,t])=>bench(mode,t)',[mode,i/60])
            if i:
                items.append(d)
        ms={key:percentiles([v[key] for v in items]) for key in ('frame','animate','submit')}
        final=items[-1]
        cases[mode]={'p50_p95_p99_ms':ms,'sampleFrame':final}
        report=final['report']
        print(mode,ms,'active triangles',sum(final['active']),'level',final['level'],'draws',final['draws'])
        check(mode+' uses the matching shared-buffer LOD for every material and character',
              final['active']==[x['lodTriangles'][final['level']] for x in report['loads']] and
              len(final['active'])==4 and sum(final['physics'])==report['dynamics']>0)
        data=p.evaluate('PulseApp.stage.screenshot()')
        (OUT/f'quartet-{mode}.png').write_bytes(base64.b64decode(data.split(',')[1]))
    a,b,c=(cases[name]['sampleFrame'] for name in ('full','desktop','compact'))
    original=sum(a['active'])
    check('Four different dense imports with two smaller levels',
          original>650000 and original>sum(b['active'])>sum(c['active'])>0 and
          (a['level'],b['level'],c['level'])==(0,1,2))
    check('Full, compact shadow and no-shadow paths',a['shadows']==1024 and b['shadows']==512 and c['shadows']==0)
    check('No new mesh buffer after tier changes',
          len({f['report']['geometryBytes'] for f in (a,b,c)})==1 and
          p.evaluate("bench('full',0).active")==a['active'])
    check('Every selected part preserves skin, UV, morph and cloth buffers',p.evaluate("""()=>{
        const s=PulseApp.stage;
        return s.director.models.every(m=>m.parts.every(n=>{
            const g=n.geo;
            return !g.variants||g.variants.every(lod=>lod.positionBuffer===g.positionBuffer&&
                lod.uvBuffer===g.uvBuffer&&lod.attributes===g.attributes&&lod.indexBuffer!==g.indexBuffer);
        }));
    }"""))
    cdp.send('HeapProfiler.collectGarbage')
    end=memory(cdp)
    record={'browser':p.context.browser.version,'renderer':'Chromium / ANGLE SwiftShader',
            'modelSource':'tools/couture.py + tools/orbit_pack.py, 48 segments',
            'framesPerProfile':repetitions,'preflight':warning,'heapMiB':{'start':start,'loaded':loaded,'end':end},
            'profiles':cases}
    (OUT/'quartet.json').write_text(json.dumps(record,ensure_ascii=False,indent=2))
    print('V8 heap MiB',start,loaded,end)
    check('Disposal frees all additional index buffers and clears census',p.evaluate("""()=>{
        const s=PulseApp.stage,g=s.gl;
        const buffers=s.director.models.flatMap(m=>m.geos.flatMap(a=>a.buffers));
        const active=buffers.filter(b=>g.isBuffer(b));
        s.clearDirector();
        return active.length===buffers.length&&buffers.length>36&&
             active.every(b=>!g.isBuffer(b))&&s.resources().geometryBytes===0;
    }"""))


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder:
        path=Path(folder)/'Quatuor.zip'
        pack(path)
        with project(840,600) as page:
            run(page,path)
