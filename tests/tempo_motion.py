"""ANI-05. Roundtrip native VMD files with and without a measurable pose cycle."""
from project_http import project,check,ROOT,READY

with project(825,680) as p:
    p.evaluate("PulseApp.showView('settings')")
    p.set_input_files('#mmdZipInput',str(ROOT/'examples/orbite/Orbite.zip'))
    p.wait_for_function('!PulseApp.busy')
    p.click('#miCommit')
    p.wait_for_function('!PulseApp.busy')
    indices=p.evaluate("""async()=>{
        const a=PulseApp;
        const original=a.song.scene.mmd.files.find(f=>f.role==='motion').id;
        const batch=[];
        for(const [name,delay] of [['Appui',30],['Balancement',40],['Pose',0],['Entrée',-1]]){
            const m=PulseMotionEdit.empty('Vela');
            for(let f=0;f<=360;f+=2){
                const phase=delay>0?Math.sin(2*Math.PI*f/delay):delay<0?f/360:0;
                for(const arm of ['左腕','右腕']){
                    const t=(arm==='左腕'?1:-1)*.5*phase;
                    m.bones.push({name:arm,frame:f,pos:[0,0,0],rot:[0,0,Math.sin(t),Math.cos(t)]});
                }
            }
            batch.push(new File([PulseMotionCodec.writeVmd(m)],name+'.vmd'));
        }
        await a.importMMDFiles(batch,{confirmAppend:true});
        window.tempoBackup=JSON.stringify([a.song.charts,a.song.scene.mmdDirector]);
        document.getElementById('motionSyncOpen').click();
        const files=a.song.scene.mmd.files.filter(f=>f.role==='motion');
        return [files.findIndex(f=>f.id===original),...batch.map(b=>files.findIndex(f=>f.name===b.name))];
    }""")
    check('Four extra VMD files imported with the existing dance and scene',len(set(indices))==5 and min(indices)==0)
    def analyze(idx):
        p.click(f'[data-analyze-motion="{idx}"]')
        p.wait_for_function('!PulseApp.busy')
        return p.evaluate('PulseApp.lastMotionProposal')
    for idx,period in zip(indices[1:3],[1.,4/3]):
        result=analyze(idx)
        check('Known %.3fs loop retains half/double-tempo candidates'%period,
              abs(result['periodSeconds']-period)<.02 and result['confidence']>.89
              and len(result['candidates'])>=2 and 'Plusieurs tempos' in p.inner_text(f'[data-sync="{idx}"]'))
    for idx in [indices[0],*indices[3:]]:
        result=analyze(idx)
        check('No automatic BPM for the nonperiodic or still motion '+str(idx),
              not result['candidates'] and result['reason'] and p.input_value(f'[data-sync="{idx}"] input[data-key="bpm"]')=='')
    row=p.locator(f'[data-sync="{indices[1]}"]')
    row.locator('[data-proposed-bpm]').first.click()
    check('Choosing a suggestion does not implicitly validate it',
          row.locator('input[data-key="bpm"]').input_value()
          and p.evaluate("!PulseApp.song.scene.mmd.files.find(f=>f.name==='Appui.vmd').info.sync"))
    for name,value in [('bpm','121.5'),('firstBeat','.25'),('loopBeats','8')]:
        row.locator(f'[data-key="{name}"]').fill(value)
    p.click('#motionSyncSave')
    p.wait_for_function('!PulseApp.busy')
    check('Manual validation keeps Director and the chart intact',
          p.evaluate('JSON.stringify([PulseApp.song.charts,PulseApp.song.scene.mmdDirector])===tempoBackup'))
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    check('Only the validated motion is synchronized after a cold read',
          p.evaluate("""()=>{
              const files=PulseApp.song.scene.mmd.files.filter(f=>f.info?.sync);
              if(files.length!==1||files[0].name!=='Appui.vmd')return false;
              const s=files[0].info.sync;
              return s.bpm===121.5&&s.firstBeat===.25&&s.loopBeats===8;
          }"""))
