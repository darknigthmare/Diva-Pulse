"""Original spoken exercise, WebGL portrait, audible guide clocks and facial VMD export."""
from project_http import project,check,ROOT,OUT
from pathlib import Path
import tempfile
import base64
import os
import sys
import json
from zipfile import ZipFile

sys.path.insert(0,str(ROOT/'tools'))
import lumi
assets=ROOT/'examples/lumi'
with tempfile.TemporaryDirectory() as tmp:
    lumi.build(Path(tmp))
    with ZipFile(assets/'Lumi.zip') as archive, ZipFile(Path(tmp)/'Lumi.zip') as rebuilt:
        assert archive.namelist()==rebuilt.namelist()
        assert all(archive.read(k)==rebuilt.read(k) for k in archive.namelist())
    for name in ['Mila.txt','Mila.pulseface.json']:
        assert (assets/name).read_bytes()==(Path(tmp)/name).read_bytes()
    check('Lumi and both variants of the acting study rebuild without a network',True)


def setup(p):
    p.evaluate("""async()=>{
        const a=PulseApp;
        await a.showView('settings');
        const zip=await (await fetch('examples/lumi/Lumi.zip')).blob();
        await a.importMMDFiles([new File([zip],'Lumi.zip')]);
        await a.showView('settings');
        a.openFaceTrack();
    }""")
    p.wait_for_function('!!PulseApp.stage.director?.models[0].faceFrame')
    p.set_input_files('#faceImport25',str(assets/'Mila.pulseface.json'))
    p.wait_for_function('!PulseApp.busy&&PulseApp.stage.faceTrack?.acting?.keys.length===7')


def capture(p,t,label):
    d=p.evaluate("""time=>{
        const a=PulseApp,s=a.stage;
        a.facePreviewTime=time;
        s.render(time,120,{portrait:true});
        const m=s.director.models[0];
        return {image:document.querySelector('#faceStage25').toDataURL(),
            channels:m.faceDiagnostic,gl:s.gl.getError(),center:s.target,eyes:s.eye};
    }""",t)
    (OUT/label).write_bytes(base64.b64decode(d.pop('image').split(',')[1]))
    a=d['channels']
    check(label+' · active expression and 3D camera',
          d['gl']==0 and a['selected'] and not (a['unmapped'] or a['actingBlocked'] or a['blocked'] or a['fallback'] or a['missing']))
    return a


with project(1120,790) as p:
    setup(p)
    text=(assets/'Mila.txt').read_text(encoding='utf8')
    check('French IPA labels and portable study agree down to each 10 ms boundary',
        p.evaluate("""text=>{
            const f=PulseApp.stage.faceTrack,m=PulseApp.stage.director.models[0];
            const cues=PulsePhonetics.parse(text).cues;
            return m.pmx.morphs.length===21&&cues.length===20&&
                JSON.stringify(f.visemes)===JSON.stringify(cues)&&
                new Set(cues.map(c=>c.vowel)).size===10;
        }""",text))
    first=capture(p,.22,'lumi-m.png')
    second=capture(p,1.4,'lumi-ch.png')
    third=capture(p,2.4,'lumi-e.png')
    check('M, CH and E drive three distinct real PMX targets',
          [first['mouth'],second['mouth'],third['mouth']]==['ん','CH','え'])
    p.click('#mappingPanel summary')
    with p.expect_download(timeout=60000) as downloaded:
        p.click('#actingExport')
    exported=downloaded.value.path().read_bytes()
    (OUT/'Mila.vmd').write_bytes(exported)
    info=p.evaluate("""base64=>{
        const buffer=Uint8Array.from(atob(base64),c=>c.charCodeAt(0)).buffer;
        const v=PulseMMD.parseVmd(buffer,{full:true});
        const m=PulseApp.stage.director.models[0],track=PulseApp.stage.faceTrack;
        const map=new Map();
        for(const k of v.morphs){
            if(!map.has(k.name))map.set(k.name,[]);
            map.get(k.name).push(k);
        }
        let worst=0;
        for(let frame=0;frame<120;frame++){
            const pose={morphs:new Map()};
            PulseFace.apply(m,pose,track,frame/30);
            for(const [name,keys] of map){
                const left=keys.filter(k=>k.frame<=frame).at(-1)||keys[0];
                const right=keys.find(k=>k.frame>=frame)||keys.at(-1);
                const u=left===right?0:(frame-left.frame)/(right.frame-left.frame);
                const sample=left.weight*(1-u)+right.weight*u;
                worst=Math.max(worst,Math.abs(sample-(pose.morphs.get(name)||0)));
            }
        }
        return {worst,channels:map.size,keys:v.morphs.length,bones:v.bones.length};
    }""",base64.b64encode(exported).decode())
    print(info)
    check('Downloaded facial VMD decodes independently of the song and matches 120 frames',
          info['channels']>=18 and info['keys']<1000 and info['worst']<.000001 and info['bones']==0)
    if os.getenv('PULSE_SPEECH_CORPUS'):
        folder=Path(os.environ['PULSE_SPEECH_CORPUS'])
        count=0
        for path in sorted(folder.glob('*.phone.json')):
            p.click('#faceCancel25')
            p.evaluate('PulseApp.faceDraftWrite')
            p.evaluate('PulseApp.openFaceTrack()')
            p.set_input_files('#faceGuide25',str(path.with_name(path.name[:-11]+'.wav')))
            p.wait_for_function('!PulseApp.busy&&!!PulseApp.stage.faceTrack?.envelope')
            p.click('#phoneticPanel summary')
            p.set_input_files('#phoneFile',str(path))
            p.wait_for_function('!document.querySelector("#phoneAccept").disabled')
            p.click('#phoneAccept')
            x=p.evaluate("""()=>{
                const model=PulseApp.stage.director.models[0],track=PulseApp.stage.faceTrack;
                let tested=0;
                for(const c of track.visemes){
                    const pose={morphs:new Map()};
                    PulseFace.apply(model,pose,track,(c.from+c.to)/2);
                    const d=model.faceDiagnostic;
                    if(!d.fallback&&!d.missing&&!d.blocked&&Math.abs(d.open-.8)<1e-6)tested++;
                }
                return [tested,track.visemes.length,track.envelope.duration];
            }""")
            count+=x[0]
            print(path.name,x)
            assert x[0]==x[1] and x[1]>0
        check('Local speech applied to Lumi in the browser, '+str(count)+' aligned poses',count>0)
