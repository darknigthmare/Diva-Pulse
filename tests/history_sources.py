"""Produce small cross-version fixtures with the actual V24 and V29 exporters.
Only the supplied test media and two new manual notes enter the project.
"""
from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright
from project_http import OUT, ROOT
from scene_http import serve_build

HISTORIC = {
    24: ('archives/chatgpt/DIVA_PULSE_V24_JOUER.html',
         'd3435fc9cdc9136f252bd088b5566b403f724ada48b7817eff34c1416ace17d3'),
    29: ('1552fd8f89a27f0914a203f2d973b3beee17f4e5',
         '6b22f0cab9ab1123d037a618a7339a8de3c855e5c2f8d75992a0531e165eaf01')
}
PROFILES = {
    22: (24,['v22/SURFACE_TEST.pmx','v22/COLOR.tga','v22/GROUP.vmd']),
    23: (24,['v23/SDEF_STRIP.pmx','v23/QDEF_STRIP.pmx','v23/BEND.vmd']),
    24: (24,['v24/APPEND_STANDARD.pmx','v24/CYCLE_1_SECONDE.vmd']),
    29: (29,['v27/PENDULE.pmx','v27/ANCRAGE.vmd'])
}

ASSEMBLE = """async ([version,profile,media])=>{
    const a=PulseApp,C=PulseCore,s=a.song;
    if(C.VERSION!==version+'.0.0')throw Error('Version '+C.VERSION);
    await a.showView('settings');
    const files=[];
    for(const path of media){
        const r=await fetch('examples/'+path);
        if(!r.ok)throw Error(path);
        files.push(new File([await r.blob()],path.split('/').pop()));
    }
    await a.importMMDFiles(files);
    s.title='Mire '+profile;
    const c=C.validateChart({id:'mire-'+profile,source:'manual',difficulty:'NORMAL',title:s.title,bpm:120,
        notes:[{id:'m1',time:1,lane:0,x:.3,y:.4},{id:'m2',time:2,lane:2,x:.8,y:.3}]});
    s.charts=[c];s.lyrics=[{time:1,text:'Essai de reprise'}];
    const m=s.scene.mmd,model=m.files.find(f=>f.role==='model').id;
    const motion=m.files.find(f=>f.role==='motion').id;
    const d=PulseDirector.normalizeDirector({
        enabled:true,count:1,duration:s.duration,spacing:1.75,
        slots:[{modelAssetId:model,motionAssetId:motion,clips:[{id:'legacy',motionAssetId:motion,
            start:0,end:5,motionStart:.4,rate:1.25,transition:.1,loop:true}]}],
        formations:[{time:1.5,positions:[[1.25,.25,-.6]]}],
        cameraTrack:[{time:0,yaw:25},{time:1,yaw:-32}],
        lightTrack:[{time:0,color:[1,.8,.7],intensity:.65}]
    });
    s.scene.mmdDirector=d;
    const draft=structuredClone(d);
    draft.cameraTrack[0].yaw=33;
    const curve=structuredClone(c);
    curve.notes[1].time=2.25;
    await a.store.atomic([
        ['songs',s],
        ['settings',{id:'draft:'+s.id+':'+c.id,songId:s.id,originalId:c.id,chart:curve,cursor:1.25}],
        ['settings',{id:'director-draft:'+s.id,songId:s.id,packId:m.id,director:draft,updatedAt:12345}]
    ]);
    await a.exportBackup(s);
}"""


def generate(directory):
    directory.mkdir(exist_ok=True,parents=True)
    records = []
    with serve_build() as url, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'), args=['--disable-webgl'])
        for profile,(version,files) in PROFILES.items():
            source,expected = HISTORIC[version]
            build = ((ROOT/source).read_bytes() if '/' in source else
                     subprocess.check_output(['git','show',source+':index.html'],cwd=ROOT))
            assert sha256(build).hexdigest()==expected
            p=browser.new_page(viewport=dict(width=800,height=520),service_workers='block')
            p.route(url,lambda route:route.fulfill(content_type='text/html; charset=utf-8',body=build))
            p.clock.set_fixed_time(datetime(2026,1,1,tzinfo=timezone.utc))
            p.goto(url)
            p.wait_for_function('window.PulseApp && !PulseApp.busy')
            with p.expect_download() as save:
                p.evaluate(ASSEMBLE,[version,profile,files])
            raw=save.value.path().read_bytes()
            info=json.loads(raw)
            assert len(info['songs'])==len(info['directorDrafts'])==len(info['drafts'])==1
            assert len(info['assets'])==len(files)
            path=directory/f'mire-{profile}.pulsepack'
            path.write_bytes(raw)
            record={'profile':profile,'exporter':version,'html':expected,'media':files,
                    'pack':path.name,'sha256':sha256(raw).hexdigest()}
            records.append(record)
            print(profile,version,len(raw),record['sha256'])
            p.close()
        browser.close()
    (directory/'origin.json').write_text(json.dumps(records,ensure_ascii=False,indent=2)+'\n')


if __name__=='__main__':
    generate(OUT/'history')
