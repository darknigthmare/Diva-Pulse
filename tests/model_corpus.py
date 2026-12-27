"""MMD-14. User-facing import, provenance, pose, physics and reopen for each model."""
import base64
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile

from project_http import OUT, READY, ROOT, check, project


def digest(data):
    return hashlib.sha256(data).hexdigest()


def sources(name):
    path = ROOT/'examples'/name
    if path.suffix=='.zip':
        with ZipFile(path) as archive:
            parts = {Path(key).name:archive.read(key) for key in archive.namelist()}
    else:
        parts = {key.name:key.read_bytes() for key in path.iterdir() if key.is_file()}
    manifest = json.loads(parts.pop('ORIGINE.json'))
    assert manifest['license']=='CC0-1.0' and (ROOT/manifest['generator']).is_file()
    assert manifest['files']=={k:dict(bytes=len(v),sha256=digest(v)) for k,v in parts.items()}
    return manifest


# All files are supplied by the project's own original model generators.
LIMITS = {
    'Vela.pmx':'PMM 2 avec IK, morphs et accès au micro. Une antenne dynamique avec un point d’attache.',
    'Kilo.pmd':'PMD avec morphs. Les matériaux PMD ont leur propre éclairage et aucune nappe PMX.',
    'Aube.pmx':'Reciblage depuis Vela. Le VMD partagé couvre les commandes reconnues du duo.',
    'Parade.pmx':'Deux nappes triangulées, deux mèches articulées. Pas de reproduction de la physique Bullet.',
    'Lumi.pmx':'Rig facial à 21 morphs. Les clés du VMD sont indépendantes d’une analyse du son.',
    'Verriere-SDEF.pmx':'Sculpture de diagnostic à palette rigide, sans visage ni marche.',
    'Verriere-QDEF.pmx':'Sculpture de diagnostic à palette rigide, sans visage ni marche.',
}
PACKS = ('orbite/Orbite.zip','relais/Relais.zip','couture/Defile.zip','lumi/Lumi.zip',
         'torsion/Verriere-SDEF.pmx','torsion/Verriere-QDEF.pmx')

IMPORT = """async name=>{
    const a=PulseApp;
    const files=name.endsWith('.zip')?[name]:[name,'torsion/Torsion.vmd'];
    const input=await Promise.all(files.map(async key=>{
        const reply=await fetch('examples/'+key);
        if(!reply.ok)throw Error(key);
        return new File([await reply.blob()],key.split('/').pop());
    }));
    const plan=await a.prepareMMDImport(input);
    const options={};
    if(name.startsWith('relais/')){
        options.ensemble={align:true,rig:plan.entries.find(e=>e.info.name==='Vela').id,
            motion:plan.entries.find(e=>e.role==='motion').id};
    }
    await a.commitMMDImport(plan,options);
    if(!a.stage.director&&!a.stage.custom)throw Error('Missing model '+a.lastMMDDiagnostic);
}"""

SAMPLE = """async()=>{
    const a=PulseApp,s=a.stage;
    const pack=a.song.scene.mmd;
    const actors=s.director?.models||[s.custom];
    if(actors.some(m=>!m||m.packId!==pack.id))throw Error('Lost selection');
    s.secondarySettings=PulseSecondaryPhysics.normalize({enabled:true});
    s.autoShowPlan=null;s.cameraMode='front';s.quality=2;s.adaptiveRendering=false;
    s.cinematicLighting=true;s.lights=true;s.previewLimit=[600,300];
    const poses=[],frames=[];
    const points=()=>actors.map(m=>m.bones.flatMap(b=>Array.from(b.world)));
    function draw(t){
        s.directorPreview=t;
        try{s.render(t,120,{preview:true})}finally{delete s.directorPreview}
        const error=s.gl.getError();
        if(error)throw Error('GPU '+error);
        poses.push(points());
        frames.push(s.canvas.toDataURL());
    }
    draw(0);
    for(let i=1;i<45;i++){
        if(s.director)s.animateDirector(i/60);else s.animateMMD(s.custom,i/60);
    }
    draw(.75);
    const ledger=PulseMMDInspection.snapshot(pack,s);
    const rows=[];
    for(const [i,m] of actors.entries()){
        const file=ledger.models.find(f=>f.name===m.name);
        const info=file?.slots.find(b=>b.slot===i+1);
        if(!info?.anim||info.state!=='drawn'||!file.checked||file.missingTextures!==0)
            throw Error('Missing model or surface '+JSON.stringify(file));
        const meta=pack.files.find(f=>f.name===m.name);
        const original=await a.store.get('assets',meta.id);
        const bytes=await crypto.subtle.digest('SHA-256',await original.blob.arrayBuffer());
        const m0=poses[0][i],m1=poses[1][i],ik=info.anim.ik;
        if(!m0.every(Number.isFinite)||!m1.every(Number.isFinite))throw Error('Non-finite pose');
        rows.push({file:file.name,model:m.pmx.name,format:file.format,vertices:m.pmx.vertexCount,
            sha256:Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join(''),
            bones:m.bones.length,morphs:m.pmx.morphs.length,triangles:info.triangles,
            surfaces:info.surfaces,textured:info.diffuse,edges:info.edges,
            motion:info.anim.bones,expressions:info.anim.expressions,ik:ik.chains,converged:ik.converged,
            skeletonMoved:m0.some((x,k)=>Math.abs(x-m1[k])>1e-5),
            physics:info.physics,bodies:info.bodies,layers:info.layers,cloth:info.clothDeformed,
            steps:m.secondaryWorld?.stats?.steps||0,
            warnings:[...new Set([...file.warnings,...info.warnings])]});
    }
    return {rows,frames};
}"""


def observe(page, label):
    sample=page.evaluate(SAMPLE)
    stills=[]
    for i,frame in enumerate(sample['frames']):
        data=base64.b64decode(frame.split(',',1)[1])
        stills.append(digest(data))
        (OUT/f'corpus-{label}-{i}.png').write_bytes(data)
    return dict(models=sample['rows'],images=stills)


if __name__=='__main__':
    data=dict(buildSha256=digest((ROOT/'index.html').read_bytes()),test='tests/model_corpus.py',
              times=[0,.75],packs=[])
    observed=set()
    with project(1040,740) as p:
        p.evaluate("PulseApp.showView('settings')")
        data['browser']=p.evaluate('navigator.userAgent')
        data['renderer']=p.evaluate("""()=>{
            const g=PulseApp.stage.gl,k=g.getExtension('WEBGL_debug_renderer_info');
            return k?g.getParameter(k.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER);
        }""")
        for name in PACKS:
            manifest=sources(name if name.endswith('.zip') else 'torsion')
            tag=Path(name).stem
            p.evaluate(IMPORT,name)
            start=observe(p,tag)
            check(f'{tag} poses render two distinct frames',len(set(start['images']))==2)
            p.reload(wait_until='domcontentloaded')
            p.wait_for_function(READY)
            p.evaluate("PulseApp.showView('settings')")
            again=observe(p,tag+'-reload')
            check(f'{tag} original media, motion, reports and pixels survive reload',start==again)
            models=start['models']
            expected={k for k in manifest['files'] if k.lower().endswith(('.pmd','.pmx'))}
            if name.endswith('.pmx'):
                expected={Path(name).name}
            check(f'{tag} cast matches the source manifest',
                  {Path(m['file']).name for m in models}==expected)
            for m in models:
                filename=Path(m['file']).name
                observed.add(filename)
                assert manifest['files'][filename]['sha256']==m['sha256']
                print(tag,filename,{k:v for k,v in m.items() if k not in ('sha256','warnings')},flush=True)
                m['limits']=LIMITS[filename]
                assert m['triangles'] and m['surfaces'] and m['motion']['total']==m['motion']['matched']
                assert m['expressions']['total']==m['expressions']['matched']
                assert (m['motion']['moving'] and m['skeletonMoved']) or m['expressions']['moving']
                if filename=='Parade.pmx':
                    assert m['bodies']==9 and m['layers']==2 and m['cloth'] and m['physics']=='active' and m['steps']>0
                elif filename in {'Vela.pmx','Kilo.pmd','Lumi.pmx'}:
                    assert m['bodies']==2 and m['physics']=='active' and m['steps']==45 and not m['layers']
                else:
                    assert m['physics']=='absent' and not m['bodies'] and not m['layers']
                check(f'{tag} {filename} motion, rendering and physics are individually accounted for',True)
            data['packs'].append(dict(file=name,license=manifest['license'],generator=manifest['generator'],
                                     original=manifest['origin'],reloaded=True,**start))
    check('All seven original models represented',observed==set(LIMITS))
    (OUT/'model-corpus.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
