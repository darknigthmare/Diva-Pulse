"""Import an authored PMX 2.1 wardrobe and exercise secondary animation in WebGL."""
from project_http import project, check, ROOT, OUT
import base64
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile

sys.path.insert(0, str(ROOT/'tools'))
import couture

example = ROOT/'examples/couture/Defile.zip'
with tempfile.TemporaryDirectory() as folder:
    couture.build(Path(folder))
    with ZipFile(example) as shipping, ZipFile(Path(folder)/example.name) as rebuilt:
        check('Original rig, motion, materials and license are reproducible',
              shipping.namelist()==rebuilt.namelist() and
              all(shipping.read(f)==rebuilt.read(f) for f in shipping.namelist()))

with project(880,620) as p:
    p.evaluate("""async ()=>{
        const a=PulseApp;
        await a.showView('settings');
        const zip=await (await fetch('examples/couture/Defile.zip')).blob();
        await a.importMMDFiles([new File([zip],'Defile.zip')]);
        await a.showView('settings');
        const s=a.stage;
        s.secondarySettings=PulseSecondaryPhysics.normalize({enabled:true});
        s.autoShowPlan=null;s.cameraMode='front';s.quality=2;
        s.cinematicLighting=true;s.lights=true;
        const m=s.director?.models[0]||s.custom;
        window.parade={s,m};
        if(!m)throw Error('Missing Vela');
        s.render(0,120,{preview:true});
        if(!m.secondaryWorld)throw Error(m.secondaryError||'Dynamics missing');
    }""")
    summary=p.evaluate("""()=>{
        const {m}=parade,w=m.secondaryWorld;
        return [m.pmx.name,m.pmx.vertexCount,w.report,w.stats.bendingLinks,
            w.cloths.map(c=>c.data.bend),w.cloths.map(c=>c.points.filter(p=>p.pinned).length)];
    }""")
    check('Nine bodies, four joints, two layers, 144 vertices, eighteen pins and B-Link spans',
          summary[:2]==['Vela Parade',14724] and summary[2]['bodies']==9 and
          summary[2]['dynamic']==summary[2]['supportedJoints']==4 and
          summary[2]['clothVertices']==144 and summary[3]>200 and summary[4:]==[[2,3],[9,9]])
    data=p.evaluate("""()=>{
        const {s,m}=parade,w=m.secondaryWorld;
        const pose=()=>w.cloths.flatMap(l=>l.points.flatMap(p=>p.p)).concat(w.items.flatMap(b=>b.p));
        const img=()=>s.canvas.toDataURL(),start=pose();
        let maxSweeps=0,contacts=0,edges=0,total=0,stretch=0,norm=0,budget=0,maxPair=0,maxTest=0,sweeps=0;
        const times=[];
        for(let i=1;i<=120;i++){
            const t=performance.now();
            if(s.director)s.animateDirector(i/60);else s.animateMMD(m,i/60);
            times.push(performance.now()-t);
            if(m.secondaryError)throw Error(m.secondaryError);
            contacts+=w.stats.contacts;edges+=w.stats.edgeContacts;
            maxPair=Math.max(maxPair,w.stats.edgePairs);maxTest=Math.max(maxTest,w.stats.edgeTests);
            if(w.stats.edgeBudgetReached||w.stats.faceBudgetReached)budget++;
            maxSweeps=Math.max(maxSweeps,w.stats.edgeSweeps);
            if(w.stats.edgeSweepBudgetReached||w.stats.sweepBudgetReached)sweeps++;
            for(const l of w.cloths){
                for(const {a,b,rest,flex} of l.links)if(!flex){
                    const d=Math.hypot(...a.p.map((x,j)=>x-b.p[j]));
                    stretch=Math.max(stretch,d/rest);total++;
                }
                for(const p of l.points)norm=Math.max(norm,Math.hypot(...p.p));
            }
            if(i===90){
                s.render(i/60,120,{preview:true});
                parade.shot=img();
            }
        }
        const steps=w.stats.steps,end=pose(),changed=(a,b)=>a.reduce((r,x,i)=>Math.max(r,Math.abs(x-b[i])),0);
        s.render(2,120,{preview:true});
        const held=changed(pose(),end);
        s.render(0,120,{preview:true});
        const rewind=changed(pose(),start),err=s.gl.getError();
        times.sort((a,b)=>a-b);
        return {steps,held,rewind,err,contacts,edges,stretch,norm,total,budget,maxPair,maxTest,sweeps,maxSweeps,
            movement:changed(end,start),median:times[60],p95:times[114],shot:parade.shot,reset:img()};
    }""")
    for label in ('shot','reset'):
        (OUT/('defile-'+label+'.png')).write_bytes(base64.b64decode(data.pop(label).split(',')[1]))
    print(data)
    check('120 animation steps, finite mesh, contact and moving hair',
          data['steps']==120 and 0<data['contacts'] and data['movement']>.2 and
          data['edges']>0 and data['total']>10000 and 0<data['stretch']<2 and 0<data['norm']<24)
    check('Bounded collision work, exact pause and deterministic rewind without GL error',
          data['sweeps']==data['budget']==0 and data['maxPair']<=12288 and data['maxTest']<=2048 and data['held']==data['err']==0
          and data['rewind']<.000001 and 0<data['maxSweeps']<=256)
