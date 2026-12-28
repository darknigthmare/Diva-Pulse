"""ART-01/05/06. Actual browser workflow for the original offline collection."""
import json
from project_http import project, check, OUT, READY

with project(1120,760) as p:
    p.set_default_timeout(60000)
    p.on('console',lambda msg:print(msg.type,msg.text[:220]) if msg.type in ('error','warning') and 'DIVA' in msg.text else None)
    p.evaluate("""()=>{
        window.a=PulseApp;
        a.settings.graphicsQuality=0;
        a.applySettings();
        window.start=a.songs.map(s=>s.id);
        window.frames=[];
        const play=AudioBufferSourceNode.prototype.start;
        window.extracts=new Set();
        AudioBufferSourceNode.prototype.start=function(...args){
            if(this.buffer?.duration===12){
                extracts.add(this);
                this.addEventListener('ended',()=>extracts.delete(this),{once:true});
            }
            return play.apply(this,args);
        };
        window.commits=[];
        a.store.watch(e=>{
            if(e.type==='commit'&&e.rows.some(r=>r[0]==='assets'||r[0]==='songs'))commits.push(e.rows.map(r=>r[0]));
        });
    }""")
    check('Live, clip and mode controls are clear of the help strip',p.evaluate("""()=>{
        return ['playButton','pvButton','practiceButton','autoButton','generateButton'].every(id=>{
            const b=document.getElementById(id),r=b.getBoundingClientRect();
            const top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
            return r.bottom<=innerHeight&&b.contains(top);
        });
    }"""))
    p.screenshot(path=str(OUT/'night-entry.png'))
    p.click('#openAlbum')
    p.screenshot(path=str(OUT/'night-list.png'))
    for w,h in [(390,844),(320,568),(844,390)]:
        p.set_viewport_size(dict(width=w,height=h))
        check('No clipped controls at '+str(w),p.evaluate("""()=>{
            const root=document.getElementById('modal');
            return root.scrollWidth<=root.clientWidth+1&&
              [...root.querySelectorAll('.album-buttons button')].every(b=>{
                const r=b.getBoundingClientRect();
                return r.left>=0&&r.right<=innerWidth+.5&&r.height>34;
              });
        }"""))
        if w==390:p.screenshot(path=str(OUT/'night-mobile.png'))
    p.set_viewport_size(dict(width=1120,height=760))
    p.evaluate('window.pausedFrame=a.stage.frame')
    p.click('[data-hear="quai"]')
    p.wait_for_function('extracts.size===1')
    p.click('[data-hear="verre"]')
    p.wait_for_function("document.querySelector('#albumStatus').textContent.includes('Verre filé')&&extracts.size===1")
    check('The covered stage spends no GPU work on the preview',
          p.evaluate('a.stage.frame===pausedFrame&&a.album.open'))
    p.keyboard.press('Escape')
    p.wait_for_function('extracts.size===0&&!a.album.open&&a.stage.frame>pausedFrame')
    check('Listening and switching are temporary',p.evaluate('!commits.length&&a.songs.length===start.length'))
    p.click('#openAlbum')
    p.click('[data-keep="parhelie"]')
    p.click('#cancelAnalysis')
    p.wait_for_function('!a.busy')
    check('Worker cancellation left no song or media behind',p.evaluate('!commits.length&&a.songs.length===start.length'))
    for track in ['quai','parhelie','verre']:
        p.click('#openAlbum')
        p.click('[data-keep="'+track+'"]')
        p.wait_for_function('!a.busy')
        info=p.evaluate("""async()=>{
            const s=a.song,plan=s.scene.autoShow;
            const y=await a.store.get('assets',s.audioAsset);
            return {id:s.release?.track||null,text:document.querySelector('#toast').innerText,
                    album:document.querySelector('#songList .active')?.dataset.songId===s.id,rows:commits.at(-1),
                    loaded:a.buffer?.numberOfChannels===2&&s.audioHash===y?.hash&&a.bufferId===s.id,
                    notes:s.charts.map(c=>c.notes.length),roles:s.scene.cast,
                    visemes:s.scene.faceTrack?.visemes?.length,moves:plan?.danceTracks.map(t=>t.map(k=>k.style)),
                    locks:plan&&Object.values(plan.locks).every(Boolean),duration:s.duration,
                    timing:plan?.rhythm.tempoMap.length,shots:plan?.cameraTrack.length};
        }""")
        print(track,info)
        check('A single atomic stereo copy of '+track,
              info['id']==track and info['album'] and info['loaded'] and info['rows']==['assets','songs'])
        check('Five levels, complete choreography, camera and tempo for '+track,
              len(info['notes'])==5 and info['notes']==sorted(set(info['notes'])) and info['locks'] and
              len(info['moves'])==len(info['roles']) and info['shots']>=10 and info['timing']>0)
        if track=='parhelie':
            check('Face follows the written synth part',info['visemes']>32)
        p.click('#openAlbum')
        p.click('[data-keep="'+track+'"]')
        p.wait_for_function('!a.busy')
    check('Existing titles open without adding a copy or resetting edits',p.evaluate("""()=>{
        const originals=a.songs.filter(s=>s.release);
        return originals.length===3&&a.songs.length===start.length+3&&commits.length===3;
    }"""))
    p.evaluate("a.showView('settings')")
    before=p.evaluate("""async()=>{
        const values=a.songs.filter(s=>s.release);
        const shots={};
        for(const s of values){
            const r=await a.buildBackupData(s);
            const {raw,blobs}=await PulseBundle.unpack(await PulseBundle.pack(r.data,r.assets));
            const song=raw.songs[0],file=blobs.get(song.audioAsset);
            if(await PulseServices.fingerprint(file)!==song.audioHash)throw Error('Waveform integrity');
            shots[s.release.track]=[song.scene.autoShow,song.scene.faceTrack,song.charts.map(PulseCore.chartSignature)];
        }
        return shots;
    }""")
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    after=p.evaluate("""async()=>{
        const a=PulseApp,byTrack={};
        await a.showView('settings');
        for(const s of a.songs.filter(t=>t.release)){
            await a.selectSong(s.id);
            await a.prepareAudio();
            if(a.buffer.numberOfChannels!==2||Math.abs(a.buffer.duration-s.duration)>.002)throw Error('Decode');
            byTrack[s.release.track]=[s.scene.autoShow,s.scene.faceTrack,s.charts.map(PulseCore.chartSignature)];
        }
        return byTrack;
    }""")
    check('Reload matches the exported clips, face keys, notes and stereo duration',after==before)
    (OUT/'album-shows.json').write_text(json.dumps(after,ensure_ascii=False,indent=2)+'\n')
