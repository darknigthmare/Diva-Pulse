"""VMD/VPD additions through preflight and IndexedDB on a fresh HTTP origin."""
import base64
import json
import os
from pathlib import Path
import struct
import subprocess

from playwright.sync_api import sync_playwright
from scene_http import serve_build


ROOT = Path(__file__).resolve().parents[1]
BOOT = 'window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy'


def upload(name, data):
    return {'name': name, 'mimeType': 'application/octet-stream', 'buffer': data}


def run(page, url):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url)
    page.wait_for_function(BOOT)
    assert page.evaluate('PulseApp.store.persistent')
    swatch, original = json.loads(subprocess.check_output([
        'node', '-e', "const f=require('./tests/v23-fixtures.cjs');"
        "console.log(JSON.stringify([f.pmx(3),f.vmd()].map(b=>b.toString('base64'))));"
    ], cwd=ROOT))
    page.evaluate("""async()=>{
        await PulseApp.showView('settings');
        const original=PulseStage.Stage.prototype.render;
        window.previewProbe={frames:0,backlog:0,peak:0};
        PulseStage.Stage.prototype.render=function(...args){
            if(this.canvas.id==='miCanvas'){
                const g=this.gl,p=previewProbe;
                if(p.canvas!==this.canvas){
                    p.canvas=this.canvas;
                    const fence=g.fenceSync.bind(g),remove=g.deleteSync.bind(g);
                    g.fenceSync=(...a)=>{p.peak=Math.max(p.peak,++p.backlog);return fence(...a)};
                    g.deleteSync=f=>{p.backlog--;return remove(f)};
                }
                p.frames++;
            }
            return original.apply(this,args);
        };
    }""")
    page.locator('#mmdInput').set_input_files(upload('Swatch.pmx',base64.b64decode(swatch)))
    page.wait_for_selector('#miPreview')
    for _ in range(2):
        page.evaluate('window.lastPreview=previewProbe.canvas')
        page.locator('#miPreview').click()
        page.wait_for_function('!PulseApp.busy && previewProbe.canvas!==window.lastPreview')
        assert page.evaluate("""()=>{
            const c=previewProbe.canvas;
            return PulseApp.lastMMDPreview.glError===0 && c.width<=800 && c.height<=450
                && c.clientWidth>800 && c.width>0 && c.height>0;
        }""")
    page.wait_for_function('previewProbe.frames>=3')
    page.locator('#miCancel').click()
    frames=page.evaluate('previewProbe.frames')
    page.wait_for_timeout(180)
    assert page.evaluate('previewProbe.frames===%d && previewProbe.peak===1 && previewProbe.backlog===0' % frames)
    print('PASS Large import preview has one outstanding frame, reopens and releases on cancel')
    owner = page.evaluate('''async ([model,motion])=>{
        const a=PulseApp;
        await a.showView('settings');
        const file=(bytes,name)=>new File([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],name);
        window.source=file(motion,'extra.vmd');
        const song={...structuredClone(a.song),id:'qa-append',title:'Swatch'};
        await a.store.put('songs',song);
        a.songs.push(song);await a.selectSong(song.id);
        await a.importMMDFiles([file(model,'Swatch.pmx'),file(motion,'Original.vmd')]);
        const scene=a.song.scene;
        scene.mmdDirector=structuredClone(scene.autoShow.director);
        scene.mmdDirector.enabled=true;
        await a.store.put('songs',song);
        window.before=JSON.stringify(song.scene);
        window.total=(await a.store.all('assets')).length;
        return {id:song.id,files:scene.mmd.assetIds,manual:song.scene.mmdDirector,
                auto:song.scene.autoShow.director,pack:scene.mmd.id};
    }''', [swatch, original])
    assert page.evaluate('''async ()=>{
        const a=PulseApp,plan=await a.prepareMMDImport([source]);
        const fails=async(fn,re)=>{try{await fn();return false;}catch(e){return re.test(e.message);}};
        if(!await fails(()=>a.commitMMDImport(plan),/Confirme/))return false;
        const stamp=a.song.scene.mmd.rate;
        a.song.scene.mmd.rate=1.5;
        if(!await fails(()=>a.commitMMDImport(plan,{confirmAppend:true}),/changé/))return false;
        a.song.scene.mmd.rate=stamp;
        if(!await fails(()=>a.prepareMMDImport([new File([source],'ORIGINAL.vmd')]),/dupliqué/))return false;
        if(!await fails(()=>a.prepareMMDImport([new File(['bad'],'bad.vmd')]),/annulé/))return false;
        const atomic=a.store.atomic;
        a.store.atomic=async rows=>{
            if(rows.length!==2||rows[0][0]!=='assets'||rows[1][0]!=='songs')throw Error('wrong rows');
            throw Error('quota');
        };
        try{if(!await fails(()=>a.commitMMDImport(plan,{confirmAppend:true}),/quota/))return false;}
        finally{a.store.atomic=atomic;}
        return before===JSON.stringify(a.song.scene)&&total===(await a.store.all('assets')).length;
    }''')
    print('PASS explicit confirmation, stale scene, duplicate path, malformed VMD and failed atomic write')
    header = struct.pack('<30s20s', b'Vocaloid Motion Data 0002', b'Pulse')
    dance = (header + struct.pack('<I15sI7f64s', 1, b'boneA', 0, .35, 0, 0, 0, 0, 0, 1, b'')
             + bytes(20))
    camera = (header + struct.pack('<4I7f24sIB', 0, 0, 1, 0, 7, 0, 1, 0, 0, 0, 0, b'', 38, 0)
              + bytes(12))
    pose = b'Vocaloid Pose Data file\nstrip.pmx;\n1;\nBone0{boneB\n0.15,0,0;\n0,0,0,1;\n}\n'
    files = [upload('Dance.vmd', dance), upload('Pose.vpd', pose), upload('Camera.vmd', camera)]
    page.locator('#mmdInput').set_input_files(files[0])
    page.wait_for_selector('#miConfirmAppend')
    assert page.locator('#miCommit').is_disabled()
    assert '1/1 noms' in page.locator('#modal').inner_text()
    page.locator('#miCancel').click()
    assert page.evaluate('async()=>before===JSON.stringify(PulseApp.song.scene) && '
                         'total===(await PulseApp.store.all("assets")).length')
    for file in files:
        page.locator('#mmdSupplement').set_input_files(file)
        page.locator('#modal[open] #miConfirmAppend').check()
        page.locator('#miCommit').click()
        page.wait_for_function('!PulseApp.busy && !document.getElementById("modal").open')
    assert page.evaluate('''async original=>{
        const a=PulseApp,s=(await a.store.get('songs',original.id)).scene;
        const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
        const m=s.mmd, motion=m.files.find(f=>f.role==='motion');
        return same(s,a.song.scene)&&same(s.mmdDirector,original.manual)&&same(s.autoShow.director,original.auto)
            && m.id===original.pack&&same(m.assetIds.slice(3),original.files)
            && motion.name==='Dance.vmd' && motion.info.ikCount===0&&motion.info.lightCount===0
            && motion.info.shadowCount===0&&motion.info.displayCount===0&&motion.info.version
            && (await a.store.all('assets')).length===total+3;
    }''', owner)
    print('PASS cancelling leaves the pack intact, three additions preserve Director and Auto Show in IndexedDB')
    page.reload()
    page.wait_for_function(BOOT)
    page.evaluate('async id=>{await PulseApp.showView("settings");await PulseApp.selectSong(id);}', owner['id'])
    assert page.evaluate('''async ()=>{
        const a=PulseApp,m=a.song.scene.mmd;
        await a.openMMDDirector();
        const clipChoices=[...document.querySelectorAll('#directorContent select option')];
        const usable=clipChoices.some(o=>o.value===m.files.find(f=>f.name==='Dance.vmd').id);
        a.closeModal();
        return usable;
    }''')
    assert page.evaluate('''async ()=>{
        const a=PulseApp,s=a.song.scene;
        s.mmdDirector.enabled=false;
        s.autoShow.mode='off';
        await a.applyScene();
        const model=a.stage.custom;
        a.stage.animateMMD(model,0);
        return model.pose.entries[0].name==='boneB' && Math.abs(model.bones[1].p[0]-.15)<1e-5
            && Math.abs(model.bones[0].p[0]-.35)<1e-5
            && Math.abs(model.activeCamera.fov-38*Math.PI/180)<1e-5;
    }''')
    assert not errors, errors
    print('PASS reload, Director selection and solo VMD dance, VPD pose and camera')


with serve_build() as url, sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.getenv('CHROMIUM_PATH', '/usr/bin/chromium'),
        args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width': 1000, 'height': 720})
    page.set_default_timeout(20000)
    run(page, url)
    browser.close()
