"""MMD-13. Compare observed draw submissions, not just preparation flags."""
from project_http import OUT, ROOT, check, project
import json


with project(1040, 800) as p:
    p.evaluate("window.a=PulseApp;a.showView('settings')")
    p.set_input_files('#mmdZipInput',str(ROOT/'examples/orbite/Orbite.zip'))
    p.wait_for_function('!a.busy && document.getElementById("miCommit")')
    p.click('#miCommit')
    p.wait_for_function('!a.busy && a.stage.director?.models?.length===2')
    probe=p.evaluate("""()=>{
        const s=a.stage,pack=a.song.scene.mmd;
        const read=()=>PulseMMDInspection.snapshot(pack,s);
        window.drawReport=t=>{
            s.directorPreview=t;
            try{s.render(t,120,{preview:true})}finally{delete s.directorPreview}
            if(s.gl.getError())throw Error('WebGL');
            return read();
        };
        window.original=JSON.stringify(a.song.scene);
        Object.assign(s,{quality:2,cinematicLighting:true,concertDetails:true,lights:true,
            adaptiveRendering:false,ambientOcclusion:true,haloIntensity:1,contactShadows:true});
        const pose=drawReport(1.25);
        const current=s.director.models[0];
        const stale=PulseMMDInspection.snapshot({...pack,id:'different-pack'},s);
        const fallback=PulseMMDInspection.snapshot(pack,{available:false,frame:0});
        return {pose,stale:stale.drawn,fallback:fallback.drawn,frame:s.frame,
            names:[...s.director.models,...s.director.accessories].map(m=>m.name),
            sources:current.parts.reduce((n,x)=>n+x.geo.count/3,0)};
    }""")
    pose=probe['pose']
    slots=[slot for model in pose['models'] for slot in model['slots']]
    print([(entry['name'], len(entry['slots'])) for entry in pose['models']])
    check('All actors and their attached prop were submitted on the last rendered frame',
          pose['drawn']==pose['instances']==3 and all(s['lastSubmission']==probe['frame'] for s in slots))
    check('An old renderer or an absent WebGL context cannot provide an observation',
          probe['stale']==probe['fallback']==0)
    check('Counts actual geometry once, even with repeated passes',
          slots[0]['sourceTriangles']==slots[0]['triangles']==probe['sources'] and slots[0]['edges']>0)
    check('Animation evidence includes moving tracks and actually matched expressions',
          all(s['anim']['bones']['moving'] and s['anim']['expressions']['matched']
              for s in slots if not s['prop']))
    check('Both PMX and PMD foot targets are met during the supported pose',
          all(s['anim']['ik']['converged']==2 and s['anim']['ik']['residual']<.0001
              for s in slots if not s['prop']))
    check('Attachment and physics are separate from animation support',
          sum(s['physics']=='prop' and s['attachment']['keys']>1 for s in slots)==1 and
          all(s['bodies']==2 for s in slots if not s['prop']))
    check('Native effects apply to a real rendered frame',
          {item['key'] for item in pose['effects'] if item['state']=='active'}>={'ssao','bloom'})
    p.evaluate('document.getElementById("showMmdAudit").click()')
    check('Pack diagnostic includes one card per actor or accessory',
          p.locator('.inspection-card').count()==3 and p.locator('.inspection-state.drawn').count()==3)
    p.screenshot(path=str(OUT/'mmd-report-desk.png'))
    with p.expect_download() as save:
        p.click('#inspectExport')
    downloaded=json.loads(save.value.path().read_text())
    check('The exported observation has no binary media and retains the original diagnostics',
          downloaded['observation']==pose and len(downloaded['import']['models'])==2 and
          len(save.value.path().read_bytes())<250000)
    p.evaluate("""()=>{
        const s=a.stage;
        s.reducedEffects=true;
        const f=s.director.config.formations[0];
        window.oldVisibility=f.visible;
        f.visible=[true,false];
        window.currentReport=drawReport(1.25);
    }""")
    p.focus('#inspectRefresh')
    p.keyboard.press('Enter')
    check('Refresh identifies inactive effects, hidden model and keeps focus',
          p.evaluate("""()=>document.activeElement.id==='inspectRefresh'&&
          currentReport.effects.every(e=>e.state!=='active')&&currentReport.drawn<3&&
          document.querySelectorAll('.inspection-state.hidden').length>0"""))
    for w,h in [(390,844),(320,568),(844,390)]:
        p.set_viewport_size(dict(width=w,height=h))
        check('No overflow in diagnostic at %sx%s'%(w,h),p.evaluate("""()=>{
            const nodes=[modal,inspectModels,...document.querySelectorAll('.inspection-card,.inspection-stats')];
            return nodes.every(e=>e.scrollWidth<=e.clientWidth+1);
        }"""))
        if w==390:
            p.screenshot(path=str(OUT/'mmd-report-phone.png'))
    p.click('#closeModal')
    check('Restoring the original state allows a new measurement without changing the song',
          p.evaluate("""()=>{
              const s=a.stage;
              s.reducedEffects=false;s.director.config.formations[0].visible=oldVisibility;
              const next=drawReport(1.25);
              return next.drawn===3&&next.frame>currentReport.frame&&JSON.stringify(a.song.scene)===original;
          }"""))
